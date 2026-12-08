import * as db from '../db.js';
import { h, mount, header } from '../ui.js';
import { goalContext, activeGoals, activeSession, suggestedTemplate, startSession } from '../store.js';
import { weekStatus } from '../goals.js';
import { todayKey, pretty } from '../dates.js';
import { goalRow } from './goalRow.js';

export async function renderToday(root) {
  const date = todayKey();
  const [ctx, goals, active, sessions] = await Promise.all([
    goalContext(), activeGoals(), activeSession(), db.byDate('sessions', date, date),
  ]);
  const done = sessions.filter((s) => s.finished);
  const next = await suggestedTemplate();

  let workoutCard;
  if (active) {
    workoutCard = h('a', { class: 'hero-btn', href: '#/session' },
      h('span', { class: 'hero-kicker' }, 'In progress'),
      h('span', { class: 'hero-title' }, `Resume ${active.title}`),
      h('span', { class: 'hero-sub' }, `${active.entries.length} exercises`));
  } else if (done.length) {
    workoutCard = h('a', { class: 'hero-btn done', href: `#/day/${date}` },
      h('span', { class: 'hero-kicker' }, 'Logged today ✓'),
      h('span', { class: 'hero-title' }, done.map((s) => s.title).join(' + ')),
      h('span', { class: 'hero-sub' }, 'Tap to review'));
  } else if (next) {
    workoutCard = h('button', {
      class: 'hero-btn',
      onclick: async () => { await startSession(next, date); location.hash = '#/session'; },
    },
    h('span', { class: 'hero-kicker' }, 'Up next'),
    h('span', { class: 'hero-title' }, next.name),
    h('span', { class: 'hero-sub' }, 'Start with targets ready · or pick another in Workout'));
  }

  const onTrack = goals.filter((g) => weekStatus(g, date, ctx).met).length;

  mount(root,
    header('Today', { right: h('span', { class: 'muted' }, pretty(date)) }),
    h('main', { class: 'page' },
      workoutCard,
      h('section', { class: 'card' },
        h('div', { class: 'row between' },
          h('h3', {}, 'Goals'),
          goals.length ? h('span', { class: 'muted small' }, `${onTrack}/${goals.length} weekly targets hit`) : null),
        goals.length
          ? goals.map((g) => goalRow(g, date, ctx, () => renderToday(root)))
          : h('p', { class: 'muted' }, 'No goals yet. ', h('a', { href: '#/settings/goals' }, 'Add one'))),
      h('a', { class: 'btn ghost wide', href: '#/settings/goals' }, 'Edit goals')));
}
