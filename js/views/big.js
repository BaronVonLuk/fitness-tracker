import * as db from '../db.js';
import { h, mount, header, modal, toast, confirmBox, numberInput } from '../ui.js';
import { xpState } from '../store.js';
import { XP } from '../xp.js';
import { TOTAL_STEP, WEIGHT_STEP } from '../big.js';
import { parseWeightCsv } from '../renpho.js';
import { todayKey, pretty, daysBetween, addDays } from '../dates.js';
import { lineChart } from './progress.js';

const SHORT = { month: 'short', day: 'numeric' };
const LONG = { month: 'short', day: 'numeric', year: 'numeric' };
const one = (n) => (Math.round(n * 10) / 10).toFixed(1);
const weightId = (date) => `w:${date}`;

const bar = (pct, ready) => h('div', { class: 'xp-track' },
  h('div', { class: `xp-fill ${ready ? 'ready' : ''}`, style: { width: `${Math.round(pct * 100)}%` } }));

/** Ask for a weigh-in. Resolves true if one was saved. */
function askWeight(last) {
  let lb = null; let date = todayKey();
  return modal((close) => [
    h('h3', {}, 'Log weight'),
    h('label', { class: 'field' }, 'Weight (lb)', numberInput(null, (v) => { lb = v; }, { step: '0.1', placeholder: last ? one(last) : '' })),
    h('label', { class: 'field' }, 'Date',
      h('input', { type: 'date', value: date, max: date, onchange: (e) => { date = e.target.value || todayKey(); } })),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', onclick: () => close(false) }, 'Cancel'),
      h('button', {
        class: 'btn primary',
        onclick: async () => {
          if (!(lb >= 60 && lb <= 800)) { toast('Enter your weight in pounds', 'bad'); return; }
          await db.put('weights', { id: weightId(date), date, lb: Math.round(lb * 10) / 10, source: 'manual' });
          close(true);
        },
      }, 'Save')),
  ]);
}

const weightLine = (w) => {
  if (!w.now) return 'No weigh-ins yet';
  if (w.under) return `Under ${w.target}!`;
  return `${one(w.toGo)} lb to go${w.eta ? ` · around ${pretty(w.eta, LONG)} at this pace` : ''}`;
};

/** Compact card on Today. */
export function bigCard({ lift, weight }, redraw) {
  const stale = weight.now ? daysBetween(weight.now.date, todayKey()) : null;
  return h('section', { class: 'card big-card' },
    h('div', { class: 'row between' }, h('h3', {}, 'Long-term goals'), h('a', { class: 'small', href: '#/big' }, 'Details ›')),
    h('a', { class: 'big-row', href: '#/big' },
      h('div', { class: 'row between' }, h('b', {}, `🏛️ ${lift.target} lb club`), h('span', { class: 'small' }, `${lift.total} / ${lift.target}`)),
      bar(lift.pct, !!lift.hitOn)),
    h('a', { class: 'big-row', href: '#/big' },
      h('div', { class: 'row between' }, h('b', {}, `⚖️ Under ${weight.target} lb`), h('span', { class: 'small' }, weight.now ? `${one(weight.now.avg)} lb` : '—')),
      weight.now ? bar(weight.pct, weight.under) : null,
      h('div', { class: 'muted small' }, weightLine(weight))),
    h('div', { class: 'row between' },
      h('span', { class: 'muted small' }, stale === null ? 'Log it here or import from Renpho'
        : stale === 0 ? 'Weighed in today ✓' : `Last weigh-in ${stale} day${stale === 1 ? '' : 's'} ago`),
      h('button', { class: 'btn small', onclick: async () => { if (await askWeight(weight.now?.lb)) redraw(); } }, '+ Weight')));
}

/** One popup when a long-term goal is reached. */
export async function celebrateBig({ lift, weight }) {
  const seen = await db.getMeta('bigSeen', {});
  const hits = [
    lift.hitOn && [`total:${lift.target}`, '🏛️', `Welcome to the ${lift.target} lb club!`, `Squat, bench and deadlift: ${lift.total} lb in total.`],
    weight.hitOn && [`weight:${weight.target}`, '⚖️', `Under ${weight.target} lb!`, `Your 7-day average crossed below ${weight.target} on ${pretty(weight.hitOn, LONG)}.`],
  ].filter((x) => x && !seen[x[0]]);
  if (!hits.length) return;
  await db.setMeta('bigSeen', { ...seen, ...Object.fromEntries(hits.map((x) => [x[0], true])) });
  for (const [, icon, title, text] of hits) {
    await modal((close) => [
      h('div', { class: 'celebrate' }, icon), h('h2', { class: 'center' }, title), h('p', { class: 'center' }, text),
      h('button', { class: 'btn primary wide', onclick: () => close() }, 'Earned it'),
    ]);
  }
}

