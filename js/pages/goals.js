// Goals page: overview with filters and sorting, plus per-goal detail via ?id=.

import { h, mount, on } from '../core/dom.js';
import store from '../core/store.js';
import { button } from '../core/ui.js';
import { STATUS_OPTIONS, SORT_OPTIONS, allGoals } from './goals/model.js';
import { renderGoalList, renderGoalResults } from './goals/list.js';
import { renderGoalDetail } from './goals/detail.js';
import { openGoalForm } from './goals/form.js';

const PREFS_KEY = 'wellness.goals.view';

function loadPrefs() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PREFS_KEY) || '{}');
    return {
      status: STATUS_OPTIONS.some((s) => s.value === saved.status) ? saved.status : 'active',
      sort: SORT_OPTIONS.some((s) => s.value === saved.sort) ? saved.sort : 'deadline',
      category: typeof saved.category === 'string' ? saved.category : 'all',
    };
  } catch {
    return { status: 'active', sort: 'deadline', category: 'all' };
  }
}

function savePrefs({ status, sort, category }) {
  try { sessionStorage.setItem(PREFS_KEY, JSON.stringify({ status, sort, category })); } catch { /* preference is not kept */ }
}

function subtitleText() {
  const goals = allGoals();
  if (!goals.length) return 'Turn intentions into measurable progress.';
  const active = goals.filter((g) => g.status === 'active').length;
  const done = goals.filter((g) => g.status === 'completed').length;
  return `${active} active · ${done} completed`;
}

export default {
  id: 'goals',
  path: '/goals',
  title: 'Goals',
  icon: 'target',
  section: 'Build',
  order: 11,
  nav: true,
  render(root, ctx) {
    if (ctx.query.id) return renderGoalDetail(root, ctx, ctx.query.id);

    const state = { ...loadPrefs(), query: '' };
    if (STATUS_OPTIONS.some((s) => s.value === ctx.query.status)) state.status = ctx.query.status;

    const openDetail = (goal) => ctx.navigate(`/goals?id=${encodeURIComponent(goal.id)}`);
    const newGoal = () => openGoalForm({ onSaved: (goal) => openDetail(goal) });
    const createButton = () => button('New goal', { variant: 'primary', icon: 'plus', onClick: newGoal });

    ctx.setActions(createButton());

    const subtitleEl = h('p.page-subtitle');
    const bodyEl = h('div.goals-body');

    const listOptions = () => ({ state, update, onOpen: openDetail, onCreate: createButton() });

    function render() {
      subtitleEl.textContent = subtitleText();
      renderGoalList(bodyEl, listOptions());
    }

    function update(patch, { resultsOnly = false } = {}) {
      Object.assign(state, patch);
      savePrefs(state);
      if (!resultsOnly || !renderGoalResults(bodyEl, listOptions())) render();
    }

    mount(root,
      h('div.page-header', h('div.page-header-text', h('h2.page-title', 'Goals'), subtitleEl)),
      bodyEl);
    render();

    const unsubscribe = store.subscribe((change) => {
      if (change.type === 'reset' || change.collection === 'goals' || change.collection === 'goalLogs') render();
    });
    const offKey = on(document, 'keydown', (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.body.classList.contains('has-modal')) return;
      const t = e.target;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        newGoal();
      } else if (e.key === '/') {
        const search = bodyEl.querySelector('.search-box input');
        if (search) { e.preventDefault(); search.focus(); }
      }
    });

    return () => {
      unsubscribe();
      offKey();
    };
  },
};
