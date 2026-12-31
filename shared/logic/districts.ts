// Buildings planned room by room on one grid (their floors, stairwells, arenas and hangars) and filled, and the districts they stand in: the ground between them, the ways in, and what can be shoved or broken there.
import { looksWithReport } from "./stalberg";
import { outline, radiiOf as shapeRadii, waysStand, type Shape } from "./footprint";
import { caveMask, caveStyleOf, type CaveWay } from "./caves";
import { makeNode, type MaterialFamily } from "./shopsAndMaterials";
import { captivesOf, dealerTrade, isCellAsset, waterOf } from "./partyGear";
import { districtGround, districtLand, districtRelief, WAY_GRADE, type DistrictGround, type DistrictGroundSpec, type DistrictRect } from "./terrain";
import { GROUND_HANGARS, BLOCK_LENGTH, type Occupant, type Ship, type LootCache, type Area, type Path, type World, type WorldCatalog, createRandom, type Random, SITED, isSatellite, BUILDINGS, staffRole, DOORS, doorsOf, lawAt, LOOT, SHIP_ROLES, encounterBudget, lootRarities, SHIP_WORDS, type Context, nextId, uniqueName, title, childrenOf, trailOf, ancestor, linked, addPath, type Side, type AssetKind, type RoomAsset, type RoomLayout, type Form, type DistrictTheme, type DistrictPlan, type SiteGrounds } from "./worldModel";
import { fromStatBlock, encounter, isType, forcesOf, wildlife, person, locals, band } from "./statBlocks";
import { shipRoleNames } from "./starships";
import { type Furnishing, ROOM_PLANS, planFor, useKindOf, SECRET_WAYS, WINDOWLESS, OPPOSITE, range, overlap, standsAt, standingBeside, standsAll, floorFaults, floorsOf, LANDING, type StairBlock, stairBlock, paneFor, fitPane, paneName, ARCH_LEVEL, wallSquare, findSpot, furnishRoom, repairFloor, placeContents, formOf, footprintOf, visitorBerthSizes, hashOf, unitOf } from "./roomLayout";

// A droid that waits on tables, from the droid stat blocks
export function serviceDroid(ctx: Context): Occupant[] {
  const droids = ctx.catalog.monsters.filter((m) => /^T3-Series|utility droid/i.test(m.name) && m.experiencePoints <= 25);
  return droids.length ? [fromStatBlock(ctx, ctx.random.pick(droids), 1, "service droid", "neutral")] : [];
}

export function makeShip(ctx: Context, sizes: string[], status: Ship["status"], owner: string): Ship {
  const r = ctx.random;
  const size = r.pick(sizes);
  const table = ctx.catalog.starshipEquipment;
  const of = (type: string) => table.filter((e) => e.type === type);
  const one = (type: string) => (of(type).length ? [r.pick(of(type)).name as string] : []);
  // Fast drives are rare; most ships fly class 1 to 2, and the smallest have none
  const drives = of("Hyperdrive").filter((e) => e.cost > 0 && Number(e.hyperDriveClass) >= (r.chance(0.15) ? 0.5 : 1));
  const drive = size === "Tiny" && r.chance(0.7) ? undefined : drives.length ? r.pick(drives) : undefined;
  const mount = ["Tiny", "Small", "Medium"].includes(size) ? "Small" : "Huge";
  const guns = of("Weapon").filter((e) => e.weaponSize === mount);
  const weapons = guns.length ? Array.from({ length: SHIP_ROLES[size].weapons }, () => r.pick(guns).name as string) : [];
  const equipment = [...one("Armor"), ...(size === "Tiny" ? [] : one("Shield")), ...one("Reactor"), ...one("PowerCoupling"), ...(drive ? [drive.name] : []), ...weapons];
  const stock = ctx.catalog.travel.starshipSizes.find((s) => s.name === size)?.stockCost ?? 0;
  const fitted = equipment.reduce((sum, name) => sum + (table.find((e) => e.name === name)?.cost ?? 0), 0);
  return {
    id: nextId(ctx.world, "s"),
    name: uniqueName(ctx, () => `${r.pick(SHIP_WORDS[0])} ${r.pick(SHIP_WORDS[1])}`),
    size,
    role: r.pick(shipRoleNames(size)),
    tier: Math.min(5, Math.floor(ctx.world.partyLevel / 4)),
    status,
    owner,
    equipment,
    hyperdriveClass: drive?.hyperDriveClass,
    value: stock + fitted,
  };
}

// What a character is expected to earn over one level, from the Wealth by Level table
function levelEarnings(catalog: WorldCatalog, level: number): number {
  const wealth = catalog.wealthByLevel;
  const at = (l: number) => wealth[Math.min(wealth.length, Math.max(1, l)) - 1] ?? 0;
  return level >= wealth.length ? at(wealth.length) - at(wealth.length - 1) : at(level + 1) - at(level);
}

function makeLoot(ctx: Context, kind: string, danger: number, flags: { locked: boolean; hidden: boolean }): LootCache {
  const r = ctx.random;
  const table = LOOT[kind] ?? LOOT.cargo;
  const level = ctx.world.partyLevel;
  // Finds are sized against what the party should earn at its level; dangerous places hold more
  const earnings = levelEarnings(ctx.catalog, level) * ctx.world.partySize * (1 + danger / 4);
  const cap = Math.max(300, earnings * 0.3);
  const items: LootCache["items"] = [];
  const mundane = ctx.catalog.equipment.filter(
    (e) => table.equipment.includes(e.equipmentCategory) && e.cost > 0 && e.cost <= cap && (!table.only || table.only.test(e.name)),
  );
  let spent = 0;
  for (let i = 0, wanted = r.int(1, 3); i < wanted && mundane.length; i++) {
    const item = r.pick(mundane);
    if (spent + item.cost > cap && items.length) break;
    spent += item.cost;
    const existing = items.find((it) => it.name === item.name);
    if (existing) existing.quantity++;
    else items.push({ name: item.name, quantity: 1, source: "equipment" });
  }
  if (table.enhanced.length && r.chance(Math.min(0.95, table.enhancedChance * (1 + danger / 4)))) {
    const rarities = lootRarities(level, table.rare);
    const enhanced = ctx.catalog.enhancedItems.filter((e) => table.enhanced.includes(e.type) && rarities.includes(e.searchableRarity));
    if (enhanced.length) {
      const item = r.pick(enhanced);
      items.push({ name: item.name, quantity: 1, source: "enhancedItems", rarity: item.searchableRarity });
    }
  }
  return {
    id: nextId(ctx.world, "l"),
    name: r.pick(table.names),
    kind,
    credits: Math.round((table.credits * earnings * (0.5 + r.next())) / 10) * 10,
    items,
    ...(flags.locked ? { locked: 10 + 5 * Math.min(3, danger) } : {}),
    ...(flags.hidden ? { hidden: true } : {}),
  };
}

// Fills a room from its content codes. Nothing is placed that the room's purpose does not call for.
export function populateRoom(ctx: Context, room: Area) {
  const { world, random: r } = ctx;
  const building = world.areas[room.parentId!];
  const planet = ancestor(world, room.id, "planet");
  const template = BUILDINGS[building.type];
  const codes = room.tags.filter((t) => t.startsWith("code:")).map((t) => t.slice(5));
  const faction = building.faction ?? planet?.faction ?? world.antagonist;
  const speciesNames = (planet?.tags ?? []).filter((t) => t.startsWith("species:")).map((t) => t.slice(8));
  const hostileFaction = template?.hostile === "criminal" || (template?.hostile === "faction" && faction === world.antagonist);
  // One budget for the room, shared between the groups that would fight together
  const fights = codes.filter((c) => ["g", "b", "w", "h"].includes(c)).length;
  const budget = encounterBudget(world.partyLevel, world.partySize, room.danger) / Math.max(1, fights);
  room.occupants = [];
  room.ships = [];
  room.loot = [];
  const staff = staffRole(building.type, room.name);
  for (const code of codes) {
    if (code === "s") {
      const one = person(ctx, staff, r.chance(0.5) ? "friendly" : "neutral", speciesNames);
      // Merchants keep a line of goods; where there is no law, one in three runs a black market stall
      if (staff === "merchant") one.trade = lawAt(world, room.id) === 0 && r.chance(0.33) ? "black" : r.pick(MERCHANT_WARES);
      if (staff === "merchant") one.trade = dealerTrade(world, building, room, r) ?? one.trade;
      room.occupants.push(one);
    } else if (code === "P") {
      room.occupants.push(...captivesOf(ctx, room, building, speciesNames));
    } else if (code === "X") {
      room.occupants.push(person(ctx, "fence", "neutral", speciesNames));
    } else if (code === "R") {
      // A stallholder selling food and drink (an arena's betting hall)
      room.occupants.push({ ...person(ctx, "stallholder", r.chance(0.5) ? "friendly" : "neutral", speciesNames), trade: "refreshments" });
    } else if (code === "V") {
      // The great person of a house, who receives petitioners in the audience chamber
      room.occupants.push(person(ctx, "dignitary", "neutral", speciesNames));
    } else if (code === "p") {
      room.occupants.push(...locals(ctx, room, speciesNames, /bar|cantina|commons|promenade/i.test(room.name) ? r.int(2, 4) : r.int(1, 3)));
    } else if (code === "A") {
      // The arena's crowd, at the rail of a tier round the pit
      room.occupants.push(...locals(ctx, room, speciesNames, r.int(10, 16)));
    } else if (code === "m") {
      room.occupants.push(...band(ctx, speciesNames));
    } else if (code === "D") {
      if (r.chance(0.7)) room.occupants.push(...serviceDroid(ctx));
    } else if (code === "g" || code === "b") {
      const forces = forcesOf(ctx, template?.hostile === "criminal" ? "pirate syndicate" : faction);
      if (hostileFaction && budget > 0) {
        const pool = code === "b" && forces.leaders.length ? forces.leaders : forces.troops;
        // The way in is held by two at least: one keeps the post, the other walks a round
        const least = code === "g" && room.gateway ? 2 : 1;
        const found = encounter(ctx, pool, code === "b" ? budget * 1.5 : budget, code === "b" ? "leader" : "guard", least);
        room.occupants.push(...(found.length ? found : encounter(ctx, forces.troops, budget, "guard", least)));
        if (least > 1) guardTheGate(room);
      } else if (code === "g") {
        // A faction that is not the enemy still posts sentries; they are not a fight
        const able = forces.troops.filter((m) => m.experiencePoints <= 450);
        const sentries = able.some((m) => isType(m, /human/i)) ? able.filter((m) => isType(m, /human/i)) : able;
        if (sentries.length) room.occupants.push(fromStatBlock(ctx, r.pick(sentries), r.int(1, 2), "guard", "neutral"));
        else room.occupants.push(person(ctx, "guard", "neutral", speciesNames));
      } else {
        room.occupants.push(person(ctx, staff, "neutral", speciesNames));
      }
    } else if (code === "w" && budget > 0) {
      room.occupants.push(...encounter(ctx, wildlife(ctx, planet?.type ?? "temperate"), budget, "wildlife"));
    } else if (code === "h" && budget > 0) {
      const horrors = ctx.catalog.monsters.filter((m) => isType(m, /aberration|undead/i));
      room.occupants.push(...encounter(ctx, horrors, budget, "horror"));
    } else if (code === "d") {
      const droids = ctx.catalog.monsters.filter((m) => isType(m, /^droid/i) && m.experiencePoints <= 25 && !/probe|remote|interrog|seeker|sabotage|tracker/i.test(m.name));
      if (droids.length) room.occupants.push(fromStatBlock(ctx, r.pick(droids), 1, "utility droid", "neutral"));
    } else if (code === "S") {
      const sizes = /pad|field/i.test(room.name) ? ["Tiny", "Small"] : /hangar/i.test(room.name) ? ["Small"] : ["Small", "Medium"];
      const owners = room.occupants.filter((o) => !o.statBlock && o.count === 1).map((o) => o.name);
      room.ships.push(makeShip(ctx, sizes, building.type === "docking ring" ? "docked" : "landed", owners[0] ?? faction));
    } else if (code.startsWith("N:")) {
      room.loot.push(makeNode(ctx.random, nextId(world, "n"), code.slice(2) as MaterialFamily, room.danger));
    } else if (code.startsWith("L:")) {
      room.loot.push(makeLoot(ctx, code.slice(2), room.danger, { locked: codes.includes("K"), hidden: codes.includes("H") }));
    }
  }
}

// A hostile way in always has a sentry on the post and another on a round
export function guardTheGate(room: Area): boolean {
  const guards = room.occupants.filter((o) => o.role === "guard" && o.disposition === "hostile");
  if (!guards.length || guards.reduce((sum, o) => sum + o.count, 0) >= 2) return false;
  guards[0].count = 2;
  return true;
}

// Windows a room gets besides the one or two that detailBuilding gives it (house rule, dice of their own, so the world is made as it was):
// every outside wall of a room that would have windows gets a window, and a long one two, kept a square clear of doors and of each other.
// The window of each is the kind of its building's (paneFor). Not for caves, fortified rooms (slits stay slits: paneFor says so, and they let
// in little), the places that have none (WINDOWLESS), the floors under the ground, or a world not built (wild). Done again, nothing is added twice
// (a wall that already has its windows is left).
export function moreWindows(world: World, building: Area) {
  if (building.type === "cave" || doorsOf(building.type, "") === DOORS.wild) return;
  const station = trailOf(world, building.id).some((a) => a.type === "station");
  const rooms = childrenOf(world, building.id).filter((a) => a.kind === "room" && a.layout);
  for (const room of rooms) {
    const l = room.layout!;
    if (formOf(room) || l.shape || WINDOWLESS.test(room.name) || (l.level ?? 0) < 0 || room.tags.includes("code:K") || room.tags.includes("code:H")) continue;
    const r = createRandom(hashOf(`${room.id}|windows`));
    for (const side of ["n", "s", "e", "w"] as Side[]) {
      const length = side === "n" || side === "s" ? l.width : l.height;
      const faces = (i: number) => {
        const s = wallSquare(l, side, i);
        const beyond: RoomLayout = { x: l.x + s.x + (side === "e" ? 1 : side === "w" ? -1 : 0), y: l.y + s.y + (side === "s" ? 1 : side === "n" ? -1 : 0), width: 1, height: 1, assets: [], level: l.level, climb: l.climb, tall: l.tall };
        return standsAt(l, s.x, s.y) && !rooms.some((other) => other !== room && overlap(beyond, other.layout!) && floorsOf(beyond)[0] <= floorsOf(other.layout!)[1] && floorsOf(other.layout!)[0] <= floorsOf(beyond)[1]);
      };
      // (the squares of this wall that face the open, a square clear of every door, window and thing standing against it)
      const clear = (i: number) => {
        if (i < 1 || i > length - 2 || !faces(i)) return false;
        return !l.assets.some((a) => (a.side ? a.side === side && Math.abs((side === "n" || side === "s" ? a.x : a.y) - i) <= 1 : a.x <= wallSquare(l, side, i).x + 1 && wallSquare(l, side, i).x - 1 < a.x + a.w && a.y <= wallSquare(l, side, i).y + 1 && wallSquare(l, side, i).y - 1 < a.y + a.h && a.blocks));
      };
      const have = l.assets.filter((a) => a.kind === "window" && a.side === side).length;
      const want = Math.min(length >= 8 ? 2 : 1, 2) - have;
      for (let k = 0; k < want; k++) {
        const free = Array.from({ length }, (_, i) => i).filter(clear);
        if (!free.length) break;
        const at = free.length > 1 && k === 0 && have === 0 && length >= 8 ? free[Math.floor(free.length / 4)] : r.pick(free);
        const pane = fitPane(paneFor(building.type, room.name, station, r), at, length);
        const s = wallSquare(l, side, at);
        l.assets.push({ id: `${room.id}-${l.assets.length + 1}`, kind: "window", name: paneName(pane, station), ...s, w: 1, h: 1, side, pane, to: building.id });
      }
    }
  }
}
export const tagNumber = (a: Pick<Area, "tags">, name: string): number | undefined => {
  const tag = a.tags.find((t) => t.startsWith(`${name}:`));
  return tag === undefined ? undefined : Number(tag.slice(name.length + 1));
};

export const tagId = (a: Pick<Area, "tags">, name: string): string | undefined => a.tags.find((t) => t.startsWith(`${name}:`))?.slice(name.length + 1);
export const WILD_BUILDINGS = ["cave", "ruin", "wreck", "camp", "trailhead", "sewer", "sewer access"];
const OPEN_GROUNDS = ["landing field", "landing pad", "speeder platform"];
// Buildings that may be round or oval when they are one room (see planBuilding): the towns' guard posts, a cantina
// or a cookshop's round hall, the shops that are one room, and any hut, shrine or tower a world may add later
// (more of them since 2026-10-30, the user: "We should try to have a greater number of circular/oval buildings")
// (2026-11-06, the user: "round buildings, rooms, and gantries to REPLACE the VAST majority of old square buildings (square buildings should be
// RARE)"; asked which may stay square: "Hangars and warehouses, Slums and shanties". So every kind is round but these, the open grounds, the ground
// hangars and the wild places)
const SQUARE_BUILDINGS = /^(warehouse|refuelling depot|cargo hangar|public hangar|private hangar|royal hangar|shipyard|tenements|slum|shanty|shanties|shantytown|junkyard)$/i;
const ROUND_BUILDINGS = { test: (type: string) => !SQUARE_BUILDINGS.test(type) && !OPEN_GROUNDS.includes(type) && !GROUND_HANGARS.includes(type) && !WILD_BUILDINGS.includes(type) };
export const UNDERGROUND = /cellar|basement|crypt|vault|hidden compartment|escape tunnel|detention|sewer|deep chamber/i;
const UPSTAIRS = /apartment|quarters|offices|command room|operations room|control room|tower|rooftop|lookout|bridge|port office|guest rooms|bedchambers/i;
// Hangars that stand on the ground, with sliding doors in the roof, for ships to put down in (see SITES)
const SHIP_ROOMS = /docking|hangar|landing|berth|\barm\b/i;
const TALL_ROOMS = /main bar|workfloor|engineering deck|storage floor|container stacks|reading hall|audience chamber|loading dock|concourse|hangar|docking bay/i;
export const HOSTILE_AIR = ["volcanic", "ice", "barren", "gas giant", "ocean"];
export const holdsShips = (room: Pick<Area, "ships" | "tags" | "name">) => room.ships.length > 0 || room.tags.includes("code:S") || SHIP_ROOMS.test(room.name);

// The floor each room is on, by what it is for; the rooms a ship can stand in are on the top floor
function levelsOf(building: Area, rooms: Area[]): Map<string, number> {
  const levels = new Map<string, number>();
  let top = 0;
  for (const room of rooms) {
    // A room may name its floor (code F<n>; F-1 under the ground), as the rooms of a palace do
    const named = room.tags.find((t) => /^code:F-?\d+$/.test(t));
    // (a way in from the street is on the ground, whatever it is called: a hideout's lookout, an escape tunnel)
    // (a cave goes down into the ground (2026-10-30, the user: "the first room should gently slope a long way down so the rooms' ceilings
    // cannot be seen above ground"): its mouth is on the surface, its tunnels and dens a floor under it, a deep chamber two)
    const level = named ? Number(named.slice(6)) : room.gateway ? 0 : building.type === "cave" ? (/deep/i.test(room.name) ? -2 : -1) : UNDERGROUND.test(room.name) ? -1 : UPSTAIRS.test(room.name) && !OPEN_GROUNDS.includes(building.type) ? 1 : 0;
    levels.set(room.id, level);
    top = Math.max(top, level);
  }
  if (rooms.length > 1 && !WILD_BUILDINGS.includes(building.type) && !OPEN_GROUNDS.includes(building.type) && !GROUND_HANGARS.includes(building.type)) {
    for (const room of rooms) if (holdsShips(room)) levels.set(room.id, Math.max(1, top));
  }
  return levels;
}

// Puts a room of its own between two rooms on different floors, and now and then corridors,
// walkways, a gallery and a ladder. Rooms already joined by one are left alone, so this can be
// run again on a building that has been edited.
// A round or oval room (see footprint.ts) can only have a neighbour through a corridor: a room set against its curve
// would cover squares that are cut away. So one room of a round kind of building is marked `round`, and every
// door that joins it to another room on its floor is split with a corridor (as a stairway is, in linkLevels). The
// planner (planBuilding) makes it round where the corridors meet its standing squares.
function linkRounds(world: World, building: Area, seed: number) {
  if (!ROUND_BUILDINGS.test(building.type) || WILD_BUILDINGS.includes(building.type) || building.tags.includes("rounded")) return;
  building.tags.push("rounded");
  const all = childrenOf(world, building.id).filter((a) => a.kind === "room" && !formOf(a));
  // (the floors over and under a ground room are drums of its shape, a round tower: only the ground room is picked; see "Round towers")
  const rooms = all.filter((a) => !a.tags.some((t) => t.startsWith("stack:") || t.startsWith("under:")));
  void seed;
  // (an arena's floor is always round: the amphitheatre)
  const bowl = building.type === "arena" ? rooms.find((a) => /^arena floor$/i.test(a.name)) : undefined;
  // (2026-11-06, the overhaul: every room of it that is not a ship's bay or a stack's floor, not one or two: a building is round pods joined by
  // corridors. The stacks are left to linkFloors; an ocean world's buildings, round three rooms at a time before, are now as round as any)
  if (!rooms.length) return;
  const picked = bowl ? [bowl] : rooms.filter((a) => !holdsShips(a));
  for (const room of picked) if (!room.tags.includes("round")) room.tags.push("round");
  // (the floors of all its rooms: the door from a round room to one on its floor is split, whatever is stacked over either)
  const levels = levelsOf(building, all);
  const station = trailOf(world, building.id).some((a) => a.type === "station");
  for (const room of picked) for (const path of [...world.paths]) {
    if (path.kind !== "door") continue;
    const a = world.areas[path.from];
    const b = world.areas[path.to];
    const other = a === room ? b : b === room ? a : undefined;
    if (!other || other.parentId !== building.id || formOf(other) || levels.get(other.id) !== levels.get(room.id)) continue;
    const link: Area = {
      id: nextId(world, "a"), kind: "room", parentId: building.id, name: `Corridor to ${other.name}`, type: "corridor", description: "",
      tags: ["form:corridor", `low:${levels.get(room.id) ?? 0}`, "rise:0"], position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], faction: building.faction,
    };
    world.areas[link.id] = link;
    world.paths.splice(world.paths.indexOf(path), 1);
    const plain = station ? "Hatch" : "Doorway";
    const { locked, hidden, label, travel } = path;
    const first = a === room ? [room, link] : [other, link];
    const second = a === room ? [link, other] : [link, room];
    world.paths.push(
      { id: nextId(world, "p"), from: first[0].id, to: first[1].id, kind: "door", label: hidden ? label : plain, travel: "10 ft.", ...(hidden ? { hidden: true } : {}) },
      { id: nextId(world, "p"), from: second[0].id, to: second[1].id, kind: "door", label: locked ? label : plain, travel, ...(locked ? { locked } : {}) },
    );
  }
}

// A building of five rooms or more with no room of its own on an upper floor gets one or two, stacked: each takes the
// footprint of a ground room it has a door to (its partner), one level up (see planBuilding). The rooms are not the way in,
// a yard, a store or a bay. Once per building (tag "floored").
function linkFloors(world: World, building: Area, seed: number) {
  if (WILD_BUILDINGS.includes(building.type) || OPEN_GROUNDS.includes(building.type) || GROUND_HANGARS.includes(building.type) || building.tags.includes("floored")) return;
  building.tags.push("floored");
  const real = childrenOf(world, building.id).filter((a) => a.kind === "room" && !formOf(a));
  if (real.length < 5) return;
  const levels = levelsOf(building, real);
  const tall = (a: Area) => a.tags.includes("tall") || TALL_ROOMS.test(a.name);
  const ground = real.filter((a) => !a.gateway && !/entr|gate|lobby|reception|foyer|hall\b|stall|yard|bay|cellar|basement|vault|sewer|roof|hangar|dock|kitchen|store/i.test(a.name) && !holdsShips(a) && !tall(a));
  const partnerOf = (room: Area) => world.paths
    .filter((p) => p.kind === "door" && (p.from === room.id || p.to === room.id))
    .map((p) => world.areas[p.from === room.id ? p.to : p.from])
    .find((o): o is Area => !!o && real.includes(o) && o !== room && (levels.get(o.id) ?? 0) === 0 && !holdsShips(o) && !o.gateway && !tall(o) && !o.tags.some((t) => t.startsWith("stack:")) && !real.some((u) => u.tags.includes(`stack:${o.id}`)));
  // A room that is already on an upper floor by name is stacked on the ground room it opens off, as well
  for (const room of real) {
    if ((levels.get(room.id) ?? 0) < 1 || /roof|gallery/i.test(room.name) || tall(room) || holdsShips(room)) continue;
    if (room.tags.some((t) => t.startsWith("stack:"))) continue;
    const partner = partnerOf(room);
    if (partner && (levels.get(partner.id) ?? 0) === (levels.get(room.id) ?? 0) - 1) room.tags.push(`stack:${partner.id}`);
  }
  // Ground rooms made into upper rooms, up to a quarter of the building's rooms (at most three)
  const upper = real.filter((a) => (levels.get(a.id) ?? 0) > 0 || a.tags.some((t) => t.startsWith("stack:"))).length;
  const urban = trailOf(world, building.id).some((a) => a.kind === "planet" && a.type === "urban");
  const count = Math.min(urban ? 4 : 3, Math.floor(real.length / (urban ? 3 : 4))) - upper;
  const r = createRandom(seed + Number(building.id.replace(/\D/g, "") || 1) * 3407 + 41);
  // A tower of more than two floors: in a building of eight rooms or more, a third floor stacked on one of the upper rooms, reached by
  // a stairwell of its own (a room on the second floor is the partner; the passage between them is made here)
  const addTower = () => {
    if (real.length < 8 || !r.chance(urban ? 0.95 : 0.6)) return;
    // A floor stacked on the highest stacked room (or another), up to the fourth floor; on a city planet the towers rise higher
    for (let storey = 0; storey < (urban ? 2 : 1); storey++) {
      const levelOf = (a: Area) => Math.max(levels.get(a.id) ?? 0, Number(a.tags.find((t) => /^code:F\d+$/.test(t))?.slice(6) ?? 0), a.tags.some((t) => t.startsWith("stack:")) ? 1 : 0);
      const second = r.shuffle(real.filter((a) => levelOf(a) >= 1 && levelOf(a) < 3 && a.tags.some((t) => t.startsWith("stack:")) && !tall(a) && !real.some((u) => u.tags.includes(`stack:${a.id}`))))[0];
      // (not one that already opens onto the second room: a second path between the same two rooms is a duplicate)
      const joined = (a: Area) => !!second && world.paths.some((p) => (p.from === a.id && p.to === second.id) || (p.to === a.id && p.from === second.id));
      const third = r.shuffle(ground.filter((a) => a !== second && !a.tags.some((t) => t.startsWith("stack:")) && !real.some((u) => u.tags.includes(`stack:${a.id}`)) && !a.tags.includes("round"))).find((a) => !joined(a));
      if (!second || !third) return;
      third.tags = third.tags.filter((t) => !/^code:F-?\d+$/.test(t));
      third.tags.push(`code:F${levelOf(second) + 1}`, `stack:${second.id}`);
      ground.splice(ground.indexOf(third), 1);
      world.paths.push({ id: nextId(world, "p"), from: third.id, to: second.id, kind: "door", label: "Stairs", travel: "20 ft." });
    }
  };
  if (count <= 0 || !r.chance(0.85)) {
    addTower();
    return;
  }
  let made = 0;
  for (const room of r.shuffle([...ground])) {
    if (made >= count) break;
    const partner = partnerOf(room);
    // (a room already stacked on, or that another room is stacked on, is not stacked again)
    if (!partner || room.tags.some((t) => t.startsWith("stack:")) || real.some((u) => u.tags.includes(`stack:${room.id}`))) continue;
    room.tags.push("code:F1", `stack:${partner.id}`);
    ground.splice(ground.indexOf(partner), 1);
    made++;
  }
  addTower();
}

