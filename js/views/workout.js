import * as db from '../db.js';
import { h, mount, toast, modal, confirmBox, numberInput, header } from '../ui.js';
import {
  exerciseMap, exerciseHistory, suggestedTemplate, startSession, activeSession, buildEntry, sessionsSorted,
} from '../store.js';
import { suggest, fmtSets, fmtTarget, isWeightPR, workingSets, fmtW } from '../progression.js';
import { isCardioLog } from '../cardio.js';
import { todayKey, pretty } from '../dates.js';
import { XP } from '../xp.js';
import { startRest, stopRest, restFor, keepAwake } from '../rest.js';

const STATUS = {
  new: { icon: '✦', label: 'New lift' },
  progress: { icon: '↗', label: 'Add reps' },
  up: { icon: '⬆', label: 'Weight up' },
  repeat: { icon: '↻', label: 'Repeat' },
  stalled: { icon: '⚠', label: 'Stalled' },
  rebase: { icon: '◎', label: 'New cycle' },
};

// ---------- Picker ----------

export async function renderWorkoutPicker(root) {
  const active = await activeSession();
  if (active) { location.hash = '#/session'; return; }

  const templates = (await db.all('templates')).sort((a, b) => a.order - b.order);
  const sug = await suggestedTemplate();
  const recent = (await sessionsSorted()).filter((s) => s.finished && !isCardioLog(s)).slice(0, 6);
  let date = sessionStorage.getItem('pickDate') || todayKey();
  sessionStorage.removeItem('pickDate');

  const go = async (t) => {
    await startSession(t, date);
    location.hash = '#/session';
  };

  const group = (label, prefix) => h('section', { class: 'card' },
    h('h3', {}, label),
    h('div', { class: 'grid2' }, templates.filter((t) => t.id.startsWith(prefix)).map((t) =>
      h('button', { class: 'btn tile', onclick: () => go(t) }, t.split))));

  const custom = templates.filter((t) => !t.id.startsWith('gym') && !t.id.startsWith('home'));

  mount(root,
    header('Workout'),
    h('main', { class: 'page' },
      sug && h('button', { class: 'hero-btn', onclick: () => go(sug) },
        h('span', { class: 'hero-kicker' }, 'Up next'),
        h('span', { class: 'hero-title' }, sug.name),
        h('span', { class: 'hero-sub' }, `${sug.exerciseIds.length} exercises · targets ready`)),
      h('a', { class: 'card list-row sync-card', href: '#/micro' },
        h('span', {}, '⚡ Bodyweight workout', h('div', { class: 'muted small' }, 'A couple of minutes, anywhere')),
        h('span', { class: 'muted' }, '›')),
      h('a', { class: 'card list-row sync-card', href: '#/cardio' },
        h('span', {}, '🏃 Cardio', h('div', { class: 'muted small' }, 'Log it and see your weeks')),
        h('span', { class: 'muted' }, '›')),
      h('label', { class: 'field inline' }, 'Date',
        h('input', { type: 'date', value: date, max: todayKey(), onchange: (e) => { date = e.target.value || todayKey(); } })),
      group('Gym', 'gym'),
      group('Home', 'home'),
      custom.length ? h('section', { class: 'card' }, h('h3', {}, 'My templates'),
        h('div', { class: 'grid2' }, custom.map((t) => h('button', { class: 'btn tile', onclick: () => go(t) }, t.name)))) : null,
      h('button', { class: 'btn ghost wide', onclick: () => go(null) }, '+ Empty workout'),
      recent.length ? h('section', { class: 'card' },
        h('h3', {}, 'Recent'),
        recent.map((s) => h('a', { class: 'list-row', href: `#/day/${s.date}` },
          h('span', {}, s.title || 'Workout'), h('span', { class: 'muted' }, pretty(s.date))))) : null));
}

// ---------- Live session ----------

