'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const REPO = path.join(__dirname, '..');
const APP = path.join(REPO, 'app');
const IS_WIN = process.platform === 'win32';
const NODE = require('./node.json');
const SKIP = [
  /^tests\//, /^o$/, /^start\.(bat|sh)$/, /^\.git/,
  /^scripts\/(e2e-|demo|build-demo|build-site|build-icons|icon-art|screenshots|new-page|new-widget|plugin-check)/
];

function say(text) { process.stdout.write(text + '\n'); }
function run(cmd, args, options) { return execFileSync(cmd, args, Object.assign({ stdio: 'inherit' }, options)); }

async function fetchNode(target, work) {
  const name = 'node-v' + NODE.version + '-' + target.dist;
  const url = 'https://nodejs.org/dist/v' + NODE.version + '/' + name + target.archive;
  say('Downloading ' + url);
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
  const data = Buffer.from(await res.arrayBuffer());
  const sum = crypto.createHash('sha256').update(data).digest('hex');
  if (sum !== NODE.sha256[target.dist]) throw new Error('Wrong checksum for ' + name + ': ' + sum);
  const file = path.join(work, name + target.archive);
  fs.writeFileSync(file, data);
  run(IS_WIN ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-xf', file, '-C', work]);
  return path.join(work, name);
}

function trackedFiles() {
  return execFileSync('git', ['ls-files', '-z'], { cwd: APP, encoding: 'utf8' }).split('\0')
    .filter(function (f) { return f && !SKIP.some(function (re) { return re.test(f); }); });
}

class Target {
  constructor(version) { this.version = version; }

  async stage(work) {
    const dir = path.join(work, 'vibe-deck');
    const self = this;
    trackedFiles().filter(function (f) { return !self.foreign.test(f); }).forEach(function (f) {
      const to = path.join(dir, f);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(APP, f), to);
    });
    fs.copyFileSync(path.join(REPO, 'LICENSE'), path.join(dir, 'LICENSE.txt'));
    say('Installing the dependencies');
    run('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dir, shell: IS_WIN });
    const node = await fetchNode(this, work);
    const runtime = path.join(dir, 'runtime');
    fs.mkdirSync(runtime);
    fs.copyFileSync(path.join(node, this.binary), path.join(runtime, path.basename(this.binary)));
    fs.copyFileSync(path.join(node, 'LICENSE'), path.join(runtime, 'LICENSE.txt'));
    fs.writeFileSync(path.join(dir, 'install.json'), JSON.stringify({ app: 'vibe-deck', version: this.version, platform: this.dist }) + '\n');
    this.finish(dir);
    return dir;
  }

  finish() { }
}

class LinuxTarget extends Target {
  get dist() { return 'linux-x64'; }
  get archive() { return '.tar.gz'; }
  get binary() { return 'bin/node'; }
  get foreign() { return /^scripts\/windows\/.*\.(ps1|vbs)$/; }

  finish(dir) {
    const script = path.join(dir, 'uninstall.sh');
    fs.copyFileSync(path.join(__dirname, 'linux', 'uninstall.sh'), script);
    [script, path.join(dir, 'runtime', 'node'), path.join(dir, 'scripts', 'linux', 'vibe-deck.sh'), path.join(dir, 'scripts', 'linux', 'bluetooth.sh')]
      .forEach(function (f) { fs.chmodSync(f, 0o755); });
  }

  pack(dir, out) {
    const file = path.join(out, 'VibeDeck-' + this.version + '-linux-x64.run');
    const payload = path.join(path.dirname(dir), 'payload.tar.gz');
    run('tar', ['--owner=0', '--group=0', '-czf', payload, '-C', path.dirname(dir), 'vibe-deck']);
    const head = fs.readFileSync(path.join(__dirname, 'linux', 'install.sh'), 'utf8').replace('@VERSION@', this.version);
    fs.writeFileSync(file, head);
    fs.appendFileSync(file, fs.readFileSync(payload));
    fs.chmodSync(file, 0o755);
    return file;
  }
}

class WindowsTarget extends Target {
  get dist() { return 'win-x64'; }
  get archive() { return '.zip'; }
  get binary() { return 'node.exe'; }
  get foreign() { return /^scripts\/linux\//; }

  compiler() {
    const found = [process.env.ISCC, path.join(process.env['ProgramFiles(x86)'] || '', 'Inno Setup 6', 'ISCC.exe'), path.join(process.env.ProgramFiles || '', 'Inno Setup 6', 'ISCC.exe')]
      .filter(function (p) { return p && fs.existsSync(p); })[0];
    if (!found) throw new Error('Inno Setup 6 not found: install it or set ISCC');
    return found;
  }

  pack(dir, out) {
    run(this.compiler(), ['/Q', '/DAppVersion=' + this.version, '/DStage=' + dir, '/DOut=' + out, path.join(__dirname, 'windows', 'vibe-deck.iss')]);
    return path.join(out, 'VibeDeck-' + this.version + '-windows-x64.exe');
  }
}

const TARGETS = { linux: LinuxTarget, windows: WindowsTarget };

async function main() {
  const name = process.argv[2] || (IS_WIN ? 'windows' : 'linux');
  if (!TARGETS[name]) throw new Error('Use: node packaging/build.js linux|windows');
  const version = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).version;
  const target = new TARGETS[name](version);
  const out = path.resolve(process.argv[3] || path.join(REPO, 'dist'));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-deck-build-'));
  fs.mkdirSync(out, { recursive: true });
  try {
    const file = target.pack(await target.stage(work), out);
    const sum = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    fs.writeFileSync(file + '.sha256', sum + '  ' + path.basename(file) + '\n');
    say(file + ' (' + Math.round(fs.statSync(file).size / 1048576) + ' MB)');
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().catch(function (e) { console.error(e.message); process.exit(1); });
