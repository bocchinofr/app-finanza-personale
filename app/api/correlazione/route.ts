// app/api/correlazione/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { TICKER_VALIDO, nonAutorizzato, utenteCorrente } from '@/lib/apiAuth'

export const dynamic = 'force-dynamic'

const CAMBIO = 'EUR=X' // quanti euro vale un dollaro
const MIN_SETTIMANE = 30

// Ultima chiusura di ogni settimana (lunedì-domenica) su 2 anni.
// La base settimanale riduce il rumore dovuto agli orari di chiusura diversi.
async function chiusureSettimanali(ticker: string): Promise<Map<number, number> | null> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=2y`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    )
    if (!res.ok) return null
    const json = await res.json()
    const r = json?.chart?.result?.[0]
    const ts: number[] = r?.timestamp ?? []
    const cl: (number | null)[] = r?.indicators?.quote?.[0]?.close ?? []
    const out = new Map<number, number>()
    ts.forEach((t, i) => {
      const c = cl[i]
      if (c != null && c > 0) out.set(Math.floor((Math.floor(t / 86400) + 3) / 7), c)
    })
    return out
  } catch {
    return null
  }
}

function rendimenti(chiusure: Map<number, number>): Map<number, number> {
  const out = new Map<number, number>()
  for (const [sett, c] of chiusure) {
    const prima = chiusure.get(sett - 1)
    if (prima) out.set(sett, c / prima - 1)
  }
  return out
}

const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

// Regressione a due fattori: y = a + beta * principale + gamma * cambio
function regressione(y: Map<number, number>, x: Map<number, number>, f: Map<number, number>) {
  const righe: [number, number, number][] = []
  for (const [s, ry] of y) {
    const rx = x.get(s)
    const rf = f.get(s)
    if (rx !== undefined && rf !== undefined) righe.push([ry, rx, rf])
  }
  const n = righe.length
  if (n < MIN_SETTIMANE) return null
  const [my, mx, mf] = [0, 1, 2].map(i => media(righe.map(r => r[i])))
  let sxx = 0, sff = 0, sxf = 0, sxy = 0, sfy = 0, syy = 0
  for (const [ry, rx, rf] of righe) {
    const dy = ry - my, dx = rx - mx, df = rf - mf
    sxx += dx * dx; sff += df * df; sxf += dx * df
    sxy += dx * dy; sfy += df * dy; syy += dy * dy
  }
  const det = sxx * sff - sxf * sxf
  if (det <= sxx * sff * 1e-6 || syy === 0) return null
  const beta = (sff * sxy - sxf * sfy) / det
  const gamma = (sxx * sfy - sxf * sxy) / det
  const r2 = Math.max(0, Math.min(1, (beta * sxy + gamma * sfy) / syy))
  return { beta, gamma, r2, n }
}

// GET /api/correlazione?main=AAA&inverso=BBB&altri=CCC,DDD
export async function GET(req: NextRequest) {
  if (!(await utenteCorrente())) return nonAutorizzato()

  const principale = req.nextUrl.searchParams.get('main') ?? ''
  const inverso = req.nextUrl.searchParams.get('inverso') ?? ''
  if (!TICKER_VALIDO.test(principale) || !TICKER_VALIDO.test(inverso)) {
    return NextResponse.json({ error: 'Parametri mancanti o non validi' }, { status: 400 })
  }
  const altri = [...new Set((req.nextUrl.searchParams.get('altri') ?? '').split(','))]
    .filter(t => t !== principale && TICKER_VALIDO.test(t))
    .slice(0, 25)

  const [cMain, cInv, cFx, ...cAltri] = await Promise.all(
    [principale, inverso, CAMBIO, ...altri].map(chiusureSettimanali)
  )
  if (!cMain) return NextResponse.json({ error: `Storico non disponibile per ${principale}` }, { status: 404 })
  if (!cInv) return NextResponse.json({ error: `Strumento non trovato: ${inverso}` }, { status: 404 })
  if (!cFx) return NextResponse.json({ error: 'Cambio non disponibile, riprova' }, { status: 502 })

  const rMain = rendimenti(cMain)
  const rFx = rendimenti(cFx)
  const regInv = regressione(rendimenti(cInv), rMain, rFx)
  if (!regInv) return NextResponse.json({ error: 'Storico insufficiente per la coppia' }, { status: 422 })

  const v = [...rMain.values()]
  const m = media(v)
  const sigma = Math.sqrt((v.reduce((s, r) => s + (r - m) ** 2, 0) / (v.length - 1)) * 52)

  return NextResponse.json({
    inverso: regInv,
    sigma,
    altri: Object.fromEntries(altri.map((t, i) => {
      const c = cAltri[i]
      return [t, c ? regressione(rendimenti(c), rMain, rFx) : null]
    })),
  })
}
