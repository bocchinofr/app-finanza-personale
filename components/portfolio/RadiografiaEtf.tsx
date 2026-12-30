// components/portfolio/RadiografiaEtf.tsx
'use client'
import { useEffect, useState } from 'react'
import type { PosizioneEtf, RisultatoLookthrough } from '@/lib/portfolioLookthrough'
import { fmtEuro, fmtPct } from '@/lib/portfolioFormat'
import Drawer from '@/components/ui/Drawer'

const SOGLIE_DEFAULT = { sopra: 25, comune: 40, sotto: 15 }
const CHIAVE_SOGLIE = 'soglieRadiografia'
const CAMPI = [
  ['sopra', 'Alleggerire', 'Di quanto supera la media (in proporzione)'],
  ['comune', 'Doppione', 'Quota minima in comune con un ETF'],
  ['sotto', 'Aumentare', 'Di quanto sta sotto la media (in proporzione)'],
] as const
const TECH = "Tecnologia dell'informazione"
const ORDINE = ['Concentra', 'Si sovrappone', 'Diversifica', 'In linea', 'Dati mancanti']
const ESITI = {
  'Concentra': { azione: 'Valuta di alleggerire', box: 'bg-red-50 text-red-700', icona: 'M12 5v14M6 13l6 6 6-6' },
  'Si sovrappone': { azione: 'Doppione: non aumentare entrambi', box: 'bg-amber-50 text-amber-700', icona: 'M9 9h11v11H9zM5 15H4V4h11v1' },
  'Diversifica': { azione: 'Si può aumentare', box: 'bg-green-50 text-green-700', icona: 'M12 19V5M6 11l6-6 6 6' },
  'In linea': { azione: 'Nessun intervento', box: 'bg-surface-100 text-gray-600', icona: 'M5 12l5 5 9-10' },
  'Dati mancanti': { azione: 'Inserisci la composizione', box: 'bg-surface-100 text-gray-500', icona: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 1-1 1.7M12 17h.01' },
} as const

function Icona({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  )
}

export interface SchedaStrumento {
  id: string; nome: string; descrizione: string; colore?: string
  valore: number; investito: number; plus: number; plusPct: number | null
  qtaPmc: string; percPatr: number; percAz: number | null
  dati?: { testo: string; ok: boolean; titolo?: string; apri: () => void }
}

export default function RadiografiaEtf({ strumenti, etf, lt, colori, valAzionario }: {
  strumenti: SchedaStrumento[];
  etf: PosizioneEtf[]; lt: RisultatoLookthrough; colori: Map<string, string>; valAzionario: number
}) {
  const [info, setInfo] = useState(false)
  const [regole, setRegole] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const [soglie, setSoglie] = useState(SOGLIE_DEFAULT)
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(CHIAVE_SOGLIE) || 'null')
      if (v) setSoglie({ ...SOGLIE_DEFAULT, ...v })
    } catch { /* default */ }
  }, [])
  const salvaSoglie = (v: typeof SOGLIE_DEFAULT) => {
    setSoglie(v)
    try { localStorage.setItem(CHIAVE_SOGLIE, JSON.stringify(v)) } catch { /* non salvate */ }
  }
  const kAlto = 1 + soglie.sopra / 100, kBasso = 1 - soglie.sotto / 100
  const prime10 = new Set(lt.societa.slice(0, 10).map(s => s.chiave))
  const quota = (lista: RisultatoLookthrough['settori'], nome: string, e: PosizioneEtf) =>
    ((lista.find(v => v.nome === nome)?.contributi.find(c => c.etfId === e.id)?.euro ?? 0) / e.valore) * 100

  const base = etf.filter(e => e.valore > 0).map(e => {
    const pesi = new Map<string, number>()
    let comune = 0, top = 0
    for (const s of lt.societa) {
      const c = s.contributi.find(x => x.etfId === e.id)
      if (!c) continue
      const w = (c.euro / e.valore) * 100
      pesi.set(s.chiave, w)
      if (s.nEtf > 1) comune += w
      if (prime10.has(s.chiave)) top += w
    }
    const cop = lt.coperture.find(c => c.etfId === e.id)
    return {
      e, pesi, comune, top,
      prime10Etf: Array.from(pesi.values()).sort((a, b) => b - a).slice(0, 10).reduce((s, w) => s + w, 0),
      mappato: cop?.copertura ?? 0,
      tech: cop?.coperturaSettori != null ? quota(lt.settori, TECH, e) : null,
      usa: cop?.coperturaPaesi != null ? quota(lt.paesi, 'Stati Uniti', e) : null,
    }
  })

  // Medie del portafoglio azionario, pesate per valore (solo ETF con il dato)
  const media = (campo: 'top' | 'tech') => {
    const v = base.filter(r => r.pesi.size > 0 && r[campo] != null)
    const tot = v.reduce((s, r) => s + r.e.valore, 0)
    return tot > 0 ? v.reduce((s, r) => s + (r[campo] as number) * r.e.valore, 0) / tot : 0
  }
  const mTop = media('top'), mTech = media('tech')

  const righe = base.map(r => {
    let simile: { nome: string; pct: number } | null = null
    for (const o of base) {
      if (o.e.id === r.e.id) continue
      let pct = 0
      r.pesi.forEach((w, k) => { pct += Math.min(w, o.pesi.get(k) ?? 0) })
      if (pct > (simile?.pct ?? 0)) simile = { nome: o.e.ticker || o.e.nome, pct }
    }
    const alto = (v: number | null, m: number) => v != null && m > 0 && v >= m * kAlto
    const basso = (v: number | null, m: number) => v != null && m > 0 && v <= m * kBasso
    const tag: keyof typeof ESITI =
      r.pesi.size === 0 ? 'Dati mancanti'
        : alto(r.top, mTop) || alto(r.tech, mTech) ? 'Concentra'
          : (simile?.pct ?? 0) >= soglie.comune ? 'Si sovrappone'
            : basso(r.top, mTop) && basso(r.tech, mTech) ? 'Diversifica' : 'In linea'
    return { ...r, simile, tag }
  }).sort((a, b) => ORDINE.indexOf(a.tag) - ORDINE.indexOf(b.tag) || b.e.valore - a.e.valore)

  if (strumenti.length === 0) return <div className="card text-sm text-gray-500">Nessuno strumento in portafoglio.</div>
  const schede = [...strumenti].sort((a, b) => b.valore - a.valore)

  const nomeDi = (r: (typeof righe)[number]) => r.e.ticker || r.e.nome
  const motivo = (r: (typeof righe)[number]) => {
    if (r.tag === 'Dati mancanti') return 'Senza le società inserite non posso valutarlo.'
    if (r.tag === 'Si sovrappone' && r.simile) return `${fmtPct(r.simile.pct, 0)} in comune con ${r.simile.nome}.`
    if (r.tag === 'Diversifica') return 'Pesa meno della media su tecnologia e maggiori società.'
    if (r.tag === 'In linea') return 'Pesi vicini alla media del tuo azionario.'
    const parti: string[] = []
    if (r.tech != null && mTech > 0 && r.tech >= mTech * kAlto) parti.push(`tecnologia ${fmtPct(r.tech, 0)} (media ${fmtPct(mTech, 0)})`)
    if (mTop > 0 && r.top >= mTop * kAlto) parti.push(`tue 10 maggiori società ${fmtPct(r.top, 0)} (media ${fmtPct(mTop, 0)})`)
    return `Sopra la media: ${parti.join(', ')}.`
  }

  // Barra con tacca sulla media del portafoglio
  const metrica = (label: string, v: number | null, colore: string, m?: number) => (
    <div>
      <div className="flex justify-between text-sm">
        <span className="text-gray-600">{label}</span>
        <span className="font-mono tabular-nums font-semibold text-gray-900">{v == null ? '–' : fmtPct(v, 0)}</span>
      </div>
      <div className="relative mt-1 h-2 rounded-full bg-surface-100">
        <div className="h-full rounded-full" style={{ width: `${Math.min(v ?? 0, 100)}%`, backgroundColor: colore }} />
        {m != null && m > 0 && <span className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-gray-800" style={{ left: `${Math.min(m, 100)}%` }} />}
      </div>
    </div>
  )

  const det = righe.find(r => r.e.id === sel)
  const quotaAz = (v: number) => valAzionario > 0 ? fmtPct((v / valAzionario) * 100) : '–'

  return (
    <div className="card !p-0 overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3">
        <p className="num-display text-sm font-semibold text-gray-900">Strumenti e radiografia</p>
        <button onClick={() => setInfo(true)} aria-label="Come leggere la radiografia"
          className="w-6 h-6 rounded-full border border-gray-300 text-gray-500 text-sm font-semibold hover:bg-gray-100">i</button>
        <button onClick={() => setRegole(true)}
          className="ml-auto rounded-lg border border-surface-200 px-2.5 py-1 text-xs font-semibold text-gray-600 hover:bg-surface-50">Soglie</button>
      </div>
      <div className="grid gap-px bg-surface-200 border-t border-surface-200 sm:grid-cols-2 xl:grid-cols-3">
        {schede.map(x => {
          const r = righe.find(y => y.e.id === x.id)
          return (
            <div key={x.id} className="bg-white p-3 flex flex-col gap-2 min-w-0 ring-1 ring-surface-200">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: x.colore ?? '#c3c9b0' }} />
                <span className="text-[15px] font-semibold text-gray-900 truncate">{x.nome}</span>
                <span className="ml-auto text-xl font-mono tabular-nums font-bold text-gray-900">{fmtPct(x.percPatr)}</span>
              </div>
              <p className="text-[13px] text-gray-500 truncate" title={x.descrizione}>{x.descrizione}</p>
              <div className="flex justify-between gap-2 font-mono tabular-nums">
                <span className="text-[15px] font-semibold text-gray-900">{fmtEuro(x.valore)}</span>
                <span className={`text-sm font-semibold ${x.plus >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                  {fmtEuro(x.plus)}{x.plusPct !== null && ` (${fmtPct(x.plusPct)})`}
                </span>
              </div>
              <div className="text-[13px] text-gray-600">
                <p>Investito {fmtEuro(x.investito)}</p>
                <p>{x.qtaPmc}</p>
                {x.percAz !== null && <p><strong className="text-sm text-gray-900">{fmtPct(x.percAz)}</strong> dell&apos;azionario</p>}
              </div>
              <div className="mt-auto space-y-2">
                {r && (
                  <button onClick={() => setSel(r.e.id)} className={`w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] font-semibold ${ESITI[r.tag].box}`}>
                    <Icona d={ESITI[r.tag].icona} /><span className="flex-1">{ESITI[r.tag].azione}</span><span aria-hidden>›</span>
                  </button>
                )}
                {x.dati && (
                  <button onClick={x.dati.apri} title={x.dati.titolo}
                    className={`text-xs px-2.5 py-1 rounded-full border ${x.dati.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
                    Dati: {x.dati.testo}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <Drawer open={!!det} onClose={() => setSel(null)} title={det ? nomeDi(det) : ''} subtitle={det?.e.nome}>
        {det && (
          <div className="space-y-4">
            <div className={`flex items-start gap-2 rounded-xl px-3 py-2.5 ${ESITI[det.tag].box}`}>
              <Icona d={ESITI[det.tag].icona} />
              <div>
                <p className="text-sm font-semibold">{ESITI[det.tag].azione}</p>
                <p className="text-[13px] text-gray-700">{motivo(det)}</p>
              </div>
            </div>
            <p className="text-sm text-gray-600">{fmtEuro(det.e.valore)}, {quotaAz(det.e.valore)} dell&apos;azionario</p>
            {det.pesi.size > 0 && (
              <>
                {metrica('Tecnologia', det.tech, colori.get(det.e.id) ?? '#9ca3af', mTech)}
                {metrica('Tue 10 maggiori società', det.top, colori.get(det.e.id) ?? '#9ca3af', mTop)}
                {metrica('In comune con altri ETF', det.comune, colori.get(det.e.id) ?? '#9ca3af')}
                {det.simile && <p className="text-sm text-gray-600">Più simile a <strong>{det.simile.nome}</strong>: {fmtPct(det.simile.pct, 0)}</p>}
                <p className="border-t border-surface-100 pt-3 text-[13px] text-gray-500">
                  {det.pesi.size} società inserite = <strong className="text-gray-900">{fmtPct(det.mappato, 0)} dell&apos;ETF</strong>
                  {det.pesi.size > 10 && <> (le prime 10: {fmtPct(det.prime10Etf, 0)})</>}
                  {det.usa != null && <> · Stati Uniti {fmtPct(det.usa, 0)}</>}
                </p>
              </>
            )}
          </div>
        )}
      </Drawer>

      <Drawer open={regole} onClose={() => setRegole(false)} variant="center" title="Soglie degli esiti" closeOnBlankClick={false}>
        <div className="space-y-3">
          {CAMPI.map(([k, titolo, descr]) => (
            <label key={k} className="flex items-center justify-between gap-3 text-sm">
              <span><strong className="text-gray-900">{titolo}</strong><span className="block text-[13px] text-gray-500">{descr}</span></span>
              <span className="shrink-0">
                <input type="number" min={0} max={100} value={soglie[k]}
                  onChange={e => salvaSoglie({ ...soglie, [k]: Math.min(Math.max(Number(e.target.value), 0), 100) })}
                  className="w-16 rounded-lg border border-surface-200 px-2 py-1 text-right" /> %
              </span>
            </label>
          ))}
          <button onClick={() => salvaSoglie(SOGLIE_DEFAULT)} className="text-[13px] font-semibold text-accent2-700 underline">Ripristina valori iniziali</button>
          <p className="text-[13px] text-gray-500">Salvate su questo dispositivo.</p>
        </div>
      </Drawer>

      <Drawer open={info} onClose={() => setInfo(false)} variant="center" title="Come leggere la radiografia">
        <div className="space-y-4 text-sm text-gray-700">
          <div>
            <p className="font-semibold text-gray-900 mb-1">Le barre</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Tecnologia</strong>: peso del settore nell&apos;ETF.</li>
              <li><strong>Tue 10 maggiori società</strong>: quanto l&apos;ETF investe nelle 10 società a cui sei più esposto.</li>
              <li><strong>In comune con altri ETF</strong>: quota in società che possiedi anche tramite altri ETF.</li>
              <li><strong>Tacca nera</strong>: media del tuo portafoglio azionario.</li>
              <li>Tocca un ETF per vederle; con <strong>Soglie</strong> decidi tu quando scatta un esito.</li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-gray-900 mb-1">Gli esiti</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Valuta di alleggerire</strong>: tecnologia o maggiori società almeno il {soglie.sopra}% sopra la media.</li>
              <li><strong>Doppione</strong>: almeno il {soglie.comune}% in comune con un singolo ETF.</li>
              <li><strong>Si può aumentare</strong>: entrambi i pesi almeno il {soglie.sotto}% sotto la media.</li>
              <li><strong>Nessun intervento</strong>: tutti gli altri casi.</li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-gray-900 mb-1">Copertura dei dati</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>La percentuale dell&apos;ETF coperta è la somma dei pesi delle società che hai inserito.</li>
              <li>Se è bassa, le società in comune sono sottostimate: il dato reale può solo essere più alto.</li>
            </ul>
          </div>
          <p>Sono indicatori per orientarti prima di simulare, non consigli di acquisto o vendita.</p>
        </div>
      </Drawer>
    </div>
  )
}
