// Living with a ship: passage, berths, crew stations, heists aboard, repairs and parts.
import { standing } from "./footprint";
import { shipModEffects, shipModNamed, equipmentCost, type EnhancedShipPart, type PartsPlace, type ShipPart } from "./shipyard";
import { hasInterior, hullNameOf, shipFactionOf, shipInteriorOf } from "./starshipInterior";
import { type Occupant, type Ship, type Area, type World, childrenOf, trailOf, ancestor, type RoomAsset, type RoomLayout, type Crime, type HeistStage, type Heist } from "./worldModel";
import { SHIP_SIZE_ORDER } from "./starships";
import { SHIP_STOREYS, visitorBerthSizes, type Exit, hashOf, unitOf } from "./roomLayout";
import { holdsShips } from "./districts";
import { tripFuel, tripMinutes, LEAVE, exitsOf, type PartyShip, hasPort, type Hangar, hangarsOf } from "./travel";
import { type Standing, factionAt, marketAt } from "./trade";

// ---------------------------------------------------------------------------------------------
// Passage off world (house rule: the books price no fares). A ticket agent at a port sells a berth
// on a liner to any planet the lanes reach, at the fuel the trip burns at a Medium ship's price
// (see passageFare) and half an hour's wait for boarding. A smuggler in the port takes a passenger
// for 60% of that, no questions, but the customs scan must be fooled (Deception) or the party is
// reported for trespass; slipping aboard a freighter's hold unseen (Stealth) costs nothing and, if
// missed, a fine and the same report. All of them leave the party in orbit of the world they choose.
// ---------------------------------------------------------------------------------------------

export interface PassageOffer {
  to: string;
  name: string;
  system: string;
  fare: number;
  minutes: number;
}

export const SMUGGLER_SHARE = 0.6;
export const BOARDING_MINUTES = 30;
export const passageCheckDC = (kind: "smuggler" | "stowaway", law: number) => (kind === "smuggler" ? 10 : 12) + 2 * law;
export const stowawayFine = (law: number) => 50 * Math.max(1, law);

export function passageOffers(world: World, settlementId: string, rate: number, limit = 8): PassageOffer[] {
  const planet = ancestor(world, settlementId, "planet");
  if (!world.areas[settlementId]) return [];
  // A port that is not the planet's gateway has no take-off of its own: the liner lifts from the planet's
  // orbit and a shuttle goes up to it first (an hour, free like every shuttle)
  const direct = exitsOf(world, settlementId).some((e) => e.needsShip);
  const start = direct || !planet ? settlementId : planet.id;
  const previous = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  const found: string[] = [];
  while (queue.length && found.length < limit * 2) {
    const current = queue.shift()!;
    for (const exit of exitsOf(world, current)) {
      if (!exit.needsShip || previous.has(exit.to)) continue;
      previous.set(exit.to, current);
      queue.push(exit.to);
      if (world.areas[exit.to]?.kind === "planet" && exit.to !== planet?.id) found.push(exit.to);
    }
  }
  return found.slice(0, limit).map((id) => {
    const steps: string[] = [];
    for (let at: string | null = id; at; at = previous.get(at) ?? null) steps.unshift(at);
    let fare = 0;
    let minutes = BOARDING_MINUTES + (direct || !planet ? 0 : 60);
    for (let i = 1; i < steps.length; i++) {
      const exit = exitsOf(world, steps[i - 1]).find((e) => e.to === steps[i]);
      if (!exit) continue;
      fare += passageFare(exit, rate);
      minutes += tripMinutes(exit, 1);
    }
    return { to: id, name: world.areas[id].name, system: ancestor(world, id, "system")?.name ?? "", fare: Math.max(10, fare), minutes };
  });
}
// Whether a ship of a size can put down on a world (the user, 2026-11-09: Huge and Gargantuan ships stay in orbit)
export const shipLands = (size: string) => size !== "Huge" && size !== "Gargantuan";
// The storeys a hangar stands for the ships that berth in it (a berth kept free for visitors counts as a ship of its size)
export function hangarStoreys(room: Pick<Area, "ships"> & Partial<Pick<Area, "tags">>): number {
  const sizes = [...room.ships.map((s) => s.size), ...visitorBerthSizes(room)];
  return Math.max(1, ...sizes.map((size) => SHIP_STOREYS[size] ?? 2));
}
export const visitorBerths = (room: Partial<Pick<Area, "tags">>): number => visitorBerthSizes(room).length;

