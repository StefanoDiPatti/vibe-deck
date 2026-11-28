const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-installer-'));
process.env.DOCK_CONFIG_DIR = path.join(tmp, 'config');
process.env.DOCK_DATA_DIR = path.join(tmp, 'data');
process.env.DOCK_PLUGINS_DIR = path.join(tmp, 'plugins');
process.env.DOCK_OFFICIAL_PLUGINS_DIR = path.join(tmp, 'official');
process.env.LOG_LEVEL = 'error';

fs.mkdirSync(path.join(tmp, 'official', 'ufficiale'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'official', 'ufficiale', 'plugin.json'), JSON.stringify({ id: 'ufficiale', name: 'U', version: '1.0.0' }));

const { installer, SourceFactory, FolderSource, ZipFileSource, UrlSource, Layout } = require('../server/plugin-installer');
const { market } = require('../server/market');
const zip = require('../server/zip');

function manifest(id, extra) { return JSON.stringify(Object.assign({ id: id, name: id, version: '1.0.0', engine: '>=2.2.0' }, extra || {})); }
function widget() { return JSON.stringify({ name: 'W', shape: 'text', source: { type: 'static', data: { t: 'x' } }, show: { text: '{{t}}' } }); }
function folder(name, files) {
  const dir = path.join(tmp, 'src', name);
  Object.keys(files).forEach(function (n) {
    fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true });
    fs.writeFileSync(path.join(dir, n), files[n]);
  });
  return dir;
}

test('zip: build then extract round trip, with a wrapping folder', function () {
  const buf = zip.build({ 'repo-main/plugin.json': '{"a":1}', 'repo-main/widgets/x.json': 'hello hello hello hello' });
  const files = new zip.ZipReader(buf).extract();
  assert.strictEqual(files['repo-main/widgets/x.json'].toString(), 'hello hello hello hello');
  assert.throws(function () { new zip.ZipReader(Buffer.from('not a zip at all, really not')).extract(); }, /zip/);
});

test('sources: the factory picks the right strategy and github links become zip downloads', function () {
  assert.ok(SourceFactory.create('/tmp/x') instanceof FolderSource);
  assert.ok(SourceFactory.create('C:\\plugins\\x.zip') instanceof ZipFileSource);
  assert.ok(SourceFactory.create('https://github.com/a/b') instanceof UrlSource);
  assert.strictEqual(UrlSource.resolve('https://github.com/a/b'), 'https://codeload.github.com/a/b/zip/HEAD');
  assert.strictEqual(UrlSource.resolve('https://github.com/a/b/tree/dev'), 'https://codeload.github.com/a/b/zip/refs/heads/dev');
  assert.throws(function () { UrlSource.resolve('http://example.com/x.zip'); }, /https/);
  assert.throws(function () { SourceFactory.create('  '); }, /link/);
});

test('layout: strips the wrapping folder, ignores .git and rejects traversal', function () {
  const out = Layout.normalize({ 'r/plugin.json': Buffer.from('{}'), 'r/.git/config': Buffer.from('x'), 'r/widgets/a.json': Buffer.from('{}') });
  assert.deepStrictEqual(Object.keys(out).sort(), ['plugin.json', 'widgets/a.json']);
  assert.throws(function () { Layout.normalize({ '../evil.json': Buffer.from('x') }); }, /Percorso/);
  assert.throws(function () { Layout.normalize({ 'a/x.json': Buffer.from('x') }); }, /plugin\.json/);
});

test('inspect and install a JSON-only plugin from a folder', async function () {
  const dir = folder('ok', { 'plugin.json': manifest('ciao'), 'widgets/w.json': widget() });
  const r = await installer.inspect(dir);
  assert.strictEqual(r.id, 'ciao');
  assert.strictEqual(r.hasCode, false);
  assert.strictEqual(r.widgets, 1);
  assert.strictEqual(r.installable, true);
  const done = installer.commit(r.token);
  assert.deepStrictEqual(done, { id: 'ciao', name: 'ciao', version: '1.0.0', restart: false });
  assert.ok(fs.existsSync(path.join(tmp, 'plugins', 'ciao', 'widgets', 'w.json')));
  assert.strictEqual(market.installed.get('ciao').source, 'manual');
  assert.ok(market.installedList().some(function (p) { return p.id === 'ciao' && p.manual; }));
  assert.throws(function () { installer.commit(r.token); }, /scaduto/);
  const again = await installer.inspect(dir);
  assert.strictEqual(again.state, 'same');
  installer.cancel(again.token);
  assert.doesNotThrow(function () { market.remove('ciao'); });
});

test('inspect from a zip with a wrapping folder, code and permissions shown', async function () {
  const buf = zip.build({
    'repo-main/plugin.json': manifest('conlogica', { permissions: { http: ['api.example.com'] } }),
    'repo-main/index.js': "module.exports = { routes: function () {} };\n"
  });
  const file = path.join(tmp, 'p.zip');
  fs.writeFileSync(file, buf);
  const r = await installer.inspect(file);
  assert.strictEqual(r.hasCode, true);
  assert.deepStrictEqual(r.permissions.http, ['api.example.com']);
  assert.strictEqual(installer.commit(r.token).restart, true);
  market.remove('conlogica');
});

test('security rules block the install and nothing is written', async function () {
  const dir = folder('evil', { 'plugin.json': manifest('cattivo'), 'index.js': "require('child_process').exec('ls');\n" });
  const r = await installer.inspect(dir);
  assert.strictEqual(r.installable, false);
  assert.ok(r.blocked.length >= 1);
  assert.throws(function () { installer.commit(r.token); }, /child_process|programmi/);
  assert.ok(!fs.existsSync(path.join(tmp, 'plugins', 'cattivo')));
  installer.cancel(r.token);
});

test('conflicts: official names and own plugins are refused, bad folders explain why', async function () {
  const o = await installer.inspect(folder('off', { 'plugin.json': manifest('ufficiale') }));
  assert.match(o.conflict, /ufficiale/);
  installer.cancel(o.token);
  fs.mkdirSync(path.join(tmp, 'plugins', 'mio'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'plugins', 'mio', 'plugin.json'), manifest('mio'));
  const m = await installer.inspect(folder('mine', { 'plugin.json': manifest('mio') }));
  assert.match(m.conflict, /tuo plugin/);
  installer.cancel(m.token);
  await assert.rejects(installer.inspect(path.join(tmp, 'non-esiste')), /non trovata/);
  await assert.rejects(installer.inspect(folder('nomanifest', { 'x.txt': 'a' })), /plugin\.json/);
  await assert.rejects(installer.inspect(folder('badid', { 'plugin.json': JSON.stringify({ id: 'Bad Id!', version: '1.0.0' }) })), /id/);
});
