// components/portfolio/RadiografiaEtf.tsx
'use client'
import { useEffect, useState, type ReactNode } from 'react'
import type { PosizioneEtf, RisultatoLookthrough } from '@/lib/portfolioLookthrough'
import { fmtEuro, fmtPct } from '@/lib/portfolioFormat'
import Drawer from '@/components/ui/Drawer'

const SOGLIE_DEFAULT = { sopra: 25, comune: 50, settore: 50, sotto: 15 }
const CHIAVE_SOGLIE = 'soglieRadiografia2'
const CAMPI = [
  ['sopra', 'Alleggerire', 'Di quanto supera la media (in proporzione)'],
  ['comune', 'Simili per società', 'Quota in comune sulla parte censita'],
  ['settore', 'Simili per settore', 'Peso minimo dello stesso settore in entrambi'],
  ['sotto', 'Aumentare', 'Di quanto sta sotto la media (in proporzione)'],
] as const
const CHIAVE_VOLUTI = 'etfConcentrazioneVoluta'
const ESITI = {
  alleggerire: { titolo: 'Valuta di alleggerire', punto: 'bg-red-500', box: 'bg-red-50 text-red-700' },
  valutare: { titolo: 'Da tenere d\'occhio', punto: 'bg-amber-400', box: 'bg-amber-50 text-amber-700' },
  aumentare: { titolo: 'Si può aumentare', punto: 'bg-green-500', box: 'bg-green-50 text-green-700' },
  linea: { titolo: 'Nessun intervento', punto: 'bg-gray-300', box: 'bg-surface-100 text-gray-700' },
  voluta: { titolo: 'Concentrazione voluta', punto: 'bg-blue-500', box: 'bg-blue-50 text-blue-700' },
  mancanti: { titolo: 'Inserisci la composizione', punto: 'border-2 border-gray-300', box: 'bg-surface-100 text-gray-600' },
} as const

export interface SchedaStrumento {
  id: string; nome: string; descrizione: string; colore?: string
  valore: number; plus: number; plusPct: number | null
  percPatr: number; percAz: number | null
  dati?: { testo: string; ok: boolean; titolo?: string; apri: () => void }
}

