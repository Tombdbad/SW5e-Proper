// The modular building kit on the local map (2026-11-09; the user: "textures, UV & normal maps, parallax where relevant ... import these into the game and update the
// local area map building logic to use these as relevant to the planet/biome/region"). Six exterior packs were built in Mixar (desert, classical, deco, industrial, hull,
// frontier; figures/modular_ext.glb, catalogue shared/art/modularKit.json), each piece with its own texture coordinates (flat faces mapped in squares, one repeat every
// two; domes, drums and columns round their own axis), a per-vertex occlusion and a region per vertex (as architecture.glb: 0 body, 1 trim, 2 glow, 3 dark, 4 timber,
// 5 cloth/green, 6 canvas/metal). Which pack a building takes, what stands on its roof, what shades its doors, and how each region is drawn (the texture set, the colour)
// are decided here. Pure: tests/interiors/modular.test.ts. Drawn by furniture.tsx `ModPiece`.
import { outline, outlineAt, type Radii } from "@shared/logic/footprint";
import { baysFor, bayFit, BAYS, KIT_RADIUS, type Family } from "./architecture";

export type ExtPack = "desert" | "classical" | "deco" | "industrial" | "hull" | "frontier";

// The finishes a kit region is drawn in: the plain ones of models.tsx and the textured ones that take the piece's own coordinates (Poly Haven's wall sets in
// public/textures/wall, and the two made by tools/build-arch-textures.mjs: adobe_plaster, copper_patina)
export type ModFinish = "matte" | "sheen" | "glow" | "glass" | "cloth" | "plaster" | "adobe" | "sandstone" | "concrete" | "corrugated" | "rustmetal" | "planks" | "copper";
export const MOD_TEXTURED: ReadonlySet<string> = new Set(["plaster", "adobe", "sandstone", "concrete", "corrugated", "rustmetal", "planks", "copper"]);

// Which pack a building takes. Each world's own family names it (a family is by biome: interiors/architecture.ts), then the kind of building shifts it: the trades
// and stores of any rough or ordinary world are tin and planks (the frontier pack), the depots and yards are steel (the industrial). Families with a kit of their own
// (the timber villages, the polar hatches) draw none of this: null.
const FRONTIER = /^(junkyard|scrap dealer|hideout|camp|workshop|tech shop|vehicle dealer|droid dealer|rooming house|tenements|general store|market)$/;
const INDUSTRIAL = /^(warehouse|cargo bay|cargo hangar|refuelling depot|shipyard|spaceport|public hangar|private hangar|engineering|garrison|command post|operations center)$/;
const ROUGH = new Set(["desert", "barren", "swamp", "jungle", "temperate", "volcanic"]);
export function extPackOf(family: Family, biome: string, buildingType = ""): ExtPack | null {
  const type = buildingType.toLowerCase();
  if (family === "timber" || family === "polar") return null;
  if (family === "hull") return "hull";
  if (INDUSTRIAL.test(type)) return "industrial";
  // (a temperate world's markets and homes stay the classical pack's: Theed's, not a shanty town)
  if (FRONTIER.test(type) && ROUGH.has(biome) && !(biome === "temperate" && /^(market|general store|rooming house|tenements)$/.test(type))) return "frontier";
  return ({ adobe: "desert", domed: "classical", deco: "deco", bunker: "industrial" } as const)[family];
}

// What each region is drawn as, by pack: the texture set (the finish) and a colour of its own where the wall's would be wrong (copper is its own green, brass its own gold).
// Regions left out are drawn as the kit's old ones (architecture.ts ARCH_FINISH, archColour)
export interface RegionLook { finish: ModFinish; colour?: string }
export const MOD_REGIONS: Record<ExtPack, Record<number, RegionLook>> = {
  desert: { 0: { finish: "adobe" }, 1: { finish: "sandstone" }, 4: { finish: "planks" }, 6: { finish: "cloth", colour: "#c9b98a" } },
  classical: { 0: { finish: "plaster" }, 1: { finish: "sandstone" }, 4: { finish: "planks" }, 5: { finish: "copper", colour: "#e6fff4" } },
  deco: { 0: { finish: "concrete" }, 1: { finish: "sheen", colour: "#c9a64a" }, 4: { finish: "planks" } },
  industrial: { 0: { finish: "corrugated" }, 1: { finish: "rustmetal" }, 4: { finish: "planks" }, 5: { finish: "concrete" }, 6: { finish: "rustmetal" } },
  hull: { 0: { finish: "plaster", colour: "#e4e9ee" }, 1: { finish: "sheen", colour: "#8c98a6" }, 3: { finish: "glass", colour: "#6fa8c8" } },
  frontier: { 0: { finish: "corrugated" }, 1: { finish: "rustmetal" }, 4: { finish: "planks" }, 5: { finish: "cloth", colour: "#6f7d52" }, 6: { finish: "cloth", colour: "#b79d63" } },
};

// The timber villages' kit (Endor's and Kashyyyk's: the pieces of tools/blender/build-architecture.py, no pack of their own) drawn in the wood photograph (2026-11-11, the user:
// the tree villages' walls and platforms in "more realistic wood textures", the interiors to match: LocalMap's rooms of such a village take `TIMBER_SET` for their walls):
// the body, the trim and the timbers are planks; the canopy's leaf and the thatch keep their own finishes
export const TIMBER_REGIONS: Record<number, RegionLook> = { 0: { finish: "planks" }, 1: { finish: "planks" }, 4: { finish: "planks" } };

