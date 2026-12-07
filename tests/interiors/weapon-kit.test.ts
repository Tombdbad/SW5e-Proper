import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { piecesOf, setGunParts, type CreatureParts } from "../../client/src/components/Map/interiors/body";
import { DESIGN_OF, KIT, PAINT, PER_METRE, gunGeometry, kitWeaponOf } from "../../client/src/components/Map/interiors/weapons";
import { handOf, wantsOf, type Gear } from "../../client/src/components/Map/interiors/gear";
import { holdAt } from "../../client/src/components/Map/interiors/anchors";

// The hand-held weapons built whole (2026-11-05 the blasters; the user: weapon components assembled without floating parts, characters that hold them correctly, scopes of
// several zooms), and since 2026-12-07 every gun, blade and hafted weapon of the books, each its own (the user: "the hand held weapons all look very similar")
const dir = path.resolve(import.meta.dirname, "../../client/public/figures");
const piecesFrom = (name: string): Promise<CreatureParts> => {
  const buf = fs.readFileSync(path.join(dir, name));
  return new Promise((resolve, reject) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "", (g) => resolve(piecesOf(g.scene)), reject));
};
const trianglesOf = (p: Record<number, THREE.BufferGeometry>) => Object.values(p).reduce((n, g) => n + g.index!.count / 3, 0);
const boxOf = (p: Record<number, THREE.BufferGeometry>) => { const b = new THREE.Box3(); for (const g of Object.values(p)) { g.computeBoundingBox(); b.union(g.boundingBox!); } return b; };
const GUNS = Object.keys(KIT).filter((n) => n.startsWith("gun_"));
const MELEE = Object.keys(KIT).filter((n) => n.startsWith("melee_"));
const SCOPES = ["scope_2x", "scope_3x", "scope_4x", "scope_6x"];
const equipment: { name: string; equipmentCategory: string; weaponClassification?: string }[] = JSON.parse(fs.readFileSync("shared/data/sw5e/equipment.json", "utf8"));

// The pieces of a model (joined by shared vertices) and whether each touches the rest by its box: a kit's pieces sink into one another rather than share vertices
function floating(part: Record<number, THREE.BufferGeometry>): number[][] {
  const key = (v: number[]) => v.map((x) => Math.round(x * 1e4)).join(",");
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const id = (v: number[]) => { const k = key(v); if (!ids.has(k)) { ids.set(k, parent.length); parent.push(parent.length); } return ids.get(k)!; };
  const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const points: number[][] = [];
  for (const g of Object.values(part)) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const index = g.index!;
    const of = Array.from({ length: pos.count }, (_, i) => { const v = [pos.getX(i), pos.getY(i), pos.getZ(i)]; points.push(v); return id(v); });
    for (let i = 0; i < index.count; i += 3) {
      const r = find(of[index.getX(i)]);
      parent[find(of[index.getX(i + 1)])] = r;
      parent[find(of[index.getX(i + 2)])] = r;
    }
  }
  const groups = new Map<number, number[][]>();
  for (const v of points) { const r = find(ids.get(key(v))!); (groups.get(r) ?? groups.set(r, []).get(r)!).push(v); }
  const boxes = [...groups.values()].map((vs) => ({ min: [0, 1, 2].map((c) => Math.min(...vs.map((v) => v[c]))), max: [0, 1, 2].map((c) => Math.max(...vs.map((v) => v[c]))), n: vs.length }));
  boxes.sort((a, b) => b.n - a.n);
  const gap = (a: (typeof boxes)[0], b: (typeof boxes)[0]) => Math.hypot(...[0, 1, 2].map((c) => (a.max[c] < b.min[c] ? b.min[c] - a.max[c] : b.max[c] < a.min[c] ? a.min[c] - b.max[c] : 0)));
  const joined = [boxes[0]];
  const left = new Set(boxes.slice(1));
  for (let again = true; again;) {
    again = false;
    for (const p of [...left]) if (joined.some((q) => gap(p, q) < 0.0005)) { joined.push(p); left.delete(p); again = true; }
  }
  return [...left].map((b) => [...b.min, ...b.max]);
}

