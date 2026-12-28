// The law: alarms, reports, patrols, blockades, reputation, and searches.
import { type Occupant, type Area, type World, createRandom, BUILDINGS, CRIME, lawAt, childrenOf, ancestor, CRIMES, type Crime, type Pursuit, type Squad, type ReportVia, type Errand } from "./worldModel";
import type { Exit } from "./roomLayout";
import { districtAt } from "./districts";
import { DAY, exitsOf } from "./travel";
import { ALERT, type Approach, watchersOf, watchersAt, exposedRooms, talks, alarmOf, watchDC, LAW_BASES, isCivilian, isLawman, findPath } from "./worldLife";
import { settlementOf, whereAt, presenceIndex, withPresence } from "./traffic";

// A level the watchers can actually be at: beasts and horrors do not question or warn
export function alertFor(area: Area, level: number, watchers: Occupant[] = watchersOf(area)): number {
  const clamped = Math.max(0, Math.min(4, level));
  return (clamped === ALERT.questioning || clamped === ALERT.confronting) && !watchers.some(talks) ? ALERT.attacking : clamped;
}

// Where the watch starts when the party arrives. `stealth` is the Stealth check total when sneaking.
export function arrivalAlert(world: World, areaId: string, approach: Approach, stealth = 0): number {
  const area = world.areas[areaId];
  if (!area || !watchersAt(world, areaId).length) return ALERT.unaware;
  const alarm = alarmOf(world, area);
  const open = alertFor(area, alarm ? ALERT.attacking : area.gateway ? ALERT.questioning : ALERT.confronting, watchersAt(world, areaId));
  if (approach === "secret") return alarm ? ALERT.suspicious : ALERT.unaware;
  if (approach === "sneak") {
    const dc = watchDC(world, areaId);
    return stealth >= dc ? ALERT.unaware : stealth >= dc - 5 ? ALERT.suspicious : open;
  }
  return open;
}

// Sets the watch in an area. Once they attack, the alarm is up through the whole building.
export function setAlert(world: World, areaId: string, level: number, allowed = false): World {
  const area = world.areas[areaId];
  if (!area) return world;
  const alert = alertFor(area, level, watchersAt(world, areaId));
  // (Back in their sight, the watch no longer calms down: calmAt goes.)
  const areas = { ...world.areas, [areaId]: { ...area, alert, allowed: allowed || undefined, calmAt: undefined } };
  const parent = area.parentId ? world.areas[area.parentId] : undefined;
  if (alert === ALERT.attacking && area.kind === "room" && parent && !parent.alarm) areas[parent.id] = { ...parent, alarm: true };
  return { ...world, areas };
}

// The alarms die down (after a long rest)
export function clearAlarms(world: World): World {
  const areas = Object.fromEntries(Object.entries(world.areas).map(([id, area]) => [id, area.alarm ? { ...area, alarm: undefined } : area]));
  return { ...world, areas };
}
export const CRIME_NAMES: Record<Crime, string> = { trespass: "trespassing", theft: "theft", brawl: "a brawl", assault: "assault", heinous: "a heinous crime" };
const SEARCH_MINUTES: Record<Crime, number> = { trespass: 30, theft: 60, brawl: 120, assault: 240, heinous: 720 };