// (2026-12-05: a deco tower's landing pad and the skybridge out to it, a hull roof's ring deck, as the project's vignettes have them)
// What stands on a room's roof, by the pack and a number from the room: a piece of the pack, how much of the roof's smaller side it takes (`fit`; a piece about two squares
// across is scaled to it) or, for the things that keep their size (a vaporator, a chimney, a spire), `fixed`; and where it stands (the middle, or a corner)
export interface RoofProp { piece: string; fit?: number; fixed?: true; corner?: boolean }
const ROOFS: Record<ExtPack, (RoofProp | null)[]> = {
  desert: [{ piece: "ext_desert_dome_small", fit: 0.4 }, { piece: "ext_desert_vaporator", fixed: true, corner: true }, { piece: "ext_desert_vent_stack", fixed: true, corner: true }, { piece: "ext_desert_dome_large", fit: 0.27 }],
  classical: [{ piece: "ext_classical_dome_copper", fit: 0.36 }, { piece: "ext_classical_spire", fixed: true, corner: true }, { piece: "ext_classical_dome_copper", fit: 0.24, corner: true }, { piece: "ext_classical_spire", fixed: true, corner: true }],
  deco: [{ piece: "ext_deco_setback", fit: 0.34 }, { piece: "ext_deco_antenna", fixed: true, corner: true }, { piece: "ext_deco_spire", fixed: true, corner: true }, { piece: "ext_deco_setback", fit: 0.26, corner: true }, { piece: "ext_deco_landing_pad", fit: 0.5 }, { piece: "ext_deco_skybridge", fixed: true, corner: true }],
  industrial: [{ piece: "ext_industrial_stack", fixed: true, corner: true }, { piece: "ext_industrial_tank", fixed: true, corner: true }, { piece: "ext_industrial_guard_tower", fit: 0.26 }, { piece: "ext_industrial_crane", fixed: true, corner: true }],
  hull: [{ piece: "ext_hull_dome_glass", fit: 0.36 }, { piece: "ext_hull_spire", fixed: true, corner: true }, { piece: "ext_hull_dome_glass", fit: 0.24, corner: true }, { piece: "ext_hull_pod", fixed: true, corner: true }, { piece: "ext_hull_ring_platform", fit: 0.5 }],
  frontier: [{ piece: "ext_frontier_roof_shed", fit: 0.36 }, { piece: "ext_frontier_chimney", fixed: true, corner: true }, { piece: "ext_frontier_water_tank", fixed: true, corner: true }, { piece: "ext_frontier_chimney", fixed: true, corner: true }],
};
// (a room too small for one keeps the old roof clutter: it would fill the roof)
export const MOD_MIN_SIDE = 3;
export function roofPropOf(pack: ExtPack, n: number, side: number): RoofProp | null {
  if (side < MOD_MIN_SIDE) return null;
  const list = ROOFS[pack];
  const prop = list[((n % list.length) + list.length) % list.length];
  // (the guard tower, the great dome, the landing pad and the ring deck are for the bigger roofs)
  if (prop && /guard_tower|dome_large|landing_pad|ring_platform/.test(prop.piece) && side < 5) return list[1];
  return prop;
}
// How a prop is scaled on a roof whose smaller side is `side`
export const propScale = (prop: RoofProp, side: number): number => (prop.fixed ? Math.max(0.9, Math.min(1.5, side / 6)) : side * (prop.fit ?? 0.35));

// What shades a door from the street, and what runs along the roof's edge (the classical cornice): a piece of the pack, or null
export const awningOf = (pack: ExtPack): string | null => ({ desert: "ext_desert_awning", frontier: "ext_frontier_awning_canvas" } as Partial<Record<ExtPack, string>>)[pack] ?? null;
export const corniceOf = (pack: ExtPack): string | null => (pack === "classical" ? "ext_classical_cornice" : null);
// What runs round a roof's edge (2026-12-05, the rest of the Mixar kit: the user, "ENSURE that ALL of these assets are available in-game"), as the project's vignettes lay it: a
// classical roof its cornice, or on every other building a balustraded terrace; an adobe roof its low parapet, or its edge tiles (a strip of deck behind a parapet of their own, as the
// deco and industrial roofs' tiles are too); a hull roof its rail. `n` is a number of the building's.
export function roofEdgeOf(pack: ExtPack, n = 0): string | null {
  const odd = ((n % 2) + 2) % 2 === 1;
  if (pack === "classical") return odd ? "ext_classical_balustrade" : "ext_classical_cornice";
  if (pack === "desert") return odd ? "ext_desert_roof_tile" : "ext_desert_parapet";
  return ({ deco: "ext_deco_roof_tile", industrial: "ext_industrial_roof_tile", hull: "ext_hull_railing" } as Partial<Record<ExtPack, string>>)[pack] ?? null;
}
// (a balustrade, a rail and an edge tile stand on the roof, a cornice and a parapet cap the wall's top)
export const edgeOnRoof = (piece: string) => /balustrade|railing|roof_tile/.test(piece);
// The roof's own deck (2026-12-05): the plain tiles (a classical roof's slabs, a hull roof's deck plates) laid over a rectangular roof in a field of two-square tiles; the other packs'
// tiles have a parapet along their front edge and run round the roof's edge instead (roofEdgeOf); a frontier shed has its own pitched roof
export const roofTileOf = (pack: ExtPack): string | null => (pack === "hull" ? "ext_hull_deck_tile" : pack === "classical" ? "ext_classical_roof_tile" : null);
export interface Tile { at: [number, number]; stretch: [number, number] }
// The tiles of a w by d roof: as many two-square tiles as fit each way, each stretched a little to fill it (squares from the roof's north-west corner; a tile's origin is its front
// edge's middle, the tile lying back from it along -z as the kit builds it)
export function roofTiles(w: number, d: number): Tile[] {
  const [across, down] = [runOf(w), runOf(d)];
  const out: Tile[] = [];
  for (let i = 0; i < across.count; i++) for (let j = 0; j < down.count; j++) out.push({ at: [(i + 0.5) * (w / across.count), (j + 1) * (d / down.count)], stretch: [across.stretch, down.stretch] });
  return out;
}
// What stands over a building's main door, as the vignettes have it: a classical door's pediment at the top of its wall, a deco tower's balcony a storey up
export const doorTopOf = (pack: ExtPack): string | null => ({ classical: "ext_classical_pediment", deco: "ext_deco_balcony" } as Partial<Record<ExtPack, string>>)[pack] ?? null;
// What lies on the ground before a door: the frontier's boardwalk
export const stoopOf = (pack: ExtPack): string | null => (pack === "frontier" ? "ext_frontier_boardwalk" : null);

