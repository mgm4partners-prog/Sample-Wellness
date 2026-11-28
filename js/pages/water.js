// Water page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'water',
  path: '/water',
  title: 'Water',
  icon: 'droplet',
  section: 'Body',
  order: 31,
  nav: true,
  render(root) {
    root.append(pageHeader('Water'), emptyState({ icon: 'droplet', title: 'Water is coming soon' }));
  },
};
