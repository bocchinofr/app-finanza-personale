export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-50">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-nucleo.png" alt="" width={56} height={56} className="mx-auto mb-3 w-14 h-14 rounded-2xl" />
          <h1 className="text-2xl font-semibold text-gray-900">Nucleo Finanza Personale</h1>
          <p className="text-sm text-gray-500 mt-1">Dashboard finanziaria</p>
        </div>
        {children}
      </div>
    </div>
  )
}
