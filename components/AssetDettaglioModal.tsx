'use client'
// Dettaglio di un asset del portafoglio: posizione per conto/componente e ultimi movimenti.
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { Movimento, statoAttuale } from '@/types'
import { estraiQuantitaPrezzo, parseDataIt } from '@/lib/riconciliazione'
import { AssetAggregato, etichettaPresenza } from '@/lib/portfolioAggrega'
import InfoBox from '@/components/ui/InfoBox'

interface Props {
  asset: AssetAggregato
  /** Prezzo di mercato in EUR (null se non disponibile) */
  prezzoAttuale: number | null
  onClose: () => void
}

const eur = (n: number) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const eur2 = (n: number) => n.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const num = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: 4 })
const segno = (n: number) => (n >= 0 ? '+' : '−')

function Kpi({ label, value, tone }: { label: string; value: string; tone?: 'pos' | 'neg' }) {
  return (
    <div className="rounded-lg bg-surface-50 ring-1 ring-surface-200 px-3 py-2 min-w-0">
      <p className="text-[10px] uppercase tracking-wide text-gray-400">{label}</p>
      <p className={`text-sm font-semibold tabular-nums truncate ${tone === 'pos' ? 'text-green-700' : tone === 'neg' ? 'text-red-600' : 'text-gray-900'}`}>{value}</p>
    </div>
  )
}

