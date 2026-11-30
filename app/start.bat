@echo off
setlocal
title Vibe Deck
cd /d "%~dp0"

where node >nul 2>nul
if not errorlevel 1 goto run

echo.
echo Node.js is not installed.
where winget >nul 2>nul
if errorlevel 1 goto manual

choice /M "Install Node.js LTS now with winget"
if errorlevel 2 goto manual
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if not errorlevel 1 goto run
echo.
echo Installation complete: close this window and open start.bat again
pause
exit /b 0

:manual
echo Download Node.js LTS from https://nodejs.org, install it and open start.bat again
pause
exit /b 1

:run
if /i "%~1"=="--console" goto console

node scripts\bootstrap.js --prepare %*
if errorlevel 1 goto failed
echo.
echo Starting Vibe Deck in the background: look for the icon next to the clock.
wscript.exe "%~dp0scripts\windows\start-hidden.vbs"
exit /b 0

:console
node scripts\bootstrap.js
if errorlevel 1 pause
exit /b

:failed
echo.
echo Setup failed: check the messages above.
pause
exit /b 1
