import * as db from '../db.js';
import { h, mount, header, modal, toast, confirmBox, numberInput } from '../ui.js';
import { exerciseMap } from '../store.js';
import { SPLIT_ORDER } from '../seed.js';
import { describeGoal } from '../goals.js';
import { todayKey, pretty } from '../dates.js';
import { GAME_START } from '../xp.js';
import { pickExercise } from './workout.js';
import { importSheetHistory } from '../importer.js';
import * as sync from '../sync.js';

export async function renderSettings(root) {
  const lastBackup = await db.getMeta('lastBackup', null);
  const imported = await db.getMeta('sheetImported', null);
  const st = sync.status();
  const lastSync = await db.getMeta('lastSyncAt', null);
  const syncErr = await db.getMeta('lastSyncError', null);
  const gameStart = await db.getMeta('gameStart', GAME_START);
  // The sheet import file only exists on the PC copy (it's personal data, never deployed).
  const hasSheetFile = await fetch('data/history.json', { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok).catch(() => false);
  mount(root,
    header('Settings'),
    h('main', { class: 'page' },
      h('section', { class: 'card' },
        h('a', { class: 'list-row', href: '#/rewards' }, h('span', {}, '🏆 Rewards & XP'), h('span', { class: 'muted' }, '›')),
        h('a', { class: 'list-row', href: '#/badges' }, h('span', {}, '🏅 Badge cabinet'), h('span', { class: 'muted' }, '›')),
        h('a', { class: 'list-row', href: '#/settings/goals' }, h('span', {}, '🎯 Goals'), h('span', { class: 'muted' }, '›')),
        h('a', { class: 'list-row', href: '#/settings/templates' }, h('span', {}, '📋 Workout templates'), h('span', { class: 'muted' }, '›')),
        h('a', { class: 'list-row', href: '#/progress' }, h('span', {}, '🏋️ Exercises & rep ranges'), h('span', { class: 'muted' }, '›'))),
      h('a', { class: 'card list-row sync-card', href: '#/settings/sync' },
        h('span', {}, '🔄 Phone ↔ PC sync',
          h('div', { class: `small ${syncErr ? 'danger-text' : 'muted'}` },
            !st.configured ? 'Not set up' : !st.signedIn ? 'Not signed in'
              : syncErr ? `Problem: ${syncErr}` : `On · ${st.email}${lastSync ? ` · synced ${ago(lastSync)}` : ''}`)),
        h('span', { class: 'muted' }, '›')),
      h('section', { class: 'card' },
        h('h3', {}, 'XP & badges start date'),
        h('p', { class: 'muted small' }, `XP, level, points and badges count from ${pretty(gameStart, { month: 'short', day: 'numeric', year: 'numeric' })}. `,
          'Older history still feeds the calendar, charts and weight suggestions.'),
        gameStart < todayKey() ? h('button', { class: 'btn ghost', onclick: async () => {
          if (!(await confirmBox('Start XP, points and badges over from today? Your workouts and goal history stay; only the scoring resets.', 'Start fresh', true))) return;
          await db.setMeta('gameStart', todayKey());
          toast('Fresh start: counting from today');
          renderSettings(root);
        } }, 'Start fresh from today') : null),
      h('section', { class: 'card' },
        h('h3', {}, 'Your data'),
        h('a', { class: 'list-row', href: '#/big' }, h('span', {}, '⚖️ Import weight from Renpho'), h('span', { class: 'muted' }, '›')),
        h('p', { class: 'muted small' }, st.configured && st.signedIn && !syncErr
          ? 'Sync is on: your data is on this device and in your Supabase project. A backup file is an optional extra copy. '
          : 'Sync isn\'t working on this device, so your data is only stored here. Turn it on above, or export a backup now and then. ',
          lastBackup ? `Last backup: ${new Date(lastBackup).toLocaleDateString()}.` : 'No backup yet.'),
        h('div', { class: 'stack' },
          h('button', { class: 'btn primary', onclick: exportBackup }, 'Export backup'),
          h('label', { class: 'btn ghost file-btn' }, 'Import backup',
            h('input', { type: 'file', accept: 'application/json,.json', onchange: (e) => importBackup(e.target.files[0], root) })))),
      !hasSheetFile && !imported ? null : h('section', { class: 'card' },
        h('h3', {}, 'Google Sheet history'),
        h('p', { class: 'muted small' }, imported
          ? `Imported ${imported.sessions} workouts from the old sheet on ${new Date(imported.at).toLocaleDateString()}.`
          : 'Bring in your workouts from the old Google Sheet (Oct 2025 onward).'),
        h('button', {
          class: 'btn ghost',
          onclick: async (e) => {
            e.target.disabled = true; e.target.textContent = 'Importing…';
            try {
              const r = await importSheetHistory();
              toast(`Imported ${r.sessions} workouts, ${r.goalLogs} goal entries`, 'good');
            } catch (err) { toast(`Import failed: ${err.message}`, 'bad'); }
            renderSettings(root);
          },
        }, imported ? 'Re-import (replaces imported workouts)' : 'Import sheet history'),
        !hasSheetFile ? h('p', { class: 'muted small' }, 'Re-importing only works from the PC copy.') : null),
      h('section', { class: 'card' },
        h('h3', {}, 'Install'),
        h('p', { class: 'muted small' }, 'Android: open in Chrome → ⋮ menu → "Add to Home screen" / "Install app". PC: click the install icon in the address bar.')),
      h('button', {
        class: 'btn danger wide',
        onclick: async () => {
          if (!(await confirmBox('Erase ALL data on this device? Export a backup first. This cannot be undone.', 'Erase everything', true))) return;
          await db.wipe(); location.hash = '#/today'; location.reload();
        },
      }, 'Erase all data'),
      h('p', { class: 'muted small center' }, 'Fitness Tracker · Phase 2')));
}

async function exportBackup() {
  const data = await db.exportAll();
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `fitness-backup-${todayKey()}.json` });
  document.body.append(a); a.click(); a.remove();
  await db.setMeta('lastBackup', Date.now());
  toast('Backup downloaded', 'good');
}

