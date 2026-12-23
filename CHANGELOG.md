# Changelog

## [1.3.2] - 2026-12-23
### Search Accuracy, Safety Bounds & Cleanup
- **Collision-free search:** added two-pass exact-first filtering (`filterFoodsTwoPass`) so queries such as «сырники», fried eggs, «зефир», «кола», and «сырок» no longer collide with «сыр», boiled eggs, «кефир», «шоколад», or «бекон»; search now indexes household units (egg sizes `С0/С1/С2`) and ignores filler prepositions while preserving typo fallback.
- **Settings & targets:** fixed `prof.sex` being mutated before validation in Settings; tightened the adult-deficit green lower bound to at most 600 kcal below target (`targetKcal - 600`); raised the backup reminder threshold to 7 logged days.
- **UX & copy:** removed the start-photo popup right after onboarding and moved focus to the header; simplified action/backup wording and storage warning messages.
- **Android & CSS:** removed the unused `google-services` classpath from `android/build.gradle`; set `dependenciesInfo { includeInApk = false; includeInBundle = false }`; fixed the stray brace in `www/styles.css` and confirmed balanced braces with `.intro-mark` free of bottom margin.
- **Tests:** added v1.3.2 regression tests for search collisions/units/prepositions and the 600 kcal adult-deficit floor; updated boot and E2E checks for the removed start-photo prompt.
- **Store metadata:** added Fastlane changelogs `19` for `en-US` and `ru-RU`.
- **Version bump:** `1.3.2` (`versionCode 19`) and Service Worker cache `check-save-v1.3.2`; `SECURITY.md` supported range updated to `1.3.x`.

## [1.3.1] - 2026-12-23
### Minimal Icon-Only Launch Intro
- **Simplified intro:** removed the splash title, tagline, author credit, and "Skip" button; the launch screen now shows only the animated app icon and dismisses automatically after 360ms + 220ms, on tap, or instantly with `prefers-reduced-motion`.
- **Cleanup & tests:** removed unused intro markup, styles, and skip-button test references; updated boot and E2E checks for the icon-only intro.
- **Store metadata:** added Fastlane changelog `18` for `en-US` and `ru-RU`.
- **Version bump:** `1.3.1` (`versionCode 18`) and Service Worker cache `check-save-v1.3.1`.

## [1.3.0] - 2026-12-23
### Protein Range, Smarter Deficit, Search & Android Release Polish
- **Protein & targets:** protein range expanded to `0.8–2.2 g/kg` (presets `1.0–2.0 g/kg`); added a smart deficit-aware daily threshold (safety floor `1200/1500 kcal` and `70%` of target); weight pace and adaptive Theil–Sen TDEE now require at least 14 days of data.
- **Database & search:** app database expanded to **1 234** items (**933** exact ingredients + **301** dishes, **515** with household measures); improved typo/slang-tolerant exact-first search and added **24** dishes from popular Russian restaurant chains. The separate **`checksave-ru-nutrition-bench` v1.1.1** dataset contains **1 210** items.
- **Reliability & UX:** atomic photo import/restore in a single IndexedDB transaction; empty placeholders and decimal comma/keypad support in "+ Custom"; smoother recipe editor; language selector moved to Settings; faster intro; larger fonts and 50+ tap targets/buttons; Fastlane Android store metadata (`en-US`, `ru-RU`, changelog `17`).
- **Android & tests:** verified zero `<uses-permission>`, `allowBackup="false"`, and `enableOnBackInvokedCallback="true"` in `AndroidManifest.xml`; added regression tests for v1.3.0 targets, search, storage/photo recovery, and modal back navigation.
- **Version bump:** `1.3.0` (`versionCode 17`) and Service Worker cache `check-save-v1.3.0`.

