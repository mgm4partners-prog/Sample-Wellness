// Settings › Profile: local display name plus a summary of tracked history.

import { h, mount, debounce } from '../../core/dom.js';
import { card, button, toast } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import store, { COLLECTIONS } from '../../core/store.js';
import { formatDay, diffDays, today, greeting } from '../../core/dates.js';

const MAX_NAME = 40;

function historySummary() {
  let first = null;
  let total = 0;
  const days = new Set();
  for (const c of COLLECTIONS) {
    if (c === 'achievements') continue;
    for (const r of store.list(c)) {
      total++;
      if (r.date) {
        days.add(r.date);
        if (!first || r.date < first) first = r.date;
      }
    }
  }
  return { first, total, activeDays: days.size };
}

function initials(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Render the Profile tab. Returns a cleanup function. */
export function renderProfile(container) {
  const wrap = h('div.settings-section.settings-profile');
  const settings = store.getSettings();
  let saved = settings.name || '';

  const avatar = h('div.settings-avatar', { 'aria-hidden': 'true' });
  const greet = h('p.settings-greeting');
  const counter = h('small.field-hint', { id: 'settings-name-count' });
  const saveBtn = button('Save name', { variant: 'primary', icon: 'check', type: 'submit', disabled: true });

  const nameInput = h('input.input', {
    id: 'settings-name', name: 'name', type: 'text', maxlength: MAX_NAME, autocomplete: 'off',
    placeholder: 'How should we greet you?', value: saved, 'aria-describedby': 'settings-name-count',
  });

  const updatePreview = () => {
    const v = nameInput.value.trim();
    const ini = initials(v);
    mount(avatar, ini ? h('span', ini) : icon('user', { size: 28 }));
    greet.textContent = v ? `${greeting()}, ${v}.` : `${greeting()}.`;
    counter.textContent = `${nameInput.value.length}/${MAX_NAME} characters · stored only on this device`;
    saveBtn.disabled = v === saved;
  };

  const save = () => {
    const v = nameInput.value.trim().slice(0, MAX_NAME);
    store.updateSettings({ name: v });
    saved = v;
    nameInput.value = v;
    updatePreview();
    toast(v ? 'Name saved.' : 'Name removed.', { tone: 'success' });
  };

  const form = h('form.form.settings-profile-form', {
    onsubmit: (e) => { e.preventDefault(); save(); },
  },
  h('div.field',
    h('label.field-label', { for: 'settings-name' }, 'Display name'),
    nameInput,
    counter),
  h('div.cluster',
    saveBtn,
    button('Clear', { variant: 'ghost', onClick: () => { nameInput.value = ''; updatePreview(); nameInput.focus(); } })));

  nameInput.addEventListener('input', updatePreview);

  const stats = h('dl.kv.settings-history');
  const drawStats = () => {
    const { first, total, activeDays } = historySummary();
    mount(stats,
      h('dt', 'Tracking since'), h('dd', first ? formatDay(first) : 'Not started'),
      h('dt', 'Days since first entry'), h('dd', first ? String(diffDays(first, today()) + 1) : '—'),
      h('dt', 'Days with entries'), h('dd', activeDays.toLocaleString()),
      h('dt', 'Total entries'), h('dd', total.toLocaleString()));
  };

  const onboardingBtn = button('Replay welcome tour', {
    variant: 'secondary', icon: 'sparkles',
    onClick: () => import('../../services/onboarding.js').then((m) => m.openOnboarding && m.openOnboarding()),
  });

  wrap.append(
    h('div.grid.grid-2.settings-grid',
      card({ title: 'Profile', icon: 'user', subtitle: 'Your name is used for greetings only' },
        h('div.settings-profile-head', avatar, greet),
        form),
      card({ title: 'Your journey', icon: 'calendar', subtitle: 'A quick look at your history' },
        stats,
        h('div.divider'),
        h('p.settings-muted', 'New here or want a refresher? Walk through the welcome steps again.'),
        onboardingBtn)),
  );
  updatePreview();
  drawStats();
  container.appendChild(wrap);

  const refresh = debounce(drawStats, 300);
  return store.subscribe((change) => {
    if (change.type === 'settings') {
      const name = change.settings.name || '';
      if (name !== saved && document.activeElement !== nameInput) {
        saved = name;
        nameInput.value = name;
        updatePreview();
      }
      return;
    }
    refresh();
  });
}
