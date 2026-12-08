'use client'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import {
  AssetPortafoglio, Liquidita, ContoFlag, AccumuloAsset, AccumuloTranche,
  statoAttuale, PROFILO_DINAMICO_LABEL,
} from '@/types'
import {
  calcolaPianoAsset, pesiDistribuzione, ripartisciRiserva, SOGLIE_DEFAULT,
  type Distribuzione, type PianoConfig, type PianoAsset, type RigaPiano,
} from '@/lib/pianoAccumulo'
import InfoAccumuloModal from '@/components/InfoAccumuloModal'
import LiquidTabs, { LiquidPanel } from '@/components/ui/LiquidTabs'
import Drawer from '@/components/ui/Drawer'

type QuoteInfo = { price: number; high52: number | null; changeFromHigh: number | null; changeFromMonth: number | null }

interface Props {
  portafoglio: AssetPortafoglio[]
  liquidita: Liquidita[]
  prezziAttuali: Record<string, QuoteInfo>
  behaviorLabel: string | null
  pmcMaxAumento?: number | null      // %, es. 2 = max +2% sul PMC
  bonusSottoPmc?: number | null      // frazione, 0.5 = +50% se la soglia è sotto PMC
  moltMax?: number | null
  onSaved?: () => void
  onSimula?: (assetId: string, importo: number) => void
  onAggiornaPrezzi?: () => void | Promise<void>
  loadingPrezzi?: boolean
  onBack?: () => void
}

interface DraftSoglia { soglia: number; peso: number }
interface DraftAsset { portafoglioId: string; quotaPct: string; distribuzione: Distribuzione; soglie: DraftSoglia[] }


const nf = (n: number, d = 0) => n.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d })
const eur = (n: number) => `€${nf(n)}`
const prz = (n: number) => `€${nf(n, 2)}`
const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')))

function valoreAttualeAsset(a: AssetPortafoglio, prezzi: Record<string, QuoteInfo>): number {
  const { quantita, prezzoCarico } = statoAttuale(a)
  const p = a.ticker && prezzi[a.ticker] ? prezzi[a.ticker].price : prezzoCarico
  return p * quantita
}

function ribassoDa(q?: QuoteInfo): number {
  if (!q) return 0
  if (q.changeFromHigh != null) return Math.max(0, -q.changeFromHigh) / 100
  if (q.high52) return Math.max(0, (q.high52 - q.price) / q.high52)
  return 0
}

function pesiEffettivi(d: DraftAsset): number[] {
  if (d.distribuzione === 'manuale') return d.soglie.map(s => s.peso)
  return pesiDistribuzione(d.soglie.length, d.distribuzione)
}

const nuovaDraft = (portafoglioId: string): DraftAsset => ({
  portafoglioId, quotaPct: '', distribuzione: 'crescente',
  soglie: SOGLIE_DEFAULT.map(s => ({ soglia: s, peso: 0 })),
})

/* ───────── Scala delle soglie: tranche dall'alto in basso e posizione attuale ───────── */
function ScalaSoglie({ righe, ribasso, haPrezzo, quota, config, avvisi }: { righe: RigaPiano[]; ribasso: number; haPrezzo: boolean; quota: number; config: PianoConfig; avvisi: AccumuloTranche[] }) {
  const [aperta, setAperta] = useState<number | null>(null)
  const prima = righe.findIndex(r => !r.scattata)
  const idxOra = prima === -1 ? righe.length : prima
  const prossima = prima === -1 ? null : righe[prima]
  const marker = (
    <li className="relative -ml-[2px] my-1 flex items-center justify-between gap-2 rounded-lg bg-brand-50 ring-1 ring-brand-100 pl-4 pr-2.5 py-1.5">
      <span aria-hidden className="absolute -left-[7px] top-1/2 -translate-y-1/2 w-3 h-3 rotate-45 bg-brand-600" />
      <span className="text-xs font-semibold text-brand-700">Ora −{nf(ribasso * 100, 1)}% dal massimo</span>
      {prossima && <span className="text-[11px] text-gray-500 whitespace-nowrap">−{nf(Math.max(0, prossima.sogliaPct - ribasso * 100), 1)} pt alla prossima</span>}
    </li>
  )
  return (
    <ol className="relative ml-2 border-l-2 border-surface-200 mt-2" aria-label="Scala delle soglie">
      {righe.map((r, i) => (
        <Fragment key={r.sogliaPct}>
          {haPrezzo && i === idxOra && marker}
          <li className="relative pl-4">
            <span aria-hidden className={`absolute -left-[7px] top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 ${r.ora ? 'bg-brand-600 border-brand-600' : r.storica ? 'bg-surface-300 border-surface-300' : 'bg-white border-surface-300'}`} />
            <button type="button" onClick={() => setAperta(aperta === r.sogliaPct ? null : r.sogliaPct)} aria-expanded={aperta === r.sogliaPct}
              className={`w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl px-2 text-left hover:bg-surface-50 ${r.ora ? 'bg-brand-50' : ''}`}>
              <span className="text-xs">
              <span className={`font-semibold tabular-nums ${r.scattata ? 'text-brand-700' : 'text-gray-700'}`}>−{nf(r.sogliaPct)}%</span>
              <span className="text-gray-400"> · {prz(r.prezzoRif)}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="text-xs font-semibold tabular-nums text-gray-800">{eur(r.importo)}</span>
              <StatoChip r={r} breve />
            </span>
              <span aria-hidden className="text-xs text-gray-400">{aperta === r.sogliaPct ? '▴' : '▾'}</span>
            </button>
            {aperta === r.sogliaPct && (
              <div className="px-2 py-2 space-y-2">
                <DettaglioCalcolo r={r} quota={quota} config={config} />
                {avvisi.filter(t => Number(t.soglia_pct) === r.sogliaPct && (t.attivazioni ?? 0) > 0).map(t => (
                  <p key={t.id} className="text-xs text-gray-500">Avvisi inviati: {t.attivazioni}{t.ultima_notifica_at ? `, ultimo il ${new Date(t.ultima_notifica_at).toLocaleDateString('it-IT')}` : ''}</p>
                ))}
              </div>
            )}
          </li>
        </Fragment>
      ))}
      {haPrezzo && idxOra === righe.length && marker}
    </ol>
  )
}

