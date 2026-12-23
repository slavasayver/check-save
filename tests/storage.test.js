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

test('v1.3.0 review fix: replacePhotosAtomic uses single readwrite tx and rolls back on abort', async () => {
  const storeData = {
    photos: new Map([
      ['start', { id: 'start', dataUrl: 'data:image/jpeg;base64,AA==', weight: 80, date: '2026-12-01', savedAt: 1 }],
      ['mid', { id: 'mid', dataUrl: 'data:image/jpeg;base64,DD==', weight: 76, date: '2026-12-10', savedAt: 2 }]
    ]),
    appState: new Map()
  };
  let txCount = 0;
  const fakeIdb = {
    open() {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      const db = {
        objectStoreNames: { contains: () => true },
        createObjectStore: () => {},
        close: () => {},
        transaction(name) {
          txCount++;
          const snapshot = new Map(storeData[name]);
          let aborted = false;
          const tx = {
            oncomplete: null, onerror: null, onabort: null, error: null,
            abort() { aborted = true; storeData[name] = snapshot; setTimeout(() => tx.onabort && tx.onabort(), 0); },
            objectStore() {
              return {
                getAllKeys() {
                  const r = { result: [...storeData[name].keys()], onsuccess: null, onerror: null };
                  setTimeout(() => r.onsuccess && r.onsuccess(), 0);
                  return r;
                },
                delete(k) { storeData[name].delete(k); },
                put(v) {
                  if (v.id === 'final') {
                    aborted = true;
                    storeData[name] = snapshot;
                    tx.error = new Error('QuotaExceeded');
                    setTimeout(() => tx.onerror && tx.onerror(), 0);
                    return;
                  }
                  storeData[name].set(v.id, v);
                  setTimeout(() => { if (!aborted && tx.oncomplete) tx.oncomplete(); }, 5);
                }
              };
            }
          };
          return tx;
        }
      };
      setTimeout(() => { req.result = db; req.onsuccess && req.onsuccess(); }, 0);
      return req;
    }
  };
  const st = createStorage({ core: Core, indexedDB: fakeIdb, logger: { warn: () => {} } });
  await assert.rejects(() => st.replacePhotosAtomic({
    start: { id: 'start', dataUrl: 'data:image/jpeg;base64,BB==', weight: 79, date: '2026-12-10', savedAt: 3 },
    final: { id: 'final', dataUrl: 'data:image/jpeg;base64,CC==', weight: 70, date: '2026-12-20', savedAt: 4 }
  }));
  assert.equal(txCount, 1, 'must execute inside a SINGLE readwrite IDB transaction');
  assert.equal(storeData.photos.get('start').dataUrl, 'data:image/jpeg;base64,AA==');
  assert.equal(storeData.photos.has('mid'), true, 'obsolete mid must remain after aborted tx');
  assert.equal(storeData.photos.has('final'), false);
});

test('v1.3.0 review fix: loadAllData ignores newer corrupt/un-onboarded localStorage when IDB is valid', async () => {
  const validIdbState = {
    version: 1, onboarded: true, _updatedAt: 1000,
    profile: { sex: 'M', age: 25, height: 180, startWeight: 80, currentWeight: 79, targetWeight: 72, startDate: '2026-12-01', pal: 1.55, deficitPct: 20, proteinPerKg: 1.6, useTargetForProtein: false },
    weights: { '2026-12-01': 80 }, days: {}, customFoods: [], favorites: [], recent: [], prompts: {}
  };
  const corruptLs = makeMemoryLS({ [LS_KEY]: JSON.stringify({ _updatedAt: 9999999999999, onboarded: false }) });
  const fakeIdb = {
    open() {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      const db = {
        objectStoreNames: { contains: () => true }, createObjectStore: () => {}, close: () => {},
        transaction(name) {
          return {
            oncomplete: null, onerror: null, onabort: null,
            objectStore() {
              return {
                get() {
                  const r = { result: name === 'appState' ? { id: 'main', data: validIdbState, updatedAt: 1000 } : null, onsuccess: null, onerror: null };
                  setTimeout(() => r.onsuccess && r.onsuccess(), 0);
                  return r;
                },
                getAll() {
                  const r = { result: [], onsuccess: null, onerror: null };
                  setTimeout(() => r.onsuccess && r.onsuccess(), 0);
                  return r;
                }
              };
            }
          };
        }
      };
      setTimeout(() => { req.result = db; req.onsuccess && req.onsuccess(); }, 0);
      return req;
    }
  };
  const st = createStorage({ core: Core, localStorage: corruptLs, indexedDB: fakeIdb, logger: { warn: () => {} } });
  const loaded = await st.loadAllData(validIdbState);
  assert.equal(loaded.state.onboarded, true);
  assert.equal(loaded.state.weights['2026-12-01'], 80);
  assert.equal(loaded.photosLoaded, true);
});

