'use strict';

const { test, expect } = require('@playwright/test');

const IFRAME_SIZES = [
  { label: '640x480', width: 640, height: 480 },
  { label: '1280x720', width: 1280, height: 720 },
  { label: '1920x1080', width: 1920, height: 1080 }
];
const DIRECT_SIZES = [
  { label: '1280x720', width: 1280, height: 720 },
  { label: '1920x1080', width: 1920, height: 1080 }
];

function wheelPointsFor(size) {
  if (size.width === 1280 && size.height === 720) {
    return {
      center: { x: 640, y: 360 },
      left: { x: 40, y: 300 },
      right: { x: 1240, y: 300 }
    };
  }
  if (size.width === 1920 && size.height === 1080) {
    return {
      center: { x: 960, y: 540 },
      left: { x: 100, y: 500 },
      right: { x: 1820, y: 500 }
    };
  }
  return {
    center: { x: Math.round(size.width / 2), y: Math.round(size.height / 2) },
    left: { x: 30, y: Math.round(size.height * 0.625) },
    right: { x: size.width - 30, y: Math.round(size.height * 0.625) }
  };
}

async function seedAppState(page) {
  await page.evaluate(() => {
    const pad = n => String(n).padStart(2, '0');
    const now = new Date();
    const iso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const db = Array.isArray(window.FOOD_DB) ? window.FOOD_DB : [];
    const pick = id => db.find(f => f.id === id) || db[0];
    const ids = ['egg_boiled', 'chicken_breast_grilled', 'buckwheat_boiled', 'apple', 'greek_yogurt_2'];
    const times = { breakfast: '08:15', lunch: '13:05', snacks: '16:40', dinner: '19:20' };
    const counts = { breakfast: 4, lunch: 4, snacks: 4, dinner: 2 };
    const items = [];
    Object.keys(counts).forEach((meal, mi) => {
      for (let i = 0; i < counts[meal]; i++) {
        const f = pick(ids[(mi + i) % ids.length]);
        items.push({
          uid: `iframe_${meal}_${i}`,
          foodId: f.id,
          meal,
          grams: 120 + i * 25,
          time: times[meal],
          portionLabel: '',
          portionRu: '',
          portionEn: '',
          ru: f.ru,
          en: f.en,
          kcal100: f.kcal,
          p100: f.p,
          f100: f.f,
          c100: f.c
        });
      }
    });
    const profile = {
      sex: 'M',
      age: 28,
      height: 178,
      startWeight: 85.0,
      currentWeight: 77.6,
      targetWeight: 75.0,
      startDate: iso,
      pal: 1.55,
      deficitPct: 20,
      proteinPerKg: 1.8,
      useTargetForProtein: false
    };
    const targets = window.CheckSaveCore.calcTargets(profile);
    const days = {
      [iso]: {
        mealTimes: times,
        items,
        targets: { targetKcal: targets.targetKcal, proteinG: targets.proteinG }
      }
    };
    const weights = {};
    for (let i = 0; i < 14; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      weights[key] = Math.round((77.6 + i * 0.08) * 100) / 100;
    }
    localStorage.setItem('check_save_state_v1', JSON.stringify({
      version: 1,
      onboarded: true,
      lang: 'ru',
      theme: 'light',
      activeTab: 'today',
      calMonth: iso.slice(0, 7),
      chartScale: '30',
      lastManualBackupAt: Date.now(),
      profile,
      weights,
      days,
      customFoods: [],
      favorites: [],
      recent: [],
      prompts: { startDismissed: true, midDismissed: true, finalDismissed: true }
    }));
  });
}

async function openAppDirect(page, size) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await seedAppState(page);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#app-shell', { state: 'visible' });
  await page.waitForSelector('#tab-today .food-row');
  return page.mainFrame();
}

