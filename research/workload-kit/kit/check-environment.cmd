@echo off
rem Simbly v3 workload kit - environment check (read-only). Start it from a PowerShell window.
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0check-environment.ps1"
exit /b %ERRORLEVEL%