// Every room over or under the ground floor of a built building stands in a column: on the footprint of a ground room (its host),
// over it (stacked, "stack:<id>", as linkFloors stacks them) or under it (a basement, "under:<id>"). Each column gets a stair
// block (see "Stair blocks"): a hall, a switchback up for each floor over the host and one down to the basement, with their paths.
// A column has a floor over its host and a basement under it, so that its block is five lanes wide: a storeroom is added where the
// building has nothing to put there. A passage of a room in a column to a room that is not in it is moved down to their hosts on
// the ground (the column's block is the way between its floors); the lock or secret of the way into the room is kept for the door
// at the head (or foot) of its stairs. Rooms that no host can take (a hangar on the top floor, a tower with nothing under it) are
// left to linkLevels, which joins them by a lift. Once per building (tag "columned").
function linkColumns(world: World, building: Area, seed: number) {
  if (WILD_BUILDINGS.includes(building.type) || OPEN_GROUNDS.includes(building.type) || GROUND_HANGARS.includes(building.type) || building.tags.includes("columned")) return;
  building.tags.push("columned");
  const real = childrenOf(world, building.id).filter((a) => a.kind === "room" && !formOf(a));
  if (!real.length) return;
  const r = createRandom(seed + Number(building.id.replace(/\D/g, "") || 1) * 5003 + 29);
  const trail = trailOf(world, building.id);
  const station = trail.some((a) => a.type === "station");
  const urban = trail.some((a) => a.kind === "planet" && a.type === "urban");
  const levels = levelsOf(building, real);
  const level = (a: Area) => levels.get(a.id) ?? 0;
  const tall = (a: Area) => a.tags.includes("tall") || TALL_ROOMS.test(a.name);
  const over = (a: Area) => real.find((u) => u.tags.includes(`stack:${a.id}`));
  const under = (a: Area) => real.find((u) => u.tags.includes(`under:${a.id}`));
  const member = (a: Area) => !!tagId(a, "stack") || !!tagId(a, "under");
  const neighbours = (room: Area) => world.paths
    .filter((p) => p.kind === "door" && (p.from === room.id || p.to === room.id))
    .map((p) => world.areas[p.from === room.id ? p.to : p.from])
    .filter((o): o is Area => !!o && real.includes(o) && o !== room);
  // A ground room a column can stand on: not double height, not a hangar (since 2026-11-06 a round one too: a round tower, its floors drums on the
  // drum, joined by ramps outside it or a spiral stair inside, see "Round towers")
  const hostable = (a: Area) => level(a) === 0 && !member(a) && !tall(a) && !holdsShips(a);
  const biome = trail.find((a) => a.kind === "planet")?.type ?? "";
  const setFloor = (room: Area, floor: number, tag: string) => {
    room.tags = room.tags.filter((t) => !/^code:F-?\d+$/.test(t));
    room.tags.push(`code:F${floor}`, tag);
    levels.set(room.id, floor);
  };
  // Rooms over the ground, lowest first, on the top of a column a floor down (or the highest top there is under them)
  for (const room of real.filter((a) => level(a) >= 1 && !holdsShips(a) && !tall(a)).sort((p, q) => level(p) - level(q))) {
    if (member(room)) continue;
    const near = neighbours(room);
    let pick: Area | undefined;
    // (the floor it names first, then lower, then higher: a rooftop over the apartments when the lobby already has them over it)
    const floors = [...Array.from({ length: level(room) }, (_, i) => level(room) - 1 - i), ...Array.from({ length: 4 }, (_, i) => level(room) + i)];
    for (const below of floors) {
      if (pick) break;
      const tops = real.filter((a) => a !== room && !over(a) && (below === 0 ? hostable(a) : level(a) === below && !!tagId(a, "stack") && !tall(a) && !holdsShips(a)));
      pick = tops.find((a) => near.includes(a) && !a.gateway) ?? tops.find((a) => !a.gateway && under(a)) ?? tops.find((a) => !a.gateway) ?? tops[0];
    }
    if (pick) setFloor(room, level(pick) + 1, `stack:${pick.id}`);
  }
  // Rooms under the ground, under the room they open off where it can take them, else under a column that has no basement; a vault,
  // a crypt, cells or anything deep goes under a basement where there is one (a sub-basement, two floors down), and so does a room
  // no ground room is left for
  const DEEP = /vault|crypt|detention|holding cell|deep|sealed/i;
  const bottoms = () => real.filter((a) => tagId(a, "under") && !under(a) && level(a) > -MAX_DEPTH);
  for (const room of real.filter((a) => level(a) < 0).sort((p, q) => Number(DEEP.test(p.name)) - Number(DEEP.test(q.name)))) {
    if (member(room)) continue;
    const near = neighbours(room);
    const hosts = real.filter((a) => hostable(a) && !under(a));
    const deep = DEEP.test(room.name) ? bottoms()[0] : undefined;
    const pick = deep ?? hosts.find((a) => near.includes(a) && !a.gateway && over(a)) ?? hosts.find((a) => near.includes(a) && !a.gateway) ?? hosts.find((a) => !a.gateway && over(a)) ?? hosts.find((a) => !a.gateway) ?? hosts[0] ?? bottoms()[0];
    if (pick) setFloor(room, level(pick) - 1, `under:${pick.id}`);
  }
  const make = (name: string, form: Form | undefined, tags: string[]): Area => {
    const area: Area = {
      id: nextId(world, "a"), kind: "room", parentId: building.id, name, type: name.toLowerCase(), description: "",
      tags: [...(form ? [`form:${form}`] : []), ...tags], position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], faction: building.faction,
    };
    world.areas[area.id] = area;
    return area;
  };
  const add = (name: string, floor: number, tag: string) => {
    const room = make(name, undefined, [`code:F${floor}`, tag]);
    real.push(room);
    levels.set(room.id, floor);
  };
  // A building of five rooms or more is never all on one floor: one of its ground rooms gets a column
  if (real.length >= 5 && real.every((a) => level(a) === 0)) {
    const host = real.find((a) => hostable(a) && !a.gateway) ?? real.find(hostable);
    if (host) add(station ? "Upper deck store" : "Upper storeroom", 1, `stack:${host.id}`);
  }
  const hosts = real.filter((a) => level(a) === 0 && (over(a) || under(a)));
  const top = (a: Area): Area => { let x = a; while (over(x)) x = over(x)!; return x; };
  const bottom = (a: Area): Area => { let x = a; while (under(x)) x = under(x)!; return x; };
  // Each column has a floor over its host and a basement under it
  for (const host of hosts) {
    if (!over(host)) add(station ? "Upper deck store" : "Upper storeroom", 1, `stack:${host.id}`);
    if (!under(host)) add(station ? "Lower deck store" : "Storage cellar", -1, `under:${host.id}`);
  }
  // A city planet builds high: the tallest column of a building rises to three to five floors over the ground (house rule), each
  // floor more of what the building is; some go down a floor further, to a sub-basement
  if (urban && hosts.length) {
    const tallest = [...hosts].sort((p, q) => level(top(q)) - level(top(p)))[0];
    const want = r.int(3, MAX_HEIGHT);
    for (let floor = level(top(tallest)) + 1; floor <= want; floor++) add(`${upperFloorOf(building.type, station)}, floor ${floor}`, floor, `stack:${top(tallest).id}`);
    if (level(bottom(tallest)) > -MAX_DEPTH && r.chance(0.4)) add(station ? "Lower hold" : "Sub-basement", level(bottom(tallest)) - 1, `under:${bottom(tallest).id}`);
  }
  // The ground room a room's column stands on (itself, for a room on the ground that is in none)
  const hostOf = (a: Area): Area => {
    let x = a;
    for (let guard = 0; guard < 8; guard++) {
      const lower = tagId(x, "stack") ?? tagId(x, "under");
      if (!lower || !world.areas[lower]) break;
      x = world.areas[lower];
    }
    return x;
  };
  const plain = station ? "Hatch" : "Doorway";
  // The passages of the rooms in columns: the way in keeps its lock or secret for the door into the room; any passage between two
  // columns (or a column and another room) becomes one between the rooms they stand on
  const joined = (a: Area, b: Area) => world.paths.some((p) => (p.from === a.id && p.to === b.id) || (p.from === b.id && p.to === a.id));
  for (const path of [...world.paths]) {
    if (path.kind !== "door") continue;
    const a = world.areas[path.from];
    const b = world.areas[path.to];
    if (!a || !b || a.parentId !== building.id || b.parentId !== building.id || formOf(a) || formOf(b) || (!member(a) && !member(b))) continue;
    for (const m of [a, b]) {
      if (!member(m) || m.tags.some((t) => t.startsWith("entry:"))) continue;
      if (path.locked) m.tags.push(`entry:locked:${path.locked}`, `entry:label:${path.label}`);
      if (path.hidden) m.tags.push("entry:hidden", `entry:label:${path.label}`);
    }
    world.paths.splice(world.paths.indexOf(path), 1);
    const [ha, hb] = [hostOf(a), hostOf(b)];
    if (ha !== hb && !joined(ha, hb)) world.paths.push({ id: nextId(world, "p"), from: ha.id, to: hb.id, kind: "door", label: path.locked || path.hidden ? plain : path.label, travel: path.travel });
  }
  // The blocks
  const door = (from: Area, to: Area, extra: Partial<Path> = {}) => world.paths.push({ id: nextId(world, "p"), from: from.id, to: to.id, kind: "door", label: plain, travel: "10 ft.", ...extra });
  // (the way into a room of a column, at the head or foot of its stairs, as its way in was: locked, hidden)
  const into = (room: Area): Partial<Path> => {
    const locked = room.tags.find((t) => t.startsWith("entry:locked:"));
    const label = room.tags.find((t) => t.startsWith("entry:label:"))?.slice(12);
    return { ...(locked ? { locked: Number(locked.slice(13)) } : {}), ...(room.tags.includes("entry:hidden") ? { hidden: true } : {}), ...(label && (locked || room.tags.includes("entry:hidden")) ? { label } : {}) };
  };
  for (const host of hosts) {
    const chain: Area[] = [];
    for (let x = over(host); x; x = over(x)) chain.push(x);
    const deep: Area[] = [];
    for (let x = under(host); x; x = under(x)) deep.push(x);
    const roomAt = (f: number): Area => (f === 0 ? host : f > 0 ? chain[f - 1] : deep[-f - 1]);
    // (linkRounds, after this, makes every ground room of a round kind of building round but a ship's bay: so does this, for its stairs)
    const round = host.tags.includes("round") || (ROUND_BUILDINGS.test(building.type) && building.type !== "arena" && !holdsShips(host));
    if (round && !host.tags.includes("round")) host.tags.push("round");
    // A round tower (see "Round towers") where the air outside is not fit to breathe, or on a station, climbs inside: a spiral stair up the middle of every
    // floor, one way from each floor to the next (and no stairwell beside it)
    if (round && (station || HOSTILE_AIR.includes(biome))) {
      host.tags = [...host.tags.filter((t) => t !== "spiral"), "spiral"];
      for (let f = -deep.length; f < chain.length; f++) {
        const [lo, hi] = [roomAt(f), roomAt(f + 1)];
        world.paths.push({ id: nextId(world, "p"), from: lo.id, to: hi.id, kind: "door", label: SPIRAL, travel: "10 ft.", ...into(f >= 0 ? hi : lo), spiral: true });
      }
      continue;
    }
    // One stairwell for the column (see "Stair blocks"): a landing on each floor with a doorway into the room there, and a flight from each landing to the
    // next, so that every floor is reached from within it. A round tower's is outside it, open to the sky: gantry decks for landings and ramps between them.
    const open = round ? ["open-air"] : [];
    const landings = new Map<number, Area>();
    for (let f = -deep.length; f <= chain.length; f++) {
      // (a cellar's landing is under the ground, so not open even outside a round tower)
      const air = f >= 0 ? open : [];
      const name = round && f >= 0 ? (f === 0 ? "Ramp landing" : `Gantry, floor ${f}`) : f === 0 ? "Stair landing" : f > 0 ? `Stair landing, floor ${f}` : `Stair landing, cellar ${-f}`;
      landings.set(f, make(name, "corridor", [`block:${host.id}`, ...(f === 0 ? ["lane:hall"] : []), `landing:${f}`, `low:${f}`, "rise:0", ...air]));
    }
    for (let f = -deep.length; f <= chain.length; f++) door(landings.get(f)!, roomAt(f), f === 0 ? {} : into(roomAt(f)));
    for (let f = -deep.length; f < chain.length; f++) {
      const to = roomAt(f >= 0 ? f + 1 : f);
      const ramp = round && f >= 0;
      const flight = make(ramp ? `Ramp up to ${to.name}` : f >= 0 ? `Stairs up to ${to.name}` : `Stairs down to ${to.name}`, "stairs", [`block:${host.id}`, `storey:${f}`, `low:${f}`, "rise:1", ...(ramp ? open : [])]);
      // (the join of a landing and its flight is no door: the stairwell goes on there, see StairBlock and RoomAsset.seam)
      door(landings.get(f)!, flight, { label: "Stairwell" });
      door(flight, landings.get(f + 1)!, { label: "Stairwell" });
    }
  }
}

// Round towers (2026-11-06, the user: "round buildings with multiple floor layers should utilise the ramp assets on their exteriors, but maybe we could
// create spiral staircases to use internally too? Round buildings should have logic that allows the rounded wall segments to scale"). A round room can
// now be a column's host: the rooms over and under it are drums of the same shape on its footprint. Its floors are joined either
//   outside   a stairwell against the middle of one side of the drum (where the curve meets the square it stands in), open to the sky: a gantry deck
//             for each floor's landing, with its one doorway into the drum, and between each two a switchback ramp with a rail (tag "open-air",
//             layout.open; openAir is true of them, so the map draws them with no walls or roof, from outside and from within); or
//   inside    where the air is not fit to breathe or on a station: a spiral stair up the middle of the drum, two squares by two, the same in every floor
//             of it: in each floor the stair's north half is the way up (stairs "Spiral stair up" to the floor above) and its south half the way down
//             ("Spiral stair down"), the paths marked `spiral` (the host tagged "spiral"). The furniture keeps clear of it.
// A cellar's landing stays enclosed: it is under the ground.
export const SPIRAL = "Spiral stair";
// Where a round tower's spiral stands in each of its floors: the 2 by 2 squares in the middle of the drum
export function spiralSpot(l: Pick<RoomLayout, "width" | "height">): { x: number; y: number } {
  return { x: Math.floor(l.width / 2) - 1, y: Math.floor(l.height / 2) - 1 };
}

// How high a column may rise over its ground room, and how deep under it
const MAX_HEIGHT = 5;
const MAX_DEPTH = 2;
// What the floors added to a tall building are (linkColumns), by the kind of building
function upperFloorOf(type: string, station: boolean): string {
  if (station) return "Deck";
  if (/residences|tenements|rooming house|habitat|estates|manor/.test(type)) return "Apartments";
  if (/cantina|gambling|cookshop|promenade/.test(type)) return "Private rooms";
  if (/spaceport|operations|transit|command|garrison|medcenter|archive|palace|market|warehouse|shipyard|dealer|engineering|workshop/.test(type)) return "Offices";
  return "Upper floor";
}

function linkLevels(world: World, building: Area, seed: number) {
  const rooms = childrenOf(world, building.id).filter((a) => a.kind === "room" && formOf(a) !== "pit");
  if (rooms.length < 2) return;
  const real = rooms.filter((a) => !formOf(a));
  const levels = levelsOf(building, real);
  const first = !building.tags.includes("linked");
  const r = createRandom(seed + Number(building.id.replace(/\D/g, "") || 1) * 4409 + 17);
  const wild = WILD_BUILDINGS.includes(building.type);
  const trail = trailOf(world, building.id);
  const biome = trail.find((a) => a.kind === "planet")?.type ?? "";
  const station = trail.some((a) => a.type === "station");
  const level = (a: Area) => levels.get(a.id) ?? 0;
  const make = (name: string, form: Form, tags: string[]): Area => {
    const area: Area = {
      id: nextId(world, "a"), kind: "room", parentId: building.id, name, type: name.toLowerCase(), description: "",
      tags: [`form:${form}`, ...tags], position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], faction: building.faction,
    };
    world.areas[area.id] = area;
    return area;
  };
  const door = (from: Area, to: Area, label: string, travel: string, extra: Partial<Path> = {}) =>
    world.paths.push({ id: nextId(world, "p"), from: from.id, to: to.id, kind: "door", label, travel, ...extra });
  const plain = wild ? "Passage" : station ? "Hatch" : "Doorway";
  // (an elevated walkway where the air outside is bad, or on a station, is a covered one: a tube, enclosed and kept in air)
  const tube = station || HOSTILE_AIR.includes(biome);
  let corridors = 0;
  for (const path of [...world.paths]) {
    if (path.kind !== "door") continue;
    const a = world.areas[path.from];
    const b = world.areas[path.to];
    if (!a || !b || a.parentId !== building.id || b.parentId !== building.id || formOf(a) || formOf(b)) continue;
    // (a room stacked on its neighbour is joined by a stairwell inside that room, not by a stair room: see planBuilding)
    if (a.tags.includes(`stack:${b.id}`) || b.tags.includes(`stack:${a.id}`)) continue;
    // (nor are a round tower's floors, joined by its spiral stair: linkColumns)
    if (path.spiral) continue;
    const [la, lb] = [level(a), level(b)];
    let form: Form | undefined;
    // (the stairs of a built building are its columns' stair blocks, see linkColumns: what is left between floors, a hangar on the
    // top floor or a room no column could take, has a lift; in the wild a rising passage)
    if (la !== lb) form = wild ? "stairs" : "lift";
    else if (first && corridors < 2 && !wild && real.length >= 5 && !path.locked && !path.hidden && r.chance(0.35)) {
      form = la >= 1 && (station || ["urban", "ocean"].includes(biome)) && r.chance(0.7) ? "walkway" : "corridor";
      corridors++;
    }
    if (!form) continue;
    const dir = lb > la ? "up" : "down";
    // (a cave's way between floors is a long slope of rock, not steps: the map draws it as a ramp)
    const name =
      form === "stairs" && building.type === "cave" ? `Sloping passage ${dir} to ${b.name}`
      : form === "stairs" ? `${wild ? "Rising passage" : station ? "Ladderway" : "Stairs"}${wild ? "" : ` ${dir}`} to ${b.name}`
      : form === "lift" ? `Lift ${dir} to ${b.name}`
      : form === "walkway" ? `${tube ? "Covered" : "Elevated"} walkway to ${b.name}`
      : `Corridor to ${b.name}`;
    const link = make(name, form, [`low:${Math.min(la, lb)}`, `rise:${Math.abs(la - lb)}`, ...(form === "walkway" && tube ? ["tube"] : [])]);
    world.paths.splice(world.paths.indexOf(path), 1);
    door(a, link, path.hidden ? path.label : plain, "10 ft.", path.hidden ? { hidden: true } : {});
    door(link, b, path.locked ? path.label : plain, path.travel, path.locked ? { locked: path.locked } : {});
  }
  if (!first) return;
  // On a city world, an ocean world or a station, an elevated walkway between two rooms on upper
  // floors that are not already joined (a gantry from the hangar to the tower)
  if (!wild && (station || ["urban", "ocean"].includes(biome)) && r.chance(0.6)) {
    const uppers = real.filter((a) => level(a) >= 1);
    const pairs = uppers.flatMap((a, i) => uppers.slice(i + 1).filter((b) => level(b) === level(a) && !linked(world, a.id, b.id)).map((b) => [a, b] as const));
    if (pairs.length) {
      const [a, b] = r.pick(pairs);
      const walk = make(`${tube ? "Covered" : "Elevated"} walkway to ${b.name}`, "walkway", [`low:${level(a)}`, "rise:0", ...(tube ? ["tube"] : [])]);
      door(a, walk, "Doorway", "10 ft.");
      door(walk, b, "Doorway", `${r.int(30, 60)} ft.`);
    }
  }
  // A gallery over a tall room: a half floor of its own up a flight of stairs
  const hosts = real.filter((a) => level(a) === 0 && TALL_ROOMS.test(a.name) && !a.tags.includes("code:K") && !a.tags.includes("code:H"));
  if (hosts.length && !wild && r.chance(0.6)) {
    const host = r.pick(hosts);
    const gallery = make("Upper gallery", "gallery", [`host:${host.id}`, `low:${level(host) + 0.5}`, "rise:0"]);
    gallery.description = `The gallery over the ${host.name.toLowerCase()}.`;
    host.tags.push("tall");
    door(host, gallery, "Stairs up", "10 ft.");
  }
  // A ladder up the outside wall to a room on an upper floor, as a second way in
  const upper = real.filter((a) => level(a) >= 1 && !a.gateway && !holdsShips(a));
  if (upper.length && !wild && !station && building.type !== "palace" && r.chance(0.4)) {
    const to = r.pick(upper);
    const ladder = make(`Ladder up to ${to.name}`, "ladder", [`low:0`, `rise:${level(to)}`]);
    ladder.gateway = true;
    door(ladder, to, "Hatch", "10 ft.");
  }
  building.tags.push("linked");
}

// Where the flight of stairs up to a gallery stands in the room below it: a column of the gallery (`lg`, over the north end of the host `lh`),
// the flight of two squares starting just south of its edge, on squares that stand and have nothing on them, leaving the floor whole.
// The middle of the gallery first, then the nearest others.
export function galleryStairs(lh: RoomLayout, lg: RoomLayout, r: Random): { x: number } | undefined {
  const y = lg.y - lh.y + lg.height;
  const cols = Array.from({ length: lg.width }, (_, i) => lg.x - lh.x + i);
  const middle = (lg.x - lh.x) + (lg.width - 1) / 2;
  const free = (x: number) =>
    y + 2 <= lh.height && standsAll(lh, x, y, 1, 2) && !lh.assets.some((a) => a.x < x + 1 && x < a.x + a.w && a.y < y + 2 && y < a.y + a.h) &&
    !floorFaults({ ...lh, assets: [...lh.assets, { id: "probe", kind: "stairs", name: "Stairs", x, y, w: 1, h: 2, blocks: true }] });
  void r;
  return [...cols].sort((p, q) => Math.abs(p - middle) - Math.abs(q - middle)).filter(free).map((x) => ({ x }))[0];
}

