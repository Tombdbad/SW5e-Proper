// The model kit: how every model of the 3D map is put together out of simple shapes (Kit), the finishes they are drawn in, and the small helpers of colour and shape
// the model files share. Moved out of models.tsx on 2026-12-28 (which hands it on, so nothing that imports from there changed).
import { useEffect, useMemo, useState, type ReactNode } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";
import { boxUV, surfaceMaterial, SURFACE_GRAIN, WALL_TILE, wallMaterial, type WallSet } from "./surfaces";
import { shaderPatch } from "./babylon";
import { splitByFinish, type MarkFinish } from "./interiors/assets";
import { LIMBS } from "./interiors/limbs";
import { MOD_TEXTURED } from "./interiors/modular";
import type { Wear } from "./interiors/wear";

// ---------------------------------------------------------------------------------------------
// The 3D models of the map: people, droids, creatures, furniture, ships, vehicles and buildings.
// Nothing is downloaded: every model is built from curved solids (turned profiles, tubes bent
// along a curve, extruded outlines, rounded boxes, rocks shaped by noise) and baked once into one
// mesh per finish (matte, sheen, glow, glass), so that a model is drawn in two or three calls
// however many parts it has. Baked models are shared by everyone drawn with the same key and let
// go a minute after the last of them leaves the map.
// ---------------------------------------------------------------------------------------------

export type V3 = [number, number, number];
// matte: stone, plaster, skin, fur; sheen: metal, armor, polished hulls, carapace; glow: lights,
// screens, blades, eyes; glass: canopies and tanks; haze: force fields, holograms, steam;
// cloth: thin sheets seen from both sides (awnings, capes, sails, wings); stone, bark, leaf: the same parts drawn with a texture
// (rock, tree bark, leaves; surfaces.tsx), for the palette colours a builder names as those (Kit.surfaces). The figures' own textured
// finishes (2026-10-26; tools/build-figure-textures.mjs): skin, face (the finer pores of a face), fabric (a weave, seen from both sides),
// leather, plate (armour and droid plating), scales, hair, and fur (hair drawn with shells of strands over it: FurShells), for the colours
// a figure's builder names as those (Kit.dress)
// (2026-10-30: a droid's panelled plating, a prosthesis's or implant's circuitry, the coarse weave of a robe, cloak or rags, and the ribbed,
// quilted stuff of an armour's undersuit or a flight suit)
export type Finish = "matte" | "sheen" | "glow" | "glass" | "haze" | "cloth" | "stone" | "bark" | "leaf" | "needle" | "skin" | "face" | "fabric" | "leather" | "plate" | "scales" | "hair" | "fur" | "droid" | "cyber" | "weave" | "mesh" | "head" | "strand" | "eye" | "shell" | "gunmetal" | "gunpoly" | "species" | "plaster" | "adobe" | "sandstone" | "concrete" | "corrugated" | "rustmetal" | "planks" | "copper" | "marks";
export const FINISHES: Finish[] = ["matte", "sheen", "glow", "glass", "haze", "cloth", "stone", "bark", "leaf", "needle", "skin", "face", "fabric", "leather", "plate", "scales", "hair", "fur", "droid", "cyber", "weave", "mesh", "head", "strand", "eye", "shell", "gunmetal", "gunpoly", "species", "plaster", "adobe", "sandstone", "concrete", "corrugated", "rustmetal", "planks", "copper", "marks"];