## [1.2.5] - 2026-12-21
### Expanded Food Database, Reliability & Android/RuStore Audit
- **Expanded food database:** 1210 products (933 exact ingredients + 277 dishes) and 515 household unit mappings, with Atwater-validated macros, new search synonyms, and a WeakMap-backed search haystack cache.
- **Bug fixes:** backup import/restore rollback guard, double-tap guards for food and custom-food save buttons, recipe ingredient result limit `8 → 12`, `etaWeeks` pluralization fix, DST-safe noon guard for 7-day stats, recipe cooked-weight clamp to `MAX_FOOD_GRAMS`, and `dayMaxItemsErr` handling.
- **Android WebView / RuStore 2026:** safe-area fallback variables for WebView `<140`, `android:enableOnBackInvokedCallback="true"`, `adjustResize`, minor RU compliance (ФЗ-168) wording/label fixes, and localized comparison alt text.
- **Tests & CI:** added `tests/audit-2026.test.js` covering the 1210-item DB, Atwater balance, 515 units, search performance/synonyms, extreme inputs, i18n parity and Android/RuStore checks; added it to `npm test`.
- **Version bump:** `1.2.5` (`versionCode 15`) and Service Worker cache `check-save-v1.2.5`.

## [1.2.4] - 2026-12-20
### Security, Accessibility & Reliability Patch
- **Strict zero-inline-style CSP:** `www/index.html` now enforces `style-src 'self'` without `'unsafe-inline'`; inline `style="..."` attributes were moved to utility classes in `www/styles.css`, and static checks reject inline styles and loosened CSP.
- **Accessibility & focus containment:** modals and onboarding set `inert`/`aria-hidden` on the app shell, focus the first control on open, restore focus on close, and trap `Tab`/`Shift+Tab`; nested interactive controls were removed from food rows and picker items; missing labels/aria-labels and chart tooltip classes were added.
- **Intro screen & reduced motion:** intro now triggers visibility animations via `.intro-go` with a localized skip label, faster launch timing, and immediate skip when `prefers-reduced-motion: reduce` is set.
- **Food, onboarding & targets consistency:** changing today's weight re-stamps the day's target snapshot for logged foods; gain goals default onboarding deficit to 0% while respecting manual selection; extreme calorie/macro targets preserve fat and carb floors; progress pace ignores multi-year gaps.
- **Data & storage hardening:** `resetAll()` locks concurrent `saveState()` and `flushNativePending()` writes while clearing IndexedDB; `sanitizeDays()` keeps the newest 5000 days; profile sanitization treats missing/invalid age as minor; photo restore/import verifies IndexedDB writes and rolls back failed comparison deletion state.
- **Service Worker & charts:** navigation serves `index.html` from the active versioned cache first, with `skipWaiting()` driven only by a `SKIP_WAITING` message; weight chart hides its tooltip and clears pointer handlers on sparse data, and touch tooltips auto-hide.
- **Release & verification:** the release workflow builds and uploads `CheckSave.aab` alongside the APK and gates release publishing on a Playwright E2E job for `v*` tags; added regression tests for strict CSP, reset races, sanitization limits, gain-goal onboarding, food-log target sync, undo, and nested interactive controls.
- **Version bump:** `1.2.4` (`versionCode 14`) and Service Worker cache `check-save-v1.2.4`.

## - 2026-12-20
### v1.2.3 — Native ActionBar removal & design polish
- **Removed native "Check Save" ActionBar:** `MainActivity` now installs the splash screen, applies `AppTheme.NoActionBar`, and hides the support action bar; all three theme styles (light and night) explicitly disable both framework and AppCompat action bars/titles.
- **Design system polish:** tinted hairline shadows for cards and floating elements, borderless `.card`/`.macro-bento`, transparent `.chart-wrap`, concentric radii, tabular numerals, larger page title, live green status dot, unified 38px header buttons with shield save icon, 18px floating tabbar bottom clearance with 18px glass blur, legend swatches, and unified tactile press transitions.
- **Weight chart DataViz:** full-width canvas sizing, refined padding, horizontal-only hairline grid, clean Y ticks, halo behind the goal label, raw weigh-in dots for up to 21 entries, smooth quadratic 7-day trend curve, and soft halo on the latest trend point.
- **Progress stats:** split values and units via `.stat-num` / `.stat-unit`, and replaced unicode legend glyphs with swatch elements.

