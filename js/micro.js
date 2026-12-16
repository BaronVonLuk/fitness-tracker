// Bodyweight workouts (called "micros" in the code): 1–3 moves, no equipment, a couple of minutes, any number of times a day.
// Kept apart from gym sessions so they never affect the Lift goal, the split rotation, PRs or weight suggestions.
// record (store 'micros'): { id, date, at: ISO time, moves: [{ id, amount }] }

export const MOVES = [
  { id: 'pushup', name: 'push-ups', icon: '💪', amount: 10, step: 1 },
  { id: 'squat', name: 'squats', icon: '🦵', amount: 20, step: 5 },
  { id: 'plank', name: 'plank', icon: '🧱', amount: 60, step: 5, timed: true },
  { id: 'lunge', name: 'lunges', icon: '🚶', amount: 20, step: 2 },
  { id: 'situp', name: 'sit-ups', icon: '🌀', amount: 15, step: 5 },
  { id: 'wallsit', name: 'wall sit', icon: '🪑', amount: 30, step: 5, timed: true },
  { id: 'bridge', name: 'glute bridges', icon: '🌉', amount: 15, step: 5 },
  { id: 'calf', name: 'calf raises', icon: '🐄', amount: 25, step: 5 },
  { id: 'dip', name: 'chair dips', icon: '💺', amount: 10, step: 1 },
];
// No longer offered, but kept so anything already logged still shows its proper name.
const RETIRED = [
  { id: 'jack', name: 'jumping jacks' }, { id: 'climber', name: 'mountain climbers' }, { id: 'burpee', name: 'burpees' },
];
export const moveById = new Map([...MOVES, ...RETIRED].map((m) => [m.id, m]));

// Ordered so neighbours work different muscles: doing the next one later the same day isn't a repeat.
export const COMBOS = [
  ['pushup', 'squat'], ['plank'], ['lunge', 'dip'], ['situp', 'calf'], ['pushup', 'wallsit'],
  ['bridge', 'plank'], ['squat', 'situp'], ['dip', 'calf'], ['lunge', 'situp'],
];

/** amounts: your own numbers per move ({ pushup: 12 }), falling back to the defaults. */
export const withAmounts = (ids, amounts = {}) => ids.map((id) => ({ id, amount: amounts[id] || moveById.get(id).amount }));

export function moveText({ id, amount }) {
  const m = moveById.get(id);
  if (!m) return `${amount} ${id}`;
  return m.timed ? `${amount} s ${m.name}` : `${amount} ${m.name}`;
}

export const microText = (moves) => moves.map(moveText).join(' + ');

/** The combo to offer: changes daily, and moves on after each one you log (`offset` = logged today + swaps). */
export function comboFor(date, offset = 0) {
  const [y, m, d] = date.split('-').map(Number);
  const day = Math.round(Date.UTC(y, m - 1, d) / 86400000);
  return COMBOS[(day + offset) % COMBOS.length];
}