const DECK_SIZE: Record<string, [number, number]> = { Tiny: [5, 3], Small: [10, 6], Medium: [16, 9], Large: [26, 13], Huge: [38, 19], Gargantuan: [52, 26] };
export const deckIdOf = (shipId: string) => `deck-${shipId}`;
export const shipBuildingIdOf = (shipId: string) => `ship-${shipId}`;
export const STATION = "station:";

// The deck of a ship: stations at the bow, bunks and a table amidships, cargo and engines aft
export function shipDeck(ship: Pick<Ship, "id" | "size">): RoomLayout {
  const [W, H] = DECK_SIZE[ship.size] ?? DECK_SIZE.Small;
  const rank = Math.max(0, SHIP_SIZE_ORDER.indexOf(ship.size));
  const assets: RoomAsset[] = [];
  let n = 0;
  const mid = Math.floor(H / 2);
  const add = (name: string, x: number, y: number, w = 1, h = 1, extra: Partial<RoomAsset> = {}) =>
    assets.push({ id: `${ship.id}-d${++n}`, kind: "furniture", name, x, y, w, h, blocks: true, cover: true, ...extra });
  // The stations stand against the bow wall, one above the next, each reached from the west; the ramp is at the stern with a clear floor
  // beside it. No two pieces touch only at a corner and no pocket of floor is shut in (tests/world/decks.test.ts walks every size)
  add("Pilot's seat", W - 2, mid, 1, 1, { ref: `${STATION}helm`, cover: false });
  add("Boarding ramp", 0, mid, 1, 1, { ref: `${STATION}ramp`, cover: false });
  if (H >= 5) {
    add("Navigation console", W - 2, Math.max(0, mid - 2), 1, 1, { ref: `${STATION}nav` });
    add("Gunnery seat", W - 2, Math.min(H - 1, mid + 2), 1, 1, { ref: `${STATION}guns` });
  }
  if (rank >= 2) {
    add("Co-pilot's seat", W - 2, mid - 1, 1, 1, { ref: `${STATION}copilot`, cover: false });
    add("Bunk", 4, 0, 2, 1);
    add("Bunk", 7, 0, 2, 1);
    add("Table", Math.floor(W / 2), mid - 3 >= 1 ? mid - 3 : 1, 2, 1, { cover: true });
    add("Reactor core", 1, 0, 2, 2, { ref: `${STATION}engines` });
    add("Crate stack", 1, H - 2, 2, 2);
  } else if (rank === 1) {
    add("Bunk", 4, 0, 2, 1);
    add("Power coupling", 1, 0, 1, 1, { ref: `${STATION}engines` });
    add("Crate stack", 2, H - 2, 2, 2);
  } else {
    // (the Tiny deck is 5 by 3: the coupling beside the ramp, so neither shuts in a corner)
    add("Power coupling", 1, mid, 1, 1, { ref: `${STATION}engines` });
  }
  if (rank >= 3) {
    for (let i = 0; i < Math.min(4, rank); i++) add("Bunk", 11 + (i % 2) * 3, i < 2 ? 0 : H - 1, 2, 1);
    add("Medical bed", Math.floor(W / 2) + 3, 0, 2, 1);
    add("Gunnery seat", W - 6, 1, 1, 1, { ref: `${STATION}guns` });
    add("Gunnery seat", W - 6, H - 2, 1, 1, { ref: `${STATION}guns` });
    add("Crate stack", 4, H - 2, 2, 2);
    add("Crate stack", 7, H - 2, 2, 2);
  }
  return { x: 0, y: 0, width: W, height: H, assets };
}

