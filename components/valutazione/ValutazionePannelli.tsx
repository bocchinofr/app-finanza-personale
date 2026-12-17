// components/valutazione/ValutazionePannelli.tsx
// Pannelli di sola lettura di "Analisi azioni": fonti, fascia KPI, Valutazione, Qualità, Valore intrinseco, Storico.
'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import InfoBox from '@/components/ui/InfoBox'
import Drawer from '@/components/ui/Drawer'
import SegmentedControl from '@/components/ui/SegmentedControl'
import {
  CAMPI, Campo, Esito, GLOSSARIO, GiudizioSalute, Indicatore, Intrinseco, Ipotesi, Misura, Periodo, PuntoStorico, Qualita, SCENARI, Segnale, Settore,
  Sensibilita, fmtMisura, fmtN, fmtSegnato,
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
              : <span className="text-amber-700">Non disponibile: inseriscilo a mano in Ipotesi</span>}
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
            ? 'Imposta il cambio in Ipotesi (quanti ' + mercato!.valuta + ' per 1 ' + periodo!.valuta + '): finché è 1 non genero il segnale.'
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

// ───────────── Sintesi: la pagina semplice ─────────────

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
  if (prud != null && prud > 0) return 'Il prezzo è sotto anche il valore dello scenario prudenziale: anche con ipotesi pessimistiche il titolo vale più di quanto costa.'
  if (cent > 0) return 'Il prezzo è sotto il valore centrale ma sopra quello prudenziale: c\'è margine, ma dipende dalle ipotesi.'
  if (ott != null && ott > 0) return 'Il prezzo è sopra il valore centrale e sotto quello ottimistico: serve che le cose vadano bene perché il prezzo sia giustificato.'
  return 'Il prezzo è sopra anche il valore ottimistico: secondo queste ipotesi il titolo è caro.'
}