export default function RadiografiaEtf({ selettore, strumenti, etf, lt, valAzionario }: {
  selettore: ReactNode; strumenti: SchedaStrumento[];
  etf: PosizioneEtf[]; lt: RisultatoLookthrough;valAzionario: number
}) {
  const [info, setInfo] = useState(false)
  const [regole, setRegole] = useState(false)
  const [sel, setSel] = useState<string | null>(null)
  const [soglie, setSoglie] = useState(SOGLIE_DEFAULT)
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(CHIAVE_SOGLIE) || 'null')
      if (v) setSoglie({ ...SOGLIE_DEFAULT, ...v })
    } catch { /* default */ }
  }, [])
  const salvaSoglie = (v: typeof SOGLIE_DEFAULT) => {
    setSoglie(v)
    try { localStorage.setItem(CHIAVE_SOGLIE, JSON.stringify(v)) } catch { /* non salvate */ }
  }
  const [voluti, setVoluti] = useState<string[]>([])
  useEffect(() => {
    try { setVoluti(JSON.parse(localStorage.getItem(CHIAVE_VOLUTI) || '[]')) } catch { /* nessuno */ }
  }, [])
  const cambiaVoluto = (id: string) => {
    const v = voluti.includes(id) ? voluti.filter(x => x !== id) : [...voluti, id]
    setVoluti(v)
    try { localStorage.setItem(CHIAVE_VOLUTI, JSON.stringify(v)) } catch { /* non salvato */ }
  }
  // Settore in cui il portafoglio è già più esposto
  const settoreTop = lt.settori[0]?.nome ?? null
  const kAlto = 1 + soglie.sopra / 100, kBasso = 1 - soglie.sotto / 100
  const prime10 = new Set(lt.societa.slice(0, 10).map(s => s.chiave))
  const quota = (lista: RisultatoLookthrough['settori'], nome: string, e: PosizioneEtf) =>
    ((lista.find(v => v.nome === nome)?.contributi.find(c => c.etfId === e.id)?.euro ?? 0) / e.valore) * 100

  const base = etf.filter(e => e.valore > 0).map(e => {
    const pesi = new Map<string, number>()
    let comune = 0, top = 0
    for (const s of lt.societa) {
      const c = s.contributi.find(x => x.etfId === e.id)
      if (!c) continue
      const w = (c.euro / e.valore) * 100
      pesi.set(s.chiave, w)
      if (s.nEtf > 1) comune += w
      if (prime10.has(s.chiave)) top += w
    }
    const cop = lt.coperture.find(c => c.etfId === e.id)
    return {
      e, pesi, comune, top,
      prime10Etf: Array.from(pesi.values()).sort((a, b) => b - a).slice(0, 10).reduce((s, w) => s + w, 0),
      mappato: cop?.copertura ?? 0,
      tech: cop?.coperturaSettori != null && settoreTop ? quota(lt.settori, settoreTop, e) : null,
      usa: cop?.coperturaPaesi != null ? quota(lt.paesi, 'Stati Uniti', e) : null,
    }
  })

  // Medie del portafoglio azionario, pesate per valore (solo ETF con il dato)
  const media = (campo: 'top' | 'tech') => {
    const v = base.filter(r => r.pesi.size > 0 && r[campo] != null)
    const tot = v.reduce((s, r) => s + r.e.valore, 0)
    return tot > 0 ? v.reduce((s, r) => s + (r[campo] as number) * r.e.valore, 0) / tot : 0
  }
  const mTop = media('top'), mTech = media('tech')

  // Settore più pesante di un singolo ETF
  const dominante = (e: PosizioneEtf) => lt.settori
    .map(v => ({ nome: v.nome, pct: quota(lt.settori, v.nome, e) }))
    .sort((a, b) => b.pct - a.pct)[0]
  const righe = base.map(r => {
    const confronti = base.filter(o => o.e.id !== r.e.id).map(o => {
      let grezzo = 0
      r.pesi.forEach((w, k) => { grezzo += Math.min(w, o.pesi.get(k) ?? 0) })
      // rapporto sulla parte censita dell'ETF meno coperto
      const censito = Math.min(r.mappato, o.mappato)
      const pct = censito > 0 ? Math.min((grezzo / censito) * 100, 100) : 0
      const sa = dominante(r.e), sb = dominante(o.e)
      const settore = sa && sb && sa.nome === sb.nome && sa.pct > soglie.settore && sb.pct > soglie.settore ? sa.nome : null
      return { nome: o.e.ticker || o.e.nome, pct, grezzo, censito, settore }
    }).sort((a, b) => Number(!!b.settore) - Number(!!a.settore) || b.pct - a.pct)
    const simili = confronti.filter(x => x.pct > 0 || x.settore).slice(0, 3)
    const alto = (v: number | null, m: number) => v != null && m > 0 && v >= m * kAlto
    const basso = (v: number | null, m: number) => v != null && m > 0 && v <= m * kBasso
    const simile = confronti.some(x => x.pct >= soglie.comune || x.settore !== null)
    const concentra = alto(r.top, mTop) || alto(r.tech, mTech)
    const tag: keyof typeof ESITI =
      r.pesi.size === 0 ? 'mancanti'
        : (simile || concentra) && voluti.includes(r.e.id) ? 'voluta'
          : simile && concentra ? 'alleggerire'
            : simile || concentra ? 'valutare'
              : basso(r.top, mTop) && basso(r.tech, mTech) ? 'aumentare' : 'linea'
    return { ...r, simili, simile, concentra, tag }
  })

  const det = righe.find(r => r.e.id === sel)
  const ordinati = [...strumenti].sort((a, b) => b.percPatr - a.percPatr)
  const gruppi = [
    { titolo: 'Azionari', lista: ordinati.filter(x => x.percAz !== null), stile: 'bg-white' },
    { titolo: 'Obbligazionari e monetari', lista: ordinati.filter(x => x.percAz === null), stile: 'bg-blue-50' },
  ].filter(g => g.lista.length > 0)
  const esito = (ok: boolean) => (
    <span className={`text-xs font-semibold rounded-full px-2 py-0.5 ${ok ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{ok ? 'Sì' : 'No'}</span>
  )
  const titolo = (t: string, ok?: boolean) => (
    <p className="flex items-center justify-between gap-2 text-sm font-semibold text-gray-900">{t}{ok !== undefined && esito(ok)}</p>
  )

  const nomeDi = (r: (typeof righe)[number]) => r.e.ticker || r.e.nome
  // Barra con tacca sulla media del portafoglio
  const metrica = (label: string, v: number | null, colore: string, m: number) => (
    <div>
      <div className="flex justify-between text-sm">
        <span className="text-gray-600">{label}</span>
        <span className="font-mono tabular-nums font-semibold text-gray-900">{v == null ? '–' : fmtPct(v, 0)}</span>
      </div>
      <div className="relative mt-1 h-2 rounded-full bg-surface-100">
        <div className="h-full rounded-full" style={{ width: `${Math.min(v ?? 0, 100)}%`, backgroundColor: colore }} />
        {m > 0 && <span className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-gray-800" style={{ left: `${Math.min(m, 100)}%` }} />}
      </div>
    </div>
  )
  const quotaAz = (v: number) => valAzionario > 0 ? fmtPct((v / valAzionario) * 100) : '–'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {selettore}
        <button onClick={() => setRegole(true)}
          className="ml-auto rounded-full border border-surface-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 hover:bg-surface-50">Soglie</button>
        <button onClick={() => setInfo(true)} aria-label="Come leggere la radiografia"
          className="w-7 h-7 rounded-full border border-gray-300 bg-white text-gray-500 text-sm font-semibold hover:bg-gray-100">i</button>
      </div>

      {gruppi.map(g => (
        <div key={g.titolo}>
          <p className="mb-2 text-sm font-semibold text-gray-600">{g.titolo}</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.lista.map(x => {
              const r = righe.find(y => y.e.id === x.id)
              return (
                <div key={x.id} onClick={r ? () => setSel(x.id) : undefined}
                  className={`${g.stile} rounded-2xl border border-surface-200 shadow-sm p-4 flex flex-col gap-2 min-w-0 ${r ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: x.colore }} />
                    <span className="text-[15px] font-semibold text-gray-900 truncate">{x.nome}</span>
                    <span className="ml-auto text-xl font-mono tabular-nums font-bold text-gray-900">{fmtPct(x.percPatr)}</span>
                  </div>
                  <p className="text-[13px] text-gray-500 truncate" title={x.descrizione}>{x.descrizione}</p>
                  <div className="flex flex-wrap justify-between gap-x-2 font-mono tabular-nums">
                    <span className="text-[15px] font-semibold text-gray-900">{fmtEuro(x.valore)}</span>
                    <span className={`text-sm font-semibold ${x.plus >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                      {fmtEuro(x.plus)}{x.plusPct !== null && ` (${fmtPct(x.plusPct)})`}
                    </span>
                  </div>
                  {x.percAz !== null && <p className="text-[13px] text-gray-600"><strong className="text-sm text-gray-900">{fmtPct(x.percAz)}</strong> dell&apos;azionario</p>}
                  {(r || x.dati) && (
                    <div className="mt-auto pt-1 flex items-center justify-between gap-2">
                      {r ? (
                        <button onClick={() => setSel(x.id)} title={ESITI[r.tag].titolo} aria-label={`${ESITI[r.tag].titolo}: apri il dettaglio`}
                          className={`w-5 h-5 rounded-full ${ESITI[r.tag].punto}`} />
                      ) : <span />}
                      {x.dati && (
                        <button onClick={e => { e.stopPropagation(); x.dati?.apri() }} title={x.dati.titolo}
                          className={`text-xs px-2.5 py-1 rounded-full border ${x.dati.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
                          Dati: {x.dati.testo}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      ))}

      <Drawer open={!!det} onClose={() => setSel(null)} title={det ? nomeDi(det) : ''} subtitle={det?.e.nome}>
        {det && (
          <div className="space-y-5">
            <div className={`rounded-xl px-3 py-2.5 ${ESITI[det.tag].box}`}>
              <p className="text-sm font-semibold">{ESITI[det.tag].titolo}</p>
              <p className="text-[13px] text-gray-700">
                {det.tag === 'mancanti' ? 'Senza le società inserite non posso valutarlo.'
                  : `${det.simile ? 'È simile ad altri ETF' : 'Non è un doppione'} e ${det.concentra ? 'aumenta la tua concentrazione' : 'non aumenta la concentrazione'}.`}
              </p>
            </div>
            {det.pesi.size > 0 && (
              <>
                <div className="space-y-1.5">
                  {titolo('È simile ad altri ETF?', det.simile)}
                  {det.simili.map(x => (
                    <div key={x.nome} className="text-sm text-gray-600">
                      <div className="flex justify-between gap-2">
                        <span>In comune con {x.nome}</span>
                        <span className={`font-mono tabular-nums font-semibold ${x.pct >= soglie.comune ? 'text-red-600' : 'text-gray-900'}`}>{fmtPct(x.pct, 0)}</span>
                      </div>
                      <p className="text-[13px] text-gray-500">{fmtPct(x.grezzo, 0)} in comune su {fmtPct(x.censito, 0)} censito{x.settore && <> · <strong className="text-red-600">stesso settore: {x.settore}</strong></>}</p>
                    </div>
                  ))}
                  <p className="text-[13px] text-gray-500">Simili dal {soglie.comune}% in comune, o se entrambi superano il {soglie.settore}% nello stesso settore.</p>
                </div>
                <div className="space-y-2">
                  {titolo('Ti concentra troppo?', det.concentra)}
                  {settoreTop && metrica(settoreTop, det.tech, det.tech != null && mTech > 0 && det.tech >= mTech * kAlto ? '#ef4444' : '#9ca3af', mTech)}
                  {metrica('Tue 10 maggiori società', det.top, mTop > 0 && det.top >= mTop * kAlto ? '#ef4444' : '#9ca3af', mTop)}
                  <p className="text-[13px] text-gray-500">La tacca nera è la tua media; rosso se la supera del {soglie.sopra}%.</p>
                </div>
                <div className="space-y-1.5">
                  {titolo('Settori: ETF / il tuo azionario')}
                  {lt.settori.map(v => ({ nome: v.nome, etf: quota(lt.settori, v.nome, det.e), tot: lt.euroSettoriDettagliati > 0 ? (v.euro / lt.euroSettoriDettagliati) * 100 : 0 }))
                    .filter(v => v.etf > 0).sort((a, b) => b.etf - a.etf).slice(0, 4).map(v => (
                      <div key={v.nome} className="flex justify-between gap-2 text-sm text-gray-600">
                        <span className="truncate">{v.nome}</span>
                        <span className="shrink-0 font-mono tabular-nums"><strong className="text-gray-900">{fmtPct(v.etf, 0)}</strong> / {fmtPct(v.tot, 0)}</span>
                      </div>
                    ))}
                </div>
                <div className="space-y-1.5">
                  {titolo('Società principali: ETF / il tuo azionario')}
                  {lt.societa.filter(x => det.pesi.has(x.chiave)).sort((a, b) => (det.pesi.get(b.chiave) ?? 0) - (det.pesi.get(a.chiave) ?? 0)).slice(0, 5).map(x => (
                    <div key={x.chiave} className="flex justify-between gap-2 text-sm text-gray-600">
                      <span className="truncate">{x.nome}{x.nEtf > 1 && ` · ${x.nEtf} ETF`}</span>
                      <span className="shrink-0 font-mono tabular-nums"><strong className="text-gray-900">{fmtPct(det.pesi.get(x.chiave) ?? 0)}</strong> / {quotaAz(x.euro)}</span>
                    </div>
                  ))}
                </div>
                <p className="text-[13px] text-gray-500">
                  {det.pesi.size} società inserite = <strong className="text-gray-900">{fmtPct(det.mappato, 0)} dell&apos;ETF</strong>
                  {det.pesi.size > 10 && <> (le prime 10: {fmtPct(det.prime10Etf, 0)})</>}
                  {det.usa != null && <> · Stati Uniti {fmtPct(det.usa, 0)}</>}
                </p>
                <label className="flex items-start gap-2 rounded-xl border border-surface-200 px-3 py-2.5 text-sm text-gray-700">
                  <input type="checkbox" className="mt-1" checked={voluti.includes(det.e.id)} onChange={() => cambiaVoluto(det.e.id)} />
                  <span><strong className="text-gray-900">Concentrazione voluta</strong><span className="block text-[13px] text-gray-500">Non segnalare questo ETF: l&apos;ho scelto apposta.</span></span>
                </label>
              </>
            )}
          </div>
        )}
      </Drawer>

      <Drawer open={regole} onClose={() => setRegole(false)} variant="center" title="Soglie degli esiti" closeOnBlankClick={false}>
        <div className="space-y-3">
          {CAMPI.map(([k, titolo, descr]) => (
            <label key={k} className="flex items-center justify-between gap-3 text-sm">
              <span><strong className="text-gray-900">{titolo}</strong><span className="block text-[13px] text-gray-500">{descr}</span></span>
              <span className="shrink-0">
                <input type="number" min={0} max={100} value={soglie[k]}
                  onChange={e => salvaSoglie({ ...soglie, [k]: Math.min(Math.max(Number(e.target.value), 0), 100) })}
                  className="w-16 rounded-lg border border-surface-200 px-2 py-1 text-right" /> %
              </span>
            </label>
          ))}
          <button onClick={() => salvaSoglie(SOGLIE_DEFAULT)} className="text-[13px] font-semibold text-accent2-700 underline">Ripristina valori iniziali</button>
          <p className="text-[13px] text-gray-500">Salvate su questo dispositivo.</p>
        </div>
      </Drawer>

      <Drawer open={info} onClose={() => setInfo(false)} variant="center" title="Come leggere la radiografia">
        <div className="space-y-4 text-sm text-gray-700">
          <div>
            <p className="font-semibold text-gray-900 mb-1">I colori del pallino</p>
            <ul className="space-y-1.5">
              {([
                ['alleggerire', 'simile ad altri e concentra'], ['valutare', 'solo una delle due cose'],
                ['aumentare', 'non è un doppione e pesa meno della media'], ['linea', 'nessuna delle condizioni'],
                ['voluta', 'segnato da te come scelta'], ['mancanti', 'composizione da inserire'],
              ] as const).map(([k, t]) => (
                <li key={k} className="flex items-center gap-2">
                  <span className={`w-4 h-4 rounded-full shrink-0 ${ESITI[k].punto}`} />
                  <span><strong>{ESITI[k].titolo}</strong>: {t}.</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="font-semibold text-gray-900 mb-1">I valori</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Percentuale in grande</strong>: peso sul patrimonio.</li>
              <li><strong>Simile per società</strong>: per ogni società in comune conta il peso minore tra i due ETF. La somma, divisa per la parte censita del meno coperto, è almeno il {soglie.comune}%. È una stima.</li>
              <li><strong>Simile per settore</strong>: entrambi hanno più del {soglie.settore}% nello stesso settore.</li>
              <li><strong>Concentra</strong>: nel settore dove sei più esposto{settoreTop && ` (${settoreTop})`}, o nelle tue 10 maggiori società, supera la media del {soglie.sopra}%.</li>
              <li><strong>Si può aumentare</strong>: entrambi i pesi almeno il {soglie.sotto}% sotto la media.</li>
              <li><strong>Copertura</strong>: la somiglianza è stimata sulla parte censita del meno coperto dei due ETF; con poca copertura la stima è fragile, perché il resto non è noto.</li>
            </ul>
          </div>
          <p>Sono indicatori per orientarti, non consigli di acquisto o vendita.</p>
        </div>
      </Drawer>
    </div>
  )
}