async function openAppInIframe(page, size) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await seedAppState(page);
  const appUrl = new URL('/', page.url()).href;
  await page.setContent(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>html, body { margin: 0; height: 100%; overflow: hidden; } iframe { display: block; border: 0; }</style>
</head>
<body><iframe id="app-frame" src="${appUrl}" width="${size.width}" height="${size.height}" scrolling="no"></iframe></body>
</html>`, { waitUntil: 'load' });
  await expect.poll(() => page.frames().length).toBeGreaterThanOrEqual(2);
  const frame = page.frames().find(f => f !== page.mainFrame());
  if (!frame) throw new Error('iframe frame not found');
  await frame.waitForSelector('#app-shell', { state: 'visible' });
  await frame.waitForSelector('#tab-today .food-row');
  return frame;
}

async function mainScrollMetrics(frame) {
  return frame.evaluate(() => {
    const el = document.querySelector('.main-scroll');
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const navRect = document.querySelector('.bottom-nav-wrap').getBoundingClientRect();
    return {
      scrollTop: el.scrollTop,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      maxScrollTop: el.scrollHeight - el.clientHeight,
      scrollbarWidth: cs.scrollbarWidth,
      overflowY: cs.overflowY,
      overflowX: cs.overflowX,
      rectTop: rect.top,
      rectBottom: rect.bottom,
      rectLeft: rect.left,
      rectWidth: rect.width,
      navTop: navRect.top,
      navBottom: navRect.bottom,
      docScrollHeight: document.documentElement.scrollHeight,
      docScrollTop: document.scrollingElement ? document.scrollingElement.scrollTop : 0,
      innerHeight: window.innerHeight,
      bodyOverflowY: getComputedStyle(document.body).overflowY
    };
  });
}

async function layoutMetrics(frame) {
  return frame.evaluate(() => {
    const read = sel => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { width: r.width, left: r.left };
    };
    return {
      viewportWidth: window.innerWidth,
      shell: read('#app-shell'),
      header: read('.app-header'),
      mainScroll: read('.main-scroll'),
      section: read('.main-scroll > section:not(.hidden)'),
      bottomNav: read('.bottom-nav-wrap')
    };
  });
}

async function resetMainScroll(frame) {
  await frame.evaluate(() => {
    const el = document.querySelector('.main-scroll');
    if (el) el.scrollTop = 0;
  });
  await frame.waitForTimeout(60);
}

async function expectWheelScrollsAt(page, frame, point, label) {
  await resetMainScroll(frame);
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(100);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(160);
  const m = await mainScrollMetrics(frame);
  expect(m.scrollTop, `${label} wheel at (${point.x}, ${point.y})`).toBeGreaterThan(0);
  expect(m.docScrollTop).toBe(0);
  return m;
}

async function scrollMainToBottom(page, frame, point) {
  const box = await frame.locator('.main-scroll').boundingBox();
  if (!box) throw new Error('.main-scroll is not visible');
  const x = point ? point.x : box.x + box.width / 2;
  const y = point ? point.y : box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.waitForTimeout(100);
  for (let i = 0; i < 15; i++) {
    const atBottom = await frame.evaluate(() => {
      const el = document.querySelector('.main-scroll');
      return Boolean(el) && el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
    });
    if (atBottom) return;
    await page.mouse.wheel(0, Math.max(500, Math.round(box.height * 0.9)));
    await page.waitForTimeout(90);
  }
}

async function wheelOver(page, frame, selector, deltaY) {
  const box = await frame.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} is not visible`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(100);
  await page.mouse.wheel(0, deltaY);
  await page.waitForTimeout(150);
}

async function wheelUntilFullyVisible(page, frame, locator, point, deltaY = 280, maxSteps = 30) {
  await resetMainScroll(frame);
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(100);
  let state = null;
  for (let i = 0; i < maxSteps; i++) {
    state = await locator.evaluate(el => {
      const r = el.getBoundingClientRect();
      const main = document.querySelector('.main-scroll').getBoundingClientRect();
      const nav = document.querySelector('.bottom-nav-wrap').getBoundingClientRect();
      const bottomLimit = Math.min(nav.top, window.innerHeight);
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
        mainTop: main.top,
        navTop: nav.top,
        viewportWidth: window.innerWidth,
        fullyVisible: r.height > 0 && r.width > 0 && r.left >= -1 && r.right <= window.innerWidth + 1 && r.top >= main.top - 1 && r.bottom <= bottomLimit + 1
      };
    });
    if (state.fullyVisible) return state;
    await page.mouse.wheel(0, deltaY);
    await page.waitForTimeout(130);
  }
  throw new Error(`Locator did not become fully visible after wheel scrolling: ${JSON.stringify(state)}`);
}

async function dinnerMetrics(frame) {
  return frame.evaluate(() => {
    const cards = [...document.querySelectorAll('#tab-today .meal-card')];
    const card = cards[cards.length - 1];
    const r = card.getBoundingClientRect();
    const main = document.querySelector('.main-scroll').getBoundingClientRect();
    const nav = document.querySelector('.bottom-nav-wrap').getBoundingClientRect();
    return {
      text: card.textContent || '',
      top: r.top,
      bottom: r.bottom,
      mainTop: main.top,
      navTop: nav.top,
      viewportHeight: window.innerHeight
    };
  });
}

