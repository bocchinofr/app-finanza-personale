// app/api/account/route.ts
// Diritti dell'utente sui propri dati:
//  GET    -> esporta tutti i dati dell'utente loggato in un file JSON
//  DELETE -> elimina tutti i dati e l'account (richiede di scrivere la propria email)
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { utenteCorrente, nonAutorizzato } from '@/lib/apiAuth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Tabelle con colonna user_id. L'ordine è quello di cancellazione:
// prima i "figli", profili per ultimo.
const TABELLE = [
  'notifiche', 'accumulo_tranche', 'accumulo_asset', 'alert_soglie', 'etf_composizione',
  'portafoglio_storico', 'portafoglio', 'movimenti', 'liquidita', 'conto_flags',
  'interessi_storico', 'medie_storiche', 'storico_annuale', 'patrimonio_storico',
  'fire_snapshot', 'fondo_pensione', 'regole_riconciliazione', 'stress_credito_settings',
  'profili',
]

type Admin = ReturnType<typeof createAdminClient>

// Legge tutte le righe di una tabella (Supabase restituisce max 1000 righe per richiesta).
async function leggiTutto(admin: Admin, tabella: string, userId: string) {
  const righe: unknown[] = []
  for (let da = 0; da < 100000; da += 1000) {
    const { data, error } = await admin
      .from(tabella).select('*').eq('user_id', userId).order('id').range(da, da + 999)
    if (error) {
      // tabella senza colonna "id": una sola richiesta senza ordinamento
      if (da === 0) {
        const r = await admin.from(tabella).select('*').eq('user_id', userId)
        if (r.error) throw new Error(r.error.message)
        return r.data ?? []
      }
      throw new Error(error.message)
    }
    righe.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return righe
}

export async function GET() {
  const user = await utenteCorrente()
  if (!user) return nonAutorizzato()

  const admin = createAdminClient()
  const dati: Record<string, unknown[]> = {}
  const errori: Record<string, string> = {}
  for (const t of TABELLE) {
    try { dati[t] = await leggiTutto(admin, t, user.id) }
    catch (e) { errori[t] = e instanceof Error ? e.message : 'errore' }
  }

  const oggi = new Date().toISOString().slice(0, 10)
  const corpo = JSON.stringify(
    { versione: 1, esportato_il: new Date().toISOString(), utente: { id: user.id, email: user.email }, dati, errori },
    null, 2
  )
  return new NextResponse(corpo, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="nucleo-dati-${oggi}.json"`,
      'Cache-Control': 'no-store',
    },
  })
}

export async function DELETE(req: NextRequest) {
  const user = await utenteCorrente()
  if (!user) return nonAutorizzato()

  const body = await req.json().catch(() => ({}))
  const conferma = String(body?.conferma ?? '').trim().toLowerCase()
  if (!user.email || conferma !== user.email.toLowerCase()) {
    return NextResponse.json({ error: 'Conferma non valida: scrivi la tua email.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: p } = await admin.from('profili').select('is_admin').eq('user_id', user.id).maybeSingle()
  if (p?.is_admin) {
    return NextResponse.json({ error: "L'account admin non si elimina da qui." }, { status: 403 })
  }

  // Due giri: se un vincolo blocca una tabella al primo giro, al secondo di solito passa.
  let rimaste = [...TABELLE]
  for (let giro = 0; giro < 2 && rimaste.length > 0; giro++) {
    const fallite: string[] = []
    for (const t of rimaste) {
      const { error } = await admin.from(t).delete().eq('user_id', user.id)
      if (error) fallite.push(t)
    }
    rimaste = fallite
  }
  if (rimaste.length > 0) {
    return NextResponse.json(
      { error: `Cancellazione incompleta (${rimaste.join(', ')}). L'account non è stato eliminato: riprova o contattami.` },
      { status: 500 }
    )
  }

  const { error: delErr } = await admin.auth.admin.deleteUser(user.id)
  if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
