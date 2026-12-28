// Who is where at a minute: routines, errands, patrols and ships on their way.
import type { Occupant, Ship, Area, World, RoomAsset, Stop, Voyage } from "./worldModel";
import { unitOf } from "./roomLayout";
import { DAY } from "./travel";

// The settlement an area is in (or the area itself, out in space or where there is none)
export function settlementOf(world: World, areaId: string): string {
  for (let id: string | null = areaId; id; id = world.areas[id]?.parentId ?? null) if (world.areas[id]?.kind === "settlement") return id;
  return areaId;
}
// Someone or something on the way between two places
export interface Mover {
  kind: "person" | "ship";
  id: string;
  name: string;
  from: string;
  to: string;
  progress: number;
  occupant?: Occupant;
  ship?: Ship;
  // What carries a person between settlements: speeder, airspeeder, mount or hauler
  vehicle?: string;
}

// Minutes spent on the street between two places in a settlement
export const TRANSIT = 15;

const coversHour = (stop: Stop, h: number) => (h >= stop.from && h < stop.to) || (stop.to > 24 && h < stop.to - 24);

// Where someone with a routine is at a minute: an area, or on the way between two
export function whereAt(o: Occupant, baseId: string, minutes: number): { at: string | null; moving?: { from: string; to: string; progress: number } } {
  const r = o.routine;
  if (!r) return { at: baseId };
  const day = Math.floor(minutes / DAY);
  const h = (minutes - day * DAY) / 60;
  const out = r.outing;
  if (out && (day + out.phase) % out.every === 0) {
    const arrive = 7 + out.trip;
    const leave = 21 - out.trip;
    if (h >= 7 && h < arrive) return { at: null, moving: { from: r.home, to: out.at, progress: (h - 7) / out.trip } };
    if (h >= arrive && h < leave) return { at: out.at };
    if (h >= leave && h < 21) return { at: null, moving: { from: out.at, to: r.home, progress: (h - leave) / out.trip } };
    return { at: r.home };
  }
  // A call to the palace or a round of the shops, on the days it comes round: the walk there, the hour or two, the walk back
  for (const v of r.visits ?? []) {
    if ((day + v.phase) % v.every !== 0) continue;
    const walk = TRANSIT / 60;
    if (h >= v.from && h < v.to) return { at: v.at };
    const usual = () => whereAt({ ...o, routine: { ...r, visits: undefined } }, baseId, minutes);
    if (h >= v.from - walk && h < v.from) {
      const was = usual();
      const from = was.at ?? was.moving?.to;
      if (from && from !== v.at) return { at: null, moving: { from, to: v.at, progress: (h - (v.from - walk)) / walk } };
    }
    if (h >= v.to && h < v.to + walk) {
      const will = usual();
      const to = will.at ?? will.moving?.from;
      if (to && to !== v.at) return { at: null, moving: { from: v.at, to, progress: (h - v.to) / walk } };
    }
  }
  const now = r.stops.find((s) => coversHour(s, h));
  // Within TRANSIT minutes before a stop begins: on the way to it
  const next = r.stops.find((s) => s !== now && ((s.from - h + 24) % 24) * 60 < TRANSIT && (s.from - h + 24) % 24 > 0);
  if (next) {
    const from = now?.at ?? r.home;
    if (from !== next.at) return { at: null, moving: { from, to: next.at, progress: 1 - (((next.from - h + 24) % 24) * 60) / TRANSIT } };
  }
  // Within TRANSIT minutes after a stop ends with nothing after it: on the way home
  if (!now) {
    const ended = r.stops.find((s) => (((h - (s.to % 24)) + 24) % 24) * 60 < TRANSIT);
    if (ended && ended.at !== r.home) return { at: null, moving: { from: ended.at, to: r.home, progress: ((((h - (ended.to % 24)) + 24) % 24) * 60) / TRANSIT } };
  }
  return { at: now?.at ?? r.home };
}