// ---------------------------------------------------------------------------------------------
// Crew (house rule; the books give crew actions, not who sits where). The seats of a ship are the
// stations on its deck: the helm, the co-pilot's seat, navigation, engineering and the gunnery seats
// (one on a small ship, up to three on a large one). The character flies the ship from wherever
// they sit and takes the helm's action; each other living party member (not a beast) seated at a
// station gives the ship one more action in a ship fight, and each one at a gunnery seat is a
// gunner, whose shots are not made from the helm (see shipFire). A ship whose crew was never
// assigned is crewed by the first companions in the party order, gunnery seats first.
// ---------------------------------------------------------------------------------------------

export interface Seat {
  id: string; // the deck asset's id
  name: string;
  station: string; // helm, copilot, nav, guns, engines
}

export function seatsOf(layout: RoomLayout | undefined): Seat[] {
  return (layout?.assets ?? []).filter((a) => a.ref?.startsWith(STATION) && a.ref !== `${STATION}ramp`).map((a) => ({ id: a.id, name: a.name, station: a.ref!.slice(STATION.length) }));
}

export interface CrewMember {
  id: string; // "self" for the character
  hp: number;
  kind?: string;
}

// Who is seated where, which of them count, and what that gives a ship fight
export function crewOf(seats: Seat[], assigned: Record<string, string> | undefined, members: CrewMember[]): { seated: Record<string, string>; crew: number; gunners: number } {
  const alive = (id: string) => members.some((m) => m.id === id && m.hp > 0 && m.kind !== "beast");
  let seated: Record<string, string> = {};
  if (assigned) {
    for (const seat of seats) if (assigned[seat.id] && alive(assigned[seat.id])) seated[seat.id] = assigned[seat.id];
  } else {
    // Companions in order, gunnery seats first, up to four
    const free = members.filter((m) => m.id !== "self" && m.hp > 0 && m.kind !== "beast").map((m) => m.id);
    const order = [...seats.filter((x) => x.station === "guns"), ...seats.filter((x) => x.station !== "guns" && x.station !== "helm")];
    order.forEach((seat, i) => {
      if (free[i] && i < 4) seated[seat.id] = free[i];
    });
  }
  // The helm's action is the base one; every other seat gives one, and the character gives one only when someone else flies
  const helm = seats.find((x) => x.station === "helm");
  const flying = helm ? seated[helm.id] : undefined;
  const counted = Object.entries(seated).filter(([seatId, id]) => {
    const seat = seats.find((x) => x.id === seatId);
    if (!seat || seat.station === "helm") return false;
    return id !== "self" || (!!flying && flying !== "self");
  });
  return { seated, crew: Math.min(4, counted.length), gunners: counted.filter(([seatId]) => seats.find((x) => x.id === seatId)?.station === "guns").length };
}

