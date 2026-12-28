// The architecture families of the local map (2026-11-05; the user: "the buildings and rooms we have in game are all very similar in shape and appearance ... kit pieces in
// Mixar"). A building the player walks round was one rounded footprint pushed up into a box with a slab roof, its look five values (models.tsx `styleOf`); what stands on its roof
// and what frames its ways in now come from seven families of building, by the world it stands on (tools/refs/architecture.md): the pieces are made in Blender
// (tools/blender/build-architecture.py -> figures/architecture.glb) and drawn by furniture.tsx `ArchPiece`. Pure: nothing here draws (tests/interiors/architecture.test.ts).
import { climbAt } from "@shared/logic";

export type Family = "adobe" | "domed" | "deco" | "polar" | "timber" | "hull" | "bunker";

// What each world builds: Tatooine's adobe, Naboo's and Jedha's domes and minarets, Coruscant's deco setbacks, Hoth's buried hatches, Endor's and Kashyyyk's thatch and timber,
// Kamino's, Bespin's and the stations' blisters, Mustafar's and Utapau's bunkers
const OF_BIOME: Record<string, Family> = {
  desert: "adobe", temperate: "domed", urban: "deco", ice: "polar", forest: "timber", jungle: "timber", swamp: "timber",
  ocean: "hull", "gas giant": "hull", station: "hull", volcanic: "bunker", barren: "bunker",
};
// The buildings of rank take the grand look of a world that has one: a palace or a great house of the desert is a domed hall like Jabba's
const GRAND = /palace|estates|manor|archive|temple/;

export function familyOf(biome: string, buildingType = ""): Family {
  if (/starship|station/.test(buildingType)) return "hull";
  const own = OF_BIOME[biome] ?? "adobe";
  return own === "adobe" && GRAND.test(buildingType) ? "domed" : own;
}

// What stands on a room's roof, by the family and by a number from the room (a room's index): a name of the kit, the size of its footprint it takes (of the room's smaller side;
// the kit's crowns are about 2 across) and where it stands (the middle, or a corner). Null where the old roof clutter stays
export interface Crown { piece: string; fit: number; corner?: boolean }
const CROWNS: Record<Family, (Crown | null)[]> = {
  adobe: [{ piece: "crown_adobe", fit: 0.4 }, null, { piece: "crown_adobe", fit: 0.3, corner: true }],
  domed: [{ piece: "crown_domed", fit: 0.4 }, { piece: "crown_minaret", fit: 0.16, corner: true }, { piece: "crown_domed", fit: 0.28, corner: true }],
  deco: [{ piece: "crown_deco", fit: 0.4 }, null, { piece: "crown_deco", fit: 0.3 }],
  polar: [{ piece: "crown_polar", fit: 0.45 }, null, { piece: "crown_polar", fit: 0.35, corner: true }],
  timber: [{ piece: "crown_timber", fit: 0.4 }, null, { piece: "crown_timber", fit: 0.32, corner: true }],
  hull: [{ piece: "crown_hull", fit: 0.4 }, null, { piece: "crown_hull", fit: 0.3, corner: true }],
  bunker: [{ piece: "crown_bunker", fit: 0.42 }, null, { piece: "crown_bunker", fit: 0.3, corner: true }],
};
// (a room too small for a crown keeps the old roof: it would fill the roof)
export const MIN_CROWN_SIDE = 3;
export function crownOf(family: Family, n: number, side: number): Crown | null {
  if (side < MIN_CROWN_SIDE) return null;
  const list = CROWNS[family];
  return list[((n % list.length) + list.length) % list.length];
}

// The frame round a way in from outside
export const portalOf = (family: Family): string => ({ adobe: "portal_adobe", domed: "portal_domed", deco: "portal_deco", polar: "portal_polar", timber: "portal_timber", hull: "portal_hull", bunker: "portal_polar" })[family];