export const MATERIALS: Record<Finish, THREE.Material> = {
  matte: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color("#0a0a0a") }),
  sheen: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 55, specular: new THREE.Color("#5a5a5a"), emissive: new THREE.Color("#0a0a0a") }),
  // (both faces: the blade models of the saber pack have triangles wound both ways in a blade, so that a lit blade drawn one-sided was dim or gone from some
  // sides: the lower half of a double blade, a second saber, 2026-11-04)
  // (userData.glow, 2026-11-16: drawn that much brighter where the bloom is on, so that a blade, a bulb or a lit panel blooms and nothing
  // else does: babylon.ts glowOf)
  glow: Object.assign(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }), { userData: { glow: 2.2 } }),
  // The blasters' metal and polymer (tools/blender/build-weapons.py, 2026-11-05, the user: "they are transparent on one side, we MUST use double sided textures"): the same as sheen and matte,
  // drawn on both sides, so that no face wound the wrong way, no thin rail and no scope's ring is a hole from the other side
  gunmetal: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 55, specular: new THREE.Color("#5a5a5a"), emissive: new THREE.Color("#0a0a0a"), side: THREE.DoubleSide }),
  gunpoly: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: new THREE.Color("#0a0a0a"), side: THREE.DoubleSide }),
  glass: new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, opacity: 0.5, shininess: 110, specular: new THREE.Color("#ffffff"), depthWrite: false }),
  haze: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
  cloth: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: new THREE.Color("#0a0a0a") }),
  stone: surfaceMaterial("stone", "rock_face_03", { vertexColors: true, lift: 1.25, parallax: 0.04 }),
  bark: surfaceMaterial("bark", "bark_brown_02", { vertexColors: true, lift: 1.9, parallax: 0.03 }),
  leaf: surfaceMaterial("leaves", "forest_leaves_02", { vertexColors: true, lift: 1.9, parallax: 0.02, shininess: 4, cutout: 0.45 }),
  // a conifer's branches: cards drawn with the spray of needles (textures/needles/spray.webp; Kit.spray gives them their own texture coordinates)
  needle: surfaceMaterial("needles", "", { vertexColors: true, lift: 1.7, parallax: 0, shininess: 4, cutout: 0.35, picture: "spray.webp" }),
  // (the detail maps are pale, about 0.9 on average: `lift` brings the vertex colours back to what they were drawn in)
  skin: surfaceMaterial("figure", "skin", { vertexColors: true, lift: 1.1, parallax: 0, shininess: 12, specular: "#1e1b18", normalScale: 0.55 }),
  face: surfaceMaterial("figure", "face", { vertexColors: true, lift: 1.07, parallax: 0, shininess: 14, specular: "#1e1b18", normalScale: 0.45 }),
  fabric: surfaceMaterial("figure", "fabric", { vertexColors: true, lift: 1.18, parallax: 0, shininess: 3, specular: "#0c0c0c", side: THREE.DoubleSide, normalScale: 0.9 }),
  leather: surfaceMaterial("figure", "leather", { vertexColors: true, lift: 1.18, parallax: 0, shininess: 26, specular: "#2e2a26", normalScale: 0.8 }),
  // White armour of moulded plastoid (a trooper's: textures/figure/shell, tools/build-figure-textures.mjs): plates with rounded borders and seams, screw heads, orange peel, scuffs and scorch
  shell: surfaceMaterial("figure", "shell", { vertexColors: true, lift: 1.07, parallax: 0, shininess: 46, specular: "#6a6a6a", normalScale: 0.85 }),
  plate: surfaceMaterial("figure", "plate", { vertexColors: true, lift: 1.1, parallax: 0, shininess: 60, specular: "#5a5a5a", normalScale: 0.7 }),
  scales: surfaceMaterial("figure", "scales", { vertexColors: true, lift: 1.22, parallax: 0, shininess: 30, specular: "#303028", normalScale: 1 }),
  hair: surfaceMaterial("figure", "fur", { vertexColors: true, lift: 1.25, parallax: 0, shininess: 10, specular: "#202020", normalScale: 0.8 }),
  fur: surfaceMaterial("figure", "fur", { vertexColors: true, lift: 1.25, parallax: 0, shininess: 6, specular: "#141414", normalScale: 0.8 }),
  droid: surfaceMaterial("figure", "droid", { vertexColors: true, lift: 1.12, parallax: 0, shininess: 70, specular: "#6a6a6a", normalScale: 0.9 }),
  cyber: surfaceMaterial("figure", "cyber", { vertexColors: true, lift: 1.3, parallax: 0, shininess: 80, specular: "#7a8a9a", normalScale: 0.8 }),
  weave: surfaceMaterial("figure", "weave", { vertexColors: true, lift: 1.22, parallax: 0, shininess: 2, specular: "#0a0a0a", side: THREE.DoubleSide, normalScale: 1 }),
  mesh: surfaceMaterial("figure", "mesh", { vertexColors: true, lift: 1.16, parallax: 0, shininess: 18, specular: "#202428", normalScale: 0.8 }),
  // A person's head (2026-11-04, tools/blender/build-head.py): its own texture coordinates and the normal map baked for them (textures/figure/head,
  // a masculine face on the left of the atlas and a feminine on the right), not a tile projected on it. Seen from both sides, it is the one finish whose
  // parts carry `uv`
  head: surfaceMaterial("figure", "head", { vertexColors: true, lift: 1.07, parallax: 0, shininess: 16, specular: "#26211e", normalScale: 1 }),
  // Hair, brows and beards drawn as cards (tools/blender/build-hair.py): strands of the map's own (textures/figure/hair/strands.webp, with an alpha
  // that is cut out), the colour from the vertices (the hair's, darker at the root)
  // The iris and pupil of an eye (textures/figure/eye: a ring of fibres, a dark limbal ring and a black pupil, made for a disc with its own coordinates;
  // the eye's colour multiplies it, the pupil stays black), glossy
  // The species' own heads (2026-11-05, tools/blender/build-species.py): the head finish's way of drawing, with their atlas (textures/figure/species: a pale
  // map the skin multiplies, holding the mottling, the scales' grooves and the occlusion baked from the sculpt, and its normal map)
  species: surfaceMaterial("figure", "species", { vertexColors: true, lift: 1.12, parallax: 0, shininess: 18, specular: "#26211e", normalScale: 1 }),
  eye: surfaceMaterial("figure", "eye", { vertexColors: true, lift: 1.25, parallax: 0, shininess: 120, specular: "#ffffff", normalScale: 0.5 }),
  // Markings on a face (2026-11-29: a Togruta's white, a Zabrak's or a Mirialan's tattoos, a Kiffar's clan stripe, a Pantoran's yellow marks): the face again, a hair off it, in the
  // marking's colour, cut out by the patterns of textures/figure/marks (tools/build-head-textures.mjs; markGeometry); nothing until the picture is in
  marks: surfaceMaterial("figure", "", { vertexColors: true, lift: 1, parallax: 0, shininess: 12, specular: "#1c1c1c", cutout: 0.5, picture: "marks/marks.webp", clear: true, decal: true }),
  strand: surfaceMaterial("figure", "", { vertexColors: true, lift: 1.5, parallax: 0, shininess: 30, specular: "#34302b", cutout: 0.42, picture: "hair/strands.webp" }),
  // The modular building kit's surfaces (2026-11-09, interiors/modular.ts): the piece's own texture coordinates (a repeat every two squares), the region's colour on the photograph,
  // the normal map lighting it and the height map shifting it (offset parallax, more on stone and planks than on sheet metal)
  plaster: surfaceMaterial("wall", "painted_plaster_wall", { vertexColors: true, lift: 1.5, parallax: 0.02 }),
  adobe: surfaceMaterial("wall", "adobe_plaster", { vertexColors: true, lift: 1.3, parallax: 0.03, shininess: 3 }),
  sandstone: surfaceMaterial("wall", "sandstone_blocks_05", { vertexColors: true, lift: 1.5, parallax: 0.04 }),
  concrete: surfaceMaterial("wall", "concrete_wall_003", { vertexColors: true, lift: 1.5, parallax: 0.03 }),
  corrugated: surfaceMaterial("wall", "corrugated_iron_02", { vertexColors: true, lift: 2.3, parallax: 0.02, shininess: 24, specular: "#4a4a4a" }),
  rustmetal: surfaceMaterial("wall", "rusty_metal_02", { vertexColors: true, lift: 1.6, parallax: 0.015, shininess: 20, specular: "#3a3a3a" }),
  planks: surfaceMaterial("wood", "brown_planks_03", { vertexColors: true, lift: 1.7, parallax: 0.03 }),
  copper: surfaceMaterial("wall", "copper_patina", { vertexColors: true, lift: 1.15, parallax: 0.02, shininess: 40, specular: "#6a8a80" }),
};

// Texture coordinates by each vertex's own normal, in repeats of `grain` per unit: for a kit finish whose part came with none (the old architecture kit's pieces drawn in the
// modular kit's textures)
function planarUV(geo: THREE.BufferGeometry, grain: number) {
  const p = geo.attributes.position as THREE.BufferAttribute;
  const n = geo.attributes.normal as THREE.BufferAttribute;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y];
    uv[i * 2] = u * grain;
    uv[i * 2 + 1] = v * grain;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

export interface PartOptions {
  at?: V3;
  rot?: V3;
  scale?: number | V3;
  finish?: Finish;
}

const matrixOf = (at?: V3, rot?: V3, scale?: number | V3) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(...(at ?? [0, 0, 0])),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0]))),
    typeof scale === "number" ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...(scale ?? [1, 1, 1])),
  );

const noise = new ImprovedNoise();

