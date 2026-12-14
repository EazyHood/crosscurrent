import { relative, changed, report, SCREENS, MAX_AGE, side } from './core.mjs';
import { loadReport } from './sources.mjs';
import {
  drawChart,
  description,
  finding,
  graphic,
  percent,
  share,
  utc,
  unit,
  screenName,
} from './currents.mjs';

const $ = (id) => document.getElementById(id);
const all = (sel) => Array.from(document.querySelectorAll(sel));
const state = {
  data: null,
  window: '7d',
  include: true,
  level: 'all',
  subset: null,
  sort: 'switched',
  dir: 1,
  report: null,
};
let pending = null,
  lastRequest = 0,
  expiry = 0;
const phrases = {
  rescued: 'Down → up',
  lost: 'Up → down',
  bothUp: 'Up in both',
  bothDown: 'Down in both',
  flat: 'Near flat',
};
const shortUSD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});
const exactUSD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});
function tag(type, cls, text) {
  const element = document.createElement(type);
  if (cls) element.className = cls;
  if (text !== undefined) element.textContent = text;
  return element;
}
function link(label, url) {
  const el = tag('a', '', label);
  el.href = url;
  el.rel = 'noopener noreferrer';
  el.target = '_blank';
  return el;
}
function on(id, event, handler) {
  $(id).addEventListener(event, handler);
}
function showAt(id, message) {
  const item = $(id);
  item.hidden = !message;
  item.textContent = message;
}
function tell(message) {
  $('save-msg').textContent = message;
  clearTimeout(tell.timer);
  tell.timer = setTimeout(() => $('save-msg').replaceChildren(), 6200);
}
const shortDate = (t) => utc(t, true);
const color = (v) => (side(v) === 1 ? 'gain' : side(v) === -1 ? 'loss' : '');
const plainPct = (x) => (100 * x).toFixed(1) + '%';
const poolFloor = (k) =>
  k === 'all'
    ? 'All comparable assets, including those without a verified pool.'
    : 'Pool reserve ≥ ' +
      shortUSD.format(SCREENS[k].reserve) +
      ' and 24h volume ≥ ' +
      shortUSD.format(SCREENS[k].volume) +
      '. Missing pool measurements are excluded.';
