// Reusable UI components built on h().

import { h, formData, on } from './dom.js';
import { icon } from './icons.js';
import { today, addDays, relativeDay, formatDay } from './dates.js';
import { clamp } from './stats.js';

/* ---------------------------------------------------------------- Buttons */

/** button('Save', { variant: 'primary'|'ghost'|'danger'|'soft', icon: 'plus', size: 'sm', onClick }) */
export function button(label, { variant = 'secondary', icon: iconName, size, onClick, type = 'button', title, disabled, className = '', attrs = {} } = {}) {
  return h('button', {
    type,
    class: ['btn', `btn-${variant}`, size && `btn-${size}`, !label && 'btn-icon-only', className],
    onclick: onClick,
    title: title || (!label ? attrs['aria-label'] : undefined),
    disabled,
    ...attrs,
  }, iconName && icon(iconName, { size: size === 'sm' ? 16 : 18 }), label && h('span', label));
}

export function iconButton(iconName, label, onClick, { className = '', size = 18 } = {}) {
  return h('button', { type: 'button', class: `icon-btn ${className}`, 'aria-label': label, title: label, onclick: onClick }, icon(iconName, { size }));
}

/* ---------------------------------------------------------------- Layout */

export function pageHeader(title, subtitle, ...actions) {
  return h('div.page-header',
    h('div.page-header-text', h('h2.page-title', title), subtitle && h('p.page-subtitle', subtitle)),
    actions.length ? h('div.page-header-actions', actions) : null,
  );
}

export function card({ title, subtitle, actions, className = '', body, footer, icon: iconName } = {}, ...children) {
  return h('section', { class: `card ${className}` },
    (title || actions) && h('header.card-header',
      h('div.card-heading',
        iconName && h('span.card-icon', icon(iconName, { size: 18 })),
        h('div', title && h('h3.card-title', title), subtitle && h('p.card-subtitle', subtitle))),
      actions && h('div.card-actions', actions)),
    h('div.card-body', body, children),
    footer && h('footer.card-footer', footer),
  );
}

export function grid(cols, ...children) {
  return h('div', { class: `grid grid-${cols}` }, children);
}

export function emptyState({ icon: iconName = 'sparkles', title = 'Nothing here yet', text = '', action } = {}) {
  return h('div.empty-state',
    h('div.empty-icon', icon(iconName, { size: 32 })),
    h('h3', title),
    text && h('p', text),
    action,
  );
}

export function statTile({ label, value, unit, icon: iconName, trend, hint, tone, onClick } = {}) {
  const trendIcon = trend === 'up' ? 'trendUp' : trend === 'down' ? 'trendDown' : null;
  return h(onClick ? 'button' : 'div', { class: ['stat-tile', tone && `tone-${tone}`, onClick && 'is-clickable'], type: onClick ? 'button' : undefined, onclick: onClick },
    h('div.stat-top',
      iconName && h('span.stat-icon', icon(iconName, { size: 18 })),
      h('span.stat-label', label)),
    h('div.stat-value', h('span', value ?? '—'), unit && h('small.stat-unit', unit),
      trendIcon && h('span', { class: `stat-trend trend-${trend}` }, icon(trendIcon, { size: 16 }))),
    hint && h('div.stat-hint', hint),
  );
}

