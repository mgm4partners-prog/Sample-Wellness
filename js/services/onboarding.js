// First-run onboarding: a short multi-step welcome that sets a name, units,
// theme, focus areas and key goals, then starts fresh or loads demo data.

import { h, mount, on } from '../core/dom.js';
import { modal, button, toast, segmented } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { navigate } from '../core/router.js';
import store from '../core/store.js';
import { generateDemoData, hasAnyData } from './demo.js';
import { initShortcuts } from './shortcuts.js';
import { goalField, parseGoalValue, displayGoalValue, inputBounds } from '../pages/settings/goalFields.js';

export const FOCUS_AREAS = [
  { id: 'habits', label: 'Habits', icon: 'habits', path: '/habits', text: 'Build routines that stick' },
  { id: 'mood', label: 'Mood', icon: 'smile', path: '/mood', text: 'Notice how you feel' },
  { id: 'journal', label: 'Journal', icon: 'book', path: '/journal', text: 'Reflect and write' },
  { id: 'sleep', label: 'Sleep', icon: 'moon', path: '/sleep', text: 'Rest better' },
  { id: 'water', label: 'Hydration', icon: 'droplet', path: '/water', text: 'Drink enough water' },
  { id: 'nutrition', label: 'Nutrition', icon: 'apple', path: '/nutrition', text: 'Eat with intention' },
  { id: 'workouts', label: 'Fitness', icon: 'dumbbell', path: '/workouts', text: 'Move more often' },
  { id: 'mindfulness', label: 'Mindfulness', icon: 'leaf', path: '/mindfulness', text: 'Breathe and slow down' },
  { id: 'focus', label: 'Focus', icon: 'timer', path: '/focus', text: 'Protect deep work' },
  { id: 'body', label: 'Body', icon: 'scale', path: '/body', text: 'Track measurements' },
  { id: 'medications', label: 'Medications', icon: 'pill', path: '/medications', text: 'Never miss a dose' },
];

const KEY_GOALS = ['waterGoalMl', 'sleepGoalHours', 'calorieGoal', 'workoutGoalPerWeek'];

const THEMES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const STEPS = [
  { id: 'welcome', title: 'Welcome' },
  { id: 'name', title: 'Your name' },
  { id: 'prefs', title: 'Units & theme' },
  { id: 'goals', title: 'Focus & goals' },
  { id: 'finish', title: 'All set' },
];

let active = null;

/** Show onboarding when this is a fresh install. Also starts global shortcuts. */
export function initOnboarding() {
  try { initShortcuts(); } catch (e) { console.error('Shortcuts failed to start', e); }
  const settings = store.getSettings();
  if (settings.onboarded || hasAnyData()) return;
  openOnboarding();
}

