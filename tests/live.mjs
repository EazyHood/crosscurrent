// Explicitly requested smoke test. No key, cache files or raw market output.
import { loadReport } from '../docs/sources.mjs';
import { report } from '../docs/core.mjs';
import assert from 'node:assert/strict';
const data = await loadReport({ notify: (message) => console.log(message) });
console.log('SOL source time UTC', new Date(data.time).toISOString());
console.log(
  'listed / linked / stable list / partial chunks',
  data.total,
  data.input.length,
  data.tagged,
  data.failures,
);
console.log('excluded', data.exclusions);
console.log(
  'orientation',
  data.input.filter((t) => t.pool?.which === 'base').length,
  data.input.filter((t) => t.pool?.which === 'quote').length,
);
for (const w of ['7d', '24h'])
  for (const stable of [true, false])
    for (const level of ['all', 'active', 'deep']) {
      const s = report(data, w, stable, level);
      console.log(w, stable ? 'incl' : 'excl', level, s.flips, '/', s.n, 'unknown', s.unknown);
      assert.equal(
        Object.values(s.counts).reduce((a, b) => a + b),
        s.n,
      );
      assert.equal(
        s.n + s.excluded + s.missing + s.muted + Object.values(data.exclusions).reduce((a, b) => a + b),
        data.total,
      );
      assert.equal(s.counts.rescued * s.counts.lost, 0);
      for (let k = 1; k < s.n; k++) assert(s.retained[k - 1].s >= s.retained[k].s);
    }
assert(
  data.input.some((t) => t.pool),
  'No pool records could be verified. Check the network or schema.',
);
