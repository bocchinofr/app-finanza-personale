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
  FonteStrip, Mercato, Snapshot, SpiegaProvider, TabIntrinseco, TabQualita, TabSintesi, TabStorico, TabValutazione,
} from '@/components/valutazione/ValutazionePannelli'
import { IpotesiPannello, SchedaDati } from '@/components/valutazione/ValutazioneInput'
import {
  Esito, Ipotesi, Periodo, ScenId, Settore, SETTORI, Soglie,
  calcolaEsito, calcolaIntrinseco, calcolaQualita, calcolaValutazione, defaultIpotesi, defaultSoglie, giudizioSalute, ipotesiModificate, passiVerdetto, periodoRif, sensibilita, serieStorica,
} from '@/lib/valutazione'

interface Titolo {
  ticker: string; nome: string | null; settore: Settore
  periodi: Periodo[]; ipotesi: Ipotesi; soglie: Soglie; prezzo_manuale: number | null
}
interface Salvato { ticker: string; nome: string | null; settore: Settore }
type Tab = 'sintesi' | 'valutazione' | 'qualita' | 'intrinseco' | 'storico'

// Ipotesi e soglie salvate possono essere parziali (nuovi parametri aggiunti in seguito): si completano coi valori base
function completaIpotesi(s: Settore, raw: Partial<Ipotesi> | null): Ipotesi {
  const d = defaultIpotesi(s)
  const r = raw ?? {}
  const scen = { ...d.scen }
  ;(['prud', 'cent', 'ott'] as ScenId[]).forEach(id => { scen[id] = { ...d.scen[id], ...(r.scen?.[id] ?? {}) } })
  return { ...d, ...r, scen }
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
  const [ipotesiAperte, setIpotesiAperte] = useState(false)
  const [caricamento, setCaricamento] = useState(false)
  const [importando, setImportando] = useState(false)
  const [salvandoSnap, setSalvandoSnap] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)
  const [avvisiSec, setAvvisiSec] = useState<string[]>([])
  const [stato, setStato] = useState<'ok' | 'salvo' | 'errore'>('ok')
  const sporco = useRef(false)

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
      ipotesi: completaIpotesi(settore, riga?.ipotesi as Partial<Ipotesi> | null),
      soglie: completaSoglie(riga?.soglie as Partial<Soglie> | null),
      prezzo_manuale: riga?.prezzo_manuale ?? null,
    })
    setInput(ticker); setMercato(null); setTab('sintesi')
    caricaSnapshots(uid, ticker)
    try {
      const r = await fetch(`/api/valutazione?tipo=prezzo&ticker=${encodeURIComponent(ticker)}`)
      if (r.ok) {
        const j = await r.json()
        setMercato({ prezzo: j.prezzo, valuta: j.valuta, aggiornato: j.aggiornato, fonte: j.fonte, manuale: false })
        setTitolo(t => (t && t.ticker === ticker && !t.nome && j.nome ? { ...t, nome: j.nome } : t))
      } else setErrore('Prezzo non disponibile da Yahoo: puoi inserirlo a mano in Ipotesi.')
    } catch { setErrore('Prezzo non raggiungibile: puoi inserirlo a mano in Ipotesi.') }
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

  async function importaSec() {
    if (!titolo) return
    setImportando(true); setErrore(null)
    try {
      const r = await fetch(`/api/valutazione?tipo=sec&ticker=${encodeURIComponent(titolo.ticker)}`)
      const j = await r.json()
      if (!r.ok) { setErrore(j.error ?? 'Importazione non riuscita: usa la scheda manuale.'); setImportando(false); return }
      const nuovi = j.periodi as Periodo[]
      // i valori inseriti a mano restano, anche reimportando
      const uniti = nuovi.map(n => {
        const vecchio = titolo.periodi.find(p => p.id === n.id)
        if (!vecchio) return n
        const valori = { ...n.valori }, manuali = { ...n.manuali }
        ;(Object.keys(vecchio.manuali) as (keyof typeof vecchio.manuali)[]).forEach(c => {
          if (vecchio.manuali[c]) { valori[c] = vecchio.valori[c] ?? null; manuali[c] = true }
        })
        return { ...n, valori, manuali }
      })
      const ids = new Set(uniti.map(p => p.id))
      const rimasti = titolo.periodi.filter(p => !ids.has(p.id) && !(p.tipo === 'TTM' && p.fonte.includes('SEC')))
      modifica({ periodi: [...rimasti, ...uniti], nome: titolo.nome ?? j.nome ?? null })
      setAvvisiSec(j.avvisi ?? [])
      setScheda(true)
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
    const intr = calcolaIntrinseco(titolo.settore, p, ip)
    const valuteDiverse = !!(merc.valuta && p && p.valuta !== merc.valuta && ip.cambio === 1)
    let esito: Esito = calcolaEsito(intr.vi, prezzo, titolo.soglie, intr.usati.cent.length, qual.mancanti.length)
    if (valuteDiverse) {
      esito = { mos: { prud: null, cent: null, ott: null }, segnale: 'nd', titolo: 'Valute diverse', motivazione: [`Bilancio in ${p!.valuta} e prezzo in ${merc.valuta}: imposta il cambio in Ipotesi per confrontarli. Nessun segnale viene dedotto.`] }
    }
    const salute = giudizioSalute(qual)
    const prezzoOk = valuteDiverse ? null : prezzo
    const sens = sensibilita(titolo.settore, p, ip, prezzoOk, titolo.soglie, qual.mancanti.length)
    const passi = passiVerdetto(titolo.settore, intr, esito, prezzoOk, merc.valuta, ip, titolo.soglie, qual.mancanti.length, sens.frase)
    // effetto delle regolazioni: stima con le ipotesi di base contro la stima attuale
    const ipBase = { ...defaultIpotesi(titolo.settore), cambio: ip.cambio, anni: ip.anni, pesoDcf: ip.pesoDcf }
    const iBase = calcolaIntrinseco(titolo.settore, p, ipBase)
    const eBase = calcolaEsito(iBase.vi, prezzoOk, titolo.soglie, iBase.usati.cent.length, qual.mancanti.length)
    const effetto = { viBase: iBase.vi.cent, viOra: intr.vi.cent, titoloBase: eBase.titolo, titoloOra: esito.titolo }
    return { p, merc, ip, misure, qual, intr, esito, salute, passi, sens, effetto, ipMod: ipotesiModificate(titolo.settore, ip) }
  }, [titolo, mercato])

  async function salvaSnapshot() {
    if (!titolo || !userId || !calc) return
    setSalvandoSnap(true)
    const kpi: Record<string, number | null> = {}
    calc.misure.forEach(m => { kpi[m.key] = m.valore })
    ;[...calc.qual.redditivita, ...calc.qual.crescita, ...calc.qual.solidita, ...calc.qual.cassa].forEach(i => { kpi[i.key] = i.valore })
    const { error } = await supabase.from('valutazione_snapshot').upsert({
      user_id: userId, ticker: titolo.ticker, data: new Date().toISOString().slice(0, 10), prezzo: calc.merc.prezzo, valuta: calc.merc.valuta,
      vi_prudenziale: calc.intr.vi.prud, vi_centrale: calc.intr.vi.cent, vi_ottimistico: calc.intr.vi.ott,
      margine_sicurezza: calc.esito.mos.cent, segnale: calc.esito.titolo, kpi,
    }, { onConflict: 'user_id,ticker,data' })
    if (error) setErrore('Istantanea non salvata. Riprova.')
    else await caricaSnapshots(userId, titolo.ticker)
    setSalvandoSnap(false)
  }

  const cambiaSettore = (s: Settore) => modifica({ settore: s, ipotesi: { ...titolo!.ipotesi, scen: defaultIpotesi(s).scen } })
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
            <p><strong>1. Scegli un&apos;azione</strong> (non un ETF) e il tipo di azienda. Per i titoli USA premi &ldquo;Importa da SEC&rdquo; nella Scheda dati; per gli altri mercati compili la scheda (anche incollando da Excel).</p>
            <p><strong>2. Leggi la Sintesi</strong>: a sinistra la <strong>valutazione</strong> (prezzo contro valore stimato), a destra la <strong>salute</strong> dell&apos;azienda. Sotto c&apos;è il percorso del calcolo, passo per passo.</p>
            <p><strong>3. Approfondisci solo se serve</strong> con le schede Salute azienda, Multipli, Valore intrinseco e Storico. Clicca il nome di qualsiasi indicatore per sapere cos&apos;è e da dove deriva.</p>
            <p><strong>4. Le ipotesi</strong> servono solo per la stima del valore: puoi lasciarle di base per un primo controllo.</p>
            <p>Quello che manca resta N/D, mai stimato. Il risultato è una stima, non un consiglio di acquisto.</p>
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
                  <p><strong>Berkshire Hathaway (BRK-B)</strong>: scegli <strong>Holding / Conglomerato</strong>. Possiede assicurazioni, industrie e partecipazioni quotate, quindi si guarda soprattutto il patrimonio (P/B). Bastano patrimonio e azioni; il NAV è facoltativo. È un controllo approssimativo, non una valutazione precisa.</p>
                  <p>Se cambi tipo, gli scenari tornano ai valori base del nuovo tipo; i dati di bilancio restano.</p>
                </InfoBox>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => setScheda(true)} className="btn-secondary">Scheda dati</button>
                <button onClick={() => setIpotesiAperte(true)} className="btn-secondary">Ipotesi</button>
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
              className="flex-1 min-w-0 sm:max-w-3xl [&_button]:text-center [&_button>span]:justify-center [&_button_span]:text-[13px]"
              value={tab} onChange={k => setTab(k as Tab)}
              items={[
                { key: 'sintesi', label: 'Sintesi' }, { key: 'qualita', label: 'Salute azienda' }, { key: 'valutazione', label: 'Multipli' },
                { key: 'intrinseco', label: 'Valore intrinseco' }, { key: 'storico', label: 'Storico' },
              ]}
            />
            <InfoBox title="Le cinque schede">
              <p><strong>Sintesi</strong>: il verdetto in una pagina, con il perché.</p>
              <p><strong>Salute azienda</strong>: quanto è solida e redditizia, a prescindere dal prezzo.</p>
              <p><strong>Multipli</strong>: quanto costa il titolo rispetto a utili, patrimonio e cassa.</p>
              <p><strong>Valore intrinseco</strong>: i metodi e i tre scenari che portano al valore stimato.</p>
              <p><strong>Storico</strong>: come sono cambiati i numeri negli anni e le tue stime nel tempo.</p>
            </InfoBox>
          </div>

          <LiquidPanel k={tab}>
            {tab === 'sintesi' && <TabSintesi salute={calc.salute} esito={calc.esito} intr={calc.intr} misure={calc.misure} qual={calc.qual} mercato={calc.merc} passi={calc.passi} ipMod={calc.ipMod} onVai={k => setTab(k as Tab)} onIpotesi={() => setIpotesiAperte(true)} onScheda={() => setScheda(true)} />}
            {tab === 'valutazione' && <TabValutazione misure={calc.misure} onScheda={() => setScheda(true)} />}
            {tab === 'qualita' && <TabQualita q={calc.qual} settore={titolo.settore} onScheda={() => setScheda(true)} />}
            {tab === 'intrinseco' && <TabIntrinseco intr={calc.intr} esito={calc.esito} mercato={calc.merc} sens={calc.sens} onIpotesi={() => setIpotesiAperte(true)} />}
            {tab === 'storico' && <TabStorico serie={serieStorica(titolo.periodi)} snapshots={snapshots} valuta={calc.merc.valuta} onSalva={salvaSnapshot} salvando={salvandoSnap} />}
          </LiquidPanel>

          <p className="text-[11px] text-gray-400 px-1">Stime basate sui dati e sulle ipotesi inseriti. Strumento di analisi personale: non è consulenza né un invito ad acquistare o vendere.</p>
        </>
      )}

      <Drawer open={scheda} onClose={() => setScheda(false)} title="Scheda dati" subtitle={titolo ? `${titolo.ticker} · importi in milioni` : undefined} size="xl" closeOnBlankClick={false}>
        {titolo && <SchedaDati periodi={titolo.periodi} settore={titolo.settore} onChange={p => modifica({ periodi: p })} onImportaSec={importaSec} importando={importando} avvisi={avvisiSec} />}
      </Drawer>
      <Drawer open={ipotesiAperte} onClose={() => setIpotesiAperte(false)} title="Ipotesi sul futuro"  subtitle={titolo?.ticker} closeOnBlankClick={false}>
        {titolo && calc && (
          <IpotesiPannello
            ip={titolo.ipotesi} soglie={titolo.soglie} settore={titolo.settore} prezzoManuale={titolo.prezzo_manuale}
            valutaPrezzo={calc.merc.valuta} valutaBilancio={calc.p?.valuta ?? ''}
            qualitaKeys={[...calc.qual.redditivita, ...calc.qual.crescita, ...calc.qual.solidita, ...calc.qual.cassa].filter(i => i.verde != null && i.key !== 'fcf').map(i => ({ key: i.key, label: i.label.replace(/, CAGR.*/, ', CAGR') }))}
            cagrRicavi={calc.qual.crescita.find(i => i.key === 'crRicavi')?.valore ?? null} effetto={calc.effetto}
            onIp={i => modifica({ ipotesi: i })} onSoglie={s => modifica({ soglie: s })} onPrezzo={p => modifica({ prezzo_manuale: p })}
          />
        )}
      </Drawer>
    </div>
    </SpiegaProvider>
  )
}
