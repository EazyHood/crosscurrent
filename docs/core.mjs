/** Pure reporting functions. Percentages are in percentage points throughout. */
export const MUTE = 0.1;
export const SKEW = 3 * 60_000;
export const MAX_AGE = 20 * 60_000;
export const NATIVE = 'So11111111111111111111111111111111111111112';
export const WINDOWS = ['24h', '7d'];
export const SCREENS = Object.freeze({
  all: { name: 'All assets', reserve: 0, volume: 0 },
  active: { name: 'Active', reserve: 100000, volume: 50000 },
  deep: { name: 'Deep', reserve: 1000000, volume: 250000 },
});
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const finite = Number.isFinite;
const record = (value) => value && typeof value === 'object' && !Array.isArray(value);
export function isPublicKey(key) {
  if (typeof key !== 'string' || key.length < 32 || key.length > 44) return false;
  let n = 0n;
  for (const ch of key) {
    const digit = ALPHABET.indexOf(ch);
    if (digit < 0) return false;
    n = n * 58n + BigInt(digit);
  }
  const zeroes = key.match(/^1*/)[0].length;
  return zeroes + (n === 0n ? 0 : Math.ceil(n.toString(2).length / 8)) === 32;
}
export const amount = (x) => {
  if (typeof x !== 'number' && (typeof x !== 'string' || !/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(x)))
    return null;
  const n = Number(x);
  return finite(n) && n >= 0 ? n : null;
};
function validReturn(value) {
  return finite(value) && value >= -100;
}
export function relative(usd, sol) {
  if (!validReturn(usd) || !validReturn(sol) || sol <= -100) return null;
  // Equivalent to compounding the two gross returns and undoing the SOL leg.
  const r = (100 * (usd - sol)) / (100 + sol);
  return finite(r) ? r : null;
}
export const side = (r) => (!finite(r) ? null : r > MUTE + 1e-10 ? 1 : r < -MUTE - 1e-10 ? -1 : 0);
export const group = (u, s) => {
  const a = side(u),
    b = side(s);
  if (a === null || b === null) return null;
  if (!a || !b) return 'flat';
  return a === b ? (a > 0 ? 'bothUp' : 'bothDown') : a > 0 ? 'lost' : 'rescued';
};
export const changed = (a) => a.kind === 'rescued' || a.kind === 'lost';
export function parseDate(iso) {
  if (
    typeof iso !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(iso)
  )
    return NaN;
  return Date.parse(iso);
}
function pct(row, window) {
  const x = row['price_change_percentage_' + window + '_in_currency'];
  return validReturn(x) ? x : null;
}
function uniqueMap(rows, key) {
  const out = new Map();
  for (const o of rows) {
    const k = key(o);
    if (k) out.set(k, out.has(k) ? null : o);
  }
  return out;
}
function label(v, n) {
  // Keep display values short and strip direction-changing controls.
  return (typeof v === 'string' ? v : '')
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .slice(0, n);
}
export function selectMarkets(markets, directory, stable, now = Date.now()) {
  if (!Array.isArray(markets) || !Array.isArray(directory) || !directory.length || !markets.length)
    throw Error('format');
  const quotes = markets.slice(0, 100);
  const byId = uniqueMap(quotes, (x) => x?.id);
  const ref = byId.get('solana');
  if (!ref) throw Error('reference');
  const time = parseDate(ref.last_updated);
  if (!finite(time) || time > now + SKEW || now - time > MAX_AGE) throw Error('stale');
  const ids = uniqueMap(directory, (x) => byId.has(x?.id) && x.id);
  const addr = (x) => ids.get(x?.id)?.platforms?.solana;
  const mints = uniqueMap(quotes, addr);
  const haveStable =
    Array.isArray(stable) && stable.length > 0 && stable.every((s) => typeof s?.id === 'string' && s.id);
  const stables = new Set(haveStable ? stable.slice(0, 250).map((x) => x.id) : []);
  const exclusions = { reference: 0, identity: 0, mint: 0, duplicate: 0, clock: 0 };
  const input = [];
  for (const quote of quotes) {
    if (quote === ref || quote?.id === 'wrapped-solana' || addr(quote) === NATIVE) {
      exclusions.reference++;
      continue;
    }
    const id = quote?.id;
    const symbol = label(quote?.symbol, 18).toUpperCase();
    const name = label(quote?.name, 56);
    if (typeof id !== 'string' || !id || byId.get(id) !== quote || !symbol || !name || !ids.get(id)) {
      exclusions.identity++;
      continue;
    }
    const mint = addr(quote);
    if (!isPublicKey(mint)) {
      exclusions.mint++;
      continue;
    }
    if (!mints.get(mint)) {
      exclusions.duplicate++;
      continue;
    }
    const updated = parseDate(quote.last_updated);
    if (
      !finite(updated) ||
      Math.abs(time - updated) > SKEW ||
      updated > now + SKEW ||
      now - updated > MAX_AGE
    ) {
      exclusions.clock++;
      continue;
    }
    input.push({
      id,
      symbol,
      name,
      mint,
      stable: haveStable ? stables.has(id) : null,
      updated,
      usd: { '24h': pct(quote, '24h'), '7d': pct(quote, '7d') },
    });
  }
  if (!input.length) throw Error('empty');
  const sol = Object.fromEntries(WINDOWS.map((w) => [w, pct(ref, w)]));
  if (!WINDOWS.some((w) => sol[w] > -100 && sol[w] !== null && input.some((t) => t.usd[w] !== null)))
    throw Error('reference');
  return { time, sol, input, total: quotes.length, tagged: haveStable, exclusions };
}
export function readPools(response, requested) {
  if (!record(response) || !Array.isArray(response.data)) throw Error('pools');
  const tokens = uniqueMap(
    response.data.filter((t) => t?.type === 'token'),
    (t) => t?.id,
  );
  const pools = uniqueMap(
    Array.isArray(response.included) ? response.included.filter((p) => p?.type === 'pool') : [],
    (p) => p?.id,
  );
  const out = new Map();
  for (const mint of requested) {
    if (!isPublicKey(mint)) continue;
    const key = 'solana_' + mint,
      token = tokens.get(key);
    if (token?.attributes?.address !== mint) continue;
    const first = token?.relationships?.top_pools?.data?.[0];
    if (first?.type !== 'pool' || typeof first?.id !== 'string') continue;
    const p = pools.get(first.id);
    const a = p?.attributes;
    if (!isPublicKey(a?.address) || 'solana_' + a.address !== first.id) continue;
    const base = p?.relationships?.base_token?.data;
    const quote = p?.relationships?.quote_token?.data;
    if (base?.type !== 'token' || quote?.type !== 'token' || base.id === quote.id) continue;
    const which = base.id === key ? 'base' : quote.id === key ? 'quote' : null;
    if (!which) continue;
    const counter = (which === 'base' ? quote : base).id;
    if (typeof counter !== 'string' || !counter.startsWith('solana_') || !isPublicKey(counter.slice(7)))
      continue;
    const volume = amount(a.volume_usd?.h24),
      reserve = amount(a.reserve_in_usd);
    if (volume === null || reserve === null) continue;
    out.set(mint, {
      address: a.address,
      which,
      volume,
      reserve,
      name: label(a.name, 52) || 'Solana pool',
      dex: label(p.relationships?.dex?.data?.id, 36),
    });
  }
  return out;
}
export function observe(base, pools, extra = {}) {
  return {
    ...base,
    ...extra,
    input: base.input.map((t) => ({ ...t, pool: pools.get(t.mint) ?? null })),
  };
}
export function testPool(pool, level) {
  if (level === 'all') return true;
  if (!pool) return null;
  const threshold = SCREENS[level];
  if (!threshold) throw Error('screen');
  return pool.volume >= threshold.volume && pool.reserve >= threshold.reserve;
}
export function slice(data, window, includeStable = true) {
  if (!WINDOWS.includes(window)) throw Error('window');
  const reference = data.sol[window];
  let missing = 0,
    muted = 0;
  const rows = [];
  for (const token of data.input) {
    const usd = token.usd[window],
      sol = relative(usd, reference);
    if (sol === null) {
      missing++;
      continue;
    }
    if (!includeStable && token.stable === true) {
      muted++;
      continue;
    }
    rows.push({ ...token, u: usd, s: sol, kind: group(usd, sol) });
  }
  rows.sort((a, b) => b.u - a.u || a.id.localeCompare(b.id, 'en'));
  return { window, reference, rows, muted, missing };
}
export function report(data, window = '7d', includeStable = true, level = 'all') {
  if (!Object.hasOwn(SCREENS, level)) throw Error('screen');
  const base = slice(data, window, includeStable);
  const known = base.rows.filter((t) => t.pool);
  const unknown = base.rows.filter((t) => !t.pool);
  const kept = base.rows.filter((t) => testPool(t.pool, level) === true);
  const count = (key) => kept.filter((t) => t.kind === key).length;
  const counts = Object.fromEntries(
    ['bothUp', 'bothDown', 'rescued', 'lost', 'flat'].map((k) => [k, count(k)]),
  );
  const flips = counts.rescued + counts.lost;
  const n = kept.length;
  const fromFlat = kept.filter((t) => side(t.u) === 0 && side(t.s) === 1).length;
  const intoFlat = kept.filter((t) => side(t.u) === 1 && side(t.s) === 0).length;
  const absentSwitches = unknown.filter(changed).length;
  const excluded = base.rows.length - n;
  const lower = level === 'all' ? flips / n : flips / (n + unknown.length - absentSwitches);
  const upper = level === 'all' ? flips / n : (flips + absentSwitches) / (n + absentSwitches);
  return {
    ...base,
    counts,
    flips,
    n,
    fromFlat,
    intoFlat,
    level,
    includeStable,
    excluded,
    known: known.length,
    unknown: unknown.length,
    absentSwitches,
    bounds: [finite(lower) ? lower : null, finite(upper) ? upper : null],
    usdUp: kept.filter((t) => side(t.u) === 1).length,
    solUp: kept.filter((t) => side(t.s) === 1).length,
    retained: kept,
    allSwitches: base.rows.filter(changed).length,
    uniquePools: new Set(kept.filter((x) => x.pool).map((t) => t.pool.address)).size,
  };
}
