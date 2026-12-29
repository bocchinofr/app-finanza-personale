// components/portfolio/AllocazioneDonut.tsx
'use client'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { fmtEuro } from '@/lib/portfolioFormat'

export interface FettaDonut {
  nome: string
  valore: number
  colore: string
}

export default function AllocazioneDonut({
  fette, centro, sub, altezza = 150, percentuali = false,
}: {
  fette: FettaDonut[]; centro: string; sub?: string; altezza?: number; percentuali?: boolean
}) {
  const positive = fette.filter(f => f.valore > 0)
  const vuoto = positive.length === 0
  const dati = vuoto ? [{ nome: '', valore: 1, colore: '#ececE1' }] : positive
  // Percentuale scritta dentro la fetta (omessa sulle fette troppo piccole)
  const etichetta = ({ cx, cy, midAngle, innerRadius, outerRadius, percent }: {
    cx?: number | string; cy?: number | string; midAngle?: number
    innerRadius?: number | string; outerRadius?: number | string; percent?: number
  }) => {
    if (!percent || percent < 0.06) return null
    const r = (Number(innerRadius) + Number(outerRadius)) / 2
    const a = (-(midAngle ?? 0) * Math.PI) / 180
    return (
      <text x={Number(cx) + r * Math.cos(a)} y={Number(cy) + r * Math.sin(a)} fill="#fff" fontSize={11} fontWeight={600}
        textAnchor="middle" dominantBaseline="central" pointerEvents="none">{Math.round(percent * 100)}%</text>
    )
  }
  return (
    <div className="relative w-full" style={{ height: altezza }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={dati} dataKey="valore" nameKey="nome"
            innerRadius="62%" outerRadius="92%" paddingAngle={vuoto ? 0 : 1.5} stroke="none" isAnimationActive={false} labelLine={false}
            label={percentuali && !vuoto ? etichetta : false}
          >
            {dati.map((f, i) => <Cell key={i} fill={f.colore} />)}
          </Pie>
          {!vuoto && <Tooltip wrapperStyle={{ zIndex: 10 }} formatter={(v, n) => [fmtEuro(Number(v)), String(n)]} />}
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span className="num-display text-base font-bold tabular-nums text-gray-900">{centro}</span>
        {sub && <span className="text-[11px] text-gray-400">{sub}</span>}
      </div>
    </div>
  )
}