async function importBackup(file, root) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'fitness-tracker') throw new Error('Not a Fitness Tracker backup');
    await db.importAll(data);
    toast('Backup merged', 'good');
    renderSettings(root);
  } catch (err) { toast(`Import failed: ${err.message}`, 'bad'); }
}

// ---------- Goals ----------

export async function renderGoals(root) {
  const goals = (await db.all('goals')).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const active = goals.filter((g) => !g.archived);
  const archived = goals.filter((g) => g.archived);

  const move = async (g, dir) => {
    const i = active.indexOf(g); const j = i + dir;
    if (j < 0 || j >= active.length) return;
    [active[i], active[j]] = [active[j], active[i]];
    await db.putMany('goals', active.map((x, k) => ({ ...x, order: k, updatedAt: Date.now() })));
    renderGoals(root);
  };

  mount(root,
    header('Goals', { back: true }),
    h('main', { class: 'page' },
      h('section', { class: 'card' },
        active.length ? active.map((g, i) => h('div', { class: 'list-row static' },
          h('button', { class: 'link grow left', onclick: async () => { if (await editGoal(g)) renderGoals(root); } },
            `${g.icon || '•'} ${g.name}`, h('div', { class: 'muted small' }, describeGoal(g))),
          h('span', { class: 'row tight' },
            h('button', { class: 'icon-btn small', disabled: i === 0, 'aria-label': 'Move up', onclick: () => move(g, -1) }, '↑'),
            h('button', { class: 'icon-btn small', disabled: i === active.length - 1, 'aria-label': 'Move down', onclick: () => move(g, 1) }, '↓'))))
          : h('p', { class: 'muted' }, 'No goals yet.')),
      h('button', { class: 'btn primary wide', onclick: async () => { if (await editGoal(null, active.length)) renderGoals(root); } }, '+ New goal'),
      archived.length ? h('section', { class: 'card' }, h('h3', {}, 'Archived'),
        archived.map((g) => h('div', { class: 'list-row static' },
          h('span', { class: 'muted' }, `${g.icon || '•'} ${g.name}`),
          h('button', { class: 'btn ghost small', onclick: async () => { await db.put('goals', { ...g, archived: false }); renderGoals(root); } }, 'Restore')))) : null,
      h('p', { class: 'muted small' }, 'Streaks count weeks in a row where you hit the weekly target. The current week never breaks a streak.')));
}

