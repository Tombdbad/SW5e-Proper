// World generation: the galaxy, its systems, settlements and people.
import { type Area, type World, type WorldOptions, type SettingSeed, type WorldCatalog, createRandom, type Random, REGION_DANGER, BIOMES, BIOME_WORDS, ROUTE_LABEL, SETTLEMENTS, OPTIONAL_ODDS, SITED, NAMED_PLACES, SPOTS, WILD_SITES, BUILDINGS, eraById, eraFaction, eraFactions, SHIP_WORDS, type Context, uniqueName, placeName, title, makeArea, childrenOf, ancestor, distance, linked, addPath, connectGroup } from "./worldModel";
import { placeContents } from "./roomLayout";
import { makeShip, populateRoom, planDistricts } from "./districts";
import { detailBuilding, spotFor, makeSatellites, contextFor, LIFE, settleRoutines, linkTransit } from "./worldLife";

// ---------------------------------------------------------------------------------------------
// Detail: planet -> settlements -> buildings -> rooms
// ---------------------------------------------------------------------------------------------

function scatter(r: Random, index: number, total: number, radius: number) {
  const angle = (index / Math.max(1, total)) * Math.PI * 2 + r.next() * 0.8;
  const d = total === 1 ? 0 : radius * (0.45 + r.next() * 0.55);
  return { x: Math.round(Math.cos(angle) * d * 10) / 10, y: 0, z: Math.round(Math.sin(angle) * d * 10) / 10 };
}

// The drains (2026-11-10; the user: "settlement sewers have been generated under a misunderstanding: they should be accessed through hidden entrances in
// EXISTING settlement districts (not given a dedicated district), and connect to districts for covert methods to move around hostile settlements").
// A city has up to four buildings, a town two, chosen as far from each other as the settlement allows (so that they stand in different districts), that
// have a way down: a hidden hatch (found by searching) off their deepest open room to a sewer junction under the building, a room of the building itself.
// The junctions are joined by drain tunnels, in a ring (a way between rooms of two buildings of one settlement, as a catwalk is: `validateWorld`). The way
// is under the streets: nobody on them, nobody watching them.
export const DRAIN_LABELS = ["Drain tunnel", "Storm channel", "Culvert"];
const DRAIN_HOSTS = ["cantina", "market", "workshop", "warehouse", "tenements", "junkyard", "residences", "hideout", "garrison", "medcenter", "archive", "droid dealer", "vehicle dealer"];
function markDrains(r: Random, settlement: Area, buildings: Area[]) {
  const candidates = buildings.filter((b) => !b.gateway && DRAIN_HOSTS.includes(b.type));
  const wanted = Math.min(candidates.length, settlement.type === "city" ? 4 : 2);
  if (wanted < 2) return;
  const chosen = [r.pick(candidates)];
  while (chosen.length < wanted) {
    const rest = candidates.filter((c) => !chosen.includes(c));
    // (the one farthest from all those already chosen)
    rest.sort((a, b) => Math.min(...chosen.map((c) => distance(b, c))) - Math.min(...chosen.map((c) => distance(a, c))));
    chosen.push(rest[0]);
  }
  for (const b of chosen) b.tags.push("drain");
}
function linkDrains(ctx: Context, settlement: Area) {
  const { world } = ctx;
  const r = createRandom(Number(settlement.id.replace(/\D/g, "")) * 1009 + 29);
  const nodes = childrenOf(world, settlement.id).filter((b) => b.tags.includes("drain"));
  const junction = (b: Area) => childrenOf(world, b.id).find((a) => a.name === "Sewer junction");
  const [first, ...rest] = nodes;
  if (!first || !rest.length) return;
  // A ring by the nearest next, closed when there are three or more
  const ring = [first];
  while (rest.length) {
    const last = ring[ring.length - 1];
    rest.sort((a, b) => distance(a, last) - distance(b, last));
    ring.push(rest.shift()!);
  }
  const pairs = ring.length > 2 ? ring.map((b, i) => [b, ring[(i + 1) % ring.length]]) : [[ring[0], ring[1]]];
  for (const [a, b] of pairs) {
    const [ja, jb] = [junction(a), junction(b)];
    if (ja && jb && !linked(world, ja.id, jb.id)) world.paths.push({ id: `${ja.id}d${jb.id}`, from: ja.id, to: jb.id, kind: "door", label: r.pick(DRAIN_LABELS), travel: `${Math.max(60, Math.round(distance(a, b) * 40))} m` });
  }
}

