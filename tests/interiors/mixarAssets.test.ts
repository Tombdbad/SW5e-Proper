// Every asset of the Mixar project SW5e_assets is in the game, and the world builder has a rule that places it (2026-12-05; the user: "ENSURE that ALL of these assets are
// available in-game for the worldbuilder logic to utilise"). shared/art/mixarAssets.json lists the project (tools/blender/export-mixar-kit.py --manifest); this test asks the
// rules themselves which pieces they can place (the facades, roofs and street decor of modular.ts, the rooms' and corridors' kit, the packs' furniture and what comes with it, the
// architecture kit's plans), and finds the few that components place by name in their source.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  STREET_DECOR, awningOf, corridorPlan, curvedBayOf, doorTopOf, drumDoorBay, facadePlan, roofEdgeOf, roofPropOf, roofTileOf, roomKitPlan, stoopOf,
  type ExtPack, type InteriorStyle, type OpeningKind,
} from "../../client/src/components/Map/interiors/modular";
import { CURVED, EXTRAS, OWN, PACKS, pieceOf } from "../../client/src/components/Map/interiors/packs";
import { baysFor, crownOf, gantryPlan, parapetPlan, portalOf, rampPlan, reliefOf, storeyPlan, type Family } from "../../client/src/components/Map/interiors/architecture";

interface Asset { name: string; collection: string; group: string; tris?: number; size?: number[] }
const manifest = JSON.parse(fs.readFileSync("shared/art/mixarAssets.json", "utf8")) as { assets: Asset[] };
const kit = JSON.parse(fs.readFileSync("shared/art/modularKit.json", "utf8")) as Record<string, { file: string }>;
const arch = JSON.parse(fs.readFileSync("shared/art/architectureKit.json", "utf8")) as Record<string, unknown>;
const glbNodes = (file: string): Set<string> => {
  const b = fs.readFileSync(file);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { nodes: { name: string }[] };
  return new Set(json.nodes.map((n) => n.name));
};
const src = (file: string) => fs.readFileSync(file, "utf8");
const MODELS = ["models", "kit", "people", "furniture", "buildings", "roomPieces", "vehicleShapes"].map((f) => src(`client/src/components/Map/${f}.tsx`)).join("\n");
const SITE = src("client/src/components/Map/siteAssets.tsx");
const LOCAL = ["LocalMap", "stairs", "mapParts", "roomShell", "townsfolk", "fightScenes", "worldLayer"].map((f) => src(`client/src/components/Map/${f}.tsx`)).join("\n");

const PACK_LIST: ExtPack[] = ["desert", "classical", "deco", "industrial", "hull", "frontier"];
const STYLES: InteriorStyle[] = ["desert", "imperial", "palace", "republic", "workshop", "medical"];
const FAMILIES: Family[] = ["adobe", "domed", "deco", "polar", "timber", "hull", "bunker"];

