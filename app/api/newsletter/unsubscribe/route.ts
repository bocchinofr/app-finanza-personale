import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabaseAdmin'
import { tokenDisiscrizioneValido } from '@/lib/sendEmail'

export const dynamic = 'force-dynamic'

// Pagina pubblica "Annulla iscrizione": il GET mostra solo la conferma (i client di posta
// precaricano i link), l'annullamento avviene col POST (anche one-click da List-Unsubscribe).
function pagina(titolo: string, testo: string, azione?: string) {
  const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titolo}</title></head>
<body style="margin:0;background:#efede4;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;color:#2d2a26;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px;">
<div style="max-width:420px;background:#fff;border-radius:14px;padding:28px;text-align:center;">
<div style="font-family:Georgia,serif;font-size:22px;color:#4a5d43;margin-bottom:12px;">App Nucleo Finanza Personale</div>
<h1 style="font-size:17px;margin:0 0 8px;">${titolo}</h1>
<p style="font-size:14px;line-height:1.5;color:#55524a;margin:0 0 18px;">${testo}</p>
${azione ? `<form method="POST" action="${azione}"><button type="submit" style="background:#4a5d43;color:#fff;border:0;border-radius:8px;padding:11px 20px;font-size:14px;font-weight:600;cursor:pointer;">Conferma annullamento</button></form>` : ''}
</div></body></html>`
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

function parametri(req: NextRequest) {
  const u = req.nextUrl.searchParams.get('u') ?? ''
  const t = req.nextUrl.searchParams.get('t') ?? ''
  return { u, t, ok: !!u && tokenDisiscrizioneValido(u, t) }
}

export async function GET(req: NextRequest) {
  const { u, t, ok } = parametri(req)
  if (!ok) return pagina('Link non valido', 'Il link non è valido o è scaduto. Puoi gestire la newsletter anche dal tuo Profilo nell’app.')
  return pagina('Annulla iscrizione', 'Non riceverai più le newsletter. Gli alert dell’app non sono interessati.',
    `/api/newsletter/unsubscribe?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}`)
}

export async function POST(req: NextRequest) {
  const { u, ok } = parametri(req)
  if (!ok) return pagina('Link non valido', 'Il link non è valido o è scaduto.')
  const { error } = await createAdminClient().from('profili').update({ newsletter_attiva: false }).eq('user_id', u)
  if (error) return pagina('Errore', 'Non è stato possibile annullare l’iscrizione. Riprova o usa il Profilo nell’app.')
  return pagina('Iscrizione annullata', 'Non riceverai più le newsletter. Puoi riattivarle in qualsiasi momento dal Profilo nell’app.')
}
