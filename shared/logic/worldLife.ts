// A generated world brought to life: its buildings detailed and peopled, their floors, panes and patrols, routines and watchers, and worlds saved by an older version brought up to date.
import { addNodes } from "./shopsAndMaterials";
import { HIRE_ROLES, captivesOf, dealerTrade, placeVehicles } from "./partyGear";
import { addTraffic, outingVehicle } from "./trafficAndFlight";
import { GROUND_HANGARS, type Occupant, type Area, type World, type WorldCatalog, createRandom, type Random, REGION_DANGER, SETTLEMENTS, SITES, SITED, NAMED_PLACES, SPOTS, isSatellite, BUILDINGS, DOORS, doorsOf, lawAt, SHIP_WORDS, type Context, nextId, uniqueName, title, makeArea, indexOf, childrenOf, trailOf, ancestor, distance, addPath, type RoomLayout, type Stop, type Routine, type Visit } from "./worldModel";
import { person, withStats, locals, band } from "./statBlocks";
import { addPanels, floorFaults, findSpot, furnishRoom, repairFloor, placeContents, formOf, hashOf, unitOf } from "./roomLayout";
import { serviceDroid, populateRoom, guardTheGate, moreWindows, tagNumber, tagId, WILD_BUILDINGS, UNDERGROUND, HOSTILE_AIR, holdsShips, canopyOf, planBuilding, fitBuilding, hangarRange, MERCHANT_WARES, OPENING, WILD_SETTLEMENTS, districtsOf, districtAt, layoutsClash, openAir, planDistrict, repairAccess, planDistricts } from "./districts";
import { DAY, tripMinutes, exitsOf } from "./travel";

// How dangerous a hostile place is: easy near the start, harder on other worlds and in lawless space
function dangerOf(world: World, area: Area): number {
  const region = ancestor(world, area.id, "region");
  const startPlanet = world.startId ? ancestor(world, world.startId, "planet") : undefined;
  const planet = ancestor(world, area.id, "planet");
  const lawless = (REGION_DANGER[region?.type ?? ""] ?? 2) >= 2 ? 1 : 0;
  return Math.min(4, 1 + (startPlanet && planet && startPlanet.id !== planet.id ? 1 : 0) + lawless);
}

export function detailBuilding(ctx: Context, building: Area) {
  const { world, random: r } = ctx;
  const template = BUILDINGS[building.type];
  if (!template || childrenOf(world, building.id).length) return;
  const hostile = !!template.hostile && (template.hostile !== "faction" || (building.faction ?? world.antagonist) === world.antagonist);
  const base = hostile ? dangerOf(world, building) : 0;
  building.danger = base;
  const specs = template.rooms.map((spec, index) => {
    const [name, codeText = ""] = spec.split("|");
    const parts = codeText.split(" ").filter(Boolean);
    const opensOff = parts.find((c) => c.startsWith("@"));
    return { name, codes: parts.filter((c) => !c.startsWith("@")), from: opensOff ? Number(opensOff.slice(1)) : index - 1 };
  });
  const depth = (index: number): number => (index === 0 ? 0 : 1 + depth(specs[index].from));
  const rooms = specs.map(({ name, codes }, index) =>
    makeArea(ctx, "room", building.id, {
      name,
      type: name.toLowerCase(),
      // The entrance; an escape tunnel is a second way out
      gateway: index === 0 || /escape/i.test(name),
      tags: codes.map((c) => `code:${c}`),
      // Deeper rooms lie further from the entrance; rooms off the same room sit side by side
      position: { x: depth(index) * 4, y: 0, z: (index % 3) * 3 - 3 },
      // The way in is watched but lightly; the leader's room is the hardest fight in the building
      danger: !hostile ? 0 : index === 0 ? Math.max(1, base - 1) : Math.min(4, base + (codes.includes("b") ? 1 : 0)),
    }),
  );
  rooms.forEach((room, index) => {
    if (index === 0) return;
    const { codes } = specs[index];
    const from = rooms[specs[index].from];
    const feet = Math.max(10, Math.round(distance(from, room) * 5));
    const wild = doorsOf(building.type, "") === DOORS.wild;
    const label = codes.includes("H") ? (wild ? "Hidden crawlway" : "Hidden hatch") : codes.includes("K") ? (wild ? "Barricade" : "Locked blast door") : r.pick(doorsOf(building.type, world.areas[building.parentId!]?.type ?? ""));
    addPath(world, from, room, label, `${feet} ft.`, {
      ...(codes.includes("K") ? { locked: 10 + 5 * Math.min(3, Math.max(1, base)) } : {}),
      ...(codes.includes("H") ? { hidden: true } : {}),
    });
  });
  // An arena's spectator tiers, as many as the settlement has (see planArena), each with its crowd
  if (building.type === "arena") {
    const tiers = arenaTiers(world, building);
    building.tags = [...building.tags.filter((t) => !t.startsWith("tiers:")), `tiers:${tiers}`];
    for (let t = 1; t <= tiers; t++) rooms.push(makeArea(ctx, "room", building.id, { name: `Spectator tier ${t}`, type: "spectator tier", tags: ["code:A"], position: { x: 4, y: 0, z: t * 3 }, danger: 0 }));
  }
  // A second way round in larger buildings, never through a locked or hidden room
  const open = rooms.filter((_, index) => !specs[index]?.codes.some((c) => c === "K" || c === "H"));
  if (open.length >= 4 && building.type !== "arena" && r.chance(0.5)) addPath(world, open[1], open[open.length - 1], "Side passage", `${Math.max(10, Math.round(distance(open[1], open[open.length - 1]) * 5))} ft.`);
  rooms.forEach((room) => populateRoom(ctx, room));
  // The way down to the drains, if this building has one: a hidden hatch off its deepest ordinary ground room (see markDrains). It is made with ids of its own
  // (the building's, with a letter) and no dice of the world's, so that adding the drains moves nothing else: the ids and the dice of every other room, shop and
  // fight in the world stay as they were
  if (building.tags.includes("drain")) {
    // (a room on the ground that is not itself down, up, or a bay: a hatch off a detention block or a hangar would be joined to the drain by the floors' own ways)
    const surface = open.filter((room) => !UNDERGROUND.test(room.name) && !/roof|gallery|hangar|bay|dock|cell|holding|armory|upper/i.test(room.name));
    const host = surface[surface.length - 1] ?? open[0] ?? rooms[0];
    const join: Area = { id: `${building.id}x`, kind: "room", parentId: building.id, name: "Sewer junction", type: "sewer junction", description: "", tags: ["code:w", "code:H"], position: { x: host.position.x + 4, y: 0, z: host.position.z + 3 }, danger: 0, occupants: [], ships: [], loot: [], faction: building.faction };
    world.areas[join.id] = join;
    world.paths.push({ id: `${join.id}h`, from: host.id, to: join.id, kind: "door", label: "Hidden hatch", travel: "10 ft.", hidden: true });
  }
  placeVehicles(ctx, building);
  planBuilding(world, building.id);
  furnishLevels(ctx, building);
}

// Where a listed building stands in a city or a town (SPOTS, a little unevenly)
export function spotFor(r: Random, type: string) {
  const [x, z] = SPOTS[type] ?? [0, 0];
  return { x: Math.round((x + (r.next() - 0.5) * 0.8) * 10) / 10, y: 0, z: Math.round((z + (r.next() - 0.5) * 0.8) * 10) / 10 };
}

// The satellites of a site: buildings of the settlement that belong to a listed one (SITES), joined to it
// and to each other by service roads. They stand beside it in the settlement (their place is the
// anchor's) and are drawn only on its local map.
export function makeSatellites(ctx: Context, settlement: Area, anchor: Area, adopt: Area[] = []): Area[] {
  const { world, random: r } = ctx;
  const all = SITES[anchor.type] ?? [];
  const kinds = settlement.type === "town" ? all.slice(0, Math.ceil(all.length / 2)) : all;
  const seen = new Map<string, number>([[anchor.type, 1]]);
  // (buildings of the settlement that are already of a kind a site wants are taken into it)
  const have = [...adopt];
  const out = kinds.flatMap((type) => {
    const mine = have.findIndex((b) => b.type === type);
    if (mine >= 0) {
      const [b] = have.splice(mine, 1);
      b.tags = [...b.tags.filter((t) => !t.startsWith("site:")), `site:${anchor.id}`];
      seen.set(type, (seen.get(type) ?? 0) + 1);
      return [b];
    }
    const n = (seen.get(type) ?? 0) + 1;
    seen.set(type, n);
    const hostile = BUILDINGS[type]?.hostile;
    return [makeArea(ctx, "building", settlement.id, {
      name: uniqueName(ctx, () =>
        NAMED_PLACES.includes(type) ? `${title(type)} "${r.pick(SHIP_WORDS[0])} ${r.pick(SHIP_WORDS[1])}"` : `${settlement.name} ${title(type)}${n > 1 ? ` ${n}` : ""}`,
      ),
      type,
      faction: hostile === "criminal" ? "Local syndicate" : settlement.faction,
      position: { ...anchor.position },
      tags: [`site:${anchor.id}`, ...(hostile ? [`hostile:${hostile}`] : [])],
    })];
  });
  out.forEach((b, i) => {
    addPath(world, anchor, b, "Service road", `${r.int(20, 60)} m`);
    if (i > 0) addPath(world, out[i - 1], b, "Service road", `${r.int(20, 60)} m`);
  });
  return out;
}

