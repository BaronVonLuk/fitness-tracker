// Goal evaluation: daily success, weekly targets, week streaks. Pure functions.
//
// goal: { id, name, icon, type: 'check'|'count'|'limit', target, perWeek, auto: 'workout'|'bodyweight'|'cardio'|null, startDate }
// ctx:  { logs: Map(`${goalId}:${date}` -> value), workoutDates: Set(date), bodyweightDates: Set(date), cardioDates: Set(date) }

import { weekStart, addDays, todayKey } from './dates.js';

export const logId = (goalId, date) => `${goalId}:${date}`;

const NONE = new Set();
/** Days an automatic goal is done without ticking it. */
const AUTO = { workout: 'workoutDates', bodyweight: 'bodyweightDates', cardio: 'cardioDates' };
export const autoDates = (goal, ctx) => ctx[AUTO[goal.auto]] || NONE;

export function dayValue(goal, date, ctx) {
  if (autoDates(goal, ctx).has(date)) return 1;
  return ctx.logs.get(logId(goal.id, date)) ?? null;
}

export function daySuccess(goal, value) {
  if (value === null || value === undefined || value === '') return false;
  const v = Number(value);
  if (goal.type === 'check') return v >= 1;
  if (goal.type === 'count') return v >= (Number(goal.target) || 1);
  if (goal.type === 'limit') return goal.target === null || goal.target === undefined || goal.target === ''
    ? true : v <= Number(goal.target);
  return false;
}

export function weekStatus(goal, anyDayInWeek, ctx) {
  const start = weekStart(anyDayInWeek);
  let done = 0;
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i);
    const val = dayValue(goal, d, ctx);
    const ok = daySuccess(goal, val);
    if (ok) done++;
    days.push({ date: d, value: val, ok });
  }
  const target = goal.perWeek || 7;
  return { start, done, target, met: done >= target, days };
}

/**
 * Streak = consecutive weeks where the weekly target was met.
 * The current week never breaks the streak; it adds 1 once it's met.
 */
export function streaks(goal, ctx, today = todayKey()) {
  const thisWeek = weekStart(today);
  const first = goal.startDate ? weekStart(goal.startDate) : addDays(thisWeek, -7 * 104);
  const results = [];
  for (let w = addDays(thisWeek, -7); w >= first; w = addDays(w, -7)) {
    results.push(weekStatus(goal, w, ctx).met);
  }
  let current = 0;
  for (const met of results) { if (met) current++; else break; }
  const nowMet = weekStatus(goal, thisWeek, ctx).met;
  if (nowMet) current++;

  let best = 0; let run = 0;
  for (const met of [...results].reverse().concat(nowMet ? [true] : [])) {
    run = met ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, best };
}

export function describeGoal(goal) {
  const per = goal.perWeek >= 7 ? 'every day' : `${goal.perWeek}×/week`;
  if (goal.auto === 'workout') return `Log a workout · ${per}`;
  if (goal.auto === 'bodyweight') return `Log a bodyweight workout · ${per}`;
  if (goal.auto === 'cardio') return `Log any cardio · ${per}`;
  if (goal.type === 'count') return `At least ${goal.target} · ${per}`;
  if (goal.type === 'limit') return (goal.target === null || goal.target === undefined || goal.target === '')
    ? `Track daily · ${per}` : `${goal.target} or fewer · ${per}`;
  return per;
}
