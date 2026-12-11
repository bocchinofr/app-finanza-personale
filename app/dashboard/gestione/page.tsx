'use client'
import LiquidTabs, { LiquidPanel } from '@/components/ui/LiquidTabs'
import { useGestione } from './useGestione'
import MovimentiTab from './MovimentiTab'
import CashFlowTab from './CashFlowTab'

export default function GestionePage() {
  const g = useGestione()
  const { tab, setTab, loading, movimenti, anno } = g

  if (loading) return <div className="flex items-center justify-center h-64 text-sm text-gray-400">Caricamento…</div>

  if (movimenti.length === 0) return (
    <div className="flex flex-col items-center justify-center h-64 gap-3">
      <p className="text-sm text-gray-500">Nessun dato per il {anno}.</p>
      <a href="/dashboard/upload" className="btn-primary text-sm">Importa dati</a>
    </div>
  )

  return (
    <div className="max-w-[1680px] mx-auto">
      {/* Sottomenu Gestione */}
      <LiquidTabs
        className="mb-4 sm:max-w-sm [&_button>span]:justify-center"
        value={tab} onChange={k => setTab(k as typeof tab)}
        items={[{ key: 'movimenti', label: 'Movimenti conto' }, { key: 'cashflow', label: 'Cash flow' }]}
      />
      <LiquidPanel k={tab}>
        {tab === 'cashflow' ? <CashFlowTab g={g} /> : <MovimentiTab g={g} />}
      </LiquidPanel>
    </div>
  )
}
