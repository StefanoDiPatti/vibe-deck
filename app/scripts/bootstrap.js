'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const readline = require('readline');
const { spawn, spawnSync } = require('child_process');

const { tr } = require('../server/locale');
const paths = require('../server/paths');

const ROOT = paths.ROOT;
const IS_WIN = process.platform === 'win32';
const ARGS = process.argv.slice(2);
const SETUP_FILE = path.join(paths.HOME_DIR, '.dock-setup.json');
const STAMP = path.join(ROOT, 'node_modules', '.dock-install-stamp');
const SERVICE = ARGS.indexOf('--service') >= 0;
const PREPARE = ARGS.indexOf('--prepare') >= 0 || ARGS.indexOf('--no-server') >= 0;
const HIDDEN_LAUNCHER = path.join(ROOT, 'scripts', 'windows', 'start-hidden.vbs');
const APP_ICON = path.join(ROOT, 'scripts', 'windows', 'vibe-deck.ico');
const EXIT_PORT_IN_USE = 3;
const EXIT_RESTART = 75;

function say(msg) { console.log('  ' + msg); }
function title(msg) { console.log('\n== ' + msg); }

function checkNode() {
  const major = parseInt(process.versions.node.split('.')[0], 10);
  if (major >= 18) return;
  console.error(tr('\nServe Node.js 18 o più recente (trovato ', '\nNode.js 18 or newer is needed (found ') + process.version + ').');
  console.error(IS_WIN
    ? tr('Aggiorna con:  winget install -e --id OpenJS.NodeJS.LTS', 'Update with:  winget install -e --id OpenJS.NodeJS.LTS')
    : tr('Aggiorna con nvm (https://github.com/nvm-sh/nvm) oppure dal sito https://nodejs.org', 'Update with nvm (https://github.com/nvm-sh/nvm) or from https://nodejs.org'));
  process.exit(1);
}

function depsHash() {
  const h = crypto.createHash('sha1');
  ['package.json', 'package-lock.json'].forEach(function (f) {
    const p = path.join(ROOT, f);
    if (fs.existsSync(p)) h.update(fs.readFileSync(p));
  });
  return h.digest('hex');
}

function installArgs(hasLock, devInstalled) {
  return [hasLock ? 'ci' : 'install'].concat(devInstalled ? [] : ['--omit=dev'], ['--no-audit', '--no-fund']);
}

function installDeps() {
  if (paths.INSTALLED) return;
  const want = depsHash();
  const have = fs.existsSync(STAMP) ? fs.readFileSync(STAMP, 'utf8').trim() : '';
  if (have === want && fs.existsSync(path.join(ROOT, 'node_modules', 'express'))) return;
  title(tr('Installo le dipendenze (solo la prima volta o dopo un aggiornamento)', 'Installing the dependencies (only the first time or after an update)'));
  const hasLock = fs.existsSync(path.join(ROOT, 'package-lock.json'));
  const args = installArgs(hasLock, fs.existsSync(path.join(ROOT, 'node_modules', 'acorn')));
  const r = IS_WIN
    ? spawnSync('npm ' + args.join(' '), { cwd: ROOT, stdio: 'inherit', shell: true })
    : spawnSync('npm', args, { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(tr('\nInstallazione delle dipendenze non riuscita. Controlla la connessione e riprova.', '\nCould not install the dependencies. Check your connection and try again.'));
    process.exit(1);
  }
  fs.writeFileSync(STAMP, want);
}

function randomToken() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function ensureEnv() {
  const envFile = paths.ENV_FILE;
  if (fs.existsSync(envFile)) return false;
  fs.mkdirSync(paths.HOME_DIR, { recursive: true });
  const example = paths.ENV_EXAMPLE;
  let text = fs.existsSync(example) ? fs.readFileSync(example, 'utf8') : 'PORT=8787\nDOCK_TOKEN=\n';
  text = text.replace(/^DOCK_TOKEN=.*$/m, 'DOCK_TOKEN=' + randomToken());
  fs.writeFileSync(envFile, text);
  say(tr('Creato .env con un nuovo codice di accesso', 'Created .env with a new access code'));
  return true;
}

function ensureConfig() {
  const config = require(path.join(ROOT, 'server', 'config.js'));
  const copied = config.ensureUserConfig();
  if (copied.length) say(tr('Configurazione creata in config/: ', 'Configuration created in config/: ') + copied.join(', '));
  const updated = config.upgradeUserConfig();
  if (updated.length) say(tr('Configurazione aggiornata alla nuova versione: ', 'Configuration updated to the new version: ') + updated.join(', ') + tr(' (non erano stati modificati)', ' (they had not been changed)'));
  fs.mkdirSync(paths.DATA_DIR, { recursive: true });
}

function readEnvPort() {
  try {
    const m = /^PORT=(\d+)/m.exec(fs.readFileSync(paths.ENV_FILE, 'utf8'));
    if (m) return parseInt(m[1], 10);
  } catch (e) { }
  return 8787;
}

function ask(rl, question, def) {
  return new Promise(function (resolve) {
    rl.question('  ' + question + (def ? tr(' [S/n] ', ' [Y/n] ') : tr(' [s/N] ', ' [y/N] ')), function (a) {
      a = String(a || '').trim().toLowerCase();
      if (!a) return resolve(def);
      resolve(a[0] === 's' || a[0] === 'y');
    });
  });
}

function ps(command) {
  return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command], { encoding: 'utf8', windowsHide: true });
}

