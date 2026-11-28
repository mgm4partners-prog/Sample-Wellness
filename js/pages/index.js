// Page registry. Order within a section comes from each page's `order`.
import dashboard from './dashboard.js';
import insights from './insights.js';
import achievements from './achievements.js';
import habits from './habits.js';
import goals from './goals.js';
import mood from './mood.js';
import journal from './journal.js';
import mindfulness from './mindfulness.js';
import focus from './focus.js';
import sleep from './sleep.js';
import water from './water.js';
import nutrition from './nutrition.js';
import workouts from './workouts.js';
import body from './body.js';
import medications from './medications.js';
import settings from './settings.js';

export const SECTIONS = ['Overview', 'Build', 'Mind', 'Body', 'System'];

export default [
  dashboard, insights, achievements,
  habits, goals,
  mood, journal, mindfulness, focus,
  sleep, water, nutrition, workouts, body, medications,
  settings,
];
