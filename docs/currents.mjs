import { changed, side, SCREENS } from './core.mjs';
const SVG = 'http://www.w3.org/2000/svg';
const color = { switch: '#cd4121', quiet: '#8b9087', same: '#127371', ink: '#103b43' };
const point = (x, y) => [+x.toFixed(3), +y.toFixed(3)];
export const percent = (n, places = 2) =>
  !Number.isFinite(n)
    ? 'Unavailable'
    : (Math.abs(n) < 0.5 * 10 ** -places ? '' : n > 0 ? '+' : '−') + Math.abs(n).toFixed(places) + '%';
export const share = (num, total) => (total ? ((num / total) * 100).toFixed(1) + '%' : '—');
export const unit = (m) => (m === '24h' ? '24 hours' : '7 days');
export function utc(t, short = false) {
  const date = new Date(t);
  return (
    date.toLocaleDateString('en-GB', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }) +
    ' · ' +
    date.toISOString().slice(11, short ? 16 : 19) +
    ' UTC'
  );
}
export const lineType = (row) => (changed(row) ? 'switch' : row.kind === 'flat' ? 'quiet' : 'same');
function svg(type, attributes = {}, content) {
  const elem = document.createElementNS(SVG, type);
  for (const [k, v] of Object.entries(attributes)) elem.setAttribute(k, v);
  if (content !== undefined) elem.textContent = content;
  return elem;
}
export function geometry(rows) {
  const ports = [
    { dir: 1, name: 'Up', top: 46, bottom: 156 },
    { dir: 0, name: 'Flat', top: 182, bottom: 230 },
    { dir: -1, name: 'Down', top: 256, bottom: 366 },
  ];
  function edge(key, left) {
    const points = new Map();
    const ticks = ports.map((p) => {
      const list = rows.filter((t) => side(t[key]) === p.dir);
      const middle = (p.top + p.bottom) / 2,
        h = p.bottom - p.top;
      const step = h / Math.max(1, list.length);
      for (const [i, row] of list.entries())
        points.set(row.id, { y: middle + (i + 0.5 - list.length / 2) * Math.min(9, step), step });
      return { ...p, n: list.length, middle, x: left ? 89 : 531, left };
    });
    return { ticks, points };
  }
  const l = edge('u', true),
    r = edge('s', false);
  const lines = rows
    .map((row) => {
      const a = l.points.get(row.id),
        b = r.points.get(row.id),
        type = lineType(row);
      const w = Math.max(0.65, Math.min(type === 'switch' ? 3.4 : 2.4, Math.min(a.step, b.step) * 0.72));
      return { row, type, y1: a.y, y2: b.y, stroke: color[type], w };
    })
    .sort((a, b) => Number(a.type === 'switch') - Number(b.type === 'switch'));
  return { ticks: [...l.ticks, ...r.ticks], lines };
}

export function drawChart(box, report, inspect, reset, open) {
  const { ticks, lines } = geometry(report.retained);
  const chart = svg('svg', {
    viewBox: '0 0 620 390',
    role: 'img',
    'aria-label':
      'Direction of ' +
      report.n +
      ' assets in dollars and SOL. ' +
      report.flips +
      ' switched sides. All values are accessible in the asset ledger.',
  });
  for (const [x, content, anchor] of [
    [88, 'In USD', 'end'],
    [532, 'In SOL', 'start'],
  ])
    chart.append(svg('text', { x, y: 25, 'text-anchor': anchor, class: 'axis-caption' }, content));
  for (const y of [169, 243])
    chart.append(
      svg('line', { x1: 3, x2: 617, y1: y, y2: y, stroke: '#c3cdc4', 'stroke-dasharray': '3 5' }),
    );
  for (const tick of ticks) {
    const { x, left, top, bottom, middle, n, name } = tick;
    chart.append(
      svg('line', {
        x1: x,
        x2: x,
        y1: top,
        y2: bottom,
        stroke: n ? '#19484b' : '#bac9c1',
        'stroke-width': 3,
      }),
    );
    const attr = { x: x + (left ? -14 : 14), 'text-anchor': left ? 'end' : 'start' };
    chart.append(
      svg('text', { ...attr, y: middle - 4, class: 'tick-count' }, n),
      svg('text', { ...attr, y: middle + 20, class: 'tick-name' }, name),
    );
  }
  const tray = svg('g', { class: 'paths' });
  for (const { row, type, y1, y2, stroke, w } of lines) {
    const d = 'M' + point(91, y1) + 'C' + point(284, y1) + ' ' + point(336, y2) + ' ' + point(529, y2);
    const el = svg('path', { d, stroke, 'stroke-width': w, fill: 'none', class: 'strand ' + type });
    if (type === 'quiet') el.setAttribute('stroke-dasharray', '4 4');
    el.addEventListener('pointerenter', () => {
      tray.classList.add('hover');
      el.classList.add('hot');
      inspect(row);
    });
    el.addEventListener('pointerleave', () => {
      tray.classList.remove('hover');
      el.classList.remove('hot');
      reset();
    });
    el.addEventListener('click', () => open(row));
    tray.append(el);
  }
  chart.append(tray);
  box.replaceChildren(chart);
}

