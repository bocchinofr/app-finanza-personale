// app/dashboard/valutazione/page.tsx
// Analisi azioni (Stock Valuation & KPI Analyzer): valutazione di una singola azione da dati di bilancio
// importati dalla SEC o inseriti a mano. Nessun collegamento live è necessario per l'analisi: i dati restano nel DB.
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import LiquidTabs, { LiquidPanel } from '@/components/ui/LiquidTabs'
import InfoBox from '@/components/ui/InfoBox'
import Drawer from '@/components/ui/Drawer'
import {
  FonteStrip, Mercato, Snapshot, SpiegaProvider, TabQualita, TabSintesi, TabStorico, TabValutazione,
} from '@/components/valutazione/ValutazionePannelli'
import { ImpostazioniPannello, SchedaDati } from '@/components/valutazione/ValutazioneInput'
import {
  Esito, Ipotesi, Periodo, Settore, SETTORI, Soglie,
  calcolaEsito, calcolaQualita, calcolaRiferimento, calcolaValutazione, concordanza, cosaManca, defaultIpotesi, defaultSoglie, giudizioSalute, multipliStorici, passiVerdetto, periodoRif, serieStorica,
} from '@/lib/valutazione'

interface Titolo {
  ticker: string; nome: string | null; settore: Settore
  periodi: Periodo[]; ipotesi: Ipotesi; soglie: Soglie; prezzo_manuale: number | null
}
interface Salvato { ticker: string; nome: string | null; settore: Settore }
type Tab = 'sintesi' | 'qualita' | 'valutazione' | 'storico'

// Impostazioni e soglie salvate possono essere di versioni precedenti: si tengono solo i campi attuali
function completaIpotesi(raw: Partial<Ipotesi> | null): Ipotesi {
  const d = defaultIpotesi()
  const r = raw ?? {}
  return { aliquota: r.aliquota ?? d.aliquota, cambio: r.cambio ?? d.cambio, epsForward: r.epsForward ?? null, rif: { ...(r.rif ?? {}) } }
}
const completaSoglie = (raw: Partial<Soglie> | null): Soglie => ({ ...defaultSoglie(), ...(raw ?? {}), qualita: { ...(raw?.qualita ?? {}) } })