## [1.2.2] - 2026-12-20
### Round 2 Red-Team Audit Fixes
- **Fixed (P0) native backup export:** `exportBackup()` no longer deletes the temporary `CACHE` file in `finally` right after `Share.share()`; the file is deleted on error/cancel, stale `check-save-backup-*.json` files older than 24 hours are purged on startup, and all temporary backups are cleared on `resetAll()`.
- **Fixed (P0) reset/backup races:** `savePhoto()` and `deletePhoto()` capture `backupGen` before awaiting IndexedDB operations, preventing `photos-backup.json` resurrection after `resetAll()`; `writeNativeStateNow()`/`writeNativePhotosNow()` clear pending timers, serialize writes, and use atomic `.tmp + rename` writes.
- **Fixed (P1) Service Worker isolation:** `sw.js` now purges only `check-save-*` caches, ignores redirected responses, refuses to cache `text/html` for static assets, and returns `503` when both network and cache miss.
- **Fixed (P1) data validation and storage hardening:** raised `MAX_BACKUP_BYTES` to `25 MB`; `sanitizeProfile()` fails closed for an explicitly invalid `age`; `sanitizeDays()` deduplicates item `uid`s; `openDB()` honors `idbRetryAfter`; `loadAllData()` passes `reservedFoodIds`; localStorage/IndexedDB access uses safe getters; `app.js` uses `Core.makeUid()`.
- **Fixed (P1) modal focus and photo deletion:** the focus trap captures `Tab` from outside the modal; `confirmModal()` supports `onCancel` (cancelling photo deletion returns to comparison), and failed photo deletion rolls back the in-memory photo.
- **Fixed (P1) custom foods and recipes:** `food.js` remaps `cat` when switching modes (`exact` ↔ `dish`/`recipe`), preserves `missingRef` without zeroing its macro snapshot, restores `favorites`/`recent` on Undo, and enforces limits of 200 items per day / 1000 custom foods.
- **Fixed (P1) progress views and photos:** `views.js` colors `periodDelta`/`pace` correctly for `isGainGoal`, no longer mutates `prof.sex` before saving, and wraps `resetAll`/import/`rec-restore` in `try/catch`; `photos.js` guards `weight > 0` in `calcJourneyStats()`.

### Improved
- **Accessibility & theming:** WCAG AA contrast for `--protein`/`--gold`, `color-scheme`, `@media (max-width: 350px)`, larger `.info-btn` hit area, and `aria-current="page"` on the active nav tab.
- **Performance & Android startup:** `charts.js` computes min/max in O(N); removed deprecated `statusBarColor`/`navigationBarColor` from `values/styles.xml` and added `values-night/colors.xml` + `values-night/styles.xml`.
- **Docs & CI:** `PRIVACY.md` documents external links and temporary `CACHE` exports; both workflows now have `concurrency`, `timeout-minutes`, and `persist-credentials: false`; release job refuses unsigned tag builds and keeps `id-token: write` / `attestations: write` only in the `release` job.

## v1.2.1 (2026-12-20)
### Security, Safety & Reliability
- **Removed dead Android media permissions:** dropped legacy storage/camera declarations; photo uploads rely solely on the Android System Photo Picker (`<input type="file" accept="image/*">`) with zero runtime media permissions and no `INTERNET` permission.
- **Closed three age 16–17 protection bypasses:** onboarding, Settings, and profile sanitization now treat empty, zero, negative, fractional, and under-18 values as minors (floored to age 16) and permanently lock the deficit selector to `0%` (maintenance/TDEE), removing the previous ways to unlock a deficit.
- **Hardened recipe and dish editing:** recipes keep ingredient macro snapshots and original category when a custom ingredient is deleted, warn when a used custom product is removed, avoid double portion suffixes on re-edit, and save in place instead of duplicating. Missing ingredient references are flagged instead of zeroing macros.
- **IndexedDB transactions:** added `tx.onabort` handling to `idbPut`, `idbDelete`, `idbClear`, and read helpers so aborted transactions surface as failures/diagnostics instead of hanging.
- **Backup export/import protections:** failed or cancelled exports no longer shift `lastManualBackupAt`; importing a backup with `photos: {}` while progress photos exist now requires explicit confirmation that existing photos will be cleared.
- **Service Worker offline hardening:** 4-second navigation timeout for flaky networks, plus removal of the navigation cache overwrite that caused split-brain mismatches between cached `index.html` and versioned JS/CSS assets. Bumped cache to `check-save-v1.2.1`.
- **Accessibility & WCAG AA Light:** modals/onboarding expose `role="dialog"` and `aria-modal="true"` with focus trap and focus restore, header/icon buttons have `aria-label`s, focus outlines and contrast were improved in the Light theme, and minor-mode info modals avoid deficit/fat-loss promotion.

