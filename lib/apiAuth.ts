// lib/apiAuth.ts
// Helper di autenticazione per le route API (sessione Supabase da cookie + segreto cron).
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'

// Utente loggato dal cookie di sessione (lo stesso che usa il client browser).
export async function utenteCorrente() {
  const store = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => store.getAll(), setAll: () => {} } }
  )
  const { data } = await supabase.auth.getUser()
  return data.user ?? null
}

export const nonAutorizzato = () =>
  NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })

// Segreto dei cron GitHub Actions. Se CRON_SECRET non è configurato rifiuta sempre
// (prima "Bearer undefined" sarebbe stato accettato).
export function cronAutorizzato(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const atteso = Buffer.from(`Bearer ${secret}`)
  const dato = Buffer.from(req.headers.get('authorization') ?? '')
  return atteso.length === dato.length && timingSafeEqual(atteso, dato)
}

// Ticker Yahoo: lettere, numeri e . ^ = - (es. ENI.MI, ^GSPC, EURUSD=X)
export const TICKER_VALIDO = /^[A-Za-z0-9.^=-]{1,15}$/
