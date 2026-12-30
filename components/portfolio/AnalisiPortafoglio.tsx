// components/portfolio/AnalisiPortafoglio.tsx
'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { AssetPortafoglio, statoAttuale } from '@/types/index'
import {
  ComposizioneEtf, EsposizioneVoce, MetaStrumento, PosizioneEtf, VocePeso, calcolaLookthrough,
} from '@/lib/portfolioLookthrough'
import { StrumentoSim } from '@/lib/portfolioSimulation'
import {
  COLORI_CLASSE, fmtData, fmtEuro, fmtPct, fmtPctSegno, fmtPrezzo, fmtQta,
} from '@/lib/portfolioFormat'
import KpiCard from '@/components/ui/KpiCard'
import SegmentedControl from '@/components/ui/SegmentedControl'
import Drawer from '@/components/ui/Drawer'
import AnalisiPortafoglioInfoBox from './AnalisiPortafoglioInfoBox'
import AllocazioneDonut from './AllocazioneDonut'
import ComposizioneEditor, { CategoriaEtf, CondivisaEtf } from './ComposizioneEditor'
import RadiografiaEtf from './RadiografiaEtf'
import NuovoStrumentoModal from './NuovoStrumentoModal'
import SimulatoreRiallocazione from './SimulatoreRiallocazione'

interface Props {
  portafoglio: AssetPortafoglio[]
  prezziAttuali: Record<string, { price: number }>
  liquidita: number
  prefill?: { nonce: number; strumentoId: string; importo: number } | null
  onPrefillConsumed?: () => void
}

const TH = 'py-2 px-3 text-[10px] font-semibold uppercase tracking-wide text-gray-400 bg-surface-50 border-b border-surface-200 leading-tight'
// Promemoria: mesi trascorsi e soglia di verifica (tematici/concentrati 6 mesi, generalisti 12)
const mesiDa = (iso: string | null | undefined) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / (30.44 * 86400000)) : null)
const sogliaMesi = (cat?: string | null) => (cat === 'tematico' ? 6 : 12)
const chiaveIsin = (s?: string | null) => (s ?? '').trim().toUpperCase()
const COLORI_ETF = ['#3f6b4f', '#4a6fa1', '#c28b3c', '#8a6aa8', '#b5543f', '#5c8752', '#7a8794', '#2f7f86', '#8c6d4f', '#a34f78']
const COLORI_ALTRI = ['#5b7a99', '#31506e', '#7d93ad', '#6b6f5a']

interface RigaAsset {
  asset: AssetPortafoglio
  qta: number
  pmc: number
  prezzo: number
  investito: number
  valore: number
  plus: number
  plusPct: number | null
  classe: 'azionario' | 'obbligazionario' | 'altro'
}

function BarreVoci({
  voci, baseAzionario, totaleDettagliato, colori,
}: {
  voci: EsposizioneVoce[]; baseAzionario: number; totaleDettagliato: number; colori: Map<string, string>
}) {
  if (voci.length === 0) return <p className="text-[13px] text-gray-400">Nessun dato inserito.</p>
  const max = Math.max(...voci.map(v => v.euro), 1)
  const nonClass = Math.max(baseAzionario - totaleDettagliato, 0)
  return (
    <div className="space-y-1">
      {voci.slice(0, 12).map(v => (
        <div key={v.nome} className="flex items-center gap-2 text-[13px]">
          <span className="w-32 sm:w-40 truncate text-gray-700" title={v.nome}>{v.nome}</span>
          <div className="flex-1 h-2 rounded-full bg-surface-100 overflow-hidden">
            <div className="flex h-full" style={{ width: `${(v.euro / max) * 100}%` }}>
              {v.contributi.map(c => (
                <div key={c.etfId} style={{ width: `${(c.euro / v.euro) * 100}%`, backgroundColor: colori.get(c.etfId) ?? '#9ca3af' }} title={`${c.etfNome}: ${fmtEuro(c.euro)}`} />
              ))}
            </div>
          </div>
          <span className="w-12 text-right font-mono tabular-nums text-gray-800">
            {baseAzionario > 0 ? fmtPct((v.euro / baseAzionario) * 100) : '–'}
          </span>
          <span className="hidden sm:inline w-16 text-right font-mono tabular-nums text-gray-400">{fmtEuro(v.euro)}</span>
        </div>
      ))}
      {voci.length > 12 && <p className="text-[11px] text-gray-400">+ altre {voci.length - 12} voci</p>}
      <div className="flex items-center gap-2 text-[13px] pt-1 border-t border-surface-100">
        <span className="w-32 sm:w-40 text-gray-400">Non classificato</span>
        <div className="flex-1" />
        <span className="w-12 text-right font-mono tabular-nums text-gray-400">
          {baseAzionario > 0 ? fmtPct((nonClass / baseAzionario) * 100) : '–'}
        </span>
        <span className="hidden sm:inline w-16 text-right font-mono tabular-nums text-gray-400">{fmtEuro(nonClass)}</span>
      </div>
    </div>
  )
}