### Verification
- Added ESLint 10 and TypeScript `checkJs` checks (`0 errors, 0 warnings`) and wired them into `.github/workflows/build-apk.yml`.
- Added a Playwright E2E suite (`tests/e2e/app.spec.js`) covering clean boot/CSP/404s, offline Service Worker reload, age 16–17 onboarding and minor-safe info modals, recipe preservation, backup/import safety, photo deletion persistence, day-card/calendar updates, and accessibility smoke checks.

## v1.2.0 (2026-12-20)
### Architecture & Security Hardening
- **Modular zero-bundler architecture:** decomposed the 3,665-line `www/index.html` monolith into a 144-line semantic shell (`6 KB`) plus `www/styles.css` and 10 focused modules under `www/js/` (`icons.js`, `i18n.js`, `storage.js`, `charts.js`, `photos.js`, `modals.js`, `food.js`, `views.js`, `onboarding.js`, `app.js`). Zero inline `<script>` and zero inline `<style>`.
- **Strict Content Security Policy (CSP):** enforced `default-src 'self'; script-src 'self'; object-src 'none'; connect-src 'self'; worker-src 'self'; base-uri 'self'; form-action 'self'` directly in `www/index.html` (defense-in-depth alongside zero `INTERNET` permission on Android).
- **Split private native auto-backup (`www/js/storage.js`):** extracted a UMD, Node-testable persistence module that separates lightweight `CheckSave/state-backup.json` from heavy `CheckSave/photos-backup.json` (photos are no longer re-serialized on every meal/theme edit), preserves read-only migration from legacy `autosave.json`, prevents reset resurrection races, and removes all silent empty `catch {}` blocks in favor of structured `logWarn()` diagnostics.
- **Adaptive photo compression (`www/js/photos.js`):** progressively steps down dimensions/JPEG quality if needed so every photo stays within the 4 MB backup budget.
- **Full recipe editing:** editing a saved multi-ingredient recipe now restores its full `ingredients` list, cooked weight, and servings count and updates the recipe in place (instead of creating duplicates or stripping ingredients).
- **Proportional time-axis helper (`www/js/charts.js`):** extracted `computeTimeAxisX()` and added UTC-safe `calcJourneyStats()`.
- **Expanded verification & tooling:** added `tests/storage.test.js` (5 persistence/race/migration/timeout tests), `tests/app-boot.test.js` (full VM integration boot of all 13 scripts in `index.html` order), upgraded `tests/check-static.js` to enforce CSP + zero inline scripts/styles + zero empty catches + full SW precache coverage; added `// @ts-check` JSDoc typing, `tsconfig.json`, `eslint.config.mjs`, `.editorconfig`, and `.github/dependabot.yml`.
- Bumped Service Worker cache to `check-save-v1.2.0` precaching all modular JS/CSS assets.

