// Global keyboard shortcuts: "g" followed by a letter jumps to a page,
// "?" shows the help sheet, "/" focuses the page's search box.

import { h, on } from '../core/dom.js';
import { modal, button } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { navigate } from '../core/router.js';
import store from '../core/store.js';

const SEQUENCE_TIMEOUT_MS = 1200;

/** Navigation targets reached with "g" then the key. */
export const NAV_SHORTCUTS = [
  { key: 'd', path: '/', label: 'Dashboard', icon: 'home' },
  { key: 'i', path: '/insights', label: 'Insights', icon: 'chart' },
  { key: 'a', path: '/achievements', label: 'Achievements', icon: 'trophy' },
  { key: 'h', path: '/habits', label: 'Habits', icon: 'habits' },
  { key: 'o', path: '/goals', label: 'Goals', icon: 'target' },
  { key: 'm', path: '/mood', label: 'Mood', icon: 'smile' },
  { key: 'j', path: '/journal', label: 'Journal', icon: 'book' },
  { key: 'c', path: '/mindfulness', label: 'Mindfulness (calm)', icon: 'leaf' },
  { key: 'f', path: '/focus', label: 'Focus', icon: 'timer' },
  { key: 's', path: '/sleep', label: 'Sleep', icon: 'moon' },
  { key: 'w', path: '/water', label: 'Water', icon: 'droplet' },
  { key: 'n', path: '/nutrition', label: 'Nutrition', icon: 'apple' },
  { key: 'x', path: '/workouts', label: 'Workouts (exercise)', icon: 'dumbbell' },
  { key: 'b', path: '/body', label: 'Body', icon: 'scale' },
  { key: 'p', path: '/medications', label: 'Medications (pills)', icon: 'pill' },
  { key: ',', path: '/settings', label: 'Settings', icon: 'settings' },
];

/** Other single-key shortcuts. */
export const GENERAL_SHORTCUTS = [
  { keys: ['?'], label: 'Show keyboard shortcuts' },
  { keys: ['/'], label: 'Focus the search box on the current page' },
  { keys: ['t'], label: 'Toggle light / dark theme' },
  { keys: ['Esc'], label: 'Close dialog or menu' },
];

let initialized = false;
let pendingG = false;
let pendingTimer = null;
let helpOpen = null;

function isTypingTarget(el) {
  if (!el || el === document.body) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el.type || 'text').toLowerCase();
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(type);
  }
  return false;
}

function resetSequence() {
  pendingG = false;
  clearTimeout(pendingTimer);
  pendingTimer = null;
}

function startSequence() {
  pendingG = true;
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(resetSequence, SEQUENCE_TIMEOUT_MS);
}

function toggleTheme() {
  const { theme } = store.getSettings();
  const dark = theme === 'dark' || (theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  store.updateSettings({ theme: dark ? 'light' : 'dark' });
}

function focusSearch() {
  const view = document.getElementById('view') || document;
  const target = view.querySelector('input[type="search"], .search-box input');
  if (!target) return false;
  target.focus();
  if (target.select) target.select();
  return true;
}

function handleKeydown(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (isTypingTarget(e.target)) return;
  if (document.body.classList.contains('has-modal') && e.key !== '?') {
    resetSequence();
    return;
  }

  if (pendingG) {
    const target = NAV_SHORTCUTS.find((s) => s.key === e.key.toLowerCase());
    resetSequence();
    if (target) {
      e.preventDefault();
      navigate(target.path);
    }
    return;
  }

  switch (e.key) {
    case 'g':
      startSequence();
      break;
    case '?':
      e.preventDefault();
      showShortcutsHelp();
      break;
    case '/':
      if (focusSearch()) e.preventDefault();
      break;
    case 't':
      e.preventDefault();
      toggleTheme();
      break;
    default:
      break;
  }
}

function keyCaps(keys) {
  return h('span.kbd-combo', keys.map((k, i) => [i ? h('span.kbd-then', 'then') : null, h('kbd', k)]));
}

/** Build the shortcut reference list (used by the help modal and the Settings About tab). */
export function shortcutsList() {
  return h('div.shortcuts-help',
    h('section.shortcuts-group',
      h('h3.shortcuts-heading', 'General'),
      h('dl.shortcuts-list', GENERAL_SHORTCUTS.map((s) => h('div.shortcuts-row', h('dt', keyCaps(s.keys)), h('dd', s.label))))),
    h('section.shortcuts-group',
      h('h3.shortcuts-heading', 'Go to page'),
      h('dl.shortcuts-list', NAV_SHORTCUTS.map((s) => h('div.shortcuts-row',
        h('dt', keyCaps(['g', s.key])),
        h('dd', icon(s.icon, { size: 16 }), h('span', s.label)))))),
  );
}

/** Open the keyboard shortcuts help sheet (no-op if already open). */
export function showShortcutsHelp() {
  if (helpOpen) return helpOpen;
  helpOpen = modal({
    title: 'Keyboard shortcuts',
    size: 'md',
    body: [
      h('p.shortcuts-intro', 'Shortcuts work anywhere except while typing in a field.'),
      shortcutsList(),
    ],
    actions: [button('Done', { variant: 'primary', onClick: () => helpOpen && helpOpen.close() })],
    onClose: () => { helpOpen = null; },
  });
  return helpOpen;
}

/** Install the global key listener once. Returns a function that removes it. */
export function initShortcuts() {
  if (initialized) return () => {};
  initialized = true;
  const off = on(document, 'keydown', handleKeydown);
  const offBlur = on(window, 'blur', resetSequence);
  return () => {
    off();
    offBlur();
    resetSequence();
    initialized = false;
  };
}