// The door bays of a round building (2026-12-05): the desert pack has its door bay built on circles of 2.5, 4, 6 and 9 as well as the kit's 4, so a drum takes the one nearest
// its own radius, bent less. `r` is the drum's radius, `n` its bays; `across` stretches the bay to its share of the ring, `out` moves it from the circle it was built on.
const DOOR_BAYS: Partial<Record<ExtPack, [number, string, number][]>> = {
  desert: [[2.5, "ext_desert_bay_door_r2p5", 1.58], [4, "ext_desert_bay_door", 1.58], [6, "ext_desert_bay_door_r6p0", 1.52], [9, "ext_desert_bay_door_r9p0", 1.5]],
};
export function drumDoorBay(pack: ExtPack, r: number, n: number): { piece: string; across: number; out: number } {
  const list = DOOR_BAYS[pack] ?? [[4, `ext_${pack}_bay_door`, 1.58]];
  const [R, piece, width] = list.reduce((best, b) => (Math.abs(b[0] - r) < Math.abs(best[0] - r) ? b : best));
  return { piece, across: (2 * (r + 0.25) * Math.sin(Math.PI / n)) / width, out: r - R };
}
// Where a prop stands on a roof (2026-11-11; the user: the dome was off its building): the spot it wants (a share of the roof across and down, or the middle), kept inside the
// roof's real footprint (the rounded rectangle `radii` make: a round drum is a circle) by at least `clear` squares, its own half width. A corner prop wants 25 or 75 per cent of each
// side, which on a rounded or round roof is out over the edge; it is drawn in towards the middle until it stands on the roof.
// Squares from the roof's north-west corner.
export function roofSpot(w: number, d: number, radii: Radii, want: [number, number], clear = 0): [number, number] {
  const depth = (x: number, z: number) => {
    // (how far inside the outline the point is: a rounded rectangle's signed distance, each corner with its own radius)
    const [hx, hz, px, pz] = [w / 2, d / 2, x - w / 2, z - d / 2];
    const r = px < 0 ? (pz < 0 ? radii[0] : radii[3]) : pz < 0 ? radii[1] : radii[2];
    const [qx, qz] = [Math.abs(px) - (hx - r), Math.abs(pz) - (hz - r)];
    return -(Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r);
  };
  const room = Math.min(w, d) / 2;
  const need = Math.min(clear, room * 0.9);
  if (depth(want[0], want[1]) >= need) return want;
  // (towards the middle, in steps of a twentieth, until it stands clear)
  for (let k = 1; k <= 20; k++) {
    const t = k / 20;
    const at: [number, number] = [want[0] + (w / 2 - want[0]) * t, want[1] + (d / 2 - want[1]) * t];
    if (depth(at[0], at[1]) >= need) return at;
  }
  return [w / 2, d / 2];
}
// A piece of a run along a roof's edge is about two squares long: how many fill a side, and how far each is stretched to fill it
export function runOf(length: number, piece = 2): { count: number; stretch: number } {
  const count = Math.max(1, Math.round(length / piece));
  return { count, stretch: length / (count * piece) };
}

// The pieces of a cornice or parapet round a roof (2026-11-11; the user: roof parapets follow the radii of the building they are attached to): the roof's own wall line
// (`outline`, the straight sides and a quarter circle at each rounded corner: a round drum is four arcs) cut into runs of about two squares, each a piece stood at the middle of
// its chord, facing out, stretched to the chord. On a square corner the east and west runs stop `out` short of it, where the north and south runs' ends stand, as the
// four straight runs always did. Squares from the roof's north-west corner, x east and z south; `turn` is the yaw that takes the piece's front (+z) to the way out.
export interface EdgeRun { at: [number, number]; turn: number; stretch: number }
export function roofEdgeRuns(w: number, d: number, radii: Radii = [0, 0, 0, 0], out = 0.3): EdgeRun[] {
  const runs: EdgeRun[] = [];
  const o = outline(w, d, radii);
  for (const piece of o.pieces) {
    let [from, to] = [piece.start, piece.start + piece.length];
    // (a straight east or west side stops short of a corner that is square)
    if (piece.kind === "line" && (piece.side === "e" || piece.side === "w")) {
      const [first, last] = piece.side === "e" ? [radii[1], radii[2]] : [radii[3], radii[0]];
      if (first <= 1e-9) from += out;
      if (last <= 1e-9) to -= out;
    }
    if (to - from < 1e-6) continue;
    const { count } = runOf(to - from);
    for (let i = 0; i < count; i++) {
      const [a, b] = [outlineAt(o, from + ((to - from) * i) / count).p, outlineAt(o, from + ((to - from) * (i + 1)) / count).p];
      const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // (clockwise round the room, the way out is to the left of the way the path goes: the chord turned a quarter to -z)
      const [tx, tz] = [(b[0] - a[0]) / chord, (b[1] - a[1]) / chord];
      runs.push({ at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], turn: Math.atan2(tz, -tx), stretch: chord / 2 });
    }
  }
  return runs;
}

