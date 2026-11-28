const zlib = require('zlib');

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

function fail(message) { return Object.assign(new Error(message), { code: 'BAD_REQUEST' }); }

class ZipReader {
  constructor(buffer, limits) {
    this.buf = buffer;
    this.maxFiles = (limits && limits.maxFiles) || 400;
    this.maxBytes = (limits && limits.maxBytes) || 8 * 1024 * 1024;
  }

  findEnd() {
    const min = Math.max(0, this.buf.length - 22 - 65535);
    for (let i = this.buf.length - 22; i >= min; i--) {
      if (this.buf.readUInt32LE(i) === EOCD) return i;
    }
    throw fail('Il file non è uno zip valido');
  }

  entries() {
    if (this.buf.length < 22) throw fail('Il file non è uno zip valido');
    const end = this.findEnd();
    const count = this.buf.readUInt16LE(end + 10);
    let pos = this.buf.readUInt32LE(end + 16);
    if (count > this.maxFiles) throw fail('Lo zip contiene troppi file (' + count + ')');
    const out = [];
    for (let i = 0; i < count; i++) {
      if (pos + 46 > this.buf.length || this.buf.readUInt32LE(pos) !== CENTRAL) throw fail('Zip danneggiato');
      const flags = this.buf.readUInt16LE(pos + 8);
      const method = this.buf.readUInt16LE(pos + 10);
      const csize = this.buf.readUInt32LE(pos + 20);
      const size = this.buf.readUInt32LE(pos + 24);
      const nlen = this.buf.readUInt16LE(pos + 28);
      const elen = this.buf.readUInt16LE(pos + 30);
      const clen = this.buf.readUInt16LE(pos + 32);
      const offset = this.buf.readUInt32LE(pos + 42);
      const name = this.buf.slice(pos + 46, pos + 46 + nlen).toString('utf8');
      out.push({ name: name, method: method, csize: csize, size: size, offset: offset, encrypted: !!(flags & 1) });
      pos += 46 + nlen + elen + clen;
    }
    return out;
  }

  read(entry) {
    if (entry.encrypted) throw fail('Lo zip è protetto da password');
    if (entry.size > this.maxBytes) throw fail('File troppo grande nello zip: ' + entry.name);
    const o = entry.offset;
    if (o + 30 > this.buf.length || this.buf.readUInt32LE(o) !== LOCAL) throw fail('Zip danneggiato');
    const start = o + 30 + this.buf.readUInt16LE(o + 26) + this.buf.readUInt16LE(o + 28);
    const raw = this.buf.slice(start, start + entry.csize);
    if (entry.method === 0) return raw;
    if (entry.method === 8) {
      const data = zlib.inflateRawSync(raw, { maxOutputLength: this.maxBytes });
      if (data.length !== entry.size) throw fail('Zip danneggiato: ' + entry.name);
      return data;
    }
    throw fail('Compressione non supportata nello zip: ' + entry.name);
  }

  extract() {
    const files = {};
    let total = 0;
    this.entries().forEach((e) => {
      if (/\/$/.test(e.name)) return;
      total += e.size;
      if (total > this.maxBytes) throw fail('Lo zip è troppo grande');
      files[e.name] = this.read(e);
    });
    return files;
  }
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function build(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  Object.keys(files).forEach(function (name) {
    const data = Buffer.isBuffer(files[name]) ? files[name] : Buffer.from(files[name]);
    const comp = zlib.deflateRawSync(data);
    const nbuf = Buffer.from(name);
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(LOCAL, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nbuf.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(CENTRAL, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nbuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, nbuf, comp);
    centrals.push(ch, nbuf);
    offset += lh.length + nbuf.length + comp.length;
  });
  const central = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(EOCD, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat(locals.concat([central, end]));
}

module.exports = { ZipReader: ZipReader, build: build };
