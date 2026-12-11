// app/dashboard/speculativo/page.tsx
'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createClient } from '@/lib/supabase'
import { AssetPortafoglio, Liquidita, MESI, statoAttuale } from '@/types/index'
import {
  Affidabilita, AnalisiCoppia, K_MINIMO, Posizione, Scenario, affidabilita,
  calcolaScenario, capitaleCopertura, intensita,
} from '@/lib/speculativoCalculations'
import { fmtEuro, fmtSigned } from '@/components/ui/KpiCard'
import SegmentedControl from '@/components/ui/SegmentedControl'
import InfoBox from '@/components/ui/InfoBox'
import AvvisoPrezzi from '@/components/ui/AvvisoPrezzi'
import Drawer from '@/components/ui/Drawer'

type QuoteInfo = { price: number }
type Cambio = '-5' | '0' | '5'
interface Dati { disponibile: number; senzaTicker: number; assets: Posizione[] }

const CHIAVE = 'short-complementari'
const RIGHE_VISIBILI = 3
const TINTA: Record<Affidabilita, string> = {
  alta: 'bg-green-50 text-green-700',
  media: 'bg-amber-50 text-amber-700',
  bassa: 'bg-surface-100 text-gray-500',
}

const pct = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1).replace('.', ',')}%`
const dec = (v: number) => v.toFixed(2).replace('.', ',')
const colore = (v: number) => (v < 0 ? 'text-red-700' : 'text-green-700')

function valoreAsset(a: AssetPortafoglio, prezzi: Record<string, QuoteInfo>): number {
  const { quantita, prezzoCarico } = statoAttuale(a)
  const p = a.ticker && prezzi[a.ticker] ? prezzi[a.ticker].price : prezzoCarico
  return p * quantita
}

function ultimiPerChiave<T extends { anno: number; mese: string }>(righe: T[], chiave: (r: T) => string) {
  const m = new Map<string, T>()
  const ord = (r: T) => r.anno * 12 + MESI.indexOf(r.mese as (typeof MESI)[number])
  righe.forEach(r => {
    const k = chiave(r)
    const att = m.get(k)
    if (!att || ord(r) >= ord(att)) m.set(k, r)
  })
  return [...m.values()]
}

function Passo({ n, titolo, info, children }: { n: number; titolo: string; info: ReactNode; children: ReactNode }) {
  return (
    <section className="card flex flex-col gap-3 min-w-0">
      <div className="flex items-center gap-2">
        <span className="h-6 w-6 shrink-0 inline-flex items-center justify-center rounded-full bg-brand-600 text-white text-xs">{n}</span>
        <h2 className="num-display text-base font-semibold text-gray-900 flex-1">{titolo}</h2>
        {info}
      </div>
      {children}
    </section>
  )
}

function Campo({ label, value, onChange, max }: { label: string; value: number; onChange: (v: number) => void; max?: number }) {
  return (
    <label className="block text-[12px] text-gray-500">
      {label}
      <input
        type="number" min={0} max={max} value={value || ''} inputMode="decimal"
        onChange={e => onChange(Math.min(max ?? Infinity, Math.max(0, Number(e.target.value))))}
        className="input mt-1 font-mono text-right"
      />
    </label>
  )
}

function Voce({ nome, nota, valore, forte }: { nome: string; nota?: string; valore: number; forte?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-2 text-[13px] ${forte ? 'font-semibold' : ''}`}>
      <span className="min-w-0 truncate text-gray-700">{nome}{nota && <span className="ml-1.5 text-[11px] text-gray-400">{nota}</span>}</span>
      <span className="shrink-0 font-mono tabular-nums text-gray-900">{fmtSigned(valore)}</span>
    </div>
  )
}