for (const size of IFRAME_SIZES) {
  test(`inner scroll with hidden scrollbar works in ${size.label} iframe with scrolling="no"`, async ({ page }) => {
    const frame = await openAppInIframe(page, size);
    const points = wheelPointsFor(size);
    const iframe = page.locator('#app-frame');
    await expect(iframe).toHaveAttribute('scrolling', 'no');
    expect(await iframe.evaluate(el => ({ width: el.clientWidth, height: el.clientHeight }))).toEqual({
      width: size.width,
      height: size.height
    });

    let m = await mainScrollMetrics(frame);
    expect(m.scrollbarWidth).toBe('none');
    expect(m.overflowY).toBe('auto');
    expect(m.overflowX).toBe('hidden');
    expect(m.bodyOverflowY).toBe('hidden');
    expect(m.docScrollHeight).toBeLessThanOrEqual(m.innerHeight + 1);
    expect(m.scrollHeight).toBeGreaterThan(m.clientHeight);

    const layout = await layoutMetrics(frame);
    expect(layout.shell.width).toBe(size.width);
    expect(layout.mainScroll.width).toBe(size.width);
    expect(layout.mainScroll.left).toBe(0);
    expect(layout.section.width).toBeLessThanOrEqual(520.5);
    expect(layout.header.width).toBeLessThanOrEqual(520.5);
    expect(layout.bottomNav.width).toBeLessThanOrEqual(520.5);

    await expectWheelScrollsAt(page, frame, points.center, 'Today center');
    await expectWheelScrollsAt(page, frame, points.left, 'Today left empty field');
    await expectWheelScrollsAt(page, frame, points.right, 'Today right empty field');

    await resetMainScroll(frame);
    await scrollMainToBottom(page, frame, points.left);
    m = await mainScrollMetrics(frame);
    expect(m.scrollTop).toBeGreaterThan(0);
    expect(m.scrollTop).toBeGreaterThanOrEqual(m.maxScrollTop - 1);
    expect(m.docScrollTop).toBe(0);

    const dinner = await dinnerMetrics(frame);
    expect(dinner.text).toMatch(/Ужин|Dinner/);
    expect(dinner.top).toBeGreaterThanOrEqual(dinner.mainTop);
    expect(dinner.bottom).toBeLessThanOrEqual(dinner.navTop + 1);
    expect(dinner.bottom).toBeLessThanOrEqual(dinner.viewportHeight);

    await frame.locator('[data-nav="calendar"]').click();
    await frame.waitForSelector('.cal-grid');
    m = await mainScrollMetrics(frame);
    expect(m.scrollTop).toBe(0);
    if (m.scrollHeight > m.clientHeight) {
      await scrollMainToBottom(page, frame);
      m = await mainScrollMetrics(frame);
      expect(m.scrollTop).toBeGreaterThan(0);
      expect(m.scrollTop).toBeGreaterThanOrEqual(m.maxScrollTop - 1);
    } else {
      expect(m.maxScrollTop).toBe(0);
      expect(m.scrollTop).toBe(0);
    }

    await frame.locator('[data-nav="progress"]').click();
    await frame.waitForSelector('#weight-chart-canvas');
    await frame.waitForTimeout(300);
    m = await mainScrollMetrics(frame);
    expect(m.scrollTop).toBe(0);
    expect(m.scrollbarWidth).toBe('none');
    expect(m.scrollHeight).toBeGreaterThan(m.clientHeight);

    await expectWheelScrollsAt(page, frame, points.center, 'Progress center');
    await expectWheelScrollsAt(page, frame, points.left, 'Progress left empty field');
    await expectWheelScrollsAt(page, frame, points.right, 'Progress right empty field');

    await resetMainScroll(frame);
    const canvasBox = await frame.locator('#weight-chart-canvas').boundingBox();
    expect(canvasBox).not.toBeNull();
    await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
    await page.waitForTimeout(100);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(160);
    m = await mainScrollMetrics(frame);
    expect(m.scrollTop, 'wheel directly over progress weight canvas').toBeGreaterThan(0);
    expect(m.docScrollTop).toBe(0);

    await resetMainScroll(frame);
    await scrollMainToBottom(page, frame, points.left);
    m = await mainScrollMetrics(frame);
    expect(m.scrollTop).toBeGreaterThan(0);
    expect(m.scrollTop).toBeGreaterThanOrEqual(m.maxScrollTop - 1);

    await frame.locator('[data-nav="progress"]').click();
    await expect.poll(() => frame.evaluate(() => document.querySelector('.main-scroll').scrollTop), { timeout: 5000 }).toBe(0);

    await frame.locator('[data-nav="today"]').click();
    await frame.waitForSelector('#tab-today .food-row');

    await frame.locator('#tab-today [data-add-meal="breakfast"]').click();
    await frame.waitForSelector('#pk-body');
    await page.waitForTimeout(400);
    const picker = await frame.evaluate(() => {
      const el = document.getElementById('pk-body');
      return {
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        scrollbarWidth: getComputedStyle(el).scrollbarWidth
      };
    });
    expect(picker.scrollHeight).toBeGreaterThan(picker.clientHeight);
    expect(picker.scrollbarWidth).toBe('none');
    await wheelOver(page, frame, '#pk-body', 450);
    await expect.poll(() => frame.evaluate(() => document.getElementById('pk-body').scrollTop)).toBeGreaterThan(0);
    await frame.locator('#pk-close').click();

    await frame.locator('#tab-today [data-add-meal="breakfast"]').click();
    await frame.waitForSelector('#pk-list');
    await frame.locator('#pk-custom-btn').click();
    await frame.waitForSelector('#cf-ru');
    await frame.locator('#cf-m-recipe').click();
    await frame.waitForSelector('#rcp-search');
    await frame.locator('#rcp-search').fill('egg');
    await frame.waitForSelector('#rcp-results [data-add-ing]');
    const recipe = await frame.evaluate(() => {
      const el = document.getElementById('rcp-results');
      return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
    });
    expect(recipe.scrollHeight).toBeGreaterThan(recipe.clientHeight);
    await wheelOver(page, frame, '#rcp-results', 300);
    await expect.poll(() => frame.evaluate(() => document.getElementById('rcp-results').scrollTop)).toBeGreaterThan(0);
  });
}

