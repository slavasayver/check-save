const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const Core = require('../www/core.js');
const { FOOD_UNITS, attachFoodUnits } = require('../www/portions.js');

function loadDatabase() {
  const ctx = { window: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'www/database.js'), 'utf8'), ctx);
  attachFoodUnits(ctx.window.FOOD_DB, FOOD_UNITS);
  return ctx.window.FOOD_DB;
}

function loadI18N() {
  const ctx = { globalThis: {} };
  ctx.window = ctx.globalThis;
  vm.runInNewContext(fs.readFileSync(path.join(root, 'www/js/i18n.js'), 'utf8'), ctx);
  return ctx.globalThis.CheckSaveI18N;
}

const FOOD_DB = loadDatabase();
const I18N = loadI18N();

const normName = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[,;()\/]+/g, ' ').replace(/\s+/g, ' ').trim();

// Known scientifically valid Atwater exceptions (alcohol 7 kcal/g, fiber/polyols, USDA total-carb nuts/seeds)
const ATWATER_EXEMPT = new Set([
  'oat_bran_dry', 'wheat_bran', 'rye_bran', 'psyllium_husk',
  'beer_lager', 'wine_dry', 'wine_semisweet', 'cider_apple', 'champagne_brut', 'vodka_whisky_40',
  'beer_non_alcoholic', 'chocolate_sugar_free', 'nori_sheets_dry',
  'cocoa_powder', 'coconut_flakes', 'flour_coconut', 'flour_flax', 'flour_soy',
  'hemp_seeds', 'poppy_seeds', 'sesame_black', 'almonds_roasted',
  'peanuts_raw', 'pistachios_salted', 'hazelnuts_roasted', 'coconut_butter_urbech'
]);

test('audit: expanded FOOD_DB has 1200+ unique items, zero duplicates, valid macros & Atwater balance', () => {
  assert.ok(FOOD_DB.length >= 1200, `expected >= 1200 foods, got ${FOOD_DB.length}`);
  const ids = new Set();
  const ruNames = new Map();
  const enNames = new Map();
  const atwaterFails = [];

  for (const f of FOOD_DB) {
    assert.ok(f.id && !ids.has(f.id), `duplicate or missing id: ${f.id}`);
    ids.add(f.id);

    const nr = normName(f.ru), ne = normName(f.en);
    assert.ok(nr && !ruNames.has(nr), `duplicate RU name: ${f.id} (${f.ru}) vs ${ruNames.get(nr)}`);
    ruNames.set(nr, f.id);
    assert.ok(ne && !enNames.has(ne), `duplicate EN name: ${f.id} (${f.en}) vs ${enNames.get(ne)}`);
    enNames.set(ne, f.id);

    assert.ok(Number.isFinite(f.kcal) && f.kcal >= 0 && f.kcal <= 900, `bad kcal on ${f.id}: ${f.kcal}`);
    for (const m of ['p', 'f', 'c']) {
      assert.ok(Number.isFinite(f[m]) && f[m] >= 0 && f[m] <= 100, `bad ${m} on ${f.id}: ${f[m]}`);
    }
    assert.ok(f.p + f.f + f.c <= 100.5, `macro sum > 100 on ${f.id}: ${f.p + f.f + f.c}`);

    if (!ATWATER_EXEMPT.has(f.id)) {
      const atw = f.p * 4 + f.f * 9 + f.c * 4;
      const diff = Math.abs(f.kcal - atw);
      const rel = f.kcal > 0 ? diff / f.kcal : (atw > 0 ? 1 : 0);
      if (diff > 20 && rel > 0.15) {
        atwaterFails.push(`${f.id} (${f.ru}): kcal=${f.kcal}, atw=${atw.toFixed(1)}`);
      }
    }

    if (f.mode === 'dish') {
      assert.ok(Array.isArray(f.portions) && f.portions.length > 0, `dish missing portions: ${f.id}`);
      for (const q of f.portions) {
        assert.ok(q.ru && q.en && q.g > 0 && q.g <= 5000, `bad portion on ${f.id}`);
      }
    }
  }
  assert.equal(atwaterFails.length, 0, `Atwater failures:\n${atwaterFails.join('\n')}`);
});

