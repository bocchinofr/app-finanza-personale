export interface QuoteData {
  /** Sempre in EUR (convertito se lo strumento è quotato in altra valuta) */
  price: number
  high52: number | null
  changeFromHigh: number | null
  monthAgoClose: number | null
  changeFromMonth: number | null
}

// Cambio EUR→valuta (es. EURUSD=X = USD per 1 EUR), con cache breve per non rifare la chiamata per ogni ticker
const fxCache = new Map<string, { rate: number; at: number }>()

async function fetchFxPerEur(valuta: string): Promise<number | null> {
  const hit = fxCache.get(valuta)
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.rate
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/EUR${valuta}=X?interval=1d&range=5d`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    )
    if (!res.ok) return null
    const rate: number | undefined = (await res.json())?.chart?.result?.[0]?.meta?.regularMarketPrice
    if (!rate) return null
    fxCache.set(valuta, { rate, at: Date.now() })
    return rate
  } catch {
    return null
  }
}

export async function fetchQuote(ticker: string): Promise<QuoteData | null> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=1y`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    )
    if (!res.ok) return null
    const json = await res.json()
    const result = json?.chart?.result?.[0]
    if (!result) return null

    const meta = result.meta
    const price: number | undefined = meta?.regularMarketPrice
    if (!price) return null
    const high52: number | null = meta?.fiftyTwoWeekHigh ?? null

    // Trova la chiusura più vicina a ~30 giorni fa per il confronto mensile
    const timestamps: number[] = result.timestamp ?? []
    const closes: number[] = result.indicators?.quote?.[0]?.close ?? []
    let monthAgoClose: number | null = null
    if (timestamps.length && closes.length) {
      const targetTs = Date.now() / 1000 - 30 * 24 * 3600
      let bestIdx = -1
      let bestDiff = Infinity
      for (let i = 0; i < timestamps.length; i++) {
        if (closes[i] == null) continue
        const diff = Math.abs(timestamps[i] - targetTs)
        if (diff < bestDiff) {
          bestDiff = diff
          bestIdx = i
        }
      }
      if (bestIdx >= 0) monthAgoClose = closes[bestIdx]
    }

    // Le variazioni % si calcolano nella valuta di quotazione (invariate dal cambio)
    const changeFromHigh = high52 ? ((price - high52) / high52) * 100 : null
    const changeFromMonth = monthAgoClose ? ((price - monthAgoClose) / monthAgoClose) * 100 : null

    // Conversione in EUR: l'app ragiona in euro (carico, valore, plus/minus)
    const valutaRaw: string = meta?.currency ?? 'EUR'
    const pence = valutaRaw === 'GBp' || valutaRaw === 'GBX'
    const valuta = pence ? 'GBP' : valutaRaw.toUpperCase()
    if (valuta !== 'EUR') {
      const fx = await fetchFxPerEur(valuta)
      if (!fx) return null // meglio nessun prezzo che un prezzo in valuta sbagliata
      const conv = (v: number | null) => (v == null ? null : (pence ? v / 100 : v) / fx)
      return { price: conv(price)!, high52: conv(high52), changeFromHigh, monthAgoClose: conv(monthAgoClose), changeFromMonth }
    }

    return { price, high52, changeFromHigh, monthAgoClose, changeFromMonth }
  } catch {
    return null
  }
}
