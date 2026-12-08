// app/dashboard/gestione/useGestione.ts
// Stato condiviso, caricamento dati e calcoli derivati della sezione Gestione.
// Le tab (MovimentiTab, CashFlowTab, PortafoglioTab) ricevono il risultato di questo hook.
'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { createClient } from '@/lib/supabase'
import { Movimento, Liquidita, AssetPortafoglio, AlertSoglia, Profilo, MediaStorica, MESI, statoAttuale } from '@/types'
import { aggregaPortafoglio, AssetAggregato } from '@/lib/portfolioAggrega'
import { useAnno } from '@/lib/AnnoContext'
import { type MiniDef } from '@/components/ui/KpiCard'

export const MESI_LABEL: Record<string, string> = {
  gen:'Gen',feb:'Feb',mar:'Mar',apr:'Apr',mag:'Mag',giu:'Giu',
  lug:'Lug',ago:'Ago',set:'Set',ott:'Ott',nov:'Nov',dic:'Dic'
}

export const CLASSE_LABEL: Record<'azionario' | 'obbligazionario' | 'altro', string> = {
  azionario: 'Azionario', obbligazionario: 'Obbligazionario', altro: 'Altro'
}

export const CLASSE_COLOR: Record<'azionario' | 'obbligazionario' | 'altro' | 'non classificato', string> = {
  azionario: '#3f6b4f', obbligazionario: '#4a6fa1', altro: '#a67c3d', 'non classificato': '#c9c9b8'
}

export const CATEGORIE_ENTRATE = new Set([
  'STIPENDIO G','STIPENDIO F','ASSEGNO UNICO','BONUS NIDO','RIMBORSI','INTERESSI','VENDITA TITOLI'
])

export const CATEGORIE_INVESTIMENTI = new Set(['INVESTIMENTI'])

export function fmtK(n: number) {
  if (n === 0) return '–'
  return `€${Math.round(n).toLocaleString('it-IT')}`
}

// ============================================================
// COLORI DEI GRAFICI A BARRE (Andamento mensile, Spese per categoria).
// Unico punto da modificare per cambiare la palette in entrambi i grafici.
// Toni meno accesi dei colori "pieni" (es. #22c55e) ma con saturazione/luminosità
// sufficienti a restare ben leggibili — non pastello slavato.
// ============================================================
export const BAR_COLORS = {
  entrate: '#4f9370',
  uscite: '#c1735a',
  risparmio: '#5b7fa6',
  liquidita: '#8f76b5',
  altro: '#9a9a86',
  categorie: [
    '#5b9c74','#c98f6b','#c2a63f','#5c85ad','#9a6fb0',
    '#4fa39c','#c98545','#7a9c4f','#bd5f8c','#5f8fbd',
    '#ad9a4f','#8f5fbd',
  ],
}

// Colori base per la heatmap (min saturazione → max saturazione), allineati al tema Foglio Vivo
export const HEAT_COLORS: Record<'green' | 'red' | 'blue' | 'amber', { light: string; dark: string; textLight: string; textDark: string }> = {
  green: {
    light: '#f4f7ef',   // quasi trasparente sulla carta (min)
    dark: '#afe0b4',    // verde salvia pieno (max) — brand-700
    textLight: '#3f6b4f',
    textDark: '#162b19',
  },
  red: {
    light: '#faf4f2',
    dark: '#d5a39a',    // terracotta, coerente con la palette "uscite" scelta nel prototipo
    textLight: '#af4b3a',
    textDark: '#5c2419',
  },
  blue: {
    light: '#eef2f6',
    dark: '#8da6c6',    // blu ardesia — accent2, usato per gli investimenti
    textLight: '#3c5a82',
    textDark: '#22374f',
  },
  amber: {
    light: '#fffbeb',   // vicino al massimo → colore quasi assente
    dark: '#b45309',    // molto sotto il massimo → colore pieno
    textLight: '#b45309',
    textDark: '#78350f',
  },
};

