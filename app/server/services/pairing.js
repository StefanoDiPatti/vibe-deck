const os = require('os');
const fs = require('fs');
const { execFileSync } = require('child_process');
const QRCode = require('qrcode');
const auth = require('../auth');

const VIRTUAL = /vEthernet|VirtualBox|VMware|WSL|docker|br-|virbr|veth|Loopback|tailscale|zerotier/i;
const BLUETOOTH = /bluetooth|^bnep|^pan\d|vibedeckbt/i;

function kindOf(name) {
  if (BLUETOOTH.test(name)) return 'bluetooth';
  if (/^(wl|wlan|wi-?fi)/i.test(name)) return 'wifi';
  if (/^(en|eth|ethernet)/i.test(name)) return 'cable';
  return 'other';
}

function lanAddresses() {
  if (process.env.SERVER_IP) return [{ name: 'SERVER_IP', address: process.env.SERVER_IP, kind: 'other' }];
  const out = [];
  const ifaces = os.networkInterfaces();
  Object.keys(ifaces).forEach(function (name) {
    if (VIRTUAL.test(name)) return;
    (ifaces[name] || []).forEach(function (d) {
      if ((d.family === 'IPv4' || d.family === 4) && !d.internal && auth.isPrivateIp(d.address)) out.push({ name: name, address: d.address, kind: kindOf(name) });
    });
  });
  return out;
}

function token() { return (process.env.DOCK_TOKEN || '').trim(); }

function links(port) {
  const t = token();
  return lanAddresses().map(function (ip) {
    const url = 'http://' + ip.address + ':' + port;
    return { name: ip.name, kind: ip.kind, url: url, link: t ? url + '/?t=' + encodeURIComponent(t) : url };
  });
}

const svgCache = {};
function svg(text) {
  if (svgCache[text]) return Promise.resolve(svgCache[text]);
  return QRCode.toString(text, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
    .then(function (s) { svgCache[text] = s; return s; });
}

function terminal(text, indent) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'L' });
  const size = qr.modules.size;
  const quiet = 2;
  const light = function (r, c) {
    if (r < 0 || c < 0 || r >= size || c >= size) return true;
    return !qr.modules.get(r, c);
  };
  const lines = [];
  for (let r = -quiet; r < size + quiet; r += 2) {
    let line = indent || '';
    for (let c = -quiet; c < size + quiet; c++) {
      const top = light(r, c), bottom = light(r + 1, c);
      line += top && bottom ? '█' : top ? '▀' : bottom ? '▄' : ' ';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

const BT_IFACE = 'vibedeckbt';
const WINDOWS_HOTSPOT = '192.168.137.1';
let spareCache = { at: 0, list: [] };

function readSpare() {
  if (process.env.SERVER_IP) return [];
  if (process.platform === 'win32') return [{ name: 'Bluetooth', address: WINDOWS_HOTSPOT, kind: 'bluetooth' }];
  if (process.platform !== 'linux' || !fs.existsSync('/sys/class/net/' + BT_IFACE)) return [];
  try {
    const out = execFileSync('ip', ['-4', '-o', 'addr', 'show', 'dev', BT_IFACE], { timeout: 1500, encoding: 'utf8' });
    const m = /inet (\d+\.\d+\.\d+\.\d+)\//.exec(out);
    return m ? [{ name: BT_IFACE, address: m[1], kind: 'bluetooth' }] : [];
  } catch (e) { return []; }
}

function spareAddresses() {
  if (Date.now() - spareCache.at > 60000) spareCache = { at: Date.now(), list: readSpare() };
  return spareCache.list;
}

function refreshSpare() { spareCache = { at: 0, list: [] }; }

function addresses(port) {
  const seen = {};
  return lanAddresses().concat(spareAddresses()).filter(function (ip) {
    if (seen[ip.address]) return false;
    seen[ip.address] = true;
    return true;
  }).map(function (ip) { return { url: 'http://' + ip.address + ':' + port, kind: ip.kind }; });
}

module.exports = { lanAddresses: lanAddresses, addresses: addresses, refreshSpare: refreshSpare, kindOf: kindOf, links: links, svg: svg, terminal: terminal };
