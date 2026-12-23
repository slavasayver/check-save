'use strict';

const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

const PKG_VERSION = require('../../package.json').version;
const SW_CACHE_NAME = `check-save-v${PKG_VERSION}`;

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lZ0fWQAAAABJRU5ErkJggg==',
  'base64'
);

function collectErrors(page) {
  const errors = { console: [], pageerror: [], http: [] };
  page.on('console', msg => {
    if (msg.type() === 'error') errors.console.push(msg.text());
  });
  page.on('pageerror', err => errors.pageerror.push(String(err)));
  page.on('response', res => {
    if (res.status() >= 400) errors.http.push(`${res.status()} ${res.url()}`);
  });
  return errors;
}

async function installCspProbe(page) {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', e => {
      window.__cspViolations.push({
        directive: e.violatedDirective,
        blockedURI: e.blockedURI
      });
    });
  });
}

async function enterOnboarding(page) {
  await page.goto('/');
  await expect(page.locator('#intro-screen')).toHaveClass(/intro-go/);
  await expect(page.locator('#intro-skip-btn')).toHaveText(/Пропустить|Skip/i);
  // Transient splash auto-hides at 1450ms+420ms; stability waits can miss the button window.
  await page.locator('#intro-skip-btn').dispatchEvent('click');
  await expect(page.locator('#onboarding-overlay')).not.toHaveClass(/hidden/);
  await expect(page.locator('#ob-age')).toBeVisible();
}

async function completeOnboarding(page, age = 25) {
  await enterOnboarding(page);
  await page.locator('#ob-age').fill(String(age));
  await page.locator('#ob-next').click();
  await expect(page.locator('#ob-cw')).toBeVisible();
  await page.locator('#ob-next').click();
  await expect(page.locator('#ob-def')).toBeVisible();
  await page.locator('#ob-next').click();
  await expect(page.locator('#ob-next')).toContainText(/Начать|Start/i);
  await page.locator('#ob-next').click();
  await expect(page.locator('#onboarding-overlay')).toHaveClass(/hidden/);
  const later = page.locator('#ms-later-btn');
  if (await later.isVisible().catch(() => false)) await later.click();
  await expect(page.locator('#ms-later-btn')).toHaveCount(0);
}

async function openOptionalNameDetails(page) {
  const details = page.locator('.en-details');
  if (await details.count() && !(await details.evaluate(el => el.open))) {
    await details.locator('summary').first().click();
  }
}

async function readStoredState(page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('check_save_state_v1');
    return raw ? JSON.parse(raw) : null;
  });
}

async function uploadStartPhoto(page) {
  const chooserPromise = page.waitForEvent('filechooser');
  await page.locator('.photo-slot[data-slot="start"]').click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: 'progress.png', mimeType: 'image/png', buffer: PNG_1X1 });
  await expect(page.locator('.photo-slot[data-slot="start"] img')).toBeVisible();
}

test('1. boots cleanly: zero console errors, page errors, CSP violations and HTTP 404s', async ({ page }) => {
  const errors = collectErrors(page);
  await installCspProbe(page);
  await completeOnboarding(page, 25);

  await page.locator('[data-nav="calendar"]').click();
  await expect(page.locator('.cal-grid')).toBeVisible();
  await page.locator('[data-nav="progress"]').click();
  await expect(page.locator('#weight-chart-canvas')).toBeVisible();
  await page.locator('[data-nav="today"]').click();
  await page.locator('#tab-today [data-info="protein"]').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toBeVisible();
  await page.locator('#inf-ok').click();
  await page.waitForTimeout(600);

  const cspViolations = await page.evaluate(() => window.__cspViolations || []);
  expect(cspViolations).toEqual([]);
  expect(errors.console).toEqual([]);
  expect(errors.pageerror).toEqual([]);
  expect(errors.http).toEqual([]);
});

