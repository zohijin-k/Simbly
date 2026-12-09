@echo off
rem Simbly v3 workload kit launcher. Runs run-workloads.ps1 with a process-scoped execution policy
rem (no system setting is changed, no administrator rights needed). Start it from a PowerShell window.
setlocal
if not exist "%~dp0node\wk-run.mjs" (
  echo Extract the whole zip to a folder first, then run this file from that folder.
  pause
  exit /b 2
)
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-workloads.ps1" %*
exit /b %ERRORLEVEL%
