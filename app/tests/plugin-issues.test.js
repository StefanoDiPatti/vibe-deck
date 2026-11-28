const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

process.env.LOG_LEVEL = 'error';

const { PluginIssue, IssueFactory, IssueList } = require('../server/plugin-issues');
const { ModuleShape, PluginDescriptor } = require('../server/plugin-descriptor');
const { PluginInspector } = require('../server/plugin-inspector');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-issues-'));
const APP = path.join(__dirname, '..');
const CLI = path.join(APP, 'scripts', 'plugin-check.js');

function plugin(name, files) {
  const dir = path.join(tmp, name);
  Object.keys(files).forEach(function (n) {
    fs.mkdirSync(path.dirname(path.join(dir, n)), { recursive: true });
    fs.writeFileSync(path.join(dir, n), files[n]);
  });
  return dir;
}
function manifest(id, extra) { return JSON.stringify(Object.assign({ id: id, name: id, version: '1.0.0' }, extra || {})); }

test('issues: one model for every source of problems', function () {
  const m = IssueFactory.fromManifest('p', '"version" deve essere nel formato 1.0.0');
  const sec = IssueFactory.fromPolicy('p', { rule: 'no-eval', level: 'security', file: 'index.js', message: 'uses eval' });
  const compat = IssueFactory.fromPolicy('p', { rule: 'tablet-es5', level: 'compat', file: 'public/a.js', message: 'not ES5' });
  const load = IssueFactory.fromError('p', 'load', new Error('boom'));
  assert.deepStrictEqual([m.stage, sec.stage, compat.stage, load.stage], ['manifest', 'policy', 'policy', 'load']);
  assert.deepStrictEqual([m.level, sec.level, compat.level, load.level], ['error', 'error', 'warning', 'error']);
  assert.deepStrictEqual([sec.blocking, compat.blocking, m.blocking], [true, false, false]);
  assert.strictEqual(sec.plain(), 'index.js: uses eval [no-eval]');
  assert.strictEqual(m.plain(), '"version" deve essere nel formato 1.0.0');
  assert.match(sec.toString(), /^\[policy\/no-eval\] index\.js: uses eval$/);
  const list = new IssueList([m, sec, compat, load]);
  assert.strictEqual(list.errors().length, 3);
  assert.strictEqual(list.warnings().length, 1);
  assert.strictEqual(list.blocking().length, 1);
  assert.strictEqual(list.ok, false);
  assert.strictEqual(new IssueList().ok, true);
  assert.strictEqual(JSON.parse(JSON.stringify(list)).length, 4);
  assert.strictEqual(new PluginIssue({ stage: 'nonsense', message: 'x' }).stage, 'load');
});

test('shape: checks what index.js exports', function () {
  const ok = new ModuleShape('p', { description: 'x', actions: { saluta: function () {} }, routes: function () {}, sources: { s: { read: function () {} } }, hooks: { start: function () {} }, control: { info: function () {} } }).check();
  assert.deepStrictEqual(ok, []);
  const bad = new ModuleShape('p', { actions: { Bad: function () {}, ok: 5 }, mystery: 1, routes: 'no', sources: { s: 3 }, hooks: { nope: function () {}, start: 1 }, control: { x: 1 } }).check();
  const text = bad.map(String).join('\n');
  assert.match(text, /unknown export "mystery"/);
  assert.match(text, /"routes" must be a function/);
  assert.match(text, /action "Bad" has an invalid name/);
  assert.match(text, /action "ok" must be a function/);
  assert.match(text, /source "s" must be a function or/);
  assert.match(text, /unknown hook "nope"/);
  assert.match(text, /hook "start" must be a function/);
  assert.match(text, /unknown control export "x"/);
  assert.strictEqual(new ModuleShape('p', []).check()[0].level, 'error');
});

