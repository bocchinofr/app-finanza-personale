'use client'
// components/DettaglioInvestimenti.tsx
// Popup di dettaglio raggruppati: investimenti, entrate, uscite, liquidità, fondo pensione.
import { useEffect, useState, type ReactNode } from 'react'
import { createClient } from '@/lib/supabase'
import Drawer from '@/components/ui/Drawer'
import InfoBox from '@/components/ui/InfoBox'
import { fmtEuro, fmtSigned } from '@/components/ui/KpiCard'
import { CATEGORIE_ENTRATE, type AssetPortafoglio, type Mese, type Movimento } from '@/types'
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

  const righe: Voce[] = []
  const aggiungi = (componente: string | undefined, conto: string | undefined, riga: Riga) =>
    righe.push({ gruppo: componente?.trim() || 'Componente non indicato', sotto: conto?.trim() || 'Conto non indicato', riga, importo: riga.importo })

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

  return (
    <PopupRaggruppato
      titolo={titolo} sottotitolo={sottotitolo} onClose={onClose} voci={righe} colore="#3f6b4f" caricamento={!elenco}
      info={
        <>
          <p>Il capitale è raggruppato per componente, con il sottototale di ogni conto.</p>
          {cumulato ? (
            <p>È la situazione a fine del mese scelto, titolo per titolo. Sotto l&apos;importo trovi quanto è stato mosso in quel solo mese.</p>
          ) : (
            <p>Sono elencati i movimenti di categoria Investimenti del periodo. Il componente è quello del movimento, il conto quello del titolo riconciliato.</p>
          )}
        </>
      }
    />
  )
}

type Riga = { chiave: string; titolo: string; sotto: string; importo: number; delta?: number; nota?: string }
/** gruppo = totale principale, sotto = sottototale, riga = dettaglio */
type Voce = { gruppo: string; sotto?: string; riga?: Riga; importo: number }

function ElencoRighe({ righe }: { righe: Riga[] }) {
  return (
    <ul className="mt-1 border-l-2 border-surface-200 pl-3">
      {righe.map(r => (
        <li key={r.chiave} className="flex items-start justify-between gap-3 py-1.5 text-xs">
          <div className="min-w-0">
            <p className="truncate text-gray-700">{r.titolo}</p>
            <p className="truncate text-[11px] text-gray-400">{r.sotto}</p>
          </div>
          <div className="shrink-0 text-right font-mono tabular-nums">
            <p className="text-gray-800">{fmtEuro(r.importo)}</p>
            {r.delta !== undefined && <p className="text-[11px] text-brand-600">{fmtSigned(r.delta)} {r.nota ?? 'nel mese'}</p>}
          </div>
        </li>
      ))}
    </ul>
  )
}

