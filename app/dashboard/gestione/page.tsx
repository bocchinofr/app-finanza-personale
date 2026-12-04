'use client'
import AnalisiPortafoglio from '@/components/portfolio/AnalisiPortafoglio'
import SegmentedControl from '@/components/ui/SegmentedControl'
import { useGestione } from './useGestione'
import MovimentiTab from './MovimentiTab'
import CashFlowTab from './CashFlowTab'
import PortafoglioTab from './PortafoglioTab'

export default function GestionePage() {
  const g = useGestione()
  const { tab, setTab, loading, movimenti, anno, portafoglio, prezziAttuali, ultimaLiquidita, simPrefill, setSimPrefill } = g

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
      <div className="mb-4 overflow-x-auto">
        <SegmentedControl
          ariaLabel="Sezioni di Gestione" value={tab} onChange={setTab}
          options={[
            { value: 'movimenti', label: 'Movimenti conto' },
            { value: 'cashflow', label: 'Cash flow' },
            { value: 'portafoglio', label: 'Portafoglio' },
            { value: 'analisi', label: 'Analisi' },
          ]}
        />
      </div>

      {tab === 'movimenti' && <MovimentiTab g={g} />}
      {tab === 'cashflow' && <CashFlowTab g={g} />}
      {/* Analisi portafoglio (look-through) */}
      {tab === 'analisi' && (
        <AnalisiPortafoglio
          portafoglio={portafoglio}
          prezziAttuali={prezziAttuali}
          liquidita={ultimaLiquidita?.total ?? 0}
          prefill={simPrefill}
          onPrefillConsumed={() => setSimPrefill(null)}
        />
      )}
      {tab === 'portafoglio' && <PortafoglioTab g={g} />}
    </div>
  )
}
