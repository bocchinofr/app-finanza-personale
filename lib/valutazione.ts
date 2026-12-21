// lib/valutazione.ts
// Motore di "Analisi azioni": dati di bilancio per periodo -> multipli, qualità, valore intrinseco,
// margine di sicurezza, segnale e semaforo di salute. Puro (nessun import di rete o React).
//
// Convenzioni: importi e azioni in MILIONI (valuta di bilancio / milioni di azioni), dati per azione in valuta
// di bilancio, percentuali come numeri (9 = 9%). Un dato mancante è sempre null: non viene mai stimato.

export type Settore = 'industriale' | 'banca' | 'assicurazione' | 'holding' | 'reit'
export type ScenId = 'prud' | 'cent' | 'ott'
export const SCENARI: { id: ScenId; label: string; corto: string }[] = [
  { id: 'prud', label: 'Fascia bassa', corto: 'bassa' },
  { id: 'cent', label: 'Mediana', corto: 'mediana' },
  { id: 'ott', label: 'Fascia alta', corto: 'alta' },
]


export const SETTORI: { value: Settore; label: string; nota: string; scegli: string; esempi: string }[] = [
  { value: 'industriale', label: 'Industriale / Tech', nota: 'Confronto con i multipli storici di utile, cassa libera e margine operativo.',
    scegli: 'Aziende che vendono prodotti o servizi e producono cassa: tecnologia, industria, beni di consumo, farmaceutica, energia, utility.', esempi: 'Apple, Microsoft, Nestlé, Enel' },
  { value: 'banca', label: 'Banca', nota: 'Confronto con i multipli storici di utile e patrimonio tangibile. Debito e cassa non contano come per le altre aziende.',
    scegli: 'Il mestiere è prestare e raccogliere denaro: contano utili, patrimonio e qualità dei crediti.', esempi: 'Intesa Sanpaolo, UniCredit, JPMorgan' },
  { value: 'assicurazione', label: 'Assicurazione', nota: 'Confronto con i multipli storici di utile e patrimonio. Niente EV/EBITDA né FCF.',
    scegli: 'Incassa premi, li investe e paga i sinistri: contano patrimonio, utile tecnico e solidità (Solvency).', esempi: 'Generali, Allianz, Unipol' },
  { value: 'holding', label: 'Holding / Conglomerato', nota: 'Confronto con il multiplo storico prezzo/patrimonio (P/B); il NAV è un dato facoltativo.',
    scegli: 'Possiede quote di altre società o un mix di attività diverse e vale soprattutto per ciò che possiede.', esempi: 'Berkshire Hathaway (BRK-B), Exor, Investor AB' },
  { value: 'reit', label: 'REIT / Immobiliare', nota: 'Confronto con i multipli storici su AFFO (cassa degli affitti) e patrimonio. L\'utile contabile non è la misura giusta.',
    scegli: 'Possiede immobili e distribuisce gli affitti: Realty Income, Prologis, immobiliari quotate.', esempi: 'Realty Income, Prologis, Igd' },
]

export type Campo =
  | 'ricavi' | 'ebit' | 'ammortamenti' | 'interessi' | 'utile_netto' | 'eps' | 'cfo' | 'capex'
  | 'cassa' | 'debito' | 'patrimonio' | 'attivo' | 'azioni' | 'dps' | 'cap'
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
  { key: 'cap', label: 'Capitalizzazione a fine periodo', tipo: 'importo', gruppo: 'Mercato', hint: 'Prezzo a fine periodo × azioni, in milioni. Serve per i multipli storici' },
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
  holding: ['patrimonio', 'azioni'],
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

