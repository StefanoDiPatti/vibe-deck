const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const paths = require('./paths');
const plugins = require('./plugins');
const policy = require('./plugin-policy');
const log = require('./log');
const { ZipReader } = require('./zip');
const { market } = require('./market');

const MAX_FILES = 200;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;
const MAX_ZIP_BYTES = 12 * 1024 * 1024;
const TIMEOUT_MS = 20000;
const STAGE_TTL_MS = 30 * 60 * 1000;
const SKIP_DIRS = ['.git', 'node_modules', '.github'];
const TOKEN_RE = /^[a-f0-9]{16}$/;

function fail(message, code) { return Object.assign(new Error(message), { code: code || 'BAD_REQUEST' }); }

function cleanName(name) {
  const n = String(name).replace(/\\/g, '/').replace(/^\.\//, '');
  const parts = n.split('/');
  if (!n || n[0] === '/' || /^[a-zA-Z]:/.test(n) || parts.some(function (p) { return p === '..' || p === ''; })) throw fail('Percorso non ammesso nel plugin: ' + name);
  return n;
}

class Source {
  async load() { throw fail('Sorgente non implementata'); }
  describe() { return ''; }
}

class FolderSource extends Source {
  constructor(dir) { super(); this.dir = path.resolve(dir); }
  describe() { return 'cartella ' + this.dir; }
  async load() {
    let st;
    try { st = fs.statSync(this.dir); } catch (e) { throw fail('Cartella non trovata: ' + this.dir, 'NOT_FOUND'); }
    if (!st.isDirectory()) throw fail('Non è una cartella: ' + this.dir);
    const files = {};
    let total = 0;
    const walk = (rel) => {
      fs.readdirSync(path.join(this.dir, rel), { withFileTypes: true }).forEach((d) => {
        const r = rel ? rel + '/' + d.name : d.name;
        if (d.isSymbolicLink()) throw fail('Il plugin contiene un collegamento simbolico: ' + r);
        if (d.isDirectory()) {
          if (SKIP_DIRS.indexOf(d.name) >= 0) return;
          walk(r);
        } else if (d.isFile()) {
          const data = fs.readFileSync(path.join(this.dir, r));
          total += data.length;
          if (Object.keys(files).length >= MAX_FILES) throw fail('Troppi file nel plugin (massimo ' + MAX_FILES + ')');
          if (total > MAX_TOTAL_BYTES) throw fail('Il plugin è troppo grande');
          files[r] = data;
        }
      });
    };
    walk('');
    return files;
  }
}

class ZipFileSource extends Source {
  constructor(file) { super(); this.file = path.resolve(file); }
  describe() { return 'zip ' + this.file; }
  async load() {
    let buf;
    try { buf = fs.readFileSync(this.file); } catch (e) { throw fail('File non trovato: ' + this.file, 'NOT_FOUND'); }
    if (buf.length > MAX_ZIP_BYTES) throw fail('Lo zip è troppo grande');
    return new ZipReader(buf, { maxFiles: MAX_FILES * 2, maxBytes: MAX_TOTAL_BYTES }).extract();
  }
}

class UrlSource extends Source {
  constructor(url) { super(); this.url = UrlSource.resolve(url); this.original = url; }

  static resolve(text) {
    let u;
    try { u = new URL(text); } catch (e) { throw fail('Indirizzo non valido: ' + text); }
    if (u.protocol !== 'https:') throw fail('Servono indirizzi https');
    if (u.hostname === 'github.com') {
      const m = /^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/tree\/([\w./-]+))?\/?$/.exec(u.pathname);
      if (m) return 'https://codeload.github.com/' + m[1] + '/' + m[2] + '/zip/' + (m[3] ? 'refs/heads/' + m[3] : 'HEAD');
    }
    return u.toString();
  }

  describe() { return this.original; }

  async load() {
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS);
    try {
      const res = await fetch(this.url, { signal: ctrl.signal, headers: { 'User-Agent': 'VibeDeck/' + require('../package.json').version } });
      if (!res.ok) throw fail('Il sito ha risposto ' + res.status, 'UNAVAILABLE');
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_ZIP_BYTES) throw fail('Lo zip è troppo grande');
      return new ZipReader(buf, { maxFiles: MAX_FILES * 2, maxBytes: MAX_TOTAL_BYTES }).extract();
    } catch (e) {
      if (e.name === 'AbortError') throw fail('Il sito non risponde', 'UNAVAILABLE');
      if (e.code) throw e;
      throw fail('Indirizzo non raggiungibile (sei collegato a internet?)', 'UNAVAILABLE');
    } finally {
      clearTimeout(timer);
    }
  }
}