test("weapons.glb has every design of the kit and four scopes, each with its regions, its occlusion and a budget; the file for a phone has fewer triangles", async () => {
  const hi = await piecesFrom("weapons.glb");
  const lo = await piecesFrom("weapons.lo.glb");
  assert.ok(GUNS.length >= 80 && MELEE.length >= 45, `${GUNS.length} guns, ${MELEE.length} blades and hafted weapons`);
  let [allHi, allLo] = [0, 0];
  for (const n of [...GUNS, ...MELEE]) {
    assert.ok(hi[n] && lo[n], `${n} is in both files`);
    for (const g of Object.values(hi[n].part)) assert.ok((g.attributes.ao.array as Float32Array).every((v) => v > 0 && v <= 1.0001), `${n} occlusion`);
    const [h, l] = [trianglesOf(hi[n].part), trianglesOf(lo[n].part)];
    assert.ok(h < (n.startsWith("gun_") ? 2400 : 1200), `${n}: ${h} triangles`);
    assert.ok(l < h && l < (n.startsWith("gun_") ? 1400 : 900), `${n} for a phone: ${l} of ${h}`);
    [allHi, allLo] = [allHi + h, allLo + l];
    assert.ok(Object.keys(hi[n].part).length >= (n.startsWith("gun_") ? 3 : 2), `${n} has its finishes (a gun a frame, a grip and steel; a blade its fittings and steel)`);
  }
  assert.ok(allHi < 125000 && allLo < allHi * 0.6, `in all ${allHi} triangles, ${allLo} for a phone`);
  for (const n of SCOPES) {
    assert.ok(hi[n] && lo[n], `${n}`);
    assert.ok(trianglesOf(hi[n].part) < 800 && Object.keys(hi[n].part).length >= 4, `${n}: body, rings, turrets and lenses`);
  }
  // (a bigger scope is longer)
  const len = (n: string) => { const b = boxOf(hi[n].part); return b.max.z - b.min.z; };
  assert.ok(len("scope_2x") < len("scope_3x") && len("scope_3x") < len("scope_4x") && len("scope_4x") < len("scope_6x"), "longer for more zoom");
});

test("every weapon is one assembled thing: no piece floats clear of the rest (they sink into one another), and the same for the scopes", async () => {
  const hi = await piecesFrom("weapons.glb");
  const lo = await piecesFrom("weapons.lo.glb");
  for (const file of [hi, lo]) for (const n of [...GUNS, ...MELEE, ...SCOPES]) assert.deepEqual(floating(file[n].part), [], `${n} has a piece in the air`);
});

// The signed volume of each piece (the triangles joined by shared vertices): a closed solid wound outward has a positive one. A piece wound inward, or with faces turned the wrong
// way, is a hole when it is drawn one-sided (the user, 2026-11-05: "they are transparent on one side")
function volumes(part: Record<number, THREE.BufferGeometry>): number[] {
  const key = (v: number[]) => v.map((x) => Math.round(x * 1e4)).join(",");
  const ids = new Map<string, number>();
  const parent: number[] = [];
  const id = (v: number[]) => { const k = key(v); if (!ids.has(k)) { ids.set(k, parent.length); parent.push(parent.length); } return ids.get(k)!; };
  const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const tris: { p: THREE.Vector3[]; root: number }[] = [];
  for (const g of Object.values(part)) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const index = g.index!;
    const of = Array.from({ length: pos.count }, (_, i) => id([pos.getX(i), pos.getY(i), pos.getZ(i)]));
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => of[index.getX(i + k)]);
      parent[find(b)] = find(a);
      parent[find(c)] = find(a);
      tris.push({ p: [0, 1, 2].map((k) => new THREE.Vector3(pos.getX(index.getX(i + k)), pos.getY(index.getX(i + k)), pos.getZ(index.getX(i + k)))), root: a });
    }
  }
  const sums = new Map<number, { v: number; n: number }>();
  for (const t of tris) {
    const r = find(t.root);
    const e = sums.get(r) ?? sums.set(r, { v: 0, n: 0 }).get(r)!;
    e.v += t.p[0].dot(new THREE.Vector3().crossVectors(t.p[1], t.p[2])) / 6;
    e.n++;
  }
  return [...sums.values()].filter((e) => e.n >= 12).map((e) => e.v);
}