export function TabSintesi({ salute, esito, intr, misure, qual, mercato, passi, ipMod, onVai, onIpotesi, onScheda }: {
  salute: GiudizioSalute; esito: Esito; intr: Intrinseco; misure: Misura[]; qual: Qualita; mercato: Mercato | null
  passi: { titolo: string; testo: string }[]; ipMod: boolean; onVai: (t: string) => void; onIpotesi: () => void; onScheda: () => void
}) {
  const v = mercato?.valuta ?? ''
  const prezzo = mercato?.prezzo ?? null
  const costo = misure.filter(m => ['pe', 'pb', 'evebitda', 'pfcf', 'ptbv', 'pnav', 'paffo', 'dy'].includes(m.key) && !m.nonApplicabile)
  const azienda = [...qual.redditivita, ...qual.crescita, ...qual.solidita, ...qual.cassa]
    .filter(i => ['roe', 'roic', 'rote', 'mop', 'crRicavi', 'crEps', 'dnEbitda', 'cet1', 'combined', 'solv', 'mfcf', 'payoutAffo'].includes(i.key))
  const attenzioni: string[] = []
  if (qual.mancanti.length > 0) attenzioni.push(`Mancano ${qual.mancanti.length} dati chiave: i giudizi sono meno affidabili.`)
  if (intr.usati.cent.length === 1) attenzioni.push('Il valore intrinseco si basa su un solo metodo.')
  if (!ipMod) attenzioni.push('Le ipotesi sono quelle generiche del settore, non tarate su questo titolo.')

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <section className={`rounded-lg border p-4 space-y-3 ${TINTA_SEGNALE[esito.segnale]}`}>
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium opacity-80 flex-1"><Voce k="vi">Valutazione</Voce></p>
            <InfoBox title="Come leggere la valutazione">
              <p>Dice se il <strong>prezzo</strong> di oggi è sotto o sopra il <strong>valore stimato</strong> dell&apos;azione. Non dice se l&apos;azienda è buona: per quello guarda la salute.</p>
              <p>Il valore stimato è una media di più metodi, in tre scenari. La differenza tra valore e prezzo è il <strong>margine di sicurezza</strong>. Sotto trovi i passaggi del calcolo.</p>
            </InfoBox>
          </div>
          <p className="num-display text-3xl font-semibold">{esito.titolo}</p>
          {esito.mos.cent != null && prezzo != null && intr.vi.cent != null ? (
            <>
              <p className="text-sm">
                Prezzo <strong className="font-mono">{fmtN(prezzo, 2)} {v}</strong> contro un valore stimato di <strong className="font-mono">{fmtN(intr.vi.cent, 2)} {v}</strong>
                {' '}(<Voce k="mos">margine di sicurezza</Voce> <strong>{fmtSegnato(esito.mos.cent)}</strong>).
              </p>
              <div className="rounded-md bg-white/70 text-gray-700"><ScalaSintesi prud={intr.vi.prud} cent={intr.vi.cent} ott={intr.vi.ott} prezzo={prezzo} /></div>
              <p className="text-[12px] opacity-90">{leggiScala(esito)}</p>
            </>
          ) : <p className="text-sm opacity-90">{esito.motivazione[0]}</p>}
          <button onClick={() => onVai('intrinseco')} className="text-[12px] font-medium underline underline-offset-2">Vedi metodi e scenari</button>
        </section>

        <section className={`rounded-lg border p-4 space-y-3 ${TINTA_SALUTE[salute.livello]}`}>
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium opacity-80 flex-1"><Voce k="salute">Salute dell&apos;azienda</Voce></p>
            <InfoBox title="Come leggere la salute">
              <p>Riassume quattro aspetti: <strong>redditività</strong> (quanto guadagna), <strong>crescita</strong>, <strong>solidità</strong> (debiti) e <strong>cassa</strong>. Ogni indicatore ha un semaforo con soglie visibili.</p>
              <p>Verde vale 1, ambra 0,5, rosso 0; la media dà il giudizio (≥ 75% solida, ≥ 50% discreta, sotto debole). Se un indicatore critico di solidità è rosso, il giudizio non può essere &ldquo;solida&rdquo;.</p>
              <p>È indipendente dal prezzo: un&apos;ottima azienda può essere cara.</p>
            </InfoBox>
          </div>
          <p className="num-display text-3xl font-semibold">{salute.titolo}</p>
          <p className="text-[12px] opacity-90">{salute.nota}</p>
          {(salute.forti.length > 0 || salute.deboli.length > 0) && (
            <ul className="text-sm space-y-1">
              {salute.forti.map((f, i) => <li key={`f${i}`} className="flex gap-2"><i className="mt-1.5 h-2 w-2 rounded-full bg-green-600 shrink-0" />{f}</li>)}
              {salute.deboli.map((f, i) => <li key={`d${i}`} className="flex gap-2"><i className="mt-1.5 h-2 w-2 rounded-full bg-amber-500 shrink-0" />{f}</li>)}
            </ul>
          )}
          <button onClick={() => onVai('qualita')} className="text-[12px] font-medium underline underline-offset-2">Vedi tutti gli indicatori</button>
        </section>
      </div>

      <section className="card">
        <details open>
          <summary className="num-display text-base font-semibold text-gray-900 cursor-pointer">Come ci siamo arrivati</summary>
          <ol className="mt-3 space-y-2 text-sm text-gray-700">
            {passi.map(p => <li key={p.titolo}><p className="font-medium text-gray-900">{p.titolo}</p><p className="text-gray-600">{p.testo}</p></li>)}
          </ol>
          <p className="mt-3 text-[11px] text-gray-400">È una stima basata sui dati e sulle ipotesi inseriti, non un consiglio di acquisto o vendita.</p>
        </details>
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="card">
          <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Quanto costa <span className="text-gray-400 font-normal">· clicca un nome per la spiegazione</span></h3>
          <ul className="grid grid-cols-2 gap-2">
            {costo.map(m => (
              <li key={m.key} className="rounded-md border border-surface-100 px-3 py-2">
                <p className="text-[12px] text-gray-500"><Voce k={m.key} valore={fmtMisura(m.valore, m.fmt)}>{m.label}</Voce></p>
                <p className="font-mono tabular-nums font-semibold text-gray-900">{m.valore == null ? <button onClick={onScheda} className="text-amber-700 text-sm font-normal hover:underline">N/D · inserisci</button> : fmtMisura(m.valore, m.fmt)}</p>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h3 className="num-display text-sm font-semibold text-gray-900 mb-2">Com&apos;è l&apos;azienda <span className="text-gray-400 font-normal">· clicca un nome per la spiegazione</span></h3>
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

      {attenzioni.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium">Da tenere presente:</span>
          {attenzioni.map((a, i) => <span key={i}>{a}</span>)}
          <button onClick={onIpotesi} className="underline font-medium">Adatta le ipotesi</button>
        </div>
      )}
    </div>
  )
}

// ───────────── Valutazione ─────────────

export function TabValutazione({ misure, onScheda }: { misure: Misura[]; onScheda: () => void }) {
  return (
    <section className="card !p-0 overflow-hidden">
      <header className="flex items-center gap-2 px-4 py-3 border-b border-surface-100">
        <h2 className="num-display text-base font-semibold text-gray-900 flex-1">Multipli: quanto costa il titolo</h2>
        <InfoBox title="Come si legge">
          <p>I <strong>multipli</strong> misurano quanto paghi rispetto a ciò che l&apos;azienda guadagna o possiede. Esempio: P/E 15 = paghi 15 per ogni 1 di utile annuo.</p>
          <p>Più basso = più economico, ma va confrontato con aziende simili e con la storia del titolo: un multiplo basso può anche segnalare problemi. Non dicono se l&apos;azienda è buona (per quello c&apos;è &ldquo;Salute azienda&rdquo;).</p>
          <p>Clicca il nome di un indicatore per la spiegazione. <strong>N/D</strong> = dato mancante, mai stimato: lo inserisci tu. Le righe grigie non hanno senso per il settore scelto.</p>
        </InfoBox>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] m-cards">
          <thead><tr><th className="table-th">Indicatore</th><th className="table-th text-right">Valore</th><th className="table-th">Formula</th></tr></thead>
          <tbody>
            {misure.map(m => (
              <tr key={m.key} className={m.nonApplicabile ? 'opacity-50' : ''}>
                <td className="table-td font-medium"><Voce k={m.key} valore={fmtMisura(m.valore, m.fmt)}>{m.label}</Voce></td>
                <td className="table-td text-right font-mono tabular-nums" data-label="Valore">
                  {m.valore != null ? fmtMisura(m.valore, m.fmt) : m.nonApplicabile ? <span className="text-gray-400">n/a</span>
                    : <button onClick={onScheda} className="text-amber-700 hover:underline">N/D · inserisci</button>}
                </td>
                <td className="table-td text-[12px] text-gray-500" data-label="Formula">{m.valore == null && m.motivo ? m.motivo : m.formula}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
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
            {valutati === 0 ? 'Dati insufficienti per un giudizio.' : `${n('ok')} indicatori buoni, ${n('warn')} da osservare, ${n('ko')} deboli su ${valutati} valutabili. Soglie modificabili in Ipotesi.`}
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
          <p>Ogni indicatore ha un <strong>semaforo</strong>: verde = buono, ambra = da osservare, rosso = debole. Le soglie sono scritte sotto ogni riga e le puoi cambiare in Ipotesi. Clicca il nome per sapere cos&apos;è e da dove deriva.</p>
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

// ───────────── Valore intrinseco ─────────────

function ScalaSintesi(p: { prud: number | null; cent: number | null; ott: number | null; prezzo: number | null }) {
  return (
    <div>
      <Scala {...p} />
      <p className="px-3 pb-2 text-[10px] text-gray-500">Barra = da scenario prudenziale a ottimistico · tacca verde = valore centrale · linea nera = prezzo</p>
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
            <p className="absolute top-6 -translate-x-1/2 whitespace-nowrap text-[10px] font-mono text-brand-700">VI {fmtN(cent, 1)}</p>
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

export function TabIntrinseco({ intr, esito, mercato, sens, onIpotesi }: { intr: Intrinseco; esito: Esito; mercato: Mercato | null; sens: Sensibilita; onIpotesi: () => void }) {
  const v = mercato?.valuta ?? ''
  const prezzo = mercato?.prezzo ?? null
  return (
    <section className="card !p-0 overflow-hidden">
      <header className="flex items-center gap-2 px-4 py-3 border-b border-surface-100">
        <h2 className="num-display text-base font-semibold text-gray-900 flex-1">Valore intrinseco: metodi e scenari</h2>
        <button onClick={onIpotesi} className="btn-secondary !py-1.5 !text-[12px]">Modifica ipotesi</button>
        <InfoBox title="Come si legge">
          <p>Il <strong>valore intrinseco</strong> è il prezzo &ldquo;giusto&rdquo; stimato per un&apos;azione. Si ottiene con più metodi (righe della tabella) e tre scenari: <strong>prudenziale</strong> (ipotesi pessimistiche), <strong>centrale</strong> e <strong>ottimistico</strong>.</p>
          <p>Nella scala in alto: la <strong>barra</strong> va dal valore prudenziale all&apos;ottimistico, la <strong>tacca verde</strong> è il centrale, la <strong>linea nera</strong> è il prezzo. Prezzo a sinistra della barra = molto conveniente; dentro la barra = prezzo in linea; a destra = caro.</p>
          <p>Il <strong>margine di sicurezza</strong> è la distanza tra valore e prezzo: positivo = prezzo sotto il valore. La stima dipende dalle ipotesi (pulsante Modifica ipotesi): sono assunzioni tue, non dati. Clicca un metodo per vedere come funziona.</p>
        </InfoBox>
      </header>
      <ScalaSintesi prud={intr.vi.prud} cent={intr.vi.cent} ott={intr.vi.ott} prezzo={prezzo} />
      {esito.mos.cent != null && <p className="px-4 pb-3 text-sm text-gray-700">{leggiScala(esito)}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead>
            <tr><th className="table-th">Metodo</th>{SCENARI.map(s => <th key={s.id} className="table-th text-right"><Voce k="scenari">{s.label}</Voce></th>)}</tr>
          </thead>
          <tbody>
            {intr.metodi.map(m => (
              <tr key={m.id}>
                <td className="table-td">
                  <p className="font-medium text-gray-800"><Voce k={`m:${m.id}`}>{m.label}</Voce></p>
                  <p className="text-[11px] text-gray-400 leading-snug">{m.valori.cent == null && m.motivo ? `N/D: ${m.motivo}` : m.formula}</p>
                </td>
                {SCENARI.map(s => <td key={s.id} className="table-td text-right font-mono tabular-nums">{m.valori[s.id] == null ? <span className="text-gray-300">N/D</span> : fmtN(m.valori[s.id]!, 2)}</td>)}
              </tr>
            ))}
            <tr className="bg-surface-50">
              <td className="table-td font-semibold text-gray-900"><Voce k="vi">Valore intrinseco</Voce> {v && `(${v})`}</td>
              {SCENARI.map(s => <td key={s.id} className="table-td text-right font-mono tabular-nums font-semibold">{intr.vi[s.id] == null ? 'N/D' : fmtN(intr.vi[s.id]!, 2)}</td>)}
            </tr>
            <tr>
              <td className="table-td text-gray-600">Prezzo di mercato</td>
              {SCENARI.map(s => <td key={s.id} className="table-td text-right font-mono tabular-nums text-gray-600">{prezzo == null ? 'N/D' : fmtN(prezzo, 2)}</td>)}
            </tr>
            <tr>
              <td className="table-td font-semibold"><Voce k="mos">Margine di sicurezza</Voce></td>
              {SCENARI.map(s => {
                const m = esito.mos[s.id]
                return <td key={s.id} className={`table-td text-right font-mono tabular-nums font-semibold ${m == null ? 'text-gray-300' : m >= 0 ? 'text-green-700' : 'text-red-700'}`}>{m == null ? 'N/D' : fmtSegnato(m)}</td>
              })}
            </tr>
          </tbody>
        </table>
      </div>
      {intr.note.length > 0 && <ul className="px-4 py-3 text-[12px] text-gray-500 space-y-1 border-t border-surface-100">{intr.note.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      {sens.righe.length > 0 && sens.base !== 'nd' && (
        <div className="border-t border-surface-100">
          <div className="flex items-center gap-2 px-4 pt-3">
            <h3 className="num-display text-sm font-semibold text-gray-900 flex-1">E se le ipotesi fossero diverse?</h3>
            <InfoBox title="A cosa serve">
              <p>Sposta una ipotesi alla volta (le altre restano ferme) e mostra come cambiano il valore stimato centrale e il verdetto. Non devi cambiare nulla: serve a capire <strong>quanto è fragile la stima</strong>.</p>
              <p>Se il verdetto cambia con piccoli spostamenti, la stima è incerta: fidati meno. Se resta uguale, è più solida. In grassetto i casi in cui il verdetto cambia.</p>
            </InfoBox>
          </div>
          {sens.frase && <p className="px-4 pt-1 text-sm text-gray-700">{sens.frase}</p>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] mt-2">
              <thead><tr><th className="table-th">Se cambia</th><th className="table-th">Verso il basso</th><th className="table-th">Verso l&apos;alto</th></tr></thead>
              <tbody>
                {sens.righe.map(r => (
                  <tr key={r.id}>
                    <td className="table-td font-medium text-gray-800">{r.etichetta}</td>
                    {([['giu', r.testoGiu, r.giu], ['su', r.testoSu, r.su]] as const).map(([k, testo, c]) => {
                      const cambia = c.segnale !== 'nd' && c.segnale !== sens.base
                      return (
                        <td key={k} className={`table-td ${cambia ? 'font-semibold' : ''}`}>
                          <p className="text-[11px] text-gray-400 font-normal">{testo}</p>
                          <p className="font-mono tabular-nums">{c.vi == null ? 'N/D' : fmtN(c.vi, 2)} <span className="font-sans text-[12px] text-gray-500">{c.segnale === 'sotto' ? 'sottovalutata' : c.segnale === 'sopra' ? 'sopravvalutata' : c.segnale === 'corretta' ? 'corretta' : ''}</span></p>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}

// ───────────── Storico ─────────────

type KpiStorico = 'ricavi' | 'mop' | 'roe' | 'fcf' | 'eps' | 'dnEbitda'
const KPI_STORICO: { value: KpiStorico; label: string; fmt: 'mln' | 'pct' | 'px' | 'x' }[] = [
  { value: 'ricavi', label: 'Ricavi', fmt: 'mln' }, { value: 'mop', label: 'Margine op.', fmt: 'pct' }, { value: 'roe', label: 'ROE', fmt: 'pct' },
  { value: 'fcf', label: 'FCF', fmt: 'mln' }, { value: 'eps', label: 'EPS', fmt: 'px' }, { value: 'dnEbitda', label: 'Debito/EBITDA', fmt: 'x' },
]
const TICK = { fontSize: 11, fill: '#6b7280' }

export function TabStorico({ serie, snapshots, valuta, onSalva, salvando }: {
  serie: PuntoStorico[]; snapshots: Snapshot[]; valuta: string; onSalva: () => void; salvando: boolean
}) {
  const [kpi, setKpi] = useState<KpiStorico>('ricavi')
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
        <div className="px-4 py-2 overflow-x-auto"><SegmentedControl options={KPI_STORICO.map(k => ({ value: k.value, label: k.label }))} value={kpi} onChange={setKpi} ariaLabel="KPI" /></div>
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
          <h2 className="num-display text-base font-semibold text-gray-900 flex-1">Valore intrinseco nel tempo</h2>
          <button onClick={onSalva} disabled={salvando} className="btn-primary !py-1.5 !text-[12px]">{salvando ? 'Salvo…' : 'Salva istantanea'}</button>
          <InfoBox title="Come si legge">
            <p>Un&apos;<strong>istantanea</strong> salva la stima di oggi: prezzo, valore intrinseco (con le ipotesi di quel momento) e margine di sicurezza. Premi &ldquo;Salva istantanea&rdquo; ogni volta che aggiorni i dati o rivedi le ipotesi: nel tempo vedrai se il prezzo si avvicina al valore o se la stima cambia.</p>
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
            <Line type="monotone" dataKey="vi" name="VI centrale" stroke="#3f6b4f" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="prud" name="VI prudenziale" stroke="#a9b092" strokeDasharray="4 3" dot={false} />
            <Line type="monotone" dataKey="ott" name="VI ottimistico" stroke="#a9b092" strokeDasharray="4 3" dot={false} />
          </LineChart>
        )}
        {snapshots.length > 0 && (
          <div className="overflow-x-auto border-t border-surface-100">
            <table className="w-full min-w-[420px]">
              <thead><tr><th className="table-th">Data</th><th className="table-th text-right">Prezzo</th><th className="table-th text-right">VI centrale</th><th className="table-th text-right">Margine</th><th className="table-th">Segnale</th></tr></thead>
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
