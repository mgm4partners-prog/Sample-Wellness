// Suggested habits shown in the Habits template gallery.
// Every template maps directly onto the `habits` collection fields.
// Icons must be names that exist in js/core/icons.js.

export const HABIT_TEMPLATES = [
  // Health
  { id: 't-water', name: 'Drink water', icon: 'droplet', category: 'health', kind: 'count', target: 8, unit: 'glasses', schedule: 'daily', description: 'Spread eight glasses across the day.' },
  { id: 't-vitamins', name: 'Take vitamins', icon: 'pill', category: 'health', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Keep them next to your breakfast spot.' },
  { id: 't-floss', name: 'Floss', icon: 'sparkles', category: 'health', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Two minutes before bed.' },
  { id: 't-sunlight', name: 'Morning sunlight', icon: 'sun', category: 'health', kind: 'count', target: 10, unit: 'min', schedule: 'daily', description: 'Get outside within an hour of waking.' },
  { id: 't-posture', name: 'Posture check', icon: 'user', category: 'health', kind: 'count', target: 3, unit: 'checks', schedule: 'weekdays', description: 'Reset your posture a few times during work.' },
  { id: 't-stretch', name: 'Stretch', icon: 'activity', category: 'health', kind: 'count', target: 10, unit: 'min', schedule: 'daily', description: 'A short mobility routine.' },

  // Fitness
  { id: 't-walk', name: 'Walk 8,000 steps', icon: 'footprints', category: 'fitness', kind: 'count', target: 8000, unit: 'steps', schedule: 'daily', description: 'Short walks after meals add up quickly.' },
  { id: 't-workout', name: 'Work out', icon: 'dumbbell', category: 'fitness', kind: 'check', target: 1, unit: '', schedule: 'custom', days: [1, 3, 5], description: 'Three focused sessions a week.' },
  { id: 't-pushups', name: 'Push-ups', icon: 'zap', category: 'fitness', kind: 'count', target: 30, unit: 'reps', schedule: 'daily', description: 'Split into sets throughout the day.' },
  { id: 't-run', name: 'Go for a run', icon: 'activity', category: 'fitness', kind: 'check', target: 1, unit: '', schedule: 'custom', days: [2, 4, 6], description: 'Easy pace counts.' },
  { id: 't-stairs', name: 'Take the stairs', icon: 'arrowUp', category: 'fitness', kind: 'count', target: 5, unit: 'flights', schedule: 'weekdays', description: 'Skip the elevator.' },
  { id: 't-plank', name: 'Plank', icon: 'timer', category: 'fitness', kind: 'count', target: 2, unit: 'min', schedule: 'daily', description: 'Build core strength a minute at a time.' },
  { id: 't-yoga', name: 'Yoga', icon: 'leaf', category: 'fitness', kind: 'count', target: 20, unit: 'min', schedule: 'custom', days: [0, 3], description: 'Gentle flow or a full class.' },

  // Mind
  { id: 't-meditate', name: 'Meditate', icon: 'wind', category: 'mind', kind: 'count', target: 10, unit: 'min', schedule: 'daily', description: 'Sit, breathe, notice.' },
  { id: 't-gratitude', name: 'Write 3 gratitudes', icon: 'heart', category: 'mind', kind: 'count', target: 3, unit: 'items', schedule: 'daily', description: 'Small things count.' },
  { id: 't-journal', name: 'Journal', icon: 'book', category: 'mind', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'A few lines about your day.' },
  { id: 't-breathe', name: 'Breathing break', icon: 'wind', category: 'mind', kind: 'count', target: 3, unit: 'breaks', schedule: 'weekdays', description: 'Box breathing between meetings.' },
  { id: 't-no-phone-morning', name: 'Phone-free first hour', icon: 'lock', category: 'mind', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Start the day on your own terms.' },
  { id: 't-screen-limit', name: 'Limit social media', icon: 'eye', category: 'mind', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Under 30 minutes in total.' },

  // Nutrition
  { id: 't-veggies', name: 'Eat vegetables', icon: 'leaf', category: 'nutrition', kind: 'count', target: 5, unit: 'servings', schedule: 'daily', description: 'Aim for a mix of colors.' },
  { id: 't-fruit', name: 'Eat fruit', icon: 'apple', category: 'nutrition', kind: 'count', target: 2, unit: 'servings', schedule: 'daily', description: 'Whole fruit over juice.' },
  { id: 't-no-sugar', name: 'No added sugar', icon: 'x', category: 'nutrition', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Read labels and swap snacks.' },
  { id: 't-cook', name: 'Cook at home', icon: 'utensils', category: 'nutrition', kind: 'check', target: 1, unit: '', schedule: 'weekdays', description: 'Plan simple meals ahead.' },
  { id: 't-coffee', name: 'One coffee max', icon: 'coffee', category: 'nutrition', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'None after noon.' },
  { id: 't-protein', name: 'Protein with breakfast', icon: 'sun', category: 'nutrition', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Eggs, yogurt or beans.' },

  // Sleep
  { id: 't-bedtime', name: 'In bed by 23:00', icon: 'bed', category: 'sleep', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'A consistent bedtime anchors your rhythm.' },
  { id: 't-no-screens-bed', name: 'No screens before bed', icon: 'moon', category: 'sleep', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Last 30 minutes are screen-free.' },
  { id: 't-wind-down', name: 'Wind-down routine', icon: 'moon', category: 'sleep', kind: 'count', target: 15, unit: 'min', schedule: 'daily', description: 'Dim lights, read, stretch.' },
  { id: 't-wake-same', name: 'Wake at the same time', icon: 'bell', category: 'sleep', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Weekends included.' },

  // Productivity
  { id: 't-plan-day', name: 'Plan tomorrow', icon: 'list', category: 'productivity', kind: 'check', target: 1, unit: '', schedule: 'weekdays', description: 'Pick your top three tasks.' },
  { id: 't-deep-work', name: 'Deep work', icon: 'brain', category: 'productivity', kind: 'count', target: 2, unit: 'blocks', schedule: 'weekdays', description: 'Focused 50-minute blocks.' },
  { id: 't-inbox-zero', name: 'Clear inbox', icon: 'checkCircle', category: 'productivity', kind: 'check', target: 1, unit: '', schedule: 'weekdays', description: 'Process, archive, reply.' },
  { id: 't-review-week', name: 'Weekly review', icon: 'calendar', category: 'productivity', kind: 'check', target: 1, unit: '', schedule: 'custom', days: [0], description: 'Look back, then plan ahead.' },

  // Learning
  { id: 't-read', name: 'Read', icon: 'book', category: 'learning', kind: 'count', target: 20, unit: 'pages', schedule: 'daily', description: 'Fiction or non-fiction, both count.' },
  { id: 't-language', name: 'Practice a language', icon: 'sparkles', category: 'learning', kind: 'count', target: 15, unit: 'min', schedule: 'daily', description: 'Little and often beats cramming.' },
  { id: 't-instrument', name: 'Practice an instrument', icon: 'volume', category: 'learning', kind: 'count', target: 20, unit: 'min', schedule: 'custom', days: [1, 2, 3, 4, 5, 6], description: 'Scales first, then songs.' },
  { id: 't-course', name: 'Online course lesson', icon: 'brain', category: 'learning', kind: 'check', target: 1, unit: '', schedule: 'custom', days: [2, 4], description: 'One lesson at a time.' },

  // Social
  { id: 't-call', name: 'Call a friend or family', icon: 'user', category: 'social', kind: 'check', target: 1, unit: '', schedule: 'custom', days: [0, 3], description: 'A quick check-in matters.' },
  { id: 't-kindness', name: 'Act of kindness', icon: 'gift', category: 'social', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Hold a door, send a note.' },
  { id: 't-compliment', name: 'Give a compliment', icon: 'star', category: 'social', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Be specific and sincere.' },

  // Home
  { id: 't-tidy', name: 'Tidy for 10 minutes', icon: 'home', category: 'home', kind: 'count', target: 10, unit: 'min', schedule: 'daily', description: 'Set a timer and reset one space.' },
  { id: 't-make-bed', name: 'Make the bed', icon: 'bed', category: 'home', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'An easy first win.' },
  { id: 't-plants', name: 'Water the plants', icon: 'droplet', category: 'home', kind: 'check', target: 1, unit: '', schedule: 'custom', days: [1, 4], description: 'Check the soil first.' },
  { id: 't-budget', name: 'Track spending', icon: 'chart', category: 'home', kind: 'check', target: 1, unit: '', schedule: 'daily', description: 'Log every purchase.' },
];

export function templateById(id) {
  return HABIT_TEMPLATES.find((t) => t.id === id) || null;
}

export default HABIT_TEMPLATES;
