const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-discord-'));
process.env.DOCK_DATA_DIR = path.join(tmp, 'data');
process.env.XDG_RUNTIME_DIR = tmp;
process.env.LOG_LEVEL = 'error';
fs.mkdirSync(process.env.DOCK_DATA_DIR, { recursive: true });

const secrets = require('../server/secrets');
const WIN = process.platform === 'win32' ? 'Discord uses named pipes on Windows, the fake server listens on a Unix socket' : false;
const { encode, OP } = require('../official-plugins/discord/lib/discord-ipc');

function fakeDiscord(file, answer) {
  const sockets = new Set();
  let handshakes = 0;
  const server = net.createServer(function (sock) {
    sockets.add(sock);
    sock.on('close', function () { sockets.delete(sock); });
    sock.on('error', function () { });
    let buf = Buffer.alloc(0);
    sock.on('data', function (chunk) {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 8) {
        const op = buf.readInt32LE(0);
        const len = buf.readInt32LE(4);
        if (buf.length < 8 + len) break;
        const msg = JSON.parse(buf.slice(8, 8 + len).toString('utf8'));
        buf = buf.slice(8 + len);
        if (op === OP.HANDSHAKE) {
          handshakes++;
          sock.write(encode(OP.FRAME, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1 } }));
          continue;
        }
        let data = {};
        if (msg.cmd === 'AUTHENTICATE') data = { user: { id: '1', username: 'prova' } };
        if (msg.cmd === 'GET_SELECTED_VOICE_CHANNEL') data = null;
        const custom = answer && answer(msg);
        if (custom) data = custom;
        sock.write(encode(OP.FRAME, { cmd: msg.cmd, nonce: msg.nonce, data: data }));
      }
    });
  });
  return {
    listen: function () { return new Promise(function (r) { server.listen(file, r); }); },
    drop: function (frame) {
      sockets.forEach(function (s) {
        if (frame) s.write(encode(OP.CLOSE, frame));
        s.destroy();
      });
    },
    handshakes: function () { return handshakes; },
    close: function () { sockets.forEach(function (s) { s.destroy(); }); return new Promise(function (r) { server.close(r); }); }
  };
}

async function until(fn, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await new Promise(function (r) { setTimeout(r, 100); });
  }
  return false;
}

test('discord reconnects by itself after Discord drops the connection', { timeout: 30000, skip: WIN }, async function () {
  secrets.writeJson(path.join(process.env.DOCK_DATA_DIR, 'discord.json'), {
    clientId: '123456789012345678', clientSecret: 'x', accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 7 * 86400000
  });
  const fake = fakeDiscord(path.join(tmp, 'discord-ipc-0'));
  await fake.listen();
  const discord = require('../official-plugins/discord/lib/discord');
  try {
    discord.start();
    assert.ok(await until(function () { return discord.state().status === 'ready'; }, 5000), 'first connection');
    assert.strictEqual(discord.state().user.name, 'prova');

    fake.drop({ code: 1000, message: 'test' });
    assert.ok(await until(function () { return discord.state().status !== 'ready'; }, 2000), 'sees the drop');
    assert.ok(await until(function () { return discord.state().status === 'ready'; }, 12000), 'reconnects without any request');
    assert.strictEqual(fake.handshakes(), 2);

    fake.drop();
    assert.ok(await until(function () { return discord.state().status === 'ready' && fake.handshakes() === 3; }, 12000), 'reconnects again');
  } finally {
    discord.stop();
    await fake.close();
  }
});

test('a socket that never answers does not block the next candidate', { timeout: 30000, skip: WIN }, async function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-discord-ipc-'));
  const held = [];
  const mute = net.createServer(function (sock) { held.push(sock); sock.on('error', function () { }); });
  await new Promise(function (r) { mute.listen(path.join(dir, 'discord-ipc-0'), r); });
  const fake = fakeDiscord(path.join(dir, 'discord-ipc-1'));
  await fake.listen();
  const old = process.env.XDG_RUNTIME_DIR;
  process.env.XDG_RUNTIME_DIR = dir;
  const { DiscordIpc } = require('../official-plugins/discord/lib/discord-ipc');
  const ipc = new DiscordIpc();
  try {
    await ipc.connect('123456789012345678');
    assert.strictEqual(ipc.closed, false);
    assert.strictEqual(fake.handshakes(), 1);
  } finally {
    process.env.XDG_RUNTIME_DIR = old;
    ipc.close();
    await fake.close();
    held.forEach(function (s) { s.destroy(); });
    await new Promise(function (r) { mute.close(r); });
  }
});

const linuxLive = require('../official-plugins/discord/lib/linux-live');

