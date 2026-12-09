// Traffic, lifts and incidents in a settlement, and flying for hire (taxi, delivery, rings): moved out of index.ts on 2026-12-09, the user's go-ahead to split the giant files a
// piece at a time. The code is as it was. index.ts re-exports this file, so everything that imports these names from "@shared/logic" is unchanged; this file imports index.ts for
// the world, the law and the routines, as dogfight.ts and racing.ts do.
import { BUILDINGS, DAY, NIGHT_OWLS, SEARCH_STEP, ancestor, childrenOf, createRandom, findPath, formOf, isCivilian, lawAt, presenceIndex, responseFor, routeMinutes, searchNeighbours, settlementOf, unitOf, withPresence, type Area, type Crime, type Random, type Routine, type Squad, type World } from "./index";
import type { Vehicle } from "./partyGear";

// ---------------------------------------------------------------------------------------------
// Traffic, lifts and incidents (house rules; the books give none of this).
//  - The people who spend a day in another settlement (`Routine.outing`) go by a vehicle: a
//    speeder, an airspeeder, a mount, or a hauler for a merchant with goods. More of them go, and
//    merchants go every few days. The map shows them on their way (`Mover.vehicle`).
//  - A party that wants to go where someone is going can ask for a lift (`liftsBetween`): they
//    leave when the person does, and the fare is a few credits.
//  - Now and then one of the settlement's people does something against the law: steals, starts
//    a brawl, or takes a parked speeder (`rollIncident`). They hide somewhere in the settlement (a
//    carjacker takes the speeder to another one), and the constables search for them as they
//    would for the party: squads walk the rooms, question whoever is in them, and now and then get
//    a tip that sends them straight to the hiding place (`advanceIncidents`). The party can find
//    the culprit first and turn them in for a reward (`closeIncident`).
// ---------------------------------------------------------------------------------------------

// Gives the day trips of a settlement's people a vehicle, and sends more of them out (life 10)
export function addTraffic(world: World, settlement: Area, r: Random) {
  const elsewhere = childrenOf(world, settlement.parentId ?? "").filter((s) => s.kind === "settlement" && s.id !== settlement.id && ["city", "town", "outpost", "village", "station"].includes(s.type));
  for (const b of childrenOf(world, settlement.id).filter((x) => x.kind === "building")) {
    for (const room of childrenOf(world, b.id).filter((x) => x.kind === "room")) {
      for (const o of room.occupants) {
        const routine = o.routine;
        if (!routine) continue;
        if (!o.statBlock && !o.loadout.some((n) => /^commlink/i.test(n)) && r.chance(0.4)) o.loadout.push("Commlink");
        if (routine.outing) {
          routine.outing.by ??= outingVehicle(world, settlement, o.role, routine.outing.trip, r);
          continue;
        }
        if (!elsewhere.length || NIGHT_OWLS.includes(o.role) || o.disposition === "hostile" || !r.chance(o.role === "merchant" ? 0.4 : 0.15)) continue;
        const there = r.pick(elsewhere);
        const trip = routeMinutes(world, settlement.id, there.id) / 60;
        if (trip > 0 && trip <= 6) routine.outing = { at: there.id, every: o.role === "merchant" ? r.int(2, 4) : r.int(4, 7), phase: r.int(0, 6), trip: Math.max(0.5, Math.round(trip * 4) / 4), by: outingVehicle(world, settlement, o.role, Math.max(0.5, trip), r) };
      }
    }
  }
}

export function outingVehicle(world: World, settlement: Area, role: string, tripHours: number, r: Random): string {
  if (role === "merchant") return tripHours > 3 || r.chance(0.5) ? "hauler" : "speeder";
  const biome = ancestor(world, settlement.id, "planet")?.type ?? "";
  if (/desert|ice|forest|jungle|swamp|temperate/i.test(biome) && tripHours <= 3 && r.chance(0.35)) return "mount";
  return tripHours > 3 && r.chance(0.7) ? "airspeeder" : "speeder";
}

