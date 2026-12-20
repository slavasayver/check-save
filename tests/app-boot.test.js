const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeElement(id = '', tag = 'div') {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  const el = {
    id, tagName: tag.toUpperCase(),
    value: '', textContent: '', innerHTML: '', style: { setProperty() {} },
    width: 300, height: 200, clientWidth: 360, scrollTop: 0, checked: false, disabled: false,
    className: '', children: [], files: [],
    parentElement: { clientWidth: 360 },
    classList: {
      add: (...cs) => cs.forEach(c => classes.add(c)),
      remove: (...cs) => cs.forEach(c => classes.delete(c)),
      toggle: (c, force) => {
        const shouldHave = force === undefined ? !classes.has(c) : Boolean(force);
        if (shouldHave) classes.add(c); else classes.delete(c);
        return shouldHave;
      },
      contains: c => classes.has(c)
    },
    setAttribute: (k, v) => { attrs.set(k, String(v)); if (k === 'id') el.id = String(v); },
    getAttribute: k => attrs.has(k) ? attrs.get(k) : null,
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    dispatch: (ev, eventObj = {}) => {
      for (const fn of listeners.get(ev) || []) fn(eventObj);
    },
    appendChild(child) { this.children.push(child); return child; },
    remove() {},
    focus() {},
    click() {},
    scrollIntoView() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 200 }),
    getContext: () => ({
      scale() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
      fill() {}, fillRect() {}, fillText() {}, arc() {}, save() {}, restore() {},
      setLineDash() {}, closePath() {}, translate() {}, rotate() {}, rect() {}, roundRect() {},
      drawImage() {},
      createLinearGradient: () => ({ addColorStop() {} })
    }),
    querySelector: () => null,
    querySelectorAll: () => [],
    toDataURL: () => 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  };
  return el;
}