async function editGoal(goal, order = 0) {
  const g = goal ? { ...goal } : { name: '', icon: '⭐', type: 'check', target: null, perWeek: 7, auto: null, order, startDate: todayKey() };
  return modal((close) => {
    const name = h('input', { value: g.name, placeholder: 'e.g. Hit protein goal' });
    const icon = h('input', { value: g.icon || '', maxlength: 4, class: 'icon-input' });
    const type = h('select', { onchange: () => sync() },
      h('option', { value: 'check', selected: g.type === 'check' }, 'Check it off'),
      h('option', { value: 'count', selected: g.type === 'count' }, 'Reach a number (at least)'),
      h('option', { value: 'limit', selected: g.type === 'limit' }, 'Stay under a number (at most)'));
    const target = numberInput(g.target, (v) => { g.target = v; });
    const targetField = h('label', { class: 'field' }, 'Daily number', target);
    const per = h('select', {}, [1, 2, 3, 4, 5, 6, 7].map((n) => h('option', { value: n, selected: Number(g.perWeek) === n }, n === 7 ? 'Every day (7/7)' : `${n} days a week`)));
    const auto = h('select', {},
      h('option', { value: '', selected: !g.auto }, 'No, I tick it myself'),
      h('option', { value: 'workout', selected: g.auto === 'workout' }, 'When I log a lifting workout'),
      h('option', { value: 'bodyweight', selected: g.auto === 'bodyweight' }, 'When I log a bodyweight workout'),
      h('option', { value: 'cardio', selected: g.auto === 'cardio' }, 'When I log cardio'));
    const autoField = h('label', { class: 'field' }, 'Done automatically?', auto);
    function sync() {
      targetField.style.display = type.value === 'check' ? 'none' : '';
      autoField.style.display = type.value === 'check' ? '' : 'none';
    }
    sync();
    return [
      h('h3', {}, goal ? 'Edit goal' : 'New goal'),
      h('div', { class: 'row' }, h('label', { class: 'field' }, 'Icon', icon), h('label', { class: 'field grow' }, 'Name', name)),
      h('label', { class: 'field' }, 'Type', type),
      targetField,
      h('label', { class: 'field' }, 'Weekly target', per),
      autoField,
      h('div', { class: 'row between' },
        goal ? h('button', { class: 'btn ghost', onclick: async () => { await db.put('goals', { ...g, archived: true }); close(true); } }, 'Archive') : h('span'),
        h('span', { class: 'row tight' },
          h('button', { class: 'btn ghost', onclick: () => close(false) }, 'Cancel'),
          h('button', {
            class: 'btn primary',
            onclick: async () => {
              g.name = name.value.trim();
              if (!g.name) { toast('Give it a name', 'bad'); return; }
              g.icon = icon.value.trim();
              g.type = type.value;
              g.perWeek = Number(per.value);
              g.auto = g.type === 'check' ? auto.value || null : null;
              if (g.type === 'count' && !(g.target > 0)) { toast('Set the daily number', 'bad'); return; }
              if (g.type === 'check') g.target = null;
              await db.put('goals', g);
              close(true);
            },
          }, 'Save'))),
    ];
  });
}

// ---------- Templates ----------

