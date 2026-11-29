// components/patrimonio/RisparmioFireCard.tsx
// Un solo pulsante che raggruppa Risparmio dell'anno e FIRE: in pagina restano due righe,
// il dettaglio si apre in un piccolo popup (meno densità di informazioni).
'use client'

import { useState } from 'react'
import Link from 'next/link'
import Drawer from '@/components/ui/Drawer'
import { IconChevronRight } from '@/components/ui/Icons'
import { MiniStat, type Tone } from '@/components/ui/KpiCard'

export default function RisparmioFireCard({
  anno, caricato, risparmio, entrate, uscite, tasso, fireValore, fireDettaglio,
}: {
  anno: number
  /** false finché i flussi dell'anno non sono stati caricati */
  caricato: boolean
  /** valori già formattati (es. "+12.300 €") */
  risparmio: { testo: string; tone: Tone }
  entrate: string
  uscite: string
  /** tasso di risparmio in %, null se non calcolabile */
  tasso: number | null
  fireValore: string
  fireDettaglio: string
}) {
  const [aperto, setAperto] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setAperto(true)}
        className="card !p-4 h-full w-full text-left group hover:border-brand-200 hover:shadow-sm transition-all"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-[13px] font-medium text-gray-600">
            <span className="h-2.5 w-2.5 rounded-full bg-[#5d8a7a]" />Risparmio e FIRE
          </p>
          <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-brand-700 group-hover:underline">
            Dettagli <IconChevronRight size={12} />
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-gray-500 truncate">Risparmio {anno}</p>
            <p className={`num-display text-lg font-semibold leading-tight mt-0.5 ${
              !caricato ? 'text-gray-400' : risparmio.tone === 'negative' ? 'text-red-700' : 'text-green-700'
            }`}>{caricato ? risparmio.testo : '…'}</p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-gray-500">FIRE</p>
            <p className="num-display text-lg font-semibold leading-tight mt-0.5 text-gray-900">{fireValore}</p>
          </div>
        </div>
      </button>

      <Drawer open={aperto} onClose={() => setAperto(false)} title="Risparmio e FIRE" variant="center">
        <div className="space-y-5">
          <section>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-gray-900">Risparmio {anno}</p>
              <span className={`rounded-full text-[11px] font-semibold px-2 py-0.5 ${
                tasso == null ? 'bg-surface-100 text-gray-400'
                : tasso >= 0 ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
              }`}>
                {tasso == null ? 'N/D' : `Tasso ${tasso.toFixed(0)}%`}
              </span>
            </div>
            <p className={`num-display text-2xl font-semibold mt-1 ${risparmio.tone === 'negative' ? 'text-red-700' : 'text-green-700'}`}>
              {caricato ? risparmio.testo : '…'}
            </p>
            {caricato && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <MiniStat label="Entrate" value={entrate} tone="positive" />
                <MiniStat label="Uscite" value={uscite} />
              </div>
            )}
            <Link href="/dashboard/gestione?tab=cashflow" className="mt-2 inline-flex items-center gap-0.5 text-[12px] font-medium text-brand-700 hover:underline">
              Apri Cash flow <IconChevronRight size={12} />
            </Link>
          </section>

          <section className="pt-4 border-t border-surface-100">
            <p className="text-[13px] font-semibold text-gray-900">FIRE</p>
            <p className="num-display text-2xl font-semibold mt-1 text-gray-900">{fireValore}</p>
            <p className="mt-1 text-[12px] text-gray-500">{fireDettaglio}</p>
            <Link href="/dashboard/fire" className="mt-2 inline-flex items-center gap-0.5 text-[12px] font-medium text-brand-700 hover:underline">
              Apri FIRE <IconChevronRight size={12} />
            </Link>
          </section>
        </div>
      </Drawer>
    </>
  )
}
