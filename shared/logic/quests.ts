// Quests, and checking and editing a world.
import { caveStyleOf, describeMask, MAX_WIDTH, MIN_WIDTH } from "./caves";
import { hazardsAt } from "./partyGear";
import { BLOCK_LENGTH, AREA_KINDS, type AreaKind, PATH_KIND, type Area, type World, type WorldCatalog, nextId, title, indexes, childrenOf, trailOf, ancestor, distance, linked, addPath, type RoomAsset, type RoomLayout } from "./worldModel";
import { standsAt, standsAll, floorFaults, stairsGoals, arrivalSquares, floorLevelAt, canStep, formOf } from "./roomLayout";
import { tagNumber, tagId, SPIRAL, spiralSpot, ROPE_BRIDGE, SKYBRIDGE } from "./districts";
import { exitsOf } from "./travel";
import { findPath } from "./worldLife";
import { DRAIN_LABELS } from "./worldGen";
import type { QuestTarget, Quest } from "./encounters";
import { type EditResult, copyOf } from "./shipLife";

export const isHeld = (area: Area) => area.occupants.some((o) => o.disposition === "hostile" && !!o.hitPoints);
const listNames = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0] ?? "");

// Whether a place is under the sea itself (a wreck or ruin of the sea floor): the hazard of the water, which kills whoever cannot breathe it. A place
// built under the sea is a bubble of air and is not (see hazardsAt)
export const submergedAt = (world: World, areaId: string) => hazardsAt(world, areaId, 12 * 60).some((h) => h.hazard === "underwater");
// Whether a species can breathe water, read from its traits' text ("can breathe air and water"): the aquatic ones, who may work under the sea
export const breathesWater = (traits?: { description?: unknown }[]) => (traits ?? []).some((t) => /breathe air and water|can breathe water|breathe underwater/i.test(String(t.description ?? "")));

// Three quests read off a freshly generated world: clear the most dangerous hostile site on the
// starting planet, recover a locked or hidden cache, and reach the nearest other planet.
// `earnings` is what the party should earn over a level (Wealth by Level); rewards are shares of it.
// A quest that sends the party to the sea floor is still offered, but unless `aquatic` it carries a warning that sub-aquatic gear is required
// (2026-11-02, the user: such quests "SHOULD be available for non-aquatic species, BUT MUST contain a warning")
export const QUEST_GEAR_WARNING = "Warning: this quest is under the sea. Sub-aquatic gear is required to reach it and finish it.";
export function worldQuests(world: World, earnings = 0, aquatic = false): Quest[] {
  const planetOf = (id: string) => trailOf(world, id).find((a) => a.kind === "planet");
  const home = planetOf(world.startId);
  if (!home) return [];
  const local = Object.values(world.areas).filter((a) => a.id !== world.startId && planetOf(a.id)?.id === home.id);
  const siteOf = (area: Area) => trailOf(world, area.id).find((a) => a.kind === "building") ?? area;
  const pay = (share: number) => ({ credits: Math.max(50, Math.round((earnings * share) / 10) * 10), items: [], experience: 0 });
  const quests: Quest[] = [];

  const held = local.filter(isHeld);
  const sites = Array.from(new Set(held.map((a) => siteOf(a).id))).map((id) => world.areas[id]);
  const worst = sites.sort((a, b) => b.danger - a.danger || a.id.localeCompare(b.id))[0];
  if (worst) {
    const rooms = held.filter((a) => siteOf(a).id === worst.id).slice(0, 4);
    quests.push({
      id: "q-clear",
      title: `Clear ${worst.name}`,
      description: `${worst.name} on ${home.name} is in hostile hands. Deal with whoever holds it.`,
      status: "active",
      objectives: rooms.map((room) => ({
        description: `Defeat the ${listNames(room.occupants.filter((o) => o.disposition === "hostile").map((o) => o.name))} at ${room.name}`,
        completed: false,
        target: { kind: "defeat" as const, areaId: room.id },
      })),
      reward: pay(0.2),
    });
  }

  const guarded = local
    .flatMap((area) => area.loot.filter((c) => !c.looted && !c.node && (c.locked || c.hidden)).map((cache) => ({ area, cache })))
    .sort((a, b) => Number(siteOf(a.area).id === worst?.id) - Number(siteOf(b.area).id === worst?.id) || b.cache.credits - a.cache.credits)[0];
  if (guarded) {
    const site = siteOf(guarded.area);
    quests.push({
      id: "q-recover",
      title: `Recover the ${guarded.cache.name.toLowerCase()} from ${site.name}`,
      description: `Something worth having is kept out of sight at ${site.name}. Find it and take it.`,
      status: "active",
      objectives: [
        { description: `Reach ${guarded.area.name}`, completed: false, target: { kind: "reach", areaId: guarded.area.id } },
        { description: `Take what is in the ${guarded.cache.name.toLowerCase()}`, completed: false, target: { kind: "loot", areaId: guarded.area.id, cacheId: guarded.cache.id } },
      ],
      reward: pay(0.1),
    });
  }

  // The nearest other planet by number of moves
  const others = Object.values(world.areas).filter((a) => a.kind === "planet" && a.id !== home.id);
  const near = others
    .map((planet) => ({ planet, steps: findPath(world, world.startId, planet.id)?.length ?? Infinity }))
    .sort((a, b) => a.steps - b.steps || a.planet.id.localeCompare(b.planet.id))[0];
  if (near && Number.isFinite(near.steps)) {
    quests.push({
      id: "q-voyage",
      title: `Make the crossing to ${near.planet.name}`,
      description: `Word of the ${world.antagonist} has to reach ${near.planet.name}. Get there by ship or by paid passage.`,
      status: "active",
      objectives: [{ description: `Arrive in orbit of ${near.planet.name}`, completed: false, target: { kind: "reach", areaId: near.planet.id } }],
      reward: pay(0.1),
    });
  }
  if (!aquatic) {
    for (const quest of quests) {
      if (quest.objectives.some((o) => o.target && submergedAt(world, o.target.areaId))) quest.warning = QUEST_GEAR_WARNING;
    }
  }
  return quests;
}