// ---------------------------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------------------------

export function contextFor(world: World, catalog: WorldCatalog, seed: number): Context {
  return { world, random: createRandom(seed), catalog, names: new Set(Object.values(world.areas).map((a) => a.name)) };
}

// ---------------------------------------------------------------------------------------------
// Sites for worlds made before them (life 12). In each built city or town: what the old districts made (roofs,
// catwalks, second ways in, the plans) is taken down; the listed buildings are set out as SPOTS has them and the ones a
// city is missing are added (warehouses, tenements, the junkyard, estates); each gets the buildings of its site, and
// the cantina and the palace the rooms the new plans have (what is there stays as it is: caches, secret ways found,
// who is where); then the districts are planned again.
// ---------------------------------------------------------------------------------------------

// Rooms that were called something else
const ROOM_ALIASES: Record<string, string[]> = { "Mechanics hangar": ["Berth"], "Mass transit concourse": ["Concourse"], "Ticket kiosk": ["Ticket hall"] };

function roomSpecs(rooms: string[]) {
  return rooms.map((spec, index) => {
    const [name, codeText = ""] = spec.split("|");
    const parts = codeText.split(" ").filter(Boolean);
    const opensOff = parts.find((c) => c.startsWith("@"));
    return { name, codes: parts.filter((c) => !c.startsWith("@")), from: opensOff ? Number(opensOff.slice(1)) : index - 1 };
  });
}

// Adds the rooms of a building's plan that it lacks, joined as the plan has them; true if it added any
function addMissingRooms(ctx: Context, building: Area): boolean {
  const { world, random: r } = ctx;
  const template = BUILDINGS[building.type];
  if (!template) return false;
  const specs = roomSpecs(template.rooms);
  const have = childrenOf(world, building.id).filter((a) => a.kind === "room" && !formOf(a));
  const at: (Area | undefined)[] = [];
  const made: { room: Area; index: number }[] = [];
  specs.forEach((spec, index) => {
    const found = have.find((x) => x.name.toLowerCase() === spec.name.toLowerCase()) ?? have.find((x) => (ROOM_ALIASES[spec.name] ?? []).some((alias) => alias.toLowerCase() === x.name.toLowerCase()));
    if (found) {
      if (found.name !== spec.name) Object.assign(found, { name: spec.name, type: spec.name.toLowerCase() });
      at[index] = found;
      return;
    }
    const room = makeArea(ctx, "room", building.id, { name: spec.name, type: spec.name.toLowerCase(), tags: spec.codes.map((c) => `code:${c}`), danger: 0 });
    at[index] = room;
    made.push({ room, index });
  });
  for (const { room, index } of made) {
    const from = at[specs[index].from] ?? at[0];
    if (!from || from === room) continue;
    const { codes } = specs[index];
    addPath(world, from, room, codes.includes("K") ? "Locked blast door" : r.pick(DOORS.built), "10 ft.", { ...(codes.includes("K") ? { locked: 10 + 5 } : {}) });
    populateRoom(ctx, room);
  }
  if (!made.length) return false;
  const found = new Set(childrenOf(world, building.id).filter((room) => room.secretEntry?.found).map((room) => room.id));
  planBuilding(world, building.id);
  for (const room of childrenOf(world, building.id)) if (room.secretEntry && found.has(room.id)) room.secretEntry.found = true;
  return true;
}

function migrateSites(ctx: Context) {
  const { world, random: r } = ctx;
  for (const settlement of Object.values(world.areas).filter((a) => a.kind === "settlement" && SITED.includes(a.type))) {
    const listed = () => childrenOf(world, settlement.id).filter((b) => b.kind === "building" && b.type !== "starship");
    if (!listed().length || listed().some(isSatellite)) continue;
    // What the old districts made comes down
    const gone = new Set<string>();
    for (const b of listed()) {
      for (const room of childrenOf(world, b.id).filter((x) => x.kind === "room")) {
        if ((formOf(room) === "roof" && room.name === "Roof") || (formOf(room) === "walkway" && /^Catwalk to /.test(room.name))) {
          gone.add(room.id);
          delete world.areas[room.id];
          continue;
        }
        const exits = room.layout?.assets.filter((a) => a.name === "Side entrance") ?? [];
        if (exits.length && room.layout) {
          room.layout.assets = room.layout.assets.filter((a) => a.name !== "Side entrance");
          if (!room.layout.assets.some((a) => a.kind === "exit")) room.gateway = false;
        }
      }
    }
    world.paths = world.paths.filter((p) => !gone.has(p.from) && !gone.has(p.to));
    if (world.districtPlans) for (const id of Object.keys(world.districtPlans)) if (id.startsWith(`${settlement.id}/`)) delete world.districtPlans[id];
    // The listed buildings a city is missing
    const template = SETTLEMENTS[settlement.type];
    const palace = listed().some((b) => b.type === "palace");
    const wanted = (settlement.type === "city" ? ["warehouse", "tenements", "junkyard", ...(palace ? ["estates"] : [])] : []).filter((t) => !listed().some((b) => b.type === t));
    const strangers = listed();
    for (const type of wanted) {
      const b = makeArea(ctx, "building", settlement.id, {
        name: uniqueName(ctx, () => (NAMED_PLACES.includes(type) ? `${title(type)} "${r.pick(SHIP_WORDS[0])} ${r.pick(SHIP_WORDS[1])}"` : `${settlement.name} ${title(type)}`)),
        type, faction: settlement.faction, position: spotFor(r, type), tags: [],
      });
      const near = strangers.filter((o) => !isSatellite(o)).sort((p, q) => distance(p, b) - distance(q, b))[0];
      if (near) addPath(world, near, b, r.pick(template.street), `${Math.max(20, Math.round(distance(near, b) * 40))} m`);
    }
    // Set out as the plan has them, the streets between them as long as they are now
    const anchors = () => listed().filter((b) => !isSatellite(b));
    for (const b of anchors()) if (SPOTS[b.type]) b.position = spotFor(r, b.type);
    for (const p of world.paths) {
      const [a, b] = [world.areas[p.from], world.areas[p.to]];
      if (a?.parentId === settlement.id && b?.parentId === settlement.id) p.travel = `${Math.max(20, Math.round(distance(a, b) * 40))} m`;
    }
    // Their sites (a transit hub or a shipyard of the settlement belongs to the port now)
    const loose = listed().filter((b) => ["transit hub", "shipyard"].includes(b.type));
    const placed = anchors().flatMap((anchor) => makeSatellites(ctx, settlement, anchor, anchor.type === "spaceport" || anchor.type === "landing field" ? loose : []));
    // The buildings new to the settlement are built; those that stand get the rooms the new plans have
    for (const b of placed) detailBuilding(ctx, b);
    for (const b of anchors().concat(placed)) {
      if (!placed.includes(b)) addMissingRooms(ctx, b);
      // The dignitary of a palace (the audience chamber had none)
      if (b.type === "palace") {
        const hall = childrenOf(world, b.id).find((x) => /^audience chamber$/i.test(x.name));
        if (hall && !hall.occupants.some((o) => o.role === "dignitary")) {
          const species = (ancestor(world, b.id, "planet")?.tags ?? []).filter((t) => t.startsWith("species:")).map((t) => t.slice(8));
          hall.occupants.push(person(ctx, "dignitary", "neutral", species));
          if (hall.layout) placeContents(hall);
        }
      }
    }
    planDistricts(ctx, settlement.id);
    linkTransit(ctx, settlement);
    settleRoutines(world, settlement, r);
  }
}