// The response to a crime in a place of this law (0 lawless to 3 strict), or none
export function responseFor(law: number, crime: Crime, cartel: boolean): { delay: number; turnout: number; officers: number; heavy: boolean; search: number } | null {
  const serious = crime === "assault" || crime === "heinous";
  if (cartel) return { delay: 15, turnout: 5, officers: 3, heavy: serious, search: SEARCH_MINUTES[crime] };
  if (law <= 0) return null;
  const hurry = crime === "heinous" ? 0.5 : crime === "theft" || crime === "trespass" ? 1.5 : 1;
  const delay = Math.round(({ 1: 30, 2: 10, 3: 4 } as Record<number, number>)[Math.min(3, law)] * hurry);
  // (house rule) the minutes the duty squad takes to turn out of the garrison once it is told; the run to the scene is on top (RUN_STEP a room)
  const turnout = Math.round(({ 1: 8, 2: 3, 3: 1 } as Record<number, number>)[Math.min(3, law)] * hurry);
  const officers = law === 1 ? 2 : law === 2 ? 3 + (crime === "heinous" ? 1 : 0) : 5 + (serious ? 2 : 0);
  return { delay, turnout, officers, heavy: law === 3 || crime === "heinous", search: Math.round(SEARCH_MINUTES[crime] * [0, 0.5, 1, 2][Math.min(3, law)]) };
}
export const REPORT_LAG: Record<Exclude<ReportVia, "witness">, number> = { law: 0, alarm: 0, shopkeeper: 0, camera: 1, call: 2 };
export const RUN_STEP = 1; // minutes officers answering a call take to run from one room to the next
export const WALK_STEP = 2; // minutes a witness walking to the garrison takes for the same
export const REPORT_STAY = 5; // minutes a witness spends at the garrison making the report
export const VIA_WORDS: Record<ReportVia, string> = { law: "a lawman on the spot radios it in", alarm: "the alarm rings through to the garrison", shopkeeper: "the shopkeeper hits the panic button", camera: "the camera feed is watched at the garrison", call: "someone calls it in on a commlink", witness: "a witness runs to the garrison" };
const BASE_RANK = (type: string) => (type === "garrison" ? 0 : type === "command post" ? 1 : 2);

// The settlement's own garrison (or command post, or guardhouse): the building the duty squad turns out of and a witness walks to,
// and the room of it where the squad musters. A base held by the enemy (hostile troopers) is not the settlement's law.
export function lawBase(world: World, settlementId: string): { building: Area; room: Area } | undefined {
  const own = childrenOf(world, settlementId)
    .filter((b) => b.kind === "building" && LAW_BASES.includes(b.type))
    // (held by the enemy: how the generator decides that troopers there are hostile; lawmen the party has turned on are still the law's)
    .filter((b) => !(BUILDINGS[b.type]?.hostile === "faction" && (b.faction ?? ancestor(world, b.id, "planet")?.faction ?? world.antagonist) === world.antagonist))
    .sort((a, b) => BASE_RANK(a.type) - BASE_RANK(b.type));
  const building = own[0];
  if (!building) return undefined;
  const rooms = childrenOf(world, building.id).filter((r) => r.kind === "room");
  const room = rooms.find((r) => /barracks|guard room|watch post|gatehouse/i.test(r.name)) ?? rooms.find((r) => !/detention|armory|command/i.test(r.name)) ?? rooms[0];
  return room ? { building, room } : undefined;
}

// The shortest way on foot between two places of a settlement (rooms and buildings), or nothing
export function townPath(world: World, settlementId: string, from: string, to: string): string[] | null {
  if (!world.areas[from] || !world.areas[to]) return null;
  if (from === to) return [from];
  const previous = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const current = queue.shift()!;
    if (current === to) {
      const route: string[] = [];
      for (let at: string | null = to; at; at = previous.get(at) ?? null) route.unshift(at);
      return route;
    }
    for (const next of searchNeighbours(world, settlementId, current)) {
      if (previous.has(next)) continue;
      previous.set(next, current);
      queue.push(next);
    }
  }
  return null;
}

// The lawman on patrol who is nearest the scene, and not at his barracks (those are the duty squad): where he is now and how far he is
export function nearestPatrol(world: World, settlementId: string, scene: string, now: number): { who: Occupant; base: string; at: string; hops: number } | undefined {
  const gone = new Set((world.errands ?? []).filter((e) => e.kind === "dispatched" && now < e.backAt).map((e) => e.who));
  let best: { who: Occupant; base: string; at: string; hops: number } | undefined;
  for (const { o, base } of presenceIndex(world).people) {
    if (!o.routine?.patrol || !isLawman(o) || gone.has(o.id)) continue;
    const at = whereAt(o, base, now).at;
    if (!at || at === base || settlementOf(world, at) !== settlementId) continue;
    const path = townPath(world, settlementId, at, scene);
    if (path && (!best || path.length - 1 < best.hops)) best = { who: o, base, at, hops: path.length - 1 };
  }
  return best;
}

