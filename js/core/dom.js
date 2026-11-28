// DOM helpers: a tiny hyperscript `h()` plus query and event utilities.

/**
 * Create an element.
 *   h('div.card#main', { onclick, class: 'x', style: {...}, dataset: {...} }, child, [children], 'text')
 * Props starting with "on" become event listeners. `html` sets innerHTML (trusted only).
 * Children may be strings, numbers, Nodes, arrays, null/false (skipped).
 */
export function h(tag, props, ...children) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) {
    if (props !== undefined) children.unshift(props);
    props = {};
  }
  const { tagName, id, classes } = parseTag(tag);
  const isSvg = SVG_TAGS.has(tagName);
  const el = isSvg ? document.createElementNS(SVG_NS, tagName) : document.createElement(tagName);
  if (id) el.id = id;
  if (classes.length) el.setAttribute('class', classes.join(' '));
  applyProps(el, props, isSvg);
  append(el, children);
  return el;
}

export const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'g', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'linearGradient', 'stop', 'title', 'ellipse', 'clipPath', 'mask', 'use']);

/** Create an SVG element with attributes. */
export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function parseTag(tag) {
  const m = tag.match(/^([a-zA-Z0-9-]+)?((?:[.#][\w-]+)*)$/);
  const tagName = (m && m[1]) || 'div';
  let id = null;
  const classes = [];
  const rest = (m && m[2]) || '';
  rest.replace(/([.#])([\w-]+)/g, (_, kind, name) => {
    if (kind === '#') id = name; else classes.push(name);
    return '';
  });
  return { tagName, id, classes };
}

function applyProps(el, props, isSvg) {
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'class' || key === 'className') {
      const cls = Array.isArray(value) ? value.filter(Boolean).join(' ') : value;
      const existing = el.getAttribute('class');
      el.setAttribute('class', existing ? `${existing} ${cls}` : cls);
    } else if (key === 'style' && typeof value === 'object') {
      for (const [sk, sv] of Object.entries(value)) {
        if (sv == null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv;
      }
    } else if (key === 'dataset') {
      for (const [dk, dv] of Object.entries(value)) el.dataset[dk] = dv;
    } else if (key === 'html') {
      el.innerHTML = value;
    } else if (key === 'text') {
      el.textContent = value;
    } else if (!isSvg && (key === 'value' || key === 'checked' || key === 'selected' || key === 'disabled' || key === 'hidden')) {
      el[key] = value;
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }
}

/** Append children (flattening arrays, skipping null/false). */
export function append(parent, children) {
  for (const child of [].concat(children)) {
    if (child == null || child === false || child === true) continue;
    if (Array.isArray(child)) append(parent, child);
    else parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

/** Remove all children. */
export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** Replace the content of `el` with `children`. */
export function mount(el, ...children) {
  clear(el);
  append(el, children);
  return el;
}

export const qs = (sel, root = document) => root.querySelector(sel);
export const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Add an event listener and return a function that removes it. */
export function on(target, type, handler, opts) {
  target.addEventListener(type, handler, opts);
  return () => target.removeEventListener(type, handler, opts);
}

/** Delegated event listener. */
export function delegate(root, type, selector, handler) {
  const fn = (e) => {
    const match = e.target.closest(selector);
    if (match && root.contains(match)) handler(e, match);
  };
  root.addEventListener(type, fn);
  return () => root.removeEventListener(type, fn);
}

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function debounce(fn, wait = 200) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

export function throttle(fn, wait = 100) {
  let last = 0;
  let timer;
  return (...args) => {
    const now = Date.now();
    const remaining = wait - (now - last);
    if (remaining <= 0) {
      last = now;
      fn(...args);
    } else {
      clearTimeout(timer);
      timer = setTimeout(() => { last = Date.now(); fn(...args); }, remaining);
    }
  };
}

/** Read all named fields of a form into a plain object (numbers parsed for type=number/range). */
export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') {
      if (form.querySelectorAll(`[name="${CSS.escape(el.name)}"]`).length > 1) {
        out[el.name] = out[el.name] || [];
        if (el.checked) out[el.name].push(el.value);
      } else {
        out[el.name] = el.checked;
      }
    } else if (el.type === 'radio') {
      if (el.checked) out[el.name] = el.value;
    } else if (el.type === 'number' || el.type === 'range') {
      out[el.name] = el.value === '' ? null : Number(el.value);
    } else if (el.tagName === 'SELECT' && el.multiple) {
      out[el.name] = Array.from(el.selectedOptions).map((o) => o.value);
    } else {
      out[el.name] = el.value;
    }
  }
  return out;
}

/** Create a cleanup bag: collect disposers and run them all at once. */
export function disposer() {
  const fns = [];
  const bag = (fn) => { if (typeof fn === 'function') fns.push(fn); return fn; };
  bag.dispose = () => { while (fns.length) { try { fns.pop()(); } catch (e) { console.error(e); } } };
  return bag;
}
