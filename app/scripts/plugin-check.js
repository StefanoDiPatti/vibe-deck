'use strict';
const path = require('path');
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'error';
const { PluginInspector } = require('../server/plugin-inspector');

function usage() {
  console.log('Usage: npm run plugin:check -- <plugin folder> [--load] [--json] [--official]\n\n  --load  also run index.js and check what it exports (runs the plugin code)\n  --official  treat it as an official plugin of the deck (may require server internals)\n  --json  print the descriptor and the issues as JSON');
  process.exit(2);
}

function main() {
  const args = process.argv.slice(2);
  const flags = args.filter(function (a) { return /^--/.test(a); });
  const dirs = args.filter(function (a) { return !/^--/.test(a); });
  if (dirs.length !== 1) usage();
  const result = new PluginInspector(path.resolve(dirs[0]), { load: flags.indexOf('--load') >= 0, official: flags.indexOf('--official') >= 0 }).run();
  const errors = result.issues.errors().length;
  const warnings = result.issues.warnings().length;
  if (flags.indexOf('--json') >= 0) {
    console.log(JSON.stringify({ ok: errors === 0, id: result.id, descriptor: result.descriptor, issues: result.issues.items }, null, 2));
    process.exit(errors ? 1 : 0);
  }
  const d = result.descriptor;
  if (d) {
    const p = d.provides;
    console.log(d.name + ' ' + d.version + ' (' + d.id + ', ' + d.kind + ')');
    const bits = [];
    ['widgets', 'pages', 'apps', 'commands'].forEach(function (k) { if (p[k]) bits.push(p[k] + ' ' + k); });
    if (p.actions.length) bits.push('actions: ' + p.actions.join(', '));
    if (p.sources.length) bits.push('sources: ' + p.sources.join(', '));
    if (p.hooks.length) bits.push('hooks: ' + p.hooks.join(', '));
    if (p.routes) bits.push('routes');
    if (p.tabletScripts.length) bits.push('tablet scripts: ' + p.tabletScripts.join(', '));
    if (p.panelScripts.length) bits.push('panel scripts: ' + p.panelScripts.join(', '));
    console.log('  provides: ' + (bits.join('; ') || 'nothing yet'));
    const perm = [];
    if (d.permissions.exec) perm.push('runs programs');
    if (d.permissions.network) perm.push('network');
    d.permissions.http.forEach(function (h) { perm.push('reads ' + h); });
    console.log('  permissions: ' + (perm.join(', ') || 'none'));
  }
  result.issues.items.forEach(function (i) {
    console.log((i.level === 'error' ? '  ERROR   ' : i.level === 'warning' ? '  warning ' : '  info    ') + i.toString());
  });
  console.log(errors ? '\n' + errors + ' error(s), ' + warnings + ' warning(s): not ready' : '\nOK' + (warnings ? ' (' + warnings + ' warning(s))' : ''));
  process.exit(errors ? 1 : 0);
}

main();
