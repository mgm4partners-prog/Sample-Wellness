// Small UI helpers shared by the Workouts page modules.

import { modal, formModal } from '../../core/ui.js';

/**
 * Modals render outside the page view, so tag the dialog with the page scope
 * class; this lets css/pages/workouts.css style modal content under .view-workouts.
 */
function scope(m) {
  m.el.classList.add('view-workouts', 'wk-modal');
  return m;
}

export function pageModal(options) {
  return scope(modal(options));
}

export function pageFormModal(options) {
  return scope(formModal(options));
}