// Where someone sent on an errand is at a minute (it comes before their routine), or nothing when they are not on one
export function errandAt(world: World, who: string, minutes: number): ReturnType<typeof whereAt> | undefined {
  for (const e of world.errands ?? []) {
    if (e.who !== who || minutes < e.leaveAt || minutes >= e.backAt) continue;
    if (e.to === null) return { at: null };
    const out = Math.max(1, e.arriveAt - e.leaveAt);
    const back = Math.max(1, e.backAt - e.stayUntil);
    if (minutes < e.arriveAt) return { at: null, moving: { from: e.from, to: e.to, progress: (minutes - e.leaveAt) / out } };
    if (minutes < e.stayUntil) return { at: e.to };
    return { at: null, moving: { from: e.to, to: e.from, progress: (minutes - e.stayUntil) / back } };
  }
  return undefined;
}

// Where a ship on a voyage is at a minute: in a port, or on the way between two
export function shipAt(ship: Ship, baseId: string, minutes: number): { at: string | null; moving?: { from: string; to: string; progress: number } } {
  const v = ship.voyage;
  if (!v || !v.ports.length) return { at: baseId };
  const stayAt = (i: number) => (i === 0 && v.homeStay ? v.homeStay : v.stay) * 60;
  const cycle = v.legs.reduce((a, b) => a + b, 0) + v.ports.reduce((sum, _, i) => sum + stayAt(i), 0);
  let t = (((minutes + v.phase) % cycle) + cycle) % cycle;
  for (let i = 0; i < v.ports.length; i++) {
    if (t < stayAt(i)) return { at: v.ports[i] };
    t -= stayAt(i);
    if (t < v.legs[i]) return { at: null, moving: { from: v.ports[i], to: v.ports[(i + 1) % v.ports.length], progress: t / v.legs[i] } };
    t -= v.legs[i];
  }
  return { at: baseId };
}

// Everyone and every ship with a routine or a voyage, and where they belong (cached per world)
const presenceIndexes = new WeakMap<World, { people: { o: Occupant; base: string }[]; ships: Map<string, { s: Ship; base: string }> }>();
export function presenceIndex(world: World) {
  let index = presenceIndexes.get(world);
  if (index) return index;
  index = { people: [], ships: new Map() };
  const sent = new Set((world.errands ?? []).map((e) => e.who));
  for (const area of Object.values(world.areas)) {
    for (const o of area.occupants) if (o.routine || o.ship || sent.has(o.id)) index.people.push({ o, base: area.id });
    for (const s of area.ships) if (s.voyage) index.ships.set(s.id, { s, base: area.id });
  }
  presenceIndexes.set(world, index);
  return index;
}

// The world as it is at a minute: people and ships where their routines and voyages put them,
// and `moving` for those on the way. For showing only: edits go to the world itself.
export function withPresence(world: World, minutes: number): World & { moving: Mover[]; based: Record<string, Ship[]> } {
  const index = presenceIndex(world);
  const leave = new Map<string, Set<string>>();
  const arrive = new Map<string, { occupants: Occupant[]; ships: Ship[] }>();
  const moving: Mover[] = [];
  const away = (base: string, id: string) => (leave.get(base) ?? leave.set(base, new Set()).get(base)!).add(id);
  const into = (at: string) => arrive.get(at) ?? arrive.set(at, { occupants: [], ships: [] }).get(at)!;
  const shipPlace = new Map<string, ReturnType<typeof shipAt>>();
  for (const [id, { s, base }] of index.ships) {
    const where = shipAt(s, base, minutes);
    shipPlace.set(id, where);
    if (where.at === base) continue;
    away(base, id);
    if (where.at && world.areas[where.at]) into(where.at).ships.push(s);
    if (where.moving) moving.push({ kind: "ship", id, name: s.name, ...where.moving, ship: s });
  }
  for (const { o, base } of index.people) {
    // Someone whose ship is away is on board
    const aboard = o.ship ? shipPlace.get(o.ship) : undefined;
    if (aboard && aboard.at !== (o.ship ? index.ships.get(o.ship)?.base : undefined)) {
      away(base, o.id);
      continue;
    }
    const where = errandAt(world, o.id, minutes) ?? whereAt(o, base, minutes);
    if (where.at === base) continue;
    away(base, o.id);
    if (where.at && world.areas[where.at]) into(where.at).occupants.push(o);
    if (where.moving) moving.push({ kind: "person", id: o.id, name: o.name, ...where.moving, occupant: o, ...(o.routine?.outing && settlementOf(world, where.moving.from) !== settlementOf(world, where.moving.to) ? { vehicle: o.routine.outing.by ?? "speeder" } : {}) });
  }
  const areas = { ...world.areas };
  for (const id of new Set([...leave.keys(), ...arrive.keys()])) {
    const area = world.areas[id];
    if (!area) continue;
    const gone = leave.get(id);
    const come = arrive.get(id);
    areas[id] = {
      ...area,
      occupants: [...area.occupants.filter((o) => !gone?.has(o.id)), ...(come?.occupants ?? [])],
      ships: [...area.ships.filter((s) => !gone?.has(s.id)), ...(come?.ships ?? [])],
    };
  }
  // The ships that belong to each room, away or in (the map draws their comings and goings, see "Ships coming and going")
  const based: Record<string, Ship[]> = {};
  for (const { s, base } of index.ships.values()) (based[base] ??= []).push(s);
  return { ...world, areas, moving, based };
}