// The colour and finish of each region of a piece (the kit's `_REGION`): 0 body takes the wall's colour, 1 trim a shade darker, 2 glow, 3 dark glass and slits, 4 timber and thatch
// (2026-11-05, the tree villages: 5 leaf, the canopies and needle cards, cut out by the leaf finish; 6 thatch on a piece that also has timber)
export const ARCH_FINISH: Record<number, "matte" | "sheen" | "glow" | "leaf"> = { 0: "matte", 1: "matte", 2: "glow", 3: "sheen", 4: "matte", 5: "leaf", 6: "matte" };
export function archColour(region: number, wall: string, shade: (c: string, k: number) => string, thatch = false): string {
  if (region === 0) return wall;
  if (region === 1) return shade(wall, 0.68);
  if (region === 2) return "#ffd98a";
  if (region === 3) return "#10141a";
  if (region === 5) return "#3d5a2a";
  if (region === 6) return "#a88e55";
  return thatch ? "#b59a5c" : "#6e4d2e";
}

// ---- Round rooms in bays, their gantries, gates and ramps (2026-11-05; the user: "ramps with radii that fit the round gantries ... logic that adapts
// these as required for procedural generation", and "gantries must follow the same rule as building walls/windows/doors when adjoining other gantries
// that have balustrades, or ramps that adjoin a lower layer to the floor of an upper layer - the balustrades/floor that block the entry must be cut away").
// The kit's pieces for a round room of radius 4 (tools/blender/build-architecture.py) are all built centred at the front (angle pi/2; x = cos, z = sin)
// with their origin at the circle's centre, so a piece goes at an angle by turning it pi/2 - angle about y. A storey is 16 wall bays of 22.5 degrees
// (`drum_bay_r4` window, `_blank_`, `_door_`; adobe `adobe_bay_*` and its parapet `adobe_lip_r4`), a gantry ring is 8 arcs of 45 degrees one storey up
// (`gantry_arc_r4`, `gantry_arc_gate_r4`, `gantry_end_r4`), and a ramp round the room is 6 segments of 22.5 degrees a storey (`ramp_arc_r4` metal under
// the gantry, `ramp_stone_arc_r4` stone against an adobe wall). Pure: tests/interiors/architecture.test.ts.
export const BAYS = 16;
export const BAY = (2 * Math.PI) / BAYS;
export const ARCS = 8;
export const ARC = (2 * Math.PI) / ARCS;
export const RAMP_STEPS = 6;
export const RAMP_SEG = Math.PI / 8;
export const ARCH_STOREY = 3.4;
// (the clear height a figure needs under a deck, and the depth of the gantry from its deck to the foot of its fascia)
export const HEADROOM = 2.2;
const GANTRY_DEPTH = 0.32;
export interface Placed { piece: string; angle: number; y: number; mirror?: boolean }
const TAU = 2 * Math.PI;
const norm = (a: number) => ((a % TAU) + TAU) % TAU;
// the turn about y that puts a piece built at the front at this angle
export const turnFor = (angle: number) => Math.PI / 2 - angle;
// bay k is centred at k * BAY; arc i at pi/2 + i * ARC (its edges are half an arc either side)
export const bayAt = (angle: number, n = BAYS) => ((Math.round(norm(angle) / (TAU / n)) % n) + n) % n;
export const arcCentre = (i: number) => Math.PI / 2 + i * ARC;
const arcAt = (angle: number) => ((Math.round((norm(angle) - Math.PI / 2) / ARC) % ARCS) + ARCS) % ARCS;
// (an arc edge: a ramp's top or a gap's end lies on one)
const arcEdge = (angle: number) => Math.PI / 2 + ARC / 2 + Math.round((norm(angle) - Math.PI / 2 - ARC / 2) / ARC) * ARC;

