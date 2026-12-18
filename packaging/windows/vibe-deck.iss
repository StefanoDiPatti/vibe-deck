#ifndef AppVersion
  #error Use packaging/build.js windows
#endif

[Setup]
AppId={{7A0C4B5E-3B0F-4C55-9E0B-6D2B6C1D9F31}
AppName=Vibe Deck
AppVersion={#AppVersion}
AppVerName=Vibe Deck {#AppVersion}
AppPublisher=Stefano Di Patti
AppPublisherURL=https://github.com/StefanoDiPatti/vibe-deck
AppSupportURL=https://github.com/StefanoDiPatti/vibe-deck/issues
AppUpdatesURL=https://github.com/StefanoDiPatti/vibe-deck/releases
DefaultDirName={autopf}\Vibe Deck
DefaultGroupName=Vibe Deck
DisableDirPage=no
DisableProgramGroupPage=no
DisableWelcomePage=no
AllowNoIcons=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
LicenseFile={#Stage}\LICENSE.txt
OutputDir={#Out}
OutputBaseFilename=VibeDeck-{#AppVersion}-windows-x64
SetupIconFile={#Stage}\scripts\windows\vibe-deck.ico
UninstallDisplayIcon={app}\scripts\windows\vibe-deck.ico
UninstallDisplayName=Vibe Deck
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
CloseApplications=no
ShowLanguageDialog=auto

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "it"; MessagesFile: "compiler:Languages\Italian.isl"

[CustomMessages]
en.Autostart=Start Vibe Deck when I sign in to Windows
it.Autostart=Avvia Vibe Deck quando accedo a Windows
en.Firewall=Let the tablet connect: open port 8787 in the Windows firewall, private networks only (asks for administrator permission)
it.Firewall=Permetti al tablet di collegarsi: apri la porta 8787 nel firewall di Windows, solo reti private (chiede i permessi di amministratore)
en.Connection=Connection:
it.Connection=Collegamento:
en.Startup=Startup:
it.Startup=Avvio:
en.FirewallFailed=The firewall rule was not created. When Windows asks, allow Vibe Deck (Node.js) on private networks.
it.FirewallFailed=La regola del firewall non è stata creata. Quando Windows lo chiede, consenti Vibe Deck (Node.js) sulle reti private.
en.PublicNetwork=Your network is set to "Public": the tablet cannot connect until you set it to "Private" (Settings > Network & internet > network properties).
it.PublicNetwork=La tua rete è impostata come "Pubblica": il tablet non può collegarsi finché non la imposti come "Privata" (Impostazioni > Rete e Internet > proprietà della rete).
en.NotEmpty=The folder %1 already contains other files: choose another one.
it.NotEmpty=La cartella %1 contiene già altri file: scegline un'altra.
en.DeleteData=Also delete your pages, settings and connections?%n%n%1%n%nThey cannot be recovered.
it.DeleteData=Cancello anche pagine, impostazioni e collegamenti?%n%n%1%n%nNon si possono recuperare.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "autostart"; Description: "{cm:Autostart}"; GroupDescription: "{cm:Startup}"
Name: "firewall"; Description: "{cm:Firewall}"; GroupDescription: "{cm:Connection}"

[InstallDelete]
Type: filesandordirs; Name: "{app}\config"
Type: filesandordirs; Name: "{app}\control"
Type: filesandordirs; Name: "{app}\extension"
Type: filesandordirs; Name: "{app}\node_modules"
Type: filesandordirs; Name: "{app}\official-plugins"
Type: filesandordirs; Name: "{app}\public"
Type: filesandordirs; Name: "{app}\runtime"
Type: filesandordirs; Name: "{app}\schema"
Type: filesandordirs; Name: "{app}\scripts"
Type: filesandordirs; Name: "{app}\server"
Type: files; Name: "{autodesktop}\Vibe Deck.lnk"
Type: files; Name: "{userstartup}\Vibe Deck.lnk"

[Files]
Source: "{#Stage}\scripts\windows\stop.ps1"; Flags: dontcopy
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Vibe Deck"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\scripts\windows\start-hidden.vbs"" /panel"; WorkingDir: "{app}"; IconFilename: "{app}\scripts\windows\vibe-deck.ico"
Name: "{group}\{cm:UninstallProgram,Vibe Deck}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Vibe Deck"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\scripts\windows\start-hidden.vbs"" /panel"; WorkingDir: "{app}"; IconFilename: "{app}\scripts\windows\vibe-deck.ico"; Tasks: desktopicon
Name: "{userstartup}\Vibe Deck"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\scripts\windows\start-hidden.vbs"""; WorkingDir: "{app}"; IconFilename: "{app}\scripts\windows\vibe-deck.ico"; Tasks: autostart

[Run]
Filename: "{sys}\wscript.exe"; Parameters: """{app}\scripts\windows\start-hidden.vbs"" /panel"; WorkingDir: "{app}"; Description: "{cm:LaunchProgram,Vibe Deck}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Code]
function PowerShell: String;
begin
  Result := ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe');
end;

procedure StopDeck(const Script: String);
var
  Code: Integer;
begin
  Exec(PowerShell, '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + Script + '" -Root "' + ExpandConstant('{app}') + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function FolderHasFiles(const Dir: String): Boolean;
var
  Found: TFindRec;
begin
  Result := False;
  if FindFirst(Dir + '\*', Found) then
  try
    repeat
      if (Found.Name <> '.') and (Found.Name <> '..') then Result := True;
    until Result or not FindNext(Found);
  finally
    FindClose(Found);
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Dir: String;
begin
  Result := True;
  if CurPageID <> wpSelectDir then Exit;
  Dir := RemoveBackslashUnlessRoot(WizardDirValue);
  if not FileExists(Dir + '\install.json') and FolderHasFiles(Dir) then
    WizardForm.DirEdit.Text := Dir + '\Vibe Deck';
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if not FileExists(ExpandConstant('{app}\install.json')) then
  begin
    if FolderHasFiles(ExpandConstant('{app}')) then
      Result := FmtMessage(CustomMessage('NotEmpty'), [ExpandConstant('{app}')]);
    Exit;
  end;
  ExtractTemporaryFile('stop.ps1');
  StopDeck(ExpandConstant('{tmp}\stop.ps1'));
end;

function FirewallScript(const Adding: Boolean): String;
begin
  Result := '/d /c netsh advfirewall firewall delete rule name="Vibe Deck" & netsh advfirewall firewall delete rule name="Vibe Deck Bluetooth"';
  if Adding then
    Result := Result + ' & netsh advfirewall firewall add rule name="Vibe Deck" dir=in action=allow protocol=TCP localport=8787 profile=private' +
      ' && netsh advfirewall firewall add rule name="Vibe Deck Bluetooth" dir=in action=allow protocol=TCP localport=8787 profile=any remoteip=192.168.137.0/24';
end;

function ChangeFirewall(const Adding: Boolean): Boolean;
var
  Code: Integer;
begin
  Result := ShellExec('runas', ExpandConstant('{cmd}'), FirewallScript(Adding), '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;

function NetworkIsPublic: Boolean;
var
  Code: Integer;
begin
  Result := Exec(PowerShell, '-NoProfile -NonInteractive -Command "if (Get-NetConnectionProfile | Where-Object { $_.IPv4Connectivity -ne ''Disconnected'' -and $_.NetworkCategory -eq ''Public'' }) { exit 7 }"', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 7);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep <> ssPostInstall) or not WizardIsTaskSelected('firewall') then Exit;
  if ChangeFirewall(True) then
    RegWriteDWordValue(HKCU, 'Software\Vibe Deck', 'Firewall', 1)
  else
    SuppressibleMsgBox(CustomMessage('FirewallFailed'), mbInformation, MB_OK, IDOK);
  if NetworkIsPublic then
    SuppressibleMsgBox(CustomMessage('PublicNetwork'), mbInformation, MB_OK, IDOK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Data: String;
  Firewall: Cardinal;
begin
  if CurUninstallStep = usUninstall then
  begin
    StopDeck(ExpandConstant('{app}\scripts\windows\stop.ps1'));
    if RegQueryDWordValue(HKCU, 'Software\Vibe Deck', 'Firewall', Firewall) then
    begin
      ChangeFirewall(False);
      RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Vibe Deck');
    end;
  end;
  if CurUninstallStep = usPostUninstall then
  begin
    Data := ExpandConstant('{localappdata}\Vibe Deck');
    if DirExists(Data) and (SuppressibleMsgBox(FmtMessage(CustomMessage('DeleteData'), [Data]), mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES) then
      DelTree(Data, True, True, True);
  end;
end;
