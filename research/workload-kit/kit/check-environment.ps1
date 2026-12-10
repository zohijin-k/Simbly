# Simbly v3 workload kit - environment check and dependency report (read-only; installs nothing, measures nothing).
#   .\check-environment.cmd
$ErrorActionPreference = 'Continue'
$KitRoot = $PSScriptRoot
Set-Location -LiteralPath $KitRoot
$RegisteredNode = 'v26.13.1'
Write-Host 'Simbly v3 workload kit - environment check'
Write-Host ('  PowerShell ' + $PSVersionTable.PSVersion + ' | language mode ' + $ExecutionContext.SessionState.LanguageMode)
Write-Host ('  processor architecture ' + $env:PROCESSOR_ARCHITECTURE)
if ($KitRoot -match 'OneDrive') { Write-Host '  WARNING: the kit folder is inside OneDrive. Move it to e.g. C:\SimblyKit (sync can disturb timings).' -ForegroundColor Yellow }
try {
  $drive = (Get-Item -LiteralPath $KitRoot).PSDrive
  Write-Host ('  free disk on ' + $drive.Name + ': ' + [Math]::Round($drive.Free / 1GB, 1) + ' GiB')
} catch { Write-Host '  free disk: Unknown' }
try {
  Add-Type -AssemblyName System.Windows.Forms
  $p = [System.Windows.Forms.SystemInformation]::PowerStatus
  Write-Host ('  power ' + $p.PowerLineStatus + ', battery ' + [Math]::Round($p.BatteryLifePercent * 100) + '%')
} catch { Write-Host '  power: Unknown' }

$node = $null
foreach ($c in @((Join-Path $KitRoot 'runtime\node.exe'), (Join-Path $KitRoot ('runtime\node-' + $RegisteredNode + '-win-x64\node.exe')))) { if (Test-Path -LiteralPath $c) { $node = $c; break } }
if (-not $node) { $cmd = Get-Command node.exe -ErrorAction SilentlyContinue; if ($cmd) { $node = $cmd.Source } }
if (-not $node) {
  Write-Host ''
  Write-Host 'Needs installing:' -ForegroundColor Yellow
  Write-Host ('  REQUIRED: portable Node ' + $RegisteredNode + ' - powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-runtime.ps1 -Download')
  Write-Host '  optional: Blender (portable, official build) - only with owner approval; the kit never downloads it'
  Write-Host 'Run this check again after setup-runtime.ps1.'
  exit 2
}
& $node 'node\env-check.mjs'
exit $LASTEXITCODE
