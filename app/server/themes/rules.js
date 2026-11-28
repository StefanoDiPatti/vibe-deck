'use strict';

const ROLE = {
  background: 'bg', 'background-color': 'bg', 'background-image': 'bg',
  color: 'fg', fill: 'fg', stroke: 'fg', 'text-shadow': 'fg',
  border: 'line', 'border-color': 'line', 'border-top': 'line', 'border-bottom': 'line', 'border-left': 'line',
  'border-right': 'line', 'border-top-color': 'line', 'border-bottom-color': 'line', 'border-left-color': 'line',
  'border-right-color': 'line', outline: 'line', 'box-shadow': 'line', '-webkit-box-shadow': 'line'
};
const COLOR_RE = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(?:,\s*[\d.]+\s*)?\)/g;

function norm(c) {
  c = c.toLowerCase().replace(/\s+/g, '');
  if (/^#[0-9a-f]{3}$/.test(c)) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
  return c;
}
function split(c) {
  const m = /^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)$/.exec(c);
  if (!m) return { key: c, alpha: null };
  return { key: 'rgb(' + m[1] + ',' + m[2] + ',' + m[3] + ')', alpha: m[4] === undefined ? null : m[4] };
}
function parse(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let i = 0;
  function block(start) {
    let depth = 0;
    for (let k = start; k < css.length; k++) {
      if (css[k] === '{') depth++;
      else if (css[k] === '}') { depth--; if (depth === 0) return k; }
    }
    return css.length;
  }
  function walk(from, to, media) {
    let k = from;
    while (k < to) {
      const open = css.indexOf('{', k);
      if (open < 0 || open >= to) break;
      const head = css.slice(k, open).trim();
      const close = block(open);
      if (/^@media/.test(head)) walk(open + 1, close, head);
      else if (!/^@/.test(head) && head) out.push({ media: media, selector: head, body: css.slice(open + 1, close) });
      k = close + 1;
    }
  }
  walk(0, css.length, null);
  return out;
}

function decls(body) {
  return body.split(';').map(function (d) {
    const c = d.indexOf(':');
    if (c < 0) return null;
    return { prop: d.slice(0, c).trim().toLowerCase(), value: d.slice(c + 1).trim() };
  }).filter(function (d) { return d && d.prop && d.value; });
}

function mapRules(css, fn, all) {
  const rules = parse(css);
  const lines = [];
  let media = null;
  rules.forEach(function (r) {
    const out = [];
    decls(r.body).forEach(function (d) {
      const role = ROLE[d.prop];
      if (!role) return;
      let changed = false, found = false;
      const v = d.value.replace(COLOR_RE, function (c) {
        found = true;
        const m = fn(role, c);
        if (m && m !== norm(c)) { changed = true; return m; }
        return c;
      });
      if (changed || (all && found)) out.push(d.prop + ': ' + v);
    });
    if (!out.length) return;
    if (r.media !== media) {
      if (media) lines.push('}');
      if (r.media) lines.push(r.media + ' {');
      media = r.media;
    }
    lines.push((media ? '  ' : '') + r.selector.replace(/\s+/g, ' ') + ' { ' + out.join('; ') + '; }');
  });
  if (media) lines.push('}');
  return lines.join('\n');
}


module.exports = { ROLE: ROLE, COLOR_RE: COLOR_RE, norm: norm, split: split, parse: parse, decls: decls, mapRules: mapRules };
