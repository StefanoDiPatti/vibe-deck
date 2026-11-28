'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CSS = path.join(ROOT, 'public', 'css', 'dock.css');
const OUT = path.join(ROOT, 'public', 'css', 'themes');
const THEMES = ['material', 'neon', 'brutal'];

const rules = require('../server/themes/rules');
const ROLE = rules.ROLE, COLOR_RE = rules.COLOR_RE, norm = rules.norm, split = rules.split, parse = rules.parse, decls = rules.decls, mapRules = rules.mapRules;
function hexToRgb(h) { h = norm(h); return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }

function report() {
  const seen = {};
  parse(fs.readFileSync(CSS, 'utf8')).forEach(function (r) {
    decls(r.body).forEach(function (d) {
      const role = ROLE[d.prop];
      if (!role) return;
      (d.value.match(COLOR_RE) || []).forEach(function (c) {
        const k = role + ' ' + split(norm(c)).key;
        seen[k] = (seen[k] || 0) + 1;
      });
    });
  });
  Object.keys(seen).sort().forEach(function (k) { console.log(String(seen[k]).padStart(3) + '  ' + k); });
}

function mapColor(theme, role, c) {
  const s = split(norm(c));
  const to = (theme[role] && theme[role][s.key]) || (theme.all && theme.all[s.key]);
  if (!to) return null;
  if (s.alpha === null) return to;
  const rgb = /^#/.test(to) ? hexToRgb(to) : null;
  return rgb ? 'rgba(' + rgb.join(', ') + ', ' + s.alpha + ')' : to;
}

function themeRules(css, name) {
  const theme = require('./themes/' + name);
  return mapRules(css, function (role, c) { return mapColor(theme, role, c); });
}

function build(name) {
  return themeRules(fs.readFileSync(CSS, 'utf8'), name) + '\n\n' + require('./themes/' + name).css.trim() + '\n';
}

function buildAll() {
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
  THEMES.forEach(function (n) { fs.writeFileSync(path.join(OUT, n + '.css'), build(n)); });
}

module.exports = { build: build, themeRules: themeRules, mapRules: mapRules, mapColor: mapColor, THEMES: THEMES, parse: parse, CSS: CSS };

if (require.main === module) {
  if (process.argv.indexOf('--report') >= 0) report();
  else { buildAll(); console.log('Temi generati in public/css/themes: ' + THEMES.join(', ')); }
}
