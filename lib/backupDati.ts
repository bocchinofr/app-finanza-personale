// Backup completo dei dati dell'utente: esporta in JSON e in Excel (un foglio per tabella).
// Legge solo le righe dell'utente loggato (filtro user_id, più RLS). Nessun ripristino per ora.
import { createClient } from '@/lib/supabase'

type Db = ReturnType<typeof createClient>

export const TABELLE_BACKUP = [
  'profili', 'conto_flags', 'stress_credito_settings',
  'liquidita', 'movimenti', 'fondo_pensione', 'interessi_storico',
  'storico_annuale', 'patrimonio_storico', 'fire_snapshot',
  'portafoglio', 'portafoglio_storico', 'regole_riconciliazione',
  'accumulo_asset', 'accumulo_tranche', 'alert_soglie', 'etf_composizione',
] as const

type Riga = Record<string, unknown>

export interface BackupDati {
  meta: { esportatoIl: string; email: string; tabelle: Record<string, number>; errori: Record<string, string> }
  dati: Record<string, Riga[]>
}

const PAGINA = 1000

async function leggiTabella(db: Db, tabella: string, userId: string): Promise<Riga[]> {
  const righe: Riga[] = []
  for (let da = 0; ; da += PAGINA) {
    const { data, error } = await db.from(tabella).select('*').eq('user_id', userId).range(da, da + PAGINA - 1)
    if (error) throw new Error(error.message)
    righe.push(...((data ?? []) as Riga[]))
    if (!data || data.length < PAGINA) break
  }
  return righe
}

export async function raccogliBackup(db: Db): Promise<BackupDati> {
  const { data: { user } } = await db.auth.getUser()
  if (!user) throw new Error('Non autenticato')

  const dati: Record<string, Riga[]> = {}
  const conteggi: Record<string, number> = {}
  const errori: Record<string, string> = {}

  const esiti = await Promise.allSettled(TABELLE_BACKUP.map(t => leggiTabella(db, t, user.id)))
  esiti.forEach((e, i) => {
    const t = TABELLE_BACKUP[i]
    if (e.status === 'fulfilled') { dati[t] = e.value; conteggi[t] = e.value.length }
    else { errori[t] = e.reason instanceof Error ? e.reason.message : String(e.reason) }
  })

  return {
    meta: { esportatoIl: new Date().toISOString(), email: user.email ?? '', tabelle: conteggi, errori },
    dati,
  }
}

function nomeFile(ext: string) {
  return `backup-finanza-${new Date().toISOString().slice(0, 10)}.${ext}`
}

function scarica(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function scaricaJson(b: BackupDati) {
  scarica(new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' }), nomeFile('json'))
}

export async function scaricaExcel(b: BackupDati) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.created = new Date()

  const info = wb.addWorksheet('Info')
  info.addRow(['Backup dati', b.meta.esportatoIl])
  info.addRow(['Account', b.meta.email])
  info.addRow([])
  info.addRow(['Tabella', 'Righe'])
  info.getRow(4).font = { bold: true }
  Object.entries(b.meta.tabelle).forEach(([t, n]) => info.addRow([t, n]))
  Object.entries(b.meta.errori).forEach(([t, e]) => info.addRow([t, `ERRORE: ${e}`]))
  info.columns = [{ width: 28 }, { width: 40 }]

  for (const [tabella, righe] of Object.entries(b.dati)) {
    const ws = wb.addWorksheet(tabella.slice(0, 31))
    const colonne = [...new Set(righe.flatMap(r => Object.keys(r)))]
    if (colonne.length === 0) { ws.addRow(['(nessun dato)']); continue }
    ws.addRow(colonne)
    ws.getRow(1).font = { bold: true }
    ws.views = [{ state: 'frozen', ySplit: 1 }]
    for (const r of righe) {
      ws.addRow(colonne.map(c => {
        const v = r[c]
        if (v === null || v === undefined) return null
        return typeof v === 'object' ? JSON.stringify(v) : (v as string | number | boolean)
      }))
    }
    ws.columns = colonne.map(c => ({ width: Math.min(40, Math.max(12, c.length + 2)) }))
  }

  const buf = await wb.xlsx.writeBuffer()
  scarica(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    nomeFile('xlsx'),
  )
}
