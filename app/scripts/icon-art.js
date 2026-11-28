'use strict';

const BG = [11, 15, 20];
const BLUE = [61, 139, 253];
const CYAN = [65, 209, 255];
const GRAY = [110, 127, 144];
const SS = 4;

class RoundedSquare {
  constructor(x, y, size, radius, color) {
    this.x = x; this.y = y; this.size = size; this.radius = radius; this.color = color;
  }
  covers(px, py) {
    const far = this.size - this.radius;
    const cx = Math.min(Math.max(px, this.x + this.radius), this.x + far);
    const cy = Math.min(Math.max(py, this.y + this.radius), this.y + far);
    if (px < this.x || py < this.y || px > this.x + this.size || py > this.y + this.size) return false;
    const dx = px - cx, dy = py - cy;
    return dx * dx + dy * dy <= this.radius * this.radius;
  }
}

function shapesFor(size, options) {
  const shapes = [];
  if (options.background) shapes.push(new RoundedSquare(0, 0, size, size * 0.22, BG));
  const margin = size * (options.background ? 0.2 : 0.08), gap = size * 0.07;
  const cell = (size - margin * 2 - gap) / 2, radius = cell * 0.22;
  const colors = options.colors || [BLUE, BLUE, BLUE, CYAN];
  for (let i = 0; i < 4; i++) {
    shapes.push(new RoundedSquare(margin + (i % 2) * (cell + gap), margin + Math.floor(i / 2) * (cell + gap), cell, radius, colors[i]));
  }
  return shapes;
}

function pixels(size, options) {
  const shapes = shapesFor(size, options || {});
  const out = Buffer.alloc(size * size * 4);
  const samples = SS * SS;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, hits = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
          let color = null;
          for (let i = shapes.length - 1; i >= 0 && !color; i--) if (shapes[i].covers(px, py)) color = shapes[i].color;
          if (color) { r += color[0]; g += color[1]; b += color[2]; hits++; }
        }
      }
      const o = (y * size + x) * 4;
      out[o] = hits ? Math.round(r / hits) : 0;
      out[o + 1] = hits ? Math.round(g / hits) : 0;
      out[o + 2] = hits ? Math.round(b / hits) : 0;
      out[o + 3] = Math.round(255 * hits / samples);
    }
  }
  return out;
}

function argb(size, options) {
  const rgba = pixels(size, options);
  const out = Buffer.alloc(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    out[i] = rgba[i + 3]; out[i + 1] = rgba[i]; out[i + 2] = rgba[i + 1]; out[i + 3] = rgba[i + 2];
  }
  return out;
}

module.exports = { pixels, argb, BLUE, CYAN, GRAY };
