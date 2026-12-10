# Simbly cross-platform kit - portable Node.js runtime setup (no installer, no admin, no PATH change).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-runtime.ps1 -Download
#     downloads the official zip from nodejs.org into .\runtime, verifies SHA256, extracts it.
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\setup-runtime.ps1
#     uses a zip you already placed in .\runtime (downloaded yourself), verifies and extracts it.
#
# Nothing is installed system-wide. Deleting the kit folder removes the runtime.
param([switch]$Download)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Version = 'v26.13.1'
$ZipName = 'node-' + $Version + '-win-x64.zip'
$Sha256 = 'e2edda75bfb089654705cf65a13b58933bfd5f57148e8ebda916f58a2474f1f7'   # nodejs.org/dist/v26.13.1/SHASUMS256.txt
$Url = 'https://nodejs.org/dist/' + $Version + '/' + $ZipName

if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64' -and $env:PROCESSOR_ARCHITEW6432 -ne 'AMD64') {
  Write-Host ('This kit registers the x64 runtime; this Windows reports ' + $env:PROCESSOR_ARCHITECTURE + '. Stop and report this.') -ForegroundColor Yellow
  exit 2
}
$Runtime = Join-Path $PSScriptRoot 'runtime'
New-Item -ItemType Directory -Force -Path $Runtime | Out-Null
$Zip = Join-Path $Runtime $ZipName
$NodeExe = Join-Path $Runtime ('node-' + $Version + '-win-x64\node.exe')

if (Test-Path -LiteralPath $NodeExe) {
  Write-Host ('Runtime already present: ' + (& $NodeExe --version))
  exit 0
}
if (-not (Test-Path -LiteralPath $Zip)) {
  if (-not $Download) {
    Write-Host 'No runtime zip found.'
    Write-Host ('Either run again with -Download, or download ' + $Url)
    Write-Host 'yourself and put the zip into the runtime folder of this kit.'
    exit 2
  }
  Write-Host ('Downloading ' + $Url)
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest -Uri $Url -OutFile $Zip -UseBasicParsing
}
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $Zip).Hash.ToLower()
if ($hash -ne $Sha256) {
  $bad = $Zip + '.rejected'
  Move-Item -LiteralPath $Zip -Destination $bad -Force
  Write-Host ('SHA256 mismatch: got ' + $hash + ', expected ' + $Sha256 + '. The file was renamed to .rejected and NOT used. Run again with -Download.') -ForegroundColor Red
  exit 3
}
Write-Host ('SHA256 verified: ' + $hash)
Expand-Archive -LiteralPath $Zip -DestinationPath $Runtime -Force
Write-Host ('Runtime ready: ' + (& $NodeExe --version))