// ---------------------------------------------------------------------------------------------
// The arena (2026-11-02, the user's design; see BUILDINGS.arena). One round building, laid out here rather than by the planner below:
//   the fighting floor   round, at the ground, with the pit in its middle; its only ways in are the two ramps up from the pens
//   the spectator tiers  rings of floor round it, one a storey up, each set further back than the one under it (ARENA.ring squares), so
//                        that the floor and whoever is on it is in sight from the rail of every tier (layout.well: the open middle)
//   the betting hall     the spectators' way in, at the ground under the tiers' north edge: the kiosks, the stalls, and the stair tower
//                        against it, a switchback a storey, its foot in the hall and its head on each tier in turn
//   the fighters' pens   a storey under the floor and the tiers' south half: the pit boss, the fighters, the beasts' pens, with a
//                        switchback ramp up to each end (west and east) of the floor, and a flight up to the fighters' gate
//   the fighters' gate   the fighters' way in from the street on the far side from the hall, over the pens' south end, with nothing
//                        between it and the spectators' side
// Every way between floors is a switchback (as in a stair block): both its doors at its near end, in the walls of the room on its lower
// floor and of the room on its upper floor, which stand one over the other on that wall's line. City arenas have three tiers, four in the
// rich worlds; town arenas one or two (arenaTiers). The tiers, the floor and its ramps are big: a city's arena is 40 or 48 squares across.
// ---------------------------------------------------------------------------------------------
export const ARENA = { ring: 4, length: BLOCK_LENGTH, ramp: 6 } as const;
// The sizes of an arena of so many tiers: the floor's radius, each tier's depth, the outer radius
export function arenaSize(tiers: number) {
  const floor = tiers >= 3 ? 8 : 7;
  const ring = tiers === 1 ? ARENA.ring + 1 : ARENA.ring;
  return { floor, ring, out: floor + tiers * ring };
}
const isArenaRoom = (re: RegExp) => (a: Area) => re.test(a.name);
function planArena(world: World, building: Area, seed: number) {
  const r = createRandom(seed + Number(building.id.replace(/\D/g, "") || 1) * 7919);
  const all = childrenOf(world, building.id).filter((a) => a.kind === "room");
  const ids = new Set(all.map((a) => a.id));
  // What was there is taken down: the ways between the rooms, and any way between floors of an older plan
  world.paths = world.paths.filter((p) => !(ids.has(p.from) && ids.has(p.to)));
  for (const a of all.filter((a) => formOf(a))) delete world.areas[a.id];
  const rooms = all.filter((a) => !formOf(a));
  const hall = rooms.find(isArenaRoom(/^betting hall$/i))!;
  const floor = rooms.find(isArenaRoom(/^arena floor$/i))!;
  const pens = rooms.find(isArenaRoom(/fighters' pens/i))!;
  const gate = rooms.find(isArenaRoom(/fighters' gate/i))!;
  const tiers = rooms.filter(isArenaRoom(/^spectator tier/i)).sort((p, q) => p.name.localeCompare(q.name, undefined, { numeric: true }));
  if (!hall || !floor || !pens || !gate || !tiers.length) return;
  const { floor: R0, ring: W, out: R } = arenaSize(tiers.length);
  const S = 2 * R;
  for (const a of rooms) {
    a.gateway = a === hall || a === gate;
    a.tags = a.tags.filter((t) => !t.startsWith("use:"));
  }
  // The rooms (the tiers' square at 0,0; its middle at R,R)
  const hallW = tiers.length >= 3 ? 14 : 12;
  const hallD = Math.min(R - R0, 8);
  const gateW = 8;
  const gateD = Math.min(6, R - R0);
  tiers.forEach((t, i) => { t.layout = { x: 0, y: 0, width: S, height: S, assets: [], level: i + 1, shape: "round", well: R0 + i * W }; });
  floor.layout = { x: R - R0, y: R - R0, width: 2 * R0, height: 2 * R0, assets: [], shape: "round" };
  hall.layout = { x: R - hallW / 2, y: 0, width: hallW, height: hallD, assets: [] };
  pens.layout = { x: R - R0, y: R - R0, width: 2 * R0, height: R + R0, assets: [], level: -1 };
  gate.layout = { x: R - gateW / 2, y: S - gateD, width: gateW, height: gateD, assets: [] };
  const make = (name: string, layout: RoomLayout, description: string): Area => {
    const area: Area = {
      id: nextId(world, "a"), kind: "room", parentId: building.id, name, type: name.toLowerCase(), description,
      tags: [`form:${layout.form}`], position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], faction: building.faction, layout,
    };
    world.areas[area.id] = area;
    return area;
  };
  // A way between two rooms: a path, and a door in each, on the squares either side of the wall between them
  const join = (a: Area, sa: { x: number; y: number; side: Side }, b: Area, sb: { x: number; y: number; side: Side }, label: string) => {
    const path: Path = { id: nextId(world, "p"), from: a.id, to: b.id, kind: "door", label, travel: "10 ft." };
    world.paths.push(path);
    a.layout!.assets.push({ id: `${a.id}-${a.layout!.assets.length + 1}`, kind: "door", name: label, x: sa.x, y: sa.y, w: 1, h: 1, side: sa.side, ref: path.id, to: b.id });
    b.layout!.assets.push({ id: `${b.id}-${b.layout!.assets.length + 1}`, kind: "door", name: label, x: sb.x, y: sb.y, w: 1, h: 1, side: sb.side, ref: path.id, to: a.id });
  };
  const local = (room: Area, x: number, y: number, side: Side) => ({ x: x - room.layout!.x, y: y - room.layout!.y, side });
  // The stair tower: a switchback a storey north of the tiers' edge, in the lanes x R-1 (the low lane: the flight up from the floor it
  // stands on) and R (the flight on up to the next tier), from the betting hall up to the top tier
  const L = ARENA.length;
  const flights = tiers.map((_, s) => make(`Stairs up to ${tiers[s].name.toLowerCase()}`, { x: R - 1, y: -L, width: 2, height: L, assets: [], level: s, form: "stairs", climb: { toward: "n", levels: 1 }, switchback: { low: 0 } }, "A flight of stairs up the arena's stair tower."));
  flights.forEach((flight, s) => {
    const below = s === 0 ? hall : tiers[s - 1];
    join(below, local(below, R - 1, 0, "n"), flight, { x: 0, y: L - 1, side: "s" }, s === 0 ? "Stairs up to the tiers" : "Stairs up");
    join(flight, { x: 1, y: L - 1, side: "s" }, tiers[s], local(tiers[s], R, 0, "n"), `Way onto ${tiers[s].name.toLowerCase()}`);
  });
  // The ramps: from the pens (their low lane, row R-1) up to the floor (the other lane, row R), at its west and its east end
  const RL = ARENA.ramp;
  for (const side of ["w", "e"] as Side[]) {
    const west = side === "w";
    const ramp = make(`${west ? "West" : "East"} ramp up to the arena floor`, { x: west ? R - R0 - RL : R + R0, y: R - 1, width: RL, height: 2, assets: [], level: -1, form: "stairs", climb: { toward: side, levels: 1 }, switchback: { low: 0 }, ramp: true }, "A ramp the fighters and their beasts come up into the arena by.");
    const near = west ? RL - 1 : 0;
    const wall = west ? 0 : 2 * R0 - 1;
    join(pens, { x: wall, y: R - 1 - pens.layout.y, side }, ramp, { x: near, y: 0, side: OPPOSITE[side] }, "Ramp");
    join(ramp, { x: near, y: 1, side: OPPOSITE[side] }, floor, { x: wall, y: R - floor.layout.y, side }, "Way onto the arena floor");
  }
  // The fighters' stairs: from the gate (south of the tiers' edge, the other lane) down to the pens (the low lane)
  const down = make("Stairs down to the fighters' pens", { x: R - 1, y: S, width: 2, height: L, assets: [], level: -1, form: "stairs", climb: { toward: "s", levels: 1 }, switchback: { low: 0 } }, "A flight of stairs down to the pens under the arena floor.");
  join(pens, local(pens, R - 1, S - 1, "s"), down, { x: 0, y: 0, side: "n" }, "Stairs up to the gate");
  join(down, { x: 1, y: 0, side: "n" }, gate, local(gate, R, S - 1, "s"), "Stairs down to the pens");
  // The ways in from the street: the hall's north wall and the gate's south wall, clear of the stairs
  hall.layout.assets.push({ id: `${hall.id}-${hall.layout.assets.length + 1}`, kind: "exit", name: "Way out", x: 1, y: 0, w: 1, h: 1, side: "n", to: building.id });
  gate.layout.assets.push({ id: `${gate.id}-${gate.layout.assets.length + 1}`, kind: "exit", name: "Fighters' entrance", x: 1, y: gateD - 1, w: 1, h: 1, side: "s", to: building.id });
  // The pit in the very middle of the floor
  const pit = R0 >= 8 ? 8 : 6;
  floor.layout.assets.push({ id: `${floor.id}-${floor.layout.assets.length + 1}`, kind: "furniture", name: "Fighting pit", x: R0 - pit / 2, y: R0 - pit / 2, w: pit, h: pit });
  // Furnished and filled (the tiers are bare: the crowd at their rail, see placeContents)
  for (const room of [hall, floor, pens, gate, ...tiers]) {
    furnishRoom(room, r, building.type);
    placeContents(room, r);
  }
  fitBuilding(world, building);
}

// Lays out every room of a building on one grid, sets doors, windows and a secret way in, and
// furnishes and fills the rooms. The same building and seed give the same plan.
// Tree and stilt villages (2026-11-06, the user: "I want the tree villages to REPLACE the standard square rooms on relevant planets (like Kashyyyk and
// Endor)"; asked which: forest and jungle worlds, and swamps on stilts over the water). Every round kind of building of a settlement on such a world
// stands aloft: its rooms are huts on platforms in the great trees (or on stilts), its corridors the bridges between them, a stair down at its way in.
// The plan on the floor is the same as anywhere (the rooms, their doors and what is in them); only the height differs, and the 3D map draws the trees,
// the decks, the bridges and the stair (LocalMap BuildingScene). The arena, the hangars and the square kinds stand on the ground.
export type Canopy = "tree" | "stilts";
export const CANOPY_ALOFT: Record<Canopy, number> = { tree: 6.4, stilts: 1.8 };
export function canopyOf(world: World, buildingId: string): Canopy | undefined {
  const building = world.areas[buildingId];
  // (nor the gates in a town's wall, which stand in the wall on the ground)
  if (!building || building.kind !== "building" || building.type === "arena" || /gate/.test(building.type) || !ROUND_BUILDINGS.test(building.type)) return undefined;
  const trail = trailOf(world, buildingId);
  if (!trail.some((a) => a.kind === "settlement") || trail.some((a) => a.type === "station")) return undefined;
  const biome = trail.find((a) => a.kind === "planet")?.type ?? "";
  return biome === "forest" || biome === "jungle" ? "tree" : biome === "swamp" ? "stilts" : undefined;
}

export function planBuilding(world: World, buildingId: string, seed = world.seed): void {
  planBuildingRooms(world, buildingId, seed);
  setAloft(world, buildingId);
}
// (the rooms on the ground and up from it are set aloft, the roofs and catwalks the district adds too; a cellar dug under a hut stays where it is)
function setAloft(world: World, buildingId: string) {
  const canopy = canopyOf(world, buildingId);
  for (const room of childrenOf(world, buildingId)) {
    if (room.kind !== "room" || !room.layout) continue;
    if (canopy && (room.layout.level ?? 0) >= 0) room.layout.aloft = CANOPY_ALOFT[canopy];
    else delete room.layout.aloft;
  }
}
function planBuildingRooms(world: World, buildingId: string, seed: number): void {
  const building = world.areas[buildingId];
  if (!building) return;
  if (building.type === "arena") return planArena(world, building, seed);
  // Stairwells, lifts and the like between rooms on different floors (see Levels)
  linkFloors(world, building, seed);
  linkColumns(world, building, seed);
  linkLevels(world, building, seed);
  linkRounds(world, building, seed);
  const rooms = childrenOf(world, buildingId).filter((a) => a.kind === "room" && formOf(a) !== "pit");
  if (!rooms.length) return;
  const r = createRandom(seed + Number(buildingId.replace(/\D/g, "") || 1) * 7919);
  const wild = doorsOf(building.type, "") === DOORS.wild;
  const ids = new Set(rooms.map((a) => a.id));
  const doors = world.paths.filter((p) => ids.has(p.from) && ids.has(p.to));
  const root = rooms.find((a) => a.gateway) ?? rooms[0];

  // Which floor each room is on, and how big each is: by purpose (a room with a ship in it is a
  // hangar whatever it is called); the ways between floors have a width and a length, set by
  // which way they lie when they are put down
  const levels = levelsOf(building, rooms.filter((a) => !formOf(a)));
  const station = trailOf(world, buildingId).some((a) => a.type === "station");
  const biome = ancestor(world, buildingId, "planet")?.type ?? "";
  const sky = GROUND_HANGARS.includes(building.type) || (!OPEN_GROUNDS.includes(building.type) && (station || HOSTILE_AIR.includes(biome))) ? "hangar" : "open";
  const spans = new Map<string, { cross: number; length: number }>();
  for (const room of rooms) {
    const form = formOf(room);
    const rise = tagNumber(room, "rise") ?? 0;
    const level = form ? tagNumber(room, "low") ?? 0 : levels.get(room.id) ?? 0;
    let width: number;
    let height: number;
    if (form === "gallery") [width, height] = [5, 3];
    // (the rooms of a stair block are laid out with it, beside its host: see placeBlock)
    else if (tagId(room, "block")) [width, height] = [2, formOf(room) === "corridor" ? LANDING : BLOCK_LENGTH];
    else if (form) {
      // (a cave's sloping passage is long, so that its slope is gentle: about one in four)
      const ramp = form === "stairs" && building.type === "cave";
      const span = { cross: form === "corridor" || form === "walkway" ? 2 : form === "ladder" ? 2 : 3, length: form === "corridor" || form === "walkway" ? r.int(5, 9) : form === "lift" ? 3 : form === "ladder" ? 3 : ramp ? r.int(11, 14) + 4 * (Math.max(1, rise) - 1) : 4 + 3 * Math.max(1, rise) };
      spans.set(room.id, span);
      [width, height] = [span.cross, span.length];
    } else {
      const [p0, p1, q0, q1] = planFor(room, building.type).size;
      // (A little larger than the plans were, 2026-10-16: the districts had a good deal of empty ground)
      const [w0, w1, h0, h1] = holdsShips(room) ? hangarRange(room) : [p0 + 1, p1 + 2, q0 + 1, q1 + 1];
      [width, height] = [r.int(w0, w1), r.int(h0, h1)];
      // (a room to be made round is at least six squares a side, so that it can be)
      if (room.tags.includes("round")) [width, height] = [Math.max(width, 6), Math.max(height, 6)];
    }
    room.layout = {
      x: 0, y: 0, width, height, assets: [],
      ...(level ? { level } : {}),
      ...(form ? { form } : {}),
      ...(form && ["stairs", "lift", "ladder"].includes(form) ? { climb: { toward: "e" as Side, levels: Math.max(1, rise) } } : {}),
      ...(room.tags.includes("tall") ? { tall: true } : {}),
      ...(!form && holdsShips(room) ? { roof: sky } : {}),
      ...(room.tags.includes("open-air") ? { open: true, ...(form === "stairs" ? { ramp: true } : {}) } : {}),
      ...(form === "walkway" && room.tags.includes("tube") ? { tube: true } : {}),
    };
    room.tags = room.tags.filter((t) => !t.startsWith("use:"));
  }
  // The rooms of a column (linkColumns): over its host, the host and under it; its host is at least as wide as its stair block (five
  // squares) every way, so that the block can stand against any side
  const overOf = (a: Area) => rooms.find((u) => u.tags.includes(`stack:${a.id}`));
  const underOf = (a: Area) => rooms.find((u) => u.tags.includes(`under:${a.id}`));
  const inColumn = (a: Area) => !!tagId(a, "stack") || !!tagId(a, "under");
  // The ground room a room's column stands on
  const hostOf = (a: Area): Area => {
    let x = a;
    for (let guard = 0; guard < 8; guard++) {
      const lower = world.areas[tagId(x, "stack") ?? tagId(x, "under") ?? ""];
      if (!lower) break;
      x = lower;
    }
    return x;
  };
  const blockOf = (host: Area) => rooms.filter((a) => tagId(a, "block") === host.id);
  for (const host of rooms.filter((a) => blockOf(a).length)) {
    const l = host.layout!;
    l.width = Math.max(l.width, 5);
    l.height = Math.max(l.height, 5);
  }
  // Two rooms are in each other's way when they stand on the same squares at a floor they share
  const floors = floorsOf;
  const clash = (a: RoomLayout, b: RoomLayout) => overlap(a, b) && floors(a)[0] <= floors(b)[1] && floors(b)[0] <= floors(a)[1];
  // The side of its parent each way between floors was set on, so that what it leads to goes on past it
  const attached = new Map<string, Side>();

  // The squares a w-by-h room could stand on, touching the room p on one of its walls
  const spotsBeside = (p: RoomLayout, w: number, h: number) => {
    const out: { x: number; y: number }[] = [];
    for (let o = -h + 1; o < p.height; o++) out.push({ x: p.x + p.width, y: p.y + o }, { x: p.x - w, y: p.y + o });
    for (let o = -w + 1; o < p.width; o++) out.push({ x: p.x + o, y: p.y + p.height }, { x: p.x + o, y: p.y - h });
    return out;
  };
  // Breadth first from the entrance: each room is set against a free stretch of wall of the room
  // it opens off, sharing at least two squares of wall for the door
  const placed: Area[] = [root];
  const joined: { path: Path; adjacent: boolean; stairs?: boolean; spiral?: boolean }[] = [];
  const queue = [root];
  // The passages whose doors a stair block set (placeBlock): not laid out again
  const fixed = new Set<string>();
  const pathBetween = (a: Area, b: Area) => doors.find((p) => (p.from === a.id && p.to === b.id) || (p.from === b.id && p.to === a.id));
  // A column's rooms take its host's footprint as soon as the host has its place, and its stair block is set against the host's
  // wall at once, before anything else is put round the host (see "Stair blocks")
  const placeBlock = (host: Area): boolean => {
    const parts = blockOf(host);
    const hall = parts.find((a) => tagId(a, "lane") === "hall");
    if (!hall) return true;
    const landings = new Map<number, Area>(parts.filter((a) => formOf(a) === "corridor").map((a) => [tagNumber(a, "landing") ?? 0, a]));
    const flights = parts.filter((a) => formOf(a) === "stairs");
    const ups = flights.filter((a) => (tagNumber(a, "storey") ?? -1) >= 0).sort((p, q) => tagNumber(p, "storey")! - tagNumber(q, "storey")!);
    // (the flights down, from the ground floor first: storey -1, -2, ...)
    const downs = flights.filter((a) => (tagNumber(a, "storey") ?? 0) < 0).sort((p, q) => tagNumber(q, "storey")! - tagNumber(p, "storey")!);
    const uppers: Area[] = [];
    for (let x = overOf(host); x; x = overOf(x)) uppers.push(x);
    const unders: Area[] = [];
    for (let x = underOf(host); x; x = underOf(x)) unders.push(x);
    const h = host.layout!;
    const options: StairBlock[] = [];
    // (the entrance's west wall is the way in)
    for (const side of (host === root ? ["e", "s", "n"] : ["e", "s", "n", "w"]) as Side[]) {
      const length = side === "e" || side === "w" ? h.height : h.width;
      // (a round tower's stands against the middle of the side, where the curve meets the square: its landings' doorways are on the drum's floor)
      const spots = host.tags.includes("round") ? [Math.floor(length / 2) - 1] : Array.from({ length: Math.max(0, length - 1) }, (_, i) => i);
      for (const at of spots) {
        for (const mirror of [false, true]) {
          const block = stairBlock(h, side, at, mirror, ups.length, downs.length);
          const all = [...block.landings.map((l) => l.layout), ...block.ups, ...block.downs];
          if (all.some((l) => placed.some((o) => o.layout && clash(l, o.layout)))) continue;
          options.push(block);
        }
      }
    }
    if (!options.length) return false;
    const block = r.pick(options);
    const set = (room: Area, l: RoomLayout) => Object.assign(room.layout!, { x: l.x, y: l.y, width: l.width, height: l.height, ...(l.climb ? { climb: { ...l.climb } } : {}), ...(l.switchback ? { switchback: { ...l.switchback } } : {}) });
    for (const { floor, layout } of block.landings) if (landings.get(floor)) set(landings.get(floor)!, layout);
    ups.forEach((up, s) => set(up, block.ups[s]));
    downs.forEach((down, s) => set(down, block.downs[s]));
    placed.push(...landings.values(), ...ups, ...downs);
    // (where the block stands, for what is added to it later: the stairs up to a roof, see planDistrict)
    const all = [...block.landings.map((l) => l.layout), ...block.ups, ...block.downs];
    const side = block.ups[0]?.climb?.toward ?? block.downs[0]?.climb?.toward ?? (block.hall.x >= h.x + h.width ? "e" : block.hall.x + block.hall.width <= h.x ? "w" : block.hall.y >= h.y + h.height ? "s" : "n");
    const at = side === "e" || side === "w" ? Math.min(...all.map((l) => l.y)) - h.y : Math.min(...all.map((l) => l.x)) - h.x;
    hall.tags = [...hall.tags.filter((t) => !t.startsWith("geo:")), `geo:${side}:${at}:${block.lanes[0] === "foot" ? 0 : 1}`];
    queue.push(hall);
    attached.set(hall.id, side);
    // Its doors, two to a passage, where the block puts them
    const roomOf = (key: string, door: string): Area | undefined => {
      if (key.startsWith("land")) return landings.get(Number(key.slice(4)));
      if (key.startsWith("down")) return downs[Number(key.slice(4))];
      if (key.startsWith("up")) return ups[Number(key.slice(2))];
      // the host's footprint: the host, a room over it or a basement, on the floor the doorway is on
      const f = Number(door.replace(/^floor/, ""));
      return f === 0 ? host : f > 0 ? uppers[f - 1] : unders[-f - 1];
    };
    for (const key of [...new Set(block.doors.map((d) => d.key))]) {
      const [d1, d2] = block.doors.filter((d) => d.key === key);
      const [a, b] = [roomOf(d1.room, key), roomOf(d2.room, key)];
      const path = a && b && pathBetween(a, b);
      if (!a || !b || !path) continue;
      fixed.add(path.id);
      for (const [room, d, other] of [[a, d1, b], [b, d2, a]] as const) {
        const l = room.layout!;
        // (only the doorways into the rooms on each floor are doors: a landing and its flights are one stairwell, joined by seams)
        l.assets.push({ id: `${room.id}-${l.assets.length + 1}`, kind: "door", name: path.label, x: d.x, y: d.y, w: 1, h: 1, side: d.side, ref: path.id, to: other.id, ...(key.startsWith("floor") ? {} : { seam: true }) });
      }
    }
    // The ground landing goes on to a room the host opened onto, which is set beside it (or the landing is a dead end)
    const next = doors.find((p) => !fixed.has(p.id) && (p.from === host.id || p.to === host.id) && (() => {
      const o = world.areas[p.from === host.id ? p.to : p.from];
      return !!o && !placed.includes(o) && !formOf(o) && !inColumn(o) && (levels.get(o.id) ?? 0) === 0 && !blockOf(o).length;
    })());
    if (next) {
      if (next.from === host.id) next.from = hall.id;
      else next.to = hall.id;
    }
    return true;
  };
  // A column whose block found no place against its host is joined by a lift beside it instead (its block's rooms and passages go)
  const liftInstead = (host: Area) => {
    const parts = blockOf(host);
    const members = rooms.filter((a) => a !== host && hostOf(a) === host);
    const gone = new Set(parts.map((a) => a.id));
    for (const p of [...world.paths]) if (gone.has(p.from) || gone.has(p.to)) world.paths.splice(world.paths.indexOf(p), 1);
    for (const p of [...doors]) if (gone.has(p.from) || gone.has(p.to)) doors.splice(doors.indexOf(p), 1);
    for (const a of parts) {
      delete world.areas[a.id];
      rooms.splice(rooms.indexOf(a), 1);
    }
    const low = Math.min(0, ...members.map((a) => levels.get(a.id) ?? 0));
    const high = Math.max(0, ...members.map((a) => levels.get(a.id) ?? 0));
    const lift: Area = {
      id: nextId(world, "a"), kind: "room", parentId: building.id, name: "Lift", type: "lift", description: "",
      tags: ["form:lift", `low:${low}`, `rise:${high - low}`], position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], faction: building.faction,
      layout: { x: 0, y: 0, width: 3, height: 3, assets: [], level: low, form: "lift", climb: { toward: "e", levels: Math.max(1, high - low) } },
    };
    if (!lift.layout!.level) delete lift.layout!.level;
    world.areas[lift.id] = lift;
    rooms.push(lift);
    spans.set(lift.id, { cross: 3, length: 3 });
    const label = station ? "Hatch" : "Doorway";
    for (const [a, b] of [[host, lift], ...members.map((m) => [lift, m])] as [Area, Area][]) {
      const locked = b.tags.find((t) => t.startsWith("entry:locked:"));
      const path: Path = { id: nextId(world, "p"), from: a.id, to: b.id, kind: "door", label, travel: "10 ft.", ...(locked ? { locked: Number(locked.slice(13)) } : {}), ...(b.tags.includes("entry:hidden") ? { hidden: true } : {}) };
      world.paths.push(path);
      doors.push(path);
    }
  };
  const settle = (room: Area) => {
    // The rooms over and under it, on its footprint
    for (let x = overOf(room); x; x = overOf(x)) {
      Object.assign(x.layout!, { x: room.layout!.x, y: room.layout!.y, width: room.layout!.width, height: room.layout!.height });
      if (!placed.includes(x)) placed.push(x), queue.push(x);
    }
    for (let x = underOf(room); x; x = underOf(x)) {
      Object.assign(x.layout!, { x: room.layout!.x, y: room.layout!.y, width: room.layout!.width, height: room.layout!.height });
      if (!placed.includes(x)) placed.push(x), queue.push(x);
    }
    if (blockOf(room).length && !placeBlock(room)) liftInstead(room);
  };
  settle(root);
  while (queue.length) {
    const from = queue.shift()!;
    for (const path of doors.filter((p) => p.from === from.id || p.to === from.id)) {
      const room = world.areas[path.from === from.id ? path.to : path.from];
      if (fixed.has(path.id)) continue;
      // A room of a column is placed with its host, on the host's footprint (settle); the rooms of a stair block with the block
      if ((inColumn(room) || tagId(room, "block")) && !placed.includes(room)) continue;
      if (placed.includes(room)) {
        if (!joined.some((j) => j.path.id === path.id)) joined.push({ path, adjacent: false, ...(path.spiral ? { spiral: true } : {}) });
        continue;
      }
      const a = from.layout!;
      const b = room.layout!;
      const options: { x: number; y: number }[] = [];
      let touching = false;
      // A gallery stands over the north end of the room it looks down into, up a flight of stairs
      if (b.form === "gallery" && from.id === tagId(room, "host")) {
        const gh = Math.max(2, Math.min(3, a.height - 3));
        Object.assign(b, { x: a.x + 1, y: a.y, width: Math.max(3, a.width - 2), height: gh });
        joined.push({ path, adjacent: false, stairs: true });
        placed.push(room);
        queue.push(room);
        continue;
      }
      // The way on from a stairwell or corridor continues straight, as far as there is room
      const straight = b.form !== "gallery" && a.form && a.form !== "gallery" ? attached.get(from.id) : undefined;
      let used: Side | undefined;
      // The way in is on the west wall, so the building grows east, then north and south
      for (const side of [...(straight ? [straight] : []), ...(["e", "s", "n", "w"] as Side[]).filter((x) => x !== straight)]) {
        if (from === root && side === "w") continue;
        const span = spans.get(room.id);
        if (span) [b.width, b.height] = side === "e" || side === "w" ? [span.length, span.cross] : [span.cross, span.length];
        const along = side === "e" || side === "w" ? a.height : a.width;
        const size = side === "e" || side === "w" ? b.height : b.width;
        for (const offset of r.shuffle(Array.from({ length: along + size - 3 }, (_, i) => i - size + 2))) {
          const spot = side === "e" ? { x: a.x + a.width, y: a.y + offset } : side === "w" ? { x: a.x - b.width, y: a.y + offset } : side === "s" ? { x: a.x + offset, y: a.y + a.height } : { x: a.x + offset, y: a.y - b.height };
          if (!placed.some((other) => clash({ ...b, ...spot }, other.layout!))) options.push(spot);
        }
        if (options.length) {
          used = side;
          break;
        }
      }
      if (options.length) {
        touching = true;
        // (the way into an arena's floor meets the middle of its side, where the curve stands; and since 2026-11-06, when round is the rule, so does
        // every corridor or stair laid against a room to be made round, and every round room laid at the end of one: placed flush with a corner, as
        // they were, most of them met only the squares the curve cuts away and the room stayed square)
        const centred = (x: Area, y: Area) => x.tags.includes("round") && !formOf(x) && !!formOf(y);
        if (/^arena floor$/i.test(room.name) || /^arena floor$/i.test(from.name) || centred(room, from) || centred(from, room)) {
          const gap = (spot: { x: number; y: number }) => (used === "e" || used === "w" ? Math.abs(spot.y + b.height / 2 - (a.y + a.height / 2)) : Math.abs(spot.x + b.width / 2 - (a.x + a.width / 2)));
          options.sort((p, q) => gap(p) - gap(q));
        }
        Object.assign(b, options[0]);
        if (used) {
          attached.set(room.id, used);
          // The floor rises away from the lower of the two rooms it joins
          if (b.climb) b.climb.toward = (a.level ?? 0) <= (b.level ?? 0) ? used : OPPOSITE[used];
        }
      } else {
        // Nowhere beside it: it is set against another placed room it can touch, and the passage joins that room instead
        // (a passage is never put in an outside wall). With no room to touch it stands apart, and its passage is dropped.
        const beside = placed.flatMap((p) => spotsBeside(p.layout!, b.width, b.height).map((spot) => ({ p, spot })));
        // (a round room is only joined through a corridor, so it is never anchored straight onto a room: see linkRounds)
        const roundDirect = (p: Area) => (room.tags.includes("round") || p.tags.includes("round")) && !formOf(room) && !formOf(p);
        // (a door joins rooms on one floor, so the room it is anchored to is on the floor of this one, or one of them is a way between floors)
        const sameFloor = (p: Area) => formOf(room) || formOf(p) || (p.layout!.level ?? 0) === (b.level ?? 0);
        // (nor against the flights of a stair block: a door in their side would open half way up them)
        const anchor = beside.find(({ p, spot }) => !roundDirect(p) && sameFloor(p) && !(tagId(p, "block") && formOf(p) === "stairs") && !placed.some((o) => clash({ ...b, ...spot }, o.layout!)));
        if (anchor) {
          Object.assign(b, anchor.spot);
          if (path.from === from.id) path.from = anchor.p.id;
          else path.to = anchor.p.id;
          touching = true;
        } else {
          const right = Math.max(...placed.map((p) => p.layout!.x + p.layout!.width));
          Object.assign(b, { x: right + 2, y: a.y });
        }
      }
      joined.push({ path, adjacent: touching });
      placed.push(room);
      queue.push(room);
      settle(room);
    }
  }
  // A room no door leads to (an edited world) still gets a place
  for (const room of rooms) {
    if (placed.includes(room)) continue;
    room.layout!.x = Math.max(...placed.map((p) => p.layout!.x + p.layout!.width)) + 2;
    placed.push(room);
  }

  // Which wall squares of a room face outside (no other room against them)
  const outside = (room: Area, side: Side) => {
    const l = room.layout!;
    const length = side === "n" || side === "s" ? l.width : l.height;
    return Array.from({ length }, (_, i) => i).filter((i) => {
      const s = wallSquare(l, side, i);
      // (a room on another floor is not against it)
      const beyond: RoomLayout = { x: l.x + s.x + (side === "e" ? 1 : side === "w" ? -1 : 0), y: l.y + s.y + (side === "s" ? 1 : side === "n" ? -1 : 0), width: 1, height: 1, assets: [], level: l.level, climb: l.climb, tall: l.tall };
      return standsAt(l, s.x, s.y) && !rooms.some((other) => other !== room && clash(beyond, other.layout!)) && !l.assets.some((a) => a.x <= s.x && s.x < a.x + a.w && a.y <= s.y && s.y < a.y + a.h);
    });
  };
  const inWall = (room: Area, kind: AssetKind, name: string, side: Side, along: number, extra: Partial<RoomAsset> = {}) => {
    const l = room.layout!;
    l.assets.push({ id: `${room.id}-${l.assets.length + 1}`, kind, name, ...wallSquare(l, side, along), w: 1, h: 1, side, ...extra });
  };
  const anyOutside = (room: Area, prefer: Side[]) => {
    for (const side of [...prefer, ...(["w", "s", "n", "e"] as Side[])]) {
      const free = outside(room, side);
      if (free.length) return { side, along: free[Math.floor(free.length / 2)] };
    }
    return undefined;
  };

  // Some rooms of the round kinds of building are round or oval (see footprint.ts): one that has no room against
  // it or its corners on a floor it shares, and at least five squares a side. Its way in or out is put on a
  // square that stands (see `outside`), so the doors stay on the curve.
  for (const room of rooms) {
    const l = room.layout!;
    // (a hut of a tree or stilt village tries the circle first, always: its walls are the kit's rounded wall bays, a drum, wherever it fits one; the roll is still taken, so that
    // the rest of the world's plan does not move: 2026-11-11, the user: "rework the building logic for tree villages to focus on relevant rounded modular wall segments")
    const roll = r.next();
    const pick: Shape = canopyOf(world, buildingId) ? "round" : roll < 0.5 ? "round" : "oval";
    // (a room over or under another takes the shape of the room its column stands on, below: only the ground room is shaped)
    if (formOf(room) || !room.tags.includes("round") || Math.min(l.width, l.height) < 5 || inColumn(room)) continue;
    const ring = { ...l, x: l.x - 1, y: l.y - 1, width: l.width + 2, height: l.height + 2 };
    // (the floors of its own column are on its footprint, not against it)
    const mine = (other: Area) => inColumn(other) && hostOf(other) === room;
    const near = rooms.filter((other) => other !== room && !mine(other) && clash(ring, other.layout!));
    // Only corridors may be against it, and each must meet its standing squares (an arena's floor is always round: it tries the other
    // curve too, and a room against it with no way through, which only stands by the curve, does not stop it)
    // (2026-11-05, the architecture audit: 637 of the 1,131 tagged rooms that stayed square had a corridor beside them that also touched a corner
    // square the curve cuts away. Now a corridor a door joins the room by must only have floor of the room beside it somewhere along it, two squares
    // of it, for the door to be put on (the doors are put on squares that stand on both sides, doorFree), and one that only passes by needs nothing:
    // the gap between it and the curve is filled by the wall drawn out to the curve (LocalMap MeetFill). Both curves are tried, as the arena's floor did.)
    const bowl = /^arena floor$/i.test(room.name);
    const tries: Shape[] = [pick, pick === "round" ? "oval" : "round"];
    const joined = (other: Area) => world.paths.some((p) => (p.from === room.id && p.to === other.id) || (p.to === room.id && p.from === other.id));
    const against = bowl ? near.filter((other) => formOf(other) === "corridor" || joined(other)) : near;
    // A corridor joined to the room that meets it only where the curve cuts the corner away is slid along the room's side, a square at a time
    // (up to three each way), to where its end meets floor: only to a place where it still touches every room it is joined to and runs into no other
    // room. (They are laid against a room flush with its corner, so most came to the corner.)
    const touching = (a: RoomLayout, b: RoomLayout) =>
      ((a.x + a.width === b.x || b.x + b.width === a.x) && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) >= 1) ||
      ((a.y + a.height === b.y || b.y + b.height === a.y) && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) >= 1);
    const shared = (a: RoomLayout, b: RoomLayout) =>
      a.x + a.width === b.x || b.x + b.width === a.x ? Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      : a.y + a.height === b.y || b.y + b.height === a.y ? Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) : 0;
    const slide = (corridor: Area, shape: Shape): { x: number; y: number } | undefined => {
      const c = corridor.layout!;
      const along = c.x + c.width === l.x || l.x + l.width === c.x ? "y" : "x";
      const partners = rooms.filter((o) => o !== corridor && o !== room && o.layout && world.paths.some((p) => (p.from === corridor.id && p.to === o.id) || (p.to === corridor.id && p.from === o.id)));
      for (let d = 1; d <= 3; d++) for (const sgn of [1, -1]) {
        const moved = { ...c, x: along === "x" ? c.x + sgn * d : c.x, y: along === "y" ? c.y + sgn * d : c.y };
        if (!touching(moved, l) || standingBeside(l, moved, shape) < 2) continue;
        // (and its other rooms still beside it, with floor for a door: a round one made before this one has its curve there too)
        // (with as much side shared as before, up to two squares: a door wants a free square on both sides, and one square of side left to it was
        // sometimes taken, which cut a booth or a pharmacy off, tests/world/layouts.test.ts)
        if (partners.some((o) => !touching(moved, o.layout!) || shared(moved, o.layout!) < Math.min(2, shared(c, o.layout!)) || (o.layout!.shape && standingBeside(o.layout!, moved, o.layout!.shape) < 2))) continue;
        if (rooms.some((o) => o !== corridor && o.layout && clash(moved, o.layout))) continue;
        return { x: moved.x, y: moved.y };
      }
      return undefined;
    };
    const fits = tries.find((shape) => {
      if (!waysStand(l.width, l.height, shapeRadii(shape, l.width, l.height))) return false;
      // (a room that only stands beside the curve, no door between them, is no bar: the wall is drawn out to the curve; one a door joins it by
      // must have floor of the round room beside it for the door, as a corridor must; only corridors are slid)
      // (a room joined to it by a door of its own, not by a corridor or a stair, keeps it square, wherever that room is: round rooms are reached
      // through corridors, tests/interiors/round.test.ts; a room only standing beside the curve, no door between them, is no bar)
      if (rooms.some((other) => other !== room && !formOf(other) && !mine(other) && joined(other))) return false;
      const short = against.filter((other) => joined(other) && standingBeside(l, other.layout!, shape) < 2);
      const moves = short.map((other) => slide(other, shape));
      if (moves.some((m) => !m)) return false;
      short.forEach((other, i) => { other.layout!.x = moves[i]!.x; other.layout!.y = moves[i]!.y; });
      return true;
    });
    if (fits) l.shape = fits;
  }
  // The floors over and under a round room are drums of its shape (a round tower), or square with it (again after joinStranded, which may square it)
  const syncColumns = () => {
    for (const room of rooms) {
      if (!inColumn(room) || formOf(room) || !room.layout) continue;
      const shape = hostOf(room).layout?.shape;
      if (shape) room.layout.shape = shape;
      else delete room.layout.shape;
    }
  };
  syncColumns();

  // The ways out of the building first, then the doors between rooms
  for (const room of rooms.filter((a) => a.gateway)) {
    const spot = anyOutside(room, room === root ? ["w"] : ["e", "s"]);
    if (spot) inWall(room, "exit", room === root ? "Way out" : formOf(room) === "ladder" ? "Ladder down" : "Back way out", spot.side, spot.along, { to: buildingId });
  }
  // The wall two rooms share on a floor they both stand on: the side of `la` and the absolute square along it that the door takes
  const sharedWall = (la: RoomLayout, lb: RoomLayout): { side: Side; at: number } | undefined => {
    if (!(floors(la)[0] <= floors(lb)[1] && floors(lb)[0] <= floors(la)[1])) return undefined;
    const middle = (lo: number, hi: number) => (lo <= hi ? Math.floor((lo + hi) / 2) : undefined);
    if (la.x + la.width === lb.x || lb.x + lb.width === la.x) {
      const at = middle(Math.max(la.y, lb.y), Math.min(la.y + la.height, lb.y + lb.height) - 1);
      if (at !== undefined) return { side: la.x + la.width === lb.x ? "e" : "w", at };
    }
    if (la.y + la.height === lb.y || lb.y + lb.height === la.y) {
      const at = middle(Math.max(la.x, lb.x), Math.min(la.x + la.width, lb.x + lb.width) - 1);
      if (at !== undefined) return { side: la.y + la.height === lb.y ? "s" : "n", at };
    }
    return undefined;
  };
  // The stairs between floors are laid out after the doors, so that they keep clear of every door and leave each floor whole
  const deferred: { path: Path; stairs?: boolean; spiral?: boolean }[] = [];
  // (the floors of the round towers that climb inside, whose spiral stairs are laid out with the deferred ones)
  const spirals = new Set<Area>();
  // Does a square of the wall, at the absolute position (x, y) on `side` of room `la` and the room `lb` across it, have nothing on it in either room
  const doorFree = (a: Area, b: Area, side: Side, at: number) => {
    const [la, lb] = [a.layout!, b.layout!];
    const vertical = side === "e" || side === "w";
    const sq = (l: RoomLayout, s: Side) => wallSquare(l, s, at - (vertical ? l.y : l.x));
    const [sa, sb] = [sq(la, side), sq(lb, OPPOSITE[side])];
    const clear = (l: RoomLayout, p: { x: number; y: number }) => standsAt(l, p.x, p.y) && !l.assets.some((o) => o.kind !== "npc" && o.kind !== "loot" && o.kind !== "ship" && o.x <= p.x && p.x < o.x + o.w && o.y <= p.y && p.y < o.y + o.h);
    return clear(la, sa) && clear(lb, sb);
  };
  // A passage that could not be laid out as a door (the rooms touch by a single square, or by squares with something on them) is dropped; if
  // that leaves rooms nothing leads to, they are joined to the rooms that can be walked to by a door in a wall they share and that is clear
  // (a new path, so every room is reachable whatever was dropped)
  const joinStranded = () => {
    // (squares of corridor across a gap; a longer one only once nothing else is left: a room the planner had to set far off)
    let reach = 9;
    for (let guard = 0; guard < 12; guard++) {
      const real = rooms.filter((a) => a.layout);
      const seen = new Set<string>(real.filter((a) => a.gateway).map((a) => a.id));
      if (!seen.size) seen.add(root.id);
      const queue = [...seen];
      while (queue.length) {
        const id = queue.pop()!;
        for (const p of world.paths) {
          const o = p.from === id ? p.to : p.to === id ? p.from : undefined;
          if (o && !seen.has(o) && real.some((x) => x.id === o)) {
            seen.add(o);
            queue.push(o);
          }
        }
      }
      const lost = real.filter((a) => !seen.has(a.id) && formOf(a) !== "roof" && formOf(a) !== "pit" && !tagId(a, "block"));
      if (!lost.length) return;
      let joinedOne = false;
      for (const room of lost) {
        for (const other of real.filter((o) => seen.has(o.id) && o !== room && !tagId(o, "block"))) {
          // (on one floor, or one of them is a way between floors: a door never joins two floors)
          if (!formOf(room) && !formOf(other) && (room.layout!.level ?? 0) !== (other.layout!.level ?? 0)) continue;
          // (nor straight from a round room to a plain one: round rooms are reached through corridors; a cut-off round one is squared below)
          if (!formOf(room) && !formOf(other) && (room.layout!.shape || other.layout!.shape)) continue;
          const wall = sharedWall(room.layout!, other.layout!);
          if (!wall) continue;
          const [la, lb] = [room.layout!, other.layout!];
          const vertical = wall.side === "e" || wall.side === "w";
          const lo = vertical ? Math.max(la.y, lb.y) : Math.max(la.x, lb.x);
          const hi = vertical ? Math.min(la.y + la.height, lb.y + lb.height) - 1 : Math.min(la.x + la.width, lb.x + lb.width) - 1;
          let at: number | undefined;
          for (let d = 0; d <= hi - lo && at === undefined; d++) for (const c of d ? [wall.at - d, wall.at + d] : [wall.at]) if (c >= lo && c <= hi && doorFree(room, other, wall.side, c)) { at = c; break; }
          if (at === undefined) continue;
          const path: Path = { id: nextId(world, "p"), from: room.id, to: other.id, kind: "door", label: station ? "Hatch" : "Doorway", travel: "10 ft." };
          world.paths.push(path);
          inWall(room, "door", path.label, wall.side, at - (vertical ? la.y : la.x), { ref: path.id, to: other.id });
          inWall(other, "door", path.label, OPPOSITE[wall.side], at - (vertical ? lb.y : lb.x), { ref: path.id, to: room.id });
          joinedOne = true;
          break;
        }
        if (joinedOne) break;
      }
      // No wall to put a door in: a corridor across the gap to a room on the same floor that can be walked to
      if (!joinedOne) {
        search: for (const room of lost) {
          for (const other of real.filter((o) => seen.has(o.id) && o !== room && !formOf(o) && (o.layout!.level ?? 0) === (room.layout!.level ?? 0))) {
            const [la, lb] = [room.layout!, other.layout!];
            for (const side of ["e", "w", "s", "n"] as Side[]) {
              // `side` of `room` faces `other`
              const vertical = side === "e" || side === "w";
              const gap = side === "e" ? lb.x - (la.x + la.width) : side === "w" ? la.x - (lb.x + lb.width) : side === "s" ? lb.y - (la.y + la.height) : la.y - (lb.y + lb.height);
              if (gap < 1 || gap > reach) continue;
              const lo = vertical ? Math.max(la.y, lb.y) : Math.max(la.x, lb.x);
              const hi = vertical ? Math.min(la.y + la.height, lb.y + lb.height) - 1 : Math.min(la.x + la.width, lb.x + lb.width) - 1;
              for (let at = lo; at <= hi - 1; at++) {
                const [cx, cy] = side === "e" ? [la.x + la.width, at] : side === "w" ? [la.x - gap, at] : side === "s" ? [at, la.y + la.height] : [at, la.y - gap];
                const corridor: RoomLayout = { x: cx, y: cy, width: vertical ? gap : 2, height: vertical ? 2 : gap, assets: [], form: "corridor", ...(la.level ? { level: la.level } : {}) };
                if (rooms.some((o) => o.layout && clash(corridor, o.layout))) continue;
                // A door on the corridor's first row or column, in the wall of each room
                const a1 = wallSquare(la, side, at - (vertical ? la.y : la.x));
                const b1 = wallSquare(lb, OPPOSITE[side], at - (vertical ? lb.y : lb.x));
                const open = (l: RoomLayout, q: { x: number; y: number }) => standsAt(l, q.x, q.y) && !l.assets.some((o) => o.kind !== "npc" && o.kind !== "loot" && o.kind !== "ship" && o.x <= q.x && q.x < o.x + o.w && o.y <= q.y && q.y < o.y + o.h);
                if (!open(la, a1) || !open(lb, b1)) continue;
                const link: Area = {
                  id: nextId(world, "a"), kind: "room", parentId: building.id, name: `Corridor to ${other.name}`, type: "corridor", description: "",
                  tags: ["form:corridor", `low:${la.level ?? 0}`, "rise:0"], position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], faction: building.faction,
                };
                link.layout = corridor;
                world.areas[link.id] = link;
                rooms.push(link);
                const label = station ? "Hatch" : "Doorway";
                const p1: Path = { id: nextId(world, "p"), from: room.id, to: link.id, kind: "door", label, travel: "10 ft." };
                const p2: Path = { id: nextId(world, "p"), from: link.id, to: other.id, kind: "door", label, travel: "10 ft." };
                world.paths.push(p1, p2);
                // The corridor's doors lie on its end squares, on the row `at` (the first of its two)
                inWall(room, "door", label, side, at - (vertical ? la.y : la.x), { ref: p1.id, to: link.id });
                inWall(link, "door", label, OPPOSITE[side], 0, { ref: p1.id, to: room.id });
                inWall(link, "door", label, side, 0, { ref: p2.id, to: other.id });
                inWall(other, "door", label, OPPOSITE[side], at - (vertical ? lb.y : lb.x), { ref: p2.id, to: link.id });
                joinedOne = true;
                break search;
              }
            }
          }
        }
      }
      // (a round or oval room still cut off is made square again and tried once more: its furniture stands inside the curve, so inside the square
      // too, and a square's corners give its neighbours wall for a door; 2026-11-06, tests/world/layouts.test.ts, a cantina's private booth)
      if (!joinedOne) {
        // (and if none of them is curved, a round room that can be walked to and has a wall with one of them on its floor: a round tower's drum, whose
        // stairwell took the place the lost room's corridor wanted, 2026-11-06)
        const beside = real.filter((o) => seen.has(o.id) && o.layout!.shape && !formOf(o) && lost.some((a) => !formOf(a) && (a.layout!.level ?? 0) === (o.layout!.level ?? 0) && sharedWall(a.layout!, o.layout!)));
        const curved = lost.filter((a) => a.layout!.shape);
        if (!curved.length && !beside.length) {
          if (reach > 9) return;
          reach = 30;
          continue;
        }
        for (const a of curved.length ? curved : beside) delete a.layout!.shape;
      }
    }
  };
  for (const { path, stairs, spiral } of joined) {
    const a = world.areas[path.from];
    const b = world.areas[path.to];
    const la = a.layout!;
    const lb = b.layout!;
    if (stairs || spiral) {
      deferred.push({ path, stairs, spiral });
      continue;
    }
    // Rooms that share a wall on a floor they both stand on are joined by a door in that wall; any other passage (a loop
    // that could not be laid out beside its rooms) is dropped, so no door ever opens in an outside wall
    const wall = sharedWall(la, lb);
    if (!wall) {
      world.paths.splice(world.paths.indexOf(path), 1);
      continue;
    }
    // The middle of the shared wall, or the nearest square along it that nothing stands on in either room
    const vertical = wall.side === "e" || wall.side === "w";
    const lo = vertical ? Math.max(la.y, lb.y) : Math.max(la.x, lb.x);
    const hi = vertical ? Math.min(la.y + la.height, lb.y + lb.height) - 1 : Math.min(la.x + la.width, lb.x + lb.width) - 1;
    let at: number | undefined;
    for (let d = 0; d <= hi - lo && at === undefined; d++) for (const c of d ? [wall.at - d, wall.at + d] : [wall.at]) if (c >= lo && c <= hi && doorFree(a, b, wall.side, c)) { at = c; break; }
    if (at === undefined) {
      world.paths.splice(world.paths.indexOf(path), 1);
      continue;
    }
    inWall(a, "door", path.label, wall.side, at - (vertical ? la.y : la.x), { ref: path.id, to: b.id });
    inWall(b, "door", path.label, OPPOSITE[wall.side], at - (vertical ? lb.y : lb.x), { ref: path.id, to: a.id });
  }
  joinStranded();
  for (const { path, stairs, spiral } of deferred) {
    const a = world.areas[path.from];
    const b = world.areas[path.to];
    const la = a.layout!;
    const lb = b.layout!;
    // A round tower's spiral stair (see "Round towers"): its north half in the lower floor is the way up, its south half in the upper floor the way down
    if (spiral) {
      const [lo, hi, ll, lh] = (la.level ?? 0) < (lb.level ?? 0) ? [a, b, la, lb] : [b, a, lb, la];
      const spot = spiralSpot(ll);
      ll.assets.push({ id: `${lo.id}-${ll.assets.length + 1}`, kind: "stairs", name: `${SPIRAL} up`, x: spot.x, y: spot.y, w: 2, h: 1, blocks: true, ref: path.id, to: hi.id });
      lh.assets.push({ id: `${hi.id}-${lh.assets.length + 1}`, kind: "stairs", name: `${SPIRAL} down`, x: spot.x, y: spot.y + 1, w: 2, h: 1, blocks: true, ref: path.id, to: lo.id });
      spirals.add(lo).add(hi);
      continue;
    }
    if (stairs) {
      // A flight of stairs in the room below, rising to the south edge of the gallery over it
      const [host, gallery, lh, lg] = lb.form === "gallery" ? [a, b, la, lb] : [b, a, lb, la];
      const spot = galleryStairs(lh, lg, r);
      if (!spot) {
        world.paths.splice(world.paths.indexOf(path), 1);
        continue;
      }
      lh.assets.push({ id: `${host.id}-${lh.assets.length + 1}`, kind: "stairs", name: "Stairs up", x: spot.x, y: lg.y - lh.y + lg.height, w: 1, h: 2, blocks: true, toward: "n", ref: path.id, to: gallery.id });
      lg.assets.push({ id: `${gallery.id}-${lg.assets.length + 1}`, kind: "stairs", name: "Stairs down", x: spot.x - (lg.x - lh.x), y: lg.height - 1, w: 1, h: 1, ref: path.id, to: host.id });
    }
  }
  // An elevated walkway or an outside ladder whose doors could not be laid out (their passages dropped above) leads nowhere: it goes (audit T-045)
  for (const room of [...rooms]) {
    if (!["walkway", "ladder"].includes(formOf(room) ?? "") || world.paths.some((p) => p.from === room.id || p.to === room.id)) continue;
    delete world.areas[room.id];
    rooms.splice(rooms.indexOf(room), 1);
  }
  joinStranded();
  syncColumns();
  // The bottom of a spiral stair takes both halves of its squares (the stair rises from all of them), and so does its top, the well it comes up through
  for (const room of spirals) {
    const l = room.layout!;
    const up = l.assets.find((a) => a.kind === "stairs" && a.name === `${SPIRAL} up`);
    const down = l.assets.find((a) => a.kind === "stairs" && a.name === `${SPIRAL} down`);
    if (up && !down) up.h = 2;
    if (down && !up) Object.assign(down, { y: spiralSpot(l).y, h: 2 });
  }

  // A quiet way in: hostile places always have one, others now and then. It opens into a back
  // room that is neither the entrance nor where the leader sits.
  const hostilePlace = rooms.some((a) => a.danger > 0);
  // (not into a cave's rooms under the ground: only its mouth is on the surface)
  const candidates = rooms.filter((a) => a !== root && !a.gateway && !formOf(a) && !a.tags.includes("code:b") && !(building.type === "cave" && (a.layout?.level ?? 0) < 0) && anyOutside(a, []));
  for (const room of rooms) delete room.secretEntry;
  if (candidates.length && (hostilePlace || r.chance(0.25))) {
    const room = r.pick(candidates);
    const spot = anyOutside(room, r.shuffle(["n", "s", "e"] as Side[]))!;
    const name = r.pick(wild ? SECRET_WAYS.wild : SECRET_WAYS.built);
    inWall(room, "secret", name, spot.side, spot.along, { to: buildingId });
    room.secretEntry = { name, dc: 12 + building.danger };
  }

  // A cave's rooms are not rectangles of floor: each is a winding passage, a mouth or a chamber of rock, by what it is called, with its ways
  // (set now that they are placed) kept standing (see caves.ts)
  if (building.type === "cave") {
    for (const room of rooms) {
      const l = room.layout!;
      if (formOf(room) || l.shape) continue;
      const ways: CaveWay[] = l.assets.filter((a) => a.side && (a.kind === "door" || a.kind === "exit" || a.kind === "secret")).map((a) => ({ x: a.x, y: a.y, side: a.side! }));
      l.mask = caveMask(l.width, l.height, ways, caveStyleOf(room.name), seed * 31 + Number(room.id.replace(/\D/g, "") || 1));
    }
  }

  // Windows in outside walls, where the room would have them
  if (!wild) {
    for (const room of rooms) {
      if (WINDOWLESS.test(room.name) || (room.layout!.level ?? 0) < 0 || room.tags.includes("code:K") || room.tags.includes("code:H")) continue;
      for (const side of r.shuffle(["n", "s", "e", "w"] as Side[]).slice(0, 2)) {
        const free = outside(room, side).filter((i) => i > 0);
        if (free.length > 2 && r.chance(0.7)) {
          const at = r.pick(free);
          const pane = fitPane(paneFor(building.type, room.name, station, r), at, side === "n" || side === "s" ? room.layout!.width : room.layout!.height);
          inWall(room, "window", paneName(pane, station), side, at, { pane, to: buildingId });
        }
      }
    }
  }

  moreWindows(world, building);

  // Nothing is put in a stairwell, a lift, a ladder or a corridor
  for (const room of rooms) {
    if (formOf(room) && formOf(room) !== "gallery") continue;
    furnishRoom(room, r, building.type);
    placeContents(room, r);
  }
  fitBuilding(world, building);
}

