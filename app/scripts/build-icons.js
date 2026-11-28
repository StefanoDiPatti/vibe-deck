'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const icons = require('./icon-art');

const OUT = path.join(__dirname, '..', 'public');
function render(size) {
  const rgba = icons.pixels(size, { background: true });
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return png(size, raw);
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, raw) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4);
  head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function ico(image, size) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
  head[6] = size; head[7] = size; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
  head.writeUInt32LE(image.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, image]);
}

function main() {
  const dir = path.join(OUT, 'icons');
  fs.mkdirSync(dir, { recursive: true });
  const files = { 'icon-192.png': render(192), 'icon-512.png': render(512), 'apple-touch-icon.png': render(180), 'icon-96.png': render(96) };
  Object.keys(files).forEach(function (name) { fs.writeFileSync(path.join(dir, name), files[name]); });
  fs.writeFileSync(path.join(OUT, 'favicon.ico'), ico(render(48), 48));
  console.log('Icone scritte in ' + dir);
}

main();