/** Open the onboarding flow (can also be launched from Settings). */
export function openOnboarding() {
  if (active) return active;
  const settings = store.getSettings();
  const state = {
    step: 0,
    name: settings.name || '',
    units: settings.units,
    theme: settings.theme,
    focus: new Set(Array.isArray(settings.focusAreas) ? settings.focusAreas : ['habits', 'sleep', 'water']),
    goals: Object.fromEntries(KEY_GOALS.map((k) => [k, settings[k]])),
    finished: false,
  };

  const indicator = h('ol.onboarding-steps', { 'aria-label': 'Progress' });
  const content = h('div.onboarding-content', { 'aria-live': 'polite' });
  const footer = h('div.onboarding-footer');
  const body = h('div.onboarding', indicator, content);

  const m = modal({
    title: 'Welcome to Wellness',
    size: 'md',
    body,
    actions: [footer],
    onClose: () => {
      offKeys();
      active = null;
      if (!state.finished) finish(state, { skipped: true });
    },
  });
  m.el.classList.add('onboarding-modal');
  active = m;

  const offKeys = on(m.el, 'keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      goNext();
    }
  });

  function goTo(step) {
    state.step = Math.max(0, Math.min(STEPS.length - 1, step));
    render();
  }

  function goNext() {
    const current = STEPS[state.step].id;
    if (current === 'goals' && !commitGoals()) return;
    if (current === 'finish') {
      complete(false);
      return;
    }
    goTo(state.step + 1);
  }

  function complete(withDemo, skipped = false) {
    state.finished = true;
    finish(state, { withDemo, skipped });
    m.close();
  }

  function render() {
    renderIndicator();
    const id = STEPS[state.step].id;
    const view = { welcome: viewWelcome, name: viewName, prefs: viewPrefs, goals: viewGoals, finish: viewFinish }[id](state);
    mount(content, view);
    renderFooter(id);
    requestAnimationFrame(() => {
      const first = content.querySelector('[autofocus], input:not([type=radio]):not([type=checkbox])') || footer.querySelector('.btn-primary');
      if (first) first.focus();
    });
  }

  function renderIndicator() {
    mount(indicator, STEPS.map((s, i) => h('li', {
      class: ['onboarding-step', i === state.step && 'is-current', i < state.step && 'is-done'],
      'aria-current': i === state.step ? 'step' : undefined,
    },
    h('span.onboarding-step-dot', i < state.step ? icon('check', { size: 12 }) : String(i + 1)),
    h('span.onboarding-step-label', s.title))));
  }

  function renderFooter(id) {
    const back = state.step > 0 ? button('Back', { variant: 'ghost', icon: 'chevronLeft', onClick: () => goTo(state.step - 1) }) : null;
    const skip = id !== 'finish' ? button('Skip setup', { variant: 'ghost', onClick: () => complete(false, true) }) : null;
    let primary;
    if (id === 'finish') {
      primary = [
        button('Explore with demo data', { variant: 'secondary', icon: 'sparkles', onClick: () => complete(true) }),
        button('Start fresh', { variant: 'primary', icon: 'arrowRight', onClick: () => complete(false) }),
      ];
    } else {
      primary = button(id === 'welcome' ? 'Get started' : 'Next', { variant: 'primary', icon: id === 'welcome' ? 'arrowRight' : 'chevronRight', onClick: goNext });
    }
    mount(footer,
      h('div.onboarding-footer-start', back, skip),
      h('div.onboarding-footer-end', primary));
  }

  function commitGoals() {
    let ok = true;
    for (const key of KEY_GOALS) {
      const inputEl = content.querySelector(`[name="${key}"]`);
      const errEl = content.querySelector(`[data-error-for="${key}"]`);
      const def = goalField(key);
      const { value, error } = parseGoalValue(def, inputEl.value);
      errEl.textContent = error || '';
      errEl.hidden = !error;
      inputEl.setAttribute('aria-invalid', String(!!error));
      if (error) {
        if (ok) inputEl.focus();
        ok = false;
      } else {
        state.goals[key] = value;
      }
    }
    return ok;
  }

  render();
  return m;
}

function viewWelcome() {
  return h('div.onboarding-welcome',
    h('div.onboarding-hero', icon('heart', { size: 36 })),
    h('h3.onboarding-title', 'A calm place for your daily wellbeing'),
    h('p.onboarding-lead', 'Track habits, mood, sleep, nutrition, workouts and more, all in one simple app. Setup takes less than a minute.'),
    h('ul.onboarding-points',
      h('li', icon('lock', { size: 18 }), h('div', h('strong', 'Private by design. '), 'Everything you enter stays in this browser on this device.')),
      h('li', icon('eye', { size: 18 }), h('div', h('strong', 'No tracking. '), 'No accounts, analytics, cookies or network requests.')),
      h('li', icon('download', { size: 18 }), h('div', h('strong', 'You own your data. '), 'Export a backup file or erase everything at any time in Settings.'))),
  );
}

function viewName(state) {
  const inputEl = h('input.input', {
    type: 'text', name: 'name', value: state.name, maxlength: 40, placeholder: 'e.g. Sam', autocomplete: 'off', autofocus: true,
    'aria-describedby': 'onboarding-name-hint',
    oninput: (e) => { state.name = e.target.value; preview.textContent = previewText(); },
  });
  const previewText = () => (state.name.trim() ? `Good to meet you, ${state.name.trim()}.` : 'You can leave this empty.');
  const preview = h('p.onboarding-preview', previewText());
  return h('div.stack',
    h('h3.onboarding-title', 'What should we call you?'),
    h('p.onboarding-lead', 'Used only for greetings on your dashboard. It never leaves this device.'),
    h('div.field', h('label.field-label', { for: 'onboarding-name' }, 'Display name (optional)'), Object.assign(inputEl, { id: 'onboarding-name' }),
      h('small.field-hint#onboarding-name-hint', 'Up to 40 characters.')),
    preview,
  );
}

