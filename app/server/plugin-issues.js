const STAGES = ['manifest', 'policy', 'pack', 'shape', 'load', 'routes', 'control', 'install'];

class PluginIssue {
  constructor(o) {
    this.plugin = o.plugin || '';
    this.stage = STAGES.indexOf(o.stage) >= 0 ? o.stage : 'load';
    this.rule = o.rule || this.stage;
    this.level = o.level === 'warning' || o.level === 'info' ? o.level : 'error';
    this.blocking = !!o.blocking;
    this.file = o.file || '';
    this.message = String(o.message || '');
  }

  plain() {
    return this.stage === 'policy' ? (this.file ? this.file + ': ' : '') + this.message + ' [' + this.rule + ']' : this.message;
  }

  toString() {
    return '[' + this.stage + (this.rule !== this.stage ? '/' + this.rule : '') + '] ' + (this.file ? this.file + ': ' : '') + this.message;
  }
}

class IssueFactory {
  static fromManifest(plugin, text) {
    return new PluginIssue({ plugin: plugin, stage: 'manifest', file: 'plugin.json', message: text });
  }

  static fromPack(plugin, text) {
    return new PluginIssue({ plugin: plugin, stage: 'pack', file: 'plugin.json', message: text });
  }

  static fromPolicy(plugin, p) {
    const security = p.level === 'security';
    return new PluginIssue({ plugin: plugin, stage: 'policy', rule: p.rule, level: security ? 'error' : 'warning', blocking: security, file: p.file, message: p.message });
  }

  static fromError(plugin, stage, err, file) {
    return new PluginIssue({ plugin: plugin, stage: stage, file: file || 'index.js', message: err && err.message ? err.message : String(err) });
  }

  static fromShape(plugin, text, level) {
    return new PluginIssue({ plugin: plugin, stage: 'shape', file: 'index.js', level: level || 'warning', message: text });
  }

  static note(plugin, stage, text, level) {
    return new PluginIssue({ plugin: plugin, stage: stage, level: level || 'error', message: text });
  }
}

class IssueList {
  constructor(items) { this.items = (items || []).slice(); }

  add(issue) { this.items.push(issue); return this; }
  addAll(list) { list.forEach((i) => this.items.push(i)); return this; }
  errors() { return this.items.filter(function (i) { return i.level === 'error'; }); }
  warnings() { return this.items.filter(function (i) { return i.level !== 'error'; }); }
  blocking() { return this.items.filter(function (i) { return i.blocking; }); }
  get ok() { return !this.errors().length; }
  plain() { return this.items.map(function (i) { return i.plain(); }); }
  messages() { return this.items.map(function (i) { return i.toString(); }); }
  toJSON() { return this.items; }
}

module.exports = { PluginIssue: PluginIssue, IssueFactory: IssueFactory, IssueList: IssueList, STAGES: STAGES };
