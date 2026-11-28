// Settings › Data: backups, CSV export, storage usage, clearing and demo data.

import { h, mount, debounce } from '../../core/dom.js';
import {
  card, button, toast, modal, confirmDialog, downloadFile, pickTextFile, progressBar, badge, select, field,
} from '../../core/ui.js';
import { icon } from '../../core/icons.js';
import store, { COLLECTIONS } from '../../core/store.js';
import { formatDay } from '../../core/dates.js';
import { generateDemoData } from '../../services/demo.js';
import {
  COLLECTION_INFO, collectionLabel, datedFilename, formatBytes, toCSV, analyzeBackup,
} from './backup.js';

/** Typical per-origin localStorage limit in most browsers. */
const STORAGE_LIMIT_BYTES = 5 * 1024 * 1024;
const CONFIRM_WORD = 'DELETE';

function counts() {
  return Object.fromEntries(COLLECTIONS.map((c) => [c, store.list(c).length]));
}

function lastEntryDate(collection) {
  let latest = '';
  for (const r of store.list(collection)) {
    const d = r.date || (r.createdAt ? r.createdAt.slice(0, 10) : '');
    if (d > latest) latest = d;
  }
  return latest || null;
}

/* ------------------------------------------------------------------ Actions */

function exportBackup() {
  const snapshot = store.exportData();
  const total = COLLECTIONS.reduce((s, c) => s + (snapshot.data[c] || []).length, 0);
  downloadFile(datedFilename('wellness-backup', 'json'), JSON.stringify(snapshot, null, 2), 'application/json');
  toast(`Backup downloaded (${total.toLocaleString()} records).`, { tone: 'success' });
}

function exportCSV(collection) {
  const items = store.list(collection);
  if (!items.length) {
    toast(`${collectionLabel(collection)} has no records to export.`);
    return;
  }
  downloadFile(datedFilename(`wellness-${collection}`, 'csv'), toCSV(items), 'text/csv;charset=utf-8');
  toast(`${collectionLabel(collection)} exported as CSV.`, { tone: 'success' });
}

async function importBackup() {
  let text;
  try {
    text = await pickTextFile('.json,application/json');
  } catch {
    return;
  }
  const report = analyzeBackup(text, counts());
  if (!report.ok) {
    const m = modal({
      title: 'Cannot import this file',
      size: 'sm',
      body: h('div.callout.is-warning', icon('alert', { size: 18 }), h('p', report.error)),
      actions: [button('Close', { variant: 'primary', onClick: () => m.close() })],
    });
    return;
  }
  showImportPreview(report);
}

function showImportPreview(report) {
  const rows = report.rows.filter((r) => r.incoming || r.current || r.invalid);
  const body = h('div.view-settings-import.stack',
    h('div.callout', icon('info', { size: 18 }),
      h('p', 'Importing replaces all current data and settings with the contents of this backup. Consider exporting a backup of your current data first.')),
    h('dl.kv',
      h('dt', 'Backup created'), h('dd', report.exportedAt ? report.exportedAt.toLocaleString() : 'Unknown'),
      h('dt', 'Records to import'), h('dd', report.totals.incoming.toLocaleString()),
      h('dt', 'Records now on this device'), h('dd', report.totals.current.toLocaleString()),
      h('dt', 'Settings'), h('dd', report.settingsKeys ? `${report.settingsKeys} values` : 'Not included')),
    report.warnings.length ? h('div.callout.is-warning', icon('alert', { size: 18 }),
      h('ul.settings-warning-list', report.warnings.map((w) => h('li', w)))) : null,
    h('div.settings-table-wrap',
      h('table.settings-table',
        h('thead', h('tr', h('th', 'Collection'), h('th.num', 'Now'), h('th.num', 'Backup'), h('th.num', 'Skipped'))),
        h('tbody', rows.length ? rows.map((r) => h('tr',
          h('td', collectionLabel(r.collection)),
          h('td.num', r.current.toLocaleString()),
          h('td.num', r.incoming.toLocaleString()),
          h('td.num', r.invalid ? h('span.settings-warn-text', r.invalid.toLocaleString()) : '0')))
          : h('tr', h('td', { colspan: 4 }, 'No records in this backup; only settings will be restored.'))))),
  );
  const m = modal({
    title: 'Review import',
    size: 'md',
    body,
    actions: [
      button('Cancel', { variant: 'ghost', onClick: () => m.close() }),
      button('Replace my data', {
        variant: 'danger', icon: 'upload',
        onClick: () => {
          try {
            store.importData(report.snapshot);
            m.close();
            toast(`Imported ${report.totals.incoming.toLocaleString()} records.`, { tone: 'success' });
          } catch (err) {
            toast(err.message || 'Import failed.', { tone: 'error' });
          }
        },
      }),
    ],
  });
}

