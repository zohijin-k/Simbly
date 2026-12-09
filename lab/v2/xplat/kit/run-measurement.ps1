# Simbly cross-platform measurement kit - Windows entry point.
# Windows PowerShell 5.1+, no administrator rights.
#
#   .\run-measurement.cmd -Smoke        # ~1 minute kit self-test (not evidence)
#   .\run-measurement.cmd               # registered protocol: 2 sessions + 5 min rest (~20-30 minutes)
#
# Options:
#   -Smoke                     run the short self-test protocol
#   -Sessions "1"              run only the listed sessions (default: all registered sessions)
#   -ConfirmAcPower            use when Windows cannot report the power source; you confirm AC power
#   -AllowNodeVersionMismatch  run with a Node version other than the registered one (recorded deviation)
#   -AllowBattery              run on battery (recorded; the session is NOT conforming)
[CmdletBinding()]
param(
  [switch]$Smoke,
  [ValidatePattern('^\d+(,\d+)*$')][string]$Sessions = '',
  [switch]$ConfirmAcPower,
  [switch]$AllowNodeVersionMismatch,
  [switch]$AllowBattery
)
$ErrorActionPreference = 'Stop'
$KitRoot = $PSScriptRoot
Set-Location -LiteralPath $KitRoot
[System.Environment]::CurrentDirectory = $KitRoot

$RegisteredNode = 'v26.13.1'

function Find-Node {
  $direct = Join-Path $KitRoot 'runtime\node.exe'
  if (Test-Path -LiteralPath $direct) { return $direct }
  $nested = Join-Path $KitRoot ('runtime\node-' + $RegisteredNode + '-win-x64\node.exe')
  if (Test-Path -LiteralPath $nested) { return $nested }
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  return $null
}

$node = Find-Node
if (-not $node) {
  Write-Host ''
  Write-Host 'Node.js was not found.' -ForegroundColor Yellow
  Write-Host 'Run this first (downloads the official portable zip, verifies its SHA256, extracts it into .\runtime):'
  Write-Host '  powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-runtime.ps1 -Download'
  Write-Host 'See WINDOWS_MEASUREMENT_GUIDE.md, step 2.'
  exit 2
}
$ver = (& $node --version).Trim()
Write-Host ('Node runtime: ' + $ver)
if ($ver -ne $RegisteredNode -and -not $AllowNodeVersionMismatch) {
  Write-Host ('The registered runtime is ' + $RegisteredNode + '. Run setup-runtime.ps1, or pass -AllowNodeVersionMismatch (recorded as a deviation).') -ForegroundColor Yellow
  exit 2
}

if (Test-Path -LiteralPath (Join-Path $KitRoot 'STOP')) {
  Write-Host 'A STOP file exists in the kit folder. Delete it to start.' -ForegroundColor Yellow
  exit 2
}

$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
if ($Smoke) {
  $label = 'smoke-' + $stamp + 'Z'
  $protocol = 'protocol\xplat-smoke.json'
} else {
  $label = 'win-' + $stamp + 'Z'
  $protocol = 'protocol\xplat-protocol-1.json'
}
$out = 'results\' + $label
New-Item -ItemType Directory -Force -Path 'results' | Out-Null

$nodeArgs = @('node\xrun.mjs', 'run', '--protocol', $protocol, '--out', $out)
if ($Sessions -ne '') { $nodeArgs += @('--sessions', $Sessions) }
if ($ConfirmAcPower) { $nodeArgs += '--confirm-ac' }
if ($AllowNodeVersionMismatch) { $nodeArgs += '--allow-node-mismatch' }
if ($AllowBattery) { $nodeArgs += '--allow-battery' }

Write-Host ''
Write-Host 'Keep this window in the foreground. Do not use the laptop until it finishes.'
Write-Host 'To stop safely: press Ctrl+C, or create an empty file named STOP in this folder.'
Write-Host ''

$ErrorActionPreference = 'Continue'
# Node runs as a child process object so that packaging still happens in 'finally' when the user
# presses Ctrl+C (Ctrl+C reaches every process on the console; node writes partial results itself).
$code = $null
$proc = Start-Process -FilePath $node -ArgumentList $nodeArgs -NoNewWindow -PassThru
$null = $proc.Handle   # Windows PowerShell 5.1: without this, ExitCode can come back empty
try {
  $proc.WaitForExit()
} finally {
  $proc.WaitForExit()
  $code = $proc.ExitCode
  if (Test-Path -LiteralPath (Join-Path $out 'manifest.json')) {
    $zip = 'results\simbly-xplat-result-' + $label + '.zip'
    try {
      Compress-Archive -Path ($out + '\*') -DestinationPath $zip -Force
      $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash.ToLower()
      # LF line ending, so `shasum -c` on the Mac accepts it.
      [System.IO.File]::WriteAllText((Join-Path $KitRoot ($zip + '.sha256')), ($hash + '  ' + (Split-Path -Leaf $zip) + "`n"))
      Write-Host ''
      Write-Host 'Result package:' -ForegroundColor Green
      Write-Host ('  ' + $zip)
      Write-Host ('  SHA256 ' + $hash)
      Write-Host 'Copy the zip (and the .sha256 file) to the Mac.'
    } catch {
      Write-Host ('Could not create the zip (' + $_ + '). Copy the folder ' + $out + ' instead.') -ForegroundColor Yellow
    }
  }
  switch ($code) {
    0 { Write-Host 'Finished: all sessions complete, validator PASS.' -ForegroundColor Green }
    1 { Write-Host 'Finished, but the result validator reported errors. Return the result anyway.' -ForegroundColor Yellow }
    2 { Write-Host 'Not started (see the message above).' -ForegroundColor Yellow }
    3 { Write-Host 'Session aborted or failed (see the message above). Partial results were kept; return them too.' -ForegroundColor Yellow }
    130 { Write-Host 'Interrupted. Partial results were kept; return them too.' -ForegroundColor Yellow }
    default { Write-Host ('Exit code ' + $code) -ForegroundColor Yellow }
  }
}
exit $code
