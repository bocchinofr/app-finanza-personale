// components/valutazione/ValutazioneInput.tsx
// Input del modulo Analisi azioni: scheda dati per periodo (con incolla da Excel/CSV) e ipotesi di valutazione.
'use client'

import { useState, type ClipboardEvent } from 'react'
import InfoBox from '@/components/ui/InfoBox'
import { IconPlus, IconTrash } from '@/components/ui/Icons'
import {
  CAMPI, Campo, Ipotesi, MULT_SETTORE, MultKey, Periodo, Settore, Soglie, StatMult, fmtN, sogliaQualita,
} from '@/lib/valutazione'

// "1.234,5" · "1,234.5" · "(120)" · "12%" -> numero; vuoto o non valido -> null
export function parseNumero(t: string): number | null {
  let s = t.trim().replace(/\s/g, '').replace(/%$/, '')
  if (!s || s === '-' || s === '—' || s.toUpperCase() === 'N/D') return null
  let neg = false
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1) }
  if (s.startsWith('−')) s = '-' + s.slice(1)
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.')
  if (c >= 0 && p >= 0) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (c >= 0) s = s.replace(',', '.')
  else if (p >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s)
  if (!Number.isFinite(n)) return null
  return neg ? -n : n
}

const oggi = () => new Date().toISOString().slice(0, 10)

// ───────────── scheda dati ─────────────