// The ship's own building and its inside (made on the first boarding; `from` is the room it was boarded from, so that the party steps back out where it came
// in). A ship with more than a cockpit (hasInterior: a Small shuttle, Medium and up) has the plan of starshipInterior.ts, a building of several decks whose
// boarding room is `deckIdOf` (made again if the ship was boarded before the plans: the ship's building carries the tag `interior:` and its version); the others
// have the one deck of shipDeck.
// (2: the plan follows the hull's outline, shared/art/shipHulls.json; the building's tag `hull:` names the kit hull)
export const INTERIOR_VERSION = 2;
export function boardShip(world: World, ship: Pick<Ship, "id" | "name" | "size" | "role"> & Partial<Pick<Ship, "owner">>, berthId: string, from?: string): { world: World; deckId: string } {
  const deckId = deckIdOf(ship.id);
  const buildingId = shipBuildingIdOf(ship.id);
  const parent = world.areas[berthId];
  const areas = { ...world.areas };
  const base = { description: "", danger: 0, occupants: [], ships: [], loot: [], position: parent?.position ?? { x: 0, y: 0, z: 0 } };
  const faction = shipFactionOf(ship.owner);
  const old = areas[deckId];
  const tagsOf = (extra: string[]) => [`ship:${ship.id}`, `kit:${faction}`, ...extra];
  // (made again too when the ship now takes another kit hull: a captured ship whose owner, and so its maker, changed)
  const hullWas = areas[buildingId]?.tags.find((t) => t.startsWith("hull:"))?.slice(5);
  const fresh = !areas[buildingId]?.tags.includes(`interior:${INTERIOR_VERSION}`) || (!!hullWas && hasInterior(ship) && hullWas !== hullNameOf(ship));
  const building: Area = { ...base, ...(areas[buildingId] ?? {}), id: buildingId, kind: "building", name: ship.name, parentId: berthId, type: "starship", tags: tagsOf(hasInterior(ship) ? [`interior:${INTERIOR_VERSION}`, ...(fresh ? [] : (areas[buildingId]?.tags ?? []).filter((t) => t.startsWith("hull:") || t.startsWith("dropped:")))] : []), description: `The ${ship.role.toLowerCase()} ${ship.name}.` } as Area;
  areas[buildingId] = building;
  let paths = world.paths;
  const comeFrom = from ? [`from:${from}`] : (old?.tags ?? []).filter((t) => t.startsWith("from:"));
  if (hasInterior(ship)) {
    if (fresh) {
      // (the rooms of an earlier plan, and their passages, go)
      for (const a of Object.values(areas)) if (a.parentId === buildingId) delete areas[a.id];
      paths = paths.filter((p) => !p.id.startsWith(`${buildingId}-p`));
      const built = shipInteriorOf(ship, buildingId, deckId, hashOf(`${world.seed}|${ship.id}`));
      // (the hull whose outline the plan follows: the map draws its outline round the decks)
      // (and the decks of it the plan left out, which the map does not draw: `dropped:` the deck numbers, from 0)
      if (built.plan.hullName) building.tags = [...building.tags, `hull:${built.plan.hullName}`, ...(built.plan.dropped?.length ? [`dropped:${built.plan.dropped.join(",")}`] : [])];
      for (const room of built.rooms) areas[room.id] = room;
      paths = [...paths, ...built.paths];
    }
    const entry = areas[deckId];
    areas[deckId] = { ...entry, tags: [...entry.tags.filter((t) => !t.startsWith("from:")), ...comeFrom] };
  } else {
    areas[deckId] = {
      ...base, ...(old ?? {}),
      id: deckId, kind: "room", name: `${ship.name}, main deck`, parentId: buildingId, type: "deck",
      tags: [`ship:${ship.id}`, ...comeFrom],
      // (a deck is a fixed plan for its size, laid out again each boarding so that a world saved with an older plan, one that shut a corner in, is mended)
      layout: shipDeck(ship),
    } as Area;
  }
  return { world: { ...world, areas, paths }, deckId };
}

// The stations of a ship (the seats of every room of its inside, helm first), and the ship a room is aboard
const STATION_ORDER = ["helm", "copilot", "nav", "guns", "engines"];
export function seatsOfShip(world: World, shipId: string): Seat[] {
  const seats = childrenOf(world, shipBuildingIdOf(shipId)).flatMap((room) => seatsOf(room.layout));
  return seats.sort((p, q) => STATION_ORDER.indexOf(p.station) - STATION_ORDER.indexOf(q.station));
}
export const aboardShipId = (area: Pick<Area, "kind" | "tags"> | null | undefined): string | undefined => (area?.kind === "room" ? area.tags.find((t) => t.startsWith("ship:"))?.slice(5) : undefined);

// The ship has flown: its building stands where it now is
export function moveShipInterior(world: World, shipId: string, berthId: string): World {
  const building = world.areas[shipBuildingIdOf(shipId)];
  if (!building || !world.areas[berthId]) return world;
  return { ...world, areas: { ...world.areas, [building.id]: { ...building, parentId: berthId } } };
}