// What the law in person needs in a building (house rules; dice of their own, so the world is made as it was): a shop's sales floor
// has an alarm panel (see shopArmed), and the rooms where people are held have their cells (see cellOf): the room's furniture is
// replaced by cells along the walls and a restraint rack, and the people are placed again, inside them. Done again, nothing is added twice.
const CELL_PLAN: Furnishing[] = [["Holding cell", "wall", "2x2", "2-3", "b"], ["Restraint rack", "corner", "1x1", "1", "b"]];
export function fitBuilding(world: World, building: Area) {
  const r = createRandom(hashOf(`${world.seed}|${building.id}|fit`));
  for (const room of childrenOf(world, building.id)) {
    const layout = room.layout;
    if (room.kind !== "room" || !layout || formOf(room)) continue;
    if (/sales floor/i.test(room.name) && LOCKED_AT_NIGHT.includes(building.type) && !layout.assets.some((a) => useKindOf(a.name) === "alarm")) {
      const spot = findSpot(layout, r, "wall", 1, 1);
      if (spot) {
        layout.assets.push({ id: `${room.id}-p${layout.assets.length + 1}`, kind: "furniture", name: "Alarm panel", ...spot, blocks: true });
        if (floorFaults(layout)) layout.assets.pop();
      }
    }
    if (/^(holding cells?|slave pens?)$/i.test(room.name) && room.occupants.some((o) => o.captive) && !layout.assets.some(isCellAsset)) {
      const kept = layout.assets.filter((a) => a.kind !== "furniture" && a.kind !== "npc" && a.kind !== "loot" && a.kind !== "ship");
      layout.assets = kept;
      for (const [name, place, size, count] of CELL_PLAN) {
        const [w, h] = size.split("x").map(Number);
        for (let i = 0, wanted = range(count, r); i < wanted; i++) {
          const spot = findSpot(layout, r, place, w, h);
          if (!spot) break;
          layout.assets.push({ id: `${room.id}-c${layout.assets.length + 1}`, kind: "furniture", name, ...spot, blocks: true });
          if (floorFaults(layout)) layout.assets.pop();
        }
      }
      placeContents(room, r);
    }
  }
}

