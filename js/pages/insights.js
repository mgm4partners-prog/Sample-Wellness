// Insights page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'insights',
  path: '/insights',
  title: 'Insights',
  icon: 'chart',
  section: 'Overview',
  order: 2,
  nav: true,
  render(root) {
    root.append(pageHeader('Insights'), emptyState({ icon: 'chart', title: 'Insights is coming soon' }));
  },
};
