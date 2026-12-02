'use client'
import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase'
import { AssetPortafoglio, Movimento, statoAttuale } from '@/types'
import { trovaAssetCorrispondente, trovaCandidatiCorrispondenti, estraiQuantitaPrezzo, calcolaNuovoStato, estraiPattern, movimentoPrecedeAcquisto, probabilePrimoAcquisto, parseDataIt, candidatiPerComponente, trovaRegola, RegolaMatching } from '@/lib/riconciliazione'
import InfoBox from '@/components/ui/InfoBox'

function fmt(n: number) {
  return n.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
}

interface RigaBozza {
  movimento: Movimento
  assetSuggerito: AssetPortafoglio | null
  assetSelezionatoId: string
  quantita: string
  errore?: string
  ignorato: boolean
}

export default function RiconciliazionePage() {
  const supabase = createClient()
  const [loading, setLoading] = useState(true)
  const [salvando, setSalvando] = useState<string | null>(null)
  const [portafoglio, setPortafoglio] = useState<AssetPortafoglio[]>([])
  const [regole, setRegole] = useState<RegolaMatching[]>([])
  const [righe, setRighe] = useState<RigaBozza[]>([])
  const [messaggio, setMessaggio] = useState('')
  const [confermaReset, setConfermaReset] = useState(false)
  const [resettando, setResettando] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setLoading(false); return }

    const [movRes, portRes, regRes] = await Promise.all([
      supabase.from('movimenti').select('*')
        .eq('user_id', user.id)
        .eq('categoria', 'INVESTIMENTI')
        .eq('riconciliato', false),
      supabase.from('portafoglio').select('*').eq('user_id', user.id),
      supabase.from('regole_riconciliazione').select('pattern, portafoglio_id, componente').eq('user_id', user.id),
    ])

    const port = (portRes.data as AssetPortafoglio[]) ?? []
    const movs = (movRes.data as Movimento[]) ?? []
    const reg = (regRes.data as RegolaMatching[]) ?? []
    setPortafoglio(port)
    setRegole(reg)

    // Movimenti precedenti alla data_acquisto dell'asset suggerito: già conteggiati
    // in anagrafica, non vanno proposti. Si marcano riconciliati senza collegarli.
    const daAutoIgnorare: string[] = []
    const movsValidi: Movimento[] = []
    for (const m of movs) {
      // Già in anagrafica se precede l'acquisto di tutte le righe candidate (anche stesso ETF su più conti)
      // Senza abbinamento certo (strumento chiuso o non in template, conto ambiguo) basta che il
      // movimento preceda la data di anagrafica di tutte le righe del suo componente: nessuna
      // riga potrebbe averne bisogno, perché il loro stato è datato dopo.
      const candidati = trovaCandidatiCorrispondenti(m, port, reg)
      const poolComp = candidatiPerComponente(m, port)
      const base = candidati.length > 0 ? candidati : (poolComp.length > 0 ? poolComp : port)
      if (base.length > 0 && base.every(a => movimentoPrecedeAcquisto(m, a)) && m.id) {
        daAutoIgnorare.push(m.id)
      } else {
        movsValidi.push(m)
      }
    }
    if (daAutoIgnorare.length > 0) {
      await supabase.from('movimenti').update({ riconciliato: true }).in('id', daAutoIgnorare)
    }

    // Riconciliazione automatica: movimenti il cui pattern di testo corrisponde
    // esattamente a una regola già salvata (asset confermato in passato) e per cui
    // la quantità si estrae in modo affidabile dalla descrizione. Applicati in
    // ordine cronologico così il prezzo di carico medio resta corretto quando più
    // movimenti dello stesso asset arrivano insieme.
    const movsOrdinati = [...movsValidi].sort((a, b) => {
      const da = parseDataIt(a.data_operazione)?.getTime() ?? 0
      const db = parseDataIt(b.data_operazione)?.getTime() ?? 0
      return da - db
    })

    const statoLocale = new Map(port.map(a => [a.id as string, statoAttuale(a)]))
    const movimentiAutoConfermati: { id: string; portafoglioId: string }[] = []
    const righeManuali: Movimento[] = []

    for (const m of movsOrdinati) {
      const pattern = estraiPattern(`${m.nome_etf} ${m.descrizione}`)
      const regola = trovaRegola(reg, pattern, m.componente)
      const asset = regola ? candidatiPerComponente(m, port).find(a => a.id === regola.portafoglio_id) : undefined
      const { quantita } = estraiQuantitaPrezzo(m.descrizione)

      if (asset && asset.id && quantita != null && quantita > 0) {
        const statoCorrente = statoLocale.get(asset.id) ?? statoAttuale(asset)
        const assetConStato: AssetPortafoglio = {
          ...asset,
          quantita_attuale: statoCorrente.quantita,
          prezzo_carico_attuale: statoCorrente.prezzoCarico,
        }
        const risultato = calcolaNuovoStato(assetConStato, m, quantita)
        if (!risultato.errore) {
          statoLocale.set(asset.id, { quantita: risultato.nuovaQuantita, prezzoCarico: risultato.nuovoPrezzoCarico })
          if (m.id) movimentiAutoConfermati.push({ id: m.id, portafoglioId: asset.id })
          continue
        }
      }
      righeManuali.push(m)
    }

    if (movimentiAutoConfermati.length > 0) {
      await Promise.all(
        Array.from(new Set(movimentiAutoConfermati.map(x => x.portafoglioId))).map(assetId => {
          const stato = statoLocale.get(assetId)!
          return supabase.from('portafoglio').update({
            quantita_attuale: stato.quantita,
            prezzo_carico_attuale: stato.prezzoCarico,
            ultimo_aggiornamento_at: new Date().toISOString(),
          }).eq('id', assetId)
        })
      )
      await Promise.all(
        movimentiAutoConfermati.map(({ id, portafoglioId }) =>
          supabase.from('movimenti').update({ riconciliato: true, portafoglio_id: portafoglioId }).eq('id', id)
        )
      )
      setPortafoglio(port.map(a => a.id && statoLocale.has(a.id)
        ? { ...a, quantita_attuale: statoLocale.get(a.id)!.quantita, prezzo_carico_attuale: statoLocale.get(a.id)!.prezzoCarico }
        : a))
      setMessaggio(`✓ ${movimentiAutoConfermati.length} movimento/i riconciliati automaticamente (pattern già noto).`)
    }

    setRighe(righeManuali.map(m => {
      const suggerito = trovaAssetCorrispondente(m, port, reg)
      const { quantita } = estraiQuantitaPrezzo(m.descrizione)
      return {
        movimento: m,
        assetSuggerito: suggerito,
        assetSelezionatoId: suggerito?.id ?? '',
        quantita: quantita != null ? String(quantita) : '',
        ignorato: false,
      }
    }))
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  function aggiornaRiga(idx: number, patch: Partial<RigaBozza>) {
    setRighe(prev => prev.map((r, i) => i === idx ? { ...r, ...patch } : r))
  }

  async function conferma(idx: number) {
    const riga = righe[idx]
    const asset = portafoglio.find(a => a.id === riga.assetSelezionatoId)
    const qta = parseFloat(riga.quantita.replace(',', '.'))

    if (!asset) { aggiornaRiga(idx, { errore: 'Seleziona un asset corrispondente.' }); return }
    if (!qta || qta <= 0) { aggiornaRiga(idx, { errore: 'Inserisci una quantità valida.' }); return }
    if (movimentoPrecedeAcquisto(riga.movimento, asset)) {
      aggiornaRiga(idx, { errore: 'Questo movimento è precedente alla data di acquisto dell\'asset: è già conteggiato in anagrafica, usa "Ignora".' })
      return
    }

    const risultato = calcolaNuovoStato(asset, riga.movimento, qta)
    if (risultato.errore) { aggiornaRiga(idx, { errore: risultato.errore }); return }

    setSalvando(riga.movimento.id ?? String(idx))
    try {
      const { error: e1 } = await supabase.from('portafoglio').update({
        quantita_attuale: risultato.nuovaQuantita,
        prezzo_carico_attuale: risultato.nuovoPrezzoCarico,
        ultimo_aggiornamento_at: new Date().toISOString(),
      }).eq('id', asset.id)
      if (e1) throw e1

      const { error: e2 } = await supabase.from('movimenti').update({
        riconciliato: true,
        portafoglio_id: asset.id,
      }).eq('id', riga.movimento.id)
      if (e2) throw e2

      // Salva/aggiorna la regola di matching per questo pattern di testo,
      // così un movimento futuro con la stessa descrizione (quantità diversa)
      // viene associato automaticamente all'asset.
      const pattern = estraiPattern(`${riga.movimento.nome_etf} ${riga.movimento.descrizione}`)
      const compMov = (riga.movimento.componente ?? '').trim().toLowerCase()
      if (pattern) {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          await supabase.from('regole_riconciliazione')
            .upsert(
              { user_id: user.id, pattern, componente: compMov, portafoglio_id: asset.id },
              { onConflict: 'user_id,pattern,componente' },
            )
          setRegole(prev => {
            const altre = prev.filter(r => !(r.pattern === pattern && (r.componente ?? '') === compMov))
            return [...altre, { pattern, componente: compMov, portafoglio_id: asset.id! }]
          })
        }
      }

      setPortafoglio(prev => prev.map(a => a.id === asset.id
        ? { ...a, quantita_attuale: risultato.nuovaQuantita, prezzo_carico_attuale: risultato.nuovoPrezzoCarico }
        : a))
      setRighe(prev => prev.filter((_, i) => i !== idx))
      setMessaggio(`✓ ${asset.nome || asset.ticker} aggiornato.`)
    } catch (err: unknown) {
      aggiornaRiga(idx, { errore: err instanceof Error ? err.message : 'Errore durante il salvataggio' })
    } finally {
      setSalvando(null)
    }
  }

  // Riparte da anagrafica (template) + movimenti: azzera lo stato attuale dei titoli
  // e rimette tutti i movimenti INVESTIMENTI da riconciliare, ora per componente.
  async function ricalcolaDaZero() {
    setResettando(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      const { error: e1 } = await supabase.from('portafoglio')
        .update({ quantita_attuale: null, prezzo_carico_attuale: null, ultimo_aggiornamento_at: null })
        .eq('user_id', user.id)
      if (e1) throw e1
      const { error: e2 } = await supabase.from('movimenti')
        .update({ riconciliato: false, portafoglio_id: null })
        .eq('user_id', user.id).eq('categoria', 'INVESTIMENTI')
      if (e2) throw e2
      setConfermaReset(false)
      setMessaggio('')
      await load()
    } catch (err: unknown) {
      setMessaggio(err instanceof Error ? `Errore: ${err.message}` : 'Errore durante il ricalcolo')
    } finally {
      setResettando(false)
    }
  }

  async function ignora(idx: number) {
    const riga = righe[idx]
    setSalvando(riga.movimento.id ?? String(idx))
    try {
      await supabase.from('movimenti').update({ riconciliato: true }).eq('id', riga.movimento.id)
      setRighe(prev => prev.filter((_, i) => i !== idx))
    } finally {
      setSalvando(null)
    }
  }

  if (loading) return <div className="max-w-5xl mx-auto px-4 py-6 text-sm text-gray-400">Caricamento…</div>

  return (
    <div className="max-w-5xl mx-auto px-4 py-6">
      <div className="flex items-center justify-between gap-3 mb-1">
        <h1 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
          Riconciliazione portafoglio
          <InfoBox title="Come funziona">
            <p>Ogni movimento viene collegato alla riga di portafoglio con lo <strong>stesso componente</strong> e lo stesso strumento.</p>
            <p className="mt-2">Se il componente investe sullo stesso ETF in più conti, il conto va scelto a mano la prima volta.</p>
            <p className="mt-2">&ldquo;Ricalcola da zero&rdquo; riparte da quantità e prezzo del template e rimette in coda tutti i movimenti INVESTIMENTI.</p>
          </InfoBox>
        </h1>
        {!confermaReset && (
          <button className="btn-secondary text-xs" onClick={() => setConfermaReset(true)}>Ricalcola da zero</button>
        )}
      </div>
      {confermaReset && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 flex items-center justify-between gap-3 flex-wrap">
          <span>Azzera quantità e carico attuali di tutti i titoli e rimette in coda i movimenti INVESTIMENTI. Prima verifica che il template abbia Componente e Conto compilati.</span>
          <span className="flex gap-2">
            <button className="btn-primary text-xs" disabled={resettando} onClick={ricalcolaDaZero}>{resettando ? 'Ricalcolo…' : 'Conferma'}</button>
            <button className="btn-secondary text-xs" disabled={resettando} onClick={() => setConfermaReset(false)}>Annulla</button>
          </span>
        </div>
      )}
      <p className="text-sm text-gray-500 mb-6">
        Movimenti con categoria &quot;INVESTIMENTI&quot; non ancora collegati a un asset del portafoglio.
        Verifica quantità e asset suggeriti, poi conferma per aggiornare quantità e prezzo di carico.
      </p>

      {messaggio && <div className="mb-4 text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">{messaggio}</div>}

      {righe.length === 0 ? (
        <div className="card text-sm text-gray-400 text-center py-10">
          Nessun movimento da riconciliare. ✓
        </div>
      ) : (
        <div className="space-y-4">
          {righe.map((r, idx) => {
            const m = r.movimento
            const isAcquisto = m.uscite > 0
            const assetSel = portafoglio.find(a => a.id === r.assetSelezionatoId)
            const stato = assetSel ? statoAttuale(assetSel) : null
            const anteprima = assetSel && r.quantita
              ? calcolaNuovoStato(assetSel, m, parseFloat(r.quantita.replace(',', '.')) || 0)
              : null

            return (
              <div key={m.id} className="card">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${isAcquisto ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-700'}`}>
                      {isAcquisto ? 'Acquisto (uscita)' : 'Vendita (entrata)'}
                    </span>
                    <p className="text-sm text-gray-800 mt-2">{m.descrizione || '—'}</p>
                    <p className="text-xs text-gray-400 mt-1">
                      {m.data_operazione} · {m.componente || 'componente n/d'} · {m.nome_etf || 'nome ETF non indicato'} · importo €{fmt(isAcquisto ? m.uscite : m.entrate)}
                    </p>
                  </div>

                  <div className="flex-1 min-w-64">
                    <label className="block text-xs font-medium text-gray-600 mb-1">Asset corrispondente</label>
                    <select
                      className="input w-full mb-2"
                      value={r.assetSelezionatoId}
                      onChange={e => aggiornaRiga(idx, { assetSelezionatoId: e.target.value, errore: undefined })}
                    >
                      <option value="">— nessuno —</option>
                      {(() => {
                        const cand = candidatiPerComponente(m, portafoglio)
                        const idCand = new Set(cand.map(a => a.id))
                        const altri = portafoglio.filter(a => !idCand.has(a.id))
                        const etichetta = (a: AssetPortafoglio) =>
                          `${a.nome || a.descrizione} ${a.ticker ? `(${a.ticker})` : ''}${a.conto ? ` · ${a.conto}` : ''}${a.componente ? ` · ${a.componente}` : ''}`
                        return (
                          <>
                            <optgroup label={m.componente ? `Componente: ${m.componente}` : 'Tutti gli asset'}>
                              {cand.map(a => <option key={a.id} value={a.id}>{etichetta(a)}</option>)}
                            </optgroup>
                            {altri.length > 0 && (
                              <optgroup label="Altri componenti">
                                {altri.map(a => <option key={a.id} value={a.id}>{etichetta(a)}</option>)}
                              </optgroup>
                            )}
                          </>
                        )
                      })()}
                    </select>
                    {(() => {
                      const sel = portafoglio.find(a => a.id === r.assetSelezionatoId)
                      return sel && probabilePrimoAcquisto(r.movimento, sel) ? (
                        <p className="text-xs text-indigo-700 bg-indigo-50 rounded-md px-2 py-1 mb-2">
                          Importo e data coincidono con il primo acquisto in anagrafica: se è lo stesso acquisto usa &ldquo;Ignora&rdquo;, altrimenti lo sommeresti due volte.
                        </p>
                      ) : null
                    })()}
                    {!r.assetSuggerito && (
                      <p className="text-xs text-amber-600 mb-2">Nessun match automatico (o stesso ETF su più conti) — seleziona a mano.</p>
                    )}

                    <label className="block text-xs font-medium text-gray-600 mb-1">Quantità quote</label>
                    <input
                      className="input w-full"
                      value={r.quantita}
                      placeholder="es. 12,5"
                      onChange={e => aggiornaRiga(idx, { quantita: e.target.value, errore: undefined })}
                    />

                    {stato && (
                      <p className="text-xs text-gray-400 mt-2">
                        Attuale: {fmt(stato.quantita)} quote · carico €{fmt(stato.prezzoCarico)}
                        {anteprima && !anteprima.errore && (
                          <> → nuovo: <strong>{fmt(anteprima.nuovaQuantita)}</strong> quote · carico €<strong>{fmt(anteprima.nuovoPrezzoCarico)}</strong></>
                        )}
                      </p>
                    )}

                    {r.errore && <p className="text-xs text-red-600 mt-2">{r.errore}</p>}

                    <div className="flex gap-2 mt-3">
                      <button
                        className="btn-primary text-xs"
                        disabled={salvando === (m.id ?? String(idx))}
                        onClick={() => conferma(idx)}
                      >
                        {salvando === (m.id ?? String(idx)) ? 'Salvo…' : 'Conferma e aggiorna'}
                      </button>
                      <button
                        className="btn-secondary text-xs"
                        disabled={salvando === (m.id ?? String(idx))}
                        onClick={() => ignora(idx)}
                      >
                        Ignora (non è un movimento ETF)
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
