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

const etichetta = (componente?: string, conto?: string) =>
  [componente, conto].map(x => (x ?? '').trim()).filter(Boolean).join(' / ') || 'Conto non indicato'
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

  type Gruppo = { nome: string; totale: number; flussi: number; movimenti: Movimento[] }
  const gruppi = new Map<string, Gruppo>()
  const gruppo = (nome: string) => {
    if (!gruppi.has(nome)) gruppi.set(nome, { nome, totale: 0, flussi: 0, movimenti: [] })
    return gruppi.get(nome)!
  }
  for (const m of movimenti) {
    const a = m.portafoglio_id ? perId.get(m.portafoglio_id) : undefined
    const g = gruppo(etichetta(a?.componente || m.componente, a?.conto))
    g.movimenti.push(m)
    g.flussi += importo(m)
    if (!cumulato) g.totale += importo(m)
  }
  for (const v of valori ?? []) {
    const a = perId.get(v.id)
    if (v.valore) gruppo(etichetta(a?.componente, a?.conto)).totale += v.valore
  }
  const lista = [...gruppi.values()].sort((a, b) => b.totale - a.totale)
  const totale = lista.reduce((s, g) => s + g.totale, 0)

  return (
    <Drawer
      open
      onClose={onClose}
      variant="center"
      title={titolo}
      subtitle={sottotitolo}
      headerExtra={
        <InfoBox title="Come leggere il dettaglio">
          <p>Il capitale è diviso per conto (componente / conto del titolo collegato al movimento).</p>
          {cumulato ? (
            <p>Il totale è il capitale versato a fine mese. <strong>Posizione di partenza</strong> è la parte che viene dall&apos;anagrafica o dagli anni precedenti, senza movimenti in quest&apos;anno.</p>
          ) : (
            <p>Sono elencati i movimenti di categoria Investimenti del periodo. Quelli non riconciliati usano il solo componente.</p>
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
          <div className="mt-4 space-y-5">
            {lista.map(g => {
              const partenza = cumulato ? g.totale - g.flussi : 0
              const quota = totale > 0 ? Math.max(0, Math.min(100, (g.totale / totale) * 100)) : 0
              return (
                <section key={g.nome}>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="min-w-0 truncate text-sm font-semibold text-gray-800">{g.nome}</h3>
                    <p className="shrink-0 font-mono tabular-nums text-sm font-semibold text-gray-900">
                      {fmtEuro(g.totale)}<span className="ml-2 text-[11px] font-medium text-gray-400">{quota.toFixed(0)}%</span>
                    </p>
                  </div>
                  <div className="mt-1.5 h-1.5 rounded-full bg-surface-100">
                    <div className="h-1.5 rounded-full" style={{ width: `${quota}%`, backgroundColor: '#3f6b4f' }} />
                  </div>
                  <ul className="mt-1 divide-y divide-surface-100">
                    {g.movimenti.sort((a, b) => giorno(b.data_operazione).localeCompare(giorno(a.data_operazione))).map((m, i) => {
                      const a = m.portafoglio_id ? perId.get(m.portafoglio_id) : undefined
                      return (
                        <li key={m.id ?? i} className={`flex items-start justify-between gap-3 py-2 text-xs ${m.mese === meseEvidenziato ? 'bg-brand-50/60 -mx-2 px-2 rounded-lg' : ''}`}>
                          <div className="min-w-0">
                            <p className="truncate text-gray-700">{a?.nome || m.nome_etf || m.descrizione}</p>
                            <p className="truncate text-[11px] text-gray-400">{m.data_operazione} · {a ? m.descrizione : 'non riconciliato'}</p>
                          </div>
                          <span className="shrink-0 font-mono tabular-nums text-gray-800">{cumulato ? fmtSigned(importo(m)) : fmtEuro(importo(m))}</span>
                        </li>
                      )
                    })}
                    {Math.abs(partenza) >= 1 && (
                      <li className="flex justify-between gap-3 py-2 text-xs text-gray-500">
                        <span>Posizione di partenza</span>
                        <span className="font-mono tabular-nums">{fmtEuro(partenza)}</span>
                      </li>
                    )}
                  </ul>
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