// Impostazioni: nessuna previsione sul futuro. Solo dati comunicati dalla società o riferimenti scelti da te.
export type MultKey = 'pe' | 'pfcf' | 'evebitda' | 'pb' | 'ptbv' | 'paffo'
export interface Ipotesi {
  aliquota: number                                  // aliquota fiscale per il ROIC (%)
  cambio: number                                    // valuta prezzo per 1 valuta bilancio
  epsForward: number | null                         // EPS atteso comunicato dalla società (per il Forward P/E)
  rif: Partial<Record<MultKey, number | null>>      // multipli di riferimento scelti da te (sostituiscono la storia)
}
export interface Soglie {
  sotto: number   // margine di sicurezza (%) a partire dal quale è "sottovalutata"
  sopra: number   // margine di sicurezza (%) sotto il quale è "sopravvalutata"
  qualita: Record<string, [number, number]>  // [verde, ambra] per indicatore
}

export const defaultIpotesi = (): Ipotesi => ({ aliquota: 24, cambio: 1, epsForward: null, rif: {} })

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
      'Prezzo ÷ EPS atteso (inserito da te nelle Impostazioni)', 'Stima EPS futuro non inserita: non viene mai dedotta'),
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
  crRicavi: { verde: 6, ambra: 2, dir: '>=' }, crEps: { verde: 8, ambra: 2, dir: '>=' }, crPat: { verde: 7, ambra: 3, dir: '>=' },
  dnEbitda: { verde: 2, ambra: 3.5, dir: '<=' }, copInt: { verde: 8, ambra: 3, dir: '>=' },
  cet1: { verde: 13, ambra: 10, dir: '>=' }, npl: { verde: 3, ambra: 6, dir: '<=' }, costInc: { verde: 55, ambra: 65, dir: '<=' },
  combined: { verde: 95, ambra: 100, dir: '<=' }, solv: { verde: 180, ambra: 150, dir: '>=' },
  dPat: { verde: 0.5, ambra: 1, dir: '<=' }, payoutAffo: { verde: 90, ambra: 100, dir: '<=' },
  fcf: { verde: 0, ambra: -1e12, dir: '>=' }, eqAttivoH: { verde: 40, ambra: 20, dir: '>=' },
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
    if (settore === 'holding' || settore === 'assicurazione' || settore === 'banca') {
      const bv = (x: Periodo) => div(val(x, 'patrimonio'), val(x, 'azioni'))
      cre.push(mk('crPat', `Patrimonio per azione, CAGR ${lab}`, cagr(bv(a), bv(b), n), 'pct', 'Tasso annuo composto del patrimonio netto per azione', 'Servono patrimonio e azioni in almeno due anni'))
    }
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
  sol.push({ key: 'eqAttivo', label: 'Patrimonio / attivo', valore: pct(pat, val(p, 'attivo')), fmt: 'pct', formula: 'Patrimonio netto ÷ totale attivo', stato: settore === 'holding' ? stato(pct(pat, val(p, 'attivo')), 'eqAttivoH', soglie) : 'info', ...(pct(pat, val(p, 'attivo')) == null ? { motivo: 'Servono patrimonio e totale attivo' } : {}) })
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

// ───────────── multipli storici e prezzo di riferimento ─────────────

export const MULT_SETTORE: Record<Settore, MultKey[]> = {
  industriale: ['pe', 'pfcf', 'evebitda'], banca: ['pe', 'ptbv'], assicurazione: ['pe', 'pb'], holding: ['pb'], reit: ['paffo', 'pb'],
}
const MULT_LABEL: Record<MultKey, string> = { pe: 'P/E', pfcf: 'P/FCF', evebitda: 'EV/EBITDA', pb: 'P/B', ptbv: 'P/TBV', paffo: 'P/AFFO' }

export interface StatMult { key: MultKey; serie: { anno: string; v: number }[]; n: number; p25: number | null; med: number | null; p75: number | null; min: number | null; max: number | null }

const percentile = (xs: number[], q: number): number => {
  const a = [...xs].sort((x, y) => x - y)
  const pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos)
  return a[lo] + (a[hi] - a[lo]) * (pos - lo)
}