// ---------- Renpho import ----------

async function importText(text) {
  let rows;
  try { rows = parseWeightCsv(text); } catch (e) { toast(e.message, 'bad'); return false; }
  rows = rows.filter((r) => r.date <= todayKey());
  const have = new Map((await db.all('weights', { includeDeleted: true })).map((w) => [w.id, w]));
  // Weigh-ins you deleted stay deleted; unchanged ones aren't rewritten.
  const fresh = rows.filter((r) => !have.has(weightId(r.date)));
  const changed = rows.filter((r) => { const w = have.get(weightId(r.date)); return w && !w.deleted && w.lb !== r.lb; });
  if (!fresh.length && !changed.length) { toast('Already up to date: nothing new in that file', 'good'); return false; }
  const last = rows[rows.length - 1];
  const ok = await modal((close) => [
    h('h3', {}, 'Import weigh-ins?'),
    h('p', {}, `${fresh.length} new${changed.length ? ` and ${changed.length} updated` : ''}, from ${pretty(rows[0].date, LONG)} to ${pretty(last.date, LONG)}.`),
    h('div', { class: 'pr-list' }, rows.slice(-3).reverse().map((r) => h('div', { class: 'row between' }, h('span', {}, pretty(r.date, LONG)), h('b', {}, `${one(r.lb)} lb`)))),
    h('p', { class: 'muted small' }, 'Check that the dates and weights above look right. If a day has several weigh-ins, the first one is used.'),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', onclick: () => close(false) }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => close(true) }, 'Import')),
  ]);
  if (!ok) return false;
  await db.putMany('weights', [...fresh, ...changed].map((r) => ({ id: weightId(r.date), date: r.date, lb: r.lb, source: 'renpho' })));
  toast(`Imported ${fresh.length + changed.length} weigh-ins`, 'good');
  return true;
}

async function readText(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const enc = buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(buf);
}

/** A file sent through Android's Share menu waits in this cache (put there by the service worker). */
async function takeShared() {
  if (!('caches' in window)) return null;
  const cache = await caches.open('fitness-shared');
  const res = await cache.match('shared-weight');
  if (!res) return null;
  await cache.delete('shared-weight');
  return readText(res);
}

// ---------- Page ----------

