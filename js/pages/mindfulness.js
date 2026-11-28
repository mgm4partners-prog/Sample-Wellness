// Mindfulness page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'mindfulness',
  path: '/mindfulness',
  title: 'Mindfulness',
  icon: 'wind',
  section: 'Mind',
  order: 22,
  nav: true,
  render(root) {
    root.append(pageHeader('Mindfulness'), emptyState({ icon: 'wind', title: 'Mindfulness is coming soon' }));
  },
};