export async function renderTemplates(root) {
  const templates = (await db.all('templates')).sort((a, b) => a.order - b.order);
  const exercises = await exerciseMap();
  mount(root,
    header('Templates', { back: true }),
    h('main', { class: 'page' },
      h('section', { class: 'card' },
        templates.map((t) => h('button', { class: 'list-row', onclick: async () => { if (await editTemplate(t, exercises)) renderTemplates(root); } },
          h('span', {}, t.name, h('div', { class: 'muted small' }, t.exerciseIds.map((id) => exercises.get(id)?.name || id).join(' · '))),
          h('span', { class: 'muted' }, '›')))),
      h('button', {
        class: 'btn primary wide',
        onclick: async () => {
          const t = { name: 'New template', split: SPLIT_ORDER[0], exerciseIds: [], order: templates.length };
          if (await editTemplate(t, exercises)) renderTemplates(root);
        },
      }, '+ New template')));
}

async function editTemplate(tpl, exercises) {
  const t = { ...tpl, exerciseIds: [...tpl.exerciseIds] };
  return modal((close) => {
    const list = h('div', {});
    const draw = () => mount(list, t.exerciseIds.map((id, i) => h('div', { class: 'list-row static' },
      h('span', {}, exercises.get(id)?.name || id),
      h('span', { class: 'row tight' },
        h('button', { class: 'icon-btn small', disabled: i === 0, onclick: () => { [t.exerciseIds[i - 1], t.exerciseIds[i]] = [t.exerciseIds[i], t.exerciseIds[i - 1]]; draw(); } }, '↑'),
        h('button', { class: 'icon-btn small', onclick: () => { t.exerciseIds.splice(i, 1); draw(); } }, '✕')))));
    draw();
    const name = h('input', { value: t.name });
    const split = h('select', {}, [...SPLIT_ORDER, 'Other'].map((s) => h('option', { value: s, selected: t.split === s }, s)));
    return [
      h('h3', {}, tpl.id ? 'Edit template' : 'New template'),
      h('label', { class: 'field' }, 'Name', name),
      h('label', { class: 'field' }, 'Split (for the rotation)', split),
      list,
      h('button', { class: 'btn ghost wide', onclick: async () => { const ex = await pickExercise(exercises); if (ex) { exercises.set(ex.id, ex); t.exerciseIds.push(ex.id); draw(); } } }, '+ Add exercise'),
      h('div', { class: 'row between' },
        tpl.id ? h('button', { class: 'btn ghost danger-text', onclick: async () => { if (await confirmBox(`Delete template "${t.name}"?`, 'Delete', true)) { await db.remove('templates', t.id); close(true); } } }, 'Delete') : h('span'),
        h('span', { class: 'row tight' },
          h('button', { class: 'btn ghost', onclick: () => close(false) }, 'Cancel'),
          h('button', {
            class: 'btn primary',
            onclick: async () => {
              t.name = name.value.trim() || 'Template';
              t.split = split.value === 'Other' ? null : split.value;
              if (!t.id) t.id = 'tpl-' + db.uuid().slice(0, 8);
              await db.put('templates', t);
              close(true);
            },
          }, 'Save'))),
    ];
  });
}

function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const hr = Math.round(m / 60);
  return hr < 24 ? `${hr} h ago` : new Date(ms).toLocaleDateString();
}

// ---------- Sync ----------

