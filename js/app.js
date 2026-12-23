// Check Save v1.3.0 — Application Bootstrap & Coordinator
(function () {
  'use strict';

  if (typeof window !== 'undefined' && window.NodeList && !NodeList.prototype.forEach) {
    NodeList.prototype.forEach = Array.prototype.forEach;
  }

  const Core = window.CheckSaveCore;
  const ICONS = window.CheckSaveIcons;
  const I18N = window.CheckSaveI18N;
  const StorageMod = window.CheckSaveStorage;
  const Charts = window.CheckSaveCharts;
  const Photos = window.CheckSavePhotos;
  const Mods = window.CheckSaveModules;

  if (!Core || !ICONS || !I18N || !StorageMod || !Charts || !Photos || !Mods) {
    console.error('Check Save: required module failed to load');
    return;
  }

  const {
    MIN_AGE, ADULT_AGE, MAX_BACKUP_BYTES, MAX_PHOTO_DATA_URL_BYTES,
    MAX_FOOD_GRAMS, MAX_MACRO_PER_100G, MAX_KCAL_PER_100G,
    pad2, todayISO, dateISOToUTC, parseNum, finiteOr, clamp,
    round1, round2, fmtW, fmtInt, esc, safeImageUrl, isValidTime, isValidWeight,
    sanitizePhotos, sanitizeCustomFoods,
    compileFoodQuery, scoreFoodMatch, formatCountNum, formatUnitLabel, formatApproxUnits,
    computeWeightPace, computeRecipeMacros
  } = Core;

  const safeGetGlobal = name => {
    try { return typeof globalThis !== 'undefined' && globalThis[name] ? globalThis[name] : null; }
    catch { return null; }
  };


  let lsWarnedOnce = false;
  let idbWarnedOnce = false;
  let nativeWarnedOnce = false;
  let appRef = null;

  const storage = StorageMod.createStorage({
    core: Core,
    localStorage: safeGetGlobal('localStorage'),
    indexedDB: safeGetGlobal('indexedDB'),
    navigator: typeof navigator !== 'undefined' ? navigator : null,
    getCapacitor: () => (typeof window !== 'undefined' ? window.Capacitor : null),
    logger: console,
    onNativeError: () => {
      if (!nativeWarnedOnce && appRef && typeof appRef.showToast === 'function') {
        nativeWarnedOnce = true;
        appRef.showToast(appRef.T().nativeBackupWarn || 'Local device backup failed.', null, 4800);
      }
    }
  });

  const nowTimeStr = () => {
    const d = new Date();
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };
  const uid = () => (typeof Core.makeUid === 'function' ? Core.makeUid() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 7)));

  function detectDefaultLang() {
    try {
      const navLang = ((navigator.language || navigator.userLanguage || '') + '').toLowerCase();
      if (/^(ru|uk|be|kk)/.test(navLang)) return 'ru';
      if (navLang) return 'en';
    } catch (err) {
      storage.logWarn('detectLang', err);
    }
    return 'ru';
  }

  function defaultState() {
    return {
      version: 1,
      onboarded: false,
      lang: detectDefaultLang(),
      theme: 'light',
      activeTab: 'today',
      calMonth: todayISO().slice(0, 7),
      chartScale: '30',
      lastManualBackupAt: Date.now(),
      profile: {
        sex: 'M',
        age: 28,
        height: 178,
        startWeight: 85.0,
        currentWeight: 85.0,
        targetWeight: 75.0,
        startDate: todayISO(),
        pal: 1.55,
        deficitPct: 20,
        proteinPerKg: 1.8,
        useTargetForProtein: false
      },
      weights: {},
      days: {},
      customFoods: [],
      favorites: [],
      recent: [],
      prompts: { startDismissed: false, midDismissed: false, finalDismissed: false }
    };
  }


  const A = {
    Core,
    ICONS,
    storage,
    state: defaultState(),
    photos: {},
    logWarn: storage.logWarn,
    MIN_AGE,
    ADULT_AGE,
    MAX_BACKUP_BYTES,
    MAX_PHOTO_DATA_URL_BYTES,
    MAX_FOOD_GRAMS,
    MAX_MACRO_PER_100G,
    MAX_KCAL_PER_100G,
    pad2,
    todayISO,
    dateISOToUTC,
    parseNum,
    finiteOr,
    clamp,
    round1,
    round2,
    fmtW,
    fmtInt,
    esc,
    safeImageUrl,
    isValidTime,
    isValidWeight,
    sanitizePhotos,
    sanitizeCustomFoods,
    compileFoodQuery,
    scoreFoodMatch,
    formatCountNum,
    formatUnitLabel,
    formatApproxUnits,
    computeWeightPace,
    computeRecipeMacros,
    nowTimeStr,
    uid,
    T: () => I18N[A.state.lang] || I18N.ru,
    calcTargets: (prof = A.state.profile) => Core.calcTargets(prof),
    getReservedFoodIds: () => new Set(Array.isArray(window.FOOD_DB) ? window.FOOD_DB.map(f => f && f.id).filter(Boolean) : []),
    mergeState: loaded => Core.mergeState(loaded, defaultState(), A.getReservedFoodIds()),
    resetInMemoryState: () => {
      A.state = defaultState();
      A.photos = {};
      if (typeof A.hideToast === 'function') A.hideToast();
    },
    compressImageFile: file => Photos.compressImageFile(file, MAX_PHOTO_DATA_URL_BYTES, storage.logWarn),
    launchConfetti: Photos.launchConfetti,
    calcJourneyStats: () => Photos.calcJourneyStats({
      photos: A.photos,
      state: A.state,
      latestWeight: A.getLatestWeight(),
      Core
    }),
    saveState: (silentToast = false, immediateNative = false) => {
      const saveRes = storage.saveState(A.state, immediateNative);
      if (saveRes && saveRes.skippedReset) return;
      const { lsOk, idbOkPromise } = saveRes;
      idbOkPromise.then(idbOk => {
        if (!idbOk) storage.logWarn('idbSaveState', lsOk ? 'IndexedDB write failed (localStorage OK)' : 'Both localStorage and IndexedDB writes failed');
        if (!lsOk && !lsWarnedOnce) {
          lsWarnedOnce = true;
          A.showToast(
            !idbOk
              ? (A.state.lang === 'ru'
                  ? 'Не удалось сохранить данные (недостаточно памяти). Сделайте экспорт JSON.'
                  : 'Storage quota exceeded. Please export a JSON backup.')
              : (A.T().lsQuotaWarn || 'localStorage is full. Export JSON backup.'),
            null,
            4800
          );
        } else if (lsOk && !idbOk && !idbWarnedOnce) {
          idbWarnedOnce = true;
          A.showToast(
            A.state.lang === 'ru'
              ? 'IndexedDB недоступна — данные пишутся только в localStorage. Сделайте экспорт JSON.'
              : 'IndexedDB unavailable — using localStorage only. Export a JSON backup.',
            null,
            4800
          );
        }
      });
      if (!nativeWarnedOnce && storage.getDiagnostics) {
        const d = storage.getDiagnostics();
        if (d.lastNativeStateError || d.lastNativePhotosError) {
          nativeWarnedOnce = true;
          A.showToast(A.T().nativeBackupWarn || 'Local device backup failed.', null, 4800);
        }
      }
      A.flashStatusSaved(!silentToast);
    },
    drawWeightChart: () => Charts.drawWeightChart({
      canvas: document.getElementById('weight-chart-canvas'),
      tooltipEl: document.getElementById('chart-tooltip'),
      series: A.getWeightSeries(A.state.chartScale),
      targetWeight: A.state.profile.targetWeight,
      theme: A.state.theme,
      t: A.T(),
      esc,
      dpr: window.devicePixelRatio || 1
    }),
    drawNutritionChart: () => Charts.drawNutritionChart({
      canvas: document.getElementById('nutrition-chart-canvas'),
      tooltipEl: document.getElementById('nutr-tooltip'),
      targets: A.calcTargets(),
      getDayStatus: A.getDayStatus,
      pad2,
      t: A.T(),
      esc,
      dpr: window.devicePixelRatio || 1
    })
  };

  appRef = A;
  Object.assign(A, Mods.modals(A));
  Object.assign(A, Mods.food(A));
  Object.assign(A, Mods.views(A));
  Object.assign(A, Mods.onboarding(A));

  function syncNativeStatusBar() {
    const cap = window.Capacitor;
    if (!cap || !cap.Plugins || !cap.Plugins.StatusBar) return;
    const isDark = A.state.theme === 'dark';
    const bg = isDark ? '#0D0F14' : '#F6F7FA';
    const callSafe = (fn, arg, tag) => {
      try {
        if (typeof fn === 'function') Promise.resolve(fn(arg)).catch(err => storage.logWarn(tag, err));
      } catch (err) {
        storage.logWarn(tag, err);
      }
    };
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    const am = ua.match(/Android\s+(\d+)/i);
    const isAndroid15Plus = am && Number(am[1]) >= 15;
    if (!isAndroid15Plus) {
      callSafe(cap.Plugins.StatusBar.setOverlaysWebView, { overlay: true }, 'statusBarOverlay');
      callSafe(cap.Plugins.StatusBar.setBackgroundColor, { color: bg }, 'statusBarBg');
    }
    callSafe(cap.Plugins.StatusBar.setStyle, { style: isDark ? 'DARK' : 'LIGHT' }, 'statusBarStyle');
  }

  function applyTheme() {
    const th = A.state.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', th);
    document.documentElement.lang = A.state.lang === 'en' ? 'en' : 'ru';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = th === 'dark' ? '#0D0F14' : '#F6F7FA';
    syncNativeStatusBar();
  }

  function renderShell() {
    const t = A.T();
    const activeName = A.state.activeTab === 'today' ? t.navToday : (A.state.activeTab === 'calendar' ? t.navCalendar : t.navProgress);
    document.getElementById('hdr-title').textContent = activeName;
    const hdrStatusEl = document.getElementById('hdr-status');
    hdrStatusEl.innerHTML = '<span class="status-dot"></span>' + esc(t.hdrSubDefault);
    document.documentElement.lang = A.state.lang === 'en' ? 'en' : 'ru';
    const themeBtn = document.getElementById('hdr-theme-btn');
    themeBtn.innerHTML = A.state.theme === 'dark' ? ICONS.sun(15) : ICONS.moon(15);
    themeBtn.title = t.themeLabel;
    themeBtn.setAttribute('aria-label', `${t.themeLabel}: ${A.state.theme === 'dark' ? t.themeLight : t.themeDark}`);
    const saveBtn = document.getElementById('hdr-save-btn');
    saveBtn.innerHTML = ICONS.shield(15);
    saveBtn.title = t.save;
    saveBtn.setAttribute('aria-label', t.saveFull);

    const nav = document.getElementById('bottom-nav');
    nav.innerHTML = `
      <button class="nav-btn ${A.state.activeTab==='today'?'active':''}" data-nav="today"${A.state.activeTab==='today'?' aria-current="page"':''}><span class="nav-inner">${ICONS.today(19)}<span>${esc(t.navToday)}</span></span></button>
      <button class="nav-btn ${A.state.activeTab==='calendar'?'active':''}" data-nav="calendar"${A.state.activeTab==='calendar'?' aria-current="page"':''}><span class="nav-inner">${ICONS.calendar(19)}<span>${esc(t.navCalendar)}</span></span></button>
      <button class="nav-btn ${A.state.activeTab==='progress'?'active':''}" data-nav="progress"${A.state.activeTab==='progress'?' aria-current="page"':''}><span class="nav-inner">${ICONS.progress(19)}<span>${esc(t.navProgress)}</span></span></button>`;
    nav.querySelectorAll('[data-nav]').forEach(btn => {
      btn.onclick = () => {
        const nextTab = btn.getAttribute('data-nav');
        const mainScroll = document.querySelector('.main-scroll');
        if (nextTab === A.state.activeTab) {
          if (mainScroll && typeof mainScroll.scrollTo === 'function') mainScroll.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        A.state.activeTab = nextTab;
        renderAll();
        if (mainScroll) mainScroll.scrollTop = 0;
      };
    });

    document.getElementById('tab-today').classList.toggle('hidden', A.state.activeTab !== 'today');
    document.getElementById('tab-calendar').classList.toggle('hidden', A.state.activeTab !== 'calendar');
    document.getElementById('tab-progress').classList.toggle('hidden', A.state.activeTab !== 'progress');
  }

  function renderAll() {
    renderShell();
    if (A.state.activeTab === 'today') A.renderToday(false);
    else if (A.state.activeTab === 'calendar') A.renderCalendar();
    else if (A.state.activeTab === 'progress') A.renderProgress();
  }

  A.applyTheme = applyTheme;
  A.renderAll = renderAll;

  function playIntro(onIntroDone) {
    const t = A.T();
    const intro = document.getElementById('intro-screen');
    const logoEl = document.getElementById('intro-logo');
    logoEl.innerHTML = '<div class="intro-mark-shine"></div>' +
      '<svg width="52" height="52" viewBox="0 0 24 24" fill="none">' +
      '<circle class="intro-svg-ring" cx="12" cy="12" r="9.4" stroke="#FFFFFF" stroke-width="1.65" stroke-opacity="0.72"/>' +
      '<path class="intro-svg-check" d="M8.1 12.25 10.9 15.05 16.05 9.15" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
    document.getElementById('intro-title').textContent = t.appTitle;
    document.getElementById('intro-tagline').textContent = t.tagline;
    const skipBtn = document.getElementById('intro-skip-btn');
    skipBtn.textContent = t.skip || 'Skip';
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      intro.classList.add('hidden');
      onIntroDone();
      return;
    }
    intro.classList.add('intro-go');
    let done = false;
    let tExit = null;
    let tHide = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(tExit);
      clearTimeout(tHide);
      intro.classList.add('launching');
      tHide = setTimeout(() => {
        intro.classList.add('hidden');
        onIntroDone();
      }, 220);
    };
    skipBtn.onclick = finish;
    tExit = setTimeout(finish, 360);
  }

  function initCapacitorBackButton() {
    const cap = window.Capacitor;
    if (!cap || !cap.Plugins || !cap.Plugins.App || !cap.Plugins.App.addListener) return;
    try {
      cap.Plugins.App.addListener('backButton', () => {
        const modal = document.getElementById('modal-root');
        if (modal && !modal.classList.contains('hidden')) {
          A.closeModal();
          return;
        }
        const obOverlay = document.getElementById('onboarding-overlay');
        if (obOverlay && !obOverlay.classList.contains('hidden')) {
          const obBack = document.getElementById('ob-back');
          if (obBack) obBack.click();
          else cap.Plugins.App.exitApp();
          return;
        }
        if (A.state.activeTab !== 'today') {
          A.state.activeTab = 'today';
          renderAll();
          return;
        }
        cap.Plugins.App.exitApp();
      });
    } catch (err) {
      storage.logWarn('backButton', err);
    }
  }

  document.getElementById('hdr-theme-btn').onclick = () => {
    A.state.theme = A.state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    A.saveState();
    renderAll();
  };
  document.getElementById('hdr-save-btn').onclick = () => A.saveState(false, true);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') storage.flushNativePending(A.state, A.photos);
  });
  window.addEventListener('pagehide', () => storage.flushNativePending(A.state, A.photos));
  try {
    const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (capApp && capApp.addListener) {
      capApp.addListener('appStateChange', st => {
        if (st && st.isActive === false) storage.flushNativePending(A.state, A.photos);
      });
    }
  } catch (err) {
    storage.logWarn('appStateChange', err);
  }

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const modal = document.getElementById('modal-root');
      if (modal && !modal.classList.contains('hidden')) { A.closeModal(); return; }
      const obOverlay = document.getElementById('onboarding-overlay');
      if (obOverlay && !obOverlay.classList.contains('hidden')) {
        const obBack = document.getElementById('ob-back');
        if (obBack) obBack.click();
      }
    }
  });
  let resizeRaf = null;
  window.addEventListener('resize', () => {
    if (A.state.activeTab !== 'progress' || resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = null;
      A.drawWeightChart();
      A.drawNutritionChart();
    });
  });

  (async function boot() {
    let introDone;
    const introFinished = new Promise(resolve => { introDone = resolve; });
    playIntro(introDone);
    const loaded = await storage.loadAllData(defaultState(), A.getReservedFoodIds());
    A.state = loaded.state;
    A.photos = loaded.photos;
    if (typeof storage.cleanupCacheBackups === 'function') {
      storage.cleanupCacheBackups(86400000).catch(err => storage.logWarn('bootCleanupCache', err));
    }
    let recovered = null;
    if (!A.state.onboarded) recovered = await storage.tryReadNativeRecovery();
    applyTheme();
    initCapacitorBackButton();
    renderAll();
    await introFinished;
    if (!A.state.onboarded) {
      if (recovered) A.openRecoveryModal(recovered);
      else A.showOnboarding();
    }
    const isNativeCap = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform();
    if (!isNativeCap && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('sw.js')
        .then(reg => {
          if (!reg) return;
          let reloading = false;
          let ccBound = false;
          const promptUpdate = worker => {
            const t = A.T();
            A.showToast(
              t.swUpdateMsg || 'App update ready.',
              () => {
                const target = reg.waiting || worker;
                if (!target || target.state === 'activated' || target.state === 'redundant') {
                  if (!reloading) { reloading = true; location.reload(); }
                  return;
                }
                if (!ccBound && typeof navigator.serviceWorker.addEventListener === 'function') {
                  ccBound = true;
                  navigator.serviceWorker.addEventListener('controllerchange', () => {
                    if (!reloading) { reloading = true; location.reload(); }
                  }, { once: true });
                }
                if (typeof target.postMessage === 'function') {
                  target.postMessage({ type: 'SKIP_WAITING' });
                } else if (!reloading) {
                  reloading = true;
                  location.reload();
                }
              },
              12000,
              t.swUpdateBtn || 'Reload'
            );
          };
          if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg.waiting);
          if (typeof reg.addEventListener === 'function') {
            reg.addEventListener('updatefound', () => {
              const nw = reg.installing;
              if (!nw || typeof nw.addEventListener !== 'function') return;
              nw.addEventListener('statechange', () => {
                if (nw.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(nw);
              });
            });
          }
        })
        .catch(err => storage.logWarn('swRegister', err));
    }
  })();
})();
