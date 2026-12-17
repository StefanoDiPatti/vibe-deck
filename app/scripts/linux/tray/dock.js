'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const { tr } = require('../../../server/locale');
const { homeFor } = require('../../../server/paths');

function readEnvValue(root, name) {
  try {
    const lines = fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const m = new RegExp('^\\s*' + name + '\\s*=\\s*(.*)$').exec(lines[i]);
      if (m) return m[1].trim().replace(/^["']|["']$/g, '');
    }
  } catch (e) { }
  return '';
}

function readRuntime(dataDir) {
  try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'runtime.json'), 'utf8')); } catch (e) { return null; }
}

class ShellRunner {
  run(command, args) {
    return new Promise(function (resolve) {
      const child = spawn(command, args, { stdio: 'ignore', detached: false, env: Object.assign({}, process.env, { DOCK_NO_TRAY: '1' }) });
      child.on('error', function () { resolve(1); });
      child.on('exit', function (code) { resolve(code); });
    });
  }
  detach(command, args) {
    try {
      const child = spawn(command, args, { stdio: 'ignore', detached: true });
      child.on('error', function () { });
      child.unref();
      return true;
    } catch (e) {
      return false;
    }
  }
  exists(command) {
    const dirs = String(process.env.PATH || '').split(path.delimiter);
    return dirs.some(function (d) { return d && fs.existsSync(path.join(d, command)); });
  }
}

class DockController extends EventEmitter {
  constructor(options) {
    super();
    this.root = options.root;
    this.home = options.home || homeFor(options.root, process.env, process.platform, os.homedir());
    this.dataDir = options.dataDir || process.env.DOCK_DATA_DIR || path.join(this.home, 'data');
    this.script = options.script || path.join(options.root, 'scripts', 'linux', 'vibe-deck.sh');
    this.runner = options.runner || new ShellRunner();
    this.probeFn = options.probe || this.healthProbe.bind(this);
    this.interval = options.interval || 2000;
    this.timer = null;
    this.state = { running: false, url: '' };
    this.busy = false;
  }

  port() {
    if (process.env.DOCK_PORT) return process.env.DOCK_PORT;
    const p = readEnvValue(this.home, 'PORT');
    return /^\d+$/.test(p) ? p : '8787';
  }

  panelUrl() {
    return 'http://127.0.0.1:' + this.port() + '/control';
  }

  dockUrl() {
    const token = readEnvValue(this.home, 'DOCK_TOKEN');
    return 'http://127.0.0.1:' + this.port() + '/' + (token ? '?t=' + token : '');
  }

  logFile() {
    return path.join(this.dataDir, 'dock.log');
  }

  tabletInfo() {
    const rt = readRuntime(this.dataDir);
    const token = readEnvValue(this.home, 'DOCK_TOKEN');
    const lines = [];
    if (rt && rt.urls && rt.urls.length) {
      lines.push(tr('Apri sul tablet:', 'Open on the tablet:'));
      rt.urls.forEach(function (u) { lines.push('   ' + u); });
      if (token) {
        lines.push('', tr('Codice di accesso: ', 'Access code: ') + token, '', tr('Link diretto: ', 'Direct link: ') + rt.urls[0] + '/?t=' + token);
      }
    } else {
      lines.push(tr('Indirizzo non ancora disponibile (la dock sta partendo o si è fermata).', 'Address not available yet (the deck is starting or has stopped).'), tr('Controlla il log dal menu.', 'Check the log from the menu.'));
    }
    return lines.join('\n');
  }

  healthProbe() {
    const port = this.port();
    return new Promise(function (resolve) {
      const req = http.get({ host: '127.0.0.1', port: port, path: '/api/health', timeout: 1500 }, function (res) {
        res.resume();
        resolve(res.statusCode === 200);
      });
      req.on('timeout', function () { req.destroy(); resolve(false); });
      req.on('error', function () { resolve(false); });
    });
  }

  async refresh() {
    const running = await this.probeFn();
    const rt = running ? readRuntime(this.dataDir) : null;
    const url = rt && rt.urls && rt.urls[0] ? rt.urls[0] : '';
    const next = { running: running, url: url };
    const changed = next.running !== this.state.running || next.url !== this.state.url;
    this.state = next;
    if (changed) this.emit('state', next);
    return next;
  }

  watch() {
    const self = this;
    this.refresh();
    this.timer = setInterval(function () { self.refresh(); }, this.interval);
    this.timer.unref();
  }

  unwatch() {
    clearInterval(this.timer);
  }

  async command(name) {
    this.busy = true;
    this.emit('busy', name);
    try {
      await this.runner.run(this.script, [name]);
    } finally {
      this.busy = false;
    }
    return this.refresh();
  }

  start() { return this.command('start'); }
  stop() { return this.command('stop'); }
  restart() { return this.command('restart'); }
}

module.exports = { DockController, ShellRunner, readEnvValue, readRuntime };
