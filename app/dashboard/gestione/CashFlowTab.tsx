// app/dashboard/gestione/CashFlowTab.tsx
// Tab "Cash flow": riepilogo, confronto con anno precedente, grafici.
'use client'
import { useState } from 'react'
import KpiCard from '@/components/ui/KpiCard'
import SegmentedControl from '@/components/ui/SegmentedControl'
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts'
import type { Gestione } from './useGestione'
import CashFlowMobile from './CashFlowMobile'
import { PeriodoCashFlow, type TipoCashFlow } from '@/components/DettaglioInvestimenti'
import { MESI_LABEL, fmtK, BAR_COLORS, HEAT_COLORS, interpolateColor } from './useGestione'
import ChartLegend, { useIsMobile } from '@/components/ui/ChartLegend'

function fmtShort(n: number) {
  if (Math.abs(n) >= 1000) return `€${(n/1000).toFixed(1)}k`
  return `€${Math.round(n)}`
}

// Gradazioni per le torte di distribuzione (verde = entrate, rosso/terracotta = uscite)
const GREEN_SHADES = ['#3f6b4f','#5b8a68','#7aa682','#93bb95','#afe0b4','#cdeed0']

const RED_SHADES   = ['#8a4a3a','#af4b3a','#c17b64','#d5a39a','#e0b7ae','#ecd2cc']

// Scostamento minimo del picco di riga/colonna rispetto alla media, sotto il quale
// consideriamo i valori "comparabili" e non li coloriamo (es. 121 vs 110 → nessun colore).
// Aumenta per colorare solo scostamenti più marcati, diminuisci per colorare anche variazioni lievi.
const PEAK_DEVIATION_THRESHOLD = 0.35

function HeatCell({ value, values, palette, format, total = false }: {
  value: number; values: number[]; palette: 'green' | 'red' | 'blue'; format: (n: number) => string; total?: boolean
}) {
  // Colonna "Totale": bordo di separazione dai mesi + valore in grassetto, niente heat coloring
  const tdClass = total ? 'text-center p-0.5 border-l border-surface-200' : 'text-center p-0.5'
  const weightClass = total ? 'font-bold' : 'font-medium'

  // Ignora valori <= 1
  if (value <= 1) {
    return (
      <td className={tdClass}>
        <div className={`bg-surface-50 text-gray-400 py-1 rounded-lg text-xs ${total ? 'font-bold' : ''}`}>–</div>
      </td>
    );
  }

  const nonZero = values.filter(v => v > 1)
  const mean = nonZero.length > 0 ? nonZero.reduce((a, b) => a + b, 0) / nonZero.length : 0
  const max = nonZero.length > 0 ? Math.max(...nonZero) : 0
  const peakDeviation = mean > 0 ? (max - mean) / mean : 0
  const isFlat = peakDeviation < PEAK_DEVIATION_THRESHOLD

  // Riga/colonna "piatta" (nessun valore fuori scala) o valore nella norma → nessuna colorazione
  if (isFlat || value <= mean) {
    return (
      <td className={tdClass}>
        <div className={`${total ? 'bg-surface-100' : 'bg-surface-50'} text-gray-700 py-1 rounded-lg text-xs ${weightClass}`}>{format(value)}</div>
      </td>
    );
  }

  // Intensità proporzionale a quanto il valore supera la media, verso il picco della riga/colonna
  const t = Math.min((value - mean) / (max - mean), 1);
  const bg = interpolateColor(HEAT_COLORS[palette].light, HEAT_COLORS[palette].dark, t);
  const textColor = t > 0.5 ? HEAT_COLORS[palette].textDark : HEAT_COLORS[palette].textLight;

  return (
    <td className={tdClass}>
      <div
        className={`py-1 rounded-lg text-xs font-mono tabular-nums transition-transform duration-150 hover:scale-105 hover:shadow-md ${weightClass}`}
        style={{ backgroundColor: bg, color: textColor, fontWeight: total ? 700 : 500 + Math.round(t * 300) }}
      >
        {format(value)}
      </div>
    </td>
  );
}

// Cella "Media" riutilizzata sia nel riepilogo aggregato che nel dettaglio per categoria.
// Stesso box arrotondato grigio chiaro delle celle "piatte" della heatmap, valore non in grassetto.
function MediaCell({ value, className = '' }: { value: number | undefined; className?: string }) {
  return (
    <td className={`text-center p-0.5 ${className}`}>
      {/* Colore testo di queste celle "secondarie": cambia qui text-gray-500 */}
      <div className={`py-0.5 text-[11px] font-mono tabular-nums ${value == null ? 'text-gray-300' : 'text-gray-400'}`}>
        {value == null ? '–' : fmtK(value)}
      </div>
    </td>
  )
}