// Multiplo di un bilancio annuale, calcolato sulla capitalizzazione a fine anno (split-invariante: nessun dato per azione)
export function multiploPeriodo(k: MultKey, p: Periodo, fx: number): number | null {
  const cap = val(p, 'cap')
  if (cap == null || cap <= 0) return null
  const pos = (x: number | null) => (x != null && x > 0 ? x * fx : null)
  const r = (d: number | null) => (d == null ? null : cap / d)
  if (k === 'pe') return r(pos(val(p, 'utile_netto')))
  if (k === 'pfcf') return r(pos(fcfDi(p)))
  if (k === 'pb') return r(pos(val(p, 'patrimonio')))
  if (k === 'ptbv') return r(pos(val(p, 'tbv')))
  if (k === 'paffo') return r(pos(val(p, 'affo')))
  const dn = debitoNettoDi(p), eb = pos(ebitdaDi(p))
  return dn == null || eb == null ? null : (cap + dn * fx) / eb
}

export function multipliStorici(settore: Settore, periodi: Periodo[], ip: Ipotesi): StatMult[] {
  const fy = periodiFY(periodi)
  return MULT_SETTORE[settore].map(k => {
    const serie = fy.flatMap(p => { const v = multiploPeriodo(k, p, ip.cambio || 1); return v == null ? [] : [{ anno: p.etichetta, v }] })
    const xs = serie.map(x => x.v)
    return {
      key: k, serie, n: xs.length,
      p25: xs.length >= 3 ? percentile(xs, 0.25) : null, med: xs.length >= 3 ? percentile(xs, 0.5) : null, p75: xs.length >= 3 ? percentile(xs, 0.75) : null,
      min: xs.length ? Math.min(...xs) : null, max: xs.length ? Math.max(...xs) : null,
    }
  })
}

export interface MetodoRif {
  id: MultKey; label: string; formula: string
  attuale: number | null            // multiplo di oggi
  stat: StatMult | null
  fonte: 'storia' | 'manuale' | 'nd'
  mult: Record<ScenId, number | null>      // multiplo usato per fascia
  valori: Record<ScenId, number | null>    // prezzo per azione a quel multiplo
  motivo?: string
}
export interface Riferimento { metodi: MetodoRif[]; vi: Record<ScenId, number | null>; usati: Record<ScenId, string[]>; note: string[] }

const FORMULE: Record<MultKey, string> = {
  pe: 'utile per azione di oggi × P/E storico', pfcf: 'cassa libera per azione di oggi × P/FCF storico',
  evebitda: '(EBITDA di oggi × EV/EBITDA storico − debito netto) ÷ azioni', pb: 'patrimonio per azione di oggi × P/B storico',
  ptbv: 'patrimonio tangibile per azione di oggi × P/TBV storico', paffo: 'AFFO per azione di oggi × P/AFFO storico',
}

