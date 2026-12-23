<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner_github_ru_dark_1200x480.png" />
    <img src="assets/banner_github_ru_light_1200x480.png" alt="Чек Сейв — Оффлайн-трекер калорий, белка и веса" width="100%" />
  </picture>
  <h1>Check Save (Чек Сейв)</h1>
  <p><b>100% автономный, бесплатный Open-Source трекер калорий, белка и веса</b></p>
  <p>
    <img src="https://img.shields.io/badge/Оффлайн-100%25-16A34A?style=flat-square" alt="100% Оффлайн" />
    <img src="https://img.shields.io/badge/Реклама%20и%20слежка-0-2563EB?style=flat-square" alt="Без рекламы" />
    <img src="https://img.shields.io/badge/Лицензия-MIT-111318?style=flat-square" alt="MIT License" />
    <img src="https://img.shields.io/badge/Платформа-Android%20%7C%20Web-EA580C?style=flat-square" alt="Android | Web" />
    <a href="https://github.com/slavasayver/check-save/actions/workflows/build-apk.yml"><img src="https://github.com/slavasayver/check-save/actions/workflows/build-apk.yml/badge.svg" alt="Build APK" /></a>
  </p>
  <p>
    <b>🌐 Язык / Language:</b> &nbsp;
    <a href="README.md">🇬🇧 English</a> &nbsp;|&nbsp; <b>🇷🇺 Русский</b>
  </p>
</div>

---

## Зачем создан Check Save?

Привет! Я инди-разработчик (**slavasayver**). Я сам сейчас худею, занимаюсь спортом и добираю белок — и когда начал считать калории, устал от того, что почти все трекеры требуют платную подписку за базовые функции, заваливают рекламой или заставляют регистрироваться ради обычного дневника. Поэтому сделал удобный инструмент для себя и открыл исходный код для всех.

- **100% оффлайн и полная приватность:** без серверов, рекламы, аналитики, аккаунтов и **без разрешения `INTERNET`** в `AndroidManifest.xml`. Все записи, графики и фото хранятся только на вашем устройстве (`localStorage`, `IndexedDB` + локальный бэкап).
- **Научный расчёт без голодания:** формула Миффлина — Сан-Жеора × PAL, режим **поддержания веса (`0%`, TDEE)** или дефициты (`-15%`, `-20%`, `-25%`, каждый ограничен `-600 ккал/день`), **режим 16+ (поддержание) / защита 18+** (дефицит отключён до 18 лет) и безопасный минимум (`1200 ккал` Ж / `1500 ккал` М).
- **Фокус на белке (`0.8–2.2 г/кг`):** защищает мышцы на сушке и даёт сытость, с опцией расчёта на целевой вес при высоком ИМТ и понятными подсказками `(i)`.
- **1 234 продукта и блюда с 515 бытовыми мерами:** 933 точных продукта (**515 из них — в штуках, яйцах С0/С1/С2, ломтиках, пачках, стаканах, ложках и скупах** с автопересчётом в граммы!) + 301 блюдо с порциями, умный поиск (понимает опечатки/сленг, `ё`/`е` и любой порядок слов), 24 блюда популярных сетей РФ, кнопка **«Как вчера»** для пустых приёмов пищи, конструктор «+ Свое» (с опциональным весом 1 шт), Избранное и Недавние.
- **Честный календарь, тренд веса и прогноз:** 7-дневная скользящая средняя с **темпом (`кг/нед`) и прогнозом до цели**, а календарь хранит **снимок цели на дату** (смена нормы не перекрашивает прошлые дни) и ставит золотую звезду `★` за белок.
- **Фото-трансформация:** локальные слоты «Старт / 50% / Финал» с интерактивной шторкой «До / После».
- **Рецепты, перенос приёма и PWA оффлайн:** встроенный **конструктор рецептов** из нескольких ингредиентов, перенос записи между приёмами пищи, **полноценный PWA (`sw.js` + `manifest.webmanifest`)** для iPhone/ПК без сети и две темы + `RU / EN`.

---

## Что нового в 1.3.2

- **Точность поиска:** двухпроходный exact-first поиск убирает коллизии — «сырники» больше не находит «сыр», жареное яйцо не путается с варёным, разделены «зефир»/«кефир», «кола»/«шоколад» и «сырок»/«бекон». Поиск также учитывает бытовые меры (яйца `С0/С1/С2`) и игнорирует служебные предлоги.
- **Настройки и цели:** пол профиля проверяется до сохранения, зелёный пол на взрослом дефиците ограничен «цель − 600 ккал», а напоминание о копии появляется после 7 заполненных дней.
- **Проще UX:** убрано всплывающее окно стартового фото сразу после онбординга, упрощены подписи действий и бэкапа, фокус переносится в заголовок. Резервное копирование Android по-прежнему отключено (`allowBackup="false"`), поэтому при смене телефона нужна ручная копия.
- **Android и CSS:** убрана неиспользуемая зависимость `google-services` из Gradle-сборки, отключены метаданные зависимостей (`dependenciesInfo=false`), исправлена лишняя скобка в `styles.css`.

