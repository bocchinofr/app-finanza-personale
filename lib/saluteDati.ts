// Salute dei dati: controlli leggeri, calcolati al volo (nessuna scrittura, nessuna email).
// 1) asset in portafoglio senza ticker (niente prezzo live né analisi)
// 2) conti titoli non riconciliati/aggiornati da oltre 30 giorni
// 3) conti di liquidità senza saldo registrato da oltre un mese
import { MESI } from '@/types'

export interface ProblemaDati {
  id: string
  titolo: string
  dettaglio: string
  href: string
  azione: string
}

interface AssetMin {
  ticker?: string | null
  nome?: string | null
  asset?: string | null
  quantita?: number | null
  quantita_attuale?: number | null
  conto?: string | null
  ultimo_aggiornamento_at?: string | null
}
interface LiqMin { anno: number; mese: string; conto: string }

const GIORNI_MAX = 30
const elenco = (v: string[], max = 4) =>
  v.length <= max ? v.join(', ') : `${v.slice(0, max).join(', ')} e altri ${v.length - max}`

export function calcolaSaluteDati(portafoglio: AssetMin[], liquidita: LiqMin[], adesso = new Date()): ProblemaDati[] {
  const out: ProblemaDati[] = []
  const posizioni = portafoglio.filter(a => (a.quantita_attuale ?? a.quantita ?? 0) > 0)

  // 1) asset senza ticker
  const senzaTicker = posizioni.filter(a => !a.ticker?.trim()).map(a => a.nome || a.asset || 'Asset senza nome')
  if (senzaTicker.length > 0) {
    out.push({
      id: 'senza-ticker',
      titolo: senzaTicker.length === 1 ? '1 asset senza ticker' : `${senzaTicker.length} asset senza ticker`,
      dettaglio: `${elenco(senzaTicker)}: senza ticker non ho prezzi live né analisi.`,
      href: '/dashboard/gestione?tab=portafoglio',
      azione: 'Apri il portafoglio',
    })
  }

  // 2) conti titoli non aggiornati da oltre 30 giorni (ignora i conti mai riconciliati)
  const perConto = new Map<string, number>()
  for (const a of posizioni) {
    if (!a.ultimo_aggiornamento_at) continue
    const t = new Date(a.ultimo_aggiornamento_at).getTime()
    if (Number.isNaN(t)) continue
    const k = a.conto?.trim() || 'Principale'
    perConto.set(k, Math.max(perConto.get(k) ?? 0, t))
  }
  const sogliaMs = GIORNI_MAX * 86_400_000
  const vecchi = [...perConto.entries()]
    .filter(([, t]) => adesso.getTime() - t > sogliaMs)
    .map(([c, t]) => `${c} (${Math.floor((adesso.getTime() - t) / 86_400_000)} gg)`)
  if (vecchi.length > 0) {
    out.push({
      id: 'conti-titoli-vecchi',
      titolo: vecchi.length === 1 ? 'Conto titoli non aggiornato' : `${vecchi.length} conti titoli non aggiornati`,
      dettaglio: `Ultimo aggiornamento oltre ${GIORNI_MAX} giorni fa: ${elenco(vecchi)}.`,
      href: '/dashboard/riconciliazione',
      azione: 'Riconcilia',
    })
  }

  // 3) conti di liquidità: ultimo mese registrato più di un mese indietro
  const adessoIdx = adesso.getFullYear() * 12 + adesso.getMonth()
  const ultimoPerConto = new Map<string, number>()
  for (const l of liquidita) {
    const m = (MESI as readonly string[]).indexOf(l.mese)
    if (m < 0) continue
    const idx = l.anno * 12 + m
    ultimoPerConto.set(l.conto, Math.max(ultimoPerConto.get(l.conto) ?? -1, idx))
  }
  const fermi = [...ultimoPerConto.entries()]
    .filter(([, idx]) => adessoIdx - idx >= 2)
    .map(([c, idx]) => `${c} (ultimo: ${MESI[idx % 12]} ${Math.floor(idx / 12)})`)
  if (fermi.length > 0) {
    out.push({
      id: 'liquidita-ferma',
      titolo: fermi.length === 1 ? 'Conto di liquidità fermo' : `${fermi.length} conti di liquidità fermi`,
      dettaglio: `Nessun saldo registrato da oltre un mese: ${elenco(fermi)}.`,
      href: '/dashboard/upload',
      azione: 'Importa dati',
    })
  }

  return out
}
