'use strict';
const fs = require('fs');
const build = require('../../scripts/build-themes');
const palette = require('./palette');
const presets = require('./presets');
const { ThemeEngine } = require('./engine');
const { ThemeExtras, AssetStore, Magic } = require('./extras');
const { registry, CLASSIC } = require('./styles');
const { ThemeStore, NAME_MAX, ID_RE } = require('./store');

const DEFAULT_ID = 'classic';
const MAX_TABLET = 3;

function bad(msg) { return Object.assign(new Error(msg), { code: 'BAD_REQUEST' }); }

class CssGenerator {
  constructor(pluginStyles) { this.pluginStyles = pluginStyles || function () { return []; }; this.cache = null; }

  sources() {
    const st = this.statBase();
    if (this.cache && this.cache.st === st) return this.cache.value;
    const styles = {};
    registry.all().forEach(function (s) { styles[s.id] = { id: s.id, palette: s.palette(), extraCss: s.extraCss() }; });
    const value = { baseCss: fs.readFileSync(build.CSS, 'utf8'), classic: CLASSIC, styles: styles };
    this.cache = { st: st, value: value };
    return value;
  }

  statBase() { try { return fs.statSync(build.CSS).mtimeMs; } catch (e) { return 0; } }

  generate(theme, urls) {
    const pluginCss = [];
    this.pluginStyles().forEach(function (s) {
      try { pluginCss.push(fs.readFileSync(s.path, 'utf8')); } catch (e) { return; }
    });
    return new ThemeEngine(this.sources()).generate(theme, { extraCss: pluginCss, urls: urls });
  }

  stamp() {
    return this.statBase() + '|' + this.pluginStyles().map(function (s) { return s.path + ':' + s.mtime; }).join('|');
  }
}

const EXTRA_KEYS = ['font', 'background', 'gradient'];

class ThemeService {
  constructor(opts) {
    opts = opts || {};
    this.store = opts.store || new ThemeStore(opts.file);
    this.assets = opts.assets || new AssetStore(opts.assetsDir);
    this.extras = new ThemeExtras(this.assets);
    this.css = new CssGenerator(opts.pluginStyles);
    this.cssCache = {};
  }

  setPluginStyles(fn) { this.css.pluginStyles = fn; this.cssCache = {}; }

  hasExtras(e) { return !!e && EXTRA_KEYS.some(function (k) { return !!e[k]; }); }

  pickExtras(e) {
    const out = {};
    EXTRA_KEYS.forEach(function (k) { if (e && e[k]) out[k] = e[k]; });
    return out;
  }

  resolve(id) {
    const entries = this.store.entries();
    const style = registry.get(id);
    if (style) {
      const e = entries[id] || {};
      const own = entries[id] && palette.clean(entries[id].palette);
      const modified = (!!own && !palette.same(own, style.palette())) || this.hasExtras(e);
      return Object.assign({ id: id, name: style.name, style: id, custom: false, modified: modified, palette: own || style.palette() }, this.pickExtras(e));
    }
    const e = entries[id];
    if (!ID_RE.test(id) || !e) return null;
    const pal = palette.clean(e.palette);
    if (!pal || !registry.has(e.style)) return null;
    return Object.assign({ id: id, name: String(e.name || id).slice(0, NAME_MAX), style: e.style, custom: true, modified: true, palette: pal }, this.pickExtras(e));
  }

  ids() {
    const own = registry.all().map(function (s) { return s.id; });
    return own.concat(Object.keys(this.store.entries()).filter(function (k) { return ID_RE.test(k); }));
  }

  all() {
    const self = this;
    return this.ids().map(function (id) { return self.resolve(id); }).filter(Boolean);
  }

