'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { SystemLocale } = require('../server/locale');

test('lingua del sistema: italiano solo se il sistema è in italiano', function () {
  const of = function (env, sys) { return new SystemLocale(env, function () { return sys; }).language(); };
  assert.strictEqual(of({ LANG: 'it_IT.UTF-8' }, 'en-US'), 'it');
  assert.strictEqual(of({ LANG: 'en_US.UTF-8' }, 'it-IT'), 'en');
  assert.strictEqual(of({}, 'it-IT'), 'it');
  assert.strictEqual(of({}, 'de-DE'), 'en');
  assert.strictEqual(of({ DOCK_LANG: 'it', LANG: 'en_US' }, 'en-US'), 'it');
});

test('lingua del tablet: quella salvata, altrimenti quella del browser', function () {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'i18n.js'), 'utf8');
  const run = function (saved, nav) {
    const window = { localStorage: { getItem: function () { return saved; } }, navigator: nav };
    return new Function('window', src + ';return I18n.lang();')(window);
  };
  assert.strictEqual(run(null, { language: 'en-US', userAgent: '' }), 'en');
  assert.strictEqual(run(null, { language: 'de', userAgent: '' }), 'en');
  assert.strictEqual(run(null, { language: 'it-IT', userAgent: '' }), 'it');
  assert.strictEqual(run('"it"', { language: 'en-US', userAgent: '' }), 'it');
  assert.strictEqual(run(null, { language: 'en', userAgent: 'Mozilla/5.0 (Linux; U; Android 4.1.2; it-it; GT-P5110 Build/JZO54K)' }), 'it');
});

test('i file .sh sono eseguibili nella repo', function (t) {
  let out = '';
  try { out = execFileSync('git', ['ls-files', '-s', '*.sh'], { cwd: path.join(__dirname, '..'), encoding: 'utf8' }); } catch (e) { return t.skip('git non disponibile'); }
  out.trim().split('\n').filter(Boolean).forEach(function (l) { assert.match(l, /^100755 /, l); });
});