for (const size of DIRECT_SIZES) {
  test(`direct www scroll with hidden scrollbar works at ${size.label}`, async ({ page }) => {
    const frame = await openAppDirect(page, size);
    const points = wheelPointsFor(size);

    let m = await mainScrollMetrics(frame);
    expect(m.scrollbarWidth).toBe('none');
    expect(m.overflowY).toBe('auto');
    expect(m.overflowX).toBe('hidden');
    expect(m.bodyOverflowY).toBe('hidden');
    expect(m.docScrollHeight).toBeLessThanOrEqual(m.innerHeight + 1);
    expect(m.scrollHeight).toBeGreaterThan(m.clientHeight);

    const layout = await layoutMetrics(frame);
    expect(layout.shell.width).toBe(size.width);
    expect(layout.mainScroll.width).toBe(size.width);
    expect(layout.mainScroll.left).toBe(0);
    expect(layout.section.width).toBeLessThanOrEqual(520.5);
    expect(layout.header.width).toBeLessThanOrEqual(520.5);
    expect(layout.bottomNav.width).toBeLessThanOrEqual(520.5);

    await expectWheelScrollsAt(page, frame, points.center, 'direct Today center');
    await expectWheelScrollsAt(page, frame, points.left, 'direct Today left empty field');
    await expectWheelScrollsAt(page, frame, points.right, 'direct Today right empty field');

    await resetMainScroll(frame);
    await scrollMainToBottom(page, frame, points.left);
    m = await mainScrollMetrics(frame);
    expect(m.scrollTop).toBeGreaterThan(0);
    expect(m.scrollTop).toBeGreaterThanOrEqual(m.maxScrollTop - 1);
    expect(m.docScrollTop).toBe(0);

    const dinner = await dinnerMetrics(frame);
    expect(dinner.text).toMatch(/Ужин|Dinner/);
    expect(dinner.top).toBeGreaterThanOrEqual(dinner.mainTop);
    expect(dinner.bottom).toBeLessThanOrEqual(dinner.navTop + 1);
    expect(dinner.bottom).toBeLessThanOrEqual(dinner.viewportHeight);

    await frame.locator('[data-nav="progress"]').click();
    await frame.waitForSelector('#weight-chart-canvas');
    await frame.waitForTimeout(300);
    m = await mainScrollMetrics(frame);
    expect(m.scrollTop).toBe(0);
    expect(m.scrollHeight).toBeGreaterThan(m.clientHeight);
    expect(m.scrollbarWidth).toBe('none');

    const profileTitle = frame.locator('#tab-progress .card .bold', { hasText: 'Профиль и план' }).first();
    await expect(profileTitle).toContainText('Профиль и план');
    const titleState = await wheelUntilFullyVisible(page, frame, profileTitle, points.left);
    expect(titleState.fullyVisible).toBe(true);
    expect(titleState.top).toBeGreaterThanOrEqual(titleState.mainTop - 1);
    expect(titleState.bottom).toBeLessThanOrEqual(titleState.navTop + 1);
    m = await mainScrollMetrics(frame);
    expect(m.scrollTop).toBeGreaterThan(0);
    expect(m.docScrollTop).toBe(0);
  });
}
