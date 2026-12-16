// Rest timer (a bar above the bottom nav) and keep-the-screen-on during workouts.
// Uses an end timestamp, so it stays correct if the phone sleeps or the page redraws.

import { h } from './ui.js';

const KEY = 'restTimer';
let bar = null;
let tick = null;
let audio = null;

export function restFor(ex, warmup = false) {
  if (warmup) return 45;
  if (ex?.rest) return ex.rest;
  if (ex?.repMin && ex.repMin <= 7) return 150;
  if (ex?.repMin && ex.repMin >= 12) return 60;
  return 90;
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function state() {
  try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; }
}

function save(st) {
  if (st) sessionStorage.setItem(KEY, JSON.stringify(st)); else sessionStorage.removeItem(KEY);
}

/** kind 'hold' = timing a plank or similar instead of resting. */
export function startRest(seconds, label = '', kind = 'rest') {
  // Unlock audio while we're inside the tap that started the timer (browsers require a user gesture).
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch { /* no audio */ }
  save({ endAt: Date.now() + seconds * 1000, total: seconds, label, kind });
  run();
}

export function stopRest() {
  save(null);
  run();
}

function adjust(delta) {
  const st = state();
  if (!st) return;
  st.endAt += delta * 1000;
  st.total = Math.max(1, st.total + delta);
  save(st);
  run();
}

function beep() {
  if (!audio) return;
  try {
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = audio.createOscillator(); const g = audio.createGain();
      o.frequency.value = i === 2 ? 1175 : 880;
      g.gain.setValueAtTime(0.0001, audio.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.35, audio.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t + 0.2);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.22);
    });
  } catch { /* ignore */ }
}

function ensureBar() {
  if (bar) return bar;
  bar = h('div', { class: 'rest-bar', role: 'timer', 'aria-live': 'polite' });
  document.body.append(bar);
  return bar;
}

/** Draws (or hides) the bar. Called on start and on app load, so a running timer survives navigation. */
export function run() {
  clearInterval(tick);
  const st = state();
  const el = ensureBar();
  if (!st) { el.classList.remove('show', 'done'); return; }
  const draw = () => {
    const left = Math.ceil((st.endAt - Date.now()) / 1000);
    if (left <= 0) {
      clearInterval(tick);
      save(null);
      el.classList.add('done');
      el.replaceChildren(h('span', { class: 'rest-time' }, st.kind === 'hold' ? 'Time! Well held 💪' : 'Rest done · next set!'),
        h('button', { class: 'btn small primary', onclick: () => el.classList.remove('show', 'done') }, 'OK'));
      if (navigator.vibrate) navigator.vibrate([250, 120, 250, 120, 500]);
      beep();
      setTimeout(() => el.classList.remove('show', 'done'), 6000);
      return;
    }
    const pct = Math.max(0, Math.min(100, (left / st.total) * 100));
    el.classList.add('show'); el.classList.remove('done');
    el.style.setProperty('--pct', `${pct}%`);
    el.replaceChildren(
      h('span', { class: 'rest-label' }, st.kind === 'hold' ? st.label : 'Rest'),
      h('span', { class: 'rest-time' }, fmt(left)),
      h('div', { class: 'row tight' },
        h('button', { class: 'btn small ghost', onclick: () => adjust(-15) }, '−15'),
        h('button', { class: 'btn small ghost', onclick: () => adjust(15) }, '+15'),
        h('button', { class: 'btn small ghost', onclick: stopRest }, 'Skip')));
  };
  draw();
  tick = setInterval(draw, 500);
}

// ---------- Screen wake lock ----------

let lock = null;
let wanted = false;

async function acquire() {
  try { if (wanted && !lock && navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } catch { lock = null; }
}

export function keepAwake(on) {
  wanted = on;
  if (on) acquire();
  else if (lock) { lock.release().catch(() => {}); lock = null; }
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) acquire(); });