test('2. service worker activates and app reloads offline', async ({ page, context }) => {
  await completeOnboarding(page, 25);

  await expect.poll(async () => page.evaluate(async (expectedCache) => {
    const reg = await navigator.serviceWorker.ready;
    const keys = await caches.keys();
    if (!keys.includes(expectedCache)) return false;
    const cache = await caches.open(expectedCache);
    const cached = await cache.keys();
    const hasApp = cached.some(req => /\/js\/app\.js$/.test(new URL(req.url).pathname));
    return Boolean(reg.active) && hasApp && cached.length >= 20;
  }, SW_CACHE_NAME), { timeout: 15000 }).toBe(true);

  expect(await page.evaluate(() => caches.keys())).toContain(SW_CACHE_NAME);

  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#intro-screen')).toBeVisible();
  await page.locator('#intro-skip-btn').dispatchEvent('click');
  await expect(page.locator('#app-shell')).toBeVisible();
  await expect(page.locator('[data-nav="today"]')).toBeVisible();
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(false);
});

test('3. age 16-17 onboarding locks deficit to 0% and info modals avoid deficit/fat-loss pitches', async ({ page }) => {
  await enterOnboarding(page);

  const minorToast = page.locator('#toast');
  for (const value of ['16', '', '0', '17.6']) {
    await page.locator('#ob-age').fill(value);
    await page.locator('#ob-next').click();
    await expect(minorToast).toContainText(/18/);
    await expect(page.locator('#ob-cw')).toBeVisible();
    await page.locator('#ob-back').click();
    await expect(page.locator('#ob-age')).toBeVisible();
  }

  await page.locator('#ob-age').fill('16');
  await page.locator('#ob-height').fill('172');
  await page.locator('#ob-next').click();
  await expect(page.locator('#ob-cw')).toBeVisible();
  await page.locator('#ob-next').click();
  await expect(page.locator('#ob-def')).toBeVisible();
  await expect(page.locator('#ob-def')).toBeDisabled();
  expect(await page.locator('#ob-def').inputValue()).toBe('0');
  await expect(page.locator('#onboarding-sheet')).toContainText(/0%|поддерж|Maintenance/i);

  await page.locator('#ob-next').click();
  await expect(page.locator('#ob-next')).toContainText(/Начать|Start/i);
  await page.locator('#ob-next').click();
  await expect(page.locator('#onboarding-overlay')).toHaveClass(/hidden/);
  const later = page.locator('#ms-later-btn');
  if (await later.isVisible().catch(() => false)) await later.click();

  const stored = await readStoredState(page);
  expect(stored.profile.age).toBe(16);
  expect(stored.profile.deficitPct).toBe(0);

  const pitchPattern = /сжига\w*\s+жир|похуд|дефицит\s+15|fat\s+loss|weight\s+loss|drives\s+steady|healthy\s+fat\s+loss|on\s+a\s+deficit|during\s+a\s+calorie\s+deficit/i;

  await page.locator('[data-info="kcal"]').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toBeVisible();
  let modalText = await page.locator('#modal-root .modal-sheet').innerText();
  expect(modalText).toMatch(/0%|поддерж|maintenance/i);
  expect(modalText).not.toMatch(pitchPattern);
  await page.locator('#inf-ok').click();

  await page.locator('#tab-today [data-info="protein"]').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toBeVisible();
  modalText = await page.locator('#modal-root .modal-sheet').innerText();
  expect(modalText).not.toMatch(pitchPattern);
  expect(modalText).not.toMatch(/дефицит|deficit/i);
  await page.locator('#inf-ok').click();

  await page.locator('[data-nav="calendar"]').click();
  await page.locator('[data-info="calendar"]').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toBeVisible();
  modalText = await page.locator('#modal-root .modal-sheet').innerText();
  expect(modalText).not.toMatch(pitchPattern);
  expect(modalText).not.toMatch(/дефицит|deficit/i);
  await page.locator('#inf-ok').click();
});

