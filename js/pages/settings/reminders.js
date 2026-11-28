// Settings › Reminders: in-app reminder toggle and browser notification permission.

import { h, mount, debounce } from '../../core/dom.js';
import { card, button, toast, badge, listItem, colorDot } from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import store from '../../core/store.js';
import { formatTime, weekday, today } from '../../core/dates.js';

const PERMISSION_TEXT = {
  granted: { label: 'Allowed', tone: 'success', text: 'Wellness can show system notifications while this tab is open.' },
  denied: { label: 'Blocked', tone: 'danger', text: 'Notifications are blocked for this site. You can allow them again from your browser\'s site settings.' },
  default: { label: 'Not requested', tone: 'neutral', text: 'Allow notifications to get reminders even when this tab is in the background.' },
  unsupported: { label: 'Unavailable', tone: 'warning', text: 'This browser does not support notifications. In-app reminders still work while the app is open.' },
};

function permissionState() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

async function requestPermission() {
  try {
    const mod = await import('../../services/reminders.js');
    if (mod && typeof mod.requestNotificationPermission === 'function') {
      return await mod.requestNotificationPermission();
    }
  } catch (err) {
    console.warn('Reminders service unavailable, asking the browser directly.', err);
  }
  if ('Notification' in window && typeof Notification.requestPermission === 'function') {
    return Notification.requestPermission();
  }
  return 'unsupported';
}

function sendTest() {
  if (permissionState() !== 'granted') return;
  try {
    const n = new Notification('Wellness', { body: 'Notifications are working. Nice!', tag: 'wellness-test' });
    setTimeout(() => n.close(), 5000);
  } catch {
    toast('Your browser only allows notifications from an installed app or service worker.', { tone: 'error', duration: 4500 });
  }
}

/** Collect today's scheduled reminder sources (habits with a time, active medications). */
function upcomingSources() {
  const wd = weekday(today());
  const items = [];
  for (const habit of store.list('habits')) {
    if (habit.archived || !habit.reminderTime) continue;
    const days = Array.isArray(habit.days) && habit.days.length ? habit.days : [0, 1, 2, 3, 4, 5, 6];
    items.push({ time: habit.reminderTime, title: habit.name, meta: days.includes(wd) ? 'Habit · today' : 'Habit · not scheduled today', color: habit.color, kind: 'habits' });
  }
  for (const med of store.list('meds')) {
    if (med.active === false || !Array.isArray(med.times)) continue;
    const days = Array.isArray(med.days) && med.days.length ? med.days : [0, 1, 2, 3, 4, 5, 6];
    for (const t of med.times) {
      items.push({ time: t, title: `${med.name}${med.dose ? ` ${med.dose}${med.unit ? ' ' + med.unit : ''}` : ''}`, meta: days.includes(wd) ? 'Medication · today' : 'Medication · not scheduled today', color: med.color, kind: 'pill' });
    }
  }
  return items.sort((a, b) => a.time.localeCompare(b.time));
}

/** Render the Reminders tab. Returns a cleanup function. */
export function renderReminders(container) {
  const wrap = h('div.settings-section.settings-reminders');
  const permissionBox = h('div.settings-permission');
  const sourcesBox = h('div');

  const toggle = h('input', {
    type: 'checkbox', role: 'switch', id: 'settings-reminders-toggle', checked: !!store.getSettings().reminders,
    onchange: (e) => {
      store.updateSettings({ reminders: e.target.checked });
      toast(e.target.checked ? 'Reminders turned on.' : 'Reminders turned off.', { tone: 'success', duration: 1800 });
      drawSources();
    },
  });

  const drawPermission = () => {
    const state = permissionState();
    const info = PERMISSION_TEXT[state] || PERMISSION_TEXT.default;
    const enableBtn = button(state === 'granted' ? 'Notifications enabled' : 'Enable browser notifications', {
      variant: state === 'granted' ? 'soft' : 'primary', icon: 'bell',
      disabled: state === 'granted' || state === 'denied' || state === 'unsupported',
      onClick: async () => {
        enableBtn.disabled = true;
        const result = await requestPermission();
        if (result === 'granted') toast('Browser notifications enabled.', { tone: 'success' });
        else if (result === 'denied') toast('Notifications were blocked.', { tone: 'error' });
        drawPermission();
      },
    });
    mount(permissionBox,
      h('div.between.settings-row-wrap',
        h('div', h('strong', 'Browser notifications '), badge(info.label, info.tone), h('p.settings-muted', info.text)),
        h('div.cluster',
          enableBtn,
          state === 'granted' ? button('Send test', { variant: 'ghost', icon: 'bell', onClick: sendTest }) : null)));
  };

  const drawSources = () => {
    const enabled = !!store.getSettings().reminders;
    const sources = upcomingSources();
    mount(sourcesBox,
      !enabled ? h('div.callout.is-warning', icon('alert', { size: 18 }), h('p', 'Reminders are off. The times below are saved but nothing will remind you.')) : null,
      sources.length
        ? h('div.list.settings-reminder-list', sources.map((s) => listItem({
          leading: h('span.settings-reminder-icon', s.color ? colorDot(s.color, 10) : null, icon(s.kind, { size: 16 })),
          title: s.title,
          meta: s.meta,
          trailing: h('span.settings-reminder-time', formatTime(s.time)),
        })))
        : h('p.settings-muted', 'No reminder times set yet. Add a reminder time to a habit or a schedule to a medication.'));
  };

  wrap.append(
    card({ title: 'Reminders', icon: 'bell', subtitle: 'Gentle nudges for habits and medications' },
      h('label.settings-switch-row', { for: 'settings-reminders-toggle' },
        h('span.settings-switch-text',
          h('strong', 'In-app reminders'),
          h('small.settings-muted', 'Show reminders inside Wellness at the times you set on habits and medications.')),
        h('span.settings-switch', toggle, h('span.settings-switch-track', { 'aria-hidden': 'true' }, h('span.settings-switch-thumb')))),
      h('div.divider'),
      permissionBox,
      h('p.field-hint', 'Notifications are generated by this page on your device. Nothing is sent to a server.')),
    card({ title: 'Scheduled reminder times', icon: 'clock', subtitle: 'From your habits and active medications' }, sourcesBox),
  );
  drawPermission();
  drawSources();
  container.appendChild(wrap);

  const refresh = debounce(drawSources, 250);
  const onVisible = () => { if (document.visibilityState === 'visible') drawPermission(); };
  document.addEventListener('visibilitychange', onVisible);
  const unsubscribe = store.subscribe((change) => {
    if (change.type === 'settings' || change.type === 'reset') toggle.checked = !!store.getSettings().reminders;
    if (change.type === 'reset' || ['habits', 'meds'].includes(change.collection) || change.type === 'settings') refresh();
  });
  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', onVisible);
  };
}