// Prezzo "ai multipli storici": numeri di oggi × multipli che il mercato ha pagato per lo stesso titolo (fascia bassa/mediana/alta = 25°/50°/75° percentile)
export function calcolaRiferimento(settore: Settore, p: Periodo | null, periodi: Periodo[], ip: Ipotesi, misure: Misura[]): Riferimento {
  const fx = ip.cambio || 1
  const az = val(p, 'azioni')
  const stats = multipliStorici(settore, periodi, ip)
  const dn = debitoNettoDi(p)
  const metrica = (k: MultKey): number | null => {
    if (az == null || az <= 0) return null
    const per = (x: number | null) => (x != null && x > 0 ? (x * fx) / az : null)
    if (k === 'pe') return per(val(p, 'utile_netto'))
    if (k === 'pfcf') return per(fcfDi(p))
    if (k === 'pb') return per(val(p, 'patrimonio'))
    if (k === 'ptbv') return per(val(p, 'tbv'))
    if (k === 'paffo') return per(val(p, 'affo'))
    return null
  }
  const metodi: MetodoRif[] = MULT_SETTORE[settore].map(k => {
    const stat = stats.find(x => x.key === k) ?? null
    const man = ip.rif[k]
    let mult: Record<ScenId, number | null> = { prud: null, cent: null, ott: null }
    let fonte: MetodoRif['fonte'] = 'nd'
    let motivo: string | undefined
    if (man != null && man > 0) { mult = { prud: man * 0.8, cent: man, ott: man * 1.2 }; fonte = 'manuale' }
    else if (stat && stat.med != null) { mult = { prud: stat.p25, cent: stat.med, ott: stat.p75 }; fonte = 'storia' }
    else motivo = `Storia insufficiente (${stat?.n ?? 0} anni con dati, ne servono 3): aggiungi anni e capitalizzazione a fine anno nella scheda dati, oppure scegli un multiplo di riferimento nelle Impostazioni.`
    const valori = { prud: null, cent: null, ott: null } as Record<ScenId, number | null>
    SCENARI.forEach(({ id }) => {
      const m = mult[id]
      if (m == null) return
      if (k === 'evebitda') {
        const eb = ebitdaDi(p)
        valori[id] = eb != null && eb > 0 && dn != null && az != null && az > 0 ? ((m * eb - dn) * fx) / az : null
      } else { const x = metrica(k); valori[id] = x == null ? null : m * x }
    })
    if (fonte !== 'nd' && valori.cent == null) motivo = 'Mancano i dati di oggi per applicare il multiplo (utile, cassa libera, patrimonio o azioni).'
    return { id: k, label: MULT_LABEL[k], formula: FORMULE[k], attuale: misure.find(m => m.key === k)?.valore ?? null, stat, fonte, mult, valori, ...(motivo ? { motivo } : {}) }
  })
  const vi = {} as Record<ScenId, number | null>
  const usati = {} as Record<ScenId, string[]>
  SCENARI.forEach(({ id }) => {
    const d = metodi.filter(m => m.valori[id] != null)
    usati[id] = d.map(m => m.id)
    vi[id] = d.length ? d.reduce((a, m) => a + (m.valori[id] as number), 0) / d.length : null
  })
  const note: string[] = []
  if (metodi.some(m => m.fonte === 'storia')) note.push('Fascia bassa, mediana e alta sono il 25°, 50° e 75° percentile dei multipli che il mercato ha pagato per questo titolo nei bilanci annuali disponibili.')
  if (settore === 'holding') note.push('Per una holding il P/B è solo un controllo approssimativo: il valore dipende dalle partecipazioni possedute.')
  return { metodi, vi, usati, note }
}

