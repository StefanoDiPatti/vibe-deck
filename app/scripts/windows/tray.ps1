param([switch]$Panel)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$HomeDir = $Root
if ($env:DOCK_HOME) { $HomeDir = $env:DOCK_HOME }
elseif (Test-Path (Join-Path $Root 'install.json')) { $HomeDir = Join-Path $env:LOCALAPPDATA 'Vibe Deck' }
$DataDir = Join-Path $HomeDir 'data'
$Log = Join-Path $DataDir 'dock.log'
$Runtime = Join-Path $DataDir 'runtime.json'

function T([string]$it, [string]$en) {
  $lang = $env:DOCK_LANG
  if (-not $lang) { $lang = (Get-UICulture).TwoLetterISOLanguageName }
  if ($lang -eq 'it') { return $it }
  return $en
}

function Show-Message([string]$text, [string]$icon = 'Information') {
  [void][System.Windows.Forms.MessageBox]::Show($text, 'Vibe Deck', 'OK', $icon)
}

function Get-PortQuick {
  $envFile = Join-Path $HomeDir '.env'
  if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile) { if ($line -match '^\s*PORT\s*=\s*(\d+)') { return $Matches[1] } }
  }
  return '8787'
}
function Open-Panel { Start-Process ('http://127.0.0.1:' + (Get-PortQuick) + '/control') }

$mutex = New-Object System.Threading.Mutex($false, 'Local\VibeDeckTray')
if (-not $mutex.WaitOne(0)) {
  Open-Panel
  exit 0
}

$node = Join-Path $Root 'runtime\node.exe'
if (-not (Test-Path $node)) {
  $found = Get-Command node.exe -ErrorAction SilentlyContinue
  $node = if ($found) { $found.Source } else { '' }
}
if (-not $node) {
  Show-Message (T 'Node.js non trovato. Avvia start.bat dalla cartella del progetto per installarlo.' 'Node.js not found. Run start.bat from the project folder to install it.') 'Error'
  exit 1
}

if (-not (Test-Path $DataDir)) { [void](New-Item -ItemType Directory -Force -Path $DataDir) }
if ((Test-Path $Log) -and (Get-Item $Log).Length -gt 2MB) { Move-Item $Log "$Log.1" -Force }

function Read-EnvValue([string]$name) {
  $envFile = Join-Path $HomeDir '.env'
  if (-not (Test-Path $envFile)) { return '' }
  foreach ($line in Get-Content $envFile) {
    if ($line -match "^\s*$name\s*=\s*(.*)$") { return $Matches[1].Trim().Trim('"').Trim("'") }
  }
  return ''
}

function Read-Runtime {
  try { return Get-Content $Runtime -Raw | ConvertFrom-Json } catch { return $null }
}

function Get-Port {
  $p = Read-EnvValue 'PORT'
  if ($p -match '^\d+$') { return $p }
  return '8787'
}

function New-DockIcon([System.Drawing.Color]$color) {
  $bmp = New-Object System.Drawing.Bitmap 32, 32
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)
  $brush = New-Object System.Drawing.SolidBrush $color
  foreach ($x in 0, 1) { foreach ($y in 0, 1) { $g.FillRectangle($brush, 2 + $x * 15, 2 + $y * 15, 13, 13) } }
  $g.Dispose()
  return [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
}
$iconOn = New-DockIcon ([System.Drawing.Color]::FromArgb(61, 139, 253))
$iconOff = New-DockIcon ([System.Drawing.Color]::FromArgb(110, 127, 144))

$script:proc = $null
$script:stopping = $false
$script:startedAt = $null
$script:announced = $false

function Start-Dock {
  $script:stopping = $false
  $script:announced = $false
  $script:startedAt = Get-Date
  $bootstrap = Join-Path $Root 'scripts\bootstrap.js'
  Add-Content -Path $Log -Value ("`r`n===== avvio " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + " =====") -Encoding UTF8
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $env:ComSpec
  $psi.Arguments = '/d /s /c " "' + $node + '" "' + $bootstrap + '" --service >> "' + $Log + '" 2>&1 "'
  $psi.WorkingDirectory = $Root
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $script:proc = [System.Diagnostics.Process]::Start($psi)
  $tray.Icon = $iconOn
  $tray.Text = (T 'Vibe Deck - avvio...' 'Vibe Deck - starting...')
  $statusItem.Text = (T 'Vibe Deck - avvio in corso' 'Vibe Deck - starting')
}

function Stop-Dock {
  $script:stopping = $true
  if ($script:proc -and -not $script:proc.HasExited) {
    & taskkill.exe /T /F /PID $script:proc.Id | Out-Null
    $script:proc.WaitForExit(5000) | Out-Null
  }
  $tray.Icon = $iconOff
  $tray.Text = (T 'Vibe Deck - ferma' 'Vibe Deck - stopped')
  $statusItem.Text = (T 'Vibe Deck - ferma' 'Vibe Deck - stopped')
}