// Cella percentuale in stile "secondario" (stesse dimensioni/colore di MediaCell), usata per
// le medie delle righe "% Risparmio del mese" / "% Risparmio investito" (anno corrente e precedente).
function PctCell({ value, className = '' }: { value: number | null | undefined; className?: string }) {
  return (
    <td className={`text-center p-0.5 ${className}`}>
      <div className={`py-0.5 text-[11px] font-mono tabular-nums ${value == null ? 'text-gray-300' : 'text-gray-400'}`}>
        {value == null ? '–' : `${value.toFixed(0)}%`}
      </div>
    </td>
  )
}

// Variazione % del valore attuale rispetto allo stesso valore dell'anno precedente.
// Neutra come le altre celle di sintesi: solo una freccia a indicare la direzione.
function VarCell({ attuale, precedente, className = '', anno }: { attuale: number; precedente: number | undefined; className?: string; anno?: number }) {
  const pct = precedente ? ((attuale - precedente) / Math.abs(precedente)) * 100 : null
  return (
    <td className={`text-center p-0.5 ${className}`} title={precedente != null && anno ? `${anno - 1}: ${fmtK(precedente)}` : undefined}>
      {/* Colore testo di queste celle "secondarie": cambia qui text-gray-500 */}
      <div className={`py-0.5 text-[11px] font-mono tabular-nums ${pct == null ? 'text-gray-300' : 'text-gray-400'}`}>
        {pct == null ? '–' : `${pct >= 0 ? '↑' : '↓'} ${Math.abs(pct).toFixed(0)}%`}
      </div>
    </td>
  )
}

// Tooltip per "Spese per categoria": mostra solo le voci realmente presenti nel mese
// (le prime 10 categorie di quel mese + Altro), non l'intero elenco di dataKey del grafico.
type SpeseTooltipPayload = { dataKey: string; value: number; color: string }

function SpeseCategoriaTooltip({ active, payload, label }: {
  active?: boolean; payload?: SpeseTooltipPayload[]; label?: string
}) {
  if (!active || !payload) return null
  const items = payload.filter(p => p.value > 0).sort((a, b) => b.value - a.value)
  if (items.length === 0) return null
  return (
    <div className="bg-white border border-surface-200 rounded-lg shadow-lg px-3 py-2 text-xs space-y-1">
      <p className="font-semibold text-gray-700 mb-1">{label}</p>
      {items.map(p => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: p.color }} />
            <span className="text-gray-600 truncate">{p.dataKey}</span>
          </span>
          <span className="font-mono font-semibold text-gray-800 shrink-0">{fmtK(p.value)}</span>
        </div>
      ))}
    </div>
  )
}

// ===== Cash flow: tabelle e grafici =====
const CF_TH = 'py-2 px-1.5 text-center text-[10px] font-semibold uppercase tracking-wide text-gray-400 bg-surface-50 border-b border-surface-200 leading-tight'

const CF_TONE = {
  green: { dot: '#3f6b4f', text: 'text-green-800' },
  red:   { dot: '#c0504d', text: 'text-red-800' },
  blue:  { dot: '#4a6fa1', text: 'text-blue-800' },
}

type PrecAgg = { media: number; totale: number } | undefined

/** Variazione in punti percentuali (righe % del riepilogo); il valore dell'anno prima è nel tooltip. */

function PtCell({ attuale, precedente, anno, className = '' }: { attuale: number | null; precedente: number | null; anno: number; className?: string }) {
  const d = attuale != null && precedente != null ? attuale - precedente : null
  return (
    <td className={`text-center p-0.5 ${className}`} title={precedente != null ? `${anno - 1}: ${precedente.toFixed(0)}%` : undefined}>
      <div className={`py-0.5 text-[11px] font-mono tabular-nums ${d == null ? 'text-gray-300' : 'text-gray-400'}`}>
        {d == null ? '–' : `${d >= 0 ? '↑' : '↓'} ${Math.abs(d).toFixed(0)} pt`}
      </div>
    </td>
  )
}

/** Intestazione condivisa da riepilogo e dettaglio. */

function CfHead({ prima, mesi }: { prima: string; mesi: string[] }) {
  return (
    <thead>
      <tr>
        <th className={`${CF_TH} sticky left-0 z-10 text-left px-3 min-w-[11rem]`}>{prima}</th>
        {mesi.map(m => <th key={m} className={`${CF_TH} min-w-[62px]`}>{MESI_LABEL[m]}</th>)}
        <th className={`${CF_TH} min-w-[84px] text-right px-3 !bg-surface-100 text-gray-600 border-l border-surface-200`}>Totale</th>
        <th className={`${CF_TH} min-w-[56px]`}>Media</th>
        <th className={`${CF_TH} min-w-[56px] border-l border-surface-200`}><span className="block">Var.</span><span className="block">media</span></th>
        <th className={`${CF_TH} min-w-[56px]`}><span className="block">Var.</span><span className="block">totale</span></th>
      </tr>
    </thead>
  )
}

