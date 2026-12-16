// Tiny IndexedDB wrapper. Every record: { id, updatedAt, deleted, ...fields }.
// The id/updatedAt/deleted shape is what Supabase sync will rely on later.

const DB_NAME = 'fitness-tracker';
const DB_VERSION = 4;
export const STORES = ['exercises', 'templates', 'sessions', 'goals', 'goalLogs', 'meta', 'rewards', 'purchases', 'micros', 'weights'];

let dbPromise;
const changeListeners = new Set();

/** Register a callback fired after any local write (used to trigger sync). */
export function onChange(fn) { changeListeners.add(fn); }
function changed(silent) { if (!silent) changeListeners.forEach((fn) => fn()); }

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath: 'id' });
          if (['sessions', 'goalLogs', 'micros'].includes(name)) store.createIndex('date', 'date');
        }
      }
    };
    req.onsuccess = () => {
      // Let a newer version of the app (opened in another tab) upgrade the database.
      req.result.onversionchange = () => { req.result.close(); location.reload(); };
      resolve(req.result);
    };
    req.onblocked = () => alert('Fitness Tracker was updated. Close any other tabs or windows that have it open.');
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const result = fn(t.objectStore(store));
    t.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
    t.onerror = () => reject(t.error);
  }));
}

export function uuid() {
  return crypto.randomUUID ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export async function all(store, { includeDeleted = false } = {}) {
  const rows = await tx(store, 'readonly', (s) => s.getAll());
  return includeDeleted ? rows : rows.filter((r) => !r.deleted);
}

export async function get(store, id) {
  const row = await tx(store, 'readonly', (s) => s.get(id));
  return row && !row.deleted ? row : undefined;
}

/** Like get, but also returns soft-deleted records. */
export async function getRaw(store, id) {
  return tx(store, 'readonly', (s) => s.get(id));
}

export async function put(store, record) {
  const row = { deleted: false, ...record, id: record.id || uuid(), updatedAt: Date.now() };
  await tx(store, 'readwrite', (s) => s.put(row));
  changed();
  return row;
}

export async function putMany(store, records, { silent = false } = {}) {
  const now = Date.now();
  const rows = records.map((r) => ({ deleted: false, ...r, id: r.id || uuid(), updatedAt: r.updatedAt || now }));
  await tx(store, 'readwrite', (s) => { rows.forEach((r) => s.put(r)); });
  changed(silent);
  return rows;
}

// Soft delete so a future sync can propagate deletions.
export async function remove(store, id) {
  const row = await tx(store, 'readonly', (s) => s.get(id));
  if (row) await tx(store, 'readwrite', (s) => s.put({ ...row, deleted: true, updatedAt: Date.now() }));
  changed();
}

export async function byDate(store, from, to) {
  const rows = await tx(store, 'readonly', (s) => s.index('date').getAll(IDBKeyRange.bound(from, to)));
  return rows.filter((r) => !r.deleted);
}

export async function getMeta(key, fallback) {
  const row = await tx('meta', 'readonly', (s) => s.get(key));
  return row ? row.value : fallback;
}

export async function setMeta(key, value, { silent = false } = {}) {
  await tx('meta', 'readwrite', (s) => s.put({ id: key, value, updatedAt: Date.now(), deleted: false }));
  changed(silent);
}

export async function exportAll() {
  const out = { app: 'fitness-tracker', version: DB_VERSION, exportedAt: new Date().toISOString() };
  for (const s of STORES) out[s] = await all(s, { includeDeleted: true });
  return out;
}

// Merge: newer updatedAt wins per record.
export async function importAll(data) {
  for (const s of STORES) {
    if (!Array.isArray(data[s])) continue;
    const existing = new Map((await all(s, { includeDeleted: true })).map((r) => [r.id, r]));
    const incoming = data[s].filter((r) => !existing.has(r.id) || (existing.get(r.id).updatedAt || 0) < (r.updatedAt || 0));
    if (incoming.length) await tx(s, 'readwrite', (st) => { incoming.forEach((r) => st.put(r)); });
  }
  changed();
}

export async function wipe() {
  const db = await open();
  await new Promise((resolve, reject) => {
    const t = db.transaction(STORES, 'readwrite');
    STORES.forEach((s) => t.objectStore(s).clear());
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
  });
}
