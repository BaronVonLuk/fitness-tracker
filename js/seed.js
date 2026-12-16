// Default exercises, templates and goals, built from the Resources tab of the old sheet.
// Exercise ids are stable slugs so the sheet importer can point at them.

// Kettlebell sizes in lb (8 kg steps from 16 kg = 1 pood).
const KB = [26, 35, 44, 53, 62, 70, 79, 88, 97, 106];

const W = (id, name, repMin, repMax, opts = {}) => ({
  id, name, kind: 'weight', repMin, repMax, sets: 3, increment: 5, ...opts,
});
const C = (id, name) => ({ id, name, kind: 'cardio' });

export const EXERCISES = [
  // Chest / triceps
  W('bench-press', 'Bench Press', 7, 12, { increment: 10 }),
  W('incline-bench-press', 'Incline Bench Press', 7, 12, { increment: 10 }),
  W('incline-db-bench', 'Incline DB Bench', 7, 12),
  W('chest-press-machine', 'Chest Press Machine', 8, 12),
  W('tricep-pushdown', 'Tricep Pushdown', 8, 12),
  W('tricep-pushdown-rope', 'Tricep Pushdown (Rope)', 8, 12),
  W('skullcrusher', 'Skullcrushers', 8, 12),
  // Back / biceps
  W('deadlift', 'Deadlift', 4, 7, { increment: 10 }),
  W('lat-pulldown', 'Lat Pulldown', 8, 12, { increment: 10 }),
  W('close-grip-pulldown', 'Close Grip Pulldown', 8, 12, { increment: 10 }),
  W('seated-row', 'Seated Row', 8, 12, { increment: 10 }),
  W('db-incline-row', 'DB Incline Row', 8, 12),
  W('standing-db-row', 'Standing DB Row', 8, 12),
  W('assisted-pullup', 'Assisted Pull-up', 6, 10),
  W('preacher-curl', 'Preacher Curl', 8, 12),
  W('ez-bar-curl', 'EZ Bar Curl', 8, 12),
  W('incline-db-curl', 'Incline DB Curl', 8, 12),
  W('incline-hammer-curl', 'Incline Hammer Curl', 8, 12),
  W('standing-curl', 'Standing Curl', 8, 12),
  W('kb-deadlift', 'KB Deadlift', 8, 12, { steps: KB }),
  // Shoulders
  W('cable-lat-raise', 'Cable Lateral Raise', 12, 20),
  W('db-lat-raise', 'DB Lateral Raise', 12, 20),
  W('cable-front-raise', 'Cable Front Raise', 12, 20),
  W('reverse-fly', 'Reverse Fly', 12, 20),
  W('y-raise', 'Y Raise', 12, 20),
  W('incline-db-ohp', 'Incline DB Overhead Press', 8, 12),
  W('db-shrug', 'DB Shrugs', 12, 20),
  W('kb-ohp', 'KB Overhead Press', 6, 10, { steps: KB }),
  W('kb-around-world', 'KB Around the World', 10, 15, { steps: KB }),
  W('kb-halo', 'KB Halo', 8, 12, { steps: KB }),
  W('kb-swing', 'KB Swing', 15, 25, { steps: KB }),
  // Legs
  W('squat', 'Squat', 5, 8, { increment: 10 }),
  W('leg-press', 'Leg Press', 10, 15, { increment: 20 }),
  W('leg-extension', 'Leg Extension', 10, 15, { increment: 10 }),
  W('hamstring-curl', 'Hamstring Curl', 10, 15, { increment: 10 }),
  W('rdl', 'RDL', 8, 12),
  W('db-lunge', 'DB Lunge', 8, 12),
  W('db-calf-raise', 'DB Calf Raise', 10, 15),
  W('goblet-squat', 'Goblet Squat', 8, 12),
  // Cardio & other
  C('treadmill', 'Treadmill'),
  C('rowing', 'Rowing (cardio)'),
  C('stairmaster', 'Stairmaster'),
  C('air-bike', 'Air Bike'),
  C('kickboxing', 'Kickboxing'),
  { id: 'bw-warmup', name: 'Bodyweight Warm-up', kind: 'other', defaultNote: '20 squat · 10 push · 5 pull' },
];

const T = (id, name, split, exerciseIds) => ({ id, name, split, exerciseIds });

export const TEMPLATES = [
  T('gym-chest', 'Chest/Triceps (Gym)', 'Chest/Triceps',
    ['bench-press', 'tricep-pushdown', 'incline-bench-press', 'skullcrusher']),
  T('gym-back', 'Back/Biceps (Gym)', 'Back/Biceps',
    ['deadlift', 'lat-pulldown', 'close-grip-pulldown', 'seated-row', 'preacher-curl']),
  T('gym-shoulders', 'Shoulders (Gym)', 'Shoulders',
    ['cable-lat-raise', 'reverse-fly', 'incline-db-ohp', 'db-shrug']),
  T('gym-legs', 'Leg Day (Gym)', 'Leg Day',
    ['squat', 'leg-press', 'leg-extension', 'hamstring-curl', 'incline-hammer-curl']),
  T('home-chest', 'Chest/Triceps (Home)', 'Chest/Triceps',
    ['bw-warmup', 'incline-db-bench', 'reverse-fly', 'skullcrusher', 'kb-halo', 'kb-swing']),
  T('home-back', 'Back/Biceps (Home)', 'Back/Biceps',
    ['bw-warmup', 'kb-deadlift', 'standing-curl', 'standing-db-row', 'incline-hammer-curl', 'rdl']),
  T('home-shoulders', 'Shoulders (Home)', 'Shoulders',
    ['bw-warmup', 'kb-ohp', 'db-lat-raise', 'reverse-fly', 'kb-around-world']),
  T('home-legs', 'Leg Day (Home)', 'Leg Day',
    ['bw-warmup', 'goblet-squat', 'rdl', 'db-lunge', 'db-calf-raise', 'incline-db-curl']),
].map((t, i) => ({ ...t, order: i }));

export const SPLIT_ORDER = ['Chest/Triceps', 'Back/Biceps', 'Shoulders', 'Leg Day'];

export const GOALS = [
  { id: 'goal-lift', name: 'Lift', icon: '🏋️', type: 'check', auto: 'workout', perWeek: 4, order: 0 },
  { id: 'goal-supps', name: 'Creatine + protein', icon: '🥤', type: 'check', perWeek: 6, order: 1 },
  { id: 'goal-multivitamin', name: 'Multivitamin', icon: '💊', type: 'check', perWeek: 7, order: 2 },
  { id: 'goal-move', name: 'Bodyweight workout', icon: '⚡', type: 'check', auto: 'bodyweight', perWeek: 3, order: 3 },
  { id: 'goal-cardio', name: 'Cardio', icon: '🏃', type: 'check', auto: 'cardio', perWeek: 3, order: 4 },
];

/** Goals added after the first release, keyed by seed version: existing installs get them once. */
export const SEED_VERSION = 5;
export const ADDED_GOALS = { 2: ['goal-multivitamin'], 3: ['goal-move'], 5: ['goal-cardio'] };