export interface Lift {
  id: string;
  who: string;
  whoId: string;
  vehicle: string;
  departs: number; // the minute they set out
  minutes: number; // from now to arriving: the wait and the journey
  fare: number;
}

// Lifts the people of the settlements offer between two of them, leaving within ten hours
export function liftsBetween(world: World, from: string, to: string, now: number): Lift[] {
  const out: Lift[] = [];
  for (const { o } of presenceIndex(world).people) {
    const trip = o.routine?.outing;
    if (!trip || !o.routine) continue;
    const home = settlementOf(world, o.routine.home);
    const going = home === from && trip.at === to;
    const coming = trip.at === from && home === to;
    if (!going && !coming) continue;
    const day = Math.floor(now / DAY);
    for (let d = day; d <= day + trip.every; d++) {
      if ((d + trip.phase) % trip.every !== 0) continue;
      const departs = d * DAY + (going ? 7 : 21 - trip.trip) * 60;
      if (departs < now) continue;
      if (departs - now <= 600) out.push({ id: `lift-${o.id}`, who: o.name, whoId: o.id, vehicle: trip.by ?? "speeder", departs, minutes: departs - now + Math.round(trip.trip * 60), fare: Math.max(2, Math.round(trip.trip * 6)) });
      break;
    }
  }
  return out.sort((a, b) => a.departs - b.departs).slice(0, 3);
}

export type IncidentKind = "theft" | "brawl" | "carjacking";
export const INCIDENT_WORDS: Record<IncidentKind, { crime: Crime; what: string }> = {
  theft: { crime: "theft", what: "a theft" },
  brawl: { crime: "brawl", what: "a brawl" },
  carjacking: { crime: "theft", what: "the theft of a speeder" },
};
export const INCIDENT_COOLDOWN = 45; // minutes the constables search for a culprit from the time they arrive, in strict law (more where it is lax)

export interface Incident {
  id: string;
  kind: IncidentKind;
  settlement: string;
  scene: string; // the room it was done in
  culprit: string; // Occupant.id
  name: string;
  hideAt: string; // the room the culprit is lying low in (or the settlement they fled to)
  was?: Routine; // what they were doing before, restored when it is over
  vehicle?: Vehicle & { from: string }; // a speeder taken, and the building it was taken from
  loot: number; // credits taken (a theft)
  startedAt: number;
  arrivesAt: number;
  searchUntil: number;
  squads: Squad[];
  tipped?: boolean; // the constables know where the culprit is
  status: "open" | "caught" | "fled" | "cold" | "turned in";
  note: string;
}

const hourOfClock = (minutes: number) => Math.floor(minutes / 60);

// Where an occupant is stored (the room whose list holds them)
function homeOf(world: World, occupantId: string): Area | undefined {
  return Object.values(world.areas).find((a) => a.occupants.some((o) => o.id === occupantId));
}

// The rooms of the settlement's friendly buildings
function townRooms(world: World, settlementId: string): Area[] {
  return childrenOf(world, settlementId)
    .filter((b) => b.kind === "building" && b.type !== "starship" && !BUILDINGS[b.type]?.hostile)
    .flatMap((b) => childrenOf(world, b.id).filter((a) => a.kind === "room" && !formOf(a) && (a.layout?.level ?? 0) >= 0));
}

