// components/ui/SegmentedControl.tsx
// Selettore a pillole (tab / toggle) riusabile: es. Mensile | Annuale, € | %.
// La pillola "liquida" si allunga verso la nuova voce e poi si restringe.
'use client'

import { useLayoutEffect, useRef, useState } from 'react'

export default function SegmentedControl<T extends string>({
  options, value, onChange, ariaLabel,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  ariaLabel?: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const prev = useRef(0)
  const [pill, setPill] = useState<{ left: number; right: number; avanti: boolean } | null>(null)
  const idx = options.findIndex(o => o.value === value)

  useLayoutEffect(() => {
    const w = wrap.current
    if (!w) return
    const misura = () => {
      const b = w.querySelectorAll('button')[idx]
      if (!b || !w.clientWidth) { setPill(null); return }
      const avanti = idx >= prev.current
      prev.current = idx
      setPill(p => {
        const right = w.clientWidth - b.offsetLeft - b.offsetWidth
        return p && p.left === b.offsetLeft && p.right === right ? p : { left: b.offsetLeft, right, avanti }
      })
    }
    misura()
    const ro = new ResizeObserver(misura)
    ro.observe(w)
    return () => ro.disconnect()
  }, [idx, options.length])

  return (
    <div ref={wrap} role="tablist" aria-label={ariaLabel} className="relative inline-flex items-center rounded-full bg-surface-100 p-0.5 text-xs shrink-0">
      {pill && (
        <span aria-hidden className="absolute top-0.5 bottom-0.5 rounded-full bg-white shadow-sm motion-reduce:!transition-none"
          style={{
            left: pill.left, right: pill.right,
            transitionProperty: 'left, right',
            transitionTimingFunction: 'cubic-bezier(.3,1.25,.5,1)',
            transitionDuration: pill.avanti ? '340ms, 170ms' : '170ms, 340ms',
          }} />
      )}
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`relative px-3 py-1.5 rounded-full font-medium transition-colors ${
            value === o.value ? 'text-gray-900' : 'text-gray-500 hover:text-gray-800'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