// A bent tube whose thickness changes along it (a limb, a tail, a horn, a trunk). `radius` is
// given for the way along it, 0 at the first point and 1 at the last.
function taperedTube(points: V3[], radius: number | ((t: number) => number), along = 10, around = 8, caps = true): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(along, false);
  const r = typeof radius === "number" ? () => radius : radius;
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= along; i++) {
    const t = i / along;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= around; j++) {
      const v = (j / around) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);
      const nx = cos * N.x + sin * B.x;
      const ny = cos * N.y + sin * B.y;
      const nz = cos * N.z + sin * B.z;
      const rr = r(t);
      position.push(p.x + rr * nx, p.y + rr * ny, p.z + rr * nz);
      normal.push(nx, ny, nz);
    }
  }
  for (let j = 1; j <= around; j++) {
    for (let i = 1; i <= along; i++) {
      const a = (around + 1) * (i - 1) + (j - 1);
      const b = (around + 1) * i + (j - 1);
      const c = (around + 1) * i + j;
      const d = (around + 1) * (i - 1) + j;
      index.push(a, b, d, b, c, d);
    }
  }
  // A cap on each end: a fan round the end's middle
  if (caps) {
    for (const end of [0, along]) {
      const p = curve.getPointAt(end / along);
      const tangent = curve.getTangentAt(end / along).multiplyScalar(end ? 1 : -1);
      const centre = position.length / 3;
      position.push(p.x, p.y, p.z);
      normal.push(tangent.x, tangent.y, tangent.z);
      for (let j = 0; j < around; j++) {
        const a = end * (around + 1) + j;
        if (end) index.push(centre, a + 1, a);
        else index.push(centre, a, a + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  geo.setIndex(index);
  return geo;
}

// A rounded outline: a rectangle whose corners are each cut to its own radius (0 a square corner)
export function roundedRect(w: number, h: number, radii: [number, number, number, number], x = 0, y = 0): THREE.Shape {
  const [a, b, c, d] = radii.map((r) => Math.max(0, Math.min(r, w / 2, h / 2)));
  const s = new THREE.Shape();
  s.moveTo(x + a, y);
  s.lineTo(x + w - b, y);
  if (b) s.quadraticCurveTo(x + w, y, x + w, y + b);
  s.lineTo(x + w, y + h - c);
  if (c) s.quadraticCurveTo(x + w, y + h, x + w - c, y + h);
  s.lineTo(x + d, y + h);
  if (d) s.quadraticCurveTo(x, y + h, x, y + h - d);
  s.lineTo(x, y + a);
  if (a) s.quadraticCurveTo(x, y, x + a, y);
  return s;
}

// An arch: straight sides and a round top, `w` wide and `h` high, standing on y = 0
export function archShape(w: number, h: number): THREE.Shape {
  const r = w / 2;
  const s = new THREE.Shape();
  s.moveTo(-r, 0);
  s.lineTo(-r, Math.max(0, h - r));
  s.absarc(0, Math.max(0, h - r), r, Math.PI, 0, true);
  s.lineTo(r, 0);
  s.lineTo(-r, 0);
  return s;
}

// The finish a colour is drawn with by a builder's `surfaces`: its own, or a shade of one (`shade` scales a colour in linear light, so
// a shade keeps the ratios of its channels to its base colour)
function surfaceOf(surfaces: Kit["surfaces"], color: string | THREE.Color): Finish | undefined {
  if (!surfaces || typeof color !== "string") return undefined;
  if (surfaces[color]) return surfaces[color];
  const c = new THREE.Color(color);
  const [r, g, b] = [c.r, c.g, c.b];
  for (const [base, finish] of Object.entries(surfaces)) {
    if (!finish) continue;
    const s = new THREE.Color(base);
    const lit = [[r, s.r], [g, s.g], [b, s.b]].filter(([, sv]) => sv > 0.02);
    if (!lit.length) continue;
    const k = lit[0][0] / lit[0][1];
    const dark = [[r, s.r], [g, s.g], [b, s.b]].filter(([, sv]) => sv <= 0.02);
    if (k > 0 && lit.every(([cv, sv]) => Math.abs(cv / sv - k) < 0.03 * k) && dark.every(([cv]) => cv <= 0.03)) return finish;
  }
  return undefined;
}

export class Kit {
  // Built for a walking figure: every vertex is given the limb it belongs to and the point that limb swings about (interiors/limbs.ts)
  animated = false;
  private limbNow = { index: 0, pivot: new THREE.Vector3() };
  readonly parts: { geo: THREE.BufferGeometry; finish: Finish }[] = [];
  // Turns every colour drawn into another (a room's own woods, cloth and metal; see interiors/wealth.ts `skinOf`)
  skin?: (color: THREE.Color, finish: Finish) => THREE.Color;
  // The finish of the parts drawn in each colour, for the colours a builder names as textured (stone, bark, leaf)
  surfaces?: Partial<Record<string, Finish>>;
  // A figure's colours dressed in its textured finishes (a person's skin, clothes, leather and armour; a beast's hide, fur or scales):
  // a part drawn plain (matte, sheen or cloth) in one of these colours, or a shade of one, takes that finish instead. `restyle` turns
  // a plain finish into another whatever the colour (a droid's sheen into plating)
  dress?: Partial<Record<string, Finish>>;
  restyle?: Partial<Record<Finish, Finish>>;
  private frames: THREE.Matrix4[] = [new THREE.Matrix4()];

  // Draws what `draw` draws moved, turned and scaled together
  group(at: V3 | undefined, rot: V3 | undefined, scale: number | V3 | undefined, draw: () => void) {
    this.frames.push(this.frames[this.frames.length - 1].clone().multiply(matrixOf(at, rot, scale)));
    draw();
    this.frames.pop();
  }

  // Draws a limb that swings about `pivot` (in the current frame) in an animated build: 1 and 2 the legs, 3 and 4 the arms (skeleton.ts LIMB)
  limb(index: number, pivot: V3, draw: () => void) {
    const was = this.limbNow;
    this.limbNow = { index, pivot: new THREE.Vector3(...pivot).applyMatrix4(this.frames[this.frames.length - 1]) };
    // (the first pivot of each limb is kept for the joints it carries: a forearm turns with its upper arm about the shoulder)
    if (index < 32 ? !(this.jointMask & (1 << index)) : !(this.jointMaskHi & (1 << (index - 32)))) {
      if (index < 32) this.jointMask |= 1 << index;
      else this.jointMaskHi |= 1 << (index - 32);
      this.pivots.set([this.limbNow.pivot.x, this.limbNow.pivot.y, this.limbNow.pivot.z], index * 3);
    }
    draw();
    this.limbNow = was;
  }
  // The pivot of each limb drawn (three numbers a limb, interiors/skeleton.ts LIMB), and which limbs were drawn
  readonly pivots = new Float32Array(LIMBS * 3);
  jointMask = 0;
  // (the limbs from 32 on, one bit each: hair, lids)
  jointMaskHi = 0;
  // Named points of the figure (in the kit's space), with the limb each rides on: where a held gun's muzzle is, for the shots to leave from
  // (2026-12-03, the user: "shots appear from the centre mass of the character, this is WRONG, the SHOULD appear from the muzzle of the weapon")
  // (and, 2026-12-03, where a lit blade is, in its colour: "blade", and "blade2" for a second one, to light what is round it: interiors/limbs.ts GLOWS)
  readonly marks: Record<string, { at: V3; limb: number; color?: string }> = {};
  mark(name: string, at: V3, color?: string) { this.marks[name] = { at: this.pointOf(at), limb: this.limbNow.index, ...(color ? { color } : {}) }; }
  // A lit blade from `a` to `b` (the first, or the second where one is marked)
  markBlade(a: V3, b: V3, color: string) { this.mark(this.marks.blade ? "blade2" : "blade", [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], color); }
  // A point of the current frame's own space, in the kit's
  pointOf(at: V3): V3 {
    const v = new THREE.Vector3(...at).applyMatrix4(this.frames[this.frames.length - 1]);
    return [v.x, v.y, v.z];
  }
  // Hands the vertices of the parts drawn since `from` to other limbs by where they are (`choose` is given a vertex's place in the kit's space and returns a
  // limb, or -1 to leave it): hair that hangs, from the head to the limbs that swing it. Each limb's pivot is as `limb` gave it. `only` picks the parts
  // (by finish and by their number among all the parts): a person's face and its neck, divided under the jaw
  reassign(from: number, choose: (p: THREE.Vector3) => number, only?: (finish: Finish, index: number) => boolean) {
    if (!this.animated) return;
    const v = new THREE.Vector3();
    for (const [j, { geo, finish }] of this.parts.slice(from).entries()) {
      if (only && !only(finish, from + j)) continue;
      const limb = geo.attributes.limb as THREE.BufferAttribute | undefined;
      const pivot = geo.attributes.pivot as THREE.BufferAttribute | undefined;
      if (!limb || !pivot) continue;
      for (let i = 0; i < geo.attributes.position.count; i++) {
        const to = choose(v.fromBufferAttribute(geo.attributes.position as THREE.BufferAttribute, i));
        if (to < 0) continue;
        limb.setX(i, to);
        pivot.setXYZ(i, this.pivots[to * 3], this.pivots[to * 3 + 1], this.pivots[to * 3 + 2]);
      }
    }
  }

  // The light of a saber drawn since `from`, held at `hand` and pointing along `dir`, on a limb of its own hung from the hand's: it slides out of its hilt from where
  // the light begins (interiors/limbs.ts bladeOut); one with a blade at each end, from the middle
  lightOf(from: number, limb: number, hand: V3, dir: V3) {
    const lit = (finish: Finish) => finish === "glow" || finish === "haze";
    const [h, d, v] = [new THREE.Vector3(...this.pointOf(hand)), new THREE.Vector3(...dir).normalize(), new THREE.Vector3()];
    let near = Infinity;
    for (const { geo, finish } of this.parts.slice(from)) {
      if (!lit(finish)) continue;
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) near = Math.min(near, v.fromBufferAttribute(p, i).sub(h).dot(d));
    }
    if (near === Infinity) return;
    h.addScaledVector(d, Math.max(0, near));
    // (`h` is in the kit's own space already, where `limb` would carry it through the frame once more)
    this.frames.push(new THREE.Matrix4());
    this.limb(limb, [h.x, h.y, h.z], () => {});
    this.frames.pop();
    this.reassign(from, () => limb, lit);
  }

  // The same thing on both sides: `draw` is given 1 for the right and -1 for the left
  pair(draw: (side: 1 | -1) => void) {
    draw(1);
    draw(-1);
  }

  add(source: THREE.BufferGeometry, color: string | THREE.Color, { at, rot, scale, finish: asked }: PartOptions = {}) {
    // A part takes the finish its builder asked for, else the one its colour is named for in `surfaces` (a palette's bark, leaf or stone), else matte
    const plain = asked ?? surfaceOf(this.surfaces, color) ?? "matte";
    const finish = plain === "matte" || plain === "sheen" || plain === "cloth" ? surfaceOf(this.dress, color) ?? this.restyle?.[plain] ?? plain : plain;
    let geo = source;
    // (a sculpted body part brings its ambient occlusion per vertex, multiplied into the colour: interiors/body.ts)
    const occlusion = geo.attributes.ao ? Float32Array.from(geo.attributes.ao.array) : undefined;
    // (and, for a beast, a mark -1 .. 1 painted on it: paler for a muzzle, a chin, a belly; darker for a nostril, a lip line, an eyelid)
    const mark = geo.attributes.mark ? Float32Array.from(geo.attributes.mark.array) : undefined;
    // (a spray card keeps the coordinates it was made with; the other textured finishes are projected when baked)
    // (and a modular-kit part keeps the coordinates it was unwrapped with in Mixar: flat faces in squares, round ones about their axis)
    for (const name of Object.keys(geo.attributes)) if (name !== "position" && name !== "normal" && !(name === "uv" && (finish === "needle" || finish === "head" || finish === "strand" || finish === "eye" || finish === "species" || finish === "marks" || MOD_TEXTURED.has(finish)))) geo.deleteAttribute(name);
    if (!geo.index) {
      const count = geo.attributes.position.count;
      geo.setIndex(Array.from({ length: count }, (_, i) => i));
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const m = this.frames[this.frames.length - 1].clone().multiply(matrixOf(at, rot, scale));
    geo.applyMatrix4(m);
    // A kit part drawn in a texture: its coordinates are in squares for the piece as built, so a piece scaled up or down carries them with it; one with none is mapped by its normals
    if (MOD_TEXTURED.has(finish)) {
      const uvs = geo.attributes.uv as THREE.BufferAttribute | undefined;
      if (uvs) {
        const e = m.elements;
        const k = (Math.hypot(e[0], e[1], e[2]) + Math.hypot(e[4], e[5], e[6]) + Math.hypot(e[8], e[9], e[10])) / 3;
        if (Math.abs(k - 1) > 1e-6) for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * k, uvs.getY(i) * k);
      } else planarUV(geo, 0.5);
    }
    // A mirrored part is turned inside out: turn its faces back
    if (m.determinant() < 0) {
      const idx = geo.index!.array as Uint16Array | Uint32Array;
      for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
      geo.index!.needsUpdate = true;
    }
    const c = new THREE.Color(color);
    if (this.skin) c.copy(this.skin(c, finish));
    const n = geo.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const shade = (occlusion ? 0.45 + 0.55 * occlusion[i] : 1) * (mark ? (mark[i] > 0 ? 1 - 0.85 * mark[i] : 1 - 0.3 * mark[i]) : 1);
      colors[i * 3] = c.r * shade;
      colors[i * 3 + 1] = c.g * shade;
      colors[i * 3 + 2] = c.b * shade;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    // Every part of an animated build carries the attributes (merged parts must have the same set)
    if (this.animated) {
      const { index, pivot } = this.limbNow;
      geo.setAttribute("limb", new THREE.BufferAttribute(new Float32Array(n).fill(index), 1));
      const pivots = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) pivots.set([pivot.x, pivot.y, pivot.z], i * 3);
      geo.setAttribute("pivot", new THREE.BufferAttribute(pivots, 3));
    }
    this.parts.push({ geo, finish });
    return this;
  }

  // A loaded model (a weapon, a case, a limb of a prosthesis) set in the figure: its own colours kept, moved by the current frame and,
  // in an animated build, on the current limb. The model is copied; the shared one is never changed
  addModel(source: THREE.BufferGeometry, o: PartOptions = {}) {
    // An item model says per vertex how it is drawn (metal, matte, glow, cloth): each finish is added as a part of its own
    for (const { finish, geo } of splitByFinish(source, (o.finish ?? "sheen") as MarkFinish)) this.addModelPart(geo, { ...o, finish });
    return this;
  }
  private addModelPart(source: THREE.BufferGeometry, { at, rot, scale, finish = "sheen" }: PartOptions = {}) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", source.getAttribute("position").clone());
    if (source.getAttribute("normal")) geo.setAttribute("normal", source.getAttribute("normal").clone());
    geo.setAttribute("color", source.getAttribute("color").clone());
    const n = geo.attributes.position.count;
    geo.setIndex(Array.from({ length: n }, (_, i) => i));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(this.frames[this.frames.length - 1].clone().multiply(matrixOf(at, rot, scale)));
    if (this.animated) {
      const { index, pivot } = this.limbNow;
      geo.setAttribute("limb", new THREE.BufferAttribute(new Float32Array(n).fill(index), 1));
      const pivots = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) pivots.set([pivot.x, pivot.y, pivot.z], i * 3);
      geo.setAttribute("pivot", new THREE.BufferAttribute(pivots, 3));
    }
    this.parts.push({ geo, finish });
    return this;
  }

  // A box; with `round` its edges are rounded off by that much
  box(size: V3, color: string, o: PartOptions & { round?: number } = {}) {
    const round = Math.min(o.round ?? 0, ...size.map((s) => s / 2 - 0.001));
    // Small boxes get a single bevel; it reads as rounded from where the map is looked at
    return this.add(round > 0.004 ? new RoundedBoxGeometry(size[0], size[1], size[2], Math.max(...size) > 0.6 ? 2 : 1, round) : new THREE.BoxGeometry(...size), color, o);
  }

  // A cylinder standing on its middle; `top` gives a cone or a tapered post, `arc` a part of one
  cyl(r: number, h: number, color: string, o: PartOptions & { top?: number; seg?: number; open?: boolean; arc?: number; start?: number } = {}) {
    return this.add(new THREE.CylinderGeometry(o.top ?? r, r, h, o.seg ?? (r > 0.3 ? 16 : 10), 1, o.open ?? false, o.start ?? 0, o.arc ?? Math.PI * 2), color, o);
  }

  // `theta` cuts it from the top down (a cap, a hemisphere), `phi` round the upright axis
  sphere(r: number, color: string, o: PartOptions & { seg?: [number, number]; half?: boolean; theta?: [number, number]; phi?: [number, number] } = {}) {
    const [w, h] = o.seg ?? (r > 0.3 ? [16, 12] : [10, 8]);
    const theta = o.theta ?? (o.half ? [0, Math.PI / 2] : [0, Math.PI]);
    const phi = o.phi ?? [0, Math.PI * 2];
    return this.add(new THREE.SphereGeometry(r, w, h, phi[0], phi[1], theta[0], theta[1]), color, o);
  }

  // A straight rod (a rifle, a staff, a strut) from one point to another
  rod(a: V3, b: V3, r: number, color: string, o: PartOptions & { square?: boolean; seg?: number } = {}) {
    const from = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(from);
    const length = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    const e = new THREE.Euler().setFromQuaternion(q);
    const mid = from.add(dir.multiplyScalar(0.5));
    const geo = o.square ? new THREE.BoxGeometry(r * 2, length, r * 2) : new THREE.CylinderGeometry(r, r, length, o.seg ?? 8);
    return this.add(geo, color, { ...o, at: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z] });
  }

  capsule(r: number, length: number, color: string, o: PartOptions & { seg?: number } = {}) {
    return this.add(new THREE.CapsuleGeometry(r, length, 3, o.seg ?? 8), color, o);
  }

  // A conifer's branch: a card `length` long and `width` wide, drawn with the spray of needles, its stem leaving `at` (the trunk) along
  // the horizontal direction `azimuth`, drooping by `droop` and rolled about its own length by `roll` (two cards rolled either way make a V)
  spray(length: number, width: number, color: string, at: V3, azimuth: number, droop: number, roll = 0) {
    const geo = new THREE.PlaneGeometry(width, length);
    geo.translate(0, length / 2, 0);
    const q = new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(0, 1, 0), azimuth)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -(Math.PI / 2 + droop)))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), roll + Math.PI / 2)); // (0 lies it flat, face up)
    geo.applyQuaternion(q);
    return this.add(geo, color, { at, finish: "needle" });
  }

  cone(r: number, h: number, color: string, o: PartOptions & { seg?: number } = {}) {
    return this.add(new THREE.ConeGeometry(r, h, o.seg ?? 12), color, o);
  }

  torus(R: number, r: number, color: string, o: PartOptions & { arc?: number; seg?: [number, number] } = {}) {
    const [radial, tubular] = o.seg ?? [6, 18];
    return this.add(new THREE.TorusGeometry(R, r, radial, tubular, o.arc ?? Math.PI * 2), color, o);
  }

  // A shape turned round the upright axis: points are [radius, height] from bottom to top
  lathe(profile: [number, number][], color: string, o: PartOptions & { seg?: number; arc?: number; start?: number } = {}) {
    return this.add(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), o.seg ?? 14, o.start ?? 0, o.arc ?? Math.PI * 2), color, o);
  }

  tube(points: V3[], radius: number | ((t: number) => number), color: string, o: PartOptions & { along?: number; around?: number; caps?: boolean } = {}) {
    return this.add(taperedTube(points, radius, o.along ?? 10, o.around ?? 8, o.caps ?? true), color, o);
  }

  // An outline in the x-y plane pushed out `depth` along z, its edges softened by `bevel` (the
  // softened edge stays inside the outline, so that the solid keeps the size it was drawn at)
  extrude(shape: THREE.Shape, depth: number, color: string, o: PartOptions & { bevel?: number; curve?: number } = {}) {
    const bevel = o.bevel ?? 0;
    return this.add(
      new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: o.curve ?? 10 }),
      color,
      o,
    );
  }

  // A lump shaped by noise: a rock, a boulder, a body of no fixed shape. `rough` is how far it
  // strays from round, `seed` makes each one its own; `smooth` keeps it soft (a creature), else
  // it is faceted (stone)
  blob(r: number, color: string, o: PartOptions & { seed?: number; rough?: number; detail?: number; smooth?: boolean; squash?: V3 } = {}) {
    const big = r * Math.max(...(o.squash ?? [1, 1, 1])) > 0.25;
    // (`detail: 0` on a smooth blob is the coarsest, for a model's far version)
    const geo = o.smooth ? (o.detail === 0 ? new THREE.SphereGeometry(r, 7, 5) : new THREE.SphereGeometry(r, big ? 18 : 12, big ? 13 : 9)) : new THREE.IcosahedronGeometry(r, o.detail ?? 1);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const seed = o.seed ?? 1;
    const rough = o.rough ?? 0.25;
    const squash = o.squash ?? [1, 1, 1];
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = v.clone().normalize();
      const k = 1 + rough * noise.noise(n.x * 1.7 + seed, n.y * 1.7 + seed * 0.37, n.z * 1.7 - seed);
      p.setXYZ(i, v.x * k * squash[0], v.y * k * squash[1], v.z * k * squash[2]);
    }
    geo.deleteAttribute("normal");
    if (o.smooth) geo.computeVertexNormals();
    else {
      const flat = geo.index ? geo.toNonIndexed() : geo;
      flat.computeVertexNormals();
      return this.add(flat, color, o);
    }
    return this.add(geo, color, o);
  }

  // `uv` gives the painted finishes (matte, sheen) the box-projected coordinates that the hull textures are laid by
  bake(uv = 0): Baked {
    const out: Baked = {};
    for (const finish of FINISHES) {
      const geos = this.parts.filter((p) => p.finish === finish).map((p) => p.geo);
      if (!geos.length) continue;
      let merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!merged) continue;
      if (geos.length > 1) for (const g of geos) g.dispose();
      // The textured finishes are projected at their own scale; the painted ones at the hull's, when a hull asks for it
      const grain = SURFACE_GRAIN[finish] ?? (uv && (finish === "matte" || finish === "sheen") ? uv : 0);
      if (grain) {
        const flat = boxUV(merged, grain);
        merged.dispose();
        merged = flat;
      }
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      if (this.animated) merged.userData = { pivots: this.pivots, joints: this.jointMask, jointsHi: this.jointMaskHi, marks: this.marks };
      out[finish] = merged;
    }
    return out;
  }
}


