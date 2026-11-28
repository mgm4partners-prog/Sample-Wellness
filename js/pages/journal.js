// Journal page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'journal',
  path: '/journal',
  title: 'Journal',
  icon: 'book',
  section: 'Mind',
  order: 21,
  nav: true,
  render(root) {
    root.append(pageHeader('Journal'), emptyState({ icon: 'book', title: 'Journal is coming soon' }));
  },
};