test('4. recipe keeps macros after custom product deletion and re-save', async ({ page }) => {
  await completeOnboarding(page, 25);
  await page.locator('[data-add-meal="breakfast"]').click();
  await expect(page.locator('#pk-list')).toBeVisible();

  await page.locator('#pk-custom-btn').click();
  await expect(page.locator('#cf-kcal')).toBeVisible();
  await openOptionalNameDetails(page);
  await expect(page.locator('#cf-ru')).toBeVisible();
  await page.locator('#cf-ru').fill('Ультратест Продукт');
  await page.locator('#cf-en').fill('ZZTestProduct');
  await page.locator('#cf-kcal').fill('300');
  await page.locator('#cf-p').fill('20');
  await page.locator('#cf-f').fill('10');
  await page.locator('#cf-c').fill('30');
  await page.locator('#cf-save').click();
  await expect(page.locator('#pk-list')).toBeVisible();

  let state = await readStoredState(page);
  const product = state.customFoods.find(cf => cf.en === 'ZZTestProduct');
  expect(product).toBeTruthy();

  await page.locator('#pk-custom-btn').click();
  await expect(page.locator('#cf-m-recipe')).toBeVisible();
  await page.locator('#cf-m-recipe').click();
  await expect(page.locator('#rcp-search')).toBeVisible();
  await page.locator('#rcp-search').fill('ZZTestProduct');
  const addProduct = page.locator(`#rcp-results [data-add-ing="${product.id}"]`);
  await expect(addProduct).toBeVisible();
  await addProduct.click();
  await expect(page.locator('#rcp-list .rcp-row')).toHaveCount(1);

  await page.locator('#rcp-search').fill('egg');
  const addEgg = page.locator('#rcp-results [data-add-ing="egg_boiled"]');
  await expect(addEgg).toBeVisible();
  await addEgg.click();
  await expect(page.locator('#rcp-list .rcp-row')).toHaveCount(2);

  await page.locator('#rcp-cooked').fill('200');
  await page.locator('#rcp-cooked').press('Tab');
  await expect(page.locator('#rcp-summary')).toBeVisible();
  await page.locator('#rcp-servings').fill('2');
  await page.locator('#rcp-servings').press('Tab');
  await expect(page.locator('#rcp-summary')).toBeVisible();
  await expect(page.locator('#rcp-summary')).not.toContainText(/\b0 ккал|0 kcal|\bP 0\b/);

  await openOptionalNameDetails(page);
  await page.locator('#cf-ru').fill('Ультратест Рецепт');
  await page.locator('#cf-en').fill('ZZTestRecipe');
  await page.locator('#cf-save').click();
  await expect(page.locator('#pk-list')).toBeVisible();

  state = await readStoredState(page);
  const recipe = state.customFoods.find(cf => cf.en === 'ZZTestRecipe');
  expect(recipe).toBeTruthy();
  expect(recipe.kcal).toBeGreaterThan(0);
  expect(recipe.p).toBeGreaterThan(0);
  expect(Array.isArray(recipe.ingredients)).toBe(true);
  expect(recipe.ingredients.length).toBe(2);

  await page.locator('#pk-search').fill('ZZTestProduct');
  await page.locator('#pk-modes [data-mode="all"]').click();
  const delProductBtn = page.locator(`[data-del-custom="${product.id}"]`);
  await expect(delProductBtn).toBeVisible();
  await delProductBtn.click();
  await expect(page.locator('#toast')).toContainText(/рецепт|recipe/i);

  state = await readStoredState(page);
  expect(state.customFoods.some(cf => cf.id === product.id)).toBe(false);
  const recipeBefore = state.customFoods.find(cf => cf.id === recipe.id);
  expect(recipeBefore.kcal).toBeGreaterThan(0);

  await page.locator('#pk-search').fill('ZZTestRecipe');
  const editRecipeBtn = page.locator(`[data-edit-custom="${recipe.id}"]`);
  await expect(editRecipeBtn).toBeVisible();
  await editRecipeBtn.click();
  await expect(page.locator('#rcp-list .rcp-row')).toHaveCount(2);
  await expect(page.locator('#rcp-summary')).not.toContainText(/\b0 ккал|0 kcal/);
  await page.locator('#cf-save').click();
  await expect(page.locator('#pk-list')).toBeVisible();

  state = await readStoredState(page);
  const recipeAfter = state.customFoods.find(cf => cf.id === recipe.id);
  expect(recipeAfter).toBeTruthy();
  expect(recipeAfter.kcal).toBeGreaterThan(0);
  expect(recipeAfter.p).toBeGreaterThan(0);
  expect(recipeAfter.f).toBeGreaterThan(0);
  expect(recipeAfter.c).toBeGreaterThan(0);
  expect(recipeAfter.ingredients.length).toBe(2);
});

