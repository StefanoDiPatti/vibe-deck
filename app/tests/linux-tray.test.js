'use strict';
process.env.DOCK_LANG = 'it';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');

const wire = require('../scripts/linux/tray/wire');
const { Bus } = require('../scripts/linux/tray/bus');
const { Menu } = require('../scripts/linux/tray/menu');
const { TrayApp } = require('../scripts/linux/tray/app');
const { DockController } = require('../scripts/linux/tray/dock');
const icons = require('../scripts/icon-art');

const ROOT = path.join(__dirname, '..');
const HAS_DAEMON = process.platform === 'linux' && spawnSync('dbus-daemon', ['--version']).status === 0;
const WATCHER = 'org.kde.StatusNotifierWatcher';

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function until(fn, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error('Tempo scaduto: ' + what);
    await sleep(20);
  }
}

function startDaemon() {
  return new Promise(function (resolve, reject) {
    const child = spawn('dbus-daemon', ['--session', '--nofork', '--print-address=1'], { stdio: ['ignore', 'pipe', 'ignore'] });
    let text = '';
    child.stdout.on('data', function (d) {
      text += d.toString();
      if (text.indexOf('\n') >= 0) resolve({ address: text.trim(), stop: function () { child.kill(); } });
    });
    child.on('error', reject);
  });
}

async function fakeWatcher(address) {
  const bus = await Bus.connect(address);
  const registered = [];
  bus.export('/StatusNotifierWatcher', {
    name: WATCHER,
    properties: { RegisteredStatusNotifierItems: { sig: 'as', get: function () { return registered; } } },
    methods: { RegisterStatusNotifierItem: { in: 's', out: '', call: function (service) { registered.push(service); return []; } } },
    signals: {}
  });
  assert.strictEqual(await bus.requestName(WATCHER, 0), 1);
  return { bus: bus, registered: registered };
}

function fakeParts() {
  const log = { open: [], notify: [], message: [], run: [] };
  const state = { up: true };
  const runner = {
    run: async function (cmd, args) { log.run.push(args[0]); return 0; },
    detach: function () { return true; },
    exists: function () { return false; }
  };
  const desktop = {
    open: function (t) { log.open.push(t); return true; },
    notify: function (t, x) { log.notify.push([t, x]); return true; },
    copy: function () { return false; },
    message: function (t) { log.message.push(t); return true; }
  };
  const dock = new DockController({ root: ROOT, runner: runner, probe: async function () { return state.up; }, interval: 40, dataDir: path.join(ROOT, 'tests', 'fixtures', 'no-data') });
  return { log: log, state: state, desktop: desktop, dock: dock };
}

test('wire: i tipi D-Bus si codificano e decodificano senza perdere nulla', function () {
  const cases = [
    ['s', ['ciao è']], ['o', ['/a/b']], ['g', ['a{sv}']], ['u', [4000000000]], ['i', [-5]], ['b', [true]], ['y', [200]],
    ['x', [-9007199254740991]], ['d', [1.5]], ['ai', [[1, -2, 3]]], ['as', [['a', 'bc']]], ['ay', [Buffer.from([1, 2, 3])]],
    ['(is)', [[7, 'x']]], ['a(iiay)', [[[22, 22, Buffer.from([255, 0, 1, 2])], [32, 32, Buffer.alloc(0)]]]],
    ['a{sv}', [{ label: new wire.Variant('s', 'Apri'), enabled: new wire.Variant('b', false) }]],
    ['u(ia{sv}av)', [3, [0, { 'children-display': new wire.Variant('s', 'submenu') }, [new wire.Variant('(ia{sv}av)', [1, { type: new wire.Variant('s', 'separator') }, []])]]]]
  ];
  cases.forEach(function (c) {
    const out = wire.decode(c[0], wire.encode(c[0], c[1]), 0);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(out)), JSON.parse(JSON.stringify(c[1])), c[0]);
  });
});

