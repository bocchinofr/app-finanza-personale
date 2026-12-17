// lib/valutazione.ts
// Motore di "Analisi azioni": dati di bilancio per periodo -> multipli, qualità, valore intrinseco,
// margine di sicurezza, segnale e semaforo di salute. Puro (nessun import di rete o React).
//
// Convenzioni: importi e azioni in MILIONI (valuta di bilancio / milioni di azioni), dati per azione in valuta
// di bilancio, percentuali come numeri (9 = 9%). Un dato mancante è sempre null: non viene mai stimato.

export type Settore = 'industriale' | 'banca' | 'assicurazione' | 'holding' | 'reit'
export type ScenId = 'prud' | 'cent' | 'ott'
export const SCENARI: { id: ScenId; label: string }[] = [
  { id: 'prud', label: 'Prudenziale' },
  { id: 'cent', label: 'Centrale' },
  { id: 'ott', label: 'Ottimistico' },
]

export const SETTORI: { value: Settore; label: string; nota: string; scegli: string; esempi: string }[] = [
  { value: 'industriale', label: 'Industriale / Tech', nota: 'Valore stimato con DCF (flussi di cassa futuri) e multipli di utile, cassa e margine.',
    scegli: 'Aziende che vendono prodotti o servizi e producono cassa: tecnologia, industria, beni di consumo, farmaceutica, energia, utility.', esempi: 'Apple, Microsoft, Nestlé, Enel' },
  { value: 'banca', label: 'Banca', nota: 'Valore stimato sul patrimonio tangibile e sulla redditività (ROTE). Debito e cassa non contano come per le altre aziende.',
    scegli: 'Il mestiere è prestare e raccogliere denaro: contano utili, patrimonio e qualità dei crediti.', esempi: 'Intesa Sanpaolo, UniCredit, JPMorgan' },
  { value: 'assicurazione', label: 'Assicurazione', nota: 'Valore stimato sul patrimonio, sull\'utile e sui dividendi. Niente EV/EBITDA né FCF.',
    scegli: 'Incassa premi, li investe e paga i sinistri: contano patrimonio, utile tecnico e solidità (Solvency).', esempi: 'Generali, Allianz, Unipol' },
  { value: 'holding', label: 'Holding / Conglomerato', nota: 'Valore stimato sul valore delle cose possedute (NAV) con uno sconto, più il rapporto prezzo/patrimonio (P/B).',
    scegli: 'Possiede quote di altre società o un mix di attività diverse e vale soprattutto per ciò che possiede.', esempi: 'Berkshire Hathaway (BRK-B), Exor, Investor AB' },
  { value: 'reit', label: 'REIT / Immobiliare', nota: 'Valore stimato su AFFO (cassa degli affitti), NAV e dividendi. L\'utile contabile non è la misura giusta.',
    scegli: 'Possiede immobili e distribuisce gli affitti: Realty Income, Prologis, immobiliari quotate.', esempi: 'Realty Income, Prologis, Igd' },
]

export type Campo =
  | 'ricavi' | 'ebit' | 'ammortamenti' | 'interessi' | 'utile_netto' | 'eps' | 'cfo' | 'capex'
  | 'cassa' | 'debito' | 'patrimonio' | 'attivo' | 'azioni' | 'dps'
  | 'tbv' | 'nav' | 'affo' | 'cet1' | 'npl' | 'cost_income' | 'combined_ratio' | 'solvency'

export type TipoCampo = 'importo' | 'azioni' | 'perAzione' | 'pct' | 'ratio'
export interface CampoDef { key: Campo; label: string; tipo: TipoCampo; gruppo: string; settori?: Settore[]; hint?: string }

export const CAMPI: CampoDef[] = [
  { key: 'ricavi', label: 'Ricavi', tipo: 'importo', gruppo: 'Conto economico', hint: 'Banche/assicurazioni: ricavi totali o margine di intermediazione/premi' },
  { key: 'ebit', label: 'Utile operativo (EBIT)', tipo: 'importo', gruppo: 'Conto economico' },
  { key: 'ammortamenti', label: 'Ammortamenti e svalutazioni', tipo: 'importo', gruppo: 'Conto economico' },
  { key: 'interessi', label: 'Oneri finanziari', tipo: 'importo', gruppo: 'Conto economico' },
  { key: 'utile_netto', label: 'Utile netto (di gruppo)', tipo: 'importo', gruppo: 'Conto economico' },
  { key: 'cfo', label: 'Cassa da attività operativa', tipo: 'importo', gruppo: 'Flussi di cassa' },
  { key: 'capex', label: 'Investimenti (capex)', tipo: 'importo', gruppo: 'Flussi di cassa', hint: 'Inserire come numero positivo' },
  { key: 'cassa', label: 'Cassa e equivalenti', tipo: 'importo', gruppo: 'Stato patrimoniale' },
  { key: 'debito', label: 'Debito finanziario lordo', tipo: 'importo', gruppo: 'Stato patrimoniale', hint: 'Breve + lungo termine; leasing operativi esclusi' },
  { key: 'patrimonio', label: 'Patrimonio netto (di gruppo)', tipo: 'importo', gruppo: 'Stato patrimoniale' },
  { key: 'attivo', label: 'Totale attivo', tipo: 'importo', gruppo: 'Stato patrimoniale' },
  { key: 'azioni', label: 'Azioni (milioni)', tipo: 'azioni', gruppo: 'Per azione' },
  { key: 'eps', label: 'EPS diluito', tipo: 'perAzione', gruppo: 'Per azione' },
  { key: 'dps', label: 'Dividendo per azione', tipo: 'perAzione', gruppo: 'Per azione' },
  { key: 'tbv', label: 'Patrimonio tangibile (TBV)', tipo: 'importo', gruppo: 'Specifici di settore', settori: ['banca', 'assicurazione'], hint: 'Patrimonio netto meno avviamento e immateriali' },
  { key: 'cet1', label: 'CET1 ratio (%)', tipo: 'pct', gruppo: 'Specifici di settore', settori: ['banca'] },
  { key: 'npl', label: 'Crediti deteriorati / crediti (%)', tipo: 'pct', gruppo: 'Specifici di settore', settori: ['banca'] },
  { key: 'cost_income', label: 'Cost/income (%)', tipo: 'pct', gruppo: 'Specifici di settore', settori: ['banca'] },
  { key: 'combined_ratio', label: 'Combined ratio (%)', tipo: 'pct', gruppo: 'Specifici di settore', settori: ['assicurazione'] },
  { key: 'solvency', label: 'Solvency II ratio (%)', tipo: 'pct', gruppo: 'Specifici di settore', settori: ['assicurazione'] },
  { key: 'nav', label: 'NAV (valore netto delle attività)', tipo: 'importo', gruppo: 'Specifici di settore', settori: ['holding', 'reit'], hint: 'Da relazione della società o stima propria' },
  { key: 'affo', label: 'AFFO / FFO rettificato', tipo: 'importo', gruppo: 'Specifici di settore', settori: ['reit'], hint: 'Non è un dato contabile: va preso dalla relazione della società' },
]

// Campi indispensabili per settore: servono a segnalare cosa manca (non a inventarlo)
export const CAMPI_CHIAVE: Record<Settore, Campo[]> = {
  industriale: ['ricavi', 'ebit', 'ammortamenti', 'utile_netto', 'cfo', 'capex', 'cassa', 'debito', 'patrimonio', 'azioni'],
  banca: ['utile_netto', 'patrimonio', 'tbv', 'azioni'],
  assicurazione: ['utile_netto', 'patrimonio', 'azioni'],
  holding: ['patrimonio', 'nav', 'azioni'],
  reit: ['affo', 'nav', 'debito', 'cassa', 'azioni'],
}

export interface Periodo {
  id: string                 // 'FY2025' | 'TTM'
  etichetta: string
  tipo: 'FY' | 'TTM'
  fine: string               // data di chiusura del periodo (YYYY-MM-DD)
  valuta: string             // valuta di bilancio
  fonte: string              // es. 'SEC EDGAR — 10-K' oppure 'Inserimento manuale'
  aggiornato: string         // data in cui il dato è stato importato/inserito (YYYY-MM-DD)
  valori: Partial<Record<Campo, number | null>>
  manuali: Partial<Record<Campo, boolean>>
  origine?: Partial<Record<Campo, string>>   // dettaglio fonte per singolo campo (es. voce XBRL e modulo)
}