/* ───────── Barra capitale dell'asset ───────── */
function BarraCapitale({ piano }: { piano: PianoAsset }) {
  const q = piano.quota
  if (q <= 0) return null
  const storico = piano.righe.filter(r => r.storica).reduce((s, r) => s + r.importo, 0)
  const w = (v: number) => `${Math.min(Math.max((v / q) * 100, 0), 100)}%`
  const libero = Math.max(0, q - storico - piano.importoOra - piano.importoInAttesa)
  return (
    <div>
      <div className="flex h-2.5 rounded-full overflow-hidden bg-surface-100">
        <div className="bg-surface-300" style={{ width: w(storico) }} title="Tranche già sbloccate" />
        <div className="bg-brand-600" style={{ width: w(piano.importoOra) }} title="Da investire ora" />
        <div className="bg-brand-200" style={{ width: w(piano.importoInAttesa) }} title="Previsto sulle prossime soglie" />
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1.5 text-[10px] text-gray-500">
        <span><i className="inline-block w-2 h-2 rounded-sm bg-surface-300 mr-1" />già sbloccate {eur(storico)}</span>
        <span><i className="inline-block w-2 h-2 rounded-sm bg-brand-600 mr-1" />ora {eur(piano.importoOra)}</span>
        <span><i className="inline-block w-2 h-2 rounded-sm bg-brand-200 mr-1" />prossime soglie {eur(piano.importoInAttesa)}</span>
        <span><i className="inline-block w-2 h-2 rounded-sm bg-surface-100 border border-surface-200 mr-1" />libero {eur(libero)}</span>
      </div>
    </div>
  )
}

/* ───────── Tabella tranche: righe cliccabili con calcolo passo-passo ───────── */
function StatoChip({ r, breve = false }: { r: RigaPiano; breve?: boolean }) {
  if (r.ora) return <span title="Da investire ora" className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-brand-600 text-white whitespace-nowrap">{breve ? 'Ora' : 'Da investire ora'}</span>
  if (r.storica) return <span title="Già sbloccata" className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-surface-100 text-gray-500 whitespace-nowrap">{breve ? 'Fatta' : 'Già sbloccata'}</span>
  return <span title="In attesa" className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-accent2-50 text-accent2-700 ring-1 ring-accent2-100 whitespace-nowrap">{breve ? 'Attesa' : 'In attesa'}</span>
}

function Passaggio({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="shrink-0 w-5 h-5 mt-0.5 rounded-full bg-white ring-1 ring-surface-200 text-gray-500 text-[11px] font-semibold flex items-center justify-center">{n}</span>
      <span>{children}</span>
    </li>
  )
}

function DettaglioCalcolo({ r, quota, config }: { r: RigaPiano; quota: number; config: PianoConfig }) {
  if (r.storica) {
    return <p className="text-xs text-gray-500 leading-relaxed">Questa soglia è già stata superata: si presume che tu abbia già investito la tranche base ({eur(r.base)}), quindi non viene proposto nulla di nuovo.</p>
  }
  const sotto = r.pmcPrima > 0 ? ((r.pmcPrima - r.prezzoRif) / r.pmcPrima) * 100 : 0
  const molt = nf(r.moltiplicatore, 2)
  const g = (t: React.ReactNode) => <strong className="text-gray-800">{t}</strong>
  return (
    <ol className="space-y-2 text-xs text-gray-600 leading-relaxed">
      <Passaggio n={1}>{g('Tranche base')}: quota dell&apos;asset {eur(quota)} × peso {nf(r.pesoPct, 0)}% = {g(eur(r.base))}</Passaggio>
      <Passaggio n={2}>
        {r.sottoPmc ? (
          <>{g('Sei sotto PMC')}: il prezzo {!r.scattata && 'ipotetico '}({prz(r.prezzoRif)}) è sotto il tuo PMC ({prz(r.pmcPrima)}) del {nf(sotto, 1)}%, quindi la tranche aumenta del {nf(config.bonusSottoPmc * 100)}% (×{molt}){1 + config.bonusSottoPmc > config.moltMax + 1e-9 && <>, fermata dal tetto ×{nf(config.moltMax, 1)}</>}.
            Quindi {eur(r.base)} × {molt} = {g(eur(r.base * r.moltiplicatore))}</>
        ) : (
          <>{g('Sei sopra PMC')}: il prezzo {!r.scattata && 'ipotetico '}({prz(r.prezzoRif)}) è sopra il tuo PMC ({prz(r.pmcPrima)}), quindi nessun bonus: {g('×1')}.</>
        )}
        {r.limitataDaQuota && <> Ridotto a {g(eur(r.lordo))}: non puoi superare la quota residua dell&apos;asset.</>}
      </Passaggio>
      {!r.sottoPmc && config.limitePmc != null && (
        <Passaggio n={3}>
          {g('Limite PMC')}: il nuovo PMC non può salire oltre +{nf(config.limitePmc * 100, 1)}%.{' '}
          {r.limitataDaPmc ? <>Per rispettarlo l&apos;importo scende a {g(eur(r.importo))}.</> : <>Con questo importo il limite è rispettato.</>}
        </Passaggio>
      )}
      <li className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-surface-200 text-gray-700">
        <span>Importo consigliato: <strong className="text-sm text-brand-700 tabular-nums">{eur(r.importo)}</strong></span>
        {r.nuovoPmc != null && <span className="text-gray-500">PMC {prz(r.pmcPrima)} → {prz(r.nuovoPmc)}</span>}
      </li>
    </ol>
  )
}

function Blocco({ lettera, titolo, sub, children }: { lettera: string; titolo: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-surface-50 ring-1 ring-surface-200 p-3.5">
      <div className="flex items-start gap-2.5 mb-3">
        <span className="shrink-0 w-6 h-6 rounded-md bg-accent2-700 text-white text-xs font-bold flex items-center justify-center">{lettera}</span>
        <div>
          <p className="text-sm font-semibold text-gray-900 leading-tight">{titolo}</p>
          <p className="text-xs text-gray-500 mt-0.5 leading-snug">{sub}</p>
        </div>
      </div>
      {children}
    </div>
  )
}

