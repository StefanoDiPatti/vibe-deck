'use strict';
const palette = require('./palette');
const rules = require('./rules');
const color = require('./color');
const fonts = require('./fonts');

const ANGLES = { down: ['top', 'to bottom'], right: ['left', 'to right'], diagonal: ['top left', 'to bottom right'], up: ['bottom', 'to top'] };

class ThemeEngine {
  constructor(sources) {
    this.base = sources.baseCss;
    this.classic = sources.classic;
    this.styles = sources.styles;
  }

  recolor(css, from, to) {
    const rc = new palette.PaletteRecolorer(from, to);
    return rules.mapRules(css, function (role, c) { return rc.color(c, role); }, true);
  }

  rgba(hex, alpha) {
    const c = color.parse(hex).rgb;
    return 'rgba(' + c.join(', ') + ', ' + alpha + ')';
  }

  fontFamily(theme, fileUrl) {
    const f = theme.font;
    if (!f || !f.id || f.id === 'default') return { face: '', stack: '' };
    if (f.id === fonts.CUSTOM_ID) {
      if (!f.file || !fileUrl) return { face: '', stack: '' };
      const name = 'VDTheme';
      const ext = /\.([a-z0-9]+)$/i.exec(f.file);
      const fmt = { woff: 'woff', woff2: 'woff2', ttf: 'truetype', otf: 'opentype' }[ext ? ext[1].toLowerCase() : ''] || 'truetype';
      return { face: '@font-face { font-family: "' + name + '"; src: url("' + fileUrl + '") format("' + fmt + '"); font-weight: normal; font-style: normal; }', stack: '"' + name + '", ' + fonts.FALLBACK };
    }
    const known = fonts.find(f.id);
    return { face: '', stack: known ? known.stack : '' };
  }

  extras(theme, urls) {
    urls = urls || {};
    const p = theme.palette;
    const out = [];
    const font = this.fontFamily(theme, urls.font);
    if (font.face) out.push(font.face);
    if (font.stack) out.push('body, input, textarea, select, button { font-family: ' + font.stack + '; }');
    const g = theme.gradient;
    const bgImage = theme.background && theme.background.image && urls.background ? theme.background : null;
    if (g && color.isHex(g.to)) {
      const dir = ANGLES[g.angle] || ANGLES.down;
      const stop = Math.max(10, Math.min(100, parseInt(g.amount, 10) || 100)) + '%';
      out.push('body { background-image: -webkit-linear-gradient(' + dir[0] + ', ' + p.bg + ' 0%, ' + g.to + ' ' + stop + '); background-image: linear-gradient(' + dir[1] + ', ' + p.bg + ' 0%, ' + g.to + ' ' + stop + '); }');
    }
    if (bgImage) {
      const op = Math.max(0, Math.min(100, parseInt(bgImage.opacity, 10)));
      const fit = bgImage.size === 'contain' ? 'contain' : 'cover';
      out.push('body:before { content: ""; position: absolute; left: 0; top: 0; right: 0; bottom: 0; z-index: 0; pointer-events: none; background: url("' + urls.background + '") center center no-repeat; -webkit-background-size: ' + fit + '; background-size: ' + fit + '; opacity: ' + ((isNaN(op) ? 60 : op) / 100) + '; }');
    }
    if (bgImage) {
      const pn = parseInt(bgImage.panels, 10);
      const a = isNaN(pn) ? 1 : Math.max(0, Math.min(100, pn)) / 100;
      if (a < 1) out.push('.tile { background: ' + this.rgba(p.surface, a) + '; }\n.tile.btn { background-color: ' + this.rgba(p.raised, a) + '; }');
    }
    if (g || bgImage) out.push('#topbar, #tabs { background: ' + this.rgba(p.bg, 0.8) + '; }');
    return out.join('\n');
  }

  generate(theme, options) {
    options = options || {};
    const style = this.styles[theme.style] || this.styles.classic;
    const parts = [this.recolor(this.base, this.classic, theme.palette)];
    if (style.id !== 'classic' && style.extraCss) parts.push(this.recolor(style.extraCss, style.palette, theme.palette));
    const self = this;
    (options.extraCss || []).forEach(function (css) { if (css) parts.push(self.recolor(css, self.classic, theme.palette)); });
    parts.push(this.extras(theme, options.urls));
    return parts.filter(Boolean).join('\n') + '\n';
  }
}

module.exports = { ThemeEngine: ThemeEngine, ANGLES: ANGLES };