export interface Scen {
  g1: number; wacc: number; gT: number; ke: number
  peT: number; evEbitdaT: number; pFcfT: number; pTbvT: number; pbT: number; pAffoT: number; scontoNav: number
}
// Ritocchi rapidi: spostano insieme i tre scenari senza toccare i parametri tecnici
export interface Ritocchi { crescita: number; rendimento: number; multipli: number; sconto: number }
export const RITOCCHI_ZERO: Ritocchi = { crescita: 0, rendimento: 0, multipli: 0, sconto: 0 }
export interface Ipotesi {
  ritocchi?: Ritocchi
  anni: number; aliquota: number; cambio: number
  fcfBase: number | null; epsForward: number | null; roteSost: number | null
  pesoDcf: number
  scen: Record<ScenId, Scen>
}
export interface Soglie {
  sotto: number   // margine di sicurezza (%) a partire dal quale è "sottovalutata"
  sopra: number   // margine di sicurezza (%) sotto il quale è "sopravvalutata"
  qualita: Record<string, [number, number]>  // [verde, ambra] per indicatore
}

export function defaultIpotesi(s: Settore): Ipotesi {
  const base = (o: Partial<Scen>[]): Record<ScenId, Scen> => {
    const mk = (x: Partial<Scen>): Scen => ({ g1: 4, wacc: 9, gT: 2, ke: 10, peT: 15, evEbitdaT: 10, pFcfT: 15, pTbvT: 1.2, pbT: 1.2, pAffoT: 15, scontoNav: 20, ...x })
    return { prud: mk(o[0]), cent: mk(o[1]), ott: mk(o[2]) }
  }
  const scen: Record<Settore, Record<ScenId, Scen>> = {
    industriale: base([
      { g1: 3, wacc: 10, gT: 1.5, peT: 12, evEbitdaT: 8, pFcfT: 12 },
      { g1: 6, wacc: 9, gT: 2, peT: 16, evEbitdaT: 11, pFcfT: 16 },
      { g1: 9, wacc: 8, gT: 2.5, peT: 20, evEbitdaT: 14, pFcfT: 20 },
    ]),
    banca: base([
      { ke: 12, gT: 1, peT: 7, pTbvT: 0.8 }, { ke: 10.5, gT: 2, peT: 9, pTbvT: 1.0 }, { ke: 9, gT: 2.5, peT: 11, pTbvT: 1.3 },
    ]),
    assicurazione: base([
      { ke: 11, gT: 1.5, peT: 9, pbT: 1.0 }, { ke: 9.5, gT: 2, peT: 11, pbT: 1.5 }, { ke: 8.5, gT: 2.5, peT: 13, pbT: 2.0 },
    ]),
    holding: base([
      { scontoNav: 35, pbT: 0.7 }, { scontoNav: 25, pbT: 0.9 }, { scontoNav: 15, pbT: 1.1 },
    ]),
    reit: base([
      { ke: 9, gT: 1, pAffoT: 12, scontoNav: 20 }, { ke: 8, gT: 2, pAffoT: 15, scontoNav: 10 }, { ke: 7, gT: 2.5, pAffoT: 18, scontoNav: 0 },
    ]),
  }
  return { anni: 10, aliquota: 24, cambio: 1, fcfBase: null, epsForward: null, roteSost: null, pesoDcf: 50, scen: scen[s] }
}

export const defaultSoglie = (): Soglie => ({ sotto: 20, sopra: -10, qualita: {} })

// ───────────── utilità ─────────────

const num = (x: number | null | undefined): number | null => (x == null || !Number.isFinite(x) ? null : x)
export const val = (p: Periodo | null, c: Campo): number | null => (p ? num(p.valori[c]) : null)
const div = (a: number | null, b: number | null): number | null => (a == null || b == null || b === 0 ? null : a / b)

// Periodo di riferimento: il TTM se è completo almeno quanto l'ultimo bilancio annuale sui dati chiave, altrimenti l'ultimo anno
export function periodoRif(periodi: Periodo[], settore: Settore = 'industriale'): Periodo | null {
  const fy = periodi.filter(p => p.tipo === 'FY').sort((a, b) => a.fine.localeCompare(b.fine))
  const ultimoFY = fy[fy.length - 1] ?? null
  const ttm = periodi.find(p => p.tipo === 'TTM') ?? null
  if (!ttm) return ultimoFY
  if (!ultimoFY) return ttm
  const copertura = (p: Periodo) => CAMPI_CHIAVE[settore].filter(c => num(p.valori[c]) != null).length
  return copertura(ttm) >= copertura(ultimoFY) ? ttm : ultimoFY
}
export const periodiFY = (periodi: Periodo[]) => periodi.filter(p => p.tipo === 'FY').sort((a, b) => a.fine.localeCompare(b.fine))

export const ebitdaDi = (p: Periodo | null) => {
  const e = val(p, 'ebit'), a = val(p, 'ammortamenti')
  return e == null || a == null ? null : e + Math.abs(a)
}
export const fcfDi = (p: Periodo | null) => {
  const c = val(p, 'cfo'), x = val(p, 'capex')
  return c == null || x == null ? null : c - Math.abs(x)
}
export const epsDi = (p: Periodo | null) => val(p, 'eps') ?? div(val(p, 'utile_netto'), val(p, 'azioni'))
export const debitoNettoDi = (p: Periodo | null) => {
  const d = val(p, 'debito'), c = val(p, 'cassa')
  return d == null || c == null ? null : d - c
}

// ───────────── multipli di valutazione ─────────────

export type Fmt = 'x' | 'pct' | 'mln' | 'px'
export interface Misura {
  key: string; label: string; valore: number | null; fmt: Fmt
  formula: string
  motivo?: string        // perché è N/D o non applicabile
  nonApplicabile?: boolean
}

export interface InputMercato { prezzo: number | null; valutaPrezzo: string }

export function calcolaValutazione(settore: Settore, p: Periodo | null, ip: Ipotesi, m: InputMercato): Misura[] {
  const fx = ip.cambio || 1
  const px = m.prezzo
  const az = val(p, 'azioni')
  const cap = px != null && az != null ? px * az : null
  const pat = val(p, 'patrimonio')
  const patFx = pat == null ? null : pat * fx
  const dn = debitoNettoDi(p)
  const ev = cap != null && dn != null ? cap + dn * fx : null
  const ebitda = ebitdaDi(p)
  const fcf = fcfDi(p)
  const eps = epsDi(p)
  const epsFx = eps == null ? null : eps * fx
  const dps = val(p, 'dps')
  const tbv = val(p, 'tbv'), nav = val(p, 'nav'), affo = val(p, 'affo')

  // valore null => N/D con il motivo indicato; nonApp => la misura non ha senso per il settore
  const mk = (key: string, label: string, valore: number | null, fmt: Fmt, formula: string, motivo: string, nonApplicabile = false): Misura =>
    ({ key, label, valore, fmt, formula, ...(valore == null ? { motivo, nonApplicabile } : {}) })

  const out: Misura[] = [
    mk('prezzo', 'Prezzo', px, 'px', 'Ultima quotazione (Yahoo) o prezzo inserito a mano', 'Prezzo non disponibile: inseriscilo a mano'),
    mk('mktcap', 'Market cap', cap, 'mln', 'Prezzo × azioni', 'Servono prezzo e numero di azioni'),
    mk('pe', 'P/E', px != null && epsFx != null && epsFx > 0 ? px / epsFx : null, 'x', 'Prezzo ÷ EPS diluito',
      epsFx != null && epsFx <= 0 ? 'Utile negativo: P/E non significativo' : 'Servono prezzo ed EPS (o utile e azioni)'),
    mk('fpe', 'Forward P/E', ip.epsForward != null && px != null && ip.epsForward > 0 ? px / (ip.epsForward * fx) : null, 'x',
      'Prezzo ÷ EPS atteso (inserito da te in Ipotesi)', 'Stima EPS futuro non inserita: non viene mai dedotta'),
    mk('pb', 'P/B', cap != null && patFx != null && patFx > 0 ? cap / patFx : null, 'x', 'Market cap ÷ patrimonio netto', 'Servono market cap e patrimonio netto positivo'),
  ]
  const ndEv = 'Servono market cap, debito, cassa, EBIT e ammortamenti'
  if (settore === 'industriale' || settore === 'reit') {
    out.push(mk('evebitda', 'EV/EBITDA', ev != null && ebitda != null && ebitda > 0 ? ev / (ebitda * fx) : null, 'x', '(Market cap + debito netto) ÷ (EBIT + ammortamenti)', ndEv))
  } else {
    out.push(mk('evebitda', 'EV/EBITDA', null, 'x', '—', 'Non applicabile: per questo settore debito e cassa fanno parte dell\'attività', true))
  }
  if (settore === 'industriale') {
    out.push(mk('pfcf', 'P/FCF', cap != null && fcf != null && fcf > 0 ? cap / (fcf * fx) : null, 'x', 'Market cap ÷ (cassa operativa − capex)',
      fcf != null && fcf <= 0 ? 'FCF negativo: P/FCF non significativo' : 'Servono cassa operativa e capex'))
  } else {
    out.push(mk('pfcf', 'P/FCF', null, 'x', '—', 'Non applicabile a questo settore', true))
  }
  out.push(mk('dy', 'Dividend yield', px != null && dps != null ? ((dps * fx) / px) * 100 : null, 'pct', 'Dividendo per azione ÷ prezzo',
    'Dividendo per azione non disponibile (se non paga dividendi, inserisci 0)'))

  if (settore === 'banca' || settore === 'assicurazione') {
    out.push(mk('ptbv', 'P/TBV', cap != null && tbv != null && tbv > 0 ? cap / (tbv * fx) : null, 'x', 'Market cap ÷ patrimonio tangibile', 'Patrimonio tangibile non disponibile: inseriscilo a mano'))
  }
  if (settore === 'holding' || settore === 'reit') {
    out.push(mk('pnav', 'Prezzo / NAV', cap != null && nav != null && nav > 0 ? cap / (nav * fx) : null, 'x', 'Market cap ÷ NAV (sotto 1 = sconto sul NAV)', 'NAV non disponibile: inseriscilo a mano'))
  }
  if (settore === 'reit') {
    out.push(mk('paffo', 'P/AFFO', cap != null && affo != null && affo > 0 ? cap / (affo * fx) : null, 'x', 'Market cap ÷ AFFO', 'AFFO non disponibile: va preso dalla relazione della società'))
  }
  return out
}