export function SchedaDati({ periodi, settore, onChange, onImportaSec, importando, avvisi }: {
  periodi: Periodo[]; settore: Settore; onChange: (p: Periodo[]) => void
  onImportaSec: () => void; importando: boolean; avvisi: string[]
}) {
  const [nuovo, setNuovo] = useState<{ anno: string; fine: string; ttm: boolean } | null>(null)
  const campi = CAMPI.filter(c => !c.settori || c.settori.includes(settore))
  const ordinati = [...periodi].sort((a, b) => a.fine.localeCompare(b.fine))
  const valutaBil = ordinati[ordinati.length - 1]?.valuta ?? 'USD'

  const aggiorna = (id: string, f: (p: Periodo) => Periodo) => onChange(periodi.map(p => (p.id === id ? f(p) : p)))
  const imposta = (id: string, c: Campo, n: number | null) => aggiorna(id, p => ({
    ...p,
    valori: { ...p.valori, [c]: n },
    manuali: { ...p.manuali, [c]: true },
    fonte: p.fonte.includes('manuale') || p.fonte.includes('modificato') ? p.fonte : `${p.fonte} (modificato a mano)`,
  }))

  // Incolla da Excel/CSV: righe = voci successive, colonne = periodi successivi, a partire dalla cella scelta
  function incolla(e: ClipboardEvent<HTMLInputElement>, riga: number, col: number) {
    const testo = e.clipboardData.getData('text')
    if (!/[\t\n]/.test(testo.trim())) return
    e.preventDefault()
    const righe = testo.replace(/\r/g, '').split('\n').filter(r => r.length > 0).map(r => r.split('\t'))
    let nuovi = periodi
    righe.forEach((cells, ri) => cells.forEach((cella, ci) => {
      const campo = campi[riga + ri]?.key
      const per = ordinati[col + ci]
      if (!campo || !per) return
      nuovi = nuovi.map(p => (p.id === per.id
        ? { ...p, valori: { ...p.valori, [campo]: parseNumero(cella) }, manuali: { ...p.manuali, [campo]: true } } : p))
    }))
    onChange(nuovi)
  }

  function aggiungi() {
    if (!nuovo) return
    const id = nuovo.ttm ? 'TTM' : `FY${nuovo.anno}`
    if (periodi.some(p => p.id === id)) { setNuovo(null); return }
    const fine = nuovo.ttm ? nuovo.fine : (nuovo.fine || `${nuovo.anno}-12-31`)
    onChange([...periodi, {
      id, etichetta: nuovo.ttm ? `TTM a ${fine}` : `FY${nuovo.anno}`, tipo: nuovo.ttm ? 'TTM' : 'FY', fine, valuta: valutaBil,
      fonte: 'Inserimento manuale', aggiornato: oggi(), valori: {}, manuali: {},
    }])
    setNuovo(null)
  }

  let gruppoPrec = ''
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onImportaSec} disabled={importando} className="btn-primary">{importando ? 'Importo…' : 'Importa da SEC (azioni USA)'}</button>
        <button onClick={() => setNuovo({ anno: String(new Date().getFullYear() - 1), fine: '', ttm: false })} className="btn-secondary inline-flex items-center gap-1"><IconPlus size={14} /> Aggiungi periodo</button>
        <InfoBox title="Come si compila">
          <p>Importi in <strong>milioni</strong> della valuta di bilancio, azioni in milioni, dati per azione in valuta. Lascia vuoto ciò che non hai: resta <strong>N/D</strong> e non viene mai stimato.</p>
          <p>La riga <strong>Capitalizzazione a fine periodo</strong> (prezzo di fine anno × azioni) serve a calcolare i multipli storici: con la SEC si compila da sola, altrimenti la inserisci tu per ogni anno (servono almeno 3 anni).</p>
          <p>Puoi <strong>incollare</strong> da Excel o da una tabella del bilancio: seleziona una cella, incolla, e le righe/colonne si distribuiscono da lì.</p>
          <p>Le celle modificate a mano hanno il bordo verde e restano tali anche se reimporti dalla SEC. Passa il mouse su una cella importata per vedere la voce di origine.</p>
        </InfoBox>
      </div>
      {avvisi.length > 0 && (
        <ul className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 space-y-1">{avvisi.map((a, i) => <li key={i}>{a}</li>)}</ul>
      )}
      {nuovo && (
        <div className="rounded-lg border border-surface-200 p-3 flex flex-wrap items-end gap-3 text-sm">
          <label className="flex flex-col gap-1"><span className="text-[11px] text-gray-500">Tipo</span>
            <select className="input" value={nuovo.ttm ? 'ttm' : 'fy'} onChange={e => setNuovo({ ...nuovo, ttm: e.target.value === 'ttm' })}>
              <option value="fy">Bilancio annuale</option><option value="ttm">Ultimi 12 mesi (TTM)</option>
            </select></label>
          {!nuovo.ttm && <label className="flex flex-col gap-1"><span className="text-[11px] text-gray-500">Anno</span>
            <input className="input w-24" value={nuovo.anno} onChange={e => setNuovo({ ...nuovo, anno: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>}
          <label className="flex flex-col gap-1"><span className="text-[11px] text-gray-500">Data chiusura{nuovo.ttm ? '' : ' (opz.)'}</span>
            <input type="date" className="input" value={nuovo.fine} onChange={e => setNuovo({ ...nuovo, fine: e.target.value })} /></label>
          <button onClick={aggiungi} disabled={nuovo.ttm ? !nuovo.fine : nuovo.anno.length !== 4} className="btn-primary">Aggiungi</button>
          <button onClick={() => setNuovo(null)} className="btn-secondary">Annulla</button>
        </div>
      )}
      {ordinati.length === 0 ? (
        <p className="text-sm text-gray-500 py-6 text-center">Nessun periodo. Importa dalla SEC oppure aggiungi un periodo e compila i dati.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-surface-200">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="table-th sticky left-0 z-10 min-w-[190px]">Voce</th>
                {ordinati.map(p => (
                  <th key={p.id} className="table-th !normal-case min-w-[120px] align-top">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-gray-700 font-semibold">{p.etichetta}</span>
                      <button onClick={() => onChange(periodi.filter(x => x.id !== p.id))} title="Elimina periodo" className="text-gray-300 hover:text-red-600"><IconTrash size={13} /></button>
                    </div>
                    <input className="mt-1 w-full text-[10px] font-normal text-gray-400 bg-transparent border-0 p-0 focus:outline-none focus:text-gray-700" value={p.fonte}
                      onChange={e => aggiorna(p.id, x => ({ ...x, fonte: e.target.value }))} aria-label={`Fonte ${p.etichetta}`} />
                    <div className="flex items-center gap-1 text-[10px] font-normal text-gray-400">
                      <input type="date" className="bg-transparent border-0 p-0 w-[88px]" value={p.fine} onChange={e => aggiorna(p.id, x => ({ ...x, fine: e.target.value }))} aria-label="Chiusura" />
                      <input className="bg-transparent border-0 p-0 w-9 uppercase" value={p.valuta} maxLength={3}
                        onChange={e => aggiorna(p.id, x => ({ ...x, valuta: e.target.value.toUpperCase() }))} aria-label="Valuta" />
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {campi.map((c, ri) => {
                const intestazione = c.gruppo !== gruppoPrec
                gruppoPrec = c.gruppo
                return [
                  intestazione && (
                    <tr key={`g-${c.gruppo}`}><td colSpan={ordinati.length + 1} className="px-3 pt-3 pb-1 text-[11px] font-semibold text-brand-700 bg-surface-50 border-b border-surface-100">{c.gruppo}</td></tr>
                  ),
                  <tr key={c.key}>
                    <td className="table-td sticky left-0 bg-white z-10" title={c.hint}>
                      {c.label}{c.hint && <span className="block text-[10px] text-gray-400 leading-tight">{c.hint}</span>}
                    </td>
                    {ordinati.map((p, ci) => {
                      const v = p.valori[c.key]
                      return (
                        <td key={p.id} className="table-td !p-1">
                          <input
                            inputMode="decimal"
                            defaultValue={v == null ? '' : String(v)}
                            key={`${p.id}-${c.key}-${v ?? ''}`}
                            title={p.origine?.[c.key] || undefined}
                            onPaste={e => incolla(e, ri, ci)}
                            onBlur={e => { const n = parseNumero(e.target.value); if (n !== (v ?? null)) imposta(p.id, c.key, n) }}
                            placeholder="N/D"
                            className={`w-full rounded border px-2 py-1 text-right font-mono tabular-nums text-[13px] focus:outline-none focus:ring-2 focus:ring-brand-500
                              ${p.manuali[c.key] ? 'border-brand-400 bg-brand-50/40' : 'border-surface-100'}`}
                          />
                        </td>
                      )
                    })}
                  </tr>,
                ]
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ───────────── impostazioni ─────────────

function Num({ value, onChange, step = 1, allowNull = false, placeholder }: {
  value: number | null; onChange: (n: number | null) => void; step?: number; allowNull?: boolean; placeholder?: string
}) {
  return (
    <input type="number" step={step} className="input !py-1 text-right font-mono tabular-nums" placeholder={placeholder}
      defaultValue={value ?? ''} key={String(value)}
      onBlur={e => {
        const t = e.target.value
        if (t === '') { if (allowNull) onChange(null); return }
        const n = Number(t); if (Number.isFinite(n)) onChange(n)
      }} />
  )
}

const NOME_MULT: Record<MultKey, string> = { pe: 'P/E', pfcf: 'P/FCF', evebitda: 'EV/EBITDA', pb: 'P/B', ptbv: 'P/TBV', paffo: 'P/AFFO' }

export function ImpostazioniPannello({ ip, soglie, settore, prezzoManuale, valutaPrezzo, valutaBilancio, qualitaKeys, stats, onIp, onSoglie, onPrezzo }: {
  ip: Ipotesi; soglie: Soglie; settore: Settore; prezzoManuale: number | null; valutaPrezzo: string; valutaBilancio: string
  qualitaKeys: { key: string; label: string }[]; stats: StatMult[]
  onIp: (i: Ipotesi) => void; onSoglie: (s: Soglie) => void; onPrezzo: (p: number | null) => void
}) {
  const set = <K extends keyof Ipotesi>(k: K, v: Ipotesi[K]) => onIp({ ...ip, [k]: v })
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-2">
        <p className="text-sm text-gray-700 flex-1"><strong>Nessuna previsione.</strong> La pagina valuta i numeri di oggi e li confronta con la storia dello stesso titolo. Qui non devi cambiare nulla per usarla: ci sono solo correzioni ai dati e le soglie del verdetto.</p>
        <InfoBox title="A cosa servono le impostazioni">
          <p><strong>Prezzo e cambio</strong>: se Yahoo non trova il prezzo lo inserisci tu; il cambio serve solo se bilancio e prezzo hanno valute diverse.</p>
          <p><strong>EPS atteso</strong>: se la società comunica una previsione sull&apos;utile, inseriscila per vedere il Forward P/E. È un dato suo, non una stima nostra.</p>
          <p><strong>Soglie del verdetto</strong>: decidi tu quanto sotto il livello storico deve stare il prezzo per dire &ldquo;sottovalutata&rdquo;.</p>
          <p><strong>Avanzate</strong>: puoi sostituire la storia con un multiplo scelto da te, oppure cambiare i semafori di salute.</p>
        </InfoBox>
      </div>

      <section>
        <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Prezzo e valuta</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[12px] text-gray-600">Prezzo inserito a mano ({valutaPrezzo || 'valuta'})
            <Num value={prezzoManuale} onChange={onPrezzo} allowNull step={0.01} placeholder="vuoto = Yahoo" /></label>
          <label className="text-[12px] text-gray-600">Cambio: {valutaPrezzo || 'prezzo'} per 1 {valutaBilancio || 'bilancio'}
            <Num value={ip.cambio} onChange={n => set('cambio', n ?? 1)} step={0.0001} />
            <span className="block text-[11px] text-gray-400 mt-0.5">Solo se le valute sono diverse; altrimenti lascia 1.</span></label>
        </div>
      </section>

      <section>
        <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Dato comunicato dalla società</h3>
        <label className="text-[12px] text-gray-600">EPS atteso (utile per azione previsto dalla società)
          <Num value={ip.epsForward} onChange={n => set('epsForward', n)} allowNull step={0.01} placeholder="non inserito = N/D" /></label>
      </section>

      <section>
        <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Soglie del verdetto</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[12px] text-gray-600">Sottovalutata se il prezzo è sotto il livello storico di almeno (%)
            <Num value={soglie.sotto} onChange={n => onSoglie({ ...soglie, sotto: n ?? 20 })} step={1} /></label>
          <label className="text-[12px] text-gray-600">Sopravvalutata se il prezzo è sopra il livello storico di almeno (%)
            <Num value={-soglie.sopra} onChange={n => onSoglie({ ...soglie, sopra: -(n ?? 10) })} step={1} /></label>
        </div>
        <p className="text-[11px] text-gray-400 mt-1">In mezzo = correttamente valutata. Il livello storico è il prezzo ai multipli storici mediani. Esempio: con 20%, il prezzo deve costare il 20% in meno di quel livello.</p>
      </section>

      <details className="rounded-lg border border-surface-200">
        <summary className="px-3 py-2 cursor-pointer text-sm font-semibold text-gray-900">Avanzate</summary>
        <div className="p-3 space-y-5 border-t border-surface-100">
          <section>
            <h3 className="num-display text-sm font-semibold text-gray-900 mb-1">Multipli di riferimento tuoi (facoltativi)</h3>
            <p className="text-[12px] text-gray-500 mb-2">Se compili un valore, sostituisce la storia del titolo (utile se mancano gli anni o se conosci un riferimento migliore, per esempio la mediana di aziende simili). Vuoto = si usa la storia.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {MULT_SETTORE[settore].map(k => {
                const st = stats.find(x => x.key === k)
                return (
                  <label key={k} className="text-[12px] text-gray-600">{NOME_MULT[k]} di riferimento
                    <Num value={ip.rif[k] ?? null} onChange={n => set('rif', { ...ip.rif, [k]: n })} allowNull step={0.5}
                      placeholder={st?.med != null ? `storia: ${fmtN(st.med, 1)}x` : 'storia insufficiente'} /></label>
                )
              })}
            </div>
          </section>
          <section>
            <label className="text-[12px] text-gray-600">Aliquota fiscale usata per il ROIC (%)
              <Num value={ip.aliquota} onChange={n => set('aliquota', n ?? 24)} step={1} /></label>
          </section>
          {qualitaKeys.length > 0 && (
            <section>
              <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Soglie dei semafori di salute</h3>
              <div className="overflow-x-auto rounded-lg border border-surface-200">
                <table className="w-full text-sm min-w-[420px]">
                  <thead><tr><th className="table-th">Indicatore</th><th className="table-th text-right">Verde</th><th className="table-th text-right">Ambra</th></tr></thead>
                  <tbody>
                    {qualitaKeys.map(q => {
                      const s = sogliaQualita(q.key, soglie)
                      if (!s) return null
                      const cambia = (i: 0 | 1, n: number) => {
                        const att: [number, number] = soglie.qualita[q.key] ?? [s.verde, s.ambra]
                        const nuovo: [number, number] = i === 0 ? [n, att[1]] : [att[0], n]
                        onSoglie({ ...soglie, qualita: { ...soglie.qualita, [q.key]: nuovo } })
                      }
                      return (
                        <tr key={q.key}>
                          <td className="table-td">{q.label} <span className="text-gray-400">({s.dir === '>=' ? 'più alto è meglio' : 'più basso è meglio'})</span></td>
                          <td className="table-td !p-1 w-24"><Num value={s.verde} step={0.5} onChange={n => n != null && cambia(0, n)} /></td>
                          <td className="table-td !p-1 w-24"><Num value={s.ambra} step={0.5} onChange={n => n != null && cambia(1, n)} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </details>
    </div>
  )
}