/** Riga di totale (entrate / uscite / investimenti / risparmio) del riepilogo mensile. */

function CfTotRow({ label, tone, prec, valori, totale, media, anno, onCella }: {
  label: string; tone: 'green' | 'red' | 'blue' | 'risp'; prec: PrecAgg
  valori: number[]; totale: number; media: number; anno: number
  /** indice del mese, null = totale anno */
  onCella?: (i: number | null) => void
}) {
  const t = tone === 'risp' ? (totale >= 0 ? CF_TONE.green : CF_TONE.red) : CF_TONE[tone]
  return (
    <tr className="border-b border-surface-100 hover:bg-surface-50 transition-colors group">
      <td className="sticky left-0 z-10 bg-white group-hover:bg-surface-50 transition-colors px-3 py-2 whitespace-nowrap">
        <span className={`inline-flex items-center gap-2 text-xs font-semibold ${t.text}`}>
          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: t.dot }} />{label}
        </span>
      </td>
      {valori.map((v, i) => (
        <td key={i} className={`px-1.5 py-2 text-center font-mono tabular-nums text-xs ${
          tone === 'risp' ? (v >= 0 ? 'text-green-800 font-semibold' : 'text-red-700 font-semibold') : `${t.text} font-medium`}`}>
          {onCella ? <button type="button" onClick={() => onCella(i)} title="Vedi conti e movimenti" className="underline decoration-dotted underline-offset-4">{fmtK(v)}</button> : fmtK(v)}
        </td>
      ))}
      <td className={`px-3 py-2 text-right font-mono tabular-nums text-xs font-bold border-l border-surface-200 ${
        tone === 'risp' ? (totale >= 0 ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700') : `bg-surface-50 ${t.text}`}`}>
        {onCella ? <button type="button" onClick={() => onCella(null)} title="Vedi conti e movimenti" className="underline decoration-dotted underline-offset-4">{fmtK(totale)}</button> : fmtK(totale)}
      </td>
      <MediaCell value={media} />
      <VarCell attuale={media} precedente={prec?.media} anno={anno} className="border-l border-surface-200" />
      <VarCell attuale={totale} precedente={prec?.totale} anno={anno} />
    </tr>
  )
}

/** Riga percentuale (tasso di risparmio, quota investita). */

function CfPctRow({ label, precMedia, precTot, valori, totale, media, colora, anno }: {
  label: string; precMedia: number | null; precTot: number | null; valori: (number | null)[]
  totale: number | null; media: number | null; colora: boolean; anno: number
}) {
  return (
    <tr className="border-b border-surface-100 last:border-b-0">
      <td className="sticky left-0 z-10 bg-white px-3 py-2 text-xs text-gray-500 whitespace-nowrap">{label}</td>
      {valori.map((v, i) => (
        <td key={i} className={`px-1.5 py-2 text-center font-mono tabular-nums text-xs ${
          v == null ? 'text-gray-300' : colora ? (v >= 0 ? 'text-green-700' : 'text-red-700') : 'text-gray-600'}`}>
          {v == null ? '–' : `${v.toFixed(0)}%`}
        </td>
      ))}
      <td className={`px-3 py-2 text-right font-mono tabular-nums text-xs font-bold bg-surface-50 border-l border-surface-200 ${
        totale == null ? 'text-gray-300' : colora ? (totale >= 0 ? 'text-green-700' : 'text-red-700') : 'text-gray-700'}`}>
        {totale == null ? '–' : `${totale.toFixed(0)}%`}
      </td>
      <PctCell value={media} />
      <PtCell attuale={media} precedente={precMedia} anno={anno} className="border-l border-surface-200" />
      <PtCell attuale={totale} precedente={precTot} anno={anno} />
    </tr>
  )
}

/** Intestazione di sezione nella tabella per categoria (resta visibile durante lo scroll orizzontale). */

function CfSezione({ label, color, colSpan }: { label: string; color: string; colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="pt-4 pb-1.5 px-3 border-b border-surface-200 bg-white">
        <div className="sticky left-3 w-max inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />{label}
        </div>
      </td>
    </tr>
  )
}

/** Riga di categoria con heatmap sui mesi. */

