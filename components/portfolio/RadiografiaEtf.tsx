// components/portfolio/RadiografiaEtf.tsx
'use client'
import { useState } from 'react'
import type { PosizioneEtf, RisultatoLookthrough } from '@/lib/portfolioLookthrough'
import { fmtPct } from '@/lib/portfolioFormat'
import Drawer from '@/components/ui/Drawer'

const TECH = "Tecnologia dell'informazione"
const ESITI = {
  'Concentra': { azione: 'Valuta di alleggerire', box: 'bg-red-50 text-red-700', icona: 'M12 5v14M6 13l6 6 6-6' },
  'Si sovrappone': { azione: 'Doppione: non aumentare entrambi', box: 'bg-amber-50 text-amber-700', icona: 'M9 9h11v11H9zM5 15H4V4h11v1' },
  'Diversifica': { azione: 'Si può aumentare', box: 'bg-green-50 text-green-700', icona: 'M12 19V5M6 11l6-6 6 6' },
  'In linea': { azione: 'Nessun intervento', box: 'bg-surface-100 text-gray-600', icona: 'M5 12l5 5 9-10' },
  'Dati mancanti': { azione: 'Inserisci la composizione', box: 'bg-surface-100 text-gray-400', icona: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 1-1 1.7M12 17h.01' },
} as const

function Icona({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  )
}

export default function RadiografiaEtf({ etf, lt, colori, valAzionario }: {
  etf: PosizioneEtf[]; lt: RisultatoLookthrough; colori: Map<string, string>; valAzionario: number
}) {
  const [info, setInfo] = useState(false)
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
    const alto = (v: number | null, m: number) => v != null && m > 0 && v >= m * 1.25
    const basso = (v: number | null, m: number) => v != null && m > 0 && v <= m * 0.85
    const tag: keyof typeof ESITI =
      r.pesi.size === 0 ? 'Dati mancanti'
        : alto(r.top, mTop) || alto(r.tech, mTech) ? 'Concentra'
          : (simile?.pct ?? 0) >= 40 ? 'Si sovrappone'
            : basso(r.top, mTop) && basso(r.tech, mTech) ? 'Diversifica' : 'In linea'
    return { ...r, simile, tag }
  }).sort((a, b) => b.e.valore - a.e.valore)

  if (righe.length === 0) return <div className="card text-sm text-gray-400">Nessun ETF azionario in portafoglio.</div>

  const nomeDi = (r: (typeof righe)[number]) => r.e.ticker || r.e.nome
  const riepilogo = (['Concentra', 'Si sovrappone', 'Diversifica'] as const)
    .map(tag => ({ tag, nomi: righe.filter(r => r.tag === tag).map(nomeDi) }))
    .filter(g => g.nomi.length > 0)

  const motivo = (r: (typeof righe)[number]) => {
    if (r.tag === 'Dati mancanti') return 'Senza le società inserite non posso valutarlo.'
    if (r.tag === 'Si sovrappone' && r.simile) return `${fmtPct(r.simile.pct, 0)} in comune con ${r.simile.nome}.`
    if (r.tag === 'Diversifica') return 'Pesa meno della media su tecnologia e maggiori società.'
    if (r.tag === 'In linea') return 'Pesi vicini alla media del tuo azionario.'
    const parti: string[] = []
    if (r.tech != null && mTech > 0 && r.tech >= mTech * 1.25) parti.push(`tecnologia ${fmtPct(r.tech, 0)} (media ${fmtPct(mTech, 0)})`)
    if (mTop > 0 && r.top >= mTop * 1.25) parti.push(`tue 10 maggiori società ${fmtPct(r.top, 0)} (media ${fmtPct(mTop, 0)})`)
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

  return (
    <div className="space-y-4">
      <div className="card !p-4">
        <div className="flex items-center gap-2">
          <p className="num-display text-base font-semibold text-gray-900">Radiografia degli ETF azionari</p>
          <button onClick={() => setInfo(true)} aria-label="Come leggere la radiografia"
            className="w-6 h-6 rounded-full border border-gray-300 text-gray-500 text-sm font-semibold hover:bg-gray-100">i</button>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {riepilogo.map(g => (
            <div key={g.tag} className={`flex items-start gap-2 rounded-xl px-3 py-2.5 ${ESITI[g.tag].box}`}>
              <Icona d={ESITI[g.tag].icona} />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{ESITI[g.tag].azione}</p>
                <p className="text-sm text-gray-900">{g.nomi.join(', ')}</p>
              </div>
            </div>
          ))}
          {riepilogo.length === 0 && <p className="text-sm text-gray-500">Nessun ribilanciamento suggerito dagli indicatori.</p>}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {righe.map(r => (
          <div key={r.e.id} className="card !p-4 flex flex-col gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3.5 h-3.5 rounded shrink-0" style={{ backgroundColor: colori.get(r.e.id) }} />
              <span className="num-display text-base font-semibold text-gray-900 truncate" title={r.e.nome}>{nomeDi(r)}</span>
              <span className="ml-auto shrink-0 text-sm font-mono tabular-nums text-gray-500">
                {valAzionario > 0 ? fmtPct((r.e.valore / valAzionario) * 100) : '–'} azion.
              </span>
            </div>
            <div className={`flex items-start gap-2 rounded-xl px-3 py-2.5 ${ESITI[r.tag].box}`}>
              <Icona d={ESITI[r.tag].icona} />
              <div>
                <p className="text-sm font-semibold">{ESITI[r.tag].azione}</p>
                <p className="text-[13px] text-gray-700">{motivo(r)}</p>
              </div>
            </div>
            {r.pesi.size > 0 && (
              <>
                {metrica('Tecnologia', r.tech, colori.get(r.e.id) ?? '#9ca3af', mTech)}
                {metrica('Tue 10 maggiori società', r.top, colori.get(r.e.id) ?? '#9ca3af', mTop)}
                {metrica('In comune con altri ETF', r.comune, colori.get(r.e.id) ?? '#9ca3af')}
                <p className="border-t border-surface-100 pt-2 text-[13px] text-gray-500">
                  {r.pesi.size} società inserite = <strong className="text-gray-900">{fmtPct(r.mappato, 0)} dell&apos;ETF</strong>
                  {r.pesi.size > 10 && <> (le prime 10: {fmtPct(r.prime10Etf, 0)})</>}
                  {r.usa != null && <> · Stati Uniti {fmtPct(r.usa, 0)}</>}
                </p>
              </>
            )}
          </div>
        ))}
      </div>

      <Drawer open={info} onClose={() => setInfo(false)} variant="center" title="Come leggere la radiografia">
        <div className="space-y-4 text-sm text-gray-700">
          <div>
            <p className="font-semibold text-gray-900 mb-1">Le barre</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Tecnologia</strong>: peso del settore nell&apos;ETF.</li>
              <li><strong>Tue 10 maggiori società</strong>: quanto l&apos;ETF investe nelle 10 società a cui sei più esposto.</li>
              <li><strong>In comune con altri ETF</strong>: quota in società che possiedi anche tramite altri ETF.</li>
              <li><strong>Tacca nera</strong>: media del tuo portafoglio azionario.</li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-gray-900 mb-1">Gli esiti</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Valuta di alleggerire</strong>: tecnologia o maggiori società almeno il 25% sopra la media.</li>
              <li><strong>Doppione</strong>: almeno il 40% in comune con un singolo ETF.</li>
              <li><strong>Si può aumentare</strong>: entrambi i pesi almeno il 15% sotto la media.</li>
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
