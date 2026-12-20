const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../www/core.js');
const { createStorage, LS_KEY, STATE_DOC_PATH, PHOTOS_DOC_PATH, LEGACY_DOC_PATH } = require('../www/js/storage.js');

function makeMemoryLS(initial = {}, throwOnSet = false) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: k => map.has(k) ? map.get(k) : null,
    setItem: (k, v) => {
      if (throwOnSet) throw new Error('QuotaExceededError');
      map.set(k, String(v));
    },
    removeItem: k => map.delete(k),
    _map: map
  };
}

function makeFakeNativeFs(initialFiles = {}, opts = {}) {
  const files = new Map(Object.entries(initialFiles)); // key: `${dir}:${path}`
  const writes = [];
  const deletes = [];
  const fs = {
    files, writes, deletes,
    async checkPermissions() { return { publicStorage: 'granted' }; },
    async writeFile({ path, data, directory }) {
      if (opts.onWrite) await opts.onWrite({ path, data, directory });
      files.set(`${directory}:${path}`, data);
      writes.push({ path, directory, size: data.length });
    },
    async readFile({ path, directory }) {
      const key = `${directory}:${path}`;
      if (!files.has(key)) throw new Error('File does not exist');
      return { data: files.get(key) };
    },
    async deleteFile({ path, directory }) {
      const key = `${directory}:${path}`;
      files.delete(key);
      deletes.push({ path, directory });
    }
  };
  return fs;
}

function makeBaseState() {
  return {
    version: 1, onboarded: false, lang: 'ru', theme: 'light', activeTab: 'today',
    calMonth: '2026-12', chartScale: '30', lastManualBackupAt: 1000,
    profile: { sex: 'M', age: 28, height: 178, startWeight: 85, currentWeight: 85, targetWeight: 75, startDate: '2026-12-01', pal: 1.55, deficitPct: 20, proteinPerKg: 1.8, useTargetForProtein: false },
    weights: {}, days: {}, customFoods: [], favorites: [], recent: [],
    prompts: { startDismissed: false, midDismissed: false, finalDismissed: false }
  };
}

const silentLogger = { warn() {} };

test('storage: split native auto-backup writes state-backup.json WITHOUT re-serializing photos', async () => {
  const fs = makeFakeNativeFs();
  const ls = makeMemoryLS();
  const st = createStorage({
    core: Core,
    localStorage: ls,
    indexedDB: null,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: silentLogger
  });

  const s = makeBaseState();
  s.onboarded = true;
  st.saveState(s, true);
  await new Promise(r => setTimeout(r, 20));

  assert.equal(fs.writes.length, 1);
  assert.equal(fs.writes[0].path, STATE_DOC_PATH);
  assert.equal(fs.writes[0].directory, 'DATA');
  assert.ok(!fs.files.has(`DOCUMENTS:${STATE_DOC_PATH}`), 'must never write to public DOCUMENTS');
  const parsed = JSON.parse(fs.files.get(`DATA:${STATE_DOC_PATH}`));
  assert.equal(parsed.photos, undefined, 'state-backup must not contain base64 photos');

  const validJpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const photosMap = { start: { id: 'start', dataUrl: validJpg, weight: 85, date: '2026-12-01', savedAt: 1 } };
  await st.savePhoto(photosMap.start, photosMap, true);
  await new Promise(r => setTimeout(r, 20));
  assert.ok(fs.files.has(`DATA:${PHOTOS_DOC_PATH}`));
  assert.equal(fs.writes.filter(w => w.directory === 'DOCUMENTS').length, 0);
});

test('storage: tryReadNativeRecovery prefers split DATA and falls back read-only to legacy autosave.json', async () => {
  const base = makeBaseState();
  base.onboarded = true;
  const legacyPayload = JSON.stringify({
    app: 'CheckSave',
    state: { ...base, _updatedAt: 500, lang: 'en' },
    photos: { start: { id: 'start', dataUrl: 'data:image/jpeg;base64,/9j/4AAQ==', weight: 80, date: '2026-12-01', savedAt: 1 } }
  });

  const fsLegacy = makeFakeNativeFs({ [`DOCUMENTS:${LEGACY_DOC_PATH}`]: legacyPayload });
  const stLegacy = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: null,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fsLegacy } }),
    logger: silentLogger
  });
  const rec1 = await stLegacy.tryReadNativeRecovery();
  assert.equal(rec1.source, 'legacy-documents');
  assert.equal(rec1.state.lang, 'en');
  assert.ok(rec1.photos.start);

  const fsSplit = makeFakeNativeFs({
    [`DOCUMENTS:${LEGACY_DOC_PATH}`]: legacyPayload,
    [`DATA:${STATE_DOC_PATH}`]: JSON.stringify({ app: 'CheckSave', kind: 'state', state: { ...base, _updatedAt: 999, lang: 'ru' } }),
    [`DATA:${PHOTOS_DOC_PATH}`]: JSON.stringify({ app: 'CheckSave', kind: 'photos', photos: {} })
  });
  const stSplit = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: null,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fsSplit } }),
    logger: silentLogger
  });
  const rec2 = await stSplit.tryReadNativeRecovery();
  assert.equal(rec2.source, 'split-data');
  assert.equal(rec2.state.lang, 'ru');
});

