// Badge cabinet: free achievements, calculated from logged data (nothing stored except which ones you've seen).
// Only activity on or after the start date counts, same as XP.
// Each family is a running number over time (workouts logged, best bench, ...) plus tier thresholds,
// so every badge knows the date it was earned and how close the next one is.

import { weekStart, addDays, todayKey } from './dates.js';
import { weekStatus } from './goals.js';
import { topWeight, workingSets } from './progression.js';
import { bigThree } from './big.js';
import { levelFor, ctxSince } from './xp.js';

export const TIER_NAMES = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Master', 'Legend', 'Mythic'];

const SPLITS = ['Chest/Triceps', 'Back/Biceps', 'Shoulders', 'Leg Day'];
const earnsXp = (g) => !(g.type === 'limit' && (g.target === null || g.target === undefined || g.target === ''));

const big = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : `${Math.round(n)}`);

/** [{date, inc}] (sorted) → running-total series */
function total(items) {
  let v = 0;
  return items.map((i) => ({ date: i.date, value: (v += i.inc) }));
}

/** [{date, v}] (sorted) → series of the best value so far (only when it improves) */
function best(items) {
  let b = -Infinity; const out = [];
  for (const i of items) if (i.v != null && i.v > b) { b = i.v; out.push({ date: i.date, value: b }); }
  return out;
}

/** Iterate weeks (Sunday starts) from `from` to the week containing `today`. */
function* weeks(from, today) {
  for (let w = weekStart(from); w <= weekStart(today); w = addDays(w, 7)) yield w;
}

function families(d) {
  const { big, micros, sessions, exercises, goals, ctx, events, today, start } = d;
  const isLift = (s) => (s.entries || []).some((e) => exercises.get(e.exerciseId)?.kind === 'weight');
  const lifts = sessions.filter(isLift);
  const first = sessions[0]?.date;

  const topSeries = (id) => best(sessions.flatMap((s) => (s.entries || [])
    .filter((e) => e.exerciseId === id).map((e) => ({ date: s.date, v: topWeight(e) }))));

  // Weekly lift streak (best run so far), using the Lift goal's weekly target.
  const liftStreak = () => {
    if (!first) return [];
    const per = goals.find((g) => g.auto === 'workout')?.perWeek || 3;
    const liftDays = new Set(lifts.map((s) => s.date));
    let run = 0; let top = 0; const out = [];
    const thisWeek = weekStart(today);
    for (const w of weeks(first, today)) {
      let n = 0;
      for (let i = 0; i < 7; i++) if (liftDays.has(addDays(w, i))) n++;
      if (n >= per) run++; else if (w !== thisWeek) run = 0;
      if (run > top) { top = run; const end = addDays(w, 6); out.push({ date: end > today ? today : end, value: top }); }
    }
    return out;
  };

  const perfectWeeks = () => {
    const active = goals.filter((g) => !g.archived && !g.deleted && earnsXp(g));
    const starts = active.map((g) => g.startDate).filter(Boolean).sort();
    if (!starts.length) return [];
    const items = [];
    for (const w of weeks(start > starts[0] ? start : starts[0], today)) {
      const end = addDays(w, 6);
      // A goal added mid-week doesn't count until its first full week.
      const gs = active.filter((g) => !g.startDate || g.startDate <= w);
      if (gs.length && gs.every((g) => weekStatus(g, w, ctx).met)) items.push({ date: end > today ? today : end, inc: 1 });
    }
    return total(items);
  };

  const comebacks = () => {
    const items = [];
    for (let i = 1; i < sessions.length; i++) {
      const gap = (new Date(sessions[i].date) - new Date(sessions[i - 1].date)) / 86400000;
      if (gap >= 14) items.push({ date: sessions[i].date, inc: 1 });
    }
    return total(items);
  };

  const fullWeeks = () => {
    const byWeek = new Map();
    for (const s of sessions) {
      if (!SPLITS.includes(s.split)) continue;
      const w = weekStart(s.date);
      if (!byWeek.has(w)) byWeek.set(w, { splits: new Set(), date: s.date });
      const e = byWeek.get(w); e.splits.add(s.split); if (e.splits.size === 4 && !e.done) { e.done = s.date; }
    }
    return total([...byWeek.values()].filter((e) => e.done).map((e) => ({ date: e.done, inc: 1 })).sort((a, b) => a.date.localeCompare(b.date)));
  };

  const levelSeries = () => {
    let xp = 0; let lvl = 1; const out = [];
    for (const e of events) {
      xp += e.xp;
      const l = levelFor(xp).level;
      if (l > lvl) { lvl = l; out.push({ date: e.date, value: l }); }
    }
    return out;
  };

  return [
    { id: 'workouts', icon: '🏋️', name: 'Iron Habit', unit: 'workouts', t: [1, 10, 25, 50, 100, 250, 500],
      series: () => total(lifts.map((s) => ({ date: s.date, inc: 1 }))) },
    { id: 'micro', icon: '⚡', name: 'Anywhere Athlete', unit: 'bodyweight workouts', t: [1, 10, 50, 100, 250, 500],
      series: () => total(micros.map((m) => ({ date: m.date, inc: 1 }))) },
    { id: 'lift-streak', icon: '🔥', name: 'On Fire', unit: 'weeks in a row hitting your lift target', t: [2, 4, 8, 12, 26, 52],
      series: liftStreak },
    { id: 'perfect', icon: '💯', name: 'Perfect Week', unit: 'weeks with every goal\'s target hit', t: [1, 5, 10, 25, 52],
      series: perfectWeeks },
    { id: 'prs', icon: '📈', name: 'Getting Stronger', unit: 'new top weights', t: [1, 10, 25, 50, 100, 200],
      series: () => total(events.filter((e) => e.kind === 'pr').map((e) => ({ date: e.date, inc: 1 }))) },
    { id: 'bench', icon: '🏆', name: 'Bench Club', unit: 'lb bench', t: [135, 185, 225, 275, 315], series: () => topSeries('bench-press') },
    { id: 'deadlift', icon: '💀', name: 'Deadlift Club', unit: 'lb deadlift', t: [225, 315, 405, 495], series: () => topSeries('deadlift') },
    { id: 'squat', icon: '🦵', name: 'Squat Club', unit: 'lb squat', t: [135, 225, 315, 405], series: () => topSeries('squat') },
    { id: 'total', icon: '🏛️', name: '1000 lb Club', unit: 'lb squat + bench + deadlift', t: [600, 700, 800, 900, 1000],
      series: () => best(sessions.map((s, i) => ({ date: s.date, v: bigThree(sessions.slice(0, i + 1), { today }).total || null }))) },
    { id: 'cut', icon: '⚖️', name: 'Making Weight', unit: 'lb down (7-day average)', t: [5, 10, 15, 20, 30, 40],
      series: () => (big?.weight.milestones || []).filter((m) => m.date >= start) },
    { id: 'volume', icon: '🏗️', name: 'Heavy Lifter', unit: 'lb moved', fmt: big, t: [100e3, 250e3, 500e3, 1e6, 2.5e6, 5e6],
      series: () => total(sessions.map((s) => ({
        date: s.date,
        inc: (s.entries || []).reduce((a, e) => a + workingSets(e).reduce((b, x) => b + Number(x.weight) * Number(x.reps), 0), 0),
      })).filter((i) => i.inc > 0)) },
    { id: 'miles', icon: '👟', name: 'Road Warrior', unit: 'cardio miles', fmt: (n) => `${Math.round(n * 10) / 10}`, t: [10, 50, 100, 250, 500],
      series: () => total(sessions.map((s) => ({ date: s.date, inc: (s.entries || []).reduce((a, e) => a + (Number(e.cardio?.miles) || 0), 0) })).filter((i) => i.inc > 0)) },
    { id: 'kickboxing', icon: '🥊', name: 'Fighter', unit: 'kickboxing classes', t: [1, 10, 25, 50],
      series: () => total(sessions.filter((s) => (s.entries || []).some((e) => e.exerciseId === 'kickboxing')).map((s) => ({ date: s.date, inc: 1 }))) },
    { id: 'legs', icon: '🍗', name: 'Never Skip Leg Day', unit: 'leg days', t: [1, 10, 25, 50, 100],
      series: () => total(sessions.filter((s) => s.split === 'Leg Day').map((s) => ({ date: s.date, inc: 1 }))) },
    { id: 'goal-days', icon: '✅', name: 'Habit Builder', unit: 'goal days hit', t: [10, 50, 100, 250, 500, 1000],
      series: () => total(events.filter((e) => e.kind === 'goal').map((e) => ({ date: e.date, inc: 1 }))) },
    { id: 'level', icon: '⭐', name: 'Rising Star', unit: 'level', t: [5, 10, 15, 20, 25, 30, 40, 50], series: levelSeries },
    { id: 'comeback', icon: '🔄', name: 'Comeback', unit: 'workouts after 2+ weeks off', t: [1, 3, 5], series: comebacks },
    { id: 'full-split', icon: '🧩', name: 'Full Rotation', unit: 'weeks with all 4 splits', t: [1, 5, 10, 25], series: fullWeeks },
  ];
}