// ───────────── qualità aziendale ─────────────

export interface Indicatore {
  key: string; label: string; valore: number | null; fmt: Fmt; formula: string; motivo?: string
  verde?: number; ambra?: number; dir?: '>=' | '<='   // soglie del semaforo (se previste)
  stato: 'ok' | 'warn' | 'ko' | 'nd' | 'info'
}

const cagr = (a: number | null, b: number | null, anni: number): number | null =>
  a == null || b == null || a <= 0 || b <= 0 || anni <= 0 ? null : (Math.pow(b / a, 1 / anni) - 1) * 100

const anniTra = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / (365.25 * 86400000)

// soglie di default (verde, ambra) e verso
const SOGLIE_DEF: Record<string, { verde: number; ambra: number; dir: '>=' | '<=' }> = {
  roe: { verde: 15, ambra: 8, dir: '>=' }, roic: { verde: 12, ambra: 7, dir: '>=' },
  rote: { verde: 12, ambra: 7, dir: '>=' },
  mop: { verde: 15, ambra: 8, dir: '>=' }, mfcf: { verde: 10, ambra: 4, dir: '>=' },
  crRicavi: { verde: 6, ambra: 2, dir: '>=' }, crEps: { verde: 8, ambra: 2, dir: '>=' },
  dnEbitda: { verde: 2, ambra: 3.5, dir: '<=' }, copInt: { verde: 8, ambra: 3, dir: '>=' },
  cet1: { verde: 13, ambra: 10, dir: '>=' }, npl: { verde: 3, ambra: 6, dir: '<=' }, costInc: { verde: 55, ambra: 65, dir: '<=' },
  combined: { verde: 95, ambra: 100, dir: '<=' }, solv: { verde: 180, ambra: 150, dir: '>=' },
  dPat: { verde: 0.5, ambra: 1, dir: '<=' }, payoutAffo: { verde: 90, ambra: 100, dir: '<=' },
  fcf: { verde: 0, ambra: -1e12, dir: '>=' },
}

export function sogliaQualita(key: string, soglie: Soglie): { verde: number; ambra: number; dir: '>=' | '<=' } | null {
  const d = SOGLIE_DEF[key]
  if (!d) return null
  const o = soglie.qualita[key]
  return o ? { ...d, verde: o[0], ambra: o[1] } : d
}

function stato(v: number | null, key: string, soglie: Soglie): Indicatore['stato'] {
  if (v == null) return 'nd'
  const s = sogliaQualita(key, soglie)
  if (!s) return 'info'
  const ge = s.dir === '>='
  if (ge ? v >= s.verde : v <= s.verde) return 'ok'
  if (ge ? v >= s.ambra : v <= s.ambra) return 'warn'
  return 'ko'
}

export interface Qualita { redditivita: Indicatore[]; crescita: Indicatore[]; solidita: Indicatore[]; cassa: Indicatore[]; mancanti: Campo[] }

export function calcolaQualita(settore: Settore, periodi: Periodo[], ip: Ipotesi, soglie: Soglie): Qualita {
  const p = periodoRif(periodi, settore)
  const fy = periodiFY(periodi)
  const ricavi = val(p, 'ricavi'), ebit = val(p, 'ebit'), utile = val(p, 'utile_netto')
  const pat = val(p, 'patrimonio'), deb = val(p, 'debito'), cas = val(p, 'cassa'), tbv = val(p, 'tbv')
  const fcf = fcfDi(p)
  const ebitda = ebitdaDi(p)
  const nopat = ebit == null ? null : ebit * (1 - ip.aliquota / 100)
  const capInv = pat != null && deb != null && cas != null ? pat + deb - cas : null
  const mk = (key: string, label: string, valore: number | null, fmt: Fmt, formula: string, motivo: string): Indicatore => ({
    key, label, valore, fmt, formula, ...(valore == null ? { motivo } : {}),
    ...(sogliaQualita(key, soglie) ? { verde: sogliaQualita(key, soglie)!.verde, ambra: sogliaQualita(key, soglie)!.ambra, dir: sogliaQualita(key, soglie)!.dir } : {}),
    stato: stato(valore, key, soglie),
  })
  const pct = (a: number | null, b: number | null) => { const d = div(a, b); return d == null ? null : d * 100 }

  const roe = pct(utile, pat)
  const rote = settore === 'banca' || settore === 'assicurazione' ? pct(utile, tbv) : null
  const red: Indicatore[] = [mk('roe', 'ROE', roe, 'pct', 'Utile netto ÷ patrimonio netto (a fine periodo)', 'Servono utile netto e patrimonio')]
  if (settore === 'banca') red.push(mk('rote', 'ROTE', rote, 'pct', 'Utile netto ÷ patrimonio tangibile', 'Serve il patrimonio tangibile'))
  if (settore === 'industriale' || settore === 'reit') {
    red.push(mk('roic', 'ROIC', pct(nopat, capInv), 'pct', `EBIT × (1 − aliquota ${ip.aliquota}%) ÷ (patrimonio + debito − cassa)`, 'Servono EBIT, patrimonio, debito e cassa'))
    red.push(mk('mop', 'Margine operativo', pct(ebit, ricavi), 'pct', 'EBIT ÷ ricavi', 'Servono EBIT e ricavi'))
    red.push({ key: 'mebitda', label: 'Margine EBITDA', valore: pct(ebitda, ricavi), fmt: 'pct', formula: '(EBIT + ammortamenti) ÷ ricavi', stato: 'info', ...(pct(ebitda, ricavi) == null ? { motivo: 'Servono EBIT, ammortamenti e ricavi' } : {}) })
  }
  red.push({ key: 'mnet', label: 'Margine netto', valore: pct(utile, ricavi), fmt: 'pct', formula: 'Utile netto ÷ ricavi', stato: 'info', ...(pct(utile, ricavi) == null ? { motivo: 'Servono utile e ricavi' } : {}) })

  // crescita: CAGR sui bilanci annuali disponibili (primo → ultimo)
  const cre: Indicatore[] = []
  if (fy.length >= 2) {
    const a = fy[0], b = fy[fy.length - 1]
    const n = anniTra(a.fine, b.fine)
    const lab = `${a.etichetta}→${b.etichetta}`
    cre.push(mk('crRicavi', `Ricavi, CAGR ${lab}`, cagr(val(a, 'ricavi'), val(b, 'ricavi'), n), 'pct', 'Tasso annuo composto tra primo e ultimo anno', 'Servono ricavi positivi in almeno due anni'))
    cre.push(mk('crEps', `EPS, CAGR ${lab}`, cagr(epsDi(a), epsDi(b), n), 'pct', 'Tasso annuo composto dell\'EPS', 'Servono EPS positivi in almeno due anni'))
  } else {
    cre.push(mk('crRicavi', 'Ricavi, CAGR', null, 'pct', 'Tasso annuo composto', 'Servono almeno due bilanci annuali'))
    cre.push(mk('crEps', 'EPS, CAGR', null, 'pct', 'Tasso annuo composto', 'Servono almeno due bilanci annuali'))
  }

  const sol: Indicatore[] = []
  if (settore === 'industriale' || settore === 'reit') {
    const dn = debitoNettoDi(p)
    sol.push(mk('dnEbitda', 'Debito netto / EBITDA', dn != null && ebitda != null && ebitda > 0 ? dn / ebitda : null, 'x', '(Debito − cassa) ÷ EBITDA', 'Servono debito, cassa ed EBITDA positivo'))
    const int = val(p, 'interessi')
    sol.push(mk('copInt', 'Copertura interessi', ebit != null && int != null && int !== 0 ? ebit / Math.abs(int) : null, 'x', 'EBIT ÷ oneri finanziari', 'Servono EBIT e oneri finanziari'))
  }
  if (settore === 'industriale' || settore === 'holding') sol.push(mk('dPat', 'Debito / patrimonio', div(deb, pat), 'x', 'Debito finanziario ÷ patrimonio netto', 'Servono debito e patrimonio'))
  if (settore === 'reit') {
    const dps = val(p, 'dps'), az = val(p, 'azioni'), affo = val(p, 'affo')
    sol.push(mk('payoutAffo', 'Payout su AFFO', dps != null && az != null && affo != null && affo > 0 ? (dps * az) / affo * 100 : null, 'pct', 'Dividendi totali ÷ AFFO', 'Servono dividendo, azioni e AFFO'))
  }
  sol.push({ key: 'eqAttivo', label: 'Patrimonio / attivo', valore: pct(pat, val(p, 'attivo')), fmt: 'pct', formula: 'Patrimonio netto ÷ totale attivo', stato: 'info', ...(pct(pat, val(p, 'attivo')) == null ? { motivo: 'Servono patrimonio e totale attivo' } : {}) })
  const spec: [string, Campo, string][] = settore === 'banca'
    ? [['cet1', 'cet1', 'CET1 ratio'], ['npl', 'npl', 'Crediti deteriorati'], ['costInc', 'cost_income', 'Cost/income']]
    : settore === 'assicurazione' ? [['combined', 'combined_ratio', 'Combined ratio'], ['solv', 'solvency', 'Solvency II']] : []
  spec.forEach(([k, c, l]) => sol.push(mk(k, l, val(p, c), 'pct', 'Dato inserito dalla relazione della società', 'Dato non disponibile: inseriscilo a mano')))

  const cassa: Indicatore[] = []
  if (settore === 'industriale' || settore === 'reit') {
    cassa.push(mk('fcf', 'Free cash flow', fcf, 'mln', 'Cassa operativa − capex', 'Servono cassa operativa e capex'))
    cassa.push(mk('mfcf', 'Margine FCF', pct(fcf, ricavi), 'pct', 'FCF ÷ ricavi', 'Servono FCF e ricavi'))
    cassa.push({ key: 'conv', label: 'Conversione utile in cassa', valore: pct(fcf, utile), fmt: 'pct', formula: 'FCF ÷ utile netto', stato: 'info', ...(pct(fcf, utile) == null ? { motivo: 'Servono FCF e utile' } : {}) })
  }

  const mancanti = CAMPI_CHIAVE[settore].filter(c => val(p, c) == null)
  return { redditivita: red, crescita: cre, solidita: sol, cassa, mancanti }
}

