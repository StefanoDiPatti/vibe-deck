const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const presets = require('../server/themes/presets');
const fonts = require('../server/themes/fonts');
const { ThemeService } = require('../server/themes');
const { ThemeEngine } = require('../server/themes/engine');
const { Magic, LIMITS } = require('../server/themes/extras');
const { registry, CLASSIC } = require('../server/themes/styles');

const SUNSET = presets.find('sunset', 'dark');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 7)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 3)]);
const WOFF = Buffer.concat([Buffer.from('wOFF'), Buffer.alloc(60, 1)]);
const TTF = Buffer.concat([Buffer.from([0, 1, 0, 0]), Buffer.alloc(60, 2)]);
const uri = function (mime, buf) { return 'data:' + mime + ';base64,' + buf.toString('base64'); };

function tmp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-extras-'));
  return { svc: new ThemeService({ file: path.join(dir, 'themes.json'), assetsDir: path.join(dir, 'assets') }), dir: dir };
}

test('font: scelta tra quelli del sistema, importato con un file, rifiutato se non è un font', function () {
  const { svc } = tmp();
  const a = svc.save({ name: 'Serif', style: 'classic', palette: SUNSET, font: { id: 'serif' } });
  assert.deepStrictEqual(svc.resolve(a.id).font, { id: 'serif' });
  assert.match(svc.cssFor(a.id), /body, input, textarea, select, button \{ font-family: "Droid Serif"/);
  assert.throws(function () { svc.save({ name: 'X', style: 'classic', palette: SUNSET, font: { id: 'boh' } }); }, /Font sconosciuto/);
  const b = svc.save({ name: 'Mio', style: 'classic', palette: SUNSET, font: { id: 'custom', name: 'Mio font', data: uri('font/woff', WOFF) } });
  const f = svc.resolve(b.id).font;
  assert.strictEqual(f.id, 'custom');
  assert.match(f.file, /^font-[a-f0-9]{8}\.woff$/);
  const css = svc.cssFor(b.id);
  assert.match(css, /@font-face \{ font-family: "VDTheme"; src: url\("\/theme-assets\/u-mio\/font-[a-f0-9]{8}\.woff"\) format\("woff"\)/);
  assert.match(css, /font-family: "VDTheme", Roboto/);
  assert.throws(function () { svc.save({ name: 'Y', style: 'classic', palette: SUNSET, font: { id: 'custom', data: uri('font/woff', Buffer.from('non sono un font')) } }); }, /Serve un font/);
  assert.throws(function () { svc.save({ name: 'Z', style: 'classic', palette: SUNSET, font: { id: 'custom', data: uri('image/png', PNG) } }); }, /Serve un font/);
  const ttf = svc.save({ name: 'Ttf', style: 'classic', palette: SUNSET, font: { id: 'custom', data: uri('font/ttf', TTF) } });
  assert.match(svc.cssFor(ttf.id), /format\("truetype"\)/);
});

test('sfondo: immagine con opacità, controlli di tipo, peso e opacità', function () {
  const { svc } = tmp();
  const a = svc.save({ name: 'Foto', style: 'classic', palette: SUNSET, background: { data: uri('image/jpeg', JPG), opacity: 35 } });
  const t = svc.resolve(a.id);
  assert.match(t.background.image, /^bg-[a-f0-9]{8}\.jpg$/);
  assert.strictEqual(t.background.opacity, 35);
  assert.strictEqual(t.background.size, 'cover');
  const css = svc.cssFor(a.id);
  assert.match(css, /body:before \{ content: ""; position: absolute;[^}]*url\("\/theme-assets\/u-foto\/bg-[a-f0-9]{8}\.jpg"\)[^}]*opacity: 0\.35/);
  assert.match(css, /#topbar, #tabs \{ background: rgba\(/);
  assert.throws(function () { svc.save({ name: 'B', style: 'classic', palette: SUNSET, background: { data: uri('image/png', Buffer.from('boh')) } }); }, /Serve un'immagine/);
  assert.throws(function () { svc.save({ name: 'C', style: 'classic', palette: SUNSET, background: { data: uri('image/png', Buffer.concat([PNG, Buffer.alloc(LIMITS.image)])) } }); }, /pesa troppo/);
  assert.throws(function () { svc.save({ name: 'D', style: 'classic', palette: SUNSET, background: { data: uri('image/png', PNG), opacity: 150 } }); }, /opacità/);
  assert.strictEqual(svc.save({ name: 'E', style: 'classic', palette: SUNSET, background: { data: uri('image/png', PNG), opacity: 0 } }).theme.background.opacity, 0);
});

test('sfumatura: da sfondo a un altro colore, nei tre versi', function () {
  const { svc } = tmp();
  const a = svc.save({ name: 'Sfumato', style: 'classic', palette: SUNSET, gradient: { to: '#5B1E3D', angle: 'diagonal', amount: 80 } });
  assert.deepStrictEqual(svc.resolve(a.id).gradient, { to: '#5b1e3d', angle: 'diagonal', amount: 80 });
  const css = svc.cssFor(a.id);
  assert.ok(css.indexOf('-webkit-linear-gradient(top left, ' + SUNSET.bg + ' 0%, #5b1e3d 80%)') >= 0);
  assert.ok(css.indexOf('linear-gradient(to bottom right, ' + SUNSET.bg + ' 0%, #5b1e3d 80%)') >= 0);
  assert.strictEqual(svc.save({ name: 'G', style: 'classic', palette: SUNSET, gradient: { to: '#112233', angle: 'boh' } }).theme.gradient.angle, 'down');
  assert.throws(function () { svc.save({ name: 'H', style: 'classic', palette: SUNSET, gradient: { to: 'rosso' } }); }, /sfumatura/);
  assert.throws(function () { svc.save({ name: 'I', style: 'classic', palette: SUNSET, gradient: { to: '#112233', amount: 5 } }); }, /da 10 a 100/);
});

test('allegati: salvati in una cartella per tema, i vecchi si tolgono, il tema si legge intero con i dati dentro', function () {
  const { svc, dir } = tmp();
  const a = svc.save({ name: 'Tutto', style: 'neon', palette: SUNSET, font: { id: 'custom', data: uri('font/woff', WOFF) }, background: { data: uri('image/png', PNG), opacity: 50 }, gradient: { to: '#101010' } });
  const folder = path.join(dir, 'assets', a.id);
  assert.strictEqual(fs.readdirSync(folder).length, 2);
  const full = svc.full(a.id);
  assert.match(full.font.data, /^data:font\/woff;base64,/);
  assert.match(full.background.data, /^data:image\/png;base64,/);
  assert.strictEqual(full.font.file, undefined);
  assert.strictEqual(full.background.image, undefined);
  const again = svc.save({ id: a.id, name: 'Tutto', style: 'neon', palette: SUNSET, font: full.font, background: Object.assign({}, full.background, { data: uri('image/jpeg', JPG) }) });
  assert.strictEqual(fs.readdirSync(folder).length, 2);
  assert.match(again.theme.background.image, /\.jpg$/);
  svc.save({ id: a.id, name: 'Tutto', style: 'neon', palette: SUNSET });
  assert.strictEqual(fs.readdirSync(folder).length, 0);
  svc.reset(a.id);
  assert.ok(!fs.existsSync(folder));
  assert.strictEqual(svc.asset(a.id, '../../etc/passwd'), null);
});

test('temi di base: font o sfondo li rendono "modificati", tornare com\'erano toglie tutto', function () {
  const { svc, dir } = tmp();
  assert.strictEqual(svc.resolve('material').modified, false);
  svc.save({ id: 'material', palette: registry.get('material').palette(), font: { id: 'mono' } });
  assert.strictEqual(svc.resolve('material').modified, true);
  assert.match(svc.cssFor('material'), /"Droid Sans Mono"/);
  const v1 = svc.version(svc.resolve('material'));
  svc.save({ id: 'material', palette: registry.get('material').palette(), font: { id: 'serif' } });
  assert.notStrictEqual(svc.version(svc.resolve('material')), v1);
  svc.save({ id: 'material', palette: registry.get('material').palette() });
  assert.strictEqual(svc.resolve('material').modified, false);
  assert.strictEqual(svc.cssFor('material'), '');
  assert.ok(!fs.existsSync(path.join(dir, 'assets', 'material')));
});

test('motore: lo stesso CSS dal server e dal motore puro (quello del sito)', function () {
  const { svc } = tmp();
  const a = svc.save({ name: 'Uguale', style: 'neon', palette: SUNSET, font: { id: 'condensed' }, gradient: { to: '#222244', angle: 'right' } });
  const styles = {};
  registry.all().forEach(function (s) { styles[s.id] = { id: s.id, palette: s.palette(), extraCss: s.extraCss() }; });
  const engine = new ThemeEngine({ baseCss: fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'dock.css'), 'utf8'), classic: CLASSIC, styles: styles });
  assert.strictEqual(engine.generate(svc.resolve(a.id), { extraCss: [] }), svc.cssFor(a.id));
});

test('font: elenco e firme dei file', function () {
  assert.ok(fonts.FONTS.length >= 6);
  assert.strictEqual(fonts.find('default').stack, '');
  assert.strictEqual(Magic.detect(PNG).ext, 'png');
  assert.strictEqual(Magic.detect(TTF).ext, 'ttf');
  assert.strictEqual(Magic.detect(Buffer.from('wOF2....')).ext, 'woff2');
  assert.strictEqual(Magic.detect(Buffer.from('nope nope nope')), null);
  assert.strictEqual(Magic.mimeOf('bg-12345678.webp'), 'image/webp');
});

test('preset completi: palette valida, font noti, sfumature valide', function () {
  const palette = require('../server/themes/palette');
  presets.themes().forEach(function (t) {
    assert.ok(palette.clean(t.palette), t.id);
    assert.ok(registry.has(t.style), t.id);
    if (t.font) assert.ok(fonts.find(t.font.id), t.id);
    if (t.gradient) assert.match(t.gradient.to, /^#[0-9a-f]{6}$/);
  });
  assert.ok(presets.themes().length >= 14);
});

test('sito: ogni nome di stile, preset, font e colore ha la sua traduzione inglese', function () {
  const en = require('../server/themes/en');
  const palette = require('../server/themes/palette');
  const all = []
    .concat(registry.all().map(function (s) { return s.name; }))
    .concat(presets.themes().map(function (p) { return p.name; }))
    .concat(presets.all().map(function (p) { return p.name; }))
    .concat(fonts.FONTS.map(function (f) { return f.name; }))
    .concat([].concat.apply([], palette.TOKENS.map(function (t) { return [t.label, t.hint]; })));
  assert.deepStrictEqual(en.missing(all), []);
  const data = require('../scripts/build-site').themesData();
  assert.ok(data.presets.every(function (p) { return !/[àèéìòù]/.test(p.name); }));
  assert.strictEqual(data.fonts[0].name, 'Default');
  assert.strictEqual(data.tokens[0].label, 'Background');
  assert.strictEqual(data.styles.brutal.name, 'Neo-brutalist');
});

test('panels: translucent tiles only when a background image is set and panels < 100', function () {
  const { ThemeEngine } = require('../server/themes/engine');
  const { CLASSIC } = require('../server/themes/styles');
  const engine = new ThemeEngine({ baseCss: '', classic: CLASSIC, styles: {} });
  const urls = { background: '/x.jpg' };
  const make = function (bg) { return engine.extras({ palette: CLASSIC, background: bg }, urls); };
  assert.ok(/\.tile \{ background: rgba\(24, 33, 44, 0\.4\)/.test(make({ image: 'bg-1.jpg', opacity: 60, panels: 40 })));
  assert.ok(/\.tile\.btn \{ background-color: rgba\(29, 40, 53, 0\.4\)/.test(make({ image: 'bg-1.jpg', opacity: 60, panels: 40 })));
  assert.ok(!/\.tile \{/.test(make({ image: 'bg-1.jpg', opacity: 60, panels: 100 })));
  assert.ok(!/\.tile \{/.test(make({ image: 'bg-1.jpg', opacity: 60 })));
  assert.ok(!/\.tile \{/.test(engine.extras({ palette: CLASSIC, background: null }, urls)));
});
