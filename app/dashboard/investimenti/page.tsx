'use client'
// app/dashboard/investimenti/page.tsx
// Investimenti: Posizioni, Accumulo, Alert e Analisi.
import AnalisiPortafoglio from '@/components/portfolio/AnalisiPortafoglio'
import LiquidTabs, { LiquidPanel } from '@/components/ui/LiquidTabs'
import InfoBox from '@/components/ui/InfoBox'
import { useGestione } from '../gestione/useGestione'
import PortafoglioTab from '../gestione/PortafoglioTab'

export default function InvestimentiPage() {
  const g = useGestione('investimenti')
  const { tab, setTab, loading, portafoglio, prezziAttuali, ultimaLiquidita, simPrefill, setSimPrefill, alertNuovo } = g

  if (loading) return <div className="flex items-center justify-center h-64 text-sm text-gray-400">Caricamento…</div>

  return (
    <div className="max-w-[1680px] mx-auto">
      <div className="mb-4 flex items-center gap-2">
        <LiquidTabs
          className="flex-1 min-w-0 sm:max-w-xl [&_button]:text-center [&_button>span]:justify-center [&_button_span]:text-[13px]"
          value={tab} onChange={k => setTab(k as typeof tab)}
          items={[
            { key: 'portafoglio', label: 'Posizioni' },
            { key: 'piano', label: 'Accumulo' },
            { key: 'alert', label: alertNuovo ? 'Alert •' : 'Alert' },
            { key: 'analisi', label: 'Analisi' },
          ]}
        />
        <InfoBox title="Come funziona">
          <p><strong>Posizioni</strong>: i tuoi asset, i prezzi e le soglie di notifica.</p>
          <p><strong>Accumulo</strong>: riserva, tranche e regole per comprare sui ribassi.</p>
          <p><strong>Alert</strong>: dettaglio dell&apos;ultimo avviso scattato; il pallino indica una novità.</p>
          <p><strong>Analisi</strong>: esposizione effettiva e simulatore.</p>
        </InfoBox>
      </div>
      <LiquidPanel k={tab}>
        {tab === 'analisi' ? (
          <AnalisiPortafoglio
            portafoglio={portafoglio}
            prezziAttuali={prezziAttuali}
            liquidita={ultimaLiquidita?.total ?? 0}
            prefill={simPrefill}
            onPrefillConsumed={() => setSimPrefill(null)}
          />
        ) : <PortafoglioTab g={g} />}
      </LiquidPanel>
    </div>
  )
}