interface Dispatch {
  squads: Squad[];
  arrivesAt: number;
  from?: string;
  errands: Errand[];
}

// The squads a search sends. From the garrison: the duty squad turns out (the law's turnout) and runs to the scene a room at a
// time. Unless a patrol is nearer and would be there before the duty squad has even left: then it goes ahead, a first responder, and
// is not about the town while it is away. With no garrison to send from (or no way there on foot) they come to the scene in the
// law's own time, as before the officers were sent in person.
function dispatchSquads(world: World, d: { scene: string; district: string; now: number; lag: number; resp: NonNullable<ReturnType<typeof responseFor>>; officers: number; heavy: boolean; cartel: boolean }): Dispatch {
  const n = Math.max(1, Math.min(d.cartel || d.heavy ? 3 : 2, d.officers));
  const station = d.cartel ? undefined : lawBase(world, d.district);
  const run = (from: string) => townPath(world, d.district, from, d.scene);
  const toScene = station ? run(station.room.id) : null;
  if (!station || !toScene) {
    const arrivesAt = d.now + d.lag + d.resp.delay;
    return { squads: startSquads(d.scene, arrivesAt, d.officers, n, d.heavy), arrivesAt, errands: [] };
  }
  const squads: Squad[] = [];
  const errands: Errand[] = [];
  const depart = d.now + d.lag + d.resp.turnout;
  const hops = toScene.length - 1;
  let main = d.officers;
  let first = Infinity;
  const patrol = nearestPatrol(world, d.district, d.scene, d.now + d.lag);
  if (patrol && patrol.hops * RUN_STEP < d.resp.turnout + hops * RUN_STEP) {
    const count = Math.max(1, Math.min(patrol.who.count || 1, 2, d.officers - 1));
    main = Math.max(1, d.officers - count);
    const eta = d.now + d.lag + patrol.hops * RUN_STEP;
    first = eta;
    squads.push({ id: `sq-${d.now}-patrol`, at: patrol.at, count, heavy: d.heavy, next: d.now + d.lag, step: 0, from: world.areas[patrol.at]?.name ?? "the street", ...(patrol.hops > 0 ? { to: d.scene } : {}) });
    // The patrol is away from its beat until the search is called off
    errands.push({ id: `err-${d.now}-${patrol.who.id}`, who: patrol.who.id, kind: "dispatched", from: patrol.at, to: null, leaveAt: d.now + d.lag, arriveAt: eta, stayUntil: eta, backAt: eta + d.resp.search });
  }
  const per = Math.max(1, Math.ceil(main / n));
  for (let i = 0; i < n; i++) squads.push({ id: `sq-${d.now}-${i}`, at: station.room.id, count: per, heavy: d.heavy, next: depart, step: 0, from: station.building.name, ...(hops > 0 ? { to: d.scene } : {}) });
  return { squads, arrivesAt: Math.min(first, depart + hops * RUN_STEP), from: station.building.name, errands };
}

