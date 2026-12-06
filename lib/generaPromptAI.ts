// lib/generaPromptAI.ts
// Prompt per un'AI esterna, già compilato con i dati reali, pensato per decidere
// se e come ribilanciare il portafoglio. Struttura a blocchi:
// istruzioni -> profilo -> flussi -> portafoglio -> metriche già calcolate ->
// regole dell'utente -> domanda. Nessun dato viene inventato: ciò che manca è "N/D".

import { AnalisiFinanziaria } from './analisiCalculations'
import { AssetPortafoglio, Profilo, MESI, statoAttuale } from '@/types'
import { calcolaLookthrough, ComposizioneEtf, PosizioneEtf } from './portfolioLookthrough'

export type ProfiloPrompt = Profilo & {
  birth_date?: string | null
  employment_status?: string | null
  financial_goals?: string[] | null
  financial_goals_note?: string | null
  has_pension_fund?: boolean | null
  pension_fund_type?: string | null
  pension_fund_tfr?: boolean | null
}

export interface ContestoPrompt {
  portafoglio: AssetPortafoglio[]
  prezziAttuali: Record<string, number>
  profilo: ProfiloPrompt | null
  prezziOk: boolean            // false se le quotazioni live non sono disponibili
  tickerSenzaPrezzo: string[]  // ticker valorizzati al prezzo di carico
  composizioni: ComposizioneEtf[] // composizioni ETF inserite nel modulo Portfolio Analysis (look-through)
}

export interface OpzioniPrompt {
  domanda?: string
  anonimizza?: boolean         // importi arrotondati a 100 €, età in fascia, niente note libere
}

// ---------------------------------------------------------------------------
// Metadati strumenti noti (per ISIN). TER INDICATIVI: verificare sul KID.
// Per strumenti non presenti: tipo ricavato dalla classe, TER non disponibile.
// ---------------------------------------------------------------------------
type TipoStrumento = 'core' | 'value' | 'tematico' | 'settoriale' | 'azione' | 'obbligazionario' | 'monetario'
const META_ETF: Record<string, { ter: number | null; tipo: TipoStrumento }> = {
  LU2196472984: { ter: 0.15, tipo: 'core' },            // XS5E  S&P 500 Swap, hedged EUR
  IE00BGHQ0G80: { ter: 0.20, tipo: 'core' },            // XMAW  MSCI ACWI ESG Screened
  IE00BL25JM42: { ter: 0.25, tipo: 'value' },           // XDEV  MSCI World Value
  IE00BMY76136: { ter: 0.25, tipo: 'core' },            // XZWE  MSCI World ESG, hedged EUR
  IE00B4L5Y983: { ter: 0.20, tipo: 'core' },            // SWDA  iShares Core MSCI World
  IE00BGV5VN51: { ter: 0.35, tipo: 'tematico' },        // XAIX  AI & Big Data
  IE00BM67HT60: { ter: 0.25, tipo: 'settoriale' },      // XDWT  MSCI World IT
  LU0290356871: { ter: 0.15, tipo: 'obbligazionario' }, // X13E  Eurozone Gov 1-3
  LU0290358497: { ter: 0.10, tipo: 'monetario' },       // XEON  EUR Overnight Swap
  US0846707026: { ter: null, tipo: 'azione' },          // BRK-B
}
const TIPI_SATELLITE: string[] = ['tematico', 'settoriale', 'azione']
const ALIQUOTA = 0.26
const BOLLO_TITOLI = 0.002
const CUSCINETTO_MESI_SPESE_ORDINARIE = 1.5
const LAVORO: Record<string, string> = {
  dipendente: 'dipendente', autonomo: 'autonomo / libero professionista', imprenditore: 'imprenditore',
  pensionato: 'pensionato', in_cerca: 'in cerca di occupazione', studente: 'studente',
}

interface RigaStrumento {
  ticker: string; nome: string; classe: string; tipo: string; copertura: string
  ter: number | null; qta: number; valore: number; carico: number
  pnl: number; pnlPct: number | null; tassaPer1000: number; aggiornato: string | null
  ids: string[] // id delle righe di portafoglio dello strumento (per agganciare la composizione ETF)
}

function copertura(nome: string, ticker: string, tipo: string, classe: string): string {
  if (tipo === 'obbligazionario' || tipo === 'monetario') return 'EUR (nessun rischio cambio)'
  if (classe === 'obbligazionario') return 'da verificare'
  if (/hdg|hedged/i.test(nome)) return 'coperto in EUR'
  if (tipo === 'azione' || !/\.[A-Z]{1,3}$/.test(ticker)) return 'USD (non coperto)'
  return 'non coperto (USD e altre valute)'
}