function targetMet(world: World, target: QuestTarget, hereId: string): boolean {
  const area = world.areas[target.areaId];
  if (target.kind === "serve") return false;
  if (!area) return true;
  if (target.kind === "defeat") return !isHeld(area);
  if (target.kind === "loot") return area.loot.filter((c) => !target.cacheId || c.id === target.cacheId).filter((c) => !c.node).every((c) => c.looted);
  return trailOf(world, hereId).some((a) => a.id === area.id);
}

// Tick off the objectives the world now satisfies. `finished` lists the quests this completed.
export function advanceQuests(world: World, quests: Quest[], hereId: string): { quests: Quest[]; finished: Quest[]; changed: boolean } {
  const finished: Quest[] = [];
  let changed = false;
  const next = (quests ?? []).map((quest) => {
    if (quest.status !== "active" || !Array.isArray(quest.objectives)) return quest;
    const first = quest.objectives.findIndex((o) => !o.completed);
    const objectives = quest.objectives.map((o, i) => (o.completed || !o.target || (quest.ordered && i !== first) ? o : { ...o, completed: targetMet(world, o.target, hereId) }));
    const done = objectives.length > 0 && objectives.every((o) => o.completed);
    if (!done && !objectives.some((o, i) => o.completed !== quest.objectives[i].completed)) return quest;
    changed = true;
    if (done) finished.push(quest);
    return { ...quest, objectives, status: done ? ("completed" as const) : quest.status };
  });
  return { quests: next, finished, changed };
}

function reachableFrom(world: World, startId: string): Set<string> {
  const seen = new Set<string>([startId]);
  const queue = [startId];
  while (queue.length) {
    for (const exit of exitsOf(world, queue.shift()!)) {
      if (!seen.has(exit.to)) {
        seen.add(exit.to);
        queue.push(exit.to);
      }
    }
  }
  return seen;
}

// ---------------------------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------------------------

