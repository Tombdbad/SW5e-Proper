// Going somewhere: the ways out taken on foot, by ride and by ship, the legs of a trip, and rides bought, taken, stolen and mended.
import { type Exit, type Ride, HAZARD_HOUR, kmOf, forceAlignOf, isWaterCraft, trailOf, roadAmbushers, roadAmbush, waterOf, isSubmersible, settlementOf, domeOf, tripMinutes, isLowFuel, LIMP_FACTOR, dayOf, clockText, fuelAfter, searchedAt, lawAt, childrenOf, watchersOf, arrivalAlert, setAlert, ALERT, watchDC, type World, leaveSight, noteArrival, chaseResult, type RoadAmbush, type Occupant, blockedExit, afterHoursLock, verticalMove, PATIO_SENSOR_DC, updateArea, type Ship, type PartyShip, berthOf, hazardsAt, exposure, waterwayOf, groundRides, hasRidesForHire, liftsBetween, blockadeAt, type Area, type Vehicle, reportCrime, type PartyVehicle, kitAlias, type TradeLine, makeOf, SEATS, BEAST_LIMIT, companionFrom, type Supplies, type Crime, type Protections, type Transport, type Companion, type Ledger } from "@shared/logic";
import { isGroupExit } from "@shared/logic/coop";
import { coopOthers } from "@/lib/coop";
import { toast } from "sonner";
import { useClock, useTransit } from "@/components/Map/LocalMap";
import { TEST_MENU, WATCH_NOTE_SHOOTER, WATCH_NOTE, type PlayState, type d20, type CheckPlan, type CheckResult } from "@/components/Play/playState";
import { planTrip, type LegTime, legPar, driveMinutes, blockPursuit, type Leg } from "@shared/logic/roadtrip";
import monsterData from "@shared/data/sw5e/monsters.json";
import type { Sw5eMonster } from "@shared/data";
import { useRun } from "@/components/Map/interiors/stick";
import type { MinigameResult } from "@/components/Map/FlightScene";
import { getStarshipSize } from "@/lib/sw5e/starships";
import type { PlayMode } from "@shared/logic/shooter";
import type { Load, DayResult } from "@shared/logic/gear";

export interface UseJourneysNeeds {
  here: Area | null;
  world: World | null;
  fromRoom: React.MutableRefObject<boolean>;
  coopHere: boolean;
  openRoom: (exit: Exit, aboard: boolean) => undefined;
  vehicles: PartyVehicle[];
  character: any;
  level: number;
  equipmentData: any[];
  setTrip: React.Dispatch<React.SetStateAction<{ exit: Exit; ride: Ride; legs: Leg[]; i: number; hull: number; took: LegTime[]; riders: Occupant[][]; pursuit: { a: RoadAmbush; riders: Occupant[]; } | null; phase: "ask" | "drive"; vehicle: string; seed: number; water?: string; look?: string; seats?: number; } | null>>;
  tripBy: (exit: Exit) => { ship: PartyShip | undefined; reason: string; fare: number; };
  setRoadHit: React.Dispatch<React.SetStateAction<{ exit: Exit; ride: Ride; a: RoadAmbush; riders: Occupant[]; seed: number; chase?: boolean; } | null>>;
  loadNow: () => Load;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  play: PlayState;
  patchPlay: (changes: Record<string, any>) => Promise<void>;
  supplies: Supplies;
  liveDays: (upTo: number, how?: "passenger" | "ship" | "wild") => { r: DayResult; exhausted: number; } | undefined;
  departed: React.MutableRefObject<string | null>;
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
  ships: PartyShip[];
  setCameFrom: React.Dispatch<React.SetStateAction<string | null>>;
  searchParty: (areaId: string, why: string, d20?: number) => undefined;
  explore: (areaId?: string, alsoSave?: Record<string, any>, then?: (built: World) => World) => Promise<void>;
  playMode: PlayMode;
  sneaking: boolean;
  stealthRoll: () => { roll: number; bonus: number; total: number; };
  clockNow: () => number;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  trip: { exit: Exit; ride: Ride; legs: Leg[]; i: number; hull: number; took: LegTime[]; riders: Occupant[][]; pursuit: { a: RoadAmbush; riders: Occupant[]; } | null; phase: "ask" | "drive"; vehicle: string; seed: number; water?: string; look?: string; seats?: number; } | null;
  roadFight: (amb: NonNullable<{ exit: Exit; ride: Ride; a: RoadAmbush; riders: Occupant[]; seed: number; chase?: boolean; } | null>, riders: Occupant[]) => undefined;
  clockMinutes: number;
  hostiles: Occupant[];
  allowed: boolean;
  cameFrom: string | null;
  unseen: (what: string) => boolean;
  alert: number;
  unlock: (exit: Exit) => Promise<undefined>;
  afterHours: React.MutableRefObject<Map<string, number>>;
  breakIn: (buildingId: string, dc: number) => Promise<void>;
  lawUnseen: (what: string, crime: Crime) => boolean;
  askCheck: (plan: CheckPlan) => Promise<CheckResult | null>;
  fallOutside: (feet: number, jumped: boolean) => Promise<number | null>;
  wearingNow: string[];
  carries: (pattern: RegExp) => any;
  abilityCheck: (what: string, dc: number, abilities: string[], _trained?: boolean, more?: Partial<CheckPlan>) => Promise<boolean>;
  skilled: (skill: string) => any;
  cancelledCheck: React.MutableRefObject<boolean>;
  lockKit: () => string | undefined;
  trainedWith: (name: string) => boolean;
  latestWorld: () => World | undefined;
  passageRate: number;
  fuelCap: (ship: Pick<PartyShip, "size" | "mods" | "fuel">) => number;
  protections: () => Protections;
  transport: Transport | undefined;
  party: Companion[];
  beasts: Companion[];
  riding: Companion | undefined;
  toolsCarried: string[];
  toolRoll: (name: string, dc: number, what: string, ability?: string, extra?: number) => Promise<{ success: boolean; total: number; roll: number; bonus: number; cancelled?: boolean; }>;
  newId: (prefix: string) => string;
  ledger: Ledger;
  traderLedger: (id: string) => { bought: Record<string, number>; sold: Record<string, number>; haggle?: "won" | "lost" | "tried"; stolen?: Record<string, number>; };
  beastsFull: boolean;
  mountStat: (name: string) => { id: string; name: string; };
  mountsTable: { name: string; cost: number; speed: number; capacity: number; }[];
  saveParty: (next: Companion[], extra?: Record<string, any>) => Promise<void>;
}