// Where the ramp leads: the room the ship was boarded from if it still stands in that settlement
export function rampLeadsTo(world: World, shipId: string, hangar?: string): string | undefined {
  const deck = world.areas[deckIdOf(shipId)];
  const building = world.areas[shipBuildingIdOf(shipId)];
  const berth = building?.parentId ? world.areas[building.parentId] : undefined;
  if (!deck || !berth || berth.kind !== "settlement") return undefined;
  // Into the hangar it put down in
  const landed = hangar ? childrenOf(world, hangar).find((r) => r.kind === "room" && holdsShips(r)) : undefined;
  if (landed && trailOf(world, landed.id).some((a) => a.id === berth.id)) return landed.id;
  const from = deck.tags.find((t) => t.startsWith("from:"))?.slice(5);
  if (from && world.areas[from] && trailOf(world, from).some((a) => a.id === berth.id)) return from;
  const bay = childrenOf(world, berth.id).filter((b) => b.kind === "building").flatMap((b) => childrenOf(world, b.id)).find((r) => r.kind === "room" && holdsShips(r));
  return bay?.id ?? berth.id;
}

// Every take-off, landing and jump the ship can make from where it stands. A port that is not its
// planet's gateway still lifts off to the orbit. A Huge or Gargantuan ship (`size`) is offered no
// landing: it stays in orbit (shipLands).
export function helmExits(world: World, berthId: string, size?: string): Exit[] {
  const area = world.areas[berthId];
  if (!area) return [];
  const out = exitsOf(world, berthId).filter((e) => e.needsShip && (!size || shipLands(size) || world.areas[e.to]?.kind !== "settlement"));
  if (area.kind === "settlement" && !out.some((e) => e.via === "leave")) {
    const planet = ancestor(world, berthId, "planet");
    if (planet) out.unshift({ to: planet.id, via: "leave", label: LEAVE.settlement!, travel: "", needsShip: true, fuel: tripFuel("surface") });
  }
  return out;
}
export type HeistHow = "bribe" | "forge" | "slice" | "intimidate" | "charm" | "fight" | "unlock";
export type HeistEnd = "stolen" | "lifted" | "caught" | "abandoned";

export const HEIST_COUNTDOWN = 45; // minutes from the terminal being sliced to take-off
export const HEIST_MINUTES: Record<HeistStage, number> = { customs: 5, terminal: 10, guards: 10, lockout: 10 };
export const heistDC = (stage: HeistStage, law: number) => (stage === "lockout" ? 12 : 10) + law;
export const bribeCost = (value: number, law: number) => Math.round(value * 0.02 * (law + 1));
export const heistLifted = (heist: Heist, minute: number) => heist.takeoffAt !== undefined && minute >= heist.takeoffAt;

// A heist on a ship at a place, or nothing when the ship is an enemy's or not there
export function startHeist(world: World, shipId: string, areaId: string): Heist | null {
  const ship = world.areas[areaId]?.ships.find((s) => s.id === shipId);
  if (!ship || ship.owner === world.antagonist) return null;
  return { shipId, shipName: ship.name, value: ship.value, areaId, stage: "customs", fails: 0 };
}

// One attempt at the stage the heist is on, made once its minutes have passed (`minute` is the time
// after them). Returns the heist as it now stands (none when it has ended), and the crime to report.
export function heistStep(heist: Heist, how: HeistHow, success: boolean, minute: number): { heist?: Heist; ended?: HeistEnd; crime?: Crime } {
  // Getting the lockout open as the clock runs out still counts: the party is aboard before it lifts
  const aboard = heist.stage === "lockout" && success;
  if (!aboard && heistLifted(heist, minute)) return { ended: "lifted", crime: "theft" };
  const next = (stage: HeistStage, extra: Partial<Heist> = {}): { heist: Heist } => ({ heist: { ...heist, stage, ...extra } });
  const failed = (crime: Crime): { heist?: Heist; ended?: HeistEnd; crime?: Crime } => {
    const fails = heist.fails + 1;
    return fails >= 4 ? { ended: "caught", crime } : { heist: { ...heist, fails }, crime };
  };
  if (heist.stage === "customs") {
    if (success) return next("terminal");
    return failed("trespass");
  }
  if (heist.stage === "terminal") {
    if (success) return next("guards", { takeoffAt: minute + HEIST_COUNTDOWN });
    return failed("theft");
  }
  if (heist.stage === "guards") {
    if (how === "fight") return success ? next("lockout") : { ended: "caught", crime: "assault" };
    if (success) return next("lockout");
    return failed("assault");
  }
  if (success) return { ended: "stolen", crime: "heinous" };
  return failed("theft");
}