// The floor a hangar needs for the ships that berth in it (an empty berth is for a Medium ship)
export function hangarRange(room: Pick<Area, "ships"> & Partial<Pick<Area, "tags">>): [number, number, number, number] {
  const base = ROOM_PLANS.find((p) => p.match.test("hangar"))!.size;
  // (berths kept free for visiting ships count as ships of their size)
  const feet = [...room.ships.map((s) => s.size), ...visitorBerthSizes(room)].map((size) => footprintOf(size));
  if (!feet.length) feet.push(footprintOf("Medium"));
  const width = feet.reduce((sum, [w]) => sum + w, 0) + 2 * (feet.length - 1) + 8;
  const height = Math.max(...feet.map(([, h]) => h)) + 6;
  const w = Math.max(base[0], width);
  const h = Math.max(base[2], height);
  return [w, w + 2, h, h + 2];
}
export const MERCHANT_WARES = ["general", "general", "arms", "tech", "medical", "leisure"];

// When a trader is at work (house rule): by the kind of building. Hours past midnight run on.
export const OPENING: Record<string, [number, number]> = {
  cantina: [10, 28], promenade: [8, 24], market: [7, 19], workshop: [8, 18], engineering: [0, 24], medcenter: [0, 24],
  spaceport: [0, 24], "landing field": [0, 24], "landing pad": [0, 24], "docking ring": [0, 24], archive: [9, 17], palace: [9, 17],
  warehouse: [6, 18], "cargo bay": [0, 24], "transit hub": [0, 24], shipyard: [0, 24], "droid dealer": [8, 19], "vehicle dealer": [8, 19],
  "refuelling depot": [0, 24], "cargo hangar": [0, 24], "public hangar": [0, 24], "private hangar": [0, 24], "royal hangar": [0, 24],
  // Shops keep the hours of the market and lock up after them (afterHoursLock)
  "general store": [8, 19], armsmith: [9, 18], "tech shop": [8, 19], apothecary: [8, 20], outfitter: [9, 18], "curio shop": [10, 20], pawnshop: [9, 21],
  cookshop: [7, 23], "rooming house": [0, 24], "gambling hall": [16, 30], junkyard: [7, 18], "scrap dealer": [7, 18],
  estates: [0, 24], "manor house": [0, 24], guardhouse: [0, 24], gatehouse: [0, 24],
};

// Shops lock up after hours (house rule). A closed shop's ways in are locked: the DC to pick the lock is 12, and 3 more
// for each step of the law there (policed, strict). Breaking in is a crime where the law sees it (trespass).
export const LOCKED_AT_NIGHT = ["market", "general store", "armsmith", "tech shop", "apothecary", "outfitter", "curio shop", "pawnshop", "workshop", "warehouse", "archive", "droid dealer", "vehicle dealer", "scrap dealer", "junkyard"];

export interface District {
  id: string; // the settlement's id and the district's number: "<settlement>/<n>"
  settlementId: string;
  theme: DistrictTheme;
  name: string;
  buildingIds: string[];
}

const THEMES: [RegExp, DistrictTheme][] = [
  [/^(palace|garrison|archive|command post|operations center)$/, "civic"],
  [/^(estates|residences|tenements)$/, "residential"],
  [/^(warehouse|junkyard|workshop)$/, "yards"],
  [/^(market|droid dealer|vehicle dealer|engineering|habitat ring|cargo bay|medcenter)$/, "market"],
  [/^(spaceport|landing field|landing pad|docking ring|city gate|town gate|cantina|promenade|hideout|transit hub|shipyard)$/, "docks"],
];
// What each site's local map is called
const SITE_NAMES: Record<string, string> = {
  spaceport: "Spaceport", "landing field": "Landing Field", cantina: "Cantina Quarter", market: "Market District", palace: "Palace Grounds",
  warehouse: "Warehouse District", estates: "Estates", junkyard: "Scrap Quarter", tenements: "Tenement Row", residences: "Residential Quarter",
  garrison: "Garrison", medcenter: "Medical Quarter", workshop: "Workshop Row", archive: "Archive Square", hideout: "Back Alleys",
  "city gate": "City Gate", "town gate": "Town Gate", "droid dealer": "Droid Dealers' Row", "vehicle dealer": "Speeder Lots",
};
export const WILD_SETTLEMENTS = ["cave system", "ruins", "crash site", "raider camp"];
export const DISTRICT_MAX = 6;

// The districts of a settlement (none for wild sites, where a building stands alone). The
// buildings are put in a line by what they are (civic, then market, then docks) and by where they
// stand, and the line is cut into as few districts as will hold them, of near the same size, so a
// district is four to six buildings where the settlement has the buildings for it.
export function districtsOf(world: World, settlementId: string): District[] {
  const settlement = world.areas[settlementId];
  if (!settlement || settlement.kind !== "settlement" || WILD_SETTLEMENTS.includes(settlement.type)) return [];
  const buildings = childrenOf(world, settlementId).filter((a) => a.kind === "building" && a.type !== "starship");
  if (!buildings.length) return [];
  // A city or a town: a district for each of the listed buildings, with the satellites that belong to it
  if (SITED.includes(settlement.type)) {
    return buildings
      .filter((b) => !isSatellite(b))
      .map((anchor) => ({
        id: `${settlementId}/${anchor.id}`,
        settlementId,
        theme: THEMES.find(([re]) => re.test(anchor.type))?.[1] ?? "market",
        name: SITE_NAMES[anchor.type] ?? `${title(anchor.type)} Quarter`,
        buildingIds: [anchor.id, ...buildings.filter((b) => b.tags.includes(`site:${anchor.id}`)).map((b) => b.id)],
      }));
  }
  // An outpost or a station: the buildings in a line by theme, cut into districts of four to six
  const palace = buildings.some((b) => b.type === "palace");
  const order: DistrictTheme[] = ["civic", "market", "docks"];
  const themeOf = (b: Area): DistrictTheme => {
    if (b.type === "residences" && palace) return "civic";
    const theme = THEMES.find(([re]) => re.test(b.type))?.[1] ?? "market";
    return theme === "residential" || theme === "yards" ? "market" : theme;
  };
  const line = buildings
    .map((b) => ({ b, theme: themeOf(b) }))
    .sort((p, q) => order.indexOf(p.theme) - order.indexOf(q.theme) || p.b.position.x - q.b.position.x || p.b.id.localeCompare(q.b.id));
  const count = Math.max(1, Math.ceil(line.length / DISTRICT_MAX), Math.round(line.length / 5));
  const size = Math.floor(line.length / count);
  const extra = line.length % count;
  const used = new Map<string, number>();
  const districts: District[] = [];
  let at = 0;
  for (let n = 0; n < count; n++) {
    const members = line.slice(at, at + size + (n < extra ? 1 : 0));
    at += members.length;
    // Named for what most of it is
    const votes = order.map((theme) => ({ theme, n: members.filter((m) => m.theme === theme).length })).sort((p, q) => q.n - p.n);
    const theme = votes[0].theme;
    const base = theme === "civic" ? (members.some((m) => m.b.type === "palace") ? "Palace Quarter" : "Civic Quarter")
      : theme === "market" ? "Market Row"
      : members.some((m) => /port|landing|docking|shipyard/.test(m.b.type)) ? "Dockside" : "Gate Quarter";
    used.set(base, (used.get(base) ?? 0) + 1);
    districts.push({ id: `${settlementId}/${n}`, settlementId, theme, name: used.get(base)! > 1 ? `${base} ${used.get(base)}` : base, buildingIds: members.map((m) => m.b.id) });
  }
  return districts;
}

// The district an area (a building or a room in one) is in, if it is in a settlement
export function districtAt(world: World, areaId: string): District | undefined {
  const building = trailOf(world, areaId).find((a) => a.kind === "building");
  const settlementId = building?.parentId;
  if (!building || !settlementId) return undefined;
  return districtsOf(world, settlementId).find((d) => d.buildingIds.includes(building.id));
}

// ---- The city as one place (2026-12-31, the user: "make a whole city one continuous walkable map ... pivot immediately to this") ----
// Stage 1: the planned districts of a settlement are laid side by side on one grid, a street of `CITY_STREET` squares between any two, so that from
// the streets of one the others stand where they are, and a signpost points the way they lie. Columns by where the districts' buildings stand east to
// west, each column north to south, centred on the widest. `cityLayout` gives each district's grid origin (its square 0, 0) on the city's grid; none
// for a settlement of fewer than two planned districts. `cityShells` is what of a district is seen from another: each room above ground a plain prism
// on its footprint, `bottom` and `top` over its building's ground floor (the map draws a district's shells as one mesh: LocalMap `CityBeyond`).
export const CITY_STREET = 10;
// Whether another district (`x`, `y` its grid origin in this one's frame) lies wholly on this one's ground, CITY_NEAR squares and more inside its rim, where
// the hills rise: only those are stood on it and drawn there
export const CITY_NEAR = 12;
export const onGround = (g: { cx: number; cz: number; size: number }, x: number, y: number, width: number, height: number): boolean => {
  const r = g.size / 2 - CITY_NEAR;
  return x >= g.cx - r && y >= g.cz - r && x + width <= g.cx + r && y + height <= g.cz + r;
};
export function cityLayout(world: World, settlementId: string): Record<string, { x: number; y: number }> {
  const plans = world.districtPlans ?? {};
  const items = districtsOf(world, settlementId).filter((d) => plans[d.id]).map((d) => {
    const bs = d.buildingIds.map((id) => world.areas[id]).filter((b): b is Area => !!b);
    const mid = (k: "x" | "z") => bs.reduce((s, b) => s + b.position[k], 0) / Math.max(1, bs.length);
    return { id: d.id, cx: mid("x"), cz: mid("z"), w: plans[d.id].width, h: plans[d.id].height };
  });
  if (items.length < 2) return {};
  const cols = Math.max(1, Math.round(Math.sqrt(items.length)));
  const per = Math.ceil(items.length / cols);
  const byX = [...items].sort((p, q) => p.cx - q.cx || p.id.localeCompare(q.id));
  const columns = Array.from({ length: cols }, (_, c) => byX.slice(c * per, (c + 1) * per).sort((p, q) => p.cz - q.cz || p.id.localeCompare(q.id))).filter((c) => c.length);
  const tall = (c: typeof items) => c.reduce((s, i) => s + i.h, 0) + CITY_STREET * (c.length - 1);
  const tallest = Math.max(...columns.map(tall));
  const out: Record<string, { x: number; y: number }> = {};
  let x = 0;
  for (const column of columns) {
    const w = Math.max(...column.map((i) => i.w));
    let y = Math.round((tallest - tall(column)) / 2);
    for (const i of column) {
      out[i.id] = { x: x + Math.round((w - i.w) / 2), y };
      y += i.h + CITY_STREET;
    }
    x += w + CITY_STREET;
  }
  return out;
}
export interface CityShell { building: string; points: [number, number][]; bottom: number; top: number }
export function cityShells(world: World, districtId: string): CityShell[] {
  const plan = world.districtPlans?.[districtId];
  if (!plan) return [];
  const out: CityShell[] = [];
  for (const [id, box] of Object.entries(plan.boxes)) {
    const ground = plan.levels?.[id] ?? 0;
    for (const room of childrenOf(world, id)) {
      const l = room.kind === "room" ? room.layout : undefined;
      if (!l || (l.level ?? 0) < 0 || l.mask || openAir(room) || formOf(room) === "roof") continue;
      if (l.x < box.x || l.y < box.y || l.x + l.width > box.x + box.width || l.y + l.height > box.y + box.height) continue;
      const points: [number, number][] = [];
      for (const piece of outline(l.width, l.height, shapeRadii(l.shape ?? "rect", l.width, l.height)).pieces) {
        if (piece.kind === "line") points.push([l.x + piece.from[0], l.y + piece.from[1]]);
        else for (let i = 0; i < 6; i++) {
          const phi = piece.phi0 + (i / 6) * (Math.PI / 2);
          points.push([l.x + piece.c[0] + piece.r * Math.cos(phi), l.y + piece.c[1] + piece.r * Math.sin(phi)]);
        }
      }
      const bottom = (l.base ?? ground) - ground + (l.level ?? 0) * ARCH_LEVEL + (l.aloft ?? 0);
      out.push({ building: id, points, bottom, top: bottom + (l.tall ? 2 : 1) * ARCH_LEVEL });
    }
  }
  return out;
}

// ---- The lie of the land (2026-11-12, the user: "I want LARGE natural hills/cliffs/ravines to exist within relevant locations and to have our buildings/entrances/
// windows to follow the topology (NOT flatten everything!) The floor levels within a building should remain level, but if the building is on a hill then deeper rooms
// must be set within the ground and where relevant a second storey should have access to the street - when the ground rises to the relevant height."). House rules:
// - A district's land is shared/logic/terrain.ts `districtLand`: small swells and a broad hill, metres over the breadth of the place (none in a paved city, on the
//   water, on a station or a gas giant's platforms).
// - Each building stands level at the height of the land at its ways in on the ground floor (midway between the lowest and the highest of the squares outside them, so
//   that no way is further from the land than it need be; with none, the mean over the squares round its walls); a palace and what stands within its curtain wall, at
//   one level, the mean of the land under them all.
// - (2026-11-15, the user: "some doors lie below the terrain, with massive drops down to them") The ground falls or climbs away from the sill of a way in no faster
//   than WAY_GRADE (terrain.ts, "The ground about the ways in"), so two ways in ask of the ground between them no more than that: where two buildings' ways stand
//   nearer each other than their levels allow (a door of each on one alley, the buildings a storey apart), both levels are moved toward each other until they do
//   (LIE_GRADE, a little under WAY_GRADE). An upper street door is made only where it asks no more than that of any other way; a hatch or a crawlway high in the
//   wall of an upper floor is no way in on foot, and the ground is not brought up to it. Every room of the building is that much higher
//   (`RoomLayout.base`). The ground meets its walls where the land does: above the ground floor on the uphill side (the rooms there are set into the hill), below it where
//   the land falls away (the building stands on its plinth); before each way in it is level with that way's floor.
// - Where the land outside the wall of a room on the first floor stands a storey up (from three quarters of a storey to a third more), that room gets a way out onto the
//   street there ("Upper street door"; one to a building, where the land is nearest a storey), the ground before it level with its floor.
// - No window is left where the ground outside it comes over its sill; no balcony where the ground under it comes within a square of its floor; a catwalk or a bridge
//   joins two buildings only where they stand within LIE_SPAN squares of the same level.
export const UPPER_DOOR = "Upper street door";
const LIE_SPAN = 0.6;
const LIE_GRADE = WAY_GRADE * 0.85;
const WINDOW_SILL = 0.75;
// The frame of a district's land (its seed, its world, the middle of its map and how far it reaches), or none where it is level
export function districtFrame(world: World, district: Pick<District, "id" | "buildingIds">, width: number, height: number): Pick<DistrictGroundSpec, "seed" | "land" | "biome" | "cx" | "cz" | "size"> | null {
  const id = district.buildingIds.find((b) => world.areas[b]);
  if (!id) return null;
  const trail = trailOf(world, id);
  const biome = trail.find((a) => a.kind === "planet")?.type ?? "";
  if (!biome || trail.some((a) => a.type === "station") || world.areas[id]?.type === "starship" || waterOf(world, id) || districtRelief(biome) <= 0) return null;
  // (the eroded land is the settlement's, each of its districts reading it its own way: terrain.ts districtLandOf; a district's id is "<settlement>/<n>")
  return { seed: hashOf(`${district.id}|ground`), land: hashOf(`${district.id.split("/")[0]}|land`), biome, cx: Math.round(width / 2), cz: Math.round(height / 2), size: Math.round(Math.max(240, width + 80, height + 80) / 2) * 2 };
}
// (the square outside a way in a room's wall, on the district's grid)
const outsideAsset = (l: RoomLayout, a: RoomAsset) => ({ x: l.x + a.x + (a.side === "e" ? 1 : a.side === "w" ? -1 : 0), y: l.y + a.y + (a.side === "s" ? 1 : a.side === "n" ? -1 : 0) });
// The ways in of a district that open on the ground (the same list the ground is shaped to, the plan is checked by and tests/world/doors.test.ts walks):
// every way out in an outside wall of a room on the ground floor (a secret one too), the upper street doors, and the gates of a curtain wall. `x`, `y` the
// square outside it, `dx`, `dy` the way out from it, `floor` the level of its sill in squares. A hatch or a crawlway high in a wall of an upper floor is no
// such way: nobody walks to it, and the ground is not brought up to it.
export interface WayIn { x: number; y: number; dx: number; dy: number; floor: number; name: string; building?: string; room?: string; asset?: string; upper?: boolean }
export function districtWaysIn(world: World, district: Pick<District, "id" | "buildingIds">, plan: Pick<DistrictPlan, "boxes" | "grounds" | "levels">): WayIn[] {
  const out: WayIn[] = [];
  const levels = plan.levels ?? {};
  const inBox = (x: number, y: number) => Object.values(plan.boxes).some((q) => x >= q.x && x < q.x + q.width && y >= q.y && y < q.y + q.height);
  for (const id of district.buildingIds) {
    if (!plan.boxes[id]) continue;
    const h = levels[id] ?? 0;
    for (const room of childrenOf(world, id)) {
      const l = room.kind === "room" ? room.layout : undefined;
      if (!l || (l.level ?? 0) < 0 || formOf(room) === "roof") continue;
      for (const a of l.assets) {
        if ((a.kind !== "exit" && a.kind !== "secret") || !a.side) continue;
        const upper = (l.level ?? 0) > 0;
        if (upper && a.name !== UPPER_DOOR) continue;
        const o = outsideAsset(l, a);
        if (inBox(o.x, o.y)) continue;
        const [dx, dy] = a.side === "e" ? [1, 0] : a.side === "w" ? [-1, 0] : a.side === "s" ? [0, 1] : [0, -1];
        out.push({ x: o.x, y: o.y, dx, dy, floor: Math.round((h + (l.level ?? 0) * ARCH_LEVEL) * 100) / 100, name: `${world.areas[id]?.name ?? id}: ${room.name}, ${a.name}`, building: id, room: room.id, asset: a.id, ...(upper ? { upper } : {}) });
      }
    }
  }
  const wall = plan.grounds?.wall;
  if (wall && plan.levels) {
    const floor = Object.values(levels)[0] ?? 0;
    for (const gate of wall.gates) {
      for (let i = 0; i < gate.width; i++) {
        const [x, y, dx, dy] = gate.side === "w" ? [wall.x - 1, wall.y + gate.at + i, -1, 0] : gate.side === "e" ? [wall.x + wall.width, wall.y + gate.at + i, 1, 0] : gate.side === "n" ? [wall.x + gate.at + i, wall.y - 1, 0, -1] : [wall.x + gate.at + i, wall.y + wall.height, 0, 1];
        out.push({ x, y, dx, dy, floor, name: `gate in the ${gate.side} wall` });
      }
    }
  }
  return out;
}
// Where the map marks a seam between two neighbours that came out with the same crown (DistrictPlan `seams`): on each of the two walls that face each other across the
// way, the middle of the stretch they share (of a round room, the middle of its side, where its curve meets its box), from the building's ground floor up to the top
// of its highest room there. `x`, `y` the point on the wall line in squares of the district's grid, `side` the side of the building the wall is on, `from`/`to` heights
// in squares. Cosmetic: nothing walks on a seam or is stopped by it.
export interface SeamMark { building: string; x: number; y: number; side: Side; from: number; to: number }
export function seamMarks(world: World, plan: Pick<DistrictPlan, "boxes" | "seams" | "levels">): SeamMark[] {
  const out: SeamMark[] = [];
  for (const [a, b] of plan.seams ?? []) {
    const [A, B] = [plan.boxes[a], plan.boxes[b]];
    if (!A || !B) continue;
    const across = A.x + A.width <= B.x || B.x + B.width <= A.x;
    const [lo, hi] = across ? [Math.max(A.y, B.y), Math.min(A.y + A.height, B.y + B.height)] : [Math.max(A.x, B.x), Math.min(A.x + A.width, B.x + B.width)];
    if (hi <= lo) continue;
    const mid = (lo + hi) / 2;
    for (const [id, box, other] of [[a, A, B], [b, B, A]] as const) {
      const side: Side = across ? (box.x < other.x ? "e" : "w") : box.y < other.y ? "s" : "n";
      const rooms = childrenOf(world, id).filter((r) => r.kind === "room" && r.layout && !formOf(r) && (r.layout.level ?? 0) >= 0 && !r.layout.roof);
      // (the rooms whose wall on that side spans the middle of the shared stretch; the one standing furthest out is the face)
      const spans = rooms.filter((r) => { const l = r.layout!; return across ? l.y <= mid && mid <= l.y + l.height : l.x <= mid && mid <= l.x + l.width; });
      if (!spans.length) continue;
      const face = (r: Area) => { const l = r.layout!; return side === "e" ? l.x + l.width : side === "w" ? -l.x : side === "s" ? l.y + l.height : -l.y; };
      const front = spans.reduce((p, q) => (face(q) > face(p) ? q : p));
      const l = front.layout!;
      const along = l.shape ? (across ? l.y + l.height / 2 : l.x + l.width / 2) : mid;
      const at = side === "e" ? l.x + l.width : side === "w" ? l.x : side === "s" ? l.y + l.height : l.y;
      const base = plan.levels?.[id] ?? 0;
      const top = Math.max(...spans.filter((r) => face(r) === face(front)).map((r) => base + ((r.layout!.level ?? 0) + (r.layout!.tall ? 2 : 1)) * ARCH_LEVEL + (r.layout!.aloft ?? 0)));
      out.push({ building: id, x: across ? at : along, y: across ? along : at, side, from: base + (l.aloft ?? 0), to: top });
    }
  }
  return out;
}
// (the ground before a way in that is level with its floor: the square outside it and the next one out)
const apronOf = (w: Pick<WayIn, "x" | "y" | "dx" | "dy" | "floor">): DistrictRect => ({ x: Math.min(w.x, w.x + w.dx), y: Math.min(w.y, w.y + w.dy), width: w.dx ? 2 : 1, height: w.dy ? 2 : 1, h: w.floor });
// (how far apart two of them are, in squares)
const apronGap = (a: DistrictRect, b: DistrictRect) => Math.hypot(Math.max(a.x - (b.x + b.width), 0, b.x - (a.x + a.width)), Math.max(a.y - (b.y + b.height), 0, b.y - (a.y + a.height)));
// What a district's ground is shaped round: each building's box at its level, a room on the ground outside its box, the site's gardens, stalls and wall, the ways,
// and the ground before every way in at its floor (the same in the plan and on the map, which draws it: LocalMap `reliefGround`)
export function districtGroundSpec(world: World, district: Pick<District, "id" | "buildingIds">, plan: Pick<DistrictPlan, "width" | "height" | "boxes" | "ways" | "grounds" | "levels">, city = true): DistrictGroundSpec | null {
  const frame = districtFrame(world, district, plan.width, plan.height);
  if (!frame) return null;
  // (a plan made before 2026-11-12 has no levels: its buildings stand at 0 on level pads, the old way, with no hill)
  const levels = plan.levels;
  const pads: DistrictRect[] = [];
  const aprons: DistrictRect[] = [];
  for (const id of district.buildingIds) {
    const box = plan.boxes[id];
    if (!box) continue;
    const h = levels ? levels[id] ?? 0 : undefined;
    pads.push(h === undefined ? { x: box.x, y: box.y, width: box.width, height: box.height } : { x: box.x, y: box.y, width: box.width, height: box.height, h, box: true });
    for (const room of childrenOf(world, id)) {
      const l = room.kind === "room" ? room.layout : undefined;
      if (!l) continue;
      const level = l.level ?? 0;
      const within = l.x >= box.x && l.y >= box.y && l.x + l.width <= box.x + box.width && l.y + l.height <= box.y + box.height;
      if (h === undefined ? !l.aloft && level <= 0 : !within && !l.aloft && level === 0 && !openAir(room)) pads.push({ x: l.x, y: l.y, width: l.width, height: l.height, ...(h === undefined ? {} : { h }) });
    }
  }
  // (the ground before every way in, at its floor: a hut aloft, the ground at the foot of its ladder)
  if (levels) for (const w of districtWaysIn(world, district, plan)) aprons.push(apronOf(w));
  const g = plan.grounds;
  const walled = Object.values(levels ?? {});
  for (const r of g?.gardens ?? []) pads.push({ x: r.x, y: r.y, width: r.width, height: r.height });
  for (const st of g?.stalls ?? []) pads.push({ x: st.x, y: st.y, width: st.w, height: st.h });
  if (g?.wall) pads.push({ x: g.wall.x, y: g.wall.y, width: g.wall.width, height: g.wall.height, ...(levels ? { h: walled.length ? walled[0] : 0 } : {}) });
  // (2026-12-31, one city: the other districts of the settlement that lie on this one's ground, where cityLayout puts them, stand on level pads at the land's own
  // height under their middle, the hills kept off them, so that the shells the map draws there (LocalMap CityBeyond) are not buried in a hillside. They lie a
  // street and more beyond this district's own built ground, further than any pad's blend reaches: what is walked here is the same with them or without)
  if (levels && city) {
    const placed = cityLayout(world, district.id.split("/")[0]);
    const here = placed[district.id];
    const land = here ? districtLand(frame) : null;
    for (const [id, at] of here ? Object.entries(placed) : []) {
      const other = world.districtPlans?.[id];
      if (id === district.id || !other) continue;
      const x = at.x - here!.x, y = at.y - here!.y;
      if (!onGround(frame, x, y, other.width, other.height)) continue;
      pads.push({ x, y, width: other.width, height: other.height, h: land ? Math.round(land(x + other.width / 2, y + other.height / 2) * 100) / 100 : 0 });
    }
  }
  return { ...frame, pads, ways: plan.ways.map((w) => ({ x: w.x, y: w.y, width: w.width, height: w.height })), aprons };
}
// A planned district's ground, as the map draws it and the party walks it (shared/logic/terrain.ts districtGround), or none where it is level
export function districtGroundOf(world: World, district: Pick<District, "id" | "buildingIds">): DistrictGround | null {
  const plan = world.districtPlans?.[district.id];
  const spec = plan ? districtGroundSpec(world, district, plan) : null;
  return spec ? districtGround(spec) : null;
}

