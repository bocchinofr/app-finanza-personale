// components/ui/AvvisoPrezzi.tsx
// Banner di avviso quando le quotazioni live non sono disponibili: i valori
// ricadono sul prezzo di carico e il patrimonio può risultare sottostimato.
'use client'

export default function AvvisoPrezzi({ ticker, erroreRete = false }: {
  ticker: string[]
  /** true se la chiamata alle quotazioni è fallita del tutto (non solo per alcuni ticker) */
  erroreRete?: boolean
}) {
  if (!erroreRete && ticker.length === 0) return null
  return (
    <div role="status" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
        strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 shrink-0" aria-hidden="true">
        <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
        <path d="M12 9v4M12 17h.01" />
      </svg>
      <div>
        <p className="font-medium">Prezzi non aggiornati</p>
        <p className="mt-0.5 text-amber-800">
          {erroreRete
            ? 'Impossibile ottenere le quotazioni: gli investimenti sono valorizzati al prezzo di carico, quindi patrimonio e plus/minus possono essere sottostimati.'
            : <>Quotazione non disponibile per {ticker.join(', ')}: {ticker.length === 1 ? 'è valorizzato' : 'sono valorizzati'} al prezzo di carico (plus/minus a zero).</>}
        </p>
      </div>
    </div>
  )
}
