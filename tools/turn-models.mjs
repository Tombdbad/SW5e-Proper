// Turns models half a turn about the upright axis (x and z negated), in place, by turning the nodes under the scene: for a pack whose
// models point the wrong way. The loader bakes node transforms into the vertices (interiors/assets.ts geometryOf), so nothing else changes.
// Usage: node tools/turn-models.mjs <dir> <name,name,...>     (names without ".glb"; each also turns its ".lod.glb")
// Run it once for a file: a second run turns it back. 2026-10-21: the Blaster Kit's eighteen blasters (kenney-blaster/blaster-a..r) came
// with their barrels to -z, where the game holds, hangs and aims every weapon with the barrel to +z (checked on renders: the grips rake back
// toward +z); they were turned with `node tools/turn-models.mjs client/public/assets/kenney-blaster blaster-a,blaster-b,...,blaster-r`.
//
// With --outward first, it turns no model but sets inside-out pieces right way out: every closed piece of a mesh (its triangles joined by
// shared corners, with no open edge) whose faces enclose a negative volume has its triangles' winding reversed and its normals negated, so
// its faces point out. The game draws only the faces turned toward the eye, so an inside-out piece is seen through from outside: the user,
// 2026-12-03, "bowcasters are transparent in places" (the stock of both bowcasters, the atlatl's bar, both pairs of boots, the holster and the
// shoulder cannon were). Usage: node tools/turn-models.mjs --outward <dir> <name,name,...>; or --outward --all to check every item model
// of shared/art/itemModels.json. A second run changes nothing.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import fs from "node:fs";
import path from "node:path";

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const args = process.argv.slice(2);
const outward = args[0] === "--outward";
if (outward) args.shift();

// The closed pieces of a primitive that are inside out, as lists of the first index of each of their triangles
function insideOut(prim) {
  const pos = prim.getAttribute("POSITION");
  const idx = prim.getIndices();
  const count = idx ? idx.getCount() : pos.getCount();
  const at = (k) => (idx ? idx.getScalar(k) : k);
  const corner = new Map();
  const id = (i) => { const k = pos.getElement(i, []).join(","); if (!corner.has(k)) corner.set(k, corner.size); return corner.get(k); };
  const parent = [];
  const root = (x) => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x; };
  const tris = [];
  for (let t = 0; t + 2 < count; t += 3) {
    const v = [id(at(t)), id(at(t + 1)), id(at(t + 2))];
    for (const x of v) if (parent[x] === undefined) parent[x] = x;
    parent[root(v[1])] = root(v[0]);
    parent[root(v[2])] = root(v[0]);
    tris.push([t, v]);
  }
  const edges = new Map();
  const edge = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const [, v] of tris) for (let e = 0; e < 3; e++) { const k = edge(v[e], v[(e + 1) % 3]); edges.set(k, (edges.get(k) ?? 0) + 1); }
  const pieces = new Map();
  for (const [t, v] of tris) {
    const r = root(v[0]);
    if (!pieces.has(r)) pieces.set(r, { volume: 0, open: false, tris: [] });
    const p = pieces.get(r);
    const [a, b, c] = [pos.getElement(at(t), []), pos.getElement(at(t + 1), []), pos.getElement(at(t + 2), [])];
    p.volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (let e = 0; e < 3; e++) if (edges.get(edge(v[e], v[(e + 1) % 3])) !== 2) p.open = true;
    p.tris.push(t);
  }
  return [...pieces.values()].filter((p) => !p.open && p.volume < 0).map((p) => p.tris);
}

async function setOutward(full) {
  const doc = await io.read(full);
  let flipped = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    const pieces = insideOut(prim);
    if (!pieces.length) continue;
    const idx = prim.getIndices();
    if (!idx) throw new Error(`${full}: a mesh without indices`);
    const normal = prim.getAttribute("NORMAL");
    const turned = new Set();
    for (const piece of pieces) for (const t of piece) {
      const [b, c] = [idx.getScalar(t + 1), idx.getScalar(t + 2)];
      idx.setScalar(t + 1, c);
      idx.setScalar(t + 2, b);
      for (const v of [idx.getScalar(t), b, c]) turned.add(v);
      flipped++;
    }
    if (normal) for (const v of turned) normal.setElement(v, normal.getElement(v, []).map((x) => -x));
  }
  if (flipped) await io.write(full, doc);
  return flipped;
}

if (outward) {
  const [dir, names] = args;
  const files = dir === "--all"
    ? Object.entries(JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "../shared/art/itemModels.json"), "utf8"))).map(([name, m]) => path.join("client/public/assets", m.pack, name))
    : names.split(",").map((name) => path.join(dir, name));
  for (const base of files) for (const file of [`${base}.glb`, `${base}.lod.glb`]) {
    if (!fs.existsSync(file)) continue;
    const n = await setOutward(file);
    if (n) console.log("outward", file, n, "triangles");
  }
} else {
  const [dir, names] = args;
  if (!dir || !names) throw new Error("usage: turn-models.mjs [--outward] <dir> <name,name,...>");
  for (const name of names.split(",")) {
    for (const file of [`${name}.glb`, `${name}.lod.glb`]) {
      const full = path.join(dir, file);
      if (!fs.existsSync(full)) continue;
      const doc = await io.read(full);
      for (const scene of doc.getRoot().listScenes()) {
        for (const node of scene.listChildren()) {
          const [x, y, z, w] = node.getRotation();
          // (0,1,0,0) * (x,y,z,w) = (w*0 + 0*x + 1*z - 0*y, w*1 + 0*y + 0*z - 0*x ... ) written out below
          node.setRotation([z, w, -x, -y]);
          const [tx, ty, tz] = node.getTranslation();
          node.setTranslation([-tx, ty, -tz]);
        }
      }
      await io.write(full, doc);
      console.log("turned", file);
    }
  }
}