// Brings a world made before the people in it were given lives up to date: civilians that were
// one crowd become people one by one, cantinas get their stage, band and service droid, and a
// hostile building's way in has a second sentry. Worlds made since are left as they are.
export const LIFE = 22;
export function livenWorld(world: World, catalog: WorldCatalog): World {
  const next: World = JSON.parse(JSON.stringify(world));
  if ((next.life ?? 0) >= LIFE) return next;
  const ctx = contextFor(next, catalog, next.seed + next.counter + 4441);
  // Floors (life 4): buildings made as one flat storey get their cellars, upper floors, stairwells
  // and hangars on the top floor, and are planned again with furniture kept clear of corner-to-
  // corner gaps. Secret ways the party has found stay found.
  if ((next.life ?? 0) < 4) {
    for (const building of Object.values(next.areas).filter((a) => a.kind === "building" && childrenOf(next, a.id).some((room) => room.layout))) {
      const found = new Set(childrenOf(next, building.id).filter((room) => room.secretEntry?.found).map((room) => room.id));
      planBuilding(next, building.id);
      for (const room of childrenOf(next, building.id)) if (room.secretEntry && found.has(room.id)) room.secretEntry.found = true;
    }
  }
  for (const room of Object.values(next.areas)) {
    if (room.kind !== "room") continue;
    const building = next.areas[room.parentId ?? ""];
    const speciesNames = (ancestor(next, room.id, "planet")?.tags ?? []).filter((t) => t.startsWith("species:")).map((t) => t.slice(8));
    let changed = false;
    // Furniture left corner to corner (life 4): moved apart so every square can be walked to
    if ((next.life ?? 0) < 4 && room.layout && floorFaults({ ...room.layout, assets: room.layout.assets.filter((a) => a.kind !== "npc" && a.kind !== "loot" && a.kind !== "ship") })) {
      repairFloor(room, ctx.random);
    }
    const crowds = (next.life ?? 0) < 1 ? room.occupants.filter((o) => o.role === "civilians" && !o.statBlock) : [];
    if (crowds.length) {
      room.occupants = room.occupants.flatMap((o) => (crowds.includes(o) ? locals(ctx, room, speciesNames, Math.min(6, o.count)) : [o]));
      changed = true;
    }
    if ((next.life ?? 0) < 1 && /^(main bar|cantina)$/i.test(room.name) && ["cantina", "promenade"].includes(building?.type) && !room.occupants.some((o) => o.role === "musician")) {
      room.occupants.push(...band(ctx, speciesNames), ...(ctx.random.chance(0.7) ? serviceDroid(ctx) : []));
      const layout = room.layout;
      if (layout && !layout.assets.some((a) => a.name === "Bandstand")) {
        layout.assets = layout.assets.filter((a) => a.kind !== "npc" && a.kind !== "loot" && a.kind !== "ship");
        const spot = findSpot(layout, ctx.random, "corner", 3, 2) ?? findSpot(layout, ctx.random, "corner", 2, 2) ?? findSpot(layout, ctx.random, "wall", 2, 1);
        if (spot) layout.assets.push({ id: `${room.id}-stage`, kind: "furniture", name: "Bandstand", ...spot });
      }
      changed = true;
    }
    const template = BUILDINGS[building?.type ?? ""];
    const hostile = !!template?.hostile && (template.hostile !== "faction" || (building.faction ?? next.antagonist) === next.antagonist);
    if (room.gateway && hostile && guardTheGate(room)) changed = true;
    // Trade (life 2): merchants get their line of goods, cantina back rooms a fence
    for (const o of room.occupants) if (o.role === "merchant" && !o.trade) o.trade = lawAt(next, room.id) === 0 && ctx.random.chance(0.33) ? "black" : ctx.random.pick(MERCHANT_WARES);
    if (building?.type === "cantina" && /back room/i.test(room.name) && !room.occupants.some((o) => o.role === "fence")) {
      room.occupants.push(person(ctx, "fence", "neutral", speciesNames));
      changed = true;
    }
    if (changed && room.layout) placeContents(room);
  }
  // Routines (life 3): homes, days and voyages for every settlement that has been built
  if ((next.life ?? 0) < 3) for (const settlement of Object.values(next.areas).filter((a) => a.kind === "settlement")) settleRoutines(next, settlement, ctx.random);
  // Companions and transport (life 5): people who can be hired get stat blocks and a few
  // mercenaries sit in the bars, cells hold prisoners, bases keep speeders and wrecks lie in the
  // wilds, workshops sell speeders and markets mounts
  if ((next.life ?? 0) < 5) {
    for (const room of Object.values(next.areas).filter((a) => a.kind === "room")) {
      const building = next.areas[room.parentId ?? ""];
      if (!building) continue;
      const speciesNames = (ancestor(next, room.id, "planet")?.tags ?? []).filter((t) => t.startsWith("species:")).map((t) => t.slice(8));
      let changed = false;
      room.occupants = room.occupants.map((o) => {
        if (!HIRE_ROLES.includes(o.role) || o.hitPoints) return o;
        const stats = withStats(catalog, o, ctx.random, next.partyLevel);
        changed ||= !!stats.hitPoints;
        return stats;
      });
      if (/^(main bar|cantina)$/i.test(room.name) && ["cantina", "promenade"].includes(building.type) && !room.occupants.some((o) => o.role === "mercenary") && ctx.random.chance(0.5)) {
        room.occupants.push(person(ctx, "mercenary", "neutral", speciesNames));
        changed = true;
      }
      if (/detention|holding|pens/i.test(room.name) && !room.occupants.some((o) => o.captive)) {
        room.occupants.push(...captivesOf(ctx, room, building, speciesNames));
        changed = true;
      }
      for (const o of room.occupants) {
        if (o.role !== "merchant") continue;
        const trade = dealerTrade(next, building, room, ctx.random);
        if (trade && o.trade !== trade) { o.trade = trade; }
      }
      if (changed && room.layout) placeContents(room);
    }
    for (const building of Object.values(next.areas).filter((a) => a.kind === "building" && !a.vehicles)) placeVehicles(ctx, building);
    // Ships spend most of their time in their own berth (a few days at a time)
    for (const room of Object.values(next.areas)) for (const ship of room.ships) if (ship.voyage && !ship.voyage.homeStay) ship.voyage.homeStay = ctx.random.int(96, 216);
  }
  // Districts (life 6): the buildings of a settlement are put on one map of streets and alleys,
  // with second ways in, a roof and a ladder to it for each, and catwalks between roofs; and the
  // levels of each building are furnished (sentries on a gallery, pits under loose flagstones)
  if ((next.life ?? 0) < 6) {
    for (const building of Object.values(next.areas).filter((a) => a.kind === "building" && childrenOf(next, a.id).some((r) => r.layout))) furnishLevels(ctx, building);
    for (const settlement of Object.values(next.areas).filter((a) => a.kind === "settlement")) planDistricts(ctx, settlement.id);
  }
  // Passage (life 7): a ticket agent where the port takes arrivals, a smuggler's contact in the bar
  if ((next.life ?? 0) < 7) {
    for (const settlement of Object.values(next.areas).filter((a) => a.kind === "settlement")) {
      const rooms = childrenOf(next, settlement.id).filter((b) => b.kind === "building").flatMap((b) => childrenOf(next, b.id).filter((r) => r.kind === "room").map((room) => ({ room, building: b })));
      const ports = rooms.filter(({ room, building }) => PORT_TYPES.includes(building.type) && /arrivals|port office|airlock/i.test(room.name));
      if (!ports.length) continue;
      const speciesNames = (ancestor(next, settlement.id, "planet")?.tags ?? []).filter((t) => t.startsWith("species:")).map((t) => t.slice(8));
      if (!rooms.some(({ room }) => room.occupants.some((o) => o.role === "ticket agent"))) {
        const desk = ports[0].room;
        const clerk = desk.occupants.find((o) => o.role === "dockmaster" && !o.statBlock && o.count === 1);
        if (clerk) clerk.role = "ticket agent";
        else desk.occupants.push(person(ctx, "ticket agent", "friendly", speciesNames));
        if (desk.layout) placeContents(desk);
      }
      if (!rooms.some(({ room }) => room.occupants.some((o) => o.role === "smuggler" && o.disposition !== "hostile"))) {
        const bar = rooms.find(({ room, building }) => /^(main bar|cantina)$/i.test(room.name) && ["cantina", "promenade"].includes(building.type))?.room ?? rooms.find(({ building }) => PORT_TYPES.includes(building.type))?.room;
        if (bar) {
          bar.occupants.push(person(ctx, "smuggler", "neutral", speciesNames));
          if (bar.layout) placeContents(bar);
        }
      }
    }
  }
  // Sites (life 12): the districts are laid out as sites (see migrateSites)
  if ((next.life ?? 0) < 12) migrateSites(ctx);
  // Hangars (life 8): a hangar is built to hold the ships that berth in it (see hangarRange). A building
  // with a hangar too small for them is planned again (the secret ways found stay found) and the
  // streets of its settlement are laid out again round it.
  if ((next.life ?? 0) < 8) {
    const settlements = new Set<string>();
    for (const building of Object.values(next.areas).filter((a) => a.kind === "building")) {
      const rooms = childrenOf(next, building.id).filter((r) => r.kind === "room");
      if (!rooms.some((r) => r.layout && !r.layout.form && holdsShips(r) && r.layout.width < hangarRange(r)[0])) continue;
      const found = new Set(rooms.filter((room) => room.secretEntry?.found).map((room) => room.id));
      planBuilding(next, building.id);
      for (const room of childrenOf(next, building.id)) if (room.secretEntry && found.has(room.id)) room.secretEntry.found = true;
      const settlement = ancestor(next, building.id, "settlement");
      if (settlement && next.districtPlans) settlements.add(settlement.id);
    }
    for (const id of settlements) planDistricts(ctx, id);
  }
  // Ways in and out (life 9): furniture, caches and ships are moved off the squares ways stand on,
  // and a way out that opens on a pocket between buildings is moved to a wall that opens on the street
  if ((next.life ?? 0) < 9) repairAccess(next, ctx.random);
  // Panels (life 10): cameras, alarm and access panels and info kiosks where the plans now put them
  if ((next.life ?? 0) < 10) addPanels(next, ctx.random);
  // Traffic (life 10): the day trips people already make get a vehicle, and more of them go (merchants
  // every few days, by hauler)
  if ((next.life ?? 0) < 10) {
    // ...droid dealers sell droids (they sold tools and kits before)
    for (const room of Object.values(next.areas).filter((a) => a.kind === "room" && next.areas[a.parentId ?? ""]?.type === "droid dealer" && /showroom|repair bay/i.test(a.name))) for (const o of room.occupants) if (o.role === "merchant") o.trade = "droids";
    for (const settlement of Object.values(next.areas).filter((a) => a.kind === "settlement")) addTraffic(next, settlement, ctx.random);
    // ...and rides parked at the houses and shops (those of a hostile base are left as they were)
    for (const building of Object.values(next.areas).filter((a) => a.kind === "building" && !a.vehicles?.length && !BUILDINGS[a.type]?.hostile)) placeVehicles(ctx, building);
  }
  // Resource nodes (life 11): caves, ruins and wrecks of worlds made before them get their veins, patches and salvage
  if ((next.life ?? 0) < 11) addNodes(next, ctx.random);
  // Ship parts and droid shops (life 13): the dealers of scrapyards sell salvage; a droid dealer's showroom and repair bay are fitted
  // out as a shop (plinths for the droids on sale, parts shelves, a repair rig); a built city or town with no droid dealer sells droids
  // at its tech shop's repair counter, with plinths for them
  if ((next.life ?? 0) < 13) {
    for (const room of Object.values(next.areas).filter((a) => a.kind === "room" && ["junkyard", "scrap dealer"].includes(next.areas[a.parentId ?? ""]?.type)))
      for (const o of room.occupants) if (o.role === "merchant") o.trade = "salvage";
    for (const room of Object.values(next.areas).filter((a) => a.kind === "room" && a.layout && next.areas[a.parentId ?? ""]?.type === "droid dealer" && /^(showroom|repair bay)$/i.test(a.name))) {
      room.layout!.assets = room.layout!.assets.filter((a) => a.kind !== "furniture" && a.kind !== "npc" && a.kind !== "loot" && a.kind !== "ship");
      furnishRoom(room, ctx.random, "droid dealer");
      placeContents(room);
    }
    for (const settlement of Object.values(next.areas).filter((a) => a.kind === "settlement" && ["city", "town"].includes(a.type))) {
      const buildings = childrenOf(next, settlement.id).filter((b) => b.kind === "building");
      if (buildings.some((b) => b.type === "droid dealer")) continue;
      const counter = buildings.filter((b) => b.type === "tech shop").flatMap((b) => childrenOf(next, b.id)).find((r) => /repair counter/i.test(r.name) && r.layout);
      if (!counter) continue;
      let shown = 0;
      for (let i = 0; i < 3; i++) {
        const spot = findSpot(counter.layout!, ctx.random, "center", 1, 1) ?? findSpot(counter.layout!, ctx.random, "wall", 1, 1);
        if (!spot) break;
        counter.layout!.assets.push({ id: `${counter.id}-plinth${i}`, kind: "furniture", name: "Droid plinth", ...spot, blocks: true, cover: true });
        if (floorFaults(counter.layout!)) counter.layout!.assets.pop();
        else shown++;
      }
      if (!shown) continue;
      for (const o of counter.occupants) if (["merchant", "mechanic"].includes(o.role) && o.disposition !== "hostile") o.trade = "droids";
      placeContents(counter);
    }
  }
  // The law in person (life 14): patrols walk the settlement and some of its people are called to the palace or make rounds of the
  // shops; shops get an alarm panel on the sales floor
  if ((next.life ?? 0) < 14) {
    for (const settlement of Object.values(next.areas).filter((a) => a.kind === "settlement")) addPatrolsAndVisits(next, settlement);
    for (const building of Object.values(next.areas).filter((a) => a.kind === "building")) fitBuilding(next, building);
  }
  // The arena (life 15, 2026-11-02): every built city, and a town in two, gets its fighting arena, a district of its own
  if ((next.life ?? 0) < 15) addArenas(ctx);
  // The arena to the user's design (life 16, 2026-11-02): tiers over the floor, the pens under it (see planArena)
  if ((next.life ?? 0) < 16) for (const b of Object.values(next.areas).filter((a) => a.kind === "building" && a.type === "arena")) rebuildArena(ctx, b);
  // The arena's staff at their posts (life 17, 2026-11-02): the bookmakers at their kiosks, the stallholders each at a stall of their own, the pit boss
  // at the sign-up desk (people already placed are put again)
  if ((next.life ?? 0) < 17) {
    for (const b of Object.values(next.areas).filter((a) => a.kind === "building" && a.type === "arena")) {
      for (const room of childrenOf(next, b.id).filter((a) => a.kind === "room" && /^betting hall$|fighters' pens/i.test(a.name))) placeContents(room, createRandom(hashOf(`${room.id}|posts`)));
    }
  }
  // More windows (life 18, 2026-11-03, the user: rooms by day were too dark, "more windows"): see moreWindows
  if ((next.life ?? 0) < 18) for (const building of Object.values(next.areas).filter((a) => a.kind === "building")) moreWindows(next, building);
  // Round by default, tree and stilt villages (life 19, 2026-11-06, the user: round buildings "to REPLACE the VAST majority of old square buildings";
  // asked about saved games: "Re-plan everything"): every building already planned is planned again with the new rules (its rooms, their people and
  // what is in them kept, placed again; secret ways found stay found), then the districts they stand in, whose plots are the buildings' new sizes
  if ((next.life ?? 0) < 19) replanBuildings(ctx, Object.values(next.areas).filter((a) => a.kind === "building" && !a.tags.includes("overhauled") && childrenOf(next, a.id).some((room) => room.layout)));
  // One stairwell to a column, a landing and a doorway on every floor (life 20, 2026-11-06, the user: "stairwells should be larger to accommodate landings for
  // each floor level ... too many doors and unused corridors"): a building that still has the old stair halls and flights is planned again, its stairs made anew
  if ((next.life ?? 0) < 20) replanBuildings(ctx, Object.values(next.areas).filter((a) => a.kind === "building" && hasOldStairs(next, a) && childrenOf(next, a.id).some((room) => room.layout)));
  // Covered walkways (life 21, 2026-11-06): an elevated walkway already made on a station or where the air is bad becomes the tube it would be made as now
  // (nothing else of its building changes; round towers come with buildings planned from now on)
  if ((next.life ?? 0) < 21) {
    for (const room of Object.values(next.areas)) {
      if (room.kind !== "room" || formOf(room) !== "walkway" || !/^Elevated walkway to /.test(room.name) || room.tags.includes("tube")) continue;
      const trail = trailOf(next, room.id);
      if (!trail.some((a) => a.type === "station") && !HOSTILE_AIR.includes(trail.find((a) => a.kind === "planet")?.type ?? "")) continue;
      room.tags.push("tube");
      room.name = room.name.replace(/^Elevated/, "Covered");
      room.type = room.name.toLowerCase();
      if (room.layout) room.layout.tube = true;
    }
    // (and the tree and stilt villages are planned again, for the decks off their huts and the rope bridges between their buildings)
    replanBuildings(ctx, Object.values(next.areas).filter((a) => a.kind === "building" && canopyOf(next, a.id) && childrenOf(next, a.id).some((room) => room.layout)));
  }
  // Stairwells without doors (life 22, 2026-11-06, the user: "players should be able to walk, within the stairwell, from the lowest level to the top level
  // uninterrupted, WITHOUT NEEDING TO GO THROUGH DOORS"): the doorways between a landing and its flights, in buildings planned before, become seams
  if ((next.life ?? 0) < 22) markSeams(next);
  next.life = LIFE;
  return next;
}

// The ways between two parts of one stairwell (rooms with the same `block:` tag) are seams, not doors
export function markSeams(world: World) {
  for (const room of Object.values(world.areas)) {
    const block = tagId(room, "block");
    if (!block || !room.layout) continue;
    for (const a of room.layout.assets) if (a.kind === "door" && a.to && tagId(world.areas[a.to] ?? ({ tags: [] } as unknown as Area), "block") === block) a.seam = true;
  }
}

// A building with the stair hall and the five-lane stair block of before life 20 (a hall with no landing tags)
function hasOldStairs(world: World, building: Area): boolean {
  const rooms = childrenOf(world, building.id);
  return rooms.some((a) => tagId(a, "lane") === "hall") && !rooms.some((a) => tagId(a, "landing") !== undefined);
}
// Takes the old stair rooms down so that linkColumns makes the stairwell again: a way on from the old hall to a room goes back to the host
function dropOldStairs(world: World, building: Area) {
  const parts = childrenOf(world, building.id).filter((a) => tagId(a, "block"));
  const ids = new Set(parts.map((a) => a.id));
  for (const path of world.paths) {
    const [a, b] = [ids.has(path.from), ids.has(path.to)];
    if (a === b) continue;
    const part = world.areas[a ? path.from : path.to];
    const host = world.areas[tagId(part, "block") ?? ""];
    if (host && formOf(part) === "corridor" && !formOf(world.areas[a ? path.to : path.from])) {
      if (a) path.from = host.id;
      else path.to = host.id;
    }
  }
  world.paths = world.paths.filter((p) => !ids.has(p.from) && !ids.has(p.to));
  for (const a of parts) delete world.areas[a.id];
  building.tags = building.tags.filter((t) => t !== "columned");
}

// Every building of `due` is planned again with the rules of now (its rooms, their people and what is in them kept, placed again; secret ways found stay
// found), then the districts they stand in, whose plots are the buildings' new sizes
function replanBuildings(ctx: Context, due: Area[]) {
  const next = ctx.world;
  const settlements = new Set<string>();
  // What the districts made on and between them comes down first, as migrateSites does (the roofs, their stairs, the catwalks, the side entrances):
  // the district plan puts them up again where the buildings now stand. Whoever stood on them goes to the building's way in.
  const gone = new Set<string>();
  const movedTo = new Map<string, string>();
  for (const building of due) {
    const rooms = childrenOf(next, building.id).filter((x) => x.kind === "room");
    const hall = rooms.find((x) => x.gateway && !formOf(x)) ?? rooms.find((x) => !formOf(x));
    for (const room of rooms) {
      if ((formOf(room) === "roof" && room.name === "Roof") || room.name === "Stairs up to the roof" || room.name === "Roof landing" || (formOf(room) === "walkway" && (/^(Catwalk|Rope bridge) to /.test(room.name) || room.tags.includes("skybridge"))) || (formOf(room) === "balcony" && room.tags.includes("canopy"))) {
        if (hall && room.occupants.length) hall.occupants.push(...room.occupants);
        if (hall) movedTo.set(room.id, hall.id);
        gone.add(room.id);
        delete next.areas[room.id];
        continue;
      }
      const side = room.layout?.assets.filter((x) => x.name === "Side entrance") ?? [];
      if (side.length && room.layout) {
        room.layout.assets = room.layout.assets.filter((x) => x.name !== "Side entrance");
        if (!room.layout.assets.some((x) => x.kind === "exit")) room.gateway = false;
      }
    }
  }
  next.paths = next.paths.filter((p) => !gone.has(p.from) && !gone.has(p.to));
  // (a day that took someone up to a roof takes them to the way in instead)
  if (movedTo.size) for (const area of Object.values(next.areas)) for (const o of area.occupants ?? []) {
    const rt = o.routine;
    if (!rt) continue;
    if (movedTo.has(rt.home)) rt.home = movedTo.get(rt.home)!;
    for (const st of rt.stops) if (movedTo.has(st.at)) st.at = movedTo.get(st.at)!;
    for (const v of rt.visits ?? []) if (movedTo.has(v.at)) v.at = movedTo.get(v.at)!;
  }
  for (const building of due) {
    const found = new Set(childrenOf(next, building.id).filter((room) => room.secretEntry?.found).map((room) => room.id));
    building.tags = [...building.tags.filter((t) => t !== "rounded"), "overhauled"];
    if (hasOldStairs(next, building)) dropOldStairs(next, building);
    planBuilding(next, building.id);
    for (const room of childrenOf(next, building.id)) if (room.secretEntry && found.has(room.id)) room.secretEntry.found = true;
    const settlement = trailOf(next, building.id).find((a) => a.kind === "settlement");
    if (settlement) settlements.add(settlement.id);
  }
  for (const id of settlements) {
    for (const d of districtsOf(next, id)) {
      if (!next.districtPlans?.[d.id]) continue;
      delete next.districtPlans[d.id];
      planDistrict(ctx, d);
    }
  }
}
function addArenas(ctx: Context) {
  const { world, random: r } = ctx;
  for (const settlement of Object.values(world.areas).filter((a) => a.kind === "settlement" && SITED.includes(a.type))) {
    const listed = childrenOf(world, settlement.id).filter((b) => b.kind === "building" && b.type !== "starship");
    if (!listed.length || listed.some((b) => b.type === "arena") || (settlement.type === "town" && hashOf(`${settlement.id}|arena`) % 2)) continue;
    const b = makeArea(ctx, "building", settlement.id, { name: uniqueName(ctx, () => `${settlement.name} ${title("arena")}`), type: "arena", faction: settlement.faction, position: spotFor(r, "arena"), tags: [] });
    const near = listed.filter((o) => !isSatellite(o)).sort((p, q) => distance(p, b) - distance(q, b))[0];
    if (near) addPath(world, near, b, r.pick(SETTLEMENTS[settlement.type].street), `${Math.max(20, Math.round(distance(near, b) * 40))} m`);
    detailBuilding(ctx, b);
    planDistricts(ctx, settlement.id);
    settleRoutines(world, settlement, r);
  }
}

// An arena of the first design (a floor with stands round it, the betting hall and the sign-up off it) rebuilt to the second: the betting hall,
// the floor and the sign-up (now the fighters' pens) are kept with their people (the crowd of the old floor goes up to the first tier, its
// guard to the fighters' gate), and the tiers, the gate, the stairs and the ramps are made; then the district is planned again
function rebuildArena(ctx: Context, building: Area) {
  const { world, random: r } = ctx;
  const rooms = childrenOf(world, building.id).filter((a) => a.kind === "room");
  const floor = rooms.find((a) => /^arena floor$/i.test(a.name));
  const hall = rooms.find((a) => /^betting hall$/i.test(a.name));
  const signUp = rooms.find((a) => /sign-up|fighters' pens/i.test(a.name));
  if (!floor || !hall || !signUp || rooms.some((a) => /^spectator tier/i.test(a.name))) return;
  const planet = ancestor(world, building.id, "planet");
  const speciesNames = (planet?.tags ?? []).filter((t) => t.startsWith("species:")).map((t) => t.slice(8));
  Object.assign(signUp, { name: "Fighters' pens", type: "fighters' pens", description: "" });
  const crowd = floor.occupants.filter((o) => o.role === "spectator");
  const guards = floor.occupants.filter((o) => o.role === "guard");
  floor.occupants = floor.occupants.filter((o) => !crowd.includes(o) && !guards.includes(o));
  for (let i = 0; i < 2; i++) hall.occupants.push({ ...person(ctx, "stallholder", r.chance(0.5) ? "friendly" : "neutral", speciesNames), trade: "refreshments" });
  const gate = makeArea(ctx, "room", building.id, { name: "Fighters' gate", type: "fighters' gate", tags: ["code:s"], position: { x: 4, y: 0, z: -3 }, danger: 0 });
  populateRoom(ctx, gate);
  gate.occupants.push(...guards);
  const tiers = arenaTiers(world, building);
  building.tags = [...building.tags.filter((t) => !t.startsWith("tiers:") && t !== "levels"), `tiers:${tiers}`];
  for (let t = 1; t <= tiers; t++) {
    const tier = makeArea(ctx, "room", building.id, { name: `Spectator tier ${t}`, type: "spectator tier", tags: ["code:A"], position: { x: 4, y: 0, z: t * 3 }, danger: 0 });
    if (t === 1 && crowd.length) tier.occupants = crowd;
    else populateRoom(ctx, tier);
  }
  planBuilding(world, building.id);
  // Whoever spent part of their day on the old floor (its crowd, and those who came to watch) spends it on a tier now: the floor is the fighters'
  const watchers = childrenOf(world, building.id).filter((a) => /^spectator tier/i.test(a.name));
  for (const area of Object.values(world.areas)) {
    for (const o of area.occupants ?? []) {
      const rt = o.routine;
      if (!rt || ["announcer", "pit fighter", "pit boss"].includes(o.role)) continue;
      const to = watchers[hashOf(o.id) % watchers.length]?.id;
      if (!to) continue;
      if (rt.home === floor.id) rt.home = to;
      for (const s of rt.stops) if (s.at === floor.id) s.at = to;
      for (const v of rt.visits ?? []) if (v.at === floor.id) v.at = to;
    }
  }
  const settlement = world.areas[building.parentId ?? ""];
  if (!settlement) return;
  for (const d of districtsOf(world, settlement.id).filter((d) => d.buildingIds.includes(building.id))) {
    if (world.districtPlans) delete world.districtPlans[d.id];
    planDistrict(ctx, d);
  }
  settleRoutines(world, settlement, r);
}

// Where someone knocked senseless comes to: the nearest room, by the ways between rooms that are
// not hidden, with no hostile creature in it (a stairwell or corridor only if there is nothing
// better), so that they are not woken into the fight they lost
export function safeHarbour(world: World, id: string): string | undefined {
  const start = world.areas[id];
  if (!start) return undefined;
  const hostile = (a: Area) => a.occupants.some((o) => o.disposition === "hostile" && !!o.hitPoints);
  const seen = new Set([id]);
  const queue = [id];
  let fallback: string | undefined;
  while (queue.length) {
    const here = queue.shift()!;
    for (const path of indexOf(world).paths.get(here) ?? []) {
      const to = path.from === here ? path.to : path.from;
      const area = world.areas[to];
      if (path.hidden || seen.has(to) || !area || area.kind !== start.kind || area.parentId !== start.parentId) continue;
      seen.add(to);
      if (hostile(area)) queue.push(to);
      else if (!formOf(area)) return to;
      else {
        fallback ??= to;
        queue.push(to);
      }
    }
  }
  return fallback;
}
export function arenaTiers(world: World, building: Area): number {
  const known = tagNumber(building, "tiers");
  if (known) return known;
  const settlement = ancestor(world, building.id, "settlement");
  const region = ancestor(world, building.id, "region");
  const rich = ["Deep Core", "Core", "Colonies", "Inner Rim"].includes(region?.type ?? region?.name ?? "");
  if (settlement?.type === "city") return rich ? 4 : 3;
  return rich || hashOf(`${building.id}|tiers`) % 3 === 0 ? 2 : 1;
}
export const isArenaBowl = (a: Pick<Area, "name">) => /^arena floor$|^spectator tier/i.test(a.name);

// Somewhere to fight where there is no room plan (a street, the outskirts, open country): open
// ground with scattered cover, the same for the same place every time
export function skirmishGround(area: Area): RoomLayout {
  const r = createRandom(Number(area.id.replace(/\D/g, "") || 1) * 104729);
  const ground: Area = { ...area, tags: [], layout: { x: 0, y: 0, width: 13, height: 9, assets: [] } };
  ground.layout!.assets.push({ id: `${area.id}-way`, kind: "exit", name: "Way back", x: 0, y: 4, w: 1, h: 1, side: "w" });
  furnishRoom(ground, r, area.kind === "building" || area.kind === "room" ? area.type : "cave");
  return ground.layout!;
}

// The rooms of a building as rectangles on its grid, for drawing the floor plan
export function floorPlan(world: World, buildingId: string): { rooms: Area[]; x: number; y: number; width: number; height: number } | undefined {
  const rooms = childrenOf(world, buildingId).filter((a) => a.layout);
  if (!rooms.length) return undefined;
  const x = Math.min(...rooms.map((a) => a.layout!.x));
  const y = Math.min(...rooms.map((a) => a.layout!.y));
  return { rooms, x, y, width: Math.max(...rooms.map((a) => a.layout!.x + a.layout!.width)) - x, height: Math.max(...rooms.map((a) => a.layout!.y + a.layout!.height)) - y };
}

// ---------------------------------------------------------------------------------------------
// The watch. Hostile creatures in an area notice the party by degrees (a house rule; the books
// leave it to the game master). How the party came in sets where it starts:
//   through a secret way in ............ unaware
//   sneaking ........................... Dexterity (Stealth) against their passive Perception:
//                                        made it, unaware; missed by less than 5, suspicious
//   openly ............................. questioning at the watched way in, confronting further
//                                        inside, attacking where the alarm is up or where what
//                                        lives there does not talk
// ---------------------------------------------------------------------------------------------

export const ALERT_LEVELS = ["unaware", "suspicious", "questioning", "confronting", "attacking"] as const;
export const ALERT = { unaware: 0, suspicious: 1, questioning: 2, confronting: 3, attacking: 4 } as const;
export type Approach = "open" | "sneak" | "secret";

export const watchersOf = (area: Area): Occupant[] => area.occupants.filter((o) => o.disposition === "hostile" && !!o.hitPoints);

// Who watches a place: the hostile creatures in it and, in the street of a district or on a roof
// or catwalk over it (house rule: all of that is in the open and in sight), those on the roofs
// and catwalks of the district
export function watchersAt(world: World, areaId: string): Occupant[] {
  const area = world.areas[areaId];
  if (!area) return [];
  return [...watchersOf(area), ...exposedRooms(world, areaId).flatMap((r) => watchersOf(r))];
}

// The roofs and catwalks of a district that can see (and be seen from) a place in the open: its
// street, or a roof or catwalk. Nothing for a room indoors.
// (House rule: watchers see about 30 feet, 6 squares; was 18, which put a whole district in sight.)
export const SIGHT_SQUARES = 6;

export function exposedRooms(world: World, areaId: string): Area[] {
  const area = world.areas[areaId];
  if (!area || (area.kind !== "building" && !openAir(area))) return [];
  const district = districtAt(world, areaId);
  if (!district) return [];
  // In sight: on the roofs and catwalks of this building and of those within 18 squares (90 feet) of it
  const boxes = world.districtPlans?.[district.id]?.boxes ?? {};
  const mine = boxes[area.kind === "building" ? area.id : area.parentId ?? ""];
  const near = (id: string) => {
    const other = boxes[id];
    if (!mine || !other) return true;
    const gap = Math.max(0, other.x - (mine.x + mine.width), mine.x - (other.x + other.width), other.y - (mine.y + mine.height), mine.y - (other.y + other.height));
    return gap <= SIGHT_SQUARES;
  };
  return district.buildingIds.filter(near).flatMap((id) => childrenOf(world, id)).filter((r) => r.kind === "room" && openAir(r) && r.id !== areaId);
}
export const talks = (o: Occupant) => o.role !== "wildlife" && o.role !== "horror";
export const alarmOf = (world: World, area: Area) => !!(area.kind === "room" && area.parentId && world.areas[area.parentId]?.alarm);

// What a Stealth check must beat: the watchers' best passive Perception, more once the alarm is up
export function watchDC(world: World, areaId: string): number {
  const area = world.areas[areaId];
  const best = Math.max(0, ...watchersAt(world, areaId).map((o) => o.saves?.wisdom ?? 0));
  return 10 + best + (alarmOf(world, area) ? 5 : 0);
}

export const LAW_BASES = ["garrison", "command post", "guardhouse", "gatehouse", "city gate", "town gate"];

// Someone going about their life: not hostile, not held, not a lawman, not a droid or an animal
// (the people of a settlement carry no stat block, so no hit points either)
export const isCivilian = (o: Occupant) => o.disposition !== "hostile" && !o.captive && !o.disabled && !isLawman(o) && !/droid|wildlife|horror|guard|captive|patient/i.test(o.role);

// ---------------------------------------------------------------------------------------------
// The law in person (house rule). Guards, officers and customs officers who are not hostile (yet)
// see what the party does in their sight: picking a lock, forcing a door or taking what is not
// theirs is Dexterity (Stealth) against the best passive Perception among them (`lawWatchDC`).
// Caught, they turn hostile at once (`turnLawmen`) and the fight starts. The officers a search
// sends are real: when the search reaches the party (at the scene, or when it walks into another
// place of the district and fails to keep out of sight) a squad stands in the room hostile
// (`engageOfficers`). A district sends at most two squads, three for heavy troopers.
// ---------------------------------------------------------------------------------------------

export const LAW_ROLES = ["guard", "officer", "customs officer"];
export const isLawman = (o: Occupant) => (LAW_ROLES.includes(o.role) || /trooper|constable|sentry|sentinel|watchman|security/i.test(o.role)) && !/droid/i.test(o.role + " " + (o.creature ?? "")) && o.disposition !== "hostile" && !o.captive && !o.disabled;

// Minutes from one area to another along the paths of the world (findPath)
export function routeMinutes(world: World, from: string, to: string, hyperdriveClass = 1): number {
  const steps = findPath(world, from, to);
  if (!steps) return 0;
  let total = 0;
  for (let i = 1; i < steps.length; i++) {
    const exit = exitsOf(world, steps[i - 1]).find((e) => e.to === steps[i]);
    total += exit ? tripMinutes(exit, hyperdriveClass) : 1;
  }
  return total;
}

// Who keeps what hours, by role (hours of the day; past 24 runs into the next morning)
export const NIGHT_OWLS = ["musician", "fence"];
const PORT_TYPES = ["spaceport", "landing field", "landing pad", "docking ring", ...GROUND_HANGARS];

// Homes, days and voyages for the people and ships of a settlement that has been built. Anyone
// who already has a routine keeps it. The same settlement and seed give the same days.
export function settleRoutines(world: World, settlement: Area, r: Random) {
  const buildings = childrenOf(world, settlement.id).filter((b) => b.kind === "building" && b.type !== "starship");
  const rooms = buildings.flatMap((b) => childrenOf(world, b.id).filter((a) => a.kind === "room").map((room) => ({ room, building: b })));
  if (!rooms.length) return;
  const friendly = rooms.filter(({ building }) => !BUILDINGS[building.type]?.hostile);
  // Each apartment houses a few; everyone else lives somewhere in the settlement off the map
  const homes = friendly.filter(({ room }) => /apartment|quarters/i.test(room.name)).map(({ room }) => ({ id: room.id, room: 4 }));
  const homeFor = () => {
    const free = homes.filter((h) => h.room > 0);
    if (!free.length || r.chance(0.5)) return settlement.id;
    const home = r.pick(free);
    home.room--;
    return home.id;
  };
  const cantinas = friendly.filter(({ room, building }) => /main bar|^cantina$/i.test(room.name) && ["cantina", "promenade"].includes(building.type)).map(({ room }) => room.id);
  const markets = friendly.filter(({ room }) => /stall|trade/i.test(room.name)).map(({ room }) => room.id);
  const workplaces = friendly.filter(({ room, building }) => !/apartment|quarters|lobby|rooftop|basement|cellar|vault|back room|booth|main bar|^cantina$/i.test(room.name) && building.type !== "residences").map(({ room }) => room.id);
  const elsewhere = childrenOf(world, settlement.parentId ?? "").filter((s) => s.kind === "settlement" && s.id !== settlement.id && ["city", "town", "outpost", "village", "station"].includes(s.type));
  const hours = (building: Area): [number, number] => OPENING[building.type] ?? [8, 20];
  const around = (h: number, spread = 1) => Math.round((h + (r.next() * 2 - 1) * spread) * 4) / 4;

  for (const { room, building } of friendly) {
    for (const o of room.occupants) {
      if (o.routine || o.statBlock || o.count !== 1 || o.disposition === "hostile" || o.role === "guard") continue;
      const home = /apartment|quarters/i.test(room.name) ? room.id : homeFor();
      const stops: Stop[] = [];
      const pub = cantinas.length ? r.pick(cantinas) : undefined;
      if (o.role === "musician") stops.push({ at: room.id, from: around(17, 0.5), to: around(27, 0.5) });
      else if (o.role === "fence") stops.push({ at: room.id, from: around(18, 0.5), to: 28 });
      else if (["patron", "smuggler", "gambler", "informant", "bounty hunter", "pilot for hire"].includes(o.role)) {
        if (r.chance(0.25)) stops.push({ at: room.id, from: around(12, 1), to: around(23, 1) });
        else {
          if (workplaces.length && r.chance(0.8)) stops.push({ at: r.pick(workplaces), from: around(8, 0.5), to: around(16.5, 0.5) });
          stops.push({ at: room.id, from: around(18.5, 1), to: around(24, 1.5) });
        }
      } else if (o.role === "shopper") {
        stops.push({ at: room.id, from: around(9.5, 1), to: around(12, 0.5) }, { at: markets.length ? r.pick(markets) : room.id, from: around(15, 0.5), to: around(17.5, 0.5) });
        if (pub && r.chance(0.4)) stops.push({ at: pub, from: around(19.5, 0.5), to: around(22, 0.5) });
      } else if (o.role === "resident") {
        if (workplaces.length && r.chance(0.6)) stops.push({ at: r.pick(workplaces), from: around(8, 0.5), to: around(17, 0.5) });
        if (pub && r.chance(0.35)) stops.push({ at: pub, from: around(19.5, 0.5), to: around(22.5, 0.5) });
      } else if (["traveller", "reader", "petitioner", "local"].includes(o.role)) {
        stops.push({ at: room.id, from: around(9, 1), to: around(16, 1) });
        if (pub && r.chance(0.4)) stops.push({ at: pub, from: around(19, 0.5), to: around(22, 0.5) });
      } else if (o.role !== "patient" && o.role !== "service droid") {
        // Staff: the building's hours; where it never closes, a long day shift
        const [from, to] = hours(building);
        stops.push(to - from >= 24 ? { at: room.id, from: 6, to: 22 } : { at: room.id, from, to });
      } else continue;
      const routine: Routine = { home, stops };
      // Now and then a day out in another settlement of the planet, by speeder
      if (elsewhere.length && !NIGHT_OWLS.includes(o.role) && r.chance(o.role === "merchant" ? 0.5 : 0.3)) {
        const there = r.pick(elsewhere);
        const trip = routeMinutes(world, settlement.id, there.id) / 60;
        if (trip > 0 && trip <= 6) routine.outing = { at: there.id, every: o.role === "merchant" ? r.int(2, 4) : r.int(4, 7), phase: r.int(0, 6), trip: Math.max(0.5, Math.round(trip * 4) / 4), by: outingVehicle(world, settlement, o.role, Math.max(0.5, trip), r) };
      }
      o.routine = routine;
      // Personal commlinks are cheap and common: a good many of the settlement's people carry one (house rule)
      if (!o.loadout.some((n) => /^commlink/i.test(n)) && r.chance(0.4)) o.loadout.push("Commlink");
    }
  }

  // Voyages: a ship in a port here is flown by a pilot for hire, smuggler or bounty hunter of the
  // settlement (its owner, or one who has no ship yet); it flies between ports and comes back,
  // and its pilot is about only while it is in
  const planet = ancestor(world, settlement.id, "planet");
  const system = ancestor(world, settlement.id, "system");
  const flyers = rooms.flatMap(({ room }) => room.occupants).filter((o) => ["pilot for hire", "smuggler", "bounty hunter"].includes(o.role) && !o.statBlock);
  for (const { room, building } of friendly) {
    if (!PORT_TYPES.includes(building.type)) continue;
    for (const ship of room.ships) {
      if (ship.voyage) continue;
      const owner = flyers.find((o) => o.name === ship.owner) ?? flyers.find((o) => !o.ship);
      if (!owner) continue;
      ship.owner = owner.name;
      const ports = [
        ...elsewhere.map((s) => s.id),
        ...childrenOf(world, system?.id ?? "").filter((p) => p.kind === "planet" && p.id !== planet?.id).map((p) => p.id),
        ...(ship.hyperdriveClass ? exitsOf(world, system?.id ?? "").filter((e) => e.jump).map((e) => e.to) : []),
      ];
      if (!ports.length) continue;
      const calls = [room.id, ...r.shuffle(ports).slice(0, r.int(1, Math.min(3, ports.length)))];
      const legs = calls.map((from, i) => Math.max(60, routeMinutes(world, from, calls[(i + 1) % calls.length], Number(ship.hyperdriveClass) || 1)));
      ship.voyage = { ports: calls, stay: r.int(12, 36), legs, phase: r.int(0, 3 * DAY), homeStay: r.int(96, 216) };
      owner.ship = ship.id;
    }
  }
  addPatrolsAndVisits(world, settlement);
}

// Patrols and calls (house rule; the books give the people of a settlement no days, see Routines). Some of a garrison's lawmen walk
// the settlement's buildings by day instead of standing at one post: they are where the patrol is, which is how the nearest of them
// reaches a crime before the duty squad has turned out (see dispatchSquads). And some of the people go out of their way now and
// then: a call to the palace for an audience, or a round of the shops they deal with. Done again, nobody is given a second routine.
function addPatrolsAndVisits(world: World, settlement: Area) {
  const r = createRandom(hashOf(`${world.seed}|${settlement.id}|patrols`));
  const buildings = childrenOf(world, settlement.id).filter((b) => b.kind === "building" && b.type !== "starship");
  const roomsOf = (b: Area) => childrenOf(world, b.id).filter((a) => a.kind === "room");
  const around = (h: number, spread = 0.25) => Math.round((h + (r.next() * 2 - 1) * spread) * 4) / 4;
  const beats = buildings.filter((b) => !LAW_BASES.includes(b.type) && !BUILDINGS[b.type]?.hostile);
  if (beats.length >= 2) {
    for (const base of buildings.filter((b) => LAW_BASES.includes(b.type))) {
      for (const room of roomsOf(base)) {
        if (room.gateway || /detention|command|armory|holding/i.test(room.name)) continue;
        for (const o of room.occupants) {
          if (o.routine || !isLawman(o) || !r.chance(0.8)) continue;
          const picks = r.shuffle(beats).slice(0, 3);
          const [a, b, c] = [around(7.5), around(10.5), around(13)];
          o.routine = {
            home: room.id,
            patrol: true,
            stops: [
              { at: picks[0].id, from: a, to: b },
              { at: picks[1 % picks.length].id, from: b, to: c },
              { at: room.id, from: c, to: c + 1.5 },
              { at: picks[2 % picks.length].id, from: c + 1.5, to: c + 5.5 },
            ],
          };
        }
      }
    }
  }
  const palace = buildings.find((b) => b.type === "palace");
  const hall = palace && roomsOf(palace).find((x) => /petitioners|audience/i.test(x.name));
  const shops = buildings.filter((b) => ["general store", "armsmith", "tech shop", "apothecary", "outfitter", "curio shop", "pawnshop"].includes(b.type)).flatMap(roomsOf).filter((x) => /sales floor/i.test(x.name)).map((x) => x.id);
  if (!hall && !shops.length) return;
  for (const b of buildings) {
    if (b === palace) continue;
    for (const room of roomsOf(b)) {
      for (const o of room.occupants) {
        if (!o.routine || o.routine.visits || !isCivilian(o) || !["resident", "shopper", "patron", "local", "traveller", "reader"].includes(o.role)) continue;
        const visits: Visit[] = [];
        if (hall && r.chance(0.12)) visits.push({ at: hall.id, every: r.int(3, 6), phase: r.int(0, 5), from: around(10, 0.5), to: around(12.5, 0.5), why: "palace" });
        if (shops.length && ["resident", "shopper", "local"].includes(o.role) && r.chance(0.4)) visits.push({ at: r.pick(shops), every: r.int(2, 3), phase: r.int(0, 2), from: around(16, 0.5), to: around(17, 0.25), why: "trader" });
        if (visits.length) o.routine = { ...o.routine, visits };
      }
    }
  }
}

// Shortest route between two areas, as the list of areas passed through (both ends included)
export function findPath(world: World, fromId: string, toId: string): string[] | null {
  if (!world.areas[fromId] || !world.areas[toId]) return null;
  const previous = new Map<string, string | null>([[fromId, null]]);
  const queue = [fromId];
  while (queue.length) {
    const current = queue.shift()!;
    if (current === toId) {
      const route: string[] = [];
      for (let at: string | null = toId; at; at = previous.get(at) ?? null) route.unshift(at);
      return route;
    }
    for (const exit of exitsOf(world, current)) {
      if (!previous.has(exit.to)) {
        previous.set(exit.to, current);
        queue.push(exit.to);
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// What the levels of a building hold (house rule). A hostile building keeps a sentry on its
// gallery, a perch over the room (a gunner or sniper that can be shot back at from the floor, and
// that shoots down at it). Some rooms have a pit under a loose flagstone: whoever steps on it
// falls a level (1d6 damage) into a pit it can climb out of (Athletics or Dexterity, DC 12; a
// failure costs a minute and can be tried again). Passive Perception notices the flagstone from
// two squares away; Search finds it.
// ---------------------------------------------------------------------------------------------

export const PIT_CLIMB_DC = 12;

function furnishLevels(ctx: Context, building: Area) {
  const { world } = ctx;
  if (building.tags.includes("levels")) return;
  building.tags.push("levels");
  const r = createRandom(Math.floor(unitOf(`${building.id}|levels`) * 1e9));
  const rooms = childrenOf(world, building.id).filter((a) => a.kind === "room" && a.layout);
  const template = BUILDINGS[building.type];
  const hostile = !!template?.hostile && (template.hostile !== "faction" || (building.faction ?? world.antagonist) === world.antagonist);
  const wild = WILD_BUILDINGS.includes(building.type);
  for (const gallery of rooms.filter((a) => formOf(a) === "gallery")) {
    if (!hostile || gallery.occupants.length) continue;
    gallery.tags.push("code:g");
    gallery.danger = Math.max(1, building.danger - 1);
    populateRoom(ctx, gallery);
    placeContents(gallery, r);
  }
  for (const room of rooms) {
    const l = room.layout!;
    if (formOf(room) || room.gateway || (l.level ?? 0) !== 0 || l.width < 6 || l.height < 5) continue;
    if (!r.chance(hostile || wild ? 0.3 : 0.08)) continue;
    // A square clear of the walls (and so of the doors) and of everything in the room
    const spots: { x: number; y: number }[] = [];
    for (let y = 2; y < l.height - 2; y++) for (let x = 2; x < l.width - 2; x++) {
      if (!l.assets.some((a) => a.x - 1 <= x && x <= a.x + a.w && a.y - 1 <= y && y <= a.y + a.h)) spots.push({ x, y });
    }
    if (!spots.length) continue;
    const spot = r.pick(spots);
    const pitLayout: RoomLayout = { x: l.x + spot.x - 1, y: l.y + spot.y - 1, width: 3, height: 3, assets: [], level: -1, form: "pit" };
    if (rooms.some((o) => o !== room && o.layout && layoutsClash(pitLayout, o.layout))) continue;
    const pit: Area = {
      id: nextId(world, "a"), kind: "room", parentId: building.id, name: "Pit", type: "pit", description: "A pit under the floor, deep enough to hurt and not too deep to climb out of.",
      tags: ["form:pit", "low:-1", "rise:0"], position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], faction: building.faction, layout: pitLayout,
    };
    world.areas[pit.id] = pit;
    pitLayout.assets.push({ id: `${pit.id}-1`, kind: "stairs", name: "Climb out", x: 1, y: 1, w: 1, h: 1, to: room.id });
    if (!addPath(world, room, pit, "Climb out of the pit", "10 ft.", { hidden: true, climb: PIT_CLIMB_DC })) {
      delete world.areas[pit.id];
      continue;
    }
    l.assets.push({ id: `${room.id}-${l.assets.length + 1}`, kind: "furniture", name: "Loose flagstone", x: spot.x, y: spot.y, w: 1, h: 1, ref: pit.id });
  }
}

// The lines of a transit hub (house rule): to the hub of each other settlement of its planet that
// has one, over the ground, at the distance the settlements' own route has
export function linkTransit(ctx: Context, settlement: Area) {
  const { world } = ctx;
  const hubOf = (s: Area) => childrenOf(world, s.id).find((b) => b.kind === "building" && b.type === "transit hub");
  const hub = hubOf(settlement);
  const planet = ancestor(world, settlement.id, "planet");
  if (!hub || !planet) return;
  for (const other of childrenOf(world, planet.id).filter((a) => a.kind === "settlement" && a.id !== settlement.id)) {
    const there = hubOf(other);
    if (!there || WILD_SETTLEMENTS.includes(other.type)) continue;
    const km = Math.max(5, Math.round(distance(settlement, other) * 25));
    addPath(world, hub, there, "Transit line", `${km} km`);
  }
}
