// Phone ↔ PC sync through Supabase, using plain fetch (no SDK).
//
// Model: every local record has updatedAt (ms). Push sends records changed since the last push to the
// sync_push() database function, which keeps whichever edit is newest. Pull fetches rows the server
// received since our last pull and applies the ones newer than what we have. See docs/supabase.sql.

import * as db from './db.js';

const CFG_KEY = 'sync.config';   // { url, key }       — the project URL and its public (anon) key
const AUTH_KEY = 'sync.auth';    // { access_token, refresh_token, expires_at, email }
const LOCAL_META = new Set(['seeded', 'activeSession', 'lastPushAt', 'syncCursor', 'lastSyncAt', 'lastBackup', 'lastSyncError', 'seenLevel', 'seedVersion']);
const SYNC_STORES = ['exercises', 'templates', 'sessions', 'goals', 'goalLogs', 'meta', 'rewards', 'purchases', 'micros', 'weights'];
const PULL_OVERLAP_MS = 5000;

let running = null;
let timer = null;
const listeners = new Set();

export const onSynced = (fn) => listeners.add(fn);

export function getConfig() {
  try { return JSON.parse(localStorage.getItem(CFG_KEY)) || null; } catch { return null; }
}

/** Accepts the forms people actually paste: the dashboard address, a URL with /rest/v1, a bare project ref. */
export function normalizeUrl(input) {
  let u = input.trim();
  const dash = u.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (dash) return `https://${dash[1].toLowerCase()}.supabase.co`;
  if (/^[a-z0-9]{15,30}$/i.test(u)) return `https://${u.toLowerCase()}.supabase.co`;
  if (/^[a-z0-9-]+\.supabase\.co/i.test(u)) u = `https://${u}`;
  return u.replace(/\/(rest|auth)\/v1.*$/i, '').replace(/[/#?]+$/, '');
}

/** Checks the URL + key before saving. Returns null if fine, otherwise a plain-English problem. */
export async function testConnection(url, key) {
  let res;
  try {
    res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
  } catch {
    return 'Can\'t reach that address. The Project URL should look like https://abcd1234.supabase.co '
      + '(Project Settings → Data API). If it does, the project may still be starting or paused: check the Supabase dashboard.';
  }
  if (res.status === 401 || res.status === 403) {
    return 'Supabase rejected the key. Copy the "anon public" or "Publishable" key, not the secret/service_role one.';
  }
  if (!res.ok) return `Supabase answered with an error (${res.status}). Double-check the Project URL.`;
  return null;
}

export function setConfig(url, key) {
  localStorage.setItem(CFG_KEY, JSON.stringify({ url: normalizeUrl(url), key: key.trim().replace(/\s+/g, '') }));
  return resetMarkers();
}

export function clearConfig() {
  localStorage.removeItem(CFG_KEY);
  localStorage.removeItem(AUTH_KEY);
  return resetMarkers();
}

// New project or account: send everything again and pull everything again.
async function resetMarkers() {
  await db.setMeta('lastPushAt', 0, { silent: true });
  await db.setMeta('syncCursor', null, { silent: true });
  await db.setMeta('lastSyncAt', null, { silent: true });
  await db.setMeta('lastSyncError', null, { silent: true });
}

function getAuth() {
  try { return JSON.parse(localStorage.getItem(AUTH_KEY)) || null; } catch { return null; }
}

function saveAuth(res, email) {
  const auth = {
    access_token: res.access_token, refresh_token: res.refresh_token,
    expires_at: Date.now() + (res.expires_in || 3600) * 1000, email: res.user?.email || email,
  };
  localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
  return auth;
}

export function status() {
  const cfg = getConfig(); const auth = getAuth();
  return { configured: !!cfg, signedIn: !!auth, email: auth?.email || null };
}

async function gotrue(path, body) {
  const cfg = getConfig();
  if (!cfg) throw new Error('Sync is not set up');
  let res;
  try {
    res = await fetch(`${cfg.url}/auth/v1/${path}`, {
      method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error(`Can't reach ${cfg.url}. Tap "Use a different Supabase project" and re-enter the Project URL (it looks like https://abcd1234.supabase.co).`);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error_description || json.msg || json.message || `Sign-in failed (${res.status})`);
  return json;
}

export async function signIn(email, password) {
  const res = await gotrue('token?grant_type=password', { email, password });
  saveAuth(res, email);
  return res;
}

/** Returns { needsConfirm } — Supabase emails a confirmation link unless that's turned off. */
export async function signUp(email, password) {
  const res = await gotrue('signup', { email, password });
  if (res.access_token) { saveAuth(res, email); return { needsConfirm: false }; }
  return { needsConfirm: true };
}

export function signOut() {
  localStorage.removeItem(AUTH_KEY);
  return resetMarkers();
}

async function token() {
  let auth = getAuth();
  if (!auth) throw new Error('Not signed in');
  if (auth.expires_at - Date.now() < 60_000) {
    try {
      auth = saveAuth(await gotrue('token?grant_type=refresh_token', { refresh_token: auth.refresh_token }), auth.email);
    } catch (e) {
      if (/invalid|expired|not found/i.test(e.message)) signOut();
      throw e;
    }
  }
  return auth.access_token;
}

async function rest(path, opts = {}) {
  const cfg = getConfig();
  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...opts,
    headers: {
      apikey: cfg.key, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.message || `Sync error (${res.status})`);
  }
  return res.status === 204 ? null : res.json();
}

async function collectChanges(since) {
  const rows = [];
  for (const store of SYNC_STORES) {
    for (const r of await db.all(store, { includeDeleted: true })) {
      if ((r.updatedAt || 0) <= since) continue;
      if (store === 'meta' && LOCAL_META.has(r.id)) continue;
      rows.push({ store, id: r.id, data: r, updated_at: r.updatedAt || 1, deleted: !!r.deleted });
    }
  }
  return rows;
}

async function applyRemote(rows) {
  let applied = 0;
  const byStore = new Map();
  for (const row of rows) {
    if (!SYNC_STORES.includes(row.store)) continue;
    if (row.store === 'meta' && LOCAL_META.has(row.id)) continue;
    if (!byStore.has(row.store)) {
      byStore.set(row.store, new Map((await db.all(row.store, { includeDeleted: true })).map((r) => [r.id, r])));
    }
    const local = byStore.get(row.store).get(row.id);
    if (local && (local.updatedAt || 0) >= row.updated_at) continue;
    const rec = { ...row.data, id: row.id, updatedAt: row.updated_at, deleted: row.deleted };
    await db.putMany(row.store, [rec], { silent: true });
    byStore.get(row.store).set(row.id, rec);
    applied++;
  }
  return applied;
}

/** Push local changes, then pull remote ones. Returns { pushed, pulled } or { skipped }. */
export function syncNow() {
  if (running) return running;
  running = (async () => {
    const st = status();
    if (!st.configured || !st.signedIn) return { skipped: true };
    if (!navigator.onLine) return { skipped: true, offline: true };
    try {
      // Push
      const pushStart = Date.now();
      const since = await db.getMeta('lastPushAt', 0);
      const changes = await collectChanges(since);
      let pushed = 0;
      for (let i = 0; i < changes.length; i += 400) {
        pushed += await rest('rpc/sync_push', { method: 'POST', body: JSON.stringify({ rows: changes.slice(i, i + 400) }) }) || 0;
      }
      await db.setMeta('lastPushAt', pushStart, { silent: true });

      // Pull
      let cursor = await db.getMeta('syncCursor', null);
      let pulled = 0;
      // Only the first page looks back a few seconds. Later pages continue exactly where the last one ended,
      // otherwise 1000+ rows pushed within the overlap would return the same page forever.
      let after = cursor ? new Date(new Date(cursor).getTime() - PULL_OVERLAP_MS).toISOString() : '1970-01-01T00:00:00Z';
      for (;;) {
        const page = await rest(`records?select=store,id,data,updated_at,deleted,synced_at&synced_at=gte.${encodeURIComponent(after)}&order=synced_at.asc&limit=1000`);
        if (!page.length) break;
        pulled += await applyRemote(page);
        const last = page[page.length - 1].synced_at;
        cursor = last;
        if (page.length < 1000 || last === after) break;
        after = last;
      }
      if (cursor) await db.setMeta('syncCursor', cursor, { silent: true });
      await db.setMeta('lastSyncAt', Date.now(), { silent: true });
      await db.setMeta('lastSyncError', null, { silent: true });
      const result = { pushed, pulled };
      listeners.forEach((fn) => fn(result));
      return result;
    } catch (e) {
      await db.setMeta('lastSyncError', e.message, { silent: true });
      throw e;
    }
  })().finally(() => { running = null; });
  return running;
}

/** Sync soon after local edits, when the app comes back to the foreground, when back online, and every minute. */
export function startAutoSync() {
  const soon = (ms = 2500) => {
    clearTimeout(timer);
    timer = setTimeout(() => syncNow().catch((e) => console.warn('sync:', e.message)), ms);
  };
  db.onChange(() => soon());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(300); });
  window.addEventListener('online', () => soon(300));
  setInterval(() => { if (!document.hidden) soon(0); }, 60_000);
  soon(500);
}
