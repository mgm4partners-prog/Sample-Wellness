# Wellness

A private, offline-first personal wellness tracker built with plain HTML, CSS and
JavaScript. No frameworks, no build step, no dependencies.

## Features

- **Today dashboard**: a summary of the day across every tracker
- **Habits**: daily, weekday or custom schedules, streaks and a calendar heatmap
- **Goals**: numeric and milestone goals with progress history
- **Mood**: mood, energy and stress check-ins with emotions and contributing factors
- **Journal**: entries with prompts, gratitude lists, tags and search
- **Mindfulness**: guided breathing patterns and a meditation timer
- **Focus**: Pomodoro-style focus timer with session history
- **Sleep**: bedtime and wake logs, quality, duration trends
- **Water**: quick-add hydration with a daily goal
- **Nutrition**: meals, a built-in food list, macros and calorie goals
- **Workouts**: strength sets and cardio, an exercise library, templates
- **Body**: weight, measurements, vitals and BMI
- **Medications**: schedules, dose logging and refill tracking
- **Insights & achievements**: cross-tracker trends, correlations and badges
- **Settings**: units, theme, accent color, goals, JSON backup and restore

## Running

Browsers block ES modules on `file://`, so serve the folder with any static server:

```sh
# Python 3
python -m http.server 8080
# then open http://localhost:8080
```

Any static host works too: GitHub Pages, Netlify, an nginx folder, and so on.

## Privacy

All data stays in your browser's `localStorage`. The app makes no network requests
and has no analytics. Use **Settings → Data** to export or restore a JSON backup.

## Project structure

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
