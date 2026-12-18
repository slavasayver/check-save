<div align="center">
  <img src="assets/banner_github_1200x480.png" alt="Check Save Banner" width="100%" />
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

- **100% оффлайн и полная приватность:** без серверов, рекламы, аналитики и аккаунтов. Все записи, графики и фото хранятся только на вашем устройстве (`localStorage`, `IndexedDB` + локальный бэкап).
- **Научный расчёт без голодания:** формула Миффлина — Сан-Жеора × PAL, режим **поддержания веса (`0%`, TDEE)** или дефициты (`-15%`, `-20%`, `-25%` с порогом `-600 ккал`) и безопасным минимумом (`1200 ккал` Ж / `1500 ккал` М).
- **Фокус на белке (`1.6–2.2 г/кг`):** защищает мышцы на сушке и даёт сытость, с опцией расчёта на целевой вес при высоком ИМТ и понятными подсказками `(i)`.
- **606+ продуктов и блюд оффлайн:** 489 точных продуктов (сырые и готовые) + 117 блюд с порциями, конструктор «+ Свое», Избранное и Недавние.
- **Календарь дисциплины и тренд веса:** 7-дневная скользящая средняя сглаживает скачки воды на весах, а календарь подсвечивает попадание в норму и ставит золотую звезду `★` за белок.
- **Фото-трансформация:** локальные слоты «Старт / 50% / Финал» с интерактивной шторкой «До / После».
- **Два языка (`RU / EN`) и две темы (`Светлая / Тёмная`).**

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
Скачайте готовый подписанный файл **`CheckSave.apk`** из раздела [**Releases**](../../releases).

> **Проверенная сборка:** релизный `CheckSave.apk` собирается на **GitHub Actions** из чистого исходного кода с **SLSA provenance attestation**. Проверить локально:
> ```bash
> gh attestation verify CheckSave.apk -R slavasayver/check-save
> ```

### 2. Веб-версия (ПК, iPhone, Android)
Откройте папку `www/` через любой локальный сервер (или на GitHub Pages / Itch.io):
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

## Правовая информация
- **Лицензия:** [MIT License](LICENSE)
- **Политика конфиденциальности:** [PRIVACY.md](PRIVACY.md) (данные не собираются)
- **Отказ от ответственности:** [DISCLAIMER.md](DISCLAIMER.md) (не является медицинским изделием)
- **Сторонние компоненты:** [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)

---
*Автор: **slavasayver** · Сейчас в разработке мой основной проект — **2D психологическая хоррор-драма**. Подписывайтесь на [YouTube](https://youtube.com/@slavasayver) и [Telegram](https://t.me/slavasayver), если любите честные инди-проекты!*
