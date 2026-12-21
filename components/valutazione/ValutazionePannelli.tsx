// components/valutazione/ValutazionePannelli.tsx
// Pannelli di sola lettura di "Analisi azioni": fonti, Sintesi (schermata unica), Valutazione, Salute azienda, Storico.
'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import KpiCard from '@/components/ui/KpiCard'
import InfoBox from '@/components/ui/InfoBox'
import Drawer from '@/components/ui/Drawer'
import SegmentedControl from '@/components/ui/SegmentedControl'
import {
  CAMPI, Campo, Esito, GLOSSARIO, GiudizioSalute, Indicatore, Ipotesi, Misura, MetodoRif, Periodo, PuntoStorico, Qualita, Riferimento,
  Segnale, Settore, fmtMisura, fmtN, fmtSegnato,
} from '@/lib/valutazione'

export interface Mercato { prezzo: number | null; valuta: string; aggiornato: string | null; fonte: string; manuale: boolean }
export interface Snapshot {
  data: string; prezzo: number | null; valuta: string | null
  vi_prudenziale: number | null; vi_centrale: number | null; vi_ottimistico: number | null
  margine_sicurezza: number | null; segnale: string | null
}

const dataIt = (s: string | null) => (s ? new Date(s).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—')

// ───────────── fonti: sempre visibili ─────────────

export function FonteStrip({ mercato, periodo, ip, onScheda }: { mercato: Mercato | null; periodo: Periodo | null; ip: Ipotesi; onScheda: () => void }) {
  const diverse = !!(mercato && periodo && mercato.valuta && periodo.valuta !== mercato.valuta)
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2 text-[12px]">
        <div className="rounded-lg bg-surface-50 border border-surface-100 px-3 py-2">
          <p className="text-gray-500">Prezzo</p>
          <p className="text-gray-800">
            {mercato?.prezzo != null
              ? <>{mercato.manuale ? 'Inserito a mano' : mercato.fonte} · <span className="font-mono">{mercato.valuta || '—'}</span> · {dataIt(mercato.aggiornato)}</>
              : <span className="text-amber-700">Non disponibile: inseriscilo a mano in Avanzate</span>}
          </p>
        </div>
        <div className="rounded-lg bg-surface-50 border border-surface-100 px-3 py-2">
          <p className="text-gray-500">Dati di bilancio</p>
          <p className="text-gray-800">
            {periodo
              ? <>{periodo.fonte} · <span className="font-semibold">{periodo.etichetta}</span> (chiuso il {dataIt(periodo.fine)}) · <span className="font-mono">{periodo.valuta}</span> · agg. {dataIt(periodo.aggiornato)}</>
              : <button onClick={onScheda} className="text-amber-700 underline">Nessun dato: importa dalla SEC o compila la scheda</button>}
          </p>
        </div>
      </div>
      {diverse && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
          Il bilancio è in {periodo!.valuta} e il prezzo in {mercato!.valuta}. {ip.cambio === 1
            ? 'Imposta il cambio in Avanzate (quanti ' + mercato!.valuta + ' per 1 ' + periodo!.valuta + '): finché è 1 non genero il segnale.'
            : `Uso un cambio di ${fmtN(ip.cambio, 4)} ${mercato!.valuta} per 1 ${periodo!.valuta} (inserito da te).`}
        </div>
      )}
    </div>
  )
}

// ───────────── spiegazioni cliccabili ─────────────

const SpiegaCtx = createContext<(k: string, valore?: string) => void>(() => {})

export function SpiegaProvider({ children }: { children: ReactNode }) {
  const [sel, setSel] = useState<{ k: string; valore?: string } | null>(null)
  const v = sel ? GLOSSARIO[sel.k] : null
  const blocco = (t: string, x: string) => (
    <div><p className="text-[11px] uppercase tracking-wide text-gray-400 mb-0.5">{t}</p><p>{x}</p></div>
  )
  return (
    <SpiegaCtx.Provider value={(k, valore) => { if (GLOSSARIO[k]) setSel({ k, valore }) }}>
      {children}
      <Drawer open={!!v} onClose={() => setSel(null)} variant="center" title={v?.nome ?? ''} subtitle={sel?.valore ? `Valore attuale: ${sel.valore}` : undefined}>
        {v && <div className="space-y-3 text-sm text-gray-700">{blocco('Cos\'è', v.cosa)}{blocco('Come si calcola / da dove arriva', v.come)}{blocco('Come leggerlo', v.lettura)}</div>}
      </Drawer>
    </SpiegaCtx.Provider>
  )
}

// Nome di un indicatore: al clic mostra cos'è, da dove deriva e come leggerlo
export function Voce({ k, valore, children, className = '' }: { k: string; valore?: string; children: ReactNode; className?: string }) {
  const apri = useContext(SpiegaCtx)
  if (!GLOSSARIO[k]) return <span className={className}>{children}</span>
  return (
    <button type="button" onClick={() => apri(k, valore)} title="Clicca per la spiegazione"
      className={`text-left underline decoration-dotted decoration-gray-300 underline-offset-4 hover:decoration-brand-600 ${className}`}>
      {children}
    </button>
  )
}


// ───────────── Sintesi: una schermata ─────────────

