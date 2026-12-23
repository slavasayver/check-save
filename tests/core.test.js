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

test('v1.3.0: proteinPerKg allows 0.8..2.2 g/kg for older adults and casual dieters', () => {
  const base = { sex: 'M', age: 68, height: 175, startWeight: 75, currentWeight: 75, targetWeight: 75, startDate: '2026-12-01', pal: 1.2, deficitPct: 0, proteinPerKg: 1.0, useTargetForProtein: false };
  const s = Core.sanitizeProfile({ ...base, proteinPerKg: 1.0 }, base);
  assert.equal(s.proteinPerKg, 1.0);
  const low = Core.sanitizeProfile({ ...base, proteinPerKg: 0.4 }, base);
  assert.equal(low.proteinPerKg, 0.8);
  const tg = Core.calcTargets(s);
  assert.equal(tg.proteinG, 75);
  assert.equal(tg.minSafe, 1500);
});

test('v1.3.0: deficit-aware getDayStatus respects minSafe and 70% floor on adult deficit', () => {
  const days = {
    '2026-12-17': { targets: { targetKcal: 2257, proteinG: 140, deficitPct: 20, minSafe: 1500, isMinor: false }, items: [{ meal: 'lunch', grams: 100, kcal100: 700, p100: 40, f100: 20, c100: 60 }, { meal: 'dinner', grams: 100, kcal100: 1000, p100: 50, f100: 30, c100: 90 }] },
    '2026-12-22': { targets: { targetKcal: 2257, proteinG: 140, deficitPct: 20, minSafe: 1500, isMinor: false }, items: [{ meal: 'lunch', grams: 100, kcal100: 778, p100: 37, f100: 32, c100: 86 }] }
  };
  const okDay = Core.getDayStatus(days, '2026-12-17');
  assert.equal(okDay.status, 'green');
  assert.equal(okDay.star, false, 'star must depend only on protein');
  assert.equal(okDay.lowerKcal, 1657);
  const lowDay = Core.getDayStatus(days, '2026-12-22');
  assert.equal(lowDay.status, 'blue');
  const maintBounds = Core.computeDayBounds({ targetKcal: 2000, deficitPct: 0, minSafe: 1500, isMinor: false });
  assert.equal(maintBounds.lowerKcal, 1700);
  const minorBounds = Core.computeDayBounds({ targetKcal: 2000, deficitPct: 20, minSafe: 1500, isMinor: true });
  assert.equal(minorBounds.lowerKcal, 1700);
  const clampedBounds = Core.computeDayBounds({ targetKcal: 1200, deficitPct: 20, minSafe: 1200, isMinor: false });
  assert.equal(clampedBounds.lowerKcal, 1020);
});

test('v1.3.0: computeWeightPace & computeAdaptiveTDEE require >=14 days and ignore today', () => {
  const shortW = { '2026-12-17': 78.8, '2026-12-19': 77.7, '2026-12-21': 78.3, '2026-12-23': 77.65 };
  assert.equal(Core.computeWeightPace(shortW, 70), null, '6 days must not produce fake pace/ETA');
  const prof = { sex: 'M', age: 25, height: 180, currentWeight: 78, targetWeight: 72, pal: 1.55, deficitPct: 20, proteinPerKg: 1.6 };
  const notReady = Core.computeAdaptiveTDEE(shortW, {}, prof, new Date('2026-12-23T12:00:00'));
  assert.equal(notReady.ready, false);

  const w = {};
  const d = {};
  for (let i = 0; i < 20; i++) {
    const dt = new Date(Date.UTC(2026, 11, 1 + i));
    const iso = dt.toISOString().slice(0, 10);
    w[iso] = Number((80 - i * 0.0714).toFixed(2));
    d[iso] = { items: [{ meal: 'lunch', grams: 100, kcal100: 1800, p100: 100, f100: 50, c100: 100 }] };
  }
  const ad = Core.computeAdaptiveTDEE(w, d, prof, new Date('2026-12-21T12:00:00'));
  assert.equal(ad.ready, true);
  assert.ok(Math.abs(ad.estimatedTdee - 2350) < 40, `expected ~2350, got ${ad.estimatedTdee}`);
  assert.ok(ad.impliedPal >= 1.2 && ad.impliedPal <= 1.5, `unexpected impliedPal: ${ad.impliedPal}`);
});