function detailSettlement(ctx: Context, settlement: Area) {
  const { world, random: r } = ctx;
  const template = SETTLEMENTS[settlement.type];
  if (!template || childrenOf(world, settlement.id).length) return;
  const sited = SITED.includes(settlement.type);
  let chosen = template.buildings.filter((b) => !b.endsWith("?") || r.chance(OPTIONAL_ODDS[b.slice(0, -1)] ?? 0.5)).map((b) => b.replace("?", ""));
  // Estates are the palace's neighbours: with no palace there are none
  if (!chosen.includes("palace")) chosen = chosen.filter((b) => b !== "estates");
  // On a city planet the districts of the city meet at speeder platforms on the roofs, not at gates in a wall: the way in is a platform, and
  // there is another to fly on from
  if (ancestor(world, settlement.id, "planet")?.type === "urban" && SITED.includes(settlement.type)) {
    chosen = chosen.map((b) => (/^(city|town) gate\*?$/.test(b) ? "speeder platform*" : b));
    if (!chosen.some((b) => b.startsWith("speeder platform"))) chosen.push("speeder platform*");
    chosen.push("speeder platform");
  }
  const buildings = chosen.map((spec, index) => {
    const type = spec.replace("*", "");
    const hostile = BUILDINGS[type]?.hostile;
    return makeArea(ctx, "building", settlement.id, {
      name: uniqueName(ctx, () =>
        NAMED_PLACES.includes(type)
          ? `${title(type)} "${r.pick(SHIP_WORDS[0])} ${r.pick(SHIP_WORDS[1])}"`
          : ["cave", "ruin", "wreck", "camp"].includes(type)
            ? `${r.pick(["Lower", "Upper", "Old", "Sunken", "Far", "Hidden", "Black", "Broken", "Windy", "Red"])} ${title(type)}`
            : `${settlement.name} ${title(type)}`,
      ),
      type,
      gateway: spec.endsWith("*"),
      faction: hostile === "criminal" ? "Local syndicate" : settlement.faction,
      position: sited && SPOTS[type.replace("*", "")] ? spotFor(r, type) : scatter(r, index, chosen.length, 8),
      tags: hostile ? [`hostile:${hostile}`] : [],
    });
  });
  connectGroup(ctx, buildings, (a, b) => ({ label: r.pick(template.street), travel: `${Math.max(20, Math.round(distance(a, b) * 40))} m` }), 0.35);
  if (sited && (settlement.type === "city" || settlement.type === "town")) markDrains(createRandom(Number(settlement.id.replace(/\D/g, "")) * 977 + 13), settlement, buildings);
  // The buildings that stand round each of the listed ones, on its local map
  const satellites = sited ? buildings.flatMap((anchor) => makeSatellites(ctx, settlement, anchor)) : [];
  buildings.concat(satellites).forEach((b) => detailBuilding(ctx, b));
  linkDrains(ctx, settlement);
  planDistricts(ctx, settlement.id);
  linkTransit(ctx, settlement);
  settleRoutines(world, settlement, r);
}

