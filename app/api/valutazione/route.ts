// app/api/valutazione/route.ts
// GET ?tipo=prezzo&ticker=XXX  -> prezzo in valuta di quotazione (Yahoo, nessuna conversione in EUR)
// GET ?tipo=sec&ticker=XXX     -> bilanci annuali (10-K) e TTM (10-Q) da SEC EDGAR (dati XBRL ufficiali, gratuiti)
// I dati importati vengono salvati dal client nel DB: l'analisi non dipende da un collegamento live.
import { NextRequest, NextResponse } from 'next/server'
import { TICKER_VALIDO, nonAutorizzato, utenteCorrente } from '@/lib/apiAuth'
import type { Campo, Periodo, Settore } from '@/lib/valutazione'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const UA = process.env.SEC_USER_AGENT || 'NucleoFinanzaPersonale appfinanzapersonale.alert@gmail.com'

// ───────────── prezzo ─────────────

async function prezzo(ticker: string) {
  const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=5d`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  })
  if (!res.ok) return null
  const meta = (await res.json())?.chart?.result?.[0]?.meta
  const p: number | undefined = meta?.regularMarketPrice
  if (!p) return null
  const raw: string = meta?.currency ?? ''
  const pence = raw === 'GBp' || raw === 'GBX'
  return {
    prezzo: pence ? p / 100 : p,
    valuta: pence ? 'GBP' : raw.toUpperCase(),
    nome: (meta?.longName ?? meta?.shortName ?? null) as string | null,
    borsa: (meta?.fullExchangeName ?? meta?.exchangeName ?? null) as string | null,
    aggiornato: meta?.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : new Date().toISOString(),
    fonte: 'Yahoo Finance',
  }
}


// ───────────── prezzi storici (per la capitalizzazione a fine anno) ─────────────

interface StoricoPrezzi { pts: { t: number; c: number }[]; splits: { t: number; f: number }[] }

async function storicoPrezzi(ticker: string): Promise<StoricoPrezzi | null> {
  const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=10y&events=split`, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  })
  if (!res.ok) return null
  const r = (await res.json())?.chart?.result?.[0]
  const ts: number[] | undefined = r?.timestamp
  const cl: (number | null)[] | undefined = r?.indicators?.quote?.[0]?.close
  if (!ts || !cl) return null
  const pts = ts.map((t, i) => ({ t, c: cl[i] as number })).filter(p => p.c != null && Number.isFinite(p.c))
  const sp = (r?.events?.splits ?? {}) as Record<string, { date: number; numerator: number; denominator: number }>
  const splits = Object.values(sp).map(x => ({ t: x.date, f: x.numerator / x.denominator })).filter(x => Number.isFinite(x.f) && x.f > 0)
  return { pts, splits }
}

// Ultima chiusura entro la data, riportata al prezzo "come quotato allora" (Yahoo la restituisce rettificata per i frazionamenti)
function prezzoNonRettificato(st: StoricoPrezzi, data: string): { px: number; giorno: string } | null {
  const lim = new Date(data + 'T23:59:59Z').getTime() / 1000
  let ultimo: { t: number; c: number } | null = null
  for (const p of st.pts) { if (p.t <= lim) ultimo = p; else break }
  if (!ultimo || lim - ultimo.t > 10 * 86400) return null
  const fattore = st.splits.filter(x => x.t > ultimo!.t).reduce((a, x) => a * x.f, 1)
  return { px: ultimo.c * fattore, giorno: new Date(ultimo.t * 1000).toISOString().slice(0, 10) }
}

// ───────────── SEC EDGAR ─────────────

interface Fatto { start?: string; end: string; val: number; accn: string; fy?: number; fp?: string; form: string; filed: string }
type Fatti = Record<string, Record<string, { units: Record<string, Fatto[]> }>>

type Spec = { tag: string; unit: string; ns?: string }[]
const USD: (t: string) => { tag: string; unit: string } = t => ({ tag: t, unit: 'USD' })

