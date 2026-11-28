// Workouts page (placeholder — full implementation follows).
import { pageHeader, emptyState } from '../core/ui.js';

export default {
  id: 'workouts',
  path: '/workouts',
  title: 'Workouts',
  icon: 'dumbbell',
  section: 'Body',
  order: 33,
  nav: true,
  render(root) {
    root.append(pageHeader('Workouts'), emptyState({ icon: 'dumbbell', title: 'Workouts is coming soon' }));
  },
};
