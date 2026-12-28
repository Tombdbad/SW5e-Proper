// The card of what is picked out on the map: a person, a door, a pane, a thing, a place, and what can be done with it.
import { type Incident, incidentReward, closeIncident, type Occupant, updateArea, type BasePiece, takeDown, store, unstore, storedPounds, reachable as cellReachable, FREEING, type Area, ALERT, lawAt, openCells, cellOf, factionAt, addRenown, type GearUse, hitDieOfSize, kitAlias, tierOfCr, crNumber, FAMILIES, harvestKit, RARITY_TIERS, harvestDc, HARVEST_MINUTES, harvestYield, materialsOf, MATERIALS, setAlert, COMPANION_LIMIT, reprogramDC, BEAST_LIMIT, crOf, gentleLimit, gentleDC, trailOf, hourOf, waresOf, isOpen, stockOf, bulkOf, shoveAsset, moveRoomAssets, type TradeLine, STOCK_LOCK_DC, withPresence, type World, reportCrime, shopArmed, tripShopAlarm, noteTheft, STOCK_PIECES, shelfStock, LOCKED_PIECES, cellOpen, type Ship, findPath, childrenOf, kindLabel, climbWay, PANE_SENSOR_SEEN, climbable, type Pane, setPane, watchersAt, PANE_LATCH_DC, PANE_BREAK_DC, PANE_SENSOR_DC, useKindOf, INCIDENT_WORDS, CRIME_NAMES, heatLevel, heatAt, settlementOf, disarmDC, disarmShop, dayOf, ALERT_LEVELS, type Vehicle, isWaterCraft, waterOf, isSubmersible, type Standing, type Crime, type CompanionKind, type Companion, type Customer, type Ledger, type Exit, type Ride, type PartyVehicle, type Cart, type Quest, type PartyShip } from "@shared/logic";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { modifier, WATCH_NOTE_SHOOTER, WATCH_NOTE, type CheckPlan, type CheckResult, type PlayState, type HudTab } from "@/components/Play/playState";
import { rollOnTable } from "@/lib/stores/useDice";
import { reputation, CHANGE, rightNow, genderOf, levelName, regardLevel, regardOf, kinLine, talkNotes, townTalk, CAPS, sheetFor, familyTree, generationWord, kinWord, GIFT, giftRegard } from "@shared/logic/relations";
import { USE_CLIP, PICKUP_CLIP } from "@/components/Map/interiors/limbs";
import type { TableDie } from "@/lib/sw5e/dice";
import { useClock, usePartySpot, whereNow } from "@/components/Map/LocalMap";
import { workFrom, makeOffers } from "@shared/logic/contracts";
import { powerMotion, powerCost, motionFeet } from "@/lib/sw5e/rules";
import { pitArenasIn, nextBoutDay, weekdayName, cardFor, matchState } from "@shared/logic/pitbets";
import monsterData from "@shared/data/sw5e/monsters.json";
import type { Sw5eMonster } from "@shared/data";
import { TalkPanel, PersonSheet } from "@/components/Play/TalkPanel";
import type { PlayMode } from "@shared/logic/shooter";
import type { PieceType } from "@shared/logic/bases";
import type { Mover } from "@shared/logic/traffic";
import type { ClimbGear } from "@shared/logic/roomLayout";
import type { Pursuit } from "@shared/logic/worldModel";
import type { ContractState } from "@/components/Play/playState";

export interface UsePickedCardNeeds {
  world: World | null;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  character: any;
  cState: ContractState;
  inCombat: boolean;
  dead: any;
  askCheck: (plan: CheckPlan) => Promise<CheckResult | null>;
  writeContracts: (next: Partial<ContractState>, extra?: Record<string, any>) => Promise<void>;
  fight: () => void;
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
  pieceTypeFor: (name: string) => PieceType | undefined;
  setPicked: (next: { kind: "area" | "occupant" | "ship" | "vehicle" | "companion" | "asset" | "window" | "piece" | "cart"; id: string; name?: string; } | null) => void;
  pounds: (n: string) => number;
  buildingHere: Area | undefined;
  shortRest: () => Promise<void>;
  rest: () => Promise<void>;
  waitFor: (minutes: number, what: string) => void;
  until: (hour: number) => number;
  hostiles: Occupant[];
  here: Area | null;
  unseen: (what: string) => boolean;
  carries: (pattern: RegExp) => any;
  gearOf: (name: string) => GearUse | undefined;
  toolRoll: (name: string, dc: number, what: string, ability?: string, extra?: number) => Promise<{ success: boolean; total: number; roll: number; bonus: number; cancelled?: boolean; }>;
  consume: (name: string, uses?: number) => { equipment: string[]; charges: Record<string, number>; };
  playMode: PlayMode;
  substanceFor: (ability: string) => number;
  editBase: (occupantId: string, change: (list: Occupant[]) => Occupant[], extra?: Record<string, any>) => void;
  standing: Standing;
  actOut: (clip: string) => undefined;
  slipped: (what: string, crime: Crime) => boolean;
  setWatch: (level: number, pass?: boolean) => void;
  abilityCheck: (what: string, dc: number, abilities: string[], _trained?: boolean, more?: Partial<CheckPlan>) => Promise<boolean>;
  cancelledCheck: React.MutableRefObject<boolean>;
  lockKit: () => string | undefined;
  level: number;
  newId: (prefix: string) => string;
  baseOf: (id: string) => Area | undefined;
  die: (sides: number) => number;
  play: PlayState;
  toolsCarried: string[];
  trainedWith: (name: string) => boolean;
  partyFull: boolean;
  recruit: (o: Occupant, kind: CompanionKind, how: string, extra?: Partial<Companion>, changes?: Record<string, any>, campaign?: Record<string, any>) => string | number | undefined;
  beastsFull: boolean;
  faceOf: (edge: number, first: number, second?: number) => number;
  skilled: (skill: string) => any;
  proficiency: number;
  toldCheck: (roll: number, bonus: number, dc: number) => string;
  clock: number;
  equipmentData: any[];
  today: number;
  customer: Customer;
  ledger: Ledger;
  knownPowers: any[];
  powerFacts: (name: string) => any;
  rangeFeet: (text?: string) => number | undefined;
  scene: (World & { moving: Mover[]; based: Record<string, Ship[]>; } & { party: Companion[]; beasts: any[]; riding: string | undefined; afloat: string | undefined; parked: any; starships: any; carts: { handler: string | null; id: string; name: string; pack: string[]; mode: "push" | "pull"; parked?: { areaId: string; x: number; y: number; } | null; }[]; }) | null;
  lastSavedPoints: React.MutableRefObject<number | null>;
  clockNow: () => number;
  latestWorld: () => World | undefined;
  seenDoing: (kinds: ("hostile" | "law" | "squad" | "people")[]) => string | undefined;
  traderLedger: (id: string) => { bought: Record<string, number>; sold: Record<string, number>; haggle?: "won" | "lost" | "tried"; stolen?: Record<string, number>; };
  buy: (trader: Occupant, line: TradeLine) => undefined;
  carriesAny: (test: (name: string) => boolean) => any;
  watched: boolean;
  picked: { kind: "area" | "occupant" | "ship" | "vehicle" | "companion" | "asset" | "window" | "piece" | "cart"; id: string; name?: string; } | null;
  exits: Exit[];
  OPENS: string[];
  climbGear: ClimbGear;
  view: Area | null;
  setViewId: React.Dispatch<React.SetStateAction<string | null>>;
  exploring: boolean;
  leaveBy: (exit: Exit, ride?: Ride) => Promise<void>;
  travelText: (exit: Exit) => string;
  tripNote: (exit: Exit) => string;
  explore: (areaId?: string, alsoSave?: Record<string, any>, then?: (built: World) => World) => Promise<void>;
  lawUnseen: (what: string, crime: Crime) => boolean;
  fallOutside: (feet: number, jumped: boolean) => Promise<number | null>;
  travel: (exit: Exit, chosen?: Ride, cleared?: boolean) => undefined;
  pursuit: { phase: "coming" | "searching"; minutes: number; here: boolean; pursuit: Pursuit; } | null;
  occupantPick: (id: string) => { o: Occupant | undefined; holderId: string; gate: Area | undefined; };
  allowed: boolean;
  alert: number;
  watchButtons: any;
  skillGate: (skill: string, ability: string, dc: number) => string;
  talkPlayer: { name: string; species: any; class: any; alignment: any; };
  talkScene: () => string;
  showSidebar: boolean;
  setHudTab: React.Dispatch<React.SetStateAction<HudTab>>;
  dealings: (o: Occupant, holderId: string) => JSX.Element;
  inBuildingsHere: { building: Area; vehicle: Vehicle; }[];
  vehicles: PartyVehicle[];
  stealVehicle: (building: Area, vehicle: Vehicle) => Promise<string | number | undefined>;
  takeVehicle: (building: Area, vehicle: Vehicle) => string | number | undefined;
  mendVehicle: (building: Area | null, vehicle: Vehicle) => Promise<string | number | undefined>;
  patchPlay: (changes: Record<string, any>) => Promise<void>;
  cartOf: (id: string) => Cart | undefined;
  cartPanel: (c: Cart) => JSX.Element;
  carrierOf: (id: string) => Companion | undefined;
  riding: Companion | undefined;
  dismount: () => void;
  mountBeast: (b: Companion) => string | number | undefined;
  dismiss: (c: Companion) => void;
  packPanel: (c: Companion) => JSX.Element;
  quests: Quest[];
  hereNow: Area | null;
  shipButton: (ship: Ship) => JSX.Element | null;
  ships: PartyShip[];
}

