// The party's ship: boarding and leaving it, flying it, engaging another, and how a ship fight is settled.
import { type Ship, startHeist, berthOf, seatsOfShip, crewOf, crValue, shipSheet, type ShipSheet, updateArea, addRenown, haulOf, materialsOf, wreckParts, MATERIALS, type PartyShip, boardShip, hasInterior, rampLeadsTo, hangarsOf, type Exit, clockText, isLowFuel, tripMinutes, LIMP_FACTOR, fuelAfter, type World, moveShipInterior, childrenOf, deckIdOf, SEATS, settlementOf, type Area, type CrewMember, type Companion, type Standing, type ShipPart, type Ride, type PartyVehicle, type Occupant, type Heist } from "@shared/logic";
import { toast } from "sonner";
import { useClock } from "@/components/Map/LocalMap";
import { modifier } from "@/components/Play/playState";
import { useShipFight } from "@/lib/stores/useCombat";
import type { Dogfight } from "@shared/logic/dogfight";
import { coopOthers } from "@/lib/coop";
import { type Craft, shipSeats } from "@shared/logic/coop";
import { Button } from "@/components/ui/button";
import type { PlayMode } from "@shared/logic/shooter";
import type { Minigame } from "@/components/Map/FlightScene";
import type { ShipFight } from "@shared/logic/shipFight";

export interface UseShipHelmNeeds {
  world: World | null;
  here: Area | null;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  character: any;
  ships: PartyShip[];
  shipRows: any[];
  level: number;
  crewMembers: () => CrewMember[];
  playMode: PlayMode;
  party: Companion[];
  skilled: (skill: string) => any;
  setSpaceFight: React.Dispatch<React.SetStateAction<{ mineId: string; areaId: string; refs: string[]; game: Extract<Minigame, { kind: "dogfight"; }>; } | null>>;
  coopHere: boolean;
  spaceFight: { mineId: string; areaId: string; refs: string[]; game: Extract<Minigame, { kind: "dogfight"; }>; } | null;
  standing: Standing;
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
  lastSavedHp: React.MutableRefObject<number | null>;
  shipParts: ShipPart[];
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  setCameFrom: React.Dispatch<React.SetStateAction<string | null>>;
  aboardShip: PartyShip | undefined;
  setHelmOpen: React.Dispatch<React.SetStateAction<boolean>>;
  inCombat: boolean;
  dead: any;
  exploring: boolean;
  fromRoom: React.MutableRefObject<boolean>;
  openRoom: (exit: Exit, aboard: boolean) => undefined;
  shipBusy: (ship: Pick<PartyShip, "work">) => { what: string; ready: number; by: "yard" | "crew"; } | undefined;
  explore: (areaId?: string, alsoSave?: Record<string, any>, then?: (built: World) => World) => Promise<void>;
  tripBy: (exit: Exit) => { ship: PartyShip | undefined; reason: string; fare: number; };
  ridesFor: (exit: Exit) => Ride[];
  vehicles: PartyVehicle[];
  hostiles: Occupant[];
  shipFight: ShipFight | null;
  acquireShip: (ship: Ship, price: number) => void;
  heistOf: Heist | undefined;
}

