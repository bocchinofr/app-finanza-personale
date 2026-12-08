// components/ui/LiquidTabs.tsx
// Tab / passi con indicatore "liquido": la pillola si allunga verso la nuova voce e poi si restringe
// (bordo davanti veloce, bordo dietro in ritardo). Solo CSS + poche righe di React, nessuna libreria.
// LiquidPanel: contenuto sotto le tab che entra con dissolvenza + leggero blur quando cambia `k`.
// Rispetta prefers-reduced-motion.
'use client'

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export interface LiquidTabItem {
  key: string
  label: string
  /** riga piccola sotto il titolo (dato chiave del passo) */
  sub?: string
  /** numero/etichetta del passo, mostrato in un cerchietto */
  step?: string
}

const CSS = `
@keyframes liquidIn { from { opacity: 0; filter: blur(5px); transform: translateY(8px) } to { opacity: 1; filter: blur(0); transform: none } }
.liquid-in { animation: liquidIn .38s cubic-bezier(.2,.8,.2,1) backwards }
.liquid-pill { transition-property: left, right; transition-timing-function: cubic-bezier(.3,1.25,.5,1) }
@media (prefers-reduced-motion: reduce) { .liquid-in { animation: none } .liquid-pill { transition: none !important } }
`

export default function LiquidTabs({
  items, value, onChange, className = '',
}: {
  items: LiquidTabItem[]
  value: string
  onChange: (key: string) => void
  className?: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const prevIdx = useRef(items.findIndex(i => i.key === value))
  const [pill, setPill] = useState<{ left: number; right: number; avanti: boolean } | null>(null)

  const misura = useCallback(() => {
    const w = wrap.current
    const b = refs.current[value]
    if (!w || !b) return
    const idx = items.findIndex(i => i.key === value)
    const left = b.offsetLeft
    const right = w.clientWidth - (b.offsetLeft + b.offsetWidth)
    setPill({ left, right, avanti: idx >= prevIdx.current })
    prevIdx.current = idx
  }, [items, value])

  useLayoutEffect(() => { misura() }, [misura])
  useLayoutEffect(() => {
    const w = wrap.current
    if (!w || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => misura())
    ro.observe(w)
    return () => ro.disconnect()
  }, [misura])

  // andando avanti il bordo destro parte subito e il sinistro lo insegue (e viceversa)
  const rapido = '170ms'
  const lento = '340ms'
  const stile = pill
    ? {
        left: pill.left,
        right: pill.right,
        transitionDuration: pill.avanti ? `${lento}, ${rapido}` : `${rapido}, ${lento}`,
        transitionDelay: pill.avanti ? '40ms, 0ms' : '0ms, 40ms',
      }
    : { left: 0, right: 0, opacity: 0 }

  return (
    <div ref={wrap} role="tablist" className={`relative flex gap-1 rounded-2xl bg-white ring-1 ring-surface-200 p-1.5 ${className}`}>
      <style>{CSS}</style>
      <span aria-hidden className="liquid-pill absolute top-1.5 bottom-1.5 rounded-xl bg-accent2-100" style={stile} />
      {items.map(it => {
        const on = it.key === value
        return (
          <button
            key={it.key}
            ref={el => { refs.current[it.key] = el }}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(it.key)}
            className={`relative z-10 flex-1 min-w-0 rounded-xl px-2 sm:px-4 py-2 text-left transition-colors duration-200 ${on ? 'text-accent2-700' : 'text-gray-500 hover:text-gray-900'}`}
          >
            <span className="flex items-center gap-2">
              {it.step && (
                <span className={`shrink-0 w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center transition-colors duration-200 ${on ? 'bg-accent2-700 text-white' : 'bg-surface-100 text-gray-500'}`}>{it.step}</span>
              )}
              <span className="text-sm font-semibold truncate">{it.label}</span>
            </span>
            {it.sub && <span className={`hidden sm:block mt-0.5 text-[11px] truncate transition-colors duration-200 ${on ? 'text-accent2-700/80' : 'text-gray-400'}`}>{it.sub}</span>}
          </button>
        )
      })}
    </div>
  )
}

export function LiquidPanel({ k, children, className = '' }: { k: string; children: ReactNode; className?: string }) {
  return <div key={k} className={`liquid-in ${className}`}>{children}</div>
}
