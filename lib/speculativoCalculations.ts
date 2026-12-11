// lib/speculativoCalculations.ts
// Short complementari: scenari TP/SL su un ETF inverso e effetto stimato sugli ETF in portafoglio.

export interface Sensibilita {
  beta: number  // reazione al tuo ETF principale
  gamma: number // reazione al dollaro, a parità di ETF principale
  r2: number    // quota dei movimenti spiegata (0-1)
  n: number     // settimane usate
}

export interface AnalisiCoppia {
  inverso: Sensibilita
  sigma: number // volatilità annua dell'ETF principale (es. 0.16)
  altri: Record<string, Sensibilita | null>
}

export interface Posizione { ticker: string; nome: string; valore: number }

export interface RigaEffetto { ticker: string; nome: string; beta: number; gamma: number; r2: number; effetto: number }

export interface Scenario {
  mercato: number // movimento stimato dell'ETF principale (frazione)
  short: number
  principale: number
  altri: RigaEffetto[]
  senzaShort: number
  netto: number
}

export type Affidabilita = 'alta' | 'media' | 'bassa'

/** Quanto la relazione storica spiega i movimenti dell'ETF (R²). */
export const affidabilita = (r2: number): Affidabilita => (r2 >= 0.7 ? 'alta' : r2 >= 0.4 ? 'media' : 'bassa')

/** Sotto questa intensità lo strumento non si comporta da inverso del tuo ETF. */
export const K_MINIMO = 0.3

/** Intensità dell'inverso: 1 = specchio, 2 = leva doppia. */
export const intensita = (a: AnalisiCoppia) => -a.inverso.beta

/**
 * Movimento dell'ETF principale compatibile con un rendimento dell'inverso `r`,
 * dato il movimento del dollaro `d`. Tiene conto del ricalcolo giornaliero.
 */
export function movimentoPrincipale(a: AnalisiCoppia, r: number, d: number, settimane: number): number {
  const k = intensita(a)
  const decadimento = Math.exp(-((k * (k + 1)) / 2) * a.sigma ** 2 * (settimane / 52))
  const base = (decadimento * Math.pow(1 + d, a.inverso.gamma)) / (1 + r)
  return Math.pow(base, 1 / k) - 1
}

export function calcolaScenario(p: {
  analisi: AnalisiCoppia
  principale: Posizione
  altri: Posizione[]
  capitale: number
  rendimentoShort: number
  dollaro: number
  settimane: number
}): Scenario {
  const mercato = movimentoPrincipale(p.analisi, p.rendimentoShort, p.dollaro, p.settimane)
  const altri: RigaEffetto[] = p.altri.flatMap(x => {
    const s = p.analisi.altri[x.ticker]
    if (!s) return []
    return [{ ticker: x.ticker, nome: x.nome, beta: s.beta, gamma: s.gamma, r2: s.r2, effetto: x.valore * (s.beta * mercato + s.gamma * p.dollaro) }]
  })
  const short = p.capitale * p.rendimentoShort
  const principale = p.principale.valore * mercato
  const senzaShort = principale + altri.reduce((t, x) => t + x.effetto, 0)
  return { mercato, short, principale, altri, senzaShort, netto: short + senzaShort }
}

/** Capitale short che pareggia a cambio fermo (stima) il solo ETF principale o tutto il portafoglio stimato. */
export function capitaleCopertura(a: AnalisiCoppia, principale: Posizione, altri: Posizione[]) {
  const k = intensita(a)
  const esposizioneAltri = altri.reduce((t, x) => t + x.valore * (a.altri[x.ticker]?.beta ?? 0), 0)
  return {
    soloPrincipale: principale.valore / k,
    tutto: Math.max(0, principale.valore + esposizioneAltri) / k,
  }
}
