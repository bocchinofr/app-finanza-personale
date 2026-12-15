// components/valutazione/ValutazionePannelli.tsx
// Pannelli di sola lettura di "Analisi azioni": fonti, fascia KPI, Valutazione, Qualità, Valore intrinseco, Storico.
'use client'

import { useState, type ReactNode } from 'react'
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import KpiCard from '@/components/ui/KpiCard'
import InfoBox from '@/components/ui/InfoBox'
import Drawer from '@/components/ui/Drawer'
import SegmentedControl from '@/components/ui/SegmentedControl'
import {
  CAMPI, Campo, Esito, Indicatore, Intrinseco, Ipotesi, Misura, Periodo, PuntoStorico, Qualita, SCENARI, Segnale, Settore,
  fmtMisura, fmtN, fmtSegnato,
} from '@/lib/valutazione'

export interface Mercato { prezzo: number | null; valuta: string; aggiornato: string | null; fonte: string; manuale: boolean }
export interface Snapshot {
  data: string; prezzo: number | null; valuta: string | null
  vi_prudenziale: number | null; vi_centrale: number | null; vi_ottimistico: number | null
  margine_sicurezza: number | null; segnale: string | null
}

const dataIt = (s: string | null) => (s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—')

// ───────────── fonti: sempre visibili ─────────────

export function FonteStrip({ mercato, periodo, ip, onScheda }: { mercato: Mercato | null; periodo: Periodo | null; ip: Ipotesi; onScheda: () => void }) {
  const diverse = !!(mercato && periodo && mercato.valuta && periodo.valuta !== mercato.valuta)
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2 text-[12px]">
        <div className="rounded-lg bg-surface-50 border border-surface-100 px-3 py-2">
          <p className="text-gray-500">Prezzo</p>
          <p className="text-gray-800">
            {mercato?.prezzo != null
              ? <>{mercato.manuale ? 'Inserito a mano' : mercato.fonte} · <span className="font-mono">{mercato.valuta || '—'}</span> · {dataIt(mercato.aggiornato)}</>
              : <span className="text-amber-700">Non disponibile: inseriscilo a mano in Ipotesi</span>}
          </p>
        </div>
        <div className="rounded-lg bg-surface-50 border border-surface-100 px-3 py-2">
          <p className="text-gray-500">Dati di bilancio</p>
          <p className="text-gray-800">
            {periodo
              ? <>{periodo.fonte} · <span className="font-semibold">{periodo.etichetta}</span> (chiuso il {dataIt(periodo.fine)}) · <span className="font-mono">{periodo.valuta}</span> · agg. {dataIt(periodo.aggiornato)}</>
              : <button onClick={onScheda} className="text-amber-700 underline">Nessun dato: importa dalla SEC o compila la scheda</button>}
          </p>
        </div>
      </div>
      {diverse && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
          Il bilancio è in {periodo!.valuta} e il prezzo in {mercato!.valuta}. {ip.cambio === 1
            ? 'Imposta il cambio in Ipotesi (quanti ' + mercato!.valuta + ' per 1 ' + periodo!.valuta + '): finché è 1 non genero il segnale.'
            : `Uso un cambio di ${fmtN(ip.cambio, 4)} ${mercato!.valuta} per 1 ${periodo!.valuta} (inserito da te).`}
        </div>
      )}
    </div>
  )
}

// ───────────── fascia KPI ─────────────

const TINTA_SEGNALE: Record<Segnale, string> = {
  sotto: 'bg-green-50 text-green-800 border-green-200',
  corretta: 'bg-accent2-50 text-accent2-700 border-accent2-100',
  sopra: 'bg-red-50 text-red-800 border-red-200',
  nd: 'bg-surface-50 text-gray-500 border-surface-200',
}

