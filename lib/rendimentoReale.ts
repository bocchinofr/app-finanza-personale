// lib/rendimentoReale.ts
// Rendimento reale (XIRR) del portafoglio: separa i versamenti dalla performance.
// Prospettiva dell'investitore: importo < 0 = denaro che entra nel portafoglio (acquisti),
// importo > 0 = denaro che esce (vendite) e valore finale a oggi.
// Ricostruzione dei flussi coerente con lib/patrimonioAnnuale.ts: lotto iniziale alla
// data_acquisto (prezzo_acquisto x quantita) + movimenti INVESTIMENTI collegati all'asset
// dal mese successivo (uscita = acquisto, entrata = vendita).
import { MESI, statoAttuale, type AssetPortafoglio } from '@/types'
import { parseDataIt } from '@/lib/riconciliazione'

export interface Flusso { data: Date; importo: number }

export interface MovimentoInvestimento {
  anno: number
  mese: string
  data_operazione: string
  entrate: number
  uscite: number
  portafoglio_id: string | null
}

export interface SnapshotValore { anno: number; mese: string; valore_mercato: number | null }

export interface RisultatoPeriodo {
  xirr: number | null // frazione annua (0,07 = 7%), null se non calcolabile
  motivo?: string // perché xirr è null
  inizio: Date
  versatoNetto: number // acquisti - vendite nel periodo (valore iniziale incluso per l'anno)
  valoreFinale: number
  guadagno: number // valoreFinale - versatoNetto
}

export interface RendimentoReale {
  dallInizio: RisultatoPeriodo | null
  annoCorrente: RisultatoPeriodo | null
  motivoAnno?: string
  assetEsclusi: number // asset senza data di acquisto valida
}

const GIORNO = 86_400_000

/** XIRR (convenzione Excel: giorni/365). Bisezione: robusta anche con flussi irregolari. */
export function xirr(flussi: Flusso[]): number | null {
  if (flussi.length < 2) return null
  if (!flussi.some(f => f.importo < 0) || !flussi.some(f => f.importo > 0)) return null
  const t0 = Math.min(...flussi.map(f => f.data.getTime()))
  const npv = (r: number) =>
    flussi.reduce((s, f) => s + f.importo / Math.pow(1 + r, (f.data.getTime() - t0) / GIORNO / 365), 0)

  let lo = -0.9999
  let hi = 10
  let fLo = npv(lo)
  let fHi = npv(hi)
  for (let i = 0; i < 4 && fLo * fHi > 0; i++) { hi *= 10; fHi = npv(hi) }
  if (!isFinite(fLo) || !isFinite(fHi) || fLo * fHi > 0) return null
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2
    const fMid = npv(mid)
    if (Math.abs(fMid) < 1e-7) return mid
    if (fLo * fMid < 0) { hi = mid; fHi = fMid } else { lo = mid; fLo = fMid }
  }
  return (lo + hi) / 2
}

const chiaveMese = (anno: number, mese: string) => anno * 12 + (MESI as readonly string[]).indexOf(mese)

// Data di un movimento: giorno esatto se leggibile, altrimenti metà mese.
function dataMovimento(m: MovimentoInvestimento): Date {
  const d = parseDataIt(m.data_operazione)
  if (d) return d
  const i = (MESI as readonly string[]).indexOf(m.mese)
  return new Date(m.anno, i < 0 ? 0 : i, 15)
}

function risultato(flussi: Flusso[], inizio: Date, oggi: Date, valoreFinale: number): RisultatoPeriodo {
  const versatoNetto = -flussi.reduce((s, f) => s + f.importo, 0)
  const base = { inizio, versatoNetto, valoreFinale, guadagno: valoreFinale - versatoNetto }
  if ((oggi.getTime() - inizio.getTime()) / GIORNO < 60) {
    return { ...base, xirr: null, motivo: 'Periodo inferiore a 2 mesi: il dato annualizzato non è significativo.' }
  }
  const x = xirr([...flussi, { data: oggi, importo: valoreFinale }])
  return x === null
    ? { ...base, xirr: null, motivo: 'Non calcolabile con i flussi disponibili.' }
    : { ...base, xirr: x }
}