// (a bay edge: a stone ramp's top lies on one, so that the parapet it comes up through is one whole bay's lip)
const bayEdge = (angle: number) => BAY / 2 + Math.round((norm(angle) - BAY / 2) / BAY) * BAY;
// A ramp of `steps` segments wound round the room, its top at `top`, climbing toward the larger angle (`dir` 1) or the smaller (-1, the piece mirrored),
// its foot at height `base`: each segment's centre angle and the height of its lower end. A metal ramp's top is taken to the nearest gantry arc's edge
// (where it meets the deck), a stone ramp's to the nearest bay's edge (where it comes up through the parapet)
export interface Ramp { top: number; dir: 1 | -1; base?: number; steps?: number; piece?: string }
export function rampPlan(r: Ramp): Placed[] {
  const steps = r.steps ?? RAMP_STEPS;
  const top = /stone/.test(r.piece ?? "") ? bayEdge(r.top) : arcEdge(r.top);
  const rise = ARCH_STOREY / RAMP_STEPS;
  const out: Placed[] = [];
  for (let k = 0; k < steps; k++) {
    const angle = top - r.dir * (steps - k - 0.5) * RAMP_SEG;
    out.push({ piece: r.piece ?? "ramp_arc_r4", angle: norm(angle), y: (r.base ?? 0) + k * rise, ...(r.dir < 0 ? { mirror: true } : {}) });
  }
  return out;
}

// The gantry ring one storey up a round room: an arc where a bridge, a tube or a neighbour's gantry joins it (`gates`, angles: each taken to its arc's
// middle) is a gate arc, its rail and lip cut away; the arcs over a ramp's upper run, where a figure on the ramp would not clear the deck, are left out
// (the ramp's top meets the deck with nothing across it); where the ring then stops over the ramp's lower run, a rail closes the end. `level` is the
// gantry's height (a storey by default) and the ramps' bases are their own.
export function gantryPlan(gates: number[], ramps: Ramp[] = [], level = ARCH_STOREY): Placed[] {
  const gone = new Set<number>();
  const rise = ARCH_STOREY / RAMP_STEPS;
  const ends: { edge: number; side: 1 | -1 }[] = [];
  for (const r of ramps) {
    const run = rampPlan(r);
    let lowestCut = -1;
    run.forEach((seg, k) => {
      // (the highest point of this segment against the underside of the deck)
      const high = seg.y + rise;
      if (level - GANTRY_DEPTH - high >= HEADROOM) return;
      lowestCut = lowestCut < 0 ? k : Math.min(lowestCut, k);
      // every arc this segment lies under is cut (a segment is half an arc: it lies under the arc whose span holds its middle)
      gone.add(arcAt(seg.angle));
    });
    // the far end of the gap: the edge of the last arc left standing on the ramp's lower side
    if (lowestCut >= 0) {
      const foot = run[lowestCut];
      const i = arcAt(foot.angle);
      ends.push({ edge: norm(arcCentre(i) - r.dir * (ARC / 2)), side: r.dir });
    }
  }
  const gateArcs = new Set(gates.map(arcAt));
  const out: Placed[] = [];
  for (let i = 0; i < ARCS; i++) {
    if (gone.has(i)) continue;
    out.push({ piece: gateArcs.has(i) ? "gantry_arc_gate_r4" : "gantry_arc_r4", angle: norm(arcCentre(i)), y: level });
  }
  // (the end rail is built at the start edge of an arc as it stands at the front, angle 3 pi / 8: placed so that edge lies on the gap's edge)
  for (const e of ends) if (!gone.has(arcAt(e.edge - e.side * (ARC / 2)))) out.push({ piece: "gantry_end_r4", angle: norm(e.edge + ARC / 2), y: level });
  return out;
}

