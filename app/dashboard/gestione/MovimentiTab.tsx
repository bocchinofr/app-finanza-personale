// app/dashboard/gestione/MovimentiTab.tsx
// Tab "Movimenti conto": filtri, ordinamento, tabella e dettaglio movimento.
'use client'
import { MESI } from '@/types'
import KpiCard from '@/components/ui/KpiCard'
import SegmentedControl from '@/components/ui/SegmentedControl'
import Drawer from '@/components/ui/Drawer'
import { IconSliders, IconClose } from '@/components/ui/Icons'
import type { Gestione } from './useGestione'
import { MESI_LABEL, fmtK, FiltroKey, SortKey, SortDir } from './useGestione'

function fmt(n: number) {
  return n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function FiltroGruppo({ titolo, opzioni, selezionati, escludi, onToggle, onModo, onReset }: {
  titolo: string
  opzioni: { value: string; label: string }[]
  selezionati: string[]
  escludi: boolean
  onToggle: (v: string) => void
  onModo: (escludi: boolean) => void
  onReset: () => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
          {titolo}{selezionati.length > 0 && <span className="ml-1.5 normal-case text-gray-400">({selezionati.length})</span>}
        </p>
        <div className="flex items-center gap-2">
          {selezionati.length > 0 && (
            <button type="button" onClick={onReset} className="text-[11px] font-medium text-gray-400 hover:text-gray-700">Deseleziona</button>
          )}
          <SegmentedControl
            ariaLabel={`Modalità filtro ${titolo}`} value={escludi ? 'escludi' : 'includi'}
            onChange={v => onModo(v === 'escludi')}
            options={[{ value: 'includi', label: 'Includi' }, { value: 'escludi', label: 'Escludi' }]}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {opzioni.map(o => {
          const on = selezionati.includes(o.value)
          return (
            <button key={o.value} type="button" onClick={() => onToggle(o.value)} aria-pressed={on}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                on
                  ? escludi ? 'bg-red-50 border-red-200 text-red-700 line-through decoration-red-300' : 'bg-brand-50 border-brand-200 text-brand-700'
                  : 'bg-white border-surface-200 text-gray-600 hover:bg-surface-50'
              }`}>
              {o.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  return (
    <span className={`ml-1 text-xs ${active ? 'text-brand-600' : 'text-gray-300'}`}>
      {active ? (dir === 'asc' ? '↑' : '↓') : '↕'}
    </span>
  )
}

export default function MovimentiTab({ g }: { g: Gestione }) {
  const { anno, filtri, setFiltri, escludi, setEscludi, filterType, setFilterType, search, setSearch, page, setPage, showFiltri, setShowFiltri, selectedMov, setSelectedMov, sortKey, sortDir, toggleSort, componenti, toggleFiltro, azzeraFiltri, filtered, sorted, totalPages, pageData, totalIn, totalOut, saldo, cats, filtriAttivi, qualcosaDaAzzerare, flussiPct, entratePerComponente, uscitePerComponente, ultimaLiquidita } = g

  return (
    <>
        <div className="flex flex-col gap-4 xl:h-[calc(100dvh-160px)]">
          {/* KPI: seguono i filtri attivi */}
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              variant="compact" label="Entrate" color="#3f6b4f" tone="positive" delta={null}
              value={`€ ${fmt(totalIn)}`}
              badge={<span className="inline-flex rounded-full bg-green-50 text-green-700 text-[11px] font-semibold px-2 py-0.5">{flussiPct(totalIn)}% dei flussi</span>}
              minis={entratePerComponente.length > 1 ? entratePerComponente.map(c => ({ label: c.componente, value: `€ ${fmt(c.val)}` })) : undefined}
            />
            <KpiCard
              variant="compact" label="Uscite" color="#c0504d" tone="negative" delta={null}
              value={`€ ${fmt(totalOut)}`}
              badge={<span className="inline-flex rounded-full bg-red-50 text-red-700 text-[11px] font-semibold px-2 py-0.5">{flussiPct(totalOut)}% dei flussi</span>}
              minis={uscitePerComponente.length > 1 ? uscitePerComponente.map(c => ({ label: c.componente, value: `€ ${fmt(c.val)}` })) : undefined}
            />
            <KpiCard
              variant="compact" label="Saldo" color={saldo >= 0 ? '#3f6b4f' : '#c0504d'} tone={saldo >= 0 ? 'positive' : 'negative'} delta={null}
              value={`${saldo < 0 ? '−' : ''}€ ${fmt(Math.abs(saldo))}`}
              badge={<span className={`inline-flex rounded-full text-[11px] font-semibold px-2 py-0.5 ${saldo >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>Saving rate {totalIn > 0 ? ((saldo / totalIn) * 100).toFixed(0) : 0}%</span>}
            />
            <KpiCard
              variant="compact" label={`Liquidità${ultimaLiquidita ? ` · ${MESI_LABEL[ultimaLiquidita.mese]}` : ''}`} color="#4a6fa1" delta={null}
              value={ultimaLiquidita ? fmtK(ultimaLiquidita.total) : '–'}
              badge={<span className="inline-flex rounded-full bg-surface-100 text-gray-500 text-[11px] font-medium px-2 py-0.5">Ultimo saldo</span>}
              minis={ultimaLiquidita && ultimaLiquidita.conti.length > 1 ? ultimaLiquidita.conti.map(c => ({ label: c.conto, value: fmtK(c.saldo) })) : undefined}
            />
          </div>

          {/* Barra filtri: ricerca + tipo + filtri avanzati (multi-selezione, includi/escludi) */}
          <div className="flex flex-wrap items-center gap-2">
            <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }}
              placeholder="Cerca descrizione…" className="input flex-1 min-w-[180px] sm:max-w-xs text-sm py-1.5" />
            <SegmentedControl
              ariaLabel="Tipo di movimento" value={filterType}
              onChange={v => { setFilterType(v); setPage(1) }}
              options={[{ value: 'all', label: 'Tutti' }, { value: 'in', label: 'Entrate' }, { value: 'out', label: 'Uscite' }]}
            />
            <div className="relative">
              <button type="button" onClick={() => setShowFiltri(o => !o)}
                className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
                <IconSliders size={14} /> Filtri
                {filtriAttivi > 0 && <span className="rounded-full bg-brand-600 text-white text-[10px] font-semibold px-1.5 py-px">{filtriAttivi}</span>}
              </button>
              {showFiltri && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowFiltri(false)} />
                  <div className="z-50 card p-4 shadow-xl flex flex-col gap-4 panel-in overflow-y-auto
                                  max-sm:fixed max-sm:inset-x-3 max-sm:top-28 max-sm:max-h-[70vh]
                                  sm:absolute sm:left-0 sm:top-full sm:mt-2 sm:w-[420px] sm:max-h-[70vh]">
                    <FiltroGruppo
                      titolo="Categoria" opzioni={cats.map(c => ({ value: c, label: c }))}
                      selezionati={filtri.cat} escludi={escludi.cat}
                      onToggle={v => toggleFiltro('cat', v)}
                      onModo={x => { setEscludi(e => ({ ...e, cat: x })); setPage(1) }}
                      onReset={() => { setFiltri(f => ({ ...f, cat: [] })); setPage(1) }}
                    />
                    <FiltroGruppo
                      titolo="Mese" opzioni={MESI.map(m => ({ value: m, label: MESI_LABEL[m] }))}
                      selezionati={filtri.mese} escludi={escludi.mese}
                      onToggle={v => toggleFiltro('mese', v)}
                      onModo={x => { setEscludi(e => ({ ...e, mese: x })); setPage(1) }}
                      onReset={() => { setFiltri(f => ({ ...f, mese: [] })); setPage(1) }}
                    />
                    {componenti.length > 0 && (
                      <FiltroGruppo
                        titolo="Conto" opzioni={componenti.map(c => ({ value: c, label: c }))}
                        selezionati={filtri.conto} escludi={escludi.conto}
                        onToggle={v => toggleFiltro('conto', v)}
                        onModo={x => { setEscludi(e => ({ ...e, conto: x })); setPage(1) }}
                        onReset={() => { setFiltri(f => ({ ...f, conto: [] })); setPage(1) }}
                      />
                    )}
                    <div className="flex items-center justify-between pt-3 border-t border-surface-100">
                      <button type="button" onClick={azzeraFiltri} disabled={!qualcosaDaAzzerare}
                        className="text-xs font-medium text-brand-700 disabled:text-gray-300">Azzera filtri</button>
                      <button type="button" onClick={() => setShowFiltri(false)} className="btn-primary px-3 py-1.5 text-xs">Fatto</button>
                    </div>
                  </div>
                </>
              )}
            </div>
            {/* Riepilogo dei filtri attivi: un chip per gruppo, si toglie con un clic */}
            {(['cat', 'mese', 'conto'] as FiltroKey[]).filter(k => filtri[k].length > 0).map(k => {
              const nome = k === 'cat' ? 'Categoria' : k === 'mese' ? 'Mese' : 'Conto'
              const vals = filtri[k].map(v => k === 'mese' ? MESI_LABEL[v] : v).join(', ')
              return (
                <button key={k} type="button" onClick={() => { setFiltri(f => ({ ...f, [k]: [] })); setPage(1) }}
                  className={`inline-flex items-center gap-1 max-w-[280px] rounded-full text-[11px] font-medium px-2 py-1 ${
                    escludi[k] ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-brand-50 text-brand-700 hover:bg-brand-100'
                  }`}>
                  <span className="truncate">{nome}: {escludi[k] ? 'tutti tranne ' : ''}{vals}</span>
                  <IconClose size={11} className="shrink-0" />
                </button>
              )
            })}
            {qualcosaDaAzzerare && (
              <button type="button" onClick={azzeraFiltri} className="text-xs font-medium text-gray-500 hover:text-gray-800 underline underline-offset-2">Azzera filtri</button>
            )}
            <span className="ml-auto text-xs text-gray-400">{filtered.length} movimenti</span>
          </div>

          {/* Tabella (desktop) / lista a card (smartphone) */}
          <div className="card p-0 overflow-hidden flex flex-col xl:flex-1 min-h-0">
            <div className="hidden sm:block overflow-auto flex-1 min-h-0">
              <table className="w-full min-w-[640px]">
                <thead className="sticky top-0 z-10">
                  <tr>
                    {([
                      { key: 'mese', label: 'Mese', w: 'w-16' },
                      { key: 'data_operazione', label: 'Data', w: 'w-24' },
                      { key: 'descrizione', label: 'Descrizione', w: '' },
                      { key: 'importo', label: 'Importo', w: 'w-32' },
                      { key: 'categoria', label: 'Categoria', w: 'w-40' },
                      ...(componenti.length > 0 ? [{ key: 'componente', label: 'Conto', w: 'w-24' }] : []),
                    ] as { key: SortKey; label: string; w: string }[]).map(col => (
                      <th key={col.key} onClick={() => toggleSort(col.key)}
                        className={`table-th cursor-pointer select-none hover:bg-surface-100 ${col.w} ${col.key === 'importo' ? 'text-right' : ''}`}>
                        {col.label}<SortIcon active={sortKey === col.key} dir={sortDir} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageData.map((m, i) => {
                    const isIn = m.entrate > 0
                    const amt = isIn ? m.entrate : m.uscite
                    return (
                      <tr key={i} onClick={() => setSelectedMov(m)} className="cursor-pointer hover:bg-surface-50 transition-colors">
                        <td className="table-td text-gray-400 text-xs">{m.mese}</td>
                        <td className="table-td text-gray-400 text-xs">{m.data_operazione}</td>
                        <td className="table-td max-w-xs"><span className="block truncate text-sm" title={m.descrizione}>{m.descrizione}</span></td>
                        <td className={`table-td text-right text-sm font-medium font-mono tabular-nums ${isIn ? 'text-green-700' : 'text-red-600'}`}>
                          {isIn ? '+' : '−'} € {fmt(amt)}
                        </td>
                        <td className="table-td"><span className="text-xs bg-surface-100 text-gray-600 px-2 py-0.5 rounded-full">{m.categoria}</span></td>
                        {componenti.length > 0 && <td className="table-td text-xs text-gray-400">{m.componente}</td>}
                      </tr>
                    )
                  })}
                  {pageData.length === 0 && <tr><td colSpan={6} className="table-td text-center text-gray-400 py-8">Nessun risultato</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="sm:hidden divide-y divide-surface-100">
              {pageData.map((m, i) => {
                const isIn = m.entrate > 0
                return (
                  <button key={i} type="button" onClick={() => setSelectedMov(m)} className="w-full text-left px-4 py-3 flex items-start justify-between gap-3 active:bg-surface-50">
                    <div className="min-w-0">
                      <p className="text-sm text-gray-800 truncate">{m.descrizione}</p>
                      <p className="mt-1 text-[11px] text-gray-400">{m.data_operazione} · <span className="bg-surface-100 text-gray-600 px-1.5 py-px rounded-full">{m.categoria}</span></p>
                    </div>
                    <span className={`shrink-0 text-sm font-semibold font-mono tabular-nums ${isIn ? 'text-green-700' : 'text-red-600'}`}>
                      {isIn ? '+' : '−'}€ {fmt(isIn ? m.entrate : m.uscite)}
                    </span>
                  </button>
                )
              })}
              {pageData.length === 0 && <p className="text-center text-sm text-gray-400 py-8">Nessun risultato</p>}
            </div>
            <div className="flex items-center justify-between px-4 py-3 border-t border-surface-100 shrink-0">
              <span className="text-xs text-gray-400">{sorted.length} righe</span>
              <div className="flex items-center gap-2">
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="btn-secondary px-2 py-1 text-xs disabled:opacity-30">←</button>
                <span className="text-xs text-gray-600">Pag. {page} / {totalPages}</span>
                <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="btn-secondary px-2 py-1 text-xs disabled:opacity-30">→</button>
              </div>
            </div>
          </div>

          {/* Dettaglio movimento (sola lettura) */}
          <Drawer
            open={!!selectedMov} onClose={() => setSelectedMov(null)} variant="center"
            title="Dettaglio movimento" subtitle={selectedMov ? `${selectedMov.data_operazione} · ${selectedMov.mese} ${anno}` : undefined}
          >
            {selectedMov && (() => {
              const m = selectedMov
              const isIn = m.entrate > 0
              const righe: [string, string | undefined][] = [
                ['Categoria', m.categoria], ['Sottocategoria', m.sottocategoria || undefined],
                ['Conto', m.componente || undefined], ['ETF / strumento', m.nome_etf || undefined],
                ['Riconciliato', m.categoria === 'INVESTIMENTI' ? (m.riconciliato ? 'Sì' : 'No') : undefined],
              ]
              return (
                <div>
                  <p className={`num-display text-3xl font-semibold ${isIn ? 'text-green-700' : 'text-red-600'}`}>
                    {isIn ? '+' : '−'} € {fmt(isIn ? m.entrate : m.uscite)}
                  </p>
                  <p className="mt-2 text-sm text-gray-700 leading-snug">{m.descrizione}</p>
                  <dl className="mt-5 border-t border-surface-100">
                    {righe.filter(([, v]) => v).map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between gap-4 py-2.5 border-b border-surface-100">
                        <dt className="text-xs text-gray-500">{k}</dt>
                        <dd className="text-sm font-medium text-gray-800 text-right">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )
            })()}
          </Drawer>
        </div>
    </>
  )
}
