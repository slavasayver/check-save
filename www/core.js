// @ts-check
/**
 * @typedef {{ sex?: 'M'|'F', age?: number, height?: number, startWeight?: number, currentWeight?: number, targetWeight?: number, startDate?: string, pal?: number, deficitPct?: number, proteinPerKg?: number, useTargetForProtein?: boolean }} UserProfile
 * @typedef {{ id: string, dataUrl: string, weight: number, date: string, savedAt: number }} PhotoEntry
 * @typedef {{ targetKcal: number, proteinG: number, deficitPct?: number, minSafe?: number, isMinor?: boolean }} DayTargets
 * @typedef {{ meal: 'breakfast'|'lunch'|'snacks'|'dinner', grams: number, kcal100?: number, p100?: number, f100?: number, c100?: number, time?: string, uid?: string, foodId?: string, portionLabel?: string, portionRu?: string, portionEn?: string, ru?: string, en?: string }} FoodItem
 * @typedef {{ bmi: number, bmr: number, tdee: number, targetKcal: number, proteinG: number, fatG: number, carbG: number, floorClamped: boolean, belowBmrWarning: boolean, deficitKcal: number, defPct: number, effectiveDefPct: number, deficitCapped: boolean, pBase: number, isMinor: boolean, minSafe: number }} NutritionTargets
 */
