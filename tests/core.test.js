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
  assert.equal(merged.profile.age, 16); // clamped to MIN_AGE=16, never rewritten to 18
  assert.equal(merged.profile.height, 240);
  assert.equal(merged.profile.currentWeight, 82.45);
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
  assert.equal(series[2].avg7, 82.33); // (84 + 82 + 81) / 3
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
      if (field !== 'kcal') assert.ok(item[field] <= 100, `macro > 100g on ${item.id}: ${field}=${item[field]}`);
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

test('historical day target snapshots keep past days honest after goal changes', () => {
  const days = Core.sanitizeDays({
    '2026-12-01': {
      items: [{ meal: 'lunch', grams: 500, kcal100: 400, p100: 30, f100: 10, c100: 40 }],
      targets: { targetKcal: 2000, proteinG: 140 }
    },
    '2026-12-02': {
      items: [{ meal: 'lunch', grams: 500, kcal100: 400, p100: 30, f100: 10, c100: 40 }],
      targets: { targetKcal: 100, proteinG: 9999 } // invalid, must be dropped
    }
  });
  assert.deepEqual(days['2026-12-01'].targets, { targetKcal: 2000, proteinG: 140 });
  assert.equal(days['2026-12-02'].targets, undefined);

  // Today's target dropped to 1600 kcal -> Dec 1 stays GREEN against its 2000 kcal snapshot!
  const dec1 = Core.getDayStatus(days, '2026-12-01', { targetKcal: 1600, proteinG: 180 });
  assert.equal(dec1.status, 'green');
  assert.equal(dec1.star, true);
  assert.equal(dec1.targets.targetKcal, 2000);

  // Dec 2 has no snapshot -> falls back to current 1600 kcal -> RED
  const dec2 = Core.getDayStatus(days, '2026-12-02', { targetKcal: 1600, proteinG: 180 });
  assert.equal(dec2.status, 'red');
  assert.equal(dec2.star, false);
});

test('computeWeightPace: calculates trend rate kg/wk and ETA weeks', () => {
  assert.equal(Core.computeWeightPace({ '2026-12-01': 85 }, 75), null);
  const pace = Core.computeWeightPace({
    '2026-12-01': 85.0,
    '2026-12-08': 84.5,
    '2026-12-15': 83.8,
    '2026-12-22': 83.0
  }, 78.0);
  assert.ok(pace !== null);
  assert.ok(pace.ratePerWeek < -0.3 && pace.ratePerWeek > -1.5, `unexpected rate: ${pace.ratePerWeek}`);
  assert.ok(pace.etaWeeks >= 1 && pace.etaWeeks <= 30, `unexpected eta: ${pace.etaWeeks}`);
});

test('computeRecipeMacros: computes raw total, cooked weight override and per-100g', () => {
  const rm = Core.computeRecipeMacros([
    { grams: 165, kcal100: 155, p100: 12.6, f100: 10.6, c100: 1.1 }, // 3 eggs
    { grams: 50, kcal100: 52, p100: 2.9, f100: 2.5, c100: 4.7 },     // milk
    { grams: 30, kcal100: 360, p100: 25, f100: 28, c100: 0 }         // cheese
  ], 220); // water evaporated from 245g -> 220g
  assert.equal(rm.rawGrams, 245);
  assert.equal(rm.finalGrams, 220);
  assert.equal(rm.total.kcal, 390);
  assert.equal(rm.per100.kcal, Math.round(390 * 100 / 220));
});

test('sanitizeCustomFoods preserves recipe ingredients cleanly', () => {
  const cleaned = Core.sanitizeCustomFoods([{
    id: 'rcp_1', mode: 'dish', ru: 'Омлет', en: 'Omelet', kcal: 177, p: 13.5, f: 12.3, c: 1.9,
    portions: [{ ru: '1 порция (~220г)', en: '1 serving (~220g)', g: 220 }],
    ingredients: [
      { id: 'egg_raw', ru: 'Яйцо', en: 'Egg', grams: 165 },
      { id: 'bad', grams: -5 }
    ]
  }]);
  assert.equal(cleaned[0].ingredients.length, 1);
  assert.equal(cleaned[0].ingredients[0].grams, 165);
});