test('v1.3.0: sumDayMacros rounds once per day to prevent drift', () => {
  const days = {
    '2026-12-10': {
      items: Array.from({ length: 10 }, () => ({ meal: 'snacks', grams: 10, kcal100: 104, p100: 1, f100: 1, c100: 1 }))
    }
  };
  assert.equal(Core.sumDayMacros(days, '2026-12-10').kcal, 104);
});

test('v1.3.0: fuzzy typo tolerance, RU slang, and exact-over-dish search ranking', () => {
  const items = [
    { id: 'c_dish', mode: 'dish', ru: 'Курица карри с рисом', en: 'Chicken curry', kcal: 148, p: 10, f: 5, c: 15 },
    { id: 'c_breast', mode: 'exact', ru: 'Куриная грудка б/к (сырая)', en: 'Chicken breast', kcal: 120, p: 23, f: 2, c: 0 },
    { id: 'kuraga', mode: 'exact', ru: 'Курага', en: 'Dried apricot', kcal: 241, p: 5, f: 0, c: 51 },
    { id: 'buck', mode: 'exact', ru: 'Гречка вареная на воде', en: 'Boiled buckwheat', kcal: 101, p: 3.7, f: 1, c: 20 },
    { id: 'milk', mode: 'exact', ru: 'Молоко 2.5%', en: 'Milk 2.5%', kcal: 54, p: 2.9, f: 2.5, c: 4.8 },
    { id: 'shav', mode: 'dish', ru: 'Шаурма классическая с курицей', en: 'Classic chicken shawarma', kcal: 198, p: 11, f: 8, c: 20 }
  ];
  assert.ok(Core.matchesFoodQuery(items[3], 'гречька'));
  assert.ok(Core.matchesFoodQuery(items[4], 'малоко'));
  assert.ok(Core.matchesFoodQuery(items[5], 'шавуха'));
  assert.ok(Core.matchesFoodQuery(items[1], 'кура'));
  assert.ok(Core.scoreFoodMatch(items[1], 'курица', 'ru') > Core.scoreFoodMatch(items[0], 'курица', 'ru'));
  assert.ok(Core.scoreFoodMatch(items[1], 'кура', 'ru') > Core.scoreFoodMatch(items[2], 'кура', 'ru'));
});

test('v1.3.0 review fix: minor mergeState resets deficitPct/isMinor and legacy targets stay maintenance', () => {
  const base = { version: 1, onboarded: true, lang: 'ru', theme: 'light', activeTab: 'today', calMonth: '2026-12', chartScale: '30', lastManualBackupAt: 1, profile: { sex: 'M', age: 16, height: 175, startWeight: 70, currentWeight: 70, targetWeight: 70, startDate: '2026-12-01', pal: 1.55, deficitPct: 0, proteinPerKg: 1.6, useTargetForProtein: false }, weights: {}, days: {}, customFoods: [], favorites: [], recent: [], prompts: {} };
  const imp = Core.mergeState({
    ...base,
    days: { '2026-12-10': { targets: { targetKcal: 1500, proteinG: 120, deficitPct: 25, isMinor: false }, items: [{ meal: 'lunch', grams: 100, kcal100: 1900, p100: 120, f100: 50, c100: 150 }] } }
  }, base);
  assert.equal(imp.days['2026-12-10'].targets.deficitPct, 0);
  assert.equal(imp.days['2026-12-10'].targets.isMinor, true);
  assert.equal(Core.getDayStatus(imp.days, '2026-12-10').status, 'blue');

  const legacyDays = { '2026-12-05': { targets: { targetKcal: 2000, proteinG: 120 }, items: [{ meal: 'lunch', grams: 100, kcal100: 1550, p100: 100, f100: 50, c100: 150 }] } };
  const adultDefFb = { targetKcal: 2000, proteinG: 120, defPct: 20, minSafe: 1500, isMinor: false };
  assert.equal(Core.getDayStatus(legacyDays, '2026-12-05', adultDefFb).status, 'blue', 'legacy day without deficitPct must not inherit current deficit');
});

