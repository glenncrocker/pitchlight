// Renders preview PNGs of the mount with a ghost folder cover and phone.
// node preview.js [settings like folder-mount.js]   -> preview-*.png
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { primitives, geometries } = require('@jscad/modeling');
const { build, dims, handed, P, parseArgs } = require('./folder-mount.js');

parseArgs(process.argv.slice(2));
const body = build(P);
const { xPlate, W, rest, topEdge: T } = dims(P);
// The context objects are laid out for the left-hand model and mirrored with
// the mount; camera directions and targets are mirrored to match.
const H = (g) => handed(P, g);
const sy = P.hand ? -1 : 1;
const flip = ([x, y, z]) => [x, y * sy, z];

const box = (x0, x1, y0, y1, z0, z1) =>
  primitives.cuboid({ size: [x1 - x0, y1 - y0, z1 - z0], center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] });

// Scene in the model's use coordinates (see folder-mount.js): X towards you,
// Y towards the spine, Z up. The folder's top edge is at Z = T.
const t = P.folderT;
const musicFrom = P.margin > 0 ? P.margin : W + 2 * P.wall + 2;
const scene = [
  { g: body, c: [235, 150, 40] }, // the mount (orange)
  { g: H(box(-t, 0, 0, 230, T - 300, T)), c: [60, 60, 70] }, // left cover of the folder
  { g: H(box(0, 0.3, musicFrom, 222, T - 290, T - 12)), c: [235, 235, 225] }, // music
  { g: H(box(xPlate, xPlate + P.phoneT, P.sideClear, P.sideClear + P.phoneW, rest, rest + P.phoneL)), c: [90, 140, 220], ghost: true }, // phone
];

function tris(g) {
  const out = [];
  for (const poly of geometries.geom3.toPolygons(g)) {
    const v = poly.vertices;
    for (let i = 1; i + 1 < v.length; i++) out.push([v[0], v[i], v[i + 1]]);
  }
  return out;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const n = Math.hypot(...a) || 1; return a.map((q) => q / n); };

function render(file, { dir, upHint = [0, 0, 1], target, scale, W: IW, H: IH }) {
  const W = IW, H = IH;
  const SS = 2;
  const w = W * SS, h = H * SS;
  const zbuf = new Float32Array(w * h).fill(-Infinity);
  const img = new Uint8Array(w * h * 3).fill(255);
  // Proper (non-mirrored) orthographic camera looking from +dir towards target.
  const d = norm(dir);
  const f = d.map((q) => -q);
  const right = norm(cross(f, upHint));
  const up = cross(right, f);
  const view = (p) => { const q = sub(p, target); return [dot(q, right), dot(q, d), dot(q, up)]; };
  const light = (() => { const l = [-0.4, 0.8, 0.6]; const n = Math.hypot(...l); return l.map((a) => a / n); })();
  const ghostLayer = [];
  for (const obj of scene) {
    for (const tri of tris(obj.g)) {
      const v = tri.map(view);
      const a = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]];
      const b = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
      let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const nl = Math.hypot(...n) || 1;
      n = n.map((q) => q / nl);
      const shade = 0.35 + 0.65 * Math.abs(n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
      const col = obj.c.map((q) => Math.min(255, q * shade));
      const px = v.map(([x, y, z]) => [w / 2 + x * scale * SS, h / 2 - z * scale * SS, y]);
      raster(px, col, obj.ghost);
    }
  }
  function raster(p, col, ghost) {
    const minX = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0])));
    const maxX = Math.min(w - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
    const minY = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1])));
    const maxY = Math.min(h - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
    const d = (p[1][1] - p[2][1]) * (p[0][0] - p[2][0]) + (p[2][0] - p[1][0]) * (p[0][1] - p[2][1]);
    if (Math.abs(d) < 1e-9) return;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const l1 = ((p[1][1] - p[2][1]) * (x - p[2][0]) + (p[2][0] - p[1][0]) * (y - p[2][1])) / d;
        const l2 = ((p[2][1] - p[0][1]) * (x - p[2][0]) + (p[0][0] - p[2][0]) * (y - p[2][1])) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        const depth = l1 * p[0][2] + l2 * p[1][2] + l3 * p[2][2];
        const i = y * w + x;
        if (ghost) { ghostLayer.push([i, depth, col]); continue; }
        if (depth > zbuf[i]) {
          zbuf[i] = depth;
          img[i * 3] = col[0]; img[i * 3 + 1] = col[1]; img[i * 3 + 2] = col[2];
        }
      }
    }
  }
  // Phone drawn semi-transparent over whatever it is in front of.
  const seen = new Map();
  for (const [i, depth, col] of ghostLayer) {
    if (depth <= zbuf[i] - 0.01) continue;
    const prev = seen.get(i);
    if (prev && prev[0] >= depth) continue;
    seen.set(i, [depth, col]);
  }
  for (const [i, [, col]] of seen) {
    for (let k = 0; k < 3; k++) img[i * 3 + k] = Math.round(img[i * 3 + k] * 0.45 + col[k] * 0.55);
  }
  // Downsample and write PNG.
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) s += img[((y * SS + dy) * w + x * SS + dx) * 3 + k];
        raw[y * (W * 3 + 1) + 1 + x * 3 + k] = Math.round(s / (SS * SS));
      }
    }
  }
  fs.writeFileSync(path.join(__dirname, file), png(W, H, raw));
  console.log('wrote', file);
}

function png(W, H, raw) {
  const table = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const mid = [5, 90, T - 110];
// From where you stand, a little to the right and above.
render('preview-front.png', { dir: flip([1, 0.4, 0.3]), target: flip(mid), scale: 2.6, W: 900, H: 900 });
// The director's side: only the outside legs of the hooks show.
render('preview-director.png', { dir: flip([-1, -0.3, 0.2]), target: flip(mid), scale: 2.6, W: 900, H: 900 });
// Close-up of the mount alone: the bottom corner stops.
scene.splice(1);
render('preview-bottom.png', { dir: flip([1, 0.5, 0.6]), target: flip([8, 40, 15]), scale: 6, W: 900, H: 600 });
// A slice through the middle of the top hook, seen from the side (spine side towards you):
// shows how the top hook wraps the folder's top edge and the hood holds the phone.
const { booleans } = require('@jscad/modeling');
const slab = box(-50, 50, 39, 41, -10, T + 20);
scene.length = 0;
scene.push(
  { g: booleans.intersect(body, H(slab)), c: [235, 150, 40] },
  { g: H(box(-t, 0, 39, 41, T - 45, T)), c: [60, 60, 70] },
  { g: H(box(xPlate, xPlate + P.phoneT, 39, 41, rest, rest + P.phoneL)), c: [90, 140, 220] },
);
render('preview-section.png', { dir: flip([0, 1, 0]), target: flip([6, 40, T - 18]), scale: 14, W: 700, H: 700 });
