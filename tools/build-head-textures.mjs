// The texture set of the heads (2026-11-04): client/public/textures/figure/head/{diffuse,normal}.jpg, 2048 x 2048, the atlas tools/blender/build-head.py lays out
// (its CELLS, written to <maps>/atlas.json): the masculine head's map on the top left (1024), the feminine on the top right, and under them in 512 cells the heads with
// a snout (muzzle, long, short, pig, flat). Made from what that script bakes
//   node tools/build-head-textures.mjs [<maps-dir>] [--scans]     (default tools/refs/cache/head-maps)
// normal: the baked tangent-space normals of the high head (lids, folds, lips, a nose pad and its nostrils) with the fine pores of figure/face laid over them
// 2026-11-05 (the user: "borrow HEAVILY from this image ... duplicated eyebrows, weird expressions"): the people's four heads took their colour from photograph scans (tools/face-scans.mjs:
// the lips, the shade of the nostrils, the flush of the cheeks, the grain of real skin, divided by the skin's own colour, with the eyes and the brows taken out). That is `--scans` now.
// 2026-11-29 (the user: "We need to enhance the facial textures of other NPCs"): the four faces are painted here, at the atlas' own size, in the face plane (`paint`): the scans gave the
// 55 pixels between the eyes of the reference sheet 170 of the atlas and smeared, and their own lighting made a face paler than its neck and the men's jaws blue. Over the Blender run's
// lips, nostrils and mouth line: the sockets of the eyes in shade with the crease of the lid, the trough under the eye, the flush of the cheeks, the nose and the chin, a warmer forehead,
// the bed under the brows, a stippled shadow of stubble on the men's lower face (more on the second), the occlusion and the grain of the skin; and the face brought to the tone of the
// skin round it, so that a head is the tone of its neck (the head finish's lift against the skin finish's: SKIN_MATCH).
// diffuse: a PALE map (the vertex colour, the skin, multiplies it)
// marks (2026-11-29): client/public/textures/figure/marks/marks.webp, 1024 x 1024, RGBA: the patterns of a face's markings (models.tsx Marks, markGeometry), white, in their alpha:
// MARK_GRID by MARK_GRID cells, each the part of a head's cell the face takes (MARK_RECT) in the same face plane, three of each family (MARK_FAMILIES): a Togruta's white pigment, ink
// lines (Zabrak, Rattataki, Sith), a Mirialan's geometric tattoos, a Kiffar's clan stripe, a Pantoran's yellow marks. Original designs in the films' way, not copies of anyone's.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { available as sheet, facePlane } from "./face-scans.mjs";

const args = process.argv.slice(2);
const MAPS = path.resolve(args.find((a) => !a.startsWith("--")) ?? "tools/refs/cache/head-maps");
const scans = sheet && args.includes("--scans");
const OUT = path.resolve("client/public/textures/figure/head");
const MARKS_OUT = path.resolve("client/public/textures/figure/marks");
const FACE = path.resolve("client/public/textures/figure/face");
const A = 2048;
const atlas = JSON.parse(fs.readFileSync(path.join(MAPS, "atlas.json"), "utf8"));

const raw = async (file, size, channels = 3) => {
  const { data, info } = await sharp(file).resize(size, size, { fit: "fill" }).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== channels) throw new Error(`${file}: ${info.channels} channels`);
  return data;
};
const poreNormal = await raw(path.join(FACE, "normal.jpg"), 512);
const poreLight = await raw(path.join(FACE, "diffuse.jpg"), 512);
// Pores: tiles of the face set (made for 0.2 m) across a cell: 1.7 across a head's, 1 across a snout's (a smaller map of a smaller face)
const pore = (buf, x, y, size, tiles, c) => buf[(((Math.floor((y * tiles * 512) / size) % 512) * 512) + (Math.floor((x * tiles * 512) / size) % 512)) * 3 + c];