test('v1.3.0 review fix: computeAdaptiveTDEE [startISO, endISO), staleness, water spike robustness & lopsided pace', () => {
  const prof = { sex: 'M', age: 25, height: 180, currentWeight: 80, targetWeight: 72, pal: 1.55, deficitPct: 20, proteinPerKg: 1.6 };
  const w = {}, d = {};
  for (let i = 0; i < 20; i++) {
    const iso = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
    w[iso] = Number((80 - i * 0.05).toFixed(2));
    d[iso] = { items: [{ meal: 'lunch', grams: 100, kcal100: 2000, p100: 120, f100: 60, c100: 200 }] };
  }
  // 5000 kcal on endISO (Dec 20) MUST NOT affect avgIntake!
  d['2026-12-20'] = { items: [{ meal: 'lunch', grams: 100, kcal100: 5000, p100: 100, f100: 100, c100: 500 }] };
  // Single +1.6 kg water spike on Dec 15 MUST NOT destroy Theil-Sen slope!
  w['2026-12-15'] = 80.9;
  const ad = Core.computeAdaptiveTDEE(w, d, prof, new Date('2026-12-22T12:00:00'));
  assert.equal(ad.ready, true);
  assert.equal(ad.avgIntake, 2000, 'endISO intake must be excluded');
  assert.ok(ad.estimatedTdee > 2200 && ad.estimatedTdee < 2550, `water spike broke robust slope: ${ad.estimatedTdee}`);

  // Stale data (> 21 days old)
  const stale = Core.computeAdaptiveTDEE(w, d, prof, new Date('2027-02-15T12:00:00'));
  assert.equal(stale.ready, false);
  assert.equal(stale.reason, 'stale');

  // Lopsided cluster (3 points days 1-3, 1 outlier day 15) must return null pace
  assert.equal(Core.computeWeightPace({ '2026-12-01': 80, '2026-12-02': 80, '2026-12-03': 80, '2026-12-16': 82 }, 72), null);
});

test('v1.3.0 review fix: MIN_WEIGHT=25, deficitCapped flag, and short alias false positives', () => {
  const tg25 = Core.calcTargets({ sex: 'F', age: 25, height: 140, currentWeight: 25, pal: 1.2, deficitPct: 0, proteinPerKg: 1.6 });
  assert.equal(tg25.bmi, 12.8);
  const capped = Core.calcTargets({ sex: 'M', age: 25, height: 200, currentWeight: 130, pal: 1.9, deficitPct: 35, proteinPerKg: 1.6 });
  assert.equal(capped.deficitCapped, true);
  assert.ok(capped.effectiveDefPct < 20);
  assert.equal(Core.matchesFoodQuery({ ru: 'Филе куриное сырое', en: 'Raw chicken fillet' }, 'сыр'), false);
  assert.equal(Core.matchesFoodQuery({ ru: 'Макароны отварные', en: 'Boiled pasta' }, 'вкусно'), false);
});

test('v1.3.0 rev3: future weigh-in cannot hide stale adaptive TDEE and clustered noise keeps right slope sign', () => {
  const prof = { sex: 'M', age: 25, height: 180, currentWeight: 85, targetWeight: 75, pal: 1.55, deficitPct: 20, proteinPerKg: 1.6 };
  const oldW = {}, oldD = {};
  for (let i = 0; i < 16; i++) {
    const iso = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
    oldW[iso] = Number((85 - i * 0.05).toFixed(2));
    oldD[iso] = { items: [{ meal: 'lunch', grams: 100, kcal100: 2000, p100: 120, f100: 60, c100: 200 }] };
  }
  oldW['2026-06-15'] = 79.0; // accidental future date!
  const staleRes = Core.computeAdaptiveTDEE(oldW, oldD, prof, new Date('2026-06-01T12:00:00'));
  assert.equal(staleRes.ready, false);
  assert.equal(staleRes.reason, 'stale');

  // Clustered week-1 slight water rise + 2 points at days 39-40 (true cut ~ -0.7 kg/wk, TDEE ~2775)
  const cw = {}, cd = {};
  for (let i = 0; i < 10; i++) {
    const iso = new Date(Date.UTC(2026, 4, 1 + i)).toISOString().slice(0, 10);
    cw[iso] = Number((84.8 + i * 0.05).toFixed(2));
  }
  cw['2026-06-09'] = 81.0;
  cw['2026-06-10'] = 80.95;
  for (let i = 0; i < 40; i++) {
    const iso = new Date(Date.UTC(2026, 4, 1 + i)).toISOString().slice(0, 10);
    cd[iso] = { items: [{ meal: 'lunch', grams: 100, kcal100: 2000, p100: 120, f100: 60, c100: 200 }] };
  }
  const ad = Core.computeAdaptiveTDEE(cw, cd, prof, new Date('2026-06-11T12:00:00'));
  assert.equal(ad.ready, true);
  assert.ok(ad.ratePerWeek < -0.3, `clustered week-1 flipped slope sign: ${ad.ratePerWeek}`);
  assert.ok(ad.estimatedTdee > 2400, `clustered TDEE collapsed: ${ad.estimatedTdee}`);
});