export type Baked = Partial<Record<Finish, THREE.BufferGeometry>>;

export const CACHE = new Map<string, { model: Baked; users: number; idle?: ReturnType<typeof setTimeout> }>();

// A model by its key, built the first time it is wanted and shared after that
export function useModel(key: string, build: (k: Kit) => void, uv = 0): Baked {
  const entry = useMemo(() => {
    let e = CACHE.get(key);
    if (!e) {
      const kit = new Kit();
      build(kit);
      e = { model: kit.bake(uv), users: 0 };
      CACHE.set(key, e);
    }
    return e;
  }, [key]);
  useEffect(() => {
    entry.users++;
    if (entry.idle) clearTimeout(entry.idle);
    return () => {
      entry.users--;
      if (entry.users > 0) return;
      entry.idle = setTimeout(() => {
        if (entry.users > 0 || CACHE.get(key) !== entry) return;
        for (const g of Object.values(entry.model)) g?.dispose();
        CACHE.delete(key);
      }, 60000);
    };
  }, [entry]);
  return entry.model;
}

// The meshes of a baked model; `shadow` says whether it casts one
// With `wear` the painted finishes (matte, sheen) are drawn as a hull: panel plates in a normal map, and grime, rust, scratches and scorching
// by the wear's steps (see hullMaterials); plain until the textures are in
export function Model({ id, build, shadow = true, position, rotation, scale, wear, children }: { id: string; build: (k: Kit) => void; shadow?: boolean; position?: V3; rotation?: V3; scale?: number | V3; wear?: Wear; children?: ReactNode }) {
  const m = useModel(wear ? `${id}|uv${wear.grain ?? 1}` : id, build, wear ? wear.grain ?? 1 : 0);
  const hull = useHull(wear);
  return (
    <group position={position} rotation={rotation} scale={scale}>
      <Meshes model={m} materials={hull ? { ...MATERIALS, ...hull } : MATERIALS} shadow={shadow} />
      {children}
    </group>
  );
}

