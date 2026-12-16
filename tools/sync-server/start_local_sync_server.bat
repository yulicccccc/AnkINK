@echo off
setlocal
echo =========================================================
echo   ALC Ink - Official Self-Hosted Anki Sync Server (LAN)
echo =========================================================
echo.

:: Locate official Anki Desktop executable
set "ANKI_EXE=%LOCALAPPDATA%\Programs\Anki\anki-console.bat"
if not exist "%ANKI_EXE%" (
    set "ANKI_EXE=%LOCALAPPDATA%\Programs\Anki\Anki.exe"
)
if not exist "%ANKI_EXE%" (
    echo [ERROR] Official Anki Desktop not found under %LOCALAPPDATA%\Programs\Anki
    echo Please install Anki Desktop or set ANKI_EXE manually.
    pause
    exit /b 1
)

:: Isolated server storage directory (NEVER points at %APPDATA%\Anki2!)
if "%SYNC_BASE%"=="" set "SYNC_BASE=%USERPROFILE%\alc-ink-sync-server-data"
if "%SYNC_HOST%"=="" set "SYNC_HOST=127.0.0.1"
if "%SYNC_PORT%"=="" set "SYNC_PORT=8080"

if "%SYNC_USER1%"=="" (
    echo [INFO] SYNC_USER1 not set. Example before running:
    echo   set SYNC_USER1=testuser:testpass
    echo   set SYNC_HOST=0.0.0.0   ^(for trusted home LAN only; default is 127.0.0.1^)
    echo.
    pause
    exit /b 1
)

if not exist "%SYNC_BASE%" mkdir "%SYNC_BASE%"

echo Storage : %SYNC_BASE% (isolated from desktop Anki profile)
echo Bind    : http://%SYNC_HOST%:%SYNC_PORT%/
echo Security: Unencrypted HTTP - use ONLY on loopback or trusted home LAN!
echo.
"%ANKI_EXE%" --syncserver
endlocal
