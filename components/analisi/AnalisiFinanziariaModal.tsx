'use client'
import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { IconClose, IconDownload, IconCopy, IconCheck, IconChart } from '@/components/ui/Icons'
import { createClient } from '@/lib/supabase'
import {
  Liquidita, AssetPortafoglio, Movimento, FondoPensione, Profilo, statoAttuale,
} from '@/types'
import { calcolaAnalisiFinanziaria, AnalisiFinanziaria } from '@/lib/analisiCalculations'
import { generaSezioniReport } from '@/lib/generaReportTesto'
import { generaPromptAI, ContestoPrompt, ProfiloPrompt } from '@/lib/generaPromptAI'
import InfoBox from '@/components/ui/InfoBox'
import type { ComposizioneEtf } from '@/lib/portfolioLookthrough'
import AvvisoPrezzi from '@/components/ui/AvvisoPrezzi'

function calcolaEta(birthDate: string | null | undefined): number | null {
  if (!birthDate) return null
  const nascita = new Date(birthDate)
  if (isNaN(nascita.getTime())) return null
  const oggi = new Date()
  let eta = oggi.getFullYear() - nascita.getFullYear()
  const compleannoPassato =
    oggi.getMonth() > nascita.getMonth() ||
    (oggi.getMonth() === nascita.getMonth() && oggi.getDate() >= nascita.getDate())
  if (!compleannoPassato) eta -= 1
  return eta
}