// What the rules place, and where
export function reachable(): Map<string, string> {
  const at = new Map<string, string>();
  const add = (name: string | null | undefined, where: string) => { if (name && !at.has(name)) at.set(name, where); };
  // The outsides of buildings
  for (const pack of PACK_LIST) {
    for (const type of ["", "general store", "public hangar", "city gate"]) {
      const openings: { side: "n" | "e" | "s" | "w"; at: number; kind: OpeningKind }[] = [{ side: "s", at: 4, kind: "door" }, { side: "s", at: 9, kind: "window" }, { side: "n", at: 6, kind: "window" }, { side: "e", at: 4, kind: "door" }];
      for (const s of facadePlan(pack, 12, 8, [0, 0, 0, 0], openings, type)) add(s.piece, "modular.ts facadePlan (walls, door and window panels, corners, overlays, features, door tops, stoops)");
    }
    for (let n = 0; n < 12; n++) add(roofPropOf(pack, n, 8)?.piece, "modular.ts roofPropOf (roof props)");
    for (let n = 0; n < 2; n++) add(roofEdgeOf(pack, n), "modular.ts roofEdgeOf (round the roof's edge)");
    add(roofTileOf(pack), "modular.ts roofTileOf (the roof's deck)");
    add(awningOf(pack), "modular.ts awningOf (over a door)");
    add(doorTopOf(pack), "modular.ts doorTopOf");
    add(stoopOf(pack), "modular.ts stoopOf");
    for (const r of [2.5, 4, 6, 9]) add(drumDoorBay(pack, r, baysFor(r)).piece, "modular.ts drumDoorBay (a round building's door bays)");
    // (a round building's wall and window bays: roomPieces.tsx KitRoomBlock, `ext_${pack}_bay_blank|window`)
    if (MODELS.includes("`ext_${pack}_bay_${/door/.test(p.piece) ? \"door\" : /blank/.test(p.piece) ? \"blank\" : \"window\"}`")) for (const k of ["blank", "window"]) add(`ext_${pack}_bay_${k}`, "roomPieces.tsx KitRoomBlock (a round building's bays)");
  }
  for (const list of Object.values(STREET_DECOR)) for (const k of list) {
    if (k.startsWith("mod:")) add(k.slice(4), "modular.ts STREET_DECOR (streets and yards)");
    if (k.startsWith("arch:")) add(k.slice(5).split("@")[0], "modular.ts STREET_DECOR (streets and yards)");
  }
  // The insides of rooms
  for (const style of STYLES) {
    const runs = (["n", "e", "s", "w"] as const).map((side) => ({ side, a: 0, b: side === "n" || side === "s" ? 10 : 8 }));
    const ways = [{ id: "d", side: "s" as const, at: 3, kind: "door" }, { id: "x", side: "e" as const, at: 4, kind: "exit" }, { id: "w", side: "w" as const, at: 4, kind: "window" }];
    for (const p of roomKitPlan(style, 10, 8, runs, [{ side: "n", a: 0, b: 10 }], ways, 3, { hall: true, columns: true, ceiling: true }).pieces) add(p.piece, "modular.ts roomKitPlan (a room's walls, corners, door/arch/window panels, columns, tiles, rails)");
    for (const kind of ["door", "exit", "window"]) add(curvedBayOf(style, kind, undefined, [4, 0], [4, 4], 4, 16)?.piece, "modular.ts curvedBayOf (a round room's door/arch/window bays)");
    if (MODELS.includes("modIntParts()?.[`int_${style}_bay_blank`]")) add(`int_${style}_bay_blank`, "models.tsx ModBays (a round room's wall bays)");
    if (MODELS.includes("`int_${kit}_door_leaf`")) add(`int_${style}_door_leaf`, "roomPieces.tsx KitLeaf (a door's leaf in a kit room)");
    if (LOCAL.includes("`int_${kit}_stair`")) add(`int_${style}_stair`, "stairs.tsx KitStair (a straight flight in a kit room)");
  }
  for (const family of ["imperial", "hull"] as const) {
    const plans = [
      corridorPlan(family, 2, 12, []),
      corridorPlan(family, 2, 12, [{ side: "n", at: 1, kind: "door" }, { side: "e", at: 3, kind: "door" }, { side: "w", at: 3, kind: "door" }, { side: "e", at: 7, kind: "window" }]),
      corridorPlan(family, 2, 8, [{ side: "e", at: 1, kind: "door" }, { side: "w", at: 5, kind: "door" }]),
    ];
    for (const plan of plans) for (const p of plan ?? []) add(p.piece, "modular.ts corridorPlan (a corridor of an imperial or hull building)");
  }
  // Furniture: the names of the room plans by pack and by the project's own pieces, and what comes with them
  const names = new Set([...Object.keys(OWN), ...Object.keys(CURVED), ...Object.values(PACKS).flatMap((p) => Object.keys(p.pieces))]);
  for (const name of names) {
    for (const pack of [undefined, ...Object.keys(PACKS)] as (keyof typeof PACKS | undefined)[]) {
      for (const curved of [false, true]) {
        const file = pieceOf(pack, name, true, curved);
        const m = file && /^\/assets\/mixar-modular\/(.+)\.glb$/.exec(file);
        if (m) add(`int_${m[1]}`, "packs.ts pieceOf (a room's furniture)");
      }
    }
  }
  for (const list of Object.values(EXTRAS)) for (const e of list) add(`int_${e.file.replace(/^mixar-modular\//, "")}`, "packs.ts EXTRAS (what comes with a piece)");
  // The architecture kit
  for (const family of FAMILIES) {
    for (let n = 0; n < 8; n++) add(crownOf(family, n, 8)?.piece, "architecture.ts crownOf (roof crowns)");
    add(portalOf(family), "architecture.ts portalOf (door frames)");
    for (const r of reliefOf(family)) add(r.piece, "architecture.ts reliefOf (wall reliefs)");
  }
  for (const family of ["drum", "adobe"] as const) for (const p of storeyPlan([0], 0, family)) add(p.piece, "architecture.ts storeyPlan (round towers)");
  for (const p of gantryPlan([0, Math.PI], [{ top: 3.4, dir: 1 }])) add(p.piece, "architecture.ts gantryPlan (gantry rings)");
  for (const piece of [undefined, "ramp_stone_arc_r4"]) for (const p of rampPlan({ top: 3.4, dir: 1, piece })) add(p.piece, "architecture.ts rampPlan (ramps)");
  for (const p of parapetPlan([{ top: 3.4, dir: 1 }])) add(p.piece, "architecture.ts parapetPlan (parapets)");
  for (const [name, where] of [["tube_walk", "models.tsx TubeWalk (covered walkways)"], ["platform_wide", "siteAssets.tsx CanopyDeck (a round tree hut's platform)"], ["platform_ring", "siteAssets.tsx CanopyDeck (a round stilt hut's platform)"],
    ["trunk_stair", "siteAssets.tsx CanopyDeck (the stair round a hut's tree)"], ["rope_bridge", "siteAssets.tsx CanopyBridge (a tree village's bridges)"], ["tree_great", "siteAssets.tsx tree village (great tree)"],
    ["tree_great_canopy", "siteAssets.tsx tree village (great tree)"], ["tree_great_conifer", "siteAssets.tsx tree village (great tree)"], ["tree_great_conifer_needles", "siteAssets.tsx tree village (great tree)"]] as const) {
    if (new RegExp(`["'\`]${name}["'\`]`).test(MODELS + SITE)) add(name, where);
  }
  return at;
}