export function interpolateColor(color1: string, color2: string, t: number): string {
  const c1 = parseInt(color1.slice(1), 16);
  const c2 = parseInt(color2.slice(1), 16);
  const r = Math.round(((c1 >> 16) & 0xff) + (((c2 >> 16) & 0xff) - ((c1 >> 16) & 0xff)) * t);
  const g = Math.round(((c1 >> 8) & 0xff) + (((c2 >> 8) & 0xff) - ((c1 >> 8) & 0xff)) * t);
  const b = Math.round((c1 & 0xff) + ((c2 & 0xff) - (c1 & 0xff)) * t);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export type DraftSoglia = { massimo: number; mensile: number; attivo: boolean; accumulo: boolean }

export const PAGE_SIZE = 20

export type FiltroKey = 'mese' | 'cat' | 'conto'

/** Gruppo di filtro a selezione multipla con modalità Includi / Escludi. */

export type SortKey = 'mese' | 'data_operazione' | 'descrizione' | 'importo' | 'categoria' | 'componente'

export type SortDir = 'asc' | 'desc'

export type QuoteInfo = { price: number; high52: number | null; changeFromHigh: number | null; changeFromMonth: number | null }

export function useGestione(area: 'gestione' | 'investimenti' = 'gestione') {
  const supabase = createClient()
  const [tab, setTab] = useState<'movimenti' | 'cashflow' | 'portafoglio' | 'piano' | 'alert' | 'analisi'>(area === 'investimenti' ? 'portafoglio' : 'movimenti')
  const [showHeatmap, setShowHeatmap] = useState(false)   // false = Riepilogo, true = Per categoria
  const [cfConfronto, setCfConfronto] = useState(false)   // true = tabella di confronto con l'anno precedente
  const [cfGrafico, setCfGrafico] = useState<'andamento' | 'spese' | 'distribuzione'>('andamento')
  const [movimenti, setMovimenti] = useState<Movimento[]>([])
  const [liquidita, setLiquidita] = useState<Liquidita[]>([])
  // `portafoglio` è la vista aggregata per strumento (più conti/componenti = una riga);
  // `portafoglioRighe` sono le righe originali, per i controlli che dipendono dalla singola riga.
  const [portafoglio, setPortafoglio] = useState<AssetAggregato[]>([])
  const [portafoglioRighe, setPortafoglioRighe] = useState<AssetPortafoglio[]>([])
  const [assetDettaglio, setAssetDettaglio] = useState<AssetAggregato | null>(null)
  const [loading, setLoading] = useState(true)
  const { anno } = useAnno()
  const [prezziAttuali, setPrezziAttuali] = useState<Record<string, QuoteInfo>>({})
  const [loadingPrezzi, setLoadingPrezzi] = useState(false)
  const [erroreQuote, setErroreQuote] = useState(false)
  const [savingSnapshot, setSavingSnapshot] = useState(false)
  const [snapshotSalvato, setSnapshotSalvato] = useState<number | null>(null)
  const [portafoglioStorico, setPortafoglioStorico] = useState<
    { mese: string; portafoglio_id: string; prezzo: number }[]
  >([])
  // Media mensile dell'anno precedente, per categoria (inserita manualmente su Supabase
  // quando non ci sono movimenti dettagliati per quell'anno). '–' se assente.
  const [storicoAnnoPrec, setStoricoAnnoPrec] = useState<Record<string, { media: number; totale: number }>>({})

  // Soglie di allerta portafoglio
  const [soglie, setSoglie] = useState<AlertSoglia[]>([])
  const [profilo, setProfilo] = useState<Profilo | null>(null)
  const [showSoglieForm, setShowSoglieForm] = useState(false)
  const [globalSogliaMax, setGlobalSogliaMax] = useState(15)
  const [globalSogliaMese, setGlobalSogliaMese] = useState(10)
  const [draftSoglie, setDraftSoglie] = useState<Record<string, DraftSoglia>>({})
  const [savingSoglie, setSavingSoglie] = useState(false)
  const [simPrefill, setSimPrefill] = useState<{ nonce: number; strumentoId: string; importo: number } | null>(null)
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const [bannerChiusuraDismissed, setBannerChiusuraDismissed] = useState(false)

  // Sezioni apribili/richiudibili del tab Portafoglio (toggle indipendenti)
  // Asset inclusi nel Piano di accumulo: per loro la soglia "dal massimo" è gestita dalle tranche del piano
  const [idPiano, setIdPiano] = useState<Set<string>>(new Set())
  const [showStorico, setShowStorico] = useState(false)   // popup Storico prezzi
  const pannello: 'piano' | 'alert' | null = tab === 'piano' || tab === 'alert' ? tab : null
  const [alertInVista, setAlertInVista] = useState(false)
  // Pillola "Nuovo" sul Dettaglio alert finché l'ultimo alert con dettaglio non è stato visto
  const [ultimoAlertTs, setUltimoAlertTs] = useState<string | null>(null)
  const [alertVisto, setAlertVisto] = useState<string | null>(null)
  useEffect(() => {
    try { setAlertVisto(localStorage.getItem('alertDettaglioVisto')) } catch { /* storage non disponibile */ }
    let attivo = true
    async function carica() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data } = await supabase.from('notifiche').select('created_at')
        .eq('user_id', user.id).not('dettaglio', 'is', null)
        .order('created_at', { ascending: false }).limit(1)
      if (attivo) setUltimoAlertTs((data as { created_at: string }[] | null)?.[0]?.created_at ?? null)
    }
    carica()
    window.addEventListener('notifiche:refresh', carica)
    return () => { attivo = false; window.removeEventListener('notifiche:refresh', carica) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (alertInVista && ultimoAlertTs) {
      try { localStorage.setItem('alertDettaglioVisto', ultimoAlertTs) } catch { /* ignora */ }
      setAlertVisto(ultimoAlertTs)
    }
  }, [alertInVista, ultimoAlertTs])
  const alertNuovo = !!ultimoAlertTs && ultimoAlertTs !== alertVisto

  // Link da mail/campanella (anche i vecchi /dashboard/gestione?tab=portafoglio)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const t = q.get('sezione') ?? q.get('tab')
    if (area === 'gestione') {
      if (t === 'cashflow') setTab('cashflow')
      else if (t && ['portafoglio', 'piano', 'alert', 'analisi'].includes(t)) window.location.replace('/dashboard/investimenti' + window.location.search)
    } else if (t === 'portafoglio' || t === 'piano' || t === 'alert' || t === 'analisi') setTab(t)
  }, [area])
  // Valore attuale di ogni asset (fallback al valore di carico se manca la quotazione live)
  const assetValori = useMemo(() => {
    return portafoglio.map(a => {
      const { quantita: qtaAttuale, prezzoCarico } = statoAttuale(a)
      const quote = a.ticker ? prezziAttuali[a.ticker] : undefined
      const prezzoAtt = quote?.price ?? prezzoCarico
      return { asset: a, valore: prezzoAtt * qtaAttuale }
    }).filter(v => v.valore > 0)
  }, [portafoglio, prezziAttuali])

  const totaleValori = useMemo(() => assetValori.reduce((s, v) => s + v.valore, 0), [assetValori])

  // Allocazione per classe (donut)
  const allocazioneClasse = useMemo(() => {
    const gruppi: Record<'azionario' | 'obbligazionario' | 'altro' | 'non classificato', number> = {
      azionario: 0, obbligazionario: 0, altro: 0, 'non classificato': 0,
    }
    for (const { asset, valore } of assetValori) {
      const key = asset.classe_rischio ?? 'non classificato'
      gruppi[key] += valore
    }
    return (Object.entries(gruppi) as [keyof typeof gruppi, number][])
      .filter(([, value]) => value > 0)
      .map(([key, value]) => ({
        name: key === 'non classificato' ? 'Non classificato' : CLASSE_LABEL[key],
        value,
        color: CLASSE_COLOR[key],
      }))
  }, [assetValori])

  // Peso % di ogni asset sul totale investito (barre), colorate per classe di rischio
  const pesoAsset = useMemo(() => {
    return assetValori
      .map(({ asset, valore }) => ({
        nome: asset.nome || asset.asset,
        peso: totaleValori > 0 ? (valore / totaleValori) * 100 : 0,
        classe: (asset.classe_rischio ?? 'non classificato') as keyof typeof CLASSE_COLOR,
      }))
      .sort((a, b) => b.peso - a.peso)
      .slice(0, 12)
  }, [assetValori, totaleValori])

  // Filters
  const [expandedAssetRow, setExpandedAssetRow] = useState<number | null>(null)
  const [storicoNomeEsteso, setStoricoNomeEsteso] = useState<string | null>(null)
  // Filtri multi-selezione: per ogni gruppo si può includere o escludere i valori scelti
  const [filtri, setFiltri] = useState<Record<FiltroKey, string[]>>({ mese: [], cat: [], conto: [] })
  const [escludi, setEscludi] = useState<Record<FiltroKey, boolean>>({ mese: false, cat: false, conto: false })
  const [filterType, setFilterType] = useState<'all' | 'in' | 'out'>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [showFiltri, setShowFiltri] = useState(false)
  const [selectedMov, setSelectedMov] = useState<Movimento | null>(null)
  useEffect(() => { setPage(1) }, [anno])

  // Sorting
  const [sortKey, setSortKey] = useState<SortKey>('mese')
  const [sortDir, setSortDir] = useState<SortDir>('asc')

  const loadData = useCallback(async () => {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }

    const [movRes, liqRes, portRes, sogRes, profRes, medieRes, pianoRes] = await Promise.all([
      supabase.from('movimenti').select('*').eq('user_id', user.id).eq('anno', anno),
      supabase.from('liquidita').select('*').eq('user_id', user.id).eq('anno', anno),
      supabase.from('portafoglio').select('*').eq('user_id', user.id),
      supabase.from('alert_soglie').select('*').eq('user_id', user.id),
      supabase.from('profili').select('*').eq('user_id', user.id).single(),
      supabase.from('medie_storiche').select('*').eq('user_id', user.id).eq('anno', anno - 1),
      supabase.from('accumulo_asset').select('portafoglio_id').eq('user_id', user.id).eq('attivo', true),
    ])

    setMovimenti((movRes.data as Movimento[]) ?? [])
    setLiquidita((liqRes.data as Liquidita[]) ?? [])
    const righePort = (portRes.data as AssetPortafoglio[]) ?? []
    const soglieDb = (sogRes.data as AlertSoglia[]) ?? []
    const idPianoDb = ((pianoRes.data as { portafoglio_id: string }[]) ?? []).map(r => r.portafoglio_id)
    // Riga principale di uno strumento multi-conto: quella che ha già soglie/piano agganciati
    const preferiti = new Set<string>([...soglieDb.map(s => s.portafoglio_id), ...idPianoDb])
    setPortafoglioRighe(righePort)
    setPortafoglio(aggregaPortafoglio(righePort, preferiti))
    setSoglie(soglieDb)
    setProfilo((profRes.data as Profilo) ?? null)
    setIdPiano(new Set(((pianoRes.data as { portafoglio_id: string }[]) ?? []).map(r => r.portafoglio_id)))
    setStoricoAnnoPrec(
      Object.fromEntries(((medieRes.data as MediaStorica[]) ?? []).map(r => [r.categoria, { media: r.media, totale: r.totale }]))
    )
    setLoading(false)
  }, [anno])

  useEffect(() => { loadData() }, [loadData])

  // Inizializza il form soglie con i valori salvati (o i default globali)
  useEffect(() => {
    setDraftSoglie(prev => {
      const next: Record<string, DraftSoglia> = {}
      portafoglio.forEach(a => {
        if (!a.id) return
        const sMax = soglie.find(s => s.portafoglio_id === a.id && s.tipo === 'storico')
        const sMese = soglie.find(s => s.portafoglio_id === a.id && s.tipo === 'mensile')
        next[a.id] = prev[a.id] ?? {
          massimo: sMax?.soglia_pct ?? globalSogliaMax,
          mensile: sMese?.soglia_pct ?? globalSogliaMese,
          attivo: sMax?.attivo ?? sMese?.attivo ?? true,
          accumulo: sMax?.accumulo ?? sMese?.accumulo ?? true,
        }
      })
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portafoglio, soglie])

  // Prezzi attuali via Yahoo Finance, recuperati tramite la nostra API route
  // (la chiamata diretta a Yahoo dal browser viene bloccata da CORS)
  async function fetchPrezziAttuali() {
    const tickers = [...new Set(portafoglio.map(a => a.ticker).filter(Boolean))]
    if (tickers.length === 0) return
    setLoadingPrezzi(true)
    try {
      const res = await fetch(`/api/quote?tickers=${tickers.join(',')}`)
      if (!res.ok) throw new Error(`API prezzi: ${res.status}`)
      const json = await res.json()
      setPrezziAttuali(json)
      setErroreQuote(false)

      // Check soglie on-demand: inserisce eventuali notifiche + invia email,
      // poi aggiorna il campanello in UI senza bisogno di ricaricare la pagina.
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.access_token) {
        const alertRes = await fetch('/api/check-alerts-now', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (alertRes.ok) {
          const alertJson = await alertRes.json()
          if (alertJson.nuoveNotifiche > 0) {
            const { data } = await supabase.from('alert_soglie').select('*').eq('user_id', session.user.id)
            setSoglie((data as AlertSoglia[]) ?? [])
            window.dispatchEvent(new Event('notifiche:refresh'))
            setBannerDismissed(false)
          }
        }
      }
    } catch (err) {
      console.error('Errore nel recupero dei prezzi', err)
      setErroreQuote(true)
    } finally {
      setLoadingPrezzi(false)
    }
  }

  // Il bottone registra sempre la chiusura dell'ULTIMO MESE CONCLUSO, non
  // quello in corso: se oggi è il 5 agosto, registra il 31/07 (luglio è
  // l'ultimo mese completo).
  function meseDaRegistrare() {
    const oggi = new Date()
    const meseIdx = oggi.getMonth() // 0=gennaio ... 11=dicembre
    const meseScorsoIdx = meseIdx === 0 ? 11 : meseIdx - 1
    const annoScorso = meseIdx === 0 ? oggi.getFullYear() - 1 : oggi.getFullYear()
    return { mese: MESI[meseScorsoIdx], anno: annoScorso }
  }

  // Salva prezzo/valore/plus-minus di ogni singolo asset per l'ultimo mese
  // concluso, per costruire lo storico prezzi e il rendimento per asset.
  // Riusa i prezzi già in sessione se presenti, altrimenti li recupera ora.
  async function salvaSnapshotFineMese() {
    const tickers = [...new Set(portafoglio.map(a => a.ticker).filter(Boolean))]
    if (tickers.length === 0) return

    setSavingSnapshot(true)
    setSnapshotSalvato(null)
    try {
      let prezzi = prezziAttuali
      if (Object.keys(prezzi).length === 0) {
        const res = await fetch(`/api/quote?tickers=${tickers.join(',')}`)
        if (!res.ok) throw new Error(`API prezzi: ${res.status}`)
        prezzi = await res.json()
        setPrezziAttuali(prezzi)
      }

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { mese: meseTarget, anno: annoTarget } = meseDaRegistrare()

      const righe = portafoglio
        .filter(a => a.id && a.ticker)
        .map(a => {
          const { quantita, prezzoCarico } = statoAttuale(a)
          const prezzo = a.ticker && prezzi[a.ticker] ? prezzi[a.ticker].price : prezzoCarico
          return {
            user_id: user.id,
            anno: annoTarget,
            mese: meseTarget,
            portafoglio_id: a.id!,
            ticker: a.ticker,
            quantita,
            prezzo,
            prezzo_carico: prezzoCarico,
            valore_mercato: prezzo * quantita,
            valore_carico: prezzoCarico * quantita,
            plus_minus: (prezzo - prezzoCarico) * quantita,
          }
        })

      if (righe.length > 0) {
        await supabase.from('portafoglio_storico').delete().eq('user_id', user.id).eq('anno', annoTarget).eq('mese', meseTarget)
        const { error } = await supabase.from('portafoglio_storico').insert(righe)
        if (error) throw error
        setSnapshotSalvato(righe.length)
      }
    } catch (err) {
      console.error('Errore nel salvataggio dello snapshot', err)
    } finally {
      setSavingSnapshot(false)
    }
  }

  useEffect(() => {
    async function loadStoricoPrezzi() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { data } = await supabase
        .from('portafoglio_storico')
        .select('mese, portafoglio_id, prezzo')
        .eq('user_id', user.id)
        .eq('anno', anno)
      setPortafoglioStorico(data ?? [])
    }
    loadStoricoPrezzi()
  }, [anno, snapshotSalvato])

  // Il check soglie + insert notifiche + invio email è gestito server-side
  // dalla route /api/check-alerts (chiamata via cron GitHub Actions).
  // Il bottone "Aggiorna prezzi" qui serve solo per la visualizzazione in UI.

  // Applica i due valori globali a tutti gli asset nel form (prima di salvare)
  function applicaSoglieATutti() {
    setDraftSoglie(prev => {
      const next = { ...prev }
      portafoglio.forEach(a => {
        if (!a.id) return
        next[a.id] = { ...(next[a.id] ?? { attivo: true, accumulo: true }), massimo: globalSogliaMax, mensile: globalSogliaMese }
      })
      return next
    })
  }

  // Salva le soglie impostate nel form su Supabase (upsert: 2 righe per asset)
  async function saveSoglie() {
    setSavingSoglie(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setSavingSoglie(false); return }

    const rows: Partial<AlertSoglia>[] = []
    portafoglio.forEach(a => {
      if (!a.id) return
      const d = draftSoglie[a.id]
      if (!d) return
      rows.push({ user_id: user.id, portafoglio_id: a.id, tipo: 'storico', soglia_pct: d.massimo, attivo: d.attivo, accumulo: d.accumulo })
      rows.push({ user_id: user.id, portafoglio_id: a.id, tipo: 'mensile', soglia_pct: d.mensile, attivo: d.attivo, accumulo: d.accumulo })
    })

    if (rows.length === 0) {
      console.error('Nessuna riga da salvare: gli asset del portafoglio non hanno un id valido (a.id è undefined). Verifica che la tabella "portafoglio" abbia una colonna "id".')
      alert('Nessun asset valido da salvare: manca l\'id nella tabella portafoglio. Controlla la console per i dettagli.')
      setSavingSoglie(false)
      return
    }

    const { error } = await supabase.from('alert_soglie').upsert(rows, { onConflict: 'user_id,portafoglio_id,tipo' })
    if (error) {
      console.error('Errore salvataggio soglie:', error)
      alert(`Errore salvataggio soglie: ${error.message}`)
    } else {
      const { data, error: reloadError } = await supabase.from('alert_soglie').select('*').eq('user_id', user.id)
      if (reloadError) console.error('Errore ricaricamento soglie:', reloadError)
      setSoglie((data as AlertSoglia[]) ?? [])
    }
    setSavingSoglie(false)
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
    setPage(1)
  }

  const componenti = [...new Set(movimenti.map(m => m.componente).filter(Boolean))].sort()

  function passaFiltro(k: FiltroKey, val: string) {
    const sel = filtri[k]
    if (sel.length === 0) return true
    return escludi[k] ? !sel.includes(val) : sel.includes(val)
  }
  function toggleFiltro(k: FiltroKey, v: string) {
    setFiltri(f => ({ ...f, [k]: f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v] }))
    setPage(1)
  }
  function azzeraFiltri() {
    setFiltri({ mese: [], cat: [], conto: [] })
    setEscludi({ mese: false, cat: false, conto: false })
    setSearch(''); setFilterType('all'); setPage(1)
  }

  const filtered = movimenti.filter(m => {
    if (!passaFiltro('conto', m.componente)) return false
    if (!passaFiltro('mese', m.mese)) return false
    if (!passaFiltro('cat', m.categoria)) return false
    if (filterType === 'in' && m.entrate === 0) return false
    if (filterType === 'out' && m.uscite === 0) return false
    if (search && !m.descrizione.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const getMesiIdx = (m: Movimento) => MESI.indexOf(m.mese as typeof MESI[number])
  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0
    switch (sortKey) {
      case 'mese': cmp = getMesiIdx(a) - getMesiIdx(b); if (cmp === 0) cmp = (a.data_operazione ?? '').localeCompare(b.data_operazione ?? ''); break
      case 'data_operazione': cmp = (a.data_operazione ?? '').localeCompare(b.data_operazione ?? ''); break
      case 'descrizione': cmp = a.descrizione.localeCompare(b.descrizione); break
      case 'importo': cmp = (a.entrate + a.uscite) - (b.entrate + b.uscite); break
      case 'categoria': cmp = a.categoria.localeCompare(b.categoria); break
      case 'componente': cmp = (a.componente ?? '').localeCompare(b.componente ?? ''); break
    }
    return sortDir === 'asc' ? cmp : -cmp
  })

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
  const pageData = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const totalIn = filtered.reduce((s, m) => s + m.entrate, 0)
  const totalOut = filtered.reduce((s, m) => s + m.uscite, 0)
  const saldo = totalIn - totalOut
  const cats = [...new Set(movimenti.map(m => m.categoria))].sort()
  const filtriAttivi = filtri.mese.length + filtri.cat.length + filtri.conto.length
  const qualcosaDaAzzerare = filtriAttivi > 0 || search !== '' || filterType !== 'all'
  const flussiPct = (v: number) => ((totalIn + totalOut) > 0 ? ((v / (totalIn + totalOut)) * 100).toFixed(0) : '0')

  // Ripartizione Entrate/Uscite per componente (conto), stesso stile della card Liquidità
  const entratePerComponente = componenti.length > 0
    ? componenti.map(c => ({ componente: c, val: filtered.filter(m => m.componente === c).reduce((s, m) => s + m.entrate, 0) })).filter(c => c.val !== 0)
    : []
  const uscitePerComponente = componenti.length > 0
    ? componenti.map(c => ({ componente: c, val: filtered.filter(m => m.componente === c).reduce((s, m) => s + m.uscite, 0) })).filter(c => c.val !== 0)
    : []

  // Liquidità: ultima registrazione disponibile per i movimenti
  const ultimaLiquidita = (() => {
    if (liquidita.length === 0) return null
    const sorted = [...liquidita].sort((a, b) => {
      const mi = MESI.indexOf(a.mese as typeof MESI[number]) - MESI.indexOf(b.mese as typeof MESI[number])
      return mi
    })
    const lastMese = sorted[sorted.length - 1].mese
    const rows = sorted.filter(l => l.mese === lastMese)
    const total = rows.reduce((s, l) => s + l.saldo, 0)
    return { mese: lastMese, total, conti: rows }
  })()

  // Cash Flow data
  const mesiPresenti = MESI.filter(m => movimenti.some(r => r.mese === m))
  const cfEntrate: Record<string, Record<string, number>> = {}
  const cfUscite: Record<string, Record<string, number>> = {}
  const cfInv: Record<string, Record<string, number>> = {}

  for (const m of movimenti) {
    const cat = m.categoria
    const isEntrata = CATEGORIE_ENTRATE.has(cat)
    const isInv = CATEGORIE_INVESTIMENTI.has(cat)
    const target = isInv ? cfInv : isEntrata ? cfEntrate : cfUscite
    if (!target[cat]) target[cat] = {}
    target[cat][m.mese] = (target[cat][m.mese] ?? 0) + (m.entrate > 0 ? m.entrate : m.uscite)
  }

  const cfTotIn  = mesiPresenti.map(ms => Object.values(cfEntrate).reduce((s, r) => s + (r[ms] ?? 0), 0))
  const cfTotOut = mesiPresenti.map(ms => Object.values(cfUscite).reduce((s, r) => s + (r[ms] ?? 0), 0))
  const cfTotInv = mesiPresenti.map(ms => Object.values(cfInv).reduce((s, r) => s + (r[ms] ?? 0), 0))
  // Risparmio = entrate - uscite (l'investimento è una destinazione del risparmio, non un costo)
  const cfRisparmio = mesiPresenti.map((_, i) => cfTotIn[i] - cfTotOut[i])

  // Ogni riga/categoria ha la propria scala (min→max di quella riga): mette in evidenza le
  // anomalie della singola categoria, anche quando gli importi assoluti sono piccoli.
  // La riga "Totale" ha invece una scala propria calcolata sui totali mensili, per far
  // risaltare i mesi fuori scala sul totale complessivo.
  const entrateTotals = Object.entries(cfEntrate).map(([cat, vals]) => ({ cat, total: Object.values(vals).reduce((a, b) => a + b, 0) })).filter(d => d.total > 0)
  const usciteTotals  = Object.entries(cfUscite).map(([cat, vals]) => ({ cat, total: Object.values(vals).reduce((a, b) => a + b, 0) })).filter(d => d.total > 0)
  const invTotals     = Object.entries(cfInv).map(([cat, vals]) => ({ cat, total: Object.values(vals).reduce((a, b) => a + b, 0) })).filter(d => d.total > 0)

  const maxPerEntrata: Record<string, number> = {}
  Object.entries(cfEntrate).forEach(([cat, vals]) => { maxPerEntrata[cat] = Math.max(...Object.values(vals), 0) })
  const maxPerUscita: Record<string, number> = {}
  Object.entries(cfUscite).forEach(([cat, vals]) => { maxPerUscita[cat] = Math.max(...Object.values(vals), 0) })
  const maxPerInv: Record<string, number> = {}
  Object.entries(cfInv).forEach(([cat, vals]) => { maxPerInv[cat] = Math.max(...Object.values(vals), 0) })

  const ytdIn   = cfTotIn.reduce((a, b) => a + b, 0)
  const ytdOut  = cfTotOut.reduce((a, b) => a + b, 0)
  const ytdInv  = cfTotInv.reduce((a, b) => a + b, 0)
  const ytdRisp = cfRisparmio.reduce((a, b) => a + b, 0)
  const nMesi = mesiPresenti.length || 1
  const mediaEntrateMensili = ytdIn / nMesi
  const mediaUsciteMensili = ytdOut / nMesi
  const pctInvestitoSuEntrate = ytdIn > 0 ? (ytdInv / ytdIn) * 100 : 0
  const savingRate = ytdIn > 0 ? (ytdRisp / ytdIn) * 100 : 0

  // Media delle percentuali mensili (diversa dal rapporto YTD "Totale" sopra, perché pesa ogni mese allo stesso modo)
  const pctRisparmioMensile = mesiPresenti.map((_, i) => cfTotIn[i] > 0 ? (cfRisparmio[i] / cfTotIn[i]) * 100 : null)
  const pctRisparmioMediaMensile = (() => {
    const vals = pctRisparmioMensile.filter((v): v is number => v != null)
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  })()
  const pctInvestitoMensile = mesiPresenti.map((_, i) => {
    const lordo = cfRisparmio[i]
    return lordo > 0 ? (cfTotInv[i] / lordo) * 100 : (cfTotInv[i] > 0 ? null : 0)
  })
  const pctInvestitoMediaMensile = (() => {
    const vals = pctInvestitoMensile.filter((v): v is number => v != null)
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  })()

  // Anno precedente: non abbiamo il dettaglio mensile, solo gli aggregati storicoAnnoPrec (media/totale per categoria)
  const entratePrecTot = storicoAnnoPrec['TOTALE_ENTRATE']?.totale
  const entratePrecMedia = storicoAnnoPrec['TOTALE_ENTRATE']?.media
  const rispPrecTot = storicoAnnoPrec['RISPARMIO_NETTO']?.totale
  const rispPrecMedia = storicoAnnoPrec['RISPARMIO_NETTO']?.media
  const investPrecTot = storicoAnnoPrec['TOTALE_INVESTIMENTI']?.totale
  const investPrecMedia = storicoAnnoPrec['TOTALE_INVESTIMENTI']?.media
  const pctRisparmioPrecTotale = entratePrecTot && entratePrecTot > 0 ? ((rispPrecTot ?? 0) / entratePrecTot) * 100 : null
  const pctRisparmioPrecMedia = entratePrecMedia && entratePrecMedia > 0 ? ((rispPrecMedia ?? 0) / entratePrecMedia) * 100 : null
  const pctInvestitoPrecTotale = rispPrecTot && rispPrecTot > 0 ? ((investPrecTot ?? 0) / rispPrecTot) * 100 : null
  const pctInvestitoPrecMedia = rispPrecMedia && rispPrecMedia > 0 ? ((investPrecMedia ?? 0) / rispPrecMedia) * 100 : null

  // Periodo coperto e numero di colonne della tabella per categoria
  const periodoCf = mesiPresenti.length > 1
    ? `${MESI_LABEL[mesiPresenti[0]]}–${MESI_LABEL[mesiPresenti[mesiPresenti.length - 1]]}`
    : mesiPresenti.length === 1 ? MESI_LABEL[mesiPresenti[0]] : '–'
  const cfColSpan = mesiPresenti.length + 5
  // Mini dettaglio "variazione media mensile vs anno precedente" (goodUp = se l'aumento è positivo)
  const miniVar = (att: number, prec: number | undefined, goodUp: boolean): MiniDef[] => {
    if (!prec) return []
    const v = ((att - prec) / Math.abs(prec)) * 100
    const up = v >= 0
    return [{ label: `Media vs ${anno - 1}`, value: `${up ? '+' : '−'}${Math.abs(v).toFixed(0)}%`, tone: up === goodUp ? 'positive' : 'negative' }]
  }

  const lineData = mesiPresenti.map((m, i) => ({
    mese: MESI_LABEL[m],
    Entrate: Math.round(cfTotIn[i]),
    Uscite: Math.round(cfTotOut[i]),
    Risparmio: Math.round(cfRisparmio[i]),
    Liquidità: Math.round(liquidita.filter(l => l.mese === m).reduce((s, l) => s + l.saldo, 0)) || undefined,
  }))

  const lineSeries: { key: string; color: string; dash?: boolean }[] = [
    { key: 'Entrate', color: BAR_COLORS.entrate },
    { key: 'Uscite', color: BAR_COLORS.uscite },
    { key: 'Risparmio', color: BAR_COLORS.risparmio, dash: true },
    ...(liquidita.length > 0 ? [{ key: 'Liquidità', color: BAR_COLORS.liquidita }] : []),
  ]

  const rawPieData = Object.entries(cfUscite)
    .map(([cat, vals]) => ({ name: cat, value: Math.round(Object.values(vals).reduce((a, b) => a + b, 0)) }))
    .filter(d => d.value > 0).sort((a, b) => b.value - a.value)
  const top5Pie = rawPieData.slice(0, 5)
  const otherValue = rawPieData.slice(5).reduce((s, d) => s + d.value, 0)
  const pieData = otherValue > 0 ? [...top5Pie, { name: 'Altre', value: otherValue }] : top5Pie
  const allUsciteCats = rawPieData.map(d => d.name)

  const rawPieDataEntrate = Object.entries(cfEntrate)
    .map(([cat, vals]) => ({ name: cat, value: Math.round(Object.values(vals).reduce((a, b) => a + b, 0)) }))
    .filter(d => d.value > 0).sort((a, b) => b.value - a.value)
  const top5PieEntrate = rawPieDataEntrate.slice(0, 5)
  const otherValueEntrate = rawPieDataEntrate.slice(5).reduce((s, d) => s + d.value, 0)
  const pieDataEntrate = otherValueEntrate > 0 ? [...top5PieEntrate, { name: 'Altre', value: otherValueEntrate }] : top5PieEntrate

  const barData = mesiPresenti.map((m) => {
    const row: Record<string, number | string> = { mese: MESI_LABEL[m] }
    allUsciteCats.forEach(cat => { row[cat] = 0 })
    const catsDelMese = allUsciteCats
      .map(cat => ({ cat, val: Math.round(cfUscite[cat]?.[m] ?? 0) }))
      .filter(d => d.val > 0)
      .sort((a, b) => b.val - a.val)
    catsDelMese.slice(0, 10).forEach(d => { row[d.cat] = d.val })
    row['Altro'] = catsDelMese.slice(10).reduce((s, d) => s + d.val, 0)
    return row
  })

  // Portafoglio
  const assetClasses = [...new Set(portafoglio.map(a => a.asset).filter(Boolean))]
  const valoreCaricoTotale = portafoglio.reduce((s, a) => { const { quantita, prezzoCarico } = statoAttuale(a); return s + prezzoCarico * quantita }, 0)
  const valoreAttualeTotale = portafoglio.reduce((s, a) => {
    const { quantita, prezzoCarico } = statoAttuale(a)
    const prezzoAtt = a.ticker && prezziAttuali[a.ticker] ? prezziAttuali[a.ticker].price : prezzoCarico
    return s + (prezzoAtt * quantita)
  }, 0)
  const plusminus = valoreAttualeTotale - valoreCaricoTotale
  const movimentiDaRiconciliare = movimenti.filter(m => m.categoria === 'INVESTIMENTI' && !m.riconciliato).length

  const usaValoreMonetario = valoreCaricoTotale > 0
  const piePortafoglio = assetClasses.map(cls => {
    const assetsInClass = portafoglio.filter(a => a.asset === cls)
    const valore = assetsInClass.reduce((s, a) => {
      const { quantita, prezzoCarico } = statoAttuale(a)
      const p = a.ticker && prezziAttuali[a.ticker] ? prezziAttuali[a.ticker].price : prezzoCarico
      return s + p * quantita
    }, 0)
    return {
      name: cls,
      value: usaValoreMonetario ? Math.round(valore) : assetsInClass.length,
    }
  }).filter(d => d.value > 0)


  return {
    supabase,
    tab,
    setTab,
    showHeatmap,
    setShowHeatmap,
    cfConfronto,
    setCfConfronto,
    cfGrafico,
    setCfGrafico,
    movimenti,
    setMovimenti,
    liquidita,
    setLiquidita,
    portafoglio,
    setPortafoglio,
    portafoglioRighe,
    setPortafoglioRighe,
    assetDettaglio,
    setAssetDettaglio,
    loading,
    setLoading,
    anno,
    prezziAttuali,
    setPrezziAttuali,
    loadingPrezzi,
    setLoadingPrezzi,
    erroreQuote,
    setErroreQuote,
    savingSnapshot,
    setSavingSnapshot,
    snapshotSalvato,
    setSnapshotSalvato,
    portafoglioStorico,
    setPortafoglioStorico,
    storicoAnnoPrec,
    setStoricoAnnoPrec,
    soglie,
    setSoglie,
    profilo,
    setProfilo,
    showSoglieForm,
    setShowSoglieForm,
    globalSogliaMax,
    setGlobalSogliaMax,
    globalSogliaMese,
    setGlobalSogliaMese,
    draftSoglie,
    setDraftSoglie,
    savingSoglie,
    setSavingSoglie,
    simPrefill,
    setSimPrefill,
    bannerDismissed,
    setBannerDismissed,
    bannerChiusuraDismissed,
    setBannerChiusuraDismissed,
    idPiano,
    setIdPiano,
    showStorico,
    setShowStorico,
    pannello,
    alertInVista,
    setAlertInVista,
    ultimoAlertTs,
    setUltimoAlertTs,
    alertVisto,
    setAlertVisto,
    alertNuovo,
    assetValori,
    totaleValori,
    allocazioneClasse,
    pesoAsset,
    expandedAssetRow,
    setExpandedAssetRow,
    storicoNomeEsteso,
    setStoricoNomeEsteso,
    filtri,
    setFiltri,
    escludi,
    setEscludi,
    filterType,
    setFilterType,
    search,
    setSearch,
    page,
    setPage,
    showFiltri,
    setShowFiltri,
    selectedMov,
    setSelectedMov,
    sortKey,
    setSortKey,
    sortDir,
    setSortDir,
    loadData,
    fetchPrezziAttuali,
    meseDaRegistrare,
    salvaSnapshotFineMese,
    applicaSoglieATutti,
    saveSoglie,
    toggleSort,
    componenti,
    passaFiltro,
    toggleFiltro,
    azzeraFiltri,
    filtered,
    getMesiIdx,
    sorted,
    totalPages,
    pageData,
    totalIn,
    totalOut,
    saldo,
    cats,
    filtriAttivi,
    qualcosaDaAzzerare,
    flussiPct,
    entratePerComponente,
    uscitePerComponente,
    ultimaLiquidita,
    mesiPresenti,
    cfEntrate,
    cfUscite,
    cfInv,
    cfTotIn,
    cfTotOut,
    cfTotInv,
    cfRisparmio,
    entrateTotals,
    usciteTotals,
    invTotals,
    maxPerEntrata,
    maxPerUscita,
    maxPerInv,
    ytdIn,
    ytdOut,
    ytdInv,
    ytdRisp,
    nMesi,
    mediaEntrateMensili,
    mediaUsciteMensili,
    pctInvestitoSuEntrate,
    savingRate,
    pctRisparmioMensile,
    pctRisparmioMediaMensile,
    pctInvestitoMensile,
    pctInvestitoMediaMensile,
    entratePrecTot,
    entratePrecMedia,
    rispPrecTot,
    rispPrecMedia,
    investPrecTot,
    investPrecMedia,
    pctRisparmioPrecTotale,
    pctRisparmioPrecMedia,
    pctInvestitoPrecTotale,
    pctInvestitoPrecMedia,
    periodoCf,
    cfColSpan,
    miniVar,
    lineData,
    lineSeries,
    rawPieData,
    top5Pie,
    otherValue,
    pieData,
    allUsciteCats,
    rawPieDataEntrate,
    top5PieEntrate,
    otherValueEntrate,
    pieDataEntrate,
    barData,
    assetClasses,
    valoreCaricoTotale,
    valoreAttualeTotale,
    plusminus,
    movimentiDaRiconciliare,
    usaValoreMonetario,
    piePortafoglio,
  }
}

export type Gestione = ReturnType<typeof useGestione>