// Everything that is wrong with a world; an empty list means it is sound. With a catalog, every
// stat block and item named in the world must exist in the rules data.
export function validateWorld(world: World, catalog?: WorldCatalog): string[] {
  const problems: string[] = [];
  const areas = Object.values(world.areas);
  const root = world.areas[world.rootId];
  if (!root || root.kind !== "galaxy") problems.push("The world has no galaxy at its root.");
  if (!world.areas[world.startId]) problems.push("The starting place does not exist.");
  for (const area of areas) {
    if (area.id === world.rootId) continue;
    const parent = area.parentId ? world.areas[area.parentId] : undefined;
    if (!parent) problems.push(`${area.name} has no parent area.`);
    else if (AREA_KINDS.indexOf(parent.kind) !== AREA_KINDS.indexOf(area.kind) - 1) problems.push(`${area.name} (${area.kind}) cannot be inside ${parent.name} (${parent.kind}).`);
  }
  const seenPaths = new Set<string>();
  for (const path of world.paths) {
    const from = world.areas[path.from];
    const to = world.areas[path.to];
    if (!from || !to) problems.push(`A ${path.label} leads to an area that does not exist.`);
    else if (from.kind !== to.kind || PATH_KIND[from.kind] !== path.kind) problems.push(`The ${path.label} between ${from.name} and ${to.name} joins areas it cannot join.`);
    else if (from.kind !== "system" && from.parentId !== to.parentId && !((path.label === "Catwalk" || path.label === ROPE_BRIDGE || path.label === SKYBRIDGE || (DRAIN_LABELS.includes(path.label) && /^Sewer /.test(from.name))) && from.kind === "room" && ancestor(world, from.id, "settlement")?.id === ancestor(world, to.id, "settlement")?.id) && !(path.label === "Transit line" && from.kind === "building" && ancestor(world, from.id, "planet")?.id === ancestor(world, to.id, "planet")?.id)) problems.push(`The ${path.label} between ${from.name} and ${to.name} crosses out of its ${world.areas[from.parentId!]?.kind}.`);
    const key = [path.from, path.to].sort().join("|");
    if (path.from === path.to || seenPaths.has(key)) problems.push(`Duplicate or looping ${path.label} at ${from?.name}.`);
    seenPaths.add(key);
  }
  for (const area of areas) {
    const children = childrenOf(world, area.id);
    if (children.length && ["system", "planet", "settlement", "building"].includes(area.kind) && !children.some((c) => c.gateway)) {
      problems.push(`${area.name} has no way in: none of its ${children[0].kind}s is a gateway.`);
    }
  }
  if (world.areas[world.startId]) {
    const reached = reachableFrom(world, world.startId);
    const stranded = areas.filter((a) => !["galaxy", "region"].includes(a.kind) && !reached.has(a.id));
    if (stranded.length) problems.push(`${stranded.length} area(s) cannot be reached from the start, for example ${stranded.slice(0, 3).map((a) => a.name).join(", ")}.`);
  }
  if (catalog) {
    const statBlocks = new Set(catalog.monsters.map((m) => m.id));
    const gear = new Set(catalog.equipment.map((e) => e.name));
    const enhanced = new Set(catalog.enhancedItems.map((e) => e.name));
    const shipGear = new Set(catalog.starshipEquipment.map((e) => e.name));
    for (const area of areas) {
      for (const o of area.occupants) {
        if (o.statBlock && !statBlocks.has(o.statBlock)) problems.push(`${o.name} in ${area.name} uses an unknown stat block.`);
        for (const item of o.loadout) if (!gear.has(item)) problems.push(`${o.name} in ${area.name} carries unknown equipment: ${item}.`);
      }
      for (const cache of area.loot) {
        for (const item of cache.items) {
          if (!(item.source === "equipment" ? gear : enhanced).has(item.name)) problems.push(`The ${cache.name} in ${area.name} holds an unknown item: ${item.name}.`);
        }
      }
      for (const ship of area.ships) for (const item of ship.equipment) if (!shipGear.has(item)) problems.push(`${ship.name} mounts unknown equipment: ${item}.`);
    }
  }
  return problems;
}

// What an area is called to the player: a settlement of a city planet is a district (the planet is one city, so the word settlement does not
// fit), anything else by its kind
export function kindLabel(world: World, area: Area): string {
  if (area.kind === "settlement" && ancestor(world, area.id, "planet")?.type === "urban") return "district";
  return area.kind;
}

// ---------------------------------------------------------------------------------------------
// The audit of a building's rooms (2026-10-20): what `validateWorld` does for the map of areas, for the squares inside them.
// It reads the laid-out rooms of every building and reports, in words, anything that cannot be walked, reached or climbed:
// a floor cut in two or pinched at a corner, a way in or out that stands on a cut square or under furniture or cannot be
// reached from the others, doors and stairs with no partner across the wall or between the floors, a stacked room that is not
// on its partner's footprint or has no stairs, a gallery whose stairs do not meet it, a room no path leads to. Tests run it over
// many worlds (tests/world/layouts.test.ts); it is the check that stacked rooms, stairs and mezzanines stay sound.
// ---------------------------------------------------------------------------------------------

const WAY_KINDS = ["door", "exit", "secret", "stairs"];