test('v1.3.0 rev3: resetAll keeps photosLoadFailed on idbClear fail & reports DATA delete EACCES', async () => {
  const fs = makeFakeNativeFs();
  fs.deleteFile = async ({ directory }) => {
    if (directory === 'DATA') throw new Error('EACCES: permission denied');
  };
  const st = createStorage({
    core: Core,
    localStorage: makeMemoryLS(),
    indexedDB: null,
    navigator: { userAgent: 'Android 14' },
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: silentLogger
  });
  await st.loadAllData(makeBaseState());
  assert.equal(st.getDiagnostics().photosLoaded, false);
  const rr = await st.resetAll();
  assert.equal(rr.ok, false);
  assert.ok(rr.errors.includes('idbClear_photos'));
  assert.ok(rr.errors.some(e => e.startsWith('del_DATA_')));
  assert.equal(st.getDiagnostics().photosLoaded, false, 'must stay false when idbClear_photos failed');
});

test('v1.3.0 rev3: loadAllData rejects corrupt onboarded:true profile:{} over valid IDB', async () => {
  const validIdb = {
    version: 1, onboarded: true, _updatedAt: 1000,
    profile: { sex: 'F', age: 40, height: 165, startWeight: 70, currentWeight: 68, targetWeight: 62, startDate: '2026-12-01', pal: 1.375, deficitPct: 15, proteinPerKg: 1.2, useTargetForProtein: false },
    weights: { '2026-12-01': 70 }, days: { '2026-12-01': { items: [{ meal: 'lunch', grams: 100, kcal100: 500, p100: 30, f100: 15, c100: 50 }] } },
    customFoods: [], favorites: [], recent: [], prompts: {}
  };
  const corruptLs = makeMemoryLS({ [LS_KEY]: JSON.stringify({ _updatedAt: 9999999999999, onboarded: true, profile: {}, days: 'corrupt', weights: null }) });
  const fakeIdb = {
    open() {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      const db = {
        objectStoreNames: { contains: () => true }, createObjectStore: () => {}, close: () => {},
        transaction(name) {
          return {
            oncomplete: null, onerror: null, onabort: null,
            objectStore() {
              return {
                get() { const r = { result: name === 'appState' ? { id: 'main', data: validIdb, updatedAt: 1000 } : null, onsuccess: null, onerror: null }; setTimeout(() => r.onsuccess && r.onsuccess(), 0); return r; },
                getAll() { const r = { result: [], onsuccess: null, onerror: null }; setTimeout(() => r.onsuccess && r.onsuccess(), 0); return r; }
              };
            }
          };
        }
      };
      setTimeout(() => { req.result = db; req.onsuccess && req.onsuccess(); }, 0);
      return req;
    }
  };
  const st = createStorage({ core: Core, localStorage: corruptLs, indexedDB: fakeIdb, logger: silentLogger });
  const loaded = await st.loadAllData(validIdb);
  assert.equal(loaded.state.profile.sex, 'F');
  assert.equal(loaded.state.profile.age, 40);
  assert.equal(loaded.state.weights['2026-12-01'], 70);
});

test('v1.3.0 rev3: replacePhotosAtomic rejects when native photos-backup write hits ENOSPC', async () => {
  const fs = makeFakeNativeFs();
  fs.writeFile = async () => { throw new Error('ENOSPC: no space left'); };
  const storeData = { photos: new Map(), appState: new Map() };
  const fakeIdb = {
    open() {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      const db = {
        objectStoreNames: { contains: () => true }, createObjectStore: () => {}, close: () => {},
        transaction(name) {
          const tx = {
            oncomplete: null, onerror: null, onabort: null, error: null,
            objectStore() {
              return {
                getAllKeys() { const r = { result: [...storeData[name].keys()], onsuccess: null, onerror: null }; setTimeout(() => { r.onsuccess && r.onsuccess(); setTimeout(() => tx.oncomplete && tx.oncomplete(), 2); }, 0); return r; },
                delete(k) { storeData[name].delete(k); },
                put(v) { storeData[name].set(v.id, v); }
              };
            }
          };
          return tx;
        }
      };
      setTimeout(() => { req.result = db; req.onsuccess && req.onsuccess(); }, 0);
      return req;
    }
  };
  const st = createStorage({
    core: Core, indexedDB: fakeIdb,
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: silentLogger
  });
  await assert.rejects(() => st.replacePhotosAtomic({
    start: { id: 'start', dataUrl: 'data:image/jpeg;base64,AA==', weight: 80, date: '2026-12-01', savedAt: 1 }
  }), /ENOSPC/);
  assert.ok(st.getDiagnostics().lastNativePhotosError.includes('ENOSPC'));
});