async function clearCollection(collection) {
  const info = COLLECTION_INFO[collection] || {};
  const related = (info.children || []).filter((c) => store.list(c).length);
  const total = store.list(collection).length + related.reduce((s, c) => s + store.list(c).length, 0);
  if (!total) {
    toast(`${collectionLabel(collection)} is already empty.`);
    return;
  }
  const extra = related.length ? ` This also removes ${related.map((c) => `${store.list(c).length} ${collectionLabel(c).toLowerCase()}`).join(' and ')}.` : '';
  const ok = await confirmDialog({
    title: `Clear ${collectionLabel(collection).toLowerCase()}?`,
    message: `${store.list(collection).length.toLocaleString()} record(s) will be permanently deleted from this device.${extra} This cannot be undone.`,
    confirmLabel: 'Clear',
    danger: true,
  });
  if (!ok) return;
  store.replaceAll(collection, []);
  related.forEach((c) => store.replaceAll(c, []));
  toast(`${collectionLabel(collection)} cleared.`, { tone: 'success' });
}

function eraseEverything() {
  const confirmBtn = button('Erase everything', { variant: 'danger', icon: 'trash', disabled: true });
  const inputEl = h('input.input', {
    type: 'text', id: 'settings-erase-confirm', autocomplete: 'off', spellcheck: 'false', placeholder: CONFIRM_WORD,
    'aria-describedby': 'settings-erase-hint',
    oninput: (e) => { confirmBtn.disabled = e.target.value.trim() !== CONFIRM_WORD; },
    onkeydown: (e) => { if (e.key === 'Enter' && !confirmBtn.disabled) { e.preventDefault(); confirmBtn.click(); } },
  });
  const m = modal({
    title: 'Erase all data?',
    size: 'sm',
    body: h('div.stack',
      h('p.confirm-text', 'This permanently deletes every entry and resets all settings on this device. Export a backup first if you may want it later.'),
      h('div.field',
        h('label.field-label', { for: 'settings-erase-confirm' }, h('span', 'Type '), h('strong', CONFIRM_WORD), h('span', ' to confirm')),
        inputEl,
        h('small.field-hint#settings-erase-hint', 'Case-sensitive.'))),
    actions: [button('Cancel', { variant: 'ghost', onClick: () => m.close() }), confirmBtn],
  });
  confirmBtn.addEventListener('click', () => {
    if (inputEl.value.trim() !== CONFIRM_WORD) return;
    store.resetAll();
    m.close();
    toast('All data erased.', { tone: 'success' });
  });
}

async function loadDemo() {
  const existing = COLLECTIONS.filter((c) => c !== 'achievements').reduce((s, c) => s + store.list(c).length, 0);
  const ok = await confirmDialog({
    title: 'Load demo data?',
    message: existing
      ? `This replaces your ${existing.toLocaleString()} existing record(s) with 90 days of fictional sample data. Export a backup first if you want to keep them.`
      : 'Fill the app with 90 days of fictional sample data so you can explore every page. You can clear it any time.',
    confirmLabel: 'Load demo data',
    danger: existing > 0,
  });
  if (!ok) return;
  try {
    const summary = generateDemoData({ days: 90 });
    const total = Object.values(summary).reduce((s, n) => s + n, 0);
    toast(`Demo data loaded (${total.toLocaleString()} records).`, { tone: 'success' });
  } catch (err) {
    console.error(err);
    toast('Could not create demo data.', { tone: 'error' });
  }
}

/* ------------------------------------------------------------------ Views */

function storageCard() {
  const bytes = store.storageSize();
  const pct = (bytes / STORAGE_LIMIT_BYTES) * 100;
  const tone = pct > 85 ? 'danger' : pct > 60 ? 'warning' : 'success';
  return card({ title: 'Storage', icon: 'barChart', subtitle: 'Space used in this browser' },
    h('div.settings-meter',
      h('div.between',
        h('strong.settings-meter-value', formatBytes(bytes)),
        h('span.settings-muted', `of about ${formatBytes(STORAGE_LIMIT_BYTES)} (${pct < 1 && bytes ? '<1' : Math.round(pct)}%)`)),
      progressBar(bytes, STORAGE_LIMIT_BYTES, { tone, label: 'Storage used' }),
      pct > 60 ? h('p.field-hint', 'Storage is filling up. Export a backup and clear old collections to free space.') : h('p.field-hint', 'Browsers usually allow around 5 MB per site for this kind of storage.')));
}