function PopupRaggruppato({ titolo, sottotitolo, onClose, voci, colore, info, caricamento, chiudiSotto }: {
  titolo: string; sottotitolo: string; onClose: () => void; voci: Voce[]; colore: string
  info: ReactNode; caricamento?: boolean; chiudiSotto?: boolean
}) {
  type Sotto = { nome: string; totale: number; righe: Riga[] }
  type Gruppo = { nome: string; totale: number; sotto: Map<string, Sotto>; righe: Riga[] }
  const gruppi = new Map<string, Gruppo>()
  // Maiuscole e spazi non creano gruppi doppi
  for (const v of voci) {
    const g: Gruppo = gruppi.get(v.gruppo.toUpperCase()) ?? { nome: v.gruppo, totale: 0, sotto: new Map(), righe: [] }
    gruppi.set(v.gruppo.toUpperCase(), g)
    g.totale += v.importo
    if (v.sotto) {
      const k: Sotto = g.sotto.get(v.sotto.toUpperCase()) ?? { nome: v.sotto, totale: 0, righe: [] }
      g.sotto.set(v.sotto.toUpperCase(), k)
      k.totale += v.importo
      if (v.riga) k.righe.push(v.riga)
    } else if (v.riga) g.righe.push(v.riga)
  }
  const lista = [...gruppi.values()].sort((a, b) => b.totale - a.totale)
  const totale = lista.reduce((t, g) => t + g.totale, 0)
  const testata = (nome: string, importo: number) => (
    <>
      <span className="min-w-0 flex-1 truncate">{nome}</span>
      <span className="shrink-0 font-mono tabular-nums">{fmtEuro(importo)}</span>
    </>
  )

  return (
    <Drawer open onClose={onClose} variant="center" closeOnBlankClick={false} title={titolo} subtitle={sottotitolo}
      headerExtra={<InfoBox title="Come leggere il dettaglio">{info}</InfoBox>}>
      {caricamento ? (
        <p className="py-8 text-center text-sm text-gray-400">Caricamento…</p>
      ) : (
        <>
          <p className="num-display text-3xl font-semibold text-gray-900">{fmtEuro(totale)}</p>
          {lista.length === 0 && <p className="mt-2 text-sm text-gray-400">Nessun dato in questo periodo.</p>}
          <div className="mt-4 space-y-4">
            {lista.map(g => {
              const quota = totale > 0 ? Math.max(0, Math.min(100, (g.totale / totale) * 100)) : 0
              return (
                <section key={g.nome} className="overflow-hidden rounded-xl border border-surface-200">
                  <header className="bg-surface-50 px-3 py-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="min-w-0 truncate text-sm font-semibold text-gray-900">{g.nome}</h3>
                      <p className="shrink-0 font-mono tabular-nums text-base font-semibold text-gray-900">
                        {fmtEuro(g.totale)}<span className="ml-2 text-[11px] font-medium text-gray-500">{quota.toFixed(0)}%</span>
                      </p>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-surface-200">
                      <div className="h-1.5 rounded-full" style={{ width: `${quota}%`, backgroundColor: colore }} />
                    </div>
                  </header>
                  {g.righe.length > 0 && <div className="px-3 py-1"><ElencoRighe righe={g.righe} /></div>}
                  {[...g.sotto.values()].sort((a, b) => b.totale - a.totale).map(k => chiudiSotto ? (
                    <details key={k.nome} className="group border-t border-surface-100 px-3 py-2">
                      <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-gray-700">
                        <span className="text-gray-400 transition-transform group-open:rotate-90">›</span>
                        {testata(k.nome, k.totale)}
                      </summary>
                      <ElencoRighe righe={k.righe} />
                    </details>
                  ) : (
                    <div key={k.nome} className="border-t border-surface-100 px-3 py-2">
                      <h4 className="flex gap-3 text-xs font-semibold text-gray-700">{testata(k.nome, k.totale)}</h4>
                      <ElencoRighe righe={k.righe} />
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

/** Patrimonio: saldi del mese per conto (liquidità) o per fondo (fondo pensione). */
export function DettaglioSaldi({ tipo, sottotitolo, voci, onClose }: {
  tipo: 'liquidita' | 'fondo'; sottotitolo: string; onClose: () => void
  voci: { nome: string; saldo: number; interessi?: number }[]
}) {
  const fondo = tipo === 'fondo'
  return (
    <PopupRaggruppato
      titolo={fondo ? 'Fondo pensione' : 'Liquidità'} sottotitolo={sottotitolo} onClose={onClose}
      colore={fondo ? '#a67c3d' : '#4a6fa1'}
      voci={voci.map((v, i) => ({
        gruppo: v.nome?.trim() || (fondo ? 'Fondo non indicato' : 'Conto non indicato'),
        importo: v.saldo,
        riga: v.interessi ? { chiave: String(i), titolo: 'Saldo', sotto: 'Interessi registrati nel mese', importo: v.saldo, delta: v.interessi, nota: 'interessi' } : undefined,
      }))}
      info={<p>Saldi registrati nel mese scelto, raggruppati per {fondo ? 'fondo' : 'conto'}.</p>}
    />
  )
}

export type TipoCashFlow = 'entrate' | 'uscite' | 'investimenti'

/** Gestione: dettaglio di un mese (o di tutto l'anno) per entrate, uscite o investimenti. */
export function PeriodoCashFlow({ tipo, movimenti, anno, mese, onClose }: {
  tipo: TipoCashFlow; movimenti: Movimento[]; anno: number; mese: string | null; onClose: () => void
}) {
  const sottotitolo = mese ? `${MESI_LABEL[mese as Mese]} ${anno}` : `Tutto il ${anno}`
  const delPeriodo = movimenti.filter(m => {
    const t: TipoCashFlow = m.categoria === 'INVESTIMENTI' ? 'investimenti' : CATEGORIE_ENTRATE.includes(m.categoria) ? 'entrate' : 'uscite'
    return t === tipo && (!mese || m.mese === mese)
  })
  if (tipo === 'investimenti') {
    return <DettaglioInvestimenti titolo="Investimenti" sottotitolo={sottotitolo} onClose={onClose} movimenti={delPeriodo} />
  }
  const voci = [...delPeriodo]
    .sort((a, b) => giorno(b.data_operazione).localeCompare(giorno(a.data_operazione)))
    .map((m, i) => {
      const importo = m.entrate > 0 ? m.entrate : m.uscite
      return {
        gruppo: m.componente?.trim() || 'Componente non indicato',
        sotto: m.categoria || 'Senza categoria',
        importo,
        riga: { chiave: m.id ?? String(i), titolo: m.descrizione, sotto: m.data_operazione, importo },
      }
    })
  return (
    <PopupRaggruppato
      titolo={tipo === 'entrate' ? 'Entrate' : 'Uscite'} sottotitolo={sottotitolo} onClose={onClose} voci={voci} chiudiSotto
      colore={tipo === 'entrate' ? '#3f6b4f' : '#c0504d'}
      info={<p>Raggruppate per componente, con il sottototale di ogni categoria. Tocca una categoria per vedere i movimenti.</p>}
    />
  )
}
