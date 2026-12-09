// app/dashboard/gestione/PortafoglioTab.tsx
// Tab "Portafoglio": prezzi live, soglie, piano di accumulo, alert, storico.
'use client'
import { useState } from 'react'
import { MESI, statoAttuale } from '@/types'
import AssetDettaglioModal from '@/components/AssetDettaglioModal'
import PianoAccumulo from '@/components/PianoAccumulo'
import AlertDettaglioSezione from '@/components/AlertDettaglioSezione'
import InfoSoglieModal from '@/components/InfoSoglieModal'
import { parseDataIt } from '@/lib/riconciliazione'
import { HeatmapCell } from '@/components/charts/HeatmapCell'
import KpiCard from '@/components/ui/KpiCard'
import Drawer from '@/components/ui/Drawer'
import AvvisoPrezzi from '@/components/ui/AvvisoPrezzi'
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts'
import type { Gestione } from './useGestione'
import { MESI_LABEL, CLASSE_LABEL, CLASSE_COLOR, fmtK, HEAT_COLORS, interpolateColor } from './useGestione'
import ChartLegend, { useIsMobile } from '@/components/ui/ChartLegend'

const CLASSE_BADGE: Record<'azionario' | 'obbligazionario' | 'altro', string> = {
  azionario: 'bg-[#3f6b4f]/10 text-[#3f6b4f]',
  obbligazionario: 'bg-[#4a6fa1]/10 text-[#4a6fa1]',
  altro: 'bg-[#a67c3d]/10 text-[#a67c3d]',
}

const PIE_COLORS = [
  '#3b69d6','#22c55e','#f59e0b','#ef4444','#8b5cf6',
  '#06b6d4','#f97316','#84cc16','#ec4899','#14b8a6',
  '#a855f7','#eab308','#6366f1','#10b981'
]

// Scostamento (%) dal massimo 52 settimane oltre il quale il badge raggiunge l'intensità massima.
// Modifica questo valore per rendere la scala più o meno sensibile.
const HIGH_DEVIATION_SCALE_MAX = 30

const ANAG_TH = 'py-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400 bg-surface-50 border-b border-surface-200 leading-tight'

