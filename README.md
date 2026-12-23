<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner_github_dark_1200x480.png" />
    <img src="assets/banner_github_light_1200x480.png" alt="Check Save — Offline Calorie, Protein & Weight Tracker" width="100%" />
  </picture>
  <h1>Check Save (Чек Сейв)</h1>
  <p><b>100% Offline, Free & Open-Source Calorie, Protein & Weight Tracker</b></p>
  <p>
    <img src="https://img.shields.io/badge/Offline-100%25-16A34A?style=flat-square" alt="100% Offline" />
    <img src="https://img.shields.io/badge/Ads%20%26%20Tracking-Zero-2563EB?style=flat-square" alt="Zero Ads" />
    <img src="https://img.shields.io/badge/License-MIT-111318?style=flat-square" alt="MIT License" />
    <img src="https://img.shields.io/badge/Platform-Android%20%7C%20Web-EA580C?style=flat-square" alt="Platform" />
    <a href="https://github.com/slavasayver/check-save/actions/workflows/build-apk.yml"><img src="https://github.com/slavasayver/check-save/actions/workflows/build-apk.yml/badge.svg" alt="Build APK" /></a>
  </p>
  <p>
    <b>🌐 Language / Язык:</b> &nbsp;
    <b>🇬🇧 English</b> &nbsp;|&nbsp; <a href="README.ru.md">🇷🇺 Русский</a>
  </p>
</div>

---

## Why Check Save?

Built by an indie developer (**slavasayver**) while losing weight and getting tired of bloated calorie apps locked behind subscriptions, ads, and mandatory cloud accounts.

- **100% Offline & Private:** Zero servers, zero ads, zero analytics SDKs, and **no `INTERNET` permission** in `AndroidManifest.xml`. All food logs, weight history, and transformation photos stay locally on your device (`localStorage`, `IndexedDB`, and local Android backups).
- **Science-Backed Math:** Mifflin–St Jeor BMR × PAL activity factor, supporting **Maintenance (`0%` TDEE)** or sustainable fat-loss deficits (`-15%`, `-20%`, `-25%`, all capped at `-600 kcal/day`) with **16+ maintenance-only / 18+ adult-only deficit protection** and safety floors (`1200 kcal` F / `1500 kcal` M).
- **Protein Priority (`0.8–2.2 g/kg`):** protects lean muscle during a cut and keeps you full, with optional target-weight basis for high BMI and built-in `(i)` explainers.
- **1 234 Built-In Foods & Dishes with 515 Household Units:** 933 exact ingredients (515 with instant **piece / egg size / slice / cup / tbsp / scoop / pack** counters + live gram conversion!) and 301 dishes with portions, typo/slang-tolerant smart search, 24 dishes from popular Russian chains, 1-tap **"Copy yesterday"** for empty meals, custom food creator (with optional unit weight), Favorites, and Recent history.
- **7-Day Weight Trend, Pace & Honest Calendar:** Rolling 7-day moving average chart with **trend pace (`kg/wk`) & ETA to goal**, plus a color-coded calendar with Gold Stars (`★`) and **per-day target snapshots** so changing your goal never recolors past days.
- **Before / After Photo Transformation:** Local Start / 50% / Final photo slots with an interactive comparison slider.
- **Recipes, Meal Move & Installable PWA:** Built-in multi-ingredient **Recipe Builder**, 1-tap meal slot moving, **offline Service Worker (`sw.js` + `manifest.webmanifest`)** for iOS/Desktop PWA, and instant `EN / RU` + `Light / Dark` switching.

---

## What's New in 1.3.2

- **Search accuracy:** two-pass exact-first search fixes collisions — «сырники» no longer matches «сыр», fried eggs no longer match boiled eggs, and «зефир»/«кефир», «кола»/«шоколад», «сырок»/«бекон» are separated. Search also indexes household units (egg sizes `С0/С1/С2`) and ignores filler prepositions.
- **Settings & targets:** profile sex is validated before saving, the adult-deficit green floor is capped at target − 600 kcal, and the backup reminder now requires 7 logged days.
- **Simpler UX:** removed the start-photo popup right after onboarding, simplified action/backup wording, and moved focus to the header after onboarding. Android backup remains disabled (`allowBackup="false"`), so switching phones requires a manual backup copy.
- **Android & CSS:** removed the unused `google-services` classpath from the Gradle build, set `dependenciesInfo=false`, and fixed the stray brace in `styles.css`.

