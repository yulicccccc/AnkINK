@echo off
setlocal enabledelayedexpansion
echo =========================================================
echo   ALC Ink - Official Self-Hosted Anki Sync Server (LAN)
echo =========================================================
echo.

:: Locate official Anki Desktop executable (prefer anki.exe directly over anki-console.bat)
if "%ANKI_EXE%"=="" set "ANKI_EXE=%LOCALAPPDATA%\Programs\Anki\anki.exe"
if not exist "%ANKI_EXE%" (
    set "ANKI_EXE=%LOCALAPPDATA%\Programs\Anki\anki-console.bat"
)
if not exist "%ANKI_EXE%" (
    echo [ERROR] Official Anki Desktop not found under %LOCALAPPDATA%\Programs\Anki
    echo Please install Anki Desktop or set ANKI_EXE manually.
    exit /b 1
)

:: Isolated server storage directory (enforced: NEVER allow %APPDATA%\Anki2 or %LOCALAPPDATA%\Anki2)
if "%SYNC_BASE%"=="" set "SYNC_BASE=%USERPROFILE%\alc-ink-sync-server-data"
if "%SYNC_HOST%"=="" set "SYNC_HOST=127.0.0.1"
if "%SYNC_PORT%"=="" set "SYNC_PORT=8080"

for %%I in ("%SYNC_BASE%") do set "SYNC_BASE_NORM=%%~fI"
for %%I in ("%APPDATA%\Anki2") do set "PROD_ANKI_NORM=%%~fI"
for %%I in ("%LOCALAPPDATA%\Anki2") do set "LOCAL_ANKI_NORM=%%~fI"

echo !SYNC_BASE_NORM! | findstr /i /c:"!PROD_ANKI_NORM!" >nul && (
    echo [REFUSED] SYNC_BASE must NOT point inside production Anki directory: !PROD_ANKI_NORM!
    exit /b 2
)
echo !SYNC_BASE_NORM! | findstr /i /c:"!LOCAL_ANKI_NORM!" >nul && (
    echo [REFUSED] SYNC_BASE must NOT point inside local Anki directory: !LOCAL_ANKI_NORM!
    exit /b 2
)

if "%SYNC_USER1%"=="" (
    echo [INFO] SYNC_USER1 not set. Example before running:
    echo   set SYNC_USER1=testuser:testpass
    echo   set SYNC_HOST=0.0.0.0   ^(for trusted home LAN only; default is 127.0.0.1^)
    echo.
    exit /b 1
)

if not exist "%SYNC_BASE_NORM%" mkdir "%SYNC_BASE_NORM%"
set "SYNC_BASE=%SYNC_BASE_NORM%"

echo Storage : %SYNC_BASE% (verified isolated from desktop Anki profile)
echo Bind    : http://%SYNC_HOST%:%SYNC_PORT%/
echo Security: Unencrypted HTTP - use ONLY on loopback or trusted home LAN!
echo.
call "%ANKI_EXE%" --syncserver
endlocal
