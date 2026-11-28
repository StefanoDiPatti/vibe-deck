'use strict';

class Variant {
  constructor(sig, value) {
    this.sig = sig;
    this.value = value;
  }
}

const ALIGNMENT = { y: 1, b: 4, n: 2, q: 2, i: 4, u: 4, x: 8, t: 8, d: 8, s: 4, o: 4, g: 1, a: 4, '(': 8, '{': 8, v: 1 };

function typeEnd(sig, start) {
  const c = sig[start];
  if (c === 'a') return typeEnd(sig, start + 1);
  if (c === '(' || c === '{') {
    let depth = 0;
    for (let i = start; i < sig.length; i++) {
      if (sig[i] === '(' || sig[i] === '{') depth++;
      else if (sig[i] === ')' || sig[i] === '}') {
        depth--;
        if (depth === 0) return i + 1;
      }
    }
    throw new Error('Firma D-Bus non valida: ' + sig);
  }
  if (!ALIGNMENT[c]) throw new Error('Tipo D-Bus sconosciuto: ' + c);
  return start + 1;
}

function split(sig) {
  const out = [];
  let i = 0;
  while (i < sig.length) {
    const end = typeEnd(sig, i);
    out.push(sig.slice(i, end));
    i = end;
  }
  return out;
}

function alignmentOf(type) {
  return ALIGNMENT[type[0]];
}

function entries(value) {
  if (value instanceof Map) return Array.from(value.entries());
  if (Array.isArray(value)) return value;
  return Object.keys(value).map(function (k) { return [k, value[k]]; });
}

class Writer {
  constructor() {
    this.buf = Buffer.alloc(256);
    this.length = 0;
  }
  room(n) {
    if (this.length + n <= this.buf.length) return;
    const next = Buffer.alloc(Math.max(this.buf.length * 2, this.length + n));
    this.buf.copy(next, 0, 0, this.length);
    this.buf = next;
  }
  align(n) {
    const pad = (n - (this.length % n)) % n;
    this.room(pad);
    this.buf.fill(0, this.length, this.length + pad);
    this.length += pad;
  }
  raw(bytes) {
    this.room(bytes.length);
    Buffer.from(bytes).copy(this.buf, this.length);
    this.length += bytes.length;
  }
  number(size, writeFn, value) {
    this.align(size);
    this.room(size);
    writeFn.call(this.buf, value, this.length);
    this.length += size;
  }
  text(value, lengthBytes) {
    const bytes = Buffer.from(String(value), 'utf8');
    if (lengthBytes === 1) {
      this.room(1);
      this.buf.writeUInt8(bytes.length, this.length);
      this.length += 1;
    } else {
      this.number(4, Buffer.prototype.writeUInt32LE, bytes.length);
    }
    this.raw(bytes);
    this.room(1);
    this.buf[this.length++] = 0;
  }
  write(type, value) {
    const c = type[0];
    if (c === 'y') { this.number(1, Buffer.prototype.writeUInt8, value); return; }
    if (c === 'b') { this.number(4, Buffer.prototype.writeUInt32LE, value ? 1 : 0); return; }
    if (c === 'n') { this.number(2, Buffer.prototype.writeInt16LE, value); return; }
    if (c === 'q') { this.number(2, Buffer.prototype.writeUInt16LE, value); return; }
    if (c === 'i') { this.number(4, Buffer.prototype.writeInt32LE, value); return; }
    if (c === 'u') { this.number(4, Buffer.prototype.writeUInt32LE, value); return; }
    if (c === 'x') { this.number(8, Buffer.prototype.writeBigInt64LE, BigInt(value)); return; }
    if (c === 't') { this.number(8, Buffer.prototype.writeBigUInt64LE, BigInt(value)); return; }
    if (c === 'd') { this.number(8, Buffer.prototype.writeDoubleLE, value); return; }
    if (c === 's' || c === 'o') { this.text(value, 4); return; }
    if (c === 'g') { this.text(value, 1); return; }
    if (c === 'v') {
      const v = value instanceof Variant ? value : new Variant('s', String(value));
      this.write('g', v.sig);
      this.write(v.sig, v.value);
      return;
    }
    if (c === 'a') { this.array(type.slice(1), value); return; }
    if (c === '(') {
      this.align(8);
      const members = split(type.slice(1, -1));
      for (let i = 0; i < members.length; i++) this.write(members[i], value[i]);
      return;
    }
    if (c === '{') {
      this.align(8);
      const kv = split(type.slice(1, -1));
      this.write(kv[0], value[0]);
      this.write(kv[1], value[1]);
      return;
    }
    throw new Error('Tipo D-Bus non gestito: ' + type);
  }
  array(element, value) {
    this.align(4);
    const lengthAt = this.length;
    this.room(4);
    this.length += 4;
    this.align(alignmentOf(element));
    const start = this.length;
    if (element === 'y') {
      this.raw(Buffer.from(value));
    } else if (element[0] === '{') {
      const list = entries(value);
      for (let i = 0; i < list.length; i++) this.write(element, list[i]);
    } else {
      for (let i = 0; i < value.length; i++) this.write(element, value[i]);
    }
    this.buf.writeUInt32LE(this.length - start, lengthAt);
  }
  bytes() {
    return this.buf.slice(0, this.length);
  }
}