function Esito({ titolo, accento, scenario, principale, ordine, info, piede, onDettaglio }: {
  titolo: string; accento: string; scenario: Scenario; principale: Posizione; ordine: string[]
  info: ReactNode; piede: ReactNode; onDettaglio: () => void
}) {
  const visibili = ordine.slice(0, RIGHE_VISIBILI).flatMap(t => scenario.altri.filter(a => a.ticker === t))
  const resto = scenario.altri.filter(a => !ordine.slice(0, RIGHE_VISIBILI).includes(a.ticker))
  return (
    <section className="card flex flex-col min-w-0 border-t-4" style={{ borderTopColor: accento }}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="num-display text-lg font-semibold" style={{ color: accento }}>{titolo}</h2>
        {info}
      </div>
      <p className="text-[12px] text-gray-500">{principale.ticker} stimato <strong className="text-gray-800">{pct(scenario.mercato)}</strong></p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <p className={`num-display text-4xl font-semibold ${colore(scenario.netto)}`}>{fmtSigned(scenario.netto)}</p>
        <p className="rounded-xl bg-surface-100 px-3 py-1.5 text-right text-[11px] text-gray-500">
          vs senza short
          <span className="block font-mono text-[14px] font-semibold text-gray-800">{fmtSigned(scenario.senzaShort)}</span>
        </p>
      </div>
      <div className="mt-3 divide-y divide-surface-100 border-t border-surface-100">
        <Voce nome="Short" nota="certo" valore={scenario.short} />
        <Voce nome={principale.nome} nota="calcolato" valore={scenario.principale} />
        {visibili.map(a => <Voce key={a.ticker} nome={a.nome} nota="stimato" valore={a.effetto} />)}
        {resto.length > 0 && <Voce nome={`Altri ${resto.length}`} nota="stimato" valore={resto.reduce((t, a) => t + a.effetto, 0)} />}
      </div>
      <div className="mt-auto pt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-gray-500">
        <span>{piede}</span>
        <button type="button" onClick={onDettaglio} className="font-medium text-brand-700 hover:underline">Dettaglio ETF</button>
      </div>
    </section>
  )
}