const TINTA_SEGNALE: Record<Segnale, string> = {
  sotto: 'bg-green-50 text-green-800 border-green-200',
  corretta: 'bg-accent2-50 text-accent2-700 border-accent2-100',
  sopra: 'bg-red-50 text-red-800 border-red-200',
  nd: 'bg-surface-50 text-gray-500 border-surface-200',
}
const TINTA_SALUTE: Record<GiudizioSalute['livello'], string> = {
  solida: 'bg-green-50 text-green-800 border-green-200', discreta: 'bg-amber-50 text-amber-800 border-amber-200',
  debole: 'bg-red-50 text-red-800 border-red-200', nd: 'bg-surface-50 text-gray-500 border-surface-200',
}

function leggiScala(e: Esito): string {
  const { prud, cent, ott } = e.mos
  if (cent == null) return ''
  if (prud != null && prud > 0) return 'Il prezzo è sotto anche la fascia bassa della storia: costa meno di quasi sempre in passato.'
  if (cent > 0) return 'Il prezzo è sotto la mediana storica ma dentro la fascia normale: costa meno del solito.'
  if (ott != null && ott > 0) return 'Il prezzo è sopra la mediana storica ma sotto la fascia alta: costa più del solito.'
  return 'Il prezzo è sopra anche la fascia alta della storia: è tra i livelli più cari mai pagati per questa azienda.'
}

// stato di un gruppo di indicatori: media dei semafori (verde 1, ambra 0,5, rosso 0)
function statoGruppo(lista: Indicatore[]): 'ok' | 'warn' | 'ko' | 'nd' {
  const v = lista.filter(i => i.stato === 'ok' || i.stato === 'warn' || i.stato === 'ko')
  if (v.length === 0) return 'nd'
  const m = v.reduce((a, i) => a + (i.stato === 'ok' ? 1 : i.stato === 'warn' ? 0.5 : 0), 0) / v.length
  return m >= 0.75 ? 'ok' : m >= 0.5 ? 'warn' : 'ko'
}

