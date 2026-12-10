'use strict';
const test = require('node:test');
const assert = require('node:assert');
const btnet = require('../server/services/btnet');

function fakeNm(opts) {
  const s = Object.assign({ mac: 'B0:60:88:11:15:83', powered: true, exists: true, active: false, bdaddr: 'B0:60:88:11:15:83', upOk: true }, opts);
  const calls = [];
  const ok = function (stdout) { return Promise.resolve({ ok: true, stdout: stdout || '', stderr: '' }); };
  const run = function (cmd, args) {
    calls.push(cmd + ' ' + args.join(' '));
    if (cmd === 'bluetoothctl') {
      if (!s.mac) return ok('');
      return ok('Controller ' + s.mac + ' (public)\n\tPowered: ' + (s.powered ? 'yes' : 'no') + '\n' + (s.active ? '\tUUID: NAP (00001116-0000-1000-8000-00805f9b34fb)\n' : ''));
    }
    if (args[0] === '-t' && args.indexOf('--active') >= 0) return ok(s.active ? 'vibe-deck-bt\n' : 'lo\n');
    if (args[0] === '-t') return ok(s.exists ? 'lo:loopback\nvibe-deck-bt:bluetooth\n' : 'lo:loopback\n');
    if (args[0] === '-g') return ok(s.bdaddr.replace(/:/g, '\\:') + '\n');
    if (args[1] === 'add') { s.exists = true; return ok(); }
    if (args[1] === 'modify') { s.bdaddr = args[4]; return ok(); }
    if (args[1] === 'up') {
      if (!s.upOk) return Promise.resolve({ ok: false, stdout: '', stderr: 'bluetooth-failed' });
      s.active = true; return ok();
    }
    return ok();
  };
  return { s: s, calls: calls, net: new btnet.BluetoothNetwork({ adapter: new btnet.NmcliAdapter(run, function () { return '/usr/bin/x'; }) }) };
}

test('btnet: brings the network back up when it is down', async function () {
  const f = fakeNm();
  assert.strictEqual(await f.net.check(), 'on');
  assert.ok(f.calls.indexOf('nmcli connection up vibe-deck-bt') >= 0);
  f.calls.length = 0;
  assert.strictEqual(await f.net.check(), 'on');
  assert.ok(f.calls.indexOf('nmcli connection up vibe-deck-bt') < 0, 'no new up while it is already active');
});

test('btnet: creates the network on the first start', async function () {
  const f = fakeNm({ exists: false });
  let created = false;
  f.net.on('created', function () { created = true; });
  assert.strictEqual(await f.net.check(), 'on');
  assert.ok(created);
  const add = f.calls.filter(function (c) { return c.indexOf('connection add') >= 0; })[0];
  assert.match(add, /bluetooth\.type nap/);
  assert.match(add, /bluetooth\.bdaddr B0:60:88:11:15:83/);
  assert.match(add, /ipv4\.method shared ipv4\.addresses 10\.44\.0\.1\/24/);
});

test('btnet: follows a new Bluetooth adapter', async function () {
  const f = fakeNm({ bdaddr: 'AA:AA:AA:AA:AA:AA' });
  await f.net.check();
  assert.strictEqual(f.s.bdaddr, 'B0:60:88:11:15:83');
});

test('btnet: waits while the adapter is off or missing, retries after a failure', async function () {
  const off = fakeNm({ powered: false });
  assert.strictEqual(await off.net.check(), 'off');
  assert.ok(off.calls.every(function (c) { return c.indexOf('nmcli') < 0; }));
  assert.strictEqual(await fakeNm({ mac: '' }).net.check(), 'no-adapter');
  const bad = fakeNm({ upOk: false });
  const states = [];
  bad.net.on('state', function (st, d) { states.push(st + ':' + d); });
  assert.strictEqual(await bad.net.check(), 'error');
  bad.s.upOk = true;
  assert.strictEqual(await bad.net.check(), 'on');
  assert.deepStrictEqual(states, ['error:bluetooth-failed', 'on:']);
});

test('btnet: off with DOCK_BLUETOOTH=off, in tests and outside Linux', function () {
  assert.strictEqual(btnet.enabled({ DOCK_BLUETOOTH: 'off' }), false);
  assert.strictEqual(btnet.enabled({ NODE_TEST_CONTEXT: 'child' }), false);
  assert.strictEqual(btnet.enabled({}), process.platform === 'linux');
});
