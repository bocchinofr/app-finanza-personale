// app/dashboard/gestione/CashFlowMobile.tsx
// Cash flow su smartphone: un periodo alla volta, categorie in elenco, andamento in popup.
'use client'
import { useState } from 'react'
import Drawer from '@/components/ui/Drawer'
import InfoBox from '@/components/ui/InfoBox'
import { PeriodoCashFlow, type TipoCashFlow } from '@/components/DettaglioInvestimenti'
import type { Gestione } from './useGestione'
import { MESI_LABEL, fmtK } from './useGestione'

type Voce = { cat: string; vals: Record<string, number>; totale: number; colore: string; goodUp: boolean }

/** Variazione %: verde se favorevole (per le uscite un aumento è sfavorevole). */
function Delta({ att, rif, goodUp, testo }: { att: number; rif: number | undefined; goodUp: boolean; testo: string }) {
  if (!rif) return null
  const p = ((att - rif) / Math.abs(rif)) * 100
  const cls = Math.abs(p) < 0.5 ? 'text-gray-400' : (p > 0) === goodUp ? 'text-green-700' : 'text-red-600'
  return <span className={`block text-[11px] font-medium ${cls}`}>{p >= 0 ? '↑' : '↓'} {Math.abs(p).toFixed(0)}% {testo}</span>
}

