import * as db from '../db.js';
import { h, mount, header, confirmBox } from '../ui.js';
import { goalContext, activeGoals, exerciseMap, xpState } from '../store.js';
import { microText } from '../micro.js';
import { autoDates, dayValue, daySuccess } from '../goals.js';
import { toKey, fromKey, todayKey, pretty, DAY_SHORT, MONTHS, addDays } from '../dates.js';
import { fmtSets, topWeight } from '../progression.js';
import { cardioText } from './workout.js';
import { isCardioLog } from '../cardio.js';
import { askCardio } from './cardio.js';
import { microsOn, microList } from './micro.js';
import { goalRow } from './goalRow.js';

const SPLIT_CLASS = {
  'Chest/Triceps': 'c-chest', 'Back/Biceps': 'c-back', Shoulders: 'c-shoulders', 'Leg Day': 'c-legs',
};
const SPLIT_SHORT = {
  'Chest/Triceps': 'Chest', 'Back/Biceps': 'Back', Shoulders: 'Shldr', 'Leg Day': 'Legs',
};

// Plain or detailed month: remembered on each device, because a phone and a PC suit different views.
const DETAIL_KEY = 'calendar.detail';
const detailOn = () => localStorage.getItem(DETAIL_KEY) === '1';

function entryText(e, ex) {
  if (ex?.kind === 'weight' || (!ex && e.sets?.length)) return fmtSets(e.sets);
  return ex?.kind === 'cardio' ? cardioText(e.cardio, e.note) : (e.note || (e.done ? 'Done' : '—'));
}

/** Detail mode: a function that fills one day's cell. Phones get clipped names and top weights, wide screens every set (see .wide-only). */
async function detailCells({ byDay, micros, dayNotes, goals, ctx }) {
  const [exercises, xp, weights] = await Promise.all([exerciseMap(), xpState(), db.all('weights')]);
  const xpOn = new Map();
  xp.events.forEach((e) => xpOn.set(e.date, (xpOn.get(e.date) || 0) + e.xp));
  const weightOn = new Map(weights.map((w) => [w.date, w.lb]));

  const entryLine = (e) => {
    const ex = exercises.get(e.exerciseId);
    const top = topWeight(e);
    const c = e.cardio || {};
    const brief = ex?.kind === 'cardio' ? (c.miles ? `${Math.round(c.miles * 10) / 10}mi` : c.minutes ? `${c.minutes}m` : '') : top ?? '';
    return h('div', { class: 'cd-line' }, h('span', { class: 'cd-name' }, ex?.name || e.exerciseId),
      h('span', { class: 'cd-val narrow-only' }, brief), h('span', { class: 'cd-val wide-only' }, entryText(e, ex)));
  };

  return (key) => {
    const all = byDay.get(key) || [];
    const ms = micros.filter((m) => m.date === key).sort((x, y) => (x.at || '').localeCompare(y.at || ''));
    const note = dayNotes.get(key);
    // Goals done automatically by a workout are left out: the workout itself is already listed.
    const gs = goals.filter((g) => !autoDates(g, ctx).has(key) && daySuccess(g, dayValue(g, key, ctx)));
    return [
      [...all].sort((x, y) => isCardioLog(x) - isCardioLog(y)).map((s) => [
        h('span', { class: `cal-tag ${isCardioLog(s) ? 'c-cardio' : SPLIT_CLASS[s.split] || 'c-other'}` }, SPLIT_SHORT[s.split] || s.title || 'Workout'),
        (s.entries || []).map(entryLine)]),
      note?.rest && !all.some((s) => !isCardioLog(s)) ? h('span', { class: 'cal-tag c-rest' }, 'Rest') : null,
      ms.length ? [h('div', { class: 'cal-micro narrow-only' }, `⚡ ×${ms.length}`),
        ms.map((m) => h('div', { class: 'cal-micro wide-only' }, `⚡ ${microText(m.moves)}`))] : null,
      gs.length ? h('div', { class: 'cd-goals' }, gs.map((g) => h('span', { title: g.name }, `${g.icon || '•'}${g.type === 'check' ? '' : dayValue(g, key, ctx)}`))) : null,
      note?.text ? [h('div', { class: 'cd-note wide-only' }, note.text), h('div', { class: 'narrow-only', title: note.text }, '📝')] : null,
      weightOn.has(key) || xpOn.has(key) ? h('div', { class: 'cd-foot' },
        weightOn.has(key) ? h('span', {}, weightOn.get(key).toFixed(1), h('span', { class: 'wide-only' }, ' lb')) : null,
        xpOn.has(key) ? h('span', { class: 'day-xp' }, `+${xpOn.get(key)}`, h('span', { class: 'wide-only' }, ' XP')) : null) : null,
    ];
  };
}

