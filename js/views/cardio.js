import * as db from '../db.js';
import { h, mount, header, modal, toast, confirmBox, numberInput } from '../ui.js';
import { exerciseMap, xpGained } from '../store.js';
import { cardioLogs, cardioWeeks } from '../cardio.js';
import { todayKey, pretty } from '../dates.js';
import { cardioText } from './workout.js';

const load = async () => {
  const [sessions, exercises] = await Promise.all([db.all('sessions'), exerciseMap()]);
  return { exercises, logs: cardioLogs(sessions, exercises) };
};

/** Log a cardio session. Resolves true if one was saved. */
export async function askCardio(dateArg) {
  const { exercises, logs } = await load();
  const types = [...exercises.values()].filter((e) => e.kind === 'cardio');
  let date = dateArg || todayKey();
  const c = { minutes: null, miles: null, calories: null };
  // Starts on whatever you did last.
  const type = h('select', {}, types.map((t) => h('option', { value: t.id, selected: t.id === logs[0]?.entry.exerciseId }, t.name)));
  const note = h('input', { placeholder: 'Optional, e.g. class name or route' });
  const num = (key, step) => numberInput(null, (v) => { c[key] = v; }, { min: 0, step });
  const ok = await modal((close) => [
    h('h3', {}, 'Log cardio'),
    h('label', { class: 'field' }, 'Type', type),
    h('div', { class: 'cardio-grid' },
      h('label', { class: 'field' }, 'Minutes', num('minutes', 'any')),
      h('label', { class: 'field' }, 'Miles', num('miles', 'any')),
      h('label', { class: 'field' }, 'Calories', num('calories', 'any'))),
    h('label', { class: 'field' }, 'Note', note),
    h('label', { class: 'field' }, 'Date',
      h('input', { type: 'date', value: date, max: todayKey(), onchange: (e) => { date = e.target.value || todayKey(); } })),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', onclick: () => close(false) }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => close(true) }, 'Save')),
  ]);
  if (!ok) return false;
  const now = new Date().toISOString();
  const gained = await xpGained(() => db.put('sessions', {
    date, startedAt: now, finishedAt: now, finished: true, kind: 'cardio', title: 'Cardio', split: null, templateId: null, note: '',
    entries: [{ exerciseId: type.value, sets: [], cardio: c, note: note.value.trim() }],
  }));
  toast(gained > 0 ? `+${gained} XP · cardio logged 🏃` : 'Cardio logged 🏃', 'good');
  return true;
}

const line = (l, exercises) => `${exercises.get(l.entry.exerciseId)?.name || l.entry.exerciseId}: ${cardioText(l.entry.cardio, l.entry.note || 'Done')}`;

const totals = (w) => [w.miles ? `${w.miles} mi` : null, w.minutes ? `${w.minutes} min` : null].filter(Boolean).join(' · ');

/** Card on Today. */
export async function cardioCard(date, redraw) {
  const { exercises, logs } = await load();
  const today = logs.filter((l) => l.date === date);
  const [week] = cardioWeeks(logs, 1);
  return h('section', { class: 'card cardio-card' },
    h('div', { class: 'row between' },
      h('span', { class: 'cardio-kicker' }, '🏃 Cardio'),
      h('span', { class: 'muted small' }, totals(week) ? `${totals(week)} this week` : 'None yet this week')),
    today.map((l) => h('div', {}, `✓ ${line(l, exercises)}`)),
    h('div', { class: 'row between' },
      h('button', { class: 'btn', onclick: async () => { if (await askCardio(date)) redraw(); } }, today.length ? '+ Log more' : '+ Log cardio'),
      h('a', { class: 'small', href: '#/cardio' }, 'History ›')));
}

export async function renderCardio(root) {
  const { exercises, logs } = await load();
  const redraw = () => renderCardio(root);
  const weeks = cardioWeeks(logs);
  const week = weeks[weeks.length - 1];
  const most = Math.max(1, ...weeks.map((w) => w.minutes));
  const stat = (label, value) => h('div', { class: 'card stat' }, h('div', { class: 'muted small' }, label), h('div', { class: 'stat-num' }, value));

  mount(root,
    header('Cardio', { back: true }),
    h('main', { class: 'page' },
      h('button', { class: 'btn primary wide', onclick: async () => { if (await askCardio()) redraw(); } }, '+ Log cardio'),
      h('div', { class: 'cardio-grid' }, stat('Days this week', week.days), stat('Minutes', week.minutes), stat('Miles', week.miles)),
      logs.length ? h('section', { class: 'card' },
        h('h3', {}, 'Minutes per week'),
        h('div', { class: 'week-bars' }, weeks.map((w) => h('div', { class: 'week-bar' },
          h('span', { class: 'tiny' }, w.minutes ? Math.round(w.minutes) : ''),
          h('div', { class: `bar ${w === week ? 'now' : ''}`, style: { height: `${Math.round((w.minutes / most) * 90)}px` } }),
          h('span', { class: 'muted tiny' }, pretty(w.start, { month: 'numeric', day: 'numeric' })))))) : null,
      h('section', { class: 'card' },
        h('h3', {}, 'History'),
        logs.length ? logs.slice(0, 60).map((l) => h('div', { class: 'list-row static' },
          h('a', { class: 'plain grow', href: `#/day/${l.date}` }, line(l, exercises),
            h('div', { class: 'muted small' }, `${pretty(l.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}${l.solo || l.session.title === 'Cardio' ? '' : ` · during ${l.session.title || 'a workout'}`}`)),
          l.solo ? h('button', {
            class: 'icon-btn small', 'aria-label': 'Delete',
            onclick: async () => { if (await confirmBox(`Delete "${line(l, exercises)}"?`, 'Delete', true)) { await db.remove('sessions', l.session.id); redraw(); } },
          }, '✕') : null)) : h('p', { class: 'muted' }, 'No cardio logged yet.'))));
}