export default function SpeculativoPage() {
  const supabase = createClient()
  const [loading, setLoading] = useState(true)
  const [dati, setDati] = useState<Dati | null>(null)
  const [avvisoPrezzi, setAvvisoPrezzi] = useState<{ erroreRete: boolean; ticker: string[] }>({ erroreRete: false, ticker: [] })

  const [main, setMain] = useState('')
  const [inverso, setInverso] = useState('')
  const [risultato, setRisultato] = useState<{ chiave: string; analisi: AnalisiCoppia } | null>(null)
  const [calcolo, setCalcolo] = useState(false)
  const [errore, setErrore] = useState('')

  const [tp, setTp] = useState(10)
  const [sl, setSl] = useState(5)
  const [settimane, setSettimane] = useState(8)
  const [cambio, setCambio] = useState<Cambio>('0')
  const [rischio, setRischio] = useState(500)
  const [override, setOverride] = useState<number | null>(null)
  const [dettaglio, setDettaglio] = useState(false)

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const [portRes, liqRes] = await Promise.all([
        supabase.from('portafoglio').select('*').eq('user_id', user.id),
        supabase.from('liquidita').select('*').eq('user_id', user.id),
      ])
      const port = (portRes.data ?? []) as AssetPortafoglio[]
      const tickers = [...new Set(port.map(a => a.ticker).filter(Boolean))]
      let prezzi: Record<string, QuoteInfo> = {}
      let erroreRete = false
      if (tickers.length) {
        try {
          const res = await fetch(`/api/quote?tickers=${tickers.join(',')}`)
          if (!res.ok) throw new Error(`quote ${res.status}`)
          prezzi = await res.json()
        } catch (e) {
          console.error('Quotazioni non disponibili:', e)
          erroreRete = true // ripiego sul prezzo di carico, con avviso
        }
      }
      setAvvisoPrezzi({
        erroreRete,
        ticker: erroreRete ? [] : tickers.filter(t => !prezzi[t]),
      })

      const conti = ultimiPerChiave((liqRes.data ?? []) as Liquidita[], r => r.conto)
      const liquidita = conti.reduce((s, c) => s + (c.saldo ?? 0), 0)
      const riservaAsset = port.filter(a => a.svincolato).reduce((s, a) => s + valoreAsset(a, prezzi), 0)

      const perTicker = new Map<string, Posizione>()
      let senzaTicker = 0
      port.forEach(x => {
        const valore = valoreAsset(x, prezzi)
        if (valore <= 0) return
        if (!x.ticker) { senzaTicker += 1; return }
        const att = perTicker.get(x.ticker)
        if (att) att.valore += valore
        else perTicker.set(x.ticker, { ticker: x.ticker, nome: x.nome || x.descrizione || x.asset || x.ticker, valore })
      })
      const assets = [...perTicker.values()].sort((m, n) => n.valore - m.valore)

      let salvato: { main?: string; inverso?: string } = {}
      try { salvato = JSON.parse(localStorage.getItem(CHIAVE) ?? '{}') } catch { /* nessuna scelta salvata */ }
      setMain(assets.some(x => x.ticker === salvato.main) ? salvato.main! : assets[0]?.ticker ?? '')
      setInverso(salvato.inverso ?? '')

      setDati({ disponibile: liquidita + riservaAsset, senzaTicker, assets })
      setLoading(false)
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const ticker = inverso.trim()
  const chiave = `${main}|${ticker}`
  const analisi = risultato?.chiave === chiave ? risultato.analisi : null

  async function calcola() {
    if (!dati || !main || !ticker) return
    setCalcolo(true)
    setErrore('')
    try {
      const altri = dati.assets.filter(a => a.ticker !== main).map(a => encodeURIComponent(a.ticker)).join(',')
      const res = await fetch(`/api/correlazione?main=${encodeURIComponent(main)}&inverso=${encodeURIComponent(ticker)}&altri=${altri}`)
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error ?? 'Analisi non riuscita')
      setRisultato({ chiave, analisi: json as AnalisiCoppia })
      setOverride(null)
      try { localStorage.setItem(CHIAVE, JSON.stringify({ main, inverso: ticker })) } catch { /* non salvato */ }
    } catch (e) {
      setErrore(e instanceof Error ? e.message : 'Analisi non riuscita')
    } finally {
      setCalcolo(false)
    }
  }

  if (loading || !dati) {
    return <div className="flex items-center justify-center h-64 text-sm text-gray-400">Caricamento…</div>
  }

  const principale = dati.assets.find(a => a.ticker === main)
  const altri = dati.assets.filter(a => a.ticker !== main)
  const valida = analisi && intensita(analisi) >= K_MINIMO ? analisi : null

  const daRischio = sl > 0 ? rischio / (sl / 100) : 0
  const suggerito = Math.round(Math.min(daRischio, dati.disponibile > 0 ? dati.disponibile : daRischio))
  const capitale = override ?? suggerito
  const coperture = valida && principale ? capitaleCopertura(valida, principale, altri) : null
  const maxSlider = Math.ceil(Math.max(coperture?.tutto ?? 0, daRischio, dati.disponibile, 1000) / 500) * 500

  const scenario = (rendimento: number, dollaro: number) =>
    valida && principale
      ? calcolaScenario({ analisi: valida, principale, altri, capitale, rendimentoShort: rendimento, dollaro, settimane })
      : null
  const d = Number(cambio) / 100
  const inTp = scenario(tp / 100, d)
  const inSl = scenario(-sl / 100, d)
  const ordine = inTp ? [...inTp.altri].sort((a, b) => Math.abs(b.effetto) - Math.abs(a.effetto)).map(a => a.ticker) : []
  const senzaStima = analisi ? altri.filter(a => !analisi.altri[a.ticker]) : []

  return (
    <div className="max-w-[1680px] mx-auto flex flex-col gap-4">
      <AvvisoPrezzi ticker={avvisoPrezzi.ticker} erroreRete={avvisoPrezzi.erroreRete} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Passo n={1} titolo="La coppia" info={
          <InfoBox title="La coppia">
            <p>Scegli l’ETF che vuoi coprire e il ticker Yahoo dello strumento inverso (es. XSPS.MI).</p>
            <p>L’app confronta 2 anni di rendimenti settimanali: quanto l’inverso segue al contrario il tuo ETF e quanto si muove con il dollaro.</p>
          </InfoBox>
        }>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-[12px] text-gray-500">Ho in portafoglio
              <select value={main} onChange={e => setMain(e.target.value)} className="input mt-1">
                {dati.assets.map(a => <option key={a.ticker} value={a.ticker}>{a.ticker} · {fmtEuro(a.valore)}</option>)}
              </select>
            </label>
            <label className="block text-[12px] text-gray-500">Vado short con
              <input value={inverso} onChange={e => setInverso(e.target.value.toUpperCase())} placeholder="es. XSPS.MI" className="input mt-1 font-mono" />
            </label>
          </div>
          <button type="button" onClick={calcola} disabled={!ticker || !main || calcolo} className="btn-primary">
            {calcolo ? 'Analisi…' : analisi ? 'Ricalcola' : 'Analizza la coppia'}
          </button>
          {errore && <p role="alert" className="text-xs text-red-600">{errore}</p>}
          {analisi && !valida && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[12px] text-red-700">Questo strumento non si muove al contrario di {main}: non lo copre.</p>
          )}
          {valida && (
            <p className={`rounded-xl px-3 py-2 text-[12px] ${valida.inverso.r2 >= 0.7 ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>
              {valida.inverso.r2 >= 0.7 ? 'Copertura coerente' : 'Copertura imprecisa'}: intensità {dec(intensita(valida))}, movimenti spiegati {Math.round(valida.inverso.r2 * 100)}%.
              {Math.abs(valida.inverso.gamma) >= 0.4 && <strong className="block">Attenzione: lo short si muove anche con il dollaro.</strong>}
            </p>
          )}
        </Passo>

        <Passo n={2} titolo="Uscite e scenario" info={
          <InfoBox title="Come stimo il movimento">
            <p>Take profit e stop sono sul prezzo dello strumento short.</p>
            <p>Da lì ricavo il movimento del tuo ETF usando intensità, effetto del dollaro, volatilità e durata. Il ricalcolo giornaliero fa sì che +10% sull’inverso non equivalga a −10% sull’ETF.</p>
            <p>È una stima: non considera costi, interessi e gap oltre lo stop.</p>
          </InfoBox>
        }>
          <div className="grid grid-cols-3 gap-3">
            <Campo label="Take profit %" value={tp} onChange={setTp} max={100} />
            <Campo label="Stop loss %" value={sl} onChange={v => { setSl(v); setOverride(null) }} max={90} />
            <Campo label="Settimane" value={settimane} onChange={setSettimane} max={104} />
          </div>
          <div>
            <p className="mb-1.5 text-[12px] text-gray-500">Dollaro rispetto all’euro</p>
            <SegmentedControl<Cambio>
              ariaLabel="Scenario cambio" value={cambio} onChange={setCambio}
              options={[{ value: '-5', label: '−5%' }, { value: '0', label: 'Fermo' }, { value: '5', label: '+5%' }]}
            />
          </div>
        </Passo>

        <Passo n={3} titolo="Capitale short" info={
          <InfoBox title="Quanto capitale">
            <p>Il suggerito è la perdita massima divisa per lo stop, entro il disponibile (liquidità più riserva).</p>
            <p>“Solo ETF” e “Tutto” indicano il capitale che, a cambio fermo, compensa circa il movimento di quella parte.</p>
          </InfoBox>
        }>
          <p className="num-display text-3xl font-semibold text-gray-900">
            {fmtEuro(capitale)}
            <span className="ml-2 font-sans text-[12px] font-normal text-gray-500">allo stop perdi {fmtEuro((capitale * sl) / 100)}</span>
          </p>
          <input type="range" aria-label="Capitale short" min={0} max={maxSlider} step={100} value={Math.min(capitale, maxSlider)}
            onChange={e => setOverride(Number(e.target.value))} className="w-full accent-brand-600" />
          <Campo label="Perdita massima accettata €" value={rischio} onChange={v => { setRischio(v); setOverride(null) }} />
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => setOverride(null)} className="btn-secondary !px-2 !text-xs">Da rischio</button>
            <button type="button" disabled={!coperture} onClick={() => setOverride(Math.round(coperture!.soloPrincipale))} className="btn-secondary !px-2 !text-xs">Solo ETF</button>
            <button type="button" disabled={!coperture} onClick={() => setOverride(Math.round(coperture!.tutto))} className="btn-secondary !px-2 !text-xs">Tutto</button>
          </div>
          {capitale > dati.disponibile && <p className="text-xs text-amber-700">Supera il disponibile ({fmtEuro(dati.disponibile)}).</p>}
        </Passo>
      </div>

      {inTp && inSl && principale ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Esito
            titolo="Take profit" accento="#1f5fa8" scenario={inTp} principale={principale} ordine={ordine} onDettaglio={() => setDettaglio(true)}
            piede={<>Short netto 26%: <strong>{fmtSigned(inTp.short * 0.74)}</strong></>}
            info={
              <InfoBox title="Tasse in take profit">
                <p>L’utile su un ETF inverso è reddito di capitale: 26%, non compensabile con minusvalenze.</p>
                <p>Il netto in grande è lordo. Promemoria generale, non consulenza.</p>
              </InfoBox>
            }
          />
          <Esito
            titolo="Stop loss" accento="#9a5200" scenario={inSl} principale={principale} ordine={ordine} onDettaglio={() => setDettaglio(true)}
            piede={<>Minusvalenza: <strong>{fmtEuro(-inSl.short)}</strong></>}
            info={
              <InfoBox title="Minusvalenza allo stop">
                <p>La perdita su un ETF è reddito diverso: si compensa solo con redditi diversi (azioni, obbligazioni, ETC, certificati), entro il quarto anno successivo.</p>
                <p>Non compensa il guadagno realizzato su un ETF.</p>
              </InfoBox>
            }
          />
          <section className="card flex flex-col gap-2 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="num-display text-base font-semibold text-gray-900">Se cambia il dollaro</h2>
              <InfoBox title="Come leggere il netto">
                <p>Netto = risultato dello short più variazione dei tuoi ETF rispetto a oggi.</p>
                <p>Finché lo short è più piccolo di ciò che copre, a cambio fermo riduce le oscillazioni senza invertirle.</p>
              </InfoBox>
            </div>
            <table className="w-full text-[13px]">
              <thead>
                <tr><th className="table-th">Netto totale</th><th className="table-th !text-right">in TP</th><th className="table-th !text-right">in SL</th></tr>
              </thead>
              <tbody>
                {([['-5', 'Dollaro −5%'], ['0', 'Fermo'], ['5', 'Dollaro +5%']] as [Cambio, string][]).map(([v, label]) => {
                  const a = scenario(tp / 100, Number(v) / 100)!
                  const b = scenario(-sl / 100, Number(v) / 100)!
                  return (
                    <tr key={v} onClick={() => setCambio(v)} className={`cursor-pointer ${v === cambio ? 'bg-brand-50' : ''}`}>
                      <td className="table-td !text-left font-sans text-gray-600">{label}</td>
                      <td className={`table-td !text-right font-mono ${colore(a.netto)}`}>{fmtSigned(a.netto)}</td>
                      <td className={`table-td !text-right font-mono ${colore(b.netto)}`}>{fmtSigned(b.netto)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {(senzaStima.length > 0 || dati.senzaTicker > 0) && (
              <p className="text-[11px] text-amber-700">
                Esclusi dalla stima: {senzaStima.map(a => a.ticker).join(', ')}
                {dati.senzaTicker > 0 && `${senzaStima.length > 0 ? ' e ' : ''}${dati.senzaTicker} asset senza ticker`}.
              </p>
            )}
          </section>
        </div>
      ) : (
        <div className="card py-10 text-center text-sm text-gray-400">Scegli la coppia e premi “Analizza la coppia” per vedere take profit e stop loss.</div>
      )}

      <Drawer open={dettaglio} onClose={() => setDettaglio(false)} variant="center" title="Effetto sugli altri ETF"
        subtitle={`Stima = valore × (beta × movimento di ${main} + effetto dollaro × cambio)`}>
        <table className="w-full text-[12px]">
          <thead>
            <tr><th className="table-th">ETF</th><th className="table-th !text-right">Beta</th><th className="table-th !text-right">Dollaro</th><th className="table-th !text-right">TP</th><th className="table-th !text-right">SL</th></tr>
          </thead>
          <tbody>
            {ordine.map(t => {
              const a = inTp?.altri.find(x => x.ticker === t)
              const b = inSl?.altri.find(x => x.ticker === t)
              if (!a || !b) return null
              return (
                <tr key={t}>
                  <td className="table-td !text-left font-sans">
                    {a.nome}
                    <span className={`mt-1 block w-fit rounded-full px-2 py-0.5 text-[10px] font-medium ${TINTA[affidabilita(a.r2)]}`}>
                      Affidabilità {affidabilita(a.r2)} · {Math.round(a.r2 * 100)}%
                    </span>
                  </td>
                  <td className="table-td !text-right font-mono">{dec(a.beta)}</td>
                  <td className="table-td !text-right font-mono">{dec(a.gamma)}</td>
                  <td className="table-td !text-right font-mono">{fmtSigned(a.effetto)}</td>
                  <td className="table-td !text-right font-mono">{fmtSigned(b.effetto)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="mt-3 text-[11px] text-gray-400">Affidabilità = quota dei movimenti passati spiegata dalla stima: alta da 70%, media da 40%, bassa sotto. Con beta vicino a zero (es. obbligazionari) è normale che sia bassa. Nei ribassi forti le relazioni possono cambiare.</p>
      </Drawer>
    </div>
  )
}
