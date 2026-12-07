// components/profilo/PrivacyDati.tsx
// Card "Privacy e dati" del Profilo: informativa, download dei propri dati, eliminazione account.
'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import Drawer from '@/components/ui/Drawer'
import InfoBox from '@/components/ui/InfoBox'
import { IconShield, IconDownload, IconTrash, IconArrowRight } from '@/components/ui/Icons'

function Azione({
  titolo, descrizione, children,
}: { titolo: string; descrizione: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-3 border-b border-surface-100 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-gray-900">{titolo}</p>
        <p className="text-[12px] text-gray-500">{descrizione}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export default function PrivacyDati({ email }: { email: string }) {
  const supabase = createClient()
  const router = useRouter()
  const [scarico, setScarico] = useState(false)
  const [aperto, setAperto] = useState(false)
  const [conferma, setConferma] = useState('')
  const [eliminando, setEliminando] = useState(false)
  const [errore, setErrore] = useState('')

  const confermaOk = email !== '' && conferma.trim().toLowerCase() === email.toLowerCase()

  async function scarica() {
    setErrore('')
    setScarico(true)
    try {
      const res = await fetch('/api/account')
      if (!res.ok) throw new Error('Download non riuscito')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `nucleo-dati-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setErrore(e instanceof Error ? e.message : 'Errore sconosciuto')
    } finally {
      setScarico(false)
    }
  }

  async function elimina() {
    setErrore('')
    setEliminando(true)
    try {
      const res = await fetch('/api/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conferma }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error ?? 'Eliminazione non riuscita')
      await supabase.auth.signOut()
      router.replace('/auth/login')
      router.refresh()
    } catch (e) {
      setErrore(e instanceof Error ? e.message : 'Errore sconosciuto')
      setEliminando(false)
    }
  }

  function chiudi() {
    if (eliminando) return
    setAperto(false)
    setConferma('')
    setErrore('')
  }

  return (
    <section className="card flex flex-col">
      <div className="flex items-center gap-2 mb-1">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900 min-w-0">
          <span className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-lg bg-brand-50 text-brand-700">
            <IconShield size={16} />
          </span>
          <span className="truncate">Privacy e dati</span>
          <InfoBox title="Privacy e dati">
            <p>I tuoi numeri sono visibili solo a te: gli altri utenti non vi accedono.</p>
            <p>Qui puoi leggere l&apos;informativa, scaricare una copia di tutti i tuoi dati ed eliminare l&apos;account in modo definitivo.</p>
          </InfoBox>
        </h2>
      </div>

      <Azione titolo="Informativa privacy" descrizione="Quali dati salviamo, dove e chi può vederli.">
        <a href="/privacy" target="_blank" rel="noreferrer" className="btn-secondary !px-3 !py-1 text-xs inline-flex items-center gap-1.5">
          Leggi <IconArrowRight size={14} />
        </a>
      </Azione>

      <Azione titolo="Scarica i miei dati" descrizione="Un file JSON con tutto ciò che è salvato a tuo nome.">
        <button type="button" onClick={scarica} disabled={scarico} className="btn-secondary !px-3 !py-1 text-xs inline-flex items-center gap-1.5">
          <IconDownload size={14} /> {scarico ? 'Preparo…' : 'Scarica'}
        </button>
      </Azione>

      <Azione titolo="Elimina account" descrizione="Cancella per sempre dati e accesso. Non si può annullare.">
        <button
          type="button" onClick={() => setAperto(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
        >
          <IconTrash size={14} /> Elimina
        </button>
      </Azione>

      {errore && !aperto && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{errore}</p>}

      <Drawer open={aperto} onClose={chiudi} variant="center" closeOnBlankClick={false} title="Elimina account">
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Verranno cancellati definitivamente portafoglio, movimenti, liquidità, storici, alert, profilo e l&apos;accesso con questa email.
            Non è possibile recuperarli: scarica prima una copia se ti serve.
          </p>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Per confermare scrivi la tua email: <span className="font-semibold text-gray-900">{email}</span>
            </label>
            <input
              type="email" value={conferma} onChange={e => setConferma(e.target.value)}
              className="input" placeholder="nome@email.com" autoComplete="off"
            />
          </div>
          {errore && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600">{errore}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={chiudi} disabled={eliminando} className="btn-secondary">Annulla</button>
            <button
              type="button" onClick={elimina} disabled={!confermaOk || eliminando}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {eliminando ? 'Eliminazione…' : 'Elimina definitivamente'}
            </button>
          </div>
        </div>
      </Drawer>
    </section>
  )
}
