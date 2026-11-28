'use strict';
const net = require('net');
const { EventEmitter } = require('events');
const wire = require('./wire');

const METHOD_CALL = 1, METHOD_RETURN = 2, ERROR = 3, SIGNAL = 4;
const FIELD = { PATH: 1, INTERFACE: 2, MEMBER: 3, ERROR_NAME: 4, REPLY_SERIAL: 5, DESTINATION: 6, SENDER: 7, SIGNATURE: 8 };
const FIELD_TYPE = { 1: 'o', 2: 's', 3: 's', 4: 's', 5: 'u', 6: 's', 7: 's', 8: 'g' };
const NO_REPLY_EXPECTED = 1;

class DbusError extends Error {
  constructor(name, message) {
    super(message || name);
    this.dbusName = name;
  }
}

function parseAddress(address) {
  const entries = String(address || '').split(';');
  for (let i = 0; i < entries.length; i++) {
    const m = /^unix:(.*)$/.exec(entries[i]);
    if (!m) continue;
    const opts = {};
    m[1].split(',').forEach(function (kv) {
      const at = kv.indexOf('=');
      if (at > 0) opts[kv.slice(0, at)] = decodeURIComponent(kv.slice(at + 1));
    });
    if (opts.path) return { path: opts.path };
    if (opts.abstract) return { path: '\0' + opts.abstract };
  }
  throw new DbusError('org.freedesktop.DBus.Error.BadAddress', 'Nessun bus di sessione D-Bus raggiungibile');
}