function pipewire(binary, role) {
  return JSON.stringify([
    { id: 5, info: { props: { 'application.process.binary': binary } } },
    { id: 9, info: { props: { 'media.class': 'Stream/Input/Video', 'client.id': 5, 'media.role': role, 'node.name': 'webrtc-consume-stream' } } }
  ]);
}

test('linux: the live state comes from PipeWire', async function () {
  const read = function (text) { return new linuxLive.CaptureProbe(function () { return text; }).read(); };
  assert.strictEqual(await read(pipewire('Discord')), true);
  assert.strictEqual(await read(pipewire('plasmashell')), false);
  assert.strictEqual(await read(pipewire('Discord', 'Camera')), false);
  assert.strictEqual(await read('[]'), false);
  assert.strictEqual(await read(null), null);
  assert.strictEqual(await read('broken'), null);
});

test('linux: LIVE shows the Discord window and warns when a game is open', { timeout: 30000, skip: WIN }, async function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-discord-live-'));
  const old = process.env.XDG_RUNTIME_DIR;
  process.env.XDG_RUNTIME_DIR = dir;
  const asked = [];
  const fake = fakeDiscord(path.join(dir, 'discord-ipc-0'), function (msg) {
    asked.push(msg.cmd);
    if (msg.cmd === 'GET_SELECTED_VOICE_CHANNEL') return { id: '7', name: 'room', guild_id: '8', voice_states: [] };
  });
  await fake.listen();
  secrets.writeJson(path.join(process.env.DOCK_DATA_DIR, 'discord.json'), {
    clientId: '123456789012345678', clientSecret: 'x', accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 7 * 86400000,
    scopes: ['rpc', 'rpc.video.write', 'rpc.screenshare.write']
  });
  ['discord', 'linux-live'].forEach(function (m) { delete require.cache[require.resolve('../official-plugins/discord/lib/' + m)]; });
  delete require.cache[require.resolve('../official-plugins/discord/index.js')];
  const discord = require('../official-plugins/discord/lib/discord');
  const plugin = require('../official-plugins/discord/index.js');
  let live = false;
  discord._setProbe({ read: function () { return Promise.resolve(live); } });
  const focused = [];
  const open = [{ id: 'w1', process: 'discord', title: 'Discord' }];
  const ctx = { platform: {
    name: 'linux',
    windowList: function () { return Promise.resolve(open); },
    deskWindows: function () { return Promise.resolve(open); },
    windowAction: function (id, action) { focused.push(id + ':' + action); return Promise.resolve(); }
  } };
  try {
    let st = await plugin.actions.discord({ command: 'stream' }, ctx);
    assert.ok(asked.indexOf('TOGGLE_SCREENSHARE') >= 0);
    assert.deepStrictEqual(focused, ['w1:focus']);
    assert.match(st.message, /finestra di Discord/);
    assert.strictEqual(st.voice.stream, false, 'not live until Discord really captures');

    open.push({ id: 'w2', process: 'hearthstone.exe', title: 'Hearthstone' });
    st = await plugin.actions.discord({ command: 'stream' }, ctx);
    assert.match(st.message, /Giochi registrati/);

    live = true;
    st = await plugin.actions.discord({ command: 'stream' }, ctx);
    assert.strictEqual(st.message, 'Condivisione fermata');
    assert.strictEqual(focused.length, 2, 'stopping does not touch the windows');
  } finally {
    discord.stop();
    process.env.XDG_RUNTIME_DIR = old;
    await fake.close();
  }
});

test('a refused Client Secret is reported once and not retried', { timeout: 30000, skip: WIN }, async function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dock-discord-secret-'));
  const oldDir = process.env.XDG_RUNTIME_DIR;
  const oldFetch = global.fetch;
  process.env.XDG_RUNTIME_DIR = dir;
  let calls = 0;
  global.fetch = function () { calls++; return Promise.resolve({ ok: false, status: 401, json: function () { return Promise.resolve({ error: 'invalid_client' }); } }); };
  const fake = fakeDiscord(path.join(dir, 'discord-ipc-0'));
  await fake.listen();
  secrets.writeJson(path.join(process.env.DOCK_DATA_DIR, 'discord.json'), {
    clientId: '123456789012345678', clientSecret: 'old', accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() - 1000
  });
  delete require.cache[require.resolve('../official-plugins/discord/lib/discord')];
  const discord = require('../official-plugins/discord/lib/discord');
  try {
    await discord.ensure(true);
    assert.strictEqual(discord.state().status, 'unauthorized');
    assert.match(discord.state().message, /Client Secret non valido/);
    await discord.ensure(true);
    await discord.ensure(true);
    assert.strictEqual(calls, 1);
  } finally {
    global.fetch = oldFetch;
    discord.stop();
    process.env.XDG_RUNTIME_DIR = oldDir;
    await fake.close();
  }
});