test('wire: allineamento e lunghezze come da specifica', function () {
  assert.deepStrictEqual(Array.from(wire.encode('s', ['hi'])), [2, 0, 0, 0, 104, 105, 0]);
  assert.deepStrictEqual(Array.from(wire.encode('yu', [1, 2])), [1, 0, 0, 0, 2, 0, 0, 0]);
  assert.deepStrictEqual(Array.from(wire.encode('ai', [[]])), [0, 0, 0, 0]);
  assert.deepStrictEqual(Array.from(wire.encode('ax', [[]])), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepStrictEqual(wire.split('a{sv}(ii)ay'), ['a{sv}', '(ii)', 'ay']);
});

test('menu: il layout ha 10 voci con i separatori e un clic arriva alla voce giusta', function () {
  const hits = [];
  const menu = new Menu([{ key: 'a', label: 'A', onClick: function () { hits.push('a'); } }, { separator: true }, { key: 'b', label: 'B', enabled: false, onClick: function () { hits.push('b'); } }]);
  const layout = menu.layout(0, -1, []);
  assert.strictEqual(layout[2].length, 3);
  assert.strictEqual(layout[2][1].value[1].type.value, 'separator');
  menu.click(1); menu.click(3); menu.click(99);
  assert.deepStrictEqual(hits, ['a']);
  let revision = 0;
  menu.on('changed', function (r) { revision = r; });
  menu.update('b', { enabled: true });
  menu.update('b', { enabled: true });
  assert.strictEqual(revision, 2);
});

test('icona: i pixmap sono ARGB e le tessere cambiano colore tra attiva e ferma', function () {
  const on = icons.argb(22, { background: false });
  const off = icons.argb(22, { background: false, colors: [icons.GRAY, icons.GRAY, icons.GRAY, icons.GRAY] });
  assert.strictEqual(on.length, 22 * 22 * 4);
  const mid = (5 * 22 + 5) * 4;
  assert.strictEqual(on[mid], 255);
  assert.deepStrictEqual([on[mid + 1], on[mid + 2], on[mid + 3]], icons.BLUE);
  assert.deepStrictEqual([off[mid + 1], off[mid + 2], off[mid + 3]], icons.GRAY);
  assert.strictEqual(on[0], 0);
});

test('lo script vibe-deck.sh ha il comando tray e rispetta DOCK_NO_TRAY', function () {
  const sh = fs.readFileSync(path.join(ROOT, 'scripts', 'linux', 'vibe-deck.sh'), 'utf8');
  assert.match(sh, /tray\)\s+tray_start/);
  assert.match(sh, /DOCK_NO_TRAY/);
  if (process.platform !== 'win32') assert.strictEqual(spawnSync('bash', ['-n', path.join(ROOT, 'scripts', 'linux', 'vibe-deck.sh')]).status, 0);
});