// What stands about the streets and yards of each world (2026-11-09): the code's own street pieces, and the modular kit's (a kind "mod:ext_<pack>_<piece>", furniture.tsx Decor): vaporators,
// tin water tanks, barrels, crate stacks and signposts on the desert and rough worlds, planters and columns on the temperate, antennas and pipes in the cities, tanks, stacks and cranes
// on the barren and volcanic, pods and spires on the sea and gas worlds (2026-12-05: the frontier's lamp posts in its yards, the hull kit's stilts, pylons standing in the shallows, on the sea)
const FRONTIER_YARD = ["mod:ext_frontier_barrel", "mod:ext_frontier_crate_stack", "mod:ext_frontier_sign_post", "mod:ext_frontier_water_tank", "mod:ext_frontier_lamp_post"];
export const STREET_DECOR: Record<string, string[]> = {
  desert: ["mast", "mod:ext_desert_vaporator", "mod:ext_desert_vaporator", ...FRONTIER_YARD],
  ice: ["ice", "mod:ext_industrial_tank", "mod:ext_industrial_pipe_vertical", "mod:ext_frontier_crate_stack"],
  forest: ["lamp", "crate", "arch:hut_rustic@0.45", ...FRONTIER_YARD], jungle: ["lamp", "crate", "arch:hut_rustic@0.45", ...FRONTIER_YARD], swamp: ["crate", "lamp", "arch:hut_rustic@0.45", ...FRONTIER_YARD],
  temperate: ["lamp", "crate", "mod:ext_classical_planter", "mod:ext_classical_column", "mod:ext_frontier_barrel", "mod:ext_frontier_sign_post"],
  urban: ["lamp", "crate", "kiosk", "camera", "mod:ext_deco_antenna", "mod:ext_industrial_pipe_vertical", "mod:ext_frontier_barrel", "mod:ext_frontier_crate_stack"],
  "gas giant": ["lamp", "crate", "mod:ext_hull_pod", "mod:ext_hull_spire"], ocean: ["lamp", "crate", "mod:ext_hull_pod", "mod:ext_hull_spire", "mod:ext_hull_stilt"],
  volcanic: ["crate", "mast", "mod:ext_industrial_tank", "mod:ext_industrial_stack", "mod:ext_industrial_crane", "mod:ext_frontier_barrel"],
  barren: ["crate", "mast", "mod:ext_industrial_tank", "mod:ext_industrial_stack", "mod:ext_industrial_crane", "mod:ext_frontier_barrel"],
};