// The pieces in the game's files that no rule places yet, each with why: kept here so that a new piece left unplaced fails the test, and one that gets a rule is taken off
export const NOT_YET: Record<string, string> = {
  pylon: "a bridge pylon: no planner sets a bridge between buildings on pylons yet",
  bridge_span: "a bridge's span between two buildings: no planner sets such a bridge yet",
  bridge_ramp: "the ramp up to a bridge between buildings: no planner sets such a bridge yet",
  tiers_r4: "a round tower's stepped tiers: built for the round hub-and-spoke plans, which no planner makes yet",
  ramp_stone_straight: "a straight stone ramp up a storey: the straight Ascent is still the code's",
  drum_adobe_r4: "a whole adobe drum of radius 4 (the round towers are built from its bays instead)",
  ...Object.fromEntries(["imperial", "hull"].flatMap((f) => ["arc22", "arc45", "arc90", "arc45_spoke"].map((a) => [`int_corr_${f}_${a}`, "a ring corridor's arc: no planner makes ring corridors yet (the radial plans)"]))),
  ms_common_spruce_branch: "a Megascans scan downloaded for the trees and not used by tools/blender/build-megascans-trees.py (its files are git-ignored: Fab Standard License)",
};

test("every asset of the Mixar project is in the game's files", () => {
  const ext = glbNodes("client/public/figures/modular_ext.glb");
  const int = glbNodes("client/public/figures/modular_int.glb");
  const archNodes = glbNodes("client/public/figures/architecture.glb");
  const species = glbNodes("client/public/figures/species.glb");
  const megascans = JSON.parse(fs.readFileSync("tools/megascans.json", "utf8")) as { trees: Record<string, unknown>; pieces: Record<string, unknown> };
  const treeScript = src("tools/blender/build-megascans-trees.py");
  assert.ok(manifest.assets.length >= 380, "the whole project is listed");
  for (const a of manifest.assets) {
    if (a.group === "exterior") assert.ok(ext.has(`sw5e_${a.name}`) && kit[a.name]?.file === "ext", `${a.name}: in modular_ext.glb and the catalogue`);
    else if (a.group === "interior") assert.ok(int.has(`sw5e_${a.name}`) && kit[a.name]?.file === "int", `${a.name}: in modular_int.glb and the catalogue`);
    else if (a.group === "furniture") assert.ok(fs.existsSync(`client/public/assets/mixar-modular/${a.name.replace(/^int_/, "")}.glb`), `${a.name}: its file in assets/mixar-modular`);
    else if (a.group === "architecture") assert.ok(archNodes.has(a.name) && arch[a.name] !== undefined, `${a.name}: in architecture.glb and architectureKit.json`);
    else if (a.group === "species") assert.ok(species.has(a.name), `${a.name}: in species.glb`);
    else if (a.group === "megascans") {
      // (the scans are built into the git-ignored public/megascans/*.glb from tools/refs/megascans: the record of each is tools/megascans.json, and the tree village's pieces are trees.glb's)
      const village = /^ms_village_(\w+?)__/.exec(a.name);
      const scan = a.name.replace(/^ms_(atlas_)?/, "").replace(/_[ac]$/, "").replace(/^norway_spruce$/, "norway_spruce_atlas");
      if (village) assert.ok(treeScript.includes(`"${village[1]}`) || treeScript.includes(`'${village[1]}`) || treeScript.includes(`${village[1]}__`), `${a.name}: built by build-megascans-trees.py`);
      else assert.ok(megascans.trees[scan] || megascans.pieces[scan], `${a.name}: recorded in tools/megascans.json`);
    } else assert.fail(`${a.name}: an asset of an unknown group ${a.group}`);
  }
});

