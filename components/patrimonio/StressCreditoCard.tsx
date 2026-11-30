// components/patrimonio/StressCreditoCard.tsx
// Monitoraggio dello stress sul credito (indice HYG/IEF invertito): card in Patrimonio,
// popup con grafico a 1 anno, soglie di alert e toggle on/off.
'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { Sparkline } from '@/components/ui/KpiCard'
import InfoBox from '@/components/ui/InfoBox'
import Drawer from '@/components/ui/Drawer'
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, ReferenceLine } from 'recharts'
import { SOGLIE_DEFAULT, type StressCredito, type StatoStress } from '@/lib/stressCredito'

interface Settings {
  attivo: boolean
  soglia_sett_pct: number | null
  soglia_mese_pct: number | null
  soglia_sett_giu_pct: number | null
  soglia_mese_giu_pct: number | null
  soglia_minimo_pct: number | null
  soglia_massimo_pct: number | null
}

const SETTINGS_DEFAULT: Settings = {
  attivo: false,
  soglia_sett_pct: SOGLIE_DEFAULT.sett,
  soglia_mese_pct: SOGLIE_DEFAULT.mese,
  soglia_sett_giu_pct: null,
  soglia_mese_giu_pct: null,
  soglia_minimo_pct: SOGLIE_DEFAULT.dalMinimo,
  soglia_massimo_pct: SOGLIE_DEFAULT.dalMassimo,
}

const STATO: Record<StatoStress, { label: string; pill: string; colore: string }> = {
  calmo: { label: 'Calmo', pill: 'bg-green-50 text-green-700', colore: '#3f6b4f' },
  attenzione: { label: 'Attenzione', pill: 'bg-amber-50 text-amber-700', colore: '#c98a1b' },
  stress: { label: 'Stress', pill: 'bg-red-50 text-red-700', colore: '#b3261e' },
}

const num = (n: number, d = 1) => n.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d })
const pct = (n: number | null) => (n == null ? 'N/D' : `${n >= 0 ? '+' : '−'}${num(Math.abs(n))}%`)
const freccia = (n: number | null) => (n == null ? '' : n > 0.05 ? '▲ ' : n < -0.05 ? '▼ ' : '')
/** Stress in aumento = rosso, in calo = verde (al contrario di un normale prezzo). */
const pillVar = (n: number | null) =>
  n == null ? 'bg-surface-100 text-gray-400' : n > 0.05 ? 'bg-red-50 text-red-700' : n < -0.05 ? 'bg-green-50 text-green-700' : 'bg-surface-100 text-gray-500'

function InfoStress() {
  return (
    <InfoBox title="Stress sul credito: a cosa serve">
      <p>
        Misura quanto il mercato del credito rischioso (obbligazioni high yield USA) sta soffrendo rispetto ai
        Treasury. È lo specchio del rapporto <strong>HYG / IEF</strong>: una variazione di −1,7% del rapporto diventa +1,7% di stress. <strong>Sale</strong> quando il credito va in stress (▲ rosso), scende quando si
        rilassa (▼ verde), nello stesso verso dello spread ICE BofA su FRED. Si basa sui rendimenti totali (dividendi inclusi),
        quindi può differire di qualche decimo dal rapporto HYG/IEF a soli prezzi che vedi su TradingView.
        Le variazioni a 1 settimana e 1 mese sono sugli ultimi 7 e 30 giorni di calendario.
      </p>
      <p>
        Di solito si muove in <strong>senso opposto all&apos;azionario</strong> e spesso lo anticipa: può aiutarti a capire
        quando pianificare gli acquisti. 100 = ultima chiusura dell&apos;anno precedente.
      </p>
      <p>
        <strong>Stato</strong>: distanza dal minimo degli ultimi 12 mesi (Calmo &lt; 2%, Attenzione 2–5%, Stress &gt; 5%).
        Gli alert scattano solo quando superi una soglia e si riarmano al rientro. Per settimana e mese puoi impostare{' '}
        <strong>entrambe</strong> le soglie (sale oltre + / scende oltre −) oppure <strong>una sola</strong>. Con il monitoraggio attivo, il valore
        dello stress (con le variazioni) viene aggiunto anche alla mail degli alert sul portafoglio.
      </p>
      <p className="text-amber-700">
        Se non conosci questo indicatore o non sai come usarlo, ignoralo: da solo non è un segnale di
        acquisto o di vendita, è un dato indicativo e non un consiglio di investimento.
      </p>
    </InfoBox>
  )
}