// ---- Wall runs -------------------------------------------------------------------------------------------------------------------
// The plain walls of a rectangular building drawn as runs of the pack's wall modules (2026-11-09; the user: "replace whole walls with module runs"): a skin of two-square panels
// laid on the outside of the block, each stretched a little to fill its stretch of wall, stopping short of the curve at a rounded corner and leaving the old wall, with the
// door frames and windows cut in it, where a way in or a window is (an opening is not the module's: the frames, leaves and panes are drawn by the doorway code for the plan's own
// outline). `side` is the wall's side of the room, `at` the middle of the panel along it (x for n and s, z for e and w), `stretch` how far its width is stretched.
export type Side = "n" | "e" | "s" | "w";
// (since 2026-12-05 a skin may also be a piece over a way in or a window, a corner post, something laid on a panel or standing against the wall: `y` lifts it, `scaleY` is its
// height's scale where it is not the wall's (the wall's is the block's height over the kit's 3.4), `turn` turns it about its own upright from facing out, `corner` stands it on the
// block's corner (`at` 0 or the side's length) rather than on the wall's face, `top` sets it on the top of the door's storey; `shift` moves it along the wall and out from it before it is turned)
export interface Skin { piece: string; side: Side; at: number; stretch: number; y?: number; scaleY?: number; native?: number; turn?: number; shift?: [number, number]; corner?: boolean; top?: boolean }
const WALLS: Record<ExtPack, string[]> = {
  desert: ["ext_desert_wall"],
  classical: ["ext_classical_wall", "ext_classical_arcade"],
  deco: ["ext_deco_wall", "ext_deco_wall_fins", "ext_deco_wall_band"],
  industrial: ["ext_industrial_wall", "ext_industrial_wall_vent"],
  hull: ["ext_hull_wall", "ext_hull_wall_window_band"],
  frontier: ["ext_frontier_wall_corrugated", "ext_frontier_wall_plank"],
};
// how far either side of an opening's middle the old wall stays (the opening is up to a square and a half across, its frame a little more)
export const OPENING_CLEAR = 1;
// The rest of a pack's wall kit (2026-12-05, after the project's vignettes in the Mixar file): the module over a way in and over a window (its opening the size of the map's own door
// and window, 1 by 1.42: the frame and leaf the doorway code draws stand in it), the post at a square corner, what is laid on a plain panel (`every` so many), and what stands against
// a plain stretch of wall once a building (`length` along the wall; `along`, a stair, is turned to climb along it; `h` is its own height where it is stretched to the wall's top, and
// `y` a height it keeps, as a catwalk's deck)
interface Feature { piece: string; length: number; along?: boolean; width?: number; h?: number; y?: number; turn?: number }
interface FacadeKit { door?: string; window?: string; corner?: string; overlay?: { piece: string; every: number; fixed?: boolean }; features: Feature[] }
const FACADE: Record<ExtPack, FacadeKit> = {
  desert: { door: "ext_desert_wall_door", window: "ext_desert_wall_window", corner: "ext_desert_corner", overlay: { piece: "ext_desert_beam_ends", every: 2 }, features: [{ piece: "ext_desert_stair_ext", length: 3.6, along: true, width: 1.1 }, { piece: "ext_desert_buttress", length: 0.6 }] },
  classical: { door: "ext_classical_wall_door", window: "ext_classical_wall_window", corner: "ext_classical_corner", features: [{ piece: "ext_classical_stair_wide", length: 2.8, along: true, width: 2.16, h: 1.7 }] },
  deco: { door: "ext_deco_wall_door", window: "ext_deco_wall_atrium", corner: "ext_deco_corner_tower", features: [] },
  industrial: { door: "ext_industrial_wall_door", corner: "ext_industrial_buttress", overlay: { piece: "ext_industrial_pipe_run", every: 5, fixed: true }, features: [{ piece: "ext_industrial_ladder", length: 0.7 }, { piece: "ext_industrial_catwalk", length: 1.7, y: 2, turn: Math.PI }, { piece: "ext_industrial_bunker_slope", length: 2.1 }] },
  hull: { door: "ext_hull_wall_door", window: "ext_hull_wall_porthole", features: [] },
  frontier: { door: "ext_frontier_wall_door", corner: "ext_frontier_corner_post", features: [{ piece: "ext_frontier_pipe_corner", length: 1.2, h: 3.4 }] },
};
// A way in that has a module of its own by the kind of building (the opening it is set over is still the map's): a frontier shop's front, a hangar's great door, a desert town's gate
const SHOPS = /^(general store|market|tech shop|droid dealer|vehicle dealer|scrap dealer|junkyard|cantina|apothecary|weapon shop|armorer|outfitter|pawnbroker)$/;
function doorModule(pack: ExtPack, type: string): { piece: string; width: number } | null {
  if (pack === "industrial" && /hangar/.test(type)) return { piece: "ext_industrial_hangar_door", width: 4.4 };
  if (pack === "desert" && /gate$/.test(type)) return { piece: "ext_desert_wall_gate", width: 4 };
  if (pack === "frontier" && SHOPS.test(type)) return { piece: "ext_frontier_wall_shopfront", width: 2 };
  const door = FACADE[pack].door;
  return door ? { piece: door, width: 2 } : null;
}
export type OpeningKind = "door" | "window" | "other";
export function facadePlan(pack: ExtPack, w: number, d: number, radii: [number, number, number, number], openings: { side: Side; at: number; kind?: OpeningKind }[], buildingType = ""): Skin[] {
  const [nw, ne, se, sw] = radii;
  const sides: { side: Side; length: number; from: number; to: number }[] = [
    { side: "n", length: w, from: nw, to: w - ne },
    { side: "e", length: d, from: ne, to: d - se },
    { side: "s", length: w, from: sw, to: w - se },
    { side: "w", length: d, from: nw, to: d - sw },
  ];
  const out: Skin[] = [];
  const kit = WALLS[pack];
  const more = FACADE[pack];
  const type = buildingType.toLowerCase();
  // The module over each way in and window that has one, its half width the stretch of wall it takes (the first door of a building takes the building's own: a shop's front)
  let first = true;
  const zones = openings.map((o) => {
    const mod = o.kind === "door" ? (first ? doorModule(pack, type) : more.door ? { piece: more.door, width: 2 } : null) : o.kind === "window" && more.window ? { piece: more.window, width: 2 } : null;
    if (o.kind === "door") first = false;
    return { ...o, mod, half: Math.max(OPENING_CLEAR, (mod?.width ?? 0) / 2) };
  });
  const mainDoor = zones.find((o) => o.kind === "door");
  const stretches: { side: Side; a: number; b: number; door: boolean }[] = [];
  let k = 0;
  let panel = 0;
  for (const { side, from, to } of sides) {
    // the free stretches: from `from` to `to`, less the zones of the openings
    const cuts = zones.filter((o) => o.side === side).sort((a, b) => a.at - b.at);
    const free: [number, number][] = [];
    let at = from;
    for (const c of cuts) {
      // (a module wider than the wall left for it is not laid: the old wall and its frame stand there as before)
      if (c.mod && c.at - c.half >= from - 1e-6 && c.at + c.half <= to + 1e-6) out.push({ piece: c.mod.piece, side, at: c.at, stretch: 1 });
      // (over the building's main door its pediment or balcony, before it the boardwalk)
      if (c === mainDoor) {
        const top = doorTopOf(pack);
        if (top) out.push({ piece: top, side, at: c.at, stretch: 1, scaleY: 1, top: true });
        const stoop = stoopOf(pack);
        if (stoop) out.push({ piece: stoop, side, at: c.at, stretch: 1, scaleY: 1, turn: Math.PI });
      }
      if (c.at - c.half > at) free.push([at, Math.min(c.at - c.half, to)]);
      at = Math.max(at, c.at + c.half);
    }
    if (to > at) free.push([at, to]);
    for (const [a, b] of free) {
      const len = b - a;
      if (len < 1.4) continue;
      stretches.push({ side, a, b, door: cuts.some((c) => c.kind === "door") });
      const { count, stretch } = runOf(len);
      for (let i = 0; i < count; i++) {
        const mid = a + (i + 0.5) * (len / count);
        out.push({ piece: kit[k++ % kit.length], side, at: mid, stretch });
        if (more.overlay && panel % more.overlay.every === more.overlay.every - 1) out.push({ piece: more.overlay.piece, side, at: mid, stretch, scaleY: more.overlay.fixed ? 1 : undefined });
        panel++;
      }
    }
  }
  // A post on each square corner (a rounded one is the curve's: none)
  if (more.corner) {
    const corners: [Side, number, number][] = [["n", 0, nw], ["n", w, ne], ["s", w, se], ["s", 0, sw]];
    for (const [side, at, r] of corners) if (r < 0.3) out.push({ piece: more.corner, side, at, stretch: 1, corner: true });
  }
  // Against the longest stretches of plain wall, the backs and sides first (not where the way in is): a stair up to the roof, a ladder and the catwalk it reaches, a buttress
  const free = [...stretches].sort((p, q) => Number(p.door) - Number(q.door) || q.b - q.a - (p.b - p.a));
  const used = new Map<typeof free[number], number>();
  for (const f of more.features) {
    const s = free.find((t) => t.b - t.a - (used.get(t) ?? 0) >= f.length + 0.4);
    if (!s) continue;
    const taken = used.get(s) ?? 0;
    used.set(s, taken + f.length + 0.4);
    const at = s.a + taken + 0.2 + f.length / 2;
    out.push({ piece: f.piece, side: s.side, at, stretch: 1, y: f.y, scaleY: f.y !== undefined ? 1 : undefined, native: f.h, turn: f.along ? Math.PI / 2 : f.turn, shift: f.along ? [-f.length / 2, (f.width ?? 1) / 2] : undefined });
  }
  return out;
}
// The height a skin is drawn at, against a block `height` high: its own where it keeps it, else stretched to the wall's top (the kit's 3.4, or the piece's own `native` height)
export const skinScaleY = (s: Skin, height: number): number => s.scaleY ?? height / (s.native ?? 3.4);

