import test from 'node:test';
import assert from 'node:assert/strict';
import { geometry, percent, description, finding } from '../docs/currents.mjs';
import { group, relative, report } from '../docs/core.mjs';
import { readFileSync } from 'node:fs';

test('every asset draws exactly one strand inside the chart, including all-flat and empty views', () => {
  for (const n of [0, 1, 30, 98, 100])
    for (const benchmark of [-40, 0, 40]) {
      const rows = Array.from({ length: n }, (_, i) => {
        const u = benchmark === 0 ? 0 : 50 - i,
          s = relative(u, benchmark);
        return { id: String(i), u, s, kind: group(u, s) };
      });
      const { ticks, lines } = geometry(rows);
      assert.equal(lines.length, n);
      assert.equal(new Set(lines.map((x) => x.row.id)).size, n);
      for (const t of [false, true])
        assert.equal(
          ticks.filter((p) => p.left === t).reduce((a, p) => a + p.n, 0),
          n,
        );
      for (const l of lines)
        assert(l.y1 >= 46 && l.y1 <= 366 && l.y2 >= 46 && l.y2 <= 366 && l.w >= 0.5);
    }
});
test('the comparison output includes collection time, denominator, attribution and filters', () => {
  const input = [
    {
      id: 'one',
      usd: { '7d': -2 },
      stable: false,
      pool: { address: 'synthetic', volume: 1000000, reserve: 5000000 },
    },
  ];
  const d = {
    input,
    time: Date.UTC(2026, 0, 1, 13),
    received: Date.UTC(2026, 0, 1, 13, 0, 33),
    sol: { '7d': -5 },
  };
  const r = report(d, '7d', false, 'deep');
  const s = finding(d, r);
  for (const keyword of [
    '1 of 1',
    '13:00:00 UTC',
    '13:00:33 UTC',
    'first 250',
    'Powered by Coingecko API',
    'On-chain data provided by GeckoTerminal',
    '$1,000,000',
    '$250,000',
    '7 days',
    'flat',
  ])
    assert(s.includes(keyword), keyword);
  assert(!s.includes('synthetic'));
  assert.equal(description({ ...r, n: 0 }), 'No assets met this screen.');
});
test('formatting is finite, with no signed zero', () => {
  assert.equal(percent(-0.00000012), '0.00%');
  assert.equal(percent(null), 'Unavailable');
  assert.equal(percent(4.77623, 4), '+4.7762%');
});
test('the UI has no missing or duplicate named elements and no tracking script', () => {
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../docs/app.mjs', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]);
  assert.equal(ids.length, new Set(ids).size);
  const used = [...js.matchAll(/(?:\$\(|on\()'([a-z-]+)'/g)].map((x) => x[1]);
  for (const x of used) assert(ids.includes(x), x);
  assert(!/<script[^>]+src="https?:/i.test(html));
  assert(!/localStorage|indexedDB|sendBeacon|document\.cookie|innerHTML/.test(js));
  assert(!html.includes('unsafe-inline'));
});
test('every static dependency in either page is included in the site directory', () => {
  for (const target of ['index.html', 'terms.html']) {
    const path = new URL('../docs/' + target, import.meta.url);
    const page = readFileSync(path, 'utf8');
    for (const [, attr] of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (attr.startsWith('#') || attr.startsWith('https://') || attr === './') continue;
      assert(readFileSync(new URL(attr, path)).length > 0);
    }
  }
});
