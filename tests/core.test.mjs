import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NATIVE,
  SCREENS,
  MAX_AGE,
  SKEW,
  isPublicKey,
  relative,
  group,
  side,
  amount,
  selectMarkets,
  readPools,
  report,
  observe,
  testPool,
} from '../docs/core.mjs';
import { loadReport, markets, directory, stablecoins } from '../docs/sources.mjs';

const now = Date.UTC(2026, 11, 14, 13);
const stamp = (delta = 0) => new Date(now + delta).toISOString();
const key = (n) => '1'.repeat(31) + '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[n];
const coin = (id, r7, r24, offset = 0) => ({
  id,
  symbol: 'same',
  name: id,
  price_change_percentage_7d_in_currency: r7,
  price_change_percentage_24h_in_currency: r24,
  last_updated: stamp(offset),
});
const quotes = [
  coin('solana', -5, 4),
  coin('east', -3, 2),
  coin('west', -1, 7),
  coin('port', -14, -1),
  coin('bay', 7, 0),
  coin('harbor', 0, null),
  coin('north', -2, 1),
  coin('south', null, -1),
];
const list = quotes.map((q, i) => ({ id: q.id, platforms: { solana: i ? key(i) : '' } }));
const tags = [{ id: 'north' }];
const sample = () => selectMarkets(quotes, list, tags, now);
const ref = (type, n) => ({ type, id: 'solana_' + key(n) });
function pair(orientation = 'base') {
  const a = ref('token', 1),
    b = ref('token', 2),
    p = ref('pool', 7);
  const t = { ...a, attributes: { address: key(1) }, relationships: { top_pools: { data: [p] } } };
  const pool = {
    ...p,
    attributes: {
      address: key(7),
      name: 'east / west',
      volume_usd: { h24: '50000' },
      reserve_in_usd: '100000',
    },
    relationships: {
      base_token: { data: orientation === 'base' ? a : b },
      quote_token: { data: orientation === 'base' ? b : a },
    },
  };
  return { data: [t], included: [pool] };
}
const annotated = () => observe(sample(), readPools(pair(), [key(1)]));

