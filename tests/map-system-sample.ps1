# Only sample the Chrome process IDs from the isolated Playwright session.
$ErrorActionPreference='Stop'
while ($s=[Console]::ReadLine()) {
  $procIds=[int[]]($s.Split(','))
  $browser=Get-CimInstance -ClassName Win32_PerfRawData_PerfProc_Process | Where-Object {$_.IDProcess -in $procIds}
  $private=($browser | Measure-Object -Property WorkingSetPrivate -Sum).Sum
  $data=@{ram=[math]::Round($private/1MB)}
  try {
    $vram=Get-CimInstance -ClassName Win32_PerfRawData_GPUPerformanceCounters_GPUProcessMemory | Where-Object {$_.Name -match '^pid_(\d+)_' -and [int]$Matches[1] -in $procIds}
    $gpu=Get-CimInstance -ClassName Win32_PerfRawData_GPUPerformanceCounters_GPUEngine | Where-Object {$_.Name -match '^pid_(\d+)_.+engtype_3D$' -and [int]$Matches[1] -in $procIds}
    if ($vram) { $data.dedicated=[math]::Round(($vram | Measure-Object -Property DedicatedUsage -Sum).Sum/1MB) }
    if ($gpu) {
      $data.gpu=($gpu | Measure-Object -Property RunningTime -Sum).Sum
      $data.at=($gpu | Select-Object -First 1).Timestamp_Sys100NS
    }
  } catch { # GPU counters are optional, e.g. Windows remote sessions.
  }
  [Console]::WriteLine(($data | ConvertTo-Json -Compress))
}