// Check Save — Pure Core Logic & Security Sanitizers (Browser UMD + Node.js)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    /** @type {any} */ (root).CheckSaveCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ALLOWED_MEALS = Object.freeze(['breakfast', 'lunch', 'snacks', 'dinner']);
  const ALLOWED_PHOTO_SLOTS = Object.freeze(['start', 'mid', 'final']);
  const ALLOWED_CHART_SCALES = Object.freeze(['7', '30', '90', 'all']);
  const ALLOWED_TABS = Object.freeze(['today', 'calendar', 'progress']);
  const ALLOWED_LANGS = Object.freeze(['ru', 'en']);
  const ALLOWED_THEMES = Object.freeze(['light', 'dark']);
  const MIN_AGE = 16;
  const ADULT_AGE = 18;
  const MIN_WEIGHT = 25;
  const MAX_WEIGHT = 350;
  const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
  const MAX_PHOTO_DATA_URL_BYTES = 4 * 1024 * 1024; // 3 * 4 MB = 12 MB < MAX_BACKUP_BYTES (25 MB)
  const MAX_FOOD_GRAMS = 20000;
  const MAX_CUSTOM_FOODS = 1000;
  const MAX_DAYS = 5000;
  const MAX_ITEMS_PER_DAY = 200;
  const MAX_MACRO_PER_100G = 100;
  const MAX_KCAL_PER_100G = 900;
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  let uidSeq = 0;
  const makeUid = () => `${Date.now().toString(36)}_${(++uidSeq).toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const SAFE_IMG_DATA_URL_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=\r\n]+$/i;
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^\d{2}:\d{2}$/;

  const pad2 = n => (n < 10 ? '0' : '') + n;
  const todayISO = (now = new Date()) => `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const MAX_TIMESTAMP = 4102444800000; // 2100-01-01T00:00:00Z
  const parseNum = v => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    if (typeof v !== 'string') return NaN;
    const s = v.trim().replace(',', '.');
    if (!s) return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  };
  const isValidCalMonth = s => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}$/.test(s)) return false;
    const [y, m] = s.split('-').map(Number);
    return y >= 1900 && y <= 2200 && m >= 1 && m <= 12;
  };
  function checkJsonDepth(raw, maxDepth = 32) {
    if (typeof raw !== 'string') return false;
    let depth = 0, inStr = false, escaped = false;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (inStr) {
        if (escaped) { escaped = false; continue; }
        if (ch === '\\') { escaped = true; continue; }
        if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{' || ch === '[') {
        depth++;
        if (depth > maxDepth) return false;
      } else if (ch === '}' || ch === ']') {
        depth = Math.max(0, depth - 1);
      }
    }
    return true;
  }
  const finiteOr = (v, fallback) => {
    const n = parseNum(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const round1 = n => {
    const v = parseNum(n);
    return Number.isFinite(v) ? Math.round(v * 10) / 10 : 0;
  };
  const round2 = n => {
    const v = parseNum(n);
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
  };
  const fmtW = n => String(round2(n));
  const fmtInt = n => Math.round(Number.isFinite(Number(n)) ? Number(n) : 0)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const ESC_MAP = /** @type {Record<string, string>} */ ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  });
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ESC_MAP[m] || m);
  const isSafeKey = k => typeof k === 'string' && !FORBIDDEN_KEYS.has(k);
  const dateISOToUTC = s => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  const isValidDateISO = s => {
    if (typeof s !== 'string' || !ISO_DATE_RE.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const isValidTime = s => {
    if (typeof s !== 'string' || !TIME_RE.test(s)) return false;
    const [hh, mm] = s.split(':').map(Number);
    return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
  };
  const isValidWeight = v => typeof v === 'number' && Number.isFinite(v) && v >= 25 && v <= 350;

  function safeImageUrl(url) {
    if (typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed || trimmed.length > MAX_PHOTO_DATA_URL_BYTES) return '';
    return SAFE_IMG_DATA_URL_RE.test(trimmed) ? trimmed : '';
  }

  function cleanText(v, maxLen = 160, fallback = '') {
    if (typeof v !== 'string') return fallback;
    return v.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '').trim().slice(0, maxLen) || fallback;
  }

  function sanitizeWeights(rawW) {
    /** @type {Record<string, number>} */
    const out = {};
    if (!rawW || typeof rawW !== 'object' || Array.isArray(rawW)) return out;
    for (const [k, v] of Object.entries(rawW)) {
      if (!isSafeKey(k) || !isValidDateISO(k)) continue;
      const num = parseNum(v);
      if (Number.isFinite(num) && num >= 25 && num <= 350) {
        out[k] = round2(num);
      }
    }
    return out;
  }

  function sanitizeFoodItem(it) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return null;
    const meal = ALLOWED_MEALS.includes(it.meal) ? it.meal : null;
    const grams = parseNum(it.grams);
    if (!meal || !Number.isFinite(grams) || grams <= 0 || grams > MAX_FOOD_GRAMS) return null;
    const kcal100 = clamp(finiteOr(it.kcal100, 0), 0, MAX_KCAL_PER_100G);
    const p100 = clamp(finiteOr(it.p100, 0), 0, MAX_MACRO_PER_100G);
    const f100 = clamp(finiteOr(it.f100, 0), 0, MAX_MACRO_PER_100G);
    const c100 = clamp(finiteOr(it.c100, 0), 0, MAX_MACRO_PER_100G);
    const rawUid = cleanText(it.uid, 64, '');
    const time = isValidTime(it.time) ? it.time : '12:00';
    return {
      uid: rawUid || makeUid(),
      foodId: cleanText(it.foodId, 80, 'custom'),
      meal,
      grams: Math.max(1, Math.round(grams)),
      time,
      portionLabel: cleanText(it.portionLabel, 80, ''),
      portionRu: cleanText(it.portionRu, 80, ''),
      portionEn: cleanText(it.portionEn, 80, ''),
      ru: cleanText(it.ru, 160, 'Продукт'),
      en: cleanText(it.en, 160, 'Food'),
      kcal100: round1(kcal100),
      p100: round1(p100),
      f100: round1(f100),
      c100: round1(c100)
    };
  }

  function sanitizeDays(rawD) {
    /** @type {Record<string, any>} */
    const out = {};
    if (!rawD || typeof rawD !== 'object' || Array.isArray(rawD)) return out;
    let dayCount = 0;
    const dayKeys = Object.keys(rawD).sort((a, b) => b.localeCompare(a));
    for (const k of dayKeys) {
      const d = rawD[k];
      if (dayCount >= MAX_DAYS) break;
      if (!isSafeKey(k) || !isValidDateISO(k) || !d || typeof d !== 'object' || Array.isArray(d)) continue;
      const items = [];
      const seenUids = new Set();
      if (Array.isArray(d.items)) {
        for (let i = 0; i < d.items.length && items.length < MAX_ITEMS_PER_DAY; i++) {
          const clean = sanitizeFoodItem(d.items[i]);
          if (clean) {
            if (seenUids.has(clean.uid)) clean.uid = makeUid();
            seenUids.add(clean.uid);
            items.push(clean);
          }
        }
      }
      const mt = (d.mealTimes && typeof d.mealTimes === 'object' && !Array.isArray(d.mealTimes)) ? d.mealTimes : {};
      const pickTime = (val, def) => isValidTime(val) ? val : def;
      /** @type {Record<string, any>} */
      const dayObj = {
        mealTimes: {
          breakfast: pickTime(mt.breakfast, '08:30'),
          lunch: pickTime(mt.lunch, '13:30'),
          snacks: pickTime(mt.snacks, '16:30'),
          dinner: pickTime(mt.dinner, '19:30')
        },
        items
      };
      if (d.targets && typeof d.targets === 'object' && !Array.isArray(d.targets)) {
        const tk = parseNum(d.targets.targetKcal);
        const pg = parseNum(d.targets.proteinG);
        if (Number.isFinite(tk) && tk >= 800 && tk <= 10000 && Number.isFinite(pg) && pg >= 20 && pg <= 600) {
          /** @type {DayTargets} */
          const dt = { targetKcal: Math.round(tk), proteinG: Math.round(pg) };
          if (d.targets.deficitPct != null) {
            const dp = parseNum(d.targets.deficitPct);
            if (Number.isFinite(dp)) dt.deficitPct = clamp(dp, 0, 35);
          }
          if (d.targets.minSafe != null) {
            const ms = parseNum(d.targets.minSafe);
            if (Number.isFinite(ms) && ms >= 1000 && ms <= 2000) dt.minSafe = Math.round(ms);
          }
          if (typeof d.targets.isMinor === 'boolean') dt.isMinor = d.targets.isMinor;
          dayObj.targets = dt;
        }
      }
      out[k] = dayObj;
      dayCount++;
    }
    return out;
  }

  /** @param {any} rawList @param {Set<string>|null} [reservedIds] */
  function sanitizeCustomFoods(rawList, reservedIds = null) {
    /** @type {any[]} */
    const out = [];
    if (!Array.isArray(rawList)) return out;
    const seen = new Set();
    const reserved = (reservedIds && typeof reservedIds.has === 'function') ? reservedIds : null;
    for (let i = 0; i < rawList.length && out.length < MAX_CUSTOM_FOODS; i++) {
      const f = rawList[i];
      if (!f || typeof f !== 'object' || Array.isArray(f)) continue;
      const id = cleanText(f.id, 80, '');
      if (!id || !isSafeKey(id) || seen.has(id) || (reserved && reserved.has(id))) continue;
      seen.add(id);
      const mode = f.mode === 'dish' ? 'dish' : 'exact';
      /** @type {Record<string, any>} */
      const entry = {
        id,
        cat: cleanText(f.cat, 32, mode === 'dish' ? 'main' : 'extras'),
        mode,
        ru: cleanText(f.ru, 160, ''),
        en: cleanText(f.en, 160, ''),
        kcal: round1(clamp(finiteOr(f.kcal, 0), 0, MAX_KCAL_PER_100G)),
        p: round1(clamp(finiteOr(f.p, 0), 0, MAX_MACRO_PER_100G)),
        f: round1(clamp(finiteOr(f.f, 0), 0, MAX_MACRO_PER_100G)),
        c: round1(clamp(finiteOr(f.c, 0), 0, MAX_MACRO_PER_100G))
      };
      if (!entry.ru && !entry.en) {
        entry.ru = 'Свой продукт';
        entry.en = 'Custom food';
      } else {
        if (!entry.ru) entry.ru = entry.en;
        if (!entry.en) entry.en = entry.ru;
      }
      if (mode === 'dish') {
        if (Array.isArray(f.portions)) {
          const portions = [];
          for (const q of f.portions.slice(0, 10)) {
            if (!q || typeof q !== 'object') continue;
            const g = parseNum(q.g);
            if (!Number.isFinite(g) || g <= 0 || g > MAX_FOOD_GRAMS) continue;
            const pru = cleanText(q.ru, 80, `${Math.round(g)}г`);
            const pen = cleanText(q.en, 80, `${Math.round(g)}g`);
            portions.push({ ru: pru, en: pen, g: Math.round(g) });
          }
          if (portions.length) entry.portions = portions;
        }
        if (Array.isArray(f.ingredients)) {
          const ings = [];
          for (const ing of f.ingredients.slice(0, 20)) {
            if (!ing || typeof ing !== 'object') continue;
            const g = parseNum(ing.grams);
            if (!Number.isFinite(g) || g <= 0 || g > MAX_FOOD_GRAMS) continue;
            /** @type {Record<string, any>} */
            const cleanIng = {
              id: cleanText(ing.id, 80, 'custom'),
              ru: cleanText(ing.ru, 120, 'Ингредиент'),
              en: cleanText(ing.en, 120, 'Ingredient'),
              grams: Math.round(g)
            };
            if (ing.kcal100 != null) cleanIng.kcal100 = Math.round(clamp(finiteOr(ing.kcal100, 0), 0, MAX_KCAL_PER_100G));
            if (ing.p100 != null) cleanIng.p100 = round1(clamp(finiteOr(ing.p100, 0), 0, MAX_MACRO_PER_100G));
            if (ing.f100 != null) cleanIng.f100 = round1(clamp(finiteOr(ing.f100, 0), 0, MAX_MACRO_PER_100G));
            if (ing.c100 != null) cleanIng.c100 = round1(clamp(finiteOr(ing.c100, 0), 0, MAX_MACRO_PER_100G));
            ings.push(cleanIng);
          }
          if (ings.length) entry.ingredients = ings;
        }
      }
      if (mode === 'exact' && Array.isArray(f.units)) {
        const units = [];
        for (const u of f.units.slice(0, 6)) {
          if (!u || typeof u !== 'object') continue;
          const g = parseNum(u.g);
          if (!Number.isFinite(g) || g <= 0 || g > MAX_FOOD_GRAMS) continue;
          const step = finiteOr(u.step, 1);
          const quick = Array.isArray(u.quick)
            ? u.quick.map(parseNum).filter(n => Number.isFinite(n) && n > 0 && n <= 100).slice(0, 6)
            : [1, 2, 3, 4, 5];
          units.push({
            ru: cleanText(u.ru, 40, '1 шт'),
            en: cleanText(u.en, 40, '1 pc'),
            shortRu: cleanText(u.shortRu, 16, 'шт'),
            shortEn: cleanText(u.shortEn, 16, 'pc'),
            g: round1(g),
            step: (step > 0 && step <= 10) ? step : 1,
            quick: quick.length ? quick : [1, 2, 3, 4, 5]
          });
        }
        if (units.length) entry.units = units;
      }
      out.push(entry);
    }
    return out;
  }

  function sanitizeStringList(rawList, maxLen = 200) {
    if (!Array.isArray(rawList)) return [];
    const seen = new Set();
    const out = [];
    for (const item of rawList) {
      if (typeof item !== 'string') continue;
      const clean = cleanText(item, 80, '');
      if (!clean || !isSafeKey(clean) || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
      if (out.length >= maxLen) break;
    }
    return out;
  }

  function sanitizePhotos(rawPhotos) {
    /** @type {Record<string, PhotoEntry>} */
    const out = {};
    if (!rawPhotos || typeof rawPhotos !== 'object' || Array.isArray(rawPhotos)) return out;
    for (const slot of ALLOWED_PHOTO_SLOTS) {
      const p = rawPhotos[slot];
      if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
      const safeUrl = safeImageUrl(p.dataUrl);
      if (!safeUrl) continue;
      const w = parseNum(p.weight);
      out[slot] = {
        id: slot,
        dataUrl: safeUrl,
        weight: (Number.isFinite(w) && w >= 25 && w <= 350) ? round2(w) : 0,
        date: isValidDateISO(p.date) ? p.date : todayISO(),
        savedAt: clamp(Math.round(finiteOr(p.savedAt, Date.now())), 0, MAX_TIMESTAMP)
      };
    }
    return out;
  }

  function sanitizeProfile(rawP, baseProfile) {
    const p = (rawP && typeof rawP === 'object' && !Array.isArray(rawP)) ? rawP : {};
    const sex = p.sex === 'F' ? 'F' : (p.sex === 'M' ? 'M' : baseProfile.sex);
    const rawAgeVal = parseNum(p.age);
    const hasAgeKey = Object.prototype.hasOwnProperty.call(p, 'age');
    const flooredAge = Number.isFinite(rawAgeVal) && rawAgeVal > 0
      ? Math.floor(rawAgeVal)
      : (hasAgeKey ? MIN_AGE : Math.floor(finiteOr(baseProfile.age, MIN_AGE)));
    const age = clamp(flooredAge, MIN_AGE, 120);
    const isMinor = age < ADULT_AGE;
    const height = Math.round(clamp(finiteOr(p.height, baseProfile.height), 120, 240));
    const startWeight = round2(clamp(finiteOr(p.startWeight, baseProfile.startWeight), 25, 350));
    const currentWeight = round2(clamp(finiteOr(p.currentWeight, baseProfile.currentWeight), 25, 350));
    const targetWeight = round2(clamp(finiteOr(p.targetWeight, baseProfile.targetWeight), 25, 350));
    const pal = clamp(finiteOr(p.pal, baseProfile.pal), 1.1, 2.5);
    const rawDef = parseNum(p.deficitPct);
    const deficitPct = isMinor ? 0 : (Number.isFinite(rawDef) ? clamp(rawDef, 0, 35) : baseProfile.deficitPct);
    const proteinPerKg = round1(clamp(finiteOr(p.proteinPerKg, baseProfile.proteinPerKg), 0.8, 2.2));
    return {
      sex,
      age,
      height,
      startWeight,
      currentWeight,
      targetWeight,
      startDate: isValidDateISO(p.startDate) ? p.startDate : baseProfile.startDate,
      pal,
      deficitPct,
      proteinPerKg,
      useTargetForProtein: Boolean(p.useTargetForProtein)
    };
  }

  /** @param {any} loaded @param {any} baseState @param {Set<string>|null} [reservedFoodIds] */
  function mergeState(loaded, baseState, reservedFoodIds = null) {
    const base = baseState;
    if (!loaded || typeof loaded !== 'object' || Array.isArray(loaded)) return base;
    const promptsRaw = (loaded.prompts && typeof loaded.prompts === 'object' && !Array.isArray(loaded.prompts)) ? loaded.prompts : {};
    const updatedAt = parseNum(loaded._updatedAt);
    const lastBackupAt = parseNum(loaded.lastManualBackupAt);
    const prof = sanitizeProfile(loaded.profile, base.profile);
    const days = sanitizeDays(loaded.days);
    if (prof.age < ADULT_AGE) {
      const minMaint = calcTargets(prof);
      for (const k of Object.keys(days)) {
        if (days[k].targets) {
          days[k].targets.targetKcal = Math.max(minMaint.targetKcal, days[k].targets.targetKcal);
          days[k].targets.proteinG = Math.min(days[k].targets.proteinG, Math.max(40, Math.round(minMaint.pBase * 2.2)));
          days[k].targets.deficitPct = 0;
          days[k].targets.isMinor = true;
        }
      }
    }
    return {
      version: 1,
      onboarded: Boolean(loaded.onboarded),
      lang: ALLOWED_LANGS.includes(loaded.lang) ? loaded.lang : base.lang,
      theme: ALLOWED_THEMES.includes(loaded.theme) ? loaded.theme : base.theme,
      activeTab: ALLOWED_TABS.includes(loaded.activeTab) ? loaded.activeTab : base.activeTab,
      calMonth: isValidCalMonth(loaded.calMonth) ? loaded.calMonth : base.calMonth,
      chartScale: ALLOWED_CHART_SCALES.includes(String(loaded.chartScale)) ? String(loaded.chartScale) : base.chartScale,
      lastManualBackupAt: Number.isFinite(lastBackupAt) && lastBackupAt > 0 ? Math.min(MAX_TIMESTAMP, Math.round(lastBackupAt)) : base.lastManualBackupAt,
      _updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? Math.min(MAX_TIMESTAMP, Math.round(updatedAt)) : undefined,
      profile: prof,
      weights: sanitizeWeights(loaded.weights),
      days,
      customFoods: sanitizeCustomFoods(loaded.customFoods, reservedFoodIds),
      favorites: sanitizeStringList(loaded.favorites, 500),
      recent: sanitizeStringList(loaded.recent, 25),
      prompts: {
        startDismissed: Boolean(promptsRaw.startDismissed),
        midDismissed: Boolean(promptsRaw.midDismissed),
        finalDismissed: Boolean(promptsRaw.finalDismissed)
      }
    };
  }

  function calcTargets(prof) {
    const p = prof || {};
    const rawW = parseNum(p.currentWeight);
    const w = clamp(Number.isFinite(rawW) && rawW > 0 ? rawW : 70, MIN_WEIGHT, MAX_WEIGHT);
    const rawH = parseNum(p.height);
    const h = clamp(Number.isFinite(rawH) && rawH > 0 ? rawH : 170, 120, 240);
    const rawAge = parseNum(p.age);
    const hasValidAge = Number.isFinite(rawAge) && rawAge > 0;
    const isMinor = !hasValidAge || Math.floor(rawAge) < ADULT_AGE;
    const age = clamp(hasValidAge ? Math.floor(rawAge) : MIN_AGE, MIN_AGE, 120);
    const rawTw = parseNum(p.targetWeight);
    const tw = clamp(Number.isFinite(rawTw) && rawTw > 0 ? rawTw : w, MIN_WEIGHT, MAX_WEIGHT);
    const sex = p.sex === 'F' ? 'F' : 'M';
    const rawPal = parseNum(p.pal);
    const pal = clamp(Number.isFinite(rawPal) && rawPal > 0 ? rawPal : 1.55, 1.1, 2.5);

    const bmi = round1(w / Math.pow(h / 100, 2));
    const bmr = sex === 'M' ? (10 * w + 6.25 * h - 5 * age + 5) : (10 * w + 6.25 * h - 5 * age - 161);
    const tdee = bmr * pal;

    const rawDef = parseNum(p.deficitPct);
    let defPct = Number.isFinite(rawDef) ? clamp(rawDef, 0, 35) : 20;
    // Fail-closed: lock deficit to 0 for minors OR when age is missing/invalid
    if (isMinor || !hasValidAge) defPct = 0;

    const rawDeficitKcal = tdee * (defPct / 100);
    // Cap ALL non-zero deficits at 600 kcal/day so -20% can never exceed -25% on high TDEE
    const deficitCapped = defPct > 0 && rawDeficitKcal > 600;
    const deficitKcal = deficitCapped ? 600 : rawDeficitKcal;
    const effectiveDefPct = tdee > 0 ? round1((deficitKcal / tdee) * 100) : 0;

    const rawTarget = tdee - deficitKcal;
    const minSafe = sex === 'F' ? 1200 : 1500;
    const floorClamped = rawTarget < minSafe;
    const targetKcal = Math.round(Math.max(minSafe, rawTarget));
    const belowBmrWarning = targetKcal < Math.round(bmr);

    const pBaseRaw = p.useTargetForProtein ? tw : w;
    // Guard against extreme targetWeight spikes (e.g. 30 kg user setting 350 kg target)
    const pBase = p.useTargetForProtein ? Math.min(pBaseRaw, w * 1.5) : w;
    const pRate = clamp(finiteOr(p.proteinPerKg, 1.8), 0.8, 2.2);
    let proteinG = Math.round(pBase * pRate);
    const minFatG = Math.round(Math.min(w, pBase) * 0.65);
    const pctFatG = Math.round((targetKcal * 0.27) / 9);
    let fatG = Math.max(minFatG, pctFatG);
    const safeFatFloor = Math.min(
      Math.floor((targetKcal * 0.35) / 9),
      Math.max(25, Math.round(Math.min(w, pBase) * 0.45))
    );
    const minCarbKcal = Math.min(120, Math.round(targetKcal * 0.1));
    if (proteinG * 4 + fatG * 9 > targetKcal - minCarbKcal) {
      fatG = Math.max(safeFatFloor, Math.floor((targetKcal - proteinG * 4 - minCarbKcal) / 9));
    }
    if (proteinG * 4 + fatG * 9 > targetKcal - minCarbKcal) {
      proteinG = Math.max(40, Math.floor((targetKcal - fatG * 9 - minCarbKcal) / 4));
    }
    if (proteinG * 4 + fatG * 9 > targetKcal) {
      fatG = Math.max(20, Math.floor((targetKcal - proteinG * 4) / 9));
    }
    if (proteinG * 4 + fatG * 9 > targetKcal) {
      proteinG = Math.max(40, Math.floor((targetKcal - fatG * 9) / 4));
    }
    const carbG = Math.max(0, Math.round((targetKcal - proteinG * 4 - fatG * 9) / 4));

    return {
      bmi,
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      targetKcal,
      proteinG,
      fatG,
      carbG,
      floorClamped,
      belowBmrWarning,
      deficitKcal: Math.round(deficitKcal),
      defPct,
      effectiveDefPct,
      deficitCapped,
      pBase,
      isMinor,
      minSafe
    };
  }

  function calcEntryMacros(item) {
    const k = Math.max(0, finiteOr(item && item.grams, 0)) / 100;
    return {
      kcal: Math.round(Math.max(0, finiteOr(item && item.kcal100, 0)) * k),
      p: round1(Math.max(0, finiteOr(item && item.p100, 0)) * k),
      f: round1(Math.max(0, finiteOr(item && item.f100, 0)) * k),
      c: round1(Math.max(0, finiteOr(item && item.c100, 0)) * k)
    };
  }

  function sumDayMacros(days, dateStr) {
    const d = days && days[dateStr];
    if (!d || !Array.isArray(d.items) || !d.items.length) {
      return { kcal: 0, p: 0, f: 0, c: 0, count: 0 };
    }
    let kcal = 0, p = 0, f = 0, c = 0;
    for (const it of d.items) {
      const k = Math.max(0, finiteOr(it && it.grams, 0)) / 100;
      kcal += Math.max(0, finiteOr(it && it.kcal100, 0)) * k;
      p += Math.max(0, finiteOr(it && it.p100, 0)) * k;
      f += Math.max(0, finiteOr(it && it.f100, 0)) * k;
      c += Math.max(0, finiteOr(it && it.c100, 0)) * k;
    }
    return { kcal: Math.round(kcal), p: round1(p), f: round1(f), c: round1(c), count: d.items.length };
  }

  function computeDayBounds(targets) {
    const tk = Math.max(1, Math.round(finiteOr(targets && targets.targetKcal, 2000)));
    const defPct = finiteOr(targets && targets.deficitPct, 0);
    const isMinor = Boolean(targets && targets.isMinor);
    const minSafeRaw = finiteOr(targets && targets.minSafe, 0);
    const isAdultDeficit = defPct > 0 && !isMinor;
    const upperKcal = Math.round(tk * 1.05);
    let lowerKcal = Math.round(tk * 0.85);
    let belowMinSafeNote = false;
    if (isAdultDeficit && minSafeRaw >= 1000) {
      lowerKcal = Math.min(Math.round(tk * 0.85), Math.max(Math.round(minSafeRaw), Math.round(tk * 0.70), tk - 600));
      belowMinSafeNote = lowerKcal < Math.round(minSafeRaw);
    }
    return { lowerKcal, upperKcal, isAdultDeficit, belowMinSafeNote };
  }

  function getDayStatus(days, dateStr, fallbackTargets) {
    const day = days && days[dateStr];
    const hasDayT = day && day.targets && Number.isFinite(day.targets.targetKcal) && Number.isFinite(day.targets.proteinG);
    const fb = fallbackTargets || {};
    const used = hasDayT
      ? {
          targetKcal: Math.round(day.targets.targetKcal),
          proteinG: Math.round(day.targets.proteinG),
          deficitPct: day.targets.deficitPct != null ? day.targets.deficitPct : 0,
          minSafe: day.targets.minSafe != null ? day.targets.minSafe : (fb.minSafe || 0),
          isMinor: typeof day.targets.isMinor === 'boolean' ? day.targets.isMinor : Boolean(fb.isMinor)
        }
      : {
          targetKcal: Math.round(finiteOr(fb.targetKcal, 2000)),
          proteinG: Math.round(finiteOr(fb.proteinG, 100)),
          deficitPct: fb.defPct != null ? fb.defPct : (fb.deficitPct != null ? fb.deficitPct : 0),
          minSafe: fb.minSafe || 0,
          isMinor: Boolean(fb.isMinor)
        };
    const bounds = computeDayBounds(used);
    const sum = sumDayMacros(days, dateStr);
    if (sum.count === 0) return { status: 'empty', sum, star: false, targets: used, lowerKcal: bounds.lowerKcal, upperKcal: bounds.upperKcal, ratio: 0 };
    const ratio = sum.kcal / Math.max(1, used.targetKcal);
    let status = 'green';
    if (sum.kcal < bounds.lowerKcal) status = 'blue';
    else if (sum.kcal > bounds.upperKcal) status = 'red';
    return { status, sum, star: Math.round(sum.p) >= Math.round(used.proteinG), targets: used, lowerKcal: bounds.lowerKcal, upperKcal: bounds.upperKcal, ratio };
  }

  function computeWeightSeries(weights, scale) {
    if (!weights || typeof weights !== 'object') return [];
    const entries = Object.entries(weights)
      .filter(([date, v]) => isValidDateISO(date) && isValidWeight(v))
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, w]) => ({ date, w, ts: dateISOToUTC(date), avg7: 0 }));
    if (!entries.length) return [];
    entries.forEach((pt, idx) => {
      const cutoff = pt.ts - 6 * 86400000;
      let sum = 0, cnt = 0;
      for (let j = idx; j >= 0; j--) {
        if (entries[j].ts >= cutoff) { sum += entries[j].w; cnt++; }
        else break;
      }
      pt.avg7 = round2(sum / cnt);
    });
    if (scale === 'all') return entries;
    const daysBack = Math.max(1, Number(scale) || 30);
    const minTs = entries[entries.length - 1].ts - (daysBack - 1) * 86400000;
    const filtered = entries.filter(e => e.ts >= minTs);
    return filtered.length >= 2 ? filtered : entries.slice(-Math.min(entries.length, daysBack));
  }

  /** @param {any} days @param {Date} [refDate] @param {{ includeToday?: boolean, partialFloor?: number } | null} [opts] */
  function compute7DayFoodStats(days, refDate = new Date(), opts = null) {
    const includeToday = Boolean(opts && opts.includeToday);
    const partialFloor = (opts && typeof opts.partialFloor === 'number' && Number.isFinite(opts.partialFloor)) ? opts.partialFloor : 600;
    const d = new Date(refDate.getTime());
    d.setHours(12, 0, 0, 0);
    if (!includeToday) d.setDate(d.getDate() - 1);
    let kSum = 0, pSum = 0, cnt = 0, excludedPartial = 0;
    const kcals = [];
    for (let i = 0; i < 7; i++) {
      const m = sumDayMacros(days, todayISO(d));
      if (m.count > 0) {
        if (m.kcal < partialFloor) { excludedPartial++; }
        else { kSum += m.kcal; pSum += m.p; kcals.push(m.kcal); cnt++; }
      }
      d.setDate(d.getDate() - 1);
    }
    kcals.sort((a, b) => a - b);
    const mid = Math.floor(kcals.length / 2);
    const medianKcal = kcals.length ? Math.round(kcals.length % 2 ? kcals[mid] : (kcals[mid - 1] + kcals[mid]) / 2) : 0;
    return { avgKcal: cnt ? Math.round(kSum / cnt) : 0, avgProt: cnt ? Math.round(pSum / cnt) : 0, medianKcal, daysLogged: cnt, excludedPartial };
  }


  function normalizeSearch(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[,;()\/]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const RU_SYNONYM_GROUPS = [
    ['курица', 'курицы', 'курицей', 'куриного', 'куриную', 'куриное', 'куриная', 'куриные', 'курин', 'курочка', 'кура', 'цыпленок', 'chicken'],
    ['яйца', 'яйцо', 'яиц', 'яичко', 'egg', 'eggs'],
    ['жареное', 'жареная', 'жареные', 'fried'],
    ['яичница', 'яичницы', 'глазунья', 'fried egg'],
    ['говядина', 'говяж', 'говяжь', 'beef'],
    ['свинина', 'свиной', 'свиная', 'свиные', 'свин', 'pork'],
    ['индейка', 'индейки', 'индюш', 'turkey'],
    ['помидор', 'помидоры', 'томат', 'томаты', 'черри', 'tomato'],
    ['огурец', 'огурцы', 'cucumber'],
    ['яблоко', 'яблоки', 'apple'],
    ['банан', 'бананы', 'banana'],
    ['греча', 'гречка', 'гречкой', 'гречнев', 'buckwheat'],
    ['картошка', 'картофель', 'картош', 'картоха', 'potato'],
    ['семга', 'лосось', 'salmon'],
    ['суши', 'ролл', 'роллы', 'sushi', 'roll'],
    ['прот', 'протеин', 'сывороточн', 'whey', 'protein'],
    ['оливковое', 'оливк', 'olive'],
    ['хлеб', 'батон', 'bread'],
    ['какао', 'шоколад', 'chocolate'],
    ['творог', 'творожн', 'cottage'],
    ['молоко', 'молоком', 'молочн', 'milk'],
    ['сыр', 'сырный', 'сырная', 'сырные', 'сырном', 'cheese'],
    ['сырник', 'сырники', 'syrniki'],
    ['сырок', 'сырки', 'curd bar'],
    ['кола', 'кока', 'cola', 'coca'],
    ['кефир', 'kefir'],
    ['йогурт', 'yogurt'],
    ['рыба', 'рыбн', 'fish'],
    ['рис', 'рисом', 'рисов', 'rice'],
    ['макароны', 'паста', 'спагетти', 'pasta', 'spaghetti'],
    ['овсянка', 'геркулес', 'овсян', 'oatmeal', 'oats'],
    ['шаурма', 'шаверма', 'шавуха', 'донер', 'shawarma', 'doner'],
    ['бургер', 'чизбургер', 'burger'],
    ['пельмени', 'пельмен', 'пельмешки', 'dumplings'],
    ['чечевица', 'чечевичн', 'lentils'],
    ['фасоль', 'фасолев', 'beans'],
    ['кофе', 'эспрессо', 'американо', 'капучино', 'латте', 'coffee'],
    ['масло', 'масл', 'oil', 'butter'],
    ['вкусно', 'виточка', 'макдоналдс', 'хит'],
    ['ростикс', 'rostic', 'rostics', 'kfc', 'кфс'],
    ['додо', 'dodo'],
    ['бургеркинг', 'burger king', 'воппер', 'whopper'],
    ['теремок', 'блин', 'блины', 'блинчик']
  ];

  function expandQueryToken(tok) {
    const out = [tok];
    for (const grp of RU_SYNONYM_GROUPS) {
      if (grp.some(w => tok === w || (tok.length >= 4 && w.startsWith(tok)))) {
        for (const w of grp) if (!out.includes(w)) out.push(w);
      }
    }
    return out;
  }

  const searchHayCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function buildUnitsText(item) {
    if (!item || !Array.isArray(item.units) || !item.units.length) return '';
    let out = '';
    for (let i = 0; i < item.units.length; i++) {
      const u = item.units[i];
      if (u) out += ` ${u.ru || ''} ${u.en || ''} ${u.shortRu || ''} ${u.shortEn || ''}`;
    }
    return out;
  }

  function getSearchEntry(item) {
    if (!item || typeof item !== 'object') return { hay: '', words: [] };
    const ru = item.ru || '', en = item.en || '';
    const uText = buildUnitsText(item);
    if (searchHayCache) {
      const hit = searchHayCache.get(item);
      if (hit && hit.ru === ru && hit.en === en && hit.uText === uText) return hit;
      const hay = normalizeSearch(`${ru} ${en}${uText}`);
      const words = hay ? hay.split(' ').filter(Boolean) : [];
      const entry = { ru, en, uText, hay, words };
      searchHayCache.set(item, entry);
      return entry;
    }
    const hay = normalizeSearch(`${ru} ${en}${buildUnitsText(item)}`);
    return { hay, words: hay ? hay.split(' ').filter(Boolean) : [] };
  }

  function isOneEditAway(a, b) {
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    if (a === b) return true;
    let i = 0, j = 0, edits = 0;
    while (i < la && j < lb) {
      if (a[i] === b[j]) { i++; j++; continue; }
      edits++;
      if (edits > 1) return false;
      // Check adjacent transposition
      if (la === lb && i + 1 < la && j + 1 < lb && a[i] === b[j + 1] && a[i + 1] === b[j]) {
        i += 2; j += 2; continue;
      }
      if (la > lb) i++;
      else if (lb > la) j++;
      else { i++; j++; }
    }
    if (i < la || j < lb) edits++;
    return edits <= 1;
  }

  const SHORT_WORD_ONLY = new Set(['сыр', 'рис', 'мак', 'кура', 'прот', 'oil', 'кола', 'кока', 'cola', 'coca', 'сырок', 'сырки', 'чай', 'батон', 'c0', 'c1', 'c2', 'с0', 'с1', 'с2']);
  const STOP_TOKENS = new Set(['с', 'со', 'и', 'в', 'во', 'на', 'к', 'по', 'with', 'and']);
  function isAlphaWord(s) {
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      if ((code >= 97 && code <= 122) || (code >= 1072 && code <= 1103) || code === 1105) return true;
    }
    return false;
  }

  function tokenMatchesHay(alts, hay, hayWords, allowFuzzy = true) {
    for (let i = 0; i < alts.length; i++) {
      const alt = alts[i];
      const aLen = alt.length;
      if (alt === 'кура') {
        for (let j = 0; j < hayWords.length; j++) if (hayWords[j] === 'кура') return true;
        continue;
      }
      if ((aLen <= 3 && isAlphaWord(alt)) || SHORT_WORD_ONLY.has(alt)) {
        const exactOnly = alt === 'сыр' || alt === 'прот' || alt === 'кола' || alt === 'кока' || alt === 'cola' || alt === 'coca' || alt === 'сырок' || alt === 'сырки' || alt === 'чай' || alt === 'батон' || alt === 'с0' || alt === 'с1' || alt === 'с2' || alt === 'c0' || alt === 'c1' || alt === 'c2';
        const allowPrefix = aLen >= 3 && !exactOnly;
        for (let j = 0; j < hayWords.length; j++) {
          const w = hayWords[j];
          if (w === alt || (allowPrefix && w.startsWith(alt))) return true;
        }
        continue;
      }
      if (hay.includes(alt)) return true;
    }
    if (!allowFuzzy) return false;
    // Single-edit typo tolerance for query tokens length >= 4 (skip SHORT_WORD_ONLY!)
    const primary = alts[0];
    if (primary && !SHORT_WORD_ONLY.has(primary) && primary.length >= 4 && isAlphaWord(primary)) {
      const p0 = primary.charCodeAt(0), p1 = primary.charCodeAt(1), pLen = primary.length;
      const pcLast = primary.charCodeAt(pLen - 1);
      const pcPrev = primary.charCodeAt(pLen - 2);
      for (let i = 0; i < hayWords.length; i++) {
        const w = hayWords[i];
        const wLen = w.length;
        if (wLen < 4 || wLen < pLen - 1) continue;
        const w0 = w.charCodeAt(0), w1 = w.charCodeAt(1);
        if (w0 !== p0 && w1 !== p1 && w0 !== p1 && w1 !== p0) continue;
        if (wLen <= pLen + 1 && isOneEditAway(primary, w)) return true;
        if (wLen > pLen + 1 && pLen >= 5) {
          const lastOk = w.charCodeAt(pLen - 1) === pcLast || w.charCodeAt(pLen) === pcLast || w.charCodeAt(pLen - 2) === pcLast;
          const prevOk = w.charCodeAt(pLen - 2) === pcPrev || w.charCodeAt(pLen - 1) === pcPrev || w.charCodeAt(pLen - 3) === pcPrev;
          if (lastOk || prevOk) {
            if (isOneEditAway(primary, w.slice(0, pLen))) return true;
            if (isOneEditAway(primary, w.slice(0, pLen + 1))) return true;
            if (isOneEditAway(primary, w.slice(0, pLen - 1))) return true;
          }
        }
      }
    }
    return false;
  }

  function tokenizeFoodQuery(rawQuery) {
    const q = normalizeSearch(rawQuery);
    if (!q) return [];
    const rawTokens = q.split(' ').filter(Boolean);
    const filtered = [];
    for (let i = 0; i < rawTokens.length; i++) {
      const tk = rawTokens[i];
      if (STOP_TOKENS.has(tk)) {
        if (tk === 'с' && i > 0 && rawTokens[i - 1].startsWith('витамин')) filtered.push(tk);
        continue;
      }
      filtered.push(tk);
    }
    if (!filtered.length) return [];
    return filtered.map(expandQueryToken);
  }

  function compileFoodQueryStrict(rawQuery) {
    const tokenGroups = tokenizeFoodQuery(rawQuery);
    if (!tokenGroups.length) return null;
    return item => {
      const entry = getSearchEntry(item);
      return tokenGroups.every(alts => tokenMatchesHay(alts, entry.hay, entry.words, false));
    };
  }

  function compileFoodQuery(rawQuery) {
    const tokenGroups = tokenizeFoodQuery(rawQuery);
    if (!tokenGroups.length) return null;
    return item => {
      const entry = getSearchEntry(item);
      return tokenGroups.every(alts => tokenMatchesHay(alts, entry.hay, entry.words, true));
    };
  }

  /** @param {any[]} items @param {string} rawQuery */
  function filterFoodsTwoPass(items, rawQuery) {
    if (!normalizeSearch(rawQuery)) return items.slice();
    const strictFn = compileFoodQueryStrict(rawQuery);
    if (!strictFn) return [];
    const exactHits = items.filter(strictFn);
    if (exactHits.length > 0) return exactHits;
    const fuzzyFn = compileFoodQuery(rawQuery);
    return fuzzyFn ? items.filter(fuzzyFn) : [];
  }

  function matchesFoodQuery(item, rawQuery) {
    const fn = compileFoodQuery(rawQuery);
    return fn ? fn(item) : true;
  }

  function scoreFoodMatch(item, rawQuery, lang = 'ru', isFav = false, recentIdx = -1) {
    let score = 0;
    const q = normalizeSearch(rawQuery);
    const primary = normalizeSearch(lang === 'ru' ? (item.ru || item.en) : (item.en || item.ru));
    if (q) {
      const toks = q.split(' ').filter(Boolean);
      const firstTok = toks[0] || '';
      const firstAlts = firstTok ? expandQueryToken(firstTok) : [];
      if (primary === q) score += 120;
      else if (primary.startsWith(q)) score += 50;
      else if (primary.includes(q)) score += 26;
      const startsWithSyn = firstAlts.some(a => a !== 'кура' && primary.startsWith(a));
      if (startsWithSyn) score += (item.mode === 'exact' ? 46 : 16);
      if (firstTok && primary.startsWith(firstTok)) score += 8;
      // For broad single-word queries, strongly prefer base exact ingredients over complex dishes
      if (toks.length === 1 && item.mode === 'exact') score += 48;
      if (firstTok && (firstTok === 'прот' || firstTok.startsWith('протеин')) && /сывороточ|изолят|казеин|растительный протеин/.test(primary)) score += 55;
      // Penalize substring trap like "кура" -> "Курага" when not exact word
      if (firstTok === 'кура' && primary.startsWith('курага')) score -= 60;
    }
    if (isFav) score += 14;
    if (recentIdx >= 0) score += Math.max(2, 11 - Math.min(recentIdx, 9));
    if (Array.isArray(item.units) && item.units.length > 0) score += 3;
    return score;
  }

  function formatCountNum(n) {
    const rounded = Math.round(Number(n) * 100) / 100;
    if (!Number.isFinite(rounded)) return '0';
    return String(rounded);
  }

  function formatUnitLabel(count, unit, lang = 'ru') {
    if (!unit) return '';
    const cStr = formatCountNum(count);
    const short = lang === 'ru' ? (unit.shortRu || unit.ru || 'шт') : (unit.shortEn || unit.en || 'pc');
    const g = Math.max(1, Math.round(Number(count) * Number(unit.g)));
    const gUnit = lang === 'ru' ? 'г' : 'g';
    return `${cStr} ${short} (~${g} ${gUnit})`;
  }

  function formatApproxUnits(grams, unit, lang = 'ru') {
    if (!unit || !(unit.g > 0) || !(grams > 0)) return '';
    const cnt = Math.round((Number(grams) / Number(unit.g)) * 10) / 10;
    const short = lang === 'ru' ? (unit.shortRu || unit.ru || 'шт') : (unit.shortEn || unit.en || 'pc');
    return `${formatCountNum(cnt)} ${short}`;
  }


  function olsSlope(points) {
    const n = points.length;
    if (n < 2) return 0;
    let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) { sx += points[i].x; sy += points[i].y; }
    const mx = sx / n, my = sy / n;
    let num = 0, den = 0;
    for (let i = 0; i < n; i++) {
      const dx = points[i].x - mx;
      num += dx * (points[i].y - my);
      den += dx * dx;
    }
    return den > 0 ? num / den : 0;
  }

  function robustSlope(points) {
    const n = points.length;
    if (n < 2) return 0;
    // Non-bucketed pairwise Theil-Sen weighted by baseline length w = dx (immune to single endpoint +2kg spike & early clusters)
    const pairs = [];
    let totalW = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = points[j].x - points[i].x;
        if (dx >= 2) {
          pairs.push({ s: (points[j].y - points[i].y) / dx, w: dx });
          totalW += dx;
        }
      }
    }
    if (!pairs.length || !(totalW > 0)) return olsSlope(points);
    pairs.sort((a, b) => a.s - b.s);
    const half = totalW / 2;
    let acc = 0;
    for (let i = 0; i < pairs.length; i++) {
      acc += pairs[i].w;
      if (acc >= half) return pairs[i].s;
    }
    return pairs[pairs.length - 1].s;
  }

  /** @param {any} weights @param {any} targetWeight @param {Date|null} [refDate] */
  function computeWeightPace(weights, targetWeight, refDate = null) {
    const allRaw = computeWeightSeries(weights, 'all');
    const allSeries = refDate ? allRaw.filter(e => e.ts <= dateISOToUTC(todayISO(refDate))) : allRaw;
    if (allSeries.length < 4) return null;
    const lastAll = allSeries[allSeries.length - 1];
    const cutoffTs = lastAll.ts - 41 * 86400000;
    const series = allSeries.filter(e => e.ts >= cutoffTs);
    if (series.length < 4) return null;
    const first = series[0];
    const last = series[series.length - 1];
    const spanDays = (last.ts - first.ts) / 86400000;
    if (!(spanDays >= 14)) return null;
    // Require weigh-ins in both halves of the window to avoid high-leverage single endpoint jumps
    const midTs = first.ts + (last.ts - first.ts) / 2;
    const firstHalf = series.filter(e => e.ts <= midTs).length;
    const secondHalf = series.filter(e => e.ts > midTs).length;
    if (firstHalf < 2 || secondHalf < 2) return null;
    const t0 = first.ts;
    const slopePerDay = robustSlope(series.map(e => ({ x: (e.ts - t0) / 86400000, y: e.w })));
    const ratePerWeek = Math.round((slopePerDay * 7) * 100) / 100;
    const tw = parseNum(targetWeight);
    let etaWeeks = null;
    if (Number.isFinite(tw) && tw > 0) {
      const remain = last.avg7 - tw;
      if (remain > 0.2 && ratePerWeek < -0.05) {
        etaWeeks = Math.max(1, Math.round(remain / Math.abs(ratePerWeek)));
      } else if (remain < -0.2 && ratePerWeek > 0.05) {
        etaWeeks = Math.max(1, Math.round(Math.abs(remain) / ratePerWeek));
      }
    }
    return {
      spanDays: Math.round(spanDays),
      ratePerWeek,
      etaWeeks: (etaWeeks != null && etaWeeks <= 260) ? etaWeeks : null,
      latestTrend: last.avg7,
      weighIns: series.length
    };
  }

  function computeAdaptiveTDEE(weights, days, profile, refDate = new Date()) {
    const targets = calcTargets(profile);
    if (targets.isMinor) return { ready: false, reason: 'minor', daysRemaining: 0, weighIns: 0, weighInsRemaining: 0, loggedDays: 0, foodDaysRemaining: 0, spanDays: 0, excludedPartial: 0, balancedHalves: false };
    const todayStr = todayISO(refDate);
    const todayTs = dateISOToUTC(todayStr);
    const allSeries = computeWeightSeries(weights, 'all').filter(e => e.ts <= todayTs);
    const minSpan = 14, minWeighIns = 6, minFoodDays = 10;
    if (allSeries.length === 1 && (todayTs - allSeries[0].ts) / 86400000 > 21) {
      return { ready: false, reason: 'stale', daysRemaining: 0, weighIns: 0, weighInsRemaining: minWeighIns, loggedDays: 0, foodDaysRemaining: minFoodDays, spanDays: 0, excludedPartial: 0, balancedHalves: false };
    }
    if (allSeries.length < 2) {
      return { ready: false, reason: 'data', daysRemaining: minSpan, weighIns: allSeries.length, weighInsRemaining: Math.max(0, minWeighIns - allSeries.length), loggedDays: 0, foodDaysRemaining: minFoodDays, spanDays: 0, excludedPartial: 0, balancedHalves: false };
    }
    const lastPt = allSeries[allSeries.length - 1];
    // Reject stale data older than 21 days from refDate
    if ((todayTs - lastPt.ts) / 86400000 > 21) {
      return { ready: false, reason: 'stale', daysRemaining: 0, weighIns: 0, weighInsRemaining: minWeighIns, loggedDays: 0, foodDaysRemaining: minFoodDays, spanDays: 0, excludedPartial: 0, balancedHalves: false };
    }
    const windowDays = 42;
    const cutoffTs = lastPt.ts - (windowDays - 1) * 86400000;
    const series = allSeries.filter(e => e.ts >= cutoffTs);
    if (series.length < 2) {
      return { ready: false, reason: 'data', daysRemaining: minSpan, weighIns: series.length, weighInsRemaining: Math.max(0, minWeighIns - series.length), loggedDays: 0, foodDaysRemaining: minFoodDays, spanDays: 0, excludedPartial: 0, balancedHalves: false };
    }
    const spanDays = Math.round((series[series.length - 1].ts - series[0].ts) / 86400000);
    const startISO = series[0].date;
    const endISO = series[series.length - 1].date;
    const partialFloor = Math.max(500, Math.round(targets.minSafe * 0.5));
    let kcalSum = 0, loggedDays = 0, excludedPartial = 0;
    if (days && typeof days === 'object') {
      for (const dk of Object.keys(days)) {
        // Strict [startISO, endISO) interval: morning weigh-in on endISO does not yet reflect endISO's intake
        if (!isValidDateISO(dk) || dk >= todayStr) continue;
        if (dk < startISO || dk >= endISO) continue;
        const m = sumDayMacros(days, dk);
        if (m.count === 0) continue;
        if (m.kcal < partialFloor) { excludedPartial++; continue; }
        kcalSum += m.kcal;
        loggedDays++;
      }
    }
    const midTs = series[0].ts + (series[series.length - 1].ts - series[0].ts) / 2;
    const balancedHalves = series.filter(e => e.ts <= midTs).length >= 2 && series.filter(e => e.ts > midTs).length >= 2;
    const minCoverage = spanDays >= minSpan ? Math.max(minFoodDays, Math.ceil(spanDays * 0.7)) : minFoodDays;
    if (spanDays < minSpan || series.length < minWeighIns || loggedDays < minCoverage || !balancedHalves) {
      return {
        ready: false,
        reason: 'data',
        spanDays,
        weighIns: series.length,
        loggedDays,
        excludedPartial,
        daysRemaining: Math.max(0, minSpan - spanDays),
        weighInsRemaining: Math.max(0, minWeighIns - series.length),
        foodDaysRemaining: Math.max(0, minCoverage - loggedDays),
        balancedHalves
      };
    }
    const t0 = series[0].ts;
    const slopePerDay = robustSlope(series.map(e => ({ x: (e.ts - t0) / 86400000, y: e.w })));
    const avgIntake = kcalSum / loggedDays;
    const rawEst = Math.round(avgIntake - slopePerDay * 7700);
    const minTdee = Math.round(targets.bmr * 1.05);
    const estTdee = Math.round(clamp(rawEst, minTdee, 5500));
    const rawPal = estTdee / Math.max(1, targets.bmr);
    const impliedPal = round2(clamp(rawPal, 1.1, 2.5));
    const clamped = rawEst !== estTdee || rawPal < 1.1 || rawPal > 2.5;
    const confidence = (!clamped && spanDays >= 21 && loggedDays >= 14 && series.length >= 10) ? 'medium' : 'low';
    return {
      ready: true,
      spanDays,
      weighIns: series.length,
      loggedDays,
      excludedPartial,
      avgIntake: Math.round(avgIntake),
      ratePerWeek: round2(slopePerDay * 7),
      rawEstimatedTdee: rawEst,
      estimatedTdee: estTdee,
      formulaTdee: targets.tdee,
      diffKcal: estTdee - targets.tdee,
      impliedPal,
      clamped,
      confidence
    };
  }

  /** @param {any} ingredients @param {any} [cookedGramsOverride] */
  function computeRecipeMacros(ingredients, cookedGramsOverride = null) {
    let rawG = 0, totalKcal = 0, totalP = 0, totalF = 0, totalC = 0;
    if (Array.isArray(ingredients)) {
      for (const ing of ingredients) {
        if (!ing) continue;
        const g = Math.max(0, finiteOr(ing.grams, 0));
        if (!(g > 0)) continue;
        rawG += g;
        const k = g / 100;
        totalKcal += Math.max(0, finiteOr(ing.kcal100 != null ? ing.kcal100 : ing.kcal, 0)) * k;
        totalP += Math.max(0, finiteOr(ing.p100 != null ? ing.p100 : ing.p, 0)) * k;
        totalF += Math.max(0, finiteOr(ing.f100 != null ? ing.f100 : ing.f, 0)) * k;
        totalC += Math.max(0, finiteOr(ing.c100 != null ? ing.c100 : ing.c, 0)) * k;
      }
    }
    const ov = parseNum(cookedGramsOverride);
    const finalG = (Number.isFinite(ov) && ov >= 10) ? Math.min(MAX_FOOD_GRAMS, Math.round(ov)) : Math.round(rawG);
    const mult = finalG > 0 ? (100 / finalG) : 0;
    return {
      rawGrams: Math.round(rawG),
      finalGrams: finalG,
      total: { kcal: Math.round(totalKcal), p: round1(totalP), f: round1(totalF), c: round1(totalC) },
      per100: {
        kcal: Math.round(clamp(totalKcal * mult, 0, MAX_KCAL_PER_100G)),
        p: round1(clamp(totalP * mult, 0, MAX_MACRO_PER_100G)),
        f: round1(clamp(totalF * mult, 0, MAX_MACRO_PER_100G)),
        c: round1(clamp(totalC * mult, 0, MAX_MACRO_PER_100G))
      }
    };
  }

  return {
    computeWeightPace,
    computeAdaptiveTDEE,
    computeDayBounds,
    computeRecipeMacros,
    normalizeSearch,
    compileFoodQueryStrict,
    filterFoodsTwoPass,
    compileFoodQuery,
    matchesFoodQuery,
    scoreFoodMatch,
    formatCountNum,
    formatUnitLabel,
    formatApproxUnits,
    ALLOWED_MEALS,
    ALLOWED_PHOTO_SLOTS,
    ALLOWED_CHART_SCALES,
    MIN_AGE,
    ADULT_AGE,
    MIN_WEIGHT,
    MAX_WEIGHT,
    MAX_BACKUP_BYTES,
    MAX_PHOTO_DATA_URL_BYTES,
    MAX_FOOD_GRAMS,
    MAX_CUSTOM_FOODS,
    MAX_ITEMS_PER_DAY,
    MAX_MACRO_PER_100G,
    MAX_KCAL_PER_100G,
    MAX_DAYS,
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
    isSafeKey,
    isValidDateISO,
    isValidCalMonth,
    isValidTime,
    isValidWeight,
    checkJsonDepth,
    makeUid,
    safeImageUrl,
    cleanText,
    sanitizeWeights,
    sanitizeFoodItem,
    sanitizeDays,
    sanitizeCustomFoods,
    sanitizeStringList,
    sanitizePhotos,
    sanitizeProfile,
    mergeState,
    calcTargets,
    calcEntryMacros,
    sumDayMacros,
    getDayStatus,
    computeWeightSeries,
    compute7DayFoodStats
  };
});
