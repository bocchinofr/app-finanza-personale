import { NextRequest, NextResponse } from 'next/server'
import { fetchQuote, QuoteData } from '@/lib/fetchQuote'
import { TICKER_VALIDO, nonAutorizzato, utenteCorrente } from '@/lib/apiAuth'

export const dynamic = 'force-dynamic'

const MAX_TICKER = 40

export async function GET(req: NextRequest) {
  if (!(await utenteCorrente())) return nonAutorizzato()

  const tickersParam = req.nextUrl.searchParams.get('tickers')
  if (!tickersParam) {
    return NextResponse.json({ error: 'Missing tickers param' }, { status: 400 })
  }
  const tickers = [...new Set(tickersParam.split(',').map(t => t.trim()).filter(t => TICKER_VALIDO.test(t)))]
    .slice(0, MAX_TICKER)
  if (tickers.length === 0) {
    return NextResponse.json({ error: 'Ticker non validi' }, { status: 400 })
  }

  const entries = await Promise.all(
    tickers.map(async ticker => {
      const data = await fetchQuote(ticker)
      return [ticker, data] as const
    })
  )

  const result: Record<string, QuoteData> = {}
  for (const [ticker, data] of entries) {
    if (data) result[ticker] = data
  }

  return NextResponse.json(result)
}
