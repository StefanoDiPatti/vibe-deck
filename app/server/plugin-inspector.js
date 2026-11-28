const fs = require('fs');
const path = require('path');
const plugins = require('./plugins');
const policy = require('./plugin-policy');
const { IssueFactory, IssueList } = require('./plugin-issues');
const { PluginDescriptor, ModuleShape } = require('./plugin-descriptor');

class PluginInspector {
  constructor(dir, options) {
    this.dir = path.resolve(dir);
    this.options = options || {};
  }

  readId() {
    let raw;
    try { raw = require('./config').parseJson(fs.readFileSync(path.join(this.dir, 'plugin.json'), 'utf8')); } catch (e) {
      return { id: '', issue: IssueFactory.fromManifest('', e.code === 'ENOENT' ? 'plugin.json not found: this folder is not a Vibe Deck plugin' : 'plugin.json is not valid: ' + e.message) };
    }
    const id = raw && typeof raw.id === 'string' ? raw.id : '';
    if (!plugins.NAME_RE.test(id)) return { id: '', issue: IssueFactory.fromManifest('', '"id" in plugin.json must be made of lowercase letters, numbers, - or _') };
    return { id: id, issue: null };
  }

  run() {
    const found = this.readId();
    if (!found.id) {
      const issues = new IssueList([found.issue]);
      return { id: '', manifest: null, descriptor: null, issues: issues };
    }
    const id = found.id;
    const manifest = plugins.readManifest(id, this.dir, !!this.options.official);
    const issues = new IssueList(manifest.problems.map(function (t) { return IssueFactory.fromManifest(id, t); }));
    if (manifest.type !== 'pack') issues.addAll(policy.inspect(this.dir, manifest, { official: !!this.options.official }).map(function (p) { return IssueFactory.fromPolicy(id, p); }));
    let mod = null;
    if (this.options.load && fs.existsSync(path.join(this.dir, 'index.js'))) {
      try {
        mod = require(path.join(this.dir, 'index.js'));
        issues.addAll(new ModuleShape(id, mod).check());
      } catch (e) { issues.add(IssueFactory.fromError(id, 'load', e)); }
    }
    const descriptor = PluginDescriptor.build({ manifest: Object.assign({ id: id }, manifest), dir: this.dir, module: mod, official: !!this.options.official, issues: issues.items });
    return { id: id, manifest: manifest, descriptor: descriptor, issues: issues };
  }
}

module.exports = { PluginInspector: PluginInspector };
