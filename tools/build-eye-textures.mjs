// The iris of an eye (2026-11-04): client/public/textures/figure/eye/diffuse.jpg, 256 x 256, made here (CC0). The picture is laid on a cap whose edge is the
// edge of the circle (models.tsx irisCap): a black pupil in the middle (it stays black whatever the eye's colour), a lighter collarette round it, fibres
// running out to a darker limbal ring at the rim. The eye's colour (the vertex colour) multiplies it.
// 2026-11-29 (the user: "enhance the facial textures of other NPCs ... eyes (white, iris, catchlight)"): in colour now. The collarette is warm (an amber over a blue eye makes
// the hazel middle real eyes have, over a brown one a deeper brown), the fibres are finer and run in two layers, with darker crypts between them in the middle of the iris
// and a few flecks; the limbal ring is darker and soft at its edge, and the pupil's edge is sharp.
//   node tools/build-eye-textures.mjs
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const N = 256;
const rng = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const r = rng(5);
const BINS = 160;
const fibre = Array.from({ length: BINS }, () => r());
const fine = Array.from({ length: BINS * 3 }, () => r());
// (crypts: small dark lozenges in the middle ring; flecks: a few pale specks)
const crypts = Array.from({ length: 22 }, () => ({ a: r() * Math.PI * 2, rho: 0.55 + r() * 0.2, w: 0.05 + r() * 0.05, d: 0.02 + r() * 0.025 }));
const flecks = Array.from({ length: 9 }, () => ({ a: r() * Math.PI * 2, rho: 0.5 + r() * 0.35, s: 0.012 + r() * 0.01 }));
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ring = (table, n, a) => { const f = ((a / (Math.PI * 2)) % 1 + 1) % 1 * n; const i = Math.floor(f); const t = f - i; return table[i % n] * (1 - t) + table[(i + 1) % n] * t; };
const angleGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const px = Buffer.alloc(N * N * 3);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const dx = ((x + 0.5) / N) * 2 - 1, dy = ((y + 0.5) / N) * 2 - 1;
  const rho = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
  // the fibres: a coarse layer and a fine one, bending a little as they run out
  const fib = 0.55 * ring(fibre, BINS, a + rho * 0.35) + 0.45 * ring(fine, BINS * 3, a * 1.0 - rho * 0.5);
  let v = 0.62 + 0.5 * (fib - 0.5);
  // darker toward the pupil, lighter in the middle ring
  v *= 0.8 + 0.2 * smooth(0.3, 0.5, rho);
  // the crypts and the flecks
  for (const c of crypts) { const k = Math.exp(-0.5 * ((rho - c.rho) / c.d) ** 2) * Math.exp(-0.5 * (angleGap(a, c.a) * c.rho / c.w) ** 2); v *= 1 - 0.38 * k; }
  for (const f of flecks) { const k = Math.exp(-0.5 * ((rho - f.rho) / f.s) ** 2) * Math.exp(-0.5 * (angleGap(a, f.a) * f.rho / f.s) ** 2); v += 0.3 * k; }
  // the collarette: a bright, warm, wavy ring round the pupil
  const wave = 0.46 + 0.035 * Math.sin(a * 9 + 0.6) + 0.02 * Math.sin(a * 17);
  const coll = Math.exp(-0.5 * ((rho - wave) / 0.055) ** 2);
  v += 0.22 * coll;
  // the limbal ring, soft at its edge
  v *= 1 - 0.62 * smooth(0.8, 0.98, rho);
  // the pupil, sharp
  const pupil = 1 - smooth(0.285, 0.305, rho);
  const g = Math.max(0, Math.min(1.15, v)) * (1 - 0.97 * pupil);
  // (the warm middle: amber over the collarette and inside it, the eye's colour beyond)
  const warm = smooth(0.62, 0.36, rho) * (1 - pupil);
  const col = [g * (1 + 0.12 * warm), g * (1 - 0.03 * warm), g * (1 - 0.32 * warm)];
  const k = (y * N + x) * 3;
  for (let c = 0; c < 3; c++) px[k + c] = Math.round(Math.max(0, Math.min(1, col[c])) * 255);
}
const out = path.resolve("client/public/textures/figure/eye");
fs.mkdirSync(out, { recursive: true });
await sharp(px, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toFile(path.join(out, "diffuse.jpg"));
console.log("ok eye");
