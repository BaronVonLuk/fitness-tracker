// XP, levels and points. Pure functions: everything is derived from logged data, nothing is stored,
// so XP can't drift between devices and backfilling an old day just works.
// Only activity on or after the start date counts (older history stays for charts and progression).

import { daySuccess, dayValue, weekStatus, autoDates } from './goals.js';
import { weekStart, addDays, todayKey } from './dates.js';
import { isCardioLog } from './cardio.js';
import { topWeight, fmtW } from './progression.js';

export const XP = { goalDay: 10, weekTarget: 50, workout: 25, cardio: 15, pr: 40, micro: 5, milestone: 100, bigGoal: 500 };
/** Only the first few bodyweight workouts a day earn XP, so they never out-earn a real workout. Extras still count for badges. */
export const MICRO_XP_PER_DAY = 3;

const TITLES = ['Rookie', 'Regular', 'Grinder', 'Iron', 'Steel', 'Machine', 'Beast', 'Titan', 'Legend', 'Mythic'];

/** XP needed to go from `level` to `level + 1`. */
export const levelCost = (level) => 100 + 50 * (level - 1);

export function levelFor(xp) {
  let level = 1; let left = xp;
  while (left >= levelCost(level)) { left -= levelCost(level); level++; }
  const title = TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 5))];
  return { level, into: left, need: levelCost(level), title, xp };
}

/** Default start date for XP, points and badges (the fresh start). Settings can move it to a later day. */
export const GAME_START = '2026-12-07';

/** Goal logs and workout days from `start` on, so weekly targets only count days after the start. */
export function ctxSince(ctx, start) {
  if (!start) return ctx;
  const logs = new Map([...ctx.logs].filter(([k]) => k.slice(k.lastIndexOf(':') + 1) >= start));
  const since = (dates) => new Set([...(dates || [])].filter((d) => d >= start));
  return { ...ctx, logs, workoutDates: since(ctx.workoutDates), bodyweightDates: since(ctx.bodyweightDates), cardioDates: since(ctx.cardioDates) };
}

const earnsXp = (g) => !(g.type === 'limit' && (g.target === null || g.target === undefined || g.target === ''));

/**
 * All XP events, oldest first: [{ date, xp, kind, label }]
 * data: { sessions, exercises: Map, goals (incl. archived), ctx: { logs, workoutDates } }
 */
export function xpEvents({ sessions, exercises, goals, ctx: fullCtx, micros = [], big = null }, today = todayKey(), start = '') {
  const events = [];
  const ctx = ctxSince(fullCtx, start);

  // Workouts and new top weights, in date order.
  const done = sessions.filter((s) => s.finished && !s.deleted && s.date <= today)
    .sort((a, b) => (a.date + (a.startedAt || '')).localeCompare(b.date + (b.startedAt || '')));
  const best = new Map();
  const cardioDays = new Set();
  for (const s of done) {
    // Separate cardio logs earn once a day, however many you split it into.
    if (isCardioLog(s)) {
      if (s.date >= start && !cardioDays.has(s.date)) events.push({ date: s.date, xp: XP.cardio, kind: 'cardio', label: 'Cardio' });
      cardioDays.add(s.date);
      continue;
    }
    // Sessions before the start still set the bar for "new top weight", they just earn nothing.
    const counts = s.date >= start;
    const lifting = (s.entries || []).some((e) => exercises.get(e.exerciseId)?.kind === 'weight');
    if (counts) events.push({ date: s.date, xp: lifting ? XP.workout : XP.cardio, kind: 'workout', label: `Workout: ${s.title || 'Workout'}` });
    for (const e of s.entries || []) {
      const ex = exercises.get(e.exerciseId);
      if (ex?.kind !== 'weight') continue;
      const w = topWeight(e);
      if (w == null) continue;
      const prev = best.get(e.exerciseId);
      if (counts && prev !== undefined && w > prev) {
        events.push({ date: s.date, xp: XP.pr, kind: 'pr', label: `New top weight: ${ex.name} ${fmtW(w)}` });
      }
      if (prev === undefined || w > prev) best.set(e.exerciseId, w);
    }
  }

  // Bodyweight workouts.
  const perDay = new Map();
  for (const m of micros) {
    if (m.deleted || m.date > today || m.date < start) continue;
    const n = (perDay.get(m.date) || 0) + 1;
    perDay.set(m.date, n);
    if (n <= MICRO_XP_PER_DAY) events.push({ date: m.date, xp: XP.micro, kind: 'micro', label: 'Bodyweight workout' });
  }

  // Long-term goals: milestones on the way, then the goal itself.
  if (big) {
    const add = (date, xp, label) => { if (date && date >= start && date <= today) events.push({ date, xp, kind: 'milestone', label }); };
    big.lift.milestones.forEach((m) => add(m.date, XP.milestone, `Lifting total: ${m.value} lb`));
    big.weight.milestones.forEach((m) => add(m.date, XP.milestone, `Body weight: down ${m.value} lb`));
    add(big.lift.hitOn, XP.bigGoal, `Joined the ${big.lift.target} lb club`);
    add(big.weight.hitOn, XP.bigGoal, `Under ${big.weight.target} lb`);
  }

  // Goal days and weekly targets.
  const datesByGoal = new Map();
  for (const key of ctx.logs.keys()) {
    const i = key.lastIndexOf(':');
    const gid = key.slice(0, i); const date = key.slice(i + 1);
    if (!datesByGoal.has(gid)) datesByGoal.set(gid, new Set());
    datesByGoal.get(gid).add(date);
  }
  for (const g of goals) {
    if (g.deleted || !earnsXp(g)) continue;
    const dates = new Set(datesByGoal.get(g.id) || []);
    autoDates(g, ctx).forEach((d) => dates.add(d));
    const weeks = new Set();
    for (const d of dates) {
      if (d > today || d < start) continue;
      if (daySuccess(g, dayValue(g, d, ctx))) {
        events.push({ date: d, xp: XP.goalDay, kind: 'goal', label: g.name });
        weeks.add(weekStart(d));
      }
    }
    for (const w of weeks) {
      if (weekStatus(g, w, ctx).met) {
        const end = addDays(w, 6);
        events.push({ date: end > today ? today : end, xp: XP.weekTarget, kind: 'week', label: `Weekly target: ${g.name}` });
      }
    }
  }

  return events.sort((a, b) => a.date.localeCompare(b.date));
}

/** Everything the UI needs. purchases: [{ cost, date }], start: 'YYYY-MM-DD' (XP, level and points all count from here) */
export function xpSummary(data, purchases, start, today = todayKey()) {
  const events = xpEvents(data, today, start);
  const total = events.reduce((a, e) => a + e.xp, 0);
  const earned = total;
  const spent = purchases.filter((p) => !p.deleted && (!p.date || p.date >= start)).reduce((a, p) => a + Number(p.cost || 0), 0);
  const ws = weekStart(today);
  const thisWeek = events.filter((e) => e.date >= ws).reduce((a, e) => a + e.xp, 0);
  return { start, events, total, level: levelFor(total), points: earned - spent, earned, spent, thisWeek };
}