test('v1.3.0 rev3: search SHORT_WORD_ONLY bypass closed and long-word prefix typos matched', () => {
  assert.equal(Core.matchesFoodQuery({ ru: 'Курага', en: 'Dried apricot' }, 'кура'), false);
  assert.equal(Core.matchesFoodQuery({ ru: 'Простокваша 2.5%', en: 'Sour milk' }, 'прот'), false);
  assert.equal(Core.matchesFoodQuery({ ru: 'Картофельное пюре', en: 'Mashed potatoes' }, 'картофль'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Сывороточный протеин (WPC 80%)', en: 'Whey protein' }, 'асывороточ'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Сывороточный протеин (WPC 80%)', en: 'Whey protein' }, 'сыворотчный'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Макароны отварные', en: 'Boiled pasta' }, 'амакар'), true);
});

test('v1.3.0 rev4: dx-weighted Theil-Sen keeps right sign on all 3 clustered-bucket repros', () => {
  const prof = { sex: 'M', age: 25, height: 180, currentWeight: 80, targetWeight: 72, pal: 1.55, deficitPct: 20, proteinPerKg: 1.6 };
  // Repro 1: 20 days (d0,d3,d6,d9 rising 80.0->80.6, d19=77.5, d20=77.4 => -2.6 kg real drop)
  const w1 = { '2026-05-01': 80.0, '2026-05-04': 80.2, '2026-05-07': 80.4, '2026-05-10': 80.6, '2026-05-20': 77.5, '2026-05-21': 77.4 };
  const d1 = {};
  for (let i = 0; i < 20; i++) d1[new Date(Date.UTC(2026, 4, 1 + i)).toISOString().slice(0, 10)] = { items: [{ meal: 'lunch', grams: 100, kcal100: 2000, p100: 120, f100: 60, c100: 200 }] };
  const ad1 = Core.computeAdaptiveTDEE(w1, d1, prof, new Date('2026-05-22T12:00:00'));
  assert.equal(ad1.ready, true);
  assert.ok(ad1.ratePerWeek < -0.4, `repro 1 flipped: ${ad1.ratePerWeek}`);
  assert.ok(ad1.rawEstimatedTdee > 2400, `repro 1 TDEE wrong: ${ad1.rawEstimatedTdee}`);

  // Repro 2: 40 days (d0..d23 rising 84.0->84.69, d39=80.5, d40=80.4 => -3.6 kg real drop)
  const w2 = {};
  for (let d = 0; d <= 23; d += 3) w2[new Date(Date.UTC(2026, 4, 1 + d)).toISOString().slice(0, 10)] = Number((84.0 + d * 0.03).toFixed(2));
  w2[new Date(Date.UTC(2026, 4, 40)).toISOString().slice(0, 10)] = 80.5;
  w2[new Date(Date.UTC(2026, 4, 41)).toISOString().slice(0, 10)] = 80.4;
  const d2 = {};
  for (let i = 0; i < 40; i++) d2[new Date(Date.UTC(2026, 4, 1 + i)).toISOString().slice(0, 10)] = { items: [{ meal: 'lunch', grams: 100, kcal100: 2000, p100: 120, f100: 60, c100: 200 }] };
  const ad2 = Core.computeAdaptiveTDEE(w2, d2, prof, new Date('2026-06-12T12:00:00'));
  assert.equal(ad2.ready, true);
  assert.ok(ad2.ratePerWeek < -0.3, `repro 2 flipped: ${ad2.ratePerWeek}`);

  // Repro 3: 14 days (d0=80, d3=80.3, d6=80.6, d13=78.5, d14=78.4 => -1.6 kg real drop)
  const w3 = { '2026-05-01': 80.0, '2026-05-04': 80.3, '2026-05-07': 80.6, '2026-05-14': 78.5, '2026-05-15': 78.4 };
  const p3 = Core.computeWeightPace(w3, 72);
  assert.ok(p3 && p3.ratePerWeek < -0.3, `repro 3 wrong: ${JSON.stringify(p3)}`);
});

test('v1.3.0 rev4: last-letter typo prefilter & strict прот word match', () => {
  assert.equal(Core.matchesFoodQuery({ ru: 'Картофельное пюре', en: 'Mashed potatoes' }, 'картофь'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Макароны отварные', en: 'Boiled pasta' }, 'макап'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Помидор свежий', en: 'Fresh tomato' }, 'помидоя'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Соус помидорный', en: 'Tomato sauce' }, 'помидя'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Шоколад горький', en: 'Dark chocolate' }, 'шоков'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Сывороточный протеин', en: 'Whey protein' }, 'сыворы'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Ягоды протертые', en: 'Mashed berries' }, 'прот'), false);
  assert.equal(Core.matchesFoodQuery({ ru: 'Картофель на противне', en: 'Oven potato' }, 'прот'), false);
});