test('5. backup export is valid, cancel/failure keeps lastManualBackupAt, empty-photos import warns', async ({ page }) => {
  await completeOnboarding(page, 25);
  await page.locator('[data-nav="progress"]').click();
  await uploadStartPhoto(page);

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#btn-export').click();
  const download = await downloadPromise;
  const downloadPath = await download.path();
  const exported = JSON.parse(fs.readFileSync(downloadPath, 'utf8'));
  expect(exported.app).toBe('CheckSave');
  expect(exported.state.profile).toBeTruthy();
  expect(exported.state.onboarded).toBe(true);
  expect(exported.photos.start).toBeTruthy();
  expect(exported.photos.start.dataUrl).toMatch(/^data:image\//);

  const afterExport = await readStoredState(page);
  expect(afterExport.lastManualBackupAt).toBeGreaterThan(0);
  const stampBeforeCancel = afterExport.lastManualBackupAt;

  await page.evaluate(() => {
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Filesystem: {
          writeFile: async () => ({ uri: 'file:///cache/backup.json' }),
          getUri: async () => ({ uri: 'file:///cache/backup.json' }),
          deleteFile: async () => {}
        },
        Share: { share: async () => { throw new Error('User cancelled'); } }
      }
    };
  });
  await page.locator('#btn-export').click();
  await page.waitForTimeout(150);
  expect((await readStoredState(page)).lastManualBackupAt).toBe(stampBeforeCancel);

  await page.evaluate(() => {
    window.__deletedAfterShare = [];
    window.Capacitor.Plugins.Filesystem.deleteFile = async opts => { window.__deletedAfterShare.push(opts.path); };
    window.Capacitor.Plugins.Share.share = async () => {};
  });
  await page.locator('#btn-export').click();
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__deletedAfterShare)).toEqual([]);
  const stampAfterNativeOk = (await readStoredState(page)).lastManualBackupAt;
  expect(stampAfterNativeOk).toBeGreaterThanOrEqual(stampBeforeCancel);

  await page.evaluate(() => {
    window.Capacitor.Plugins.Share.share = async () => { throw new Error('ENOSPC disk full'); };
  });
  await page.locator('#btn-export').click();
  await expect(page.locator('#toast')).toContainText(/Не удалось|Failed/i);
  expect(await page.evaluate(() => window.__deletedAfterShare.length)).toBe(1);
  expect((await readStoredState(page)).lastManualBackupAt).toBe(stampAfterNativeOk);

  await page.evaluate(() => { delete window.Capacitor; });

  const backupNoPhotos = JSON.parse(JSON.stringify(exported));
  backupNoPhotos.photos = {};
  await page.setInputFiles('#backup-file-input', {
    name: 'backup-empty-photos.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backupNoPhotos), 'utf8')
  });
  const confirmDialog = page.locator('#modal-root [role="dialog"]');
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog).toContainText(/progress photos|фото прогресса/i);
  await expect(confirmDialog).toContainText(/cleared|удалены/i);
  await page.locator('#cfm-no').click();
  await expect(page.locator('.photo-slot[data-slot="start"] img')).toBeVisible();
});