export async function renderCalendar(root, monthKey) {
  const today = todayKey();
  const base = monthKey ? fromKey(`${monthKey}-01`) : fromKey(today);
  const y = base.getFullYear(); const m = base.getMonth();
  const first = new Date(y, m, 1);
  const gridStart = toKey(new Date(y, m, 1 - first.getDay()));
  const gridEnd = addDays(gridStart, 41);
  const [sessions, ctx, goals, micros] = await Promise.all([
    db.byDate('sessions', gridStart, gridEnd), goalContext(), activeGoals(), db.byDate('micros', gridStart, gridEnd),
  ]);
  const notes = await db.all('meta');
  const dayNotes = new Map(notes.filter((n) => n.id.startsWith('note:')).map((n) => [n.id.slice(5), n.value]));
  const byDay = new Map();
  sessions.filter((s) => s.finished).forEach((s) => { if (!byDay.has(s.date)) byDay.set(s.date, []); byDay.get(s.date).push(s); });

  const microCount = new Map();
  micros.forEach((m) => microCount.set(m.date, (microCount.get(m.date) || 0) + 1));

  const shift = (n) => {
    const d = new Date(y, m + n, 1);
    location.hash = `#/calendar/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  // Month stats
  const monthPrefix = `${y}-${String(m + 1).padStart(2, '0')}`;
  const monthWorkouts = [...byDay].filter(([d, ss]) => d.startsWith(monthPrefix) && ss.some((s) => !isCardioLog(s))).length;

  const detail = detailOn();
  const fill = detail ? await detailCells({ byDay, micros, dayNotes, goals, ctx }) : null;

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const key = addDays(gridStart, i);
    const inMonth = key.startsWith(monthPrefix);
    const all = byDay.get(key) || [];
    const ss = all.filter((s) => !isCardioLog(s));
    const goalOk = goals.filter((g) => !g.auto && daySuccess(g, dayValue(g, key, ctx))).length;
    const rest = !ss.length && dayNotes.get(key)?.rest;
    cells.push(h('a', {
      class: `cal-cell ${inMonth ? '' : 'out'} ${key === today ? 'today' : ''} ${key > today ? 'future' : ''}`,
      href: `#/day/${key}`,
    },
    h('span', { class: 'cal-num' }, fromKey(key).getDate()),
    detail ? fill(key) : [ss.map((s) => h('span', { class: `cal-tag ${SPLIT_CLASS[s.split] || 'c-other'}` }, SPLIT_SHORT[s.split] || (s.title || 'Workout').slice(0, 6))),
    rest ? h('span', { class: 'cal-tag c-rest' }, 'Rest') : null,
    microCount.has(key) || all.length > ss.length ? h('span', { class: 'cal-micro' },
      microCount.has(key) ? `⚡${microCount.get(key)} ` : '', all.length > ss.length ? '🏃' : '') : null,
    goalOk ? h('span', { class: 'cal-goals' }, '•'.repeat(Math.min(goalOk, 4))) : null]));
  }

  const viewBtn = (label, on) => h('button', {
    class: `seg ${detail === on ? 'on' : ''}`, 'aria-pressed': String(detail === on),
    onclick: () => { if (detail !== on) { localStorage.setItem(DETAIL_KEY, on ? '1' : '0'); renderCalendar(root, monthKey); } },
  }, label);

  mount(root,
    header('Calendar', { right: h('div', { class: 'seg-group', role: 'group', 'aria-label': 'Calendar view' }, viewBtn('Month', false), viewBtn('Details', true)) }),
    h('main', { class: `page ${detail ? 'cal-detail' : ''}` },
      h('div', { class: 'row between month-nav' },
        h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => shift(-1) }, '‹'),
        h('div', { class: 'center' }, h('h2', {}, `${MONTHS[m]} ${y}`), h('div', { class: 'muted small' }, `${monthWorkouts} workout day${monthWorkouts === 1 ? '' : 's'}`)),
        h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => shift(1) }, '›')),
      h('div', { class: 'cal-grid' },
        DAY_SHORT.map((d) => h('div', { class: 'cal-dow' }, d[0])),
        cells),
      h('div', { class: 'legend' },
        Object.entries(SPLIT_SHORT).map(([k, v]) => h('span', { class: `cal-tag ${SPLIT_CLASS[k]}` }, v)),
        h('span', { class: 'cal-tag c-rest' }, 'Rest'),
        h('span', { class: 'muted small' }, detail ? `⚡ = bodyweight workouts · purple = XP · ${goals.filter((g) => !g.auto).map((g) => `${g.icon || '•'} ${g.name}`).join(' · ')}`
          : '⚡ = bodyweight workouts · 🏃 = cardio · • = goals hit'))));
}