export default function AssetDettaglioModal({ asset, prezzoAttuale, onClose }: Props) {
  const supabase = createClient()
  const [movimenti, setMovimenti] = useState<Movimento[] | null>(null)

  useEffect(() => {
    let attivo = true
    ;(async () => {
      const ids = asset.idRighe.filter(Boolean)
      if (ids.length === 0) { setMovimenti([]); return }
      const { data } = await supabase
        .from('movimenti')
        .select('id, mese, data_operazione, descrizione, entrate, uscite, categoria, sottocategoria, nome_etf, componente, anno, portafoglio_id')
        .in('portafoglio_id', ids)
        .eq('categoria', 'INVESTIMENTI')
      if (!attivo) return
      const ordinati = ((data as Movimento[]) ?? [])
        .sort((a, b) => (parseDataIt(b.data_operazione)?.getTime() ?? 0) - (parseDataIt(a.data_operazione)?.getTime() ?? 0))
        .slice(0, 10)
      setMovimenti(ordinati)
    })()
    return () => { attivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asset.idRighe.join('|')])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Posizione per riga (conto/componente)
  const righe = asset.righe.map(r => {
    const { quantita, prezzoCarico } = statoAttuale(r)
    const carico = quantita * prezzoCarico
    const valore = prezzoAttuale != null ? quantita * prezzoAttuale : null
    return { r, quantita, prezzoCarico, carico, valore, pm: valore != null ? valore - carico : null }
  })
  const qTot = righe.reduce((s, x) => s + x.quantita, 0)
  const caricoTot = righe.reduce((s, x) => s + x.carico, 0)
  const valoreTot = prezzoAttuale != null ? qTot * prezzoAttuale : null
  const pmTot = valoreTot != null ? valoreTot - caricoTot : null
  const pmcTot = qTot > 0 ? caricoTot / qTot : 0
  const multi = asset.righe.length > 1

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 p-0 sm:p-4" onClick={onClose}>
      <div
        className="bg-white rounded-t-2xl sm:rounded-xl shadow-xl w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto p-5"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label={`Dettaglio ${asset.nome || asset.descrizione}`}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
              <span className="truncate">{asset.nome || asset.descrizione}</span>
              <InfoBox title="Come leggere questo dettaglio">
                <p>La posizione è divisa per componente e conto, come nel template. Le quote e il PMC totali sono la somma, con prezzo medio ponderato.</p>
                <p className="mt-2">Gli ultimi movimenti sono quelli già riconciliati con questo asset. Gli acquisti compresi nell&apos;anagrafica (primo acquisto) non compaiono come movimenti: li trovi nella riga &ldquo;da anagrafica&rdquo;.</p>
              </InfoBox>
            </h3>
            <p className="text-[11px] text-gray-400 font-mono mt-0.5">{[asset.ticker, asset.isin].filter(Boolean).join(' · ')}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none px-1" aria-label="Chiudi">✕</button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
          <Kpi label="Quote" value={num(qTot)} />
          <Kpi label="PMC" value={eur2(pmcTot)} />
          <Kpi label="Valore attuale" value={valoreTot != null ? eur(valoreTot) : '—'} />
          <Kpi
            label="Plus/minus"
            value={pmTot != null ? `${segno(pmTot)}${eur(Math.abs(pmTot))}${caricoTot > 0 ? ` (${(pmTot / caricoTot * 100).toFixed(1)}%)` : ''}` : '—'}
            tone={pmTot == null ? undefined : pmTot >= 0 ? 'pos' : 'neg'}
          />
        </div>

        <section className="mb-5">
          <h4 className="text-xs font-semibold text-gray-700 mb-2">{multi ? `Posizione per conto (${righe.length})` : 'Posizione'}</h4>
          <div className="overflow-x-auto rounded-lg ring-1 ring-surface-200">
            <table className="m-cards w-full text-xs">
              <thead>
                <tr className="bg-surface-50 text-[10px] uppercase tracking-wide text-gray-400">
                  <th className="text-left font-medium px-3 py-2">Componente / conto</th>
                  <th className="text-right font-medium px-2 py-2">Quote</th>
                  <th className="text-right font-medium px-2 py-2">PMC</th>
                  <th className="text-right font-medium px-2 py-2">Carico</th>
                  <th className="text-right font-medium px-2 py-2">Attuale</th>
                  <th className="text-right font-medium px-3 py-2">+/−</th>
                </tr>
              </thead>
              <tbody>
                {righe.map(({ r, quantita, prezzoCarico, carico, valore, pm }, i) => (
                  <tr key={r.id ?? i} className="border-t border-surface-100">
                    <td className="px-3 py-2">
                      <p className="font-medium text-gray-800">{etichettaPresenza(r)}</p>
                      {multi && qTot > 0 && (
                        <div className="mt-1 h-1 w-24 rounded-full bg-surface-100 overflow-hidden" title={`${(quantita / qTot * 100).toFixed(0)}% delle quote`}>
                          <div className="h-full bg-brand-600" style={{ width: `${quantita / qTot * 100}%` }} />
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{num(quantita)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{eur2(prezzoCarico)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{eur(carico)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{valore != null ? eur(valore) : '—'}</td>
                    <td className={`px-3 py-2 text-right tabular-nums ${pm == null ? '' : pm >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                      {pm != null ? `${segno(pm)}${eur(Math.abs(pm))}` : '—'}
                      {pm != null && carico > 0 && <span className="block text-[10px] opacity-80">{(pm / carico * 100).toFixed(1)}%</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h4 className="text-xs font-semibold text-gray-700 mb-2">Ultimi movimenti</h4>
          {movimenti === null ? (
            <p className="text-xs text-gray-400">Caricamento…</p>
          ) : movimenti.length === 0 ? (
            <p className="text-xs text-gray-500 rounded-lg bg-surface-50 ring-1 ring-surface-200 px-3 py-2.5">
              Nessun movimento riconciliato: la posizione deriva solo dall&apos;anagrafica.
            </p>
          ) : (
            <ul className="divide-y divide-surface-100 rounded-lg ring-1 ring-surface-200">
              {movimenti.map((m, i) => {
                const vendita = m.entrate > 0 && !(m.uscite > 0)
                const importo = vendita ? m.entrate : m.uscite
                const q = estraiQuantitaPrezzo(m.descrizione).quantita
                return (
                  <li key={m.id ?? i} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-xs text-gray-800">
                        <span className={`inline-block text-[10px] font-medium rounded-full px-1.5 py-px mr-1.5 ${vendita ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
                          {vendita ? 'Vendita' : 'Acquisto'}
                        </span>
                        {m.data_operazione}
                        {multi && m.componente && <span className="ml-1.5 text-[11px] text-gray-400">· {m.componente}</span>}
                      </p>
                      {q != null && q > 0 && (
                        <p className="text-[11px] text-gray-400 mt-0.5">{num(q)} quote @ {eur2(importo / q)}</p>
                      )}
                    </div>
                    <span className="text-xs font-medium tabular-nums text-gray-900 shrink-0">{eur2(importo)}</span>
                  </li>
                )
              })}
            </ul>
          )}
          <ul className="mt-2 flex flex-col gap-0.5">
            {asset.righe.map((r, i) => (
              <li key={r.id ?? i} className="text-[11px] text-gray-400">
                Da anagrafica{asset.righe.length > 1 ? ` (${etichettaPresenza(r)})` : ''}: {r.data_acquisto || 'data n/d'} · {num(r.quantita)} quote @ {eur2(r.prezzo_acquisto)}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