/**
 * data: { sessions, exercises: Map, goals, ctx, events (from xpEvents) }
 * Returns [{ id, icon, name, unit, fmt, value, tiers: [{ key, threshold, label, earnedOn }], earned, next }]
 */
export function badgeFamilies(data, today = todayKey(), start = '') {
  const sessions = data.sessions.filter((s) => s.finished && !s.deleted && s.date <= today && s.date >= start)
    .sort((a, b) => (a.date + (a.startedAt || '')).localeCompare(b.date + (b.startedAt || '')));
  const micros = (data.micros || []).filter((m) => !m.deleted && m.date <= today && m.date >= start).sort((a, b) => a.date.localeCompare(b.date));
  const events = data.events.filter((e) => e.date <= today && e.date >= start);
  return families({ ...data, micros, sessions, events, today, start, ctx: ctxSince(data.ctx, start) }).map((f) => {
    const series = f.series();
    const value = series.length ? series[series.length - 1].value : 0;
    const tiers = f.t.map((threshold, i) => ({
      key: `${f.id}:${threshold}`, threshold, label: TIER_NAMES[i] || `Tier ${i + 1}`,
      earnedOn: series.find((p) => p.value >= threshold)?.date || null,
    }));
    const earned = tiers.filter((t) => t.earnedOn).length;
    return { id: f.id, icon: f.icon, name: f.name, unit: f.unit, fmt: f.fmt || ((n) => `${Math.round(n)}`),
      value, tiers, earned, next: tiers.find((t) => !t.earnedOn) || null };
  });
}

export function earnedKeys(fams) {
  return fams.flatMap((f) => f.tiers.filter((t) => t.earnedOn).map((t) => t.key));
}
