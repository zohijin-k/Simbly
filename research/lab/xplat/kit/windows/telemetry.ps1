# Simbly cross-platform kit - between-run telemetry server (Windows PowerShell 5.1+, no admin).
# Started by node/xrun.mjs. Line protocol on stdin/stdout:
#   -> "sample <id>"  <- one JSON line {type:"sample", id:<id>, ...}  (id lets Node drop late replies)
#   -> "quit"    (or stdin closed) ends the process.
# Idle (blocked on stdin) between requests, so it adds no load during timed runs.
# While alive it asks Windows not to sleep or turn off the display
# (SetThreadExecutionState; released automatically when the process exits).
# Never reference $input in this script: it would make the host consume all of stdin.
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'
# Own UTF-8 writer on stdout: does not change the code page of the console shared with the user's window.
$out = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), (New-Object System.Text.UTF8Encoding($false)))
$out.AutoFlush = $true

$readyErrors = @()
$keepAwake = $false
try {
  if (-not ('SimblyXplatPower' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SimblyXplatPower {
  [DllImport("kernel32.dll")]
  public static extern uint SetThreadExecutionState(uint esFlags);
}
'@
  }
  # ES_CONTINUOUS (0x80000000) | ES_SYSTEM_REQUIRED (0x1) | ES_DISPLAY_REQUIRED (0x2), written in decimal
  # because Windows PowerShell parses 0x80000003 as a negative Int32.
  $prev = [SimblyXplatPower]::SetThreadExecutionState([uint32]2147483651)
  $keepAwake = ($prev -ne 0)
} catch { $readyErrors += ('keepAwake: ' + [string]$_) }

$haveForms = $false
try { Add-Type -AssemblyName System.Windows.Forms; $haveForms = $true } catch { $readyErrors += ('forms: ' + [string]$_) }

function Get-NumericProps($inst) {
  $h = [ordered]@{}
  foreach ($p in $inst.CimInstanceProperties) {
    if ($p.Value -eq $null) { continue }
    if ($p.Name -eq 'Name') { $h['Name'] = [string]$p.Value; continue }
    if ($p.Value -is [ValueType]) { $h[$p.Name] = [string]$p.Value }   # strings keep 64-bit counters exact
  }
  return $h
}

function Get-Sample([int]$id) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $s = [ordered]@{ type = 'sample'; id = $id; t = (Get-Date).ToUniversalTime().ToString('o'); errors = @() }
  if ($haveForms) {
    try {
      $ps = [System.Windows.Forms.SystemInformation]::PowerStatus
      $s.powerLineStatus = [string]$ps.PowerLineStatus
      $s.batteryLifePercent = [double]$ps.BatteryLifePercent
    } catch { $s.errors += ('power: ' + [string]$_) }
  }
  try {
    $zones = @()
    foreach ($z in @(Get-CimInstance -ClassName Win32_PerfRawData_Counters_ThermalZoneInformation -OperationTimeoutSec 4 -ErrorAction Stop)) { $zones += (Get-NumericProps $z) }
    $s.thermal = $zones
  } catch { $s.errors += ('thermal: ' + [string]$_) }
  try {
    $c = Get-CimInstance -ClassName Win32_PerfRawData_Counters_ProcessorInformation -Filter "Name='_Total'" -OperationTimeoutSec 4 -ErrorAction Stop | Select-Object -First 1
    if ($c -ne $null) { $s.cpu = Get-NumericProps $c }
  } catch { $s.errors += ('cpu: ' + [string]$_) }
  $s.sampleMs = $sw.Elapsed.TotalMilliseconds
  return $s
}

$ready = [ordered]@{ type = 'ready'; keepAwake = $keepAwake; languageMode = [string]$ExecutionContext.SessionState.LanguageMode; errors = $readyErrors }
$out.WriteLine(($ready | ConvertTo-Json -Compress -Depth 4))

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $line = $line.Trim()
  if ($line -eq 'quit') { break }
  if ($line -match '^sample (\d+)$') {
    $sample = Get-Sample ([int]$matches[1])
    $out.WriteLine(($sample | ConvertTo-Json -Compress -Depth 5))
  }
}
