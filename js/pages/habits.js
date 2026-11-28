// Habits page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'habits',
  path: '/habits',
  title: 'Habits',
  icon: 'habits',
  section: 'Build',
  order: 10,
  nav: true,
  render(root) {
    root.append(pageHeader('Habits'), emptyState({ icon: 'habits', title: 'Habits is coming soon' }));
  },
};
