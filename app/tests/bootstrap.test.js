const test = require('node:test');
const assert = require('node:assert');

const { installArgs } = require('../scripts/bootstrap');

test('bootstrap: a normal install leaves out the development dependencies', function () {
  assert.deepStrictEqual(installArgs(true, false), ['ci', '--omit=dev', '--no-audit', '--no-fund']);
  assert.deepStrictEqual(installArgs(false, false), ['install', '--omit=dev', '--no-audit', '--no-fund']);
});

test('bootstrap: where the development dependencies are already installed they are kept, so npm test keeps working after starting the deck', function () {
  assert.deepStrictEqual(installArgs(true, true), ['ci', '--no-audit', '--no-fund']);
  assert.deepStrictEqual(installArgs(false, true), ['install', '--no-audit', '--no-fund']);
});