function CfCatRow({ cat, vals, mesi, total, totaliColonna, nMesi, prec, palette, anno }: {
  cat: string; vals: Record<string, number>; mesi: string[]; total: number; totaliColonna: number[]
  nMesi: number; prec: PrecAgg; palette: 'green' | 'red' | 'blue'; anno: number
}) {
  const rowValues = mesi.map(m => vals[m] ?? 0)
  const media = total / nMesi
  return (
    <tr className="group border-b border-surface-100 hover:bg-surface-50 transition-colors">
      <td className="sticky left-0 z-10 bg-white group-hover:bg-surface-50 transition-colors py-1 px-3 text-xs text-gray-600 whitespace-nowrap">{cat}</td>
      {mesi.map(m => <HeatCell key={m} value={vals[m] ?? 0} values={rowValues} palette={palette} format={fmtK} />)}
      <HeatCell value={total} values={totaliColonna} palette={palette} format={fmtK} total />
      <MediaCell value={media} />
      <VarCell attuale={media} precedente={prec?.media} anno={anno} className="border-l border-surface-200" />
      <VarCell attuale={total} precedente={prec?.totale} anno={anno} />
    </tr>
  )
}

/** Intestazione della tabella di confronto con l'anno precedente. */

function CfConfrontoHead({ prima, anno }: { prima: string; anno: number }) {
  return (
    <thead>
      <tr>
        <th className={`${CF_TH} text-left px-3 min-w-[11rem]`}>{prima}</th>
        <th className={`${CF_TH} border-l border-surface-200`}><span className="block">Totale</span><span className="block">{anno - 1}</span></th>
        <th className={CF_TH}><span className="block">Totale</span><span className="block">{anno}</span></th>
        <th className={CF_TH}><span className="block">Var.</span><span className="block">€</span></th>
        <th className={CF_TH}><span className="block">Var.</span><span className="block">%</span></th>
        <th className={`${CF_TH} border-l border-surface-200`}><span className="block">Media</span><span className="block">{anno - 1}</span></th>
        <th className={CF_TH}><span className="block">Media</span><span className="block">{anno}</span></th>
        <th className={CF_TH}><span className="block">Var.</span><span className="block">€</span></th>
        <th className={CF_TH}><span className="block">Var.</span><span className="block">%</span></th>
      </tr>
    </thead>
  )
}

/** Coppia di celle "variazione € / variazione %"; goodUp = se l'aumento è un fatto positivo (false per le uscite). */

function VarPair({ att, prec, goodUp }: { att: number; prec: number | undefined; goodUp: boolean }) {
  const ok = prec != null && prec !== 0
  const d = ok ? att - (prec as number) : null
  const p = ok ? ((d as number) / Math.abs(prec as number)) * 100 : null
  const good = d == null || Math.abs(d) < 0.5 ? null : (d > 0) === goodUp
  const cls = good == null ? 'text-gray-400' : good ? 'text-green-700' : 'text-red-600'
  return (
    <>
      <td className={`px-2 py-2 text-right font-mono tabular-nums text-xs ${cls}`}>{d == null ? '–' : `${d >= 0 ? '+' : '−'}${fmtK(Math.abs(d))}`}</td>
      <td className={`px-2 py-2 text-right font-mono tabular-nums text-xs font-semibold ${cls}`}>{p == null ? '–' : `${p >= 0 ? '↑' : '↓'} ${Math.abs(p).toFixed(0)}%`}</td>
    </>
  )
}

/** Riga di confronto: totale e media dell'anno precedente e in corso, con variazioni. */

function CfConfrontoRow({ label, dot, textClass = 'text-gray-700', prec, totale, media, goodUp = true, strong = false }: {
  label: string; dot?: string; textClass?: string; prec: PrecAgg; totale: number; media: number; goodUp?: boolean; strong?: boolean
}) {
  return (
    <tr className="group border-b border-surface-100 hover:bg-surface-50 transition-colors">
      <td className="px-3 py-2 whitespace-nowrap">
        <span className={`inline-flex items-center gap-2 text-xs ${strong ? 'font-semibold' : 'font-medium'} ${textClass}`}>
          {dot && <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: dot }} />}{label}
        </span>
      </td>
      <MediaCell value={prec?.totale} className="border-l border-surface-200" />
      <td className={`px-2 py-2 text-right font-mono tabular-nums text-xs font-bold ${textClass}`}>{fmtK(totale)}</td>
      <VarPair att={totale} prec={prec?.totale} goodUp={goodUp} />
      <MediaCell value={prec?.media} className="border-l border-surface-200" />
      <td className={`px-2 py-2 text-right font-mono tabular-nums text-xs font-bold ${textClass}`}>{fmtK(media)}</td>
      <VarPair att={media} prec={prec?.media} goodUp={goodUp} />
    </tr>
  )
}

/** Riga percentuale di confronto (tasso di risparmio, quota investita): variazione in punti percentuali. */

