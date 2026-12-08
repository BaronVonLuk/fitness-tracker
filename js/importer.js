// Loads data/history.json (made by tools/import_sheet.py from the old Google Sheet) into the app.
// Re-running replaces previously imported workouts; anything logged in the app is untouched.

import * as db from './db.js';

export async function importSheetHistory() {
  const res = await fetch('data/history.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('data/history.json not found');
  const data = await res.json();

  // Exercises the sheet used that aren't in the default list.
  const exercises = new Map((await db.all('exercises', { includeDeleted: true })).map((e) => [e.id, e]));
  const newEx = data.customExercises.filter((c) => !exercises.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, kind: 'weight', repMin: 8, repMax: 12, sets: 3, increment: 5 }));
  if (newEx.length) await db.putMany('exercises', newEx);

  // Replace earlier imports.
  const old = (await db.all('sessions')).filter((s) => s.id.startsWith('sheet-'));
  for (const s of old) await db.remove('sessions', s.id);

  const sessions = data.sessions.map((s, i) => ({
    id: `sheet-${s.date}-${i}`, date: s.date, title: s.title, split: s.split, templateId: null,
    entries: s.entries, note: '', finished: true, imported: true,
    startedAt: `${s.date}T12:00:00`, finishedAt: `${s.date}T13:00:00`,
  }));
  await db.putMany('sessions', sessions);

  // Goals tracked in the sheet (defined in the data file) and their daily values.
  let goalLogs = 0;
  const goals = await db.all('goals', { includeDeleted: true });
  const firstDate = (id) => data.goalLogs.filter((l) => l.goalId === id).map((l) => l.date).sort()[0];
  for (const [i, g] of (data.goals || []).entries()) {
    if (!goals.some((x) => x.id === g.id)) {
      await db.put('goals', { ...g, order: goals.length + i, startDate: firstDate(g.id) });
    }
  }
  if (data.goalLogs.length) {
    await db.putMany('goalLogs', data.goalLogs.map((l) => ({
      id: `${l.goalId}:${l.date}`, goalId: l.goalId, date: l.date, value: l.value,
    })));
    goalLogs = data.goalLogs.length;
  }

  // Day notes and rest days (keeps anything already written in the app).
  for (const n of data.notes) {
    const cur = await db.getMeta(`note:${n.date}`, null);
    await db.setMeta(`note:${n.date}`, {
      rest: cur?.rest ?? n.rest,
      text: cur?.text ? cur.text : n.text,
    });
  }

  const summary = { sessions: sessions.length, goalLogs, at: Date.now() };
  await db.setMeta('sheetImported', summary);
  return summary;
}