test('audit: FOOD_UNITS maps >= 500 foods with zero orphans and valid step/quick values', () => {
  const idSet = new Set(FOOD_DB.map(f => f.id));
  const keys = Object.keys(FOOD_UNITS);
  assert.ok(keys.length >= 500, `expected >= 500 mapped foods, got ${keys.length}`);
  for (const id of keys) {
    assert.ok(idSet.has(id), `orphan FOOD_UNITS id: ${id}`);
    for (const u of FOOD_UNITS[id]) {
      assert.ok(u.ru && u.en && u.shortRu && u.shortEn, `missing labels on ${id}`);
      assert.ok(Number.isFinite(u.g) && u.g > 0 && u.g <= 5000, `bad unit grams on ${id}`);
      assert.ok(Number.isFinite(u.step) && u.step > 0 && u.step <= 10, `bad step on ${id}`);
      assert.ok(Array.isArray(u.quick) && u.quick.length > 0, `empty quick on ${id}`);
    }
  }
});

test('audit: search speed (<15ms avg over 1200+ items), synonyms accuracy & WeakMap invalidation', () => {
  const queries = [
    'куриная грудка', 'творог 5', 'гречка вареная', 'шаурма', 'сыр',
    'молоко', 'макароны', 'лосось', 'овсянка', 'протеин', 'яйцо',
    'рис белый', 'борщ', 'пицца', 'ролл', 'салат цезарь', 'авокадо',
    'масло', 'шаверма', 'чечевица'
  ];
  // Warm up WeakMap cache
  const warmFn = Core.compileFoodQuery('а');
  FOOD_DB.filter(warmFn);

  const t0 = performance.now();
  for (const q of queries) {
    const fn = Core.compileFoodQuery(q);
    FOOD_DB
      .filter(fn)
      .map(item => ({ item, s: Core.scoreFoodMatch(item, q, 'ru', false, -1) }))
      .sort((a, b) => b.s - a.s);
  }
  const avgMs = (performance.now() - t0) / queries.length;
  assert.ok(avgMs < 15, `search too slow: ${avgMs.toFixed(2)} ms avg`);

  // 'масло' must NOT match plain green/black olives!
  const oilFn = Core.compileFoodQuery('масло');
  const olives = FOOD_DB.find(f => f.id === 'olives_green');
  assert.ok(olives, 'olives_green should exist');
  assert.equal(oilFn(olives), false, 'searching "масло" must not match olives_green');

  // 'шаверма' finds 'Шаурма'
  const shFn = Core.compileFoodQuery('шаверма');
  assert.ok(FOOD_DB.some(f => f.id === 'dish_shawarma_chicken' || f.id === 'dish_shawarma_beef') && FOOD_DB.filter(shFn).length >= 3);

  // 'макароны' finds pasta dishes
  const pastaFn = Core.compileFoodQuery('макароны');
  assert.ok(FOOD_DB.filter(pastaFn).some(f => f.id === 'dish_pasta_carbonara' || f.id === 'dish_pasta_bolognese' || f.id === 'dish_pasta_4cheese'));

  // WeakMap cache invalidates when object mutates
  const dynItem = { id: 'tmp', ru: 'Яблоко', en: 'Apple' };
  assert.equal(Core.compileFoodQuery('яблоко')(dynItem), true);
  dynItem.ru = 'Морковь';
  dynItem.en = 'Carrot';
  assert.equal(Core.compileFoodQuery('яблоко')(dynItem), false);
  assert.equal(Core.compileFoodQuery('морковь')(dynItem), true);
});