test("the world builder has a rule for every asset of the Mixar project, but for the few listed with why", () => {
  const at = reachable();
  const megascans = JSON.parse(fs.readFileSync("tools/megascans.json", "utf8")) as { trees: Record<string, { use?: string }>; pieces: Record<string, unknown>; packs: Record<string, string[]> };
  const packed = new Set(Object.values(megascans.packs).flat());
  const missing: string[] = [];
  for (const a of manifest.assets) {
    if (NOT_YET[a.name]) continue;
    if (a.group === "species") continue;
    if (a.group === "megascans") {
      const scan = a.name.replace(/^ms_(atlas_)?/, "").replace(/_[ac]$/, "").replace(/^norway_spruce$/, "norway_spruce_atlas");
      // (a scan is placed when a biome's pack has it (terrain.ts ECOLOGY) or the trees are built of it (treePack.tsx, siteAssets.tsx); the village's pieces are the great trees')
      if (/^ms_village_/.test(a.name) || packed.has(scan) || (megascans.trees[scan] && !/not yet used/.test(megascans.trees[scan].use ?? ""))) continue;
      missing.push(a.name);
      continue;
    }
    if (!at.has(a.name)) missing.push(a.name);
  }
  assert.deepEqual(missing, [], "assets no rule places");
  for (const name of Object.keys(NOT_YET)) {
    assert.ok(manifest.assets.some((a) => a.name === name), `${name} is still in the project`);
    assert.ok(!at.has(name), `${name} has a rule now (${at.get(name)}): take it off NOT_YET`);
  }
});

test("the species heads are drawn for their species, and the horns and head-tails for those that have them", () => {
  const text = JSON.stringify(JSON.parse(fs.readFileSync("shared/art/speciesHeads.json", "utf8")));
  for (const a of manifest.assets.filter((x) => x.group === "species")) {
    if (a.name.startsWith("sphead_")) assert.ok(text.includes(a.name) || text.includes(a.name.replace(/^sphead_/, "")), `${a.name} is named in speciesHeads.json`);
    // (a look's horn style and head-tails: models.tsx, the figure's head)
    else assert.ok(MODELS.includes(`"${a.name}"`) || MODELS.includes(`kinds.${a.name}`), `${a.name} is drawn on a figure`);
  }
});