// Takes a ship out of the place it stands in, for the party (see Ship in the party's starships)
export function takeShip(world: World, shipId: string): { world: World; ship?: Ship; at?: string } {
  const at = Object.values(world.areas).find((a) => a.ships.some((s) => s.id === shipId));
  if (!at) return { world };
  const ship = at.ships.find((s) => s.id === shipId);
  return { world: updateArea(world, at.id, { ships: at.ships.filter((s) => s.id !== shipId) }).world, ship, at: at.id };
}
// Whether the party may put down in a hangar: the royal one only by invitation
export function hangarOpen(world: World, hangar: Hangar, standing: Standing | undefined): { open: boolean; reason: string } {
  if (hangar.kind !== "royal") return { open: true, reason: "" };
  const faction = factionAt(world, hangar.buildingId);
  const renown = faction ? standing?.renown[faction] ?? 0 : 0;
  return renown >= 3 ? { open: true, reason: "" } : { open: false, reason: `By invitation only: it takes renown of 3 or more with ${faction ?? "the ruler"}.` };
}
// Whether a port has a hangar that sells fuel (otherwise any port does, as before hangars)
export const sellsFuelAt = (world: World, settlementId: string) => hangarsOf(world, settlementId).some((h) => h.services.includes("refuel"));

// House rule: mending a hull costs 10 credits a hull point for a Tiny ship, 20 for a Small, and so on up the sizes
export const repairPrice = (missing: number, size: string) => Math.max(0, Math.ceil(missing)) * 10 * (1 + Math.max(0, SHIP_SIZE_ORDER.indexOf(size)));

// What the outfitter of the upgrade showroom has in stock (house rule): a dozen pieces of starship
// equipment picked by who the outfitter is, always an armor, a shield, a reactor, a power coupling and a
// hyperdrive when the data has them
const FITTED_ONCE = ["Armor", "Shield", "Reactor", "PowerCoupling", "Hyperdrive"];
export function outfitterStock<T extends { name: string; type: string; cost: number }>(rows: T[], outfitterId: string): T[] {
  const sellable = rows.filter((e) => e.cost > 0 && e.type !== "Ammunition");
  const pick = (type: string, n: number) => sellable.filter((e) => e.type === type).sort((a, b) => unitOf(`${outfitterId}|${a.name}`) - unitOf(`${outfitterId}|${b.name}`)).slice(0, n);
  return [...FITTED_ONCE.flatMap((type) => pick(type, 2)), ...pick("Weapon", 6)].sort((a, b) => a.cost - b.cost);
}
// Where a trader sells ship parts (shipyard.ts `partsStock`): a scrapyard's dealer sells salvage, the outfitter of a shipyard's showroom
// (or its mechanic) new parts; nobody else
export function partsPlaceAt(world: World, trader: Occupant, placeId: string, day: number): PartsPlace | undefined {
  const building = ancestor(world, placeId, "building");
  const kind = trader.trade === "salvage" ? "salvage" : building?.type === "shipyard" && ["starship outfitter", "mechanic"].includes(trader.role) ? "yard" : undefined;
  if (!kind) return undefined;
  const market = marketAt(world, placeId);
  const region = ancestor(world, placeId, "region");
  const settlement = market.settlement;
  return {
    seed: trader.id, day, kind,
    region: region?.type && region.type !== "region" ? region.type : region?.name ?? "",
    settlementType: settlement?.type ?? "outpost",
    law: market.law,
    hasPort: !!settlement && hasPort(world, settlement.id),
    factor: market.regionFactor * market.settlementFactor,
  };
}

