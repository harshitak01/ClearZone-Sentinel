@echo off
setlocal
cd /d "%~dp0" || exit /b 1
echo Keep this window open while using ClearZone. Press Ctrl+C to stop.
node scripts/local.mjs
if errorlevel 1 pause