export function auditBuildings(world: World): string[] {
  const problems: string[] = [];
  const DELTA = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] } as const;
  for (const building of Object.values(world.areas)) {
    if (building.kind !== "building") continue;
    const rooms = childrenOf(world, building.id).filter((a) => a.kind === "room" && a.layout);
    const at = (r: Area) => `${building.type} ${building.id} / ${r.name} [${r.id}]`;
    for (const room of rooms) {
      const l = room.layout!;
      // The floor
      if (!formOf(room) || formOf(room) === "gallery") {
        const faults = floorFaults(l);
        if (faults) problems.push(`${at(room)}: the floor has ${faults} fault(s) (pinched at a corner, cut in two, or a way that cannot be reached)`);
      }
      // A cave's floor winds: one piece, passages of two to six squares (a chamber may be wider), and never a plain rectangle of rock
      if (l.mask) {
        const d = describeMask(l.mask);
        const chamber = caveStyleOf(room.name) === "chamber";
        if (d.pieces !== 1) problems.push(`${at(room)}: the cave floor is in ${d.pieces} pieces`);
        if (d.min < MIN_WIDTH) problems.push(`${at(room)}: a cave passage only ${d.min} square wide`);
        if (!chamber && d.max > MAX_WIDTH) problems.push(`${at(room)}: a cave passage ${d.max} squares wide`);
      } else if (building.type === "cave" && !formOf(room)) problems.push(`${at(room)}: a cave room with a plain rectangular floor`);
      // Every way in or out stands on a floor square, under nothing, and is not on top of another way
      const ways = l.assets.filter((a) => WAY_KINDS.includes(a.kind));
      for (const way of ways) {
        if (!standsAll(l, way.x, way.y, way.w, way.h)) problems.push(`${at(room)}: ${way.kind} "${way.name}" stands on a cut square`);
        if (way.x < 0 || way.y < 0 || way.x + way.w > l.width || way.y + way.h > l.height) problems.push(`${at(room)}: ${way.kind} "${way.name}" is outside the room`);
        const covers = l.assets.find((o) => o !== way && (o.blocks || WAY_KINDS.includes(o.kind) || o.kind === "furniture") && !(o.kind === "window") && o.x < way.x + way.w && way.x < o.x + o.w && o.y < way.y + way.h && way.y < o.y + o.h);
        // (a corridor one square long has its two doors, one on each side, on the same square; a stair hall has three on its near end)
        const through = covers && covers.kind === "door" && way.kind === "door" && formOf(room) === "corridor" && covers.side && way.side && covers.side !== way.side;
        if (covers && !through && way.kind !== "stairs") problems.push(`${at(room)}: ${way.kind} "${way.name}" is covered by ${covers.kind} "${covers.name}"`);
        if (covers && way.kind === "stairs" && covers.kind !== "stairs") problems.push(`${at(room)}: stairs "${way.name}" are covered by ${covers.kind} "${covers.name}"`);
        if (way.side && (way.kind === "door" || way.kind === "exit" || way.kind === "secret")) {
          const edge = (way.side === "w" && way.x === 0) || (way.side === "e" && way.x === l.width - 1) || (way.side === "n" && way.y === 0) || (way.side === "s" && way.y === l.height - 1);
          if (!edge) problems.push(`${at(room)}: ${way.kind} "${way.name}" is not on the ${way.side} wall it says`);
        }
      }
      // Doors have the door back, on the square across the wall
      for (const d of ways.filter((a) => a.kind === "door" && a.to && world.areas[a.to]?.layout && world.areas[a.to].parentId === building.id)) {
        const target = world.areas[d.to!];
        const tl = target.layout!;
        const [dx, dy] = DELTA[d.side!];
        const across = { x: l.x + d.x + dx, y: l.y + d.y + dy };
        const back = tl.assets.find((a) => a.kind === "door" && a.ref === d.ref && a.to === room.id);
        if (!back) problems.push(`${at(room)}: the door to ${target.name} has no door back`);
        else if (tl.x + back.x !== across.x || tl.y + back.y !== across.y) problems.push(`${at(room)}: the door to ${target.name} and its door back are not across the same wall`);
        const bothFloors = !formOf(room) && !formOf(target) ? (tl.level ?? 0) === (l.level ?? 0) : true;
        if (!bothFloors) problems.push(`${at(room)}: a door joins two floors (${target.name})`);
        // The floors on either side of a door are at one height, within a step (a sixth of a floor; a lift's car stops at any)
        if (back && formOf(room) !== "lift" && formOf(target) !== "lift" && formOf(room) !== "ladder" && formOf(target) !== "ladder") {
          const gap = Math.abs(floorLevelAt(l, d.x, d.y) - floorLevelAt(tl, back.x, back.y));
          if (gap > 1 / 6 + 1e-9) problems.push(`${at(room)}: the door to ${target.name} is ${gap.toFixed(2)} of a floor off its floor`);
        }
      }
      // Stairs have stairs back, which meet them
      for (const s of ways.filter((a) => a.kind === "stairs" && a.to && formOf(world.areas[a.to] ?? ({ tags: [] } as unknown as Area)) !== "pit" && formOf(room) !== "pit")) {
        const other = world.areas[s.to!];
        if (!other?.layout) {
          problems.push(`${at(room)}: stairs lead nowhere`);
          continue;
        }
        const back = other.layout.assets.find((a) => a.kind === "stairs" && a.to === room.id);
        if (!back) problems.push(`${at(room)}: the stairs to ${other.name} have no stairs back`);
      }
    }
    // Rooms over and under a ground room (columns): on its footprint, a floor over or under the room below or over them, and
    // joined to its stair block (or, where the block found no place, a lift)
    for (const room of rooms) {
      const lower = tagId(room, "stack") ?? tagId(room, "under");
      if (!lower) continue;
      const lo = world.areas[lower];
      const l = room.layout!;
      if (!lo?.layout) {
        problems.push(`${at(room)}: in a column over or under a room that is not there`);
        continue;
      }
      const m = lo.layout;
      const up = !!tagId(room, "stack");
      if (!(m.x === l.x && m.y === l.y && m.width === l.width && m.height === l.height)) problems.push(`${at(room)}: ${up ? "over" : "under"} ${lo.name} but not on its footprint`);
      if ((l.level ?? 0) !== (m.level ?? 0) + (up ? 1 : -1)) problems.push(`${at(room)}: ${up ? "over" : "under"} ${lo.name} but not a floor ${up ? "above" : "below"} it`);
      if (room.tags.includes("tall") || lo.tags.includes("tall")) problems.push(`${at(room)}: a tall room cannot be stacked on or under (${lo.name})`);
      let host = room;
      for (let guard = 0; guard < 8 && (tagId(host, "stack") ?? tagId(host, "under")); guard++) host = world.areas[(tagId(host, "stack") ?? tagId(host, "under"))!] ?? host;
      const way = l.assets.some((a) => a.kind === "door" && a.to && (tagId(world.areas[a.to] ?? ({ tags: [] } as unknown as Area), "block") === host.id || formOf(world.areas[a.to] ?? ({ tags: [] } as unknown as Area)) === "lift"));
      // (or, in a round tower that climbs inside, the spiral stair down to the floor under it or up to the one over it, in the middle of the drum)
      const spiral = host.tags.includes("spiral") && l.assets.some((a) => a.kind === "stairs" && a.name.startsWith(SPIRAL) && a.to === lo.id);
      if (!way && !spiral) problems.push(`${at(room)}: no door to the stairs (or lift) of its column`);
      if (host.tags.includes("spiral")) {
        const spot = spiralSpot(l);
        const down = l.assets.find((a) => a.kind === "stairs" && a.name === `${SPIRAL} ${up ? "down" : "up"}` && a.to === lo.id);
        const back = m.assets.find((a) => a.kind === "stairs" && a.name === `${SPIRAL} ${up ? "up" : "down"}` && a.to === room.id);
        if (!down || !back) problems.push(`${at(room)}: the spiral stair to ${lo.name} does not go both ways`);
        else {
          // (a floor's way up is the north half of the 2 by 2 squares, its way down the south half; the bottom's way up and the top's way down take both)
          const where = (a: RoomAsset, l: RoomLayout) => {
            const both = !l.assets.some((o) => o !== a && o.kind === "stairs" && o.name.startsWith(SPIRAL));
            const sp = spiralSpot(l);
            return a.x === sp.x && a.w === 2 && (both ? a.y === sp.y && a.h === 2 : a.h === 1 && a.y === sp.y + (a.name.endsWith("down") ? 1 : 0));
          };
          if (!where(down, l) || !where(back, m)) problems.push(`${at(room)}: the spiral stair to ${lo.name} is not in the middle of the drum`);
          void spot;
        }
      }
    }
    // A stairwell: a landing for each floor against its host's wall (each with its doorway into the room on its floor), a flight between each two landings
    for (const hall of rooms.filter((a) => tagId(a, "lane") === "hall")) {
      const host = world.areas[tagId(hall, "block") ?? ""];
      if (!host?.layout) {
        problems.push(`${at(hall)}: a stair landing with no host`);
        continue;
      }
      const parts = rooms.filter((a) => tagId(a, "block") === host.id);
      const h = host.layout;
      const touches = (l: RoomLayout) => l.x === h.x + h.width || l.x + l.width === h.x || l.y === h.y + h.height || l.y + l.height === h.y;
      const landings = parts.filter((a) => formOf(a) === "corridor");
      for (const part of parts) {
        const l = part.layout!;
        if (formOf(part) === "corridor" && !touches(l)) problems.push(`${at(part)}: not against the wall of ${host.name}`);
        if (formOf(part) === "stairs" && (!l.switchback || l.climb?.levels !== 1 || Math.min(l.width, l.height) !== 2 || Math.max(l.width, l.height) !== BLOCK_LENGTH)) problems.push(`${at(part)}: not a switchback of two lanes, ${BLOCK_LENGTH} long, climbing a floor`);
      }
      // (a landing on each floor between the lowest and highest flight, one flight between each two, and a way from each landing into the room on its floor)
      const floors = landings.map((a) => tagNumber(a, "landing") ?? 0).sort((p, q) => p - q);
      floors.forEach((f, i) => {
        if (i > 0 && f !== floors[i - 1] + 1) problems.push(`${at(hall)}: the stairwell has no landing on floor ${floors[i - 1] + 1}`);
      });
      for (const f of floors) {
        const here = landings.find((a) => tagNumber(a, "landing") === f)!;
        const rooms2 = (here.layout?.assets ?? []).filter((a) => a.kind === "door" && a.to && [undefined, "roof"].includes(formOf(world.areas[a.to] ?? ({ tags: [] } as unknown as Area))));
        if (!rooms2.length) problems.push(`${at(here)}: no doorway into the room on its floor`);
      }
      for (const part of parts.filter((a) => formOf(a) === "stairs")) {
        const f = tagNumber(part, "storey") ?? 0;
        if (!floors.includes(f) || !floors.includes(f + 1)) problems.push(`${at(part)}: no landing at its foot or its head`);
      }
    }
    // A gallery lies inside its host and its stairs meet it
    for (const gallery of rooms.filter((r) => formOf(r) === "gallery")) {
      const host = world.areas[tagId(gallery, "host") ?? ""];
      if (!host?.layout) {
        problems.push(`${at(gallery)}: a gallery with no host`);
        continue;
      }
      const g = gallery.layout!;
      const h = host.layout;
      if (g.x < h.x || g.y < h.y || g.x + g.width > h.x + h.width || g.y + g.height > h.y + h.height) problems.push(`${at(gallery)}: the gallery is not inside ${host.name}`);
      const up = h.assets.find((a) => a.kind === "stairs" && a.to === gallery.id);
      const down = g.assets.find((a) => a.kind === "stairs" && a.to === host.id);
      if (!up || !down) problems.push(`${at(gallery)}: the gallery and ${host.name} are not joined by stairs`);
      else {
        // The flight rises to the gallery's edge: the square after its top is a square of the gallery
        const topY = h.y + up.y;
        const landing = { x: h.x + up.x, y: topY - 1 };
        const onGallery = landing.x >= g.x && landing.x < g.x + g.width && landing.y >= g.y && landing.y < g.y + g.height;
        if (!onGallery) problems.push(`${at(gallery)}: the stairs up from ${host.name} do not reach the gallery (they stop at ${landing.x},${landing.y})`);
        const arrive = { x: g.x + down.x, y: g.y + down.y };
        if (arrive.x !== landing.x || arrive.y !== landing.y) problems.push(`${at(gallery)}: the stairs down meet the gallery at ${arrive.x},${arrive.y}, not where the flight ends (${landing.x},${landing.y})`);
      }
    }
    // Every room can be walked to from a way into the building
    const ids = new Set(rooms.map((r) => r.id));
    const start = rooms.filter((r) => r.gateway || r.layout!.assets.some((a) => a.kind === "exit" || a.kind === "secret"));
    const seen = new Set(start.map((r) => r.id));
    const queue = [...seen];
    while (queue.length) {
      const id = queue.pop()!;
      for (const p of world.paths) {
        const other = p.from === id ? p.to : p.to === id ? p.from : undefined;
        if (other && ids.has(other) && !seen.has(other)) {
          seen.add(other);
          queue.push(other);
        }
      }
    }
    for (const room of rooms) if (!seen.has(room.id) && formOf(room) !== "roof") problems.push(`${at(room)}: no path leads to it from a way into the building`);
    // And walked, as the map lets a player walk it: every room reached and every way in each room usable
    problems.push(...walkBuilding(world, building.id).problems);
  }
  return problems;
}