export async function renderBig(root, action) {
  const { big: { lift, weight } } = await xpState();
  const redraw = () => renderBig(root);
  const recent = [...weight.points].reverse().slice(0, 14);
  const chartPts = weight.points.filter((p) => p.date >= addDays(todayKey(), -365)).map((p) => ({ date: p.date, top: p.avg, e1: p.lb }));

  mount(root,
    header('Long-term goals', {
      back: true,
      right: h('button', { class: 'btn ghost small', onclick: async () => { if (await editTargets(lift.target, weight.target)) redraw(); } }, 'Edit'),
    }),
    h('main', { class: 'page' },
      h('section', { class: 'card' },
        h('div', { class: 'row between' }, h('h3', {}, `🏛️ ${lift.target} lb club`), lift.hitOn ? h('span', { class: 'up small' }, `✓ ${pretty(lift.hitOn, LONG)}`) : null),
        h('div', { class: 'stat-num big-num' }, `${lift.total} lb`),
        h('div', { style: { margin: '8px 0' } }, bar(lift.pct, !!lift.hitOn)),
        h('p', { class: 'muted small' }, `${lift.hitOn ? '' : `${lift.toGo} lb to go. `}Your heaviest squat, bench and deadlift added together.`),
        lift.lifts.map((l) => h('a', { class: 'list-row', href: `#/progress/${l.id}` },
          h('span', {}, l.name,
            h('div', { class: 'muted small' }, l.est === null ? 'Not logged in the last 90 days' : `Recent strength: about ${l.est} lb for one rep`),
            l.est !== null && l.best !== null && l.est >= l.best + 5 ? h('div', { class: 'up small' }, 'Recent sets suggest a new best is there') : null),
          h('span', { class: 'right' }, h('b', {}, l.best === null ? '—' : `${l.best} lb`),
            l.bestOn ? h('div', { class: 'muted small' }, pretty(l.bestOn, LONG)) : null)))),

      h('section', { class: 'card' },
        h('div', { class: 'row between' }, h('h3', {}, `⚖️ Under ${weight.target} lb`), weight.hitOn ? h('span', { class: 'up small' }, `✓ ${pretty(weight.hitOn, LONG)}`) : null),
        weight.now ? [
          h('div', { class: 'stat-num big-num' }, `${one(weight.now.avg)} lb`),
          h('div', { class: 'muted small' }, `7-day average · last weigh-in ${one(weight.now.lb)} lb on ${pretty(weight.now.date, SHORT)}`),
          h('div', { style: { margin: '8px 0' } }, bar(weight.pct, weight.under)),
          h('p', { class: 'small' }, weightLine(weight)),
          h('p', { class: 'muted small' }, weight.perWeek === null ? 'Your pace shows up after about 10 days of weigh-ins.'
            : Math.abs(weight.perWeek) < 0.1 ? 'Last 4 weeks: holding steady.'
              : `Last 4 weeks: ${weight.perWeek < 0 ? 'down' : 'up'} ${one(Math.abs(weight.perWeek))} lb a week.`),
          weight.tooFast && !weight.under ? h('p', { class: 'small warn-text' },
            'That is over 1% of your body weight a week. Cutting slower makes it easier to keep your strength for the lifting goal.') : null,
          chartPts.length >= 2 ? [
            h('div', { class: 'legend-inline small' }, h('span', { class: 'sw sw-top' }), '7-day average ', h('span', { class: 'sw sw-e1' }), 'Each weigh-in'),
            lineChart(chartPts, { target: weight.target, step: 1, dots: false })] : null,
        ] : h('p', { class: 'muted' }, 'No weigh-ins yet. Import your Renpho history to start with a full chart.'),
        h('div', { class: 'grid2', style: { marginTop: '10px' } },
          h('button', { class: 'btn primary', onclick: async () => { if (await askWeight(weight.now?.lb)) redraw(); } }, '+ Weight'),
          h('label', { class: 'btn file-btn' }, 'Import Renpho',
            h('input', {
              type: 'file',
              onchange: async (e) => {
                const f = e.target.files[0];
                if (!f) return;
                const text = await readText(f);
                e.target.value = '';
                if (await importText(text)) redraw();
              },
            }))),
        h('p', { class: 'muted small' }, 'Export your data as a CSV in Renpho, then choose the file here. If Renpho opens your phone\'s Share menu, you can also send it straight to this app. Importing the same file twice is fine.')),

      recent.length ? h('section', { class: 'card' },
        h('h3', {}, 'Weigh-ins'),
        recent.map((p) => h('div', { class: 'list-row static' },
          h('span', { class: 'muted' }, pretty(p.date)),
          h('span', { class: 'row tight' }, h('b', {}, `${one(p.lb)} lb`),
            h('button', {
              class: 'icon-btn small', 'aria-label': `Delete ${p.date}`,
              onclick: async () => {
                if (await confirmBox(`Delete ${one(p.lb)} lb on ${pretty(p.date)}?`, 'Delete', true)) { await db.remove('weights', weightId(p.date)); redraw(); }
              },
            }, '✕'))))) : null,
      h('p', { class: 'muted small' }, `Milestones: +${XP.milestone} XP for every ${TOTAL_STEP} lb added to your lifting total and every ${WEIGHT_STEP} lb your average drops. Reaching a goal: +${XP.bigGoal} XP.`)));

  if (action === 'import') {
    history.replaceState(null, '', '#/big');
    const text = await takeShared();
    if (text === null) toast('No file came through. Use Import Renpho instead.', 'bad');
    else if (await importText(text)) redraw();
  }
}

function editTargets(total, weight) {
  const t = { total, weight };
  return modal((close) => [
    h('h3', {}, 'Long-term targets'),
    h('label', { class: 'field' }, 'Squat + bench + deadlift (lb)', numberInput(total, (v) => { t.total = v; })),
    h('label', { class: 'field' }, 'Body weight under (lb)', numberInput(weight, (v) => { t.weight = v; })),
    h('div', { class: 'row end' },
      h('button', { class: 'btn ghost', onclick: () => close(false) }, 'Cancel'),
      h('button', {
        class: 'btn primary',
        onclick: async () => {
          if (!(t.total > 0 && t.weight > 0)) { toast('Fill in both numbers', 'bad'); return; }
          await db.setMeta('bigGoals', t); close(true);
        },
      }, 'Save')),
  ]);
}
