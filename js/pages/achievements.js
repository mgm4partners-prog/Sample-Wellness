// Achievements page: level and points, completion overview, filters,
// a badge grid with tier styling, a detail modal and a recent-unlocks timeline.

import { h, mount, debounce, disposer } from '../core/dom.js';
import { icon } from '../core/icons.js';
import store from '../core/store.js';
import {
  pageHeader, card, button, chip, segmented, select, searchBox, progressBar,
  badge, emptyState, modal, toast,
} from '../core/ui.js';
import { ring } from '../core/charts.js';
import { relativeDay, formatDay } from '../core/dates.js';
import { formatNumber } from '../core/stats.js';
import {
  getAchievementStatus, levelInfo, evaluateAll, recentUnlocks, daysSinceLastUnlock,
} from '../services/achievements.js';
import { CATEGORIES, CATEGORY_ORDER, TIERS, TIER_ORDER, LEVELS } from '../data/achievement-defs.js';

/* Filter state survives navigation within the session. */
const filters = {
  category: 'all',
  tier: 'all',
  status: 'all',
  sort: 'default',
  query: '',
};

const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'unlocked', label: 'Unlocked' },
  { value: 'locked', label: 'Locked' },
];

const SORT_OPTIONS = [
  { value: 'default', label: 'Catalogue order' },
  { value: 'progress', label: 'Closest to unlocking' },
  { value: 'recent', label: 'Recently unlocked' },
  { value: 'tier', label: 'Highest tier first' },
  { value: 'alpha', label: 'Name (A–Z)' },
];

/* ------------------------------------------------------------ Formatting */

function formatValue(value, def) {
  const digits = def.digits || 0;
  const n = formatNumber(value, digits);
  return def.unit ? `${n} ${def.unit}` : n;
}

function progressText(a) {
  const { value, target } = a.progress;
  const unit = a.unit ? ` ${a.unit}` : '';
  return `${formatNumber(value, a.digits || 0)} / ${formatNumber(target, a.digits || 0)}${unit}`;
}

function unlockedText(a) {
  if (!a.date) return 'Unlocked';
  const rel = relativeDay(a.date);
  return `Unlocked ${/^(Today|Yesterday)$/.test(rel) ? rel.toLowerCase() : rel}`;
}

/** Map a level number onto a tier palette for the level emblem. */
function levelTier(level) {
  const ratio = level / LEVELS.length;
  if (ratio > 0.85) return 'platinum';
  if (ratio > 0.55) return 'gold';
  if (ratio > 0.25) return 'silver';
  return 'bronze';
}

/* ------------------------------------------------------------ Medal */

function medal(a, size = 'md') {
  return h('div', {
    class: ['ach-medal', `tier-${a.tier}`, `ach-medal-${size}`, !a.unlocked && 'is-locked'],
    'aria-hidden': 'true',
  },
  h('span.ach-medal-shine'),
  h('span.ach-medal-icon', icon(a.icon, { size: size === 'lg' ? 40 : size === 'sm' ? 16 : 26 })),
  !a.unlocked && size !== 'sm' && h('span.ach-medal-lock', icon('lock', { size: 12 })));
}

/* ------------------------------------------------------------ Filtering */

