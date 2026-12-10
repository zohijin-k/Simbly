# Simbly v3 workload kit - Windows entry point (Windows PowerShell 5.1+, no administrator rights).
#
#   .\run-workloads.cmd -Smoke          # ~1-2 minute kit self-test (NOT evidence)
#   .\run-workloads.cmd                 # WK-1: TypeScript build + tile render (+ Blender if -Blender), ~10-15 minutes
#
# Options:
#   -Smoke                     run the short self-test protocol
#   -Blender                   also run the optional Blender CPU step (needs a user-provided portable Blender in
#                              .\blender-portable\ or -BlenderPath). Without Blender the step is skipped, never fails.
#   -BlenderPath <file>        full path to blender.exe (must exist and be named blender.exe)
#   -ConfirmAcPower            use when Windows cannot report the power source; you confirm AC power
#   -AllowNodeVersionMismatch  run with a Node version other than the registered one (recorded deviation)
#   -AllowBattery              run on battery (recorded; NOT conforming)
[CmdletBinding()]
param(
  [switch]$Smoke,
  [switch]$Blender,
  [string]$BlenderPath = '',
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
  Write-Host 'Run this first (official portable zip, SHA256-verified, extracted into .\runtime; nothing is installed):'
  Write-Host '  powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-runtime.ps1 -Download'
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
if ($BlenderPath -ne '') {
  if (-not (Test-Path -LiteralPath $BlenderPath -PathType Leaf) -or ((Split-Path -Leaf $BlenderPath) -ne 'blender.exe')) {
    Write-Host 'BlenderPath must be an existing file named blender.exe.' -ForegroundColor Yellow
    exit 2
  }
  $env:SIMBLY_BLENDER = (Resolve-Path -LiteralPath $BlenderPath).Path
}

$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
if ($Smoke) { $label = 'smoke-' + $stamp + 'Z'; $protocol = 'protocol\WK-smoke.json' }
else { $label = 'win-' + $stamp + 'Z'; $protocol = 'protocol\WK-1.protocol.json' }
$out = 'results\' + $label
New-Item -ItemType Directory -Force -Path 'results' | Out-Null

$nodeArgs = @('node\wk-run.mjs', 'run', '--protocol', $protocol, '--out', $out)
if ($Blender) { $nodeArgs += '--blender' }
if ($ConfirmAcPower) { $nodeArgs += '--confirm-ac' }
if ($AllowNodeVersionMismatch) { $nodeArgs += '--allow-node-mismatch' }
if ($AllowBattery) { $nodeArgs += '--allow-battery' }

Write-Host ''
Write-Host 'Keep this window in the foreground. Do not use the laptop until it finishes.'
Write-Host 'To stop safely: press Ctrl+C, or create an empty file named STOP in this folder.'
Write-Host ''

$ErrorActionPreference = 'Continue'
$code = $null
$proc = Start-Process -FilePath $node -ArgumentList $nodeArgs -NoNewWindow -PassThru
$null = $proc.Handle
try {
  $proc.WaitForExit()
} finally {
  $proc.WaitForExit()
  $code = $proc.ExitCode
  if (Test-Path -LiteralPath (Join-Path $out 'manifest.json')) {
    $zip = 'results\simbly-v3-wk-result-' + $label + '.zip'
    try {
      Compress-Archive -Path ($out + '\*') -DestinationPath $zip -Force
      $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash.ToLower()
      [System.IO.File]::WriteAllText((Join-Path $KitRoot ($zip + '.sha256')), ($hash + '  ' + (Split-Path -Leaf $zip) + "`n"))
      Write-Host ''
      Write-Host 'Result package:' -ForegroundColor Green
      Write-Host ('  ' + $zip)
      Write-Host ('  SHA256 ' + $hash)
      Write-Host 'Copy the zip and the .sha256 file to the Mac.'
    } catch {
      Write-Host ('Could not create the zip (' + $_ + '). Copy the folder ' + $out + ' instead.') -ForegroundColor Yellow
    }
  }
  switch ($code) {
    0 { Write-Host 'Finished: all workloads complete, validator PASS.' -ForegroundColor Green }
    1 { Write-Host 'Finished, but the result validator reported errors. Return the result anyway.' -ForegroundColor Yellow }
    2 { Write-Host 'Not started (see the message above).' -ForegroundColor Yellow }
    3 { Write-Host 'A workload stopped or failed (see above). Partial results were kept; return them too.' -ForegroundColor Yellow }
    130 { Write-Host 'Interrupted. Partial results were kept; return them too.' -ForegroundColor Yellow }
    default { Write-Host ('Exit code ' + $code) -ForegroundColor Yellow }
  }
}
exit $code