// The head's face plane at a texel of its cell (the same as build-head.py `paint`: the columns crowd to the front, the rows to the middle, the jaw tapers)
const BX = 0.100, BY = 0.118;
function planeOf(u, v, fem) {
  const t = -Math.PI + 2 * Math.PI * u;
  const a = Math.abs(t) / Math.PI;
  const ph = Math.sign(t) * Math.PI * a * (0.55 + 0.45 * a * a);
  const tt = Math.PI * (1 - v);
  const th = tt + 0.12 * Math.sin(2 * tt);
  const dy = Math.cos(th), dx = Math.sin(th) * Math.sin(ph);
  const l0 = Math.max(0, Math.min(1, (dy + 0.05) / -0.9));
  const low = l0 * l0 * (3 - 2 * l0);
  // (`front`: how far the texel faces forward; the plane is the same for the back of the head, which took the face's lips and nostrils too, 2026-11-05)
  return { x: dx * BX * (1 - (0.24 + 0.06 * fem) * low), y: dy * BY - 0.012 * low, front: smoothstep(-0.05, 0.3, Math.cos(ph)) };
}
// A soft brow bed under where the hair cards lie (build-hair.py BROWS): a slight darkening along the arch, 1 at the middle of it
function bed(x, y) {
  const ax = Math.abs(x);
  const s = (ax - 0.019) / 0.046;
  if (s < -0.1 || s > 1.15) return 0;
  const yb = 0.0395 + 0.0070 * Math.sin(Math.PI * Math.min(1, Math.max(0, s) * 1.1) ** 0.9) - 0.004 * Math.max(0, s) ** 3;
  return Math.exp(-0.5 * ((y - yb) / 0.0042) ** 2) * (1 - smoothstep(0.7, 1.15, s)) * smoothstep(-0.1, 0.2, s);
}
const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const g2 = (x, y, cx, cy, sx, sy) => Math.exp(-0.5 * ((x - cx) / sx) ** 2 - 0.5 * ((y - cy) / sy) ** 2);
// (a hash of a cell of the plane, 0..1: the stipple of stubble)
const hash = (i, j) => { let h = (i * 374761393 + j * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const HUMAN = new Set(["m", "m2", "f", "f2"]);
// The head finish's lift and the skin finish's, and the skin set's mean (textures/figure/skin: 0.894): a face is the tone of its neck at this mean
const SKIN_MATCH = (0.894 * 1.1) / 1.07;
// How much stubble each face has (the second masculine face more), and how flushed
const STUBBLE = { m: 0.32, m2: 0.75, f: 0, f2: 0 };
// How far the nose stands out of the face at a point of the plane (metres): build-head.py `relief`'s nose (its bridge to the tip, the tip's bulb and the
// wings), with each face's own nose (TYPES there). No stubble grows where the nose stands out (2026-12-03, the user: "it looks like we have stubble
// drawn on the tip of the nose - this is wrong": the band over the upper lip began where the underside of the nose curves down to the lip)
const NOSE = { m: { nw: 1.0, nh: 1.22, ny: 0.0 }, m2: { nw: 1.18, nh: 1.34, ny: -0.002 }, f: { nw: 0.96, nh: 1.18, ny: 0.0 }, f2: { nw: 0.86, nh: 1.1, ny: 0.002 } };
function noseOut(name, x, y) {
  const T = NOSE[name];
  if (!T) return 0;
  const fem = name.startsWith("f") ? 1 : 0;
  const ns = (1 - 0.1 * fem) * T.nh;
  const base = -0.019 + T.ny;
  const t = Math.max(0, Math.min(1, (0.03 - y) / (0.03 - base)));
  let ridge = (0.004 + 0.0105 * t ** 1.1) * Math.exp(-0.5 * (x / ((0.0085 + 0.007 * t) * T.nw)) ** 2);
  if (y < base) ridge *= Math.exp(-(((y - base) / 0.0085) ** 2));
  else if (y > 0.03) ridge *= Math.exp(-(((y - 0.03) / 0.007) ** 2));
  const bulb = 0.0045 * ns * Math.exp(-0.5 * (x / (0.01 * T.nw)) ** 2 - 0.5 * ((y - (-0.018 + T.ny)) / 0.0075) ** 2);
  const wings = 0.005 * ns * Math.exp(-0.5 * ((Math.abs(x) - 0.015 * T.nw) / 0.0075) ** 2 - 0.5 * ((y - (-0.0225 + T.ny)) / 0.0065) ** 2);
  return ridge * ns + bulb + wings;
}
const FLUSH = { m: 0.75, m2: 0.65, f: 1, f2: 0.9 };

// A painted face at a point of its plane: the multiplier of the skin's own colour (1 is the skin), before the occlusion and the grain. `cr` is the Blender run's colour there over its
// plain (its lips, nostrils and mouth line)
function paint(name, x, y, cr) {
  const fem = name.startsWith("f");
  const ax = Math.abs(x);
  const m = [1, 1, 1];
  const mul = (r, g, b) => { m[0] *= r; m[1] *= g; m[2] *= b; };
  // The sockets of the eyes, a cool shade; the crease of the upper lid; the trough under the eye
  const sock = g2(ax, y, 0.038, 0.006, 0.015, 0.0095);
  mul(1 - 0.06 * sock, 1 - 0.068 * sock, 1 - 0.052 * sock);
  const win = smoothstep(0.02, 0.026, ax) * (1 - smoothstep(0.052, 0.058, ax));
  const yc = 0.0215 + 0.0035 * (1 - ((ax - 0.038) / 0.02) ** 2);
  const crease = Math.exp(-0.5 * ((y - yc) / 0.0016) ** 2) * win;
  mul(1 - 0.06 * crease, 1 - 0.075 * crease, 1 - 0.08 * crease);
  const yt = -0.0035 - 0.002 * (1 - ((ax - 0.036) / 0.018) ** 2);
  const trough = Math.exp(-0.5 * ((y - yt) / 0.003) ** 2) * win;
  mul(1 - 0.035 * trough, 1 - 0.045 * trough, 1 - 0.03 * trough);
  // The flush of the cheeks, the nose (its tip and wings) and the chin; a warmer forehead
  const k = FLUSH[name] ?? 0.8;
  const cheek = g2(ax, y, 0.05, -0.02, 0.016, 0.014) * k;
  mul(1 + 0.03 * cheek, 1 - 0.07 * cheek, 1 - 0.065 * cheek);
  const nose = g2(x, y, 0, -0.016, 0.009, 0.008) + 0.7 * g2(ax, y, 0.012, -0.022, 0.005, 0.004);
  mul(1 + 0.02 * nose, 1 - 0.06 * nose, 1 - 0.055 * nose);
  const chin = g2(x, y, 0, -0.084, 0.013, 0.01);
  mul(1 + 0.01 * chin, 1 - 0.035 * chin, 1 - 0.03 * chin);
  const brow = g2(x, y, 0, 0.062, 0.03, 0.02);
  mul(1 + 0.012 * brow, 1 + 0.008 * brow, 1 - 0.015 * brow);
  // The bed under the brows (the cards lie over it)
  const b = bed(x, y);
  mul(1 - 0.1 * b, 1 - 0.11 * b, 1 - 0.1 * b);
  // The lips (the Blender run's, a little deeper on a woman's face), with a light on the lower lip; the nostrils and the mouth's line as it painted them
  const mouth = smoothstep(0.034, 0.03, ax) * smoothstep(-0.066, -0.062, y) * (1 - smoothstep(-0.042, -0.038, y));
  if (mouth > 0) {
    const deep = fem ? 1.3 : 0.95;
    for (let c = 0; c < 3; c++) m[c] *= 1 + (Math.pow(cr[c], deep) - 1) * mouth;
    const shine = g2(x, y, 0, -0.0555, 0.01, 0.0025) * mouth;
    mul(1 + 0.05 * shine, 1 + 0.05 * shine, 1 + 0.05 * shine);
  }
  const nostril = smoothstep(0.022, 0.018, ax) * smoothstep(-0.033, -0.03, y) * (1 - smoothstep(-0.018, -0.015, y));
  if (nostril > 0) for (let c = 0; c < 3; c++) m[c] *= 1 + (cr[c] - 1) * nostril;
  // Stubble on a man's lower face: under the line from the ear to the wing of the nose, above the jaw, on the upper lip; not on the lips; stippled at half a millimetre
  const st = STUBBLE[name] ?? 0;
  if (st > 0) {
    const edge = ax < 0.02 ? -0.031 : -0.031 + ((ax - 0.02) / 0.065) * 0.028;
    const below = 1 - smoothstep(edge - 0.012, edge + 0.003, y);
    const upper = smoothstep(0.03, 0.016, ax) * smoothstep(-0.049, -0.043, y) * (1 - smoothstep(-0.034, -0.029, y));
    const red = Math.max(0, Math.min(1, (cr[0] - cr[1]) * 6));
    const clear = 1 - smoothstep(0.0004, 0.0012, noseOut(name, x, y));
    const zone = Math.max(below * smoothstep(-0.112, -0.098, y) * (1 - smoothstep(0.072, 0.09, ax)), upper) * (1 - red) * (1 - nostril) * clear;
    if (zone > 0.001) {
      const dot = hash(Math.floor((x + 1) / 0.0004), Math.floor((y + 1) / 0.0004)) < 0.38 ? 1 : 0;
      const s = zone * st * (0.45 + 0.55 * dot);
      mul(1 - 0.1 * s, 1 - 0.095 * s, 1 - 0.07 * s);
    }
  }
  return m;
}

const atlasN = Buffer.alloc(A * A * 3, 0);
const atlasD = Buffer.alloc(A * A * 3, 0);
// (the rest of the atlas, where no head is: flat normals and a mid pale)
for (let i = 0; i < A * A; i++) { atlasN[i * 3] = 128; atlasN[i * 3 + 1] = 128; atlasN[i * 3 + 2] = 255; atlasD[i * 3] = atlasD[i * 3 + 1] = atlasD[i * 3 + 2] = 230; }
const humanPixels = [];
let sumD = 0, countD = 0;
for (const [name, { cell, size }] of Object.entries(atlas)) {
  const [u0, v0, du, dv] = cell;
  const normal = await raw(path.join(MAPS, `head_${name}_normal.png`), size);
  const ao = await raw(path.join(MAPS, `head_${name}_ao.png`), size);
  const color = await raw(path.join(MAPS, `head_${name}_color.png`), size);
  const tiles = size >= 768 ? (1.7 * size) / 1024 : 1.0;
  const human = HUMAN.has(name);
  const photo = scans && human ? await facePlane(name) : null;
  const fem = name.startsWith("f") ? 1 : 0;
  // (the plain of the Blender run's colour map: its corner)
  const plain = [color[0] / 255, color[1] / 255, color[2] / 255];
  // the cell's place in the picture: u to the right, v up from the bottom
  const px0 = Math.round(u0 * A), py0 = Math.round((1 - v0 - dv) * A);
  // (a painted face: worked out first, then brought to the tone of the skin round it over the face)
  const painted = human && !photo ? new Float32Array(size * size * 3) : null;
  let faceSum = 0, faceN = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 3;
      const o = ((py0 + y) * A + px0 + x) * 3;
      const bx = normal[i] / 127.5 - 1, by = normal[i + 1] / 127.5 - 1, bz = normal[i + 2] / 127.5 - 1;
      const sx = pore(poreNormal, x, y, size, tiles, 0) / 127.5 - 1, sy = pore(poreNormal, x, y, size, tiles, 1) / 127.5 - 1;
      const nx = bx + 0.75 * sx, ny = by + 0.75 * sy, nz = bz;
      const l = Math.hypot(nx, ny, nz) || 1;
      atlasN[o] = Math.round(((nx / l) * 0.5 + 0.5) * 255);
      atlasN[o + 1] = Math.round(((ny / l) * 0.5 + 0.5) * 255);
      atlasN[o + 2] = Math.round(((nz / l) * 0.5 + 0.5) * 255);
      const occ = Math.max(0, Math.min(1, 1 - (1 - ao[i] / 255) * 1.5));
      const mottle = pore(poreLight, x, y, size, tiles, 1) / 255 / 0.9;
      if (painted) {
        const p = planeOf((x + 0.5) / size, 1 - (y + 0.5) / size, fem);
        const cr = [0, 1, 2].map((c) => color[i + c] / 255 / plain[c]);
        const m = paint(name, p.x, p.y, cr).map((v) => 1 + (v - 1) * p.front);
        for (let c = 0; c < 3; c++) painted[i + c] = m[c];
        if (p.front > 0.5 && Math.abs(p.x) < 0.08 && p.y > -0.1 && p.y < 0.09) { faceSum += (m[0] * 0.3 + m[1] * 0.59 + m[2] * 0.11); faceN++; }
        continue;
      }
      // (a person's head from the scans: the photograph's colour, a bed under the brows, the occlusion lighter (the photograph has its own shading), a lighter mottle)
      let ratio = null;
      let shade = 0.82 + 0.18 * occ, grain = 0.55 + 0.45 * mottle;
      if (photo) {
        const p = planeOf((x + 0.5) / size, 1 - (y + 0.5) / size, fem);
        ratio = (photo.at(p.x, p.y) ?? [1, 1, 1]).map((r) => 1 + (r - 1) * p.front);
        const bd = 1 - 0.16 * bed(p.x, p.y) * p.front;
        ratio = ratio.map((r) => r * bd * 0.93);
        shade = 0.95 + 0.05 * occ;
        grain = 0.82 + 0.18 * mottle;
      }
      for (let c = 0; c < 3; c++) {
        const val = (ratio ? ratio[c] : color[i + c] / 255) * shade * grain;
        atlasD[o + c] = Math.max(0, Math.min(255, Math.round(val * 255)));
        if (!human) { sumD += atlasD[o + c]; countD++; }
      }
      if (human) humanPixels.push(o);
    }
  }
  if (painted) {
    // (the face's layers average 1 over the face, so that it is no paler or darker than the skin round it; then the occlusion, softened, and the grain)
    const level = faceN ? faceSum / faceN : 1;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 3;
      const o = ((py0 + y) * A + px0 + x) * 3;
      const occ = Math.max(0, Math.min(1, 1 - (1 - ao[i] / 255) * 1.5));
      const mottle = pore(poreLight, x, y, size, tiles, 1) / 255 / 0.9;
      const shade = 0.88 + 0.12 * occ, grain = 0.86 + 0.14 * mottle;
      for (let c = 0; c < 3; c++) atlasD[o + c] = Math.max(0, Math.min(255, Math.round((painted[i + c] / level) * shade * grain * 255)));
      humanPixels.push(o);
    }
  }
}
// (the snouts' cells brought to a mean of about 0.9; the people's to the skin's, SKIN_MATCH, so that a face is the tone of its neck)
const mean = countD ? sumD / (countD * 255) : 0.9;
const gain = Math.min(1.25, 0.9 / mean);
const people = new Set(humanPixels);
let hs = 0;
for (const o of people) hs += atlasD[o] * 0.3 + atlasD[o + 1] * 0.59 + atlasD[o + 2] * 0.11;
const hgain = people.size ? SKIN_MATCH / (hs / people.size / 255) : 1;
for (let o = 0; o < atlasD.length; o += 3) {
  const k = people.has(o) ? hgain : gain;
  for (let c = 0; c < 3; c++) atlasD[o + c] = Math.min(255, Math.round(atlasD[o + c] * k));
}
fs.mkdirSync(OUT, { recursive: true });
await sharp(atlasN, { raw: { width: A, height: A, channels: 3 } }).jpeg({ quality: 85, chromaSubsampling: "4:4:4" }).toFile(path.join(OUT, "normal.jpg"));
await sharp(atlasD, { raw: { width: A, height: A, channels: 3 } }).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toFile(path.join(OUT, "diffuse.jpg"));
console.log("ok head textures", Object.keys(atlas).join(" "), scans ? "(scans)" : "(painted)", "snouts' gain", gain.toFixed(3), "people's gain", hgain.toFixed(3));

