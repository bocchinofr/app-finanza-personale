'use client'
// components/ui/ChartLegend.tsx
// Legenda dei grafici: voci a capo (niente righe troncate su smartphone) + hook per altezze adattive.
import { useEffect, useState } from 'react'

export function useIsMobile(max = 639) {
  const [m, setM] = useState(false)
  useEffect(() => {
    const q = window.matchMedia(`(max-width: ${max}px)`)
    const f = () => setM(q.matches)
    f(); q.addEventListener('change', f)
    return () => q.removeEventListener('change', f)
  }, [max])
  return m
}

type Voce = { value?: string | number; color?: string }
export default function ChartLegend({ payload }: { payload?: readonly Voce[] }) {
  if (!payload?.length) return null
  return (
    <ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 px-2 pt-2 text-[11px] text-gray-600">
      {payload.map((p, i) => (
        <li key={i} className="inline-flex items-center gap-1 min-w-0">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
          <span className="truncate max-w-[130px]">{p.value}</span>
        </li>
      ))}
    </ul>
  )
}