test('6. deleting a progress photo with confirmation stays deleted after reload', async ({ page }) => {
  await completeOnboarding(page, 25);
  await page.locator('[data-nav="progress"]').click();
  await uploadStartPhoto(page);

  await page.locator('#open-journey-btn').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toBeVisible();
  await page.locator('[data-del-photo="start"]').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toContainText(/Удалить это фото|Delete this progress photo/i);
  await page.locator('#cfm-no').click();
  await expect(page.locator('[data-del-photo="start"]')).toBeVisible();
  await page.locator('[data-del-photo="start"]').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toContainText(/Удалить это фото|Delete this progress photo/i);
  await page.locator('#cfm-yes').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toBeVisible();
  await expect(page.locator('[data-del-photo="start"]')).toHaveCount(0);
  await page.locator('#cmp-close').click();

  await page.reload();
  await page.locator('#intro-skip-btn').click();
  await page.locator('[data-nav="progress"]').click();
  await expect(page.locator('.photo-slot[data-slot="start"]')).toBeVisible();
  await expect(page.locator('.photo-slot[data-slot="start"] img')).toHaveCount(0);
  const idbHasStart = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('CheckSaveDB', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      return await new Promise(resolve => {
        const tx = db.transaction('photos', 'readonly');
        const r = tx.objectStore('photos').get('start');
        r.onsuccess = () => resolve(Boolean(r.result));
        r.onerror = () => resolve(false);
      });
    } finally {
      db.close();
    }
  });
  expect(idbHasStart).toBe(false);
});

test('7. day card weight edits persist and calendar updates after Escape and backdrop close', async ({ page }) => {
  await completeOnboarding(page, 25);
  await page.locator('[data-nav="calendar"]').click();
  await expect(page.locator('.cal-grid')).toBeVisible();

  const dates = await page.evaluate(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const pad = n => String(n).padStart(2, '0');
    const today = `${y}-${pad(m + 1)}-${pad(now.getDate())}`;
    const total = new Date(y, m + 1, 0).getDate();
    const others = [];
    for (let d = 1; d <= total; d++) {
      const iso = `${y}-${pad(m + 1)}-${pad(d)}`;
      if (iso !== today) others.push(iso);
    }
    return { today, first: others[0], second: others[1] };
  });

  await expect(page.locator(`[data-cal-day="${dates.first}"] .cal-wt-dot`)).toHaveCount(0);
  await page.locator(`[data-cal-day="${dates.first}"]`).click();
  await expect(page.locator('#dc-w-inp')).toBeVisible();
  await page.locator('#dc-w-inp').fill('77.77');
  await page.locator('#dc-w-save').click();
  await expect(page.locator('#dc-w-inp')).toHaveValue('77.77');
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal-root')).toHaveClass(/hidden/);
  await expect(page.locator(`[data-cal-day="${dates.first}"] .cal-wt-dot`)).toHaveCount(1);
  expect((await readStoredState(page)).weights[dates.first]).toBe(77.77);

  await expect(page.locator(`[data-cal-day="${dates.second}"] .cal-wt-dot`)).toHaveCount(0);
  await page.locator(`[data-cal-day="${dates.second}"]`).click();
  await expect(page.locator('#dc-w-inp')).toBeVisible();
  await page.locator('#dc-w-inp').fill('76.66');
  await page.locator('#dc-w-save').click();
  await expect(page.locator('#dc-w-inp')).toHaveValue('76.66');
  await page.mouse.click(5, 5);
  await expect(page.locator('#modal-root')).toHaveClass(/hidden/);
  await expect(page.locator(`[data-cal-day="${dates.second}"] .cal-wt-dot`)).toHaveCount(1);
  expect((await readStoredState(page)).weights[dates.second]).toBe(76.66);
});