function psQuote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

const windowsSetup = {
  networkIsPublic: function () {
    const r = ps('(Get-NetConnectionProfile | Where-Object { $_.IPv4Connectivity -ne "Disconnected" } | Select-Object -ExpandProperty NetworkCategory) -join ","');
    return /Public/.test(r.stdout || '');
  },
  firewallExists: function () {
    return ['Vibe Deck', 'Command Dock'].some(function (name) {
      const r = spawnSync('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=' + name], { encoding: 'utf8', windowsHide: true });
      return r.status === 0;
    });
  },
  addFirewall: function (port) {
    say(tr('Windows chiederà i permessi di amministratore...', 'Windows will ask for administrator permission...'));
    const p = parseInt(port, 10);
    const inner = 'New-NetFirewallRule -DisplayName "Vibe Deck" -Direction Inbound -Protocol TCP -LocalPort ' + p + ' -Action Allow -Profile Private; ' +
      'New-NetFirewallRule -DisplayName "Vibe Deck Bluetooth" -Direction Inbound -Protocol TCP -LocalPort ' + p + ' -Action Allow -Profile Any -RemoteAddress 192.168.137.0/24';
    const encoded = Buffer.from(inner, 'utf16le').toString('base64');
    const r = ps('Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList "-NoProfile","-EncodedCommand","' + encoded + '"');
    return r.status === 0 && windowsSetup.firewallExists();
  },
  shortcut: function (dir, name, minimized, panel) {
    const lnk = path.join(dir, name + '.lnk');
    const cmd = [
      '$s = (New-Object -ComObject WScript.Shell).CreateShortcut(' + psQuote(lnk) + ')',
      '$s.TargetPath = ' + psQuote(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe')),
      '$s.Arguments = ' + psQuote('"' + HIDDEN_LAUNCHER + '"' + (panel ? ' /panel' : '')),
      '$s.WorkingDirectory = ' + psQuote(ROOT),
      '$s.IconLocation = ' + psQuote(APP_ICON + ',0'),
      '$s.Description = "Vibe Deck"',
      '$s.WindowStyle = ' + (minimized ? 7 : 1),
      '$s.Save()'
    ].join('; ');
    return ps(cmd).status === 0 ? lnk : null;
  },
  desktopDir: function () {
    const r = ps('[Environment]::GetFolderPath("Desktop")');
    return (r.stdout || '').trim() || path.join(os.homedir(), 'Desktop');
  },
  startupDir: function () {
    return path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  },
  refreshIcons: function () {
    const done = require('./windows/shortcut-icon').refresh([windowsSetup.desktopDir(), windowsSetup.startupDir()], APP_ICON);
    if (done.length) say(tr('Icona del collegamento "Vibe Deck" aggiornata.', 'Icon of the "Vibe Deck" shortcut updated.'));
  }
};