export default function AnalisiPortafoglio({ portafoglio, prezziAttuali, liquidita, prefill, onPrefillConsumed }: Props) {
  const supabase = createClient()
  const [vista, setVista] = useState<'situazione' | 'radiografia' | 'simulatore'>('situazione')
  const [vistaComp, setVistaComp] = useState<'classe' | 'strumenti' | 'societa' | 'settori' | 'paesi'>('classe')
  const [societaPopup, setSocietaPopup] = useState(false)
  const [societaSel, setSocietaSel] = useState<string | null>(null)   // chiave della società di cui mostrare il dettaglio
  const [composizioni, setComposizioni] = useState<ComposizioneEtf[]>([])
  const [condivise, setCondivise] = useState<CondivisaEtf[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(true)
  const [errore, setErrore] = useState('')
  const [prezziLocali, setPrezziLocali] = useState<Record<string, { price: number }>>({})
  const [editId, setEditId] = useState<string | null>(null)
  const [nuovoAperto, setNuovoAperto] = useState(false)
  const [saving, setSaving] = useState(false)

  const prezzi = Object.keys(prezziAttuali).length > 0 ? prezziAttuali : prezziLocali
  const prezziLive = Object.keys(prezzi).length > 0

  // Se la pagina non ha ancora i prezzi live, li recupero da solo (stessa API route già in uso)
  useEffect(() => {
    if (Object.keys(prezziAttuali).length > 0) return
    const tickers = [...new Set(portafoglio.map(a => a.ticker).filter(Boolean))]
    if (tickers.length === 0) return
    let annullato = false
    fetch(`/api/quote?tickers=${tickers.join(',')}`)
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (j && !annullato) setPrezziLocali(j) })
      .catch(() => { /* si resta al prezzo di carico */ })
    return () => { annullato = true }
  }, [portafoglio, prezziAttuali])

  const [obiettivo, setObiettivo] = useState(70)
  useEffect(() => {
    try { const v = Number(localStorage.getItem('obiettivoAzionario')); if (v > 0 && v <= 100) setObiettivo(v) } catch { /* default */ }
  }, [])
  const cambiaObiettivo = (v: number) => {
    const n = Math.min(Math.max(v, 0), 100)
    setObiettivo(n)
    try { localStorage.setItem('obiettivoAzionario', String(n)) } catch { /* non salvato */ }
  }

  const carica = useCallback(async () => {
    const { data, error } = await supabase.from('etf_composizione').select('*')
    if (error) {
      setErrore(
        error.message.includes('etf_composizione')
          ? 'Tabella etf_composizione non trovata: esegui la migrazione create_etf_composizione.sql su Supabase.'
          : `Errore nel caricamento: ${error.message}`
      )
      setComposizioni([])
    } else {
      setErrore('')
      setComposizioni((data as ComposizioneEtf[]) ?? [])
    }
    // Composizioni condivise per ISIN (se la tabella non c'è ancora, la funzione resta semplicemente spenta)
    const { data: cond } = await supabase.from('etf_composizione_condivisa').select('*')
    setCondivise((cond as CondivisaEtf[]) ?? [])
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data: p } = await supabase.from('profili').select('is_admin').eq('user_id', user.id).single()
      setIsAdmin(p?.is_admin ?? false)
    }
    setLoading(false)
  }, [supabase])

  useEffect(() => { carica() }, [carica])
  useEffect(() => { if (prefill) setVista('simulatore') }, [prefill])

  const righe: RigaAsset[] = useMemo(() => portafoglio.map(a => {
    const { quantita, prezzoCarico } = statoAttuale(a)
    const quote = a.ticker ? prezzi[a.ticker] : undefined
    const prezzoAtt = quote?.price ?? prezzoCarico
    const investito = prezzoCarico * quantita
    const valore = prezzoAtt * quantita
    return {
      asset: a, qta: quantita, pmc: prezzoCarico, prezzo: prezzoAtt, investito, valore,
      plus: valore - investito,
      plusPct: investito > 0 ? ((valore - investito) / investito) * 100 : null,
      classe: a.classe_rischio ?? 'altro',
    }
  }), [portafoglio, prezzi])

  const totPortafoglio = righe.reduce((s, r) => s + r.valore, 0)
  const totInvestito = righe.reduce((s, r) => s + r.investito, 0)
  const patrimonio = totPortafoglio + liquidita
  const valAzionario = righe.filter(r => r.classe === 'azionario').reduce((s, r) => s + r.valore, 0)
  const valObblig = righe.filter(r => r.classe === 'obbligazionario').reduce((s, r) => s + r.valore, 0)
  const valAltro = righe.filter(r => r.classe === 'altro').reduce((s, r) => s + r.valore, 0)

  const etfAzionari: PosizioneEtf[] = useMemo(
    () => righe.filter(r => r.classe === 'azionario' && r.asset.id)
      .map(r => ({ id: r.asset.id as string, nome: r.asset.nome || r.asset.asset, ticker: r.asset.ticker, valore: r.valore })),
    [righe]
  )
  // Composizioni effettive: se l'utente usa quella condivisa, i dati vengono dall'ISIN censito (sempre aggiornati)
  const condivisaPerIsin = useMemo(() => new Map(condivise.map(c => [chiaveIsin(c.isin), c])), [condivise])
  const composizioniEff: ComposizioneEtf[] = useMemo(() => {
    const isinPerId = new Map(portafoglio.map(a => [a.id as string, chiaveIsin(a.isin)]))
    return composizioni.map(c => {
      const s = c.usa_condivisa ? condivisaPerIsin.get(isinPerId.get(c.portafoglio_id) ?? '') : undefined
      return s ? { ...c, top_holdings: s.top_holdings, settori: s.settori, paesi: s.paesi, aggiornato_at: s.aggiornato_at } : c
    })
  }, [composizioni, condivisaPerIsin, portafoglio])
  const compEffById = useMemo(() => new Map(composizioniEff.map(c => [c.portafoglio_id, c])), [composizioniEff])
  const lt = useMemo(() => calcolaLookthrough(etfAzionari, composizioniEff), [etfAzionari, composizioniEff])
  const etfPerId = useMemo(() => new Map(etfAzionari.map(e => [e.id, e])), [etfAzionari])
  const socDett = societaSel ? lt.societa.find(x => x.chiave === societaSel) ?? null : null
  const coloreEtf = useMemo(() => {
    const m = new Map<string, string>()
    etfAzionari.forEach((e, i) => m.set(e.id, COLORI_ETF[i % COLORI_ETF.length]))
    return m
  }, [etfAzionari])

  const strumentiReali: StrumentoSim[] = useMemo(
    () => righe.filter(r => r.asset.id).map(r => ({
      id: r.asset.id as string, nome: r.asset.nome || r.asset.asset, ticker: r.asset.ticker,
      classe: r.classe, qta: r.qta, pmc: r.pmc, prezzo: r.prezzo, leva: 1, riferimentoId: null, nuovo: false,
    })),
    [righe]
  )

  const copertAzionario = valAzionario > 0 ? (lt.valoreConDati / valAzionario) * 100 : 0
  const compById = useMemo(() => new Map(composizioni.map(c => [c.portafoglio_id, c])), [composizioni])

  async function scrivi(id: string, payload: Record<string, unknown>) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setErrore('Sessione scaduta: ricarica la pagina.'); return false }
    const { error } = await supabase.from('etf_composizione').upsert(
      { user_id: user.id, portafoglio_id: id, ...payload, aggiornato_at: new Date().toISOString() },
      { onConflict: 'user_id,portafoglio_id' }
    )
    if (error) {
      setErrore(
        error.message.includes('meta')
          ? 'Colonna meta mancante: esegui la migrazione create_etf_composizione_meta.sql su Supabase.'
          : error.message.includes('usa_condivisa')
            ? 'Colonna usa_condivisa mancante: esegui la migrazione create_etf_composizione_condivisa.sql su Supabase.'
            : `Salvataggio non riuscito: ${error.message}`
      )
      return false
    }
    return true
  }

  async function salvaComposizione(
    id: string,
    dati: { top_holdings: VocePeso[]; settori: VocePeso[]; paesi: VocePeso[] },
    pubblica?: { categoria: CategoriaEtf },
  ) {
    setSaving(true)
    const asset = portafoglio.find(a => a.id === id)
    const isin = chiaveIsin(asset?.isin)
    // Salvando dati personali si esce dalla modalità "condivisa"; pubblicando, anche l'admin passa alla condivisa
    let ok = await scrivi(id, { ...dati, usa_condivisa: !!(pubblica && isin) })
    if (ok && pubblica && isin && isAdmin) {
      const adesso = new Date().toISOString()
      const { error } = await supabase.from('etf_composizione_condivisa').upsert(
        { isin, nome: asset?.nome || asset?.asset || null, categoria: pubblica.categoria, ...dati, aggiornato_at: adesso, verificato_at: adesso },
        { onConflict: 'isin' }
      )
      if (error) { setErrore(`Pubblicazione non riuscita: ${error.message}`); ok = false }
    }
    setSaving(false)
    if (!ok) return
    setEditId(null)
    await carica()
  }

  async function impostaCondivisa(id: string, usa: boolean) {
    setSaving(true)
    const ok = await scrivi(id, { usa_condivisa: usa })
    setSaving(false)
    if (!ok) return
    setEditId(null)
    await carica()
  }

  async function segnaVerificata(isin: string) {
    const { error } = await supabase.from('etf_composizione_condivisa')
      .update({ verificato_at: new Date().toISOString() }).eq('isin', isin)
    if (error) { setErrore(`Aggiornamento non riuscito: ${error.message}`); return }
    await carica()
  }

  async function creaStrumento(meta: MetaStrumento) {
    setSaving(true)
    const id = `sim:${meta.ticker.toUpperCase()}`
    const esistente = compById.get(id)
    // Azione singola: la società è la stessa al 100%. Se esiste già, non sovrascrivo i dati inseriti.
    const payload: Record<string, unknown> = { meta }
    if (!esistente && meta.azioneSingola) payload.top_holdings = [{ nome: meta.nome, peso: 100 }]
    const ok = await scrivi(id, payload)
    setSaving(false)
    if (!ok) return
    setNuovoAperto(false)
    await carica()
  }

  async function eliminaStrumento(id: string) {
    const { error } = await supabase.from('etf_composizione').delete().eq('portafoglio_id', id)
    if (error) { setErrore(`Eliminazione non riuscita: ${error.message}`); return }
    await carica()
  }

  if (loading) return <p className="text-sm text-gray-400 py-10 text-center">Caricamento analisi…</p>

  const fetteClasse = [
    { nome: 'Azionario', valore: valAzionario, colore: COLORI_CLASSE.azionario },
    { nome: 'Obbligazionario', valore: valObblig, colore: COLORI_CLASSE.obbligazionario },
    { nome: 'Altro', valore: valAltro, colore: COLORI_CLASSE.altro },
    { nome: 'Liquidità', valore: Math.max(liquidita, 0), colore: COLORI_CLASSE.liquidita },
  ]
  const baseAzObb = valAzionario + valObblig
  const quotaAz = baseAzObb > 0 ? (valAzionario / baseAzObb) * 100 : 0
  let nAltri = 0
  const fetteStrumenti = [...righe].filter(r => r.valore > 0).sort((a, b) => b.valore - a.valore).map(r => ({
    nome: r.asset.ticker || r.asset.nome || r.asset.asset,
    valore: r.valore,
    colore: coloreEtf.get(r.asset.id ?? '') ?? COLORI_ALTRI[nAltri++ % COLORI_ALTRI.length],
  }))
  const editRealeRow = editId ? righe.find(r => r.asset.id === editId) : null
  const editMeta = editId ? compById.get(editId)?.meta : null
  const editNome = editRealeRow ? (editRealeRow.asset.nome || editRealeRow.asset.asset) : editMeta?.nome ?? ''
  const plusTot = totPortafoglio - totInvestito

  return (
    <div className="space-y-4">
      {errore && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-700">{errore}</div>}
      {(() => {
        // Promemoria verifica composizioni: admin -> condivise scadute; utenti -> proprie composizioni vecchie
        const idAz = new Set(etfAzionari.map(e => e.id))
        const scaduteCond = isAdmin ? condivise.filter(c => (mesiDa(c.verificato_at) ?? 0) >= sogliaMesi(c.categoria)) : []
        const nPers = composizioni.filter(c => idAz.has(c.portafoglio_id) && !c.usa_condivisa
          && (c.top_holdings.length + c.settori.length + c.paesi.length) > 0 && (mesiDa(c.aggiornato_at) ?? 0) >= 12).length
        if (scaduteCond.length === 0 && nPers === 0) return null
        return (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-[13px] text-amber-800 space-y-1">
            {scaduteCond.length > 0 && (
              <>
                <p className="font-medium">Composizioni condivise da verificare</p>
                {scaduteCond.map(c => (
                  <div key={c.isin} className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="font-mono">{c.nome || c.isin}</span>
                    <span className="text-amber-700">verificata {mesiDa(c.verificato_at)} mesi fa ({c.categoria})</span>
                    <button onClick={() => segnaVerificata(c.isin)} className="underline hover:no-underline">Segna come verificata</button>
                  </div>
                ))}
                <p className="text-[11px] text-amber-700">Se è cambiata, apri l&apos;ETF dalla tabella e ripubblica la composizione.</p>
              </>
            )}
            {nPers > 0 && (
              <p>{nPers === 1 ? '1 composizione inserita' : `${nPers} composizioni inserite`} da oltre 12 mesi: ricontrolla i pesi su justETF o sul sito dell&apos;emittente (le righe sono evidenziate in giallo).</p>
            )}
          </div>
        )
      })()}
      {!prezziLive && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-[13px] text-amber-800">
          Prezzi live non disponibili: i valori sono calcolati al prezzo di carico.
        </div>
      )}

        
          {/* KPI */}
          {(() => {
            const pill = (txt: string, cls: string) => <span className={`inline-flex rounded-full text-[11px] font-semibold px-2 py-0.5 ${cls}`}>{txt}</span>
            return (
              <div className="grid gap-2 sm:gap-4 grid-cols-2 xl:grid-cols-4 items-start">
                <KpiCard variant="compact" label="Patrimonio finanziario" color="#6b7280" delta={null} value={fmtEuro(patrimonio)}
                  badge={pill('portafoglio + liquidità', 'bg-surface-100 text-gray-600')} />
                <KpiCard variant="compact" label="Portafoglio titoli" color="#4a6fa1"
                  tone={plusTot >= 0 ? 'positive' : 'negative'} delta={null} value={fmtEuro(totPortafoglio)}
                  badge={totInvestito > 0
                    ? pill(`${fmtPctSegno((plusTot / totInvestito) * 100)} su ${fmtEuro(totInvestito)}`, plusTot >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600')
                    : undefined} />
                <KpiCard variant="compact" label="Componente azionaria" color="#3f6b4f" delta={null} value={fmtEuro(valAzionario)}
                  badge={patrimonio > 0 ? pill(`${fmtPct((valAzionario / patrimonio) * 100)} del patrimonio`, 'bg-green-50 text-green-700') : undefined} />
                <KpiCard variant="compact" label="Copertura look-through"
                  color={copertAzionario >= 99 ? '#3f6b4f' : copertAzionario > 0 ? '#d97706' : '#9ca3af'}
                  tone={copertAzionario >= 99 ? 'positive' : copertAzionario > 0 ? 'warning' : 'neutral'} delta={null}
                  value={valAzionario > 0 ? fmtPct(copertAzionario, 0) : '–'}
                  badge={pill('azionario con dati inseriti', 'bg-surface-100 text-gray-600')} />
              </div>
            )
          })()}

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
            {/* ===== Colonna principale: allocazione | radiografia | simulatore ===== */}
            <div className="xl:col-span-2 min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <SegmentedControl
                  ariaLabel="Contenuto principale" value={vista} onChange={setVista}
                  options={[{ value: 'situazione', label: 'Allocazione' }, { value: 'radiografia', label: 'Radiografia' }, { value: 'simulatore', label: 'Simulatore' }]}
                />
                {vista === 'situazione' && <AnalisiPortafoglioInfoBox />}
              </div>
              {vista === 'radiografia' ? (
                <RadiografiaEtf etf={etfAzionari} lt={lt} colori={coloreEtf} valAzionario={valAzionario} />
              ) : vista === 'simulatore' ? (
                <SimulatoreRiallocazione
          strumentiReali={strumentiReali}
          composizioni={composizioniEff}
          liquidita={liquidita}
          onNuovo={() => setNuovoAperto(true)}
          onEditComposizione={id => setEditId(id)}
          onElimina={eliminaStrumento}
          prefill={prefill}
          onPrefillConsumed={onPrefillConsumed}
        />
              ) : (
              <div className="card !p-0 overflow-hidden">
                <p className="num-display text-sm font-semibold text-gray-900 px-4 pt-4 pb-3">Allocazione per strumento</p>
                <div className="overflow-x-auto border-t border-surface-100">
                  <table className="m-cards w-full min-w-[520px]">
                    <thead>
                      <tr>
                        <th className={`${TH} pl-4`}>Asset</th>
                        <th className={`${TH} text-right`}>Qtà · PMC</th>
                        <th className={`${TH} text-right`}>Valore</th>
                        <th className={`${TH} text-right`}>+/–</th>
                        <th className={`${TH} text-right`}>% patr. · azion.</th>
                        <th className={`${TH} text-center`}>Dati</th>
                      </tr>
                    </thead>
                    <tbody>
                      {righe.map(r => {
                        const az = r.classe === 'azionario'
                        const comp = r.asset.id ? compEffById.get(r.asset.id) : undefined
                        const ha = !!comp && (comp.top_holdings.length + comp.settori.length + comp.paesi.length > 0)
                        const usaCond = !!(r.asset.id && compById.get(r.asset.id)?.usa_condivisa) && condivisaPerIsin.has(chiaveIsin(r.asset.isin))
                        const vecchia = ha && !usaCond && (mesiDa(comp?.aggiornato_at) ?? 0) >= 12
                        const colore = r.asset.id ? coloreEtf.get(r.asset.id) : undefined
                        return (
                          <tr key={r.asset.id ?? r.asset.asset}>
                            <td className="table-td !py-1.5 pl-4 w-[26%] max-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-3 h-3 rounded-sm shrink-0"
                                  style={{ backgroundColor: colore ?? 'transparent', border: colore ? 'none' : '1px dashed #c3c9b0' }}
                                  title={colore ? 'Colore usato nei grafici per ETF' : 'Non scomposto'}
                                />
                                <div className="min-w-0">
                                  <p className="text-[13px] font-semibold text-gray-900 truncate" title={[r.asset.nome, r.asset.isin].filter(Boolean).join(' · ')}>
                                    {r.asset.ticker || r.asset.nome || r.asset.asset}
                                  </p>
                                  {r.asset.ticker && <p className="text-[11px] text-gray-400 truncate" title={r.asset.isin || undefined}>{r.asset.nome || r.asset.asset}</p>}
                                </div>
                              </div>
                            </td>
                            <td className="table-td !py-1.5 text-right text-[13px] font-mono tabular-nums">
                              {fmtQta(r.qta)}
                              <span className="block text-[11px] text-gray-400">@ {fmtPrezzo(r.pmc)}</span>
                            </td>
                            <td className="table-td !py-1.5 text-right text-[13px] font-mono tabular-nums font-medium">
                              {fmtEuro(r.valore)}
                              <span className="block text-[11px] text-gray-400 font-normal">inv. {fmtEuro(r.investito)}</span>
                            </td>
                            <td className={`table-td !py-1.5 text-right text-[13px] font-mono tabular-nums ${r.plus >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                              {fmtEuro(r.plus)}{r.plusPct !== null && <span className="block text-[11px]">{fmtPctSegno(r.plusPct)}</span>}
                            </td>
                            <td className="table-td !py-1.5 text-right text-[13px] font-mono tabular-nums">
                              {patrimonio > 0 ? fmtPct((r.valore / patrimonio) * 100) : '–'}
                              <span className="block text-[11px] text-gray-400">{az && valAzionario > 0 ? fmtPct((r.valore / valAzionario) * 100) : '–'}</span>
                            </td>
                            <td className="table-td !py-1.5 text-center">
                              {az ? (
                                <button
                                  onClick={() => setEditId(r.asset.id ?? null)}
                                  title={vecchia ? 'Inserita da oltre 12 mesi: da verificare' : usaCond ? 'Composizione condivisa, si aggiorna da sola' : undefined}
                                  className={`text-[11px] px-2 py-1 rounded-full border transition-colors whitespace-nowrap ${
                                    ha && !vecchia ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                       : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'}`}
                                >
                                  {ha ? `${usaCond ? 'Condivisa · ' : ''}${fmtData(comp?.aggiornato_at ?? null)}` : 'Inserisci'}
                                </button>
                              ) : <span className="text-[11px] text-gray-300">n/d</span>}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              )}
            </div>

            {/* ===== Colonna laterale: composizione (3 viste) + società ===== */}
            <div className="space-y-4 min-w-0">
              <div className="card !p-4">
                <div className="overflow-x-auto"><SegmentedControl
                  ariaLabel="Composizione del patrimonio" value={vistaComp} onChange={setVistaComp}
                  options={[{ value: 'classe', label: 'Asset' }, { value: 'strumenti', label: 'Strumenti' }, { value: 'societa', label: 'Società' }, { value: 'settori', label: 'Settori' }, { value: 'paesi', label: 'Paesi' }]}
                /></div>
                {vistaComp === 'societa' ? (
                  <div className="mt-3 -mx-4 -mb-4">
                <div className="px-4 pt-4 pb-2 flex items-start justify-between gap-2">
                  <div>
                    <p className="num-display text-sm font-semibold text-gray-900">Esposizione alle società</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      Dettagliato {fmtEuro(lt.euroSocietaDettagliate)}
                      {valAzionario > 0 && <> ({fmtPct((lt.euroSocietaDettagliate / valAzionario) * 100)} dell&apos;azionario)</>}
                    </p>
                  </div>
                  {lt.societa.length > 0 && (
                    <button type="button" onClick={() => setSocietaPopup(true)}
                      className="shrink-0 rounded-lg border border-accent2-100 bg-accent2-50 px-2.5 py-1 text-[11px] font-semibold text-accent2-700 hover:bg-accent2-100 transition-colors">
                      Vedi tutte ({lt.societa.length})
                    </button>
                  )}
                </div>
                {lt.societa.length === 0 ? (
                  <p className="text-[13px] text-gray-400 px-4 pb-4">Inserisci la composizione di almeno un ETF azionario per vedere l&apos;esposizione effettiva.</p>
                ) : (
                  <ul className="divide-y divide-surface-100 border-t border-surface-100">
                    {lt.societa.slice(0, 10).map((s, i) => (
                      <li key={s.chiave}>
                        <button type="button" onClick={() => setSocietaSel(s.chiave)} title="Vedi in quali asset è presente"
                          className="w-full text-left px-4 py-2 hover:bg-surface-50 transition-colors">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[13px] font-medium text-gray-900">
                            <span className="text-gray-400 text-[11px] tabular-nums inline-block w-5">{i + 1}</span>{s.nome}
                            {s.nEtf > 1 && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-accent2-50 text-accent2-700">{s.nEtf} ETF</span>}
                          </span>
                          <span className="shrink-0 text-[13px] font-mono tabular-nums font-medium text-gray-900">
                            {fmtEuro(s.euro)}
                            <span className="ml-1.5 text-[11px] font-normal text-gray-400">{valAzionario > 0 ? fmtPct((s.euro / valAzionario) * 100) : ''}</span>
                          </span>
                        </div>
                        <div className="mt-1 ml-5 flex h-1.5 rounded-full overflow-hidden bg-surface-100">
                          {s.contributi.map(c => (
                            <div key={c.etfId} style={{ width: `${(c.euro / s.euro) * 100}%`, backgroundColor: coloreEtf.get(c.etfId) ?? '#9ca3af' }} title={`${c.etfNome}: ${fmtEuro(c.euro)}`} />
                          ))}
                        </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
                ) : vistaComp === 'strumenti' ? (
                  <div className="mt-3">
                    <p className="text-[11px] text-gray-400">Peso dei singoli strumenti sul portafoglio titoli</p>
                    <AllocazioneDonut fette={fetteStrumenti} centro={fmtEuro(totPortafoglio)} sub="titoli" altezza={200} percentuali />
                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                      {fetteStrumenti.map(f => (
                        <div key={f.nome} className="flex items-center gap-1.5 text-[12px] min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: f.colore }} />
                          <span className="flex-1 truncate text-gray-600">{f.nome}</span>
                          <span className="font-mono tabular-nums text-gray-900">{fmtPct((f.valore / totPortafoglio) * 100)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : vistaComp === 'classe' ? (
                  <div className="mt-3">
                    <p className="text-[11px] text-gray-400">Patrimonio per asset class</p>
                    <AllocazioneDonut fette={fetteClasse} centro={fmtEuro(patrimonio)} sub="patrimonio" altezza={180} percentuali />
                    <div className="mt-2 space-y-1">
                      {fetteClasse.map(f => (
                        <div key={f.nome} className="flex items-center gap-2 text-[13px]">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: f.colore }} />
                          <span className="text-gray-600 flex-1">{f.nome}</span>
                          <span className="font-mono tabular-nums text-gray-900">{fmtEuro(f.valore)}</span>
                          <span className="font-mono tabular-nums text-gray-400 w-12 text-right">{patrimonio > 0 ? fmtPct((f.valore / patrimonio) * 100) : '–'}</span>
                        </div>
                      ))}
                    </div>
                    {baseAzObb > 0 && (
                      <div className="mt-3 rounded-lg bg-surface-50 px-3 py-2 text-[13px]">
                        <div className="flex justify-between text-gray-900 font-semibold">
                          <span>Azioni {fmtPct(quotaAz)}</span><span>Obbligazioni {fmtPct(100 - quotaAz)}</span>
                        </div>
                        <label className="mt-1 flex items-center gap-1 text-[12px] text-gray-500">
                          Obiettivo azioni
                          <input type="number" min={0} max={100} value={obiettivo} onChange={e => cambiaObiettivo(Number(e.target.value))}
                            className="w-14 rounded border border-surface-200 bg-white px-1 text-right" />
                          %, scostamento {fmtPctSegno(quotaAz - obiettivo)}
                        </label>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-3">
                    <p className="text-[11px] text-gray-400 mb-2">% sulla componente azionaria complessiva</p>
                    {(() => {
                      const nr = vistaComp === 'settori' ? lt.nonRiconosciuti.settori : lt.nonRiconosciuti.paesi
                      return nr.length > 0 ? (
                        <p className="text-[11px] text-amber-700 mb-2">
                          Nomi non unificati (possibili voci doppie): {nr.join(', ')}. Correggili da <strong>Dati</strong>.
                        </p>
                      ) : null
                    })()}
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mb-2 text-[11px] text-gray-500">
                      {etfAzionari.map(e => (
                        <span key={e.id} className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: coloreEtf.get(e.id) }} />{e.ticker || e.nome}
                        </span>
                      ))}
                    </div>
                    <BarreVoci
                      colori={coloreEtf}
                      voci={vistaComp === 'settori' ? lt.settori : lt.paesi}
                      baseAzionario={valAzionario}
                      totaleDettagliato={vistaComp === 'settori' ? lt.euroSettoriDettagliati : lt.euroPaesiDettagliati}
                    />
                  </div>
                )}
              </div>

            </div>
          </div>

          {/* Popup: elenco completo delle società */}
          <Drawer open={societaPopup} onClose={() => setSocietaPopup(false)} variant="center" size="xl"
            title="Esposizione effettiva alle società"
            subtitle={`${lt.societa.length} società · clicca una società per vedere in quali asset è presente`}>
            <div className="overflow-x-auto -mx-1">
                      <table className="m-cards w-full min-w-[520px]">
                        <thead className="sticky top-0 z-10">
                          <tr>
                            <th className={`${TH}`}>Società</th>
                            <th className={`${TH} text-right`}>Esposizione</th>
                            <th className={`${TH} text-right`}>% patr.</th>
                            <th className={`${TH} text-right`}>% azion.</th>
                            <th className={`${TH} w-32`}>Per ETF</th>
                          </tr>
                        </thead>
                        <tbody>
                          {lt.societa.map((s, i) => (
                            <tr key={s.chiave} onClick={() => setSocietaSel(s.chiave)} className="cursor-pointer hover:bg-surface-50 transition-colors" title="Vedi in quali asset è presente">
                              <td className="table-td !py-1.5 text-[13px] font-medium text-gray-900">
                                <span className="text-gray-400 mr-1.5 text-[11px] tabular-nums inline-block w-5">{i + 1}</span>{s.nome}
                                {s.nEtf > 1 && (
                                  <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded-full bg-accent2-50 text-accent2-700 border border-accent2-100">
                                    {s.nEtf} ETF
                                  </span>
                                )}
                              </td>
                              <td className="table-td !py-1.5 text-right text-[13px] font-mono tabular-nums font-medium">{fmtEuro(s.euro)}</td>
                              <td className="table-td !py-1.5 text-right text-[13px] font-mono tabular-nums">{patrimonio > 0 ? fmtPct((s.euro / patrimonio) * 100, 2) : '–'}</td>
                              <td className="table-td !py-1.5 text-right text-[13px] font-mono tabular-nums">{valAzionario > 0 ? fmtPct((s.euro / valAzionario) * 100, 2) : '–'}</td>
                              <td className="table-td !py-1.5">
                                <div className="flex h-2.5 rounded-full overflow-hidden bg-surface-100">
                                  {s.contributi.map(c => (
                                    <div
                                      key={c.etfId}
                                      style={{ width: `${(c.euro / s.euro) * 100}%`, backgroundColor: coloreEtf.get(c.etfId) ?? '#9ca3af' }}
                                      title={`${c.etfNome}: ${fmtEuro(c.euro)}`}
                                    />
                                  ))}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
            </div>
          </Drawer>

          {/* Dettaglio di una società: in quali asset è presente e con che peso */}
          <Drawer open={!!socDett} onClose={() => setSocietaSel(null)} variant="center"
            title={socDett?.nome ?? ''}
            subtitle={socDett ? `Presente in ${socDett.contributi.length} ${socDett.contributi.length === 1 ? 'asset' : 'asset'}` : undefined}>
            {socDett && (() => {
              const tot = socDett.euro
              const righeEtf = [...socDett.contributi].sort((a, b) => b.euro - a.euro)
              return (
                <div>
                  <div className="grid grid-cols-3 gap-2 mb-4">
                    {[
                      { l: 'Esposizione', v: fmtEuro(tot) },
                      { l: '% patrimonio', v: patrimonio > 0 ? fmtPct((tot / patrimonio) * 100, 2) : '–' },
                      { l: '% azionario', v: valAzionario > 0 ? fmtPct((tot / valAzionario) * 100, 2) : '–' },
                    ].map(k => (
                      <div key={k.l} className="rounded-lg bg-surface-50 px-2.5 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{k.l}</p>
                        <p className="mt-0.5 text-[13px] font-mono tabular-nums font-semibold text-gray-900">{k.v}</p>
                      </div>
                    ))}
                  </div>
                  <ul className="divide-y divide-surface-100 rounded-xl border border-surface-200">
                    {righeEtf.map(c => {
                      const e = etfPerId.get(c.etfId)
                      const peso = e && e.valore > 0 ? (c.euro / e.valore) * 100 : null
                      const quota = (c.euro / tot) * 100
                      return (
                        <li key={c.etfId} className="px-3 py-2.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: coloreEtf.get(c.etfId) ?? '#9ca3af' }} />
                              <div className="min-w-0">
                                <p className="text-[13px] font-semibold text-gray-900 truncate">{e?.ticker || c.etfNome}</p>
                                {e?.ticker && <p className="text-[11px] text-gray-400 truncate">{c.etfNome}</p>}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-[13px] font-mono tabular-nums font-semibold text-gray-900">{peso != null ? fmtPct(peso, 2) : '–'}</p>
                              <p className="text-[10px] text-gray-400">peso nell&apos;ETF</p>
                            </div>
                          </div>
                          <div className="mt-2 h-1.5 rounded-full bg-surface-100 overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${quota}%`, backgroundColor: coloreEtf.get(c.etfId) ?? '#9ca3af' }} />
                          </div>
                          <p className="mt-1 text-[11px] text-gray-400">
                            {fmtEuro(c.euro)} · {fmtPct(quota, 0)} dell&apos;esposizione a questa società
                          </p>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })()}
          </Drawer>


      {editId && (
        <ComposizioneEditor
          etfNome={editNome}
          iniziale={compById.get(editId) ?? null}
          isin={chiaveIsin(editRealeRow?.asset.isin)}
          condivisa={condivisaPerIsin.get(chiaveIsin(editRealeRow?.asset.isin)) ?? null}
          usaCondivisa={!!compById.get(editId)?.usa_condivisa}
          isAdmin={isAdmin}
          saving={saving}
          onClose={() => setEditId(null)}
          onSave={(dati, pubblica) => salvaComposizione(editId, dati, pubblica)}
          onToggleCondivisa={usa => impostaCondivisa(editId, usa)}
        />
      )}
      {nuovoAperto && (
        <NuovoStrumentoModal
          etfReali={etfAzionari.map(e => ({ id: e.id, nome: e.nome }))}
          saving={saving}
          onClose={() => setNuovoAperto(false)}
          onSave={creaStrumento}
        />
      )}
    </div>
  )
}