// ---------------------------------------------------------------------------------------------
// Ships coming and going (2026-10-19). A ship that flies voyages comes back to its berth and leaves
// it by the clock (shipAt); the berths a hangar keeps for visitors (code berths:<n>) take a ship for
// some hours at a time and are empty between, each on a cycle of its own (the same from the same
// room and berth). Setting, not rules. A ship in comes down from above and one leaving rises out,
// over BAY_MOVE minutes, and the doors in a hangar's roof slide back BAY_DOOR minutes before and
// shut as many after: a hangar's doors are open only for a ship. All of it is a function of the
// minute, so the map can draw it between the clock's ticks.
// ---------------------------------------------------------------------------------------------

export const BAY_MOVE = 6;
export const BAY_DOOR = 3;

// Where a berth's ship is in its cycle: in the berth (home) or away, and the minutes since it
// came or left and until it next leaves or comes
export interface BerthTimes {
  home: boolean;
  sinceArrival: number;
  untilDeparture: number;
  sinceDeparture: number;
  untilArrival: number;
}
const berthTimes = (cycle: number, stay: number, at: number): BerthTimes => {
  const p = ((at % cycle) + cycle) % cycle;
  return { home: p < stay, sinceArrival: p, untilDeparture: stay - p, sinceDeparture: p - stay, untilArrival: cycle - p };
};
export function voyageTimes(v: Voyage, minutes: number): BerthTimes {
  const stayAt = (i: number) => (i === 0 && v.homeStay ? v.homeStay : v.stay) * 60;
  const cycle = v.legs.reduce((a, b) => a + b, 0) + v.ports.reduce((sum, _, i) => sum + stayAt(i), 0);
  return berthTimes(cycle, stayAt(0), minutes + v.phase);
}

// A visitor's cycle: 16 to 48 hours, of which 5 to 16 in the berth; a different ship each time
const VISITORS = [
  { role: "light freighter", names: ["Dust Runner", "Lucky Margin", "Third Moon", "Kessel Wind", "Tin Kestrel", "Quiet Debt"] },
  { role: "shuttle", names: ["Pallas Ferry", "Dayflower", "Lantern", "Short Hop", "Weekday", "Cormorant"] },
  { role: "courier", names: ["Postmark", "Swift Letter", "Errand", "Pigeon", "Last Call", "Dispatch"] },
  { role: "smuggler", names: ["Nobody's Cargo", "Grey Tide", "Honest Mistake", "Empty Hold", "Ghost Ledger", "Soft Landing"] },
];
const visitorCycles = new Map<string, { cycle: number; stay: number; phase: number }>();
function visitorCycle(key: string) {
  let c = visitorCycles.get(key);
  if (!c) {
    const cycle = (16 + Math.floor(unitOf(`${key}|cycle`) * 32)) * 60;
    c = { cycle, stay: (5 + Math.floor(unitOf(`${key}|stay`) * 12)) * 60, phase: Math.floor(unitOf(`${key}|phase`) * cycle) };
    visitorCycles.set(key, c);
  }
  return c;
}
export interface VisitingShip { id: string; name: string; size: string; role: string; status: "landed"; owner: string; visitor: true }
export function visitorAt(key: string, minutes: number): { ship: VisitingShip; times: BerthTimes } {
  const { cycle, stay, phase } = visitorCycle(key);
  const n = Math.floor((minutes + phase) / cycle);
  const look = VISITORS[Math.floor(unitOf(`${key}|${n}|kind`) * VISITORS.length)];
  const name = look.names[Math.floor(unitOf(`${key}|${n}|name`) * look.names.length)];
  return { ship: { id: `${key}|${n}`, name, size: "Medium", role: look.role, status: "landed", owner: "Visitor", visitor: true }, times: berthTimes(cycle, stay, minutes + phase) };
}

