// Cardio tracker. A cardio log is stored as a finished session with kind 'cardio' and one entry, so old history, the calendar,
// per-exercise progress and the miles badge all keep working. It is never treated as a workout. Pure functions.

import { weekStart, addDays, todayKey } from './dates.js';

export const isCardioLog = (s) => s.kind === 'cardio';

const filled = (e) => ['minutes', 'miles', 'calories'].some((k) => Number(e.cardio?.[k]) > 0) || !!e.note;

/** Every bit of cardio, newest first, including cardio done inside older workouts: [{ session, date, entry, solo }] */
export function cardioLogs(sessions, exercises) {
  const out = [];
  for (const s of sessions) {
    if (!s.finished || s.deleted) continue;
    for (const entry of s.entries || []) {
      // A cardio slot left blank in a workout doesn't count.
      if (exercises.get(entry.exerciseId)?.kind === 'cardio' && (isCardioLog(s) || filled(entry))) {
        out.push({ session: s, date: s.date, entry, solo: isCardioLog(s) });
      }
    }
  }
  return out.sort((a, b) => (b.date + (b.session.startedAt || '')).localeCompare(a.date + (a.session.startedAt || '')));
}

/** Totals per week, oldest first: [{ start, days, minutes, miles }] */
export function cardioWeeks(logs, count = 8, today = todayKey()) {
  const last = weekStart(today);
  return Array.from({ length: count }, (_, i) => {
    const start = addDays(last, -7 * (count - 1 - i)); const end = addDays(start, 6);
    const in7 = logs.filter((l) => l.date >= start && l.date <= end);
    const sum = (k) => Math.round(in7.reduce((a, l) => a + (Number(l.entry.cardio?.[k]) || 0), 0) * 100) / 100;
    return { start, days: new Set(in7.map((l) => l.date)).size, minutes: sum('minutes'), miles: sum('miles') };
  });
}