test('round2 & fmtW preserve smart-scale 0.01 kg precision (e.g. 77.65 kg)', () => {
  assert.equal(Core.round2(77.65), 77.65);
  assert.equal(Core.fmtW(77.65), '77.65');
  assert.equal(Core.fmtW(77.70), '77.7');
  assert.equal(Core.fmtW(78.00), '78');
  const w = Core.sanitizeWeights({ '2026-12-19': '77,65', '2026-12-18': 79.0 });
  assert.equal(w['2026-12-19'], 77.65);
  assert.equal(w['2026-12-18'], 79);
  const s = Core.computeWeightSeries(w, 'all');
  assert.equal(s[1].w, 77.65);
  assert.equal(s[1].avg7, 78.33); // (79 + 77.65) / 2 = 78.325 -> 78.33
});

test('v1.1.2 regression: ages 16-17 stay preserved through mergeState and permanently lock deficitPct=0', () => {
  for (const minorAge of [16, 17]) {
    const merged = Core.mergeState({
      ...makeBaseState(),
      profile: { ...makeBaseState().profile, age: minorAge, deficitPct: 25 }
    }, makeBaseState());
    assert.equal(merged.profile.age, minorAge);
    assert.equal(merged.profile.deficitPct, 0);
    const tg = Core.calcTargets(merged.profile);
    assert.equal(tg.isMinor, true);
    assert.equal(tg.defPct, 0);
    assert.equal(tg.deficitKcal, 0);
  }
  const adult = Core.mergeState({
    ...makeBaseState(),
    profile: { ...makeBaseState().profile, age: 18, deficitPct: 20 }
  }, makeBaseState());
  assert.equal(adult.profile.age, 18);
  assert.equal(adult.profile.deficitPct, 20);
  assert.equal(Core.calcTargets(adult.profile).isMinor, false);
});

test('v1.1.2 regression: isValidDateISO and isValidTime reject impossible calendar dates & times', () => {
  assert.equal(Core.isValidDateISO('2026-12-20'), true);
  assert.equal(Core.isValidDateISO('2024-02-29'), true);
  assert.equal(Core.isValidDateISO('2026-02-29'), false);
  assert.equal(Core.isValidDateISO('2026-99-99'), false);
  assert.equal(Core.isValidDateISO('2026-00-10'), false);
  assert.equal(Core.isValidTime('00:00'), true);
  assert.equal(Core.isValidTime('23:59'), true);
  assert.equal(Core.isValidTime('24:00'), false);
  assert.equal(Core.isValidTime('99:99'), false);

  const w = Core.sanitizeWeights({ '2026-99-99': 80, '2026-02-31': 81, '2026-12-01': 82 });
  assert.deepEqual(Object.keys(w), ['2026-12-01']);
  const series = Core.computeWeightSeries(w, 'all');
  assert.ok(Number.isFinite(series[0].ts) && Number.isFinite(series[0].avg7));

  const d = Core.sanitizeDays({
    '2026-12-01': {
      mealTimes: { breakfast: '99:99', lunch: '13:15' },
      items: [{ meal: 'lunch', grams: 100, time: '25:00', kcal100: 150, p100: 10, f100: 5, c100: 15 }]
    }
  });
  assert.equal(d['2026-12-01'].mealTimes.breakfast, '08:30');
  assert.equal(d['2026-12-01'].mealTimes.lunch, '13:15');
  assert.equal(d['2026-12-01'].items[0].time, '12:00');
});