// Fitting a piece of equipment (house rule): armor, shield, reactor, power coupling and hyperdrive replace the one of
// their type, which is taken in part exchange for half its cost; weapons are added, to four at most
export function fitting<T extends { name: string; type: string; cost: number }>(equipment: string[], item: T, rows: T[]): { equipment: string[]; price: number; error?: string } {
  const type = (name: string) => rows.find((r) => r.name === name)?.type;
  if (equipment.includes(item.name)) return { equipment, price: 0, error: `${item.name} is already fitted.` };
  if (FITTED_ONCE.includes(item.type)) {
    const old = equipment.find((n) => type(n) === item.type);
    const credit = old ? Math.floor((rows.find((r) => r.name === old)?.cost ?? 0) / 2) : 0;
    return { equipment: [...equipment.filter((n) => n !== old), item.name], price: Math.max(0, item.cost - credit) };
  }
  if (item.type === "Weapon" && equipment.filter((n) => type(n) === "Weapon").length >= 4) return { equipment, price: 0, error: "The ship carries four weapons already." };
  return { equipment: [...equipment, item.name], price: item.cost };
}

// Fitting a part to a ship (2026-10-21; Starships of the Galaxy, chapters 4 and 5): a modification goes in (a weapon system on the weapon
// named); a piece of equipment replaces the one of its kind (armor, shield, reactor, power coupling, hyperdrive), or takes a free
// hardpoint (a weapon: four stock hardpoints, house rule, and one more for each Hardpoint modification); an enhanced ship part replaces
// the enhanced one of its slot. What comes out goes back to the hold as a part, worth its material cost.
export function fitShipPart(
  ship: Ship,
  part: ShipPart,
  rows: { name: string; type: string; cost: number; weaponCategory?: string }[],
  weapon?: string,
): { ship: Ship; returned: ShipPart[]; error?: string } {
  const returned: ShipPart[] = [];
  const back = (name: string, kind: ShipPart["kind"], extra: Partial<ShipPart> = {}): ShipPart => ({ id: `part-${ship.id}-${name}-${(ship.equipment.length + (ship.mods ?? []).length).toString(36)}`, kind, name, worth: 0, ...extra });
  if (part.kind === "mod") {
    const row = shipModNamed(part.name);
    if (!row) return { ship, returned, error: `${part.name} is not a modification of the book.` };
    const next: Ship = { ...ship, mods: [...(ship.mods ?? []), { name: row.name, ...(weapon ? { weapon } : {}) }] };
    // A hyperdrive slot comes with a class 15 hyperdrive
    const hyper = shipModEffects(row).hyperdrive;
    if (hyper && !next.hyperdriveClass) next.hyperdriveClass = hyper.replace(/^Class\s*/i, "");
    return { ship: next, returned };
  }
  if (part.kind === "enhanced") {
    const e = { ...(ship.enhanced ?? {}), weapons: { ...(ship.enhanced?.weapons ?? {}) } };
    const fitted = { name: part.name, bonus: part.bonus ?? 0 };
    const old = (p: EnhancedShipPart | undefined, type: string) => p && returned.push(back(p.name, "enhanced", { type, bonus: p.bonus, worth: part.worth }));
    if (part.type === "ShipArmor") { old(e.armor, "ShipArmor"); e.armor = fitted; }
    else if (part.type === "ShipShield") { old(e.shield, "ShipShield"); e.shield = fitted; }
    else {
      const on = weapon ?? ship.equipment.find((n) => rows.find((r) => r.name === n)?.type === "Weapon");
      if (!on) return { ship, returned, error: "The ship has no weapon for it." };
      old(e.weapons[on], "ShipWeapon");
      e.weapons[on] = fitted;
    }
    return { ship: { ...ship, enhanced: e }, returned };
  }
  const row = rows.find((r) => r.name === part.name);
  if (!row) return { ship, returned, error: `${part.name} is not starship equipment.` };
  const typeOf = (name: string) => rows.find((r) => r.name === name)?.type;
  if (row.type === "Weapon") {
    const weapons = ship.equipment.filter((n) => typeOf(n) === "Weapon").length;
    const max = 4 + (ship.mods ?? []).filter((m) => /^Hardpoint$/i.test(m.name)).length;
    if (weapons >= max) return { ship, returned, error: "No free hardpoint: install a Hardpoint modification first." };
    return { ship: { ...ship, equipment: [...ship.equipment, row.name] }, returned };
  }
  const old = ship.equipment.find((n) => typeOf(n) === row.type);
  if (old === row.name) return { ship, returned, error: `${row.name} is fitted already.` };
  if (old) {
    const oldRow = rows.find((r) => r.name === old)!;
    returned.push(back(old, "equipment", { type: oldRow.type, size: ship.size, worth: equipmentCost(oldRow, ship.size).material }));
  }
  const next: Ship = { ...ship, equipment: [...ship.equipment.filter((n) => n !== old), row.name] };
  if (row.type === "Hyperdrive") next.hyperdriveClass = row.name.match(/class\s*([\d.]+)/i)?.[1] ?? next.hyperdriveClass;
  return { ship: next, returned };
}