const linuxSetup = {
  install: function (what) {
    const r = spawnSync('bash', [path.join(ROOT, 'scripts', 'linux', 'vibe-deck.sh'), 'install'].concat(what), { stdio: 'inherit' });
    return r.status === 0;
  },
  missingTools: function () {
    const tools = ['playerctl', 'xdotool', 'wtype', 'wpctl', 'pactl'];
    return tools.filter(function (t) { return spawnSync('sh', ['-c', 'command -v ' + t], { stdio: 'ignore' }).status !== 0; });
  }
};

async function firstRunSetup(force) {
  const done = fs.existsSync(SETUP_FILE);
  if (done && !force) return;
  if (SERVICE || paths.INSTALLED) return;
  if (!process.stdin.isTTY) {
    say(tr('Avvio non interattivo: salto le domande del primo avvio (rilancia con --setup).', 'Non-interactive start: skipping the first-run questions (run again with --setup).'));
    return;
  }
  const port = readEnvPort();
  const answers = {};
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  title(tr('Configurazione del primo avvio', 'First-run setup'));
  try {
    if (IS_WIN) {
      if (windowsSetup.networkIsPublic()) {
        say(tr('ATTENZIONE: la tua rete Wi-Fi/Ethernet è impostata come "Pubblica".', 'WARNING: your Wi-Fi/Ethernet network is set to "Public".'));
        say(tr('Il tablet non potrà collegarsi finché non la imposti come "Privata"', 'The tablet cannot connect until you set it to "Private"'));
        say(tr('(Impostazioni > Rete e Internet > proprietà della rete > Rete privata).', '(Settings > Network & internet > network properties > Private network).'));
      }
      if (windowsSetup.firewallExists()) say(tr('Regola firewall già presente.', 'Firewall rule already there.'));
      else if (await ask(rl, tr('Apro la porta ', 'Open port ') + port + tr(' nel firewall di Windows (solo reti private)?', ' in the Windows firewall (private networks only)?'), true)) {
        answers.firewall = windowsSetup.addFirewall(port);
        say(answers.firewall ? tr('Regola firewall creata.', 'Firewall rule created.') : tr('Regola non creata: potrai consentire l\'accesso quando Windows lo chiede.', 'Rule not created: you can allow access when Windows asks.'));
      }
      if (await ask(rl, tr('Creo il collegamento "Vibe Deck" sul desktop?', 'Create the "Vibe Deck" shortcut on the desktop?'), true)) {
        answers.desktop = windowsSetup.shortcut(windowsSetup.desktopDir(), 'Vibe Deck', false, true);
        say(answers.desktop ? tr('Collegamento creato.', 'Shortcut created.') : tr('Collegamento non creato.', 'Shortcut not created.'));
      }
      if (await ask(rl, tr('Avvio la dock in automatico quando accedi a Windows?', 'Start Vibe Deck automatically when you sign in to Windows?'), false)) {
        answers.autostart = windowsSetup.shortcut(windowsSetup.startupDir(), 'Vibe Deck', true);
        say(answers.autostart ? tr('Avvio automatico attivo (in background, icona vicino all\'orologio).', 'Automatic start is on (in the background, icon next to the clock).') : tr('Avvio automatico non configurato.', 'Automatic start not set up.'));
      }
    } else {
      const missing = linuxSetup.missingTools();
      if (missing.length) {
        say(tr('Strumenti opzionali mancanti: ', 'Missing optional tools: ') + missing.join(', '));
        say(tr('Su Debian/Ubuntu:  sudo apt install playerctl xdotool wtype pulseaudio-utils', 'On Debian/Ubuntu:  sudo apt install playerctl xdotool wtype pulseaudio-utils'));
        say(tr('(playerctl = musica/now playing, xdotool/wtype = scorciatoie da tastiera)', '(playerctl = music/now playing, xdotool/wtype = keyboard shortcuts)'));
      }
      say(tr('Se usi un firewall:  sudo ufw allow ', 'If you use a firewall:  sudo ufw allow ') + port + '/tcp');
      if (await ask(rl, tr('Creo l\'icona "Vibe Deck" sul desktop e nel menu delle app? (avvia la dock in background e apre il pannello)', 'Create the "Vibe Deck" icon on the desktop and in the app menu? (it starts the deck in the background and opens the panel)'), true)) {
        answers.desktop = linuxSetup.install(['desktop', 'menu']);
        say(answers.desktop ? tr('Icona creata: doppio clic per avviare, tasto destro per fermare o aprire il log.', 'Icon created: double click to start, right click to stop or open the log.') : tr('Icona non creata.', 'Icon not created.'));
      }
      if (await ask(rl, tr('Avvio la dock in automatico (in background) quando accedi?', 'Start Vibe Deck automatically (in the background) when you sign in?'), false)) {
        answers.autostart = linuxSetup.install(['autostart']);
        say(answers.autostart ? tr('Avvio automatico attivo.', 'Automatic start is on.') : tr('Avvio automatico non configurato.', 'Automatic start not set up.'));
      }
      try { fs.chmodSync(path.join(ROOT, 'start.sh'), 0o755); } catch (e) { }
    }
  } finally {
    rl.close();
  }
  fs.writeFileSync(SETUP_FILE, JSON.stringify(Object.assign({ at: new Date().toISOString(), platform: process.platform }, answers), null, 2));
}