function costruisciRighe(ctx: ContestoPrompt): RigaStrumento[] {
  const gruppi = new Map<string, RigaStrumento>()
  for (const a of ctx.portafoglio) {
    const { quantita, prezzoCarico } = statoAttuale(a)
    if (quantita <= 0) continue
    const prezzo = ctx.prezziAttuali[a.ticker] ?? prezzoCarico
    const chiave = a.isin || a.ticker
    const meta = META_ETF[a.isin]
    const classe = a.classe_rischio ?? 'altro'
    const tipo = meta?.tipo ?? (classe === 'obbligazionario' ? 'obbligazionario' : classe === 'azionario' ? 'azionario (non classificato)' : 'altro')
    const nome = a.nome || a.ticker
    const r = gruppi.get(chiave) ?? {
      ticker: a.ticker, nome, classe, tipo, copertura: copertura(nome, a.ticker, tipo, classe),
      ter: meta?.ter ?? null, qta: 0, valore: 0, carico: 0, pnl: 0, pnlPct: null, tassaPer1000: 0, aggiornato: null, ids: [],
    }
    if (a.id) r.ids.push(a.id)
    r.qta += quantita
    r.valore += prezzo * quantita
    r.carico += prezzoCarico * quantita
    if (a.ultimo_aggiornamento_at && (!r.aggiornato || a.ultimo_aggiornamento_at > r.aggiornato)) r.aggiornato = a.ultimo_aggiornamento_at
    gruppi.set(chiave, r)
  }
  const righe = [...gruppi.values()]
  for (const r of righe) {
    r.pnl = r.valore - r.carico
    r.pnlPct = r.carico > 0 ? (r.pnl / r.carico) * 100 : null
    r.tassaPer1000 = r.valore > 0 ? ALIQUOTA * Math.max(0, r.pnl) / r.valore * 1000 : 0
  }
  return righe.sort((x, y) => y.valore - x.valore)
}

function calcolaEta(birth: string | null | undefined): number | null {
  if (!birth) return null
  const n = new Date(birth)
  if (isNaN(n.getTime())) return null
  const o = new Date()
  let eta = o.getFullYear() - n.getFullYear()
  if (o.getMonth() < n.getMonth() || (o.getMonth() === n.getMonth() && o.getDate() < n.getDate())) eta -= 1
  return eta
}