function viewPrefs(state) {
  const unitExample = h('p.field-hint');
  const updateExample = () => {
    unitExample.textContent = state.units === 'imperial'
      ? 'Weights in lb, lengths in inches, water in fl oz, distances in miles.'
      : 'Weights in kg, lengths in cm, water in ml, distances in km.';
  };
  updateExample();
  return h('div.stack',
    h('h3.onboarding-title', 'Make it yours'),
    h('div.field',
      h('span.field-label', 'Units'),
      segmented([{ value: 'metric', label: 'Metric' }, { value: 'imperial', label: 'Imperial' }], state.units, (v) => {
        state.units = v;
        store.updateSettings({ units: v });
        updateExample();
      }, { name: 'onb-units' }),
      unitExample),
    h('div.field',
      h('span.field-label', 'Theme'),
      segmented(THEMES, state.theme, (v) => {
        state.theme = v;
        store.updateSettings({ theme: v });
      }, { name: 'onb-theme' }),
      h('small.field-hint', 'System follows your device setting. You can change this any time.')),
  );
}

function viewGoals(state) {
  const areas = h('div.onboarding-areas', { role: 'group', 'aria-label': 'Focus areas' }, FOCUS_AREAS.map((a) => {
    const id = `onb-area-${a.id}`;
    return h('label.onboarding-area', { for: id },
      h('input', { type: 'checkbox', id, value: a.id, checked: state.focus.has(a.id),
        onchange: (e) => { if (e.target.checked) state.focus.add(a.id); else state.focus.delete(a.id); } }),
      h('span.onboarding-area-card',
        icon(a.icon, { size: 20 }),
        h('span.onboarding-area-label', a.label),
        h('small', a.text)));
  }));

  const goals = h('div.onboarding-goals', KEY_GOALS.map((key) => {
    const def = goalField(key);
    const id = `onb-goal-${key}`;
    return h('div.field',
      h('label.field-label', { for: id }, def.label),
      h('div.onboarding-input-unit',
        h('input.input', { id, type: 'number', name: key, inputmode: 'decimal', value: displayGoalValue(def, state.goals[key]), ...inputBounds(def) }),
        h('span.onboarding-unit', def.unit())),
      h('small.form-error', { hidden: true, dataset: { errorFor: key }, role: 'alert' }));
  }));

  return h('div.stack',
    h('h3.onboarding-title', 'What would you like to focus on?'),
    h('p.onboarding-lead', 'Pick a few areas to start with. Every page stays available.'),
    areas,
    h('h4.onboarding-subtitle', 'Key daily goals'),
    goals,
  );
}

function viewFinish(state) {
  const picks = FOCUS_AREAS.filter((a) => state.focus.has(a.id));
  const name = state.name.trim();
  return h('div.onboarding-welcome',
    h('div.onboarding-hero', icon('sparkles', { size: 36 })),
    h('h3.onboarding-title', name ? `You're all set, ${name}!` : "You're all set!"),
    h('p.onboarding-lead', 'Start with an empty slate, or explore the app filled with 90 days of fictional sample data. You can erase demo data from Settings at any time.'),
    picks.length ? h('div.onboarding-summary',
      h('span.field-label', 'Your focus areas'),
      h('div.cluster', picks.map((a) => h('span.badge.badge-accent', a.label)))) : null,
    h('p.field-hint', 'Tip: press ? anywhere to see keyboard shortcuts.'),
  );
}

function finish(state, { withDemo = false, skipped = false } = {}) {
  const patch = { onboarded: true };
  if (!skipped) {
    patch.name = state.name.trim().slice(0, 40);
    patch.focusAreas = [...state.focus];
    Object.assign(patch, state.goals);
  }
  store.updateSettings(patch);
  if (withDemo) {
    try {
      generateDemoData({ days: 90 });
      toast('Demo data loaded. Explore freely, then clear it in Settings.', { tone: 'success', duration: 4500 });
      navigate('/');
    } catch (err) {
      console.error(err);
      toast('Could not create demo data.', { tone: 'error' });
    }
    return;
  }
  if (!skipped) {
    const first = FOCUS_AREAS.find((a) => state.focus.has(a.id));
    toast(state.name.trim() ? `Welcome, ${state.name.trim()}!` : 'Welcome to Wellness!', { tone: 'success' });
    navigate(first ? first.path : '/');
  }
}