export async function renderSession(root) {
  let session = await activeSession();
  if (!session) { location.hash = '#/workout'; return; }
  const exercises = await exerciseMap();
  const histories = new Map();
  for (const e of session.entries) {
    histories.set(e.exerciseId, await exerciseHistory(e.exerciseId, { excludeSessionId: session.id }));
  }

  let saveTimer;
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => db.put('sessions', session), 250);
  };
  const saveNow = async () => { clearTimeout(saveTimer); session = await db.put('sessions', session); };

  const list = h('div', { class: 'entries' });

  function draw() {
    mount(list, session.entries.map((entry, i) => entryCard(entry, i)));
  }

  function entryCard(entry, idx) {
    const ex = exercises.get(entry.exerciseId) || { name: entry.exerciseId, kind: 'weight' };
    const hist = histories.get(entry.exerciseId) || [];
    // For lifts, "Last" is the most recent session with usable sets (the one the target is based on).
    const last = (ex.kind === 'weight' && hist.find((x) => workingSets(x.entry).length)) || hist[0];
    const menu = h('button', {
      class: 'icon-btn small', 'aria-label': 'Exercise options',
      onclick: () => entryMenu(entry, idx),
    }, '⋯');

    const head = h('div', { class: 'entry-head' },
      h('div', {},
        h('h3', {}, ex.name),
        ex.kind === 'weight' ? h('div', { class: 'muted small' },
          `${ex.repMin}–${ex.repMax} reps · ${ex.sets || 3} sets · ${ex.steps ? 'next bell size' : `+${ex.increment || 5} lb`}`) : null),
      menu);

    if (ex.kind === 'cardio') {
      const c = entry.cardio || (entry.cardio = {});
      return h('section', { class: 'card entry' }, head,
        last ? h('div', { class: 'last' }, 'Last: ', cardioText(last.entry.cardio, last.entry.note), h('span', { class: 'muted' }, ` · ${pretty(last.date)}`)) : null,
        h('div', { class: 'cardio-grid' },
          h('label', { class: 'field' }, 'Minutes', numberInput(c.minutes, (v) => { c.minutes = v; save(); })),
          h('label', { class: 'field' }, 'Miles', numberInput(c.miles, (v) => { c.miles = v; save(); }, { step: '0.01' })),
          h('label', { class: 'field' }, 'Calories', numberInput(c.calories, (v) => { c.calories = v; save(); }))));
    }

    if (ex.kind !== 'weight') {
      return h('section', { class: `card entry ${entry.done ? 'is-done' : ''}` }, head,
        h('div', { class: 'row' },
          h('input', { class: 'grow', value: entry.note || '', placeholder: 'Notes', oninput: (e) => { entry.note = e.target.value; save(); } }),
          h('button', {
            class: `check ${entry.done ? 'on' : ''}`, 'aria-label': 'Done',
            onclick: () => { entry.done = !entry.done; save(); draw(); },
          }, '✓')));
    }

    const sug = suggest(ex, hist);
    const st = STATUS[sug.status];
    return h('section', { class: 'card entry' }, head,
      h('div', { class: 'last' },
        last ? ['Last: ', h('b', {}, fmtSets(last.entry.sets)), h('span', { class: 'muted' }, ` · ${pretty(last.date)}`)] : h('span', { class: 'muted' }, 'No history yet')),
      h('div', { class: `target st-${sug.status}` },
        h('span', { class: 'target-badge' }, `${st.icon} ${st.label}`),
        h('span', { class: 'target-main' }, fmtTarget(sug) || 'Pick a weight'),
        h('div', { class: 'target-reason' }, sug.reason)),
      h('div', { class: 'sets' },
        h('div', { class: 'set-row set-head' }, h('span', {}, 'Set'), h('span', {}, 'lb'), h('span', {}, 'Reps'), h('span', {})),
        entry.sets.map((s, si) => setRow(entry, s, si))),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost small', onclick: () => addSet(entry, false) }, '+ Set'),
        h('button', { class: 'btn ghost small', onclick: () => addSet(entry, true) }, '+ Warm-up'),
        entry.sets.length ? h('button', { class: 'btn ghost small', onclick: () => { entry.sets.pop(); save(); draw(); } }, '− Set') : null),
      h('input', { class: 'note', value: entry.note || '', placeholder: 'Note (optional)', oninput: (e) => { entry.note = e.target.value; save(); } }));
  }

  function setRow(entry, s, si) {
    const workingIdx = entry.sets.slice(0, si + 1).filter((x) => !x.warmup).length;
    return h('div', { class: `set-row ${s.done ? 'is-done' : ''} ${s.warmup ? 'is-warm' : ''}` },
      h('button', {
        class: 'set-num', title: 'Tap to toggle warm-up',
        onclick: () => { s.warmup = !s.warmup; save(); draw(); },
      }, s.warmup ? 'W' : String(workingIdx)),
      numberInput(s.weight, (v) => { s.weight = v; save(); }, { step: '0.5', 'aria-label': 'Weight' }),
      numberInput(s.reps, (v) => { s.reps = v; save(); }, { 'aria-label': 'Reps' }),
      h('button', {
        class: `check ${s.done ? 'on' : ''}`, 'aria-label': 'Set done',
        onclick: () => {
          s.done = !s.done; save(); draw();
          if (s.done) {
            if (navigator.vibrate) navigator.vibrate(15);
            startRest(restFor(exercises.get(entry.exerciseId), s.warmup));
          }
        },
      }, '✓'));
  }

  function addSet(entry, warm) {
    const prev = [...entry.sets].reverse().find((x) => !!x.warmup === warm) || entry.sets[entry.sets.length - 1];
    const set = { reps: prev?.reps ?? 10, weight: prev?.weight ?? null, warmup: warm, done: false };
    if (warm) entry.sets.unshift(set); else entry.sets.push(set);
    save(); draw();
  }

  async function entryMenu(entry, idx) {
    const choice = await modal((close) => [
      h('h3', {}, exercises.get(entry.exerciseId)?.name || 'Exercise'),
      h('div', { class: 'stack' },
        idx > 0 ? h('button', { class: 'btn ghost', onclick: () => close('up') }, 'Move up') : null,
        idx < session.entries.length - 1 ? h('button', { class: 'btn ghost', onclick: () => close('down') }, 'Move down') : null,
        h('button', { class: 'btn ghost', onclick: () => close('history') }, 'View progress'),
        h('button', { class: 'btn danger', onclick: () => close('remove') }, 'Remove from workout')),
    ]);
    if (choice === 'up' || choice === 'down') {
      const j = choice === 'up' ? idx - 1 : idx + 1;
      [session.entries[idx], session.entries[j]] = [session.entries[j], session.entries[idx]];
    } else if (choice === 'remove') {
      session.entries.splice(idx, 1);
    } else if (choice === 'history') {
      await saveNow(); location.hash = `#/progress/${entry.exerciseId}`; return;
    }
    save(); draw();
  }

  async function addExercise() {
    const ex = await pickExercise(exercises);
    if (!ex) return;
    exercises.set(ex.id, ex);
    histories.set(ex.id, await exerciseHistory(ex.id, { excludeSessionId: session.id }));
    session.entries.push(await buildEntry(ex, session.id));
    save(); draw();
    list.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function finish() {
    const unchecked = session.entries.flatMap((e) => e.sets || []).filter((s) => !s.done && Number(s.reps) > 0);
    if (unchecked.length) {
      const yes = await confirmBox(`${unchecked.length} set${unchecked.length > 1 ? 's are' : ' is'} not checked off. Count ${unchecked.length > 1 ? 'them' : 'it'} as done?`, 'Count them');
      if (yes) unchecked.forEach((s) => { s.done = true; });
    }
    stopRest();
    session.finished = true;
    session.finishedAt = new Date().toISOString();
    await saveNow();
    await db.setMeta('activeSession', null);

    // Summary: PRs and volume.
    const prs = [];
    let volume = 0; let sets = 0;
    for (const e of session.entries) {
      const ws = workingSets(e);
      sets += ws.length;
      volume += ws.reduce((a, s) => a + Number(s.weight) * Number(s.reps), 0);
      if (isWeightPR(e, histories.get(e.exerciseId) || [])) prs.push(exercises.get(e.exerciseId)?.name);
    }
    const lifting = session.entries.some((e) => exercises.get(e.exerciseId)?.kind === 'weight');
    const gained = (lifting ? XP.workout : XP.cardio) + prs.length * XP.pr;
    await modal((close) => [
      h('div', { class: 'celebrate' }, prs.length ? '🏆' : '💪'),
      h('h2', { class: 'center' }, 'Workout logged'),
      h('div', { class: 'xp-gain' }, `+${gained} XP`),
      h('p', { class: 'center muted' }, `${sets} working sets · ${Math.round(volume).toLocaleString()} lb moved`),
      prs.length ? h('div', { class: 'pr-list' }, h('b', {}, 'New top weight:'), prs.map((n) => h('div', {}, `🏆 ${n}`))) : null,
      h('button', { class: 'btn primary wide', onclick: () => close() }, 'Nice'),
    ]);
    location.hash = '#/today';
  }

  async function discard() {
    if (!(await confirmBox('Discard this workout? Nothing from it will be saved.', 'Discard', true))) return;
    stopRest();
    await db.remove('sessions', session.id);
    await db.setMeta('activeSession', null);
    location.hash = '#/workout';
  }

  keepAwake(true);
  const leave = () => { if (!location.hash.startsWith('#/session')) { keepAwake(false); window.removeEventListener('hashchange', leave); } };
  window.addEventListener('hashchange', leave);

  draw();
  mount(root,
    header(session.title || 'Workout', {
      right: h('button', { class: 'btn primary small', onclick: finish }, 'Finish'),
    }),
    h('main', { class: 'page' },
      h('div', { class: 'row between' },
        h('span', { class: 'muted' }, pretty(session.date, { weekday: 'long', month: 'short', day: 'numeric' })),
        h('button', { class: 'link danger-text', onclick: discard }, 'Discard')),
      list,
      h('button', { class: 'btn ghost wide', onclick: addExercise }, '+ Add exercise'),
      h('textarea', { class: 'note', placeholder: 'How did it feel?', value: session.note || '', oninput: (e) => { session.note = e.target.value; save(); } }),
      h('button', { class: 'btn primary wide', onclick: finish }, 'Finish workout')));
}