export function progressBar(value, max = 100, { label, tone, showValue = false } = {}) {
  const pct = max ? clamp((value / max) * 100, 0, 100) : 0;
  return h('div', { class: ['progress', tone && `tone-${tone}`], role: 'progressbar', 'aria-valuenow': Math.round(pct), 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': label || 'Progress' },
    h('div.progress-fill', { style: { width: `${pct}%` } }),
    showValue && h('span.progress-value', `${Math.round(pct)}%`));
}

export function badge(text, tone = 'neutral') {
  return h('span', { class: `badge badge-${tone}` }, text);
}

export function chip(text, { active = false, onClick, color } = {}) {
  return h('button', { type: 'button', class: ['chip', active && 'is-active'], 'aria-pressed': String(active), onclick: onClick, style: color ? { '--chip-color': color } : null }, text);
}

/* ---------------------------------------------------------------- Tabs */

/** tabs([{id,label}], activeId, onChange) */
export function tabs(items, activeId, onChange) {
  const el = h('div.tabs', { role: 'tablist' });
  for (const it of items) {
    el.appendChild(h('button', {
      type: 'button', role: 'tab', class: ['tab', it.id === activeId && 'is-active'],
      'aria-selected': String(it.id === activeId),
      onclick: () => {
        el.querySelectorAll('.tab').forEach((t) => { t.classList.remove('is-active'); t.setAttribute('aria-selected', 'false'); });
        const btn = el.querySelector(`[data-id="${it.id}"]`);
        btn.classList.add('is-active');
        btn.setAttribute('aria-selected', 'true');
        onChange(it.id);
      },
      dataset: { id: it.id },
    }, it.icon && icon(it.icon, { size: 16 }), it.label));
  }
  return el;
}

/** Segmented control: segmented(options, value, onChange) where options = [{value,label}] */
export function segmented(options, value, onChange, { name = 'seg' + Math.random().toString(36).slice(2, 6) } = {}) {
  const el = h('div.segmented', { role: 'radiogroup' });
  for (const opt of options) {
    const id = `${name}-${opt.value}`;
    el.appendChild(h('input', { type: 'radio', name, id, value: opt.value, checked: String(opt.value) === String(value), onchange: () => onChange(opt.value) }));
    el.appendChild(h('label', { for: id }, opt.label));
  }
  return el;
}

/* ---------------------------------------------------------------- Date navigation */

/** Day stepper: ‹ Today › with a hidden date input. onChange(newKey). */
export function dateStepper(key, onChange, { allowFuture = false } = {}) {
  const input = h('input.date-native', { type: 'date', value: key, max: allowFuture ? undefined : today(), 'aria-label': 'Pick a date',
    onchange: (e) => e.target.value && onChange(e.target.value) });
  const next = iconButton('chevronRight', 'Next day', () => onChange(addDays(key, 1)));
  if (!allowFuture && key >= today()) next.disabled = true;
  return h('div.date-stepper',
    iconButton('chevronLeft', 'Previous day', () => onChange(addDays(key, -1))),
    h('label.date-label', h('span', relativeDay(key)), h('small', formatDay(key)), input),
    next,
    key !== today() && button('Today', { variant: 'ghost', size: 'sm', onClick: () => onChange(today()) }),
  );
}

/* ---------------------------------------------------------------- Forms */

/** Labeled form field wrapper. */
export function field(label, control, { hint, className = '', id } = {}) {
  const ctlId = id || control.id || `f-${Math.random().toString(36).slice(2, 8)}`;
  if (control.tagName && ['INPUT', 'SELECT', 'TEXTAREA'].includes(control.tagName)) control.id = ctlId;
  return h('div', { class: `field ${className}` },
    h('label.field-label', { for: ctlId }, label),
    control,
    hint && h('small.field-hint', hint));
}

export function input(name, { type = 'text', value, placeholder, min, max, step, required, autofocus, list, maxlength, className = '' } = {}) {
  return h('input', { class: `input ${className}`, name, type, value: value ?? '', placeholder, min, max, step, required, autofocus, list, maxlength });
}

export function textarea(name, { value, placeholder, rows = 4, maxlength } = {}) {
  const el = h('textarea.input', { name, placeholder, rows, maxlength });
  el.value = value ?? '';
  return el;
}

/** select(name, [{value,label}] | ['a','b'], selectedValue) */
export function select(name, options, selected, { onChange, className = '' } = {}) {
  return h('select', { class: `input ${className}`, name, onchange: onChange },
    options.map((o) => {
      const opt = typeof o === 'object' ? o : { value: o, label: o };
      return h('option', { value: opt.value, selected: String(opt.value) === String(selected) }, opt.label);
    }));
}

export function checkbox(name, label, checked, { value } = {}) {
  return h('label.check', h('input', { type: 'checkbox', name, checked: !!checked, value }), h('span', label));
}

/** Multi-choice chip group producing checkboxes with the same name. */
export function chipChoices(name, options, selected = []) {
  const set = new Set(selected);
  return h('div.chip-choices', options.map((o) => {
    const opt = typeof o === 'object' ? o : { value: o, label: o };
    return h('label.chip-choice', h('input', { type: 'checkbox', name, value: opt.value, checked: set.has(opt.value) }), h('span', opt.label));
  }));
}

/** 1..max rating as radio buttons with optional labels/emoji. */
export function ratingInput(name, value, { max = 5, labels = [], symbols = [] } = {}) {
  const wrap = h('div.rating', { role: 'radiogroup' });
  for (let i = 1; i <= max; i++) {
    const id = `${name}-r${i}-${Math.random().toString(36).slice(2, 5)}`;
    wrap.appendChild(h('input', { type: 'radio', name, id, value: i, checked: Number(value) === i }));
    wrap.appendChild(h('label', { for: id, title: labels[i - 1] || String(i) },
      h('span.rating-symbol', symbols[i - 1] || String(i)),
      labels[i - 1] && h('small', labels[i - 1])));
  }
  return wrap;
}

/** Range slider with live value readout. */
export function slider(name, { value = 0, min = 0, max = 10, step = 1, format = (v) => v } = {}) {
  const out = h('output.slider-value', format(value));
  const el = h('input.slider', { type: 'range', name, min, max, step, value, oninput: (e) => (out.textContent = format(Number(e.target.value))) });
  return h('div.slider-wrap', el, out);
}

/** Wrap rows of fields side by side. */
export function row(...children) {
  return h('div.form-row', children);
}

/* ---------------------------------------------------------------- Modal */

let modalStack = [];

/**
 * Open a modal. Returns { close, el }.
 * modal({ title, body, actions:[nodes], onClose, size:'sm'|'md'|'lg' })
 */
export function modal({ title, body, actions, onClose, size = 'md', dismissable = true } = {}) {
  const root = document.getElementById('modal-root');
  const previouslyFocused = document.activeElement;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    offKey();
    overlay.classList.add('is-leaving');
    setTimeout(() => overlay.remove(), 150);
    modalStack = modalStack.filter((m) => m !== api);
    if (!modalStack.length) document.body.classList.remove('has-modal');
    if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
    onClose && onClose();
  };
  const dialog = h('div', { class: `modal modal-${size}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Dialog' },
    h('header.modal-header', h('h2.modal-title', title || ''), dismissable && iconButton('x', 'Close', close)),
    h('div.modal-body', body),
    actions && h('footer.modal-footer', actions),
  );
  const overlay = h('div.modal-overlay', { onmousedown: (e) => { if (dismissable && e.target === overlay) close(); } }, dialog);
  const offKey = on(document, 'keydown', (e) => {
    if (modalStack[modalStack.length - 1] !== api) return;
    if (e.key === 'Escape' && dismissable) { e.preventDefault(); close(); }
    if (e.key === 'Tab') trapFocus(e, dialog);
  });
  root.appendChild(overlay);
  document.body.classList.add('has-modal');
  const api = { close, el: dialog };
  modalStack.push(api);
  requestAnimationFrame(() => {
    const focusable = dialog.querySelector('[autofocus], input:not([type=hidden]), select, textarea, button.btn-primary') || dialog.querySelector('button');
    focusable && focusable.focus();
  });
  return api;
}

function trapFocus(e, container) {
  const items = Array.from(container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'))
    .filter((el) => el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/** Promise-based confirmation dialog. */
export function confirmDialog({ title = 'Are you sure?', message = '', confirmLabel = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const m = modal({
      title, size: 'sm',
      body: h('p.confirm-text', message),
      onClose: () => resolve(result),
      actions: [
        button('Cancel', { variant: 'ghost', onClick: () => m.close() }),
        button(confirmLabel, { variant: danger ? 'danger' : 'primary', onClick: () => { result = true; m.close(); } }),
      ],
    });
  });
}

/**
 * Modal with a form. `fields` is an array of nodes (use field()/input() etc).
 * onSubmit(values, form) may return false to keep the modal open, or a string error to display.
 */
export function formModal({ title, fields, submitLabel = 'Save', onSubmit, size = 'md', extraActions = [] } = {}) {
  const error = h('p.form-error', { hidden: true });
  const form = h('form.form', { novalidate: false }, fields, error);
  let m;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const res = onSubmit(formData(form), form);
    if (typeof res === 'string') {
      error.textContent = res;
      error.hidden = false;
      return;
    }
    if (res !== false) m.close();
  });
  // The footer lives outside <form>, so submit programmatically; a hidden submit keeps Enter-to-save working.
  form.appendChild(h('button', { type: 'submit', hidden: true, tabindex: '-1', 'aria-hidden': 'true' }));
  const submitBtn = button(submitLabel, { variant: 'primary', onClick: () => form.requestSubmit() });
  m = modal({ title, size, body: form, actions: [...extraActions, button('Cancel', { variant: 'ghost', onClick: () => m.close() }), submitBtn] });
  return m;
}

/* ---------------------------------------------------------------- Toast */

export function toast(message, { tone = 'info', duration = 3000, action } = {}) {
  const root = document.getElementById('toast-root');
  const iconName = tone === 'success' ? 'checkCircle' : tone === 'error' ? 'alert' : tone === 'celebrate' ? 'trophy' : 'info';
  const el = h('div', { class: `toast toast-${tone}` },
    icon(iconName, { size: 18 }),
    h('span.toast-text', message),
    action && h('button.toast-action', { type: 'button', onclick: () => { action.onClick(); dismiss(); } }, action.label),
  );
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));
  const dismiss = () => {
    el.classList.remove('is-visible');
    setTimeout(() => el.remove(), 250);
  };
  setTimeout(dismiss, duration);
  return dismiss;
}

/* ---------------------------------------------------------------- Menus & misc */

/** Simple dropdown menu: menu(triggerNode, [{label, icon, onClick, danger}]) */
export function dropdown(trigger, items) {
  const wrap = h('div.dropdown');
  const list = h('div.dropdown-menu', { role: 'menu', hidden: true },
    items.map((it) => h('button', { type: 'button', role: 'menuitem', class: ['dropdown-item', it.danger && 'is-danger'], onclick: () => { close(); it.onClick(); } },
      it.icon && icon(it.icon, { size: 16 }), it.label)));
  const close = () => { list.hidden = true; document.removeEventListener('click', outside, true); };
  const outside = (e) => { if (!wrap.contains(e.target)) close(); };
  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    list.hidden = !list.hidden;
    if (!list.hidden) document.addEventListener('click', outside, true);
  });
  wrap.append(trigger, list);
  return wrap;
}

/** A "more" (⋯) button with menu items. */
export function moreMenu(items, label = 'More actions') {
  return dropdown(h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label }, icon('more', { size: 18 })), items);
}

/** Search box that calls onInput(value). */
export function searchBox(onInput, { placeholder = 'Search…', value = '' } = {}) {
  return h('label.search-box', icon('search', { size: 16 }),
    h('input', { type: 'search', placeholder, value, 'aria-label': placeholder, oninput: (e) => onInput(e.target.value.trim()) }));
}

/** List row with optional leading icon/color, title, meta and trailing nodes. */
export function listItem({ title, meta, leading, trailing, onClick, className = '' } = {}) {
  return h(onClick ? 'button' : 'div', { type: onClick ? 'button' : undefined, class: `list-item ${className} ${onClick ? 'is-clickable' : ''}`, onclick: onClick },
    leading && h('div.list-leading', leading),
    h('div.list-main', h('div.list-title', title), meta && h('div.list-meta', meta)),
    trailing && h('div.list-trailing', trailing));
}

export function colorDot(color, size = 10) {
  return h('span.color-dot', { style: { background: color, width: `${size}px`, height: `${size}px` } });
}

export const PALETTE = ['#0f766e', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#9333ea', '#dc2626', '#4f46e5', '#65a30d'];

export function colorPicker(name, value) {
  return h('div.color-picker', PALETTE.map((c, i) => {
    const id = `${name}-c${i}-${Math.random().toString(36).slice(2, 5)}`;
    return [
      h('input', { type: 'radio', name, id, value: c, checked: c === value || (!value && i === 0) }),
      h('label', { for: id, style: { background: c }, title: c }),
    ];
  }));
}

/** Download a text blob as a file. */
export function downloadFile(filename, content, mime = 'application/json') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Ask the user to pick a file; resolves with its text. */
export function pickTextFile(accept = '.json,application/json') {
  return new Promise((resolve, reject) => {
    const inp = h('input', { type: 'file', accept, style: { display: 'none' } });
    inp.addEventListener('change', () => {
      const file = inp.files[0];
      inp.remove();
      if (!file) return reject(new Error('No file selected'));
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
    document.body.appendChild(inp);
    inp.click();
  });
}