// A building walked the way the map (LocalMap) lets a player walk it, from every way in from outside (a door to the street, a
// secret way, the ladder to a roof): over the squares of a room that stand and have nothing standing on them that blocks, a step
// at a time (never across the well of a switchback, canStep), through a door from its own square, up or down stairs from the
// squares they are taken from (stairsApproach), arriving at the way back (arrivalSquares, else the open square nearest). Locked
// and hidden ways count as passable (they can be opened and found); a pit is only fallen into. Returns the rooms reached and,
// in words, any room that cannot be walked to and any way in a reached room that cannot be.
export function walkBuilding(world: World, buildingId: string): { reached: Set<string>; problems: string[] } {
  const building = world.areas[buildingId];
  const rooms = childrenOf(world, buildingId).filter((a) => a.kind === "room" && a.layout);
  const ids = new Set(rooms.map((a) => a.id));
  const at = (r: Area) => `${building?.type} ${buildingId} / ${r.name} [${r.id}]`;
  const free = (l: RoomLayout, x: number, y: number) =>
    x >= 0 && y >= 0 && x < l.width && y < l.height && standsAt(l, x, y) && !l.assets.some((a) => !a.side && a.blocks && a.x <= x && x < a.x + a.w && a.y <= y && y < a.y + a.h);
  const reached = new Map<string, Set<string>>();
  const queue: [Area, number, number][] = [];
  const enter = (room: Area, x: number, y: number) => {
    const set = reached.get(room.id) ?? new Set<string>();
    reached.set(room.id, set);
    if (set.has(`${x},${y}`)) return;
    set.add(`${x},${y}`);
    queue.push([room, x, y]);
  };
  // (the map's nearest open square to where someone should stand: in rings round it)
  const nearest = (l: RoomLayout, want: { x: number; y: number }) => {
    for (let ring = 0; ring < 60; ring++) {
      for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === ring && free(l, want.x + dx, want.y + dy)) return { x: want.x + dx, y: want.y + dy };
      }
    }
    return undefined;
  };
  const arrive = (room: Area, from: Area, last: { x: number; y: number }) => {
    const l = room.layout!;
    const spot = arrivalSquares(l, from.id, last).find((q) => free(l, q.x, q.y)) ?? nearest(l, { x: last.x - l.x, y: last.y - l.y });
    if (spot) enter(room, spot.x, spot.y);
  };
  for (const room of rooms) {
    const l = room.layout!;
    for (const a of l.assets) if ((a.kind === "exit" || a.kind === "secret") && !ids.has(a.to ?? "") && free(l, a.x, a.y)) enter(room, a.x, a.y);
  }
  // The squares a way is taken from: its own (a door), the foot of stairs nobody stands on (or beside them, where the foot is not open)
  const goalsOf = (l: RoomLayout, a: RoomAsset) => (a.kind === "stairs" ? stairsGoals(a, (x, y) => free(l, x, y)) : [{ x: a.x, y: a.y }]);
  while (queue.length) {
    const [room, x, y] = queue.pop()!;
    const l = room.layout!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [nx, ny] = [x + dx, y + dy];
      if (free(l, nx, ny) && canStep(l, { x, y }, { x: nx, y: ny })) enter(room, nx, ny);
    }
    for (const a of l.assets) {
      const target = world.areas[a.to ?? ""];
      if (!target?.layout || !ids.has(target.id) || formOf(target) === "pit" || !["door", "exit", "secret", "stairs"].includes(a.kind)) continue;
      if (!goalsOf(l, a).some((q) => q.x === x && q.y === y)) continue;
      arrive(target, room, { x: l.x + x, y: l.y + y });
    }
  }
  const problems: string[] = [];
  for (const room of rooms) {
    if (formOf(room) === "pit") continue;
    const set = reached.get(room.id);
    if (!set) {
      problems.push(`${at(room)}: cannot be walked to from a way into the building`);
      continue;
    }
    const l = room.layout!;
    for (const a of l.assets) {
      if (!["door", "stairs"].includes(a.kind) || !ids.has(a.to ?? "") || formOf(world.areas[a.to!]) === "pit") continue;
      if (!goalsOf(l, a).some((q) => set.has(`${q.x},${q.y}`))) problems.push(`${at(room)}: ${a.kind} "${a.name}" (to ${world.areas[a.to!].name}) cannot be walked to`);
    }
  }
  return { reached: new Set(reached.keys()), problems };
}

