param([Parameter(Mandatory = $true)][string]$Setup)

$ErrorActionPreference = 'Stop'
$App = Join-Path $env:TEMP 'my apps\Vibe Deck'
$Data = Join-Path $env:LOCALAPPDATA 'Vibe Deck'
$Startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Vibe Deck.lnk'
$Desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Vibe Deck.lnk'
$Menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Vibe Deck\Vibe Deck.lnk'
$script:failed = 0

function Check([string]$name, [bool]$ok) {
  if ($ok) { Write-Host "ok    $name" } else { Write-Host "FAIL  $name"; $script:failed++ }
}

function Install-Deck([string]$dir) {
  $p = Start-Process $Setup -ArgumentList ('/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /LANG=en /TASKS="desktopicon,autostart,firewall" /LOG="' + $env:TEMP + '\setup.log" /DIR="' + $dir + '"') -Wait -PassThru
  return $p.ExitCode
}

function Test-Deck([int]$seconds) {
  for ($i = 0; $i -lt $seconds; $i++) {
    try { if ((Invoke-RestMethod 'http://127.0.0.1:8787/api/health' -TimeoutSec 2).ok) { return $true } } catch { }
    Start-Sleep 1
  }
  return $false
}

function Open-Shortcut([string]$file) {
  $link = (New-Object -ComObject WScript.Shell).CreateShortcut($file)
  Start-Process $link.TargetPath -ArgumentList $link.Arguments -WorkingDirectory $link.WorkingDirectory
}

function Get-DeckNode {
  return @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.EndsWith('\my apps\Vibe Deck\runtime\node.exe', 'OrdinalIgnoreCase') })
}

$env:PATH = ($env:PATH -split ';' | Where-Object { $_ -and -not (Test-Path (Join-Path $_ 'node.exe')) }) -join ';'
Check 'Node.js is not on the PATH' (-not (Get-Command node.exe -ErrorAction SilentlyContinue))

Check 'setup ends well' ((Install-Deck $App) -eq 0)
Check 'program in the chosen folder' (Test-Path "$App\install.json")
Check 'desktop, menu and startup shortcuts' ((Test-Path $Desktop) -and (Test-Path $Menu) -and (Test-Path $Startup))
netsh advfirewall firewall show rule name="Vibe Deck" | Out-Null
Check 'firewall rule' ($LASTEXITCODE -eq 0)

Open-Shortcut $Startup
Check 'the deck answers' (Test-Deck 90)
Check 'it uses the Node.js inside the package' ((Get-DeckNode).Count -gt 0)
Check 'personal data is outside the program' ((Test-Path "$Data\.env") -and (Test-Path "$Data\config") -and -not (Test-Path "$App\data"))

$before = Select-String -Path "$Data\.env" -Pattern '^DOCK_TOKEN=.+' | ForEach-Object { $_.Line }
New-Item "$App\server\left-over.js" -ItemType File | Out-Null
Check 'update over a running deck' ((Install-Deck $App) -eq 0)
Check 'update: the old deck was stopped' ((Get-DeckNode).Count -eq 0)
Check 'update: old files are gone' (-not (Test-Path "$App\server\left-over.js"))
Check 'update: same access code' ($before -and $before -eq (Select-String -Path "$Data\.env" -Pattern '^DOCK_TOKEN=.+' | ForEach-Object { $_.Line }))
Open-Shortcut $Menu
Check 'update: the deck answers' (Test-Deck 90)

$full = Join-Path $env:TEMP 'full'
New-Item $full -ItemType Directory -Force | Out-Null
Set-Content "$full\file.txt" 'mine'
Check 'a folder with files is never replaced' ((Install-Deck $full) -eq 0 -and (Test-Path "$full\file.txt") -and -not (Test-Path "$full\install.json") -and (Test-Path "$full\Vibe Deck\install.json"))

Start-Process "$App\unins000.exe" -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -Wait
for ($i = 0; $i -lt 30 -and (Test-Path $App); $i++) { Start-Sleep 1 }
Check 'uninstall: program gone' (-not (Test-Path $App))
Check 'uninstall: shortcuts gone' (-not (Test-Path $Desktop) -and -not (Test-Path $Menu) -and -not (Test-Path $Startup))
Check 'uninstall: the deck is stopped' ((Get-DeckNode).Count -eq 0)
Check 'uninstall: data kept' (Test-Path "$Data\.env")
netsh advfirewall firewall show rule name="Vibe Deck" | Out-Null
Check 'uninstall: firewall rule removed' ($LASTEXITCODE -ne 0)

if ($script:failed) {
  Get-Content "$env:TEMP\setup.log" -Tail 60 -ErrorAction SilentlyContinue
  Get-Content "$Data\data\dock.log" -Tail 40 -ErrorAction SilentlyContinue
  exit 1
}
exit 0