// Rolls the hour for a crime in a settlement. Rare (about one a day in a policed town), and not
// while another is open there. Returns the world with the culprit in hiding, or the same world.
export function rollIncident(world: World, settlementId: string, hour: number, now: number): World {
  const settlement = world.areas[settlementId];
  if (!settlement || settlement.kind !== "settlement") return world;
  if ((world.incidents ?? []).some((i) => i.settlement === settlementId && i.status === "open")) return world;
  const law = lawAt(world, settlementId);
  const key = `${settlementId}|incident|${hour}`;
  const chance = law === 0 ? 0.006 : 0.01 + 0.003 * Math.min(3, law);
  if (unitOf(`${key}|roll`) >= chance) return world;
  // Who: a civilian of the settlement who is somewhere just now, with a life to leave
  const present = withPresence(world, now);
  const rooms = townRooms(present, settlementId);
  const people = rooms.flatMap((room) => room.occupants.filter((o) => isCivilian(o) && o.disposition === "neutral" && o.count === 1 && !!o.routine && !o.wanted && !["service droid", "musician", "patient"].includes(o.role)).map((o) => ({ o, room })));
  if (!people.length) return world;
  const { o: culprit, room: scene } = people[Math.floor(unitOf(`${key}|who`) * people.length)];
  const pick = unitOf(`${key}|kind`);
  const parked = childrenOf(world, settlementId).filter((b) => b.kind === "building" && (b.vehicles ?? []).some((v) => v.status === "parked"));
  const kind: IncidentKind = pick < 0.45 ? "theft" : pick < 0.8 || !parked.length ? "brawl" : "carjacking";
  // Where: a room to lie low in, or for a carjacker another settlement of the planet
  const hides = rooms.filter((r) => r.id !== scene.id);
  const others = childrenOf(world, settlement.parentId ?? "").filter((s) => s.kind === "settlement" && s.id !== settlementId);
  let hideAt = hides.length ? hides[Math.floor(unitOf(`${key}|hide`) * hides.length)].id : scene.id;
  let vehicle: Incident["vehicle"];
  const areas = { ...world.areas };
  if (kind === "carjacking") {
    const building = parked[Math.floor(unitOf(`${key}|building`) * parked.length)];
    const taken = building.vehicles!.find((v) => v.status === "parked")!;
    vehicle = { ...taken, from: building.id };
    areas[building.id] = { ...building, vehicles: building.vehicles!.filter((v) => v !== taken) };
    if (others.length) hideAt = others[Math.floor(unitOf(`${key}|far`) * others.length)].id;
  }
  const home = homeOf(world, culprit.id)!;
  const was = culprit.routine;
  areas[home.id] = { ...areas[home.id] ?? home, occupants: (areas[home.id] ?? home).occupants.map((o) => (o.id === culprit.id ? { ...o, wanted: key, routine: { home: hideAt, stops: [] } } : o)) };
  const resp = responseFor(law, INCIDENT_WORDS[kind].crime, false);
  const arrivesAt = now + (resp?.delay ?? 0);
  const squadCount = !resp ? 0 : law >= 3 ? 2 : 1;
  const incident: Incident = {
    id: key,
    kind,
    settlement: settlementId,
    scene: scene.id,
    culprit: culprit.id,
    name: culprit.name,
    hideAt,
    was,
    vehicle,
    loot: kind === "theft" ? 20 * (1 + Math.floor(unitOf(`${key}|loot`) * 10)) : 0,
    startedAt: now,
    arrivesAt,
    searchUntil: arrivesAt + (resp ? Math.round(INCIDENT_COOLDOWN * [1, 2, 1.5, 1][Math.min(3, law)] * (kind === "brawl" ? 1 : 1.5)) : 60),
    squads: Array.from({ length: squadCount }, (_, i) => ({ id: `sq-${key}-${i}`, at: scene.id, count: law >= 3 ? 4 : 2, heavy: law >= 3, next: arrivesAt, step: 0 })),
    status: kind === "carjacking" && others.length ? "fled" : "open",
    note: `${culprit.name} is wanted for ${INCIDENT_WORDS[kind].what} at ${scene.name}.`,
  };
  return { ...world, areas, incidents: [incident, ...(world.incidents ?? [])].slice(0, 10) };
}

