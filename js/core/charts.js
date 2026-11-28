// Dependency-free SVG charts. Every chart returns a <div class="chart"> element.
// Colors come from CSS custom properties so charts follow the theme.

import { h, s } from './dom.js';
import { max as maxOf, min as minOf, clamp } from './stats.js';

const fmtDefault = (v) => (v == null ? '—' : Math.round(v * 10) / 10);

function niceMax(v) {
  if (!v || v <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / exp;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * exp;
}

function ticks(lo, hi, count = 4) {
  const out = [];
  for (let i = 0; i <= count; i++) out.push(lo + ((hi - lo) * i) / count);
  return out;
}

function wrap(svg, { className = '', legend, title } = {}) {
  return h('div', { class: `chart ${className}` },
    title && h('div.chart-title', title),
    svg,
    legend && h('div.chart-legend', legend.map((l) => h('span.legend-item', h('span.legend-swatch', { style: { background: l.color } }), l.label))));
}

/** Attach a hover tooltip to the chart container. */
function tooltip(container) {
  const tip = h('div.chart-tooltip', { hidden: true });
  container.style.position = 'relative';
  container.appendChild(tip);
  return {
    show(text, x, y) {
      tip.textContent = text;
      tip.hidden = false;
      const w = container.clientWidth;
      tip.style.left = `${clamp(x, 40, w - 40)}px`;
      tip.style.top = `${y}px`;
    },
    hide() { tip.hidden = true; },
  };
}

/**
 * Line chart.
 * lineChart({ labels:[...], series:[{ name, values:[...], color }], height, yMin, yMax, format, goal })
 */
export function lineChart({ labels = [], series = [], height = 200, yMin, yMax, format = fmtDefault, goal, area = true, showDots = true, labelEvery } = {}) {
  const W = 600, H = height, P = { t: 12, r: 12, b: 26, l: 38 };
  const all = series.flatMap((sr) => sr.values).filter((v) => v != null);
  let lo = yMin ?? Math.min(0, minOf(all) ?? 0);
  let hi = yMax ?? niceMax(Math.max(maxOf(all) ?? 1, goal ?? 0));
  if (yMin == null && all.length && minOf(all) > 0 && (maxOf(all) - minOf(all)) < maxOf(all) * 0.5) {
    lo = Math.floor(minOf(all) * 0.95);
    hi = yMax ?? Math.ceil(maxOf(all) * 1.05);
  }
  if (hi === lo) hi = lo + 1;
  const n = Math.max(labels.length, 1);
  const x = (i) => P.l + (n === 1 ? (W - P.l - P.r) / 2 : (i * (W - P.l - P.r)) / (n - 1));
  const y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', preserveAspectRatio: 'none', role: 'img', 'aria-label': series.map((sr) => sr.name).join(', ') || 'Line chart' });
  for (const t of ticks(lo, hi)) {
    svg.appendChild(s('line', { x1: P.l, x2: W - P.r, y1: y(t), y2: y(t), class: 'chart-grid' }));
    svg.appendChild(s('text', { x: P.l - 6, y: y(t) + 4, class: 'chart-axis', 'text-anchor': 'end' }, String(format(t))));
  }
  const every = labelEvery || Math.ceil(n / 8);
  labels.forEach((lab, i) => {
    if (i % every === 0 || i === n - 1) svg.appendChild(s('text', { x: x(i), y: H - 6, class: 'chart-axis', 'text-anchor': 'middle' }, lab));
  });
  if (goal != null) {
    svg.appendChild(s('line', { x1: P.l, x2: W - P.r, y1: y(goal), y2: y(goal), class: 'chart-goal' }));
  }
  series.forEach((sr, si) => {
    const color = sr.color || `var(--series-${(si % 6) + 1})`;
    const segments = [];
    let seg = [];
    sr.values.forEach((v, i) => {
      if (v == null) { if (seg.length) segments.push(seg); seg = []; }
      else seg.push([x(i), y(v)]);
    });
    if (seg.length) segments.push(seg);
    for (const pts of segments) {
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
      if (area && series.length === 1 && pts.length > 1) {
        svg.appendChild(s('path', { d: `${d}L${pts[pts.length - 1][0]},${y(lo)}L${pts[0][0]},${y(lo)}Z`, fill: color, class: 'chart-area' }));
      }
      svg.appendChild(s('path', { d, stroke: color, class: 'chart-line', fill: 'none' }));
      if (showDots && n <= 45) pts.forEach((p) => svg.appendChild(s('circle', { cx: p[0], cy: p[1], r: 3, fill: color, class: 'chart-dot' })));
    }
  });
  const el = wrap(svg, { className: 'chart-line-wrap', legend: series.length > 1 ? series.map((sr, i) => ({ label: sr.name, color: sr.color || `var(--series-${(i % 6) + 1})` })) : null });
  const tip = tooltip(el);
  svg.addEventListener('mousemove', (e) => {
    const rect = svg.getBoundingClientRect();
    const rx = ((e.clientX - rect.left) / rect.width) * W;
    const i = clamp(Math.round(((rx - P.l) / (W - P.l - P.r)) * (n - 1)), 0, n - 1);
    const parts = series.map((sr) => `${series.length > 1 ? sr.name + ': ' : ''}${format(sr.values[i])}`);
    tip.show(`${labels[i] ?? ''}  ${parts.join('  ')}`, (x(i) / W) * rect.width, 0);
  });
  svg.addEventListener('mouseleave', () => tip.hide());
  return el;
}

/**
 * Bar chart (vertical). Supports stacked series.
 * barChart({ labels, series:[{name, values, color}], height, goal, stacked, format })
 */
export function barChart({ labels = [], series = [], height = 200, goal, stacked = false, format = fmtDefault, yMax, highlightLast = false, labelEvery } = {}) {
  const W = 600, H = height, P = { t: 12, r: 8, b: 26, l: 38 };
  const n = Math.max(labels.length, 1);
  const totals = labels.map((_, i) => (stacked ? series.reduce((a, sr) => a + (sr.values[i] || 0), 0) : Math.max(...series.map((sr) => sr.values[i] || 0))));
  const hi = yMax ?? niceMax(Math.max(maxOf(totals) || 0, goal || 0) || 1);
  const band = (W - P.l - P.r) / n;
  const groupW = band * 0.7;
  const y = (v) => P.t + (1 - v / hi) * (H - P.t - P.b);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', preserveAspectRatio: 'none', role: 'img', 'aria-label': 'Bar chart' });
  for (const t of ticks(0, hi)) {
    svg.appendChild(s('line', { x1: P.l, x2: W - P.r, y1: y(t), y2: y(t), class: 'chart-grid' }));
    svg.appendChild(s('text', { x: P.l - 6, y: y(t) + 4, class: 'chart-axis', 'text-anchor': 'end' }, String(format(t))));
  }
  const every = labelEvery || Math.ceil(n / 12);
  labels.forEach((lab, i) => {
    const x0 = P.l + i * band + (band - groupW) / 2;
    if (stacked) {
      let acc = 0;
      series.forEach((sr, si) => {
        const v = sr.values[i] || 0;
        if (v > 0) {
          svg.appendChild(s('rect', { x: x0, y: y(acc + v), width: groupW, height: Math.max(0, y(acc) - y(acc + v)), rx: 3, fill: sr.color || `var(--series-${(si % 6) + 1})`, class: 'chart-bar', 'data-i': i }));
        }
        acc += v;
      });
    } else {
      const bw = groupW / series.length;
      series.forEach((sr, si) => {
        const v = sr.values[i] || 0;
        const isLast = highlightLast && i === n - 1;
        svg.appendChild(s('rect', { x: x0 + si * bw, y: y(v), width: Math.max(1, bw - 2), height: Math.max(0, y(0) - y(v)), rx: 3,
          fill: sr.color || `var(--series-${(si % 6) + 1})`, class: `chart-bar ${isLast ? 'is-highlight' : ''}`, 'data-i': i }));
      });
    }
    if (i % every === 0 || i === n - 1) svg.appendChild(s('text', { x: P.l + i * band + band / 2, y: H - 6, class: 'chart-axis', 'text-anchor': 'middle' }, lab));
  });
  if (goal != null) svg.appendChild(s('line', { x1: P.l, x2: W - P.r, y1: y(goal), y2: y(goal), class: 'chart-goal' }));
  const el = wrap(svg, { className: 'chart-bar-wrap', legend: series.length > 1 ? series.map((sr, i) => ({ label: sr.name, color: sr.color || `var(--series-${(i % 6) + 1})` })) : null });
  const tip = tooltip(el);
  svg.addEventListener('mousemove', (e) => {
    const rect = svg.getBoundingClientRect();
    const rx = ((e.clientX - rect.left) / rect.width) * W;
    const i = clamp(Math.floor((rx - P.l) / band), 0, n - 1);
    const parts = series.map((sr) => `${series.length > 1 ? sr.name + ': ' : ''}${format(sr.values[i] ?? 0)}`);
    tip.show(`${labels[i] ?? ''}  ${parts.join('  ')}`, ((P.l + i * band + band / 2) / W) * rect.width, 0);
  });
  svg.addEventListener('mouseleave', () => tip.hide());
  return el;
}

/** Circular progress ring. ring({ value, max, size, label, sublabel, color }) */
export function ring({ value = 0, max = 100, size = 120, stroke = 10, label, sublabel, color = 'var(--accent)' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max ? clamp(value / max, 0, 1) : 0;
  const svg = s('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'ring-svg', role: 'img', 'aria-label': `${Math.round(pct * 100)}%` },
    s('circle', { cx: size / 2, cy: size / 2, r, class: 'ring-track', 'stroke-width': stroke, fill: 'none' }),
    s('circle', { cx: size / 2, cy: size / 2, r, class: 'ring-value', stroke: color, 'stroke-width': stroke, fill: 'none',
      'stroke-dasharray': c, 'stroke-dashoffset': c * (1 - pct), 'stroke-linecap': 'round', transform: `rotate(-90 ${size / 2} ${size / 2})` }));
  return h('div.ring', { style: { width: `${size}px`, height: `${size}px` } }, svg,
    h('div.ring-center', label != null && h('strong.ring-label', label), sublabel && h('small.ring-sublabel', sublabel)));
}

/** Donut chart. donut({ items:[{label, value, color}], size, centerLabel }) */
export function donut({ items = [], size = 160, stroke = 22, centerLabel, centerSub } = {}) {
  const total = items.reduce((a, b) => a + (b.value || 0), 0);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const svg = s('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'donut-svg', role: 'img', 'aria-label': 'Breakdown' },
    s('circle', { cx: size / 2, cy: size / 2, r, class: 'ring-track', 'stroke-width': stroke, fill: 'none' }));
  let offset = 0;
  items.forEach((it, i) => {
    if (!it.value || !total) return;
    const len = (it.value / total) * c;
    svg.appendChild(s('circle', { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: it.color || `var(--series-${(i % 6) + 1})`, 'stroke-width': stroke,
      'stroke-dasharray': `${len} ${c - len}`, 'stroke-dashoffset': -offset, transform: `rotate(-90 ${size / 2} ${size / 2})` },
    s('title', {}, `${it.label}: ${it.value}`)));
    offset += len;
  });
  return h('div.donut',
    h('div.donut-figure', { style: { width: `${size}px`, height: `${size}px` } }, svg,
      h('div.ring-center', centerLabel != null && h('strong.ring-label', centerLabel), centerSub && h('small.ring-sublabel', centerSub))),
    h('ul.donut-legend', items.map((it, i) => h('li',
      h('span.legend-swatch', { style: { background: it.color || `var(--series-${(i % 6) + 1})` } }),
      h('span.legend-label', it.label),
      h('span.legend-value', total ? `${Math.round((it.value / total) * 100)}%` : '0%')))));
}

/** Tiny inline trend line. */
export function sparkline(values, { width = 100, height = 28, color = 'var(--accent)' } = {}) {
  const nums = values.filter((v) => v != null);
  const svg = s('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'sparkline', 'aria-hidden': 'true' });
  if (nums.length < 2) return svg;
  const lo = Math.min(...nums), hi = Math.max(...nums);
  const span = hi - lo || 1;
  const step = width / (values.length - 1);
  let d = '';
  values.forEach((v, i) => {
    if (v == null) return;
    const px = i * step;
    const py = height - 2 - ((v - lo) / span) * (height - 4);
    d += `${d ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`;
  });
  svg.appendChild(s('path', { d, stroke: color, 'stroke-width': 2, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return svg;
}

/**
 * Calendar heatmap (GitHub style) over a list of day keys.
 * heatmap({ days:[keys oldest->newest], values:{key: number}, max, colorFor, onClick(key) })
 */
export function heatmap({ days = [], values = {}, max, title, onClick, format = (k, v) => `${k}: ${v ?? 0}` } = {}) {
  const hi = max ?? (Math.max(1, ...Object.values(values).filter((v) => typeof v === 'number')));
  const cell = 12, gap = 3;
  const first = days.length ? new Date(days[0] + 'T00:00:00').getDay() : 0;
  const cols = Math.ceil((days.length + first) / 7);
  const W = cols * (cell + gap), H = 7 * (cell + gap);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'heatmap-svg', role: 'img', 'aria-label': title || 'Activity heatmap' });
  days.forEach((k, i) => {
    const idx = i + first;
    const col = Math.floor(idx / 7), rowI = idx % 7;
    const v = values[k];
    const level = v ? Math.min(4, Math.ceil((v / hi) * 4)) : 0;
    const rect = s('rect', { x: col * (cell + gap), y: rowI * (cell + gap), width: cell, height: cell, rx: 2, class: `heat-cell heat-${level}`, 'data-key': k },
      s('title', {}, format(k, v)));
    if (onClick) { rect.style.cursor = 'pointer'; rect.addEventListener('click', () => onClick(k)); }
    svg.appendChild(rect);
  });
  return h('div.chart.heatmap', title && h('div.chart-title', title), h('div.heatmap-scroll', svg),
    h('div.heatmap-legend', h('small', 'Less'), [0, 1, 2, 3, 4].map((l) => h('span', { class: `heat-swatch heat-${l}` })), h('small', 'More')));
}

/** Horizontal bars for ranked lists. hbar({ items:[{label, value, color}], format }) */
export function hbars({ items = [], format = fmtDefault, max } = {}) {
  const hi = max ?? Math.max(1, ...items.map((i) => i.value || 0));
  return h('div.hbars', items.map((it, i) => h('div.hbar-row',
    h('span.hbar-label', it.label),
    h('span.hbar-track', h('span.hbar-fill', { style: { width: `${clamp(((it.value || 0) / hi) * 100, 0, 100)}%`, background: it.color || `var(--series-${(i % 6) + 1})` } })),
    h('span.hbar-value', format(it.value)))));
}