export function TabSintesi({ salute, esito, rif, misure, qual, mercato, passi, conc, manca, importando, onVai, onImpostazioni, onScheda }: {
  salute: GiudizioSalute; esito: Esito; rif: Riferimento; misure: Misura[]; qual: Qualita; mercato: Mercato | null
  passi: { titolo: string; testo: string }[]; conc: string | null
  manca: { voce: string; dove: string }[]; importando: boolean
  onVai: (t: string) => void; onImpostazioni: () => void; onScheda: () => void
}) {
  const [aperto, setAperto] = useState<'passi' | 'numeri' | 'attenzioni' | null>(null)
  const v = mercato?.valuta ?? ''
  const prezzo = mercato?.prezzo ?? null
  const mos = esito.mos.cent
  const tone = mos == null ? 'neutral' : mos >= 0 ? 'positive' : 'negative'
  const cap = misure.find(m => m.key === 'mktcap')
  const costo = misure.filter(m => ['pe', 'pb', 'evebitda', 'pfcf', 'ptbv', 'pnav', 'paffo', 'dy'].includes(m.key) && !m.nonApplicabile)
  const azienda = [...qual.redditivita, ...qual.crescita, ...qual.solidita, ...qual.cassa]
    .filter(i => ['roe', 'roic', 'rote', 'mop', 'crRicavi', 'crEps', 'dnEbitda', 'cet1', 'combined', 'solv', 'mfcf', 'payoutAffo'].includes(i.key))
  const gruppi: [string, Indicatore[]][] = [['Redditività', qual.redditivita], ['Crescita', qual.crescita], ['Solidità', qual.solidita], ['Cassa', qual.cassa]]
  const attenzioni: string[] = []
  if (qual.mancanti.length > 0) attenzioni.push(`Mancano ${qual.mancanti.length} dati chiave: i giudizi sono meno affidabili.`)
  if (conc) attenzioni.push(conc)
  if (rif.metodi.some(m => m.fonte === 'manuale')) attenzioni.push('Alcuni multipli sono scelti da te, non ricavati dalla storia.')
  if (rif.metodi.every(m => m.fonte === 'nd')) attenzioni.push('Storia insufficiente: servono almeno 3 anni con la capitalizzazione a fine anno.')
  attenzioni.push('I multipli storici valgono se l\'azienda non è cambiata molto; per le cicliche un multiplo basso al picco degli utili può ingannare.')

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <section className={`rounded-lg border p-4 space-y-2 ${TINTA_SEGNALE[esito.segnale]}`}>
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium opacity-80 flex-1"><Voce k="vi">Valutazione</Voce></p>
            <InfoBox title="Come leggere la valutazione">
              <p>Confronta il <strong>prezzo di oggi</strong> con quello che il mercato ha pagato in passato per la stessa azienda, applicato ai suoi numeri attuali. Nessuna previsione sul futuro.</p>
              <p>&ldquo;Sottovalutata&rdquo; = costa meno del solito per questa azienda. Non dice se l&apos;azienda è buona: per quello c&apos;è la salute.</p>
            </InfoBox>
          </div>
          <p className="num-display text-3xl font-semibold">{esito.titolo}</p>
          {mos != null ? (
            <>
              <p className="text-sm">{mos >= 0 ? `Il prezzo è ${fmtN(Math.abs(mos), 0)}% sotto` : `Il prezzo è ${fmtN(Math.abs(mos), 0)}% sopra`} il livello a cui il mercato l&apos;ha valutata in passato.</p>
              <div className="rounded-md bg-white/70 text-gray-700"><ScalaSintesi prud={rif.vi.prud} cent={rif.vi.cent} ott={rif.vi.ott} prezzo={prezzo} /></div>
            </>
          ) : <p className="text-sm opacity-90">{esito.motivazione[0]}</p>}
          <div className="flex items-center gap-3 pt-1">
            <button onClick={() => setAperto('passi')} className="text-[12px] font-medium underline underline-offset-2">Come ci siamo arrivati</button>
            <button onClick={() => onVai('valutazione')} className="text-[12px] font-medium underline underline-offset-2">Dettaglio</button>
          </div>
        </section>

        <section className={`rounded-lg border p-4 space-y-2 ${TINTA_SALUTE[salute.livello]}`}>
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium opacity-80 flex-1"><Voce k="salute">Salute dell&apos;azienda</Voce></p>
            <InfoBox title="Come leggere la salute">
              <p>Riassume <strong>redditività</strong> (quanto guadagna), <strong>crescita</strong>, <strong>solidità</strong> (debiti) e <strong>cassa</strong>, con semafori e soglie visibili. Si basa solo su dati attuali e storici.</p>
              <p>Verde vale 1, ambra 0,5, rosso 0; la media dà il giudizio (≥ 75% solida, ≥ 50% discreta, sotto debole). È indipendente dal prezzo.</p>
            </InfoBox>
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <p className="num-display text-3xl font-semibold">{salute.titolo}</p>
            {salute.affidabilita && <span className="rounded-full bg-white/70 px-2 py-0.5 text-[11px] text-gray-600" title={`Calcolata su ${salute.nValutati} indicatori`}>affidabilità {salute.affidabilita}</span>}
          </div>
          <p className="text-sm">{salute.punteggio == null ? salute.nota : `${salute.forti.length ? salute.forti.length + ' punti di forza' : 'Nessun punto di forza netto'}${salute.deboli.length ? ` e ${salute.deboli.length} da osservare` : ''}.`}</p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {gruppi.filter(([, l]) => l.length > 0).map(([n, l]) => (
              <span key={n} className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-2.5 py-1 text-[12px] text-gray-700">
                <i className={`h-2 w-2 rounded-full ${PUNTO[statoGruppo(l)]}`} />{n}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-3 pt-1">
            <button onClick={() => setAperto('numeri')} className="text-[12px] font-medium underline underline-offset-2">Numeri chiave</button>
            <button onClick={() => onVai('qualita')} className="text-[12px] font-medium underline underline-offset-2">Tutti gli indicatori</button>
          </div>
        </section>
      </div>

      {importando && <p className="rounded-lg border border-surface-200 bg-surface-50 px-3 py-2 text-[13px] text-gray-600">Sto leggendo i bilanci dalla SEC e i prezzi di fine anno da Yahoo…</p>}
      {!importando && manca.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
          <p className="font-medium">Cosa manca ({manca.length})</p>
          <ul className="mt-1 space-y-0.5">
            {manca.slice(0, 3).map(m => <li key={m.voce}><strong>{m.voce}</strong> <span className="text-amber-800/80">— {m.dove}</span></li>)}
          </ul>
          <div className="mt-1.5 flex items-center gap-3 text-[12px] font-medium">
            {manca.length > 3 && <button onClick={() => setAperto('attenzioni')} className="underline underline-offset-2">Vedi tutto</button>}
            <button onClick={onScheda} className="underline underline-offset-2">Apri scheda dati</button>
          </div>
        </section>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Prezzo" color="#4a6fa1" value={fmtMisura(prezzo, 'px', v)} delta={null}
          badge={<span className="text-[11px] text-gray-400">{mercato?.manuale ? 'manuale' : 'ultima quotazione'}</span>}
          minis={[{ label: 'Market cap', value: fmtMisura(cap?.valore ?? null, 'mln', v) }]} />
        <KpiCard label="Prezzo ai multipli storici" color="#3f6b4f" value={fmtMisura(rif.vi.cent, 'px', v)} delta={null}
          badge={<span className="text-[11px] text-gray-400">mediana</span>}
          minis={[{ label: 'Fascia bassa', value: fmtMisura(rif.vi.prud, 'px', v) }, { label: 'Fascia alta', value: fmtMisura(rif.vi.ott, 'px', v) }]} />
        <KpiCard label="Margine di sicurezza" color="#a9b092" tone={tone} value={mos == null ? 'N/D' : fmtSegnato(mos)} delta={null}
          badge={<span className="text-[11px] text-gray-400">vs mediana storica</span>}
          minis={[{ label: 'Vs fascia bassa', value: esito.mos.prud == null ? 'N/D' : fmtSegnato(esito.mos.prud) }, { label: 'Vs fascia alta', value: esito.mos.ott == null ? 'N/D' : fmtSegnato(esito.mos.ott) }]} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setAperto('passi')} className="btn-secondary">Come ci siamo arrivati</button>
        <button onClick={() => setAperto('numeri')} className="btn-secondary">Numeri chiave</button>
        <button onClick={() => setAperto('attenzioni')} className="btn-secondary">Da tenere presente ({attenzioni.length})</button>
        <span className="flex-1" />
        <p className="text-[11px] text-gray-400">Stima basata sui dati, non un consiglio di acquisto o vendita.</p>
      </div>

      <Drawer open={aperto === 'passi'} onClose={() => setAperto(null)} variant="center" title="Come ci siamo arrivati" subtitle="Passo per passo, con i numeri reali">
        <ol className="space-y-3 text-sm text-gray-700">
          {passi.map(p => <li key={p.titolo}><p className="font-medium text-gray-900">{p.titolo}</p><p className="text-gray-600">{p.testo}</p></li>)}
        </ol>
      </Drawer>
      <Drawer open={aperto === 'attenzioni'} onClose={() => setAperto(null)} variant="center" title="Da tenere presente">
        {manca.length > 0 && (
          <div className="mb-4 space-y-1.5 text-sm text-gray-700">
            <p className="font-medium text-gray-900">Cosa manca e dove trovarlo</p>
            <ul className="list-disc pl-5 space-y-1">{manca.map(m => <li key={m.voce}><strong>{m.voce}</strong>: {m.dove}</li>)}</ul>
          </div>
        )}
        <ul className="space-y-2 text-sm text-gray-700 list-disc pl-5">{attenzioni.map((a, i) => <li key={i}>{a}</li>)}</ul>
        <button onClick={() => { setAperto(null); onImpostazioni() }} className="btn-secondary mt-4">Apri Avanzate</button>
      </Drawer>
      <Drawer open={aperto === 'numeri'} onClose={() => setAperto(null)} title="Numeri chiave" subtitle="Clicca un nome per la spiegazione">
        <div className="space-y-5">
          <section>
            <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Quanto costa</h3>
            <ul className="grid grid-cols-2 gap-2">
              {costo.map(m => (
                <li key={m.key} className="rounded-md border border-surface-100 px-3 py-2">
                  <p className="text-[12px] text-gray-500"><Voce k={m.key} valore={fmtMisura(m.valore, m.fmt)}>{m.label}</Voce></p>
                  <p className="font-mono tabular-nums font-semibold text-gray-900">{m.valore == null ? <button onClick={onScheda} className="text-amber-700 text-sm font-normal hover:underline">N/D · inserisci</button> : fmtMisura(m.valore, m.fmt)}</p>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Com&apos;è l&apos;azienda</h3>
            <ul className="grid grid-cols-2 gap-2">
              {azienda.map(i => (
                <li key={i.key} className="rounded-md border border-surface-100 px-3 py-2">
                  <p className="text-[12px] text-gray-500 flex items-center gap-1.5"><i className={`h-2 w-2 rounded-full ${PUNTO[i.stato]}`} /><Voce k={i.key} valore={fmtMisura(i.valore, i.fmt)}>{i.label}</Voce></p>
                  <p className="font-mono tabular-nums font-semibold text-gray-900">{i.valore == null ? 'N/D' : fmtMisura(i.valore, i.fmt)}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </Drawer>
    </div>
  )
}

// ───────────── Valutazione: oggi contro la storia ─────────────

function BarraStoria({ m }: { m: MetodoRif }) {
  const st = m.stat
  if (!st || st.min == null || st.max == null) return null
  const xs = [st.min, st.max, ...(m.attuale != null ? [m.attuale] : [])]
  const lo = Math.min(...xs) * 0.9, hi = Math.max(...xs) * 1.1
  const pos = (x: number) => `${((x - lo) / (hi - lo)) * 100}%`
  return (
    <div className="relative h-2 rounded-full bg-surface-100 min-w-[120px]">
      {st.p25 != null && st.p75 != null && <div className="absolute h-2 rounded-full bg-brand-200" style={{ left: pos(st.p25), width: `calc(${pos(st.p75)} - ${pos(st.p25)})` }} />}
      {st.med != null && <div className="absolute -top-0.5 h-3 w-0.5 bg-brand-600" style={{ left: pos(st.med) }} />}
      {m.attuale != null && <div className="absolute -top-1 h-4 w-1 rounded bg-gray-800" style={{ left: pos(m.attuale) }} title="Oggi" />}
    </div>
  )
}

export function TabValutazione({ rif, misure, esito, mercato, conc, onScheda, onImpostazioni }: {
  rif: Riferimento; misure: Misura[]; esito: Esito; mercato: Mercato | null; conc: string | null; onScheda: () => void; onImpostazioni: () => void
}) {
  const v = mercato?.valuta ?? ''
  const prezzo = mercato?.prezzo ?? null
  const altri = misure.filter(m => !rif.metodi.some(x => x.id === m.key) && !m.nonApplicabile && m.key !== 'prezzo')
  return (
    <div className="space-y-3">
      <section className="card !p-0 overflow-hidden">
        <header className="flex items-center gap-2 px-4 py-3 border-b border-surface-100">
          <h2 className="num-display text-base font-semibold text-gray-900 flex-1">Oggi contro la sua storia</h2>
          <button onClick={onImpostazioni} className="btn-secondary !py-1.5 !text-[12px]">Avanzate</button>
          <InfoBox title="Come si legge">
            <p>Per ogni <strong>multiplo</strong> (es. P/E = quanti anni di utile paghi) vedi quello di <strong>oggi</strong> e quello che il mercato ha pagato <strong>negli anni passati</strong> per la stessa azienda.</p>
            <p>Nella barra: la fascia verde è il range normale (dal 25° al 75° percentile), la tacca verde scura la mediana, la linea nera il valore di oggi. Linea a sinistra della fascia = costa meno del solito.</p>
            <p>L&apos;ultima colonna applica la mediana ai numeri di oggi e dà il <strong>prezzo ai multipli storici</strong>. Il valore finale è la media dei metodi. Nessuna previsione: solo dati attuali e storici.</p>
            <p>Clicca il nome di un multiplo per la spiegazione.</p>
          </InfoBox>
        </header>
        <ScalaSintesi prud={rif.vi.prud} cent={rif.vi.cent} ott={rif.vi.ott} prezzo={prezzo} />
        {esito.mos.cent != null && <p className="px-4 pb-3 text-sm text-gray-700">{leggiScala(esito)}{conc ? ` ${conc}` : ''}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead><tr>
              <th className="table-th">Multiplo</th><th className="table-th text-right">Oggi</th><th className="table-th">Storia (fascia e mediana)</th>
              <th className="table-th text-right">Oggi vs mediana</th><th className="table-th text-right">Prezzo alla mediana {v && `(${v})`}</th>
            </tr></thead>
            <tbody>
              {rif.metodi.map(m => {
                const med = m.mult.cent
                const diff = m.attuale != null && med != null && med > 0 ? (m.attuale / med - 1) * 100 : null
                return (
                  <tr key={m.id}>
                    <td className="table-td">
                      <p className="font-medium text-gray-800"><Voce k={`m:${m.id}`}>{m.label}</Voce></p>
                      <p className="text-[11px] text-gray-400 leading-snug">
                        {m.fonte === 'storia' && m.stat ? `${m.stat.n} anni di storia` : m.fonte === 'manuale' ? 'Multiplo scelto da te' : 'N/D'}
                      </p>
                    </td>
                    <td className="table-td text-right font-mono tabular-nums">{m.attuale == null ? 'N/D' : `${fmtN(m.attuale, 1)}x`}</td>
                    <td className="table-td">
                      {m.fonte === 'storia' && m.stat && m.stat.med != null ? (
                        <div className="space-y-1">
                          <BarraStoria m={m} />
                          <p className="text-[11px] text-gray-500 font-mono">{fmtN(m.stat.p25 ?? 0, 1)}x – {fmtN(m.stat.p75 ?? 0, 1)}x · mediana {fmtN(m.stat.med, 1)}x</p>
                        </div>
                      ) : m.fonte === 'manuale' ? <p className="text-[12px] text-gray-600 font-mono">mediana {fmtN(m.mult.cent ?? 0, 1)}x (tua)</p>
                        : <p className="text-[12px] text-amber-700">{m.motivo} <button onClick={onScheda} className="underline">Scheda dati</button></p>}
                    </td>
                    <td className={`table-td text-right font-mono tabular-nums ${diff == null ? 'text-gray-300' : diff <= 0 ? 'text-green-700' : 'text-red-700'}`}>{diff == null ? 'N/D' : `${diff >= 0 ? '+' : '−'}${fmtN(Math.abs(diff), 0)}%`}</td>
                    <td className="table-td text-right font-mono tabular-nums">{m.valori.cent == null ? 'N/D' : fmtN(m.valori.cent, 2)}</td>
                  </tr>
                )
              })}
              <tr className="bg-surface-50">
                <td className="table-td font-semibold text-gray-900" colSpan={4}><Voce k="vi">Prezzo ai multipli storici (media)</Voce> · fascia bassa {rif.vi.prud == null ? 'N/D' : fmtN(rif.vi.prud, 2)} · alta {rif.vi.ott == null ? 'N/D' : fmtN(rif.vi.ott, 2)}</td>
                <td className="table-td text-right font-mono tabular-nums font-semibold">{rif.vi.cent == null ? 'N/D' : fmtN(rif.vi.cent, 2)}</td>
              </tr>
              <tr>
                <td className="table-td text-gray-600" colSpan={4}>Prezzo di mercato</td>
                <td className="table-td text-right font-mono tabular-nums text-gray-600">{prezzo == null ? 'N/D' : fmtN(prezzo, 2)}</td>
              </tr>
              <tr>
                <td className="table-td font-semibold" colSpan={4}><Voce k="mos">Margine di sicurezza</Voce></td>
                <td className={`table-td text-right font-mono tabular-nums font-semibold ${esito.mos.cent == null ? 'text-gray-300' : esito.mos.cent >= 0 ? 'text-green-700' : 'text-red-700'}`}>{esito.mos.cent == null ? 'N/D' : fmtSegnato(esito.mos.cent)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {rif.note.length > 0 && <ul className="px-4 py-3 text-[12px] text-gray-500 space-y-1 border-t border-surface-100">{rif.note.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      </section>

      {altri.length > 0 && (
        <section className="card">
          <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Altri indicatori di prezzo <span className="text-gray-400 font-normal">· senza storia, solo oggi</span></h3>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {altri.map(m => (
              <li key={m.key} className="rounded-md border border-surface-100 px-3 py-2">
                <p className="text-[12px] text-gray-500"><Voce k={m.key} valore={fmtMisura(m.valore, m.fmt)}>{m.label}</Voce></p>
                <p className="font-mono tabular-nums font-semibold text-gray-900">{m.valore == null ? <button onClick={onScheda} className="text-amber-700 text-sm font-normal hover:underline">N/D · inserisci</button> : fmtMisura(m.valore, m.fmt)}</p>
                {m.valore == null && m.motivo && <p className="text-[11px] text-gray-400 leading-snug mt-0.5">{m.motivo}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

// ───────────── Qualità ─────────────

const PUNTO: Record<Indicatore['stato'], string> = { ok: 'bg-green-600', warn: 'bg-amber-500', ko: 'bg-red-600', nd: 'bg-gray-300', info: 'bg-surface-300' }
const ETICHETTA: Record<Indicatore['stato'], string> = { ok: 'Buono', warn: 'Da osservare', ko: 'Debole', nd: 'N/D', info: 'Informativo' }

function RigaIndicatore({ i }: { i: Indicatore }) {
  const soglia = i.verde != null && i.ambra != null && i.dir
    ? `verde ${i.dir} ${fmtN(i.verde, i.verde % 1 ? 1 : 0)} · ambra ${i.dir} ${fmtN(i.ambra, i.ambra % 1 ? 1 : 0)}` : null
  return (
    <li className="flex items-start gap-3 py-2 border-b border-surface-100 last:border-b-0">
      <span className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${PUNTO[i.stato]}`} title={ETICHETTA[i.stato]} />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-gray-800"><Voce k={i.key} valore={fmtMisura(i.valore, i.fmt)}>{i.label}</Voce></p>
        <p className="text-[11px] text-gray-400 leading-snug">{i.valore == null && i.motivo ? i.motivo : i.formula}{soglia ? ` · ${soglia}` : ''}</p>
      </div>
      <p className="font-mono tabular-nums text-sm font-semibold text-gray-900 whitespace-nowrap">{i.valore == null ? 'N/D' : fmtMisura(i.valore, i.fmt)}</p>
    </li>
  )
}

export function TabQualita({ q, settore, onScheda }: { q: Qualita; settore: Settore; onScheda: () => void }) {
  const tutti = [...q.redditivita, ...q.crescita, ...q.solidita, ...q.cassa]
  const n = (s: Indicatore['stato']) => tutti.filter(i => i.stato === s).length
  const valutati = n('ok') + n('warn') + n('ko')
  const sezioni: [string, Indicatore[]][] = [['Redditività', q.redditivita], ['Crescita', q.crescita], ['Solidità finanziaria', q.solidita], ['Cassa', q.cassa]]
  const etichetta = (k: Campo) => CAMPI.find(c => c.key === k)?.label ?? k
  return (
    <div className="space-y-3">
      <section className="card flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex-1 min-w-[220px]">
          <p className="num-display text-base font-semibold text-gray-900">Salute sommaria</p>
          <p className="text-[12px] text-gray-500">
            {valutati === 0 ? 'Dati insufficienti per un giudizio.' : `${n('ok')} indicatori buoni, ${n('warn')} da osservare, ${n('ko')} deboli su ${valutati} valutabili. Soglie modificabili in Avanzate.`}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[12px] text-gray-600">
          <span className="flex items-center gap-1"><i className={`h-2.5 w-2.5 rounded-full ${PUNTO.ok}`} />{n('ok')}</span>
          <span className="flex items-center gap-1"><i className={`h-2.5 w-2.5 rounded-full ${PUNTO.warn}`} />{n('warn')}</span>
          <span className="flex items-center gap-1"><i className={`h-2.5 w-2.5 rounded-full ${PUNTO.ko}`} />{n('ko')}</span>
          <span className="flex items-center gap-1"><i className={`h-2.5 w-2.5 rounded-full ${PUNTO.nd}`} />{n('nd')}</span>
        </div>
        <InfoBox title="Come si legge">
          <p>Qui si misura <strong>quanto è buona l&apos;azienda</strong>, a prescindere dal prezzo: un&apos;ottima azienda può essere cara e una mediocre economica.</p>
          <p>Ogni indicatore ha un <strong>semaforo</strong>: verde = buono, ambra = da osservare, rosso = debole. Le soglie sono scritte sotto ogni riga e le puoi cambiare in Avanzate (Avanzate). Clicca il nome per sapere cos&apos;è e da dove deriva.</p>
          <p>Si guardano quattro cose: <strong>redditività</strong> (quanto guadagna), <strong>crescita</strong>, <strong>solidità</strong> (quanto debito ha) e <strong>cassa</strong> (quanta ne produce). Gli indicatori cambiano col settore ({settore}).</p>
        </InfoBox>
      </section>
      {q.mancanti.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 flex flex-wrap items-center gap-x-2">
          <span>Dati chiave mancanti: {q.mancanti.map(etichetta).join(', ')}.</span>
          <button onClick={onScheda} className="underline font-medium">Inseriscili nella scheda</button>
        </div>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {sezioni.filter(([, l]) => l.length > 0).map(([titolo, lista]) => (
          <section key={titolo} className="card">
            <h3 className="num-display text-sm font-semibold text-gray-900 mb-1">{titolo}</h3>
            <ul>{lista.map(i => <RigaIndicatore key={i.key} i={i} />)}</ul>
          </section>
        ))}
      </div>
    </div>
  )
}

function ScalaSintesi(p: { prud: number | null; cent: number | null; ott: number | null; prezzo: number | null }) {
  return (
    <div>
      <Scala {...p} />
      <p className="px-3 pb-2 text-[10px] text-gray-500">Barra = fascia storica (bassa-alta) · tacca verde = mediana storica · linea nera = prezzo di oggi</p>
    </div>
  )
}

function Scala({ prud, cent, ott, prezzo }: { prud: number | null; cent: number | null; ott: number | null; prezzo: number | null }) {
  const v = [prud, cent, ott, prezzo].filter((x): x is number => x != null)
  if (v.length < 2) return null
  const min = Math.min(...v) * 0.85, max = Math.max(...v) * 1.08
  const pos = (x: number) => `${((x - min) / (max - min)) * 100}%`
  return (
    <div className="px-4 pt-6 pb-8">
      <div className="relative h-2 rounded-full bg-surface-100">
        {prud != null && ott != null && (
          <div className="absolute h-2 rounded-full bg-brand-200" style={{ left: pos(prud), width: `calc(${pos(ott)} - ${pos(prud)})` }} />
        )}
        {cent != null && (
          <div className="absolute -top-1.5" style={{ left: pos(cent) }}>
            <div className="h-5 w-1 -translate-x-1/2 rounded bg-brand-600" />
            <p className="absolute top-6 -translate-x-1/2 whitespace-nowrap text-[10px] font-mono text-brand-700">Mediana {fmtN(cent, 1)}</p>
          </div>
        )}
        {prezzo != null && (
          <div className="absolute -top-3" style={{ left: pos(prezzo) }}>
            <p className="absolute -top-4 -translate-x-1/2 whitespace-nowrap text-[10px] font-mono text-gray-800">Prezzo {fmtN(prezzo, 1)}</p>
            <div className="h-8 w-0.5 -translate-x-1/2 bg-gray-800" />
          </div>
        )}
      </div>
    </div>
  )
}

// ───────────── Storico ─────────────

type KpiStorico = 'ricavi' | 'mop' | 'roe' | 'fcf' | 'eps' | 'dnEbitda' | 'pe' | 'pfcf' | 'pb'
const KPI_STORICO: { value: KpiStorico; label: string; fmt: 'mln' | 'pct' | 'px' | 'x' }[] = [
  { value: 'ricavi', label: 'Ricavi', fmt: 'mln' }, { value: 'mop', label: 'Margine op.', fmt: 'pct' }, { value: 'roe', label: 'ROE', fmt: 'pct' },
  { value: 'fcf', label: 'FCF', fmt: 'mln' }, { value: 'eps', label: 'EPS', fmt: 'px' }, { value: 'dnEbitda', label: 'Debito/EBITDA', fmt: 'x' },
  { value: 'pe', label: 'P/E', fmt: 'x' }, { value: 'pfcf', label: 'P/FCF', fmt: 'x' }, { value: 'pb', label: 'P/B', fmt: 'x' },
]
const TICK = { fontSize: 11, fill: '#6b7280' }

export function TabStorico({ serie, snapshots, valuta, onSalva, salvando }: {
  serie: PuntoStorico[]; snapshots: Snapshot[]; valuta: string; onSalva: () => void; salvando: boolean
}) {
  const [kpiSel, setKpi] = useState<KpiStorico>('ricavi')
  const disp = KPI_STORICO.filter(k => serie.some(x => x[k.value] != null))
  const kpi: KpiStorico = disp.some(k => k.value === kpiSel) ? kpiSel : (disp[0]?.value ?? 'ricavi')
  const def = KPI_STORICO.find(k => k.value === kpi)!
  const dati = serie.map(p => ({ anno: p.anno, v: p[kpi] }))
  const dSnap = snapshots.map(s => ({ data: dataIt(s.data), prezzo: s.prezzo, vi: s.vi_centrale, prud: s.vi_prudenziale, ott: s.vi_ottimistico }))
  const grafico = (children: ReactNode) => <div className="h-56 px-2 pb-2"><ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer></div>
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="card !p-0 overflow-hidden">
        <header className="flex items-center gap-2 px-4 py-3 border-b border-surface-100">
          <h2 className="num-display text-base font-semibold text-gray-900 flex-1">KPI per anno</h2>
          <InfoBox title="Come si legge">
            <p>Mostra come sono cambiati negli anni i principali numeri dell&apos;azienda, dai bilanci annuali salvati. Cerca la <strong>tendenza</strong>: ricavi, utile per azione e cassa che crescono, margini stabili o in aumento e debito che non sale sono buoni segni.</p>
            <p>Sotto al grafico trovi cosa significa l&apos;indicatore selezionato e come è calcolato. Servono almeno due anni.</p>
          </InfoBox>
        </header>
        <div className="px-4 py-2 overflow-x-auto"><SegmentedControl options={disp.map(k => ({ value: k.value, label: k.label }))} value={kpi} onChange={setKpi} ariaLabel="KPI" /></div>
        {dati.length < 2 ? <p className="px-4 py-8 text-sm text-gray-400">Servono almeno due bilanci annuali.</p> : grafico(
          <BarChart data={dati} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#ececE1" vertical={false} />
            <XAxis dataKey="anno" tick={TICK} tickLine={false} axisLine={false} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={48} />
            <Tooltip formatter={(x: unknown) => [typeof x === 'number' ? fmtMisura(x, def.fmt) : 'N/D', def.label]} />
            <Bar dataKey="v" fill="#5c8752" radius={[4, 4, 0, 0]} />
          </BarChart>
        )}
              {(() => {
          const g = GLOSSARIO[kpi]
          const validi = dati.filter(d => d.v != null)
          const prima = validi[0], ultima = validi[validi.length - 1]
          const tendenza = prima && ultima && prima !== ultima && prima.v != null && ultima.v != null
            ? `Da ${fmtMisura(prima.v, def.fmt)} (${prima.anno}) a ${fmtMisura(ultima.v, def.fmt)} (${ultima.anno}).` : ''
          return (
            <div className="px-4 pb-4 text-[13px] text-gray-600 space-y-1">
              {tendenza && <p className="font-medium text-gray-800">{tendenza}</p>}
              <p><strong>{g.nome}.</strong> {g.cosa}</p>
              <p><span className="text-gray-400">Come si calcola:</span> {g.come}</p>
              <p><span className="text-gray-400">Come leggerlo:</span> {g.lettura}</p>
            </div>
          )
        })()}
      </section>
      <section className="card !p-0 overflow-hidden">
        <header className="flex items-center gap-2 px-4 py-3 border-b border-surface-100">
          <h2 className="num-display text-base font-semibold text-gray-900 flex-1">Prezzo di riferimento nel tempo</h2>
          <button onClick={onSalva} disabled={salvando} className="btn-primary !py-1.5 !text-[12px]">{salvando ? 'Salvo…' : 'Salva istantanea'}</button>
          <InfoBox title="Come si legge">
            <p>Un&apos;<strong>istantanea</strong> salva la stima di oggi: prezzo, prezzo ai multipli storici e margine di sicurezza. Premi &ldquo;Salva istantanea&rdquo; ogni volta che aggiorni i dati o rivedi le ipotesi: nel tempo vedrai se il prezzo si avvicina al valore o se la stima cambia.</p>
            <p>Il grafico serve ad avere memoria delle tue valutazioni, non a prevedere il prezzo.</p>
          </InfoBox>
        </header>
        {dSnap.length < 2 ? <p className="px-4 py-8 text-sm text-gray-400">{dSnap.length === 0 ? 'Nessuna istantanea salvata.' : 'Una sola istantanea: ne serve un\'altra per vedere l\'andamento.'}</p> : grafico(
          <LineChart data={dSnap} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#ececE1" vertical={false} />
            <XAxis dataKey="data" tick={TICK} tickLine={false} axisLine={false} />
            <YAxis tick={TICK} tickLine={false} axisLine={false} width={48} domain={['auto', 'auto']} />
            <Tooltip formatter={(x: unknown) => (typeof x === 'number' ? `${fmtN(x, 2)} ${valuta}` : 'N/D')} />
            <Line type="monotone" dataKey="prezzo" name="Prezzo" stroke="#4a6fa1" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="vi" name="Mediana storica" stroke="#3f6b4f" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="prud" name="Fascia bassa" stroke="#a9b092" strokeDasharray="4 3" dot={false} />
            <Line type="monotone" dataKey="ott" name="Fascia alta" stroke="#a9b092" strokeDasharray="4 3" dot={false} />
          </LineChart>
        )}
        {snapshots.length > 0 && (
          <div className="overflow-x-auto border-t border-surface-100">
            <table className="w-full min-w-[420px]">
              <thead><tr><th className="table-th">Data</th><th className="table-th text-right">Prezzo</th><th className="table-th text-right">Mediana storica</th><th className="table-th text-right">Margine</th><th className="table-th">Segnale</th></tr></thead>
              <tbody>
                {[...snapshots].reverse().slice(0, 8).map(s => (
                  <tr key={s.data}>
                    <td className="table-td">{dataIt(s.data)}</td>
                    <td className="table-td text-right font-mono tabular-nums">{s.prezzo == null ? 'N/D' : fmtN(s.prezzo, 2)}</td>
                    <td className="table-td text-right font-mono tabular-nums">{s.vi_centrale == null ? 'N/D' : fmtN(s.vi_centrale, 2)}</td>
                    <td className="table-td text-right font-mono tabular-nums">{s.margine_sicurezza == null ? 'N/D' : fmtSegnato(s.margine_sicurezza)}</td>
                    <td className="table-td text-[12px]">{s.segnale ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