export function calcolaRendimentoReale(p: {
  assets: AssetPortafoglio[] // già senza i residui legacy "Fondo Pensione"
  movimenti: MovimentoInvestimento[]
  prezzi: Record<string, number> // ticker -> prezzo live
  snapshot: SnapshotValore[]
  oggi?: Date
}): RendimentoReale {
  const oggi = p.oggi ?? new Date()
  const idxMese = (m: string) => (MESI as readonly string[]).indexOf(m)

  // Asset con data di acquisto valida: ancora del lotto iniziale
  const conAncora = p.assets
    .map(a => ({ a, dataAcq: parseDataIt(a.data_acquisto) }))
    .filter((x): x is { a: AssetPortafoglio; dataAcq: Date } => !!x.dataAcq)
  const assetEsclusi = p.assets.length - conAncora.length
  const ancoraPerId = new Map<string, Date>()
  for (const { a, dataAcq } of conAncora) if (a.id) ancoraPerId.set(a.id, dataAcq)

  const valoreFinale = conAncora.reduce((s, { a }) => {
    const { quantita, prezzoCarico } = statoAttuale(a)
    const prezzo = a.ticker && p.prezzi[a.ticker] != null ? p.prezzi[a.ticker] : prezzoCarico
    return s + prezzo * quantita
  }, 0)

  // Movimenti collegati, dal mese successivo all'acquisto (prima sono già nel lotto iniziale)
  const movValidi = p.movimenti.filter(m => {
    if (!m.portafoglio_id || idxMese(m.mese) < 0) return false
    const ancora = ancoraPerId.get(m.portafoglio_id)
    if (!ancora) return false
    return chiaveMese(m.anno, m.mese) > ancora.getFullYear() * 12 + ancora.getMonth()
  })
  const flussoMov = (m: MovimentoInvestimento): Flusso => ({ data: dataMovimento(m), importo: (m.entrate ?? 0) - (m.uscite ?? 0) })

  // --- Dall'inizio ---
  const flussiInizio: Flusso[] = []
  for (const { a, dataAcq } of conAncora) {
    const costo = a.prezzo_acquisto * a.quantita
    if (costo > 0) flussiInizio.push({ data: dataAcq, importo: -costo })
  }
  movValidi.forEach(m => flussiInizio.push(flussoMov(m)))
  const dallInizio = flussiInizio.length > 0
    ? risultato(flussiInizio, new Date(Math.min(...flussiInizio.map(f => f.data.getTime()))), oggi, valoreFinale)
    : null

  // --- Anno corrente: parte dall'ultima chiusura mese dell'anno precedente ---
  const annoCorr = oggi.getFullYear()
  const prec = p.snapshot.filter(s => s.anno === annoCorr - 1 && idxMese(s.mese) >= 0)
  let annoRis: RisultatoPeriodo | null = null
  let motivoAnno: string | undefined
  if (prec.length === 0) {
    motivoAnno = `Serve la chiusura mese di dicembre ${annoCorr - 1} (storico prezzi).`
  } else {
    const ultimo = Math.max(...prec.map(s => idxMese(s.mese)))
    const v0 = prec.filter(s => idxMese(s.mese) === ultimo).reduce((s, r) => s + (r.valore_mercato ?? 0), 0)
    const inizio = new Date(annoCorr - 1, ultimo + 1, 0) // ultimo giorno del mese di chiusura
    const chiaveInizio = (annoCorr - 1) * 12 + ultimo
    const flussi: Flusso[] = [{ data: inizio, importo: -v0 }]
    for (const { a, dataAcq } of conAncora) {
      const costo = a.prezzo_acquisto * a.quantita
      if (dataAcq > inizio && costo > 0) flussi.push({ data: dataAcq, importo: -costo })
    }
    movValidi.filter(m => chiaveMese(m.anno, m.mese) > chiaveInizio).forEach(m => flussi.push(flussoMov(m)))
    if (v0 > 0) annoRis = risultato(flussi, inizio, oggi, valoreFinale)
    else motivoAnno = `Nessun valore registrato nell'ultima chiusura del ${annoCorr - 1}.`
  }
  return { dallInizio, annoCorrente: annoRis, motivoAnno, assetEsclusi }
}