test('v1.1.2 regression: physical macro & kcal limits (<=100g / <=900 kcal per 100g)', () => {
  const item = Core.sanitizeFoodItem({ meal: 'lunch', grams: 100, kcal100: 999, p100: 999, f100: 999, c100: 999 });
  assert.equal(item.kcal100, 900);
  assert.equal(item.p100, 100);
  assert.equal(item.f100, 100);
  assert.equal(item.c100, 100);

  const rm = Core.computeRecipeMacros([{ grams: 500, kcal100: 884, p100: 0, f100: 100, c100: 0 }], 10);
  assert.equal(rm.per100.kcal, 900);
  assert.equal(rm.per100.f, 100);

  assert.ok(Core.MAX_PHOTO_DATA_URL_BYTES * 3 < Core.MAX_BACKUP_BYTES);
});

test('v1.1.2 regression: compileFoodQuery matches matchesFoodQuery identically', () => {
  const sample = [
    { id: '1', ru: 'Куриная грудка', en: 'Chicken breast' },
    { id: '2', ru: 'Свёкла вареная', en: 'Boiled beetroot' },
    { id: '3', ru: 'Овсянка сухая', en: 'Dry oats' }
  ];
  for (const q of ['курица', 'свекла', 'chicken', 'вареная', '']) {
    const fn = Core.compileFoodQuery(q);
    for (const it of sample) {
      assert.equal(fn ? fn(it) : true, Core.matchesFoodQuery(it, q));
    }
  }
});

test('v1.2.0 charts: computeTimeAxisX spaces gaps proportionally to real time', () => {
  const { computeTimeAxisX } = require('../www/js/charts.js');
  const series = [
    { ts: Date.UTC(2026, 11, 1) },
    { ts: Date.UTC(2026, 11, 2) },
    { ts: Date.UTC(2026, 11, 11) }
  ];
  const xs = computeTimeAxisX(series, 0, 100);
  assert.equal(xs[0], 0);
  assert.equal(xs[1], 10); // 1 day out of 10 = 10%
  assert.equal(xs[2], 100);
});

test('red-team regression: decimal age 17.6, invalid age fail-closed, minor day.targets clamp', () => {
  const base = makeBaseState();
  const p = Core.sanitizeProfile({ age: 17.6, deficitPct: 25 }, base.profile);
  assert.equal(p.age, 17, 'age 17.6 must floor to 17, never round up to 18');
  assert.equal(p.deficitPct, 0);

  assert.equal(Core.calcTargets({ age: NaN, deficitPct: 25 }).defPct, 0);
  assert.equal(Core.calcTargets({ age: 0, deficitPct: 25 }).defPct, 0);
  assert.equal(Core.calcTargets({ age: '', deficitPct: 25 }).defPct, 0);
  assert.equal(Core.calcTargets({ age: -5, deficitPct: 25 }).defPct, 0);

  const imported = Core.mergeState({
    profile: { age: 16, sex: 'F', height: 165, currentWeight: 55, deficitPct: 25 },
    days: {
      '2026-12-20': {
        targets: { targetKcal: 800, proteinG: 200 },
        items: [{ meal: 'lunch', grams: 200, kcal100: 400, p100: 20, f100: 10, c100: 50 }]
      }
    }
  }, base);
  const maint = Core.calcTargets(imported.profile);
  assert.ok(imported.days['2026-12-20'].targets.targetKcal >= maint.targetKcal, 'minor day.targets must not bypass maintenance floor');
  assert.equal(Core.getDayStatus(imported.days, '2026-12-20', maint).status, 'blue');
});