function xmlEscape(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function argsXml(sig, direction) {
  return wire.split(sig).map(function (t) {
    return '<arg type="' + xmlEscape(t) + '"' + (direction ? ' direction="' + direction + '"' : '') + '/>';
  }).join('');
}

function introspection(definitions) {
  const parts = ['<node>'];
  definitions.forEach(function (def) {
    parts.push('<interface name="' + xmlEscape(def.name) + '">');
    Object.keys(def.methods || {}).forEach(function (name) {
      const m = def.methods[name];
      parts.push('<method name="' + name + '">' + argsXml(m.in || '', 'in') + argsXml(m.out || '', 'out') + '</method>');
    });
    Object.keys(def.signals || {}).forEach(function (name) {
      parts.push('<signal name="' + name + '">' + argsXml(def.signals[name].sig || '') + '</signal>');
    });
    Object.keys(def.properties || {}).forEach(function (name) {
      parts.push('<property name="' + name + '" type="' + xmlEscape(def.properties[name].sig) + '" access="read"/>');
    });
    parts.push('</interface>');
  });
  parts.push('</node>');
  return parts.join('');
}

const PEER = {
  name: 'org.freedesktop.DBus.Peer',
  methods: {
    Ping: { in: '', out: '', call: function () { return []; } },
    GetMachineId: { in: '', out: 's', call: function () { return ['0']; } }
  }
};

class ObjectRegistry {
  constructor() {
    this.paths = {};
  }
  add(path, definition) {
    if (!this.paths[path]) this.paths[path] = {};
    this.paths[path][definition.name] = definition;
  }
  definitions(path) {
    const map = this.paths[path];
    return map ? Object.keys(map).map(function (k) { return map[k]; }) : null;
  }
  find(path, iface) {
    const map = this.paths[path];
    return map && map[iface] ? map[iface] : null;
  }
  properties(def) {
    const out = {};
    Object.keys(def.properties || {}).forEach(function (name) {
      const p = def.properties[name];
      out[name] = new wire.Variant(p.sig, p.get());
    });
    return out;
  }
  standard(path, message) {
    const defs = this.definitions(path);
    if (!defs) return null;
    const self = this;
    if (message.iface === 'org.freedesktop.DBus.Introspectable' && message.member === 'Introspect') {
      return { sig: 's', values: [introspection(defs.concat([PEER]))] };
    }
    if (message.iface === 'org.freedesktop.DBus.Properties') {
      if (message.member === 'GetAll') {
        const def = this.find(path, message.body[0]);
        return { sig: 'a{sv}', values: [def ? self.properties(def) : {}] };
      }
      if (message.member === 'Get') {
        const def = this.find(path, message.body[0]);
        const prop = def && def.properties && def.properties[message.body[1]];
        if (!prop) throw new DbusError('org.freedesktop.DBus.Error.UnknownProperty', 'Proprieta sconosciuta: ' + message.body[1]);
        return { sig: 'v', values: [new wire.Variant(prop.sig, prop.get())] };
      }
      if (message.member === 'Set') throw new DbusError('org.freedesktop.DBus.Error.PropertyReadOnly', 'Proprieta in sola lettura');
    }
    if (message.iface === PEER.name || (!message.iface && PEER.methods[message.member])) {
      const m = PEER.methods[message.member];
      if (m) return { sig: m.out, values: m.call() };
    }
    return null;
  }
}

class Bus extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.serial = 0;
    this.pending = {};
    this.incoming = Buffer.alloc(0);
    this.registry = new ObjectRegistry();
    this.name = '';
    const self = this;
    socket.on('data', function (chunk) { self.feed(chunk); });
    socket.on('close', function () { self.emit('close'); });
    socket.on('error', function (e) { self.emit('error', e); });
  }

  static connect(address) {
    const target = parseAddress(address || process.env.DBUS_SESSION_BUS_ADDRESS);
    return new Promise(function (resolve, reject) {
      const socket = net.connect(target);
      let stage = 'auth';
      let text = '';
      socket.once('error', reject);
      socket.on('connect', function () {
        const uid = typeof process.getuid === 'function' ? process.getuid() : 0;
        socket.write(Buffer.concat([Buffer.from([0]), Buffer.from('AUTH EXTERNAL ' + Buffer.from(String(uid)).toString('hex') + '\r\n')]));
      });
      function onData(chunk) {
        if (stage !== 'auth') return;
        text += chunk.toString('latin1');
        const end = text.indexOf('\r\n');
        if (end < 0) return;
        const line = text.slice(0, end);
        const rest = Buffer.from(text.slice(end + 2), 'latin1');
        if (!/^OK /.test(line)) { socket.destroy(); reject(new DbusError('org.freedesktop.DBus.Error.AuthFailed', 'Autenticazione D-Bus rifiutata: ' + line)); return; }
        stage = 'ready';
        socket.removeListener('data', onData);
        socket.removeListener('error', reject);
        socket.write('BEGIN\r\n');
        const bus = new Bus(socket);
        if (rest.length) bus.feed(rest);
        bus.call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', iface: 'org.freedesktop.DBus', member: 'Hello' }).then(function (body) {
          bus.name = body[0];
          resolve(bus);
        }, reject);
      }
      socket.on('data', onData);
    });
  }

  nextSerial() {
    this.serial += 1;
    return this.serial;
  }

  send(type, flags, fields, sig, values) {
    const body = wire.encode(sig || '', values || []);
    const list = [];
    Object.keys(fields).forEach(function (key) {
      const id = Number(key);
      const value = fields[key];
      list.push([id, new wire.Variant(FIELD_TYPE[id], value)]);
    });
    if (sig) list.push([FIELD.SIGNATURE, new wire.Variant('g', sig)]);
    const w = new wire.Writer();
    w.write('y', 0x6c);
    w.write('y', type);
    w.write('y', flags);
    w.write('y', 1);
    w.write('u', body.length);
    const serial = this.nextSerial();
    w.write('u', serial);
    w.write('a(yv)', list);
    w.align(8);
    w.raw(body);
    this.socket.write(w.bytes());
    return serial;
  }

  call(opts) {
    const self = this;
    const fields = {};
    fields[FIELD.PATH] = opts.path;
    fields[FIELD.MEMBER] = opts.member;
    if (opts.iface) fields[FIELD.INTERFACE] = opts.iface;
    if (opts.destination) fields[FIELD.DESTINATION] = opts.destination;
    return new Promise(function (resolve, reject) {
      const serial = self.send(METHOD_CALL, 0, fields, opts.sig, opts.values);
      self.pending[serial] = { resolve: resolve, reject: reject };
    });
  }

  emitSignal(path, iface, member, sig, values) {
    const fields = {};
    fields[FIELD.PATH] = path;
    fields[FIELD.INTERFACE] = iface;
    fields[FIELD.MEMBER] = member;
    this.send(SIGNAL, NO_REPLY_EXPECTED, fields, sig, values);
  }

  export(path, definition) {
    this.registry.add(path, definition);
  }

  async requestName(name, flags) {
    const body = await this.call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', iface: 'org.freedesktop.DBus', member: 'RequestName', sig: 'su', values: [name, flags || 0] });
    return body[0];
  }

  addMatch(rule) {
    return this.call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', iface: 'org.freedesktop.DBus', member: 'AddMatch', sig: 's', values: [rule] });
  }

  feed(chunk) {
    this.incoming = Buffer.concat([this.incoming, chunk]);
    for (;;) {
      if (this.incoming.length < 16) return;
      if (this.incoming[0] !== 0x6c) { this.socket.destroy(); this.emit('error', new DbusError('org.freedesktop.DBus.Error.Failed', 'Messaggio D-Bus big-endian non gestito')); return; }
      const bodyLength = this.incoming.readUInt32LE(4);
      const fieldsLength = this.incoming.readUInt32LE(12);
      const headerEnd = 16 + fieldsLength;
      const bodyStart = headerEnd + ((8 - (headerEnd % 8)) % 8);
      const total = bodyStart + bodyLength;
      if (this.incoming.length < total) return;
      const frame = this.incoming.slice(0, total);
      this.incoming = this.incoming.slice(total);
      try { this.dispatch(frame, bodyStart); } catch (e) { this.emit('problem', e); }
    }
  }

  dispatch(frame, bodyStart) {
    const type = frame[1];
    const flags = frame[2];
    const serial = frame.readUInt32LE(8);
    const reader = new wire.Reader(frame, 12);
    const list = reader.read('a(yv)');
    const m = { type: type, serial: serial, flags: flags, sig: '', body: [] };
    list.forEach(function (pair) {
      const id = pair[0], v = pair[1].value;
      if (id === FIELD.PATH) m.path = v;
      else if (id === FIELD.INTERFACE) m.iface = v;
      else if (id === FIELD.MEMBER) m.member = v;
      else if (id === FIELD.ERROR_NAME) m.errorName = v;
      else if (id === FIELD.REPLY_SERIAL) m.replySerial = v;
      else if (id === FIELD.SENDER) m.sender = v;
      else if (id === FIELD.DESTINATION) m.destination = v;
      else if (id === FIELD.SIGNATURE) m.sig = v;
    });
    if (m.sig) m.body = wire.decode(m.sig, frame, bodyStart);
    if (type === METHOD_RETURN || type === ERROR) { this.settle(m); return; }
    if (type === SIGNAL) { this.emit('signal', m); return; }
    if (type === METHOD_CALL) this.answer(m);
  }

  settle(m) {
    const p = this.pending[m.replySerial];
    if (!p) return;
    delete this.pending[m.replySerial];
    if (m.type === ERROR) p.reject(new DbusError(m.errorName, typeof m.body[0] === 'string' ? m.body[0] : m.errorName));
    else p.resolve(m.body);
  }

  async answer(m) {
    const noReply = (m.flags & NO_REPLY_EXPECTED) !== 0;
    let result;
    try {
      const def = this.registry.find(m.path, m.iface);
      const method = def && def.methods && def.methods[m.member];
      if (method) {
        const out = await method.call.apply(null, m.body);
        result = { sig: method.out || '', values: out || [] };
      } else {
        result = this.registry.standard(m.path, m);
        if (!result) throw new DbusError('org.freedesktop.DBus.Error.UnknownMethod', 'Metodo sconosciuto: ' + (m.iface || '') + '.' + m.member);
      }
    } catch (e) {
      if (noReply) return;
      this.reply(ERROR, m, 's', [e.message || String(e)], e.dbusName || 'org.freedesktop.DBus.Error.Failed');
      return;
    }
    if (!noReply) this.reply(METHOD_RETURN, m, result.sig, result.values);
  }

  reply(type, m, sig, values, errorName) {
    const fields = {};
    fields[FIELD.REPLY_SERIAL] = m.serial;
    if (m.sender) fields[FIELD.DESTINATION] = m.sender;
    if (errorName) fields[FIELD.ERROR_NAME] = errorName;
    this.send(type, NO_REPLY_EXPECTED, fields, sig, values);
  }

  close() {
    this.socket.destroy();
  }
}

module.exports = { Bus, DbusError, parseAddress, introspection };
