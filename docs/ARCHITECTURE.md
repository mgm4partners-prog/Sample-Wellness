# Architecture

Wellness is a static, dependency-free web app: plain HTML, CSS and JavaScript ES modules.
There is no build step and nothing to install. All data is stored in the browser's
`localStorage`; nothing leaves the device.

## Layout

```
index.html            App shell; links every stylesheet and loads js/app.js
css/base.css          Design tokens (light/dark, accents) and element defaults
css/layout.css        Sidebar, topbar, grids, responsive rules
css/components.css    Buttons, cards, forms, modal, toast, lists, tabs, badges
css/charts.css        Chart styles
css/pages/<id>.css    Styles for one page only (prefix every selector with .view-<id> or a page-specific class)
js/app.js             Bootstrap: theme, navigation, router, services
js/core/              Shared building blocks (no page logic)
  dom.js              h() hyperscript, s() for SVG, mount/clear/on/delegate, formData, debounce
  store.js            Collections + settings persisted to localStorage, change events
  dates.js            Day keys ('YYYY-MM-DD'), ranges, formatting
  stats.js            sum/mean/median, streaks, trends, groupBy, dailySeries
  units.js            Metric storage, metric/imperial display conversion, BMI
  icons.js            icon(name) inline SVG set (see ICON_NAMES)
  ui.js               Components: button, card, statTile, tabs, segmented, modal, formModal, toast, fields…
  charts.js           lineChart, barChart, ring, donut, sparkline, heatmap, hbars
  router.js           Hash router
js/pages/<id>.js      One module per page (default export = page definition)
js/pages/index.js     Page registry
js/services/          Background engines (achievements, reminders, demo data)
js/data/              Static reference content (exercise library, foods, prompts…)
```

## Page contract

```js
export default {
  id: 'habits', path: '/habits', title: 'Habits', icon: 'habits',
  section: 'Build', order: 10, nav: true,
  render(root, ctx) {
    // ctx.params, ctx.query, ctx.navigate(path), ctx.setActions(...nodes), ctx.setTitle(text)
    // Build DOM into root. Return a cleanup function (unsubscribe listeners, clear timers).
  },
};
```

Pages re-render their own sections when the store changes (`store.subscribe`) and must
return a cleanup that unsubscribes. Sub-routes such as `/workouts/:id` are allowed by
registering extra page objects with `nav: false` exported as named exports and added
to `js/pages/index.js`.

## Data model

All records get `id`, `createdAt`, `updatedAt` automatically from `store.add`.
`date` is always a local day key `'YYYY-MM-DD'`. Times are `'HH:MM'` 24h strings.
Quantities are metric: kg, cm, ml, km, minutes, kcal.

| Collection     | Fields |
|----------------|--------|
| habits         | name, icon, color, kind: 'check'\|'count', target (per day, count kind), unit, schedule: 'daily'\|'weekdays'\|'custom', days: [0-6], timesPerWeek, category, reminderTime, archived, order, note |
| habitLogs      | habitId, date, count (1 for check kind), note |
| goals          | title, category, type: 'numeric'\|'milestones', unit, start, target, current, startDate, deadline, milestones: [{id, title, done}], status: 'active'\|'completed'\|'abandoned', note, color |
| goalLogs       | goalId, date, value, note |
| moods          | date, time, score (1-5), energy (1-5), stress (1-5), emotions: [string], factors: [string], note |
| journal        | date, title, body, tags: [string], gratitude: [string], prompt, mood (1-5 or null), pinned |
| sleep          | date (wake day), bedtime 'HH:MM', wakeTime 'HH:MM', durationMin, quality (1-5), awakenings, latencyMin, tags: [string], note |
| water          | date, time, ml, drink ('water'\|'tea'\|'coffee'\|'juice'\|'milk'\|'other') |
| body           | date, weightKg, bodyFatPct, waistCm, hipCm, chestCm, armCm, thighCm, restingHr, systolic, diastolic, steps, note |
| workouts       | date, time, type ('strength'\|'run'\|'walk'\|'cycle'\|'swim'\|'yoga'\|'hiit'\|'sport'\|'other'), title, durationMin, calories, distanceKm, intensity (1-5), exercises: [{name, sets: [{reps, weightKg, done}]}], note, templateId |
| meals          | date, time, mealType ('breakfast'\|'lunch'\|'dinner'\|'snack'), items: [{name, qty, unit, kcal, protein, carbs, fat, fiber}], note |
| customFoods    | name, serving, unit, kcal, protein, carbs, fat, fiber, category |
| meditations    | date, time, type ('meditation'\|'breathing'\|'body-scan'\|'sleep'), technique, durationSec, moodBefore, moodAfter, note |
| focusSessions  | date, time, label, durationMin, completed (bool), interruptions |
| meds           | name, dose, unit, form, times: ['HH:MM'], days: [0-6], startDate, endDate, instructions, color, active, stock, refillAt |
| medLogs        | medId, date, time (scheduled), takenAt ('HH:MM' or null), status: 'taken'\|'skipped' |
| achievements   | key, unlockedAt (ISO), date |

Settings (`store.getSettings()`): see `DEFAULT_SETTINGS` in `js/core/store.js`.

## Privacy

No network requests, analytics, cookies or third-party scripts. Backups are plain
JSON files the user downloads themselves.