test('v1.3.0 rev4: typed NATIVE_PHOTOS_BACKUP_FAILED on EACCES, writeFileAtomic protects path on tmp ENOSPC, and parseNum rejects null/empty/false', async () => {
  // 1) replacePhotosAtomic throws code === NATIVE_PHOTOS_BACKUP_FAILED for EACCES
  const fs1 = makeFakeNativeFs();
  fs1.writeFile = async ({ path }) => {
    if (path.endsWith('.tmp')) throw new Error('EACCES: permission denied');
    throw new Error('SHOULD NOT TOUCH LIVE FILE');
  };
  const storeData = { photos: new Map(), appState: new Map() };
  const fakeIdb = {
    open() {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      const db = {
        objectStoreNames: { contains: () => true }, createObjectStore: () => {}, close: () => {},
        transaction(name) {
          const tx = {
            oncomplete: null, onerror: null, onabort: null, error: null,
            objectStore() {
              return {
                getAllKeys() { const r = { result: [...storeData[name].keys()], onsuccess: null, onerror: null }; setTimeout(() => { r.onsuccess && r.onsuccess(); setTimeout(() => tx.oncomplete && tx.oncomplete(), 2); }, 0); return r; },
                delete(k) { storeData[name].delete(k); },
                put(v) { storeData[name].set(v.id, v); }
              };
            }
          };
          return tx;
        }
      };
      setTimeout(() => { req.result = db; req.onsuccess && req.onsuccess(); }, 0);
      return req;
    }
  };
  const st1 = createStorage({
    core: Core, indexedDB: fakeIdb,
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs1 } }),
    logger: silentLogger
  });
  let caughtErr = null;
  try {
    await st1.replacePhotosAtomic({ start: { id: 'start', dataUrl: 'data:image/jpeg;base64,AA==', weight: 80, date: '2026-12-01', savedAt: 1 } });
  } catch (e) { caughtErr = e; }
  assert.ok(caughtErr && caughtErr.code === 'NATIVE_PHOTOS_BACKUP_FAILED', `expected typed code, got ${caughtErr && caughtErr.code}`);

  // 2) loadAllData rejects null/""/false/[] profile fields AND handles string idbRec.updatedAt cleanly
  const validIdb = {
    version: 1, onboarded: true, _updatedAt: 1000,
    profile: { sex: 'M', age: 30, height: 180, startWeight: 85, currentWeight: 85, targetWeight: 75, startDate: '2026-12-01', pal: 1.55, deficitPct: 20, proteinPerKg: 1.8, useTargetForProtein: false },
    weights: { '2026-12-01': 85 }, days: {}, customFoods: [], favorites: [], recent: [], prompts: {}
  };
  const bogusLs = makeMemoryLS({ [LS_KEY]: JSON.stringify({ _updatedAt: 9999999999, onboarded: true, profile: { age: null, currentWeight: '', height: false, startWeight: [] } }) });
  const fakeIdb2 = {
    open() {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      const db = {
        objectStoreNames: { contains: () => true }, createObjectStore: () => {}, close: () => {},
        transaction(name) {
          return {
            oncomplete: null, onerror: null, onabort: null,
            objectStore() {
              return {
                get() { const r = { result: name === 'appState' ? { id: 'main', data: validIdb, updatedAt: 'bad-str' } : null, onsuccess: null, onerror: null }; setTimeout(() => r.onsuccess && r.onsuccess(), 0); return r; },
                getAll() { const r = { result: [], onsuccess: null, onerror: null }; setTimeout(() => r.onsuccess && r.onsuccess(), 0); return r; }
              };
            }
          };
        }
      };
      setTimeout(() => { req.result = db; req.onsuccess && req.onsuccess(); }, 0);
      return req;
    }
  };
  const st2 = createStorage({ core: Core, localStorage: bogusLs, indexedDB: fakeIdb2, logger: silentLogger });
  const ld = await st2.loadAllData(validIdb);
  assert.equal(ld.state.profile.age, 30);
  assert.equal(ld.state.profile.currentWeight, 85);

  // 3) String updatedAt in IDB must not wipe out idbData._updatedAt (1000) vs older LS (500)
  const olderLs = makeMemoryLS({ [LS_KEY]: JSON.stringify({ ...validIdb, _updatedAt: 500, profile: { ...validIdb.profile, age: 44 } }) });
  const st3 = createStorage({ core: Core, localStorage: olderLs, indexedDB: fakeIdb2, logger: silentLogger });
  const ld3 = await st3.loadAllData(validIdb);
  assert.equal(ld3.state.profile.age, 30, 'idbData._updatedAt=1000 must beat LS _updatedAt=500 even if idbRec.updatedAt is a string');
});

