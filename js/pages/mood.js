// Mood page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'mood',
  path: '/mood',
  title: 'Mood',
  icon: 'smile',
  section: 'Mind',
  order: 20,
  nav: true,
  render(root) {
    root.append(pageHeader('Mood'), emptyState({ icon: 'smile', title: 'Mood is coming soon' }));
  },
};
