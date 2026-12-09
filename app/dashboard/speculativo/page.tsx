// app/dashboard/speculativo/page.tsx
'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import {
  AssetPortafoglio, ContoFlag, FondoPensione, Liquidita, MESI, statoAttuale,
} from '@/types/index'
import {
  Correlazione, NOTA_FISCALE, QualitaCopertura, TipoStrumento,
  betaPosizione, calcolaGrigliaMercato, calcolaScenari, calcolaSizing,
  corrPosizione, qualitaCopertura,
} from '@/lib/speculativoCalculations'
import KpiCard, { fmtEuro, fmtSigned } from '@/components/ui/KpiCard'
import SegmentedControl from '@/components/ui/SegmentedControl'
import InfoBox from '@/components/ui/InfoBox'
import AvvisoPrezzi from '@/components/ui/AvvisoPrezzi'
import Drawer from '@/components/ui/Drawer'
import { Pill } from '@/components/fire/FireKpis'
import { IconSliders } from '@/components/ui/Icons'

type QuoteInfo = { price: number }
type Fonte = 'riserva' | 'liquidita' | 'entrambe'
type Vista = 'scenari' | 'mercato' | 'confronto'

interface AssetRow { id: string; nome: string; ticker: string; valore: number; azionario: boolean }
interface Dati { patrimonio: number; riserva: number; liquidita: number; riservaAsset: number; assets: AssetRow[] }
interface Candidato {
  tipo: TipoStrumento; ticker: string; prezzo: string
  corr: Correlazione | null; stato: 'idle' | 'loading' | 'errore'; errore: string
}

const CAND_VUOTO = (tipo: TipoStrumento): Candidato => ({ tipo, ticker: '', prezzo: '', corr: null, stato: 'idle', errore: '' })

