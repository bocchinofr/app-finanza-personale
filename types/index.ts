export interface Movimento {
  id?: string
  user_id?: string
  mese: string
  data_operazione: string
  descrizione: string
  entrate: number
  uscite: number
  categoria: string
  sottocategoria: string
  nome_etf: string
  componente: string
  anno: number
  riconciliato?: boolean
  portafoglio_id?: string | null
}

export interface MediaStorica {
  id?: string
  user_id?: string
  anno: number
  categoria: string
  media: number
  totale: number
}

export interface Liquidita {
  id?: string
  user_id?: string
  anno: number
  mese: string
  conto: string
  saldo: number
}

export interface FondoPensione {
  id?: string
  user_id?: string
  anno: number
  mese: string
  fondo: string
  saldo: number
  interessi: number
}


export interface AssetPortafoglio {
  id?: string
  user_id?: string
  asset: string
  descrizione: string
  ticker: string
  isin: string
  nome: string
  data_acquisto: string
  prezzo_acquisto: number
  quantita: number
  // Stato attuale gestito dall'app (mai sovrascritto dal sync col foglio Google
  // dopo la prima inizializzazione). Fallback ai campi "anagrafica" sopra
  // finché non c'è stata almeno una riconciliazione.
  quantita_attuale?: number | null
  prezzo_carico_attuale?: number | null
  ultimo_aggiornamento_at?: string | null
  // Classificazione per il rapporto azionario/obbligazionario e per la
  // riserva di accumulo. Campo anagrafico: proviene dal foglio Google
  // (colonna "Classe") e viene sovrascritto ad ogni sync.
  classe_rischio?: 'azionario' | 'obbligazionario' | 'altro' | null
  // Capitale "libero": se true, il valore attuale dell'asset concorre
  // al calcolo del capitale disponibile per accumulo sui crolli.
  // Campo anagrafico: proviene dal foglio Google (colonna "Svincolato").
  svincolato?: boolean
  // Chiave di riconciliazione con i movimenti: stesso valore della colonna
  // "Componente" dei movimenti. Una riga per (ticker, componente, conto).
  componente?: string
  // Etichetta libera del conto titoli (un componente può investire su più conti).
  conto?: string
}

export interface AlertSoglia {
  id?: string
  user_id?: string
  portafoglio_id: string
  tipo: 'storico' | 'mensile' | 'acquisto'
  soglia_pct: number
  attivo: boolean
  accumulo?: boolean | null // false = solo notifica, nessuna quota di budget/importo suggerito (default true)
  in_breach: boolean
  ultima_notifica_at?: string | null
  created_at?: string
}

export interface Notifica {
  id: string
  user_id?: string
  portafoglio_id: string | null
  tipo: string
  messaggio: string
  letta: boolean
  created_at: string
  dettaglio?: import('@/lib/alertDettaglio').DettaglioAlert | null
}

export interface Profilo {
  user_id: string
  google_sheet_id: string | null
  nome_visualizzato: string | null
  updated_at?: string
  // Dimensioni del profilo di rischio (questionario in /dashboard/profilo)
  risk_profile_label?: string | null
  behavior_label?: string | null
  equity_pct?: number | null
  // Drawdown massimo considerato nella formula di scaling per il capitale
  // suggerito in accumulo (default 0.30 = 30%)
  dd_max?: number
  // Peso target per classe (%, somma 100) e limite di aumento del PMC per acquisto (%)
  target_azioni_pct?: number | null
  target_obbligazioni_pct?: number | null
  target_liquidita_pct?: number | null
  pmc_max_aumento_pct?: number | null
  // Piano di accumulo: aumento della tranche se la soglia è sotto PMC (0.5 = +50%) e moltiplicatore massimo
  accumulo_bonus_pmc?: number | null
  accumulo_molt_max?: number | null
  // Iscrizione alla newsletter (default true)
  newsletter_attiva?: boolean
  // Piano e regole (usati dal prompt AI di Analisi Finanziaria)
  nucleo_componenti?: number | null
  figli?: number | null
  redditi_famiglia?: number | null
  fire_target_eur?: number | null
  fire_anno_target?: number | null
  fondo_emergenze_eur?: number | null
  max_satellite_pct?: number | null
  zainetto_minus_eur?: number | null
  zainetto_scadenza?: string | null
  mutuo_rata_eur?: number | null
  mutuo_anni_residui?: number | null
  piano_note?: string | null
}

// Flag di svincolo per conto di liquidità: decoupled dalla riga mensile
// (altrimenti andrebbe re-impostato ogni mese al sync).
export interface ContoFlag {
  id?: string
  user_id?: string
  conto: string
  svincolata: boolean
}

// Un asset o conto è considerato "in profilo dinamico" (accumulo attivabile)
// solo se il comportamento dichiarato è "accumula sui crolli".
export const PROFILO_DINAMICO_LABEL = 'Contrarian (accumula sui crolli)'

export const MESI = ['gen','feb','mar','apr','mag','giu','lug','ago','set','ott','nov','dic'] as const
export type Mese = typeof MESI[number]

export const CATEGORIE_ENTRATE = [
  'STIPENDIO G','STIPENDIO F','ASSEGNO UNICO','BONUS NIDO',
  'RIMBORSI','INTERESSI','VENDITA TITOLI'
]
export const CATEGORIE_INVESTIMENTI = ['INVESTIMENTI']
export const CATEGORIE_USCITE = [
  'MUTUO','SPESA','TASSE','SPESE BANCA','AUTO','TRASPORTI','CONDOMINIO','BABY',
  'BOLLETTE','INTERNET&CELL','SALUTE','RISTORANTI','TEMPO LIBERO','CASA',
  'ABBIGLIAMENTO','FORMAZIONE','SPORT','AMAZON & CO','VACANZE','ASSICURAZIONE',
  'CARTA PREP BPER'
]

// Restituisce lo stato "attuale" di un asset: usa i campi aggiornati
// dall'app se presenti, altrimenti ricade sui valori di anagrafica del foglio.
export function statoAttuale(a: AssetPortafoglio): { quantita: number; prezzoCarico: number } {
  return {
    quantita: a.quantita_attuale ?? a.quantita,
    prezzoCarico: a.prezzo_carico_attuale ?? a.prezzo_acquisto,
  }
}

// Piano di accumulo: asset inclusi, con quota di riserva e modalità di ripartizione tra le soglie
export interface AccumuloAsset {
  id?: string
  user_id?: string
  portafoglio_id: string
  attivo: boolean
  quota_pct: number | null // null = quota uguale tra gli asset del piano
  distribuzione: 'uguale' | 'crescente' | 'manuale'
}

// Una tranche = una soglia di ribasso dal massimo con il suo peso sulla quota dell'asset
export interface AccumuloTranche {
  id?: string
  user_id?: string
  portafoglio_id: string
  soglia_pct: number // 10 = -10% dal massimo
  peso_pct: number
  in_breach?: boolean
  ultima_notifica_at?: string | null
  // Memoria degli avvisi: quante volte è scattata (dopo riarmo) e massimo di riferimento all'ultimo avviso
  attivazioni?: number | null
  massimo_ultimo_avviso?: number | null
  prezzo_ultimo_avviso?: number | null
}