function CfConfrontoPctRow({ label, precTot, tot, precMedia, media }: {
  label: string; precTot: number | null; tot: number | null; precMedia: number | null; media: number | null
}) {
  const pt = (a: number | null, b: number | null) => {
    if (a == null || b == null) return <td colSpan={2} className="px-2 py-2 text-right font-mono text-xs text-gray-300">–</td>
    const d = a - b
    return <td colSpan={2} className={`px-2 py-2 text-right font-mono tabular-nums text-xs font-semibold ${Math.abs(d) < 0.5 ? 'text-gray-400' : d > 0 ? 'text-green-700' : 'text-red-600'}`}>{d >= 0 ? '↑' : '↓'} {Math.abs(d).toFixed(0)} pt</td>
  }
  const v = (x: number | null, bold = false) => <td className={`px-2 py-2 text-right font-mono tabular-nums text-xs ${bold ? 'font-bold text-gray-700' : 'text-gray-400'}`}>{x == null ? '–' : `${x.toFixed(0)}%`}</td>
  return (
    <tr className="border-b border-surface-100 last:border-b-0">
      <td className="px-3 py-2 text-xs text-gray-500 whitespace-nowrap">{label}</td>
      <td className="px-2 py-2 text-right font-mono tabular-nums text-xs text-gray-400 border-l border-surface-200">{precTot == null ? '–' : `${precTot.toFixed(0)}%`}</td>
      {v(tot, true)}
      {pt(tot, precTot)}
      <td className="px-2 py-2 text-right font-mono tabular-nums text-xs text-gray-400 border-l border-surface-200">{precMedia == null ? '–' : `${precMedia.toFixed(0)}%`}</td>
      {v(media, true)}
      {pt(media, precMedia)}
    </tr>
  )
}

/** Donut di distribuzione con totale al centro e legenda. */

