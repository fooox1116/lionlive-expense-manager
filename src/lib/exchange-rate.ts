const CACHE_TTL = 3600000; // 1 hour in milliseconds

interface CacheEntry {
  rate: number;
  timestamp: number;
}

const rateCache: Map<string, CacheEntry> = new Map();

function getCacheKey(from: string, to: string): string {
  return `${from.toUpperCase()}_${to.toUpperCase()}`;
}

export async function getExchangeRate(
  fromCurrency: string,
  toCurrency: string = "USD"
): Promise<number> {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();

  if (from === to) {
    return 1;
  }

  // Check cache
  const cacheKey = getCacheKey(from, to);
  const cached = rateCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.rate;
  }

  const apiKey = process.env.EXCHANGE_RATE_API_KEY;

  try {
    let rate: number;

    if (apiKey) {
      // Use ExchangeRate-API with key
      const url = `https://v6.exchangerate-api.com/v6/${apiKey}/pair/${from}/${to}`;
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`ExchangeRate-API responded with status ${response.status}`);
      }

      const data = await response.json();

      if (data.result !== "success") {
        throw new Error(
          `ExchangeRate-API error: ${data["error-type"] ?? "unknown error"}`
        );
      }

      rate = data.conversion_rate;
    } else {
      // Fallback: free API (no key needed)
      const url = `https://open.er-api.com/v6/latest/${from}`;
      const response = await fetch(url);

      if (!response.ok) {
        throw new Error(`open.er-api responded with status ${response.status}`);
      }

      const data = await response.json();

      if (data.result !== "success") {
        throw new Error("open.er-api error: request was not successful");
      }

      const rates: Record<string, number> = data.rates;
      if (!(to in rates)) {
        throw new Error(`Currency ${to} not found in response`);
      }

      rate = rates[to];
    }

    // Cache the result
    rateCache.set(cacheKey, { rate, timestamp: Date.now() });

    return rate;
  } catch (error) {
    console.error(
      "Failed to fetch exchange rate:",
      error instanceof Error ? error.message : error
    );
    // Return 0 so the user can enter the rate manually
    return 0;
  }
}

export async function convertToUSD(
  amount: number,
  currency: string
): Promise<number> {
  const rate = await getExchangeRate(currency, "USD");
  if (rate === 0) {
    return 0;
  }
  return Math.round(amount * rate * 100) / 100;
}

export async function getSupportedCurrencies(): Promise<string[]> {
  return [
    "USD",
    "COP",
    "HKD",
    "CNY",
    "EUR",
    "GBP",
    "JPY",
    "KRW",
    "MXN",
    "BRL",
    "ARS",
    "PEN",
    "CLP",
  ];
}