export default function ValutazionePage() {
  const supabase = useMemo(() => createClient(), [])
  const [userId, setUserId] = useState<string | null>(null)
  const [pick, setPick] = useState<{ ticker: string; nome: string }[]>([])
  const [salvati, setSalvati] = useState<Salvato[]>([])
  const [input, setInput] = useState('')
  const [titolo, setTitolo] = useState<Titolo | null>(null)
  const [mercato, setMercato] = useState<Mercato | null>(null)
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [tab, setTab] = useState<Tab>('sintesi')
  const [scheda, setScheda] = useState(false)
  const [impostazioniAperte, setImpostazioniAperte] = useState(false)
  const [caricamento, setCaricamento] = useState(false)
  const [importando, setImportando] = useState(false)
  const [salvandoSnap, setSalvandoSnap] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)
  const [avvisiSec, setAvvisiSec] = useState<string[]>([])
  const [stato, setStato] = useState<'ok' | 'salvo' | 'errore'>('ok')
  const sporco = useRef(false)
  const tentati = useRef<Set<string>>(new Set())   // un solo tentativo automatico per titolo a ogni apertura della pagina

  const elencoSalvati = useCallback(async (uid: string) => {
    const { data } = await supabase.from('valutazione_titoli').select('ticker, nome, settore').eq('user_id', uid).order('updated_at', { ascending: false }).limit(12)
    setSalvati((data ?? []) as Salvato[])
  }, [supabase])

  const caricaSnapshots = useCallback(async (uid: string, ticker: string) => {
    const { data } = await supabase.from('valutazione_snapshot').select('data, prezzo, valuta, vi_prudenziale, vi_centrale, vi_ottimistico, margine_sicurezza, segnale')
      .eq('user_id', uid).eq('ticker', ticker).order('data', { ascending: true })
    setSnapshots((data ?? []) as Snapshot[])
  }, [supabase])

  const carica = useCallback(async (tIn: string, uidIn?: string) => {
    const uid = uidIn ?? userId
    const ticker = tIn.trim().toUpperCase()
    if (!uid || !ticker) return
    setCaricamento(true); setErrore(null); setAvvisiSec([]); sporco.current = false
    const { data: riga } = await supabase.from('valutazione_titoli').select('*').eq('user_id', uid).eq('ticker', ticker).maybeSingle()
    const settore: Settore = (riga?.settore as Settore) ?? 'industriale'
    setTitolo({
      ticker, nome: riga?.nome ?? null, settore,
      periodi: (riga?.periodi as Periodo[]) ?? [],
      ipotesi: completaIpotesi(riga?.ipotesi as Partial<Ipotesi> | null),
      soglie: completaSoglie(riga?.soglie as Partial<Soglie> | null),
      prezzo_manuale: riga?.prezzo_manuale ?? null,
    })
    setInput(ticker); setMercato(null); setTab('sintesi')
    caricaSnapshots(uid, ticker)
    // i dati di bilancio USA si importano da soli se mancano o sono vecchi: nessun pulsante da premere
    const base: Titolo = {
      ticker, nome: riga?.nome ?? null, settore, periodi: (riga?.periodi as Periodo[]) ?? [],
      ipotesi: completaIpotesi(riga?.ipotesi as Partial<Ipotesi> | null), soglie: completaSoglie(riga?.soglie as Partial<Soglie> | null), prezzo_manuale: riga?.prezzo_manuale ?? null,
    }
    const sec = base.periodi.filter(p => p.fonte.includes('SEC'))
    const giorniFa = (d: string) => (Date.now() - new Date(d).getTime()) / 86400000
    const senzaCap = !sec.some(p => p.tipo === 'FY' && p.valori.cap != null) && !tentati.current.has(ticker)
    const soloManuali = base.periodi.length > 0 && sec.length === 0
    const borsaEstera = /\.[A-Z]{1,3}$/.test(ticker)
    const daImportare = !soloManuali && !borsaEstera && (sec.length === 0 || sec.every(p => giorniFa(p.aggiornato) > 30) || senzaCap)
    // prezzo: un secondo tentativo dopo una breve pausa (Yahoo ogni tanto rifiuta la prima richiesta)
    let prezzoOk = false
    for (let tentativo = 0; tentativo < 2 && !prezzoOk; tentativo++) {
      if (tentativo > 0) await new Promise(res => setTimeout(res, 900))
      try {
        const r = await fetch(`/api/valutazione?tipo=prezzo&ticker=${encodeURIComponent(ticker)}`)
        if (r.ok) {
          const j = await r.json()
          setMercato({ prezzo: j.prezzo, valuta: j.valuta, aggiornato: j.aggiornato, fonte: j.fonte, manuale: false })
          setTitolo(t => (t && t.ticker === ticker && !t.nome && j.nome ? { ...t, nome: j.nome } : t))
          prezzoOk = true
        }
      } catch { /* si riprova */ }
    }
    if (!prezzoOk) setErrore('Prezzo non disponibile da Yahoo: puoi inserirlo a mano in Avanzate.')
    // l'importazione SEC parte dopo il prezzo, così Yahoo non riceve le richieste insieme
    if (daImportare) { tentati.current.add(ticker); importaSec(base, true, !riga) }
    setCaricamento(false)
  }, [supabase, userId, caricaSnapshots])

  // avvio: utente, titoli del portafoglio, titoli già analizzati, eventuale ?ticker= dal link
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      setUserId(user.id)
      const { data: pf } = await supabase.from('portafoglio').select('ticker, nome, descrizione').eq('user_id', user.id)
      const visti = new Set<string>()
      const lista: { ticker: string; nome: string }[] = []
      ;(pf ?? []).forEach((a: { ticker: string | null; nome: string | null; descrizione: string | null }) => {
        const t = (a.ticker ?? '').trim().toUpperCase()
        if (t && !visti.has(t)) { visti.add(t); lista.push({ ticker: t, nome: a.nome || a.descrizione || t }) }
      })
      setPick(lista)
      elencoSalvati(user.id)
      const q = new URLSearchParams(window.location.search).get('ticker')
      if (q) carica(q, user.id)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // salvataggio automatico (dati e ipotesi) dopo ogni modifica
  useEffect(() => {
    if (!titolo || !userId || !sporco.current) return
    setStato('salvo')
    const h = setTimeout(async () => {
      const { error } = await supabase.from('valutazione_titoli').upsert({
        user_id: userId, ticker: titolo.ticker, nome: titolo.nome, settore: titolo.settore, periodi: titolo.periodi,
        ipotesi: titolo.ipotesi, soglie: titolo.soglie, prezzo_manuale: titolo.prezzo_manuale, updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,ticker' })
      sporco.current = false
      setStato(error ? 'errore' : 'ok')
      if (!error) elencoSalvati(userId)
    }, 700)
    return () => clearTimeout(h)
  }, [titolo, userId, supabase, elencoSalvati])

  const modifica = (patch: Partial<Titolo>) => { sporco.current = true; setTitolo(t => (t ? { ...t, ...patch } : t)) }

  async function importaSec(base: Titolo, auto = false, nuovo = false) {
    setImportando(true); if (!auto) setErrore(null)
    try {
      const r = await fetch(`/api/valutazione?tipo=sec&ticker=${encodeURIComponent(base.ticker)}`)
      const j = await r.json()
      if (!r.ok) { setErrore(j.error ?? 'Importazione non riuscita: usa la scheda manuale.'); setImportando(false); return }
      const nuovi = j.periodi as Periodo[]
      // i valori inseriti a mano restano, anche reimportando
      const uniti = nuovi.map(n => {
        const vecchio = base.periodi.find(p => p.id === n.id)
        if (!vecchio) return n
        const valori = { ...n.valori }, manuali = { ...n.manuali }
        ;(Object.keys(vecchio.manuali) as (keyof typeof vecchio.manuali)[]).forEach(c => {
          if (vecchio.manuali[c]) { valori[c] = vecchio.valori[c] ?? null; manuali[c] = true }
        })
        return { ...n, valori, manuali }
      })
      const ids = new Set(uniti.map(p => p.id))
      const rimasti = base.periodi.filter(p => !ids.has(p.id) && !(p.tipo === 'TTM' && p.fonte.includes('SEC')))
      sporco.current = true
      setTitolo(t => (t && t.ticker === base.ticker ? { ...t, periodi: [...rimasti, ...uniti], nome: t.nome ?? j.nome ?? null, settore: nuovo && j.settore ? (j.settore as Settore) : t.settore } : t))
      setAvvisiSec(j.avvisi ?? [])
      if (!auto) setScheda(true)
    } catch { setErrore('SEC non raggiungibile: usa la scheda manuale o riprova più tardi.') }
    setImportando(false)
  }

  // ── calcoli
  const calc = useMemo(() => {
    if (!titolo) return null
    const p = periodoRif(titolo.periodi, titolo.settore)
    const prezzo = titolo.prezzo_manuale ?? mercato?.prezzo ?? null
    const merc: Mercato = {
      prezzo, valuta: mercato?.valuta ?? p?.valuta ?? '', aggiornato: mercato?.aggiornato ?? null,
      fonte: mercato?.fonte ?? 'Yahoo Finance', manuale: titolo.prezzo_manuale != null,
    }
    const ip = titolo.ipotesi
    const misure = calcolaValutazione(titolo.settore, p, ip, { prezzo, valutaPrezzo: merc.valuta })
    const qual = calcolaQualita(titolo.settore, titolo.periodi, ip, titolo.soglie)
    const valuteDiverse = !!(merc.valuta && p && p.valuta !== merc.valuta && ip.cambio === 1)
    const prezzoOk = valuteDiverse ? null : prezzo
    const rif = calcolaRiferimento(titolo.settore, p, titolo.periodi, ip, misure)
    let esito: Esito = calcolaEsito(rif.vi, prezzoOk, titolo.soglie, rif.usati.cent.length, qual.mancanti.length)
    if (valuteDiverse) {
      esito = { mos: { prud: null, cent: null, ott: null }, segnale: 'nd', titolo: 'Valute diverse', motivazione: [`Bilancio in ${p!.valuta} e prezzo in ${merc.valuta}: imposta il cambio in Avanzate per confrontarli. Nessun segnale viene dedotto.`] }
    }
    const salute = giudizioSalute(qual)
    const conc = concordanza(rif, prezzoOk).frase
    const passi = passiVerdetto(rif, esito, prezzoOk, merc.valuta, titolo.soglie, qual.mancanti.length, conc)
    const stats = multipliStorici(titolo.settore, titolo.periodi, ip)
    const manca = [
      ...cosaManca(qual, rif, prezzoOk != null),
      ...avvisiSec.filter(a => a.startsWith('Capitalizzazione') || a.startsWith('Prezzi storici')).map(a => ({ voce: 'Diagnosi import', dove: a })),
    ]
    return { p, merc, ip, misure, qual, rif, esito, salute, passi, conc, stats, manca }
  }, [titolo, mercato, avvisiSec])

  async function salvaSnapshot() {
    if (!titolo || !userId || !calc) return
    setSalvandoSnap(true)
    const kpi: Record<string, number | null> = {}
    calc.misure.forEach(m => { kpi[m.key] = m.valore })
    ;[...calc.qual.redditivita, ...calc.qual.crescita, ...calc.qual.solidita, ...calc.qual.cassa].forEach(i => { kpi[i.key] = i.valore })
    const { error } = await supabase.from('valutazione_snapshot').upsert({
      user_id: userId, ticker: titolo.ticker, data: new Date().toISOString().slice(0, 10), prezzo: calc.merc.prezzo, valuta: calc.merc.valuta,
      vi_prudenziale: calc.rif.vi.prud, vi_centrale: calc.rif.vi.cent, vi_ottimistico: calc.rif.vi.ott,
      margine_sicurezza: calc.esito.mos.cent, segnale: calc.esito.titolo, kpi,
    }, { onConflict: 'user_id,ticker,data' })
    if (error) setErrore('Istantanea non salvata. Riprova.')
    else await caricaSnapshots(userId, titolo.ticker)
    setSalvandoSnap(false)
  }

  const cambiaSettore = (s: Settore) => modifica({ settore: s, ipotesi: { ...titolo!.ipotesi, rif: {} } })
  const settoreDef = titolo ? SETTORI.find(s => s.value === titolo.settore) : undefined
  const portfolioTickers = new Set(pick.map(p => p.ticker))

  return (
    <SpiegaProvider>
    <div className="max-w-[1680px] mx-auto space-y-4">
      {/* ricerca */}
      <section className="card !p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={input} onChange={e => setInput(e.target.value.toUpperCase())}
            onKeyDown={e => { if (e.key === 'Enter') carica(input) }}
            placeholder="Ticker (es. AAPL, BRK-B, ENI.MI)" aria-label="Ticker"
            className="input !w-56 font-mono"
          />
          <button onClick={() => carica(input)} disabled={!input.trim() || !userId || caricamento} className="btn-primary">{caricamento ? 'Carico…' : 'Analizza'}</button>
          {pick.length > 0 && (
            <select className="input !w-auto" value="" onChange={e => e.target.value && carica(e.target.value)} aria-label="Dal portafoglio">
              <option value="">Dal portafoglio…</option>
              {pick.map(p => <option key={p.ticker} value={p.ticker}>{p.ticker} · {p.nome}</option>)}
            </select>
          )}
          <span className="flex-1" />
          <InfoBox title="Come usare questa pagina">
            <p><strong>1. Scrivi il ticker</strong> di un&apos;azione (non un ETF). Per i titoli USA i bilanci si importano da soli dalla SEC e il tipo di azienda è scelto in automatico (puoi cambiarlo). Per gli altri mercati la sezione &ldquo;Cosa manca&rdquo; indica quali dati servono e dove trovarli, da inserire nella Scheda dati (anche incollando da Excel).</p>
            <p><strong>2. Leggi la Sintesi</strong>: a sinistra la <strong>valutazione</strong> (il prezzo di oggi contro quello che il mercato ha pagato in passato per la stessa azienda), a destra la <strong>salute</strong> dell&apos;azienda. &ldquo;Come ci siamo arrivati&rdquo; mostra il calcolo passo per passo.</p>
            <p><strong>3. Approfondisci solo se serve</strong> con le schede Salute azienda, Valutazione e Storico. Clicca il nome di un indicatore per sapere cos&apos;è e da dove deriva.</p>
            <p>Nessuna previsione sul futuro: solo dati attuali, dati storici e, se vuoi, quelli comunicati dalla società. Ciò che manca resta N/D, mai stimato. Non è un consiglio di acquisto.</p>
          </InfoBox>
        </div>
        {salvati.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="text-gray-400 mr-1">Analizzati:</span>
            {salvati.map(s => (
              <button key={s.ticker} onClick={() => carica(s.ticker)} title={s.nome ?? undefined}
                className={`rounded-full border px-2.5 py-0.5 font-mono ${titolo?.ticker === s.ticker ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-surface-200 text-gray-600 hover:bg-surface-50'}`}>
                {s.ticker}
              </button>
            ))}
          </div>
        )}
      </section>

      {errore && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 flex items-start gap-2"><span className="flex-1">{errore}</span><button onClick={() => setErrore(null)} aria-label="Chiudi" className="text-amber-700">×</button></div>}

      {!titolo || !calc ? (
        <section className="card text-center py-14">
          <p className="num-display text-lg font-semibold text-gray-900">Analisi azioni</p>
          <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">Inserisci un ticker per vedere valutazione, qualità aziendale, valore intrinseco e margine di sicurezza.</p>
        </section>
      ) : (
        <>
          <section className="card !p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1">
                <h1 className="num-display text-xl font-semibold text-gray-900 truncate">{titolo.nome ?? titolo.ticker} <span className="font-mono text-base text-gray-400">{titolo.ticker}</span></h1>
                <p className="text-[12px] text-gray-500">{settoreDef?.nota}</p>
              </div>
              <div className="flex items-end gap-1.5">
                <label className="text-[12px] text-gray-500 flex flex-col gap-0.5">Tipo di azienda (modello)
                  <select className="input !py-1.5 !w-auto" value={titolo.settore} onChange={e => cambiaSettore(e.target.value as Settore)}>
                    {SETTORI.map(x => <option key={x.value} value={x.value}>{x.label}</option>)}
                  </select>
                </label>
                <InfoBox title="Quale tipo di azienda scelgo?">
                  <p>Il tipo decide <strong>come si calcola il valore</strong>: una banca non si valuta come un&apos;azienda tecnologica. Scegli in base a <strong>da dove arrivano i guadagni</strong>:</p>
                  {SETTORI.map(x => <p key={x.value}><strong>{x.label}</strong>: {x.scegli} <em>Es.: {x.esempi}.</em></p>)}
                  <p><strong>Berkshire Hathaway (BRK-B)</strong>: scegli <strong>Holding / Conglomerato</strong>. Possiede assicurazioni, industrie e partecipazioni quotate, quindi si guarda soprattutto il patrimonio (P/B). Bastano patrimonio e azioni (arrivano in automatico dalla SEC). Se la società ha più classi di azioni (es. BRK-A e BRK-B) valuto l&apos;intera società: il verdetto è uguale per entrambe. È un controllo approssimativo, non una valutazione precisa.</p>
                  <p>Se cambi tipo, i multipli di riferimento scelti a mano si azzerano; i dati di bilancio restano.</p>
                </InfoBox>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => setScheda(true)} className="btn-secondary">Scheda dati</button>
                <button onClick={() => setImpostazioniAperte(true)} className="btn-secondary">Avanzate</button>
                <span className="text-[11px] text-gray-400 w-14">{stato === 'salvo' ? 'Salvo…' : stato === 'errore' ? <span className="text-red-600">Non salvato</span> : 'Salvato'}</span>
              </div>
            </div>
            {portfolioTickers.size > 0 && !portfolioTickers.has(titolo.ticker) ? null : portfolioTickers.has(titolo.ticker) && (
              <p className="text-[11px] text-gray-400">Titolo presente nel tuo portafoglio.</p>
            )}
            <FonteStrip mercato={calc.merc} periodo={calc.p} ip={calc.ip} onScheda={() => setScheda(true)} />
          </section>

          <div className="flex items-center gap-2">
            <LiquidTabs
              className="flex-1 min-w-0 sm:max-w-2xl [&_button]:text-center [&_button>span]:justify-center [&_button_span]:text-[13px]"
              value={tab} onChange={k => setTab(k as Tab)}
              items={[
                { key: 'sintesi', label: 'Sintesi' }, { key: 'qualita', label: 'Salute azienda' },
                { key: 'valutazione', label: 'Valutazione' }, { key: 'storico', label: 'Storico' },
              ]}
            />
            <InfoBox title="Le schede">
              <p><strong>Sintesi</strong>: il verdetto in una schermata, con il perché.</p>
              <p><strong>Salute azienda</strong>: quanto è solida e redditizia, a prescindere dal prezzo.</p>
              <p><strong>Valutazione</strong>: i multipli di oggi contro quelli del passato e il prezzo che ne deriva.</p>
              <p><strong>Storico</strong>: come sono cambiati i numeri e i multipli negli anni, e le tue stime salvate nel tempo.</p>
            </InfoBox>
          </div>

          <LiquidPanel k={tab}>
            {tab === 'sintesi' && <TabSintesi salute={calc.salute} esito={calc.esito} rif={calc.rif} misure={calc.misure} qual={calc.qual} mercato={calc.merc} passi={calc.passi} conc={calc.conc} manca={calc.manca} importando={importando} onVai={k => setTab(k as Tab)} onImpostazioni={() => setImpostazioniAperte(true)} onScheda={() => setScheda(true)} />}
            {tab === 'qualita' && <TabQualita q={calc.qual} settore={titolo.settore} onScheda={() => setScheda(true)} />}
            {tab === 'valutazione' && <TabValutazione rif={calc.rif} misure={calc.misure} esito={calc.esito} mercato={calc.merc} conc={calc.conc} onScheda={() => setScheda(true)} onImpostazioni={() => setImpostazioniAperte(true)} />}
            {tab === 'storico' && <TabStorico serie={serieStorica(titolo.periodi, calc.ip)} snapshots={snapshots} valuta={calc.merc.valuta} onSalva={salvaSnapshot} salvando={salvandoSnap} />}
          </LiquidPanel>

          <p className="text-[11px] text-gray-400 px-1">Stime basate sui dati e sulle ipotesi inseriti. Strumento di analisi personale: non è consulenza né un invito ad acquistare o vendere.</p>
        </>
      )}

      <Drawer open={scheda} onClose={() => setScheda(false)} title="Scheda dati" subtitle={titolo ? `${titolo.ticker} · importi in milioni` : undefined} size="xl" closeOnBlankClick={false}>
        {titolo && <SchedaDati periodi={titolo.periodi} settore={titolo.settore} onChange={p => modifica({ periodi: p })} onImportaSec={() => titolo && importaSec(titolo)} importando={importando} avvisi={avvisiSec} />}
      </Drawer>
      <Drawer open={impostazioniAperte} onClose={() => setImpostazioniAperte(false)} title="Avanzate" subtitle={titolo?.ticker} closeOnBlankClick={false}>
        {titolo && calc && (
          <ImpostazioniPannello
            ip={titolo.ipotesi} soglie={titolo.soglie} settore={titolo.settore} prezzoManuale={titolo.prezzo_manuale}
            valutaPrezzo={calc.merc.valuta} valutaBilancio={calc.p?.valuta ?? ''} stats={calc.stats}
            qualitaKeys={[...calc.qual.redditivita, ...calc.qual.crescita, ...calc.qual.solidita, ...calc.qual.cassa].filter(i => i.verde != null && i.key !== 'fcf').map(i => ({ key: i.key, label: i.label.replace(/, CAGR.*/, ', CAGR') }))}
            onIp={i => modifica({ ipotesi: i })} onSoglie={s => modifica({ soglie: s })} onPrezzo={p => modifica({ prezzo_manuale: p })}
          />
        )}
      </Drawer>
    </div>
    </SpiegaProvider>
  )
}