function detailPlanet(ctx: Context, planet: Area) {
  const { world, random: r } = ctx;
  if (childrenOf(world, planet.id).length) return;
  const biome = planet.type;
  const seed = ctx.catalog.setting?.planets.find((p) => p.name === planet.name);
  const known = [...(seed?.locations ?? [])];
  const mainType = biome === "gas giant" ? "station" : biome === "urban" || r.chance(0.5) ? "city" : "town";
  // A second place that has a name is somewhere people live; otherwise it may be an outpost
  const secondType = biome === "gas giant" || biome === "barren" ? "outpost" : known.length > 1 ? "town" : r.pick(["town", "outpost"]);
  // (a city planet is covered in city: no caves; and a ruin or a camp at most. Its sewers are under its own districts: see markDrains)
  const wild = biome === "urban" ? r.shuffle(["ruins", "raider camp"]).slice(0, r.int(0, 1)) : r.shuffle(WILD_SITES[biome] ?? WILD_SITES.temperate).slice(0, r.int(1, 2));
  const sites = [mainType, secondType, ...wild];
  const settlements = sites.map((type, index) => {
    const wild = !["city", "town", "outpost", "station"].includes(type);
    const name = !wild && known.length ? known.shift()! : uniqueName(ctx, () => (wild ? `${placeName(r)} ${title(type)}` : placeName(r) + (type === "station" ? " Station" : type === "outpost" ? " Outpost" : "")));
    ctx.names.add(name);
    return makeArea(ctx, "settlement", planet.id, {
      name,
      type,
      gateway: index === 0,
      faction: wild ? undefined : planet.faction,
      tags: [...(index === 0 ? ["starport"] : []), ...(wild ? ["wilderness"] : [])],
      position: scatter(r, index, sites.length, 20),
      description: wild ? `${title(type)} in the ${biome} wilds of ${planet.name}.` : `${title(type)} on ${planet.name}${planet.faction ? `, held by the ${planet.faction}` : ""}.`,
    });
  });
  const labels = ROUTE_LABEL[biome] ?? ROUTE_LABEL.temperate;
  connectGroup(ctx, settlements, (a, b) => {
    const km = Math.max(5, Math.round(distance(a, b) * 25));
    return { label: r.pick(labels), travel: `${km} km (${Math.max(1, Math.round(km / 80))} h by speeder)` };
  }, 0.3);
  settlements.forEach((s) => detailSettlement(ctx, s));
  // Traffic over a starport world
  if (!planet.ships.length && mainType !== "town") planet.ships.push(makeShip(ctx, ["Large", "Huge"], "orbiting", planet.faction ?? world.antagonist));
}

function biomeOf(r: Random, seed?: SettingSeed["planets"][number]): string {
  const text = `${seed?.climate ?? ""} ${(seed?.terrain ?? []).join(" ")}`.toLowerCase();
  if (/ecumenopolis|cityscape|urban/.test(text)) return "urban";
  if (/gas/.test(text)) return "gas giant";
  const found = BIOMES.find((b) => text.includes(b) || (BIOME_WORDS[b] ?? []).some((w) => text.includes(w)));
  return found ?? r.pick(BIOMES);
}

function detailSystem(ctx: Context, system: Area, planetNames: string[]) {
  const { world, random: r } = ctx;
  if (childrenOf(world, system.id).length) return;
  const names = planetNames.length ? planetNames : Array.from({ length: r.int(1, 3) }, () => uniqueName(ctx, () => placeName(r)));
  const realspace = ctx.catalog.travel.realspaceTravel.find((t) => /another planet/i.test(t.distance))?.time ?? "2-6 hours";
  const planets = names.map((name, index) => {
    ctx.names.add(name);
    const seed = ctx.catalog.setting?.planets.find((p) => p.name === name);
    const orbit = 6 + index * 5;
    const angle = r.next() * Math.PI * 2;
    return makeArea(ctx, "planet", system.id, {
      name,
      type: biomeOf(r, seed),
      // A ship can reach the jump point from any planet's orbit
      gateway: true,
      faction: system.faction,
      description: seed?.description ?? "",
      // The peoples of a known planet, where the rules data has them as a species
      tags: (seed?.species ?? [])
        .map((text) => ctx.catalog.species.find((s) => text.toLowerCase().startsWith(s.name.toLowerCase()))?.name)
        .filter((name): name is string => !!name)
        .map((name) => `species:${name}`),
      position: { x: Math.round(Math.cos(angle) * orbit * 10) / 10, y: 0, z: Math.round(Math.sin(angle) * orbit * 10) / 10 },
    });
  });
  for (let i = 1; i < planets.length; i++) addPath(world, planets[i - 1], planets[i], "Sublight lane", realspace);
}