export default function AnalisiFinanziariaModal({ compact = false }: { compact?: boolean }) {
  const supabase = createClient()
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)
  const [analisi, setAnalisi] = useState<AnalisiFinanziaria | null>(null)
  const [avvisoPrezzi, setAvvisoPrezzi] = useState<{ erroreRete: boolean; ticker: string[] }>({ erroreRete: false, ticker: [] })
  const [copiato, setCopiato] = useState(false)
  const [ctx, setCtx] = useState<ContestoPrompt | null>(null)
  const [domanda, setDomanda] = useState('')
  const [anonimizza, setAnonimizza] = useState(false)

  useEffect(() => { setMounted(true) }, [])

  const carica = useCallback(async () => {
    setLoading(true)
    setErrore(null)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }

    const annoCorrente = new Date().getFullYear()
    const [profRes, liqRes, portRes, movRes, fondoRes, compRes] = await Promise.all([
      supabase.from('profili').select('*').eq('user_id', user.id).single(),
      supabase.from('liquidita').select('*').eq('user_id', user.id).eq('anno', annoCorrente),
      supabase.from('portafoglio').select('*').eq('user_id', user.id),
      supabase.from('movimenti').select('*').eq('user_id', user.id).eq('anno', annoCorrente),
      supabase.from('fondo_pensione').select('*').eq('user_id', user.id).eq('anno', annoCorrente),
      supabase.from('etf_composizione').select('*'),
    ])

    const profilo = profRes.data as (Profilo & { birth_date?: string | null }) | null
    const portafoglio = (portRes.data ?? []) as AssetPortafoglio[]

    // Prezzi correnti via lo stesso proxy usato in Patrimonio; se fallisce si
    // ricade sul prezzo di carico (nessun blocco della UI).
    const prezziAttuali: Record<string, number> = {}
    const tickers = portafoglio
      .filter(a => statoAttuale(a).quantita > 0)
      .map(a => a.ticker)
    let erroreRete = false
    if (tickers.length > 0) {
      try {
        const res = await fetch(`/api/quote?tickers=${encodeURIComponent(tickers.join(','))}`)
        if (!res.ok) throw new Error(`quote ${res.status}`)
        const json: Record<string, { price: number }> = await res.json()
        for (const [ticker, q] of Object.entries(json)) prezziAttuali[ticker] = q.price
      } catch (e) {
        // si usa il prezzo di carico, ma l'utente viene avvisato nel report
        console.error('Quotazioni non disponibili:', e)
        erroreRete = true
      }
    }
    const tickerSenzaPrezzo = erroreRete ? [] : [...new Set(tickers.filter(t => t && prezziAttuali[t] == null))]
    setAvvisoPrezzi({ erroreRete, ticker: tickerSenzaPrezzo })
    setCtx({
      portafoglio,
      prezziAttuali,
      profilo: profilo as ProfiloPrompt | null,
      prezziOk: !erroreRete,
      tickerSenzaPrezzo,
      composizioni: compRes.error ? [] : ((compRes.data ?? []) as ComposizioneEtf[]),
    })

    const risultato = calcolaAnalisiFinanziaria({
      anno: annoCorrente,
      movimenti: (movRes.data ?? []) as Movimento[],
      portafoglio,
      liquidita: (liqRes.data ?? []) as Liquidita[],
      fondoPensione: (fondoRes.data ?? []) as FondoPensione[],
      prezziAttuali,
      etaAttuale: calcolaEta(profilo?.birth_date),
    })
    setAnalisi(risultato)
    setLoading(false)
  }, [supabase])

  function apri() {
    setOpen(true)
    if (!analisi) carica()
  }

  async function copiaPrompt() {
    if (!analisi || !ctx) return
    try {
      await navigator.clipboard.writeText(generaPromptAI(analisi, ctx, { domanda, anonimizza }))
      setCopiato(true)
      setTimeout(() => setCopiato(false), 2000)
    } catch {
      setErrore('Impossibile copiare automaticamente: seleziona e copia manualmente dal testo mostrato.')
    }
  }

  async function scaricaPdf() {
    if (!analisi) return
    const { default: jsPDF } = await import('jspdf')
    const doc = new jsPDF()
    const marginX = 15
    let y = 20
    const pageHeight = doc.internal.pageSize.getHeight()

    function nuovaRiga(altezza = 6) {
      y += altezza
      if (y > pageHeight - 15) { doc.addPage(); y = 20 }
    }

    doc.setFontSize(16)
    doc.text(`Analisi Finanziaria — ${analisi.anno}`, marginX, y)
    nuovaRiga(10)
    doc.setFontSize(9)
    doc.setTextColor(120)
    doc.text(`Generato il ${new Date().toLocaleDateString('it-IT')}`, marginX, y)
    doc.setTextColor(0)
    nuovaRiga(10)

    for (const sezione of generaSezioniReport(analisi)) {
      if (y > pageHeight - 30) { doc.addPage(); y = 20 }
      doc.setFontSize(12)
      doc.setFont('helvetica', 'bold')
      doc.text(sezione.titolo, marginX, y)
      doc.setFont('helvetica', 'normal')
      nuovaRiga(7)
      doc.setFontSize(10)
      for (const riga of sezione.righe) {
        const linee = doc.splitTextToSize(`•  ${riga}`, 180)
        for (const linea of linee) {
          if (y > pageHeight - 15) { doc.addPage(); y = 20 }
          doc.text(linea, marginX, y)
          nuovaRiga(6)
        }
      }
      nuovaRiga(4)
    }

    doc.save(`analisi-finanziaria-${analisi.anno}.pdf`)
  }

  const modal = open && (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/30 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between px-5 py-4 border-b border-surface-100 shrink-0">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Analisi Finanziaria</h3>
            <p className="text-xs text-gray-400 mt-0.5">Anno corrente · aggiornata a ogni apertura</p>
          </div>
          <button onClick={() => setOpen(false)} aria-label="Chiudi" className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-500 hover:bg-surface-100 hover:text-gray-800 transition-colors"><IconClose size={18} /></button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loading && (
            <div className="flex items-center justify-center h-40 text-sm text-gray-400">Calcolo in corso…</div>
          )}
          {!loading && analisi && <AvvisoPrezzi ticker={avvisoPrezzi.ticker} erroreRete={avvisoPrezzi.erroreRete} />}
          {errore && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{errore}</p>
          )}
          {!loading && analisi && generaSezioniReport(analisi).map(sezione => (
            <div key={sezione.titolo} className="card p-4">
              <h4 className="text-xs font-semibold text-gray-900 mb-2">{sezione.titolo}</h4>
              <ul className="space-y-1">
                {sezione.righe.map((r, i) => (
                  <li key={i} className="text-xs text-gray-600 num-display">{r}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {!loading && analisi && (
          <div className="px-5 py-3 border-t border-surface-100 space-y-2 shrink-0">
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold text-gray-900">Prompt per l&apos;AI</p>
              <InfoBox title="Come funziona">
                <p>Il prompt contiene profilo, flussi, portafoglio aggiornato e metriche già calcolate (scostamento dal target, concentrazione, valuta, costi, tasse per ogni 1.000 € venduti).</p>
                <p>Include anche l&apos;esposizione effettiva (look-through su società, settori e paesi) se hai inserito le composizioni degli ETF in Portfolio Analysis.</p>
                <p>Scegli o scrivi una domanda, copia il prompt e incollalo in un&apos;AI: la decisione finale resta tua.</p>
                <p>Con «Anonimizza» gli importi sono arrotondati a 100 €, l&apos;età è in fascia e le note libere non vengono incluse.</p>
              </InfoBox>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['Devo ribilanciare?', 'Cosa faccio con un calo del 20%?', 'Come investo un nuovo versamento?'].map(q => (
                <button
                  key={q} type="button" onClick={() => setDomanda(q)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${domanda === q ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-surface-200 text-gray-600 hover:bg-surface-50'}`}
                >{q}</button>
              ))}
            </div>
            <textarea
              value={domanda} onChange={e => setDomanda(e.target.value)} maxLength={300} rows={2}
              placeholder="La tua domanda (facoltativa)" className="input text-xs"
            />
            <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer">
              <input type="checkbox" checked={anonimizza} onChange={e => setAnonimizza(e.target.checked)} />
              Anonimizza (importi arrotondati, niente note libere)
            </label>
          </div>
        )}

        {!loading && analisi && (
          <div className="px-5 py-3 border-t border-surface-100 flex flex-wrap gap-2 shrink-0">
            <button onClick={scaricaPdf} className="btn-secondary text-xs inline-flex items-center gap-1.5"><IconDownload size={14} /> Scarica PDF</button>
            <button onClick={copiaPrompt} className="btn-primary text-xs inline-flex items-center gap-1.5">
              {copiato ? <IconCheck size={14} /> : <IconCopy size={14} />}
              {copiato ? 'Prompt copiato' : 'Copia prompt per AI'}
            </button>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <>
      <button
        onClick={apri}
        className={compact
          ? 'h-9 w-9 flex items-center justify-center rounded-lg border border-surface-200 text-gray-600 hover:bg-surface-50 transition-colors'
          : 'w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 transition-colors'}
        title="Analisi Finanziaria"
      >
        <IconChart size={16} />
        {!compact && 'Analisi Finanziaria'}
      </button>

      {mounted && modal && createPortal(modal, document.body)}
    </>
  )
}
