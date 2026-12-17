const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const paths = require('../server/paths');

const PACKAGING = path.join(__dirname, '..', '..', 'packaging');
const WIN = process.platform === 'win32';

test('a source copy keeps everything in its own folder', function () {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-root-'));
  assert.strictEqual(paths.homeFor(root, {}, 'linux', '/home/me'), root);
  assert.strictEqual(paths.homeFor(root, {}, 'win32', 'C:\\Users\\me'), root);
  assert.strictEqual(paths.homeFor(root, { DOCK_HOME: '/elsewhere' }, 'linux', '/home/me'), '/elsewhere');
});

test('an installed copy keeps the user files outside the program', function () {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-root-'));
  fs.writeFileSync(path.join(root, 'install.json'), '{"app":"vibe-deck"}');
  assert.strictEqual(paths.homeFor(root, {}, 'linux', '/home/me'), path.join('/home/me', '.local', 'share', 'vibe-deck'));
  assert.strictEqual(paths.homeFor(root, { XDG_DATA_HOME: '/data' }, 'linux', '/home/me'), path.join('/data', 'vibe-deck'));
  assert.strictEqual(paths.homeFor(root, { LOCALAPPDATA: 'L' }, 'win32', 'H'), path.join('L', 'Vibe Deck'));
});

test('the Claude Code hook uses the Node.js of the installed copy', function () {
  const hooks = require('../server/claude-hooks');
  assert.match(hooks.commandFor('done'), /^node "/);
  paths.INSTALLED = true;
  try { assert.ok(hooks.commandFor('done').startsWith('"' + process.execPath.replace(/\\/g, '/') + '" "')); } finally { paths.INSTALLED = false; }
});

test('the installer scripts are valid and the bundled Node.js is pinned', { skip: WIN }, function () {
  ['linux/install.sh', 'linux/uninstall.sh', 'linux/smoke.sh'].forEach(function (f) {
    const r = cp.spawnSync('bash', ['-n', path.join(PACKAGING, f)], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, f + ': ' + r.stderr);
  });
  const node = JSON.parse(fs.readFileSync(path.join(PACKAGING, 'node.json'), 'utf8'));
  assert.ok(Number(node.version.split('.')[0]) >= 18);
  ['linux-x64', 'win-x64'].forEach(function (t) { assert.match(node.sha256[t], /^[0-9a-f]{64}$/); });
});
