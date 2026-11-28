'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'public');
const BG = [11, 15, 20];
const BLUE = [61, 139, 253];
const CYAN = [65, 209, 255];
const SS = 4;

class Shape {
  constructor(x, y, w, h, r, color) {
    this.x = x; this.y = y; this.w = w; this.h = h; this.r = r; this.color = color;
  }
  covers(px, py) {
    const cx = Math.min(Math.max(px, this.x + this.r), this.x + this.w - this.r);
    const cy = Math.min(Math.max(py, this.y + this.r), this.y + this.h - this.r);
    if (px < this.x || py < this.y || px > this.x + this.w || py > this.y + this.h) return false;
    const dx = px - cx, dy = py - cy;
    return dx * dx + dy * dy <= this.r * this.r;
  }
}

function layout(size, rounded) {
  const shapes = [];
  if (rounded) shapes.push(new Shape(0, 0, size, size, size * 0.22, BG));
  const margin = size * 0.2, gap = size * 0.07;
  const cell = (size - margin * 2 - gap) / 2, r = cell * 0.22;
  const colors = [BLUE, BLUE, BLUE, CYAN];
  for (let i = 0; i < 4; i++) {
    shapes.push(new Shape(margin + (i % 2) * (cell + gap), margin + Math.floor(i / 2) * (cell + gap), cell, cell, r, colors[i]));
  }
  return shapes;
}

function render(size, rounded) {
  const shapes = layout(size, rounded);
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
          let hit = null;
          for (let i = shapes.length - 1; i >= 0 && !hit; i--) if (shapes[i].covers(px, py)) hit = shapes[i].color;
          if (hit) { r += hit[0]; g += hit[1]; b += hit[2]; a++; }
        }
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const n = SS * SS;
      raw[o] = a ? Math.round(r / a) : 0;
      raw[o + 1] = a ? Math.round(g / a) : 0;
      raw[o + 2] = a ? Math.round(b / a) : 0;
      raw[o + 3] = Math.round(255 * a / n);
    }
  }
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
  const files = { 'icon-192.png': render(192, true), 'icon-512.png': render(512, true), 'apple-touch-icon.png': render(180, true), 'icon-96.png': render(96, true) };
  Object.keys(files).forEach(function (name) { fs.writeFileSync(path.join(dir, name), files[name]); });
  fs.writeFileSync(path.join(OUT, 'favicon.ico'), ico(render(48, true), 48));
  console.log('Icone scritte in ' + dir);
}

main();