test('v1.3.0 rev5: dx-weighted pairwise Theil-Sen resists +2kg final-day water spikes AND early clusters', () => {
  const prof = { sex: 'M', age: 25, height: 180, currentWeight: 80, targetWeight: 72, pal: 1.55, deficitPct: 20, proteinPerKg: 1.6 };
  const mkDays = n => {
    const d = {};
    for (let i = 0; i < n; i++) d[new Date(Date.UTC(2026, 4, 1 + i)).toISOString().slice(0, 10)] = { items: [{ meal: 'lunch', grams: 100, kcal100: 2000, p100: 120, f100: 60, c100: 200 }] };
    return d;
  };
  // 14d every 2 days, true -0.50 kg/wk, +2kg spike on day 14
  const w14 = {};
  for (let d = 0; d <= 14; d += 2) w14[new Date(Date.UTC(2026, 4, 1 + d)).toISOString().slice(0, 10)] = Number((80 - (0.5 / 7) * d + (d === 14 ? 2.0 : 0)).toFixed(2));
  const p14 = Core.computeWeightPace(w14, 72);
  assert.ok(p14 && p14.ratePerWeek < -0.35, `14d +2kg spike flipped: ${JSON.stringify(p14)}`);
  const ad14 = Core.computeAdaptiveTDEE(w14, mkDays(15), prof, new Date('2026-05-16T12:00:00'));
  assert.equal(ad14.ready, true);
  assert.ok(Math.abs(ad14.estimatedTdee - 2550) < 60, `unexpected ad14 TDEE: ${ad14.estimatedTdee}`);

  // 28d with gap (0,3,6,9,12,15,18, 28 +2kg spike)
  const w28 = {};
  for (const d of [0, 3, 6, 9, 12, 15, 18, 28]) w28[new Date(Date.UTC(2026, 4, 1 + d)).toISOString().slice(0, 10)] = Number((82 - (0.5 / 7) * d + (d === 28 ? 2.0 : 0)).toFixed(2));
  const p28 = Core.computeWeightPace(w28, 72);
  assert.ok(p28 && p28.ratePerWeek < -0.35, `28d gap +2kg spike flipped: ${JSON.stringify(p28)}`);

  // 1 stale weigh-in returns reason: stale AND balancedHalves: false
  const st1 = Core.computeAdaptiveTDEE({ '2025-01-01': 80 }, {}, prof, new Date('2026-06-01T12:00:00'));
  assert.equal(st1.reason, 'stale');
  assert.equal(st1.balancedHalves, false);
  // Minor returns balancedHalves: false too
  const mn = Core.computeAdaptiveTDEE({ '2026-05-01': 70 }, {}, { ...prof, age: 16 }, new Date('2026-05-02T12:00:00'));
  assert.equal(mn.reason, 'minor');
  assert.equal(mn.balancedHalves, false);
});

test('v1.3.0 rev5: search covers молочк and blocks Сырки/Сыроежка on сыр', () => {
  assert.equal(Core.matchesFoodQuery({ ru: 'Молочный коктейль', en: 'Milkshake' }, 'молочк'), true);
  assert.equal(Core.matchesFoodQuery({ ru: 'Сырки глазированные', en: 'Glazed curd' }, 'сыр'), false);
  assert.equal(Core.matchesFoodQuery({ ru: 'Сыроежка жареная', en: 'Russula mushroom' }, 'сыр'), false);
});