// Add an empty area inside another. It is joined to its nearest neighbour, so it can be reached.
export function addArea(world: World, parentId: string, fields: { name: string; type?: string; description?: string }): EditResult {
  const parent = world.areas[parentId];
  if (!parent) return { world, error: "That area does not exist." };
  const kind = AREA_KINDS[AREA_KINDS.indexOf(parent.kind) + 1];
  if (!kind) return { world, error: "A room cannot contain other areas." };
  if (kind === "region") return { world, error: "Regions come from the travel tables and cannot be added." };
  if (!fields.name.trim()) return { world, error: "A name is needed." };
  const next = copyOf(world);
  const siblings = childrenOf(next, parentId);
  const angle = siblings.length * 2.4;
  const reach = { region: 14, system: 10, planet: 6, settlement: 14, building: 6, room: 4 }[kind as Exclude<AreaKind, "galaxy">] ?? 6;
  const area: Area = {
    id: nextId(next, "a"), kind, parentId, name: fields.name.trim(), type: fields.type?.trim() || kind, description: fields.description ?? "",
    tags: [], danger: 0, occupants: [], ships: [], loot: [], faction: parent.faction,
    gateway: siblings.length === 0 || kind === "planet",
    position: { x: Math.round(Math.cos(angle) * reach * (1 + siblings.length / 4)), y: 0, z: Math.round(Math.sin(angle) * reach * (1 + siblings.length / 4)) },
  };
  next.areas[area.id] = area;
  // Systems join the hyperlane network at the nearest system anywhere; other areas join a sibling
  const neighbours = kind === "system" ? Object.values(next.areas).filter((a) => a.kind === "system" && a.id !== area.id) : siblings;
  const nearest = [...neighbours].sort((a, b) => distance(area, a) - distance(area, b))[0];
  if (nearest) addPath(next, nearest, area, { hyperlane: "Hyperlane", sublight: "Sublight lane", route: "Route", street: "Street", door: "Door" }[PATH_KIND[kind]!], "");
  return { world: next };
}

