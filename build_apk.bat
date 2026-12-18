@echo off
echo === Check Save (slavasayver) APK Builder ===
if not exist node_modules (
  echo Installing npm dependencies...
  call npm install
)
if not exist android\keystore.properties (
  echo [INFO] android\keystore.properties not found.
  echo [INFO] Copy android\keystore.properties.example to android\keystore.properties for signed release,
  echo [INFO] or building unsigned release / debug APK...
)
echo Syncing www/ into Android assets...
call npx cap sync android
cd android
if exist keystore.properties (
  echo Building Signed Release APK...
  call gradlew.bat assembleRelease
  if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Build failed!
    pause
    exit /b 1
  )
  copy /Y app\build\outputs\apk\release\app-release.apk ..\CheckSave.apk
  echo [OK] Built signed CheckSave.apk in project root!
) else (
  echo Building Debug APK...
  call gradlew.bat assembleDebug
  if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Build failed!
    pause
    exit /b 1
  )
  copy /Y app\build\outputs\apk\debug\app-debug.apk ..\CheckSave-debug.apk
  echo [OK] Built CheckSave-debug.apk in project root!
)
pause