test('v1.3.2: two-pass search fixes сырники, яйцо жареное, зефир, кола, сырок, egg units С0/С1, and prepositions', () => {
  const miniDb = [
    { id: 'cheese_moz', mode: 'exact', ru: 'Сыр Моцарелла', en: 'Mozzarella cheese', kcal: 280, p: 18, f: 22, c: 2 },
    { id: 'dish_syrniki', mode: 'dish', ru: 'Сырники творожные классические', en: 'Classic syrniki', kcal: 228, p: 12, f: 9, c: 24 },
    { id: 'egg_boiled', mode: 'exact', ru: 'Яйцо куриное (вареное вкрутую/всмятку)', en: 'Boiled chicken egg', kcal: 155, p: 12.6, f: 10.6, c: 1.1, units: [{ ru: '1 шт (С1)', en: '1 egg (M)', shortRu: 'шт', shortEn: 'pc', g: 55 }, { ru: '1 шт (С0)', en: '1 egg (L)', shortRu: 'шт', shortEn: 'pc', g: 65 }] },
    { id: 'egg_fried', mode: 'exact', ru: 'Яичница без масла', en: 'Fried egg dry', kcal: 160, p: 13, f: 11, c: 1 },
    { id: 'zefir', mode: 'exact', ru: 'Зефир классический', en: 'Classic marshmallow', kcal: 326, p: 0.8, f: 0.1, c: 79.8 },
    { id: 'kefir', mode: 'exact', ru: 'Кефир 2.5%', en: 'Kefir 2.5%', kcal: 50, p: 2.9, f: 2.5, c: 4 },
    { id: 'cola', mode: 'exact', ru: 'Кола / Сладкая газировка', en: 'Cola soda', kcal: 42, p: 0, f: 0, c: 10.6 },
    { id: 'choc', mode: 'exact', ru: 'Шоколад горький 70-85%', en: 'Dark chocolate', kcal: 598, p: 8, f: 43, c: 35 },
    { id: 'curd_bar', mode: 'exact', ru: 'Сырок творожный глазированный', en: 'Glazed curd bar', kcal: 400, p: 7, f: 25, c: 36 },
    { id: 'bacon', mode: 'exact', ru: 'Бекон сырокопченый (сырой)', en: 'Smoked bacon', kcal: 540, p: 13, f: 53, c: 0 },
    { id: 'capp', mode: 'dish', ru: 'Капучино на коровьем молоке (б/с)', en: 'Cappuccino cow milk', kcal: 36, p: 2, f: 2, c: 2.8 }
  ];
  assert.deepEqual(Core.filterFoodsTwoPass(miniDb, 'сырники').map(x => x.id), ['dish_syrniki']);
  assert.deepEqual(Core.filterFoodsTwoPass(miniDb, 'яйцо жареное').map(x => x.id), ['egg_fried']);
  assert.deepEqual(Core.filterFoodsTwoPass(miniDb, 'зефир').map(x => x.id), ['zefir']);
  assert.deepEqual(Core.filterFoodsTwoPass(miniDb, 'кола').map(x => x.id), ['cola']);
  assert.deepEqual(Core.filterFoodsTwoPass(miniDb, 'сырок').map(x => x.id), ['curd_bar']);
  assert.deepEqual(Core.filterFoodsTwoPass(miniDb, 'кофе с молоком').map(x => x.id), ['capp']);
  assert.ok(Core.filterFoodsTwoPass(miniDb, 'яйцо с1').some(x => x.id === 'egg_boiled'));
  assert.ok(Core.filterFoodsTwoPass(miniDb, 'яйцо с0').some(x => x.id === 'egg_boiled'));
  // Typo fallback STILL works when 0 exact hits exist!
  assert.ok(Core.filterFoodsTwoPass(miniDb, 'кефтр').some(x => x.id === 'kefir'));
});

test('v1.3.2: adult deficit green floor is capped at targetKcal - 600 (1750 on 2500 target is blue)', () => {
  const b = Core.computeDayBounds({ targetKcal: 2500, deficitPct: 20, minSafe: 1500, isMinor: false });
  assert.equal(b.lowerKcal, 1900);
  const b2 = Core.computeDayBounds({ targetKcal: 2257, deficitPct: 20, minSafe: 1500, isMinor: false });
  assert.equal(b2.lowerKcal, 1657);
});