// ---- The interior kit on a room's straight walls (2026-12-05) ---------------------------------------------------------------------------------
// The six interior styles' straight pieces (built in Mixar with the curved bays, two squares a wall panel, 3 high, both faces dressed): a room's plain straight walls are runs of
// the style's wall panel, a post where two runs meet at a square corner, over each door the style's door panel and over an exit its arch (their openings the map's door, the frame and
// leaf the doorway code draws standing in them), over a window of the usual size its window panel; a hall's long walls carry columns at the panels' seams (`columns`, where its walls
// stand full height), its floor and (where it is drawn) its ceiling the style's tiles; a gallery's open side its rail. Rooms that keep the Space Station Kit's walls (the hull of ships and stations, the industrial pack) and a
// ship's own kit draw none of this: kitWallsFor.
export const kitWallsFor = (wallPack: string | undefined): boolean => wallPack !== "hull" && wallPack !== "industrial" && !String(wallPack ?? "").startsWith("ship_");
export const HALL = /hall|chamber|temple|sanctum|shrine|throne|audience|lobby|foyer|atrium|gallery|nave|ballroom|concourse|vestibule|reception/i;
// A piece of a room's kit: `at` squares from the room's north-west corner (x east, z south), `turn` about the upright (0 faces south, into a room from its north wall), `scale` x y z
export interface RoomPiece { piece: string; at: [number, number]; y?: number; turn: number; scale: [number, number, number] }
export interface RoomRun { side: Side; a: number; b: number }
export interface RoomOpening { id: string; side: Side; at: number; kind: string; pane?: unknown }
const FACE: Record<Side, number> = { n: 0, s: Math.PI, w: Math.PI / 2, e: -Math.PI / 2 };
export function roomKitPlan(style: InteriorStyle, w: number, d: number, runs: RoomRun[], rails: RoomRun[], openings: RoomOpening[], wallH: number, opts: { hall?: boolean; columns?: boolean; ceiling?: boolean } = {}): { pieces: RoomPiece[]; covered: string[] } {
  const pieces: RoomPiece[] = [];
  const covered: string[] = [];
  const sy = wallH / 3;
  // a point `u` along a side, on the wall's line
  const on = (side: Side, u: number): [number, number] => (side === "n" ? [u, 0] : side === "s" ? [u, d] : side === "w" ? [0, u] : [w, u]);
  const sideLen = (side: Side) => (side === "n" || side === "s" ? w : d);
  // The openings that take a panel of their own: a door, an exit, a window of the usual size, on a straight stretch of wall at least two squares long round it
  const panel = (o: RoomOpening) => (o.kind === "door" ? "wall_door" : o.kind === "exit" ? "wall_arch" : o.kind === "window" && !o.pane ? "wall_window" : null);
  const zones: { side: Side; from: number; to: number }[] = [];
  for (const o of openings) {
    const name = panel(o);
    if (!name || o.at - 1 < -1e-6 || o.at + 1 > sideLen(o.side) + 1e-6) continue;
    // (the stretch round it must be wall the room draws: a run reaching to within a frame's width of it on both sides)
    const near = runs.filter((r) => r.side === o.side && (Math.abs(r.b - (o.at - 0.5)) < 0.6 || Math.abs(r.a - (o.at + 0.5)) < 0.6 || (r.a <= o.at - 1 && r.b >= o.at + 1)));
    if (!near.length) continue;
    pieces.push({ piece: `int_${style}_${name}`, at: on(o.side, o.at), turn: FACE[o.side], scale: [1, sy, 1] });
    covered.push(o.id);
    zones.push({ side: o.side, from: o.at - 1, to: o.at + 1 });
  }
  // The plain runs, less the panels over the openings, in two-square panels stretched to fill each stretch
  let seam = 0;
  for (const r of runs) {
    let parts: [number, number][] = [[r.a, r.b]];
    for (const z of zones.filter((z) => z.side === r.side)) parts = parts.flatMap(([a, b]) => [[a, Math.min(b, z.from)], [Math.max(a, z.to), b]].filter(([p, q]) => q - p > 0.05) as [number, number][]);
    for (const [a, b] of parts) {
      const { count, stretch } = runOf(b - a);
      for (let i = 0; i < count; i++) {
        pieces.push({ piece: `int_${style}_wall`, at: on(r.side, a + (i + 0.5) * ((b - a) / count)), turn: FACE[r.side], scale: [stretch, sy, 1] });
        // (a hall's long walls: a column at each seam between two panels, against the wall)
        if (opts.columns && i > 0 && Math.max(w, d) >= 6 && b - a >= 4 && seam++ % 2 === 0) {
          const [x, z] = on(r.side, a + i * ((b - a) / count));
          const inward = 0.3;
          pieces.push({ piece: `int_${style}_column`, at: [x + (r.side === "w" ? inward : r.side === "e" ? -inward : 0), z + (r.side === "n" ? inward : r.side === "s" ? -inward : 0)], turn: 0, scale: [1, sy, 1] });
        }
      }
    }
  }
  // A post where two runs meet at a square corner of the room
  const at = (side: Side, u: number) => runs.some((r) => r.side === side && r.a - 0.05 <= u && r.b + 0.05 >= u);
  for (const [x, z, s1, u1, s2, u2] of [[0, 0, "n", 0, "w", 0], [w, 0, "n", w, "e", 0], [w, d, "s", w, "e", d], [0, d, "s", 0, "w", d]] as [number, number, Side, number, Side, number][]) {
    if (at(s1, u1) && at(s2, u2)) pieces.push({ piece: `int_${style}_corner`, at: [x, z], turn: 0, scale: [1, sy, 1] });
  }
  // A gallery's or a landing's open side: the style's rail
  for (const r of rails) {
    const { count, stretch } = runOf(r.b - r.a);
    for (let i = 0; i < count; i++) pieces.push({ piece: `int_${style}_railing`, at: on(r.side, r.a + (i + 0.5) * ((r.b - r.a) / count)), turn: FACE[r.side], scale: [stretch, 1, 1] });
  }
  // A hall's floor of the style's tiles, and any room's ceiling where it has one drawn (the tile's origin is its middle; 2026-12-05, the user: the ceilings were plain grey)
  if (opts.hall || opts.ceiling) {
    const [across, down] = [runOf(w), runOf(d)];
    for (let i = 0; i < across.count; i++) {
      for (let j = 0; j < down.count; j++) {
        const c: [number, number] = [(i + 0.5) * (w / across.count), (j + 0.5) * (d / down.count)];
        if (opts.hall) pieces.push({ piece: `int_${style}_floor_tile`, at: c, turn: 0, scale: [across.stretch, 1, down.stretch] });
        if (opts.ceiling) pieces.push({ piece: `int_${style}_ceiling_tile`, at: c, turn: 0, scale: [across.stretch, sy, down.stretch] });
      }
    }
  }
  return { pieces, covered };
}
// A way in or a window on a round room's curve (2026-12-05): the style's door, arch or window bay in place of the plain one, set at the opening's angle about the ring's centre `c`
// (squares from the room's corner) on a ring of radius `r` ≥ INTERIOR_BAY_MIN_R; null where the opening takes no bay of its own (a secret way, a window of another size)
export function curvedBayOf(style: InteriorStyle, kind: string, pane: unknown, at: [number, number], c: [number, number], r: number, n: number): { piece: string; angle: number; across: number; out: number } | null {
  const name = kind === "door" ? "bay_door" : kind === "exit" ? "bay_arch" : kind === "window" && !pane ? "bay_window" : null;
  if (!name || r < INTERIOR_BAY_MIN_R) return null;
  // (a bay of the ring's own share, against the kit's of 22.5 degrees at its radius of 4: as bayRing measures it)
  return { piece: `int_${style}_${name}`, angle: Math.atan2(at[1] - c[1], at[0] - c[0]), across: ((r + 0.25) * Math.sin(Math.PI / n)) / ((KIT_RADIUS + 0.25) * Math.sin(Math.PI / BAYS)), out: r - 4 - 0.1 };
}
// The straight flight of a room's stairs (2026-12-05): the style's stair (2 wide, 3.22 long, rising 3.9 from its foot at z 0 to its head at z -3.22), fitted to a flight `across` wide
// and `length` long that rises `rise`
export const kitStairScale = (across: number, length: number, rise: number): [number, number, number] => [across / 2, rise / 3.9, length / 3.22];

