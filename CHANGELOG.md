# Changelog

## v1.0.4 (2026-12-19)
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

## v1.0.3 (2026-12-18)
- Updated Telegram link to `t.me/slavasayver`, refreshed JSON-LD Person/Organization metadata, and bumped version.

## v1.0.2
- Smoother intro animation, safe-area status bar handling, and version bump.

## v1.0.1
- Privacy policy, 18+ age safety floor, and build fixes.

## v1.0.0
- Initial open-source release of Check Save offline calorie, protein & weight tracker.