// How each finish is drawn: the solid ones cast and take shadows, the see-through ones come after (glass, then haze), light casts none
const SEE_THROUGH: Partial<Record<Finish, number>> = { glass: 1, haze: 2 };
const UNSHADOWED = new Set<Finish>(["glow", "glass", "haze"]);
// The meshes of a baked model, one a finish, in the given materials (a moving figure's own copies); fur also gets its shells
export function Meshes({ model, materials, shadow = true, fur }: { model: Baked; materials: Record<Finish, THREE.Material>; shadow?: boolean; fur?: { shells: number; material: THREE.Material } }) {
  return (
    <>
      {FINISHES.map((f) => {
        const g = model[f];
        if (!g) return null;
        const solid = shadow && !UNSHADOWED.has(f);
        return (
          <group key={f}>
            <mesh geometry={g} material={materials[f]} castShadow={solid} receiveShadow={!UNSHADOWED.has(f)} renderOrder={SEE_THROUGH[f] ?? 0} />
            {f === "fur" && fur && <FurShells geometry={g} material={fur.material} shells={fur.shells} />}
          </group>
        );
      })}
    </>
  );
}
const strandsMap: { value: THREE.Texture | null } = { value: null };
if (typeof document !== "undefined") {
  new THREE.TextureLoader().load("/textures/figure/fur/strands.png", (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    strandsMap.value = t;
  });
}
// The shells' material: the fur's own colours and detail, `length` how long the hair is (model units); its program is shared
export function furShellMaterial(length: number, shells: number): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: new THREE.Color("#0a0a0a") });
  // (a map, so that the shader has the texture coordinates the box projection gave the fur)
  m.map = (MATERIALS.fur as THREE.MeshPhongMaterial).map;
  m.color = new THREE.Color(1.05, 1.05, 1.05);
  // (in the closure, not `userData`: a copy clones that)
  const uniforms = { uFurLength: { value: length }, uShells: { value: shells }, uStrands: strandsMap };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uFurLength;\nuniform float uShells;\nvarying float vShell;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShell = (float(gl_InstanceID) + 1.0) / uShells;\ntransformed += normalize(objectNormal) * vShell * uFurLength;\ntransformed.y -= vShell * vShell * uFurLength * 0.35;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uStrands;\nvarying float vShell;")
      .replace("#include <map_fragment>", "#include <map_fragment>\nfloat strand = texture2D(uStrands, vMapUv * 3.0).r;\nif (strand < vShell * 0.92 + 0.04) discard;\ndiffuseColor.rgb *= mix(0.6, 1.08, vShell);");
  };
  m.customProgramCacheKey = () => "fur-shells";
  shaderPatch(m, { kind: "fur", length, shells, strands: strandsMap });
  return m;
}
function FurShells({ geometry, material, shells }: { geometry: THREE.BufferGeometry; material: THREE.Material; shells: number }) {
  // The instances all stand where the body does: the shell is the instance's number, read by the shader
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(geometry, material, shells);
    for (let i = 0; i < shells; i++) m.setMatrixAt(i, new THREE.Matrix4());
    m.frustumCulled = false;
    m.raycast = () => null;
    // (the renderer draws fewer shells, or none, of a body that is far: babylon.ts `shells`)
    m.userData.furShells = true;
    return m;
  }, [geometry, material, shells]);
  useEffect(() => () => { mesh.dispose(); }, [mesh]);
  return <primitive object={mesh} />;
}