// Raises a crime seen or reported in an area: the officers are sent for, or the search they are
// already on is widened. A crime in a place a crime syndicate rules is against that cartel (house
// rule: its own men are the ones there), so its enforcers come even where the law does not. "via" is how the law was
// told (ReportVia); a crime that nobody saw ("witness" with no one about) is not reported at all.
export function reportCrime(world: World, areaId: string, crime: Crime, now: number, via: ReportVia = "law"): World {
  if (!world.areas[areaId]) return world;
  const ruler = ancestor(world, areaId, "planet")?.faction ?? ancestor(world, areaId, "system")?.faction ?? "";
  const cartel = CRIME.test(ruler);
  const resp = responseFor(lawAt(world, areaId), crime, cartel);
  if (!resp) return world;
  const district = settlementOf(world, areaId);
  let lag = via === "witness" ? 0 : REPORT_LAG[via];
  let errands = (world.errands ?? []).filter((e) => e.backAt > now - DAY);
  if (via === "witness") {
    const seen = (withPresence(world, now).areas[areaId]?.occupants ?? []).filter(isCivilian);
    if (!seen.length) return world;
    const station = cartel ? undefined : lawBase(world, district);
    const way = station ? townPath(world, district, areaId, station.room.id) : null;
    if (seen.some(hasCommlink)) lag = REPORT_MINUTES;
    else if (station && way) {
      lag = (way.length - 1) * WALK_STEP;
      const runner = seen[0];
      errands.push({ id: `err-${now}-${runner.id}`, who: runner.id, kind: "report", from: areaId, to: station.room.id, leaveAt: now, arriveAt: now + lag, stayUntil: now + lag + REPORT_STAY, backAt: now + lag + REPORT_STAY + lag });
    } else lag = 10;
  }
  const prior = world.pursuit && world.pursuit.district === district && now < world.pursuit.searchUntil ? world.pursuit : undefined;
  const heavy = !!(prior?.heavy || resp.heavy);
  const cartelled = !!(prior?.cartel || cartel);
  const officers = Math.max(prior?.officers ?? 0, resp.officers);
  // A search already walking the district keeps its squads; a new one sends them from the garrison (or the nearest patrol)
  const sent = prior?.squads ? undefined : dispatchSquads(world, { scene: areaId, district, now, lag, resp, officers, heavy, cartel: cartelled });
  const arrivesAt = sent ? sent.arrivesAt : prior ? prior.arrivesAt : now + lag + resp.delay;
  if (sent) errands = [...errands, ...sent.errands];
  const from = sent?.from ?? prior?.from;
  const pursuit: Pursuit = {
    ...(prior ?? {}),
    crime: prior && CRIMES[prior.crime] > CRIMES[crime] ? prior.crime : crime,
    scene: areaId,
    district,
    arrivesAt: prior ? Math.min(prior.arrivesAt, arrivesAt) : arrivesAt,
    searchUntil: Math.max(prior?.searchUntil ?? 0, arrivesAt + resp.search),
    officers,
    heavy,
    cartel: cartelled,
    squads: prior?.squads ?? sent!.squads,
    via: prior?.via ?? via,
    ...(from ? { from } : {}),
  };
  return addHeat({ ...world, pursuit, ...(errands.length ? { errands } : {}) }, district, crime, now);
}

// ---- A witness caught on the way (2026-12-24, house rule; the books give no police): one walking to the garrison to report a crime (an errand "report") who is
// stopped before getting there, talked down or silenced, never tells the law. The search it was to start is called off, when it was the only way the law heard
// (the pursuit's `via` is "witness"), and the patrols that were to set out on its arrival stay where they are. What people say of it (the heat) stays.
export const witnessOnTheWay = (world: World, who: string, now: number): boolean =>
  (world.errands ?? []).some((e) => e.kind === "report" && e.who === who && now >= e.leaveAt && now < e.arriveAt);
export function interceptWitness(world: World, who: string, now: number): World {
  const errand = (world.errands ?? []).find((e) => e.kind === "report" && e.who === who && now >= e.leaveAt && now < e.arriveAt);
  if (!errand) return world;
  const errands = (world.errands ?? []).filter((e) => e !== errand && !(e.kind === "dispatched" && e.leaveAt === errand.arriveAt));
  const toldOtherwise = !!world.pursuit && world.pursuit.via !== "witness";
  const { pursuit, ...rest } = world;
  return { ...rest, errands, ...(toldOtherwise ? { pursuit } : {}) };
}

// The squads of a search that has no garrison to come from: they come to the scene, as many as the officers can make up
function startSquads(areaId: string, arrivesAt: number, officers: number, squads: number, heavy: boolean): Squad[] {
  const n = Math.max(1, Math.min(squads, officers));
  return Array.from({ length: n }, (_, i) => ({ id: `sq-${arrivesAt}-${i}`, at: areaId, count: Math.max(1, Math.ceil(officers / n)), heavy, next: arrivesAt, step: 0 }));
}