## v1.1.2 (2026-12-20)
### Security & Critical Bug Fixes
- **Fixed 16–17 age protection bypass:** `Core.sanitizeProfile()`, onboarding (`showOnboarding()`), and Settings no longer overwrite ages `16–17` to `18`. Ages `16–17` now persist properly and remain permanently locked to Maintenance (`0%`, TDEE) with disabled deficit selector; calorie deficits (`-15% / -20% / -25%`) require `18+`.
- **Fixed invalid date & time validation:** `isValidDateISO()` now validates real calendar dates via `Date.UTC` (rejecting `"2026-99-99"`, `"2026-02-29"` on non-leap years, etc.) and `isValidTime()` validates `00:00–23:59`. Weight trend calculations now use UTC timestamps to avoid DST shifts.
- **Fixed physical macro & kcal caps:** lowered `MAX_MACRO_PER_100G` from `1000` to `100` and `MAX_KCAL_PER_100G` from `1000` to `900` across sanitizers, recipe builder, and custom food creator; capped `safeImageUrl` photo limit to `4 MB` so 3 photos never exceed `MAX_BACKUP_BYTES` (`15 MB`); capped `sanitizeDays()` to `5000` entries.
- **Removed unencrypted auto-backup writes to public `DOCUMENTS`:** native auto-recovery now writes strictly inside app-private `DATA` storage (legacy `DOCUMENTS` reads remain compatible for migration/cleanup).
- **Fixed reset race condition & native export false toast:** `nativeBackupGen++` now runs synchronously before `await idbClear()` and awaits in-flight native writes; failed Capacitor exports now show `exportErr` instead of falling through to a broken web blob download with a fake success toast.
- **Guarded IndexedDB cold-start timeout:** `saveState()` no longer risks overwriting IndexedDB with partial/empty data after a transient 2.5s `openDB()` timeout.
- **Hardened CI & Android config:** restricted release APK signing and SLSA attestation in `build-apk.yml` strictly to `v*` release tags; added `android:dataExtractionRules` (`data_extraction_rules.xml`), explicit `targetSdkVersion`, `shrinkResources true`, and closed `FileInputStream` in `build.gradle`; removed `window.__CheckSaveDebug` from production.
- **Cleaned up `tests/check-static.js` & `package.json`:** removed old alias strings from public static checks, added checks for `CACHE_NAME`, `MAX_MACRO_PER_100G`, `dataExtractionRules`, debug leaks, and tag-only signing; moved `@capacitor/cli` to `devDependencies`.

### UX & Performance
- **Added Edit & Delete (with Undo) for custom foods & recipes** right inside the Food Picker.
- **Fixed `drawWeightChart()` X-axis** to scale proportionally by real time (`pt.ts`) instead of array index.
- **Precomputed smart search (`compileFoodQuery()`)** once per keystroke instead of per item; bumped Service Worker to `check-save-v1.1.2` with Network-First navigation + offline fallback; split `manifest.webmanifest` `"any"` and `"maskable"` icon entries.

## v1.1.1 (2026-12-19)
### Bug Fixes (Real Phone Dogfooding)
- **Undo toast mobile overflow:** constrained `#toast` to `max-width: calc(100vw - 24px)`, added single-line ellipsis truncation on `.toast-msg`, `flex-shrink: 0` on the Undo button, and shortened long food names in delete toasts so the Undo button never leaves the screen.
- **«Как вчера» card layout:** moved the `↺ Как вчера (N)` chip into `.meal-meta-row` and replaced redundant wrapped `"Нет записей"` text so empty meal cards stay single-line and clean on narrow Android screens.
- **Exact `0.01 kg` weight precision:** replaced `round1` with `round2` across weight storage, profile, charts, deltas, and inputs (`step="0.01"`, widened `.weigh-inp` to `64px`) so smart-scale weights like `77.65 kg` are preserved instead of rounded to `77.7 kg`.
- **Per-item timestamps for Snacks (`Перекусы`):** removed the single shared header time picker for snacks, defaulted new snacks to the current time (`nowTimeStr()`), sorted logged snacks chronologically, and displayed each snack's individual `HH:MM` timestamp on its row.
- Added `<link rel="icon" type="image/png" href="icons/icon-192.png">` to eliminate `/favicon.ico` 404 console noise.
- Bumped PWA Service Worker cache to `check-save-v1.1.1`.

