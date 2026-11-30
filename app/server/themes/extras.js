'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const paths = require('../paths');
const color = require('./color');
const fonts = require('./fonts');
const { ANGLES } = require('./engine');

const LIMITS = { font: 250 * 1024, image: 400 * 1024 };
const NAME_RE = /^(font|bg)-[a-f0-9]{8}\.(woff2?|ttf|otf|jpg|png|gif|webp)$/;
const DATA_RE = /^data:[a-z0-9.+\/-]+;base64,([A-Za-z0-9+\/]+=*)$/;
const NAME_MAX = 40;

function bad(msg) { return Object.assign(new Error(msg), { code: 'BAD_REQUEST' }); }

class Magic {
  static detect(buf) {
    const h = buf.slice(0, 12);
    const s4 = h.toString('latin1', 0, 4);
    if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return { kind: 'image', ext: 'jpg', mime: 'image/jpeg' };
    if (h[0] === 0x89 && s4.slice(1) === 'PNG') return { kind: 'image', ext: 'png', mime: 'image/png' };
    if (s4 === 'GIF8') return { kind: 'image', ext: 'gif', mime: 'image/gif' };
    if (s4 === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP') return { kind: 'image', ext: 'webp', mime: 'image/webp' };
    if (s4 === 'wOFF') return { kind: 'font', ext: 'woff', mime: 'font/woff' };
    if (s4 === 'wOF2') return { kind: 'font', ext: 'woff2', mime: 'font/woff2' };
    if (s4 === 'OTTO') return { kind: 'font', ext: 'otf', mime: 'font/otf' };
    if ((h[0] === 0 && h[1] === 1 && h[2] === 0 && h[3] === 0) || s4 === 'true') return { kind: 'font', ext: 'ttf', mime: 'font/ttf' };
    return null;
  }

  static mimeOf(name) {
    const ext = /\.([a-z0-9]+)$/.exec(name);
    return { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', woff: 'font/woff', woff2: 'font/woff2', otf: 'font/otf', ttf: 'font/ttf' }[ext ? ext[1] : ''] || 'application/octet-stream';
  }
}

class AssetStore {
  constructor(root) { this.root = root || path.join(paths.DATA_DIR, 'themes'); }

  dir(id) { return path.join(this.root, id); }
  file(id, name) { return NAME_RE.test(name) ? path.join(this.dir(id), name) : null; }

  write(id, name, buf) {
    fs.mkdirSync(this.dir(id), { recursive: true });
    fs.writeFileSync(this.file(id, name), buf);
  }

  read(id, name) {
    const f = this.file(id, name);
    try { return f ? fs.readFileSync(f) : null; } catch (e) { return null; }
  }

  exists(id, name) { const f = this.file(id, name); return !!f && fs.existsSync(f); }

  prune(id, keep) {
    let list = [];
    try { list = fs.readdirSync(this.dir(id)); } catch (e) { return; }
    list.forEach((n) => { if (keep.indexOf(n) < 0) { try { fs.unlinkSync(path.join(this.dir(id), n)); } catch (e) { return; } } });
  }

  remove(id) { try { fs.rmSync(this.dir(id), { recursive: true, force: true }); } catch (e) { return; } }
}

class ThemeExtras {
  constructor(assets) { this.assets = assets || new AssetStore(); }

  store(id, input, kind) {
    const m = DATA_RE.exec(String(input.data || ''));
    if (!m) throw bad(kind === 'font' ? 'Il font non è un file valido' : 'L\'immagine non è un file valido');
    const buf = Buffer.from(m[1], 'base64');
    const limit = kind === 'font' ? LIMITS.font : LIMITS.image;
    if (buf.length > limit) throw bad((kind === 'font' ? 'Il font' : 'L\'immagine') + ' pesa troppo (massimo ' + Math.round(limit / 1024) + ' KB)');
    const type = Magic.detect(buf);
    if (!type || type.kind !== kind) throw bad(kind === 'font' ? 'Serve un font .woff, .woff2, .ttf o .otf' : 'Serve un\'immagine .jpg, .png, .gif o .webp');
    const name = (kind === 'font' ? 'font-' : 'bg-') + crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8) + '.' + type.ext;
    this.assets.write(id, name, buf);
    return name;
  }

  font(id, f) {
    if (!f || typeof f !== 'object' || !f.id || f.id === 'default') return null;
    if (f.id !== fonts.CUSTOM_ID) {
      if (!fonts.find(f.id)) throw bad('Font sconosciuto: ' + f.id);
      return { id: f.id };
    }
    const name = String(f.name || 'Mio font').trim().slice(0, NAME_MAX) || 'Mio font';
    const file = f.data ? this.store(id, f, 'font') : String(f.file || '');
    if (!file || !this.assets.exists(id, file) || !/^font-/.test(file)) throw bad('Manca il file del font');
    return { id: fonts.CUSTOM_ID, name: name, file: file };
  }

  background(id, b) {
    if (!b || typeof b !== 'object' || (!b.data && !b.image)) return null;
    const image = b.data ? this.store(id, b, 'image') : String(b.image || '');
    if (!image || !this.assets.exists(id, image) || !/^bg-/.test(image)) throw bad('Manca l\'immagine dello sfondo');
    const op = b.opacity === undefined ? 60 : Math.round(Number(b.opacity));
    if (!isFinite(op) || op < 0 || op > 100) throw bad('L\'opacità dello sfondo va da 0 a 100');
    const panels = b.panels === undefined ? 100 : Math.round(Number(b.panels));
    if (!isFinite(panels) || panels < 0 || panels > 100) throw bad('La trasparenza dei riquadri va da 0 a 100');
    return { image: image, opacity: op, panels: panels, size: b.size === 'contain' ? 'contain' : 'cover' };
  }

  gradient(g) {
    if (!g || typeof g !== 'object' || !g.to) return null;
    if (!color.isHex(g.to)) throw bad('Il colore della sfumatura non è valido');
    const angle = ANGLES[g.angle] ? g.angle : 'down';
    const amount = g.amount === undefined ? 100 : Math.round(Number(g.amount));
    if (!isFinite(amount) || amount < 10 || amount > 100) throw bad('La sfumatura va da 10 a 100');
    return { to: g.to.toLowerCase(), angle: angle, amount: amount };
  }

  prepare(id, input) {
    const out = { font: this.font(id, input.font), background: this.background(id, input.background), gradient: this.gradient(input.gradient) };
    const keep = [];
    if (out.font && out.font.file) keep.push(out.font.file);
    if (out.background) keep.push(out.background.image);
    this.assets.prune(id, keep);
    return out;
  }

  inline(id, theme) {
    const out = Object.assign({}, theme);
    if (theme.font && theme.font.file) {
      const buf = this.assets.read(id, theme.font.file);
      out.font = Object.assign({}, theme.font, buf ? { data: 'data:' + Magic.mimeOf(theme.font.file) + ';base64,' + buf.toString('base64') } : {});
      delete out.font.file;
    }
    if (theme.background && theme.background.image) {
      const buf = this.assets.read(id, theme.background.image);
      out.background = Object.assign({}, theme.background, buf ? { data: 'data:' + Magic.mimeOf(theme.background.image) + ';base64,' + buf.toString('base64') } : {});
      delete out.background.image;
    }
    return out;
  }
}

module.exports = { ThemeExtras: ThemeExtras, AssetStore: AssetStore, Magic: Magic, LIMITS: LIMITS, NAME_RE: NAME_RE };