// Quanti metodi concordano nel dire che il prezzo è sotto la mediana storica
export function concordanza(r: Riferimento, prezzo: number | null): { sotto: number; tot: number; frase: string | null } {
  const v = r.metodi.filter(m => m.valori.cent != null)
  if (prezzo == null || v.length === 0) return { sotto: 0, tot: v.length, frase: null }
  const sotto = v.filter(m => prezzo < (m.valori.cent as number)).length
  const frase = v.length === 1 ? 'Un solo metodo disponibile: la stima è poco robusta.'
    : sotto === v.length ? `Tutti i ${v.length} metodi indicano il prezzo sotto la mediana storica.`
    : sotto === 0 ? `Tutti i ${v.length} metodi indicano il prezzo sopra la mediana storica.`
    : `I metodi non concordano: ${sotto} su ${v.length} indicano il prezzo sotto la mediana storica. Stima incerta.`
  return { sotto, tot: v.length, frase }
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
    return { mos, segnale: 'nd', titolo: 'Valutazione non disponibile', motivazione: ['Mancano il prezzo o i multipli storici: completa la scheda dati (servono almeno 3 anni) o scegli un multiplo di riferimento in Avanzate. Nessun segnale viene dedotto.'] }
  }
  const m = mos.cent
  const segnale: Segnale = m >= soglie.sotto ? 'sotto' : m <= soglie.sopra ? 'sopra' : 'corretta'
  const f = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(1).replace('.', ',')}%`
  const mot: string[] = []
  mot.push(`Margine di sicurezza = (prezzo ai multipli storici mediani − prezzo) ÷ prezzo ai multipli storici mediani = ${f(m)}.`)
  mot.push(segnale === 'sotto' ? `È ≥ della soglia "sottovalutata" (${f(soglie.sotto)}).`
    : segnale === 'sopra' ? `È ≤ della soglia "sopravvalutata" (${f(soglie.sopra)}).`
    : `Sta tra la soglia "sopravvalutata" (${f(soglie.sopra)}) e quella "sottovalutata" (${f(soglie.sotto)}).`)
  if (mos.prud != null) mot.push(mos.prud > 0 ? 'Il prezzo è sotto anche la fascia bassa della storia.' : `Rispetto alla fascia bassa della storia il margine è ${f(mos.prud)}.`)
  if (mos.ott != null && mos.ott < 0) mot.push('Il prezzo è sopra anche la fascia alta della storia.')
  if (nMetodi < 2) mot.push('Attenzione: stima basata su un solo metodo, quindi poco robusta.')
  if (mancanti > 0) mot.push(`Attenzione: ${mancanti} dati chiave mancanti nella scheda.`)
  mot.push('"Sottovalutata" qui significa "costa meno del solito per questa azienda", non una previsione. Non è un consiglio di acquisto o vendita.')
  return { mos, segnale, titolo: segnale === 'sotto' ? 'Sottovalutata' : segnale === 'sopra' ? 'Sopravvalutata' : 'Correttamente valutata', motivazione: mot }
}

// ───────────── storico (KPI per anno) ─────────────

export interface PuntoStorico { anno: string; ricavi: number | null; mop: number | null; roe: number | null; fcf: number | null; eps: number | null; dnEbitda: number | null; pe: number | null; pfcf: number | null; pb: number | null }
export function serieStorica(periodi: Periodo[], ip: Ipotesi): PuntoStorico[] {
  return periodiFY(periodi).map(p => {
    const dn = debitoNettoDi(p), e = ebitdaDi(p)
    const r = (a: number | null, b: number | null) => { const d = div(a, b); return d == null ? null : d * 100 }
    const fx = ip.cambio || 1
    return {
      anno: p.etichetta, ricavi: val(p, 'ricavi'), mop: r(val(p, 'ebit'), val(p, 'ricavi')), roe: r(val(p, 'utile_netto'), val(p, 'patrimonio')),
      fcf: fcfDi(p), eps: epsDi(p), dnEbitda: dn != null && e != null && e > 0 ? dn / e : null,
      pe: multiploPeriodo('pe', p, fx), pfcf: multiploPeriodo('pfcf', p, fx), pb: multiploPeriodo('pb', p, fx),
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
  vi: { nome: 'Prezzo ai multipli storici', cosa: 'Quanto varrebbe l\'azione se il mercato la pagasse come l\'ha pagata in passato, applicando i multipli storici ai numeri di oggi.', come: 'Utile, cassa libera o patrimonio di oggi × multiplo storico del titolo (fascia bassa, mediana, alta = 25°, 50°, 75° percentile). Media dei metodi disponibili.', lettura: 'Non è il "vero valore": è un livello di riferimento. Se il prezzo è sotto, il titolo costa meno del solito per questa azienda.' },
  mos: { nome: 'Margine di sicurezza', cosa: 'Di quanto il prezzo è sotto (o sopra) il livello storico mediano, in % di quel livello.', come: '(prezzo ai multipli storici mediani − prezzo) ÷ prezzo ai multipli storici mediani.', lettura: 'Positivo = costa meno del solito: più è alto, più sconto c\'è rispetto alla storia. Negativo = costa più del solito.' },
  scenari: { nome: 'Fascia bassa, mediana, alta', cosa: 'Tre livelli presi dalla storia dei multipli dello stesso titolo.', come: 'Fascia bassa = 25° percentile dei multipli passati, mediana = 50°, fascia alta = 75°.', lettura: 'Se il prezzo è sotto la fascia bassa costa meno di quasi sempre in passato; sopra la fascia alta è tra i livelli più cari della sua storia.' },
  'm:pe': { nome: 'P/E storico', cosa: 'Quanti anni di utile il mercato ha pagato in passato per questa azienda.', come: 'Capitalizzazione a fine anno ÷ utile netto, per ogni bilancio annuale. Poi 25°, 50° e 75° percentile.', lettura: 'Applicato all\'utile di oggi dà il prezzo che avrebbe se fosse valutata come in passato.' },
  'm:pfcf': { nome: 'P/FCF storico', cosa: 'Quanti anni di cassa libera il mercato ha pagato in passato.', come: 'Capitalizzazione a fine anno ÷ (cassa operativa − investimenti).', lettura: 'Applicato alla cassa libera di oggi. Più difficile da "ritoccare" dell\'utile contabile.' },
  'm:evebitda': { nome: 'EV/EBITDA storico', cosa: 'Quanto il mercato ha pagato in passato l\'intera azienda (azioni + debito netto) rispetto al margine operativo lordo.', come: '(Capitalizzazione + debito netto) ÷ (EBIT + ammortamenti) a fine anno.', lettura: 'Utile quando il debito è cambiato negli anni.' },
  'm:pb': { nome: 'P/B storico', cosa: 'Quanto il mercato ha pagato in passato rispetto al patrimonio netto.', come: 'Capitalizzazione a fine anno ÷ patrimonio netto.', lettura: 'Riferimento classico per assicurazioni e holding.' },
  'm:ptbv': { nome: 'P/TBV storico', cosa: 'Quanto il mercato ha pagato in passato rispetto al patrimonio tangibile.', come: 'Capitalizzazione a fine anno ÷ patrimonio tangibile.', lettura: 'Riferimento classico per le banche.' },
  'm:paffo': { nome: 'P/AFFO storico', cosa: 'Quanto il mercato ha pagato in passato rispetto alla cassa degli affitti.', come: 'Capitalizzazione a fine anno ÷ AFFO.', lettura: 'Riferimento principale per i REIT; l\'AFFO va inserito dalle relazioni della società.' },
  cap: { nome: 'Capitalizzazione a fine periodo', cosa: 'Quanto valeva in borsa l\'azienda alla chiusura di un bilancio.', come: 'Prezzo di fine anno × numero di azioni. Dalla SEC e da Yahoo in automatico; altrimenti la inserisci tu.', lettura: 'Serve a calcolare i multipli del passato senza problemi di frazionamenti azionari.' },
  // prezzo e multipli
  prezzo: { nome: 'Prezzo', cosa: 'L\'ultima quotazione di una azione.', come: 'Da Yahoo Finance (o inserito da te nelle Impostazioni).', lettura: 'Da solo non dice se è caro o economico: va confrontato con il livello storico dell\'azienda.' },
  mktcap: { nome: 'Market cap (capitalizzazione)', cosa: 'Quanto costerebbe comprare tutta l\'azienda ai prezzi di oggi.', come: 'Prezzo × numero di azioni.', lettura: 'Serve a capire la dimensione. Le società piccole sono di solito più rischiose.' },
  pe: { nome: 'P/E (prezzo/utile)', cosa: 'Quanto paghi per ogni 1 di utile annuo dell\'azienda.', come: 'Prezzo ÷ utile per azione (EPS), dal bilancio.', lettura: 'Più basso = più economico, ma un P/E basso può nascondere problemi. Confrontalo con aziende simili e con la storia del titolo. Non ha senso se l\'utile è negativo.' },
  fpe: { nome: 'Forward P/E', cosa: 'Come il P/E, ma sull\'utile atteso per il prossimo anno.', come: 'Prezzo ÷ EPS atteso, che inserisci tu nelle Impostazioni, preso da quanto comunica la società (non viene mai dedotto).', lettura: 'Se è molto più basso del P/E, ci si aspetta utili in crescita.' },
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
  crPat: { nome: 'Crescita del patrimonio per azione', cosa: 'Di quanto cresce ogni anno il patrimonio netto che spetta a ogni azione.', come: 'Patrimonio netto ÷ azioni, tasso annuo composto tra primo e ultimo bilancio.', lettura: 'È il metro classico per holding, assicurazioni e banche: sopra 7% buona, 3–7% moderata, sotto 3% debole.' },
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
  // ipotesi
  salute: { nome: 'Giudizio di salute', cosa: 'Sintesi dei semafori di qualità: redditività, crescita, solidità e cassa.', come: 'Ogni indicatore vale 1 se verde, 0,5 se ambra, 0 se rosso. Si fa la media: ≥ 75% Solida, ≥ 50% Discreta, sotto 50% Debole. Con pochi indicatori disponibili il giudizio resta, ma l\'affidabilità è segnalata come media o bassa.', lettura: 'È un controllo rapido con soglie visibili, non un voto assoluto. Puoi cambiare le soglie in Avanzate.' },
}

// ───────────── giudizio di salute ─────────────

export interface GiudizioSalute { livello: 'solida' | 'discreta' | 'debole' | 'nd'; titolo: string; punteggio: number | null; forti: string[]; deboli: string[]; nota: string; affidabilita: 'alta' | 'media' | 'bassa' | null; nValutati: number }
const CRITICI = new Set(['dnEbitda', 'copInt', 'cet1', 'combined', 'solv', 'payoutAffo', 'npl'])

export function giudizioSalute(q: Qualita): GiudizioSalute {
  const tutti = [...q.redditivita, ...q.crescita, ...q.solidita, ...q.cassa]
  const val = tutti.filter(i => i.stato === 'ok' || i.stato === 'warn' || i.stato === 'ko')
  if (val.length < 1) return { livello: 'nd', titolo: 'Dati insufficienti', punteggio: null, forti: [], deboli: [], nota: 'Nessun indicatore calcolabile: i dati del bilancio non sono ancora disponibili.', affidabilita: null, nValutati: 0 }
  const affidabilita: GiudizioSalute['affidabilita'] = val.length >= 6 ? 'alta' : val.length >= 3 ? 'media' : 'bassa'
  const pts = val.reduce((a, i) => a + (i.stato === 'ok' ? 1 : i.stato === 'warn' ? 0.5 : 0), 0) / val.length
  let livello: GiudizioSalute['livello'] = pts >= 0.75 ? 'solida' : pts >= 0.5 ? 'discreta' : 'debole'
  let nota = `Punteggio ${Math.round(pts * 100)}% su ${val.length} indicatori (verde = 1, ambra = 0,5, rosso = 0).${affidabilita === 'bassa' ? ' Pochi indicatori disponibili: giudizio indicativo.' : ''}`
  const critico = val.find(i => i.stato === 'ko' && CRITICI.has(i.key))
  if (livello === 'solida' && critico) { livello = 'discreta'; nota += ` Declassata a "discreta" perché "${critico.label}" è debole, e riguarda la solidità finanziaria.` }
  const frase = (i: Indicatore) => `${i.label}: ${fmtMisura(i.valore, i.fmt)}`
  return {
    livello, titolo: livello === 'solida' ? 'Solida' : livello === 'discreta' ? 'Discreta' : 'Debole', punteggio: pts,
    forti: val.filter(i => i.stato === 'ok').slice(0, 3).map(frase),
    deboli: [...val.filter(i => i.stato === 'ko'), ...val.filter(i => i.stato === 'warn')].slice(0, 3).map(i => `${frase(i)}${i.stato === 'ko' ? ' (debole)' : ' (da osservare)'}`),
    nota, affidabilita, nValutati: val.length,
  }
}

// ───────────── come si è arrivati al verdetto (passi in linguaggio semplice) ─────────────

export const ipotesiModificate = (ip: Ipotesi): boolean => Object.values(ip.rif).some(v => v != null)

export function passiVerdetto(rif: Riferimento, esito: Esito, prezzo: number | null, valuta: string, soglie: Soglie, mancanti: number, conc: string | null): { titolo: string; testo: string }[] {
  const n = (x: number | null) => (x == null ? 'N/D' : fmtN(x, 2))
  const usati = rif.metodi.filter(m => m.valori.cent != null)
  const passi: { titolo: string; testo: string }[] = []
  passi.push({
    titolo: '1. Ho guardato cosa ha pagato il mercato in passato',
    testo: rif.metodi.length === 0 ? 'Nessun multiplo applicabile.' : rif.metodi.map(m => m.fonte === 'storia' && m.stat && m.stat.med != null
      ? `${m.label}: tra ${fmtN(m.stat.p25 ?? 0, 1)}x e ${fmtN(m.stat.p75 ?? 0, 1)}x, mediana ${fmtN(m.stat.med, 1)}x su ${m.stat.n} anni`
      : m.fonte === 'manuale' ? `${m.label}: multiplo scelto da te (${fmtN(m.mult.cent ?? 0, 1)}x)` : `${m.label}: storia insufficiente`).join(' · ') + '.',
  })
  passi.push({
    titolo: '2. L\'ho applicato ai numeri di oggi',
    testo: usati.length ? `Prezzo per azione (${valuta}) con i multipli storici (bassa / mediana / alta): ${usati.map(m => `${m.label} ${n(m.valori.prud)} / ${n(m.valori.cent)} / ${n(m.valori.ott)}`).join(' · ')}. Poi ho fatto la media dei metodi: ${n(rif.vi.prud)} / ${n(rif.vi.cent)} / ${n(rif.vi.ott)}.` : 'Nessun metodo ha dati sufficienti.',
  })
  if (esito.mos.cent != null && prezzo != null && rif.vi.cent != null) {
    passi.push({ titolo: '3. Ho confrontato con il prezzo di oggi', testo: `(${n(rif.vi.cent)} − ${n(prezzo)}) ÷ ${n(rif.vi.cent)} = ${fmtSegnato(esito.mos.cent)}. Positivo = il prezzo è sotto il livello storico mediano.` })
    passi.push({ titolo: '4. Ho applicato le tue soglie', testo: `Sottovalutata se il margine è almeno ${fmtSegnato(soglie.sotto)}, sopravvalutata se è al massimo ${fmtSegnato(soglie.sopra)}, altrimenti correttamente valutata. Verdetto: ${esito.titolo}.` })
  }
  const att: string[] = []
  if (conc) att.push(conc)
  if (rif.metodi.some(m => m.fonte === 'manuale')) att.push('Alcuni multipli sono scelti da te, non ricavati dalla storia.')
  if (mancanti > 0) att.push(`Mancano ${mancanti} dati chiave nella scheda.`)
  att.push('I multipli storici sono un buon riferimento solo se l\'azienda non è cambiata molto; per le aziende cicliche un multiplo basso al picco degli utili può ingannare.')
  passi.push({ titolo: '5. Quanto fidarsi', testo: att.join(' ') })
  return passi
}


// ───────────── cosa manca e dove trovarlo ─────────────

export function cosaManca(q: Qualita, rif: Riferimento, prezzoOk: boolean): { voce: string; dove: string }[] {
  const out: { voce: string; dove: string }[] = []
  if (!prezzoOk) out.push({ voce: 'Prezzo di oggi', dove: 'Yahoo Finance (si inserisce in Avanzate se non si carica)' })
  q.mancanti.forEach(c => {
    const def = CAMPI.find(x => x.key === c)
    const dove = c === 'nav' || c === 'affo' || c === 'tbv' || c === 'cet1' || c === 'npl' || c === 'cost_income' || c === 'combined_ratio' || c === 'solvency'
      ? 'Relazione annuale o presentazione risultati (sito investor relations della società)'
      : c === 'cap' ? 'Prezzo di fine anno (Yahoo Finance, storico) × azioni in circolazione'
      : 'Bilancio annuale: 10-K su sec.gov per i titoli USA; per gli altri mercati relazione finanziaria annuale o scheda titolo su Borsa Italiana / sito della società'
    out.push({ voce: def?.label ?? c, dove })
  })
  if (rif.metodi.length > 0 && rif.metodi.every(m => m.fonte === 'nd')) {
    out.push({ voce: 'Storia dei multipli (servono 3 anni)', dove: 'Capitalizzazione a fine anno per almeno 3 bilanci: per i titoli USA si importa da sola, altrimenti si inserisce nella Scheda dati' })
  }
  return out
}
