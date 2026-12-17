// components/valutazione/ValutazioneInput.tsx
// Input del modulo Analisi azioni: scheda dati per periodo (con incolla da Excel/CSV) e ipotesi di valutazione.
'use client'

import { useState, type ClipboardEvent } from 'react'
import InfoBox from '@/components/ui/InfoBox'
import { IconPlus, IconTrash } from '@/components/ui/Icons'
import {
  CAMPI, Campo, Ipotesi, Periodo, RITOCCHI_ZERO, Ritocchi, Scen, SCENARI, Settore, Soglie, defaultIpotesi, fmtN, sogliaQualita,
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

// ───────────── ipotesi ─────────────

type Param = { k: keyof Scen; label: string; unit: string; step: number; hint?: string }
const HINT: Partial<Record<keyof Scen, string>> = {
  g1: 'Quanto cresce all\'anno la cassa libera all\'inizio; poi rallenta fino alla crescita terminale.',
  wacc: 'Rendimento minimo che pretendi: più è alto, più il valore stimato scende.',
  gT: 'Crescita annua per sempre dopo gli anni di proiezione (di solito 1-3%).',
  ke: 'Rendimento che pretendi sul capitale investito: più è alto, più il valore scende.',
  peT: 'Quanti anni di utile consideri un prezzo giusto. Usa il multiplo di aziende simili.',
  evEbitdaT: 'Multiplo giusto tra valore dell\'azienda e margine operativo lordo.',
  pFcfT: 'Quanti anni di cassa libera consideri un prezzo giusto.',
  pTbvT: 'Prezzo giusto rispetto al patrimonio tangibile (1 = uguale).',
  pbT: 'Prezzo giusto rispetto al patrimonio (1 = uguale).',
  pAffoT: 'Quanti anni di cassa degli affitti consideri un prezzo giusto.',
  scontoNav: 'Sconto con cui il mercato prezza di solito il valore dei beni posseduti.',
}
const PARAM: Record<Settore, Param[]> = {
  industriale: [
    { k: 'g1', label: 'Crescita FCF iniziale', unit: '%', step: 0.5 }, { k: 'wacc', label: 'Tasso di sconto (WACC)', unit: '%', step: 0.5 },
    { k: 'gT', label: 'Crescita terminale', unit: '%', step: 0.25 }, { k: 'peT', label: 'P/E target', unit: 'x', step: 0.5 },
    { k: 'evEbitdaT', label: 'EV/EBITDA target', unit: 'x', step: 0.5 }, { k: 'pFcfT', label: 'P/FCF target', unit: 'x', step: 0.5 },
  ],
  banca: [
    { k: 'ke', label: 'Costo del capitale (Ke)', unit: '%', step: 0.5 }, { k: 'gT', label: 'Crescita sostenibile (g)', unit: '%', step: 0.25 },
    { k: 'peT', label: 'P/E target', unit: 'x', step: 0.5 }, { k: 'pTbvT', label: 'P/TBV target', unit: 'x', step: 0.1 },
  ],
  assicurazione: [
    { k: 'ke', label: 'Costo del capitale (Ke)', unit: '%', step: 0.5 }, { k: 'gT', label: 'Crescita sostenibile (g)', unit: '%', step: 0.25 },
    { k: 'peT', label: 'P/E target', unit: 'x', step: 0.5 }, { k: 'pbT', label: 'P/B target', unit: 'x', step: 0.1 },
  ],
  holding: [
    { k: 'scontoNav', label: 'Sconto sul NAV', unit: '%', step: 1 }, { k: 'pbT', label: 'P/B target', unit: 'x', step: 0.1 },
  ],
  reit: [
    { k: 'pAffoT', label: 'P/AFFO target', unit: 'x', step: 0.5 }, { k: 'scontoNav', label: 'Sconto sul NAV (negativo = premio)', unit: '%', step: 1 },
    { k: 'ke', label: 'Costo del capitale (Ke)', unit: '%', step: 0.5 }, { k: 'gT', label: 'Crescita dividendi (g)', unit: '%', step: 0.25 },
  ],
}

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

interface Manopola { k: keyof Ritocchi; titolo: string; domanda: string; unit: string; min: number; max: number; step: number; su: string; giu: string }
const MANOPOLE: Manopola[] = [
  { k: 'crescita', titolo: 'Crescita', domanda: 'Quanto cresce l\'azienda rispetto alle stime di base?', unit: 'punti', min: -4, max: 4, step: 0.5,
    su: 'Più cresce, più vale: il valore stimato sale.', giu: 'Cresce meno: il valore stimato scende.' },
  { k: 'rendimento', titolo: 'Rendimento che pretendi', domanda: 'Che rendimento annuo vuoi ottenere per investire qui?', unit: 'punti', min: -3, max: 3, step: 0.5,
    su: 'Pretendi di più: sei disposto a pagare meno e il valore stimato scende.', giu: 'Ti accontenti di meno: il valore stimato sale.' },
  { k: 'multipli', titolo: 'Prezzo "giusto" rispetto a utili e patrimonio', domanda: 'Consideri il mercato in generale caro o economico?', unit: '%', min: -30, max: 30, step: 5,
    su: 'Multipli più alti = accetti di pagare di più per ogni euro di utile: il valore sale.', giu: 'Multipli più bassi = più cautela: il valore scende.' },
  { k: 'sconto', titolo: 'Sconto sul valore dei beni', domanda: 'Quanto sconto pretendi sul valore di ciò che la società possiede?', unit: 'punti', min: -20, max: 20, step: 5,
    su: 'Più sconto pretendi, più il valore stimato scende.', giu: 'Meno sconto: il valore stimato sale.' },
]
const APPLICA: Record<Settore, (keyof Ritocchi)[]> = {
  industriale: ['crescita', 'rendimento', 'multipli'], banca: ['crescita', 'rendimento', 'multipli'], assicurazione: ['crescita', 'rendimento', 'multipli'],
  holding: ['multipli', 'sconto'], reit: ['crescita', 'rendimento', 'multipli', 'sconto'],
}

export function IpotesiPannello({ ip, soglie, settore, prezzoManuale, valutaPrezzo, valutaBilancio, qualitaKeys, cagrRicavi, effetto, onIp, onSoglie, onPrezzo }: {
  ip: Ipotesi; soglie: Soglie; settore: Settore; prezzoManuale: number | null; valutaPrezzo: string; valutaBilancio: string
  qualitaKeys: { key: string; label: string }[]; cagrRicavi: number | null
  effetto: { viBase: number | null; viOra: number | null; titoloBase: string; titoloOra: string }
  onIp: (i: Ipotesi) => void; onSoglie: (s: Soglie) => void; onPrezzo: (p: number | null) => void
}) {
  const set = <K extends keyof Ipotesi>(k: K, v: Ipotesi[K]) => onIp({ ...ip, [k]: v })
  const setScen = (id: (typeof SCENARI)[number]['id'], k: keyof Scen, v: number) => onIp({ ...ip, scen: { ...ip.scen, [id]: { ...ip.scen[id], [k]: v } } })
  const r: Ritocchi = { ...RITOCCHI_ZERO, ...(ip.ritocchi ?? {}) }
  const modificato = r.crescita !== 0 || r.rendimento !== 0 || r.multipli !== 0 || r.sconto !== 0
  const segno = (n: number, u: string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toString().replace('.', ',')} ${u}`.trim()

  function daStorico() {
    if (cagrRicavi == null) return
    const c = Math.min(15, Math.max(0, cagrRicavi))
    onIp({ ...ip, scen: { prud: { ...ip.scen.prud, g1: +(c / 2).toFixed(1) }, cent: { ...ip.scen.cent, g1: +c.toFixed(1) }, ott: { ...ip.scen.ott, g1: +Math.min(20, c * 1.5).toFixed(1) } } })
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-start gap-2">
          <p className="text-sm text-gray-700 flex-1"><strong>A cosa servono.</strong> Per dire se un&apos;azione costa poco o tanto bisogna immaginare il futuro. Queste sono le tue scommesse: cambiano <strong>solo il valore stimato</strong> e quindi il verdetto &ldquo;sottovalutata / sopravvalutata&rdquo;. I dati di bilancio e la salute dell&apos;azienda non cambiano.</p>
          <InfoBox title="Come funziona">
            <p>Parti già da una stima di base, generica per il tipo di azienda. Qui puoi solo <strong>spostarla</strong> con tre o quattro regolazioni in parole semplici, e vedere subito quanto cambia il valore.</p>
            <p>Non esiste un valore giusto da indovinare: se non sai, lascia tutto a zero. I tre scenari (prudenziale, centrale, ottimistico) si spostano insieme.</p>
            <p>I parametri tecnici (WACC, P/E target, ecc.) sono in &ldquo;Avanzate&rdquo;, chiuse: non servono per un primo uso.</p>
          </InfoBox>
        </div>
      </div>

      <section className="rounded-lg border border-surface-200 p-3 bg-surface-50">
        <p className="text-[11px] uppercase tracking-wide text-gray-400">Effetto sul valore stimato (scenario centrale)</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <p className="text-sm text-gray-600">Stima di base: <strong className="font-mono">{effetto.viBase == null ? 'N/D' : `${fmtN(effetto.viBase, 2)} ${valutaPrezzo}`}</strong> <span className="text-gray-400">({effetto.titoloBase})</span></p>
          <p className="text-sm text-gray-600">Con le tue regolazioni: <strong className="font-mono text-brand-700">{effetto.viOra == null ? 'N/D' : `${fmtN(effetto.viOra, 2)} ${valutaPrezzo}`}</strong> <span className="text-gray-400">({effetto.titoloOra})</span></p>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="num-display text-sm font-semibold text-gray-900 flex-1">Regolazioni rapide</h3>
          <button onClick={() => set('ritocchi', { ...RITOCCHI_ZERO })} disabled={!modificato} className="btn-secondary !py-1 !text-[12px]">Azzera</button>
        </div>
        {MANOPOLE.filter(m => APPLICA[settore].includes(m.k)).map(m => {
          const v = r[m.k]
          return (
            <div key={m.k}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-gray-800">{m.titolo}</p>
                <p className="font-mono tabular-nums text-sm text-brand-700">{v === 0 ? 'di base' : segno(v, m.unit)}</p>
              </div>
              <p className="text-[12px] text-gray-500">{m.domanda}</p>
              <input type="range" min={m.min} max={m.max} step={m.step} value={v} aria-label={m.titolo}
                onChange={e => set('ritocchi', { ...r, [m.k]: Number(e.target.value) })} className="w-full accent-brand-600 mt-1" />
              <div className="flex justify-between text-[11px] text-gray-400">
                <span>{segno(m.min, m.unit)}</span><span>{segno(m.max, m.unit)}</span>
              </div>
              <p className="text-[12px] text-gray-600 mt-0.5">{v > 0 ? m.su : v < 0 ? m.giu : `Spostando a destra: ${m.su.charAt(0).toLowerCase()}${m.su.slice(1)}`}</p>
            </div>
          )
        })}
      </section>

      <section>
        <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Prezzo e valuta</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-[12px] text-gray-600">Prezzo inserito a mano ({valutaPrezzo || 'valuta'})
            <Num value={prezzoManuale} onChange={onPrezzo} allowNull step={0.01} placeholder="vuoto = Yahoo" /></label>
          <label className="text-[12px] text-gray-600">Cambio: {valutaPrezzo || 'prezzo'} per 1 {valutaBilancio || 'bilancio'}
            <Num value={ip.cambio} onChange={n => set('cambio', n ?? 1)} step={0.0001} />
            <span className="block text-[11px] text-gray-400 mt-0.5">Serve solo se bilancio e prezzo hanno valute diverse; altrimenti lascia 1.</span></label>
        </div>
      </section>

      <details className="rounded-lg border border-surface-200">
        <summary className="px-3 py-2 cursor-pointer text-sm font-semibold text-gray-900">Avanzate (parametri tecnici e soglie)</summary>
        <div className="p-3 space-y-5 border-t border-surface-100">
          <p className="text-[12px] text-gray-500">Per chi conosce la finanza: modificano gli scenari uno per uno. Le regolazioni rapide si sommano a questi valori.</p>
          <section>
            <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Altri parametri</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[12px] text-gray-600">Aliquota fiscale per il ROIC (%)
                <Num value={ip.aliquota} onChange={n => set('aliquota', n ?? 24)} step={1} /></label>
              <label className="text-[12px] text-gray-600">EPS atteso per il Forward P/E
                <Num value={ip.epsForward} onChange={n => set('epsForward', n)} allowNull step={0.01} placeholder="non inserito = N/D" /></label>
              {settore === 'industriale' && <>
                <label className="text-[12px] text-gray-600">Anni di proiezione DCF
                  <Num value={ip.anni} onChange={n => set('anni', Math.min(20, Math.max(3, Math.round(n ?? 10))))} step={1} /></label>
                <label className="text-[12px] text-gray-600">FCF base normalizzato (mln)
                  <Num value={ip.fcfBase} onChange={n => set('fcfBase', n)} allowNull step={1} placeholder="vuoto = cassa operativa − capex" /></label>
                <label className="text-[12px] text-gray-600">Peso del DCF sul valore (%) · il resto ai multipli
                  <Num value={ip.pesoDcf} onChange={n => set('pesoDcf', Math.min(100, Math.max(0, n ?? 50)))} step={5} /></label>
              </>}
              {(settore === 'banca' || settore === 'assicurazione') && (
                <label className="text-[12px] text-gray-600">{settore === 'banca' ? 'ROTE sostenibile (%)' : 'ROE sostenibile (%)'}
                  <Num value={ip.roteSost} onChange={n => set('roteSost', n)} allowNull step={0.5} placeholder="vuoto = dall'ultimo periodo" /></label>
              )}
            </div>
          </section>

          <section>
            <div className="flex items-center gap-2 mb-2">
              <h3 className="num-display text-sm font-semibold text-gray-900 flex-1">Scenari</h3>
              {settore === 'industriale' && (
                <button onClick={daStorico} disabled={cagrRicavi == null} className="btn-secondary !py-1 !text-[12px]" title="Imposta la crescita dei tre scenari dal CAGR storico dei ricavi">
                  Crescita da storico{cagrRicavi != null ? ` (${cagrRicavi.toFixed(1).replace('.', ',')}%)` : ''}
                </button>
              )}
              <button onClick={() => onIp({ ...ip, scen: defaultIpotesi(settore).scen })} className="btn-secondary !py-1 !text-[12px]">Ripristina valori base</button>
            </div>
            <div className="overflow-x-auto rounded-lg border border-surface-200">
              <table className="w-full text-sm min-w-[420px]">
                <thead><tr><th className="table-th">Parametro</th>{SCENARI.map(s => <th key={s.id} className="table-th text-right">{s.label}</th>)}</tr></thead>
                <tbody>
                  {PARAM[settore].map(p => (
                    <tr key={p.k}>
                      <td className="table-td">{p.label} <span className="text-gray-400">({p.unit})</span>{HINT[p.k] && <span className="block text-[11px] text-gray-400 leading-snug">{HINT[p.k]}</span>}</td>
                      {SCENARI.map(s => <td key={s.id} className="table-td !p-1 w-28"><Num value={ip.scen[s.id][p.k]} step={p.step} onChange={n => n != null && setScen(s.id, p.k, n)} /></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Soglie del verdetto</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[12px] text-gray-600">Sottovalutata se il margine di sicurezza è almeno (%)
                <Num value={soglie.sotto} onChange={n => onSoglie({ ...soglie, sotto: n ?? 20 })} step={1} /></label>
              <label className="text-[12px] text-gray-600">Sopravvalutata se il margine di sicurezza è al massimo (%)
                <Num value={soglie.sopra} onChange={n => onSoglie({ ...soglie, sopra: n ?? -10 })} step={1} /></label>
            </div>
            <p className="text-[11px] text-gray-400 mt-1">In mezzo = correttamente valutata. Il margine usato è quello dello scenario centrale.</p>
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
