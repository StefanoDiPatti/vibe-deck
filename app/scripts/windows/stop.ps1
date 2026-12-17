param([Parameter(Mandatory = $true)][string]$Root)

$ErrorActionPreference = 'SilentlyContinue'
$names = @('node.exe', 'powershell.exe', 'cmd.exe', 'wscript.exe')
Add-Type -Namespace VibeDeck -Name Native -MemberDefinition @'
[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern uint GetLongPathName(string path, System.Text.StringBuilder text, uint size);
[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern uint GetShortPathName(string path, System.Text.StringBuilder text, uint size);
'@
$long = New-Object System.Text.StringBuilder 1024
$short = New-Object System.Text.StringBuilder 1024
[void][VibeDeck.Native]::GetLongPathName($Root, $long, 1024)
[void][VibeDeck.Native]::GetShortPathName($Root, $short, 1024)
$roots = @($Root, $long.ToString(), $short.ToString()) | Where-Object { $_ } | Select-Object -Unique
$marks = foreach ($r in $roots) { foreach ($d in 'scripts', 'server', 'runtime', 'official-plugins') { $r.TrimEnd('\') + '\' + $d + '\' } }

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
