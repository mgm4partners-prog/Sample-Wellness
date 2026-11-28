// Body page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'body',
  path: '/body',
  title: 'Body',
  icon: 'scale',
  section: 'Body',
  order: 34,
  nav: true,
  render(root) {
    root.append(pageHeader('Body'), emptyState({ icon: 'scale', title: 'Body is coming soon' }));
  },
};