function cardioText(c, note) {
  if (!c) return note || '—';
  const parts = [];
  if (c.miles) parts.push(`${c.miles} mi`);
  if (c.minutes) parts.push(`${c.minutes} min`);
  if (c.calories) parts.push(`${c.calories} cal`);
  return parts.join(' · ') || note || '—';
}
export { cardioText };

// ---------- Exercise picker / creator ----------

export async function pickExercise(exercises) {
  const all = [...exercises.values()].sort((a, b) => a.name.localeCompare(b.name));
  return modal((close) => {
    const results = h('div', { class: 'pick-list' });
    const input = h('input', { placeholder: 'Search or type a new exercise', oninput: () => draw() });
    function draw() {
      const q = input.value.trim().toLowerCase();
      const hits = all.filter((e) => e.name.toLowerCase().includes(q));
      mount(results,
        hits.map((e) => h('button', { class: 'list-row', onclick: () => close(e) },
          h('span', {}, e.name), h('span', { class: 'muted small' }, e.kind === 'weight' ? `${e.repMin}–${e.repMax}` : e.kind))),
        q && !hits.some((e) => e.name.toLowerCase() === q)
          ? h('button', { class: 'btn primary wide', onclick: async () => close(await createExercise(input.value.trim())) }, `+ Create "${input.value.trim()}"`)
          : null);
    }
    draw();
    return [h('h3', {}, 'Add exercise'), input, results];
  });
}

