'use client'
// components/DettaglioInvestimenti.tsx
// Popup: da quali conti e movimenti arriva il capitale investito (Patrimonio e Gestione).
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import Drawer from '@/components/ui/Drawer'
import InfoBox from '@/components/ui/InfoBox'
import { fmtEuro, fmtSigned } from '@/components/ui/KpiCard'
import type { AssetPortafoglio, Mese, Movimento } from '@/types'
import { MESI_LABEL } from '@/app/dashboard/gestione/useGestione'

type Asset = Pick<AssetPortafoglio, 'id' | 'nome' | 'descrizione' | 'ticker' | 'conto' | 'componente'>

type Props = {
  titolo: string
  sottotitolo: string
  onClose: () => void
  movimenti: Movimento[]
  /** se assenti vengono caricati dal portafoglio */
  assets?: Asset[]
  /** Patrimonio: capitale cumulato per asset a fine periodo */
  valori?: { id?: string; valore: number }[]
  /** Patrimonio: mese selezionato, i suoi movimenti vengono evidenziati */
  meseEvidenziato?: string
}

const giorno = (d: string) => d.split('/').reverse().join('')

export default function DettaglioInvestimenti({ titolo, sottotitolo, onClose, movimenti, assets, valori, meseEvidenziato }: Props) {
  const cumulato = !!valori
  const [caricati, setCaricati] = useState<Asset[] | null>(null)

  useEffect(() => {
    if (assets) return
    createClient().from('portafoglio').select('id, nome, descrizione, ticker, conto, componente')
      .then(({ data }) => setCaricati(data ?? []))
  }, [assets])

  const elenco = assets ?? caricati
  const perId = new Map((elenco ?? []).map(a => [a.id, a]))
  // Patrimonio: flusso netto (uscita = acquisto). Gestione: stessa somma della cella del cash flow.
  const importo = (m: Movimento) =>
    cumulato ? (m.uscite ?? 0) - (m.entrate ?? 0) : (m.entrate > 0 ? m.entrate : m.uscite)

  type Riga = { chiave: string; titolo: string; sotto: string; importo: number; delta?: number }
  type Conto = { nome: string; totale: number; righe: Riga[] }
  type Componente = { nome: string; totale: number; conti: Map<string, Conto> }
  const componenti = new Map<string, Componente>()
  // Maiuscole e spazi non creano gruppi doppi
  const aggiungi = (componente: string | undefined, conto: string | undefined, riga: Riga) => {
    const nc = (componente ?? '').trim() || 'Componente non indicato'
    const nk = (conto ?? '').trim() || 'Conto non indicato'
    const c = componenti.get(nc.toUpperCase()) ?? { nome: nc, totale: 0, conti: new Map<string, Conto>() }
    componenti.set(nc.toUpperCase(), c)
    const k = c.conti.get(nk.toUpperCase()) ?? { nome: nk, totale: 0, righe: [] as Riga[] }
    c.conti.set(nk.toUpperCase(), k)
    c.totale += riga.importo
    k.totale += riga.importo
    k.righe.push(riga)
  }

  if (valori) {
    // Patrimonio: situazione a fine mese, un titolo per riga, con il movimento del solo mese
    for (const v of valori) {
      if (Math.abs(v.valore) < 0.5) continue
      const a = perId.get(v.id)
      const suoi = movimenti.filter(m => m.portafoglio_id === v.id)
      const delMese = suoi.filter(m => m.mese === meseEvidenziato)
      aggiungi(a?.componente?.trim() || suoi.find(m => m.componente?.trim())?.componente, a?.conto, {
        chiave: v.id ?? '',
        titolo: a?.nome || a?.descrizione || a?.ticker || 'Titolo',
        sotto: a?.ticker ?? '',
        importo: v.valore,
        delta: delMese.length ? delMese.reduce((t, m) => t + importo(m), 0) : undefined,
      })
    }
  } else {
    // Gestione: un movimento per riga; il componente è quello del movimento
    const ordinati = [...movimenti].sort((a, b) => giorno(b.data_operazione).localeCompare(giorno(a.data_operazione)))
    ordinati.forEach((m, i) => {
      const a = m.portafoglio_id ? perId.get(m.portafoglio_id) : undefined
      aggiungi(m.componente?.trim() || a?.componente, a?.conto, {
        chiave: m.id ?? String(i),
        titolo: a?.nome || m.nome_etf || m.descrizione,
        sotto: `${m.data_operazione} · ${a ? m.descrizione : 'non riconciliato'}`,
        importo: importo(m),
      })
    })
  }
  const lista = [...componenti.values()].sort((a, b) => b.totale - a.totale)
  const totale = lista.reduce((t, c) => t + c.totale, 0)

  return (
    <Drawer
      open
      onClose={onClose}
      variant="center"
      title={titolo}
      subtitle={sottotitolo}
      headerExtra={
        <InfoBox title="Come leggere il dettaglio">
          <p>Il capitale è raggruppato per componente, con il sottototale di ogni conto.</p>
          {cumulato ? (
            <p>È la situazione a fine del mese scelto, titolo per titolo. Sotto l&apos;importo trovi quanto è stato mosso in quel solo mese.</p>
          ) : (
            <p>Sono elencati i movimenti di categoria Investimenti del periodo. Il componente è quello del movimento, il conto quello del titolo riconciliato.</p>
          )}
        </InfoBox>
      }
    >
      {!elenco ? (
        <p className="py-8 text-center text-sm text-gray-400">Caricamento…</p>
      ) : (
        <>
          <p className="num-display text-3xl font-semibold text-gray-900">{fmtEuro(totale)}</p>
          {lista.length === 0 && <p className="mt-2 text-sm text-gray-400">Nessun investimento in questo periodo.</p>}
          <div className="mt-4 space-y-4">
            {lista.map(c => {
              const quota = totale > 0 ? Math.max(0, Math.min(100, (c.totale / totale) * 100)) : 0
              return (
                <section key={c.nome} className="overflow-hidden rounded-xl border border-surface-200">
                  <header className="bg-surface-50 px-3 py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="min-w-0 truncate text-sm font-semibold text-gray-900">{c.nome}</h3>
                      <p className="shrink-0 font-mono tabular-nums text-base font-semibold text-gray-900">
                        {fmtEuro(c.totale)}<span className="ml-2 text-[11px] font-medium text-gray-500">{quota.toFixed(0)}%</span>
                      </p>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-surface-200">
                      <div className="h-1.5 rounded-full" style={{ width: `${quota}%`, backgroundColor: '#3f6b4f' }} />
                    </div>
                  </header>
                  {[...c.conti.values()].sort((a, b) => b.totale - a.totale).map(k => (
                    <div key={k.nome} className="border-t border-surface-100 px-3 py-2">
                      <div className="flex justify-between gap-3 text-xs font-semibold text-gray-700">
                        <h4 className="min-w-0 truncate">{k.nome}</h4>
                        <span className="shrink-0 font-mono tabular-nums">{fmtEuro(k.totale)}</span>
                      </div>
                      <ul className="mt-1 border-l-2 border-surface-200 pl-3">
                        {k.righe.map(r => (
                          <li key={r.chiave} className="flex items-start justify-between gap-3 py-1.5 text-xs">
                            <div className="min-w-0">
                              <p className="truncate text-gray-700">{r.titolo}</p>
                              <p className="truncate text-[11px] text-gray-400">{r.sotto}</p>
                            </div>
                            <div className="shrink-0 text-right font-mono tabular-nums">
                              <p className="text-gray-800">{fmtEuro(r.importo)}</p>
                              {r.delta !== undefined && <p className="text-[11px] text-brand-600">{fmtSigned(r.delta)} nel mese</p>}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              )
            })}
          </div>
        </>
      )}
    </Drawer>
  )
}

/** Gestione: movimenti di investimento di un mese (o di tutto l'anno). */
export function InvestimentiPeriodo({ movimenti, anno, mese, onClose }: {
  movimenti: Movimento[]; anno: number; mese: string | null; onClose: () => void
}) {
  return (
    <DettaglioInvestimenti
      titolo="Investimenti"
      sottotitolo={mese ? `${MESI_LABEL[mese as Mese]} ${anno}` : `Tutto il ${anno}`}
      onClose={onClose}
      movimenti={movimenti.filter(m => m.categoria === 'INVESTIMENTI' && (!mese || m.mese === mese))}
    />
  )
}