export function generateWorld(options: WorldOptions, catalog: WorldCatalog): World {
  const seed = options.seed ?? Math.floor(Math.random() * 2 ** 31);
  const r = createRandom(seed);
  const era = eraById(options.era);
  const world: World = {
    version: 1,
    seed,
    name: options.name ?? "The Galaxy",
    partyLevel: Math.min(20, Math.max(1, Math.round(options.partyLevel ?? 1))),
    partySize: Math.max(1, Math.round(options.partySize ?? 1)),
    antagonist: options.antagonist ?? r.pick(era.antagonists),
    rootId: "",
    startId: "",
    areas: {},
    paths: [],
    counter: 0,
    life: LIFE,
    era: era.id,
  };
  const ctx: Context = { world, random: r, catalog, names: new Set() };
  const galaxy = makeArea(ctx, "galaxy", null, { name: world.name, type: "galaxy" });
  world.rootId = galaxy.id;

  // Regions, from the hyperspace travel table: rings out from the Deep Core
  const regionNames = catalog.travel.regions;
  const regions = regionNames.map((name, index) => {
    const angle = index * 2.4;
    return makeArea(ctx, "region", galaxy.id, {
      name,
      type: name,
      danger: REGION_DANGER[name] ?? 2,
      position: { x: Math.round(Math.cos(angle) * index * 14), y: 0, z: Math.round(Math.sin(angle) * index * 14) },
    });
  });
  const regionOf = (text: string) => regions.find((reg) => text.toLowerCase().startsWith(reg.name.toLowerCase())) ?? regions.find((reg) => text.toLowerCase().includes(reg.name.toLowerCase())) ?? regions.find((reg) => reg.name === "Outer Rim") ?? regions[regions.length - 1];

  // Systems: the known ones in their regions, then generated ones so no region is empty
  const planetNames = new Map<string, string[]>();
  const placeSystem = (region: Area, name: string, fields: Partial<Area>) => {
    const ring = regions.indexOf(region) * 14;
    const angle = r.next() * Math.PI * 2;
    const d = ring + r.int(-4, 4);
    ctx.names.add(name);
    return makeArea(ctx, "system", region.id, {
      name,
      type: r.pick(["O", "B", "A", "F", "G", "K", "M"]),
      position: { x: Math.round(Math.cos(angle) * d), y: r.int(-3, 3), z: Math.round(Math.sin(angle) * d) },
      ...fields,
    });
  };
  for (const seedSystem of catalog.setting?.systems ?? []) {
    if (ctx.names.has(seedSystem.name)) continue;
    const system = placeSystem(regionOf(seedSystem.region), seedSystem.name, {
      description: seedSystem.description ?? "",
      faction: eraFaction(seedSystem.factions?.[0]?.replace(/\s*\(.*\)$/, "") ?? r.pick(eraFactions(era)), era),
    });
    planetNames.set(system.id, seedSystem.planets ?? []);
  }
  const perRegion = Math.min(3, Math.max(1, options.systemsPerRegion ?? 1));
  for (const region of regions) {
    while (childrenOf(world, region.id).length < perRegion) {
      placeSystem(region, uniqueName(ctx, () => `${placeName(r)} System`), { faction: r.pick(eraFactions(era)) });
    }
  }
  const systems = Object.values(world.areas).filter((a) => a.kind === "system");
  for (const region of regions) childrenOf(world, region.id)[0].gateway = true;

  // Hyperlanes: a network inside each region, one lane between neighbouring rings, a few shortcuts.
  // Travel times are the Starships of the Galaxy figures for the two regions.
  const hours = (a: Area, b: Area) => {
    const from = world.areas[a.parentId!].name;
    const to = world.areas[b.parentId!].name;
    return `${catalog.travel.hyperspaceHours[from]?.[to] ?? 48} hours at class 1`;
  };
  const lane = (a: Area, b: Area) => ({ label: a.parentId === b.parentId ? "Hyperlane" : "Trade route", travel: hours(a, b) });
  for (const region of regions) connectGroup(ctx, childrenOf(world, region.id), lane, 0.2);
  for (let i = 1; i < regions.length; i++) {
    let best: { d: number; a?: Area; b?: Area } = { d: Infinity };
    for (const a of childrenOf(world, regions[i - 1].id)) {
      for (const b of childrenOf(world, regions[i].id)) {
        if (distance(a, b) < best.d) best = { d: distance(a, b), a, b };
      }
    }
    if (best.a && best.b) addPath(world, best.a, best.b, "Trade route", hours(best.a, best.b));
  }
  for (const system of systems) {
    if (!r.chance(0.15)) continue;
    const near = systems.filter((o) => o.parentId !== system.parentId && !linked(world, system.id, o.id)).sort((a, b) => distance(system, a) - distance(system, b))[0];
    if (near) addPath(world, system, near, "Smuggler's run", hours(system, near));
  }

  for (const system of systems) detailSystem(ctx, system, planetNames.get(system.id) ?? []);

  // The starting planet is built in full; the rest wait until someone goes there
  const planets = Object.values(world.areas).filter((a) => a.kind === "planet");
  const habitable = planets.filter((p) => p.type !== "gas giant" && p.type !== "barren");
  const startPlanet = planets.find((p) => p.name.toLowerCase() === options.startPlanet?.toLowerCase()) ?? r.pick(habitable.length ? habitable : planets);
  world.startId = startPlanet.id;
  detailPlanet(ctx, startPlanet);
  if (options.detail === "all") planets.forEach((p) => detailPlanet(ctx, p));

  // Play begins somewhere safe: the cantina if the main settlement has one, else its gateway
  const main = childrenOf(world, startPlanet.id).find((s) => s.gateway)!;
  const buildings = childrenOf(world, main.id);
  const home = buildings.find((b) => b.type === "cantina" || b.type === "promenade") ?? buildings.find((b) => b.gateway)!;
  world.startId = childrenOf(world, home.id).find((room) => room.gateway)!.id;
  return world;
}

