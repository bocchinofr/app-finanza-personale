import { NextResponse } from 'next/server'
import { calcolaStressCredito } from '@/lib/stressCredito'

export const dynamic = 'force-dynamic'

// Dati di mercato pubblici (HYG/IEF da Yahoo): nessun dato dell'utente
export async function GET() {
  const stress = await calcolaStressCredito()
  if (!stress) return NextResponse.json({ error: 'Dati non disponibili' }, { status: 502 })
  return NextResponse.json(stress)
}
