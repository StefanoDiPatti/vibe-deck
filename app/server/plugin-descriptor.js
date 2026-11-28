const fs = require('fs');
const path = require('path');
const { IssueFactory, IssueList } = require('./plugin-issues');

const MODULE_SHAPE = {
  description: 'string',
  actions: 'object',
  routes: 'function',
  publicRoutes: 'function',
  control: 'object',
  sources: 'object',
  hooks: 'object'
};
const CONTROL_SHAPE = { info: 'function', prepare: 'function', routes: 'function' };
const HOOKS = ['apps', 'launch', 'stamp', 'start', 'stop', 'homeWidgets'];
const ACTION_KEY_RE = /^[a-z0-9][a-z0-9_-]*$/;

function kind(v) { return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v; }

class ModuleShape {
  constructor(plugin, mod) { this.plugin = plugin; this.mod = mod; this.issues = []; }

  bad(text, level) { this.issues.push(IssueFactory.fromShape(this.plugin, text, level)); }

  check() {
    const m = this.mod;
    if (!m || typeof m !== 'object' || Array.isArray(m)) {
      this.bad('index.js must export an object (module.exports = { actions, routes, ... })', 'error');
      return this.issues;
    }
    Object.keys(m).forEach((k) => {
      if (!MODULE_SHAPE[k]) { this.bad('unknown export "' + k + '" (known: ' + Object.keys(MODULE_SHAPE).join(', ') + ')'); return; }
      if (kind(m[k]) !== MODULE_SHAPE[k]) this.bad('"' + k + '" must be a ' + MODULE_SHAPE[k] + ' (it is ' + kind(m[k]) + ')', 'error');
    });
    this.actions();
    this.control();
    this.sources();
    this.hooks();
    return this.issues;
  }

  actions() {
    const a = this.mod.actions;
    if (!a || typeof a !== 'object') return;
    Object.keys(a).forEach((key) => {
      const e = a[key];
      const run = typeof e === 'function' ? e : e && typeof e.run === 'function' ? e.run : null;
      if (!ACTION_KEY_RE.test(key)) this.bad('action "' + key + '" has an invalid name (lowercase letters, numbers, - and _)', 'error');
      else if (!run) this.bad('action "' + key + '" must be a function or { run, label, params }', 'error');
    });
  }

  control() {
    const c = this.mod.control;
    if (!c || typeof c !== 'object') return;
    Object.keys(c).forEach((k) => {
      if (!CONTROL_SHAPE[k]) this.bad('unknown control export "' + k + '" (known: ' + Object.keys(CONTROL_SHAPE).join(', ') + ')');
      else if (kind(c[k]) !== CONTROL_SHAPE[k]) this.bad('control.' + k + ' must be a function', 'error');
    });
  }

  sources() {
    const s = this.mod.sources;
    if (!s || typeof s !== 'object') return;
    Object.keys(s).forEach((k) => {
      const e = s[k];
      if (typeof e !== 'function' && !(e && typeof e === 'object' && typeof e.read === 'function')) this.bad('source "' + k + '" must be a function or { read, label, fields }', 'error');
    });
  }

  hooks() {
    const h = this.mod.hooks;
    if (!h || typeof h !== 'object') return;
    Object.keys(h).forEach((k) => {
      if (HOOKS.indexOf(k) < 0) this.bad('unknown hook "' + k + '" (known: ' + HOOKS.join(', ') + ')');
      else if (typeof h[k] !== 'function') this.bad('hook "' + k + '" must be a function', 'error');
    });
  }
}

function listJson(dir, sub) {
  try { return fs.readdirSync(path.join(dir, sub)).filter(function (f) { return /\.json$/i.test(f); }); } catch (e) { return []; }
}
function listFiles(dir, sub, re) {
  try { return fs.readdirSync(path.join(dir, sub)).filter(function (f) { return re.test(f); }); } catch (e) { return []; }
}

class PluginDescriptor {
  constructor(parts) { Object.assign(this, parts); }

  static build(o) {
    const m = o.module;
    const dir = o.dir;
    const manifest = o.manifest;
    const has = function (k) { return !!m && typeof m === 'object' && m[k] !== undefined; };
    const keysOf = function (k) { return m && m[k] && typeof m[k] === 'object' ? Object.keys(m[k]) : []; };
    const hasCode = fs.existsSync(path.join(dir, 'index.js'));
    const issues = new IssueList(o.issues || []);
    return new PluginDescriptor({
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      author: manifest.author,
      description: manifest.description,
      kind: manifest.type === 'pack' ? 'pack' : hasCode ? 'code' : 'json',
      official: !!o.official,
      permissions: {
        exec: manifest.permissions && manifest.permissions.exec === true,
        network: manifest.permissions && manifest.permissions.network === true,
        http: Array.isArray(manifest.permissions && manifest.permissions.http) ? manifest.permissions.http : [],
        local: Array.isArray(manifest.permissions && manifest.permissions.local) ? manifest.permissions.local : []
      },
      provides: {
        actions: keysOf('actions'),
        sources: keysOf('sources'),
        hooks: keysOf('hooks'),
        routes: has('routes'),
        publicRoutes: has('publicRoutes'),
        control: keysOf('control'),
        widgets: listJson(dir, 'widgets').length,
        pages: listJson(dir, 'pages').length,
        apps: listJson(dir, 'apps').length,
        commands: listJson(dir, 'commands').length,
        tabletScripts: listFiles(dir, 'public', /\.js$/i),
        tabletStyles: listFiles(dir, 'public', /\.css$/i),
        panelScripts: listFiles(dir, 'control', /\.js$/i)
      },
      issues: issues
    });
  }

  get hasCode() { return this.kind === 'code'; }

  toJSON() {
    return { id: this.id, name: this.name, version: this.version, author: this.author, description: this.description, kind: this.kind, official: this.official, permissions: this.permissions, provides: this.provides, issues: this.issues.items };
  }
}

module.exports = { PluginDescriptor: PluginDescriptor, ModuleShape: ModuleShape, MODULE_SHAPE: MODULE_SHAPE, HOOKS: HOOKS };