function backupCard() {
  return card({ title: 'Backup & restore', icon: 'download', subtitle: 'A full copy of your data as a JSON file' },
    h('p.settings-muted', 'Backups include every entry and your settings. Keep them somewhere safe; they are not encrypted.'),
    h('div.cluster.settings-actions',
      button('Export backup', { variant: 'primary', icon: 'download', onClick: exportBackup }),
      button('Import backup…', { variant: 'secondary', icon: 'upload', onClick: importBackup })));
}

function collectionsCard(rerender) {
  const c = counts();
  const total = Object.values(c).reduce((s, n) => s + n, 0);
  const clearSelect = select('collection', COLLECTIONS.map((col) => ({ value: col, label: `${collectionLabel(col)} (${c[col]})` })), COLLECTIONS[0]);
  return card({ title: 'Your records', icon: 'list', subtitle: `${total.toLocaleString()} records across ${COLLECTIONS.length} collections`, actions: button('', { variant: 'ghost', icon: 'refresh', size: 'sm', onClick: rerender, attrs: { 'aria-label': 'Refresh counts' } }) },
    h('div.settings-table-wrap',
      h('table.settings-table.settings-collections',
        h('thead', h('tr', h('th', 'Collection'), h('th.num', 'Records'), h('th.hide-sm', 'Latest'), h('th.num', h('span.sr-only', 'Export')))),
        h('tbody', COLLECTIONS.map((col) => {
          const latest = c[col] ? lastEntryDate(col) : null;
          return h('tr', { class: c[col] ? '' : 'is-empty' },
            h('td', h('span.settings-col-name', icon(COLLECTION_INFO[col].icon, { size: 16 }), h('span', collectionLabel(col)))),
            h('td.num', c[col].toLocaleString()),
            h('td.hide-sm', latest ? formatDay(latest, { weekday: false }) : '—'),
            h('td.num', button('CSV', { variant: 'ghost', size: 'sm', icon: 'download', disabled: !c[col], onClick: () => exportCSV(col), attrs: { 'aria-label': `Export ${collectionLabel(col)} as CSV` } })));
        })))),
    h('div.divider'),
    h('div.settings-clear-row',
      field('Clear one collection', clearSelect),
      button('Clear', { variant: 'danger', icon: 'trash', onClick: () => clearCollection(clearSelect.value) })),
    h('small.field-hint', 'Linked check-ins, progress or doses are cleared together with their parent.'));
}

function demoCard() {
  const isDemo = store.list('habits').some((x) => String(x.id).startsWith('demo-'));
  return card({ title: 'Demo data', icon: 'sparkles', subtitle: 'Explore the app with fictional sample data', actions: isDemo ? badge('Demo loaded', 'accent') : null },
    h('p.settings-muted', 'Creates 90 days of realistic, made-up entries for every page: habits, moods, sleep, meals, workouts and more. It replaces existing records but keeps your settings.'),
    h('div.cluster.settings-actions',
      button('Load demo data', { variant: 'secondary', icon: 'sparkles', onClick: loadDemo })));
}

function dangerCard() {
  return card({ title: 'Danger zone', icon: 'alert', className: 'settings-danger' },
    h('div.between.settings-danger-row',
      h('div', h('strong', 'Erase everything'), h('p.settings-muted', 'Delete all entries and reset settings on this device.')),
      button('Erase all data…', { variant: 'danger', icon: 'trash', onClick: eraseEverything })));
}

/** Render the Data tab. Returns a cleanup function. */
export function renderData(container) {
  const wrap = h('div.settings-section.settings-data');
  const draw = () => mount(wrap,
    h('div.grid.grid-2.settings-grid', backupCard(), storageCard()),
    collectionsCard(draw),
    h('div.grid.grid-2.settings-grid', demoCard(), dangerCard()));
  draw();
  container.appendChild(wrap);
  const refresh = debounce(draw, 250);
  const unsubscribe = store.subscribe((change) => {
    if (change.type !== 'settings' && change.type !== 'error') refresh();
  });
  return unsubscribe;
}