const fmtPctD = (n: number, d = 1) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(d).replace('.', ',')}%`
const fmt2 = (n: number | null) => (n === null ? 'n.d.' : n.toFixed(2).replace('.', ','))
const num = (s: string) => Number(s.replace(',', '.')) || 0

const BADGE: Record<QualitaCopertura, { testo: string; tone: 'positive' | 'warning' | 'negative' }> = {
  buona: { testo: 'Affidabile', tone: 'positive' },
  parziale: { testo: 'Parziale', tone: 'warning' },
  debole: { testo: 'Debole', tone: 'warning' },
  inversa: { testo: 'Non copre', tone: 'negative' },
}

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

function Riga({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-[13px] text-gray-500">{label}</span>
      <div className="text-right">{children}</div>
    </div>
  )
}

function NumInput({ label, value, onChange, suffix }: { label: string; value: number; onChange: (v: number) => void; suffix: string }) {
  return (
    <label className="block text-[12px] text-gray-500">
      {label}
      <div className="relative mt-1">
        <input
          type="number" step="0.1" min="0" value={value}
          onChange={e => onChange(Number(e.target.value))}
          className="input !py-1.5 pr-7 text-right font-mono"
        />
        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">{suffix}</span>
      </div>
    </label>
  )
}

const TH = 'table-th !text-right'
const TD = 'table-td !text-right font-mono tabular-nums'
const TDL = 'table-td !text-left font-sans text-gray-500'

export default function SpeculativoPage() {
  const supabase = createClient()
  const [loading, setLoading] = useState(true)
  const [dati, setDati] = useState<Dati | null>(null)

  const [fonte, setFonte] = useState<Fonte>('riserva')
  const [rischioPct, setRischioPct] = useState(0.5)
  const [tettoPct, setTettoPct] = useState(30)
  const [stopPct, setStopPct] = useState(10)
  const [targetPct, setTargetPct] = useState(20)

  const [selez, setSelez] = useState<Set<string>>(new Set())
  const [paniereAperto, setPaniereAperto] = useState(false)
  const [vista, setVista] = useState<Vista>('scenari')

  const [cands, setCands] = useState<Candidato[]>([CAND_VUOTO('etf_inverso'), CAND_VUOTO('azione')])
  const [sel, setSel] = useState(0)
  const [override, setOverride] = useState<number | null>(null)
  const [avvisoPrezzi, setAvvisoPrezzi] = useState<{ erroreRete: boolean; ticker: string[] }>({ erroreRete: false, ticker: [] })

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const [portRes, liqRes, fondoRes, flagRes] = await Promise.all([
        supabase.from('portafoglio').select('*').eq('user_id', user.id),
        supabase.from('liquidita').select('*').eq('user_id', user.id),
        supabase.from('fondo_pensione').select('*').eq('user_id', user.id),
        supabase.from('conto_flags').select('*').eq('user_id', user.id),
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
      const flags = (flagRes.data ?? []) as ContoFlag[]
      const liquidita = conti.reduce((s, c) => s + (c.saldo ?? 0), 0)
      const riservaLiq = conti
        .filter(c => flags.find(f => f.conto === c.conto)?.svincolata)
        .reduce((s, c) => s + (c.saldo ?? 0), 0)
      const riservaAsset = port.filter(a => a.svincolato).reduce((s, a) => s + valoreAsset(a, prezzi), 0)
      const fondo = ultimiPerChiave((fondoRes.data ?? []) as FondoPensione[], r => r.fondo)
        .reduce((s, f) => s + (f.saldo ?? 0), 0)
      const valorePort = port.reduce((s, a) => s + valoreAsset(a, prezzi), 0)

      const assets: AssetRow[] = port
        .map((a, i) => ({
          id: a.id ?? String(i),
          nome: a.nome || a.descrizione || a.asset || a.ticker,
          ticker: a.ticker ?? '',
          valore: valoreAsset(a, prezzi),
          azionario: a.classe_rischio === 'azionario',
        }))
        .filter(a => a.valore > 0)
        .sort((x, y) => y.valore - x.valore)
      const azionari = assets.filter(a => a.azionario)

      setSelez(new Set((azionari.length > 0 ? azionari : assets).map(a => a.id)))
      setDati({ patrimonio: liquidita + valorePort + fondo, riserva: riservaAsset + riservaLiq, liquidita, riservaAsset, assets })
      setLoading(false)
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const aggiorna = (i: number, patch: Partial<Candidato>) =>
    setCands(cs => cs.map((c, k) => (k === i ? { ...c, ...patch } : c)))

  const long = useMemo(() => (dati ? dati.assets.filter(a => selez.has(a.id)) : []), [dati, selez])
  const valoreLong = long.reduce((s, a) => s + a.valore, 0)
  const basketLong = long
    .filter(a => a.ticker)
    .slice(0, 8)
    .map(a => `${encodeURIComponent(a.ticker)}:${Math.round(a.valore)}`)
    .join(',')

  function cambiaPaniere(next: Set<string>) {
    setSelez(next)
    setCands(cs => cs.map(c => ({ ...c, corr: null })))
  }
  function toggleAsset(id: string) {
    const next = new Set(selez)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    cambiaPaniere(next)
  }

  async function analizza(i: number) {
    const c = cands[i]
    const ticker = c.ticker.trim()
    if (!ticker) return
    aggiorna(i, { stato: 'loading', errore: '', corr: null })
    try {
      const [q, r] = await Promise.all([
        fetch(`/api/quote?tickers=${encodeURIComponent(ticker)}`).then(x => x.json()),
        fetch(`/api/correlazione?strumento=${encodeURIComponent(ticker)}&long=${basketLong}`),
      ])
      const prezzo: number | undefined = q?.[ticker]?.price
      const corrJson = await r.json()
      if (!r.ok) throw new Error(corrJson?.error ?? 'Analisi non riuscita')
      aggiorna(i, { stato: 'idle', prezzo: prezzo ? String(prezzo) : c.prezzo, corr: corrJson as Correlazione })
    } catch (e) {
      aggiorna(i, { stato: 'errore', errore: e instanceof Error ? e.message : 'Errore' })
    }
  }

  const disponibile = useMemo(() => {
    if (!dati) return 0
    if (fonte === 'riserva') return dati.riserva
    if (fonte === 'liquidita') return dati.liquidita
    return dati.liquidita + dati.riservaAsset
  }, [dati, fonte])

  const patrimonio = dati?.patrimonio ?? 0
  const sizing = useMemo(
    () => calcolaSizing({ patrimonio, disponibile, rischioPct, tettoPct, stopPct }),
    [patrimonio, disponibile, rischioPct, tettoPct, stopPct]
  )

  const cand = cands[sel]
  const prezzo = num(cand.prezzo)
  const betaPos = betaPosizione(cand.tipo, cand.corr)
  const capitale = override ?? sizing.importo
  const quantita = prezzo > 0 ? Math.floor(capitale / prezzo) : null
  const capitaleEff = quantita !== null ? quantita * prezzo : capitale

  const scenari = useMemo(
    () => calcolaScenari({ patrimonio, valoreLong, capitale: capitaleEff, stopPct, targetPct, betaPos }),
    [patrimonio, valoreLong, capitaleEff, stopPct, targetPct, betaPos]
  )
  const griglia = useMemo(
    () => calcolaGrigliaMercato({ patrimonio, valoreLong, capitale: capitaleEff, betaPos }),
    [patrimonio, valoreLong, capitaleEff, betaPos]
  )

  if (loading || !dati) {
    return <div className="flex items-center justify-center h-64 text-sm text-gray-400">Caricamento…</div>
  }

  const maxSlider = Math.max(Math.round(Math.max(disponibile, sizing.importo)), 1000)
  const pos = (v: number) => `${Math.min(100, (v / maxSlider) * 100)}%`
  const perdStop = (capitaleEff * stopPct) / 100
  const utileTarget = (capitaleEff * targetPct) / 100
  const pctPatr = (v: number) => (patrimonio > 0 ? (v / patrimonio) * 100 : 0)
  const pctDisp = disponibile > 0 ? (capitaleEff / disponibile) * 100 : 0
  const q = qualitaCopertura(corrPosizione(cand.tipo, cand.corr))
  const nomeScenario = { stop: 'Stop', neutro: 'Neutro', target: 'Target' }

  return (
    <div className="max-w-[1680px] mx-auto flex flex-col gap-4 xl:h-[calc(100dvh-104px)]">
      <AvvisoPrezzi ticker={avvisoPrezzi.ticker} erroreRete={avvisoPrezzi.erroreRete} />
      {/* Zona KPI: capitale in evidenza + 3 KPI compatti */}
      <div className="grid gap-3 xl:grid-cols-[5fr_7fr] shrink-0">
        <KpiCard
          variant="featured"
          label="Capitale impiegato nello short"
          value={fmtEuro(capitaleEff)}
          color="#3f6b4f"
          delta={null}
          badge={
            override === null
              ? <Pill tone="neutral">Suggerito · limita il {sizing.vincolo === 'rischio' ? 'rischio' : 'capitale'}</Pill>
              : <Pill tone="warning">Scelto da te · suggerito {fmtEuro(sizing.importo)}</Pill>
          }
          headerRight={<ShortInfoBox />}
          extra={
            <div>
              <div className="relative">
                <input
                  type="range" min={0} max={maxSlider} step={Math.max(50, Math.round(maxSlider / 200))}
                  value={Math.min(capitale, maxSlider)} onChange={e => setOverride(Number(e.target.value))}
                  className="w-full accent-brand-600" aria-label="Capitale impiegato"
                />
                <div className="pointer-events-none relative h-2">
                  <span className="absolute top-0 h-2 w-0.5 -translate-x-1/2 bg-red-500" style={{ left: pos(sizing.limiteRischio) }} />
                  <span className="absolute top-0 h-2 w-0.5 -translate-x-1/2 bg-amber-500" style={{ left: pos(sizing.limiteCapitale) }} />
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-gray-500">
                <span><span className="text-red-500">▮</span> Limite rischio <span className="font-mono text-gray-800">{fmtEuro(sizing.limiteRischio)}</span></span>
                <span><span className="text-amber-500">▮</span> Limite capitale <span className="font-mono text-gray-800">{fmtEuro(sizing.limiteCapitale)}</span></span>
                {override !== null && (
                  <button type="button" onClick={() => setOverride(null)} className="font-medium text-brand-700 hover:underline">Ripristina suggerito</button>
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-surface-100 pt-3 text-[12px] text-gray-500">
                <p>Quantità <span className="block font-mono text-[13px] font-semibold text-gray-900">{quantita === null ? 'serve il prezzo' : quantita.toLocaleString('it-IT')}</span></p>
                <p>Disponibile usato <span className="block font-mono text-[13px] font-semibold text-gray-900">{pctDisp.toFixed(0)}%</span></p>
              </div>
            </div>
          }
        />
        <div className="grid gap-2 sm:gap-3 grid-cols-2 sm:grid-cols-3">
          <KpiCard
            variant="compact" label="Perdita a stop" value={fmtSigned(-perdStop)} tone="negative" color="#b91c1c" delta={null}
            badge={<Pill tone="negative">{fmtPctD(-pctPatr(perdStop), 2)} patr.</Pill>}
            minis={[{ label: 'Stop loss', value: `−${stopPct.toString().replace('.', ',')}%` }]}
          />
          <KpiCard
            variant="compact" label="Utile a target" value={fmtSigned(utileTarget)} tone="positive" color="#3f6b4f" delta={null}
            badge={<Pill tone="positive">{fmtPctD(pctPatr(utileTarget), 2)} patr.</Pill>}
            minis={[{ label: 'Target', value: `+${targetPct.toString().replace('.', ',')}%` }]}
          />
          <KpiCard
            variant="compact" className="col-span-2 sm:col-span-1" label="Copertura sui long" color="#b45309" delta={null}
            value={betaPos === null ? 'Da analizzare' : `beta ${fmt2(betaPos)}`}
            badge={q ? <Pill tone={BADGE[q].tone}>{BADGE[q].testo}</Pill> : <Pill>N/D</Pill>}
            minis={cand.corr
              ? [{ label: 'Correlazione', value: fmt2(corrPosizione(cand.tipo, cand.corr)) }, { label: 'Giorni', value: String(cand.corr.n) }]
              : [{ label: 'Premi Analizza', value: '→' }]}
          />
        </div>
      </div>

      {/* Riga principale: scenari + colonna destra (strumento, ipotesi) */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:flex-1 xl:min-h-0">
        <div className="card flex flex-col xl:min-h-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <p className="num-display text-base font-semibold text-gray-900">
              {vista === 'scenari' ? 'Scenari sul patrimonio' : vista === 'mercato' ? 'Se i tuoi long si muovono di…' : 'Confronto A / B'}
            </p>
            <SegmentedControl<Vista>
              ariaLabel="Vista"
              value={vista} onChange={setVista}
              options={[{ value: 'scenari', label: 'Scenari' }, { value: 'mercato', label: 'Mercato' }, { value: 'confronto', label: 'Confronto A/B' }]}
            />
          </div>

          <div className="overflow-x-auto xl:flex-1 xl:min-h-0 xl:overflow-y-auto">
            {vista === 'scenari' && (
              <>
                <table className="m-cards w-full">
                  <thead>
                    <tr>
                      <th className="table-th" />
                      {scenari.map(s => <th key={s.chiave} className={TH}>{nomeScenario[s.chiave]}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className={TDL}>Posizione</td>
                      {scenari.map(s => <td key={s.chiave} className={TD}>{fmtSigned(s.pnlShort)}</td>)}
                    </tr>
                    <tr>
                      <td className={TDL}>Long</td>
                      {scenari.map(s => (
                        <td key={s.chiave} className={TD}>
                          {s.mercatoPct === null && s.chiave !== 'neutro' ? 'n.d.' : fmtSigned(s.pnlLong)}
                          {s.mercatoPct !== null && s.chiave !== 'neutro' && <span className="block text-[11px] text-gray-400">{fmtPctD(s.mercatoPct, 0)}</span>}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className={`${TDL} !text-gray-800 font-semibold`}>Variazione</td>
                      {scenari.map(s => (
                        <td key={s.chiave} className={`${TD} font-semibold ${s.deltaNetto < 0 ? 'text-red-700' : s.deltaNetto > 0 ? 'text-green-700' : 'text-gray-800'}`}>
                          {fmtSigned(s.deltaNetto)}
                          <span className="block text-[11px] font-normal text-gray-400">{fmtPctD(pctPatr(s.deltaNetto), 2)}</span>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className={TDL}>Patrimonio</td>
                      {scenari.map(s => <td key={s.chiave} className={TD}>{fmtEuro(s.patrimonioFinale)}</td>)}
                    </tr>
                  </tbody>
                </table>
                {betaPos === null && <p className="mt-3 text-xs text-amber-700">Premi Analizza per stimare l&apos;effetto sui long: per ora vedi solo la posizione.</p>}
                {betaPos !== null && Math.abs(betaPos) < 0.15 && <p className="mt-3 text-xs text-amber-700">Beta vicino a zero: effetto sui long non stimabile.</p>}
              </>
            )}

            {vista === 'mercato' && (
              <table className="m-cards w-full">
                <thead>
                  <tr>
                    <th className="table-th">Mercato</th><th className={TH}>Senza short</th><th className={TH}>Con short</th><th className={TH}>Differenza</th>
                  </tr>
                </thead>
                <tbody>
                  {griglia.map(r => {
                    const diff = r.conShort === null ? null : r.conShort - r.senzaShort
                    return (
                      <tr key={r.mercatoPct}>
                        <td className={TDL}>{fmtPctD(r.mercatoPct, 0)}</td>
                        <td className={`${TD} text-gray-500`}>{fmtEuro(r.senzaShort)}</td>
                        <td className={`${TD} text-gray-800`}>{r.conShort === null ? 'n.d.' : fmtEuro(r.conShort)}</td>
                        <td className={`${TD} ${diff === null ? '' : diff < 0 ? 'text-red-700' : 'text-green-700'}`}>{diff === null ? 'n.d.' : fmtSigned(diff)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}

            {vista === 'confronto' && (
              <>
                <table className="m-cards w-full">
                  <thead>
                    <tr><th className="table-th" /><th className={TH}>A</th><th className={TH}>B</th></tr>
                  </thead>
                  <tbody>
                    {([
                      ['Strumento', (c: Candidato) => c.ticker || '—'],
                      ['Tipo', (c: Candidato) => (c.tipo === 'etf_inverso' ? 'ETF inverso' : 'Azione')],
                      ['Correlazione', (c: Candidato) => fmt2(corrPosizione(c.tipo, c.corr))],
                      ['Beta sui long', (c: Candidato) => fmt2(betaPosizione(c.tipo, c.corr))],
                      ['Se long −10%', (c: Candidato) => { const b = betaPosizione(c.tipo, c.corr); return b === null ? 'n.d.' : fmtSigned((capitaleEff * b * -10) / 100) }],
                    ] as [string, (c: Candidato) => string][]).map(([label, fn]) => (
                      <tr key={label}>
                        <td className={TDL}>{label}</td>
                        {cands.map((c, i) => <td key={i} className={`${TD} text-gray-800`}>{fn(c)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-[11px] text-gray-400">Stesso capitale e stesso stop per entrambi. Promemoria fiscale generale, non consulenza: verifica con il commercialista.</p>
              </>
            )}
          </div>
        </div>

        <div className="grid gap-3 xl:grid-rows-[auto_minmax(0,1fr)] xl:min-h-0">
          {/* Strumento */}
          <div className="card">
            <div className="flex items-center justify-between gap-2">
              <p className="num-display text-base font-semibold text-gray-900">Strumento</p>
              <SegmentedControl<string>
                ariaLabel="Strumento"
                value={String(sel)} onChange={v => { setSel(Number(v)); setOverride(null) }}
                options={[{ value: '0', label: 'A' }, { value: '1', label: 'B' }]}
              />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <label className="block text-[12px] text-gray-500">Tipo
                <select value={cand.tipo} onChange={e => aggiorna(sel, { tipo: e.target.value as TipoStrumento, corr: null })} className="input mt-1 !py-1.5">
                  <option value="etf_inverso">ETF inverso</option>
                  <option value="azione">Azione short</option>
                </select>
              </label>
              <label className="block text-[12px] text-gray-500">Ticker
                <input value={cand.ticker} onChange={e => aggiorna(sel, { ticker: e.target.value.toUpperCase(), corr: null })} className="input mt-1 !py-1.5 font-mono" />
              </label>
              <label className="block text-[12px] text-gray-500">Prezzo
                <input value={cand.prezzo} onChange={e => aggiorna(sel, { prezzo: e.target.value })} inputMode="decimal" className="input mt-1 !py-1.5 font-mono" />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => analizza(sel)} disabled={!cand.ticker.trim() || cand.stato === 'loading' || !basketLong} className="btn-primary !py-1.5">
                {cand.stato === 'loading' ? 'Analisi…' : 'Analizza'}
              </button>
              {cand.stato === 'errore' && <span className="text-xs text-red-600">{cand.errore}</span>}
              {!basketLong && <span className="text-xs text-amber-700">Scegli almeno un asset con ticker nel paniere.</span>}
            </div>
            <p className="mt-2.5 text-[11px] leading-snug text-gray-400">
              {cand.tipo === 'etf_inverso' ? 'Ricalcolo giornaliero: su settimane o mesi può discostarsi dal rendimento atteso. ' : ''}
              {NOTA_FISCALE[cand.tipo]}
            </p>
          </div>

          {/* Ipotesi */}
          <div className="card xl:overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <p className="num-display text-base font-semibold text-gray-900">Ipotesi</p>
              <IconSliders size={16} className="text-gray-400" />
            </div>
            <div className="mt-1 divide-y divide-surface-100">
              <Riga label="Patrimonio totale"><span className="font-mono text-[13px] text-gray-900">{fmtEuro(patrimonio)}</span></Riga>
              <div className="py-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] text-gray-500">Capitale disponibile</span>
                  <span className="font-mono text-[13px] text-gray-900">{fmtEuro(disponibile)}</span>
                </div>
                <div className="mt-2">
                  <SegmentedControl<Fonte>
                    ariaLabel="Fonte del capitale"
                    value={fonte} onChange={v => { setFonte(v); setOverride(null) }}
                    options={[{ value: 'riserva', label: 'Riserva' }, { value: 'liquidita', label: 'Liquidità' }, { value: 'entrambe', label: 'Entrambe' }]}
                  />
                </div>
              </div>
              <Riga label="Paniere long">
                <button type="button" onClick={() => setPaniereAperto(true)} className="btn-secondary !py-1 !px-2.5 !text-xs">
                  {long.length} asset · {fmtEuro(valoreLong)}
                </button>
              </Riga>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <NumInput label="Perdita max (% patr.)" value={rischioPct} onChange={v => { setRischioPct(v); setOverride(null) }} suffix="%" />
              <NumInput label="Tetto su disponibile" value={tettoPct} onChange={v => { setTettoPct(v); setOverride(null) }} suffix="%" />
              <NumInput label="Stop loss" value={stopPct} onChange={v => { setStopPct(v); setOverride(null) }} suffix="%" />
              <NumInput label="Target" value={targetPct} onChange={setTargetPct} suffix="%" />
            </div>
          </div>
        </div>
      </div>

      {/* Popup paniere long */}
      <Drawer
        open={paniereAperto} onClose={() => setPaniereAperto(false)} variant="center"
        title="Paniere long" subtitle="Gli asset usati per stimare correlazione e beta. Dopo ogni modifica premi di nuovo Analizza."
      >
        <div className="mb-2 flex gap-4 text-xs font-medium text-brand-700">
          <button type="button" onClick={() => cambiaPaniere(new Set(dati.assets.filter(a => a.azionario).map(a => a.id)))}>Solo azionari</button>
          <button type="button" onClick={() => cambiaPaniere(new Set(dati.assets.map(a => a.id)))}>Tutti</button>
          <button type="button" onClick={() => cambiaPaniere(new Set())}>Nessuno</button>
        </div>
        <div className="divide-y divide-surface-100">
          {dati.assets.map(a => (
            <label key={a.id} className="flex items-center gap-2.5 py-2 text-[13px] text-gray-700">
              <input type="checkbox" checked={selez.has(a.id)} onChange={() => toggleAsset(a.id)} className="accent-brand-600" />
              <span className="min-w-0 flex-1 truncate">{a.nome}{!a.ticker && <span className="text-amber-600"> · senza ticker</span>}</span>
              <span className="font-mono text-gray-500">{fmtEuro(a.valore)}</span>
            </label>
          ))}
        </div>
      </Drawer>
    </div>
  )
}

function ShortInfoBox() {
  return (
    <InfoBox title="Come funziona">
      <p><strong>Solo una simulazione</strong>: non tocca il portafoglio. Ti dice quanto capitale libero usare per uno short di breve periodo e cosa succede al patrimonio se va in stop o in target.</p>
      <p><strong>Quanto allocare</strong>: il suggerito è il più basso tra due limiti. <em>Rischio</em> = perdita max accettata ÷ stop. <em>Capitale</em> = quota massima del disponibile. Lo slider ti fa provare altri importi.</p>
      <p><strong>Effetto sui long</strong>: si stima col beta a 1 anno tra la posizione e il paniere long. Se lo short perde il 10% e il beta è circa −1, i long avrebbero guadagnato circa il 10%. È una stima storica, non una previsione.</p>
      <p><strong>Copertura</strong>: una singola azione ha spesso correlazione imperfetta; gli ETF inversi ricalcolano ogni giorno e su settimane possono scostarsi.</p>
      <p><strong>Non considera</strong>: gap oltre lo stop, costi di finanziamento, cambio. La nota fiscale è solo un promemoria.</p>
    </InfoBox>
  )
}