function timeline() {
  const e = $('benchmark'),
    v = Number(e.value),
    s = relative(-2, v);
  $('solExample').textContent = percent(v);
  $('relExample').textContent = percent(s);
  $('relExample').className = color(s);
  $('math').textContent =
    '0.98 ÷ ' + (1 + v / 100).toFixed(4).replace(/0{1,2}$/, '') + ' − 1 = ' + percent(s);
  e.setAttribute('aria-valuetext', percent(v) + ' for SOL, asset ' + percent(s) + ' in SOL');
}
timeline();
on('benchmark', 'input', timeline);
const method = () => {
  $('method').showModal();
  $('method').scrollTop = 0;
};
for (const k of ['method-open', 'see-method', 'key']) on(k, 'click', method);
for (const btn of all('.close')) btn.addEventListener('click', () => btn.closest('dialog').close());
for (const modal of all('dialog'))
  modal.addEventListener('click', (e) => {
    const r = modal.getBoundingClientRect();
    if (
      e.target === modal &&
      (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    )
      modal.close();
  });
function progress(active) {
  for (const key of ['begin', 'refresh']) {
    $(key).disabled = active;
    $(key).setAttribute('aria-busy', String(active));
  }
}
function expiryCheck() {
  if (!state.data) return;
  if (Date.now() - state.data.received > 24 * 60 * 60 * 1000) {
    // Forget the report, including rendered values, after one day.
    location.reload();
    return;
  }
  if (Date.now() - state.data.time > MAX_AGE && !pending) {
    showAt(
      'live-status',
      'This edition is over 20 minutes old. Refresh for a new observation. Times below refer to the original report.' +
        (state.data.failures ? ' This report has partial pool coverage.' : ''),
    );
  }
}
async function start() {
  if (pending) return;
  const target = state.data ? 'live-status' : 'alert';
  const remaining = 90000 - (Date.now() - lastRequest);
  if (remaining > 0) {
    showAt(
      target,
      'Please wait ' +
        Math.ceil(remaining / 1000) +
        ' seconds before the next request. This protects the shared public data feeds.',
    );
    return;
  }
  const ctl = new AbortController();
  pending = ctl;
  lastRequest = Date.now();
  progress(true);
  const intro = !state.data;
  try {
    const data = await loadReport({ signal: ctl.signal, notify: (m) => showAt(target, m + '…') });
    const supported = ['7d', '24h'].filter((w) => report(data, w).n > 0);
    if (!supported.includes(state.window)) state.window = supported[0];
    if (!data.tagged) state.include = true;
    if (!data.input.some((x) => x.pool)) state.level = 'all';
    state.data = data;
    for (const t of all('[data-time]')) t.disabled = !supported.includes(t.dataset.time);
    const issues = [];
    if (!data.tagged) issues.push('Stablecoin list unavailable. Exclusion is disabled.');
    if (data.failures)
      issues.push(
        data.failures + ' of ' + data.chunks + ' pool requests failed. Unverified pools remain unknown.',
      );
    if (data.input.every((t) => !t.pool))
      issues.push('No pools could be verified. Only the market comparison is available.');
    if (supported.length < 2) issues.push('Only one window has comparable quotes.');
    showAt('alert', '');
    showAt('live-status', issues.join(' '));
    $('intro').hidden = true;
    $('live').hidden = false;
    $('stable').disabled = !data.tagged;
    clearTimeout(expiry);
    expiry = setTimeout(expiryCheck, 24 * 60 * 60 * 1000 + 500);
    update();
    if (intro) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      $('headline').focus({ preventScroll: true });
    }
  } catch (error) {
    const text =
      {
        limit: 'The public market feed is rate limited.',
        reference: 'A reliable SOL quote is missing.',
        empty: 'The feed did not contain verifiable Solana mints.',
        format: 'The market feed changed format.',
        network: 'Could not reach the market feed.',
        timeout: 'A provider took too long to respond.',
        stale: 'The SOL quote is stale. Please check the clock on this device.',
      }[error.message] || 'The report could not be calculated.';
    const box = $(target);
    box.hidden = false;
    box.textContent =
      text +
      ' ' +
      (intro
        ? 'Please try again in 90 seconds.'
        : 'The previous, dated report remains visible. Try again in 90 seconds.');
    const help = link(
      'See a recorded edition',
      'https://github.com/EazyHood/crosscurrent#recorded-edition',
    );
    box.append(' ', help);
  } finally {
    progress(false);
    pending = null;
  }
}
on('begin', 'click', start);
on('refresh', 'click', start);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) expiryCheck();
});
window.addEventListener('pageshow', expiryCheck);
window.addEventListener('pagehide', () => pending?.abort());
setInterval(expiryCheck, 60000);
function poolFilter(level) {
  state.level = level;
  update();
}
for (const button of all('[data-time]'))
  button.addEventListener('click', () => {
    state.window = button.dataset.time;
    update();
  });
on('level', 'change', (e) => poolFilter(e.target.value));
on('stable', 'change', (e) => {
  state.include = !e.target.checked;
  update();
});