export async function renderSync(root) {
  const st = sync.status();
  const cfg = sync.getConfig();
  const lastSync = await db.getMeta('lastSyncAt', null);
  const syncErr = await db.getMeta('lastSyncError', null);
  const busy = (btn, label) => { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = label; };
  const done = (btn) => { btn.disabled = false; btn.textContent = btn.dataset.label; };

  let body;
  if (!st.configured) {
    const url = h('input', { placeholder: 'https://abcd1234.supabase.co', autocomplete: 'off', value: cfg?.url || '' });
    const key = h('textarea', { placeholder: 'sb_publishable_…  or  eyJhbGciOi… (anon key)', rows: 3, autocomplete: 'off' });
    const problem = h('p', { class: 'small danger-text', style: { display: 'none' } });
    body = [
      h('section', { class: 'card' },
        h('h3', {}, 'Step 1 · Connect your Supabase project'),
        h('p', { class: 'muted small' }, 'In Supabase: Project URL is under Project Settings → Data API. The key is under Project Settings → API Keys ("Publishable", or "anon public" on the Legacy tab). That key is meant to be public; your data is protected by your sign-in.'),
        h('label', { class: 'field' }, 'Project URL', url),
        h('label', { class: 'field' }, 'Public anon key', key),
        problem,
        h('button', {
          class: 'btn primary wide',
          onclick: async (e) => {
            const btn = e.currentTarget;
            const u = sync.normalizeUrl(url.value);
            const k = key.value.trim().replace(/\s+/g, '');
            if (!/^(https:\/\/.+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)/.test(u) || k.length < 20) { toast('Paste both the URL and the key', 'bad'); return; }
            if (u !== url.value.trim()) url.value = u;
            busy(btn, 'Checking…');
            const issue = await sync.testConnection(u, k);
            if (issue) { problem.textContent = issue; problem.style.display = ''; done(btn); return; }
            await sync.setConfig(u, k);
            toast('Connected to Supabase', 'good');
            renderSync(root);
          },
        }, 'Check & save')),
    ];
  } else if (!st.signedIn) {
    const email = h('input', { type: 'email', placeholder: 'you@example.com', autocomplete: 'username' });
    const pw = h('input', { type: 'password', placeholder: 'Password (6+ characters)', autocomplete: 'current-password' });
    const signIn = h('button', {
      class: 'btn primary',
      onclick: async () => {
        busy(signIn, 'Signing in…');
        try { await sync.signIn(email.value.trim(), pw.value); toast('Signed in, syncing…', 'good'); await firstSync(); renderSync(root); } catch (e) { toast(e.message, 'bad'); done(signIn); }
      },
    }, 'Sign in');
    const signUp = h('button', {
      class: 'btn ghost',
      onclick: async () => {
        busy(signUp, 'Creating…');
        try {
          const r = await sync.signUp(email.value.trim(), pw.value);
          if (r.needsConfirm) toast('Check your email for a confirmation link, then sign in here', 'good');
          else { toast('Account created, syncing…', 'good'); await firstSync(); }
          renderSync(root);
        } catch (e) { toast(e.message, 'bad'); done(signUp); }
      },
    }, 'Create account');
    body = [
      h('section', { class: 'card' },
        h('h3', {}, 'Step 2 · Sign in'),
        h('p', { class: 'muted small' }, 'First device: Create account. Every other device: Sign in with the same email and password.'),
        h('label', { class: 'field' }, 'Email', email),
        h('label', { class: 'field' }, 'Password', pw),
        h('div', { class: 'grid2' }, signUp, signIn)),
      h('button', { class: 'btn ghost wide', onclick: async () => { await sync.clearConfig(); renderSync(root); } }, 'Use a different Supabase project'),
    ];
  } else {
    const now = h('button', {
      class: 'btn primary wide',
      onclick: async () => {
        busy(now, 'Syncing…');
        try { const r = await sync.syncNow(); toast(`Synced · sent ${r.pushed ?? 0}, got ${r.pulled ?? 0}`, 'good'); } catch (e) { toast(e.message, 'bad'); }
        renderSync(root);
      },
    }, 'Sync now');
    body = [
      h('section', { class: 'card' },
        h('h3', {}, 'Sync is on'),
        h('p', {}, `Signed in as ${st.email}`),
        h('p', { class: 'muted small' }, lastSync ? `Last synced ${ago(lastSync)}.` : 'Not synced yet.',
          ' Syncs automatically a few seconds after changes, when you open the app, and every minute while it\'s open. Works offline and catches up later.'),
        syncErr ? h('p', { class: 'small danger-text' }, `Last problem: ${syncErr}`) : null,
        now),
      h('button', {
        class: 'btn ghost wide',
        onclick: async () => {
          if (!(await confirmBox('Sign out on this device? Your data stays here and in the cloud.', 'Sign out'))) return;
          await sync.signOut(); renderSync(root);
        },
      }, 'Sign out on this device'),
    ];
  }

  mount(root, header('Sync', { back: true }), h('main', { class: 'page' }, body));
}

async function firstSync() {
  try { await sync.syncNow(); } catch (e) { toast(e.message, 'bad'); }
}
