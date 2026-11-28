// Goals page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'goals',
  path: '/goals',
  title: 'Goals',
  icon: 'target',
  section: 'Build',
  order: 11,
  nav: true,
  render(root) {
    root.append(pageHeader('Goals'), emptyState({ icon: 'target', title: 'Goals is coming soon' }));
  },
};
