// lib/stressCredito.ts
// Indice di stress credito: inverso del rapporto HYG / IEF (high yield USA vs Treasury 7-10 anni).
// Sale quando il credito va in stress (come lo spread OAS ICE BofA su FRED), scende quando si rilassa.
// Fonte: Yahoo Finance (stessa del resto dell'app), nessuna API key. Si usano le chiusure
// "adjusted" (dividendi reinvestiti), altrimenti i dividendi mensili di HYG distorcerebbero il rapporto.

export const TICKER_HY = 'HYG'
export const TICKER_TREASURY = 'IEF'

export type StatoStress = 'calmo' | 'attenzione' | 'stress'

export interface PuntoStress {
  /** giorno UTC, YYYY-MM-DD */
  d: string
  /** indice: 100 = ultima chiusura dell'anno precedente */
  v: number
}

export interface StressCredito {
  /** valore corrente dell'indice (100 = chiusura dell'anno precedente) */
  indice: number
  /** variazione % dell'indice a 1 settimana / 1 mese / da inizio anno */
  var1s: number | null
  var1m: number | null
  varYtd: number | null
  /** distanza % dell'indice dal suo minimo degli ultimi 12 mesi */
  dalMinimoPct: number
  stato: StatoStress
  /** ultimo giorno di borsa usato */
  aggiornatoAl: string
  /** serie 1 anno (giornaliera) per sparkline e grafico */
  serie: PuntoStress[]
}

export interface SogliePredefinite {
  sett: number
  mese: number
  dalMinimo: number
}

/** Soglie di default degli alert (variazione % dell'indice di stress). Calibrabili dall'utente. */
export const SOGLIE_DEFAULT: SogliePredefinite = { sett: 2, mese: 4, dalMinimo: 5 }

/** Stato visivo in base alla distanza dal minimo annuo dell'indice. */
export const SOGLIA_ATTENZIONE_PCT = 2
export const SOGLIA_STRESS_PCT = 5

interface SerieGiornaliera { giorni: number[]; chiusure: number[] }

async function fetchSerie(ticker: string): Promise<SerieGiornaliera | null> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=14mo`,
      { headers: { 'User-Agent': 'Mozilla/5.0' }, cache: 'no-store' }
    )
    if (!res.ok) return null
    const json = await res.json()
    const r = json?.chart?.result?.[0]
    const ts: number[] = r?.timestamp ?? []
    const adj: (number | null)[] | undefined = r?.indicators?.adjclose?.[0]?.adjclose
    const cl: (number | null)[] = adj ?? r?.indicators?.quote?.[0]?.close ?? []
    const giorni: number[] = []
    const chiusure: number[] = []
    for (let i = 0; i < ts.length; i++) {
      const c = cl[i]
      if (c == null || !(c > 0)) continue
      giorni.push(Math.floor(ts[i] / 86400))
      chiusure.push(c)
    }
    return giorni.length > 30 ? { giorni, chiusure } : null
  } catch {
    return null
  }
}

const isoGiorno = (g: number) => new Date(g * 86400000).toISOString().slice(0, 10)

/** Valore dell'indice alla chiusura più vicina (non successiva) a `giornoTarget`. */
function valoreA(serie: { g: number; v: number }[], giornoTarget: number): number | null {
  let out: number | null = null
  for (const p of serie) {
    if (p.g <= giornoTarget) out = p.v
    else break
  }
  return out
}

export function statoDa(dalMinimoPct: number): StatoStress {
  if (dalMinimoPct >= SOGLIA_STRESS_PCT) return 'stress'
  if (dalMinimoPct >= SOGLIA_ATTENZIONE_PCT) return 'attenzione'
  return 'calmo'
}

/** Calcola l'indice di stress credito da Yahoo. Null se i dati non sono disponibili. */
export async function calcolaStressCredito(): Promise<StressCredito | null> {
  const [hy, tr] = await Promise.all([fetchSerie(TICKER_HY), fetchSerie(TICKER_TREASURY)])
  if (!hy || !tr) return null

  const treasuryPerGiorno = new Map<number, number>()
  tr.giorni.forEach((g, i) => treasuryPerGiorno.set(g, tr.chiusure[i]))

  // Stress grezzo = IEF / HYG, solo nei giorni in cui esistono entrambe le chiusure
  const grezza: { g: number; s: number }[] = []
  hy.giorni.forEach((g, i) => {
    const t = treasuryPerGiorno.get(g)
    if (t != null) grezza.push({ g, s: t / hy.chiusure[i] })
  })
  if (grezza.length < 30) return null

  // Base 100 = ultima chiusura dell'anno precedente (così la variazione YTD = indice - 100)
  const annoCorrente = new Date().getUTCFullYear()
  const inizioAnno = Math.floor(Date.UTC(annoCorrente, 0, 1) / 86400000)
  const baseRiga = [...grezza].reverse().find(p => p.g < inizioAnno) ?? grezza[0]
  const indice = grezza.map(p => ({ g: p.g, v: (p.s / baseRiga.s) * 100 }))

  const ultimo = indice[indice.length - 1]
  const unAnnoFa = ultimo.g - 365
  const ultimoAnno = indice.filter(p => p.g >= unAnnoFa)
  const minimo = Math.min(...ultimoAnno.map(p => p.v))
  const dalMinimoPct = (ultimo.v / minimo - 1) * 100

  const variazione = (giorniIndietro: number) => {
    const rif = valoreA(indice, ultimo.g - giorniIndietro)
    return rif != null ? (ultimo.v / rif - 1) * 100 : null
  }

  return {
    indice: ultimo.v,
    var1s: variazione(7),
    var1m: variazione(30),
    varYtd: (ultimo.v / 100 - 1) * 100,
    dalMinimoPct,
    stato: statoDa(dalMinimoPct),
    aggiornatoAl: isoGiorno(ultimo.g),
    serie: ultimoAnno.map(p => ({ d: isoGiorno(p.g), v: Math.round(p.v * 100) / 100 })),
  }
}

export interface SoglieStress {
  soglia_sett_pct: number | null
  soglia_mese_pct: number | null
  soglia_minimo_pct: number | null
}

export interface BreachStress { etichetta: string; valore: number; soglia: number }

/** Soglie superate (lista vuota = nessuna). Soglia null = non attiva. */
export function sogliePerse(s: StressCredito, soglie: SoglieStress): BreachStress[] {
  const out: BreachStress[] = []
  if (soglie.soglia_sett_pct != null && s.var1s != null && s.var1s >= soglie.soglia_sett_pct)
    out.push({ etichetta: 'in 1 settimana', valore: s.var1s, soglia: soglie.soglia_sett_pct })
  if (soglie.soglia_mese_pct != null && s.var1m != null && s.var1m >= soglie.soglia_mese_pct)
    out.push({ etichetta: 'in 1 mese', valore: s.var1m, soglia: soglie.soglia_mese_pct })
  if (soglie.soglia_minimo_pct != null && s.dalMinimoPct >= soglie.soglia_minimo_pct)
    out.push({ etichetta: 'dal minimo annuo', valore: s.dalMinimoPct, soglia: soglie.soglia_minimo_pct })
  return out
}
