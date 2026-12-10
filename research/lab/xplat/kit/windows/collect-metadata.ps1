# Simbly cross-platform kit - Windows hardware metadata collector.
# Windows PowerShell 5.1+, no administrator rights, no installation.
# Official interfaces only: CIM/WMI classes, registry (read-only), powercfg,
# kernel32 GetLogicalProcessorInformationEx.
# Every section fails soft: an unreadable value is left out and reported in "errors".
# NOT collected: serial numbers, computer name, user/account names, domain,
# product id, registered owner, paths, process lists, network identifiers.
param(
  [Parameter(Mandatory = $true)][string]$OutFile
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$result = [ordered]@{
  schema       = 'simbly-xplat-windows-raw-1'
  collector    = 'collect-metadata.ps1'
  languageMode = [string]$ExecutionContext.SessionState.LanguageMode
  errors       = @()
}
function Add-Err([string]$section, $err) {
  $script:result.errors += [ordered]@{ section = $section; message = ([string]$err).Substring(0, [Math]::Min(300, ([string]$err).Length)) }
}
function Pick($obj, [string[]]$names) {
  $h = [ordered]@{}
  foreach ($n in $names) {
    $p = $obj.PSObject.Properties[$n]
    if ($p -ne $null -and $p.Value -ne $null) { $h[$n] = $p.Value }
  }
  return $h
}

# ---- processor
try {
  $cpu = Get-CimInstance -ClassName Win32_Processor | Select-Object -First 1
  $result.processor = Pick $cpu @('Name', 'Manufacturer', 'Caption', 'Architecture', 'NumberOfCores', 'NumberOfLogicalProcessors', 'MaxClockSpeed', 'CurrentClockSpeed', 'L2CacheSize', 'L3CacheSize', 'AddressWidth')
  $result.processorSockets = @(Get-CimInstance -ClassName Win32_Processor).Count
} catch { Add-Err 'processor' $_ }

# ---- computer system (no Name / UserName / Domain)
try {
  $cs = Get-CimInstance -ClassName Win32_ComputerSystem
  $result.computerSystem = Pick $cs @('Manufacturer', 'Model', 'SystemFamily', 'TotalPhysicalMemory', 'HypervisorPresent', 'NumberOfLogicalProcessors', 'NumberOfProcessors')
} catch { Add-Err 'computerSystem' $_ }

# ---- memory modules (no SerialNumber)
try {
  $mods = @()
  foreach ($m in @(Get-CimInstance -ClassName Win32_PhysicalMemory)) {
    $mods += (Pick $m @('Capacity', 'Speed', 'ConfiguredClockSpeed', 'SMBIOSMemoryType', 'FormFactor', 'Manufacturer', 'PartNumber', 'DataWidth', 'DeviceLocator'))
  }
  $result.memoryModules = $mods
} catch { Add-Err 'memoryModules' $_ }

# ---- operating system (no CSName / RegisteredUser / SerialNumber)
try {
  $os = Get-CimInstance -ClassName Win32_OperatingSystem
  $o = [ordered]@{
    Caption                  = $os.Caption
    Version                  = $os.Version
    BuildNumber              = $os.BuildNumber
    OSArchitecture           = $os.OSArchitecture
    TotalVisibleMemorySizeKB = [double]$os.TotalVisibleMemorySize
    FreePhysicalMemoryKB     = [double]$os.FreePhysicalMemory
  }
  try {
    $cv = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
    foreach ($n in @('DisplayVersion', 'UBR', 'EditionID', 'CurrentBuild')) {
      $p = $cv.PSObject.Properties[$n]
      if ($p -ne $null) { $o[$n] = $p.Value }
    }
  } catch { Add-Err 'os.registry' $_ }
  $result.os = $o
} catch { Add-Err 'os' $_ }

# ---- CPU topology: EfficiencyClass and SMT flag per physical core
try {
  if (-not ('SimblyXplatTopology' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class SimblyXplatTopology {
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool GetLogicalProcessorInformationEx(int relationshipType, IntPtr buffer, ref uint returnedLength);
  static int PopCount(ulong x) { int c = 0; while (x != 0) { c += (int)(x & 1UL); x >>= 1; } return c; }
  // Returns one row per physical core: { efficiencyClass, flags, logicalProcessors }.
  public static int[][] Cores() {
    uint len = 0;
    GetLogicalProcessorInformationEx(0, IntPtr.Zero, ref len);
    if (len == 0) throw new Exception("GetLogicalProcessorInformationEx size query failed: " + Marshal.GetLastWin32Error());
    IntPtr buf = Marshal.AllocHGlobal((int)len);
    try {
      if (!GetLogicalProcessorInformationEx(0, buf, ref len)) throw new Exception("GetLogicalProcessorInformationEx failed: " + Marshal.GetLastWin32Error());
      List<int[]> rows = new List<int[]>();
      int ptrSize = IntPtr.Size;
      int stride = ptrSize == 8 ? 16 : 12;   // sizeof(GROUP_AFFINITY)
      long off = 0;
      while (off < len) {
        IntPtr p = new IntPtr(buf.ToInt64() + off);
        int rel = Marshal.ReadInt32(p, 0);
        int size = Marshal.ReadInt32(p, 4);
        if (size <= 0) break;
        if (rel == 0) { // RelationProcessorCore
          int flags = Marshal.ReadByte(p, 8);
          int eff = Marshal.ReadByte(p, 9);
          int groups = Marshal.ReadInt16(p, 30);
          int logical = 0;
          for (int g = 0; g < groups; g++) {
            ulong mask = ptrSize == 8 ? (ulong)Marshal.ReadInt64(p, 32 + g * stride) : (ulong)(uint)Marshal.ReadInt32(p, 32 + g * stride);
            logical += PopCount(mask);
          }
          rows.Add(new int[] { eff, flags, logical });
        }
        off += size;
      }
      return rows.ToArray();
    } finally { Marshal.FreeHGlobal(buf); }
  }
}
'@
  }
  $cores = @()
  foreach ($r in [SimblyXplatTopology]::Cores()) {
    $cores += [ordered]@{ efficiencyClass = [int]$r[0]; smt = ((([int]$r[1]) -band 1) -eq 1); logical = [int]$r[2] }
  }
  $result.topology = [ordered]@{ source = 'GetLogicalProcessorInformationEx'; cores = $cores }
} catch {
  $result.topology = [ordered]@{ source = 'GetLogicalProcessorInformationEx'; cores = @(); error = ([string]$_) }
  Add-Err 'topology' $_
}

# ---- power source, battery, power plan, power mode overlay
$power = [ordered]@{}
try {
  Add-Type -AssemblyName System.Windows.Forms
  $ps = [System.Windows.Forms.SystemInformation]::PowerStatus
  $power.powerLineStatus = [string]$ps.PowerLineStatus
  $power.batteryChargeStatus = [string]$ps.BatteryChargeStatus
  $power.batteryLifePercent = [double]$ps.BatteryLifePercent
} catch { Add-Err 'power.status' $_ }
try {
  $power.batteryPresent = (@(Get-CimInstance -ClassName Win32_Battery).Count -gt 0)
} catch { Add-Err 'power.battery' $_ }
try {
  $scheme = (& powercfg.exe /getactivescheme) | Out-String
  # Only the GUID is kept: a custom plan name is user-typed free text (privacy).
  $m = [regex]::Match($scheme, '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})')
  if ($m.Success) { $power.activeSchemeGuid = $m.Groups[1].Value }
} catch { Add-Err 'power.scheme' $_ }
try {
  $ov = Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes'
  foreach ($pair in @(@('ActiveOverlayAcPowerScheme', 'overlayAc'), @('ActiveOverlayDcPowerScheme', 'overlayDc'))) {
    $p = $ov.PSObject.Properties[$pair[0]]
    if ($p -ne $null) { $power[$pair[1]] = [string]$p.Value }
  }
} catch { Add-Err 'power.overlay' $_ }
$result.power = $power

# ---- GPU (context only; workloads do not use it)
try {
  $g = @()
  foreach ($v in @(Get-CimInstance -ClassName Win32_VideoController)) { $g += (Pick $v @('Name', 'DriverVersion')) }
  $result.gpu = $g
} catch { Add-Err 'gpu' $_ }

# ---- virtualization-based security (can affect performance; read-only)
try {
  $dg = Get-CimInstance -Namespace 'root\Microsoft\Windows\DeviceGuard' -ClassName Win32_DeviceGuard
  $result.deviceGuard = [ordered]@{
    VirtualizationBasedSecurityStatus = $dg.VirtualizationBasedSecurityStatus
    SecurityServicesRunning           = @($dg.SecurityServicesRunning)
  }
} catch { Add-Err 'deviceGuard' $_ }

$json = $result | ConvertTo-Json -Depth 6
[System.IO.File]::WriteAllText($OutFile, $json, (New-Object System.Text.UTF8Encoding($false)))
