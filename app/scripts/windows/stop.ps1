param([Parameter(Mandatory = $true)][string]$Root)

$ErrorActionPreference = 'SilentlyContinue'
$names = @('node.exe', 'powershell.exe', 'cmd.exe', 'wscript.exe')
$marks = @('scripts', 'server', 'runtime', 'official-plugins') | ForEach-Object { (Join-Path $Root $_) + '\' }

function Get-DeckProcesses {
  Get-CimInstance Win32_Process | Where-Object {
    $p = $_
    if ($p.ProcessId -eq $PID -or $names -notcontains $p.Name -or -not $p.CommandLine) { return $false }
    foreach ($m in $marks) { if ($p.CommandLine.IndexOf($m, [StringComparison]::OrdinalIgnoreCase) -ge 0) { return $true } }
    return $false
  }
}

for ($i = 0; $i -lt 20; $i++) {
  $found = @(Get-DeckProcesses)
  if (-not $found.Count) { break }
  $found | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Start-Sleep -Milliseconds 250
}
exit 0