// ───────────── valore intrinseco ─────────────

export interface Metodo { id: string; label: string; formula: string; valori: Record<ScenId, number | null>; motivo?: string; gruppo: 'dcf' | 'multipli' | 'altro' }
export interface Intrinseco { metodi: Metodo[]; vi: Record<ScenId, number | null>; usati: Record<ScenId, string[]>; note: string[] }

export function dcfPerAzione(fcf0: number, g1: number, wacc: number, gT: number, anni: number, debitoNetto: number, azioni: number): number | null {
  const w = wacc / 100, gt = gT / 100
  if (!(fcf0 > 0) || !(azioni > 0) || w <= gt || anni < 1) return null
  let f = fcf0, pv = 0
  for (let t = 1; t <= anni; t++) {
    const g = (g1 + (gT - g1) * (anni > 1 ? (t - 1) / (anni - 1) : 1)) / 100
    f *= 1 + g
    pv += f / Math.pow(1 + w, t)
  }
  pv += (f * (1 + gt)) / (w - gt) / Math.pow(1 + w, anni)
  return (pv - debitoNetto) / azioni
}

const giust = (ritorno: number, g: number, ke: number): number | null => (ke <= g ? null : (ritorno - g) / (ke - g))

// Applica i ritocchi (crescita e rendimento in punti, multipli in %, sconto in punti) a tutti gli scenari
export function conRitocchi(s: Settore, ip: Ipotesi, extra?: Partial<Ritocchi>): Ipotesi {
  const r: Ritocchi = { ...RITOCCHI_ZERO, ...(ip.ritocchi ?? {}) }
  ;(Object.keys(extra ?? {}) as (keyof Ritocchi)[]).forEach(k => { r[k] += extra![k] ?? 0 })
  const scen = {} as Record<ScenId, Scen>
  ;(['prud', 'cent', 'ott'] as ScenId[]).forEach(id => {
    const o = { ...ip.scen[id] }
    if (s === 'industriale') { o.g1 += r.crescita; o.wacc = Math.max(1, o.wacc + r.rendimento) }
    else if (s !== 'holding') { o.ke = Math.max(1, o.ke + r.rendimento); o.gT = Math.min(o.gT + r.crescita, o.ke - 0.5) }
    if (s === 'holding' || s === 'reit') o.scontoNav = Math.min(90, Math.max(-50, o.scontoNav + r.sconto))
    const f = Math.max(0.05, 1 + r.multipli / 100)
    o.peT *= f; o.evEbitdaT *= f; o.pFcfT *= f; o.pTbvT *= f; o.pbT *= f; o.pAffoT *= f
    scen[id] = o
  })
  return { ...ip, scen, ritocchi: undefined }
}

