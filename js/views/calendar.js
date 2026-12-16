import * as db from '../db.js';
import { h, mount, header, confirmBox } from '../ui.js';
import { goalContext, activeGoals, exerciseMap, xpState } from '../store.js';
import { microText } from '../micro.js';
import { autoDates, dayValue, daySuccess } from '../goals.js';
import { toKey, fromKey, todayKey, pretty, DAY_SHORT, MONTHS, addDays } from '../dates.js';
import { fmtSets } from '../progression.js';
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

// Grid or detail list: remembered on each device, because a phone and a PC suit different views.
const DETAIL_KEY = 'calendar.detail';
const detailOn = () => localStorage.getItem(DETAIL_KEY) === '1';

function entryText(e, ex) {
  if (ex?.kind === 'weight' || (!ex && e.sets?.length)) return fmtSets(e.sets);
  return ex?.kind === 'cardio' ? cardioText(e.cardio, e.note) : (e.note || (e.done ? 'Done' : '—'));
}

/** Detail mode: one card per day in the month that has anything logged, newest first. */
async function detailList({ monthPrefix, today, byDay, micros, dayNotes, goals, ctx }) {
  const [exercises, xp, weights] = await Promise.all([exerciseMap(), xpState(), db.all('weights')]);
  const xpOn = new Map();
  xp.events.forEach((e) => xpOn.set(e.date, (xpOn.get(e.date) || 0) + e.xp));
  const weightOn = new Map(weights.map((w) => [w.date, w.lb]));

  const cards = [];
  for (let i = 31; i >= 1; i--) {
    const key = `${monthPrefix}-${String(i).padStart(2, '0')}`;
    if (toKey(fromKey(key)) !== key || key > today) continue; // no such day, or not here yet
    const ss = byDay.get(key) || [];
    const ms = micros.filter((m) => m.date === key).sort((a, b) => (a.at || '').localeCompare(b.at || ''));
    const note = dayNotes.get(key);
    // Goals done automatically by a workout are left out: the workout itself is already listed.
    const gs = goals.filter((g) => !autoDates(g, ctx).has(key)).map((g) => ({ g, v: dayValue(g, key, ctx) })).filter(({ v }) => v !== null);
    if (!ss.length && !ms.length && !gs.length && !weightOn.has(key) && !note?.rest && !note?.text) continue;

    cards.push(h('a', { class: `card day-card ${key === today ? 'today' : ''}`, href: `#/day/${key}` },
      h('div', { class: 'row between' },
        h('b', {}, key === today ? `Today · ${pretty(key)}` : pretty(key)),
        h('span', { class: 'row tight small' },
          weightOn.has(key) ? h('span', { class: 'muted' }, `⚖️ ${weightOn.get(key).toFixed(1)} lb`) : null,
          xpOn.has(key) ? h('span', { class: 'day-xp' }, `+${xpOn.get(key)} XP`) : null)),
      ss.map((s) => h('div', { class: 'day-block' },
        h('span', { class: `cal-tag ${isCardioLog(s) ? 'c-cardio' : SPLIT_CLASS[s.split] || 'c-other'}` }, s.title || s.split || 'Workout'),
        (s.entries || []).map((e) => {
          const ex = exercises.get(e.exerciseId);
          return h('div', { class: 'day-line' }, h('span', {}, ex?.name || e.exerciseId), h('span', { class: 'muted' }, entryText(e, ex)));
        }),
        s.note ? h('div', { class: 'muted small' }, s.note) : null)),
      ms.length ? h('div', { class: 'day-block' }, ms.map((m) => h('div', { class: 'small' }, `⚡ ${microText(m.moves)}`))) : null,
      gs.length ? h('div', { class: 'day-goals' }, gs.map(({ g, v }) => {
        const ok = daySuccess(g, v);
        return h('span', { class: `day-goal ${ok ? 'ok' : ''}` }, `${ok ? '✓' : '✕'} ${g.name}${g.type === 'check' ? '' : `: ${v}`}`);
      })) : null,
      note?.rest && !ss.some((s) => !isCardioLog(s)) ? h('div', { class: 'muted small' }, '😴 Rest day') : null,
      note?.text ? h('div', { class: 'day-note small' }, note.text) : null));
  }
  return cards.length ? cards : h('section', { class: 'card' }, h('p', { class: 'muted center' }, 'Nothing logged this month.'));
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
    ss.map((s) => h('span', { class: `cal-tag ${SPLIT_CLASS[s.split] || 'c-other'}` }, SPLIT_SHORT[s.split] || (s.title || 'Workout').slice(0, 6))),
    rest ? h('span', { class: 'cal-tag c-rest' }, 'Rest') : null,
    microCount.has(key) || all.length > ss.length ? h('span', { class: 'cal-micro' },
      microCount.has(key) ? `⚡${microCount.get(key)} ` : '', all.length > ss.length ? '🏃' : '') : null,
    goalOk ? h('span', { class: 'cal-goals' }, '•'.repeat(Math.min(goalOk, 4))) : null));
  }

  const detail = detailOn();
  const days = detail ? await detailList({ monthPrefix, today, byDay, micros, dayNotes, goals, ctx }) : null;
  const viewBtn = (label, on) => h('button', {
    class: `seg ${detail === on ? 'on' : ''}`, 'aria-pressed': String(detail === on),
    onclick: () => { if (detail !== on) { localStorage.setItem(DETAIL_KEY, on ? '1' : '0'); renderCalendar(root, monthKey); } },
  }, label);

  mount(root,
    header('Calendar', { right: h('div', { class: 'seg-group', role: 'group', 'aria-label': 'Calendar view' }, viewBtn('Month', false), viewBtn('Details', true)) }),
    h('main', { class: 'page' },
      h('div', { class: 'row between month-nav' },
        h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => shift(-1) }, '‹'),
        h('div', { class: 'center' }, h('h2', {}, `${MONTHS[m]} ${y}`), h('div', { class: 'muted small' }, `${monthWorkouts} workout day${monthWorkouts === 1 ? '' : 's'}`)),
        h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => shift(1) }, '›')),
      detail ? days : [h('div', { class: 'cal-grid' },
        DAY_SHORT.map((d) => h('div', { class: 'cal-dow' }, d[0])),
        cells),
      h('div', { class: 'legend' },
        Object.entries(SPLIT_SHORT).map(([k, v]) => h('span', { class: `cal-tag ${SPLIT_CLASS[k]}` }, v)),
        h('span', { class: 'cal-tag c-rest' }, 'Rest'),
        h('span', { class: 'muted small' }, '⚡ = bodyweight workouts · 🏃 = cardio · • = goals hit'))]));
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

