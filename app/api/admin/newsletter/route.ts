import { NextRequest, NextResponse } from 'next/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { sendNewsletterEmail } from '@/lib/sendEmail'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

type Admin = ReturnType<typeof createAdminClient>
type Auth = { ok: true; userId: string; email: string } | { ok: false; res: NextResponse }

// Solo utenti con profili.is_admin = true (JWT dell'utente, come "Aggiorna prezzi")
async function autorizza(req: NextRequest, admin: Admin): Promise<Auth> {
  const token = req.headers.get('authorization')?.replace('Bearer ', '')
  if (!token) return { ok: false, res: NextResponse.json({ error: 'Token mancante' }, { status: 401 }) }
  const anon = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)
  const { data, error } = await anon.auth.getUser(token)
  if (error || !data?.user) return { ok: false, res: NextResponse.json({ error: 'Token non valido' }, { status: 401 }) }
  const { data: p } = await admin.from('profili').select('is_admin').eq('user_id', data.user.id).single()
  if (!p?.is_admin) return { ok: false, res: NextResponse.json({ error: 'Accesso non autorizzato' }, { status: 403 }) }
  return { ok: true, userId: data.user.id, email: data.user.email ?? '' }
}

async function utentiAuth(admin: Admin) {
  const mappa = new Map<string, string>()
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    for (const u of data.users) if (u.email) mappa.set(u.id, u.email)
    if (data.users.length < 1000) break
  }
  return mappa
}

export async function GET(req: NextRequest) {
  const admin = createAdminClient()
  const a = await autorizza(req, admin)
  if (!a.ok) return a.res
  try {
    const [emails, { data: profili }, { data: storico }] = await Promise.all([
      utentiAuth(admin),
      admin.from('profili').select('user_id, nome_visualizzato, newsletter_attiva'),
      admin.from('newsletter_invii')
        .select('id, created_at, oggetto, destinatari, inviati, errori, stato')
        .order('created_at', { ascending: false }).limit(20),
    ])
    const destinatari = (profili ?? [])
      .filter((p: { user_id: string }) => emails.has(p.user_id))
      .map((p: { user_id: string; nome_visualizzato: string | null; newsletter_attiva: boolean | null }) => ({
        user_id: p.user_id,
        email: emails.get(p.user_id)!,
        nome: p.nome_visualizzato,
        attiva: p.newsletter_attiva !== false,
      }))
    return NextResponse.json({ destinatari, storico: storico ?? [] })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Errore' }, { status: 500 })
  }
}

const pausa = (ms: number) => new Promise(r => setTimeout(r, ms))

export async function POST(req: NextRequest) {
  const admin = createAdminClient()
  const a = await autorizza(req, admin)
  if (!a.ok) return a.res

  const body = await req.json().catch(() => ({}))
  const azione: string = body.azione
  const oggetto = String(body.oggetto ?? '').trim()
  const corpo = String(body.corpo ?? '')

  try {
    // Screenshot: il client li ridimensiona e li manda in base64 (JPEG)
    if (azione === 'immagine') {
      const dati = String(body.dati ?? '')
      if (!dati || dati.length > 3_500_000) return NextResponse.json({ error: 'Immagine mancante o troppo grande' }, { status: 400 })
      const path = `${new Date().getFullYear()}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
      const { error } = await admin.storage.from('newsletter').upload(path, Buffer.from(dati, 'base64'), { contentType: 'image/jpeg' })
      if (error) throw error
      return NextResponse.json({ url: admin.storage.from('newsletter').getPublicUrl(path).data.publicUrl })
    }

    if (azione === 'prova') {
      if (!oggetto || !corpo.trim()) return NextResponse.json({ error: 'Oggetto e testo obbligatori' }, { status: 400 })
      const { data: p } = await admin.from('profili').select('nome_visualizzato').eq('user_id', a.userId).single()
      await sendNewsletterEmail(a.email, { oggetto, corpo, userId: a.userId, nome: p?.nome_visualizzato, prefissoOggetto: '[PROVA] ' })
      return NextResponse.json({ ok: true, a: a.email })
    }

    if (azione === 'avvia') {
      if (!oggetto || !corpo.trim()) return NextResponse.json({ error: 'Oggetto e testo obbligatori' }, { status: 400 })
      const { data, error } = await admin.from('newsletter_invii')
        .insert({ creato_da: a.userId, oggetto, corpo, destinatari: Number(body.totale) || 0 })
        .select('id').single()
      if (error) throw error
      return NextResponse.json({ invioId: data.id })
    }

    // Invio a blocchi (il client manda pochi id per volta per restare nei limiti di tempo di Vercel)
    if (azione === 'invia') {
      const ids: string[] = Array.isArray(body.userIds) ? body.userIds.map(String).slice(0, 30) : []
      const invioId = String(body.invioId ?? '')
      if (!invioId || ids.length === 0) return NextResponse.json({ error: 'Parametri mancanti' }, { status: 400 })
      const [emails, { data: profili }] = await Promise.all([
        utentiAuth(admin),
        admin.from('profili').select('user_id, nome_visualizzato, newsletter_attiva').in('user_id', ids),
      ])
      const prof = new Map((profili ?? []).map((p: { user_id: string; nome_visualizzato: string | null; newsletter_attiva: boolean | null }) => [p.user_id, p]))
      let inviati = 0, errori = 0, esclusi = 0
      let ultimoErrore = ''
      for (const id of ids) {
        const email = emails.get(id)
        const p = prof.get(id)
        if (!email || p?.newsletter_attiva === false) { esclusi++; continue }
        try {
          await sendNewsletterEmail(email, { oggetto, corpo, userId: id, nome: p?.nome_visualizzato })
          inviati++
        } catch (e) {
          errori++
          ultimoErrore = e instanceof Error ? e.message : 'Errore invio'
          console.error('Newsletter: invio fallito', id, ultimoErrore)
        }
        await pausa(250)
      }
      const { data: riga } = await admin.from('newsletter_invii').select('inviati, errori').eq('id', invioId).single()
      await admin.from('newsletter_invii')
        .update({ inviati: (riga?.inviati ?? 0) + inviati, errori: (riga?.errori ?? 0) + errori })
        .eq('id', invioId)
      return NextResponse.json({ inviati, errori, esclusi, ultimoErrore })
    }

    if (azione === 'fine') {
      await admin.from('newsletter_invii').update({ stato: 'completato' }).eq('id', String(body.invioId ?? ''))
      return NextResponse.json({ ok: true })
    }

    return NextResponse.json({ error: 'Azione non valida' }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Errore' }, { status: 500 })
  }
}
