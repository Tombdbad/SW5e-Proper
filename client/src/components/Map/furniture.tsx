// Furniture and what stands in a room (buildFurniture), lamps and the odd pieces of a street (buildDecor). Moved out of models.tsx on 2026-12-28.
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { create } from "zustand";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { skinOf, type RoomLook } from "./interiors/wealth";
import { useModels } from "./interiors/assets";
import { codeTurn, extraSpots, extrasOf, fitPiece, isBaked, maxHeightOf, pieceOf, stretches, type PackId } from "./interiors/packs";
import type { Tone } from "./interiors/tones";
import { archParts, useArchParts, modParts, useModParts } from "./interiors/body";
import { MOD_REGIONS, MOD_TEXTURED, TIMBER_REGIONS, type ExtPack } from "./interiors/modular";
import { archColour, ARCH_FINISH } from "./interiors/architecture";
import { BellyRamp, ParkedStarfighter, shipMakeOf, TacticalDisplay } from "./shipModels";
import { type V3, type Finish, Kit, Model, shade, mix, C, planShape, planRect, upright, slab, shell, stool, bottle, drum, crate, screen } from "./kit";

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
export const modColour = (look: { finish: string; colour?: string } | undefined, base: string) => (look?.colour ?? (look && MOD_TEXTURED.has(look.finish) ? mix(base, "#ffffff", 0.5) : base));
export const MOD_BASE: Record<number, Finish> = { 0: "matte", 1: "matte", 2: "glow", 3: "sheen", 4: "matte", 5: "matte", 6: "matte" };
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