// Ends an incident: the culprit goes back to what they were doing, and the speeder to its building
export function closeIncident(world: World, id: string, status: Incident["status"], note: string): World {
  const incident = (world.incidents ?? []).find((i) => i.id === id);
  if (!incident) return world;
  const areas = { ...world.areas };
  const home = homeOf(world, incident.culprit);
  if (home) areas[home.id] = { ...areas[home.id], occupants: areas[home.id].occupants.map((o) => (o.id === incident.culprit ? { ...o, wanted: undefined, routine: incident.was } : o)) };
  if (incident.vehicle) {
    const building = areas[incident.vehicle.from];
    const { from: _from, ...back } = incident.vehicle;
    if (building && status !== "cold") areas[building.id] = { ...building, vehicles: [...(building.vehicles ?? []), back] };
  }
  return { ...world, areas, incidents: (world.incidents ?? []).map((i) => (i.id === id ? { ...i, status, note, squads: [] } : i)) };
}

// Moves the constables of every open incident on to `now`. A squad walks the settlement, questions
// the people of each room it comes to (a quarter of the time somebody tells it where the culprit
// went), and once it has the tip goes there. Finding the culprit ends it. Past its time the search
// is called off. Returns the world and what the constables did.
export function advanceIncidents(world: World, now: number): { world: World; notes: string[] } {
  const notes: string[] = [];
  let next = world;
  for (const incident of world.incidents ?? []) {
    if (incident.status !== "open" && incident.status !== "fled") continue;
    if (now >= incident.searchUntil) {
      next = closeIncident(next, incident.id, "cold", `The search for ${incident.name} was called off.`);
      notes.push(`The constables give up the search for ${incident.name}.`);
      continue;
    }
    if (!incident.squads.length || now < incident.arrivesAt || !incident.squads.some((s) => s.next <= now)) continue;
    const squads = incident.squads.map((s) => ({ ...s }));
    let tipped = !!incident.tipped;
    let caught = false;
    for (const squad of squads) {
      while (!caught && squad.next <= now && squad.next < incident.searchUntil) {
        if (squad.step > 0) {
          const path = tipped && incident.status === "open" ? findPath(next, squad.at, incident.hideAt) : null;
          if (path && path.length > 1) squad.at = path[1];
          else {
            const options = searchNeighbours(next, incident.settlement, squad.at);
            if (options.length) squad.at = createRandom(Math.imul(incident.startedAt, 1009) + Math.imul(squad.step, 7919) + [...squad.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0)).pick(options);
          }
        }
        squad.step += 1;
        squad.next += SEARCH_STEP;
        const area = next.areas[squad.at];
        if (!area) continue;
        if (area.occupants.some(isCivilian) && !tipped && unitOf(`${incident.id}|tip|${squad.id}|${squad.step}`) < 0.25) {
          tipped = true;
          notes.push(`A witness in ${area.name} tells the constables where ${incident.name} went.`);
        }
        if (squad.at === incident.hideAt && incident.status === "open") caught = true;
      }
      if (caught) break;
    }
    if (caught) {
      next = closeIncident(next, incident.id, "caught", `${incident.name} was caught in ${next.areas[incident.hideAt]?.name}.`);
      notes.push(`The constables catch ${incident.name} in ${next.areas[incident.hideAt]?.name}.`);
    } else {
      next = { ...next, incidents: (next.incidents ?? []).map((i) => (i.id === incident.id ? { ...i, squads, tipped } : i)) };
    }
  }
  return { world: next, notes };
}

// The credits for turning a culprit in: the stolen sum, and a reward by the law
export const incidentReward = (world: World, incident: Incident) => incident.loot + 25 * Math.max(1, lawAt(world, incident.settlement)) * (incident.kind === "carjacking" ? 3 : 1);