test('icona nell\'area di notifica: registrazione, menu, clic, stato e chiusura', { skip: !HAS_DAEMON && 'serve dbus-daemon (Linux)' }, async function () {
  const daemon = await startDaemon();
  const buses = [];
  try {
    const watcher = await fakeWatcher(daemon.address);
    buses.push(watcher.bus);
    const parts = fakeParts();
    let exited = null;
    const app = await TrayApp.launch({ root: ROOT, address: daemon.address, dock: parts.dock, desktop: parts.desktop, startDock: false, exit: function (c) { exited = c; } });
    buses.push(app.bus);
    assert.strictEqual(watcher.registered.length, 1);
    assert.match(watcher.registered[0], /^org\.kde\.StatusNotifierItem-\d+-1$/);

    const client = await Bus.connect(daemon.address);
    buses.push(client);
    const service = watcher.registered[0];
    const props = (await client.call({ destination: service, path: '/StatusNotifierItem', iface: 'org.freedesktop.DBus.Properties', member: 'GetAll', sig: 's', values: ['org.kde.StatusNotifierItem'] }))[0];
    assert.strictEqual(props.Id.value, 'vibe-deck');
    assert.strictEqual(props.Menu.value, '/MenuBar');
    assert.deepStrictEqual(props.IconPixmap.value.map(function (p) { return p[0]; }), [22, 32, 48]);
    assert.strictEqual(props.IconPixmap.value[0][2].length, 22 * 22 * 4);
    assert.ok(/^<node>/.test((await client.call({ destination: service, path: '/MenuBar', iface: 'org.freedesktop.DBus.Introspectable', member: 'Introspect' }))[0]));

    const labels = async function () {
      const body = await client.call({ destination: service, path: '/MenuBar', iface: 'com.canonical.dbusmenu', member: 'GetGroupProperties', sig: 'aias', values: [[], ['label']] });
      return body[0].map(function (e) { return e[1].label ? e[1].label.value : '-'; });
    };
    await until(async function () { return (await labels())[0] !== 'Vibe Deck'; }, 3000, 'etichetta di stato');
    const first = await labels();
    assert.deepStrictEqual(first.slice(1), ['-', 'Pannello di controllo', 'Apri la dock su questo PC', 'Indirizzo e codice per il tablet...', 'Apri il log', 'Apri la cartella della dock', '-', 'Riavvia', 'Chiudi Vibe Deck']);
    assert.match(first[0], /^Vibe Deck - attiva/);
    assert.strictEqual(parts.log.notify.length, 1);

    const click = function (id) { return client.call({ destination: service, path: '/MenuBar', iface: 'com.canonical.dbusmenu', member: 'Event', sig: 'isvu', values: [id, 'clicked', new wire.Variant('s', ''), 0] }); };
    await click(3);
    await click(4);
    await click(5);
    await click(6);
    await click(7);
    await click(9);
    assert.deepStrictEqual(parts.log.open, [parts.dock.panelUrl(), parts.dock.dockUrl(), parts.dock.logFile(), ROOT]);
    assert.strictEqual(parts.log.message.length, 1);
    assert.match(parts.log.message[0], /Indirizzo non ancora disponibile/);
    assert.ok(await until(function () { return parts.log.run.indexOf('restart') >= 0; }, 2000, 'riavvio'));
    await client.call({ destination: service, path: '/StatusNotifierItem', iface: 'org.kde.StatusNotifierItem', member: 'Activate', sig: 'ii', values: [0, 0] });
    assert.strictEqual(parts.log.open.length, 5);

    await client.addMatch("type='signal',interface='com.canonical.dbusmenu',member='LayoutUpdated'");
    const updated = new Promise(function (resolve) { client.on('signal', function (m) { if (m.member === 'LayoutUpdated') resolve(m.body); }); });
    parts.state.up = false;
    await until(async function () { return (await labels())[0] === 'Vibe Deck - ferma'; }, 3000, 'stato fermo');
    assert.ok((await updated)[0] > 1);
    const tip = (await client.call({ destination: service, path: '/StatusNotifierItem', iface: 'org.freedesktop.DBus.Properties', member: 'Get', sig: 'ss', values: ['org.kde.StatusNotifierItem', 'ToolTip'] }))[0].value;
    assert.strictEqual(tip[3], 'Vibe Deck - ferma');

    const second = await TrayApp.launch({ root: ROOT, address: daemon.address, dock: fakeParts().dock, desktop: parts.desktop, startDock: false });
    assert.strictEqual(second, null);
    assert.strictEqual(parts.log.open.length, 6);

    await watcher.bus.close();
    const again = await fakeWatcher(daemon.address);
    buses.push(again.bus);
    await until(function () { return again.registered.length === 1; }, 3000, 'nuova registrazione dopo il riavvio dell\'area di notifica');

    await click(10);
    await until(function () { return exited === 0; }, 3000, 'uscita');
    assert.ok(parts.log.run.indexOf('stop') >= 0);
  } finally {
    buses.forEach(function (b) { try { b.close(); } catch (e) { } });
    daemon.stop();
  }
});

test('senza area di notifica l\'icona non parte e lo dice', { skip: !HAS_DAEMON && 'serve dbus-daemon (Linux)' }, async function () {
  const daemon = await startDaemon();
  try {
    await assert.rejects(TrayApp.launch({ root: ROOT, address: daemon.address, dock: fakeParts().dock, desktop: fakeParts().desktop, startDock: false }), function (e) { return e.code === 'NO_WATCHER'; });
  } finally {
    daemon.stop();
  }
});

test('la connessione D-Bus parla con un vero dbus-daemon', { skip: !HAS_DAEMON && 'serve dbus-daemon (Linux)' }, async function () {
  const daemon = await startDaemon();
  try {
    const bus = await Bus.connect(daemon.address);
    assert.match(bus.name, /^:1\./);
    const names = (await bus.call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', iface: 'org.freedesktop.DBus', member: 'ListNames' }))[0];
    assert.ok(names.indexOf('org.freedesktop.DBus') >= 0);
    await assert.rejects(bus.call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', iface: 'org.freedesktop.DBus', member: 'NoSuchMethod' }), function (e) { return /UnknownMethod/.test(e.dbusName); });
    bus.close();
  } finally {
    daemon.stop();
  }
});
