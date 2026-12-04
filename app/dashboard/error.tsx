// app/dashboard/error.tsx
// Error boundary per tutte le pagine della dashboard: mostra un messaggio chiaro
// con "Riprova" invece di una pagina bianca.
'use client'

import { useEffect } from 'react'

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error('Errore dashboard:', error) }, [error])
  return (
    <div className="mx-auto mt-16 max-w-md rounded-2xl border border-red-100 bg-white p-6 text-center shadow-sm">
      <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-600">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" />
        </svg>
      </div>
      <h2 className="text-base font-semibold text-gray-900">Qualcosa è andato storto</h2>
      <p className="mt-1 text-sm text-gray-500">Non è stato possibile caricare questa pagina. I tuoi dati non sono stati modificati.</p>
      {error.digest && <p className="mt-2 text-xs text-gray-400">Codice: {error.digest}</p>}
      <button onClick={reset} className="mt-4 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-700">
        Riprova
      </button>
    </div>
  )
}
