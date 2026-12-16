// App-level data access on top of db.js.

import * as db from './db.js';
import { EXERCISES, TEMPLATES, GOALS, SPLIT_ORDER, SEED_VERSION, ADDED_GOALS } from './seed.js';
import { todayKey } from './dates.js';
import { logId } from './goals.js';
import { suggest } from './progression.js';
import { xpSummary, GAME_START } from './xp.js';
import { cardioLogs } from './cardio.js';
import { bigThree, weightGoal, BIG_DEFAULTS } from './big.js';
import { badgeFamilies } from './badges.js';

/** XP, level, points and badges, all counted from the start date (synced meta 'gameStart', default GAME_START). */
export async function xpState() {
  const start = await db.getMeta('gameStart', GAME_START);
  const [sessions, exercises, goals, ctx, purchases, micros, weights, targets] = await Promise.all([
    db.all('sessions'), exerciseMap(), db.all('goals'), goalContext(), db.all('purchases'), db.all('micros'),
    db.all('weights'), db.getMeta('bigGoals', BIG_DEFAULTS),
  ]);
  const big = {
    lift: bigThree(sessions, { target: targets.total, start }),
    weight: weightGoal(weights, { target: targets.weight, start }),
  };
  const data = { sessions, exercises, goals, ctx, micros, big };
  const sum = xpSummary(data, purchases, start);
  return { ...sum, big, badges: badgeFamilies({ ...data, events: sum.events }, todayKey(), start) };
}

/** XP earned by a write (including any goal or weekly target it completes). */
export async function xpGained(write) {
  const before = (await xpState()).total;
  await write();
  return (await xpState()).total - before;
}

export async function ensureSeeded() {
  if (await db.getMeta('seeded', false)) { await addNewGoals(); return; }
  // updatedAt: 1 = "older than anything", so a fresh install never overwrites edits synced from another device.
  const opts = { silent: true };
  await db.putMany('exercises', EXERCISES.map((e) => ({ ...e, updatedAt: 1 })), opts);
  await db.putMany('templates', TEMPLATES.map((t) => ({ ...t, updatedAt: 1 })), opts);
  await db.putMany('goals', GOALS.map((g) => ({ ...g, startDate: todayKey(), updatedAt: 1 })), opts);
  await db.setMeta('seeded', true, opts);
  await db.setMeta('seedVersion', SEED_VERSION, opts);
}

/** Give existing installs goals added in later versions. Only adds ones this device has never had
 *  (a goal you deleted stays deleted), with updatedAt 1 so edits synced from another device win. */
async function addNewGoals() {
  const have = await db.getMeta('seedVersion', 1);
  if (have >= SEED_VERSION) return;
  // v3 added the 'micros' store, v4 'weights'. An older version ignores records it doesn't know, so pull everything once more.
  if (have < 4) await db.setMeta('syncCursor', null, { silent: true });
  for (let v = have + 1; v <= SEED_VERSION; v++) {
    for (const id of ADDED_GOALS[v] || []) {
      if (await db.getRaw('goals', id)) continue;
      const g = GOALS.find((x) => x.id === id);
      await db.putMany('goals', [{ ...g, startDate: todayKey(), updatedAt: 1 }], { silent: true });
    }
  }
  if (have < 5) await splitCardio();
  await db.setMeta('seedVersion', SEED_VERSION, { silent: true });
}

/** v5: cardio became its own tracker (out of the workout templates), and "Move" became "Bodyweight workout". */
async function splitCardio() {
  // Records you never edited keep updatedAt 1, so an edited copy from another device still wins.
  const save = (store, row) => db.putMany(store, [{ ...row, updatedAt: row.updatedAt === 1 ? 1 : Date.now() }], { silent: true });
  const exercises = await exerciseMap();
  for (const t of await db.all('templates')) {
    const ids = t.exerciseIds.filter((id) => exercises.get(id)?.kind !== 'cardio');
    if (ids.length && ids.length < t.exerciseIds.length) await save('templates', { ...t, exerciseIds: ids });
  }
  const g = await db.get('goals', 'goal-move');
  if (g?.auto === 'move') {
    await save('goals', {
      ...g, auto: 'bodyweight', name: g.name === 'Move' ? 'Bodyweight workout' : g.name, perWeek: g.perWeek === 6 ? 3 : g.perWeek,
    });
  }
}

