// Sleep page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'sleep',
  path: '/sleep',
  title: 'Sleep',
  icon: 'moon',
  section: 'Body',
  order: 30,
  nav: true,
  render(root) {
    root.append(pageHeader('Sleep'), emptyState({ icon: 'moon', title: 'Sleep is coming soon' }));
  },
};
