// The tabs of the play screen's panel: where the party is, who is in it, its quests, and its pack.
import { lieLowDC, lieLow, shelterOwner, shelterExits, lawAt, type Exit, grantShelter, interceptCall, setAlert, updateArea, ALERT, witnessOnTheWay, interceptWitness, type HeistHow, HEIST_MINUTES, heistStep, type World, reportCrime, type PartyShip, takeShip, berthOf, HEIST_COUNTDOWN, eraById, lawmenAt, withPresence, type TrailSubject, slotOf, type TrailSlot, serveTraining, boonOf, factionAt, addRenown, claimableSite, claimBase, settlementOf, COMPANION_LIMIT, type Companion, hidingPlaces, hidingRoom, tankerCall, seatsOfShip, crewOf, type Hangar, hangarOpen, kitAlias, type ShipPart, hasPort, crewModPlan, crewEquipmentPlan, fitShipPart, DAY, tierUpgrade, type ShipModInstance, shipModNamed, modCost, modDays, rarityRank, attunementLimit, describeEffects, INSTALL_DC, modKindOf, modFitProblem, RARITY_ORDER, MOD_BASE_SLOTS, augmentSlots, crystalModifier, crystalFor, crystalsUpTo, DROID_BASE_SLOTS, droidPlan, SIZE_TIME, itemNote, DROID_MOTOR_COST, foodOf, GEAR, shipSheet, hangarsOf, isLowFuel, LIMP_FACTOR, shipLands, helmExits, tripMinutes, heistDC, eraOf, lawText, trailOf, kindLabel, HAZARD_HOUR, ALERT_LEVELS, nodeAt, FAMILIES, RARITY_TIERS, harvestDc, blockadeAt, childrenOf, refitPlan, sellsFuelAt, BEAST_LIMIT, subjectName, MASTERY_ATTACK, WEAPON_KINDS, POWER_SCHOOLS, trailReadiness, TRAIL_SYSTEMS, TRAIL_LEVELS, masterTraditions, augmentationLimit, sideEffectsOf, gearRarity, clockText, partOfDay, type Area, type Heist, type Quest, type Crime, type Occupant, type GearUse, type Learner, type TrainingLog, type ToolFacts, type Standing, type Cart, type Base, type FightFacts, type CrewMember, type ItemFacts, type Fitted, type Ship, type Boon, type Supplies, type exposure, type AmmoRider, type DowntimeState, type EnvHazard, type Protections, type PartyVehicle, type Vehicle, type LootCache, type Ride } from "@shared/logic";
import { toast } from "sonner";
import { useClock, usePlacing } from "@/components/Map/LocalMap";
import { getStarshipSize } from "@/lib/sw5e/starships";
import { rollOnTable } from "@/lib/stores/useDice";
import type { TableDie } from "@/lib/sw5e/dice";
import { modifier, type PlayState, WATCH_NOTE_SHOOTER, WATCH_NOTE, type CheckPlan, type CheckResult, type HudTab } from "@/components/Play/playState";
import { getSpeciesById } from "@/lib/sw5e/species";
import { useState, useMemo } from "react";
import { equippedNow, itemKind, type Equipped, derivedStats, savedPools, carriedWeapons, combatFeatures, fittedMods, isAttuned } from "@/lib/sw5e/characterCalculation";
import { sfx } from "@/components/Map/interiors/fx";
import { useQuery } from "@tanstack/react-query";
import { powerEffect, powerCost, castingStats, describedOutcome } from "@/lib/sw5e/rules";
import { rollDamage } from "@/lib/stores/useCombat";
import { type Contract, askDC, askAround, whereabouts, progress as contractProgress, KIND_LABEL } from "@shared/logic/contracts";
import { Button } from "@/components/ui/button";
import { usePartyLook } from "@/components/Map/models";
import { money, HeistPanel, RARITY_TONE } from "@/components/Play/DowntimePanels";
import { useItemPanels } from "@/components/Play/UsePanels";
import { ShipSystems } from "@/components/Play/ShipWorks";
import { wantOfItem } from "@/components/Map/interiors/gear";
import { opticOf, type PlayMode } from "@shared/logic/shooter";
import { ItemViewer } from "@/components/Map/interiors/ItemModel";
import { equipment as equipmentRows } from "@/lib/sw5e/equipment";
import type { Pursuit } from "@shared/logic/worldModel";
import type { PieceType } from "@shared/logic/bases";
import type { ShipModRow } from "@shared/logic/shipyard";
import type { Mover } from "@shared/logic/traffic";
import type { Note, Recording } from "@shared/logic/comms";
import type { AmmoFamily, Load } from "@shared/logic/gear";
import type { Location } from "@/lib/stores/useCampaign";
import type { ContractState } from "@/components/Play/playState";


// The time, to the minute, with what follows it on the line; on its own so that the clock does
// not redraw the page every minute
function ClockLine({ after }: { after: string }) {
  const minutes = useClock((c) => c.minutes);
  return (
    <p className="text-xs text-amber-200" data-testid="play-clock">
      {clockText(minutes)}, {partOfDay(minutes)} · {after}
    </p>
  );
}