// ---------------------------------------------------------------------------------------------
// Flying (HOUSE RULES; the books give no taxi, delivery, race or dogfight minigame, and no pilot's
// route between settlements). One flight model serves them all: a landspeeder over the ground, an
// airspeeder and a ship in the air or space. The party steers with a drag pad (yaw, and pitch where
// the craft can climb) and a throttle. A run takes rings in order, each when the craft passes within
// its radius. A race is laps of the same course against rivals; a dogfight is against foes that fly
// at the craft and fire on it; a pilot's route between two settlements is a run whose time it sets.
// ---------------------------------------------------------------------------------------------

export type FlightMode = "speeder" | "airspeeder" | "ship";
export type Vec3 = [number, number, number];
export interface FlightCourse { mode: FlightMode; rings: Vec3[]; radius: number; limit: number; laps: number }
export interface Craft { p: Vec3; yaw: number; pitch: number; speed: number }
export interface FlightInput { steer: { x: number; y: number }; throttle: -1 | 0 | 1 }

// Speeds in metres a second, rings and the course's spread in metres. A taxi run flies slower than a
// landspeeder's 220 mph over a town; a ship's runs are near its real speed in the space of a planet.
interface FlightConfig { top: number; accel: number; turn: number; radius: number; count: number; spread: number; hover: number; perRing: number; bonus: number; pitch: boolean }
const FLIGHT: Record<FlightMode, FlightConfig> = {
  speeder: { top: 40, accel: 25, turn: 1.6, radius: 7, count: 5, spread: 120, hover: 3, perRing: 60, bonus: 150, pitch: false },
  airspeeder: { top: 70, accel: 35, turn: 1.8, radius: 9, count: 6, spread: 200, hover: 12, perRing: 90, bonus: 300, pitch: true },
  ship: { top: 80, accel: 40, turn: 2, radius: 14, count: 6, spread: 260, hover: 0, perRing: 200, bonus: 600, pitch: true },
};
const PITCH_LIMIT = 1.2;

// The course of a run: rings on a loop over the ground, or scattered through the air or space, taken in
// order. A race repeats the loop for its laps. The time allowed is the flight at top speed with 80% to spare.
export function flightCourse(seed: number, mode: FlightMode, options: { laps?: number; count?: number } = {}): FlightCourse {
  const cfg = FLIGHT[mode];
  const laps = Math.max(1, options.laps ?? 1);
  const count = options.count ?? cfg.count;
  const r = createRandom(seed);
  const loop: Vec3[] = Array.from({ length: count }, (_, i) => {
    if (mode !== "ship") {
      const angle = (i / count) * Math.PI * 2 + (r.next() - 0.5) * 0.4;
      const dist = cfg.spread * (0.6 + r.next() * 0.4);
      const y = mode === "airspeeder" ? cfg.hover + (r.next() - 0.5) * cfg.spread * 0.3 : cfg.hover;
      return [Math.cos(angle) * dist, y, Math.sin(angle) * dist];
    }
    const angle = r.next() * Math.PI * 2;
    const dist = cfg.spread * (0.5 + r.next() * 0.5);
    return [Math.cos(angle) * dist, (r.next() - 0.5) * cfg.spread * 0.6, Math.sin(angle) * dist];
  });
  const rings = Array.from({ length: laps }, () => loop).flat();
  let length = 0;
  let from: Vec3 = [0, cfg.hover, 0];
  for (const ring of rings) {
    length += Math.hypot(ring[0] - from[0], ring[1] - from[1], ring[2] - from[2]);
    from = ring;
  }
  return { mode, rings, radius: cfg.radius, limit: Math.ceil((length / cfg.top) * 1.8), laps };
}

export const flightTop = (mode: FlightMode): number => FLIGHT[mode].top;

export const flightStart = (course: FlightCourse): Craft => {
  const cfg = FLIGHT[course.mode];
  const first = course.rings[0];
  const yaw = Math.atan2(first[2], first[0]) + Math.PI;
  return { p: [0, cfg.hover, 0], yaw, pitch: 0, speed: 0 };
};