const ALLEY = 3;
const AVENUE = 6;
const EDGE = 6;
// (a palace stands in grounds: room for gardens inside its curtain wall)
const PALACE_EDGE = 11;
const CATWALK_SPAN = 12;
// What a tree or stilt village's deck off a hut and its bridges between the huts of two buildings are called (planDistrict)
export const CANOPY_DECK = "Deck";
export const ROPE_BRIDGE = "Rope bridge";
export const SKYBRIDGE = "Covered walkway";

export const layoutsClash = (a: RoomLayout, b: RoomLayout) => overlap(a, b) && floorsOf(a)[0] <= floorsOf(b)[1] && floorsOf(b)[0] <= floorsOf(a)[1];

// A room open to the air: a roof, or a walkway between two places
// (a bridge between the huts of a tree or stilt village is one too: its corridor stands aloft, with a rope rail and no walls or roof; 2026-11-06, the user)
export const openAir = (a: Pick<Area, "tags"> & { layout?: Pick<RoomLayout, "aloft" | "open" | "tube"> }) => formOf(a) === "roof" || (formOf(a) === "walkway" && !a.layout?.tube && !a.tags.includes("tube")) || formOf(a) === "balcony" || (formOf(a) === "corridor" && !!a.layout?.aloft) || !!a.layout?.open || a.tags.includes("open-air");

// The squares of a room's wall that nothing is against (no other room at the same floors, no way in)
function freeWallSquares(all: Area[], room: Area, side: Side): number[] {
  const l = room.layout!;
  const length = side === "n" || side === "s" ? l.width : l.height;
  return Array.from({ length }, (_, i) => i).filter((i) => {
    const s = wallSquare(l, side, i);
    const beyond: RoomLayout = { x: l.x + s.x + (side === "e" ? 1 : side === "w" ? -1 : 0), y: l.y + s.y + (side === "s" ? 1 : side === "n" ? -1 : 0), width: 1, height: 1, assets: [], level: l.level, climb: l.climb, tall: l.tall };
    return !all.some((o) => o !== room && o.layout && layoutsClash(beyond, o.layout)) && !l.assets.some((a) => a.side && a.x === s.x && a.y === s.y);
  });
}

// The square outside a wall square, on the district's grid
const outsideOf = (l: RoomLayout, side: Side, along: number) => {
  const s = wallSquare(l, side, along);
  return { x: l.x + s.x + (side === "e" ? 1 : side === "w" ? -1 : 0), y: l.y + s.y + (side === "s" ? 1 : side === "n" ? -1 : 0) };
};

// The ground of a district that can be walked to from its streets: not inside a building at the
// ground floor, and joined to the margin round the plan. A way out that opens anywhere else
// (a walled-in pocket between buildings, the inside of another room) leads nowhere.
const STREET_MARGIN = 3;
export function streetGround(rooms: Area[], width: number, height: number): (x: number, y: number) => boolean {
  const M = STREET_MARGIN;
  // (a room counts if any of it reaches the ground floor: the stairs down from a stair hall start there)
  const solid = rooms.filter((a) => a.layout && floorsOf(a.layout)[1] >= 0 && formOf(a) !== "gallery" && !openAir(a));
  const inRoom = (x: number, y: number) => solid.some((a) => x >= a.layout!.x && x < a.layout!.x + a.layout!.width && y >= a.layout!.y && y < a.layout!.y + a.layout!.height);
  const inside = (x: number, y: number) => x >= -M && y >= -M && x < width + M && y < height + M;
  const seen = new Set<string>([`${-M},${-M}`]);
  const stack: [number, number][] = [[-M, -M]];
  while (stack.length) {
    const [x, y] = stack.pop()!;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as [number, number][]) {
      if (!inside(nx, ny) || inRoom(nx, ny) || seen.has(`${nx},${ny}`)) continue;
      seen.add(`${nx},${ny}`);
      stack.push([nx, ny]);
    }
  }
  return (x, y) => seen.has(`${x},${y}`);
}

// Whether something that blocks stands on a square of a room (a way in the wall is not such a thing)
const blockedAt = (l: RoomLayout, x: number, y: number) => l.assets.some((a) => !a.side && a.blocks && a.x <= x && x < a.x + a.w && a.y <= y && y < a.y + a.h);

// A wall square for a way out on this side of a room: nothing against it, nothing standing on it,
// opening on to the street, and leaving every way of the room still reachable. Tries the squares
// nearest the middle first. Returns the square, or nothing.
function wayOutSquare(all: Area[], room: Area, side: Side, reach: (x: number, y: number) => boolean, ignore?: RoomAsset): number | undefined {
  const l = room.layout!;
  const free = freeWallSquares(all, room, side).filter((i) => {
    const sq = wallSquare(l, side, i);
    const o = outsideOf(l, side, i);
    // (nothing at all stands on a way's square: not furniture that does not block, not stairs)
    const covered = l.assets.some((a) => a !== ignore && a.kind !== "npc" && a.kind !== "loot" && a.kind !== "ship" && a.x <= sq.x && sq.x < a.x + a.w && a.y <= sq.y && sq.y < a.y + a.h);
    return reach(o.x, o.y) && standsAt(l, sq.x, sq.y) && !blockedAt(l, sq.x, sq.y) && !covered;
  });
  const middle = free.length ? free[Math.floor(free.length / 2)] : 0;
  for (const i of [...free].sort((p, q) => Math.abs(p - middle) - Math.abs(q - middle))) {
    const sq = wallSquare(l, side, i);
    const probe: RoomAsset = { id: "probe", kind: "exit", name: "probe", x: sq.x, y: sq.y, w: 1, h: 1, side };
    l.assets.push(probe);
    const faults = floorFaults(l);
    l.assets.pop();
    if (!faults) return i;
  }
  return undefined;
}

// A door set in the wall two rooms share, at the middle of what they share (or the nearest square
// to it that is free); false if they share no wall
function doorBetween(a: Area, b: Area, path: Path): boolean {
  const la = a.layout!;
  const lb = b.layout!;
  let side: Side | undefined;
  let low = 0;
  let high = -1;
  if (la.x + la.width === lb.x || lb.x + lb.width === la.x) {
    side = la.x + la.width === lb.x ? "e" : "w";
    low = Math.max(la.y, lb.y);
    high = Math.min(la.y + la.height, lb.y + lb.height) - 1;
  } else if (la.y + la.height === lb.y || lb.y + lb.height === la.y) {
    side = la.y + la.height === lb.y ? "s" : "n";
    low = Math.max(la.x, lb.x);
    high = Math.min(la.x + la.width, lb.x + lb.width) - 1;
  }
  if (!side || high < low) return false;
  const vertical = side === "e" || side === "w";
  // (a square already a way, or one cut away by a round room's curve, or under its furniture: a tree village's huts are joined this way, 2026-11-06)
  const taken = (l: RoomLayout, s: Side, at: number) => {
    const sq = wallSquare(l, s, at - (vertical ? l.y : l.x));
    return !standsAt(l, sq.x, sq.y) || l.assets.some((x) => (x.side && x.x === sq.x && x.y === sq.y) || (!x.side && x.kind !== "npc" && x.x <= sq.x && sq.x < x.x + x.w && x.y <= sq.y && sq.y < x.y + x.h));
  };
  const middle = Math.floor((low + high) / 2);
  const options = Array.from({ length: high - low + 1 }, (_, i) => low + i).sort((p, q) => Math.abs(p - middle) - Math.abs(q - middle));
  const at = options.find((o) => !taken(la, side!, o) && !taken(lb, OPPOSITE[side!], o));
  if (at === undefined) return false;
  la.assets.push({ id: `${a.id}-${la.assets.length + 1}`, kind: "door", name: path.label, ...wallSquare(la, side, at - (vertical ? la.y : la.x)), w: 1, h: 1, side, ref: path.id, to: b.id });
  lb.assets.push({ id: `${b.id}-${lb.assets.length + 1}`, kind: "door", name: path.label, ...wallSquare(lb, OPPOSITE[side], at - (vertical ? lb.y : lb.x)), w: 1, h: 1, side: OPPOSITE[side], ref: path.id, to: a.id });
  return true;
}

// ---------------------------------------------------------------------------------------------
// Balconies (2026-10-20, house rules). The upper rooms of a palace, an estate or a manor house that face the street may have a
// balcony: an open-air platform two squares deep and three wide over the street, at the room's floor, through patio doors (locked
// and alarmed in a palace, often in the great houses). It is reached through those doors only: there is no climb to it from the
// street (the user's intent: a grapple hook will reach it, once grapple hooks have their rules). Going through alarmed patio doors
// trips the building's alarm unless the sensor is slipped past (Intelligence, DC 13).
// ---------------------------------------------------------------------------------------------
const BALCONIED = /^(palace|estates|manor house)$/;
export const PATIO_SENSOR_DC = 13;

// The stairs up to a roof (2026-10-20): where a building's roof stands on the top of a column, its stair block climbs one floor more,
// a switchback over the others from the top floor to the roof, with a doorway at its foot in the top floor's wall and one at its
// head onto the roof (the "Roof door": locked in a hostile building, now and then elsewhere). A way in for those who come up the
// ladder from the street, and a way out onto the roof from inside. Nothing is made where the switchback would stand in another
// room, or its doorways on something that cannot be moved (a way); furniture against the wall there is taken away.
function roofStairs(world: World, building: Area, top: Area, roof: Area, all: Area[]) {
  let host = top;
  for (let guard = 0; guard < 8 && tagId(host, "stack"); guard++) host = world.areas[tagId(host, "stack")!] ?? host;
  const parts = all.filter((a) => tagId(a, "block") === host.id);
  const hall = parts.find((a) => tagId(a, "lane") === "hall");
  const geo = hall?.tags.find((t) => t.startsWith("geo:"))?.slice(4).split(":");
  if (!hall || !geo || !host.layout || !top.layout || !roof.layout) return;
  const [side, at, mirror] = [geo[0] as Side, Number(geo[1]), geo[2] === "1"];
  const flights = parts.filter((a) => formOf(a) === "stairs");
  const ups = flights.filter((a) => (tagNumber(a, "storey") ?? -1) >= 0).length;
  const downs = flights.filter((a) => (tagNumber(a, "storey") ?? 0) < 0).length;
  // (the flight from the top floor: the next one up the stairwell, one floor over the top room)
  if (ups !== (top.layout.level ?? 0)) return;
  const topLanding = parts.find((a) => formOf(a) === "corridor" && tagNumber(a, "landing") === ups);
  if (!topLanding?.layout) return;
  const block = stairBlock(host.layout, side, at, mirror, ups + 1, downs);
  const layout = block.ups[ups];
  const roofLayout = block.landings.find((l) => l.floor === ups + 1)!.layout;
  // (the stairwell's own parts stand under it, a floor apart)
  if (all.some((o) => o.layout && tagId(o, "block") !== host.id && (layoutsClash(layout, o.layout) || layoutsClash(roofLayout, o.layout)))) return;
  // The doorways: the flight's foot in the top landing's far wall, its head onto the roof's landing, and the roof door from the landing onto the roof
  const foot = block.doors.filter((d) => d.key === `foot-up${ups}`);
  const roofDoor = block.doors.filter((d) => d.key === `floor${ups + 1}`);
  const [inTop, inRoof] = [foot.find((d) => d.room === `land${ups}`)!, roofDoor.find((d) => d.room === "host")!];
  // The doorway's square on the roof: no way there, and any furniture against the wall is taken away
  const clear = (l: RoomLayout, q: { x: number; y: number }) => !l.assets.some((a) => (a.side || a.kind === "stairs") && a.x <= q.x && q.x < a.x + a.w && a.y <= q.y && q.y < a.y + a.h);
  if (!clear(roof.layout, inRoof) || !clear(topLanding.layout, inTop)) return;
  const template = BUILDINGS[building.type];
  const hostile = !!template?.hostile;
  const r = createRandom(Math.floor(unitOf(`${building.id}|roof stairs`) * 1e9));
  const locked = hostile ? 10 + 5 * Math.min(3, Math.max(1, building.danger)) : r.chance(0.4) ? 12 : undefined;
  const made = (name: string, tags: string[], l: RoomLayout): Area => {
    const area: Area = {
      id: nextId(world, "a"), kind: "room", parentId: building.id, name, type: name.toLowerCase(), description: "",
      tags, position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], faction: building.faction,
      layout: { ...l, assets: [] },
    };
    world.areas[area.id] = area;
    return area;
  };
  // (a round tower's ramps go on up outside it to the roof, open to the sky as the rest of its stairwell)
  const air = hall.tags.includes("open-air") ? ["open-air"] : [];
  const stairs = made("Stairs up to the roof", ["form:stairs", `block:${host.id}`, `storey:${ups}`, `low:${ups}`, "rise:1", ...air], air.length ? { ...layout, open: true, ramp: true } : layout);
  const landing = made("Roof landing", ["form:corridor", `block:${host.id}`, `landing:${ups + 1}`, `low:${ups + 1}`, "rise:0", ...air], air.length ? { ...roofLayout, open: true } : roofLayout);
  const up: Path = { id: nextId(world, "p"), from: topLanding.id, to: stairs.id, kind: "door", label: "Stairwell", travel: "10 ft." };
  const mid: Path = { id: nextId(world, "p"), from: stairs.id, to: landing.id, kind: "door", label: "Stairwell", travel: "10 ft." };
  const out: Path = { id: nextId(world, "p"), from: landing.id, to: roof.id, kind: "door", label: locked ? "Locked roof door" : "Roof door", travel: "10 ft.", ...(locked ? { locked } : {}) };
  world.paths.push(up, mid, out);
  const set = (room: Area, d: { x: number; y: number; side: Side }, path: Path, to: Area) => {
    const l = room.layout!;
    l.assets.push({ id: `${room.id}-${l.assets.length + 1}-r`, kind: "door", name: path.label, x: d.x, y: d.y, w: 1, h: 1, side: d.side, ref: path.id, to: to.id, ...(path === out ? {} : { seam: true }) });
  };
  const at2 = (key: string, room: string) => block.doors.find((d) => d.key === key && d.room === room)!;
  set(topLanding, inTop, up, stairs);
  set(stairs, at2(`foot-up${ups}`, `up${ups}`), up, topLanding);
  set(stairs, at2(`head-up${ups}`, `up${ups}`), mid, landing);
  set(landing, at2(`head-up${ups}`, `land${ups + 1}`), mid, stairs);
  set(landing, at2(`floor${ups + 1}`, `land${ups + 1}`), out, roof);
  set(roof, inRoof, out, landing);
}