// Drums of any radius (2026-11-06, the user: "Round buildings should have logic that allows the rounded wall segments to scale for larger and smaller
// rooms"). The kit's bays are made for a circle of radius 4 in 16 bays; a drum of another radius has as many bays as keeps each about as wide as the
// kit's (a multiple of four, so that bays stand at north, east, south and west, where the planner puts the doors; at least eight), and each bay is
// stretched across to its share of the circle and moved out to the drum's radius: its depth (the wall's thickness), its height and its door stay the
// kit's, a door within an eighth of its width from radius 3 up (at the smallest, 2.5, a quarter wider). Before, the whole kit was scaled by radius / 4, thickening the wall and the doors with it, and only
// radii of 3.75 to 6 took it.
export const KIT_RADIUS = 4;
// (the narrowest bay a door fits in, squares)
const MIN_BAY = 1.35;
export function baysFor(r: number): number {
  let n = Math.max(8, 4 * Math.round(r));
  while (n > 8 && (TAU * r) / n < MIN_BAY) n -= 4;
  return n;
}
// How a kit bay (or anything built for one, a curved portal) is fitted to a drum of radius r in n bays: stretched `across` (x), moved `out` (z) from the
// kit's radius; the bay's outer face (a quarter square out from the circle) meets its neighbours'
export function bayFit(r: number, n = baysFor(r)): { across: number; out: number } {
  return { across: ((r + 0.25) * Math.sin(Math.PI / n)) / ((KIT_RADIUS + 0.25) * Math.sin(Math.PI / BAYS)), out: r - KIT_RADIUS };
}

// A storey of a round room in bays: a door bay wherever a way in or out is (`doors`, angles), else windows in every other bay (`windows`: "alternate", "none");
// `n` bays round it (16, the kit's, by default: baysFor)
export function storeyPlan(doors: number[], y = 0, family: "drum" | "adobe" = "drum", windows: "alternate" | "none" = "alternate", n = BAYS): Placed[] {
  const doorBays = new Set(doors.map((a) => bayAt(a, n)));
  const name = (k: number) => family === "adobe"
    ? doorBays.has(k) ? "adobe_bay_door_r4" : windows === "alternate" && k % 4 === 2 ? "adobe_bay_window_r4" : "adobe_bay_r4"
    : doorBays.has(k) ? "drum_bay_door_r4" : windows === "alternate" && k % 2 ? "drum_bay_r4" : "drum_bay_blank_r4";
  const out: Placed[] = [];
  for (let k = 0; k < n; k++) {
    out.push({ piece: name(k), angle: (k * TAU) / n, y });
    if (doorBays.has(k)) out.push({ piece: family === "adobe" ? "portal_adobe_curved_r4" : "portal_curved_r4", angle: (k * TAU) / n, y });
  }
  return out;
}

// An adobe drum's parapet: a lip on every bay but the one a stone ramp comes up onto the roof over (its top segment), which is cut away
export function parapetPlan(ramps: Ramp[] = [], y = 0): Placed[] {
  const cut = new Set(ramps.map((r) => bayAt(rampPlan(r)[(r.steps ?? RAMP_STEPS) - 1].angle)));
  const out: Placed[] = [];
  for (let k = 0; k < BAYS; k++) if (!cut.has(k)) out.push({ piece: "adobe_lip_r4", angle: k * BAY, y });
  return out;
}

// ---- The great tree of a hut, kept out of the stairwell (2026-11-06, the user: "the placement of the tree with the foliage drawn INSIDE (this is WRONG)") ----
// A hut of a tree village stands against a great tree at one corner of its square (0 north-west, 1 north-east, 2 south-west, 3 south-east: siteAssets GreatTree).
// The corner is the seed's own unless something stands nearer it than at another: a stairwell, a rope bridge or a neighbouring room, given as rectangles in
// the hut's own squares (`clear`); then it is the corner farthest from all of them, and the distance it leaves (`room`) says how big a tree it has room for.
export interface Clear { x0: number; y0: number; x1: number; y1: number }
const gap = (x: number, y: number, r: Clear) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1));
export function treeCorner(w: number, d: number, seed: number, clear: Clear[] = []): { corner: number; room: number } {
  const base = ((Math.round(seed) % 4) + 4) % 4;
  let best = { corner: base, room: Infinity };
  let first = true;
  for (let k = 0; k < 4; k++) {
    const corner = (base + k) % 4;
    const [x, y] = [corner % 2 ? w : 0, corner < 2 ? 0 : d];
    const room = clear.length ? Math.min(...clear.map((r) => gap(x, y, r))) : Infinity;
    if (first || room > best.room + 1e-6) best = { corner, room };
    first = false;
  }
  return best;
}