export function generaPromptAI(a: AnalisiFinanziaria, ctx: ContestoPrompt, opz: OpzioniPrompt = {}): string {
  const anon = !!opz.anonimizza
  const p = ctx.profilo
  const { situazione: s, risparmioInvestimento: ri, trend } = a

  const euro = (n: number) => {
    const v = anon ? Math.round(n / 100) * 100 : n
    return v.toLocaleString('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
  }
  const pct = (n: number | null | undefined, d = 1) => (n === null || n === undefined || !isFinite(n)) ? 'N/D' : `${n.toFixed(d)}%`
  const num = (n: number | null | undefined) => (n === null || n === undefined) ? 'N/D' : String(n)

  const righe = costruisciRighe(ctx)
  const tot = righe.reduce((x, r) => x + r.valore, 0)
  const valAz = righe.filter(r => r.classe === 'azionario').reduce((x, r) => x + r.valore, 0)
  const valObb = righe.filter(r => r.classe === 'obbligazionario').reduce((x, r) => x + r.valore, 0)
  const valAltro = tot - valAz - valObb
  const righeAz = righe.filter(r => r.classe === 'azionario')

  // --- Look-through (composizioni ETF inserite dall'utente) ---
  const posizioni: PosizioneEtf[] = []
  const compMappate: ComposizioneEtf[] = []
  for (const r of righeAz) {
    const idPos = r.ids[0] ?? r.ticker
    posizioni.push({ id: idPos, nome: r.nome, ticker: r.ticker, valore: r.valore })
    const c = ctx.composizioni.find(x => r.ids.includes(x.portafoglio_id))
    if (c) compMappate.push({ ...c, portafoglio_id: idPos })
  }
  const lt = calcolaLookthrough(posizioni, compMappate)
  const coperturaLt = valAz > 0 ? (lt.valoreConDati / valAz) * 100 : null
  const sociDett = lt.societa.slice(0, 8)
    .map(x => `${x.nome} ${euro(x.euro)} (${pct(x.euro / lt.valoreConDati * 100)}, in ${x.nEtf} ETF)`).join('; ')
  const settDett = lt.settori.slice(0, 5)
    .map(x => `${x.nome} ${pct(x.euro / lt.euroSettoriDettagliati * 100)}`).join(', ')
  const paesiDett = lt.paesi.slice(0, 5)
    .map(x => `${x.nome} ${pct(x.euro / lt.euroPaesiDettagliati * 100)}`).join(', ')
  const senzaDati = posizioni.filter(x => !lt.coperture.find(c => c.etfId === x.id)?.hasDati).map(x => x.ticker)
  const blocchiLt = lt.valoreConDati > 0
    ? `- Composizioni inserite per ${pct(coperturaLt)} dell'azionario${senzaDati.length ? ` (mancano: ${senzaDati.join(', ')})` : ''}. Le percentuali sono sul valore azionario con dati; le società sono solo le prime posizioni degli ETF, quindi sottostimate
- Prime società (somma di tutti gli ETF): ${sociDett || 'N/D'}
- Settori: ${settDett || 'N/D'}
- Paesi: ${paesiDett || 'N/D'}`
    : '- Look-through non disponibile: composizioni degli ETF non inserite. Stima la sovrapposizione in modo qualitativo e dichiaralo come assunzione'

  // --- Flussi (media mensile sui mesi con dati dell'anno corrente) ---
  const mesi = trend.meseRecente ? MESI.indexOf(trend.meseRecente as typeof MESI[number]) + 1 : 0
  const entrateMens = mesi > 0 ? s.entrateAnnue / mesi : null
  const usciteMens = mesi > 0 ? s.usciteAnnue / mesi : null
  const risparmioMens = mesi > 0 ? s.risparmioAnnuo / mesi : null

  // --- Allocazione al netto del fondo emergenze ---
  const efTarget = p?.fondo_emergenze_eur ?? ri.bufferConsigliato
  const efDichiarato = p?.fondo_emergenze_eur != null
  const cuscinetto = usciteMens !== null ? usciteMens * CUSCINETTO_MESI_SPESE_ORDINARIE : 0
  const liqEccedente = Math.max(0, s.liquiditaAttuale - cuscinetto)
  const efDaTitoli = Math.min(valObb, Math.max(0, efTarget - liqEccedente))
  const baseNetta = valAz + (valObb - efDaTitoli) + valAltro
  const azNetto = baseNetta > 0 ? (valAz / baseNetta) * 100 : null
  const obbNetto = baseNetta > 0 ? ((valObb - efDaTitoli) / baseNetta) * 100 : null
  const targetAz = p?.target_azioni_pct ?? p?.equity_pct ?? null
  const targetObb = p?.target_obbligazioni_pct ?? (targetAz !== null ? 100 - targetAz : null)
  const scostamento = (azNetto !== null && targetAz !== null) ? azNetto - targetAz : null
  const importoRiequilibrio = targetAz !== null ? (targetAz / 100) * baseNetta - valAz : null

  // --- Concentrazione, valuta, costi ---
  const valSatellite = righe.filter(r => TIPI_SATELLITE.includes(r.tipo)).reduce((x, r) => x + r.valore, 0)
  const valNonCoperto = righe.filter(r => r.classe === 'azionario' && /non coperto/i.test(r.copertura)).reduce((x, r) => x + r.valore, 0)
  const valCoperto = righe.filter(r => r.classe === 'azionario' && /^coperto/i.test(r.copertura)).reduce((x, r) => x + r.valore, 0)
  const conTer = righe.filter(r => r.ter !== null)
  const valConTer = conTer.reduce((x, r) => x + r.valore, 0)
  const terMedio = valConTer > 0 ? conTer.reduce((x, r) => x + r.valore * (r.ter as number), 0) / valConTer : null
  const costoTer = terMedio !== null ? (terMedio / 100) * valConTer : null
  const bollo = tot * BOLLO_TITOLI
  const pnlTot = righe.reduce((x, r) => x + r.pnl, 0)

  // --- Profilo ---
  const eta = calcolaEta(p?.birth_date)
  const etaTxt = eta === null ? 'N/D' : anon ? `${Math.floor(eta / 5) * 5}-${Math.floor(eta / 5) * 5 + 4} anni` : `${eta} anni`
  const lavoro = p?.employment_status ? (LAVORO[p.employment_status] ?? p.employment_status) : 'N/D'
  const obiettivi = (p?.financial_goals ?? []).join(', ') || 'N/D'
  const previdenza = p?.has_pension_fund
    ? `fondo pensione ${p.pension_fund_type ?? ''}${p.pension_fund_tfr ? ' con TFR' : ''}`.trim()
    : 'nessun fondo pensione dichiarato'
  const investibile = tot + s.liquiditaAttuale

  const dataOggi = new Date().toLocaleDateString('it-IT')
  const avvisoPrezzi = !ctx.prezziOk
    ? 'ATTENZIONE: quotazioni live non disponibili, valori al prezzo di carico.'
    : ctx.tickerSenzaPrezzo.length > 0
      ? `Prezzo di carico usato per: ${ctx.tickerSenzaPrezzo.join(', ')}.`
      : 'Prezzi di mercato aggiornati.'

  const tabella = [
    '| Strumento | Classe / tipo | Valuta | TER* | Valore | % tot. | % azion. | PMC | +/- | Tassa ogni 1.000 € venduti |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...righe.map(r => {
      const pmc = r.qta > 0 ? (r.carico / r.qta).toFixed(2) : 'N/D'
      return `| ${r.ticker} – ${r.nome.slice(0, 40)} | ${r.classe} / ${r.tipo} | ${r.copertura} | ${r.ter !== null ? `${r.ter.toFixed(2)}%` : 'N/D'} | ${euro(r.valore)} | ${pct(tot > 0 ? r.valore / tot * 100 : null)} | ${r.classe === 'azionario' && valAz > 0 ? pct(r.valore / valAz * 100) : '–'} | ${pmc} | ${euro(r.pnl)} (${pct(r.pnlPct)}) | ${euro(r.tassaPer1000)} |`
    }),
  ].join('\n')

  const note = [
    p?.piano_note && !anon ? `- Piano e regole: ${p.piano_note}` : null,
    p?.financial_goals_note && !anon ? `- Note sugli obiettivi: ${p.financial_goals_note}` : null,
  ].filter(Boolean).join('\n')

  return `Agisci come analista finanziario indipendente per un investitore italiano (broker in regime amministrato, tassa 26% sulle plusvalenze, bollo 0,2% sui titoli). Devi aiutarmi a decidere se ribilanciare il portafoglio e come. La decisione finale resta mia: so che non sei un consulente e voglio capire il ragionamento.

## ISTRUZIONI
- Usa SOLO i dati qui sotto. Non inventare prezzi, TER o composizioni: se manca un dato, dillo e indica come verificarlo.
- Mostra i calcoli con le formule. Ragiona su sovrapposizioni tra ETF (indici simili contano più volte la stessa esposizione).
- Sii schietto e concreto, niente consigli generici. Rispondi in italiano con questa struttura:
  1. Verdetto: ribilanciare ora / aspettare / nessun intervento, con il motivo in 2-3 righe
  2. Numeri chiave: scostamenti dal target, concentrazione, esposizione valutaria
  3. Opzioni concrete: (a) senza vendere (nuovi versamenti, PAC, flusso mensile), (b) con vendita parziale: importo, strumento, costo fiscale in € (formula: 26% × plusvalenza sulla quota venduta, al netto di eventuali minusvalenze nello zainetto), confronto tra le opzioni
  4. Rischi e punti deboli (concentrazione, valuta, costi, comportamento in un crollo)
  5. Assunzioni e dati mancanti da verificare

## 1. PROFILO
- Età: ${etaTxt} · Lavoro: ${lavoro}
- Nucleo: ${num(p?.nucleo_componenti)} componenti, figli: ${num(p?.figli)}, redditi in famiglia: ${num(p?.redditi_famiglia)}
- Obiettivi: ${obiettivi}
- Profilo di rischio: ${p?.risk_profile_label ?? 'N/D'} · Comportamento nei crolli: ${p?.behavior_label ?? 'N/D'} · Mix preferito: ${p?.equity_pct != null ? `${p.equity_pct}% azionario` : 'N/D'}
- Previdenza: ${previdenza}
- Mutuo: ${p?.mutuo_rata_eur != null ? `rata ${euro(p.mutuo_rata_eur)}/mese, ${num(p.mutuo_anni_residui)} anni residui` : 'N/D'}
- Obiettivo FIRE: ${p?.fire_target_eur != null ? `${euro(p.fire_target_eur)}${p.fire_anno_target ? ` entro il ${p.fire_anno_target}` : ''} · patrimonio investibile attuale (titoli + liquidità, esclusi fondi pensione) ${euro(investibile)} = ${pct(investibile / p.fire_target_eur * 100)} dell'obiettivo` : 'N/D'}