// ---------------------------------------------------------------------------------------------
// Hull materials (2026-10-21). The textures are generated by tools/build-hull-textures.mjs: `wear` (R grime, G scratches and chips,
// B rust), `damage` (scorch) and `panels_normal`. A material is one of the 3 x 3 steps of age and damage, made once and shared (its
// program is the same for all of them: only the level in its uniform differs). Phong for both finishes, as Lambert takes no normal map.
// ---------------------------------------------------------------------------------------------

type HullMaps = { wear: THREE.Texture; damage: THREE.Texture; panels: THREE.Texture };
const PANEL_TILE = 3; // model units in one repeat of the plates
let hullMaps: HullMaps | undefined;
let hullLoading: Promise<HullMaps> | undefined;
function loadHullMaps(): Promise<HullMaps> {
  hullLoading ??= Promise.all(["wear.png", "damage.png", "panels_normal.png"].map((f) => new THREE.TextureLoader().loadAsync(`/textures/hull/${f}`))).then(([wear, damage, panels]) => {
    for (const t of [wear, damage, panels]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
    }
    panels.repeat.set(1 / PANEL_TILE, 1 / PANEL_TILE);
    hullMaps = { wear, damage, panels };
    return hullMaps;
  });
  return hullLoading;
}

const HULLS = new Map<string, Record<"matte" | "sheen", THREE.Material>>();
function hullMaterials(maps: HullMaps, { age, damage }: Wear) {
  const key = `${age}${damage}`;
  let set = HULLS.get(key);
  if (!set) {
    const make = (finish: "matte" | "sheen") => {
      const m = new THREE.MeshPhongMaterial({
        vertexColors: true,
        shininess: finish === "sheen" ? 55 : 8,
        specular: new THREE.Color(finish === "sheen" ? "#5a5a5a" : "#111111"),
        emissive: new THREE.Color("#0a0a0a"),
        normalMap: maps.panels,
        normalScale: new THREE.Vector2(0.8, 0.8),
      });
      m.onBeforeCompile = (shader) => {
        shader.uniforms.wearMap = { value: maps.wear };
        shader.uniforms.damageMap = { value: maps.damage };
        shader.uniforms.wearLevel = { value: new THREE.Vector2(age / 2, damage / 2) };
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec2 vWearUv;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\n  vWearUv = uv;");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>
uniform sampler2D wearMap;
uniform sampler2D damageMap;
uniform vec2 wearLevel;
varying vec2 vWearUv;
// How much of a mask a level of wear covers (the masks are ranked, so a level covers about that share)
float cover( float m, float amount ) { return smoothstep( 1.0 - amount, 1.2 - amount, m ); }`)
          .replace("#include <color_fragment>", `#include <color_fragment>
  {
    vec3 wm = texture2D( wearMap, vWearUv * 0.5 ).rgb;
    float dm = texture2D( damageMap, vWearUv * 0.35 ).r;
    float age = wearLevel.x;
    diffuseColor.rgb *= 1.0 - 0.5 * cover( wm.r, 0.1 * age + 0.75 * age * age );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.2, 0.1 ) * ( 0.7 + 0.6 * wm.r ), cover( wm.b, 0.26 * age * age ) * 0.7 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.66, 0.68, 0.7 ), cover( wm.g, age * 0.7 ) * 0.7 );
    diffuseColor.rgb *= 1.0 - 0.9 * cover( dm, wearLevel.y * 0.9 );
  }`);
      };
      shaderPatch(m, { kind: "wear", wear: maps.wear, damage: maps.damage, level: [age / 2, damage / 2] });
      return m;
    };
    set = { matte: make("matte"), sheen: make("sheen") };
    HULLS.set(key, set);
  }
  return set;
}

// The hull materials for a wear, once the textures have come (undefined before, and for a model that has no wear)
function useHull(wear?: Wear) {
  const [maps, setMaps] = useState(hullMaps);
  useEffect(() => {
    if (!wear || maps) return;
    let live = true;
    loadHullMaps().then((m) => live && setMaps(m)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [!!wear, maps]);
  return wear && maps ? hullMaterials(maps, wear) : undefined;
}

// ---------------------------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------------------------

export const hue = (text: string) => Array.from(text).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 360, 7);
export const pickOf = <T,>(list: T[], text: string, salt = 0): T => list[(hue(text) + salt * 7) % list.length];
export const shade = (color: string, k: number) => `#${new THREE.Color(color).multiplyScalar(k).getHexString()}`;
export const luminance = (color: string) => { const c = new THREE.Color(color); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
export const mix = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

export const C = {
  steel: "#7b8794",
  steelLight: "#aeb6bd",
  steelDark: "#59636d",
  gunmetal: "#3a424b",
  black: "#15191e",
  white: "#e9edf0",
  wood: "#8b5e3c",
  woodDark: "#5f3f28",
  olive: "#6f7448",
  rock: "#6d6a66",
  glow: "#5ad1ff",
  amber: "#f0a03c",
  red: "#e5484d",
  green: "#58c98b",
  gold: "#d8b45a",
  cloth: "#8a7a62",
};

// A shape drawn on the floor plan ([x, z] points, z running south as the map's squares do), to be
// stood up with `upright`
export function planShape(points: [number, number][]): THREE.Shape {
  const s = new THREE.Shape();
  points.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
  return s;
}
// A rounded rectangle on the floor plan, centred on the origin, `w` along x and `d` along z;
// radii for the north-west, north-east, south-east and south-west corners
export function planRect(w: number, d: number, r: number | [number, number, number, number]): THREE.Shape {
  const [nw, ne, se, sw] = typeof r === "number" ? [r, r, r, r] : r;
  // roundedRect runs from its lowest y, which is the plan's south once z is turned into -y
  return roundedRect(w, d, [sw, se, ne, nw], -w / 2, -d / 2);
}

// Stands a floor-plan outline up from y = `y`, `height` tall (a bevel softens its edges)
export function upright(k: Kit, shape: THREE.Shape, height: number, color: string, o: PartOptions & { bevel?: number; y?: number; curve?: number } = {}) {
  const bevel = Math.min(o.bevel ?? 0, height / 3);
  const [x, , z] = o.at ?? [0, 0, 0];
  return k.extrude(shape, Math.max(0.001, height - bevel * 2), color, { ...o, bevel, at: [x, (o.y ?? 0) + bevel, z], rot: [-Math.PI / 2, 0, 0] });
}

// A slab with rounded corners lying flat, centred on the origin
export function slab(k: Kit, w: number, d: number, height: number, color: string, o: PartOptions & { r?: number; y?: number; bevel?: number } = {}) {
  return upright(k, planRect(w, d, o.r ?? Math.min(w, d) * 0.2), height, color, { ...o, bevel: o.bevel ?? Math.min(0.03, height / 3) });
}

// A thin curved wall: part of a ring `R` across, `t` thick, `h` high, from `start` round `arc`
// (radians, 0 pointing south, as cylinders are drawn)
export function shell(k: Kit, R: number, t: number, h: number, color: string, o: PartOptions & { start?: number; arc?: number; y?: number } = {}) {
  const y = o.y ?? 0;
  return k.lathe([[R, y], [R + t, y], [R + t, y + h], [R, y + h], [R, y]], color, { ...o, seg: 24, start: o.start ?? 0, arc: o.arc ?? Math.PI * 2 });
}

// Small turned things: a stool, a bottle, a drum
export function stool(k: Kit, at: V3, color = C.woodDark, top = "#7a3b3b") {
  k.lathe([[0.1, 0], [0.1, 0.02], [0.03, 0.04], [0.025, 0.26], [0.06, 0.28], [0.12, 0.3], [0.12, 0.34], [0, 0.35]], color, { at, seg: 12, finish: "sheen" });
  k.cyl(0.12, 0.05, top, { at: [at[0], at[1] + 0.355, at[2]], seg: 14 });
}
export function bottle(k: Kit, at: V3, color: string, glow = false) {
  k.lathe([[0, 0], [0.035, 0], [0.04, 0.02], [0.04, 0.1], [0.015, 0.14], [0.012, 0.19], [0, 0.19]], color, { at, seg: 8, finish: glow ? "glow" : "glass" });
}
export function drum(k: Kit, at: V3, r: number, h: number, color: string) {
  k.lathe([[0, 0], [r * 0.92, 0], [r, h * 0.06], [r, h * 0.3], [r * 1.03, h * 0.33], [r, h * 0.36], [r, h * 0.64], [r * 1.03, h * 0.67], [r, h * 0.7], [r, h * 0.94], [r * 0.92, h], [0, h]], color, { at, seg: 14, finish: "sheen" });
}
// A crate with metal bands and a lit latch
export function crate(k: Kit, at: V3, size: V3, color: string, latch = C.amber) {
  const [w, h, d] = size;
  k.box(size, color, { at: [at[0], at[1] + h / 2, at[2]], round: 0.04 });
  for (const s of [-1, 1]) k.box([w + 0.012, h * 0.12, d + 0.012], C.steelDark, { at: [at[0], at[1] + h / 2 + s * h * 0.3, at[2]], finish: "sheen" });
  k.box([0.1, 0.06, 0.02], latch, { at: [at[0], at[1] + h * 0.6, at[2] + d / 2 + 0.01], finish: "glow" });
}
// A screen: a lit pane in a dark frame, tipped back by `tilt`
export function screen(k: Kit, at: V3, w: number, h: number, tilt: number, color = C.glow, turn = 0) {
  k.group(at, [0, turn, 0], undefined, () =>
    k.group(undefined, [-tilt, 0, 0], undefined, () => {
      k.box([w + 0.04, h + 0.04, 0.03], C.black, { round: 0.012, finish: "sheen" });
      k.box([w, h, 0.01], color, { at: [0, 0, 0.018], finish: "glow" });
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// Architecture. A building's look follows the world it stands on: rounded adobe with arches
// and domes in the desert, sleek hulls with portholes on stations and ocean platforms, hard
// corners in the cities and bunkers on volcanic and barren worlds. Rooms keep their squares;
// only the corners a building shows to the outside are rounded (shared walls stay straight).
// ---------------------------------------------------------------------------------------------

export interface Style {
  // How far an outside corner is rounded, in squares
  corner: number;
  // Doors and windows with round tops; round windows in hulls
  arch: boolean;
  porthole: boolean;
  // A dome over the room that holds the way in
  dome: boolean;
  // A band of a darker colour under the roof
  band: boolean;
}

export const r2 =(n: number) => Math.round(n * 100) / 100;

// A closed room seen from outside: walls rising from a rounded footprint (`radii` for the north-
// west, north-east, south-east and south-west corners), a roof slab and, if asked, a parapet
// round it. Drawn with its corner at the origin, w by d squares.
// The body of a room's block drawn with a wall set (surfaces.tsx): its matte part, the texture coordinates projected on it. `id` names the
// shape, so that it is built once.
export function TexturedBody({ id, set, tint, build, position }: { id: string; set: WallSet; tint: string; build: (k: Kit) => void; position: V3 }) {
  const geo = useMemo(() => {
    const k = new Kit();
    build(k);
    return k.bake(1 / WALL_TILE).matte ?? null;
  }, [id, set]);
  useEffect(() => () => geo?.dispose(), [geo]);
  return geo ? <mesh geometry={geo} position={position} material={wallMaterial(set, { tint })} castShadow receiveShadow /> : null;
}

// A door's leaf (1.5 seconds to open, 2.2 m-wide frames in squares: W 1.0, H 1.42): a hinged leaf swings open on its left edge, and a
// rising one (a hangar's or a gate's) rolls up into the frame. The leaf is the shape of its frame's opening (an arched frame has an arched
// leaf, a rounded one a rounded leaf: 2026-10-26, it was a plain board in every frame) and is made of what the settlement builds with
// (`DOOR_LOOKS` by the room's wall set: planks where the walls are plaster or sandstone, plate where they are concrete, rusted panels in
// brick slums and old hulls); a hangar's, a gate's or a vault's is painted metal (the wear set of public/textures/wear). `open` is set by
// the tap that uses the door. `bend` lays it on a curved wall (interiors/Walls.tsx `bendOf`).
export const DOOR_OPEN_SECONDS = 1.5;
export const DOOR_W = 1.0;
export const DOOR_H = 1.42;
// The outline of a doorway's opening (inside its frame), `inset` in from it all round but at the floor
export function doorShape(style: Pick<Style, "arch" | "porthole"> | undefined, inset = 0): THREE.Shape {
  const [w, h] = [DOOR_W - 0.2 - inset * 2, DOOR_H - 0.1 - inset];
  if (style?.arch) return archShape(w, h);
  const r = (style?.porthole ? 0.24 : 0.06) - inset;
  return roundedRect(w, h, [0, 0, r, r], -w / 2, 0);
}

// How far a window's frame reaches out from its wall's line on either side: past the faces of a room's wall (0.08 either side of the line) and of a
// building's outer wall (its face on the line, 0.16 or 0.2 in), so that it stands proud seen from the street and from inside the room
export const WINDOW_REACH = 0.2;

// ---------------------------------------------------------------------------------------------
// Buildings and settlements as seen from above a settlement or a planet: small models of a few
// units across, by what kind of place each is, in the colour of the world's walls.
// ---------------------------------------------------------------------------------------------

export function domeOn(k: Kit, at: V3, r: number, color: string, rim = true) {
  const profile: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const t = (i / 8) * (Math.PI / 2);
    profile.push([Math.cos(t) * r, Math.sin(t) * r * 0.9]);
  }
  k.lathe(profile, color, { at, seg: 24 });
  if (rim) k.torus(r, r * 0.05, shade(color, 0.8), { at: [at[0], at[1] + r * 0.03, at[2]], rot: [Math.PI / 2, 0, 0], seg: [6, 24] });
}
export function vaporator(k: Kit, at: V3, h = 2.2) {
  k.lathe([[0.14, 0], [0.1, 0.1], [0.06, h * 0.5], [0.08, h * 0.52], [0.04, h], [0, h + 0.08]], "#d7d2c4", { at, seg: 10, finish: "sheen" });
  for (let i = 0; i < 3; i++) k.box([0.36, 0.03, 0.05], "#d7d2c4", { at: [at[0] + Math.cos(i * 2.1) * 0.1, at[1] + h * 0.72, at[2] + Math.sin(i * 2.1) * 0.1], rot: [0, -i * 2.1, 0], finish: "sheen" });
}
export function tower(k: Kit, at: V3, r: number, h: number, color: string) {
  k.lathe([[r * 1.15, 0], [r * 1.15, 0.1], [r, 0.2], [r * 0.9, h], [r * 1.1, h + 0.05], [r * 1.1, h + 0.15], [r * 0.6, h + 0.35], [0, h + 0.5]], color, { at, seg: 18 });
  for (let i = 0; i < 3; i++) k.box([r * 0.5, 0.1, 0.04], "#ffd98a", { at: [at[0] + Math.sin(i * 2.1) * r * 0.93, at[1] + h * 0.6, at[2] + Math.cos(i * 2.1) * r * 0.93], rot: [0, i * 2.1, 0], finish: "glow" });
}
export function rocks(k: Kit, list: [number, number, number, string?][]) {
  list.forEach(([x, z, r, c], i) => k.blob(r, c ?? C.rock, { at: [x, r * 0.55, z], seed: i * 3 + 1, rough: 0.32, squash: [1, 0.8, 1] }));
}
export function hullWreck(k: Kit, color = "#8b9299") {
  k.group([0, 0.4, 0], [0.25, 0.5, 0.2], undefined, () => {
    hullAlongX(k, [[0.2, -1.4], [0.65, -1.2], [0.72, 0], [0.6, 1.0], [0.2, 1.5], [0, 1.55]], color, { at: [0, 0.2, 0] });
    k.box([1.2, 0.08, 0.9], "#59636d", { at: [0.2, 0.6, 0.9], rot: [0.4, 0, 0], round: 0.03 });
    k.box([0.5, 0.3, 0.5], "#2b2b2b", { at: [-0.6, 0.0, -0.4], round: 0.05 });
  });
}

// A hull turned round the x axis: points are [radius, x] from stern to bow
export function hullAlongX(k: Kit, profile: [number, number][], color: string, o: PartOptions & { seg?: number } = {}) {
  const [x, y, z] = o.at ?? [0, 0, 0];
  k.group([x, y, z], o.rot, o.scale, () => k.lathe(profile, color, { rot: [0, 0, -Math.PI / 2], seg: o.seg ?? 18, finish: o.finish ?? "sheen" }));
}

// How big a droid is (2026-11-04; the user: "there seem to be a number of SIGNIFICANT mis-matches" in the scales of droids). A figure of scale 1 is
// 67 inches (1.702 m) tall and 1.21 units high (lookOf), so 1 m is UNITS_PER_M units. Each series is built at a size of its own (a probe's ball
// floated at 1.5, a B1 stood shorter than a person), so a droid is scaled after it is built to the stature it has in the books or the films:
// DROID_METRES (the stat block's text where it gives one: the pit droid "1.19 meters tall", the Viper "1.6 meters in height", the JK-13
// "chest-high"; otherwise the canon height, from the films and the encyclopaedias as I remember them: the one place to adjust them)
export const UNITS_PER_M = 1.21 / 1.702;
