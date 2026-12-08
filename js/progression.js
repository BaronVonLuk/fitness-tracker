// Double progression engine. Pure functions — no DOM, no database — so it can be tested.
//
// An entry looks like:
//   { exerciseId, sets: [{ reps, weight, warmup, done }], target: { weight, reps: [..] } }
// `history` is a list of { date, entry } for one exercise, NEWEST FIRST.

export const STALL_LIMIT = 3;

export function workingSets(entry) {
  return (entry?.sets || []).filter((s) => !s.warmup && s.done !== false
    && Number(s.reps) > 0 && s.weight !== null && s.weight !== undefined && s.weight !== '');
}

export function e1rm(weight, reps) {
  return reps <= 1 ? weight : weight * (1 + reps / 30);
}

function granularity(ex) {
  return Math.min(5, ex.increment || 5);
}

export function roundDown(ex, w) {
  if (ex.steps?.length) {
    const below = ex.steps.filter((s) => s <= w);
    return below.length ? below[below.length - 1] : ex.steps[0];
  }
  const g = granularity(ex);
  return Math.max(g, Math.floor(w / g) * g);
}

export function nextWeight(ex, w) {
  if (ex.steps?.length) {
    const up = ex.steps.find((s) => s > w);
    if (up !== undefined) return up;
    const n = ex.steps.length;
    return w + (n > 1 ? ex.steps[n - 1] - ex.steps[n - 2] : 5);
  }
  return w + (ex.increment || 5);
}

const fill = (n, v) => Array.from({ length: n }, () => v);
const sameReps = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

function targetHit(entry) {
  const t = entry.target;
  if (!t || t.weight == null) return null;
  const atW = workingSets(entry).filter((s) => Number(s.weight) >= t.weight);
  return atW.length >= t.reps.length && t.reps.every((r, i) => Number(atW[i].reps) >= r);
}

/**
 * Suggest the next target for an exercise.
 * Returns { weight, reps: [..], status, reason, misses? }
 *   status: new | progress | up | repeat | stalled | rebase
 */
export function suggest(ex, history) {
  const N = ex.sets || 3;
  const { repMin, repMax } = ex;
  const hist = (history || []).filter((h) => workingSets(h.entry).length);

  if (!hist.length) {
    return {
      weight: null, reps: fill(N, repMin), status: 'new',
      reason: `First time: pick a weight you can do for ${repMin}–${repMax} reps.`,
    };
  }

  const last = hist[0].entry;
  const ws = workingSets(last);
  const w = Math.max(...ws.map((s) => Number(s.weight)));
  const atW = ws.filter((s) => Number(s.weight) === w).map((s) => Number(s.reps));
  const t = last.target;
  const hasTarget = t && t.weight === w && Array.isArray(t.reps);

  // Old/irregular sessions (pyramids, fewer sets, below range): restart the cycle from estimated strength,
  // ~10% conservative because a heavy single doesn't mean you can do 3 full sets at that level.
  if (!hasTarget && (atW.length < N || atW.some((r) => r < repMin))) {
    const best = Math.max(...ws.map((s) => e1rm(Number(s.weight), Number(s.reps))));
    const tw = roundDown(ex, (best / (1 + repMin / 30)) * 0.9);
    return {
      weight: tw, reps: fill(N, repMin), status: 'rebase',
      reason: `Starting the cycle from your recent best (${fmtSet(w, Math.max(...atW))}).`,
    };
  }

  const hit = hasTarget ? targetHit(last) : true;

  if (hit) {
    const achieved = atW.slice(0, N);
    while (achieved.length < N) achieved.push(repMin);
    if (achieved.every((r) => r >= repMax)) {
      return {
        weight: nextWeight(ex, w), reps: fill(N, repMin), status: 'up',
        reason: `Topped out at ${repMax} reps. Weight goes up!`,
      };
    }
    return {
      weight: w,
      reps: achieved.map((r) => Math.min(repMax, Math.max(repMin, r + 1))),
      status: 'progress', reason: '+1 rep on each set.',
    };
  }

  // Missed: count how many sessions in a row missed this same target.
  let misses = 0;
  for (const h of hist) {
    const ht = h.entry.target;
    if (ht && ht.weight === t.weight && sameReps(ht.reps, t.reps) && targetHit(h.entry) === false) misses++;
    else break;
  }
  if (misses >= STALL_LIMIT) {
    let dw = roundDown(ex, w * 0.9);
    if (dw >= w) dw = roundDown(ex, w - granularity(ex));
    return {
      weight: dw, reps: fill(N, repMin), status: 'stalled', misses,
      reason: `Missed this ${misses} times in a row. Drop about 10% and build back up.`,
    };
  }
  return {
    weight: w, reps: [...t.reps], status: 'repeat', misses,
    reason: misses === 1 ? 'Same target again. You\'ll get it.' : `Same target (missed ${misses}× in a row).`,
  };
}

export function topWeight(entry) {
  const ws = workingSets(entry);
  return ws.length ? Math.max(...ws.map((s) => Number(s.weight))) : null;
}

export function bestE1rm(entry) {
  const ws = workingSets(entry);
  return ws.length ? Math.max(...ws.map((s) => e1rm(Number(s.weight), Number(s.reps)))) : null;
}

/** Is this entry a new top working weight compared with all older history? */
export function isWeightPR(entry, olderHistory) {
  const w = topWeight(entry);
  if (w == null) return false;
  const prev = olderHistory.map((h) => topWeight(h.entry)).filter((v) => v != null);
  return prev.length > 0 && w > Math.max(...prev);
}

export function fmtSet(weight, reps) {
  return weight == null ? `${reps} reps` : `${reps} × ${fmtW(weight)}`;
}

export function fmtW(w) {
  return `${Math.round(w * 10) / 10} lb`;
}

/** Compact text for a list of sets, e.g. "3×10 @ 45 lb" or "10, 8, 8 @ 135 lb". */
export function fmtSets(sets) {
  const ws = (sets || []).filter((s) => !s.warmup && Number(s.reps) > 0);
  if (!ws.length) return '—';
  const weights = [...new Set(ws.map((s) => s.weight ?? null))];
  if (weights.length === 1) {
    const reps = ws.map((s) => Number(s.reps));
    const repTxt = reps.every((r) => r === reps[0]) ? `${reps.length}×${reps[0]}` : reps.join(', ');
    return weights[0] == null || weights[0] === '' ? `${repTxt} reps` : `${repTxt} @ ${fmtW(Number(weights[0]))}`;
  }
  return ws.map((s) => `${s.reps}×${s.weight ?? '?'}`).join(', ');
}

export function fmtTarget(sug) {
  if (!sug) return '';
  const r = sug.reps;
  const repTxt = r.every((v) => v === r[0]) ? `${r.length}×${r[0]}` : r.join(', ');
  return sug.weight == null ? `${repTxt}` : `${repTxt} @ ${fmtW(sug.weight)}`;
}