class Reader {
  constructor(buf, offset) {
    this.buf = buf;
    this.pos = offset || 0;
  }
  align(n) {
    this.pos += (n - (this.pos % n)) % n;
  }
  number(size, readFn) {
    this.align(size);
    const v = readFn.call(this.buf, this.pos);
    this.pos += size;
    return v;
  }
  text(lengthBytes) {
    const len = lengthBytes === 1 ? this.number(1, Buffer.prototype.readUInt8) : this.number(4, Buffer.prototype.readUInt32LE);
    const value = this.buf.toString('utf8', this.pos, this.pos + len);
    this.pos += len + 1;
    return value;
  }
  read(type) {
    const c = type[0];
    if (c === 'y') return this.number(1, Buffer.prototype.readUInt8);
    if (c === 'b') return this.number(4, Buffer.prototype.readUInt32LE) !== 0;
    if (c === 'n') return this.number(2, Buffer.prototype.readInt16LE);
    if (c === 'q') return this.number(2, Buffer.prototype.readUInt16LE);
    if (c === 'i') return this.number(4, Buffer.prototype.readInt32LE);
    if (c === 'u') return this.number(4, Buffer.prototype.readUInt32LE);
    if (c === 'x') return Number(this.number(8, Buffer.prototype.readBigInt64LE));
    if (c === 't') return Number(this.number(8, Buffer.prototype.readBigUInt64LE));
    if (c === 'd') return this.number(8, Buffer.prototype.readDoubleLE);
    if (c === 's' || c === 'o') return this.text(4);
    if (c === 'g') return this.text(1);
    if (c === 'v') {
      const sig = this.text(1);
      return new Variant(sig, this.read(sig));
    }
    if (c === 'a') return this.array(type.slice(1));
    if (c === '(') {
      this.align(8);
      return split(type.slice(1, -1)).map(this.read, this);
    }
    if (c === '{') {
      this.align(8);
      const kv = split(type.slice(1, -1));
      return [this.read(kv[0]), this.read(kv[1])];
    }
    throw new Error('Tipo D-Bus non gestito: ' + type);
  }
  array(element) {
    const len = this.number(4, Buffer.prototype.readUInt32LE);
    this.align(alignmentOf(element));
    const end = this.pos + len;
    if (element === 'y') {
      const bytes = Buffer.from(this.buf.slice(this.pos, end));
      this.pos = end;
      return bytes;
    }
    const list = [];
    while (this.pos < end) list.push(this.read(element));
    if (element[0] === '{' && split(element.slice(1, -1))[0] === 's') {
      const dict = {};
      list.forEach(function (pair) { dict[pair[0]] = pair[1]; });
      return dict;
    }
    return list;
  }
}

function encode(sig, values) {
  const w = new Writer();
  const types = split(sig);
  for (let i = 0; i < types.length; i++) w.write(types[i], values[i]);
  return w.bytes();
}

function decode(sig, buf, offset) {
  const r = new Reader(buf, offset);
  return split(sig).map(r.read, r);
}

module.exports = { Variant, Writer, Reader, split, encode, decode };