// ---------------------------------------------------------------------------------------------
// Criminal reputation, the watch calming down, the search on foot, the comms and the shelter
// (house rules; the books give none of this). Three cooldowns run side by side:
//  - the watch in a place calms down (`calmedAt`) ten minutes after the party has left where
//    the watchers can see it, and goes back to unaware;
//  - the search is short: the officers' time on the case (`searchUntil`, see reportCrime);
//  - the criminal reputation of a settlement is long: each crime adds points, and a day takes one
//    away. Heat 3 and up blockades the ways out of the settlement and stops vehicles while a search
//    is on, until the search cooldown is over.
// Officers in a search walk the district rather than wait for the party: a squad moves a room
// every two minutes (`advanceSearch`), questions whoever is in the room and sees the party when it
// walks in on them (a Stealth check, `squadSightDC`). People who saw the party tell the squad who
// it is when they are questioned, and those with a commlink call security (`noteArrival`) unless
// a comm jammer is running; the party can stop a call (`interceptCall`).
// ---------------------------------------------------------------------------------------------

export const WATCH_COOLDOWN = 10; // minutes out of sight before the watch in a place calms down
export const HEAT_POINTS: Record<Crime, number> = { trespass: 1, theft: 2, brawl: 2, assault: 3, heinous: 5 };
export const HEAT_DAY = 1440; // minutes for one point of heat to fade
export const SEARCH_STEP = 2; // minutes a squad takes to walk from one room to the next
export const REPORT_MINUTES = 2; // minutes before a call to security is put through

export const heatLevel = (points: number) => (points >= 9 ? 3 : points >= 6 ? 2 : points >= 3 ? 1 : 0);

// The heat of a settlement now: the points it had, less a day's fading for each day since
export function heatAt(world: World, settlementId: string, now: number): number {
  const h = world.heat?.[settlementId];
  if (!h) return 0;
  return Math.max(0, h.points - Math.floor(Math.max(0, now - h.at) / HEAT_DAY));
}

export function addHeat(world: World, settlementId: string, crime: Crime, now: number): World {
  const points = heatAt(world, settlementId, now) + HEAT_POINTS[crime];
  return { ...world, heat: { ...(world.heat ?? {}), [settlementId]: { points, at: now } } };
}

// A blockade holds the ways out of a settlement, and its vehicles, while the search is on
export function blockadeAt(world: World, settlementId: string, now: number): boolean {
  const p = world.pursuit;
  return !!p && p.district === settlementId && now < p.searchUntil && heatLevel(heatAt(world, settlementId, now)) >= 3;
}

// Why an exit cannot be taken at this minute (a blockade), or nothing
export function blockedExit(world: World, fromId: string, exit: Pick<Exit, "to">, now: number): string | undefined {
  const from = settlementOf(world, fromId);
  if (blockadeAt(world, from, now) && settlementOf(world, exit.to) !== from) return "the officers hold the way out of the settlement until the search is called off";
  return undefined;
}

// The watch in a place is calm when the party has been out of its sight for the cooldown
export const calmedAt = (area: Pick<Area, "calmAt">, now: number) => area.calmAt !== undefined && now >= area.calmAt;

// Can the watchers in one place see the party in another (the same place, or the roofs and
// catwalks in sight of it)?
export function inSight(world: World, watcherId: string, partyId: string): boolean {
  if (watcherId === partyId) return true;
  return exposedRooms(world, watcherId).some((r) => r.id === partyId) || exposedRooms(world, partyId).some((r) => r.id === watcherId);
}

// The party leaves a place: if the watchers there cannot see where it went, their watch starts to calm
export function leaveSight(world: World, fromId: string, toId: string, now: number): World {
  const area = world.areas[fromId];
  if (!area || !watchersAt(world, fromId).length || inSight(world, fromId, toId)) return world;
  return { ...world, areas: { ...world.areas, [fromId]: { ...area, calmAt: now + WATCH_COOLDOWN } } };
}
export const hasCommlink = (o: Occupant) => (o.loadout ?? []).some((n) => /^commlink/i.test(n));
const isReporter = (o: Occupant) => isCivilian(o) && o.disposition === "neutral" && hasCommlink(o);