export function FasciaKpi({ misure, intr, esito, mercato }: { misure: Misura[]; intr: Intrinseco; esito: Esito; mercato: Mercato | null }) {
  const [perche, setPerche] = useState(false)
  const v = mercato?.valuta ?? ''
  const prezzo = misure.find(m => m.key === 'prezzo')
  const cap = misure.find(m => m.key === 'mktcap')
  const mosTone = esito.mos.cent == null ? 'neutral' : esito.mos.cent >= 0 ? 'positive' : 'negative'
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard label="Prezzo" color="#4a6fa1" value={fmtMisura(prezzo?.valore ?? null, 'px', v)} delta={null}
        badge={<span className="text-[11px] text-gray-400">{mercato?.manuale ? 'manuale' : 'ultima quotazione'}</span>}
        minis={[{ label: 'Market cap', value: fmtMisura(cap?.valore ?? null, 'mln', v) }]} />
      <KpiCard label="Valore intrinseco (centrale)" color="#3f6b4f" value={fmtMisura(intr.vi.cent, 'px', v)} delta={null}
        badge={<span className="text-[11px] text-gray-400">{intr.usati.cent.length} metodi</span>}
        minis={[
          { label: 'Prudenziale', value: fmtMisura(intr.vi.prud, 'px', v) },
          { label: 'Ottimistico', value: fmtMisura(intr.vi.ott, 'px', v) },
        ]} />
      <KpiCard label="Margine di sicurezza" color="#a9b092" tone={mosTone} value={esito.mos.cent == null ? 'N/D' : fmtSegnato(esito.mos.cent)} delta={null}
        badge={<span className="text-[11px] text-gray-400">(VI − prezzo) ÷ VI</span>}
        minis={[
          { label: 'Prudenziale', value: esito.mos.prud == null ? 'N/D' : fmtSegnato(esito.mos.prud), tone: esito.mos.prud == null ? 'neutral' : esito.mos.prud >= 0 ? 'positive' : 'negative' },
          { label: 'Ottimistico', value: esito.mos.ott == null ? 'N/D' : fmtSegnato(esito.mos.ott), tone: esito.mos.ott == null ? 'neutral' : esito.mos.ott >= 0 ? 'positive' : 'negative' },
        ]} />
      <div className={`rounded-lg border p-4 flex flex-col justify-between gap-2 ${TINTA_SEGNALE[esito.segnale]}`}>
        <div>
          <p className="text-sm font-medium opacity-80">Segnale di valutazione</p>
          <p className="num-display text-2xl font-semibold mt-1">{esito.titolo}</p>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] opacity-70">Stima, non consiglio</span>
          <button onClick={() => setPerche(true)} className="text-[12px] font-medium underline underline-offset-2">Perché?</button>
        </div>
        <Drawer open={perche} onClose={() => setPerche(false)} variant="center" title={esito.titolo} subtitle="Formula e motivazioni">
          <ul className="space-y-2 text-sm text-gray-700">
            {esito.motivazione.map((m, i) => <li key={i}>{m}</li>)}
          </ul>
        </Drawer>
      </div>
    </div>
  )
}

// ───────────── Valutazione ─────────────