// Builds what lies inside an area that has not been detailed yet (and everything below it)
export function expandArea(world: World, areaId: string, catalog: WorldCatalog, seed?: number): World {
  const next: World = JSON.parse(JSON.stringify(world));
  const area = next.areas[areaId];
  if (!area) return next;
  const ctx = contextFor(next, catalog, seed ?? next.seed + next.counter);
  if (area.kind === "system") {
    detailSystem(ctx, area, []);
    childrenOf(next, area.id).forEach((p) => detailPlanet(ctx, p));
  } else if (area.kind === "planet") detailPlanet(ctx, area);
  else if (area.kind === "settlement") detailSettlement(ctx, area);
  else if (area.kind === "building") detailBuilding(ctx, area);
  return next;
}

// Re-rolls who and what is in an area: one room, or every room beneath a larger area
export function populateArea(world: World, areaId: string, catalog: WorldCatalog, seed?: number): World {
  const next: World = JSON.parse(JSON.stringify(world));
  const ctx = contextFor(next, catalog, seed ?? next.seed + next.counter + 1);
  const visit = (id: string) => {
    const area = next.areas[id];
    if (!area) return;
    if (area.kind === "room") {
      populateRoom(ctx, area);
      placeContents(area, ctx.random);
    } else childrenOf(next, id).forEach((c) => visit(c.id));
  };
  visit(areaId);
  return next;
}