export function description(r) {
  const direction =
    r.counts.rescued > 0
      ? 'fell in USD but gained in SOL'
      : r.counts.lost > 0
        ? 'rose in USD but lost ground in SOL'
        : 'switched sides between USD and SOL';
  return r.n === 0
    ? 'No assets met this screen.'
    : r.flips + ' of ' + r.n + ' assets ' + direction + '.';
}
export const screenName = (level) => (level === 'all' ? 'All assets' : SCREENS[level].name + ' pools');
export function finding(data, r) {
  const pools = SCREENS[r.level];
  const cut =
    r.level === 'all'
      ? 'No pool minimum.'
      : 'Pool reserve ≥ $' +
        pools.reserve.toLocaleString('en-US') +
        ' and 24h volume ≥ $' +
        pools.volume.toLocaleString('en-US') +
        '.';
  const stable = r.includeStable
    ? 'No stablecoin exclusion.'
    : 'Excludes the first 250 stablecoin listings by market cap.';
  return [
    description(r),
    'Solana ecosystem · ' + unit(r.window) + ' · SOL in USD ' + percent(r.reference) + '.',
    'First 100 by market cap screened for a unique Solana mint and comparable global quotes. Equal votes, ±0.10% neutral band. ' +
      stable,
    cut + ' Pool metrics verified for ' + r.known + ' of ' + r.rows.length + ' comparable assets.',
    'The rising count changed from ' +
      r.usdUp +
      ' in USD to ' +
      r.solUp +
      ' in SOL. ' +
      r.fromFlat +
      ' moved from flat to up and ' +
      r.intoFlat +
      ' from up to flat.',
    'SOL quote ' + utc(data.time) + '. Pool lookup ' + utc(data.received) + '.',
    'Crosscurrent by EazyHood · https://eazyhood.github.io/crosscurrent/',
    'Powered by Coingecko API · https://www.coingecko.com/en/api',
    'On-chain data provided by GeckoTerminal · https://www.geckoterminal.com',
  ].join('\n');
}
export function graphic(canvas, data, r) {
  const px = 1.6;
  canvas.width = 1200 * px;
  canvas.height = 840 * px;
  const ctx = canvas.getContext('2d');
  ctx.scale(px, px);
  ctx.fillStyle = '#f8f6ee';
  ctx.fillRect(0, 0, 1200, 840);
  function txt(text, x, y, font, fill = color.ink, align = 'left', width = 1060) {
    ctx.font = font;
    ctx.fillStyle = fill;
    ctx.textAlign = align;
    ctx.fillText(text, x, y, width);
  }
  function rule(x1, y1, x2, y2, c, w = 1) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  const mono = '500 16px "Plex",monospace',
    body = '500 19px "DM Sans", sans-serif',
    small = '500 17px "DM Sans", sans-serif';
  txt('Crosscurrent', 53, 61, '650 40px Newsreader,serif');
  txt(
    'SOLANA  /  ' + unit(r.window).toUpperCase() + '  /  ' + utc(data.time).toUpperCase(),
    1147,
    54,
    mono,
    color.ink,
    'right',
  );
  rule(53, 81, 1147, 81, color.ink, 2);
  txt(r.flips + ' of ' + r.n, 50, 195, '550 92px Newsreader,serif', color.switch, 'left', 417);
  txt('assets changed', 53, 252, '530 49px Newsreader,serif');
  txt('direction.', 53, 308, 'italic 530 54px Newsreader,serif');
  txt('SOL in dollars   ' + percent(r.reference), 55, 366, '650 23px "DM Sans",sans-serif');
  txt('Up in dollars     ' + r.usdUp + ' of ' + r.n, 55, 409, body);
  txt('Up in SOL          ' + r.solUp + ' of ' + r.n, 55, 445, body);
  const markerY = 503;
  for (const [n, k] of [
    ['Switched', 'switch'],
    ['Held direction', 'same'],
    ['Near flat', 'quiet'],
  ]) {
    const o = ['switch', 'same', 'quiet'].indexOf(k);
    const x = 55;
    if (k === 'quiet') ctx.setLineDash([4, 4]);
    rule(x, markerY + o * 31, x + 33, markerY + o * 31, color[k], 4);
    ctx.setLineDash([]);
    txt(n, x + 45, markerY + 6 + o * 31, small);
  }
  ctx.save();
  ctx.translate(402, 116);
  ctx.scale(1.22, 1.22);
  const { ticks, lines } = geometry(r.retained);
  const label = '700 17px "DM Sans",sans-serif';
  txt('In USD', 89, 26, label, color.ink, 'right');
  txt('In SOL', 531, 26, label);
  for (const t of ticks) {
    rule(t.x, t.top, t.x, t.bottom, color.ink, 2.7);
    const x = t.x + (t.left ? -12 : 12),
      a = t.left ? 'right' : 'left';
    txt(t.n, x, t.middle, '620 28px "DM Sans",sans-serif', color.ink, a);
    txt(t.name, x, t.middle + 20, '500 15px "DM Sans",sans-serif', color.ink, a);
  }
  for (const line of lines) {
    ctx.setLineDash(line.type === 'quiet' ? [4, 4] : []);
    ctx.beginPath();
    ctx.moveTo(91, line.y1);
    ctx.bezierCurveTo(284, line.y1, 336, line.y2, 529, line.y2);
    ctx.lineWidth = line.w;
    ctx.strokeStyle = line.stroke;
    ctx.stroke();
  }
  ctx.restore();
  const pool = SCREENS[r.level];
  const floor =
    r.level === 'all'
      ? 'No pool minimum'
      : 'Pool reserve ≥ $' +
        pool.reserve.toLocaleString('en-US') +
        ' and 24h volume ≥ $' +
        pool.volume.toLocaleString('en-US');
  rule(53, 599, 1147, 599, color.ink);
  txt(
    'First 100 Solana ecosystem listings by market cap · unique mint · indicative global returns · ±0.10% flat band',
    53,
    632,
    small,
  );
  txt(
    floor +
      ' · ' +
      (r.includeStable ? 'No stablecoin exclusion' : 'Top 250 listed stablecoins excluded') +
      ' · Pools observed for ' +
      r.known +
      ' of ' +
      r.rows.length +
      ' candidates',
    53,
    663,
    small,
  );
  txt(
    'Pool lookup ' + utc(data.received) + ' · One line per asset · Independent market reporting',
    53,
    694,
    small,
  );
  ctx.fillStyle = color.ink;
  ctx.fillRect(0, 725, 1200, 115);
  txt('Powered by Coingecko API', 53, 765, '650 19px "DM Sans",sans-serif', '#fffdf5');
  txt('coingecko.com/en/api', 53, 795, mono, '#e2ecd9');
  txt('On-chain data provided by GeckoTerminal', 453, 765, '650 19px "DM Sans",sans-serif', '#fffdf5');
  txt('geckoterminal.com', 453, 795, mono, '#e2ecd9');
  txt('EazyHood', 1147, 786, 'italic 550 27px Newsreader,serif', '#fffdf5', 'right');
  return canvas;
}