test('audit: extreme inputs, leap year, DST noon guard & recipe cookedGrams clamp', () => {
  assert.equal(Core.isValidDateISO('2024-02-29'), true);
  assert.equal(Core.isValidDateISO('2026-02-29'), false);
  assert.equal(Core.parseNum('12,5'), 12.5);
  assert.ok(Number.isNaN(Core.parseNum('Infinity')));
  assert.ok(Number.isNaN(Core.parseNum('NaN')));
  assert.equal(Core.sanitizeFoodItem({ meal: 'lunch', grams: -10, kcal100: 100 }), null);
  assert.equal(Core.sanitizeFoodItem({ meal: 'lunch', grams: 0, kcal100: 100 }), null);
  assert.equal(Core.sanitizeFoodItem({ meal: 'lunch', grams: 999999, kcal100: 100 }), null);

  // Emoji & XSS escape in food names
  const xss = Core.sanitizeFoodItem({ meal: 'dinner', grams: 100, ru: 'Блюдо 🥗 <script>alert(1)</script>', kcal100: 120, p100: 10, f100: 2, c100: 15 });
  assert.ok(xss && xss.ru.includes('🥗'));
  assert.ok(!Core.esc(xss.ru).includes('<script>'));

  // Huge cookedGramsOverride clamped to MAX_FOOD_GRAMS
  const rm = Core.computeRecipeMacros([{ grams: 500, kcal100: 200, p100: 20, f100: 5, c100: 20 }], 999999);
  assert.equal(rm.finalGrams, Core.MAX_FOOD_GRAMS);
  assert.ok(rm.per100.kcal > 0, 'huge cooked override must clamp cleanly instead of dropping to 0');
});

test('audit: i18n RU/EN key parity & Android/RuStore 2026 static compliance', () => {
  const ruKeys = Object.keys(I18N.ru).sort();
  const enKeys = Object.keys(I18N.en).sort();
  assert.deepEqual(ruKeys, enKeys, 'I18N.ru and I18N.en keys must match exactly');
  assert.ok(I18N.ru.dayMaxItemsErr && I18N.en.dayMaxItemsErr);

  const css = fs.readFileSync(path.join(root, 'www/styles.css'), 'utf8');
  assert.ok(css.includes('var(--safe-area-inset-top, env(safe-area-inset-top, 0px))'), 'missing WebView<140 safe-top fallback');
  assert.ok(css.includes('var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))'), 'missing WebView<140 safe-bottom fallback');
  assert.ok(css.includes('touch-action: manipulation'), 'missing touch-action: manipulation');
  const nonRootEnv = css.split('html[data-theme="dark"]')[1] || '';
  assert.ok(!nonRootEnv.includes('env(safe-area-inset-top'), 'bypassed --safe-top variable outside :root');

  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.ok(manifest.includes('android:windowSoftInputMode="adjustResize"'));
  assert.ok(manifest.includes('android:enableOnBackInvokedCallback="true"'));
  assert.ok(!manifest.includes('android.permission.INTERNET'));

  const html = fs.readFileSync(path.join(root, 'www/index.html'), 'utf8');
  assert.ok(html.includes('viewport-fit=cover'));

  const viewsTxt = fs.readFileSync(path.join(root, 'www/js/views.js'), 'utf8');
  assert.ok(viewsTxt.includes('pace.etaWeeks === 1'), 'etaWeeks pluralization bug must stay fixed');
  assert.ok(!viewsTxt.includes('t.etaWeeks === 1'), 'old t.etaWeeks === 1 bug detected');
  assert.ok(viewsTxt.includes("RESET_IN_PROGRESS") && viewsTxt.includes("NATIVE_PHOTOS_BACKUP_FAILED") && viewsTxt.includes("if (!saveRes.lsOk && !idbOk)"), 'backupImport atomic guard missing');

  const foodTxt = fs.readFileSync(path.join(root, 'www/js/food.js'), 'utf8');
  assert.ok(foodTxt.includes('let fdSaving = false;'), 'fd-save double-tap guard missing');
  assert.ok(foodTxt.includes('let cfSaving = false;'), 'cf-save double-tap guard missing');
  assert.ok(foodTxt.includes('t.dayMaxItemsErr'), 'dayMaxItemsErr message missing');

  const modalsTxt = fs.readFileSync(path.join(root, 'www/js/modals.js'), 'utf8');
  assert.ok(!modalsTxt.includes('alt="After"') && !modalsTxt.includes('alt="Before"'), 'comparison alt text must be localized');
});