// ---- A stairwell seen from within (2026-11-29, the user: "Textures are appearing between landings and stairs in stairwells, this is WRONG") ----
// A stair block (shared/logic "Stair blocks") is two stacks side by side: its landings, one a floor, and beyond them its flights (switchbacks), one a floor
// climbed; each part is a room of its own, joined to the next by a seam (no door, no wall). The map drew every room but the one stood in as a closed block of
// the building, so the flight beside a landing, and the landings at the foot and head of a flight, stood as walls of the kit's texture across the open joins;
// the flights' blocks, a floor and a half high each, overlapped one another a floor apart; and a flight's treads, solid down to its floor, filled the head of
// the flight under it. Now, from any part of a stairwell, the parts that can be seen from it are drawn open, as rooms, stacked without overlapping:
//   from a landing   the flight up from it and the flight down from it, and the landing at the foot of that one
//   from a flight    the landings at its foot and its head, and the flight under it
// The parts over the one stood in are taken away, as every room over the one looked into is; the parts under what is drawn open are one block for each stack,
// up to the floor of the lowest part drawn open on it. A part drawn open with another drawn open on it has its walls only up to that part (no ceiling); a
// flight drawn open over another drawn open has no floor (the flight under it is what is seen there); and a flight with another under it has treads that
// are slabs, open beneath, and one with another over it has the wall between its two flights only up to its top (the two walls stood in one plane).
export interface WellPart { id: string; level: number; flight: boolean; x: number; y: number; width: number; height: number }
export interface WellLook {
  // "open": a room seen from within; "block": a closed block, from the part's floor up to `top`; "none": not drawn
  draw: "open" | "block" | "none";
  // (open) a floor slab under it
  floor: boolean;
  // (a flight) another flight stands under it on its stack: its treads are slabs, open beneath
  slab: boolean;
  // (a flight) another flight stands over it on its stack: the wall between its flights stops at its top
  capped: boolean;
  // (open) the part drawn open on it, the next up its stack: its walls stop there, under that part's floor slab if it has one, and it has no ceiling
  under?: { floored: boolean };
  // (block) the floor up to which it stands (the lowest one drawn open on its stack)
  top?: number;
}
export function wellLook(parts: WellPart[], stoodIn: string): Map<string, WellLook> {
  const out = new Map<string, WellLook>();
  const me = parts.find((p) => p.id === stoodIn);
  if (!me) return out;
  const o = me.level;
  const stackOf = (p: WellPart) => parts.filter((q) => q.x === p.x && q.y === p.y && q.width === p.width && q.height === p.height);
  const opened = (p: WellPart) =>
    p === me ||
    (me.flight
      ? (!p.flight && (p.level === o || p.level === o + 1)) || (p.flight && p.level === o - 1)
      : (p.flight && (p.level === o || p.level === o - 1)) || (!p.flight && p.level === o - 1));
  const open = new Set(parts.filter(opened));
  for (const p of parts) {
    const stack = stackOf(p);
    const slab = p.flight && stack.some((q) => q.flight && q.level === p.level - 1);
    const capped = p.flight && stack.some((q) => q.flight && q.level === p.level + 1);
    const drawn = stack.filter((q) => open.has(q));
    if (open.has(p)) {
      const below = drawn.find((q) => q.level === p.level - 1);
      const above = drawn.find((q) => q.level === p.level + 1);
      const floor = !(p.flight && below?.flight);
      out.set(p.id, { draw: "open", floor, slab, capped, ...(above ? { under: { floored: !(above.flight && p.flight) } } : {}) });
      continue;
    }
    const lowest = drawn.length ? Math.min(...drawn.map((q) => q.level)) : Infinity;
    // (over the part stood in, or among what is drawn open: taken away)
    if (p.level > o || p.level >= lowest) {
      out.set(p.id, { draw: "none", floor: false, slab, capped });
      continue;
    }
    // (under what is drawn open: the lowest of its stack is the block for the lot)
    const bottom = Math.min(...stack.map((q) => q.level));
    out.set(p.id, p.level === bottom && Number.isFinite(lowest) ? { draw: "block", floor: false, slab, capped, top: lowest } : { draw: "none", floor: false, slab, capped });
  }
  return out;
}