## 2. FLUSSI (media mensile ${a.anno}, ${mesi} mesi con dati)
- Entrate: ${entrateMens !== null ? euro(entrateMens) : 'N/D'} · Uscite: ${usciteMens !== null ? euro(usciteMens) : 'N/D'} · Risparmio: ${risparmioMens !== null ? euro(risparmioMens) : 'N/D'}
- Tasso di risparmio: ${pct(ri.tassoRisparmioPct)} · Quota del risparmio finora investita nell'anno: ${pct(ri.quotaRisparmioInvestitaPct)}
- Liquidità sui conti: ${euro(s.liquiditaAttuale)} (${a.runway.mesiCoperti !== null ? a.runway.mesiCoperti.toFixed(1) : 'N/D'} mesi di spese)

## 3. PORTAFOGLIO TITOLI (aggiornato al ${dataOggi}; totale ${euro(tot)})
${avvisoPrezzi}
${tabella}
*TER indicativi, da verificare sul KID. "Tassa ogni 1.000 €" = 26% × (plusvalenza ÷ valore) × 1.000.
- Plus/minus non realizzata totale: ${euro(pnlTot)}

## 4. METRICHE GIÀ CALCOLATE
- Allocazione sui soli titoli: azionario ${euro(valAz)}, obbligazionario/monetario ${euro(valObb)}${valAltro > 0 ? `, altro ${euro(valAltro)}` : ''}
- Fondo emergenze ${efDichiarato ? 'dichiarato' : 'ipotizzato (6 mesi di spese)'}: ${euro(efTarget)}. Ipotesi di calcolo: copribile dalla liquidità oltre un cuscinetto per spese ordinarie di ${CUSCINETTO_MESI_SPESE_ORDINARIE} mesi (${euro(cuscinetto)}) e per il resto da titoli monetari/obbligazionari (${euro(efDaTitoli)})
- Allocazione AL NETTO del fondo emergenze (base ${euro(baseNetta)}): azionario ${pct(azNetto)}, obbligazionario ${pct(obbNetto)} · Target: ${targetAz !== null ? `${targetAz}% azionario / ${targetObb}% obbligazionario` : 'N/D'}
- Scostamento dal target azionario: ${scostamento !== null ? `${scostamento > 0 ? '+' : ''}${scostamento.toFixed(1)} punti` : 'N/D'}${importoRiequilibrio !== null ? ` · per tornare al target servirebbe ${importoRiequilibrio >= 0 ? `acquistare ${euro(importoRiequilibrio)} di azionario` : `ridurre l'azionario di ${euro(-importoRiequilibrio)}`}` : ''}
- Concentrazione nell'azionario (${righeAz.length} strumenti): prime 3 posizioni ${righeAz.slice(0, 3).map(r => `${r.ticker} ${pct(valAz > 0 ? r.valore / valAz * 100 : null)}`).join(', ') || 'N/D'}
- Satelliti (tematici, settoriali, azioni singole) = ${pct(valAz > 0 ? valSatellite / valAz * 100 : null)} dell'azionario${p?.max_satellite_pct != null ? ` (limite che mi sono dato: ${p.max_satellite_pct}%)` : ''}
## 4bis. ESPOSIZIONE EFFETTIVA (look-through)
${blocchiLt}

## 4ter. ALTRE METRICHE
- Rischio cambio sull'azionario: ${pct(valAz > 0 ? valNonCoperto / valAz * 100 : null)} non coperto, ${pct(valAz > 0 ? valCoperto / valAz * 100 : null)} coperto in EUR
- Costi annui: TER medio ponderato ${terMedio !== null ? `${terMedio.toFixed(2)}% (≈ ${euro(costoTer ?? 0)}/anno)` : 'N/D'} + bollo stimato ${euro(bollo)}/anno
- Zainetto fiscale (minusvalenze compensabili): ${p?.zainetto_minus_eur != null ? `${euro(p.zainetto_minus_eur)}${p.zainetto_scadenza ? `, scadenza ${p.zainetto_scadenza}` : ''}` : 'N/D'}
- Risparmio mensile disponibile per nuovi investimenti: ${risparmioMens !== null ? euro(risparmioMens) : 'N/D'}

## 5. LE MIE REGOLE E IL MIO PIANO
${note || '- Nessuna regola dichiarata.'}

## 6. LA MIA DOMANDA
${(opz.domanda ?? '').trim() || 'Valuta se ho bisogno di ribilanciare il portafoglio e come, tenendo conto di fiscalità, valuta, concentrazione e costi.'}`
}
