import * as db from '../db.js';
import { h, mount, header, toast, confirmBox } from '../ui.js';
import { xpState } from '../store.js';
import { XP, MICRO_XP_PER_DAY } from '../xp.js';
import { MOVES, COMBOS, moveById, withAmounts, microText, comboFor } from '../micro.js';
import { todayKey, pretty } from '../dates.js';
import { startRest } from '../rest.js';

let swaps = 0; // how many times the Today suggestion was swapped since the app opened

export const microsOn = async (date) => (await db.byDate('micros', date, date)).sort((a, b) => (a.at || '').localeCompare(b.at || ''));

/** Save one micro workout and say what it earned (micro XP + "Move" goal + any weekly target). */
async function logMicro(moves, date) {
  const before = (await xpState()).total;
  await db.put('micros', { date, at: new Date().toISOString(), moves });
  const gained = (await xpState()).total - before;
  if (navigator.vibrate) navigator.vibrate(12);
  toast(gained > 0 ? `+${gained} XP · nice work ⚡` : 'Logged ⚡ Every bit counts', 'good');
}

const timerButtons = (moves) => moves.filter((m) => moveById.get(m.id)?.timed).map((m) => h('button', {
  class: 'btn ghost small', onclick: () => startRest(m.amount, moveById.get(m.id).name, 'hold'),
}, `⏱ ${m.amount} s ${moveById.get(m.id).name}`));

/** Card on Today: one suggestion, one tap to log. */
export async function microCard(date, redraw) {
  const [done, amounts] = await Promise.all([microsOn(date), db.getMeta('microAmounts', {})]);
  const moves = withAmounts(comboFor(date, done.length + swaps), amounts);
  return h('section', { class: 'card micro-card' },
    h('div', { class: 'row between' },
      h('span', { class: 'micro-kicker' }, '⚡ Micro workout'),
      h('span', { class: 'muted small' }, done.length ? `${done.length} done today` : 'No gym needed')),
    h('div', { class: 'micro-title' }, microText(moves)),
    h('div', { class: 'row' },
      h('button', {
        class: 'btn primary grow',
        onclick: async (e) => { e.currentTarget.disabled = true; await logMicro(moves, date); redraw(); },
      }, 'Did it ✓'),
      h('button', { class: 'btn ghost', onclick: () => { swaps++; redraw(); } }, 'Swap'),
      timerButtons(moves)),
    h('a', { class: 'small', href: '#/micro' }, 'More ideas, or build your own ›'));
}

/** Logged micros with delete buttons; used here and on the calendar's day page. */
export function microList(micros, redraw) {
  return micros.map((m) => h('div', { class: 'list-row static' },
    h('span', {}, `⚡ ${microText(m.moves)}`),
    h('button', {
      class: 'link danger-text small',
      onclick: async () => { if (await confirmBox(`Delete "${microText(m.moves)}"?`, 'Delete', true)) { await db.remove('micros', m.id); redraw(); } },
    }, 'Delete')));
}

export async function renderMicro(root, dateArg) {
  const today = todayKey();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dateArg || '') && dateArg <= today ? dateArg : today;
  const amounts = { ...(await db.getMeta('microAmounts', {})) };
  const picked = new Set();
  const doneBox = h('div', {}); const comboBox = h('div', {}); const moveBox = h('div', {}); const logBox = h('div', { class: 'micro-log' });

  const drawDone = async () => {
    const done = await microsOn(date);
    mount(doneBox, done.length ? h('section', { class: 'card' },
      h('h3', {}, date === today ? `Done today: ${done.length}` : `Logged: ${done.length}`), microList(done, drawDone)) : null);
  };
  const log = async (moves, btn) => { btn.disabled = true; await logMicro(moves, date); btn.disabled = false; await drawDone(); };

  const drawCombos = () => mount(comboBox, COMBOS.map((ids) => {
    const moves = withAmounts(ids, amounts);
    return h('div', { class: 'list-row static' }, h('span', { class: 'grow' }, microText(moves)),
      h('span', { class: 'row tight' }, timerButtons(moves).map((b) => { b.textContent = '⏱'; b.setAttribute('aria-label', 'Start timer'); return b; }),
        h('button', { class: 'btn small', onclick: (e) => log(moves, e.currentTarget) }, 'Did it')));
  }));

  const drawLog = () => {
    const moves = withAmounts([...picked], amounts);
    mount(logBox, h('button', {
      class: 'btn primary wide', disabled: !moves.length,
      onclick: async (e) => { await log(moves, e.currentTarget); picked.clear(); drawMoves(); drawLog(); },
    }, moves.length ? `Log ${microText(moves)}` : 'Tick the moves you did'));
  };

  const drawMoves = () => mount(moveBox, MOVES.map((m) => {
    const val = amounts[m.id] || m.amount;
    const set = async (v) => {
      amounts[m.id] = Math.max(m.step, v);
      drawMoves(); drawCombos(); drawLog();
      await db.setMeta('microAmounts', amounts);
    };
    const on = picked.has(m.id);
    return h('div', { class: 'list-row static' },
      h('button', {
        class: 'link grow left micro-move', 'aria-pressed': String(on),
        onclick: () => { if (on) picked.delete(m.id); else picked.add(m.id); drawMoves(); drawLog(); },
      }, h('span', { class: `micro-tick ${on ? 'on' : ''}` }, '✓'), `${m.icon} ${m.name}`),
      h('div', { class: 'stepper' },
        h('button', { class: 'step', 'aria-label': `Fewer ${m.name}`, onclick: () => set(val - m.step) }, '−'),
        h('span', { class: 'micro-amt' }, m.timed ? `${val} s` : String(val)),
        h('button', { class: 'step', 'aria-label': `More ${m.name}`, onclick: () => set(val + m.step) }, '+')));
  }));

  drawCombos(); drawMoves(); drawLog(); await drawDone();
  mount(root,
    header('Micro workouts', { back: true, right: date === today ? null : h('span', { class: 'muted' }, pretty(date)) }),
    h('main', { class: 'page' },
      doneBox,
      h('section', { class: 'card' },
        h('h3', {}, 'Quick picks'),
        h('p', { class: 'muted small' }, `A couple of minutes, anywhere, as often as you like. +${XP.micro} XP each for the first ${MICRO_XP_PER_DAY} a day.`),
        comboBox),
      h('section', { class: 'card' },
        h('h3', {}, 'Build your own'),
        h('p', { class: 'muted small' }, 'Tick the moves you did. The numbers are your usual amounts and are used in the quick picks too.'),
        moveBox, logBox)));
}