export default function PianoAccumulo({
  portafoglio, liquidita, prezziAttuali, behaviorLabel,
  pmcMaxAumento, bonusSottoPmc, moltMax, onSaved, onSimula, onAggiornaPrezzi, loadingPrezzi, onBack,
}: Props) {
  const supabase = createClient()
  const profiloDinamico = behaviorLabel === PROFILO_DINAMICO_LABEL

  const [loading, setLoading] = useState(true)
  const [contoFlags, setContoFlags] = useState<ContoFlag[]>([])
  const [savingConto, setSavingConto] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<string>('tutti')
  const [foglio, setFoglio] = useState<'capitale' | 'regole' | null>(null)
  const [regola, setRegola] = useState<'sotto' | 'sopra' | null>(null)
  const [popup, setPopup] = useState<{ id: string; modo: 'modifica' | 'dettaglio' } | null>(null)
  const [oraAgg, setOraAgg] = useState<Date | null>(null)

  // Regole globali (profilo)
  const [limPmc, setLimPmc] = useState<string>(pmcMaxAumento != null ? String(pmcMaxAumento) : '2')
  const [limAttivo, setLimAttivo] = useState<boolean>(pmcMaxAumento != null)
  const [bonus, setBonus] = useState<string>(String(Math.round((bonusSottoPmc ?? 0.5) * 100)))
  const [mMax, setMMax] = useState<string>(String(moltMax ?? 2))
  const [savingRegole, setSavingRegole] = useState(false)
  const [msgRegole, setMsgRegole] = useState<string | null>(null)

  // Piano (bozza modificabile + copia salvata per sapere se ci sono modifiche)
  const [drafts, setDrafts] = useState<DraftAsset[]>([])
  const [savedSnap, setSavedSnap] = useState<string>('[]')
  const [savedTranche, setSavedTranche] = useState<AccumuloTranche[]>([])
  const [nuovaSoglia, setNuovaSoglia] = useState<Record<string, string>>({})
  const [aggiungi, setAggiungi] = useState<string>('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const snapshot = (d: DraftAsset[]) => JSON.stringify(d.map(x => ({ ...x, soglie: x.soglie.map(s => [s.soglia, x.distribuzione === 'manuale' ? s.peso : 0]) })))
  const dirty = snapshot(drafts) !== savedSnap

  const ordineMese = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
  const ultimiSaldiPerConto = useMemo(() => {
    const perConto: Record<string, { mese: string; saldo: number }> = {}
    liquidita.forEach(l => {
      const att = perConto[l.conto]
      if (!att || ordineMese.indexOf(l.mese) >= ordineMese.indexOf(att.mese)) perConto[l.conto] = { mese: l.mese, saldo: l.saldo }
    })
    return perConto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liquidita])

  async function caricaPiano() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }
    const [{ data: cf }, { data: aa }, { data: tt }] = await Promise.all([
      supabase.from('conto_flags').select('*').eq('user_id', user.id),
      supabase.from('accumulo_asset').select('*').eq('user_id', user.id),
      supabase.from('accumulo_tranche').select('*').eq('user_id', user.id),
    ])
    setContoFlags((cf as ContoFlag[]) ?? [])
    const assetRows = ((aa as AccumuloAsset[]) ?? []).filter(a => a.attivo)
    const trancheRows = (tt as AccumuloTranche[]) ?? []
    setSavedTranche(trancheRows)
    const d: DraftAsset[] = assetRows.map(a => ({
      portafoglioId: a.portafoglio_id,
      quotaPct: a.quota_pct != null ? String(a.quota_pct) : '',
      distribuzione: a.distribuzione,
      soglie: trancheRows
        .filter(t => t.portafoglio_id === a.portafoglio_id)
        .sort((x, y) => x.soglia_pct - y.soglia_pct)
        .map(t => ({ soglia: Number(t.soglia_pct), peso: Number(t.peso_pct) })),
    }))
    setDrafts(d)
    setSavedSnap(snapshot(d))
    setLoading(false)
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { caricaPiano() }, [])
  useEffect(() => { if (dirty) setMsg(null) }, [dirty])

  const isContoSvincolato = (conto: string) => contoFlags.find(c => c.conto === conto)?.svincolata ?? false
  async function toggleContoSvincolato(conto: string) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setSavingConto(conto)
    await supabase.from('conto_flags').upsert(
      { user_id: user.id, conto, svincolata: !isContoSvincolato(conto) },
      { onConflict: 'user_id,conto' }
    )
    const { data } = await supabase.from('conto_flags').select('*').eq('user_id', user.id)
    setContoFlags((data as ContoFlag[]) ?? [])
    setSavingConto(null)
  }

  async function aggiornaPrezzi() {
    await onAggiornaPrezzi?.()
    setOraAgg(new Date())
  }

  /* ───────── Riserva ───────── */
  const riservaAsset = portafoglio.filter(a => a.svincolato).reduce((s, a) => s + valoreAttualeAsset(a, prezziAttuali), 0)
  const riservaLiquidita = Object.entries(ultimiSaldiPerConto).filter(([c]) => isContoSvincolato(c)).reduce((s, [, v]) => s + v.saldo, 0)
  const riservaTotale = riservaAsset + riservaLiquidita
  const conti = [...new Set(liquidita.map(l => l.conto))]
  const datiAl = portafoglio.map(a => a.ultimo_aggiornamento_at).filter((x): x is string => !!x).sort().pop() ?? null
  const datiAlTxt = datiAl ? new Date(datiAl).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : null
  const fmtData = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : null)

  /* ───────── Regole ───────── */
  const config: PianoConfig = {
    bonusSottoPmc: Math.max(0, (num(bonus) ?? 50) / 100),
    moltMax: Math.max(1, num(mMax) ?? 2),
    limitePmc: limAttivo && num(limPmc) != null ? (num(limPmc) as number) / 100 : null,
  }

  async function salvaRegole() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setSavingRegole(true); setMsgRegole(null)
    const { error } = await supabase.from('profili').update({
      pmc_max_aumento_pct: limAttivo ? num(limPmc) : null,
      accumulo_bonus_pmc: config.bonusSottoPmc,
      accumulo_molt_max: config.moltMax,
    }).eq('user_id', user.id)
    setSavingRegole(false)
    setMsgRegole(error ? 'Errore nel salvataggio' : '✓ Salvato')
    if (!error) onSaved?.()
  }

  /* ───────── Calcolo piano (dal vivo sulla bozza) ───────── */
  const nelPiano = new Set(drafts.map(d => d.portafoglioId))
  const candidati = portafoglio.filter(a => a.id && !nelPiano.has(a.id) && a.ticker)
  const quote = ripartisciRiserva(riservaTotale, drafts.map(d => ({ id: d.portafoglioId, quotaPct: num(d.quotaPct) })))
  const sommaQuoteManuali = drafts.reduce((s, d) => s + (num(d.quotaPct) ?? 0), 0)

  const calcoli = drafts.map(d => {
    const asset = portafoglio.find(a => a.id === d.portafoglioId)
    if (!asset) return null
    const st = statoAttuale(asset)
    const q = asset.ticker ? prezziAttuali[asset.ticker] : undefined
    const prezzo = q?.price ?? st.prezzoCarico
    const ribasso = ribassoDa(q)
    const pesi = pesiEffettivi(d)
    const sommaPesi = pesi.reduce((s, p) => s + p, 0)
    const idsSalvati = new Map(savedTranche.filter(t => t.portafoglio_id === d.portafoglioId).map(t => [Number(t.soglia_pct), t.id]))
    const piano = calcolaPianoAsset({
      quota: quote.get(d.portafoglioId) ?? 0,
      tranche: d.soglie.map((s, i) => ({ id: idsSalvati.get(s.soglia), sogliaPct: s.soglia, pesoPct: pesi[i] ?? 0 })),
      prezzo, pmc: st.prezzoCarico, quantita: st.quantita, ribasso, config,
    })
    return { d, asset, st, q, prezzo, ribasso, pesi, sommaPesi, piano, haPrezzo: !!q }
  }).filter((x): x is NonNullable<typeof x> => x != null)

  const impegnatoOra = calcoli.reduce((s, c) => s + c.piano.importoOra, 0)
  const errori: string[] = []
  if (sommaQuoteManuali > 100.01) errori.push('Le quote manuali degli asset superano il 100%')
  for (const c of calcoli) {
    const nome = c.asset.nome || c.asset.descrizione || c.asset.ticker
    if (c.d.soglie.length === 0) errori.push(`${nome}: aggiungi almeno una soglia`)
    if (c.d.distribuzione === 'manuale' && Math.abs(c.sommaPesi - 100) > 0.01) errori.push(`${nome}: i pesi delle soglie devono sommare 100% (ora ${nf(c.sommaPesi, 0)}%)`)
  }

  /* ───────── Modifiche alla bozza ───────── */
  const aggiorna = (id: string, fn: (d: DraftAsset) => DraftAsset) =>
    setDrafts(prev => prev.map(d => (d.portafoglioId === id ? fn(d) : d)))

  function aggiungiSoglia(id: string) {
    const v = num(nuovaSoglia[id] ?? '')
    if (v == null || v <= 0 || v >= 100) return
    aggiorna(id, d => d.soglie.some(s => s.soglia === v)
      ? d
      : { ...d, soglie: [...d.soglie, { soglia: v, peso: 0 }].sort((a, b) => a.soglia - b.soglia) })
    setNuovaSoglia(p => ({ ...p, [id]: '' }))
  }

  function cambiaDistribuzione(id: string, tipo: Distribuzione) {
    aggiorna(id, d => {
      if (tipo === 'manuale') {
        const pesi = pesiEffettivi(d)
        return { ...d, distribuzione: tipo, soglie: d.soglie.map((s, i) => ({ ...s, peso: Math.round(pesi[i] ?? 0) })) }
      }
      return { ...d, distribuzione: tipo }
    })
  }

  async function salvaPiano() {
    if (errori.length > 0) { setMsg(errori[0]); return }
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setSaving(true); setMsg(null)
    try {
      const idsAttuali = new Set(drafts.map(d => d.portafoglioId))
      // asset tolti dal piano
      const { data: esistenti } = await supabase.from('accumulo_asset').select('portafoglio_id').eq('user_id', user.id)
      const daRimuovere = ((esistenti as { portafoglio_id: string }[]) ?? []).map(e => e.portafoglio_id).filter(id => !idsAttuali.has(id))
      if (daRimuovere.length > 0) {
        await supabase.from('accumulo_tranche').delete().eq('user_id', user.id).in('portafoglio_id', daRimuovere)
        await supabase.from('accumulo_asset').delete().eq('user_id', user.id).in('portafoglio_id', daRimuovere)
      }
      for (const c of calcoli) {
        const { error: e1 } = await supabase.from('accumulo_asset').upsert({
          user_id: user.id, portafoglio_id: c.d.portafoglioId, attivo: true,
          quota_pct: num(c.d.quotaPct), distribuzione: c.d.distribuzione,
        }, { onConflict: 'portafoglio_id' })
        if (e1) throw e1
        // le soglie già note mantengono lo stato (evita alert doppi); le nuove partono già "scattate" se il ribasso le ha superate
        const prec = new Map(savedTranche.filter(t => t.portafoglio_id === c.d.portafoglioId).map(t => [Number(t.soglia_pct), t]))
        const massimoOra = c.ribasso > 0 && c.ribasso < 1 ? c.prezzo / (1 - c.ribasso) : c.prezzo
        const righe = c.d.soglie.map((s, i) => {
          const p0 = prec.get(s.soglia)
          const giaSuperata = c.ribasso * 100 >= s.soglia
          return {
            user_id: user.id, portafoglio_id: c.d.portafoglioId, soglia_pct: s.soglia, peso_pct: c.pesi[i] ?? 0,
            in_breach: p0?.in_breach ?? giaSuperata,
            ultima_notifica_at: p0?.ultima_notifica_at ?? null,
            // la memoria degli avvisi si conserva; una soglia già superata alla creazione parte con il massimo attuale come riferimento
            attivazioni: p0?.attivazioni ?? 0,
            massimo_ultimo_avviso: p0 ? (p0.massimo_ultimo_avviso ?? null) : (giaSuperata ? massimoOra : null),
            prezzo_ultimo_avviso: p0 ? (p0.prezzo_ultimo_avviso ?? null) : (giaSuperata ? c.prezzo : null),
          }
        })
        const { error: e2 } = await supabase.from('accumulo_tranche').delete().eq('user_id', user.id).eq('portafoglio_id', c.d.portafoglioId)
        if (e2) throw e2
        if (righe.length > 0) {
          const { error: e3 } = await supabase.from('accumulo_tranche').insert(righe)
          if (e3) throw e3
        }
      }
      await caricaPiano()
      setMsg('✓ Piano salvato: alert e mail useranno questi importi')
      onSaved?.()
    } catch {
      setMsg('Errore nel salvataggio del piano (hai eseguito la migrazione SQL?)')
    }
    setSaving(false)
  }

  if (loading) return null

  const statoPrezzi = Object.keys(prezziAttuali).length > 0
    ? (oraAgg ? `Prezzi aggiornati alle ${oraAgg.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : 'Prezzi caricati')
    : 'Prezzi non ancora caricati'

  const bonusN = Math.max(0, parseFloat(bonus.replace(',', '.')) || 0)
  const mMaxN = Math.max(1, parseFloat(mMax.replace(',', '.')) || 1)
  const limN = !limAttivo || limPmc.trim() === '' ? null : Math.max(0, parseFloat(limPmc.replace(',', '.')) || 0)
  const moltEsempio = Math.min(mMaxN, 1 + bonusN / 100)

  const residua = Math.max(0, riservaTotale - impegnatoOra)


  function datiAsset(c: (typeof calcoli)[number]) {
    const id = c.d.portafoglioId
    return {
      id,
      nome: c.asset.nome || c.asset.descrizione || c.asset.ticker,
      pnl: c.st.prezzoCarico > 0 ? (c.prezzo / c.st.prezzoCarico - 1) * 100 : 0,
      quota: quote.get(id) ?? 0,
    }
  }

  // Popup "Modifica": soglie, quota e pesi (blocchi A e B uno sotto l'altro)
  function renderModifica(c: (typeof calcoli)[number]) {
    const { id, nome, pnl, quota } = datiAsset(c)
    void nome; void pnl
    return (
      <div className="space-y-4">
                      <div className="space-y-3">
                        <Blocco lettera="A" titolo="Soglie di ribasso dal massimo" sub="A quali ribassi vuoi comprare? Ogni soglia è un acquisto.">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {c.d.soglie.map((s, i) => (
                              <span key={s.soglia} className="inline-flex items-center gap-1 rounded-full bg-white ring-1 ring-surface-200 pl-2.5 pr-1.5 py-0.5 text-xs">
                                <span className="font-semibold text-gray-700 tabular-nums">−{nf(s.soglia)}%</span>
                                {c.d.distribuzione === 'manuale' && (
                                  <span className="inline-flex items-center">
                                    <input type="number" inputMode="decimal" min={0} max={100} value={s.peso}
                                      onChange={e => aggiorna(id, d => ({ ...d, soglie: d.soglie.map((x, j) => (j === i ? { ...x, peso: Number(e.target.value) } : x)) }))}
                                      className="w-12 rounded border border-surface-200 px-1 py-0.5 text-[11px] text-right" aria-label={`Peso soglia ${s.soglia}%`} />
                                    <span className="text-[10px] text-gray-400 ml-0.5">%</span>
                                  </span>
                                )}
                                <button onClick={() => aggiorna(id, d => ({ ...d, soglie: d.soglie.filter((_, j) => j !== i) }))}
                                  className="text-gray-300 hover:text-red-500 leading-none px-0.5" aria-label={`Togli soglia ${s.soglia}%`}>✕</button>
                              </span>
                            ))}
                            <span className="inline-flex items-center gap-1">
                              <input type="number" inputMode="decimal" min={1} max={99} placeholder="+ %" value={nuovaSoglia[id] ?? ''}
                                onChange={e => setNuovaSoglia(p => ({ ...p, [id]: e.target.value }))}
                                onKeyDown={e => { if (e.key === 'Enter') aggiungiSoglia(id) }}
                                className="w-16 rounded-full border border-surface-200 px-2.5 py-0.5 text-xs" />
                              <button onClick={() => aggiungiSoglia(id)} className="text-xs font-medium text-brand-700 hover:underline">Aggiungi</button>
                            </span>
                          </div>
                          {c.d.soglie.length === 0 && <p className="text-xs text-amber-700 mt-2">Aggiungi almeno una soglia per attivare il piano su questo asset.</p>}
                        </Blocco>

                        <Blocco lettera="B" titolo="Quota e pesi" sub="Quanta riserva assegni a questo asset e come la dividi tra le soglie.">
                          <div className="space-y-3">
                            <label className="block text-xs text-gray-600">
                              <span className="font-medium text-gray-800">Quota di riserva (%)</span>
                              <input type="number" inputMode="decimal" min={0} max={100} step="1" placeholder="parti uguali"
                                value={c.d.quotaPct} onChange={e => aggiorna(id, d => ({ ...d, quotaPct: e.target.value }))} className="input mt-1 !py-1.5" />
                              <span className="block text-[11px] text-gray-400 mt-0.5">= {eur(quota)}{c.d.quotaPct.trim() === '' ? ' · vuoto = riserva divisa in parti uguali tra gli asset' : ''}</span>
                            </label>
                            <label className="block text-xs text-gray-600">
                              <span className="font-medium text-gray-800">Pesi tra le soglie</span>
                              <select value={c.d.distribuzione} onChange={e => cambiaDistribuzione(id, e.target.value as Distribuzione)} className="input mt-1 !py-1.5">
                                <option value="uguale">Uguali</option>
                                <option value="crescente">Crescenti</option>
                                <option value="manuale">Manuali</option>
                              </select>
                              <span className="block text-[11px] text-gray-400 mt-0.5">
                                {c.d.distribuzione === 'uguale' && 'Ogni soglia riceve la stessa parte della quota.'}
                                {c.d.distribuzione === 'crescente' && 'Più il prezzo scende, più compri: l’ultima soglia pesa di più.'}
                                {c.d.distribuzione === 'manuale' && 'Decidi tu la % di ogni soglia (campi nelle soglie qui sopra).'}
                              </span>
                              {c.d.distribuzione === 'manuale' && (
                                <span className={`block text-[11px] mt-0.5 ${Math.abs(c.sommaPesi - 100) > 0.01 ? 'text-red-600' : 'text-gray-400'}`}>Somma pesi {nf(c.sommaPesi, 0)}% (deve fare 100%)</span>
                              )}
                            </label>
                          </div>
                        </Blocco>
                      </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-surface-100">
          <button onClick={() => { setDrafts(p => p.filter(x => x.portafoglioId !== id)); setPopup(null) }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 hover:border-red-300 transition-colors">
            🗑 Rimuovi dal piano
          </button>
          {errori.length > 0 && <span className="text-xs text-red-600">{errori[0]}</span>}
          <button onClick={async () => { await salvaPiano(); setPopup(null) }} disabled={saving || errori.length > 0} className="btn-primary !py-1.5 !px-4 text-xs">{saving ? 'Salvo…' : 'Salva'}</button>
        </div>
      </div>
    )
  }

  // Popup "Dettaglio": prezzo, scala delle soglie, capitale e tabella importi
  function renderSituazione(c: (typeof calcoli)[number]) {
    const { id, pnl } = datiAsset(c)
    return (
      <div className="space-y-4">
                      <div className="space-y-4 min-w-0">
                        <div className="grid grid-cols-3 gap-2 text-center">
                          {[
                            { l: 'Prezzo', v: c.haPrezzo ? prz(c.prezzo) : '–' },
                            { l: 'PMC', v: prz(c.st.prezzoCarico), s: c.haPrezzo ? `${pnl >= 0 ? '+' : '−'}${nf(Math.abs(pnl), 1)}%` : undefined, rosso: pnl < 0 },
                            { l: 'Dal massimo', v: c.haPrezzo ? `−${nf(c.ribasso * 100, 1)}%` : '–' },
                          ].map(k => (
                            <div key={k.l} className="rounded-lg bg-surface-50 ring-1 ring-surface-200 py-2">
                              <p className="text-[11px] text-gray-400">{k.l}</p>
                              <p className="text-sm font-semibold text-gray-800 tabular-nums">{k.v}</p>
                              {k.s && <p className={`text-[11px] tabular-nums ${k.rosso ? 'text-red-600' : 'text-brand-700'}`}>{k.s}</p>}
                            </div>
                          ))}
                        </div>
                        {!c.haPrezzo && <p className="text-xs text-amber-700">Prezzi non caricati: premi &quot;Aggiorna prezzi&quot; in alto.</p>}

                        {c.piano.righe.length > 0 && (
                          <>
                            <div>
                              <p className="text-sm font-semibold text-gray-800">Dove sei rispetto alle soglie</p>
                              <p className="text-xs text-gray-500">Tocca una soglia per vedere il calcolo.</p>
                              <ScalaSoglie righe={c.piano.righe} ribasso={c.ribasso} haPrezzo={c.haPrezzo} quota={c.piano.quota} config={config}
                                avvisi={savedTranche.filter(t => t.portafoglio_id === id)} />
                            </div>
                            <BarraCapitale piano={c.piano} />
                          </>
                        )}
                      </div>
        {onSimula && c.piano.importoOra > 0 && (
          <div className="flex justify-end">
            <button onClick={() => { setPopup(null); onSimula(id, c.piano.importoOra) }} className="text-xs font-medium text-brand-700 hover:underline">Simula l&apos;acquisto di adesso →</button>
          </div>
        )}
      </div>
    )
  }

  const popCalc = popup ? calcoli.find(c => c.d.portafoglioId === popup.id) ?? null : null

  const btn = 'min-h-[40px] rounded-xl bg-white ring-1 ring-surface-200 px-3.5 text-xs font-semibold text-accent2-700 hover:bg-accent2-50'
  const daComprare = calcoli.filter(c => c.piano.importoOra > 0).length
  const distanza = (c: (typeof calcoli)[number]) => {
    const p = c.piano.righe.find(r => !r.scattata)
    return p ? p.sogliaPct - c.ribasso * 100 : 999
  }
  const visibili = calcoli
    .filter(c => filtro === 'tutti' || (filtro === 'compra') === (c.piano.importoOra > 0))
    .sort((a, b) => b.piano.importoOra - a.piano.importoOra || distanza(a) - distanza(b))
  function chiudiRegole() {
    setLimPmc(pmcMaxAumento != null ? String(pmcMaxAumento) : '2'); setLimAttivo(pmcMaxAumento != null)
    setBonus(String(Math.round((bonusSottoPmc ?? 0.5) * 100))); setMMax(String(moltMax ?? 2)); setRegola(null)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {onBack && <button type="button" onClick={onBack} className={btn}>← Portafoglio</button>}
        <h2 className="num-display text-lg font-semibold text-gray-900 flex-1">Piano di accumulo</h2>
        <InfoAccumuloModal />
        <button type="button" onClick={aggiornaPrezzi} disabled={loadingPrezzi} className={btn} title={statoPrezzi}>
          {loadingPrezzi ? 'Aggiorno…' : oraAgg ? `↻ Prezzi ${oraAgg.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}` : '↻ Aggiorna prezzi'}
        </button>
        <button type="button" onClick={() => setFoglio('regole')} className={btn}>⚙ Regole</button>
      </div>

      {!profiloDinamico && <p className="text-xs text-amber-700">Il profilo non è su &quot;accumula sui crolli&quot;: alert e mail non indicheranno importi.</p>}

      <div className="rounded-2xl bg-white px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        {[
          { l: 'Da investire ora', v: eur(impegnatoOra), c: 'text-brand-700' },
          { l: 'Capitale di accumulo', v: eur(riservaTotale), c: 'text-gray-900' },
          { l: 'Residuo', v: eur(residua), c: 'text-gray-900' },
          { l: 'Asset nel piano', v: String(drafts.length), c: 'text-gray-900' },
        ].map(k => (
          <div key={k.l}><p className="text-xs text-gray-500">{k.l}</p><p className={`num-display tabular-nums text-2xl font-bold ${k.c}`}>{k.v}</p></div>
        ))}
        <button type="button" onClick={() => setFoglio('capitale')} className={`${btn} !bg-accent2-100`}>Vedi capitale</button>
      </div>

      {dirty && !popup && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-2">
          <span className="flex-1 text-xs text-amber-700">{errori[0] ?? msg ?? 'Modifiche non salvate'}</span>
          <button onClick={() => caricaPiano()} className={btn}>Annulla</button>
          <button onClick={salvaPiano} disabled={saving || errori.length > 0} className="btn-primary text-xs">Salva</button>
        </div>
      )}
      {!dirty && msg && <p className="text-xs text-gray-500">{msg}</p>}

      <LiquidTabs value={filtro} onChange={setFiltro} className="sm:max-w-md" items={[
        { key: 'tutti', label: `Tutti ${calcoli.length}` },
        { key: 'compra', label: `Da comprare ${daComprare}` },
        { key: 'attesa', label: `In attesa ${calcoli.length - daComprare}` },
      ]} />

      <LiquidPanel k={filtro}>
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {visibili.map(c => {
            const ora = c.piano.importoOra > 0
            const prossima = c.piano.righe.find(r => !r.scattata)
            return (
              <button key={c.d.portafoglioId} type="button" onClick={() => setPopup({ id: c.d.portafoglioId, modo: 'dettaglio' })}
                className={`text-left rounded-2xl bg-white p-5 space-y-3 hover:shadow-md transition-shadow ring-1 ${ora ? 'ring-2 ring-brand-600' : 'ring-surface-200'}`}>
                <span className="flex items-center justify-between gap-2">
                  <span className="text-lg font-semibold text-gray-900">{c.asset.ticker}</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${ora ? 'bg-brand-700 text-white' : 'bg-accent2-50 text-accent2-700'}`}>{ora ? `Compra ${eur(c.piano.importoOra)}` : 'In attesa'}</span>
                </span>
                <span className="block num-display text-2xl font-bold text-gray-900">{c.haPrezzo ? `−${nf(c.ribasso * 100, 1)}%` : '–'} <span className="text-xs font-normal text-gray-500">dal massimo</span></span>
                <span className="flex gap-1" aria-hidden>
                  {c.piano.righe.map(r => <span key={r.sogliaPct} className={`h-2 flex-1 rounded-full ${r.scattata ? 'bg-accent2-700' : 'bg-surface-200'}`} />)}
                </span>
                <span className="block text-xs text-gray-500">{!c.haPrezzo ? 'Aggiorna i prezzi' : prossima ? `Mancano ${nf(Math.max(0, distanza(c)), 1)} punti a −${nf(prossima.sogliaPct)}%` : 'Tutte le soglie superate'}</span>
              </button>
            )
          })}
          {filtro === 'tutti' && (
            <div className="rounded-2xl border border-dashed border-accent2-500 p-4 flex flex-col justify-center gap-2">
              <select value={aggiungi} aria-label="Asset da aggiungere" className="input text-xs w-full"
                onChange={e => { const v = e.target.value; if (!v) return; setDrafts(p => [...p, nuovaDraft(v)]); setPopup({ id: v, modo: 'modifica' }); setAggiungi('') }}>
                <option value="">+ Aggiungi asset…</option>
                {candidati.map(a => <option key={a.id} value={a.id}>{a.nome || a.descrizione || a.ticker} ({a.ticker})</option>)}
              </select>
            </div>
          )}
        </div>
        {visibili.length === 0 && filtro !== 'tutti' && <p className="text-sm text-gray-500 py-4">Nessun asset in questo stato.</p>}
      </LiquidPanel>

      <Drawer open={foglio === 'capitale'} onClose={() => setFoglio(null)} variant="center" title="Capitale di accumulo" subtitle={`${eur(riservaTotale)}${datiAlTxt ? `, dati al ${datiAlTxt}` : ''}`}>
        <div className="space-y-4">
          <p className="text-xs text-gray-500">I soldi che usi per comprare sui ribassi: conti inclusi e asset svincolati.</p>
          <div>
            <p className="text-sm font-semibold text-gray-800 mb-2">Conti, {eur(riservaLiquidita)}</p>
            {conti.map(conto => (
              <button key={conto} onClick={() => toggleContoSvincolato(conto)} disabled={savingConto === conto} aria-pressed={isContoSvincolato(conto)}
                className="w-full min-h-[44px] flex items-center justify-between border-b border-surface-100 text-sm text-left">
                <span>{conto} <span className="text-gray-500 tabular-nums">{eur(ultimiSaldiPerConto[conto]?.saldo ?? 0)}</span></span>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${isContoSvincolato(conto) ? 'bg-brand-100 text-brand-700' : 'bg-gray-100 text-gray-500'}`}>{isContoSvincolato(conto) ? '✓ Incluso' : 'Escluso'}</span>
              </button>
            ))}
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-800 mb-1">Asset di riserva, {eur(riservaAsset)}</p>
            {portafoglio.filter(a => a.svincolato).map(a => (
              <div key={a.id} className="flex justify-between gap-3 py-2 border-b border-surface-100 text-sm">
                <span className="truncate">{a.ticker || a.nome || a.descrizione}</span>
                <span className="tabular-nums font-semibold">{eur(valoreAttualeAsset(a, prezziAttuali))}</span>
              </div>
            ))}
            <p className="text-xs text-gray-500 mt-2">Sola lettura: si impostano nel Google Sheet.</p>
          </div>
        </div>
      </Drawer>

      <Drawer open={foglio === 'regole'} onClose={() => setFoglio(null)} variant="center" title="Regole" subtitle="Valgono per tutti gli asset">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {([
              { k: 'sotto', t: 'Sotto il PMC', v: `Bonus +${bonus || 0}%, tetto ×${mMax || 1}` },
              { k: 'sopra', t: 'Sopra il PMC', v: limN == null ? 'Nessun limite' : `PMC al massimo +${limPmc}%` },
            ] as const).map(x => (
              <button key={x.k} type="button" onClick={() => setRegola(x.k)} className="text-left rounded-2xl bg-accent2-50 p-4 hover:bg-accent2-100">
                <span className="block text-sm font-semibold text-gray-900">{x.t}</span>
                <span className="block text-xs text-gray-600 mt-1">{x.v}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-500">Non spendi mai più della quota assegnata all&apos;asset.</p>
          {msgRegole && <p className="text-xs text-gray-500">{msgRegole}</p>}
          <details className="text-xs text-gray-600">
            <summary className="cursor-pointer font-medium text-brand-700">Soglie in Anagrafica e riarmo</summary>
            <p className="mt-2">Per gli asset del piano contano solo le tranche sul ribasso dal massimo; la soglia mensile resta un avviso.</p>
            <p className="mt-2">Una tranche suona di nuovo solo dopo che il prezzo è risalito sopra la soglia e poi riscende.</p>
          </details>
        </div>
      </Drawer>

      <Drawer open={regola !== null} onClose={chiudiRegole} variant="center" closeOnBlankClick={false} title={regola === 'sopra' ? 'Sopra il PMC' : 'Sotto il PMC'}>
        <div className="space-y-3">
          {regola === 'sotto' && (<>{/* sotto PMC */}
              <div className="rounded-xl ring-1 ring-brand-100 bg-brand-50/50 p-4">
                <p className="text-sm font-semibold text-gray-900">📉 Soglia sotto il tuo PMC</p>
                <p className="text-xs text-gray-600 mt-1 leading-relaxed">Stai comprando a sconto, quindi compri un po&apos; di più.</p>
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <label className="block text-xs text-gray-600">
                    <span className="font-medium text-gray-800">Bonus acquisto (%)</span>
                    <input type="number" inputMode="decimal" min={0} step="5" value={bonus} onChange={e => setBonus(e.target.value)} className="input mt-1 !py-1.5" />
                    <span className="block text-[11px] text-gray-400 mt-1 leading-snug">Di quanto aumenti la tranche quando la soglia è sotto il PMC. Vale uguale per ogni soglia sotto il PMC (−10%, −15%…).</span>
                  </label>
                  <label className="block text-xs text-gray-600">
                    <span className="font-medium text-gray-800">Tetto massimo (×)</span>
                    <input type="number" inputMode="decimal" min={1} step="0.5" value={mMax} onChange={e => setMMax(e.target.value)} className="input mt-1 !py-1.5" />
                    <span className="block text-[11px] text-gray-400 mt-1 leading-snug">Il massimo per cui puoi moltiplicare la tranche. ×2 = mai più del doppio.</span>
                  </label>
                </div>
                <div className="mt-3 rounded-lg bg-white ring-1 ring-surface-200 p-3 text-xs text-gray-600 leading-relaxed">
                  <p className="font-medium text-gray-800 mb-0.5">Esempio con i tuoi valori</p>
                  Tranche €1.000 + bonus {nf(bonusN, 0)}% = {eur(1000 * (1 + bonusN / 100))}
                  {1 + bonusN / 100 > mMaxN + 1e-9 && <>, ma il tetto ×{nf(mMaxN, 2)} lo ferma a {eur(1000 * mMaxN)}</>}.
                  {' '}Compri <strong className="text-brand-700">{eur(1000 * moltEsempio)}</strong>.
                </div>
              </div></>)}
          {regola === 'sopra' && (<>{/* sopra PMC */}
              <div className="rounded-xl ring-1 ring-amber-100 bg-amber-50/50 p-4">
                <p className="text-sm font-semibold text-gray-900">📈 Soglia sopra il tuo PMC</p>
                <p className="text-xs text-gray-600 mt-1 leading-relaxed">Comprare qui fa salire il tuo PMC: il limite dice di quanto lo accetti.</p>
                <label className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-white ring-1 ring-surface-200 px-3 py-2 cursor-pointer">
                  <span className="text-xs font-medium text-gray-800">Limita l&apos;aumento del PMC</span>
                  <button type="button" role="switch" aria-checked={limAttivo} onClick={() => setLimAttivo(v => !v)}
                    className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${limAttivo ? 'bg-brand-700' : 'bg-gray-300'}`}>
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${limAttivo ? 'left-[1.1rem]' : 'left-0.5'}`} />
                  </button>
                </label>
                <label className={`block text-xs text-gray-600 mt-3 ${limAttivo ? '' : 'opacity-40'}`}>
                  <span className="font-medium text-gray-800">Aumento massimo del PMC (%)</span>
                  <input type="number" inputMode="decimal" min={0} step="0.5" disabled={!limAttivo} value={limPmc} onChange={e => setLimPmc(e.target.value)} className="input mt-1 !py-1.5 sm:max-w-[10rem]" />
                  <span className="block text-[11px] text-gray-400 mt-1 leading-snug">Se un acquisto farebbe salire il PMC di più, la tranche viene ridotta. Da spento compri sempre l&apos;intera tranche.</span>
                </label>
                <div className="mt-3 rounded-lg bg-white ring-1 ring-surface-200 p-3 text-xs text-gray-600 leading-relaxed">
                  <p className="font-medium text-gray-800 mb-0.5">Esempio con i tuoi valori</p>
                  {limN == null ? (
                    <>Nessun limite: compri sempre l&apos;intera tranche, anche se il PMC sale molto.</>
                  ) : (
                    <>PMC attuale €100, limite {nf(limN, 1)}%: dopo l&apos;acquisto il PMC può arrivare al massimo a <strong className="text-gray-800">€{nf(100 * (1 + limN / 100), 2)}</strong>.
                      Se la tranche lo portasse oltre, viene <strong className="text-amber-700">ridotta</strong> (non annullata) fino a restare dentro il limite.</>
                  )}
                </div>
              </div></>)}
          <div className="flex justify-end gap-2">
            <button onClick={() => { setBonus('50'); setMMax('2'); setLimPmc('2'); setLimAttivo(true) }} className={btn}>Ripristina predefiniti</button>
            <button onClick={async () => { await salvaRegole(); setRegola(null) }} disabled={savingRegole} className="btn-primary text-xs">Salva</button>
          </div>
        </div>
      </Drawer>

      <Drawer open={popup?.modo === 'modifica' && !!popCalc} onClose={() => setPopup(null)} variant="center" size="md" closeOnBlankClick={false}
        title={popCalc ? `Modifica ${popCalc.asset.ticker}` : 'Modifica'} subtitle="Soglie, quota e pesi">
        {popCalc && popup?.modo === 'modifica' && renderModifica(popCalc)}
      </Drawer>
      <Drawer open={popup?.modo === 'dettaglio' && !!popCalc} onClose={() => setPopup(null)} variant="center" size="xl"
        title={popCalc ? `${popCalc.asset.ticker} · dettaglio` : 'Dettaglio'} subtitle={popCalc ? (popCalc.asset.nome || popCalc.asset.descrizione || '') : ''}
        headerExtra={popCalc ? <button type="button" onClick={() => setPopup({ id: popCalc.d.portafoglioId, modo: 'modifica' })} className="text-xs font-medium text-brand-700 hover:underline">✎ Modifica</button> : undefined}>
        {popCalc && popup?.modo === 'dettaglio' && renderSituazione(popCalc)}
      </Drawer>
    </div>
  )
}