export default function PortafoglioTab({ g }: { g: Gestione }) {
  const mobile = useIsMobile()
  const [schedaMobile, setSchedaMobile] = useState<number | null>(null)
  const { setTab, movimenti, liquidita, portafoglio, portafoglioRighe, assetDettaglio, setAssetDettaglio, anno, prezziAttuali, loadingPrezzi, erroreQuote, savingSnapshot, snapshotSalvato, portafoglioStorico, soglie, profilo, showSoglieForm, setShowSoglieForm, globalSogliaMax, setGlobalSogliaMax, globalSogliaMese, setGlobalSogliaMese, draftSoglie, setDraftSoglie, savingSoglie, setSimPrefill, bannerDismissed, setBannerDismissed, bannerChiusuraDismissed, setBannerChiusuraDismissed, idPiano, showStorico, setShowStorico, pannello, setAlertInVista, assetValori, allocazioneClasse, pesoAsset, expandedAssetRow, setExpandedAssetRow, storicoNomeEsteso, setStoricoNomeEsteso, loadData, fetchPrezziAttuali, meseDaRegistrare, salvaSnapshotFineMese, applicaSoglieATutti, saveSoglie, assetClasses, valoreCaricoTotale, valoreAttualeTotale, plusminus, movimentiDaRiconciliare, usaValoreMonetario, piePortafoglio } = g

  function riga(a: Gestione['portafoglio'][number]) {
    const { quantita: qta, prezzoCarico } = statoAttuale(a)
    const quote = a.ticker ? prezziAttuali[a.ticker] : undefined
    const valCarico = prezzoCarico * qta
    const valAtt = quote ? quote.price * qta : null
    return {
      qta, valCarico, valAtt, pm: valAtt != null ? valAtt - valCarico : null,
      dalMax: quote?.changeFromHigh ?? null, mese: quote?.changeFromMonth ?? null,
      inBreach: soglie.some(x => x.in_breach && x.portafoglio_id === a.id),
    }
  }

  return (
    <>
      {/* Modalità focus: quando un pannello è aperto, il resto della pagina sparisce */}
      {pannello && (
        <div className="flex flex-col gap-4 panel-in">
          <div className="rounded-3xl bg-[#eef2f5] p-3 sm:p-5 space-y-4">
              {pannello === 'piano' && (
                <div>
                <PianoAccumulo
                  portafoglio={portafoglio}
                  liquidita={liquidita}
                  prezziAttuali={prezziAttuali}
                  behaviorLabel={profilo?.behavior_label ?? null}
                  pmcMaxAumento={profilo?.pmc_max_aumento_pct ?? null}
                  bonusSottoPmc={profilo?.accumulo_bonus_pmc ?? null}
                  moltMax={profilo?.accumulo_molt_max ?? null}
                  onSaved={loadData}
                  onSimula={(assetId, importo) => { setSimPrefill({ nonce: Date.now(), strumentoId: assetId, importo }); setTab('analisi') }}
                  onAggiornaPrezzi={fetchPrezziAttuali}
                  loadingPrezzi={loadingPrezzi}
                />
                </div>
              )}
              {pannello === 'alert' && (
                <div>
                  <AlertDettaglioSezione compatto onVisto={() => setAlertInVista(true)} />
                </div>
              )}

          </div>
        </div>
      )}

      <div className={pannello ? 'hidden' : 'flex flex-col gap-4'}>
          <AvvisoPrezzi
            erroreRete={erroreQuote}
            ticker={Object.keys(prezziAttuali).length > 0
              ? [...new Set(portafoglio.filter(a => a.ticker && statoAttuale(a).quantita > 0 && !prezziAttuali[a.ticker]).map(a => a.ticker as string))]
              : []}
          />
          {movimentiDaRiconciliare > 0 && (
            <a
              href="/dashboard/riconciliazione"
              className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 hover:bg-amber-100 transition-colors"
            >
              <span className="text-sm text-amber-800">
                <strong>{movimentiDaRiconciliare}</strong> movimento/i ETF da riconciliare con il portafoglio
              </span>
              <span className="text-xs font-medium text-amber-700">Vai alla riconciliazione →</span>
            </a>
          )}
          {portafoglio.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 gap-3">
              <p className="text-sm text-gray-500">Nessun asset nel portafoglio.</p>
              <p className="text-xs text-gray-400">
                {`Compila il foglio "Anagrafica Portafoglio" e risincronizza.`}
              </p>
            </div>
          ) : (
            <>
              {/* Banner soglie superate */}
              {(() => {
                const breaches = soglie.filter(s => s.in_breach)
                if (breaches.length === 0 || bannerDismissed) return null
                return (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4 relative">
                    <button
                      onClick={() => setBannerDismissed(true)}
                      aria-label="Chiudi avviso"
                      className="absolute top-3 right-3 text-red-400 hover:text-red-600 text-sm leading-none"
                    >
                      ✕
                    </button>
                    <p className="text-sm font-semibold text-red-700 mb-2 pr-6">⚠ {breaches.length} soglia/e superata/e</p>
                    <ul className="space-y-1">
                      {breaches.map(s => {
                        const asset = portafoglio.find(a => a.id === s.portafoglio_id)
                        const quote = asset?.ticker ? prezziAttuali[asset.ticker] : undefined
                        const dev = s.tipo === 'storico' ? quote?.changeFromHigh : quote?.changeFromMonth
                        return (
                          <li key={s.id} className="text-xs text-red-700">
                            <strong>{asset?.nome || asset?.descrizione || asset?.ticker}</strong>
                            {' — '}{s.tipo === 'storico' ? 'dal massimo' : 'nel mese'}: {dev != null ? `${dev.toFixed(1)}%` : '–'} (soglia {s.soglia_pct}%)
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )
              })()}

              {/* Banner promemoria: mese concluso non ancora registrato */}
              {(() => {
                const { mese: meseTarget, anno: annoTarget } = meseDaRegistrare()
                const registrato = annoTarget === anno && portafoglioStorico.some(r => r.mese === meseTarget)
                if (registrato || bannerChiusuraDismissed) return null
                return (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 relative flex items-center justify-between gap-3 flex-wrap">
                    <button
                      onClick={() => setBannerChiusuraDismissed(true)}
                      aria-label="Chiudi avviso"
                      className="absolute top-3 right-3 text-amber-400 hover:text-amber-600 text-sm leading-none"
                    >
                      ✕
                    </button>
                    <span className="text-sm text-amber-800 pr-6">
                      📅 Il mese di <strong>{MESI_LABEL[meseTarget]}</strong> {annoTarget !== anno ? annoTarget : ''} è concluso ma non ancora registrato: lo storico prezzi non sarà valorizzato correttamente finché non lo registri.
                    </span>
                    <button
                      onClick={() => setShowStorico(true)}
                      className="text-xs font-medium text-amber-700 underline shrink-0"
                    >
                      Vai a Storico prezzi →
                    </button>
                  </div>
                )
              })()}

              {/* KPI */}
              {(() => {
                const hasPrezzi = Object.keys(prezziAttuali).length > 0
                const pctPlusMinus = valoreCaricoTotale > 0 ? (plusminus / valoreCaricoTotale) * 100 : 0
                const pill = (txt: string, cls: string) => <span className={`inline-flex rounded-full text-[11px] font-semibold px-2 py-0.5 ${cls}`}>{txt}</span>
                return (
                  <div className="grid gap-2 sm:gap-4 grid-cols-2 xl:grid-cols-4">
                    <KpiCard variant="compact" label="Valore di carico" color="#4a6fa1" delta={null}
                      value={fmtK(valoreCaricoTotale)} badge={pill(`${portafoglio.length} asset`, 'bg-blue-50 text-blue-700')} />
                    <KpiCard variant="compact" label="Valore attuale" color="#3f6b4f" delta={null}
                      value={hasPrezzi ? fmtK(valoreAttualeTotale) : '–'}
                      badge={pill(hasPrezzi ? `${pctPlusMinus >= 0 ? '+' : ''}${pctPlusMinus.toFixed(1)}% vs carico` : 'In attesa di quotazioni', 'bg-surface-100 text-gray-600')} />
                    <KpiCard variant="compact" label="Plus/Minus latente"
                      color={!hasPrezzi ? '#9ca3af' : plusminus >= 0 ? '#3f6b4f' : '#c0504d'}
                      tone={!hasPrezzi ? 'neutral' : plusminus >= 0 ? 'positive' : 'negative'} delta={null}
                      value={hasPrezzi ? fmtK(plusminus) : '–'}
                      badge={pill(hasPrezzi ? `${pctPlusMinus >= 0 ? '+' : ''}${pctPlusMinus.toFixed(1)}% sul capitale` : 'Nessuna quotazione',
                        !hasPrezzi ? 'bg-surface-100 text-gray-600' : plusminus >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600')} />
                    <KpiCard variant="compact" label="Asset" color="#6b7280" delta={null}
                      value={portafoglio.length.toString()} badge={pill(`${assetClasses.length || 1} asset class`, 'bg-surface-100 text-gray-600')}
                      minis={allocazioneClasse.length > 1 ? allocazioneClasse.map(d => ({ label: d.name, value: fmtK(d.value) })) : undefined} />
                  </div>
                )
              })()}

              {/* Banner: asset con data acquisto più avanti dei dati mensili caricati.
                  Non è un errore — il capitale investito si aggiornerà da solo appena
                  liquidità/movimenti raggiungono quel mese. */}
              {(() => {
                const mesiConDati = new Set([...movimenti.map(m => m.mese), ...liquidita.map(l => l.mese)])
                const ultimoMeseConDati = MESI.filter(m => mesiConDati.has(m)).pop()
                if (!ultimoMeseConDati) return null
                const chiaveUltimo = anno * 12 + MESI.indexOf(ultimoMeseConDati)
                const assetInAnticipo = portafoglioRighe.filter(a => {
                  const d = parseDataIt(a.data_acquisto)
                  if (!d) return false
                  const chiaveAcquisto = d.getFullYear() * 12 + d.getMonth()
                  return chiaveAcquisto > chiaveUltimo
                })
                if (assetInAnticipo.length === 0) return null
                return (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                    <strong>{assetInAnticipo.length} asset</strong> {assetInAnticipo.length === 1 ? 'ha' : 'hanno'} una data di acquisto ({assetInAnticipo.map(a => a.nome || a.asset).join(', ')}) successiva
                    all&apos;ultimo mese con dati di liquidità/movimenti caricati ({ultimoMeseConDati}). Il capitale investito nel grafico &quot;Andamento patrimonio&quot; si aggiornerà
                    automaticamente non appena sincronizzi i mesi successivi.
                  </div>
                )
              })()}

              {/* Tabella asset con gestione soglie integrata */}
              <div className="card p-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 pb-3">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <p className="num-display text-sm font-semibold text-gray-900">Anagrafica portafoglio</p>
                    <InfoSoglieModal />
                    <button onClick={fetchPrezziAttuali} disabled={loadingPrezzi} className="btn-primary text-xs px-3 py-1.5">
                      {loadingPrezzi ? '⟳ Caricamento…' : '↻ Aggiorna prezzi'}
                    </button>
                    {Object.keys(prezziAttuali).length > 0 && (
                      <span className="text-xs text-green-600">✓ {Object.keys(prezziAttuali).length} aggiornati</span>
                    )}
                    {(() => {
                      const { mese: meseTarget, anno: annoTarget } = meseDaRegistrare()
                      const chiusuraMancante = !(annoTarget === anno && portafoglioStorico.some(r => r.mese === meseTarget))
                      return (
                        <button onClick={() => setShowStorico(true)} className="relative inline-flex items-center rounded-lg border border-accent2-100 bg-accent2-50 px-3 py-1.5 text-xs font-semibold text-accent2-700 hover:bg-accent2-100 transition-colors" title="Prezzi mensili e chiusura del mese">
                          Storico prezzi
                          {chiusuraMancante && <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 border-2 border-white" />}
                        </button>
                      )
                    })()}
                  </div>
                  {!showSoglieForm ? (
                    <button onClick={() => setShowSoglieForm(true)} className="text-xs text-brand-600 font-medium">
                      ✎ Modifica soglie
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button onClick={() => setShowSoglieForm(false)} className="text-xs text-gray-400 font-medium">
                        Annulla
                      </button>
                      <button onClick={async () => { await saveSoglie(); setShowSoglieForm(false) }} disabled={savingSoglie} className="btn-primary text-xs">
                        {savingSoglie ? 'Salvataggio…' : 'Salva soglie'}
                      </button>
                    </div>
                  )}
                </div>

                {showSoglieForm && (
                  <div className="mx-4 mt-3 flex flex-wrap items-end gap-3 p-3 bg-surface-50 rounded-lg">
                    <p className="text-[10px] text-gray-400 w-full">
                      Notifica in app quando lo scostamento dal massimo o dal mese scende sotto la soglia (es. 10% → notifica a -10% o peggio). Le percentuali si intendono sempre come ribasso. Sono solo notifiche: gli importi da investire sui ribassi si configurano nel Piano di accumulo (scheda Accumulo). Per gli asset nel piano la soglia dal massimo è sostituita dalle sue tranche (colonna Max % = Piano); resta la soglia mensile, che è solo un avviso.
                    </p>
                    <div>
                      <label className="text-[10px] text-gray-400 block mb-1">Soglia da massimo (%)</label>
                      <input type="number" min={0} step={0.5} value={globalSogliaMax}
                        onChange={e => setGlobalSogliaMax(Number(e.target.value))} className="input w-24 text-sm" />
                    </div>
                    <div>
                      <label className="text-[10px] text-gray-400 block mb-1">Soglia mensile (%)</label>
                      <input type="number" min={0} step={0.5} value={globalSogliaMese}
                        onChange={e => setGlobalSogliaMese(Number(e.target.value))} className="input w-24 text-sm" />
                    </div>
                    <button onClick={applicaSoglieATutti} className="btn-secondary text-xs">Applica a tutti gli asset</button>
                  </div>
                )}

                {assetDettaglio && (
                  <AssetDettaglioModal
                    asset={assetDettaglio}
                    prezzoAttuale={assetDettaglio.ticker && prezziAttuali[assetDettaglio.ticker] ? prezziAttuali[assetDettaglio.ticker].price : null}
                    onClose={() => setAssetDettaglio(null)}
                  />
                )}

                {/* Smartphone: righe compatte, il tocco apre il dettaglio con le soglie */}
                <ul className="sm:hidden mt-3 divide-y divide-surface-100 border-t border-surface-100">
                  {portafoglio.map((a, i) => {
                    const r = riga(a)
                    return (
                      <li key={i}>
                        <button type="button" onClick={() => setSchedaMobile(i)}
                          className={`w-full text-left px-4 py-3 flex items-start justify-between gap-3 active:bg-surface-50 ${r.inBreach ? 'bg-red-50/70 shadow-[inset_3px_0_0_0_#dc2626]' : ''}`}>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-gray-800">{a.nome || a.descrizione}</span>
                            <span className="block mt-0.5 text-[11px] text-gray-400">
                              {a.ticker || a.asset}{r.dalMax != null && <> · da massimo {r.dalMax.toFixed(1)}%</>}
                            </span>
                          </span>
                          <span className="shrink-0 text-right tabular-nums">
                            <span className="block text-sm font-semibold text-gray-900">{r.valAtt != null ? fmtK(r.valAtt) : '–'}</span>
                            {r.pm != null && <span className={`block text-[11px] font-medium ${r.pm >= 0 ? 'text-green-700' : 'text-red-600'}`}>{r.pm >= 0 ? '+' : ''}{fmtK(r.pm)}</span>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {schedaMobile != null && portafoglio[schedaMobile] && (() => {
                  const a = portafoglio[schedaMobile]
                  const r = riga(a)
                  const pct = (v: number | null | undefined) => v != null ? `${v.toFixed(1)}%` : '–'
                  const soglia = (tipo: 'storico' | 'mensile') => {
                    const x = soglie.find(s => s.portafoglio_id === a.id && s.tipo === tipo)
                    return x?.attivo ? `${x.soglia_pct}%` : '–'
                  }
                  const base = { massimo: globalSogliaMax, mensile: globalSogliaMese, attivo: true, accumulo: true }
                  const bozza = (a.id && draftSoglie[a.id]) || base
                  const modifica = (campo: 'massimo' | 'mensile', v: number) =>
                    setDraftSoglie(prev => ({ ...prev, [a.id!]: { ...(prev[a.id!] ?? base), [campo]: v } }))
                  const inPiano = !!a.id && idPiano.has(a.id)
                  const righe = [
                    ['Quantità', r.qta.toLocaleString('it-IT', { maximumFractionDigits: 4 })],
                    ['Valore di carico', fmtK(r.valCarico)],
                    ['Valore attuale', r.valAtt != null ? fmtK(r.valAtt) : '–'],
                    ['Plus/minus', r.pm != null ? `${fmtK(r.pm)} (${pct(r.valCarico > 0 ? r.pm / r.valCarico * 100 : null)})` : '–'],
                    ['Da massimo', pct(r.dalMax)],
                    ['Variazione mese', pct(r.mese)],
                    ['Classe', a.classe_rischio ? CLASSE_LABEL[a.classe_rischio] : '–'],
                    ['Soglia dal massimo', inPiano ? 'Gestita dal Piano' : soglia('storico')],
                    ['Soglia mensile', soglia('mensile')],
                  ]
                  return (
                    <Drawer open onClose={() => { setSchedaMobile(null); setShowSoglieForm(false) }} variant="center"
                      title={a.nome || a.descrizione || a.asset} subtitle={[a.ticker, a.isin].filter(Boolean).join(' · ')} closeOnBlankClick={false}>
                      <dl>
                        {righe.map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-3 py-2 border-b border-surface-100 text-sm">
                            <dt className="text-gray-500">{k}</dt><dd className="font-medium text-gray-900 text-right tabular-nums">{v}</dd>
                          </div>
                        ))}
                      </dl>
                      {showSoglieForm && a.id ? (
                        <div className="mt-4 space-y-3">
                          <div className="grid grid-cols-2 gap-3">
                            {!inPiano && <label className="text-xs text-gray-500">Dal massimo %
                              <input type="number" min={0} step={0.5} className="input mt-1" value={bozza.massimo} onChange={e => modifica('massimo', Number(e.target.value))} />
                            </label>}
                            <label className="text-xs text-gray-500">Mensile %
                              <input type="number" min={0} step={0.5} className="input mt-1" value={bozza.mensile} onChange={e => modifica('mensile', Number(e.target.value))} />
                            </label>
                          </div>
                          <button type="button" disabled={savingSoglie} className="btn-primary w-full"
                            onClick={async () => { await saveSoglie(); setShowSoglieForm(false) }}>
                            {savingSoglie ? 'Salvataggio…' : 'Salva soglie'}
                          </button>
                        </div>
                      ) : (
                        <div className="mt-4 flex gap-2">
                          {a.id && <button type="button" className="btn-secondary flex-1" onClick={() => setShowSoglieForm(true)}>Modifica soglie</button>}
                          <button type="button" className="btn-secondary flex-1" onClick={() => { setSchedaMobile(null); setAssetDettaglio(a) }}>Movimenti</button>
                        </div>
                      )}
                    </Drawer>
                  )
                })()}

                <div className="hidden sm:block border-t border-surface-100 mt-3 overflow-x-auto">
                  <table className="m-cards w-full text-xs">
                    <thead>
                      <tr>
                        <th className={`${ANAG_TH} text-left pl-4`}>Asset</th>
                        <th className={`${ANAG_TH} text-right`}>Qtà</th>
                        <th className={`${ANAG_TH} text-center`}>Da massimo</th>
                        <th className={`${ANAG_TH} text-center`}>Var. mese</th>
                        <th className={`${ANAG_TH} text-right`}>Carico</th>
                        <th className={`${ANAG_TH} text-right`}>Attuale</th>
                        <th className={`${ANAG_TH} text-right`}>+/–</th>
                        <th className={`${ANAG_TH} text-center`}>Classe</th>
                        <th className={`${ANAG_TH} text-center w-14 !bg-amber-50/60`} title="Soglia di scostamento dal massimo storico — modificabile dall'app">Max %</th>
                        <th className={`${ANAG_TH} text-center w-14 pr-4 !bg-amber-50/60`} title="Soglia di scostamento dal massimo mensile — modificabile dall'app">Mese %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {portafoglio.map((a, i) => {
                        const { quantita: qtaAttuale, prezzoCarico } = statoAttuale(a)
                        const quote = a.ticker ? prezziAttuali[a.ticker] : undefined
                        const prezzoAtt = quote ? quote.price : null
                        const valCarico = prezzoCarico * qtaAttuale
                        const valAtt = prezzoAtt ? prezzoAtt * qtaAttuale : null
                        const pm = valAtt ? valAtt - valCarico : null
                        const breachAsset = soglie.filter(x => x.in_breach && x.portafoglio_id === a.id)
                        const inBreach = breachAsset.length > 0
                        const pmPct = pm && valCarico > 0 ? (pm / valCarico * 100).toFixed(1) : null
                        const highDev = quote?.changeFromHigh ?? null
                        const highT = highDev != null ? Math.min(Math.abs(highDev) / HIGH_DEVIATION_SCALE_MAX, 1) : 0
                        const highBg = highDev != null ? interpolateColor(HEAT_COLORS.amber.light, HEAT_COLORS.amber.dark, highT) : undefined
                        const highText = highDev != null ? (highT > 0.5 ? HEAT_COLORS.amber.textDark : HEAT_COLORS.amber.textLight) : undefined
                        const dSoglia = a.id ? draftSoglie[a.id] : undefined
                        const sMaxSaved = a.id ? soglie.find(s => s.portafoglio_id === a.id && s.tipo === 'storico') : undefined
                        const sMeseSaved = a.id ? soglie.find(s => s.portafoglio_id === a.id && s.tipo === 'mensile') : undefined
                        return (
                          <tr key={i} className={`border-b border-surface-100 last:border-b-0 transition-colors ${inBreach ? 'bg-red-50/70 shadow-[inset_3px_0_0_0_#dc2626]' : 'hover:bg-surface-50'}`}>
                            <td className="pl-4 pr-2 py-2.5 w-[28%] max-w-0">
                              <p
                                className={`text-xs font-medium text-gray-800 cursor-pointer hover:text-brand-600 ${expandedAssetRow === i ? 'whitespace-normal break-words' : 'truncate'}`}
                                title={a.nome || a.descrizione}
                                onClick={() => setExpandedAssetRow(expandedAssetRow === i ? null : i)}
                              >
                                {a.nome || a.descrizione}
                              </p>
                              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-gray-400 min-w-0">
                                <span className="shrink-0 rounded-full bg-surface-100 text-gray-600 px-1.5 py-px text-[10px]">{a.asset}</span>
                                {(a.ticker || a.isin) && <span className="font-mono truncate" title={[a.ticker, a.isin].filter(Boolean).join(' · ')}>{[a.ticker, a.isin].filter(Boolean).join(' · ')}</span>}
                                {a.righe.length > 1 ? (
                                  <button
                                    type="button"
                                    onClick={() => setAssetDettaglio(a)}
                                    title="Vedi il dettaglio per conto"
                                    className="shrink-0 text-[10px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-1.5 py-px rounded-full transition-colors"
                                  >
                                    {a.righe.length} conti ›
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setAssetDettaglio(a)}
                                    title="Dettaglio e ultimi movimenti"
                                    className="shrink-0 text-[10px] text-gray-400 hover:text-brand-600 underline decoration-dotted underline-offset-2"
                                  >
                                    dettaglio
                                  </button>
                                )}
                                {inBreach && <span title={breachAsset.map(x => `${x.tipo === 'mensile' ? 'nel mese' : 'dal massimo'} (soglia ${x.soglia_pct}%)`).join(', ')} className="shrink-0 text-[10px] font-medium text-red-700 bg-red-100 px-1.5 py-px rounded-full">soglia</span>}
                              </p>
                            </td>
                            <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{qtaAttuale.toLocaleString('it-IT', { maximumFractionDigits: 4 })}</td>
                            <td className="px-2 py-2.5 text-center">
                              {quote?.changeFromHigh != null ? (
                                <span
                                  className="inline-block min-w-12 px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums"
                                  style={{ backgroundColor: highBg, color: highText }}
                                  title="Variazione dal massimo a 52 settimane"
                                >
                                  {quote.changeFromHigh.toFixed(1)}%
                                </span>
                              ) : <span className="text-gray-300">–</span>}
                            </td>
                            <td className="px-2 py-2.5 text-center">
                              {quote?.changeFromMonth != null ? (
                                <span
                                  className={`inline-block px-1.5 py-0.5 rounded-md text-[11px] font-medium tabular-nums whitespace-nowrap ${quote.changeFromMonth >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}
                                  title="Variazione rispetto a circa 30 giorni fa"
                                >
                                  {quote.changeFromMonth >= 0 ? '▲' : '▼'} {Math.abs(quote.changeFromMonth).toFixed(1)}%
                                </span>
                              ) : <span className="text-gray-300">–</span>}
                            </td>
                            <td className="px-2 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">{fmtK(valCarico)}</td>
                            <td className="px-2 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">
                              {valAtt ? fmtK(valAtt) : <span className="text-gray-300">–</span>}
                            </td>
                            <td className={`px-2 py-2.5 text-right font-medium tabular-nums whitespace-nowrap ${pm ? (pm >= 0 ? 'text-green-700' : 'text-red-600') : ''}`}>
                              {pm ? (
                                <>
                                  {pm >= 0 ? '+' : ''}{fmtK(pm)}
                                  <span className="block text-[10px] font-normal opacity-80">{pmPct}%</span>
                                </>
                              ) : <span className="text-gray-300">–</span>}
                            </td>
                            <td className="px-2 py-2.5 text-center">
                              {a.classe_rischio ? (
                                <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium ${CLASSE_BADGE[a.classe_rischio]}`}>
                                  {CLASSE_LABEL[a.classe_rischio]}
                                </span>
                              ) : <span className="text-gray-300">–</span>}
                              {a.svincolato && <span className="block mt-0.5 text-[10px] font-medium text-brand-700">svincolato</span>}
                            </td>
                            <td className="px-1 py-2.5 text-center bg-amber-50/40">
                              {a.id && idPiano.has(a.id) ? (
                                <span className="inline-block px-1.5 py-0.5 rounded-full bg-brand-50 text-brand-700 ring-1 ring-brand-100 text-[10px] font-medium whitespace-nowrap" title="La soglia dal massimo è gestita dalle tranche del Piano di accumulo">Piano</span>
                              ) : showSoglieForm && a.id ? (
                                <div className="flex items-center justify-center gap-1">
                                  <input type="number" min={0} step={0.5}
                                    value={dSoglia?.massimo ?? globalSogliaMax}
                                    onChange={e => setDraftSoglie(prev => ({ ...prev, [a.id!]: { ...(prev[a.id!] ?? { massimo: globalSogliaMax, mensile: globalSogliaMese, attivo: true, accumulo: true }), massimo: Number(e.target.value) } }))}
                                    className="w-11 border border-surface-200 rounded-md px-1 py-1 text-xs text-right focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent" />
                                  <input type="checkbox" title="Soglia attiva" checked={dSoglia?.attivo ?? true}
                                    onChange={e => setDraftSoglie(prev => ({ ...prev, [a.id!]: { ...(prev[a.id!] ?? { massimo: globalSogliaMax, mensile: globalSogliaMese, attivo: true, accumulo: true }), attivo: e.target.checked } }))} />
                                </div>
                              ) : (
                                <span className="text-xs tabular-nums text-gray-500">
                                  {sMaxSaved && sMaxSaved.attivo ? `${sMaxSaved.soglia_pct}%` : <span className="text-gray-300">–</span>}
                                </span>
                              )}
                            </td>
                            <td className="pl-1 pr-4 py-2.5 text-center bg-amber-50/40">
                              {showSoglieForm && a.id ? (
                                <input type="number" min={0} step={0.5}
                                  value={dSoglia?.mensile ?? globalSogliaMese}
                                  onChange={e => setDraftSoglie(prev => ({ ...prev, [a.id!]: { ...(prev[a.id!] ?? { massimo: globalSogliaMax, mensile: globalSogliaMese, attivo: true, accumulo: true }), mensile: Number(e.target.value) } }))}
                                  className="w-11 border border-surface-200 rounded-md px-1 py-1 text-xs text-right focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent" />
                              ) : (
                                <span className="text-xs tabular-nums text-gray-500">
                                  {sMeseSaved && sMeseSaved.attivo ? `${sMeseSaved.soglia_pct}%` : <span className="text-gray-300">–</span>}
                                </span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>


              {/* Grafici allocazione portafoglio — i 3 sulla stessa riga */}
              {assetValori.length > 0 && (
                <div className="card p-4">
                  <p className="num-display text-sm font-semibold text-gray-900 mb-3">Allocazione portafoglio</p>
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div>
                      <p className="text-xs text-gray-400 mb-1">Per classe di rischio</p>
                      <ResponsiveContainer width="100%" height={mobile ? 300 : 220}>
                        <PieChart>
                          <Pie
                            data={allocazioneClasse}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={50}
                            outerRadius={80}
                            paddingAngle={2}
                          >
                            {allocazioneClasse.map((d, i) => (
                              <Cell key={i} fill={d.color} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(v: number) => fmtK(v)} />
                          <Legend content={<ChartLegend />} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 mb-1">Peso % per asset</p>
                      <ResponsiveContainer width="100%" height={mobile ? 300 : 220}>
                        <BarChart data={pesoAsset} layout="vertical" margin={{ left: 8, right: 16 }}>
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e4e7d8" />
                          <XAxis type="number" tickFormatter={v => `${v.toFixed(0)}%`} fontSize={10} />
                          <YAxis type="category" dataKey="nome" width={90} fontSize={10}
                            tickFormatter={v => (v.length > 14 ? v.slice(0, 14) + '…' : v)} />
                          <Tooltip formatter={(v: number) => `${v.toFixed(1)}%`} />
                          <Bar dataKey="peso" radius={[0, 4, 4, 0]}>
                            {pesoAsset.map((d, i) => (
                              <Cell key={i} fill={CLASSE_COLOR[d.classe]} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 mb-1">Per categoria</p>
                      {!usaValoreMonetario && (
                        <p className="text-[10px] text-gray-400 mb-1">Conteggio per numero di asset</p>
                      )}
                      <ResponsiveContainer width="100%" height={mobile ? 300 : 220}>
                        <PieChart>
                          <Pie data={piePortafoglio} dataKey="value" nameKey="name" cx="50%" cy="45%"
                            outerRadius={65} innerRadius={32}
                            label={({ percent }) => percent > 0.05 ? `${(percent * 100).toFixed(0)}%` : ''} labelLine={false}>
                            {piePortafoglio.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                          </Pie>
                          <Tooltip formatter={(v: number) => usaValoreMonetario ? fmtK(v) : `${v} asset`} />
                          <Legend content={<ChartLegend />} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              )}



              {/* Storico prezzi: popup (si usa una volta al mese) */}
              <Drawer open={showStorico} onClose={() => setShowStorico(false)} variant="center" size="xl"
                title={`Storico prezzi ${anno}`} subtitle="Prezzi mensili e chiusura del mese">
              {showStorico && <div className="overflow-x-auto">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <p className="text-xs text-gray-400 pt-1">
                    Prezzi a fine mese · colore = variazione % rispetto al mese precedente
                  </p>
                  {(() => {
                    const { mese: meseTarget, anno: annoTarget } = meseDaRegistrare()
                    const registrato = annoTarget === anno && portafoglioStorico.some(r => r.mese === meseTarget)
                    return (
                      <div className={`rounded-lg px-3 py-2 flex items-center gap-3 flex-wrap ${registrato ? 'bg-surface-50' : 'bg-amber-50 border border-amber-200'}`}>
                        <span className="text-xs text-gray-600">
                          📅 Chiusura <strong>{MESI_LABEL[meseTarget]}</strong>{annoTarget !== anno ? ` ${annoTarget}` : ''}
                        </span>
                        <button
                          onClick={salvaSnapshotFineMese}
                          disabled={savingSnapshot}
                          className="btn-primary text-xs px-3 py-1.5"
                        >
                          {savingSnapshot ? '⟳ Salvataggio…' : registrato ? '💾 Aggiorna registrazione' : '💾 Registra chiusura'}
                        </button>
                        {snapshotSalvato != null ? (
                          <span className="text-xs text-green-600">✓ Salvato per {snapshotSalvato} asset</span>
                        ) : registrato ? (
                          <span className="text-xs text-gray-400">✓ Già registrato</span>
                        ) : null}
                      </div>
                    )
                  })()}
                </div>
                {(() => {
                  const assetAttiviStorico = portafoglio.filter(a => a.id && a.ticker)

                  const prezziPerAsset = new Map<string, Record<string, number>>()
                  for (const r of portafoglioStorico) {
                    if (!prezziPerAsset.has(r.portafoglio_id)) prezziPerAsset.set(r.portafoglio_id, {})
                    prezziPerAsset.get(r.portafoglio_id)![r.mese] = r.prezzo
                  }

                  let maxAbsPct = 0
                  const variazioniPerAsset = new Map<string, Record<string, number | null>>()
                  for (const a of assetAttiviStorico) {
                    if (!a.id) continue
                    const prezzi = prezziPerAsset.get(a.id) ?? {}
                    const rowVar: Record<string, number | null> = {}
                    let prezzoPrec: number | null = null
                    for (const m of MESI) {
                      const p = prezzi[m]
                      if (p != null && prezzoPrec != null && prezzoPrec !== 0) {
                        const pct = ((p - prezzoPrec) / prezzoPrec) * 100
                        rowVar[m] = pct
                        maxAbsPct = Math.max(maxAbsPct, Math.abs(pct))
                      } else {
                        rowVar[m] = null
                      }
                      if (p != null) prezzoPrec = p
                    }
                    variazioniPerAsset.set(a.id, rowVar)
                  }

                  if (assetAttiviStorico.length === 0) {
                    return <p className="text-xs text-gray-400">Nessun asset attivo in portafoglio.</p>
                  }

                  return (
                    <table className="m-cards min-w-full text-xs border-collapse">
                      <thead>
                        <tr>
                          <th className="text-left px-3 py-2 text-gray-400 font-semibold uppercase tracking-wide sticky left-0 bg-white z-10">
                            Asset
                          </th>
                          {MESI.map(m => (
                            <th key={m} className="text-right px-3 py-2 text-gray-400 font-semibold uppercase tracking-wide">
                              {MESI_LABEL[m]}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {assetAttiviStorico.map(a => {
                          if (!a.id) return null
                          const prezzi = prezziPerAsset.get(a.id) ?? {}
                          const rowVar = variazioniPerAsset.get(a.id) ?? {}
                          return (
                            <tr key={a.id}>
                              <td className="px-3 py-1.5 sticky left-0 z-10 bg-white align-top border-b border-surface-200/50">
                                <div className={storicoNomeEsteso === a.id ? 'w-56' : 'w-36'}>
                                  <p
                                    className={`text-gray-700 font-medium cursor-pointer hover:text-brand-600 ${storicoNomeEsteso === a.id ? 'whitespace-normal break-words' : 'truncate'}`}
                                    title={storicoNomeEsteso === a.id ? 'Clicca per ridurre' : (a.nome || a.ticker)}
                                    onClick={() => setStoricoNomeEsteso(storicoNomeEsteso === a.id ? null : a.id!)}
                                  >
                                    {a.nome || a.ticker}
                                  </p>
                                  {(a.ticker || a.isin) && (
                                    <p className="text-[10px] font-mono text-gray-400 truncate" title={[a.ticker, a.isin].filter(Boolean).join(' · ')}>
                                      {[a.ticker, a.isin].filter(Boolean).join(' · ')}
                                    </p>
                                  )}
                                </div>
                              </td>
                              {MESI.map(m => {
                                const prezzo = prezzi[m]
                                if (prezzo == null) {
                                  return (
                                    <td key={m} className="px-3 py-1.5 text-right text-gray-300 border-b border-surface-200/50">
                                      –
                                    </td>
                                  )
                                }
                                const pct = rowVar[m] ?? 0
                                return (
                                  <HeatmapCell
                                    key={m}
                                    value={Math.abs(pct)}
                                    max={maxAbsPct}
                                    isPositive={pct >= 0}
                                    format={() =>
                                      `€${prezzo.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                                    }
                                  />
                                )
                              })}
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  )
                })()}
              </div>}

              </Drawer>
            </>
          )}
        </div>
    </>
  )
}