function runServer() {
  let restarts = [];
  let stopping = false;
  let child = null;

  function start() {
    const env = Object.assign({}, process.env, { DOCK_SUPERVISED: '1' }, SERVICE ? { DOCK_SERVICE: '1' } : {});
    child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: ROOT, stdio: 'inherit', env: env });
    child.on('exit', function (code, signal) {
      if (stopping || signal === 'SIGINT' || code === 0 || code === 130) process.exit(code || 0);
      if (code === EXIT_PORT_IN_USE) process.exit(EXIT_PORT_IN_USE);
      if (code === EXIT_RESTART) { console.log(tr('\nRiavvio chiesto dal pannello...', '\nRestart asked by the panel...')); setTimeout(start, 300); return; }
      const now = Date.now();
      restarts = restarts.filter(function (t) { return now - t < 60000; });
      restarts.push(now);
      if (restarts.length > 4) {
        console.error(tr('\nIl server si è fermato troppe volte in un minuto. Controlla gli errori qui sopra.', '\nThe server stopped too many times in a minute. Check the errors above.'));
        process.exit(1);
      }
      console.error(tr('\nIl server si è fermato (codice ', '\nThe server stopped (code ') + code + tr('). Riavvio tra 2 secondi...', '). Restarting in 2 seconds...'));
      setTimeout(start, 2000);
    });
  }
  function stop() {
    stopping = true;
    if (child) { try { child.kill('SIGINT'); } catch (e) { } }
    setTimeout(function () { process.exit(0); }, 1500);
  }
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  start();
}

async function main() {
  process.chdir(ROOT);
  checkNode();
  installDeps();
  const fresh = ensureEnv();
  ensureConfig();
  await firstRunSetup(ARGS.indexOf('--setup') >= 0 || (fresh && !fs.existsSync(SETUP_FILE)));
  if (process.platform === 'win32' && fs.existsSync(APP_ICON)) {
    try { windowsSetup.refreshIcons(); } catch (e) { }
  }
  if (PREPARE) { say(tr('Pronto.', 'Ready.')); return; }
  runServer();
}

if (require.main === module) {
  main().catch(function (e) {
    console.error(e && e.stack ? e.stack : e);
    process.exit(1);
  });
}

module.exports = { installArgs: installArgs };