export function calcolaIntrinseco(settore: Settore, p: Periodo | null, ipIn: Ipotesi): Intrinseco {
  const ip = conRitocchi(settore, ipIn)
  const fx = ip.cambio || 1
  const az = val(p, 'azioni')
  const eps = epsDi(p), dps = val(p, 'dps')
  const utile = val(p, 'utile_netto'), pat = val(p, 'patrimonio'), tbv = val(p, 'tbv'), nav = val(p, 'nav'), affo = val(p, 'affo')
  const dn = debitoNettoDi(p), fcfReale = fcfDi(p), fcf = ip.fcfBase ?? fcfReale, ebitda = ebitdaDi(p)
  const metodi: Metodo[] = []
  const note: string[] = []

  const per = (f: (s: Scen) => number | null): Record<ScenId, number | null> => {
    const r = {} as Record<ScenId, number | null>
    SCENARI.forEach(({ id }) => { const v = f(ip.scen[id]); r[id] = v == null || !Number.isFinite(v) ? null : v * fx })
    return r
  }
  const add = (m: Omit<Metodo, 'valori' | 'motivo'>, f: (s: Scen) => number | null, motivo: string) => {
    const valori = per(f)
    const nd = SCENARI.every(s => valori[s.id] == null)
    metodi.push({ ...m, valori, ...(nd ? { motivo } : {}) })
  }
  const peMetodo = () => add({ id: 'pe', label: 'Multiplo P/E target', formula: 'EPS × P/E target', gruppo: 'multipli' },
    s => (eps != null && eps > 0 ? eps * s.peT : null), 'EPS mancante o negativo')

  if (settore === 'industriale') {
    add({ id: 'dcf', label: 'DCF (free cash flow)', formula: `FCF base proiettato ${ip.anni} anni (crescita che converge a g terminale), attualizzato al WACC; valore terminale di Gordon; − debito netto; ÷ azioni`, gruppo: 'dcf' },
      s => (fcf != null && dn != null && az != null ? dcfPerAzione(fcf, s.g1, s.wacc, s.gT, ip.anni, dn, az) : null),
      fcf != null && fcf <= 0 ? 'FCF base ≤ 0: inserisci un FCF normalizzato in Ipotesi' : 'Servono cassa operativa, capex, debito, cassa e azioni')
    peMetodo()
    add({ id: 'evebitda', label: 'Multiplo EV/EBITDA target', formula: '(EBITDA × multiplo − debito netto) ÷ azioni', gruppo: 'multipli' },
      s => (ebitda != null && ebitda > 0 && dn != null && az != null && az > 0 ? (ebitda * s.evEbitdaT - dn) / az : null), 'Servono EBITDA positivo, debito netto e azioni')
    add({ id: 'pfcf', label: 'Multiplo P/FCF target', formula: 'FCF per azione × P/FCF target', gruppo: 'multipli' },
      s => (fcf != null && fcf > 0 && az != null && az > 0 ? (fcf / az) * s.pFcfT : null), 'FCF mancante o ≤ 0')
  } else if (settore === 'banca') {
    const rote = ip.roteSost ?? (utile != null && tbv != null && tbv > 0 ? (utile / tbv) * 100 : null)
    const tbvps = tbv != null && az != null && az > 0 ? tbv / az : null
    add({ id: 'ptbv_g', label: 'P/TBV giustificato', formula: '[(ROTE − g) ÷ (Ke − g)] × TBV per azione', gruppo: 'dcf' },
      s => { const m = rote == null ? null : giust(rote / 100, s.gT / 100, s.ke / 100); return m == null || tbvps == null ? null : m * tbvps }, 'Servono ROTE (o ROTE sostenibile in Ipotesi), TBV e azioni; Ke deve superare g')
    peMetodo()
    add({ id: 'ptbv', label: 'Multiplo P/TBV target', formula: 'TBV per azione × P/TBV target', gruppo: 'multipli' }, s => (tbvps != null ? tbvps * s.pTbvT : null), 'Patrimonio tangibile mancante')
    if (ip.roteSost == null) note.push('ROTE calcolato sull\'ultimo periodo: se l\'utile è anomalo, inserisci un ROTE sostenibile in Ipotesi.')
  } else if (settore === 'assicurazione') {
    const roe = ip.roteSost ?? (utile != null && pat != null && pat > 0 ? (utile / pat) * 100 : null)
    const bvps = pat != null && az != null && az > 0 ? pat / az : null
    add({ id: 'pb_g', label: 'P/B giustificato', formula: '[(ROE − g) ÷ (Ke − g)] × patrimonio per azione', gruppo: 'dcf' },
      s => { const m = roe == null ? null : giust(roe / 100, s.gT / 100, s.ke / 100); return m == null || bvps == null ? null : m * bvps }, 'Servono ROE, patrimonio e azioni; Ke deve superare g')
    peMetodo()
    add({ id: 'ddm', label: 'Dividendi attualizzati (Gordon)', formula: 'DPS × (1 + g) ÷ (Ke − g)', gruppo: 'altro' },
      s => (dps != null && dps > 0 && s.ke > s.gT ? (dps * (1 + s.gT / 100)) / ((s.ke - s.gT) / 100) : null), 'Dividendo mancante o nullo, oppure Ke ≤ g')
    add({ id: 'pb', label: 'Multiplo P/B target', formula: 'Patrimonio per azione × P/B target', gruppo: 'multipli' }, s => (bvps != null ? bvps * s.pbT : null), 'Patrimonio mancante')
  } else if (settore === 'holding') {
    add({ id: 'nav', label: 'NAV con sconto', formula: '(NAV ÷ azioni) × (1 − sconto)', gruppo: 'dcf' },
      s => (nav != null && az != null && az > 0 ? (nav / az) * (1 - s.scontoNav / 100) : null), 'NAV mancante: inseriscilo (somma delle partecipazioni a valore di mercato, meno debito)')
    add({ id: 'pb', label: 'Multiplo P/B target', formula: 'Patrimonio per azione × P/B target', gruppo: 'multipli' },
      s => (pat != null && az != null && az > 0 ? (pat / az) * s.pbT : null), 'Patrimonio mancante')
    note.push('Per una holding il NAV va costruito partecipazione per partecipazione: il dato in scheda è una tua stima o quella della società.')
  } else {
    add({ id: 'paffo', label: 'Multiplo P/AFFO target', formula: '(AFFO ÷ azioni) × P/AFFO target', gruppo: 'multipli' },
      s => (affo != null && affo > 0 && az != null && az > 0 ? (affo / az) * s.pAffoT : null), 'AFFO mancante (va preso dalla relazione della società)')
    add({ id: 'nav', label: 'NAV con sconto/premio', formula: '(NAV ÷ azioni) × (1 − sconto)', gruppo: 'dcf' },
      s => (nav != null && az != null && az > 0 ? (nav / az) * (1 - s.scontoNav / 100) : null), 'NAV mancante')
    add({ id: 'ddm', label: 'Dividendi attualizzati (Gordon)', formula: 'DPS × (1 + g) ÷ (Ke − g)', gruppo: 'altro' },
      s => (dps != null && dps > 0 && s.ke > s.gT ? (dps * (1 + s.gT / 100)) / ((s.ke - s.gT) / 100) : null), 'Dividendo mancante o nullo, oppure Ke ≤ g')
  }

  // Sintesi: per l'industriale peso DCF vs media dei multipli, per gli altri media semplice dei metodi disponibili
  const vi = {} as Record<ScenId, number | null>
  const usati = {} as Record<ScenId, string[]>
  SCENARI.forEach(({ id }) => {
    const disp = metodi.filter(m => m.valori[id] != null)
    usati[id] = disp.map(m => m.id)
    if (disp.length === 0) { vi[id] = null; return }
    const media = (xs: Metodo[]) => xs.reduce((a, m) => a + (m.valori[id] as number), 0) / xs.length
    if (settore === 'industriale') {
      const d = disp.filter(m => m.gruppo === 'dcf'), mu = disp.filter(m => m.gruppo === 'multipli')
      vi[id] = d.length && mu.length ? (ip.pesoDcf / 100) * media(d) + (1 - ip.pesoDcf / 100) * media(mu) : media(disp)
    } else vi[id] = media(disp)
  })
  return { metodi, vi, usati, note }
}

// ───────────── margine di sicurezza e segnale ─────────────

export type Segnale = 'sotto' | 'corretta' | 'sopra' | 'nd'
export interface Esito {
  mos: Record<ScenId, number | null>
  segnale: Segnale
  titolo: string
  motivazione: string[]
}

