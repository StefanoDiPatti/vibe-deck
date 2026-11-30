'use strict';

class SystemLocale {
  constructor(env, detect) {
    this.env = env || process.env;
    this.detect = detect || function () { return Intl.DateTimeFormat().resolvedOptions().locale; };
  }

  language() {
    const forced = String(this.env.DOCK_LANG || '').toLowerCase();
    if (forced === 'it' || forced === 'en') return forced;
    const sys = this.env.LC_ALL || this.env.LC_MESSAGES || this.env.LANG || this.detect() || '';
    return /^it([-_.]|$)/i.test(sys) ? 'it' : 'en';
  }

  pick(it, en) { return this.language() === 'it' ? it : en; }
}

const system = new SystemLocale();

module.exports = { SystemLocale: SystemLocale, language: function () { return system.language(); }, tr: function (it, en) { return system.pick(it, en); } };