export function useShipHelm({
  world, here, saveCampaign, character, ships, shipRows, level, crewMembers, playMode, party, skilled, setSpaceFight, coopHere, spaceFight, standing,
  pass, lastSavedHp, shipParts, saveCharacter, setCameFrom, aboardShip, setHelmOpen, inCombat, dead, exploring, fromRoom, openRoom, shipBusy, explore,
  tripBy, ridesFor, vehicles, hostiles, shipFight, acquireShip, heistOf,
}: UseShipHelmNeeds) {
  const beginHeist = (ship: Ship) => {
    if (!world || !here) return;
    const at = Object.values(world.areas).find((a) => a.ships.some((s) => s.id === ship.id));
    const heist = at ? startHeist(world, ship.id, at.id) : null;
    if (!heist) return void toast.error(`${ship.name} cannot be taken.`);
    saveCampaign({ galaxyMap: { ...world, heist } });
    toast.info(`You are going for ${ship.name}. Bribe, slice, bluff or fight your way to it.`);
  };
  const engage = () => {
    if (!world || !here || !character) return;
    const mine = ships.find((s) => s.areaId === here.id) ?? ships.find((s) => s.areaId === berthOf(world, here.id));
    const foes = here.ships.filter((s) => s.status === "orbiting" && !s.disabled && s.owner === world.antagonist);
    if (!mine) return void toast.error("You have no ship here to fight from.");
    if (!foes.length) return void toast.info("There is nobody hostile to fight.");
    if (!shipRows.length) return void toast.info("The ship data is still loading.");
    const prof = Math.ceil(1 + level / 4);
    // The party members seated at the stations of the ship's deck are its crew (a ship never boarded: the companions in order)
    const seats = seatsOfShip(world, mine.id);
    const crewing = crewOf(seats.length ? seats : [{ id: "g1", name: "Gunnery seat", station: "guns" }, { id: "g2", name: "Gunnery seat", station: "guns" }, { id: "g3", name: "Gunnery seat", station: "guns" }, { id: "g4", name: "Gunnery seat", station: "guns" }], seats.length ? mine.crew : undefined, crewMembers());
    // What an earlier fight left of the shields, until an hour has gone by
    const shield = mine.shield && useClock.getState().minutes - mine.shield.at < 60 ? mine.shield.left : undefined;
    // (the shooter mode: flown in real time, the dogfight against these very ships, never turn by turn)
    if (playMode === "shooter") {
      const at = (station: string) => Object.entries(crewing.seated).flatMap(([seat, who]) => (who !== "self" && (seats.length ? seats.find((x) => x.id === seat)?.station : "guns") === station ? party.find((c) => c.id === who) ?? [] : []));
      const crew = {
        piloting: modifier(character.abilityScores?.intelligence) + (skilled("piloting") ? prof : 0),
        gunners: at("guns").map((c) => ({ name: c.name, skill: 2 + Math.floor((Math.max(1, crValue(c.cr ?? "1")) - 1) / 4) })),
        copilot: at("copilot").length > 0, engineer: at("engines").length > 0, navigator: at("nav").length > 0,
      };
      const sheets = foes.map((f) => ({ ref: f.id, sheet: shipSheet(f, shipRows, Math.max(2, (f.tier ?? 0) + 1)), owner: world.antagonist }));
      return setSpaceFight({
        mineId: mine.id, areaId: here.id, refs: foes.map((f) => f.id),
        game: {
          kind: "dogfight", title: `${mine.name} engages`, seed: Math.floor(Math.random() * 1e9) + 1, scenario: "skirmish", rows: shipRows,
          ship: { sheet: shipSheet(mine, shipRows, prof), hull: mine.hull, shield, crew }, foes: sheets, call: coopHere ? { shipId: mine.id, areaId: here.id } : undefined,
          intro: `${sheets.map((f) => f.sheet.name).join(", ")} of ${world.antagonist}, in orbit over ${here.name}. Destroy them, or fly out of the fight to break off (a unit of fuel for the jump).`,
        },
      });
    }
    useShipFight.getState().start(
      { id: mine.id, ref: mine.id, sheet: shipSheet(mine, shipRows, prof), crew: crewing.crew, gunners: crewing.gunners, hull: mine.hull, shield },
      foes.map((f) => ({ id: f.id, ref: f.id, sheet: shipSheet(f, shipRows, Math.max(2, (f.tier ?? 0) + 1)) })),
      here.id,
    );
  };
  const finishShipFight = (outcome: string | null | undefined) => {
    const state = useShipFight.getState();
    const fight = state.fight;
    if (!fight || !world || !state.areaId || state.pilot) return state.leave();
    settleShipFight(outcome, {
      areaId: state.areaId, partyShipId: state.partyShipId!, round: fight.round,
      mine: fight.ships.find((s) => s.id === state.partyShipId),
      foes: fight.ships.filter((s) => s.side === "foe"),
    });
    state.leave();
  };
  const finishSpaceFight = (end: Dogfight) => {
    const f = spaceFight;
    setSpaceFight(null);
    if (!f || !world) return;
    const me = end.vessels.find((v) => v.id === end.me);
    const lost = end.outcome === "shot-down" || end.outcome === "lost-in-station";
    const foes = f.refs.map((ref) => {
      const v = end.vessels.find((x) => x.ref === ref);
      const sheet = f.game.foes!.find((x) => x.ref === ref)!.sheet;
      return { id: ref, sheet, destroyed: !v || v.c.hull <= 0 || v.dying > 0, disabled: false, fled: false };
    });
    settleShipFight(end.outcome === "clear" ? "victory" : lost ? "destroyed" : "fled", {
      areaId: f.areaId, partyShipId: f.mineId, round: Math.max(1, Math.round(end.t / 6)),
      mine: { hull: me?.c.hull ?? 1, shield: me?.c.shield, destroyed: lost, sheet: f.game.ship.sheet },
      foes,
    });
  };
  const settleShipFight = (
    outcome: string | null | undefined,
    fight: { areaId: string; partyShipId: string; round: number; mine?: { hull: number; shield?: number; destroyed: boolean; sheet: ShipSheet }; foes: { id: string; sheet: ShipSheet; destroyed: boolean; disabled: boolean; fled?: boolean }[] },
  ) => {
    if (!world) return;
    const state = { areaId: fight.areaId, partyShipId: fight.partyShipId };
    const area = world.areas[state.areaId];
    const mineNow = fight.mine;
    const foesNow = fight.foes;
    // The party's ship keeps the damage it took; a lost ship is gone
    const starships = ships
      .map((s) => (s.id === state.partyShipId ? (mineNow?.destroyed ? null : { ...s, hull: Math.max(1, mineNow?.hull ?? s.hull ?? 1), shield: mineNow?.shield !== undefined && mineNow.shield < mineNow.sheet.shieldMax ? { left: Math.round(mineNow.shield), at: useClock.getState().minutes } : undefined, fuel: outcome === "fled" ? Math.max(0, s.fuel - 1) : s.fuel }) : s))
      .filter(Boolean);
    // The enemy: destroyed ships are wrecks, disabled ones can be taken, those that jumped away are gone
    const areaShips = (area?.ships ?? [])
      .filter((s) => !foesNow.some((f) => f.id === s.id && f.fled))
      .map((s) => {
        const f = foesNow.find((x) => x.id === s.id);
        if (!f) return s;
        return f.destroyed ? { ...s, status: "wrecked" as const } : f.disabled ? { ...s, disabled: true } : s;
      });
    const beaten = foesNow.filter((f) => f.destroyed || f.disabled);
    // House rule: experience for the hull of each ship beaten, and the salvage a tenth of its value
    const xp = beaten.reduce((sum, f) => sum + Math.round(f.sheet.hullMax / 2), 0);
    const salvage = foesNow.filter((f) => f.destroyed).reduce((sum, f) => sum + Math.round(((area?.ships ?? []).find((s) => s.id === f.id)?.value ?? 0) / 10), 0);
    saveCampaign({
      starships,
      galaxyMap: updateArea(world, state.areaId, { ships: areaShips }).world,
      ...(beaten.length ? { factionInfluence: addRenown(standing, world.antagonist, -1) } : {}),
      ...pass(Math.max(1, Math.round(fight.round / 10))),
    });
    const changes: Record<string, any> = {};
    if (xp) changes.experience = (character.experience ?? 0) + xp;
    if (salvage) changes.credits = (character.credits ?? 0) + salvage;
    // House rule: the hull is stripped for parts as well, worth a twentieth of the ship's value, in salvage and ore
    const parts = haulOf(salvage / 2, ["salvage", "ore"]);
    if (Object.keys(parts).length) {
      const stock = materialsOf(character);
      for (const [id, n] of Object.entries(parts)) stock[id] = (stock[id] ?? 0) + n;
      changes.playState = { ...(character.playState ?? {}), materials: stock };
    }
    // A lost ship: the crew gets away in a pod with 1 hit point (house rule); with escape pods or an ejection pod fitted, whole
    if (mineNow?.destroyed && !mineNow.sheet.escape) {
      changes.currentHp = 1;
      lastSavedHp.current = 1;
    }
    // A wreck may give up a piece of its equipment, salvaged, into the hold
    const pulled = foesNow.filter((f) => f.destroyed).flatMap((f) => {
      const wreck = (area?.ships ?? []).find((s) => s.id === f.id);
      return wreck ? wreckParts(wreck, shipRows) : [];
    });
    if (pulled.length) {
      changes.playState = { ...(changes.playState ?? character.playState ?? {}), shipParts: [...shipParts, ...pulled] };
      setTimeout(() => toast.info(`Salvaged from the wreck: ${pulled.map((x) => x.name).join(", ")} (in your hold).`), 400);
    }
    if (Object.keys(changes).length) saveCharacter(changes);
    toast[outcome === "victory" || outcome === "fled" ? "success" : "error"](
      outcome === "victory"
        ? `The enemy is beaten${xp ? `: ${xp} XP` : ""}${salvage ? `, ${salvage} credits of salvage` : ""}${Object.keys(parts).length ? ` and parts (${Object.entries(parts).map(([id, n]) => `${n} x ${MATERIALS[id].name}`).join(", ")})` : ""}.`
        : outcome === "fled"
          ? "You jump away from the fight."
          : outcome === "destroyed"
            ? mineNow?.sheet.escape ? "Your ship is lost; you get away in its escape pod, unhurt." : "Your ship is lost; you get away in an escape pod with 1 hit point (house rule)."
            : "Your ship is disabled and drifts; it will need repairs.",
    );
  };
  const boardNow = (ship: PartyShip) => {
    if (!world || !here) return;
    const out = boardShip(world, ship, ship.areaId, here.kind === "room" ? here.id : undefined);
    setCameFrom(here.id);
    saveCampaign({ galaxyMap: out.world, currentLocation: out.deckId });
    toast.info(`You board ${ship.name}. Tap the pilot's seat to take the helm, the ramp to leave.${hasInterior(ship) ? " The decks are joined by stairwells." : ""}${ship.size === "Huge" || ship.size === "Gargantuan" ? ` A ${ship.size} ship is far bigger than a map: this is the part of it the crew works in, its long passages folded (house rule).` : ""}`);
  };
  const disembarkNow = () => {
    if (!world || !aboardShip) return;
    const to = rampLeadsTo(world, aboardShip.id, aboardShip.hangar);
    if (!to) return void toast.error(`${aboardShip.name} is in space: land first.`);
    // At a port with hangars the ship has to be put down in one
    if (!aboardShip.hangar && hangarsOf(world, aboardShip.areaId).length) return void toast.error("Choose a hangar to put down in first (under the helm).");
    setHelmOpen(false);
    saveCampaign({ currentLocation: to });
    toast.info(`You step off ${aboardShip.name} into ${world.areas[to]?.name}.`);
  };
  const flyShip = (exit: Exit): boolean => {
    if (!world || !aboardShip || inCombat || dead || exploring) return false;
    // In a co-op game a ship leaves with its crew: a room opens for every member to choose a ship and a place aboard
    if (!fromRoom.current && coopHere && coopOthers().some((m) => m.connected)) {
      openRoom(exit, true);
      return false;
    }
    const ship = aboardShip;
    const busy = shipBusy(ship);
    if (busy) return !toast.error(`${ship.name} cannot fly: ${busy.what} is under way, ready ${clockText(busy.ready)}.`);
    if (ship.fuel < (exit.fuel ?? 0) && !isLowFuel(ship)) return !toast.error(`${ship.name} needs ${exit.fuel} fuel and has ${ship.fuel}.`);
    if (exit.jump && !ship.hyperdriveClass) return !toast.error(`${ship.name} has no hyperdrive.`);
    const took = tripMinutes(exit, Number(ship.hyperdriveClass) || 1) * (isLowFuel(ship) ? LIMP_FACTOR : 1);
    const changes = { ...pass(took), starships: ships.map((s) => (s.id === ship.id ? { ...s, fuel: fuelAfter(s, exit.fuel ?? 0), areaId: exit.to, hangar: undefined } : s)) };
    const target = world.areas[exit.to];
    toast.info(`${ship.name}: ${exit.label} ${target?.name}, ${Math.round(took / 6) / 10} h${isLowFuel(ship) ? " (LOW FUEL: limping, house rule)" : ""}; it is ${clockText(useClock.getState().minutes)}.`);
    const land = (w: World) => moveShipInterior(w, ship.id, exit.to);
    if (target && childrenOf(world, target.id).length === 0 && ["system", "planet", "settlement", "building"].includes(target.kind)) explore(target.id, changes, land);
    else saveCampaign({ ...changes, galaxyMap: land(world) });
    return true;
  };

  // ---- Co-op: the travel room (components/Play/CoopUI.tsx). The craft each member may take, the room opened for a way off the settlement,
  // and the trips the room sends off: a pilot flies their craft (on their own screen), their crew rides with them
  const craftsFor = (exit: Exit, aboard: boolean): Craft[] => {
    if (!world || !here) return [];
    const out: Craft[] = [];
    const berth = aboard && aboardShip ? aboardShip.areaId : here.id;
    if (aboard || exit.needsShip) {
      for (const s of ships.filter((x) => x.areaId === berth)) {
        const busy = shipBusy(s);
        const blocked = busy ? `${busy.what} is under way` : !isLowFuel(s) && s.fuel < (exit.fuel ?? 0) ? `needs ${exit.fuel} fuel, has ${s.fuel}` : exit.jump && !s.hyperdriveClass ? "no hyperdrive" : undefined;
        out.push({ id: `ship-${s.id}`, kind: "ship", label: s.name, seats: shipSeats(s.size), shipId: s.id, deck: deckIdOf(s.id), ...(blocked ? { blocked } : {}) });
      }
      if (!aboard) out.push({ id: "passage", kind: "solo", label: `Passage on a liner (${tripBy(exit).fare} cr)`, seats: 99, rideId: "passage" });
      return out;
    }
    for (const r of ridesFor(exit)) {
      if (r.mountId) continue;
      if (r.vehicleId) {
        const v = vehicles.find((x) => x.id === r.vehicleId);
        // (the vehicle's seats are for the party; its companions ride along: house rule)
        out.push({ id: r.id, kind: "vehicle", label: r.label, seats: v?.seats ?? SEATS[String(v?.model)] ?? 2, rideId: r.id, ...(r.blocked && !/^seats/.test(r.blocked) ? { blocked: r.blocked } : {}) });
      } else out.push({ id: r.id, kind: "solo", label: r.label + (r.fare ? ` (${r.fare} cr)` : ""), seats: 99, rideId: r.id, ...(r.blocked ? { blocked: r.blocked } : {}) });
    }
    return out;
  };
  // Walking to a party member in the same settlement (the map would take about five minutes; house rule, said in the dialog)
  const goToMember = (areaId: string, who: string) => {
    if (!world || !here || !world.areas[areaId]) return;
    if (settlementOf(world, areaId) !== settlementOf(world, here.id)) return void toast.error(`${who} is in another settlement: leaving one is done together, from the party's room.`);
    saveCampaign({ ...pass(5), currentLocation: areaId });
    toast.info(`You walk to ${who} (five minutes).`);
  };

  // The enemy's ship is a prize once nobody is left to guard it; any other is for sale
  const shipButton = (ship: Ship) =>
    ships.some((mine) => mine.id === ship.id) ? (
      <>
        <span className="ml-2 text-xs text-green-300">Yours, in its berth{(ships.find((mine) => mine.id === ship.id)?.fuel ?? 0) > 0 ? ` (fuel ${ships.find((mine) => mine.id === ship.id)!.fuel})` : ""}</span>
        <Button size="sm" variant="outline" className="ml-2 h-6 px-2" disabled={inCombat || dead || hostiles.length > 0 || !!shipFight} onClick={() => boardNow(ships.find((mine) => mine.id === ship.id)!)} data-testid="ship-board">
          Board
        </Button>
      </>
    ) : ship.status === "orbiting" && ship.owner === world?.antagonist && !ship.disabled ? (
      <Button size="sm" variant="destructive" className="ml-2 h-6 px-2" disabled={inCombat || dead || !!shipFight || !!spaceFight} onClick={engage} data-testid="ship-engage">
        Engage
      </Button>
    ) : (ship.status !== "wrecked" && ship.status !== "orbiting") || ship.disabled ? (
      <>
        <Button
          size="sm"
          variant="outline"
          className="ml-2 h-6 px-2"
          disabled={inCombat || dead || hostiles.length > 0 || !!shipFight}
          onClick={() => acquireShip(ship, ship.owner === world?.antagonist ? 0 : ship.value)}
        >
          {ship.owner === world?.antagonist ? "Take as a prize" : `Buy (${ship.value.toLocaleString()} cr)`}
        </Button>
        {ship.owner !== world?.antagonist && (
          <Button size="sm" variant="outline" className="ml-2 h-6 px-2 border-red-400 text-red-300" disabled={inCombat || dead || !!heistOf || !!shipFight} onClick={() => beginHeist(ship)} data-testid="ship-steal">
            Steal
          </Button>
        )}
      </>
    ) : null;

  return {
    craftsFor, boardNow, flyShip, disembarkNow, shipButton, finishSpaceFight, goToMember, finishShipFight,
  };
}
