// Hash-based router. Pages are plain objects:
//   { id, path, title, icon, nav, order, section, render(root, ctx) -> cleanup? }
// ctx = { params, query, navigate, setActions(nodes), setTitle(text) }

const routes = [];
let current = null;
let currentCleanup = null;
const hooks = { beforeRender: [], afterRender: [] };

export function register(page) {
  if (!page || !page.path || typeof page.render !== 'function') {
    throw new Error(`Invalid page definition: ${page && page.id}`);
  }
  const keys = [];
  const pattern = new RegExp('^' + page.path.replace(/\/:([\w]+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; }) + '/?$');
  routes.push({ page, pattern, keys });
}

export function pages() {
  return routes.map((r) => r.page);
}

export function navigate(path, { replace = false } = {}) {
  const target = '#' + (path.startsWith('/') ? path : '/' + path);
  if (replace) history.replaceState(null, '', target);
  else if (location.hash !== target) location.hash = target;
  else resolve();
  if (replace) resolve();
}

export function currentPath() {
  return (location.hash.slice(1) || '/').split('?')[0];
}

export function currentQuery() {
  const q = location.hash.split('?')[1] || '';
  return Object.fromEntries(new URLSearchParams(q));
}

export function onRoute(phase, fn) {
  hooks[phase].push(fn);
}

function match(path) {
  for (const r of routes) {
    const m = path.match(r.pattern);
    if (m) {
      const params = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      return { page: r.page, params };
    }
  }
  return null;
}

let viewEl;
let actionsEl;
let titleEl;
let fallbackPath = '/';

export function start({ view, actions, title, fallback = '/' }) {
  viewEl = view;
  actionsEl = actions;
  titleEl = title;
  fallbackPath = fallback;
  window.addEventListener('hashchange', resolve);
  resolve();
}

/** Re-render the current page (e.g. after a global data reset). */
export function refresh() {
  resolve(true);
}

function resolve(force) {
  const path = currentPath();
  const found = match(path);
  if (!found) {
    navigate(fallbackPath, { replace: true });
    return;
  }
  if (!force && current && current.path === path && current.queryString === location.hash.split('?')[1]) return;

  if (typeof currentCleanup === 'function') {
    try { currentCleanup(); } catch (e) { console.error(e); }
  }
  currentCleanup = null;

  const { page, params } = found;
  current = { path, page, params, queryString: location.hash.split('?')[1] };
  hooks.beforeRender.forEach((fn) => fn(page));

  viewEl.innerHTML = '';
  actionsEl.innerHTML = '';
  viewEl.className = `view view-${page.id}`;
  setTitle(page.title);

  const ctx = {
    params,
    query: currentQuery(),
    navigate,
    setTitle,
    setActions: (...nodes) => {
      actionsEl.innerHTML = '';
      nodes.flat().filter(Boolean).forEach((n) => actionsEl.appendChild(n));
    },
  };
  try {
    currentCleanup = page.render(viewEl, ctx);
  } catch (err) {
    console.error(err);
    viewEl.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'card error-card';
    box.textContent = `Something went wrong loading this page: ${err.message}`;
    viewEl.appendChild(box);
  }
  viewEl.scrollTop = 0;
  window.scrollTo(0, 0);
  hooks.afterRender.forEach((fn) => fn(page));
}

function setTitle(text) {
  if (titleEl) titleEl.textContent = text;
  document.title = text === 'Wellness' ? 'Wellness' : `${text} · Wellness`;
}
