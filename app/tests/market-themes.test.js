const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-market-themes-'));
process.env.DOCK_CONFIG_DIR = path.join(tmp, 'config');
process.env.DOCK_DATA_DIR = path.join(tmp, 'data');
process.env.DOCK_PLUGINS_DIR = path.join(tmp, 'plugins');
process.env.DOCK_OFFICIAL_PLUGINS_DIR = path.join(tmp, 'official');
process.env.LOG_LEVEL = 'error';

const { Market, sha256 } = require('../server/market');
const { ThemeService } = require('../server/themes');
const presets = require('../server/themes/presets');

const market = new Market();
const svc = new ThemeService({ file: path.join(tmp, 'config', 'themes.json'), assetsDir: path.join(tmp, 'data', 'themes') });
market.attachThemes(svc);

const files = {};
let index = { plugins: [], themes: [] };
const server = http.createServer(function (req, res) {
  if (req.url === '/index.json') { res.end(JSON.stringify(index)); return; }
  if (files[req.url]) { res.end(files[req.url]); return; }
  res.statusCode = 404;
  res.end('no');
});
const ready = new Promise(function (r) { server.listen(0, '127.0.0.1', function () { process.env.DOCK_MARKET_INDEX = 'http://127.0.0.1:' + server.address().port + '/index.json'; r(); }); });
test.after(function () { server.close(); });

const SUNSET = presets.find('sunset', 'dark');
function theme(id, version, extra) {
  return Object.assign({ id: id, name: 'Tema ' + id, description: 'Prova', author: 'test', version: version, style: 'classic', palette: SUNSET }, extra || {});
}
function publish(id, version, content, over) {
  const text = typeof content === 'string' ? content : JSON.stringify(content);
  const url = '/themes/' + id + '-' + version + '.vdt.json';
  files[url] = text;
  const entry = Object.assign({ id: id, name: 'Tema ' + id, description: 'Prova', author: 'test', version: version, url: url.slice(1), sha256: sha256(text) }, over || {});
  index.themes = index.themes.filter(function (p) { return p.id !== id; }).concat([entry]);
  return entry;
}
const pkg = function (t) { return { format: 1, theme: t }; };

test('temi del market: elenco con lo stato, voci rotte scartate', async function () {
  await ready;
  publish('nordico', '1.0.0', pkg(theme('nordico', '1.0.0')));
  index.themes.push({ id: 'Rotto!', version: '1', sha256: 'x', url: 'x' });
  index.themes.push({ id: 'x'.repeat(40), version: '1.0.0', sha256: 'a'.repeat(64), url: 'x' });
  const l = await market.listThemes(true);
  assert.deepStrictEqual(l.themes.map(function (t) { return t.id + ':' + t.state; }), ['nordico:available']);
  assert.match(l.themes[0].url, /^http:\/\/127\.0\.0\.1:\d+\/themes\//);
  assert.strictEqual(l.themes[0].themeId, 'u-nordico');
});

test('installa un tema: finisce nei tuoi temi con la sua palette, e ora risulta installato', async function () {
  const r = await market.installTheme('nordico');
  assert.deepStrictEqual([r.id, r.themeId, r.version, r.name], ['nordico', 'u-nordico', '1.0.0', 'Tema nordico']);
  const t = svc.resolve('u-nordico');
  assert.strictEqual(t.custom, true);
  assert.strictEqual(t.palette.accent, SUNSET.accent);
  assert.strictEqual((await market.themeEntry('nordico')).state, 'installed');
  assert.strictEqual(market.installed.getTheme('nordico').version, '1.0.0');
  assert.ok(market.installed.read().plugins, 'i plugin non vengono toccati');
});

test('aggiornamento: nuova versione = "update", reinstallare sostituisce lo stesso tema', async function () {
  publish('nordico', '1.1.0', pkg(theme('nordico', '1.1.0', { font: { id: 'serif' }, gradient: { to: '#112233', angle: 'down' } })));
  assert.strictEqual((await market.themeEntry('nordico')).state, 'update');
  await market.installTheme('nordico');
  const t = svc.resolve('u-nordico');
  assert.strictEqual(t.font.id, 'serif');
  assert.strictEqual(t.gradient.to, '#112233');
  assert.strictEqual(svc.all().filter(function (x) { return x.id === 'u-nordico'; }).length, 1);
  assert.strictEqual((await market.themeEntry('nordico')).state, 'installed');
});

test('un tema tuo con lo stesso id blocca l\'installazione', async function () {
  svc.install('u-mio', { name: 'Mio', style: 'classic', palette: SUNSET });
  publish('mio', '1.0.0', pkg(theme('mio', '1.0.0')));
  assert.strictEqual((await market.themeEntry('mio')).state, 'taken');
  await assert.rejects(market.installTheme('mio'), /già un tuo tema/);
  assert.strictEqual(svc.resolve('u-mio').name, 'Mio');
});

test('controlli: impronta, formato, campi non ammessi, id e versione, palette', async function () {
  publish('sha', '1.0.0', pkg(theme('sha', '1.0.0')));
  files['/themes/sha-1.0.0.vdt.json'] = JSON.stringify(pkg(theme('sha', '1.0.0', { name: 'Cambiato' })));
  await assert.rejects(market.installTheme('sha'), /impronta/);
  publish('formato', '1.0.0', '{"format":2}');
  await assert.rejects(market.installTheme('formato'), /Formato/);
  publish('json', '1.0.0', 'non json');
  await assert.rejects(market.installTheme('json'), /JSON/);
  publish('campi', '1.0.0', pkg(Object.assign(theme('campi', '1.0.0'), { css: 'body { display: none }' })));
  await assert.rejects(market.installTheme('campi'), /Campo non ammesso nel tema del market: css/);
  publish('altro', '1.0.0', pkg(theme('diverso', '1.0.0')));
  await assert.rejects(market.installTheme('altro'), /è del tema "diverso"/);
  publish('vers', '1.0.0', pkg(theme('vers', '2.0.0')));
  await assert.rejects(market.installTheme('vers'), /Versione/);
  publish('pal', '1.0.0', pkg(theme('pal', '1.0.0', { palette: { bg: 'rosso' } })));
  await assert.rejects(market.installTheme('pal'), /Palette non valida/);
  publish('stile', '1.0.0', pkg(theme('stile', '1.0.0', { style: 'boh' })));
  await assert.rejects(market.installTheme('stile'), /Stile sconosciuto/);
  assert.strictEqual(svc.resolve('u-sha'), null);
  assert.strictEqual(svc.resolve('u-campi'), null);
  await assert.rejects(market.installTheme('non-esiste'), /non è nel market/);
  await assert.rejects(market.themeEntry('Bad Id'), /Nome non valido/);
});

test('un tema del market con sfondo e font: i file passano gli stessi controlli di quelli tuoi', async function () {
  const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 3)]).toString('base64');
  publish('foto', '1.0.0', pkg(theme('foto', '1.0.0', { background: { data: png, opacity: 30 } })));
  await market.installTheme('foto');
  assert.strictEqual(svc.resolve('u-foto').background.opacity, 30);
  assert.ok(fs.readdirSync(path.join(tmp, 'data', 'themes', 'u-foto')).length === 1);
  publish('finta', '1.0.0', pkg(theme('finta', '1.0.0', { background: { data: 'data:image/png;base64,' + Buffer.from('non sono un png').toString('base64') } })));
  await assert.rejects(market.installTheme('finta'), /Serve un'immagine/);
});