// The unit vector a craft is heading in
export const headingOf = (yaw: number, pitch: number): Vec3 => {
  const cp = Math.cos(pitch);
  return [cp * Math.cos(yaw), Math.sin(pitch), cp * Math.sin(yaw)];
};

// One tick of flight. A landspeeder stays on its hover height; a throttle at +1 goes to top speed, at -1
// brakes to a stop, and at 0 drifts to a cruise of 40% of top speed.
export function stepFlight(craft: Craft, input: FlightInput, dt: number, mode: FlightMode): Craft {
  const cfg = FLIGHT[mode];
  const yaw = craft.yaw + input.steer.x * cfg.turn * dt;
  const pitch = cfg.pitch ? Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, craft.pitch - input.steer.y * cfg.turn * dt)) : 0;
  const target = input.throttle > 0 ? cfg.top : input.throttle < 0 ? 0 : cfg.top * 0.4;
  const step = cfg.accel * dt;
  const speed = craft.speed < target ? Math.min(target, craft.speed + step) : Math.max(target, craft.speed - step);
  const heading = headingOf(yaw, pitch);
  const p: Vec3 = [craft.p[0] + heading[0] * speed * dt, cfg.pitch ? craft.p[1] + heading[1] * speed * dt : cfg.hover, craft.p[2] + heading[2] * speed * dt];
  return { p, yaw, pitch, speed };
}

// Whether the craft is within a ring's radius
export const inRing = (p: Vec3, ring: Vec3, radius: number) => Math.hypot(p[0] - ring[0], p[1] - ring[1], p[2] - ring[2]) <= radius;

// The point a distance along the course's path (start, then the rings in order), held at its end
export function alongCourse(course: FlightCourse, distance: number): Vec3 {
  let at: Vec3 = flightStart(course).p;
  let left = Math.max(0, distance);
  for (const ring of course.rings) {
    const len = Math.hypot(ring[0] - at[0], ring[1] - at[1], ring[2] - at[2]);
    if (left <= len) {
      const f = len ? left / len : 0;
      return [at[0] + (ring[0] - at[0]) * f, at[1] + (ring[1] - at[1]) * f, at[2] + (ring[2] - at[2]) * f];
    }
    left -= len;
    at = ring;
  }
  return at;
}
export function courseLength(course: FlightCourse): number {
  let length = 0;
  let at: Vec3 = flightStart(course).p;
  for (const ring of course.rings) {
    length += Math.hypot(ring[0] - at[0], ring[1] - at[1], ring[2] - at[2]);
    at = ring;
  }
  return length;
}

// What a run pays (house rule): per ring taken, a bonus for taking them all, and a share of the time left
export function flightPayout(course: FlightCourse, collected: number, timeLeft: number): { credits: number; note: string } {
  const cfg = FLIGHT[course.mode];
  const rings = course.rings.length;
  const perRing = collected * cfg.perRing;
  const all = collected === rings ? cfg.bonus : 0;
  const time = collected === rings ? Math.round((cfg.perRing * rings * 0.5 * Math.max(0, timeLeft)) / Math.max(1, course.limit)) : 0;
  const credits = perRing + all + time;
  const note = `${collected} of ${rings} rings${all ? ", all of them" : ""}${time ? `, ${time} cr for the time to spare` : ""}: paid ${credits} cr (house rule: the books give no fares for flying)`;
  return { credits, note };
}

// A pilot's route between two settlements (house rule): the trip is flown as a run of rings. Taking
// every ring makes the trip a fifth quicker, taking none makes it a fifth slower; the ride's own time
// is the middle of that.
export const ROUTE_RINGS = { min: 3, max: 8 };
export function routeCount(km: number): number {
  return Math.max(ROUTE_RINGS.min, Math.min(ROUTE_RINGS.max, Math.round(km / 6)));
}
export function pilotMinutes(minutes: number, collected: number, total: number): number {
  const share = total ? collected / total : 0;
  return Math.max(1, Math.round(minutes * (1.2 - 0.4 * share)));
}