// The treads of a switchback `w` by `h` squares rising `up` towards `toward` (its low lane `low`; shared/logic climbAt, sampled `per` treads a square), and the
// wall between its two flights, from the near end to the turn, in the room's own squares (y the height over its floor). Each tread is down to the floor, or,
// with `slab` (a flight with another under it: Stair blocks), a slab `thick` deep under its top, open beneath, so that the head of the flight under it is
// clear; the wall stands a rail's height over the higher flight, or, `capped` (a flight with another over it), up to the top of the climb.
export interface WellPiece { at: [number, number, number]; size: [number, number, number] }
export const WELL_SLAB = 0.36;
export const WELL_RAIL = 0.9;
export function switchbackPieces(
  w: number, h: number, toward: "n" | "e" | "s" | "w", up: number, low: 0 | 1,
  { per = 3, slab = false, capped = false, thick = WELL_SLAB }: { per?: number; slab?: boolean; capped?: boolean; thick?: number } = {},
): { treads: (WellPiece & { top: number; sq: [number, number] })[]; wall: WellPiece[] } {
  const plan = { width: w, height: h, climb: { toward, levels: 1 }, switchback: { low } };
  const ew = toward === "e" || toward === "w";
  const along = ew ? w : h;
  const treads: (WellPiece & { top: number; sq: [number, number] })[] = [];
  for (let lane = 0; lane < 2; lane++) {
    for (let k = 0; k < along * per; k++) {
      const a = (k + 0.5) / per;
      const [px, py] = ew ? [a, lane + 0.5] : [lane + 0.5, a];
      const top = Math.max(0.04, climbAt(plan, px, py) * up);
      const deep = slab ? Math.min(top, thick) : top;
      treads.push({ at: [px, top - deep / 2, py], size: ew ? [1 / per + 0.01, deep, 0.92] : [0.92, deep, 1 / per + 0.01], top, sq: [Math.floor(px), Math.floor(py)] });
    }
  }
  const run = along - 1;
  const near = toward === "e" || toward === "s" ? 0 : along;
  const sign = toward === "e" || toward === "s" ? 1 : -1;
  const wall = Array.from({ length: run }, (_, i): WellPiece => {
    const mid = near + sign * (i + 0.5);
    const over = Math.max(climbAt(plan, ew ? mid : 0.5, ew ? 0.5 : mid), climbAt(plan, ew ? mid : 1.5, ew ? 1.5 : mid)) * up + WELL_RAIL;
    const tall = capped ? Math.min(over, up) : over;
    return { at: ew ? [mid, tall / 2, 1] : [1, tall / 2, mid], size: ew ? [1.01, tall, 0.06] : [0.06, tall, 1.01] };
  });
  return { treads, wall };
}

// What stands against the walls of a building of a family that has no modular pack (2026-12-05, the kit's reliefs: built at a unit height, the code stretches them): a timber hut's
// beam ends under its eaves, a polar hatch's fins and buttresses by turns. One to each run of about two squares round the block (modular.ts roofEdgeRuns); `top` hangs it under the
// wall's top, else it stands on the ground, as tall as the wall.
export interface Relief { piece: string; top: boolean }
export const reliefOf = (family: Family): Relief[] =>
  family === "timber" ? [{ piece: "relief_beams", top: true }] : family === "polar" ? [{ piece: "relief_fin", top: false }, { piece: "relief_buttress", top: false }] : [];
