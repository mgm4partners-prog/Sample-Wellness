// Medications page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'medications',
  path: '/medications',
  title: 'Medications',
  icon: 'pill',
  section: 'Body',
  order: 35,
  nav: true,
  render(root) {
    root.append(pageHeader('Medications'), emptyState({ icon: 'pill', title: 'Medications is coming soon' }));
  },
};
