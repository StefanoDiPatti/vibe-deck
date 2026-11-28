'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const PUBLIC = path.join(__dirname, '..', 'public');
const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');

function links(rel) {
  const out = [];
  const re = /<link\b[^>]*>/g;
  let m;
  while ((m = re.exec(html))) {
    if (new RegExp('rel="' + rel + '"').test(m[0])) out.push(/href="([^"]+)"/.exec(m[0])[1]);
  }
  return out;
}

function pngSize(file) {
  const b = fs.readFileSync(file);
  assert.strictEqual(b.slice(1, 4).toString(), 'PNG', file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

test('la pagina del tablet ha icone vere per "Aggiungi alla schermata Home" (Android 4 compreso)', function () {
  assert.ok(!/rel="icon"[^>]*href="data:/.test(html), 'icona vuota');
  const touch = links('apple-touch-icon');
  assert.ok(touch.length >= 1);
  assert.deepStrictEqual(pngSize(path.join(PUBLIC, touch[0])), { w: 180, h: 180 });
  assert.ok(links('shortcut icon').indexOf('favicon.ico') >= 0);
  const icon = links('icon').filter(function (h) { return /\.png$/.test(h); });
  assert.ok(icon.length >= 1);
  assert.deepStrictEqual(pngSize(path.join(PUBLIC, icon[0])), { w: 192, h: 192 });
});

test('favicon.ico è un ICO valido', function () {
  const b = fs.readFileSync(path.join(PUBLIC, 'favicon.ico'));
  assert.strictEqual(b.readUInt16LE(2), 1);
  assert.strictEqual(b.readUInt16LE(4), 1);
  assert.strictEqual(b.slice(23, 26).toString(), 'PNG');
});

test('il manifest elenca icone che esistono davvero', function () {
  assert.deepStrictEqual(links('manifest'), ['manifest.webmanifest']);
  const m = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'manifest.webmanifest'), 'utf8'));
  assert.strictEqual(m.name, 'Vibe Deck');
  assert.ok(m.icons.length >= 2);
  m.icons.forEach(function (i) {
    const want = parseInt(i.sizes, 10);
    assert.deepStrictEqual(pngSize(path.join(PUBLIC, i.src)), { w: want, h: want }, i.src);
  });
});