function DonutDistribuzione({ titolo, sottotitolo, data, shades, totale }: {
  titolo: string; sottotitolo: string; data: { name: string; value: number }[]; shades: string[]; totale: number
}) {
  return (
    <div className="flex flex-col">
      <p className="num-display text-sm font-semibold text-gray-900">{titolo}</p>
      <p className="text-xs text-gray-400 mt-0.5 mb-3">{sottotitolo}</p>
      <div className="flex flex-wrap items-center justify-center gap-5">
        <div className="relative shrink-0" style={{ width: 220, height: 220 }}>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">Totale</p>
            <p className="num-display text-base font-bold text-gray-900">{fmtK(totale)}</p>
          </div>
          <ResponsiveContainer width={220} height={220}>
            <PieChart>
              <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={108} innerRadius={70}>
                {data.map((_, i) => <Cell key={i} fill={shades[i % shades.length]} />)}
              </Pie>
              <Tooltip formatter={(v: number) => fmtK(v)} wrapperStyle={{ zIndex: 50 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="min-w-[160px] flex-1 max-w-[240px] space-y-1.5">
          {data.map((d, i) => (
            <div key={d.name} className="flex justify-between items-center gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: shades[i % shades.length] }} />
                <span className="text-gray-600 truncate">{d.name}</span>
              </div>
              <span className="font-semibold text-gray-800 shrink-0 tabular-nums">{totale > 0 ? `${((d.value / totale) * 100).toFixed(0)}%` : '–'}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function CashFlowTab({ g }: { g: Gestione }) {
  const mobile = useIsMobile()
  const [dettaglioInv, setDettaglioInv] = useState<{ tipo: TipoCashFlow; mese: string | null } | null>(null)
  const { showHeatmap, setShowHeatmap, cfConfronto, setCfConfronto, cfGrafico, setCfGrafico, anno, storicoAnnoPrec, mesiPresenti, cfEntrate, cfUscite, cfInv, cfTotIn, cfTotOut, cfTotInv, cfRisparmio, entrateTotals, usciteTotals, invTotals, ytdIn, ytdOut, ytdInv, ytdRisp, nMesi, mediaEntrateMensili, mediaUsciteMensili, pctInvestitoSuEntrate, savingRate, pctRisparmioMensile, pctRisparmioMediaMensile, pctInvestitoMensile, pctInvestitoMediaMensile, entratePrecMedia, rispPrecMedia, investPrecMedia, pctRisparmioPrecTotale, pctRisparmioPrecMedia, pctInvestitoPrecTotale, pctInvestitoPrecMedia, periodoCf, cfColSpan, miniVar, lineData, lineSeries, pieData, allUsciteCats, pieDataEntrate, barData } = g

  return (
    <>
        <div className="flex flex-col gap-4">
          {/* KPI dell'anno */}
          <div className="grid gap-2 sm:gap-4 grid-cols-2 xl:grid-cols-4">
            <KpiCard
              variant="compact" label="Entrate" color="#3f6b4f" tone="positive" delta={null}
              value={fmtK(ytdIn)}
              badge={<span className="inline-flex rounded-full bg-surface-100 text-gray-500 text-[11px] font-medium px-2 py-0.5">{periodoCf}</span>}
              minis={[{ label: 'Media mensile', value: fmtK(mediaEntrateMensili) }, ...miniVar(mediaEntrateMensili, entratePrecMedia, true)]}
            />
            <KpiCard
              variant="compact" label="Uscite" color="#c0504d" tone="negative" delta={null}
              value={fmtK(ytdOut)}
              badge={<span className="inline-flex rounded-full bg-surface-100 text-gray-500 text-[11px] font-medium px-2 py-0.5">{periodoCf}</span>}
              minis={[{ label: 'Media mensile', value: fmtK(mediaUsciteMensili) }, ...miniVar(mediaUsciteMensili, storicoAnnoPrec['TOTALE_USCITE']?.media, false)]}
            />
            <KpiCard
              variant="compact" label="Investimenti" color="#4a6fa1" delta={null}
              value={fmtK(ytdInv)}
              badge={<span className="inline-flex rounded-full bg-blue-50 text-blue-700 text-[11px] font-semibold px-2 py-0.5">{pctInvestitoSuEntrate.toFixed(0)}% delle entrate</span>}
              minis={[{ label: 'Media mensile', value: fmtK(ytdInv / nMesi) }, ...miniVar(ytdInv / nMesi, investPrecMedia, true)]}
            />
            <KpiCard
              variant="compact" label="Risparmio netto" color={ytdRisp >= 0 ? '#3f6b4f' : '#c0504d'} tone={ytdRisp >= 0 ? 'positive' : 'negative'} delta={null}
              value={fmtK(ytdRisp)}
              badge={<span className={`inline-flex rounded-full text-[11px] font-semibold px-2 py-0.5 ${ytdRisp >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>Saving rate {savingRate.toFixed(0)}%</span>}
              minis={[{ label: 'Media mensile', value: fmtK(ytdRisp / nMesi) }, ...miniVar(ytdRisp / nMesi, rispPrecMedia, true)]}
            />
          </div>

          <CashFlowMobile g={g} />

          {/* Tabella mensile (da tablet in su): Riepilogo | Per categoria */}
          <div className="card p-0 overflow-hidden max-sm:hidden">
            <div className="px-4 pt-4 pb-3 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="num-display text-sm font-semibold text-gray-900">Cash flow mensile</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {cfConfronto
                    ? `${anno - 1} a confronto con ${anno} · totali, medie mensili e variazioni`
                    : `${showHeatmap ? 'Per categoria · colore più intenso = voce più pesante rispetto alla sua media' : 'Totali e tasso di risparmio'} · Var. = variazione rispetto al ${anno - 1} (valore al passaggio del mouse)`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button type="button" onClick={() => setCfConfronto(v => !v)} aria-pressed={cfConfronto}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    cfConfronto ? 'bg-brand-600 border-brand-600 text-white' : 'bg-white border-surface-200 text-gray-600 hover:bg-surface-50'}`}>
                  Confronto {anno - 1}
                </button>
                <SegmentedControl
                  ariaLabel="Vista della tabella" value={showHeatmap ? 'categorie' : 'riepilogo'}
                  onChange={v => setShowHeatmap(v === 'categorie')}
                  options={[{ value: 'riepilogo', label: 'Riepilogo' }, { value: 'categorie', label: 'Per categoria' }]}
                />
              </div>
            </div>
            <div className="overflow-x-auto border-t border-surface-100">
              <table className="w-full text-xs border-collapse">
                {cfConfronto ? (
                  <>
                    <CfConfrontoHead prima={showHeatmap ? 'Voce / categoria' : 'Voce'} anno={anno} />
                    <tbody>
                      {!showHeatmap ? (
                        <>
                          <CfConfrontoRow label="Totale entrate" dot="#3f6b4f" textClass="text-green-800" strong prec={storicoAnnoPrec['TOTALE_ENTRATE']} totale={ytdIn} media={mediaEntrateMensili} />
                          <CfConfrontoRow label="Totale uscite" dot="#c0504d" textClass="text-red-800" strong goodUp={false} prec={storicoAnnoPrec['TOTALE_USCITE']} totale={ytdOut} media={mediaUsciteMensili} />
                          {invTotals.length > 0 && (
                            <CfConfrontoRow label="Totale investimenti" dot="#4a6fa1" textClass="text-blue-800" strong prec={storicoAnnoPrec['TOTALE_INVESTIMENTI']} totale={ytdInv} media={ytdInv / nMesi} />
                          )}
                          <CfConfrontoRow label="Risparmio netto" dot={ytdRisp >= 0 ? '#3f6b4f' : '#c0504d'} textClass={ytdRisp >= 0 ? 'text-green-800' : 'text-red-700'} strong prec={storicoAnnoPrec['RISPARMIO_NETTO']} totale={ytdRisp} media={ytdRisp / nMesi} />
                          <CfConfrontoPctRow label="% risparmio" precTot={pctRisparmioPrecTotale} tot={savingRate} precMedia={pctRisparmioPrecMedia} media={pctRisparmioMediaMensile} />
                          <CfConfrontoPctRow label="% risparmio investito" precTot={pctInvestitoPrecTotale} tot={ytdRisp > 0 ? (ytdInv / ytdRisp) * 100 : null} precMedia={pctInvestitoPrecMedia} media={pctInvestitoMediaMensile} />
                        </>
                      ) : (
                        <>
                          <CfSezione label="Entrate" color="#3f6b4f" colSpan={9} />
                          {entrateTotals.map(({ cat, total }) => <CfConfrontoRow key={cat} label={cat} prec={storicoAnnoPrec[cat]} totale={total} media={total / nMesi} />)}
                          <CfSezione label="Uscite" color="#c0504d" colSpan={9} />
                          {usciteTotals.map(({ cat, total }) => <CfConfrontoRow key={cat} label={cat} goodUp={false} prec={storicoAnnoPrec[cat]} totale={total} media={total / nMesi} />)}
                          {invTotals.length > 0 && <>
                            <CfSezione label="Investimenti" color="#4a6fa1" colSpan={9} />
                            {invTotals.map(({ cat, total }) => <CfConfrontoRow key={cat} label={cat} prec={storicoAnnoPrec[cat]} totale={total} media={total / nMesi} />)}
                          </>}
                        </>
                      )}
                    </tbody>
                  </>
                ) : (
                  <>
                <CfHead prima={showHeatmap ? 'Voce / categoria' : 'Voce'} mesi={mesiPresenti} />
                <tbody>
                  {!showHeatmap ? (
                    <>
                      <CfTotRow label="Totale entrate" tone="green" prec={storicoAnnoPrec['TOTALE_ENTRATE']} valori={cfTotIn} totale={ytdIn} media={mediaEntrateMensili} anno={anno}
                        onCella={i => setDettaglioInv({ tipo: 'entrate', mese: i == null ? null : mesiPresenti[i] })} />
                      <CfTotRow label="Totale uscite" tone="red" prec={storicoAnnoPrec['TOTALE_USCITE']} valori={cfTotOut} totale={ytdOut} media={mediaUsciteMensili} anno={anno}
                        onCella={i => setDettaglioInv({ tipo: 'uscite', mese: i == null ? null : mesiPresenti[i] })} />
                      {invTotals.length > 0 && (
                        <CfTotRow label="Totale investimenti" tone="blue" prec={storicoAnnoPrec['TOTALE_INVESTIMENTI']} valori={cfTotInv} totale={ytdInv} media={ytdInv / nMesi} anno={anno}
                          onCella={i => setDettaglioInv({ tipo: 'investimenti', mese: i == null ? null : mesiPresenti[i] })} />
                      )}
                      <CfTotRow label="Risparmio netto" tone="risp" prec={storicoAnnoPrec['RISPARMIO_NETTO']} valori={cfRisparmio} totale={ytdRisp} media={ytdRisp / nMesi} anno={anno} />
                      <CfPctRow label="% risparmio del mese" precMedia={pctRisparmioPrecMedia} precTot={pctRisparmioPrecTotale}
                        valori={pctRisparmioMensile} totale={savingRate} media={pctRisparmioMediaMensile} anno={anno} colora />
                      <CfPctRow label="% risparmio investito" precMedia={pctInvestitoPrecMedia} precTot={pctInvestitoPrecTotale}
                        valori={pctInvestitoMensile} totale={ytdRisp > 0 ? (ytdInv / ytdRisp) * 100 : null} media={pctInvestitoMediaMensile} anno={anno} colora={false} />
                    </>
                  ) : (
                    <>
                      <CfSezione label="Entrate" color="#3f6b4f" colSpan={cfColSpan} />
                      {entrateTotals.map(({ cat, total }) => (
                        <CfCatRow key={cat} cat={cat} vals={cfEntrate[cat]} mesi={mesiPresenti} total={total} totaliColonna={entrateTotals.map(e => e.total)}
                          nMesi={nMesi} prec={storicoAnnoPrec[cat]} palette="green" anno={anno} />
                      ))}
                      <CfSezione label="Uscite" color="#c0504d" colSpan={cfColSpan} />
                      {usciteTotals.map(({ cat, total }) => (
                        <CfCatRow key={cat} cat={cat} vals={cfUscite[cat]} mesi={mesiPresenti} total={total} totaliColonna={usciteTotals.map(u => u.total)}
                          nMesi={nMesi} prec={storicoAnnoPrec[cat]} palette="red" anno={anno} />
                      ))}
                      {invTotals.length > 0 && <>
                        <CfSezione label="Investimenti" color="#4a6fa1" colSpan={cfColSpan} />
                        {invTotals.map(({ cat, total }) => (
                          <CfCatRow key={cat} cat={cat} vals={cfInv[cat]} mesi={mesiPresenti} total={total} totaliColonna={invTotals.map(v => v.total)}
                            nMesi={nMesi} prec={storicoAnnoPrec[cat]} palette="blue" anno={anno} />
                        ))}
                      </>}
                    </>
                  )}
                </tbody>

                  </>
                )}
              </table>
            </div>
            {cfConfronto && (
              <p className="px-4 py-3 border-t border-surface-100 text-[11px] text-gray-400 leading-snug">
                Il totale {anno} copre {periodoCf} ({nMesi} {nMesi === 1 ? 'mese' : 'mesi'}): per un confronto omogeneo guarda le medie mensili. Verde = variazione favorevole, rosso = sfavorevole (per le uscite un aumento è sfavorevole).
              </p>
            )}
          </div>

          {/* Grafici in un'unica card, uno alla volta */}
          <div className="card p-0 overflow-hidden">
            <div className="px-4 pt-4 pb-3 flex items-start justify-between gap-3 max-sm:flex-wrap">
              <div className="min-w-0 flex-1">
                <p className="num-display text-sm font-semibold text-gray-900">
                  {cfGrafico === 'andamento' ? 'Andamento mensile' : cfGrafico === 'spese' ? 'Spese per categoria' : 'Distribuzione YTD'}
                </p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {cfGrafico === 'andamento' ? 'Entrate, uscite e risparmio nel tempo' : cfGrafico === 'spese' ? 'Confronto mensile per categoria di spesa' : 'Da dove arrivano le entrate e dove vanno le uscite'}
                </p>
              </div>
              <SegmentedControl
                ariaLabel="Grafico" value={cfGrafico} onChange={setCfGrafico}
                options={[{ value: 'andamento', label: 'Andamento' }, { value: 'spese', label: 'Spese' }, { value: 'distribuzione', label: 'Distribuzione' }]}
              />
            </div>
            <div className="px-4 pb-4 border-t border-surface-100 pt-4">
              {cfGrafico === 'andamento' && (
                <>
                  <div className="flex flex-wrap items-center gap-4 mb-3">
                    {lineSeries.map(s => (
                      <span key={s.key} className="flex items-center gap-1.5 text-xs font-medium text-gray-600">
                        <span className="w-2.5 h-2.5 inline-block rounded-sm" style={{ backgroundColor: s.color }} />{s.key}
                      </span>
                    ))}
                  </div>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={lineData} margin={{ top: 4, right: 16, bottom: 4, left: 0 }} barGap={2} barCategoryGap="20%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f2f5" vertical={false} />
                      <XAxis dataKey="mese" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `€${(v / 1000).toFixed(0)}k`} />
                      <Tooltip formatter={(v: number) => fmtK(v)} wrapperStyle={{ zIndex: 50 }} />
                      {lineSeries.map(s => <Bar key={s.key} dataKey={s.key} fill={s.color} radius={[4, 4, 0, 0]} />)}
                    </BarChart>
                  </ResponsiveContainer>
                </>
              )}
              {cfGrafico === 'spese' && (
                <ResponsiveContainer width="100%" height={mobile ? 440 : 340}>
                  <BarChart data={barData} margin={{ top: 4, right: 8, bottom: 4, left: 0 }} barGap={2} barCategoryGap="20%">
                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f2f5" vertical={false} />
                    <XAxis dataKey="mese" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={v => fmtShort(v)} />
                    <Tooltip content={<SpeseCategoriaTooltip />} wrapperStyle={{ zIndex: 50 }} />
                    <Legend content={<ChartLegend />} />
                    {allUsciteCats.map((cat, i) => (
                      <Bar key={cat} dataKey={cat} fill={BAR_COLORS.categorie[i % BAR_COLORS.categorie.length]} radius={[4, 4, 0, 0]} />
                    ))}
                    <Bar key="Altro" dataKey="Altro" fill={BAR_COLORS.altro} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
              {cfGrafico === 'distribuzione' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  <DonutDistribuzione titolo="Entrate" sottotitolo="Provenienza per categoria" data={pieDataEntrate} shades={GREEN_SHADES} totale={ytdIn} />
                  <DonutDistribuzione titolo="Uscite" sottotitolo="Spesa per categoria" data={pieData} shades={RED_SHADES} totale={ytdOut} />
                </div>
              )}
            </div>
          </div>
        </div>
        {dettaglioInv && <PeriodoCashFlow tipo={dettaglioInv.tipo} movimenti={g.movimenti} anno={anno} mese={dettaglioInv.mese} onClose={() => setDettaglioInv(null)} />}
    </>
  )
}
