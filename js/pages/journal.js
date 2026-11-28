// Journal page: list, reader, editor and statistics, switched through the URL query.
//   #/journal                 entries list
//   #/journal?id=ID           read an entry
//   #/journal?id=ID&mode=edit edit an entry
//   #/journal?mode=new        new entry (optional &prompt=TEXT&date=YYYY-MM-DD)
//   #/journal?view=stats      statistics
//   #/journal?tag=TAG         list filtered by tag

import { h, mount, on, debounce } from '../core/dom.js';
import { pageHeader, button, iconButton, downloadFile, toast } from '../core/ui.js';
import store from '../core/store.js';
import { today } from '../core/dates.js';
import { listView, defaultListState } from './journal/list.js';
import { readerView } from './journal/reader.js';
import { createEditor } from './journal/editor.js';
import { statsView } from './journal/stats.js';
import { allEntries, getEntry, journalStats, allToMarkdown } from './journal/model.js';

// List filters survive navigation between list, reader and editor.
let listState = defaultListState();

const isTyping = (el) => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;

function resolveMode(query) {
  if (query.mode === 'new') return 'new';
  if (query.id && query.mode === 'edit') return 'edit';
  if (query.id) return 'read';
  if (query.view === 'stats') return 'stats';
  return 'list';
}

function buildPath(params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  return qs ? `/journal?${qs}` : '/journal';
}

function subtitleText() {
  const s = journalStats();
  if (!s.entries) return 'A private place for thoughts, gratitude and reflection.';
  const streak = s.currentStreak ? ` · ${s.currentStreak}-day streak` : '';
  return `${s.entries} entr${s.entries === 1 ? 'y' : 'ies'} · ${s.totalWords.toLocaleString()} words${streak}`;
}

function exportAll() {
  const entries = allEntries();
  if (!entries.length) { toast('Nothing to export yet'); return; }
  downloadFile(`journal-export-${today()}.md`, allToMarkdown(entries), 'text/markdown');
  toast(`Exported ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`, { tone: 'success' });
}

export default {
  id: 'journal',
  path: '/journal',
  title: 'Journal',
  icon: 'book',
  section: 'Mind',
  order: 21,
  nav: true,
  render(root, ctx) {
    const query = ctx.query || {};
    const mode = resolveMode(query);
    if (query.tag) listState = { ...defaultListState(), tag: query.tag };

    const go = (params) => ctx.navigate(buildPath(params));
    const openEntry = (id) => go({ id });
    const editEntry = (id) => go({ id, mode: 'edit' });
    const newEntry = (prompt) => go({ mode: 'new', prompt: typeof prompt === 'string' ? prompt : '' });
    const backToList = () => go({});
    const showStats = () => go({ view: 'stats' });

    const header = h('div');
    const content = h('div.journal-content');
    root.append(header, content);

    let editor = null;
    let reader = null;

    function renderHeader() {
      if (mode === 'list' || mode === 'stats') mount(header, pageHeader(mode === 'stats' ? 'Journal statistics' : 'Journal', subtitleText()));
      else mount(header);
    }

    function renderList(opts = {}) {
      mount(content, listView({
        state: listState,
        onState: (patch, o = {}) => { listState = { ...listState, ...patch }; renderList(o); },
        onOpen: openEntry,
        onNew: newEntry,
        onStats: showStats,
      }));
      if (opts.keepFocus) {
        const input = content.querySelector('.journal-toolbar-row input[type="search"]');
        if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
      }
    }

    function renderReader() {
      reader = readerView({
        entry: getEntry(query.id),
        onEdit: editEntry,
        onBack: backToList,
        onOpen: openEntry,
        onTag: (tag) => { listState = { ...defaultListState(), tag }; backToList(); },
      });
      mount(content, reader.el);
    }

    function renderStats() {
      mount(content, statsView({
        onBack: backToList,
        onExport: exportAll,
        onOpenDay: (day) => {
          const entry = allEntries().find((e) => e.date === day);
          if (entry) openEntry(entry.id);
        },
      }));
    }

    function renderEditor() {
      if (mode === 'edit' && !getEntry(query.id)) { renderReader(); return; }
      editor = createEditor({
        entryId: mode === 'edit' ? query.id : null,
        prompt: mode === 'new' ? (query.prompt || '') : '',
        date: VALID_DATE.test(query.date || '') && query.date <= today() ? query.date : today(),
        onExit: (id) => (id ? openEntry(id) : backToList()),
      });
      mount(content, editor.el);
    }

    function renderContent() {
      if (mode === 'list') renderList();
      else if (mode === 'read') renderReader();
      else if (mode === 'stats') renderStats();
      else renderEditor();
    }

    const refresh = debounce(() => {
      renderHeader();
      renderContent();
    }, 40);

    const unsubscribe = store.subscribe((change) => {
      if (mode === 'edit' || mode === 'new') return;
      if (change.collection === 'journal' || change.type === 'reset' || change.type === 'settings') refresh();
    });

    const offKeys = on(document, 'keydown', (e) => {
      if (mode === 'edit' || mode === 'new') return;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTyping(document.activeElement) || document.body.classList.contains('has-modal')) return;
      if (mode === 'read' && reader) { reader.keydown(e); return; }
      if (e.key === 'n') { e.preventDefault(); newEntry(); }
      else if (e.key === '/' && mode === 'list') {
        const input = content.querySelector('.journal-toolbar-row input[type="search"]');
        if (input) { e.preventDefault(); input.focus(); }
      } else if (e.key === 'Escape' && mode === 'stats') { e.preventDefault(); backToList(); }
    });

    if (mode === 'list' || mode === 'stats' || mode === 'read') {
      ctx.setActions(
        mode !== 'stats' && iconButton('barChart', 'Journal statistics', showStats),
        iconButton('download', 'Export all entries as Markdown', exportAll),
        button('New entry', { variant: 'primary', icon: 'plus', onClick: () => newEntry() }),
      );
    }

    renderHeader();
    renderContent();

    return () => {
      unsubscribe();
      offKeys();
      if (editor) editor.dispose();
    };
  },
};
