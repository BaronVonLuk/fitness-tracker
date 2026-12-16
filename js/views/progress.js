import { h, mount, header } from '../ui.js';
import { exerciseMap, exerciseHistory, sessionsSorted } from '../store.js';
import { suggest, topWeight, bestE1rm, fmtSets, fmtTarget, fmtW } from '../progression.js';
import { pretty, fromKey } from '../dates.js';
import { createExercise, cardioText } from './workout.js';

export async function renderProgressList(root) {
  const exercises = await exerciseMap();
  const sessions = (await sessionsSorted()).filter((s) => s.finished);
  const stats = new Map();
  for (const s of sessions) {
    for (const e of s.entries) {
      const st = stats.get(e.exerciseId) || { count: 0, last: null, tops: [] };
      st.count++;
      if (!st.last) st.last = s.date;
      const w = topWeight(e);
      if (w != null) st.tops.push(w);
      stats.set(e.exerciseId, st);
    }
  }
  const rows = [...exercises.values()]
    .map((ex) => ({ ex, st: stats.get(ex.id) }))
    .sort((a, b) => (b.st?.last || '').localeCompare(a.st?.last || '') || a.ex.name.localeCompare(b.ex.name));

  let filter = '';
  const listEl = h('div', {});
  const draw = () => mount(listEl, rows.filter((r) => r.ex.name.toLowerCase().includes(filter)).map(({ ex, st }) => {
    const tops = st?.tops || [];
    const trend = tops.length >= 2 ? tops[0] - tops[tops.length - 1] : 0;
    return h('a', { class: 'list-row', href: `#/progress/${ex.id}` },
      h('span', {}, ex.name, h('div', { class: 'muted small' },
        st ? `${st.count} session${st.count > 1 ? 's' : ''} · last ${pretty(st.last)}` : 'Not logged yet')),
      h('span', { class: 'right' },
        tops.length ? h('b', {}, fmtW(tops[0])) : null,
        trend > 0 ? h('div', { class: 'up small' }, `▲ ${trend} lb`) : trend < 0 ? h('div', { class: 'down small' }, `▼ ${-trend} lb`) : null));
  }));
  draw();

  mount(root,
    header('Progress'),
    h('main', { class: 'page' },
      h('a', { class: 'card list-row sync-card', href: '#/big' },
        h('span', {}, '🏛️ Long-term goals', h('div', { class: 'muted small' }, 'Lifting total and body weight')), h('span', { class: 'muted' }, '›')),
      h('input', { placeholder: 'Search exercises', oninput: (e) => { filter = e.target.value.toLowerCase(); draw(); } }),
      h('section', { class: 'card' }, listEl),
      h('button', { class: 'btn ghost wide', onclick: async () => { const ex = await createExercise('New exercise'); if (ex) location.hash = `#/progress/${ex.id}`; } }, '+ New exercise')));
}

