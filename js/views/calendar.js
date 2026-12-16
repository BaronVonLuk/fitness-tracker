import * as db from '../db.js';
import { h, mount, header, confirmBox } from '../ui.js';
import { goalContext, activeGoals, exerciseMap } from '../store.js';
import { dayValue, daySuccess } from '../goals.js';
import { toKey, fromKey, todayKey, pretty, DAY_SHORT, MONTHS, addDays } from '../dates.js';
import { fmtSets } from '../progression.js';
import { cardioText } from './workout.js';
import { microsOn, microList } from './micro.js';
import { goalRow } from './goalRow.js';

const SPLIT_CLASS = {
  'Chest/Triceps': 'c-chest', 'Back/Biceps': 'c-back', Shoulders: 'c-shoulders', 'Leg Day': 'c-legs',
};
const SPLIT_SHORT = {
  'Chest/Triceps': 'Chest', 'Back/Biceps': 'Back', Shoulders: 'Shldr', 'Leg Day': 'Legs',
};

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
  const monthWorkouts = [...byDay.keys()].filter((d) => d.startsWith(monthPrefix)).length;

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const key = addDays(gridStart, i);
    const inMonth = key.startsWith(monthPrefix);
    const ss = byDay.get(key) || [];
    const goalOk = goals.filter((g) => !g.auto && daySuccess(g, dayValue(g, key, ctx))).length;
    const rest = !ss.length && dayNotes.get(key)?.rest;
    cells.push(h('a', {
      class: `cal-cell ${inMonth ? '' : 'out'} ${key === today ? 'today' : ''} ${key > today ? 'future' : ''}`,
      href: `#/day/${key}`,
    },
    h('span', { class: 'cal-num' }, fromKey(key).getDate()),
    ss.map((s) => h('span', { class: `cal-tag ${SPLIT_CLASS[s.split] || 'c-other'}` }, SPLIT_SHORT[s.split] || (s.title || 'Workout').slice(0, 6))),
    rest ? h('span', { class: 'cal-tag c-rest' }, 'Rest') : null,
    microCount.has(key) ? h('span', { class: 'cal-micro' }, `⚡${microCount.get(key)}`) : null,
    goalOk ? h('span', { class: 'cal-goals' }, '•'.repeat(Math.min(goalOk, 4))) : null));
  }

  mount(root,
    header('Calendar'),
    h('main', { class: 'page' },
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
        h('span', { class: 'muted small' }, '⚡ = micro workouts · • = goals hit'))));
}

export async function renderDay(root, date) {
  const [sessions, ctx, goals, exercises] = await Promise.all([
    db.byDate('sessions', date, date), goalContext(), activeGoals(), exerciseMap(),
  ]);
  const noteRow = await db.getMeta(`note:${date}`, null);
  const micros = await microsOn(date);
  const finished = sessions.filter((s) => s.finished);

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
      const txt = ex?.kind === 'weight' || (!ex && e.sets?.length) ? fmtSets(e.sets)
        : ex?.kind === 'cardio' ? cardioText(e.cardio, e.note) : (e.note || (e.done ? 'Done' : '—'));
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
        h('h3', {}, 'Micro workouts'),
        microList(micros, () => renderDay(root, date)),
        h('a', { class: 'btn ghost small', href: `#/micro/${date}` }, '+ Micro workout')) : null,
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

