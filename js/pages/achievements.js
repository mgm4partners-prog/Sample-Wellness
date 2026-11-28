// Achievements page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'achievements',
  path: '/achievements',
  title: 'Achievements',
  icon: 'trophy',
  section: 'Overview',
  order: 3,
  nav: true,
  render(root) {
    root.append(pageHeader('Achievements'), emptyState({ icon: 'trophy', title: 'Achievements is coming soon' }));
  },
};
