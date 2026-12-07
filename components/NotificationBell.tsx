'use client'
import { useEffect, useState, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import { createClient } from '@/lib/supabase'
import { Notifica } from '@/types'
import Link from 'next/link'
import { IconBell, IconMail, IconArrowRight } from '@/components/ui/Icons'
import { calcolaSaluteDati, type ProblemaDati } from '@/lib/saluteDati'

export default function NotificationBell() {
  const supabase = createClient()
  const [notifiche, setNotifiche] = useState<Notifica[]>([])
  const [open, setOpen] = useState(false)
  const [hasUnread, setHasUnread] = useState(false)
  const [problemi, setProblemi] = useState<ProblemaDati[]>([])
  const [pos, setPos] = useState({ top: 0, left: 0, right: 0 })
  const btnRef = useRef<HTMLButtonElement>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => { setMounted(true) }, [])

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { data } = await supabase
      .from('notifiche')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20)
    const list = (data as Notifica[]) ?? []
    setNotifiche(list)
    setHasUnread(list.some(n => !n.letta))

    // Salute dei dati: calcolata al volo, non genera notifiche né email
    const [{ data: pf }, { data: liq }] = await Promise.all([
      supabase.from('portafoglio')
        .select('ticker, nome, asset, quantita, quantita_attuale, conto, ultimo_aggiornamento_at')
        .eq('user_id', user.id),
      supabase.from('liquidita').select('anno, mese, conto').eq('user_id', user.id),
    ])
    setProblemi(calcolaSaluteDati(pf ?? [], liq ?? []))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    load()
    window.addEventListener('notifiche:refresh', load)
    return () => window.removeEventListener('notifiche:refresh', load)
  }, [load])

  async function togglePanel() {
    const next = !open
    if (next && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      setPos({
        top: r.bottom + 8,
        left: r.left,
        right: window.innerWidth - r.right,
      })
    }
    setOpen(next)
    if (next && hasUnread) {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        await supabase.from('notifiche').update({ letta: true }).eq('user_id', user.id).eq('letta', false)
        setHasUnread(false)
        setNotifiche(prev => prev.map(n => ({ ...n, letta: true })))
      }
    }
  }

  function fmtTime(iso: string) {
    return new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
  }

  // Il pannello va in un React Portal su document.body: cosi non resta
  // "intrappolato" nello stacking context della sidebar (position: fixed)
  // e appare sempre sopra al contenuto della pagina, indipendentemente da
  // dove viene montato il componente.
  const panel = open && (
    <>
      <div className="fixed inset-0 z-[100]" onClick={() => setOpen(false)} />
      <div
        className="fixed w-80 max-w-[85vw] max-h-96 overflow-y-auto bg-white border border-surface-200 rounded-xl shadow-2xl z-[101]"
        style={{ top: pos.top, right: Math.max(window.innerWidth < 640 ? 16 : pos.right, 8) }}
      >
        <div className="px-4 py-3 border-b border-surface-100 sticky top-0 bg-white">
          <p className="text-sm font-semibold text-gray-900">Notifiche</p>
          <p className="text-xs text-gray-400">Ultime {notifiche.length} (max 20)</p>
        </div>
        {problemi.length > 0 && (
          <div className="px-4 py-3 border-b border-amber-100 bg-amber-50/60">
            <p className="text-[11px] font-semibold text-amber-800 uppercase tracking-wide mb-2">Salute dei dati</p>
            <ul className="space-y-2.5">
              {problemi.map(p => (
                <li key={p.id}>
                  <p className="text-xs font-medium text-gray-800">{p.titolo}</p>
                  <p className="text-[11px] text-gray-600">{p.dettaglio}</p>
                  <Link href={p.href} onClick={() => setOpen(false)} className="inline-flex items-center gap-1 mt-1 text-[11px] font-medium text-brand-700 hover:underline">
                    {p.azione} <IconArrowRight size={12} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {notifiche.length === 0 ? (
          <p className="text-xs text-gray-400 px-4 py-6 text-center">Nessuna notifica</p>
        ) : (
          <>
            <ul className="divide-y divide-surface-100">
              {notifiche.map(n => (
                <li key={n.id} className="px-4 py-3">
                  <p className="text-xs text-gray-700">{n.messaggio}</p>
                  {n.dettaglio && (
                    <Link href="/dashboard/gestione?tab=portafoglio&sezione=alert" onClick={() => setOpen(false)} className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-medium text-brand-700 hover:underline">
                      Vedi dettaglio in Portafoglio <IconArrowRight size={12} />
                    </Link>
                  )}
                  <p className="text-[10px] text-gray-400 mt-1">{fmtTime(n.created_at)}</p>
                </li>
              ))}
            </ul>
            <p className="px-4 py-2 flex items-center gap-1.5 text-[10px] text-gray-400 border-t border-surface-100 bg-surface-50">
              <IconMail size={12} className="shrink-0" /> Ogni notifica viene inviata anche via email — se non la vedi, controlla lo spam.
            </p>
          </>
        )}
      </div>
    </>
  )



  return (
    <div className="relative">
      <button
        ref={btnRef}
        onClick={togglePanel}
        aria-label="Notifiche"
        className="relative h-9 w-9 flex items-center justify-center rounded-lg border border-surface-200 text-gray-600 hover:bg-surface-50 transition-colors"
      >
        <IconBell size={18} />
        {hasUnread ? (
          <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-white" />
        ) : problemi.length > 0 && (
          <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-white" />
        )}
      </button>

      {mounted && panel && createPortal(panel, document.body)}
    </div>
  )
}