export function planDistrict(ctx: Context, district: District): DistrictPlan | undefined {
  const plan = planDistrictGround(ctx, district);
  for (const id of district.buildingIds) setAloft(ctx.world, id);
  return plan;
}
function planDistrictGround(ctx: Context, district: District): DistrictPlan | undefined {
  const { world } = ctx;
  const existing = world.districtPlans?.[district.id];
  if (existing) return existing;
  let members = district.buildingIds.map((id) => world.areas[id]).filter((b): b is Area => !!b);
  for (const b of members) if (childrenOf(world, b.id).some((a) => a.kind === "room" && !a.layout)) planBuilding(world, b.id);
  const roomsOf = (b: Area) => childrenOf(world, b.id).filter((a) => a.kind === "room" && a.layout);
  members = members.filter((b) => roomsOf(b).length > 0);
  if (members.length < 1) return undefined;
  const r = createRandom(Math.floor(unitOf(`${district.id}|plan`) * 1e9));

  // Each building's rooms start from its own corner, then are set down where the building goes
  const sized = members.map((b) => {
    const rooms = roomsOf(b);
    const x = Math.min(...rooms.map((a) => a.layout!.x));
    const y = Math.min(...rooms.map((a) => a.layout!.y));
    for (const a of rooms) {
      a.layout!.x -= x;
      a.layout!.y -= y;
    }
    return { b, width: Math.max(...rooms.map((a) => a.layout!.x + a.layout!.width)), height: Math.max(...rooms.map((a) => a.layout!.y + a.layout!.height)) };
  });
  const order = [...sized].sort((p, q) => Number(!!q.b.gateway) - Number(!!p.b.gateway) || q.width * q.height - p.width * p.height);
  // Rows of buildings, packed to a width: several widths are tried and the one that makes the squarest, smallest map is kept
  const pack = (target: number) => {
    const rows: (typeof order)[] = [[]];
    let rowWidth = 0;
    for (const o of order) {
      const row = rows[rows.length - 1];
      if (row.length && rowWidth + ALLEY + o.width > target) {
        rows.push([o]);
        rowWidth = o.width;
      } else {
        rowWidth += (row.length ? ALLEY : 0) + o.width;
        row.push(o);
      }
    }
    const across = Math.max(...rows.map((row) => row.reduce((n, o, i) => n + o.width + (i ? ALLEY : 0), 0)));
    const down = rows.reduce((n, row) => n + Math.max(...row.map((o) => o.height)), 0) + AVENUE * (rows.length - 1);
    return { rows, across, down };
  };
  const base = Math.sqrt(order.reduce((n, o) => n + o.width * o.height, 0));
  const tries = [1.2, 1.5, 1.8, 2.1, 2.5].map((k) => pack(Math.max(...order.map((o) => o.width), Math.ceil(base * k))));
  const longest = (t: { across: number; down: number }) => Math.max(t.across, t.down * 1.15) + (t.across * t.down) / 1e5;
  const rows = tries.reduce((best, t) => (longest(t) < longest(best) ? t : best)).rows;
  const boxes: DistrictPlan["boxes"] = {};
  const ways: DistrictPlan["ways"] = [];
  const edge = members.some((b) => b.type === "palace") ? PALACE_EDGE : EDGE;
  let y = edge;
  let right = 0;
  rows.forEach((row, n) => {
    const tall = Math.max(...row.map((o) => o.height));
    let x = edge;
    row.forEach((o, i) => {
      boxes[o.b.id] = { x, y, width: o.width, height: o.height };
      for (const a of roomsOf(o.b)) {
        a.layout!.x += x;
        a.layout!.y += y;
      }
      x += o.width;
      if (i < row.length - 1) {
        ways.push({ x, y, width: ALLEY, height: tall, kind: "alley" });
        x += ALLEY;
      }
    });
    right = Math.max(right, x);
    y += tall;
    if (n < rows.length - 1) {
      ways.push({ x: edge, y, width: 0, height: AVENUE, kind: "avenue" });
      y += AVENUE;
    }
  });
  const width = right + edge;
  const height = y + edge;
  for (const w of ways) if (w.kind === "avenue") w.width = right - edge;

  const everyRoom = () => members.flatMap(roomsOf);

  // (Ground a way out can open on: the streets, not a pocket between buildings or the foot of an
  // upper floor that overhangs the door.) Every way out the buildings were planned with is made to open on it.
  const reach = streetGround(everyRoom(), width, height);
  fixStreetWays(everyRoom, reach);

  // A second way in, on the side of the building farthest from the first, for any building of
  // three rooms or more that has none
  for (const b of members) {
    const rooms = roomsOf(b);
    const real = rooms.filter((a) => !formOf(a));
    if (real.length < 3 || real.filter((a) => a.gateway).length >= 2) continue;
    const root = real.find((a) => a.gateway) ?? real[0];
    const from = { x: root.layout!.x + root.layout!.width / 2, y: root.layout!.y + root.layout!.height / 2 };
    const candidates = real
      .filter((a) => a !== root && !a.gateway && (a.layout!.level ?? 0) === 0 && !a.tags.includes("code:K") && !a.tags.includes("code:H") && !holdsShips(a) && !a.secretEntry)
      .sort((p, q) => Math.hypot(q.layout!.x - from.x, q.layout!.y - from.y) - Math.hypot(p.layout!.x - from.x, p.layout!.y - from.y));
    for (const room of candidates) {
      // On a side whose wall opens on the street and has a square nothing stands on
      const l = room.layout!;
      let placed = false;
      for (const side of ["s", "n", "e", "w"] as Side[]) {
        const at = wayOutSquare(everyRoom(), room, side, reach);
        if (at === undefined) continue;
        l.assets.push({ id: `${room.id}-${l.assets.length + 1}`, kind: "exit", name: "Side entrance", ...wallSquare(l, side, at), w: 1, h: 1, side, to: b.id });
        room.gateway = true;
        placed = true;
        break;
      }
      if (placed) break;
    }
  }

  // The lie of the land (see "The lie of the land"): each building's level, and a way out from the first floor onto the street where the land comes up to it
  const frame = districtFrame(world, district, width, height);
  const lieAt = frame ? districtLand(frame) : null;
  const levels: Record<string, number> = {};
  const inAnyBox = (x: number, y: number) => Object.values(boxes).some((q) => x >= q.x && x < q.x + q.width && y >= q.y && y < q.y + q.height);
  const landSq = (x: number, y: number) => (lieAt ? lieAt(x + 0.5, y + 0.5) : 0);
  if (lieAt) {
    const round = (v: number) => Math.round(v * 100) / 100;
    const mean = (squares: { x: number; y: number }[]) => (squares.length ? squares.reduce((s, q) => s + landSq(q.x, q.y), 0) / squares.length : 0);
    const ring = (q: { x: number; y: number; width: number; height: number }) => [
      ...Array.from({ length: q.width }, (_, i) => [{ x: q.x + i, y: q.y - 1 }, { x: q.x + i, y: q.y + q.height }]).flat(),
      ...Array.from({ length: q.height }, (_, i) => [{ x: q.x - 1, y: q.y + i }, { x: q.x + q.width, y: q.y + i }]).flat(),
    ];
    const ways = (b: Area) => roomsOf(b).filter((a) => (a.layout!.level ?? 0) === 0 && formOf(a) !== "roof").flatMap((a) => a.layout!.assets.filter((x) => (x.kind === "exit" || x.kind === "secret") && x.side).map((x) => {
      const o = outsideAsset(a.layout!, x);
      return { x: o.x, y: o.y, dx: x.side === "e" ? 1 : x.side === "w" ? -1 : 0, dy: x.side === "s" ? 1 : x.side === "n" ? -1 : 0 };
    })).filter((o) => !inAnyBox(o.x, o.y));
    const walled = members.some((b) => b.type === "palace");
    const common = walled ? round(mean(members.flatMap((b) => ring(boxes[b.id])))) : 0;
    const doorsOf = new Map(members.map((b) => [b.id, ways(b)]));
    for (const b of members) {
      const doors = doorsOf.get(b.id)!;
      const lands = doors.map((q) => landSq(q.x, q.y));
      levels[b.id] = walled ? common : doors.length ? (Math.min(...lands) + Math.max(...lands)) / 2 : mean(ring(boxes[b.id]));
    }
    // (two buildings whose ways in stand nearer than their levels allow: both moved toward each other, a few times over)
    if (!walled) {
      const near: { a: string; b: string; gap: number }[] = [];
      for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
        let gap = Infinity;
        for (const p of doorsOf.get(members[i].id)!) for (const q of doorsOf.get(members[j].id)!) gap = Math.min(gap, apronGap(apronOf({ ...p, floor: 0 }), apronOf({ ...q, floor: 0 })));
        if (gap < Infinity) near.push({ a: members[i].id, b: members[j].id, gap });
      }
      for (let sweep = 0; sweep < 60; sweep++) {
        let moved = false;
        for (const { a, b, gap } of near) {
          const over = Math.abs(levels[a] - levels[b]) - LIE_GRADE * gap;
          if (over <= 1e-3) continue;
          const step = (Math.sign(levels[a] - levels[b]) * over) / 2;
          levels[a] -= step;
          levels[b] += step;
          moved = true;
        }
        if (!moved) break;
      }
    }
    for (const b of members) levels[b.id] = round(levels[b.id]) + 0; // (+ 0: no minus nought)
    // (the ground before every way in there is so far, and the level of its sill)
    const sills = members.flatMap((b) => doorsOf.get(b.id)!.map((q) => apronOf({ ...q, floor: levels[b.id] })));
    for (const b of members) {
      if (walled || canopyOf(world, b.id) || b.type === "cave" || b.type === "arena") continue;
      const P = levels[b.id];
      const rises = (x: number, y: number) => { const up = landSq(x, y) - P; return up >= ARCH_LEVEL * 0.75 && up <= ARCH_LEVEL * 1.35; };
      const uppers = roomsOf(b).filter((a) => !formOf(a) && (a.layout!.level ?? 0) === 1 && !a.layout!.roof && !holdsShips(a) && !a.secretEntry && !a.tags.includes("code:K") && !a.tags.includes("code:H"));
      let best: { room: Area; side: Side; at: number; off: number; apron: DistrictRect } | undefined;
      for (const room of uppers) {
        for (const side of ["s", "n", "e", "w"] as Side[]) {
          const at = wayOutSquare(everyRoom(), room, side, (x, y) => reach(x, y) && !inAnyBox(x, y) && rises(x, y));
          if (at === undefined) continue;
          const o = outsideOf(room.layout!, side, at);
          const off = Math.abs(landSq(o.x, o.y) - P - ARCH_LEVEL);
          const apron = apronOf({ x: o.x, y: o.y, dx: side === "e" ? 1 : side === "w" ? -1 : 0, dy: side === "s" ? 1 : side === "n" ? -1 : 0, floor: round(P + ARCH_LEVEL) });
          if (sills.some((q) => Math.abs((q.h ?? 0) - (apron.h ?? 0)) > LIE_GRADE * apronGap(q, apron))) continue;
          if (!best || off < best.off) best = { room, side, at, off, apron };
        }
      }
      if (!best) continue;
      const l = best.room.layout!;
      l.assets.push({ id: `${best.room.id}-${l.assets.length + 1}-u`, kind: "exit", name: UPPER_DOOR, ...wallSquare(l, best.side, best.at), w: 1, h: 1, side: best.side, to: b.id });
      best.room.gateway = true;
      sills.push(best.apron);
    }
  }
  // (a span between two buildings only where they stand at about the same level)
  const sameLevel = (a: Area, b: Area) => Math.abs((levels[a.id] ?? 0) - (levels[b.id] ?? 0)) <= LIE_SPAN;

  // Open-air rooms of the district
  const make = (b: Area, name: string, form: Form, layout: RoomLayout, tags: string[]): Area => {
    const area: Area = {
      id: nextId(world, "a"), kind: "room", parentId: b.id, name, type: name.toLowerCase(), description: "", tags: [`form:${form}`, ...tags],
      position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], faction: b.faction, layout,
    };
    world.areas[area.id] = area;
    return area;
  };
  // The ground (level 0, nothing built at or above it) a ladder's foot can stand on
  const groundOpen = (px: number, py: number) => !everyRoom().some((o) => o.layout && floorsOf(o.layout)[1] >= 0 && !openAir(o) && px >= o.layout.x && px < o.layout.x + o.layout.width && py >= o.layout.y && py < o.layout.y + o.layout.height)
    && px >= 0 && py >= 0 && px < width && py < height;

  // A roof for each building, on the highest room that has a wall to the street to set a ladder
  // against (hangars have their own sky); the top of a column first, whose stair block then climbs on to the roof (roofStairs)
  const roofs: { roof: Area; building: Area }[] = [];
  for (const b of members) {
    // (a palace has no roof to climb to by a ladder: its towers are manned from inside; an arena is open to the sky over its tiers)
    if (b.type === "palace" || b.type === "arena") continue;
    const real = roomsOf(b).filter((a) => !formOf(a) && (a.layout!.level ?? 0) >= 0 && !a.layout!.roof);
    const columnTop = (a: Area) => !!tagId(a, "stack") && !real.some((u) => u.tags.includes(`stack:${a.id}`));
    const ranked = [...real].sort((p, q) => Number(columnTop(q)) - Number(columnTop(p)) || (q.layout!.level ?? 0) - (p.layout!.level ?? 0) || q.layout!.width * q.layout!.height - p.layout!.width * p.layout!.height);
    for (const room of ranked) {
      const l = room.layout!;
      let spot: { side: Side; along: number } | undefined;
      for (const side of r.shuffle(["s", "n", "e", "w"] as Side[])) {
        const free = freeWallSquares(everyRoom(), room, side).filter((i) => {
          const o = outsideOf(l, side, i);
          return groundOpen(o.x, o.y) && reach(o.x, o.y);
        });
        if (free.length) {
          spot = { side, along: free[Math.floor(free.length / 2)] };
          break;
        }
      }
      if (!spot) continue;
      const roofLevel = (l.level ?? 0) + 1;
      const layout: RoomLayout = { x: l.x, y: l.y, width: l.width, height: l.height, assets: [], level: roofLevel, form: "roof" };
      // Not inside something that stands higher over it (a hangar over a lower room)
      if (everyRoom().some((o) => o !== room && o.layout && layoutsClash(layout, o.layout))) continue;
      layout.assets.push({ id: "", kind: "exit", name: "Ladder down", ...wallSquare(layout, spot.side, spot.along), w: 1, h: 1, side: spot.side, to: b.id });
      const roof = make(b, "Roof", "roof", layout, [`low:${roofLevel}`, "rise:0"]);
      layout.assets[0].id = `${roof.id}-1`;
      roof.gateway = true;
      roofs.push({ roof, building: b });
      if (columnTop(room)) roofStairs(world, b, room, roof, everyRoom());
      break;
    }
  }

  // Balconies (see "Balconies"): the upper rooms of the great houses that face the street; and the decks of a tree or stilt village (see "Tree villages"),
  // a platform off the side of a hut out over the forest floor, through a plain doorway, two to a building
  for (const b of members) {
    const canopy = !!canopyOf(world, b.id);
    if (!BALCONIED.test(b.type) && !canopy) continue;
    let made = 0;
    const most = b.type === "palace" ? 3 : 2;
    for (const room of r.shuffle(roomsOf(b).filter((a) => !formOf(a) && (canopy ? (a.layout!.level ?? 0) === 0 : (a.layout!.level ?? 0) >= 1) && !a.layout!.roof))) {
      if (made >= most) break;
      const l = room.layout!;
      for (const side of r.shuffle(["s", "n", "e", "w"] as Side[])) {
        // Three squares of wall with nothing against them and the street under them, two squares out
        const free = new Set(freeWallSquares(everyRoom(), room, side));
        const length = side === "n" || side === "s" ? l.width : l.height;
        const runs = Array.from({ length: Math.max(0, length - 4) }, (_, i) => i + 1).filter((i) => [i, i + 1, i + 2].every((j) => free.has(j)));
        let done = false;
        for (const start of [...runs].sort((p, q) => Math.abs(p + 1 - length / 2) - Math.abs(q + 1 - length / 2))) {
          const layout: RoomLayout = side === "e" ? { x: l.x + l.width, y: l.y + start, width: 2, height: 3, assets: [] }
            : side === "w" ? { x: l.x - 2, y: l.y + start, width: 2, height: 3, assets: [] }
            : side === "s" ? { x: l.x + start, y: l.y + l.height, width: 3, height: 2, assets: [] }
            : { x: l.x + start, y: l.y - 2, width: 3, height: 2, assets: [] };
          Object.assign(layout, { level: l.level, form: "balcony" as Form });
          const under = (x: number, y: number) => reach(x, y) && groundOpen(x, y);
          let streetUnder = true;
          for (let x = layout.x; x < layout.x + layout.width; x++) for (let y = layout.y; y < layout.y + layout.height; y++) if (!under(x, y)) streetUnder = false;
          // (and the land under it a square or more below its floor: see "The lie of the land")
          if (lieAt) for (let x = layout.x; x < layout.x + layout.width; x++) for (let y = layout.y; y < layout.y + layout.height; y++) if (landSq(x, y) > (levels[b.id] ?? 0) + (l.level ?? 0) * ARCH_LEVEL + (l.aloft ?? 0) - 1) streetUnder = false;
          if (!streetUnder || everyRoom().some((o) => o.layout && layoutsClash(layout, o.layout))) continue;
          const balcony = make(b, canopy ? CANOPY_DECK : "Balcony", "balcony", layout, [`low:${l.level ?? 0}`, "rise:0", ...(canopy ? ["canopy"] : [])]);
          balcony.description = canopy ? `A deck of planks off the ${room.name.toLowerCase()}, out over the forest floor.` : `A balcony off the ${room.name.toLowerCase()}, over the street.`;
          // The patio doors: locked and alarmed in a palace, often in a great house (a hut's deck: an open doorway)
          const grand = b.type === "palace";
          const locked = !canopy && (grand || r.chance(0.5)) ? (grand ? 15 : 13) : undefined;
          const alarmed = !canopy && (grand || r.chance(0.5));
          const label = canopy ? "Doorway" : "Patio doors";
          const path: Path = { id: nextId(world, "p"), from: room.id, to: balcony.id, kind: "door", label, travel: "5 ft.", ...(locked ? { locked } : {}), ...(alarmed ? { alarmed: true } : {}) };
          world.paths.push(path);
          const wallAt = start + 1;
          l.assets.push({ id: `${room.id}-${l.assets.length + 1}-b`, kind: "door", name: label, ...wallSquare(l, side, wallAt), w: 1, h: 1, side, ref: path.id, to: balcony.id });
          layout.assets.push({ id: `${balcony.id}-1`, kind: "door", name: label, ...wallSquare(layout, OPPOSITE[side], 1), w: 1, h: 1, side: OPPOSITE[side], ref: path.id, to: room.id });
          // (the room's floor stays whole, its door square clear: else no balcony)
          const doorSq = wallSquare(l, side, wallAt);
          // (and on the floor of a round room: the middle of a side, where the curve meets the square it stands in, since round towers have upper floors)
          if (!standsAt(l, doorSq.x, doorSq.y) || floorFaults(l) || l.assets.some((a) => a.ref !== path.id && !a.side && a.kind !== "npc" && a.x <= doorSq.x && doorSq.x < a.x + a.w && a.y <= doorSq.y && doorSq.y < a.y + a.h)) {
            l.assets = l.assets.filter((a) => a.ref !== path.id);
            world.paths.splice(world.paths.indexOf(path), 1);
            delete world.areas[balcony.id];
            continue;
          }
          made++;
          done = true;
          break;
        }
        if (done) break;
      }
    }
  }

  // Catwalks between roofs at the same height: the shortest ones first, so that the buildings are
  // joined into a chain, and then one more now and then for a way round
  type Span = { a: Area; b: Area; ba: Area; bb: Area; layout: RoomLayout; gap: number };
  const spans: Span[] = [];
  for (let i = 0; i < roofs.length; i++) {
    for (let j = i + 1; j < roofs.length; j++) {
      const [p, q] = [roofs[i], roofs[j]];
      const [pl, ql] = [p.roof.layout!, q.roof.layout!];
      if (pl.level !== ql.level || !sameLevel(p.building, q.building)) continue;
      const level = pl.level ?? 1;
      const tryAcross = (first: typeof p, second: typeof p, axis: "x" | "y") => {
        const [fl, sl] = [first.roof.layout!, second.roof.layout!];
        const gap = axis === "x" ? sl.x - (fl.x + fl.width) : sl.y - (fl.y + fl.height);
        if (gap < 1 || gap > CATWALK_SPAN) return;
        const lo = axis === "x" ? Math.max(fl.y, sl.y) : Math.max(fl.x, sl.x);
        const hi = (axis === "x" ? Math.min(fl.y + fl.height, sl.y + sl.height) : Math.min(fl.x + fl.width, sl.x + sl.width)) - 1;
        if (hi - lo + 1 < 2) return;
        const at = Math.floor((lo + hi - 1) / 2);
        const layout: RoomLayout = axis === "x"
          ? { x: fl.x + fl.width, y: at, width: gap, height: 2, assets: [], level, form: "walkway" }
          : { x: at, y: fl.y + fl.height, width: 2, height: gap, assets: [], level, form: "walkway" };
        if (everyRoom().some((o) => o !== first.roof && o !== second.roof && o.layout && layoutsClash(layout, o.layout))) return;
        spans.push({ a: first.roof, b: second.roof, ba: first.building, bb: second.building, layout, gap });
      };
      for (const [first, second] of [[p, q], [q, p]] as const) {
        tryAcross(first, second, "x");
        tryAcross(first, second, "y");
      }
    }
  }
  spans.sort((p, q) => p.gap - q.gap);
  const group = new Map<string, string>(members.map((b) => [b.id, b.id]));
  const root = (id: string): string => (group.get(id) === id ? id : root(group.get(id)!));
  let made = 0;
  for (const span of spans) {
    const [ga, gb] = [root(span.ba.id), root(span.bb.id)];
    const joins = ga !== gb;
    if (!joins && (made >= members.length || !r.chance(0.35))) continue;
    // Not across another catwalk
    if (everyRoom().some((o) => o.layout && formOf(o) === "walkway" && layoutsClash(span.layout, o.layout))) continue;
    const walk = make(span.ba, `Catwalk to ${span.bb.name}`, "walkway", span.layout, [`low:${span.layout.level}`, "rise:0"]);
    const one = addPath(world, span.a, walk, "Catwalk", "10 ft.");
    const two = addPath(world, walk, span.b, "Catwalk", `${span.gap * 5} ft.`);
    if (!one || !two || !doorBetween(span.a, walk, one) || !doorBetween(walk, span.b, two)) {
      // No door to be had: take it back
      delete world.areas[walk.id];
      world.paths = world.paths.filter((p) => p !== one && p !== two);
      continue;
    }
    if (joins) group.set(ga, gb);
    made++;
  }

  // Rope bridges between the huts of a tree or stilt village (2026-11-06, the user: tree villages "with catwalks and gantries surrounding and connecting"):
  // a bridge two planks wide from a hut of one building to a hut of the next, at the height of their floors in the trees, across up to CATWALK_SPAN
  // squares of the forest floor, the shortest first so that the village's buildings are joined into one aloft, and now and then one more for a way round.
  // Its doorways are where both huts have floor at their wall (the middle of a round hut's side) with nothing against it inside.
  // And skybridges (the same day: covered walkways "in the game"): where the air is bad or on a station, a tube from a room on an upper floor of one
  // building to one on the same floor of the next (floors 1 to 3), so that the buildings are joined over the ground as well as by their ways in.
  const across = (ends: { roof: Area; building: Area }[], o: { level: number; name: string; label: string; tags: string[]; description: string; tube?: boolean }) => {
    const spans: Span[] = [];
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        const [p, q] = [ends[i], ends[j]];
        if (p.building === q.building || !sameLevel(p.building, q.building)) continue;
        for (const [first, second] of [[p, q], [q, p]] as const) {
          for (const axis of ["x", "y"] as const) {
            const [fl, sl] = [first.roof.layout!, second.roof.layout!];
            const gap = axis === "x" ? sl.x - (fl.x + fl.width) : sl.y - (fl.y + fl.height);
            if (gap < 1 || gap > CATWALK_SPAN) continue;
            const lo = axis === "x" ? Math.max(fl.y, sl.y) : Math.max(fl.x, sl.x);
            const hi = (axis === "x" ? Math.min(fl.y + fl.height, sl.y + sl.height) : Math.min(fl.x + fl.width, sl.x + sl.width)) - 1;
            if (hi - lo + 1 < 3) continue;
            const at = Math.floor((lo + hi - 1) / 2);
            const base = { assets: [], form: "walkway" as Form, ...(o.level ? { level: o.level } : {}), ...(o.tube ? { tube: true } : {}) };
            const layout: RoomLayout = axis === "x" ? { x: fl.x + fl.width, y: at, width: gap, height: 2, ...base } : { x: at, y: fl.y + fl.height, width: 2, height: gap, ...base };
            if (everyRoom().some((x) => x !== first.roof && x !== second.roof && x.layout && layoutsClash(layout, x.layout))) continue;
            spans.push({ a: first.roof, b: second.roof, ba: first.building, bb: second.building, layout, gap });
          }
        }
      }
    }
    spans.sort((p, q) => p.gap - q.gap);
    const joined = new Map<string, string>(members.map((b) => [b.id, b.id]));
    const top = (id: string): string => (joined.get(id) === id ? id : top(joined.get(id)!));
    let spanned = 0;
    for (const span of spans) {
      const [ga, gb] = [top(span.ba.id), top(span.bb.id)];
      const joins = ga !== gb;
      if (!joins && (spanned >= ends.length / 3 || !r.chance(0.3))) continue;
      if (everyRoom().some((x) => x.layout && layoutsClash(span.layout, x.layout))) continue;
      const walk = make(span.ba, `${o.name} to ${span.bb.name}`, "walkway", span.layout, [`low:${o.level}`, "rise:0", ...o.tags]);
      walk.description = o.description;
      const one = addPath(world, span.a, walk, o.label, "5 ft.");
      const two = addPath(world, walk, span.b, o.label, `${span.gap * 5} ft.`);
      if (!one || !two || !doorBetween(span.a, walk, one) || !doorBetween(walk, span.b, two)) {
        // (no door to be had at one end: taken back, and any door it did make)
        for (const room of [span.a, span.b]) if (room.layout) room.layout.assets = room.layout.assets.filter((x) => x.to !== walk.id);
        delete world.areas[walk.id];
        world.paths = world.paths.filter((p) => p !== one && p !== two);
        continue;
      }
      if (joins) joined.set(ga, gb);
      spanned++;
    }
  };
  const huts = members.filter((b) => canopyOf(world, b.id)).flatMap((b) => roomsOf(b).filter((a) => !formOf(a) && (a.layout!.level ?? 0) === 0).map((room) => ({ roof: room, building: b })));
  across(huts, { level: 0, name: ROPE_BRIDGE, label: ROPE_BRIDGE, tags: ["canopy"], description: "A bridge of planks slung between the trees, with a rope rail." });
  const sealed = (b: Area) => { const t = trailOf(world, b.id); return t.some((a) => a.type === "station") || HOSTILE_AIR.includes(t.find((a) => a.kind === "planet")?.type ?? ""); };
  for (const level of [1, 2, 3]) {
    const uppers = members.filter(sealed).flatMap((b) => roomsOf(b).filter((a) => !formOf(a) && (a.layout!.level ?? 0) === level && !a.layout!.roof && !holdsShips(a)).map((room) => ({ roof: room, building: b })));
    across(uppers, { level, name: SKYBRIDGE, label: SKYBRIDGE, tags: ["tube", "skybridge"], description: "A covered walkway between the buildings, a tube of glass on ribs, kept in air.", tube: true });
  }

  // The roofs are furnished (vents, tanks, crates for cover) and given their sentries
  for (const { roof, building } of roofs) {
    const template = BUILDINGS[building.type];
    const hostile = !!template?.hostile && (template.hostile !== "faction" || (building.faction ?? world.antagonist) === world.antagonist);
    const posted = hostile || /^(palace|garrison|command post|operations center|spaceport|city gate|town gate)$/.test(building.type);
    roof.danger = hostile ? Math.max(1, building.danger - 1) : 0;
    furnishRoom(roof, r, building.type);
    if (posted) {
      roof.tags.push("code:g");
      populateRoom(ctx, roof);
    }
    placeContents(roof, r);
  }

  const grounds = siteGrounds(ctx, district, members, everyRoom(), width, height, edge, boxes, ways);
  // (2026-11-12, Stalberg's constraint solving; dice of their own, so the rest of the world is made as it was)
  let lookTry = 0;
  const { looks, seams } = looksWithReport(members.filter((b) => boxes[b.id]).map((b) => ({ id: b.id, box: boxes[b.id], grand: /^(palace|estates|manor house|temple|archive|arena)$/.test(b.type) })), () => createRandom(hashOf(`${district.id}|looks|${lookTry++}`)));
  const plan: DistrictPlan = { id: district.id, name: district.name, theme: district.theme, width, height, boxes, ways, looks, ...(seams.length ? { seams } : {}), ...(grounds ? { grounds } : {}), ...(lieAt ? { levels } : {}) };
  // Every room of a building stands at its level; and no window is left with the ground outside it over its sill
  if (lieAt) {
    for (const b of members) for (const room of roomsOf(b)) { if (levels[b.id]) room.layout!.base = levels[b.id]; else delete room.layout!.base; }
    const spec = districtGroundSpec(world, district, plan);
    const g = spec ? districtGround(spec) : null;
    if (g) {
      for (const b of members) for (const room of roomsOf(b)) {
        const l = room.layout!;
        if ((l.level ?? 0) < 0) continue;
        const floor = (l.base ?? 0) + (l.level ?? 0) * ARCH_LEVEL + (l.aloft ?? 0);
        l.assets = l.assets.filter((a) => {
          if (a.kind !== "window" || !a.side) return true;
          const o = outsideAsset(l, a);
          // (at the wall's face and a square out from it)
          const ground = Math.max(g.at(o.x + 0.5, o.y + 0.5), g.at((o.x + l.x + a.x) / 2 + 0.5, (o.y + l.y + a.y) / 2 + 0.5));
          return ground <= floor + WINDOW_SILL;
        });
      }
    }
  }
  world.districtPlans = { ...(world.districtPlans ?? {}), [district.id]: plan };
  return plan;
}

// ---------------------------------------------------------------------------------------------
// Site grounds (house rule; the books give no city). The open ground of a site is laid out when its
// district is planned. A palace stands in grounds: a curtain wall three squares in from the edge of the
// map with a gate in its west wall and one in its south wall, and gardens on every stretch of ground
// inside it that the buildings leave free. A market has stalls in the open: along its avenues and
// before its buildings, each with a stallholder who sells their own line of goods in the market's
// hours (OPENING) and packs up at closing time.
// ---------------------------------------------------------------------------------------------

const STALL_W = 3;
const STALL_H = 2;
const STALL_TRADES = ["general", "arms", "tech", "medical", "outfit", "leisure", "general", "tech"];
const STALL_MAX = { city: 12, town: 8 } as Record<string, number>;

