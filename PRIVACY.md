# Политика конфиденциальности / Privacy Policy — Check Save (Чек Сейв)

**Дата вступления в силу / Effective Date:** 2026  
**Автор / Developer:** slavasayver

---

## Русский

1. **Полная автономность (100% Offline):**  
   Приложение **Check Save (Чек Сейв)** работает полностью локально на вашем устройстве. У приложения нет собственного сервера, облачного бэкенда, аккаунтов или систем регистрации.
2. **Никакого сбора и передачи данных:**  
   Разработчик не собирает, не хранит, не анализирует и не передаёт третьим лицам никакие ваши данные: ни анкетные параметры (пол, возраст, рост, вес), ни дневник питания, ни фотографии прогресса, ни статистику использования. В приложении полностью отсутствуют рекламные SDK, счётчики аналитики и трекеры.
3. **Где хранятся данные:**  
   Все записи сохраняются исключительно в памяти вашего устройства (`localStorage`, `IndexedDB`, а в Android-приложении — исключительно в приватном хранилище приложения `DATA` для защиты от случайного сбоя (незашифрованные автокопии больше не пишутся в общую папку `Documents`; старый файл `Documents/CheckSave/autosave.json` из v1.1.1 может читаться/удаляться только в режиме миграции и при полном сбросе)).
4. **Разрешения Android (камера и файлы):**  
   - **Выбор фото (без опасных разрешений):** приложение **не запрашивает** разрешения `CAMERA`, `READ_MEDIA_IMAGES` или `READ_EXTERNAL_STORAGE`. Для раздела «Фото-трансформация» используется системный Android Photo Picker (`<input type="file" accept="image/*">`). Фото сжимаются и остаются исключительно на вашем устройстве.
   - **Экспорт / импорт:** резервная копия (`.json`) создаётся и сохраняется только по вашему нажатию кнопки экспорта/импорта.
5. **Удаление данных:**  
   Вы можете в любой момент полностью и безвозвратно удалить все данные с устройства кнопкой **«Сбросить все данные»** в настройках приложения или удалив приложение.
6. **Внешние ссылки:**  
   В разделе «О приложении» присутствуют ссылки на внешние ресурсы автора (YouTube, Telegram). При переходе по ним действуют политики конфиденциальности соответствующих платформ.
7. **Временный кэш экспорта (Android):**
   При ручном экспорте резервной копии незашифрованный `.json`-файл временно помещается в приватный каталог приложения `CACHE`, чтобы целевое приложение системы (Share) могло асинхронно прочитать его; устаревшие копии удаляются автоматически при запуске приложения и немедленно при нажатии «Сбросить все данные».

---

## English

1. **100% Offline Architecture:**  
   **Check Save** runs completely offline on your device. There are no remote servers, cloud accounts, or backend databases.
2. **Zero Data Collection or Tracking:**  
   The developer does not collect, access, transmit, or sell any personal or health-related data. The app contains zero ads, zero analytics SDKs, and zero telemetry.
3. **Local Storage Only:**  
   All logs, profile settings, and progress photos stay solely on your device (`localStorage`, `IndexedDB`, and app-private Android `DATA` storage for crash-safe backups; legacy `Documents/CheckSave/autosave.json` from v1.1.1 is accessed strictly read-only for migration and removed on full reset).
4. **Permissions:**  
   - **Photo Picker (zero media permissions):** the app does **not** declare `CAMERA`, `READ_MEDIA_IMAGES`, or `READ_EXTERNAL_STORAGE`. Progress photos are selected solely through the system Android Photo Picker (`<input type="file" accept="image/*">`) and stay locally on your device.
   - **Files / Share:** used only when you manually export or import a `.json` backup.
5. **Data Deletion:**  
   You can permanently erase all stored data at any time via **Settings → Reset All Data** or by uninstalling the app.
6. **External Links:**  
   The **About** section includes links to the author's external profiles (YouTube, Telegram). When you open them, the respective platforms' privacy policies apply.
7. **Temporary Export Cache (Android):**  
   When you manually export a backup, an unencrypted `.json` copy is temporarily placed in app-private `CACHE` so the Android share target can read it asynchronously; stale copies are deleted automatically on app startup and immediately on **Reset All Data**.