function Get-TabletInfo {
  $rt = Read-Runtime
  $token = Read-EnvValue 'DOCK_TOKEN'
  $lines = @()
  if ($rt -and $rt.urls) {
    $lines += (T 'Apri sul tablet:' 'Open on the tablet:')
    foreach ($u in $rt.urls) { $lines += '   ' + $u }
    if ($token) { $lines += ''; $lines += (T 'Codice di accesso: ' 'Access code: ') + $token; $lines += ''; $lines += (T 'Link diretto: ' 'Direct link: ') + $rt.urls[0] + '/?t=' + $token }
  } else {
    $lines += (T 'Indirizzo non ancora disponibile (la dock sta partendo o si e'' fermata).' 'Address not available yet (the deck is starting or has stopped).')
    $lines += (T 'Controlla il log dal menu.' 'Check the log from the menu.')
  }
  return ($lines -join "`r`n")
}

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = $iconOff
$tray.Text = 'Vibe Deck'
$menu = New-Object System.Windows.Forms.ContextMenuStrip

$statusItem = $menu.Items.Add('Vibe Deck')
$statusItem.Enabled = $false
[void]$menu.Items.Add('-')

$panelItem = $menu.Items.Add((T 'Pannello di controllo' 'Control panel'))
$panelItem.Font = New-Object System.Drawing.Font($panelItem.Font, [System.Drawing.FontStyle]::Bold)
$panelItem.Add_Click({ Open-Panel })

$openItem = $menu.Items.Add((T 'Apri la dock su questo PC' 'Open the deck on this PC'))
$openItem.Add_Click({ Start-Process ('http://127.0.0.1:' + (Get-Port) + '/?t=' + (Read-EnvValue 'DOCK_TOKEN')) })

$infoItem = $menu.Items.Add((T 'Indirizzo e codice per il tablet...' 'Address and code for the tablet...'))
$infoItem.Add_Click({
  $text = Get-TabletInfo
  try { [System.Windows.Forms.Clipboard]::SetText($text) } catch { }
  Show-Message ($text + "`r`n`r`n" + (T '(copiato negli appunti)' '(copied to the clipboard)'))
})

$logItem = $menu.Items.Add((T 'Apri il log' 'Open the log'))
$logItem.Add_Click({ if (Test-Path $Log) { Start-Process notepad.exe -ArgumentList ('"' + $Log + '"') } })

$folderItem = $menu.Items.Add((T 'Apri la cartella della dock' 'Open the deck folder'))
$folderItem.Add_Click({ Start-Process explorer.exe -ArgumentList ('"' + $HomeDir + '"') })

[void]$menu.Items.Add('-')
$restartItem = $menu.Items.Add((T 'Riavvia' 'Restart'))
$restartItem.Add_Click({ Stop-Dock; Start-Dock })

$exitItem = $menu.Items.Add((T 'Chiudi Vibe Deck' 'Quit Vibe Deck'))
$exitItem.Add_Click({
  Stop-Dock
  $timer.Stop()
  $tray.Visible = $false
  $tray.Dispose()
  [System.Windows.Forms.Application]::Exit()
})

$tray.ContextMenuStrip = $menu
$tray.Add_DoubleClick({ Open-Panel })
$tray.Visible = $true

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 2000
$timer.Add_Tick({
  if (-not $script:proc) { return }
  if ($script:proc.HasExited) {
    if ($script:stopping) { return }
    $code = $script:proc.ExitCode
    $script:stopping = $true
    $tray.Icon = $iconOff
    if ($code -eq 3) {
      $tray.ShowBalloonTip(6000, 'Vibe Deck', (T 'La porta e'' gia'' in uso: la dock e'' gia'' avviata in un''altra finestra?' 'The port is already in use: is Vibe Deck already running in another window?'), 'Warning')
      $tray.Text = (T 'Vibe Deck - porta occupata' 'Vibe Deck - port in use')
      $statusItem.Text = (T 'Vibe Deck - porta occupata' 'Vibe Deck - port in use')
    } else {
      $tray.ShowBalloonTip(6000, 'Vibe Deck', (T 'La dock si e'' fermata. Apri il log dal menu dell''icona.' 'Vibe Deck stopped. Open the log from the menu of the icon.'), 'Error')
      $tray.Text = (T 'Vibe Deck - ferma' 'Vibe Deck - stopped')
      $statusItem.Text = (T 'Vibe Deck - ferma (vedi log)' 'Vibe Deck - stopped (see log)')
    }
    return
  }
  if (-not $script:announced) {
    $rt = Read-Runtime
    if ($rt -and $rt.urls -and ([datetime]$rt.startedAt) -ge $script:startedAt.AddSeconds(-5)) {
      $script:announced = $true
      $url = $rt.urls[0]
      $tray.Text = (T 'Vibe Deck - attiva' 'Vibe Deck - running')
      $statusItem.Text = (T 'Vibe Deck - attiva su ' 'Vibe Deck - running at ') + $url
      if ($Panel) {
        $script:Panel = $false
        Open-Panel
      } else {
        $tray.ShowBalloonTip(4000, (T 'Vibe Deck attiva' 'Vibe Deck is running'), (T 'Sul tablet: ' 'On the tablet: ') + $url + "`n" + (T 'Doppio clic sull''icona: pannello di controllo.' 'Double click the icon: control panel.'), 'Info')
      }
    }
  }
})

Start-Dock
$timer.Start()
[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
