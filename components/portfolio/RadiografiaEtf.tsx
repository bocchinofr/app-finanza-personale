// components/portfolio/RadiografiaEtf.tsx
'use client'
import { useState } from 'react'
import type { PosizioneEtf, RisultatoLookthrough } from '@/lib/portfolioLookthrough'
import { fmtEuro, fmtPct } from '@/lib/portfolioFormat'
import Drawer from '@/components/ui/Drawer'

const TECH = "Tecnologia dell'informazione"
const STILI = {
  'Concentra': 'bg-red-50 text-red-700',
  'Si sovrappone': 'bg-amber-50 text-amber-700',
  'Diversifica': 'bg-green-50 text-green-700',
  'In linea': 'bg-surface-100 text-gray-600',
  'Dati mancanti': 'bg-surface-100 text-gray-400',
} as const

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
    const basso = (v: number | null, m: number) => v == null || v <= m * 0.85
    const tag: keyof typeof STILI =
      r.pesi.size === 0 ? 'Dati mancanti'
        : alto(r.top, mTop) || alto(r.tech, mTech) ? 'Concentra'
          : (simile?.pct ?? 0) >= 40 ? 'Si sovrappone'
            : basso(r.top, mTop) && basso(r.tech, mTech) ? 'Diversifica' : 'In linea'
    return { ...r, simile, tag }
  }).sort((a, b) => b.e.valore - a.e.valore)

  if (righe.length === 0) return null

  return (
    <div className="card !p-0 overflow-hidden">
      <div className="flex items-center gap-2 px-4 pt-4 pb-3">
        <p className="num-display text-sm font-semibold text-gray-900">Radiografia degli ETF azionari</p>
        <button onClick={() => setInfo(true)} aria-label="Come leggere la radiografia"
          className="w-5 h-5 rounded-full border border-gray-300 text-gray-500 text-xs font-semibold hover:bg-gray-100">i</button>
      </div>
      <div className="grid gap-px bg-surface-200 border-t border-surface-200 sm:grid-cols-2">
        {righe.map(r => (
          <div key={r.e.id} className="bg-white px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: colori.get(r.e.id) }} />
                <span className="text-[13px] font-semibold text-gray-900 truncate" title={r.e.nome}>{r.e.ticker || r.e.nome}</span>
              </div>
              <span className={`shrink-0 text-[11px] font-semibold rounded-full px-2 py-0.5 ${STILI[r.tag]}`}>{r.tag}</span>
            </div>
            <p className="mt-1 text-[12px] text-gray-500">
              <span className="font-mono tabular-nums text-gray-900">{valAzionario > 0 ? fmtPct((r.e.valore / valAzionario) * 100) : '–'}</span> dell&apos;azionario, {fmtEuro(r.e.valore)}
            </p>
            {r.pesi.size > 0 && (
              <>
                <div className="mt-2 h-1.5 rounded-full bg-surface-100 overflow-hidden">
                  <div className="h-full" style={{ width: `${Math.min(r.comune, 100)}%`, backgroundColor: colori.get(r.e.id) }} />
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12px]">
                  {[
                    ['In comune', fmtPct(r.comune, 0)], ['Mappato', fmtPct(r.mappato, 0)],
                    ['Tecnologia', r.tech == null ? '–' : fmtPct(r.tech, 0)], ['Stati Uniti', r.usa == null ? '–' : fmtPct(r.usa, 0)],
                  ].map(([l, v]) => (
                    <div key={l} className="flex justify-between">
                      <dt className="text-gray-400">{l}</dt><dd className="font-mono tabular-nums text-gray-800">{v}</dd>
                    </div>
                  ))}
                </dl>
                {r.simile && <p className="mt-1.5 text-[12px] text-gray-500">Più simile a {r.simile.nome}: {fmtPct(r.simile.pct, 0)}</p>}
              </>
            )}
          </div>
        ))}
        {righe.length % 2 === 1 && <div className="hidden sm:block bg-white" />}
      </div>

      <Drawer open={info} onClose={() => setInfo(false)} variant="center" title="Come leggere la radiografia">
        <div className="space-y-3 text-[13px] text-gray-600">
          <p><strong>In comune</strong>: quanta parte dell&apos;ETF è investita in società presenti anche in altri tuoi ETF (è anche la barra colorata). <strong>Mappato</strong>: quanta parte dell&apos;ETF è coperta dalle società inserite; il dato in comune non può superarlo ed è un minimo.</p>
          <p><strong>Più simile a</strong>: sovrapposizione con un singolo ETF, sommando per ogni società il peso minore tra i due.</p>
          <p><strong>Concentra</strong>: il peso nelle tue 10 maggiori società o in tecnologia supera di almeno il 25% la media del tuo azionario. <strong>Si sovrappone</strong>: almeno il 40% in comune con un altro ETF. <strong>Diversifica</strong>: entrambi i pesi almeno il 15% sotto la media. Negli altri casi è <strong>In linea</strong>.</p>
          <p>Sono indicatori per orientarti prima di simulare, non consigli di acquisto o vendita.</p>
        </div>
      </Drawer>
    </div>
  )
}