export default function CashFlowMobile({ g }: { g: Gestione }) {
  const { anno, mesiPresenti, cfEntrate, cfUscite, cfInv, cfTotIn, cfTotOut, cfTotInv, cfRisparmio,
    entrateTotals, usciteTotals, invTotals, ytdIn, ytdOut, ytdInv, ytdRisp, nMesi, storicoAnnoPrec, periodoCf } = g
  // indice del mese scelto; null = ultimo disponibile, -1 = tutto l'anno
  const [scelta, setScelta] = useState<number | null>(null)
  const [voce, setVoce] = useState<Voce | null>(null)

  const [dettaglio, setDettaglio] = useState<TipoCashFlow | null>(null)
  const ultimo = mesiPresenti.length - 1
  const i = scelta == null || scelta > ultimo ? ultimo : scelta
  const annuale = i < 0
  const mese = annuale ? '' : mesiPresenti[i]
  const val = (arr: number[], tot: number) => annuale ? tot : arr[i] ?? 0

  const totali = [
    { label: 'Entrate', v: val(cfTotIn, ytdIn), cls: 'text-green-800' },
    { label: 'Uscite', v: val(cfTotOut, ytdOut), cls: 'text-red-700' },
    { label: 'Investimenti', v: val(cfTotInv, ytdInv), cls: 'text-blue-800' },
    { label: 'Risparmio', v: val(cfRisparmio, ytdRisp), cls: val(cfRisparmio, ytdRisp) >= 0 ? 'text-green-800' : 'text-red-700' },
  ]

  const sezioni = [
    { titolo: 'Uscite', righe: usciteTotals, dati: cfUscite, colore: '#c0504d', goodUp: false },
    { titolo: 'Entrate', righe: entrateTotals, dati: cfEntrate, colore: '#3f6b4f', goodUp: true },
    { titolo: 'Investimenti', righe: invTotals, dati: cfInv, colore: '#4a6fa1', goodUp: true },
  ]

  return (
    <div className="sm:hidden card !p-0 overflow-hidden">
      <div className="flex items-center gap-2 p-3 border-b border-surface-100">
        <select aria-label="Periodo" className="input flex-1" value={i} onChange={e => setScelta(Number(e.target.value))}>
          <option value={-1}>Tutto il {anno}</option>
          {mesiPresenti.map((m, k) => <option key={m} value={k}>{MESI_LABEL[m]} {anno}</option>)}
        </select>
        <InfoBox title="Cash flow">
          <p>Scegli un mese o l&apos;intero anno. Le percentuali confrontano il mese con la media mensile dell&apos;anno; nella vista annuale confrontano la media con quella del {anno - 1}.</p>
          <p>Tocca una categoria per vedere l&apos;andamento mese per mese.</p>
        </InfoBox>
      </div>

      <div className="grid grid-cols-2 gap-px bg-surface-100">
        {totali.map(t => (
          <div key={t.label} className="bg-white px-3 py-2"
            onClick={t.label === 'Risparmio' ? undefined : () => setDettaglio(t.label.toLowerCase() as TipoCashFlow)}>
            <p className="text-[11px] text-gray-400">{t.label}</p>
            <p className={`num-display text-base font-semibold ${t.cls}`}>{fmtK(t.v)}</p>
            {t.label !== 'Risparmio' && <button type="button" className="text-[11px] text-brand-600 underline">Dettaglio</button>}
          </div>
        ))}
      </div>

      {sezioni.map(s => {
        const righe = s.righe
          .map(r => ({ cat: r.cat, totale: r.total, v: annuale ? r.total : s.dati[r.cat]?.[mese] ?? 0 }))
          .filter(r => Math.abs(r.v) > 1)
          .sort((a, b) => b.v - a.v)
        if (righe.length === 0) return null
        const max = Math.max(...righe.map(r => Math.abs(r.v)))
        return (
          <div key={s.titolo} className="border-t border-surface-100">
            <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">{s.titolo}</p>
            <ul>
              {righe.map(r => (
                <li key={r.cat}>
                  <button type="button" className="w-full text-left px-3 py-2 active:bg-surface-50"
                    onClick={() => setVoce({ cat: r.cat, vals: s.dati[r.cat], totale: r.totale, colore: s.colore, goodUp: s.goodUp })}>
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0 truncate text-sm text-gray-700">{r.cat}</span>
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="block text-sm font-semibold text-gray-900">{fmtK(r.v)}</span>
                        <Delta att={annuale ? r.totale / nMesi : r.v} rif={annuale ? storicoAnnoPrec[r.cat]?.media : r.totale / nMesi}
                          goodUp={s.goodUp} testo={annuale ? `vs ${anno - 1}` : 'vs media'} />
                      </span>
                    </span>
                    <span className="mt-1 block h-1 rounded-full bg-surface-100">
                      <span className="block h-1 rounded-full" style={{ width: `${(Math.abs(r.v) / max) * 100}%`, backgroundColor: s.colore }} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      })}

      {dettaglio && <PeriodoCashFlow tipo={dettaglio} movimenti={g.movimenti} anno={anno} mese={annuale ? null : mese} onClose={() => setDettaglio(null)} />}

      {voce && (() => {
        const max = Math.max(1, ...mesiPresenti.map(m => Math.abs(voce.vals[m] ?? 0)))
        const prec = storicoAnnoPrec[voce.cat]
        return (
          <Drawer open onClose={() => setVoce(null)} variant="center" title={voce.cat} subtitle={periodoCf}>
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div><p className="text-[11px] text-gray-400">Totale</p><p className="num-display text-base font-semibold">{fmtK(voce.totale)}</p></div>
              <div>
                <p className="text-[11px] text-gray-400">Media mensile</p><p className="num-display text-base font-semibold">{fmtK(voce.totale / nMesi)}</p>
                <Delta att={voce.totale / nMesi} rif={prec?.media} goodUp={voce.goodUp} testo={`vs ${anno - 1}`} />
              </div>
            </div>
            <ul className="space-y-2">
              {mesiPresenti.map(m => (
                <li key={m} className="flex items-center gap-2 text-xs">
                  <span className="w-8 shrink-0 text-gray-500">{MESI_LABEL[m].slice(0, 3)}</span>
                  <span className="flex-1 h-2 rounded-full bg-surface-100">
                    <span className="block h-2 rounded-full" style={{ width: `${(Math.abs(voce.vals[m] ?? 0) / max) * 100}%`, backgroundColor: voce.colore }} />
                  </span>
                  <span className="w-20 shrink-0 text-right tabular-nums font-medium text-gray-800">{fmtK(voce.vals[m] ?? 0)}</span>
                </li>
              ))}
            </ul>
          </Drawer>
        )
      })()}
    </div>
  )
}
