import * as db from '../db.js';
import { h, mount, header, modal } from '../ui.js';
import { xpState } from '../store.js';
import { earnedKeys } from '../badges.js';
import { pretty } from '../dates.js';

const TIER_CLASS = ['t-bronze', 't-silver', 't-gold', 't-plat', 't-diamond', 't-master', 't-legend', 't-mythic'];

const medal = (t, i, fam, size = '') => h('span', {
  class: `medal ${TIER_CLASS[i] || ''} ${t.earnedOn ? 'on' : ''} ${size}`,
  title: t.earnedOn ? `${t.label}: ${fam.fmt(t.threshold)} · ${pretty(t.earnedOn)}` : `${t.label}: ${fam.fmt(t.threshold)}`,
}, t.earnedOn ? fam.icon : '🔒');

export async function renderBadges(root) {
  const state = await xpState();
  const fams = state.badges;
  const total = fams.reduce((a, f) => a + f.tiers.length, 0);
  const earned = fams.reduce((a, f) => a + f.earned, 0);
  // Closest-to-done first among in-progress families, fully maxed families last.
  const prog = (f) => (f.next ? f.value / f.next.threshold : -1);
  const order = [...fams].sort((a, b) => prog(b) - prog(a));
  const recent = fams.flatMap((f) => f.tiers.filter((t) => t.earnedOn).map((t) => ({ f, t, i: f.tiers.indexOf(t) })))
    .sort((a, b) => b.t.earnedOn.localeCompare(a.t.earnedOn)).slice(0, 6);

  mount(root,
    header('Badge cabinet', { back: true }),
    h('main', { class: 'page' },
      h('section', { class: 'card center' },
        h('div', { class: 'stat-num big-num' }, `${earned} / ${total}`),
        h('div', { class: 'muted small' }, 'badges earned · free, just for doing the work'),
        h('div', { class: 'xp-track', style: { marginTop: '10px' } }, h('div', { class: 'xp-fill ready', style: { width: `${Math.round((earned / total) * 100)}%` } }))),
      recent.length ? h('section', { class: 'card' },
        h('h3', {}, 'Latest'),
        h('div', { class: 'recent-badges' }, recent.map(({ f, t, i }) => h('div', { class: 'recent-badge' },
          medal(t, i, f, 'lg'),
          h('div', { class: 'small' }, f.name), h('div', { class: 'muted tiny' }, `${t.label} · ${pretty(t.earnedOn, { month: 'short', day: 'numeric' })}`))))) : null,
      order.map((f) => {
        const pct = f.next ? Math.min(100, Math.round((f.value / f.next.threshold) * 100)) : 100;
        return h('button', { class: 'card badge-fam', onclick: () => familyDetail(f) },
          h('div', { class: 'row between' },
            h('div', { class: 'fam-title' }, h('span', { class: 'fam-icon' }, f.icon), h('b', {}, f.name)),
            h('span', { class: 'muted small' }, `${f.earned}/${f.tiers.length}`)),
          h('div', { class: 'medals' }, f.tiers.map((t, i) => medal(t, i, f))),
          f.next
            ? [h('div', { class: 'xp-track thin' }, h('div', { class: 'xp-fill', style: { width: `${pct}%` } })),
              h('div', { class: 'muted small' }, `${f.fmt(f.value)} / ${f.fmt(f.next.threshold)} ${f.unit} · next: ${f.next.label}`)]
            : h('div', { class: 'small up' }, `All tiers earned · ${f.fmt(f.value)} ${f.unit}`));
      })));
  await db.setMeta('seenBadges', earnedKeys(fams));
}

function familyDetail(f) {
  return modal((close) => [
    h('div', { class: 'celebrate' }, f.icon),
    h('h2', { class: 'center' }, f.name),
    h('p', { class: 'center muted' }, `${f.fmt(f.value)} ${f.unit} so far`),
    h('div', {}, f.tiers.map((t, i) => h('div', { class: 'list-row static' },
      h('span', { class: 'row' }, medal(t, i, f), h('span', {}, `${t.label} · ${f.fmt(t.threshold)}`)),
      h('span', { class: t.earnedOn ? 'up small' : 'muted small' }, t.earnedOn ? pretty(t.earnedOn, { month: 'short', day: 'numeric', year: 'numeric' }) : `${f.fmt(Math.max(0, t.threshold - f.value))} to go`)))),
    h('button', { class: 'btn primary wide', onclick: () => close() }, 'Close'),
  ]);
}

/** Popup for badges earned since last time. First run: one summary instead of dozens of popups. */
export async function celebrateBadges(state) {
  const keys = earnedKeys(state.badges);
  const seen = await db.getMeta('seenBadges', null);
  if (seen === null) {
    await db.setMeta('seenBadges', keys);
    if (!keys.length) return;
    await modal((close) => [
      h('div', { class: 'celebrate' }, '🏅'),
      h('h2', { class: 'center' }, 'Badge cabinet unlocked'),
      h('p', { class: 'center' }, `Your history already earned you ${keys.length} badges. Every family has more tiers to chase.`),
      h('a', { class: 'btn primary wide', href: '#/badges', onclick: () => close() }, 'See my badges'),
      h('button', { class: 'btn ghost wide', onclick: () => close() }, 'Later'),
    ]);
    return;
  }
  const seenSet = new Set(seen);
  const fresh = state.badges.flatMap((f) => f.tiers.map((t, i) => ({ f, t, i })).filter(({ t }) => t.earnedOn && !seenSet.has(t.key)));
  if (!fresh.length) return;
  await db.setMeta('seenBadges', keys);
  await modal((close) => [
    h('div', { class: 'celebrate' }, fresh.length === 1 ? fresh[0].f.icon : '🏅'),
    h('h2', { class: 'center' }, fresh.length === 1 ? 'Badge earned!' : `${fresh.length} badges earned!`),
    h('div', { class: 'stack' }, fresh.map(({ f, t, i }) => h('div', { class: 'row' },
      medal(t, i, f), h('span', {}, h('b', {}, `${f.name} · ${t.label}`), h('div', { class: 'muted small' }, `${f.fmt(t.threshold)} ${f.unit}`))))),
    h('a', { class: 'btn primary wide', href: '#/badges', onclick: () => close() }, 'Open cabinet'),
    h('button', { class: 'btn ghost wide', onclick: () => close() }, 'Nice'),
  ]);
}