test("a room's kit: panels over the doors leave the way open, and the rest of the wall is panels", () => {
  const runs = [{ side: "s" as const, a: 0, b: 2.5 }, { side: "s" as const, a: 3.5, b: 8 }, { side: "n" as const, a: 0, b: 8 }, { side: "w" as const, a: 0, b: 6 }];
  const { pieces, covered } = roomKitPlan("desert", 8, 6, runs, [], [{ id: "d", side: "s", at: 3, kind: "door" }, { id: "s", side: "s", at: 6, kind: "secret" }], 3);
  assert.deepEqual(covered, ["d"], "the door has its panel, a secret way keeps the wall it hides in");
  const south = pieces.filter((p) => p.at[1] === 6 && p.piece === "int_desert_wall");
  assert.ok(south.every((p) => Math.abs(p.at[0] - 3) >= 1), "no plain panel over the door's panel");
  assert.ok(pieces.some((p) => p.piece === "int_desert_corner"), "a post where two runs meet");
  assert.equal(pieces.filter((p) => p.piece === "int_desert_corner").length, 2, "only at the two corners the west run meets (the east side has no wall drawn)");
  assert.equal(pieces.filter((p) => /column|floor_tile|ceiling/.test(p.piece)).length, 0, "an ordinary room has no columns or tiles");
});

test("a corridor of the kit: ends closed or with their door, T's where a way opens, the corner where an end turns into a side", () => {
  const plain = corridorPlan("hull", 2, 8, [])!.map((p) => p.piece.replace("int_corr_hull_", ""));
  assert.deepEqual(plain, ["dead_end", "straight", "straight", "dead_end"]);
  const turned = corridorPlan("hull", 2, 8, [{ side: "e", at: 1, kind: "door" }, { side: "s", at: 1, kind: "door" }])!.map((p) => p.piece.replace("int_corr_hull_", ""));
  assert.deepEqual(turned, ["corner", "straight", "straight", "dead_end_door"]);
  assert.equal(corridorPlan("hull", 3, 8, []), null, "a corridor three squares wide is the room's own walls");
});

test("the chairs round a cantina's table face the table (the kit's chairs are built facing +z)", async () => {
  const { EXTRAS: extras, extraSpots } = await import("../../client/src/components/Map/interiors/packs");
  const chair = extras["mixar-modular/cantina_table_round"].find((e) => e.place === "around")!;
  for (const s of extraSpots(chair, 1, 1, 0.5, [0.34, 0.72, 0.35])) {
    // (the chair's front, +z turned by its yaw, points at the table's middle)
    const front = [Math.sin(s.turn), Math.cos(s.turn)];
    const toward = [0.5 - s.at[0], 0.5 - s.at[2]];
    assert.ok(front[0] * toward[0] + front[1] * toward[1] > 0.3, `a chair at ${s.at[0].toFixed(2)},${s.at[2].toFixed(2)} faces the table`);
  }
});

test("every piece of a garden has a colour to be drawn in (2026-12-28: the beds round a fountain counted below nothing, and lost theirs)", async () => {
  const { plantGarden, pieceColours, paletteOf } = await import("../../client/src/components/Map/siteAssets");
  let beds = 0;
  for (let i = 0; i < 24; i++) for (const p of plantGarden({ x: -9, y: -7, width: 10 + (i % 5) * 3, height: 12 }, `garden${i}`, "temperate", "full")) {
    if (p.key === "flowerbed") beds++;
    const colours = pieceColours(p.key, p.v, paletteOf("temperate"));
    for (const c of [colours.leaf, colours.leaf2, colours.bark, colours.bloom[p.v % colours.bloom.length]]) assert.match(c, /^#[0-9a-f]{6}$/, `${p.key} ${p.v}`);
  }
  assert.ok(beds > 20);
});