export interface UseHudTabsNeeds {
  world: World | null;
  pursuit: { phase: "coming" | "searching"; minutes: number; here: boolean; pursuit: Pursuit; } | null;
  stealthRoll: () => { roll: number; bonus: number; total: number; };
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  character: any;
  here: Area | null;
  clockMinutes: number;
  hereNow: Area | null;
  abilityCheck: (what: string, dc: number, abilities: string[], _trained?: boolean, more?: Partial<CheckPlan>) => Promise<boolean>;
  skilled: (skill: string) => any;
  latestWorld: () => World | undefined;
  clockNow: () => number;
  heistOf: Heist | undefined;
  ships: PartyShip[];
  setExploring: React.Dispatch<React.SetStateAction<boolean>>;
  level: number;
  campaign: any;
  quests: Quest[];
  callTheLaw: (areaId: string, crime: Crime) => Promise<void>;
  hostiles: Occupant[];
  setWatch: (level: number, pass?: boolean) => void;
  openLock: (exit: Exit, extra?: Record<string, any>, alarm?: boolean, crime?: Crime) => void;
  gearOf: (name: string) => GearUse | undefined;
  factsOf: (name: string) => any;
  consume: (name: string, uses?: number) => { equipment: string[]; charges: Record<string, number>; };
  party: Companion[];
  playMode: PlayMode;
  askCheck: (plan: CheckPlan) => Promise<CheckResult | null>;
  substanceFor: (ability: string) => number;
  revealHidden: (quiet?: boolean) => void;
  learner: Learner;
  hereId: string | null;
  training: TrainingLog | undefined;
  patchPlay: (changes: Record<string, any>) => Promise<void>;
  rawCharacter: any;
  play: PlayState;
  payQuests: (finished: Quest[]) => void;
  knownPowers: any[];
  lastSavedHp: React.MutableRefObject<number | null>;
  hpCap: (tired?: number) => number;
  lastSavedOther: React.MutableRefObject<number | null>;
  lastSavedPoints: React.MutableRefObject<number | null>;
  toolsCarried: string[];
  toolInfo: (name: string) => ToolFacts | undefined;
  trainedWith: (name: string) => boolean;
  proficiency: number;
  writeContracts: (next: Partial<ContractState>, extra?: Record<string, any>) => Promise<void>;
  cState: ContractState;
  inCombat: boolean;
  dead: any;
  speed: (what: string) => string | number;
  die: (sides: number) => number;
  standing: Standing;
  toldCheck: (roll: number, bonus: number, dc: number) => string;
  cartOf: (id: string) => Cart | undefined;
  carrierOf: (id: string) => Companion | undefined;
  carrierLoad: (c: Companion) => { weight: number; capacity: number; };
  pounds: (n: string) => number;
  withCarrier: (c: Companion, next: Companion, extra: Record<string, any>) => Promise<void>;
  cartAtHand: (c: Cart) => boolean;
  cartLoad: (c: Cart) => { weight: number; capacity: number; };
  patchCart: (c: Cart, next: Partial<Cart>, extra?: Record<string, any>) => Promise<void>;
  folded: number;
  pieceTypeFor: (name: string) => PieceType | undefined;
  buildingHere: Area | undefined;
  baseHere: Base | undefined;
  setPicked: (next: { kind: "area" | "occupant" | "ship" | "vehicle" | "companion" | "asset" | "window" | "piece" | "cart"; id: string; name?: string; } | null) => void;
  partyFull: boolean;
  newId: (prefix: string) => string;
  saveParty: (next: Companion[], extra?: Record<string, any>) => Promise<void>;
  wearingNow: string[];
  fightItems: { source: string; fight: FightFacts; }[];
  passageRate: number;
  fuelCap: (ship: Pick<PartyShip, "size" | "mods" | "fuel">) => number;
  crewMembers: () => CrewMember[];
  partRow: (part: Pick<ShipPart, "kind" | "name">) => ShipModRow | undefined;
  shipRows: any[];
  toolRoll: (name: string, dc: number, what: string, ability?: string, extra?: number) => Promise<{ success: boolean; total: number; roll: number; bonus: number; cancelled?: boolean; }>;
  saveParts: (next: ShipPart[], extra?: Record<string, any>) => Promise<void>;
  shipParts: ShipPart[];
  factsOfItem: (name: string) => ItemFacts | undefined;
  withSide: (f: ItemFacts) => Record<string, string> | undefined;
  toolData: ToolFacts[];
  fitOf: (name: string) => Fitted & { crystalMax?: string; };
  cancelledCheck: React.MutableRefObject<boolean>;
  writeFit: (name: string, fit: Fitted & { crystalMax?: string; }, extra?: Record<string, any>) => Promise<void>;
  ownD20: () => number;
  droidWith: (c: Companion) => Companion;
  upgradeMotor: (c: Companion) => string | number | undefined;
  scene: (World & { moving: Mover[]; based: Record<string, Ship[]>; } & { party: Companion[]; beasts: any[]; riding: string | undefined; afloat: string | undefined; parked: any; starships: any; carts: { handler: string | null; id: string; name: string; pack: string[]; mode: "push" | "pull"; parked?: { areaId: string; x: number; y: number; } | null; }[]; }) | null;
  isOrganic: (c: { creature?: string; }) => boolean;
  healFor: (who: "self" | Companion, max?: boolean, dice?: number) => number;
  takeSubstance: (name: string, use: Extract<GearUse, { kind: "substance"; }>, state: PlayState) => { state: { addiction: number; substance: { name: string; ability: string | undefined; pool: "force" | "tech" | undefined; phase: "high"; ends: number; lowMinutes: number; boost: number; reduce: number; temp: string | undefined; wisdomDc: number; constitutionDc: number; die: number; }; lastSubstance: number; afloat?: string; charges?: Record<string, number>; toolPicks?: Record<string, string | undefined>; hold?: Record<string, { open: Record<string, number>; hidden: Record<string, number>; }>; boon?: Boon; poison?: { dice: string; dc: number; }; protectedUntil?: number; debt?: number; jammerUntil?: number; loopUntil?: number; tracked?: { id: string; name: string; }[]; featureUses?: Record<string, number>; attuned?: string[]; sides?: Record<string, string>; buffs?: { name: string; kind: string; effects: any; weapon?: string; fight?: boolean; until?: number; }[]; augments?: { name: string; parts: string[]; prosthesis?: boolean; }[]; fitted?: Record<string, Fitted & { crystalMax?: string; }>; tinkerUntil?: number; called?: Record<string, number>; shipParts?: ShipPart[]; loads?: Record<string, { left: number; round?: string; }>; tripodSet?: boolean; supplies?: Supplies; wearing?: string[]; air?: Record<string, number>; running?: Record<string, number>; charge?: Record<string, number>; exposure?: { areaId: string; kinds: string; since: number; last: number; hours: number; }; encumbrance?: "variant" | "basic"; hidden?: Record<string, number>; paired?: string[]; blueprintUntil?: number; notes?: Note[]; recordings?: Recording[]; translators?: Record<string, string[]>; firstAttack?: boolean; firstCheck?: string[] | "any"; }; changes: Record<string, any>; note: string; };
  ammoKit: (w?: { name: string; properties: string[]; }) => { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined;
  rating: (name: string) => number;
  chargeOf: (name: string) => number;
  perCell: (name: string) => number;
  running: (n: string) => boolean;
  switchOff: (name: string) => void;
  switchOn: (name: string) => undefined;
  atPowerSource: () => boolean;
  airCapacity: (n: string) => number;
  supplies: Supplies;
  exits: Exit[];
  commitDowntime: (what: { character?: Record<string, any>; downtime: Partial<DowntimeState>; days: number; log?: string[]; renown?: number; lived?: number; act?: string; }) => void;
  downtime: DowntimeState;
  itemFacts: Record<string, ItemFacts> | undefined;
  usesLeft: (name: string, uses?: number) => number | undefined;
  addictionLevel: number;
  carries: (pattern: RegExp) => any;
  shortRest: () => Promise<void>;
  rest: () => Promise<void>;
  waitFor: (minutes: number, what: string) => void;
  until: (hour: number) => number;
  restTool: string;
  setRestTool: React.Dispatch<React.SetStateAction<string>>;
  hudTab: HudTab;
  aboardShip: PartyShip | undefined;
  setHelmOpen: React.Dispatch<React.SetStateAction<boolean>>;
  helmOpen: boolean;
  disembarkNow: () => undefined;
  exploring: boolean;
  shipBusy: (ship: Pick<PartyShip, "work">) => { what: string; ready: number; by: "yard" | "crew"; } | undefined;
  rideText: (minutes: number) => string;
  flyShip: (exit: Exit) => boolean;
  lockKit: () => string | undefined;
  exposures: { hazard: EnvHazard; safe: boolean; by?: string; breathing?: boolean; deadly?: boolean; why: string; }[];
  protections: () => Protections;
  shipButton: (ship: Ship) => JSX.Element | null;
  allowed: boolean;
  alert: number;
  watchButtons: any;
  vehicles: PartyVehicle[];
  inBuildingsHere: { building: Area; vehicle: Vehicle; }[];
  mendVehicle: (building: Area | null, vehicle: Vehicle) => Promise<string | number | undefined>;
  stealVehicle: (building: Area, vehicle: Vehicle) => Promise<string | number | undefined>;
  takeVehicle: (building: Area, vehicle: Vehicle) => string | number | undefined;
  setsCarried: string[];
  gamblePanel: (against: string, label: string, opponentBonus: number, house?: boolean) => JSX.Element | null;
  harvest: (cache: LootCache) => Promise<undefined>;
  lootWatched: boolean;
  takeLoot: (cache: LootCache) => Promise<void>;
  ridesFor: (exit: Exit) => Ride[];
  leaveBy: (exit: Exit, ride?: Ride) => Promise<void>;
  travelText: (exit: Exit) => string;
  tripNote: (exit: Exit) => string;
  carriesAny: (test: (name: string) => boolean) => any;
  sneaking: boolean;
  setSneaking: React.Dispatch<React.SetStateAction<boolean>>;
  skillGate: (skill: string, ability: string, dc: number) => string;
  explore: (areaId?: string, alsoSave?: Record<string, any>, then?: (built: World) => World) => Promise<void>;
  refuel: (ship: PartyShip) => void;
  currentLocation: Location | null;
  dismiss: (c: Companion) => void;
  packPanel: (c: Companion) => JSX.Element;
  beasts: Companion[];
  riding: Companion | undefined;
  dismount: () => void;
  mountBeast: (b: Companion) => string | number | undefined;
  carts: Cart[];
  cartPanel: (c: Cart) => JSX.Element;
  loadNow: () => Load;
  variantOn: boolean;
  shipPlace: (sh: PartyShip) => string;
}

export function useHudTabs({
  world, pursuit, stealthRoll, pass, saveCampaign, saveCharacter, character, here, clockMinutes, hereNow, abilityCheck, skilled, latestWorld, clockNow,
  heistOf, ships, setExploring, level, campaign, quests, callTheLaw, hostiles, setWatch, openLock, gearOf, factsOf, consume, party, playMode, askCheck,
  substanceFor, revealHidden, learner, hereId, training, patchPlay, rawCharacter, play, payQuests, knownPowers, lastSavedHp, hpCap, lastSavedOther,
  lastSavedPoints, toolsCarried, toolInfo, trainedWith, proficiency, writeContracts, cState, inCombat, dead, speed, die, standing, toldCheck, cartOf,
  carrierOf, carrierLoad, pounds, withCarrier, cartAtHand, cartLoad, patchCart, folded, pieceTypeFor, buildingHere, baseHere, setPicked, partyFull,
  newId, saveParty, wearingNow, fightItems, passageRate, fuelCap, crewMembers, partRow, shipRows, toolRoll, saveParts, shipParts, factsOfItem,
  withSide, toolData, fitOf, cancelledCheck, writeFit, ownD20, droidWith, upgradeMotor, scene, isOrganic, healFor, takeSubstance, ammoKit, rating,
  chargeOf, perCell, running, switchOff, switchOn, atPowerSource, airCapacity, supplies, exits, commitDowntime, downtime, itemFacts, usesLeft,
  addictionLevel, carries, shortRest, rest, waitFor, until, restTool, setRestTool, hudTab, aboardShip, setHelmOpen, helmOpen, disembarkNow, exploring,
  shipBusy, rideText, flyShip, lockKit, exposures, protections, shipButton, allowed, alert, watchButtons, vehicles, inBuildingsHere, mendVehicle,
  stealVehicle, takeVehicle, setsCarried, gamblePanel, harvest, lootWatched, takeLoot, ridesFor, leaveBy, travelText, tripNote, carriesAny, sneaking,
  setSneaking, skillGate, explore, refuel, currentLocation, dismiss, packPanel, beasts, riding, dismount, mountBeast, carts, cartPanel, loadNow,
  variantOn, shipPlace,
}: UseHudTabsNeeds) {
  // Lying low takes ten minutes; the officers search the district and the party is caught or it is called off
  const lieLowNow = () => {
    if (!world || !pursuit) return;
    const dc = lieLowDC(pursuit.pursuit);
    const check = stealthRoll();
    const result = lieLow(world, check.total);
    const time = pass(10);
    toast[result.caught ? "error" : "success"](`Lying low (Stealth ${check.roll} ${check.bonus >= 0 ? "+" : "-"} ${Math.abs(check.bonus)} = ${check.total} against DC ${dc}): ${result.caught ? `the officers find you and fine you ${result.fine} credits.` : "the search is called off."}`);
    saveCampaign({ galaxyMap: result.world, ...time });
    if (result.caught) saveCharacter({ credits: Math.max(0, (character.credits ?? 0) - result.fine) });
  };

  // A search on the district: the calls to security put through from this place, a friendly owner
  // here who can open a hidden or locked back room for the party, and the rooms they could open
  const callsHere = pursuit?.here ? (pursuit.pursuit.reports ?? []).filter((r) => r.area === here?.id && r.at > clockMinutes) : [];
  const shelterOwnerHere = world && here && pursuit?.here ? (hereNow ?? here).occupants.find(shelterOwner) : undefined;
  const hideouts = world && here && pursuit?.here && shelterOwnerHere ? shelterExits(world, here.id) : [];
  const shelterDC = () => (world && here && shelterOwnerHere ? 12 + 2 * lawAt(world, here.id) + (shelterOwnerHere.disposition === "friendly" ? 0 : 2) : 12);
  const talkDownDC = (who: string) => 10 + ((hereNow ?? here)?.occupants.find((o) => o.name === who)?.saves?.wisdom ?? 0);
  // Persuading the owner: Charisma against 12 + the law here; the way is opened for the search
  const askShelter = async (exit: Exit) => {
    if (!world || !here || !shelterOwnerHere) return;
    if (!await abilityCheck(`Ask ${shelterOwnerHere.name} for shelter`, shelterDC(), ["charisma"], skilled("persuasion"))) return;
    saveCampaign({ galaxyMap: grantShelter(world, here.id, exit) });
    toast.success(`${shelterOwnerHere.name} opens the ${world.areas[exit.to].name} for the party.`);
  };
  // A caller is talked down (Intimidate against 10 + their Wisdom): the call does not go through
  const talkDown = async (who: string) => {
    if (!world || !here) return;
    if (await abilityCheck(`Intimidate ${who}`, talkDownDC(who), ["charisma"], skilled("intimidation"))) {
      saveCampaign({ galaxyMap: interceptCall(world, here.id, who) });
      toast.info(`${who} drops the line.`);
    }
  };
  // Or they are silenced by force: the caller turns on the party, the call is cut and the fight begins
  const silence = (who: string) => {
    if (!world || !here) return;
    const occupants = here.occupants.map((o) => (o.name === who ? { ...o, disposition: "hostile" as const, routine: undefined } : o));
    saveCampaign({ galaxyMap: setAlert(interceptCall(updateArea(world, here.id, { occupants }).world, here.id, who), here.id, ALERT.attacking) });
    toast.error(`${who} is silenced by force.`);
  };
  // (2026-12-24, house rule) A witness walking to the garrison, met on the way (shared/logic interceptWitness): talked down (as a caller is) or silenced by force,
  // and the law is never told
  const witnessesHere = world && here ? (hereNow ?? here).occupants.filter((o) => witnessOnTheWay(world, o.id, clockMinutes)) : [];
  const stopWitness = async (who: string, id: string, force: boolean) => {
    if (!world || !here) return;
    if (!force) {
      if (!await abilityCheck(`Intimidate ${who}`, talkDownDC(who), ["charisma"], skilled("intimidation"))) return void toast.warning(`${who} pushes past you and keeps on for the garrison.`);
      saveCampaign({ galaxyMap: interceptWitness(latestWorld() ?? world, id, clockNow()) });
      return void toast.info(`${who} thinks better of it and goes home: the law never hears of it.`);
    }
    const current = latestWorld() ?? world;
    const area = current.areas[here.id];
    const occupants = (area?.occupants ?? []).map((o) => (o.id === id ? { ...o, disposition: "hostile" as const, routine: undefined } : o));
    saveCampaign({ galaxyMap: setAlert(interceptWitness(area ? updateArea(current, here.id, { occupants }).world : current, id, clockNow()), here.id, ALERT.attacking) });
    toast.error(`${who} is stopped by force before reaching the garrison.`);
  };
  const runHeist = (how: HeistHow, success: boolean, cost = 0) => {
    if (!world || !heistOf || !here) return;
    const time = pass(HEIST_MINUTES[heistOf.stage]);
    const minute = useClock.getState().minutes;
    const result = heistStep(heistOf, how, success, minute);
    let galaxyMap: World = { ...world, heist: result.heist };
    if (result.crime) galaxyMap = reportCrime(galaxyMap, heistOf.areaId, result.crime, minute);
    let starships: PartyShip[] | undefined;
    if (result.ended === "stolen") {
      const took = takeShip(galaxyMap, heistOf.shipId);
      if (took.ship) starships = [...ships, { ...took.ship, voyage: undefined, owner: character.name, fuel: getStarshipSize(took.ship.size)?.fuelCapacity ?? 5, areaId: berthOf(took.world, took.at ?? heistOf.areaId) }];
      galaxyMap = took.world;
    } else if (result.ended === "lifted") {
      galaxyMap = takeShip(galaxyMap, heistOf.shipId).world;
    }
    galaxyMap = { ...galaxyMap, heist: result.heist };
    if (cost) saveCharacter({ credits: (character.credits ?? 0) - cost });
    saveCampaign({ galaxyMap, ...time, ...(starships ? { starships } : {}) });
    const end = {
      stolen: `${heistOf.shipName} is yours. Get off world before the officers reach the port.`,
      lifted: `${heistOf.shipName} lifted off without you, and the port is roused.`,
      caught: `The guards have you. ${heistOf.shipName} stays where it is.`,
      abandoned: "",
    } as Record<string, string>;
    if (result.ended) toast[result.ended === "stolen" ? "success" : "error"](end[result.ended]);
    else toast[success ? "success" : "error"](`${success ? "It works." : "It does not work, and the alarm is raised."} ${result.heist?.takeoffAt && !heistOf.takeoffAt ? `Take-off in ${HEIST_COUNTDOWN} minutes.` : ""}`.trim());
  };
  const abandonHeist = () => {
    if (!world) return;
    saveCampaign({ galaxyMap: { ...world, heist: undefined } });
    toast.info("You give up on the ship.");
  };

  // A campaign from before the world generator gets a world of its own: the party starts at its
  // starting place, and the quests read off the world join the ones the campaign had
  const generateWorld = async () => {
    setExploring(true);
    try {
      const response = await fetch("/api/world/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ options: { partyLevel: level, era: eraById(campaign?.setting?.era).id, species: character?.species } }),
      });
      if (!response.ok) throw new Error("The server could not generate a world");
      const generated = await response.json();
      await saveCampaign({ galaxyMap: generated.world, currentLocation: generated.world.startId, quests: [...quests, ...(generated.quests ?? [])] });
      toast.success("The campaign has a world now.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setExploring(false);
    }
  };
  // Forcing a door instead (house rule: DC 5 over the lock's for a Strength check; a ram gives +4 and
  // advantage with a helper (Ram, portable); a fusion cutter takes ten minutes for each 5 of the DC
  // and no check; a charge, mine or grenade simply opens it). Noise brings the watch down on the room.
  const forceDoor = async (exit: Exit, how: "strength" | "ram" | "cutter" | "blast") => {
    if (!world || !here || !exit.pathId) return;
    if (lawmenAt(withPresence(latestWorld() ?? world, clockNow()), here.id).length) {
      toast.error("Forcing a door under the guards' eyes: they see it, and turn on you.");
      return void callTheLaw(here.id, how === "blast" ? "heinous" : "trespass");
    }
    const dc = (exit.locked ?? 10) + 5;
    const noise = () => {
      if (hostiles.length) setWatch(ALERT.attacking);
    };
    if (how === "cutter") {
      const minutes = 10 * Math.ceil((exit.locked ?? 10) / 5);
      openLock(exit, pass(minutes), false, "trespass");
      return void toast.success(`The fusion cutter takes ${minutes} minutes, and the way is open.`);
    }
    if (how === "blast") {
      // The cheapest of what is carried
      const bomb = ((character.equipment ?? []) as string[]).filter((n) => gearOf(n)?.kind === "explosive").sort((a, b) => (factsOf(a)?.cost ?? 0) - (factsOf(b)?.cost ?? 0))[0];
      if (!bomb) return;
      saveCharacter({ equipment: consume(bomb).equipment });
      openLock(exit, {}, true, "heinous");
      noise();
      return void toast.success(`${bomb} blows the lock. Everyone nearby heard it.`);
    }
    const ram = how === "ram";
    const helper = party.some((c) => c.hp > 0 && c.kind !== "beast");
    // (the shooter: a strain on the bar, the ram's +4 and a strength substance widening it; shooter.ts handsKindOf)
    if (playMode === "shooter") {
      const r = await askCheck({ what: `Force the door (${ram ? "portable ram" : "shoulder"})`, dc, abilities: ["strength"], extra: (ram ? 4 : 0) + (substanceFor("strength") || 0) });
      if (!r) return;
      noise();
      if (r.success) openLock(exit, {}, false, "trespass");
      return;
    }
    const [first, second] = await rollOnTable("Force the door (Strength)", (ram && helper ? ["d20", "d20"] : ["d20"]) as TableDie[]);
    const roll = ram && helper ? Math.max(first, second) : first;
    const bonus = modifier(character.abilityScores?.strength) + (ram ? 4 : 0) + (substanceFor("strength") || 0);
    const ok = roll + bonus >= dc;
    toast[ok ? "success" : "error"](`${ram ? "Portable ram" : "Shoulder it"} (Strength${ram && helper ? ", helped: advantage" : ""}): ${roll} ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)} = ${roll + bonus} against DC ${dc}. ${ok ? "It gives." : "It holds."} Noisy.`);
    noise();
    if (ok) openLock(exit, {}, false, "trespass");
  };


  // Look for hidden ways and caches: Wisdom (Perception)
  const search = async () => {
    if (!world || !here) return;
    if (!await abilityCheck("Search", 12 + here.danger, ["wisdom"], skilled("perception"))) return;
    revealHidden();
  };
  const trainerTraits = { species: getSpeciesById(character?.species ?? "")?.name ?? character?.species, homeworld: character?.homeworld, className: character?.class, background: character?.background, forceAlign: learner.forceAlign };
  const [seeking, setSeeking] = useState(false);
  const seekMaster = async (kind: TrailSubject) => {
    if (!world || !hereId || !training) return;
    setSeeking(true);
    try {
      const response = await fetch("/api/world/trainer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ world, log: training, kind, traits: trainerTraits, hereId, seed: `${character.id}-${Date.now().toString(36)}` }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? "Could not begin the search");
      await saveCampaign({ galaxyMap: body.world });
      await patchPlay({ training: body.log });
      toast.success(`${body.log[slotOf(kind)].quests[0].title}: the first step is in the Quests tab.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setSeeking(false);
    }
  };
  const serveMaster = (slot: TrailSlot, questId: string, index: number, choice?: string) => {
    if (!world || !hereId || !training) return;
    const out = serveTraining(world, training, slot, questId, index, hereId, choice);
    if ("error" in out) return void toast.error(out.error);
    toast.info(out.message, { duration: 12000 });
    if (out.finished) toast.success(`Quest complete: ${out.finished.title}.`);
    patchPlay({ training: out.log });
  };

  // Wield or put away a weapon, put on or take off armor or a shield, from the inventory. The
  // armor class on the sheet moves by what the change makes of it (edits made on the sheet stay).
  const setEquipped = (name: string, on: boolean) => {
    if (!character) return;
    const now = equippedNow(character);
    const kind = itemKind(name, character);
    const lower = name.toLowerCase();
    const next: Equipped = {
      weapons: kind === "weapon" ? (on ? Array.from(new Set([...now.weapons, name])) : now.weapons.filter((n) => n.toLowerCase() !== lower)) : now.weapons,
      body: kind === "armor" ? (on ? name : null) : now.body,
      shield: kind === "shield" ? (on ? name : null) : now.shield,
    };
    const change = derivedStats({ ...character, armor: next }).armorClass - derivedStats(character).armorClass;
    saveCharacter({ armor: next, armorClass: Math.max(0, (rawCharacter.armorClass ?? 10) + change) });
    sfx.equip();
    toast.success(`${name}: ${on ? (kind === "weapon" ? "in hand" : "on") : kind === "weapon" ? "put away" : "taken off"}${change ? `; armor class ${change > 0 ? "+" : ""}${change}` : ""}.`);
  };

  // Throw one of an item away (the audit, T-029: there was no way to). The last of a worn weapon or armor comes off with it, and a hidden
  // copy that is no longer there is not counted as hidden. One save, so the three changes do not lose one another.
  const dropItem = (name: string) => {
    if (!character) return;
    const equipment: string[] = [...(character.equipment ?? [])];
    const at = equipment.indexOf(name);
    if (at < 0) return;
    equipment.splice(at, 1);
    const changes: Record<string, any> = { equipment };
    if (!equipment.includes(name)) {
      const now = equippedNow(character);
      const lower = name.toLowerCase();
      if (now.weapons.some((n) => n.toLowerCase() === lower) || now.body === name || now.shield === name) {
        const next: Equipped = { weapons: now.weapons.filter((n) => n.toLowerCase() !== lower), body: now.body === name ? null : now.body, shield: now.shield === name ? null : now.shield };
        const change = derivedStats({ ...character, armor: next }).armorClass - derivedStats(character).armorClass;
        changes.armor = next;
        changes.armorClass = Math.max(0, (rawCharacter.armorClass ?? 10) + change);
      }
    }
    const kept = equipment.filter((n) => n === name).length;
    if ((play.hidden?.[name] ?? 0) > kept) changes.playState = { ...play, hidden: { ...play.hidden, [name]: kept } };
    saveCharacter(changes);
    toast.success(`${name} dropped.`);
  };
  // The user's other characters, who can be brought along as companions
  const { data: roster = [] } = useQuery<any[]>({
    queryKey: ["characters-roster"],
    queryFn: async () => (await fetch("/api/characters")).json(),
    staleTime: 60000,
  });

  // An objective the world cannot check (free text) is ticked by hand
  const tickObjective = (questId: string, index: number) => {
    const next = quests.map((quest) => {
      if (quest.id !== questId) return quest;
      const objectives = quest.objectives.map((o, i) => (i === index ? { ...o, completed: true } : o));
      return { ...quest, objectives, status: objectives.every((o) => o.completed) ? ("completed" as const) : quest.status };
    });
    saveCampaign({ quests: next });
    const done = next.find((quest) => quest.id === questId);
    if (done?.status === "completed") payQuests([done]);
  };

  // Healing powers can be cast outside a fight
  const healingPowers = knownPowers.filter((power) => powerEffect(power, level).kind === "heal");
  const castHealing = (power: any) => {
    const cost = powerCost(power);
    // (paid from the pool of the power's kind: a force-and-tech multiclass keeps two)
    const second = character ? savedPools(character)[1] : undefined;
    const fromOther = !!second && second.kind === ("forceAlignment" in power ? "Force" : "Tech");
    if (!character || (fromOther ? second!.current : character.currentForcePoints ?? 0) < cost) return;
    const healing = powerEffect(power, level);
    const healed = Math.max(1, rollDamage(healing.dice!, false) + (healing.flat ? 0 : castingStats(character.abilityScores, level, power).modifier));
    lastSavedHp.current = Math.min(hpCap(), character.currentHp + healed);
    if (fromOther) {
      lastSavedOther.current = second!.current - cost;
      saveCharacter({ currentHp: lastSavedHp.current, currentOtherPoints: lastSavedOther.current });
    } else {
      lastSavedPoints.current = character.currentForcePoints - cost;
      saveCharacter({ currentHp: lastSavedHp.current, currentForcePoints: lastSavedPoints.current });
    }
    toast.success(`${power.name}: ${healed} hit points regained.`);
  };
  // (2026-12-28) Any other power outside a fight: its points spent as for a healing one, its text shown, and the healing it names (rules.ts describedOutcome)
  // on the caster; what else it does is the player's to apply to the world
  const [outsidePower, setOutsidePower] = useState("");
  const castOutside = (power: any) => {
    const cost = powerCost(power);
    const second = character ? savedPools(character)[1] : undefined;
    const fromOther = !!second && second.kind === ("forceAlignment" in power ? "Force" : "Tech");
    if (!character || (fromOther ? second!.current : character.currentForcePoints ?? 0) < cost) return void toast.error(`${power.name}: not enough points (${cost}).`);
    const read = describedOutcome(String(power.description ?? ""), String(power.duration ?? ""));
    const healed = read.heal ? Math.max(1, rollDamage(read.heal, false) + castingStats(character.abilityScores, level, power).modifier) : 0;
    const changes: Record<string, any> = fromOther ? { currentOtherPoints: (lastSavedOther.current = second!.current - cost) } : { currentForcePoints: (lastSavedPoints.current = (character.currentForcePoints ?? 0) - cost) };
    if (healed) changes.currentHp = lastSavedHp.current = Math.min(hpCap(), character.currentHp + healed);
    saveCharacter(changes);
    toast.info(`${power.name}${cost ? ` (${cost} points)` : ""}${healed ? `: ${healed} hit points regained` : ""}`, { description: String(power.description ?? "").replace(/[*_]/g, "").slice(0, 600), duration: 20000 });
  };

  // A boon is for one thing and ends with the next rest
  const clearBoon = (state: PlayState = play): PlayState => ({ ...state, boon: undefined });
  const instrumentsCarried = toolsCarried.filter((n) => factsOf(n)?.equipmentCategory === "MusicalInstrument");
  const workableTools = toolsCarried.filter((n) => {
    const info = toolInfo(n);
    return !!info?.feature && trainedWith(n) && !!boonOf(info, proficiency);
  });
  const dropContract = (c: Contract) => writeContracts({ active: cState.active.filter((x) => x.id !== c.id), finished: [...cState.finished, c.id] });
  // Asking round for the target of a bounty: a check against the tier's DC tells one more of where they are
  const askAbout = async (c: Contract) => {
    if (!world || inCombat || dead) return;
    const r = await askCheck({ what: `Ask round about ${c.title.replace(/^[^:]*: /, "")} (Persuasion, Insight or Investigation)`, dc: askDC(c), abilities: ["charisma", "wisdom", "intelligence"], skills: ["persuasion", "insight", "investigation"] });
    if (!r) return;
    const res = askAround(c, r.total);
    saveCampaign(pass(60));
    writeContracts({ active: cState.active.map((x) => (x.id === c.id ? res.contract : x)) });
    toast[res.learned ? "success" : "info"](res.learned ? `Someone knows: ${whereabouts(world, res.contract, here?.id ?? "")}.` : "Nobody tells you anything useful. An hour gone.");
  };

  // ---- Playing an instrument for a room (house rule: Musical Instruments give Performance and
  // the book's sample DCs, tune 10 / manipulate the audience 15 / improvise 20; it prices no tips)
  const perform = async (instrument: string) => {
    if (!here || !world || inCombat || dead) return;
    const audience = Math.min(12, (hereNow ?? here).occupants.filter((o) => o.disposition !== "hostile" && !o.disabled && !o.captive).reduce((n, o) => n + (o.count ?? 1), 0));
    if (hostiles.length) return speed("Not with armed enemies in the room.");
    if (!audience) return speed("There is nobody here to play to.");
    const dc = /cantina|bar|booth/i.test(here.name) ? 12 : 15;
    const trained = trainedWith(instrument);
    // The d20, and the tool's prepared die on the check when it has one, are thrown on the table
    const tuning = play.boon?.kind === "check" ? play.boon.die || 2 : 0;
    const [roll, tunedRoll] = await rollOnTable("Play for the room (Performance)", (tuning ? ["d20", `d${tuning}`] : ["d20"]) as TableDie[]);
    const tuned = tuning ? tunedRoll : 0;
    const bonus = modifier(character.abilityScores?.charisma) + (skilled("performance") ? proficiency : 0) + (trained ? proficiency : 0) + tuned + substanceFor("charisma");
    const total = roll + bonus;
    const margin = total - dc;
    const tips = margin >= 0 ? Array.from({ length: audience }, () => die(4)).reduce((a, b) => a + b, 0) * (1 + (margin >= 5 ? 1 : 0) + (margin >= 10 ? 1 : 0)) : 0;
    const changes: Record<string, any> = { ...(tuned ? { playState: clearBoon() } : {}) };
    if (tips) changes.credits = (character.credits ?? 0) + tips;
    if (Object.keys(changes).length) saveCharacter(changes);
    const holder = factionAt(world, here.id);
    if (margin >= 10 && holder) saveCampaign({ factionInfluence: addRenown(standing, holder, 1), ...pass(60) });
    else saveCampaign(pass(60));
    toast[margin >= 0 ? "success" : "error"](`${instrument} for ${audience} listener${audience === 1 ? "" : "s"} (Performance${trained ? "" : ", untrained"}): ${toldCheck(roll, bonus, dc)}. ${margin >= 0 ? `They are generous: ${tips} credits${margin >= 10 && holder ? `, and word reaches ${holder}` : ""}.` : "A cold room, and nothing in the hat."} An hour passes. (House rule: the books price no tips.)`);
  };
  const loadOnto = (carrierId: string, name: string) => {
    if (cartOf(carrierId)) return loadCart(carrierId, name);
    const c = carrierOf(carrierId);
    if (!c || inCombat || dead) return;
    const worn = equippedNow(character);
    if ([...worn.weapons, worn.body, worn.shield, ...(play.wearing ?? [])].some((n) => n && n.toLowerCase() === name.toLowerCase()) && (character.equipment ?? []).filter((n: string) => n === name).length < 2) return toast.error(`Take off or put away ${name} first.`);
    const load = carrierLoad(c);
    if (load.weight + pounds(name) > load.capacity) return toast.error(`${c.name} carries ${load.weight} lb of ${load.capacity}: no room for ${name} (${pounds(name)} lb).`);
    const equipment = [...(character.equipment ?? [])];
    const at = equipment.indexOf(name);
    if (at < 0) return;
    equipment.splice(at, 1);
    withCarrier(c, { ...c, pack: [...(c.pack ?? []), name] }, { equipment });
  };
  const loadCart = (id: string, name: string) => {
    const c = cartOf(id);
    if (!c || inCombat || dead) return;
    if (!cartAtHand(c)) return toast.error(`${c.name} is parked elsewhere.`);
    const worn = equippedNow(character);
    if ([...worn.weapons, worn.body, worn.shield, ...(play.wearing ?? [])].some((n) => n && n.toLowerCase() === name.toLowerCase()) && (character.equipment ?? []).filter((n: string) => n === name).length < 2) return toast.error(`Take off or put away ${name} first.`);
    const load = cartLoad(c);
    if (load.weight + pounds(name) > load.capacity) return toast.error(`${c.name} holds ${load.weight} lb of ${load.capacity}: no room for ${name} (${pounds(name)} lb).`);
    const equipment = [...(character.equipment ?? [])];
    const at = equipment.indexOf(name);
    if (at < 0) return;
    equipment.splice(at, 1);
    patchCart(c, { pack: [...c.pack, name] }, { equipment });
  };
  // A folded cart from the pack set on the map again
  const unfoldCart = () => {
    if (inCombat || dead || folded <= 0) return;
    saveCharacter({ playState: { ...(character.playState ?? {}), foldedCarts: folded - 1 } });
  };
  // The items in the pack that can be set down as a piece
  const settable = Array.from(new Set<string>((character?.equipment ?? []) as string[])).filter((n) => pieceTypeFor(n));
  const startPlacing = (name: string) => {
    const type = pieceTypeFor(name);
    if (!type || inCombat || dead) return;
    if (!buildingHere) return toast.error("A base is set up on a local map: in front of or inside a building, a camp, a cave or a ruin.");
    if (hostiles.length) return toast.error("Not with armed enemies about.");
    usePlacing.getState().set({ item: name, name: type.name, w: type.w, h: type.h, places: type.places, look: type.look });
    toast.info(`Tap an open square on the map to set down the ${type.name.toLowerCase()} (${type.places.join(" or ")}).`);
  };
  const claimHere = () => {
    if (!world || !buildingHere || inCombat || dead) return;
    const can = claimableSite(world, buildingHere.id);
    if (!can.ok) return toast.error(can.why ?? "It cannot be claimed.");
    const done = claimBase(world, { areaId: buildingHere.id, settlementId: settlementOf(world, buildingHere.id), name: `${buildingHere.name}`, minute: clockNow() });
    if (done.error) return toast.error(done.error);
    saveCampaign({ galaxyMap: done.world, ...pass(10) });
    toast.success(`${buildingHere.name} is yours: a base to set down storage and shelters in, kept for the campaign (house rule).`);
  };
  // The base panel of the party tab: the base here, claiming a cleared site, setting down what the pack holds, and the other bases
  const basePanel = () => {
    if (!world) return null;
    const claim = buildingHere ? claimableSite(world, buildingHere.id) : undefined;
    const others = (world.bases ?? []).filter((b) => b.id !== baseHere?.id);
    if (!baseHere && !settable.length && !others.length && !claim?.ok) return null;
    return (
      <div className="mb-4 space-y-1 text-sm" data-testid="play-base">
        <h3 className="font-semibold">Base</h3>
        {placingNow && (
          <div className="flex flex-wrap items-center gap-1 rounded bg-amber-900/40 p-1 text-xs" data-testid="placing">
            <span>Setting down the {placingNow.name.toLowerCase()}: tap an open square on the map.</span>
            {placingNow.w !== placingNow.h && <Button size="sm" variant="outline" className="h-5 px-1 text-xs" onClick={() => usePlacing.getState().turn()} data-testid="placing-turn">Turn</Button>}
            <Button size="sm" variant="ghost" className="h-5 px-1 text-xs" onClick={() => usePlacing.getState().set(null)} data-testid="placing-cancel">Cancel</Button>
          </div>
        )}
        {baseHere ? (
          <>
            <p className="text-xs text-gray-300" data-testid="base-here">{baseHere.name} ({baseHere.kind === "site" ? "a claimed site" : "a camp"}): {baseHere.pieces.length ? baseHere.pieces.map((p) => p.name).join(", ") : "nothing set down yet"}.</p>
            <div className="flex flex-wrap gap-1">
              {baseHere.pieces.map((p) => <Button key={p.id} size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => setPicked({ kind: "piece", id: p.id })} data-testid={`base-piece-${p.id}`}>{p.name}{p.role === "storage" ? ` (${p.items.length})` : ""}</Button>)}
            </div>
          </>
        ) : buildingHere ? <p className="text-xs text-gray-400">No base here. Set something down to make camp{claim?.ok ? ", or claim this place" : ""}.</p> : null}
        {claim?.ok && baseHere?.kind !== "site" && <Button size="sm" className="h-6 px-2 text-xs" disabled={inCombat || dead} onClick={claimHere} data-testid="base-claim">Claim {buildingHere!.name} as a base</Button>}
        {settable.length > 0 && buildingHere && (
          <div className="flex flex-wrap items-center gap-1 text-xs">
            <span className="text-gray-400">Set down:</span>
            {settable.map((n) => <Button key={n} size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={inCombat || dead} onClick={() => startPlacing(n)} data-testid={`set-down-${n}`}>{n}</Button>)}
          </div>
        )}
        {others.length > 0 && <p className="text-xs text-gray-500">Elsewhere: {others.map((b) => `${b.name} (${world.areas[b.areaId]?.name ?? "?"}${b.settlementId && world.areas[b.settlementId] ? `, ${world.areas[b.settlementId].name}` : ""}; ${b.pieces.length} piece${b.pieces.length === 1 ? "" : "s"})`).join("; ")}.</p>}
        <p className="text-xs text-gray-500">House rules: tents and shelters are pitched outdoors (an emergency shelter anywhere), chests and crates anywhere; what is kept in them stays for the campaign.</p>
      </div>
    );
  };
  // Another of the user's characters, brought along as a companion: they fight as they are on
  // their sheet (armor class, hit points and their best weapon) and do not level or rest apart
  // (house rule); the sheet itself is left as it was
  const recruitCharacter = (other: any) => {
    if (partyFull) return toast.error(`You can lead ${COMPANION_LIMIT} companions at most (house rule).`);
    const weapons = carriedWeapons(other).sort((a, b) => Number(!!a.natural) - Number(!!b.natural) || b.attackBonus - a.attackBonus);
    const best = weapons.find((w) => !w.natural) ?? weapons[0];
    const companion: Companion = {
      id: newId("c"),
      name: other.name,
      kind: "character",
      species: other.species,
      role: other.class,
      size: "Medium",
      creature: "humanoid",
      armorClass: other.armorClass ?? 10,
      maxHp: other.maxHp,
      hp: (other.currentHp ?? 0) > 0 ? Math.min(other.maxHp, other.currentHp) : other.maxHp,
      attack: best ? { name: best.name, bonus: best.attackBonus, damage: `${best.dice}${best.damageBonus ? (best.damageBonus > 0 ? "+" : "") + best.damageBonus : ""}`, damageType: best.damageType, ranged: best.ranged, range: best.range?.[0] ?? best.reach, long: best.range?.[1] } : { name: "Unarmed strike", bonus: 2, damage: "1d4", ranged: false, range: 5 },
      speed: Number(other.speed) || 30,
      saves: Object.fromEntries(Object.entries(other.abilityScores ?? {}).map(([a, v]) => [a, modifier(Number(v))])),
      loadout: [],
      wage: 0,
      joined: clockNow(),
      how: "a character of yours",
    };
    saveParty([...party, companion]);
    toast.success(`${other.name} joins you (${companion.attack?.name}, AC ${companion.armorClass}, ${companion.hp}/${companion.maxHp} hit points).`);
  };
  // Hidden from the law's search (shared/logic lawSearch): a smugglepack's compartment carried, clandestine pockets worn; what is in
  // them (play.hidden, never more than is carried), and the room left
  const carriedNames = (character?.equipment ?? []) as string[];
  const hiding = hidingPlaces(carriedNames.map((n) => ({ name: n, ...(factsOf(n) ?? {}) })), wearingNow, fightItems);
  const hiddenNow: Record<string, number> = Object.fromEntries(Object.entries(play.hidden ?? {}).map(([n, c]) => [n, Math.min(c, carriedNames.filter((x) => x === n).length)] as const).filter(([, c]) => c > 0));
  const hideRoom = hidingRoom(hiding, hiddenNow, pounds);
  const hide = (name: string, into: boolean) => {
    patchPlay({ hidden: { ...hiddenNow, [name]: Math.max(0, (hiddenNow[name] ?? 0) + (into ? 1 : -1)) } });
    toast.info(into ? `${name} hidden in your ${hiding.map((h) => h.item.toLowerCase()).join(" and ")} (found only with an Investigation check against DC ${Math.max(...hiding.map((h) => h.dc))}).` : `${name} taken out of hiding.`);
  };
  // ---- The ship's hold (2026-11-03; the user: "mechanics to hide contraband on ships"). Aboard, what the party carries can be stowed in the
  // hold, or hidden in the hidden storage of a Hidden Storage suite (its text: half the ship's base cargo capacity, found only with a DC 20
  // Investigation check made with disadvantage: -5 to a passive one). Landing at a port where it is policed, the law searches the ship with the
  // party: contraband in the open hold is seized, what is hidden only if found. (play.hold, by ship id; house rule for the open hold's search)
  const [stowPick, setStowPick] = useState("");
  const hiddenStorage = (ship: PartyShip) => ship.mods?.some((m) => /^hidden storage$/i.test(m.name));
  const holdOf = (ship: PartyShip) => play.hold?.[ship.id] ?? { open: {}, hidden: {} };
  const stow = (ship: PartyShip, name: string, hidden: boolean, back = false) => {
    if (!character || !name) return;
    const hold = holdOf(ship);
    const place = hidden ? "hidden" : "open";
    const equipment = [...((character.equipment ?? []) as string[])];
    if (back) {
      if (!(hold[place][name] > 0)) return;
      equipment.push(name);
    } else {
      const at = equipment.indexOf(name);
      if (at < 0) return;
      equipment.splice(at, 1);
    }
    const next = { ...hold, [place]: { ...hold[place], [name]: Math.max(0, (hold[place][name] ?? 0) + (back ? -1 : 1)) } };
    saveCharacter({ equipment, playState: { ...play, hold: { ...(play.hold ?? {}), [ship.id]: next } } });
    toast.info(back ? `${name} taken from the ${hidden ? "hidden storage" : "hold"}.` : `${name} ${hidden ? "hidden in the hidden storage (DC 20, searched at disadvantage)" : "stowed in the hold"} of ${ship.name}.`);
  };
  const holdPanel = (ship: PartyShip) => {
    const hold = holdOf(ship);
    const rows = (["open", "hidden"] as const).flatMap((place) => Object.entries(hold[place]).filter(([, n]) => n > 0).map(([name, n]) => ({ place, name, n })));
    const carried = Array.from(new Set((character?.equipment ?? []) as string[])).sort();
    return (
      <div className="rounded border border-gray-700 p-2 text-xs" data-testid="ship-hold">
        <div className="font-semibold text-gray-200">The hold of {ship.name}{hiddenStorage(ship) ? " (with hidden storage)" : ""}</div>
        {rows.length ? rows.map((r) => (
          <div key={`${r.place}-${r.name}`} className="flex items-center gap-2">
            <span>{r.name} ×{r.n}{r.place === "hidden" ? " (hidden)" : ""}</span>
            <Button size="sm" variant="outline" className="h-5 px-1 text-[10px]" disabled={inCombat} onClick={() => stow(ship, r.name, r.place === "hidden", true)}>Take</Button>
          </div>
        )) : <div className="text-gray-400">Nothing stowed.</div>}
        <div className="mt-1 flex items-center gap-1">
          <select className="rounded bg-gray-800 px-1 text-xs" value={stowPick} onChange={(e) => setStowPick(e.target.value)} data-testid="stow-pick">
            <option value="">Choose what to stow…</option>
            {carried.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <Button size="sm" variant="outline" className="h-6 px-2" disabled={!stowPick || inCombat} onClick={() => stow(ship, stowPick, false)} data-testid="stow-open">Stow</Button>
          {hiddenStorage(ship) && <Button size="sm" variant="outline" className="h-6 px-2" disabled={!stowPick || inCombat} onClick={() => stow(ship, stowPick, true)} data-testid="stow-hidden">Hide aboard</Button>}
        </div>
      </div>
    );
  };
  // A tanker from the nearest depot, called to a ship that has run dry (house rule, see tankerCall): it sells the ship TANKER.units of
  // fuel at the size's price, and the call-out is the same again
  const callTanker = (ship: PartyShip) => {
    if (!world) return;
    const price = getStarshipSize(ship.size)?.fuelCost ?? passageRate;
    const { fee, units, minutes } = tankerCall(price, fuelCap(ship));
    if (fee > (character.credits ?? 0)) return void toast.error(`A tanker costs ${fee} credits (house rule) and you have ${character.credits ?? 0}.`);
    saveCharacter({ credits: character.credits - fee });
    saveCampaign({ ...pass(minutes), starships: ships.map((s) => (s.id === ship.id ? { ...s, fuel: s.fuel + units } : s)) });
    toast.success(`A tanker reaches ${ship.name} in ${minutes / 60} hours and sells ${units} units of fuel for ${fee} credits (house rule).`);
  };

  // Seating a party member at a station of the deck; a member sits in one seat at a time
  const seatMember = (ship: PartyShip, seatId: string, memberId: string) => {
    const was = ship.crew ?? {};
    const next: Record<string, string> = {};
    for (const [seat, who] of Object.entries(was)) if (who !== memberId && seat !== seatId) next[seat] = who;
    if (memberId) next[seatId] = memberId;
    saveCampaign({ starships: ships.map((s) => (s.id === ship.id ? { ...s, crew: next } : s)) });
  };
  const crewPanel = (ship: PartyShip) => {
    const seats = world ? seatsOfShip(world, ship.id) : [];
    if (!seats.length) return null;
    const members = crewMembers();
    const crewing = crewOf(seats, ship.crew, members);
    const label = (id: string) => (id === "self" ? `${character.name} (you)` : party.find((c) => c.id === id)?.name ?? "?");
    return (
      <div className="space-y-1" data-testid="crew">
        <p className="font-semibold text-sky-200">Stations</p>
        <p className="text-gray-400">In a ship fight: you fly it, and each other party member seated at a station gives it another action ({crewing.crew} now, {crewing.gunners} of them at the guns). House rule.</p>
        {seats.map((seat) => (
          <div key={seat.id} className="flex items-center justify-between gap-2">
            <span>{seat.name}{seat.station === "guns" ? " (guns)" : ""}</span>
            <select
              className="max-w-[55%] rounded border border-gray-600 bg-gray-900 px-1 py-0.5 text-xs"
              value={crewing.seated[seat.id] ?? (seat.station === "helm" && !ship.crew ? "self" : "")}
              disabled={inCombat || dead}
              onChange={(e) => seatMember(ship, seat.id, e.target.value)}
              data-testid={`seat-${seat.station}`}
            >
              <option value="">Empty</option>
              {members.filter((m) => m.kind !== "beast" && m.hp > 0).map((m) => <option key={m.id} value={m.id}>{label(m.id)}</option>)}
            </select>
          </div>
        ))}
      </div>
    );
  };
  // Hangars: the ship puts down in one of the port's (shared logic "Hangars"); whoever works there sells fuel,
  // mends the hull or fits upgrades; a few others do something for the party for a check (SCRIPTS)
  const chooseHangar = (ship: PartyShip, h: Hangar) => {
    if (!world) return;
    const gate = hangarOpen(world, h, standing);
    if (!gate.open) return void toast.error(gate.reason);
    const moved = !!ship.hangar && ship.hangar !== h.buildingId;
    saveCampaign({ starships: ships.map((s) => (s.id === ship.id ? { ...s, hangar: h.buildingId } : s)), ...(moved ? pass(10) : {}) });
    toast.info(`${ship.name} puts down in ${h.name}${moved ? " (ten minutes)" : ""}. ${h.note}`);
  };
  // The crew's own work: the workers chosen, a check by whoever leads (the dialog asks who and with what), days on the clock
  const mechanicsKit = () => (character.equipment ?? []).find((n: string) => /^mechanic's kit$/i.test(kitAlias(n)));
  const crewInstall = async (ship: PartyShip, part: ShipPart, workers: string[], weapon?: string, hands = 0) => {
    if (!world || inCombat || dead) return;
    const kit = mechanicsKit();
    if (!kit) return void toast.error("Installing needs a mechanic's kit.");
    const atPort = hasPort(world, ship.areaId);
    const row = partRow(part);
    const eq = shipRows.find((r: any) => r.name === part.name);
    const force = workers.length + hands;
    const plan = row ? crewModPlan(ship, row, force, atPort) : eq ? crewEquipmentPlan(ship, eq, force, atPort) : { days: 1, dc: 10 + (atPort ? 0 : 5), workforce: 1, enough: force > 0, reason: force ? "" : "Pick who works." };
    if (!plan.enough) return void toast.error(plan.reason);
    // Hired hands are paid by the day (Player's Handbook, Services: skilled 20 cr), whatever comes of the check
    const wages = hands * 20 * Math.ceil(plan.days);
    if (wages > (character.credits ?? 0)) return void toast.error(`The hands' wages come to ${wages} credits.`);
    // A mechanic's shop suite aboard: its integrated tools add the proficiency bonus (the book: proficiency, or double it)
    const shop = (ship.mods ?? []).some((m) => /^Mechanic's Shop$/i.test(m.name));
    const r = await toolRoll(kit, plan.dc, `Installing ${part.name}`, "intelligence", shop ? proficiency : 0);
    if (r.cancelled) return;
    if (r.success) {
      const fit = fitShipPart(ship, part, shipRows, weapon);
      if (fit.error) return void toast.error(fit.error);
      saveParts([...shipParts.filter((x) => x.id !== part.id), ...fit.returned], wages ? { credits: (character.credits ?? 0) - wages } : {});
      saveCampaign({ starships: ships.map((x) => (x.id === ship.id ? fit.ship : x)), ...pass(Math.round(plan.days * DAY)) });
      toast.success(`${part.name} is installed in ${ship.name} after ${plan.days} days of work${wages ? ` (${wages} credits of wages)` : ""}.`);
    } else {
      // The book: on a failure half the time and cost is incurred and it is not installed
      const lost = Math.min((character.credits ?? 0) - Math.round(wages / 2), Math.round(part.worth / 2));
      saveCharacter({ credits: (character.credits ?? 0) - lost - Math.round(wages / 2) });
      saveCampaign({ ...pass(Math.round((plan.days / 2) * DAY)) });
      toast.error(`The installation fails: ${plan.days / 2} days lost and ${lost} credits of spoiled components. The part is still in the hold.`);
    }
  };
  const crewTier = (ship: PartyShip, workers: string[], hands = 0) => {
    const to = (ship.tier ?? 0) + 1;
    const plan = tierUpgrade(ship.size, to, workers.length + hands);
    const credits = character.credits ?? 0;
    const wages = hands * 20 * Math.ceil(plan.days);
    if (workers.length + hands < plan.workforce) return void toast.error(`A ${ship.size} ship needs a workforce of ${plan.workforce} for a tier.`);
    if (plan.own + wages > credits) return void toast.error(`The materials and wages cost ${plan.own + wages} credits; you have ${credits}.`);
    saveCharacter({ credits: credits - plan.own - wages });
    saveCampaign({ starships: ships.map((x) => (x.id === ship.id ? { ...x, tier: to } : x)), ...pass(Math.round(plan.days * DAY)) });
    toast.success(`${ship.name} is tier ${to} after ${plan.days} days of your own work, for ${plan.own} credits of materials.`);
  };
  // Taking a modification out (the book: half the cost and half the time); house rule: the crew gets the part back, salvaged
  const removeShipMod = (ship: PartyShip, mod: ShipModInstance, index: number) => {
    const row = shipModNamed(mod.name);
    if (!row) return;
    const cost = Math.round(modCost(row, ship.size).material / 2);
    const days = modDays(row, ship.size, Math.max(1, 1 + party.filter((c) => c.kind !== "beast").length)) / 2;
    if (cost > (character.credits ?? 0)) return void toast.error(`Removing it costs ${cost} credits.`);
    const part: ShipPart = { id: newId("part"), kind: "mod", name: row.name, size: ship.size, grade: row.grade, type: row.type, worth: Math.round(modCost(row, ship.size).material / 2), salvaged: true };
    saveParts([...shipParts, part], { credits: (character.credits ?? 0) - cost });
    saveCampaign({ starships: ships.map((x) => (x.id === ship.id ? { ...x, mods: (x.mods ?? []).filter((_, i) => i !== index) } : x)), ...pass(Math.round(days * DAY)) });
    toast.info(`${row.name} comes out of ${ship.name} in ${days} days, for ${cost} credits; the part is in the hold (salvaged).`);
  };

  // What an item can do, under its row in the inventory
  const [using, setUsing] = useState<string | null>(null);
  // The item whose Drop was tapped once (a second tap throws it away)
  const [dropAsk, setDropAsk] = useState<string | null>(null);
  // Which kind of thing the Inventory tab lists
  const [invTab, setInvTab] = useState<"all" | "weapons" | "armor" | "gear" | "ships" | "speeders">("all");
  // The plain item whose modification slots are open, and the droid companion being customized
  const [modding, setModding] = useState<string | null>(null);
  // The item looked at in 3D in the pack
  const [looking, setLooking] = useState<string | null>(null);
  const partyBlade = usePartyLook((s) => s.blade);
  const [customizing, setCustomizing] = useState<string | null>(null);
  // The companion or beast whose load is open in the party tab, and the one the pack's Load buttons load onto
  const [packOpen, setPackOpen] = useState<string | null>(null);
  const [loadTarget, setLoadTarget] = useState<string>("");
  // A base piece being set down on the map
  const placingNow = usePlacing((s) => s.piece);
  const attuned: string[] = play.attuned ?? [];
  // A plain item with modifications fitted needs attunement too: one slot, two from advanced up
  const attuneCost = (name: string) => factsOfItem(name)?.attune ?? (rarityRank(play.fitted?.[name]?.rarity ?? "standard") >= 3 ? 2 : 1);
  const slotsUsed = attuned.reduce((n, a) => n + attuneCost(a), 0);
  const slotsMax = attunementLimit(level);
  const attune = (name: string) => {
    const f = factsOfItem(name);
    const cost = attuneCost(name);
    if ((!f && !play.fitted?.[name]?.mods?.length) || inCombat || dead || attuned.includes(name)) return;
    if (hostiles.length) return speed("Not with armed enemies in the room.");
    if (slotsUsed + cost > slotsMax) return speed(`Attunement is full (${slotsUsed} of ${slotsMax} slots): break one first.`);
    saveCharacter({ playState: { ...play, attuned: [...attuned, name], sides: f ? withSide(f) : play.sides } });
    saveCampaign(pass(60));
    toast.success(`Attuned to ${name} (an hour; house rule, the book says a short rest).${f?.effects.falls ? " It has a side effect: another ability score is lower by 1." : ""}`);
  };
  const unattune = (name: string) => {
    if (inCombat || dead) return;
    saveCharacter({ playState: { ...play, attuned: attuned.filter((n) => n !== name) } });
    saveCampaign(pass(60));
    toast.info(`No longer attuned to ${name}.`);
  };
  // A stimpac, adrenal, barrier or collimator: one of each kind at a time. Those that last a
  // minute or a fight (and a barrier, a house rule) wait for the next fight and end with it.
  const takeTimed = (name: string) => {
    const f = factsOfItem(name);
    const t = f?.timed;
    if (!f || !t || inCombat || dead) return;
    if (t.kind === "collimator" && !carriedWeapons(character).some((w) => !w.natural && w.type.toLowerCase().includes(t.weapon ?? "")))
      return speed(`Wield a ${t.weapon} to apply it to.`);
    const buff = { name: f.name, kind: t.kind, effects: t.effects, weapon: t.weapon, fight: t.kind === "barrier" || t.minutes <= 1, until: clockNow() + t.minutes };
    const spent = consume(name);
    saveCharacter({ equipment: spent.equipment, playState: { ...play, charges: spent.charges, buffs: [...(play.buffs ?? []).filter((b) => b.kind !== t.kind), buff] } });
    toast.success(`${f.name}: ${describeEffects(t.effects) || "applied"}${buff.fight ? ", for the next fight" : `, for ${t.minutes / 60} hour${t.minutes > 60 ? "s" : ""}`}.`);
  };

  // ---- Modifiable items (Wretched Hives, "Modifiable Items", with the "Common Modifications"
  // variant as the setting: every plain weapon, armor, shield, wristpad, focus generator and piece
  // of clothing is a standard chassis with four slots). A fitting takes an hour and a check with
  // the item's tool against the modification's DC; a failure waits a day. House rule: the book
  // wants proficiency with the tool; without it you may try with the tool at DC +5.
  const squashN = (x: string) => x.toLowerCase().replace(/[^a-z]/g, "");
  const kitFor = (kind: string) => {
    const word = kind.toLowerCase();
    const t = toolData.find((x) => (x.worksOn ?? "").toLowerCase().includes(word));
    const owned = t ? ((character.equipment ?? []) as string[]).find((n) => squashN(n) === squashN(t.name)) : undefined;
    return { tool: t?.name, owned };
  };
  const tinkerWait = () => (play.tinkerUntil ?? 0) > clockNow();
  // The check of a fitting: whoever does the work (the dialog asks who, and with what) rolls Intelligence with the tool
  const modCheck = async (what: string, rarity: string, tool: string) => {
    const trained = trainedWith(tool);
    const dc = (INSTALL_DC[rarity.toLowerCase()] ?? 10) + (trained ? 0 : 5);
    const r = await toolRoll(tool, dc, what);
    return { ok: !!r.success && !r.cancelled, dc };
  };
  const installMod = async (item: string, mod: string) => {
    const f = factsOfItem(mod);
    const base = factsOf(item);
    const kind = base ? modKindOf({ name: item, equipmentCategory: base.equipmentCategory, weaponClassification: (base as any).weaponClassification }) : undefined;
    if (!f?.modKind || !kind || inCombat || dead) return;
    const fit = fitOf(item);
    const augment = f.modKind === "augment";
    const problem = modFitProblem(f, kind, fit, factsOfItem);
    if (problem) return speed(problem);
    if (tinkerWait()) return speed("A failed fitting waits a day before the next try (the book).");
    const { tool, owned } = kitFor(augment ? "augment" : kind);
    if (!owned) return speed(`You need ${tool ?? "the right tools"} for this.`);
    const { ok, dc } = await modCheck(`Fit ${f.name}`, f.rarity, owned);
    if (cancelledCheck.current) return;
    const time = pass(60);
    if (!ok) {
      saveCharacter({ playState: { ...play, tinkerUntil: clockNow() + 24 * 60 } });
      return void saveCampaign(time);
    }
    const spent = consume(mod);
    writeFit(item, { ...fit, mods: [...fit.mods, f.name] }, { equipment: spent.equipment, playState: { ...play, charges: spent.charges } });
    saveCampaign(time);
    toast.success(`${f.name} fitted in ${item} (DC ${dc}).${(play.attuned ?? []).includes(item) ? "" : " It works once the item is attuned."}`);
  };
  const removeMod = async (item: string, mod: string) => {
    const f = factsOfItem(mod);
    if (inCombat || dead) return;
    const fit = fitOf(item);
    const base = factsOf(item);
    const kind = base ? modKindOf({ name: item, equipmentCategory: base.equipmentCategory, weaponClassification: (base as any).weaponClassification }) : undefined;
    const { tool, owned } = kitFor(f?.modKind === "augment" ? "augment" : kind ?? "");
    if (!owned) return speed(`You need ${tool ?? "the right tools"} for this.`);
    const { ok } = await modCheck(`Remove ${mod}`, f?.rarity ?? "Standard", owned);
    if (cancelledCheck.current) return;
    const mods = fit.mods.filter((m, i) => !(m === mod && i === fit.mods.indexOf(mod)));
    writeFit(item, { ...fit, mods }, ok ? { equipment: [...(character.equipment ?? []), mod] } : {});
    saveCampaign(pass(60));
    toast[ok ? "success" : "error"](ok ? `${mod} removed and salvaged.` : `${mod} was destroyed in the removal.`);
  };
  // A chassis item upgrades a plain item's rarity, one step at a time (house rule: the chassis
  // itself is the rare material the book asks for). 8 hours; a failure waits a day and on a 1 a
  // modification is destroyed.
  const upgradeChassis = async (item: string, chassisName: string) => {
    const c = factsOfItem(chassisName);
    const fit = fitOf(item);
    if (!c?.chassis || inCombat || dead) return;
    if (rarityRank(c.rarity) !== rarityRank(fit.rarity) + 1) return speed(`One step at a time: this item is ${fit.rarity.toLowerCase()}, so it takes a ${RARITY_ORDER[rarityRank(fit.rarity) + 1] ?? "better"} chassis.`);
    if (tinkerWait()) return speed("A failed fitting waits a day before the next try (the book).");
    const { tool, owned } = kitFor(c.chassis);
    if (!owned) return speed(`You need ${tool ?? "the right tools"} for this.`);
    const { ok } = await modCheck(`Upgrade ${item} to ${c.rarity}`, c.rarity, owned);
    if (cancelledCheck.current) return;
    const time = pass(8 * 60);
    if (!ok) {
      const lost = die(20) === 1 && fit.mods.length ? fit.mods[Math.floor(Math.random() * fit.mods.length)] : undefined;
      if (lost) writeFit(item, { ...fit, mods: fit.mods.filter((m) => m !== lost) }, { playState: { ...play, tinkerUntil: clockNow() + 24 * 60 } });
      else saveCharacter({ playState: { ...play, tinkerUntil: clockNow() + 24 * 60 } });
      saveCampaign(time);
      return void toast.error(`The upgrade failed.${lost ? ` ${lost} was destroyed.` : ""}`);
    }
    const spent = consume(chassisName);
    writeFit(item, { ...fit, rarity: c.rarity }, { equipment: spent.equipment, playState: { ...play, charges: spent.charges } });
    saveCampaign(time);
    toast.success(`${item} is now a ${c.rarity.toLowerCase()} chassis: ${MOD_BASE_SLOTS} slots${augmentSlots(c.rarity) ? ` and ${augmentSlots(c.rarity)} augment` : ""}.`);
  };
  // A color crystal for a lightweapon (Forcecasting Color Crystal Modifier): a universal
  // forcecasting check (the better of Wisdom and Charisma, with proficiency) gives the d100's
  // modifier; the crystal is the color rolled, or any lower in the table
  const findCrystal = (item: string) => {
    if (inCombat || dead) return;
    const roll = ownD20();
    const bonus = Math.max(modifier(character.abilityScores?.wisdom), modifier(character.abilityScores?.charisma)) + proficiency;
    const mod = crystalModifier(roll + bonus);
    const d100 = die(100);
    const color = crystalFor(Math.max(1, d100 + mod));
    writeFit(item, { ...fitOf(item), crystal: color, crystalMax: color });
    saveCampaign(pass(60));
    toast.success(`Crystal for ${item}: check ${roll + bonus} (${mod >= 0 ? "+" : ""}${mod} to the d100), rolled ${d100}: ${color}. You may choose a lower one.`);
  };
  const modPanel = (item: string) => {
    const base = factsOf(item);
    const kind = base ? modKindOf({ name: item, equipmentCategory: base.equipmentCategory, weaponClassification: (base as any).weaponClassification }) : undefined;
    if (!kind) return null;
    const fit = fitOf(item);
    const mods = fit.mods.map((m) => ({ name: m, facts: factsOfItem(m) }));
    const baseSlots = mods.filter((m) => m.facts?.modKind !== "augment").length;
    const augSlots = mods.filter((m) => m.facts?.modKind === "augment").length;
    const carried: string[] = Array.from(new Set<string>(character.equipment ?? []));
    const fits = carried.filter((n) => {
      const f = factsOfItem(n);
      return f?.modKind && (f.modKind === kind || (f.modKind === "augment" && augmentSlots(fit.rarity) > 0)) && rarityRank(f.rarity) <= rarityRank(fit.rarity);
    });
    const chassis = carried.filter((n) => factsOfItem(n)?.chassis === kind && rarityRank(factsOfItem(n)!.rarity) === rarityRank(fit.rarity) + 1);
    const { tool, owned } = kitFor(kind);
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid={`mod-panel-${item}`}>
        <p className="text-gray-300">
          {fit.rarity.toLowerCase()} chassis: {baseSlots}/{MOD_BASE_SLOTS} slots{augmentSlots(fit.rarity) ? `, ${augSlots}/${augmentSlots(fit.rarity)} augment` : ""}. Fitting takes an hour and a check with {tool ?? "the tools"} ({owned ? (trainedWith(owned) ? "trained" : "untrained: DC +5, house rule") : "not carried"}). A modified item needs attunement.
          {tinkerWait() ? " A failed fitting waits for the day to pass." : ""}
        </p>
        {mods.map((m, i) => (
          <div key={`${m.name}-${i}`} className="flex items-center justify-between gap-2">
            <span>{m.name} <span className="text-gray-400">{m.facts ? describeEffects(m.facts.effects) || (m.facts.properties ?? []).join(", ") || m.facts.text.slice(0, 80) : ""}</span></span>
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`unmod-${m.name}`} onClick={() => removeMod(item, m.name)}>Remove</Button>
          </div>
        ))}
        {fits.map((n) => (
          <div key={n} className="flex items-center justify-between gap-2">
            <span>{n} <span className="text-gray-400">DC {(INSTALL_DC[factsOfItem(n)!.rarity.toLowerCase()] ?? 10) + (owned && trainedWith(owned) ? 0 : 5)}</span></span>
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || !owned} data-testid={`mod-${n}`} onClick={() => installMod(item, n)}>Fit</Button>
          </div>
        ))}
        {chassis.map((n) => (
          <div key={n} className="flex items-center justify-between gap-2">
            <span>{n}</span>
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || !owned} data-testid={`chassis-${n}`} onClick={() => upgradeChassis(item, n)}>Upgrade the item (8 hours)</Button>
          </div>
        ))}
        {!fits.length && !chassis.length && <p className="text-gray-400">No {kind} modifications carried.</p>}
        {kind === "lightweapon" && (
          <div className="flex flex-wrap items-center gap-2" data-testid="crystal">
            <span>Crystal: {fit.crystal ?? "none chosen"}</span>
            {!fit.crystal && (
              <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || !(character.forcePowers ?? []).length} onClick={() => findCrystal(item)} data-testid="find-crystal">
                Find a crystal (forcecasting check)
              </Button>
            )}
            {fit.crystal && fit.crystalMax && crystalsUpTo(fit.crystalMax).length > 1 && (
              <select className="h-6 rounded bg-gray-700 px-1" value={fit.crystal} onChange={(e) => writeFit(item, { ...fit, crystal: e.target.value })}>
                {crystalsUpTo(fit.crystalMax).map((c) => <option key={c}>{c}</option>)}
              </select>
            )}
            {!(character.forcePowers ?? []).length && !fit.crystal && <span className="text-gray-400">(only the Force-sensitive can tell a crystal's color)</span>}
          </div>
        )}
      </div>
    );
  };

  // ---- Droid customizations (Wretched Hives): a droid's motor supports two, upgraded to six; the
  // work needs astrotech's implements (house rule as for modifications) and takes 8 hours by size
  const customize = async (c: Companion, item: string) => {
    const f = factsOfItem(item);
    if (!f?.droid || inCombat || dead) return;
    const slots = c.motor ?? DROID_BASE_SLOTS;
    if ((c.custom ?? []).length >= slots) return speed(`${c.name}'s motor supports ${slots} customizations: upgrade it first.`);
    if ((c.custom ?? []).includes(f.name)) return speed("It already has that.");
    if (tinkerWait()) return speed("A failed fitting waits a day before the next try (the book).");
    const { tool, owned } = kitFor("droid");
    if (!owned) return speed(`You need ${tool ?? "astrotech's implements"} for this.`);
    const { ok, dc } = await modCheck(`Fit ${f.name} to ${c.name}`, f.rarity, owned);
    if (cancelledCheck.current) return;
    const plan = droidPlan(f.rarity, c.size ?? "medium");
    const time = pass(plan.hours * 60);
    if (!ok) {
      saveCharacter({ playState: { ...play, tinkerUntil: clockNow() + 24 * 60 } });
      return void saveCampaign(time);
    }
    const stock = c.stock ?? { armorClass: c.armorClass, speed: c.speed };
    const custom = [...(c.custom ?? []), f.name];
    const spent = consume(item);
    saveParty(party.map((x) => (x.id === c.id ? droidWith({ ...x, stock, custom }) : x)), { equipment: spent.equipment, playState: { ...play, charges: spent.charges } });
    saveCampaign(time);
    toast.success(`${f.name} fitted to ${c.name} (DC ${dc}, ${plan.hours} hours).`);
  };
  const removeCustom = async (c: Companion, name: string) => {
    if (inCombat || dead) return;
    const f = factsOfItem(name);
    const { tool, owned } = kitFor("droid");
    if (!owned) return speed(`You need ${tool ?? "astrotech's implements"} for this.`);
    const { ok } = await modCheck(`Remove ${name}`, f?.rarity ?? "Standard", owned);
    if (cancelledCheck.current) return;
    const plan = droidPlan(f?.rarity ?? "Standard", c.size ?? "medium", true);
    saveParty(party.map((x) => (x.id === c.id ? droidWith({ ...x, custom: (x.custom ?? []).filter((n) => n !== name) }) : x)), ok ? { equipment: [...(character.equipment ?? []), name] } : {});
    saveCampaign(pass(plan.hours * 60));
    toast[ok ? "success" : "error"](ok ? `${name} removed and salvaged.` : `${name} was destroyed in the removal.`);
  };
  const droidPanel = (c: Companion) => {
    const slots = c.motor ?? DROID_BASE_SLOTS;
    const carried: string[] = Array.from(new Set<string>(character.equipment ?? []));
    const fits = carried.filter((n) => factsOfItem(n)?.droid);
    const next = slots + 1;
    const size = SIZE_TIME[(c.size ?? "medium").toLowerCase()] ?? 1;
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid={`droid-panel-${c.id}`}>
        <p className="text-gray-300">Motor: {(c.custom ?? []).length}/{slots} customizations. Fitting takes 8 hours{size !== 1 ? ` (x${size} for its size)` : ""} and a check with astrotech's implements.</p>
        {(c.custom ?? []).map((n) => (
          <div key={n} className="flex items-center justify-between gap-2">
            <span>{n} <span className="text-gray-400">{describeEffects(factsOfItem(n)?.effects ?? {}) || (factsOfItem(n)?.text ?? "").slice(0, 80)}{factsOfItem(n) && itemNote(factsOfItem(n)!, true) ? ` · ${itemNote(factsOfItem(n)!, true)}` : ""}</span></span>
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => removeCustom(c, n)}>Remove</Button>
          </div>
        ))}
        {fits.filter((n) => !(c.custom ?? []).includes(factsOfItem(n)!.name)).map((n) => (
          <div key={n} className="flex items-center justify-between gap-2">
            <span>{n} <span className="text-gray-400">{factsOfItem(n)!.droid}, {factsOfItem(n)!.rarity.toLowerCase()}</span></span>
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`customize-${n}`} onClick={() => customize(c, n)}>Fit</Button>
          </div>
        ))}
        {!fits.length && <p className="text-gray-400">No droid customizations carried.</p>}
        {DROID_MOTOR_COST[next] && (
          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`motor-${c.id}`} onClick={() => upgradeMotor(c)}>
            Upgrade the motor to {next} slots ({money(DROID_MOTOR_COST[next] * size)})
          </Button>
        )}
      </div>
    );
  };
  const shipWhere = (id: string): string => {
    if (!scene) return "unknown";
    const there = Object.values(scene.areas).find((a) => a.ships.some((s) => s.id === id));
    if (there) return `at ${there.name}`;
    const flying = scene.moving.find((m) => m.kind === "ship" && m.id === id);
    return flying ? `in flight from ${scene.areas[flying.from]?.name ?? "somewhere"} to ${scene.areas[flying.to]?.name ?? "somewhere"}` : "out of range";
  };

  // What an item in the pack is used for (components/Play/UsePanels.tsx)
  const {
    usePanel,
  } = useItemPanels({
    character, inCombat, gearOf, party, consume, play, isOrganic, speed, healFor, saveParty, lastSavedHp, hpCap, saveCharacter, clockNow,
    takeSubstance, toolInfo, trainedWith, dead, toolRoll, ammoKit, saveCampaign, pass, rating, chargeOf, perCell, patchPlay, running, switchOff,
    switchOn, atPowerSource, wearingNow, airCapacity, supplies, world, exits, scene, here, carriedNames, hostiles, hereNow, commitDowntime, downtime,
    itemFacts, usesLeft, factsOf, perform, addictionLevel, carries, abilityCheck, cancelledCheck, die, level,
  });
  // Features that heal and have a use left can be used between fights, as they are in one (Second Wind)
  const parsedFeatures = useMemo(() => (character ? combatFeatures(character) : []), [character?.class, character?.level, character?.subclass, character?.species, character?.feats, character?.fighterManeuvers, character?.abilityScores]);
  // (2026-12-28: and every described feature with uses, its use spent and its text shown, the player applying what it does; the ones the fight plays, an
  // Action Surge, a rage, are for a fight)
  const outsideFeatures = character && !inCombat && !dead
    ? parsedFeatures.filter((f) => ((f.heal && f.heal.target === "self") || (f.uses && f.activation !== "passive" && !f.automated)) && (!f.uses || (play.featureUses?.[f.pool] ?? 0) < f.uses.max))
    : [];
  const useOutside = (f: ReturnType<typeof combatFeatures>[number]) => {
    if (character && !f.heal) {
      saveCharacter({ playState: { ...play, featureUses: { ...(play.featureUses ?? {}), [f.pool]: (play.featureUses?.[f.pool] ?? 0) + 1 } } });
      return void toast.info(`${f.name}${f.uses ? ` (${f.uses.max - (play.featureUses?.[f.pool] ?? 0) - 1} left)` : ""}`, { description: f.text.replace(/[*_]/g, "").slice(0, 600), duration: 20000 });
    }
    if (!character || !f.heal || character.currentHp >= hpCap()) return;
    const amount = Math.max(1, (f.heal.amount.dice ? rollDamage(f.heal.amount.dice, false) : 0) + f.heal.amount.flat);
    lastSavedHp.current = Math.min(hpCap(), character.currentHp + amount);
    saveCharacter({
      currentHp: lastSavedHp.current,
      playState: { ...play, featureUses: { ...(play.featureUses ?? {}), [f.pool]: (play.featureUses?.[f.pool] ?? 0) + 1 } },
    });
    toast.success(`${f.name}: ${amount} hit points regained.`);
  };
  const restButtons = character && (
    <div className="flex flex-wrap gap-2" data-testid="play-rest">
      <div className="flex w-full flex-wrap items-center gap-1 text-xs" data-testid="supplies">
        <span className="text-gray-300">
          Food and water: {supplies.hungry ? `${supplies.hungry} day${supplies.hungry > 1 ? "s" : ""} without food, ` : ""}{supplies.water} pints carried
          {" "}({((character.equipment ?? []) as string[]).filter((n) => !!foodOf({ name: n, description: factsOf(n)?.description })).length} days' rations)
        </span>
        <label className="flex items-center gap-1">
          Lifestyle in settlements:
          <select className="h-6 rounded bg-gray-700 px-1" value={supplies.lifestyle ?? "Modest"} onChange={(e) => patchPlay({ supplies: { ...supplies, lifestyle: e.target.value } })} data-testid="lifestyle">
            {GEAR.lifestyle.map((l) => <option key={l.name} value={l.name}>{l.name} ({l.cost} cr/day)</option>)}
          </select>
        </label>
      </div>
      <Button size="sm" variant="outline" onClick={shortRest} disabled={inCombat || dead || hostiles.length > 0}>
        Short rest
      </Button>
      <Button size="sm" variant="outline" onClick={rest} disabled={inCombat || dead || hostiles.length > 0}>
        Long rest
      </Button>
      <Button size="sm" variant="outline" onClick={() => waitFor(60, "Waited an hour")} disabled={inCombat || dead || hostiles.length > 0}>
        Wait 1 h
      </Button>
      <Button size="sm" variant="outline" onClick={() => waitFor(until(18), "Waited until evening")} disabled={inCombat || dead || hostiles.length > 0}>
        Until evening
      </Button>
      <Button size="sm" variant="outline" onClick={() => waitFor(until(7), "Waited until morning")} disabled={inCombat || dead || hostiles.length > 0}>
        Until morning
      </Button>
      {workableTools.length > 0 && (
        <label className="flex w-full items-center gap-1 text-xs" data-testid="rest-tool">
          Tool work at the next rest:
          <select className="h-7 flex-1 rounded bg-gray-700 px-1" value={restTool} onChange={(e) => setRestTool(e.target.value)}>
            <option value="">none</option>
            {workableTools.map((n) => (
              <option key={n} value={n}>{n}: {toolInfo(n)?.feature?.name}</option>
            ))}
          </select>
        </label>
      )}
      {outsideFeatures.map((f) => (
        <Button key={f.key} size="sm" variant="outline" onClick={() => useOutside(f)} disabled={!!f.heal && character.currentHp >= hpCap()} data-testid={`feature-${f.name}`}>
          {f.name}{f.uses ? ` (${f.uses.max - (play.featureUses?.[f.pool] ?? 0)} left)` : ""}
        </Button>
      ))}
      {healingPowers.map((power) => (
        <Button
          key={power.name}
          size="sm"
          variant="outline"
          onClick={() => castHealing(power)}
          disabled={inCombat || dead || character.currentHp >= hpCap() || character.currentForcePoints < powerCost(power)}
        >
          {power.name} ({powerCost(power)} pts)
        </Button>
      ))}
      {!inCombat && !dead && knownPowers.length > healingPowers.length && (
        <label className="flex w-full items-center gap-1 text-xs" data-testid="cast-outside">
          Cast:
          <select className="h-8 min-w-0 flex-1 rounded bg-gray-700 px-1" value={outsidePower} onChange={(e) => setOutsidePower(e.target.value)}>
            <option value="">a power</option>
            {knownPowers.filter((p) => !healingPowers.includes(p)).map((p) => <option key={p.name} value={p.name}>{p.name} ({powerCost(p)} pts)</option>)}
          </select>
          <Button size="sm" variant="outline" disabled={!outsidePower} onClick={() => { const p = knownPowers.find((x) => x.name === outsidePower); if (p) castOutside(p); }}>Cast</Button>
        </label>
      )}
    </div>
  );

  const hudHere = () => (
    <div className={hudTab === "here" ? "" : "hidden"} data-testid="hud-here">
    {aboardShip && world && (
      <div className="mb-4 space-y-2 rounded border border-sky-500/60 p-2 text-xs" data-testid="helm">
        <h3 className="font-semibold text-sky-300">Aboard {aboardShip.name}</h3>
        <p className="text-gray-300">
          {aboardShip.size} {aboardShip.role.toLowerCase()}, fuel {aboardShip.fuel}/{fuelCap(aboardShip)}
          {aboardShip.hyperdriveClass ? `, hyperdrive class ${aboardShip.hyperdriveClass}` : ", no hyperdrive"}; {world.areas[aboardShip.areaId]?.kind === "settlement" ? "landed at" : "in the space of"} {world.areas[aboardShip.areaId]?.name}.
        </p>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" className="h-6 px-2" onClick={() => setHelmOpen((open) => !open)} data-testid="helm-open">
            {helmOpen ? "Leave the helm" : "Take the helm"}
          </Button>
          <Button size="sm" variant="outline" className="h-6 px-2" onClick={disembarkNow} disabled={inCombat || dead} data-testid="disembark">
            Disembark
          </Button>
        </div>
        {crewPanel(aboardShip)}
        {shipRows.length > 0 && (
          <ShipSystems
            ship={aboardShip}
            sheet={shipSheet(aboardShip, shipRows, proficiency)}
            parts={shipParts}
            workers={[{ id: "self", name: character.name }, ...party.filter((c) => c.kind !== "beast" && c.hp > 0).map((c) => ({ id: c.id, name: c.name }))]}
            hasKit={!!mechanicsKit()}
            atPort={hasPort(world, aboardShip.areaId)}
            credits={character.credits ?? 0}
            disabled={inCombat || dead}
            minutesNow={clockMinutes}
            shipRows={shipRows}
            onCrewInstall={(part, workers, weapon, hands) => crewInstall(aboardShip, part, workers, weapon, hands)}
            onCrewTier={(workers, hands) => crewTier(aboardShip, workers, hands)}
            onRemove={(m, i) => removeShipMod(aboardShip, m, i)}
          />
        )}
        {world.areas[aboardShip.areaId]?.kind === "settlement" && hangarsOf(world, aboardShip.areaId).length > 0 && (
          <div className="space-y-1" data-testid="hangars">
            <p className="font-semibold">{aboardShip.hangar ? "Put down in" : "Choose a hangar to put down in"}</p>
            {hangarsOf(world, aboardShip.areaId).map((h) => {
              const gate = hangarOpen(world, h, standing);
              const here = aboardShip.hangar === h.buildingId;
              return (
                <div key={h.buildingId} className="flex items-center justify-between gap-2">
                  <span>{h.name} <span className="text-gray-400">{gate.open ? h.note : gate.reason}</span></span>
                  <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || !gate.open || here} onClick={() => chooseHangar(aboardShip, h)} data-testid={`hangar-${h.kind}`}>
                    {here ? "Here" : gate.open ? (aboardShip.hangar ? "Move (10 min)" : "Put down") : "By invitation"}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
        {helmOpen && (
          <div className="space-y-1" data-testid="helm-courses">
            {isLowFuel(aboardShip) && (
              <div className="flex items-center justify-between gap-2 rounded bg-amber-900/40 px-2 py-1" data-testid="low-fuel">
                <span><b>LOW FUEL</b>: the ship limps at {LIMP_FACTOR} times the time and burns nothing (house rule). Call a tanker to fill it.</span>
                <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || exploring} onClick={() => callTanker(aboardShip)} data-testid="call-tanker">Call a tanker</Button>
              </div>
            )}
            {!shipLands(aboardShip.size) && <p className="text-gray-400" data-testid="helm-orbit-only">A {aboardShip.size} ship is too big to put down on a world: it stays in orbit (house rule).</p>}
            {helmExits(world, aboardShip.areaId, aboardShip.size).map((exit, i) => {
              const short = (!isLowFuel(aboardShip) && (exit.fuel ?? 0) > aboardShip.fuel) || (exit.jump && !aboardShip.hyperdriveClass) || !!shipBusy(aboardShip);
              const minutes = tripMinutes(exit, Number(aboardShip.hyperdriveClass) || 1) * (isLowFuel(aboardShip) ? LIMP_FACTOR : 1);
              return (
                <div key={`${exit.to}-${i}`} className="flex items-center justify-between gap-2">
                  <span>
                    {exit.label} {world.areas[exit.to]?.name}
                    <span className="text-gray-400"> ({exit.jump ? "jump, " : ""}fuel {exit.fuel ?? 0}, {rideText(minutes)})</span>
                  </span>
                  <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || exploring || !!short} onClick={() => flyShip(exit)} data-testid={`helm-go-${exit.to}`}>
                    {exit.via === "leave" ? "Take off" : exit.jump ? "Jump" : "Fly"}
                  </Button>
                </div>
              );
            })}
            {helmExits(world, aboardShip.areaId, aboardShip.size).length === 0 && <p className="text-gray-400">No course leads from here.</p>}
          </div>
        )}
      </div>
    )}
    {world && heistOf && (
      <HeistPanel
        heist={heistOf}
        minute={clockMinutes}
        here={here?.id === heistOf.areaId}
        law={lawAt(world, heistOf.areaId)}
        credits={character.credits ?? 0}
        disabled={inCombat || dead}
        onCheck={async (how, abilities, trained, what) => {
          const ok = await abilityCheck(what, heistDC(heistOf.stage, lawAt(world, heistOf.areaId)), abilities, trained);
          if (cancelledCheck.current) return;
          runHeist(how, ok);
        }}
        onBribe={(cost) => runHeist("bribe", true, cost)}
        onAbandon={abandonHeist}
        kitTrained={!!lockKit() && trainedWith(lockKit()!)}
        skilled={skilled}
      />
    )}

    {world && here ? (
      <div className="mb-4 space-y-2" data-testid="play-location">
        <h3 className="font-semibold">Location</h3>
        <ClockLine after={`${eraOf(world).name} · ${lawText(lawAt(world, here.id))}`} />
        <p className="text-xs text-gray-400" data-testid="play-trail">
          {trailOf(world, here.id).slice(2, -1).map((a) => a.name).join(" \u203a ")}
        </p>
        <p data-testid="play-here">
          <span className="font-semibold">{here.name}</span>{" "}
          <span className="text-sm text-gray-400">
            ({world ? kindLabel(world, here) : here.kind}{here.kind !== "room" && here.type !== here.kind ? `, ${here.type}` : ""})
          </span>
        </p>
        {here.description && <p className="text-sm text-gray-400">{here.description}</p>}
        {exposures.length > 0 && (
          <div className="space-y-0.5 text-xs" data-testid="play-hazards">
            {exposures.map((e) => (
              <p key={e.hazard} className={e.safe ? "text-emerald-300" : "text-amber-300"} data-testid={`hazard-${e.hazard}`}>
                {e.why}: {e.safe ? `kept off by ${e.by}${e.breathing ? ` (${protections().air} minutes of air)` : ""}` : HAZARD_HOUR[e.hazard].text}
              </p>
            ))}
          </div>
        )}

        {(hereNow ?? here).occupants.length + (hereNow ?? here).ships.length > 0 && (
          <ul className="text-sm space-y-1" data-testid="play-occupants">
            {(hereNow ?? here).occupants.map((o) => (
              <li key={o.id} className={o.disposition === "hostile" ? "text-red-400" : o.disposition === "friendly" ? "text-green-300" : ""}>
                {/* a name picks them out as a tap on the map does (2026-10-26: in a crowded room someone walking past took the tap) */}
                <button type="button" className="min-h-8 underline decoration-dotted underline-offset-2" onClick={() => setPicked({ kind: "occupant", id: o.id })} data-testid={`pick-${o.id}`}>
                  {o.count > 1 ? `${o.count} x ` : ""}{o.name}
                </button>
                <span className="text-gray-400">
                  {" "}{[o.species, o.role, o.disposition, o.cr && `CR ${o.cr}`].filter(Boolean).join(", ")}
                </span>
              </li>
            ))}
            {(hereNow ?? here).ships.map((ship) => (
              <li key={ship.id} data-testid="play-ship">
                {ship.name} <span className="text-gray-400">{ship.size} {ship.role.toLowerCase()}, {ship.status}, {ship.owner}</span>
                {shipButton(ship)}
              </li>
            ))}
          </ul>
        )}
        {hostiles.length > 0 && (
          <div className="space-y-1 rounded bg-red-950/40 p-2 text-sm" data-testid="play-watch">
            <p>
              <span className="font-semibold text-red-300">
                Watch: {allowed ? "letting you pass" : ALERT_LEVELS[alert]}
              </span>{" "}
              <span className="text-gray-300">{allowed ? "They let you through, and watch what you do." : (playMode === "shooter" ? WATCH_NOTE_SHOOTER : WATCH_NOTE)[alert]}</span>
            </p>
            {watchButtons}
            <p className="text-xs text-gray-400">House rule: how enemies notice you is not in the books.</p>
          </div>
        )}
        {(vehicles.length > 0 || inBuildingsHere.length > 0) && (
          <div className="space-y-1 text-sm" data-testid="play-vehicles">
            <h3 className="font-semibold">Speeders</h3>
            {vehicles.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center gap-2">
                <span>
                  {v.name} <span className="text-gray-400">{v.mph} mph, seats {v.seats}, {v.status === "wrecked" ? "wrecked" : v.areaId === berthOf(world, here.id) ? "parked here" : `parked at ${world.areas[v.areaId]?.name ?? "a settlement"}`}</span>
                </span>
                {v.status === "wrecked" && v.areaId === berthOf(world, here.id) && (
                  <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => mendVehicle(null, v)}>Mend (mechanic's kit, DC 15)</Button>
                )}
              </div>
            ))}
            {inBuildingsHere.map(({ building, vehicle }) => (
              <div key={vehicle.id} className="flex flex-wrap items-center gap-2" data-testid="building-vehicle">
                <span>
                  {vehicle.name} <span className="text-gray-400">{vehicle.mph} mph, {vehicle.status}, at {building.name}</span>
                </span>
                {vehicle.status === "wrecked" ? (
                  <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || hostiles.length > 0} onClick={() => mendVehicle(building, vehicle)}>Mend (mechanic's kit, DC 15)</Button>
                ) : (
                  <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || hostiles.length > 0} onClick={() => (vehicle.civil ? stealVehicle : takeVehicle)(building, vehicle)}>{vehicle.civil ? "Steal it (hotwire)" : "Take it"}</Button>
                )}
              </div>
            ))}
          </div>
        )}
        {(hereNow ?? here).occupants.some((o) => o.disposition !== "hostile" && o.hitPoints) && instrumentsCarried.length > 0 && !hostiles.length && (
          <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="play-perform">
            {instrumentsCarried.map((n) => (
              <Button key={n} size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => perform(n)}>
                Play the {n.toLowerCase()} for the room
              </Button>
            ))}
          </div>
        )}
        {setsCarried.length > 0 && /bar|cantina|booth|common|back room|casino|lounge/i.test(here.name) && !hostiles.length && gamblePanel("house", here.name, 0, true)}
        {here.loot.filter((c) => !c.hidden && c.node).map((cache) => {
          const node = nodeAt(cache.node!, useClock.getState().minutes);
          const family = FAMILIES[node.family];
          return (
            <div key={cache.id} className="text-sm flex flex-wrap items-center gap-2" data-testid="play-node">
              <span>
                {cache.name} <span className="text-gray-400">({RARITY_TIERS[node.tier]} {family.label.toLowerCase()}, {node.charges} of {node.max} harvests)</span>
              </span>
              <Button size="sm" variant="outline" onClick={() => harvest(cache)} disabled={inCombat || dead || lootWatched || node.charges <= 0}>
                {family.verb[0].toUpperCase()}{family.verb.slice(1)} (DC {harvestDc(node.tier)})
              </Button>
            </div>
          );
        })}
        {here.loot.filter((c) => !c.hidden && !c.node).map((cache) => (
          <div key={cache.id} className="text-sm flex flex-wrap items-center gap-2" data-testid="play-loot">
            <span>
              {cache.name}
              {cache.looted && <span className="text-gray-400"> (empty)</span>}
            </span>
            {!cache.looted && (
              <Button size="sm" variant="outline" onClick={() => takeLoot(cache)} disabled={inCombat || dead || lootWatched}>
                {cache.locked ? `Open (DC ${cache.locked})` : "Take"}
              </Button>
            )}
          </div>
        ))}

        <div className="flex flex-col gap-1" data-testid="play-exits">
          {exits.filter((exit) => !exit.hidden).map((exit) => {
            // Enemies who have stopped the party bar every way but the way back
            const rides = exit.locked ? [] : ridesFor(exit);
            return (
              <div key={`${exit.via}-${exit.to}-${exit.label}`} className="flex flex-col gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-auto whitespace-normal justify-start text-left"
                  disabled={inCombat || dead || exploring}
                  onClick={() => leaveBy(exit)}
                >
                  {exit.locked ? `Unlock (DC ${exit.locked}): ` : ""}{exit.label}{exit.via === "path" ? " to" : ""} {world.areas[exit.to].name}
                  {[travelText(exit), tripNote(exit)].filter(Boolean).length > 0 && (
                    <span className="text-gray-400 ml-1">({[travelText(exit), tripNote(exit)].filter(Boolean).join(", ")})</span>
                  )}
                </Button>
                {rides.length > 1 && (
                  <div className="flex flex-wrap gap-1 pl-2" data-testid="rides">
                    {rides.map((ride) => (
                      <Button
                        key={ride.id}
                        size="sm"
                        variant="outline"
                        className="h-6 px-2 text-xs"
                        disabled={inCombat || dead || exploring || !!ride.blocked || (ride.fare > (character.credits ?? 0))}
                        title={ride.blocked}
                        onClick={() => leaveBy(exit, ride)}
                        data-testid={`ride-${ride.id}`}
                      >
                        {ride.label}: {rideText(ride.minutes)}{ride.fare ? `, ${ride.fare} cr` : ""}{ride.blocked ? ` (${ride.blocked})` : ""}
                      </Button>
                    ))}
                  </div>
                )}
                {exit.locked && (
                  <div className="flex flex-wrap gap-1 pl-2" data-testid="force-door">
                    <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={inCombat || dead} onClick={() => forceDoor(exit, "strength")}>Force it (Strength DC {exit.locked + 5})</Button>
                    {carriesAny((n) => gearOf(n)?.kind === "ram") && <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={inCombat || dead} onClick={() => forceDoor(exit, "ram")}>Ram it (+4)</Button>}
                    {carriesAny((n) => gearOf(n)?.kind === "cutter") && <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={inCombat || dead} onClick={() => forceDoor(exit, "cutter")}>Cut it ({10 * Math.ceil(exit.locked / 5)} min)</Button>}
                    {carriesAny((n) => gearOf(n)?.kind === "explosive") && <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={inCombat || dead} onClick={() => forceDoor(exit, "blast")}>Blow it</Button>}
                  </div>
                )}
              </div>
            );
          })}
          {hostiles.length > 0 && !allowed && <p className="text-xs text-red-400">Watching you: {playMode === "shooter" ? "keep out of their sight (the eye over the crosshair shows how near they are to seeing you)." : alert >= ALERT.questioning ? "they can see you; slipping past takes a Stealth check." : "a Stealth check to slip past."}</p>}
          {!!world && !!here && blockadeAt(world, settlementOf(world, here.id), clockMinutes) && <p className="text-xs text-red-400" data-testid="blockade">Blockade: the officers hold the ways out of the settlement and its vehicles until the search is called off.</p>}
          <label className="flex items-center gap-2 text-sm" data-testid="play-sneak">
            <input type="checkbox" checked={sneaking} onChange={(e) => setSneaking(e.target.checked)} />
            {playMode === "shooter" ? "Move quietly (or crouch: C): the eye shows who is noticing you" : "Move quietly (Stealth against whoever is watching)"}
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          {/* (the shooter searches by looking: what is hidden is found by walking near it, the notice loop) */}
          {playMode !== "shooter" && (
            <Button size="sm" variant="outline" onClick={search} disabled={inCombat || dead || hostiles.length > 0}>
              Search
            </Button>
          )}
          {pursuit?.here && pursuit.phase === "searching" && playMode !== "shooter" && (
            <Button size="sm" variant="destructive" onClick={lieLowNow} disabled={inCombat || dead} data-testid="lie-low">
              Lie low (Stealth)
            </Button>
          )}
          {/* (the shooter lies low by doing it: out of the squads' sight until the search ends) */}
          {pursuit?.here && pursuit.phase === "searching" && playMode === "shooter" && (
            <p className="w-full text-xs text-red-300" data-testid="lie-low">Searching for you for {pursuit.minutes} more minutes: keep out of the squads' sight until then, or find someone to hide you.</p>
          )}
          {pursuit?.here && pursuit.phase === "searching" && shelterOwnerHere && hideouts.map((exit) => (
            <Button key={`shelter-${exit.to}`} size="sm" variant="outline" disabled={inCombat || dead} onClick={() => askShelter(exit)} data-testid="ask-shelter">
              Ask {shelterOwnerHere.name} to open the {world.areas[exit.to].name}{skillGate("persuasion", "charisma", shelterDC())}
            </Button>
          ))}
          {callsHere.map((r) => (
            <div key={`call-${r.who}`} className="flex w-full flex-wrap items-center gap-1 text-xs text-red-300" data-testid="call-to-security">
              <span>{r.who} is calling security on the comm.</span>
              <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => talkDown(r.who)} data-testid="talk-down">Talk them down{playMode === "shooter" ? skillGate("intimidation", "charisma", talkDownDC(r.who)) : " (Intimidate)"}</Button>
              <Button size="sm" variant="destructive" className="h-6 px-2" disabled={inCombat || dead} onClick={() => silence(r.who)} data-testid="silence">Silence them</Button>
            </div>
          ))}
          {witnessesHere.map((o) => (
            <div key={`witness-${o.id}`} className="flex w-full flex-wrap items-center gap-1 text-xs text-red-300" data-testid="witness-on-the-way">
              <span>{o.name} is on the way to the garrison to report you (house rule: stopped before they get there, the law never hears).</span>
              <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => stopWitness(o.name, o.id, false)} data-testid="witness-talk-down">Talk them down{playMode === "shooter" ? skillGate("intimidation", "charisma", talkDownDC(o.name)) : " (Intimidate)"}</Button>
              <Button size="sm" variant="destructive" className="h-6 px-2" disabled={inCombat || dead} onClick={() => stopWitness(o.name, o.id, true)} data-testid="witness-silence">Silence them</Button>
            </div>
          ))}
          {childrenOf(world, here.id).length === 0 && ["system", "planet", "settlement", "building"].includes(here.kind) && (
            <Button size="sm" variant="outline" onClick={() => explore()} disabled={exploring || inCombat || dead}>
              {exploring ? "Exploring..." : "Explore"}
            </Button>
          )}
        </div>
        {restButtons}

        {ships.length > 0 && (
          <div className="text-sm space-y-1" data-testid="play-ships">
            <h3 className="font-semibold">Your ships</h3>
            {ships.map((ship) => (
              <div key={ship.id} className="flex flex-wrap items-center gap-2">
                <span>
                  {ship.name}{" "}
                  <span className="text-gray-400">
                    {ship.size} {ship.role.toLowerCase()}, fuel {ship.fuel}/{fuelCap(ship)}
                    {ship.hyperdriveClass ? `, hyperdrive class ${ship.hyperdriveClass}` : ", no hyperdrive"}
                    {ship.areaId === here.id ? ", here" : `, at ${world.areas[ship.areaId]?.name ?? "an unknown berth"}`}
                  </span>
                </span>
                {(() => {
                  // A damaged ship is refitted at a port: the hull dice missing, by the size's cost and time
                  if (ship.areaId !== here.id || !hasPort(world, here.id) || ship.hull === undefined || !shipRows.length) return null;
                  const sheet = shipSheet(ship, shipRows);
                  const plan = refitPlan(sheet, ship.hull);
                  if (!plan) return null;
                  return (
                    <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || (character.credits ?? 0) < plan.cost} data-testid="ship-refit" onClick={() => {
                      saveCharacter({ credits: character.credits - plan.cost });
                      saveCampaign({ starships: ships.map((s) => (s.id === ship.id ? { ...s, hull: undefined } : s)), ...pass(plan.hours * 60) });
                      toast.success(`${ship.name} is refitted: ${plan.dice} hull dice for ${plan.cost.toLocaleString()} credits and ${plan.hours >= 24 ? `${Math.round(plan.hours / 24)} days` : `${plan.hours} hours`}.`);
                    }}>
                      Refit ({plan.cost.toLocaleString()} cr)
                    </Button>
                  );
                })()}
                {ship.areaId === here.id && hasPort(world, here.id) && !sellsFuelAt(world, here.id) && ship.fuel < fuelCap(ship) && (
                  <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => refuel(ship)}>
                    Refuel ({getStarshipSize(ship.size)?.fuelCost} cr a unit)
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    ) : (
    <div className="mb-4" data-testid="play-no-world">
      <h3 className="font-semibold mb-2">Location</h3>
      <p>{currentLocation?.name || campaign.currentLocation || "Unknown"}</p>
      <p className="text-sm text-gray-400 mt-1">
        This campaign has no world yet, so there is nowhere to travel, nobody to meet and nothing to find.
        Generating one adds star systems, planets, settlements and rooms with people, enemies, ships and loot, and quests to follow.
      </p>
      <Button size="sm" className="mt-2" onClick={generateWorld} disabled={exploring || inCombat || dead}>
        {exploring ? "Generating..." : "Generate a world"}
      </Button>
      <div className="mt-2">{restButtons}</div>
    </div>
    )}
    </div>
  );
  const hudParty = () => (
    <div className={hudTab === "party" ? "" : "hidden"} data-testid="hud-party">
    {(party.length > 0 || roster.some((r: any) => r.id !== character.id)) && (
      <div className="mb-4 space-y-2" data-testid="play-party">
        <h3 className="font-semibold">Companions ({party.length}/{COMPANION_LIMIT})</h3>
        {party.map((c) => (
          <div key={c.id} className="text-sm" data-testid="party-member">
            <div className="flex justify-between">
              <span>
                {c.name}{" "}
                <span className="text-xs text-gray-400">
                  {c.kind === "hireling" ? `hired, ${c.wage} cr/day` : c.kind === "droid" ? (c.bolt === "reprogrammed" ? "droid, reprogrammed" : "droid, restraining bolt") : c.kind === "beast" ? (c.mount ? "beast, mount" : "beast") : c.kind === "character" ? "your character" : "freed"}
                </span>
              </span>
              <span>{c.hp > 0 ? `${c.hp}/${c.maxHp}` : c.kind === "droid" ? "powered down" : "down"}</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-gray-700">
              <div className="h-1.5 rounded-full bg-green-600" style={{ width: `${Math.max(0, Math.min(100, (c.hp / c.maxHp) * 100))}%` }} />
            </div>
            <div className="mt-0.5 flex gap-1 text-xs text-gray-400">
              <span>AC {c.armorClass}{c.attack ? `, ${c.attack.name} ${c.attack.bonus >= 0 ? "+" : ""}${c.attack.bonus} (${c.attack.damage})` : ""}</span>
              {c.kind === "droid" && (
                <Button size="sm" variant="ghost" className="ml-auto h-5 px-1 text-xs" data-testid={`customize-open-${c.id}`} onClick={() => setCustomizing(customizing === c.id ? null : c.id)}>Customize</Button>
              )}
              <Button size="sm" variant="ghost" className={`${c.kind === "droid" ? "" : "ml-auto "}h-5 px-1 text-xs`} onClick={() => setPackOpen(packOpen === c.id ? null : c.id)} data-testid={`pack-open-${c.id}`}>Load ({carrierLoad(c).weight} lb)</Button>
              <Button size="sm" variant="ghost" className="h-5 px-1 text-xs" disabled={inCombat} onClick={() => dismiss(c)}>Dismiss</Button>
            </div>
            {customizing === c.id && droidPanel(c)}
            {packOpen === c.id && packPanel(c)}
          </div>
        ))}
        <p className="text-xs text-gray-500">{party.length ? "They fight at your side and heal on rests. Wages are paid each day (house rule)." : "No companions yet: hire someone, free a captive, mend a droid or gentle a beast."}</p>
        {!partyFull && roster.filter((r: any) => r.id !== character.id && !(r.conditions ?? []).includes("Dead") && !party.some((c) => c.name === r.name && c.kind === "character")).length > 0 && (
          <label className="flex items-center gap-1 text-xs" data-testid="recruit-character">
            Bring one of your characters:
            <select
              className="h-7 min-w-0 flex-1 rounded bg-gray-700 px-1"
              value=""
              disabled={inCombat}
              onChange={(e) => {
                const other = roster.find((r: any) => String(r.id) === e.target.value);
                if (other) recruitCharacter(other);
              }}
            >
              <option value="">choose</option>
              {roster
                .filter((r: any) => r.id !== character.id && !(r.conditions ?? []).includes("Dead") && !party.some((c) => c.name === r.name && c.kind === "character"))
                .map((r: any) => (
                  <option key={r.id} value={r.id}>{r.name} (level {r.level} {r.class})</option>
                ))}
            </select>
          </label>
        )}
      </div>
    )}
    {beasts.length > 0 && (
      <div className="mb-4 space-y-2" data-testid="play-beasts">
        <h3 className="font-semibold">Beasts ({beasts.length}/{BEAST_LIMIT})</h3>
        {beasts.map((b) => (
          <div key={b.id} className="text-sm" data-testid="beast-row">
            <div className="flex justify-between">
              <span>{b.name} <span className="text-xs text-gray-400">{[b.mount ? "mount" : "beast", riding?.id === b.id && "ridden", b.size].filter(Boolean).join(", ")}</span></span>
              <span>{b.hp > 0 ? `${b.hp}/${b.maxHp}` : "down"}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap gap-1 text-xs">
              {b.mount && (riding?.id === b.id
                ? <Button size="sm" variant="outline" className="h-5 px-1 text-xs" disabled={inCombat} onClick={dismount} data-testid={`dismount-${b.id}`}>Dismount</Button>
                : <Button size="sm" variant="outline" className="h-5 px-1 text-xs" disabled={inCombat || dead || b.hp <= 0} onClick={() => mountBeast(b)} data-testid={`mount-${b.id}`}>Mount</Button>)}
              <Button size="sm" variant="ghost" className="h-5 px-1 text-xs" onClick={() => setPackOpen(packOpen === b.id ? null : b.id)} data-testid={`pack-open-${b.id}`}>Load ({carrierLoad(b).weight}/{carrierLoad(b).capacity} lb)</Button>
              <Button size="sm" variant="ghost" className="ml-auto h-5 px-1 text-xs" disabled={inCombat} onClick={() => dismiss(b)}>Let go</Button>
            </div>
            {packOpen === b.id && packPanel(b)}
          </div>
        ))}
        <p className="text-xs text-gray-500">Beasts follow you but are not companions: they keep out of fights (house rule), can be ridden if big enough, and carry what you load onto them (the Pack tab).</p>
      </div>
    )}
    {(carts.length > 0 || folded > 0) && (
      <div className="mb-4 text-sm" data-testid="play-carts">
        <h3 className="font-semibold">Carts</h3>
        {carts.map((c) => (
          <div key={c.id} className="mb-1 rounded bg-gray-800/60 p-1">
            <span>{c.name} <span className="text-xs text-gray-400">{c.parked ? "parked" : c.mode === "push" ? "pushed" : "pulled"}</span></span>
            {cartPanel(c)}
          </div>
        ))}
        {folded > 0 && <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={inCombat || dead} onClick={unfoldCart} data-testid="cart-unfold">Set a hovercart from the pack on the map ({folded} folded)</Button>}
      </div>
    )}
    {basePanel()}

    {(play.tracked ?? []).length > 0 && (
      <div className="mb-4 text-xs" data-testid="play-tracked">
        <h3 className="text-sm font-semibold">Tracked by beacon</h3>
        {(play.tracked ?? []).map((t) => (
          <p key={t.id} className="text-gray-300">{t.name}: {shipWhere(t.id)}</p>
        ))}
      </div>
    )}
    </div>
  );
  const hudQuests = () => (
    hudTab === "quests" && (
      <div>
        <h3 className="font-semibold mb-2">Active Quests</h3>
        <div className="space-y-2" data-testid="play-quests">
          {quests.filter((q) => q.status === "active").map((quest) => (
            <div key={quest.id} className="bg-gray-700 p-2 rounded">
              <div className="font-semibold">{quest.title}</div>
              <div className="text-sm mt-1">{quest.description}</div>
              {(quest as any).warning && <div className="text-sm mt-1 text-red-300" data-testid="quest-warning">{(quest as any).warning}</div>}
              <ul className="text-sm mt-1 space-y-1">
                {(quest.objectives ?? []).map((objective, index) => (
                  <li key={index} className={objective.completed ? "text-green-300" : ""}>
                    {objective.completed ? "\u2713" : "\u25cb"} {objective.description}
                    {!objective.completed && !objective.target && (
                      <Button size="sm" variant="outline" className="ml-2 h-6 px-2" disabled={inCombat || dead} onClick={() => tickObjective(quest.id, index)}>
                        Done
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {quest.reward && (quest.reward.credits > 0 || quest.reward.experience > 0) && (
                <div className="text-xs text-gray-400 mt-1">
                  Reward: {[quest.reward.credits > 0 && `${quest.reward.credits} credits`, quest.reward.experience > 0 && `${quest.reward.experience} XP`, ...(quest.reward.items ?? [])].filter(Boolean).join(", ")}
                </div>
              )}
            </div>
          ))}
          {quests.some((q) => q.status === "completed") && (
            <p className="text-sm text-green-300">Completed: {quests.filter((q) => q.status === "completed").map((q) => q.title).join("; ")}</p>
          )}
        </div>
        <h3 className="font-semibold mt-3 mb-1">Masters</h3>
        <div className="space-y-2" data-testid="play-masters">
          {(training?.mastered ?? []).length > 0 && (
            <p className="text-sm text-green-300">Mastered: {training!.mastered!.map((m) => subjectName(m.kind)).join(", ")} (house rule: a weapon type gives +{MASTERY_ATTACK} to attack and its exotic weapons; a school of powers is open to 9th level).</p>
          )}
          {(["weapon", "power"] as TrailSlot[]).map((slot) => {
            const what = slot === "weapon" ? "a weapon type" : "a school of powers";
            const kinds: TrailSubject[] = slot === "weapon" ? WEAPON_KINDS : POWER_SCHOOLS;
            if (training?.[slot]) return null;
            const ready = trailReadiness(training, level, slot);
            if (!ready.open) return <p key={slot} className="text-sm text-gray-400" data-testid={`masters-progress-${slot}`}>A Master of {what} can be sought after {TRAIL_SYSTEMS} star systems and {TRAIL_LEVELS} levels: {Math.min(ready.systems, TRAIL_SYSTEMS)}/{TRAIL_SYSTEMS} systems and {Math.min(ready.levels, TRAIL_LEVELS)}/{TRAIL_LEVELS} levels so far. (House rule: {slot === "weapon" ? "weapons are learned from Masters, not by downtime training" : "powers of 6th level and up, of Expanded Content, of the other kind of casting or the opposite alignment are learned from Masters"}.)</p>;
            return (
              <div key={slot} className="bg-gray-700 p-2 rounded space-y-1">
                <div className="text-sm">You have travelled far enough to hear of Masters of {slot === "weapon" ? "weapons" : "powers"}. Whom will you seek?</div>
                {kinds.filter((k) => !(training?.mastered ?? []).some((m) => m.kind === k)).map((k) => (
                  <Button key={k} size="sm" variant="outline" className="mr-1 h-auto whitespace-normal px-2 py-1 text-left" disabled={seeking || inCombat || dead} onClick={() => seekMaster(k)} data-testid={`seek-master-${k}`}>
                    A Master of {subjectName(k)}: {masterTraditions(k, trainerTraits)[0]?.title}
                  </Button>
                ))}
              </div>
            );
          })}
          {(["weapon", "power"] as TrailSlot[]).map((slot) => training?.[slot] && world && hereId && (() => {
            const trail = training[slot]!;
            const hereIn = (areaId: string) => trailOf(world, hereId).some((a) => a.id === areaId);
            return (
              <div key={slot} className="space-y-2" data-testid={`masters-trail-${slot}`}>
                {trail.quests.filter((q) => q.status === "active").map((quest) => {
                  const next = quest.objectives.findIndex((o) => !o.completed);
                  const shown = quest.ordered ? quest.objectives.slice(0, next + 1) : quest.objectives;
                  return (
                    <div key={quest.id} className="bg-gray-700 p-2 rounded" data-testid={`master-quest-${slot}-${quest.id}`}>
                      <div className="font-semibold">{quest.title}</div>
                      <div className="text-sm mt-1">{quest.description}</div>
                      <ul className="text-sm mt-1 space-y-1">
                        {shown.map((objective, index) => {
                          const t = objective.target;
                          const meetable = !objective.completed && index === next && t?.kind === "serve" && hereIn(t.areaId) && !!world.areas[t.areaId]?.occupants.some((o) => o.id === t.person);
                          return (
                            <li key={index} className={objective.completed ? "text-green-300" : ""}>
                              {objective.completed ? "✓" : "○"} {objective.description}
                              {meetable && (t!.choices ?? [undefined]).map((choice) => (
                                <Button key={choice ?? "do"} size="sm" variant="outline" className="ml-2 h-6 px-2" disabled={inCombat || dead} onClick={() => serveMaster(slot, quest.id, index, choice)} data-testid={`master-serve-${slot}-${quest.id}-${index}`}>
                                  {choice ?? (index === 0 && quest.id === "trail-find" ? "Ask" : "Speak to them")}
                                </Button>
                              ))}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
                {trail.quests.filter((q) => q.status === "inactive").slice(0, 1).map((quest) => (
                  <p key={quest.id} className="text-sm text-gray-400">Next: {quest.title} (waits for level {quest.gate}).</p>
                ))}
                {trail.found && trail.master.areaId && world.areas[trail.master.areaId] && <p className="text-sm" data-testid={`masters-found-${slot}`}>Your Master of {subjectName(trail.kind)}: {trail.master.name}, {trailOf(world, trail.master.areaId).filter((a) => ["room", "building", "settlement", "planet"].includes(a.kind)).reverse().map((a) => a.name).join(", ")}.</p>}
                {trail.stage > 0 && <p className="text-sm text-green-300">Trials passed: {trail.stage} of 5{slot === "weapon" ? (trail.stage >= 2 ? `; you are proficient with ${subjectName(trail.kind)}` : "") : `; ${subjectName(trail.kind)} open to ${trail.stage + 4}th level`}.</p>}
              </div>
            );
          })())}
        </div>
        <h3 className="font-semibold mt-3 mb-1">Jobs</h3>
        <div className="space-y-2" data-testid="play-contracts">
          {!cState.active.length && <p className="text-sm text-gray-400">No jobs taken. The people of a place give them (bartenders, officers, bounty hunters, smugglers): ask them in the Trade tab.</p>}
          {cState.active.map((c) => {
            const p = world ? contractProgress(world, c) : null;
            return (
              <div key={c.id} className="bg-gray-700 p-2 rounded text-sm" data-testid="play-contract">
                <div className="font-semibold">{KIND_LABEL[c.kind]}: {c.title}</div>
                <div className="text-xs text-gray-300">For {c.giverName} at {world?.areas[c.at]?.name ?? "town"}. Pays {c.reward.toLocaleString()} cr.</div>
                <div className="text-xs mt-1">Where: {world && here ? whereabouts(world, c, here.id) : "unknown"}</div>
                <div className={`text-xs ${p?.status === "ready" ? "text-green-300" : "text-gray-300"}`}>{p?.text}</div>
                <div className="mt-1 flex gap-2">
                  {c.reveal < 3 && <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => askAbout(c)} data-testid="contract-ask">Ask around (DC {askDC(c)})</Button>}
                  <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => dropContract(c)} data-testid="contract-drop">Drop it</Button>
                </div>
              </div>
            );
          })}
        </div>
        <h3 className="font-semibold mt-3 mb-1">Standing</h3>
        <div className="text-sm space-y-0.5" data-testid="play-standing">
          {Object.entries(standing.renown).filter(([, n]) => n).length ? (
            Object.entries(standing.renown).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([faction, n]) => (
              <p key={faction} className={n > 0 ? "text-green-300" : "text-red-300"}>{faction}: renown {n > 0 ? "+" : ""}{n}</p>
            ))
          ) : (
            <p className="text-gray-400">No renown yet. Fights and quests win or lose it with the factions involved; traders take it into account.</p>
          )}
          {world && here && factionAt(world, here.id) && <p className="text-xs text-gray-400">This place is held by {factionAt(world, here.id)}.</p>}
        </div>
      </div>
    )
  );
  const hudPack = () => (
    hudTab === "pack" && (
      <div>
        <h3 className="font-semibold mb-1">Inventory</h3>
        <p className="text-sm text-yellow-300 mb-2" data-testid="inventory-credits">Credits: {(character.credits ?? 0).toLocaleString()}</p>
        {(attuned.length > 0 || Object.values(itemFacts ?? {}).length > 0) && (
          <p className="text-xs text-gray-400 mb-1" data-testid="attunement-slots">Attunement: {slotsUsed} of {slotsMax} slots used (house rule: an hour, not a rest).</p>
        )}
        {(play.augments ?? []).length > 0 && (
          <div className="text-xs text-gray-300 mb-2" data-testid="augmentations">
            <p className="font-semibold">Augmentations ({(play.augments ?? []).length}; {(play.augments ?? []).filter((a) => !a.prosthesis).length} of {augmentationLimit(level)} supported, prostheses are extra)</p>
            {(play.augments ?? []).map((a, i) => <p key={`${a.name}-${i}`}>{a.name}{itemFacts?.[a.name.toLowerCase()] ? `: ${describeEffects(itemFacts[a.name.toLowerCase()].effects) || itemFacts[a.name.toLowerCase()].text.slice(0, 120)}` : ""}</p>)}
            {sideEffectsOf((play.augments ?? []).length).map((t) => <p key={t} className="text-amber-300">Body: {t}.</p>)}
          </div>
        )}
        {(() => {
          const load = loadNow();
          return (
            <div className="mb-2 space-y-0.5 text-xs" data-testid="inventory-load">
              <p className={load.level ? "text-amber-300" : "text-gray-300"} data-testid="load-line" data-level={load.level}>
                Carrying {load.weight} lb of {load.capacity} ({load.packed} lb in containers){load.level === 3 ? ": over capacity, speed 5 ft." : load.level === 2 ? ": heavily encumbered (speed -20 ft., disadvantage on Strength, Dexterity and Constitution)" : load.level === 1 ? ": encumbered (speed -10 ft.)" : ""}. {load.notes.join("; ")}
              </p>
              <label className="flex items-center gap-1 text-gray-400">
                <input type="checkbox" checked={variantOn} onChange={(e) => patchPlay({ encumbrance: e.target.checked ? "variant" : "basic" })} data-testid="encumbrance-variant" />
                Variant: Encumbrance (the book's; off, only the capacity counts and armor's Strength requirement applies)
              </label>
              {[...party, ...beasts, ...carts.filter(cartAtHand)].length > 0 && (
                <label className="flex items-center gap-1 text-gray-300">
                  Load onto:
                  <select className="h-6 min-w-0 flex-1 rounded bg-gray-700 px-1" value={carrierOf(loadTarget) || (cartOf(loadTarget) && cartAtHand(cartOf(loadTarget)!)) ? loadTarget : ""} onChange={(e) => setLoadTarget(e.target.value)} data-testid="load-target">
                    <option value="">nobody (the buttons stay hidden)</option>
                    {carts.filter(cartAtHand).map((c) => <option key={c.id} value={c.id}>{c.name} ({cartLoad(c).weight}/{cartLoad(c).capacity} lb)</option>)}
                    {[...beasts, ...party].map((c) => <option key={c.id} value={c.id}>{c.name} ({carrierLoad(c).weight}/{carrierLoad(c).capacity} lb)</option>)}
                  </select>
                </label>
              )}
            </div>
          );
        })()}
        <div className="flex flex-wrap gap-1 mb-2" data-testid="inventory-tabs">
          {([["all", "All"], ["weapons", "Weapons"], ["armor", "Armor"], ["gear", "Gear"], ["ships", `Ships (${ships.length})`], ["speeders", `Speeders (${vehicles.length})`]] as const).map(([key, label]) => (
            <Button key={key} size="sm" variant={invTab === key ? "default" : "outline"} className="h-6 px-2 text-xs" data-testid={`inventory-tab-${key}`} onClick={() => setInvTab(key)}>
              {label}
            </Button>
          ))}
        </div>
        {invTab === "ships" && (
          <div className="space-y-1 text-sm" data-testid="inventory-ships">
            {ships.map((sh) => (
              <p key={sh.id}>
                {sh.name} <span className="text-xs text-gray-400">{sh.size} {sh.role}, hull {sh.hull ?? "undamaged"}, fuel {sh.fuel}, {world && here && sh.areaId === berthOf(world, here.id) ? "berthed here" : shipPlace(sh)}</span>
              </p>
            ))}
            {ships.length === 0 && <p className="text-gray-400">No ships acquired yet.</p>}
          </div>
        )}
        {invTab === "speeders" && (
          <div className="space-y-1 text-sm" data-testid="inventory-speeders">
            {vehicles.map((v) => (
              <p key={v.id}>
                {v.name} <span className="text-xs text-gray-400">{v.mph} mph, seats {v.seats}, {v.status === "wrecked" ? "wrecked" : world && here && v.areaId === berthOf(world, here.id) ? "parked here" : `parked at ${world?.areas[v.areaId]?.name ?? "a settlement"}`}</span>
              </p>
            ))}
            {vehicles.length === 0 && <p className="text-gray-400">No speeders acquired yet.</p>}
          </div>
        )}
        {invTab !== "ships" && invTab !== "speeders" && (() => {
          const worn = equippedNow(character);
          const counts = new Map<string, number>();
          for (const item of character.equipment ?? []) counts.set(String(item), (counts.get(String(item)) ?? 0) + 1);
          const is = (list: (string | null)[], name: string) => list.some((n) => n && n.toLowerCase() === name.toLowerCase());
          const rank = { weapon: 0, armor: 1, shield: 2, gear: 3 };
          return (
            <div className="space-y-1" data-testid="inventory-list">
              {aboardShip && holdPanel(aboardShip)}
              {hiding.length > 0 && (
                <p className="text-xs text-gray-400" data-testid="hiding-line">
                  Hiding places: {hiding.map((h) => `${h.item} (${h.lb} lb, DC ${h.dc})`).join(", ")}; {Math.max(0, Math.round(hideRoom * 10) / 10)} lb free. The law searches you at customs and checkpoints, and on landing where it is policed: what it finds of its contraband it seizes (house rule).
                </p>
              )}
              {[...counts.entries()]
                .filter(([name]) => {
                  const k = itemKind(name, character);
                  return invTab === "all" || (invTab === "weapons" ? k === "weapon" : invTab === "armor" ? k === "armor" || k === "shield" : k === "gear");
                })
                .sort(([a], [b]) => rank[itemKind(a, character)] - rank[itemKind(b, character)] || a.localeCompare(b))
                .map(([name, count]) => {
                  const kind = itemKind(name, character);
                  const enhanced = factsOfItem(name);
                  const plain = factsOf(name);
                  const modKind = !enhanced && plain ? modKindOf({ name, equipmentCategory: plain.equipmentCategory, weaponClassification: (plain as any).weaponClassification }) : undefined;
                  const fitted = play.fitted?.[name];
                  const on = kind === "weapon" ? is(worn.weapons, name) : kind === "armor" ? is([worn.body], name) : kind === "shield" ? is([worn.shield], name) : false;
                  const use = kind === "gear" ? gearOf(name) : undefined;
                  const mods = fittedMods(character, name);
                  const wantHere = wantOfItem({ name, equipmentCategory: plain?.equipmentCategory ?? "Enhanced", weaponClassification: (plain as any)?.weaponClassification, armorClassification: (plain as any)?.armorClassification }, { mods, optic: opticOf(mods.map((m) => m.name))?.zoom });
                  const left = use && "uses" in use ? usesLeft(name, use.uses) : undefined;
                  return (
                    <div key={name} data-testid={`inventory-item-${name}`}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span>
                          {name}
                          {count > 1 ? ` ×${count}` : ""}
                          {(() => {
                            const rarity = fitted?.rarity ?? enhanced?.rarity ?? (plain ? gearRarity(plain as any) : undefined);
                            return rarity ? <span className={`ml-1 text-xs ${RARITY_TONE[rarityRank(rarity)]}`} data-testid="item-rarity">{String(rarity).toLowerCase()}</span> : null;
                          })()}
                          {left !== undefined && <span className="ml-1 text-xs text-gray-400">{left} uses left</span>}
                          {hiddenNow[name] ? <span className="ml-1 text-xs text-amber-300">{hiddenNow[name]} hidden</span> : null}
                          {kind !== "gear" && <span className="ml-1 text-xs text-gray-400">{kind === "weapon" ? "weapon" : kind === "shield" ? "shield" : "armor"}{on ? ", " + (kind === "weapon" ? "in hand" : "worn") : ""}</span>}
                        </span>
                        {(carrierOf(loadTarget) || cartOf(loadTarget)) && (
                          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`load-${name}`} onClick={() => loadOnto(loadTarget, name)}>Load</Button>
                        )}
                        {kind !== "gear" && (
                          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`equip-${name}`} onClick={() => setEquipped(name, !on)}>
                            {on ? (kind === "weapon" ? "Put away" : "Take off") : kind === "weapon" ? "Wield" : "Wear"}
                          </Button>
                        )}
                        {modKind && (
                          <Button size="sm" variant={modding === name ? "default" : "outline"} className="h-6 px-2" data-testid={`modify-${name}`} onClick={() => setModding(modding === name ? null : name)}>
                            Modify
                          </Button>
                        )}
                        {((enhanced && enhanced.attune > 0) || (!enhanced && (play.fitted?.[name]?.mods?.length ?? 0) > 0)) && (
                          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`attune-${name}`} onClick={() => (isAttuned(character, name) ? unattune(name) : attune(name))}>
                            {isAttuned(character, name) ? "Break attunement" : "Attune"}
                          </Button>
                        )}
                        {enhanced?.timed && (
                          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`take-${name}`} onClick={() => takeTimed(name)}>
                            {enhanced.timed.kind === "collimator" ? "Apply" : "Use"}
                          </Button>
                        )}
                        {hiding.length > 0 && !hiding.some((h) => h.item === name) && (hiddenNow[name] ?? 0) < count && pounds(name) <= hideRoom && (
                          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`hide-${name}`} onClick={() => hide(name, true)}>Hide</Button>
                        )}
                        {(hiddenNow[name] ?? 0) > 0 && (
                          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`unhide-${name}`} onClick={() => hide(name, false)}>Take out</Button>
                        )}
                        {wantHere && (
                          <Button size="sm" variant={looking === name ? "default" : "outline"} className="h-6 px-2" data-testid={`look-${name}`} onClick={() => setLooking(looking === name ? null : name)}>Look</Button>
                        )}
                        {use && (
                          <Button size="sm" variant={using === name ? "default" : "outline"} className="h-6 px-2" data-testid={`use-${name}`} onClick={() => setUsing(using === name ? null : name)}>
                            {use.kind === "tool" ? "Tool" : use.kind === "game" ? "Game" : use.kind === "instrument" ? "Play" : "Use"}
                          </Button>
                        )}
                        <Button size="sm" variant={dropAsk === name ? "destructive" : "outline"} className="h-6 px-2" disabled={inCombat || dead} data-testid={`drop-${name}`} onClick={() => (dropAsk === name ? (setDropAsk(null), dropItem(name)) : setDropAsk(name))} onBlur={() => setDropAsk((a) => (a === name ? null : a))}>
                          {dropAsk === name ? "Drop it?" : "Drop"}
                        </Button>
                      </div>
                      {looking === name && wantHere && <ItemViewer want={wantHere} blade={partyBlade} rank={rarityRank(fitted?.rarity ?? enhanced?.rarity ?? (plain ? gearRarity(plain as any) : undefined) ?? "standard")} />}
                      {enhanced && (
                        <p className="text-xs text-gray-400" data-testid={`item-effects-${name}`}>
                          {enhanced.rarity.toLowerCase()}
                          {enhanced.attune > 0 ? (isAttuned(character, name) ? ", attuned" : ", needs attunement: no enhanced effect until then") : ""}
                          {describeEffects(enhanced.effects) ? ` · ${describeEffects(enhanced.effects)}` : ""}
                          {enhanced.timed ? ` · ${enhanced.timed.kind}, ${enhanced.timed.minutes >= 60 ? `${enhanced.timed.minutes / 60} h` : "a minute"}${describeEffects(enhanced.timed.effects) ? `: ${describeEffects(enhanced.timed.effects)}` : ""}` : ""}
                          {/* (an item the reader finds nothing in: what the game does with it, or why it has no use here: shared/logic itemNote) */}
                          {itemNote(enhanced) ? ` · ${itemNote(enhanced)}` : ""}
                        </p>
                      )}
                      {enhanced?.toolGrade && (
                        <label className="flex items-center gap-1 text-xs" data-testid={`tool-pick-${name}`}>
                          Raises {enhanced.toolGrade.to ? "to grand mastery" : `by ${enhanced.toolGrade.by} step${enhanced.toolGrade.by === 1 ? "" : "s"}`} your proficiency in:
                          <select className="h-8 min-w-0 flex-1 rounded bg-gray-700 px-1" value={play.toolPicks?.[name] ?? ""} disabled={inCombat || dead} onChange={(e) => patchPlay({ toolPicks: { ...(play.toolPicks ?? {}), [name]: e.target.value || undefined } })}>
                            <option value="">choose the tool</option>
                            {equipmentRows.filter((t) => t.category === "Tool").map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
                          </select>
                        </label>
                      )}
                      {fitted && fitted.mods.length > 0 && (
                        <p className="text-xs text-gray-400" data-testid={`fitted-${name}`}>
                          {fitted.rarity.toLowerCase()} chassis, {fitted.mods.length} modification{fitted.mods.length > 1 ? "s" : ""}: {fitted.mods.join(", ")}
                          {isAttuned(character, name) ? "" : " (needs attunement)"}{fitted.crystal ? ` · ${fitted.crystal} crystal` : ""}
                        </p>
                      )}
                      {using === name && usePanel(name)}
                      {modding === name && modPanel(name)}
                    </div>
                  );
                })}
              {counts.size === 0 && <p className="text-sm text-gray-400">Nothing carried.</p>}
            </div>
          );
        })()}
      </div>
    )
  );

  return {
    hudHere, hudParty, hudQuests, hudPack,
  };
}