test('8. a11y smoke: dialogs expose role/aria-modal and header/icon buttons have aria-label', async ({ page }) => {
  await enterOnboarding(page);
  const ob = page.locator('#onboarding-sheet');
  await expect(ob).toHaveAttribute('role', 'dialog');
  await expect(ob).toHaveAttribute('aria-modal', 'true');

  for (const id of ['#hdr-theme-btn', '#hdr-save-btn']) {
    await expect(page.locator(id)).toHaveAttribute('aria-label', /\S+/);
  }

  await completeOnboarding(page, 25);
  for (const id of ['#hdr-theme-btn', '#hdr-save-btn']) {
    await expect(page.locator(id)).toHaveAttribute('aria-label', /\S+/);
  }

  await page.locator('[data-info="kcal"]').click();
  const dialog = page.locator('#modal-root [role="dialog"]');
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(page.locator('#inf-x')).toHaveAttribute('aria-label', /\S+/);
  await expect(page.locator('#inf-ok')).toBeVisible();
  await page.locator('#inf-ok').click();

  await page.locator('[data-add-meal="breakfast"]').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toHaveAttribute('aria-modal', 'true');
  await expect(page.locator('#pk-close')).toHaveAttribute('aria-label', /\S+/);
  await page.locator('#pk-close').click();

  const unnamedButtons = await page.evaluate(() => {
    const visible = el => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    return [...document.querySelectorAll('button')]
      .filter(el => visible(el) && el.textContent.trim() === '')
      .filter(el => !(el.getAttribute('aria-label') || '').trim())
      .map(el => el.id || el.className || el.outerHTML.slice(0, 100));
  });
  expect(unnamedButtons).toEqual([]);
});

test('9. food log add/undo, today weight syncs day.targets, and zero nested interactive controls', async ({ page }) => {
  await completeOnboarding(page, 25);

  await page.locator('[data-add-meal="breakfast"]').click();
  await expect(page.locator('#pk-list')).toBeVisible();

  const nestedInRoleButton = await page.evaluate(() => {
    return [...document.querySelectorAll('[role="button"]')].filter(el => el.querySelector('button, a, input, select')).length;
  });
  expect(nestedInRoleButton).toBe(0);

  await page.locator('#pk-search').fill('egg');
  await page.locator('#pk-list [data-pick="egg_boiled"]').click();
  await expect(page.locator('#fd-save')).toBeVisible();
  await page.locator('#fd-save').click();
  await expect(page.locator('.food-row')).toHaveCount(1);

  const nestedAfterAdd = await page.evaluate(() => {
    return [...document.querySelectorAll('[role="button"]')].filter(el => el.querySelector('button, a, input, select')).length;
  });
  expect(nestedAfterAdd).toBe(0);

  const todayISO = await page.evaluate(() => {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const beforeTargets = (await readStoredState(page)).days[todayISO].targets.targetKcal;

  await page.locator('#w-input').fill('95');
  await page.locator('#w-save').click();
  const afterTargets = (await readStoredState(page)).days[todayISO].targets.targetKcal;
  expect(afterTargets).toBeGreaterThan(beforeTargets);

  await page.locator('.food-del-btn').first().click();
  await expect(page.locator('.food-row')).toHaveCount(0);
  await page.locator('.toast-undo-btn').click();
  await expect(page.locator('.food-row')).toHaveCount(1);
});

test('10. Android back button closes an open modal before exiting the app', async ({ page }) => {
  await page.addInitScript(() => {
    let backHandler = null;
    window.__exitCalls = 0;
    window.Capacitor = {
      isNativePlatform: () => false,
      Plugins: {
        App: {
          addListener(event, cb) {
            if (event === 'backButton') backHandler = cb;
            return { remove() {} };
          },
          exitApp() { window.__exitCalls++; }
        }
      }
    };
    window.__triggerBackButton = () => {
      if (typeof backHandler === 'function') backHandler({ canGoBack: false });
    };
  });

  await completeOnboarding(page, 25);
  await page.locator('[data-info="kcal"]').click();
  await expect(page.locator('#modal-root [role="dialog"]')).toBeVisible();

  await page.evaluate(() => window.__triggerBackButton());
  await expect(page.locator('#modal-root')).toHaveClass(/hidden/);
  expect(await page.evaluate(() => window.__exitCalls)).toBe(0);
});
