const EventEmitter = require('events');
const common = require('../platform/common');
const log = require('../log');

const CON = 'vibe-deck-bt';
const IFACE = 'vibedeckbt';
const INTERVAL = 20000;

class NmcliAdapter {
  constructor(run, which) {
    this.run = run || common.run;
    this.which = which || common.which;
  }

  available() { return !!this.which('nmcli') && !!this.which('bluetoothctl'); }

  async controller() {
    const r = await this.run('bluetoothctl', ['show'], { timeout: 4000 });
    if (!r.ok) return null;
    const mac = /^Controller\s+([0-9A-F:]{17})/mi.exec(r.stdout);
    if (!mac) return null;
    return { mac: mac[1], powered: /^\s*Powered:\s*yes/mi.test(r.stdout), nap: /00001116-/i.test(r.stdout) };
  }

  async connection() {
    const r = await this.run('nmcli', ['-t', '-f', 'NAME,TYPE', 'connection', 'show'], { timeout: 4000 });
    if (!r.ok || !r.stdout.split('\n').some(function (l) { return l.trim() === CON + ':bluetooth'; })) return null;
    const a = await this.run('nmcli', ['-t', '-f', 'NAME', 'connection', 'show', '--active'], { timeout: 4000 });
    const d = await this.run('nmcli', ['-g', 'bluetooth.bdaddr', 'connection', 'show', CON], { timeout: 4000 });
    return {
      active: a.ok && a.stdout.split('\n').some(function (l) { return l.trim() === CON; }),
      bdaddr: d.ok ? d.stdout.trim().replace(/\\:/g, ':').toUpperCase() : ''
    };
  }

  create(mac, address) {
    return this.run('nmcli', ['connection', 'add', 'type', 'bluetooth', 'con-name', CON, 'ifname', IFACE,
      'bluetooth.type', 'nap', 'bluetooth.bdaddr', mac, 'bridge.stp', 'no', 'ipv4.method', 'shared',
      'ipv4.addresses', address, 'ipv6.method', 'disabled', 'connection.autoconnect', 'yes'], { timeout: 8000 });
  }

  setController(mac) { return this.run('nmcli', ['connection', 'modify', CON, 'bluetooth.bdaddr', mac], { timeout: 8000 }); }

  up() { return this.run('nmcli', ['connection', 'up', CON], { timeout: 15000 }); }
}

class BluetoothNetwork extends EventEmitter {
  constructor(opts) {
    super();
    opts = opts || {};
    this.adapter = opts.adapter || new NmcliAdapter();
    this.address = opts.address || process.env.DOCK_BT_ADDRESS || '10.44.0.1/24';
    this.interval = opts.interval || INTERVAL;
    this.timer = null;
    this.busy = false;
    this.state = 'idle';
    this.failures = 0;
  }

  setState(state, detail) {
    if (state === this.state) return;
    this.state = state;
    this.emit('state', state, detail || '');
  }

  async check() {
    if (this.busy) return this.state;
    this.busy = true;
    try { await this.step(); } catch (e) { this.setState('error', e.message); } finally { this.busy = false; }
    return this.state;
  }

  async step() {
    const ctl = await this.adapter.controller();
    if (!ctl) return this.setState('no-adapter');
    if (!ctl.powered) return this.setState('off');
    let con = await this.adapter.connection();
    if (!con) {
      const r = await this.adapter.create(ctl.mac, this.address);
      if (!r.ok) return this.setState('error', (r.stderr || r.error || '').trim());
      this.emit('created');
      con = { active: false, bdaddr: ctl.mac };
    }
    if (con.bdaddr && con.bdaddr !== ctl.mac) await this.adapter.setController(ctl.mac);
    if (con.active && ctl.nap) { this.failures = 0; return this.setState('on'); }
    const r = await this.adapter.up();
    if (r.ok) { this.failures = 0; return this.setState('on'); }
    this.failures++;
    this.setState('error', (r.stderr || r.error || '').trim());
  }

  start() {
    if (this.timer || !this.adapter.available()) return false;
    const self = this;
    this.check();
    this.timer = setInterval(function () { self.check(); }, this.interval);
    if (this.timer.unref) this.timer.unref();
    return true;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

function enabled(env) {
  env = env || process.env;
  return process.platform === 'linux' && !/^(0|off|no|false)$/i.test(String(env.DOCK_BLUETOOTH || '').trim()) && !env.NODE_TEST_CONTEXT;
}

let instance = null;

function start(onUp) {
  if (instance || !enabled()) return instance;
  instance = new BluetoothNetwork();
  instance.on('created', function () { log.info('bluetooth', 'rete ' + CON + ' creata (' + instance.address + ')'); });
  instance.on('state', function (state, detail) {
    if (state === 'on') { log.info('bluetooth', 'rete ' + CON + ' attiva: sul tablet "Accesso Internet" è disponibile'); if (onUp) onUp(); }
    else if (state === 'off') log.info('bluetooth', 'Bluetooth del PC spento: riaccendo la rete quando torna');
    else if (state === 'error') log.warn('bluetooth', 'rete ' + CON + ' non attivata, riprovo: ' + detail);
  });
  if (!instance.start()) instance = null;
  return instance;
}

function stop() {
  if (instance) instance.stop();
  instance = null;
}

function status() { return instance ? instance.state : 'disabled'; }

module.exports = { BluetoothNetwork: BluetoothNetwork, NmcliAdapter: NmcliAdapter, enabled: enabled, start: start, stop: stop, status: status, CON: CON };