function story(r, d) {
  $('headline').replaceChildren();
  if (r.n) {
    $('headline').append(
      tag('span', 'fraction', r.flips + ' of ' + r.n),
      r.n === 1 ? ' asset ' : ' assets ',
      tag('em', '', 'switched sides.'),
    );
  } else $('headline').append('No assets ', tag('em', '', 'passed.'));
  const dir = r.counts.rescued
    ? 'fell in dollars but gained against SOL'
    : r.counts.lost
      ? 'rose in dollars but lost ground to SOL'
      : 'changed direction beyond the flat band';
  const intro = r.flips
    ? (r.flips === 1 ? 'One asset ' : 'They ') + dir + '.'
    : 'No asset crossed the ±0.10% neutral band.';
  $('lede').textContent = r.n
    ? intro +
      ' SOL moved ' +
      percent(r.reference) +
      ' in dollars over ' +
      unit(r.window) +
      '. ' +
      r.usdUp +
      ' assets were up in USD and ' +
      r.solUp +
      ' in SOL.'
    : 'Try a wider pool screen or include listed stablecoins. An empty set has no switch rate.';
  for (const id of ['export', 'copy-result']) $(id).disabled = !r.n;
  $('dated').textContent = 'Solana  /  ' + shortDate(d.time);
  $('condition').textContent = poolFloor(r.level) + ' Global price changes, ±0.10% flat band.';
  const reset = () => {
    $('cursor').textContent = r.n
      ? 'One line per asset. Select a strand or a name in the ledger.'
      : 'No matching assets for this screen.';
  };
  const see = (t) => {
    $('cursor').textContent =
      t.symbol +
      '   ·   USD ' +
      percent(t.u) +
      '   /   SOL ' +
      percent(t.s) +
      '    ·   ' +
      phrases[t.kind];
  };
  drawChart($('diagram'), r, see, reset, openSlip);
  reset();
}
function explain(r) {
  const target = $('bridge-sum');
  $('bridge').hidden = !r.n;
  if (!r.n) return;
  target.replaceChildren();
  const gap = r.solUp - r.usdUp;
  const fromChanges = r.counts.rescued - r.counts.lost;
  const fromNeutral = r.fromFlat - r.intoFlat;
  const absolute = Math.abs;
  const verb = gap > 0 ? 'more' : 'fewer';
  const headline = gap
    ? absolute(gap) + ' ' + verb + ' ' + (absolute(gap) === 1 ? 'riser' : 'risers') + ' in SOL.'
    : 'The same number rose in both units.';
  $('bridge-title').textContent = headline;
  const words =
    fromNeutral > 0
      ? 'moved from flat to up'
      : fromNeutral < 0
        ? 'moved from up to flat'
        : 'touched the flat band without changing the count';
  $('bridge-explain').textContent =
    fromNeutral && !fromChanges
      ? 'Every change in the rising count involved the flat band. All ' +
        absolute(fromNeutral) +
        ' ' +
        words +
        '. None went directly between down and up.'
      : fromNeutral
        ? 'Of that difference, ' +
          absolute(fromChanges) +
          ' crossed from ' +
          (gap > 0 ? 'down to up' : 'up to down') +
          '. The other ' +
          absolute(fromNeutral) +
          ' ' +
          words +
          '. A move through zero counts as a switch only if it clears the flat band on both sides.'
        : 'The ±0.10% band contributed zero net changes to the rising count in this view. Flat readings are still in the sample.';
  const ops = [
    ['USD risers', r.usdUp, '', (t) => side(t.u) === 1],
    ['Switches', absolute(fromChanges), fromChanges < 0 ? '−' : '+', changed],
    [
      fromNeutral < 0 ? 'Up to flat' : 'Flat to up',
      absolute(fromNeutral),
      fromNeutral < 0 ? '−' : '+',
      (t) => (fromNeutral < 0 ? side(t.s) === 0 && side(t.u) === 1 : side(t.u) === 0 && side(t.s) === 1),
    ],
    ['SOL risers', r.solUp, '=', (t) => side(t.s) === 1],
  ];
  for (const [name, n, sign, keep] of ops) {
    if (sign) target.append(tag('span', 'op', sign));
    const b = tag('button', 'term');
    b.type = 'button';
    b.disabled = !n;
    b.append(tag('strong', '', n), tag('small', '', name));
    b.setAttribute('aria-label', 'Show ' + n + ' ' + name + ' in the ledger');
    b.addEventListener('click', () => {
      state.subset = { name, keep };
      $('only').checked = false;
      $('search').value = '';
      state.sort = 'switched';
      writeLedger();
      $('remove-subset').focus({ preventScroll: true });
      $('ledger').scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    });
    target.append(b);
  }
}
function breakdown(r, d) {
  const folder = $('levels');
  folder.replaceChildren();
  const variants = Object.keys(SCREENS).map((l) => report(d, state.window, state.include, l));
  const unknown = r.unknown > 0 ? r.unknown + ' unknown.' : 'All have measurements.';
  $('pool-note').textContent =
    'We could check the first linked pool for ' +
    r.known +
    ' of ' +
    r.rows.length +
    ' assets before the pool screen. ' +
    unknown +
    ' The bars show how many assets switched direction within each group.';
  for (const v of variants) {
    const btn = tag('button', 'band');
    btn.type = 'button';
    btn.dataset.level = v.level;
    btn.disabled = !v.known && v.level !== 'all' && r.level !== v.level;
    btn.setAttribute('aria-pressed', String(r.level === v.level));
    const left = tag('span', 'band-label', screenName(v.level));
    left.append(
      tag(
        'small',
        '',
        v.level === 'all'
          ? 'No minimum'
          : shortUSD.format(SCREENS[v.level].reserve) +
              ' reserve · ' +
              shortUSD.format(SCREENS[v.level].volume) +
              ' vol',
      ),
    );
    const bar = tag('span', 'bar');
    const meter = document.createElement('meter');
    meter.min = 0;
    meter.max = Math.max(v.n, 1);
    meter.value = v.flips;
    meter.setAttribute('aria-label', screenName(v.level) + ' share');
    bar.append(meter, tag('small', '', v.n ? v.flips + ' of ' + v.n : 'No observations'));
    btn.append(left, bar, tag('b', '', share(v.flips, v.n)));
    btn.addEventListener('click', () => {
      poolFilter(v.level);
      document.querySelector('[data-level="' + v.level + '"]').focus({ preventScroll: true });
    });
    folder.append(btn);
  }
  const msg =
    r.level === 'all'
      ? !r.rows.length
        ? 'No comparable returns for this selection.'
        : !r.unknown
          ? 'All comparable assets have verified pool measurements.'
          : !r.flips
            ? 'There were no switches in this window. A pool filter can only narrow the set.'
            : r.absentSwitches +
              ' of ' +
              r.flips +
              ' switches have unknown pool activity. Choose a screen to see the possible range.'
      : r.n === 0
        ? 'No verified asset meets this screen. Missing data is inconclusive.'
        : r.unknown
          ? 'If missing pools were resolved, the switch rate could range from ' +
            plainPct(r.bounds[0]) +
            ' to ' +
            plainPct(r.bounds[1]) +
            '.'
          : 'Every comparable asset has a verified pool observation.';
  $('bounds').textContent = msg;
}
function audit(r, d) {
  const host = $('audit-content');
  host.replaceChildren();
  const e = d.exclusions;
  const lines = [
    ['Listings in market response', d.total],
    ['SOL and wrapped SOL', e.reference],
    ['Ambiguous or missing coin identity', e.identity],
    ['Missing or invalid Solana mint', e.mint],
    ['Ambiguous mint', e.duplicate],
    ['Unusable or misaligned update', e.clock],
    ['Unavailable ' + unit(r.window) + ' return', r.missing],
    ['Excluded listed stablecoins', r.muted],
    ['Known pools below this screen', r.level === 'all' ? 0 : r.excluded - r.unknown],
    ['Unverified pools excluded', r.level === 'all' ? 0 : r.unknown],
    ['Assets in the report', r.n],
  ];
  const dl = tag('dl', 'audit-grid');
  for (const [i, [key, val]] of lines.entries())
    dl.append(
      tag('dt', '', key),
      tag('dd', '', (i > 0 && i < lines.length - 1 && val ? '−' : '') + val),
    );
  host.append(
    dl,
    tag(
      'p',
      'small-detail',
      'Quotes from Coingecko’s Solana ecosystem by market cap. SOL updated ' +
        utc(d.time) +
        '. Solana pool checks from ' +
        utc(d.queried) +
        ' to ' +
        utc(d.received) +
        '. ' +
        r.uniquePools +
        ' distinct observed pools remain in this view. The same pool can serve multiple assets. No pool amounts are added together.',
    ),
  );
}
function update() {
  const d = state.data;
  const r = report(d, state.window, state.include, state.level);
  state.report = r;
  for (const b of all('[data-time]'))
    b.setAttribute('aria-pressed', String(b.dataset.time === r.window));
  $('level').value = r.level;
  $('stable').checked = !state.include;
  for (const o of $('level').options) o.disabled = o.value !== 'all' && !d.input.some((t) => t.pool);
  $('save-msg').replaceChildren();
  state.subset = null;
  story(r, d);
  explain(r);
  breakdown(r, d);
  audit(r, d);
  writeLedger();
}
function compare(a, b) {
  const k = state.sort;
  if (k === 'switched')
    return Number(changed(b)) - Number(changed(a)) || b.u - a.u || a.id.localeCompare(b.id);
  if (k === 'symbol')
    return a.symbol.localeCompare(b.symbol, 'en') * state.dir || a.id.localeCompare(b.id);
  const va = k === 'u' || k === 's' ? a[k] : a.pool?.[k],
    vb = k === 'u' || k === 's' ? b[k] : b.pool?.[k];
  if (va == null || vb == null) return (va == null) - (vb == null) || a.id.localeCompare(b.id);
  return (va - vb) * state.dir || a.id.localeCompare(b.id);
}
function writeLedger() {
  const r = state.report,
    q = $('search').value.trim().toLowerCase();
  $('subset').hidden = !state.subset;
  $('subset-label').textContent = state.subset ? 'Showing ' + state.subset.name.toLowerCase() : '';
  const values = r.retained
    .filter(
      (t) =>
        (!state.subset || state.subset.keep(t)) &&
        (!$('only').checked || changed(t)) &&
        [t.symbol, t.name, t.id, t.mint].some((k) => k.toLowerCase().includes(q)),
    )
    .sort(compare);
  const lines = $('lines');
  lines.replaceChildren();
  for (const t of values) {
    const tr = tag('tr', changed(t) ? 'switch-row' : '');
    const name = tag('th');
    name.scope = 'row';
    const a = tag('button', 'asset', t.symbol);
    a.type = 'button';
    a.append(tag('small', '', t.name));
    a.setAttribute(
      'aria-label',
      t.name + ' (' + t.symbol + '), ' + phrases[t.kind] + '. View calculation and pool.',
    );
    a.addEventListener('click', () => openSlip(t));
    name.append(a);
    tr.append(
      name,
      tag('td', color(t.u), percent(t.u)),
      tag('td', color(t.s), percent(t.s)),
      tag('td', 'kind hide-sm', phrases[t.kind]),
      tag('td', 'hide-md', t.pool ? shortUSD.format(t.pool.reserve) : 'Unknown'),
      tag('td', 'hide-md', t.pool ? shortUSD.format(t.pool.volume) : 'Unknown'),
    );
    lines.append(tr);
  }
  $('results').textContent =
    values.length +
    ' of ' +
    r.n +
    ' assets · ' +
    unit(r.window) +
    (state.sort === 'switched' && !state.subset && !$('only').checked ? ' · switches first' : '');
  if (!values.length) {
    const row = tag('tr'),
      blank = tag(
        'td',
        'empty',
        r.n
          ? 'No matches. Clear the table filters to see all assets.'
          : 'No assets qualify. Try the All assets pool screen.',
      );
    blank.colSpan = 6;
    row.append(blank);
    lines.append(row);
  }
  $('reset-ledger').hidden = !q && !$('only').checked && state.sort === 'switched';
  for (const btn of all('[data-sort]')) {
    const k = btn.dataset.sort;
    if (k === state.sort)
      btn.parentElement.setAttribute('aria-sort', state.dir === 1 ? 'ascending' : 'descending');
    else btn.parentElement.removeAttribute('aria-sort');
  }
  lines.closest('.table-wrap').scrollTop = 0;
}
for (const btn of all('[data-sort]'))
  btn.addEventListener('click', () => {
    const k = btn.dataset.sort;
    state.dir = k === state.sort ? -state.dir : k === 'symbol' ? 1 : -1;
    state.sort = k;
    writeLedger();
  });
