// lib/portfolioAggrega.ts
// Vista aggregata del portafoglio: più righe (componente/conto) dello stesso strumento
// diventano una posizione unica con quantità sommata e PMC ponderato Σ(q·p)/Σq.
// L'id dell'asset aggregato è quello della riga "principale": soglie, piano di accumulo
// e composizione ETF restano agganciati a quell'id (soglie per asset aggregato).
import { AssetPortafoglio } from '@/types'

export interface RigaAggregabile {
  id?: string
  ticker?: string | null
  isin?: string | null
  nome?: string | null
  data_acquisto?: string | null
  prezzo_acquisto: number
  quantita: number
  quantita_attuale?: number | null
  prezzo_carico_attuale?: number | null
  ultimo_aggiornamento_at?: string | null
  componente?: string | null
  conto?: string | null
}

export type Aggregato<T> = T & {
  /** Righe originali (una per componente/conto) */
  righe: T[]
  /** Etichette "componente / conto" in cui lo strumento è presente */
  presenze: string[]
  /** Id di tutte le righe originali */
  idRighe: string[]
}
export type AssetAggregato = Aggregato<AssetPortafoglio>

function chiave(a: RigaAggregabile): string {
  return ((a.ticker || a.isin || a.nome || a.id) ?? '').trim().toLowerCase()
}

export function etichettaPresenza(a: { componente?: string | null; conto?: string | null }): string {
  return [a.componente, a.conto].map(x => (x ?? '').trim()).filter(Boolean).join(' / ') || 'Principale'
}

function dataIt(v?: string | null): number {
  const p = (v ?? '').split('/')
  if (p.length !== 3) return Infinity
  const t = new Date(Number(p[2]), Number(p[1]) - 1, Number(p[0])).getTime()
  return Number.isNaN(t) ? Infinity : t
}

/**
 * @param preferiti id di righe che hanno già dati agganciati (soglie, piano, composizione):
 *   la riga principale è la prima tra queste, altrimenti quella con id minore.
 */
export function aggregaRighe<T extends RigaAggregabile>(assets: T[], preferiti?: Set<string>): Aggregato<T>[] {
  const gruppi = new Map<string, T[]>()
  for (const a of assets) {
    const k = chiave(a)
    gruppi.set(k, [...(gruppi.get(k) ?? []), a])
  }
  return Array.from(gruppi.values()).map(righe => {
    const ordinate = [...righe].sort((a, b) => (a.id ?? '').localeCompare(b.id ?? ''))
    const principale = ordinate.find(r => r.id && preferiti?.has(r.id)) ?? ordinate[0]

    let qAnag = 0, costoAnag = 0, qAtt = 0, costoAtt = 0
    let primaData: string | null | undefined = principale.data_acquisto
    let ultimo: string | null | undefined = null
    for (const r of righe) {
      qAnag += r.quantita
      costoAnag += r.quantita * r.prezzo_acquisto
      const q = r.quantita_attuale ?? r.quantita
      const p = r.prezzo_carico_attuale ?? r.prezzo_acquisto
      qAtt += q
      costoAtt += q * p
      if (dataIt(r.data_acquisto) < dataIt(primaData)) primaData = r.data_acquisto
      if (r.ultimo_aggiornamento_at && (!ultimo || r.ultimo_aggiornamento_at > ultimo)) ultimo = r.ultimo_aggiornamento_at
    }
    if (righe.length === 1) {
      return { ...principale, righe, presenze: [etichettaPresenza(principale)], idRighe: [principale.id ?? ''] }
    }
    return {
      ...principale,
      quantita: qAnag,
      prezzo_acquisto: qAnag > 0 ? costoAnag / qAnag : principale.prezzo_acquisto,
      data_acquisto: primaData,
      quantita_attuale: qAtt,
      prezzo_carico_attuale: qAtt > 0 ? costoAtt / qAtt : 0,
      ultimo_aggiornamento_at: ultimo ?? principale.ultimo_aggiornamento_at,
      righe,
      presenze: righe.map(etichettaPresenza),
      idRighe: righe.map(r => r.id ?? ''),
    }
  })
}

export function aggregaPortafoglio(assets: AssetPortafoglio[], preferiti?: Set<string>): AssetAggregato[] {
  return aggregaRighe(assets, preferiti)
}