// The party is in a place of the district being searched: the people there see it, and those with
// a commlink who are not friends call security (unless a comm jammer is running in the district)
export function noteArrival(world: World, areaId: string, now: number, jammed: boolean): World {
  const p = world.pursuit;
  const area = world.areas[areaId];
  if (!p || !area || now >= p.searchUntil || settlementOf(world, areaId) !== p.district) return world;
  const people = area.occupants.filter(isCivilian);
  if (!people.length) return world;
  const seen = p.seen?.includes(areaId) ? p.seen : [...(p.seen ?? []), areaId];
  const callers = jammed ? [] : area.occupants.filter(isReporter).filter((o) => !(p.reports ?? []).some((r) => r.area === areaId && r.who === o.name));
  const reports = [...(p.reports ?? []), ...callers.map((o) => ({ area: areaId, at: now + REPORT_MINUTES, who: o.name }))];
  return { ...world, pursuit: { ...p, seen, known: areaId, reports } };
}

// Stops a call to security from being put through (the party talked the caller down or cut the line)
export function interceptCall(world: World, areaId: string, who: string): World {
  const p = world.pursuit;
  if (!p?.reports) return world;
  return { ...world, pursuit: { ...p, reports: p.reports.filter((r) => !(r.area === areaId && r.who === who)) } };
}

// The Stealth check a squad's passive Perception sets against the party; a sheltered party is hard to find
export const squadSightDC = (p: Pursuit, sheltered: boolean) => (sheltered ? 15 : 10 + (p.heavy ? 2 : 0));

// The rooms a squad can walk to from here: the exits in the same settlement, and the other
// buildings of the district from the street
export function searchNeighbours(world: World, settlementId: string, id: string): string[] {
  const inTown = (a: string) => {
    const k = world.areas[a]?.kind;
    return (k === "room" || k === "building") && settlementOf(world, a) === settlementId;
  };
  const out = new Set<string>();
  for (const e of exitsOf(world, id)) if (!e.needsShip && !e.hidden && inTown(e.to)) out.add(e.to);
  const district = districtAt(world, id);
  if (world.areas[id]?.kind === "building" && district) for (const b of district.buildingIds) if (b !== id) out.add(b);
  return [...out];
}

export interface SearchStep {
  world: World;
  // A squad has walked in on the party: where, and the Stealth DC to stay hidden from it
  sighted?: { squad: Squad; area: string; dc: number };
  // A line for the map's status: what the officers did
  note?: string;
}

// Moves the squads of the search on to `now`. They walk the district, or straight for the party
// once the search knows who it is. Stops at the first squad that walks in on the party, so the
// caller can roll for it and call again.
export function advanceSearch(world: World, now: number, party: { area: string; jammed: boolean }): SearchStep {
  const p = world.pursuit;
  if (!p?.squads || now >= p.searchUntil) return { world };
  let pur: Pursuit = { ...p, squads: p.squads.map((s) => ({ ...s })) };
  let note: string | undefined;
  // Calls put through (a jammer stops them) make the search know who the party is
  const due = (pur.reports ?? []).filter((r) => r.at <= now);
  if (due.length) {
    pur = { ...pur, reports: (pur.reports ?? []).filter((r) => r.at > now) };
    for (const r of due) {
      if (party.jammed) continue;
      pur = { ...pur, identified: true };
      note = `${r.who} called security: the officers know who the party is.`;
    }
  }
  // (Nothing to do returns the same world, so the caller saves nothing.)
  if (!due.length && !pur.squads!.some((s) => s.next <= now && s.next < pur.searchUntil)) return { world };
  for (const squad of pur.squads!) {
    while (squad.next <= now && squad.next < pur.searchUntil) {
      if (squad.to) {
        // Answering the call: running for the scene a room at a time (house rule), the whole way on foot
        if (squad.at !== squad.to) {
          const path = townPath(world, pur.district, squad.at, squad.to);
          squad.at = path && path.length > 1 ? path[1] : squad.to;
        }
        squad.next += RUN_STEP;
        if (squad.at === squad.to) {
          squad.to = undefined;
          squad.step = 0;
          note = `${squad.count} ${squad.heavy ? "troopers" : "constables"}${squad.from ? ` from ${squad.from}` : ""} reach ${world.areas[squad.at]?.name ?? "the scene"}.`;
        }
      } else {
        if (squad.step > 0) {
          let hop: string | undefined;
          const path = pur.identified && pur.known ? findPath(world, squad.at, pur.known) : null;
          if (path && path.length > 1) hop = path[1];
          else {
            const options = searchNeighbours(world, pur.district, squad.at);
            if (options.length) hop = createRandom(Math.imul(pur.arrivesAt, 1009) + Math.imul(squad.step, 7919) + [...squad.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0)).pick(options);
          }
          if (hop) squad.at = hop;
        }
        squad.step += 1;
        squad.next += SEARCH_STEP;
        const here = world.areas[squad.at];
        if (!here) continue;
        // Questioning: the people in the room tell what they saw, and if the party was seen here, who it is
        if (here.occupants.some(isCivilian)) {
          note = `${squad.count} ${squad.heavy ? "troopers" : "constables"} question the people of ${here.name}${pur.seen?.includes(here.id) ? ": they know the party's face" : ""}.`;
          if (pur.seen?.includes(here.id) && !pur.identified) pur = { ...pur, identified: true };
        }
      }
      // Sight: a squad walks in on the party, here or on a roof or catwalk in its sight
      if (squad.at === party.area || exposedRooms(world, party.area).some((r) => r.id === squad.at)) {
        const dc = squadSightDC(pur, pur.sheltered === party.area);
        return { world: { ...world, pursuit: { ...pur, squads: pur.squads!.map((s) => (s.id === squad.id ? squad : s)), lastNote: note ?? pur.lastNote } }, sighted: { squad: { ...squad }, area: squad.at, dc }, note };
      }
    }
  }
  return { world: { ...world, pursuit: { ...pur, lastNote: note ?? pur.lastNote } }, note };
}