export async function exerciseMap() {
  return new Map((await db.all('exercises')).map((e) => [e.id, e]));
}

export async function sessionsSorted() {
  const s = await db.all('sessions');
  return s.sort((a, b) => (b.date + (b.startedAt || '')).localeCompare(a.date + (a.startedAt || '')));
}

/** History for one exercise, newest first: [{ date, entry, sessionId }] */
export async function exerciseHistory(exerciseId, { excludeSessionId } = {}) {
  const out = [];
  for (const s of await sessionsSorted()) {
    if (s.id === excludeSessionId || !s.finished) continue;
    for (const entry of s.entries || []) {
      if (entry.exerciseId === exerciseId) out.push({ date: s.date, entry, sessionId: s.id });
    }
  }
  return out;
}

export async function goalContext() {
  const logs = new Map((await db.all('goalLogs')).map((l) => [logId(l.goalId, l.date), l.value]));
  // A "workout" for the Lift goal = a finished session with at least one weights exercise.
  const exercises = await exerciseMap();
  const sessions = (await db.all('sessions')).filter((s) => s.finished);
  const workoutDates = new Set(sessions
    .filter((s) => (s.entries || []).some((e) => exercises.get(e.exerciseId)?.kind === 'weight'))
    .map((s) => s.date));
  const bodyweightDates = new Set((await db.all('micros')).map((m) => m.date));
  const cardioDates = new Set(cardioLogs(sessions, exercises).map((l) => l.date));
  return { logs, workoutDates, bodyweightDates, cardioDates };
}

export async function activeGoals() {
  return (await db.all('goals')).filter((g) => !g.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export async function setGoalValue(goalId, date, value) {
  const id = logId(goalId, date);
  if (value === null || value === undefined) await db.remove('goalLogs', id);
  else await db.put('goalLogs', { id, goalId, date, value });
}

/** Next split in the rotation after the most recent workout. */
export async function suggestedTemplate() {
  const templates = (await db.all('templates')).sort((a, b) => a.order - b.order);
  const last = (await sessionsSorted()).find((s) => s.finished && s.split);
  if (!last) return templates[0];
  const nextSplit = SPLIT_ORDER[(SPLIT_ORDER.indexOf(last.split) + 1) % SPLIT_ORDER.length];
  const sameVenue = last.templateId?.startsWith('home') ? 'home' : 'gym';
  return templates.find((t) => t.split === nextSplit && t.id.startsWith(sameVenue))
    || templates.find((t) => t.split === nextSplit) || templates[0];
}

export async function buildEntry(ex, sessionId) {
  const entry = { exerciseId: ex.id, sets: [], note: '' };
  if (ex.kind === 'weight') {
    const sug = suggest(ex, await exerciseHistory(ex.id, { excludeSessionId: sessionId }));
    entry.target = { weight: sug.weight, reps: sug.reps };
    entry.sets = sug.reps.map((r) => ({ reps: r, weight: sug.weight, warmup: false, done: false }));
  } else if (ex.kind === 'cardio') {
    entry.cardio = { minutes: null, miles: null, calories: null };
  } else {
    entry.note = ex.defaultNote || '';
    entry.done = false;
  }
  return entry;
}

export async function startSession(template, date = todayKey()) {
  const exercises = await exerciseMap();
  const session = {
    id: db.uuid(), date, startedAt: new Date().toISOString(), finished: false,
    templateId: template?.id || null, split: template?.split || null,
    title: template ? template.split : 'Workout', entries: [], note: '',
  };
  for (const id of template?.exerciseIds || []) {
    const ex = exercises.get(id);
    if (ex) session.entries.push(await buildEntry(ex, session.id));
  }
  await db.put('sessions', session);
  await db.setMeta('activeSession', session.id);
  return session;
}

export async function activeSession() {
  const id = await db.getMeta('activeSession', null);
  if (!id) return null;
  const s = await db.get('sessions', id);
  return s && !s.finished ? s : null;
}