class SourceFactory {
  static create(text) {
    const t = String(text || '').trim();
    if (!t) throw fail('Scrivi un link o il percorso di una cartella o di uno zip');
    if (/^https?:\/\//i.test(t)) return new UrlSource(t);
    if (/\.zip$/i.test(t)) return new ZipFileSource(t);
    return new FolderSource(t);
  }
}

class Layout {
  static normalize(raw) {
    const files = {};
    Object.keys(raw).forEach(function (n) { files[cleanName(n)] = raw[n]; });
    let names = Object.keys(files).filter(function (n) { return n.split('/').every(function (p) { return SKIP_DIRS.indexOf(p) < 0; }); });
    if (files['plugin.json']) return Layout.pick(files, names, '');
    const tops = {};
    names.forEach(function (n) { tops[n.split('/')[0]] = true; });
    const dirs = Object.keys(tops).filter(function (t) { return files[t + '/plugin.json']; });
    if (dirs.length === 1) return Layout.pick(files, names, dirs[0] + '/');
    if (dirs.length > 1) throw fail('Ci sono più plugin nello stesso pacchetto: ' + dirs.join(', ') + '. Installane uno alla volta');
    throw fail('Non trovo plugin.json: la cartella non è un plugin di Vibe Deck');
  }

  static pick(files, names, prefix) {
    const out = {};
    names.forEach(function (n) { if (n.indexOf(prefix) === 0 && n.length > prefix.length) out[n.slice(prefix.length)] = files[n]; });
    return out;
  }
}

class Report {
  constructor(parts) { Object.assign(this, parts); }

  get installable() { return !this.conflict && !this.blocked.length && !this.problems.length && this.compatible; }
}

class StagingArea {
  root() { return path.join(paths.DATA_DIR, 'staging'); }

  sweep() {
    let list = [];
    try { list = fs.readdirSync(this.root()); } catch (e) { return; }
    const now = Date.now();
    list.forEach((n) => {
      const full = path.join(this.root(), n);
      try { if (now - fs.statSync(full).mtimeMs > STAGE_TTL_MS) fs.rmSync(full, { recursive: true, force: true }); } catch (e) { return; }
    });
  }

  put(files) {
    this.sweep();
    const token = crypto.randomBytes(8).toString('hex');
    const dir = path.join(this.root(), token);
    fs.mkdirSync(dir, { recursive: true });
    Object.keys(files).forEach(function (n) {
      const file = path.join(dir, n);
      if (path.relative(dir, file).split(path.sep)[0] === '..') throw fail('Percorso non ammesso: ' + n);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, files[n]);
    });
    return { token: token, dir: dir };
  }

  dir(token) {
    if (!TOKEN_RE.test(String(token || ''))) throw fail('Controllo scaduto: ricomincia');
    const dir = path.join(this.root(), token);
    if (!fs.existsSync(dir)) throw fail('Controllo scaduto: ricomincia', 'NOT_FOUND');
    return dir;
  }

  drop(token) {
    if (TOKEN_RE.test(String(token || ''))) fs.rmSync(path.join(this.root(), token), { recursive: true, force: true });
  }
}

class PluginInstaller {
  constructor() { this.staging = new StagingArea(); this.origins = {}; }

  async inspect(text) {
    const source = SourceFactory.create(text);
    const files = Layout.normalize(await source.load());
    const names = Object.keys(files);
    if (!names.length || names.length > MAX_FILES) throw fail('Plugin vuoto o con troppi file');
    const staged = this.staging.put(files);
    try {
      const report = this.report(staged.dir, source);
      report.token = staged.token;
      this.origins[staged.token] = source.describe();
      return report;
    } catch (e) {
      this.staging.drop(staged.token);
      throw e;
    }
  }

