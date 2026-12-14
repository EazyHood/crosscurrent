import { selectMarkets, readPools, observe, MAX_AGE } from './core.mjs';

export const markets =
  'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=24h%2C7d';
export const directory = 'https://api.coingecko.com/api/v3/coins/list?include_platform=true';
export const stablecoins =
  'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&category=stablecoins&order=market_cap_desc&per_page=250&page=1&sparkline=false';
export const tokenURL = (mints) =>
  'https://api.geckoterminal.com/api/v2/networks/solana/tokens/multi/' +
  mints.join(',') +
  '?include=top_pools';

async function request(url, signal) {
  const timeout = AbortSignal.timeout(19000);
  let res;
  try {
    res = await fetch(url, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { Accept: 'application/json' },
    });
  } catch (error) {
    if (signal?.aborted) throw Error('cancelled');
    throw Error(timeout.aborted ? 'timeout' : 'network');
  }
  if (res.status === 429) throw Error('limit');
  if (!res.ok) throw Error('network');
  try {
    return await res.json();
  } catch {
    throw Error('format');
  }
}

export async function loadReport({ signal, notify = () => {}, read = request, clock = Date.now } = {}) {
  notify('Reading the Solana market and its mint directory', 0);
  const [prices, coins] = await Promise.all([read(markets, signal), read(directory, signal)]);
  if (signal?.aborted) throw Error('cancelled');
  notify('Checking the stablecoin list', 1);
  const listed = await read(stablecoins, signal).catch(() => null);
  if (signal?.aborted) throw Error('cancelled');
  const selected = selectMarkets(prices, coins, listed, clock());
  const pools = new Map();
  const chunks = [];
  for (let i = 0; i < selected.input.length; i += 25)
    chunks.push(selected.input.slice(i, i + 25).map((t) => t.mint));
  let failures = 0;
  const queried = clock();
  // Stay under the public multi-token limit. Stop on rate limits. No retries.
  for (const [i, mints] of chunks.entries()) {
    if (signal?.aborted) throw Error('cancelled');
    notify('Checking Solana pools · ' + (i + 1) + ' of ' + chunks.length, 2 + i);
    try {
      const blob = await read(tokenURL(mints), signal);
      const parsed = readPools(blob, mints);
      for (const [address, record] of parsed) pools.set(address, record);
    } catch (error) {
      if (signal?.aborted) throw Error('cancelled');
      if (error.message === 'limit') {
        failures += chunks.length - i;
        break;
      }
      failures++;
    }
  }
  const received = clock();
  if (signal?.aborted) throw Error('cancelled');
  if (received - selected.time > MAX_AGE) throw Error('stale');
  return observe(selected, pools, { queried, received, failures, chunks: chunks.length });
}