test('Solana mint structure decodes to exactly 32 bytes', () => {
  assert(isPublicKey(key(1)));
  assert(isPublicKey(NATIVE));
  for (const bad of [
    undefined,
    null,
    '',
    '0'.repeat(32),
    's'.repeat(32),
    key(1) + 'X'.repeat(10),
    '1'.repeat(35),
  ])
    assert(!isPublicKey(bad));
});
test('division is compounded rather than a subtraction of percentages', () => {
  assert.equal(relative(10, 25), -12);
  assert.equal(relative(-20, -50), 60);
  assert.equal(relative(-100, 2), -100);
  assert(Math.abs(relative(-2, -5) - 3.1578947368421053) < 1e-9);
});
test('unavailable metrics never become flat or zero', () => {
  for (const value of [null, undefined, '', false, NaN, Infinity, -101, '0']) {
    assert.equal(relative(value, 2), null);
    assert.equal(relative(2, value), null);
  }
  assert.equal(relative(1, -100), null);
});
test('neutral boundaries are inclusive', () => {
  assert.equal(side(0.1), 0);
  assert.equal(side(-0.1), 0);
  assert.equal(side(null), null);
  assert.equal(group(0, -5), 'flat');
  assert.equal(group(0.101, -0.101), 'lost');
  assert.equal(group(-0.101, 0.101), 'rescued');
});
test('changing a common base preserves ranking over a wide domain', () => {
  for (let b = -97; b < 120; b += 3)
    for (let r = -99; r < 152; r += 0.7) {
      assert(relative(r + 0.05, b) > relative(r, b));
      assert(Math.abs((1 + relative(r, b) / 100) * (1 + b / 100) - (1 + r / 100)) < 1e-10);
      if (group(r, relative(r, b)) === 'lost') assert(b > 0);
      if (group(r, relative(r, b)) === 'rescued') assert(b < 0);
    }
});
test('asset IDs drive the join despite identical ticker symbols', () => {
  const sel = sample();
  assert.equal(sel.input.length, 7);
  assert(sel.input[5].stable);
  assert(!sel.input[0].stable);
  assert.equal(sel.input[0].mint, key(1));
});
test('wrapped SOL and native mint aliases are never counted', () => {
  const sel = selectMarkets(
    [...quotes, coin('wrapped-solana', -1, 2), coin('proxy', 1, 3)],
    [...list, { id: 'proxy', platforms: { solana: NATIVE } }],
    [],
    now,
  );
  assert.equal(sel.exclusions.reference, 3);
  assert.equal(sel.input.length, 7);
  assert.equal(sel.tagged, false);
});
test('ambiguous mint and duplicate ticker row IDs cannot vote twice', () => {
  const dirs = structuredClone(list);
  dirs[1].platforms.solana = key(2);
  const sel = selectMarkets(quotes, dirs, null, now);
  assert.equal(sel.exclusions.duplicate, 2);
  const twice = selectMarkets([...quotes, quotes[3]], list, null, now);
  assert.equal(twice.exclusions.identity, 2);
  assert.equal(report(observe(twice, new Map())).missing, 1);
});
test('a stale or absent denominator blocks the report', () => {
  for (const ex of [
    quotes.slice(1),
    [...quotes, quotes[0]],
    [coin('solana', -5, 2, -MAX_AGE - 1), ...quotes.slice(1)],
  ])
    assert.throws(() => selectMarkets(ex, list, tags, now), /reference|stale/);
});
test('clock gate excludes a misaligned row and preserves the allowed boundary', () => {
  const q = structuredClone(quotes);
  q[1].last_updated = stamp(-SKEW - 1);
  q[2].last_updated = stamp(-SKEW);
  assert.equal(selectMarkets(q, list, tags, now).exclusions.clock, 1);
});
test('reported groups partition each window and the audit balances', () => {
  for (const w of ['7d', '24h'])
    for (const level in SCREENS)
      for (const stable of [false, true]) {
        const x = annotated(),
          r = report(x, w, stable, level);
        assert.equal(
          Object.values(r.counts).reduce((a, b) => a + b),
          r.n,
        );
        assert.equal(r.n + r.missing + r.muted + r.excluded + 1, x.total);
        assert(r.unknown === r.rows.filter((t) => t.pool === null).length);
      }
});
test('a negative SOL move can rescue an asset while a positive one can reverse it', () => {
  const week = report(annotated());
  assert.equal(week.flips, 3);
  assert.equal(week.counts.rescued, 3);
  assert.equal(week.n, 6);
  assert.equal(week.counts.bothUp, 1);
  assert.equal(week.counts.flat, 1);
  const day = report(annotated(), '24h');
  assert.equal(day.flips, 2);
  assert.equal(day.counts.lost, 2);
});
test('removing listed stablecoins changes both numerator and denominator', () => {
  const r = report(annotated(), '7d', false);
  assert.equal(r.flips, 2);
  assert.equal(r.n, 5);
  assert.equal(r.muted, 1);
});
test('pool floor checks both fields, never treats a missing measurement as zero', () => {
  for (const q of [undefined, null, false, '', NaN, '1,000', '1.5x', '+3', '0x11', -1])
    assert.equal(amount(q), null);
  assert.equal(amount('0'), 0);
  assert.equal(amount('4.3e2'), 430);
  assert(testPool({ reserve: 100000, volume: 50000 }, 'active'));
  assert(!testPool({ reserve: 100000, volume: 49999 }, 'active'));
  assert(!testPool({ reserve: 99999, volume: 50000 }, 'active'));
  assert.equal(testPool(null, 'active'), null);
});
test('the linked mint can be on either side', () => {
  for (const side of ['base', 'quote']) {
    const p = readPools(pair(side), [key(1)]).get(key(1));
    assert.equal(p.which, side);
    assert.equal(p.reserve, 100000);
  }
});
test('mismatched mint, address, network, relationship or duplicate pool is rejected', () => {
  const changes = [
    (p) => (p.data[0].attributes.address = key(8)),
    (p) => (p.included[0].attributes.address = key(8)),
    (p) => (p.included[0].attributes.volume_usd.h24 = null),
    (p) => (p.included[0].relationships.base_token.data = ref('token', 8)),
    (p) => (p.included[0].relationships.quote_token.data.id = 'other_' + key(3)),
    (p) => p.included.push(p.included[0]),
    (p) => p.data.push(p.data[0]),
    (p) => delete p.included,
    (p) => delete p.data[0].relationships,
  ];
  for (const mutate of changes) {
    const obj = pair();
    mutate(obj);
    assert.equal(readPools(obj, [key(1)]).size, 0);
  }
});
test('falling back to a different pool would bias the screen', () => {
  const p = pair();
  p.data[0].relationships.top_pools.data.unshift(ref('pool', 5));
  assert(!readPools(p, [key(1)]).size);
});
test('shared pools count once in coverage metadata', () => {
  const p = pair();
  p.data.push({
    ...ref('token', 2),
    attributes: { address: key(2) },
    relationships: p.data[0].relationships,
  });
  const r = report(observe(sample(), readPools(p, [key(1), key(2)])), '7d', true, 'active');
  assert.equal(r.n, 2);
  assert.equal(r.uniquePools, 1);
  assert.equal(r.known, 2);
});
test('bounds match every possible outcome of the unknown pool screens', () => {
  const r = report(annotated(), '7d', true, 'active'),
    a = r.unknown,
    b = r.absentSwitches;
  const cases = [];
  for (let i = 0; i <= b; i++)
    for (let j = 0; j <= a - b; j++) cases.push((r.flips + i) / (r.n + i + j));
  assert.deepEqual(r.bounds, [Math.min(...cases), Math.max(...cases)]);
  assert.equal(report(annotated(), '7d', true, 'deep').n, 0);
});
test('a missing stablecoin list leaves untagged assets unknown', () => {
  const d = selectMarkets(quotes, list, null, now);
  assert.equal(d.tagged, false);
  assert(d.input.every((t) => t.stable === null));
});
const fake = (url) =>
  url === markets ? quotes : url === directory ? list : url === stablecoins ? tags : pair();