  version(t) {
    if (!t.modified) return '';
    const s = JSON.stringify([t.style, t.palette, t.font || null, t.background || null, t.gradient || null]);
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  tabletIds() {
    const self = this;
    return this.store.tablet().filter(function (id, i, a) { return id !== DEFAULT_ID && a.indexOf(id) === i && self.resolve(id); }).slice(0, MAX_TABLET);
  }

  setTablet(ids) {
    if (!Array.isArray(ids)) throw bad('Serve una lista di temi');
    const self = this;
    const clean = ids.map(String).filter(function (id, i, a) { return id !== DEFAULT_ID && a.indexOf(id) === i; });
    clean.forEach(function (id) { if (!self.resolve(id)) throw bad('Tema sconosciuto: ' + id); });
    if (clean.length > MAX_TABLET) throw bad('Sul tablet al massimo ' + MAX_TABLET + ' temi oltre al predefinito');
    this.store.write(this.store.entries(), clean);
    return clean;
  }

  forTablet() {
    const self = this;
    const ids = [DEFAULT_ID].concat(this.tabletIds());
    return ids.map(function (id) { return self.resolve(id); }).filter(Boolean).map(function (t) {
      return { id: t.id, name: t.name, style: t.style, custom: t.custom, v: self.version(t), sw: [t.palette.bg, t.palette.surface, t.palette.accent] };
    });
  }

  stamp() { return this.store.stamp(); }

  summary(t) {
    return {
      id: t.id, name: t.name, style: t.style, custom: t.custom, modified: t.modified, palette: t.palette,
      font: t.font ? { id: t.font.id, name: t.font.name || '' } : null,
      background: t.background ? { opacity: t.background.opacity } : null,
      gradient: t.gradient || null
    };
  }

  forControl() {
    const self = this;
    return {
      themes: this.all().map(function (t) { return self.summary(t); }),
      styles: registry.all().map(function (s) { return s.info(); }),
      presets: presets.all(),
      tokens: palette.TOKENS,
      tablet: this.tabletIds(),
      defaultId: DEFAULT_ID,
      maxTablet: MAX_TABLET
    };
  }

  full(id) {
    const t = this.resolve(id);
    if (!t) throw bad('Tema sconosciuto: ' + id);
    return this.extras.inline(id, t);
  }

  urlsFor(t) {
    const urls = {};
    if (t.font && t.font.file) urls.font = '/theme-assets/' + t.id + '/' + t.font.file;
    if (t.background && t.background.image) urls.background = '/theme-assets/' + t.id + '/' + t.background.image;
    return urls;
  }

  cssFor(id) {
    const t = this.resolve(id);
    if (!t || !t.modified) return '';
    const key = id + '|' + this.version(t) + '|' + this.css.stamp();
    if (this.cssCache[id] && this.cssCache[id].key === key) return this.cssCache[id].css;
    const css = this.css.generate(t, this.urlsFor(t));
    this.cssCache[id] = { key: key, css: css };
    return css;
  }

  asset(id, name) {
    const buf = this.assets.read(id, name);
    return buf ? { data: buf, mime: Magic.mimeOf(name) } : null;
  }

  newId(name) {
    const base = 'u-' + (String(name || 'tema').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'tema');
    const entries = this.store.entries();
    let id = base, n = 2;
    while (entries[id]) id = base + '-' + (n++);
    return id;
  }

  save(input) {
    input = input || {};
    const pal = palette.clean(input.palette);
    if (!pal) throw bad('Palette non valida: servono ' + palette.IDS.length + ' colori #rrggbb');
    const entries = Object.assign({}, this.store.entries());
    let id = String(input.id || '');
    const style = registry.get(id);
    if (style) {
      const extras = this.extras.prepare(id, input);
      if (palette.same(pal, style.palette()) && !this.hasExtras(extras)) { delete entries[id]; this.assets.remove(id); }
      else entries[id] = Object.assign({ palette: pal }, this.pickExtras(extras));
    } else {
      const name = String(input.name || '').trim().slice(0, NAME_MAX);
      if (!name) throw bad('Dai un nome al tema');
      if (!registry.has(input.style)) throw bad('Stile sconosciuto: ' + input.style);
      if (!id || !entries[id]) id = this.newId(name);
      if (!ID_RE.test(id)) throw bad('Id del tema non valido');
      const extras = this.extras.prepare(id, input);
      entries[id] = Object.assign({ name: name, style: input.style, palette: pal }, this.pickExtras(extras));
    }
    this.store.write(entries);
    return { id: id, theme: this.resolve(id) };
  }

  draftCss(style, pal) {
    const p = palette.clean(pal);
    if (!p) throw bad('Palette non valida: servono ' + palette.IDS.length + ' colori #rrggbb');
    if (!registry.has(style)) throw bad('Stile sconosciuto: ' + style);
    return this.css.generate({ style: style, palette: p }, {});
  }

  exportTheme(id) {
    const t = this.resolve(id);
    if (!t) throw bad('Tema sconosciuto: ' + id);
    return { vibeDeckTheme: 1, name: t.name, style: t.style, palette: t.palette };
  }

  importTheme(obj) {
    if (!obj || obj.vibeDeckTheme !== 1) throw bad('Non è un tema di Vibe Deck (manca "vibeDeckTheme": 1)');
    return this.save({ name: obj.name, style: obj.style, palette: obj.palette });
  }

  reset(id) {
    const entries = Object.assign({}, this.store.entries());
    if (!entries[id]) return { id: id, removed: false };
    delete entries[id];
    this.assets.remove(id);
    this.store.write(entries, this.store.tablet().filter(function (x) { return x !== id || !ID_RE.test(id); }));
    return { id: id, removed: true };
  }
}

module.exports = { ThemeService: ThemeService, CssGenerator: CssGenerator, DEFAULT_ID: DEFAULT_ID, MAX_TABLET: MAX_TABLET };