// Remove an area and all it contains. Its neighbours are joined to each other so nothing is cut off.
export function removeArea(world: World, id: string): EditResult {
  const area = world.areas[id];
  if (!area) return { world, error: "That area does not exist." };
  if (area.kind === "galaxy" || area.kind === "region") return { world, error: "Regions come from the travel tables and cannot be removed." };
  const next = copyOf(world);
  const doomed = new Set<string>();
  const collect = (areaId: string) => {
    doomed.add(areaId);
    childrenOf(next, areaId).forEach((c) => collect(c.id));
  };
  collect(id);
  if (doomed.has(next.startId)) return { world, error: "The party's starting place is inside this area. Move the start first." };
  const neighbours = next.paths.filter((p) => p.from === id || p.to === id).map((p) => next.areas[p.from === id ? p.to : p.from]);
  const template = next.paths.find((p) => p.from === id || p.to === id);
  next.paths = next.paths.filter((p) => !doomed.has(p.from) && !doomed.has(p.to));
  doomed.forEach((areaId) => delete next.areas[areaId]);
  indexes.delete(next);
  for (let i = 1; i < neighbours.length; i++) addPath(next, neighbours[0], neighbours[i], template?.label ?? "Path", template?.travel ?? "");
  const siblings = childrenOf(next, area.parentId!);
  if (area.gateway && siblings.length && !siblings.some((s) => s.gateway)) siblings[0].gateway = true;
  const problems = validateWorld(next);
  return problems.length ? { world, error: `Removing ${area.name} would break the map: ${problems[0]}` } : { world: next };
}

