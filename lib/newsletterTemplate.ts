// lib/newsletterTemplate.ts
// Template newsletter (client-safe: nessuna dipendenza server). Usato dall'anteprima
// in Admin e dall'invio reale. Testo in markdown semplice:
//   # / ## / ### titoli · **grassetto** · *corsivo* · - elenchi · --- linea
//   [testo](https://...) link · ![descrizione](https://...) immagine
//   un link da solo su una riga diventa un pulsante
// Segnaposto: {{nome}} {{link}} (link all'app)

export const NEWSLETTER_BRAND = {
  nome: 'App Nucleo Finanza Personale',
  tagline: 'Patrimonio, accumulo e FIRE in un solo posto',
  colore: '#4a5d43',
  sfondo: '#f7f6f0',
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function applicaSegnaposto(testo: string, nome?: string | null, appUrl?: string | null) {
  const n = (nome ?? '').trim()
  // senza nome si toglie anche lo spazio prima ("Ciao {{nome}}," -> "Ciao,")
  const conNome = n ? testo.replace(/\{\{nome\}\}/g, n) : testo.replace(/\s?\{\{nome\}\}/g, '')
  return conNome.replace(/\{\{link\}\}/g, appUrl ?? '#')
}

function inline(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g, (_m, alt: string, url: string) =>
      `<img src="${url}" alt="${alt}" width="520" style="display:block;max-width:100%;height:auto;margin:14px 0;border-radius:10px;border:1px solid #e4e1d6;">`)
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+|#)\)/g, (_m, t: string, url: string) =>
      `<a href="${url}" style="color:${NEWSLETTER_BRAND.colore};font-weight:600;">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
}

export function markdownToHtml(md: string): string {
  const righe = esc(md.replace(/\r\n/g, '\n')).split('\n')
  const out: string[] = []
  let par: string[] = []
  let lista: string[] = []
  const chiudiPar = () => {
    if (par.length) out.push(`<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#2d2a26;">${par.join('<br>')}</p>`)
    par = []
  }
  const chiudiLista = () => {
    if (lista.length) {
      out.push(`<ul style="margin:0 0 14px;padding-left:20px;font-size:15px;line-height:1.6;color:#2d2a26;">${lista.map(l => `<li style="margin-bottom:6px;">${l}</li>`).join('')}</ul>`)
    }
    lista = []
  }
  for (const raw of righe) {
    const r = raw.trim()
    if (!r) { chiudiPar(); chiudiLista(); continue }
    let m: RegExpMatchArray | null
    if ((m = r.match(/^(#{1,3})\s+(.*)$/))) {
      chiudiPar(); chiudiLista()
      const liv = m[1].length
      const size = liv === 1 ? 24 : liv === 2 ? 18 : 15
      out.push(`<h${liv + 1} style="margin:22px 0 8px;font-family:Georgia,'Times New Roman',serif;font-size:${size}px;line-height:1.3;color:${NEWSLETTER_BRAND.colore};">${inline(m[2])}</h${liv + 1}>`)
    } else if (/^---+$/.test(r)) {
      chiudiPar(); chiudiLista()
      out.push('<hr style="border:0;border-top:1px solid #e4e1d6;margin:20px 0;">')
    } else if ((m = r.match(/^[-•]\s+(.*)$/))) {
      chiudiPar()
      lista.push(inline(m[1]))
    } else if ((m = r.match(/^\[([^\]]+)\]\(((?:https?:\/\/)[^\s)]+|#)\)$/))) {
      chiudiPar(); chiudiLista()
      out.push(`<p style="margin:6px 0 18px;"><a href="${m[2]}" style="display:inline-block;background:${NEWSLETTER_BRAND.colore};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:11px 20px;border-radius:8px;">${m[1]}</a></p>`)
    } else {
      chiudiLista()
      par.push(inline(r))
    }
  }
  chiudiPar(); chiudiLista()
  return out.join('\n')
}

export function renderNewsletter(o: {
  corpo: string
  nome?: string | null
  appUrl?: string | null
  /** link "Annulla iscrizione" (in anteprima '#') */
  unsubUrl?: string | null
}): string {
  const corpo = markdownToHtml(applicaSegnaposto(o.corpo, o.nome, o.appUrl))
  const b = NEWSLETTER_BRAND
  // il logo deve essere un URL assoluto https (i client di posta bloccano SVG e data-URI)
  const logoUrl = `${o.appUrl ?? ''}/logo-nucleo-chiaro.png`
  return `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#efede4;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efede4;padding:24px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <tr><td style="background:${b.colore};padding:20px 28px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="padding-right:14px;vertical-align:middle;"><img src="${logoUrl}" alt="" width="44" height="44" style="display:block;border-radius:10px;border:0;"></td>
        <td style="vertical-align:middle;">
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:1.2;color:#ffffff;letter-spacing:.2px;">${b.nome}</div>
          <div style="font-size:12px;color:#d6e0d0;margin-top:3px;">${b.tagline}</div>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:26px 28px 8px;">${corpo}</td></tr>
    <tr><td style="padding:8px 28px 24px;">
      <div style="border-top:1px solid #e4e1d6;padding-top:14px;font-size:11px;line-height:1.55;color:#8a8677;">
        Hai ricevuto questa email perché sei registrato a <strong>${b.nome}</strong>. Le informazioni sono indicative e non costituiscono consulenza finanziaria.<br>
        <a href="${o.unsubUrl ?? '#'}" style="color:#8a8677;text-decoration:underline;">Annulla iscrizione alla newsletter</a>
      </div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`
}