// The owner of a room hides the party in it (or a room in the same building they keep for it): a
// hidden way or a locked door is opened for the search (house rule; a Persuade check)
export const shelterOwner = (o: Occupant) => isCivilian(o) && /bartender|barkeep|innkeep|resident|owner|landlord|proprietor|keeper|merchant|overseer|manager|mechanic|medic/i.test(o.role + " " + o.name);

export function grantShelter(world: World, fromId: string, exit: Exit): World {
  const target = world.areas[exit.to];
  if (!target || !world.pursuit) return world;
  const paths = exit.pathId ? world.paths.map((path) => (path.id === exit.pathId ? { ...path, locked: undefined, hidden: undefined } : path)) : world.paths;
  const areas = { ...world.areas, [target.id]: target.secretEntry ? { ...target, secretEntry: { ...target.secretEntry, found: true } } : target };
  return { ...world, paths, areas, pursuit: { ...world.pursuit, sheltered: target.id } };
}

// A squad that has found the party stops being a squad of the search (it is in the room now)
export const retireSquad = (world: World, squadId: string): World =>
  world.pursuit?.squads ? { ...world, pursuit: { ...world.pursuit, squads: world.pursuit.squads.filter((s) => s.id !== squadId) } } : world;

// The rooms of a building an owner could open for the party: those a hidden or locked way leads to
export const shelterExits = (world: World, fromId: string): Exit[] =>
  exitsOf(world, fromId).filter((e) => (e.hidden || e.locked || e.secret) && world.areas[e.to]?.kind === "room" && world.areas[e.to]?.parentId === world.areas[fromId]?.parentId);

// Where the search stands at a minute: coming (the officers are on their way), searching (they are
// out and the district is being searched), or nothing (no search, or it is over)
export function pursuitAt(world: World, now: number, areaId?: string): { phase: "coming" | "searching"; minutes: number; here: boolean; pursuit: Pursuit } | null {
  const p = world.pursuit;
  if (!p || now >= p.searchUntil) return null;
  const here = !!areaId && settlementOf(world, areaId) === p.district;
  return now < p.arrivesAt ? { phase: "coming", minutes: p.arrivesAt - now, here, pursuit: p } : { phase: "searching", minutes: p.searchUntil - now, here, pursuit: p };
}

// The party lies low in the district being searched, with this Stealth check. It holds, and the
// search is called off; or they are caught, and fined.
export const lieLowDC = (p: Pursuit) => 12 + p.officers + (p.heavy ? 2 : 0);

