// @ts-check
// Check Save — Persistence Adapter (UMD: Browser + Node.js testable)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    /** @type {any} */ (root).CheckSaveStorage = factory();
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
   * @param {((kind: 'state'|'photos', err: string) => void)|null} [deps.onNativeError]
   */
  function createStorage(deps) {
    const Core = deps.core;
    const ls = deps.localStorage;
    const idb = deps.indexedDB;
    const nav = deps.navigator;
    const getCapacitor = deps.getCapacitor || (() => null);
    const logger = deps.logger || console;
    const onNativeError = typeof deps.onNativeError === 'function' ? deps.onNativeError : null;

    /** @type {Array<{at:number,context:string,msg:string}>} */
    const warnings = [];
    /** @type {Promise<any>|null} */
    let dbPromise = null;
    let idbTimedOut = false;
    let idbRetryAfter = 0;
    let photosLoadFailed = false;
    /** @type {any} */
    let stateTimer = null;
    /** @type {any} */
    let photosTimer = null;
    let stateWritePending = false;
    let photosWritePending = false;
    let backupGen = 0;
    let isResetting = false;
    /** @type {string|null} */
    let lastNativeStateError = null;
    /** @type {string|null} */
    let lastNativePhotosError = null;
    /** @type {string|null} */
    let lastLsError = null;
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
            const db = /** @type {any} */ (e.target).result;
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

    async function idbGetAllStatus(store) {
      const db = await openDB();
      if (!db) return { ok: false, rows: /** @type {any[]} */ ([]) };
      return new Promise(res => {
        let done = false;
        const fin = (ok, rows) => { if (!done) { done = true; res({ ok, rows }); } };
        try {
          const tx = db.transaction(store, 'readonly');
          tx.onabort = () => { logWarn('idbGetAllAbort', tx.error || 'abort'); fin(false, []); };
          const r = tx.objectStore(store).getAll();
          r.onsuccess = () => fin(true, r.result || []);
          r.onerror = () => { logWarn('idbGetAllErr', r.error); fin(false, []); };
        } catch (err) {
          logWarn('idbGetAllThrow', err);
          fin(false, []);
        }
      });
    }

    async function idbGetAll(store) {
      const res = await idbGetAllStatus(store);
      return res.rows;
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
      if (!db) return false;
      return new Promise(res => {
        let done = false;
        const fin = v => { if (!done) { done = true; res(v); } };
        try {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).clear();
          tx.oncomplete = () => fin(true);
          tx.onerror = () => { logWarn('idbClearErr', tx.error); fin(false); };
          tx.onabort = () => { logWarn('idbClearAbort', tx.error || 'abort'); fin(false); };
        } catch (err) {
          logWarn('idbClearThrow', err);
          fin(false);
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
        try {
          await fs.writeFile({ path: tmpPath, data, directory: 'DATA', encoding: 'utf8', recursive: true });
        } catch (tmpWriteErr) {
          if (typeof fs.deleteFile === 'function') {
            try { await fs.deleteFile({ path: tmpPath, directory: 'DATA' }); } catch (delErr) {
              const dm = String((delErr && delErr.message) || delErr || '').toLowerCase();
              if (!dm.includes('exist') && !dm.includes('not found') && !dm.includes('enoent')) logWarn('nativeTmpCleanup', delErr);
            }
          }
          throw tmpWriteErr;
        }
        try {
          await fs.rename({ from: tmpPath, to: path, directory: 'DATA', toDirectory: 'DATA' });
          return;
        } catch (renErr) {
          logWarn('nativeAtomicRename', renErr);
          if (typeof fs.deleteFile === 'function') {
            try { await fs.deleteFile({ path: tmpPath, directory: 'DATA' }); } catch (delErr) {
              const dm = String((delErr && delErr.message) || delErr || '').toLowerCase();
              if (!dm.includes('exist') && !dm.includes('not found') && !dm.includes('enoent')) logWarn('nativeTmpCleanup', delErr);
            }
          }
        }
      }
      await fs.writeFile({ path, data, directory: 'DATA', encoding: 'utf8', recursive: true });
    }

    function writeNativeStateNow(stateObj) {
      clearTimeout(stateTimer); stateTimer = null;
      stateWritePending = false;
      const fs = getNativeFs();
      if (!fs || isResetting) return Promise.resolve();
      const gen = backupGen;
      let jsonStr;
      try {
        jsonStr = JSON.stringify({ app: 'CheckSave', kind: 'state', exportedAt: new Date().toISOString(), state: stateObj });
      } catch (serErr) {
        const msg = String((serErr && serErr.message) || serErr || 'serialize error');
        lastNativeStateError = msg;
        logWarn('nativeStateSerialize', serErr);
        if (onNativeError) onNativeError('state', msg);
        return Promise.resolve();
      }
      const job = inFlightStateWrite.then(async () => {
        if (gen !== backupGen || isResetting) return;
        try {
          // App-private DATA storage only — never unencrypted in public DOCUMENTS
          await writeFileAtomic(fs, STATE_DOC_PATH, jsonStr);
          lastNativeStateError = null;
        } catch (err) {
          lastNativeStateError = String((err && err.message) || err || 'write error');
          logWarn('nativeStateWrite', err);
          if (onNativeError) onNativeError('state', lastNativeStateError);
        }
      });
      inFlightStateWrite = job;
      return job;
    }

    function writeNativePhotosNow(photosMap) {
      clearTimeout(photosTimer); photosTimer = null;
      photosWritePending = false;
      const fs = getNativeFs();
      if (!fs) return Promise.resolve({ ok: true, skipped: true, error: null });
      if (isResetting || photosLoadFailed) return Promise.resolve({ ok: false, skipped: true, error: isResetting ? 'reset in progress' : 'photos not loaded' });
      const gen = backupGen;
      let jsonStr;
      try {
        jsonStr = JSON.stringify({ app: 'CheckSave', kind: 'photos', exportedAt: new Date().toISOString(), photos: photosMap });
      } catch (serErr) {
        const msg = String((serErr && serErr.message) || serErr || 'serialize error');
        lastNativePhotosError = msg;
        logWarn('nativePhotosSerialize', serErr);
        if (onNativeError) onNativeError('photos', msg);
        return Promise.resolve({ ok: false, skipped: false, error: msg });
      }
      /** @type {{ ok: boolean, skipped: boolean, error: string|null }} */
      let outcome = { ok: true, skipped: false, error: null };
      const job = inFlightPhotosWrite.then(async () => {
        if (gen !== backupGen || isResetting) {
          outcome = { ok: false, skipped: true, error: 'reset in progress' };
          return;
        }
        try {
          await writeFileAtomic(fs, PHOTOS_DOC_PATH, jsonStr);
          lastNativePhotosError = null;
          outcome = { ok: true, skipped: false, error: null };
        } catch (err) {
          const msg = String((err && err.message) || err || 'write error');
          lastNativePhotosError = msg;
          logWarn('nativePhotosWrite', err);
          if (onNativeError) onNativeError('photos', msg);
          outcome = { ok: false, skipped: false, error: msg };
        }
      });
      inFlightPhotosWrite = job.then(() => undefined);
      return job.then(() => outcome);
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
        tasks.push(writeNativePhotosNow(photosMap).then(() => undefined));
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
      const safeTs = v => (typeof v === 'number' && Number.isFinite(v) && v > 0) ? v : 0;
      const hasProfileFields = p => {
        if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
        if (p.sex === 'M' || p.sex === 'F') return true;
        const ageN = Core.parseNum(p.age);
        if (Number.isFinite(ageN) && ageN > 0 && ageN <= 120) return true;
        const cwN = Core.parseNum(p.currentWeight);
        if (Number.isFinite(cwN) && cwN >= 25 && cwN <= 350) return true;
        const hN = Core.parseNum(p.height);
        if (Number.isFinite(hN) && hN >= 120 && hN <= 240) return true;
        const swN = Core.parseNum(p.startWeight);
        if (Number.isFinite(swN) && swN >= 25 && swN <= 350) return true;
        return false;
      };
      const isValidCandidate = x => {
        if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
        if (!hasProfileFields(x.profile)) return false;
        if (x.days != null && (typeof x.days !== 'object' || Array.isArray(x.days))) return false;
        if (x.weights != null && (typeof x.weights !== 'object' || Array.isArray(x.weights))) return false;
        if (x.customFoods != null && !Array.isArray(x.customFoods)) return false;
        return true;
      };
      const idbRec = await idbGet('appState', 'main');
      const idbData = idbRec ? idbRec.data : null;
      const lsValid = isValidCandidate(lsData);
      const idbValid = isValidCandidate(idbData);
      let chosen = null;
      if (lsValid && idbValid) {
        if (idbData.onboarded && !lsData.onboarded) chosen = idbData;
        else if (lsData.onboarded && !idbData.onboarded) chosen = lsData;
        else chosen = safeTs(lsData._updatedAt) > Math.max(safeTs(idbRec.updatedAt), safeTs(idbData._updatedAt)) ? lsData : idbData;
      } else if (idbValid) {
        chosen = idbData;
      } else if (lsValid) {
        chosen = lsData;
      }
      const merged = Core.mergeState(chosen, baseState, reservedFoodIds);
      const photoRes = await idbGetAllStatus('photos');
      photosLoadFailed = !photoRes.ok;
      /** @type {Record<string, any>} */
      const rawPhotos = {};
      if (Array.isArray(photoRes.rows)) {
        photoRes.rows.forEach(p => { if (p && p.id) rawPhotos[p.id] = p; });
      }
      return { state: merged, photos: Core.sanitizePhotos(rawPhotos), photosLoaded: !photosLoadFailed };
    }

    function saveState(stateObj, immediateNative = false) {
      if (isResetting) return { lsOk: false, lsErr: null, skippedReset: true, idbOkPromise: Promise.resolve(false) };
      stateObj._updatedAt = Date.now();
      let lsOk = true;
      let lsErr = null;
      try {
        if (ls) ls.setItem(LS_KEY, JSON.stringify(stateObj));
        lastLsError = null;
      } catch (err) {
        lsOk = false;
        lsErr = String((err && err.message) || err || 'quota');
        lastLsError = lsErr;
        logWarn('lsWrite', err);
      }
      const skipIdb = idbTimedOut && Date.now() < idbRetryAfter;
      const idbOkPromise = skipIdb
        ? Promise.resolve(false)
        : idbPut('appState', { id: 'main', data: stateObj, updatedAt: stateObj._updatedAt });
      scheduleNativeStateBackup(stateObj, immediateNative);
      return { lsOk, lsErr, skippedReset: false, idbOkPromise };
    }

    async function savePhoto(photoRow, allPhotosMap, immediateNative = false) {
      if (isResetting) return false;
      const gen = backupGen;
      const ok = await idbPut('photos', photoRow);
      if (isResetting || gen !== backupGen) return false;
      if (!photosLoadFailed) scheduleNativePhotosBackup(allPhotosMap, immediateNative);
      return ok;
    }

    async function deletePhoto(slot, allPhotosMap, immediateNative = false) {
      if (isResetting) return false;
      const gen = backupGen;
      const ok = await idbDelete('photos', slot);
      if (isResetting || gen !== backupGen) return false;
      if (!photosLoadFailed) scheduleNativePhotosBackup(allPhotosMap, immediateNative);
      return ok;
    }

    async function replacePhotosAtomic(nextPhotosMap, _prevPhotosMap = {}) {
      if (isResetting) { const e = new Error('reset in progress'); /** @type {any} */ (e).code = 'RESET_IN_PROGRESS'; throw e; }
      const gen = backupGen;
      /** @type {Record<string, any>} */
      const next = (nextPhotosMap && typeof nextPhotosMap === 'object') ? nextPhotosMap : {};
      const nextEntries = Object.values(next).filter(p => p && typeof p === 'object' && p.id);
      const nextIds = new Set(nextEntries.map(p => p.id));
      const db = await openDB();
      if (!db) throw new Error('IndexedDB unavailable');
      if (isResetting || gen !== backupGen) { const e = new Error('reset in progress'); /** @type {any} */ (e).code = 'RESET_IN_PROGRESS'; throw e; }
      // Single readwrite transaction: clear + put all in one atomic IDB commit (auto-rollback on error/abort!)
      await new Promise((resolve, reject) => {
        let settled = false;
        const fail = err => { if (!settled) { settled = true; reject(err || new Error('idb atomic replace failed')); } };
        const succeed = () => { if (!settled) { settled = true; resolve(true); } };
        try {
          const tx = db.transaction('photos', 'readwrite');
          const store = tx.objectStore('photos');
          tx.oncomplete = succeed;
          tx.onerror = () => fail(tx.error || new Error('idb tx error'));
          tx.onabort = () => fail(tx.error || new Error('idb tx abort'));
          const keysReq = store.getAllKeys();
          keysReq.onerror = () => fail(keysReq.error || new Error('idb getAllKeys failed'));
          keysReq.onsuccess = () => {
            try {
              const keys = keysReq.result || [];
              for (const k of keys) {
                if (!nextIds.has(k)) store.delete(k);
              }
              for (const p of nextEntries) {
                store.put(p);
              }
            } catch (opErr) {
              try { tx.abort(); } catch (abErr) { logWarn('idbAbortThrow', abErr); }
              fail(opErr);
            }
          };
        } catch (err) {
          fail(err);
        }
      });
      if (isResetting || gen !== backupGen) { const e = new Error('reset in progress'); /** @type {any} */ (e).code = 'RESET_IN_PROGRESS'; throw e; }
      photosLoadFailed = false;
      const natRes = await writeNativePhotosNow(next);
      if (natRes && natRes.skipped && (isResetting || gen !== backupGen)) {
        const e = new Error('reset in progress');
        /** @type {any} */ (e).code = 'RESET_IN_PROGRESS';
        throw e;
      }
      if (natRes && !natRes.ok && !natRes.skipped) {
        const e = new Error(natRes.error || 'native photos backup failed');
        /** @type {any} */ (e).code = 'NATIVE_PHOTOS_BACKUP_FAILED';
        throw e;
      }
      return true;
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
          if (parsed && parsed.state && typeof parsed.state === 'object' && !Array.isArray(parsed.state) && parsed.state.onboarded && parsed.state.profile && typeof parsed.state.profile === 'object' && !Array.isArray(parsed.state.profile)) splitState = parsed.state;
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
            if (parsedP && parsedP.photos && typeof parsedP.photos === 'object' && !Array.isArray(parsedP.photos)) splitPhotos = parsedP.photos;
          }
        } catch (err) {
          const msg = String((err && err.message) || err || '').toLowerCase();
          if (!msg.includes('exist') && !msg.includes('not found') && !msg.includes('enoent')) {
            logWarn('nativePhotosRead', err);
          }
        }
        if (!Object.keys(splitPhotos).length) {
          try {
            const lr = await fs.readFile({ path: LEGACY_DOC_PATH, directory: 'DATA', encoding: 'utf8' });
            if (lr && lr.data) {
              const parsedL = JSON.parse(lr.data);
              if (parsedL && parsedL.photos && typeof parsedL.photos === 'object') splitPhotos = parsedL.photos;
            }
          } catch (err) {
            const msg = String((err && err.message) || err || '').toLowerCase();
            if (!msg.includes('exist') && !msg.includes('not found') && !msg.includes('enoent')) logWarn('legacyPhotosFallback', err);
          }
        }
        return { state: splitState, photos: splitPhotos, source: 'split-data' };
      }

      // 2) Legacy read-only migration fallback (v1.1.1 autosave.json)
      /** @type {any[]} */
      const candidates = [];
      for (const dir of ['DATA', 'DOCUMENTS']) {
        try {
          if (dir === 'DOCUMENTS' && !(await canUseLegacyPublicDocsSilently(fs))) continue;
          const res = await fs.readFile({ path: LEGACY_DOC_PATH, directory: dir, encoding: 'utf8' });
          if (res && res.data) {
            const parsed = JSON.parse(res.data);
            if (parsed && parsed.state && typeof parsed.state === 'object' && !Array.isArray(parsed.state) && parsed.state.onboarded && parsed.state.profile && typeof parsed.state.profile === 'object' && !Array.isArray(parsed.state.profile)) {
              candidates.push({ state: parsed.state, photos: parsed.photos || {}, source: `legacy-${dir.toLowerCase()}` });
            }
          }
        } catch (err) {
          const msg = String((err && err.message) || err || '').toLowerCase();
          const isPerm = dir === 'DOCUMENTS' && (msg.includes('eacces') || msg.includes('permission') || msg.includes('denied'));
          if (!isPerm && !msg.includes('exist') && !msg.includes('not found') && !msg.includes('enoent')) {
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
      /** @type {string[]} */
      const errors = [];
      try {
        await Promise.allSettled([inFlightStateWrite, inFlightPhotosWrite]);
        if (!(await idbClear('appState'))) errors.push('idbClear_appState');
        if (!(await idbClear('photos'))) errors.push('idbClear_photos');
        if (!idb || !errors.includes('idbClear_appState')) {
          try {
            if (ls) ls.removeItem(LS_KEY);
          } catch (err) {
            errors.push('lsRemove');
            logWarn('lsRemove', err);
          }
        }
        const fs = getNativeFs();
        if (fs) {
          const safeDel = async (path, dir) => {
            try {
              await fs.deleteFile({ path, directory: dir });
            } catch (err) {
              const msg = String((err && err.message) || err || '').toLowerCase();
              const isPerm = dir === 'DOCUMENTS' && (msg.includes('eacces') || msg.includes('permission') || msg.includes('denied'));
              if (!isPerm && !msg.includes('exist') && !msg.includes('not found') && !msg.includes('enoent')) {
                if (dir === 'DATA') errors.push(`del_DATA_${path}`);
                logWarn(`del_${dir}_${path}`, err);
              }
            }
          };
          await safeDel(STATE_DOC_PATH, 'DATA');
          await safeDel(`${STATE_DOC_PATH}.tmp`, 'DATA');
          await safeDel(PHOTOS_DOC_PATH, 'DATA');
          await safeDel(`${PHOTOS_DOC_PATH}.tmp`, 'DATA');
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
        if (!errors.includes('idbClear_photos')) photosLoadFailed = false;
        return { ok: errors.length === 0, errors };
      } finally {
        isResetting = false;
      }
    }

    function getDiagnostics() {
      return {
        idbTimedOut,
        photosLoaded: !photosLoadFailed,
        backupGen,
        stateWritePending,
        photosWritePending,
        lastLsError,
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
      replacePhotosAtomic,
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