export function calcolaEsito(vi: Record<ScenId, number | null>, prezzo: number | null, soglie: Soglie, nMetodi: number, mancanti: number): Esito {
  const mos = {} as Record<ScenId, number | null>
  SCENARI.forEach(({ id }) => { const v = vi[id]; mos[id] = v != null && v > 0 && prezzo != null ? ((v - prezzo) / v) * 100 : null })
  if (mos.cent == null) {
    return { mos, segnale: 'nd', titolo: 'Valutazione non disponibile', motivazione: ['Mancano prezzo o valore intrinseco centrale: completa i dati in scheda o le ipotesi. Nessun segnale viene dedotto.'] }
  }
  const m = mos.cent
  const segnale: Segnale = m >= soglie.sotto ? 'sotto' : m <= soglie.sopra ? 'sopra' : 'corretta'
  const f = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1).replace('.', ',')}%`
  const mot: string[] = []
  mot.push(`Margine di sicurezza centrale = (valore intrinseco − prezzo) ÷ valore intrinseco = ${f(m)}.`)
  mot.push(segnale === 'sotto' ? `È ≥ della soglia "sottovalutata" (${f(soglie.sotto)}).`
    : segnale === 'sopra' ? `È ≤ della soglia "sopravvalutata" (${f(soglie.sopra)}).`
    : `Sta tra la soglia "sopravvalutata" (${f(soglie.sopra)}) e quella "sottovalutata" (${f(soglie.sotto)}).`)
  if (mos.prud != null) mot.push(mos.prud > 0 ? 'Anche lo scenario prudenziale è sopra il prezzo.' : `Nello scenario prudenziale il margine è ${f(mos.prud)}.`)
  if (mos.ott != null && mos.ott < 0) mot.push('Anche lo scenario ottimistico è sotto il prezzo.')
  if (nMetodi < 2) mot.push('Attenzione: stima basata su un solo metodo, quindi poco robusta.')
  if (mancanti > 0) mot.push(`Attenzione: ${mancanti} dati chiave mancanti nella scheda.`)
  mot.push('È una stima basata sulle ipotesi inserite, non un consiglio di acquisto o vendita.')
  return { mos, segnale, titolo: segnale === 'sotto' ? 'Sottovalutata' : segnale === 'sopra' ? 'Sopravvalutata' : 'Correttamente valutata', motivazione: mot }
}

// ───────────── storico (KPI per anno) ─────────────

export interface PuntoStorico { anno: string; ricavi: number | null; mop: number | null; roe: number | null; fcf: number | null; eps: number | null; dnEbitda: number | null }
export function serieStorica(periodi: Periodo[]): PuntoStorico[] {
  return periodiFY(periodi).map(p => {
    const dn = debitoNettoDi(p), e = ebitdaDi(p)
    const r = (a: number | null, b: number | null) => { const d = div(a, b); return d == null ? null : d * 100 }
    return {
      anno: p.etichetta, ricavi: val(p, 'ricavi'), mop: r(val(p, 'ebit'), val(p, 'ricavi')), roe: r(val(p, 'utile_netto'), val(p, 'patrimonio')),
      fcf: fcfDi(p), eps: epsDi(p), dnEbitda: dn != null && e != null && e > 0 ? dn / e : null,
    }
  })
}

// ───────────── formattazione ─────────────

const IT = 'it-IT'
export const fmtN = (n: number, d = 2) => n.toLocaleString(IT, { minimumFractionDigits: d, maximumFractionDigits: d })
export function fmtMln(n: number): string {
  const a = Math.abs(n)
  if (a >= 1e6) return `${fmtN(n / 1e6, 2)} bln`
  if (a >= 1e3) return `${fmtN(n / 1e3, 2)} mld`
  return `${fmtN(n, 0)} mln`
}
export function fmtMisura(v: number | null, fmt: Fmt, valuta = ''): string {
  if (v == null) return 'N/D'
  if (fmt === 'x') return `${fmtN(v, 1)}x`
  if (fmt === 'pct') return `${v >= 0 ? '' : '−'}${fmtN(Math.abs(v), 1)}%`
  if (fmt === 'mln') return `${fmtMln(v)}${valuta ? ' ' + valuta : ''}`
  return `${fmtN(v, 2)}${valuta ? ' ' + valuta : ''}`
}
export const fmtSegnato = (n: number) => `${n >= 0 ? '+' : '−'}${fmtN(Math.abs(n), 1)}%`

// ───────────── glossario: cosa sono gli indicatori e da dove derivano ─────────────

export interface Voce { nome: string; cosa: string; come: string; lettura: string }
export const GLOSSARIO: Record<string, Voce> = {
  // prezzo e multipli
  prezzo: { nome: 'Prezzo', cosa: 'L\'ultima quotazione di una azione.', come: 'Da Yahoo Finance (o inserito da te in Ipotesi).', lettura: 'Da solo non dice se è caro o economico: va confrontato con il valore dell\'azienda.' },
  mktcap: { nome: 'Market cap (capitalizzazione)', cosa: 'Quanto costerebbe comprare tutta l\'azienda ai prezzi di oggi.', come: 'Prezzo × numero di azioni.', lettura: 'Serve a capire la dimensione. Le società piccole sono di solito più rischiose.' },
  pe: { nome: 'P/E (prezzo/utile)', cosa: 'Quanto paghi per ogni 1 di utile annuo dell\'azienda.', come: 'Prezzo ÷ utile per azione (EPS), dal bilancio.', lettura: 'Più basso = più economico, ma un P/E basso può nascondere problemi. Confrontalo con aziende simili e con la storia del titolo. Non ha senso se l\'utile è negativo.' },
  fpe: { nome: 'Forward P/E', cosa: 'Come il P/E, ma sull\'utile atteso per il prossimo anno.', come: 'Prezzo ÷ EPS atteso, che inserisci tu in Ipotesi (non viene mai dedotto).', lettura: 'Se è molto più basso del P/E, ci si aspetta utili in crescita.' },
  pb: { nome: 'P/B (prezzo/patrimonio)', cosa: 'Quanto paghi rispetto al patrimonio netto (attività meno debiti).', come: 'Market cap ÷ patrimonio netto.', lettura: 'Sotto 1 = paghi meno del valore contabile. Molto usato per banche, assicurazioni e holding; poco per aziende che valgono per i profitti futuri.' },
  evebitda: { nome: 'EV/EBITDA', cosa: 'Prezzo dell\'intera azienda (azioni + debito netto) rispetto al suo margine operativo lordo. Permette di confrontare aziende con diverso debito.', come: '(Market cap + debito − cassa) ÷ (utile operativo + ammortamenti).', lettura: 'Più basso = più economico. Valori tra 8 e 12 sono spesso considerati nella norma per aziende mature, ma dipende molto dal settore.' },
  pfcf: { nome: 'P/FCF (prezzo/cassa libera)', cosa: 'Quanto paghi per ogni 1 di cassa libera che l\'azienda genera.', come: 'Market cap ÷ (cassa operativa − investimenti).', lettura: 'Più basso = meglio. La cassa è più difficile da "ritoccare" dell\'utile contabile.' },
  dy: { nome: 'Dividend yield', cosa: 'Quanto dividendo incassi in un anno, in % sul prezzo.', come: 'Dividendo per azione ÷ prezzo.', lettura: 'Alto non è per forza buono: può dipendere da un prezzo in calo o da un dividendo a rischio.' },
  ptbv: { nome: 'P/TBV', cosa: 'Come il P/B ma sul patrimonio "concreto", senza avviamento e immateriali.', come: 'Market cap ÷ patrimonio tangibile.', lettura: 'Il riferimento classico per le banche: intorno a 1 = prezzo uguale al patrimonio concreto.' },
  pnav: { nome: 'Prezzo / NAV', cosa: 'Quanto paghi rispetto al valore netto di ciò che la società possiede.', come: 'Market cap ÷ NAV (inserito da te).', lettura: 'Sotto 1 = compri con sconto sul valore dei beni.' },
  paffo: { nome: 'P/AFFO', cosa: 'Multiplo tipico dei REIT: AFFO è la cassa degli affitti dopo le spese di manutenzione e sostituisce l\'utile contabile.', come: 'Market cap ÷ AFFO (da relazione della società).', lettura: 'Più basso = più economico. Confronta con REIT dello stesso tipo.' },
  // qualità
  roe: { nome: 'ROE (rendimento sul patrimonio)', cosa: 'Quanto rende il capitale degli azionisti: utile per ogni 1 di patrimonio.', come: 'Utile netto ÷ patrimonio netto, dal bilancio.', lettura: 'Sopra 15% ottimo, 8–15% discreto, sotto 8% debole (soglie modificabili). Un debito alto può gonfiarlo: guardalo insieme alla solidità.' },
  roic: { nome: 'ROIC (rendimento sul capitale investito)', cosa: 'Quanto rende tutto il capitale messo nell\'attività, sia degli azionisti sia dei creditori.', come: 'Utile operativo × (1 − tasse) ÷ (patrimonio + debito − cassa).', lettura: 'Se supera il costo del capitale (circa 8–10%) l\'azienda crea valore; sopra 12% è buono.' },
  rote: { nome: 'ROTE', cosa: 'Come il ROE ma sul patrimonio tangibile: il rendimento "vero" di una banca.', come: 'Utile netto ÷ patrimonio tangibile.', lettura: 'Sopra 12% buono, sotto 7% debole.' },
  mop: { nome: 'Margine operativo', cosa: 'Quanto resta di ogni 1 di ricavi dopo i costi dell\'attività.', come: 'Utile operativo (EBIT) ÷ ricavi.', lettura: 'Più alto = più forza nei prezzi. Guarda soprattutto se sale o scende negli anni.' },
  mebitda: { nome: 'Margine EBITDA', cosa: 'Come il margine operativo, prima degli ammortamenti.', come: '(EBIT + ammortamenti) ÷ ricavi.', lettura: 'Utile per confrontare aziende con molti investimenti.' },
  mnet: { nome: 'Margine netto', cosa: 'Quanto resta di ogni 1 di ricavi come utile finale.', come: 'Utile netto ÷ ricavi.', lettura: 'Più alto = meglio, ma cambia molto da settore a settore.' },
  crRicavi: { nome: 'Crescita dei ricavi (CAGR)', cosa: 'Di quanto crescono in media i ricavi ogni anno.', come: 'Tasso annuo composto tra il primo e l\'ultimo bilancio annuale salvato.', lettura: 'Sopra 6% buona, 2–6% moderata, sotto 2% debole.' },
  crEps: { nome: 'Crescita dell\'utile per azione (CAGR)', cosa: 'Di quanto cresce in media ogni anno l\'utile che spetta a ogni azione.', come: 'Tasso annuo composto dell\'EPS tra primo e ultimo anno.', lettura: 'Sopra 8% buona. Più importante dei ricavi per chi possiede azioni.' },
  dnEbitda: { nome: 'Debito netto / EBITDA', cosa: 'In quanti anni di margine operativo lordo l\'azienda ripagherebbe il suo debito netto.', come: '(Debito finanziario − cassa) ÷ (EBIT + ammortamenti).', lettura: 'Sotto 2 solido, tra 2 e 3,5 da osservare, sopra 3,5 elevato. Negativo = più cassa che debito.' },
  copInt: { nome: 'Copertura interessi', cosa: 'Quante volte l\'utile operativo copre gli interessi sul debito.', come: 'Utile operativo ÷ oneri finanziari.', lettura: 'Sopra 8 molto sicura, sotto 3 a rischio se gli utili calano.' },
  dPat: { nome: 'Debito / patrimonio', cosa: 'Quanto debito c\'è per ogni 1 di patrimonio.', come: 'Debito finanziario ÷ patrimonio netto.', lettura: 'Sotto 0,5 prudente, sopra 1 più rischioso.' },
  payoutAffo: { nome: 'Payout su AFFO', cosa: 'Quota della cassa degli affitti che viene distribuita come dividendo.', come: 'Dividendi totali ÷ AFFO.', lettura: 'Sotto 90% sostenibile, oltre 100% il dividendo non è coperto.' },
  eqAttivo: { nome: 'Patrimonio / attivo', cosa: 'Quanta parte di ciò che l\'azienda possiede è finanziata con capitale proprio.', come: 'Patrimonio netto ÷ totale attivo.', lettura: 'Più alto = meno dipendenza dai debiti. Per le banche valori bassi sono normali.' },
  cet1: { nome: 'CET1 ratio', cosa: 'Solidità patrimoniale di una banca rispetto ai rischi che ha in pancia.', come: 'Dato inserito dalla relazione della banca.', lettura: 'Sopra 13% solida; il minimo regolamentare è intorno al 10%.' },
  npl: { nome: 'Crediti deteriorati', cosa: 'Quota dei prestiti che i clienti fanno fatica a ripagare.', come: 'Dato dalla relazione della banca.', lettura: 'Sotto 3% buono, sopra 6% problematico.' },
  costInc: { nome: 'Cost/income', cosa: 'Quanto dei ricavi della banca se ne va in costi.', come: 'Dato dalla relazione della banca.', lettura: 'Sotto 55% efficiente, sopra 65% poco efficiente.' },
  combined: { nome: 'Combined ratio', cosa: 'Costi e sinistri rispetto ai premi incassati.', come: 'Dato dalla relazione dell\'assicurazione.', lettura: 'Sotto 100% = l\'attività assicurativa è in utile da sola.' },
  solv: { nome: 'Solvency II', cosa: 'Quanto capitale ha l\'assicurazione rispetto a quello richiesto dai regolatori.', come: 'Dato dalla relazione dell\'assicurazione.', lettura: 'Sopra 180% solida; sotto 150% da guardare con attenzione.' },
  fcf: { nome: 'Free cash flow (cassa libera)', cosa: 'La cassa che resta dopo aver pagato gli investimenti: è ciò che può andare agli azionisti o ridurre il debito.', come: 'Cassa da attività operativa − investimenti (capex).', lettura: 'Positivo e in crescita è il segnale migliore. Se è negativo l\'azienda consuma cassa.' },
  mfcf: { nome: 'Margine FCF', cosa: 'Quanta cassa libera produce ogni 1 di ricavi.', come: 'FCF ÷ ricavi.', lettura: 'Sopra 10% buono, sotto 4% debole.' },
  conv: { nome: 'Conversione utile in cassa', cosa: 'Quanto dell\'utile contabile diventa davvero cassa.', come: 'FCF ÷ utile netto.', lettura: 'Intorno o sopra 100% è un buon segno; molto sotto può indicare utili "di carta".' },
  ricavi: { nome: 'Ricavi', cosa: 'Quanto l\'azienda vende in un anno.', come: 'Dal conto economico.', lettura: 'Crescita costante = domanda sana.' },
  eps: { nome: 'EPS (utile per azione)', cosa: 'Utile dell\'anno diviso il numero di azioni.', come: 'Utile netto diluito ÷ azioni.', lettura: 'Se cresce, ogni azione vale di più. Calcolo diluito = considera anche le azioni che potrebbero essere create.' },
  // valore intrinseco
  vi: { nome: 'Valore intrinseco', cosa: 'Il prezzo "giusto" stimato dell\'azione, in base ai fondamentali e alle tue ipotesi.', come: 'Media dei metodi disponibili (per le industriali: DCF con il peso scelto + media dei multipli).', lettura: 'È una stima, non un fatto: cambia se cambiano le ipotesi. Se il prezzo è sotto il valore c\'è margine di sicurezza.' },
  mos: { nome: 'Margine di sicurezza', cosa: 'Di quanto il prezzo è sotto (o sopra) il valore stimato, in % del valore.', come: '(valore intrinseco − prezzo) ÷ valore intrinseco.', lettura: 'Positivo = prezzo sotto il valore: più è alto, più errore di stima puoi permetterti. Negativo = prezzo sopra il valore.' },
  scenari: { nome: 'Tre scenari', cosa: 'Lo stesso calcolo con ipotesi pessimistiche, medie e ottimistiche.', come: 'Ogni scenario ha propri valori di crescita, sconto e multipli (in Ipotesi).', lettura: 'Se anche il prudenziale supera il prezzo il titolo è molto conveniente; se anche l\'ottimistico è sotto il prezzo è caro.' },
  'm:dcf': { nome: 'DCF (flussi di cassa attualizzati)', cosa: 'Stima quanto valgono oggi tutti i flussi di cassa che l\'azienda produrrà in futuro.', come: 'Parte dal FCF attuale, lo fa crescere per alcuni anni (la crescita rallenta fino a quella "terminale"), poi sconta tutto al tasso richiesto (WACC), toglie il debito netto e divide per le azioni.', lettura: 'È il metodo più sensibile alle ipotesi: piccole variazioni di crescita o tasso cambiano molto il risultato.' },
  'm:pe': { nome: 'Multiplo P/E target', cosa: 'Valore = utile per azione × P/E che consideri giusto per questa azienda.', come: 'EPS × P/E target (Ipotesi).', lettura: 'Semplice, ma dipende dal multiplo che scegli: usa quello di aziende simili.' },
  'm:evebitda': { nome: 'Multiplo EV/EBITDA target', cosa: 'Valore dell\'azienda = margine operativo lordo × multiplo giusto, poi tolto il debito.', come: '(EBITDA × multiplo − debito netto) ÷ azioni.', lettura: 'Utile per confrontare aziende con debiti diversi.' },
  'm:pfcf': { nome: 'Multiplo P/FCF target', cosa: 'Valore = cassa libera per azione × multiplo giusto.', come: 'FCF per azione × P/FCF target.', lettura: 'Il multiplo che sottende il valore della cassa generata.' },
  'm:ptbv_g': { nome: 'P/TBV giustificato', cosa: 'Quanto dovrebbe valere una banca in base a quanto rende rispetto a ciò che costa il suo capitale.', come: '[(ROTE − g) ÷ (Ke − g)] × patrimonio tangibile per azione.', lettura: 'Una banca che rende più del costo del capitale merita di valere più del suo patrimonio.' },
  'm:ptbv': { nome: 'Multiplo P/TBV target', cosa: 'Valore = patrimonio tangibile per azione × multiplo giusto.', come: 'TBV per azione × P/TBV target.', lettura: 'Controllo semplice sul patrimonio concreto.' },
  'm:pb_g': { nome: 'P/B giustificato', cosa: 'Quanto dovrebbe valere in base a quanto rende il patrimonio rispetto al costo del capitale.', come: '[(ROE − g) ÷ (Ke − g)] × patrimonio per azione.', lettura: 'Chi rende più del costo del capitale merita di valere più del patrimonio.' },
  'm:pb': { nome: 'Multiplo P/B target', cosa: 'Valore = patrimonio per azione × multiplo giusto.', come: 'Patrimonio per azione × P/B target.', lettura: 'Controllo semplice, usato per holding, banche e assicurazioni.' },
  'm:ddm': { nome: 'Dividendi attualizzati', cosa: 'Valore = dividendi futuri, che crescono nel tempo, scontati a oggi.', come: 'Dividendo × (1 + g) ÷ (Ke − g).', lettura: 'Adatto solo a società che pagano dividendi stabili.' },
  'm:nav': { nome: 'NAV con sconto', cosa: 'Valore netto di ciò che la società possiede, diminuito dello sconto con cui di solito il mercato la prezza.', come: '(NAV ÷ azioni) × (1 − sconto).', lettura: 'Il NAV lo stimi tu o lo prendi dalla società: è la parte più delicata.' },
  'm:paffo': { nome: 'Multiplo P/AFFO target', cosa: 'Valore = cassa degli affitti per azione × multiplo giusto.', come: '(AFFO ÷ azioni) × P/AFFO target.', lettura: 'Metodo principale per i REIT.' },
  // ipotesi
  wacc: { nome: 'Tasso di sconto (WACC)', cosa: 'Il rendimento minimo che pretendi per investire in questa azienda.', come: 'Lo decidi tu (in Ipotesi).', lettura: 'Più è alto, più il valore stimato scende. 8–10% è un intervallo comune.' },
  salute: { nome: 'Giudizio di salute', cosa: 'Sintesi dei semafori di qualità: redditività, crescita, solidità e cassa.', come: 'Ogni indicatore vale 1 se verde, 0,5 se ambra, 0 se rosso. Si fa la media: ≥ 75% Solida, ≥ 50% Discreta, sotto 50% Debole. Servono almeno 3 indicatori valutabili.', lettura: 'È un controllo rapido con soglie visibili, non un voto assoluto. Puoi cambiare le soglie in Ipotesi.' },
}

// ───────────── giudizio di salute ─────────────

export interface GiudizioSalute { livello: 'solida' | 'discreta' | 'debole' | 'nd'; titolo: string; punteggio: number | null; forti: string[]; deboli: string[]; nota: string }
const CRITICI = new Set(['dnEbitda', 'copInt', 'cet1', 'combined', 'solv', 'payoutAffo', 'npl'])

export function giudizioSalute(q: Qualita): GiudizioSalute {
  const tutti = [...q.redditivita, ...q.crescita, ...q.solidita, ...q.cassa]
  const val = tutti.filter(i => i.stato === 'ok' || i.stato === 'warn' || i.stato === 'ko')
  if (val.length < 3) return { livello: 'nd', titolo: 'Dati insufficienti', punteggio: null, forti: [], deboli: [], nota: `Servono almeno 3 indicatori valutabili (ora ${val.length}). Completa la scheda dati.` }
  const pts = val.reduce((a, i) => a + (i.stato === 'ok' ? 1 : i.stato === 'warn' ? 0.5 : 0), 0) / val.length
  let livello: GiudizioSalute['livello'] = pts >= 0.75 ? 'solida' : pts >= 0.5 ? 'discreta' : 'debole'
  let nota = `Punteggio ${Math.round(pts * 100)}% su ${val.length} indicatori (verde = 1, ambra = 0,5, rosso = 0).`
  const critico = val.find(i => i.stato === 'ko' && CRITICI.has(i.key))
  if (livello === 'solida' && critico) { livello = 'discreta'; nota += ` Declassata a "discreta" perché "${critico.label}" è debole, e riguarda la solidità finanziaria.` }
  const frase = (i: Indicatore) => `${i.label}: ${fmtMisura(i.valore, i.fmt)}`
  return {
    livello, titolo: livello === 'solida' ? 'Solida' : livello === 'discreta' ? 'Discreta' : 'Debole', punteggio: pts,
    forti: val.filter(i => i.stato === 'ok').slice(0, 3).map(frase),
    deboli: [...val.filter(i => i.stato === 'ko'), ...val.filter(i => i.stato === 'warn')].slice(0, 3).map(i => `${frase(i)}${i.stato === 'ko' ? ' (debole)' : ' (da osservare)'}`),
    nota,
  }
}

// ───────────── come si è arrivati al verdetto (passi in linguaggio semplice) ─────────────

export function ipotesiModificate(s: Settore, ip: Ipotesi): boolean {
  const d = defaultIpotesi(s)
  const r = ip.ritocchi
  if (r && (r.crescita || r.rendimento || r.multipli || r.sconto)) return true
  return JSON.stringify(ip.scen) !== JSON.stringify(d.scen) || ip.fcfBase != null || ip.roteSost != null || ip.pesoDcf !== d.pesoDcf || ip.anni !== d.anni
}

export function passiVerdetto(settore: Settore, intr: Intrinseco, esito: Esito, prezzo: number | null, valuta: string, ip: Ipotesi, soglie: Soglie, mancanti: number, robustezza: string | null = null): { titolo: string; testo: string }[] {
  const n = (x: number | null) => (x == null ? 'N/D' : fmtN(x, 2))
  const usati = intr.metodi.filter(m => m.valori.cent != null)
  const passi: { titolo: string; testo: string }[] = []
  passi.push({
    titolo: '1. Ho stimato il valore con più metodi',
    testo: usati.length ? `Scenario centrale, per azione (${valuta}): ${usati.map(m => `${m.label} ${n(m.valori.cent)}`).join(' · ')}.` : 'Nessun metodo ha dati sufficienti: completa la scheda dati.',
  })
  if (intr.vi.cent != null) {
    passi.push({
      titolo: '2. Ho riassunto i metodi in un valore intrinseco',
      testo: (settore === 'industriale' && usati.some(m => m.gruppo === 'dcf') && usati.some(m => m.gruppo === 'multipli')
        ? `Ho dato peso ${ip.pesoDcf}% al DCF e ${100 - ip.pesoDcf}% alla media dei multipli.` : 'Ho fatto la media dei metodi disponibili.')
        + ` Risultato: ${n(intr.vi.cent)} (prudenziale ${n(intr.vi.prud)}, ottimistico ${n(intr.vi.ott)}).`,
    })
  }
  if (esito.mos.cent != null && prezzo != null && intr.vi.cent != null) {
    passi.push({
      titolo: '3. Ho confrontato con il prezzo',
      testo: `(${n(intr.vi.cent)} − ${n(prezzo)}) ÷ ${n(intr.vi.cent)} = ${fmtSegnato(esito.mos.cent)}. Positivo significa prezzo sotto il valore stimato.`,
    })
    passi.push({
      titolo: '4. Ho applicato le tue soglie',
      testo: `Sottovalutata se il margine è almeno ${fmtSegnato(soglie.sotto)}, sopravvalutata se è al massimo ${fmtSegnato(soglie.sopra)}, altrimenti correttamente valutata. Verdetto: ${esito.titolo}.`,
    })
  }
  const att: string[] = []
  att.push(ipotesiModificate(settore, ip) ? 'Le ipotesi sono state modificate da te.' : 'Le ipotesi sono quelle generiche di base per il settore: non sono tarate su questo titolo, quindi il verdetto è indicativo.')
  if (robustezza) att.push(robustezza)
  if (usati.length < 2) att.push('Basata su un solo metodo: poco robusta.')
  if (mancanti > 0) att.push(`Mancano ${mancanti} dati chiave nella scheda.`)
  passi.push({ titolo: '5. Quanto fidarsi', testo: att.join(' ') })
  return passi
}

// ───────────── "E se...?": quanto è fragile la stima ─────────────

export interface CellaSens { vi: number | null; mos: number | null; segnale: Segnale }
export interface RigaSens { id: string; etichetta: string; testoGiu: string; testoSu: string; giu: CellaSens; su: CellaSens }
export interface Sensibilita { righe: RigaSens[]; base: Segnale; cambi: number; totale: number; frase: string | null }

export function sensibilita(settore: Settore, p: Periodo | null, ip: Ipotesi, prezzo: number | null, soglie: Soglie, mancanti: number): Sensibilita {
  const cella = (extra: Partial<Ritocchi>): CellaSens => {
    const i = calcolaIntrinseco(settore, p, conRitocchi(settore, ip, extra))
    const e = calcolaEsito(i.vi, prezzo, soglie, i.usati.cent.length, mancanti)
    return { vi: i.vi.cent, mos: e.mos.cent, segnale: e.segnale }
  }
  const base = calcolaEsito(calcolaIntrinseco(settore, p, ip).vi, prezzo, soglie, 2, mancanti).segnale
  const righe: RigaSens[] = []
  const add = (id: string, etichetta: string, k: keyof Ritocchi, d: number, tGiu: string, tSu: string) =>
    righe.push({ id, etichetta, testoGiu: tGiu, testoSu: tSu, giu: cella({ [k]: -d }), su: cella({ [k]: d }) })
  if (settore !== 'holding') {
    add('crescita', 'Crescita attesa', 'crescita', 2, '2 punti in meno', '2 punti in più')
    add('rendimento', 'Rendimento richiesto', 'rendimento', 1, '1 punto in meno', '1 punto in più')
  }
  add('multipli', 'Multipli ritenuti giusti', 'multipli', 20, '20% più bassi', '20% più alti')
  if ((settore === 'holding' || settore === 'reit') && val(p, 'nav') != null) add('sconto', 'Sconto sul valore dei beni', 'sconto', 10, '10 punti in meno', '10 punti in più')
  const celle = righe.flatMap(r => [r.giu, r.su]).filter(c => c.segnale !== 'nd')
  const cambi = celle.filter(c => c.segnale !== base).length
  const frase = base === 'nd' || celle.length === 0 ? null
    : cambi === 0 ? 'Il verdetto resta lo stesso anche cambiando le ipotesi di poco: la stima è abbastanza robusta.'
    : `Il verdetto cambia in ${cambi} casi su ${celle.length} spostando le ipotesi di poco: la stima è fragile, da prendere con cautela.`
  return { righe, base, cambi, totale: celle.length, frase }
}
