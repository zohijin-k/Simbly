@echo off
rem Simbly cross-platform kit launcher. Runs run-measurement.ps1 with a process-scoped
rem execution policy (no system setting is changed, no administrator rights needed).
rem Start it from a PowerShell window (see WINDOWS_MEASUREMENT_GUIDE.md) so the output stays visible.
setlocal
if not exist "%~dp0node\xrun.mjs" (
  echo Extract the whole zip to a folder first, then run this file from that folder.
  pause
  exit /b 2
)
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-measurement.ps1" %*
exit /b %ERRORLEVEL%
