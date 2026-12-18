'use strict';
const { execFile } = require('child_process');

const TTL_MS = 3000;
const DISCORD = /discord|vesktop|equibop|legcord/i;
const GAME = /\.exe$|^steam_app_\d+$|^gamescope$/i;

function dump() {
  return new Promise(function (resolve) {
    execFile('pw-dump', [], { timeout: 4000, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' }, function (err, stdout) { resolve(err ? null : stdout); });
  });
}

function propsOf(o) { return (o && o.info && o.info.props) || {}; }

function isDiscord(props) {
  return ['application.process.binary', 'application.name', 'node.name', 'media.name'].some(function (k) { return DISCORD.test(String(props[k] || '')); });
}

function capturing(objects) {
  const byId = {};
  objects.forEach(function (o) { byId[o.id] = o; });
  return objects.some(function (o) {
    const p = propsOf(o);
    if (p['media.class'] !== 'Stream/Input/Video' || p['media.role'] === 'Camera') return false;
    return isDiscord(p) || isDiscord(propsOf(byId[p['client.id']]));
  });
}

class CaptureProbe {
  constructor(reader) {
    this.reader = reader || dump;
    this.at = 0;
    this.value = null;
    this.pending = null;
  }

  read(force) {
    const self = this;
    if (this.pending) return this.pending;
    if (!force && Date.now() - this.at < TTL_MS) return Promise.resolve(this.value);
    this.pending = Promise.resolve(this.reader()).then(function (text) {
      try { return text ? capturing(JSON.parse(text)) : null; } catch (e) { return null; }
    }, function () { return null; }).then(function (value) {
      self.value = value;
      self.at = Date.now();
      self.pending = null;
      return value;
    });
    return this.pending;
  }
}

async function windows(platform) {
  if (typeof platform.windowList !== 'function') return [];
  return platform.windowList().catch(function () { return []; });
}

async function showDiscord(platform) {
  const list = typeof platform.deskWindows === 'function' ? await platform.deskWindows().catch(function () { return []; }) : [];
  const win = list.find(function (w) { return DISCORD.test(w.process); });
  if (win) {
    const done = await platform.windowAction(win.id, 'focus').then(function () { return true; }, function () { return false; });
    if (done) return true;
  }
  return platform.open('discord://-/').then(function () { return true; }, function () { return false; });
}

async function openGame(platform) {
  const list = await windows(platform);
  const game = list.find(function (w) { return GAME.test(w.process); });
  return game ? String(game.title || game.process).slice(0, 40) : null;
}

module.exports = { CaptureProbe: CaptureProbe, capturing: capturing, showDiscord: showDiscord, openGame: openGame };