// ---- Corridors of the interior kit (2026-12-05) -------------------------------------------------------------------------------------------------
// A corridor two squares wide in an imperial or hull building (a station's, a garrison's) is the corridor kit's tube, two squares a segment: a straight run, a T where a way opens in
// one side, a cross where ways open in both, a window segment where the plan has a window, a bulkhead every third plain segment; a closed end is the dead end, an end with a way
// in it the dead end with its door, and an end segment whose only way out is to one side the corner that turns into it.
export type CorridorFamily = "imperial" | "hull";
export const corridorFamilyOf = (style: InteriorStyle, wallPack: string | undefined): CorridorFamily | null => (wallPack === "hull" ? "hull" : style === "imperial" ? "imperial" : null);
export function corridorPlan(family: CorridorFamily, w: number, d: number, openings: { side: Side; at: number; kind: string }[]): RoomPiece[] | null {
  if (Math.min(w, d) !== 2 || Math.max(w, d) < 2) return null;
  const alongX = w > d;
  const length = Math.max(w, d);
  const n = Math.max(1, Math.round(length / 2));
  const each = length / n;
  // the sides across the corridor (its two long walls) and its ends
  const [left, right, head, foot]: Side[] = alongX ? ["n", "s", "w", "e"] : ["e", "w", "n", "s"];
  const ways = openings.filter((o) => o.kind !== "secret");
  const inSeg = (o: { at: number }, i: number) => o.at >= i * each - 1e-6 && o.at < (i + 1) * each - 1e-6;
  const out: RoomPiece[] = [];
  let plain = 0;
  for (let i = 0; i < n; i++) {
    const l = ways.some((o) => o.side === left && o.kind !== "window" && inSeg(o, i));
    const r = ways.some((o) => o.side === right && o.kind !== "window" && inSeg(o, i));
    const win = ways.some((o) => (o.side === left || o.side === right) && o.kind === "window" && inSeg(o, i));
    const end = i === 0 ? head : i === n - 1 ? foot : null;
    const endWay = end ? ways.some((o) => o.side === end) : false;
    // (the pieces run along the kit's z; `turn` lays them along the corridor and its T or corner to the side that opens)
    const base = alongX ? Math.PI / 2 : 0;
    let piece = "straight";
    let turn = base;
    if (l && r) piece = "cross";
    else if (l || r) {
      piece = end && !endWay && n > 1 ? "corner" : "t_junction";
      turn = base + (r ? Math.PI : 0);
    } else if (end && n > 1) {
      piece = endWay ? "dead_end_door" : "dead_end";
      turn = base + (i === 0 ? Math.PI : 0);
    } else if (win) piece = "window_straight";
    else if (plain++ % 3 === 2) piece = "bulkhead";
    const mid = (i + 0.5) * each;
    out.push({ piece: `int_corr_${family}_${piece}`, at: alongX ? [mid, d / 2] : [w / 2, mid], turn, scale: [1, 1, each / 2] });
  }
  return out;
}