test('storage: resetAll waits for in-flight native write and prevents resurrection race', async () => {
  let releaseWrite;
  const writeStarted = new Promise(resolve => {
    global.__testResolveStarted = resolve;
  });
  const fs = makeFakeNativeFs({}, {
    async onWrite() {
      global.__testResolveStarted();
      await new Promise(r => { releaseWrite = r; });
    }
  });
  const ls = makeMemoryLS({ [LS_KEY]: '{"onboarded":true}' });
  const st = createStorage({
    core: Core, localStorage: ls, indexedDB: null,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: silentLogger
  });

  const s = makeBaseState(); s.onboarded = true;
  st.saveState(s, true);
  await writeStarted;
  const resetPromise = st.resetAll();
  releaseWrite();
  await resetPromise;
  delete global.__testResolveStarted;

  assert.equal(ls.getItem(LS_KEY), null);
  assert.equal(fs.files.has(`DATA:${STATE_DOC_PATH}`), false, 'resetAll must delete file AFTER in-flight write completes');
  assert.ok(st.getDiagnostics().backupGen >= 1);
});

test('storage: cold-start IndexedDB timeout sets idbTimedOut and logs warning without crashing', async () => {
  const hangingIdb = { open: () => ({}) }; // never fires onsuccess/onerror
  const st = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: hangingIdb,
    navigator: {}, getCapacitor: () => null, logger: silentLogger
  });
  const db = await st.openDB(30);
  assert.equal(db, null);
  const diag = st.getDiagnostics();
  assert.equal(diag.idbTimedOut, true);
  assert.ok(diag.warningCount >= 1);

  const res = st.saveState(makeBaseState(), false);
  assert.equal(res.lsOk, true);
  assert.equal(await res.idbOkPromise, false, 'must skip IDB overwrite when timed out');
});

test('storage: localStorage QuotaExceededError is caught, logged and surfaced via lsOk=false', async () => {
  const st = createStorage({
    core: Core, localStorage: makeMemoryLS({}, true), indexedDB: null,
    navigator: {}, getCapacitor: () => null, logger: silentLogger
  });
  const res = st.saveState(makeBaseState(), false);
  assert.equal(res.lsOk, false);
  assert.ok(st.getDiagnostics().warningCount >= 1);
});

test('storage: idbPut settles false instead of hanging when only tx.onabort fires', async () => {
  const abortOnlyIdb = {
    open: () => {
      const req = {};
      setTimeout(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          transaction: () => {
            const tx = { objectStore: () => ({ put() {} }) };
            setTimeout(() => { if (tx.onabort) tx.onabort(); }, 5);
            return tx;
          }
        };
        if (req.onsuccess) req.onsuccess();
      }, 2);
      return req;
    }
  };
  const st = createStorage({ core: Core, indexedDB: abortOnlyIdb, logger: silentLogger });
  const ok = await st.idbPut('appState', { id: 'main' });
  assert.equal(ok, false);
  assert.ok(st.getDiagnostics().warningCount >= 1);
});

test('storage: resetAll also clears temporary check-save-backup-*.json files from CACHE', async () => {
  const fs = makeFakeNativeFs({
    'CACHE:check-save-backup-2026-12-20.json': '{"app":"CheckSave"}',
    'CACHE:unrelated.tmp': 'keep'
  });
  fs.readdir = async ({ directory }) => ({
    files: [...fs.files.keys()]
      .filter(k => k.startsWith(directory + ':'))
      .map(k => ({ name: k.slice(directory.length + 1) }))
  });
  const st = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: null,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: silentLogger
  });
  await st.resetAll();
  assert.equal(fs.files.has('CACHE:check-save-backup-2026-12-20.json'), false);
  assert.equal(fs.files.has('CACHE:unrelated.tmp'), true);
});


