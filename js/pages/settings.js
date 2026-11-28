// Settings page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'settings',
  path: '/settings',
  title: 'Settings',
  icon: 'settings',
  section: 'System',
  order: 90,
  nav: true,
  render(root) {
    root.append(pageHeader('Settings'), emptyState({ icon: 'settings', title: 'Settings is coming soon' }));
  },
};