// ---- Interior bays (2026-11-09) -------------------------------------------------------------------------------------------------------------
// The walls inside a round or oval room's curve: bays of the interior kit (built in Mixar on a circle of radius 4, two faces dressed, 22.5 degrees each), as many as fit the radius,
// stretched to meet, in the style of the room's building. Six styles; which a room takes follows its building's wall pack, else its world.
export type InteriorStyle = "desert" | "imperial" | "palace" | "republic" | "workshop" | "medical";
export function interiorStyleOf(wallPack: string | undefined, biome: string): InteriorStyle {
  switch (wallPack) {
    case "station": return "palace";
    case "industrial": case "criminal": return "workshop";
    case "military": case "hull": return "imperial";
    case "medical": return "medical";
    default: return biome === "urban" || biome === "temperate" ? "republic" : biome === "volcanic" ? "workshop" : biome === "station" ? "imperial" : "desert";
  }
}
export const INTERIOR_LOOK: Record<InteriorStyle, Record<number, RegionLook>> = {
  desert: { 0: { finish: "adobe" }, 1: { finish: "sandstone" }, 4: { finish: "planks" } },
  imperial: { 0: { finish: "concrete" }, 1: { finish: "sheen", colour: "#3a3f46" } },
  palace: { 0: { finish: "plaster" }, 1: { finish: "sheen", colour: "#c9a64a" }, 4: { finish: "planks" } },
  republic: { 0: { finish: "plaster", colour: "#f1ede4" }, 1: { finish: "sheen", colour: "#c9a64a" } },
  workshop: { 0: { finish: "corrugated" }, 1: { finish: "rustmetal" } },
  medical: { 0: { finish: "plaster", colour: "#eef2f4" }, 1: { finish: "sheen", colour: "#7fa4b8" } },
};
// (a ring smaller than this keeps the plain curved wall: the bays are made for a circle of radius 4 and meet badly on a tight one)
export const INTERIOR_BAY_MIN_R = 2.5;
export interface BayPlace { angle: number; across: number; out: number }
// The bays of the quarter ring that starts at `start` (0 east, a quarter turn south), of radius r; `from` and `to` (angles) are the part of it that is wall, where a way in or a
// window takes the rest. A whole quarter is the kit's bays as they were built; a part of one is filled with as many as fit, each stretched or narrowed to fill it exactly
// (2026-11-12, the user: stone inside a window seen from within a round room. A whole bay was kept where most of it was wall, and covered the window beside it.)
export function bayRing(r: number, start: number, from = start, to = start + Math.PI / 2): BayPlace[] {
  if (r < INTERIOR_BAY_MIN_R || to - from < 1e-3) return [];
  const n = baysFor(r);
  const step = (2 * Math.PI) / n;
  const whole = Math.abs(from - start) < 1e-6 && Math.abs(to - start - Math.PI / 2) < 1e-6;
  const count = whole ? Math.round(n / 4) : Math.max(1, Math.round((to - from) / step));
  const each = whole ? step : (to - from) / count;
  // (a bay of `each` radians across, against the kit's own of 22.5 degrees at its radius of 4: bayFit's measure)
  const across = ((r + 0.25) * Math.sin(each / 2)) / ((KIT_RADIUS + 0.25) * Math.sin(Math.PI / BAYS));
  const base = whole ? start : from;
  return Array.from({ length: count }, (_, j) => ({ angle: base + (j + 0.5) * each, across: whole ? bayFit(r, n).across : across, out: r - 4 - 0.1 }));
}
