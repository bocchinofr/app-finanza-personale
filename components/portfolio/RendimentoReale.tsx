// components/portfolio/RendimentoReale.tsx
// Card "Rendimento reale (XIRR)": rendimento annualizzato che tiene conto di quando e quanto
// hai versato. Dall'inizio e anno corrente. Carica da sé i movimenti INVESTIMENTI (tutti gli anni)
// e lo storico delle chiusure mese; il valore finale usa le quotazioni live già caricate dal tab.
'use client'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { fetchTutte } from '@/lib/patrimonioAnnuale'
import { calcolaRendimentoReale, type MovimentoInvestimento, type RisultatoPeriodo, type SnapshotValore } from '@/lib/rendimentoReale'
import type { AssetPortafoglio } from '@/types'
import InfoBox from '@/components/ui/InfoBox'
import { IconChart } from '@/components/ui/Icons'
import { fmtEuro, fmtSigned, fmtPct } from '@/components/ui/KpiCard'

const LEGACY = 'Fondo Pensione'

function Tile({ titolo, sotto, r, motivo }: { titolo: string; sotto: string; r: RisultatoPeriodo | null; motivo?: string }) {
  const x = r?.xirr
  const positivo = x != null && x >= 0
  const semplice = r && r.versatoNetto > 0 ? (r.guadagno / r.versatoNetto) * 100 : null
  return (
    <div className="rounded-xl border border-surface-200 px-4 py-3">
      <p className="text-[11px] font-medium text-gray-400 uppercase tracking-wide">{titolo}</p>
      <p className={`num-display text-2xl font-semibold mt-1 ${x == null ? 'text-gray-400' : positivo ? 'text-green-700' : 'text-red-700'}`}>
        {x == null ? 'N/D' : `${fmtPct(x * 100)} annuo`}
      </p>
      <p className="text-[11px] text-gray-400 mt-0.5">{sotto}</p>
      {r && x != null ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-surface-50 px-2.5 py-1.5">
            <p className="text-[10px] text-gray-400">Versato netto</p>
            <p className="text-[13px] font-semibold text-gray-900">{fmtEuro(r.versatoNetto)}</p>
          </div>
          <div className="rounded-lg bg-surface-50 px-2.5 py-1.5">
            <p className="text-[10px] text-gray-400">Guadagno</p>
            <p className={`text-[13px] font-semibold ${r.guadagno >= 0 ? 'text-green-700' : 'text-red-700'}`}>
              {fmtSigned(r.guadagno)}{semplice != null && <span className="font-medium opacity-75"> · {fmtPct(semplice)}</span>}
            </p>
          </div>
        </div>
      ) : (
        <p className="text-xs text-gray-500 mt-3">{r?.motivo ?? motivo ?? 'Dati insufficienti.'}</p>
      )}
    </div>
  )
}

export default function RendimentoReale({
  portafoglio, prezziAttuali,
}: { portafoglio: AssetPortafoglio[]; prezziAttuali: Record<string, { price: number }> }) {
  const [movimenti, setMovimenti] = useState<MovimentoInvestimento[] | null>(null)
  const [snapshot, setSnapshot] = useState<SnapshotValore[]>([])
  const [errore, setErrore] = useState(false)

  useEffect(() => {
    let annullato = false
    async function carica() {
      try {
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return
        const [mov, snap] = await Promise.all([
          fetchTutte<MovimentoInvestimento>((da, a) =>
            supabase.from('movimenti')
              .select('anno, mese, data_operazione, entrate, uscite, portafoglio_id')
              .eq('user_id', user.id).eq('categoria', 'INVESTIMENTI').not('portafoglio_id', 'is', null)
              .range(da, a)),
          fetchTutte<SnapshotValore>((da, a) =>
            supabase.from('portafoglio_storico').select('anno, mese, valore_mercato').eq('user_id', user.id).range(da, a))
            .catch(() => [] as SnapshotValore[]),
        ])
        if (!annullato) { setMovimenti(mov); setSnapshot(snap) }
      } catch (e) {
        console.error('Rendimento reale: caricamento dati non riuscito', e)
        if (!annullato) setErrore(true)
      }
    }
    carica()
    return () => { annullato = true }
  }, [])

  const hasPrezzi = Object.keys(prezziAttuali).length > 0
  const ris = useMemo(() => {
    if (!movimenti || !hasPrezzi) return null
    const prezzi: Record<string, number> = {}
    for (const [t, q] of Object.entries(prezziAttuali)) prezzi[t] = q.price
    return calcolaRendimentoReale({
      assets: portafoglio.filter(a => a.asset !== LEGACY),
      movimenti, prezzi, snapshot,
    })
  }, [movimenti, snapshot, portafoglio, prezziAttuali, hasPrezzi])

  const fmtData = (d: Date) => d.toLocaleDateString('it-IT', { month: '2-digit', year: 'numeric' })

  return (
    <section className="card">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900 mb-3">
        <span className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-lg bg-brand-50 text-brand-700"><IconChart size={16} /></span>
        Rendimento reale (XIRR)
        <InfoBox title="Rendimento reale (XIRR)">
          <p>È il rendimento annuo del portafoglio che tiene conto di <strong>quando</strong> e <strong>quanto</strong> hai versato: un versamento fatto a novembre pesa molto meno di uno di gennaio.</p>
          <p>Separa la performance dai versamenti: il patrimonio può crescere perché hai versato di più, l&apos;XIRR misura solo quanto hanno reso i soldi investiti.</p>
          <p><strong>Dall&apos;inizio</strong> parte dalla data di acquisto degli asset e somma i movimenti INVESTIMENTI collegati. <strong>Anno corrente</strong> parte dall&apos;ultima chiusura mese dell&apos;anno scorso.</p>
          <p>È affidabile solo se i movimenti INVESTIMENTI sono completi e riconciliati con il portafoglio. Il valore finale usa le quotazioni live.</p>
        </InfoBox>
      </h2>
      {errore ? (
        <p className="text-sm text-gray-500">Impossibile caricare i movimenti per il calcolo. Riprova più tardi.</p>
      ) : !hasPrezzi ? (
        <p className="text-sm text-gray-400">In attesa delle quotazioni per calcolare il valore attuale.</p>
      ) : !ris ? (
        <p className="text-sm text-gray-400">Calcolo in corso…</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Tile titolo="Dall'inizio" sotto={ris.dallInizio ? `da ${fmtData(ris.dallInizio.inizio)}` : 'nessun flusso'} r={ris.dallInizio} />
            <Tile titolo={`Anno ${new Date().getFullYear()}`}
              sotto={ris.annoCorrente ? `da fine ${fmtData(ris.annoCorrente.inizio)}` : 'serve la chiusura mese'}
              r={ris.annoCorrente} motivo={ris.motivoAnno} />
          </div>
          {ris.assetEsclusi > 0 && (
            <p className="text-[11px] text-amber-700 mt-3">
              {ris.assetEsclusi} asset senza data di acquisto valida: esclusi dal calcolo.
            </p>
          )}
        </>
      )}
    </section>
  )
}
