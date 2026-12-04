// app/dashboard/loading.tsx
// Scheletro mostrato durante la navigazione tra le pagine della dashboard.
export default function DashboardLoading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Caricamento">
      <div className="h-6 w-40 rounded bg-gray-200" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map(i => <div key={i} className="h-36 rounded-2xl bg-gray-100" />)}
      </div>
      <div className="h-64 rounded-2xl bg-gray-100" />
    </div>
  )
}