test("every piece of every weapon and scope is a closed solid wound outward, so that nothing is transparent from outside; the finishes are drawn on both sides", async () => {
  const hi = await piecesFrom("weapons.glb");
  const lo = await piecesFrom("weapons.lo.glb");
  for (const file of [hi, lo]) for (const n of [...GUNS, ...MELEE, ...SCOPES]) {
    const v = volumes(file[n].part);
    assert.ok(v.length > 0 && v.every((x) => x > 0), `${n}: a piece is wound inward (volumes ${v.filter((x) => x <= 0).map((x) => x.toExponential(2))})`);
  }
  const { MATERIALS } = await import("../../client/src/components/Map/models");
  const { FINISH_OF_MARK } = await import("../../client/src/components/Map/interiors/assets");
  setGunParts(hi);
  for (const design of ["gun_blaster_rifle", "melee_vibroblade"]) {
    const geo = gunGeometry(hi, design, design.startsWith("gun_") ? 4 : undefined)!;
    const marks = new Set(Array.from({ length: geo.attributes.mark.count }, (_, i) => (geo.attributes.mark as THREE.BufferAttribute).getX(i)));
    for (const m of marks) assert.equal((MATERIALS[FINISH_OF_MARK[m] as keyof typeof MATERIALS] as THREE.Material).side, THREE.DoubleSide, `${design}: mark ${m} (${FINISH_OF_MARK[m]}) is drawn on both sides`);
    assert.ok(marks.has(5) && marks.has(6), `${design}: metal and polymer are the two-sided finishes`);
  }
  setGunParts(null);
});

test("the sockets of each gun lie where a hand and a scope need them: the grip under the receiver, the muzzle at the front, the rail on top, the foregrip ahead of the grip", () => {
  for (const n of GUNS) {
    const k = KIT[n];
    assert.ok(k.family && PAINT[k.family], `${n} is painted as its family (${k.family})`);
    assert.ok(k.size && k.size !== "melee" && PER_METRE[k.size], `${n} has a size`);
    const { grip, muzzle, rail, off_hand: off, eye } = k.sockets;
    const [x0, y0, z0, x1, y1, z1] = k.box;
    for (const [name, p] of Object.entries(k.sockets)) assert.ok(p[0] >= x0 - 1e-3 && p[0] <= x1 + 1e-3 && p[1] >= y0 - 0.12 && p[1] <= y1 + 0.12 && p[2] >= z0 - 0.12 && p[2] <= z1 + 0.12, `${n} ${name} ${p} in or by the box`);
    assert.ok(Math.abs(muzzle[2] - z1) < 0.03, `${n}: the muzzle is at the front (${muzzle[2]} of ${z1})`);
    assert.ok(grip[1] < rail[1] - 0.02, `${n}: the grip is under the rail`);
    assert.ok(grip[2] < muzzle[2] - 0.08, `${n}: the grip is behind the muzzle`);
    assert.ok(eye[2] < rail[2] && eye[1] > rail[1], `${n}: the eye is behind and above the rail`);
    assert.equal(grip[0], 0);
    // (a two-handed gun's foregrip is ahead of its grip, under the barrel; a one-handed pistol's is the grip's own)
    if (k.size === "pistol" && off.join() === grip.join()) continue;
    assert.ok(off[2] > grip[2] + 0.08 && off[1] < rail[1], `${n}: the foregrip ahead of the grip`);
  }
  for (const n of MELEE) {
    const k = KIT[n];
    assert.ok(k.family && PAINT[k.family] && k.size === "melee", `${n} is painted as its family (${k.family})`);
    const { grip, tip, off_hand: off } = k.sockets;
    assert.ok(grip && tip && off, `${n}: grip, tip and the second hand`);
    const [x0, y0, z0, x1, y1, z1] = k.box;
    for (const [name, p] of Object.entries(k.sockets)) assert.ok(p[0] >= x0 - 1e-3 && p[0] <= x1 + 1e-3 && p[1] >= y0 - 0.05 && p[1] <= y1 + 0.05 && p[2] >= z0 - 0.05 && p[2] <= z1 + 0.05, `${n} ${name} ${p} in or by the box`);
    // (the point or head is ahead of the hand, toward the end the weapon points)
    assert.ok(tip[2] > grip[2] + 0.05, `${n}: the tip ahead of the grip`);
  }
  for (const n of SCOPES) {
    const k = KIT[n];
    assert.ok(k.zoom && k.sockets.mount && k.sockets.eye, n);
    // the mount is the underside and the eye behind the tube
    assert.ok(Math.abs(k.sockets.mount[1] - k.box[1]) < 0.002, `${n}: the mount is on the underside`);
    assert.ok(k.sockets.eye[2] < k.box[2] + 0.04, `${n}: the eye is at the back`);
  }
  assert.deepEqual(SCOPES.map((n) => KIT[n].zoom), [2, 3, 4, 6]);
});

