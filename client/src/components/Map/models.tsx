import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { create } from "zustand";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";
import { FACTIONS, insideHull, shipFactionOf, shipKitName as kitNameOf, speederKind, type HullDeck, type HullFile, type HullPlan, type ShipFaction } from "@shared/logic";
import { genderOf } from "@shared/logic/relations";
import { boxUV, surfaceMaterial, SURFACE_GRAIN, WALL_TILE, wallMaterial, type WallSet } from "./surfaces";
import { shaderPatch } from "./babylon";
import { skinOf, type RoomLook } from "./interiors/wealth";
import { useModels, splitByFinish, type MarkFinish } from "./interiors/assets";
import { codeTurn, extraSpots, extrasOf, fitPiece, isBaked, maxHeightOf, pieceOf, stretches, type PackId } from "./interiors/packs";
import { usePackNamed } from "./packs";
import type { Tone } from "./interiors/tones";
import { advance, personaOf, type Persona, type Wave, bob, LIMB, LIMBS, SHIN_OF, WALKER, DEKA, DEKA_LEGS, limbMaterial, applyPivots, humanPose, easeMotion, eased, motion, nowSeconds, holdOf, saberStyleOf, type Motion, type Hold, type SaberStyle, standing, gaitPose, bodyOf, rollBall, restPose, applyPose, setLimbQuaternion, GAITS, easeSit, smooth, seatedPose, shotPose, blendPose, envelope, crewPose, standActPose, overlayAct, STAND_ACT_SECONDS, trackFigure, posedPoint, GLOWS, bowArms, gunArms, aimStep, aimTurns, type AimState, type Glow, type Gait, type Stride, type SeatState, type SeatPose, type SeatRole, turnStep, turnStyleOf, turnLead, turnBank, wrapYaw, type TurnStyle, type Turning, reachGrips } from "./interiors/limbs";
import { armourParts, loadArmour, useArmourParts, bodyParts, useBodyParts, creatureParts, useCreatureParts, faceParts, useFaceParts, hairParts, useHairParts, gunParts, useGunParts, archParts, useArchParts, modParts, useModParts, modIntParts, useModIntParts, speciesParts, useSpeciesParts, shipParts, useShipParts, fitLimb, fitBlock, NOMINAL, type Part, type Piece, type CreatureParts } from "./interiors/body";
import { saberKitOf, type SaberKit } from "./interiors/limbs";
import { STAFF_ARMS } from "./interiors/saberplay";
import { ARROW, handOf, wantsOf, tossStyleOf, suitWorn, glovesOf, bootsOf, hasBandolier, costumeOfArmour, costumeOfClothes, type Gear, type Want, type Slot, type SuitStyle, type CostumeStyle } from "./interiors/gear";
import { gunGeometry } from "./interiors/weapons";
import { Exhaust, nozzlesOf, type ExhaustStyle, type Nozzle } from "./vfx";
import { MOD_REGIONS, MOD_TEXTURED, TIMBER_REGIONS, INTERIOR_LOOK, runOf, roofEdgeRuns, roofTileOf, roofTiles, skinScaleY, drumDoorBay, type ExtPack, type Skin, type BayPlace, type InteriorStyle, type RoomPiece } from "./interiors/modular";
import { archColour, ARCH_FINISH, storeyPlan, bayAt, baysFor, bayFit, turnFor, ARCH_STOREY, reliefOf, type Placed, type Family } from "./interiors/architecture";
import speciesHeadsJson from "@shared/art/speciesHeads.json";
import shipKitJson from "@shared/art/shipKit.json";
import shipHullsJson from "@shared/art/shipHulls.json";
import { bodyAnchor, holdAt, bowAt, offHandAt, headFit, torsoFit, moduleAnchor, type HeadTraits } from "./interiors/anchors";
import { composeSaber, tintGlow, withHalo, modelInfo, itemRef, assetPath, bowString, modelUrl } from "./interiors/items";
import { toneNameOf, type KitLook } from "./interiors/kitbash";
import { TONES } from "./interiors/tones";
import { hullWear, speederWear, type Wear } from "./interiors/wear";
import { holeOf, layAlong, openingHalf, openingSpans, shellAlong, type Bend } from "./interiors/Walls";
import { outline, outlineOf, type Outline } from "@shared/logic/footprint";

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
// The finishes a figure's colours may be dressed in, over the plain ones they were drawn in
export const FIGURE_FINISHES: Finish[] = ["skin", "face", "fabric", "leather", "shell", "plate", "scales", "hair", "fur", "droid", "cyber", "weave", "mesh"];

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

interface PartOptions {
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

  // Draws a limb that swings about `pivot` (in the current frame) in an animated build: 1 and 2 the legs, 3 and 4 the arms (limbs.ts LIMB)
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
  // The pivot of each limb drawn (three numbers a limb, interiors/limbs.ts LIMB), and which limbs were drawn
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

const CACHE = new Map<string, { model: Baked; users: number; idle?: ReturnType<typeof setTimeout> }>();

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

// ---------------------------------------------------------------------------------------------
// Fur (2026-10-26, asked by the user: "give hairy creatures a more realistic look"). A furry body is drawn again in shells, each pushed
// out along the surface a little further than the last and drooping a little, and each keeps only the texels of the strand map
// (textures/figure/fur/strands.png) whose hair reaches that high: hairs that thin to their tips, darker at the roots. The shells are
// one instanced draw (the instance is the shell); on a moving figure the shells' material swings with the limbs (interiors/limbs.ts).
// ---------------------------------------------------------------------------------------------
export const FUR_SHELLS = { full: 12, lite: 6 };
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

// How many models are baked now (for the play-through test and the gallery)
export const bakedCount = () => CACHE.size;

// ---------------------------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------------------------

export const hue = (text: string) => Array.from(text).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 360, 7);
export const pickOf = <T,>(list: T[], text: string, salt = 0): T => list[(hue(text) + salt * 7) % list.length];
const shade = (color: string, k: number) => `#${new THREE.Color(color).multiplyScalar(k).getHexString()}`;
const luminance = (color: string) => { const c = new THREE.Color(color); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
const mix = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;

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
export { shade, mix };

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
function upright(k: Kit, shape: THREE.Shape, height: number, color: string, o: PartOptions & { bevel?: number; y?: number; curve?: number } = {}) {
  const bevel = Math.min(o.bevel ?? 0, height / 3);
  const [x, , z] = o.at ?? [0, 0, 0];
  return k.extrude(shape, Math.max(0.001, height - bevel * 2), color, { ...o, bevel, at: [x, (o.y ?? 0) + bevel, z], rot: [-Math.PI / 2, 0, 0] });
}

// A slab with rounded corners lying flat, centred on the origin
function slab(k: Kit, w: number, d: number, height: number, color: string, o: PartOptions & { r?: number; y?: number; bevel?: number } = {}) {
  return upright(k, planRect(w, d, o.r ?? Math.min(w, d) * 0.2), height, color, { ...o, bevel: o.bevel ?? Math.min(0.03, height / 3) });
}

// A thin curved wall: part of a ring `R` across, `t` thick, `h` high, from `start` round `arc`
// (radians, 0 pointing south, as cylinders are drawn)
function shell(k: Kit, R: number, t: number, h: number, color: string, o: PartOptions & { start?: number; arc?: number; y?: number } = {}) {
  const y = o.y ?? 0;
  return k.lathe([[R, y], [R + t, y], [R + t, y + h], [R, y + h], [R, y]], color, { ...o, seg: 24, start: o.start ?? 0, arc: o.arc ?? Math.PI * 2 });
}

// Small turned things: a stool, a bottle, a drum
function stool(k: Kit, at: V3, color = C.woodDark, top = "#7a3b3b") {
  k.lathe([[0.1, 0], [0.1, 0.02], [0.03, 0.04], [0.025, 0.26], [0.06, 0.28], [0.12, 0.3], [0.12, 0.34], [0, 0.35]], color, { at, seg: 12, finish: "sheen" });
  k.cyl(0.12, 0.05, top, { at: [at[0], at[1] + 0.355, at[2]], seg: 14 });
}
function bottle(k: Kit, at: V3, color: string, glow = false) {
  k.lathe([[0, 0], [0.035, 0], [0.04, 0.02], [0.04, 0.1], [0.015, 0.14], [0.012, 0.19], [0, 0.19]], color, { at, seg: 8, finish: glow ? "glow" : "glass" });
}
function drum(k: Kit, at: V3, r: number, h: number, color: string) {
  k.lathe([[0, 0], [r * 0.92, 0], [r, h * 0.06], [r, h * 0.3], [r * 1.03, h * 0.33], [r, h * 0.36], [r, h * 0.64], [r * 1.03, h * 0.67], [r, h * 0.7], [r, h * 0.94], [r * 0.92, h], [0, h]], color, { at, seg: 14, finish: "sheen" });
}
// A crate with metal bands and a lit latch
function crate(k: Kit, at: V3, size: V3, color: string, latch = C.amber) {
  const [w, h, d] = size;
  k.box(size, color, { at: [at[0], at[1] + h / 2, at[2]], round: 0.04 });
  for (const s of [-1, 1]) k.box([w + 0.012, h * 0.12, d + 0.012], C.steelDark, { at: [at[0], at[1] + h / 2 + s * h * 0.3, at[2]], finish: "sheen" });
  k.box([0.1, 0.06, 0.02], latch, { at: [at[0], at[1] + h * 0.6, at[2] + d / 2 + 0.01], finish: "glow" });
}
// A screen: a lit pane in a dark frame, tipped back by `tilt`
function screen(k: Kit, at: V3, w: number, h: number, tilt: number, color = C.glow, turn = 0) {
  k.group(at, [0, turn, 0], undefined, () =>
    k.group(undefined, [-tilt, 0, 0], undefined, () => {
      k.box([w + 0.04, h + 0.04, 0.03], C.black, { round: 0.012, finish: "sheen" });
      k.box([w, h, 0.01], color, { at: [0, 0, 0.018], finish: "glow" });
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// Furniture, by what it is called (the names come from ROOM_PLANS and the ship decks in
// shared/logic), drawn on the squares it stands on: w by h, with its corner at the origin.
// Each piece is built lying along x and centred, then turned to lie along the longer side.
// `seed` gives rocks and crates a shape of their own.
// ---------------------------------------------------------------------------------------------

// A piece of a room's furniture: from the room's pack where the pack has it (turned to face away from its wall, fitted to its
// footprint and the height the piece may reach, repeated along a long side, and in the room's palette: `tone`), else drawn by
// the code (CodeFurniture). Until the pack's file is in, the code's piece stands.
// `hull`: the kit hull a piece holds (a parked starfighter's, its ref `hull:<name>`)
export function Furniture({ name, w, h, seed = 0, look, pack, tone, face = 0, bare, round, hull }: { name: string; w: number; h: number; seed?: number; look?: RoomLook; pack?: PackId; tone?: Tone; face?: number; bare?: boolean; round?: boolean; hull?: string }) {
  // (a ship's own pieces: the starfighter parked in its bay, at its real size, and the boarding ramp let down through a hatch in the floor)
  if (/^parked starfighter/i.test(name)) return <ParkedStarfighter hull={hull} w={w} h={h} />;
  if (/^boarding ramp/i.test(name)) return <BellyRamp make={shipMakeOf(/^ship_(\w+)/.exec(pack ?? "")?.[1]) ?? "civilian"} w={w} h={h} />;
  // (in a round or oval room a piece against the wall is the curved one where there is one)
  const file = pieceOf(pack, name, !bare, !!round && Math.min(w, h) <= 2);
  if (file) return <PackPiece file={file} name={name} w={w} h={h} seed={seed} look={look} tone={tone} face={face} />;
  return <CodeFurniture name={name} w={w} h={h} seed={seed} look={look} bare={bare} face={face} />;
}

function PackPiece({ file, name, w, h, seed, look, tone, face }: { file: string; name: string; w: number; h: number; seed: number; look?: RoomLook; tone?: Tone; face: number }) {
  // (a ship's piece is coloured already, in its maker's paint)
  // (and what comes with it, in the same palette: a cantina table's chairs, drinks and lamp, a banquet table's chandelier: interiors/packs.ts EXTRAS)
  const extras = extrasOf(file, name);
  const files = useModels([file, ...extras.map((e) => `/assets/${e.file}.glb`)], "base", isBaked(file) ? undefined : tone);
  const geometry = files[file];
  const extraKey = extras.map((e) => (files[`/assets/${e.file}.glb`] ? 1 : 0)).join("");
  const placed = useMemo(() => {
    if (!geometry) return null;
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new THREE.Vector3());
    const fit = fitPiece([size.x, size.y, size.z], w, h, face, maxHeightOf(name), stretches(name));
    // The stretch is along the model's axis that ends up on the footprint's longer side
    const quarter = Math.abs(Math.abs(fit.turn) % Math.PI - Math.PI / 2) < 1e-6;
    const stretchX = fit.alongX !== quarter;
    const copies = fit.offsets.map((offset) => {
      const g = geometry.clone();
      g.scale(fit.scale * (stretchX ? fit.stretch : 1), fit.scale, fit.scale * (stretchX ? 1 : fit.stretch));
      g.rotateY(fit.turn);
      g.translate(w / 2 + (fit.alongX ? offset : 0), 0, h / 2 + (fit.alongX ? 0 : offset));
      return g;
    });
    for (const e of extras) {
      const eg = files[`/assets/${e.file}.glb`];
      if (!eg) continue;
      eg.computeBoundingBox();
      const es = eg.boundingBox!.getSize(new THREE.Vector3());
      for (const spot of extraSpots(e, w, h, size.y * fit.scale, [es.x, es.y, es.z])) {
        const g = eg.clone();
        g.rotateY(spot.turn);
        g.translate(...spot.at);
        copies.push(g);
      }
    }
    const merged = copies.length === 1 ? copies[0] : mergeGeometries(copies, false) ?? copies[0];
    if (copies.length > 1) copies.forEach((g) => g !== merged && g.dispose());
    return merged;
  }, [geometry, w, h, face, name, extraKey]);
  useEffect(() => () => placed?.dispose(), [placed]);
  if (!placed) return <CodeFurniture name={name} w={w} h={h} seed={seed} look={look} />;
  return (
    <mesh geometry={placed} castShadow receiveShadow>
      <meshLambertMaterial vertexColors />
    </mesh>
  );
}

// `bare` is a piece that carries stock drawn on it (interiors/Stock.tsx): a shelf without the generic wares, a stand without its dummy
function CodeFurniture({ name, w, h, seed = 0, look, bare = false, face = 0 }: { name: string; w: number; h: number; seed?: number; look?: RoomLook; bare?: boolean; face?: number }) {
  const n = name.toLowerCase();
  const varied = /boulder|rubble|rock|crate|pallet|parts bin/.test(n) ? seed % 4 : 0;
  const piece = (
    <Model id={`furn:${n}:${w}x${h}:${varied}${bare ? ":bare" : ""}${look ? `:${look.wood}${look.cloth}${look.metal}` : ""}`} build={(k) => { if (look) k.skin = skinOf(look); k.group([w / 2, 0, h / 2], w >= h ? undefined : [0, Math.PI / 2, 0], undefined, () => buildFurniture(k, n, Math.max(w, h), Math.min(w, h), varied, bare)); }}>
      {furnitureLights(n, w, h)}
    </Model>
  );
  // (the piece is drawn once for all that stand alike, its back to -z; one against a wall on the other side is turned half a turn about
  // its middle out here, not in what is drawn: interiors/packs.ts `codeTurn`)
  const half = Math.abs(codeTurn(face, w, h) - (w >= h ? 0 : Math.PI / 2)) > 1;
  return half ? (
    <group position={[w / 2, 0, h / 2]} rotation={[0, Math.PI, 0]}>
      <group position={[-w / 2, 0, -h / 2]}>{piece}</group>
    </group>
  ) : piece;
}

// The lights and holograms that go with a piece (not baked: they shine or turn)
function furnitureLights(n: string, w: number, h: number): ReactNode {
  if (/bandstand/.test(n)) return <pointLight position={[w / 2, 1.6, h / 2]} color="#f0abfc" intensity={1.4} distance={5} />;
  if (/reactor core/.test(n)) return <pointLight position={[w / 2, 1, h / 2]} color={C.glow} intensity={2} distance={6} />;
  if (/campfire/.test(n)) return <pointLight position={[w / 2, 0.5, h / 2]} color="#ffb347" intensity={2} distance={5} />;
  if (/holo-table/.test(n)) return <Hologram at={[w / 2, 0.95, h / 2]} r={Math.min(w, h) * 0.26} />;
  if (/viewscreen/.test(n)) return <TacticalDisplay w={w} h={h} />;
  return null;
}

// A slowly turning hologram of a planet with its ring of moons
function Hologram({ at, r }: { at: V3; r: number }) {
  const g = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (g.current) g.current.rotation.y += Math.min(delta, 0.1) * 0.4;
  });
  return (
    <group ref={g} position={at}>
      <mesh raycast={() => null}><sphereGeometry args={[r, 14, 10]} /><meshBasicMaterial color={C.glow} transparent opacity={0.4} wireframe /></mesh>
      <mesh rotation={[Math.PI / 2.3, 0, 0]} raycast={() => null}><torusGeometry args={[r * 1.5, 0.008, 4, 40]} /><meshBasicMaterial color={C.glow} transparent opacity={0.6} /></mesh>
      <mesh position={[r * 1.5, 0, 0]} raycast={() => null}><sphereGeometry args={[r * 0.14, 8, 6]} /><meshBasicMaterial color="#a5f3fc" /></mesh>
    </group>
  );
}

// A bucket seat on a swivel: a curved back, armrests, and the station's controls before it
function buildSeat(k: Kit, n: string) {
  const gunner = /gunnery/.test(n);
  const upholstery = gunner ? "#4a3d3d" : "#3d4856";
  k.lathe([[0.2, 0], [0.2, 0.03], [0.06, 0.06], [0.05, 0.3], [0, 0.3]], C.black, { seg: 12, finish: "sheen" });
  k.box([0.46, 0.09, 0.44], upholstery, { at: [0, 0.36, 0], round: 0.04 });
  shell(k, 0.24, 0.07, 0.62, upholstery, { at: [0, 0, 0.02], start: Math.PI / 2 + 0.2, arc: Math.PI - 0.4, y: 0.36 });
  k.pair((s) => k.capsule(0.035, 0.3, shade(upholstery, 0.8), { at: [s * 0.24, 0.5, 0.02], rot: [Math.PI / 2, 0, 0] }));
  if (/command/.test(n)) return;
  k.group([0, 0, 0.44], undefined, undefined, () => {
    k.box([0.5, 0.42, 0.22], C.black, { at: [0, 0.3, 0], round: 0.04, finish: "sheen" });
    screen(k, [0, 0.6, -0.02], 0.4, 0.18, 0.6, gunner ? C.red : C.glow);
    if (gunner) k.pair((s) => k.capsule(0.03, 0.12, C.steel, { at: [s * 0.12, 0.6, -0.14], rot: [0.5, 0, 0], finish: "sheen" }));
    else k.torus(0.08, 0.018, C.steel, { at: [0, 0.56, -0.14], rot: [0.4, 0, 0], arc: Math.PI, finish: "sheen" });
  });
}

// Where the stools of a table stand, in squares from the corner of its footprint, and the way each faces (toward the middle): a Sabacc table has
// five (2026-10-27: the people who play at it sit on them: LocalMap Life, the gallery's `table`)
export const SABACC_STOOLS = 5;
export function stoolsOf(name: string, w: number, h: number): { x: number; y: number; face: number }[] {
  if (!/sabacc/i.test(name)) return [];
  const r = Math.min(w, h) * 0.5;
  return Array.from({ length: SABACC_STOOLS }, (_, i) => {
    const a = i * ((Math.PI * 2) / SABACC_STOOLS) + 0.6;
    return { x: w / 2 + Math.cos(a) * r, y: h / 2 + Math.sin(a) * r, face: Math.atan2(-Math.cos(a), -Math.sin(a)) };
  });
}

function buildFurniture(k: Kit, n: string, L: number, D: number, seed: number, bare = false) {
  const back = -D / 2;
  // Posts at the corners of a footprint, inset by `m`
  const corners = (m: number) => [[-L / 2 + m, -D / 2 + m], [L / 2 - m, -D / 2 + m], [-L / 2 + m, D / 2 - m], [L / 2 - m, D / 2 - m]] as [number, number][];
  const stools = (count: number, r: number) => {
    for (let i = 0; i < count; i++) stool(k, [Math.cos(i * ((Math.PI * 2) / count) + 0.6) * r, 0, Math.sin(i * ((Math.PI * 2) / count) + 0.6) * r]);
  };

  if (/pit trap/.test(n)) {
    k.box([L - 0.08, 0.02, D - 0.08], "#05070a", { at: [0, 0.005, 0] });
    for (const [x, z, sx, sz] of [[0, -D / 2 + 0.04, L, 0.08], [0, D / 2 - 0.04, L, 0.08], [-L / 2 + 0.04, 0, 0.08, D], [L / 2 - 0.04, 0, 0.08, D]]) k.box([sx, 0.05, sz], C.amber, { at: [x, 0.03, z], finish: "glow" });
    return;
  }
  if (/curtain wall/.test(n)) {
    // A stone wall with a walk along the top and a toothed parapet, as long as the piece is
    k.box([L, 2.0, D * 0.8], "#9a9288", { at: [0, 1.0, 0], round: 0.04 });
    k.box([L, 0.1, D], "#7a736a", { at: [0, 2.05, 0], round: 0.02 });
    const teeth = Math.max(1, Math.floor(L / 0.9));
    for (let i = 0; i < teeth; i++) k.box([0.5, 0.34, D * 0.34], "#8a8278", { at: [-L / 2 + (i + 0.5) * (L / teeth), 2.3, -D * 0.28], round: 0.02 });
    return;
  }
  if (/sales counter/.test(n)) {
    k.box([L - 0.2, 0.62, D - 0.3], C.woodDark, { at: [0, 0.31, 0], round: 0.04 });
    k.box([L - 0.1, 0.05, D - 0.2], "#c9b48a", { at: [0, 0.64, 0], round: 0.02, finish: "sheen" });
    k.box([L - 0.34, 0.3, D - 0.46], "#bfe8f5", { at: [0, 0.82, 0.02], finish: "glass" });
    screen(k, [L / 2 - 0.45, 0.7, -0.05], 0.3, 0.2, 0.7);
    return;
  }
  if (/display shelf|goods shelf|curio shelf|droid parts shelf|herb rack|instrument rack|wares rack/.test(n)) {
    // A shelving unit against a wall, its shelves loaded with what the shop sells
    const wares = /droid parts/.test(n) ? [C.steel, C.amber, C.steelDark] : /herb/.test(n) ? ["#6a9a4a", "#9aa05a", "#7a5a8a"] : /curio/.test(n) ? [C.gold, "#8a6a9a", "#c8663a"] : /instrument/.test(n) ? [C.wood, "#a1495a", C.gold] : /goods/.test(n) ? ["#c8663a", "#e8dcc0", "#4f8a8b"] : [C.steel, "#5f7a9a", C.amber];
    k.box([L - 0.16, 1.5, 0.06], C.woodDark, { at: [0, 0.75, back + 0.14], round: 0.015 });
    for (const x of [-L / 2 + 0.12, L / 2 - 0.12]) k.box([0.06, 1.5, D - 0.3], C.woodDark, { at: [x, 0.75, 0.02], round: 0.015 });
    for (const [j, y] of [0.04, 0.4, 0.78, 1.14, 1.48].entries()) {
      k.box([L - 0.2, 0.04, D - 0.34], C.wood, { at: [0, y, 0.02], round: 0.01 });
      if (j === 4 || bare) continue;
      const count = Math.max(2, Math.round(L * 2.4));
      for (let i = 0; i < count; i++) {
        const x = -L / 2 + 0.3 + (i * (L - 0.6)) / Math.max(1, count - 1);
        const c = wares[(i + j + seed) % wares.length];
        if ((i + j) % 3 === 0) k.sphere(0.08, c, { at: [x, y + 0.12, 0.02], seg: [8, 6], finish: /droid|curio|instrument/.test(n) ? "sheen" : "matte" });
        else if ((i + j) % 3 === 1) k.cyl(0.06, 0.2, c, { at: [x, y + 0.12, 0.02], seg: 8 });
        else k.box([0.16, 0.18, 0.16], c, { at: [x, y + 0.11, 0.02], round: 0.02 });
      }
    }
    return;
  }
  if (/produce bin/.test(n)) {
    k.box([L - 0.2, 0.28, D - 0.2], C.wood, { at: [0, 0.14, 0], round: 0.03 });
    for (let i = 0; i < (bare ? 0 : 6); i++) k.blob(0.11, ["#c8663a", "#9fbf5a", "#d6a85a", "#a1495a"][(i + seed) % 4], { at: [(i % 3 - 1) * 0.24, 0.32, (Math.floor(i / 3) - 0.5) * 0.24], smooth: true, rough: 0.15, seed: i, squash: [1, 0.85, 1] });
    return;
  }
  if (/cloth bolts/.test(n)) {
    k.box([L - 0.2, 0.5, 0.16], C.woodDark, { at: [0, 0.25, back + 0.16], round: 0.02 });
    for (let i = 0; i < Math.round(L * 2.2); i++) k.cyl(0.1, 0.5, ["#c8663a", "#4f8a8b", "#a1495a", "#e8dcc0", "#5a6a9a"][i % 5], { at: [-L / 2 + 0.25 + i * 0.4, 0.62 + (i % 2) * 0.16, back + 0.2], rot: [Math.PI / 2, 0, 0], seg: 12, finish: "cloth" });
    return;
  }
  if (/display case|display table/.test(n)) {
    k.box([L - 0.2, 0.7, D - 0.2], C.black, { at: [0, 0.35, 0], round: 0.03, finish: "sheen" });
    k.box([L - 0.26, 0.26, D - 0.26], "#bfe8f5", { at: [0, 0.83, 0], finish: "glass" });
    for (let i = 0; i < Math.round(L * 1.6); i++) k.box([0.12, 0.05, 0.1], [C.gold, C.steelLight, "#8a6a9a", C.glow][(i + seed) % 4], { at: [-L / 2 + 0.3 + i * 0.3, 0.74, (i % 2) * 0.1 - 0.05], rot: [0, i, 0], finish: i % 3 ? "sheen" : "glow" });
    return;
  }
  if (/clothing rack/.test(n)) {
    for (const x of [-L / 2 + 0.15, L / 2 - 0.15]) k.cyl(0.025, 1.4, C.steelDark, { at: [x, 0.7, 0], seg: 6 });
    k.cyl(0.02, L - 0.3, C.steelLight, { at: [0, 1.38, 0], rot: [0, 0, Math.PI / 2], seg: 6, finish: "sheen" });
    if (!bare) for (let i = 0; i < Math.round(L * 3); i++) k.box([0.07, 0.56, 0.3], ["#7d3b4a", "#3a6a9a", "#c9a56e", "#4f6b4a", "#e8dcc0"][(i + seed) % 5], { at: [-L / 2 + 0.3 + i * 0.28, 1.08, 0], finish: "cloth" });
    return;
  }
  if (/armor stand/.test(n)) {
    if (bare) return;
    k.lathe([[0.2, 0], [0.2, 0.03], [0.04, 0.06], [0.04, 0.5], [0, 0.5]], C.black, { seg: 10, finish: "sheen" });
    k.box([0.4, 0.46, 0.22], [C.steel, "#6b4f36", "#3f5f7a"][seed % 3], { at: [0, 0.78, 0], round: 0.08, finish: "sheen" });
    k.pair((s) => k.box([0.18, 0.12, 0.2], C.steelDark, { at: [s * 0.28, 0.96, 0], round: 0.04, finish: "sheen" }));
    k.sphere(0.13, C.steelLight, { at: [0, 1.18, 0], finish: "sheen" });
    k.box([0.2, 0.05, 0.02], C.glow, { at: [0, 1.2, 0.12], finish: "glow" });
    return;
  }
  if (/holo display/.test(n)) {
    k.lathe([[0.26, 0], [0.26, 0.04], [0.14, 0.1], [0.12, 0.7], [0.24, 0.76], [0, 0.76]], C.black, { seg: 14, finish: "sheen" });
    k.cone(0.18, 0.5, C.glow, { at: [0, 1.0, 0], finish: "haze" });
    k.sphere(0.09, C.glow, { at: [0, 1.12, 0], finish: "glow" });
    return;
  }
  if (/droid plinth/.test(n)) {
    // A low round display stand with a lit rim: a droid for sale stands on it (drawn by the map, not baked in)
    k.lathe([[0.42, 0], [0.42, 0.06], [0.38, 0.12], [0.36, 0.14], [0, 0.14]], C.steelDark, { seg: 20, finish: "sheen" });
    k.torus(0.4, 0.015, C.glow, { at: [0, 0.1, 0], rot: [Math.PI / 2, 0, 0], seg: [4, 28], finish: "glow" });
    k.box([0.26, 0.05, 0.02], C.amber, { at: [0, 0.08, 0.41], finish: "glow" });
    return;
  }
  if (/charging station/.test(n)) {
    k.box([0.5, 1.3, 0.32], C.steelDark, { at: [0, 0.65, -0.05], round: 0.05, finish: "sheen" });
    screen(k, [0, 1.0, 0.12], 0.32, 0.18, 0.6, C.glow);
    k.capsule(0.03, 0.5, C.black, { at: [0.18, 0.5, 0.18], rot: [0.3, 0, 0] });
    k.box([0.6, 0.06, 0.5], C.steel, { at: [0, 0.03, 0.05], round: 0.02, finish: "sheen" });
    return;
  }
  if (/droid repair rig/.test(n)) {
    // A frame with arms over a cradle, a droid's work-stand
    k.box([L - 0.3, 0.3, D - 0.4], C.steelDark, { at: [0, 0.15, 0], round: 0.04, finish: "sheen" });
    for (const [x, z] of corners(0.25)) k.capsule(0.035, 1.6, C.steel, { at: [x, 0.8, z], finish: "sheen" });
    k.box([L - 0.4, 0.06, 0.06], C.steel, { at: [0, 1.6, -D / 2 + 0.25], finish: "sheen" });
    k.box([L - 0.4, 0.06, 0.06], C.steel, { at: [0, 1.6, D / 2 - 0.25], finish: "sheen" });
    k.pair((s) => k.capsule(0.03, 0.5, C.amber, { at: [s * 0.3, 1.32, 0], rot: [0, 0, s * 0.5], finish: "sheen" }));
    k.sphere(0.05, C.red, { at: [0, 1.06, 0], finish: "glow" });
    return;
  }
  if (/statuette plinth/.test(n)) {
    k.box([0.5, 0.6, 0.5], "#b8b2a4", { at: [0, 0.3, 0], round: 0.04 });
    if (bare) return;
    k.capsule(0.07, 0.22, C.gold, { at: [0, 0.82, 0], finish: "sheen" });
    k.sphere(0.06, C.gold, { at: [0, 1.04, 0], finish: "sheen" });
    return;
  }
  if (/starship part/.test(n)) {
    k.box([L - 0.2, 0.18, D - 0.3], C.steelDark, { at: [0, 0.09, 0], round: 0.03, finish: "sheen" });
    if (bare) return;
    k.lathe([[0.16, -0.5], [0.3, -0.3], [0.32, 0.1], [0.2, 0.5], [0.1, 0.7]], C.steel, { at: [0, 0.5, 0], rot: [0, 0, Math.PI / 2], seg: 16, finish: "sheen" });
    if (!bare) k.torus(0.3, 0.03, C.glow, { at: [-0.3, 0.5, 0], rot: [0, Math.PI / 2, 0], seg: [5, 18], finish: "glow" });
    return;
  }
  if (/bandstand/.test(n)) {
    // A rounded stage with an acoustic shell curving round its back and footlights along its edge
    slab(k, L - 0.06, D - 0.06, 0.22, "#3a2f45", { r: 0.45 });
    slab(k, L - 0.3, D - 0.3, 0.02, "#5b4a70", { r: 0.3, y: 0.22 });
    shell(k, D * 0.75, 0.06, 1.3, "#2b2236", { at: [0, 0, D * 0.15], start: Math.PI / 2 + 0.3, arc: Math.PI - 0.6, y: 0.22 });
    for (let i = 0; i < Math.round(L) * 2; i++) k.sphere(0.05, ["#f472b6", C.glow, "#fde68a"][i % 3], { at: [-L / 2 + 0.3 + i * ((L - 0.6) / (Math.round(L) * 2 - 1)), 0.24, D / 2 - 0.08], finish: "glow", seg: [8, 6] });
    return;
  }
  if (/bar counter/.test(n)) {
    // A counter with rounded ends, a polished top, a lit kick strip and bottles along it
    const d = D - 0.24;
    upright(k, planRect(L - 0.12, d, d / 2), 0.66, C.woodDark, { bevel: 0.02 });
    upright(k, planRect(L - 0.02, d + 0.12, (d + 0.12) / 2), 0.06, "#b07a4c", { y: 0.66, bevel: 0.02, finish: "sheen" });
    upright(k, planRect(L - 0.1, d + 0.02, (d + 0.02) / 2), 0.04, C.glow, { y: 0.05, finish: "glow" });
    // (bottles and tankards of the item models stand there instead when the counter carries stock: `bare`, interiors/stock.ts "bar")
    if (!bare) for (let i = 0; i < Math.floor(L) * 2; i++) bottle(k, [-L / 2 + 0.4 + i * 0.5, 0.72, (i % 2 ? 0.08 : -0.06)], [C.glow, C.amber, C.green, "#c084fc"][i % 4], i % 3 === 0);
    return;
  }
  if (/sabacc/.test(n)) {
    const r = D * 0.42;
    k.lathe([[0.32, 0], [0.32, 0.03], [0.1, 0.08], [0.08, 0.44], [0.2, 0.5], [0, 0.5]], C.black, { seg: 16, finish: "sheen" });
    k.cyl(r, 0.06, "#2f6b4a", { at: [0, 0.53, 0], seg: 28 });
    k.torus(r, 0.04, C.gold, { at: [0, 0.56, 0], rot: [Math.PI / 2, 0, 0], finish: "sheen", seg: [8, 32] });
    k.cyl(r * 0.25, 0.012, C.glow, { at: [0, 0.565, 0], finish: "glow" });
    for (let i = 0; i < 5; i++) k.box([0.08, 0.005, 0.11], "#f5f0e1", { at: [Math.cos(i * 1.256) * r * 0.62, 0.565, Math.sin(i * 1.256) * r * 0.62], rot: [0, i * 1.256, 0] });
    stools(5, D * 0.5);
    return;
  }
  if (/holo-table/.test(n)) {
    const r = D * 0.4;
    k.lathe([[r * 1.05, 0], [r * 1.05, 0.06], [r * 0.6, 0.18], [r * 0.55, 0.46], [r, 0.52], [r, 0.56], [0, 0.56]], C.black, { seg: 28, finish: "sheen" });
    k.torus(r * 0.82, 0.02, C.glow, { at: [0, 0.57, 0], rot: [Math.PI / 2, 0, 0], finish: "glow", seg: [6, 32] });
    k.cyl(r * 0.3, 0.01, C.glow, { at: [0, 0.57, 0], finish: "glow" });
    return;
  }
  if (/low table/.test(n)) {
    k.lathe([[0.18, 0], [0.18, 0.02], [0.06, 0.05], [0.05, 0.24], [0, 0.24]], C.black, { seg: 12, finish: "sheen" });
    upright(k, planRect(L - 0.3, D - 0.3, (D - 0.3) * 0.45), 0.05, C.wood, { y: 0.24, bevel: 0.015, finish: "sheen" });
    return;
  }
  if (/table/.test(n)) {
    if (L <= 1) {
      // A round table on a turned pedestal, with three stools
      k.lathe([[0.2, 0], [0.2, 0.02], [0.07, 0.06], [0.05, 0.46], [0.1, 0.5], [0, 0.5]], C.black, { seg: 14, finish: "sheen" });
      k.cyl(0.36, 0.05, C.wood, { at: [0, 0.52, 0], seg: 24, finish: "sheen" });
      k.torus(0.36, 0.02, C.woodDark, { at: [0, 0.52, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 28] });
      stools(3, 0.44);
      return;
    }
    // A long table with rounded corners, two pedestals and a bench down each side
    upright(k, planRect(L - 0.25, D - 0.3, 0.18), 0.05, C.wood, { y: 0.5, bevel: 0.015, finish: "sheen" });
    for (const x of [-L / 4, L / 4]) k.lathe([[0.16, 0], [0.16, 0.02], [0.05, 0.05], [0.045, 0.5], [0, 0.5]], C.black, { at: [x, 0, 0], seg: 12, finish: "sheen" });
    for (const s of [-1, 1]) {
      k.box([L - 0.4, 0.06, 0.2], C.woodDark, { at: [0, 0.3, s * 0.42], round: 0.025 });
      for (const x of [-L / 2 + 0.35, L / 2 - 0.35]) k.box([0.06, 0.28, 0.14], C.black, { at: [x, 0.14, s * 0.42], finish: "sheen" });
    }
    return;
  }
  if (/booth/.test(n)) {
    // A curved booth: a cushioned seat with a high back sweeping round it in a U
    const soft = "#7a3b3b";
    const rx = L / 2 - 0.06;
    const rz = D - 0.12;
    const outer: [number, number][] = [];
    const inner: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const t = (i / 16) * Math.PI;
      outer.push([Math.cos(t) * rx, D / 2 - 0.06 - Math.sin(t) * rz]);
      inner.unshift([Math.cos(t) * (rx - 0.16), D / 2 - 0.06 - Math.sin(t) * (rz - 0.16)]);
    }
    upright(k, planShape([...outer, ...inner]), 0.72, soft, { bevel: 0.03 });
    const seat: [number, number][] = inner.map(([x, z]) => [x * 0.98, z]);
    upright(k, planShape(seat), 0.32, shade(soft, 1.12), { bevel: 0.04 });
    k.box([L - 0.5, 0.02, 0.04], C.amber, { at: [0, 0.72, back + 0.12], finish: "glow" });
    return;
  }
  if (/couch/.test(n)) {
    const soft = "#5b6b8a";
    k.box([L - 0.2, 0.18, D - 0.2], shade(soft, 0.8), { at: [0, 0.12, 0], round: 0.05 });
    for (const s of [-1, 1]) k.box([(L - 0.5) / 2, 0.12, D - 0.4], soft, { at: [s * (L - 0.5) / 4, 0.27, 0.06], round: 0.05 });
    k.box([L - 0.3, 0.4, 0.16], soft, { at: [0, 0.42, back + 0.18], round: 0.07 });
    k.pair((s) => k.capsule(0.09, D - 0.45, shade(soft, 0.9), { at: [s * (L / 2 - 0.16), 0.33, 0.02], rot: [Math.PI / 2, 0, 0] }));
    return;
  }
  if (/bench/.test(n)) {
    k.box([L - 0.2, 0.06, D - 0.5], C.steelDark, { at: [0, 0.32, 0.05], round: 0.025, finish: "sheen" });
    k.box([L - 0.24, 0.28, 0.05], C.steelDark, { at: [0, 0.55, back + 0.22], rot: [-0.18, 0, 0], round: 0.02, finish: "sheen" });
    for (const x of [-L / 2 + 0.3, L / 2 - 0.3]) k.tube([[x, 0, 0.18], [x, 0.18, 0.12], [x, 0.3, 0.02], [x, 0.36, back + 0.2], [x, 0.7, back + 0.18]], 0.025, C.black, { along: 14, around: 6, finish: "sheen" });
    return;
  }
  if (/bunk/.test(n)) {
    for (const [x, z] of corners(0.08)) k.cyl(0.035, 1.05, C.steel, { at: [x, 0.52, z], seg: 8, finish: "sheen" });
    for (const y of [0.24, 0.84]) {
      k.box([L - 0.14, 0.06, D - 0.14], C.steelDark, { at: [0, y - 0.04, 0], finish: "sheen" });
      k.box([L - 0.2, 0.1, D - 0.2], "#56624f", { at: [0, y + 0.04, 0], round: 0.045 });
      k.box([0.3, 0.07, D - 0.3], "#d8d2c0", { at: [-L / 2 + 0.28, y + 0.12, 0], round: 0.03 });
    }
    for (let i = 0; i < 4; i++) k.cyl(0.015, D - 0.2, C.steel, { at: [L / 2 - 0.08, 0.2 + i * 0.2, 0], rot: [Math.PI / 2, 0, 0], seg: 6 });
    return;
  }
  if (/bed/.test(n)) {
    const medical = /medical/.test(n);
    k.box([L - 0.2, 0.26, D - 0.24], medical ? C.white : C.steelDark, { at: [0, 0.15, 0], round: 0.06, finish: medical ? "sheen" : "matte" });
    k.box([L - 0.3, 0.1, D - 0.32], medical ? "#cfe8f0" : "#7d6a8a", { at: [0.04, 0.33, 0], round: 0.05 });
    k.blob(0.13, "#ece6d6", { at: [-L / 2 + 0.32, 0.4, 0], smooth: true, rough: 0.08, squash: [1, 0.45, 1.4], seed: 3 });
    if (medical) {
      // A scanner arching over the bed, lit along its inside
      k.torus(D * 0.42, 0.04, C.white, { at: [0.2, 0.32, 0], rot: [0, Math.PI / 2, 0], arc: Math.PI, finish: "sheen", seg: [8, 20] });
      k.torus(D * 0.38, 0.012, C.glow, { at: [0.2, 0.32, 0], rot: [0, Math.PI / 2, 0], arc: Math.PI, finish: "glow", seg: [4, 20] });
      screen(k, [L / 2 - 0.12, 0.75, 0], 0.26, 0.2, 0.2, C.green, -Math.PI / 2);
    } else k.box([L * 0.45, 0.06, D - 0.28], "#4f5d8a", { at: [L * 0.18, 0.39, 0], round: 0.03 });
    return;
  }
  if (/holding cell|slave pen/.test(n)) {
    slab(k, L - 0.1, D - 0.1, 0.08, C.black, { r: 0.12 });
    for (const [x, z] of corners(0.1)) {
      k.lathe([[0.08, 0], [0.08, 0.1], [0.05, 0.14], [0.05, 1.3], [0.08, 1.34], [0.08, 1.42], [0, 1.42]], C.steel, { at: [x, 0.04, z], seg: 10, finish: "sheen" });
      k.cyl(0.02, 1.1, C.red, { at: [x, 0.7, z], seg: 6, finish: "glow" });
    }
    slab(k, L - 0.1, D - 0.1, 0.08, C.black, { r: 0.12, y: 1.42 });
    // An open cell has its door swung back, and nothing across the bars; a locked one is hazed with the field
    if (/\(open\)/.test(n)) k.box([0.06, 1.28, (D - 0.22) * 0.5], C.steel, { at: [L / 2 - 0.1, 0.74, D * 0.32], rot: [0, 0.9, 0] });
    else k.box([L - 0.22, 1.28, D - 0.22], C.red, { at: [0, 0.74, 0], finish: "haze" });
    return;
  }
  if (/pilot's seat|co-pilot's seat|gunnery seat|command chair/.test(n)) {
    // A seat at a ship's station faces the bow (+x); a command chair faces into its room
    k.group(undefined, /command/.test(n) ? undefined : [0, Math.PI / 2, 0], undefined, () => buildSeat(k, n));
    return;
  }
  if (/console|terminal/.test(n)) {
    if (L <= 1 && /information|^terminal/.test(n)) {
      // A standing terminal: a turned pedestal with a screen tipped towards whoever uses it
      k.lathe([[0.22, 0], [0.22, 0.03], [0.1, 0.08], [0.07, 0.8], [0.12, 0.86], [0, 0.86]], C.gunmetal, { seg: 16, finish: "sheen" });
      screen(k, [0, 0.98, 0.04], 0.36, 0.26, 0.45);
      return;
    }
    // A console seen from the side: a body whose top curves back into a slanted desk of screens
    const profile = new THREE.Shape();
    profile.moveTo(-D / 2 + 0.12, 0);
    profile.lineTo(D / 2 - 0.12, 0);
    profile.lineTo(D / 2 - 0.12, 0.5);
    profile.quadraticCurveTo(D / 2 - 0.14, 0.62, D / 2 - 0.3, 0.66);
    profile.lineTo(-D / 2 + 0.22, 0.94);
    profile.quadraticCurveTo(-D / 2 + 0.12, 0.96, -D / 2 + 0.12, 0.84);
    profile.lineTo(-D / 2 + 0.12, 0);
    k.extrude(profile, L - 0.24, C.black, { at: [(L - 0.24) / 2, 0, 0], rot: [0, -Math.PI / 2, 0], bevel: 0.025, finish: "sheen" });
    const tilt = Math.atan2(0.28, D - 0.52);
    screen(k, [0, 0.82, 0.02], L - 0.5, 0.22, Math.PI / 2 - tilt, /guard/.test(n) ? C.amber : C.glow);
    for (let i = 0; i < Math.round(L * 3); i++) k.sphere(0.018, [C.red, C.green, C.amber][i % 3], { at: [-L / 2 + 0.3 + i * 0.3, 0.64, D / 2 - 0.24], finish: "glow", seg: [6, 4] });
    return;
  }
  // The arena's pieces (2026-11-02): the fighting pit (a disc of sand with a painted ring and torch posts at its corners, walked on), the
  // betting kiosk (a counter under a lit canopy with odds screens), the odds board and the fight roster on the wall
  if (/fighting pit/.test(n)) {
    slab(k, L - 0.3, D - 0.3, 0.03, "#a8643f", { r: (Math.min(L, D) - 0.3) / 2 });
    k.torus((Math.min(L, D) - 0.9) / 2, 0.05, "#e8d3a8", { at: [0, 0.035, 0], rot: [Math.PI / 2, 0, 0], seg: [4, 48] });
    k.torus(0.9, 0.04, "#e8d3a8", { at: [0, 0.035, 0], rot: [Math.PI / 2, 0, 0], seg: [4, 24] });
    if (bare) return;
    for (const [x, z] of corners(0.25)) {
      k.cyl(0.06, 1.3, "#3a3f46", { at: [x, 0.65, z], seg: 8, finish: "sheen" });
      k.cone(0.14, 0.18, "#3a3f46", { at: [x, 1.36, z], rot: [Math.PI, 0, 0], seg: 8 });
      k.sphere(0.09, "#ffb347", { at: [x, 1.42, z], seg: [8, 6], finish: "glow" });
    }
    return;
  }
  if (/betting kiosk/.test(n)) {
    k.box([L - 0.1, 0.95, D - 0.25], "#3b2f4a", { at: [0, 0.475, 0.05], round: 0.05, finish: "sheen" });
    k.box([L - 0.05, 0.05, D - 0.15], "#c9a227", { at: [0, 0.97, 0.05], round: 0.02, finish: "sheen" });
    for (const x of [-L / 2 + 0.12, L / 2 - 0.12]) k.cyl(0.04, 1.4, "#c9a227", { at: [x, 1.65, back + 0.15], seg: 8, finish: "sheen" });
    k.box([L, 0.12, D * 0.7], "#5b2e6e", { at: [0, 2.38, back + 0.3], round: 0.04, finish: "cloth" });
    for (let i = 0; i < Math.max(1, Math.round(L)); i++) screen(k, [-L / 2 + (i + 0.5) * (L / Math.max(1, Math.round(L))), 1.72, back + 0.14], 0.7, 0.42, 0, [C.glow, C.amber, C.green][i % 3]);
    for (let i = 0; i < Math.max(1, Math.round(L)); i++) k.box([0.22, 0.02, 0.14], C.steelLight, { at: [-L / 2 + (i + 0.5) * (L / Math.max(1, Math.round(L))), 0.995, 0.25], finish: "sheen" });
    return;
  }
  if (/beast pen/.test(n)) {
    // A cage for a fighting beast (2026-11-02; the user: "the pit boss's room should contain a variety of cages/pens to hold fighting beasts"):
    // straw on the floor, heavy posts at its corners, bars all round on a frame (the beast in it is drawn by the map, LocalMap PEN_BEASTS)
    const h = 2.1;
    slab(k, L - 0.1, D - 0.1, 0.06, "#8a7444", { r: 0.08 });
    for (const [x, z] of corners(0.08)) k.cyl(0.07, h, C.steelDark, { at: [x, h / 2, z], seg: 8, finish: "sheen" });
    const bars = (len: number, alongX: boolean, at: number) => {
      const n = Math.max(2, Math.round(len / 0.34));
      for (let i = 1; i < n; i++) {
        const u = -len / 2 + (i * len) / n;
        k.cyl(0.025, h, C.steel, { at: alongX ? [u, h / 2, at] : [at, h / 2, u], seg: 6, finish: "sheen" });
      }
    };
    bars(L - 0.16, true, -D / 2 + 0.08);
    bars(L - 0.16, true, D / 2 - 0.08);
    bars(D - 0.16, false, -L / 2 + 0.08);
    bars(D - 0.16, false, L / 2 - 0.08);
    for (const z of [-D / 2 + 0.08, D / 2 - 0.08]) k.box([L - 0.1, 0.1, 0.1], C.steelDark, { at: [0, h, z] });
    for (const x of [-L / 2 + 0.08, L / 2 - 0.08]) k.box([0.1, 0.1, D - 0.1], C.steelDark, { at: [x, h, 0] });
    return;
  }
  if (/odds board|fight roster/.test(n)) {
    const odds = /odds/.test(n);
    k.box([L - 0.1, 1.1, 0.08], "#1c1f24", { at: [0, 1.55, back + 0.06], round: 0.03, finish: "sheen" });
    if (bare) return;
    for (let i = 0; i < 5; i++) {
      k.box([(L - 0.4) * (odds ? 0.55 : 0.8), 0.07, 0.01], odds ? C.amber : "#e8e2d0", { at: [-(L - 0.4) * (odds ? 0.2 : 0.08), 1.92 - i * 0.18, back + 0.105], finish: odds ? "glow" : "matte" });
      if (odds) k.box([(L - 0.4) * 0.25, 0.07, 0.01], C.green, { at: [(L - 0.4) * 0.33, 1.92 - i * 0.18, back + 0.105], finish: "glow" });
    }
    return;
  }
  if (/desk/.test(n)) {
    upright(k, planRect(L - 0.16, D - 0.2, [0.05, 0.05, 0.3, 0.3]), 0.06, C.woodDark, { y: 0.52, bevel: 0.015, finish: "sheen" });
    shell(k, (L - 0.4) / 2, 0.05, 0.5, C.black, { at: [0, 0, D / 2 - 0.12 - (L - 0.4) / 2], start: -Math.PI / 2 + 0.4, arc: Math.PI - 0.8 });
    for (const x of [-L / 2 + 0.24, L / 2 - 0.24]) k.box([0.26, 0.5, D - 0.4], C.black, { at: [x, 0.25, 0], round: 0.04, finish: "sheen" });
    screen(k, [0, 0.72, back + 0.25], 0.5, 0.3, 0.2);
    k.box([0.32, 0.015, 0.12], C.steelDark, { at: [0, 0.59, 0.05], round: 0.006 });
    return;
  }
  if (/workbench/.test(n)) {
    k.box([L - 0.2, 0.08, D - 0.2], "#4b5563", { at: [0, 0.6, 0], round: 0.03, finish: "sheen" });
    for (const [x, z] of corners(0.16)) k.box([0.07, 0.58, 0.07], C.black, { at: [x, 0.29, z], finish: "sheen" });
    k.box([L - 0.32, 0.04, D - 0.36], C.steelDark, { at: [0, 0.18, 0] });
    k.box([L - 0.3, 0.6, 0.05], C.black, { at: [0, 0.95, back + 0.12], round: 0.02 });
    for (let i = 0; i < Math.round(L * 2); i++) k.box([0.04, 0.22, 0.03], [C.amber, C.steel, C.red][i % 3], { at: [-L / 2 + 0.35 + i * 0.42, 0.98, back + 0.16], finish: "sheen" });
    k.box([0.26, 0.12, 0.18], C.steel, { at: [-L / 2 + 0.4, 0.7, 0.05], round: 0.02, finish: "sheen" });
    k.tube([[L / 2 - 0.3, 0.64, back + 0.16], [L / 2 - 0.3, 1.1, back + 0.2], [L / 2 - 0.45, 1.25, 0], [L / 2 - 0.5, 1.12, 0.12]], 0.018, C.steelDark, { along: 12, around: 6, finish: "sheen" });
    k.cone(0.07, 0.08, C.black, { at: [L / 2 - 0.5, 1.08, 0.12] });
    k.sphere(0.035, "#fff3c4", { at: [L / 2 - 0.5, 1.04, 0.12], finish: "glow", seg: [8, 6] });
    return;
  }
  if (/reactor core/.test(n)) {
    const r = D * 0.46;
    k.lathe([[r, 0], [r, 0.2], [r * 0.75, 0.32], [0, 0.32]], C.black, { seg: 28, finish: "sheen" });
    k.cyl(r * 0.42, 1.3, C.glow, { at: [0, 0.95, 0], seg: 20, finish: "glow" });
    k.cyl(r * 0.6, 1.3, "#9fe7ff", { at: [0, 0.95, 0], seg: 24, finish: "glass" });
    for (const y of [0.55, 0.95, 1.35]) k.torus(r * 0.64, 0.05, C.steel, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], finish: "sheen", seg: [8, 28] });
    k.lathe([[0, 1.6], [r * 0.9, 1.6], [r * 0.9, 1.7], [r * 0.5, 1.82], [0, 1.84]], C.black, { seg: 28, finish: "sheen" });
    for (let i = 0; i < 4; i++) k.tube([[Math.cos(i * 1.57) * r * 0.9, 0.25, Math.sin(i * 1.57) * r * 0.9], [Math.cos(i * 1.57) * r * 1.0, 0.9, Math.sin(i * 1.57) * r * 1.0], [Math.cos(i * 1.57) * r * 0.85, 1.62, Math.sin(i * 1.57) * r * 0.85]], 0.04, C.steelDark, { along: 10, around: 6, finish: "sheen" });
    return;
  }
  if (/bacta tank/.test(n)) {
    k.lathe([[0.38, 0], [0.38, 0.14], [0.32, 0.22], [0, 0.22]], C.black, { seg: 24, finish: "sheen" });
    k.cyl(0.3, 1.22, "#58c9b0", { at: [0, 0.83, 0], seg: 24, finish: "glass" });
    k.cyl(0.27, 1.1, "#3fbfa0", { at: [0, 0.8, 0], seg: 18, finish: "haze" });
    for (let i = 0; i < 6; i++) k.sphere(0.025, "#d8fff4", { at: [Math.sin(i * 2.1) * 0.12, 0.4 + i * 0.16, Math.cos(i * 2.1) * 0.12], finish: "glow", seg: [6, 4] });
    k.lathe([[0, 1.44], [0.32, 1.44], [0.36, 1.5], [0.36, 1.6], [0.2, 1.68], [0, 1.68]], C.black, { seg: 24, finish: "sheen" });
    return;
  }
  if (/coolant tank|water tank/.test(n)) {
    const water = /water/.test(n);
    const r = water ? D * 0.4 : 0.36;
    if (water) for (const [x, z] of corners(0.25)) k.cyl(0.04, 0.6, C.steelDark, { at: [x * 0.8, 0.3, z * 0.8], seg: 6, finish: "sheen" });
    k.lathe([[0, 0], [r * 0.7, 0], [r, r * 0.3], [r, 1.0 - r * 0.3], [r * 0.7, 1.0], [0, 1.0]], water ? "#8b9aa6" : C.steel, { at: [0, water ? 0.6 : 0.05, 0], seg: 22, finish: "sheen" });
    k.torus(r + 0.005, 0.03, water ? C.steelDark : C.glow, { at: [0, water ? 1.1 : 0.6, 0], rot: [Math.PI / 2, 0, 0], finish: water ? "sheen" : "glow", seg: [6, 24] });
    if (!water) k.tube([[r * 0.8, 0.9, 0], [r + 0.15, 0.9, 0], [r + 0.2, 0.5, 0], [r + 0.2, 0, 0]], 0.04, C.steelDark, { along: 10, around: 6, finish: "sheen" });
    return;
  }
  if (/fuel pump/.test(n)) {
    k.box([0.46, 0.96, 0.34], "#a33b3b", { at: [0, 0.48, 0], round: 0.08, finish: "sheen" });
    k.box([0.3, 0.16, 0.02], C.amber, { at: [0, 0.76, 0.17], finish: "glow" });
    k.tube([[0.2, 0.6, 0], [0.38, 0.5, 0.08], [0.42, 0.2, 0.2], [0.3, 0.06, 0.32]], 0.025, C.black, { along: 12, around: 6 });
    k.box([0.08, 0.06, 0.16], C.steel, { at: [0.3, 0.07, 0.36], round: 0.02, finish: "sheen" });
    return;
  }
  if (/drink dispenser/.test(n)) {
    k.box([0.56, 1.16, 0.46], C.black, { at: [0, 0.58, 0], round: 0.1, finish: "sheen" });
    k.box([0.4, 0.46, 0.02], C.green, { at: [0, 0.78, 0.235], round: 0.04, finish: "glow" });
    k.box([0.3, 0.08, 0.12], C.steel, { at: [0, 0.3, 0.26], round: 0.03, finish: "sheen" });
    return;
  }
  if (/power coupling/.test(n)) {
    k.lathe([[0.3, 0], [0.3, 0.05], [0.24, 0.1], [0.24, 0.6], [0.3, 0.64], [0.3, 0.68], [0.14, 0.72], [0, 0.72]], "#4b5563", { seg: 18, finish: "sheen" });
    for (const y of [0.25, 0.42]) k.torus(0.25, 0.02, C.amber, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], finish: "glow", seg: [5, 20] });
    k.sphere(0.12, C.amber, { at: [0, 0.74, 0], finish: "glow", half: true });
    return;
  }
  if (/sensor mast|antenna mast/.test(n)) {
    k.lathe([[0.26, 0], [0.26, 0.08], [0.12, 0.2], [0, 0.2]], C.black, { seg: 16, finish: "sheen" });
    k.cyl(0.04, 1.6, "#d7d2c4", { at: [0, 1.0, 0], top: 0.025, seg: 8, finish: "sheen" });
    k.sphere(0.24, "#d7d2c4", { at: [0.1, 1.5, 0], rot: [0, 0, -1.1], theta: [0, 1.0], seg: [16, 6], finish: "cloth" });
    k.cyl(0.012, 0.3, C.steel, { at: [0.2, 1.55, 0], rot: [0, 0, -1.1], seg: 4 });
    for (const y of [0.9, 1.25]) k.cyl(0.015, 0.4, "#d7d2c4", { at: [0, y, 0], rot: [0, 0, Math.PI / 2], seg: 4 });
    k.sphere(0.04, C.red, { at: [0, 1.82, 0], finish: "glow", seg: [6, 4] });
    return;
  }
  if (/broken pillar/.test(n)) {
    k.lathe([[0.36, 0], [0.36, 0.08], [0.3, 0.12], [0.27, 0.16], [0.26, 0.62], [0, 0.62]], "#8a8680", { seg: 12 });
    k.blob(0.24, "#8a8680", { at: [0, 0.66, 0], seed: 7 + seed, rough: 0.35, squash: [1, 0.5, 1] });
    k.cyl(0.24, 0.6, "#7e7a74", { at: [0.32, 0.22, 0.3], rot: [0, 0.7, Math.PI / 2], seg: 12 });
    return;
  }
  if (/rock pillar/.test(n)) {
    k.blob(0.38, C.rock, { at: [0, 0.8, 0], seed: 11 + seed, rough: 0.3, squash: [0.85, 2.2, 0.85] });
    k.blob(0.3, "#5f5c58", { at: [0.18, 0.18, 0.1], seed: 3 + seed, rough: 0.35, squash: [1, 0.6, 1] });
    return;
  }
  if (/awning post/.test(n)) {
    k.lathe([[0.16, 0], [0.16, 0.06], [0.08, 0.1], [0.07, 1.62], [0.1, 1.66], [0, 1.68]], C.wood, { seg: 10 });
    return;
  }
  if (/pillar/.test(n)) {
    // A turned column with a stepped base and capital and a lit band
    k.lathe([[0.38, 0], [0.38, 0.1], [0.32, 0.14], [0.32, 0.2], [0.26, 0.26], [0.24, 1.38], [0.3, 1.46], [0.36, 1.5], [0.36, 1.6], [0, 1.6]], "#8a8680", { seg: 20 });
    k.torus(0.245, 0.015, C.glow, { at: [0, 1.2, 0], rot: [Math.PI / 2, 0, 0], finish: "glow", seg: [4, 20] });
    return;
  }
  if (/boulder/.test(n)) {
    k.blob(0.44, C.rock, { at: [0, 0.3, 0], seed: 5 + seed * 3, rough: 0.32, squash: [1.05, 0.75, 0.95] });
    k.blob(0.16, "#5f5c58", { at: [0.32, 0.08, 0.26], seed: 2 + seed, rough: 0.3 });
    return;
  }
  if (/rubble/.test(n)) {
    const count = Math.round(L) * 2 + 1;
    for (let i = 0; i < count; i++) {
      const r = 0.14 + ((i * 7 + seed * 3) % 5) * 0.035;
      k.blob(r, i % 2 ? "#5a5753" : C.rock, { at: [-L / 2 + 0.25 + (i * (L - 0.5)) / Math.max(1, count - 1), r * 0.55, ((i * 37 + seed * 11) % 7) / 7 * (D - 0.5) - (D - 0.5) / 2], seed: i + seed * 5, rough: 0.4 });
    }
    return;
  }
  if (/sarcophagus/.test(n)) {
    k.box([L - 0.28, 0.46, D - 0.24], "#6d6a66", { at: [0, 0.23, 0], round: 0.04 });
    k.group([0, 0.46, 0], undefined, undefined, () => {
      k.cyl((D - 0.22) / 2, L - 0.22, "#8a8680", { rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 16, scale: [0.45, 1, 1] });
      k.cyl((D - 0.22) / 2 + 0.005, 0.04, "#c084fc", { rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 16, scale: [0.45, 1, 1], finish: "glow" });
    });
    return;
  }
  if (/altar/.test(n)) {
    slab(k, L - 0.3, D - 0.3, 0.16, "#5a564f", { r: 0.2 });
    upright(k, planRect(L - 0.5, D - 0.42, (D - 0.42) / 2), 0.44, "#6d6a66", { y: 0.16, bevel: 0.03 });
    k.add(new THREE.OctahedronGeometry(0.14, 0), "#c084fc", { at: [0, 0.84, 0], finish: "glow" });
    k.torus(0.2, 0.012, "#c084fc", { at: [0, 0.84, 0], rot: [Math.PI / 2, 0, 0], finish: "glow", seg: [4, 20] });
    return;
  }
  if (/dais/.test(n)) {
    slab(k, L - 0.04, D - 0.04, 0.08, "#4a4741", { r: 0.25 });
    slab(k, L - 0.3, D - 0.3, 0.06, "#5a564f", { r: 0.2, y: 0.08 });
    return;
  }
  if (/campfire/.test(n)) {
    for (let i = 0; i < 7; i++) k.blob(0.09, C.rock, { at: [Math.cos(i * 0.9) * 0.34, 0.05, Math.sin(i * 0.9) * 0.34], seed: i + 2, rough: 0.35 });
    for (const t of [0.5, 2.1]) k.cyl(0.04, 0.5, C.woodDark, { at: [0, 0.07, 0], rot: [0, t, Math.PI / 2 - 0.2], seg: 6 });
    k.blob(0.13, "#ffb347", { at: [0, 0.16, 0], smooth: true, rough: 0.3, squash: [1, 1.8, 1], seed: 4, finish: "glow" });
    k.blob(0.07, "#fff1a8", { at: [0, 0.14, 0], smooth: true, rough: 0.2, squash: [1, 1.6, 1], seed: 9, finish: "glow" });
    return;
  }
  if (/market stall|refreshment stall/.test(n)) {
    // A counter under a curved canvas awning on four poles (an arena's refreshment stall is the same)
    const canvas = ["#c8663a", "#e8dcc0", "#4f8a8b", "#a1495a"][(Math.round(L * 10) + Math.round(D * 3) + seed) % 4];
    k.box([L - 0.3, 0.52, D - 0.4], C.woodDark, { at: [0, 0.26, 0.05], round: 0.04 });
    k.box([L - 0.22, 0.05, D - 0.32], C.wood, { at: [0, 0.54, 0.05], round: 0.02, finish: "sheen" });
    for (const [x, z] of corners(0.12)) k.cyl(0.03, 1.5, C.wood, { at: [x, 0.75, z], seg: 8 });
    k.cyl(D * 0.62, L + 0.06, canvas, { at: [0, 1.15, 0], rot: [0, 0, Math.PI / 2], arc: Math.PI * 0.62, start: Math.PI / 2 - Math.PI * 0.31, seg: 18, open: true, finish: "cloth" });
    for (let i = 0; i < 4; i++) {
      const x = -L / 2 + 0.35 + i * ((L - 0.7) / 3);
      if (i % 2) drum(k, [x, 0.57, 0.08], 0.09, 0.16, [C.amber, C.green][i % 2]);
      else k.blob(0.1, ["#d6a85a", "#9fbf5a"][i % 2 ? 1 : 0], { at: [x, 0.64, 0.05], smooth: true, rough: 0.2, seed: i, squash: [1, 0.7, 1] });
    }
    return;
  }
  if (/crate stack/.test(n)) {
    const s = Math.min(L, D);
    crate(k, [-s * 0.22, 0, -s * 0.22], [s * 0.44, 0.58, s * 0.44], C.olive);
    crate(k, [s * 0.24, 0, -s * 0.2], [s * 0.42, 0.56, s * 0.44], C.steelDark, C.glow);
    crate(k, [-s * 0.2, 0, s * 0.25], [s * 0.48, 0.58, s * 0.4], C.steelDark);
    crate(k, [s * 0.24, 0, s * 0.26], [s * 0.4, 0.5, s * 0.38], C.olive);
    crate(k, [-s * 0.16 + seed * 0.04, 0.58, -s * 0.18], [s * 0.4, 0.48, s * 0.4], C.steel, C.green);
    if (seed % 2) crate(k, [s * 0.2, 0.56, s * 0.12], [s * 0.36, 0.46, s * 0.4], C.olive);
    return;
  }
  if (/cargo pallet/.test(n)) {
    k.box([L - 0.1, 0.1, D - 0.1], C.woodDark, { at: [0, 0.05, 0], round: 0.02 });
    for (let i = 0; i < 3; i++) drum(k, [-L * 0.25 + (i % 2) * 0.36, 0.1, -D * 0.2 + Math.floor(i / 2) * 0.42], 0.17, 0.62, ["#4f6b8a", C.olive, "#a33b3b"][(i + seed) % 3]);
    crate(k, [L * 0.22, 0.1, -D * 0.12], [L * 0.38, 0.5, D * 0.44], C.steelDark);
    crate(k, [L * 0.22, 0.1, D * 0.26], [L * 0.34, 0.36, D * 0.3], C.amber, C.glow);
    return;
  }
  if (/crate|footlocker|parts bin|equipment/.test(n)) {
    const low = /footlocker/.test(n);
    crate(k, [0, 0, 0], [L - 0.32, low ? 0.36 : 0.56, D - 0.32], /parts/.test(n) ? C.steelDark : /equipment/.test(n) ? "#4f6b8a" : C.olive, /parts/.test(n) ? C.green : C.amber);
    if (/parts/.test(n) && !bare) for (let i = 0; i < 4; i++) k.box([0.1, 0.06, 0.08], [C.amber, C.steel, C.red, C.glow][i], { at: [-0.12 + i * 0.08, 0.6, (i % 2) * 0.08 - 0.04], rot: [0, i, 0.3], finish: "sheen" });
    return;
  }
  if (/weapon rack|tool rack|restraint rack/.test(n)) {
    k.box([L - 0.2, 1.3, 0.1], C.black, { at: [0, 0.7, back + 0.15], round: 0.03, finish: "sheen" });
    for (const x of [-L / 2 + 0.15, L / 2 - 0.15]) k.box([0.08, 1.4, 0.3], C.gunmetal, { at: [x, 0.7, back + 0.2], round: 0.02, finish: "sheen" });
    const count = Math.round(L * 2.4);
    for (let i = 0; i < count; i++) {
      const x = -L / 2 + 0.3 + (i * (L - 0.6)) / Math.max(1, count - 1);
      if (/tool/.test(n)) { if (!bare) k.box([0.05, 0.36, 0.04], [C.amber, C.steel, C.red][i % 3], { at: [x, 0.95 - (i % 2) * 0.3, back + 0.24], finish: "sheen" }); }
      else if (/restraint/.test(n)) k.torus(0.06, 0.015, C.steel, { at: [x, 0.95, back + 0.24], finish: "sheen", seg: [5, 12] });
      else {
        k.box([0.05, 0.9, 0.07], C.black, { at: [x, 0.7, back + 0.25], finish: "sheen" });
        k.box([0.06, 0.12, 0.1], C.steelDark, { at: [x, 0.42, back + 0.29], finish: "sheen" });
      }
    }
    return;
  }
  if (/shelving|cabinet|locker/.test(n)) {
    const supply = /supply/.test(n);
    const color = /locker/.test(n) ? C.steelDark : supply ? C.white : C.gunmetal;
    if (/shelving/.test(n)) {
      k.box([L - 0.24, 1.32, 0.05], color, { at: [0, 0.66, back + 0.15], round: 0.02, finish: "sheen" });
      for (const x of [-L / 2 + 0.14, L / 2 - 0.14]) k.box([0.05, 1.32, D - 0.26], color, { at: [x, 0.66, 0.02], round: 0.015, finish: "sheen" });
    } else k.box([L - 0.24, 1.32, D - 0.24], color, { at: [0, 0.66, 0], round: 0.06, finish: "sheen" });
    if (/shelving/.test(n)) {
      for (const y of [0.04, 0.36, 0.76, 1.12]) {
        k.box([L - 0.34, 0.03, D - 0.26], C.steel, { at: [0, y, 0.02], finish: "sheen" });
        for (let i = 0; i < Math.round(L * 2); i++) k.box([0.18, 0.2, 0.2], [C.olive, C.amber, C.steelDark][(i + Math.round(y * 10)) % 3], { at: [-L / 2 + 0.35 + i * 0.45, y + 0.12, 0.06], round: 0.02 });
      }
    } else {
      const doors = Math.max(1, Math.round(L));
      for (let i = 0; i < doors; i++) {
        const x = -L / 2 + 0.12 + (L - 0.24) * ((i + 0.5) / doors);
        k.box([(L - 0.3) / doors - 0.04, 1.2, 0.02], shade(color, 1.15), { at: [x, 0.66, D / 2 - 0.115], round: 0.008, finish: "sheen" });
        k.box([0.02, 0.18, 0.02], supply ? C.glow : C.steelLight, { at: [x + (L - 0.3) / doors / 2 - 0.08, 0.7, D / 2 - 0.1], finish: supply ? "glow" : "sheen" });
      }
      if (supply) k.box([L - 0.36, 0.04, 0.02], C.red, { at: [0, 1.2, D / 2 - 0.1], finish: "glow" });
    }
    return;
  }
  if (/loading crane/.test(n)) {
    k.lathe([[0.22, 0], [0.22, 0.08], [0.12, 0.14], [0, 0.14]], C.black, { at: [-L / 2 + 0.4, 0, 0], seg: 14, finish: "sheen" });
    k.cyl(0.11, 1.7, C.amber, { at: [-L / 2 + 0.4, 0.95, 0], seg: 12, finish: "sheen" });
    k.tube([[-L / 2 + 0.4, 1.75, 0], [-L / 2 + 0.9, 1.92, 0], [L / 2 - 0.25, 1.86, 0]], 0.07, C.amber, { along: 10, around: 8, finish: "sheen" });
    k.cyl(0.015, 0.62, C.black, { at: [L / 2 - 0.3, 1.52, 0], seg: 4 });
    k.torus(0.08, 0.02, C.steel, { at: [L / 2 - 0.3, 1.14, 0], arc: Math.PI * 1.4, rot: [0, 0, -Math.PI * 0.2], finish: "sheen", seg: [5, 12] });
    return;
  }
  if (/pipe run/.test(n)) {
    for (const [y, r, color] of [[0.4, 0.15, C.steel], [0.74, 0.09, C.steelDark]] as [number, number, string][]) {
      k.cyl(r, L - 0.1, color, { at: [0, y, 0], rot: [0, 0, Math.PI / 2], seg: 14, finish: "sheen" });
      for (let i = 0; i < Math.round(L); i++) k.torus(r + 0.01, 0.025, C.black, { at: [-L / 2 + 0.5 + i, y, 0], rot: [0, Math.PI / 2, 0], finish: "sheen", seg: [5, 16] });
    }
    for (const d of [-L / 2 + 0.3, L / 2 - 0.3]) k.box([0.12, 0.82, 0.24], C.black, { at: [d, 0.41, 0], round: 0.02 });
    k.tube([[L / 2 - 0.6, 0.4, 0], [L / 2 - 0.6, 0.6, 0.12], [L / 2 - 0.8, 0.74, 0.04]], 0.04, C.steel, { along: 8, around: 6, finish: "sheen" });
    return;
  }
  if (/cart/.test(n)) {
    const instrument = /instrument/.test(n);
    k.box([0.6, 0.36, 0.44], instrument ? C.white : C.steelDark, { at: [0, 0.34, 0], round: 0.06, finish: "sheen" });
    k.box([0.52, 0.04, 0.36], instrument ? C.glow : C.amber, { at: [0, 0.54, 0], round: 0.015, finish: instrument ? "glow" : "sheen" });
    for (const [x, z] of [[-0.22, -0.16], [0.22, -0.16], [-0.22, 0.16], [0.22, 0.16]]) k.cyl(0.07, 0.05, C.black, { at: [x, 0.07, z], rot: [Math.PI / 2, 0, 0], seg: 12 });
    k.torus(0.16, 0.015, C.steel, { at: [-0.34, 0.6, 0], rot: [0, Math.PI / 2, 0], arc: Math.PI, finish: "sheen", seg: [5, 12] });
    return;
  }
  if (/viewscreen/.test(n)) {
    // A ship's wall screen: a dark frame on its bracket, the lit display on it (furnitureLights: the tactical picture)
    k.box([L - 0.1, 1.0, 0.1], C.black, { at: [0, 1.25, back + 0.07], round: 0.03, finish: "sheen" });
    k.box([L - 0.24, 0.84, 0.02], "#0a1c26", { at: [0, 1.25, back + 0.13] });
    k.box([L - 0.6, 0.06, 0.14], C.steelDark, { at: [0, 0.7, back + 0.08], round: 0.02, finish: "sheen" });
    for (let i = 0; i < 3; i++) k.box([0.08, 0.03, 0.02], [C.glow, C.amber, C.green][i], { at: [L / 2 - 0.3 - i * 0.12, 0.79, back + 0.13], finish: "glow" });
    return;
  }
  if (/boarding ramp/.test(n)) {
    k.box([L - 0.1, 0.08, D - 0.1], C.steelDark, { at: [0, 0.04, 0], rot: [0, 0, 0.08], round: 0.02, finish: "sheen" });
    for (let i = 0; i < 4; i++) k.box([0.06, 0.02, D - 0.2], C.amber, { at: [-0.3 + i * 0.2, 0.1 - i * 0.015, 0], finish: "glow" });
    k.box([0.08, 1.4, D - 0.1], C.black, { at: [-L / 2 + 0.06, 0.8, 0], round: 0.03 });
    return;
  }
  if (/barricade/.test(n)) {
    // A bent shield wall, striped in warning colours
    const R = L * 0.7;
    shell(k, R, 0.08, 0.66, C.steelDark, { at: [0, 0, R - D * 0.2], start: Math.PI - Math.asin(Math.min(1, (L - 0.1) / 2 / R)), arc: 2 * Math.asin(Math.min(1, (L - 0.1) / 2 / R)) });
    shell(k, R + 0.005, 0.08, 0.1, C.amber, { at: [0, 0.42, R - D * 0.2], start: Math.PI - Math.asin(Math.min(1, (L - 0.1) / 2 / R)), arc: 2 * Math.asin(Math.min(1, (L - 0.1) / 2 / R)) });
    return;
  }
  if (/lifter droid dock/.test(n)) {
    k.cyl(0.42, 0.08, C.black, { at: [0, 0.04, 0], seg: 20, finish: "sheen" });
    k.tube([[-0.3, 0.04, -0.3], [-0.32, 0.6, -0.32], [-0.2, 0.95, -0.2]], 0.05, C.steel, { along: 8, around: 6, finish: "sheen" });
    k.sphere(0.06, C.green, { at: [-0.2, 0.98, -0.2], finish: "glow", seg: [8, 6] });
    k.torus(0.3, 0.015, C.green, { at: [0, 0.085, 0], rot: [Math.PI / 2, 0, 0], finish: "glow", seg: [4, 24] });
    return;
  }
  // Wall-mounted equipment and kiosks (see useKindOf)
  if (/security camera|camera pole/.test(n)) {
    k.cyl(0.03, 1.5, C.steelDark, { at: [0, 0.75, 0], seg: 8, finish: "sheen" });
    k.capsule(0.09, 0.2, "#2a2f36", { at: [0, 1.5, 0.06], rot: [Math.PI / 2 - 0.3, 0, 0], finish: "sheen" });
    k.sphere(0.05, C.red, { at: [0, 1.46, 0.22], finish: "glow", seg: [8, 6] });
    return;
  }
  if (/alarm panel/.test(n)) {
    k.box([0.36, 0.44, 0.1], "#8f2f35", { at: [0, 1.1, 0], round: 0.04, finish: "sheen" });
    k.sphere(0.08, "#ff6b6b", { at: [0, 1.12, 0.05], half: true, rot: [Math.PI / 2, 0, 0], finish: "glow" });
    return;
  }
  if (/info kiosk|notice board/.test(n)) {
    k.lathe([[0.24, 0], [0.24, 0.04], [0.1, 0.1], [0.08, 0.7], [0, 0.7]], "#2a2f36", { seg: 14, finish: "sheen" });
    k.box([0.56, 0.5, 0.1], C.black, { at: [0, 1.0, 0], round: 0.05, finish: "sheen" });
    k.box([0.48, 0.42, 0.01], C.glow, { at: [0, 1.0, 0.055], round: 0.02, finish: "glow" });
    return;
  }
  if (/access panel/.test(n)) {
    k.box([0.34, 0.44, 0.1], "#2a2f36", { at: [0, 1.05, 0], round: 0.04, finish: "sheen" });
    k.box([0.22, 0.14, 0.01], C.green, { at: [0, 1.14, 0.055], finish: "glow" });
    for (let i = 0; i < 6; i++) k.box([0.05, 0.035, 0.012], C.steelLight, { at: [-0.06 + (i % 3) * 0.06, 0.99 - Math.floor(i / 3) * 0.05, 0.056], finish: "sheen" });
    return;
  }
  if (/vent stack/.test(n)) {
    k.lathe([[0.3, 0], [0.3, 0.06], [0.2, 0.1], [0.18, 0.8], [0.32, 0.86], [0.34, 0.92], [0, 0.98]], C.steelDark, { seg: 16, finish: "sheen" });
    return;
  }
  if (/cooling unit/.test(n)) {
    k.box([L - 0.2, 0.6, D - 0.2], C.steel, { at: [0, 0.3, 0], round: 0.06, finish: "sheen" });
    for (const x of [-L / 4, L / 4]) {
      k.torus(0.26, 0.03, C.black, { at: [x, 0.61, 0], rot: [Math.PI / 2, 0, 0], finish: "sheen", seg: [6, 20] });
      for (let i = 0; i < 4; i++) k.box([0.48, 0.01, 0.06], C.black, { at: [x, 0.61, 0], rot: [0, i * 0.785, 0] });
    }
    return;
  }
  k.box([L - 0.32, 0.5, D - 0.32], "#3d4856", { at: [0, 0.25, 0], round: 0.06 });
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

export function styleOf(biome: string, buildingType = ""): Style {
  if (/starship|station/.test(buildingType) || /station|gas giant|ocean/.test(biome)) return { corner: 0.85, arch: false, porthole: true, dome: false, band: true };
  if (/cave|ruin|trailhead/.test(buildingType)) return { corner: 0.6, arch: true, porthole: false, dome: false, band: false };
  if (biome === "desert") return { corner: 1.4, arch: true, porthole: false, dome: true, band: true };
  if (biome === "ice") return { corner: 1.1, arch: true, porthole: true, dome: true, band: false };
  if (/forest|jungle|swamp|temperate/.test(biome)) return { corner: 0.6, arch: true, porthole: false, dome: false, band: true };
  if (/volcanic|barren/.test(biome)) return { corner: 0.25, arch: false, porthole: false, dome: false, band: true };
  return { corner: 0.3, arch: false, porthole: false, dome: false, band: true };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

// A closed room seen from outside: walls rising from a rounded footprint (`radii` for the north-
// west, north-east, south-east and south-west corners), a roof slab and, if asked, a parapet
// round it. Drawn with its corner at the origin, w by d squares.
// The body of a room's block drawn with a wall set (surfaces.tsx): its matte part, the texture coordinates projected on it. `id` names the
// shape, so that it is built once.
function TexturedBody({ id, set, tint, build, position }: { id: string; set: WallSet; tint: string; build: (k: Kit) => void; position: V3 }) {
  const geo = useMemo(() => {
    const k = new Kit();
    build(k);
    return k.bake(1 / WALL_TILE).matte ?? null;
  }, [id, set]);
  useEffect(() => () => geo?.dispose(), [geo]);
  return geo ? <mesh geometry={geo} position={position} material={wallMaterial(set, { tint })} castShadow receiveShadow /> : null;
}

// `bare` leaves the walls out (the roof, its parapet and the band stay): a round room built of the kit's wall bays (KitRoomBlock)
// `holes`: the ways in and the windows in its outer walls (2026-11-05, the user: "ALL doorways and windows MUST remove the wall mesh/texture within the
// door/window frame"): the walls are then built as slabs with those openings cut through them (interiors/Walls.tsx `piercedWall`, the outline the frame
// is made for, `openingOutline`), the rounded corners as before, a thin cap on top, and a dark core inside, so that a doorway shows the dark of the room
// and not a wall behind its frame. `side` the wall it is in, `at` the middle of its square along that wall from the room's corner (squares), `outline` its hole.
export interface BlockHole { side: "n" | "e" | "s" | "w"; at: number; outline: [number, number][]; kind?: string }
export const BLOCK_WALL = 0.16;
// (2026-11-12, the user: a window seen from outside showed stone behind its glass. The walls are laid along the room's own wall line, the line its doors
// and windows stand on (shared/logic footprint `outline`), so that an opening on a rounded corner, or in a round or oval room, is cut through as one on a
// straight side is; and each opening takes as much wall as its frame is wide, a large window more than a square. `within`: only that stretch of the line,
// `t` the wall's thickness.)
// The plan of a room as a shape for `upright` (centred, as planRect's), `inset` in from its wall line: the true curve its walls follow. (planRect's corners are
// quadratic, a quarter of their radius outside the circle at their middle, so a dark inside built with them stood out through a round room's wall.)
function outlineShape(w: number, d: number, r: [number, number, number, number], inset = 0): THREE.Shape {
  const o = outline(w, d, r);
  const pts: THREE.Vector2[] = [];
  const put = (x: number, z: number) => pts.push(new THREE.Vector2(x - w / 2, -(z - d / 2)));
  o.pieces.forEach((pc, i) => {
    const prev = o.pieces[(i + o.pieces.length - 1) % o.pieces.length];
    if (pc.kind === "line") {
      // (a square corner is set in from both its walls)
      const n = [-pc.dir[1], pc.dir[0]];
      const m = prev.kind === "line" && prev !== pc ? [-prev.dir[1], prev.dir[0]] : [0, 0];
      put(pc.from[0] + inset * (n[0] + m[0]), pc.from[1] + inset * (n[1] + m[1]));
      return;
    }
    const steps = Math.max(4, Math.ceil(pc.length / 0.1));
    const rr = Math.max(0, pc.r - inset);
    for (let k = 0; k < steps; k++) {
      const phi = pc.phi0 + ((k / steps) * pc.length) / pc.r;
      put(pc.c[0] + rr * Math.cos(phi), pc.c[1] + rr * Math.sin(phi));
    }
  });
  return new THREE.Shape(pts);
}
const blockOpenings = (o: Outline, w: number, d: number, holes: BlockHole[]) => holes.map((h) => ({ s: outlineOf(o, w, d, h.side, h.at - 0.5), hole: holeOf(h.outline), window: h.kind === "window" }));
function cutShell(k: Kit, w: number, d: number, r: [number, number, number, number], height: number, color: string, holes: BlockHole[], within?: [number, number], t = BLOCK_WALL) {
  const o = outline(w, d, r);
  for (const g of shellAlong(o, t, height, blockOpenings(o, w, d, holes), within)) k.add(g, color, { at: [-w / 2, 0, -d / 2] });
  if (!within) upright(k, outlineShape(w, d, r), 0.04, color, { y: height - 0.04 });
}

export function RoomBlock({ w, d, height, radii, wall, roof, parapet, band, dim, set, bare = false, holes }: { w: number; d: number; height: number; radii: [number, number, number, number]; wall: string; roof?: string; parapet?: boolean; band?: boolean; dim?: boolean; set?: WallSet; bare?: boolean; holes?: BlockHole[] }) {
  const r = radii.map(r2) as [number, number, number, number];
  const body = dim ? shade(wall, 0.45) : wall;
  const cut = !!holes?.length && Math.min(w, d) > 2 * BLOCK_WALL + 0.2;
  const shell = (k: Kit) => (cut ? cutShell(k, w, d, r, height, body, holes!) : upright(k, planRect(w, d, r), height, body, { bevel: 0.04 }));
  const shape = `block:${w}x${d}:${r2(height)}:${r.join(",")}:${body}${cut ? `:h${holes!.map((h) => `${h.side}${h.at}/${h.outline.length}`).join(",")}` : ""}`;
  // The parapet round the roof is of the wall too (2026-10-27: it was a plain colour over the textured walls)
  const rim = (k: Kit) => {
    const ring = planRect(w + 0.2, d + 0.2, r.map((x) => (x ? x + 0.1 : 0)) as typeof r);
    ring.holes.push(planRect(w - 0.04, d - 0.04, r.map((x) => Math.max(0, x - 0.12)) as typeof r));
    upright(k, ring, 0.3, wall, { y: height + 0.05, bevel: 0.02 });
  };
  return (
    <>
      {set && !bare && <TexturedBody id={shape} set={set} tint={body} build={shell} position={[w / 2, 0, d / 2]} />}
      {set && parapet && <TexturedBody id={`rim:${shape}:${wall}`} set={set} tint={wall} build={rim} position={[w / 2, 0, d / 2]} />}
      <Model
        id={`${shape}:${roof}:${parapet ? 1 : 0}${band ? 1 : 0}:${set ?? ""}${bare ? ":bare" : ""}`}
        position={[w / 2, 0, d / 2]}
        build={(k) => {
          if (!set && !bare) shell(k);
          // (the dark inside a block whose walls have openings: what a doorway or a window shows)
          if (cut && !bare) upright(k, outlineShape(w, d, r, BLOCK_WALL + 0.01), height - 0.06, "#0b0c0e");
          if (band) upright(k, planRect(w + 0.06, d + 0.06, r.map((x) => (x ? x + 0.03 : 0)) as typeof r), 0.12, shade(body, 0.72), { y: height - 0.3, bevel: 0.02 });
          if (roof) upright(k, planRect(w + 0.2, d + 0.2, r.map((x) => (x ? x + 0.1 : 0)) as typeof r), 0.1, roof, { y: height, bevel: 0.02 });
          if (parapet && !set) rim(k);
        }}
      />
    </>
  );
}

// The floor of a room with rounded outside corners (the squares stay where they are)
export function RoundedFloor({ w, d, radii, color, y = -0.2, thick = 0.2, shadow = false }: { w: number; d: number; radii: [number, number, number, number]; color: string; y?: number; thick?: number; shadow?: boolean }) {
  const r = radii.map(r2) as [number, number, number, number];
  return <Model id={`floor:${w}x${d}:${r.join(",")}:${color}:${thick}`} position={[w / 2, y, d / 2]} shadow={shadow} build={(k) => upright(k, planRect(w, d, r), thick, color, { bevel: 0.01 })} />;
}

// A curved piece of wall at a rounded corner of an opened room: a quarter ring of radius `r`
// whose centre is `r` in from the corner, `h` high. `corner` 0 north-west, 1 north-east,
// 2 south-east, 3 south-west.
// With `wall` the curve is textured with that wall set, projected on the curve (the wall's colour multiplies it through the vertices)
// `from` and `to` (angles about the centre, 0 east and a quarter turn to the south, as `outline` in shared/logic footprint gives them) draw
// only that part of the quarter, where a door or window takes the rest
export function CornerWall({ r, h, thick, corner, color, wall, from, to }: { r: number; h: number; thick: number; corner: 0 | 1 | 2 | 3; color: string; wall?: WallSet; from?: number; to?: number }) {
  // Turned angles run from south (0) through east (pi/2) and north (pi) to west: each corner's
  // quarter turns outwards from the centre it curves round (an angle a of the outline is pi/2 - a turned, and runs the other way)
  const part = from !== undefined && to !== undefined;
  const start = part ? Math.PI / 2 - to : [Math.PI, Math.PI / 2, 0, -Math.PI / 2][corner];
  const arc = part ? to - from : Math.PI / 2;
  const build = (k: Kit) => shell(k, r - thick / 2, thick, h, color, { start, arc });
  const curve = useMemo(() => {
    if (!wall) return null;
    const k = new Kit();
    build(k);
    return k.bake(1 / WALL_TILE).matte ?? null;
  }, [wall, r, h, thick, corner, color, from, to]);
  useEffect(() => () => curve?.dispose(), [curve]);
  if (!wall) return <Model id={`cornerwall:${r2(r)}:${r2(h)}:${thick}:${corner}:${color}:${part ? `${r2(start)}+${r2(arc)}` : ""}`} build={build} />;
  // The same tint as the straight walls of the room (a plain room's walls are tinted by their colour, see LocalMap)
  return curve ? <mesh geometry={curve} material={wallMaterial(wall, { tint: color })} castShadow receiveShadow /> : null;
}

// A dome over a room: a turned dome with a rim and a lantern on top
// With `set` the shell is textured with that wall set (the room's own, so the dome is of what the building is built of: 2026-10-27, the
// user: domed roof textures were not applied), its coordinates projected on the curve as the walls' are
export function DomeRoof({ r, color, lit = true, set }: { r: number; color: string; lit?: boolean; set?: WallSet }) {
  const shell = (k: Kit) => {
    const profile: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const t = (i / 10) * (Math.PI / 2);
      profile.push([Math.cos(t) * r, Math.sin(t) * r * 0.85]);
    }
    k.lathe([[r + 0.08, 0], [r + 0.08, 0.08], ...profile.slice(1)], color, { seg: 28 });
  };
  return (
    <>
      {set && <TexturedBody id={`domeshell:${r2(r)}:${color}`} set={set} tint={color} build={shell} position={[0, 0, 0]} />}
      <Model
        id={`dome:${r2(r)}:${color}:${lit ? 1 : 0}:${set ?? ""}`}
        build={(k) => {
          if (!set) shell(k);
          k.torus(r + 0.04, 0.05, shade(color, 0.75), { at: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 32] });
          k.lathe([[0.12, 0], [0.12, 0.1], [0.06, 0.16], [0.08, 0.3], [0, 0.34]], shade(color, 0.8), { at: [0, r * 0.85 - 0.02, 0], seg: 12 });
          if (lit) k.sphere(0.05, C.amber, { at: [0, r * 0.85 + 0.36, 0], finish: "glow", seg: [8, 6] });
        }}
      />
    </>
  );
}

// A door's leaf (1.5 seconds to open, 2.2 m-wide frames in squares: W 1.0, H 1.42): a hinged leaf swings open on its left edge, and a
// rising one (a hangar's or a gate's) rolls up into the frame. The leaf is the shape of its frame's opening (an arched frame has an arched
// leaf, a rounded one a rounded leaf: 2026-10-26, it was a plain board in every frame) and is made of what the settlement builds with
// (`DOOR_LOOKS` by the room's wall set: planks where the walls are plaster or sandstone, plate where they are concrete, rusted panels in
// brick slums and old hulls); a hangar's, a gate's or a vault's is painted metal (the wear set of public/textures/wear). `open` is set by
// the tap that uses the door. `bend` lays it on a curved wall (interiors/Walls.tsx `bendOf`).
export const DOOR_OPEN_SECONDS = 1.5;
const DOOR_W = 1.0;
const DOOR_H = 1.42;
const DOOR_LOOKS: Record<WallSet, { folder: string; set: string; tint: string; lift: number }> = {
  painted_plaster_wall: { folder: "wood", set: "brown_planks_03", tint: "#c9a878", lift: 1.3 },
  sandstone_blocks_05: { folder: "wood", set: "brown_planks_03", tint: "#e0c294", lift: 1.45 },
  concrete_wall_003: { folder: "wear", set: "metal_plate_02", tint: "#b4bcc6", lift: 1.2 },
  corrugated_iron_02: { folder: "wear", set: "painted_metal_shutter", tint: "#a9b2ba", lift: 1.1 },
  brick_wall_001: { folder: "wear", set: "rusty_painted_metal", tint: "#b09888", lift: 1.2 },
  rusty_metal_02: { folder: "wear", set: "rust_coarse_01", tint: "#b8a090", lift: 1.2 },
  // (a tree village's huts are planks: its doors are a darker plank, as the wall's set is the wood photograph itself)
  brown_planks_03: { folder: "wood", set: "brown_planks_03", tint: "#8f6a42", lift: 1.3 },
};
// The outline of a doorway's opening (inside its frame), `inset` in from it all round but at the floor
function doorShape(style: Pick<Style, "arch" | "porthole"> | undefined, inset = 0): THREE.Shape {
  const [w, h] = [DOOR_W - 0.2 - inset * 2, DOOR_H - 0.1 - inset];
  if (style?.arch) return archShape(w, h);
  const r = (style?.porthole ? 0.24 : 0.06) - inset;
  return roundedRect(w, h, [0, 0, r, r], -w / 2, 0);
}
// What shows through an open doorway (2026-10-27, the user: the door opens and the wall texture is displayed within the door frame): the room
// beyond is not drawn (its block stands right behind the wall, so its own wall face was seen in the frame), so the frame's opening is filled with
// the dark of the way beyond, on the plane of the wall (the neighbour's face is on it too: the fill is drawn in front by a polygon offset).
// The leaf shuts it while it is closed.
// `deep`: the wall is cut through (RoomBlock `holes`), so the dark stands at its inside face and the cut's sides show in the frame
export function DoorVoid({ style, bend, deep = 0 }: { style?: Pick<Style, "arch" | "porthole">; bend?: Bend; deep?: number }) {
  const geo = useMemo(() => {
    const g = new THREE.ShapeGeometry(doorShape(style, 0), 10);
    if (!bend) return g;
    const bent = bend.apply(g);
    g.dispose();
    return bent;
  }, [style?.arch, style?.porthole, bend?.key]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} raycast={() => null} position={[0, 0, deep]}>
      <meshBasicMaterial color="#06080c" side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
    </mesh>
  );
}
// (2026-11-12, the user: the doors showed the wall's texture as the animated part: a leaf is now a Megascans door scan (client/public/megascans/doors.glb, git-ignored; where it
// is not there the leaf is as it was) in the walls of plaster, stone and planks; the walls of metal and concrete keep their plate)
const SCAN_WALLS: WallSet[] = ["painted_plaster_wall", "sandstone_blocks_05", "brown_planks_03"];
const SCAN_M = 1.4; // (metres to a square: the scan is 1.09 m across, 2.0 m high)
export function DoorLeaf({ open, mode, metal = false, tint, style, wall, bend, kit }: { open: boolean; mode: "hinge" | "rise"; metal?: boolean; tint?: string; style?: Pick<Style, "arch" | "porthole">; wall?: WallSet; bend?: Bend; kit?: InteriorStyle }) {
  const leaf = useRef<THREE.Group>(null);
  const t = useRef(0);
  const doors = usePackNamed("doors");
  const scan = mode === "hinge" && !metal && (!wall || SCAN_WALLS.includes(wall)) ? doors?.get("door_plank") : undefined;
  // The hinge (on the leaf's left edge) and the leaf's foot, in the doorway's frame
  const hinge: V3 = mode === "rise" ? [0, 0, 0] : [-DOOR_W / 2 + 0.11, 0.02, 0];
  const geo = useMemo(() => {
    const shape = doorShape(mode === "rise" ? undefined : style, 0.01);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false, curveSegments: 10 });
    // centred across the wall, the hinge edge at x 0 (a hinged leaf), from the floor up
    g.translate(mode === "rise" ? 0 : (DOOR_W - 0.22) / 2, 0, -0.035);
    // bent onto the wall where it curves (in the doorway's frame, so about the hinge), then back about the hinge
    if (bend) {
      g.translate(hinge[0], hinge[1], hinge[2]);
      const bent = bend.apply(g);
      g.dispose();
      bent.translate(-hinge[0], -hinge[1], -hinge[2]);
      return boxUV(bent, wall ? 1 / WALL_TILE : 2);
    }
    const uv = boxUV(g, wall ? 1 / WALL_TILE : 2);
    g.dispose();
    return uv;
  }, [mode, style?.arch, style?.porthole, bend?.key, !!wall]);
  useEffect(() => () => geo.dispose(), [geo]);
  // The scan, stood in the leaf's place: its width and height made to the leaf's, its hinge edge at x 0, bent onto a curved wall as the board was
  const scanGeo = useMemo(() => {
    if (!scan) return null;
    const g = scan.geometry.clone();
    g.computeBoundingBox();
    const b = g.boundingBox!;
    const [w, h] = [DOOR_W - 0.22, DOOR_H - 0.12];
    g.translate(-b.min.x, -b.min.y, -(b.min.z + b.max.z) / 2);
    g.scale(w / (b.max.x - b.min.x), h / (b.max.y - b.min.y), 1 / SCAN_M);
    if (!bend) return g;
    g.translate(hinge[0], hinge[1], hinge[2]);
    const bent = bend.apply(g);
    g.dispose();
    bent.translate(-hinge[0], -hinge[1], -hinge[2]);
    return bent;
  }, [scan, bend?.key]);
  useEffect(() => () => scanGeo?.dispose(), [scanGeo]);
  // The leaf is of the same texture as the walls it is set in (2026-10-27, the user: the door panel's texture differed from the wall tiles), a little
  // darker so that it reads as a panel in its frame; with no wall set (a plain room) the old looks by set stay
  const look = DOOR_LOOKS.painted_plaster_wall;
  const material = wall ? wallMaterial(wall, { tint: shade(tint ?? "#ffffff", 0.7) }) : metal ? surfaceMaterial("wear", "painted_metal_shutter", { tint: tint ?? "#9aa4ae", lift: 1.1, parallax: 0.02 }) : surfaceMaterial(look.folder, look.set, { tint: tint ?? look.tint, lift: look.lift, parallax: 0.02 });
  useFrame((_, dt) => {
    const target = open ? 1 : 0;
    t.current += Math.sign(target - t.current) * Math.min(Math.abs(target - t.current), dt / DOOR_OPEN_SECONDS);
    const e = t.current * t.current * (3 - 2 * t.current); // eased: a slow start and a slow stop
    if (!leaf.current) return;
    if (mode === "rise") leaf.current.position.y = e * (DOOR_H - 0.1);
    else leaf.current.rotation.y = -e * (Math.PI / 2);
  });
  return (
    <group position={hinge}>
      <group ref={leaf}>
        {scanGeo && scan ? <mesh geometry={scanGeo} material={scan.material} castShadow receiveShadow />
          // (in a room of the interior kit, where no scanned door is, the style's own leaf: interiors/modular.ts roomKitPlan; it is built 1.06 by 1.4, centred, its foot at 0)
          : kit && mode === "hinge" && !bend ? <KitLeaf kit={kit} tint={tint} fallback={<mesh geometry={geo} material={material} castShadow receiveShadow />} />
          : <mesh geometry={geo} material={material} castShadow receiveShadow />}
      </group>
    </group>
  );
}

// (the style's leaf, built 1.06 by 1.4, centred, its foot at 0, made to the leaf's size with its hinge edge at x 0; the board until the kit is in)
function KitLeaf({ kit, tint, fallback }: { kit: InteriorStyle; tint?: string; fallback: ReactNode }) {
  useModIntParts();
  if (!modIntParts()?.[`int_${kit}_door_leaf`]) return <>{fallback}</>;
  return <ModIntPiece name={`int_${kit}_door_leaf`} style={kit} wall={tint ?? "#b9ad96"} position={[(DOOR_W - 0.22) / 2, 0.01, 0]} scale={[(DOOR_W - 0.22) / 1.06, (DOOR_H - 0.12) / 1.4, 1]} />;
}

// The outer edge of an opening's frame, in the wall's own coordinates (x along it about the middle, y up from the floor), for the hole it
// takes out of its square of wall (interiors/Walls.tsx `piercedWall`): a window by its size (`scale`, the PANE_SCALE of the map), a
// doorway, a way out or a secret way the doorway's shape
export function openingOutline(kind: string, style?: Pick<Style, "arch" | "porthole">, scale: V3 = [1, 1, 1]): [number, number][] {
  const arch = !!style?.arch;
  const port = !!style?.porthole;
  let points: THREE.Vector2[];
  if (kind === "window") {
    if (port) points = Array.from({ length: 24 }, (_, i) => new THREE.Vector2(Math.cos((i / 24) * Math.PI * 2) * 0.265, 0.66 + Math.sin((i / 24) * Math.PI * 2) * 0.265));
    else points = (arch ? archShape(0.84, 0.56) : roundedRect(0.84, 0.48, [0.08, 0.08, 0.08, 0.08], -0.42, 0)).getPoints(8).map((p) => new THREE.Vector2(p.x, p.y + 0.3));
  } else points = (arch ? archShape(DOOR_W, DOOR_H) : roundedRect(DOOR_W, DOOR_H, [0, 0, port ? 0.3 : 0.1, port ? 0.3 : 0.1], -DOOR_W / 2, 0)).getPoints(8);
  const out = points.map((p) => [p.x * scale[0], p.y * scale[1]] as [number, number]);
  // (getPoints closes the outline by repeating the first point)
  const [a, b] = [out[0], out[out.length - 1]];
  return Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9 ? out.slice(0, -1) : out;
}

// A model bent onto a curved wall (see `bend`), else as it is; `scale` is applied first (a window's size)
function BentModel({ id, build, bend, scale }: { id: string; build: (k: Kit) => void; bend?: Bend; scale?: V3 }) {
  const model = useModel(id, build);
  const bent = useMemo(() => {
    if (!bend && !scale) return model;
    const out: Baked = {};
    for (const f of FINISHES) {
      const g = model[f];
      if (!g) continue;
      const sized = g.clone();
      if (scale) sized.scale(scale[0], scale[1], scale[2]);
      out[f] = bend ? bend.apply(sized) : sized;
      if (bend) sized.dispose();
    }
    return out;
  }, [model, bend?.key, scale?.join(",")]);
  useEffect(() => () => {
    if (bent !== model) for (const g of Object.values(bent)) g?.dispose();
  }, [bent]);
  return <Meshes model={bent} materials={MATERIALS} />;
}

// A door, way out, secret way or window set in a wall, drawn along x about the origin. Doors
// and windows take the shape of the building's style. `scale` sizes a window (it used to be a group round this, which a bend could not
// see), `bend` lays it on a curved wall.
// A piece of the architecture kit (interiors/architecture.ts, made by tools/blender/build-architecture.py), in the wall's colours: a crown on a roof, a frame round a way in
export function ArchPiece({ name, wall, thatch = false, timber = false, pack, position, rotation, scale }: { name: string; wall: string; thatch?: boolean; timber?: boolean; pack?: ExtPack | null; position?: V3; rotation?: V3; scale?: number | V3 }) {
  useArchParts();
  const piece = archParts()?.[name];
  if (!piece) return null;
  return (
    <Model
      id={`arch:${name}:${wall}:${thatch ? 1 : 0}:${pack ?? ""}:${timber ? "t" : ""}`}
      position={position}
      rotation={rotation}
      scale={scale as number}
      build={(k) => {
        // (a pack's textures for the regions it has a look for: the old kit's crowns and frames then stand in the same plaster, stone and metal as the modular pieces beside them;
        // the parts are copied, a part drawn is moved and stripped)
        for (const [region, g] of Object.entries(piece.part)) {
          const look = pack ? MOD_REGIONS[pack][Number(region)] : timber ? TIMBER_REGIONS[Number(region)] : undefined;
          k.add(g.clone(), modColour(look, archColour(Number(region), wall, shade, thatch)), { finish: look?.finish ?? ARCH_FINISH[Number(region)] ?? "matte" });
        }
      }}
    />
  );
}

// A piece of the modular building kit (interiors/modular.ts, figures/modular_ext.glb), drawn in its pack's textures: each region its texture set and colour, the wall's colour on
// the body, the piece's own coordinates and occlusion. `ext_<pack>_<piece>`; nothing until the file is in.
// (a region drawn in a texture takes the wall's colour lightened halfway to white, as a room's wall sets are (surfaces.tsx wallMaterial): the photographs are dark, and the colour tints them;
// a colour the pack names is taken as it is)
const modColour = (look: { finish: string; colour?: string } | undefined, base: string) => (look?.colour ?? (look && MOD_TEXTURED.has(look.finish) ? mix(base, "#ffffff", 0.5) : base));
const MOD_BASE: Record<number, Finish> = { 0: "matte", 1: "matte", 2: "glow", 3: "sheen", 4: "matte", 5: "matte", 6: "matte" };
export function ModPiece({ name, pack, wall, position, rotation, scale }: { name: string; pack: ExtPack; wall: string; position?: V3; rotation?: V3; scale?: number | V3 }) {
  useModParts();
  const piece = modParts()?.[name];
  if (!piece) return null;
  return (
    <Model
      id={`mod:${pack}:${name}:${wall}`}
      position={position}
      rotation={rotation}
      scale={scale as number}
      build={(k) => {
        for (const [region, g] of Object.entries(piece.part)) {
          const r = Number(region);
          const look = MOD_REGIONS[pack][r];
          k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
        }
      }}
    />
  );
}

// The wall runs of a rectangular building (interiors/modular.ts facadePlan): the pack's wall modules laid on the outside of the block, one baked model for the whole building so that a
// room costs a few draws, not one for each panel. `height` is the block's, the modules being 3.4 high; they stand a hair outside the block's wall.
export function ModFacade({ plan, pack, wall, w, d, height }: { plan: Skin[]; pack: ExtPack; wall: string; w: number; d: number; height: number }) {
  useModParts();
  const parts = modParts();
  if (!parts || !plan.length) return null;
  const OUT = 0.02;
  const turn = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 };
  const key = plan.map((s) => `${s.piece}${s.side}${s.at.toFixed(2)}${s.stretch.toFixed(2)}${s.y ?? ""}${s.scaleY ?? ""}${s.turn?.toFixed(2) ?? ""}${s.corner ? "c" : ""}${s.top ? "t" : ""}`).join(",");
  return (
    <Model
      id={`facade:${pack}:${wall}:${w}x${d}x${height.toFixed(2)}:${key}`}
      build={(k) => {
        for (const s of plan) {
          const piece = parts[s.piece];
          if (!piece) continue;
          // (a corner post stands on the block's corner itself; the rest a hair out from the wall's face, a door's pediment or balcony on the top of its storey)
          const y = s.top ? Math.min(height, 3.4) : s.y ?? 0;
          const at: V3 = s.corner
            ? [s.at, y, s.side === "n" ? 0 : d]
            : s.side === "n" ? [s.at, y, -OUT] : s.side === "s" ? [s.at, y, d + OUT] : s.side === "e" ? [w + OUT, y, s.at] : [-OUT, y, s.at];
          k.group(at, [0, s.corner ? 0 : turn[s.side], 0], undefined, () => {
            k.group(s.shift ? [s.shift[0], 0, s.shift[1]] : undefined, [0, s.turn ?? 0, 0], [s.stretch, skinScaleY(s, height), 1], () => {
              for (const [region, g] of Object.entries(piece.part)) {
                const r = Number(region);
                const look = MOD_REGIONS[pack][r];
                k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
              }
            });
          });
        }
      }}
    />
  );
}

// The deck of a rectangular roof (interiors/modular.ts roofTiles): the pack's roof tile laid in a field of two-square tiles, one baked model for the roof, `y` the roof's top
export function ModRoofTiles({ pack, wall, w, d, y }: { pack: ExtPack; wall: string; w: number; d: number; y: number }) {
  useModParts();
  const name = roofTileOf(pack);
  const piece = name ? modParts()?.[name] : undefined;
  if (!piece) return null;
  return (
    <Model
      id={`rooftiles:${pack}:${wall}:${w}x${d}`}
      position={[0, y, 0]}
      build={(k) => {
        for (const t of roofTiles(w, d)) {
          k.group([t.at[0], 0, t.at[1]], undefined, [t.stretch[0], 1, t.stretch[1]], () => {
            for (const [region, g] of Object.entries(piece.part)) {
              const r = Number(region);
              const look = MOD_REGIONS[pack][r];
              k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
            }
          });
        }
      }}
    />
  );
}

// The walls inside a round room's curve (interiors/modular.ts bayRing): the interior kit's bays in the building's style, one baked model for a quarter ring; `fallback` (the plain
// ring) stands until the kit is in. `wallH` is the room's wall height, the kit's bays being 3 high. About the ring's centre, as CornerWall.
export function ModBays({ bays, style, wall, wallH, fallback }: { bays: BayPlace[]; style: InteriorStyle; wall: string; wallH: number; fallback: ReactNode }) {
  useModIntParts();
  const piece = modIntParts()?.[`int_${style}_bay_blank`];
  if (!piece || !bays.length) return <>{fallback}</>;
  return (
    <Model
      id={`bays:${style}:${wall}:${wallH.toFixed(2)}:${bays.map((b) => `${b.angle.toFixed(3)}/${b.across.toFixed(3)}/${b.out.toFixed(2)}`).join(",")}`}
      build={(k) => {
        for (const b of bays) {
          k.group(undefined, [0, turnFor(b.angle), 0], undefined, () => {
            k.group([0, 0, b.out], undefined, [b.across, wallH / 3, 1], () => {
              for (const [region, g] of Object.entries(piece.part)) {
                const r = Number(region);
                const look = INTERIOR_LOOK[style][r];
                k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
              }
            });
          });
        }
      }}
    />
  );
}

// A piece of the interior kit by name (`int_corr_imperial_arc45`: a corridor arc of the ring corridors the radial plans will make), in a style's textures
export function ModIntPiece({ name, style, wall, position, rotation, scale }: { name: string; style: InteriorStyle; wall: string; position?: V3; rotation?: V3; scale?: number | V3 }) {
  useModIntParts();
  const piece = modIntParts()?.[name];
  if (!piece) return null;
  return (
    <Model
      id={`modint:${style}:${name}:${wall}`}
      position={position}
      rotation={rotation}
      scale={scale as number}
      build={(k) => {
        for (const [region, g] of Object.entries(piece.part)) {
          const r = Number(region);
          const look = INTERIOR_LOOK[style][r];
          k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
        }
      }}
    />
  );
}

// The interior kit's pieces of a room (interiors/modular.ts roomKitPlan, corridorPlan): its wall panels, corner posts, door, arch and window panels, columns, tiles, rails, or the
// corridor kit's segments, in the style's textures, one baked model for the room; `fallback` (the room's own walls) stands until the kit is in. `style` is the textures' style
// (a corridor's family takes the imperial style's look).
export function ModRoomPieces({ pieces, style, wall, fallback }: { pieces: RoomPiece[]; style: InteriorStyle; wall: string; fallback?: ReactNode }) {
  useModIntParts();
  const parts = modIntParts();
  if (!parts || !pieces.length) return <>{fallback}</>;
  return (
    <Model
      id={`roomkit:${style}:${wall}:${pieces.map((p) => `${p.piece}@${p.at[0].toFixed(2)},${p.at[1].toFixed(2)},${(p.y ?? 0).toFixed(2)}/${p.turn.toFixed(2)}/${p.scale.map((s) => s.toFixed(2)).join("x")}`).join(";")}`}
      build={(k) => {
        for (const p of pieces) {
          const piece = parts[p.piece];
          if (!piece) continue;
          k.group([p.at[0], p.y ?? 0, p.at[1]], [0, p.turn, 0], p.scale, () => {
            for (const [region, g] of Object.entries(piece.part)) {
              const r = Number(region);
              const look = INTERIOR_LOOK[style][r];
              k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
            }
          });
        }
      }}
    />
  );
}

// The reliefs round a building of a family without a modular pack (interiors/architecture.ts reliefOf): one to each run of the block's outline, facing out, in the wall's colours
export function ArchReliefs({ family, w, d, height, wall, radii }: { family: Family; w: number; d: number; height: number; wall: string; radii?: [number, number, number, number] }) {
  const list = reliefOf(family);
  const runs = useMemo(() => roofEdgeRuns(w, d, radii, 0.3), [w, d, radii?.join(",")]);
  if (!list.length) return null;
  return (
    <>
      {runs.map((run, i) => {
        const r = list[i % list.length];
        return <ArchPiece key={i} name={r.piece} wall={wall} timber={family === "timber"} thatch={family === "timber"} position={[run.at[0], r.top ? height - 0.35 : 0, run.at[1]]} rotation={[0, run.turn, 0]} scale={r.top ? 1 : [1, height, 1]} />;
      })}
    </>
  );
}

// A run of one piece of the modular kit along the edge of a roof (a cornice, a parapet), at height `y`: as many two-square pieces as make the edge, each stretched a little to fill it,
// turned to face out (the piece is built with its front along +z). The edge is the roof's own outline (interiors/modular.ts `roofEdgeRuns`): straight sides, and an arc of pieces at each
// rounded corner, so that the cornice of a round or a rounded building follows its wall instead of squaring it (2026-11-11, the user).
export function RoofEdge({ w, d, y, piece, pack, wall, radii, out = 0.3 }: { w: number; d: number; y: number; piece: string; pack: ExtPack; wall: string; radii?: [number, number, number, number]; out?: number }) {
  const runs = useMemo(() => roofEdgeRuns(w, d, radii, out), [w, d, radii?.join(","), out]);
  return (
    <>
      {runs.map((run, i) => (
        <ModPiece key={i} name={piece} pack={pack} wall={wall} position={[run.at[0], y, run.at[1]]} rotation={[0, run.turn, 0]} scale={[run.stretch, 1, 1]} />
      ))}
    </>
  );
}

// A round room built of the kit's wall bays (2026-11-05; the user: "much of Star Wars architecture is circular", and "ALL doorways and windows MUST
// remove the wall mesh/texture within the door/window frame"): sixteen bays of 22.5 degrees round the room's circle, a door bay (its opening cut
// through the wall) with its curved frame wherever a way in is, a bay with a window where the plan has one and windows between; a storey of bays
// for each storey the room has. The kit is made for a circle of radius 4 and a storey of 3.4; since 2026-11-06 a drum of any radius from 2.5 takes it,
// in as many bays as fit (interiors/architecture.ts baysFor, bayFit: the wall's thickness and the doors stay the kit's). Until the kit is in, and for
// an oval or a smaller circle, the room's block as before.
export const DRUM_MIN_R = 2.5;
// (the modular kit's bays were built a hair narrower than the old kit's: 3.85 of an arc to its 4: stretched to meet)
const MOD_BAY_FIT = 4 / 3.85;
export interface Drum { doors: number[]; windows: number[]; adobe: boolean; storeys: number }
export function drumPlan(drum: Drum, bays = 16): Placed[] {
  const out: Placed[] = [];
  const win = new Set(drum.windows.map((a) => bayAt(a, bays)));
  for (let n = 0; n < drum.storeys; n++) {
    for (const p of storeyPlan(n === 0 ? drum.doors : [], n * ARCH_STOREY, drum.adobe ? "adobe" : "drum", "alternate", bays)) {
      out.push(win.has(bayAt(p.angle, bays)) && /_bay(_blank)?_r4$/.test(p.piece) ? { ...p, piece: drum.adobe ? "adobe_bay_window_r4" : "drum_bay_r4" } : p);
    }
  }
  return out;
}
export function KitRoomBlock(props: Parameters<typeof RoomBlock>[0] & { drum?: Drum; tint: string; pack?: ExtPack | null; timber?: boolean }) {
  useArchParts();
  useModParts();
  const { drum, tint, pack, timber, ...block } = props;
  const r = block.w / 2;
  if (!drum || !archParts() || block.w !== block.d || r < DRUM_MIN_R) return <RoomBlock {...block} />;
  const bays = baysFor(r);
  const fit = bayFit(r, bays);
  // The windows the plan has (2026-11-12, the user: stone showed through a window's glass): the kit's window bay is a slit, not the window the map frames,
  // so each bay a window's frame reaches into is a stretch of the building's own wall with the window cut through it, its plinth and cornice laid along it
  // as the kit's are, and the room's dark inside behind it (the kit's door bays are kept)
  const radii = block.radii.map(r2) as [number, number, number, number];
  const o = outline(block.w, block.d, radii);
  const panes = (block.holes ?? []).filter((h) => h.kind === "window");
  const openings = blockOpenings(o, block.w, block.d, panes);
  const spans = openingSpans(openings.map((h) => ({ s: h.s, half: openingHalf(h.hole) })), o.length);
  const B = (Math.PI * 2) / bays;
  const sOf = (phi: number) => r * ((((phi - Math.PI * 1.5) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
  const doorBays = new Set(drum.doors.map((a) => bayAt(a, bays)));
  const patched = new Set<number>();
  for (const [a, b] of spans) {
    const [k0, k1] = [Math.round((a / r + Math.PI * 1.5) / B), Math.round((b / r + Math.PI * 1.5) / B)];
    for (let k = k0; k <= k1; k++) if (!doorBays.has(((k % bays) + bays) % bays)) patched.add(((k % bays) + bays) % bays);
  }
  const storeyH = block.height / drum.storeys;
  const body = block.dim ? shade(block.wall, 0.45) : block.wall;
  const patchKey = `drumpatch:${block.w}:${r2(storeyH)}:${bays}:${body}:${[...patched].sort((x, y) => x - y).join(",")}:${spans.map(([a, b]) => `${a.toFixed(2)}/${b.toFixed(2)}`).join(",")}:${panes.map((h) => h.outline.map((p) => p.map((v) => v.toFixed(2)).join("/")).join(";")).join(",")}`;
  const patch = (k: Kit) => {
    const kitY = storeyH / ARCH_STOREY;
    for (const bay of patched) {
      const from = sOf((bay - 0.5) * B);
      const within: [number, number] = [from, from + r * B];
      cutShell(k, block.w, block.d, radii, storeyH, body, panes, within, 0.2);
      // (the kit bay's plinth, 0.35 high and 0.16 proud, and its cornice from 3.05 to 3.32 of its storey of 3.4, 0.25 proud)
      for (const [y0, y1, out] of [[0, 0.35, 0.16], [3.05, 3.32, 0.25]] as const) {
        const len = r * B;
        const g = new THREE.BoxGeometry(len, (y1 - y0) * kitY, out, Math.ceil(len / 0.15)).translate(0, ((y0 + y1) / 2) * kitY, -out / 2).toNonIndexed();
        k.add(layAlong(g, o, from + len / 2), body, { at: [-block.w / 2, 0, -block.d / 2] });
        g.dispose();
      }
    }
  };
  return (
    <>
      <RoomBlock {...block} bare />
      {patched.size > 0 && (block.set ? <TexturedBody id={patchKey} set={block.set} tint={body} build={patch} position={[block.w / 2, 0, block.d / 2]} /> : <Model id={patchKey} position={[block.w / 2, 0, block.d / 2]} build={patch} />)}
      {patched.size > 0 && <Model id={`drumcore:${block.w}:${r2(block.height)}`} position={[block.w / 2, 0, block.d / 2]} build={(k) => upright(k, outlineShape(block.w, block.d, radii, 0.21), block.height - 0.06, "#0b0c0e")} />}
      <group position={[block.w / 2, 0, block.d / 2]} scale={[1, block.height / (ARCH_STOREY * drum.storeys), 1]}>
        {drumPlan(drum, bays).filter((p) => !(p.y === 0 && patched.has(bayAt(p.angle, bays)) && /_bay(_blank|_window)?_r4$/.test(p.piece))).map((p, i) => (
          <group key={i} rotation={[0, turnFor(p.angle), 0]}>
            {/* (a round building of a pack: its wall bays of the pack's own, in its textures, bent to the circle; the gantries, ramps and frames stay the old kit's) */}
            {pack && modParts()?.[`ext_${pack}_bay_blank`] && /_bay_door_r4$/.test(p.piece) ? (
              // (a door bay: the pack's built on the circle nearest the drum's own, where it has several: interiors/modular.ts drumDoorBay)
              (() => { const db = drumDoorBay(pack, r, bays); return <ModPiece name={db.piece} pack={pack} wall={tint} position={[0, p.y, db.out]} scale={[db.across, 1, 1]} />; })()
            ) : pack && modParts()?.[`ext_${pack}_bay_blank`] && /_bay(_blank|_door|_window)?_r4$/.test(p.piece) ? (
              <ModPiece name={`ext_${pack}_bay_${/door/.test(p.piece) ? "door" : /blank/.test(p.piece) ? "blank" : "window"}`} pack={pack} wall={tint} position={[0, p.y, fit.out]} scale={[fit.across * MOD_BAY_FIT, 1, 1]} />
            ) : (
              <ArchPiece name={p.piece} wall={tint} pack={pack} timber={timber} thatch={timber} position={[0, p.y, fit.out]} scale={[fit.across, 1, 1]} />
            )}
          </group>
        ))}
      </group>
    </>
  );
}

// A covered walkway (shared/logic RoomLayout `tube`): the kit's tube, four squares a piece (a deck under ribs and dark glazing, a lit spine), as many as
// make its length, each stretched a little to fill it. The same pieces are drawn from outside and from within (the glazing is a skin on both faces),
// so its inside is what its outside is (2026-11-06, the user). `w` by `d` squares, along the longer; until the kit is in, a deck under a glass vault.
export function TubeWalk({ w, d, tint = "#8a94a3" }: { w: number; d: number; tint?: string }) {
  useArchParts();
  const alongX = w > d;
  const length = alongX ? w : d;
  const pieces = Math.max(1, Math.round(length / 4));
  const each = length / pieces;
  if (!archParts()?.tube_walk) {
    return (
      <group position={[w / 2, 0, d / 2]} rotation={[0, alongX ? Math.PI / 2 : 0, 0]}>
        <mesh position={[0, -0.09, 0]} receiveShadow>
          <boxGeometry args={[2, 0.18, length]} />
          <meshLambertMaterial color="#59636d" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[1.08, 1, 2.15]} raycast={() => null}>
          <cylinderGeometry args={[1, 1, length, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshLambertMaterial color="#2a3a48" transparent opacity={0.35} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      </group>
    );
  }
  return (
    <group position={alongX ? [0, 0, d / 2] : [w / 2, 0, 0]} rotation={[0, alongX ? Math.PI / 2 : 0, 0]}>
      {Array.from({ length: pieces }, (_, i) => (
        <ArchPiece key={i} name="tube_walk" wall={tint} position={[0, 0, i * each]} scale={[1, 1, each / 4]} />
      ))}
    </group>
  );
}

// How far a window's frame reaches out from its wall's line on either side: past the faces of a room's wall (0.08 either side of the line) and of a
// building's outer wall (its face on the line, 0.16 or 0.2 in), so that it stands proud seen from the street and from inside the room
export const WINDOW_REACH = 0.2;
export function Opening({ kind, color, style, scale, bend }: { kind: string; color: string; style?: Pick<Style, "arch" | "porthole">; scale?: V3; bend?: Bend }) {
  const arch = !!style?.arch;
  const port = !!style?.porthole;
  return (
    <BentModel
      id={`opening:${kind}:${color}:${arch ? 1 : 0}${port ? 1 : 0}`}
      scale={scale}
      bend={bend}
      build={(k) => {
        const depth = 0.26;
        if (kind === "window") {
          // (2026-11-12, the user: "The interior should ALSO have a window in the same location". The frame reaches WINDOW_REACH either way from the wall's
          // line, through the wall and out of both its faces: it stood 0.06 out on one side and 0.3 on the other, so it was buried in the wall seen from
          // inside a room on its south and east walls, and from outside on its north and west ones, a porthole's ring in both)
          if (port) {
            const ring = new THREE.Shape().absarc(0, 0, 0.265, 0, Math.PI * 2, false);
            ring.holes.push(new THREE.Path().absarc(0, 0, 0.2, 0, Math.PI * 2, true));
            k.extrude(ring, WINDOW_REACH * 2, C.steelDark, { at: [0, 0.66, -WINDOW_REACH], bevel: 0.02, finish: "sheen" });
            k.cyl(0.2, 0.06, "#1d2733", { at: [0, 0.66, 0], rot: [Math.PI / 2, 0, 0], seg: 20, finish: "glass" });
            return;
          }
          const outer = arch ? archShape(0.84, 0.56) : roundedRect(0.84, 0.48, [0.08, 0.08, 0.08, 0.08], -0.42, 0);
          const inner = arch ? archShape(0.7, 0.48) : roundedRect(0.7, 0.36, [0.05, 0.05, 0.05, 0.05], -0.35, 0.06);
          outer.holes.push(inner);
          // (2026-11-12, the user: the frames were hidden by the wall and tinted by what the window allows: the frame now stands out of the wall, proud of its faces, in the
          // wall's own rough stone and one neutral colour for every window, so that which of them open is found out and not read off the colour. `color` is not used.)
          k.extrude(outer, WINDOW_REACH * 2, "#9a9384", { at: [0, 0.3, -WINDOW_REACH], bevel: 0.02, finish: "stone" });
          k.extrude(arch ? archShape(0.7, 0.48) : roundedRect(0.7, 0.36, [0.05, 0.05, 0.05, 0.05], -0.35, 0.06), 0.06, "#1d2733", { at: [0, 0.3, -0.03], finish: "glass" }); // the pane is glass: the room shows through it
          return;
        }
        if (kind === "secret") {
          k.box([0.76, 0.5, depth + 0.08], "#1b1524", { at: [0, 0.3, 0], round: 0.04 });
          for (const x of [-0.24, -0.08, 0.08, 0.24]) k.capsule(0.022, 0.4, color, { at: [x, 0.3, 0], finish: "glow", seg: 6 });
          return;
        }
        // A door: a frame of the building's shape round a lit panel
        const outer = arch ? archShape(DOOR_W, DOOR_H) : roundedRect(DOOR_W, DOOR_H, [0, 0, port ? 0.3 : 0.1, port ? 0.3 : 0.1], -DOOR_W / 2, 0);
        outer.holes.push(doorShape(style));
        k.extrude(outer, depth, C.steelDark, { at: [0, 0, -depth / 2], bevel: 0.02, finish: "sheen" });
        // (the leaf that shuts the doorway is DoorLeaf, which moves; with it open, the room beyond shows through the frame)
        k.box([0.3, 0.06, 0.3], color, { at: [0, DOOR_H + 0.06, 0], round: 0.025, finish: "glow" });
      }}
    />
  );
}

// ---------------------------------------------------------------------------------------------
// Caches and resource nodes
// ---------------------------------------------------------------------------------------------

// A strongbox with a curved lid and a lit lock, standing open once it has been emptied
export function Chest({ looted }: { looted?: boolean }) {
  return (
    <Model
      id={`chest:${looted ? 1 : 0}`}
      position={[0.5, 0, 0.5]}
      build={(k) => {
        k.box([0.66, 0.34, 0.46], "#3a3320", { at: [0, 0.17, 0], round: 0.04 });
        for (const x of [-0.22, 0.22]) k.box([0.06, 0.35, 0.47], "#f5d342", { at: [x, 0.175, 0], finish: "sheen" });
        k.group([0, 0.34, -0.23], looted ? [-1.9, 0, 0] : undefined, undefined, () => {
          k.cyl(0.23, 0.66, "#4a4228", { at: [0, 0, 0.23], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 14, scale: [0.55, 1, 1] });
          for (const x of [-0.22, 0.22]) k.cyl(0.235, 0.06, "#f5d342", { at: [x, 0, 0.23], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 14, scale: [0.56, 1, 1], finish: "sheen" });
        });
        if (!looted) k.box([0.12, 0.1, 0.03], "#f5d342", { at: [0, 0.3, 0.24], round: 0.02, finish: "glow" });
        else k.box([0.56, 0.02, 0.36], "#1a160c", { at: [0, 0.33, 0] });
      }}
    />
  );
}

export interface NodeLook { family: string; tier: number }
// A resource node (house rule, see "Gathering" in shared/logic): a vein of ore, a patch of plants,
// a crystal cluster or a heap of parts, dull once it has run dry
export function NodeModel({ node, empty }: { node: NodeLook; empty?: boolean }) {
  return <Model id={`node:${node.family}:${node.tier}:${empty ? 1 : 0}`} position={[0.5, 0, 0.5]} build={(k) => buildNode(k, node, !!empty)} />;
}

function buildNode(k: Kit, node: NodeLook, empty: boolean) {
  const lit = empty ? "matte" : "glow";
  if (node.family === "plant") {
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26;
      const h = 0.3 + (i % 3) * 0.12;
      k.tube([[Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08], [Math.cos(a) * 0.16, h * 0.6, Math.sin(a) * 0.16], [Math.cos(a) * 0.26, h, Math.sin(a) * 0.26]], (t) => 0.025 * (1 - t * 0.6), empty ? "#4d4a35" : "#4f9a4f", { along: 8, around: 5 });
      k.blob(0.07, empty ? "#5d5a40" : "#5fb35a", { at: [Math.cos(a) * 0.2, h * 0.8, Math.sin(a) * 0.2], smooth: true, squash: [1.6, 0.4, 0.8], rot: [0, a, 0.3], seed: i });
      if (!empty && i % 2 === 0) k.sphere(0.05, "#f0c24b", { at: [Math.cos(a) * 0.27, h + 0.02, Math.sin(a) * 0.27], finish: lit, seg: [8, 6] });
    }
    return;
  }
  if (node.family === "hide") {
    k.blob(0.3, empty ? "#4d4540" : "#6e4b3a", { at: [0, 0.1, 0], smooth: true, squash: [1.4, 0.35, 1], seed: 4, rough: 0.2 });
    for (const d of [-0.2, 0, 0.2]) k.tube([[d, 0.12, -0.18], [d + 0.04, 0.26, 0], [d, 0.12, 0.18]], 0.02, "#d9d2c0", { along: 8, around: 5 });
    k.blob(0.1, "#d9d2c0", { at: [0.34, 0.12, 0], seed: 2, rough: 0.2, squash: [1.3, 0.8, 0.9] });
    return;
  }
  if (node.family === "crystal") {
    const color = ["#9ad1f0", "#c0a0f0", "#5fa8ff", "#ff6fa8"][node.tier] ?? "#9ad1f0";
    k.blob(0.28, "#4a4f58", { at: [0, 0.06, 0], seed: 6, rough: 0.3, squash: [1.2, 0.4, 1] });
    for (const [x, z, h, tx, tz] of [[0, 0, 0.5, 0, 0], [0.12, 0.08, 0.36, 0.35, 0.2], [-0.1, 0.1, 0.3, -0.3, 0.3], [0.04, -0.12, 0.28, 0.1, -0.4]]) {
      k.group([x, 0.12, z], [tz, 0, -tx], undefined, () => {
        k.cyl(0.06, h, empty ? "#6a6f78" : color, { at: [0, h / 2, 0], seg: 6, finish: empty ? "sheen" : "glass" });
        k.cone(0.06, 0.1, empty ? "#6a6f78" : color, { at: [0, h + 0.05, 0], seg: 6, finish: lit });
      });
    }
    return;
  }
  if (node.family === "salvage") {
    shell(k, 0.32, 0.03, 0.24, "#59636d", { at: [-0.05, 0, 0], start: 0.4, arc: 2.2, rot: [0.3, 0, 0.2] });
    k.box([0.3, 0.18, 0.24], "#3d4856", { at: [0.12, 0.12, 0.1], rot: [0.2, 0.5, 0.1], round: 0.03, finish: "sheen" });
    k.tube([[-0.25, 0.04, 0.2], [-0.05, 0.2, 0.25], [0.2, 0.05, 0.3]], 0.03, C.steel, { along: 8, around: 6, finish: "sheen" });
    if (!empty) k.box([0.1, 0.05, 0.1], C.green, { at: [-0.12, 0.26, -0.02], finish: "glow" });
    return;
  }
  const vein = ["#b0b8c0", "#7fd0ff", "#ffb347", "#ff6b6b"][node.tier] ?? "#b0b8c0";
  k.blob(0.36, "#4a4f58", { at: [0, 0.16, 0], seed: 9 + node.tier, rough: 0.3, squash: [1.2, 0.6, 1] });
  for (let i = 0; i < 4; i++) k.blob(0.07, empty ? "#5a5f68" : vein, { at: [Math.cos(i * 1.7) * 0.26, 0.2 + (i % 2) * 0.06, Math.sin(i * 1.7) * 0.2], seed: i, rough: 0.4, finish: empty ? "matte" : lit });
}

// ---------------------------------------------------------------------------------------------
// The street and the wild: trees, rocks, lamps, vaporators
// ---------------------------------------------------------------------------------------------

export function Decor({ kind, seed = 0, wall = "#c9a56e" }: { kind: string; seed?: number; wall?: string }) {
  const v = seed % 3;
  // A piece of the modular kit ("mod:ext_<pack>_<piece>": interiors/modular.ts), turned a quarter by its square so that a row of them does not all face one way
  if (kind.startsWith("mod:")) {
    const name = kind.slice(4);
    return <ModPiece name={name} pack={name.split("_")[1] as ExtPack} wall={wall} position={[0.5, 0, 0.5]} rotation={[0, (seed % 4) * (Math.PI / 2), 0]} />;
  }
  // A piece of the architecture kit ("arch:<piece>@<scale>", 2026-12-05: a rustic hut in the wild worlds' yards, a store shed at half its size), in timber
  if (kind.startsWith("arch:")) {
    const [name, size] = kind.slice(5).split("@");
    return <ArchPiece name={name} wall={wall} thatch timber position={[0.5, 0, 0.5]} rotation={[0, (seed % 4) * (Math.PI / 2), 0]} scale={Number(size ?? 1)} />;
  }
  return (
    <>
      <Model id={`decor:${kind}:${v}`} position={[0.5, 0, 0.5]} build={(k) => buildDecor(k, kind, v)} />
      {kind === "lamp" && <LampLight at={[0.88, 1.62, 0.5]} />}
    </>
  );
}

// Lamps light up after dark (2026-10-31, with the Babylon renderer): the sky (LocalMap Sky) says when, and a street lamp or a garden's is
// then a warm light under its bulb. The renderer gathers these into one clustered light (babylon.ts), so a street of lamps costs about one.
export const useLamps = create<{ lit: boolean }>(() => ({ lit: false }));
// The rooms whose lights have been switched off (2026-11-03, the user: light switches): by the world's seed and the room's id, kept in the
// browser. A room is lit unless it is here; a closed building's windows glow at night only for the rooms that are lit.
const LIGHTS_KEY = "sw5e.lightsOff";
const savedOff = (): Record<string, true> => {
  try { return JSON.parse(localStorage.getItem(LIGHTS_KEY) ?? "{}") as Record<string, true>; } catch { return {}; }
};
export const useRoomLights = create<{ off: Record<string, true>; toggle: (key: string) => void }>((set, get) => ({
  off: typeof localStorage === "undefined" ? {} : savedOff(),
  toggle: (key) => {
    const off = { ...get().off };
    if (off[key]) delete off[key];
    else off[key] = true;
    try { localStorage.setItem(LIGHTS_KEY, JSON.stringify(off)); } catch { /* (kept for this visit only) */ }
    set({ off });
  },
}));
export function LampLight({ at }: { at: V3 }) {
  const lit = useLamps((s) => s.lit);
  return lit ? <pointLight position={at} color="#ffd59a" intensity={14} distance={10} decay={2} castShadow userData={{ cluster: true }} /> : null;
}

function buildDecor(k: Kit, kind: string, v: number) {
  if (kind === "tree") {
    // A bent, tapering trunk with a crown of soft lumps
    const lean = [0.18, -0.12, 0.08][v];
    k.tube([[0, -0.05, 0], [lean * 0.4, 0.5, 0.05], [lean, 1.0, -0.04], [lean * 1.3, 1.3, 0.02]], (t) => 0.11 * (1 - t * 0.55), "#5f3f28", { along: 10, around: 7 });
    k.tube([[lean * 0.6, 0.8, 0], [lean * 0.6 + 0.25, 1.05, 0.15], [lean * 0.6 + 0.38, 1.18, 0.2]], (t) => 0.04 * (1 - t * 0.5), "#5f3f28", { along: 6, around: 5 });
    const leaf = ["#2f6b3a", "#3a7a3f", "#2a5e36"][v];
    k.blob(0.48, leaf, { at: [lean * 1.2, 1.55, 0], smooth: true, rough: 0.25, seed: 3 + v, squash: [1.1, 0.8, 1.1] });
    k.blob(0.32, shade(leaf, 1.15), { at: [lean * 1.2 + 0.3, 1.35, 0.2], smooth: true, rough: 0.3, seed: 7 + v });
    k.blob(0.3, shade(leaf, 0.9), { at: [lean * 1.2 - 0.28, 1.4, -0.18], smooth: true, rough: 0.3, seed: 11 + v });
    return;
  }
  if (kind === "lamp") {
    k.lathe([[0.14, 0], [0.14, 0.05], [0.06, 0.1], [0.04, 1.7], [0, 1.7]], "#59636d", { seg: 10, finish: "sheen" });
    k.tube([[0, 1.6, 0], [0.05, 1.86, 0], [0.25, 1.92, 0], [0.38, 1.82, 0]], 0.025, "#59636d", { along: 10, around: 6, finish: "sheen" });
    k.lathe([[0, 0], [0.1, 0.02], [0.08, 0.1], [0, 0.12]], "#2a2f36", { at: [0.38, 1.7, 0], seg: 12, finish: "sheen" });
    k.sphere(0.07, "#ffd98a", { at: [0.38, 1.7, 0], finish: "glow", seg: [10, 8] });
    return;
  }
  if (kind === "mast") {
    // A moisture vaporator: a ribbed tower with fins near its top
    k.lathe([[0.2, 0], [0.2, 0.1], [0.14, 0.18], [0.1, 0.9], [0.13, 0.95], [0.08, 1.4], [0.11, 1.45], [0.06, 1.9], [0.08, 1.95], [0, 2.05]], "#d7d2c4", { seg: 14, finish: "sheen" });
    for (const y of [0.6, 1.2]) k.torus(0.12, 0.02, "#a8a294", { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: [5, 16], finish: "sheen" });
    for (let i = 0; i < 3; i++) k.box([0.3, 0.03, 0.05], "#d7d2c4", { at: [Math.cos(i * 2.1) * 0.12, 1.55, Math.sin(i * 2.1) * 0.12], rot: [0, -i * 2.1, 0], finish: "sheen" });
    return;
  }
  if (kind === "kiosk") {
    k.lathe([[0.22, 0], [0.22, 0.05], [0.1, 0.12], [0.09, 0.7], [0, 0.7]], "#2a2f36", { seg: 12, finish: "sheen" });
    k.box([0.5, 0.5, 0.1], C.black, { at: [0, 0.98, 0], round: 0.05, finish: "sheen" });
    k.box([0.42, 0.42, 0.01], C.glow, { at: [0, 0.98, 0.055], round: 0.02, finish: "glow" });
    return;
  }
  if (kind === "camera") {
    k.cyl(0.04, 2.4, "#59636d", { at: [0, 1.2, 0], top: 0.03, seg: 8, finish: "sheen" });
    k.capsule(0.1, 0.22, "#2a2f36", { at: [0, 2.3, 0.12], rot: [Math.PI / 2 - 0.35, 0, 0], finish: "sheen" });
    k.sphere(0.05, C.red, { at: [0, 2.26, 0.3], finish: "glow", seg: [8, 6] });
    return;
  }
  if (kind === "crate") {
    crate(k, [0, 0, 0], [0.6, 0.56, 0.6], [C.olive, C.steelDark, "#4f6b8a"][v]);
    return;
  }
  if (kind === "ice") {
    k.blob(0.42, "#cfe3ec", { at: [0, 0.28, 0], seed: 13 + v, rough: 0.35, finish: "sheen", squash: [1, 0.8, 1] });
    k.cone(0.14, 0.6, "#e6f4fa", { at: [0.24, 0.4, 0.1], rot: [0.1, 0, -0.2], seg: 5, finish: "glass" });
    return;
  }
  k.blob(0.4, C.rock, { at: [0, 0.25, 0], seed: 21 + v * 5, rough: 0.35, squash: [1.1, 0.75, 1] });
  k.blob(0.16, "#5f5c58", { at: [0.3, 0.06, 0.22], seed: 4 + v, rough: 0.35 });
}

// ---------------------------------------------------------------------------------------------
// Ships and speeders. A ship is the starship kit's (2026-11-09, tools/blender/build-ships.py, figures/ships.glb): a hull for each faction
// and starship size, built in metres with its bow to +x, and drawn at one scale every way, never stretched: at its real size where it
// stands among people (a berth, `perMetre` UNITS_PER_M), else fitted to the room it is given. Until the kit is in, the old hull built on
// 6 by 4 squares and stretched to its footprint. A speeder's front is +z.
// ---------------------------------------------------------------------------------------------

export type ShipLook = { size: string; role: string; status: string; owner?: string; name?: string; hull?: number; disabled?: boolean };
const IMPERIAL = /empire|imperial|first order|sith/i;

// The kit's ships and their sizes in metres (box: x0, y0, z0, x1, y1, z1; the bow is +x)
export type KitShip = { faction: string; size: string; role: string; box: number[]; length: number; beam: number; height: number; tris: number };
export const SHIP_KIT = (shipKitJson as { ships: Record<string, KitShip> }).ships;
// Whose make a ship is, by its owner: a faction's own yards (the Empire's Sienar and Kuat, the Rebels' Incom and Corellian warships, the Republic's,
// the Separatists' droid foundries, the Mandalorians', the Hutts' and the underworld's), else the freighter yards everyone else buys from
// (the same list names the faction of a ship's inside: shared/logic/starshipInterior.ts)
export type { ShipFaction };
export const shipFaction = shipFactionOf;
// The kit's hull for a ship: its faction's of its size (a shuttle's own where the faction has one), else the freighter yards' (shared/logic starshipInterior.ts,
// which the inside's planner reads too, so the inside is laid out in the hull that is drawn)
export const shipKitName = (ship: Pick<ShipLook, "size" | "role" | "owner">): string => kitNameOf(ship, (n) => !!SHIP_KIT[n]);
// A faction's paint, by region (tools/blender/build-ships.py): hull, panels, engine glow, glass, livery, gunmetal. A freighter's hull and stripe
// and a crime lord's colours vary by the ship's name.
type Paint = [string, string, string, string, string, string];
const SHIP_PAINT: Record<ShipFaction, Paint> = {
  imperial: ["#a3aab1", "#2b3036", "#bfe3ff", "#1a2633", "#5d6670", "#4a4f56"],
  rebel: ["#d9d4c7", "#8b8d8c", "#ff9a4d", "#1b2a38", "#b8473e", "#55595e"],
  republic: ["#dcdcd6", "#7c8188", "#9fd4ff", "#1b2a38", "#a3322b", "#50555b"],
  separatist: ["#a08a63", "#5c6672", "#8fc8ff", "#2a2a30", "#c0392b", "#4d4a45"],
  mandalorian: ["#5c6873", "#2e353c", "#e8f4ff", "#101418", "#36679e", "#3f444a"],
  criminal: ["#8a3d4f", "#4a2c37", "#ff7a5c", "#2a1f2a", "#c9a24a", "#5a5048"],
  civilian: ["#c7bfae", "#8f8a80", "#c8e6ff", "#1b2a38", "#b0623a", "#5d5a55"],
};
const SHIP_FINISH: Finish[] = ["sheen", "sheen", "glow", "glass", "sheen", "sheen"];
function shipPaint(faction: ShipFaction, name: string): Paint {
  const paint = [...SHIP_PAINT[faction]] as Paint;
  if (faction === "civilian") {
    paint[0] = pickOf(["#c7bfae", "#b9b1a0", "#a9b0b5", "#c2b8a3"], name);
    paint[4] = pickOf(["#b0623a", "#3f6d8f", "#7a8a3a", "#8f3f3f", "#c9a24a"], name, 1);
  }
  if (faction === "criminal") paint[0] = pickOf(["#8a3d4f", "#6b4a2b", "#4a3d5c"], name);
  return paint;
}
// (the hull texture is laid per metre of the kit's model, so its density is the scale it is drawn at, in a few steps: each is a baked copy)
const SHIP_GRAINS = [0.002, 0.006, 0.02, 0.06, 0.2, 0.7, 1.5];
const shipGrain = (s: number) => SHIP_GRAINS.reduce((best, g) => (Math.abs(Math.log(g / s)) < Math.abs(Math.log(best / s)) ? g : best), 0.7);
// A kit hull's engines: the lit faces of its glow that face aft, in the back third of the hull; else each round lit mouth facing aft among
// the windows (a ring ship's, whose engines are small against its rim); else its lit band bent round the stern (a freighter's); else the lit
// jets it lifts on, facing down (a cargo loader's), each blowing down and swept back. Found once for each hull.
const SHIP_NOZZLES = new WeakMap<THREE.BufferGeometry, { nozzles: Nozzle[]; style: ExhaustStyle }>();
const LIFT_JET: [number, number, number] = [-0.45 / Math.hypot(0.45, 1), -1 / Math.hypot(0.45, 1), 0];
function shipNozzles(glow: THREE.BufferGeometry): { nozzles: Nozzle[]; style: ExhaustStyle } {
  let out = SHIP_NOZZLES.get(glow);
  if (!out) {
    // (a plume a little longer than a speeder's, to be seen across a fight; a band's many and shorter, side by side in one sheet; a lift
    // jet's short and soft)
    let nozzles = nozzlesOf([glow], 0, { rear: 0.35 }).map((n) => ({ ...n, len: n.r * 11 }));
    let style: ExhaustStyle = "ion";
    if (!nozzles.length) nozzles = nozzlesOf([glow], 0, { rear: 0.35, discs: true }).map((n) => ({ ...n, len: n.r * 11 }));
    // (a band reaches round the stern to the flanks: all of it)
    if (!nozzles.length) {
      nozzles = nozzlesOf([glow], 0, { bent: true, most: 20 }).map((n) => ({ ...n, len: n.r * 6 }));
      style = "band";
    }
    if (!nozzles.length) {
      nozzles = nozzlesOf([glow], 1, { discs: true }).map((n) => ({ ...n, dir: LIFT_JET, len: n.r * 7 }));
      style = "repulsor";
    }
    out = { nozzles, style };
    SHIP_NOZZLES.set(glow, out);
  }
  return out;
}
// A kit hull drawn `s` units to the metre, the middle of its plan at the origin and its foot on the floor. With `thrust` (0 idle, 1 full, more
// on a boost: a number or a ref read each frame) its engines burn, a plume from each in its faction's engine glow.
function KitHull({ ship, name, s, thrust }: { ship: ShipLook; name: string; s: number; thrust?: number | { current: number } }) {
  useShipParts();
  const piece = shipParts()?.[name];
  const kit = SHIP_KIT[name];
  const glow = piece?.part[2];
  const { nozzles, style } = useMemo(() => (glow ? shipNozzles(glow) : { nozzles: [], style: "ion" as const }), [glow]);
  if (!piece || !kit) return null;
  const faction = kit.faction as ShipFaction;
  const wrecked = ship.status === "wrecked";
  const paint = shipPaint(faction, ship.name ?? ship.role);
  const [x0, y0, z0, x1, , z1] = kit.box;
  const at: [number, number, number] = [(-(x0 + x1) / 2) * s, -y0 * s, (-(z0 + z1) / 2) * s];
  return (
    <>
      <Model
        id={`shipkit:${name}:${paint.join("")}:${wrecked ? 1 : 0}`}
        position={at}
        scale={s}
        build={(k) => {
          for (const [region, g] of Object.entries(piece.part)) {
            const r = Number(region);
            const colour = wrecked ? (r === 2 ? "#2b2926" : shade(paint[r] ?? paint[0], 0.45)) : paint[r] ?? paint[0];
            k.add(g.clone(), colour, { finish: wrecked && (r === 2 || r === 3) ? "matte" : SHIP_FINISH[r] ?? "sheen" });
          }
        }}
        wear={{ ...hullWear(ship, faction !== "civilian" && faction !== "criminal"), grain: shipGrain(s) }}
      />
      {thrust !== undefined && !wrecked && nozzles.length > 0 && (
        <group position={at} scale={s}>
          <Exhaust nozzles={nozzles} color={paint[2]} style={style} power={thrust} />
        </group>
      )}
    </>
  );
}

export function shipClass(ship: Pick<ShipLook, "size" | "role">): "fighter" | "shuttle" | "freighter" | "capital" {
  const role = `${ship.role} ${ship.size}`.toLowerCase();
  if (/fighter|interceptor|skiff|tiny|bomber/.test(role)) return "fighter";
  if (/shuttle|transport|courier|small/.test(role)) return "shuttle";
  if (/freighter|hauler|smuggl|medium/.test(role)) return "freighter";
  return "capital";
}

// A ship in the frame of 6 by 4 squares about the origin (the kit's hull fitted into it whole, at one scale)
export function ShipBody({ ship, grain }: { ship: ShipLook; grain?: number }) {
  useShipParts();
  const name = shipKitName(ship);
  const kit = SHIP_KIT[name];
  if (kit && shipParts()?.[name]) return <KitHull ship={ship} name={name} s={Math.min(6 / kit.length, 4 / kit.beam)} />;
  return <OldShipBody ship={ship} grain={grain} />;
}
function OldShipBody({ ship, grain }: { ship: ShipLook; grain?: number }) {
  const kind = shipClass(ship);
  const imperial = IMPERIAL.test(ship.owner ?? "");
  const wrecked = ship.status === "wrecked";
  const tone = kind === "freighter" && !imperial ? pickOf(["#b9b1a0", "#a9b0b5", "#c2b8a3"], ship.name ?? ship.role) : "";
  return <Model id={`ship:${kind}:${imperial ? "imp" : "std"}:${wrecked ? 1 : 0}:${tone}`} build={(k) => buildShip(k, kind, imperial, wrecked, tone)} wear={{ ...hullWear(ship, imperial), grain }} />;
}

// A hull turned round the x axis: points are [radius, x] from stern to bow
function hullAlongX(k: Kit, profile: [number, number][], color: string, o: PartOptions & { seg?: number } = {}) {
  const [x, y, z] = o.at ?? [0, 0, 0];
  k.group([x, y, z], o.rot, o.scale, () => k.lathe(profile, color, { rot: [0, 0, -Math.PI / 2], seg: o.seg ?? 18, finish: o.finish ?? "sheen" }));
}

function buildShip(k: Kit, kind: string, imperial: boolean, wrecked: boolean, tone: string) {
  const hull = wrecked ? "#5a554f" : imperial ? "#8d949b" : tone || "#c3c8cc";
  const dark = wrecked ? "#3a3733" : imperial ? "#2f343a" : "#59636d";
  const accent = wrecked ? "#4a2a26" : imperial ? "#3a4048" : "#b8473e";
  const lit = wrecked ? "matte" : "glow";
  const flame = wrecked ? "#2b2926" : C.glow;
  const glass: Finish = wrecked ? "matte" : "glass";
  const struts = () => {
    if (wrecked) return;
    for (const [x, z] of [[-1.4, -0.9], [-1.4, 0.9], [1.4, 0]]) {
      k.cyl(0.05, 0.42, "#2b2f36", { at: [x, 0.21, z], seg: 6, finish: "sheen" });
      k.cyl(0.12, 0.04, "#2b2f36", { at: [x, 0.02, z], seg: 10 });
    }
  };
  if (kind === "fighter" && imperial) {
    // A ball cockpit between two six-sided wings
    const y = 1.35;
    k.sphere(0.62, hull, { at: [0, y, 0], seg: [20, 14], finish: "sheen" });
    k.torus(0.3, 0.05, dark, { at: [0.55, y, 0], rot: [0, Math.PI / 2, 0], seg: [8, 20], finish: "sheen" });
    k.cyl(0.27, 0.06, "#1b2a38", { at: [0.57, y, 0], rot: [0, 0, Math.PI / 2], seg: 16, finish: glass });
    for (let i = 0; i < 8; i++) k.box([0.02, 0.5, 0.03], dark, { at: [0.6, y, 0], rot: [i * 0.785, 0, 0] });
    k.pair((s) => {
      k.cyl(0.16, 1.0, dark, { at: [0, y, s * 0.95], rot: [Math.PI / 2, 0, 0], top: 0.1, seg: 12, finish: "sheen" });
      const hex = new THREE.Shape();
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const [px, py] = [Math.cos(a) * 1.15, Math.sin(a) * 1.25];
        if (i) hex.lineTo(px, py);
        else hex.moveTo(px, py);
      }
      k.extrude(hex, 0.08, "#24292f", { at: [0, y, s * 1.45 - 0.04], bevel: 0.02, finish: "sheen" });
      for (let i = 0; i < 3; i++) k.box([2.2, 0.05, 0.12], dark, { at: [0, y, s * 1.45], rot: [0, 0, (i * Math.PI) / 3 + Math.PI / 2], finish: "sheen" });
    });
    k.pair((s) => k.cyl(0.06, 0.3, "#2b2f36", { at: [-0.1, 0.15, s * 1.45], seg: 6 }));
    return;
  }
  if (kind === "fighter") {
    // A long tapering fuselage, four wings in an X with cannon at their tips, engines at the roots
    hullAlongX(k, [[0, 0], [0.3, 0], [0.36, 0.4], [0.34, 1.6], [0.28, 2.6], [0.16, 3.7], [0.06, 4.3], [0, 4.35]], hull, { at: [-2.1, 0.8, 0] });
    k.box([1.4, 0.06, 0.36], accent, { at: [0.6, 0.98, 0], round: 0.02 });
    k.capsule(0.2, 0.6, "#1b2a38", { at: [0.55, 1.08, 0], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.9], finish: glass });
    k.sphere(0.14, "#3b6fb5", { at: [-0.25, 1.1, 0], half: true, finish: "sheen" });
    for (const [side, up] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      k.group([-1.1, 0.8, 0], [side * up * 0.22, 0, 0], undefined, () => {
        const wing = new THREE.Shape();
        wing.moveTo(0.6, 0.25);
        wing.lineTo(-0.7, 0.25);
        wing.lineTo(-0.4, 2.0);
        wing.lineTo(0.3, 2.0);
        wing.lineTo(0.6, 0.25);
        k.extrude(wing, 0.05, hull, { at: [0, up * 0.0, 0], rot: [side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0], bevel: 0.015, finish: "sheen" });
        k.box([0.5, 0.055, 0.12], accent, { at: [-0.1, 0, side * 1.2] });
        k.cyl(0.035, 1.9, dark, { at: [0.6, 0, side * 2.0], rot: [0, 0, Math.PI / 2], seg: 6, finish: "sheen" });
        k.cyl(0.06, 0.3, dark, { at: [-0.3, 0, side * 2.0], rot: [0, 0, Math.PI / 2], seg: 8, finish: "sheen" });
        hullAlongX(k, [[0, 0], [0.13, 0], [0.15, 0.1], [0.15, 0.9], [0.1, 1.05], [0, 1.08]], dark, { at: [-0.9, up * 0.0, side * 0.42] });
        k.cyl(0.11, 0.02, flame, { at: [-0.91, 0, side * 0.42], rot: [0, 0, Math.PI / 2], seg: 12, finish: lit });
      });
    }
    return;
  }
  if (kind === "shuttle" && imperial) {
    // A cockpit at the bow, a tall fin and two wings folded up to land
    struts();
    hullAlongX(k, [[0, 0], [0.55, 0], [0.62, 0.3], [0.62, 2.2], [0.5, 2.9], [0.3, 3.3], [0, 3.45]], hull, { at: [-1.9, 1.0, 0], scale: [1, 1, 0.8], seg: 8 });
    k.box([0.6, 0.3, 0.7], "#1b2a38", { at: [1.35, 1.12, 0], round: 0.1, finish: glass });
    const fin = new THREE.Shape();
    fin.moveTo(-1.4, 0);
    fin.lineTo(0.3, 0);
    fin.lineTo(-0.2, 2.2);
    fin.lineTo(-0.9, 2.2);
    fin.lineTo(-1.4, 0);
    k.extrude(fin, 0.07, hull, { at: [0, 1.5, -0.035], bevel: 0.02, finish: "sheen" });
    k.pair((s) => {
      k.group([-0.5, 1.15, s * 0.5], [s * -1.05, 0, 0], undefined, () => {
        const wing = new THREE.Shape();
        wing.moveTo(-1.0, 0);
        wing.lineTo(0.5, 0);
        wing.lineTo(0.1, 1.7);
        wing.lineTo(-0.6, 1.7);
        wing.lineTo(-1.0, 0);
        k.extrude(wing, 0.06, hull, { rot: [s > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0], bevel: 0.02, finish: "sheen" });
      });
    });
    k.pair((s) => k.cyl(0.12, 0.05, flame, { at: [-1.92, 1.0, s * 0.25], rot: [0, 0, Math.PI / 2], seg: 12, finish: lit }));
    return;
  }
  if (kind === "shuttle") {
    // A rounded wedge of a hull seen side on, a canopy at the bow and engines aft
    struts();
    const side = new THREE.Shape();
    side.moveTo(-2.1, 0.45);
    side.lineTo(1.2, 0.45);
    side.quadraticCurveTo(2.5, 0.5, 2.6, 0.95);
    side.quadraticCurveTo(2.2, 1.25, 1.2, 1.5);
    side.lineTo(-1.6, 1.55);
    side.quadraticCurveTo(-2.1, 1.5, -2.1, 1.1);
    side.lineTo(-2.1, 0.45);
    k.extrude(side, 1.3, hull, { at: [0, 0, -0.65], bevel: 0.12, finish: "sheen" });
    k.box([3.2, 0.08, 1.56], accent, { at: [-0.3, 1.0, 0] });
    k.capsule(0.28, 0.5, "#1b2a38", { at: [1.75, 1.18, 0], rot: [0, 0, Math.PI / 2 - 0.35], scale: [1, 1, 1.6], finish: glass });
    k.pair((s) => {
      hullAlongX(k, [[0, 0], [0.26, 0], [0.3, 0.15], [0.3, 1.2], [0.2, 1.45], [0, 1.5]], dark, { at: [-2.3, 0.95, s * 0.95] });
      k.cyl(0.24, 0.02, flame, { at: [-2.31, 0.95, s * 0.95], rot: [0, 0, Math.PI / 2], seg: 14, finish: lit });
      k.box([1.6, 0.06, 0.9], dark, { at: [-0.6, 0.95, s * 1.15], rot: [s * 0.15, 0, 0], round: 0.02, finish: "sheen" });
    });
    return;
  }
  if (kind === "freighter") {
    // A saucer with forward mandibles, a cockpit tube out to starboard, a dish and a band of
    // engine light round its stern
    struts();
    const R = 1.85;
    k.lathe([[0, 0.55], [R * 0.9, 0.55], [R, 0.7], [R, 0.85], [R * 0.82, 1.05], [R * 0.45, 1.18], [R * 0.3, 1.32], [0, 1.34]], hull, { at: [-0.5, 0, 0], seg: 36, finish: "sheen" });
    k.torus(R * 0.62, 0.05, dark, { at: [-0.5, 1.1, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 36], finish: "sheen" });
    k.torus(R + 0.005, 0.09, flame, { at: [-0.5, 0.78, 0], rot: [Math.PI / 2, 0, Math.PI * 0.725], arc: Math.PI * 0.55, seg: [6, 24], finish: lit, scale: [1, 1, 0.6] });
    k.pair((s) => {
      const prong = roundedRect(1.7, 0.6, [0, 0.25, 0.25, 0], 0, -0.3);
      k.extrude(prong, 0.3, hull, { at: [1.0, 1.0, s * 0.5], rot: [Math.PI / 2, 0, 0], bevel: 0.05, finish: "sheen" });
    });
    k.tube([[0.3, 0.9, 1.1], [0.9, 0.92, 1.6], [1.4, 0.92, 1.85]], 0.26, hull, { along: 10, around: 12, finish: "sheen" });
    k.sphere(0.28, "#1b2a38", { at: [1.45, 0.94, 1.87], seg: [14, 10], finish: glass });
    k.sphere(0.36, "#7b8794", { at: [-0.2, 1.5, -1.0], rot: [0, 0, -0.9], theta: [0, 1.1], seg: [16, 6], finish: "cloth" });
    k.cyl(0.03, 0.3, dark, { at: [-0.2, 1.38, -1.0], seg: 6 });
    k.cyl(0.22, 0.12, dark, { at: [-0.4, 1.38, 0], seg: 16, finish: "sheen" });
    k.pair((s) => k.cyl(0.03, 0.5, dark, { at: [-0.15, 1.46, s * 0.07], rot: [0, 0, Math.PI / 2], seg: 6 }));
    return;
  }
  if (imperial) {
    // A wedge of a warship with its tower astern
    struts();
    const wedge = new THREE.Shape();
    wedge.moveTo(2.9, 0);
    wedge.lineTo(-2.4, 1.75);
    wedge.lineTo(-2.6, 0);
    wedge.lineTo(-2.4, -1.75);
    wedge.lineTo(2.9, 0);
    k.extrude(wedge, 0.5, hull, { at: [0, 0.65, 0], rot: [-Math.PI / 2, 0, 0], bevel: 0.08, finish: "sheen" });
    const upper = new THREE.Shape();
    upper.moveTo(2.2, 0);
    upper.lineTo(-2.1, 1.2);
    upper.lineTo(-2.2, -1.2);
    upper.lineTo(2.2, 0);
    k.extrude(upper, 0.3, shade(hull, 0.92), { at: [0, 1.15, 0], rot: [-Math.PI / 2, 0, 0], bevel: 0.06, finish: "sheen" });
    k.box([0.7, 0.5, 0.5], hull, { at: [-1.6, 1.75, 0], round: 0.08, finish: "sheen" });
    k.box([0.3, 0.12, 1.1], dark, { at: [-1.6, 2.05, 0], round: 0.04 });
    k.pair((s) => k.sphere(0.13, hull, { at: [-1.6, 2.18, s * 0.42], seg: [10, 8], finish: "sheen" }));
    for (const z of [-0.6, 0, 0.6]) k.cyl(0.24, 0.04, flame, { at: [-2.65, 0.95, z], rot: [0, 0, Math.PI / 2], seg: 14, finish: lit });
    return;
  }
  // A corvette: a hammerhead bow, a slim neck and a block of engines astern
  struts();
  k.box([1.0, 0.9, 2.4], hull, { at: [2.3, 1.0, 0], round: 0.3, finish: "sheen" });
  hullAlongX(k, [[0.42, 0], [0.42, 0.2], [0.34, 1.0], [0.3, 2.6], [0.36, 3.0], [0.36, 3.2]], hull, { at: [-1.2, 1.0, 0] });
  k.box([1.8, 1.3, 2.6], dark, { at: [-1.9, 1.0, 0], round: 0.25, finish: "sheen" });
  k.box([2.6, 0.02, 0.3], accent, { at: [0.6, 1.31, 0] });
  for (let i = 0; i < 8; i++) {
    const [y, z] = [0.68 + (i % 2) * 0.62, -0.95 + Math.floor(i / 2) * 0.63];
    hullAlongX(k, [[0, 0], [0.2, 0], [0.24, 0.12], [0.24, 0.3], [0.3, 0.4]], dark, { at: [-3.1, y, z], seg: 12 });
    k.cyl(0.2, 0.02, flame, { at: [-3.11, y, z], rot: [0, 0, Math.PI / 2], seg: 12, finish: lit });
  }
  k.box([0.06, 0.24, 1.2], "#1b2a38", { at: [2.82, 1.12, 0], finish: glass });
}

// A ship on the floor of a w by h place (squares) with the bow to +x, in the middle of it; `ceiling` (squares) is the roof it stands under.
// The kit's hull is drawn at `perMetre` units to the metre (a berth: UNITS_PER_M, its real size among the people) unless that would not fit the
// place or the roof, and then at the largest scale that does; without `perMetre`, it fills the place. The old hull (until the kit is in) is
// built on 6 by 4 squares and stretched to the place.
const HULL_HEIGHT = 2.4;
// (the old hull's wear is laid in model units and the hull is stretched to its footprint, so the density is raised by the stretch, in a few
// steps: each step is another baked copy of the hull)
const GRAINS = [1, 1.5, 2.5, 4, 6, 9];
const grainFor = (stretch: number) => GRAINS.reduce((best, g) => (Math.abs(Math.log(g / stretch)) < Math.abs(Math.log(best / stretch)) ? g : best), 1);
// The scale (units to the metre) a kit hull is drawn at in a w by h place under a ceiling
export function shipScale(kit: Pick<KitShip, "length" | "beam" | "height">, w: number, h: number, ceiling?: number, perMetre?: number): number {
  const fit = Math.min(w / kit.length, h / kit.beam, ceiling ? ceiling / kit.height : Infinity);
  return perMetre ? Math.min(perMetre, fit) : fit;
}
// (`thrust`: a ship in flight, its engines burning: KitHull)
export function ShipModel({ ship, w, h, ceiling, perMetre, thrust }: { ship: ShipLook; w: number; h: number; ceiling?: number; perMetre?: number; thrust?: number | { current: number } }) {
  useShipParts();
  const wrecked = ship.status === "wrecked";
  const name = shipKitName(ship);
  const kit = SHIP_KIT[name];
  if (kit && shipParts()?.[name]) {
    return (
      <group position={[w / 2, 0, h / 2]} rotation={wrecked ? [0.12, 0, 0.16] : undefined}>
        <KitHull ship={ship} name={name} s={shipScale(kit, w, h, ceiling, perMetre)} thrust={thrust} />
      </group>
    );
  }
  return (
    <group position={[w / 2, 0, h / 2]} scale={[w / 6, Math.min(w / 6, h / 4, ceiling ? ceiling / HULL_HEIGHT : Infinity), h / 4]} rotation={wrecked ? [0.12, 0, 0.16] : undefined}>
      <OldShipBody ship={ship} grain={grainFor(Math.sqrt((w / 6) * (h / 4)))} />
    </group>
  );
}

// ---------------------------------------------------------------------------------------------
// A ship's inside drawn to match its outside (2026-11-15, the user: a ship's inside must match its outside). The rooms are a building's
// (type "starship", LocalMap); round them, the hull's skin on every deck from the kit's measured outline (shared/art/shipHulls.json, the
// HullPlan of shared/logic starshipInterior.ts), and in them the maker's doors, glass with a view out, the boarding ramp, the wall screen,
// a parked starfighter and the turbolift. Nothing here changes what can be walked or used: the rooms and their assets are the planner's.
// ---------------------------------------------------------------------------------------------

// The maker a ship's `kit:` tag names, if it is one
export const shipMakeOf = (kit?: string): ShipFaction | undefined => ((FACTIONS as string[]).includes(kit ?? "") ? (kit as ShipFaction) : undefined);
const SHIP_HULLS: Record<string, HullPlan> = (shipHullsJson as unknown as Partial<HullFile>).hulls ?? {};
export const hullPlanOf = (name?: string): HullPlan | undefined => (name ? SHIP_HULLS[name] : undefined);

// Nothing in it takes a tap or a shot (the hull's skin, the lift's glass): the floor and the pieces under it keep theirs
function Untappable({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    group.current?.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.raycast = () => {}; });
  });
  return <group ref={group}>{children}</group>;
}

// The hull's skin round the decks: for each deck up to the one the party is on (`upTo`, a map level; `levelH` the height of one), a plate
// under the squares inside the hull and a rim just outside them, in the maker's paint, with the engines' glow at their marks. The rooms stand
// on the plate, so a round hull's rooms are seen inside a disc, a dagger's in its taper. One baked model (a draw for each finish), no lights.
const HULL_GAP = 0.1; // (between the outline and the skin: a room's wall stands 0.08 out of its squares)
const HULL_SKIN = 0.3;
const HULL_RIM = 0.7; // (above the deck: low enough to see over from the map's view)
const HULL_PLATE = 0.3;
type Span = [number, number, number, number]; // x0, z0, x1, z1
function hullSkin(deck: Pick<HullDeck, "rows">, L: number, B: number): { plate: Span[]; rim: Span[] } {
  const inside = (x: number, y: number) => insideHull(deck, x, y);
  const [g, T] = [HULL_GAP, HULL_SKIN];
  const rim: Span[] = [];
  // the edges between a square inside and one outside, along x (north and south) and along y (west and east), each a strip of skin; a strip is
  // carried round a corner that turns outward and stopped short of one that turns in
  for (let y = 0; y < B; y++) {
    for (const d of [-1, 1]) {
      for (let x = 0; x < L; ) {
        if (!(inside(x, y) && !inside(x, y + d))) { x++; continue; }
        const a = x;
        while (x < L && inside(x, y) && !inside(x, y + d)) x++;
        const x0 = inside(a - 1, y + d) ? a + g : a - g - T;
        const x1 = inside(x, y + d) ? x - g : x + g + T;
        rim.push(d > 0 ? [x0, y + 1 + g, x1, y + 1 + g + T] : [x0, y - g - T, x1, y - g]);
      }
    }
  }
  for (let x = 0; x < L; x++) {
    for (const d of [-1, 1]) {
      for (let y = 0; y < B; ) {
        if (!(inside(x, y) && !inside(x + d, y))) { y++; continue; }
        const a = y;
        while (y < B && inside(x, y) && !inside(x + d, y)) y++;
        const z0 = inside(x + d, a - 1) ? a + g : a - g - T;
        const z1 = inside(x + d, y) ? y - g : y + g + T;
        rim.push(d > 0 ? [x + 1 + g, z0, x + 1 + g + T, z1] : [x - g - T, z0, x - g, z1]);
      }
    }
  }
  // the plate: each row's runs, a run that goes on unchanged in the next rows merged with them
  const plate: Span[] = [];
  let open = new Map<string, Span>();
  for (let y = 0; y <= B; y++) {
    const runs = deck.rows[y] ?? [];
    const next = new Map<string, Span>();
    for (let i = 0; y < B && i + 1 < runs.length; i += 2) {
      const key = `${runs[i]},${runs[i + 1]}`;
      const was = open.get(key);
      if (was) { was[3] = y + 1; next.set(key, was); open.delete(key); } else next.set(key, [runs[i], y, runs[i + 1], y + 1]);
    }
    plate.push(...open.values());
    open = next;
  }
  return { plate, rim };
}
export function HullOutline({ name, make, upTo, levelH, dropped = [] }: { name?: string; make?: ShipFaction; upTo: number; levelH: number; dropped?: number[] }) {
  const hull = hullPlanOf(name);
  if (!hull || !hull.decks?.length) return null;
  const paint = shipPaint(make ?? (SHIP_KIT[name!]?.faction as ShipFaction | undefined) ?? "civilian", name!);
  // (a deck the plan left out is not drawn: shared/logic boardShip tags it `dropped:`)
  const decks = hull.decks.filter((d) => d.level <= upTo && !dropped.includes(d.level));
  if (!decks.length) return null;
  return (
    <Untappable>
      <Model
        id={`hulloutline:${name}:${upTo}:${dropped.join(",")}:${paint.join("")}`}
        shadow={false}
        build={(k) => {
          for (const deck of decks) {
            const floor = deck.level * levelH - 0.012;
            const { plate, rim } = hullSkin(deck, hull.L, hull.B);
            for (const [x0, z0, x1, z1] of plate) k.box([x1 - x0, HULL_PLATE, z1 - z0], shade(paint[1], 0.55), { at: [(x0 + x1) / 2, floor - HULL_PLATE / 2, (z0 + z1) / 2], finish: "sheen" });
            for (const [x0, z0, x1, z1] of rim) {
              const high = HULL_RIM + HULL_PLATE;
              k.box([x1 - x0, high, z1 - z0], paint[0], { at: [(x0 + x1) / 2, floor - HULL_PLATE + high / 2, (z0 + z1) / 2], finish: "sheen" });
              k.box([x1 - x0 + 0.02, 0.07, z1 - z0 + 0.02], paint[4], { at: [(x0 + x1) / 2, floor + HULL_RIM - 0.06, (z0 + z1) / 2], finish: "sheen" });
            }
            // (the engines' exhausts: a glow on the skin behind their squares, on the deck they are on)
            for (const e of hull.engines ?? []) {
              if (e.deck !== hull.decks.indexOf(deck)) continue;
              const [dx, dz] = e.side === "n" ? [0, -1] : e.side === "s" ? [0, 1] : e.side === "e" ? [1, 0] : [-1, 0];
              const out = HULL_GAP + HULL_SKIN + 0.03;
              k.box(dx ? [0.06, 0.4, 0.8] : [0.8, 0.4, 0.06], paint[2], { at: [e.x + 0.5 + dx * (0.5 + out), floor + 0.35, e.y + 0.5 + dz * (0.5 + out)], finish: "glow" });
            }
          }
        }}
      />
    </Untappable>
  );
}

// The view out of a ship's glass: a starfield (and, out of a wide viewport, a planet's limb under it) drawn once on a canvas, unlit, on a pane
// just beyond the wall's outer face, the size of the hole (`outline`, models openingOutline); `out` is the way out along the doorway's z
const VIEWS: Partial<Record<"wide" | "port", THREE.CanvasTexture>> = {};
function viewTexture(wide: boolean): THREE.CanvasTexture | undefined {
  const key = wide ? "wide" : "port";
  if (VIEWS[key] || typeof document === "undefined") return VIEWS[key];
  const c = document.createElement("canvas");
  [c.width, c.height] = wide ? [512, 384] : [256, 256];
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, "#02040a");
  sky.addColorStop(1, "#070b18");
  g.fillStyle = sky;
  g.fillRect(0, 0, c.width, c.height);
  // (a faint nebula, then the stars: the same every time, from a fixed sequence)
  const neb = g.createRadialGradient(c.width * 0.7, c.height * 0.3, 0, c.width * 0.7, c.height * 0.3, c.width * 0.45);
  neb.addColorStop(0, "rgba(110,70,160,0.28)");
  neb.addColorStop(1, "rgba(110,70,160,0)");
  g.fillStyle = neb;
  g.fillRect(0, 0, c.width, c.height);
  let s = wide ? 7 : 3;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < (wide ? 420 : 160); i++) {
    const r = rand() < 0.93 ? 0.6 + rand() * 0.6 : 1.3 + rand();
    g.fillStyle = `rgba(${220 + rand() * 35},${225 + rand() * 30},255,${0.45 + rand() * 0.55})`;
    g.beginPath();
    g.arc(rand() * c.width, rand() * c.height, r, 0, Math.PI * 2);
    g.fill();
  }
  if (wide) {
    // a planet's limb along the foot of the glass, its air a thin bright rim
    const [px, py, pr] = [c.width * 0.42, c.height * 2.35, c.height * 1.75];
    const body = g.createRadialGradient(px - pr * 0.3, py - pr * 0.6, pr * 0.2, px, py, pr);
    body.addColorStop(0, "#3d78a8");
    body.addColorStop(0.85, "#1d3d5c");
    body.addColorStop(1, "#0d1c2c");
    g.fillStyle = body;
    g.beginPath();
    g.arc(px, py, pr, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(150,210,255,0.75)";
    g.lineWidth = 3;
    g.beginPath();
    g.arc(px, py, pr + 1.5, Math.PI * 1.1, Math.PI * 1.9);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (VIEWS[key] = t);
}
const VIEW_MATERIALS: Partial<Record<"wide" | "port", THREE.MeshBasicMaterial>> = {};
function viewMaterial(wide: boolean): THREE.MeshBasicMaterial {
  const key = wide ? "wide" : "port";
  return (VIEW_MATERIALS[key] ??= new THREE.MeshBasicMaterial({ map: viewTexture(wide) ?? null, color: "#ffffff" }));
}
export function ShipViewOut({ outline, out, wide }: { outline: [number, number][]; out: 1 | -1; wide: boolean }) {
  const xs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return (
    <mesh position={[(x0 + x1) / 2, (y0 + y1) / 2, out * (WINDOW_REACH + 0.02)]} rotation={[0, out > 0 ? Math.PI : 0, 0]} material={viewMaterial(wide)} raycast={() => {}}>
      <planeGeometry args={[x1 - x0 + 0.08, y1 - y0 + 0.08]} />
    </mesh>
  );
}

// A ship's doorway in its maker's shape (the opening a walker passes is the same square: only the frame and the leaves differ): the Empire's
// chamfered trapezoid of two leaves, the Rebels' round-topped pressure hatch, the Republic's rounded pair with its red band, the Separatists'
// tall narrow point, the Mandalorians' T-slot, the underworld's gilded arch, the freighter yards' rounded hatch in its pressure ring.
// The leaves slide into the wall (DOOR_OPEN_SECONDS); `color` is the way's lamp over it (locked, open, ...), as Opening's
const DOOR_GAP = { w: DOOR_W - 0.2, h: DOOR_H - 0.1 };
function shipDoorShape(make: ShipFaction): THREE.Shape {
  const { w, h } = DOOR_GAP;
  const poly = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  switch (make) {
    case "imperial": return poly([[-w / 2, 0], [w / 2, 0], [w / 2, h - 0.34], [w / 2 - 0.18, h], [-w / 2 + 0.18, h], [-w / 2, h - 0.34]]);
    case "rebel": return roundedRect(w, h, [0.12, 0.12, w / 2, w / 2], -w / 2, 0);
    case "republic": return roundedRect(w, h, [0.06, 0.06, 0.22, 0.22], -w / 2, 0);
    case "separatist": return poly([[-0.3, 0], [0.3, 0], [0.3, h - 0.34], [0, h], [-0.3, h - 0.34]]);
    case "mandalorian": return poly([[-0.24, 0], [0.24, 0], [0.24, h - 0.46], [w / 2, h - 0.34], [w / 2, h - 0.1], [w / 2 - 0.1, h], [-w / 2 + 0.1, h], [-w / 2, h - 0.1], [-w / 2, h - 0.34], [-0.24, h - 0.46]]);
    case "criminal": return archShape(w, h);
    default: return roundedRect(w, h, [0.04, 0.04, 0.16, 0.16], -w / 2, 0);
  }
}
// The part of an outline on one side of x = 0 (`side` -1 the left, 1 the right): a leaf of a pair
function halfOf(pts: THREE.Vector2[], side: 1 | -1): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [p, q] = [pts[i], pts[(i + 1) % pts.length]];
    const [pin, qin] = [p.x * side >= 0, q.x * side >= 0];
    if (pin) out.push(p);
    if (pin !== qin) { const t = p.x / (p.x - q.x); out.push(new THREE.Vector2(0, p.y + (q.y - p.y) * t)); }
  }
  return out;
}
const PAIRED: Record<ShipFaction, boolean> = { imperial: true, rebel: false, republic: true, separatist: true, mandalorian: true, criminal: true, civilian: false };
export function ShipDoor({ make, open, color }: { make: ShipFaction; open: boolean; color: string }) {
  const paint = SHIP_PAINT[make];
  const pair = PAIRED[make];
  const leaves = useRef<(THREE.Group | null)[]>([]);
  const t = useRef(0);
  useFrame((_, dt) => {
    const target = open ? 1 : 0;
    t.current += Math.sign(target - t.current) * Math.min(Math.abs(target - t.current), dt / DOOR_OPEN_SECONDS);
    const e = t.current * t.current * (3 - 2 * t.current);
    leaves.current.forEach((g, i) => { if (g) g.position.x = (pair ? (i ? 1 : -1) * (DOOR_GAP.w / 2 + 0.04) : -(DOOR_GAP.w + 0.06)) * e; });
  });
  const points = useMemo(() => {
    const p = shipDoorShape(make).getPoints(10);
    return p.length > 1 && p[0].distanceTo(p[p.length - 1]) < 1e-6 ? p.slice(0, -1) : p;
  }, [make]);
  const sides: (1 | -1 | 0)[] = pair ? [-1, 1] : [0];
  return (
    <>
      <Model
        id={`shipdoor:frame:${make}:${color}`}
        build={(k) => {
          const outer = roundedRect(DOOR_W + 0.24, DOOR_H + 0.2, [0, 0, 0.14, 0.14], -(DOOR_W + 0.24) / 2, 0);
          outer.holes.push(shipDoorShape(make));
          k.extrude(outer, 0.3, paint[1], { at: [0, 0, -0.15], bevel: 0.02, finish: "sheen" });
          // the maker's trim on both faces
          for (const z of [0.15, -0.17]) {
            if (make === "criminal") {
              const ring = archShape(DOOR_GAP.w + 0.16, DOOR_GAP.h + 0.08);
              ring.holes.push(archShape(DOOR_GAP.w, DOOR_GAP.h));
              k.extrude(ring, 0.02, C.gold, { at: [0, 0, z], finish: "sheen" });
              k.sphere(0.05, C.gold, { at: [0, DOOR_GAP.h + 0.12, z + 0.01], seg: [8, 6], finish: "sheen" });
            } else if (make === "civilian") {
              k.torus(0.72, 0.03, paint[5], { at: [0, 0.74, z + 0.01], seg: [6, 32], finish: "sheen" });
            } else if (make === "imperial") {
              k.box([0.5, 0.04, 0.02], paint[2], { at: [0, DOOR_GAP.h + 0.08, z], finish: "glow" });
            } else if (make === "separatist") {
              for (const s of [-1, 1]) k.box([0.03, 0.9, 0.02], paint[4], { at: [s * 0.4, 0.55, z], finish: "sheen" });
            } else if (make === "mandalorian") {
              k.box([DOOR_W + 0.1, 0.05, 0.02], paint[4], { at: [0, DOOR_GAP.h + 0.1, z], finish: "sheen" });
            } else if (make === "rebel") {
              k.torus(DOOR_GAP.w / 2 + 0.06, 0.03, paint[4], { at: [0, DOOR_GAP.h - DOOR_GAP.w / 2, z + 0.01], arc: Math.PI, seg: [6, 18], finish: "sheen" });
            }
          }
          k.box([0.3, 0.06, 0.32], color, { at: [0, DOOR_H + 0.08, 0], round: 0.025, finish: "glow" });
        }}
      />
      {sides.map((side, i) => (
        <group key={side} ref={(g) => { leaves.current[i] = g; }}>
          <Model
            id={`shipdoor:leaf:${make}:${side}`}
            build={(k) => {
              const shape = new THREE.Shape(side ? halfOf(points, side) : points);
              const leaf = make === "imperial" || make === "mandalorian" ? paint[5] : paint[0];
              k.extrude(shape, 0.07, leaf, { at: [0, 0, -0.035], finish: "sheen" });
              for (const z of [0.04, -0.04]) {
                const x = side ? side * DOOR_GAP.w * 0.25 : 0;
                const wide = side ? DOOR_GAP.w / 2 - 0.06 : DOOR_GAP.w - 0.1;
                if (make === "republic") k.box([wide, 0.12, 0.01], paint[4], { at: [x, 0.72, z] });
                if (make === "imperial") k.box([wide, 0.03, 0.01], paint[1], { at: [x, 0.55, z] });
                if (make === "mandalorian") k.box([0.04, 0.6, 0.01], paint[4], { at: [side * 0.2, 0.45, z] });
                if (make === "rebel") {
                  k.torus(0.13, 0.02, paint[5], { at: [0, 0.7, z], seg: [5, 16], finish: "sheen" });
                  k.box([0.24, 0.025, 0.01], paint[5], { at: [0, 0.7, z] });
                  k.box([0.025, 0.24, 0.01], paint[5], { at: [0, 0.7, z] });
                }
                if (make === "civilian") k.cyl(0.08, 0.01, paint[3], { at: [0, 1.0, z], rot: [Math.PI / 2, 0, 0], seg: 14, finish: "glass" });
                if (make === "criminal") k.box([0.02, 0.9, 0.01], C.gold, { at: [side * 0.03, 0.5, z], finish: "sheen" });
              }
            }}
          />
        </group>
      ))}
    </>
  );
}

// The boarding ramp let down through the hull's wall (an asset with a `side`): a hatch open in the wall, its door swung up over it, and a ramp
// with rails running out and down from the deck. In the doorway's frame (x along the wall, `out` the way out along z).
export function SideRamp({ make, out }: { make: ShipFaction; out: 1 | -1 }) {
  const paint = SHIP_PAINT[make];
  return (
    <Model
      id={`shipramp:side:${make}:${out}`}
      build={(k) => {
        const frame = roundedRect(1.24, 1.6, [0, 0, 0.16, 0.16], -0.62, 0);
        frame.holes.push(roundedRect(0.96, 1.4, [0, 0, 0.12, 0.12], -0.48, 0));
        k.extrude(frame, 0.32, paint[1], { at: [0, 0, -0.16], bevel: 0.02, finish: "sheen" });
        k.box([0.96, 1.38, 0.3], "#05070a", { at: [0, 0.69, 0] });
        // (the hatch's door, swung up and out over the way)
        k.box([1.0, 0.06, 0.9], paint[0], { at: [0, 1.5, out * 0.55], rot: [out * 0.25, 0, 0], round: 0.02, finish: "sheen" });
        // the ramp: down from the sill, its treads lit at the edges
        const length = 2.6;
        const drop = 0.05;
        const tilt = Math.atan2(drop, length);
        k.group([0, 0.04, out * (0.16 + length / 2)], [out * tilt, 0, 0], undefined, () => {
          k.box([0.9, 0.08, length], paint[5], { round: 0.02, finish: "sheen" });
          for (let i = 0; i < 7; i++) k.box([0.8, 0.02, 0.06], paint[1], { at: [0, 0.05, (-length / 2 + 0.25 + i * 0.36) * out] });
          k.pair((s) => k.box([0.03, 0.02, length - 0.1], paint[2], { at: [s * 0.43, 0.05, 0], finish: "glow" }));
        });
        // the rails: high at the hatch, lower toward the foot
        k.pair((s) => {
          k.rod([s * 0.47, 0.95, out * 0.2], [s * 0.47, 0.55, out * (0.16 + length)], 0.025, C.steel, { finish: "sheen" });
          for (const f of [0.2, 0.55, 0.95]) {
            const z = out * (0.16 + length * f);
            const top = 0.95 - 0.4 * f;
            k.rod([s * 0.47, 0.05, z], [s * 0.47, top, z], 0.02, C.steelDark, { finish: "sheen" });
          }
        });
      }}
    />
  );
}

// The boarding ramp under a belly hatch (an asset without a side): the hatch open in the deck, its edge striped, the ramp seen going down into
// the dark under it with its rails. On its squares (w by h, the corner at the origin).
function BellyRamp({ make, w, h }: { make: ShipFaction; w: number; h: number }) {
  const paint = SHIP_PAINT[make];
  return (
    <Model
      id={`shipramp:belly:${make}:${w}x${h}`}
      build={(k) => {
        k.group([w / 2, 0, h / 2], w >= h ? undefined : [0, Math.PI / 2, 0], undefined, () => {
          const [L, D] = [Math.max(w, h), Math.min(w, h)];
          k.box([L - 0.1, 0.015, D - 0.1], "#04060a", { at: [0, 0.008, 0] });
          // the coaming round the hatch, in warning stripes of the maker's livery
          for (const [x, z, sx, sz] of [[0, -D / 2 + 0.05, L, 0.1], [0, D / 2 - 0.05, L, 0.1], [-L / 2 + 0.05, 0, 0.1, D], [L / 2 - 0.05, 0, 0.1, D]] as const) k.box([sx, 0.06, sz], paint[1], { at: [x, 0.03, z], round: 0.015, finish: "sheen" });
          for (let i = 0; i < Math.round(L * 4); i++) for (const z of [-D / 2 + 0.05, D / 2 - 0.05]) k.box([0.07, 0.065, 0.1], i % 2 ? paint[4] : C.amber, { at: [-L / 2 + 0.12 + i * 0.25, 0.031, z] });
          // the ramp's treads, darker as they go down, and its rails sinking with them
          const n = 6;
          for (let i = 0; i < n; i++) k.box([(L - 0.3) / n - 0.03, 0.01, D - 0.32], shade(paint[5], 1 - i / (n + 1)), { at: [-L / 2 + 0.15 + ((i + 0.5) * (L - 0.3)) / n, 0.018, 0] });
          k.pair((s) => k.rod([-L / 2 + 0.15, 0.4, s * (D / 2 - 0.14)], [L / 2 - 0.2, 0.03, s * (D / 2 - 0.14)], 0.022, C.steel, { finish: "sheen" }));
          k.box([0.05, 0.02, D - 0.32], paint[2], { at: [-L / 2 + 0.14, 0.03, 0], finish: "glow" });
        });
      }}
    />
  );
}

// A starfighter parked in a bay: the kit hull its ref names, at its real size (UNITS_PER_M), centred on its squares, the bow to +x
function ParkedStarfighter({ hull, w, h }: { hull?: string; w: number; h: number }) {
  const kit = hull ? SHIP_KIT[hull] : undefined;
  const look: ShipLook = { size: kit?.size ?? "Small", role: kit?.role ?? "fighter", status: "landed", name: hull };
  if (!kit || !hull) return <ShipModel ship={look} w={w} h={h} perMetre={UNITS_PER_M} />;
  return (
    <group position={[w / 2, 0, h / 2]}>
      <KitHull ship={look} name={hull} s={shipScale(kit, w, h, undefined, UNITS_PER_M)} />
    </group>
  );
}

// A ship's wall screen's picture: a tactical plot (range rings, a sweep, contacts) on a canvas drawn once, unlit, on the screen's face
let TACTICAL: THREE.MeshBasicMaterial | null = null;
function tacticalMaterial(): THREE.MeshBasicMaterial | null {
  if (TACTICAL || typeof document === "undefined") return TACTICAL;
  const c = document.createElement("canvas");
  [c.width, c.height] = [384, 128];
  const g = c.getContext("2d")!;
  g.fillStyle = "#03141c";
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "rgba(90,209,255,0.18)";
  g.lineWidth = 1;
  for (let x = 0; x <= c.width; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, c.height); g.stroke(); }
  for (let y = 0; y <= c.height; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(c.width, y); g.stroke(); }
  const [cx, cy] = [c.width * 0.35, c.height / 2];
  g.strokeStyle = "rgba(90,209,255,0.7)";
  for (const r of [18, 36, 54]) { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); }
  const sweep = g.createLinearGradient(cx, cy, cx + 54, cy - 30);
  sweep.addColorStop(0, "rgba(90,209,255,0.55)");
  sweep.addColorStop(1, "rgba(90,209,255,0)");
  g.fillStyle = sweep;
  g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 54, -0.9, -0.3); g.closePath(); g.fill();
  for (const [x, y, col] of [[cx + 30, cy - 20, "#f0a03c"], [cx - 40, cy + 12, "#e5484d"], [cx + 12, cy + 38, "#58c98b"], [cx - 8, cy - 44, "#e5484d"]] as const) { g.fillStyle = col; g.fillRect(x - 3, y - 3, 6, 6); }
  g.fillStyle = "rgba(90,209,255,0.85)";
  for (let i = 0; i < 6; i++) g.fillRect(c.width * 0.66, 16 + i * 17, 40 + ((i * 37) % 70), 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (TACTICAL = new THREE.MeshBasicMaterial({ map: t }));
}
function TacticalDisplay({ w, h }: { w: number; h: number }) {
  const material = tacticalMaterial();
  if (!material) return null;
  const L = Math.max(w, h);
  const along = w >= h;
  return (
    <mesh position={along ? [w / 2, 1.25, 0.145] : [0.145, 1.25, h / 2]} rotation={[0, along ? 0 : Math.PI / 2, 0]} material={material} raycast={() => {}}>
      <planeGeometry args={[L - 0.3, 0.8]} />
    </mesh>
  );
}

// A ship's turbolift (a lift room, form "lift"): a round cab of glass on its steel posts about the lift's floor, a lit ring at each deck it
// stops at and one under its head; its floor is the lift's own (it climbs as the room's floor does)
export function Turbolift({ w, h, up, toward }: { w: number; h: number; up: number; toward: "n" | "e" | "s" | "w" }) {
  const r = Math.min(w, h) / 2 - 0.12;
  const tall = up + 2.3;
  const ew = toward === "e" || toward === "w";
  return (
    <Untappable>
      <Model
        id={`turbolift:${w}x${h}:${up}:${ew ? 1 : 0}`}
        shadow={false}
        build={(k) => {
          k.group([w / 2, 0, h / 2], undefined, undefined, () => {
            // (the glass on the two sides the way through does not cross)
            for (const c of ew ? [0, Math.PI] : [Math.PI / 2, -Math.PI / 2]) k.cyl(r, tall, "#9fc8e0", { at: [0, tall / 2, 0], open: true, start: c - 0.8, arc: 1.6, seg: 16, finish: "glass" });
            for (const y of [0.04, up + 0.04]) k.torus(r, 0.035, C.glow, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: [5, 32], finish: "glow" });
            k.torus(r, 0.06, C.steelDark, { at: [0, tall, 0], rot: [Math.PI / 2, 0, 0], seg: [5, 32], finish: "sheen" });
            for (const a of [0.8, Math.PI - 0.8, Math.PI + 0.8, -0.8].map((q) => q + (ew ? 0 : Math.PI / 2))) k.cyl(0.05, tall, C.steel, { at: [Math.sin(a) * r, tall / 2, Math.cos(a) * r], seg: 8, finish: "sheen" });
          });
        }}
      />
    </Untappable>
  );
}

// A speeder standing on the ground, hovering a hand's breadth up: a bike, a landspeeder with its
// windscreen, or an airspeeder with its canopy. A wreck lies tilted and dark, smoking.
// `look`: the make's model (shared/logic VEHICLE_MAKES), else the plain one of the class `model` names; `name` picks among a make's paints
// `seats`: how many it seats (its make's, shared/logic VEHICLE_MAKES; the seats beyond those its body has are a bench behind); `crew`: who
// sits where, by seat (the pilot's first: craftLayout); `aims`: each gun's aim, written each frame (yaw off the nose, pitch up, radians);
// `gunner`: a gun is lent to a craft that has none, for its gunner (2026-10-30, the road's gunner seat)
// `thrust`: the power of its engines while it is driven (vfx.tsx Exhaust: 0 idling, 1 full, more on a boost), drawn from the mouths of its own
// lit nozzles; none for one standing parked (2026-12-06)
export function SpeederModel({ model, wrecked, look, name = model, seats, crew, aims, gunner, thrust }: { model: string; wrecked?: boolean; look?: string; name?: string; seats?: number; crew?: (CrewMember | undefined)[]; aims?: { current: GunAim[] }; gunner?: boolean; thrust?: number | { current: number } }) {
  const kind = speederKind(model);
  const made = !!look && !!MAKE_PAINT[look];
  const layout = useMemo(() => craftLayout(look, model, seats, gunner), [look, model, seats, gunner]);
  const id = made ? `speeder:${look}:${wrecked ? 1 : 0}:${pickOf(MAKE_PAINT[look!], name)}` : `speeder:${kind}:${wrecked ? 1 : 0}:${pickOf(["a", "b", "c"], model)}`;
  const build = (k: Kit) => (made ? buildMake(k, look!, !!wrecked, name) : buildSpeeder(k, kind, !!wrecked, model));
  const wear: Wear = made ? (MILITARY_LOOKS.has(look!) && !wrecked ? { age: 0, damage: 0, grain: speederWear(name).grain } : speederWear(name, wrecked)) : speederWear(model, wrecked);
  return (
    <group position={[0, wrecked ? 0.05 : 0.28, 0]} rotation={wrecked ? [0.12, 0.5, 0.18] : [0, 0, 0]}>
      <Model id={id} build={build} wear={wear} />
      {!wrecked && <CraftCrew layout={layout} crew={crew} aims={aims} />}
      {!wrecked && thrust !== undefined && <SpeederExhaust id={`${id}|uv${wear.grain ?? 1}`} build={build} uv={wear.grain ?? 1} style={kind === "bike" || look === "swoop" ? "turbine" : "repulsor"} power={thrust} />}
    </group>
  );
}
// A speeder's exhaust from the mouths of its lit nozzles (the faces of its glowing parts that face aft, the model's own: the same baked model
// Model draws), a turbine's licking and flickering on a bike or a swoop, a repulsor craft's short and soft on the rest
const SPEEDER_EXHAUST = "#7fd4ff";
function SpeederExhaust({ id, build, uv, style, power }: { id: string; build: (k: Kit) => void; uv: number; style: ExhaustStyle; power: number | { current: number } }) {
  const m = useModel(id, build, uv);
  const nozzles = useMemo(() => (m.glow ? nozzlesOf([m.glow], 2, { rear: 0.45 }).map((n) => ({ ...n, len: n.r * (style === "turbine" ? 8 : 6) })) : []), [m, style]);
  if (!nozzles.length) return null;
  return <Exhaust nozzles={nozzles} color={SPEEDER_EXHAUST} style={style} power={power} flicker={style === "turbine" ? 0.15 : 0} />;
}

// ---- Seats and guns aboard a craft (2026-10-30; the user: "ALL speeders and water craft have seating positions for characters (relevant to
// the number of seats the vehicle has) ... characters drawn ACCURATELY within their seats ... Craft that have gunner positions should have
// animated turrets/characters with weapons that follow their operators aiming vectors (rotation and elevation)"). Where each seat is on each
// make, in the model's own units (nose to +z, the body as SpeederModel builds it): `at` the hips (`stand`: the feet), the way it faces
// (`face`, about y), how one sits there, whether it is the pilot's, a gunner's at gun `gun` (the gunner sits on the gun's swivel and turns
// with it) or a rider's; `hidden` inside a closed body (not drawn). A gun: its swivel (where its gunner's hips are, or feet standing), the
// way it points at rest, where the gun itself is on the swivel (`mount`, in the swivel's turn: before the gunner's chest) and what it is
// (a pintle blaster on a post, a turret ring with twin barrels).
export interface CrewMember { kind: string; name?: string; species?: string; role?: string; creature?: string; size?: string; player?: boolean; modules?: string[]; ring?: string }
// (`grips`: where a bike pilot's right hand closes on the bars, from the hips, the left on its mirror: interiors/limbs.ts reachGrips)
export interface CrewSeat { pose: SeatPose; role: SeatRole; pitch?: { current: number }; twist?: { current: number }; legs?: { current: number }; grips?: V3 }
export interface CraftSeat { at: V3; pose: SeatPose; role: SeatRole; face?: number; gun?: number; hidden?: boolean; grips?: V3 }
export interface CraftGun { at: V3; face: number; kind: "pintle" | "turret"; mount: V3 }
export interface CraftLayout { seats: CraftSeat[]; guns: CraftGun[]; bench: V3[] }
export interface GunAim { yaw: number; pitch: number }
// Rows of seats across a body: `across` to a row, from `z` back by `dz`, `half` from the middle to the outer seat, the pilot's on the left
const rowsOf = (n: number, across: number, z: number, dz: number, half: number, y: number, pose: SeatPose = "seated"): CraftSeat[] =>
  Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / across);
    const col = i % across;
    const x = across === 1 ? 0 : half - (col * 2 * half) / (across - 1);
    return { at: [x, y, z - row * dz] as V3, pose, role: i === 0 ? "pilot" : "rider" };
  });
// How many a make seats when nothing says (the plain ones of the Vehicles table)
const SEATS_BY_KIND: Record<string, number> = { bike: 2, land: 2, air: 4 };
// Where the right hand closes on each bike's bars, in the model's own units as buildSpeeder and buildMake draw them (the left on the mirror):
// the plain bike's grips (the 74-Z's), the ends of the swoop's and the hydrospeeder's bars, the sides of the BARC's and the 614-AvA's arched ones
const BARS: Record<string, V3> = { bike: [-0.22, 0.26, 0.2], swoop: [-0.22, 0.46, 0.05], hydro: [-0.21, 0.55, 0.35], barc: [-0.122, 0.373, 0.313], ava: [-0.113, 0.34, 0.262] };
export function craftLayout(look: string | undefined, model: string, seats?: number, lendGun = false): CraftLayout {
  const kind = speederKind(model);
  const n = Math.max(1, seats ?? SEATS_BY_KIND[kind] ?? 2);
  const out: CraftLayout = { seats: [], guns: [], bench: [] };
  switch (look) {
    case "swoop": out.seats = [{ at: [0, 0.44, -0.5], pose: "astride", role: "pilot" }]; break;
    case "hydro": out.seats = rowsOf(2, 1, -0.16, 0.4, 0, 0.5, "astride"); break;
    case "v35": out.seats = rowsOf(4, 2, 0.35, 0.5, 0.25, 0.4); break;
    case "flash": out.seats = rowsOf(2, 2, -0.45, 0.4, 0.17, 0.46); break;
    case "koro": out.seats = [{ at: [0, 0.42, -0.55], pose: "seated", role: "pilot" }]; break;
    case "xj6": out.seats = rowsOf(2, 1, -0.42, 0.38, 0, 0.5); break;
    case "bongo": out.seats = rowsOf(3, 1, 0.45, 0.55, 0, 0.44); break;
    // (the pilot under the glass of the bow, far enough back that the feet stay in the hull: buildMake)
    case "aquadon": out.seats = [{ at: [0, 0.5, 0.35], pose: "seated", role: "pilot" }, { at: [0.24, 0.46, -0.1], pose: "seated", role: "rider", hidden: true }, { at: [-0.24, 0.46, -0.1], pose: "seated", role: "rider", hidden: true }, { at: [0, 0.46, -0.6], pose: "seated", role: "rider", hidden: true }]; break;
    case "t47":
      // The snowspeeder's rear gunner sits back to back with the pilot, at the harpoon gun
      out.seats = [{ at: [0, 0.4, 0.32], pose: "seated", role: "pilot" }, { at: [0, 0, 0], pose: "seated", role: "gunner", gun: 0 }];
      out.guns = [{ at: [0, 0.4, -0.12], face: Math.PI, kind: "pintle", mount: [0, 0.42, 0.36] }];
      break;
    case "cloudcar":
      // The pilot in one pod, the gunner in the other with its twin cannons (the hips back from the dome, the feet on its floor: buildMake)
      out.seats = [{ at: [0.74, 0.48, -0.02], pose: "seated", role: "pilot" }, { at: [0, 0, 0], pose: "seated", role: "gunner", gun: 0 }];
      out.guns = [{ at: [-0.74, 0.48, -0.02], face: 0, kind: "turret", mount: [0, 0.22, 0.46] }];
      break;
    case "skiff": {
      // The helm at the stern, a deck gun at the bow, the rest along the rails facing out
      out.seats = [{ at: [0, 0.4, -1.65], pose: "stand", role: "pilot" }, { at: [0, 0, 0], pose: "stand", role: "gunner", gun: 0 }];
      for (const z of [-0.9, -0.35, 0.2, 0.75]) for (const x of [0.5, -0.5]) out.seats.push({ at: [x, 0.4, z], pose: "stand", role: "rider", face: x > 0 ? Math.PI / 2 : -Math.PI / 2 });
      out.seats.push({ at: [0.3, 0.4, 1.3], pose: "stand", role: "rider" }, { at: [-0.3, 0.4, 1.3], pose: "stand", role: "rider" });
      out.guns = [{ at: [0, 0.4, 0.95], face: 0, kind: "pintle", mount: [0, 0.85, 0.36] }];
      break;
    }
    case "itt": {
      // Two in the cab; the gunner stands in the roof hatch, turning with the turret over it; the troops on benches inside
      out.seats = [{ at: [0.28, 0.52, 0.62], pose: "seated", role: "pilot" }, { at: [0, 0, 0], pose: "stand", role: "gunner", gun: 0 }, { at: [-0.28, 0.52, 0.62], pose: "seated", role: "rider" }];
      for (const z of [0.25, -0.3, -0.85]) for (const x of [0.36, -0.36]) out.seats.push({ at: [x, 0.5, z], pose: "seated", role: "rider", face: x > 0 ? -Math.PI / 2 : Math.PI / 2, hidden: true });
      out.guns = [{ at: [0, 0.5, 0.05], face: 0, kind: "turret", mount: [0, 0.78, 0.12] }];
      break;
    }
    default:
      // The plain ones, and the makes drawn as them (the 74-Z, the BARC and the 614-AvA as the plain bike, the X-34 as the plain landspeeder)
      // (the hips on the saddle or the seat: the legs in the hull and the head under the canopy, buildSpeeder)
      if (kind === "bike") out.seats = rowsOf(Math.max(2, n), 1, -0.22, 0.4, 0, 0.33, "astride");
      else if (kind === "air") out.seats = rowsOf(Math.max(4, n), 2, 0.12, 0.5, 0.2, 0.44);
      else out.seats = n > 4 ? rowsOf(n, 3, -0.15, 0.5, 0.32, 0.46) : rowsOf(Math.max(2, n), 2, -0.2, 0.45, 0.2, 0.46);
  }
  // Seats past those the body has: riders on a bench behind the last row (its cushions drawn)
  const own = out.seats.length;
  for (let i = own; i < n; i++) {
    const last = out.seats.filter((x) => x.gun === undefined).at(-1)!;
    const at: V3 = [kind === "bike" ? 0 : (i - own) % 2 ? -0.2 : 0.2, last.at[1], last.at[2] - 0.42 * (1 + Math.floor((i - own) / (kind === "bike" ? 1 : 2)))];
    out.seats.push({ at, pose: last.pose, role: "rider" });
    out.bench.push(at);
  }
  // (the plain landspeeder draws two seats: the others of its rows are cushions too)
  if ((!look || look === "x34") && kind === "land") for (const st of out.seats.slice(2)) if (!out.bench.includes(st.at)) out.bench.push(st.at);
  out.seats = out.seats.slice(0, n);
  out.bench = out.bench.filter((at) => out.seats.some((st) => st.at === at));
  // A bike's pilot holds its bars
  const bars = BARS[look ?? ""] ?? (kind === "bike" ? BARS.bike : undefined);
  const rider = out.seats.find((st) => st.role === "pilot" && st.pose === "astride");
  if (bars && rider) rider.grips = [bars[0] - rider.at[0], bars[1] - rider.at[1], bars[2] - rider.at[2]];
  // A gunner's seat lent to a craft with no gun (the road's gunner): the second seat on a swivel with a pintle blaster before it (facing
  // back at rest on a bike, the gun up over the pilot's shoulders); a craft of one seat takes a gunner behind its pilot
  if (lendGun && !out.guns.length) {
    const st = out.seats[1] ?? { at: [0, out.seats[0].at[1], out.seats[0].at[2] - 0.5] as V3, pose: out.seats[0].pose, role: "rider" as SeatRole };
    // (on a bike the gun is held up high enough to swing forward over the pilot's head)
    const up = st.pose === "stand" ? 0.85 : st.pose === "astride" ? 0.7 : 0.42;
    out.guns = [{ at: st.at, face: kind === "bike" ? Math.PI : 0, kind: "pintle", mount: [0, up, 0.34] }];
    out.seats[1] = { at: [0, 0, 0], pose: st.pose, role: "gunner", gun: 0 };
  }
  return out;
}

// The seats of a craft and who is in them; each gun turned to its aim (a gun with nobody at it, or no aim given, rests where it points)
function CraftCrew({ layout, crew, aims }: { layout: CraftLayout; crew?: (CrewMember | undefined)[]; aims?: { current: GunAim[] } }) {
  return (
    <>
      {layout.bench.map((at, i) => <mesh key={`b${i}`} position={[at[0], at[1] - 0.06, at[2]]}><boxGeometry args={[0.32, 0.1, 0.3]} /><meshLambertMaterial color="#5a4030" /></mesh>)}
      {layout.seats.map((st, i) => st.gun === undefined && crew?.[i] && !st.hidden && (
        <group key={i} position={st.at} rotation={[0, st.face ?? 0, 0]}>
          <Figure {...crew[i]!} ring={crew[i]!.ring ?? "#38bdf8"} crew={{ pose: st.pose, role: st.role, grips: st.grips }} />
        </group>
      ))}
      {layout.guns.map((g, gi) => {
        const at = layout.seats.findIndex((st) => st.gun === gi);
        return <GunMount key={`g${gi}`} gun={g} index={gi} aims={aims} seat={at >= 0 ? layout.seats[at] : undefined} who={at >= 0 ? crew?.[at] : undefined} />;
      })}
    </>
  );
}
// A gun on its swivel, turned (about y) and raised (about x) to its aim, and its gunner turning with it, the arms raised as it is. Standing,
// the gunner steps round with the gun; seated, the trunk turns at the waist (`twist`, crewPose) as far as it reaches and the hips after it,
// the legs staying where the seat has them, in the hull (`legs`); astride, the trunk turns as far as it reaches and a bike's gunner swings
// round to face the other way along the saddle when the gun goes over to that side (2026-12-06, the user: "legs poking out in places")
const wrapTurn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
function GunMount({ gun, index, aims, seat, who }: { gun: CraftGun; index: number; aims?: { current: GunAim[] }; seat?: CraftSeat; who?: CrewMember }) {
  const yaw = useRef<THREE.Group>(null);
  const pitchG = useRef<THREE.Group>(null);
  const bodyG = useRef<THREE.Group>(null);
  const pitch = useRef(0);
  const twist = useRef(0);
  const legs = useRef(0);
  const turned = useRef(0);
  const crewSeat = useMemo<CrewSeat | undefined>(() => (seat ? { pose: seat.pose, role: "gunner", pitch, twist, legs } : undefined), [seat]);
  useFrame((_, dt) => {
    const aim = aims?.current[index];
    const turn = aim ? -aim.yaw : gun.face;
    if (yaw.current) yaw.current.rotation.y = turn;
    pitch.current = aim ? aim.pitch : 0;
    if (pitchG.current) pitchG.current.rotation.x = -pitch.current;
    if (!seat || seat.pose === "stand") {
      twist.current = 0;
      if (bodyG.current) bodyG.current.rotation.y = turn;
      return;
    }
    // (the gun's turn off the seat's way)
    const off = wrapTurn(turn - gun.face);
    if (seat.pose === "seated") {
      twist.current = Math.max(-1.3, Math.min(1.3, off));
      legs.current = twist.current - off;
      if (bodyG.current) bodyG.current.rotation.y = gun.face + off - twist.current;
      return;
    }
    // (astride, the body's turn: back to the seat's way, or round the other way, a half-turn a second)
    const want = Math.abs(off) > Math.PI / 2 ? Math.PI : 0;
    const step = Math.min(dt, 0.1) * Math.PI;
    let body = turned.current + Math.max(-step, Math.min(step, wrapTurn(want - turned.current)));
    const reach = 1.75;
    let rest = wrapTurn(off - body);
    if (Math.abs(rest) > reach) {
      body = wrapTurn(off - Math.sign(rest) * reach);
      rest = Math.sign(rest) * reach;
    }
    turned.current = body;
    twist.current = rest;
    if (bodyG.current) bodyG.current.rotation.y = gun.face + body;
  });
  const [mx, my, mz] = gun.mount;
  return (
    <group position={gun.at}>
      <group ref={yaw} rotation={[0, gun.face, 0]}>
        {gun.kind === "pintle" && <Model id={`craft:gun:post:${mx},${my},${mz}`} build={(k) => k.rod([mx, my * 0.15, mz], [mx, my - 0.03, mz], 0.03, "#5b6470", { seg: 6 })} />}
        {gun.kind === "turret" && <group position={gun.mount}><Model id="craft:gun:ring" build={(k) => { k.cyl(0.24, 0.16, "#7b818a", { at: [0, -0.04, 0], seg: 14, finish: "sheen" }); k.sphere(0.2, "#868c95", { at: [0, 0.03, 0], seg: [12, 6], half: true, finish: "sheen" }); }} /></group>}
        <group ref={pitchG} position={gun.mount}>
          <Model id={`craft:gun:${gun.kind}`} build={(k) => {
            if (gun.kind === "turret") {
              k.box([0.3, 0.14, 0.22], "#5d636c", { at: [0, 0.08, 0.06], round: 0.03, finish: "sheen" });
              k.pair((sd) => k.cyl(0.03, 0.7, "#2f343b", { at: [sd * 0.08, 0.08, 0.5], rot: [Math.PI / 2, 0, 0], seg: 6, finish: "sheen" }));
            } else {
              k.box([0.1, 0.12, 0.2], "#444b55", { at: [0, 0, 0], round: 0.02 });
              k.box([0.08, 0.08, 0.8], "#2f343b", { at: [0, 0.02, 0.42], round: 0.02 });
              k.pair((sd) => k.rod([sd * 0.07, -0.02, -0.08], [sd * 0.1, -0.06, -0.2], 0.02, "#2f343b", { seg: 5 }));
            }
          }} />
        </group>
      </group>
      {seat && who && (
        <group ref={bodyG} rotation={[0, gun.face, 0]}>
          <group position={seat.at}>
            <Figure {...who} ring={who.ring ?? "#38bdf8"} crew={crewSeat} />
          </group>
        </group>
      )}
    </group>
  );
}

function buildSpeeder(k: Kit, kind: string, wrecked: boolean, model: string) {
  const paint = wrecked ? "#4b4742" : kind === "bike" ? pickOf(["#c8663a", "#3f5f3a", "#8a8f96"], model) : kind === "air" ? pickOf(["#4a7bd0", "#e8e4dc", "#c84a3a"], model) : pickOf(["#d0a23a", "#b5562f", "#7d8c9a"], model);
  const dark = wrecked ? "#2b2926" : "#2b2f36";
  const lit: Finish = wrecked ? "matte" : "glow";
  const glass: Finish = wrecked ? "matte" : "glass";
  const trim = wrecked ? dark : shade(paint, 0.7);
  const glowColor = wrecked ? dark : C.glow;
  const R = Math.PI / 2;
  // (2026-12-06, the user: "the general size of the speeders seems slightly off ... the character is positioned in the vehicle too low with
  // barely their head exposed at the top, and legs poking out of the bottom": hulls deep enough to sit in, a seated rider's legs inside the
  // hull and the head under the canopy, craftLayout's seats at their height; and more to each make than a slab)
  if (kind === "bike") {
    // A speeder bike (the 74-Z of Return of the Jedi): a slim body swelling to the engine at the back with its cooling rings and fins, the
    // saddle and the control head with its screen and grips, a cannon under the nose, a foot pedal and an intake either side, and the two
    // long rods reaching forward to the steering vanes
    k.group(undefined, [R, 0, 0], undefined, () => k.lathe([[0, -1.0], [0.12, -0.98], [0.18, -0.86], [0.205, -0.62], [0.2, -0.2], [0.18, 0.22], [0.14, 0.52], [0.085, 0.78], [0.03, 0.92], [0, 0.94]], paint, { seg: 16, finish: "sheen", scale: [1, 1, 0.82] }));
    k.box([0.22, 0.07, 0.6], "#2a2420", { at: [0, 0.19, -0.32], round: 0.03 });
    k.box([0.2, 0.11, 0.22], paint, { at: [0, 0.18, 0.16], round: 0.045, finish: "sheen" });
    k.box([0.12, 0.012, 0.08], glowColor, { at: [0, 0.24, 0.13], rot: [-0.5, 0, 0], finish: lit });
    k.rod([-0.21, 0.26, 0.2], [0.21, 0.26, 0.2], 0.014, dark, { seg: 6 });
    k.pair((s) => {
      k.cyl(0.022, 0.08, "#1b1d21", { at: [s * 0.22, 0.26, 0.2], rot: [0, 0, R], seg: 8 });
      k.rod([s * 0.07, 0.05, 0.62], [s * 0.1, 0.1, 1.52], 0.014, dark, { seg: 5 });
      k.box([0.022, 0.24, 0.26], paint, { at: [s * 0.12, 0.13, 1.52], round: 0.01, finish: "sheen" });
      k.box([0.14, 0.018, 0.16], trim, { at: [s * 0.18, 0.06, 1.5], round: 0.006, finish: "sheen" });
      k.box([0.07, 0.022, 0.18], dark, { at: [s * 0.2, -0.07, 0.22], round: 0.01 });
      k.box([0.035, 0.06, 0.2], "#121418", { at: [s * 0.16, 0.04, 0.44] });
      k.box([0.18, 0.018, 0.26], trim, { at: [s * 0.25, -0.02, -0.78], rot: [0, s * 0.15, 0], round: 0.006, finish: "sheen" });
    });
    k.cyl(0.024, 0.42, dark, { at: [0, -0.11, 0.6], rot: [R, 0, 0], seg: 6, finish: "sheen" });
    k.box([0.02, 0.17, 0.3], paint, { at: [0, 0.2, -0.84], rot: [-0.35, 0, 0], round: 0.006, finish: "sheen" });
    for (const z of [-0.56, -0.66, -0.76]) k.torus(0.2, 0.012, trim, { at: [0, 0, z], seg: [5, 18], scale: [1, 0.82, 1], finish: "sheen" });
    k.cyl(0.13, 0.14, dark, { at: [0, 0, -1.02], rot: [R, 0, 0], seg: 14, finish: "sheen" });
    k.cyl(0.1, 0.02, glowColor, { at: [0, 0, -1.095], rot: [R, 0, 0], seg: 14, finish: lit });
  } else if (kind === "air") {
    // An airspeeder: a wedge with rounded edges over a narrower keel, the canopy over two rows of seats (the riders' heads under it, their
    // legs in the hull), an intake either side, air brakes, two engines behind with a fin over each
    const wedge = (w: number, nose: number, tail: number) => {
      const s = new THREE.Shape();
      s.moveTo(0, nose);
      s.quadraticCurveTo(w * 0.62, nose - 0.3, w, 0.2);
      s.lineTo(w * 0.94, tail);
      s.lineTo(-w * 0.94, tail);
      s.lineTo(-w, 0.2);
      s.quadraticCurveTo(-w * 0.62, nose - 0.3, 0, nose);
      return s;
    };
    k.extrude(wedge(0.8, 1.5, -1.2), 0.26, paint, { at: [0, 0.46, 0], rot: [R, 0, 0], bevel: 0.06, finish: "sheen" });
    k.extrude(wedge(0.62, 1.2, -1.05), 0.08, shade(paint, 0.62), { at: [0, 0.16, 0], rot: [R, 0, 0], bevel: 0.04, finish: "sheen" });
    k.box([0.86, 0.012, 1.3], "#16120e", { at: [0, 0.526, -0.13], round: 0.004 });
    k.sphere(0.5, "#1b2a38", { at: [0, 0.5, -0.13], seg: [16, 10], half: true, scale: [0.84, 1.3, 1.36], finish: glass });
    k.box([0.5, 0.05, 0.3], trim, { at: [0, 0.54, 1.0], rot: [0.12, 0, 0], round: 0.02, finish: "sheen" });
    k.pair((s) => {
      k.box([0.45, 0.04, 0.5], dark, { at: [s * 0.95, 0.26, -0.6], round: 0.02 });
      k.box([0.06, 0.12, 0.32], "#121418", { at: [s * 0.72, 0.36, 0.3], rot: [0, s * 0.25, 0] });
      k.cyl(0.15, 0.62, dark, { at: [s * 0.5, 0.26, -1.25], rot: [R, 0, 0], seg: 14, finish: "sheen" });
      k.torus(0.15, 0.016, trim, { at: [s * 0.5, 0.26, -0.95], seg: [5, 14], finish: "sheen" });
      k.cyl(0.11, 0.02, glowColor, { at: [s * 0.5, 0.26, -1.565], rot: [R, 0, 0], seg: 14, finish: lit });
      k.box([0.02, 0.24, 0.34], paint, { at: [s * 0.5, 0.5, -1.28], rot: [-0.3, 0, 0], round: 0.008, finish: "sheen" });
    });
  } else {
    // An open landspeeder (the X-34 of A New Hope): a rounded hull over a narrower keel, the open cockpit sunk into it (the riders seen from
    // the waist up) with its seat backs, its dashboard and a curved windscreen, a trim strip down each side, three turbines behind on their
    // pylons (one high on the back, two low at the sides), each with its intake ring and its lit nozzle, and repulsor pads under it
    k.extrude(roundedRect(1.24, 2.2, [0.2, 0.2, 0.55, 0.55], -0.62, -1.05), 0.26, paint, { at: [0, 0.48, 0], rot: [R, 0, 0], bevel: 0.07, finish: "sheen" });
    k.extrude(roundedRect(1.0, 1.9, [0.2, 0.2, 0.4, 0.4], -0.5, -0.92), 0.08, shade(paint, 0.62), { at: [0, 0.17, 0], rot: [R, 0, 0], bevel: 0.04, finish: "sheen" });
    k.box([0.98, 0.012, 1.15], "#16120e", { at: [0, 0.556, -0.42], round: 0.004 });
    k.pair((s) => k.box([0.3, 0.3, 0.08], "#6b4a33", { at: [s * 0.2, 0.66, -0.36], rot: [-0.15, 0, 0], round: 0.04 }));
    k.box([0.9, 0.08, 0.16], dark, { at: [0, 0.58, 0.22], rot: [0.35, 0, 0], round: 0.02, finish: "sheen" });
    k.cyl(0.55, 0.26, "#9fd4ea", { at: [0, 0.68, 0.26], arc: Math.PI * 0.7, start: -Math.PI * 0.35, open: true, seg: 14, finish: glass, scale: [1, 1, 0.5] });
    k.pair((s) => k.box([0.03, 0.03, 2.0], trim, { at: [s * 0.63, 0.36, -0.05], round: 0.01, finish: "sheen" }));
    for (const [x, y] of [[-0.56, 0.3], [0.56, 0.3], [0, 0.66]]) {
      k.group([x, y, -1.15], [R, 0, 0], undefined, () => k.lathe([[0, -0.4], [0.12, -0.37], [0.155, -0.22], [0.155, 0.24], [0.13, 0.38], [0.1, 0.42], [0, 0.42]], dark, { seg: 14, finish: "sheen" }));
      k.torus(0.15, 0.018, trim, { at: [x, y, -0.76], seg: [5, 14], finish: "sheen" });
      k.cyl(0.1, 0.02, glowColor, { at: [x, y, -1.56], rot: [R, 0, 0], seg: 12, finish: lit });
      k.box(x ? [0.16, 0.05, 0.3] : [0.06, 0.16, 0.3], trim, { at: [x * 0.82, x ? y : y - 0.12, -0.92], round: 0.015 });
    }
    k.pair((s) => k.cyl(0.09, 0.02, glowColor, { at: [s * 0.35, 0.04, 0.5], seg: 12, finish: lit }));
  }
  if (wrecked) k.blob(0.22, "#6b6862", { at: [0.1, 0.9, 0], smooth: true, seed: 3, rough: 0.3, finish: "haze" });
}

// The makes of speeder beyond the three plain ones (shared/logic VEHICLE_MAKES, 2026-10-26): each drawn after the machine of the films and
// series it is named for, at the scale of the plain ones (the nose to +z, the body hovering at the height SpeederModel lifts it to).
// False when the look is not one of them (the plain bike, landspeeder and airspeeder stand for the rest)
// (the Empire's and the Republic's machines are kept clean; the others are aged by their name)
const MILITARY_LOOKS = new Set(["barc", "ava", "itt"]);
const MAKE_PAINT: Record<string, string[]> = {
  swoop: ["#c8462f", "#2f6fae", "#d8a23a"], barc: ["#8a8f78", "#b7b9b3"], ava: ["#33363b"], v35: ["#5e8a86", "#b0a48a", "#7b6f9a"], flash: ["#c9b98f", "#9a3a32"],
  skiff: ["#8a7a5a"], itt: ["#d8dbe0"], t47: ["#e6e2d8"], cloudcar: ["#d9752b"], koro: ["#4f6e4c", "#6e5a8a"], xj6: ["#e8c23a"],
  // the water craft (2026-10-30, shared/logic WATER_LOOKS)
  bongo: ["#c9a24a", "#b8763c"], aquadon: ["#d8dde2", "#5f7f96"], hydro: ["#2f7fa8", "#d04a3a", "#e0e2e4"],
};
function buildMake(k: Kit, look: string, wrecked: boolean, name: string): boolean {
  const palette = MAKE_PAINT[look];
  if (!palette) return false;
  const paint = wrecked ? "#4b4742" : pickOf(palette, name);
  const dark = wrecked ? "#2b2926" : "#2b2f36";
  const lit: Finish = wrecked ? "matte" : "glow";
  const glass: Finish = wrecked ? "matte" : "glass";
  const glowColor = wrecked ? dark : C.glow;
  // A turbine along z: its body from `back` to `front` (z) about (x, y), with a lit nozzle at the back
  const engine = (x: number, y: number, back: number, front: number, r: number, color = dark) => {
    const mid = (back + front) / 2;
    const half = (front - back) / 2;
    k.group([x, y, mid], [Math.PI / 2, 0, 0], undefined, () => k.lathe([[0, -half], [r * 0.85, -half * 0.95], [r, -half * 0.5], [r, half * 0.6], [r * 0.8, half * 0.95], [0, half]], color, { seg: 12, finish: "sheen" }));
    k.cyl(r * 0.7, 0.02, glowColor, { at: [x, y, back - 0.01], rot: [Math.PI / 2, 0, 0], seg: 12, finish: lit });
  };
  // A body seen from above (a shape in x and z, +z the nose), `depth` deep from `top` down
  const slab = (points: [number, number][], top: number, depth: number, color = paint, bevel = 0.05) => {
    const s = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
    k.extrude(s, depth, color, { at: [0, top, 0], rot: [Math.PI / 2, 0, 0], bevel, finish: "sheen" });
  };
  switch (look) {
    case "swoop": {
      // A great engine with its intake at the front, the rider sitting low behind it on a short tail (Solo, The Clone Wars)
      engine(0, 0.24, -0.2, 0.95, 0.22, paint);
      k.torus(0.2, 0.035, dark, { at: [0, 0.24, 0.95], seg: [6, 18], finish: "sheen" });
      k.cyl(0.17, 0.02, "#111317", { at: [0, 0.24, 0.96], rot: [Math.PI / 2, 0, 0], seg: 16 });
      k.box([0.22, 0.14, 0.9], paint, { at: [0, 0.2, -0.6], round: 0.05, finish: "sheen" });
      k.box([0.2, 0.07, 0.45], "#2a2420", { at: [0, 0.31, -0.55], round: 0.03 });
      k.rod([-0.26, 0.46, 0.05], [0.26, 0.46, 0.05], 0.016, dark, { seg: 5 });
      k.pair((s) => {
        k.rod([s * 0.1, 0.3, 0.12], [s * 0.2, 0.46, 0.05], 0.014, dark, { seg: 5 });
        k.box([0.02, 0.2, 0.32], paint, { at: [s * 0.13, 0.32, -0.95], rot: [-0.3, 0, 0], finish: "sheen" });
        engine(s * 0.12, 0.12, -1.15, -0.75, 0.05);
      });
      return true;
    }
    case "barc": {
      // The Republic's heavy scout bike: a bulky body, a long prong forward with blaster cannons, cannons at the back (Revenge of the Sith)
      k.group(undefined, [Math.PI / 2, 0, 0], undefined, () => k.lathe([[0, -1.0], [0.14, -0.95], [0.22, -0.6], [0.23, 0.15], [0.17, 0.55], [0.07, 0.8], [0, 0.82]], paint, { seg: 14, finish: "sheen", scale: [1.3, 1, 0.85] }));
      k.box([0.14, 0.08, 0.8], dark, { at: [0, 0.1, 1.15], round: 0.02, finish: "sheen" });
      k.box([0.56, 0.035, 0.18], paint, { at: [0, 0.14, 1.5], round: 0.01, finish: "sheen" });
      k.pair((s) => {
        k.rod([s * 0.08, 0.1, 0.9], [s * 0.08, 0.1, 1.65], 0.018, dark, { seg: 5 });
        k.cyl(0.12, 0.42, dark, { at: [s * 0.2, 0.04, -0.85], rot: [Math.PI / 2, 0, 0], seg: 12, finish: "sheen" });
        k.cyl(0.09, 0.02, glowColor, { at: [s * 0.2, 0.04, -1.07], rot: [Math.PI / 2, 0, 0], seg: 12, finish: lit });
        k.rod([s * 0.3, 0.12, -0.6], [s * 0.3, 0.12, -0.1], 0.02, dark, { seg: 5 });
      });
      k.box([0.26, 0.08, 0.5], "#3a2c20", { at: [0, 0.22, -0.35], round: 0.04 });
      k.torus(0.13, 0.016, dark, { at: [0, 0.33, 0.3], rot: [0.3, 0, 0], arc: Math.PI, seg: [5, 12] });
      return true;
    }
    case "ava": {
      // The Empire's later bike: long, slim and dark, a cannon under the nose and two upright vanes either side of it (Rebels, Andor)
      k.group(undefined, [Math.PI / 2, 0, 0], undefined, () => k.lathe([[0, -0.95], [0.1, -0.9], [0.15, -0.55], [0.14, 0.3], [0.09, 0.75], [0.03, 0.95], [0, 0.97]], paint, { seg: 14, finish: "sheen", scale: [0.95, 1, 0.75] }));
      k.cyl(0.028, 0.55, dark, { at: [0, -0.02, 0.95], rot: [Math.PI / 2, 0, 0], seg: 6, finish: "sheen" });
      k.pair((s) => k.box([0.02, 0.3, 0.42], paint, { at: [s * 0.15, 0.14, 0.72], round: 0.008, finish: "sheen" }));
      k.box([0.2, 0.07, 0.45], "#1c1e22", { at: [0, 0.18, -0.35], round: 0.03 });
      k.torus(0.12, 0.015, dark, { at: [0, 0.3, 0.25], rot: [0.3, 0, 0], arc: Math.PI, seg: [5, 12] });
      engine(0, 0.04, -1.15, -0.7, 0.12);
      return true;
    }
    case "v35": {
      // A closed courier speeder: a long rounded body, a bubble canopy over its two rows of seats (tall enough over a seated rider's head:
      // craftLayout), two big engines either side at the back on their pylons, the bumper and its lamps at the nose, a stripe down each side
      k.extrude(roundedRect(1.3, 2.3, [0.3, 0.3, 0.45, 0.45], -0.65, -1.1), 0.34, paint, { at: [0, 0.4, 0], rot: [Math.PI / 2, 0, 0], bevel: 0.07, finish: "sheen" });
      k.box([1.04, 0.012, 1.3], "#16120e", { at: [0, 0.476, 0.1], round: 0.004 });
      k.sphere(0.5, "#1b2a38", { at: [0, 0.45, 0.1], seg: [16, 10], half: true, scale: [1.1, 1.38, 1.4], finish: glass });
      k.box([1.1, 0.06, 0.12], dark, { at: [0, 0.2, 1.22], round: 0.03, finish: "sheen" });
      k.pair((s) => {
        engine(s * 0.62, 0.38, -1.5, -0.55, 0.19);
        k.box([0.16, 0.06, 0.3], shade(paint, 0.7), { at: [s * 0.5, 0.36, -0.95], round: 0.02 });
        k.box([0.02, 0.05, 2.0], shade(paint, 0.65), { at: [s * 0.665, 0.24, 0], round: 0.01, finish: "sheen" });
        k.cyl(0.045, 0.02, wrecked ? dark : "#fff1c9", { at: [s * 0.4, 0.22, 1.29], rot: [Math.PI / 2, 0, 0], seg: 10, finish: lit });
      });
      k.box([0.9, 0.18, 0.6], shade(paint, 0.8), { at: [0, 0.5, -0.7], round: 0.06, finish: "sheen" });
      return true;
    }
    case "flash": {
      // Naboo's flash speeder: low and long with a pointed nose, the open cockpit sunk into it with its seat backs and a small windscreen,
      // a pod either side on its strut, small fins behind
      slab([[0, 1.5], [0.35, 1.1], [0.55, 0.3], [0.55, -1.1], [-0.55, -1.1], [-0.55, 0.3], [-0.35, 1.1]], 0.5, 0.3);
      k.box([0.66, 0.012, 0.86], "#1f1a16", { at: [0, 0.556, -0.32], round: 0.004 });
      k.pair((s) => k.box([0.26, 0.26, 0.07], "#5a3a2a", { at: [s * 0.17, 0.66, -0.62], rot: [-0.15, 0, 0], round: 0.035 }));
      k.cyl(0.45, 0.2, "#9fd4ea", { at: [0, 0.62, 0.18], arc: Math.PI * 0.6, start: -Math.PI * 0.3, open: true, seg: 12, finish: glass, scale: [1, 1, 0.45] });
      k.box([0.08, 0.012, 1.0], shade(paint, 0.7), { at: [0, 0.556, 0.75], finish: "sheen" });
      k.pair((s) => {
        k.capsule(0.13, 1.3, shade(paint, 0.85), { at: [s * 0.68, 0.3, -0.2], rot: [Math.PI / 2, 0, 0], finish: "sheen" });
        k.cyl(0.095, 0.02, glowColor, { at: [s * 0.68, 0.3, -0.99], rot: [Math.PI / 2, 0, 0], seg: 12, finish: lit });
        k.box([0.16, 0.04, 0.4], shade(paint, 0.75), { at: [s * 0.58, 0.32, -0.25], round: 0.012 });
        k.box([0.02, 0.18, 0.26], paint, { at: [s * 0.4, 0.62, -1.0], rot: [-0.35, 0, s * 0.25], round: 0.006, finish: "sheen" });
      });
      return true;
    }
    case "skiff": {
      // A cargo skiff (Jabba's, Boba Fett's): a long open deck with rails, a raised bow, a helm at the stern and engines under it
      k.box([1.6, 0.16, 3.4], paint, { at: [0, 0.32, 0], round: 0.04, finish: "sheen" });
      k.box([1.3, 0.14, 3.0], shade(paint, 0.65), { at: [0, 0.18, 0], round: 0.04 });
      for (let i = 0; i < 7; i++) k.box([1.5, 0.012, 0.02], shade(paint, 0.8), { at: [0, 0.405, -1.5 + i * 0.5] });
      k.box([1.4, 0.24, 0.5], paint, { at: [0, 0.42, 1.78], rot: [-0.35, 0, 0], round: 0.04, finish: "sheen" });
      k.pair((s) => {
        for (let i = 0; i < 6; i++) k.cyl(0.018, 0.5, dark, { at: [s * 0.76, 0.65, -1.5 + i * 0.6], seg: 5, finish: "sheen" });
        k.rod([s * 0.76, 0.9, -1.55], [s * 0.76, 0.9, 1.55], 0.02, dark, { seg: 5 });
        engine(s * 0.45, 0.12, -1.95, -1.2, 0.13);
      });
      k.box([0.36, 0.55, 0.3], dark, { at: [0, 0.68, -1.4], round: 0.04, finish: "sheen" });
      k.torus(0.13, 0.02, "#59636d", { at: [0, 1.0, -1.25], rot: [-0.4, 0, 0], seg: [5, 14], finish: "sheen" });
      k.box([0.2, 0.04, 0.12], C.amber, { at: [0, 0.92, -1.28], finish: lit });
      return true;
    }
    case "itt": {
      // The Empire's troop transport: an armoured box on repulsors, a sloped cab with a dark window band, doors down its sides, a turret
      // (tall enough to sit in: a seated rider's head under its roof and the feet above its floor, craftLayout)
      k.box([1.3, 0.95, 2.1], paint, { at: [0, 0.72, -0.15], round: 0.06, finish: "sheen" });
      k.box([1.24, 0.62, 0.62], paint, { at: [0, 0.58, 1.1], rot: [-0.4, 0, 0], round: 0.06, finish: "sheen" });
      k.box([1.0, 0.13, 0.04], "#14181d", { at: [0, 0.8, 1.36], rot: [-0.4, 0, 0], finish: glass });
      k.pair((s) => {
        for (const z of [-0.75, 0.1]) k.box([0.03, 0.62, 0.55], shade(paint, 0.72), { at: [s * 0.66, 0.7, z], finish: "sheen" });
        k.box([0.08, 0.1, 2.0], "#3a3f46", { at: [s * 0.62, 0.22, -0.1], round: 0.02, finish: "sheen" });
        k.box([0.02, 0.04, 1.9], "#3a3f46", { at: [s * 0.655, 1.0, -0.2], finish: "sheen" });
        k.cyl(0.04, 0.02, wrecked ? dark : "#fff1c9", { at: [s * 0.42, 0.36, 1.36], rot: [Math.PI / 2, 0, 0], seg: 10, finish: lit });
        engine(s * 0.42, 0.5, -1.45, -1.15, 0.14);
      });
      // (the roof hatch; the turret over it turns with its gunner's aim: craftLayout, GunMount)
      k.cyl(0.27, 0.04, shade(paint, 0.7), { at: [0, 1.2, 0.15], seg: 14, finish: "sheen" });
      k.box([1.0, 0.04, 0.08], "#3a3f46", { at: [0, 1.2, -1.0] });
      return true;
    }
    case "t47": {
      // The snowspeeder: a flat wedge, a notch between its two engine housings at the back, the cockpit forward, cannons either side of
      // the nose, orange bands (The Empire Strikes Back)
      // (deep enough that its crew sit in it, their heads under the canopy: craftLayout)
      slab([[0, 1.4], [0.32, 1.3], [0.9, -0.55], [0.9, -1.1], [0.22, -1.1], [0.16, -0.7], [-0.16, -0.7], [-0.22, -1.1], [-0.9, -1.1], [-0.9, -0.55], [-0.32, 1.3]], 0.5, 0.36);
      k.box([0.5, 0.012, 0.9], "#16120e", { at: [0, 0.556, 0.1], round: 0.004 });
      k.sphere(0.4, "#1b2a38", { at: [0, 0.5, 0.1], seg: [16, 10], half: true, scale: [0.8, 1.5, 1.25], finish: glass });
      k.box([0.3, 0.06, 0.5], shade(paint, 0.8), { at: [0, 0.56, -0.55], round: 0.02, finish: "sheen" });
      k.pair((s) => {
        k.box([0.12, 0.012, 1.0], wrecked ? dark : "#d9752b", { at: [s * 0.5, 0.557, -0.35], rot: [0, s * 0.27, 0] });
        k.cyl(0.17, 0.62, shade(paint, 0.82), { at: [s * 0.6, 0.32, -0.85], rot: [Math.PI / 2, 0, 0], seg: 14, finish: "sheen" });
        k.torus(0.17, 0.016, shade(paint, 0.6), { at: [s * 0.6, 0.32, -0.56], seg: [5, 14], finish: "sheen" });
        k.cyl(0.12, 0.02, glowColor, { at: [s * 0.6, 0.32, -1.165], rot: [Math.PI / 2, 0, 0], seg: 14, finish: lit });
        k.rod([s * 0.42, 0.24, 0.55], [s * 0.42, 0.24, 1.25], 0.028, dark, { seg: 6 });
        k.box([0.1, 0.07, 0.28], dark, { at: [s * 0.42, 0.24, 0.5], round: 0.02 });
        k.box([0.04, 0.012, 0.5], shade(paint, 0.7), { at: [s * 0.62, 0.557, 0.1], rot: [0, s * 0.27, 0] });
      });
      return true;
    }
    case "cloudcar": {
      // Bespin's twin-pod cloud car: two round pods side by side, a wing between them and an ion engine in the middle
      // (each pod big enough to sit in, its front a glass dome over the top half where the one in it is seen, head and shoulders, the legs
      // in the painted half under it, lined dark inside; 2026-12-06, the user: "barely their head exposed": craftLayout)
      const front: [number, number][] = [[0.55, -0.2], [0.55, 0.1], [0.52, 0.32], [0.45, 0.5], [0.33, 0.64], [0.17, 0.72], [0, 0.75]];
      const down = { start: -Math.PI / 2, arc: Math.PI };
      const R = Math.PI / 2;
      const trim = shade(paint, 0.7);
      k.pair((s) => {
        const pod = { at: [s * 0.74, 0.62, 0] as V3, rot: [R, 0, 0] as V3, seg: 20 };
        k.lathe([[0, -1.0], [0.16, -0.98], [0.33, -0.9], [0.45, -0.76], [0.52, -0.56], [0.55, -0.32], [0.55, -0.2]], paint, { ...pod, finish: "sheen" });
        k.lathe(front, paint, { ...pod, ...down, finish: "sheen" });
        k.lathe(front.map(([r, z]) => [r * 0.95, z] as [number, number]), "#23272d", { ...pod, ...down, finish: "cloth" });
        k.lathe(front, "#9fd4ea", { ...pod, start: Math.PI / 2, arc: Math.PI, finish: glass });
        k.cyl(0.54, 0.02, "#23272d", { at: [s * 0.74, 0.62, -0.2], rot: [R, 0, 0], seg: 20, finish: "cloth" });
        k.box([0.5, 0.03, 0.62], "#2c3036", { at: [s * 0.74, 0.18, 0.2] });
        k.box([0.36, 0.42, 0.06], "#3a3230", { at: [s * 0.74, 0.62, -0.15], round: 0.03 });
        k.torus(0.553, 0.018, trim, { at: [s * 0.74, 0.62, -0.2], seg: [5, 24], finish: "sheen" });
        k.torus(0.553, 0.018, trim, { at: [s * 0.74, 0.62, -0.62], scale: [0.95, 0.95, 1], seg: [5, 24], finish: "sheen" });
        // the twin blasters under the pod, the tail fin swept back over it
        k.pair((g) => k.rod([s * 0.74 + g * 0.1, 0.12, -0.1], [s * 0.74 + g * 0.1, 0.12, 0.85], 0.026, dark, { seg: 6 }));
        k.box([0.24, 0.06, 0.3], dark, { at: [s * 0.74, 0.12, -0.05], round: 0.02 });
        k.box([0.03, 0.32, 0.42], trim, { at: [s * 0.74, 1.18, -0.62], rot: [-0.45, 0, 0], round: 0.01, finish: "sheen" });
      });
      k.box([1.0, 0.14, 0.7], shade(paint, 0.85), { at: [0, 0.62, -0.1], round: 0.04, finish: "sheen" });
      engine(0, 0.62, -0.85, 0.25, 0.2);
      return true;
    }
    case "koro": {
      // Zam Wesell's Koro-2: a teardrop body with the cockpit at its back and two long prongs reaching forward (Attack of the Clones)
      k.capsule(0.3, 0.7, paint, { at: [0, 0.42, -0.45], rot: [Math.PI / 2, 0, 0], scale: [1, 0.75, 1], finish: "sheen" });
      k.sphere(0.34, "#1b2a38", { at: [0, 0.58, -0.55], seg: [14, 10], half: true, scale: [1, 1.62, 1.2], finish: glass });
      k.pair((s) => {
        k.rod([s * 0.2, 0.38, -0.15], [s * 0.28, 0.36, 1.35], 0.07, paint, { seg: 8, finish: "sheen" });
        k.sphere(0.05, glowColor, { at: [s * 0.28, 0.36, 1.4], seg: [8, 6], finish: lit });
        k.box([0.02, 0.22, 0.3], shade(paint, 0.8), { at: [s * 0.16, 0.6, -0.95], rot: [-0.3, 0, s * 0.3], finish: "sheen" });
      });
      k.cyl(0.08, 0.02, glowColor, { at: [0, 0.42, -1.12], rot: [Math.PI / 2, 0, 0], seg: 10, finish: lit });
      return true;
    }
    case "bongo": {
      // A Gungan bongo (The Phantom Menace): a body like a squid's, three bubble canopies along its back, fins round it like a
      // cuttlefish's, and the tentacle-fins that drive it trailing behind
      // (tall enough over a seated rider, and deep enough under one that the feet stay in it, a bubble over each seat: craftLayout;
      // 2026-12-06, the user: "legs poking out")
      k.capsule(0.42, 1.5, paint, { at: [0, 0.42, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.85, 1], finish: "sheen" });
      [-0.65, -0.1, 0.45].forEach((z, i) => k.sphere(i === 1 ? 0.3 : 0.28, "#9fd8e8", { at: [0, 0.72, z], seg: [12, 8], half: true, scale: [1, 1.45, 1.1], finish: glass }));
      k.pair((s) => {
        k.box([0.5, 0.03, 1.4], shade(paint, 0.85), { at: [s * 0.55, 0.4, 0], rot: [0, 0, s * -0.15], round: 0.012, finish: "sheen" });
        for (let i = 0; i < 3; i++) k.rod([s * 0.12 * (i - 1), 0.42, -1.05], [s * (0.18 + 0.2 * i), 0.36 - 0.05 * i, -2.1 - 0.15 * i], 0.05 - i * 0.01, shade(paint, 0.75), { seg: 6, finish: "sheen" });
      });
      k.sphere(0.12, glowColor, { at: [0, 0.4, 1.12], seg: [8, 6], finish: lit });
      return true;
    }
    case "aquadon": {
      // A submersible (house rule): a fat round hull the crew sits inside (2026-10-30: big enough to hold them seated, craftLayout), a broad
      // window at its nose where the pilot is seen, a fin on its back, a lit screw behind (2026-12-06: the bow's upper half glass, over the
      // pilot's head and shoulders, the lower half painted and lined dark, the cabin behind a bulkhead)
      const bow: [number, number][] = [[0.6, 0.15], [0.6, 0.55], [0.57, 0.75], [0.49, 0.92], [0.36, 1.06], [0.19, 1.14], [0, 1.16]];
      const hull = { at: [0, 0.62, 0] as V3, rot: [Math.PI / 2, 0, 0] as V3, seg: 20 };
      k.lathe([[0, -1.35], [0.2, -1.32], [0.4, -1.22], [0.54, -1.02], [0.6, -0.75], [0.6, 0.15]], paint, { ...hull, finish: "sheen" });
      k.lathe(bow, paint, { ...hull, start: -Math.PI / 2, arc: Math.PI, finish: "sheen" });
      k.lathe(bow.map(([r, z]) => [r * 0.95, z] as [number, number]), "#23272d", { ...hull, start: -Math.PI / 2, arc: Math.PI, finish: "cloth" });
      k.lathe(bow, "#7fc4e0", { ...hull, start: Math.PI / 2, arc: Math.PI, finish: glass });
      k.cyl(0.59, 0.02, "#23272d", { at: [0, 0.62, 0.15], rot: [Math.PI / 2, 0, 0], seg: 20, finish: "cloth" });
      k.box([0.6, 0.03, 0.75], "#2c3036", { at: [0, 0.21, 0.55] });
      k.torus(0.603, 0.02, shade(paint, 0.7), { at: [0, 0.62, 0.15], seg: [5, 24], finish: "sheen" });
      k.box([0.04, 0.4, 0.55], shade(paint, 0.7), { at: [0, 1.36, -0.35], round: 0.02, finish: "sheen" });
      k.pair((s) => k.box([0.5, 0.04, 0.3], shade(paint, 0.7), { at: [s * 0.65, 0.5, -0.9], round: 0.012, finish: "sheen" }));
      k.torus(0.3, 0.045, dark, { at: [0, 0.62, -1.42], seg: [6, 16], finish: "sheen" });
      k.cyl(0.22, 0.02, glowColor, { at: [0, 0.62, -1.43], rot: [Math.PI / 2, 0, 0], seg: 12, finish: lit });
      return true;
    }
    case "hydro": {
      // A hydrospeeder (house rule): a speeder bike's body on a hull that skims the water, a spray vane at the stern
      k.box([0.55, 0.16, 1.7], paint, { at: [0, 0.14, 0], round: 0.07, finish: "sheen" });
      k.capsule(0.16, 0.9, shade(paint, 0.9), { at: [0, 0.3, 0.15], rot: [Math.PI / 2, 0, 0], finish: "sheen" });
      k.box([0.24, 0.08, 0.5], "#2a2420", { at: [0, 0.38, -0.3], round: 0.03 });
      k.rod([-0.25, 0.55, 0.35], [0.25, 0.55, 0.35], 0.016, dark, { seg: 5 });
      engine(0, 0.2, -1.1, -0.6, 0.13);
      k.box([0.5, 0.2, 0.03], shade(paint, 0.8), { at: [0, 0.28, -1.0], round: 0.01, finish: "sheen" });
      return true;
    }
    case "xj6": {
      // Anakin's yellow airspeeder: two long turbojets out in front, joined by a glowing binder, towing the open cockpit behind them
      k.pair((s) => {
        engine(s * 0.32, 0.42, 0.2, 1.8, 0.15, paint);
        k.cyl(0.11, 0.02, "#111317", { at: [s * 0.32, 0.42, 1.81], rot: [Math.PI / 2, 0, 0], seg: 12 });
        k.rod([s * 0.32, 0.42, 0.3], [s * 0.14, 0.42, -0.2], 0.03, dark, { seg: 5 });
      });
      k.rod([-0.3, 0.42, 1.3], [0.3, 0.42, 1.3], 0.012, glowColor, { seg: 5, finish: lit });
      // (the tub deep and long enough that the pilot's feet are in its nose, not hanging under it, the chest and head over its rim;
      // 2026-12-06, the user: "legs poking out of the bottom": craftLayout)
      k.capsule(0.28, 1.0, paint, { at: [0, 0.42, -0.6], rot: [Math.PI / 2, 0, 0], scale: [1.15, 0.85, 1], finish: "sheen" });
      k.box([0.4, 0.03, 0.9], "#2a2420", { at: [0, 0.652, -0.62], round: 0.012 });
      k.cyl(0.3, 0.14, "#9fd4ea", { at: [0, 0.72, -0.3], arc: Math.PI * 0.6, start: -Math.PI * 0.3, open: true, seg: 10, finish: glass, scale: [1, 1, 0.45] });
      k.box([0.02, 0.22, 0.3], paint, { at: [0, 0.72, -1.2], rot: [-0.4, 0, 0], finish: "sheen" });
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// People. What a species looks like is read from the rules data (`species`: skin, hair and eye
// colours, average height and its "distinctions": lekku, montrals, horns, tusks, fur, antennae,
// large eyes, head tentacles, ...), fetched once; what someone wears comes from what they do.
// ---------------------------------------------------------------------------------------------

interface SpeciesRecord { name: string; skinColorOptions?: string; hairColorOptions?: string; eyeColorOptions?: string; distinctions?: string; heightAverage?: string; heightRollMod?: string; size?: string; appearance?: string }

export interface Look {
  skin: string[];
  hair: string[];
  eyes: string[];
  scale: number;
  bulk: number;
  fur: boolean;
  scales: boolean;
  carapace: boolean;
  lekku: boolean;
  montrals: boolean;
  headTails: boolean;
  horns: number;
  hornsDown: boolean;
  tusks: boolean;
  snout: "" | "short" | "long" | "trunk" | "beak" | "muzzle" | "pig";
  eyeSize: "small" | "big" | "side";
  eyeCount: number;
  eyeStalks: boolean;
  glowEyes: boolean;
  antennae: boolean;
  ears: "" | "pointed" | "large" | "long" | "floppy";
  headTentacles: boolean;
  faceTentacles: boolean;
  mane: boolean;
  wings: boolean;
  arms: number;
  tail: boolean;
  head: "round" | "cone" | "cranium" | "dome" | "long" | "flat" | "hammer";
  longNeck: boolean;
  hunched: boolean;
  mask: "" | "rebreather" | "wraps" | "bone" | "goggles";
  hooded: boolean;
  slug: boolean;
  crest: boolean;
  spines: boolean;
  tattoos: boolean;
  // Markings on the face, read from what the books say of the species (its distinctions and the sentences of its text about its colouring: the server's `appearance`)
  marks?: Marks;
  // A droid built like a person: a metal head with lit eyes
  machine?: boolean;
  // (2026-11-05, tools/blender/build-species.py) the species' own sculpted head in figures/species.glb (SPECIES_HEADS), and the sculpted horns it wears
  speciesHead?: string;
  hornStyle?: "crown" | "curl" | "sweep";
  // (2026-11-30) horns that only one sex has, where the rules text says so (a Chagrian's "Horns (male)")
  hornSex?: "male" | "female";
}

// The species with a head of their own (species.glb `sphead_<key>`): where its eyes are (x, y, z, radius; the left is the mirror) and what of the
// code's own additions it already has (shared/art/speciesHeads.json, written by the script)
// (2026-11-29, the user: "we also have other species that have not had real facial textures/meshes made yet": nineteen more, the atlas now 5 by 5. `eyes` is a pair
// (x, y, z, radius of the left; the right the mirror), and for a Gran a third eye after it (its x, y, z, radius). `drops` are the code's own
// additions the head has in itself or must not be given (ears, a snout, tusks, antennae, eye stalks, face tentacles, a crest); `tusks`, where the code draws them hanging
// from the head (x, y, z of the right one's root, and its length))
// (2026-11-30, ten more, the atlas 6 by 6: a Talz's eyes are two pairs (the second pair's x is not 0); a head's regions are 0 bare skin, 1 horn and 3 fur (drawn in the fur
// finish, in the hair's colour, with the shells over it); `parts` are what grows out of the head, made for it in species.glb (a Chagrian's lethorns and horns, a Gotal's
// head cones ...): `pair` drawn mirrored too, `horns` only where the species has horns)
export interface HeadPart { name: string; pair?: boolean; horns?: boolean }
export const SPECIES_HEADS: Record<string, { cell: number[]; eyes: number[]; drops: string[]; tusks?: number[]; parts?: HeadPart[] }> = speciesHeadsJson;
const SPECIES_HEAD_OF: Record<string, string> = {
  "mon calamari": "moncal", rodian: "rodian", trandoshan: "trandoshan", besalisk: "besalisk", sullustan: "sullustan", toydarian: "toydarian",
  duros: "duros", bith: "bith", ithorian: "ithorian", quarren: "quarren", kaminoan: "kaminoan", neimoidian: "neimoidian", geonosian: "geonosian",
  gungan: "gungan", aqualish: "aqualish", nautolan: "nautolan", weequay: "weequay", "pau'an": "pauan",
  nikto: "nikto", dug: "dug", abyssin: "abyssin", karkarodon: "karkarodon", pyke: "pyke", muun: "muun", gran: "gran",
  talz: "talz", ortolan: "ortolan", gotal: "gotal", selkath: "selkath", kubaz: "kubaz", chagrian: "chagrian", arcona: "arcona", "sith pureblood": "sith",
  rakata: "rakata", kaleesh: "kaleesh",
};

const HUMAN_TONES = ["#f1d3b8", "#e0b897", "#c99a6e", "#a8754b", "#7a4f32", "#53351f"];
const COLOR_WORDS: [RegExp, string][] = [
  [/light blue|pale blue|bluish/, "#8fb6e8"], [/dark blue|deep blue/, "#2f4f8f"], [/blue/, "#4a78c2"], [/turquoise|teal|cyan/, "#3fa9a8"],
  [/light green|pale green/, "#9cc48a"], [/dark green|deep|drag green/, "#3c5e34"], [/olive/, "#6f7a3e"], [/green/, "#5f8f4e"],
  [/dark brown/, "#4e3420"], [/light brown/, "#a07a52"], [/brown|chestnut/, "#7a5233"], [/mahogany/, "#6e3a26"], [/ebony/, "#3a2a22"],
  [/dark gr[ae]y|slate/, "#4f545b"], [/silver/, "#b8c0c8"], [/gr[ae]y/, "#8a8f96"],
  [/orange/, "#d27d3c"], [/salmon/, "#e48e74"], [/light pink|pale pink/, "#f0c4c4"], [/pink/, "#e3a3a8"], [/crimson|scarlet/, "#9b1c2c"], [/red/, "#b9423c"],
  [/purple|violet|magenta/, "#7e5aa6"], [/gold|golden/, "#d4a94a"], [/yellow/, "#d6c057"], [/tan|cream|beige/, "#c7a17a"],
  [/chalk|white|pale|clear|translucent/, "#e8e4dc"], [/black|dark/, "#2a2a2e"], [/blond/, "#d9c27a"], [/auburn/, "#8a3a22"], [/amber|hazel/, "#b8862f"],
];

// The colours named in a list such as "Blue, brown, dark grey, green, or striped"
// (skin of these colours is not the flat colour of a paint: a red skin is a deep warm red, an orange one terracotta, a yellow one ochre)
const SKIN_WORDS: [RegExp, string][] = [[/orange/, "#c9733f"], [/yellow/, "#d4b455"], [/crimson|scarlet/, "#8f2a2c"], [/red/, "#a6382e"]];
function colorsIn(text = "", skin = false): string[] {
  // (2026-11-30: "Light to dark blue", a Chagrian's skin, is that colour from light to dark, not a person's tones: read as "light blue, blue, dark blue". "Light to dark
  // tones" are still a person's)
  const t = text.toLowerCase().replace(/light to dark (?!tones)([a-z]+)/g, "light $1, $1, dark $1");
  if (!t || /^none|varies|variable/.test(t)) return [];
  if (/light to dark|tones/.test(t)) return /pale|light tones/.test(t) && !/dark/.test(t) ? HUMAN_TONES.slice(0, 3) : HUMAN_TONES;
  // (2026-11-30, an Ortolan's skin and fur, "Light colors": no colour is named, so the pale ones of the palette, a pale blue first. Before, nothing was read, and the
  // Ortolan was drawn in a person's skin tones with no fur)
  if (/^light colou?rs$/.test(t.trim())) return ["#8fb6e8", "#9cc48a", "#f0c4c4", "#c7a17a"];
  // (2026-11-05, Zabrak: "Pale to dark brown, red, orange and yellow": a range of skin tones is the tones between its ends, and what follows are colours of their own)
  const span = skin ? t.match(/^\s*(?:pale|light|fair)\s+to\s+(dark brown|deep brown|brown)\b/) : null;
  if (span) return [...HUMAN_TONES.slice(0, /dark|deep/.test(span[1]) ? 5 : 4), ...colorsIn(t.slice(span[0].length), true)];
  const out: string[] = [];
  const words = skin ? [...SKIN_WORDS, ...COLOR_WORDS] : COLOR_WORDS;
  for (const part of t.split(/,|\bor\b|\band\b|\bto\b|;|\(/)) {
    const found = words.find(([re]) => re.test(part));
    if (found && !out.includes(found[1])) out.push(found[1]);
  }
  return out;
}

const inches = (text = "") => {
  const m = text.match(/(\d+)'\s*(\d+)?/);
  return m ? Number(m[1]) * 12 + Number(m[2] ?? 0) : 0;
};

// Markings on a face (2026-11-29, the user: "enhance the facial textures of other NPCs ... species markings"): a family of patterns, three of each (tools/build-head-textures.mjs
// MARKS, in textures/figure/marks/marks.webp), and the colours they come in. Read from the books: "white pigmentation on their faces" (a Togruta's white), "facial tattoos" (ink
// lines: a Zabrak, a Rattataki, a Sith), a "geometrically repeated tattoo" (a Mirialan's rows of diamonds), the tattoos of a clan (a Kiffar's stripe), "yellow markings" on the
// forehead and cheeks (a Pantoran's)
export type MarkFamily = "pigment" | "ink" | "geometric" | "stripe" | "dots";
export const MARK_FAMILIES: MarkFamily[] = ["pigment", "ink", "geometric", "stripe", "dots"];
export interface Marks { family: MarkFamily; colors: string[] }
export function marksOf(text: string): Marks | undefined {
  const t = text.toLowerCase();
  if (/white pigmentation on (their|the) faces?|white (facial )?markings on (their|the) faces?/.test(t)) return { family: "pigment", colors: ["#f2eee6"] };
  if (/qukuuf|tattoos?.{0,60}\bclan\b|\bclan\b.{0,60}tattoo/.test(t)) return { family: "stripe", colors: ["#d9b13c", "#1d1f24"] };
  if (/yellow markings/.test(t)) return { family: "dots", colors: ["#e3bf45"] };
  if (/geometric.{0,30}tattoo/.test(t)) return { family: "geometric", colors: ["#1e2230", "#2a1f2c"] };
  if (/tattoo/.test(t)) return { family: "ink", colors: ["#16181c", "#3a1414"] };
  return undefined;
}

export function lookOf(record?: SpeciesRecord): Look {
  const d = (record?.distinctions ?? "").toLowerCase();
  const name = (record?.name ?? "").toLowerCase();
  const roll = (record?.heightRollMod ?? "").match(/(\d+)d(\d+)/);
  const tall = inches(record?.heightAverage) + (roll ? (Number(roll[1]) * (Number(roll[2]) + 1)) / 2 : 0);
  const fallback = /small/i.test(record?.size ?? "") ? 42 : /tiny/i.test(record?.size ?? "") ? 14 : 67;
  const fur = /\bfur|furry|hair covered|furred|covered in fur|lagomorph|lupine|lion-like/.test(d);
  const skin = colorsIn(record?.skinColorOptions, true);
  const hair = colorsIn(record?.hairColorOptions);
  return {
    skin: skin.length ? skin : HUMAN_TONES,
    hair,
    eyes: colorsIn(record?.eyeColorOptions),
    scale: Math.max(0.3, Math.min(1.45, (tall || fallback) / 67)),
    bulk: /brawny|stocky|imposing|large frame|massive|bulbous|thick skull|great physical|porcine/.test(d) ? 1.22 : /spindly|long limbs|slender|skeletal|very tall/.test(d) ? 0.85 : 1,
    fur,
    scales: /scal|reptil/.test(d),
    carapace: /carapace|chitin|exoskeleton|insectoid/.test(d),
    lekku: /lekku/.test(d),
    montrals: /montral/.test(d),
    headTails: /head-tails/.test(d),
    horns: /single horn/.test(d) ? 1 : /small horns|chin horns|two transparent horns|horns or horn spots|head cones/.test(d) ? 2 : /horns/.test(d) ? 5 : 0,
    hornsDown: /iktotchi/.test(name),
    tusks: /tusk/.test(d),
    snout: /porcine/.test(d) ? "pig" : /trunk/.test(d) ? "trunk" : /beak/.test(d) ? "beak" : /lion-like|lupine|muzzle|canine(?! teeth)/.test(d) ? "muzzle" : /long snout|goat-like snout|prehensile snout|long pointed faces/.test(d) ? "long" : /snout/.test(d) ? "short" : fur ? "muzzle" : "",
    eyeSize: /goggle-like eyes/.test(d) ? "side" : /large.{0,20}eyes|bulbous eyes|large red eyes/.test(d) ? "big" : "small",
    eyeCount: /single eye/.test(d) ? 1 : /three eyes/.test(d) ? 3 : /four eyes/.test(d) ? 4 : /six eyes/.test(d) ? 6 : 2,
    eyeStalks: /eye stalks|stalk eyes/.test(d),
    glowEyes: /glowing.{0,10}eyes/.test(d) || /glowing/.test((record?.eyeColorOptions ?? "").toLowerCase()),
    antennae: /antenna/.test(d),
    ears: /long ears/.test(d) ? "long" : /floppy ears/.test(d) ? "floppy" : /large ears|large, pointed ears|sloping, large ears|large pointed ears/.test(d) ? "large" : /pointed ears|elongated ears/.test(d) ? "pointed" : "",
    headTentacles: /head tentacles|head-tendrils|snake-like "hair"|tendrils/.test(d),
    faceTentacles: /tentacle facial|tentacles that protrude|cheek tendrils/.test(d),
    mane: /lion-like|large beards/.test(d),
    wings: /wings|winged/.test(d),
    arms: /four arms|two pairs of arms/.test(d) ? 4 : 2,
    tail: /tail/.test(d),
    head: /curved neck/.test(d) ? "hammer" : /cone-like skull/.test(d) ? "cone" : /large cranium|large heads/.test(d) ? "cranium" : /domed heads/.test(d) ? "dome" : /elongated heads|elongated, tapered skull/.test(d) ? "long" : /flat\s+heads|horizontal.{0,20}head/.test(d) ? "flat" : "round",
    longNeck: /long necks/.test(d),
    hunched: /hunch/.test(d),
    mask: /wrappings/.test(d) ? "wraps" : /rebreather|breathing apparatus/.test(d) ? "rebreather" : /bone masks/.test(d) ? "bone" : /protective eyewear/.test(d) ? "goggles" : "",
    hooded: /^jawa$/.test(name),
    slug: /slug-like/.test(d),
    crest: /crest|ridged skull|bony and ridged/.test(d),
    spines: /spine|bone spurs|spurs|frills/.test(d),
    tattoos: /tattoo/.test(d),
    marks: marksOf(`${d} ${record?.appearance ?? ""}`),
    speciesHead: SPECIES_HEAD_OF[name],
    hornStyle: /iktotchi/.test(name) ? "sweep" : /devaronian/.test(name) ? "curl" : /single horn|small horns|chin horns|two transparent horns|horns or horn spots/.test(d) ? undefined : /horns/.test(d) ? "crown" : undefined,
    hornSex: /horns \(males?\)/.test(d) ? "male" : /horns \(females?\)/.test(d) ? "female" : undefined,
  };
}

// The species of the rules data, fetched once for the whole map
export const useSpecies = (() => {
  let started = false;
  const listeners = new Set<() => void>();
  let looks: Record<string, Look> = {};
  const load = () => {
    if (started || typeof fetch === "undefined") return;
    started = true;
    fetch("/api/sw5e/species?fields=name,skinColorOptions,hairColorOptions,eyeColorOptions,distinctions,heightAverage,heightRollMod,size,appearance")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: SpeciesRecord[] | { data?: SpeciesRecord[] }) => {
        const list = Array.isArray(rows) ? rows : rows.data ?? [];
        looks = Object.fromEntries(list.map((row) => [row.name.toLowerCase(), lookOf(row)]));
        listeners.forEach((l) => l());
      })
      .catch(() => {
        started = false;
      });
  };
  return function useSpeciesLooks(): Record<string, Look> {
    const [, redraw] = useState(0);
    useEffect(() => {
      load();
      const l = () => redraw((n) => n + 1);
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    }, []);
    return looks;
  };
})();

// What someone wears and carries
// A loaded model for a place on a body (interiors/gear.ts `wantsOf` says which; `scale` is how large)
export interface Attach {
  // The model's name (gear.ts), to tell one figure's gear from another's
  id: string;
  slot: Slot;
  geometry: THREE.BufferGeometry;
  scale: number;
  // The point of the model's own frame the hand closes on (its `grip` socket), where it has one, and where the second hand does
  grip?: [number, number, number];
  offHand?: [number, number, number];
  // Where its shots leave (its `muzzle` socket), where it has one; else the middle of its front end
  muzzle?: [number, number, number];
  // Where the eye looks along it (its `eye` socket), where it has one
  eye?: [number, number, number];
  // The model's name in the catalogue, for what is fitted to the body (a mask, an amulet)
  name?: string;
}
export interface Outfit {
  // The weight of armour worn (pauldrons, a heavier plate): from what the character wears
  weight?: "light" | "medium" | "heavy";
  garment: "tunic" | "robe" | "armor" | "jacket" | "vest" | "apron" | "coat" | "labcoat" | "flightsuit" | "overalls" | "uniform" | "rags" | "bare";
  top: string;
  bottom: string;
  accent: string;
  head: "" | "trooper" | "scout" | "pilot" | "tiepilot" | "hood" | "cap" | "bounty" | "guard" | "helmet" | "deathtrooper" | "navy" | "bubble" | "hazmat" | "dive" | "rebel";
  hand: "" | "pistol" | "rifle" | "saber" | "saber2" | "pike" | "gaffi" | "vibro" | "axe" | "bowcaster" | "bow" | "tool" | "tray" | "datapad" | "staff" | "play" | "throw";
  blade?: string;
  armor?: string;
  cape?: string;
  belt?: boolean;
  pack?: boolean;
  bandolier?: boolean;
  // A sealed suit worn (a flightsuit's cut with its own helmet, pack and fittings), gloves, and boots (2026-10-21)
  suit?: SuitStyle;
  gloves?: "plain" | "shock";
  boots?: "plain" | "rocket";
  // How a saber in the hand is fought with (interiors/saberplay.ts): what is drawn in the hands besides the wielded model (a second blade, a lash)
  kit?: SaberKit;
  // The costume kit drawn over the body (2026-11-29, tools/blender/build-armour.py: models.tsx costumeKit), and its second colour (a vest, tabards, the clan's mark on
  // Mandalorian plates); `accent` is its trim (the stripe down a smuggler's trousers, a pilot's helmet's paint)
  costume?: CostumeStyle;
  second?: string;
}

const TOPS = ["#7a4b2a", "#5b6b8a", "#8a7a62", "#4f6b4a", "#7d3b4a", "#3d4856", "#a0826a", "#6a5a7a", "#9a6a3a", "#4a6a7a"];
const BOTTOMS = ["#3d4856", "#2b2f36", "#5a4a3a", "#4a4f3a", "#3a3530"];

// Clothes by what someone is (a stat block's name, an occupant's role), varied by their name
export function outfitOf(name: string, role = "", look?: Look, force?: { blade: string } | null): Outfit {
  const n = `${name} ${role}`.toLowerCase();
  const top = pickOf(TOPS, name || role);
  const bottom = pickOf(BOTTOMS, name || role, 3);
  const base = { top, bottom, accent: pickOf(["#c8a24a", "#9a3a2a", "#3a6a9a", "#5a8a4a"], name, 5), head: "" as Outfit["head"], hand: "" as Outfit["hand"] };
  const white = "#e9edf0";
  // (one who uses the Force: Jedi-style robes, the tunic wrapped, tabards and an obi of a deeper shade; darker for one of the dark side)
  if (force) {
    const dark = /sith|dark|inquisitor/.test(n);
    const top = dark ? pickOf(["#18181b", "#2b2522", "#3a1d22"], name) : pickOf(["#d9cdb4", "#cbbd9e", "#6b4f36", "#4a3626"], name);
    return { ...base, garment: "robe", top, bottom: dark ? "#141416" : "#3a2c20", head: "", hand: "saber", blade: force.blade, belt: true, costume: "jedi", second: shade(top, dark ? 1.35 : 0.84) };
  }
  if (/death trooper/.test(n)) return { ...base, garment: "armor", armor: "#2a2d32", head: "deathtrooper", hand: "rifle", costume: "trooper" };
  if (/purge trooper/.test(n)) return { ...base, garment: "armor", armor: "#202226", accent: "#9b1c2c", head: "helmet", hand: "staff", costume: "trooper" };
  if (/navy pilot|tie pilot/.test(n)) return { ...base, garment: "flightsuit", top: "#1d1f24", bottom: "#1d1f24", head: "tiepilot", hand: "pistol", costume: "tiepilot" };
  if (/navy trooper/.test(n)) return { ...base, garment: "uniform", top: "#4a4f57", bottom: "#2b2f36", head: "navy", hand: "pistol", belt: true, costume: "imperial" };
  if (/trooper|stormtrooper|clone/.test(n)) {
    const scout = /scout/.test(n);
    return { ...base, garment: "armor", armor: /shore/.test(n) ? "#d9cfb8" : white, head: scout ? "scout" : "trooper", hand: scout ? "pistol" : /flame/.test(n) ? "tool" : "rifle", pack: /jump|flame|heavy|demolition/.test(n), accent: /captain|headhunter/.test(n) ? "#d97a2b" : base.accent, costume: "trooper" };
  }
  // (a Rebel soldier: a padded vest over a shirt, an open helmet)
  if (/rebel|resistance|commando/.test(n)) return { ...base, garment: "tunic", top: pickOf(["#7d8a96", "#8a8070", "#6a7a5a"], name), bottom: pickOf(["#4a4f3a", "#3d4856"], name, 2), head: pickOf(["rebel", "rebel", ""], name, 3) as Outfit["head"], hand: "rifle", costume: "rebel", second: pickOf(["#3d4856", "#4a4f3a", "#2b2f36"], name, 4) };
  if (/grand admiral/.test(n)) return { ...base, garment: "uniform", top: white, bottom: white, head: "cap", hand: "", belt: true, costume: "imperial" };
  if (/royal guard|senate guard|shadow guard|guard champion|guard sentinel/.test(n)) {
    const color = /senate/.test(n) ? "#2f4f8f" : /shadow/.test(n) ? "#1d1f24" : "#9b1c2c";
    return { ...base, garment: "robe", top: color, bottom: color, head: "guard", hand: "pike", cape: color };
  }
  if (/inquisitor/.test(n)) return { ...base, garment: "armor", armor: "#1d1d22", accent: "#9b1c2c", head: "", hand: "saber2", blade: "#ff4040", costume: "mando", second: "#9b1c2c" };
  if (/sith|dark lord|dark side/.test(n)) return { ...base, garment: "robe", top: "#18181b", bottom: "#18181b", head: "hood", hand: "saber", blade: "#ff4040", costume: "jedi", second: "#26262b" };
  if (/jedi/.test(n)) {
    const top = pickOf(["#d9cdb4", "#cbbd9e", "#e2d8c2"], name, 3);
    return { ...base, garment: "robe", top, bottom: "#6b4f36", head: "", hand: "saber", blade: pickOf(["#7fe3ff", "#6ef08a"], name), costume: "jedi", second: shade(top, 0.86) };
  }
  if (/officer|isb|commander|admiral|moff|captain/.test(n) || role === "officer" || role === "leader") return { ...base, garment: "uniform", top: /isb/.test(n) ? "#1d1f24" : "#56624f", bottom: "#2b2f36", head: "cap", hand: "pistol", belt: true, costume: "imperial" };
  if (/gamorrean/.test(n)) return { ...base, garment: "bare", top: "#5a4a3a", head: "", hand: "axe", bandolier: true, belt: true };
  if (/trandoshan/.test(n)) return { ...base, garment: "flightsuit", top: "#c9b26a", bottom: "#c9b26a", head: "", hand: "rifle", costume: "spacer", second: "#8a7a42" };
  if (/tusken/.test(n)) return { ...base, garment: "robe", top: "#b9a07a", bottom: "#8a7356", head: "", hand: "gaffi", belt: true, bandolier: true };
  if (/wookiee/.test(n) || (look?.fur && look.scale > 1.2)) return { ...base, garment: "bare", head: "", hand: /hunter|berserker/.test(n) || role === "mercenary" ? "bowcaster" : "", bandolier: true };
  if (/jawa/.test(n) || look?.hooded) return { ...base, garment: "robe", top: "#6b4f36", bottom: "#5a4230", head: "hood", hand: /tinkerer/.test(n) ? "tool" : "pistol", belt: true, bandolier: true };
  if (/kolkpravis/.test(n)) return { ...base, garment: "armor", armor: "#6b4f36", head: "helmet", hand: "axe", costume: "merc" };
  if (/monk|priest|acolyte|scholar|archivist|sage/.test(n)) return { ...base, garment: "robe", top: pickOf(["#8a7a62", "#5a4a6a", "#4a5a6a"], name), bottom: "#3a3530", head: "hood", hand: "" };
  // (Mandalorian plates, a T of a visor, the clan's colour on them; a bounty hunter's the same plates under a helmet of their own)
  if (/bounty hunter|headhunter|mandalorian/.test(n)) return { ...base, garment: "armor", armor: pickOf(["#5f6f5a", "#8a8f96", "#6b4f36", "#3f5f7a"], name), head: "bounty", hand: "rifle", cape: pickOf(["#3a3530", "#5a2a2a"], name), pack: true, costume: /mandalorian/.test(n) ? "mando" : pickOf(["mando", "merc"] as CostumeStyle[], name, 6), second: pickOf(["#9b2a2a", "#d9b13c", "#2f4f8f", "#2b2f36"], name, 3) };
  if (/mercenar/.test(n)) return { ...base, garment: "armor", armor: pickOf(["#6f7448", "#59636d", "#7a5a3a"], name), head: pickOf(["helmet", ""], name) as Outfit["head"], hand: "rifle", costume: "merc", second: pickOf(["#9b2a2a", "#3a3530"], name, 3) };
  if (/guard|sentry|sentries|constable|watch|security|patrol|warden|enforcer/.test(n)) return { ...base, garment: "armor", armor: pickOf(["#59636d", "#4a5a6a", "#7b8794"], role || name), head: "helmet", hand: "rifle", costume: "merc", second: "#2b2f36" };
  if (/bartender|barkeep|cook|chef/.test(n)) return { ...base, garment: "apron", accent: "#e8dcc0", hand: /bartender|barkeep/.test(n) ? "tray" : "" };
  if (/medic|doctor|surgeon|healer/.test(n)) return { ...base, garment: "labcoat", top: white, bottom: "#5b6b8a", head: "", hand: "datapad" };
  if (/dignitary|governor|regent|queen|king|prince|duke|baron|chancellor/.test(n)) return { ...base, garment: "robe", top: pickOf(["#5a2a6a", "#7a2a3a", "#2a4a6a"], name), bottom: "#2b2f36", accent: "#d8b45a", head: "", hand: "", cape: pickOf(["#3a1a4a", "#6a1a2a"], name), belt: true };
  if (/chamberlain|steward|herald/.test(n)) return { ...base, garment: "coat", top: "#3a2a4a", accent: "#d8b45a", head: "", hand: "datapad", belt: true };
  if (/croupier/.test(n)) return { ...base, garment: "vest", top: "#e8e0d0", accent: "#9a2a3a", hand: "", belt: true };
  if (/mechanic|engineer|technician|tinker|repair|attendant|outfitter/.test(n)) {
    const top = pickOf(["#a0703a", "#5a6a7a", "#7a7a5a"], name);
    return { ...base, garment: "overalls", top, bottom: "", head: "", hand: "tool", belt: true, costume: "spacer", second: shade(top, 0.72) };
  }
  if (/dockmaster|ticket|clerk|agent|official/.test(n)) return { ...base, garment: "coat", top: pickOf(["#3d4856", "#4a3a3a"], name), accent: "#f0a03c", head: "cap", hand: "datapad" };
  // (a pilot in a flight suit, its flak vest and the box of its life support; the helmet on now and then)
  if (/pilot/.test(n)) return { ...base, garment: "flightsuit", top: pickOf(["#d9752b", "#d9752b", "#6b4f36", "#4a5a3a"], name), bottom: "", head: pickOf(["", "pilot"], name, 3) as Outfit["head"], hand: "pistol", belt: true, costume: "pilot", second: "#e9e4d8", accent: pickOf(["#b9423c", "#d9b13c", "#2f4f8f"], name, 4) };
  // (a smuggler's open vest over a shirt, a gun belt slung low, a stripe down the trousers)
  if (/smuggl|scoundrel|gambler/.test(n)) return { ...base, garment: "vest", top: "#e8e0d0", bottom: pickOf(["#2b3a55", "#2b2f36", "#4a3a2a"], name, 2), second: pickOf(["#1d1f24", "#4a3a2a", "#3a4a5a"], name), accent: pickOf(["#b9423c", "#d9b13c"], name, 5), hand: "pistol", belt: true, costume: "smuggler" };
  if (/thug|gang|enforcer|bruiser|brawl|pirate|raider/.test(n)) return { ...base, garment: "vest", accent: "#2b2522", second: "#2b2522", hand: "vibro", belt: true, costume: "smuggler" };
  if (/fence|spy|informant/.test(n)) return { ...base, garment: "robe", top: "#2b2f36", bottom: "#2b2f36", head: "hood", hand: "" };
  if (/merchant|trader|shop|vendor|dealer|seller|stallholder/.test(n)) return { ...base, garment: "coat", accent: base.accent, head: "", hand: "datapad", belt: true };
  if (/noble|aristocrat|governor|senator|crime lord|boss/.test(n)) return { ...base, garment: "robe", top: pickOf(["#5a2a6a", "#7a5a2a", "#2a4a6a"], name), bottom: "#2b2f36", accent: "#d8b45a", head: "", hand: "", cape: "#3a1a4a" };
  if (/captive|slave|prisoner/.test(n)) return { ...base, garment: "rags", top: "#8a7a62", bottom: "#5a4a3a", head: "", hand: "" };
  if (/musician|singer|performer|dancer/.test(n)) return { ...base, garment: pickOf(["tunic", "vest"], name) as Outfit["garment"], top: pickOf(["#7d3b4a", "#3a6a9a", "#9a6a3a"], name), head: "", hand: /musician/.test(n) ? "play" : "" };
  if (/scaveng|scrapper|farmer|settler|nomad/.test(n)) return { ...base, garment: "rags", top: pickOf(["#a08a6a", "#8a7a62"], name), head: "", hand: "", belt: true };
  if (/hunter/.test(n)) return { ...base, garment: "vest", accent: "#5a4a3a", hand: "rifle", belt: true, costume: "rebel", second: "#5a4a3a" };
  if (/player/.test(n)) return { ...base, garment: "jacket", top: "#7a4b2a", bottom: "#3d4856", accent: "#e8e0d0", head: "", hand: "pistol", belt: true, costume: "spacer", second: "#5a3a22" };
  const garment = pickOf(["tunic", "jacket", "tunic", "coat", "vest"], name || role, 1) as Outfit["garment"];
  // (a jacket is a spacer's, its patches darker; a vest a padded one of pockets over the shirt, in the accent's colour)
  return { ...base, garment, head: "", hand: "", ...(garment === "jacket" ? { costume: "spacer" as CostumeStyle, second: shade(top, 0.7) } : garment === "vest" ? { costume: "rebel" as CostumeStyle, second: base.accent } : {}) };
}

// A person, built standing on the origin facing +z, a little over a square tall for a human.
// Heights and widths follow the look; `skin`, `hair` and `eye` are this one's colours.
// A sculpted part drawn in the colours the person is dressed in, one geometry a region of it (interiors/body.ts REGIONS); `make` fits a copy
// Costume (2026-11-29; the user: "improve Armour/clothing to match REAL star wars aesthetics", then "Continue converting the full costume ... set"): a kit's pieces for
// each sculpted part, and its helmet or cap, once the file is in (tools/blender/build-armour.py, interiors/body.ts armourParts): `kit_<style>_<part>`. A bounty hunter's
// kit is the Mandalorian plates under a helmet of its own. A right-leg piece (a holster) is drawn on the right leg only
export type CostumePart = "torso" | "arm" | "fore" | "thigh" | "thighR" | "shin" | "helmet";
export type CostumeKit = { style: CostumeStyle } & Partial<Record<CostumePart, Part>>;
const COSTUME_PARTS: CostumePart[] = ["torso", "arm", "fore", "thigh", "thighR", "shin", "helmet"];
const COSTUME_FROM: Partial<Record<CostumeStyle, CostumeStyle>> = { merc: "mando" };
// (the kits of plates over a bodyglove: the body under them is the bodyglove's colour, the plates the armour's)
const PLATED = new Set<CostumeStyle>(["trooper", "mando", "merc"]);
export function costumeKit(style: CostumeStyle): CostumeKit | null {
  const a = armourParts();
  if (!a) return null;
  const from = COSTUME_FROM[style];
  const kit: CostumeKit = { style };
  for (const n of COSTUME_PARTS) {
    const p = a[`kit_${style}_${n}`]?.part ?? (from ? a[`kit_${from}_${n}`]?.part : undefined);
    if (p) kit[n] = p;
  }
  return COSTUME_PARTS.some((n) => kit[n]) ? kit : null;
}
// The colours of a kit's regions (build-armour.py REGIONS): 0 the plate in the armour's colour (moulded plastoid if pale, plated metal if dark: the dress its colour has),
// or a garment's own colour (the top's on the trunk and arms, the bottom's on the legs); 1 the dark of lenses, gaps and boots; 2 the grey metal of fittings; 3 the
// second colour (a vest, a tabard, the clan's mark); 4 leather; 5 a trim (a smuggler's stripe); 6 7 8 small lights. A helmet has its own paint
const KIT_LIGHTS: Record<number, { color: string; finish?: Finish }> = { 6: { color: "#e5484d", finish: "glow" }, 7: { color: "#5ad1ff", finish: "glow" }, 8: { color: "#f0c24b", finish: "glow" } };
export function costumeDress(style: CostumeStyle, part: CostumePart, o: Outfit): Record<number, { color: string; finish?: Finish }> {
  const plated = PLATED.has(style);
  const legs = part === "thigh" || part === "thighR" || part === "shin";
  const main = plated ? o.armor ?? "#e9edf0" : legs ? o.bottom || o.top : o.top;
  const out: Record<number, { color: string; finish?: Finish }> = {
    0: { color: main },
    1: { color: "#101215", finish: "sheen" },
    2: { color: "#7d848c", finish: "sheen" },
    3: { color: o.second ?? o.accent, finish: plated ? "sheen" : undefined },
    4: { color: "#4a3626" },
    5: { color: o.accent },
    ...KIT_LIGHTS,
  };
  if (part === "helmet") {
    if (style === "pilot") Object.assign(out, { 0: { color: "#e9e4d8", finish: "sheen" }, 3: { color: o.accent, finish: "sheen" } });
    // (a black helmet's lenses blacker and glossier than the shell, to be seen at all)
    else if (style === "tiepilot") Object.assign(out, { 0: { color: "#30333a", finish: "sheen" }, 1: { color: "#040506", finish: "sheen" }, 3: { color: "#8a9098", finish: "sheen" } });
    else if (style === "rebel") Object.assign(out, { 0: { color: o.second ?? "#d9d2c0", finish: "sheen" } });
    else if (style === "imperial") Object.assign(out, { 0: { color: o.top } });
    // (a death trooper's lenses are dark glass, not lit)
    if (o.head === "deathtrooper") Object.assign(out, { 1: { color: "#0b1510", finish: "sheen" }, 2: { color: "#3a3f46", finish: "sheen" } });
  }
  return out;
}
// The helmets that close over the face (no face is drawn under them), and those it shows under (a pilot's, a Rebel trooper's, a cap)
const CLOSED_HELMETS = new Set<string>(["trooper", "deathtrooper", "bounty", "helmet", "tiepilot"]);
const OPEN_HELMETS = new Set<string>(["pilot", "rebel", "cap"]);

function sculpt(k: Kit, part: Part, dressed: Record<number, { color: string; finish?: Finish }>, make: (g: THREE.BufferGeometry) => THREE.BufferGeometry, o: PartOptions = {}) {
  for (const [region, g] of Object.entries(part)) {
    const d = dressed[Number(region)];
    if (d) k.add(make(g), d.color, { ...o, finish: d.finish });
  }
}

export function buildHumanoid(k: Kit, look: Look, o: Outfit, skin: string, hair: string, eye: string, seed = 0, attach: Attach[] = [], fem = false) {
  const b = look.bulk;
  const fur = look.fur;
  const flesh = fur && hair ? hair : skin;
  const armored = o.garment === "armor";
  const plate = o.armor ?? "#e9edf0";
  // (the bodyglove under plates: black under a trooper's, a dark flight suit under Mandalorian or a bounty hunter's plates)
  const under = o.costume === "mando" || o.costume === "merc" ? "#2b2f36" : "#1b1d21";
  const bare = o.garment === "bare";
  const robe = o.garment === "robe";
  const suit = o.garment === "flightsuit" || o.garment === "overalls";
  // (armour and clothes as costume, 2026-11-29: where the kit is in (tools/blender/build-armour.py) its pieces are drawn over the body: plates over a bodyglove that
  // shows between them, instead of the body dressed in the plate's colour with boxes on it; a garment's vest, tabards, harness, belts and boots over its clothes)
  const costume = o.costume && !look.machine ? costumeKit(o.costume) : null;
  const plated = !!costume && PLATED.has(costume.style);
  const legs = plated ? under : armored ? plate : bare ? flesh : suit ? o.top : o.bottom;
  const torsoColor = plated ? under : armored ? shade(plate, 0.9) : bare ? flesh : o.top;
  const sleeve = plated ? under : armored ? plate : bare || o.garment === "vest" ? flesh : o.top;
  const hipW = 0.085 * b;
  const prosLeg = attach.find((a) => a.slot === "legL");
  // The textured finishes this person's colours are dressed in (Kit.dress): skin (fur, scales, a carapace, a droid's plating), the weave
  // of the clothes, leather boots, belts and straps, and armour plate
  const before = k.dress;
  const LEATHER = ["#2a2420", "#2b2522", "#4a3626", "#8a7356", "#3a2c20"];
  const woven = o.garment === "robe" || o.garment === "rags";
  const suited = o.garment === "flightsuit" || !!o.suit;
  k.dress = {
    ...Object.fromEntries([o.top, o.bottom, o.accent, o.second, o.cape, armored ? under : undefined].filter((c): c is string => !!c).map((c) => [c, "fabric" as Finish])),
    ...Object.fromEntries(LEATHER.map((c) => [c, "leather" as Finish])),
    // (a robe, a cloak and rags in a coarse weave; an armour's undersuit and a flight suit in a ribbed, quilted stuff)
    ...(woven ? Object.fromEntries([o.top, o.bottom].map((c) => [c, "weave" as Finish])) : {}),
    ...(o.cape ? { [o.cape]: "weave" as Finish } : {}),
    ...(armored || plated ? { [under]: "mesh" as Finish } : {}),
    ...(suited ? { [o.top]: "mesh" as Finish } : {}),
    // (pale armour is moulded plastoid in plates, a darker one is plated metal)
    ...(armored || plated ? { [plate]: (luminance(plate) > 0.5 ? "shell" : "plate") as Finish } : {}),
    ...(hair ? { [hair]: (fur ? "fur" : "hair") as Finish } : {}),
    // (a prosthetic limb is plated like a droid, its joints show their works)
    ...(prosLeg || attach.some((a) => a.slot === "armR") ? { "#8a949e": "droid" as Finish, "#59636d": "cyber" as Finish } : {}),
    [skin]: look.machine ? "droid" : look.carapace ? "plate" : look.scales ? "scales" : "skin",
  };
  k.group(undefined, undefined, look.scale, () => {
    // Legs and feet
    // (jointed at the knee, 2026-10-30: the thigh swings from the hip and the shin, with the foot, bends at the knee)
    const knee = (s: number): V3 => [s * hipW * 1.05, 0.31, 0.025];
    // (the sculpted parts of interiors/body.ts where they are loaded and this body needs nothing special of its leg)
    const sculpted = bodyParts();
    k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * hipW, 0.56, 0], () => {
      const metalLeg = !!prosLeg && s > 0;
      const molded = !!sculpted && !metalLeg;
      const thighFit = (g: THREE.BufferGeometry) => fitLimb(g, { from: [s * hipW, 0.56, 0], to: knee(s), nominal: NOMINAL.thigh!, bulk: b, side: s > 0 ? 1 : -1 });
      if (molded) {
        sculpt(k, sculpted!.thigh, { 0: { color: legs, finish: armored && !plated ? "sheen" : "matte" } }, thighFit);
        if (costume?.thigh) sculpt(k, costume.thigh, costumeDress(costume.style, "thigh", o), thighFit);
        if (costume?.thighR && s < 0) sculpt(k, costume.thighR, costumeDress(costume.style, "thighR", o), thighFit);
      } else k.tube([[s * hipW, 0.56, 0], [s * hipW * 1.03, 0.44, 0.012], knee(s)], (t) => (0.064 - t * 0.01) * b, metalLeg ? "#8a949e" : legs, { along: 5, around: 7, finish: armored || metalLeg ? "sheen" : "matte" });
      if (!molded) k.sphere(0.054 * b, metalLeg ? "#59636d" : legs, { at: knee(s), seg: [8, 6], finish: armored || metalLeg ? "sheen" : "matte" });
      if (armored && !(molded && plated)) {
        k.capsule(0.056 * b, 0.1, plate, { at: [s * hipW, 0.43, 0.014], finish: "sheen", seg: 8 });
        k.sphere(0.046 * b, under, { at: [s * hipW * 1.05, 0.31, 0.03], seg: [8, 6] });
      }
      k.limb(s > 0 ? LIMB.shinL : LIMB.shinR, knee(s), () => {
      // A leg of metal where there is a prosthesis, drawn over with the model
      if (metalLeg) alongLimb(k, prosLeg!, knee(s), [s * hipW, 0.05, 0.01], "x");
      const boot = o.boots ? "#2b2f36" : bare ? flesh : armored ? plate : o.garment === "uniform" ? "#15171b" : "#2a2420";
      const bootFinish: Finish = armored || o.garment === "uniform" || o.boots ? "sheen" : "matte";
      const shinFit = (g: THREE.BufferGeometry) => fitLimb(g, { from: knee(s), to: [s * hipW, 0.08, -0.01], nominal: NOMINAL.shin!, bulk: b, side: s > 0 ? 1 : -1 });
      if (molded) {
        sculpt(k, sculpted!.shin, { 0: { color: legs, finish: armored && !plated ? "sheen" : "matte" }, 1: { color: plated ? under : boot, finish: bootFinish } }, shinFit);
        if (costume?.shin) sculpt(k, costume.shin, costumeDress(costume.style, "shin", o), shinFit);
      } else {
        k.tube([knee(s), [s * hipW * 1.02, 0.19, 0.01], [s * hipW, 0.08, -0.01]], (t) => (0.054 - t * 0.01) * b, metalLeg ? "#8a949e" : legs, { along: 5, around: 7, finish: armored || metalLeg ? "sheen" : "matte" });
        k.box([0.1 * b, 0.09, 0.2], boot, { at: [s * hipW, 0.045, 0.03], round: 0.035, finish: bootFinish });
      }
      if ((o.garment === "uniform" || o.boots) && !(molded && costume?.shin)) k.cyl(0.05 * b, 0.2, boot, { at: [s * hipW, 0.16, 0], seg: 10, finish: "sheen" });
      // Rocket boots: a thruster at each heel, glowing
      if (o.boots === "rocket") {
        k.cyl(0.032 * b, 0.07, "#59636d", { at: [s * hipW, 0.06, -0.09], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" });
        k.sphere(0.022 * b, "#ffb347", { at: [s * hipW, 0.06, -0.13], finish: "glow", seg: [6, 5] });
      }
      // a shin guard
      if (armored && !(molded && plated)) k.capsule(0.05 * b, 0.1, plate, { at: [s * hipW, 0.19, 0.02], finish: "sheen", seg: 8 });
      });
    }));
    // A robe or a coat falls from the waist; a tail behind
    if (robe) k.lathe([[0.27 * b, 0.03], [0.28 * b, 0.06], [0.22 * b, 0.28], [0.175 * b, 0.5], [0.15 * b, 0.62]], o.bottom, { seg: 16, scale: [1, 1, 0.85] });
    if (o.garment === "coat" || o.garment === "labcoat") k.lathe([[0.21 * b, 0.28], [0.2 * b, 0.32], [0.17 * b, 0.5], [0.15 * b, 0.62]], o.top, { seg: 14, scale: [1, 1, 0.8] });
    if (o.garment === "rags") k.lathe([[0.19 * b, 0.36], [0.18 * b, 0.4], [0.16 * b, 0.5], [0.145 * b, 0.6]], shade(o.top, 0.85), { seg: 9, scale: [1, 1, 0.8] });
    if (look.tail) k.tube([[0, 0.55, -0.08], [0, 0.38, -0.25], [0.04, 0.12, -0.4], [0.1, 0.03, -0.58]], (t) => 0.05 * (1 - t * 0.7) * b, flesh, { along: 12, around: 7 });
    if (o.cape) k.lathe([[0.3 * b, 0.1], [0.24 * b, 0.4], [0.2 * b, 0.95]], o.cape, { seg: 14, start: Math.PI / 2 + 0.25, arc: Math.PI - 0.5, finish: "cloth", at: [0, 0, -0.02] });
    // Everything above the hips, leaning forward when the species is hunched
    // (the trunk turns at the small of the back: interiors/limbs.ts LIMB.chest)
    k.limb(LIMB.chest, [0, 0.6, 0], () => k.group([0, 0.56, 0], look.hunched ? [0.32, 0, 0] : undefined, undefined, () => upper(k, look, o, { b, flesh, torsoColor, sleeve, plate, under, armored, bare, hair, skin, eye, seed, attach, fem, costume, plated })));
    // Kits, tools and gear worn on the hips, the back, the belt and the shoulder, where this species has them (interiors/anchors.ts)
    for (const a of attach) {
      if (a.slot === "hipR" || a.slot === "hipL" || a.slot === "back" || a.slot === "belt" || a.slot === "shoulder") {
        const { at, rot } = bodyAnchor(a.slot, { bulk: b, hunched: look.hunched, wings: look.wings, longNeck: look.longNeck });
        k.addModel(a.geometry, { at, rot, scale: a.scale });
      }
    }
  });
  k.dress = before;
}

// A model lying along a limb: its `axis` end (the hand or foot, +x for the prostheses) at `to`, its other end at `from`, scaled to the
// length between them
function alongLimb(k: Kit, a: Attach, from: V3, to: V3, axis: "x") {
  const before = k.restyle;
  k.restyle = { ...before, sheen: "droid", matte: "cyber" };
  alongLimbDrawn(k, a, from, to, axis);
  k.restyle = before;
}
function alongLimbDrawn(k: Kit, a: Attach, from: V3, to: V3, axis: "x") {
  const g = a.geometry;
  g.boundingBox ?? g.computeBoundingBox();
  const length = g.boundingBox!.max.x - g.boundingBox!.min.x;
  const [p, q] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const dir = q.clone().sub(p);
  const scale = dir.length() / Math.max(length, 0.01);
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(axis === "x" ? 1 : 0, 0, 0), dir.normalize()));
  const mid = p.add(q).multiplyScalar(0.5);
  k.addModel(g, { at: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z], scale });
}

// A held weapon or shield set on a hand: `grip` is how far along it (0 the rear, 1 the muzzle or point) the hand takes it, unless the model
// says where its own grip is (its `grip` socket), when the hand closes there exactly
// A bow (its catalogue model held as a bow) stands upright in the left hand held out toward the target, the right hand at the string
// (2026-12-03, the user: "bows are held in the wrong orientation": it lay along the line of the shot, held like a gun)
const isBow = (a?: Attach) => !!a?.name && modelInfo(a.name)?.meta.hand === "bow";
// A bow's string, in two lengths from where it is tied to the nock, and the arrow on it (set each frame by Mover from the posed bow and hand)
const BOW_V = Array.from({ length: 6 }, () => new THREE.Vector3());
const AIM_V = Array.from({ length: 3 }, () => new THREE.Vector3());
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const ARROW_LENGTH = (() => { const b = modelInfo(ARROW.model)?.box; return b ? (b[5] - b[2]) * ARROW.scale : 0.75; })();
const cord = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
  m.position.copy(a).add(b).multiplyScalar(0.5);
  const d = BOW_V[5].copy(b).sub(a);
  m.scale.set(1, Math.max(d.length(), 1e-4), 1);
  m.quaternion.setFromUnitVectors(AXIS_Y, d.normalize());
};
function BowRig({ rig, color, glow }: { rig: React.MutableRefObject<{ root: THREE.Group; upper: THREE.Mesh; lower: THREE.Mesh; arrow: THREE.Group } | null>; color: string; glow: boolean }) {
  const root = useRef<THREE.Group>(null);
  const upper = useRef<THREE.Mesh>(null);
  const lower = useRef<THREE.Mesh>(null);
  const arrow = useRef<THREE.Group>(null);
  useEffect(() => {
    if (root.current && upper.current && lower.current && arrow.current) rig.current = { root: root.current, upper: upper.current, lower: lower.current, arrow: arrow.current };
    return () => { rig.current = null; };
  }, [rig]);
  const url = modelUrl(ARROW.model)!;
  const got = useModels([url], "centre")[url];
  const parts = useMemo(() => (got ? splitByFinish(got) : []), [got]);
  const material = glow ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} roughness={0.8} />;
  return (
    <group ref={root} visible={false}>
      <mesh ref={upper} raycast={() => null}><cylinderGeometry args={[0.0035, 0.0035, 1, 5]} />{material}</mesh>
      <mesh ref={lower} raycast={() => null}><cylinderGeometry args={[0.0035, 0.0035, 1, 5]} />{material}</mesh>
      <group ref={arrow} visible={false}>
        <group scale={ARROW.scale}>{parts.map((p) => <mesh key={p.finish} geometry={p.geo} material={MATERIALS[p.finish]} raycast={() => null} />)}</group>
      </group>
    </group>
  );
}
// (its string is drawn apart, pulled back by the drawing hand: the model's own is taken out, and where it is tied marked: BowString)
const STRUNG = new WeakMap<THREE.BufferGeometry, ReturnType<typeof bowString>>();
function bowInHand(k: Kit, a: Attach, hand: V3, dir: V3) {
  const { at, rot } = bowAt(hand, dir, a.scale, a.grip);
  if (!STRUNG.has(a.geometry)) STRUNG.set(a.geometry, bowString(a.geometry));
  const s = STRUNG.get(a.geometry);
  k.addModel(s?.body ?? a.geometry, { at, rot, scale: a.scale });
  // (its arrow leaves from the hand on the grip)
  k.mark("muzzle", hand);
  if (!s) return;
  const place = (p: V3): V3 => { const v = new THREE.Vector3(...p).multiplyScalar(a.scale).applyEuler(new THREE.Euler(...rot)).add(new THREE.Vector3(...at)); return [v.x, v.y, v.z]; };
  k.mark("stringTop", place(s.top), "#" + new THREE.Color(...s.color).getHexString());
  k.mark("stringBottom", place(s.bottom), s.glow ? "glow" : "cord");
}
// A dart is held point first, between the fingers by the ear when it is cocked to throw (2026-12-03, the user: "vibrodarts are held
// back-to-front": held as a knife is, point up from the fist, the cocked arm turned its point back over the shoulder). In the rest pose
// the point is down and back; the cocked forearm (interiors/limbs.ts, hold "throw") turns it to the target
const DART_HOLD: V3 = [0, -0.82, -0.6];

function inHand(k: Kit, a: Attach, hand: V3, dir: V3, grip: number, blade?: string, gun = false) {
  const g = a.geometry;
  g.boundingBox ?? g.computeBoundingBox();
  const length = g.boundingBox!.max.z - g.boundingBox!.min.z;
  const { at, rot } = holdAt(hand, dir, length, a.scale, grip, a.grip);
  k.addModel(g, { at, rot, scale: a.scale });
  if (a.slot !== "weapon") return;
  const box = g.boundingBox!;
  const m = new THREE.Vector3(...(a.muzzle ?? [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.max.z])).multiplyScalar(a.scale).applyEuler(new THREE.Euler(...rot)).add(new THREE.Vector3(...at));
  // (a saber's model: its blade, from the hand to the point, lights what is round it; the first one held is where the shots leave)
  if (blade && a.name?.startsWith("saber-")) k.markBlade(hand, [m.x, m.y, m.z], blade);
  if (!k.marks.muzzle) k.mark("muzzle", [m.x, m.y, m.z]);
  // A gun's sight line (2026-12-03: limbs.ts gunArms holds it by its sights): its `eye` socket (where the eye looks along it; a model without one, over its
  // back at a quarter of its length), a point further along the line, one above the eye, the end of its stock, and where the left hand goes
  if (!gun) return;
  const e = a.eye ?? [(box.min.x + box.max.x) / 2, box.max.y + 0.01, box.min.z + (box.max.z - box.min.z) * 0.28];
  const place = (p: V3): V3 => { const v = new THREE.Vector3(...p).multiplyScalar(a.scale).applyEuler(new THREE.Euler(...rot)).add(new THREE.Vector3(...at)); return [v.x, v.y, v.z]; };
  k.mark("gunEye", place(e));
  k.mark("gunAxis", place([e[0], e[1], e[2] + 0.1]));
  k.mark("gunUp", place([e[0], e[1] + 0.05, e[2]]));
  // (the butt: the middle of the gun's rear face, the last few hundredths of its length, which is what is pressed into the shoulder)
  const pos = g.attributes.position as THREE.BufferAttribute;
  // (across, the middle of the rear face too, not of the whole gun: a magazine on one side puts the gun's own middle off its stock)
  let [lo, hi, left, right] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) <= box.min.z + (box.max.z - box.min.z) * 0.03) { lo = Math.min(lo, pos.getY(i)); hi = Math.max(hi, pos.getY(i)); left = Math.min(left, pos.getX(i)); right = Math.max(right, pos.getX(i)); }
  k.mark("gunButt", place([left <= right ? (left + right) / 2 : (box.min.x + box.max.x) / 2, lo <= hi ? (lo + hi) / 2 : (box.min.y + box.max.y) / 2, box.min.z]));
  if (a.offHand) k.mark("gunOffHand", place(a.offHand));
}

interface Body { b: number; flesh: string; torsoColor: string; sleeve: string; plate: string; under: string; armored: boolean; bare: boolean; hair: string; skin: string; eye: string; seed: number; attach: Attach[]; fem?: boolean; costume?: CostumeKit | null; plated?: boolean }

function upper(k: Kit, look: Look, o: Outfit, p: Body) {
  const { b, flesh, torsoColor, sleeve, plate, armored } = p;
  // Hips and the trunk: a turned body, flattened front to back (the sculpted trunk, hips and neck where they are loaded)
  const hipColor = armored ? plate : o.garment === "flightsuit" || o.garment === "overalls" ? o.top : p.bare ? flesh : o.bottom;
  const parts = bodyParts();
  // (a woman's own trunk where she wears no kit over it: body.glb torso_f; a kit's pieces are fitted to the other)
  const trunk = parts && p.fem && !p.costume?.torso ? parts.more?.torso_f?.part ?? parts.torso : parts?.torso;
  if (parts && trunk) {
    sculpt(k, trunk, { 0: { color: torsoColor, finish: armored && !p.plated ? "sheen" : "matte" }, 1: { color: p.plated ? p.under : hipColor, finish: armored && !p.plated ? "sheen" : "matte" }, 2: { color: (armored || p.plated) && o.head ? p.under : flesh } }, (g) => fitBlock(g, [b, 1, b]));
    if (p.costume?.torso) sculpt(k, p.costume.torso, costumeDress(p.costume.style, "torso", o), (g) => fitBlock(g, [b, 1, b]));
  } else {
    k.box([0.3 * b, 0.14, 0.19], hipColor, { round: 0.05, finish: armored ? "sheen" : "matte" });
    k.lathe([[0.13 * b, 0], [0.14 * b, 0.06], [0.16 * b, 0.16], [0.185 * b, 0.26], [0.19 * b, 0.32], [0.15 * b, 0.39], [0.06, 0.43], [0, 0.43]], torsoColor, { scale: [1, 1, 0.62], seg: 12, finish: armored ? "sheen" : "matte" });
  }
  // A garment worn over the trunk, following its curve, open at the front by `gap` either side
  // (on a woman's trunk, its curve: in at the waist, out at the bust, deeper there front to back)
  const wrap = (color: string, gap: number, from = 0.03, to = 0.39, front = 0) => {
    const r = p.fem && !p.costume?.torso
      ? (y: number) => (y < 0.06 ? 0.148 : y < 0.16 ? 0.148 - (y - 0.06) * 0.15 : y < 0.26 ? 0.133 + (y - 0.16) * 0.5 : y < 0.32 ? 0.183 : 0.183 - (y - 0.32) * 0.5) * b * 1.04
      : (y: number) => (y < 0.06 ? 0.15 : y < 0.16 ? 0.15 + (y - 0.06) * 0.2 : y < 0.26 ? 0.17 + (y - 0.16) * 0.25 : y < 0.32 ? 0.197 : 0.197 - (y - 0.32) * 0.5) * b * 1.04;
    const ys = [from, 0.06, 0.11, 0.16, 0.21, 0.26, 0.32, to].filter((y) => y >= from && y <= to);
    k.lathe(ys.map((y) => [r(y), y] as [number, number]), color, { scale: [1, 1, p.fem && !p.costume?.torso ? 0.73 : 0.64], seg: 16, start: front + gap, arc: Math.PI * 2 - gap * 2, finish: "cloth" });
  };
  // What is worn over it (a kit's own pieces are on the trunk already: its vest, harness, chest box, plates)
  const front = 0.12 * b;
  const kitted = !!parts && !!p.costume?.torso;
  if (!kitted) switch (o.garment) {
    case "armor":
      // Medium and heavy armour carries pauldrons, heavy ones a back plate
      if (o.weight === "medium" || o.weight === "heavy") k.pair((s) => k.sphere((o.weight === "heavy" ? 0.085 : 0.07) * b, plate, { at: [s * 0.2 * b, 0.37, 0], scale: [1.05, 0.75, 1.15], finish: "sheen", seg: [8, 6] }));
      if (o.weight === "heavy") k.box([0.26 * b, 0.26, 0.04], shade(plate, 0.85), { at: [0, 0.22, -0.11 * b], round: 0.02, finish: "sheen" });
      k.box([0.32 * b, 0.19, 0.2 * b], plate, { at: [0, 0.27, 0.01], round: 0.07, finish: "sheen" });
      k.box([0.24 * b, 0.11, 0.17 * b], plate, { at: [0, 0.12, 0.01], round: 0.05, finish: "sheen" });
      k.torus(0.15 * b, 0.025, plate, { at: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.65, 1], finish: "sheen", seg: [6, 18] });
      k.box([0.07, 0.05, 0.04], o.accent, { at: [0.08 * b, 0.32, front + 0.02], round: 0.015, finish: "sheen" });
      break;
    case "vest":
      wrap(o.accent, 0.35);
      break;
    case "jacket":
      k.box([0.07 * b, 0.33, 0.02], o.accent, { at: [0, 0.2, front - 0.004], round: 0.01 });
      wrap(o.top, 0.22, 0.03, 0.4);
      break;
    case "apron":
      k.lathe([[0.155 * b, -0.3], [0.15 * b, -0.1], [0.152 * b, 0.0], [0.17 * b, 0.16], [0.19 * b, 0.27], [0.18 * b, 0.32]], o.accent, { scale: [1, 1, 0.68], seg: 12, start: -0.85, arc: 1.7, finish: "cloth" });
      break;
    case "uniform":
      k.pair((s) => k.box([0.012, 0.3, 0.02], shade(o.top, 0.75), { at: [s * 0.03, 0.2, front + 0.004] }));
      for (let i = 0; i < 3; i++) k.box([0.022, 0.016, 0.01], ["#e5484d", "#5ad1ff", "#f0c24b"][i], { at: [0.06 * b + i * 0.026, 0.3, front + 0.008], finish: "glow" });
      break;
    case "flightsuit":
      k.box([0.16 * b, 0.12, 0.06], o.top === "#1d1f24" ? "#3a3f46" : "#d9d2c0", { at: [0, 0.28, front + 0.02], round: 0.02, finish: "sheen" });
      k.pair((s) => k.box([0.025, 0.36, 0.02], "#2b2f36", { at: [s * 0.07 * b, 0.21, front + 0.008] }));
      break;
    case "overalls":
      k.pair((s) => k.box([0.03, 0.3, 0.02], shade(o.top, 0.8), { at: [s * 0.07 * b, 0.25, front + 0.006] }));
      k.box([0.18 * b, 0.12, 0.02], shade(o.top, 0.9), { at: [0, 0.16, front + 0.006], round: 0.01 });
      break;
    case "labcoat":
    case "coat":
      k.box([0.05 * b, 0.33, 0.02], o.garment === "labcoat" ? "#5b6b8a" : o.accent, { at: [0, 0.2, front + 0.003] });
      if (o.accent === "#f0a03c") k.torus(0.155 * b, 0.012, o.accent, { at: [0, 0.22, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.66, 1], finish: "glow", seg: [4, 18] });
      break;
  }
  if ((o.belt || o.garment === "tunic" || o.garment === "robe" || o.garment === "rags") && !kitted) k.torus(0.142 * b, 0.022, o.garment === "rags" ? "#8a7356" : "#2b2522", { at: [0, 0.05, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.66, 1], seg: [6, 18] });
  if (o.hand === "tool" || o.garment === "overalls") for (let i = 0; i < 3; i++) k.box([0.04, 0.06, 0.03], ["#7b8794", "#f0a03c", "#59636d"][i], { at: [-0.1 + i * 0.1, 0.02, front - 0.01], round: 0.01, finish: "sheen" });
  if (o.bandolier) {
    k.torus(0.2 * b, 0.022, "#4a3626", { at: [0, 0.22, 0], rot: [Math.PI / 2, 0.7, 0], scale: [1, 0.62, 1], seg: [5, 20] });
    for (let i = 0; i < 4; i++) k.box([0.03, 0.035, 0.02], "#9aa3ad", { at: [-0.08 + i * 0.055, 0.12 + i * 0.06, front + 0.01], rot: [0, 0, -0.7], finish: "sheen" });
  }
  if (o.pack) k.box([0.22 * b, 0.26, 0.1], armored ? shade(p.plate, 0.85) : o.suit ? shade(o.accent, 0.8) : "#4a4f3a", { at: [0, 0.24, -0.13 * b], round: 0.04, finish: "sheen" });
  // A sealed suit's fittings: a control panel on the chest; the tanks of a space suit, the hoses of a diving suit, a hazard suit's filter
  if (o.suit) {
    k.box([0.12 * b, 0.09, 0.03], "#2b2f36", { at: [0, 0.27, front + 0.012], round: 0.01, finish: "sheen" });
    k.box([0.08 * b, 0.02, 0.02], C.glow, { at: [0, 0.285, front + 0.03], finish: "glow" });
    if (o.suit === "space") k.pair((s) => k.cyl(0.05, 0.28, "#c9ccd2", { at: [s * 0.08 * b, 0.3, -0.19 * b], seg: 10, finish: "sheen" }));
    if (o.suit === "diving") k.pair((s) => k.tube([[s * 0.05 * b, 0.42, 0.0], [s * 0.13 * b, 0.32, front + 0.05], [s * 0.07 * b, 0.18, front + 0.05]], 0.012, "#b9893a", { along: 8, around: 5, finish: "sheen" }));
    if (o.suit === "hazard") k.cyl(0.035, 0.12, "#59636d", { at: [0.08 * b, 0.36, front + 0.02], seg: 8, finish: "sheen" });
  }
  // What is worn on the trunk and at the throat (a vest, an amulet, a collar), fitted to the build (interiors/anchors.ts)
  for (const a of p.attach) {
    if ((a.slot !== "torso" && a.slot !== "neck") || !a.name) continue;
    const fit = torsoFit(a.name, modelInfo(a.name)?.box ?? [-0.05, -0.05, -0.05, 0.05, 0.05, 0.05], b);
    if (fit) k.addModel(a.geometry, { at: fit.at, rot: fit.rot, scale: fit.scale * a.scale });
  }
  if (look.wings) k.pair((s) => {
    const wing = new THREE.Shape();
    wing.moveTo(0, 0);
    wing.quadraticCurveTo(0.25, 0.25, 0.5, 0.35);
    wing.quadraticCurveTo(0.35, 0.05, 0.4, -0.15);
    wing.quadraticCurveTo(0.2, -0.05, 0, -0.1);
    k.extrude(wing, 0.01, shade(flesh, 0.8), { at: [s * 0.06, 0.3, -0.12], rot: [0, s > 0 ? -0.5 : Math.PI + 0.5, 0], finish: "cloth" });
  });
  // Arms, posed for what is in the hand
  const sh = 0.34;
  const poses: Record<string, { r: V3[]; l: V3[] }> = {
    // A long gun is built shouldered and aimed (2026-10-30); carried, the arms lower it to the low ready (interiors/limbs.ts humanPose)
    // A bow is drawn: the left arm out straight toward the target holding it, the right hand back by the chin at the string (2026-12-03)
    bow: { r: [[-0.2 * b, sh, 0], [-0.3 * b, 0.36, -0.12], [-0.08 * b, 0.4, 0.04]], l: [[0.2 * b, sh, 0], [0.12 * b, 0.33, 0.19], [0.03 * b, 0.32, 0.4]] },
    rifle: { r: [[-0.2 * b, sh, 0], [-0.26 * b, 0.16, 0.06], [-0.11 * b, 0.27, 0.2]], l: [[0.2 * b, sh, 0], [0.14 * b, 0.19, 0.16], [-0.02 * b, 0.26, 0.36]] },
    bowcaster: { r: [[-0.2 * b, sh, 0], [-0.26 * b, 0.16, 0.06], [-0.11 * b, 0.27, 0.2]], l: [[0.2 * b, sh, 0], [0.14 * b, 0.19, 0.16], [-0.02 * b, 0.26, 0.36]] },
    saber: { r: [[-0.2 * b, sh, 0], [-0.24 * b, 0.13, 0.06], [-0.12, 0.05, 0.2]], l: [[0.2 * b, sh, 0], [0.19 * b, 0.13, 0.08], [-0.06, 0.06, 0.21]] },
    // A double blade is held in both hands, one behind the other along it (the staff's long way: the left hand on the staff behind the right)
    // (the hands are `STAFF_ARMS` of interiors/saberplay.ts, from which limbs.ts reaches the left hand to the hilt wherever the staff is turned)
    saber2: { r: [[-0.2 * b, sh, 0], STAFF_ARMS.right.elbow, STAFF_ARMS.right.hand], l: [[0.2 * b, sh, 0], STAFF_ARMS.left.elbow, STAFF_ARMS.left.hand] },
    // Two blades, one in each hand, the left a mirror of the right
    dual: { r: [[-0.2 * b, sh, 0], [-0.24 * b, 0.13, 0.06], [-0.12, 0.05, 0.2]], l: [[0.2 * b, sh, 0], [0.24 * b, 0.13, 0.06], [0.12, 0.05, 0.2]] },
    tray: { r: [[-0.2 * b, sh, 0], [-0.24 * b, 0.12, -0.01], [-0.22 * b, 0.12, 0.2]], l: [[0.2 * b, sh, 0], [0.25 * b, 0.12, -0.02], [0.25 * b, -0.06, 0.06]] },
    datapad: { r: [[-0.2 * b, sh, 0], [-0.24 * b, 0.12, 0], [-0.1, 0.12, 0.17]], l: [[0.2 * b, sh, 0], [0.24 * b, 0.12, 0], [0.06, 0.13, 0.17]] },
    // Playing an instrument held out in front of the chest in both hands (what a band plays: interiors/gear.ts, `Hand` "play")
    play: { r: [[-0.2 * b, sh, 0], [-0.21 * b, 0.17, 0.07], [-0.07, 0.2, 0.2]], l: [[0.2 * b, sh, 0], [0.2 * b, 0.2, 0.11], [0.09, 0.22, 0.25]] },
  };
  const hang = { r: [[-0.2 * b, sh, 0], [-0.25 * b, 0.12, -0.02], [-0.25 * b, -0.06, 0.06]] as V3[], l: [[0.2 * b, sh, 0], [0.25 * b, 0.12, -0.02], [0.25 * b, -0.06, 0.06]] as V3[] };
  const wielded = p.attach.find((a) => a.slot === "weapon");
  const bow = o.hand === "bow" || isBow(wielded);
  let pose = poses[o.kit === "dual" ? "dual" : bow ? "bow" : o.hand] ?? hang;
  // The second hand of a two-handed weapon closes on the weapon's own `off_hand` socket, where an arm can reach it
  if (!bow && wielded?.offHand && (o.hand === "rifle" || o.hand === "bowcaster" || o.hand === "play")) {
    const [right, left] = [pose.r[2], pose.l[2]];
    wielded.geometry.boundingBox ?? wielded.geometry.computeBoundingBox();
    const length = wielded.geometry.boundingBox!.max.z - wielded.geometry.boundingBox!.min.z;
    const off = offHandAt(right, [left[0] - right[0], left[1] - right[1], left[2] - right[2]], length, wielded.scale, 0.3, wielded.grip, wielded.offHand, pose.l[0]);
    if (off) pose = { r: pose.r, l: [pose.l[0], pose.l[1], off] };
  }
  const glove = o.gloves ? "#2b2f36" : armored || p.plated ? p.under : p.bare || o.garment !== "uniform" ? flesh : "#15171b";
  // Each arm turns at the shoulder and its forearm at the elbow; what the right hand holds turns at the wrist (interiors/limbs.ts)
  for (const [i, arm] of [pose.r, pose.l].entries()) {
    const s = i ? 1 : -1;
    const shoulder: V3 = [s * 0.19 * b, sh, 0];
    k.limb(i ? LIMB.armL : LIMB.armR, shoulder, () => {
    // An arm of metal where there is a prosthesis, drawn over with the model
    const metal = !i && !!p.attach.find((a) => a.slot === "armR");
    const prosthesis = !i ? p.attach.find((a) => a.slot === "armR") : undefined;
    const elbow = arm[1];
    const molded = !!parts && !metal;
    const armFit = (g: THREE.BufferGeometry, from: V3, to: V3, nominal: number) => fitLimb(g, { from, to, nominal, bulk: b, side: s > 0 ? 1 : -1 });
    k.sphere((molded ? 0.054 : 0.062) * b, armored && !p.plated ? plate : sleeve, { at: shoulder, seg: [8, 6], finish: armored && !p.plated ? "sheen" : "matte" });
    if (molded) {
      sculpt(k, parts!.arm, { 0: { color: sleeve, finish: armored && !p.plated ? "sheen" : "matte" } }, (g) => armFit(g, arm[0], elbow, NOMINAL.arm!));
      if (p.costume?.arm) sculpt(k, p.costume.arm, costumeDress(p.costume.style, "arm", o), (g) => armFit(g, arm[0], elbow, NOMINAL.arm!));
    } else k.tube([arm[0], [(arm[0][0] + elbow[0]) / 2, (arm[0][1] + elbow[1]) / 2, (arm[0][2] + elbow[2]) / 2], elbow], (t) => (0.05 - t * 0.006) * b, metal ? "#8a949e" : sleeve, { along: 4, around: 6, finish: armored || metal ? "sheen" : "matte" });
    if (!molded) k.sphere(0.044 * b, armored ? p.under : metal ? "#59636d" : sleeve, { at: elbow, seg: [8, 6], finish: metal ? "sheen" : undefined });
    k.limb(i ? LIMB.foreL : LIMB.foreR, elbow, () => {
    if (prosthesis) alongLimb(k, prosthesis, elbow, arm[2], "x");
    if (molded) {
      sculpt(k, parts!.fore, { 0: { color: sleeve, finish: armored && !p.plated ? "sheen" : "matte" }, 1: { color: glove, finish: o.gloves ? "sheen" : undefined } }, (g) => armFit(g, elbow, arm[2], NOMINAL.fore!));
      if (p.costume?.fore) sculpt(k, p.costume.fore, costumeDress(p.costume.style, "fore", o), (g) => armFit(g, elbow, arm[2], NOMINAL.fore!));
    } else {
      k.tube([elbow, [(elbow[0] + arm[2][0]) / 2, (elbow[1] + arm[2][1]) / 2, (elbow[2] + arm[2][2]) / 2], arm[2]], (t) => (0.044 - t * 0.008) * b, metal ? "#8a949e" : sleeve, { along: 4, around: 6, finish: armored || metal ? "sheen" : "matte" });
      k.sphere((o.gloves ? 0.05 : 0.044) * b, metal ? "#59636d" : glove, { at: arm[2], scale: [0.85, 1.1, 0.95], seg: [7, 5], finish: o.gloves ? "sheen" : undefined });
    }
    // (where the left hand is, for a gun held in both: limbs.ts gunArms)
    if (i) k.mark("handL", arm[2]);
    // Shock gloves crackle at the knuckles
    if (o.gloves === "shock") k.sphere(0.02 * b, "#7fe3ff", { at: [arm[2][0], arm[2][1], arm[2][2] + 0.04], finish: "glow", seg: [6, 4] });
    // What the hands hold: the weapon in the right (turned at the wrist), a shield on the left forearm
    if (!i) k.limb(LIMB.weapon, arm[2], () => {
      const wielded = p.attach.find((a) => a.slot === "weapon");
      const [right, left] = [pose.r[2], pose.l[2]];
      if (o.kit === "whip") whipAt(k, right, o.blade ?? "#7fe3ff");
      else if (!wielded) held(k, o, right, left);
      else if (bow) return;
      else if (o.hand === "throw" && wielded.name && tossStyleOf(wielded.name) === "flick") inHand(k, wielded, right, DART_HOLD, 0.5);
      else if (o.hand === "rifle" || o.hand === "bowcaster" || o.hand === "play") inHand(k, wielded, right, [left[0] - right[0], left[1] - right[1], left[2] - right[2]], 0.3, undefined, o.hand !== "play");
      else if (o.hand === "pike" || o.hand === "staff" || o.hand === "gaffi") inHand(k, wielded, right, [0, 1, 0.05], 0.35, o.blade ?? "#7fe3ff");
      else if (o.hand === "pistol") inHand(k, wielded, right, [0, 0.08, 1], 0.2, undefined, true);
      else inHand(k, wielded, right, [0, 0.6, 0.55], 0.15, o.blade ?? "#7fe3ff");
    });
    // A bow in the left hand, on that hand's own limb, so that it goes where the left arm goes
    if (i && bow && wielded) k.limb(LIMB.weaponL, arm[2], () => bowInHand(k, wielded, arm[2], [pose.r[2][0] - arm[2][0], 0, pose.r[2][2] - arm[2][2]]));
    // The other blade of a fight with two (the left hand's own limb: interiors/limbs.ts weaponL)
    // (drawn the same as the right hand's: the same model, not a thinner one of rods)
    if (i && o.kit === "dual") k.limb(LIMB.weaponL, arm[2], () => {
      const same = p.attach.find((a) => a.slot === "weapon");
      if (same) inHand(k, same, arm[2], [0, 0.6, 0.55], 0.15, o.blade ?? "#7fe3ff");
      else saberAt(k, arm[2], o.blade ?? "#7fe3ff");
    });
    for (const a of p.attach) {
      if (!i && a.slot === "wrist") {
        // A band round the forearm just above the hand, its axis along the forearm, as wide as the arm is
        const from = new THREE.Vector3(...arm[1]);
        const to = new THREE.Vector3(...arm[2]);
        const dir = to.clone().sub(from);
        const at = from.clone().add(dir.clone().multiplyScalar(0.8));
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize()));
        k.addModel(a.geometry, { at: [at.x, at.y, at.z], rot: [e.x, e.y, e.z], scale: a.scale * b });
      } else if (i && a.slot === "finger") {
        // A ring on the left hand, small as it is: drawn large enough to be seen
        k.addModel(a.geometry, { at: [arm[2][0], arm[2][1] - 0.012, arm[2][2] + 0.02], rot: [0, 0, 0], scale: 3 });
      } else if (i && a.slot === "shield") {
        // A generator is worn on the forearm with its emitter forward; a physical shield is carried on the arm's outer side
        if (/generator/.test(a.id)) k.addModel(a.geometry, { at: [arm[1][0] + 0.07 * b, arm[1][1] - 0.02, arm[1][2] + 0.06], rot: [Math.PI / 2, 0, 0], scale: a.scale * 0.7 });
        else k.addModel(a.geometry, { at: [arm[2][0] + 0.08, arm[2][1] + 0.05, arm[2][2] + 0.1], rot: [0, 0.35, 0], scale: a.scale });
      }
    }
    });
    });
    // The second pair of a four-armed person (a Besalisk; the user, 2026-11-05: "four arm animation variations"): limbs of their own (interiors/limbs.ts `lowerArms`: an upper
    // arm from the chest under the first pair and a forearm), resting bent with the hands at the belt, in their own time (they were one tube hung on the first pair's forearm)
    if (look.arms === 4) {
      const lowShoulder: V3 = [s * 0.17 * b, 0.2, 0.02];
      const lowElbow: V3 = [s * 0.2 * b, 0.0, -0.015];
      const lowHand: V3 = [s * 0.13 * b, 0.04, 0.19];
      const mid = (a: V3, c: V3): V3 => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
      const lowFit = (g: THREE.BufferGeometry, from: V3, to: V3, nominal: number) => fitLimb(g, { from, to, nominal, bulk: b, side: s > 0 ? 1 : -1 });
      k.limb(i ? LIMB.armL2 : LIMB.armR2, lowShoulder, () => {
        k.sphere((parts ? 0.05 : 0.056) * b, armored ? plate : sleeve, { at: lowShoulder, seg: [8, 6], finish: armored ? "sheen" : "matte" });
        if (parts) sculpt(k, parts.arm, { 0: { color: sleeve, finish: armored ? "sheen" : "matte" } }, (g) => lowFit(g, lowShoulder, lowElbow, NOMINAL.arm!));
        else {
          k.tube([lowShoulder, mid(lowShoulder, lowElbow), lowElbow], (t) => (0.046 - t * 0.006) * b, sleeve, { along: 4, around: 6, finish: armored ? "sheen" : "matte" });
          k.sphere(0.04 * b, armored ? p.under : sleeve, { at: lowElbow, seg: [8, 6] });
        }
        k.limb(i ? LIMB.foreL2 : LIMB.foreR2, lowElbow, () => {
          if (parts) sculpt(k, parts.fore, { 0: { color: sleeve, finish: armored ? "sheen" : "matte" }, 1: { color: glove, finish: o.gloves ? "sheen" : undefined } }, (g) => lowFit(g, lowElbow, lowHand, NOMINAL.fore!));
          else {
            k.tube([lowElbow, mid(lowElbow, lowHand), lowHand], (t) => (0.042 - t * 0.008) * b, sleeve, { along: 4, around: 6, finish: armored ? "sheen" : "matte" });
            k.sphere((o.gloves ? 0.05 : 0.044) * b, glove, { at: lowHand, scale: [0.85, 1.1, 0.95], seg: [7, 5], finish: o.gloves ? "sheen" : undefined });
          }
        });
      });
    }
  }
  // The neck and the head (2026-12-03, the user: "we also need our human characters to have necks - currently the heads sit directly on the
  // shoulders of the body - this is WRONG": the head was a fifth of the figure's height, where a real one is an eighth, and its jaw came down to the
  // top of the trunk. It is a tenth smaller (HEAD_SCALE: its hair, helmets, masks and faces with it) on a neck 3.6 cm longer, a column wider at its
  // root in the shoulders than under the jaw: about 5 cm of neck shows, and a person is 3 cm taller). (2026-12-04, the user: "shorten the neck so
  // the butt sits in the pocket": 2 units shorter, as a person's eye is no higher over the shoulders than a real one's, so that the head bowed and
  // canted down to a rifle's stock brings the eye onto its sight line with the butt in the pocket of the shoulder)
  const neckH = look.longNeck ? 0.196 : 0.096;
  // (its root flares out over the top of the trunk across the shoulders as the muscles from the neck to the shoulders do, so that the neck rises
  // out of sloping shoulders and not out of a flat shelf; but only across: front to back the flare is shallow, within the chest and the back
  // (2026-12-03, the user: "Necks protrude too far to front and back"), and the column is about as deep as it is wide, as a neck is)
  const neckColor = ((armored || p.plated) && o.head) || (p.costume?.helmet && CLOSED_HELMETS.has(o.head)) ? p.under : flesh;
  const neckTop = 0.43 + neckH + 0.01;
  // (the flare stays on the shoulders, its top a low dome inside the root of the neck, which bends away from it; its upper rings go with the neck, so
  // that a neck leaning far to one side, a rifle's stock under the cheek, stretches the slope of the shoulder up to it on the other side and does not
  // leave the dome's top bare under the ear)
  const flare = k.parts.length, flareTop = k.pointOf([0, 0.415, 0])[1];
  k.lathe([[0.118 * b, 0.366], [0.104 * b, 0.386], [0.086 * b, 0.405], [0.068 * b, 0.424], [0.056 * b, 0.433], [0.03 * b, 0.441], [0, 0.443]], neckColor, { scale: [1, 1, 0.46], seg: 20 });
  // A face is dressed in the finer pores of a face (not fur, scales or plating)
  const body = k.dress;
  // The neck bends (2026-12-03, the user: "the neck position is all wrong for the head canted over - the neck should bend to allow the head to reach
  // this position"): it turns at its root on the shoulders (LIMB.neck) and the head turns on the top of it, under the jaw, so that a head bowed and canted
  // down to a gun's stock is carried there by a neck bent along its length (limbs.ts adsHead shares the turn) and not swung over on a stiff column.
  // The face's own neck below the jaw goes with the neck, the column's top within the head with the head: the seam is under the jaw, where the
  // triangles across it stretch as skin does. The neck bends at its root between the shoulders, level with the top of the trunk (2026-12-04, the
  // user: "the neck joint needs to be repositioned slightly lower"; lower still, inside the trunk, its root slid sideways and the head came off it). The seam on the face runs along the jaw, from the throat under the chin up to the nape, so that the chin and the
  // underside of the jaw go with the head (2026-12-04, the user: "the chin disappears with the head canted into aiming position": cut level with
  // the jaw's pivot, the lower half of the chin stayed with the neck and was squashed into it as the head bowed)
  const headY = 0.525 + (neckH - 0.08) - 0.012;
  const jaw = headY - 0.08 * HEAD_SCALE;
  const from = k.parts.length;
  k.limb(LIMB.neck, [0, 0.38, -0.01], () => {
    k.lathe([[0.049 * b, 0.4], [0.047 * b, 0.44], [0.045 * b, (0.44 + neckTop) / 2], [0.044 * b, neckTop], [0, neckTop]], neckColor, { scale: [1, 1, 0.88], seg: 16 });
    const headFrom = k.parts.length;
    if (body && body[p.flesh] === "skin") k.dress = { [p.flesh]: "face", ...Object.fromEntries(Object.entries(body).filter(([c]) => c !== p.flesh)) };
    // (the head turns on its neck: to look where the gun points while the trunk is bladed)
    let throat: V3 = [0, 0, 0], nape: V3 = [0, 0, 0];
    k.limb(LIMB.head, [0, jaw, -0.01], () => k.group([0, headY, 0.005], undefined, HEAD_SCALE, () => {
      head(k, look, o, p);
      k.mark("chin", [0, -0.078, 0.07]);
      k.mark("eyeR", [-0.04, 0.017, 0.085]);
      // (the face's seam with the neck: from the throat just under the chin to the nape under the skull)
      [throat, nape] = [k.pointOf([0, -0.138, 0.033]), k.pointOf([0, -0.077, -0.094])];
    }));
    k.dress = body;
    const cut = k.pointOf([0, jaw, 0])[1];
    const slope = (nape[1] - throat[1]) / (nape[2] - throat[2]);
    const seam = (v: THREE.Vector3) => (v.z < nape[2] ? nape[1] : throat[1] + (v.z - throat[2]) * slope);
    k.reassign(from, (v) => (v.y > cut ? LIMB.head : -1), (_, i) => i < headFrom);
    k.reassign(headFrom, (v) => (v.y < seam(v) ? LIMB.neck : -1), (finish) => finish === "head");
  });
  k.reassign(flare, (v) => (v.y > flareTop ? LIMB.neck : -1), (_, i) => i === flare);
}

// A hilt and its blade drawn by the code (a fight's second saber, and the first until its model is in): `reach` how long the blade is against the usual
function saberAt(k: Kit, [x, y, z]: V3, blade: string, reach = 1.1) {
  k.cyl(0.018, 0.12, "#9aa3ad", { at: [x, y, z + 0.02], rot: [0.9, 0, 0], seg: 8, finish: "sheen" });
  const tip: V3 = [x + 0.02 * reach, y + 0.04 + 0.44 * reach, z + 0.06 + 0.36 * reach];
  k.rod([x, y + 0.04, z + 0.06], tip, 0.016, blade, { finish: "glow", seg: 8 });
  k.rod([x, y + 0.04, z + 0.06], tip, 0.03, blade, { finish: "haze", seg: 8 });
  k.markBlade([x, y + 0.04, z + 0.06], tip, blade);
}
// A lightwhip (2026-11-04): a hilt and a lash of three lengths, each hung from the last (limbs `weapon`, `whip1`, `whip2`) so that the lash can bend and
// follow the hand (interiors/limbs.ts lashBend)
function whipAt(k: Kit, hand: V3, blade: string) {
  const d = new THREE.Vector3(0, 0.6, 0.55).normalize();
  const at = (t: number): V3 => [hand[0] + d.x * t, hand[1] + d.y * t, hand[2] + d.z * t];
  k.rod(at(-0.04), at(0.08), 0.02, "#3a3a40", { finish: "sheen", seg: 8 });
  k.cyl(0.026, 0.02, "#9aa3ad", { at: at(0.085), rot: [0.9, 0, 0], seg: 8, finish: "sheen" });
  k.markBlade(at(0.085), at(0.4), blade);
  const lash = (a: V3, b: V3, r: number) => {
    k.rod(a, b, r, blade, { finish: "glow", seg: 6 });
    k.rod(a, b, r * 2.3, blade, { finish: "haze", seg: 6 });
  };
  // (a short length with the hilt, then two long ones that hang from it and from each other, each of two or three pieces bent a little further down than
  // the last, so that the lash is curved and, hung, droops in a curve (limbs.ts `lashBend` hangs the two long ones under their own weight when the whip
  // is not being used))
  const line = (from: V3, a0: number, pieces: [number, number][]): { pts: V3[]; a: number } => {
    const pts: V3[] = [from];
    let a = a0;
    let [x, y, z] = from;
    for (const [length, bend] of pieces) {
      a += bend;
      const [dy, dz] = [d.y * Math.cos(a) - d.z * Math.sin(a), d.y * Math.sin(a) + d.z * Math.cos(a)];
      [x, y, z] = [x + d.x * length, y + dy * length, z + dz * length];
      pts.push([x, y, z]);
    }
    return { pts, a };
  };
  const first = line(at(0.09), 0, [[0.18, 0]]);
  const p1 = first.pts[1];
  const second = line(p1, 0, [[0.24, 0], [0.24, 0.2]]);
  const p2 = second.pts[2];
  const third = line(p2, second.a, [[0.24, 0.12], [0.24, 0.2], [0.22, 0.28]]);
  lash(first.pts[0], p1, 0.011);
  k.limb(LIMB.whip1, p1, () => {
    k.sphere(0.012, blade, { at: p1, finish: "glow", seg: [6, 4] });
    second.pts.slice(0, -1).forEach((p, i) => { lash(p, second.pts[i + 1], 0.0095 - i * 0.0005); k.sphere(0.0095, blade, { at: second.pts[i + 1], finish: "glow", seg: [6, 4] }); });
    k.limb(LIMB.whip2, p2, () => {
      third.pts.slice(0, -1).forEach((p, i) => { lash(p, third.pts[i + 1], 0.0085 - i * 0.0008); k.sphere(0.0085 - i * 0.0008, blade, { at: third.pts[i + 1], finish: "glow", seg: [6, 4] }); });
    });
  });
}
// What someone holds: a blaster, a rifle across the body, a lit blade, a staff
function held(k: Kit, o: Outfit, right: V3, left: V3) {
  const [rx, ry, rz] = right;
  switch (o.hand) {
    case "pistol":
      k.box([0.04, 0.08, 0.05], "#2b2f36", { at: [rx, ry - 0.03, rz + 0.01], round: 0.01, finish: "sheen" });
      k.box([0.035, 0.04, 0.16], "#15171b", { at: [rx, ry, rz + 0.08], round: 0.01, finish: "sheen" });
      break;
    case "rifle":
    case "bowcaster": {
      const a: V3 = [rx - 0.03, ry - 0.04, rz - 0.06];
      const dir = new THREE.Vector3(...left).sub(new THREE.Vector3(...right)).normalize();
      const b: V3 = [left[0] + dir.x * 0.2, left[1] + dir.y * 0.2, left[2] + dir.z * 0.2];
      k.rod(a, b, 0.026, o.hand === "bowcaster" ? "#6b4f36" : "#15171b", { square: true, finish: "sheen" });
      k.box([0.04, 0.09, 0.04], "#2b2f36", { at: [rx, ry - 0.06, rz + 0.02], round: 0.01 });
      if (o.hand === "bowcaster") k.torus(0.12, 0.012, "#9aa3ad", { at: [b[0], b[1], b[2]], rot: [Math.PI / 2, 0, Math.atan2(dir.x, dir.z)], arc: Math.PI, seg: [4, 12], finish: "sheen" });
      break;
    }
    case "saber":
    case "saber2": {
      const blade = o.blade ?? "#7fe3ff";
      k.cyl(0.018, 0.12, "#9aa3ad", { at: [rx, ry, rz + 0.02], rot: [0.9, 0, 0], seg: 8, finish: "sheen" });
      k.rod([rx, ry + 0.04, rz + 0.06], [rx + 0.02, ry + 0.48, rz + 0.42], 0.016, blade, { finish: "glow", seg: 8 });
      k.rod([rx, ry + 0.04, rz + 0.06], [rx + 0.02, ry + 0.48, rz + 0.42], 0.03, blade, { finish: "haze", seg: 8 });
      k.markBlade([rx, ry + 0.04, rz + 0.06], [rx + 0.02, ry + 0.48, rz + 0.42], blade);
      if (o.hand === "saber2") {
        // (the other end of a double: a blade of the same kind as the first, glow and halo, the shaft between)
        k.rod([rx, ry - 0.04, rz - 0.02], [rx - 0.02, ry - 0.52, rz - 0.44], 0.016, blade, { finish: "glow", seg: 8 });
        k.rod([rx, ry - 0.04, rz - 0.02], [rx - 0.02, ry - 0.52, rz - 0.44], 0.03, blade, { finish: "haze", seg: 8 });
        k.markBlade([rx, ry - 0.04, rz - 0.02], [rx - 0.02, ry - 0.52, rz - 0.44], blade);
      }
      // (a crossguard's two short blades at the side of the hilt)
      if (o.kit === "crossguard") for (const side of [-1, 1]) k.rod([rx + side * 0.012, ry + 0.07, rz + 0.08], [rx + side * 0.1, ry + 0.1, rz + 0.13], 0.012, blade, { finish: "glow", seg: 6 });
      break;
    }
    case "pike":
    case "staff":
      k.rod([rx, ry - 0.5, rz + 0.02], [rx, ry + 0.75, rz + 0.04], 0.016, o.hand === "staff" ? "#2b2f36" : "#7b6a4a", { finish: "sheen" });
      k.cone(0.03, 0.12, o.hand === "staff" ? "#ffd166" : "#c9ccd2", { at: [rx, ry + 0.8, rz + 0.04], finish: o.hand === "staff" ? "glow" : "sheen", seg: 6 });
      break;
    case "gaffi":
      k.rod([rx, ry - 0.35, rz + 0.02], [rx, ry + 0.6, rz + 0.05], 0.02, "#6b5a3a");
      k.torus(0.08, 0.02, "#6b5a3a", { at: [rx, ry + 0.62, rz + 0.1], rot: [0, Math.PI / 2, 0], arc: Math.PI, seg: [5, 10] });
      break;
    case "vibro":
    case "axe":
      k.cyl(0.018, 0.16, "#3a2c20", { at: [rx, ry, rz + 0.03], seg: 6 });
      k.box(o.hand === "axe" ? [0.02, 0.16, 0.14] : [0.015, 0.4, 0.05], "#c9ccd2", { at: [rx, ry + (o.hand === "axe" ? 0.12 : 0.27), rz + (o.hand === "axe" ? 0.09 : 0.03)], round: 0.006, finish: "sheen" });
      break;
    case "tool":
      k.cyl(0.02, 0.18, "#f0a03c", { at: [rx, ry, rz + 0.06], rot: [1.3, 0, 0], seg: 6, finish: "sheen" });
      break;
    case "tray":
      k.cyl(0.12, 0.012, "#9aa3ad", { at: [rx, ry + 0.03, rz], seg: 16, finish: "sheen" });
      bottle(k, [rx + 0.04, ry + 0.035, rz], "#58c98b");
      break;
    case "datapad":
      k.box([0.12, 0.012, 0.09], "#2b2f36", { at: [(rx + left[0]) / 2, ry + 0.02, rz + 0.01], rot: [0.5, 0, 0], round: 0.005 });
      k.box([0.1, 0.004, 0.07], C.glow, { at: [(rx + left[0]) / 2, ry + 0.028, rz + 0.01], rot: [0.5, 0, 0], finish: "glow" });
      break;
  }
}

// A head at the origin (its middle), with what the species and the outfit put on it
// The iris and pupil of an eye (2026-11-04): a cap of a sphere facing +z, a circle of 0.0075 across at the edge, whose coordinates lay the picture of
// textures/figure/eye on it by where each vertex is (the middle of the picture the middle of the cap)
let IRIS: THREE.BufferGeometry | undefined;
// A Cerean's skull (2026-11-29): the person's head drawn up above the brow into a tall cone, rounded at its top and leaning a little back, its face and its texture
// the person's (it was a lathed cone with no face). In the head's own frame (the skull 0.100 by 0.118 by 0.112 about its middle); `g` is changed. The normals are made
// again where the head was drawn up, the same either side of a seam of the texture coordinates (by where the vertices are); below it they are the head's own.
export const CONE_FROM = 0.045;
export function coneSkull(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const before = g.attributes.normal ? (g.attributes.normal as THREE.BufferAttribute).clone() : undefined;
  const ys: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    ys.push(y);
    if (y <= CONE_FROM) continue;
    const u = Math.min(1, (y - CONE_FROM) / 0.073);
    const lift = CONE_FROM + (y - CONE_FROM) * (1 + 1.55 * u);
    const t = Math.min(1, (lift - CONE_FROM) / 0.2);
    const narrow = 1 - 0.34 * t * t;
    pos.setXYZ(i, pos.getX(i) * narrow, lift, pos.getZ(i) * narrow - 0.035 * t * t);
  }
  pos.needsUpdate = true;
  if (!before) return g;
  g.computeVertexNormals();
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const sum = new Map<string, THREE.Vector3>();
  const keyOf = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(i);
    const v = sum.get(k) ?? new THREE.Vector3();
    v.x += nor.getX(i); v.y += nor.getY(i); v.z += nor.getZ(i);
    sum.set(k, v);
  }
  for (let i = 0; i < pos.count; i++) {
    if (ys[i] < CONE_FROM - 0.006) nor.setXYZ(i, before.getX(i), before.getY(i), before.getZ(i));
    else {
      const v = sum.get(keyOf(i))!.clone().normalize();
      nor.setXYZ(i, v.x, v.y, v.z);
    }
  }
  nor.needsUpdate = true;
  return g;
}

// The face of a head for its markings (2026-11-29): the triangles of the head's part that lie in MARK_RECT of its cell (the cell is where its coordinates are), lifted a
// hair off it along their normals (MARK_LIFT, in the head's own units), their coordinates turned to cell `cell` of the markings' picture (MARK_GRID by MARK_GRID cells,
// each MARK_RECT of a head's cell: tools/build-head-textures.mjs paints them in the same face plane). Made once for each head and cell.
export const MARK_GRID = 4;
export const MARK_RECT = { u0: 0.19, u1: 0.81, v0: 0.14, v1: 0.82 };
const MARK_LIFT = 0.0008;
const MARKED = new Map<string, THREE.BufferGeometry>();
export function markGeometry(head: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const key = `${head.uuid}:${cell}`;
  const have = MARKED.get(key);
  if (have) return have.clone();
  const pos = head.attributes.position as THREE.BufferAttribute;
  const nor = head.attributes.normal as THREE.BufferAttribute | undefined;
  const uv = head.attributes.uv as THREE.BufferAttribute | undefined;
  const out = new THREE.BufferGeometry();
  if (!uv || !nor) return out;
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i));
  }
  const local = (i: number): [number, number] => [(uv.getX(i) - u0) / (u1 - u0 || 1), (uv.getY(i) - v0) / (v1 - v0 || 1)];
  const inside = ([a, b]: [number, number]) => a >= MARK_RECT.u0 && a <= MARK_RECT.u1 && b >= MARK_RECT.v0 && b <= MARK_RECT.v1;
  const index = head.index ? Array.from(head.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  const [cx, cy] = [cell % MARK_GRID, Math.floor(cell / MARK_GRID)];
  const P: number[] = [], N: number[] = [], T: number[] = [];
  for (let t = 0; t + 2 < index.length; t += 3) {
    const tri = [index[t], index[t + 1], index[t + 2]];
    const at = tri.map(local);
    if (!at.every(inside)) continue;
    tri.forEach((i, j) => {
      const [nx, ny, nz] = [nor.getX(i), nor.getY(i), nor.getZ(i)];
      P.push(pos.getX(i) + nx * MARK_LIFT, pos.getY(i) + ny * MARK_LIFT, pos.getZ(i) + nz * MARK_LIFT);
      N.push(nx, ny, nz);
      T.push((cx + (at[j][0] - MARK_RECT.u0) / (MARK_RECT.u1 - MARK_RECT.u0)) / MARK_GRID, (cy + (at[j][1] - MARK_RECT.v0) / (MARK_RECT.v1 - MARK_RECT.v0)) / MARK_GRID);
    });
  }
  out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(T, 2));
  MARKED.set(key, out);
  return out.clone();
}

function irisCap(): THREE.BufferGeometry {
  if (!IRIS) {
    const g = new THREE.SphereGeometry(0.0165, 16, 3, 0, Math.PI * 2, 0, 0.565);
    g.rotateX(Math.PI / 2);
    g.scale(0.85, 0.85, 0.65);
    const p = g.attributes.position as THREE.BufferAttribute;
    let r = 0;
    for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getY(i)));
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = 0.5 + p.getX(i) / (2 * r); uv[i * 2 + 1] = 0.5 + p.getY(i) / (2 * r); }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    IRIS = g;
  }
  return IRIS.clone();
}

// Which hair a person has (2026-11-04; the hair meshes of tools/blender/build-hair.py, interiors/body.ts HAIR_FILE): drawn from their name's hash (`seed`,
// bits 2 to 8 of it are in the model's key), from a list for each of the two heads; "" is none. A beard, for some of the men: the same way.
export const HAIR_MALE = ["hair_crop", "hair_short", "hair_short", "hair_quiff", "hair_slick", "hair_messy", "hair_curls", "hair_buzz", "hair_tail", "hair_knot", "hair_long", "hair_mohawk", "", "hair_crop", "hair_short", "hair_messy"];
export const HAIR_FEMALE = ["hair_long", "hair_long", "hair_wavy", "hair_wavy", "hair_bob", "hair_tail", "hair_knot", "hair_braid", "hair_messy", "hair_slick", "hair_short", "hair_curls", "hair_bob", "hair_wavy", "hair_tail", "hair_long"];
export const BEARDS = ["", "", "", "", "beard_stubble", "beard_moustache", "beard_goatee", "beard_short", "beard_full", "", "beard_short", "", "beard_stubble", "", "beard_full", ""];
// (the styles with hair that hangs free: it swings)
export const HANGING = new Set(["hair_long", "hair_wavy", "hair_bob", "hair_tail", "hair_braid"]);
export const hairStyleOf = (seed: number, fem: boolean) => (fem ? HAIR_FEMALE : HAIR_MALE)[(seed >> 2) & 15];
export const beardOf = (seed: number) => BEARDS[(seed >> 5) & 15];
// A person's face (2026-11-05, the user: "a few variations to retain originality between characters"): one of two kinds for each sex (the heads `head_m`, `head_m2`,
// `head_f`, `head_f2` of tools/blender/build-head.py TYPES: the nose, the lips, the brow ridge, the chin), the brows one of three (`brows_<kind>_<0..2>`: soft and arched,
// straight and thick, thin with a high arch), and the head a little wider or narrower and taller or shorter. All from the name's hash, in the bits the hair does not use.
// (nine more bits of a name's hash, above the hue's own: the kind of face, the brows, the fit of the head)
export const faceBits = (text: string) => {
  let h = 2166136261;
  for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return ((h >>> 7) & 0x1ff) << 9;
};
export const faceKindOf = (seed: number, fem: boolean) => `${fem ? "f" : "m"}${(seed >> 9) & 1 ? "2" : ""}`;
export const browKindOf = (seed: number) => ((seed >> 10) & 3) % 3;
export const headFitOf = (seed: number): V3 => {
  const w = ((seed >> 12) & 7) - 3.5;
  const h = ((seed >> 15) & 7) - 3.5;
  return [1 + w * 0.0065, 1 + h * 0.007, 1 - w * 0.003];
};

function head(k: Kit, look: Look, o: Outfit, p: Body) {
  const face = p.flesh;
  // (the machine's head, the masks and the heads with a snout, in head.glb: tools/blender/build-head.py, build-gear.py; the primitives below stay for until it is in)
  const gear = faceParts();
  const helmet = o.head;
  const covered = ["trooper", "scout", "pilot", "tiepilot", "bounty", "guard", "helmet", "deathtrooper"].includes(helmet) || look.mask === "wraps";
  if (look.head === "hammer" && !covered && !(look.speciesHead && speciesParts()?.[`sphead_${look.speciesHead}`])) {
    // A neck that curves forward into a wide head with an eye at either end
    k.tube([[0, -0.08, 0], [0, 0.0, 0.05], [0, 0.04, 0.12]], 0.05, face, { along: 6, around: 8 });
    k.capsule(0.07, 0.2, face, { at: [0, 0.06, 0.15], rot: [0, 0, Math.PI / 2], seg: 12 });
    k.pair((s) => k.sphere(0.022, "#15171b", { at: [s * 0.15, 0.08, 0.2], finish: "sheen", seg: [8, 6] }));
    return;
  }
  // The skull
  const skull: Record<Look["head"], { scale: V3; at: V3; rot?: V3 }> = {
    round: { scale: [0.92, 1.05, 0.98], at: [0, 0, 0] },
    cone: { scale: [0.9, 1.0, 0.95], at: [0, 0, 0] },
    cranium: { scale: [1.08, 1.38, 1.12], at: [0, 0.035, -0.01] },
    dome: { scale: [0.95, 1.3, 1.22], at: [0, 0.03, -0.02], rot: [-0.35, 0, 0] },
    long: { scale: [0.82, 1.25, 1.4], at: [0, 0.03, -0.03], rot: [-0.55, 0, 0] },
    flat: { scale: [1.25, 0.82, 1.08], at: [0, -0.01, 0] },
    hammer: { scale: [1, 1, 1], at: [0, 0, 0] },
  };
  const sk = skull[look.head];
  // (a costume kit's helmet where it is in (tools/blender/build-armour.py): one that closes over the face in place of the head; an open one, a pilot's, a Rebel trooper's
  // or an officer's cap, drawn over the head below, where the head is a person's round one with nothing growing out of it)
  const kitHelmet = p.costume?.helmet && (CLOSED_HELMETS.has(helmet) || OPEN_HELMETS.has(helmet)) ? p.costume.helmet : undefined;
  const kitStyle = p.costume?.style;
  if (kitHelmet && kitStyle && CLOSED_HELMETS.has(helmet)) {
    const dressed = costumeDress(kitStyle, "helmet", o);
    const shell = dressed[0].color;
    const dress = k.dress;
    k.dress = { ...dress, [shell]: (luminance(shell) > 0.5 ? "shell" : "plate") as Finish };
    sculpt(k, kitHelmet, dressed, (g) => g.clone());
    k.dress = dress;
    return;
  }
  const openHelmet = kitHelmet && kitStyle && OPEN_HELMETS.has(helmet) && look.head === "round" && !look.speciesHead && !look.montrals && !look.lekku && !look.horns && !look.headTentacles && !look.antennae && !look.mask ? kitHelmet : undefined;
  if (helmet === "trooper" || helmet === "deathtrooper" || helmet === "navy") {
    const shell = helmet === "deathtrooper" || helmet === "navy" ? "#1b1d21" : o.armor ?? "#e9edf0";
    k.sphere(0.128, shell, { scale: [0.95, 1.06, 1.06], finish: "sheen", seg: [18, 14] });
    k.torus(0.125, 0.016, shell, { at: [0, -0.03, 0], rot: [Math.PI / 2, 0, 0], scale: [0.97, 1.08, 1], finish: "sheen", seg: [6, 20] });
    if (helmet !== "navy") {
      k.pair((s) => k.sphere(0.034, helmet === "deathtrooper" ? "#4ade80" : "#101318", { at: [s * 0.045, 0.012, 0.108], scale: [1.2, 0.8, 0.5], finish: helmet === "deathtrooper" ? "glow" : "sheen", seg: [10, 8] }));
      k.box([0.07, 0.04, 0.04], "#2b2f36", { at: [0, -0.06, 0.11], round: 0.015 });
      k.pair((s) => k.cyl(0.03, 0.02, "#9aa3ad", { at: [s * 0.122, -0.01, 0], rot: [0, 0, Math.PI / 2], seg: 10, finish: "sheen" }));
    } else k.box([0.14, 0.05, 0.03], "#101318", { at: [0, 0.0, 0.11], round: 0.02, finish: "sheen" });
    return;
  }
  if (helmet === "scout") {
    k.sphere(0.122, o.armor ?? "#e9edf0", { scale: [0.95, 1.0, 1.05], finish: "sheen", seg: [16, 12] });
    k.box([0.17, 0.045, 0.05], "#101318", { at: [0, 0.015, 0.1], round: 0.018, finish: "sheen" });
    k.box([0.05, 0.06, 0.08], o.armor ?? "#e9edf0", { at: [0, -0.06, 0.11], round: 0.02, finish: "sheen" });
    return;
  }
  if (helmet === "tiepilot") {
    k.sphere(0.13, "#1d1f24", { scale: [0.95, 1.05, 1.05], finish: "sheen", seg: [16, 12] });
    k.pair((s) => k.sphere(0.04, "#0b0d10", { at: [s * 0.05, 0.015, 0.105], finish: "glass", seg: [10, 8] }));
    k.box([0.06, 0.05, 0.05], "#3a3f46", { at: [0, -0.06, 0.11], round: 0.015 });
    k.pair((s) => k.tube([[s * 0.02, -0.07, 0.12], [s * 0.05, -0.16, 0.13], [s * 0.04, -0.24, 0.12]], 0.012, "#3a3f46", { along: 6, around: 5 }));
    return;
  }
  // A sealed suit's helmet: a bubble over the face (a space suit), a brass dome with a window (diving), a hood with a visor and a filter
  // (hazard); the face shows through the bubble, not through the others
  if (helmet === "dive") {
    k.sphere(0.145, "#b9893a", { scale: [1, 1.05, 1.05], finish: "sheen", seg: [18, 14] });
    k.sphere(0.06, "#bfe8f5", { at: [0, 0.01, 0.1], scale: [1.15, 1, 0.5], finish: "glass", seg: [12, 8] });
    k.pair((s) => k.cyl(0.018, 0.02, "#8a6a2a", { at: [s * 0.1, 0.01, 0.07], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" }));
    k.torus(0.13, 0.02, "#8a6a2a", { at: [0, -0.1, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 18], finish: "sheen" });
    return;
  }
  if (helmet === "hazmat") {
    k.sphere(0.138, o.top, { scale: [0.98, 1.06, 1.06], finish: "cloth", seg: [16, 12] });
    k.box([0.15, 0.06, 0.03], "#1b2a38", { at: [0, 0.02, 0.118], round: 0.02, finish: "glass" });
    k.cyl(0.03, 0.06, "#59636d", { at: [0, -0.06, 0.13], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "sheen" });
    return;
  }
  if (helmet === "guard") {
    k.lathe([[0.13, -0.12], [0.135, -0.05], [0.13, 0.05], [0.1, 0.15], [0.05, 0.22], [0, 0.24]], o.top, { seg: 18, finish: "sheen" });
    k.box([0.09, 0.012, 0.02], "#0b0d10", { at: [0, 0.02, 0.128] });
    return;
  }
  if (helmet === "bounty") {
    k.sphere(0.128, o.armor ?? "#8a8f96", { scale: [0.95, 1.05, 1.05], finish: "sheen", seg: [16, 12] });
    k.box([0.14, 0.03, 0.03], "#0b0d10", { at: [0, 0.03, 0.115], round: 0.008 });
    k.box([0.03, 0.09, 0.03], "#0b0d10", { at: [0, -0.02, 0.118], round: 0.008 });
    k.cyl(0.006, 0.12, "#9aa3ad", { at: [-0.12, 0.08, 0.02], rot: [0.3, 0, 0], seg: 4 });
    return;
  }
  if ((helmet === "helmet" || helmet === "pilot") && !openHelmet) {
    k.sphere(0.13, helmet === "pilot" ? "#d9752b" : o.armor ?? "#59636d", { theta: [0, 1.9], scale: [0.95, 1.05, 1.05], finish: "sheen", seg: [16, 10] });
    k.sphere(0.108, face, { scale: sk.scale, at: sk.at, seg: [14, 10] });
    k.box([0.15, 0.05, 0.03], "#1b2a38", { at: [0, 0.02, 0.105], round: 0.02, finish: "glass" });
    return;
  }
  if (look.machine) {
    if (gear?.machine_head) {
      // (a shell with sockets for the lenses, a mouth grille and ear discs; the lenses are lit, the code's)
      sculpt(k, gear.machine_head.part, { 0: { color: face, finish: "sheen" }, 1: { color: "#1b1d21", finish: "sheen" } }, (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: [sk.scale[0] / 0.92, sk.scale[1] / 1.05, sk.scale[2] / 0.98] });
      k.pair((s) => k.sphere(0.021, p.eye || "#ffd23f", { at: [s * 0.042, 0.02, 0.113], finish: "glow", seg: [10, 7] }));
      return;
    }
    k.sphere(0.12, face, { scale: [0.92, 1.0, 0.95], finish: "sheen", seg: [16, 12] });
    k.pair((s) => k.sphere(0.024, p.eye || "#ffd23f", { at: [s * 0.042, 0.02, 0.1], finish: "glow", seg: [8, 6] }));
    k.box([0.05, 0.02, 0.02], "#1b1d21", { at: [0, -0.05, 0.105], round: 0.006 });
    return;
  }
  if (look.mask === "wraps") {
    if (gear?.mask_wraps) {
      // (wound in cloth, ridged a wrap to a ridge; two goggles and a grille)
      sculpt(k, gear.mask_wraps.part, { 0: { color: "#b9a07a", finish: "weave" }, 1: { color: "#2b2522", finish: "sheen" }, 2: { color: "#6b5a3a", finish: "sheen" } }, (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: [sk.scale[0] / 0.92, sk.scale[1] / 1.05, sk.scale[2] / 0.98] });
      return;
    }
    k.blob(0.12, "#b9a07a", { smooth: true, rough: 0.12, seed: p.seed, squash: [0.95, 1.08, 1.0] });
    k.pair((s) => k.cyl(0.026, 0.05, "#2b2522", { at: [s * 0.042, 0.02, 0.105], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "sheen" }));
    k.cyl(0.022, 0.06, "#6b5a3a", { at: [0, -0.05, 0.11], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" });
    return;
  }
  // (the sculpted head: skull, brow, nose, lips, chin and, where this species has no ears of its own, ears; interiors/body.ts)
  const plainEars = !look.ears && !look.fur && !look.headTentacles && !look.lekku && !look.montrals && helmet !== "hood" && look.head !== "hammer";
  // (a species with a muzzle, a snout or a beak has a head of its own in body.glb; a trunk or a beak goes on the flat-faced one)
  const body = bodyParts();
  // (a species with a head of its own, sculpted from the reference stills: species.glb, once it is in; it takes the place of the snouted heads and the person's)
  const kinds = speciesParts();
  const own = look.speciesHead ? kinds?.[`sphead_${look.speciesHead}`]?.part : undefined;
  const ownSpec = own && look.speciesHead ? SPECIES_HEADS[look.speciesHead] : undefined;
  const variant = own ? "" : look.snout === "muzzle" ? "head_muzzle" : look.snout === "long" ? "head_long" : look.snout === "short" ? "head_short" : look.snout === "pig" ? "head_pig" : look.snout ? "head_flat" : "";
  // (a person's head with its own texture coordinates and baked normal map, where the face is skin: build-head.py; else the one before it)
  const kind = faceKindOf(p.seed, !!p.fem);
  const fresh = !variant && k.dress?.[face] === "face" ? (faceParts()?.[`head_${kind}`] ?? faceParts()?.[p.fem ? "head_f" : "head_m"])?.part : undefined;
  // (a head with a snout: the new one if it is in (its heads are in the file as head_muzzle, head_long ...), else body.glb's)
  const snouted = variant ? gear?.[variant]?.part : undefined;
  const headParts = own ?? (variant ? snouted ?? body?.more?.[variant]?.part : fresh ?? body?.head);
  // (a Cerean's cone of a skull is the person's head drawn up into it: coneSkull; on any other head it is the lathe below)
  const cone = look.head === "cone" && !own && !!fresh && headParts === fresh;
  // (a species' own head is drawn under its mask too: a Kubaz's goggles, a Kaleesh's bone mask, made to sit on it)
  const molded = headParts && (!look.mask || !!own) && !look.machine && (own || (look.head !== "cone" && look.head !== "hammer") || cone) ? headParts : undefined;
  const drawn = (g: THREE.BufferGeometry) => (cone ? coneSkull(g) : g);
  const drops = new Set(ownSpec?.drops ?? []);
  // (made for a skull of 0.100 by 0.118 by 0.112: the sphere's scale, as it was; the hair and brows, made for the same skull, take it too)
  const fit = headFitOf(p.seed);
  const skullScale: V3 = [sk.scale[0] * 0.98 * fit[0], sk.scale[1] * 0.975 * fit[1], sk.scale[2] * 1.027 * fit[2]];
  // Hair, brows and beards drawn as cards (tools/blender/build-hair.py), where this head is the one they were made for
  const hairs = molded && fresh && headParts === fresh ? hairParts() : null;
  // (2026-11-30: an own head's regions: its bare skin in the species finish, its horn, and its fur (3), drawn in the fur finish in the hair's colour with the shells over it
  // (a Talz's, an Ortolan's, a Gotal's); the bare skin of a furred head is the skin's colour, not the hair's. What grows out of it (`parts`) is dressed the same way)
  const furredHead = !!own?.[3];
  const bareSkin = furredHead ? p.skin : face;
  const hornOf = mix("#6e5a44", p.skin, 0.25);
  if (look.head === "cone" && !own && !cone) k.lathe([[0, -0.11], [0.095, -0.085], [0.115, 0], [0.095, 0.1], [0.06, 0.2], [0, 0.25]], face, { seg: 16 });
  // (its own head is made at its own size and shape, its sockets where SPECIES_HEADS puts the eyes: only a person's small differences of build are laid on it)
  else if (molded && own) sculpt(k, own, { 0: { color: bareSkin, finish: "species" }, 1: { color: hornOf, finish: "species" }, 3: { color: face, finish: "fur" } }, (g) => g.clone(), { scale: [fit[0], fit[1], fit[2]] });
  else if (molded) {
    const scale = skullScale;
    // (where the face is skin the new heads are drawn in the head finish, their own coordinates and baked maps; fur and scales keep the dress their colour has, the
    // mark painted on the vertices for the nose and the mouth)
    const baked = (fresh && headParts === fresh) || (snouted && headParts === snouted && k.dress?.[face] === "face");
    const dressed: Record<number, { color: string; finish?: Finish }> = { 0: { color: face, finish: baked ? "head" : undefined } };
    if (plainEars) dressed[3] = { color: face };
    sculpt(k, molded, dressed, (g) => { const c = g.clone(); if (baked) c.deleteAttribute("mark"); return drawn(c); }, { at: sk.at, rot: sk.rot, scale });
    // (its markings: the face again, a hair off it, cut out by the family's pattern, one of three by the person: markGeometry)
    if (look.marks && fresh && headParts === fresh && molded[0]) {
      const m = look.marks;
      const cell = MARK_FAMILIES.indexOf(m.family) * 3 + (((p.seed >> 12) & 3) % 3);
      const dark = m.family === "ink" || m.family === "geometric";
      const color = dark && luminance(face) < 0.2 ? "#d8d0c4" : m.colors[(p.seed >> 13) % m.colors.length];
      const dress = k.dress;
      k.dress = undefined;
      k.add(drawn(markGeometry(molded[0], cell)), color, { at: sk.at, rot: sk.rot, scale, finish: "marks" });
      k.dress = dress;
    }
  } else k.sphere(0.115, face, { scale: sk.scale, at: sk.at, rot: sk.rot, seg: [12, 9] });
  // Eyes
  const eyeColor = look.glowEyes ? p.eye || "#ff3b30" : look.eyeSize === "small" ? "#15171b" : p.eye && p.eye !== "#2a2a2e" ? shade(p.eye, 0.6) : "#101318";
  const eyeFinish: Finish = look.glowEyes ? "glow" : "sheen";
  const eyes = (positions: V3[], r: number) => positions.forEach((at) => k.sphere(r, eyeColor, { at, finish: eyeFinish, seg: r > 0.03 ? [8, 6] : [5, 4] }));
  if (own && ownSpec) {
    // (in the sockets of the species' own head: big and dark, or in the eye's colour)
    const [ex, ey, ez, er] = ownSpec.eyes;
    const own_eye = look.glowEyes ? eyeColor : p.eye && p.eye !== "#2a2a2e" ? shade(p.eye, 0.75) : "#101318";
    // (2026-11-30: glossy, as they were drawn: not dressed in a finish of the clothes whose colour theirs happens to match, which left a Selkath's eyes matte leather
    // and they read as empty sockets)
    const dress = k.dress;
    k.dress = undefined;
    // (one eye in the middle, an Abyssin's, is drawn once)
    if (ex === 0) k.sphere(er, own_eye, { at: [0, ey * fit[1], ez * fit[2]], finish: eyeFinish, seg: er > 0.03 ? [12, 9] : [8, 6] });
    else k.pair((s) => k.sphere(er, own_eye, { at: [s * ex * fit[0], ey * fit[1], ez * fit[2]], finish: eyeFinish, seg: er > 0.03 ? [12, 9] : [8, 6] }));
    // (and after the pair, a third in the middle (a Gran's), or a second pair where its x is not 0 (a Talz's))
    if (ownSpec.eyes.length >= 8) {
      const [tx, ty, tz, tr] = ownSpec.eyes.slice(4, 8);
      const more = (s: number) => k.sphere(tr, own_eye, { at: [s * tx * fit[0], ty * fit[1], tz * fit[2]], finish: eyeFinish, seg: [8, 6] });
      if (tx === 0) more(1);
      else k.pair(more);
    }
    k.dress = dress;
    // (what grows out of the head, made for it: a Chagrian's lethorns and a male's horns, a Gotal's head cones, an Ortolan's ears, a Selkath's lobes, a Sith's face
    // tentacles, a Rakata's eye stalks, a Kaleesh's tusks; horns only where the rules give the species horns, and to the sex they name)
    for (const x of ownSpec.parts ?? []) {
      const piece = kinds?.[x.name]?.part;
      if (!piece || (x.horns && (!look.horns || (look.hornSex && look.hornSex !== (p.fem ? "female" : "male"))))) continue;
      const dressed: Record<number, { color: string; finish?: Finish }> = { 0: { color: bareSkin }, 1: { color: hornOf, finish: "sheen" }, 3: { color: face, finish: "fur" } };
      if (x.pair) k.pair((s) => sculpt(k, piece, dressed, (g) => g.clone(), { scale: [s * fit[0], fit[1], fit[2]] }));
      else sculpt(k, piece, dressed, (g) => g.clone(), { scale: [fit[0], fit[1], fit[2]] });
    }
  } else if (look.eyeStalks) {
    k.pair((s) => {
      k.tube([[s * 0.03, 0.08, 0.02], [s * 0.05, 0.16, 0.04], [s * 0.06, 0.22, 0.06]], 0.012, face, { along: 6, around: 5 });
      eyes([[s * 0.06, 0.23, 0.07]], 0.028);
    });
  } else if (look.eyeCount === 1) eyes([[0, 0.02, 0.105]], 0.03);
  else if (look.eyeCount === 3) eyes([[-0.045, 0.015, 0.1], [0.045, 0.015, 0.1], [0, 0.06, 0.095]], 0.02);
  else if (look.eyeCount >= 4) eyes([[-0.04, 0.02, 0.1], [0.04, 0.02, 0.1], [-0.07, 0.05, 0.08], [0.07, 0.05, 0.08], ...(look.eyeCount > 4 ? ([[-0.02, 0.06, 0.1], [0.02, 0.06, 0.1]] as V3[]) : [])], 0.016);
  else if (look.eyeSize === "side") eyes([[-0.088, 0.03, 0.05], [0.088, 0.03, 0.05]], 0.042);
  else if (look.eyeSize === "big") eyes([[-0.052, 0.018, 0.085], [0.052, 0.018, 0.085]], 0.036);
  else if (look.glowEyes) eyes([[-0.04, 0.015, 0.1], [0.04, 0.015, 0.1]], 0.016);
  else k.pair((s) => {
    // An eye: its white, the iris in the eye's colour and the pupil, under a brow in the hair's colour (or a darker skin), set in a lid
    const at: V3 = [s * 0.04 * (molded ? skullScale[0] : 1), 0.015, molded ? 0.09 : 0.098];
    // (on the sculpted head the eye is a size smaller and the iris smaller still, a ring of white round it: the lids are in the head)
    const fine = !!hairs || !!snouted;
    const iris = p.eye && p.eye !== "#2a2a2e" ? p.eye : "#4e3420";
    if (fine) {
      // (the white a little off white, an iris disc drawn with its own picture (fibres, a dark ring, a black pupil), a catchlight, and the lid on the limb that blinks)
      // (2026-11-05, "weird expressions": the eye was a size too large and the lid too high, a stare; now a smaller eye, the iris covered a little by the lid at rest)
      k.sphere(0.0148, "#e8e2d8", { at, scale: [1.1, 0.74, 0.6], finish: "sheen", seg: [10, 7] });
      // (the iris and its glint turn about the eyeball, so that the eye looks about: limbs gazeR and gazeL)
      k.limb(s > 0 ? LIMB.gazeL : LIMB.gazeR, at, () => {
        k.add(irisCap(), iris, { at: [at[0], at[1], at[2] + 0.0008], scale: 0.9, finish: "eye" });
        k.sphere(0.0021, "#ffffff", { at: [at[0] - 0.0026, at[1] + 0.0030, at[2] + 0.0100], finish: "glow", seg: [5, 4] });
      });
      k.limb(LIMB.lids, [0, 0.015, molded ? 0.088 : 0.096], () => k.sphere(0.0166, face, { at: [at[0], at[1] + 0.0028, at[2] - 0.0015], scale: [1.12, 0.52, 0.64], theta: [0, 1.34], seg: [8, 4] }));
      // (the lower lid: a low cap that rises under the iris, so that no white shows under it: a stare shows white all round the iris)
      k.sphere(0.0166, face, { at: [at[0], at[1] - 0.0036, at[2] - 0.0008], scale: [1.14, 0.45, 0.7], theta: [1.8, Math.PI], seg: [8, 4] });
    } else {
      k.sphere(0.019, "#ece6dc", { at, scale: [1.2, 0.85, 0.6], finish: "sheen", seg: [8, 6] });
      k.sphere(0.0105, iris, { at: [at[0], at[1], at[2] + 0.009], scale: [1, 1, 0.5], finish: "sheen", seg: [8, 6] });
      k.sphere(0.005, "#0b0b0d", { at: [at[0], at[1], at[2] + 0.0125], scale: [1, 1, 0.5], finish: "sheen", seg: [6, 4] });
      k.sphere(0.021, face, { at: [at[0], at[1] + 0.006, at[2] - 0.002], scale: [1.2, 0.5, 0.62], theta: [0, 1.2], seg: [8, 4] });
    }
    if (!look.fur && !hairs) k.box([0.034, 0.007, 0.012], p.hair || shade(face, 0.6), { at: [s * 0.042, 0.04, molded ? 0.102 : 0.104], rot: [0.1, 0, s * -0.12], round: 0.003 });
  });
  // (the brows: cards of the hair's colour on the brow ridge, where this head has hair of the cards')
  const brows = hairs ? hairs[`brows_${kind}_${browKindOf(p.seed)}`] ?? hairs.brows : undefined;
  if (hairs && !look.fur && brows) sculpt(k, brows.part, { 0: { color: p.hair ? shade(p.hair, 0.85) : shade(face, 0.55), finish: "strand" } }, (g) => drawn(g.clone()), { at: sk.at, rot: sk.rot, scale: skullScale });
  // The middle of the face: a snout, a trunk, a beak, a muzzle, or a nose and a mouth
  const fore = shade(face, 1.1);
  if (drops.has("snout")) { /* (in the head) */ }
  else if (look.snout === "pig") {
    k.cyl(0.045, 0.05, fore, { at: [0, -0.034, molded ? 0.128 : 0.115], rot: [Math.PI / 2, 0, 0], seg: 12 });
    k.pair((s) => k.sphere(0.01, "#15171b", { at: [s * 0.016, -0.034, molded ? 0.153 : 0.14], seg: [6, 4] }));
  } else if (look.snout === "trunk") k.tube([[0, -0.01, 0.1], [0, -0.06, 0.15], [0, -0.13, 0.15]], (t) => 0.03 * (1 - t * 0.5), face, { along: 8, around: 6 });
  else if (look.snout === "beak") {
    if (molded && body?.more?.beak) sculpt(k, body.more.beak.part, { 0: { color: "#c9a24a", finish: "sheen" } }, (g) => g.clone());
    else k.cone(0.03, 0.09, "#c9a24a", { at: [0, -0.02, 0.14], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" });
  } else if (molded) { /* (the muzzle, long and short snouts are in the head) */ }
  else if (look.snout === "muzzle") k.box([0.08, 0.06, 0.07], fore, { at: [0, -0.04, 0.1], round: 0.03 });
  else if (look.snout === "long") k.capsule(0.035, 0.07, fore, { at: [0, -0.04, 0.12], rot: [Math.PI / 2 + 0.3, 0, 0], seg: 8 });
  else if (look.snout === "short") k.capsule(0.032, 0.03, fore, { at: [0, -0.035, 0.11], rot: [Math.PI / 2, 0, 0], seg: 8 });
  else if (!look.mask && !molded) {
    // A nose with a bridge and nostrils, lips, and the line of the cheekbones
    k.box([0.016, 0.04, 0.02], face, { at: [0, 0.0, 0.108], rot: [-0.25, 0, 0], round: 0.007 });
    k.sphere(0.017, fore, { at: [0, -0.016, 0.114], scale: [1.05, 0.9, 0.95], seg: [8, 6] });
    k.pair((s) => k.sphere(0.0045, shade(face, 0.45), { at: [s * 0.007, -0.026, 0.117], seg: [5, 4] }));
    const lip = mix(face, "#b5524a", 0.32);
    k.capsule(0.0048, 0.022, lip, { at: [0, -0.047, 0.106], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.7], seg: 6 });
    k.capsule(0.0058, 0.018, shade(lip, 0.92), { at: [0, -0.055, 0.105], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.7], seg: 6 });
    k.box([0.03, 0.0025, 0.004], shade(face, 0.45), { at: [0, -0.051, 0.11] });
  }
  const overlay = { at: sk.at, rot: sk.rot, scale: skullScale };
  // (a mask on a species' own head is laid on it as the head is drawn, at its own size: the Kaleesh's face is a person's under the bone mask, the Kubaz's head is made to
  // take the goggles' strap and its eyes are in their cups)
  const masked = own ? { scale: [fit[0], fit[1], fit[2]] as V3 } : overlay;
  if (look.mask === "rebreather") {
    if (gear?.mask_rebreather) sculpt(k, gear.mask_rebreather.part, { 0: { color: "#9aa3ad", finish: "sheen" }, 1: { color: "#2b2f36", finish: "sheen" } }, (g) => g.clone(), masked);
    else {
      k.pair((s) => k.cyl(0.026, 0.03, "#101318", { at: [s * 0.042, 0.02, 0.1], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "glass" }));
      k.box([0.09, 0.06, 0.05], "#9aa3ad", { at: [0, -0.05, 0.105], round: 0.02, finish: "sheen" });
      k.pair((s) => k.cyl(0.008, 0.06, "#9aa3ad", { at: [s * 0.05, -0.06, 0.09], rot: [0.4, 0, s * 0.8], seg: 4 }));
    }
  } else if (look.mask === "bone") {
    if (gear?.mask_bone) sculpt(k, gear.mask_bone.part, { 0: { color: "#e8dcc0", finish: "matte" } }, (g) => g.clone(), masked);
    else k.sphere(0.118, "#e8dcc0", { phi: [Math.PI * 0.15, Math.PI * 0.7], theta: [0.6, 1.3], seg: [12, 8], finish: "sheen" });
  } else if (look.mask === "goggles") {
    if (gear?.mask_goggles) sculpt(k, gear.mask_goggles.part, { 0: { color: "#4a3626", finish: "leather" }, 1: { color: "#2b2f36", finish: "sheen" }, 2: { color: "#0e1a22", finish: "glass" } }, (g) => g.clone(), masked);
    else k.pair((s) => k.cyl(0.026, 0.03, "#2b2f36", { at: [s * 0.042, 0.02, 0.105], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "glass" }));
  }
  // What grows out of the head
  // (tusks: where the species' own head says, hanging down from under its lip (an Aqualish's), else up from the lower jaw)
  const hung = ownSpec?.tusks;
  if (look.tusks && hung) {
    const [tx, ty, tz, tl] = hung;
    k.pair((s) => k.tube([[s * tx * fit[0], ty * fit[1], tz * fit[2]], [s * (tx + 0.004) * fit[0], (ty - tl * 0.55) * fit[1], (tz + 0.012) * fit[2]], [s * (tx - 0.002) * fit[0], (ty - tl) * fit[1], (tz + 0.006) * fit[2]]], (t) => 0.0115 * (1 - t * 0.75), "#e8dcc0", { along: 6, around: 6, finish: "sheen" }));
  } else if (look.tusks && !drops.has("tusks")) k.pair((s) => k.tube([[s * 0.035, -0.06, 0.09], [s * 0.045, -0.04, 0.12], [s * 0.05, 0.0, 0.13]], (t) => 0.012 * (1 - t * 0.7), "#e8dcc0", { along: 5, around: 5 }));
  // (a Twi'lek's head-tails and a Togruta's montrals: modelled, ridged, tapering, in head.glb where they are in; else tubes)
  const tail = (name: string, color: string) => gear?.[name] ? (s: number) => sculpt(k, gear[name].part, { 0: { color } }, (g) => g.clone(), { scale: [s, 1, 1] }) : undefined;
  const lekkuOf = tail("lekku", face);
  const tailsFrom = k.parts.length;
  if (look.lekku) {
    if (lekkuOf) k.pair(lekkuOf);
    else k.pair((s) => k.tube([[s * 0.05, 0.01, -0.07], [s * 0.07, -0.12, -0.14], [s * 0.06, -0.3, -0.16], [s * 0.05, -0.44, -0.13]], (t) => 0.045 * (1 - t * 0.6), face, { along: 12, around: 8 }));
  }
  if (look.montrals && gear?.montral_top) {
    const stripe = mix(face, "#f5f5f0", 0.75);
    k.pair(tail("montral_top", stripe)!);
    k.pair(tail("montral_side", stripe)!);
    sculpt(k, gear.montral_back.part, { 0: { color: stripe } }, (g) => g.clone());
  } else if (look.montrals) {
    const stripe = mix(face, "#f5f5f0", 0.75);
    k.pair((s) => k.tube([[s * 0.06, 0.07, 0], [s * 0.1, 0.17, -0.02], [s * 0.085, 0.27, -0.08]], (t) => 0.04 * (1 - t * 0.7), stripe, { along: 8, around: 7 }));
    k.pair((s) => k.tube([[s * 0.08, -0.02, 0.02], [s * 0.11, -0.16, 0.06], [s * 0.1, -0.3, 0.07]], (t) => 0.036 * (1 - t * 0.6), stripe, { along: 8, around: 7 }));
    k.tube([[0, 0.0, -0.08], [0, -0.14, -0.15], [0, -0.3, -0.16]], (t) => 0.036 * (1 - t * 0.6), stripe, { along: 8, around: 7 });
  }
  // (2026-11-05: head-tails sway as hair does: what hangs below the nape swings with the stride on `hairA`, what hangs below the shoulders' line on `hairB`; a montral that
  // stands up from the head does not move; interiors/limbs.ts humanPose)
  if (look.lekku || look.montrals) {
    k.limb(LIMB.hairA, [0, -0.01, -0.09], () => {});
    k.limb(LIMB.hairB, [0, -0.14, -0.12], () => {});
    const [yA, yB] = [k.pointOf([0, -0.02, 0])[1], k.pointOf([0, -0.15, 0])[1]];
    k.reassign(tailsFrom, (p) => (p.y < yB ? LIMB.hairB : p.y < yA ? LIMB.hairA : -1));
  }
  // (sculpted horns where species.glb has them: a Zabrak's crown, a Devaronian's curled pair, an Iktotchi's pair sweeping down past the face; made on the person's skull, so laid on as the hair is)
  // (none where the species' own head has its horns, or has them made for it: a Gotal's cones, a Chagrian's pair)
  const hornPart = look.hornStyle ? kinds?.[look.hornStyle === "crown" ? "horns_crown" : look.hornStyle === "curl" ? "horns_curl" : "horns_sweep"] : undefined;
  const hornColor = look.hornStyle === "curl" ? "#3a3029" : look.hornStyle === "sweep" ? shade(face, 0.82) : mix(face, "#d8ccb0", 0.45);
  if (drops.has("horns")) { /* (in the head, or its parts) */ }
  else if (hornPart && look.hornStyle === "crown") sculpt(k, hornPart.part, { 0: { color: hornColor, finish: "sheen" }, 1: { color: hornColor, finish: "sheen" } }, (g) => g.clone(), overlay);
  else if (hornPart) k.pair((s) => sculpt(k, hornPart.part, { 0: { color: hornColor, finish: "sheen" }, 1: { color: hornColor, finish: "sheen" } }, (g) => g.clone(), { ...overlay, scale: [overlay.scale[0] * s, overlay.scale[1], overlay.scale[2]] }));
  else if (look.horns === 1) k.cone(0.02, 0.07, "#e8dcc0", { at: [0, 0.12, 0.05], rot: [0.4, 0, 0], seg: 6 });
  else if (look.horns === 2 && !look.hornsDown) k.pair((s) => k.cone(0.018, 0.06, "#d8ccb0", { at: [s * 0.045, 0.11, 0.04], rot: [0.3, 0, s * -0.3], seg: 6 }));
  else if (look.hornsDown) k.pair((s) => k.tube([[s * 0.07, 0.08, 0.02], [s * 0.12, 0.04, 0.03], [s * 0.13, -0.06, 0.05], [s * 0.1, -0.12, 0.07]], (t) => 0.025 * (1 - t * 0.75), "#d8ccb0", { along: 8, around: 6 }));
  else if (look.horns >= 3) for (let i = 0; i < 5; i++) k.cone(0.012, 0.04, "#d8ccb0", { at: [Math.cos(i * 1.256 + 0.3) * 0.06, 0.105, Math.sin(i * 1.256 + 0.3) * 0.06], seg: 5 });
  if (look.antennae && !drops.has("antennae")) k.pair((s) => {
    k.tube([[s * 0.035, 0.1, 0], [s * 0.06, 0.18, 0.02], [s * 0.075, 0.24, 0.06]], 0.007, face, { along: 6, around: 4 });
    k.sphere(0.014, face, { at: [s * 0.075, 0.245, 0.065], seg: [6, 4] });
  });
  // Plain ears where the species has none of its own and nothing covers them
  if (plainEars && !molded) k.pair((s) => {
    k.sphere(0.026, face, { at: [s * 0.108, 0.005, -0.01], scale: [0.35, 1, 0.7], seg: [8, 6] });
    k.sphere(0.01, shade(face, 0.75), { at: [s * 0.114, 0.0, -0.006], scale: [0.4, 1, 0.8], seg: [5, 4] });
  });
  if (drops.has("ears")) { /* (in the head, or none) */ }
  else if (look.ears === "pointed") k.pair((s) => k.cone(0.025, 0.08, face, { at: [s * 0.115, 0.01, -0.01], rot: [0, 0, s * -1.3], seg: 6 }));
  else if (look.ears === "large") k.pair((s) => k.sphere(0.06, face, { at: [s * 0.12, 0.03, -0.01], scale: [0.25, 1, 0.75], seg: [10, 8] }));
  else if (look.ears === "long") k.pair((s) => k.tube([[s * 0.08, 0.08, -0.02], [s * 0.14, 0.0, -0.04], [s * 0.15, -0.2, -0.04], [s * 0.13, -0.36, -0.02]], (t) => 0.04 * (1 - t * 0.5), face, { along: 10, around: 6, scale: [0.6, 1, 1] }));
  else if (look.ears === "floppy") k.pair((s) => k.sphere(0.06, face, { at: [s * 0.12, -0.04, -0.01], scale: [0.25, 1.3, 0.7], rot: [0, 0, s * 0.3], seg: [10, 8] }));
  if (look.headTentacles && kinds?.head_tentacles) sculpt(k, kinds.head_tentacles.part, { 0: { color: face } }, (g) => g.clone(), overlay);
  else if (look.headTentacles) for (let i = 0; i < 6; i++) {
    const a = -1.2 + i * 0.48;
    k.tube([[Math.sin(a) * 0.08, 0.04, -0.06], [Math.sin(a) * 0.12, -0.1, -0.13], [Math.sin(a) * 0.13, -0.3, -0.14], [Math.sin(a) * 0.12, -0.42, -0.12]], (t) => 0.03 * (1 - t * 0.6), face, { along: 10, around: 6 });
  }
  if (look.faceTentacles && !drops.has("faceTentacles")) for (let i = 0; i < 4; i++) {
    const x = -0.045 + i * 0.03;
    k.tube([[x, -0.07, 0.08], [x * 1.2, -0.13, 0.1], [x * 1.3, -0.2, 0.08]], (t) => 0.014 * (1 - t * 0.6), face, { along: 6, around: 5 });
  }
  if (look.crest && !drops.has("crest")) k.cyl(0.11, 0.02, shade(face, 0.85), { at: [0, 0.07, -0.01], rot: [0, Math.PI / 2, Math.PI / 2], arc: Math.PI, start: -Math.PI / 2, scale: [1, 1, 0.8], seg: 10 });
  if (look.spines && !drops.has("spines")) for (let i = 0; i < 4; i++) k.cone(0.012, 0.05, shade(face, 0.8), { at: [0, 0.08 - i * 0.05, -0.1 - (i < 2 ? 0 : 0.01)], rot: [-1.2, 0, 0], seg: 5 });
  // (a face with tattoos has ink lines laid on it in one of three patterns (build-hair.py TATTOOS), dark on any skin; five dark boxes where the head is the old one)
  const ink = hairs ? hairs[`tattoo_${kind}_${browKindOf(p.seed)}`] : undefined;
  if (look.tattoos && ink && !look.marks) {
    // (not in the dress of the dark colours: ink is drawn plain)
    const dressed = k.dress;
    k.dress = undefined;
    sculpt(k, ink.part, { 0: { color: luminance(face) < 0.2 ? "#d8d0c4" : "#16181c", finish: "matte" } }, (g) => drawn(g.clone()), { at: sk.at, rot: sk.rot, scale: skullScale });
    k.dress = dressed;
  }
  else if (look.tattoos && !molded) for (const [x, y] of [[-0.05, 0.05], [0.05, 0.05], [0, -0.08], [-0.07, -0.02], [0.07, -0.02]]) k.box([0.022, 0.008, 0.01], "#1b1d21", { at: [x, y, 0.105 - Math.abs(x) * 0.25], rot: [0, x * 3, 0] });
  if (look.mane) k.blob(0.15, p.hair || shade(face, 0.7), { at: [0, -0.01, -0.04], smooth: true, rough: 0.25, seed: p.seed + 3, squash: [1.1, 1.05, 0.9] });
  // Hair, a hood or a cap
  const hairColor = p.hair;
  if (helmet === "hood") {
    // Open at the front (+z, where a sphere's angle round its axis is a quarter turn)
    k.sphere(0.145, o.top, { theta: [0, 2.0], phi: [Math.PI / 2 + 0.75, Math.PI * 2 - 1.5], seg: [16, 10], finish: "cloth", rot: [-0.25, 0, 0] });
    if (look.hooded) {
      k.cone(0.06, 0.12, o.top, { at: [0, 0.16, -0.03], rot: [-0.3, 0, 0], seg: 8, finish: "cloth" });
      k.sphere(0.11, "#0b0b0d", { at: [0, -0.005, 0.01], seg: [12, 10] });
      k.pair((s) => k.sphere(0.022, "#ffd23f", { at: [s * 0.04, 0.01, 0.1], finish: "glow", seg: [8, 6] }));
    }
  } else if (openHelmet && kitStyle) {
    // (a pilot's helmet, a Rebel trooper's, an officer's cap, over the face; the hair under it)
    sculpt(k, openHelmet, costumeDress(kitStyle, "helmet", o), (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: skullScale });
  } else if (helmet === "cap") {
    k.cyl(0.12, 0.06, o.top, { at: [0, 0.1, 0], seg: 18 });
    k.box([0.14, 0.012, 0.07], shade(o.top, 0.7), { at: [0, 0.075, 0.11], round: 0.005 });
  } else if (hairColor && !own && !look.fur && !look.headTentacles && !look.lekku && !look.montrals && look.head === "round") {
    if (hairs) {
      // (a style by who they are, and a beard for some men: HAIR_MALE, HAIR_FEMALE, BEARDS)
      const named = hairStyleOf(p.seed, !!p.fem);
      if (named && hairs[named]) {
        const from = k.parts.length;
        sculpt(k, hairs[named].part, { 0: { color: hairColor, finish: "strand" } }, (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: skullScale });
        // (hair that hangs free swings: the part of it below the nape on the limb `hairA`, below the shoulders' line on `hairB`, under it; interiors/limbs.ts humanPose)
        if (HANGING.has(named)) {
          k.limb(LIMB.hairA, [0, -0.01, -0.09], () => {});
          k.limb(LIMB.hairB, [0, -0.14, -0.12], () => {});
          const [yA, yB] = [k.pointOf([0, -0.02, 0])[1], k.pointOf([0, -0.15, 0])[1]];
          k.reassign(from, (p) => (p.y < yB ? LIMB.hairB : p.y < yA ? LIMB.hairA : -1));
        }
      }
      const beard = p.fem ? "" : beardOf(p.seed);
      if (beard && hairs[beard]) sculpt(k, hairs[beard].part, { 0: { color: shade(hairColor, 0.92), finish: "strand" } }, (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: skullScale });
    } else {
      const style = (p.seed >> 2) % 5;
      if (style !== 3) k.sphere(0.123, hairColor, { theta: [0, 1.3], rot: [-0.55, 0, 0], scale: [1.02, 1, 1.05], seg: [14, 7] });
      if (style === 1) k.tube([[0, 0.02, -0.11], [0, -0.1, -0.14], [0, -0.2, -0.12]], (t) => 0.03 * (1 - t * 0.6), hairColor, { along: 6, around: 6 });
      if (style === 2) k.blob(0.1, hairColor, { at: [0, -0.07, -0.07], smooth: true, rough: 0.15, seed: p.seed, squash: [1.1, 1.4, 0.7] });
      if (style === 4) k.sphere(0.05, hairColor, { at: [0, 0.07, -0.1], seg: [10, 8] });
    }
  }
  // A space suit's bubble over the whole head, on its collar ring
  if (helmet === "bubble") {
    k.sphere(0.17, "#cfeaf7", { scale: [1, 1.05, 1.05], finish: "glass", seg: [16, 12] });
    k.torus(0.13, 0.022, "#c9ccd2", { at: [0, -0.1, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 18], finish: "sheen" });
  }
  // What is put on the head (goggles, a mask, an earpiece, a helmet): fitted to the skull this species has (interiors/anchors.ts)
  const traits: HeadTraits = { skull: sk.scale[0], lift: sk.at[1], snout: !!look.snout };
  for (const a of p.attach) {
    if (a.slot !== "head" || !a.name) continue;
    const fit = headFit(a.name, modelInfo(a.name)?.box ?? [-0.05, -0.05, -0.05, 0.05, 0.05, 0.05], traits);
    if (fit) k.addModel(a.geometry, { at: fit.at, rot: fit.rot, scale: fit.scale * a.scale });
  }
}

// ---------------------------------------------------------------------------------------------
// Droids, by series: astromechs (R2, R5, C1, T3 and the BB ball), protocol droids, battle
// droids (B1, B2, BX, tactical), destroyers, probes and seekers, power droids, mouse and pit
// droids, medical units, assassins and security droids; anything else gets a sensor head on legs.
// ---------------------------------------------------------------------------------------------

export function droidKind(name: string): string {
  const n = name.toLowerCase();
  if (/\bbb\b|bb series|bb-/.test(n)) return "bb";
  if (/r5|c1 series/.test(n)) return "r5";
  if (/astromech|r2|t3|blastromech|utility droid|r4/.test(n)) return "astromech";
  if (/protocol|3p0|000 series|l0m|c-3|rx series/.test(n)) return "protocol";
  if (/b2|super battle/.test(n)) return "b2";
  if (/tactical|t-series/.test(n)) return "tactical";
  if (/b1|bx|commando|battle droid/.test(n)) return /bx|commando/.test(n) ? "bx" : "b1";
  if (/destroyer|droideka/.test(n)) return "destroyer";
  // (the hailfire's name has "ig-" in it, so before the IG droids)
  if (/hailfire|ig-227/.test(n)) return "hailfire";
  if (/hyena|bomber/.test(n)) return "hyena";
  if (/vulture|droid starfighter|droid fighter/.test(n)) return "vulture";
  if (/persuader|nr-n99|enforcer/.test(n)) return "persuader";
  if (/probe|seeker|id9|it-o|interrog|drk-1|tracker|marksman|z-58|remote|sd-k4/.test(n)) return "probe";
  if (/gonk|power droid|eg-6/.test(n)) return "gonk";
  if (/mouse|msE|pistoeka|sabotage/.test(n)) return "mouse";
  if (/pit droid|dum-series/.test(n)) return "pit";
  if (/medical|gh-7|2-1b|fx-/.test(n)) return "medical";
  if (/\big\b|ig series|ig-|assassin|hk/.test(n)) return /hk/.test(n) ? "hk" : "ig";
  if (/jk-13|jk-series/.test(n)) return "spider";
  if (/kx|k-2|security droid/.test(n)) return "kx";
  if (/spider|dsd/.test(n)) return "spider";
  if (/junk/.test(n)) return "junk";
  if (/service|server|waiter|bartender|labor|lifter|loader|binary/.test(n)) return "service";
  return "generic";
}

// A leg in two pieces on two joints (2026-11-04, the user: "quadrupeds and bi-peds need knees"): the thigh hangs from the hip on `limb`, the shin from
// the knee on its shin limb (interiors/limbs.ts SHIN_OF), which bends as the leg swings through. `radius` over the whole leg; `shoe` draws what is on the
// foot (in the shin's limb)
function kneed(k: Kit, limb: number, hip: V3, knee: V3, foot: V3, radius: number | ((t: number) => number), color: string, o: { along?: number; around?: number; finish?: Finish } = {}, shoe?: () => void) {
  const part = (a: number, b: number) => (typeof radius === "number" ? radius : (t: number) => radius(a + (b - a) * t));
  k.limb(limb, hip, () => {
    k.tube([hip, knee], part(0, 0.5), color, { ...o, along: o.along ?? 4 });
    k.sphere((typeof radius === "number" ? radius : radius(0.5)) * 1.08, color, { at: knee, finish: o.finish, seg: [6, 5] });
    k.limb(SHIN_OF[limb], knee, () => {
      k.tube([knee, foot], part(0.5, 1), color, { ...o, along: o.along ?? 4 });
      shoe?.();
    });
  });
}

// The limb of a leg that stands out from a body at an angle round it (x = sin, z = cos): fore or hind, left or right
const quarterLeg = (a: number) => (Math.cos(a) > 0 ? (Math.sin(a) > 0 ? LIMB.legL : LIMB.legR) : Math.sin(a) > 0 ? LIMB.hindL : LIMB.hindR);

// A droid's plating is drawn in the plate finish (scratched, dented metal); its limbs are marked for its gait (figureSpec)
export function buildDroid(k: Kit, kind: string, name: string) {
  const before = k.restyle;
  // (panelled since 2026-10-30: seams, rivets, vents and worn edges; textures/figure/droid)
  k.restyle = { ...before, sheen: "droid" };
  droidBody(k, kind, name);
  k.restyle = before;
}
function droidBody(k: Kit, kind: string, name: string) {
  const accent = pickOf(["#3b6fb5", "#b8473e", "#3f8f5a", "#d9752b", "#7a4fa8", "#2b2f36"], name);
  const white = "#e3e6e8";
  const metal = "#9aa3ad";
  const dark = "#2b2f36";
  switch (kind) {
    case "astromech":
    case "r5": {
      // A barrel body under a dome (or the flat-topped head of an R5), two legs and a third foot
      k.lathe([[0.17, 0.12], [0.19, 0.16], [0.19, 0.56], [0.185, 0.58]], white, { seg: 20, finish: "sheen" });
      for (let i = 0; i < 3; i++) k.box([0.07, 0.16, 0.02], accent, { at: [Math.sin(i * 0.5 - 0.5) * 0.185, 0.38, Math.cos(i * 0.5 - 0.5) * 0.185], rot: [0, i * 0.5 - 0.5, 0], round: 0.01 });
      if (kind === "r5") {
        k.lathe([[0.185, 0.58], [0.17, 0.66], [0.13, 0.74], [0, 0.75]], metal, { seg: 20, finish: "sheen" });
        k.sphere(0.03, C.red, { at: [0, 0.68, 0.15], finish: "glow", seg: [8, 6] });
      } else {
        k.sphere(0.185, metal, { at: [0, 0.58, 0], half: true, finish: "sheen", seg: [20, 10] });
        k.box([0.12, 0.06, 0.04], accent, { at: [0, 0.68, 0.14], rot: [-0.6, 0, 0], round: 0.01 });
        k.cyl(0.035, 0.04, "#101318", { at: [0.04, 0.66, 0.16], rot: [Math.PI / 2 - 0.6, 0, 0], seg: 10, finish: "sheen" });
        k.sphere(0.018, C.red, { at: [-0.06, 0.7, 0.15], finish: "glow", seg: [6, 4] });
      }
      k.pair((s) => {
        k.box([0.07, 0.48, 0.15], white, { at: [s * 0.23, 0.3, 0], round: 0.03, finish: "sheen" });
        k.box([0.08, 0.06, 0.2], metal, { at: [s * 0.23, 0.03, 0.02], round: 0.02, finish: "sheen" });
        k.cyl(0.05, 0.05, accent, { at: [s * 0.2, 0.5, 0], rot: [0, 0, Math.PI / 2], seg: 10 });
      });
      k.box([0.1, 0.1, 0.12], metal, { at: [0, 0.07, 0.02], round: 0.02, finish: "sheen" });
      return;
    }
    case "bb": {
      // The ball rolls (LIMB.roll) under a head that stays level on top of it
      k.limb(LIMB.roll, [0, 0.2, 0], () => {
        k.sphere(0.2, white, { at: [0, 0.2, 0], seg: [20, 14], finish: "sheen" });
        for (const [rx, ry] of [[0, 0], [Math.PI / 2, 0], [0.8, 1.2]]) k.torus(0.2, 0.012, "#d9752b", { at: [0, 0.2, 0], rot: [rx, ry, 0], seg: [5, 24] });
        for (const [x, y, z] of [[0, 0.2, 0.2], [0.2, 0.2, 0], [-0.2, 0.2, 0], [0, 0.2, -0.2]] as V3[]) k.cyl(0.07, 0.008, "#9aa3ad", { at: [x * 0.98, y, z * 0.98], rot: [z ? Math.PI / 2 : 0, 0, x ? Math.PI / 2 : 0], seg: 14, finish: "sheen" });
      });
      k.sphere(0.11, white, { at: [0, 0.42, 0], half: true, seg: [16, 8], finish: "sheen" });
      k.cyl(0.11, 0.02, "#d9752b", { at: [0, 0.425, 0], seg: 16 });
      k.sphere(0.03, "#101318", { at: [0, 0.47, 0.08], finish: "sheen", seg: [8, 6] });
      k.cyl(0.004, 0.12, metal, { at: [0.03, 0.56, 0], seg: 4 });
      return;
    }
    case "protocol": {
      const plate = pickOf(["#c9a94a", "#b8bec4", "#8a5a3a", "#5a6a8a"], name);
      buildHumanoid(k, { ...lookOf(), scale: 1.02, bulk: 0.95, skin: [plate], machine: true }, { garment: "armor", armor: plate, top: plate, bottom: plate, accent: dark, head: "", hand: "" }, plate, "", "#ffd23f");
      k.box([0.12, 0.08, 0.06], "#1b1d21", { at: [0, 0.68, 0.06], round: 0.02 });
      return;
    }
    case "b1":
    case "bx":
    case "tactical": {
      // Thin limbs, a narrow chest, a long head reaching forward; a commando is darker and sturdier
      const tan = kind === "bx" ? "#4a4a42" : kind === "tactical" ? "#5a6f9a" : "#c9b48a";
      const thick = kind === "bx" ? 1.5 : 1;
      k.pair((s) => {
        kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.07, 0.56, 0], [s * 0.08, 0.3, 0.03], [s * 0.07, 0.06, -0.01], 0.022 * thick, tan, { along: 4, around: 6, finish: "sheen" }, () => k.box([0.06, 0.04, 0.16], tan, { at: [s * 0.07, 0.03, 0.03], round: 0.015, finish: "sheen" }));
        k.tube([[s * 0.15, 0.86, 0], [s * 0.18, 0.66, 0.05], [s * 0.12, 0.55, 0.2]], 0.02 * thick, tan, { along: 6, around: 6, finish: "sheen" });
      });
      k.box([0.14, 0.12, 0.1], tan, { at: [0, 0.6, 0], round: 0.03, finish: "sheen" });
      k.cyl(0.02, 0.18, tan, { at: [0, 0.72, 0], seg: 6 });
      k.box([0.26, 0.2, 0.14], tan, { at: [0, 0.86, 0], round: 0.05, finish: "sheen" });
      k.box([0.18, 0.22, 0.1], shade(tan, 0.75), { at: [0, 0.84, -0.12], round: 0.04, finish: "sheen" });
      k.cyl(0.018, 0.12, tan, { at: [0, 1.0, 0.02], rot: [0.4, 0, 0], seg: 6 });
      if (kind === "tactical") k.box([0.18, 0.05, 0.2], tan, { at: [0, 1.1, 0.06], round: 0.02, finish: "sheen" });
      else k.capsule(0.05, 0.2, tan, { at: [0, 1.08, 0.1], rot: [Math.PI / 2 - 0.2, 0, 0], finish: "sheen", seg: 8 });
      k.pair((s) => k.sphere(0.016, kind === "tactical" ? "#ffd23f" : "#101318", { at: [s * 0.03, 1.1, 0.17], finish: kind === "tactical" ? "glow" : "sheen", seg: [6, 4] }));
      k.box([0.03, 0.04, 0.32], "#15171b", { at: [0.12, 0.56, 0.32], round: 0.008, finish: "sheen" });
      return;
    }
    case "b2": {
      const blue = "#5a6a7f";
      k.pair((s) => {
        kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.1, 0.56, 0], [s * 0.12, 0.3, 0.04], [s * 0.1, 0.06, 0], 0.045, blue, { along: 4, around: 7, finish: "sheen" }, () => k.box([0.1, 0.06, 0.2], blue, { at: [s * 0.1, 0.03, 0.04], round: 0.02, finish: "sheen" }));
        k.tube([[s * 0.24, 0.92, 0], [s * 0.28, 0.72, 0.05], [s * 0.24, 0.58, 0.16]], 0.05, blue, { along: 6, around: 7, finish: "sheen" });
        k.box([0.1, 0.12, 0.22], shade(blue, 0.8), { at: [s * 0.24, 0.56, 0.2], round: 0.03, finish: "sheen" });
      });
      k.box([0.24, 0.14, 0.16], blue, { at: [0, 0.6, 0], round: 0.05, finish: "sheen" });
      k.box([0.42, 0.34, 0.3], blue, { at: [0, 0.88, -0.02], rot: [0.25, 0, 0], round: 0.1, finish: "sheen" });
      k.sphere(0.06, blue, { at: [0, 1.04, 0.08], seg: [10, 8], finish: "sheen" });
      k.sphere(0.02, C.red, { at: [0, 1.04, 0.13], finish: "glow", seg: [6, 4] });
      return;
    }
    case "destroyer": {
      // ONE model that folds onto its wheel (2026-11-04; interiors/limbs.ts DEKA): standing, three legs go out and down from the hub, each a spoke (the
      // thigh) to a knee and a curved plate (the shin) hanging from it; folded, the thighs lie along radii as the wheel's spokes and the plates, each
      // a third of the circle, make its rim, the arms fold down inside it and the head and body stay in the hub. All of it hangs from `roll`, which
      // turns the wheel. (The shield's shimmer is not in the model: Droideka draws it round the standing one.)
      const bronze = "#7a6a4a";
      const hub: V3 = [...DEKA.hub];
      const hy = hub[1];
      k.limb(LIMB.roll, hub, () => {
        for (const leg of DEKA_LEGS) {
          k.limb(leg.thigh, hub, () => {
            k.tube([hub, leg.knee], 0.035, bronze, { along: 4, around: 6, finish: "sheen" });
            k.sphere(0.055, shade(bronze, 0.7), { at: leg.knee, finish: "sheen", seg: [8, 6] });
            k.limb(leg.shin, leg.knee, () => {
              k.tube(leg.arc, DEKA.tube, bronze, { along: 16, around: 8, finish: "sheen" });
              k.sphere(0.065, shade(bronze, 0.6), { at: leg.arc[leg.arc.length - 1], finish: "sheen", seg: [8, 6] });
            });
          });
        }
        k.sphere(0.13, shade(bronze, 0.8), { at: hub, finish: "sheen", seg: [12, 8] });
        k.torus(0.16, 0.07, bronze, { at: [0, hy + 0.04, -0.02], rot: [0, Math.PI / 2, 0], arc: Math.PI * 1.3, finish: "sheen", seg: [10, 18] });
        k.limb(LIMB.head, [0, hy + 0.04, 0.06], () => {
          k.capsule(0.09, 0.14, bronze, { at: [0, hy + 0.06, 0.12], rot: [Math.PI / 2, 0, 0], finish: "sheen" });
          k.pair((s) => k.sphere(0.018, "#ff5a3a", { at: [s * 0.04, hy + 0.1, 0.2], finish: "glow", seg: [6, 4] }));
        });
        // The arms point forward from the shoulders, each with its twin blasters, and fold straight down inside the wheel
        k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.12, hy + 0.08, 0.02], () => {
          k.tube([[s * 0.12, hy + 0.08, 0.02], [s * 0.16, hy + 0.04, 0.12], [s * 0.15, hy + 0.02, 0.2]], 0.03, bronze, { along: 6, around: 6, finish: "sheen" });
          k.cyl(0.022, 0.1, "#15171b", { at: [s * 0.15, hy + 0.02, 0.25], rot: [Math.PI / 2, 0, 0], seg: 8 });
        }));
      });
      return;
    }
    case "hailfire": {
      // An IG-227 hailfire, from its reference render: two huge open hoops, no spokes and no hubs, each a ribbed tread round a pair of olive rims, leaning
      // out at the top; a boxy silver drive pod low inside each; short struts across to a small domed body with its red eye, and above it a fan of
      // missile tubes on either side, each on its own mount. Every part is joined to the next (a test makes sure nothing floats). The hoops turn
      // (their own limbs, about their tilted axles); the pods, struts and body do not
      const tread = "#3f4044";
      const olive = "#8c8566";
      const silver = "#b4b6b0";
      const R = 0.5;
      const phi = HAILFIRE_CAMBER;
      const W = 0.078;
      const xb = 0.28;
      const xc = xb + R * Math.sin(phi);
      const yc = R * Math.cos(phi) + (W / 2) * Math.sin(phi) + 0.005;
      k.pair((s) => {
        const th = -s * phi;
        k.group([s * xc, yc, 0], [0, 0, th], undefined, () => k.limb(s > 0 ? LIMB.wingL : LIMB.wingR, [0, 0, 0], () => {
          const N = 84;
          for (let i = 0; i < N; i++) {
            const a = (i / N) * Math.PI * 2;
            const rr = R - 0.03;
            k.box([W, 0.045, 0.034], tread, { at: [0, Math.sin(a) * rr, Math.cos(a) * rr], rot: [Math.PI / 2 - a, 0, 0], finish: "sheen" });
          }
          for (const dx of [-W * 0.45, W * 0.45]) k.torus(R - 0.06, 0.016, olive, { at: [dx, 0, 0], rot: [0, Math.PI / 2, 0], seg: [5, 40], finish: "sheen" });
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2 + 0.15;
            const rr = R - 0.07;
            k.box([W * 0.72, 0.02, 0.08], olive, { at: [0, Math.sin(a) * rr, Math.cos(a) * rr], rot: [Math.PI / 2 - a, 0, 0], finish: "sheen" });
          }
        }));
        // the drive pod sits at the low front of the hoop, its bottom against the rim, leaning with it
        const px = s * (xc - 0.31 * Math.sin(phi)), py = yc - 0.31 * Math.cos(phi);
        k.group([px, py, 0.08], [0, 0, th], undefined, () => {
          k.box([0.17, 0.25, 0.36], silver, { round: 0.04, finish: "sheen" });
          k.cyl(0.055, 0.03, dark, { at: [-s * 0.09, 0.02, 0.04], rot: [0, 0, Math.PI / 2], seg: 12, finish: "sheen" });
          k.box([0.12, 0.08, 0.2], shade(silver, 0.8), { at: [0, 0.16, -0.04], round: 0.03, finish: "sheen" });
        });
        // (short struts: from inside the pod to inside the body)
        for (const z of [0.18, 0.06, -0.06]) k.rod([px - s * 0.07, py + 0.06, z], [s * 0.15, 0.34, z * 0.5], 0.012, metal, { finish: "sheen" });
      });
      k.sphere(0.13, olive, { at: [0, 0.38, 0.04], scale: [1.4, 0.8, 1.1], seg: [14, 10], finish: "sheen" });
      k.box([0.24, 0.09, 0.22], dark, { at: [0, 0.26, 0.02], round: 0.03, finish: "sheen" });
      k.box([0.1, 0.08, 0.12], shade(olive, 0.8), { at: [0, 0.31, -0.12], round: 0.02, finish: "sheen" });
      k.pair((s) => k.sphere(0.022, C.red, { at: [s * 0.04, 0.4, 0.15], finish: "glow", seg: [6, 4] }));
      k.pair((s) => {
        // each fan of 12 tubes is held on a mount from the shoulder of the body, against a plate behind it
        k.box([0.24, 0.04, 0.12], shade(olive, 0.9), { at: [s * 0.2, 0.465, 0], round: 0.01, finish: "sheen" });
        k.box([0.18, 0.12, 0.06], shade(olive, 0.85), { at: [s * 0.26, 0.52, -0.07], round: 0.01, finish: "sheen" });
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) {
            k.cyl(0.016, 0.17, "#6a6d68", { at: [s * (0.2 + c * 0.04), 0.5 + r * 0.04 + c * 0.012, 0.0], rot: [Math.PI / 2 - 0.5, 0, -s * 0.35], seg: 6, finish: "sheen" });
          }
        }
      });
      k.rod([0.04, 0.47, 0.0], [0.04, 0.72, -0.1], 0.008, metal, { finish: "sheen" });
      return;
    }
    case "vulture":
    case "hyena": {
      // A droid starfighter on the folded struts of its wings (the book's walking Vulture and Hyena): a long hull with its sensor eye and
      // twin cannons ahead, fins behind, and four jointed legs; the bomber is fatter, with its bomb bay slung underneath
      const bomber = kind === "hyena";
      const hull = bomber ? "#6a6f66" : "#8a8f86";
      const y = 0.38;
      k.capsule(bomber ? 0.14 : 0.1, bomber ? 0.5 : 0.42, hull, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: 12, finish: "sheen" });
      k.sphere(0.04, C.red, { at: [0, y + 0.02, bomber ? 0.34 : 0.3], finish: "glow", seg: [8, 6] });
      k.pair((s) => k.cyl(0.015, 0.28, "#15171b", { at: [s * 0.09, y - 0.03, 0.38], rot: [Math.PI / 2, 0, 0], seg: 6 }));
      k.pair((s) => k.box([0.02, 0.2, 0.22], hull, { at: [s * 0.09, y + 0.1, -0.27], rot: [0, 0, s * 0.35], round: 0.006, finish: "sheen" }));
      if (bomber) k.capsule(0.075, 0.3, "#4a4f46", { at: [0, y - 0.17, 0], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "sheen" });
      k.pair((s) => {
        kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.1, y - 0.04, 0.17], [s * 0.3, y + 0.02, 0.2], [s * 0.38, 0.02, 0.24], 0.022, "#4a4f46", { along: 4, around: 6, finish: "sheen" });
        kneed(k, s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.1, y - 0.04, -0.17], [s * 0.3, y + 0.02, -0.2], [s * 0.38, 0.02, -0.24], 0.022, "#4a4f46", { along: 4, around: 6, finish: "sheen" });
      });
      return;
    }
    case "persuader": {
      // An NR-N99 persuader: a droid's torso, head and twin cannons on a tracked tank chassis
      const hull = "#5b6168";
      k.pair((s) => {
        k.box([0.16, 0.2, 0.92], dark, { at: [s * 0.3, 0.12, 0], round: 0.06, finish: "sheen" });
        for (let i = 0; i < 5; i++) k.cyl(0.075, 0.18, metal, { at: [s * 0.3, 0.1, -0.36 + i * 0.18], rot: [0, 0, Math.PI / 2], seg: 10, finish: "sheen" });
      });
      k.box([0.6, 0.18, 0.8], hull, { at: [0, 0.3, 0], round: 0.06, finish: "sheen" });
      k.box([0.42, 0.34, 0.3], hull, { at: [0, 0.55, 0.05], round: 0.08, finish: "sheen" });
      k.sphere(0.1, dark, { at: [0, 0.8, 0.08], scale: [1, 0.85, 1.1], seg: [12, 8], finish: "sheen" });
      k.pair((s) => k.sphere(0.02, C.red, { at: [s * 0.04, 0.81, 0.17], finish: "glow", seg: [6, 4] }));
      k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.26, 0.64, 0.05], () => {
        k.box([0.1, 0.14, 0.14], shade(hull, 0.8), { at: [s * 0.27, 0.62, 0.05], round: 0.03, finish: "sheen" });
        k.cyl(0.04, 0.5, "#15171b", { at: [s * 0.3, 0.6, 0.34], rot: [Math.PI / 2, 0, 0], seg: 8 });
      }));
      return;
    }
    case "probe": {
      // A floating ball with an eye and antennae, and limbs hanging below it
      k.sphere(0.2, dark, { at: [0, 1.0, 0], seg: [16, 12], finish: "sheen" });
      k.torus(0.2, 0.025, metal, { at: [0, 1.0, 0], rot: [Math.PI / 2, 0, 0], finish: "sheen", seg: [6, 20] });
      for (let i = 0; i < 3; i++) k.sphere(0.03, i ? C.amber : C.red, { at: [Math.sin(i * 0.6 - 0.6) * 0.19, 1.03, Math.cos(i * 0.6 - 0.6) * 0.19], finish: "glow", seg: [8, 6] });
      // (the arms hang and sway as it floats)
      for (let i = 0; i < 5; i++) {
        const a = i * 1.256;
        k.limb([LIMB.armR, LIMB.armL, LIMB.legR, LIMB.legL, LIMB.armR][i], [Math.sin(a) * 0.12, 0.86, Math.cos(a) * 0.12], () => k.tube([[Math.sin(a) * 0.12, 0.86, Math.cos(a) * 0.12], [Math.sin(a) * 0.2, 0.6, Math.cos(a) * 0.2], [Math.sin(a) * 0.16, 0.32, Math.cos(a) * 0.16]], 0.012, metal, { along: 6, around: 4, finish: "sheen" }));
      }
      k.pair((s) => k.cyl(0.006, 0.4, metal, { at: [s * 0.08, 1.35, -0.04], rot: [0, 0, s * 0.3], seg: 4 }));
      return;
    }
    case "gonk": {
      k.box([0.34, 0.42, 0.3], "#8a8f86", { at: [0, 0.5, 0], round: 0.08, finish: "sheen" });
      k.box([0.36, 0.06, 0.32], "#5a5f58", { at: [0, 0.73, 0], round: 0.02 });
      k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.12, 0.3, 0], () => {
        k.box([0.08, 0.3, 0.12], "#5a5f58", { at: [s * 0.12, 0.15, 0], round: 0.03, finish: "sheen" });
        k.box([0.12, 0.05, 0.18], "#3a3f38", { at: [s * 0.12, 0.025, 0.02], round: 0.02 });
      }));
      k.sphere(0.02, C.green, { at: [0.08, 0.6, 0.155], finish: "glow", seg: [6, 4] });
      return;
    }
    case "mouse":
      k.box([0.26, 0.14, 0.36], dark, { at: [0, 0.1, 0], round: 0.05, finish: "sheen" });
      k.box([0.2, 0.04, 0.2], metal, { at: [0, 0.18, -0.04], round: 0.015, finish: "sheen" });
      k.sphere(0.02, C.red, { at: [0, 0.13, 0.19], finish: "glow", seg: [6, 4] });
      return;
    case "pit":
      k.pair((s) => kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.06, 0.36, 0], [s * 0.1, 0.18, 0.05], [s * 0.08, 0.02, 0], 0.02, "#a8763a", { along: 4, around: 5, finish: "sheen" }));
      k.box([0.12, 0.18, 0.1], "#a8763a", { at: [0, 0.44, 0], round: 0.03, finish: "sheen" });
      k.cyl(0.16, 0.04, "#a8763a", { at: [0, 0.6, 0.02], rot: [0.3, 0, 0], seg: 18, finish: "sheen" });
      k.sphere(0.03, C.red, { at: [0, 0.6, 0.12], finish: "glow", seg: [6, 4] });
      return;
    case "medical": {
      k.lathe([[0.12, 0.05], [0.14, 0.1], [0.12, 0.5], [0.16, 0.7], [0.16, 0.9], [0.1, 1.0], [0, 1.02]], "#c9cdd2", { seg: 14, finish: "sheen" });
      k.cyl(0.11, 0.3, "#9fe7ff", { at: [0, 0.78, 0.02], seg: 14, finish: "glass" });
      k.sphere(0.1, "#c9cdd2", { at: [0, 1.1, 0], scale: [0.9, 1.2, 0.9], finish: "sheen", seg: [12, 10] });
      k.pair((s) => {
        k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.15, 0.88, 0], () => k.tube([[s * 0.15, 0.88, 0], [s * 0.25, 0.7, 0.05], [s * 0.22, 0.55, 0.18]], 0.02, metal, { along: 6, around: 5, finish: "sheen" }));
        k.sphere(0.022, "#58c98b", { at: [s * 0.04, 1.12, 0.09], finish: "glow", seg: [6, 4] });
      });
      return;
    }
    case "ig":
    case "hk":
    case "kx": {
      // A tall thin frame; an assassin droid's head a stack of discs, a security droid's a flat oval
      const frame = kind === "ig" ? "#5a5f66" : kind === "hk" ? "#8a4a3a" : "#24272b";
      k.group(undefined, undefined, kind === "kx" ? 1.2 : 1.1, () => {
        k.pair((s) => {
          kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.07, 0.56, 0], [s * 0.09, 0.3, 0.04], [s * 0.07, 0.06, 0], 0.025, frame, { along: 4, around: 6, finish: "sheen" }, () => k.box([0.06, 0.04, 0.16], frame, { at: [s * 0.07, 0.02, 0.03], round: 0.015, finish: "sheen" }));
          k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.17, 0.9, 0], () => k.tube([[s * 0.17, 0.9, 0], [s * 0.21, 0.66, 0.0], [s * 0.2, 0.46, 0.06]], 0.022, frame, { along: 6, around: 6, finish: "sheen" }));
        });
        k.lathe([[0.1, 0.52], [0.12, 0.6], [0.16, 0.78], [0.19, 0.9], [0.06, 0.96]], frame, { seg: 12, finish: "sheen", scale: [1, 1, 0.65] });
        if (kind === "ig") {
          k.cyl(0.02, 0.14, frame, { at: [0, 1.02, 0], seg: 6 });
          for (const [y, r] of [[1.1, 0.09], [1.16, 0.07], [1.21, 0.05]]) k.cyl(r, 0.04, frame, { at: [0, y, 0], seg: 14, finish: "sheen" });
          for (let i = 0; i < 3; i++) k.sphere(0.012, C.red, { at: [Math.sin(i * 2.1) * 0.09, 1.1, Math.cos(i * 2.1) * 0.09], finish: "glow", seg: [6, 4] });
          k.rod([-0.25, 0.48, 0.1], [-0.25, 1.0, 0.3], 0.018, "#15171b", { square: true, finish: "sheen" });
        } else {
          k.sphere(0.11, frame, { at: [0, 1.06, 0], scale: [1.05, 0.85, 1.15], finish: "sheen", seg: [14, 10] });
          k.pair((s) => k.sphere(0.018, kind === "hk" ? "#ffd23f" : "#f5f5f5", { at: [s * 0.04, 1.07, 0.11], finish: "glow", seg: [6, 4] }));
        }
      });
      return;
    }
    case "spider": {
      k.sphere(0.24, "#5a5f58", { at: [0, 0.7, 0], seg: [16, 12], finish: "sheen" });
      for (let i = 0; i < 4; i++) {
        const a = i * 1.571 + 0.785;
        kneed(k, quarterLeg(a), [Math.sin(a) * 0.15, 0.65, Math.cos(a) * 0.15], [Math.sin(a) * 0.4, 0.75, Math.cos(a) * 0.4], [Math.sin(a) * 0.5, 0.02, Math.cos(a) * 0.5], 0.03, "#3a3f38", { along: 5, around: 6, finish: "sheen" });
      }
      k.cyl(0.03, 0.5, "#15171b", { at: [0, 0.7, 0.35], rot: [Math.PI / 2, 0, 0], seg: 8 });
      k.sphere(0.04, C.red, { at: [0, 0.78, 0.2], finish: "glow", seg: [6, 4] });
      return;
    }
    case "junk": {
      for (let i = 0; i < 6; i++) k.box([0.2 + (i % 3) * 0.06, 0.16, 0.18], ["#6a5a4a", "#59636d", "#8a6a3a"][i % 3], { at: [Math.sin(i) * 0.12, 0.2 + i * 0.13, Math.cos(i * 1.7) * 0.06], rot: [i * 0.4, i, i * 0.2], round: 0.03, finish: "sheen" });
      k.sphere(0.03, C.amber, { at: [0.05, 0.98, 0.12], finish: "glow", seg: [6, 4] });
      return;
    }
    case "service": {
      k.lathe([[0.18, 0.06], [0.2, 0.1], [0.16, 0.5], [0.12, 0.7], [0, 0.72]], "#8a8f96", { seg: 16, finish: "sheen" });
      k.cyl(0.2, 0.03, metal, { at: [0, 0.82, 0.04], seg: 18, finish: "sheen" });
      k.sphere(0.09, "#5a5f66", { at: [0, 0.82, 0], half: true, seg: [12, 6], finish: "sheen" });
      k.sphere(0.022, C.glow, { at: [0, 0.85, 0.08], finish: "glow", seg: [6, 4] });
      for (let i = 0; i < 3; i++) k.cyl(0.04, 0.04, "#2b2f36", { at: [Math.sin(i * 2.1) * 0.13, 0.04, Math.cos(i * 2.1) * 0.13], rot: [Math.PI / 2, 0, 0], seg: 10 });
      return;
    }
    default: {
      // A sensor head on four legs, two lights for eyes
      k.sphere(0.22, dark, { at: [0, 0.82, 0], seg: [16, 12], finish: "sheen" });
      k.torus(0.22, 0.02, metal, { at: [0, 0.82, 0], rot: [Math.PI / 2, 0, 0], finish: "sheen", seg: [6, 20] });
      k.sphere(0.035, C.red, { at: [-0.08, 0.86, 0.19], finish: "glow", seg: [8, 6] });
      k.sphere(0.028, C.amber, { at: [0.09, 0.84, 0.2], finish: "glow", seg: [8, 6] });
      for (let i = 0; i < 4; i++) {
        const a = i * 1.571 + 0.785;
        kneed(k, quarterLeg(a), [Math.sin(a) * 0.1, 0.7, Math.cos(a) * 0.1], [Math.sin(a) * 0.24, 0.4, Math.cos(a) * 0.24], [Math.sin(a) * 0.26, 0.02, Math.cos(a) * 0.26], 0.022, metal, { along: 4, around: 5, finish: "sheen" });
      }
      k.cyl(0.008, 0.3, metal, { at: [0.06, 1.15, 0], seg: 4 });
    }
  }
}

// How far the hailfire's hoops lean out at the top (radians; the user: 25 degrees)
export const HAILFIRE_CAMBER = (25 * Math.PI) / 180;
// How big a droid is (2026-11-04; the user: "there seem to be a number of SIGNIFICANT mis-matches" in the scales of droids). A figure of scale 1 is
// 67 inches (1.702 m) tall and 1.21 units high (lookOf), so 1 m is UNITS_PER_M units. Each series is built at a size of its own (a probe's ball
// floated at 1.5, a B1 stood shorter than a person), so a droid is scaled after it is built to the stature it has in the books or the films:
// DROID_METRES (the stat block's text where it gives one: the pit droid "1.19 meters tall", the Viper "1.6 meters in height", the JK-13
// "chest-high"; otherwise the canon height, from the films and the encyclopaedias as I remember them: the one place to adjust them)
export const UNITS_PER_M = 1.21 / 1.702;
export const DROID_METRES: Record<string, number> = {
  astromech: 1.09, r5: 1.12, bb: 0.67, protocol: 1.67, b1: 1.91, bx: 1.91, tactical: 1.9, b2: 1.95, destroyer: 1.83, probe: 1.6, gonk: 1.2,
  mouse: 0.25, pit: 1.19, medical: 1.2, ig: 1.96, hk: 1.96, kx: 2.16, spider: 1.9, junk: 1.5, service: 1.2, hailfire: 5.5, vulture: 2.4,
  hyena: 2.6, persuader: 3.0,
};
// (a rule's size is the space it takes, not how tall it stands: what the stat block's size changes is the footprint ring and, for a series
// that serves several sizes, how big this one is)
const SIZE_METRES: Record<string, number> = { tiny: 0.5, small: 1.0, medium: 1.75, large: 2.8, huge: 4.6, gargantuan: 7 };
export function droidStature(series: string, name: string, size = ""): number {
  const sz = size.toLowerCase();
  if (series === "probe") return sz === "tiny" ? 0.6 : sz === "small" ? 0.9 : DROID_METRES.probe;
  if (series === "junk") return sz === "huge" ? 4.5 : sz === "large" ? 3 : DROID_METRES.junk;
  if (series === "spider" && /jk-13|jk-series/i.test(name)) return 1.2;
  return DROID_METRES[series] ?? SIZE_METRES[sz] ?? SIZE_METRES.medium;
}
// The series a droid is drawn as: what its name says, else what the token says it is
export function droidSeries(kind: string, name: string): string {
  const series = droidKind(name || kind);
  return series === "generic" && kind === "astromech" ? "astromech" : series === "generic" && kind === "battledroid" ? "b1" : series;
}
// How high a figure stands (units), for what is put over its head (its name, its hit points, what it says): a droid's own height, a war machine's,
// else a person's or a beast's by whether it is large
export function figureTop(kind: string, name: string, size = "", large = false): number {
  if (kind === "astromech" || kind === "battledroid" || kind === "droid") {
    const machine = constructKind(name);
    if (machine) return machineFit(machine, name).h;
    return droidStature(droidSeries(kind, name), name, size) * UNITS_PER_M;
  }
  // (a beast at its own size: beastScale)
  if (kind === "beast" || kind === "horror") return beastBuilt(creaturePlan(name, "", size)).h * beastScale(name, "", size);
  // (a person's head stands on a neck since 2026-12-03: its top 2.4 cm higher; 2 lower since 2026-12-04, a shorter neck)
  return large ? 1.88 : 1.204;
}
// How big a person's head is against the head the parts were made for (2026-12-03: a tenth smaller, on a longer neck)
export const HEAD_SCALE = 0.9;
// How wide the ring under a figure is, against a medium one's: the footprint its size takes
export const FOOT: Record<string, number> = { tiny: 0.6, small: 0.9, medium: 1, large: 1.5, huge: 2.2, gargantuan: 3 };
// How high a series stands as it is built (its top, in units): measured from the model itself, once. (A protocol droid is a person: it is
// built at 1.02 of a person's height and whatever sculpted body is in, so it is not measured.)
const BUILT = new Map<string, number>([["protocol", 1.234 * 1.02]]);
export function droidBuilt(series: string): number {
  let h = BUILT.get(series);
  if (h === undefined) {
    const k = new Kit();
    k.animated = true;
    buildDroid(k, series, series);
    const b = new THREE.Box3();
    for (const p of k.parts) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox!); }
    h = b.max.y;
    BUILT.set(series, h);
  }
  return h;
}

// ---------------------------------------------------------------------------------------------
// Creatures, by body plan. The well-known beasts of the setting are matched by name; the rest
// get a plan from what the stat block says they are and how big, varied by their name.
// ---------------------------------------------------------------------------------------------

type QuadHead = "long" | "blunt" | "cat" | "dog" | "rhino" | "reptile" | "boar";
type Plan =
  | { plan: "quad"; len: number; h: number; girth: number; head: QuadHead; horns?: "curl" | "forward" | "back" | "tusks"; tail: number; fur?: boolean; legs?: number; color: string; belly?: string; spikes?: boolean; neck?: number; stripes?: string; sprawl?: boolean }
  | { plan: "brute"; bulk: number; arms: number; head: "rancor" | "ape" | "wampa" | "horned"; color: string; fur?: boolean }
  | { plan: "runner"; head: "bird" | "lizard" | "tauntaun"; color: string; crest?: string; fur?: boolean }
  | { plan: "serpent"; len: number; r: number; head: "dragon" | "maw" | "fish" | "snake"; legs?: number; color: string; belly?: string }
  | { plan: "flyer"; span: number; head: "bat" | "bird" | "dragon" | "manta"; color: string; perch?: boolean }
  | { plan: "bug"; legs: number; color: string; mantis?: boolean; h: number }
  | { plan: "tentacles"; count: number; color: string; eye?: boolean; maw?: boolean; ground?: boolean }
  | { plan: "critter"; kind: "rat" | "frog" | "lizard" | "cat" | "rabbit" | "bird" | "monkey" | "hippo" | "bug"; color: string }
  | { plan: "slug"; color: string; hutt?: boolean }
  | { plan: "spirit"; color: string }
  | { plan: "plant"; kind: "tree" | "shrub" | "vines" | "flytrap"; color: string };

const BEASTS: [RegExp, Plan][] = [
  [/bantha/, { plan: "quad", len: 0.8, h: 0.45, girth: 0.34, head: "blunt", horns: "curl", tail: 0.25, fur: true, color: "#7a5c40" }],
  [/dewback/, { plan: "quad", len: 0.9, h: 0.22, girth: 0.24, head: "reptile", tail: 0.8, color: "#6f7a5a", belly: "#a9a07a", sprawl: true }],
  [/reek/, { plan: "quad", len: 0.85, h: 0.42, girth: 0.32, head: "rhino", horns: "forward", tail: 0.3, color: "#8a6a5a", belly: "#b09a7a" }],
  [/ronto|fambaa|ghest|scrange/, { plan: "quad", len: 0.9, h: 0.5, girth: 0.36, head: "reptile", tail: 0.6, color: "#8a7a6a", belly: "#b5a890", neck: 1.4 }],
  [/eopie|fathier|aryx|katarn/, { plan: "quad", len: 0.75, h: 0.55, girth: 0.22, head: "long", tail: 0.35, color: "#c9b8a0", neck: 1.3 }],
  [/shaak|nerf|moof|hrumph|happabore|woodoo/, { plan: "quad", len: 0.75, h: 0.32, girth: 0.3, head: "blunt", horns: "back", tail: 0.15, fur: true, color: "#8a6a4a" }],
  [/nexu|tusk cat|vornskr|tuk'ata|loth|maalraas|veermok|narglatch|voxyn/, { plan: "quad", len: 0.7, h: 0.3, girth: 0.17, head: "cat", tail: 0.6, color: "#b08a5a", stripes: "#3a2a1a", spikes: true }],
  [/kath hound|massiff|anooba|sibian|vulptex|gutkurr|boar-wolf|hound/, { plan: "quad", len: 0.65, h: 0.3, girth: 0.18, head: "dog", tail: 0.35, fur: true, color: "#6a5a4a", spikes: true }],
  [/boar|zalaaca|lylek|blurrg/, { plan: "quad", len: 0.7, h: 0.32, girth: 0.25, head: "boar", horns: "tusks", tail: 0.2, color: "#5a4a3a" }],
  [/rancor/, { plan: "brute", bulk: 1.35, arms: 2, head: "rancor", color: "#6b5a48" }],
  [/wampa/, { plan: "brute", bulk: 1.15, arms: 2, head: "wampa", color: "#ece8e0", fur: true }],
  [/gundark/, { plan: "brute", bulk: 1.0, arms: 4, head: "ape", color: "#6b5a48" }],
  [/terentatek|rakghoul|flesh raider|sando/, { plan: "brute", bulk: 1.05, arms: 2, head: "horned", color: "#6a5a5a" }],
  [/tauntaun/, { plan: "runner", head: "tauntaun", color: "#c9c4b8", fur: true }],
  [/kaadu/, { plan: "runner", head: "bird", color: "#d9b84a" }],
  [/varactyl|dragonsnake/, { plan: "runner", head: "lizard", color: "#5f8f4e", crest: "#d9752b" }],
  [/krayt/, { plan: "serpent", len: 1.8, r: 0.16, head: "dragon", legs: 6, color: "#c9b48a", belly: "#e0d2b0" }],
  [/exogorth|mole serpent|war wyrm|bor gullet/, { plan: "serpent", len: 2.0, r: 0.2, head: "maw", color: "#6a6a62" }],
  [/opee|sea killer|aiwha/, { plan: "serpent", len: 1.4, r: 0.18, head: "fish", color: "#a86a3a" }],
  [/hssiss|snake|serpent/, { plan: "serpent", len: 1.3, r: 0.1, head: "snake", color: "#3f6a3a" }],
  [/mynock/, { plan: "flyer", span: 0.9, head: "manta", color: "#4a4a50" }],
  [/porg/, { plan: "flyer", span: 0.4, head: "bird", color: "#e8dcc8", perch: true }],
  [/condor dragon|battle hydra/, { plan: "flyer", span: 1.8, head: "dragon", color: "#7a5a4a" }],
  [/hawk-bat|bogwing|shyrack|sketto|stintaril/, { plan: "flyer", span: 0.9, head: "bat", color: "#5a4a4a" }],
  [/geejaw|jubba|pelko|steelpecker|twirrl|whisper|flutterplume|convor|bird/, { plan: "flyer", span: 0.7, head: "bird", color: "#5a7a9a" }],
  [/acklay/, { plan: "bug", legs: 6, color: "#6f8a4a", mantis: true, h: 0.7 }],
  [/spider|kinrath|knobby/, { plan: "bug", legs: 8, color: "#d9d4c8", h: 0.35 }],
  [/fexian|orbalisk|brain worm|pelko|rock wart|k'lor/, { plan: "critter", kind: "bug", color: "#4a5a3a" }],
  [/dianoga/, { plan: "tentacles", count: 7, color: "#6a5a7a", eye: true }],
  [/rathtar/, { plan: "tentacles", count: 9, color: "#8a3a2a", maw: true }],
  [/sarlacc/, { plan: "tentacles", count: 8, color: "#c9a07a", maw: true, ground: true }],
  [/womp rat|hive rat|scurrier|greysor|rat/, { plan: "critter", kind: "rat", color: "#6a5a4a" }],
  [/worrt|clodhopper/, { plan: "critter", kind: "frog", color: "#7a6a3a" }],
  // (the monkey-lizard first: its name ends in "lizard")
  [/monkey-lizard|kowakian/, { plan: "critter", kind: "monkey", color: "#c9a06a" }],
  [/ysalamir|gizka|lizard(?!-)|mucous salamander/, { plan: "critter", kind: "lizard", color: "#7a8a5a" }],
  [/jakrab|vulptex/, { plan: "critter", kind: "rabbit", color: "#b8a080" }],
  [/nuna/, { plan: "critter", kind: "bird", color: "#9a7a5a" }],
  [/mott|steep|swamp slug|spotlight sloth/, { plan: "critter", kind: "hippo", color: "#7a6a6a" }],
  [/hutt/, { plan: "slug", color: "#7c8a4a", hutt: true }],
  [/slug|wyyyschokk|worm/, { plan: "slug", color: "#7a6a5a" }],
  [/spirit|abeloth|manifestation|vessel|starweird|ghost/, { plan: "spirit", color: "#9a7aff" }],
  [/\btree\b/, { plan: "plant", kind: "tree", color: "#4a6a3a" }],
  [/shrub/, { plan: "plant", kind: "shrub", color: "#4a7a3a" }],
  [/vines/, { plan: "plant", kind: "vines", color: "#3a6a3a" }],
  [/carnivorous plant|plant/, { plan: "plant", kind: "flytrap", color: "#5a8a3a" }],
];

const NATURAL = ["#6a5a4a", "#7a6a52", "#5a5a52", "#8a7a5a", "#4a5a42", "#7a5a4a", "#5a4a5a"];

export function creaturePlan(name: string, creature = "", size = ""): Plan {
  const n = name.toLowerCase();
  const found = BEASTS.find(([re]) => re.test(n));
  if (found) return found[1];
  const color = pickOf(NATURAL, name);
  const c = creature.toLowerCase();
  if (/undead|elemental/.test(c)) return { plan: "spirit", color: "#9a7aff" };
  if (/plant|tree/.test(c)) return { plan: "plant", kind: hue(name) % 2 ? "shrub" : "flytrap", color: "#4a7a3a" };
  if (/aberration/.test(c)) return hue(name) % 2 ? { plan: "tentacles", count: 6, color: "#5b3b6b", eye: true } : { plan: "brute", bulk: 1, arms: 2, head: "horned", color: "#5b4b5b" };
  if (/tiny/i.test(size)) return { plan: "critter", kind: (["rat", "lizard", "frog", "rabbit"] as const)[hue(name) % 4], color };
  const heads: QuadHead[] = ["dog", "cat", "long", "reptile", "boar", "blunt"];
  return { plan: "quad", len: 0.7, h: 0.32, girth: 0.22, head: heads[hue(name) % heads.length], tail: 0.4, fur: hue(name) % 3 === 0, color };
}

// Beasts at their size (2026-11-06, the user: "Analyse beast & mounts scales against SW5e rules/lore & star wars images & web search results"). They were
// all drawn at one size, half as big again for any size from Large up, so a Huge bantha or rancor stood no taller than a Large tauntaun. Now each is
// scaled to how big it is: the setting's own figure for the grown beast where there is one (Wookieepedia's, through its archivum.wiki mirror, and the
// Star Wars fiction reference's list of domesticated creatures, 2026-11-06), the height to the top of its back or head, or nose to tail for what is
// long and low (a womp rat) and wingtip to wingtip for what flies; a stat block of another size (an adolescent, an ancient) is that much smaller or
// bigger by the squares its size takes; else the height its size gives. A beast never spans more than its size's room allows on the map (MAX_SPAN:
// a greater krayt dragon is far longer in the films than the map can hold). The SW5e sizes are those of shared/data/sw5e/monsters.json.
type SizeCat = "tiny" | "small" | "medium" | "large" | "huge" | "gargantuan";
const SIZE_STEP: Record<SizeCat, number> = { tiny: 0.5, small: 0.75, medium: 1, large: 2, huge: 3, gargantuan: 4 };
const BEAST_METRES: [RegExp, { m: number; at: SizeCat; long?: boolean }][] = [
  [/bantha/, { m: 2.5, at: "huge" }],
  [/dewback/, { m: 1.8, at: "large" }],
  [/reek/, { m: 2.24, at: "huge" }],
  [/ronto/, { m: 4.25, at: "huge" }],
  [/fambaa/, { m: 5, at: "huge" }],
  [/falumpaset/, { m: 3, at: "large" }],
  [/eopie/, { m: 2.2, at: "large" }],
  [/fathier/, { m: 3, at: "large" }],
  [/aryx/, { m: 1.9, at: "large" }],
  [/shaak/, { m: 1.8, at: "large" }],
  [/nerf/, { m: 2, at: "large" }],
  [/blurrg/, { m: 2.6, at: "large" }],
  [/nexu/, { m: 1, at: "medium" }],
  [/massiff|kath hound/, { m: 0.95, at: "small" }],
  [/anooba/, { m: 1, at: "medium" }],
  [/loth|tooka/, { m: 0.45, at: "tiny" }],
  [/rancor/, { m: 5, at: "huge" }],
  [/wampa/, { m: 3, at: "large" }],
  [/tauntaun/, { m: 2.5, at: "large" }],
  [/kaadu/, { m: 2.1, at: "large" }],
  [/varactyl/, { m: 4, at: "large" }],
  [/acklay/, { m: 3.05, at: "huge" }],
  [/womp rat/, { m: 2, at: "medium", long: true }],
  [/mynock/, { m: 1, at: "small", long: true }],
  [/aiwha/, { m: 9, at: "huge", long: true }],
];
// (with no figure of its own: the height its size gives, or the length for what is long and low and the span of what flies)
const SIZE_TALL: Record<SizeCat, number> = { tiny: 0.35, small: 0.8, medium: 1.4, large: 2.4, huge: 4.5, gargantuan: 8 };
const SIZE_LONG: Record<SizeCat, number> = { tiny: 0.6, small: 1.2, medium: 2.2, large: 4, huge: 8, gargantuan: 14 };
// (the most a beast of a size spans on the map, in units: a little past the squares it takes)
const MAX_SPAN: Record<SizeCat, number> = { tiny: 0.9, small: 1.4, medium: 2.4, large: 4.4, huge: 6.5, gargantuan: 11 };
const sizeCat = (size: string): SizeCat | undefined => (["tiny", "small", "medium", "large", "huge", "gargantuan"] as SizeCat[]).find((c) => size.toLowerCase().includes(c));
// How big a creature is meant to be: metres, and whether that is its length (or span) rather than its height
export function beastMetres(name: string, size = ""): { m: number; long: boolean; cat: SizeCat } {
  const n = name.toLowerCase();
  const cat = sizeCat(size);
  const lore = BEAST_METRES.find(([re]) => re.test(n))?.[1];
  if (lore) {
    const k = cat ? Math.max(0.15, Math.min(2, SIZE_STEP[cat] / SIZE_STEP[lore.at])) : 1;
    return { m: lore.m * k, long: !!lore.long, cat: cat ?? lore.at };
  }
  const c = cat ?? "medium";
  const plan = creaturePlan(name, "", size);
  const long = plan.plan === "serpent" || (plan.plan === "flyer" && !plan.perch);
  return { m: long ? SIZE_LONG[c] : SIZE_TALL[c], long, cat: c };
}
// How a body plan is built: its height (units, the top of it) and its longest span across (nose to tail, or wing to wing), measured once
const BEAST_BUILT = new Map<string, { h: number; span: number }>();
export function beastBuilt(p: Plan): { h: number; span: number } {
  // (measured again once the sculpted creature parts are in: interiors/body.ts creatureParts)
  const key = `${JSON.stringify(p)}:${creatureParts() ? 1 : 0}`;
  let b = BEAST_BUILT.get(key);
  if (!b) {
    const k = new Kit();
    k.animated = true;
    buildCreature(k, p, 0);
    const box = new THREE.Box3();
    for (const part of k.parts) { part.geo.computeBoundingBox(); box.union(part.geo.boundingBox!); }
    b = box.isEmpty() ? { h: 1, span: 1 } : { h: Math.max(0.05, box.max.y), span: Math.max(0.05, box.max.x - box.min.x, box.max.z - box.min.z) };
    BEAST_BUILT.set(key, b);
  }
  return b;
}
// The scale a beast is drawn at (models.tsx Figure, its seat for a rider: seatFor)
export function beastScale(name: string, creature = "", size = ""): number {
  const plan = creaturePlan(name, creature, size);
  const built = beastBuilt(plan);
  const want = beastMetres(name, size);
  const s = (want.m * UNITS_PER_M) / (want.long ? built.span : built.h);
  return Math.max(0.15, Math.min(s, MAX_SPAN[want.cat] / built.span));
}

// What a creature's hide is drawn in (Kit.dress): fur with its shells, scales, a carapace's plate, a thick hide's leather, or skin
export function hideOf(p: Plan): Finish {
  if ("fur" in p && p.fur) return "fur";
  switch (p.plan) {
    case "quad": return p.head === "reptile" ? "scales" : p.head === "rhino" || p.head === "boar" || p.head === "blunt" ? "leather" : "skin";
    case "brute": return "leather";
    case "runner": return p.head === "lizard" ? "scales" : "skin";
    case "serpent": return p.head === "fish" ? "skin" : "scales";
    case "bug": return "plate";
    case "critter": return p.kind === "rat" || p.kind === "rabbit" || p.kind === "bird" ? "fur" : p.kind === "lizard" || p.kind === "monkey" ? "scales" : p.kind === "bug" ? "plate" : "skin";
    case "flyer": return p.head === "bird" ? "fur" : "leather";
    case "slug":
    case "tentacles": return "skin";
    default: return "matte";
  }
}
export function buildCreature(k: Kit, p: Plan, seed: number) {
  const before = k.dress;
  const hide = hideOf(p);
  if (hide !== "matte") k.dress = { ...before, [p.color]: hide, ...("belly" in p && p.belly ? { [p.belly]: hide === "fur" ? "fur" : "skin" } : {}) };
  creatureBody(k, p, seed);
  k.dress = before;
}
function creatureBody(k: Kit, p: Plan, seed: number) {
  switch (p.plan) {
    case "quad": return quadruped(k, p, seed);
    case "brute": return brute(k, p, seed);
    case "runner": return runner(k, p, seed);
    case "serpent": return serpent(k, p);
    case "flyer": return flyer(k, p);
    case "bug": return bug(k, p);
    case "tentacles": return tentacles(k, p);
    case "critter": return critter(k, p, seed);
    case "slug": return slug(k, p);
    case "spirit": return spirit(k, p);
    case "plant": return plant(k, p, seed);
  }
}

// A beast on four (or six) legs, facing +z
function quadruped(k: Kit, p: Extract<Plan, { plan: "quad" }>, seed: number) {
  const { len, h, girth, color } = p;
  const belly = p.belly ?? shade(color, 1.18);
  const y = h + girth * 0.55;
  const front = len / 2;
  // (a sculpted barrel with the shoulders, ribs and haunches, the underside in the belly's colour; legs with a hoof, a paw or a reptile's foot,
  // fitted to the hip, the knee and the ankle: interiors/body.ts; the capsules and tubes until it is in)
  const beasts = creatureParts();
  const barrel = beasts?.quad_body;
  const kind = p.head === "reptile" ? "foot" : p.head === "cat" || p.head === "dog" ? "paw" : "hoof";
  const thigh = beasts?.quad_thigh;
  const shin = beasts?.[`quad_${kind}`];
  if (barrel) mould(k, barrel, color, "#e8dcc0", { at: [0, y, 0], scale: [girth / 0.3, girth / 0.3, (len + girth * 2) / 1.2] }, { 2: { color: p.belly ?? color } });
  else if (p.fur) k.blob(girth * 1.12, color, { at: [0, y, 0], smooth: true, rough: 0.16, seed, squash: [1, 0.92, (len + girth * 1.4) / (girth * 2.2)] });
  else {
    k.capsule(girth, len, color, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: 12 });
    k.capsule(girth * 0.82, len * 0.9, belly, { at: [0, y - girth * 0.22, 0.01], rot: [Math.PI / 2, 0, 0], seg: 10 });
  }
  if (p.stripes) for (let i = 0; i < 4; i++) k.torus(girth * 1.0, girth * 0.08, p.stripes, { at: [0, y + girth * 0.1, front * 0.6 - i * len * 0.25], rot: [0, 0, 0], arc: Math.PI, seg: [4, 12], scale: [1, 1, 0.5] });
  if (p.spikes) for (let i = 0; i < 5; i++) k.cone(girth * 0.12, girth * 0.4, shade(color, 0.7), { at: [0, y + girth * 0.95, front * 0.7 - i * len * 0.3], rot: [-0.3, 0, 0], seg: 5 });
  const legs = p.legs ?? 4;
  const rows = legs / 2;
  for (let r = 0; r < rows; r++) {
    const z = rows === 1 ? 0 : front * 0.85 * (1 - (2 * r) / (rows - 1));
    // The front legs, the hind legs and any between, each swinging from its hip (the quad gait)
    const [right, left] = r === 0 ? [LIMB.legR, LIMB.legL] : r === rows - 1 ? [LIMB.hindR, LIMB.hindL] : [LIMB.midR, LIMB.midL];
    k.pair((s) => {
      const x = s * girth * 0.72;
      const knee: V3 = [x * 1.05, h * 0.5, z + (r === 0 ? 0.03 : -0.05)];
      const limb = s > 0 ? left : right;
      const hip: V3 = [x, y - girth * 0.2, z];
      // (the thigh from the hip, the shin and foot from the knee: it bends there as the leg swings through)
      k.limb(limb, hip, () => {
        if (thigh && shin) {
          const hide = r === 0 ? color : shade(color, 0.95);
          const bulk = (girth / 0.3) * (r === 0 ? 1 : 1.1);
          const ankle: V3 = [x, 0.08, z];
          sculpt(k, thigh.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: hip, to: knee, nominal: 0.25, bulk }));
          k.limb(SHIN_OF[limb], knee, () => sculpt(k, shin.part, { 0: { color: hide }, 1: { color: kind === "hoof" ? "#2a2420" : shade(color, 0.5) } }, (g) => fitLimb(g, { from: knee, to: ankle, nominal: 0.23, bulk })));
          return;
        }
        k.tube([hip, knee], (t) => girth * (0.36 - t * 0.09), r === 0 ? color : shade(color, 0.95), { along: 5, around: 7 });
        k.limb(SHIN_OF[limb], knee, () => {
          k.tube([knee, [x, 0.05, z]], (t) => girth * (0.27 - t * 0.09), r === 0 ? color : shade(color, 0.95), { along: 5, around: 7 });
          k.cyl(girth * 0.2, 0.06, "#2a2420", { at: [x, 0.03, z + 0.01], seg: 8 });
        });
      });
    });
  }
  // The neck (the forebody turns about the withers: it rises with the breath and dips with each step) and the head on it (it nods and looks
  // about from the top of the neck, interiors/limbs.ts creatureLife)
  const neck = p.neck ?? 1;
  const headAt: V3 = [0, y + girth * 0.5 * neck, front + girth * 0.9];
  k.limb(LIMB.chest, [0, y + girth * 0.2, front * 0.6], () => {
    k.tube([[0, y + girth * 0.2, front], [0, y + girth * 0.45 * neck, front + girth * 0.5], headAt], girth * 0.45, color, { along: 6, around: 8 });
    k.limb(LIMB.head, [headAt[0], headAt[1] - girth * 0.2, headAt[2] - girth * 0.5], () => k.group(headAt, undefined, girth / 0.3, () => quadHead(k, p, color)));
  });
  // The tail, in two: its tip follows the rest a beat late
  if (p.tail > 0) {
    const b = -front - girth * 0.6;
    const T: V3[] = [[0, y, b], [0, y * 0.75, b - p.tail * 0.4], [0.05, y * 0.35, b - p.tail * 0.85], [0.1, 0.06, b - p.tail]];
    const r = (t: number) => girth * 0.35 * (1 - t * 0.85);
    k.limb(LIMB.tail, T[0], () => {
      k.tube([T[0], T[1], T[2]], (t) => r(t * 0.8), color, { along: 8, around: 6 });
      k.limb(LIMB.tail2, T[2], () => k.tube([T[2], T[3]], (t) => r(0.8 + t * 0.2), color, { along: 4, around: 6 }));
    });
  }
}

// A sculpted part of a beast (interiors/body.ts, creature.glb) in the colours of its hide, what is bone in it (a horn, a tooth, a beak) in another
function mould(k: Kit, piece: Piece, hide: string, bone = "#e8dcc0", o: PartOptions = {}, more: Record<number, { color: string }> = {}) {
  sculpt(k, piece.part, { 0: { color: hide, finish: o.finish }, 1: { color: bone, finish: o.finish ?? "matte" }, ...more }, (g) => g.clone(), o);
}
// A pair of ears on their own joints (they flick and lay back): the part, where its base stands on the right, and how it is turned (the left
// is the mirror)
function ears(k: Kit, beasts: CreatureParts, name: string, hide: string, base: number[], rot: V3, scale = 1) {
  const ear = beasts[name];
  if (!ear) return;
  k.pair((s) => k.limb(s > 0 ? LIMB.earL : LIMB.earR, [s * base[0], base[1], base[2]], () => mould(k, ear, hide, hide, { at: [s * base[0], base[1], base[2]], rot: [rot[0], 0, s * rot[2]], scale })));
}

// The head of a four-legged beast from its sculpted part: the horns, tusks and frills that stand out of it are drawn here
function moldedQuadHead(k: Kit, p: Extract<Plan, { plan: "quad" }>, color: string, piece: Piece, beasts: CreatureParts) {
  mould(k, piece, color);
  const [ex, ey, ez, er] = piece.eyes!;
  const glow = p.head === "cat";
  k.pair((s) => k.sphere(er, glow ? "#e8d24a" : "#15171b", { at: [s * ex, ey, ez], finish: glow ? "glow" : "sheen", seg: [8, 6] }));
  if (piece.ear) {
    if (p.head === "cat") ears(k, beasts, "ear_cat", color, piece.ear, [-0.2, 0, -0.2]);
    else if (p.head === "dog") ears(k, beasts, "ear_dog", color, piece.ear, [-0.1, 0, -0.35]);
    else if (p.head === "long") ears(k, beasts, "ear_long", color, piece.ear, [-0.2, 0, -0.3]);
  }
  switch (p.head) {
    case "blunt":
      if (p.horns === "curl") k.pair((s) => k.tube([[s * 0.14, 0.1, 0], [s * 0.26, 0.12, -0.06], [s * 0.3, 0.0, 0.06], [s * 0.22, -0.08, 0.14], [s * 0.2, -0.02, 0.2]], (t) => 0.06 * (1 - t * 0.7), "#c9b8a0", { along: 14, around: 7 }));
      if (p.horns === "back") k.pair((s) => k.tube([[s * 0.1, 0.12, 0], [s * 0.18, 0.2, -0.12], [s * 0.2, 0.18, -0.24]], (t) => 0.04 * (1 - t * 0.7), "#c9b8a0", { along: 8, around: 6 }));
      if (p.fur) k.blob(0.12, shade(color, 0.85), { at: [0, -0.16, 0.06], smooth: true, rough: 0.2, seed: 5, squash: [1, 1.4, 0.8] });
      return;
    case "rhino":
      k.cone(0.06, 0.28, "#e8dcc0", { at: [0, 0.04, 0.3], rot: [Math.PI / 2 - 0.3, 0, 0], seg: 8 });
      k.pair((s) => k.cone(0.045, 0.2, "#e8dcc0", { at: [s * 0.14, 0.12, 0.12], rot: [Math.PI / 2 - 0.6, 0, s * -0.4], seg: 7 }));
      k.cyl(0.22, 0.04, shade(color, 0.8), { at: [0, 0.12, -0.08], rot: [Math.PI / 2 + 0.6, 0, 0], arc: Math.PI, start: -Math.PI / 2, seg: 14 });
      return;
    case "cat":
      k.pair((s) => k.cone(0.012, 0.06, "#f0ece0", { at: [s * 0.04, -0.1, 0.16], rot: [Math.PI, 0, 0], seg: 4 }));
      return;
    case "boar":
      k.pair((s) => k.tube([[s * 0.06, -0.08, 0.16], [s * 0.1, -0.02, 0.22], [s * 0.1, 0.06, 0.24]], (t) => 0.025 * (1 - t * 0.7), "#e8dcc0", { along: 6, around: 5 }));
      return;
  }
}

// The head of a four-legged beast, built for a body 0.3 thick
function quadHead(k: Kit, p: Extract<Plan, { plan: "quad" }>, color: string) {
  const beasts = creatureParts();
  if (beasts?.[p.head]?.eyes) return moldedQuadHead(k, p, color, beasts[p.head], beasts);
  const eye = (at: V3, r = 0.03) => k.sphere(r, "#15171b", { at, finish: "sheen", seg: [8, 6] });
  switch (p.head) {
    case "blunt":
      k.blob(0.2, color, { smooth: true, rough: 0.12, seed: 2, squash: [1, 0.95, 1.15] });
      k.box([0.18, 0.14, 0.12], shade(color, 1.2), { at: [0, -0.06, 0.16], round: 0.05 });
      k.pair((s) => eye([s * 0.12, 0.05, 0.14]));
      if (p.horns === "curl") k.pair((s) => k.tube([[s * 0.14, 0.1, 0], [s * 0.26, 0.12, -0.06], [s * 0.3, 0.0, 0.06], [s * 0.22, -0.08, 0.14], [s * 0.2, -0.02, 0.2]], (t) => 0.06 * (1 - t * 0.7), "#c9b8a0", { along: 14, around: 7 }));
      if (p.horns === "back") k.pair((s) => k.tube([[s * 0.1, 0.12, 0], [s * 0.18, 0.2, -0.12], [s * 0.2, 0.18, -0.24]], (t) => 0.04 * (1 - t * 0.7), "#c9b8a0", { along: 8, around: 6 }));
      if (p.fur) k.blob(0.12, shade(color, 0.85), { at: [0, -0.16, 0.06], smooth: true, rough: 0.2, seed: 5, squash: [1, 1.4, 0.8] });
      return;
    case "reptile":
      k.capsule(0.13, 0.26, color, { at: [0, 0, 0.12], rot: [Math.PI / 2, 0, 0], scale: [1, 0.65, 1], seg: 10 });
      k.box([0.2, 0.04, 0.3], shade(color, 0.6), { at: [0, -0.05, 0.16], round: 0.02 });
      k.pair((s) => eye([s * 0.1, 0.06, 0.08]));
      k.pair((s) => k.sphere(0.012, "#15171b", { at: [s * 0.04, 0.02, 0.38], seg: [6, 4] }));
      return;
    case "rhino":
      k.blob(0.2, color, { smooth: true, rough: 0.1, seed: 4, squash: [1.05, 0.85, 1.25] });
      k.cone(0.06, 0.28, "#e8dcc0", { at: [0, 0.04, 0.3], rot: [Math.PI / 2 - 0.3, 0, 0], seg: 8 });
      k.pair((s) => k.cone(0.045, 0.2, "#e8dcc0", { at: [s * 0.14, 0.12, 0.12], rot: [Math.PI / 2 - 0.6, 0, s * -0.4], seg: 7 }));
      k.cyl(0.22, 0.04, shade(color, 0.8), { at: [0, 0.12, -0.08], rot: [Math.PI / 2 + 0.6, 0, 0], arc: Math.PI, start: -Math.PI / 2, seg: 14 });
      k.pair((s) => eye([s * 0.14, 0.06, 0.12], 0.025));
      return;
    case "long":
      k.capsule(0.1, 0.28, color, { at: [0, -0.04, 0.14], rot: [Math.PI / 2 + 0.5, 0, 0], seg: 10 });
      k.pair((s) => k.cone(0.035, 0.12, color, { at: [s * 0.07, 0.14, -0.02], rot: [-0.2, 0, s * -0.3], seg: 6 }));
      k.pair((s) => eye([s * 0.09, 0.05, 0.06], 0.022));
      return;
    case "cat":
      k.sphere(0.15, color, { scale: [1, 0.9, 1.05], seg: [14, 10] });
      k.box([0.12, 0.08, 0.1], shade(color, 1.15), { at: [0, -0.04, 0.13], round: 0.04 });
      k.pair((s) => k.cone(0.04, 0.1, color, { at: [s * 0.09, 0.14, -0.01], rot: [-0.2, 0, s * -0.2], seg: 5 }));
      k.pair((s) => k.sphere(0.028, "#e8d24a", { at: [s * 0.065, 0.04, 0.12], finish: "glow", seg: [8, 6] }));
      k.pair((s) => k.cone(0.012, 0.06, "#f0ece0", { at: [s * 0.04, -0.1, 0.16], rot: [Math.PI, 0, 0], seg: 4 }));
      return;
    case "dog":
      k.sphere(0.14, color, { scale: [1, 0.9, 1.0], seg: [14, 10] });
      k.capsule(0.07, 0.12, shade(color, 1.1), { at: [0, -0.04, 0.17], rot: [Math.PI / 2, 0, 0], seg: 8 });
      k.sphere(0.03, "#15171b", { at: [0, -0.02, 0.29], seg: [6, 4] });
      k.pair((s) => k.cone(0.045, 0.12, color, { at: [s * 0.08, 0.14, -0.02], rot: [-0.1, 0, s * -0.35], seg: 5 }));
      k.pair((s) => eye([s * 0.06, 0.05, 0.11], 0.022));
      return;
    case "boar":
      k.blob(0.17, color, { smooth: true, rough: 0.12, seed: 8, squash: [1, 0.9, 1.15] });
      k.cyl(0.08, 0.08, shade(color, 1.25), { at: [0, -0.04, 0.2], rot: [Math.PI / 2, 0, 0], seg: 12 });
      k.pair((s) => k.tube([[s * 0.06, -0.08, 0.16], [s * 0.1, -0.02, 0.22], [s * 0.1, 0.06, 0.24]], (t) => 0.025 * (1 - t * 0.7), "#e8dcc0", { along: 6, around: 5 }));
      k.pair((s) => eye([s * 0.1, 0.06, 0.1], 0.022));
      return;
  }
}

// A great brute on two legs with long arms: a rancor's jaws, a wampa's horns, a gundark's ears
function brute(k: Kit, p: Extract<Plan, { plan: "brute" }>, seed: number) {
  const b = p.bulk;
  const c = p.color;
  const skin = shade(c, 0.9);
  const hunch = p.head === "rancor" ? 0.55 : 0.25;
  // (a sculpted trunk, arm, forearm with a hand and claws, thigh and leg with a clawed foot, from creature.glb; the tubes and boxes until it is in)
  const beasts = creatureParts();
  const parts = beasts?.brute_torso && beasts.brute_upper && beasts.brute_fore && beasts.quad_thigh && beasts.brute_leg ? beasts : undefined;
  const bone = "#e8dcc0";
  // (the thigh from the hip, the leg and its clawed foot from the knee, which bends as the leg swings through)
  k.pair((s) => {
    const limb = s > 0 ? LIMB.legL : LIMB.legR;
    const hip: V3 = [s * 0.16 * b, 0.42, -0.05];
    const knee: V3 = [s * 0.19 * b, 0.24, 0.07];
    const ankle: V3 = [s * 0.17 * b, 0.055, -0.02];
    k.limb(limb, hip, () => {
      if (parts) {
        sculpt(k, parts.quad_thigh.part, { 0: { color: c } }, (g) => fitLimb(g, { from: hip, to: knee, nominal: 0.25, bulk: b }));
        k.limb(SHIN_OF[limb], knee, () => sculpt(k, parts.brute_leg.part, { 0: { color: c }, 1: { color: bone, finish: "matte" } }, (g) => fitLimb(g, { from: knee, to: ankle, nominal: 0.23, bulk: b })));
        return;
      }
      k.tube([hip, knee], (t) => (0.1 - t * 0.02) * b, c, { along: 5, around: 8 });
      k.limb(SHIN_OF[limb], knee, () => {
        k.tube([knee, [s * 0.17 * b, 0.05, -0.02]], (t) => (0.09 - t * 0.03) * b, c, { along: 5, around: 8 });
        k.box([0.14 * b, 0.07, 0.22 * b], skin, { at: [s * 0.17 * b, 0.035, 0.04], round: 0.03 });
        for (let i = -1; i <= 1; i++) k.cone(0.018, 0.06, "#e8dcc0", { at: [s * 0.17 * b + i * 0.04, 0.03, 0.16 * b], rot: [Math.PI / 2, 0, 0], seg: 4 });
      });
    });
  });
  // (the trunk, the arms it carries and the head breathe together about the hips: interiors/limbs.ts creatureLife)
  k.limb(LIMB.chest, [0, 0.42, 0], () => k.group([0, 0.42, 0], [hunch, 0, 0], undefined, () => {
    if (parts) mould(k, parts.brute_torso, c, bone, { scale: [b, 1, b] });
    else if (p.fur) k.blob(0.3 * b, c, { at: [0, 0.3, 0], smooth: true, rough: 0.2, seed, squash: [1, 1.15, 0.85] });
    else k.lathe([[0.2 * b, 0], [0.24 * b, 0.12], [0.3 * b, 0.3], [0.32 * b, 0.42], [0.24 * b, 0.56], [0, 0.6]], c, { scale: [1, 1, 0.75], seg: 16 });
    const arms = p.arms === 4 ? [0.42, 0.24] : [0.42];
    for (const ay of arms) k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.28 * b, ay, 0], () => {
      const hand: V3 = [s * 0.36 * b, ay - (p.head === "rancor" ? 0.72 : 0.5), 0.2];
      if (parts) {
        const shoulder: V3 = [s * 0.28 * b, ay, 0];
        const elbow: V3 = [s * 0.4 * b, ay - 0.25, 0.04];
        // (the wrist is a hand's length short of the hand's centre, along the forearm)
        const dir = new THREE.Vector3(hand[0] - elbow[0], hand[1] - elbow[1], hand[2] - elbow[2]).normalize();
        const wrist: V3 = [hand[0] - dir.x * 0.1, hand[1] - dir.y * 0.1, hand[2] - dir.z * 0.1];
        sculpt(k, parts.brute_upper.part, { 0: { color: c } }, (g) => fitLimb(g, { from: shoulder, to: elbow, nominal: 0.26, bulk: b }));
        sculpt(k, parts.brute_fore.part, { 0: { color: c }, 1: { color: bone, finish: "matte" } }, (g) => fitLimb(g, { from: elbow, to: wrist, nominal: 0.26, bulk: b }));
        return;
      }
      k.tube([[s * 0.28 * b, ay, 0], [s * 0.4 * b, ay - 0.25, 0.04], hand], (t) => (0.085 - t * 0.03) * b, c, { along: 8, around: 8 });
      k.sphere(0.07 * b, skin, { at: hand, seg: [10, 8] });
      for (let i = -1; i <= 1; i++) k.cone(0.016, 0.1, "#e8dcc0", { at: [hand[0] + i * 0.035, hand[1] - 0.06, hand[2] + 0.04], rot: [Math.PI - 0.4, 0, 0], seg: 4 });
    }));
    k.group([0, 0.62, 0.12], [-hunch * 0.8, 0, 0], undefined, () => k.limb(LIMB.head, [0, -0.04, -0.06], () => {
      const beasts = creatureParts();
      if (beasts?.[p.head]?.eyes) moldedBruteHead(k, p, c, skin, beasts[p.head], beasts);
      else if (p.head === "rancor") {
        k.blob(0.18, c, { smooth: true, rough: 0.12, seed: seed + 1, squash: [1.05, 0.9, 1.1] });
        k.box([0.28, 0.08, 0.26], skin, { at: [0, -0.12, 0.08], round: 0.04 });
        for (let i = 0; i < 6; i++) k.cone(0.016, 0.06, "#f0ece0", { at: [-0.1 + i * 0.04, -0.08, 0.2], rot: [Math.PI, 0, 0], seg: 4 });
        k.pair((s) => k.sphere(0.022, "#e8d24a", { at: [s * 0.08, 0.06, 0.14], finish: "glow", seg: [8, 6] }));
      } else if (p.head === "wampa") {
        k.sphere(0.14, c, { scale: [1, 1, 1.05], seg: [14, 10] });
        k.box([0.12, 0.08, 0.06], "#5a4a4a", { at: [0, -0.04, 0.12], round: 0.03 });
        k.pair((s) => k.tube([[s * 0.1, 0.08, 0], [s * 0.2, 0.06, -0.04], [s * 0.2, -0.06, 0.04], [s * 0.15, -0.1, 0.1]], (t) => 0.035 * (1 - t * 0.7), "#c9b8a0", { along: 10, around: 6 }));
        k.pair((s) => k.sphere(0.018, "#15171b", { at: [s * 0.05, 0.03, 0.12], seg: [6, 4] }));
      } else if (p.head === "ape") {
        k.sphere(0.13, c, { seg: [14, 10] });
        k.pair((s) => k.sphere(0.09, shade(c, 0.85), { at: [s * 0.14, 0.04, -0.02], scale: [0.3, 1, 0.8], seg: [10, 8] }));
        k.box([0.14, 0.07, 0.07], skin, { at: [0, -0.05, 0.11], round: 0.03 });
        k.pair((s) => k.sphere(0.02, "#e8d24a", { at: [s * 0.05, 0.03, 0.11], finish: "glow", seg: [6, 4] }));
      } else {
        k.blob(0.13, c, { smooth: true, rough: 0.15, seed: seed + 2 });
        k.pair((s) => k.cone(0.03, 0.14, "#d8ccb0", { at: [s * 0.08, 0.14, 0], rot: [-0.3, 0, s * -0.3], seg: 6 }));
        k.pair((s) => k.sphere(0.022, "#ff5a3a", { at: [s * 0.05, 0.02, 0.11], finish: "glow", seg: [6, 4] }));
      }
    }));
  }));
}

// A brute's head from its sculpted part: the eyes, the teeth, the horns and the ears that go with it
function moldedBruteHead(k: Kit, p: Extract<Plan, { plan: "brute" }>, c: string, skin: string, piece: Piece, beasts: CreatureParts) {
  mould(k, piece, c);
  const [ex, ey, ez, er] = piece.eyes!;
  const glow = p.head === "rancor" ? "#e8d24a" : p.head === "ape" ? "#e8d24a" : p.head === "horned" ? "#ff5a3a" : "";
  k.pair((s) => k.sphere(er, glow || "#15171b", { at: [s * ex, ey, ez], finish: glow ? "glow" : "sheen", seg: [8, 6] }));
  if (p.head === "rancor") {
    // The jaw hangs on its own joint (it opens with a breath or a bite); a row of teeth in each half
    for (let i = 0; i < 6; i++) k.cone(0.016, 0.06, "#f0ece0", { at: [-0.1 + i * 0.04, -0.105, 0.17], rot: [Math.PI, 0, 0], seg: 4 });
    k.limb(LIMB.jaw, (piece.jaw ?? [0, -0.1, -0.04]) as V3, () => {
      if (beasts.rancor_jaw) mould(k, beasts.rancor_jaw, skin);
      for (let i = 0; i < 5; i++) k.cone(0.014, 0.05, "#f0ece0", { at: [-0.08 + i * 0.04, -0.075, 0.2], seg: 4 });
    });
  } else if (p.head === "wampa") {
    k.pair((s) => k.tube([[s * 0.1, 0.08, 0], [s * 0.2, 0.06, -0.04], [s * 0.2, -0.06, 0.04], [s * 0.15, -0.1, 0.1]], (t) => 0.035 * (1 - t * 0.7), "#c9b8a0", { along: 10, around: 6 }));
  } else if (p.head === "ape") {
    if (piece.ear) k.pair((s) => k.limb(s > 0 ? LIMB.earL : LIMB.earR, [s * piece.ear![0], piece.ear![1], piece.ear![2]], () => beasts.ear_round && mould(k, beasts.ear_round, shade(c, 0.85), shade(c, 0.85), { at: [s * piece.ear![0], piece.ear![1], piece.ear![2]], rot: [0, 0, s * -1.45], scale: 1.4 })));
  } else {
    k.pair((s) => k.cone(0.03, 0.14, "#d8ccb0", { at: [s * 0.08, 0.14, 0], rot: [-0.3, 0, s * -0.3], seg: 6 }));
  }
}

// A runner on two strong legs with a long neck and a tail for balance
function runner(k: Kit, p: Extract<Plan, { plan: "runner" }>, seed: number) {
  const c = p.color;
  const y = 0.62;
  const legsFrom = creatureParts();
  const sculpted = legsFrom?.quad_body && legsFrom.quad_thigh && legsFrom.bird_bone && legsFrom.bird_foot ? legsFrom : undefined;
  if (sculpted) mould(k, sculpted.quad_body, c, "#e8dcc0", { at: [0, y, -0.02], rot: [-0.2, 0, 0], scale: [0.6, 0.6, 0.57] }, { 2: { color: c } });
  else if (p.fur) k.blob(0.22, c, { at: [0, y, -0.02], smooth: true, rough: 0.14, seed, squash: [0.85, 0.9, 1.35] });
  else k.capsule(0.18, 0.32, c, { at: [0, y, -0.02], rot: [Math.PI / 2 - 0.2, 0, 0], seg: 12 });
  k.pair((s) => {
    const limb = s > 0 ? LIMB.legL : LIMB.legR;
    const hip: V3 = [s * 0.11, y - 0.05, 0];
    const knee: V3 = [s * 0.13, 0.36, 0.12];
    const hock: V3 = [s * 0.12, 0.16, -0.06];
    k.limb(limb, hip, () => {
      if (sculpted) {
        // the thigh to the knee; from the knee (which bends) the long bone to the hock, then the foot with its three toes
        const hide = shade(c, 0.95);
        sculpt(k, sculpted.quad_thigh.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: hip, to: knee, nominal: 0.25, bulk: 0.6 }));
        k.limb(SHIN_OF[limb], knee, () => {
          sculpt(k, sculpted.bird_bone.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: knee, to: hock, nominal: 0.2, bulk: 1 }));
          sculpt(k, sculpted.bird_foot.part, { 0: { color: hide }, 1: { color: "#2a2420", finish: "matte" } }, (g) => fitLimb(g, { from: hock, to: [s * 0.11, 0.03, 0.0], nominal: 0.12, bulk: 1 }));
        });
        return;
      }
      k.tube([hip, knee], 0.07, shade(c, 0.95), { along: 4, around: 7 });
      k.limb(SHIN_OF[limb], knee, () => {
        k.tube([knee, hock, [s * 0.11, 0.04, 0.02]], (t) => 0.07 * (1 - t * 0.5), shade(c, 0.95), { along: 7, around: 7 });
        k.box([0.06, 0.03, 0.16], "#2a2420", { at: [s * 0.11, 0.015, 0.06], round: 0.01 });
      });
    });
    k.tube([[s * 0.1, y + 0.02, 0.16], [s * 0.12, y - 0.1, 0.24], [s * 0.1, y - 0.16, 0.3]], 0.025, c, { along: 6, around: 5 });
  });
  const headAt: V3 = [0, y + 0.42, 0.34];
  const beasts = creatureParts();
  const molded = beasts?.[p.head]?.eyes ? beasts[p.head] : undefined;
  // The neck turns with the breath and the stride, the head on it nods and looks about (interiors/limbs.ts creatureLife); the tail in two
  k.limb(LIMB.chest, [0, y + 0.06, 0.1], () => {
    k.tube([[0, y + 0.08, 0.14], [0, y + 0.26, 0.2], headAt], (t) => 0.09 - t * 0.03, c, { along: 8, around: 8 });
    k.limb(LIMB.head, [0, headAt[1] - 0.06, headAt[2] - 0.08], () => k.group(headAt, undefined, undefined, () => runnerHead(k, p, c, molded, beasts)));
  });
  k.limb(LIMB.tail, [0, y, -0.2], () => {
    k.tube([[0, y, -0.2], [0, y - 0.05, -0.4]], (t) => 0.1 * (1 - t * 0.3), c, { along: 8, around: 7 });
    k.limb(LIMB.tail2, [0, y - 0.05, -0.4], () => k.tube([[0, y - 0.05, -0.4], [0, y - 0.15, -0.62]], (t) => 0.07 * (1 - t * 0.75), c, { along: 8, around: 7 }));
  });
  if (p.crest) for (let i = 0; i < 5; i++) k.cone(0.025, 0.12, p.crest, { at: [0, y + 0.2 - i * 0.02, 0.1 - i * 0.1], rot: [-0.6, 0, 0], seg: 5 });
}

// A runner's head: sculpted (the part its file has) or from primitives
function runnerHead(k: Kit, p: Extract<Plan, { plan: "runner" }>, c: string, molded: Piece | undefined, beasts: CreatureParts | null) {
  if (molded) {
    mould(k, molded, c);
    if (p.head === "bird" && beasts?.beak) mould(k, beasts.beak, "#e8a03a", "#e8a03a");
    if (p.head === "tauntaun") k.pair((s) => k.tube([[s * 0.06, 0.04, -0.02], [s * 0.13, 0.06, -0.06], [s * 0.15, -0.04, 0.0], [s * 0.1, -0.08, 0.06]], (t) => 0.03 * (1 - t * 0.6), "#c9b8a0", { along: 10, around: 6 }));
    if (p.head === "lizard" && p.crest) for (let i = 0; i < 4; i++) k.cone(0.03, 0.18, p.crest, { at: [0, 0.06, -0.02 - i * 0.05], rot: [-0.9 - i * 0.15, 0, 0], seg: 5 });
    const [ex, ey, ez, er] = molded.eyes!;
    k.pair((s) => k.sphere(er, "#15171b", { at: [s * ex, ey, ez], finish: "sheen", seg: [8, 6] }));
    return;
  }
  if (p.head === "bird") {
    k.sphere(0.09, c, { seg: [12, 10] });
    k.capsule(0.05, 0.12, "#e8a03a", { at: [0, -0.02, 0.12], rot: [Math.PI / 2, 0, 0], scale: [1.3, 0.6, 1], seg: 8 });
  } else if (p.head === "tauntaun") {
    k.capsule(0.07, 0.12, c, { at: [0, 0, 0.05], rot: [Math.PI / 2 + 0.3, 0, 0], seg: 10 });
    k.pair((s) => k.tube([[s * 0.06, 0.04, -0.02], [s * 0.13, 0.06, -0.06], [s * 0.15, -0.04, 0.0], [s * 0.1, -0.08, 0.06]], (t) => 0.03 * (1 - t * 0.6), "#c9b8a0", { along: 10, around: 6 }));
  } else {
    k.capsule(0.07, 0.14, c, { at: [0, 0, 0.08], rot: [Math.PI / 2, 0, 0], scale: [1, 0.75, 1], seg: 10 });
    if (p.crest) for (let i = 0; i < 4; i++) k.cone(0.03, 0.18, p.crest, { at: [0, 0.06, -0.02 - i * 0.05], rot: [-0.9 - i * 0.15, 0, 0], seg: 5 });
  }
  k.pair((s) => k.sphere(0.016, "#15171b", { at: [s * 0.055, 0.03, 0.05], seg: [6, 4] }));
}

// A long body winding over the ground: a dragon with its legs, a worm's round maw, a fish
const SERPENT_NECK = 0.45;
// A dragon's legs in pairs down its length (the front, the middle, the hind: a krayt dragon's six), each from the flank out to the knee and down to a
// splayed foot with its claws (the thigh and the reptile's foot of creature.glb, fitted; a tube, a pad and three claws until it is in), stepping in
// threes (interiors/limbs.ts crawlLegs)
function serpentLegs(k: Kit, p: Extract<Plan, { plan: "serpent" }>, base: number) {
  const { len, r, color } = p;
  const beasts = creatureParts();
  const thigh = beasts?.quad_thigh;
  const foot = beasts?.quad_foot;
  const rows = (p.legs ?? 0) / 2;
  const hide = shade(color, 0.92);
  for (let i = 0; i < rows; i++) {
    const z = SERPENT_NECK - len * (0.15 + (rows === 1 ? 0 : (0.5 * i) / (rows - 1)));
    const [right, left] = i === 0 ? [LIMB.legR, LIMB.legL] : i === rows - 1 ? [LIMB.hindR, LIMB.hindL] : [LIMB.midR, LIMB.midL];
    k.pair((s) => {
      const hip: V3 = [s * r * 0.8, base - r * 0.2, z];
      const knee: V3 = [s * r * 2.4, base * 0.72, z + 0.03];
      const ankle: V3 = [s * r * 2.5, 0.08, z + 0.07];
      const limb = s > 0 ? left : right;
      k.limb(limb, hip, () => {
        if (thigh && foot) {
          sculpt(k, thigh.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: hip, to: knee, nominal: 0.25, bulk: 0.75 }));
          k.limb(SHIN_OF[limb], knee, () => sculpt(k, foot.part, { 0: { color: hide }, 1: { color: shade(color, 0.55), finish: "matte" } }, (g) => fitLimb(g, { from: knee, to: ankle, nominal: 0.23, bulk: 0.75 })));
          return;
        }
        k.tube([hip, knee], (t) => r * (0.42 - t * 0.1), hide, { along: 4, around: 7 });
        k.limb(SHIN_OF[limb], knee, () => {
          k.tube([knee, ankle], (t) => r * (0.32 - t * 0.1), hide, { along: 4, around: 7 });
          k.box([r * 0.7, 0.04, r * 1.3], shade(color, 0.75), { at: [ankle[0], 0.02, ankle[2] + 0.04], round: 0.015 });
          for (let c = -1; c <= 1; c++) k.cone(0.014, 0.07, "#e8dcc0", { at: [ankle[0] + c * r * 0.25, 0.025, ankle[2] + r * 0.8], rot: [Math.PI / 2, 0, 0], seg: 4 });
        });
      });
    });
  }
}
function serpent(k: Kit, p: Extract<Plan, { plan: "serpent" }>) {
  const { len, r, color } = p;
  // A moving serpent is built straight and bent by the wave in its shader (interiors/limbs.ts Wave: it starts at the neck, SERPENT_NECK); one
  // that is only looked at keeps a curve of its own. A dragon with legs (a krayt dragon) is lifted on them.
  const base = r + (p.head === "fish" ? 0.3 : 0) + (p.legs ? 0.2 : 0);
  const curve = k.animated ? 0 : 0.18;
  const pts: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([Math.sin(t * Math.PI * 2) * curve, base + (i === 0 ? r * 0.6 : 0), SERPENT_NECK - t * len]);
  }
  k.tube(pts, (t) => r * (t < 0.15 ? 0.9 + t : 1.05 - t * 0.85), color, { along: 32, around: 10 });
  if (p.belly) k.tube(pts.map(([x, y, z]) => [x, y - r * 0.35, z] as V3), (t) => r * 0.7 * (1.0 - t * 0.85), p.belly, { along: 28, around: 8 });
  if (p.legs) serpentLegs(k, p, base);
  const [hx, hy, hz] = pts[0];
  const heads = creatureParts();
  const headPiece = heads?.[`serpent_${p.head}`];
  k.group([hx, hy, hz + r * 0.6], undefined, r / 0.16, () => {
    if (headPiece) {
      mould(k, headPiece, color);
      if (headPiece.eyes) {
        const [ex, ey, ez, er] = headPiece.eyes;
        k.pair((s) => k.sphere(er, "#e8d24a", { at: [s * ex, ey, ez], finish: "glow", seg: [6, 4] }));
      }
      if (p.head === "dragon") for (let i = 0; i < 3; i++) k.pair((s) => k.cone(0.03, 0.18, "#e8dcc0", { at: [s * (0.08 + i * 0.03), 0.12, -0.02 - i * 0.07], rot: [-1.0, 0, s * -0.4], seg: 6 }));
      else if (p.head === "maw") for (let i = 0; i < 10; i++) k.cone(0.02, 0.08, "#f0ece0", { at: [Math.cos(i * 0.628) * 0.13, Math.sin(i * 0.628) * 0.13, 0.08], rot: [Math.PI / 2, 0, i * 0.628 + Math.PI / 2], seg: 4 });
      else if (p.head === "fish") k.pair((s) => k.cone(0.06, 0.2, shade(color, 0.8), { at: [s * 0.18, -0.02, -0.05], rot: [0, 0, s * -1.2], seg: 5 }));
    } else if (p.head === "dragon") {
      k.capsule(0.15, 0.3, color, { at: [0, 0.02, 0.15], rot: [Math.PI / 2, 0, 0], scale: [1, 0.75, 1], seg: 10 });
      k.box([0.24, 0.05, 0.34], shade(color, 0.7), { at: [0, -0.08, 0.2], round: 0.02 });
      for (let i = 0; i < 3; i++) k.pair((s) => k.cone(0.03, 0.18, "#e8dcc0", { at: [s * (0.08 + i * 0.03), 0.12, -0.02 - i * 0.07], rot: [-1.0, 0, s * -0.4], seg: 6 }));
      k.pair((s) => k.sphere(0.022, "#e8d24a", { at: [s * 0.09, 0.07, 0.18], finish: "glow", seg: [6, 4] }));
    } else if (p.head === "maw") {
      k.torus(0.15, 0.06, shade(color, 1.1), { at: [0, 0, 0.06], seg: [8, 18] });
      for (let i = 0; i < 10; i++) k.cone(0.02, 0.08, "#f0ece0", { at: [Math.cos(i * 0.628) * 0.13, Math.sin(i * 0.628) * 0.13, 0.08], rot: [Math.PI / 2, 0, i * 0.628 + Math.PI / 2], seg: 4 });
      k.cyl(0.11, 0.02, "#2a0a0a", { at: [0, 0, 0.04], rot: [Math.PI / 2, 0, 0], seg: 14 });
    } else if (p.head === "fish") {
      k.blob(0.18, color, { smooth: true, rough: 0.1, seed: 3, squash: [0.8, 1, 1.3] });
      k.pair((s) => k.cone(0.06, 0.2, shade(color, 0.8), { at: [s * 0.18, -0.02, -0.05], rot: [0, 0, s * -1.2], seg: 5 }));
      k.pair((s) => k.sphere(0.03, "#e8d24a", { at: [s * 0.1, 0.06, 0.14], finish: "glow", seg: [6, 4] }));
    } else {
      k.capsule(0.08, 0.12, color, { at: [0, 0, 0.08], rot: [Math.PI / 2, 0, 0], scale: [1.1, 0.7, 1], seg: 10 });
      k.pair((s) => k.sphere(0.015, "#e8d24a", { at: [s * 0.05, 0.03, 0.12], finish: "glow", seg: [6, 4] }));
    }
  });
}

// A flyer hovering with its wings spread (a mynock flat as a ray); a porg sits on the ground
function flyer(k: Kit, p: Extract<Plan, { plan: "flyer" }>) {
  const y = p.perch ? 0.14 : 1.05;
  const c = p.color;
  const span = p.span;
  if (p.perch) {
    k.blob(0.13, c, { at: [0, y, 0], smooth: true, rough: 0.05, seed: 2, squash: [1, 1.1, 1] });
    k.blob(0.08, "#c96a3a", { at: [0, y - 0.04, 0.08], smooth: true, rough: 0.05, seed: 3, squash: [1, 0.9, 0.6] });
    k.pair((s) => k.sphere(0.035, "#15171b", { at: [s * 0.05, y + 0.06, 0.1], finish: "sheen", seg: [8, 6] }));
    k.cone(0.025, 0.04, "#e8a03a", { at: [0, y + 0.02, 0.13], rot: [Math.PI / 2, 0, 0], seg: 5 });
    k.pair((s) => k.sphere(0.07, shade(c, 0.85), { at: [s * 0.12, y, -0.02], scale: [0.3, 0.8, 1], seg: [8, 6] }));
    return;
  }
  const wing = new THREE.Shape();
  if (p.head === "manta") {
    wing.moveTo(0, 0.12);
    wing.quadraticCurveTo(span * 0.3, 0.1, span * 0.55, -0.1);
    wing.quadraticCurveTo(span * 0.3, -0.12, 0, -0.25);
  } else {
    wing.moveTo(0, 0.08);
    wing.quadraticCurveTo(span * 0.25, 0.2, span * 0.55, 0.05);
    wing.lineTo(span * 0.45, -0.08);
    wing.quadraticCurveTo(span * 0.35, -0.02, span * 0.3, -0.14);
    wing.quadraticCurveTo(span * 0.2, -0.06, span * 0.12, -0.16);
    wing.quadraticCurveTo(0.06, -0.08, 0, -0.12);
  }
  // The wings beat from the shoulders (the wings gait), the tail trails
  const sculpted = creatureParts();
  const wingPart = sculpted?.[p.head === "manta" ? "wing_manta" : p.head === "bird" ? "wing_bird" : "wing_bat"];
  const wingColor = shade(c, p.head === "bird" ? 1.15 : 0.85);
  const scaleBy = (span / 0.9) ** 0.5;
  if (wingPart && sculpted?.quad_body) {
    // (a feathered, ribbed or membraned wing, made for a span of 0.9; the body is the beast's barrel, small)
    k.pair((s) => k.limb(s > 0 ? LIMB.wingL : LIMB.wingR, [s * 0.05, y, 0], () => mould(k, wingPart, wingColor, wingColor, { at: [s * 0.05, y, 0], scale: [s * span / 0.9, 1, scaleBy], finish: "cloth" })));
    const g = 0.07 * scaleBy;
    mould(k, sculpted.quad_body, c, "#e8dcc0", { at: [0, y, 0], scale: [g / 0.3, g / 0.3, (0.2 + 2 * g) / 1.2] }, { 2: { color: c } });
  } else {
    k.pair((s) => k.limb(s > 0 ? LIMB.wingL : LIMB.wingR, [s * 0.05, y, 0], () => k.extrude(wing, 0.01, wingColor, { at: [s * 0.05, y, 0], rot: [-Math.PI / 2, 0, 0], scale: [s, 1, 1], finish: "cloth" })));
    k.capsule(0.07 * (span / 0.9) ** 0.5, 0.2, c, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: 10 });
  }
  k.limb(LIMB.tail, [0, y, -0.15], () => k.tube([[0, y, -0.15], [0, y - 0.02, -0.32], [0.03, y - 0.05, -0.5]], (t) => 0.025 * (1 - t * 0.7), c, { along: 6, around: 5 }));
  k.group([0, y + 0.02, 0.18], undefined, (span / 0.9) ** 0.5, () => {
    // (a bird has the bird's head and beak, a dragon a lizard's, a bat a cat's with its ears, small; a manta its own)
    const small = p.head === "bird" ? 0.67 : p.head === "dragon" ? 0.85 : p.head === "bat" ? 0.4 : 0;
    const piece = small ? sculpted?.[p.head === "bird" ? "bird" : p.head === "dragon" ? "lizard" : "cat"] : undefined;
    if (piece?.eyes) {
      mould(k, piece, c, "#e8dcc0", { scale: small });
      if (p.head === "bird" && sculpted?.beak) mould(k, sculpted.beak, "#e8a03a", "#e8a03a", { scale: small });
      if (p.head === "bat" && piece.ear && sculpted?.ear_cat) k.pair((s) => mould(k, sculpted.ear_cat, c, c, { at: [s * piece.ear![0] * small, piece.ear![1] * small, piece.ear![2] * small], rot: [-0.2, 0, s * -0.2], scale: small * 1.3 }));
      if (p.head === "dragon") k.pair((s) => k.cone(0.015, 0.08, "#e8dcc0", { at: [s * 0.04, 0.05, -0.02], rot: [-1, 0, 0], seg: 4 }));
      const [ex, ey, ez, er] = piece.eyes;
      k.pair((s) => k.sphere(er * small, "#15171b", { at: [s * ex * small, ey * small, ez * small], finish: "sheen", seg: [6, 4] }));
      return;
    }
    if (p.head === "bird") {
      k.sphere(0.06, c, { seg: [10, 8] });
      k.cone(0.025, 0.08, "#e8a03a", { at: [0, -0.01, 0.07], rot: [Math.PI / 2, 0, 0], seg: 5 });
    } else if (p.head === "dragon") {
      k.capsule(0.06, 0.14, c, { at: [0, 0, 0.06], rot: [Math.PI / 2, 0, 0], seg: 8 });
      k.pair((s) => k.cone(0.015, 0.08, "#e8dcc0", { at: [s * 0.04, 0.05, -0.02], rot: [-1, 0, 0], seg: 4 }));
    } else if (p.head === "manta") {
      k.sphere(0.06, c, { scale: [1.2, 0.6, 1], seg: [10, 8] });
      k.cyl(0.03, 0.02, "#2a0a0a", { at: [0, -0.01, 0.055], rot: [Math.PI / 2, 0, 0], seg: 10 });
    } else {
      k.sphere(0.06, c, { seg: [10, 8] });
      k.pair((s) => k.cone(0.025, 0.07, c, { at: [s * 0.04, 0.06, 0], seg: 4 }));
    }
    k.pair((s) => k.sphere(0.012, p.head === "manta" ? "#e8d24a" : "#15171b", { at: [s * 0.03, 0.02, 0.05], finish: p.head === "manta" ? "glow" : "sheen", seg: [6, 4] }));
  });
}

// An insect or spider on jointed legs; the acklay rears up on scythed forelimbs
function bug(k: Kit, p: Extract<Plan, { plan: "bug" }>) {
  const c = p.color;
  const y = p.h;
  // (a ringed thorax and abdomen, a head, and legs in two jointed pieces, from creature.glb; the blobs and tubes until it is in)
  const beasts = creatureParts();
  const sc = beasts?.bug_thorax && beasts.bug_abdomen && beasts.bug_head && beasts.bug_leg_a && beasts.bug_leg_b ? beasts : undefined;
  // (a leg in two jointed pieces: the upper in the limb being drawn, the lower from the knee on `lower`)
  const leg = (lower: number, from: V3, knee: V3, foot: V3, hide: string, bulk = 1) => {
    sculpt(k, sc!.bug_leg_a.part, { 0: { color: hide } }, (g) => fitLimb(g, { from, to: knee, nominal: 0.25, bulk }));
    k.limb(lower, knee, () => sculpt(k, sc!.bug_leg_b.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: knee, to: foot, nominal: 0.35, bulk })));
  };
  if (sc) {
    mould(k, sc.bug_thorax, c, "#e8dcc0", { at: [0, y, -0.05] });
    mould(k, sc.bug_abdomen, shade(c, 0.85), "#e8dcc0", { at: [0, y + 0.02, -0.3] });
  } else {
    k.blob(0.16, c, { at: [0, y, -0.05], smooth: true, rough: 0.08, seed: 1, squash: [1, 0.8, 1.3], finish: "sheen" });
    k.blob(0.2, shade(c, 0.85), { at: [0, y + 0.02, -0.3], smooth: true, rough: 0.1, seed: 2, squash: [1, 0.9, 1.3], finish: "sheen" });
  }
  const legs = p.legs - (p.mantis ? 2 : 0);
  // The legs in threes (the hexa gait): the first pair, the last, and those between. The acklay's four are a quadruped's (the quad gait: the
  // fore pair and the hind pair, spread along the body, each knee bending as the leg swings through)
  for (let i = 0; i < legs / 2; i++) {
    const z = p.mantis ? (i === 0 ? 0.14 : -0.3) : 0.05 - i * 0.12;
    const [right, left] = i === 0 ? [LIMB.legR, LIMB.legL] : i === legs / 2 - 1 ? [LIMB.hindR, LIMB.hindL] : [LIMB.midR, LIMB.midL];
    k.pair((s) => {
      const limb = s > 0 ? left : right;
      const from: V3 = [s * 0.1, y, z];
      const knee: V3 = [s * (0.3 + y * 0.3), y + 0.12, z + 0.04];
      const foot: V3 = [s * (0.42 + y * 0.2), 0.02, z + 0.08];
      k.limb(limb, from, () => {
        if (sc) return leg(SHIN_OF[limb], from, knee, foot, shade(c, 0.8));
        k.tube([from, knee], 0.02, shade(c, 0.8), { along: 4, around: 5, finish: "sheen" });
        k.limb(SHIN_OF[limb], knee, () => k.tube([knee, foot], 0.02, shade(c, 0.8), { along: 4, around: 5, finish: "sheen" }));
      });
    });
  }
  const headAt: V3 = p.mantis ? [0, y + 0.4, 0.2] : [0, y, 0.15];
  if (p.mantis) {
    k.tube([[0, y + 0.05, 0.05], [0, y + 0.25, 0.12], headAt], 0.07, c, { along: 6, around: 7, finish: "sheen" });
    k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.08, y + 0.3, 0.15], () => {
      if (sc) leg(s > 0 ? LIMB.foreL : LIMB.foreR, [s * 0.08, y + 0.3, 0.15], [s * 0.18, y + 0.55, 0.25], [s * 0.2, y + 0.2, 0.45], c, 1.6);
      else k.tube([[s * 0.08, y + 0.3, 0.15], [s * 0.18, y + 0.55, 0.25], [s * 0.2, y + 0.2, 0.45]], 0.03, c, { along: 8, around: 6, finish: "sheen" });
      k.cone(0.03, 0.3, "#e8dcc0", { at: [s * 0.2, y + 0.08, 0.5], rot: [Math.PI - 0.4, 0, 0], seg: 5 });
    }));
  }
  k.group(headAt, undefined, undefined, () => {
    if (sc) mould(k, sc.bug_head, c, "#e8dcc0");
    else k.sphere(0.08, c, { scale: [1.1, 0.9, 1.1], seg: [10, 8], finish: "sheen" });
    for (let i = 0; i < (p.legs === 8 ? 6 : 2); i++) k.sphere(0.014, C.red, { at: [(i % 2 ? 1 : -1) * (0.025 + Math.floor(i / 2) * 0.02), 0.03 + Math.floor(i / 2) * 0.015, 0.07], finish: "glow", seg: [6, 4] });
    k.pair((s) => k.cone(0.012, 0.06, "#2a2a2e", { at: [s * 0.03, -0.04, 0.08], rot: [Math.PI / 2 + 0.6, 0, 0], seg: 4 }));
  });
}

// A body of tentacles: a dianoga with its eye on a stalk, a rathtar's ring of teeth, a sarlacc's pit
function tentacles(k: Kit, p: Extract<Plan, { plan: "tentacles" }>) {
  const c = p.color;
  if (p.ground) {
    k.torus(0.42, 0.12, "#c9a87a", { at: [0, 0.04, 0], rot: [Math.PI / 2, 0, 0], seg: [8, 24] });
    k.cyl(0.36, 0.02, "#3a1a1a", { at: [0, 0.02, 0], seg: 20 });
    k.cone(0.12, 0.3, "#d98a8a", { at: [0, 0.18, 0], seg: 10 });
  } else k.blob(0.24, c, { at: [0, 0.32, 0], smooth: true, rough: 0.2, seed: 4, squash: [1, 0.85, 1] });
  for (let i = 0; i < p.count; i++) {
    const a = (i / p.count) * Math.PI * 2;
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    const base = p.ground ? 0.1 : 0.22;
    k.tube([[sx * 0.18, base, sz * 0.18], [sx * 0.38, base + 0.12, sz * 0.38], [sx * 0.52, base - 0.05, sz * 0.5], [sx * 0.62 + sz * 0.1, 0.05, sz * 0.62 - sx * 0.1]], (t) => 0.05 * (1 - t * 0.8), shade(c, i % 2 ? 0.9 : 1.05), { along: 12, around: 6 });
  }
  if (p.eye) {
    k.tube([[0, 0.5, 0], [0.05, 0.75, 0.05], [0.02, 0.95, 0.1]], 0.025, c, { along: 8, around: 6 });
    k.sphere(0.06, "#f0ece0", { at: [0.02, 0.98, 0.12], seg: [10, 8] });
    k.sphere(0.03, "#e84a3a", { at: [0.02, 0.98, 0.17], finish: "glow", seg: [8, 6] });
  }
  if (p.maw && !p.ground) {
    k.torus(0.12, 0.03, "#6a1a1a", { at: [0, 0.4, 0.2], rot: [-0.3, 0, 0], seg: [6, 16] });
    for (let i = 0; i < 8; i++) k.cone(0.014, 0.06, "#f0ece0", { at: [Math.cos(i * 0.785) * 0.11, 0.4 + Math.sin(i * 0.785) * 0.1, 0.22], rot: [Math.PI / 2, 0, i * 0.785 + Math.PI / 2], seg: 4 });
  }
}

// Small things of the wild: rats, frogs, lizards, hares, a kowakian, a fat mott, a crawling bug
function critter(k: Kit, p: Extract<Plan, { plan: "critter" }>, seed: number) {
  const c = p.color;
  const eye = (at: V3, r = 0.02) => k.sphere(r, "#15171b", { at, finish: "sheen", seg: [6, 4] });
  const beasts = creatureParts();
  // A small beast from sculpted parts: the barrel (its girth and length), the head (its size, its place and tilt) with its eyes, and its ears
  const small = (girth: number, len: number, at: V3, head: string, size: number, headAt: V3, ear?: { name: string; scale: number; rot: V3 }, beak?: string) => {
    const piece = beasts?.[head];
    if (!beasts?.quad_body || !piece?.eyes) return false;
    mould(k, beasts.quad_body, c, "#e8dcc0", { at, scale: [girth / 0.3, girth / 0.3, (len + 2 * girth) / 1.2] }, { 2: { color: c } });
    k.group(headAt, undefined, size, () => {
      mould(k, piece, c);
      if (beak && beasts[beak]) mould(k, beasts[beak], "#e8a03a", "#e8a03a");
      if (ear && piece.ear && beasts[ear.name]) k.pair((s) => mould(k, beasts[ear.name], c, c, { at: [s * piece.ear![0], piece.ear![1], piece.ear![2]], rot: [ear.rot[0], 0, s * ear.rot[2]], scale: ear.scale }));
      const [ex, ey, ez, er] = piece.eyes!;
      k.pair((s) => k.sphere(er, "#15171b", { at: [s * ex, ey, ez], finish: "sheen", seg: [6, 4] }));
    });
    return true;
  };
  switch (p.kind) {
    case "rat":
      if (small(0.11, 0.12, [0, 0.14, 0], "dog", 0.4, [0, 0.16, 0.2], { name: "ear_round", scale: 0.45, rot: [-0.1, 0, -0.5] })) k.tube([[0, 0.12, -0.18], [0.05, 0.08, -0.35], [0.12, 0.03, -0.5]], 0.012, "#c9a0a0", { along: 6, around: 4 });
      else {
        k.blob(0.13, c, { at: [0, 0.14, 0], smooth: true, rough: 0.1, seed, squash: [0.9, 0.85, 1.5] });
        k.cone(0.07, 0.16, c, { at: [0, 0.14, 0.24], rot: [Math.PI / 2, 0, 0], seg: 8 });
        k.pair((s) => k.sphere(0.04, shade(c, 1.2), { at: [s * 0.06, 0.22, 0.14], scale: [0.4, 1, 0.8], seg: [8, 6] }));
        k.tube([[0, 0.12, -0.18], [0.05, 0.08, -0.35], [0.12, 0.03, -0.5]], 0.012, "#c9a0a0", { along: 6, around: 4 });
        k.pair((s) => eye([s * 0.04, 0.17, 0.2]));
      }
      k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.06, 0.08, 0.08], () => k.tube([[s * 0.06, 0.08, 0.08], [s * 0.07, 0.02, 0.1]], 0.014, c, { along: 2, around: 4 })));
      k.pair((s) => k.limb(s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.06, 0.08, -0.1], () => k.tube([[s * 0.06, 0.08, -0.1], [s * 0.07, 0.02, -0.08]], 0.016, c, { along: 2, around: 4 })));
      return;
    case "frog":
      k.blob(0.18, c, { at: [0, 0.15, 0], smooth: true, rough: 0.12, seed, squash: [1.1, 0.75, 1] });
      k.pair((s) => k.sphere(0.05, "#d9c04a", { at: [s * 0.08, 0.27, 0.1], finish: "sheen", seg: [8, 6] }));
      k.pair((s) => k.tube([[s * 0.12, 0.1, -0.06], [s * 0.22, 0.1, -0.02], [s * 0.2, 0.02, 0.06]], 0.035, c, { along: 6, around: 5 }));
      return;
    case "lizard": {
      // (the legs sprawl out from the flank, each ending in a fan of toes; they step in diagonal pairs, the spine bends and the tail lashes: gait "crawl")
      const lizardTail = () => k.tube([[0, 0.07, -0.12], [k.animated ? 0 : 0.06, 0.05, -0.3], [0, 0.03, -0.48]], (t) => 0.04 * (1 - t * 0.85), c, { along: 12, around: 5 });
      const lizardLegs = () => {
        for (const z of [0.08, -0.08]) k.pair((s) => k.limb(z > 0 ? (s > 0 ? LIMB.legL : LIMB.legR) : s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.05, 0.07, z], () => {
          const foot: V3 = [s * 0.12, 0.012, z + 0.04];
          k.tube([[s * 0.05, 0.07, z], [s * 0.11, 0.05, z + 0.01], foot], 0.015, c, { along: 4, around: 4 });
          for (const a of [-0.55, 0, 0.55]) k.cone(0.007, 0.045, shade(c, 0.7), { at: [foot[0] + (Math.sin(a) + s * 0.4) * 0.02, 0.012, foot[2] + Math.cos(a) * 0.02], rot: [Math.PI / 2, 0, -a - s * 0.4], seg: 4 });
        }));
      };
      if (small(0.06, 0.2, [0, 0.08, 0], "lizard", 0.5, [0, 0.09, 0.2])) {
        lizardTail();
        lizardLegs();
        return;
      }
      k.capsule(0.06, 0.24, c, { at: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0], seg: 8 });
      lizardTail();
      k.capsule(0.045, 0.06, c, { at: [0, 0.09, 0.2], rot: [Math.PI / 2, 0, 0], seg: 8 });
      lizardLegs();
      k.pair((s) => eye([s * 0.03, 0.12, 0.23], 0.012));
      return;
    }
    case "rabbit":
      if (small(0.1, 0.1, [0, 0.14, 0], "cat", 0.42, [0, 0.24, 0.12], { name: "ear_long", scale: 0.8, rot: [-0.1, 0, -0.2] })) return;
      k.blob(0.12, c, { at: [0, 0.14, 0], smooth: true, rough: 0.08, seed, squash: [0.9, 1, 1.3] });
      k.sphere(0.07, c, { at: [0, 0.24, 0.12], seg: [10, 8] });
      k.pair((s) => k.capsule(0.022, 0.14, c, { at: [s * 0.03, 0.38, 0.1], rot: [-0.2, 0, s * -0.2], seg: 6 }));
      k.pair((s) => eye([s * 0.035, 0.26, 0.17], 0.014));
      return;
    case "monkey":
      // (a monkey-lizard: arms that swing, a spine and a long tail that lash with each step; the tail trails and its tip lifts)
      k.blob(0.1, c, { at: [0, 0.3, 0], smooth: true, rough: 0.1, seed, squash: [1, 1.3, 0.9] });
      k.sphere(0.08, c, { at: [0, 0.46, 0.02], seg: [10, 8] });
      k.pair((s) => k.capsule(0.02, 0.14, c, { at: [s * 0.1, 0.52, 0], rot: [0, 0, s * -0.9], seg: 6 }));
      k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.06, 0.24, 0], () => k.tube([[s * 0.06, 0.24, 0], [s * 0.08, 0.12, 0.04], [s * 0.06, 0.02, 0]], 0.02, c, { along: 4, around: 4 })));
      k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.09, 0.38, 0.02], () => {
        k.tube([[s * 0.09, 0.38, 0.02], [s * 0.13, 0.28, 0.05], [s * 0.11, 0.2, 0.1]], 0.016, c, { along: 4, around: 4 });
        k.sphere(0.02, shade(c, 0.8), { at: [s * 0.11, 0.19, 0.11], seg: [6, 4] });
      }));
      k.tube([[0, 0.25, -0.08], [0, 0.2, -0.3], [0, 0.15, -0.5], [0, k.animated ? 0.2 : 0.3, -0.68]], (t) => 0.024 * (1 - t * 0.7), c, { along: 14, around: 5 });
      k.pair((s) => eye([s * 0.03, 0.48, 0.08], 0.014));
      return;
    case "bird":
      if (small(0.12, 0.1, [0, 0.2, 0], "bird", 0.6, [0, 0.3, 0.12], undefined, "beak")) {
        k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.04, 0.12, 0], () => k.cyl(0.01, 0.12, "#e8a03a", { at: [s * 0.04, 0.06, 0], seg: 4 })));
        return;
      }
      k.blob(0.13, c, { at: [0, 0.2, 0], smooth: true, rough: 0.06, seed, squash: [1, 0.9, 1.2] });
      k.sphere(0.06, c, { at: [0, 0.3, 0.12], seg: [10, 8] });
      k.cone(0.02, 0.06, "#e8a03a", { at: [0, 0.29, 0.19], rot: [Math.PI / 2, 0, 0], seg: 5 });
      k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.04, 0.12, 0], () => k.cyl(0.01, 0.12, "#e8a03a", { at: [s * 0.04, 0.06, 0], seg: 4 })));
      return;
    case "hippo":
      if (small(0.24, 0.3, [0, 0.24, 0], "blunt", 0.55, [0, 0.26, 0.4])) {
        for (const z of [0.18, -0.18]) k.pair((s) => k.limb(z > 0 ? (s > 0 ? LIMB.legL : LIMB.legR) : s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.14, 0.12, z], () => k.cyl(0.05, 0.12, shade(c, 0.9), { at: [s * 0.14, 0.06, z], seg: 8 })));
        return;
      }
      k.blob(0.24, c, { at: [0, 0.24, 0], smooth: true, rough: 0.08, seed, squash: [1, 0.85, 1.35] });
      k.box([0.24, 0.16, 0.18], shade(c, 1.1), { at: [0, 0.22, 0.32], round: 0.07 });
      for (const z of [0.18, -0.18]) k.pair((s) => k.limb(z > 0 ? (s > 0 ? LIMB.legL : LIMB.legR) : s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.14, 0.12, z], () => k.cyl(0.05, 0.12, shade(c, 0.9), { at: [s * 0.14, 0.06, z], seg: 8 })));
      k.pair((s) => eye([s * 0.08, 0.32, 0.3], 0.018));
      return;
    case "bug":
      k.blob(0.1, c, { at: [0, 0.08, 0], smooth: true, rough: 0.1, seed, squash: [1, 0.6, 1.3], finish: "sheen" });
      for (let i = 0; i < 3; i++) k.pair((s) => k.limb([[LIMB.legR, LIMB.legL], [LIMB.midR, LIMB.midL], [LIMB.hindR, LIMB.hindL]][i][s > 0 ? 1 : 0], [s * 0.05, 0.07, 0.05 - i * 0.05], () => k.tube([[s * 0.05, 0.07, 0.05 - i * 0.05], [s * 0.12, 0.08, 0.06 - i * 0.05], [s * 0.15, 0.01, 0.07 - i * 0.05]], 0.01, shade(c, 0.7), { along: 3, around: 4 })));
      k.pair((s) => k.sphere(0.014, C.red, { at: [s * 0.03, 0.1, 0.12], finish: "glow", seg: [6, 4] }));
      return;
  }
}

// A hutt's arms (2026-11-04, the user: "the Hutt [has no] hands"): short and thick from the shoulders, the forearms bent forward to rest on the belly
// in hands with a broad palm, four stubby fingers and a thumb (hutt_upper and hutt_fore of creature.glb, fitted shoulder to elbow to wrist; a tube, a
// fist and three fingers until it is in). The arms hang from their own joints, the forearms from the arms (interiors/limbs.ts glide).
function hutt_arms(k: Kit, c: string) {
  const parts = creatureParts();
  const upper = parts?.hutt_upper;
  const fore = parts?.hutt_fore;
  k.pair((s) => {
    const shoulder: V3 = [s * 0.4, 0.58, 0.12];
    const elbow: V3 = [s * 0.5, 0.42, 0.2];
    const wrist: V3 = [s * 0.34, 0.47, 0.4];
    k.limb(s > 0 ? LIMB.armL : LIMB.armR, shoulder, () => {
      if (upper && fore) sculpt(k, upper.part, { 0: { color: c } }, (g) => fitLimb(g, { from: shoulder, to: elbow, nominal: 0.2, bulk: 1, side: s > 0 ? -1 : 1 }));
      else k.tube([shoulder, elbow], 0.06, c, { along: 4, around: 6 });
      k.limb(s > 0 ? LIMB.foreL : LIMB.foreR, elbow, () => {
        if (upper && fore) {
          sculpt(k, fore.part, { 0: { color: c } }, (g) => fitLimb(g, { from: elbow, to: wrist, nominal: 0.2, bulk: 1, side: s > 0 ? -1 : 1 }));
          return;
        }
        k.tube([elbow, wrist], (t) => 0.055 - t * 0.012, c, { along: 4, around: 6 });
        k.sphere(0.06, shade(c, 1.05), { at: [wrist[0] - s * 0.04, wrist[1] + 0.02, wrist[2] + 0.07], scale: [1.2, 0.7, 1], seg: [8, 6] });
        for (let i = -1; i <= 1; i++) k.cone(0.016, 0.07, shade(c, 1.05), { at: [wrist[0] - s * 0.04 + i * 0.035, wrist[1] - 0.02, wrist[2] + 0.14], rot: [Math.PI / 2 + 0.3, 0, 0], seg: 5 });
      });
    });
  });
}

// A slug: a hutt sits up with its arms folded on its belly; others crawl
function slug(k: Kit, p: Extract<Plan, { plan: "slug" }>) {
  const c = p.color;
  const hutt = p.hutt ? creatureParts()?.hutt : undefined;
  if (hutt) {
    // (a sculpted body from the tail's tip to the brow, with the folds, the jowls and the wide mouth: creature.glb)
    mould(k, hutt, c);
    const [ex, ey, ez, er] = hutt.eyes ?? [0.1, 0.98, 0.28, 0.035];
    k.pair((s) => k.sphere(er, "#f0a03c", { at: [s * ex, ey, ez], finish: "glow", seg: [8, 6] }));
    hutt_arms(k, c);
    return;
  }
  if (p.hutt) {
    k.lathe([[0.42, 0], [0.48, 0.1], [0.46, 0.32], [0.38, 0.55], [0.26, 0.72], [0.18, 0.8], [0, 0.82]], c, { at: [0, 0, -0.08], seg: 18, scale: [1, 1, 1.15] });
    k.tube([[0, 0.12, -0.5], [0.12, 0.06, -0.85], [0.3, 0.04, -1.05], [0.42, 0.04, -1.08]], (t) => 0.3 * (1 - t * 0.85), c, { along: 12, around: 9 });
    k.blob(0.26, shade(c, 1.12), { at: [0, 0.9, 0.06], smooth: true, rough: 0.05, seed: 2, squash: [1.25, 0.9, 1.05] });
    k.box([0.32, 0.03, 0.04], "#3a2a1a", { at: [0, 0.82, 0.3], round: 0.012 });
    k.pair((s) => k.sphere(0.035, "#f0a03c", { at: [s * 0.1, 0.98, 0.28], finish: "glow", seg: [8, 6] }));
    hutt_arms(k, c);
    k.lathe([[0.36, 0.3], [0.4, 0.42], [0.3, 0.56]], shade(c, 1.2), { at: [0, 0, 0.05], seg: 16, start: -Math.PI / 2 + 0.5, arc: Math.PI - 1.0 });
    return;
  }
  k.tube([[0, 0.12, 0.35], [0.05, 0.13, 0.1], [-0.04, 0.12, -0.15], [0, 0.08, -0.4]], (t) => 0.14 * (1 - t * 0.6), c, { along: 12, around: 9 });
  k.pair((s) => {
    k.tube([[s * 0.04, 0.2, 0.36], [s * 0.07, 0.32, 0.42]], 0.012, c, { along: 2, around: 4 });
    k.sphere(0.022, "#15171b", { at: [s * 0.07, 0.34, 0.43], seg: [6, 4] });
  });
}

// A ghost of the dark side: a robed shape, translucent, lit from within
function spirit(k: Kit, p: Extract<Plan, { plan: "spirit" }>) {
  k.lathe([[0.02, 0.15], [0.26, 0.2], [0.22, 0.5], [0.18, 0.85], [0.08, 0.98], [0, 1.0]], p.color, { seg: 16, finish: "haze" });
  k.sphere(0.12, p.color, { at: [0, 1.08, 0], finish: "haze", seg: [12, 10] });
  k.sphere(0.07, mix(p.color, "#ffffff", 0.6), { at: [0, 0.7, 0], finish: "glow", seg: [10, 8] });
  k.pair((s) => k.sphere(0.02, "#ffffff", { at: [s * 0.04, 1.1, 0.1], finish: "glow", seg: [6, 4] }));
}

// Plants that fight: a walking tree, a thorn bush, a tangle of vines, a snapping flytrap
function plant(k: Kit, p: Extract<Plan, { plan: "plant" }>, seed: number) {
  const c = p.color;
  if (p.kind === "tree") {
    k.tube([[0, 0, 0], [0.05, 0.6, 0.02], [0, 1.2, -0.02]], (t) => 0.16 * (1 - t * 0.5), "#5f3f28", { along: 8, around: 8 });
    k.pair((s) => k.tube([[0, 0.9, 0], [s * 0.3, 1.1, 0.1], [s * 0.45, 0.95, 0.25]], (t) => 0.06 * (1 - t * 0.6), "#5f3f28", { along: 6, around: 6 }));
    k.blob(0.42, c, { at: [0, 1.45, 0], smooth: true, rough: 0.3, seed, squash: [1.2, 0.8, 1.1] });
    k.pair((s) => k.sphere(0.03, "#e8d24a", { at: [s * 0.05, 0.95, 0.12], finish: "glow", seg: [6, 4] }));
    return;
  }
  if (p.kind === "shrub") {
    k.blob(0.3, c, { at: [0, 0.25, 0], smooth: true, rough: 0.35, seed, squash: [1.2, 0.85, 1.2] });
    for (let i = 0; i < 8; i++) k.cone(0.02, 0.1, "#d9d2c0", { at: [Math.sin(i) * 0.3, 0.25 + Math.cos(i * 1.3) * 0.15, Math.cos(i) * 0.3], rot: [Math.cos(i) * 1.2, 0, -Math.sin(i) * 1.2], seg: 4 });
    return;
  }
  if (p.kind === "vines") {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      k.tube([[0, 0, 0], [Math.sin(a) * 0.2, 0.3, Math.cos(a) * 0.2], [Math.sin(a + 0.8) * 0.35, 0.55, Math.cos(a + 0.8) * 0.3], [Math.sin(a + 1.6) * 0.2, 0.85, Math.cos(a + 1.6) * 0.2]], (t) => 0.04 * (1 - t * 0.7), shade(c, 0.9 + (i % 3) * 0.08), { along: 12, around: 5 });
    }
    return;
  }
  k.tube([[0, 0, 0], [0.05, 0.3, 0], [0, 0.55, 0.05]], 0.04, "#4a6a2a", { along: 6, around: 6 });
  for (const s of [1, -1]) {
    k.sphere(0.16, c, { at: [0, 0.65, 0.08], rot: [s * 0.5 - Math.PI / 2, 0, 0], theta: [0, Math.PI / 2], seg: [12, 6], finish: "cloth" });
  }
  for (let i = 0; i < 8; i++) k.cone(0.012, 0.06, "#f0ece0", { at: [Math.cos(i * 0.4 - 1.4) * 0.15, 0.65, 0.08 + Math.sin(i * 0.4 - 1.4) * 0.15 + 0.02], seg: 4 });
  k.pair((s) => k.blob(0.1, c, { at: [s * 0.15, 0.05, 0.05], smooth: true, squash: [1.5, 0.3, 1], seed: s + 3 }));
}

// ---------------------------------------------------------------------------------------------
// War machines with stat blocks of their own: walkers, tanks, turrets
// ---------------------------------------------------------------------------------------------

export function constructKind(name: string): string | undefined {
  const n = name.toLowerCase();
  if (/at-st/.test(n)) return "atst";
  if (/at-rt/.test(n)) return "atrt";
  if (/at-at/.test(n)) return "atat";
  if (/at-te/.test(n)) return "atte";
  if (/\baat\b|armored assault tank/.test(n)) return "aat";
  if (/tx-225|occupier|tank/.test(n)) return "tank";
  if (/p-tower/.test(n)) return "ptower";
  if (/df\.9/.test(n)) return "df9";
  if (/sonic cannon/.test(n)) return "sonic";
  if (/sentry gun/.test(n)) return "sentry";
  if (/turret/.test(n)) return "turret";
  if (/speeder bike|74-z/.test(n)) return "bike";
  if (/brain walker/.test(n)) return "brain";
  // (the hailfire, vulture and hyena droids are droids: buildDroid)
  return undefined;
}

// How big each war machine is, in metres (2026-11-04; the user: "you missed the AAT, AT-AT, AT-ST and others"): the stat block's own text where it states
// a size (the AT-AT "stands 22.5 meters tall", the AT-RT "3.2 meters tall", the Occupier "7.30 meters long and 1.82 meters tall", the P-Tower's dish
// "2.8 meter high"), else the Star Wars databank (the AT-ST 9.04 m, the AT-TE 22.02 m long, the AAT 9.19 m long, the 74-Z 3.2 m). `len`: what is measured
// is its length (a tank is long and low), else its height
export const MACHINE_METRES: Record<string, { h?: number; len?: number }> = {
  atst: { h: 9.04 }, atrt: { h: 3.2 }, atat: { h: 22.5 }, atte: { len: 22.02 }, aat: { len: 9.19 }, tank: { len: 7.3 }, ptower: { h: 3.4 }, df9: { h: 5 }, sonic: { h: 2.6 },
  sentry: { h: 1.3 }, turret: { h: 1 }, bike: { len: 3.2 }, brain: { h: 1.1 },
};
// (the AT-ST's and AT-RT's knees are behind: birdwalk; the AT-AT puts one foot down at a time: walker)
const MACHINE_GAIT: Record<string, Gait> = { atst: "birdwalk", atrt: "birdwalk", atat: "walker", atte: "hexa", brain: "quad" };
// How big a built model is: its height and its length (the box round it), measured once
const BOX = new Map<string, { h: number; len: number }>();
function builtOf(key: string, build: (k: Kit) => void): { h: number; len: number } {
  let m = BOX.get(key);
  if (!m) {
    const k = new Kit();
    k.animated = true;
    build(k);
    const b = new THREE.Box3();
    for (const p of k.parts) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox!); }
    m = { h: b.max.y, len: b.max.z - b.min.z };
    BOX.set(key, m);
  }
  return m;
}
// The scale a war machine is drawn at, and how high it stands then (units)
export function machineFit(machine: string, name: string): { scale: number; h: number } {
  const built = builtOf(`con:${machine}`, (k) => buildConstruct(k, machine));
  const dims = machine === "turret" && /hidden/i.test(name) ? { h: 0.7 } : MACHINE_METRES[machine] ?? { h: 1.5 };
  const scale = dims.len ? (dims.len * UNITS_PER_M) / built.len : (dims.h! * UNITS_PER_M) / built.h;
  return { scale, h: built.h * scale };
}

function buildConstruct(k: Kit, kind: string) {
  const grey = "#8a8f96";
  const dark = "#4a4f56";
  const steel = "#2b2f36";
  const glass = "#1b2a38";
  const gun = (at: V3, len: number, r = 0.02) => k.cyl(r, len, "#15171b", { at, rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" });
  switch (kind) {
    case "atst": {
      // The chicken walker: a boxy cab with a sloped, windowed face on two long bird legs, the knee behind, a three-toed foot, twin chin guns
      // and a cheek cannon on each side
      k.pair((s) => kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.16, 0.66, 0.02], [s * 0.19, 0.38, -0.2], [s * 0.2, 0.04, 0.04], 0.032, dark, { along: 5, around: 7, finish: "sheen" }, () => {
        k.box([0.14, 0.035, 0.2], dark, { at: [s * 0.2, 0.02, 0.08], round: 0.012, finish: "sheen" });
        k.box([0.05, 0.03, 0.1], dark, { at: [s * 0.2, 0.03, -0.06], round: 0.01, finish: "sheen" });
      }));
      k.box([0.42, 0.07, 0.2], steel, { at: [0, 0.68, 0], round: 0.02, finish: "sheen" });
      k.box([0.4, 0.26, 0.44], grey, { at: [0, 0.84, 0], round: 0.06, finish: "sheen" });
      k.box([0.34, 0.2, 0.1], grey, { at: [0, 0.82, 0.25], rot: [-0.5, 0, 0], round: 0.04, finish: "sheen" });
      k.box([0.26, 0.07, 0.02], glass, { at: [0, 0.86, 0.3], rot: [-0.5, 0, 0], finish: "glass" });
      k.box([0.22, 0.04, 0.24], dark, { at: [0, 0.98, -0.04], round: 0.015, finish: "sheen" });
      k.pair((s) => {
        gun([s * 0.08, 0.7, 0.34], 0.28);
        k.box([0.07, 0.09, 0.2], dark, { at: [s * 0.25, 0.8, 0.18], round: 0.02, finish: "sheen" });
        gun([s * 0.25, 0.8, 0.38], 0.24, 0.014);
      });
      return;
    }
    case "atrt": {
      // A one-man walker: two thin legs bent behind, a small open cab with its trooper standing in it, a repeating cannon and a mortar tube
      k.pair((s) => kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.1, 0.6, 0], [s * 0.12, 0.32, -0.15], [s * 0.1, 0.04, 0.05], 0.026, grey, { along: 5, around: 6, finish: "sheen" }, () => k.box([0.08, 0.03, 0.16], dark, { at: [s * 0.1, 0.02, 0.07], round: 0.01, finish: "sheen" })));
      k.box([0.26, 0.1, 0.24], dark, { at: [0, 0.62, 0], round: 0.03, finish: "sheen" });
      k.box([0.22, 0.2, 0.26], grey, { at: [0, 0.72, -0.02], round: 0.04, finish: "sheen" });
      k.group([0, 0.55, 0.02], undefined, 0.42, () => buildHumanoid(k, lookOf(), outfitOf("trooper"), HUMAN_TONES[1], "", ""));
      gun([0.08, 0.7, 0.24], 0.3, 0.016);
      k.cyl(0.02, 0.16, dark, { at: [-0.08, 0.76, 0.12], rot: [Math.PI / 2 - 0.5, 0, 0], seg: 8 });
      k.rod([-0.08, 0.82, -0.1], [-0.08, 1.06, -0.12], 0.006, dark, { finish: "sheen" });
      return;
    }
    case "atat": {
      // The imperial walker: a long boxed body on four elephantine legs (the knee ahead, a round foot), the neck reaching forward from the front
      // and a wedge head with its twin chin cannons. The head nods
      for (const z of [0.2, -0.2]) {
        k.pair((s) => {
          const limb = z > 0 ? (s > 0 ? LIMB.legL : LIMB.legR) : s > 0 ? LIMB.hindL : LIMB.hindR;
          kneed(k, limb, [s * 0.18, WALKER.hip, z], [s * 0.2, WALKER.knee, z + WALKER.kneeForward], [s * 0.2, WALKER.foot, z], (t) => 0.058 - t * 0.012, grey, { along: 6, around: 8, finish: "sheen" }, () => {
            // (a rounded pad: it does not dig its edge in as the leg tilts)
            k.sphere(0.085, dark, { at: [s * 0.2, 0.04, z + 0.01], scale: [1, 0.47, 1.15], seg: [10, 6], finish: "sheen" });
          });
        });
      }
      k.box([0.42, 0.24, 0.62], grey, { at: [0, 0.8, 0], round: 0.04, finish: "sheen" });
      k.box([0.36, 0.05, 0.54], dark, { at: [0, 0.65, 0], round: 0.02, finish: "sheen" });
      for (let i = 0; i < 3; i++) k.box([0.3, 0.03, 0.1], dark, { at: [0, 0.93, -0.18 + i * 0.18], round: 0.01, finish: "sheen" });
      k.box([0.46, 0.08, 0.2], steel, { at: [0, 0.72, 0.2], round: 0.02, finish: "sheen" });
      k.limb(LIMB.head, [0, 0.82, 0.3], () => {
        k.tube([[0, 0.82, 0.3], [0, 0.85, 0.42], [0, 0.8, 0.52]], 0.055, dark, { along: 5, around: 8, finish: "sheen" });
        k.box([0.2, 0.16, 0.26], grey, { at: [0, 0.78, 0.6], round: 0.05, finish: "sheen" });
        k.box([0.16, 0.09, 0.08], grey, { at: [0, 0.76, 0.74], rot: [-0.4, 0, 0], round: 0.03, finish: "sheen" });
        k.pair((s) => { k.box([0.05, 0.025, 0.02], glass, { at: [s * 0.06, 0.8, 0.73], finish: "glass" }); gun([s * 0.07, 0.69, 0.72], 0.2, 0.016); });
      });
      return;
    }
    case "atte": {
      // A low six-legged troop carrier: a long flat hull with its cab at the front, the mass-driver cannon on top, and three legs on a side that
      // bow out and up from the hull before they come down
      for (const [z, [r, l]] of [[0.3, [LIMB.legR, LIMB.legL]], [0, [LIMB.midR, LIMB.midL]], [-0.3, [LIMB.hindR, LIMB.hindL]]] as [number, [number, number]][]) {
        k.pair((s) => kneed(k, s > 0 ? l : r, [s * 0.15, 0.2, z], [s * 0.24, 0.27, z], [s * 0.28, 0.02, z + 0.02], 0.026, dark, { along: 5, around: 6, finish: "sheen" }, () => k.cyl(0.05, 0.03, steel, { at: [s * 0.28, 0.015, z + 0.02], seg: 8, finish: "sheen" })));
      }
      k.box([0.34, 0.13, 0.66], grey, { at: [0, 0.26, -0.1], round: 0.04, finish: "sheen" });
      k.box([0.28, 0.1, 0.26], grey, { at: [0, 0.24, 0.36], round: 0.04, finish: "sheen" });
      k.box([0.22, 0.08, 0.12], grey, { at: [0, 0.22, 0.52], rot: [0.5, 0, 0], round: 0.03, finish: "sheen" });
      k.box([0.3, 0.06, 0.18], dark, { at: [0, 0.34, -0.38], round: 0.02, finish: "sheen" });
      k.sphere(0.05, steel, { at: [0, 0.35, 0.02], seg: [10, 8], finish: "sheen" });
      gun([0, 0.36, 0.26], 0.46, 0.028);
      k.pair((s) => k.box([0.04, 0.09, 0.4], dark, { at: [s * 0.18, 0.27, -0.1], round: 0.01, finish: "sheen" }));
      return;
    }
    case "aat": {
      // The Trade Federation's hover tank: a long wedge of hull on a wide skirt of repulsors, a command tower on the rear half, a long main cannon
      // out ahead of it, a smaller gun on each side and the engines behind
      const tan = "#a9824a";
      k.sphere(0.5, shade(tan, 0.8), { at: [0, 0.07, -0.02], scale: [0.55, 0.14, 0.95], seg: [16, 10], finish: "sheen" });
      for (const z of [0.28, 0, -0.28]) k.pair((s) => k.cyl(0.06, 0.04, steel, { at: [s * 0.24, 0.02, z], seg: 10, finish: "sheen" }));
      k.box([0.34, 0.09, 0.62], tan, { at: [0, 0.16, -0.04], round: 0.04, finish: "sheen" });
      k.box([0.26, 0.08, 0.3], tan, { at: [0, 0.14, 0.38], rot: [0.35, 0, 0], round: 0.03, finish: "sheen" });
      k.box([0.18, 0.18, 0.24], shade(tan, 1.1), { at: [0, 0.3, -0.12], round: 0.04, finish: "sheen" });
      k.box([0.14, 0.04, 0.02], glass, { at: [0, 0.32, 0.01], finish: "glass" });
      gun([0, 0.3, 0.38], 0.78, 0.018);
      k.pair((s) => { k.box([0.06, 0.06, 0.2], dark, { at: [s * 0.2, 0.2, 0.2], round: 0.015 }); gun([s * 0.2, 0.2, 0.4], 0.32, 0.012); });
      k.pair((s) => k.box([0.1, 0.1, 0.16], steel, { at: [s * 0.16, 0.17, -0.42], round: 0.03, finish: "sheen" }));
      return;
    }
    case "tank": {
      // The imperial occupier: a long, low slab of a hull with ribbed armoured sponsons down each side, a sloped nose, cargo pods on the deck, a
      // trooper's hatch with a small turret and its cannon
      k.box([0.44, 0.1, 0.98], grey, { at: [0, 0.09, 0], round: 0.03, finish: "sheen" });
      k.box([0.34, 0.07, 0.3], grey, { at: [0, 0.1, 0.52], rot: [0.3, 0, 0], round: 0.02, finish: "sheen" });
      k.box([0.34, 0.08, 0.7], dark, { at: [0, 0.18, -0.06], round: 0.02, finish: "sheen" });
      k.pair((s) => {
        k.box([0.1, 0.11, 0.84], steel, { at: [s * 0.26, 0.1, 0], round: 0.02, finish: "sheen" });
        for (let i = 0; i < 7; i++) k.box([0.04, 0.12, 0.03], dark, { at: [s * 0.32, 0.1, -0.36 + i * 0.12], finish: "sheen" });
      });
      for (let i = 0; i < 3; i++) k.box([0.1, 0.07, 0.14], "#c9752b", { at: [(i - 1) * 0.11, 0.26, -0.3], round: 0.01, finish: "sheen" });
      k.box([0.14, 0.06, 0.16], grey, { at: [0, 0.26, 0.12], round: 0.02, finish: "sheen" });
      gun([0, 0.27, 0.34], 0.34, 0.016);
      return;
    }
    case "ptower": {
      // A light laser cannon: a squat pylon under a big dish, with its power routers round the dish's edge and cells in it
      k.lathe([[0.2, 0], [0.2, 0.05], [0.07, 0.14], [0.06, 0.5], [0, 0.5]], steel, { seg: 12, finish: "sheen" });
      k.limb(LIMB.head, [0, 0.55, 0], () => {
        k.cyl(0.44, 0.04, dark, { at: [0, 0.78, 0.04], rot: [0.9, 0, 0], seg: 20, finish: "sheen" });
        for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; k.box([0.04, 0.05, 0.04], grey, { at: [Math.cos(a) * 0.43, 0.78 - Math.sin(a) * 0.43 * Math.sin(0.9), 0.04 + Math.sin(a) * 0.43 * Math.cos(0.9)], finish: "sheen" }); }
        k.sphere(0.06, C.red, { at: [0, 0.86, 0.14], finish: "glow", seg: [8, 6] });
        k.rod([0, 0.82, 0.08], [0, 0.95, 0.3], 0.02, "#15171b", { finish: "sheen" });
      });
      return;
    }
    case "df9": {
      // An anti-infantry battery: a tall cylindrical housing with a rotating turret and its laser cannon on top
      k.lathe([[0.17, 0], [0.17, 0.06], [0.13, 0.12], [0.12, 0.76], [0.14, 0.8], [0, 0.8]], dark, { seg: 16, finish: "sheen" });
      k.limb(LIMB.head, [0, 0.86, 0], () => {
        k.sphere(0.13, grey, { at: [0, 0.9, 0], seg: [14, 10], finish: "sheen" });
        gun([0, 0.92, 0.3], 0.4, 0.024);
        k.sphere(0.025, C.red, { at: [0, 0.96, 0.12], finish: "glow", seg: [6, 4] });
      });
      return;
    }
    case "sonic": {
      // A Geonosian sonic cannon: a bulbous ribbed pod on a squat pedestal with a horned barrel tilted up
      k.cyl(0.32, 0.08, "#7a6a4a", { at: [0, 0.04, 0], seg: 14, finish: "sheen" });
      k.sphere(0.26, "#9a8a64", { at: [0, 0.28, -0.04], scale: [1, 0.8, 1.2], seg: [14, 10], finish: "sheen" });
      k.limb(LIMB.head, [0, 0.34, 0], () => {
        k.cyl(0.09, 0.6, "#6a5a3a", { at: [0, 0.6, 0.28], rot: [Math.PI / 2 - 0.7, 0, 0], seg: 10, finish: "sheen" });
        for (let i = 0; i < 4; i++) k.torus(0.1, 0.018, "#7a6a4a", { at: [0, 0.45 + i * 0.07, 0.15 + i * 0.07], rot: [Math.PI / 2 - 0.7, 0, 0], seg: [5, 12], finish: "sheen" });
        k.cone(0.12, 0.2, "#6a5a3a", { at: [0, 0.82, 0.5], rot: [Math.PI / 2 - 0.7, 0, 0], seg: 10 });
      });
      return;
    }
    case "sentry": {
      // A sentry gun: a gun on a squat tripod, with a box of ammunition at its side
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; k.rod([0, 0.36, 0], [Math.sin(a) * 0.3, 0.01, Math.cos(a) * 0.3], 0.018, dark, { finish: "sheen" }); }
      k.sphere(0.07, steel, { at: [0, 0.38, 0], seg: [10, 8], finish: "sheen" });
      k.limb(LIMB.head, [0, 0.4, 0], () => {
        k.box([0.1, 0.1, 0.3], grey, { at: [0, 0.44, 0.04], round: 0.025, finish: "sheen" });
        gun([0, 0.45, 0.28], 0.3, 0.014);
        k.box([0.08, 0.1, 0.1], "#59636d", { at: [0.1, 0.4, -0.02], round: 0.01 });
      });
      return;
    }
    case "turret": {
      // An automatic turret: a pedestal under a ball with twin barrels, and an eye
      k.lathe([[0.3, 0], [0.3, 0.06], [0.16, 0.14], [0.12, 0.5], [0, 0.5]], dark, { seg: 16, finish: "sheen" });
      k.limb(LIMB.head, [0, 0.55, 0], () => {
        k.sphere(0.2, grey, { at: [0, 0.6, 0], seg: [14, 10], finish: "sheen" });
        k.pair((s) => k.cyl(0.03, 0.5, "#15171b", { at: [s * 0.07, 0.62, 0.32], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" }));
        k.sphere(0.03, C.red, { at: [0, 0.68, 0.18], finish: "glow", seg: [6, 4] });
      });
      return;
    }
    case "bike":
      buildSpeeder(k, "bike", false, "74-Z");
      k.group([0, 0.12, -0.25], undefined, 0.9, () => buildHumanoid(k, lookOf(), outfitOf("scout trooper"), HUMAN_TONES[1], "", ""));
      return;
    case "brain": {
      // A B'omarr brain walker: a jar with a brain in it on eight long legs, bowed up above the jar and down to the ground
      for (let i = 0; i < 8; i++) {
        const a = i * (Math.PI / 4) + Math.PI / 8;
        kneed(k, quarterLeg(a), [Math.sin(a) * 0.09, 0.5, Math.cos(a) * 0.09], [Math.sin(a) * 0.32, 0.8, Math.cos(a) * 0.32], [Math.sin(a) * 0.6, 0.01, Math.cos(a) * 0.6], 0.011, "#7b8794", { along: 5, around: 5, finish: "sheen" });
      }
      k.box([0.2, 0.08, 0.2], dark, { at: [0, 0.4, 0], round: 0.03, finish: "sheen" });
      k.cyl(0.14, 0.26, "#9fd4ea", { at: [0, 0.56, 0], seg: 16, finish: "glass" });
      k.blob(0.09, "#d98a9a", { at: [0, 0.56, 0], smooth: true, rough: 0.3, seed: 2 });
      k.cyl(0.15, 0.03, steel, { at: [0, 0.71, 0], seg: 16, finish: "sheen" });
      return;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// The figure on the map: a ring in the colour of its side and the model of who or what it is.
// `kind` comes from tokenOf (sprites.tsx); the species, role, creature type and name pick the
// model within it. The player's species and whether they use the Force come from Play.
// ---------------------------------------------------------------------------------------------

// (`forms`: the lightsaber forms named in the character's sheet, for the style their figure fights in)
export const usePartyLook = create<{ species?: string; name?: string; force?: boolean; blade?: string; gear?: Gear; forms?: string[]; set: (look: { species?: string; name?: string; force?: boolean; blade?: string; gear?: Gear; forms?: string[] }) => void }>((set) => ({
  set: (look) => set(look),
}));

// The species named in someone's name ("Trandoshan Hunter", "Wookiee Berserker", "Jawa Scrapper")
function speciesInName(name: string, looks: Record<string, Look>): string | undefined {
  const n = name.toLowerCase();
  return Object.keys(looks).find((s) => s.length > 3 && new RegExp(`\\b${s.replace(/[^a-z' -]/g, "")}\\b`).test(n));
}

const HUMAN = lookOf({ name: "Human", skinColorOptions: "Light to dark tones", hairColorOptions: "Black, blond, orange, brown, gray to white", heightAverage: "4'8\"", heightRollMod: "+2d10\"" });

// `wants` are the models this figure carries (interiors/gear.ts), which Figure loads and bakes in
// `gait` is how it moves (interiors/limbs.ts GAITS), `ball` the radius of a ball it rolls on (a BB unit; `wheel`: a wheel that rolls only
// the way it faces), `fur` how long its hair is where it is furry (FurShells), `form` a droideka's (it rolls up to run: Droideka), `seat`
// how high a rider sits on it (a beast that can be ridden)
// `hold` and `saber`: what a person's hands hold and the lightsaber style they fight in (interiors/limbs.ts humanPose)
export interface FigureSpec { kit?: SaberKit; key: string; build: (k: Kit) => void; height: number; scale?: number; foot?: number; wants?: Want[]; blade?: string; gait: Gait; wave?: Wave; ball?: number; wheel?: boolean; camber?: number; fur?: number; form?: "droideka"; seat?: number; hold?: Hold; saber?: SaberStyle }

// How each series of droid moves: battle and protocol droids, assassins and power droids walk; a BB unit rolls; an astromech glides on its
// treads (a little waddle), as do mouse, service, medical and junk droids; a probe floats; spider and sensor droids go on four legs
const DROID_GAIT: Record<string, Gait> = { bb: "roll", astromech: "glide", r5: "glide", protocol: "walk", b1: "walk", bx: "walk", tactical: "walk", b2: "walk", ig: "walk", hk: "walk", kx: "walk", pit: "walk", gonk: "walk", destroyer: "droideka", hailfire: "roll", vulture: "quad", hyena: "quad", persuader: "glide", probe: "hover", mouse: "glide", service: "glide", junk: "glide", medical: "glide", spider: "quad", generic: "quad" };
// How each body plan of a creature moves
function creatureGait(p: Plan): Gait {
  switch (p.plan) {
    case "quad": return p.sprawl ? "crawl" : "quad";
    case "serpent": return "slither";
    case "brute":
    case "runner": return "walk";
    case "flyer": return p.perch ? "walk" : "wings";
    case "bug": return p.mantis ? "quad" : "hexa";
    case "critter": return p.kind === "lizard" ? "crawl" : p.kind === "hippo" || p.kind === "rat" ? "quad" : p.kind === "bug" ? "hexa" : p.kind === "frog" ? "glide" : "walk";
    case "spirit": return "hover";
    default: return "glide";
  }
}
// How a creature's body undulates over its gait (interiors/limbs.ts Wave; 2026-11-04, the user: "a serpent like slithering animation ... a basic
// version of this to bi-ped beast tails and lizards"): a serpent from its neck back to the tail's tip, a lizard from the shoulders (the spine bends
// with each step and the tail lashes), a runner's or a long-tailed beast's tail from its root, a hutt's tail, a monkey-lizard's tail. The wave
// starts at the z the plan's tail or neck does, so what is ahead of it (the head, the legs) keeps its shape.
export function waveOf(p: Plan): Wave | undefined {
  switch (p.plan) {
    case "serpent":
      if (p.legs) return { origin: SERPENT_NECK, amp: 0.05, length: 1.0, idle: 0.15, drive: 1 };
      if (p.head === "maw") return { origin: SERPENT_NECK, amp: 0.1, length: 1.1, idle: 0.2, drive: 0.9, rate: 0.7 };
      if (p.head === "fish") return { origin: SERPENT_NECK, amp: 0.13, length: 0.8, idle: 0.3, drive: 1.2, rate: 1.1 };
      return { origin: SERPENT_NECK, amp: 0.14, length: 0.7, idle: 0.3, drive: 1.3, rate: 1.4 };
    case "quad":
      if (p.sprawl) return { origin: p.len * 0.25, amp: 0.05, length: p.len * 1.4, idle: 0.2, drive: 1, rate: 0.8 };
      return p.tail >= 0.5 ? { origin: -p.len / 2 - p.girth * 0.5, amp: 0.05 + 0.04 * p.tail, length: 0.7, idle: 0.4, drive: 0.8, rate: 1.2 } : undefined;
    case "runner":
      return { origin: -0.15, amp: 0.07, length: 0.8, idle: 0.35, drive: 1, rate: 1.1 };
    case "critter":
      if (p.kind === "lizard") return { origin: 0.08, amp: 0.035, length: 0.4, idle: 0.2, drive: 1.6, rate: 1.4 };
      if (p.kind === "monkey") return { origin: -0.05, amp: 0.05, length: 0.45, idle: 0.5, drive: 1, rate: 1.2 };
      return undefined;
    case "slug":
      return p.hutt ? { origin: -0.45, amp: 0.08, length: 0.8, idle: 0.6, drive: 0.5, rate: 0.7 } : undefined;
    default:
      return undefined;
  }
}
// How long a creature's fur is, and how high a rider sits on its back
const furOf = (p: Plan): number | undefined => (hideOf(p) !== "fur" ? undefined : p.plan === "quad" ? p.girth * 0.16 : p.plan === "brute" ? 0.035 * p.bulk : p.plan === "critter" ? 0.012 : 0.022);
const seatOf = (p: Plan): number => (p.plan === "quad" ? p.h + p.girth * 1.5 : p.plan === "runner" ? 0.8 : p.plan === "brute" ? 0.42 + 0.55 * p.bulk : p.plan === "serpent" ? p.r * 2 + 0.1 : 0.5);

// What a saber-wielding stat block fights with: by its name where the name says (the stories' own), else by who it is, picked by its name so that it
// stays the same: the dark side's brutes, duellists and double blades, the Jedi's now and then a second blade
export function npcSaberKit(name: string, role = "", hand = ""): SaberKit {
  const n = `${name} ${role}`.toLowerCase();
  if (/kylo|knights? of ren|\bren\b/.test(n)) return "crossguard";
  if (/maul|savage|inquisitor/.test(n) || hand === "saber2") return "staff";
  if (/ahsoka|ventress|asajj|jar'?kai|dual/.test(n)) return "dual";
  if (/lumiya|vernestra|whip/.test(n)) return "whip";
  if (/marauder|juggernaut|champion|executioner|brute/.test(n)) return "broad";
  let h = 7;
  for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool: SaberKit[] = /sith|dark|inquisitor|vader|acolyte|fallen/.test(n) ? ["single", "crossguard", "staff", "dual", "broad", "single"] : ["single", "single", "single", "single", "dual", "single"];
  return pool[h % pool.length];
}
// How a monster or a creature turns (interiors/limbs.ts turnStyleOf; 2026-11-29, the user: "We need to enhance turning animations for monsters/creatures"):
// by how big it is (a beast's own figure, beastMetres: its height, or its length if it is long; a war machine's height) and how far its feet are from
// its middle (a little under half its span). People and droids turn as they did: undefined.
export function turnOf(kind: string, name: string, creature = "", size = ""): TurnStyle | undefined {
  const machine = constructKind(name);
  if (machine) {
    const fit = machineFit(machine, name);
    return turnStyleOf(fit.h / UNITS_PER_M, fit.h * 0.45);
  }
  if (kind === "beast" || kind === "horror") {
    const plan = creaturePlan(name, creature, size);
    return turnStyleOf(beastMetres(name, size).m, beastBuilt(plan).span * beastScale(name, creature, size) * 0.4);
  }
  if (kind === "swarm") return turnStyleOf(0.5, 0.3);
  if (kind === "hutt" || /hutt/i.test(name)) return turnStyleOf(3.5, 0.7);
  return undefined;
}

export function figureSpec(kind: string, name: string, opts: { role?: string; creature?: string; species?: string; size?: string; looks: Record<string, Look>; party?: { species?: string; name?: string; force?: boolean; blade?: string; gear?: Gear; forms?: string[] }; player?: boolean; attach?: Attach[]; gear?: Gear; modules?: { name: string; geometry: THREE.BufferGeometry }[]; unarmed?: boolean; wield?: Outfit["hand"]; kit?: SaberKit }): FigureSpec {
  const { role = "", creature = "", size = "", looks, party } = opts;
  const seed = hue(name || kind);
  // (a person's own face: the hue is a number below 360, the hair and beard take its bits; the face's kind, brows and fit are other bits of the name: `faceBits`)
  const faces = seed | faceBits(name || kind);
  // (which of the two heads: by the given name, as the world gives a person their gender; a name that is neither, by its hash)
  const gender = genderOf({ id: name || kind, name: name || kind, role, creature });
  const fem = gender === "female" || (gender === "other" && (seed & 2) !== 0);
  // (a war machine is a construct's token, a droid's kind, as figureTop has it: a person whose name says "speeder bike" or "turret", a crew
  // member of a 74-Z, is a person, not a bike swivelling on its gunner's seat: 2026-12-06)
  const machine = kind === "astromech" || kind === "battledroid" || kind === "droid" ? constructKind(name) : undefined;
  if (machine) {
    // (to its own size, whatever the stat block's x1.5: MACHINE_METRES)
    const fit = machineFit(machine, name);
    return { key: `con:${machine}`, build: (k) => buildConstruct(k, machine), height: fit.h, scale: fit.scale, foot: FOOT[size.toLowerCase()] ?? 1, gait: MACHINE_GAIT[machine] ?? "glide" };
  }
  if (kind === "astromech" || kind === "battledroid" || kind === "droid") {
    const series = droidSeries(kind, name);
    // The customizations it carries are fixed to its body where each belongs (interiors/anchors.ts moduleAnchor)
    const modules = opts.modules ?? [];
    const build = (k: Kit) => {
      buildDroid(k, series, name);
      modules.forEach((m, i) => {
        const a = moduleAnchor(series, m.name, i);
        k.addModel(m.geometry, { at: a.at, rot: a.rot, scale: a.scale });
      });
    };
    // (scaled to the stature it has, whatever its size's 1.5: a Large droideka is 1.83 m, a Tiny probe 0.6 m)
    const height = droidStature(series, name, size) * UNITS_PER_M;
    return {
      key: `droid:${series}:${pickOf(["a", "b", "c", "d", "e", "f"], name)}${modules.length ? `:m${modules.map((m) => m.name).join("+")}` : ""}`,
      build, height, scale: height / droidBuilt(series), foot: FOOT[size.toLowerCase()] ?? 1,
      gait: DROID_GAIT[series] ?? "glide",
      ...(series === "bb" ? { ball: 0.2 } : series === "hailfire" ? { ball: 0.5, wheel: true, camber: HAILFIRE_CAMBER } : {}),
      ...(series === "destroyer" ? { form: "droideka" as const } : {}),
    };
  }
  if (kind === "beast" || kind === "horror") {
    const plan = creaturePlan(name, creature, size);
    // (to its own size: beastScale)
    const scale = beastScale(name, creature, size);
    return { key: `beast:${plan.plan}:${JSON.stringify(plan)}:${seed % 4}${creatureParts() ? ":sc" : ""}`, build: (k) => buildCreature(k, plan, seed % 4), height: plan.plan === "brute" ? 1.4 : plan.plan === "flyer" && !plan.perch ? 1.3 : 1.0, scale, foot: FOOT[sizeCat(size) ?? "medium"] ?? 1, gait: creatureGait(plan), wave: waveOf(plan), fur: furOf(plan), seat: seatOf(plan) };
  }
  if (kind === "swarm") {
    const plan = creaturePlan(name.replace(/swarm of /i, ""), creature, "tiny");
    const tiny: Plan = plan.plan === "flyer" ? { ...plan, span: 0.35 } : plan.plan === "critter" ? plan : { plan: "critter", kind: "bug", color: pickOf(NATURAL, name) };
    return {
      key: `swarm:${JSON.stringify(tiny)}${creatureParts() ? ":sc" : ""}`,
      build: (k) => {
        for (let i = 0; i < 6; i++) k.group([Math.sin(i * 2.3) * 0.28, tiny.plan === "flyer" ? -0.6 + (i % 3) * 0.15 : 0, Math.cos(i * 1.7) * 0.28], [0, i * 1.1, 0], 0.45, () => buildCreature(k, tiny, i));
      },
      height: 0.8,
      gait: tiny.plan === "flyer" ? "wings" : "hexa",
    };
  }
  if (kind === "hutt" || /hutt/i.test(name)) return { key: `beast:hutt${creatureParts() ? ":sc" : ""}`, build: (k) => slug(k, { plan: "slug", color: "#7c8a4a", hutt: true }), height: 1.2, gait: "glide", wave: waveOf({ plan: "slug", color: "", hutt: true }) };
  if (kind === "crowd") {
    return {
      key: `crowd:${seed % 6}${bodyParts() ? ":sc" : ""}`,
      build: (k) => [[-0.2, -0.12], [0.2, -0.06], [0, 0.2]].forEach(([x, z], i) => k.group([x, 0, z], [0, i * 0.8, 0], 0.72, () => buildHumanoid(k, HUMAN, outfitOf(`${name}${i}`), pickOf(HUMAN_TONES, `${name}${i}`), pickOf(HUMAN.hair, `${name}${i}`), ""))),
      height: 1.0,
      gait: "walk",
    };
  }
  // People (the character is told apart from others who use the Force by `player`)
  const player = opts.player ?? kind === "player";
  const speciesName = ((player ? party?.species : opts.species) ?? speciesInName(name, looks) ?? "human").toLowerCase();
  const look = looks[speciesName] ?? (speciesName === "human" ? HUMAN : lookOf({ name: speciesName }));
  const who = player ? party?.name || "player" : name || role || kind;
  const skin = pickOf(look.skin, who);
  // Fur is rarely white where the species has other colours (a Wookiee is brown or black)
  const furs = look.fur ? look.hair.filter((c) => c !== "#e8e4dc") : [];
  const hair = look.hair.length ? pickOf(furs.length ? furs : look.hair, who, 2) : "";
  const eye = look.eyes.length ? pickOf(look.eyes, who, 4) : "";
  const forceUser = kind === "force" || (player && party?.force);
  const blade = forceUser ? (player ? party?.blade : undefined) ?? (/sith|inquisitor|dark|guard/i.test(name) ? "#ff4040" : "#7fe3ff") : undefined;
  let outfit = player ? outfitOf(forceUser ? who : "player", forceUser ? "jedi" : "player", look, forceUser ? { blade: blade! } : null) : outfitOf(name || kind, kind === "officer" ? "officer" : kind === "trooper" ? `trooper ${role}` : role, look, forceUser && !/inquisitor|guard/i.test(name) ? { blade: blade! } : null);
  // What the character has chosen to wield and wear shows on them (the weapon's pose, the weight of armour)
  // A figure given gear (the gallery's species rows) wears it like the player does
  let gear = opts.gear ?? (player ? party?.gear : undefined);
  // (a weapon the fight has drawn is the one in the hand: the first of the gear's that is held that way)
  if (gear && opts.wield) {
    const drawn = gear.weapons.find((x) => handOf(x) === opts.wield || (opts.wield === "rifle" && (handOf(x) === "bowcaster" || handOf(x) === "bow")) || (opts.wield === "vibro" && handOf(x) === "axe"));
    if (drawn) gear = { ...gear, weapons: [drawn, ...gear.weapons.filter((x) => x !== drawn)] };
  }
  if (gear) {
    const hand = handOf(gear.weapons[0]);
    if (hand) outfit = { ...outfit, hand };
    if (gear.bodyClass) outfit = { ...outfit, garment: gear.bodyClass === "light" ? "vest" : "armor", armor: gear.bodyClass === "heavy" ? "#59636d" : "#7b8794", weight: gear.bodyClass, cape: gear.bodyClass === "light" ? outfit.cape : undefined };
    // (2026-11-29: and as the kit its armour is: Mandalorian plates for beskar, a trooper's for plastoid or composite, a soldier of fortune's for mesh, weave, battle
    // armour, a padded vest for a light suit; clothes of the rules data where none is worn)
    const worn = gear.bodyArmour ? costumeOfArmour(gear.bodyArmour, gear.bodyClass) : undefined;
    if (worn) outfit = { ...outfit, costume: worn.costume, ...(worn.costume === "rebel" ? { garment: "tunic" as const, second: worn.plate } : { armor: worn.plate, second: outfit.accent }) };
    else if (!gear.bodyClass) {
      const clothes = [...gear.carried, ...(gear.worn ?? []).map((name) => ({ name }))].map((c) => costumeOfClothes(c.name)).find(Boolean);
      if (clothes) outfit = { ...outfit, costume: clothes, ...(clothes === "imperial" ? { garment: "uniform" as const } : clothes === "smuggler" ? { garment: "vest" as const, second: "#1d1f24" } : { garment: "jacket" as const, second: shade(outfit.top, 0.7) }) };
    }
  }
  // A suit put on is drawn as one; gloves, boots and a bandolier carried are drawn on the figure (the models are pairs and sashes, which a
  // limb that swings could not carry)
  if (gear) {
    const suit = suitWorn(gear);
    if (suit) {
      const colours = { space: ["#e9edf0", "#d9752b"], hazard: ["#d9b324", "#2b2f36"], diving: ["#2f4a63", "#b9893a"] }[suit];
      outfit = { ...outfit, garment: "flightsuit", top: colours[0], bottom: colours[0], accent: colours[1], head: suit === "space" ? "bubble" : suit === "diving" ? "dive" : "hazmat", suit, pack: true, belt: true, armor: undefined, weight: undefined, cape: undefined };
    }
    const [gloves, boots] = [glovesOf(gear), bootsOf(gear) ?? (suit ? "plain" : undefined)];
    outfit = { ...outfit, ...(gloves || suit ? { gloves: gloves ?? "plain" } : {}), ...(boots ? { boots } : {}), ...(hasBandolier(gear) ? { bandolier: true } : {}) };
  }
  // (someone at a card table has left their weapon at the door: nothing in the hand, no blaster on the hip)
  if (opts.unarmed) outfit = { ...outfit, hand: "" };
  // (what a fight has put in the hand: a saber for one who fights with one)
  else if (opts.wield) outfit = { ...outfit, hand: opts.wield, ...(opts.wield.startsWith("saber") && !outfit.blade ? { blade: /sith|inquisitor|dark/i.test(`${name} ${role}`) ? "#ff4040" : "#7fe3ff" } : {}) };
  // How the saber in the hand is fought with: a character's by what they carry (two sabers, a crossguard, a double blade, a whip), a stat block's by
  // its name and who it is
  let kit: SaberKit | undefined;
  if (!opts.unarmed && (outfit.hand === "saber" || outfit.hand === "saber2")) {
    const main = gear?.weapons[0];
    const off = gear?.weapons.slice(1).find((x) => handOf(x) === "saber")?.name;
    kit = opts.kit ?? (gear && main ? saberKitOf(main.name, outfit.hand, off) : player ? "single" : npcSaberKit(name, role ?? "", outfit.hand));
    // (a double blade is held the way a staff is)
    if (kit === "staff" && outfit.hand === "saber") outfit = { ...outfit, hand: "saber2" };
    outfit = { ...outfit, kit };
  }
  const wants = wantsOf(outfit.hand, gear, role || name, name, kit).filter((w) => !opts.unarmed || w.slot !== "weapon");
  // (armour: its kit is fetched once someone wears it, and the figure is built again when it is in: the key says whether it is)
  const kitIn = outfit.costume && !look.machine ? (costumeKit(outfit.costume) ? "k" : (void loadArmour(), "")) : "";
  const attach = opts.attach ?? [];
  const key = `hum:${speciesName}:${skin}:${hair}:${eye}:${outfit.garment}:${outfit.top}:${outfit.bottom}:${outfit.accent}:${outfit.head}:${outfit.hand}${kit ? `~${kit}` : ""}:${outfit.blade ?? ""}:${outfit.armor ?? ""}:${outfit.cape ?? ""}:${outfit.weight ?? ""}:${outfit.costume ?? ""}${outfit.second ?? ""}:${outfit.pack ? 1 : 0}${outfit.bandolier ? 1 : 0}${outfit.belt ? 1 : 0}${outfit.suit ?? ""}${outfit.gloves ?? ""}${outfit.boots ?? ""}:${faces & 262140}${fem ? "f" : "m"}${attach.length ? `:g${attach.map((a) => `${a.slot}=${a.id}@${a.scale}`).join("+")}` : ""}${bodyParts() ? ":sc" : ""}${creatureParts() ? "c" : ""}${faceParts() ? "h" : ""}${hairParts() ? "r" : ""}${speciesParts() ? "s" : ""}${kitIn}`;
  return { key, build: (k) => buildHumanoid(k, look, outfit, skin, hair, eye, faces, attach, fem), height: 1.25 * look.scale, wants, blade: outfit.blade, gait: "walk", hold: holdOf(outfit.hand), kit, saber: saberStyleOf(player ? who : name || role, player ? party?.forms : []), ...(look.fur && hair ? { fur: 0.02 * look.scale } : {}) };
}

// How far this figure moves: the stride follows how far the group itself moves along the ground between frames, so whoever moves it
// (the party, a follower, a stroller in a street, a fighter) moves it without being told (interiors/limbs.ts). `apply` is given the
// stride, the group, what it moved along the ground this frame (world units), the seconds it has been about, and the frame's seconds
// `style` (a monster or a creature: interiors/limbs.ts "Turning"): it turns at its own rates whatever turns its group: the body is drawn at the heading it has
// come round to (`off`, from its group's), its feet step round as it turns (the ground its feet cover, `reach` from its middle, counts as walked), and `lead` is
// how fast it is turning against its top rate, for its head and forequarters to lead the turn. Its group's heading is read in the world, so whatever turns
// it (a walk, a fight, a craft it rides) is followed; lying down (fallen) it is not turned.
function useStride(group: React.RefObject<THREE.Group>, apply: (stride: Stride, g: THREE.Group, moved: { x: number; z: number }, t: number, dt: number, turning?: { off: number; lead: number }) => void, cycle = 1, style?: TurnStyle) {
  const stride = useRef(standing());
  const last = useRef<THREE.Vector3 | null>(null);
  const here = useMemo(() => new THREE.Vector3(), []);
  const clock = useRef(Math.random() * 10);
  const turned = useRef<Turning | null>(null);
  const facing = useMemo(() => ({ q: new THREE.Quaternion(), f: new THREE.Vector3() }), []);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const dt = Math.min(delta, 0.1);
    clock.current += dt;
    g.getWorldPosition(here);
    // Only along the ground: a figure that rises onto a stair or a stage is not striding
    const moved = last.current ? { x: here.x - last.current.x, z: here.z - last.current.z } : { x: 0, z: 0 };
    (last.current ??= new THREE.Vector3()).copy(here);
    let spun = 0;
    let turning: { off: number; lead: number } | undefined;
    if (style) {
      g.getWorldQuaternion(facing.q);
      facing.f.set(0, 0, 1).applyQuaternion(facing.q);
      if (Math.hypot(facing.f.x, facing.f.z) > 0.5) {
        const yaw = Math.atan2(facing.f.x, facing.f.z);
        // (a mount under a rider is turned at its rates by whoever moves it: its body keeps to its group, and the turn is read from how fast that turns)
        const t = style.exact
          ? { yaw, rate: turned.current ? (turned.current.rate + (wrapYaw(yaw - turned.current.yaw) / dt - turned.current.rate) * Math.min(1, dt * 12)) : 0 }
          : turnStep(turned.current ?? { yaw, rate: 0 }, yaw, dt, style);
        turned.current = t;
        spun = Math.min(Math.abs(t.rate), style.rate) * dt * style.reach;
        turning = { off: wrapYaw(t.yaw - yaw), lead: t.rate / style.rate };
      } else turned.current = null;
    }
    const d = Math.hypot(moved.x, moved.z);
    stride.current = advance(stride.current, d + spun, dt, cycle, d > 1e-6 ? Math.atan2(moved.x, moved.z) : undefined);
    apply(stride.current, g, moved, clock.current, dt, turning);
  });
}

// How a figure's stride goes with its size (2026-11-04, the user: the AT-AT's, AT-ST's and AT-TE's legs were "FAR too fast for their movement speed"): the legs
// go round for the ground covered, and a figure scaled up by `fit` takes longer strides, so goes round 1 / fit^0.6 as fast (a figure x17 at a tile or
// two a second steps about every seven seconds; the full 1 / fit would be one step in twenty and the legs would hardly move in a short walk). It was
// multiplied by fit, which made them the faster the bigger they were
const STRIDE_WITH_SIZE = 0.6;
export const strideCycle = (gait: Gait, fit = 1, persona = 1) => (GAITS[gait].cycle * persona) / Math.pow(fit, STRIDE_WITH_SIZE);

// How many shells a furry figure is drawn with: fewer on a phone
const FUR_DETAIL = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches ? FUR_SHELLS.lite : FUR_SHELLS.full;

// Anything that moves (2026-10-26; people since 2026-10-19): the same body as `Model` bakes, built with its limbs marked (Kit.animated),
// drawn with materials of its own that move its limbs by its gait and the stride (interiors/limbs.ts). A person or a battle droid walks,
// a beast trots on four legs and a bug on six, a bird beats its wings, a BB unit rolls its ball under its head, a probe floats, and what
// rolls or glides does not bob. `ball` is the radius of a ball it rolls on (`wheel`: one that only rolls the way it faces); `fur` the
// length of its hair, drawn in shells that move with it
// `crew`: aboard a craft (Crew): posed in its seat, the hips at the group's origin
// `turn`: a monster or a creature, which turns at its own rates and leads with its head (turnOf; useStride)
function Mover({ id, build, fit = 1, gait, wave, fold, ball, wheel, camber, fur, seat, ring, hold = "none", saber = "niman", kit, fighting, crew, persona, turn }: { id: string; build: (k: Kit) => void; fit?: number; gait: Gait; wave?: Wave; fold?: { current: number }; ball?: number; wheel?: boolean; camber?: number; fur?: number; seat?: { current: SeatState }; ring?: React.RefObject<THREE.Mesh>; hold?: Hold; saber?: SaberStyle; kit?: SaberKit; fighting?: boolean; crew?: CrewSeat; persona?: Persona; turn?: TurnStyle }) {
  const m = useModel(`${id}:anim`, (k) => { k.animated = true; build(k); });
  const mats = useMemo(() => Object.fromEntries(FINISHES.map((f) => [f, limbMaterial(MATERIALS[f])])) as Record<Finish, THREE.Material>, []);
  const furMat = useMemo(() => (fur ? limbMaterial(furShellMaterial(fur, FUR_DETAIL)) : null), [fur]);
  // A jointed person (knees, elbows, a trunk, a neck: buildHumanoid) is posed from what the scene says it does (MotionContext); the joints'
  // pivots come with the model
  const joints = useMemo(() => {
    const g = Object.values(m).find((x) => x?.userData?.pivots) as THREE.BufferGeometry | undefined;
    const pivots = g?.userData.pivots as Float32Array | undefined;
    const mask = (g?.userData.joints as number | undefined) ?? 0;
    const jointed = gait === "walk" && !!pivots && !!(mask & (1 << LIMB.chest)) && !!(mask & (1 << LIMB.shinR));
    const marks = (g?.userData.marks as Record<string, { at: V3; limb: number; color?: string }> | undefined) ?? {};
    // (arms that can be reached to a craft's grips: a trunk, shoulders, elbows and a right hand)
    const arms = !!pivots && [LIMB.chest, LIMB.armR, LIMB.armL, LIMB.foreR, LIMB.foreL, LIMB.weapon].every((l) => mask & (1 << l));
    return { pivots, jointed, marks, arms, legs: { hip: pivots ? pivots[LIMB.legR * 3 + 1] : 0, knee: pivots ? pivots[LIMB.shinR * 3 + 1] : 0 } };
  }, [m, gait]);
  const told = useContext(MotionContext);
  const bowRig = useRef<{ root: THREE.Group; upper: THREE.Mesh; lower: THREE.Mesh; arrow: THREE.Group } | null>(null);
  const glows = useMemo(() => (["blade", "blade2"] as const).flatMap((n) => { const mark = joints.marks[n]; return mark ? [{ mark, glow: { at: new THREE.Vector3(), color: mark.color ?? "#7fe3ff", intensity: 3, distance: 4, seen: -1 } as Glow }] : []; }), [joints]);
  useEffect(() => {
    for (const g of glows) GLOWS.add(g.glow);
    return () => { for (const g of glows) GLOWS.delete(g.glow); };
  }, [glows]);
  const own = useMemo(() => motion({ ready: !!fighting }), [fighting]);
  const ease = useMemo(() => eased(), []);
  useEffect(() => () => { Object.values(mats).forEach((x) => x.dispose()); }, [mats]);
  useEffect(() => () => furMat?.dispose(), [furMat]);
  useEffect(() => {
    if (joints.pivots) applyPivots([...Object.values(mats), ...(furMat ? [furMat] : [])], joints.pivots);
  }, [joints, mats, furMat]);
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const work = useMemo(() => ({ aim: { across: 0, up: 0, body: 0 } as AimState, ads: 0, pose: restPose(), seated: restPose(), shot: restPose(), act: restPose(), acting: 0, lastAct: "talk" as "cheer" | "talk", phase: Math.random() * 6.3, sit: 0, shotKey: undefined as number | undefined, shotAt: -99, world: new THREE.Quaternion(), turn: new THREE.Quaternion(), out: new THREE.Quaternion(), scale: new THREE.Vector3(), forward: new THREE.Vector3(), angle: 0 }), []);
  const cards = useRef<THREE.Group>(null);
  const all = useMemo(() => [...Object.values(mats), ...(furMat ? [furMat] : [])], [mats, furMat]);
  useStride(group, (stride, g, moved, t, dt, turning) => {
    const w = work;
    if (crew) {
      // In a seat: the seat's pose, the hips on the seat (a person's from its joints; anything else at about half its height), shaken a
      // little by the craft
      crewPose(crew.pose, crew.role, t, crew.pitch?.current ?? 0, w.pose, crew.twist?.current ?? 0, crew.legs?.current ?? 0);
      // (a bike's pilot with both hands on its bars: the grips from the hips in the craft's units, here in the figure's own)
      if (crew.grips && crew.role === "pilot" && joints.arms) {
        const k = fit || 1;
        const hip = joints.legs.hip || 0.5;
        reachGrips(w.pose, joints.pivots!, [crew.grips[0] / k, crew.grips[1] / k + hip, crew.grips[2] / k], 0.38, Math.sin(t * 1.3) * 0.0125);
      }
      applyPose(all, w.pose);
      if (ring?.current) ring.current.visible = false;
      if (body.current) {
        const hip = joints.pivots ? joints.legs.hip || 0.5 : 0.45;
        body.current.position.set(0, -(crew.pose === "stand" ? 0 : hip) + Math.sin(t * 23 + id.length) * 0.006, 0);
        body.current.rotation.set(0, 0, 0);
      }
      return;
    }
    const mo = told?.current ?? own;
    const root = joints.jointed ? humanPose(stride, t, mo, easeMotion(ease, mo, dt), hold, mo.style ?? saber, nowSeconds(), joints.legs, w.pose, persona, kit) : (gaitPose(gait, stride, t, w.pose, persona, wave, fold?.current ?? 0), null);
    // A bow: both arms reach for where the shot's phase puts the hands, the bow upright in the left (interiors/limbs.ts bowArms); its string and
    // the arrow on it are drawn after the pose, from where the bow and the hand are
    // A gun brought onto what it aims at (interiors/limbs.ts aimStep): its grip and muzzle where the figure holds them now, against the mark,
    // in the figure's own frame; a bow's aim is its line of shot (bowArms reads Motion.pitch: set here from the mark)
    // A gun held by its sights (interiors/limbs.ts gunArms): placed on the line to the mark (ahead, where there is none) and the arms reaching for it;
    // aiming down the sights is eased in over a fifth of a second, the head brought down to a long gun's stock (gunArms turns it); for a mark well to
    // the side the body turns
    const gm = joints.marks;
    const sighted = (hold === "rifle" || hold === "pistol") && joints.jointed && joints.pivots && body.current && gm.gunEye && gm.gunAxis && gm.gunUp && gm.gunButt && gm.eyeR && gm.handL;
    if (sighted && joints.pivots && body.current) {
      const pv = joints.pivots;
      w.ads += ((mo.ready ? mo.ads ?? 0 : 0) - w.ads) * (1 - Math.exp(-dt * 12));
      const mark = mo.aimAt ? body.current.worldToLocal(AIM_V[0].copy(mo.aimAt)) : AIM_V[0].set(0, 1.3 * (pv[LIMB.legR * 3 + 1] / 0.56), 30);
      const across = Math.atan2(mark.x, mark.z);
      const over = Math.abs(across) > 0.35 ? across - Math.sign(across) * 0.35 : 0;
      w.aim = { across: 0, up: 0, body: w.aim.body + over * (1 - Math.exp(-dt * 6)) };
      gunArms(w.pose, pv, { eye: gm.gunEye.at, axis: gm.gunAxis.at, up: gm.gunUp.at, butt: gm.gunButt.at, offHand: gm.gunOffHand?.at }, gm.eyeR.at, gm.handL.at, hold as "rifle" | "pistol", mark, ease.ready, w.ads, mo, nowSeconds());
    }
    const aiming = !sighted && joints.jointed && joints.pivots && body.current && mo.aimAt && mo.ready && (hold === "rifle" || hold === "pistol" || hold === "bow");
    if (sighted) { /* (held by its sights, above) */ } else if (aiming && joints.pivots && body.current && mo.aimAt) {
      const pv = joints.pivots;
      const mark = body.current.worldToLocal(AIM_V[0].copy(mo.aimAt));
      const muzzleMark = joints.marks.muzzle;
      if (hold === "bow") {
        const from = posedPoint(w.pose, pv, LIMB.head, [pv[LIMB.head * 3], pv[LIMB.head * 3 + 1], pv[LIMB.head * 3 + 2]], AIM_V[1]);
        const to = AIM_V[2].copy(mark).sub(from);
        mo.pitch = Math.atan2(to.y, Math.hypot(to.x, to.z));
        w.aim = { across: 0, up: 0, body: w.aim.body + (Math.atan2(to.x, to.z) - 0) * (1 - Math.exp(-dt * 6)) };
      } else if (muzzleMark) {
        aimTurns(w.pose, hold, w.aim);
        const grip = posedPoint(w.pose, pv, LIMB.weapon, [pv[LIMB.weapon * 3], pv[LIMB.weapon * 3 + 1], pv[LIMB.weapon * 3 + 2]], AIM_V[1]);
        const muzzle = posedPoint(w.pose, pv, muzzleMark.limb, muzzleMark.at, AIM_V[2]);
        w.aim = aimStep(w.aim, grip, muzzle, mark, dt);
      }
    } else w.aim = { across: w.aim.across * 0.9, up: w.aim.up * 0.9, body: w.aim.body * 0.9 };
    const { stringTop, stringBottom } = joints.marks;
    const bowNow = hold === "bow" && joints.jointed && joints.pivots && stringTop && stringBottom ? bowArms(w.pose, joints.pivots, { top: stringTop.at, bottom: stringBottom.at, chin: joints.marks.chin?.at }, mo, ease.ready, nowSeconds()) : null;
    // (a creature turning: its head and forequarters lead, its tail swings out: interiors/limbs.ts turnLead)
    if (turning && !joints.jointed) turnLead(w.pose, gait, turning.lead);
    // At a table (people only): the body eases down onto the seat and the seated pose is laid over the walking one; a gesture swells over the arms
    const s = gait === "walk" ? seat?.current : undefined;
    w.sit = s ? easeSit(w.sit, s.sit, dt) : 0;
    if (s && w.sit > 0.001) {
      seatedPose(s.act, t, w.seated);
      if (s.shot && s.shotKey !== w.shotKey) { w.shotKey = s.shotKey; w.shotAt = t; }
      const e = s.shot ? envelope(t - w.shotAt) : 0;
      if (e > 0.001) blendPose(w.seated, shotPose(s.shot!, w.shot), e, w.seated);
      blendPose(w.pose, w.seated, smooth(w.sit), w.pose);
    }
    // Cheering or talking (a person on their feet, or talking in their seat): the arms and head laid over, eased in and out
    w.acting = Math.max(0, Math.min(1, w.acting + (s?.stand ? dt : -dt) / STAND_ACT_SECONDS));
    if (s?.stand) w.lastAct = s.stand;
    if (s && w.acting > 0.001) overlayAct(w.pose, standActPose(w.lastAct, t, w.phase, w.act), smooth(w.acting) * (w.lastAct === "cheer" ? 1 - smooth(w.sit) : 1), w.pose);
    // (the ring that marks a standing figure is not drawn under one on a stool)
    if (ring?.current) ring.current.visible = w.sit < 0.3;
    if (cards.current) {
      cards.current.visible = !!s && s.cards > 0 && w.sit > 0.85;
      if (cards.current.visible) cards.current.children.forEach((c, i) => { c.visible = i < s!.cards; });
    }
    if (ball) {
      g.getWorldQuaternion(w.turn);
      g.getWorldScale(w.scale);
      const r = ball * w.scale.x;
      if (wheel) {
        // A wheel turns about its axle by the ground covered the way it faces
        w.forward.set(0, 0, 1).applyQuaternion(w.turn);
        // (a wheel that folds and unfolds: it turns only once folded, and what it has turned is undone as it unfolds, by the short way)
        const f = fold ? fold.current : 1;
        if (f > 0.5) w.angle += (moved.x * w.forward.x + moved.z * w.forward.z) / r;
        w.angle = ((w.angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        if (camber) {
          // (two cambered hoops: each turns about its own axle, tilted out at the top: its own limb)
          for (const side of [1, -1]) setLimbQuaternion(w.pose, side > 0 ? LIMB.wingL : LIMB.wingR, w.out.setFromAxisAngle(AXIS_TILT.set(Math.cos(camber), -side * Math.sin(camber), 0), w.angle));
        } else setLimbQuaternion(w.pose, LIMB.roll, w.out.setFromAxisAngle(AXIS_X, fold ? w.angle * f : w.angle));
      } else setLimbQuaternion(w.pose, LIMB.roll, rollBall(w.world, moved, r, w.turn, w.out));
    }
    applyPose(all, w.pose);
    const b = bodyOf(gait, stride, t);
    if (body.current) {
      body.current.position.y = b.y - smooth(w.sit) * (s?.drop ?? 0) + (w.lastAct === "cheer" ? Math.abs(Math.sin((t + w.phase) * 7.5)) * 0.06 * smooth(w.acting) : 0);
      body.current.rotation.z = b.roll;
      body.current.rotation.x = b.pitch + smooth(w.sit) * 0.06;
      body.current.rotation.order = "YXZ";
      // (a creature is drawn at the heading it has come round to, behind its group's, banked into the turn: useStride)
      body.current.rotation.y = (turning?.off ?? 0) + w.aim.body;
      if (turning) body.current.rotation.z += turnBank(gait, turning.lead);
      body.current.position.z = 0;
      if (root) {
        // Bent knees lower the body, a leap lifts it, a spinning cut turns it about; prone, it lies forward on its front, the chest on the
        // ground about the square it stood on (a bob at a run is more than at a walk)
        const h = joints.legs.hip || 0.56;
        // (a tip below nothing lies it on its back, knocked over by a net: interiors/limbs.ts Motion.bound; raised as far either way)
        body.current.position.y += -root.drop + root.lift + bob(stride) * Math.min(1, stride.speed / 4) + Math.abs(root.tip) * 0.16 * (h / 0.56);
        body.current.rotation.y = root.spin + (turning?.off ?? 0) + w.aim.body;
        body.current.rotation.x += root.tip * (Math.PI / 2);
        body.current.position.z = -root.tip * 0.62 * (h / 0.56) + root.step;
        // (shifting over the foot it stands on, the hips dropping, a bank into a turn, a lean into a start: interiors/limbs.ts humanPose)
        body.current.position.x = root.sway;
        body.current.rotation.z += root.roll;
        body.current.rotation.x += root.pitch;
      } else body.current.position.x = 0;
    }
    // Where its hand, head, chest, hips, knees and feet are, for a scene that asked (Motion.track: what it throws leaves its hand, what binds it lies on it)
    if (mo.track && joints.jointed && joints.pivots && body.current) trackFigure(mo.track, w.pose, joints.pivots, body.current, nowSeconds(), joints.marks.muzzle);
    if (bowRig.current) {
      const r = bowRig.current;
      r.root.visible = !!bowNow;
      if (bowNow && joints.pivots && stringTop && stringBottom) {
        const pv = joints.pivots;
        const top = posedPoint(w.pose, pv, stringTop.limb, stringTop.at, BOW_V[0]);
        const bottom = posedPoint(w.pose, pv, stringBottom.limb, stringBottom.at, BOW_V[1]);
        const hand = posedPoint(w.pose, pv, LIMB.weapon, [pv[LIMB.weapon * 3], pv[LIMB.weapon * 3 + 1], pv[LIMB.weapon * 3 + 2]], BOW_V[2]);
        const grip = posedPoint(w.pose, pv, LIMB.weaponL, [pv[LIMB.weaponL * 3], pv[LIMB.weaponL * 3 + 1], pv[LIMB.weaponL * 3 + 2]], BOW_V[3]);
        // (the string is pulled where the hand is while it draws and holds; else it is straight)
        const pulled = bowNow.phase === "draw" || bowNow.phase === "drawn";
        const nock = BOW_V[4].copy(top).add(bottom).multiplyScalar(0.5);
        if (pulled) nock.copy(hand);
        cord(r.upper, top, nock);
        cord(r.lower, bottom, nock);
        r.arrow.visible = bowNow.nocked;
        if (bowNow.nocked) {
          const along = BOW_V[5].copy(grip).sub(nock).setY(grip.y - nock.y).normalize();
          r.arrow.position.copy(nock).addScaledVector(along, ARROW_LENGTH / 2 - 0.02);
          r.arrow.quaternion.setFromUnitVectors(AXIS_Z, along);
        }
      }
    }
    // Its lit blades, where they are now, to light what is round them (unless it is not drawn)
    if (glows.length && body.current) {
      let shown = true;
      body.current.traverseAncestors((o) => { if (!o.visible) shown = false; });
      const now = nowSeconds();
      if (shown) for (const { mark, glow } of glows) {
        if (joints.jointed && joints.pivots) posedPoint(w.pose, joints.pivots, mark.limb, mark.at, glow.at);
        else glow.at.set(...mark.at);
        body.current.localToWorld(glow.at);
        glow.seen = now;
      }
    }
  }, strideCycle(gait, fit, gait === "walk" && persona ? persona.stride : 1), turn);
  return (
    <group ref={group}>
      <group ref={body}>
        <Meshes model={m} materials={mats} fur={furMat ? { shells: FUR_DETAIL, material: furMat } : undefined} />
        {hold === "bow" && joints.marks.stringTop && <BowRig rig={bowRig} color={joints.marks.stringTop.color ?? "#332e29"} glow={joints.marks.stringBottom?.color === "glow"} />}
        {/* The cards a seated player holds up before the chest: a fan of backs, toward the table */}
        {seat && (
          <group ref={cards} visible={false} position={[0, 0.94, 0.3]} rotation={[-0.45, 0, 0]}>
            {[-0.16, 0, 0.16].map((a, i) => (
              <mesh key={i} position={[a * 0.55, 0, i * 0.004]} rotation={[0, 0, -a]} raycast={() => null}>
                <boxGeometry args={[0.1, 0.15, 0.006]} />
                <meshLambertMaterial color={i === 1 ? "#e8e0cc" : "#d9d1bd"} />
              </mesh>
            ))}
          </group>
        )}
      </group>
    </group>
  );
}
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_TILT = new THREE.Vector3();

// A droideka (destroyer droid, 2026-10-26; the book's Ball Form: "15 ft. (attack form) or 60 ft. (ball form)"): it rolls up into a wheel to run
// and unfolds onto its three legs once it stops, to stand guard, deal with someone or fight; standing, it steps about slowly on its legs.
// `deployed` keeps it unfolded (in a fight, where it can only attack standing). It is ONE model (2026-11-04, the user: the other form "spawns a
// different model: this is WRONG"): its legs, arms and head are limbs that fold onto the wheel in under half a second (interiors/limbs.ts DEKA,
// `fold`), the wheel turns by the ground it covers (shown only as far as it is folded: it settles upright as it unfolds), the whole body sinks
// onto its rim, and the shield's shimmer round the standing one fades as it folds. (Its shadow stays that of the standing form.)
const FOLD_SECONDS = 0.45;
function Droideka({ id, build, deployed, fit }: { id: string; build: (k: Kit) => void; deployed?: boolean; fit?: number }) {
  const outer = useRef<THREE.Group>(null);
  const lowered = useRef<THREE.Group>(null);
  const shield = useRef<THREE.Mesh>(null);
  const fold = useRef(0);
  const state = useRef({ form: 0, still: 0 });
  useStride(outer, (stride, _g, _moved, _t, dt) => {
    const s = state.current;
    // Rolls up to go faster than a careful step; unfolds once it has stood still a moment
    s.still = stride.speed < 0.4 ? s.still + dt : 0;
    const target = deployed ? 0 : stride.speed > 1.1 ? 1 : s.still > 0.25 ? 0 : Math.round(s.form);
    s.form += Math.max(-dt / FOLD_SECONDS, Math.min(dt / FOLD_SECONDS, target - s.form));
    const f = s.form * s.form * (3 - 2 * s.form);
    fold.current = f;
    if (lowered.current) lowered.current.position.y = -DEKA.lift * f;
    if (shield.current) {
      shield.current.visible = f < 0.98;
      shield.current.scale.setScalar(Math.max(0.05, 1 - f));
    }
  });
  return (
    <group ref={outer}>
      <group ref={lowered}><Mover id={id} build={build} fit={fit} gait="droideka" fold={fold} ball={DEKA.outer} wheel /></group>
      <mesh ref={shield} position={[0, 0.55, 0.05]} material={MATERIALS.haze}><sphereGeometry args={[0.6, 16, 10]} /></mesh>
    </group>
  );
}

// How high a rider sits on a beast (its back), in model units at a scale of 1
// (where a rider sits on a beast, in units over the ground: the plan's seat at the beast's scale)
export const seatFor = (name: string, creature = "", size = "") => seatOf(creaturePlan(name, creature, size)) * beastScale(name, creature, size);

// Sabers made of a hilt and another blade (a model of the hilt and one of the blade, joined once)
const COMPOSED = new Map<string, THREE.BufferGeometry>();

// What a person in the scene is doing (interiors/limbs.ts Motion), for the figures inside it: a ref the scene writes each frame
export const MotionContext = createContext<{ current: Motion } | null>(null);

// `fighting`: drawn in a fight (a droideka stays unfolded); `riding`: sitting on a mount (the legs keep still)
// `seat`: a ref the map keeps for a person at a table (interiors/limbs.ts SeatState): sitting down, standing up, what the arms do
// `wield`: what to put in the hand whatever the outfit has (a fight's saber). How the figure moves (crouched, aiming, firing, swinging) is
// what the nearest MotionContext above it says
// `crew`: in a seat of a craft (CraftCrew): seated there, its hands on the controls or a gun, nothing in them
// (`ridden`: a mount with a rider on its back, whose group is turned at its own rates by whoever moves it: its body keeps to the group, so that the rider does)
// The party's own gun as its figure holds it (2026-12-03: the first-person view draws it when the sights are up: interiors/ViewRig.tsx ViewModel): its
// model, how big, where the eye looks along it, and whether it is a pistol (held out) or a long gun (at the cheek)
export const PARTY_GUN: { current: { geometry: THREE.BufferGeometry; scale: number; eye?: V3; pistol: boolean } | null } = { current: null };
// (for scripts: the gun the first-person view draws)
if (typeof window !== "undefined") (window as unknown as { __partyGun?: unknown }).__partyGun = PARTY_GUN;

export function Figure({ kind, ring, name = "", large, marker, species, role, creature, size, player, gear, modules, fighting, riding, ridden, seat, unarmed: bare, wield, kit: kitAsked, crew }: { kind: string; ring: string; name?: string; large?: boolean; marker?: boolean; species?: string; role?: string; creature?: string; size?: string; player?: boolean; gear?: Gear; modules?: string[]; fighting?: boolean; riding?: boolean; ridden?: boolean; seat?: { current: SeatState }; unarmed?: boolean; wield?: Outfit["hand"]; kit?: SaberKit; crew?: CrewSeat }) {
  const unarmed = bare || !!crew;
  const ringMesh = useRef<THREE.Mesh>(null);
  const looks = useSpecies();
  const party = usePartyLook();
  // (people are drawn from the sculpted body once it is loaded: interiors/body.ts; this renders again then)
  useBodyParts();
  useCreatureParts();
  useFaceParts();
  useHairParts();
  useGunParts();
  useSpeciesParts();
  useArmourParts();
  const me = player ?? kind === "player";
  // (a monster or a creature turns at its own rates, leading with its head: turnOf)
  const turn = useMemo(() => { const t = me ? undefined : turnOf(kind, name, creature, size); return t && ridden ? { ...t, exact: true } : t; }, [me, kind, name, creature, size, ridden]);
  const base = figureSpec(kind, name, { role, creature, species, size, looks, party: me ? party : undefined, player: me, gear, unarmed, wield, kit: kitAsked });
  // (how this person carries themselves: their stride, sway, slump and fidgets come from who they are: interiors/limbs.ts personaOf)
  const persona = useMemo(() => personaOf(hue((me ? party?.name : name) || name || kind)), [me, party?.name, name, kind]);
  // What a person holds, wears and carries is loaded (one set of hooks per kind of model, in its own palette) and baked into the body
  // once it is all in; until then the code's own weapon is in the hand
  const wants = base.wants ?? [];
  const toneOf = (look: KitLook) => { const n = toneNameOf(look); return n ? TONES[n] : undefined; };
  // A saber with a blade shape of its own is two files: the hilt and the blade
  // (a gun of the weapon kit is no file of its own: it is made from the guns' shelf, interiors/weapons.ts)
  const urlsOf = (w: Want) => (w.model.startsWith("kit:") ? [] : [`/assets/${w.model}.glb`, ...(w.blade ? [`/assets/${w.blade.model}.glb`] : [])]);
  const loaded = Object.fromEntries((["armour", "kit", "medical", "prosthetic", "weapon", "worn", "plain"] as KitLook[]).map((look) => [look, useModels(wants.filter((w) => w.look === look).flatMap(urlsOf), "centre", toneOf(look))]));
  const geometryOfWant = (w: Want): THREE.BufferGeometry | null => {
    if (w.model.startsWith("kit:")) {
      const parts = gunParts();
      if (!parts) return null;
      const key = `gun:${w.model}:${w.optic ?? 0}`;
      let gun = COMPOSED.get(key);
      if (!gun) { gun = gunGeometry(parts, w.model.slice(4), w.optic) ?? undefined; if (gun) COMPOSED.set(key, gun); }
      return gun ?? null;
    }
    const files = loaded[w.look];
    const hilt = files[`/assets/${w.model}.glb`];
    if (!hilt) return null;
    let made: THREE.BufferGeometry | null | undefined = hilt;
    if (w.blade) {
      const blade = files[`/assets/${w.blade.model}.glb`];
      if (!blade) return null;
      const key = `${w.look}|${w.model}|${w.blade.model}|${w.blade.scale}`;
      made = COMPOSED.get(key);
      if (!made) { made = composeSaber(hilt, w.name!, blade, w.blade.name, w.blade.scale); COMPOSED.set(key, made); }
    }
    // A saber's blade takes its wielder's colour (a Jedi's, a Sith's, the character's own)
    if (base.blade && w.slot === "weapon" && w.name?.startsWith("saber-")) {
      const key = `tint:${base.blade}|${w.look}|${w.model}|${w.blade?.model ?? ""}|${w.blade?.scale ?? 1}`;
      let tinted = COMPOSED.get(key);
      if (!tinted) { tinted = tintGlow(made, base.blade); COMPOSED.set(key, tinted); }
      made = tinted;
    }
    // ... and a soft halo (a paler, wider haze round each blade)
    if (w.slot === "weapon" && w.name?.startsWith("saber-")) {
      const key = `halo:${base.blade ?? ""}|${w.look}|${w.model}|${w.blade?.model ?? ""}|${w.blade?.scale ?? 1}`;
      let haloed = COMPOSED.get(key);
      if (!haloed) { haloed = withHalo(made); COMPOSED.set(key, haloed); }
      made = haloed;
    }
    return made;
  };
  // A droid's customizations (the items fitted to it) are models of the catalogue, loaded and fixed to its body
  const moduleFiles = (modules ?? []).map((n) => { const ref = itemRef(n); const path = ref && !ref.model.includes(":") ? assetPath(ref.model) : undefined; return path && ref ? { name: ref.model, url: `/assets/${path}.glb` } : undefined; }).filter((m): m is { name: string; url: string } => !!m);
  const moduleGeo = useModels(moduleFiles.map((m) => m.url), "centre");
  const modulesReady = moduleFiles.length > 0 && moduleFiles.every((m) => moduleGeo[m.url]);
  const ready = wants.length > 0 && wants.every((w) => geometryOfWant(w));
  // (the party's gun, for its first-person view)
  const partyGun = me && ready ? wants.find((w) => w.slot === "weapon") : undefined;
  const partyGunGeo = partyGun ? geometryOfWant(partyGun) : null;
  useEffect(() => {
    if (!me) return;
    const hand = base.hold;
    PARTY_GUN.current = partyGun && partyGunGeo && (hand === "rifle" || hand === "pistol") ? { geometry: partyGunGeo, scale: partyGun.scale, eye: partyGun.eye, pistol: hand === "pistol" } : null;
  }, [me, partyGun, partyGunGeo, base.hold]);
  const spec = ready
    ? figureSpec(kind, name, { role, creature, species, size, looks, party: me ? party : undefined, player: me, gear, unarmed, wield, kit: kitAsked, attach: wants.map((w) => ({ id: (w.optic ? `${w.model}+scope${w.optic}` : "") + (w.blade ? `${w.model}+${w.blade.name}x${w.blade.scale}` : w.model) + (base.blade && w.name?.startsWith("saber-") ? `~${base.blade}` : ""), slot: w.slot, scale: w.scale, grip: w.grip, offHand: w.offHand, muzzle: w.muzzle, eye: w.eye, name: w.name, geometry: geometryOfWant(w)! })) })
    : modulesReady
      ? figureSpec(kind, name, { role, creature, species, size, looks, modules: moduleFiles.map((m) => ({ name: m.name, geometry: moduleGeo[m.url]! })) })
      : base;
  return (
    <group scale={spec.scale ?? (large ? 1.5 : 1)}>
      {/* a rider's ring is the mount's (a droid's is its size's footprint, whatever it is scaled to) */}
      {!riding && !crew && (
        <mesh ref={ringMesh} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} scale={spec.scale ? (spec.foot ?? 1) / spec.scale : 1}>
          <ringGeometry args={[0.34, 0.44, 24]} />
          <meshBasicMaterial color={ring} />
        </mesh>
      )}
      {spec.form === "droideka" ? <Droideka id={spec.key} build={spec.build} deployed={fighting} fit={spec.scale} /> : <Mover id={spec.key} build={spec.build} fit={spec.scale} camber={spec.camber} gait={riding ? "ride" : spec.gait} wave={riding ? undefined : spec.wave} ball={spec.ball} wheel={spec.wheel} fur={spec.fur} seat={seat} ring={ringMesh} hold={crew ? "none" : base.hold} saber={base.saber} kit={base.kit} fighting={fighting} crew={crew} persona={persona} turn={riding || crew ? undefined : turn} />}
      {marker && (
        <mesh position={[0, Math.max(1.55, spec.height + 0.3), 0]}>
          <octahedronGeometry args={[0.12]} />
          <meshBasicMaterial color="#facc15" />
        </mesh>
      )}
    </group>
  );
}

// ---------------------------------------------------------------------------------------------
// Buildings and settlements as seen from above a settlement or a planet: small models of a few
// units across, by what kind of place each is, in the colour of the world's walls.
// ---------------------------------------------------------------------------------------------

function domeOn(k: Kit, at: V3, r: number, color: string, rim = true) {
  const profile: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const t = (i / 8) * (Math.PI / 2);
    profile.push([Math.cos(t) * r, Math.sin(t) * r * 0.9]);
  }
  k.lathe(profile, color, { at, seg: 24 });
  if (rim) k.torus(r, r * 0.05, shade(color, 0.8), { at: [at[0], at[1] + r * 0.03, at[2]], rot: [Math.PI / 2, 0, 0], seg: [6, 24] });
}
function vaporator(k: Kit, at: V3, h = 2.2) {
  k.lathe([[0.14, 0], [0.1, 0.1], [0.06, h * 0.5], [0.08, h * 0.52], [0.04, h], [0, h + 0.08]], "#d7d2c4", { at, seg: 10, finish: "sheen" });
  for (let i = 0; i < 3; i++) k.box([0.36, 0.03, 0.05], "#d7d2c4", { at: [at[0] + Math.cos(i * 2.1) * 0.1, at[1] + h * 0.72, at[2] + Math.sin(i * 2.1) * 0.1], rot: [0, -i * 2.1, 0], finish: "sheen" });
}
function tower(k: Kit, at: V3, r: number, h: number, color: string) {
  k.lathe([[r * 1.15, 0], [r * 1.15, 0.1], [r, 0.2], [r * 0.9, h], [r * 1.1, h + 0.05], [r * 1.1, h + 0.15], [r * 0.6, h + 0.35], [0, h + 0.5]], color, { at, seg: 18 });
  for (let i = 0; i < 3; i++) k.box([r * 0.5, 0.1, 0.04], "#ffd98a", { at: [at[0] + Math.sin(i * 2.1) * r * 0.93, at[1] + h * 0.6, at[2] + Math.cos(i * 2.1) * r * 0.93], rot: [0, i * 2.1, 0], finish: "glow" });
}
function rocks(k: Kit, list: [number, number, number, string?][]) {
  list.forEach(([x, z, r, c], i) => k.blob(r, c ?? C.rock, { at: [x, r * 0.55, z], seed: i * 3 + 1, rough: 0.32, squash: [1, 0.8, 1] }));
}
function hullWreck(k: Kit, color = "#8b9299") {
  k.group([0, 0.4, 0], [0.25, 0.5, 0.2], undefined, () => {
    hullAlongX(k, [[0.2, -1.4], [0.65, -1.2], [0.72, 0], [0.6, 1.0], [0.2, 1.5], [0, 1.55]], color, { at: [0, 0.2, 0] });
    k.box([1.2, 0.08, 0.9], "#59636d", { at: [0.2, 0.6, 0.9], rot: [0.4, 0, 0], round: 0.03 });
    k.box([0.5, 0.3, 0.5], "#2b2b2b", { at: [-0.6, 0.0, -0.4], round: 0.05 });
  });
}

export function BuildingModel({ type, wall }: { type: string; wall: string }) {
  // (a landing bay holds the starship kit's freighter once it is in, drawn on its own; the old procedural one until then)
  useShipParts();
  const bay = BAY_TYPES.test(type);
  const kit = bay && !!shipParts()?.[BAY_SHIP];
  return (
    <>
      <Model id={`bldg:${type}:${wall}:${kit ? "kit" : ""}`} build={(k) => buildBuilding(k, type, wall, kit)} />
      {kit && <BayShip />}
    </>
  );
}
const BAY_TYPES = /spaceport|landing|docking|speeder platform/;
const BAY_SHIP = "ship_civilian_medium";
// The freighter in a round landing bay: a building's model is a token, not drawn to the street's scale, so the ship is fitted to the bay's pit
// (the saucer freighter, 3 long and at most 2.4 across, set down on its floor and turned a little) rather than drawn at its real size
function BayShip() {
  const kit = SHIP_KIT[BAY_SHIP];
  const s = Math.min(3 / kit.length, 2.4 / kit.beam);
  return (
    <group position={[0, 0.12, 0]} rotation={[0, 0.6, 0]}>
      <KitHull ship={{ size: "Medium", role: "freighter", status: "landed", name: "bay freighter" }} name={BAY_SHIP} s={s} />
    </group>
  );
}

function buildBuilding(k: Kit, type: string, wall: string, kitShip = false) {
  const trim = shade(wall, 0.75);
  if (/cantina/.test(type)) {
    // A great dome with smaller ones round it, an arched way in under a lit sign, vaporators
    domeOn(k, [0, 0, 0], 1.5, wall);
    domeOn(k, [1.35, 0, 0.75], 0.8, wall);
    domeOn(k, [-1.1, 0, 0.9], 0.6, wall);
    const arch = archShape(0.7, 0.9);
    k.extrude(arch, 0.5, "#3a2c20", { at: [0, 0, 1.15] });
    k.box([0.6, 0.14, 0.06], C.glow, { at: [0, 1.05, 1.42], round: 0.03, finish: "glow" });
    vaporator(k, [-1.3, 0, -0.9]);
    return;
  }
  if (BAY_TYPES.test(type)) {
    // A round bay sunk into the ground, ringed with lights, a control tower, a ship in it (BayShip, the kit's, when it is in)
    k.lathe([[2.4, 0], [2.4, 0.45], [2.2, 0.5], [2.15, 0.12], [0, 0.12]], /docking/.test(type) ? C.steel : wall, { seg: 36 });
    k.cyl(2.12, 0.02, "#2c333b", { at: [0, 0.13, 0], seg: 36 });
    k.torus(1.8, 0.03, C.amber, { at: [0, 0.15, 0], rot: [Math.PI / 2, 0, 0], seg: [4, 40], finish: "glow" });
    for (let i = 0; i < 8; i++) k.sphere(0.07, "#ff5a5a", { at: [Math.cos(i * 0.785) * 2.3, 0.5, Math.sin(i * 0.785) * 2.3], finish: "glow", seg: [6, 4] });
    if (/spaceport|docking/.test(type)) tower(k, [2.2, 0, -2.0], 0.36, 2.4, /docking/.test(type) ? C.steel : wall);
    if (!kitShip) k.group([0, 0.4, 0], [0, 0.6, 0], 0.5, () => buildShip(k, "freighter", false, false, "#b9b1a0"));
    return;
  }
  if (/market|promenade/.test(type)) {
    for (const [x, z, c] of [[-0.9, -0.8, "#c8663a"], [0.9, -0.7, "#e8dcc0"], [-0.8, 0.9, "#4f8a8b"], [0.9, 0.9, "#a1495a"]] as [number, number, string][]) {
      k.box([1.0, 0.6, 0.9], wall, { at: [x, 0.3, z], round: 0.08 });
      k.cyl(0.7, 1.15, c, { at: [x, 0.62, z], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, open: true, seg: 14, finish: "cloth", scale: [0.5, 1, 1] });
    }
    return;
  }
  if (/garrison|command post|operations|gate/.test(type)) {
    if (/gate/.test(type)) {
      const gate = archShape(1.6, 1.6);
      const outer = archShape(2.8, 2.1);
      outer.holes.push(gate);
      k.extrude(outer, 0.8, wall, { at: [0, 0, -0.4], bevel: 0.05 });
      k.box([1.5, 1.3, 0.1], C.amber, { at: [0, 0.65, 0], finish: "glow" });
      return;
    }
    // A low bunker curving up to a gun deck, with turrets, a mast and a lit door
    k.lathe([[2.1, 0], [2.1, 0.15], [1.9, 0.6], [1.6, 1.0], [1.5, 1.1], [0, 1.12]], "#59636d", { seg: 28, finish: "sheen" });
    k.lathe([[0.9, 1.1], [0.9, 1.5], [0.7, 1.75], [0, 1.78]], "#4a545f", { seg: 20, finish: "sheen" });
    for (const [x, z, r] of [[-1.2, 1.0, 0], [1.2, -1.0, Math.PI]]) {
      k.sphere(0.3, "#2f363d", { at: [x, 1.1, z], half: true, finish: "sheen" });
      k.cyl(0.05, 0.8, "#2f363d", { at: [x + Math.sin(r) * 0.4, 1.2, z + Math.cos(r) * 0.4], rot: [Math.PI / 2, 0, 0], seg: 8 });
    }
    vaporator(k, [0.3, 1.75, 0.2], 1.4);
    k.extrude(archShape(0.8, 0.9), 0.3, C.red, { at: [0, 0, 1.85], finish: "glow" });
    return;
  }
  if (/medcenter/.test(type)) {
    upright(k, planRect(2.8, 2.0, 0.6), 1.5, "#e9edf0", { bevel: 0.06 });
    domeOn(k, [0, 1.5, 0], 0.85, "#e9edf0");
    upright(k, planRect(2.84, 2.04, 0.62), 0.2, C.glow, { y: 0.9, finish: "glow" });
    return;
  }
  if (/workshop|engineering/.test(type)) {
    const color = /engineering/.test(type) ? C.steel : wall;
    upright(k, planRect(2.6, 2.0, 0.3), 1.1, color, { bevel: 0.05 });
    k.cyl(1.0, 2.6, shade(color, 0.85), { at: [0, 1.1, 0], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 16, scale: [0.6, 1, 1] });
    k.cyl(0.5, 1.4, "#59636d", { at: [1.7, 0.7, 0.5], seg: 16, finish: "sheen" });
    k.cyl(0.2, 1.0, "#3b3f45", { at: [-0.8, 2.0, -0.5], seg: 12, finish: "sheen" });
    k.extrude(archShape(1.0, 0.9), 0.06, C.amber, { at: [0, 0, 1.0], finish: "glow" });
    return;
  }
  if (/residences|habitat/.test(type)) {
    upright(k, planRect(1.6, 1.8, 0.4), 1.2, wall, { at: [-0.6, 0, 0], bevel: 0.05 });
    upright(k, planRect(1.4, 1.4, 0.5), 2.0, wall, { at: [0.8, 0, -0.3], bevel: 0.05 });
    domeOn(k, [0.8, 2.0, -0.3], 0.6, wall);
    domeOn(k, [-0.6, 1.2, 0], 0.5, wall);
    for (let i = 0; i < 3; i++) k.box([0.3, 0.2, 0.05], "#ffd98a", { at: [0.8, 0.5 + i * 0.55, 0.42], round: 0.05, finish: "glow" });
    return;
  }
  if (/palace/.test(type)) {
    k.lathe([[2.3, 0], [2.3, 0.9], [2.2, 1.0], [0, 1.0]], wall, { seg: 32 });
    domeOn(k, [0, 1.0, 0], 1.6, wall);
    for (const [x, z] of [[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]]) tower(k, [x, 0, z], 0.35, 2.4, wall);
    k.extrude(archShape(0.9, 1.2), 0.4, "#3a2c20", { at: [0, 0, 2.1] });
    k.torus(2.3, 0.06, trim, { at: [0, 0.9, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 40] });
    return;
  }
  if (/estates|manor/.test(type)) {
    // A great house with a tiled roof and a tower, in a walled garden with a gate
    upright(k, planRect(3.4, 3.0, 0.1), 0.32, "#8a8478", { y: 0 });
    upright(k, planRect(3.0, 2.6, 0.1), 0.02, "#5a8a4a", { y: 0.32 });
    upright(k, planRect(1.8, 1.2, 0.2), 0.9, wall, { at: [0, 0, -0.4], y: 0.34, bevel: 0.04 });
    k.cone(1.15, 0.7, "#8a4a3a", { at: [0, 1.58, -0.4], seg: 4, rot: [0, Math.PI / 4, 0] });
    tower(k, [0.95, 0.34, -0.9], 0.22, 1.5, wall);
    for (const [x, z] of [[-1.4, 1.2], [-1.0, 1.25], [1.0, 1.2], [1.4, 1.25]]) k.blob(0.2, "#3f7d3a", { at: [x, 0.5, z], smooth: true, rough: 0.15, seed: x * 3 });
    k.box([0.5, 0.3, 0.08], C.gold, { at: [0, 0.5, 1.5], round: 0.03, finish: "sheen" });
    return;
  }
  if (/junkyard|scrap/.test(type)) {
    // Heaps of scrap, a crane and stacked containers
    rocks(k, [[-1.0, -0.6, 0.9, "#6a5a4a"], [1.0, 0.6, 0.8, "#59636d"], [0.2, 1.1, 0.5, "#7a5a3a"]]);
    for (const [x, z, c, y] of [[-1.5, 1.0, "#a1495a", 0], [-1.5, 1.0, "#4f8a8b", 0.5], [1.7, -0.8, "#c8663a", 0]] as [number, number, string, number][]) k.box([1.0, 0.5, 0.5], c, { at: [x, 0.25 + y, z], round: 0.02 });
    k.cyl(0.06, 2.2, C.steelDark, { at: [0.4, 1.1, -1.0], seg: 8, finish: "sheen" });
    k.rod([0.4, 2.2, -1.0], [1.5, 1.6, -0.4], 0.04, C.amber, { finish: "sheen" });
    k.box([0.18, 0.18, 0.18], C.steelDark, { at: [1.5, 1.4, -0.4], finish: "sheen" });
    return;
  }
  if (/tenements/.test(type)) {
    for (const [x, z, h] of [[-0.9, 0, 2.0], [0.2, -0.3, 2.6], [1.2, 0.2, 1.6]]) {
      upright(k, planRect(0.9, 1.2, 0.1), h, wall, { at: [x, 0, z], bevel: 0.03 });
      for (let i = 0; i < Math.floor(h / 0.5); i++) k.box([0.2, 0.14, 0.04], "#ffd98a", { at: [x, 0.3 + i * 0.5, z + 0.62], round: 0.03, finish: i % 3 ? "matte" : "glow" });
    }
    return;
  }
  if (/warehouse|cargo/.test(type)) {
    k.box([3.2, 1.0, 2.0], C.steel, { at: [0, 0.5, 0], round: 0.06, finish: "sheen" });
    k.cyl(1.0, 3.2, "#59636d", { at: [0, 1.0, 0], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 18, finish: "sheen" });
    for (let i = 0; i < 5; i++) k.torus(1.0, 0.03, "#3b4148", { at: [-1.4 + i * 0.7, 1.0, 0], rot: [0, Math.PI / 2, 0], arc: Math.PI, seg: [4, 16] });
    k.box([1.6, 0.9, 0.05], "#2f363d", { at: [0, 0.45, 1.02], round: 0.02 });
    crate(k, [2.0, 0, 0.6], [0.6, 0.6, 0.6], C.olive);
    return;
  }
  if (/archive/.test(type)) {
    tower(k, [0, 0, 0], 1.0, 3.0, wall);
    k.lathe([[1.9, 0], [1.9, 0.45], [1.7, 0.5], [0, 0.5]], wall, { seg: 28 });
    return;
  }
  if (/hideout/.test(type)) {
    k.sphere(1.4, "#3b3f45", { at: [0, -0.4, 0], theta: [0, 1.2], seg: [20, 8] });
    k.extrude(archShape(0.7, 0.6), 0.3, C.red, { at: [0, 0, 1.1], finish: "glow" });
    rocks(k, [[-1.8, 0.8, 0.5], [1.6, -0.9, 0.4]]);
    return;
  }
  if (/camp/.test(type)) {
    for (const [x, z, c] of [[-1, -0.5, "#8a6f4a"], [1, -0.3, "#7a6040"], [0, 1.1, "#96794f"]] as [number, number, string][]) k.cone(0.8, 1.2, c, { at: [x, 0.6, z], seg: 9, finish: "cloth" });
    k.blob(0.18, "#ffb347", { at: [0, 0.18, 0], smooth: true, rough: 0.3, seed: 3, squash: [1, 1.6, 1], finish: "glow" });
    return;
  }
  if (/cave/.test(type)) {
    rocks(k, [[0, 0, 1.9], [1.6, 0.8, 0.9, "#5a5753"], [-1.4, 0.6, 0.7]]);
    k.sphere(0.75, "#0a0a0a", { at: [0, 0.4, 1.5], scale: [1, 0.8, 0.5], seg: [12, 10] });
    return;
  }
  if (/ruin/.test(type)) {
    k.box([3.4, 0.2, 2.6], "#6d6a66", { at: [0, 0.1, 0], round: 0.05 });
    for (const [x, z, h] of [[-1.3, -0.9, 2], [1.3, -0.9, 1.1], [-1.3, 0.9, 0.7], [1.3, 0.9, 1.7], [0, -0.9, 1.4]]) {
      k.lathe([[0.3, 0], [0.3, 0.08], [0.24, 0.14], [0.22, h], [0, h]], "#8a8680", { at: [x, 0.2, z], seg: 12 });
      k.blob(0.2, "#8a8680", { at: [x, 0.2 + h, z], seed: x + z, rough: 0.4, squash: [1, 0.5, 1] });
    }
    k.extrude(archShape(1.0, 1.4), 0.3, "#7e7a74", { at: [0, 0.2, -1.05], bevel: 0.04 });
    rocks(k, [[0.3, 0.5, 0.45]]);
    return;
  }
  if (/wreck/.test(type)) {
    hullWreck(k);
    rocks(k, [[1.6, 1, 0.4, "#3a3835"]]);
    return;
  }
  if (/trailhead/.test(type)) {
    k.cyl(0.08, 1.6, "#8a6f4a", { at: [0, 0.8, 0], seg: 8 });
    k.box([0.9, 0.35, 0.06], "#c9a56e", { at: [0.3, 1.3, 0], round: 0.04 });
    rocks(k, [[-0.8, 0.5, 0.45]]);
    return;
  }
  upright(k, planRect(2.4, 2.2, 0.7), 1.4, wall, { bevel: 0.05 });
  domeOn(k, [0, 1.4, 0], 0.8, wall);
}

export function SettlementModel({ type, wall }: { type: string; wall: string }) {
  return <Model id={`town:${type}:${wall}`} build={(k) => buildSettlement(k, type, wall)} />;
}

function buildSettlement(k: Kit, type: string, wall: string) {
  if (/city/.test(type)) {
    // Spires of different heights on a round plaza, lit windows up their sides
    k.cyl(2.3, 0.2, "#3b4654", { at: [0, 0.1, 0], seg: 32 });
    for (const [i, [x, z, h, r]] of ([[0, 0, 3.4, 0.5], [-1.1, 0.6, 2.2, 0.4], [1, -0.6, 2.6, 0.45], [0.9, 1, 1.5, 0.4], [-0.9, -1, 1.8, 0.35]] as const).entries()) tower(k, [x, 0.2, z], r, h, i % 2 ? "#8a94a3" : "#a3adba");
    k.torus(1.2, 0.05, "#59636d", { at: [0, 1.6, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 30], finish: "sheen" });
    return;
  }
  if (/town/.test(type)) {
    domeOn(k, [0, 0, 0], 1.1, wall);
    domeOn(k, [1.4, 0, 0.5], 0.7, wall);
    domeOn(k, [-1.2, 0, 0.8], 0.8, wall);
    upright(k, planRect(1.2, 0.9, 0.3), 0.8, wall, { at: [0.3, 0, -1.3], bevel: 0.04 });
    vaporator(k, [-0.6, 0, -1.2]);
    return;
  }
  if (/outpost/.test(type)) {
    k.lathe([[1.6, 0], [1.6, 0.2], [1.3, 0.9], [1.0, 1.05], [0, 1.08]], "#59636d", { seg: 24, finish: "sheen" });
    vaporator(k, [0, 1.05, 0], 2.0);
    crate(k, [1.9, 0, 0], [0.8, 0.6, 0.8], C.olive);
    k.cyl(0.8, 0.16, "#2c333b", { at: [-2, 0.08, 0.6], seg: 20 });
    return;
  }
  if (/station/.test(type)) {
    k.torus(1.8, 0.28, C.steel, { at: [0, 1.4, 0], rot: [Math.PI / 2.4, 0, 0], seg: [12, 40], finish: "sheen" });
    for (let i = 0; i < 4; i++) k.cyl(0.05, 1.8, "#59636d", { at: [0, 1.4, 0], rot: [Math.PI / 2.4, i * 0.785, Math.PI / 2], seg: 6 });
    k.lathe([[0.3, 0.2], [0.5, 0.5], [0.5, 2.3], [0.3, 2.6], [0, 2.7]], "#a3adba", { seg: 18, finish: "sheen" });
    k.sphere(0.1, "#ff5a5a", { at: [0, 2.75, 0], finish: "glow", seg: [8, 6] });
    return;
  }
  if (/cave/.test(type)) {
    rocks(k, [[0, 0, 1.6], [1.5, 0.5, 1, "#5a5753"], [-1.3, 0.9, 0.8]]);
    k.sphere(0.6, "#0a0a0a", { at: [0.2, 0.4, 1.3], scale: [1, 0.8, 0.5], seg: [12, 10] });
    return;
  }
  if (/ruin/.test(type)) return buildBuilding(k, "ruin", wall);
  if (/crash/.test(type)) {
    hullWreck(k);
    k.box([0.8, 0.2, 0.5], "#59636d", { at: [1.8, 0.1, 1.2], rot: [0, 0.5, 0.2], round: 0.03 });
    k.blob(0.2, "#ffb347", { at: [-1.6, 0.25, -0.5], smooth: true, rough: 0.3, seed: 2, squash: [1, 1.5, 1], finish: "glow" });
    return;
  }
  if (/camp/.test(type)) return buildBuilding(k, "camp", wall);
  domeOn(k, [0, 0, 0], 1.4, wall);
}

// ---------------------------------------------------------------------------------------------
// Curved pieces for a round room's ring (2026-11-06, the user: "curved shelving matching the room radius around the edge"): a shelf, rack, cabinet or
// counter that stands on the ring of squares inside a round or oval room's curve (shared/logic findSpot) is drawn as an arc of the curve over the
// angle its squares take up, instead of the straight piece: a back panel on the curve, three shelves (a counter: a solid front and a top), end panels.
// Drawn in the room's frame (its north-west corner at the origin); an oval room's ellipse is the unit circle scaled to its two half widths.
export const curvedKind = (name: string): "shelf" | "counter" | undefined =>
  /counter|bar\b|desk/i.test(name) ? "counter" : /shelf|shelving|rack|cabinet|bookcase|curio|bin|bolts/i.test(name) ? "shelf" : undefined;
// The angles the piece spans about the room's middle (radians, about +y from +x toward +z), or none when it is not on the ring
export function ringSpan(a: { x: number; y: number; w: number; h: number }, width: number, height: number): [number, number] | undefined {
  const cx = width / 2;
  const cz = height / 2;
  const corners = [[a.x, a.y], [a.x + a.w, a.y], [a.x, a.y + a.h], [a.x + a.w, a.y + a.h]].map(([x, z]) => Math.atan2(z - cz, x - cx));
  const mid = Math.atan2(a.y + a.h / 2 - cz, a.x + a.w / 2 - cx);
  const rel = corners.map((t) => Math.atan2(Math.sin(t - mid), Math.cos(t - mid)));
  const lo = Math.min(...rel);
  const hi = Math.max(...rel);
  if (hi - lo > Math.PI * 0.9) return undefined;
  return [mid + lo, mid + hi];
}
export function CurvedPiece({ kind, span, width, height, color, trim }: { kind: "shelf" | "counter"; span: [number, number]; width: number; height: number; color: string; trim: string }) {
  const rx = width / 2;
  const rz = height / 2;
  const R = Math.min(rx, rz);
  const depth = kind === "counter" ? 0.55 : 0.42;
  // (from the curve's inside face, the wall's thickness in)
  const outer = 1 - 0.1 / R;
  const inner = 1 - (0.1 + depth) / R;
  const tall = kind === "counter" ? 1.05 : 1.75;
  const [t0, t1] = span;
  // three.js measures a cylinder's theta from +z toward +x; the span is from +x toward +z
  const thetaStart = Math.PI / 2 - t1;
  const thetaLength = t1 - t0;
  const geo = useMemo(() => {
    const back = new THREE.CylinderGeometry(outer, outer, tall, 24, 1, true, thetaStart, thetaLength).translate(0, tall / 2, 0);
    const parts: THREE.BufferGeometry[] = [back];
    const board = (y: number, th: number) => {
      const shape = new THREE.Shape();
      const n = 24;
      for (let i = 0; i <= n; i++) { const t = t0 + (i / n) * (t1 - t0); shape[i ? "lineTo" : "moveTo"](Math.cos(t) * outer, Math.sin(t) * outer); }
      for (let i = n; i >= 0; i--) { const t = t0 + (i / n) * (t1 - t0); shape.lineTo(Math.cos(t) * inner, Math.sin(t) * inner); }
      return new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y + th, 0);
    };
    if (kind === "counter") {
      parts.push(board(tall - 0.06, 0.06), new THREE.CylinderGeometry(inner, inner, tall - 0.06, 24, 1, true, thetaStart, thetaLength).translate(0, (tall - 0.06) / 2, 0));
    } else {
      for (const y of [0.05, 0.62, 1.18, tall - 0.04]) parts.push(board(y, 0.04));
    }
    // (an end panel at each end of the arc)
    for (const t of [t0, t1]) {
      const mid = (outer + inner) / 2;
      // (in the unit circle's frame, so its thickness is 4 cm once scaled to the room)
      parts.push(new THREE.BoxGeometry(0.04 / R, tall, outer - inner).rotateY(Math.PI / 2 - t).translate(Math.cos(t) * mid, tall / 2, Math.sin(t) * mid));
    }
    return mergeGeometries(parts.map((g) => g.toNonIndexed())) ?? undefined;
  }, [kind, t0, t1, outer, inner, tall, R]);
  return (
    <group position={[rx, 0, rz]} scale={[rx, 1, rz]}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color={color} roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      {kind === "counter" && (
        <mesh position={[0, 0.06, 0]}>
          <cylinderGeometry args={[inner * 0.999, inner * 0.999, 0.12, 24, 1, true, thetaStart, thetaLength]} />
          <meshStandardMaterial color={trim} roughness={0.5} metalness={0.4} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
