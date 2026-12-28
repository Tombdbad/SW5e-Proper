// The pieces a building is put together from in the street and indoors: the kit's walls, its doors, round rooms and curved pieces. Moved out of models.tsx on 2026-12-28.
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { boxUV, surfaceMaterial, WALL_TILE, wallMaterial, type WallSet } from "./surfaces";
import { usePackNamed } from "./packs";
import { archParts, useArchParts, modParts, useModParts, modIntParts, useModIntParts } from "./interiors/body";
import { INTERIOR_LOOK, drumDoorBay, type ExtPack, type InteriorStyle } from "./interiors/modular";
import { archColour, storeyPlan, bayAt, baysFor, bayFit, turnFor, ARCH_STOREY, type Placed } from "./interiors/architecture";
import { holeOf, layAlong, openingHalf, openingSpans, shellAlong, type Bend } from "./interiors/Walls";
import { outline, outlineOf, type Outline } from "@shared/logic/footprint";
import { type V3, FINISHES, MATERIALS, roundedRect, archShape, Kit, type Baked, useModel, Model, Meshes, shade, C, planRect, upright, shell, drum, type Style, r2, TexturedBody, DOOR_OPEN_SECONDS, DOOR_W, DOOR_H, doorShape, WINDOW_REACH } from "./kit";
import { ArchPiece, modColour, MOD_BASE, ModPiece } from "./furniture";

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
    return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))) ?? undefined;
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