function applyFilters(all) {
  const q = filters.query.toLowerCase();
  let list = all.filter((a) => {
    if (filters.category !== 'all' && a.category !== filters.category) return false;
    if (filters.tier !== 'all' && a.tier !== filters.tier) return false;
    if (filters.status === 'unlocked' && !a.unlocked) return false;
    if (filters.status === 'locked' && a.unlocked) return false;
    if (q && !`${a.title} ${a.description} ${a.categoryInfo.label} ${a.tierInfo.label}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const byTier = (a, b) => b.tierInfo.rank - a.tierInfo.rank;
  switch (filters.sort) {
    case 'progress':
      list = list.slice().sort((a, b) => (a.unlocked - b.unlocked) || (b.progress.pct - a.progress.pct) || byTier(b, a));
      break;
    case 'recent':
      list = list.slice().sort((a, b) => (b.unlocked - a.unlocked) || (b.unlockedAt || '').localeCompare(a.unlockedAt || ''));
      break;
    case 'tier':
      list = list.slice().sort((a, b) => byTier(a, b) || a.title.localeCompare(b.title));
      break;
    case 'alpha':
      list = list.slice().sort((a, b) => a.title.localeCompare(b.title));
      break;
    default:
      break;
  }
  return list;
}

function resetFilters() {
  filters.category = 'all';
  filters.tier = 'all';
  filters.status = 'all';
  filters.sort = 'default';
  filters.query = '';
}

function filtersActive() {
  return filters.category !== 'all' || filters.tier !== 'all' || filters.status !== 'all' || filters.query !== '';
}

/* ------------------------------------------------------------ Sections */

function heroSection(all) {
  const info = levelInfo();
  const unlocked = all.filter((a) => a.unlocked).length;
  const pct = all.length ? Math.round((unlocked / all.length) * 100) : 0;
  const tier = levelTier(info.level);

  const levelBlock = h('div.ach-hero-level',
    h('div', { class: `ach-level-emblem tier-${tier}` },
      h('span.ach-medal-shine'),
      h('small', 'Level'),
      h('strong', String(info.level))),
    h('div.ach-level-text',
      h('div.ach-level-name', info.name),
      h('div.ach-level-points', h('strong', formatNumber(info.points)), ' points ',
        h('span.ach-muted', `of ${formatNumber(info.maxPoints)}`)),
      progressBar(info.points - info.min, (info.next ?? info.points) - info.min || 1, { label: 'Progress to next level' }),
      h('div.ach-level-next', info.next
        ? `${formatNumber(info.pointsToNext)} points to level ${info.level + 1} · ${info.nextName}`
        : 'Maximum level reached. Remarkable consistency!')));

  const completion = h('div.ach-hero-ring',
    ring({ value: unlocked, max: all.length || 1, size: 132, stroke: 12, label: `${pct}%`, sublabel: `${unlocked} / ${all.length}` }),
    h('span.ach-hero-ring-label', 'Overall completion'));

  const tiers = h('div.ach-tier-summary', TIER_ORDER.map((t) => {
    const inTier = all.filter((a) => a.tier === t);
    const got = inTier.filter((a) => a.unlocked).length;
    return h('button', {
      type: 'button',
      class: ['ach-tier-pill', filters.tier === t && 'is-active'],
      title: `Show ${TIERS[t].label} achievements`,
      onclick: () => setFilter('tier', filters.tier === t ? 'all' : t),
    },
    h('span', { class: `ach-tier-dot tier-${t}` }),
    h('span.ach-tier-pill-label', TIERS[t].label),
    h('span.ach-tier-pill-count', `${got}/${inTier.length}`));
  }));

  return card({ className: 'ach-hero' },
    h('div.ach-hero-grid', levelBlock, completion),
    tiers);
}

function categorySection(all) {
  const rows = CATEGORY_ORDER.map((id) => {
    const cat = CATEGORIES[id];
    const items = all.filter((a) => a.category === id);
    const got = items.filter((a) => a.unlocked).length;
    return h('button', {
      type: 'button',
      class: ['ach-cat-row', filters.category === id && 'is-active'],
      onclick: () => { setFilter('category', filters.category === id ? 'all' : id); scrollToGrid(); },
    },
    h('span.ach-cat-icon', icon(cat.icon, { size: 16 })),
    h('span.ach-cat-label', cat.label),
    h('span.ach-cat-bar', progressBar(got, items.length || 1, { label: `${cat.label} completion`, tone: got === items.length ? 'success' : undefined })),
    h('span.ach-cat-count', `${got}/${items.length}`));
  });
  return card({ title: 'By area', subtitle: 'Tap an area to filter the badges', icon: 'grid', className: 'ach-categories' },
    h('div.ach-cat-list', rows));
}

function almostSection(all) {
  const near = all
    .filter((a) => !a.unlocked && a.progress.pct > 0)
    .sort((a, b) => b.progress.pct - a.progress.pct || a.tierInfo.rank - b.tierInfo.rank)
    .slice(0, 4);
  const body = near.length
    ? h('ul.ach-near-list', near.map((a) => h('li',
      h('button.ach-near-item', { type: 'button', onclick: () => openDetail(a, all) },
        medal(a, 'sm'),
        h('span.ach-near-main',
          h('span.ach-near-title', a.title),
          progressBar(a.progress.value, a.progress.target, { label: `${a.title} progress` }),
          h('span.ach-near-meta', `${progressText(a)} · ${a.progress.pct}%`))))))
    : h('p.ach-muted.ach-empty-note', 'Start logging and your nearest badges will show up here.');
  return card({ title: 'Almost there', subtitle: 'Your closest locked badges', icon: 'target', className: 'ach-near' }, body);
}

function timelineSection(all) {
  const recent = recentUnlocks(8);
  const since = daysSinceLastUnlock();
  const subtitle = since == null ? 'Nothing unlocked yet' : since === 0 ? 'Latest unlock today' : `Latest unlock ${since} day${since === 1 ? '' : 's'} ago`;
  const body = recent.length
    ? h('ol.ach-timeline', recent.map((r) => {
      const full = all.find((a) => a.key === r.key);
      return h('li.ach-timeline-item',
        h('span', { class: `ach-timeline-dot tier-${r.tier}` }),
        h('button.ach-timeline-body', { type: 'button', onclick: () => full && openDetail(full, all) },
          h('span.ach-timeline-title', r.title),
          h('span.ach-timeline-meta',
            badge(TIERS[r.tier].label, 'neutral'),
            h('span', r.date ? relativeDay(r.date) : ''),
            h('span.ach-points', `+${r.points}`))));
    }))
    : emptyState({ icon: 'trophy', title: 'No badges yet', text: 'Log a habit, a mood or a glass of water to earn your first badge.' });
  return card({ title: 'Recent unlocks', subtitle, icon: 'clock', className: 'ach-recent' }, body);
}

function filterBar() {
  const categoryChips = h('div.pill-row.ach-cat-chips',
    chip('All areas', { active: filters.category === 'all', onClick: () => setFilter('category', 'all') }),
    CATEGORY_ORDER.map((id) => chip(CATEGORIES[id].label, {
      active: filters.category === id,
      onClick: () => setFilter('category', id),
    })));

  const tierSelect = select('tier', [{ value: 'all', label: 'All tiers' }, ...TIER_ORDER.map((t) => ({ value: t, label: TIERS[t].label }))],
    filters.tier, { onChange: (e) => setFilter('tier', e.target.value), className: 'ach-select' });
  tierSelect.setAttribute('aria-label', 'Filter by tier');

  const sortSelect = select('sort', SORT_OPTIONS, filters.sort, { onChange: (e) => setFilter('sort', e.target.value), className: 'ach-select' });
  sortSelect.setAttribute('aria-label', 'Sort badges');

  const search = searchBox(debounce((v) => setFilter('query', v), 150), { placeholder: 'Search badges…', value: filters.query });
  search.classList.add('ach-search');

  return h('div.ach-filters',
    h('div.ach-filter-row',
      search,
      segmented(STATUS_OPTIONS, filters.status, (v) => setFilter('status', v), { name: 'ach-status' }),
      tierSelect,
      sortSelect),
    categoryChips);
}

function badgeCard(a, all) {
  return h('button', {
    type: 'button',
    class: ['ach-badge', `tier-${a.tier}`, a.unlocked ? 'is-unlocked' : 'is-locked'],
    'aria-label': `${a.title}, ${a.tierInfo.label}, ${a.unlocked ? 'unlocked' : `locked, ${a.progress.pct}% complete`}`,
    onclick: () => openDetail(a, all),
  },
  h('span.ach-badge-tier', a.tierInfo.label),
  medal(a),
  h('span.ach-badge-title', a.title),
  h('span.ach-badge-desc', a.description),
  a.unlocked
    ? h('span.ach-badge-foot.is-done', icon('checkCircle', { size: 14 }), h('span', unlockedText(a)), h('span.ach-points', `+${a.points}`))
    : h('span.ach-badge-foot',
      progressBar(a.progress.value, a.progress.target, { label: `${a.title} progress` }),
      h('span.ach-badge-progress', progressText(a))));
}

function gridSection(all) {
  const list = applyFilters(all);
  const unlocked = list.filter((a) => a.unlocked).length;
  const summary = h('div.ach-grid-summary',
    h('span', `${list.length} badge${list.length === 1 ? '' : 's'}`, list.length ? ` · ${unlocked} unlocked` : ''),
    filtersActive() && button('Clear filters', { variant: 'ghost', size: 'sm', icon: 'x', onClick: () => { resetFilters(); renderGrid(); renderTop(); } }));
  const grid = list.length
    ? h('div.ach-grid', list.map((a) => badgeCard(a, all)))
    : emptyState({ icon: 'search', title: 'No badges match', text: 'Try a different area, tier or search term.' });
  return h('div.ach-grid-wrap', summary, grid);
}

/* ------------------------------------------------------------ Detail modal */

function openDetail(a, all) {
  const cat = a.categoryInfo;
  const series = all
    .filter((x) => x.category === a.category)
    .sort((x, y) => x.tierInfo.rank - y.tierInfo.rank || x.progress.target - y.progress.target);

  const statusBlock = a.unlocked
    ? h('div.ach-detail-status.is-done',
      icon('checkCircle', { size: 18 }),
      h('span', a.date ? `Unlocked on ${formatDay(a.date, { year: true })}` : 'Unlocked'))
    : h('div.ach-detail-status',
      h('div.between', h('span', 'Progress'), h('strong', `${a.progress.pct}%`)),
      progressBar(a.progress.value, a.progress.target, { label: 'Progress' }),
      h('small.ach-muted', `${progressText(a)} · ${formatValue(Math.max(0, a.progress.target - a.progress.value), a)} to go`));

  const body = h('div', { class: `ach-detail tier-${a.tier}` },
    h('div.ach-detail-hero',
      medal(a, 'lg'),
      h('div.ach-detail-heading',
        h('h3.ach-detail-title', a.title),
        h('div.cluster',
          h('span', { class: `ach-tier-tag tier-${a.tier}` }, a.tierInfo.label),
          badge(cat.label, 'accent'),
          badge(`${a.points} pts`, a.unlocked ? 'success' : 'neutral')))),
    h('p.ach-detail-desc', a.description),
    a.hint && h('div.callout', icon('info', { size: 18 }), h('span', a.hint)),
    statusBlock,
    series.length > 1 && h('div.ach-detail-series',
      h('h4', `${cat.label} badges`),
      h('ul', series.map((x) => h('li', { class: [x.key === a.key && 'is-current', x.unlocked && 'is-done'] },
        medal(x, 'sm'),
        h('span.ach-series-title', x.title),
        h('span.ach-series-state', x.unlocked ? 'Unlocked' : `${x.progress.pct}%`))))));

  const m = modal({
    title: 'Achievement',
    size: 'md',
    body,
    actions: [
      cat.path && button(`Go to ${cat.label}`, {
        variant: 'soft', icon: cat.icon,
        onClick: () => { m.close(); location.hash = `#${cat.path}`; },
      }),
      button('Close', { variant: 'primary', onClick: () => m.close() }),
    ].filter(Boolean),
  });
}