// Join two areas of the same kind (and, except for systems, in the same parent) with a path
export function connectAreas(world: World, fromId: string, toId: string, fields: { label?: string; travel?: string; locked?: number; hidden?: boolean } = {}): EditResult {
  const from = world.areas[fromId];
  const to = world.areas[toId];
  if (!from || !to) return { world, error: "That area does not exist." };
  const kind = PATH_KIND[from.kind];
  if (!kind || from.kind !== to.kind) return { world, error: `A ${from.kind} and a ${to.kind} cannot be joined directly.` };
  if (from.kind !== "system" && from.parentId !== to.parentId) return { world, error: `${from.name} and ${to.name} are in different places; join the areas that contain them instead.` };
  if (fromId === toId || linked(world, fromId, toId)) return { world, error: "Those two are already joined." };
  const next = copyOf(world);
  const { label, travel, ...extra } = fields;
  addPath(next, next.areas[fromId], next.areas[toId], label || title(kind), travel ?? "", extra);
  return { world: next };
}

// Remove a path, unless that would leave part of the map unreachable
export function disconnectAreas(world: World, pathId: string): EditResult {
  const path = world.paths.find((p) => p.id === pathId);
  if (!path) return { world, error: "That path does not exist." };
  const next = copyOf(world);
  next.paths = next.paths.filter((p) => p.id !== pathId);
  const before = reachableFrom(world, world.startId).size;
  if (reachableFrom(next, next.startId).size < before) {
    return { world, error: `Removing the ${path.label} would cut off part of the map. Add another path first.` };
  }
  return { world: next };
}

// Make an area a gateway of its parent, or stop it being one (a parent keeps at least one)
export function setGateway(world: World, id: string, gateway: boolean): EditResult {
  const area = world.areas[id];
  if (!area || !area.parentId) return { world, error: "That area does not exist." };
  const next = copyOf(world);
  next.areas[id].gateway = gateway;
  const problems = validateWorld(next);
  return problems.length ? { world, error: problems[0] } : { world: next };
}

// Start the party somewhere else
export function setStart(world: World, id: string): EditResult {
  if (!world.areas[id] || ["galaxy", "region"].includes(world.areas[id].kind)) return { world, error: "The party cannot start there." };
  const next = copyOf(world);
  next.startId = id;
  const problems = validateWorld(next);
  return problems.length ? { world, error: problems[0] } : { world: next };
}
