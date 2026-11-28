const test = require('node:test');
const assert = require('node:assert');

process.env.LOG_LEVEL = 'error';

const { shapes, CANVAS } = require('../server/shapes/shapes');
const template = require('../server/shapes/template');

const canvas = shapes.get('canvas');

function def(show, extra) {
  return Object.assign({ name: 'Tela', shape: 'canvas', source: { type: 'static', data: { n: 72.4, t: 'Ciao', ok: true } }, show: show }, extra || {});
}
const PIECES = [
  { kind: 'text', x: 0, y: 0, w: 4, h: 1, text: 'CPU {{n|round}}', size: 'l' },
  { kind: 'value', x: 0, y: 1, w: 3, h: 2, value: '{{n|round}}', unit: '%' },
  { kind: 'icon', x: 4, y: 1, w: 2, h: 2, icon: 'cpu' },
  { kind: 'bar', x: 0, y: 3, w: 6, h: 1, bar: '{{n}}', warn: 60, hot: 85 }
];

test('canvas: a valid canvas has no problems and the view positions every piece on the grid', function () {
  const d = def({ label: 'Pc', cols: 6, lines: 4, pieces: PIECES });
  assert.deepStrictEqual(canvas.validate(d), []);
  const view = canvas.view(d, { n: 72.4, t: 'Ciao' });
  assert.strictEqual(view.shape, 'canvas');
  assert.strictEqual(view.cols, 6);
  assert.strictEqual(view.rows, 4);
  assert.strictEqual(view.title, 'Pc');
  assert.deepStrictEqual(view.pieces.map(function (p) { return p.kind; }), ['text', 'value', 'icon', 'bar']);
  assert.strictEqual(view.pieces[0].text, 'CPU 72');
  assert.strictEqual(view.pieces[0].size, 'l');
  assert.strictEqual(view.pieces[1].value, '72');
  assert.strictEqual(view.pieces[1].unit, '%');
  assert.strictEqual(view.pieces[2].glyph, 'cpu');
  assert.strictEqual(view.pieces[2].align, 'center');
  assert.strictEqual(view.pieces[3].bar, 72.4);
  assert.strictEqual(view.pieces[3].level, 'warn');
  assert.deepStrictEqual([view.pieces[3].x, view.pieces[3].y, view.pieces[3].w, view.pieces[3].h], [0, 3, 6, 1]);
});

test('canvas: grid defaults and limits', function () {
  const view = canvas.view(def({ pieces: [PIECES[0]] }), {});
  assert.strictEqual(view.cols, CANVAS.defCols);
  assert.strictEqual(view.rows, CANVAS.defRows);
  assert.match(canvas.validate(def({ cols: 1, pieces: PIECES })).join(' '), /show\.cols/);
  assert.match(canvas.validate(def({ lines: 9, pieces: PIECES })).join(' '), /show\.lines/);
  assert.match(canvas.validate(def({ cols: 3.5, pieces: PIECES })).join(' '), /intero/);
});

test('canvas: every kind of problem is explained', function () {
  const text = function (show) { return canvas.validate(def(show)).join(' | '); };
  assert.match(text({}), /almeno un pezzo/);
  assert.match(text({ pieces: [] }), /almeno un pezzo/);
  assert.match(text({ pieces: [{ kind: 'photo', x: 0, y: 0, w: 1, h: 1 }] }), /"kind" deve essere uno tra text, value, icon, bar/);
  assert.match(text({ pieces: [{ kind: 'text', x: 0, y: 0, w: 0, h: 1, text: 'a' }] }), /interi/);
  assert.match(text({ pieces: [{ kind: 'text', x: 0.5, y: 0, w: 1, h: 1, text: 'a' }] }), /interi/);
  assert.match(text({ pieces: [{ kind: 'text', x: 5, y: 0, w: 2, h: 1, text: 'a' }] }), /esce dalla tela di 6×4/);
  assert.match(text({ pieces: [{ kind: 'text', x: 0, y: 3, w: 1, h: 2, text: 'a' }] }), /esce dalla tela/);
  assert.match(text({ pieces: [{ kind: 'bar', x: 0, y: 0, w: 1, h: 1 }] }), /"bar" mancante/);
  assert.match(text({ pieces: [{ kind: 'text', x: 0, y: 0, w: 1, h: 1, text: 'a', size: 'xl' }] }), /"size"/);
  assert.match(text({ pieces: [{ kind: 'text', x: 0, y: 0, w: 1, h: 1, text: 'a', align: 'middle' }] }), /"align"/);
  const many = [];
  for (let i = 0; i < CANVAS.maxPieces + 1; i++) many.push({ kind: 'text', x: 0, y: 0, w: 1, h: 1, text: 'a' });
  assert.match(text({ pieces: many }), /al massimo 24 pezzi/);
});

test('canvas: tap action and template checks come from the common validation', function () {
  assert.match(canvas.validate(def({ pieces: [{ kind: 'text', x: 0, y: 0, w: 1, h: 1, text: '{{n|nofilter}}' }] })).join(' '), /nofilter|filtro/i);
  const d = def({ pieces: [PIECES[0]] }, { tap: { type: 'fake' } });
  assert.strictEqual(canvas.view(d, {}).tappable, true);
  assert.deepStrictEqual(canvas.action(d), { type: 'fake' });
  assert.ok(template.View);
});

test('canvas: the editor describes it with a pieces field the site can draw', function () {
  const info = canvas.describe();
  assert.strictEqual(info.name, 'canvas');
  const pieces = info.show.filter(function (f) { return f.name === 'pieces'; })[0];
  assert.strictEqual(pieces.type, 'canvas');
  assert.strictEqual(pieces.required, true);
  assert.deepStrictEqual(info.show.map(function (f) { return f.name; }), ['label', 'cols', 'lines', 'pieces']);
});
