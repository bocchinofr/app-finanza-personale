import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { checkAlertsForUser, checkComposizioniEtf } from '@/lib/checkAlertsCore'
import { calcolaStressCredito } from '@/lib/stressCredito'
import { checkStressCreditoForUser, utentiStressAttivi } from '@/lib/checkStressCredito'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })
  }

  const admin = createAdminClient()

  const { data: soglieData, error: soglieErr } = await admin
    .from('alert_soglie')
    .select('user_id')
    .eq('attivo', true)
  if (soglieErr) {
    return NextResponse.json({ error: soglieErr.message }, { status: 500 })
  }
  const userIds = [...new Set((soglieData ?? []).map((s: { user_id: string }) => s.user_id))]

  let notifiche = 0
  for (const userId of userIds) {
    const result = await checkAlertsForUser(admin, userId)
    notifiche += result.nuoveNotifiche
  }

  // Indice di stress credito (HYG/IEF): calcolato una volta, valutato per ogni utente con il toggle attivo
  let notificheStress = 0
  const utentiStress = await utentiStressAttivi(admin)
  if (utentiStress.length > 0) {
    const stress = await calcolaStressCredito()
    if (stress) {
      for (const userId of utentiStress) {
        const r = await checkStressCreditoForUser(admin, userId, stress)
        if (r.nuovaNotifica) notificheStress++
      }
    }
  }

  // Promemoria verifica composizioni ETF (condivise per l'admin, personali per gli utenti)
  let notificheComposizioni = 0
  try { notificheComposizioni = (await checkComposizioniEtf(admin)).notifiche } catch (err) { console.error('Errore promemoria composizioni ETF:', err) }

  return NextResponse.json({ ok: true, utentiControllati: userIds.length, notifiche, notificheStress, notificheComposizioni })
}
