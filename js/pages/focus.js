// Focus page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'focus',
  path: '/focus',
  title: 'Focus',
  icon: 'timer',
  section: 'Mind',
  order: 23,
  nav: true,
  render(root) {
    root.append(pageHeader('Focus'), emptyState({ icon: 'timer', title: 'Focus is coming soon' }));
  },
};