// ---- The markings' patterns ------------------------------------------------------------------------------------------------------------------------------------------------
// (as models.tsx MARK_GRID, MARK_RECT, MARK_FAMILIES)
const MARK_GRID = 4;
const MARK_RECT = { u0: 0.19, u1: 0.81, v0: 0.14, v1: 0.82 };
const S = 256;
const MA = MARK_GRID * S;
// Shapes in the face plane (metres, x across, y up; the eyes at (±0.038, 0.008), the nostrils at -0.024, the mouth's line at -0.051, the chin at -0.087): signed distances,
// negative inside
const segD = (x, y, ax, ay, bx, by) => {
  const [dx, dy, px, py] = [bx - ax, by - ay, x - ax, y - ay];
  const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
  return [Math.hypot(px - dx * t, py - dy * t), t];
};
// A stroke along points, its half width going from r0 to r1
const stroke = (pts, r0, r1 = r0) => (x, y) => {
  let best = Infinity;
  const total = pts.length - 1;
  for (let i = 0; i < total; i++) {
    const [d, t] = segD(x, y, ...pts[i], ...pts[i + 1]);
    const r = r0 + (r1 - r0) * ((i + t) / total);
    best = Math.min(best, d - r);
  }
  return best;
};
const ellipse = (cx, cy, rx, ry) => (x, y) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
const diamond = (cx, cy, r) => (x, y) => (Math.abs(x - cx) + Math.abs(y - cy) - r) * 0.7071;
const square = (cx, cy, r) => (x, y) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) - r;
const union = (...fs) => (x, y) => Math.min(...fs.map((f) => f(x, y)));
const cut = (a, b) => (x, y) => Math.max(a(x, y), -b(x, y));
// (mirrored: the shape on both sides of the face)
const both = (f) => (x, y) => f(Math.abs(x), y);
// A convex polygon (its corners clockwise or anticlockwise): the farthest of its edges' lines, outward
const poly = (pts) => {
  const area = pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const sign = area > 0 ? 1 : -1;
  return (x, y) => Math.max(...pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const len = Math.hypot(ex, ey) || 1;
    return (sign * (ex * (y - p[1]) - ey * (x - p[0]))) / -len;
  }));
};
const DEG = Math.PI / 180;
const PATTERNS = {
  // A Togruta's white: up from the brows toward the montrals and a sweep under the eyes; round the eyes to the temples with a line up the forehead; crescents on the cheekbones
  // with flames up from the inner brows
  pigment: [
    union(both(stroke([[0.02, 0.024], [0.04, 0.036], [0.058, 0.058], [0.066, 0.086]], 0.0095, 0.0025)), both(stroke([[0.026, -0.006], [0.045, -0.014], [0.06, -0.004], [0.073, 0.012]], 0.0055, 0.002)), stroke([[0, -0.064], [0, -0.074], [0, -0.088]], 0.0018, 0.0105)),
    union(both(cut(ellipse(0.04, 0.009, 0.03, 0.021), ellipse(0.04, 0.009, 0.019, 0.011))), both(stroke([[0.064, 0.014], [0.08, 0.036]], 0.006, 0.002)), stroke([[0, 0.03], [0, 0.076]], 0.004, 0.0015), stroke([[0, -0.066], [0, -0.09]], 0.0015, 0.008)),
    union(both(stroke([[0.028, -0.009], [0.042, -0.017], [0.058, -0.016], [0.07, -0.004]], 0.0062, 0.002)), both(stroke([[0.018, 0.028], [0.034, 0.042], [0.05, 0.07]], 0.0058, 0.0016)), stroke([[0, -0.07], [0, -0.09]], 0.0055, 0.0015)),
  ],
  // Ink lines: rays from the eyes over the brow and down the cheeks, with lines on the chin; a band across the eyes, pointed below, a line down the chin and two on the
  // forehead; chevrons on the forehead, slashes on the cheeks and dots on the chin
  ink: [
    union(
      ...[0.022, 0.034, 0.046].map((cx) => both(stroke([[cx, 0.046], [cx + (cx - 0.034) * 0.6, 0.088]], 0.0034, 0.0012))),
      ...[0.03, 0.042].map((cx) => both(stroke([[cx, -0.012], [cx + 0.008, -0.04]], 0.003, 0.001))),
      ...[-0.011, 0, 0.011].map((cx) => stroke([[cx, -0.066], [cx, -0.092]], 0.0026, 0.0012)),
    ),
    union(
      (x, y) => Math.max(Math.abs(x) - 0.082, Math.abs(y - 0.009) - 0.0105),
      ...[0.02, 0.05].map((cx) => both(poly([[cx - 0.008, -0.001], [cx, -0.02], [cx + 0.008, -0.001]]))),
      stroke([[0, -0.062], [0, -0.095]], 0.003, 0.0018),
      both(stroke([[0.012, 0.04], [0.012, 0.07]], 0.003, 0.0018)),
    ),
    union(
      ...[0.035, 0.048, 0.061].map((y0) => both(stroke([[0, y0], [0.03, y0 + 0.02]], 0.0024))),
      ...[0, 0.008].map((o) => both(stroke([[0.03 + o, -0.01], [0.058 + o, -0.04]], 0.002, 0.0012))),
      ellipse(0, -0.075, 0.003, 0.003), ellipse(0.012, -0.083, 0.0028, 0.0028), ellipse(-0.012, -0.083, 0.0028, 0.0028),
    ),
  ],
  // A Mirialan's geometric tattoos: a row of diamonds across the chin and under each eye; a band of squares across the bridge of the nose; columns of diamonds on the cheekbones
  // and the chin, and one between the brows
  geometric: [
    union(...[-0.026, -0.013, 0, 0.013, 0.026].map((cx) => diamond(cx, -0.082, 0.0062)), ...[0.028, 0.042, 0.056].map((cx) => both(diamond(cx, -0.012, 0.0046)))),
    union(...Array.from({ length: 11 }, (_, i) => square(-0.065 + i * 0.013, -0.002, 0.0045)), diamond(0, -0.084, 0.0075)),
    union(...[-0.008, -0.022, -0.036].map((cy) => both(diamond(0.052, cy, 0.0058))), ...[-0.07, -0.082, -0.094].map((cy) => diamond(0, cy, 0.005)), diamond(0, 0.03, 0.0055)),
  ],
  // A Kiffar's clan stripe: across the face under the eyes, over the bridge of the nose; higher, across the eyes, with a bar on the chin; two thin ones
  stripe: [
    (x, y) => Math.max(Math.abs(x) - 0.086, Math.abs(y + 0.001 + 0.3 * (x * x)) - 0.0046),
    union((x, y) => Math.max(Math.abs(x) - 0.08, Math.abs(y - 0.007) - 0.0042), stroke([[-0.01, -0.082], [0.01, -0.082]], 0.0035)),
    union((x, y) => Math.max(Math.abs(x) - 0.084, Math.abs(y + 0.003) - 0.0017), (x, y) => Math.max(Math.abs(x) - 0.082, Math.abs(y + 0.0135) - 0.0017)),
  ],
  // A Pantoran's yellow marks on the forehead and cheeks: two bars down each cheek and one on the forehead; a bar across the forehead and dots under the eyes; chevrons on the
  // cheeks and a dot on the chin
  dots: [
    union(both(stroke([[0.044, -0.008], [0.044, -0.03]], 0.0022)), both(stroke([[0.054, -0.008], [0.054, -0.03]], 0.0022)), stroke([[0, 0.045], [0, 0.066]], 0.0025)),
    union(stroke([[-0.03, 0.055], [0.03, 0.055]], 0.003), ...[0.03, 0.04, 0.05].map((cx) => both(ellipse(cx, -0.012, 0.0028, 0.0028)))),
    union(both(stroke([[0.062, -0.006], [0.046, -0.018], [0.062, -0.03]], 0.0026)), ellipse(0, -0.082, 0.0035, 0.0035)),
  ],
};
const FAMILIES = ["pigment", "ink", "geometric", "stripe", "dots"];
const marks = Buffer.alloc(MA * MA * 4, 0);
// (an edge a little under a texel's width, so that the cut-out's edge is smooth where the picture is sampled between texels)
const EDGE = ((MARK_RECT.u1 - MARK_RECT.u0) * 2 * Math.PI * BX * 0.55) / S;
FAMILIES.forEach((family, fi) => PATTERNS[family].forEach((shape, vi) => {
  const cell = fi * 3 + vi;
  const [cx, cy] = [cell % MARK_GRID, Math.floor(cell / MARK_GRID)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const a = (x + 0.5) / S, b = 1 - (y + 0.5) / S;
    const p = planeOf(MARK_RECT.u0 + a * (MARK_RECT.u1 - MARK_RECT.u0), MARK_RECT.v0 + b * (MARK_RECT.v1 - MARK_RECT.v0), 0.5);
    const d = shape(p.x, p.y);
    const alpha = smoothstep(EDGE, -EDGE, d) * smoothstep(0.35, 0.6, p.front);
    const o = (((MARK_GRID - 1 - cy) * S + y) * MA + cx * S + x) * 4;
    marks[o] = marks[o + 1] = marks[o + 2] = 255;
    marks[o + 3] = Math.round(alpha * 255);
  }
}));
fs.mkdirSync(MARKS_OUT, { recursive: true });
await sharp(marks, { raw: { width: MA, height: MA, channels: 4 } }).webp({ quality: 90, alphaQuality: 100, lossless: false }).toFile(path.join(MARKS_OUT, "marks.webp"));
console.log("ok marks", FAMILIES.join(" "));
