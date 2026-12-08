import * as db from '../db.js';
import { h, mount, header, modal } from '../ui.js';
import { goalContext, activeGoals, activeSession, suggestedTemplate, startSession, xpState } from '../store.js';
import { levelBar } from './rewards.js';
import { celebrateBadges } from './badges.js';
import { weekStatus } from '../goals.js';
import { todayKey, pretty } from '../dates.js';
import { goalRow } from './goalRow.js';

export async function renderToday(root) {
  const date = todayKey();
  const [ctx, goals, active, sessions, xp] = await Promise.all([
    goalContext(), activeGoals(), activeSession(), db.byDate('sessions', date, date), xpState(),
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
      levelBar(xp, { compact: true }),
      workoutCard,
      h('section', { class: 'card' },
        h('div', { class: 'row between' },
          h('h3', {}, 'Goals'),
          goals.length ? h('span', { class: 'muted small' }, `${onTrack}/${goals.length} weekly targets hit`) : null),
        goals.length
          ? goals.map((g) => goalRow(g, date, ctx, () => renderToday(root)))
          : h('p', { class: 'muted' }, 'No goals yet. ', h('a', { href: '#/settings/goals' }, 'Add one'))),
      h('a', { class: 'btn ghost wide', href: '#/settings/goals' }, 'Edit goals')));
  await celebrateLevel(xp);
  await celebrateBadges(xp);
}

/** Level-up popup. The first time, it introduces your starting level from past history instead. */
async function celebrateLevel(xp) {
  const seen = await db.getMeta('seenLevel', null);
  const lvl = xp.level.level;
  if (seen !== null && lvl <= seen) return;
  await db.setMeta('seenLevel', lvl, { silent: true });
  await modal((close) => [
    h('div', { class: 'celebrate' }, seen === null ? '⭐' : '🎉'),
    h('h2', { class: 'center' }, seen === null ? `You start at level ${lvl}` : `Level ${lvl}!`),
    h('p', { class: 'center' }, seen === null
      ? `Your logged history is worth ${xp.total.toLocaleString()} XP: rank "${xp.level.title}". From now on every goal and workout also earns points for the rewards shop.`
      : `Rank: ${xp.level.title}. ${xp.level.need} XP to the next level.`),
    h('button', { class: 'btn primary wide', onclick: () => close() }, seen === null ? "Let's go" : 'Keep it up'),
  ]);
}