test("every weapon of the books with no model of its own is drawn as a design of the kit, the same each time, and every design is some weapon's", () => {
  const weapons = equipment.filter((e) => e.equipmentCategory === "Weapon");
  const used = new Set<string>();
  for (const e of weapons) {
    const w = wantsOf("rifle", { weapons: [{ name: e.name, equipmentCategory: "Weapon", weaponClassification: e.weaponClassification }], carried: [] }).find((x) => x.slot === "weapon");
    if (!w) continue;
    assert.ok(!/^kenney-(blaster|kitbash)\//.test(w.model), `${e.name} is still drawn as ${w.model}`);
    if (!w.model.startsWith("kit:")) continue;
    const design = w.model.slice(4);
    assert.ok(KIT[design], `${e.name}: ${design} is in the kit`);
    assert.equal(kitWeaponOf(e.name, e.weaponClassification)!.design, design, `${e.name} is the same design each time`);
    used.add(design);
  }
  for (const d of [...GUNS, ...MELEE]) assert.ok(used.has(d), `${d} is no weapon's`);
  for (const d of Object.values(DESIGN_OF)) assert.ok(KIT[d], `the table names ${d}, which the kit lacks`);
  // A weapon the table does not name takes its family's design of its kind, else the plain one of its kind
  assert.equal(kitWeaponOf("Ion repeater", "MartialBlaster")!.design, "gun_ion_rifle");
  assert.equal(kitWeaponOf("Mystery pistol", "SimpleBlaster")!.design, "gun_blaster_pistol");
  assert.equal(kitWeaponOf("Lightsaber", "MartialLightweapon"), undefined);
  // (drawn at its size's scale: a pistol larger than life, a sniper rifle at its own)
  assert.equal(kitWeaponOf("Blaster pistol")!.scale, PER_METRE.pistol);
  assert.equal(kitWeaponOf("Sniper rifle")!.scale, PER_METRE.sniper);
  assert.equal(kitWeaponOf("Vibroblade")!.scale, PER_METRE.melee);
});

test("a gun is held as it is built: one-handed pistols at the side, the rest across the body, whatever kind its name says", () => {
  const named = (name: string) => ({ name, equipmentCategory: "Weapon", weaponClassification: equipment.find((e) => e.name === name)?.weaponClassification });
  assert.equal(handOf(named("Blaster pistol")), "pistol");
  assert.equal(handOf(named("Revolver")), "pistol");                         // (a martial blaster by its class, a pistol in the hand)
  assert.equal(handOf(named("Light repeater")), "rifle");                    // (a simple blaster by its class, a carbine to hold)
  assert.equal(handOf(named("Hand cannon")), "rifle");                       // (a pistol held in two hands)
  assert.equal(handOf(named("Rocket launcher")), "rifle");
  assert.equal(handOf(named("Vibroaxe")), "axe");
  assert.equal(handOf(named("Vibropike")), "pike");
});

test("a person holding a weapon closes the right hand exactly on its grip and the left under the handguard; a scope fitted shows on the rail, a sniper rifle has its own", () => {
  const gear = (weapon: string, extra: Partial<Gear> = {}): Gear => ({ weapons: [{ name: weapon, equipmentCategory: "Weapon", weaponClassification: "MartialBlaster" }], carried: [], ...extra });
  const want = (g: Gear) => wantsOf("rifle", g).find((w) => w.slot === "weapon")!;
  const rifle = want(gear("Blaster rifle"));
  assert.equal(rifle.model, "kit:gun_blaster_rifle");
  const design = rifle.model.slice(4);
  assert.deepEqual(rifle.grip, KIT[design].sockets.grip);
  assert.deepEqual(rifle.offHand, KIT[design].sockets.off_hand);
  assert.equal(rifle.optic, undefined, "no scope fitted, none drawn");
  assert.equal(want(gear("Blaster rifle", { optic: 3 })).optic, 3);
  assert.equal(want(gear("Sniper rifle")).optic, 4, "a sniper rifle's own");
  assert.equal(want(gear("Sniper rifle", { optic: 6 })).optic, 6, "a better one fitted wins");
  assert.equal(want(gear("Anti-materiel rifle")).optic, 6, "an anti-materiel rifle's own");
  // (the hand on the grip: where the grip socket ends up in the figure's frame is where the hand is; a blade's the same)
  for (const [w, dir] of [[rifle, [0.1, -0.05, 1]], [wantsOf("vibro", { weapons: [{ name: "Vibroblade", equipmentCategory: "Weapon", weaponClassification: "SimpleVibroweapon" }], carried: [] })[0], [0, 0.6, 0.55]]] as const) {
    assert.ok(w.model.startsWith("kit:") && w.grip, w.model);
    const box = KIT[w.model.slice(4)].box;
    const hand: [number, number, number] = [-0.11, 0.27, 0.2];
    const placed = holdAt(hand, dir as unknown as [number, number, number], box[5] - box[2], w.scale, 0.3, w.grip);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...placed.rot));
    const at = new THREE.Vector3(...(w.grip as [number, number, number])).multiplyScalar(w.scale).applyQuaternion(q).add(new THREE.Vector3(...placed.at));
    assert.ok(at.distanceTo(new THREE.Vector3(...hand)) < 1e-6, `${w.model}: the grip lands in the hand: ${at.toArray()}`);
  }
});

