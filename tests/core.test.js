const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../www/core.js');

// Load food database into sandboxed window global
global.window = {};
require('../www/database.js');
const FOOD_DB = global.window.FOOD_DB;

function makeBaseState() {
  return {
    version: 1,
    onboarded: false,
    lang: 'ru',
    theme: 'light',
    activeTab: 'today',
    calMonth: '2026-12',
    chartScale: '30',
    lastManualBackupAt: 1700000000000,
    profile: {
      sex: 'M',
      age: 28,
      height: 178,
      startWeight: 85,
      currentWeight: 85,
      targetWeight: 75,
      startDate: '2026-12-01',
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

test('calcTargets: Mifflin-St Jeor maintenance & deficit math', () => {
  const maint = Core.calcTargets({ sex: 'M', age: 25, height: 180, currentWeight: 80, pal: 1.55, deficitPct: 0, proteinPerKg: 1.8 });
  assert.equal(maint.bmr, 1805);
  assert.equal(maint.tdee, Math.round(1805 * 1.55));
  assert.equal(maint.targetKcal, maint.tdee);
  assert.equal(maint.deficitKcal, 0);
  assert.equal(maint.floorClamped, false);
});

test('calcTargets: deficit cap prevents -20% exceeding -25% on high TDEE', () => {
  const base = { sex: 'M', age: 25, height: 195, currentWeight: 120, pal: 1.9, proteinPerKg: 1.8 };
  const d15 = Core.calcTargets({ ...base, deficitPct: 15 });
  const d20 = Core.calcTargets({ ...base, deficitPct: 20 });
  const d25 = Core.calcTargets({ ...base, deficitPct: 25 });
  assert.ok(d20.deficitKcal <= 600, `-20% deficit (${d20.deficitKcal}) must be <= 600`);
  assert.ok(d25.deficitKcal <= 600, `-25% deficit (${d25.deficitKcal}) must be <= 600`);
  assert.ok(d15.targetKcal >= d20.targetKcal, 'targetKcal must be monotonic with deficitPct');
  assert.ok(d20.targetKcal >= d25.targetKcal, 'targetKcal must be monotonic with deficitPct');
});

test('calcTargets: enforces adult-only (18+) deficit protection & safety floors', () => {
  const teen = Core.calcTargets({ sex: 'F', age: 16, height: 165, currentWeight: 60, pal: 1.55, deficitPct: 25 });
  assert.equal(teen.defPct, 0);
  assert.equal(teen.deficitKcal, 0);
  assert.equal(teen.isMinor, true);

  const tinyF = Core.calcTargets({ sex: 'F', age: 50, height: 150, currentWeight: 42, pal: 1.2, deficitPct: 25 });
  assert.equal(tinyF.targetKcal, 1200);
  assert.equal(tinyF.floorClamped, true);

  const tinyM = Core.calcTargets({ sex: 'M', age: 50, height: 160, currentWeight: 50, pal: 1.2, deficitPct: 25 });
  assert.equal(tinyM.targetKcal, 1500);
  assert.equal(tinyM.floorClamped, true);
});

test('calcTargets: survives NaN, Infinity, zero and negative inputs', () => {
  const bad = Core.calcTargets({ sex: 'X', age: Infinity, height: -50, currentWeight: NaN, pal: 0, deficitPct: 999, proteinPerKg: 10 });
  assert.ok(Number.isFinite(bad.targetKcal) && bad.targetKcal >= 1500);
  assert.ok(Number.isFinite(bad.proteinG) && bad.proteinG >= 40);
  assert.ok(Number.isFinite(bad.fatG) && bad.fatG >= 20);
  assert.ok(Number.isFinite(bad.carbG) && bad.carbG >= 0);
});

test('esc & safeImageUrl: blocks XSS and SVG data URLs', () => {
  assert.equal(Core.esc('<img src="x" onerror=\'alert(1)\'>&'), '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt;&amp;');
  const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  assert.equal(Core.safeImageUrl(validPng), validPng);
  assert.equal(Core.safeImageUrl('" onerror="alert(1)'), '');
  assert.equal(Core.safeImageUrl('javascript:alert(1)'), '');
  assert.equal(Core.safeImageUrl('data:image/svg+xml;base64,PHN2Zy8+'), '');
  assert.equal(Core.safeImageUrl('https://evil.example/tracker.png'), '');
});

test('mergeState & sanitizers: blocks prototype pollution and invalid backup payloads', () => {
  const malicious = JSON.parse(`{
    "lang": "fr",
    "theme": "rainbow",
    "onboarded": true,
    "__proto__": {"polluted": true},
    "profile": {"sex": "M", "age": 5, "height": 999, "currentWeight": 82.45, "deficitPct": -20, "proteinPerKg": 9},
    "weights": {"2026-12-01": 82.44, "2026-12-02": "Infinity", "bad-date": 80, "2026-12-03": 500},
    "days": {
      "2026-12-01": {
        "mealTimes": {"breakfast": "09:15", "lunch": "bad"},
        "items": [
          {"meal": "breakfast", "grams": 150, "kcal100": 200, "p100": 20, "f100": 5, "c100": 15, "ru": "Тест", "en": "Test"},
          {"meal": "hacked", "grams": 100, "kcal100": 100},
          {"meal": "lunch", "grams": 999999, "kcal100": 100},
          {"meal": "lunch", "grams": -10, "kcal100": 100}
        ]
      }
    },
    "customFoods": [
      {"id": "c1", "mode": "exact", "ru": "Хлеб", "en": "Bread", "kcal": -50, "p": 8, "f": 1, "c": 45},
      {"id": "__proto__", "ru": "bad"}
    ]
  }`);
  const merged = Core.mergeState(malicious, makeBaseState());
  assert.equal(({}).polluted, undefined);
  assert.equal(merged.lang, 'ru');
  assert.equal(merged.theme, 'light');
  assert.equal(merged.profile.age, 18);
  assert.equal(merged.profile.height, 240);
  assert.equal(merged.profile.currentWeight, 82.5);
  assert.equal(merged.profile.deficitPct, 0);
  assert.equal(merged.profile.proteinPerKg, 2.2);
  assert.deepEqual(Object.keys(merged.weights), ['2026-12-01']);
  assert.equal(merged.days['2026-12-01'].mealTimes.breakfast, '09:15');
  assert.equal(merged.days['2026-12-01'].mealTimes.lunch, '13:30');
  assert.equal(merged.days['2026-12-01'].items.length, 1);
  assert.equal(merged.customFoods.length, 1);
  assert.equal(merged.customFoods[0].kcal, 0);
});

test('sanitizePhotos: accepts only valid slots and safe image data URLs', () => {
  const validJpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const cleaned = Core.sanitizePhotos({
    start: { id: 'start', dataUrl: validJpg, weight: 85.2, date: '2026-12-01', savedAt: 100 },
    mid: { id: 'mid', dataUrl: '" onerror="alert(1)', weight: 80, date: '2026-12-05' },
    evil: { id: 'evil', dataUrl: validJpg, weight: 80, date: '2026-12-05' }
  });
  assert.deepEqual(Object.keys(cleaned), ['start']);
  assert.equal(cleaned.start.dataUrl, validJpg);
});

test('sumDayMacros & getDayStatus: kcal color bands and protein gold star', () => {
  const days = {
    '2026-12-10': { items: [{ meal: 'lunch', grams: 500, kcal100: 400, p100: 30, f100: 10, c100: 40 }] }
  };
  const status = Core.getDayStatus(days, '2026-12-10', { targetKcal: 2000, proteinG: 140 });
  assert.equal(status.status, 'green');
  assert.equal(status.star, true);
  assert.equal(status.sum.kcal, 2000);
  assert.equal(status.sum.p, 150);

  const low = Core.getDayStatus(days, '2026-12-10', { targetKcal: 2600, proteinG: 160 });
  assert.equal(low.status, 'blue');
  assert.equal(low.star, false);

  const high = Core.getDayStatus(days, '2026-12-10', { targetKcal: 1800, proteinG: 140 });
  assert.equal(high.status, 'red');
  assert.equal(high.star, true);
});

test('computeWeightSeries: rolling 7-day average handles missing days accurately', () => {
  const series = Core.computeWeightSeries({
    '2026-12-01': 84.0,
    '2026-12-04': 82.0,
    '2026-12-07': 81.0,
    '2026-12-12': 80.0
  }, 'all');
  assert.equal(series.length, 4);
  assert.equal(series[0].avg7, 84.0);
  assert.equal(series[1].avg7, 83.0); // (84 + 82) / 2
  assert.equal(series[2].avg7, 82.3); // (84 + 82 + 81) / 3
  assert.equal(series[3].avg7, 80.5); // only Dec 7 & Dec 12 within 7-day window
});

test('database.js integrity: no duplicate IDs, valid finite non-negative macros & portions', () => {
  assert.ok(Array.isArray(FOOD_DB) && FOOD_DB.length >= 600);
  const seen = new Set();
  for (const item of FOOD_DB) {
    assert.ok(item.id && !seen.has(item.id), `duplicate or empty id: ${item.id}`);
    seen.add(item.id);
    assert.ok(item.ru && item.en, `missing localized name for ${item.id}`);
    for (const field of ['kcal', 'p', 'f', 'c']) {
      assert.ok(typeof item[field] === 'number' && Number.isFinite(item[field]) && item[field] >= 0, `bad ${field} on ${item.id}`);
    }
    if (item.mode === 'dish') {
      assert.ok(Array.isArray(item.portions) && item.portions.length > 0, `missing portions on ${item.id}`);
      for (const p of item.portions) {
        assert.ok(p.ru && p.en && typeof p.g === 'number' && p.g > 0, `bad portion on ${item.id}`);
      }
    }
  }
});

test('portions.js integrity: zero orphan IDs, valid weights, steps & quick counts', () => {
  const { FOOD_UNITS, attachFoodUnits } = require('../www/portions.js');
  const idSet = new Set(FOOD_DB.map(x => x.id));
  const keys = Object.keys(FOOD_UNITS);
  assert.ok(keys.length >= 300, `expected >= 300 mapped foods, got ${keys.length}`);
  for (const id of keys) {
    assert.ok(idSet.has(id), `orphan ID in portions.js: ${id}`);
    const list = FOOD_UNITS[id];
    assert.ok(Array.isArray(list) && list.length > 0, `empty units for ${id}`);
    for (const u of list) {
      assert.ok(u.ru && u.en && u.shortRu && u.shortEn, `missing unit labels on ${id}`);
      assert.ok(typeof u.g === 'number' && Number.isFinite(u.g) && u.g > 0 && u.g <= 2000, `bad unit grams on ${id}: ${u.g}`);
      assert.ok(typeof u.step === 'number' && u.step > 0, `bad unit step on ${id}`);
      assert.ok(Array.isArray(u.quick) && u.quick.length > 0, `bad quick list on ${id}`);
    }
  }
  const copy = FOOD_DB.map(x => ({ ...x }));
  attachFoodUnits(copy, FOOD_UNITS);
  const egg = copy.find(x => x.id === 'egg_boiled');
  assert.ok(egg && Array.isArray(egg.units) && egg.units[0].g === 55);
});

test('smart search: normalizes ё->е, matches multi-word reversed queries and ranks prefixes first', () => {
  const beet = { id: 'beet_raw', ru: 'Свёкла (сырая)', en: 'Beetroot (raw)', units: [{ g: 130 }] };
  const chicken = { id: 'chicken_breast_boiled', ru: 'Куриная грудка (вареная)', en: 'Chicken breast (boiled)', units: [{ g: 140 }] };
  assert.equal(Core.matchesFoodQuery(beet, 'свекла'), true);
  assert.equal(Core.matchesFoodQuery(chicken, 'вареная куриная'), true);
  assert.equal(Core.matchesFoodQuery(chicken, 'курица вар'), true);
  assert.equal(Core.matchesFoodQuery(chicken, 'boiled chicken'), true);
  assert.equal(Core.matchesFoodQuery(chicken, 'яйцо'), false);
  const sExact = Core.scoreFoodMatch(beet, 'свекла', 'ru', false, -1);
  const sMid = Core.scoreFoodMatch({ id: 'x', ru: 'Салат со свеклой', en: 'Salad', units: [] }, 'свекла', 'ru', false, -1);
  assert.ok(sExact > sMid, 'prefix match should outrank mid-string match');
});

test('unit label & approx conversion formatting', () => {
  const eggU = { ru: '1 шт (С1)', en: '1 egg (M)', shortRu: 'шт', shortEn: 'pc', g: 55 };
  assert.equal(Core.formatUnitLabel(3, eggU, 'ru'), '3 шт (~165 г)');
  assert.equal(Core.formatUnitLabel(2, eggU, 'en'), '2 pc (~110 g)');
  assert.equal(Core.formatApproxUnits(165, eggU, 'ru'), '3 шт');
  const oilU = { ru: 'ст. л.', en: 'tbsp', shortRu: 'ст. л.', shortEn: 'tbsp', g: 14 };
  assert.equal(Core.formatUnitLabel(1.5, oilU, 'ru'), '1.5 ст. л. (~21 г)');
});

test('sanitizeCustomFoods preserves valid custom units and drops invalid ones', () => {
  const cleaned = Core.sanitizeCustomFoods([
    {
      id: 'c_bar', mode: 'exact', ru: 'Батончик', en: 'Bar', kcal: 350, p: 30, f: 12, c: 25,
      units: [{ ru: '1 шт', en: '1 pc', shortRu: 'шт', shortEn: 'pc', g: 60, step: 1, quick: [1, 2, 3] }]
    },
    {
      id: 'c_bad_u', mode: 'exact', ru: 'Плохой', en: 'Bad', kcal: 100, p: 1, f: 1, c: 1,
      units: [{ g: -10 }, { g: Infinity }]
    }
  ]);
  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].units[0].g, 60);
  assert.equal(cleaned[1].units, undefined);
});