export function usePickedCard({
  world, saveCampaign, saveCharacter, character, cState, inCombat, dead, askCheck, writeContracts, fight, pass, pieceTypeFor, setPicked, pounds,
  buildingHere, shortRest, rest, waitFor, until, hostiles, here, unseen, carries, gearOf, toolRoll, consume, playMode, substanceFor, editBase,
  standing, actOut, slipped, setWatch, abilityCheck, cancelledCheck, lockKit, level, newId, baseOf, die, play, toolsCarried, trainedWith, partyFull,
  recruit, beastsFull, faceOf, skilled, proficiency, toldCheck, clock, equipmentData, today, customer, ledger, knownPowers, powerFacts, rangeFeet,
  scene, lastSavedPoints, clockNow, latestWorld, seenDoing, traderLedger, buy, carriesAny, watched, picked, exits, OPENS, climbGear, view, setViewId,
  exploring, leaveBy, travelText, tripNote, explore, lawUnseen, fallOutside, travel, pursuit, occupantPick, allowed, alert, watchButtons, skillGate,
  talkPlayer, talkScene, showSidebar, setHudTab, dealings, inBuildingsHere, vehicles, stealVehicle, takeVehicle, mendVehicle, patchPlay, cartOf,
  cartPanel, carrierOf, riding, dismount, mountBeast, dismiss, packPanel, quests, hereNow, shipButton, ships,
}: UsePickedCardNeeds) {
  // Crimes by the people of the settlement and the constables' search for them (see rollIncident in
  // shared logic): the hours that have passed are rolled for, the squads walk on, and what they do
  // is told. The party can turn a culprit in for the reward.
  const turnIn = (incident: Incident) => {
    if (!world) return;
    const reward = incidentReward(world, incident);
    saveCampaign({ galaxyMap: closeIncident(world, incident.id, "turned in", `${incident.name} was turned in by the party.`) });
    saveCharacter({ credits: (character.credits ?? 0) + reward });
    toast.success(`${incident.name} is handed over to the law: ${reward} credits.${incident.vehicle ? ` The ${incident.vehicle.name} goes back to its owner.` : ""}`);
  };
  // A bounty's target talked into giving up (taken alive: a quarter more)
  const demandSurrender = async (o: Occupant, areaId: string) => {
    const c = cState.active.find((x) => x.id === o.contract);
    if (!c || !world || inCombat || dead) return;
    const r = await askCheck({ what: `Demand ${o.name}'s surrender (Intimidation)`, dc: c.surrender ?? 15, abilities: ["charisma"], skills: ["intimidation"] });
    if (!r) return;
    if (r.success) {
      const area = world.areas[areaId];
      saveCampaign({ galaxyMap: updateArea(world, areaId, { occupants: area.occupants.filter((x) => x.id !== o.id) }).world });
      writeContracts({ active: cState.active.map((x) => (x.id === c.id ? { ...x, captured: true } : x)) });
      toast.success(`${o.name} gives up and is bound: taken alive. Report to ${c.giverName}.`);
    } else {
      toast.error(`${o.name} laughs at you, and reaches for a weapon.`);
      fight();
    }
  };
  const strikePiece = (piece: BasePiece) => {
    if (!world || inCombat || dead) return;
    const done = takeDown(world, piece.id);
    if (done.error) return toast.error(done.error);
    const back = [...(done.made!.item ? [done.made!.item] : []), ...done.made!.items];
    saveCharacter({ equipment: [...(character.equipment ?? []), ...back] });
    saveCampaign({ galaxyMap: done.world, ...pass(pieceTypeFor(piece.item ?? "")?.minutes ?? 1) });
    setPicked(null);
    toast.info(`${piece.name} taken down${back.length ? `: ${back.join(", ")} back in your pack` : ""}.`);
  };
  const storeIn = (piece: BasePiece, name: string) => {
    if (!world || inCombat || dead) return;
    const done = store(world, piece.id, [name], pounds);
    if (done.error) return toast.error(done.error);
    const equipment = [...(character.equipment ?? [])];
    equipment.splice(equipment.indexOf(name), 1);
    saveCharacter({ equipment });
    saveCampaign({ galaxyMap: done.world });
  };
  const takeOut = (piece: BasePiece, name: string) => {
    if (!world || inCombat || dead) return;
    const done = unstore(world, piece.id, [name]);
    if (done.error || !done.made?.taken.length) return;
    saveCharacter({ equipment: [...(character.equipment ?? []), ...done.made.taken] });
    saveCampaign({ galaxyMap: done.world });
  };
  // A piece's card: what it is, what is kept in it, and what the pack can put in it
  const pieceCard = (piece: BasePiece) => {
    const base = (world?.bases ?? []).find((b) => b.pieces.some((p) => p.id === piece.id));
    const counts = new Map<string, number>();
    for (const n of piece.items) counts.set(n, (counts.get(n) ?? 0) + 1);
    const room = piece.lb !== undefined ? Math.round((piece.lb - storedPounds(piece, pounds)) * 10) / 10 : undefined;
    const atHand = base && buildingHere && base.areaId === buildingHere.id;
    return (
      <div className="space-y-1 text-xs" data-testid={`piece-${piece.id}`}>
        <p className="text-sm font-semibold text-amber-200">{piece.name}{base ? <span className="text-xs text-gray-400"> at {base.name}</span> : null}</p>
        <p className="text-gray-300">{piece.role === "storage" ? `Storage: ${storedPounds(piece, pounds)} of ${piece.lb} lb kept.` : `A shelter for ${piece.beds ?? 2}: a long rest here is a sheltered one.`}</p>
        {piece.role === "storage" && [...counts.entries()].map(([n, k]) => (
          <div key={n} className="flex items-center justify-between gap-2">
            <span>{n}{k > 1 ? ` x${k}` : ""} <span className="text-gray-500">{pounds(n)} lb</span></span>
            <Button size="sm" variant="outline" className="h-5 px-1 text-xs" disabled={!atHand || inCombat || dead} onClick={() => takeOut(piece, n)} data-testid={`take-out-${n}`}>Take</Button>
          </div>
        ))}
        {piece.role === "storage" && atHand && (
          <label className="flex items-center gap-1">
            Put in:
            <select className="h-6 min-w-0 flex-1 rounded bg-gray-700 px-1" value="" disabled={inCombat || dead} onChange={(e) => e.target.value && storeIn(piece, e.target.value)} data-testid="store-item">
              <option value="">choose from your pack ({room} lb free)</option>
              {Array.from(new Set<string>((character.equipment ?? []) as string[])).filter((n) => pounds(n) <= (room ?? Infinity)).sort().map((n) => <option key={n} value={n}>{n} ({pounds(n)} lb)</option>)}
            </select>
          </label>
        )}
        {/* A shelter is where the party rests and waits (the same rests as the Here tab; a long rest by a pitched shelter is a sheltered one) */}
        {piece.role === "shelter" && atHand && (
          <div className="flex flex-wrap gap-1" data-testid="piece-rest">
            {([["Short rest", shortRest], ["Long rest", rest], ["Wait 1 h", () => waitFor(60, "Waited an hour")], ["Until evening", () => waitFor(until(18), "Waited until evening")], ["Until morning", () => waitFor(until(7), "Waited until morning")]] as [string, () => void][]).map(([label, act]) => (
              <Button key={label} size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || hostiles.length > 0} onClick={act} data-testid={`piece-${label.toLowerCase().replace(/ /g, "-")}`}>{label}</Button>
            ))}
            {hostiles.length > 0 && <p className="w-full text-gray-500">Not with enemies about.</p>}
          </div>
        )}
        {atHand && <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => strikePiece(piece)} data-testid="piece-take-down">Take it down{piece.items.length ? " (and what is in it)" : ""}</Button>}
        {!atHand && <p className="text-gray-500">Go there to use it.</p>}
      </div>
    );
  };

  // Freeing those held in bonds: the lock or the collar's circuit (Security kit, Slicer's kit),
  // or the strength to break chains (Binders: DC 20 Strength). Each try takes ten minutes.
  const freeCaptive = async (o: Occupant, how: "kit" | "break") => {
    if (!o.captive || !world) return;
    if (here && !cellReachable(world.areas[here.id], o)) return void toast.error("They are behind a locked cell door.");
    // Their guards see what is done under their noses
    if (hostiles.length > 0 && !unseen("Working at the lock")) return;
    const { restraint, dc } = o.captive;
    const spec = FREEING[restraint];
    const kit = spec.tools.find((t) => carries(new RegExp(`^${t.replace(/[^a-z]/gi, ".")}$`, "i")));
    let result: { success: boolean };
    if (how === "kit") {
      if (!kit) return toast.error(`You need a ${spec.tools[0].toLowerCase()}.`);
      const name = (character.equipment ?? []).find((n: string) => n.toLowerCase() === kit.toLowerCase())!;
      const spike = (character.equipment ?? []).find((n: string) => gearOf(n)?.kind === "spike" && (gearOf(n) as any).tool.toLowerCase() === kit.toLowerCase());
      result = await toolRoll(name, dc, spec.label, spec.ability.includes("dexterity") && modifier(character.abilityScores?.dexterity) > modifier(character.abilityScores?.intelligence) ? "dexterity" : "intelligence");
      // A spike rerolls a failed check
      if (!result.success && spike) {
        const spent = consume(spike);
        saveCharacter({ equipment: spent.equipment });
        toast.info(`${spike}: reroll.`);
        result = await toolRoll(name, dc, `${spec.label} (rerolled)`, "intelligence");
      }
    } else if (playMode === "shooter") {
      // (the shooter: a strain on the bar; shooter.ts handsKindOf)
      const r = await askCheck({ what: `Break the ${restraint === "collar" ? "collar" : "chains"}`, dc: 20, abilities: ["strength"], extra: substanceFor("strength") || 0 });
      if (!r) return;
      result = { success: r.success };
    } else {
      const [face] = await rollOnTable("Break the chains (Strength)", ["d20"]);
      const roll = face + modifier(character.abilityScores?.strength) + substanceFor("strength");
      result = { success: roll >= 20 };
      toast[result.success ? "success" : "error"](`Break the ${restraint === "collar" ? "collar" : "chains"} (Strength): ${roll} against DC 20. ${result.success ? "It gives." : "It holds."} (Binders: Breaking them requires a DC 20 Strength check.)`);
    }
    const time = pass(10);
    if (!result.success) return void saveCampaign(time);
    editBase(o.id, (list) => list.map((x) => (x.id === o.id ? { ...x, captive: undefined, role: "freed", disposition: "friendly" as const } : x)), { ...time, ...(world ? { factionInfluence: reputation(world, standing, o.id, CHANGE.freed).standing } : {}) });
    toast.success(`${o.name} is free.`);
  };
  // Those held in a cell are behind its lock (house rule, see "Cells" in shared logic): pick it, break the door down, or open the cells
  // from the guard console. A prisoner held in the cell alone walks free when it opens; the rest still have their shackles or collar.
  const openCell = async (room: Area, cell: { id: string; cell?: { dc: number; open?: boolean } }, how: "pick" | "break" | "console") => {
    if (!world) return;
    if (how !== "break") actOut(USE_CLIP);
    if (!slipped("Working at the cell", "trespass")) return;
    const dc = cell.cell?.dc ?? 15;
    let success = false;
    if (how === "break" && playMode === "shooter") {
      // (the shooter: a strain on the bar; shooter.ts handsKindOf)
      const r = await askCheck({ what: "Break the cell door", dc: dc + 5, abilities: ["strength"], extra: substanceFor("strength") || 0 });
      if (!r) return;
      success = r.success;
      if (hostiles.length) setWatch(ALERT.attacking);
    } else if (how === "break") {
      const [face] = await rollOnTable("Break the cell door (Strength)", ["d20"]);
      const roll = face + modifier(character.abilityScores?.strength) + substanceFor("strength");
      success = roll >= dc + 5;
      toast[success ? "success" : "error"](`Break the door (Strength): ${roll} against DC ${dc + 5}. ${success ? "It gives, with a crash." : "It holds."} (House rule.)`);
      if (hostiles.length) setWatch(ALERT.attacking);
    } else if (how === "console") {
      success = await abilityCheck("Open the cells from the guard console", 12 + lawAt(world, room.id), ["intelligence"], carries(/^slicer's kit$/i));
      if (cancelledCheck.current) return;
    } else {
      const kit = lockKit();
      if (!kit) return void toast.error("You need a security kit or a slicer's kit.");
      const r = await toolRoll(kit, dc, "Pick the cell's lock", kit.toLowerCase().startsWith("slicer") ? "intelligence" : "dexterity");
      if (r.cancelled) return;
      success = r.success;
    }
    const time = pass(10);
    if (!success) return void saveCampaign(time);
    let next = openCells(world, room.id, how === "console" ? undefined : cell.id);
    const stored = next.areas[room.id];
    const freed = stored.occupants.filter((x) => x.captive?.restraint === "cell" && (how === "console" || cellOf(stored, x)?.id === cell.id));
    next = updateArea(next, room.id, { occupants: stored.occupants.map((x) => (freed.includes(x) ? { ...x, captive: undefined, role: "freed", disposition: "friendly" as const } : x)) }).world;
    let influence = standing;
    for (const x of freed) influence = reputation(next, influence, x.id, CHANGE.freed).standing;
    saveCampaign({ galaxyMap: next, ...time, ...(freed.length ? { factionInfluence: influence } : {}) });
    toast.success(freed.length ? `${freed.map((x) => x.name).join(", ")} ${freed.length > 1 ? "are" : "is"} free.` : "The cell is open.");
  };
  const cellSection = (o: Occupant, room: Area, cell: { id: string; cell?: { dc: number; open?: boolean } }) => {
    const dc = cell.cell?.dc ?? 15;
    const kit = lockKit();
    const terminal = room.layout?.assets.some((a) => /guard console/i.test(a.name));
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid="cell">
        <p className="text-amber-200">
          Behind the bars of a locked cell or pen (DC {dc}).
          {hostiles.length > 0 ? " Their guards are watching: do it quietly, or deal with the guards first." : ""}
        </p>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" className="h-auto whitespace-normal text-left" disabled={!kit || inCombat || dead} onClick={() => openCell(room, cell, "pick")} data-testid="cell-pick">
            Pick the lock {kit ? `(${kit})` : "(needs a security kit or a slicer's kit)"}
          </Button>
          <Button size="sm" variant="outline" className="h-auto whitespace-normal text-left" disabled={inCombat || dead} onClick={() => openCell(room, cell, "break")} data-testid="cell-break">
            Break the door down (Strength, DC {dc + 5}; noisy)
          </Button>
          {terminal && (
            <Button size="sm" variant="outline" className="h-auto whitespace-normal text-left" disabled={inCombat || dead} onClick={() => openCell(room, cell, "console")} data-testid="cell-console">
              Open the cells from the guard console (Intelligence, DC {12 + (world ? lawAt(world, room.id) : 0)})
            </Button>
          )}
        </div>
        <p className="text-[11px] text-gray-500">House rule: the books give the DC of a lock (15) but no cells.</p>
      </div>
    );
  };

  // Freed, they can come along, or be sent home: a deed worth experience (house rule: 25 x your level)
  const sendHome = (o: Occupant) => {
    if (!world || !here) return;
    const xp = 25 * level;
    const holder = factionAt(world, here.id);
    editBase(o.id, (list) => list.flatMap((x) => (x.id !== o.id ? [x] : x.count > 1 ? [{ ...x, count: x.count - 1 }] : [])), holder ? { factionInfluence: addRenown(standing, holder, -1) } : {});
    saveCharacter({ experience: (character.experience ?? 0) + xp });
    toast.success(`${o.name} goes home, with thanks. ${xp} XP (house rule).${holder ? ` ${holder} will not like it.` : ""}`);
  };

  // Droids powered down by a fight (disabled): stabilize, mend, then a restraining bolt or reprogramming
  const unitOf = (o: Occupant) => o.wounds?.[0] ?? 0;
  // One droid of a group, as an occupant of its own
  const splitOne = (o: Occupant, list: Occupant[]): { list: Occupant[]; unit: Occupant } => {
    if (o.count <= 1) return { list, unit: o };
    const unit: Occupant = { ...o, id: newId("o"), count: 1, wounds: [o.wounds?.[0] ?? 0] };
    return { list: list.flatMap((x) => (x.id === o.id ? [{ ...x, count: x.count - 1, wounds: x.wounds?.slice(1) }, unit] : [x])), unit };
  };
  const mendDroid = async (o: Occupant, how: "battery" | "check" | "kit") => {
    if (!world) return;
    const area = baseOf(o.id);
    if (!area) return;
    const { list, unit } = splitOne(o, area.occupants);
    let hp = unit.wounds?.[0] ?? 0;
    const changes: Record<string, any> = {};
    if (how === "kit") {
      const kit = (character.equipment ?? []).find((n: string) => gearOf(n)?.kind === "repair");
      if (!kit) return toast.error("You need a repair kit.");
      const use = gearOf(kit) as Extract<GearUse, { kind: "repair" }>;
      const spent = consume(kit, use.uses);
      const amount = Math.max(1, die(hitDieOfSize(unit.size)) + (unit.saves?.constitution ?? 0) + (play.boon?.kind === "repair" ? die(play.boon.die) : 0));
      hp = Math.min(unit.hitPoints ?? 1, hp + amount);
      Object.assign(changes, { equipment: spent.equipment, playState: { ...play, charges: spent.charges } });
      toast.success(`Repair kit: ${unit.name} regains ${amount} hit points (${hp}/${unit.hitPoints}).`);
    } else if (how === "battery") {
      const battery = (character.equipment ?? []).find((n: string) => gearOf(n)?.kind === "stabilize" && (gearOf(n) as any).target === "droid");
      if (!battery) return toast.error("You need an emergency battery.");
      const use = gearOf(battery) as Extract<GearUse, { kind: "stabilize" }>;
      const spent = consume(battery, use.uses);
      hp = Math.max(1, hp);
      Object.assign(changes, { equipment: spent.equipment, playState: { ...play, charges: spent.charges } });
      toast.success(`Emergency battery: ${unit.name} is stable, with ${hp} hit point${hp === 1 ? "" : "s"}.`);
    } else {
      const check = await toolRoll(toolsCarried.find((n) => /astrotech|mechanic|tinker/i.test(kitAlias(n))) ?? "Toolkit", 10, `Stabilize ${unit.name}`, "intelligence", 0);
      if (!check.success) return void saveCampaign(pass(10));
      hp = Math.max(1, hp);
    }
    saveCampaign({ galaxyMap: updateArea(world, area.id, { occupants: list.map((x) => (x.id === unit.id ? { ...x, wounds: [hp] } : x)) }).world, ...pass(how === "kit" ? 1 : 10) });
    if (Object.keys(changes).length) saveCharacter(changes);
  };
  // Strip a powered-down droid for parts (house rule): a check with a kit, 20 minutes; the droid is gone
  const stripDroid = async (o: Occupant) => {
    if (!world) return;
    const area = baseOf(o.id);
    if (!area) return;
    const tier = tierOfCr(crNumber(o.cr));
    const family = FAMILIES.salvage;
    const kit: string | undefined = harvestKit("salvage", tier, (character.equipment ?? []) as string[]);
    if (!kit && tier > 0) return void toast.error(`It takes ${family.kitNames} to strip this ${RARITY_TIERS[tier].toLowerCase()} droid. (House rule.)`);
    const dc = harvestDc(tier) + (kit ? 0 : 5);
    const r = await toolRoll(kit ?? "bare hands", dc, `Strip ${o.name} for parts`, "intelligence");
    if (r.cancelled) return;
    const time = pass(2 * HARVEST_MINUTES);
    if (!r.success) return void saveCampaign(time);
    const gained = harvestYield(r.total, dc, !!kit && trainedWith(kit)) + 1;
    const stock = materialsOf(character);
    const material = `salvage-${tier}`;
    stock[material] = (stock[material] ?? 0) + gained;
    saveCharacter({ playState: { ...(character.playState ?? {}), materials: stock } });
    const occupants = area.occupants.flatMap((x) => (x.id !== o.id ? [x] : x.count > 1 ? [{ ...x, count: x.count - 1, wounds: x.wounds?.slice(1) }] : []));
    let dropped = false;
    const layout = area.layout && { ...area.layout, assets: area.layout.assets.filter((a) => { if (!dropped && a.kind === "npc" && a.ref === o.id) { dropped = true; return false; } return true; }) };
    saveCampaign({ galaxyMap: updateArea(world, area.id, { occupants, ...(layout ? { layout } : {}) }).world, ...time });
    toast.success(`Stripped ${o.name}: ${gained} x ${MATERIALS[material].name}.`);
  };
  // The droid comes online hostile
  const wakeHostile = (o: Occupant, why: string) => {
    if (!world) return;
    const area = baseOf(o.id);
    if (!area) return;
    const { list, unit } = splitOne(o, area.occupants);
    const next = list.map((x) => (x.id === unit.id ? { ...x, disabled: undefined, disposition: "hostile" as const, role: "guard", wounds: [Math.max(1, unitOf(unit))] } : x));
    saveCampaign({ galaxyMap: setAlert(updateArea(world, area.id, { occupants: next }).world, area.id, ALERT.attacking) });
    toast.error(why);
  };
  const boltDroid = (o: Occupant) => {
    if (!world || partyFull) return partyFull ? toast.error(`You can lead ${COMPANION_LIMIT} companions at most (house rule).`) : undefined;
    if (unitOf(o) < 1) return toast.error("It has to be stabilized first: a restraining bolt answers to a droid that is running.");
    const boltName = (character.equipment ?? []).find((n: string) => gearOf(n)?.kind === "bolt");
    if (!boltName) return toast.error("You need a restraining bolt.");
    const use = gearOf(boltName) as Extract<GearUse, { kind: "bolt" }>;
    const spent = consume(boltName);
    // The droid saves against the bolt (a hostile droid with advantage, the book says); a save overloads it
    const a = die(20);
    const roll = Math.max(a, die(20)) + (o.saves?.constitution ?? 0);
    const resisted = roll >= use.dc;
    const time = pass(1);
    if (resisted) {
      saveCharacter({ equipment: spent.equipment });
      saveCampaign(time);
      return wakeHostile(o, `${o.name} saves (${roll} against DC ${use.dc}): the bolt overloads, and its optics flare.`);
    }
    // The droid keeps the hit points it has (one of a group leaves it)
    recruit({ ...o, wounds: [unitOf(o)] }, "droid", `under a ${boltName.toLowerCase()}`, { bolt: boltName }, { equipment: spent.equipment }, time);
  };
  const reprogramDroid = async (o: Occupant) => {
    if (!world) return;
    if (partyFull) return toast.error(`You can lead ${COMPANION_LIMIT} companions at most (house rule).`);
    if (unitOf(o) < 1) return toast.error("It has to be stabilized first.");
    const kit = toolsCarried.find((n) => /^slicer's kit$/i.test(n));
    if (!kit) return toast.error("You need a slicer's kit to rewrite its routines.");
    const dc = reprogramDC(o);
    const check = await toolRoll(kit, dc, `Reprogram ${o.name}`, "intelligence");
    const time = pass(10);
    if (check.success) return recruit({ ...o, wounds: [unitOf(o)] }, "droid", "reprogrammed", { bolt: "reprogrammed" }, {}, time);
    saveCampaign(time);
    if (check.total <= dc - 5) wakeHostile(o, `The reprogramming goes badly: ${o.name} comes online, hostile.`);
  };

  // Gentling a wild creature (house rule for the DC): Wisdom (Animal Handling); rations in hand
  // give advantage; it takes an hour; a failure by 5 or more is an attack
  const gentle = async (o: Occupant) => {
    if (!world || !here || inCombat) return;
    if (beastsFull) return toast.error(`${BEAST_LIMIT} beasts follow you at most (house rule).`);
    if (crOf(o) > gentleLimit(level)) return toast.error(`${o.name} (CR ${o.cr}) is too fierce for a character of level ${level} to gentle (house rule: up to CR ${gentleLimit(level)}).`);
    const hurt = (o.wounds?.[0] ?? o.hitPoints ?? 0) < (o.hitPoints ?? 0);
    const dc = gentleDC(o, hurt);
    const food = (character.equipment ?? []).find((n: string) => /rations/i.test(n));
    const [first, second] = await rollOnTable("Gentle the beast (Animal Handling)", (food ? ["d20", "d20"] : ["d20"]) as TableDie[]);
    const roll = faceOf(food ? 1 : 0, first, second);
    const bonus = modifier(character.abilityScores?.wisdom) + (skilled("animal handling") ? proficiency : 0) + substanceFor("wisdom");
    const total = roll + bonus;
    const success = total >= dc;
    const spent = food ? consume(food) : null;
    toast[success ? "success" : "error"](`Animal Handling on ${o.name}${food ? ` (${food} in hand: advantage)` : ""}: ${toldCheck(roll, bonus, dc)}. ${success ? "It settles." : total <= dc - 5 ? "It bares its teeth." : "It shies away; try again."}`);
    const time = pass(60);
    const changes: Record<string, any> = spent ? { equipment: spent.equipment } : {};
    if (success) return recruit({ ...o, wounds: [o.wounds?.[0] ?? o.hitPoints ?? 1] }, "beast", "gentled", {}, changes, time);
    if (Object.keys(changes).length) saveCharacter(changes);
    saveCampaign({ ...time, ...(total <= dc - 5 ? { galaxyMap: setAlert(world, here.id, ALERT.attacking) } : {}) });
  };
  // How a person is right now, for the local model (shared/logic/relations.ts rightNow): hurt, or late in a cantina and drinking
  const talkNow = (hp?: number, maxHp?: number): string | undefined => {
    const building = world && here ? trailOf(world, here.id).find((a) => a.kind === "building") : undefined;
    return rightNow({ hp, maxHp, hour: hourOf(useClock.getState().minutes), place: building?.type ?? here?.type }) || undefined;
  };
  // What a person can speak of besides themselves, from the world and for the local model (server/dialogue.ts `knows`): what they sell today, the work they
  // offer, and for a companion the party's open quests. Dialogue is colour; none of it changes a price or a job.
  const talkKnows = (o: Occupant, placeId: string) => {
    if (!world || !character) return undefined;
    const wares = waresOf(o) && o.trade !== "droids" && isOpen(world, o, placeId, clock) && equipmentData.length
      ? stockOf(world, o, placeId, equipmentData as any, today, customer, ledger).filter((l) => !l.contraband).slice(0, 6).map((l) => `${l.name} (${l.price} cr)`) : [];
    const jobs = workFrom(world, o, placeId).length ? makeOffers(world, o, placeId, cState.done[o.id] ?? 0, today).slice(0, 3).map((x) => x.title) : [];
    return wares.length || jobs.length ? { wares, jobs } : undefined;
  };

  // Moving a piece of furniture with the Force, out of a fight (shared/logic "Moving things with
  // the Force"): the powers the character knows that can move it, each with Push and Pull. It
  // goes away from the character or towards them, a square at a time, stopping before walls,
  // furniture and people, and never where it would block a way in or out.
  // (a render function, not a component: the page redraws every few seconds and a component made
  // here would be a new one each time, taking the buttons away from under a finger)
  const forceMoves = (areaId: string, assetId: string) => {
    const room = world?.areas[areaId];
    const l = room?.layout;
    const asset = l?.assets.find((a) => a.id === assetId);
    if (!world || !room || !l || !asset) return null;
    const bulk = bulkOf(asset);
    const movers = knownPowers
      .map((power) => {
        const facts = powerFacts(power.name) ?? {};
        return { power, motion: powerMotion({ level: power.level, description: power.description ?? facts.description, range: power.range ?? facts.range }, level), range: rangeFeet(power.range ?? facts.range), cost: powerCost(power) };
      })
      .filter((m) => m.motion && !m.motion.rider && m.motion.objects);
    const spot = usePartySpot.getState();
    const me = { x: spot.x - l.x, y: spot.y - l.y };
    const far = Math.max(0, asset.x - me.x, me.x - (asset.x + asset.w - 1), asset.y - me.y, me.y - (asset.y + asset.h - 1));
    const points = character?.currentForcePoints ?? 0;
    const move = (m: (typeof movers)[number], feet: number, mode: "away" | "toward") => {
      // Where the people of the room stand just now: a piece stops before them
      const people = new Set<string>();
      for (const o of (scene ?? world).areas[areaId]?.occupants ?? []) {
        const keys = [...l.assets.filter((a) => a.kind === "npc" && a.ref === o.id).map((a) => a.id), `v-${o.id}`];
        for (const k of keys) {
          const at = whereNow(k) ?? l.assets.find((a) => a.id === k);
          if (at) people.add(`${at.x},${at.y}`);
        }
      }
      const from = { x: asset.x + (asset.w - 1) / 2, y: asset.y + (asset.h - 1) / 2 };
      const dir = mode === "toward" ? { x: me.x - from.x, y: me.y - from.y } : { x: from.x - me.x, y: from.y - me.y };
      const res = shoveAsset(l, asset.id, dir, Math.floor(feet / 5), {
        creatureAt: (x, y) => (people.has(`${x},${y}`) ? { id: "someone", name: "someone" } : undefined),
        soft: (x, y) => x === me.x && y === me.y,
      });
      const name = asset.name.toLowerCase();
      if (!res.squares) {
        toast.info(`The ${name} will not move that way${res.blocked ? ": it would block the way" : res.struck ? (res.struck.what === "wall" ? ": a wall is in the way" : res.struck.what === "creature" ? ": someone is in the way" : `: the ${(res.struck.name ?? "").toLowerCase()} is in the way`) : ""}.`);
        return;
      }
      if (m.cost) {
        lastSavedPoints.current = points - m.cost;
        saveCharacter({ currentForcePoints: points - m.cost });
      }
      saveCampaign({ galaxyMap: moveRoomAssets(world, room.id, { [asset.id]: { x: res.x, y: res.y } }) });
      toast.success(`${m.power.name}: the ${name} ${mode === "toward" ? "slides towards you" : "is shoved away"} ${res.squares * 5} feet${res.blocked ? " and stops before it would block the way" : res.struck ? (res.struck.what === "wall" ? " and hits the wall" : res.struck.what === "creature" ? ", stopping short of someone" : ` up against the ${(res.struck.name ?? "").toLowerCase()}`) : ""}.`);
      setPicked(null);
    };
    return (
      <div className="mt-1 space-y-1" data-testid="force-moves">
        <p className="text-xs text-gray-300">
          {bulk.fixed ? "Built in: it cannot be moved." : `A ${bulk.size.toLowerCase()} object, about ${bulk.pounds.toLocaleString()} lb (house rule: judged from its size).`}
        </p>
        {!bulk.fixed && movers.map((m) => {
          const feet = m.motion!.maxPounds !== undefined && bulk.pounds > m.motion!.maxPounds ? 0 : motionFeet(m.motion!, bulk.size, true);
          const outOfRange = m.range !== undefined && far * 5 > Math.max(5, m.range);
          const short = m.cost > points;
          const why = !feet ? "too big or heavy for it" : outOfRange ? "out of range" : short ? "not enough force points" : "";
          return (
            <div key={m.power.name} className="flex flex-wrap items-center gap-1">
              <span className="text-xs text-sky-200">{m.power.name} ({m.cost ? `${m.cost} pts` : "at will"}{feet ? `, ${feet} ft` : ""}{why ? `; ${why}` : ""}):</span>
              <Button size="sm" disabled={!!why || inCombat || dead} onClick={() => move(m, feet, "away")} data-testid="force-push">Push</Button>
              <Button size="sm" variant="outline" disabled={!!why || inCombat || dead} onClick={() => move(m, feet, "toward")} data-testid="force-pull">Pull</Button>
            </div>
          );
        })}
      </div>
    );
  };

  // The stock of a shop is on its sales floor (house rule, see "Shops by day and by night" in shared logic): what a piece shows is dealt
  // from the shopkeeper's stock for the day. Paid for, it is bought; taken, it is theft.
  const takeStock = async (roomId: string, shopId: string, keeper: Occupant, line: TradeLine, locked: boolean) => {
    if (!world || !here || !character) return;
    const now = clockNow();
    if (locked) {
      const kit = lockKit();
      const opened = await abilityCheck("Lock (case)", STOCK_LOCK_DC, ["dexterity", "intelligence"], !!kit && trainedWith(kit));
      if (cancelledCheck.current || !opened) return;
    }
    // The enemy's watchers, the law and any camera see it first
    if (!slipped(`Taking ${line.name}`, "theft")) return;
    const live = withPresence(latestWorld() ?? world, now);
    const watching = (live.areas[roomId]?.occupants ?? []).some((o) => o.id === keeper.id);
    let seen = false;
    // (in the shooter: a keeper looking the party's way just now, as the eye shows, sees it; one who is not leaves it to quick hands)
    if (watching && playMode === "shooter" && seenDoing(["people"])) seen = true;
    else if (watching) {
      const dc = 10 + (keeper.saves?.wisdom ?? 0);
      const unnoticed = await abilityCheck("Sleight of Hand (the shopkeeper's eyes)", dc, ["dexterity"], skilled("sleight of hand"));
      if (cancelledCheck.current) return;
      seen = !unnoticed;
    }
    let galaxy: World = latestWorld() ?? world;
    if (seen) {
      galaxy = reportCrime(galaxy, roomId, "theft", now, "shopkeeper");
      toast.error(`Thief! ${keeper.name} hits the panic button: the law is on its way.`);
    } else if (shopArmed(galaxy, shopId, now)) {
      galaxy = tripShopAlarm(galaxy, shopId, roomId, "theft", now);
      toast.error("The sensors on the stock ring through to the garrison.");
    } else galaxy = noteTheft(galaxy, shopId, roomId, now);
    const entry = traderLedger(keeper.id);
    actOut(PICKUP_CLIP);
    saveCharacter({ equipment: [...(character.equipment ?? []), line.name] });
    saveCampaign({
      galaxyMap: galaxy,
      availableResources: { ...ledger, traders: { ...ledger.traders, [keeper.id]: { ...entry, stolen: { ...(entry.stolen ?? {}), [line.name]: (entry.stolen?.[line.name] ?? 0) + 1 } } } },
      ...(seen ? { factionInfluence: reputation(galaxy, standing, keeper.id, -20).standing } : {}),
      ...pass(1),
    });
    toast.success(`Taken: ${line.name}.${seen ? "" : " Nobody saw (the shopkeeper counts the stock before closing)."}`);
  };
  const stockCard = (roomId: string, pieceId: string, pieceName: string) => {
    if (!world || !here || !STOCK_PIECES.test(pieceName)) return null;
    const room = world.areas[roomId];
    const shop = room && world.areas[room.parentId ?? ""];
    const keeper = room?.occupants.find((o) => o.role === "merchant" && waresOf(o) && o.trade !== "droids");
    if (!room || !shop || !keeper || !equipmentData.length) return null;
    const lines = stockOf(world, keeper, room.id, equipmentData as any, today, customer, ledger).filter((l) => l.category !== "Vehicle" && l.category !== "Mount");
    const mine = shelfStock(room, lines)[pieceId] ?? [];
    const open = isOpen(world, keeper, room.id, clock);
    const armed = shopArmed(world, shop.id, clock);
    const locked = LOCKED_PIECES.test(pieceName);
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid="shelf">
        <p className="text-gray-300">{mine.length ? "On show:" : "Nothing on it today."}</p>
        {mine.map((l) => (
          <div key={l.name} className="flex items-center gap-1">
            <span className="flex-1">{l.name} x{l.quantity} ({l.price} cr)</span>
            {open && <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || l.price > (character?.credits ?? 0)} onClick={() => buy(keeper, l)} data-testid="shelf-buy">Buy</Button>}
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => takeStock(room.id, shop.id, keeper, l, locked)} data-testid="shelf-take">Take it</Button>
          </div>
        ))}
        <p className="text-[11px] text-gray-500">
          {open ? "Open: the shopkeeper watches the floor. Taking a piece unpaid is theft: Sleight of Hand against their Perception, and seen, the law is on its way at once. Unseen, the loss is found when the stock is counted before closing." : armed ? "Shut for the night and the alarm is armed: taking anything rings through to the garrison unless the sensors are disabled at the alarm panel." : "Shut for the night."}
          {locked ? ` It is locked (DC ${STOCK_LOCK_DC}).` : ""} House rule.
        </p>
      </div>
    );
  };
  const captiveSection = (o: Occupant) => {
    const c = o.captive!;
    const spec = FREEING[c.restraint];
    const kit = spec.tools.find((t) => carriesAny((n) => n.toLowerCase() === t.toLowerCase()));
    const holding = world && here ? world.areas[here.id] : undefined;
    const cell = holding ? cellOf(holding, o) : undefined;
    if (holding && cell && !cellOpen(cell)) return cellSection(o, holding, cell);
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid="captive">
        <p className="text-amber-200">
          Held in {c.restraint === "collar" ? "a slave collar" : c.restraint === "cell" ? "a locked cell" : "shackles"} (DC {c.dc}).
          {watched ? " Their guards are watching: free them quietly, or deal with the guards first." : ""}
        </p>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" className="h-auto whitespace-normal text-left" disabled={!kit || inCombat || dead} onClick={() => freeCaptive(o, "kit")} data-testid="free-kit">
            {spec.label} {kit ? `(${kit})` : `(needs a ${spec.tools[0].toLowerCase()})`}
          </Button>
          {c.restraint === "shackles" && (
            <Button size="sm" variant="outline" disabled={inCombat || dead} onClick={() => freeCaptive(o, "break")} data-testid="free-break">
              Break the chains (Strength, DC 20)
            </Button>
          )}
        </div>
      </div>
    );
  };
  const freedSection = (o: Occupant) => (
    <div className="mt-1 space-y-1 text-xs" data-testid="freed">
      <p className="text-green-300">Free, and grateful.</p>
      <div className="flex flex-wrap gap-1">
        <Button size="sm" disabled={partyFull || inCombat || dead} onClick={() => recruit(o, "freed", "freed from bonds")} data-testid="freed-join">
          Ask them to come with you {partyFull ? `(${COMPANION_LIMIT} companions at most)` : ""}
        </Button>
        <Button size="sm" variant="outline" disabled={inCombat || dead} onClick={() => sendHome(o)} data-testid="freed-home">
          Send them home ({25 * level} XP)
        </Button>
      </div>
    </div>
  );
  const droidSection = (o: Occupant) => {
    const hp = o.wounds?.[0] ?? 0;
    const battery = carriesAny((n) => { const g = gearOf(n); return g?.kind === "stabilize" && g.target === "droid"; });
    const kit = carriesAny((n) => gearOf(n)?.kind === "repair");
    const bolt = carriesAny((n) => gearOf(n)?.kind === "bolt");
    const slicer = carriesAny((n) => /^slicer's kit$/i.test(n));
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid="disabled-droid">
        <p className="text-amber-200">
          Powered down: {hp}/{o.hitPoints} hit points{o.count > 1 ? `, ${o.count} of them` : ""}. Droids are powered down, not destroyed: stabilize it, mend it, then put a restraining bolt on it or rewrite its routines.
        </p>
        <div className="flex flex-wrap gap-1">
          {hp < 1 && (
            <Button size="sm" variant="outline" disabled={inCombat || dead || watched} onClick={() => mendDroid(o, battery ? "battery" : "check")} data-testid="droid-stabilize">
              Stabilize ({battery ? "emergency battery" : "Technology DC 10"})
            </Button>
          )}
          {hp < (o.hitPoints ?? 0) && (
            <Button size="sm" variant="outline" disabled={!kit || inCombat || dead || watched} onClick={() => mendDroid(o, "kit")} data-testid="droid-mend">
              Mend {kit ? "(repair kit)" : "(needs a repair kit)"}
            </Button>
          )}
          <Button size="sm" variant="outline" disabled={inCombat || dead || watched} onClick={() => stripDroid(o)} data-testid="droid-strip">
            Strip for parts (DC {harvestDc(tierOfCr(crNumber(o.cr)))})
          </Button>
          {hp >= 1 && (
            <>
              <Button size="sm" disabled={!bolt || partyFull || inCombat || dead || watched} onClick={() => boltDroid(o)} data-testid="droid-bolt">
                Fit a restraining bolt {bolt ? "" : "(you have none)"}
              </Button>
              <Button size="sm" variant="outline" disabled={!slicer || partyFull || inCombat || dead || watched} onClick={() => reprogramDroid(o)} data-testid="droid-reprogram">
                Reprogram (slicer's kit, DC {reprogramDC(o)})
              </Button>
            </>
          )}
        </div>
      </div>
    );
  };
  const gentleSection = (o: Occupant) => {
    const tooFierce = crOf(o) > gentleLimit(level);
    const hurt = (o.wounds?.[0] ?? o.hitPoints ?? 0) < (o.hitPoints ?? 0);
    const food = carriesAny((n) => /rations/i.test(n));
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid="gentle">
        <p className="text-gray-300">
          {tooFierce ? `Too fierce for a character of level ${level} to gentle (CR ${o.cr}).` : `Gentle it: Wisdom (Animal Handling) against DC ${gentleDC(o, hurt)}, an hour${food ? "; rations in hand give advantage" : "; rations would give advantage"}. A miss by 5 or more and it attacks. (House rule.)`}
        </p>
        {!tooFierce && (
          <Button size="sm" variant="outline" disabled={beastsFull || inCombat || dead} onClick={() => gentle(o)} data-testid="gentle-beast">
            Gentle it {beastsFull ? `(${BEAST_LIMIT} beasts at most)` : ""}
          </Button>
        )}
      </div>
    );
  };

  // A homing beacon left on someone's ship, and where that ship is now (from the map's present)
  const beacon = carriesAny((n) => gearOf(n)?.kind === "beacon") ? (character.equipment as string[]).find((n) => gearOf(n)?.kind === "beacon") : undefined;
  const plantBeacon = (ship: Ship) => {
    if (!beacon) return;
    saveCharacter({ equipment: consume(beacon).equipment, playState: { ...play, tracked: [...(play.tracked ?? []), { id: ship.id, name: ship.name }] } });
    toast.success(`A homing beacon is on ${ship.name}.`);
  };
  const pickedCard = () => {
    if (!picked || !world || !here || inCombat) return null;
    const close = (
      <Button size="sm" variant="ghost" className="h-6 px-2 float-right" onClick={() => setPicked(null)} aria-label="Close">
        {"\u2715"}
      </Button>
    );
    if (picked.kind === "area") {
      const place = world.areas[picked.id];
      if (!place) return null;
      const exit = exits.find((e) => e.to === place.id && !e.hidden);
      const way = !exit && place.id !== here.id && !trailOf(world, here.id).some((a) => a.id === place.id) ? findPath(world, here.id, place.id) : null;
      const unmapped = childrenOf(world, place.id).length === 0 && OPENS.includes(place.kind);
      return (
        <>
          {close}
          <p className="font-semibold">
            {place.name} <span className="text-sm font-normal text-gray-400">({world ? kindLabel(world, place) : place.kind}{place.type && place.type !== place.kind ? `, ${place.type}` : ""})</span>
          </p>
          {place.description && <p className="text-xs text-gray-300">{place.description}</p>}
          {trailOf(world, here.id).some((a) => a.id === place.id) && <p className="text-xs text-yellow-300">You are {place.id === here.id ? "here" : "in here"}.</p>}
          {!exit && place.parentId === here.id && place.tags.includes("form:balcony") && (() => {
            const way = climbWay(place.layout?.level ?? 1, climbGear);
            return way.how === "none" ? <p className="text-xs text-gray-400" data-testid="climb-note">Out of reach: {way.why} (house rule).</p> : null;
          })()}
          {unmapped && <p className="text-xs text-gray-400">Nobody has mapped it yet.</p>}
          {way && way.length > 2 && <p className="text-xs text-gray-400">Way there: {way.slice(1).map((id) => world.areas[id].name).join(" \u203a ")}</p>}
          <div className="mt-1 flex flex-wrap gap-2">
            {OPENS.includes(place.kind) && place.id !== view?.id && (
              <Button size="sm" variant="outline" onClick={() => { setViewId(place.id); setPicked(null); }} data-testid="map-open">
                Look inside
              </Button>
            )}
            {exit && (
              <Button size="sm" className="h-auto whitespace-normal text-left" disabled={inCombat || dead || exploring} onClick={() => leaveBy(exit)} data-testid="map-travel">
                {exit.locked ? `Unlock (DC ${exit.locked}): ` : ""}{exit.label}{exit.via === "path" ? " to" : ""} {place.name}
                {[travelText(exit), tripNote(exit)].filter(Boolean).length > 0 && ` (${[travelText(exit), tripNote(exit)].filter(Boolean).join(", ")})`}
              </Button>
            )}
            {place.id === here.id && unmapped && (
              <Button size="sm" onClick={() => explore()} disabled={exploring || inCombat || dead}>
                {exploring ? "Exploring..." : "Explore"}
              </Button>
            )}
          </div>
        </>
      );
    }
    // A window walked up to (shared/logic "Windows", house rules): looked through, and a large one climbed through, its latch
    // jimmied, its lock picked or its glass broken, its alarm sensor disabled
    if (picked.kind === "window") {
      const [roomId, assetId] = picked.id.split("|");
      const outside = picked.name === "outside";
      const room = world.areas[roomId];
      const a = room?.layout?.assets.find((x) => x.id === assetId);
      const pane = a?.pane;
      const building = room ? world.areas[room.parentId ?? ""] : undefined;
      if (!room?.layout || !a || !building) return close;
      const passive = 10 + modifier(character.abilityScores?.wisdom) + (skilled("perception") ? proficiency : 0);
      const sensor = !!pane?.alarmed && passive >= PANE_SENSOR_SEEN;
      // (from inside any window opens without a check; one above the ground floor is climbed to from the street, or out of and down,
      // only with climbing gear: shared/logic climbWay)
      const scale = (room.layout.level ?? 0) > 0 ? climbWay(room.layout.level ?? 0, climbGear, !outside) : undefined;
      const reach = climbable(pane) && scale?.how !== "none";
      const open = !!pane && (!outside || pane.latch === "open" || !!pane.broken);
      const kit = lockKit();
      const trained = !!kit && trainedWith(kit);
      const busy = inCombat || dead || exploring;
      const save = (change: Partial<Pane>, minutes = 1, extra: (w: World) => World = (w) => w) => saveCampaign({ galaxyMap: extra(setPane(world, room.id, a.id, change)), ...pass(minutes) });
      // The alarm goes up through the building, and those in the room turn on whoever came in
      const trip = () => setTimeout(() => {
        const latest = latestWorld();
        if (!latest) return;
        let next = updateArea(latest, building.id, { alarm: true }).world;
        if (watchersAt(next, room.id).length) next = setAlert(next, room.id, ALERT.attacking);
        saveCampaign({ galaxyMap: next });
        toast.error("The window's sensor trips: the alarm goes up through the building (house rule).");
      }, 80);
      const climb = async () => {
        if (outside && here.danger === 0 && !lawUnseen("Climbing in through a window", "trespass")) return;
        if (scale?.how === "hook") {
          const ok = await abilityCheck(`${outside ? "Up" : "Down"} the grappling hook's line (house rule)`, scale.dc ?? 10, ["strength"], skilled("athletics"));
          if (cancelledCheck.current) return;
          if (!ok) {
            toast.error("The hook will not hold, or you slip: a minute gone.");
            return void saveCampaign(pass(1));
          }
        }
        if (scale?.how === "jump" && (await fallOutside(scale.feet, true)) === null) return;
        setPicked(null);
        travel(outside ? { to: room.id, via: "enter", label: "Climb in through the window", travel: "", secret: true } : { to: building.id, via: "leave", label: "Climb out through the window", travel: "" });
        if (pane?.alarmed) trip();
      };
      const jimmy = async () => {
        if (here.danger === 0 && !lawUnseen("Jimmying a window", "trespass")) return;
        const ok = await abilityCheck("Jimmy the latch", PANE_LATCH_DC, ["dexterity"], skilled("sleight of hand"));
        if (cancelledCheck.current) return;
        save(ok ? { latch: "open" } : {});
        toast[ok ? "success" : "error"](ok ? "The latch slips: the window opens." : "The latch holds. A minute gone.");
      };
      const pick = async () => {
        if (here.danger === 0 && !lawUnseen("Picking a window's lock", "trespass")) return;
        const ok = await abilityCheck("Window lock", pane?.dc ?? 12, ["dexterity", "intelligence"], trained);
        if (cancelledCheck.current) return;
        save(ok ? { latch: "open" } : {});
        toast[ok ? "success" : "error"](ok ? "The lock turns: the window opens." : "The lock holds. A minute gone.");
      };
      const smash = async () => {
        const ok = await abilityCheck("Break the glass", PANE_BREAK_DC, ["strength"], skilled("athletics"));
        if (cancelledCheck.current) return;
        if (!ok) return void save({});
        // Noisy: whoever is in the room hears it, the sensor (if any) trips, and the law hears of it where it is about
        save({ broken: true }, 1, (w) => {
          let next = w;
          if (watchersAt(next, room.id).length) next = setAlert(next, room.id, ALERT.attacking);
          if (pane?.alarmed) next = updateArea(next, building.id, { alarm: true }).world;
          return here.danger === 0 ? reportCrime(next, here.id, "trespass", clockNow()) : next;
        });
        toast.warning(`The glass breaks: a way through, and everyone nearby heard it.${pane?.alarmed ? " The sensor trips: the alarm is up." : ""}`);
      };
      const disable = async () => {
        const ok = await abilityCheck("Disable the window's sensor", PANE_SENSOR_DC, ["intelligence"], trained);
        if (cancelledCheck.current) return;
        if (ok) {
          save({ alarmed: false });
          toast.success("The sensor is dead: the window can be used without tripping the alarm.");
        } else {
          setPicked(null);
          trip();
        }
      };
      const look = () => {
        const seen = [...room.occupants.map((o) => `${o.count > 1 ? `${o.count} x ` : ""}${o.name} (${o.disposition})`), ...room.ships.map((ship) => ship.name)];
        toast.info(outside ? `Through the window of ${room.name}: ${seen.join(", ") || "nobody"}. (House rule: looking in needs no check.)` : `Outside the window: the street by ${building.name}.`);
      };
      const what = !pane ? "A window." : `${{ slit: "A slit, too narrow for anyone to get through", small: "A small window, too small to climb through", large: "A window big enough to climb through", wide: "A great window, easily climbed through" }[pane.size]}${pane.broken ? ", its glass broken" : pane.latch === "open" ? ", open" : pane.latch === "latched" ? ", latched from inside" : `, locked (DC ${pane.dc ?? 12})`}.${sensor ? ` A sensor on the frame: going through it trips the alarm (seen with passive Perception ${passive}).` : ""}${climbable(pane) && scale ? (scale.how === "none" ? ` ${scale.why}.` : scale.how === "jump" ? ` Down from it only by a jump of ${scale.feet} ft.: a fall (house rule)` : ` ${outside ? "Up to it" : "Down from it"} by ${scale.by.toLowerCase()}${"dc" in scale && scale.dc ? ` (Strength (Athletics), DC ${scale.dc}: house rule)` : ""}.`) : ""}`;
      return (
        <>
          {close}
          <p className="font-semibold">{a.name}</p>
          <p className="text-xs text-gray-300">{what}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { look(); setPicked(null); }} data-testid="window-look">{outside ? "Look in" : "Look out"}</Button>
            {reach && open && <Button size="sm" disabled={busy} onClick={climb} data-testid="window-climb">{outside ? "Climb in" : "Climb out"}{pane?.alarmed ? (sensor ? " (trips the alarm)" : "") : ""}</Button>}
            {reach && outside && !open && pane?.latch === "latched" && <Button size="sm" disabled={busy} onClick={() => { jimmy(); }} data-testid="window-jimmy">Jimmy the latch (Dexterity, DC {PANE_LATCH_DC})</Button>}
            {reach && outside && !open && pane?.latch === "locked" && <Button size="sm" disabled={busy} onClick={() => { pick(); }} data-testid="window-pick">Pick the lock (DC {pane.dc ?? 12}{trained ? "" : "; a security kit helps"})</Button>}
            {reach && outside && !open && <Button size="sm" variant="outline" disabled={busy} onClick={() => { smash(); }} data-testid="window-break">Break the glass (Strength, DC {PANE_BREAK_DC}; noisy)</Button>}
            {reach && sensor && <Button size="sm" variant="outline" disabled={busy} onClick={() => { disable(); }} data-testid="window-sensor">Disable the sensor (Intelligence, DC {PANE_SENSOR_DC})</Button>}
          </div>
          <p className="mt-1 text-[11px] text-gray-500">House rules: the books give none for windows.</p>
        </>
      );
    }
    if (picked.kind === "asset") {
      const [areaId, assetId] = picked.id.split("|");
      const name = picked.name ?? "";
      const kind = useKindOf(name);
      const room = world.areas[areaId];
      const dcBase = 12 + lawAt(world, here.id);
      const kit = lockKit();
      const trained = !!kit && trainedWith(kit);
      const building = room && (room.kind === "building" ? room : world.areas[room.parentId ?? ""]);
      const looped = (play.loopUntil ?? 0) > clockNow();
      const loop = async () => {
        if (!slipped("Looping the camera", "trespass")) return;
        const looped = await abilityCheck(`Loop the camera`, dcBase, ["intelligence", "dexterity"], trained);
        if (cancelledCheck.current) return;
        if (!looped) return void saveCampaign(pass(5));
        saveCharacter({ playState: { ...play, loopUntil: clockNow() + 60 } });
        saveCampaign(pass(5));
        toast.success("The cameras show an empty room for the next hour.");
      };
      const readNotices = () => {
        const lines: string[] = [];
        const open = (world.incidents ?? []).filter((i) => i.status === "open" || i.status === "fled");
        for (const i of open) lines.push(`${i.name} is wanted for ${INCIDENT_WORDS[i.kind].what}${i.vehicle ? ` (a ${i.vehicle.name} is missing)` : ""}; reward ${incidentReward(world, i)} cr.`);
        if (pursuit) lines.push(pursuit.phase === "coming" ? `Officers are on their way to ${world.areas[pursuit.pursuit.scene]?.name} after ${CRIME_NAMES[pursuit.pursuit.crime]}.` : `${pursuit.pursuit.squads?.length ?? 0} squad(s) are out searching for the offenders${pursuit.pursuit.identified ? " and they have a name and a face" : ""}.`);
        const level = heatLevel(heatAt(world, settlementOf(world, here.id), clockNow()));
        if (level) lines.push(["", "The watch here knows your face.", "You are wanted here.", "The officers will blockade the ways out in a search."][level]);
        saveCampaign(pass(5));
        toast.info(lines.length ? lines.join(" ") : "Nothing on the notices but the tariff and a curfew.");
      };
      const openDoors = async () => {
        if (!building) return;
        if (!slipped("Working the access panel", "trespass")) return;
        const ids = new Set([building.id, ...childrenOf(world, building.id).map((r) => r.id)]);
        const locked = world.paths.filter((pth) => pth.locked && (ids.has(pth.from) || ids.has(pth.to)));
        if (!locked.length) return void toast.info("Every door of this building is already open.");
        const opened = await abilityCheck("Open the doors from the panel", dcBase, ["intelligence"], trained);
        if (cancelledCheck.current) return;
        if (!opened) {
          toast.error("The panel locks up and a warning goes out.");
          return void saveCampaign({ galaxyMap: reportCrime(world, here.id, "trespass", clockNow()), ...pass(5) });
        }
        saveCampaign({ galaxyMap: { ...world, paths: world.paths.map((pth) => (locked.includes(pth) ? { ...pth, locked: undefined } : pth)) }, ...pass(5) });
        toast.success(`${locked.length} door${locked.length > 1 ? "s" : ""} unlocked.`);
      };
      const disarm = async () => {
        if (!building) return;
        if (!slipped("Working the alarm panel", "trespass")) return;
        const off = await abilityCheck("Disable the sensors", disarmDC(world, building.id), ["intelligence"], trained);
        if (cancelledCheck.current) return;
        if (!off) {
          toast.error("The panel chirps and a warning goes out to the garrison.");
          return void saveCampaign({ galaxyMap: tripShopAlarm(world, building.id, areaId, "trespass", clockNow()), ...pass(5) });
        }
        saveCampaign({ galaxyMap: disarmShop(world, building.id, clockNow()), ...pass(5) });
        toast.success("The shop's sensors are dead until it opens in the morning.");
      };
      const alarmUp = !!building?.alarm;
      return (
        <>
          {close}
          <p className="font-semibold">{name}</p>
          {kind === "camera" && (
            <>
              <p className="text-xs text-gray-300">{looped ? "The cameras here are looped: they record nothing for now." : lawAt(world, here.id) >= 2 ? "It records what is done in this room, and the law is called for a crime it sees." : "A camera, but nobody is watching it here."}</p>
              <Button size="sm" className="mt-1" disabled={inCombat || dead || looped} onClick={() => { loop(); setPicked(null); }} data-testid="camera-loop">Loop it for an hour (Intelligence or Dexterity, DC {dcBase})</Button>
            </>
          )}
          {kind === "alarm" && (
            <>
              <p className="text-xs text-gray-300">{alarmUp ? "The alarm is up in this building." : "The alarm is quiet."}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                <Button size="sm" disabled={inCombat || dead || !alarmUp || !building} onClick={() => { if (!slipped("Working the alarm panel", "trespass")) return; if (building) saveCampaign({ galaxyMap: updateArea(world, building.id, { alarm: undefined }).world, ...pass(1) }); toast.success("The alarm is silenced."); setPicked(null); }}>Silence it</Button>
                <Button size="sm" variant="outline" disabled={inCombat || dead || alarmUp || !building} onClick={() => { if (building) saveCampaign({ galaxyMap: updateArea(world, building.id, { alarm: true }).world, ...pass(1) }); toast.error("The alarm goes up through the building."); setPicked(null); }}>Trip it</Button>
              </div>
              {building && shopArmed(world, building.id, clockNow()) && (
                <>
                  <p className="mt-1 text-xs text-amber-200">The shop is shut and its sensors are armed: they ring through to the garrison if anything is touched.</p>
                  <Button size="sm" className="mt-1" disabled={inCombat || dead} onClick={() => { disarm(); setPicked(null); }} data-testid="shop-disarm">Disable the sensors until morning (Intelligence, DC {disarmDC(world, building.id)}{trained ? "" : "; a security or slicer's kit helps"})</Button>
                </>
              )}
            </>
          )}
          {kind === "kiosk" && (
            <>
              <p className="text-xs text-gray-300">Notices, wanted lists, and what the law is doing in the settlement.</p>
              {/* The pit's card, advertised (2026-11-02, the user: "upcoming bouts should be advertised at info terminals") */}
              {pitArenasIn(world, settlementOf(world, here.id)).map((arena) => {
                const today = dayOf(clockNow());
                const first = nextBoutDay(today);
                const hhmm = (h: number) => `${String(h).padStart(2, "0")}:00`;
                return (
                  <div key={arena.id} className="mt-1 rounded border border-amber-700/60 p-1 text-xs" data-testid="kiosk-pit">
                    <p className="font-semibold text-amber-200">{arena.name}: {first === today ? "bouts today" : `next bouts on ${weekdayName(first)}, day ${first}`}</p>
                    {[first, nextBoutDay(first + 1)].map((d) => (
                      <div key={d} className="mt-0.5">
                        <p className="text-gray-300">{weekdayName(d)}, day {d}:</p>
                        {cardFor(arena, d, monsterData as unknown as Sw5eMonster[]).map((m) => (
                          <p key={m.id} className="text-gray-400">{hhmm(m.hour)} {m.a.name} ({m.a.stock}, CR {m.a.cr}) against {m.b.name} ({m.b.stock}, CR {m.b.cr}){matchState(m, clockNow()) === "done" ? `: ${m.winner === 0 ? m.a.name : m.b.name} won` : ""}</p>
                        ))}
                      </div>
                    ))}
                    <p className="mt-0.5 text-gray-500">Bets at the kiosks in the betting hall; the pit fights Saturday and Sunday only.</p>
                  </div>
                );
              })}
              <Button size="sm" className="mt-1" disabled={inCombat || dead} onClick={() => { readNotices(); setPicked(null); }} data-testid="kiosk-read">Read the notices (5 min)</Button>
            </>
          )}
          {kind === "access" && (
            <>
              <p className="text-xs text-gray-300">A panel that opens the locked doors of the building.</p>
              <Button size="sm" className="mt-1" disabled={inCombat || dead} onClick={() => { openDoors(); setPicked(null); }} data-testid="access-open">Open the locked doors (Intelligence, DC {dcBase}{trained ? "" : "; a security or slicer's kit helps"})</Button>
            </>
          )}
          {!kind && stockCard(areaId, assetId, name)}
          {!kind && forceMoves(areaId, assetId)}
        </>
      );
    }
    if (picked.kind === "occupant") {
      // Someone here, or a sentry standing out in front of the building the party is outside
      const { o, holderId, gate } = occupantPick(picked.id);
      if (gate) {
        const sentry = gate.occupants.find((x) => x.id === picked.id)!;
        return (
          <>
            {close}
            <p className={`font-semibold ${sentry.disposition === "hostile" ? "text-red-400" : ""}`}>{sentry.name}</p>
            <p className="text-xs text-gray-300">{[sentry.species, sentry.role, sentry.disposition, sentry.cr && `CR ${sentry.cr}`].filter(Boolean).join(", ")}</p>
            <p className="text-xs text-gray-400">{sentry.disposition === "hostile" ? `They keep the way in to ${gate.name}. Walk in and they will stop you; a secret way in is not watched.` : `They keep the way in to ${gate.name}.`}</p>
          </>
        );
      }
      if (!o) return null;
      const hostile = o.disposition === "hostile" && !!o.hitPoints;
      return (
        <>
          {close}
          <p className={`font-semibold ${o.disposition === "hostile" ? "text-red-400" : o.disposition === "friendly" ? "text-green-300" : ""}`}>
            {o.count > 1 ? `${o.count} x ` : ""}{o.name}
          </p>
          <p className="text-xs text-gray-300">{[o.species, o.role, o.disposition, o.cr && `CR ${o.cr}`, o.armorClass && `AC ${o.armorClass}`, o.hitPoints && `${o.hitPoints} hit points`].filter(Boolean).join(", ")}</p>
          {o.loadout.length > 0 && <p className="text-xs text-gray-400">Carrying: {o.loadout.join(", ")}</p>}
          {(() => {
            const wanted = o.wanted ? (world?.incidents ?? []).find((i) => i.id === o.wanted && (i.status === "open" || i.status === "fled")) : undefined;
            return wanted && world ? (
              <div className="mt-1 space-y-1 rounded border border-red-500/60 p-1 text-xs" data-testid="wanted">
                <p className="text-red-300">Wanted for {INCIDENT_WORDS[wanted.kind].what}. The constables are looking for them.</p>
                <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => turnIn(wanted)} data-testid="turn-in">
                  Turn them in ({incidentReward(world, wanted)} cr)
                </Button>
              </div>
            ) : null;
          })()}
          {hostile ? (
            <div className="mt-1 space-y-1">
              <p className="text-xs">
                <span className="font-semibold text-red-300">Watch: {allowed ? "letting you pass" : ALERT_LEVELS[alert]}.</span> {allowed ? "They let you through, and watch what you do." : (playMode === "shooter" ? WATCH_NOTE_SHOOTER : WATCH_NOTE)[alert]}
              </p>
              {watchButtons}
              {o.contract && o.role === "bounty target" && cState.active.some((c) => c.id === o.contract) && (
                <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => demandSurrender(o, holderId)} data-testid="contract-surrender">
                  Demand surrender{playMode === "shooter" ? skillGate("intimidation", "charisma", cState.active.find((c) => c.id === o.contract)?.surrender ?? 15) : ` (Intimidation DC ${cState.active.find((c) => c.id === o.contract)?.surrender ?? 15})`}: taken alive pays a quarter more
                </Button>
              )}
              {o.role === "wildlife" && o.creature === "beast" && gentleSection(o)}
            </div>
          ) : o.captive ? (
            captiveSection(o)
          ) : o.disabled ? (
            droidSection(o)
          ) : o.role === "freed" ? (
            freedSection(o)
          ) : (
            <>
              <TalkPanel
                speaker={{ id: o.id, name: o.name, species: o.species, role: o.role, disposition: o.disposition, creature: o.creature, gender: genderOf(o), attitude: levelName(regardLevel(regardOf(standing, o.id))), kin: world ? kinLine(world, o) : undefined, notes: world ? talkNotes(world, standing, o, talkPlayer.name, false) : undefined, now: talkNow(o.wounds?.[0] ?? o.hitPoints, o.hitPoints) }}
                news={world ? townTalk(world, talkPlayer.name, here ? trailOf(world, here.id).find((a) => a.kind === "settlement")?.id : undefined) : undefined}
                knows={talkKnows(o, holderId)}
                player={talkPlayer}
                scene={talkScene()}
                disabled={inCombat || dead}
                onSpoke={() => { if (world) saveCampaign({ factionInfluence: reputation(world, standing, o.id, CHANGE.talk, CAPS.talk).standing }); }}
              />
              {world && <PersonSheet name={o.name} sheet={sheetFor(world, o, regardOf(standing, o.id))} regard={regardOf(standing, o.id)} />}
              {/* (2026-12-24) The family tree: the whole family by generation, opened at the regard that shows family on the sheet (SHEET_LEVELS 1) */}
              {world && regardLevel(regardOf(standing, o.id)) >= 1 && familyTree(world, o.id).some((g) => g.rows.length > 1 || g.gen !== 0) && (
                <details className="text-xs" data-testid="family-tree">
                  <summary className="cursor-pointer text-muted-foreground">Family tree ({familyTree(world, o.id).reduce((n, g) => n + g.rows.length, 0)})</summary>
                  {familyTree(world, o.id).map((g) => (
                    <div key={g.gen} className="mt-1">
                      <div className="text-muted-foreground">{o.name.split(" ")[0]}'s {generationWord(g.gen)}</div>
                      <div className="flex flex-wrap gap-1">{g.rows.map((r) => (
                        <span key={r.id} className={`rounded border px-1 ${r.self ? "border-amber-400 text-amber-200" : "border-slate-600"}`} title={r.self ? "" : `regard ${regardOf(standing, r.id)}: ${levelName(regardLevel(regardOf(standing, r.id)))}; hears ${Math.round(r.tie * 100)}% of what you do to ${o.name.split(" ")[0]}`}>
                          {r.name}{r.self ? "" : ` (${kinWord(r.kin, genderOf({ id: r.id, name: r.name, role: "" }))})`}
                        </span>
                      ))}</div>
                    </div>
                  ))}
                </details>
              )}
              {/* (2026-12-24, house rule) A gift of credits: regard by its size (relations.ts giftRegard), no higher than friendly, as trade */}
              {world && !inCombat && !dead && (
                <div className="flex flex-wrap items-center gap-1 text-xs" data-testid="gift-row">
                  <span className="text-muted-foreground">Give a gift:</span>
                  {GIFT.amounts.map((n) => (
                    <Button key={n} size="sm" variant="outline" className="h-8 px-2" disabled={(character.credits ?? 0) < n} data-testid={`gift-${n}`} onClick={() => {
                      const before = regardOf(standing, o.id);
                      const moved = reputation(world, standing, o.id, giftRegard(n), CAPS.trade).standing;
                      saveCharacter({ credits: (character.credits ?? 0) - n });
                      saveCampaign({ factionInfluence: moved });
                      const after = regardOf(moved, o.id);
                      toast.info(after > before ? `${o.name} takes the ${n} credits: their regard rises to ${after} (${levelName(regardLevel(after))}; house rule: gifts go no higher than friendly).` : `${o.name} takes the ${n} credits, but a gift moves them no further: only deeds do now (house rule).`);
                    }}>{n} cr</Button>
                  ))}
                </div>
              )}
              {/* Their wares and what else they do are in the HUD's Trade tab, not over the map (the card has no room for a stock list) */}
              {showSidebar ? (
                <Button size="sm" variant="outline" className="h-8 px-2" onClick={() => setHudTab("trade")} data-testid="open-trade">Wares and dealings: Trade tab</Button>
              ) : dealings(o, holderId)}
            </>
          )}
        </>
      );
    }
    if (picked.kind === "vehicle") {
      const building = inBuildingsHere.find((x) => x.vehicle.id === picked.id);
      const mineHere = vehicles.find((v) => v.id === picked.id);
      const v: Vehicle | undefined = building?.vehicle ?? mineHere;
      if (!v) return null;
      return (
        <>
          {close}
          <p className="font-semibold">{v.name}</p>
          <p className="text-xs text-gray-300">{v.model}, {v.mph} mph, seats {v.seats}, {v.status}{mineHere ? ", yours" : `, ${v.owner}`}.</p>
          <p className="text-xs text-gray-400">{mineHere && isWaterCraft(v) ? "A water craft: it carries the party over open water between places on the sea (and a submersible under it), picked on the route's exits; here it is taken out on the water (house rules)." : mineHere ? "It carries the party over the ground between settlements: pick it on the route's exits." : v.status === "wrecked" ? "A wreck. A mechanic's kit can restore its power (DC 15)." : hostiles.length ? "Someone is guarding it." : "Nobody is left to stop you taking it."}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {building && v.status === "parked" && <Button size="sm" disabled={inCombat || dead || hostiles.length > 0} onClick={() => { (v.civil ? stealVehicle : takeVehicle)(building.building, v); setPicked(null); }} data-testid="vehicle-take">{v.civil ? "Steal it (hotwire)" : "Take it"}</Button>}
            {v.status === "wrecked" && <Button size="sm" variant="outline" disabled={inCombat || dead || hostiles.length > 0} onClick={() => mendVehicle(building?.building ?? null, v)} data-testid="vehicle-mend">Mend it (mechanic's kit, DC 15)</Button>}
            {mineHere && isWaterCraft(v) && v.status !== "wrecked" && world && here && waterOf(world, here.id) && (waterOf(world, here.id) === "sea" || isSubmersible(v)) && (here.kind === "settlement" || here.kind === "building") && (
              <Button size="sm" disabled={inCombat || dead} onClick={() => { patchPlay({ afloat: v.id }); setPicked(null); toast.info(`At the helm of the ${v.name}: tap the water to steer, the decking or a way in to moor and step ashore.`); }} data-testid="vehicle-helm">Take the helm</Button>
            )}
          </div>
        </>
      );
    }
    if (picked.kind === "cart") {
      const cart = cartOf(picked.id);
      if (!cart) return null;
      return (
        <>
          {close}
          <p className="text-sm font-semibold text-amber-200">{cart.name}</p>
          {cartPanel(cart)}
        </>
      );
    }
    if (picked.kind === "piece") {
      const piece = (world?.bases ?? []).flatMap((b) => b.pieces).find((p) => p.id === picked.id);
      if (!piece) return null;
      return (
        <>
          {close}
          {pieceCard(piece)}
        </>
      );
    }
    if (picked.kind === "companion") {
      const c = carrierOf(picked.id);
      if (!c) return null;
      if (c.kind === "beast") {
        return (
          <>
            {close}
            <p className="font-semibold text-green-300">{c.name}</p>
            <p className="text-xs text-gray-300">{[c.size, c.creature, c.cr && `CR ${c.cr}`, `AC ${c.armorClass}`, `${c.hp}/${c.maxHp} hit points`, `speed ${c.speed} ft.`, c.mount ? "can be ridden" : "too small to ride", riding?.id === c.id && "you ride it"].filter(Boolean).join(", ")}</p>
            {c.how && <p className="text-xs text-gray-400">Follows you: {c.how}. It keeps out of fights (house rule).</p>}
            <div className="mt-1 flex flex-wrap gap-1">
              {c.mount && (riding?.id === c.id
                ? <Button size="sm" variant="outline" disabled={inCombat} onClick={dismount} data-testid="beast-dismount">Dismount</Button>
                : <Button size="sm" disabled={inCombat || dead || c.hp <= 0} onClick={() => mountBeast(c)} data-testid="beast-mount">Mount</Button>)}
              <Button size="sm" variant="outline" disabled={inCombat} onClick={() => { dismiss(c); setPicked(null); }}>Let go</Button>
            </div>
            {packPanel(c)}
          </>
        );
      }
      return (
        <>
          {close}
          <p className="font-semibold text-green-300">{c.name}</p>
          <p className="text-xs text-gray-300">{[c.species, c.role, c.kind === "hireling" ? `hired, ${c.wage} cr/day` : c.kind, c.cr && `CR ${c.cr}`, `AC ${c.armorClass}`, `${c.hp}/${c.maxHp} hit points`, c.mount && "can be ridden"].filter(Boolean).join(", ")}</p>
          {c.attack && <p className="text-xs text-gray-400">{c.attack.name} {c.attack.bonus >= 0 ? "+" : ""}{c.attack.bonus}, {c.attack.damage}</p>}
          {c.how && <p className="text-xs text-gray-400">Joined: {c.how}.</p>}
          <TalkPanel
            speaker={{ id: c.id, name: c.name, species: c.species, role: c.role, kind: "party", form: c.kind, creature: c.creature, notes: [c.kind === "hireling" ? "Hired for the pay." : c.how ? `Joined the party: ${c.how}.` : "", c.bolt ? "A restraining bolt limits what it may do." : ""].filter(Boolean).join(" "), now: talkNow(c.hp, c.maxHp) }}
            knows={{ party: quests.filter((q) => q.status === "active").slice(0, 2).map((q) => q.title).join("; ") || undefined }}
            player={talkPlayer}
            scene={talkScene()}
            disabled={inCombat || dead}
          />
          <div className="mt-1 flex flex-wrap gap-1">
            <Button size="sm" variant="outline" disabled={inCombat} onClick={() => { dismiss(c); setPicked(null); }}>Dismiss</Button>
          </div>
          {packPanel(c)}
        </>
      );
    }
    const ship = (hereNow ?? here).ships.find((x) => x.id === picked.id);
    if (!ship) return null;
    return (
      <>
        {close}
        <p className="font-semibold">{ship.name}</p>
        <p className="text-xs text-gray-300">
          {ship.size} {ship.role.toLowerCase()}, tier {ship.tier}, {ship.status}, {ship.owner}{ship.hyperdriveClass ? `, hyperdrive class ${ship.hyperdriveClass}` : ", no hyperdrive"}
        </p>
        {ship.equipment.length > 0 && <p className="text-xs text-gray-400">Fitted: {ship.equipment.join(", ")}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {shipButton(ship)}
          {beacon && !ships.some((mine) => mine.id === ship.id) && !(play.tracked ?? []).some((t) => t.id === ship.id) && (
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => plantBeacon(ship)}>
              Plant a homing beacon
            </Button>
          )}
        </div>
      </>
    );
  };
  const card = pickedCard();

  return {
    card,
  };
}