test('red-team regression: FOOD_DB id collision, ingredient macro snapshots, calMonth, parseNum, checkJsonDepth', () => {
  const reserved = new Set(['egg_boiled']);
  const cf = Core.sanitizeCustomFoods([
    { id: 'egg_boiled', mode: 'exact', ru: 'Fake', kcal: 900, p: 0, f: 0, c: 0 },
    { id: 'custom_r1', mode: 'dish', ru: 'Soup', kcal: 100, p: 5, f: 2, c: 10,
      ingredients: [{ id: 'del_cf', ru: 'X', en: 'X', grams: 100, kcal100: 400, p100: 80, f100: 5, c100: 8 }] }
  ], reserved);
  assert.equal(cf.length, 1);
  assert.equal(cf[0].ingredients[0].kcal100, 400);
  assert.equal(cf[0].ingredients[0].p100, 80);

  assert.equal(Core.isValidCalMonth('2026-12'), true);
  assert.equal(Core.isValidCalMonth('2026-99'), false);
  assert.equal(Number.isNaN(Core.parseNum([25])), true);
  assert.equal(Core.checkJsonDepth('{"a":{"b":1}}', 10), true);
  assert.equal(Core.checkJsonDepth('['.repeat(50) + ']'.repeat(50), 32), false);

  const extreme = Core.calcTargets({ age: 16, sex: 'F', height: 120, currentWeight: 30, targetWeight: 350, pal: 1.2, deficitPct: 0, proteinPerKg: 2.2, useTargetForProtein: true });
  assert.ok(extreme.pBase <= 45, `extreme pBase must be bounded, got ${extreme.pBase}`);
});

test('wave2 regression: sanitizeFoodItem assigns unique UIDs across rapid batch', () => {
  const uids = new Set();
  for (let i = 0; i < 200; i++) {
    const it = Core.sanitizeFoodItem({ meal: 'lunch', grams: 100, kcal100: 100 });
    uids.add(it.uid);
  }
  assert.equal(uids.size, 200);
});


test('v1.2.2 regression: sanitizeProfile explicit invalid age fails closed & sanitizeDays deduplicates UIDs', () => {
  const base = makeBaseState();
  for (const badAge of [0, -5, 'abc', '', null]) {
    const p = Core.sanitizeProfile({ age: badAge, deficitPct: 35 }, base.profile);
    assert.equal(p.age, Core.MIN_AGE, `explicit invalid age=${JSON.stringify(badAge)} must fail closed to MIN_AGE`);
    assert.equal(p.deficitPct, 0, `explicit invalid age=${JSON.stringify(badAge)} must lock deficitPct=0`);
  }
  const omitted = Core.sanitizeProfile({ height: 180 }, base.profile);
  assert.equal(omitted.age, base.profile.age, 'omitted age key keeps baseProfile.age');

  const d = Core.sanitizeDays({
    '2026-12-01': {
      items: [
        { uid: 'dup_1', meal: 'lunch', grams: 100, kcal100: 130 },
        { uid: 'dup_1', meal: 'lunch', grams: 50, kcal100: 155 },
        { uid: 'dup_1', meal: 'dinner', grams: 80, kcal100: 200 }
      ]
    }
  });
  const uids = d['2026-12-01'].items.map(x => x.uid);
  assert.equal(new Set(uids).size, 3, 'duplicate UIDs within a day must be deduplicated');
});

test('v1.2.4 audit regression: sanitizeDays keeps newest 5000 days, extreme BJU preserves fat/carbs, sparse pace returns null', () => {
  const bigDays = {};
  for (let i = 0; i < 5005; i++) {
    const dt = new Date(Date.UTC(2010, 0, 1 + i));
    const iso = dt.toISOString().slice(0, 10);
    bigDays[iso] = { items: [{ meal: 'lunch', grams: 100, kcal100: 100, p100: 10, f100: 2, c100: 10 }] };
  }
  const san = Core.sanitizeDays(bigDays);
  assert.equal(Object.keys(san).length, Core.MAX_DAYS);
  assert.ok(san['2023-09-14'], 'newest day must be kept when >5000 days');
  assert.equal(san['2010-01-01'], undefined, 'oldest excess days must be trimmed first');

  const ext = Core.calcTargets({ sex: 'F', age: 80, height: 140, currentWeight: 120, targetWeight: 60, pal: 1.1, deficitPct: 35, proteinPerKg: 2.2 });
  assert.ok(ext.fatG >= 35, `fatG (${ext.fatG}) must not crash to 20g on heavy profile`);
  assert.ok(ext.carbG > 0, `carbG (${ext.carbG}) must not crash to 0g`);

  assert.equal(Core.computeWeightPace({ '2024-01-01': 90, '2026-12-20': 75 }, 70), null, 'multi-year gap must not compute fake 30-day pace');
});