// Più nomi contabili per la stessa voce: ogni società usa il suo, si prova in ordine
const FLUSSI: Partial<Record<Campo, Spec>> = {
  ricavi: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet', 'SalesRevenueGoodsNet'].map(USD),
  ebit: ['OperatingIncomeLoss'].map(USD),
  ammortamenti: ['DepreciationDepletionAndAmortization', 'DepreciationAndAmortization', 'DepreciationAmortizationAndAccretionNet', 'Depreciation'].map(USD),
  interessi: ['InterestExpense', 'InterestExpenseNonoperating', 'InterestExpenseDebt', 'InterestAndDebtExpense'].map(USD),
  utile_netto: ['NetIncomeLoss', 'ProfitLoss'].map(USD),
  cfo: ['NetCashProvidedByUsedInOperatingActivities'].map(USD),
  capex: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PaymentsForCapitalImprovements'].map(USD),
  eps: [{ tag: 'EarningsPerShareDiluted', unit: 'USD/shares' }, { tag: 'EarningsPerShareBasicAndDiluted', unit: 'USD/shares' }],
  dps: [{ tag: 'CommonStockDividendsPerShareDeclared', unit: 'USD/shares' }, { tag: 'CommonStockDividendsPerShareCashPaid', unit: 'USD/shares' }],
}
const ISTANTI: Partial<Record<Campo, Spec>> = {
  cassa: ['CashAndCashEquivalentsAtCarryingValue', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'].map(USD),
  patrimonio: ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'].map(USD),
  attivo: ['Assets'].map(USD),
}
const M = 1e6
const GG = 86400000

const giorni = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / GG

interface Pt { val: number; end: string; start?: string; form: string; accn: string; filed: string; tag: string }

// Serie di una voce: per ogni tag in ordine di priorità raccoglie i fatti, filtrando durata e modulo
function fatti(us: Record<string, { units: Record<string, Fatto[]> }>, spec: Spec): Pt[] {
  const out: Pt[] = []
  for (const s of spec) {
    const arr = us[s.tag]?.units?.[s.unit]
    if (!arr) continue
    for (const f of arr) out.push({ val: f.val, end: f.end, start: f.start, form: f.form, accn: f.accn, filed: f.filed, tag: s.tag })
  }
  return out
}

// per ogni data di chiusura tiene il fatto dell'ultimo deposito, con la priorità dei tag come spareggio
function perFine(pts: Pt[], spec: Spec, ok: (p: Pt) => boolean): Map<string, Pt> {
  const prio = (t: string) => spec.findIndex(s => s.tag === t)
  const m = new Map<string, Pt>()
  for (const p of pts.filter(ok)) {
    const k = p.end
    const cur = m.get(k)
    if (!cur || prio(p.tag) < prio(cur.tag) || (prio(p.tag) === prio(cur.tag) && p.filed > cur.filed)) m.set(k, p)
  }
  return m
}

const annuale = (p: Pt) => p.form.startsWith('10-K') && !!p.start && giorni(p.start, p.end) > 330 && giorni(p.start, p.end) < 400
const istante10K = (p: Pt) => p.form.startsWith('10-K') && !p.start

// Settore suggerito dal codice SIC della SEC (si può sempre cambiare). Berkshire Hathaway è una holding anche se il suo SIC è assicurativo.
function settoreDaSic(sic: number, cik: number): Settore | null {
  if (cik === 1067983) return 'holding'
  if (!Number.isFinite(sic)) return null
  if (sic >= 6020 && sic <= 6036) return 'banca'
  if (sic >= 6300 && sic <= 6399) return 'assicurazione'
  if (sic === 6798) return 'reit'
  if (sic === 6719) return 'holding'
  return 'industriale'
}

interface RisultatoSec {
  nome: string; cik: string
  periodi: Periodo[]
  avvisi: string[]
  classi: string[]
  settore: Settore | null
}

function debitoDi(us: Parameters<typeof fatti>[0], fine: string, modulo: (p: Pt) => boolean): { val: number; origine: string } | null {
  const get = (tag: string) => {
    const pts = fatti(us, [USD(tag)]).filter(p => !p.start && p.end === fine && modulo(p))
    pts.sort((a, b) => b.filed.localeCompare(a.filed))
    return pts[0] ?? null
  }
  const brevi = get('ShortTermBorrowings') ?? get('CommercialPaper')
  const lt = get('LongTermDebt')              // di norma include già la quota corrente
  if (lt) return { val: lt.val + (brevi?.val ?? 0), origine: brevi ? `LongTermDebt + ${brevi.tag}` : 'LongTermDebt' }
  const nc = get('LongTermDebtNoncurrent'), cor = get('LongTermDebtCurrent')
  if (nc || cor) return { val: (nc?.val ?? 0) + (cor?.val ?? 0) + (brevi?.val ?? 0), origine: `LongTermDebtNoncurrent + LongTermDebtCurrent${brevi ? ' + ' + brevi.tag : ''}` }
  const dc = get('DebtCurrent')               // include già i prestiti a breve
  if (dc) return { val: dc.val, origine: 'DebtCurrent' }
  return brevi ? { val: brevi.val, origine: brevi.tag } : null
}

async function importaSec(tickerIn: string): Promise<RisultatoSec | { errore: string }> {
  const headers = { 'User-Agent': UA, Accept: 'application/json' }
  const t = tickerIn.toUpperCase().replace('.', '-')

  const mappa = await fetch('https://www.sec.gov/files/company_tickers.json', { headers })
  if (!mappa.ok) return { errore: 'SEC non raggiungibile in questo momento: usa la scheda manuale o riprova più tardi.' }
  const lista = Object.values((await mappa.json()) as Record<string, { cik_str: number; ticker: string; title: string }>)
  const trovato = lista.find(x => x.ticker.toUpperCase() === t)
  if (!trovato) return { errore: `Ticker ${tickerIn} non presente negli archivi SEC (società non USA?): usa la scheda manuale.` }
  const cik = String(trovato.cik_str).padStart(10, '0')

  // più classi della stessa società (es. BRK-A / BRK-B): stesso codice SEC. Si valuta la società intera.
  const NON_ORDINARIE = /-(P[A-Z]?|W[A-Z]?|U|R)$/
  const classi = [...new Set(lista.filter(x => x.cik_str === trovato.cik_str && !NON_ORDINARIE.test(x.ticker.toUpperCase())).map(x => x.ticker.toUpperCase()))].slice(0, 4)
  let rifTicker = tickerIn.toUpperCase()   // classe in cui sono espresse le azioni medie del bilancio
  let fattore = 1                          // quante azioni della classe digitata valgono una azione della classe di riferimento
  if (classi.length > 1) {
    const px: Record<string, number> = {}
    await Promise.all(classi.map(async c => { try { const q = await prezzo(c); if (q) px[c] = q.prezzo } catch { /* classe senza quotazione */ } }))
    const mio = px[tickerIn.toUpperCase()] ?? px[t]
    const alta = Object.entries(px).sort((a, b) => b[1] - a[1])[0]
    if (mio && alta && alta[1] / mio > 5) {
      const r = alta[1] / mio, ri = r > 100 ? Math.round(r / 10) * 10 : Math.round(r)
      rifTicker = alta[0]
      fattore = Math.abs(r - ri) / ri < 0.03 ? ri : r
    }
  }
  let settoreSuggerito: Settore | null = null
  try {
    const sub = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, { headers })
    if (sub.ok) settoreSuggerito = settoreDaSic(Number((await sub.json())?.sic), trovato.cik_str)
  } catch { settoreSuggerito = null }

  const r = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, { headers })
  if (!r.ok) return { errore: 'Dati XBRL non disponibili per questa società: usa la scheda manuale.' }
  const json = (await r.json()) as { entityName?: string; facts?: Fatti }
  const us = json.facts?.['us-gaap']
  if (!us) return { errore: 'La società non pubblica in US-GAAP (es. bilancio IFRS/20-F): usa la scheda manuale.' }
  const dei = json.facts?.['dei']
  const oggi = new Date().toISOString().slice(0, 10)
  const avvisi: string[] = []

  // ── bilanci annuali (ultimi 5)
  const serieFlussi = Object.fromEntries((Object.entries(FLUSSI) as [Campo, Spec][]).map(([c, sp]) => [c, perFine(fatti(us, sp), sp, annuale)])) as Record<string, Map<string, Pt>>
  const serieIstanti = Object.fromEntries((Object.entries(ISTANTI) as [Campo, Spec][]).map(([c, sp]) => [c, perFine(fatti(us, sp), sp, istante10K)])) as Record<string, Map<string, Pt>>
  const AZ_SPEC: Spec = ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageNumberOfSharesOutstandingBasicAndDiluted', 'WeightedAverageNumberOfSharesOutstandingBasic'].map(t => ({ tag: t, unit: 'shares' }))
  const azioniFY = perFine(fatti(us, AZ_SPEC), AZ_SPEC, annuale)

  const fineAnni = [...(serieFlussi.ricavi?.keys() ?? []), ...(serieFlussi.utile_netto?.keys() ?? []), ...(serieFlussi.cfo?.keys() ?? [])]
  const fini = [...new Set(fineAnni)].sort().slice(-5)
  if (fini.length === 0) return { errore: 'Nessun bilancio annuale (10-K) trovato per questa società: usa la scheda manuale.' }

  const periodi: Periodo[] = fini.map(fine => {
    const valori: Periodo['valori'] = {}
    const origine: NonNullable<Periodo['origine']> = {}
    const metti = (c: Campo, v: number | null, o: string) => { valori[c] = v; if (v != null) origine[c] = o }
    for (const c of Object.keys(FLUSSI) as Campo[]) {
      const p = serieFlussi[c]?.get(fine)
      const perAz = c === 'eps' || c === 'dps'
      metti(c, p ? (perAz ? p.val : p.val / M) : null, p ? `${p.tag} · ${p.form} dep. ${p.filed}` : '')
    }
    if (valori.capex != null) valori.capex = Math.abs(valori.capex)
    if (valori.interessi != null) valori.interessi = Math.abs(valori.interessi)
    for (const c of Object.keys(ISTANTI) as Campo[]) {
      const p = serieIstanti[c]?.get(fine)
      metti(c, p ? p.val / M : null, p ? `${p.tag} · ${p.form} dep. ${p.filed}` : '')
    }
    const d = debitoDi(us, fine, istante10K)
    metti('debito', d ? d.val / M : null, d ? `${d.origine} · 10-K` : '')
    const az = azioniFY.get(fine)
    metti('azioni', az ? (az.val * fattore) / M : null, az ? `${az.tag} · ${az.form} dep. ${az.filed}${fattore > 1 ? ` · riportate alla classe ${tickerIn.toUpperCase()} (1 ${rifTicker} = ${fattore.toLocaleString('it-IT', { maximumFractionDigits: 0 })})` : ''}` : '')
    if (fattore > 1) { valori.eps = null; valori.dps = null; delete origine.eps; delete origine.dps }   // sono riferiti alla classe di riferimento: si ricalcolano da utile e azioni
    const anno = Number(fine.slice(0, 4))
    return {
      id: `FY${fine.slice(0, 4)}`, etichetta: `FY${anno}`, tipo: 'FY', fine, valuta: 'USD',
      fonte: 'SEC EDGAR — 10-K (XBRL)', aggiornato: oggi, valori, manuali: {}, origine,
    }
  })

  // ── capitalizzazione a fine anno: prezzo di fine anno (non rettificato) × azioni in circolazione dalla copertina del 10-K di quell'anno
  const copertine = (dei?.['EntityCommonStockSharesOutstanding']?.units?.shares ?? []).filter(x => x.form.startsWith('10-K'))
  let storico: StoricoPrezzi | null = null
  // azioni (nella classe di riferimento) più vicine a una data: copertine con tutte le classi, oppure azioni medie annuali
  const shTutte = dei?.['EntityCommonStockSharesOutstanding']?.units?.shares ?? []
  const gruppiCop = new Map<string, { end: string; vals: number[] }>()
  shTutte.forEach(x => { const k = `${x.accn}|${x.end}`; const g = gruppiCop.get(k) ?? { end: x.end, vals: [] }; g.vals.push(x.val); gruppiCop.set(k, g) })
  const azioniVicine = (fine: string): { azRif: number; via: string } | null => {
    const cand: { end: string; azRif: number; via: string }[] = []
    gruppiCop.forEach(g => { if (g.vals.length >= 2) { const v = [...g.vals].sort((x, y) => x - y); cand.push({ end: g.end, azRif: v[0] + v[v.length - 1] / fattore, via: 'copertina' }) } })
    azioniFY.forEach((pt, end) => cand.push({ end, azRif: pt.val, via: 'azioni medie' }))
    if (cand.length === 0) return null
    cand.sort((x, y) => Math.abs(giorni(fine, x.end)) - Math.abs(giorni(fine, y.end)))
    const c = cand[0], d = Math.round(Math.abs(giorni(fine, c.end)))
    return { azRif: c.azRif, via: d > 120 ? `${c.via} del ${c.end} (stima: dato di ${d} giorni ${giorni(fine, c.end) > 0 ? 'dopo' : 'prima'})` : `${c.via} del ${c.end}` }
  }
  let scalaRif = 1   // se la cronologia della classe di riferimento non c'è, si usa quella della classe digitata × rapporto
  try { storico = await storicoPrezzi(rifTicker) } catch { storico = null }
  if (!storico && rifTicker !== tickerIn.toUpperCase()) {
    try { storico = await storicoPrezzi(tickerIn.toUpperCase()); scalaRif = fattore } catch { storico = null }
  }
  if (!storico) avvisi.push('Prezzi storici non disponibili da Yahoo: la capitalizzazione a fine anno resta N/D (puoi inserirla a mano per avere i multipli storici).')
  const dettagli: string[] = []
  for (const per of periodi) {
    if (!storico) break
    const pz = prezzoNonRettificato(storico, per.fine)
    if (!pz) { dettagli.push(`${per.fine}: prezzo non trovato`); continue }
    const azMedie = azioniFY.get(per.fine)
    if (fattore > 1) {
      // classi di valore molto diverso: azioni totali espresse nella classe di riferimento = classe piccola + classe grande ÷ rapporto
      const dopoM = copertine.filter(x => giorni(per.fine, x.filed) > 0 && giorni(per.fine, x.filed) < 200).sort((x, y) => x.filed.localeCompare(y.filed))
      const vals = dopoM[0] ? dopoM.filter(x => x.accn === dopoM[0].accn).map(x => x.val).sort((x, y) => x - y) : []
      let azRif: number | null = null, via = ''
      if (vals.length >= 2) { azRif = vals[0] + vals[vals.length - 1] / fattore; via = `copertina del 10-K (${(vals[0] / M).toFixed(3)} mln + ${(vals[vals.length - 1] / M).toFixed(0)} mln ÷ ${fattore.toLocaleString('it-IT', { maximumFractionDigits: 0 })})` }
      else if (azMedie) { azRif = azMedie.val; via = 'azioni medie dell\'anno' }
      else { const v = azioniVicine(per.fine); if (v) { azRif = v.azRif; via = v.via } }
      if (azRif == null) { dettagli.push(`${per.fine}: azioni non trovate`); continue }
      per.valori.cap = (pz.px * scalaRif * azRif) / M
      per.valori.azioni = (azRif * fattore) / M
      per.origine = { ...(per.origine ?? {}), cap: `Prezzo ${rifTicker} del ${pz.giorno} (${(pz.px * scalaRif).toFixed(2)}) × ${(azRif / M).toFixed(3)} mln azioni equivalenti: ${via}`, azioni: `Riportate alla classe ${tickerIn.toUpperCase()}: ${via}` }
      continue
    }
    const dopo = copertine.filter(x => giorni(per.fine, x.filed) > 0 && giorni(per.fine, x.filed) < 200).sort((a, b) => a.filed.localeCompare(b.filed))
    const prima = dopo[0]
    if (prima) {
      const azioniCop = dopo.filter(x => x.accn === prima.accn).reduce((a, x) => a + x.val, 0)
      per.valori.cap = (pz.px * azioniCop) / M
      per.origine = { ...(per.origine ?? {}), cap: `Prezzo Yahoo del ${pz.giorno} (${pz.px.toFixed(2)}) × ${(azioniCop / M).toFixed(1)} mln azioni dalla copertina del 10-K` }
    } else if (azMedie) {
      per.valori.cap = (pz.px * azMedie.val) / M
      per.origine = { ...(per.origine ?? {}), cap: `Prezzo Yahoo del ${pz.giorno} (${pz.px.toFixed(2)}) × ${(azMedie.val / M).toFixed(1)} mln azioni medie dell'anno (copertina del 10-K non disponibile)` }
    }
  }

  // ── TTM: ultimo anno + cumulato corrente − cumulato dell'anno prima (dai 10-Q); bilancio dall'ultimo trimestre
  const ultimaFY = fini[fini.length - 1]
  const cumulati = (c: Campo) => {
    const sp = FLUSSI[c]!
    return fatti(us, sp).filter(p => p.form === '10-Q' && p.start && giorni(p.start, p.end) > 80 && giorni(p.start, p.end) < 290 && p.end > ultimaFY)
  }
  const rif = cumulati('ricavi').concat(cumulati('utile_netto')).sort((a, b) => b.end.localeCompare(a.end))[0]
  if (rif) {
    const fineQ = rif.end
    const durata = giorni(rif.start!, rif.end)
    const trova = (c: Campo): { cur: Pt; prev: Pt } | null => {
      const sp = FLUSSI[c]!
      const ps = cumulati(c).filter(p => p.end === fineQ && Math.abs(giorni(p.start!, p.end) - durata) < 12)
      const cur = ps.sort((a, b) => (sp.findIndex(s => s.tag === a.tag) - sp.findIndex(s => s.tag === b.tag)) || b.filed.localeCompare(a.filed))[0]
      if (!cur) return null
      const prev = fatti(us, sp).filter(p => p.tag === cur.tag && p.start && Math.abs(giorni(p.start, p.end) - durata) < 12 && Math.abs(giorni(p.end, fineQ) - 365) < 12)
        .sort((a, b) => b.filed.localeCompare(a.filed))[0]
      return prev ? { cur, prev } : null
    }
    const ult = periodi[periodi.length - 1]
    const valori: Periodo['valori'] = {}
    const origine: NonNullable<Periodo['origine']> = {}
    for (const c of Object.keys(FLUSSI) as Campo[]) {
      const base = ult.valori[c]
      const k = trova(c)
      if (base == null || !k) { valori[c] = null; continue }
      const perAz = c === 'eps' || c === 'dps'
      const delta = k.cur.val - k.prev.val
      const tot = (perAz ? base + delta : base + delta / M)
      valori[c] = c === 'capex' || c === 'interessi' ? Math.abs(tot) : tot
      origine[c] = `${k.cur.tag} · ${ult.etichetta} + cumulato 10-Q ${fineQ} − anno prima`
    }
    // bilancio: ultimo trimestre disponibile
    const istQ = (tag: string) => fatti(us, [USD(tag)]).filter(p => p.form === '10-Q' && !p.start && p.end === fineQ).sort((a, b) => b.filed.localeCompare(a.filed))[0]
    for (const c of Object.keys(ISTANTI) as Campo[]) {
      const sp = ISTANTI[c]!
      let hit: Pt | undefined
      for (const s of sp) { hit = istQ(s.tag); if (hit) break }
      valori[c] = hit ? hit.val / M : null
      if (hit) origine[c] = `${hit.tag} · 10-Q ${fineQ}`
    }
    const dq = debitoDi(us, fineQ, p => p.form === '10-Q')
    valori.debito = dq ? dq.val / M : null
    if (dq) origine.debito = `${dq.origine} · 10-Q ${fineQ}`
    periodi.push({ id: 'TTM', etichetta: `TTM a ${fineQ}`, tipo: 'TTM', fine: fineQ, valuta: 'USD', fonte: 'SEC EDGAR — 10-K + 10-Q (XBRL)', aggiornato: oggi, valori, manuali: {}, origine })
  }

  // ── azioni in circolazione oggi: serve per la market cap
  const target = periodi[periodi.length - 1]
  const sh = dei?.['EntityCommonStockSharesOutstanding']?.units?.shares
  const ultimaMedia = () => {
    const tutte = fatti(us, AZ_SPEC).filter(p => p.start && giorni(p.start, p.end) > 60).sort((x, y) => y.end.localeCompare(x.end) || x.filed.localeCompare(y.filed) * -1)
    return tutte[0] ?? null
  }
  if (fattore > 1) {
    const u = ultimaMedia()
    const ultimoSh = sh && sh.length ? [...sh].sort((x, y) => y.filed.localeCompare(x.filed) || y.end.localeCompare(x.end)) : []
    const gruppo = ultimoSh.length ? ultimoSh.filter(x => x.accn === ultimoSh[0].accn && x.end === ultimoSh[0].end).map(x => x.val).sort((x, y) => x - y) : []
    if (gruppo.length >= 2) {
      const azRif = gruppo[0] + gruppo[gruppo.length - 1] / fattore
      target.valori.azioni = (azRif * fattore) / M
      target.origine = { ...(target.origine ?? {}), azioni: `Copertina ${ultimoSh[0].form} del ${ultimoSh[0].end}: tutte le classi riportate alla classe ${tickerIn.toUpperCase()}` }
    } else if (u) {
      target.valori.azioni = (u.val * fattore) / M
      target.origine = { ...(target.origine ?? {}), azioni: `Azioni medie ${u.end} (${u.form}) equivalenti ${rifTicker}, riportate alla classe ${tickerIn.toUpperCase()}` }
    }
  } else if (sh && sh.length) {
    const ultimo = [...sh].sort((x, y) => y.filed.localeCompare(x.filed) || y.end.localeCompare(x.end))
    // più classi azionarie di valore simile: somma i valori dichiarati nello stesso deposito
    const stessoDep = ultimo.filter(x => x.accn === ultimo[0].accn && x.end === ultimo[0].end)
    target.valori.azioni = stessoDep.reduce((acc, x) => acc + x.val, 0) / M
    target.origine = { ...(target.origine ?? {}), azioni: `Azioni in circolazione (copertina ${ultimo[0].form}, ${ultimo[0].end})` }
    if (stessoDep.length > 1) avvisi.push('La società ha più classi di azioni di valore simile: ho sommato quelle dichiarate nel deposito.')
  } else {
    const u = ultimaMedia()
    if (u) {
      target.valori.azioni = u.val / M
      target.origine = { ...(target.origine ?? {}), azioni: `Azioni medie ${u.end} (${u.form}): copertina non disponibile` }
    }
  }
  if (!periodi.some(x => x.valori.cap != null)) avvisi.push(`Capitalizzazione a fine anno non calcolata: prezzi storici ${storico ? `ok (${storico.pts.length} giorni, dal ${storico.pts[0] ? new Date(storico.pts[0].t * 1000).toISOString().slice(0, 10) : '?'} al ${storico.pts.length ? new Date(storico.pts[storico.pts.length - 1].t * 1000).toISOString().slice(0, 10) : '?'})` : 'non disponibili'}, classi ${classi.join('/') || 'nessuna'}, riferimento ${rifTicker}, rapporto ${fattore}, copertine 10-K trovate ${copertine.length}, azioni medie annuali trovate ${azioniFY.size}. ${dettagli.slice(0, 5).join('; ')}`)
  if (fattore > 1) avvisi.push(`Società con più classi (${classi.join(', ')}): valuto l'intera società e riporto i valori per azione alla classe ${tickerIn.toUpperCase()} (1 ${rifTicker} = ${fattore.toLocaleString('it-IT', { maximumFractionDigits: 0 })} ${tickerIn.toUpperCase()}). Il verdetto è lo stesso per ogni classe.`)

  avvisi.push('Debito finanziario: somma delle voci XBRL disponibili, leasing operativi esclusi. Verifica sul 10-K se serve precisione.')
  avvisi.push('Dividendi, EPS e altre voci non presenti nel bilancio restano N/D: puoi completarli a mano nella scheda.')
  return { nome: json.entityName ?? trovato.title, cik, periodi, avvisi, classi, settore: settoreSuggerito }
}

export async function GET(req: NextRequest) {
  if (!(await utenteCorrente())) return nonAutorizzato()
  const tipo = req.nextUrl.searchParams.get('tipo')
  const ticker = (req.nextUrl.searchParams.get('ticker') ?? '').trim()
  if (!TICKER_VALIDO.test(ticker)) return NextResponse.json({ error: 'Ticker non valido' }, { status: 400 })
  try {
    if (tipo === 'prezzo') {
      const p = await prezzo(ticker)
      return p ? NextResponse.json(p) : NextResponse.json({ error: 'Prezzo non disponibile' }, { status: 404 })
    }
    if (tipo === 'sec') {
      const r = await importaSec(ticker)
      return 'errore' in r ? NextResponse.json({ error: r.errore }, { status: 404 }) : NextResponse.json(r)
    }
    return NextResponse.json({ error: 'Tipo non valido' }, { status: 400 })
  } catch {
    return NextResponse.json({ error: 'Servizio dati non raggiungibile: riprova o usa la scheda manuale.' }, { status: 502 })
  }
}
