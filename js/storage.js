// @ts-check
// Check Save — Persistence Adapter (UMD: Browser + Node.js testable)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CheckSaveStorage = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const LS_KEY = 'check_save_state_v1';
  const IDB_NAME = 'CheckSaveDB';
  const IDB_VER = 1;
  const STATE_DOC_PATH = 'CheckSave/state-backup.json';
  const PHOTOS_DOC_PATH = 'CheckSave/photos-backup.json';
  const LEGACY_DOC_PATH = 'CheckSave/autosave.json';
  const MAX_WARNINGS = 20;

  /**
   * @param {object} deps
   * @param {any} deps.core
   * @param {any} [deps.localStorage]
   * @param {any} [deps.indexedDB]
   * @param {any} [deps.navigator]
   * @param {any} [deps.getCapacitor]
   * @param {any} [deps.logger]
   */
  function createStorage(deps) {
    const Core = deps.core;
    const ls = deps.localStorage;
    const idb = deps.indexedDB;
    const nav = deps.navigator;
    const getCapacitor = deps.getCapacitor || (() => null);
    const logger = deps.logger || console;

    const warnings = [];
    let dbPromise = null;
    let idbTimedOut = false;
    let idbRetryAfter = 0;
    let stateTimer = null;
    let photosTimer = null;
    let stateWritePending = false;
    let photosWritePending = false;
    let backupGen = 0;
    let isResetting = false;
    let lastNativeStateError = null;
    let lastNativePhotosError = null;
    let inFlightStateWrite = Promise.resolve();
    let inFlightPhotosWrite = Promise.resolve();

    function logWarn(context, err) {
      const msg = (err && err.message) ? String(err.message) : String(err || 'unknown error');
      warnings.push({ at: Date.now(), context, msg });
      if (warnings.length > MAX_WARNINGS) warnings.shift();
      if (logger && typeof logger.warn === 'function') {
        logger.warn(`[CheckSave:${context}]`, msg);
      }
    }

    function getNativeFs() {
      const cap = getCapacitor();
      if (cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.Filesystem) {
        return cap.Plugins.Filesystem;
      }
      return null;
    }

    async function canUseLegacyPublicDocsSilently(fs) {
      try {
        const ua = (nav && nav.userAgent) || '';
        const m = ua.match(/Android\s+(\d+)/i);
        if (m && Number(m[1]) >= 11) return true;
        if (typeof fs.checkPermissions === 'function') {
          const p = await fs.checkPermissions();
          return Boolean(p && p.publicStorage === 'granted');
        }
      } catch (err) {
        logWarn('docsPermCheck', err);
      }
      return false;
    }

    function openDB(timeoutMs = 2500) {
      if (idbTimedOut && Date.now() < idbRetryAfter) return Promise.resolve(null);
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(resolve => {
        if (!idb) {
          dbPromise = null;
          resolve(null);
          return;
        }
        let settled = false;
        const timer = setTimeout(() => {
          idbTimedOut = true;
          idbRetryAfter = Date.now() + 30000;
          logWarn('idbOpenTimeout', `IndexedDB open exceeded ${timeoutMs}ms`);
          done(null);
        }, timeoutMs);

        const done = db => {
          if (settled) {
            try {
              if (db && db.close) db.close();
            } catch (err) {
              logWarn('idbLateClose', err);
            }
            return;
          }
          settled = true;
          clearTimeout(timer);
          if (!db) {
            dbPromise = null;
          } else {
            idbTimedOut = false;
            idbRetryAfter = 0;
            db.onclose = () => { dbPromise = null; };
            db.onversionchange = () => {
              try { db.close(); } catch (err) { logWarn('idbVersionClose', err); }
              dbPromise = null;
            };
          }
          resolve(db);
        };

        try {
          const req = idb.open(IDB_NAME, IDB_VER);
          req.onupgradeneeded = e => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains('appState')) db.createObjectStore('appState', { keyPath: 'id' });
            if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
          };
          req.onsuccess = () => done(req.result);
          req.onerror = () => { logWarn('idbOpenErr', req.error || 'onerror'); done(null); };
          req.onblocked = () => { logWarn('idbBlocked', 'open blocked'); done(null); };
        } catch (err) {
          logWarn('idbOpenThrow', err);
          done(null);
        }
      });
      return dbPromise;
    }

    async function idbGet(store, key) {
      const db = await openDB();
      if (!db) return null;
      return new Promise(res => {
        let done = false;
        const fin = v => { if (!done) { done = true; res(v); } };
        try {
          const tx = db.transaction(store, 'readonly');
          tx.onabort = () => { logWarn('idbGetAbort', tx.error || 'abort'); fin(null); };
          const r = tx.objectStore(store).get(key);
          r.onsuccess = () => fin(r.result || null);
          r.onerror = () => { logWarn('idbGetErr', r.error); fin(null); };
        } catch (err) {
          logWarn('idbGetThrow', err);
          fin(null);
        }
      });
    }

    async function idbGetAll(store) {
      const db = await openDB();
      if (!db) return [];
      return new Promise(res => {
        let done = false;
        const fin = v => { if (!done) { done = true; res(v); } };
        try {
          const tx = db.transaction(store, 'readonly');
          tx.onabort = () => { logWarn('idbGetAllAbort', tx.error || 'abort'); fin([]); };
          const r = tx.objectStore(store).getAll();
          r.onsuccess = () => fin(r.result || []);
          r.onerror = () => { logWarn('idbGetAllErr', r.error); fin([]); };
        } catch (err) {
          logWarn('idbGetAllThrow', err);
          fin([]);
        }
      });
    }

    async function idbPut(store, val) {
      const db = await openDB();
      if (!db) return false;
      return new Promise(res => {
        let done = false;
        const fin = v => { if (!done) { done = true; res(v); } };
        try {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).put(val);
          tx.oncomplete = () => fin(true);
          tx.onerror = () => { logWarn('idbPutErr', tx.error); fin(false); };
          tx.onabort = () => { logWarn('idbPutAbort', tx.error || 'abort'); fin(false); };
        } catch (err) {
          logWarn('idbPutThrow', err);
          fin(false);
        }
      });
    }

    async function idbDelete(store, key) {
      const db = await openDB();
      if (!db) return false;
      return new Promise(res => {
        let done = false;
        const fin = v => { if (!done) { done = true; res(v); } };
        try {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).delete(key);
          tx.oncomplete = () => fin(true);
          tx.onerror = () => { logWarn('idbDeleteErr', tx.error); fin(false); };
          tx.onabort = () => { logWarn('idbDeleteAbort', tx.error || 'abort'); fin(false); };
        } catch (err) {
          logWarn('idbDeleteThrow', err);
          fin(false);
        }
      });
    }

    async function idbClear(store) {
      const db = await openDB();
      if (!db) return;
      return new Promise(res => {
        let done = false;
        const fin = () => { if (!done) { done = true; res(undefined); } };
        try {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).clear();
          tx.oncomplete = () => fin();
          tx.onerror = () => { logWarn('idbClearErr', tx.error); fin(); };
          tx.onabort = () => { logWarn('idbClearAbort', tx.error || 'abort'); fin(); };
        } catch (err) {
          logWarn('idbClearThrow', err);
          fin();
        }
      });
    }

    async function requestPersistentStorage() {
      try {
        if (nav && nav.storage && typeof nav.storage.persist === 'function') {
          await nav.storage.persist();
        }
      } catch (err) {
        logWarn('storagePersist', err);
      }
    }

    async function writeFileAtomic(fs, path, data) {
      const tmpPath = `${path}.tmp`;
      if (typeof fs.rename === 'function') {
        await fs.writeFile({ path: tmpPath, data, directory: 'DATA', encoding: 'utf8', recursive: true });
        try {
          await fs.rename({ from: tmpPath, to: path, directory: 'DATA', toDirectory: 'DATA' });
          return;
        } catch (renErr) {
          logWarn('nativeAtomicRename', renErr);
        }
      }
      await fs.writeFile({ path, data, directory: 'DATA', encoding: 'utf8', recursive: true });
    }

    function writeNativeStateNow(stateObj) {
      const fs = getNativeFs();
      if (!fs || isResetting) return Promise.resolve();
      clearTimeout(stateTimer); stateTimer = null;
      stateWritePending = false;
      const gen = backupGen;
      const jsonStr = JSON.stringify({ app: 'CheckSave', kind: 'state', exportedAt: new Date().toISOString(), state: stateObj });
      const job = inFlightStateWrite.then(async () => {
        if (gen !== backupGen) return;
        try {
          // App-private DATA storage only — never unencrypted in public DOCUMENTS
          await writeFileAtomic(fs, STATE_DOC_PATH, jsonStr);
          lastNativeStateError = null;
        } catch (err) {
          lastNativeStateError = String((err && err.message) || err || 'write error');
          logWarn('nativeStateWrite', err);
        }
      });
      inFlightStateWrite = job;
      return job;
    }

    function writeNativePhotosNow(photosMap) {
      const fs = getNativeFs();
      if (!fs || isResetting) return Promise.resolve();
      clearTimeout(photosTimer); photosTimer = null;
      photosWritePending = false;
      const gen = backupGen;
      const jsonStr = JSON.stringify({ app: 'CheckSave', kind: 'photos', exportedAt: new Date().toISOString(), photos: photosMap });
      const job = inFlightPhotosWrite.then(async () => {
        if (gen !== backupGen) return;
        try {
          await writeFileAtomic(fs, PHOTOS_DOC_PATH, jsonStr);
          lastNativePhotosError = null;
        } catch (err) {
          lastNativePhotosError = String((err && err.message) || err || 'write error');
          logWarn('nativePhotosWrite', err);
        }
      });
      inFlightPhotosWrite = job;
      return job;
    }

    function scheduleNativeStateBackup(stateObj, immediate = false) {
      if (!getNativeFs()) return;
      clearTimeout(stateTimer);
      stateWritePending = true;
      if (immediate) {
        writeNativeStateNow(stateObj);
        return;
      }
      stateTimer = setTimeout(() => writeNativeStateNow(stateObj), 1000);
    }

    function scheduleNativePhotosBackup(photosMap, immediate = false) {
      if (!getNativeFs()) return;
      clearTimeout(photosTimer);
      photosWritePending = true;
      if (immediate) {
        writeNativePhotosNow(photosMap);
        return;
      }
      photosTimer = setTimeout(() => writeNativePhotosNow(photosMap), 1200);
    }

    async function flushNativePending(stateObj, photosMap) {
      if (isResetting) {
        await Promise.allSettled([inFlightStateWrite, inFlightPhotosWrite]);
        return;
      }
      const tasks = [];
      if (stateWritePending) {
        clearTimeout(stateTimer);
        tasks.push(writeNativeStateNow(stateObj));
      } else {
        tasks.push(inFlightStateWrite);
      }
      if (photosWritePending) {
        clearTimeout(photosTimer);
        tasks.push(writeNativePhotosNow(photosMap));
      } else {
        tasks.push(inFlightPhotosWrite);
      }
      await Promise.allSettled(tasks);
    }

    async function loadAllData(baseState, reservedFoodIds = null) {
      await requestPersistentStorage();
      let lsData = null;
      try {
        const raw = ls && ls.getItem(LS_KEY);
        if (raw) lsData = JSON.parse(raw);
      } catch (err) {
        logWarn('lsRead', err);
      }
      const idbRec = await idbGet('appState', 'main');
      const idbData = idbRec ? idbRec.data : null;
      let merged;
      if (idbData && lsData) {
        merged = Core.mergeState((lsData._updatedAt || 0) > (idbRec.updatedAt || 0) ? lsData : idbData, baseState, reservedFoodIds);
      } else {
        merged = Core.mergeState(idbData || lsData, baseState, reservedFoodIds);
      }
      const photoRows = await idbGetAll('photos');
      const rawPhotos = {};
      if (Array.isArray(photoRows)) {
        photoRows.forEach(p => { if (p && p.id) rawPhotos[p.id] = p; });
      }
      return { state: merged, photos: Core.sanitizePhotos(rawPhotos) };
    }

    function saveState(stateObj, immediateNative = false) {
      if (isResetting) return { lsOk: false, idbOkPromise: Promise.resolve(false) };
      stateObj._updatedAt = Date.now();
      let lsOk = true;
      try {
        if (ls) ls.setItem(LS_KEY, JSON.stringify(stateObj));
      } catch (err) {
        lsOk = false;
        logWarn('lsWrite', err);
      }
      const skipIdb = idbTimedOut && Date.now() < idbRetryAfter;
      const idbOkPromise = skipIdb
        ? Promise.resolve(false)
        : idbPut('appState', { id: 'main', data: stateObj, updatedAt: stateObj._updatedAt });
      scheduleNativeStateBackup(stateObj, immediateNative);
      return { lsOk, idbOkPromise };
    }

    async function savePhoto(photoRow, allPhotosMap, immediateNative = false) {
      const gen = backupGen;
      const ok = await idbPut('photos', photoRow);
      if (gen !== backupGen) return false;
      scheduleNativePhotosBackup(allPhotosMap, immediateNative);
      return ok;
    }

    async function deletePhoto(slot, allPhotosMap, immediateNative = false) {
      const gen = backupGen;
      const ok = await idbDelete('photos', slot);
      if (gen !== backupGen) return false;
      scheduleNativePhotosBackup(allPhotosMap, immediateNative);
      return ok;
    }

    async function cleanupCacheBackups(maxAgeMs = 86400000) {
      const fs = getNativeFs();
      if (!fs || typeof fs.readdir !== 'function' || typeof fs.deleteFile !== 'function') return 0;
      let removed = 0;
      try {
        const listed = await fs.readdir({ path: '', directory: 'CACHE' });
        const entries = (listed && Array.isArray(listed.files)) ? listed.files : [];
        const now = Date.now();
        for (const entry of entries) {
          const name = typeof entry === 'string' ? entry : (entry && entry.name);
          if (!name || !/^check-save-backup-.*\.json$/i.test(name)) continue;
          const mtime = (entry && typeof entry === 'object' && Number.isFinite(Number(entry.mtime))) ? Number(entry.mtime) : 0;
          if (maxAgeMs > 0 && mtime > 0 && (now - mtime) < maxAgeMs) continue;
          try {
            await fs.deleteFile({ path: name, directory: 'CACHE' });
            removed++;
          } catch (err) {
            const msg = String((err && err.message) || err || '').toLowerCase();
            if (!msg.includes('exist') && !msg.includes('not found') && !msg.includes('enoent')) {
              logWarn('cleanupCacheBackupDel', err);
            }
          }
        }
      } catch (err) {
        logWarn('cleanupCacheBackups', err);
      }
      return removed;
    }

    async function tryReadNativeRecovery() {
      const fs = getNativeFs();
      if (!fs) return null;

      // 1) Prefer new split private DATA backup
      let splitState = null;
      let splitPhotos = {};
      try {
        const sr = await fs.readFile({ path: STATE_DOC_PATH, directory: 'DATA', encoding: 'utf8' });
        if (sr && sr.data) {
          const parsed = JSON.parse(sr.data);
          if (parsed && parsed.state && parsed.state.onboarded) splitState = parsed.state;
        }
      } catch (err) {
        // Missing file on first install is normal; only log non-"not exist" diagnostics
        const msg = String((err && err.message) || err || '').toLowerCase();
        if (!msg.includes('exist') && !msg.includes('not found') && !msg.includes('enoent')) {
          logWarn('nativeStateRead', err);
        }
      }
      if (splitState) {
        try {
          const pr = await fs.readFile({ path: PHOTOS_DOC_PATH, directory: 'DATA', encoding: 'utf8' });
          if (pr && pr.data) {
            const parsedP = JSON.parse(pr.data);
            if (parsedP && parsedP.photos) splitPhotos = parsedP.photos;
          }
        } catch (err) {
          const msg = String((err && err.message) || err || '').toLowerCase();
          if (!msg.includes('exist') && !msg.includes('not found') && !msg.includes('enoent')) {
            logWarn('nativePhotosRead', err);
          }
        }
        return { state: splitState, photos: splitPhotos, source: 'split-data' };
      }

      // 2) Legacy read-only migration fallback (v1.1.1 autosave.json)
      const candidates = [];
      for (const dir of ['DATA', 'DOCUMENTS']) {
        try {
          if (dir === 'DOCUMENTS' && !(await canUseLegacyPublicDocsSilently(fs))) continue;
          const res = await fs.readFile({ path: LEGACY_DOC_PATH, directory: dir, encoding: 'utf8' });
          if (res && res.data) {
            const parsed = JSON.parse(res.data);
            if (parsed && parsed.state && parsed.state.onboarded) {
              candidates.push({ state: parsed.state, photos: parsed.photos || {}, source: `legacy-${dir.toLowerCase()}` });
            }
          }
        } catch (err) {
          const msg = String((err && err.message) || err || '').toLowerCase();
          if (!msg.includes('exist') && !msg.includes('not found') && !msg.includes('enoent')) {
            logWarn(`legacyRead_${dir}`, err);
          }
        }
      }
      if (!candidates.length) return null;
      candidates.sort((a, b) => (b.state._updatedAt || 0) - (a.state._updatedAt || 0));
      return candidates[0];
    }

    async function resetAll() {
      // Increment generation & lock writes synchronously BEFORE any awaits so concurrent writes cannot resurrect data
      isResetting = true;
      backupGen++;
      clearTimeout(stateTimer); stateTimer = null; stateWritePending = false;
      clearTimeout(photosTimer); photosTimer = null; photosWritePending = false;
      try {
      await Promise.allSettled([inFlightStateWrite, inFlightPhotosWrite]);
      try {
        if (ls) ls.removeItem(LS_KEY);
      } catch (err) {
        logWarn('lsRemove', err);
      }
      await idbClear('appState');
      await idbClear('photos');
      const fs = getNativeFs();
      if (fs) {
        const safeDel = async (path, dir) => {
          try {
            await fs.deleteFile({ path, directory: dir });
          } catch (err) {
            const msg = String((err && err.message) || err || '').toLowerCase();
            if (!msg.includes('exist') && !msg.includes('not found') && !msg.includes('enoent')) {
              logWarn(`del_${dir}_${path}`, err);
            }
          }
        };
        await safeDel(STATE_DOC_PATH, 'DATA');
        await safeDel(PHOTOS_DOC_PATH, 'DATA');
        await safeDel(LEGACY_DOC_PATH, 'DATA');
        if (await canUseLegacyPublicDocsSilently(fs)) {
          await safeDel(LEGACY_DOC_PATH, 'DOCUMENTS');
        }
        if (typeof fs.readdir === 'function') {
          try {
            const listed = await fs.readdir({ path: '', directory: 'CACHE' });
            const entries = (listed && Array.isArray(listed.files)) ? listed.files : [];
            for (const entry of entries) {
              const name = typeof entry === 'string' ? entry : (entry && entry.name);
              if (name && /^check-save-backup-.*\.json$/i.test(name)) {
                await safeDel(name, 'CACHE');
              }
            }
          } catch (err) {
            logWarn('clearCacheBackups', err);
          }
        }
      }
      } finally {
        isResetting = false;
      }
    }

    function getDiagnostics() {
      return {
        idbTimedOut,
        backupGen,
        stateWritePending,
        photosWritePending,
        lastNativeStateError,
        lastNativePhotosError,
        warningCount: warnings.length,
        recentWarnings: warnings.slice(-5)
      };
    }

    return {
      LS_KEY,
      STATE_DOC_PATH,
      PHOTOS_DOC_PATH,
      LEGACY_DOC_PATH,
      logWarn,
      openDB,
      idbGet,
      idbGetAll,
      idbPut,
      idbDelete,
      idbClear,
      loadAllData,
      saveState,
      savePhoto,
      deletePhoto,
      writeNativePhotosNow,
      flushNativePending,
      tryReadNativeRecovery,
      cleanupCacheBackups,
      resetAll,
      getDiagnostics
    };
  }

  return {
    LS_KEY,
    IDB_NAME,
    IDB_VER,
    STATE_DOC_PATH,
    PHOTOS_DOC_PATH,
    LEGACY_DOC_PATH,
    createStorage
  };
});
