// Today page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'dashboard',
  path: '/',
  title: 'Today',
  icon: 'dashboard',
  section: 'Overview',
  order: 1,
  nav: true,
  render(root) {
    root.append(pageHeader('Today'), emptyState({ icon: 'dashboard', title: 'Today is coming soon' }));
  },
};