test('v1.2.2 regression: deletePhoto racing resetAll does NOT resurrect photos-backup.json', async () => {
  const fs = makeFakeNativeFs();
  let resolveDelete;
  const slowIdb = {
    open: () => {
      const req = {};
      setTimeout(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          transaction: () => {
            const tx = { oncomplete: null, onerror: null, onabort: null };
            tx.objectStore = () => ({
              clear: () => { setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); return {}; },
              delete: () => { resolveDelete = () => tx.oncomplete && tx.oncomplete(); return {}; }
            });
            return tx;
          },
          close: () => {}
        };
        if (req.onsuccess) req.onsuccess();
      }, 0);
      return req;
    }
  };
  const stMod = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: slowIdb,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: { warn: () => {} }
  });
  const prePhotos = { mid: { id: 'mid', dataUrl: 'data:image/png;base64,AA==', weight: 80, date: '2026-12-01', savedAt: 1 } };
  const delP = stMod.deletePhoto('start', prePhotos, true);
  await new Promise(r => setTimeout(r, 15));
  await stMod.resetAll();
  resolveDelete();
  await delP;
  await new Promise(r => setTimeout(r, 15));
  assert.equal(fs.files.has(`DATA:${PHOTOS_DOC_PATH}`), false, 'stale deletePhoto must not resurrect photos-backup.json after resetAll');
});

test('v1.2.2 regression: cleanupCacheBackups keeps fresh export and deletes stale ones', async () => {
  const fs = makeFakeNativeFs();
  const now = Date.now();
  fs.files.set('CACHE:check-save-backup-2026-12-01.json', '{}');
  fs.files.set('CACHE:check-save-backup-2026-12-20.json', '{}');
  fs.readdir = async () => ({
    files: [
      { name: 'check-save-backup-2026-12-01.json', mtime: now - 48 * 3600 * 1000 },
      { name: 'check-save-backup-2026-12-20.json', mtime: now - 60 * 1000 }
    ]
  });
  const stMod = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: null,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: { warn: () => {} }
  });
  const removed = await stMod.cleanupCacheBackups(86400000);
  assert.equal(removed, 1);
  assert.equal(fs.files.has('CACHE:check-save-backup-2026-12-01.json'), false);
  assert.equal(fs.files.has('CACHE:check-save-backup-2026-12-20.json'), true);
});

test('v1.2.2 regression: openDB honors idbRetryAfter cooldown and writeFileAtomic uses rename', async () => {
  let openCalls = 0;
  const hangingIdb = { open: () => { openCalls++; return {}; } };
  const stMod = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: hangingIdb,
    navigator: { userAgent: 'Android 14' }, getCapacitor: () => null, logger: { warn: () => {} }
  });
  assert.equal(await stMod.openDB(15), null);
  assert.equal(openCalls, 1);
  assert.equal(await stMod.openDB(15), null);
  assert.equal(openCalls, 1);

  const fs = makeFakeNativeFs();
  const renames = [];
  fs.rename = async ({ from, to, directory, toDirectory }) => {
    renames.push({ from, to, directory, toDirectory });
    const data = fs.files.get(`${directory}:${from}`);
    fs.files.delete(`${directory}:${from}`);
    fs.files.set(`${toDirectory}:${to}`, data);
  };
  const stAtomic = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: null,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: { warn: () => {} }
  });
  await stAtomic.writeNativePhotosNow({ start: { id: 'start', dataUrl: 'data:image/png;base64,AA==', weight: 80, date: '2026-12-01', savedAt: 1 } });
  assert.equal(renames.length, 1);
  assert.equal(renames[0].from, `${PHOTOS_DOC_PATH}.tmp`);
  assert.equal(renames[0].to, PHOTOS_DOC_PATH);
  assert.equal(fs.files.has(`DATA:${PHOTOS_DOC_PATH}.tmp`), false);
});

test('v1.2.4 audit regression: resetAll blocks concurrent saveState and flushNativePending during idbClear', async () => {
  const fs = makeFakeNativeFs();
  const clearResolvers = [];
  const slowClearIdb = {
    open: () => {
      const req = {};
      setTimeout(() => {
        req.result = {
          objectStoreNames: { contains: () => true },
          transaction: () => {
            const tx = { oncomplete: null, onerror: null, onabort: null };
            tx.objectStore = () => ({
              clear: () => { clearResolvers.push(() => tx.oncomplete && tx.oncomplete()); return {}; },
              put: () => { setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); return {}; }
            });
            return tx;
          },
          close: () => {}
        };
        if (req.onsuccess) req.onsuccess();
      }, 0);
      return req;
    }
  };
  const stMod = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: slowClearIdb,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: silentLogger
  });
  const s = makeBaseState(); s.onboarded = true;
  stMod.saveState(s, true);
  await new Promise(r => setTimeout(r, 15));
  const resetP = stMod.resetAll();
  await new Promise(r => setTimeout(r, 15));
  stMod.saveState(s, false);
  await stMod.flushNativePending(s, {});
  while (clearResolvers.length) clearResolvers.shift()();
  await new Promise(r => setTimeout(r, 10));
  while (clearResolvers.length) clearResolvers.shift()();
  await resetP;
  assert.equal(fs.files.has(`DATA:${STATE_DOC_PATH}`), false, 'concurrent flush during resetAll must not recreate state-backup.json');
});