on('only', 'change', writeLedger);
on('search', 'input', writeLedger);
function resetTable() {
  state.subset = null;
  $('search').value = '';
  $('only').checked = false;
  state.sort = 'switched';
  writeLedger();
  $('search').focus();
}
on('reset-ledger', 'click', resetTable);
on('remove-subset', 'click', resetTable);
function openSlip(t) {
  const r = state.report;
  const slip = $('receipt');
  slip.replaceChildren();
  const badge = tag('p', 'kicker', t.symbol + '   /   ' + unit(r.window) + '   /   ' + phrases[t.kind]);
  slip.append(tag('h2', '', t.name), badge);
  slip.querySelector('h2').id = 'trace-title';
  const dl = tag('dl', 'audit-grid');
  const pair = (l, v) => dl.append(tag('dt', '', l), tag('dd', '', v));
  pair('Asset in USD', percent(t.u, 4));
  pair('SOL in USD', percent(r.reference, 4));
  pair('Asset in SOL', percent(t.s, 4));
  slip.append(
    dl,
    tag(
      'p',
      'formula',
      (1 + t.u / 100).toFixed(6) +
        ' ÷ ' +
        (1 + r.reference / 100).toFixed(6) +
        ' − 1 ≈ ' +
        percent(t.s, 4),
    ),
  );
  const label =
    t.stable == null
      ? 'Stablecoin list unavailable.'
      : t.stable
        ? 'Included in the stablecoin list.'
        : 'Outside the first 250 stablecoin listings.';
  slip.append(
    tag(
      'p',
      'small-detail',
      'Rounded for display. Coin ID ' +
        t.id +
        '. ' +
        label +
        ' Market quote updated ' +
        utc(t.updated) +
        ' and SOL quote ' +
        utc(state.data.time) +
        '.',
    ),
    tag('h3', '', 'Solana mint'),
    link(t.mint, 'https://explorer.solana.com/address/' + t.mint),
  );
  if (t.pool) {
    const p = t.pool;
    slip.append(
      tag('h3', '', 'First linked pool'),
      link(p.name + ' ↗', 'https://www.geckoterminal.com/solana/pools/' + p.address),
      tag('p', 'small-detail', p.address),
      tag(
        'p',
        'small-detail',
        'Verified on the ' +
          p.which +
          ' side' +
          (p.dex ? ' · ' + p.dex : '') +
          '. Pool lookup ' +
          utc(state.data.received) +
          '.',
      ),
    );
    const g = tag('dl', 'audit-grid');
    g.append(
      tag('dt', '', 'Pool reserve'),
      tag('dd', '', exactUSD.format(p.reserve)),
      tag('dt', '', 'Pool volume · 24h'),
      tag('dd', '', exactUSD.format(p.volume)),
    );
    slip.append(g);
  } else
    slip.append(
      tag(
        'p',
        'note',
        'No comparable first-pool measurements could be verified. This does not imply zero liquidity.',
      ),
    );
  if (/^[a-z0-9-]+$/.test(t.id))
    slip.append(
      link('Check global listing ↗', 'https://www.coingecko.com/en/coins/' + encodeURIComponent(t.id)),
    );
  $('trace').showModal();
  $('trace').scrollTop = 0;
}
on('copy-result', 'click', async () => {
  const text = finding(state.data, state.report);
  try {
    await navigator.clipboard.writeText(text);
    tell('Finding copied with time and source credits.');
  } catch {
    const area = tag('textarea', 'manual');
    area.readOnly = true;
    area.value = text;
    area.setAttribute('aria-label', 'Copy the dated finding');
    $('save-msg').replaceChildren(area);
    area.focus();
    area.select();
  }
});
on('export', 'click', async () => {
  const d = state.data,
    r = state.report;
  try {
    if (document.fonts?.ready) await document.fonts.ready;
    const canvas = graphic(document.createElement('canvas'), d, r);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('No PNG');
    const url = URL.createObjectURL(blob),
      a = document.createElement('a');
    a.href = url;
    a.download =
      'crosscurrent-' +
      new Date(d.time).toISOString().slice(0, 16).replace(':', '') +
      'Z-' +
      r.window +
      '-' +
      r.level +
      (state.include ? '' : '-no-stables') +
      '.png';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    tell('PNG prepared with source credits and UTC time.');
  } catch {
    tell('Could not create a PNG. Use Copy finding for the same figures.');
  }
});