function siteGrounds(ctx: Context, district: District, members: Area[], rooms: Area[], width: number, height: number, edge: number, boxes: DistrictPlan["boxes"], ways: DistrictPlan["ways"]): SiteGrounds | undefined {
  const { world } = ctx;
  const r = createRandom(Math.floor(unitOf(`${district.id}|grounds`) * 1e9));
  const grounds: SiteGrounds = {};
  const boxList = Object.values(boxes);
  const inBox = (x: number, y: number, pad = 0) => boxList.some((b) => x >= b.x - pad && x < b.x + b.width + pad && y >= b.y - pad && y < b.y + b.height + pad);
  // The squares in front of every way out of a building (kept clear)
  const doors: { x: number; y: number }[] = [];
  for (const room of rooms) {
    const l = room.layout!;
    for (const a of l.assets) if (a.side && a.kind === "exit") doors.push({ x: l.x + a.x + (a.side === "e" ? 1 : a.side === "w" ? -1 : 0), y: l.y + a.y + (a.side === "s" ? 1 : a.side === "n" ? -1 : 0) });
  }
  const nearDoor = (x: number, y: number, reach: number) => doors.some((d) => Math.abs(d.x - x) <= reach && Math.abs(d.y - y) <= reach);

  const palace = members.find((b) => b.type === "palace");
  if (palace) {
    const gap = 3;
    const wall = { x: gap, y: gap, width: width - 2 * gap, height: height - 2 * gap, gates: [] as { side: Side; at: number; width: number }[] };
    wall.gates.push({ side: "w", at: Math.floor(wall.height / 2) - 2, width: 4 }, { side: "s", at: Math.floor(wall.width / 2) - 2, width: 4 });
    grounds.wall = wall;
    // The lanes from the gates stay lawn and gravel, with nothing planted
    const lanes = [
      { x: wall.x, y: wall.y + wall.gates[0].at, width: edge, height: 4 },
      { x: wall.x + wall.gates[1].at, y: wall.y + wall.height - edge, width: 4, height: edge },
    ];
    const inLane = (x: number, y: number) => lanes.some((q) => x >= q.x && x < q.x + q.width && y >= q.y && y < q.y + q.height);
    // Gardens: 2x2 cells of free ground inside the wall, joined into the largest rectangles
    const cs = 2;
    const ox = wall.x + 1;
    const oy = wall.y + 1;
    const cols = Math.floor((wall.width - 2) / cs);
    const rowsN = Math.floor((wall.height - 2) / cs);
    const free = (c: number, q: number) => {
      for (let j = 0; j < cs; j++) for (let i = 0; i < cs; i++) {
        const [x, y] = [ox + c * cs + i, oy + q * cs + j];
        if (inBox(x, y, 1) || inLane(x, y) || nearDoor(x, y, 2)) return false;
      }
      return true;
    };
    const seen = new Set<string>();
    const gardens: NonNullable<SiteGrounds["gardens"]> = [];
    for (let q = 0; q < rowsN; q++) {
      for (let c = 0; c < cols; c++) {
        if (seen.has(`${c},${q}`) || !free(c, q)) continue;
        let w = 1;
        while (c + w < cols && !seen.has(`${c + w},${q}`) && free(c + w, q)) w++;
        let h = 1;
        while (q + h < rowsN && Array.from({ length: w }, (_, i) => c + i).every((cc) => !seen.has(`${cc},${q + h}`) && free(cc, q + h))) h++;
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) seen.add(`${c + i},${q + j}`);
        if (w * h >= 4) gardens.push({ x: ox + c * cs, y: oy + q * cs, width: w * cs, height: h * cs });
      }
    }
    grounds.gardens = gardens;
  }

  const market = members.find((b) => b.type === "market");
  if (market) {
    const taken = (x: number, y: number) => x < 2 || y < 2 || x >= width - 2 || y >= height - 2 || inBox(x, y) || nearDoor(x, y, 2);
    const placed: NonNullable<SiteGrounds["stalls"]> = [];
    const fits = (x: number, y: number) => {
      for (let j = -1; j <= STALL_H; j++) for (let i = -1; i <= STALL_W; i++) {
        const inside = i >= 0 && i < STALL_W && j >= 0 && j < STALL_H;
        if (inside ? taken(x + i, y + j) : placed.some((q) => x + i >= q.x && x + i < q.x + q.w && y + j >= q.y && y + j < q.y + q.h)) return false;
      }
      return true;
    };
    const spots: { x: number; y: number }[] = [];
    // Along the avenues, a line of stalls on either side of a lane two squares wide
    for (const w of ways.filter((a) => a.kind === "avenue" && a.width >= 8)) {
      for (let x = w.x + 1; x + STALL_W <= w.x + w.width; x += STALL_W + 2) spots.push({ x, y: w.y }, { x, y: w.y + w.height - STALL_H });
    }
    // Before the buildings, on the ground south and north of them
    const bottom = Math.max(...boxList.map((b) => b.y + b.height));
    for (let x = edge; x + STALL_W < width - 2; x += STALL_W + 2) spots.push({ x, y: bottom + 1 }, { x, y: 2 });
    const lawless = lawAt(world, market.id) === 0;
    const speciesNames = (ancestor(world, market.id, "planet")?.tags ?? []).filter((t) => t.startsWith("species:")).map((t) => t.slice(8));
    const chosen = r.shuffle(spots);
    const hours = OPENING[market.type] ?? [8, 20];
    for (const spot of chosen) {
      if (placed.length >= (STALL_MAX[ancestor(world, market.id, "settlement")?.type ?? "town"] ?? 8)) break;
      if (!fits(spot.x, spot.y)) continue;
      const n = placed.length;
      const trade = lawless && n === 0 ? "black" : STALL_TRADES[n % STALL_TRADES.length];
      const id = `${district.id}#s${n + 1}`;
      placed.push({ id, x: spot.x, y: spot.y, w: STALL_W, h: STALL_H, trade });
      const keeper = person(ctx, "stallholder", r.chance(0.5) ? "friendly" : "neutral", speciesNames);
      keeper.trade = trade;
      keeper.stall = id;
      keeper.routine = { home: ancestor(world, market.id, "settlement")?.id ?? market.id, stops: [{ at: market.id, from: hours[0] + 0.25, to: hours[1] - 0.25 }] };
      market.occupants.push(keeper);
    }
    if (placed.length) grounds.stalls = placed;
  }
  return grounds.wall || grounds.gardens || grounds.stalls ? grounds : undefined;
}

// Every way out of a building (an exit set in a ground-floor wall) is made to open on the street:
// a way that opens on a pocket, or under an upper floor that overhangs it, is moved to another
// wall of its room; failing that it is taken out if its building has another that works, or moved
// to another ground-floor room of the building. Returns how many were moved and how many could not be.
function fixStreetWays(rooms: () => Area[], reach: (x: number, y: number) => boolean): { moved: number; unresolved: number } {
  const out = { moved: 0, unresolved: 0 };
  const touched = new Set<Area>();
  const beyondOf = (l: RoomLayout, a: RoomAsset) => ({ x: l.x + a.x + (a.side === "e" ? 1 : a.side === "w" ? -1 : 0), y: l.y + a.y + (a.side === "s" ? 1 : a.side === "n" ? -1 : 0) });
  const ground = (o: Area) => (o.layout!.level ?? 0) <= 0 && !openAir(o);
  const works = (o: Area) => o.layout!.assets.some((a) => a.kind === "exit" && a.side && reach(beyondOf(o.layout!, a).x, beyondOf(o.layout!, a).y));
  for (const room of rooms()) {
    const l = room.layout!;
    if (!ground(room)) continue;
    for (const way of l.assets.filter((a) => a.kind === "exit" && a.side)) {
      const o = beyondOf(l, way);
      if (reach(o.x, o.y)) continue;
      // Another wall square of the same room (any side) that opens on the street, with this way set aside
      const saved = l.assets;
      l.assets = saved.filter((a) => a !== way);
      let moved = false;
      for (const side of ["s", "n", "e", "w"] as Side[]) {
        const at = wayOutSquare(rooms(), room, side, reach);
        if (at === undefined) continue;
        Object.assign(way, wallSquare(l, side, at), { side });
        moved = true;
        break;
      }
      l.assets = saved;
      if (moved) {
        out.moved++;
        touched.add(room);
        continue;
      }
      const others = rooms().filter((x) => x !== room && x.parentId === room.parentId && ground(x));
      if (way.name === "Side entrance" || others.some(works)) {
        // A dead way, and the building has another that opens on the street: it is taken out
        l.assets = saved.filter((a) => a !== way);
        if (!l.assets.some((a) => a.kind === "exit")) room.gateway = false;
        out.moved++;
        touched.add(room);
        continue;
      }
      // The only way in: moved to another ground-floor room that has a wall on the street
      const host = others.find((x) => (["s", "n", "e", "w"] as Side[]).some((side) => wayOutSquare(rooms(), x, side, reach) !== undefined));
      const side = host && (["s", "n", "e", "w"] as Side[]).find((sd) => wayOutSquare(rooms(), host, sd, reach) !== undefined);
      if (host && side) {
        const hl = host.layout!;
        hl.assets.push({ ...way, id: `${host.id}-${hl.assets.length + 1}`, ...wallSquare(hl, side, wayOutSquare(rooms(), host, side, reach)!), side });
        host.gateway = true;
        l.assets = saved.filter((a) => a !== way);
        if (!l.assets.some((a) => a.kind === "exit")) room.gateway = false;
        out.moved++;
        touched.add(room);
        touched.add(host);
      } else out.unresolved++;
    }
  }
  // Whoever stands by a way that moved goes with it
  for (const room of touched) placeContents(room);
  return out;
}

// Mends the ways in and out of the planned districts of a world (mutates it): ways are kept
// clear of anything that blocks, so that every door, side entrance, secret way and stair of a room
// can be walked to; and a way out of a building that opens on a pocket between buildings, or on
// nothing, is moved to a wall of its room that opens on the street (a side entrance with no such wall
// is taken out). Returns how many rooms were mended, ways moved and ways that could not be.
export function repairAccess(world: World, random: Random = createRandom(world.seed + 9)): { mended: number; moved: number; unresolved: number } {
  const out = { mended: 0, moved: 0, unresolved: 0 };
  for (const plan of Object.values(world.districtPlans ?? {})) {
    const members = Object.keys(plan.boxes).map((id) => world.areas[id]).filter((b): b is Area => !!b);
    const roomsOf = () => members.flatMap((b) => childrenOf(world, b.id).filter((a) => a.kind === "room" && a.layout));
    // Nothing stands on a way, and every way can be walked to
    for (const room of roomsOf()) {
      const l = room.layout!;
      const standsOn = l.assets.some((w) => w.side && blockedAt(l, w.x, w.y));
      if (standsOn || floorFaults({ ...l, assets: l.assets.filter((a) => a.kind !== "npc" && a.kind !== "loot" && a.kind !== "ship") })) {
        repairFloor(room, random);
        out.mended++;
      }
    }
    // A way out that opens on the street
    const moved = fixStreetWays(roomsOf, streetGround(roomsOf(), plan.width, plan.height));
    out.moved += moved.moved;
    out.unresolved += moved.unresolved;
  }
  return out;
}

// The districts of a settlement, planned (nothing for wild sites)
export function planDistricts(ctx: Context, settlementId: string) {
  for (const district of districtsOf(ctx.world, settlementId)) planDistrict(ctx, district);
}

// ---------------------------------------------------------------------------------------------
// A fight in the street of a district. The ground is the district's own, with the buildings as
// blocks of a height (a shot cannot pass through one, and the party cannot walk into one); the
// roofs and the catwalks are raised floors, with their cover; a ladder joins the street to a roof.
// Coordinates are the district's grid, as the rooms' places on it are.
// ---------------------------------------------------------------------------------------------

export interface DistrictArena {
  district: string;
  width: number;
  height: number;
  assets: RoomAsset[];
  platforms: { z: number; x: number; y: number; width: number; height: number }[];
  links: { from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number } }[];
}

export function districtArena(world: World, districtId: string): DistrictArena | undefined {
  const plan = world.districtPlans?.[districtId];
  if (!plan) return undefined;
  const rooms = Object.keys(plan.boxes).flatMap((id) => childrenOf(world, id)).filter((a) => a.kind === "room" && a.layout);
  const assets: RoomAsset[] = [];
  const platforms: DistrictArena["platforms"] = [];
  const links: DistrictArena["links"] = [];
  for (const room of rooms) {
    const l = room.layout!;
    const level = l.level ?? 0;
    if (!openAir(room)) {
      if (level < 0) continue;
      // The block a building makes: as high as its room's roof
      assets.push({ id: `block-${room.id}`, kind: "furniture", name: world.areas[room.parentId ?? ""]?.name ?? "Building", x: l.x, y: l.y, w: l.width, h: l.height, blocks: true, height: level + 1 + (l.climb?.levels ?? 0) + (l.tall ? 1 : 0) });
      continue;
    }
    platforms.push({ z: level, x: l.x, y: l.y, width: l.width, height: l.height });
    for (const a of l.assets) {
      if (a.kind === "furniture" && !a.side) assets.push({ ...a, id: `${room.id}-${a.id}`, x: l.x + a.x, y: l.y + a.y, z: level });
      // The ladder from the street to a roof
      if (a.kind === "exit" && a.side && formOf(room) === "roof") {
        const foot = { x: l.x + a.x + (a.side === "e" ? 1 : a.side === "w" ? -1 : 0), y: l.y + a.y + (a.side === "s" ? 1 : a.side === "n" ? -1 : 0), z: 0 };
        links.push({ from: foot, to: { x: l.x + a.x, y: l.y + a.y, z: level } });
      }
    }
  }
  // A little cover on the street before each way in: a pair of crates a few squares out
  for (const id of Object.keys(plan.boxes)) {
    const front = districtFront(world, id);
    if (!front) continue;
    for (const [i, side] of [-2, 2].entries()) {
      const x = front.x + front.outward.x * 3 + Math.abs(front.outward.y) * side;
      const y = front.y + front.outward.y * 3 + Math.abs(front.outward.x) * side;
      const inside = assets.some((a) => a.height && x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h);
      if (!inside && x >= 0 && y >= 0 && x < plan.width && y < plan.height) assets.push({ id: `crate-${id}-${i}`, kind: "furniture", name: "Crate stack", x, y, w: 1, h: 1, blocks: true, cover: true });
    }
  }
  // The curtain wall of a palace (its gates left open) and the stalls of a market
  const wall = plan.grounds?.wall;
  if (wall) {
    for (const side of ["n", "s", "w", "e"] as Side[]) {
      const length = side === "n" || side === "s" ? wall.width : wall.height;
      const gates = wall.gates.filter((g) => g.side === side).sort((p, q) => p.at - q.at);
      let from = 0;
      for (const run of [...gates.map((g) => [g.at, g.at + g.width] as const), [length, length] as const]) {
        if (run[0] > from) {
          const len = run[0] - from;
          const [x, y, w, h] = side === "n" ? [wall.x + from, wall.y, len, 1] : side === "s" ? [wall.x + from, wall.y + wall.height - 1, len, 1] : side === "w" ? [wall.x, wall.y + from, 1, len] : [wall.x + wall.width - 1, wall.y + from, 1, len];
          assets.push({ id: `wall-${side}-${from}`, kind: "furniture", name: "Curtain wall", x, y, w, h, blocks: true, height: 2 });
        }
        from = run[1];
      }
    }
  }
  for (const stall of plan.grounds?.stalls ?? []) assets.push({ id: stall.id, kind: "furniture", name: "Market stall", x: stall.x, y: stall.y, w: stall.w, h: stall.h, blocks: true, cover: true });
  return { district: districtId, width: plan.width, height: plan.height, assets, platforms, links };
}

// ---------------------------------------------------------------------------------------------
// Moving things with the Force (2026-10-18). What a power can move and how far is read from its
// text (rules.ts powerMotion). HOUSE RULES, since the books give furniture no size or weight: a
// piece's size is judged from its footprint and what it is, by the object sizes of the Dungeon
// Master's Guide (a chest is Small, a barrel Medium, a cart Large, anything over two squares
// Huge), its weight from its size (Small 40 lb, Medium 150, Large 600, Huge 3,000, Gargantuan
// 12,000; stone four times as much), and what is built in (counters, booths, consoles, tanks,
// pillars, cells, seats on a ship's deck) cannot be moved at all. A moved piece goes a square at
// a time and stops before a wall, another piece or someone in the way (it strikes them), and
// never where it would cut the floor or block a way in or out (floorFaults).
// ---------------------------------------------------------------------------------------------

export interface Bulk { size: "Tiny" | "Small" | "Medium" | "Large" | "Huge" | "Gargantuan"; pounds: number; fixed?: boolean }
const BUILT_IN = /bar counter|bandstand|holding cell|reactor core|pipe run|\bdais\b|rock pillar|^pillar|awning post|loading crane|sensor mast|antenna mast|vent stack|water tank|security camera|camera pole|alarm panel|access panel|info kiosk|notice board|lifter droid dock|fuel pump|bacta tank|coolant tank|power coupling|holo-table|console|terminal|pilot's seat|co-pilot's seat|gunnery seat|command chair|boarding ramp|booth|altar|campfire|pit trap|workbench|cooling unit|bunk|stairs|sales counter|display shelf|goods shelf|curio shelf|droid parts shelf|herb rack|instrument rack|wares rack|display case|clothing rack|holo display|medical cabinet|statuette plinth|starship part|curtain wall|market stall/i;
const SMALL_PIECES = /footlocker|parts bin|cart|low table|stool/i;
const STONE = /sarcophagus|broken pillar|boulder|rubble/i;
const POUNDS: Record<Bulk["size"], number> = { Tiny: 5, Small: 40, Medium: 150, Large: 600, Huge: 3000, Gargantuan: 12000 };

export function bulkOf(asset: Pick<RoomAsset, "name" | "w" | "h" | "kind">): Bulk {
  if (asset.kind !== "furniture" || BUILT_IN.test(asset.name)) return { size: "Huge", pounds: Infinity, fixed: true };
  const squares = asset.w * asset.h;
  const size: Bulk["size"] = squares >= 9 ? "Gargantuan" : squares > 4 || Math.max(asset.w, asset.h) >= 3 ? "Huge" : squares >= 2 ? "Large" : SMALL_PIECES.test(asset.name) ? "Small" : "Medium";
  return { size, pounds: POUNDS[size] * (STONE.test(asset.name) ? 4 : 1) };
}

// What breaks (2026-11-16, batch G; the user: "relevant destructible furniture assets"). HOUSE RULES, since the books give furniture no hit points:
// a loose piece of wood, plastoid or thin metal (a crate, a table, a locker, a lamp ...) has the hit points the Dungeon Master's Guide gives an
// object of its size, at their average (fragile: glass, jars, lamps, screens; resilient: the rest), and is gone when they run out; a fuel drum
// bursts into flame (3d6 fire within 10 feet, the ground burning a minute). Stone, built-in pieces and what is Huge or bigger do not break.
const BREAKS = /crate|pallet|parts bin|footlocker|locker|cabinet|table|bench|desk|couch|cushions|shelving|rack|cart|stand|lamp|jar|dispenser|produce bin|privacy screen|tire stack|barricade|fuel drum|brazier|banner|bed\b|stool|chair|cloth bolts|trough/i;
const FRAGILE = /jar|lamp|privacy screen|banner|cushions|cloth bolts|dispenser/i;
const OBJECT_HP: Record<Bulk["size"], [number, number]> = { Tiny: [2, 5], Small: [3, 10], Medium: [4, 18], Large: [5, 27], Huge: [0, 0], Gargantuan: [0, 0] };
export function breakOf(asset: Pick<RoomAsset, "name" | "w" | "h" | "kind">): { hp: number; burst?: { radius: number; dice: string; type: string; fire: boolean } } | undefined {
  const bulk = bulkOf(asset);
  if (bulk.fixed || STONE.test(asset.name) || !BREAKS.test(asset.name)) return undefined;
  const hp = OBJECT_HP[bulk.size][FRAGILE.test(asset.name) ? 0 : 1];
  if (!hp) return undefined;
  return { hp, ...(/fuel drum/i.test(asset.name) ? { burst: { radius: 10, dice: "3d6", type: "fire", fire: true } } : {}) };
}

// The ground something is shoved over: a room's plan, or a fight's (with its raised floors)
export interface ShoveGround {
  width: number;
  height: number;
  assets: RoomAsset[];
  platforms?: { z: number; x: number; y: number; width: number; height: number }[];
  // A district's streets have no plan of a room to keep walkable
  open?: boolean;
}
export interface ShoveResult {
  x: number;
  y: number;
  z: number;
  // Squares moved
  squares: number;
  // What it came up against at the end, if anything
  struck?: { what: "wall" | "object" | "creature"; id?: string; name?: string; x: number; y: number };
  // It stopped short so as not to block the way
  blocked?: boolean;
  // It went over an edge and dropped this many levels
  fell?: number;
}

// Shoves a piece up to `squares` squares along a direction (a step of a square at a time along
// the line, a diagonal step counting as one), stopping before what is in the way. `creatureAt`
// says who stands on a square (they are struck); `soft` squares stop it without a strike (the
// caster, when a thing is pulled to them).
export function shoveAsset(ground: ShoveGround, assetId: string, dir: { x: number; y: number }, squares: number, opts: { creatureAt?: (x: number, y: number, z: number) => { id: string; name: string } | undefined; soft?: (x: number, y: number) => boolean } = {}): ShoveResult {
  const piece = ground.assets.find((a) => a.id === assetId);
  if (!piece) return { x: 0, y: 0, z: 0, squares: 0 };
  const z0 = piece.z ?? 0;
  const result: ShoveResult = { x: piece.x, y: piece.y, z: z0, squares: 0 };
  const most = Math.max(Math.abs(dir.x), Math.abs(dir.y));
  if (!most || squares <= 0) return result;
  const [ux, uy] = [dir.x / most, dir.y / most];
  const others = ground.assets.filter((a) => a.id !== assetId && !a.side && a.kind !== "npc" && a.name !== "Loose flagstone" && a.name !== "Pit trap");
  const onFloor = (x: number, y: number, z: number) => (z === 0 ? x >= 0 && y >= 0 && x < ground.width && y < ground.height : (ground.platforms ?? []).some((p) => p.z === z && x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height));
  const cells = (x: number, y: number) => Array.from({ length: piece.w * piece.h }, (_, i) => [x + (i % piece.w), y + Math.floor(i / piece.w)] as [number, number]);
  // What stops the piece at a place: a wall (off its floor), another piece, someone standing there
  const obstacle = (x: number, y: number, z: number): ShoveResult["struck"] | "soft" | undefined => {
    for (const [cx, cy] of cells(x, y)) {
      if (z === 0 && !onFloor(cx, cy, 0)) return { what: "wall", x: cx, y: cy };
      const other = others.find((a) => (a.z ?? 0) === z && a.x <= cx && cx < a.x + a.w && a.y <= cy && cy < a.y + a.h);
      if (other) return { what: "object", id: other.id, name: other.name, x: cx, y: cy };
      if (opts.soft?.(cx, cy)) return "soft";
      const who = opts.creatureAt?.(cx, cy, z);
      if (who) return { what: "creature", id: who.id, name: who.name, x: cx, y: cy };
    }
    return undefined;
  };
  const faultsBefore = ground.open ? 0 : floorFaults(ground as RoomLayout);
  let [px, py, pz] = [piece.x, piece.y, z0];
  for (let i = 1; i <= squares; i++) {
    const [nx, ny] = [Math.round(piece.x + ux * i), Math.round(piece.y + uy * i)];
    if (nx === px && ny === py) continue;
    // A diagonal step cannot squeeze past a corner
    const corner = nx !== px && ny !== py ? obstacle(nx, py, pz) ?? obstacle(px, ny, pz) : undefined;
    const hit = corner ?? obstacle(nx, ny, pz);
    if (hit) {
      if (hit !== "soft") result.struck = hit;
      break;
    }
    // Off the edge of a raised floor: it drops to whatever is below and stops there
    let z = pz;
    if (pz > 0 && !cells(nx, ny).every(([cx, cy]) => onFloor(cx, cy, pz))) {
      const below = [...new Set((ground.platforms ?? []).map((p) => p.z))].filter((lz) => lz < pz).sort((a, b) => b - a);
      z = below.find((lz) => cells(nx, ny).every(([cx, cy]) => onFloor(cx, cy, lz))) ?? 0;
      const landing = obstacle(nx, ny, z);
      if (landing) {
        if (landing !== "soft") result.struck = landing;
        break;
      }
    }
    // Never where it would cut the floor or bar a way in or out
    if (!ground.open && z === 0) {
      const trial = { ...(ground as RoomLayout), assets: ground.assets.map((a) => (a.id === assetId ? { ...a, x: nx, y: ny } : a)) };
      if (floorFaults(trial) > faultsBefore) {
        result.blocked = true;
        break;
      }
    }
    [px, py] = [nx, ny];
    result.squares++;
    if (z !== pz) {
      result.fell = pz - z;
      pz = z;
      break;
    }
  }
  return { ...result, x: px, y: py, z: pz };
}

// A room with some of its pieces put down elsewhere (by the Force, by a fight)
export function moveRoomAssets(world: World, roomId: string, moves: Record<string, { x: number; y: number }>): World {
  const room = world.areas[roomId];
  if (!room?.layout || !Object.keys(moves).length) return world;
  const assets = room.layout.assets.map((a) => (moves[a.id] ? { ...a, x: moves[a.id].x, y: moves[a.id].y } : a));
  return { ...world, areas: { ...world.areas, [roomId]: { ...room, layout: { ...room.layout, assets } } } };
}

// The square before a building's main way in, on its district's grid, and which way it faces
export function districtFront(world: World, buildingId: string): { x: number; y: number; outward: { x: number; y: number } } | undefined {
  const rooms = childrenOf(world, buildingId).filter((a) => a.kind === "room" && a.layout);
  const root = rooms.find((a) => a.gateway && !formOf(a)) ?? rooms.find((a) => a.gateway) ?? rooms[0];
  const exit = root?.layout?.assets.find((a) => a.kind === "exit" && a.side);
  if (!root?.layout || !exit) return undefined;
  const outward = { x: exit.side === "w" ? -1 : exit.side === "e" ? 1 : 0, y: exit.side === "n" ? -1 : exit.side === "s" ? 1 : 0 };
  return { x: root.layout.x + exit.x + outward.x, y: root.layout.y + exit.y + outward.y, outward };
}