  report(dir, source) {
    let raw;
    try { raw = require('./config').parseJson(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')); } catch (e) { throw fail('plugin.json non valido: ' + e.message); }
    const id = raw && typeof raw.id === 'string' ? raw.id : '';
    if (!plugins.NAME_RE.test(id)) throw fail('plugin.json deve avere un "id" fatto di lettere minuscole, numeri, - o _');
    const manifest = plugins.readManifest(id, dir, false);
    const found = policy.inspect(dir, manifest, { official: false });
    const blocked = policy.describe(policy.blocking(found));
    const warnings = policy.describe(found.filter(function (p) { return p.level !== 'security'; }));
    const app = require('../package.json').version;
    const cur = process.platform === 'win32' ? 'windows' : 'linux';
    const compatible = manifest.platforms.indexOf(cur) >= 0 && (!manifest.engine || plugins.versionAtLeast(app, manifest.engine));
    const mine = market.installed.get(id);
    const official = market.officialIds().indexOf(id) >= 0;
    const local = !mine && !!market.localManifest(id);
    let conflict = '';
    if (manifest.type === 'pack') conflict = 'I pacchetti di plugin non si installano da qui';
    else if (official) conflict = 'Esiste già un plugin ufficiale con questo nome';
    else if (local) conflict = 'Hai già un tuo plugin con questo nome: rinominalo o toglilo prima';
    const count = function (sub) { try { return fs.readdirSync(path.join(dir, sub)).filter(function (f) { return /\.json$/.test(f); }).length; } catch (e) { return 0; } };
    const perm = manifest.permissions || {};
    return new Report({
      id: id,
      name: manifest.name,
      version: manifest.version,
      author: manifest.author,
      description: manifest.description,
      icon: manifest.icon,
      origin: source.describe(),
      permissions: { exec: perm.exec === true, network: perm.network === true, http: Array.isArray(perm.http) ? perm.http : [], local: Array.isArray(perm.local) ? perm.local : [] },
      hasCode: fs.existsSync(path.join(dir, 'index.js')),
      widgets: count('widgets'),
      pages: count('pages'),
      state: mine ? (plugins.versionAtLeast(mine.version, manifest.version) ? 'same' : 'update') : 'new',
      installedVersion: mine ? mine.version : '',
      compatible: compatible,
      conflict: conflict,
      problems: manifest.problems.slice(),
      blocked: blocked,
      warnings: warnings
    });
  }

  commit(token) {
    const dir = this.staging.dir(token);
    const rep = this.report(dir, { describe: () => this.origins[token] || '' });
    if (!rep.installable) throw fail(rep.conflict || rep.blocked[0] || rep.problems[0] || 'Il plugin non è compatibile con questa dock');
    const root = market.root();
    const dest = path.join(root, rep.id);
    const tmp = path.join(root, '.' + rep.id + '-' + crypto.randomBytes(4).toString('hex'));
    fs.mkdirSync(root, { recursive: true });
    try {
      fs.cpSync(dir, tmp, { recursive: true });
      if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true });
      fs.renameSync(tmp, dest);
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      throw e;
    }
    market.installed.set(rep.id, { version: rep.version, source: 'manual', origin: rep.origin, installedAt: new Date().toISOString() });
    this.staging.drop(token);
    delete this.origins[token];
    log.info('plugin', rep.id + ' ' + rep.version + ' installato da ' + rep.origin);
    return { id: rep.id, name: rep.name, version: rep.version, restart: rep.hasCode };
  }

  cancel(token) { this.staging.drop(token); delete this.origins[token]; return { ok: true }; }
}

module.exports = { installer: new PluginInstaller(), PluginInstaller: PluginInstaller, SourceFactory: SourceFactory, FolderSource: FolderSource, ZipFileSource: ZipFileSource, UrlSource: UrlSource, Layout: Layout };