const smooth = (x: number) => x * x * (3 - 2 * x);
// What a berth's cycle shows at this minute: whether its ship is there, how far up it is (0 on the floor,
// 1 clear of the roof) and how far open the hangar's doors are for it (0 shut, 1 wide)
export function bayStage(t: BerthTimes): { present: boolean; lift: number; door: number; leaving: boolean } {
  let lift = 0;
  let door = 0;
  let leaving = false;
  if (t.home) {
    if (t.sinceArrival < BAY_MOVE) {
      lift = 1 - smooth(t.sinceArrival / BAY_MOVE);
      door = 1;
    } else if (t.sinceArrival < BAY_MOVE + BAY_DOOR) door = 1 - (t.sinceArrival - BAY_MOVE) / BAY_DOOR;
    if (t.untilDeparture <= BAY_MOVE) {
      lift = Math.max(lift, smooth(1 - t.untilDeparture / BAY_MOVE));
      door = 1;
      leaving = true;
    } else if (t.untilDeparture <= BAY_MOVE + BAY_DOOR) door = Math.max(door, (BAY_MOVE + BAY_DOOR - t.untilDeparture) / BAY_DOOR);
  } else {
    if (t.sinceDeparture < BAY_DOOR) door = 1 - t.sinceDeparture / BAY_DOOR;
    if (t.untilArrival <= BAY_DOOR) door = Math.max(door, 1 - t.untilArrival / BAY_DOOR);
  }
  return { present: t.home, lift, door, leaving };
}

// One berth of a hangar at a minute. The ship of a voyage (listed in `based`) or a visitor comes and
// goes; any other ship in the berth stays where it is (and a berth with none is just painted).
export interface BayBerth {
  ship?: Ship | VisitingShip;
  // The ship is a visitor, and not for sale or taking
  visitor: boolean;
  // The berth is that of a ship on a voyage, which is away
  away: boolean;
  lift: number;
  door: number;
  // Going out (rather than coming in), while it moves
  leaving?: boolean;
}
export function bayBerth(room: Pick<Area, "id" | "ships">, asset: Pick<RoomAsset, "id" | "ref">, based: Ship[] | undefined, minutes: number): BayBerth {
  const flying = based?.find((s) => s.id === asset.ref && s.voyage?.ports.length);
  if (flying) {
    const stage = bayStage(voyageTimes(flying.voyage!, minutes));
    return { ship: stage.present ? (room.ships.find((s) => s.id === flying.id) ?? flying) : undefined, visitor: false, away: !stage.present, lift: stage.lift, door: stage.door, leaving: stage.leaving };
  }
  const own = room.ships.find((s) => s.id === asset.ref);
  if (own) return { ship: own, visitor: false, away: false, lift: 0, door: 0 };
  if (asset.ref?.startsWith(`${room.id}-berth`)) {
    const { ship, times } = visitorAt(`${room.id}|${asset.id}`, minutes);
    const stage = bayStage(times);
    return { ship: stage.present ? ship : undefined, visitor: true, away: false, lift: stage.lift, door: stage.door, leaving: stage.leaving };
  }
  return { visitor: false, away: !!asset.ref, lift: 0, door: 0 };
}
// How far open the roof doors of a hangar are, for the ships coming and going in it
export const bayDoor = (room: Pick<Area, "id" | "ships" | "layout">, based: Ship[] | undefined, minutes: number) =>
  Math.max(0, ...(room.layout?.assets ?? []).filter((a) => a.kind === "ship").map((a) => bayBerth(room, a, based, minutes).door));