## v1.1.0 (2026-12-19)
### Major UX & Offline PWA Upgrade
- **Installable Offline PWA (`www/manifest.webmanifest`, `www/sw.js`, `www/icons/*`):** iOS Safari & desktop/Android browsers now cache the full app shell and fonts for true airplane-mode offline usage (Service Worker skipped inside native Capacitor APK).
- **Multi-Ingredient Recipe Builder (`+ Custom → Recipe`):** combine 2+ foods from the 1 210-item database with live ingredient search, editable final cooked weight, servings count, and auto-calculated total & per-100g macros. Saved cleanly as a reusable dish (`mode: 'dish'`).
- **Historical Daily Target Snapshots:** days now record the `targetKcal` and `proteinG` active when logged, so changing your goal later never retroactively recolors past green calendar days (editing Settings updates today's snapshot only).
- **Weight Pace & ETA Projection:** Progress screen now shows 7-day-trend pace (`kg/wk`) and estimated weeks to goal (`ETA`) when at least 3 days of trend data exist.
- **Move Entry Between Meals & 1-Tap Backup:** edit modal now includes a meal slot selector (`Breakfast / Lunch / Snacks / Dinner`), and the 14-day backup reminder banner now includes a direct `Export JSON` button.

## v1.0.5 (2026-12-19)
### Food Picking & Everyday UX
- Added **`www/portions.js`** with realistic household units for **515 exact foods** (eggs S/M/L, egg whites/yolks, cottage cheese packs, milk/kefir cups, sour cream/oils/sauces tbsp/tsp, bread/cheese/meat slices, protein scoops & bars, fruit/veg pieces, nuts handfuls, canned fish, cooked garnishes, drinks).
- Upgraded food detail modal with **unit / piece mode switcher** (e.g. `1 шт (С1) · 55 г` / `1 шт (С0) · 65 г` / `Граммы`), tactile `− [ N ] +` stepper, quick-count chips (`1, 2, 3, 4, 5` or `½, 1, 1.5, 2`), live formula (`3 × 55 г = 165 г`), and approximate unit hint when typing grams directly.
- Upgraded search list cards to display unit weight & calories right inline (`1 шт ≈ 55 г · 86 ккал` + `100г: 157`).
- Replaced naive substring search with token-based search normalizing `ё → е` and ranking exact/prefix/favorites/recent matches first.
- Added optional **`1 pc / serving (g)`** field to custom food creator so custom items also get piece steppers.
- Added 1-tap **«Как вчера» / "Copy yesterday"** button (with Undo toast) on empty meal slots when yesterday had logged items.
- Fixed dish portion chip highlight not clearing when tapping `+50g`/`0g`; added desktop `Escape` key modal close.

## v1.0.3 (2026-12-18)
### Security
- Fixed `img[src]` XSS vector in photo comparison modal and progress thumbnails via strict `safeImageUrl()` whitelist (`data:image/(jpeg|jpg|png|webp|gif);base64,...`) and `esc()`.
- Hardened JSON backup import & auto-recovery with 15 MB size limit, prototype-pollution filtering (`__proto__`, `constructor`, `prototype`), strict schema validation for `profile`, `weights`, `days`, `customFoods`, `favorites`, `recent`, and `photos`.
- Removed `android.permission.INTERNET` from `AndroidManifest.xml` so 100% offline behavior is enforced at the Android OS level.
- Fixed JSON-LD (`SoftwareApplication` + `Person`) and removed hardcoded `t.me/Sayvver` / `Slava Saver` leftovers across `www/index.html`, `README.md`, and `README.ru.md`.

### Bug Fixes
- Fixed deficit cap monotonicity bug in `calcTargets()`: capped **all** non-zero deficits at `600 kcal/day` (previously `-20%` on TDEE=3200 produced a larger deficit of `640 kcal` than `-25%` capped at `600 kcal`).
- Fixed `openDB()` permanently caching `null` after a transient 600ms timeout on cold Android WebView starts (raised timeout to 2500ms and resets promise on failure/close/versionchange).
- Added user-visible quota warning in `saveState()` if both `localStorage` and `IndexedDB` writes fail.
- Clamped negative/non-finite inputs in custom food creator and food gram picker (`MAX_FOOD_GRAMS = 20000`).
- Added `onpointercancel` handling and zero-width guard to the Before/After comparison slider.
- Escaped chart tooltip content via `esc()`.
- Removed `maximum-scale=1.0, user-scalable=no` from viewport meta tag for WCAG zoom accessibility.

### Architecture & CI
- Extracted pure, zero-dependency core module `www/core.js` (UMD: browser + Node.js).
- Added zero-dependency test suite `tests/core.test.js` (`node --test`) and static security/branding check `tests/check-static.js`.
- Updated GitHub Actions workflow to run `npm test` and `npm run check` before APK builds and generate `SHA256SUMS.txt`.
- Updated `package.json` (`main: "www/database.js"`, description, test scripts) and linked live web app / Itch.io in READMEs.

## v1.0.2
- Smoother intro animation, safe-area status bar handling, and version bump.

## v1.0.1
- Privacy policy, 18+ age safety floor, and build fixes.

## v1.0.0
- Initial open-source release of Check Save offline calorie, protein & weight tracker.
