import { ensureSeeded, activeSession } from './store.js';
import { h, mount } from './ui.js';
import { renderToday } from './views/today.js';
import { renderWorkoutPicker, renderSession } from './views/workout.js';
import { renderCalendar, renderDay } from './views/calendar.js';
import { renderProgressList, renderProgressDetail } from './views/progress.js';
import { renderSettings, renderGoals, renderTemplates, renderSync } from './views/settings.js';
import { startAutoSync, onSynced } from './sync.js';
import { renderRewards } from './views/rewards.js';
import { renderMicro } from './views/micro.js';
import { renderBig } from './views/big.js';
import { renderCardio } from './views/cardio.js';
import { renderBadges } from './views/badges.js';
import { run as restoreRestTimer } from './rest.js';

const root = document.getElementById('view');
const nav = document.getElementById('nav');

const TABS = [
  { hash: '#/today', label: 'Today', icon: '☀' },
  { hash: '#/workout', label: 'Workout', icon: '🏋', match: ['#/session', '#/micro', '#/cardio'] },
  { hash: '#/calendar', label: 'Calendar', icon: '▦', match: ['#/day'] },
  { hash: '#/progress', label: 'Progress', icon: '📈', match: ['#/big'] },
  { hash: '#/settings', label: 'Settings', icon: '⚙' },
];

async function route() {
  const hash = location.hash || '#/today';
  const [, a, b] = hash.split('/');
  window.scrollTo(0, 0);
  try {
    switch (a) {
      case 'workout': await renderWorkoutPicker(root); break;
      case 'session': await renderSession(root); break;
      case 'calendar': await renderCalendar(root, b); break;
      case 'day': await renderDay(root, b); break;
      case 'rewards': await renderRewards(root); break;
      case 'micro': await renderMicro(root, b); break;
      case 'big': await renderBig(root, b); break;
      case 'cardio': await renderCardio(root); break;
      case 'badges': await renderBadges(root); break;
      case 'progress': b ? await renderProgressDetail(root, decodeURIComponent(b)) : await renderProgressList(root); break;
      case 'settings':
        if (b === 'goals') await renderGoals(root);
        else if (b === 'templates') await renderTemplates(root);
        else if (b === 'sync') await renderSync(root);
        else await renderSettings(root);
        break;
      default: await renderToday(root);
    }
  } catch (err) {
    console.error(err);
    mount(root, h('main', { class: 'page' }, h('section', { class: 'card' }, h('h3', {}, 'Something broke'), h('pre', { class: 'small' }, String(err.stack || err)))));
  }
  await drawNav(hash);
}

async function drawNav(hash) {
  const live = await activeSession();
  mount(nav, TABS.map((t) => {
    const on = hash.startsWith(t.hash) || (t.match || []).some((m) => hash.startsWith(m));
    return h('a', { class: `tab ${on ? 'on' : ''}`, href: t.hash === '#/workout' && live ? '#/session' : t.hash },
      h('span', { class: 'tab-icon' }, t.icon),
      h('span', {}, t.label),
      t.hash === '#/workout' && live ? h('span', { class: 'tab-live' }) : null);
  }));
}

async function boot() {
  await ensureSeeded();
  if (navigator.storage?.persist) navigator.storage.persist();
  window.addEventListener('hashchange', route);
  await route();
  // Redraw when another device's changes arrive — but never mid-workout or while a form is open.
  onSynced(({ pulled }) => {
    const busy = location.hash.startsWith('#/session') || document.querySelector('.modal-back')
      || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (pulled && !busy) route();
  });
  startAutoSync();
  restoreRestTimer();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW failed', e));
  }
}

boot();