test('unavailable pools leave market analysis available and mark partial coverage', async () => {
  const data = await loadReport({
    read: async (u) => {
      if (u.includes('geckoterminal')) throw Error('limit');
      return fake(u);
    },
    clock: () => now,
  });
  assert.equal(data.failures, 1);
  assert.equal(report(data).known, 0);
  assert.equal(report(data).flips, 3);
});
test('a failed stablecoin request leaves other functionality available', async () => {
  const data = await loadReport({
    read: async (u) => {
      if (u === stablecoins) throw Error('limit');
      return fake(u);
    },
    clock: () => now,
  });
  assert(!data.tagged);
  assert.equal(report(data).known, 1);
});
test('a single action calls the feeds only once and reuses both windows', async () => {
  const calls = [];
  const data = await loadReport({
    read: async (u) => {
      calls.push(u);
      return fake(u);
    },
    clock: () => now,
  });
  for (let i = 0; i < 20; i++) report(data, i % 2 ? '7d' : '24h', i % 4 === 0, 'active');
  assert.equal(calls.length, 4);
  assert.equal(new Set(calls).size, 4);
});
test('a cancelled request cannot publish a stale report', async () => {
  const ctl = new AbortController();
  await assert.rejects(
    loadReport({
      read: async (u) => {
        ctl.abort();
        return fake(u);
      },
      clock: () => now,
      signal: ctl.signal,
    }),
    /cancelled/,
  );
});

test('the bridge explains every change in the number of positive assets', () => {
  for (const benchmark of [-35, -8, -0.13, 0, 0.07, 3, 45]) {
    const d = annotated();
    d.sol['7d'] = benchmark;
    for (const i of [true, false])
      for (const level of ['all', 'deep', 'active']) {
        const r = report(d, '7d', i, level);
        assert.equal(r.usdUp + r.counts.rescued - r.counts.lost + r.fromFlat - r.intoFlat, r.solUp);
        assert.equal(r.fromFlat * r.intoFlat, 0);
        assert.equal(r.counts.rescued * r.counts.lost, 0);
      }
  }
});
