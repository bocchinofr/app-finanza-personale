import { NextResponse } from 'next/server'
import { calcolaStressCredito } from '@/lib/stressCredito'
import { nonAutorizzato, utenteCorrente } from '@/lib/apiAuth'

export const dynamic = 'force-dynamic'

// Dati di mercato pubblici (HYG/IEF da Yahoo), ma l'endpoint richiede login per evitare abusi
export async function GET() {
  if (!(await utenteCorrente())) return nonAutorizzato()
  const stress = await calcolaStressCredito()
  if (!stress) return NextResponse.json({ error: 'Dati non disponibili' }, { status: 502 })
  return NextResponse.json(stress)
}