---

## Демо и скриншоты

<div align="center">
  <img src="assets/demo_showcase_ru.gif" alt="Демонстрация Check Save" width="320" />
</div>

<br/>

<div align="center">
  <img src="assets/screenshots/ru/01_today_ru.png" width="18%" />
  <img src="assets/screenshots/ru/02_fooddb_ru.png" width="18%" />
  <img src="assets/screenshots/ru/03_calendar_ru.png" width="18%" />
  <img src="assets/screenshots/ru/04_progress_ru.png" width="18%" />
  <img src="assets/screenshots/ru/05_science_ru.png" width="18%" />
</div>

---

## Установка и запуск

### 1. Android APK
Скачайте готовый подписанный файл **`CheckSave.apk`** из раздела [**Releases**](../../releases). Веб/PWA-версия доступна через **GitHub Pages** и **Itch.io**. Публикация в **RuStore** — на модерации, **F-Droid** — в планах.

Текущая версия: **`1.3.2`** (`package.json`, Android `versionCode 19`).

**При смене телефона нужна ручная копия:** резервное копирование Android намеренно отключено (`allowBackup="false"`), поэтому данные не синхронизируются через облако Google. Сохраните резервную копию через «Сохранить копию» в Настройках и вручную загрузите файл на новом устройстве.

### 2. Веб-версия (ПК, iPhone, Android)
- **Живая веб-версия:** [slavasayver.github.io/check-save](https://slavasayver.github.io/check-save/)
- **Itch.io:** [slavasayver.itch.io/check-save](https://slavasayver.itch.io/check-save)
- Или локально:
```bash
npx serve www
```

### 3. Сборка Android APK из исходников
```bash
npm install
npx cap sync android
# Для релизной подписи скопируйте android/keystore.properties.example -> android/keystore.properties
cd android && ./gradlew assembleRelease   # на Windows: gradlew.bat assembleRelease (или build_apk.bat)
```

---

## Тесты и проверки
Чистая бизнес-логика (`www/core.js`), защита от XSS/битых бэкапов, целостность базы продуктов (`www/database.js`) и метаданные покрыты встроенными тестами Node.js без внешних зависимостей:
```bash
npm test
npm run check
```
В релизах есть `SHA256SUMS.txt`; сборки также сопровождаются SLSA provenance attestation.

Проверка разрешений из `android/app/src/main/AndroidManifest.xml`:

```text
<uses-permission>: нет
android.permission.INTERNET: отсутствует
```

`android.permission.INTERNET` намеренно не добавлен: Check Save работает на 100% оффлайн (внешние ссылки открываются в системном браузере).

---

## Benchmark / Open Dataset

База продуктов Check Save (**1 234** позиции и **515** бытовых мер) также выпущена как открытый русскоязычный LLM-бенчмарк — **`checksave-ru-nutrition-bench` v1.1.1** содержит **1 210** позиций (**803** eval-кейса, Croissant 1.0, лицензия MIT). Автор: **Кузьмин Вячеслав Сергеевич (slavasayver)**.

- **Hugging Face:** [slavasayver/checksave-ru-nutrition-bench](https://huggingface.co/datasets/slavasayver/checksave-ru-nutrition-bench)
- **GitHub:** [slavasayver/checksave-ru-nutrition-bench](https://github.com/slavasayver/checksave-ru-nutrition-bench)
- **Zenodo DOI:** [10.5281/zenodo.25530784](https://doi.org/10.5281/zenodo.25530784)

---

## Правовая информация
- **Лицензия:** [MIT License](LICENSE)
- **Политика конфиденциальности:** [PRIVACY.md](PRIVACY.md) (данные не собираются)
- **Отказ от ответственности:** [DISCLAIMER.md](DISCLAIMER.md) (не является медицинским изделием)
- **Сторонние компоненты:** [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)

---
*Автор: **Кузьмин Вячеслав Сергеевич (slavasayver)** · Сайт-досье: [slavasayver.github.io](https://slavasayver.github.io/) · [Itch.io](https://slavasayver.itch.io/check-save) · [YouTube](https://www.youtube.com/@slavasayver) · [Telegram](https://t.me/slavasayver).*
