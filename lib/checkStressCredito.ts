// lib/checkStressCredito.ts
// Alert sull'indice di stress credito (HYG/IEF). Stessa logica edge-triggered degli altri alert:
// notifica solo al passaggio "nessuna soglia superata" -> "almeno una superata".
import type { SupabaseClient } from '@supabase/supabase-js'
import { sogliePerse, calcolaStressCredito, type StressCredito, type SoglieStress } from '@/lib/stressCredito'
import { sendStressCreditoEmail } from '@/lib/sendEmail'

interface SettingsRow extends SoglieStress {
  user_id: string
  attivo: boolean
  in_breach: boolean
}

const STATO_LABEL = { calmo: 'Calmo', attenzione: 'Attenzione', stress: 'Stress' } as const
const pct = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1).replace('.', ',')}%`

/** Utenti con il monitoraggio stress credito attivo. */
export async function utentiStressAttivi(admin: SupabaseClient): Promise<string[]> {
  const { data } = await admin.from('stress_credito_settings').select('user_id').eq('attivo', true)
  return ((data as { user_id: string }[] | null) ?? []).map(r => r.user_id)
}

export async function utenteStressAttivo(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await admin.from('stress_credito_settings').select('attivo').eq('user_id', userId).maybeSingle()
  return !!(data as { attivo: boolean } | null)?.attivo
}

/** Per la mail di alert portafoglio: indice di stress aggiornato se il monitoraggio dell'utente è attivo, altrimenti null. */
export async function stressPerMailAlert(admin: SupabaseClient, userId: string): Promise<StressCredito | null> {
  if (!(await utenteStressAttivo(admin, userId))) return null
  try { return await calcolaStressCredito() } catch { return null }
}

export async function checkStressCreditoForUser(
  admin: SupabaseClient,
  userId: string,
  stress: StressCredito
): Promise<{ nuovaNotifica: boolean; emailInviata: boolean }> {
  const { data } = await admin
    .from('stress_credito_settings')
    .select('user_id, attivo, in_breach, soglia_sett_pct, soglia_mese_pct, soglia_sett_giu_pct, soglia_mese_giu_pct, soglia_minimo_pct, soglia_massimo_pct')
    .eq('user_id', userId)
    .maybeSingle()
  const s = data as SettingsRow | null
  if (!s?.attivo) return { nuovaNotifica: false, emailInviata: false }

  const perse = sogliePerse(stress, s)
  const inBreach = perse.length > 0

  if (!inBreach) {
    if (s.in_breach) await admin.from('stress_credito_settings').update({ in_breach: false }).eq('user_id', userId)
    return { nuovaNotifica: false, emailInviata: false }
  }
  if (s.in_breach) return { nuovaNotifica: false, emailInviata: false } // già notificato, attende il rientro

  const testo = perse.map(p => `${pct(p.valore)} ${p.etichetta} (soglia ${p.soglia >= 0 ? '+' : '−'}${Math.abs(p.soglia)}%)`).join(' · ')
  const tutteInCalo = perse.every(p => p.direzione === 'giu')
  const messaggio = `Stress credito ${tutteInCalo ? 'in calo' : 'in aumento'} (HYG/IEF): ${testo} · stato ${STATO_LABEL[stress.stato]}`

  await admin.from('notifiche').insert({
    user_id: userId, portafoglio_id: null, tipo: 'stress_credito', messaggio,
  })
  await admin.from('stress_credito_settings')
    .update({ in_breach: true, ultima_notifica_at: new Date().toISOString() })
    .eq('user_id', userId)

  let emailInviata = false
  const { data: userData } = await admin.auth.admin.getUserById(userId)
  const email = userData?.user?.email
  if (email) {
    const { data: profilo } = await admin.from('profili').select('nome_visualizzato').eq('user_id', userId).maybeSingle()
    try {
      await sendStressCreditoEmail(email, {
        stress, perse,
        nomeUtente: (profilo as { nome_visualizzato: string | null } | null)?.nome_visualizzato ?? null,
        appUrl: process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? null,
      })
      emailInviata = true
    } catch (err) {
      console.error(`Errore invio email stress credito a ${email}:`, err)
    }
  }
  return { nuovaNotifica: true, emailInviata }
}