---

## Preview & Demo

<div align="center">
  <img src="assets/demo_showcase.gif" alt="Check Save App Demo" width="320" />
</div>

<br/>

<div align="center">
  <img src="assets/screenshots/en/01_today_en.png" width="18%" />
  <img src="assets/screenshots/en/02_fooddb_en.png" width="18%" />
  <img src="assets/screenshots/en/03_calendar_en.png" width="18%" />
  <img src="assets/screenshots/en/04_progress_en.png" width="18%" />
  <img src="assets/screenshots/en/05_science_en.png" width="18%" />
</div>

---

## Installation & Running

### 1. Android APK
Download the latest signed **`CheckSave.apk`** from [**Releases**](../../releases). Web/PWA distribution is available via **GitHub Pages** and **Itch.io**. **RuStore** publication is under review; **F-Droid** is planned.

Current version: **`1.3.2`** (`package.json`, Android `versionCode 19`).

**Switching phones requires a manual backup copy:** Android backup is intentionally disabled (`allowBackup="false"`), so data is not synced to Google cloud. Use **Save backup copy** in Settings and restore the file manually on the new device.

### 2. Web / Browser (PC, iOS, Android)
- **Live Web App:** [slavasayver.github.io/check-save](https://slavasayver.github.io/check-save/)
- **Itch.io:** [slavasayver.itch.io/check-save](https://slavasayver.itch.io/check-save)
- Or serve locally:
```bash
npx serve www
```

### 3. Build Android APK from Source
```bash
npm install
npx cap sync android
# Copy android/keystore.properties.example -> android/keystore.properties for release signing
cd android && ./gradlew assembleRelease   # Windows: gradlew.bat assembleRelease (or run build_apk.bat)
```

---

## Verification & Tests
Core calculations (`www/core.js`), persistence/recovery (`www/js/storage.js`), full modular app boot (`www/index.html` + `www/js/*`), food database integrity (`www/database.js`), strict CSP, and static security metadata are covered by zero-dependency Node.js tests:
```bash
npm test
npm run check
```
Release artifacts include `SHA256SUMS.txt`; builds also carry SLSA provenance attestation.

Permissions check from `android/app/src/main/AndroidManifest.xml`:

```text
<uses-permission> entries: none
android.permission.INTERNET: absent
```

`android.permission.INTERNET` is intentionally omitted: Check Save operates 100% offline (external links open in the system browser).

---

## Benchmark / Open Dataset

The Check Save food database (**1 234** items and **515** household measures) is also released as an open Russian-language LLM benchmark — **`checksave-ru-nutrition-bench` v1.1.1** contains **1 210** items (**803** evaluation cases, Croissant 1.0, MIT license). Author: **Кузьмин Вячеслав Сергеевич (slavasayver)**.

- **Hugging Face:** [slavasayver/checksave-ru-nutrition-bench](https://huggingface.co/datasets/slavasayver/checksave-ru-nutrition-bench)
- **GitHub:** [slavasayver/checksave-ru-nutrition-bench](https://github.com/slavasayver/checksave-ru-nutrition-bench)
- **Zenodo DOI:** [10.5281/zenodo.25530784](https://doi.org/10.5281/zenodo.25530784)

---

## Legal & Notices
- **License:** [MIT License](LICENSE)
- **Privacy Policy:** [PRIVACY.md](PRIVACY.md) (Zero data collection)
- **Medical Disclaimer:** [DISCLAIMER.md](DISCLAIMER.md) (Informational nutrition log only)
- **Third-Party Licenses:** [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)

---
*Built by **slavasayver** · Follow updates on [slavasayver.github.io](https://slavasayver.github.io/), [Itch.io](https://slavasayver.itch.io/check-save), [YouTube](https://www.youtube.com/@slavasayver) & [Telegram](https://t.me/slavasayver).*
