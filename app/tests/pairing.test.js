'use strict';
const test = require('node:test');
const assert = require('node:assert');
const pairing = require('../server/services/pairing');

test('pairing: network kind from the interface name, Bluetooth included', function () {
  assert.strictEqual(pairing.kindOf('vibedeckbt'), 'bluetooth');
  assert.strictEqual(pairing.kindOf('bnep0'), 'bluetooth');
  assert.strictEqual(pairing.kindOf('Connessione di rete Bluetooth'), 'bluetooth');
  assert.strictEqual(pairing.kindOf('Bluetooth Network Connection'), 'bluetooth');
  assert.strictEqual(pairing.kindOf('wlan0'), 'wifi');
  assert.strictEqual(pairing.kindOf('Wi-Fi'), 'wifi');
  assert.strictEqual(pairing.kindOf('enp5s0'), 'cable');
  assert.strictEqual(pairing.kindOf('Ethernet'), 'cable');
});

test('pairing: addresses for the tablet are unique URLs with the port and their kind', function () {
  const list = pairing.addresses(8787);
  const urls = list.map(function (a) { return a.url; });
  assert.strictEqual(new Set(urls).size, urls.length);
  list.forEach(function (a) {
    assert.match(a.url, /^http:\/\/\d+\.\d+\.\d+\.\d+:8787$/);
    assert.ok(['bluetooth', 'wifi', 'cable', 'other'].indexOf(a.kind) >= 0, a.kind);
  });
  if (process.platform === 'win32') assert.ok(urls.indexOf('http://192.168.137.1:8787') >= 0, 'Windows hotspot address');
});

test('pairing: SERVER_IP wins and adds no spare address', function () {
  const old = process.env.SERVER_IP;
  process.env.SERVER_IP = '192.168.1.50';
  try {
    assert.deepStrictEqual(pairing.lanAddresses().map(function (a) { return a.address; }), ['192.168.1.50']);
  } finally {
    if (old === undefined) delete process.env.SERVER_IP; else process.env.SERVER_IP = old;
  }
});