test('v1.3.0 rev5: onNativeError fires on circular JSON.stringify, tmp ENOSPC keeps live file untouched, ENOENT tmp cleanup silent, legacy profile accepted', async () => {
  const nativeErrors = [];
  const warns = [];
  let liveTouched = false;
  const fs = makeFakeNativeFs();
  fs.writeFile = async ({ path }) => {
    if (path.endsWith('.tmp')) throw new Error('ENOSPC: no space left');
    liveTouched = true;
  };
  fs.rename = async () => {};
  fs.deleteFile = async () => { throw new Error('ENOENT: file does not exist'); };
  const st = createStorage({
    core: Core, localStorage: makeMemoryLS(), indexedDB: null,
    getCapacitor: () => ({ isNativePlatform: () => true, Plugins: { Filesystem: fs } }),
    logger: { warn: (...a) => warns.push(a.join(' ')) },
    onNativeError: (kind, err) => nativeErrors.push({ kind, err })
  });
  // Circular JSON triggers onNativeError('photos', ...) immediately
  const circ = {}; circ.self = circ;
  const rCirc = await st.writeNativePhotosNow(circ);
  assert.equal(rCirc.ok, false);
  assert.equal(nativeErrors.length, 1);
  assert.equal(nativeErrors[0].kind, 'photos');

  // Circular state triggers the JSON.stringify catch for 'state' and onNativeError('state', ...)
  const beforeStateCirc = nativeErrors.length;
  const rCircState = st.saveState(circ, true);
  assert.equal(rCircState.lsOk, false, 'circular state must fail localStorage serialization');
  const stateCircErr = nativeErrors.slice(beforeStateCirc).find(e => e.kind === 'state');
  assert.ok(stateCircErr, 'circular saveState must trigger onNativeError(state)');
  assert.match(stateCircErr.err, /circular/i);
  assert.match(st.getDiagnostics().lastNativeStateError || '', /circular/i);

  // ENOSPC on .tmp must NOT touch live state-backup.json and ENOENT cleanup must NOT spam warn
  const s = makeBaseState(); s.onboarded = true;
  st.saveState(s, true);
  await new Promise(r => setTimeout(r, 25));
  assert.equal(liveTouched, false, 'live state-backup.json must not be overwritten when .tmp ENOSPC fails');
  assert.equal(warns.some(w => w.includes('nativeTmpCleanup')), false, 'ENOENT tmp cleanup must be suppressed');

  assert.ok(nativeErrors.some(e => e.kind === 'state'), 'ENOSPC on state .tmp must trigger onNativeError(state)');
  // Real test: saveState during active resetAll returns skippedReset: true
  let releaseDel;
  const delStarted = new Promise(resolve => {
    fs.deleteFile = async ({ path }) => {
      if (path === STATE_DOC_PATH) {
        resolve();
        await new Promise(r => { releaseDel = r; });
      }
    };
  });
  const rPromise = st.resetAll();
  await delStarted;
  const duringReset = st.saveState(s, true);
  assert.equal(duringReset.skippedReset, true, 'saveState during resetAll must return skippedReset: true');
  releaseDel();
  await rPromise;
  const afterReset = st.saveState(s, true);
  assert.equal(afterReset.skippedReset, false, 'saveState after resetAll must return skippedReset: false');
  // Legacy minimal backup { height: 170, startWeight: 70 } is accepted over null
  const legacyLs = makeMemoryLS({ [LS_KEY]: JSON.stringify({ _updatedAt: 5000, onboarded: true, profile: { height: 170, startWeight: 70 } }) });
  const stLeg = createStorage({ core: Core, localStorage: legacyLs, indexedDB: null, logger: silentLogger });
  const ldLeg = await stLeg.loadAllData(makeBaseState());
  assert.equal(ldLeg.state.profile.height, 170);
  assert.equal(ldLeg.state.profile.startWeight, 70);
});
