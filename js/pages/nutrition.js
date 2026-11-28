// Nutrition page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'nutrition',
  path: '/nutrition',
  title: 'Nutrition',
  icon: 'apple',
  section: 'Body',
  order: 32,
  nav: true,
  render(root) {
    root.append(pageHeader('Nutrition'), emptyState({ icon: 'apple', title: 'Nutrition is coming soon' }));
  },
};