export function lieLow(world: World, check: number): { world: World; caught: boolean; fine: number } {
  const p = world.pursuit;
  if (!p) return { world, caught: false, fine: 0 };
  const dc = lieLowDC(p);
  if (check >= dc) return { world: { ...world, pursuit: undefined }, caught: false, fine: 0 };
  const law = Math.max(1, lawAt(world, p.scene));
  return { world: { ...world, pursuit: undefined }, caught: true, fine: 100 * CRIMES[p.crime] * law * (p.heavy ? 2 : 1) };
}

// The lawmen who can see what is done in a place: those in it and, in the open, on the roofs and catwalks
export function lawmenAt(world: World, areaId: string): Occupant[] {
  const area = world.areas[areaId];
  if (!area) return [];
  return [area, ...exposedRooms(world, areaId)].flatMap((a) => a.occupants.filter(isLawman));
}

export function lawWatchDC(world: World, areaId: string): number {
  const area = world.areas[areaId];
  const best = Math.max(1, ...lawmenAt(world, areaId).map((o) => o.saves?.wisdom ?? 1));
  return 10 + best + (area && alarmOf(world, area) ? 5 : 0);
}

// Every lawman who can see the party turns on it. `block` is a stat block for those who have none.
export function turnLawmen(world: World, areaId: string, block?: Occupant): World {
  const areas = { ...world.areas };
  for (const id of [areaId, ...exposedRooms(world, areaId).map((r) => r.id)]) {
    const area = areas[id];
    if (!area || !area.occupants.some(isLawman)) continue;
    areas[id] = {
      ...area,
      occupants: area.occupants.map((o) => {
        if (!isLawman(o)) return o;
        if (o.hitPoints || !block) return { ...o, disposition: "hostile" as const, routine: undefined };
        return { ...block, id: o.id, name: o.name, role: o.role, species: o.species, count: o.count, loadout: o.loadout.length ? o.loadout : block.loadout, disposition: "hostile" as const, wounds: undefined, routine: undefined };
      }),
    };
  }
  return setAlert({ ...world, areas }, areaId, ALERT.attacking);
}

// Lawmen on patrol who are in a place now are really there (their day puts them there, see Routines): they come off their rounds and
// stand in it, so that the party's doing something under their eyes can be seen, and turned on
export function pullPatrols(world: World, areaId: string, now: number): World {
  const live = withPresence(world, now);
  let areas = world.areas;
  for (const id of [areaId, ...exposedRooms(world, areaId).map((r) => r.id)]) {
    for (const o of live.areas[id]?.occupants ?? []) {
      if (!o.routine?.patrol || !isLawman(o)) continue;
      const home = Object.values(areas).find((a) => a.occupants.some((x) => x.id === o.id));
      if (!home || home.id === id || !areas[id]) continue;
      areas = { ...areas, [home.id]: { ...home, occupants: home.occupants.filter((x) => x.id !== o.id) }, [id]: { ...areas[id], occupants: [...areas[id].occupants, { ...o, routine: undefined }] } };
    }
  }
  return areas === world.areas ? world : { ...world, areas };
}

export const maxSquads = (p: Pursuit) => (p.heavy || p.cartel ? 3 : 2);

// A squad of the search finds the party in this area: it stands there, hostile, and attacks
export function engageOfficers(world: World, areaId: string, block: Occupant, now: number, count = world.pursuit?.officers ?? 1): World {
  const p = world.pursuit;
  const area = world.areas[areaId];
  if (!p || !area) return world;
  const squad: Occupant = {
    ...block,
    id: `o-law-${now}-${p.met?.length ?? 0}`,
    name: p.cartel ? "Syndicate enforcers" : p.heavy ? "Security troopers" : "Constables",
    role: "guard",
    disposition: "hostile",
    count: Math.max(1, Math.min(6, count)),
    wounds: undefined,
    routine: undefined,
  };
  const met = [...(p.met ?? []), areaId];
  const placed: World = { ...world, areas: { ...world.areas, [areaId]: { ...area, occupants: [...area.occupants, squad] } }, pursuit: { ...p, met } };
  return setAlert(placed, areaId, ALERT.attacking, false);
}