test('every official plugin passes the shape check', function () {
  const plugins = require('../server/plugins');
  plugins.reset();
  const loaded = plugins.load();
  Object.keys(loaded).forEach(function (n) {
    assert.deepStrictEqual(loaded[n].issues.map(String), [], n);
  });
});

test('descriptor: says what a plugin provides', function () {
  const dir = plugin('desc', {
    'plugin.json': manifest('desc', { permissions: { http: ['api.example.com'] } }),
    'widgets/a.json': '{}', 'widgets/b.json': '{}', 'pages/p.json': '{}',
    'public/x.js': 'var a = 1;\n', 'public/x.css': 'a { color: red; }\n', 'control/c.js': 'var c = 1;\n',
    'index.js': 'module.exports = { actions: { saluta: function () {} }, routes: function () {} };\n'
  });
  const r = new PluginInspector(dir, { load: true }).run();
  const d = r.descriptor;
  assert.strictEqual(d.kind, 'code');
  assert.strictEqual(d.hasCode, true);
  assert.deepStrictEqual(d.provides.actions, ['saluta']);
  assert.strictEqual(d.provides.routes, true);
  assert.strictEqual(d.provides.widgets, 2);
  assert.strictEqual(d.provides.pages, 1);
  assert.deepStrictEqual(d.provides.tabletScripts, ['x.js']);
  assert.deepStrictEqual(d.provides.panelScripts, ['c.js']);
  assert.deepStrictEqual(d.permissions.http, ['api.example.com']);
  assert.strictEqual(r.issues.ok, true);
  const json = new PluginInspector(plugin('plain', { 'plugin.json': manifest('plain'), 'widgets/a.json': '{}' })).run().descriptor;
  assert.strictEqual(json.kind, 'json');
  assert.ok(json instanceof PluginDescriptor);
});

test('inspector: unreadable manifests become issues, code is only run on request', function () {
  const none = new PluginInspector(plugin('empty', { 'x.txt': 'a' })).run();
  assert.strictEqual(none.id, '');
  assert.match(none.issues.items[0].message, /not a Vibe Deck plugin/);
  const bad = new PluginInspector(plugin('badid', { 'plugin.json': JSON.stringify({ id: 'Bad Id', version: '1.0.0' }) })).run();
  assert.match(bad.issues.items[0].message, /"id"/);
  const dir = plugin('boom', { 'plugin.json': manifest('boom'), 'index.js': "throw new Error('kaboom');\n" });
  assert.strictEqual(new PluginInspector(dir).run().issues.ok, true);
  const loaded = new PluginInspector(dir, { load: true }).run();
  assert.match(loaded.issues.errors()[0].message, /kaboom/);
  assert.strictEqual(loaded.issues.errors()[0].stage, 'load');
});

test('cli: exit code 0 when ready, 1 on errors, 2 without a folder, json for AIs', function () {
  const good = plugin('cli-good', { 'plugin.json': manifest('cli-good'), 'widgets/a.json': '{}' });
  const out = execFileSync(process.execPath, [CLI, good], { encoding: 'utf8' });
  assert.match(out, /cli-good 1\.0\.0 \(cli-good, json\)/);
  assert.match(out, /OK/);
  const evil = plugin('cli-evil', { 'plugin.json': manifest('cli-evil'), 'index.js': "eval('1');\n" });
  const r = spawnSync(process.execPath, [CLI, evil], { encoding: 'utf8' });
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /ERROR\s+\[policy\/no-eval\]/);
  const j = spawnSync(process.execPath, [CLI, evil, '--json'], { encoding: 'utf8' });
  const parsed = JSON.parse(j.stdout);
  assert.strictEqual(parsed.ok, false);
  assert.strictEqual(parsed.issues[0].rule, 'no-eval');
  assert.strictEqual(spawnSync(process.execPath, [CLI], { encoding: 'utf8' }).status, 2);
  assert.strictEqual(spawnSync(process.execPath, [CLI, path.join(APP, 'official-plugins', 'discord'), '--official', '--load'], { encoding: 'utf8' }).status, 0);
});