// The party's ship that can make a trip from here, or what stops them
export function shipForTrip(ships: PartyShip[] | undefined, hereId: string, exit: Exit): { ship?: PartyShip; reason: string } {
  const berthed = (ships ?? []).filter((ship) => ship.areaId === hereId);
  if (!berthed.length) return { reason: ships?.length ? "your ship is berthed elsewhere" : "you have no ship" };
  const fitted = berthed.filter((ship) => !exit.jump || !!ship.hyperdriveClass);
  if (!fitted.length) return { reason: "your ship has no hyperdrive" };
  const ship = fitted.find((candidate) => candidate.fuel >= (exit.fuel ?? 0)) ?? fitted.find(isLowFuel);
  return ship ? { ship, reason: "" } : { reason: "your ship is out of fuel" };
}

// LOW FUEL (house rule: the books give no rule for a ship that runs dry). A ship with no fuel left limps: it flies a trip on reserve
// power at LIMP_FACTOR times the time, and burns nothing. A tanker is called to it (`tankerCall`), and fills it to TANKER.units.
export const LIMP_FACTOR = 3;
export const isLowFuel = (ship: Pick<PartyShip, "fuel">) => ship.fuel <= 0;
// The fuel a trip leaves a ship with (a limping ship has none to burn)
export const fuelAfter = (ship: Pick<PartyShip, "fuel">, need: number) => Math.max(0, ship.fuel - need);
export const TANKER = { units: 2, hours: 4, callOut: 2 };
// What a tanker costs to a ship with no fuel: its call-out (in units of fuel at the depot's price), then the fuel it brings
export function tankerCall(price: number, capacity: number): { fee: number; units: number; minutes: number } {
  const units = Math.min(TANKER.units, capacity);
  return { fee: (TANKER.callOut + units) * price, units, minutes: TANKER.hours * 60 };
}

// House rule: the rules data has no price for a seat on someone else's ship. A fare is the fuel the
// trip burns at the price a Medium ship pays for it; the shuttle between surface and orbit is free.
export function passageFare(exit: Exit, fuelCost: number): number {
  return exit.via === "path" ? (exit.fuel ?? 1) * fuelCost : 0;
}

// ---------------------------------------------------------------------------------------------
// Editing (each returns a new world and keeps it sound; `error` says why nothing was changed)
// ---------------------------------------------------------------------------------------------

export interface EditResult {
  world: World;
  error?: string;
}

export const copyOf = (world: World): World => JSON.parse(JSON.stringify(world));

// Change an area's own fields: name, description, type, danger, faction, occupants, loot, ships
export function updateArea(world: World, id: string, changes: Partial<Omit<Area, "id" | "kind" | "parentId">>): EditResult {
  if (!world.areas[id]) return { world, error: "That area does not exist." };
  if (changes.name !== undefined && !changes.name.trim()) return { world, error: "A name is needed." };
  const next = copyOf(world);
  Object.assign(next.areas[id], changes);
  return { world: next };
}
