// Long-term goals: the 1000 lb club (bench + squat + deadlift) and body weight. Pure functions.
// Weight is judged on the 7-day average, because a single weigh-in swings several pounds with water and food.

import { addDays, daysBetween, todayKey } from './dates.js';
import { topWeight, workingSets, e1rm } from './progression.js';

export const BIG_DEFAULTS = { total: 1000, weight: 200 };
export const LIFTS = [
  { id: 'squat', name: 'Squat' }, { id: 'bench-press', name: 'Bench' }, { id: 'deadlift', name: 'Deadlift' },
];
export const TOTAL_STEP = 25;
export const WEIGHT_STEP = 5;
const RECENT_DAYS = 90;

const finished = (sessions, today) => sessions.filter((s) => s.finished && !s.deleted && s.date <= today)
  .sort((a, b) => a.date.localeCompare(b.date));

/**
 * 1000 lb club. A lift's number is the heaviest weight actually lifted for at least one working rep, from all history.
 * Milestones (for XP) only count new ground: every 25 lb above where the total stood on `start`.
 */
export function bigThree(sessions, { target = BIG_DEFAULTS.total, start = '', today = todayKey() } = {}) {
  const best = new Map(); const recent = new Map();
  const from = addDays(today, -RECENT_DAYS);
  let total = 0; let mark = null; let hitOn = null; const milestones = [];
  for (const s of finished(sessions, today)) {
    if (mark === null && s.date >= start && best.size === LIFTS.length) mark = Math.floor(total / TOTAL_STEP);
    for (const e of s.entries || []) {
      if (!LIFTS.some((l) => l.id === e.exerciseId)) continue;
      const w = topWeight(e);
      if (w == null) continue;
      if (w > (best.get(e.exerciseId)?.weight ?? 0)) best.set(e.exerciseId, { weight: w, date: s.date });
      if (s.date >= from) {
        // Estimates from sets above 10 reps are too rough to use.
        const est = Math.max(0, ...workingSets(e).filter((x) => Number(x.reps) <= 10).map((x) => e1rm(Number(x.weight), Number(x.reps))));
        if (est > (recent.get(e.exerciseId) ?? 0)) recent.set(e.exerciseId, est);
      }
    }
    total = [...best.values()].reduce((a, b) => a + b.weight, 0);
    if (total >= target && !hitOn) hitOn = s.date;
    if (mark !== null) {
      for (const k = Math.floor(total / TOTAL_STEP); mark < k;) milestones.push({ date: s.date, value: ++mark * TOTAL_STEP });
    }
  }
  return {
    target, total, hitOn, milestones, toGo: Math.max(0, target - total), pct: Math.min(1, total / target),
    lifts: LIFTS.map((l) => ({
      ...l, best: best.get(l.id)?.weight ?? null, bestOn: best.get(l.id)?.date ?? null,
      est: recent.has(l.id) ? Math.round(recent.get(l.id)) : null,
    })),
  };
}

/** Daily weigh-ins with a 7-day average: [{ date, lb, avg }], oldest first. */
export function weightTrend(weights, today = todayKey()) {
  const rows = weights.filter((w) => !w.deleted && w.date <= today && Number(w.lb) > 0).sort((a, b) => a.date.localeCompare(b.date));
  return rows.map((w, i) => {
    const from = addDays(w.date, -6);
    let sum = 0; let n = 0;
    for (let j = i; j >= 0 && rows[j].date >= from; j--) { sum += Number(rows[j].lb); n++; }
    return { date: w.date, lb: Number(w.lb), avg: sum / n };
  });
}

/** Pounds per week over the last 4 weeks of weigh-ins (least squares), or null without enough data. */
function pace(points) {
  const last = points[points.length - 1];
  const p = points.filter((x) => x.date >= addDays(last.date, -28)).map((x) => ({ x: -daysBetween(x.date, last.date), y: x.lb }));
  if (p.length < 4 || -p[0].x < 10) return null;
  const mx = p.reduce((a, q) => a + q.x, 0) / p.length; const my = p.reduce((a, q) => a + q.y, 0) / p.length;
  return (p.reduce((a, q) => a + (q.x - mx) * (q.y - my), 0) / p.reduce((a, q) => a + (q.x - mx) ** 2, 0)) * 7;
}

/** Body weight goal: the 7-day average has to drop below the target. Progress is measured from the average on `start`. */
export function weightGoal(weights, { target = BIG_DEFAULTS.weight, start = '', today = todayKey() } = {}) {
  const points = weightTrend(weights, today);
  if (!points.length) return { target, points, now: null, milestones: [], hitOn: null };
  const before = points.filter((p) => p.date <= start);
  const base = before.length ? before[before.length - 1] : points[0];
  const now = points[points.length - 1];
  let mark = 0; let hitOn = null; const milestones = [];
  for (const p of points) {
    if (p.date < base.date) continue;
    if (!hitOn && base.avg >= target && p.avg < target) hitOn = p.date;
    for (const k = Math.floor((base.avg - p.avg) / WEIGHT_STEP + 1e-9); mark < k;) milestones.push({ date: p.date, value: ++mark * WEIGHT_STEP });
  }
  const perWeek = pace(points);
  const under = now.avg < target;
  const weeks = perWeek !== null && perWeek < -0.1 && !under ? (now.avg - target) / -perWeek : null;
  return {
    target, points, now, base, milestones, hitOn, under, perWeek,
    toGo: Math.max(0, now.avg - target),
    pct: under ? 1 : base.avg > target ? Math.max(0, Math.min(1, (base.avg - now.avg) / (base.avg - target))) : 0,
    eta: weeks !== null && weeks < 156 ? addDays(now.date, Math.ceil(weeks * 7)) : null,
    tooFast: perWeek !== null && perWeek < -now.avg * 0.01,
  };
}