export function useJourneys({
  here, world, fromRoom, coopHere, openRoom, vehicles, character, level, equipmentData, setTrip, tripBy, setRoadHit, loadNow, saveCharacter, play,
  patchPlay, supplies, liveDays, departed, pass, ships, setCameFrom, searchParty, explore, playMode, sneaking, stealthRoll, clockNow, saveCampaign,
  trip, roadFight, clockMinutes, hostiles, allowed, cameFrom, unseen, alert, unlock, afterHours, breakIn, lawUnseen, askCheck, fallOutside, wearingNow,
  carries, abilityCheck, skilled, cancelledCheck, lockKit, trainedWith, latestWorld, passageRate, fuelCap, protections, transport, party, beasts,
  riding, toolsCarried, toolRoll, newId, ledger, traderLedger, beastsFull, mountStat, mountsTable, saveParty,
}: UseJourneysNeeds) {
  // `cleared`: the trip goes on without a roll for an ambush (one was rolled and dealt with)
  const travel = (exit: Exit, chosen?: Ride, cleared = false) => {
    if (!here || !world) return;
    // In a co-op game leaving the settlement is the party's: a room opens on every member's screen (CoopUI), and the trip is taken from it
    if (!cleared && !fromRoom.current && coopHere && isGroupExit(exit) && coopOthers().some((m) => m.connected)) return void openRoom(exit, false);
    // A place that kills without protection (no air, the crushing deep) is not walked into (the book: a few rounds)
    const deadly = deadlyAt(exit.to);
    if (deadly) return void toast.error(`${deadly.why}: ${HAZARD_HOUR[deadly.hazard].text}`);
    // The party's own speeder over a road is always driven, never skipped (the trip minigame opens); `cleared` is the trip arriving
    const driven = exit.needsShip || cleared ? undefined : chosen ?? defaultRide(ridesFor(exit));
    if (driven?.vehicleId && !driven.blocked && (kmOf(exit.travel) ?? 0) > 0) {
      const chosen = driven;
      const vehicle = vehicles.find((v) => v.id === chosen.vehicleId);
      const force = forceAlignOf(character?.forceAlignment);
      const side = force !== "None" ? force : /good/i.test(character?.alignment ?? "") ? "Light" : /evil/i.test(character?.alignment ?? "") ? "Dark" : "None";
      const seed = (Math.floor(useClock.getState().minutes) * 2654435761 + Array.from(exit.to).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) | 0, 7)) >>> 0;
      // (the test build's switches: localStorage sw5e.ambush = 1 ambushes every trip, sw5e.roadblock = 1 puts a roadblock on every one)
      const flag = (key: string) => TEST_MENU && (() => { try { return localStorage.getItem(key) === "1"; } catch { return false; } })();
      const always = flag("sw5e.ambush") && flag("sw5e.roadblock") ? "both" : flag("sw5e.ambush") ? "ambush" : flag("sw5e.roadblock") ? "block" : undefined;
      // (a water craft goes over open water, leg after leg: shared/logic "Over the water")
      const water = isWaterCraft(vehicle);
      const legs = planTrip(world, exit.to, { km: kmOf(exit.travel) ?? 0, biome: String(trailOf(world, exit.to).find((a) => a.kind === "planet")?.type ?? "temperate"), level, alignment: side, wanted: !!world.pursuit, seed, always, water });
      const riders = legs.map((leg, i) => (leg.ambush ? roadAmbushers(monsterData as unknown as Sw5eMonster[], equipmentData as any, leg.ambush, level, `${seed}-${i}`) : []));
      return void setTrip({ exit, ride: chosen, legs, i: 0, hull: 99, took: [], riders, pursuit: null, phase: riders[0].length ? "ask" : "drive", vehicle: String(vehicle?.model ?? "Landspeeder"), seed, look: vehicle?.look, seats: vehicle?.seats, ...(water ? { water: vehicle?.look } : {}) });
    }
    const changes: Record<string, any> = { currentLocation: exit.to };
    const { ship: flying } = exit.needsShip ? tripBy(exit) : { ship: undefined };
    // A route over the ground goes by the ride chosen (on foot, a mount, a speeder, a hired ride)
    const rides = exit.needsShip ? [] : ridesFor(exit);
    const ride = chosen ?? defaultRide(rides);
    if (ride?.blocked) return void toast.error(`${ride.label}: ${ride.blocked}.`);
    // In the party's own speeder, or in the saddle, between places a road joins, the riders of whoever hunts the party may be waiting (seeded by the trip and
    // the minute; the Light- or Dark-sided by the character's Force alignment, else by their alignment)
    if (!cleared && (ride?.vehicleId || ride?.mountId) && (kmOf(exit.travel) ?? 0) > 0) {
      const force = forceAlignOf(character?.forceAlignment);
      const side = force !== "None" ? force : /good/i.test(character?.alignment ?? "") ? "Light" : /evil/i.test(character?.alignment ?? "") ? "Dark" : "None";
      const seed = (Math.floor(useClock.getState().minutes) * 2654435761 + Array.from(exit.to).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) | 0, 7)) >>> 0;
      // (the test build's switch: localStorage sw5e.ambush = 1 ambushes every trip)
      const always = TEST_MENU && (() => { try { return localStorage.getItem("sw5e.ambush") === "1"; } catch { return false; } })();
      const a = roadAmbush(world, exit.to, { alignment: side, wanted: !!world.pursuit, seed, always });
      if (a) {
        const riders = roadAmbushers(monsterData as unknown as Sw5eMonster[], equipmentData as any, a, level, String(seed));
        if (riders.length) return void setRoadHit({ exit, ride, a, riders, seed });
      }
    }
    // Over the carrying capacity the speed is 5 feet (pushing and dragging): no journey on foot
    if (!exit.needsShip && (!ride || /foot/i.test(ride.label)) && exit.via === "path" && loadNow().level === 3) return void toast.error(`You carry ${loadNow().weight} lb, more than your ${loadNow().capacity} lb: leave something, or get a hovercart or a beast of burden.`);
    if (ride?.fare) {
      if (ride.fare > (character.credits ?? 0)) return void toast.error(`A ride costs ${ride.fare} credits and you have ${character.credits ?? 0}.`);
      saveCharacter({ credits: character.credits - ride.fare });
      toast.info(`Ride paid: ${ride.fare} credits (house rule: the books price no fares).`);
    }
    if (ride?.vehicleId) changes.vehicles = vehicles.map((v) => (v.id === ride.vehicleId ? { ...v, areaId: exit.to, berth: undefined } : v));
    const sub = ride?.vehicleId && waterOf(world, exit.to) === "under" ? vehicles.find((v) => v.id === ride.vehicleId && isSubmersible(v)) : undefined;
    // (going in through a way in at the helm, the map moors the craft where it was left: only leaving the place lets go of the helm)
    if (sub || (play.afloat && settlementOf(world, exit.to) !== settlementOf(world, here.id))) patchPlay({ afloat: sub?.id });
    // Come to a place under the sea from another by anything but a submersible: set down inside its first dome (house rule, shared/logic domeOf)
    const dome = !sub && !exit.needsShip && waterOf(world, exit.to) === "under" && world.areas[exit.to]?.kind !== "room" && settlementOf(world, exit.to) !== settlementOf(world, here.id) ? domeOf(world, exit.to) : undefined;
    if (dome) {
      changes.currentLocation = dome;
      toast.info(`${ride?.label ?? "The ride"} cannot go under the water: you are taken down and in through the lock of ${world.areas[world.areas[dome]?.parentId ?? ""]?.name ?? "the first dome"} (house rule).`);
    }
    const took = ride ? ride.minutes : tripMinutes(exit, Number(flying?.hyperdriveClass) || 1) * (flying && isLowFuel(flying) ? LIMP_FACTOR : 1);
    // The days on the way are lived as the party travels them (see liveDays): aboard its own ship, as passengers (a fare, a hired ride),
    // or on the roads
    const arrival = dayOf(useClock.getState().minutes + took);
    if (arrival > supplies.day) liveDays(arrival, exit.needsShip ? (flying ? "ship" : "passenger") : ride?.fare ? "passenger" : "wild");
    // (the time on the way is not spent where the party set out from: see `departed`)
    departed.current = here.id;
    Object.assign(changes, pass(took));
    if (ride) toast.info(`${ride.label}: ${rideText(took)} to ${world.areas[exit.to]?.name}; it is ${clockText(useClock.getState().minutes)}.`);
    else if (took >= 60) toast.info(`${Math.round(took / 6) / 10} hours on the way${exit.needsShip && !exit.travel ? " (house rule: an hour between the surface and orbit)" : ""}: it is ${clockText(useClock.getState().minutes)}.`);
    if (exit.needsShip) {
      const { ship, fare } = tripBy(exit);
      if (ship) {
        changes.starships = ships.map((s) => (s.id === ship.id ? { ...s, fuel: fuelAfter(s, exit.fuel ?? 0), areaId: exit.to, hangar: undefined } : s));
      } else if (fare > (character.credits ?? 0)) {
        toast.error(`Passage costs ${fare} credits and you have ${character.credits ?? 0}.`);
        return;
      } else if (fare) {
        saveCharacter({ credits: character.credits - fare });
        toast.info(`Passage paid: ${fare} credits.`);
      }
    }
    setCameFrom(here.id);
    const target = world.areas[exit.to];
    // Searched going through customs or a checkpoint (any law), and on landing at a port where the law is policed or strict
    if (!exit.secret && ((searchedAt(target) && lawAt(world, target.id) >= 1) || (exit.needsShip && target.kind === "settlement" && lawAt(world, target.id) >= 2))) {
      setTimeout(() => searchParty(target.id, searchedAt(target) ? target.name : `Customs at ${target.name}`), 150);
    }
    if (childrenOf(world, target.id).length === 0 && ["system", "planet", "settlement", "building"].includes(target.kind)) {
      explore(target.id, changes);
    } else {
      // Whoever is hostile there notices the party, or not, by how it comes in
      if (watchersOf(target).length && playMode === "shooter") {
        // (the shooter rolls nothing at the door: come in sneaking (Move quietly, or crouched) and nobody there has seen the party yet, and
        // the eye shows whether they do (the notice loop); walk in openly and they have)
        const quiet = exit.secret || sneaking || useRun.getState().crouch || useRun.getState().prone;
        const level = arrivalAlert(world, target.id, quiet ? "secret" : "open");
        changes.galaxyMap = setAlert(world, target.id, level);
        toast[level <= ALERT.suspicious ? "success" : "error"](quiet ? (level <= ALERT.suspicious ? "You slip in: nobody has seen you yet. Keep out of their sight." : `Coming in: ${WATCH_NOTE_SHOOTER[level]}`) : `Walking in openly: ${WATCH_NOTE_SHOOTER[level]}`);
      } else if (watchersOf(target).length) {
        const approach = exit.secret ? "secret" : sneaking ? "sneak" : "open";
        const { roll, bonus, total } = approach === "sneak" ? stealthRoll() : { roll: 0, bonus: 0, total: 0 };
        const level = arrivalAlert(world, target.id, approach, total);
        changes.galaxyMap = setAlert(world, target.id, level);
        const how = approach === "secret" ? `Through the ${target.secretEntry?.name.toLowerCase() ?? "secret way"}` : approach === "sneak" ? `Sneaking in (Stealth ${roll} ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)} = ${total} against ${watchDC(world, target.id)})` : "Walking in openly";
        toast[level <= ALERT.suspicious ? "success" : "error"](`${how}: ${WATCH_NOTE[level]}`);
      }
      // Out of the sight of those who watched this place, their watch calms down (WATCH_COOLDOWN);
      // a search the party is in is seen by whoever is there, and called by those with a comm
      let next: World = (changes.galaxyMap as World | undefined) ?? world;
      next = leaveSight(next, here.id, exit.to, clockNow());
      next = noteArrival(next, exit.to, clockNow(), (character?.playState?.jammerUntil ?? 0) > clockNow());
      if (next !== world) changes.galaxyMap = next;
      saveCampaign(changes);
    }
  };

  // A leg of the trip driven: the party's time and hull are kept; a roadblock rammed sends its riders after the party on the next leg; a chase lost
  // (or a speeder shot out from under the party with riders still on it) is the fight at the roadside, which ends the trip; the end of the last leg
  // is the arrival, in the time of the whole drive (house rules, shared/logic/roadtrip.ts)
  const tripLegDone = (r: MinigameResult) => {
    if (!trip || r.kind !== "road" || !world || !character) return;
    const leg = trip.legs[trip.i];
    const me = r.race.racers.find((x) => x.party)!;
    const riders = [...(leg.ambush ? trip.riders[trip.i] : []), ...(trip.pursuit?.riders ?? [])];
    const a = trip.pursuit?.a ?? leg.ambush;
    const times: LegTime[] = [...trip.took, { par: legPar(r.metres), took: me.finish }];
    if (r.stop?.paid) saveCharacter({ credits: Math.max(0, (character.credits ?? 0) - r.stop.paid) });
    const ride = { ...trip.ride, pilot: false, minutes: driveMinutes(trip.ride.minutes, times) };
    if (r.race.chase && a) {
      const end = chaseResult(r.race);
      if (end.outcome === "caught") {
        setTrip(null);
        return roadFight({ exit: trip.exit, ride, a, riders, seed: trip.seed }, riders.filter((o) => end.left.includes(o.name)));
      }
      toast.success(`${end.note.charAt(0).toUpperCase()}${end.note.slice(1)}.`);
    } else if (me.wrecked) toast.error("Your speeder gave out on the road and was towed on, patched (house rule: a wreck costs time, not the trip).");
    const hull = me.wrecked || me.hull < 1 ? 4 : me.hull;
    if (trip.i + 1 < trip.legs.length) {
      let pursuit: { a: RoadAmbush; riders: Occupant[] } | null = null;
      // (guards who rode after the party in the leg itself have had their chase)
      if (r.stop?.outcome === "run" && leg.block && !r.race.block?.mounted) {
        const chase = blockPursuit(world, leg.block);
        pursuit = { a: chase, riders: roadAmbushers(monsterData as unknown as Sw5eMonster[], equipmentData as any, chase, level, `${trip.seed}-block${trip.i}`) };
        if (!pursuit.riders.length) pursuit = null;
      }
      const next = trip.i + 1;
      return void setTrip({ ...trip, i: next, hull, took: times, pursuit, phase: !pursuit && trip.riders[next].length ? "ask" : "drive" });
    }
    setTrip(null);
    travel(trip.exit, ride, true);
  };

  // Take an exit, as the watch allows: those who have stopped the party bar every way but the
  // way back; past those who have not, it takes a Stealth check
  const leaveBy = async (exit: Exit, ride?: Ride) => {
    // (someone already going up or down a wall is not sent anywhere else until they are there)
    if (useTransit.getState().now) return;
    const blocked =world && here ? blockedExit(world, here.id, exit, clockMinutes) : undefined;
    if (blocked) return void toast.error(`Blockade: ${blocked}.`);
    // Only those who can see the party (see SIGHT_SQUARES) get a say: a Stealth check to slip past.
    // A miss puts their watch up a step and the party may still go; it stops them only where they
    // attack, and then the fight begins where they stand.
    // (in the shooter mode nobody bars a door: the party runs, and a fight it runs from ends as one it left)
    if (hostiles.length > 0 && !allowed && exit.to !== cameFrom && playMode !== "shooter") {
      const spotted = !unseen("Slipping past");
      if (spotted && alert + 1 >= ALERT.attacking) {
        // (said, not silent: a door that does nothing looks broken; and a fight that is not on is begun, the way a miss at "attacking" does)
        toast.error("They have you in their sights and bar the way: fight, talk, or go back the way you came.");
        return;
      }
    }
    if (exit.locked) return unlock(exit);
    // A shop that is shut for the night is locked (shared logic afterHoursLock)
    const door = exit.via === "enter" ? world?.areas[exit.to] : undefined;
    const shutDC = door?.kind === "room" && world ? afterHoursLock(world, door.parentId ?? "", clockNow()) : undefined;
    const picked = door ? afterHours.current.get(door.parentId ?? "") : undefined;
    if (shutDC !== undefined && door && !(picked !== undefined && clockNow() - picked < 780)) return breakIn(door.parentId!, shutDC);
    if (exit.scale && exit.scale.how !== "none") {
      // Up or down the outside of a building (shared/logic outsideClimbs): seen from the street where the law is about; a grappling
      // hook's line is climbed with Strength (Athletics), a minute a try (house rule); flying or friction grips need no check
      if (exit.via === "enter" && here?.danger === 0 && !lawUnseen("Climbing up the outside of a building", "trespass")) return;
      if (exit.scale.how === "hook") {
        const r = await askCheck({ what: `${exit.via === "enter" ? "Up" : "Down"} the grappling hook's line (house rule)`, dc: exit.scale.dc ?? 10, abilities: ["strength"], skills: ["athletics"] });
        if (!r) return;
        if (!r.success) {
          // Missed by 5 or more on the way up: a slip from halfway (house rule), a fall
          const level = (world?.areas[exit.to]?.layout?.level ?? 1) * 10;
          if (exit.via === "enter" && r.total <= (exit.scale.dc ?? 10) - 5) await fallOutside(Math.max(5, Math.round(level / 2)), false);
          else toast.error(exit.via === "enter" ? "The hook will not hold, or you slip back down: a minute gone." : "You lose your grip and climb back up: a minute gone.");
          return void saveCampaign(pass(1));
        }
      } else if (exit.scale.how === "leap") {
        // A running leap at the edge and a haul over it (house rule, 2026-10-27): Strength (Athletics); missed by 5 or more, a slip from
        // the top of the jump (a fall), else the climber drops back and loses a minute
        const r = await askCheck({ what: `Leap at the edge (${exit.scale.feet} ft.) and haul yourself over it (house rule)`, dc: exit.scale.dc, abilities: ["strength"], skills: ["athletics"] });
        if (!r) return;
        if (!r.success) {
          if (r.total <= exit.scale.dc - 5) await fallOutside(Math.max(5, Math.round(exit.scale.feet / 2)), false);
          else toast.error("You fall short of the edge and drop back: a minute gone.");
          return void saveCampaign(pass(1));
        }
      } else if (exit.scale.how === "jump") {
        if ((await fallOutside(exit.scale.feet, true)) === null) return;
      } else toast.info(`${exit.scale.by}: ${exit.via === "enter" ? "up" : "down"} without a check.`);
    }
    if (exit.climb) {
      // Out of a pit: Athletics, or Dexterity, a minute for each try. Friction-grip gear worn gives a climbing speed: no check (the
      // book); a grappling hook or fibercord line makes it a DC 5 easier climb (house rule)
      const grips = wearingNow.some((n) => /friction-grip/i.test(n));
      const line = carries(/grappling (hook|harpoon)|^fibercord/i);
      if (grips) toast.info("Friction-grip gear: you climb out without a check.");
      else {
        const ok = await abilityCheck(`Climbing out${line ? " (a line helps: DC -5, house rule)" : ""}`, Math.max(5, exit.climb - (line ? 5 : 0)), ["strength", "dexterity"], skilled("athletics"));
        if (cancelledCheck.current) return;
        if (!ok) return void saveCampaign(pass(1));
      }
    }
    // Up to a roof or down from one, by its ladder or by gear: the party is seen going up or down (the map carries the figure) before it
    // is on the roof or the street (2026-10-27, the user: it was jarring to appear on a roof). The fall of a jump down is dealt with above.
    const vertical = world && here ? verticalMove(world, here.id, exit) : null;
    if (vertical) await useTransit.getState().play(vertical);
    // A sensor on the way (patio doors, house rule): slipped past (Intelligence, a security or slicer's kit helps), else the alarm
    // goes up through the building; either way the party goes through
    if (exit.alarmed && exit.pathId) {
      const kit = lockKit();
      const ok = await abilityCheck("Slip past the sensor", PATIO_SENSOR_DC, ["intelligence"], !!kit && trainedWith(kit));
      if (cancelledCheck.current) return;
      const pathId = exit.pathId;
      const buildingOf = here?.kind === "room" ? here.parentId : undefined;
      travel(exit, ride);
      setTimeout(() => {
        const latest = latestWorld();
        if (!latest) return;
        let next: World = { ...latest, paths: latest.paths.map((p) => (p.id === pathId ? { ...p, alarmed: ok ? undefined : p.alarmed } : p)) };
        if (!ok && buildingOf) next = updateArea(next, buildingOf, { alarm: true }).world;
        saveCampaign({ galaxyMap: next });
        toast[ok ? "success" : "error"](ok ? "The sensor is slipped past: it will not trip now." : "The sensor trips: the alarm goes up through the building (house rule).");
      }, 80);
      return;
    }
    travel(exit, ride);
  };

  // A ship standing here becomes the party's: bought at its value, or taken as a prize when it
  // belonged to the enemy and nobody is left to stop it. It comes fuelled.
  const acquireShip = (ship: Ship, price: number) => {
    if (!world || !here) return;
    if (price > (character.credits ?? 0)) {
      toast.error(`${ship.name} costs ${price.toLocaleString()} credits and you have ${(character.credits ?? 0).toLocaleString()}.`);
      return;
    }
    if (price) saveCharacter({ credits: character.credits - price });
    const mine: PartyShip = { ...ship, voyage: undefined, owner: character.name, fuel: getStarshipSize(ship.size)?.fuelCapacity ?? 5, areaId: berthOf(world, here.id) };
    saveCampaign({
      // Taken from wherever the ship belongs (a ship on a voyage is kept at its home berth)
      galaxyMap: (() => {
        const base = Object.values(world.areas).find((a) => a.ships.some((s) => s.id === ship.id)) ?? here;
        return updateArea(world, base.id, { ships: base.ships.filter((s) => s.id !== ship.id) }).world;
      })(),
      starships: [...ships, mine],
    });
    toast.success(`${ship.name} is yours${price ? ` for ${price.toLocaleString()} credits` : ""}.`);
  };

  // Fill a ship's tanks at a port, as far as the credits go
  const refuel = (ship: PartyShip) => {
    const size = getStarshipSize(ship.size);
    const price = size?.fuelCost ?? passageRate;
    const units = Math.min(fuelCap(ship) - ship.fuel, Math.floor((character.credits ?? 0) / price));
    if (units <= 0) {
      toast.error(`Fuel is ${price} credits a unit here and you have ${character.credits ?? 0}.`);
      return;
    }
    saveCharacter({ credits: character.credits - units * price });
    saveCampaign({ starships: ships.map((s) => (s.id === ship.id ? { ...s, fuel: s.fuel + units } : s)) });
    toast.success(`${ship.name}: ${units} units of fuel for ${units * price} credits.`);
  };
  const deadlyAt = (areaId: string) => (world ? hazardsAt(world, areaId, clockNow()).map((h) => ({ why: h.why, ...exposure(h.hazard, protections()) })).find((e) => e.deadly && e.hazard !== "underwater") : undefined);
  const parkedHere = world && here ? vehicles.filter((v) => v.areaId === berthOf(world, here.id)) : [];
  // A route's length without the generator's old "(N h by speeder)", which the rides replace
  const travelText = (exit: Exit) => (kmOf(exit.travel) && !exit.needsShip ? exit.travel.replace(/\s*\([^)]*by speeder\)/i, "") : exit.travel);
  // The rides for a route: on foot, riding a companion, a speeder of the party's parked here, a hired ride
  const ridesFor = (exit: Exit): Ride[] => {
    const km = kmOf(exit.travel);
    if (!km || !transport || !world || !here || exit.needsShip || exit.via !== "path") return [];
    const settlement = world.areas[berthOf(world, here.id)];
    const riders = 1 + party.filter((c) => c.kind !== "beast").length;
    const waterway = waterwayOf(world, here.id, exit.to);
    const rides = groundRides({ km, vehicles: parkedHere, companions: [...party, ...beasts], riders, transport, hire: settlement ? hasRidesForHire(world, settlement.id) : false, transit: exit.label === "Transit line", waterway });
    // The party's own vehicle is driven by the party, in 3D, for the route (house rule; `travel` opens the trip for any ride with a vehicle)
    // Lifts: someone going where the party is going offers a seat (they leave when they leave)
    if (settlement) {
      // (over open sea only a lift that flies: shared/logic "Over the water")
      for (const lift of liftsBetween(world, settlement.id, exit.to, clockNow()).filter((l) => waterway !== "sea" || /air|cloud/i.test(l.vehicle))) {
        rides.push({ id: lift.id, label: `A lift with ${lift.who} (${lift.vehicle}, leaves ${clockText(lift.departs)})`, minutes: lift.minutes, fare: lift.fare });
      }
    }
    // A blockade stops vehicles and hired rides until the search is called off (on foot is still open)
    if (blockadeAt(world, settlementOf(world, here.id), clockNow())) return rides.map((r) => (r.id === "foot" ? r : { ...r, blocked: "blockade: no vehicles until the search is called off" }));
    return rides;
  };
  // The ride a trip takes when none was chosen (a tap on the map): the quickest that costs nothing
  // (in the saddle, the beast ridden)
  // (over open sea, where nothing free goes, the water taxi)
  const defaultRide = (rides: Ride[]) => (riding && rides.find((r) => r.mountId === riding.id && !r.blocked)) || [...rides].filter((r) => !r.blocked && !r.fare && !r.pilot).sort((a, b) => a.minutes - b.minutes)[0]
    || (rides.find((r) => r.id === "foot")?.blocked ? [...rides].filter((r) => !r.blocked).sort((a, b) => a.fare - b.fare)[0] : undefined);
  const rideText = (minutes: number) => (minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.round(minutes / 6) / 10} h` : `${Math.floor(minutes / 1440)} d ${Math.round((minutes % 1440) / 60)} h`);

  // A speeder taken from a base, or mended where it stands (Mechanic's kit: "Restoring power to a
  // damaged vehicle", DC 15)
  // A ride that belongs to the settlement's people is not a prize: hotwiring it (Dexterity or
  // Intelligence against 12 + the law, a security or slicer's kit if trained) is theft. Seen by a
  // lawman, or botched, the law is called; done quietly, nobody knows.
  const stealVehicle = async (building: Area, vehicle: Vehicle) => {
    if (!world || !here) return;
    if (vehicle.status === "wrecked") return toast.error("It is a wreck: it needs mending first (a mechanic's kit).");
    if (!lawUnseen("Hotwiring it", "theft")) return;
    const kit = lockKit();
    const wired = await abilityCheck(`Hotwiring ${vehicle.name}`, 12 + lawAt(world, here.id), ["dexterity", "intelligence"], !!kit && trainedWith(kit));
    if (cancelledCheck.current) return;
    if (!wired) {
      toast.error("The alarm sounds: its owner will call the law.");
      return void saveCampaign({ galaxyMap: reportCrime(world, here.id, "theft", clockNow()) });
    }
    const mine: PartyVehicle = { ...vehicle, civil: undefined, owner: character.name, areaId: berthOf(world, here.id) };
    saveCampaign({
      galaxyMap: updateArea(world, building.id, { vehicles: (building.vehicles ?? []).filter((v) => v.id !== vehicle.id) }).world,
      vehicles: [...vehicles, mine],
    });
    toast.success(`${vehicle.name} is yours, and nobody saw.`);
  };
  const takeVehicle = (building: Area, vehicle: Vehicle) => {
    if (!world || !here) return;
    if (building.occupants.some((o) => o.disposition === "hostile" && o.hitPoints) || childrenOf(world, building.id).some((r) => r.occupants.some((o) => o.disposition === "hostile" && o.hitPoints && r.gateway))) {
      return toast.error("Someone is guarding it.");
    }
    if (vehicle.status === "wrecked") return toast.error("It is a wreck: it needs mending first (a mechanic's kit).");
    const mine: PartyVehicle = { ...vehicle, owner: character.name, areaId: berthOf(world, here.id) };
    saveCampaign({
      galaxyMap: updateArea(world, building.id, { vehicles: (building.vehicles ?? []).filter((v) => v.id !== vehicle.id) }).world,
      vehicles: [...vehicles, mine],
    });
    toast.success(`${vehicle.name} is yours.`);
  };
  const mendVehicle = async (building: Area | null, vehicle: Vehicle) => {
    if (!world) return;
    const kit = toolsCarried.find((n) => /^mechanic's kit$/i.test(kitAlias(n)));
    if (!kit) return toast.error("You need a mechanic's kit (or a hydrospanner).");
    const check = await toolRoll(kit, 15, `Restore power to ${vehicle.name}`, "intelligence");
    const time = pass(60);
    if (!check.success) return void saveCampaign(time);
    if (building) saveCampaign({ galaxyMap: updateArea(world, building.id, { vehicles: (building.vehicles ?? []).map((v) => (v.id === vehicle.id ? { ...v, status: "parked" as const } : v)) }).world, ...time });
    else saveCampaign({ vehicles: vehicles.map((v) => (v.id === vehicle.id ? { ...v, status: "parked" as const } : v)), ...time });
    toast.success(`${vehicle.name} runs again.`);
  };

  // Buying a speeder or a mount: they are not equipment, so they do not go in the pack
  const buyTransport = async (trader: Occupant, line: TradeLine) => {
    if (!world || !here || !transport) return;
    if (line.price > (character.credits ?? 0)) return toast.error(`${line.name} costs ${line.price.toLocaleString()} credits and you have ${(character.credits ?? 0).toLocaleString()}.`);
    if (line.category === "Vehicle") {
      const make = makeOf(line.name);
      const model = transport.vehicles.find((v) => v.name === (make?.model ?? line.name));
      if (!model) return;
      const mine: PartyVehicle = { id: newId("v"), name: make?.name ?? model.name, model: model.name, mph: model.mph, value: line.price, status: "parked", owner: character.name, seats: make?.seats ?? SEATS[model.name] ?? 2, look: make?.look, areaId: berthOf(world, here.id) };
      saveCharacter({ credits: character.credits - line.price });
      saveCampaign({ vehicles: [...vehicles, mine], availableResources: { ...ledger, traders: { ...ledger.traders, [trader.id]: { ...traderLedger(trader.id), bought: { ...traderLedger(trader.id).bought, [line.name]: (traderLedger(trader.id).bought[line.name] ?? 0) + 1 } } } } });
      return void toast.success(`${mine.name} bought for ${line.price.toLocaleString()} credits. It is parked at ${world.areas[mine.areaId]?.name ?? "the settlement"}; ${model.mph} mph.`);
    }
    if (beastsFull) return toast.error(`${BEAST_LIMIT} beasts follow you at most (house rule).`);
    const stat = mountStat(line.name);
    if (!stat) return toast.error("That mount is not in the rules data.");
    const response = await fetch("/api/world/occupant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ statBlock: stat.id }) });
    if (!response.ok) return toast.error("Could not load that creature.");
    const o: Occupant = { ...(await response.json()), disposition: "neutral", role: "wildlife" };
    const companion = companionFrom(o, "beast", clockNow(), newId("c"), { how: "bought", name: line.name }, mountsTable);
    saveCharacter({ credits: character.credits - line.price });
    saveParty([...party, { ...companion, mount: true }]);
    saveCampaign({ availableResources: { ...ledger, traders: { ...ledger.traders, [trader.id]: { ...traderLedger(trader.id), bought: { ...traderLedger(trader.id).bought, [line.name]: (traderLedger(trader.id).bought[line.name] ?? 0) + 1 } } } } });
    toast.success(`${line.name} bought for ${line.price.toLocaleString()} credits: a mount that follows you (${companion.speed} ft. a round).`);
  };

  // How a trip that needs a ship will be made, for the exit's label
  const tripNote = (exit: Exit) => {
    if (!exit.needsShip) {
      // A route over the ground: how it would be made now
      const ride = defaultRide(exit.locked ? [] : ridesFor(exit));
      return ride ? `${ride.label} ${rideText(ride.minutes)}` : "";
    }
    const { ship, reason, fare } = tripBy(exit);
    if (ship) return `${ship.name}, ${exit.fuel} fuel`;
    return [fare ? `a pilot for hire flies you: ${fare} cr` : "by shuttle", ships.length ? reason : ""].filter(Boolean).join("; ");
  };

  return {
    buyTransport, travel, ridesFor, leaveBy, acquireShip, refuel, rideText, travelText, tripNote, stealVehicle, takeVehicle, mendVehicle, tripLegDone,
  };
}