test("a weapon's geometry has its family's colours, normals, how each vertex is drawn, and a gun's scope sitting on the rail", async () => {
  setGunParts(await piecesFrom("weapons.glb"));
  const parts = await piecesFrom("weapons.glb");
  const bare = gunGeometry(parts, "gun_blaster_rifle")!;
  assert.ok(bare.attributes.color && bare.attributes.mark && bare.attributes.normal, "colour, mark and normal");
  // (the file gives no normals: each triangle's are its own, of unit length)
  const nrm = bare.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < nrm.count; i += 97) assert.ok(Math.abs(Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i)) - 1) < 1e-3, `normal ${i}`);
  const marks = new Set(Array.from({ length: bare.attributes.mark.count }, (_, i) => (bare.attributes.mark as THREE.BufferAttribute).getX(i)));
  assert.ok(marks.has(5) && marks.has(6) && marks.has(2), "metal, polymer and a glow");
  assert.equal(gunGeometry(parts, "gun_nothing"), null);
  // (families are painted apart: the colours of an ion rifle are not a blaster rifle's)
  const colours = (design: string) => { const c = gunGeometry(parts, design)!.attributes.color as THREE.BufferAttribute; return new Set(Array.from({ length: c.count }, (_, i) => [c.getX(i), c.getY(i), c.getZ(i)].map((x) => x.toFixed(2)).join())); };
  const [blaster, ion] = [colours("gun_blaster_rifle"), colours("gun_ion_rifle")];
  assert.ok([...ion].filter((c) => blaster.has(c)).length < ion.size * 0.2, "an ion rifle's colours are its own");
  const rail = KIT.gun_blaster_rifle.sockets.rail;
  for (const zoom of [2, 3, 4, 6]) {
    const scoped = gunGeometry(parts, "gun_blaster_rifle", zoom)!;
    assert.ok(scoped.attributes.position.count > bare.attributes.position.count, `${zoom}x adds a scope`);
    const b = scoped.boundingBox!;
    assert.ok(b.max.y > bare.boundingBox!.max.y + 0.01, `the scope stands above the gun (${b.max.y})`);
    // (the scope's underside is on the rail: its lowest vertices are the rail's height)
    let low = 1e9;
    const pos = scoped.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > rail[1] - 0.004) low = Math.min(low, pos.getY(i));
    assert.ok(Math.abs(low - rail[1]) < 0.006, `the scope sits on the rail: ${low} against ${rail[1]}`);
  }
  assert.equal(gunGeometry(parts, "gun_blaster_rifle", 5)!.attributes.position.count, gunGeometry(parts, "gun_blaster_rifle", 4)!.attributes.position.count, "a zoom between takes the nearer model");
  setGunParts(null);
});