export async function renderProgressDetail(root, id) {
  const exercises = await exerciseMap();
  const ex = exercises.get(id);
  if (!ex) { mount(root, header('Not found', { back: true })); return; }
  const hist = await exerciseHistory(id);

  const body = [];
  if (ex.kind === 'weight') {
    const sug = suggest(ex, hist);
    body.push(h('section', { class: `card target st-${sug.status}` },
      h('div', { class: 'muted small' }, 'Next target'),
      h('div', { class: 'target-main big' }, fmtTarget(sug) || 'Pick a weight'),
      h('div', { class: 'target-reason' }, sug.reason)));

    const points = hist.map((x) => ({ date: x.date, top: topWeight(x.entry), e1: bestE1rm(x.entry) }))
      .filter((p) => p.top != null).reverse();
    if (points.length >= 2) {
      body.push(h('section', { class: 'card' },
        h('div', { class: 'row between' }, h('h3', {}, 'Top weight'), h('span', { class: 'legend-inline small' },
          h('span', { class: 'sw sw-top' }), 'Top working set ', h('span', { class: 'sw sw-e1' }), 'Est. 1-rep max')),
        lineChart(points)));
    }
    const allTop = points.map((p) => p.top);
    if (allTop.length) {
      const best = Math.max(...allTop);
      const bestE1 = Math.max(...points.map((p) => p.e1));
      body.push(h('div', { class: 'grid2' },
        h('div', { class: 'card stat' }, h('div', { class: 'muted small' }, 'Heaviest working set'), h('div', { class: 'stat-num' }, fmtW(best))),
        h('div', { class: 'card stat' }, h('div', { class: 'muted small' }, 'Est. 1-rep max'), h('div', { class: 'stat-num' }, fmtW(Math.round(bestE1))))));
    }
  }

  body.push(h('section', { class: 'card' },
    h('h3', {}, 'History'),
    hist.length ? hist.slice(0, 60).map((x) => h('a', { class: 'list-row', href: `#/day/${x.date}` },
      h('span', { class: 'muted' }, pretty(x.date, { month: 'short', day: 'numeric', year: '2-digit' })),
      h('span', {}, ex.kind === 'weight' ? fmtSets(x.entry.sets) : ex.kind === 'cardio' ? cardioText(x.entry.cardio, x.entry.note) : (x.entry.note || 'Done'))))
      : h('p', { class: 'muted' }, 'Nothing logged yet.')));

  mount(root,
    header(ex.name, {
      back: true,
      right: h('button', { class: 'btn ghost small', onclick: async () => { if (await createExercise(ex.name, ex)) renderProgressDetail(root, id); } }, 'Edit'),
    }),
    h('main', { class: 'page' },
      ex.kind === 'weight' ? h('p', { class: 'muted small' },
        `Rep range ${ex.repMin}–${ex.repMax} · ${ex.sets || 3} working sets · ${ex.steps ? `weights: ${ex.steps.join(', ')}` : `+${ex.increment || 5} lb jumps`}`) : null,
      body));
}

/** points: [{ date, top, e1 }]. target draws a goal line; step rounds the axis labels. */
export function lineChart(points, { target = null, step = 5, dots = true } = {}) {
  const W = 340; const H = 170; const P = { l: 34, r: 8, t: 10, b: 22 };
  const t0 = fromKey(points[0].date).getTime();
  const t1 = fromKey(points[points.length - 1].date).getTime() || t0 + 1;
  const vals = points.flatMap((p) => [p.top, p.e1]).concat(target ?? []);
  let lo = Math.min(...vals); let hi = Math.max(...vals);
  const pad = Math.max(5, (hi - lo) * 0.1); lo = Math.max(0, lo - pad); hi += pad;
  const x = (d) => P.l + ((fromKey(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - P.l - P.r);
  const y = (v) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const path = (k) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ');
  const ticks = [lo, (lo + hi) / 2, hi].map((v) => Math.round(v / step) * step);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'chart');
  const fmtD = (d) => fromKey(d).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });
  svg.innerHTML = `
    ${ticks.map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${P.l - 4}" y="${y(v) + 3}" class="axis" text-anchor="end">${v}</text>`).join('')}
    <text x="${P.l}" y="${H - 6}" class="axis">${fmtD(points[0].date)}</text>
    <text x="${W - P.r}" y="${H - 6}" class="axis" text-anchor="end">${fmtD(points[points.length - 1].date)}</text>
    <path d="${path('e1')}" class="ln-e1"/>
    <path d="${path('top')}" class="ln-top"/>
    ${target === null ? '' : `<line x1="${P.l}" x2="${W - P.r}" y1="${y(target)}" y2="${y(target)}" class="ln-target"/><text x="${W - P.r}" y="${y(target) - 4}" class="axis tgt" text-anchor="end">Goal ${target}</text>`}
    ${(dots ? points : []).map((p) => `<circle cx="${x(p.date)}" cy="${y(p.top)}" r="2.6" class="pt-top"><title>${p.date}: ${p.top} lb</title></circle>`).join('')}`;
  return svg;
}
