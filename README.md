# Check Save (Чек Сейв) — Offline Calorie & Protein Tracker

> **100% Free · 100% Offline · Open Source (MIT) · Zero Ads · Zero Subscriptions**  
> Created by **SlavaSaver**

[Русский](#описание-ru) · [English](#overview-en)

---

## Описание (RU)

**Check Save (Чек Сейв)** — автономный трекер калорий, белка и веса для Android и браузера. Создан для тех, кто худеет, набирает норму белка или просто хочет поддерживать вес без платных подписок, назойливой рекламы и регистрации.

### Основные возможности
- **Научный расчёт нормы (Миффлин — Сан-Жеор + PAL):**
  - 4 режима: **Поддержание веса (0%, TDEE)**, Мягкий (`-15%`), Оптимальный (`-20%`), Интенсивный (`-25%`, не более `-600 ккал`).
  - Встроенный защитный минимум (`1200 ккал` Ж / `1500 ккал` М).
  - Понятные подсказки `(i)` прямо в интерфейсе.
- **Фокус на белке (`1.6–2.2 г/кг`):** защита мышц и сытость, плюс расчёт на целевой вес при высоком ИМТ.
- **606 продуктов и блюд оффлайн (`www/database.js`):** 489 точных продуктов (сырые и готовые) + 117 блюд с порциями, а также создание своих продуктов («+ Свое»), «Избранное» и «Недавние».
- **Календарь и серия:** цветовая индикация дней (`<85%`, `85–105%`, `>105%`) и золотая звезда `★` за выполнение нормы белка.
- **Динамика веса и фото-трансформация:** 7-дневный тренд (скользящая средняя), недельная статистика КБЖУ и локальное сравнение фото «Старт / 50% / Финал» со шторкой «До / После».
- **Надёжный локальный сейв:** `localStorage` + `IndexedDB` + нативное резервирование на Android + ручной экспорт/импорт `.json`.
- **Два языка (RU / EN) и две темы (Светлая / Тёмная).**

### Быстрый запуск в браузере (и HTML5 для Itch.io)
Просто откройте `www/index.html` через любой локальный веб-сервер (или упакуйте содержимое `www/` в ZIP для HTML5-релиза на Itch.io):
```bash
npx serve www
```

### Сборка Android APK из исходников
1. Установите **Node.js (v18+)** и **Android SDK** (Android Studio).
2. Установите зависимости:
   ```bash
   npm install
   ```
3. Для подписанной release-сборки скопируйте `android/keystore.properties.example` в `android/keystore.properties` и укажите ваш `.keystore` и пароли (файл в `.gitignore` и не попадёт в Git).
4. Синхронизируйте веб-ресурсы и соберите APK:
   ```bash
   npx cap sync android
   cd android
   ./gradlew assembleRelease   # на Windows: gradlew.bat assembleRelease (или запустите build_apk.bat)
   ```

---

## Overview (EN)

**Check Save** is a lightweight, 100% offline, privacy-first calorie, protein, and weight tracker built with vanilla HTML/CSS/JS and Capacitor for Android.

- **Zero accounts, zero tracking, zero ads** — all data stays on your device.
- **Science-backed targets** (Mifflin–St Jeor BMR × PAL, safe calorie floors, 0% maintenance or 15–25% fat-loss deficit, 1.6–2.2 g/kg protein focus).
- **606 built-in bilingual (EN/RU) foods & dishes** + custom food builder.
- **7-day weight trend chart**, color-coded calendar with protein streaks, local Before/After photo slider, and `.json` backup export/import.

---

## Правовая информация / Legal
- Лицензия / License: [MIT](LICENSE)
- Конфиденциальность / Privacy Policy: [PRIVACY.md](PRIVACY.md)
- Дисклеймер / Disclaimer: [DISCLAIMER.md](DISCLAIMER.md)
- Сторонние компоненты / Third-Party Notices: [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)
