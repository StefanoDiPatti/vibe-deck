(function () {
  'use strict';
  const { esc, icon } = window.Site;
  const $ = (id) => document.getElementById(id);
  const core = window.ThemesCore;
  const REPO = 'https://github.com/StefanoDiPatti/vibe-deck-plugins';
  const DRAFT_KEY = 'vd-theme-draft';
  const AUTHOR_KEY = 'vd-author';
  const ATTACHED = '<attached';
  const NAME_MAX = 40;
  const IMAGE_MAX_W = 1280;
  const ANGLES = ['down', 'up', 'right', 'diagonal'];
  const FROM_PANEL = /[?&]from=panel\b/.test(location.search) && !!window.opener;

  let data = null;
  let toastTimer = null;

  function toast(text, kind) {
    const t = $('toast');
    t.textContent = text;
    t.className = 'show ' + (kind || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = ''; }, 3600);
  }

  function copy(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
  function slug(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30); }
  function kb(n) { return Math.round(n / 1024) + ' KB'; }
  function dataBytes(uri) { return Math.round(String(uri || '').length * 0.75); }

  class Colors {
    static hex(rgb) { return core.color.hex(rgb); }
    static rgb(h) { return core.color.parse(h).rgb; }
    static mix(a, b, t) { return Colors.hex(core.color.mix(Colors.rgb(a), Colors.rgb(b), t)); }
    static contrast(a, b) { return core.color.contrast(Colors.rgb(a), Colors.rgb(b)); }
    static isHex(v) { return core.color.isHex(v); }
  }

  class ThemeModel {
    constructor() {
      this.listeners = [];
      this.mode = 'dark';
      this.t = null;
      this.editingId = '';
    }
    static blank() {
      return { name: '', style: 'classic', palette: copy(data.classic), font: null, background: null, gradient: null };
    }
    reset() { this.t = ThemeModel.blank(); this.editingId = ''; }
    on(fn) { this.listeners.push(fn); }
    emit(kind) { this.listeners.forEach((fn) => fn(kind)); }
    id() { return this.editingId || (this.t.name ? 'u-' + (slug(this.t.name) || 'theme') : ''); }
    load(t, id) {
      this.t = { name: String(t.name || ''), style: data.styles[t.style] ? t.style : 'classic', palette: copy(t.palette) || copy(data.classic), font: copy(t.font) || null, background: copy(t.background) || null, gradient: copy(t.gradient) || null };
      this.editingId = id || '';
      this.emit('structure');
    }
    applyPreset(p) {
      const pal = this.mode === 'light' && p.light ? p.light : p.palette;
      this.t.style = data.styles[p.style] ? p.style : 'classic';
      this.t.palette = copy(pal);
      this.t.font = copy(p.font) || null;
      this.t.gradient = copy(p.gradient) || null;
      if (!this.t.name) this.t.name = p.name;
      this.emit('structure');
    }
    payload() {
      const t = this.t;
      const out = { name: t.name.trim(), style: t.style, palette: copy(t.palette) };
      if (t.font && t.font.id !== 'default') out.font = copy(t.font);
      if (t.background && t.background.data) out.background = copy(t.background);
      if (t.gradient) out.gradient = copy(t.gradient);
      return out;
    }
    problems() {
      const t = this.t, out = [];
      if (!t.name.trim()) out.push('Give the theme a name.');
      if (t.font && t.font.id === 'custom' && !t.font.data) out.push('The imported font file is missing.');
      return out;
    }
  }

  const model = new ThemeModel();

  class PresetBar {
    constructor() {
      $('tm-mode').addEventListener('click', (e) => {
        const b = e.target.closest('[data-mode]');
        if (!b) return;
        model.mode = b.dataset.mode;
        this.draw();
        mix.fillWith();
      });
      $('tm-presets').addEventListener('click', (e) => {
        const b = e.target.closest('[data-preset]');
        if (!b) return;
        const p = data.presets.find((x) => x.id === b.dataset.preset);
        if (p) model.applyPreset(p);
      });
    }
    draw() {
      [].forEach.call($('tm-mode').children, (b) => b.setAttribute('aria-pressed', String(b.dataset.mode === model.mode)));
      $('tm-presets').innerHTML = data.presets.map((p) => {
        const pal = model.mode === 'light' && p.light ? p.light : p.palette;
        return '<button type="button" class="tm-chip" data-preset="' + esc(p.id) + '" title="' + esc(p.name) + '"><span class="tm-sw"><i style="background:' + pal.bg + '"></i><i style="background:' + pal.surface + '"></i><i style="background:' + pal.accent + '"></i></span>' + esc(p.name) + '</button>';
      }).join('');
    }
  }

  class ColorEditor {
    draw() {
      $('tm-colors').innerHTML = '';
      data.tokens.forEach((tk) => {
        const row = document.createElement('div');
        row.className = 'tm-colorrow';
        row.innerHTML = '<span class="tm-color"><input type="color" data-c="' + tk.id + '" aria-label="' + esc(tk.label) + '"><input type="text" data-h="' + tk.id + '" maxlength="7" spellcheck="false" aria-label="' + esc(tk.label) + ' (hex)"></span><span class="tm-name">' + esc(tk.label) + '<small>' + esc(tk.hint) + '</small></span>';
        $('tm-colors').appendChild(row);
      });
      this.sync();
    }
    sync() {
      data.tokens.forEach((tk) => {
        const v = model.t.palette[tk.id];
        const c = document.querySelector('[data-c="' + tk.id + '"]'), h = document.querySelector('[data-h="' + tk.id + '"]');
        if (c) c.value = v;
        if (h && document.activeElement !== h) h.value = v;
      });
      this.checks();
    }
    checks() {
      const p = model.t.palette, list = [];
      if (Colors.contrast(p.bg, p.text) < 4.5) list.push('Text is hard to read on the background (contrast ' + Colors.contrast(p.bg, p.text).toFixed(1) + ', better 4.5 or more).');
      if (Colors.contrast(p.surface, p.text) < 4.5) list.push('Text is hard to read on the tiles.');
      if (Colors.contrast(p.bg, p.accent) < 2.5) list.push('The accent color almost disappears on the background.');
      $('tm-checks').innerHTML = list.map((t) => '<p>' + esc(t) + '</p>').join('');
    }
    bind() {
      $('tm-colors').addEventListener('input', (e) => {
        const c = e.target.dataset.c, h = e.target.dataset.h;
        if (c) { model.t.palette[c] = e.target.value; mix.drop(); model.emit('palette'); }
        else if (h && Colors.isHex(e.target.value)) { model.t.palette[h] = e.target.value.toLowerCase(); mix.drop(); model.emit('palette'); }
      });
    }
  }

  class MixTool {
    constructor() { this.base = null; }
    other() {
      const id = $('tm-mix-with').value;
      const p = data.palettes.find((x) => x.id === id);
      return p ? (model.mode === 'light' ? p.light : p.dark) : null;
    }
    fillWith() {
      const keep = $('tm-mix-with').value;
      $('tm-mix-with').innerHTML = '<option value="">Choose a palette…</option>' + data.palettes.map((p) => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('');
      $('tm-mix-with').value = keep;
      this.strip();
    }
    drop() { this.base = null; $('tm-mix-keep').disabled = true; $('tm-mix-undo').disabled = true; $('tm-mix-amount').value = 0; $('tm-mix-pct').textContent = '0%'; this.strip(); }
    apply() {
      const other = this.other();
      const amount = Number($('tm-mix-amount').value) / 100;
      $('tm-mix-pct').textContent = Math.round(amount * 100) + '%';
      if (!other) { this.strip(); return; }
      if (!this.base) this.base = copy(model.t.palette);
      const out = {};
      data.tokens.forEach((tk) => { out[tk.id] = Colors.mix(this.base[tk.id], other[tk.id], amount); });
      model.t.palette = out;
      $('tm-mix-keep').disabled = amount === 0;
      $('tm-mix-undo').disabled = false;
      model.emit('mix');
    }
    strip() {
      const other = this.other();
      const from = this.base || model.t.palette;
      const html = data.tokens.map((tk) => '<i style="background:' + (other ? Colors.mix(from[tk.id], other[tk.id], 0.5) : model.t.palette[tk.id]) + '"></i>').join('');
      $('tm-mix-strip').innerHTML = html;
      $('tm-mix-strip').title = other ? 'Halfway between your colors and the chosen palette' : 'Your colors';
    }
    bind() {
      $('tm-mix-with').addEventListener('change', () => { this.base = null; $('tm-mix-amount').value = 0; this.apply(); gradient.picks(); });
      $('tm-mix-amount').addEventListener('input', () => this.apply());
      $('tm-mix-keep').addEventListener('click', () => { this.drop(); toast('Mix kept', 'ok'); });
      $('tm-mix-undo').addEventListener('click', () => { if (!this.base) return; model.t.palette = this.base; this.drop(); model.emit('palette'); });
    }
  }

  class GradientEditor {
    read() {
      const g = model.t.gradient;
      $('tm-grad-on').checked = !!g;
      $('tm-grad').hidden = !g;
      if (!g) return;
      $('tm-grad-to').value = g.to;
      if (document.activeElement !== $('tm-grad-hex')) $('tm-grad-hex').value = g.to;
      $('tm-grad-angle').value = ANGLES.indexOf(g.angle) >= 0 ? g.angle : 'down';
      $('tm-grad-amount').value = g.amount || 100;
      $('tm-grad-pct').textContent = (g.amount || 100) + '%';
      this.picks();
    }
    picks() {
      const src = mix.other() || model.t.palette;
      $('tm-grad-picks').innerHTML = data.tokens.map((tk) => '<button type="button" data-pick="' + src[tk.id] + '" title="' + esc(tk.label) + '" style="background:' + src[tk.id] + '"></button>').join('');
    }
    set(patch) {
      model.t.gradient = Object.assign({ to: Colors.mix(model.t.palette.bg, model.t.palette.accent, 0.35), angle: 'down', amount: 100 }, model.t.gradient || {}, patch);
      model.emit('gradient');
    }
    bind() {
      $('tm-grad-on').addEventListener('change', (e) => {
        if (e.target.checked) this.set({});
        else { model.t.gradient = null; model.emit('gradient'); }
      });
      $('tm-grad-to').addEventListener('input', (e) => this.set({ to: e.target.value }));
      $('tm-grad-hex').addEventListener('input', (e) => { if (Colors.isHex(e.target.value)) this.set({ to: e.target.value.toLowerCase() }); });
      $('tm-grad-angle').addEventListener('change', (e) => this.set({ angle: e.target.value }));
      $('tm-grad-amount').addEventListener('input', (e) => this.set({ amount: Number(e.target.value) }));
      $('tm-grad-picks').addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) this.set({ to: b.dataset.pick }); });
    }
  }

  class FontEditor {
    constructor() { this.style = null; }
    draw() {
      const f = model.t.font;
      const opts = data.fonts.map((x) => '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>');
      if (f && f.id === 'custom') opts.push('<option value="custom">Imported: ' + esc(f.name || 'my font') + '</option>');
      $('tm-font').innerHTML = opts.join('');
      $('tm-font').value = f ? f.id : 'default';
      $('tm-font-remove').hidden = !(f && f.id === 'custom');
      this.sample();
    }
    stack() {
      const f = model.t.font;
      if (!f || f.id === 'default') return '';
      if (f.id === 'custom') return f.data ? '"VDSample", Roboto, sans-serif' : '';
      const x = data.fonts.find((y) => y.id === f.id);
      return x ? x.stack : '';
    }
    sample() {
      const f = model.t.font;
      if (!this.style) { this.style = document.createElement('style'); document.head.appendChild(this.style); }
      this.style.textContent = f && f.id === 'custom' && f.data ? '@font-face { font-family: "VDSample"; src: url("' + f.data + '"); }' : '';
      $('tm-font-sample').style.fontFamily = this.stack() || '';
      $('tm-font-note').textContent = f && f.id === 'custom' && f.data ? 'Imported font: ' + kb(dataBytes(f.data)) + (/^data:font\/woff2/.test(f.data) ? '. WOFF2 does not work on Android 4: use .woff or .ttf for old tablets.' : '.') : '';
    }
    async load(file) {
      if (!file) return;
      const okExt = /\.(woff2?|ttf|otf)$/i.test(file.name);
      if (!okExt) { toast('Choose a .woff, .woff2, .ttf or .otf file', 'err'); return; }
      if (file.size > data.limits.font) { toast('The font is too big (maximum ' + kb(data.limits.font) + ')', 'err'); return; }
      const mime = { woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf' }[file.name.split('.').pop().toLowerCase()];
      const uri = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^data:[^;]*;/, 'data:' + mime + ';')); r.onerror = rej; r.readAsDataURL(file); });
      model.t.font = { id: 'custom', name: file.name.replace(/\.[^.]+$/, '').slice(0, NAME_MAX), data: uri };
      model.emit('structure');
    }
    bind() {
      $('tm-font').addEventListener('change', (e) => {
        const id = e.target.value;
        if (id === 'custom') return;
        model.t.font = id === 'default' ? null : { id: id };
        model.emit('structure');
      });
      $('tm-font-file').addEventListener('change', (e) => { this.load(e.target.files[0]).catch(() => toast('Could not read the font', 'err')); e.target.value = ''; });
      $('tm-font-remove').addEventListener('click', () => { model.t.font = null; model.emit('structure'); });
    }
  }

  class ImageShrinker {
    static load(file) {
      return new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => { const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error('bad image')); img.src = r.result; };
        r.onerror = rej;
        r.readAsDataURL(file);
      });
    }
    static async shrink(file, maxBytes) {
      const img = await ImageShrinker.load(file);
      let w = img.naturalWidth, h = img.naturalHeight;
      if (w > IMAGE_MAX_W) { h = Math.round(h * IMAGE_MAX_W / w); w = IMAGE_MAX_W; }
      for (let scale = 1; scale > 0.2; scale *= 0.8) {
        const cw = Math.max(64, Math.round(w * scale)), ch = Math.max(64, Math.round(h * scale));
        const cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        const g = cv.getContext('2d');
        g.fillStyle = '#000';
        g.fillRect(0, 0, cw, ch);
        g.drawImage(img, 0, 0, cw, ch);
        for (let q = 0.85; q >= 0.4; q -= 0.15) {
          const uri = cv.toDataURL('image/jpeg', q);
          if (dataBytes(uri) <= maxBytes) return uri;
        }
      }
      throw new Error('too big');
    }
  }

  class BackgroundGallery {
    constructor() {
      this.items = [
        { id: 'aurora', name: 'Aurora', draw: (c, w, h, p) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, p.bg); g.addColorStop(0.5, p.accent); g.addColorStop(1, p.ok); c.fillStyle = g; c.fillRect(0, 0, w, h); this.glow(c, w * 0.2, h * 0.8, w * 0.5, p.accent); this.glow(c, w * 0.85, h * 0.2, w * 0.45, p.ok); } },
        { id: 'grid', name: 'Grid', draw: (c, w, h, p) => { c.fillStyle = p.bg; c.fillRect(0, 0, w, h); c.strokeStyle = p.line; c.lineWidth = 1; for (let x = 0; x <= w; x += 40) { c.beginPath(); c.moveTo(x + 0.5, 0); c.lineTo(x + 0.5, h); c.stroke(); } for (let y = 0; y <= h; y += 40) { c.beginPath(); c.moveTo(0, y + 0.5); c.lineTo(w, y + 0.5); c.stroke(); } this.glow(c, w / 2, h / 2, w * 0.45, p.accent); } },
        { id: 'dots', name: 'Dots', draw: (c, w, h, p) => { c.fillStyle = p.bg; c.fillRect(0, 0, w, h); c.fillStyle = p.muted; for (let y = 20; y < h; y += 32) for (let x = 20 + ((y / 32) % 2) * 16; x < w; x += 32) { c.beginPath(); c.arc(x, y, 2.2, 0, 6.3); c.fill(); } } },
        { id: 'waves', name: 'Waves', draw: (c, w, h, p) => { c.fillStyle = p.bg; c.fillRect(0, 0, w, h); const cols = [p.accent, p.ok, p.warn]; for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 16) c.lineTo(x, h * (0.45 + k * 0.1) + Math.sin(x / 140 + k) * 38); c.lineTo(w, h); c.closePath(); c.globalAlpha = 0.28; c.fillStyle = cols[k % 3]; c.fill(); } c.globalAlpha = 1; } },
        { id: 'dusk', name: 'Dusk', draw: (c, w, h, p) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, p.bg); g.addColorStop(0.65, p.accent); g.addColorStop(1, p.warn); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = p.bg; c.globalAlpha = 0.85; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += 20) c.lineTo(x, h * 0.82 - Math.abs(Math.sin(x / 90)) * 70 - Math.sin(x / 33) * 14); c.lineTo(w, h); c.closePath(); c.fill(); c.globalAlpha = 1; } },
        { id: 'rays', name: 'Rays', draw: (c, w, h, p) => { c.fillStyle = p.bg; c.fillRect(0, 0, w, h); c.translate(w / 2, h * 1.05); for (let a = 0; a < 24; a++) { c.rotate(Math.PI / 12); c.fillStyle = a % 2 ? p.accent : p.line; c.globalAlpha = 0.22; c.beginPath(); c.moveTo(0, 0); c.lineTo(-90, -w); c.lineTo(90, -w); c.closePath(); c.fill(); } c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); } }
      ];
    }
    glow(c, x, y, r, col) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col + 'aa'); g.addColorStop(1, col + '00'); c.fillStyle = g; c.fillRect(0, 0, c.canvas.width, c.canvas.height); }
    render(item) {
      const cv = document.createElement('canvas');
      cv.width = 1024; cv.height = 640;
      item.draw(cv.getContext('2d'), cv.width, cv.height, model.t.palette);
      return cv.toDataURL('image/jpeg', 0.82);
    }
    html() { return this.items.map((i) => '<button type="button" class="tm-chip" data-bg-pick="' + i.id + '">' + i.name + '</button>').join(''); }
    pick(id) {
      const item = this.items.filter((i) => i.id === id)[0];
      if (!item) return null;
      return this.render(item);
    }
  }
  const gallery = new BackgroundGallery();

  class BackgroundEditor {
    read() {
      const b = model.t.background;
      $('tm-bg-remove').hidden = !b;
      $('tm-bg-thumb').hidden = !b;
      if (!b) return;
      $('tm-bg-thumb').style.backgroundImage = 'url("' + b.data + '")';
      $('tm-bg-thumb').style.backgroundSize = b.size === 'contain' ? 'contain' : 'cover';
      $('tm-bg-thumb').style.opacity = String(Math.max(0.15, (b.opacity === undefined ? 60 : b.opacity) / 100));
      $('tm-bg-opacity').value = b.opacity === undefined ? 60 : b.opacity;
      $('tm-bg-pct').textContent = (b.opacity === undefined ? 60 : b.opacity) + '%';
      const pn = b.panels === undefined ? 100 : b.panels;
      $('tm-bg-panels').value = pn;
      $('tm-bg-panels-pct').textContent = pn + '%';
      $('tm-bg-size').value = b.size === 'contain' ? 'contain' : 'cover';
    }
    set(patch) {
      if (!model.t.background) return;
      Object.assign(model.t.background, patch);
      model.emit('background');
    }
    async load(file) {
      if (!file) return;
      if (!/^image\//.test(file.type)) { toast('Choose an image file', 'err'); return; }
      try {
        const uri = await ImageShrinker.shrink(file, data.limits.image - 20 * 1024);
        model.t.background = { data: uri, opacity: model.t.background ? model.t.background.opacity : 60, panels: model.t.background && model.t.background.panels !== undefined ? model.t.background.panels : 100, size: 'cover' };
        model.emit('structure');
        toast('Image ready: ' + kb(dataBytes(uri)), 'ok');
      } catch (e) { toast('Could not use this image', 'err'); }
    }
    bind() {
      $('tm-bg-gallery').innerHTML = gallery.html();
      $('tm-bg-gallery').addEventListener('click', (e) => {
        const b = e.target.closest('[data-bg-pick]');
        if (!b) return;
        const uri = gallery.pick(b.dataset.bgPick);
        const old = model.t.background;
        model.t.background = { data: uri, opacity: old ? old.opacity : 60, panels: old && old.panels !== undefined ? old.panels : 100, size: 'cover' };
        model.emit('structure');
      });
      $('tm-bg-file').addEventListener('change', (e) => { this.load(e.target.files[0]); e.target.value = ''; });
      $('tm-bg-opacity').addEventListener('input', (e) => this.set({ opacity: Number(e.target.value) }));
      $('tm-bg-panels').addEventListener('input', (e) => this.set({ panels: Number(e.target.value) }));
      $('tm-bg-size').addEventListener('change', (e) => this.set({ size: e.target.value }));
      $('tm-bg-remove').addEventListener('click', () => { model.t.background = null; model.emit('structure'); });
    }
  }

  class JsonEditor {
    text() {
      const t = copy(model.payload());
      if (!t.name) t.name = '';
      if (t.font && t.font.data) t.font.data = ATTACHED + ' ' + kb(dataBytes(model.t.font.data)) + '>';
      if (t.background && t.background.data) t.background.data = ATTACHED + ' ' + kb(dataBytes(model.t.background.data)) + '>';
      return JSON.stringify(t, null, 2);
    }
    draw(force) {
      const ta = $('tm-json');
      if (force || document.activeElement !== ta) ta.value = this.text();
    }
    parse() {
      let o;
      try { o = JSON.parse($('tm-json').value); } catch (e) { throw new Error('Not valid JSON: ' + e.message); }
      if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('The theme must be an object');
      if (!data.styles[o.style]) throw new Error('"style" must be one of ' + Object.keys(data.styles).join(', '));
      if (!o.palette || data.tokens.some((tk) => !Colors.isHex(o.palette[tk.id]))) throw new Error('"palette" needs the 10 colors as #rrggbb: ' + data.tokens.map((tk) => tk.id).join(', '));
      const out = { name: String(o.name || '').slice(0, NAME_MAX), style: o.style, palette: {}, font: null, background: null, gradient: null };
      data.tokens.forEach((tk) => { out.palette[tk.id] = o.palette[tk.id].toLowerCase(); });
      if (o.font) {
        if (o.font.id !== 'custom' && !data.fonts.some((f) => f.id === o.font.id)) throw new Error('Unknown font "' + o.font.id + '"');
        out.font = o.font.id === 'default' ? null : { id: o.font.id };
        if (o.font.id === 'custom') {
          const keep = model.t.font && model.t.font.id === 'custom' ? model.t.font.data : '';
          const uri = String(o.font.data || '').indexOf(ATTACHED) === 0 ? keep : String(o.font.data || '');
          if (!/^data:font\/[a-z0-9]+;base64,/.test(uri)) throw new Error('The imported font has no file: keep the "<attached…>" text or import it again');
          out.font = { id: 'custom', name: String(o.font.name || 'My font').slice(0, NAME_MAX), data: uri };
        }
      }
      if (o.background) {
        const keep = model.t.background ? model.t.background.data : '';
        const uri = String(o.background.data || '').indexOf(ATTACHED) === 0 ? keep : String(o.background.data || '');
        if (!/^data:image\/[a-z0-9.+-]+;base64,/.test(uri)) throw new Error('The background has no image: keep the "<attached…>" text or choose an image again');
        const op = o.background.opacity === undefined ? 60 : Number(o.background.opacity);
        if (!(op >= 0 && op <= 100)) throw new Error('"background.opacity" goes from 0 to 100');
        const pn = o.background.panels === undefined ? 100 : Number(o.background.panels);
        if (!(pn >= 0 && pn <= 100)) throw new Error('"background.panels" goes from 0 to 100');
        out.background = { data: uri, opacity: Math.round(op), panels: Math.round(pn), size: o.background.size === 'contain' ? 'contain' : 'cover' };
      }
      if (o.gradient) {
        if (!Colors.isHex(o.gradient.to)) throw new Error('"gradient.to" must be #rrggbb');
        out.gradient = { to: o.gradient.to.toLowerCase(), angle: ANGLES.indexOf(o.gradient.angle) >= 0 ? o.gradient.angle : 'down', amount: Math.max(10, Math.min(100, Math.round(Number(o.gradient.amount) || 100))) };
      }
      return out;
    }
    bind() {
      $('tm-json-apply').addEventListener('click', () => {
        try {
          const t = this.parse();
          model.t = t;
          $('tm-json-msg').textContent = 'Applied.';
          mix.drop();
          model.emit('structure');
        } catch (e) { $('tm-json-msg').textContent = e.message; }
      });
    }
  }

  class TabletPreview {
    constructor() {
      this.frame = $('tm-frame');
      this.box = $('tm-frame-box');
      this.device = 'tablet';
      this.ready = false;
      this.timer = null;
      this.wait = null;
      this.sizes = { tablet: [1280, 800], phone: [800, 360] };
      this.engine = new core.engine.ThemeEngine({ baseCss: data.baseCss, classic: data.classic, styles: data.styles });
      this.frame.src = 'demo/index.html?preview=theme';
      this.watch();
      window.addEventListener('resize', () => this.fit());
      $('tm-dev').addEventListener('click', (e) => {
        const b = e.target.closest('[data-dev]');
        if (!b) return;
        this.device = b.dataset.dev;
        [].forEach.call($('tm-dev').children, (x) => x.setAttribute('aria-pressed', String(x === b)));
        this.fit();
      });
      this.fit();
    }
    win() { try { return this.frame.contentWindow; } catch (e) { return null; } }
    watch() {
      clearTimeout(this.wait);
      const w = this.win();
      const boot = w && w.document && w.document.getElementById('boot');
      if (w && w.VibeTheme && /hidden/.test(boot ? boot.className : 'hidden')) { this.ready = true; this.show(); return; }
      this.wait = setTimeout(() => this.watch(), 300);
    }
    fit() {
      const s = this.sizes[this.device];
      const scale = Math.min(1, this.box.clientWidth / s[0]);
      this.frame.style.width = s[0] + 'px';
      this.frame.style.height = s[1] + 'px';
      this.frame.style.transform = 'scale(' + scale + ')';
      this.frame.style.left = Math.max(0, Math.round((this.box.clientWidth - s[0] * scale) / 2)) + 'px';
      this.box.style.height = Math.round(s[1] * scale) + 'px';
    }
    css() {
      const t = model.t;
      const ext = (/^data:font\/([a-z0-9]+)/.exec(t.font && t.font.data || '') || [0, 'ttf'])[1];
      const font = t.font && t.font.id === 'custom' && t.font.data ? { id: 'custom', file: 'font.' + ext } : (t.font && t.font.id !== 'custom' ? t.font : null);
      const bg = t.background && t.background.data ? Object.assign({}, t.background, { image: 'bg.jpg' }) : null;
      const theme = { style: t.style, palette: t.palette, font: font, background: bg, gradient: t.gradient };
      const urls = {};
      if (font && font.id === 'custom') urls.font = t.font.data;
      if (bg) urls.background = t.background.data;
      return this.engine.generate(theme, { urls: urls });
    }
    schedule() { clearTimeout(this.timer); this.timer = setTimeout(() => this.show(), 160); }
    show() {
      const w = this.win();
      if (!this.ready || !w || !w.VibeTheme) return;
      try { w.VibeTheme.preview(model.t.style, this.css()); } catch (e) { return; }
    }
  }

  class Deck {
    constructor() {
      this.pending = null;
      window.addEventListener('message', (e) => {
        const d = e.data;
        if (!d || typeof d !== 'object') return;
        if (d.type === 'vd-theme-saved') {
          if (d.id) model.editingId = d.id;
          toast('Saved in your control panel', 'ok');
          model.emit('name');
        } else if (d.type === 'vd-theme-load' && e.source === window.opener && d.theme) {
          model.load(d.theme, d.id || '');
          toast('Theme loaded from your control panel', 'ok');
        }
      });
    }
    announce() {
      if (window.opener) { try { window.opener.postMessage({ type: 'vd-theme-editor-ready' }, '*'); } catch (e) { return; } }
    }
    offer() {
      return { type: 'vd-theme-offer', id: model.editingId, theme: model.payload() };
    }
    send() {
      const problems = model.problems();
      if (problems.length) { toast(problems[0], 'err'); return; }
      const msg = this.offer();
      if (FROM_PANEL) {
        try { window.opener.postMessage(msg, '*'); toast('Sent to your control panel: confirm there', 'ok'); return; } catch (e) { toast('The control panel is closed: opening it again', 'err'); }
      }
      const win = window.open(window.Site.panelLink('theme-inbox'), '_blank');
      if (!win) { toast('Allow pop-ups to open your control panel', 'err'); return; }
      const onMsg = (e) => {
        if (e.source === win && e.data && e.data.type === 'vd-panel-ready') {
          win.postMessage(msg, '*');
          window.removeEventListener('message', onMsg);
          toast('Opening your control panel: confirm there to add the theme', 'ok');
        }
      };
      window.addEventListener('message', onMsg);
      setTimeout(() => window.removeEventListener('message', onMsg), 60000);
    }
    market() {
      const problems = model.problems();
      if (problems.length) { toast(problems[0], 'err'); return; }
      const author = $('tm-author').value.trim();
      if (!author) { toast('Write your name (or nickname) to propose it: it is shown as the author', 'err'); return; }
      const t = Object.assign({ author: author }, model.payload());
      const json = JSON.stringify(t);
      const done = () => {
        const q = new URLSearchParams({ template: 'theme.yml', title: 'Theme: ' + t.name, name: t.name, author: author });
        window.open(REPO + '/issues/new?' + q.toString(), '_blank', 'noopener');
        toast('The theme JSON is in your clipboard: paste it in the form', 'ok');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(json).then(done, () => toast('Could not copy: use the JSON box', 'err'));
      else toast('Copy the JSON from the box below and paste it in the form', 'err');
    }
  }

  let colorsUi, presetsUi, fontUi, bgUi, jsonUi, gradient, mix, preview, deck;

  function saveDraft() {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ t: model.t, id: model.editingId })); } catch (e) { return; }
  }

  function readDraft() {
    try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); return d && d.t && d.t.palette ? d : null; } catch (e) { return null; }
  }

  function refresh(kind) {
    if (kind === 'structure') {
      $('tm-name').value = model.t.name;
      $('tm-style').value = model.t.style;
      colorsUi.sync();
      fontUi.draw();
      bgUi.read();
      gradient.read();
      mix.strip();
    } else if (kind === 'palette' || kind === 'mix') {
      colorsUi.sync();
      mix.strip();
      gradient.picks();
    } else if (kind === 'gradient') gradient.read();
    else if (kind === 'background') bgUi.read();
    $('tm-title').textContent = model.t.name || 'New theme';
    $('tm-id').textContent = model.id();
    $('tm-add').textContent = model.editingId ? 'Save to my deck' : 'Add to my deck';
    const problems = model.problems();
    $('tm-state').textContent = model.editingId ? 'EDITING ' + model.editingId : 'NEW';
    $('tm-state').className = 'pill' + (model.editingId ? ' ok' : '');
    $('tm-hint').textContent = problems.length ? problems[0] : 'It opens your control panel, where you confirm and then show it on the tablet.';
    jsonUi.draw(kind === 'structure');
    preview.schedule();
    saveDraft();
  }

  async function start() {
    try {
      const res = await fetch('data/themes.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      data = await res.json();
    } catch (e) { $('tm-title').textContent = 'The editor could not load (' + e.message + ')'; return; }
    $('tm-style').innerHTML = Object.keys(data.styles).map((id) => '<option value="' + esc(id) + '">' + esc(data.styles[id].name) + '</option>').join('');
    colorsUi = new ColorEditor();
    presetsUi = new PresetBar();
    fontUi = new FontEditor();
    bgUi = new BackgroundEditor();
    jsonUi = new JsonEditor();
    gradient = new GradientEditor();
    mix = new MixTool();
    model.reset();
    colorsUi.draw();
    presetsUi.draw();
    mix.fillWith();
    colorsUi.bind(); fontUi.bind(); bgUi.bind(); jsonUi.bind(); gradient.bind(); mix.bind();
    preview = new TabletPreview();
    deck = new Deck();
    model.on(refresh);
    $('tm-name').addEventListener('input', (e) => { model.t.name = e.target.value; model.emit('name'); });
    $('tm-style').addEventListener('change', (e) => { model.t.style = e.target.value; model.emit('style'); });
    $('tm-add').addEventListener('click', () => (FROM_PANEL || model.problems().length ? deck.send() : window.Site.withDeck(() => deck.send())));
    $('tm-market').addEventListener('click', () => deck.market());
    $('tm-new').addEventListener('click', () => { if (!window.confirm('Start a new theme? The current one is lost.')) return; model.reset(); mix.drop(); model.emit('structure'); });
    $('tm-author').value = (function () { try { return localStorage.getItem(AUTHOR_KEY) || ''; } catch (e) { return ''; } })();
    $('tm-author').addEventListener('input', () => { try { localStorage.setItem(AUTHOR_KEY, $('tm-author').value.trim()); } catch (e) { return; } });
    window.Site.deckSetting($('tm-panel'));
    const draft = readDraft();
    if (FROM_PANEL) deck.announce();
    else if (draft) model.load(draft.t, draft.id);
    else model.emit('structure');
    if (FROM_PANEL && !model.t.name) model.emit('structure');
  }

  window.ThemeEditor = { model: model, state: () => ({ css: preview && preview.css() }) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
