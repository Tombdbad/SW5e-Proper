// Using what is in the pack: a tool's work, a consumable, worn and powered gear, each with its panel.
import type { PlayState, CheckPlan } from "@/components/Play/playState";
import { toast } from "sonner";
import { carriedWeapons, isAttuned } from "@/lib/sw5e/characterCalculation";
import { Button } from "@/components/ui/button";
import { type AmmoRider, type GearUse, type Exit, hourOf, pursuitAt, clockText, dayOf, notesAllowed, type Note, addNote, type Recording, addRecording, RECORD_MINUTES, RECORD_LIMIT, describeEffects, tracedCalls, translatorSlots, setLanguages, GEAR, accessoryOf, readOutcome, readCredits, blueprintRarity, blueprintPool, callOverheard, berthOf, childrenOf, type Companion, type Boon, type Fitted, type ShipPart, type Supplies, type exposure, type ToolFacts, type World, type Ship, type Area, type Occupant, type DowntimeState, type ItemFacts } from "@shared/logic";
import { sfx } from "@/components/Map/interiors/fx";
import type { ReactNode } from "react";
import { NotesPanel, TranslatorPanel } from "@/components/Play/GearPanels";
import { dtId, money } from "@/components/Play/DowntimePanels";
import lookupData from "@shared/data/sw5e/lookups.json";
import { useClock } from "@/components/Map/LocalMap";
import type { AmmoFamily } from "@shared/logic/gear";
import type { Mover } from "@shared/logic/traffic";