export async function renderDay(root, date) {
  const [sessions, ctx, goals, exercises] = await Promise.all([
    db.byDate('sessions', date, date), goalContext(), activeGoals(), exerciseMap(),
  ]);
  const noteRow = await db.getMeta(`note:${date}`, null);
  const micros = await microsOn(date);
  const finished = sessions.filter((s) => s.finished && !isCardioLog(s));
  const cardio = sessions.filter((s) => s.finished && isCardioLog(s));

  const sessionCard = (s) => h('section', { class: 'card' },
    h('div', { class: 'row between' },
      h('h3', {}, s.title || 'Workout'),
      h('button', {
        class: 'link danger-text',
        onclick: async () => {
          if (await confirmBox(`Delete this ${s.title || 'workout'} log?`, 'Delete', true)) {
            await db.remove('sessions', s.id); renderDay(root, date);
          }
        },
      }, 'Delete')),
    s.entries.map((e) => {
      const ex = exercises.get(e.exerciseId);
      const txt = entryText(e, ex);
      return h('div', { class: 'list-row static' },
        h('a', { href: `#/progress/${e.exerciseId}` }, ex?.name || e.exerciseId),
        h('span', { class: 'muted' }, txt, e.note && ex?.kind === 'weight' ? ` · ${e.note}` : ''));
    }),
    s.note ? h('p', { class: 'muted' }, s.note) : null);

  mount(root,
    header(pretty(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }), { back: true }),
    h('main', { class: 'page' },
      finished.length ? finished.map(sessionCard) : h('section', { class: 'card' },
        h('p', { class: 'muted' }, noteRow?.rest ? 'Rest day 😴' : 'No workout logged.'),
        date <= todayKey() ? h('a', { class: 'btn ghost small', href: '#/workout', onclick: () => sessionStorage.setItem('pickDate', date) }, `Log a workout for this day`) : null,
        h('button', {
          class: 'btn ghost small',
          onclick: async () => { await db.setMeta(`note:${date}`, { ...(noteRow || {}), rest: !noteRow?.rest }); renderDay(root, date); },
        }, noteRow?.rest ? 'Unmark rest day' : 'Mark as rest day')),
      date <= todayKey() || micros.length ? h('section', { class: 'card' },
        h('h3', {}, 'Bodyweight workouts'),
        microList(micros, () => renderDay(root, date)),
        h('a', { class: 'btn ghost small', href: `#/micro/${date}` }, '+ Bodyweight workout')) : null,
      cardio.map(sessionCard),
      date <= todayKey() ? h('button', { class: 'btn ghost', onclick: async () => { if (await askCardio(date)) renderDay(root, date); } }, '+ Cardio') : null,
      h('section', { class: 'card' },
        h('h3', {}, 'Goals'),
        goals.map((g) => goalRow(g, date, ctx, () => renderDay(root, date)))),
      h('section', { class: 'card' },
        h('h3', {}, 'Notes'),
        h('textarea', {
          class: 'note', placeholder: 'Anything about this day',
          value: noteRow?.text || '',
          onchange: async (e) => db.setMeta(`note:${date}`, { ...(noteRow || {}), text: e.target.value }),
        }))));
}