/* ------------------------------------------------------------ Page wiring */

let topEl = null;
let filterEl = null;
let gridEl = null;
let rootEl = null;

function scrollToGrid() {
  if (filterEl && filterEl.scrollIntoView) filterEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderTop(all = getAchievementStatus()) {
  if (!topEl) return;
  mount(topEl,
    heroSection(all),
    h('div.ach-overview',
      categorySection(all),
      h('div.ach-side', almostSection(all), timelineSection(all))));
}

function renderFilters() {
  if (filterEl) mount(filterEl, filterBar());
}

function renderGrid(all = getAchievementStatus()) {
  if (!gridEl) return;
  renderFilters();
  mount(gridEl, gridSection(all));
}

function setFilter(key, value) {
  if (filters[key] === value) return;
  filters[key] = value;
  const all = getAchievementStatus();
  if (key === 'query') {
    if (gridEl) mount(gridEl, gridSection(all));
    return;
  }
  renderGrid(all);
  if (key === 'tier' || key === 'category') renderTop(all);
}

function renderAll() {
  const all = getAchievementStatus();
  renderTop(all);
  renderGrid(all);
}

export default {
  id: 'achievements',
  path: '/achievements',
  title: 'Achievements',
  icon: 'trophy',
  section: 'Overview',
  order: 3,
  nav: true,
  render(root, ctx) {
    const bag = disposer();
    rootEl = root;
    const check = button('Check now', {
      variant: 'secondary', icon: 'refresh', size: 'sm',
      onClick: () => {
        const fresh = evaluateAll();
        if (!fresh.length) toast('All caught up. No new badges yet.', { tone: 'info' });
        renderAll();
      },
    });
    topEl = h('div.ach-top');
    filterEl = h('div.ach-filter-host', { id: 'ach-filters' });
    gridEl = h('div.ach-grid-host');
    mount(root,
      pageHeader('Achievements', 'Badges and levels you earn by showing up for yourself.', check),
      topEl,
      h('section.ach-collection',
        h('h3.section-title', 'Badge collection'),
        filterEl,
        gridEl));
    if (ctx && ctx.query && CATEGORIES[ctx.query.category]) filters.category = ctx.query.category;
    renderAll();

    const refresh = debounce(() => { if (rootEl === root) renderAll(); }, 150);
    bag(store.subscribe((change) => {
      if (change.type === 'error') return;
      refresh();
    }));
    return () => {
      bag.dispose();
      if (rootEl === root) {
        rootEl = null;
        topEl = null;
        filterEl = null;
        gridEl = null;
      }
    };
  },
};