export interface UseItemPanelsNeeds {
  character: any;
  inCombat: boolean;
  gearOf: (name: string) => GearUse | undefined;
  party: Companion[];
  consume: (name: string, uses?: number) => { equipment: string[]; charges: Record<string, number>; };
  play: PlayState;
  isOrganic: (c: { creature?: string; }) => boolean;
  speed: (what: string) => string | number;
  healFor: (who: "self" | Companion, max?: boolean, dice?: number) => number;
  saveParty: (next: Companion[], extra?: Record<string, any>) => Promise<void>;
  lastSavedHp: React.MutableRefObject<number | null>;
  hpCap: (tired?: number) => number;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  clockNow: () => number;
  takeSubstance: (name: string, use: Extract<GearUse, { kind: "substance"; }>, state: PlayState) => { state: { addiction: number; substance: { name: string; ability: string | undefined; pool: "force" | "tech" | undefined; phase: "high"; ends: number; lowMinutes: number; boost: number; reduce: number; temp: string | undefined; wisdomDc: number; constitutionDc: number; die: number; }; lastSubstance: number; afloat?: string; charges?: Record<string, number>; toolPicks?: Record<string, string | undefined>; hold?: Record<string, { open: Record<string, number>; hidden: Record<string, number>; }>; boon?: Boon; poison?: { dice: string; dc: number; }; protectedUntil?: number; debt?: number; jammerUntil?: number; loopUntil?: number; tracked?: { id: string; name: string; }[]; featureUses?: Record<string, number>; attuned?: string[]; sides?: Record<string, string>; buffs?: { name: string; kind: string; effects: any; weapon?: string; fight?: boolean; until?: number; }[]; augments?: { name: string; parts: string[]; prosthesis?: boolean; }[]; fitted?: Record<string, Fitted & { crystalMax?: string; }>; tinkerUntil?: number; called?: Record<string, number>; shipParts?: ShipPart[]; loads?: Record<string, { left: number; round?: string; }>; tripodSet?: boolean; supplies?: Supplies; wearing?: string[]; air?: Record<string, number>; running?: Record<string, number>; charge?: Record<string, number>; exposure?: { areaId: string; kinds: string; since: number; last: number; hours: number; }; encumbrance?: "variant" | "basic"; hidden?: Record<string, number>; paired?: string[]; blueprintUntil?: number; notes?: Note[]; recordings?: Recording[]; translators?: Record<string, string[]>; firstAttack?: boolean; firstCheck?: string[] | "any"; }; changes: Record<string, any>; note: string; };
  toolInfo: (name: string) => ToolFacts | undefined;
  trainedWith: (name: string) => boolean;
  dead: any;
  toolRoll: (name: string, dc: number, what: string, ability?: string, extra?: number) => Promise<{ success: boolean; total: number; roll: number; bonus: number; cancelled?: boolean; }>;
  ammoKit: (w?: { name: string; properties: string[]; }) => { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
  rating: (name: string) => number;
  chargeOf: (name: string) => number;
  perCell: (name: string) => number;
  patchPlay: (changes: Record<string, any>) => Promise<void>;
  running: (n: string) => boolean;
  switchOff: (name: string) => void;
  switchOn: (name: string) => undefined;
  atPowerSource: () => boolean;
  wearingNow: string[];
  airCapacity: (n: string) => number;
  supplies: Supplies;
  world: World | null;
  exits: Exit[];
  scene: (World & { moving: Mover[]; based: Record<string, Ship[]>; } & { party: Companion[]; beasts: any[]; riding: string | undefined; afloat: string | undefined; parked: any; starships: any; carts: { handler: string | null; id: string; name: string; pack: string[]; mode: "push" | "pull"; parked?: { areaId: string; x: number; y: number; } | null; }[]; }) | null;
  here: Area | null;
  carriedNames: string[];
  hostiles: Occupant[];
  hereNow: Area | null;
  commitDowntime: (what: { character?: Record<string, any>; downtime: Partial<DowntimeState>; days: number; log?: string[]; renown?: number; lived?: number; act?: string; }) => void;
  downtime: DowntimeState;
  itemFacts: Record<string, ItemFacts> | undefined;
  usesLeft: (name: string, uses?: number) => number | undefined;
  factsOf: (name: string) => any;
  perform: (instrument: string) => Promise<string | number | undefined>;
  addictionLevel: number;
  carries: (pattern: RegExp) => any;
  abilityCheck: (what: string, dc: number, abilities: string[], _trained?: boolean, more?: Partial<CheckPlan>) => Promise<boolean>;
  cancelledCheck: React.MutableRefObject<boolean>;
  die: (sides: number) => number;
  level: number;
}

export function useItemPanels({
  character, inCombat, gearOf, party, consume, play, isOrganic, speed, healFor, saveParty, lastSavedHp, hpCap, saveCharacter, clockNow, takeSubstance,
  toolInfo, trainedWith, dead, toolRoll, ammoKit, saveCampaign, pass, rating, chargeOf, perCell, patchPlay, running, switchOff, switchOn,
  atPowerSource, wearingNow, airCapacity, supplies, world, exits, scene, here, carriedNames, hostiles, hereNow, commitDowntime, downtime, itemFacts,
  usesLeft, factsOf, perform, addictionLevel, carries, abilityCheck, cancelledCheck, die, level,
}: UseItemPanelsNeeds) {

  // Use an item on the character or a companion, away from a fight
  const useOn = (name: string, who: "self" | string) => {
    if (!character || inCombat) return;
    const use = gearOf(name);
    if (!use) return;
    const companion = who === "self" ? undefined : party.find((c) => c.id === who);
    const spent = consume(name, "uses" in use ? use.uses : undefined);
    const state: PlayState = { ...play, charges: spent.charges };
    const changes: Record<string, any> = { equipment: spent.equipment };
    let note = "";
    if (use.kind === "heal" || use.kind === "repair") {
      const droidTarget = companion ? !isOrganic(companion) : false;
      if (use.kind === "heal" && droidTarget) return speed("A medpac works on beasts and humanoids, not on droids or constructs.");
      if (use.kind === "repair" && !droidTarget) return speed("A repair kit is for droids and constructs.");
      const maxed = use.kind === "heal" && play.boon?.kind === "medpac";
      const amount = healFor(companion ?? "self", maxed, use.dice ?? 1);
      if (maxed) changes.playState = { ...state, boon: undefined };
      if (companion) {
        saveParty(party.map((c) => (c.id === companion.id ? { ...c, hp: Math.min(c.maxHp, c.hp + amount) } : c)), changes);
        note = `${companion.name} regains ${amount} hit points${companion.hp <= 0 ? " and is back on their feet" : ""}`;
      } else {
        if (use.kind === "repair") return speed("You are not a droid.");
        lastSavedHp.current = Math.min(hpCap(), character.currentHp + amount);
        saveCharacter({ ...changes, currentHp: lastSavedHp.current, playState: changes.playState ?? state });
        note = `${amount} hit points regained${maxed ? " (the prepared medpac gives the most it can)" : ""}`;
      }
    } else if (use.kind === "vitapac") {
      // A vitapac: spent Hit Dice back (an enhanced consumable's text)
      if (companion) return speed("A vitapac gives back Hit Dice: the character's own.");
      if (!(character.hitDiceUsed ?? 0)) return speed("You have spent no Hit Dice.");
      saveCharacter({ ...changes, hitDiceUsed: Math.max(0, (character.hitDiceUsed ?? 0) - use.hitDice), playState: state });
      note = `${Math.min(use.hitDice, character.hitDiceUsed ?? 0)} Hit Dice back`;
    } else if (use.kind === "stabilize") {
      if (!companion) return speed("That is for someone who has fallen: use it on a companion.");
      if ((use.target === "droid") === isOrganic(companion)) return speed(use.target === "droid" ? "An emergency battery is for droids." : "A traumakit is for beasts and people, not droids.");
      if (companion.hp > 0) return speed(`${companion.name} is on their feet.`);
      saveParty(party.map((c) => (c.id === companion.id ? { ...c, hp: 1 } : c)), { ...changes, playState: state });
      note = `${companion.name} is stable, with 1 hit point`;
    } else if (use.kind === "antidote") {
      const conditions: string[] = character.conditions ?? [];
      const cured = conditions.includes("Poisoned");
      saveCharacter({ ...changes, playState: { ...state, protectedUntil: clockNow() + 60 }, ...(cured ? { conditions: conditions.filter((c) => c !== "Poisoned") } : {}) });
      note = cured ? "the poison is neutralized" : "advantage on saving throws against poison for an hour";
    } else if (use.kind === "substance") {
      const next = takeSubstance(name, use, state);
      saveCharacter({ ...changes, ...next.changes, playState: next.state });
      note = next.note;
    } else return;
    const kitUses = "uses" in use ? use.uses : undefined;
    const left = kitUses && kitUses > 1 ? (spent.equipment.filter((n) => n === name).length < (character.equipment ?? []).filter((n: string) => n === name).length ? 0 : kitUses - (spent.charges[name] ?? 0)) : undefined;
    toast.success(`${name}${left !== undefined ? ` (${left} uses left in this kit)` : ""}: ${note}.`);
  };

  // Poison on a weapon (see Medical: Poison): a dose lasts the fight it is used in
  const coatWeapon = (name: string) => {
    const use = gearOf(name);
    if (use?.kind !== "poison") return;
    const wielded = carriedWeapons(character).find((w) => /vibro|launcher|knife|blade|sword/i.test(`${w.type} ${w.name}`) && !w.ranged) ?? carriedWeapons(character).find((w) => /launcher/i.test(w.name));
    if (!wielded) return speed("Poison goes on a vibroweapon, a slug cartridge or a wrist launcher dart: you carry none in hand.");
    const spent = consume(name);
    saveCharacter({ equipment: spent.equipment, playState: { ...play, poison: { dice: use.dice, dc: use.dc } } });
    toast.success(`${wielded.name} is coated: the next hit adds ${use.dice} poison damage (Constitution save DC ${use.dc} for half).`);
  };

  // A tool taken out: what it is for and the sample activities with their DCs
  const toolPanel = (name: string) => {
    const info = toolInfo(name);
    const trained = trainedWith(name);
    return (
      <div className="mt-1 space-y-1 rounded bg-gray-700/60 p-2 text-xs" data-testid="tool-panel">
        <p>{trained ? "You are trained with it (proficiency on its checks)." : "You are not trained with it: no proficiency on its checks."}</p>
        {info?.summary && <p className="text-gray-300">{info.summary}</p>}
        {(info?.skills ?? []).map((s) => (
          <p key={s.skill.join()} className="text-gray-400"><span className="text-gray-200">{s.skill.join(" / ")}:</span> {s.text}</p>
        ))}
        {info?.feature && <p className="text-gray-300"><span className="font-semibold">{info.feature.name}.</span> {info.feature.text} {trained ? "Choose it for a rest (under the rest buttons)." : "(Needs training.)"}</p>}
        {(info?.activities ?? []).map((a) => (
          <div key={a.activity} className="flex items-center gap-1">
            <span className="flex-1">{a.activity}{a.dc ? ` (DC ${a.dc})` : ""}</span>
            {a.dc && (
              <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={async () => await toolRoll(name, a.dc!, a.activity)}>
                Try
              </Button>
            )}
          </div>
        ))}
        {!info?.feature && !(info?.activities ?? []).length && !info?.skills?.length && <p className="text-gray-400">The book gives this tool no further uses.</p>}
      </div>
    );
  };
  // Loading a ranged weapon out of a fight (a minute): a cell or generator fills it (a partly spent cell is swapped out and lost);
  // cartridges, bolts, darts and the like go in one a shot, and those of another kind come back out to the pack
  const loadWeapon = (weapon: string, round: string) => {
    const w = carriedWeapons(character).find((x) => x.name === weapon);
    const kit = ammoKit(w);
    if (!kit || kit.max <= 0) return;
    const equipment = [...((character.equipment ?? []) as string[])];
    const fills = ["cell", "generator"].includes(kit.family);
    const have = equipment.filter((n) => n === round).length;
    if (!have) return void toast.error(`You carry no ${round.toLowerCase()}.`);
    const per = kit.shotsPer[round] ?? 1;
    const take = fills ? 1 : Math.min(have, Math.ceil(kit.max / per));
    const old = kit.round ?? kit.plain;
    if (!fills && kit.left > 0 && old !== round) for (let i = 0; i < Math.ceil(kit.left / (kit.shotsPer[old] ?? 1)); i++) equipment.push(old);
    for (let i = 0; i < take; i++) equipment.splice(equipment.indexOf(round), 1);
    const shots = fills ? kit.max : Math.min(kit.max, take * per) + (old === round ? kit.left : 0);
    saveCharacter({ equipment, playState: { ...play, loads: { ...(play.loads ?? {}), [weapon]: { left: Math.min(kit.max, shots), round: round === kit.plain ? undefined : round } } } });
    saveCampaign(pass(1));
    toast.success(`${weapon} loaded with ${round.toLowerCase()}: ${Math.min(kit.max, shots)} shots.`);
  };
  // What a round, an accessory or a piece of gear does, in words, for the item's panel
  const riderText = (r: AmmoRider) => [
    r.base && `${r.base.dice} ${r.base.type} a hit`,
    r.becomes && `the damage becomes ${r.becomes}`,
    r.save && `a DC ${r.dc} ${r.save} save${r.dice ? ` against ${r.dice} ${r.type}` : ""}${r.condition ? `, or ${r.condition}` : ""}`,
    r.burst && `explodes ${r.burst.hitOrMiss ? "hit or miss " : ""}(${r.burst.radius} ft., DC ${r.burst.dc} ${r.burst.save}, ${r.burst.dice} ${r.burst.type})`,
    r.area && `a ${r.area.length}-foot ${r.area.shape} (DC ${r.area.dc} ${r.area.save}, ${r.area.dice} ${r.area.type}), three shots`,
    r.fire && `sets the ground ablaze (${r.fire.dice} fire a turn)`,
    r.finish && (r.finish.what === "frozen" ? "freezes the fallen in carbonite" : `disintegrates the fallen (DC ${r.finish.dc})`),
    r.restrains && `restrains until freed (DC ${r.restrains.dc})`,
  ].filter(Boolean).join("; ");
  const recharge = (name: string, withCell: boolean) => {
    const max = rating(name);
    if (withCell) {
      const equipment = [...((character.equipment ?? []) as string[])];
      const at = equipment.indexOf("Power cell");
      if (at < 0) return void toast.error("You carry no power cell.");
      equipment.splice(at, 1);
      saveCharacter({ equipment, playState: { ...play, charge: { ...(play.charge ?? {}), [name]: Math.min(max, chargeOf(name) + perCell(name)) } } });
    } else {
      patchPlay({ charge: { ...(play.charge ?? {}), [name]: max } });
      saveCampaign(pass(60));
    }
    toast.success(`${name} charged${withCell ? " with a power cell" : " at a power source (an hour)"}.`);
  };
  const putOn = (name: string, on: boolean) => {
    const wearing = new Set(play.wearing ?? []);
    if (on) wearing.add(name);
    else wearing.delete(name);
    patchPlay({ wearing: [...wearing] });
    saveCampaign(pass(/suit$/i.test(name) ? 5 : 1));
    sfx.equip();
    toast.info(`${name} ${on ? "put on" : "taken off"}.`);
  };
  const powerRow = (name: string) => rating(name) > 0 && (
    <div className="flex flex-wrap items-center gap-1" data-testid="power-row">
      <span className="text-gray-300">{running(name) ? `On: ${chargeOf(name)} minutes left` : `Charge: ${chargeOf(name)} of ${rating(name)} minutes`}</span>
      <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => (running(name) ? switchOff(name) : switchOn(name))} data-testid="power-toggle">{running(name) ? "Switch off" : "Switch on"}</Button>
      <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || !(character.equipment ?? []).includes("Power cell") || chargeOf(name) >= rating(name)} onClick={() => recharge(name, true)}>Fit a power cell</Button>
      {atPowerSource() && <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || chargeOf(name) >= rating(name)} onClick={() => recharge(name, false)}>Recharge here (1 h)</Button>}
    </div>
  );
  const wearRow = (name: string, what = "Put on") => {
    const on = wearingNow.includes(name);
    return <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => putOn(name, !on)} data-testid="wear-toggle">{on ? "Take off" : what}</Button>;
  };
  const gearPanel = (name: string, use: GearUse) => {
    const text = facts(name);
    const box = (children: ReactNode) => <div className="mt-1 space-y-1 text-xs" data-testid="gear-panel">{text && <p className="text-gray-400">{text}</p>}{children}</div>;
    switch (use.kind) {
      case "suit": {
        const air = airCapacity(name);
        return box(<>
          <p className="text-gray-300">Resists {use.suit.resist.join(", ") || "nothing"}{use.suit.immune.length ? `; immune to ${use.suit.immune.join(", ")}` : ""}{use.suit.protects.length ? `; keeps off ${use.suit.protects.join(", ")}` : ""}{use.suit.speed ? `; speed ${use.suit.speed} ft.` : ""}{use.suit.advantage.length ? `; advantage against ${use.suit.advantage.join(", ")}` : ""}.</p>
          {air > 0 && <p className="text-gray-300">Air: {play.air?.[name] ?? air} of {air} minutes.</p>}
          {wearRow(name)}
        </>);
      }
      case "air": {
        if (use.refill) {
          const targets = wearingNow.filter((n) => airCapacity(n) > 0 && (play.air?.[n] ?? airCapacity(n)) < airCapacity(n));
          return box(<>
            <p className="text-gray-300">Refills a suit or respirator: an hour's air for each ten minutes connected, {use.hours} hours in the tank.</p>
            {targets.map((n) => (
              <Button key={n} size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => {
                const tank = play.air?.[name] ?? use.hours * 60;
                const want = airCapacity(n) - (play.air?.[n] ?? airCapacity(n));
                const give = Math.min(tank, want);
                if (give <= 0) return void toast.error("The tank is empty.");
                patchPlay({ air: { ...(play.air ?? {}), [n]: (play.air?.[n] ?? airCapacity(n)) + give, [name]: tank - give } });
                saveCampaign(pass(Math.ceil(give / 6)));
                toast.success(`${n}: ${give} minutes of air from the tank (${Math.ceil(give / 6)} minutes connected).`);
              }} data-testid="air-refill">Refill {n}</Button>
            ))}
            {!targets.length && <p className="text-gray-500">Nothing you wear needs air.</p>}
          </>);
        }
        return box(<>
          <p className="text-gray-300">{use.underwater ? "Breathe underwater" : "Breathe in any air"}: {use.hours} hour{use.hours > 1 ? "s" : ""} {use.perCell ? "a power cell" : "of oxygen"}. Air left: {play.air?.[name] ?? airCapacity(name)} minutes.</p>
          {wearRow(name)}
        </>);
      }
      case "food":
        return box(<>
          <p className="text-gray-300">A day's food. In the wild one is eaten each day (with a gallon of water from what you carry); in a settlement your lifestyle feeds you.</p>
          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || supplies.hungry === 0} onClick={() => {
            const equipment = [...((character.equipment ?? []) as string[])];
            equipment.splice(equipment.indexOf(name), 1);
            saveCharacter({ equipment, playState: { ...play, supplies: { ...supplies, hungry: 0, lack: supplies.water > 0 ? 0 : supplies.lack } } });
            toast.success("You eat: the days without food start again from nought.");
          }} data-testid="eat">Eat it now</Button>
        </>);
      case "camp":
        return box(<p className="text-gray-300">{use.what === "shelter" ? "Six sleep sheltered from the elements, hot or cold (the book), for a week of its generator." : use.what === "tent" ? "Two sleep under cover: the cold of the night is kept off, and a long rest in the wild gives all its Hit Dice (house rule)." : use.what === "bedroll" ? "A long rest in the wild without one gives only a quarter of the Hit Dice back (house rule)." : use.what === "blanket" ? "Advantage on the night's Constitution save against the cold of an ice world (house rule)." : "Carries up to four across water: on an ocean world the party can go on foot between places (house rule)."}</p>);
      case "clothing":
        return box(<>
          <p className="text-gray-300">{use.style === "fine" || use.style === "uniform" ? "Worn: advantage on Persuasion with officials and the well-to-do, and the palace's checkpoint lets you by more readily (house rule)." : use.style === "costume" ? "Worn: advantage on Deception to pass as someone else (house rule)." : use.style === "clandestine" ? `Two hidden pockets (${use.pockets?.lb ?? 2} lb in all): what is in them is found only with a DC ${use.pockets?.dc ?? 15} Investigation check.` : use.style === "sunshades" ? "Worn: no disadvantage from direct sunlight; disadvantage in dim light (the book)." : use.style === "traveler" ? "Worn: advantage on the night's Constitution save against the cold (house rule)." : "Everyday clothes."}</p>
          {wearRow(name, "Wear")}
        </>);
      case "light":
        return box(<><p className="text-gray-300">Bright light {use.bright} ft. and dim {use.dim} ft. beyond: darkness no longer blinds you.</p>{powerRow(name)}</>);
      case "generator":
        return box(<><p className="text-gray-300">{use.answers === "cold" ? "Adapted to the cold while it runs." : "Standard gravity while it runs."}</p>{powerRow(name)}</>);
      case "mirror": {
        const beyond = world ? exits.filter((x) => x.via === "path" && !x.hidden && !x.needsShip && scene?.areas[x.to]?.kind === "room") : [];
        const peek = (x: Exit) => {
          const room = scene?.areas[x.to];
          if (!room) return;
          const seen = [...room.occupants.map((o) => `${o.count > 1 ? `${o.count} x ` : ""}${o.name} (${o.disposition})`), ...room.ships.map((ship) => ship.name)];
          toast.info(`In the mirror, round the doorway of ${room.name}: ${seen.join(", ") || "nobody"}. (House rule: no check, and they do not see you.)`);
        };
        return box(<>
          <p className="text-gray-300">Held round the edge of a doorway, it shows who is in the next room without your stepping in. The books give a mirror no rules: house rule, no check.</p>
          {beyond.length === 0 ? <p className="text-gray-400">No door here leads to another room.</p> : <div className="flex flex-wrap gap-1">{beyond.map((x) => <Button key={x.to} size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => peek(x)} data-testid="mirror-peek">Look into {world?.areas[x.to]?.name}</Button>)}</div>}
        </>);
      }
      case "clock": {
        const now = clockNow();
        const hour = hourOf(now);
        const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
        const toDawn = Math.round(((7 - hour + 24) % 24) * 60) || 1440;
        const toDusk = Math.round(((18 - hour + 24) % 24) * 60) || 1440;
        const search = world ? pursuitAt(world, now, here?.id) : null;
        const lines = [
          `It is ${clockText(now)}, day ${dayOf(now)}.`,
          toDawn < toDusk ? `Dawn (07:00) in ${hm(toDawn)}.` : `Dusk (18:00) in ${hm(toDusk)}.`,
          world?.heist?.takeoffAt ? `${world.heist.shipName} lifts off in ${hm(Math.max(0, world.heist.takeoffAt - now))}.` : "",
          search ? (search.phase === "coming" ? `The officers arrive in ${hm(search.minutes)}.` : `The search is called off in ${hm(search.minutes)}.`) : "",
        ].filter(Boolean);
        return box(<>
          <ul className="space-y-0.5 text-gray-200" data-testid="clock-report">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="text-gray-400">Keeps exact time and the timers running (house rule; the book: it measures and keeps linear time).</p>
        </>);
      }
      case "dig":
        return box(<p className="text-gray-300">Digs: it serves as the kit for ore and plant finds of the first two tiers (standard and premium), without proficiency. Work a vein or a patch from its card. House rule; the books give a shovel no rules.</p>);
      case "pad":
      case "stylus": {
        const allowed = notesAllowed(carriedNames);
        const notes = (play.notes ?? []) as Note[];
        return box(<NotesPanel notes={notes} allowed={allowed} where={here?.name} onAdd={(t) => { const r = addNote(notes, t, dayOf(clockNow()), here?.name, allowed); if (r.error) return void toast.error(r.error); patchPlay({ notes: r.notes }); }} onDelete={(i) => patchPlay({ notes: notes.filter((_, k) => k !== i) })} />);
      }
      case "record": {
        const recs = (play.recordings ?? []) as Recording[];
        const record = () => {
          if (!world || !here || inCombat || dead) return;
          if (hostiles.length > 0) return void toast.error("Not with hostile eyes on you.");
          const room = hereNow ?? here;
          const rec: Recording = { id: dtId("rec"), areaId: here.id, where: here.name, day: dayOf(clockNow()), people: room.occupants.map((o) => `${o.count > 1 ? `${o.count} x ` : ""}${o.name}`) };
          const limit = Math.max(1, 1 + Math.floor(((character.abilityScores?.intelligence ?? 10) - 10) / 2));
          commitDowntime({
            character: { playState: { ...play, recordings: addRecording(recs, rec) } },
            downtime: { lore: [...downtime.lore.filter((l) => l.where !== here.id || !l.topic.startsWith("Recording of")), { id: dtId("l"), topic: `Recording of ${here.name}`, where: here.id, whereName: here.name }].slice(-limit) },
            days: 0,
            log: [`Recorded ${here.name} with a holorecorder: lore of the place.`],
          });
          saveCampaign(pass(RECORD_MINUTES));
          toast.success(`${here.name} recorded: lore of the place (see Downtime), and the scene is kept.`);
        };
        return box(<>
          <p className="text-gray-300">Record this room ({RECORD_MINUTES} minutes): the scene is kept (the last {RECORD_LIMIT} places) and counts as a piece of lore of the place, spent in Downtime to find what is hidden there. House rule.</p>
          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || !here} onClick={record} data-testid="record-room">Record {here?.name ?? "here"}</Button>
          {recs.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2" data-testid="recording">
              <span>{r.where} <span className="text-gray-400">day {r.day}</span></span>
              <Button size="sm" variant="outline" className="h-5 px-2" onClick={() => toast.info(`${r.where}, day ${r.day}: ${r.people.join(", ") || "nobody"}.`)}>Play</Button>
            </div>
          ))}
        </>);
      }
      case "access":
        return box(<p className="text-gray-300">Opens a lock of DC 15 or less at once, with no check (house rule: the book says only that it grants access to secure areas).</p>);
      // (2026-11-02, the item audit: the plain focus generator did nothing) It is a forcecaster's focus: the chassis its modifications are fitted
      // in (Wretched Hives, Modifiable Items: four slots), which give force powers their bonuses once it is attuned
      case "focus": {
        const fitted = ((play as any).fitted?.[name]?.mods ?? []) as string[];
        const gives = fitted.map((m) => describeEffects(itemFacts?.[m.toLowerCase()]?.effects ?? {})).filter(Boolean);
        return box(<>
          <p className="text-gray-300">A forcecaster's focus: fit focus generator modifications in it (Modify, in the pack; four slots) and attune to it, and they add to your force powers' attacks, save DCs and damage in a fight.</p>
          <p className="text-gray-400" data-testid="focus-gives">{gives.length ? `Fitted: ${gives.join("; ")}${isAttuned(character, name) ? "" : " (attune to it for them to work)"}.` : "Nothing fitted yet."}</p>
        </>);
      }
      case "trace": {
        const calls = world ? tracedCalls(world.pursuit?.reports, (id) => world.areas[id]?.name ?? id, clockNow()) : [];
        return box(<>
          <p className="text-gray-300">Follows a transmission back to where it was made. Calls to security from anywhere in the district are listed with where they come from and when they are put through: get there first to stop them. Without one you only know of the calls made in the room you stand in. House rule.</p>
          {calls.length ? calls.map((c) => <p key={`${c.area}-${c.who}`} className="text-red-300" data-testid="traced-call">{c.who}, in {c.where}: put through in {c.minutes} min.</p>) : <p className="text-gray-400">No call is being made.</p>}
        </>);
      }
      case "teleport":
        return box(<p className="text-gray-300">Used in a fight, from Items (an action): step through a pair of linked portals to a free square in sight within {use.feet} ft., out beside the enemy picked out or away from every enemy; nothing provokes. The book lets anyone pass through the portals until the start of your next turn: not played (no one follows).</p>);
      case "scramble":
        return box(<p className="text-gray-300">Encodes what your commlink sends. While the law is searching, a call to a contact is overheard and tells the search where you are; a scrambled one is not (house rule). A jammer still cuts every call.</p>);
      case "translate": {
        const device = translatorSlots(name);
        const chosen = (play.translators?.[name] ?? []) as string[];
        const protocol = party.some((c) => /protocol|3po|c-3po/i.test(`${c.name} ${c.statBlock ?? ""}`));
        return box(<TranslatorPanel name={name} slots={device || use.languages} chosen={chosen} languages={lookupData.languages as string[]} known={(character.languages ?? []) as string[]} canChange={atPowerSource() || protocol} onChange={(next) => patchPlay({ translators: { ...(play.translators ?? {}), [name]: setLanguages(name, next) } })} />);
      }
      case "extinguisher":
        return box(<p className="text-gray-300">Used in a fight, from Items: a {use.cone}-foot cone of misty air puts out unenhanced fires and blinds (DC {use.dc} Constitution) until the start of their next turn those who fail; one who saves is immune to the mist. {usesLeft(name, use.uses)} of {use.uses} uses left.</p>);
      case "accessory":
        return box(<>
          <p className="text-gray-300">{accessoryText(use.facts)}</p>
          {rating(name) > 0 && powerRow(name)}
          {use.facts.brace?.minutes ? <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => { patchPlay({ tripodSet: !play.tripodSet }); saveCampaign(pass(1)); }}>{play.tripodSet ? "Fold the tripod" : "Set up the tripod (a minute)"}</Button> : null}
          {use.facts.detonator && (() => {
            const det = use.facts.detonator!;
            const pairs = play.paired ?? [];
            const mineNames = Array.from(new Set(carriedNames.filter((n) => { const u = gearOf(n); return u?.kind === "explosive" && u.form === "mine"; })));
            return (
              <div className="space-y-1" data-testid="detonator-pairs">
                <p className="text-gray-300">Paired: {pairs.length ? pairs.join(", ") : "none"} ({pairs.length} of {det.mines}). Pairing takes a minute (the book); a paired mine goes off only to the detonator, within {det.range} ft.</p>
                {mineNames.map((mine) => {
                  const have = carriedNames.filter((n) => n === mine).length;
                  const pairedN = pairs.filter((n) => n === mine).length;
                  return (
                    <div key={mine} className="flex flex-wrap gap-1">
                      {pairedN < have && <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || pairs.length >= det.mines} data-testid={`pair-${mine}`} onClick={() => { patchPlay({ paired: [...pairs, mine] }); saveCampaign(pass(1)); }}>Pair {mine} (a minute)</Button>}
                      {pairedN > 0 && <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`unpair-${mine}`} onClick={() => { const rest = [...pairs]; rest.splice(rest.indexOf(mine), 1); patchPlay({ paired: rest }); }}>Unpair {mine}</Button>}
                    </div>
                  );
                })}
              </div>
            );
          })()}
          {(use.facts.carryFree || use.facts.climb || use.facts.fly || /holster|bandolier|belt|pouch|quiver|vest/i.test(name)) && wearRow(name, "Wear")}
        </>);
      default:
        return null;
    }
  };
  const facts = (name: string) => factsOf(name)?.description || GEAR.texts[name] || "";
  const accessoryText = (a: ReturnType<typeof accessoryOf>) => [
    a.reload && `reloads ${a.reload.families.join(", ")} without an action once a turn`,
    a.draw && "draws the weapon in it without an action",
    a.fly && `a flying speed of ${a.fly} ft.`,
    a.swim && `a swimming speed of ${a.swim} ft.`,
    a.descent && `falls slowed to ${a.descent} ft. a round: no falling damage`,
    a.minutes && `${a.minutes} minute${a.minutes > 1 ? "s" : ""}${a.perCell ? ` a power cell, ${a.maxMinutes} at most` : ""}`,
    a.climb && "a climbing speed equal to your walking speed",
    a.unarmed && `unarmed strikes deal ${a.unarmed.dice} ${a.unarmed.type} more`,
    a.stealth && "advantage on Stealth that relies on sight while it runs",
    a.carryFree && `${a.carryFree.items} light items (up to ${a.carryFree.each} lb) carried without counting toward encumbrance`,
    a.brace && `braces a two-handed blaster: its Strength requirement does not apply${a.brace.prone ? " (prone)" : ""}, speed 0`,
    a.detonator && `sets off up to ${a.detonator.mines} mines paired with it, within ${a.detonator.range} ft.`,
    a.launcher && `fires rockets (${a.launcher.normal}/${a.launcher.long} ft.)`,
  ].filter(Boolean).join("; ") + ".";
  const usePanel = (name: string) => {
    const use = gearOf(name);
    const facts = factsOf(name);
    if (!use) return null;
    const panel = gearPanel(name, use);
    if (panel) return panel;
    if (use.kind === "ammo") {
      const weapons = carriedWeapons(character).filter((w) => !w.natural && ammoKit(w)?.family === use.family && (ammoKit(w)?.max ?? 0) > 0);
      return (
        <div className="mt-1 space-y-1 text-xs" data-testid="ammo-panel">
          <p className="text-gray-300">{riderText(use.rider) || "Plain rounds."} {facts?.description ? "" : ""}</p>
          {weapons.map((w) => {
            const kit = ammoKit(w)!;
            return (
              <div key={w.name} className="flex items-center gap-1">
                <span className="flex-1">{w.name}: {kit.left}/{kit.max} ({(kit.round ?? kit.plain).toLowerCase()})</span>
                <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => loadWeapon(w.name, name)} data-testid="ammo-load">Load it (a minute)</Button>
              </div>
            );
          })}
          {!weapons.length && <p className="text-gray-400">{use.family === "arrow" ? "A bow draws these one at a time in a fight." : "No weapon you carry takes these."}</p>}
          <p className="text-gray-500">In a fight each shot spends a round; reloading is an action or a bonus action (free with an ammo pouch, power belt, bandolier, quiver or feed belt). A weapon never fired comes loaded (house rule).</p>
        </div>
      );
    }
    if (use.kind === "calibrator") {
      const fits = carriedWeapons(character).find((w) => !w.ranged && w.type.toLowerCase().includes(use.weapon));
      return (
        <div className="mt-1 space-y-1 text-xs" data-testid="calibrator-panel">
          <p className="text-gray-300">+{use.damage} damage{use.property ? ` and the ${use.property} property` : ""} on a {use.weapon}, for a minute (the next fight).</p>
          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || !fits} onClick={() => {
            const spent = consume(name);
            saveCharacter({ equipment: spent.equipment, playState: { ...play, buffs: [...(play.buffs ?? []).filter((b) => b.kind !== "collimator"), { name, kind: "collimator", effects: { damage: use.damage, properties: use.property ? [use.property] : [] }, weapon: use.weapon, fight: true }] } });
            toast.success(`${name} applied to your ${fits!.name}: +${use.damage} damage${use.property ? `, ${use.property}` : ""} for the next fight.`);
          }} data-testid="calibrator-apply">{fits ? `Apply to ${fits.name}` : `Wield a ${use.weapon} first`}</Button>
        </div>
      );
    }
    const people: { id: string; label: string }[] = [{ id: "self", label: "you" }, ...party.map((c) => ({ id: c.id, label: c.name }))];
    const text = facts?.description ? <p className="text-gray-400">{facts.description}</p> : null;
    if (use.kind === "tool") return <>{toolPanel(name)}{text}</>;
    if (use.kind === "game") return <div className="mt-1 text-xs text-gray-300">Gaming set: open someone at a table and choose Play, or sit at the house table in a cantina.</div>;
    if (use.kind === "instrument") {
      return (
        <div className="mt-1 space-y-1 text-xs">
          <p className="text-gray-300">{trainedWith(name) ? "You are trained with it." : "You are not trained with it."} Play it for the room: Charisma (Performance) against DC 12 in a cantina, 15 elsewhere; the audience tips. (House rule.)</p>
          <Button size="sm" variant="outline" disabled={inCombat || dead} onClick={() => perform(name)} data-testid="perform">Play for the room (1 hour)</Button>
        </div>
      );
    }
    if (use.kind === "heal" || use.kind === "repair" || use.kind === "stabilize" || use.kind === "antidote" || use.kind === "substance" || use.kind === "vitapac") {
      const droid = use.kind === "repair" || (use.kind === "stabilize" && use.target === "droid");
      return (
        <div className="mt-1 space-y-1 text-xs" data-testid="use-panel">
          {text}
          {use.kind === "substance" && <p className="text-yellow-300">A high waits for your next check or fight; a low follows (a Wisdom save), then a Constitution save against addiction. Addiction level {addictionLevel}.</p>}
          <div className="flex flex-wrap gap-1">
            {people.filter((p) => (use.kind === "substance" || use.kind === "antidote" || use.kind === "vitapac" ? p.id === "self" : droid ? p.id !== "self" : true)).map((p) => (
              <Button key={p.id} size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => useOn(name, p.id)} data-testid={`use-on-${p.id}`}>
                {p.id === "self" ? "Use on yourself" : `Use on ${p.label}`}
              </Button>
            ))}
            {people.length === 1 && droid && <span className="text-gray-400">It is for a droid or construct companion.</span>}
          </div>
        </div>
      );
    }
    if (use.kind === "poison") return <div className="mt-1 text-xs space-y-1">{text}<Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => coatWeapon(name)}>Coat your weapon</Button></div>;
    if (use.kind === "explosive") {
      return (
        <div className="mt-1 text-xs space-y-1">
          {text}
          <p className="text-gray-300">{use.form === "grenade" || use.form === "detonator" ? "Thrown in a fight (Items, in the combat panel)." : use.form === "mine" ? "Set where you stand in a fight (Items, in the combat panel): it arms at the start of your next turn and goes off for anyone but the party who comes within its radius, or to a remote detonator it was paired with. Also blows a locked door." : "Set against a locked door to blow it (Forcing a door)."} Radius {use.radius} ft., DC {use.dc} {use.save}{use.damage.length ? `, ${use.damage.map((d) => `${d.dice} ${d.type}`).join(" and ")}` : ""}.</p>
        </div>
      );
    }
    if (use.kind === "scout") {
      return (
        <div className="mt-1 text-xs space-y-1">
          {text}
          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || !world || !here} onClick={() => scout()} data-testid="scout">Scout the buildings in sight</Button>
        </div>
      );
    }
    if (use.kind === "jammer") {
      const on = (play.jammerUntil ?? 0) > clockNow();
      return (
        <div className="mt-1 space-y-1 text-xs">
          {text}
          <p className="text-gray-300">{on ? `Running for ${Math.round((play.jammerUntil! - clockNow()))} more minutes: no alarm goes up.` : "Switch it on for an hour (house rule): comms in this district are jammed, so no call reaches security or goes out, and no alarm goes up through the building."}</p>
          <Button size="sm" variant="outline" className="h-6 px-2" disabled={on || inCombat || dead} onClick={() => saveCharacter({ playState: { ...play, jammerUntil: clockNow() + 60 } })}>Switch it on</Button>
        </div>
      );
    }
    if (use.kind === "data") {
      return (
        <div className="mt-1 space-y-1 text-xs" data-testid="data-panel">
          {text}
          <p className="text-gray-300">
            {use.form === "chip" ? `Crack it (Intelligence, a slicer's kit, DC ${use.dc}; +5 without one): credits.` : use.form === "card" ? "Read it on a datapad, wristpad or holocomm (Intelligence, DC 12): lore of a place, a blueprint or credits." : use.form === "cron" ? `Crack it (Intelligence, DC ${use.dc}): lore, a blueprint or credits.` : use.form === "blueprint" ? `Learn it (Intelligence with the right tools, DC ${use.dc}, an hour): the blueprint of an item of ${(use.rarity ?? "standard").toLowerCase()} rarity; a miss waits 24 hours (the book).` : "Open it with the Force (Wisdom, DC 15): lore or a blueprint."}${use.form === "blueprint" ? "" : " Ten minutes; house rule."}
          </p>
          <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid="read-data" onClick={() => readData(name, use)}>{use.form === "chip" ? "Crack it" : "Read it"}</Button>
        </div>
      );
    }
    if (use.kind === "call") {
      const day = dayOf(useClock.getState().minutes);
      const allied = downtime.contacts.filter((c) => c.kind === "allied");
      return (
        <div className="mt-1 space-y-1 text-xs" data-testid="call-panel">
          {text}
          <p className="text-gray-300">Call an allied contact (30 miles; house rule): they tell you what is kept at a place near them, once a day each. Contacts are made in Downtime.{(play.jammerUntil ?? 0) > clockNow() ? " Your comm is jammed: no call goes out." : ""}</p>
          {allied.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2">
              <span>{c.name} <span className="text-gray-400">{c.whereName}</span></span>
              <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || (play.called?.[c.id] ?? -1) === day || (play.jammerUntil ?? 0) > clockNow()} data-testid={`call-${c.id}`} onClick={() => callContact(c.id)}>Call</Button>
            </div>
          ))}
          {!allied.length && <p className="text-gray-400">No allied contacts yet.</p>}
        </div>
      );
    }
    if (use.kind === "beacon") return <div className="mt-1 space-y-1 text-xs">{text}<p className="text-gray-300">Left on a ship from its card on the map; where it flies is then listed under your companions.</p></div>;
    return <div className="mt-1 text-xs text-gray-300">{text}{use.kind === "bolt" ? <p>Fitted to a powered-down droid from its card.</p> : use.kind === "binders" ? <p>Restrains a Small or Medium creature (DC {use.dc} Strength or Dexterity save).</p> : use.kind === "spike" ? <p>Spent automatically to reroll a failed {use.tool.toLowerCase()} check on a lock.</p> : use.kind === "ram" ? <p>Forcing a locked door gives +{use.bonus}, and advantage with a helper.</p> : use.kind === "cutter" ? <p>Cuts a locked door open in ten minutes for each 5 of its DC.</p> : null}</div>;
  };

  // ---- Information gear (house rules; the books give a datapad and a commlink no numbers): a
  // credit chip is cracked (DC 15 with a slicer's kit, the book's), a datacard is read on a datapad,
  // wristpad or holocomm, a datacron cracked like a chip, a holocron answers the Force-sensitive.
  // What they hold: credits, the lore of a place (kept in the downtime state; spend it there), or a
  // blueprint. A commlink calls an allied contact for a tip, once a day each.
  const randomPlace = () => {
    if (!world) return undefined;
    const rooms = Object.values(world.areas).filter((a) => a.kind === "room" && a.id !== here?.id);
    return rooms.length ? rooms[Math.floor(Math.random() * rooms.length)] : undefined;
  };
  const readData = async (name: string, use: Extract<GearUse, { kind: "data" }>) => {
    if (!world || inCombat || dead) return;
    if (use.form === "blueprint" && (play.blueprintUntil ?? 0) > clockNow()) return speed("A failed try waits 24 hours before the next (the book).");
    if (use.form === "card" && !carries(/^(datapad|wristpad|holocomm)/i)) return speed("A datacard is read on a datapad, a wristpad or a holocomm.");
    if (use.form === "holocron" && !(character.forcePowers ?? []).length) return speed("A holocron answers only to the Force.");
    const kit = (character.equipment ?? []).find((n: string) => /^slicer's kit$/i.test(n)) as string | undefined;
    const ability = use.form === "holocron" ? ["wisdom"] : ["intelligence"];
    const trained = use.form === "holocron" ? false : use.form === "card" ? !!kit && trainedWith(kit) : !!kit && trainedWith(kit);
    // A chip or a datacron is cracked with the kit; without one the attempt is at DC +5 (house rule)
    const dc = use.dc + (use.form === "chip" || use.form === "cron" ? (kit ? 0 : 5) : 0);
    const ok = await abilityCheck(`${name}`, dc, ability, trained);
    if (cancelledCheck.current) return;
    // A blueprint takes an hour (the book), the rest ten minutes; a blueprint missed waits a day before the next try
    const time = pass(use.form === "blueprint" ? 60 : 10);
    if (!ok) {
      if (use.form === "blueprint") patchPlay({ blueprintUntil: clockNow() + 24 * 60 });
      return void saveCampaign(time);
    }
    const what = readOutcome(use.form, die(100));
    const spent = consume(name);
    const changes: Record<string, any> = { equipment: spent.equipment };
    if (what === "credits") {
      const amount = readCredits(die(6) + die(6), level);
      changes.credits = (character.credits ?? 0) + amount;
      saveCharacter(changes);
      toast.success(`${name}: ${money(amount)} drawn.`);
    } else if (what === "lore") {
      const place = randomPlace();
      if (!place) return void saveCampaign(time);
      commitDowntime({ character: changes, downtime: { lore: [...downtime.lore, { id: dtId("l"), topic: `${name}: what is kept at ${place.name}`, where: place.id, whereName: place.name }].slice(-Math.max(1, 1 + Math.floor(((character.abilityScores?.intelligence ?? 10) - 10) / 2))) }, days: 0, log: [`${name} read: lore of ${place.name}.`] });
      toast.success(`${name}: you learn what is kept at ${place.name} (see Downtime, lore).`);
    } else {
      // (a blueprint item is of its own rarity; a find by the level's)
      const rarity = use.form === "blueprint" && use.rarity ? use.rarity.toLowerCase() : blueprintRarity(level, die(100));
      const pool = blueprintPool(Object.values(itemFacts ?? {}), rarity, downtime.blueprints);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (!pick) return void saveCampaign(time);
      commitDowntime({ character: changes, downtime: { blueprints: [...downtime.blueprints, pick.name] }, days: 0, log: [`${name} read: the blueprint of ${pick.name}.`] });
      toast.success(`${name}: the blueprint of ${pick.name} (${rarity}).`);
    }
    saveCampaign(time);
  };
  const callContact = (id: string) => {
    const contact = downtime.contacts.find((c) => c.id === id);
    const day = dayOf(useClock.getState().minutes);
    if (!contact || !world || inCombat || dead) return;
    if ((play.called?.[id] ?? -1) === day) return speed(`${contact.name} has nothing new today.`);
    const rooms = Object.values(world.areas).filter((a) => a.kind === "room" && (a.id === contact.where || a.parentId === contact.where || world.areas[a.parentId ?? ""]?.parentId === contact.where));
    const place = rooms.length ? rooms[Math.floor(Math.random() * rooms.length)] : randomPlace();
    if (!place) return;
    commitDowntime({
      character: { playState: { ...play, called: { ...(play.called ?? {}), [id]: day } } },
      downtime: { lore: [...downtime.lore, { id: dtId("l"), topic: `${contact.name} on ${place.name}`, where: place.id, whereName: place.name }].slice(-Math.max(1, 1 + Math.floor(((character.abilityScores?.intelligence ?? 10) - 10) / 2))) },
      days: 0,
      log: [`${contact.name} (${contact.whereName}) tipped you off about ${place.name} over the commlink.`],
    });
    toast.success(`${contact.name} tells you what is kept at ${place.name}.`);
    // While the law searches the district a plain call is overheard and tells the search where the party is (house rule); a scrambled one is not
    const searching = !!world && !!here && pursuitAt(world, clockNow(), here.id)?.here && pursuitAt(world, clockNow(), here.id)?.phase === "searching";
    if (searching && world?.pursuit && callOverheard(true, (character.equipment ?? []) as string[])) {
      saveCampaign({ galaxyMap: { ...world, pursuit: { ...world.pursuit, known: here!.id } } });
      toast.warning("The call was overheard: the search knows where you are. A pocket scrambler would have kept it secret. (House rule.)");
    }
  };

  // Macrobinoculars: who is on watch at the buildings round about, from where the party stands
  const scout = () => {
    if (!world || !here) return;
    const settlement = world.areas[berthOf(world, here.id)];
    const buildings = settlement ? childrenOf(world, settlement.id).filter((a) => a.kind === "building") : [];
    const lines = buildings.map((b) => {
      const rooms = childrenOf(world, b.id).filter((r) => r.kind === "room");
      if (!rooms.length) return `${b.name}: nobody has been inside; you see only its walls`;
      const armed = rooms.flatMap((r) => r.occupants).filter((o) => o.disposition === "hostile" && o.hitPoints).reduce((n, o) => n + o.count, 0);
      const gate = rooms.find((r) => r.gateway)?.occupants.filter((o) => o.role === "guard").reduce((n, o) => n + o.count, 0) ?? 0;
      return `${b.name}: ${gate ? `${gate} on the door` : "nobody on the door"}${armed ? `, ${armed} armed and hostile inside` : ""}`;
    });
    toast.info(`Through the macrobinoculars: ${lines.join("; ") || "nothing of interest"}.`);
  };

  return {
    usePanel,
  };
}