export default function StressCreditoCard() {
  const supabase = createClient()
  const [userId, setUserId] = useState<string | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [dati, setDati] = useState<StressCredito | null | 'errore'>(null)
  const [aperto, setAperto] = useState(false)
  const [bozza, setBozza] = useState<Settings>(SETTINGS_DEFAULT)
  const [salvataggio, setSalvataggio] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)

  // Impostazioni dell'utente
  useEffect(() => {
    let annullato = false
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || annullato) return
      setUserId(user.id)
      const { data } = await supabase.from('stress_credito_settings')
        .select('attivo, soglia_sett_pct, soglia_mese_pct, soglia_sett_giu_pct, soglia_mese_giu_pct, soglia_minimo_pct, soglia_massimo_pct')
        .eq('user_id', user.id).maybeSingle()
      if (annullato) return
      // Se la tabella non esiste ancora (migration non eseguita) resta tutto spento
      const s = (data as Settings | null) ?? SETTINGS_DEFAULT
      setSettings(s)
      setBozza(s)
    })()
    return () => { annullato = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Dati di mercato: solo se il monitoraggio è attivo
  useEffect(() => {
    if (!settings?.attivo) return
    let annullato = false
    fetch('/api/stress-credito')
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(j => { if (!annullato) setDati(j as StressCredito) })
      .catch(() => { if (!annullato) setDati('errore') })
    return () => { annullato = true }
  }, [settings?.attivo])

  async function salva(nuove: Settings) {
    if (!userId) return
    setSalvataggio(true)
    setErrore(null)
    const attivazione = nuove.attivo && !settings?.attivo
    const { error } = await supabase.from('stress_credito_settings').upsert({
      user_id: userId,
      attivo: nuove.attivo,
      soglia_sett_pct: nuove.soglia_sett_pct,
      soglia_mese_pct: nuove.soglia_mese_pct,
      soglia_sett_giu_pct: nuove.soglia_sett_giu_pct,
      soglia_mese_giu_pct: nuove.soglia_mese_giu_pct,
      soglia_minimo_pct: nuove.soglia_minimo_pct,
      soglia_massimo_pct: nuove.soglia_massimo_pct,
      ...(attivazione || !nuove.attivo ? { in_breach: false } : {}),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' })
    setSalvataggio(false)
    if (error) { setErrore('Salvataggio non riuscito. La tabella stress_credito_settings esiste su Supabase?'); return }
    setSettings(nuove)
    setBozza(nuove)
  }

  if (!settings) return null

  // ===== Monitoraggio spento: card sobria con invito ad attivarlo =====
  if (!settings.attivo) {
    return (
      <div className="card !p-4 h-full">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-[13px] font-medium text-gray-600">
            <span className="h-2.5 w-2.5 rounded-full bg-gray-300" />Stress credito
          </p>
          <InfoStress />
        </div>
        <p className="mt-2 text-[12px] text-gray-500 leading-snug">
          Indicatore opzionale per seguire lo stress del mercato del credito, utile a pianificare gli acquisti.
        </p>
        <button
          type="button"
          disabled={salvataggio}
          onClick={() => salva({ ...bozza, attivo: true })}
          className="mt-3 inline-flex items-center rounded-lg bg-brand-50 px-3 py-1.5 text-[12px] font-semibold text-brand-700 hover:bg-brand-100 transition-colors disabled:opacity-50"
        >
          Attiva monitoraggio
        </button>
        {errore && <p className="mt-2 text-[11px] text-red-600">{errore}</p>}
      </div>
    )
  }

  // ===== Monitoraggio attivo =====
  const st = dati && dati !== 'errore' ? dati : null
  const stato = st ? STATO[st.stato] : null
  // Linea verticale al cambio d'anno (solo se la finestra di 12 mesi lo attraversa)
  const annoUltimo = st ? Number(st.aggiornatoAl.slice(0, 4)) : 0
  const capodanno = st && st.serie[0].d < `${annoUltimo}-01-01`
    ? st.serie.find(p => p.d >= `${annoUltimo}-01-01`)?.d
    : undefined
  const apri = () => { setBozza(settings); setAperto(true) }

  return (
    <>
      <div
        role="button" tabIndex={0} onClick={apri}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apri() } }}
        className="card !p-4 h-full text-left cursor-pointer hover:border-brand-200 hover:shadow-sm transition-all"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-[13px] font-medium text-gray-600 min-w-0">
            <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: stato?.colore ?? '#9ca3af' }} />
            <span className="truncate">Stress credito</span>
            <span onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}><InfoStress /></span>
          </p>
          <span className={`rounded-full text-[11px] font-semibold px-2 py-0.5 whitespace-nowrap ${stato?.pill ?? 'bg-surface-100 text-gray-400'}`}>
            {dati === 'errore' ? 'N/D' : stato?.label ?? '…'}
          </span>
        </div>

        {dati === 'errore' ? (
          <p className="mt-2 text-[12px] text-gray-500">Dati di mercato non disponibili al momento.</p>
        ) : !st ? (
          <p className="mt-2 text-[12px] text-gray-400">Caricamento…</p>
        ) : (
          <>
            <div className="mt-1.5 flex items-end justify-between gap-3">
              <p className="num-display text-2xl font-semibold leading-none text-gray-900">{num(st.indice)}</p>
              <div className="w-24 pb-0.5"><Sparkline values={st.serie.map(p => p.v)} color={stato!.colore} height={30} /></div>
            </div>
            <div className="mt-2.5 pt-2 border-t border-surface-100 flex flex-wrap gap-x-4 gap-y-1">
              {([['1 sett.', st.var1s], ['1 mese', st.var1m], ['YTD', st.varYtd]] as const).map(([l, v]) => (
                <span key={l} className="inline-flex items-baseline gap-1.5 text-[12px]">
                  <span className="text-gray-500">{l}</span>
                  <span className={`rounded-full px-1.5 py-px text-[10px] font-semibold ${pillVar(v)}`}>{freccia(v)}{pct(v)}</span>
                </span>
              ))}
            </div>
          </>
        )}
      </div>

      <Drawer
        open={aperto}
        onClose={() => setAperto(false)}
        title="Stress sul credito"
        subtitle={st ? `Indice HYG/IEF invertito · aggiornato al ${new Date(st.aggiornatoAl).toLocaleDateString('it-IT')}` : 'Indice HYG/IEF invertito'}
        headerExtra={<InfoStress />}
        closeOnBlankClick={false}
      >
        <div className="space-y-5">
          {st && (
            <>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={st.serie} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <XAxis dataKey="d" tickFormatter={(d: string) => new Date(d).toLocaleDateString('it-IT', { month: 'short' })}
                      tick={{ fontSize: 10, fill: '#9ca3af' }} minTickGap={40} axisLine={false} tickLine={false} />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10, fill: '#9ca3af' }} width={36} axisLine={false} tickLine={false}
                      tickFormatter={(v: number) => num(v, 0)} />
                    <Tooltip
                      formatter={(v: number) => [num(v), 'Indice']}
                      labelFormatter={(d: string) => new Date(d).toLocaleDateString('it-IT')}
                      contentStyle={{ fontSize: 12, borderRadius: 8 }}
                    />
                    <ReferenceLine y={100} stroke="#d1d5db" strokeDasharray="4 4" />
                    {capodanno && (
                      <ReferenceLine
                        x={capodanno} stroke="#9ca3af" strokeDasharray="3 3"
                        label={{ value: String(annoUltimo), position: 'insideTopRight', fontSize: 10, fill: '#9ca3af' }}
                      />
                    )}
                    <Line type="monotone" dataKey="v" stroke={stato!.colore} strokeWidth={1.8} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="-mt-3 text-[11px] text-gray-400">Linea in salita = più stress sul credito (▲ rosso); in discesa = stress che rientra (▼ verde).</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {([
                  ['1 sett. (7 gg)', st.var1s, st.hyIef.var1s],
                  ['1 mese (30 gg)', st.var1m, st.hyIef.var1m],
                  ['Da inizio anno', st.varYtd, st.hyIef.varYtd],
                  ['Dal minimo 12m', st.dalMinimoPct, null],
                  ['Dal massimo 12m', st.dalMassimoPct, null],
                ] as const).map(([l, v, hy]) => (
                  <div key={l} className="rounded-lg bg-surface-50 border border-surface-100 px-3 py-2">
                    <p className="text-[11px] text-gray-500">{l}</p>
                    <p className={`mt-0.5 inline-block rounded-full px-1.5 py-px text-[12px] font-semibold ${pillVar(v)}`}>{freccia(v)}{pct(v)}</p>
                    {hy !== null && <p className="mt-1 text-[10px] text-gray-400 font-mono">HYG/IEF {pct(hy)}</p>}
                  </div>
                ))}
              </div>
            </>
          )}
          {dati === 'errore' && <p className="text-sm text-gray-500">Dati di mercato non disponibili al momento.</p>}

          <div>
            <p className="text-[13px] font-semibold text-gray-900">Alert (mail e app)</p>
            <p className="mt-0.5 text-[12px] text-gray-500">
              Variazione % dell&apos;indice di stress oltre cui ricevere una notifica. Per settimana e mese puoi usare <strong>entrambe</strong> le
              soglie o <strong>una sola</strong>: lascia vuota quella che non ti serve.
            </p>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {([
                ['soglia_sett_pct', '1 settimana · sale oltre', 'es. +2', 0, undefined],
                ['soglia_sett_giu_pct', '1 settimana · scende oltre', 'es. −2', undefined, 0],
                ['soglia_mese_pct', '1 mese · sale oltre', 'es. +4', 0, undefined],
                ['soglia_mese_giu_pct', '1 mese · scende oltre', 'es. −4', undefined, 0],
                ['soglia_minimo_pct', 'Dal minimo annuo (solo positiva)', 'es. +5', 0, undefined],
                ['soglia_massimo_pct', 'Dal massimo annuo (solo negativa)', 'es. −5', undefined, 0],
              ] as const).map(([campo, label, esempio, min, max]) => (
                <label key={campo} className="block text-[12px] text-gray-600">
                  {label}
                  <div className="mt-1 flex items-center gap-1">
                    <input
                      type="number" min={min} max={max} step={0.5} inputMode="decimal" placeholder={esempio}
                      value={bozza[campo] ?? ''}
                      onChange={e => setBozza({ ...bozza, [campo]: e.target.value === '' ? null : Number(e.target.value) })}
                      className="w-full rounded-lg border border-surface-200 px-2 py-1.5 text-[13px] font-mono"
                    />
                    <span className="text-gray-400">%</span>
                  </div>
                </label>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" disabled={salvataggio} onClick={() => salva(bozza)}
                className="rounded-lg bg-brand-700 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-brand-800 disabled:opacity-50">
                Salva soglie
              </button>
              <button type="button" disabled={salvataggio} onClick={() => { salva({ ...bozza, attivo: false }); setAperto(false) }}
                className="rounded-lg border border-surface-200 px-3 py-1.5 text-[12px] font-medium text-gray-600 hover:bg-surface-50 disabled:opacity-50">
                Disattiva monitoraggio
              </button>
            </div>
            {errore && <p className="mt-2 text-[11px] text-red-600">{errore}</p>}
          </div>

          <p className="text-[12px] text-gray-500 leading-relaxed">
            Per un controllo autonomo puoi seguire anche lo spread ICE BofA su TradingView:{' '}
            <span className="font-mono text-gray-700">FRED:BAMLEMHBHYCRPIOAS</span>. Se sale, il credito è in stress.
          </p>
        </div>
      </Drawer>
    </>
  )
}