test('full app boot: all 13 modular scripts load cleanly in index.html order and render without errors', async () => {
  const root = path.resolve(__dirname, '..');
  const indexHtml = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
  const scriptSrcs = [...indexHtml.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)].map(m => m[1]);
  assert.ok(scriptSrcs.length >= 13, `expected >= 13 script tags, got ${scriptSrcs.length}`);

  const elements = new Map();
  const getEl = id => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  // Pre-seed shell IDs
  for (const id of [
    'intro-screen', 'intro-logo', 'intro-title', 'intro-tagline', 'intro-skip-btn',
    'confetti-canvas', 'toast', 'app-shell', 'hdr-title', 'hdr-status',
    'hdr-theme-btn', 'hdr-lang-btn', 'hdr-save-btn', 'tab-today', 'tab-calendar',
    'tab-progress', 'bottom-nav', 'onboarding-overlay', 'onboarding-sheet',
    'modal-root', 'photo-file-input', 'backup-file-input',
    'weight-chart-canvas', 'nutrition-chart-canvas', 'chart-tooltip', 'nutr-tooltip'
  ]) getEl(id);

  const lsMap = new Map();
  const docEl = makeElement('html', 'html');
  const timers = [];
  const warnings = [];
  const ctx = {
    console: { log() {}, warn: (...a) => warnings.push(a.join(' ')), error: (...a) => { throw new Error('console.error: ' + a.join(' ')); } },
    localStorage: {
      getItem: k => lsMap.has(k) ? lsMap.get(k) : null,
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: k => lsMap.delete(k)
    },
    indexedDB: null,
    navigator: { language: 'ru-RU', userAgent: 'Mozilla/5.0' },
    location: { protocol: 'http:', hostname: 'localhost' },
    document: {
      documentElement: docEl,
      body: makeElement('body', 'body'),
      visibilityState: 'visible',
      getElementById: getEl,
      createElement: tag => makeElement('', tag),
      querySelector: () => makeElement('meta', 'meta'),
      querySelectorAll: () => [],
      addEventListener() {}
    },
    window: null,
    globalThis: null,
    getComputedStyle: () => ({ getPropertyValue: () => '#16A34A' }),
    requestAnimationFrame: fn => { fn(); return 1; },
    setTimeout: (fn, ms) => { const t = setTimeout(fn, Math.min(ms || 0, 5)); timers.push(t); return t; },
    clearTimeout,
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
    Blob: global.Blob,
    FileReader: class { readAsText() {} readAsDataURL() {} },
    NodeList: { prototype: {} },
    devicePixelRatio: 1,
    innerWidth: 390,
    innerHeight: 844,
    scrollTo() {},
    addEventListener() {},
    Date, Math, JSON, Object, Array, Set, Map, RegExp, Number, String, Boolean, Error, Promise, parseInt, parseFloat, isNaN, isFinite
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  // Capture the internal A object cleanly inside VM via Object.assign spy ONLY in test harness
  let appRef = null;
  const origRegister = {};
  // Execute all scripts in exact index.html order
  const vmCtx = vm.createContext(ctx);
  for (const rel of scriptSrcs) {
    const code = fs.readFileSync(path.join(root, 'www', rel), 'utf8');
    vm.runInContext(code, vmCtx, { filename: 'www/' + rel });
    if (rel === 'js/onboarding.js' && ctx.CheckSaveModules && ctx.CheckSaveModules.onboarding) {
      const origOb = ctx.CheckSaveModules.onboarding;
      ctx.CheckSaveModules.onboarding = A => { appRef = A; return origOb(A); };
    }
  }

  // Trigger skip intro so boot() completes immediately
  const skipBtn = getEl('intro-skip-btn');
  assert.equal(typeof skipBtn.onclick, 'function');
  skipBtn.onclick();
  await new Promise(r => setTimeout(r, 40));

  // Verify core modules registered cleanly
  assert.ok(ctx.CheckSaveCore && ctx.CheckSaveIcons && ctx.CheckSaveI18N && ctx.CheckSaveStorage && ctx.CheckSaveCharts && ctx.CheckSavePhotos);
  assert.ok(ctx.FOOD_DB.length >= 600);
  // Verify no production debug leak
  assert.equal(ctx.__CheckSaveDebug, undefined);
  // Verify Today shell rendered real HTML
  assert.ok(getEl('tab-today').innerHTML.length > 100);
  // Verify Onboarding opened automatically for un-onboarded state
  assert.ok(getEl('onboarding-sheet').innerHTML.includes('ob-age'));
  // Verify theme & lang toggle handlers run without errors
  getEl('hdr-theme-btn').onclick();
  assert.equal(docEl.getAttribute('data-theme'), 'dark');
  getEl('hdr-lang-btn').onclick();
  assert.equal(docEl.lang, 'en');
  // Exercise EVERY major module path & verify zero ReferenceError / TypeError!
  assert.ok(appRef, 'app controller captured in test harness');

  // 1) Switch through Calendar and Progress tabs (including both Canvas charts)
  appRef.state.weights = { '2026-12-01': 84.5, '2026-12-05': 84.0, '2026-12-19': 82.75 };
  appRef.state.activeTab = 'calendar';
  appRef.renderAll();
  assert.ok(getEl('tab-calendar').innerHTML.length > 100);
  appRef.state.activeTab = 'progress';
  appRef.renderAll();
  assert.ok(getEl('tab-progress').innerHTML.length > 200);
  appRef.drawWeightChart();
  appRef.drawNutritionChart();

  // 2) Exercise modals, info sheet, food picker, food detail, comparison modal
  appRef.openInfoModal('protein');
  assert.ok(getEl('modal-root').innerHTML.length > 50);
  appRef.openComparisonModal();
  assert.ok(getEl('modal-root').innerHTML.length > 50);
  appRef.openFoodPicker('2026-12-20', 'lunch', () => {});
  assert.ok(getEl('modal-root').innerHTML.length > 50);
  const sampleFood = ctx.FOOD_DB.find(f => f.id === 'egg_boiled');
  appRef.openAddFoodDetail('2026-12-20', 'lunch', sampleFood, () => {});
  assert.ok(getEl('modal-root').innerHTML.length > 50);

  // 3) Exercise Day Card modal + meal copy/delete
  appRef.openDayCardModal('2026-12-20');
  assert.ok(getEl('modal-root').innerHTML.length > 50);

  // 4) Verify Onboarding age=16 survives language switch and locks deficitPct=0
  getEl('ob-age').value = '16';
  getEl('ob-height').value = '172';
  getEl('ob-cw').value = '68';
  getEl('ob-tw').value = '68';
  getEl('ob-pal').value = '1.55';
  getEl('ob-def').value = '25';
  getEl('ob-prate').value = '1.8';
  appRef.showOnboarding();
  getEl('ob-en').onclick(); // switch language on step 1
  assert.ok(getEl('onboarding-sheet').innerHTML.includes('value="16"'), 'age 16 must NOT be rewritten to 18 on lang switch');
  getEl('ob-next').onclick(); // 1 -> 2
  getEl('ob-next').onclick(); // 2 -> 3
  assert.ok(getEl('onboarding-sheet').innerHTML.includes('disabled'), 'deficit selector must be disabled for 16yo');
  getEl('ob-next').onclick(); // 3 -> 4
  getEl('ob-next').onclick(); // finish
  assert.equal(appRef.state.profile.age, 16);
  assert.equal(appRef.state.profile.deficitPct, 0);
  assert.equal(appRef.calcTargets().isMinor, true);

  // 5) Verify Recipe editing preserves ingredients in place without duplicating
  const rcp = {
    id: 'custom_rcp1', cat: 'main', mode: 'dish',
    ru: 'Омлет', en: 'Omelet', kcal: 160, p: 13, f: 11, c: 2,
    portions: [{ ru: '1 порция (~200г)', en: '1 serving (~200g)', g: 200 }],
    ingredients: [
      { id: 'egg_boiled', ru: 'Яйцо', en: 'Egg', grams: 110 },
      { id: 'milk_25', ru: 'Молоко', en: 'Milk', grams: 90 }
    ]
  };
  appRef.state.customFoods = [rcp];
  appRef.openCustomFoodModal(() => {}, rcp);
  assert.ok(getEl('modal-root').innerHTML.includes('rcp-cooked'), 'recipe edit must open directly in recipe mode');
  getEl('cf-save').onclick();
  assert.equal(appRef.state.customFoods.length, 1, 'editing recipe must update in place, not duplicate');
  assert.equal(appRef.state.customFoods[0].id, 'custom_rcp1');
  assert.equal(appRef.state.customFoods[0].ingredients.length, 2, 'recipe ingredients must be preserved');

  // 6) Verify failing Capacitor native export shows exportErr, NOT fake exportOk
  ctx.Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      Filesystem: { writeFile: async () => { throw new Error('ENOSPC'); } },
      Share: { share: async () => {} }
    }
  };
  await appRef.exportBackup();
  delete ctx.Capacitor;
  const toastChildren = getEl('toast').children;
  assert.ok(toastChildren.some(ch => ch.textContent && ch.textContent.toLowerCase().includes('fail')), 'must show exportErr toast on native error');

  // 7) Cleanup timers
  timers.forEach(clearTimeout);
});