export function TabValutazione({ misure, onScheda }: { misure: Misura[]; onScheda: () => void }) {
  return (
    <section className="card !p-0 overflow-hidden">
      <header className="flex items-center gap-2 px-4 py-3 border-b border-surface-100">
        <h2 className="num-display text-base font-semibold text-gray-900 flex-1">Quanto costa il titolo</h2>
        <InfoBox title="Come si legge">
          <p>Qui ci sono solo i <strong>multipli di prezzo</strong>: dicono quanto paghi, non se l&apos;azienda è buona (per quello c&apos;è la scheda Qualità).</p>
          <p>Ogni riga mostra la formula. <strong>N/D</strong> = dato mancante, mai stimato: lo inserisci tu nella scheda dati. Le righe grigie non hanno senso per il settore scelto.</p>
        </InfoBox>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] m-cards">
          <thead><tr><th className="table-th">Indicatore</th><th className="table-th text-right">Valore</th><th className="table-th">Formula</th></tr></thead>
          <tbody>
            {misure.map(m => (
              <tr key={m.key} className={m.nonApplicabile ? 'opacity-50' : ''}>
                <td className="table-td font-medium">{m.label}</td>
                <td className="table-td text-right font-mono tabular-nums" data-label="Valore">
                  {m.valore != null ? fmtMisura(m.valore, m.fmt) : m.nonApplicabile ? <span className="text-gray-400">n/a</span>
                    : <button onClick={onScheda} className="text-amber-700 hover:underline">N/D · inserisci</button>}
                </td>
                <td className="table-td text-[12px] text-gray-500" data-label="Formula">{m.valore == null && m.motivo ? m.motivo : m.formula}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

// ───────────── Qualità ─────────────

const PUNTO: Record<Indicatore['stato'], string> = { ok: 'bg-green-600', warn: 'bg-amber-500', ko: 'bg-red-600', nd: 'bg-gray-300', info: 'bg-surface-300' }
const ETICHETTA: Record<Indicatore['stato'], string> = { ok: 'Buono', warn: 'Da osservare', ko: 'Debole', nd: 'N/D', info: 'Informativo' }

function RigaIndicatore({ i }: { i: Indicatore }) {
  const soglia = i.verde != null && i.ambra != null && i.dir
    ? `verde ${i.dir} ${fmtN(i.verde, i.verde % 1 ? 1 : 0)} · ambra ${i.dir} ${fmtN(i.ambra, i.ambra % 1 ? 1 : 0)}` : null
  return (
    <li className="flex items-start gap-3 py-2 border-b border-surface-100 last:border-b-0">
      <span className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${PUNTO[i.stato]}`} title={ETICHETTA[i.stato]} />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-gray-800">{i.label}</p>
        <p className="text-[11px] text-gray-400 leading-snug">{i.valore == null && i.motivo ? i.motivo : i.formula}{soglia ? ` · ${soglia}` : ''}</p>
      </div>
      <p className="font-mono tabular-nums text-sm font-semibold text-gray-900 whitespace-nowrap">{i.valore == null ? 'N/D' : fmtMisura(i.valore, i.fmt)}</p>
    </li>
  )
}

export function TabQualita({ q, settore, onScheda }: { q: Qualita; settore: Settore; onScheda: () => void }) {
  const tutti = [...q.redditivita, ...q.crescita, ...q.solidita, ...q.cassa]
  const n = (s: Indicatore['stato']) => tutti.filter(i => i.stato === s).length
  const valutati = n('ok') + n('warn') + n('ko')
  const sezioni: [string, Indicatore[]][] = [['Redditività', q.redditivita], ['Crescita', q.crescita], ['Solidità finanziaria', q.solidita], ['Cassa', q.cassa]]
  const etichetta = (k: Campo) => CAMPI.find(c => c.key === k)?.label ?? k
  return (
    <div className="space-y-3">
      <section className="card flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex-1 min-w-[220px]">
          <p className="num-display text-base font-semibold text-gray-900">Salute sommaria</p>
          <p className="text-[12px] text-gray-500">
            {valutati === 0 ? 'Dati insufficienti per un giudizio.' : `${n('ok')} indicatori buoni, ${n('warn')} da osservare, ${n('ko')} deboli su ${valutati} valutabili. Soglie modificabili in Ipotesi.`}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[12px] text-gray-600">
          <span className="flex items-center gap-1"><i className={`h-2.5 w-2.5 rounded-full ${PUNTO.ok}`} />{n('ok')}</span>
          <span className="flex items-center gap-1"><i className={`h-2.5 w-2.5 rounded-full ${PUNTO.warn}`} />{n('warn')}</span>
          <span className="flex items-center gap-1"><i className={`h-2.5 w-2.5 rounded-full ${PUNTO.ko}`} />{n('ko')}</span>
          <span className="flex items-center gap-1"><i className={`h-2.5 w-2.5 rounded-full ${PUNTO.nd}`} />{n('nd')}</span>
        </div>
        <InfoBox title="Come si legge">
          <p>Qui si misura <strong>quanto è buona l&apos;azienda</strong>, indipendentemente dal prezzo. Un&apos;azienda eccellente può essere cara e viceversa.</p>
          <p>Il semaforo applica soglie semplici e visibili sotto ogni indicatore (le modifichi in Ipotesi). Non è un voto: è un controllo rapido da leggere insieme ai numeri.</p>
          <p>Gli indicatori cambiano col settore ({settore}): per le banche non ha senso il debito/EBITDA, per i REIT l&apos;utile contabile.</p>
        </InfoBox>
      </section>
      {q.mancanti.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 flex flex-wrap items-center gap-x-2">
          <span>Dati chiave mancanti: {q.mancanti.map(etichetta).join(', ')}.</span>
          <button onClick={onScheda} className="underline font-medium">Inseriscili nella scheda</button>
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {sezioni.filter(([, l]) => l.length > 0).map(([titolo, lista]) => (
          <section key={titolo} className="card">
            <h3 className="num-display text-sm font-semibold text-gray-900 mb-1">{titolo}</h3>
            <ul>{lista.map(i => <RigaIndicatore key={i.key} i={i} />)}</ul>
          </section>
        ))}
      </div>
    </div>
  )
}

// ───────────── Valore intrinseco ─────────────

function Scala({ prud, cent, ott, prezzo }: { prud: number | null; cent: number | null; ott: number | null; prezzo: number | null }) {
  const v = [prud, cent, ott, prezzo].filter((x): x is number => x != null)
  if (v.length < 2) return null
  const min = Math.min(...v) * 0.85, max = Math.max(...v) * 1.08
  const pos = (x: number) => `${((x - min) / (max - min)) * 100}%`
  return (
    <div className="px-4 pt-6 pb-8">
      <div className="relative h-2 rounded-full bg-surface-100">
        {prud != null && ott != null && (
          <div className="absolute h-2 rounded-full bg-brand-200" style={{ left: pos(prud), width: `calc(${pos(ott)} - ${pos(prud)})` }} />
        )}
        {cent != null && (
          <div className="absolute -top-1.5" style={{ left: pos(cent) }}>
            <div className="h-5 w-1 -translate-x-1/2 rounded bg-brand-600" />
            <p className="absolute top-6 -translate-x-1/2 whitespace-nowrap text-[10px] font-mono text-brand-700">VI {fmtN(cent, 1)}</p>
          </div>
        )}
        {prezzo != null && (
          <div className="absolute -top-3" style={{ left: pos(prezzo) }}>
            <p className="absolute -top-4 -translate-x-1/2 whitespace-nowrap text-[10px] font-mono text-gray-800">Prezzo {fmtN(prezzo, 1)}</p>
            <div className="h-8 w-0.5 -translate-x-1/2 bg-gray-800" />
          </div>
        )}
      </div>
    </div>
  )
}

export function TabIntrinseco({ intr, esito, ip, mercato, onIpotesi }: { intr: Intrinseco; esito: Esito; ip: Ipotesi; mercato: Mercato | null; onIpotesi: () => void }) {
  const v = mercato?.valuta ?? ''
  const prezzo = mercato?.prezzo ?? null
  return (
    <section className="card !p-0 overflow-hidden">
      <header className="flex items-center gap-2 px-4 py-3 border-b border-surface-100">
        <h2 className="num-display text-base font-semibold text-gray-900 flex-1">Valore intrinseco per metodo e scenario</h2>
        <button onClick={onIpotesi} className="btn-secondary !py-1.5 !text-[12px]">Modifica ipotesi</button>
        <InfoBox title="Come si legge">
          <p>Ogni metodo stima il valore per azione con tre set di ipotesi: <strong>prudenziale</strong>, <strong>centrale</strong>, <strong>ottimistico</strong>. Il valore intrinseco finale è la media dei metodi disponibili (per le industriali: DCF pesato {ip.pesoDcf}% contro la media dei multipli).</p>
          <p>Il <strong>margine di sicurezza</strong> è (valore intrinseco − prezzo) ÷ valore intrinseco: positivo = il prezzo è sotto il valore stimato.</p>
          <p>Tutto dipende dalle ipotesi che puoi cambiare: sono assunzioni, non dati. Le formule sono sotto ogni metodo.</p>
        </InfoBox>
      </header>
      <Scala prud={intr.vi.prud} cent={intr.vi.cent} ott={intr.vi.ott} prezzo={prezzo} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead>
            <tr><th className="table-th">Metodo</th>{SCENARI.map(s => <th key={s.id} className="table-th text-right">{s.label}</th>)}</tr>
          </thead>
          <tbody>
            {intr.metodi.map(m => (
              <tr key={m.id}>
                <td className="table-td">
                  <p className="font-medium text-gray-800">{m.label}</p>
                  <p className="text-[11px] text-gray-400 leading-snug">{m.valori.cent == null && m.motivo ? `N/D: ${m.motivo}` : m.formula}</p>
                </td>
                {SCENARI.map(s => <td key={s.id} className="table-td text-right font-mono tabular-nums">{m.valori[s.id] == null ? <span className="text-gray-300">N/D</span> : fmtN(m.valori[s.id]!, 2)}</td>)}
              </tr>
            ))}
            <tr className="bg-surface-50">
              <td className="table-td font-semibold text-gray-900">Valore intrinseco {v && `(${v})`}</td>
              {SCENARI.map(s => <td key={s.id} className="table-td text-right font-mono tabular-nums font-semibold">{intr.vi[s.id] == null ? 'N/D' : fmtN(intr.vi[s.id]!, 2)}</td>)}
            </tr>
            <tr>
              <td className="table-td text-gray-600">Prezzo di mercato</td>
              {SCENARI.map(s => <td key={s.id} className="table-td text-right font-mono tabular-nums text-gray-600">{prezzo == null ? 'N/D' : fmtN(prezzo, 2)}</td>)}
            </tr>
            <tr>
              <td className="table-td font-semibold">Margine di sicurezza</td>
              {SCENARI.map(s => {
                const m = esito.mos[s.id]
                return <td key={s.id} className={`table-td text-right font-mono tabular-nums font-semibold ${m == null ? 'text-gray-300' : m >= 0 ? 'text-green-700' : 'text-red-700'}`}>{m == null ? 'N/D' : fmtSegnato(m)}</td>
              })}
            </tr>
          </tbody>
        </table>
      </div>
      {intr.note.length > 0 && <ul className="px-4 py-3 text-[12px] text-gray-500 space-y-1 border-t border-surface-100">{intr.note.map((n, i) => <li key={i}>{n}</li>)}</ul>}
    </section>
  )
}

// ───────────── Storico ─────────────

type KpiStorico = 'ricavi' | 'mop' | 'roe' | 'fcf' | 'eps' | 'dnEbitda'
const KPI_STORICO: { value: KpiStorico; label: string; fmt: 'mln' | 'pct' | 'px' | 'x' }[] = [
  { value: 'ricavi', label: 'Ricavi', fmt: 'mln' }, { value: 'mop', label: 'Margine op.', fmt: 'pct' }, { value: 'roe', label: 'ROE', fmt: 'pct' },
  { value: 'fcf', label: 'FCF', fmt: 'mln' }, { value: 'eps', label: 'EPS', fmt: 'px' }, { value: 'dnEbitda', label: 'Debito/EBITDA', fmt: 'x' },
]
const TICK = { fontSize: 11, fill: '#6b7280' }

export function TabStorico({ serie, snapshots, valuta, onSalva, salvando }: {
  serie: PuntoStorico[]; snapshots: Snapshot[]; valuta: string; onSalva: () => void; salvando: boolean
}) {
  const [kpi, setKpi] = useState<KpiStorico>('ricavi')
  const def = KPI_STORICO.find(k => k.value === kpi)!
  const dati = serie.map(p => ({ anno: p.anno, v: p[kpi] }))
  const dSnap = snapshots.map(s => ({ data: dataIt(s.data), prezzo: s.prezzo, vi: s.vi_centrale, prud: s.vi_prudenziale, ott: s.vi_ottimistico }))
  const grafico = (children: ReactNode) => <div className="h-56 px-2 pb-2"><ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer></div>
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="card !p-0 overflow-hidden">
        <header className="flex items-center gap-2 px-4 py-3 border-b border-surface-100">
          <h2 className="num-display text-base font-semibold text-gray-900 flex-1">KPI per anno</h2>
          <InfoBox title="Come si legge">
            <p>Andamento dei principali indicatori sui bilanci annuali salvati. Servono almeno due anni per vedere una tendenza.</p>
          </InfoBox>
        </header>
        <div className="px-4 py-2 overflow-x-auto"><SegmentedControl options={KPI_STORICO.map(k => ({ value: k.value, label: k.label }))} value={kpi} onChange={setKpi} ariaLabel="KPI" /></div>
        {dati.length < 2 ? <p className="px-4 py-8 text-sm text-gray-400">Servono almeno due bilanci annuali.</p> : grafico(
          <BarChart data={dati} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#ececE1" vertical={false} />
            <XAxis dataKey="anno" tick={TICK} tickLine={false} axisLine={false} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={48} />
            <Tooltip formatter={(x: unknown) => [typeof x === 'number' ? fmtMisura(x, def.fmt) : 'N/D', def.label]} />
            <Bar dataKey="v" fill="#5c8752" radius={[4, 4, 0, 0]} />
          </BarChart>
        )}
      </section>
      <section className="card !p-0 overflow-hidden">
        <header className="flex items-center gap-2 px-4 py-3 border-b border-surface-100">
          <h2 className="num-display text-base font-semibold text-gray-900 flex-1">Valore intrinseco nel tempo</h2>
          <button onClick={onSalva} disabled={salvando} className="btn-primary !py-1.5 !text-[12px]">{salvando ? 'Salvo…' : 'Salva istantanea'}</button>
          <InfoBox title="Come si legge">
            <p>Ogni istantanea fotografa prezzo, valore intrinseco (con le ipotesi di quel giorno) e margine di sicurezza. Ne salvi una quando aggiorni i dati: così vedi come cambia la stima nel tempo.</p>
          </InfoBox>
        </header>
        {dSnap.length < 2 ? <p className="px-4 py-8 text-sm text-gray-400">{dSnap.length === 0 ? 'Nessuna istantanea salvata.' : 'Una sola istantanea: ne serve un\'altra per vedere l\'andamento.'}</p> : grafico(
          <LineChart data={dSnap} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#ececE1" vertical={false} />
            <XAxis dataKey="data" tick={TICK} tickLine={false} axisLine={false} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={48} domain={['auto', 'auto']} />
            <Tooltip formatter={(x: unknown) => (typeof x === 'number' ? `${fmtN(x, 2)} ${valuta}` : 'N/D')} />
            <Line type="monotone" dataKey="prezzo" name="Prezzo" stroke="#4a6fa1" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="vi" name="VI centrale" stroke="#3f6b4f" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="prud" name="VI prudenziale" stroke="#a9b092" strokeDasharray="4 3" dot={false} />
            <Line type="monotone" dataKey="ott" name="VI ottimistico" stroke="#a9b092" strokeDasharray="4 3" dot={false} />
          </LineChart>
        )}
        {snapshots.length > 0 && (
          <div className="overflow-x-auto border-t border-surface-100">
            <table className="w-full min-w-[420px]">
              <thead><tr><th className="table-th">Data</th><th className="table-th text-right">Prezzo</th><th className="table-th text-right">VI centrale</th><th className="table-th text-right">Margine</th><th className="table-th">Segnale</th></tr></thead>
              <tbody>
                {[...snapshots].reverse().slice(0, 8).map(s => (
                  <tr key={s.data}>
                    <td className="table-td">{dataIt(s.data)}</td>
                    <td className="table-td text-right font-mono tabular-nums">{s.prezzo == null ? 'N/D' : fmtN(s.prezzo, 2)}</td>
                    <td className="table-td text-right font-mono tabular-nums">{s.vi_centrale == null ? 'N/D' : fmtN(s.vi_centrale, 2)}</td>
                    <td className="table-td text-right font-mono tabular-nums">{s.margine_sicurezza == null ? 'N/D' : fmtSegnato(s.margine_sicurezza)}</td>
                    <td className="table-td text-[12px]">{s.segnale ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
