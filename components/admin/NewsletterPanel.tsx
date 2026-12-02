'use client'
// components/admin/NewsletterPanel.tsx
// Admin → Newsletter: scrivi (markdown semplice + screenshot), vedi l'anteprima con
// header/footer standard, scegli i destinatari, invia una prova e poi la newsletter.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import Drawer from '@/components/ui/Drawer'
import InfoBox from '@/components/ui/InfoBox'
import SegmentedControl from '@/components/ui/SegmentedControl'
import { renderNewsletter, applicaSegnaposto } from '@/lib/newsletterTemplate'

export interface NewsletterUtente {
  user_id: string
  email: string
  nome_visualizzato: string | null
  google_sheet_id: string | null
  risk_profile_label: string | null
}
interface Anagrafica { user_id: string; email: string; nome: string | null; attiva: boolean }
interface Invio { id: string; created_at: string; oggetto: string; destinatari: number; inviati: number; errori: number; stato: string }

type Modo = 'tutti' | 'filtri' | 'manuale'
const BLOCCO = 15
const LIMITE_GMAIL = 450

const STARTER = `Ciao {{nome}},

scrivi qui il testo della newsletter.

## Un titolo di sezione

- un punto elenco
- un altro punto

[Apri l'app →]({{link}})`

export default function NewsletterPanel({ stats }: { stats: NewsletterUtente[] }) {
  const supabase = createClient()
  const taRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const [oggetto, setOggetto] = useState('')
  const [corpo, setCorpo] = useState(STARTER)
  const [vista, setVista] = useState<'scrivi' | 'anteprima'>('scrivi')
  const [modo, setModo] = useState<Modo>('tutti')
  const [fogli, setFogli] = useState<'tutti' | 'con' | 'senza'>('tutti')
  const [rischio, setRischio] = useState('')
  const [manuali, setManuali] = useState<Set<string>>(new Set())
  const [ricerca, setRicerca] = useState('')
  const [anagrafica, setAnagrafica] = useState<Record<string, Anagrafica>>({})
  const [storico, setStorico] = useState<Invio[]>([])
  const [conferma, setConferma] = useState(false)
  const [invio, setInvio] = useState<{ fatti: number; totale: number; errori: number } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const chiama = useCallback(async (method: 'GET' | 'POST', body?: unknown) => {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch('/api/admin/newsletter', {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
      body: body ? JSON.stringify(body) : undefined,
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error ?? 'Errore')
    return json
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const carica = useCallback(async () => {
    try {
      const j = await chiama('GET')
      const m: Record<string, Anagrafica> = {}
      for (const d of j.destinatari as Anagrafica[]) m[d.user_id] = d
      setAnagrafica(m)
      setStorico(j.storico as Invio[])
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Errore nel caricamento')
    }
  }, [chiama])

  useEffect(() => { carica() }, [carica])
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(''), 5000)
    return () => clearTimeout(t)
  }, [msg])

  const etichetteRischio = useMemo(
    () => [...new Set(stats.map(s => s.risk_profile_label).filter((x): x is string => !!x))],
    [stats]
  )

  // Destinatari scelti (prima dell'esclusione dei disiscritti)
  const scelti = useMemo(() => {
    if (modo === 'tutti') return stats
    if (modo === 'manuale') return stats.filter(s => manuali.has(s.user_id))
    return stats.filter(s => {
      if (fogli === 'con' && !s.google_sheet_id) return false
      if (fogli === 'senza' && s.google_sheet_id) return false
      if (rischio && s.risk_profile_label !== rischio) return false
      return true
    })
  }, [stats, modo, fogli, rischio, manuali])
  const disiscritti = scelti.filter(s => anagrafica[s.user_id]?.attiva === false)
  const destinatari = scelti.filter(s => anagrafica[s.user_id]?.attiva !== false)

  const html = useMemo(
    () => renderNewsletter({ corpo, nome: 'Mario', appUrl: '#', unsubUrl: '#' }),
    [corpo]
  )

  // ---- editor ----
  function inserisci(testo: string, selDa?: number, selA?: number) {
    const el = taRef.current
    const s = el?.selectionStart ?? corpo.length
    const e = el?.selectionEnd ?? corpo.length
    setCorpo(corpo.slice(0, s) + testo + corpo.slice(e))
    requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      el.setSelectionRange(s + (selDa ?? testo.length), s + (selA ?? testo.length))
    })
  }
  function avvolgi(pre: string, post: string, segn: string) {
    const el = taRef.current
    const sel = el ? corpo.slice(el.selectionStart, el.selectionEnd) : ''
    const t = sel || segn
    inserisci(pre + t + post, pre.length, pre.length + t.length)
  }
  function prefissoRiga(pre: string) {
    const el = taRef.current
    const s = el?.selectionStart ?? 0
    const inizio = corpo.lastIndexOf('\n', s - 1) + 1
    setCorpo(corpo.slice(0, inizio) + pre + corpo.slice(inizio))
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(s + pre.length, s + pre.length) })
  }

  async function caricaImmagine(file: File) {
    setErr(''); setUploading(true)
    try {
      const bmp = await createImageBitmap(file)
      const scala = Math.min(1, 1200 / bmp.width)
      const c = document.createElement('canvas')
      c.width = Math.round(bmp.width * scala)
      c.height = Math.round(bmp.height * scala)
      const ctx = c.getContext('2d')
      if (!ctx) throw new Error('Canvas non disponibile')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(bmp, 0, 0, c.width, c.height)
      const dati = c.toDataURL('image/jpeg', 0.88).split(',')[1]
      const j = await chiama('POST', { azione: 'immagine', dati })
      const alt = 'Descrizione'
      inserisci(`\n\n![${alt}](${j.url})\n\n`, 5, 5 + alt.length)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Caricamento immagine non riuscito')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // ---- invii ----
  const valido = oggetto.trim() !== '' && corpo.trim() !== ''

  async function prova() {
    setErr(''); setBusy(true)
    try {
      const j = await chiama('POST', { azione: 'prova', oggetto, corpo })
      setMsg(`Prova inviata a ${j.a}`)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Errore invio prova')
    } finally { setBusy(false) }
  }

  async function invia() {
    setErr(''); setBusy(true)
    const ids = destinatari.map(d => d.user_id)
    setInvio({ fatti: 0, totale: ids.length, errori: 0 })
    let invioId = ''
    let errori = 0
    let ultimo = ''
    try {
      const a = await chiama('POST', { azione: 'avvia', oggetto, corpo, totale: ids.length })
      invioId = a.invioId
      for (let i = 0; i < ids.length; i += BLOCCO) {
        const r = await chiama('POST', { azione: 'invia', invioId, oggetto, corpo, userIds: ids.slice(i, i + BLOCCO) })
        errori += r.errori
        if (r.ultimoErrore) ultimo = r.ultimoErrore
        setInvio({ fatti: Math.min(i + BLOCCO, ids.length), totale: ids.length, errori })
      }
      await chiama('POST', { azione: 'fine', invioId })
      setMsg(errori ? `Invio terminato con ${errori} errori` : `Newsletter inviata a ${ids.length} utenti`)
      if (errori && ultimo) setErr(`Ultimo errore: ${ultimo}`)
      setConferma(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Errore durante l’invio')
    } finally {
      setBusy(false); setInvio(null); carica()
    }
  }

  const q = ricerca.trim().toLowerCase()
  const listaManuale = stats.filter(s => !q || `${s.email} ${s.nome_visualizzato ?? ''}`.toLowerCase().includes(q))
  const fmtData = (d: string) => new Date(d).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })
  const Tool = ({ onClick, children, titolo }: { onClick: () => void; children: React.ReactNode; titolo: string }) => (
    <button type="button" title={titolo} onClick={onClick} className="btn-secondary !px-2.5 !py-1 text-xs">{children}</button>
  )

  return (
    <div className="flex flex-col gap-4">
      {msg && <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-2.5 text-sm text-green-700">{msg}</div>}
      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-600">{err}</div>}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px] items-start">
        {/* Composer */}
        <section className="card p-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-surface-100">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-gray-900">Newsletter</h2>
              <InfoBox title="Come funziona">
                <p>Scrivi oggetto e testo: all&apos;inizio e in fondo la mail ha sempre header e footer standard (con link per annullare l&apos;iscrizione).</p>
                <p>Segnaposto: <strong>{'{{nome}}'}</strong> (nome utente) e <strong>{'{{link}}'}</strong> (indirizzo dell&apos;app). Un link da solo su una riga diventa un pulsante.</p>
                <p>Gli screenshot si caricano dal pulsante Immagine e vengono ridimensionati in automatico.</p>
                <p>Prima invia sempre una prova a te. Gli utenti che hanno annullato l&apos;iscrizione sono esclusi. Gmail permette circa 500 mail al giorno.</p>
              </InfoBox>
            </div>
            <SegmentedControl<'scrivi' | 'anteprima'>
              ariaLabel="Vista"
              options={[{ value: 'scrivi', label: 'Scrivi' }, { value: 'anteprima', label: 'Anteprima' }]}
              value={vista}
              onChange={setVista}
            />
          </div>

          <div className="p-4 flex flex-col gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Oggetto</label>
              <input value={oggetto} onChange={e => setOggetto(e.target.value)} className="input" placeholder="Novità in App Nucleo Finanza Personale: …" />
            </div>

            {vista === 'scrivi' ? (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Tool titolo="Titolo" onClick={() => prefissoRiga('## ')}>Titolo</Tool>
                  <Tool titolo="Grassetto" onClick={() => avvolgi('**', '**', 'testo')}><strong>B</strong></Tool>
                  <Tool titolo="Corsivo" onClick={() => avvolgi('*', '*', 'testo')}><em>I</em></Tool>
                  <Tool titolo="Elenco" onClick={() => prefissoRiga('- ')}>Elenco</Tool>
                  <Tool titolo="Link" onClick={() => avvolgi('[', '](https://)', 'testo')}>Link</Tool>
                  <Tool titolo="Segnaposto nome" onClick={() => inserisci('{{nome}}')}>{'{{nome}}'}</Tool>
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="btn-secondary !px-2.5 !py-1 text-xs">
                    {uploading ? 'Caricamento…' : 'Immagine'}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" className="hidden"
                    onChange={e => { const f = e.target.files?.[0]; if (f) caricaImmagine(f) }} />
                </div>
                <textarea
                  ref={taRef}
                  value={corpo}
                  onChange={e => setCorpo(e.target.value)}
                  rows={22}
                  spellCheck
                  className="input font-mono !text-[13px] leading-relaxed resize-y"
                />
              </>
            ) : (
              <div className="rounded-lg border border-surface-200 overflow-hidden bg-[#efede4]">
                <p className="px-3 py-1.5 text-[11px] text-gray-500 bg-white border-b border-surface-100">
                  Oggetto: <strong>{applicaSegnaposto(oggetto, 'Mario', '#') || '—'}</strong> · nome di esempio: Mario
                </p>
                <iframe title="Anteprima newsletter" srcDoc={html} sandbox="" className="w-full h-[640px] bg-transparent" />
              </div>
            )}
          </div>
        </section>

        {/* Destinatari + azioni */}
        <div className="flex flex-col gap-4 xl:sticky xl:top-4">
          <section className="card flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-gray-900">Destinatari</h2>
            <SegmentedControl<Modo>
              ariaLabel="Destinatari"
              options={[{ value: 'tutti', label: 'Tutti' }, { value: 'filtri', label: 'Filtri' }, { value: 'manuale', label: 'Manuale' }]}
              value={modo}
              onChange={setModo}
            />

            {modo === 'filtri' && (
              <div className="flex flex-col gap-2">
                <SegmentedControl<'tutti' | 'con' | 'senza'>
                  ariaLabel="Foglio"
                  options={[{ value: 'tutti', label: 'Tutti' }, { value: 'con', label: 'Con foglio' }, { value: 'senza', label: 'Senza foglio' }]}
                  value={fogli}
                  onChange={setFogli}
                />
                <select value={rischio} onChange={e => setRischio(e.target.value)} className="input">
                  <option value="">Qualsiasi profilo di rischio</option>
                  {etichetteRischio.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            )}

            {modo === 'manuale' && (
              <div className="flex flex-col gap-2">
                <input value={ricerca} onChange={e => setRicerca(e.target.value)} className="input" placeholder="Cerca email o nome" />
                <div className="flex items-center gap-3 text-xs">
                  <button type="button" className="text-brand-700 hover:underline"
                    onClick={() => setManuali(new Set([...manuali, ...listaManuale.map(s => s.user_id)]))}>Seleziona visibili</button>
                  <button type="button" className="text-gray-400 hover:underline" onClick={() => setManuali(new Set())}>Azzera</button>
                </div>
                <div className="max-h-56 overflow-y-auto rounded-lg border border-surface-200 divide-y divide-surface-100">
                  {listaManuale.map(s => (
                    <label key={s.user_id} className="flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer hover:bg-surface-50">
                      <input type="checkbox" checked={manuali.has(s.user_id)}
                        onChange={() => { const n = new Set(manuali); if (n.has(s.user_id)) n.delete(s.user_id); else n.add(s.user_id); setManuali(n) }} />
                      <span className="truncate flex-1">{s.email}</span>
                      {anagrafica[s.user_id]?.attiva === false && <span className="text-[10px] text-gray-400">annullata</span>}
                    </label>
                  ))}
                  {listaManuale.length === 0 && <p className="px-3 py-3 text-xs text-gray-400 text-center">Nessun utente</p>}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-brand-50 px-3 py-2">
                <p className="text-[11px] text-brand-700">Riceveranno</p>
                <p className="text-xl font-semibold text-brand-700 tabular-nums">{destinatari.length}</p>
              </div>
              <div className="rounded-lg bg-surface-100 px-3 py-2">
                <p className="text-[11px] text-gray-500">Iscrizione annullata</p>
                <p className="text-xl font-semibold text-gray-500 tabular-nums">{disiscritti.length}</p>
              </div>
            </div>
          </section>

          <section className="card flex flex-col gap-2">
            <button type="button" onClick={prova} disabled={!valido || busy} className="btn-secondary">
              Invia prova a me
            </button>
            <button type="button" onClick={() => setConferma(true)} disabled={!valido || busy || destinatari.length === 0} className="btn-primary">
              Invia a {destinatari.length} utenti…
            </button>
            {!valido && <p className="text-[11px] text-gray-400">Servono oggetto e testo.</p>}
          </section>
        </div>
      </div>

      {/* Storico */}
      <section className="card p-0 overflow-hidden">
        <div className="px-4 py-3 border-b border-surface-100">
          <h2 className="text-sm font-semibold text-gray-900">Ultimi invii</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px]">
            <thead>
              <tr>
                <th className="table-th">Data</th>
                <th className="table-th">Oggetto</th>
                <th className="table-th text-right">Destinatari</th>
                <th className="table-th text-right">Inviati</th>
                <th className="table-th text-right">Errori</th>
                <th className="table-th">Stato</th>
              </tr>
            </thead>
            <tbody>
              {storico.map(i => (
                <tr key={i.id}>
                  <td className="table-td text-xs text-gray-500 whitespace-nowrap">{fmtData(i.created_at)}</td>
                  <td className="table-td text-xs font-medium text-gray-900">{i.oggetto}</td>
                  <td className="table-td text-xs text-right tabular-nums">{i.destinatari}</td>
                  <td className="table-td text-xs text-right tabular-nums">{i.inviati}</td>
                  <td className={`table-td text-xs text-right tabular-nums ${i.errori ? 'text-red-600 font-medium' : 'text-gray-400'}`}>{i.errori}</td>
                  <td className="table-td text-xs">{i.stato === 'completato' ? 'Completato' : 'Interrotto / in corso'}</td>
                </tr>
              ))}
              {storico.length === 0 && (
                <tr><td colSpan={6} className="table-td text-center text-gray-400 py-6">Nessun invio</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Drawer open={conferma} onClose={() => { if (!busy) setConferma(false) }} variant="center" closeOnBlankClick={false}
        title="Conferma invio" subtitle="L'invio non si può annullare">
        <div className="space-y-3 text-sm text-gray-700">
          <p>Stai per inviare <strong>{applicaSegnaposto(oggetto, null, null)}</strong> a <strong>{destinatari.length}</strong> utenti.</p>
          {disiscritti.length > 0 && <p className="text-xs text-gray-500">{disiscritti.length} utenti con iscrizione annullata sono esclusi.</p>}
          {destinatari.length > LIMITE_GMAIL && (
            <p className="text-xs rounded-lg bg-yellow-50 text-yellow-700 px-3 py-2">Sono più di {LIMITE_GMAIL}: Gmail potrebbe bloccare l&apos;account oltre il limite giornaliero (circa 500).</p>
          )}
          {invio && (
            <div>
              <div className="h-2 rounded-full bg-surface-100 overflow-hidden">
                <div className="h-full bg-brand-600 transition-all" style={{ width: `${invio.totale ? (invio.fatti / invio.totale) * 100 : 0}%` }} />
              </div>
              <p className="text-xs text-gray-500 mt-1">{invio.fatti} / {invio.totale}{invio.errori ? ` · ${invio.errori} errori` : ''} — non chiudere la pagina</p>
            </div>
          )}
        </div>
        <div className="mt-5 pt-4 border-t border-surface-100 flex justify-end gap-2">
          <button type="button" onClick={() => setConferma(false)} disabled={busy} className="btn-secondary">Annulla</button>
          <button type="button" onClick={invia} disabled={busy} className="btn-primary">{busy ? 'Invio in corso…' : 'Invia ora'}</button>
        </div>
      </Drawer>
    </div>
  )
}