export async function createExercise(name, existing) {
  const ex = existing ? { ...existing } : { name, kind: 'weight', repMin: 8, repMax: 12, sets: 3, increment: 5 };
  const saved = await modal((close) => {
    const kind = h('select', { onchange: () => toggle() },
      ['weight', 'cardio', 'other'].map((k) => h('option', { value: k, selected: ex.kind === k }, { weight: 'Weights', cardio: 'Cardio', other: 'Other / bodyweight' }[k])));
    const nameIn = h('input', { value: ex.name });
    const repMin = numberInput(ex.repMin, (v) => { ex.repMin = v; });
    const repMax = numberInput(ex.repMax, (v) => { ex.repMax = v; });
    const sets = numberInput(ex.sets, (v) => { ex.sets = v; });
    const inc = numberInput(ex.increment, (v) => { ex.increment = v; }, { step: '0.5' });
    const steps = h('input', { value: (ex.steps || []).join(', '), placeholder: 'e.g. 35, 44, 53 (optional)' });
    const rest = numberInput(ex.rest, (v) => { ex.rest = v || undefined; }, { placeholder: `auto (${restFor({ ...ex, rest: undefined })} s)` });
    const weightFields = h('div', {},
      h('div', { class: 'grid2' },
        h('label', { class: 'field' }, 'Min reps', repMin),
        h('label', { class: 'field' }, 'Max reps', repMax),
        h('label', { class: 'field' }, 'Working sets', sets),
        h('label', { class: 'field' }, 'Weight jump (lb)', inc)),
      h('label', { class: 'field' }, 'Available weights instead of a fixed jump', steps),
      h('label', { class: 'field' }, 'Rest between sets (seconds)', rest));
    function toggle() { weightFields.style.display = kind.value === 'weight' ? '' : 'none'; }
    toggle();
    return [
      h('h3', {}, existing ? 'Edit exercise' : 'New exercise'),
      h('label', { class: 'field' }, 'Name', nameIn),
      h('label', { class: 'field' }, 'Type', kind),
      weightFields,
      h('div', { class: 'row end' },
        h('button', { class: 'btn ghost', onclick: () => close(null) }, 'Cancel'),
        h('button', {
          class: 'btn primary',
          onclick: () => {
            ex.name = nameIn.value.trim() || ex.name;
            ex.kind = kind.value;
            const st = steps.value.split(/[,\s]+/).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
            if (st.length) ex.steps = st; else delete ex.steps;
            if (ex.kind === 'weight' && !(ex.repMin > 0 && ex.repMax >= ex.repMin)) { toast('Check the rep range', 'bad'); return; }
            close(ex);
          },
        }, 'Save')),
    ];
  });
  if (!saved) return null;
  if (!saved.id) saved.id = saved.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36).slice(-4);
  return db.put('exercises', saved);
}

export { fmtW };
