// How a fight begins: what the character, the companions and the foes bring to it, and each kind of fight (a room's, a gang's, on the road, at sea, a bout in the pit).
import { useCombat, isMine, speedFactor, type Combatant } from "@/lib/stores/useCombat";
import { type Unit, avgDice, blastOf, monstrous, blankUnit, SHOOT, braceOf, bladeOf, gunOf, extraAttackShare, type Rider, opticOf, type RtPower, type FightGear, type FoeKit, type FoeBlast, type PlayMode } from "@shared/logic/shooter";
import { fistsOf } from "@/components/Map/interiors/saberplay";
import { usePartyLook } from "@/components/Map/models";
import { modifier, secondPool, hashString, type PlayState } from "@/components/Play/playState";
import { realtimeFeatures, realtimePowers } from "@/lib/sw5e/realtimePowers";
import { combatFeatures, carriedWeapons, equippedNow, classColumnTotal, featureSpeeds, featureResist, featureImmune, featureVulnerable, featureSaveEdges, equippedOf, levelInClass } from "@/lib/sw5e/characterCalculation";
import { useCoop } from "@/lib/coop";
import { useShoot } from "@/components/Map/interiors/shoot";
import { useRef } from "react";
import { type FightFacts, ammoFamilyOf, ammoItemFamily, PLAIN_ROUND, GENERATOR_SHOTS, reloadOf, type AmmoRider, ammoRider, accessoryOf, stealthMode, climbGearOf, waterSpeed, rigidDex, tierBonus, type PowerBonus, type Occupant, statBlockOccupant, waterwayOf, isWaterCraft, trailOf, openAir, districtArena, skirmishGround, ALERT, districtFront, type Area, exposedRooms, watchersOf, levelsArena, type Companion, EXPLOSIVE_CONDITION_ROUNDS, hitDieOfSize, fightFactsOf, type StatCasting, statProfile, type World, type ItemFacts, type EnvHazard, type Boon, type DowntimeState, type Exit, type Ride, type RoadAmbush, type PartyVehicle, type GearUse, type Fitted, type ShipPart, type Supplies, type exposure } from "@shared/logic";
import { calculateArmorClass, powerEffect, powerMotion, castingStats, powerCost, motionSummary, describedOutcome, powerMark } from "@/lib/sw5e/rules";
import type { Sw5eMonster } from "@shared/data";
import type { PitSummary } from "@/components/Map/PitArena";
import { toast } from "sonner";
import { usePartySpot, whereNow } from "@/components/Map/LocalMap";
import { useQuery } from "@tanstack/react-query";
import type { CombatItemOption } from "@/components/Combat/PlayCombat";
import powerData from "@shared/data/sw5e/powers.json";
import type { NemesisRecord } from "@shared/logic/nemesis";
import monsterData from "@shared/data/sw5e/monsters.json";
import type { Character } from "@/lib/stores/useCharacter";
import type { Arena } from "@/lib/stores/useCombat";
import type { Load, SuitFacts } from "@shared/logic/gear";
import type { District } from "@shared/logic/districts";
import type { Note, Recording } from "@shared/logic/comms";

export interface UseFightStartNeeds {
  initiateCombat: (player: Character, enemies: Omit<Combatant, "isPlayer">[], weapons?: Partial<Combatant>, surprise?: boolean, arena?: Arena, playerAt?: { x: number; y: number; }, allies?: Omit<Combatant, "isPlayer">[]) => void;
  playMode: PlayMode;
  latestWorld: () => World | undefined;
  world: World | null;
  beasts: Companion[];
  character: any;
  play: PlayState;
  shooterAt: React.MutableRefObject<string | null>;
  hereId: string | null;
  campaignId: string | undefined;
  itemFacts: Record<string, ItemFacts> | undefined;
  factsOf: (name: string) => any;
  level: number;
  wornTraits: () => { stealthAdvantage: boolean; stealthDisadvantage: boolean; speed: number; absorb: number; regulated: boolean; rigid: boolean; reactive: number; avoidant: number; insulated: number; imbalanced: boolean; shield: number; notes: string[]; };
  running: (n: string) => boolean;
  loadNow: () => Load;
  skilled: (skill: string) => any;
  hpCap: (tired?: number) => number;
  wearingNow: string[];
  suitFacts: (n: string) => SuitFacts | undefined;
  exposures: { hazard: EnvHazard; safe: boolean; by?: string; breathing?: boolean; deadly?: boolean; why: string; }[];
  tierOf: (name: string, base: number) => number;
  weaponFits: (boon: Boon) => boolean;
  addictionLevel: number;
  riding: Companion | undefined;
  knownPowers: any[];
  powerFacts: (name: string) => any;
  rangeFeet: (text?: string) => number | undefined;
  equipmentData: any[];
  pitPending: React.MutableRefObject<any[] | null>;
  lastSavedHp: React.MutableRefObject<number | null>;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  pitBase: React.MutableRefObject<{ credits: number; equipment: string[]; }>;
  inCombat: boolean;
  fightArea: React.MutableRefObject<string | null>;
  fightAreas: React.MutableRefObject<string[]>;
  setPitOpen: React.Dispatch<React.SetStateAction<boolean>>;
  pitFrom: React.MutableRefObject<string | null>;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  commitDowntime: (what: { character?: Record<string, any>; downtime: Partial<DowntimeState>; days: number; log?: string[]; renown?: number; lived?: number; act?: string; }) => void;
  roadHit: { exit: Exit; ride: Ride; a: RoadAmbush; riders: Occupant[]; seed: number; chase?: boolean; } | null;
  setRoadHit: React.Dispatch<React.SetStateAction<{ exit: Exit; ride: Ride; a: RoadAmbush; riders: Occupant[]; seed: number; chase?: boolean; } | null>>;
  here: Area | null;
  vehicles: PartyVehicle[];
  travel: (exit: Exit, chosen?: Ride, cleared?: boolean) => undefined;
  roadPending: React.MutableRefObject<{ from: string; riders: Occupant[]; who: string; } | null>;
  roadFightRef: React.MutableRefObject<{ riders: Occupant[]; who: string; } | null>;
  lastSavedPoints: React.MutableRefObject<number | null>;
  lastSavedOther: React.MutableRefObject<number | null>;
  lastSavedUses: React.MutableRefObject<string | null>;
  fightBegun: React.MutableRefObject<boolean>;
  fighterNow: () => any;
  party: Companion[];
  districtHere: District | undefined;
  autoFought: React.MutableRefObject<string | null>;
  alert: number;
  setWatch: (level: number, pass?: boolean) => void;
  cameFrom: string | null;
  hostiles: Occupant[];
  gearOf: (name: string) => GearUse | undefined;
  usesLeft: (name: string, uses?: number) => number | undefined;
  isOrganic: (c: { creature?: string; }) => boolean;
  speed: (what: string) => string | number;
  healFor: (who: "self" | Companion, max?: boolean, dice?: number) => number;
  consume: (name: string, uses?: number) => { equipment: string[]; charges: Record<string, number>; };
  takeSubstance: (name: string, use: Extract<GearUse, { kind: "substance"; }>, state: PlayState) => { state: { addiction: number; substance: { name: string; ability: string | undefined; pool: "force" | "tech" | undefined; phase: "high"; ends: number; lowMinutes: number; boost: number; reduce: number; temp: string | undefined; wisdomDc: number; constitutionDc: number; die: number; }; lastSubstance: number; afloat?: string; charges?: Record<string, number>; toolPicks?: Record<string, string | undefined>; hold?: Record<string, { open: Record<string, number>; hidden: Record<string, number>; }>; boon?: Boon; poison?: { dice: string; dc: number; }; protectedUntil?: number; debt?: number; jammerUntil?: number; loopUntil?: number; tracked?: { id: string; name: string; }[]; featureUses?: Record<string, number>; attuned?: string[]; sides?: Record<string, string>; buffs?: { name: string; kind: string; effects: any; weapon?: string; fight?: boolean; until?: number; }[]; augments?: { name: string; parts: string[]; prosthesis?: boolean; }[]; fitted?: Record<string, Fitted & { crystalMax?: string; }>; tinkerUntil?: number; called?: Record<string, number>; shipParts?: ShipPart[]; loads?: Record<string, { left: number; round?: string; }>; tripodSet?: boolean; supplies?: Supplies; wearing?: string[]; air?: Record<string, number>; running?: Record<string, number>; charge?: Record<string, number>; exposure?: { areaId: string; kinds: string; since: number; last: number; hours: number; }; encumbrance?: "variant" | "basic"; hidden?: Record<string, number>; paired?: string[]; blueprintUntil?: number; notes?: Note[]; recordings?: Recording[]; translators?: Record<string, string[]>; firstAttack?: boolean; firstCheck?: string[] | "any"; }; changes: Record<string, any>; note: string; };
  clockNow: () => number;
  hitDie: number;
  fightItems: { source: string; fight: FightFacts; }[];
}

export function useFightStart({
  initiateCombat, playMode, latestWorld, world, beasts, character, play, shooterAt, hereId, campaignId, itemFacts, factsOf, level, wornTraits, running,
  loadNow, skilled, hpCap, wearingNow, suitFacts, exposures, tierOf, weaponFits, addictionLevel, riding, knownPowers, powerFacts, rangeFeet,
  equipmentData, pitPending, lastSavedHp, saveCharacter, pitBase, inCombat, fightArea, fightAreas, setPitOpen, pitFrom, saveCampaign, commitDowntime,
  roadHit, setRoadHit, here, vehicles, travel, roadPending, roadFightRef, lastSavedPoints, lastSavedOther, lastSavedUses, fightBegun, fighterNow,
  party, districtHere, autoFought, alert, setWatch, cameFrom, hostiles, gearOf, usesLeft, isOrganic, speed, healFor, consume, takeSubstance, clockNow,
  hitDie, fightItems,
}: UseFightStartNeeds) {
  // A fight on the walkable map: turn by turn on the tabletop, and in the shooter mode in real time on this same map (interiors/Shooter.tsx).
  // The combatants are made as ever (so that the end of the fight settles loot, experience, ammunition, companions and nemeses the same way);
  // the shooter then plays them. `origin` is where the fight's squares start on the map's grid (a room's are relative to the room).
  const startFight = (player: any, enemies: any[], kit: any, surprise: boolean, arena: any, at: { x: number; y: number } | undefined, allies: any[], origin = { x: 0, y: 0 }) => {
    initiateCombat(player, enemies, kit, surprise, arena, at, allies);
    if (playMode !== "shooter") return;
    const me = useCombat.getState().combatants.find(isMine);
    if (!me) return;
    const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
    const spot = (c: any) => ({ x: c.x === undefined ? NaN : c.x + origin.x + 0.5, y: c.y === undefined ? NaN : c.y + origin.y + 0.5 });
    const asUnit = (c: any): Unit => {
      const ranged = !!c.rangedAttacker;
      const text = `${c.name} ${c.role ?? ""}`;
      // The stat block's own attack of that kind: its damage type, what the hit adds (extra dice, a save's damage), and the conditions it brings
      const own = (c.profile?.attacks ?? []).find((x: any) => !!x.ranged === ranged);
      const dmg = Math.max(1, avgDice(c.damageDice ?? "1d4") + avgDice(own?.extra?.dice) + avgDice(own?.save?.damage));
      const rider = own?.save?.conditions?.length ? blastOf(own.name, { radius: 0, damage: [], conditions: own.save.conditions, rounds: own.save.rounds }) : undefined;
      const organic = !/droid|construct/i.test(c.creature ?? "");
      // (a monster fights with what it is: its shot is spat or flung, named for the stat block's attack, never a blaster; shooter.ts monstrous)
      const beast = monstrous(c);
      const nem = String(c.id).startsWith("nem-") ? (latestWorld() ?? world)?.nemeses?.records[String(c.id)] : undefined;
      return blankUnit({
        id: String(c.id), name: c.name, side: c.ally ? "ally" : "foe", ...spot(c), hp: c.hp, maxHp: c.maxHp, ac: c.armorClass ?? 10,
        speed: clamp(((c.speed ?? 30) / 30) * 4, 1.5, 6.5), bonus: c.attackBonus ?? 2, volley: clamp(c.profile?.multiattack?.length ?? 1, 1, 3), reach: Math.max(1, (c.reach ?? 5) / 5),
        leader: c.leader, gang: c.gang,
        // stands its ground: a leader, a nemesis, a soldier or hunter or the like; the rest run at a fifth of their hit points
        brave: !!c.leader || !!nem || /soldier|trooper|guard|officer|hunter|mercenary|assassin|jedi|sith|inquisitor|knight|captain|marauder|droid|beast|wildlife/i.test(text),
        // (and a gun is named for the stat block's attack too, so that its shots look like that weapon's, a sniper's or an ion carbine's and not
        // every foe's the same blaster bolt: weapons.ts shotLookOf, 2026-12-06)
        gun: ranged ? { name: beast ? own?.name ?? "Spit" : own?.name ?? c.rangedWeapon ?? "Blaster", damage: dmg, type: (own?.damageType ?? "energy").toLowerCase(), interval: 1, auto: false, range: (c.range?.[0] ?? 80) / 5, long: (c.range?.[1] ?? 320) / 5, mag: 99, left: 99, reserve: 0, spent: 0, reload: 1 } : undefined,
        blade: ranged ? undefined : { name: c.name, damage: dmg, type: (own?.damageType ?? "kinetic").toLowerCase(), saber: /lightsaber|sith|jedi|inquisitor|dark side/i.test(text), ...(/unarmed|fist|punch/i.test(own?.name ?? "") ? { bare: true, push: SHOOT.balance.fists[fistsOf(c.species, c.name)] } : {}) },
        // What the rules add: resistances, vulnerabilities, immunities and condition immunities, regeneration, and what it carries
        // (a monster nemesis comes back hardened against what the party hurt it with: nemesis.ts learnKit)
        resist: [...(c.resist ?? c.profile?.resistances ?? []), ...(nem?.adapted ?? [])], vulnerable: c.vulnerable ?? c.profile?.vulnerabilities, immune: c.immune ?? c.profile?.immunities,
        condImmune: c.conditionImmune ?? c.profile?.conditionImmunities, regen: c.profile?.traits?.find((t: any) => t.kind === "regeneration")?.amount,
        droid: !organic, small: !/large|huge|gargantuan/i.test(c.size ?? ""), huge: /huge|gargantuan/i.test(c.size ?? ""), brace: braceOf(c.size, c.abilities?.strength ?? c.profile?.abilities?.strength), ...(rider ? { rider } : {}), ...(beast ? { natural: true } : {}),
        // (a companion uses its stat block's specials too: batch G, 2026-11-16; what a nemesis learned is the foe's only)
        kit: foeKit(c, c.ally ? undefined : nem), caller: !c.ally && callsForHelp(c),
        ...casterOf(c),
      });
    };
    // (bare hands push by their style: a Wookiee's more, a Noghri's less)
    const bareHands = (blade: ReturnType<typeof bladeOf>) => { const look = usePartyLook.getState(); return blade && { ...blade, bare: true, push: SHOOT.balance.fists[fistsOf(look.species, "", look.forms)] }; };
    const unarmed = kit.unarmed ? { meleeWeapon: kit.unarmed.name, meleeDice: kit.unarmed.dice, meleeDamage: kit.unarmed.damage, meleeType: kit.unarmed.type, meleeExtra: kit.unarmed.extra } : {};
    const belt = fightGear();
    const gun = gunOf(kit);
    if (gun) {
      // A launcher fires the grenades carried; a round that bursts (a rocket, a missile) bursts where its bolt stops; a bipod or tripod steadies a two-handed gun
      if (/grenade launcher/i.test(gun.name)) Object.assign(gun, { launcher: true, mag: 1, left: 1, reserve: 99, cells: false, reload: 1.6 });
      const rider = kit.ammo?.riders?.[kit.ammo.round ?? ""];
      if (rider?.burst) gun.burst = blastOf(kit.ammo!.round!, { radius: rider.burst.radius, damage: [{ dice: rider.burst.dice, type: rider.burst.type }], conditions: rider.condition ? [rider.condition] : [], rounds: rider.rounds, ...(rider.fire ? { fire: rider.fire } : {}) });
      else if (rider?.fire) gun.burst = blastOf(kit.ammo!.round!, { radius: rider.fire.radius, damage: [{ dice: rider.fire.dice, type: "fire" }], lingers: true, fireDice: rider.fire.dice });
      gun.brace = !!kit.bipod || !!kit.braced;
    }
    const party: Unit = blankUnit({
      id: "me", name: me.name, side: "player", ...spot(me), hp: me.hp, maxHp: me.maxHp, ac: me.armorClass ?? 10, mode: "engage",
      gun, blade: bladeOf({ ...kit, meleeExtra: me.meleeExtra }) ?? bareHands(bladeOf(unarmed)),
      // (in the saddle: at the mount's pace, which is a target of its own)
      ...(me.mounted && me.mounted.hp > 0 ? { mount: { id: me.mounted.id, name: me.mounted.name, creature: beasts.find((b) => b.id === me.mounted!.id)?.creature, size: me.mounted.size, hp: me.mounted.hp, maxHp: me.mounted.maxHp, ac: me.mounted.ac, pace: clamp(me.mounted.speed / 30, 0.5, 2), lift: 0.6, dex: me.saves?.dexterity ?? modifier(me.abilities?.dexterity) } } : {}),
      // The sheet's own: armour that takes damage off, a sealed suit's resistances and immunities, a barrier's temporary hit points, a dose of
      // poison already on the blade, a substance's high
      absorb: me.armorProps?.absorb || kit.armorProps?.absorb || undefined, resist: me.resist ?? kit.resist, vulnerable: me.vulnerable ?? kit.vulnerable, condImmune: me.conditionImmune ?? kit.conditionImmune, brace: braceOf(me.size, me.abilities?.strength), temp: me.tempHp ?? kit.tempHp ?? 0,
      ...(kit.boons?.poison ? { venom: avgDice(kit.boons.poison.dice) } : {}),
      // (over capacity, 5 feet a round at the table: in real time a third of the pace, so that the fight can still be left)
      laden: clamp(((me.speed ?? 30) / (Number(character.speed) || 30)) * speedFactor(me), 0.33, 1),
      ...(kit.high && !kit.high.low ? { high: { t: 60, temp: avgDice(kit.high.temp), every: 0 } } : {}),
    });
    fightWithItems(party, kit);
    // (2026-11-16, batch G) The class features and maneuvers in real time, read from their texts (realtimeFeatures): those used go on the belt,
    // the rest are the party's own (extra attacks as more on each shot and blow, evasion, extra dice once a turn, a reaction)
    const feats = realtimeFeatures(combatFeatures(character), play.featureUses ?? {});
    belt.push(...feats.gear);
    if (feats.evade) party.evade = true;
    if (feats.knack.extra || feats.knack.react) party.knack = feats.knack;
    const share = extraAttackShare(feats.attacks);
    if (share > 1 && party.gun) party.gun.damage *= share;
    if (share > 1 && party.blade) party.blade = { ...party.blade, damage: party.blade.damage * share };
    for (const g of belt) if (g.rest) restGear.current[g.name] = g.rest;
    const others = useCombat.getState().combatants.filter((c) => !c.isPlayer && c.hp > 0);
    // Help a foe with a comlink can call (house rule: SHOOT.backup): up to two more of the weakest of them, waiting off the map
    const callers = others.filter((c) => !c.ally && callsForHelp(c));
    const weakest = [...others].filter((c) => !c.ally && !c.leader && !String(c.id).startsWith("nem-")).sort((a, b) => a.maxHp - b.maxHp)[0];
    const backup: Unit[] = callers.length && weakest && !pitBout.current ? Array.from({ length: Math.min(2, 1 + Math.floor(others.length / 3)) }, (_, i) => ({ ...asUnit({ ...weakest, hp: weakest.maxHp, leader: false }), id: `backup-${i}`, name: `${weakest.name} (backup)`, reserve: true, caller: false })) : [];
    shooterAt.current = hereId;
    useCombat.getState().beginRealtime();
    // (in a co-op game the fight is the server's, shared by everyone in the place: server/coop.ts "The shared fight")
    const co = useCoop.getState();
    const shared = co.status === "on" && co.me && co.campaignId === Number(campaignId) && hereId ? { area: hereId, me: co.me } : undefined;
    useShoot.getState().begin({
      ...(shared ? { shared } : {}),
      units: [party, ...others.map(asUnit), ...backup],
      meta: Object.fromEntries([...others.map((c) => [String(c.id), { role: c.role, species: c.species, creature: c.creature, size: c.size }]), ...backup.map((u) => [u.id, { role: weakest!.role, species: weakest!.species, creature: weakest!.creature, size: weakest!.size }])]),
      seed: Math.floor(Math.random() * 1e9), surprise, gear: belt,
      // The powers the character knows that a real-time fight can play (keys 1 to 4), read from their texts, and the points to cast them with
      powers: realtimePowers([...(character?.forcePowers ?? []), ...(character?.techPowers ?? [])], Number(character?.level) || 1, character?.abilityScores).map((w) => ({ ...w, ...(w.tradition === "force" && (character as any)?.itemForceDamage && w.kind === "damage" ? { damage: w.damage + (character as any).itemForceDamage } : {}) })),
      points: me.powerPoints ?? character?.currentForcePoints ?? 0,
      ...(me.otherKind ? { points2: me.otherPoints ?? 0, tradition2: me.otherKind } : {}),
    });
  };

  // What the items in use do in a real-time fight (2026-11-03; shared/logic FightFacts, read from their texts; house rules where the books' turns
  // do not exist here): the modifications on the gun and the blade ride on its shots and blows (more dice, an opener, a resistance ignored, a
  // slow, a quickening, a chain, a cone, a shove: the last three once a rest), more range, a quicker reload, a scope, an enhanced launcher's
  // dice, less kick from a recoil dampener; a blade on a blaster or a blaster in a hilt when there is no other; unarmed strikes of an arm;
  // the defences of armour and augments (half from bursts, once to 1 hit point, no criticals, kinetic and energy cut while temporary hit
  // points last, the bioenhancement's hit points as temporary ones at the start: house rule, a hood's first moments, a respirator); points back
  // on a kill; what a focus or wristpad adds to powers, and its subroutines; the senses (truesight, a far eye's zoom, hearing, a light)
  const restGear = useRef<Record<string, "short" | "long">>({});
  const fightWithItems = (party: Unit, kit: any) => {
    const items: { source: string; fight: FightFacts }[] = (character as any)?.itemFight ?? [];
    const uses = play.featureUses ?? {};
    const level = Number(character?.level) || 1;
    const prof = Number(character?.proficiencyBonus) || 2 + Math.floor((level - 1) / 4);
    const unused = (item: string, rest: "short" | "long") => !(uses[`${rest === "short" ? "item~" : "item:"}${item}`] > 0);
    const rests: Record<string, "short" | "long"> = {};
    const on = (weapon?: string) => (weapon ? items.filter((x) => x.source === weapon || x.source.startsWith(`${weapon}: `)) : []);
    const once: Record<string, boolean> = {};
    const riderOf = (list: typeof items): Rider | undefined => {
      const r: Rider = {};
      for (const { source, fight: f } of list) {
        const item = source.split(": ").pop()!;
        if (f.extra) r.extra = { damage: (r.extra?.damage ?? 0) + avgDice(f.extra.dice), type: r.extra?.type ?? f.extra.type };
        if (f.opener) r.opener = { damage: avgDice(f.opener.dice), type: f.opener.type };
        if (f.pierce) r.pierce = [...(r.pierce ?? []), ...f.pierce];
        if (f.maser) r.maser = true;
        if (f.slowOnHit) r.slow = Math.max(r.slow ?? 0, f.slowOnHit / 30);
        if (f.hasteOnHit) r.haste = f.hasteOnHit / 30;
        if (f.critFollow) r.critFollow = true;
        if (f.doubles) r.doubles = f.doubles;
        const spare = (rest: "short" | "long") => { rests[item] = rest; if (unused(item, rest)) once[item] = true; return unused(item, rest); };
        if (f.chain && spare(f.chain.rest)) r.chain = { squares: f.chain.feet / 5, item };
        if (f.burstOnHit && spare(f.burstOnHit.rest)) r.burst = { damage: avgDice(f.burstOnHit.dice), type: f.burstOnHit.type, cone: f.burstOnHit.cone / 5, item };
        if (f.shoveOnHit && spare(f.shoveOnHit.rest)) r.shove = { squares: f.shoveOnHit.feet / 5, prone: f.shoveOnHit.prone, item };
      }
      return Object.keys(r).length ? r : undefined;
    };
    const gunItems = on(kit.rangedWeapon);
    const bladeItems = on(kit.meleeWeapon);
    const g = party.gun;
    if (g) {
      g.rider = riderOf(gunItems);
      // (a scope fitted in it is the one looked through, a magnification by its grade; else the one the weapon has of its own: shared/logic/shooter.ts opticOf)
      const sources: string[] = (character as any)?.itemSources ?? [];
      const optic = opticOf(sources.filter((x) => kit.rangedWeapon && x.startsWith(`${kit.rangedWeapon}: `)).map((x) => x.split(": ").pop()!), g);
      if (optic) g.optic = optic;
      for (const { fight: f } of gunItems) {
        if (f.range) { g.range += f.range[0] / 5; g.long += f.range[1] / 5; }
        if (f.quickReload) g.reload *= 0.4;
        if (f.scope) g.scope = true;
        if (f.recoil) g.kick = Math.max(0.1, (g.kick ?? 0.4) * (1 - 0.08 * f.recoil));
        if (f.launcher) g.boost = { dice: f.launcher.dice, bonus: f.launcher.bonus };
      }
    }
    const b = party.blade;
    if (b) {
      b.rider = riderOf(bladeItems);
      for (const { fight: f } of bladeItems) if (f.levitate) party.channel = { ...(party.channel ?? {}), levitate: f.levitate };
    }
    // A second weapon in the one carried, when there is no other: a bayonet or axe on the gun, a blaster in a hilt
    const bayonet = gunItems.find((x) => x.fight.melee)?.fight.melee;
    if (!kit.meleeWeapon && bayonet) party.blade = { name: "Bayonet", damage: avgDice(bayonet.dice) + modifier(character?.abilityScores?.dexterity), type: bayonet.type, saber: false };
    const hilt = bladeItems.find((x) => x.fight.ranged)?.fight.ranged;
    if (!g && hilt) party.gun = { name: "Hilt blaster", damage: avgDice(hilt.dice), type: hilt.type, interval: 0.4, auto: false, range: hilt.range[0] / 5, long: hilt.range[1] / 5, mag: hilt.reload, left: hilt.reload, reserve: 99, cells: true, spent: 0, reload: 1.6, kick: 0.2, steady: 1.1 };
    // Unarmed strikes of an arm (a shock arm, a grav-lev arm), a reach, a strong arm's damage
    for (const { fight: f } of items) {
      if (f.unarmed && !kit.meleeWeapon && party.blade) Object.assign(party.blade, { damage: Math.max(party.blade.damage, avgDice(f.unarmed.dice) + modifier(character?.abilityScores?.strength)), type: f.unarmed.type });
      if (f.reach && party.blade && !kit.meleeWeapon) party.blade.reach = 1;
      if (f.meleeDamage && party.blade && !party.blade.saber) party.blade.damage += f.meleeDamage;
    }
    // Defences
    const all = (k: keyof FightFacts) => items.filter((x) => x.fight[k]);
    if (all("evade").length) party.evade = true;
    const endure = all("endure")[0];
    if (endure) { const item = endure.source.split(": ").pop()!; rests[item] = "long"; if (unused(item, "long")) party.endure = item; }
    if (all("critImmune").length) party.critImmune = true;
    if (all("tempGuard").length) party.tempGuard = Math.ceil(prof / 2);
    const bio = items.reduce((n, x) => n + (x.fight.hpPerLevel ?? 0), 0);
    if (bio) party.temp = Math.max(party.temp, bio * level);
    if (all("firstResist").length) party.buffs = [...(party.buffs ?? []), { name: "Hood drawn", t: 6, resist: ["acid", "cold", "energy", "fire", "force", "ion", "kinetic", "lightning", "necrotic", "poison", "psychic", "sonic"] }];
    if (all("respirator").length) party.resist = Array.from(new Set([...(party.resist ?? []), "poison"]));
    const kill = all("killPoints")[0];
    if (kill) { const item = kill.source.split(": ").pop()!; rests[item] = "short"; if (unused(item, "short")) party.killPoints = { points: Math.max(1, modifier(character?.abilityScores?.intelligence)), item }; }
    // Through a focus or wristpad
    const ch: NonNullable<Unit["channel"]> = { ...(party.channel ?? {}) };
    for (const { fight: f } of items) {
      if (f.pointDamage && (!ch.perPoint || f.pointDamage.per > ch.perPoint.per)) ch.perPoint = f.pointDamage;
      if (f.healTemp) ch.healTemp = Math.max(ch.healTemp ?? 0, f.healTemp);
      if (f.powerRange) ch.range = Math.max(ch.range ?? 0, f.powerRange / 5);
      if (f.powerRadius) ch.radius = Math.max(ch.radius ?? 0, f.powerRadius / 5);
      if (f.powerPush) ch.push = Math.max(ch.push ?? 0, f.powerPush / 5);
      if (f.coldSlows) ch.coldSlows = true;
      if (f.powerDie) ch.die = true;
      if (f.guardBonus) ch.guard = f.guardBonus;
      if (f.jolt) ch.jolt = { damage: avgDice(f.jolt.dice), type: f.jolt.type };
      if (f.subroutine) ch.subroutines = [...(ch.subroutines ?? []), f.subroutine];
    }
    if (ch.subroutines) { ch.subUses = Math.max(0, prof - (uses["item:Subroutines"] ?? 0)); rests["Subroutines"] = "long"; }
    if (Object.keys(ch).length) party.channel = ch;
    if (Object.keys(once).length) party.once = once;
    // Senses: truesight, a far eye or macrobinoculars (the zoom), an ear's hearing, a light
    const carried = (character?.equipment ?? []) as string[];
    const parts: string[] = (play.augments ?? []).flatMap((a: any) => (itemFacts?.[String(a.name).toLowerCase()] as any)?.parts ?? []);
    party.senses = {
      truesight: Math.max(0, ...items.map((x) => (x.fight.truesight ?? 0) / 5)),
      zoom: items.some((x) => x.fight.zoom) ? 4 : carried.some((n) => /binocular/i.test(n)) ? 3 : items.some((x) => x.fight.scope) ? 2 : 0,
      hearing: parts.includes("ear") ? 14 : 0,
      light: items.some((x) => x.fight.flashlight) || carried.some((n) => /^glowrod/i.test(n)) ? 12 : 0,
    };
    restGear.current = rests;
  };

  // The ranged weapon's ammunition (shared/logic gear.ts): what feeds it, the rounds carried, what each does, the shots left in it, and
  // whether an ammo pouch, power belt, bandolier, quiver or feed belt reloads it for free
  const ammoKit = (w?: { name: string; properties: string[] }) => {
    if (!w) return undefined;
    const family = ammoFamilyOf({ name: w.name, properties: w.properties });
    if (!family) return undefined;
    const carried = ((character.equipment ?? []) as string[]).filter((n) => ammoItemFamily(n) === family && factsOf(n)?.equipmentCategory === "Ammunition");
    const reserves: Record<string, number> = {};
    for (const n of carried) reserves[n] = (reserves[n] ?? 0) + 1;
    const plain = PLAIN_ROUND[family] ?? carried[0];
    const max = family === "generator" ? GENERATOR_SHOTS : reloadOf({ properties: w.properties });
    const saved = play.loads?.[w.name];
    const riders: Record<string, AmmoRider> = {};
    const shotsPer: Record<string, number> = {};
    for (const n of new Set([plain, ...carried])) {
      const f = factsOf(n);
      riders[n] = f ? ammoRider({ name: n, description: f.description }) : {};
      shotsPer[n] = riders[n].area ? 3 : 1;
    }
    const free = ((character.equipment ?? []) as string[]).some((n) => factsOf(n)?.equipmentCategory === "WeaponOrArmorAccessory" && accessoryOf({ name: n, description: factsOf(n)?.description }).reload?.families.includes(family));
    return { weapon: w.name, family, max, left: max > 0 ? Math.min(max, saved ? saved.left : max) : 0, round: saved?.round, plain, riders, reserves, free, shotsPer };
  };
  const combatKit = () => {
    // Of the weapons carried, the one with the best attack for each kind; unarmed otherwise
    const weapons = carriedWeapons(character).sort((a, b) => Number(!!a.natural) - Number(!!b.natural) || b.attackBonus - a.attackBonus);
    const melee = weapons.find((w) => !w.ranged);
    const ranged = weapons.find((w) => w.ranged);
    const order = { attack: 0, save: 0, strike: 0, condition: 1, buff: 1, heal: 1, other: 2 };
    const isLight = (w?: { properties: string[] }) => !!w?.properties.some((p) => /^light/i.test(p));
    // A second light weapon in the other hand (Two-Weapon Fighting)
    const other = isLight(melee) ? weapons.find((w) => !w.ranged && !w.natural && w !== melee && isLight(w)) : undefined;
    const natural = weapons.find((w) => w.natural);
    // A versatile weapon is used two-handed when the other hand is free: no shield, no second weapon in it (its damage in parentheses)
    const twoHands = !!melee?.versatile && !equippedNow(character).shield && !other;
    // A melee weapon with the thrown property can be thrown at its range, as many times as there are of it carried (a returning one
    // comes back each time); what was thrown is picked up after the fight (house rule)
    const throwable = weapons.filter((w) => w.thrown && w.range && !w.natural).sort((a, b) => b.attackBonus - a.attackBonus)[0];
    const proficiency = Math.ceil(1 + level / 4);
    const scoreMod = (a: string) => modifier(character.abilityScores?.[a]);
    const savedAbilities = (character.savingThrowProficiencies ?? []).map((a: string) => String(a).toLowerCase());
    // The class table's focus points, and what has been spent of them since the last rest
    const focusMax = classColumnTotal(character, "Focus Points");
    const uses = play.featureUses ?? {};
    const ammo = ammoKit(ranged);
    const armorNow = wornTraits();
    const kit = {
      ammo,
      // Stealth to hide with this armour and a stealth field running (see stealthRoll)
      hideMode: stealthMode({ stealthDisadvantage: armorNow.stealthDisadvantage || !!melee?.properties.some((p) => /^luminous/i.test(p)), stealthAdvantage: armorNow.stealthAdvantage || ((character.equipment ?? []) as string[]).some((n) => /stealth field generator/i.test(n) && running(n)) }),
      // What the armour and shield do in the fight (see wornTraits)
      armorProps: { absorb: armorNow.absorb, regulated: armorNow.regulated || undefined, reactive: armorNow.reactive || undefined, avoidant: armorNow.avoidant || undefined, insulated: armorNow.insulated || undefined, imbalanced: armorNow.imbalanced || undefined, shield: armorNow.shield || undefined },
      // A bipod for a two-handed blaster; a tripod deployed beforehand (it takes a minute: house reading) counts as braced from the start
      bipod: (character.equipment ?? []).includes("Bipod") && !!ranged?.properties.some((p) => /two-handed/i.test(p)),
      braced: (character.equipment ?? []).includes("Tripod") && !!ranged?.properties.some((p) => /two-handed/i.test(p)) && !!play.tripodSet,
      meleeDice: twoHands ? melee!.versatile : melee?.dice,
      meleeWeapon: melee?.name,
      meleeAttack: melee?.attackBonus,
      meleeDamage: melee?.damageBonus,
      meleeProps: twoHands ? [...melee!.properties, "two-handed"] : melee?.properties,
      thrown: throwable ? { name: throwable.name, dice: throwable.dice, attack: throwable.attackBonus, damage: throwable.damageBonus, type: throwable.damageType, props: throwable.properties, range: throwable.range!, ability: throwable.ability, returning: !!throwable.returning, left: throwable.returning ? 99 : Math.max(1, ((character.equipment ?? []) as string[]).filter((n) => n === throwable.name).length) } : undefined,
      meleeType: melee?.damageType,
      meleeAbility: melee?.ability,
      ...(melee?.focusCrit ? { meleeFocus: melee.focusCrit } : {}),
      ...(ranged?.focusCrit ? { rangedFocus: ranged.focusCrit } : {}),
      rangedDice: ranged?.dice,
      rangedWeapon: ranged?.name,
      rangedAttack: ranged?.attackBonus,
      rangedDamage: ranged?.damageBonus,
      rangedProps: ranged?.properties,
      rangedType: ranged?.damageType,
      // A switch weapon's alternate damage ("switch (2d4 acid/cold/fire/lightning)"): its dice and the types it can turn to
      rangedSwitch: (() => {
        const m = ranged?.properties.map((p) => p.match(/^switch \((\d+d\d+) ([a-z/ ]+)\)/i)).find(Boolean);
        return m ? { dice: m[1], types: m[2].split("/").map((t) => t.trim().toLowerCase()) } : undefined;
      })(),
      offhand: other ? { name: other.name, dice: other.dice, attack: other.attackBonus, damage: other.damageBonus, type: other.damageType, props: other.properties } : undefined,
      unarmed: natural
        ? { name: natural.name, dice: natural.dice, attack: natural.attackBonus, damage: natural.damageBonus, type: natural.damageType }
        : { name: "Unarmed strike", dice: "1", attack: scoreMod("strength") + proficiency + (character.itemUnarmed?.attack ?? 0), damage: scoreMod("strength") + (character.itemUnarmed?.damage ?? 0), type: "kinetic" },
      // A barrier's hit points, taken before real ones; the body's side effects of augmentation
      tempHp: character.itemTempHp || undefined,
      // Advantage on the first attack after a long rest aboard a ship with an armory
      helped: play.firstAttack || undefined,
      // Encumbered: less speed, and heavily, disadvantage on Strength, Dexterity and Constitution (attacks and saves); over capacity, 5 feet
      ...(() => {
        const load = loadNow();
        const base = Number(character.speed) || 30;
        return load.level ? { speed: load.level === 3 ? 5 : Math.max(5, base + load.speed), burden: load.disadvantage } : {};
      })(),
      // Exhaustion's levels in the fight (useCombat speedFactor, attackPlan, savingThrow), and the hit point maximum it halves at 4
      exhaustion: character.exhaustionLevel || undefined,
      // A decoy shadow (a Defel mimicker): attacks against the character at disadvantage until they are hurt
      decoy: (character as any).itemSenses?.decoy || undefined,
      // For grappling and shoving (useCombat contest): Strength (Athletics) and Dexterity (Acrobatics), with proficiency where trained
      athletics: scoreMod("strength") + (skilled("athletics") ? proficiency : 0),
      acrobatics: scoreMod("dexterity") + (skilled("acrobatics") ? proficiency : 0),
      ...(hpCap() < character.maxHp ? { maxHp: hpCap(), hp: Math.min(character.currentHp, hpCap()) } : {}),
      // Powered flight running (a jetpack, rocket boots, a rocketpack: their flying speed), a repulsor pack's slowed fall
      ...(() => {
        const flyer = ((character.equipment ?? []) as string[]).find((n) => running(n) && accessoryOf({ name: n, description: factsOf(n)?.description }).fly);
        const fly = flyer ? accessoryOf({ name: flyer, description: factsOf(flyer)?.description }).fly : undefined;
        const slowFall = ((character.equipment ?? []) as string[]).some((n) => /repulsor pack/i.test(n) && running(n));
        // (or a species that flies: Toydarian, Geonosian ...)
        const flies = Math.max(fly ?? 0, featureSpeeds(character).fly) || undefined;
        return { ...(flies ? { fly: flies, speed: Math.max(Number(character.speed) || 30, flies) } : {}), ...(slowFall ? { slowFall } : {}) };
      })(),
      // Jumping, climbing and falling (useCombat reachable and fall; 2026-10-26): friction grips' climbing speed, a grappling hook's line
      // and the cables carried, heavy armour worn (a fall's dice are d8s), a jetpack or rocket boots carried but not running (a burst
      // before the ground)
      ...(() => {
        const carried = (character.equipment ?? []) as string[];
        const gear = climbGearOf(carried.map((n) => ({ name: n, ...(factsOf(n) ?? {}) })), wearingNow, running);
        const body = equippedNow(character).body;
        const burst = carried.find((n) => !running(n) && accessoryOf({ name: n, description: factsOf(n)?.description }).fly);
        return {
          ...(gear.grips || gear.hookFeet || featureSpeeds(character).climb ? { climber: { speed: !!gear.grips || featureSpeeds(character).climb > 0 || undefined, hookFeet: gear.hookFeet ? gear.hookFeet + (gear.lineFeet ?? 0) : undefined } } : {}),
          ...(body && /heavy/i.test(String(factsOf(body)?.armorClassification ?? "")) ? { heavyArmor: true } : {}),
          ...(burst ? { burst } : {}),
        };
      })(),
      // A holster worn (a weapon drawn from it takes no action), a remote detonator carried and the mines paired with it
      ...(() => {
        const accessoryFor = (n: string) => accessoryOf({ name: n, description: factsOf(n)?.description });
        const holster = wearingNow.some((n) => accessoryFor(n).draw);
        const det = ((character.equipment ?? []) as string[]).map(accessoryFor).find((a) => a.detonator)?.detonator;
        return { ...(holster ? { holster: { ready: true } } : {}), ...(det ? { detonator: { range: det.range, paired: [...(play.paired ?? [])] } } : {}) };
      })(),
      // Shock gloves worn: unarmed strikes deal their lightning too (the item's text)
      ...(() => {
        const gloves = wearingNow.find((n) => accessoryOf({ name: n, description: factsOf(n)?.description }).unarmed);
        const u = gloves ? accessoryOf({ name: gloves, description: factsOf(gloves)?.description }).unarmed! : undefined;
        if (!u) return {};
        const base = natural ? { name: natural.name, dice: natural.dice, attack: natural.attackBonus, damage: natural.damageBonus, type: natural.damageType } : { name: "Unarmed strike", dice: "1", attack: scoreMod("strength") + proficiency, damage: scoreMod("strength"), type: "kinetic" };
        return { unarmed: { ...base, name: `${base.name} (${gloves})`, extra: { dice: u.dice, type: u.type } } };
      })(),
      // Sealed suits worn: their resistances and condition immunities, and 15 feet less speed
      ...(() => {
        const suits = wearingNow.map((n) => suitFacts(n)).filter(Boolean);
        // (and what enhanced items in use resist: Orbalisk armour all unenhanced damage, a kinetic-resistant mod; and what features resist at all times)
        const itemResist: string[] = [...new Set([...((character as any)?.itemResist ?? []), ...featureResist(character)])];
        // (and what features are immune to: a droid's poison, a Customized Armor's charm and fear)
        const immune = featureImmune(character);
        const immunities = { ...(immune.damage.length ? { immune: immune.damage } : {}), ...(immune.conditions.length ? { conditionImmune: immune.conditions } : {}) };
        if (!suits.length) return { ...(itemResist.length ? { resist: itemResist } : {}), ...immunities };
        return { ...immunities, resist: [...new Set([...suits.flatMap((x) => x!.resist), ...itemResist])], conditionImmune: [...new Set([...suits.flatMap((x) => x!.immune), ...immune.conditions])], speed: Math.max(5, (Number(character.speed) || 30) + Math.min(...suits.map((x) => x!.speed))) };
      })(),
      // In water (Player's Handbook, Swimming): each foot costs an extra foot unless the creature has a swimming speed (a propulsion
      // pack running gives its own: the item's text)
      ...(() => {
        if (!exposures.some((e) => e.hazard === "underwater")) return {};
        const pack = ((character.equipment ?? []) as string[]).find((n) => running(n) && accessoryOf({ name: n, description: factsOf(n)?.description }).swim);
        // (or the species' own swimming speed: Mon Calamari, Gungan ...)
        const swim = Math.max(pack ? accessoryOf({ name: pack, description: factsOf(pack)?.description }).swim! : 0, featureSpeeds(character).swim);
        return { speed: waterSpeed(Number(character.speed) || 30, swim) };
      })(),
      // (four or more augmentations: ion; and what a feature is vulnerable to, the droids ion)
      ...(() => { const v = [...new Set([...((play.augments?.length ?? 0) >= 4 ? ["ion"] : []), ...featureVulnerable(character)])]; return v.length ? { vulnerable: v } : {}; })(),
      // What the features save with advantage or disadvantage against (poison, fear, force powers ...; ion and lightning for droids)
      ...(() => { const e = featureSaveEdges(character); return e.up.length || e.down.length ? { saveEdges: e } : {}; })(),
      // Saving throws: the ability modifier, and the proficiency bonus where the class is proficient
      // (a tier raised by an item, "Your level of proficiency in Wisdom saving throws increases by two steps", counts: Wretched Hives' tiers)
      saves: Object.fromEntries(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].map((a) => [a, (a === "dexterity" && armorNow.rigid ? rigidDex(scoreMod(a)) : scoreMod(a)) + tierBonus(tierOf(`${a} saving throws`, savedAbilities.includes(a) ? 2 : 0), proficiency)])),
      stealth: scoreMod("dexterity") + (skilled("stealth") ? proficiency : 0),
      // What the class, archetype and species features can do, their uses spent since the last rest, and the focus left
      features: combatFeatures(character),
      uses,
      focus: Math.max(0, focusMax - (uses.focus ?? 0)),
      reach: melee?.reach ?? 5,
      range: ranged?.range,
      // For the token: a lightsaber for those who use the Force
      role: (character?.forcePowers ?? []).length ? "force" : "player",
      // What a tool prepared at the last rest gives, a dose of poison on the weapon, and a substance
      boons: {
        attack: play.boon?.kind === "attack" && weaponFits(play.boon) ? play.boon.die : undefined,
        damage: play.boon?.kind === "damage" && play.boon.die && weaponFits(play.boon) ? play.boon.die : undefined,
        damageFlat: play.boon?.kind === "damage" && !play.boon.die && weaponFits(play.boon) ? Math.max(0, modifier(character.abilityScores?.intelligence)) : undefined,
        ac: play.boon?.kind === "ac" ? play.boon.die : undefined,
        poison: play.poison,
      },
      high: play.substance?.ability || play.substance?.temp ? { name: play.substance.name, ability: play.substance.ability, rounds: addictionLevel >= 2 ? 5 : 10, temp: play.substance.temp, low: play.substance.phase === "low", die: play.substance.die } : undefined,
      // Armor picked up since the sheet was last worked out counts too
      // (once armor has been put on or taken off by choice, the sheet's class is what counts)
      armorClass: equippedOf(character) ? character.armorClass : Math.max(character.armorClass, calculateArmorClass(character.abilityScores, character.equipment ?? [])),
      powerPoints: character?.currentForcePoints ?? 0,
      // (2026-12-27, Mounted Combat) In the saddle: the fight goes on from it (useCombat Combatant.mounted)
      ...(riding ? { mounted: { id: riding.id, name: riding.name, hp: riding.hp, maxHp: riding.maxHp, ac: riding.armorClass, speed: riding.speed, size: riding.size, dex: riding.saves?.dexterity ?? 0 } } : {}),
      // (Multiclassing) a force-and-tech caster's second pool, kept apart
      ...secondPool(character),
      powers: knownPowers
        .map((power) => {
          const facts = powerFacts(power.name) ?? {};
          const effect = powerEffect({ duration: facts.duration, concentration: facts.concentration, ...power }, level);
          const time = String(facts.castingPeriodText ?? "1 action").toLowerCase();
          const castTime: "bonus" | "reaction" | "action" | "long" = /bonus action/.test(time) ? "bonus" : /reaction/.test(time) ? "reaction" : /^1 action/.test(time) ? "action" : "long";
          // A power that moves a creature or an object (Force Push/Pull, Force Throw, Telekinesis, the push of Force Repulse)
          const motion = powerMotion({ level: power.level, description: power.description ?? facts.description, range: power.range ?? facts.range }, level);
          // A machinist's catalyzer taken for the fight: tech powers gain its bonuses (a tech power is one with no Force alignment)
          const stats = castingStats(character.abilityScores, level, power);
          const cat = !("forceAlignment" in power) ? (play.buffs ?? []).find((b) => b.kind === "catalyzer")?.effects : undefined;
          // A focus generator or wristpad and their modifications: a bonus to melee or ranged power attacks (a reach of 5 feet or less is
          // melee) and to the save DC by the ability saved with; a Sith robe's to force powers' damage
          const kind = "forceAlignment" in power ? "force" : "tech";
          const gear = (character as any)?.itemPowers?.[kind] as PowerBonus | undefined;
          const reach = rangeFeet(power.range ?? facts.range);
          const plus = { attack: ((reach ?? 0) <= 5 ? gear?.melee : gear?.ranged) ?? 0, dc: effect.save ? gear?.dc?.[String(effect.save).toLowerCase()] ?? 0 : 0, damage: kind === "force" ? (character as any)?.itemForceDamage ?? 0 : 0 };
          return {
            tradition: kind as "force" | "tech",
            name: power.name as string, level: power.level as number, cost: powerCost(power), range: reach, castTime, ...effect, motion, ...(motion && !motion.rider ? { summary: motionSummary(motion) } : {}),
            // (a power the fight does not play by itself: its text, what it would do, a mark: useCombat offerOutcome)
            ...(effect.kind === "other" && !motion ? { text: String(power.description ?? facts.description ?? ""), outcome: describedOutcome(String(power.description ?? facts.description ?? ""), facts.duration ?? power.duration ?? ""), mark: powerMark(String(power.description ?? facts.description ?? "")) } : {}),
            ...stats, attack: stats.attack + plus.attack + (cat?.techAttack ?? 0), dc: stats.dc + plus.dc + (cat?.techDc ?? 0), ...(cat || plus.damage ? { bonus: (cat?.techDamage ?? 0) + plus.damage } : {}),
          };
        })
        .sort((a, b) => order[a.kind] - order[b.kind] || a.level - b.level),
    };
    // A Strength requirement not met, Cumbersome armour: speed lost (a speed already changed by load, a suit or water counts from there)
    return armorNow.speed ? { ...kit, speed: Math.max(5, ((kit as any).speed ?? (Number(character.speed) || 30)) + armorNow.speed) } : kit;
  };

  // A hostile occupant as someone to fight: its stat block's armor, hit points, attack, speed and reach
  const foe = (o: Occupant, id: string, name: string) => ({
    id,
    name,
    // Those hurt in a fight the party did not finish are still hurt
    hp: Math.max(1, Math.min(o.hitPoints!, o.wounds?.[Number(id.split("-").pop())] ?? o.hitPoints!)),
    maxHp: o.hitPoints!,
    initiative: 0,
    armorClass: o.armorClass ?? 10,
    attackBonus: o.attack?.bonus ?? 2,
    damageDice: o.attack?.damage ?? "1d4",
    rangedAttacker: o.attack?.ranged ?? true,
    saves: o.saves,
    profile: o.profile,
    // (its stat block, for what the profile of an older world lacks: a caster's powers, see casterOf)
    statBlockId: o.statBlock,
    speed: o.speed || 30,
    reach: o.attack?.ranged ? 5 : o.attack?.range ?? 5,
    range: o.attack?.ranged ? ([o.attack.range ?? 80, o.attack.long ?? (o.attack.range ?? 80) * 4] as [number, number]) : undefined,
    size: o.size,
    creature: o.creature,
    role: o.role,
    species: o.species,
  });

  // Fight the hostile creatures in this area, with their own armor, hit points and attacks
  // A bout of the pit arena: a creature of the rules fights the party on the arena, by the combat engine
  const launchBout = (monster: Sw5eMonster, bout: number) => {
    if (!character) return;
    const occupant = statBlockOccupant(monster, equipmentData as any, `pit-${bout}`, 1, "creature", "hostile");
    // (the shooter mode: in real time on the arena's own floor, where openPit has put the party; begun once the party stands there)
    if (playMode === "shooter") {
      pitPending.current = [foe(occupant, `pit-${bout}-0`, occupant.name)];
      return void startPitBout();
    }
    const enemies = [{ ...foe(occupant, `pit-${bout}-0`, occupant.name), x: 8, y: 4, z: 0 }];
    // (the arena's sand, open to the stands round it: PitArena draws the crowd there)
    initiateCombat(character, enemies as any, combatKit(), false, { width: 12, height: 9, assets: [], open: true, floor: "arena" } as any, { x: 3, y: 4 }, []);
  };
  const keepPitHp = (hp: number) => {
    lastSavedHp.current = hp;
    saveCharacter({ currentHp: hp });
  };
  // What the party has won in the pit, on top of what it had when the pit opened
  const bankPit = (total: { credits: number; items: string[] }) => saveCharacter({ credits: pitBase.current.credits + total.credits, equipment: [...pitBase.current.equipment, ...total.items] });
  const startPitBout = () => {
    const enemies = pitPending.current;
    if (!enemies || !character || inCombat) return;
    fightArea.current = null;
    fightAreas.current = [];
    pitBout.current = true;
    if (fightAroundParty(enemies, false)) pitPending.current = null;
    else pitBout.current = false;
  };
  // (a bout's end is PitArena's to settle: no experience, no "left for dead" and no move away from the floor)
  const pitBout = useRef(false);
  const exitPit = (summary: PitSummary) => {
    setPitOpen(false);
    pitPending.current = null;
    if (pitFrom.current && world?.areas[pitFrom.current] && pitFrom.current !== hereId) saveCampaign({ currentLocation: pitFrom.current });
    pitFrom.current = null;
    if (!summary.bouts) return;
    commitDowntime({
      character: {}, downtime: {}, days: 1,
      log: [`Pit arena: ${summary.bouts} bout${summary.bouts === 1 ? "" : "s"} won, ${summary.credits.toLocaleString()} cr${summary.items.length ? `, ${summary.items.join(", ")}` : ""}${summary.knockedOut ? "; knocked out in the last bout" : ""}.`],
    });
  };
  const roadFight = (amb: NonNullable<typeof roadHit>, riders: Occupant[]) => {
    setRoadHit(null);
    // (caught on the water in a water craft: the fight is in the shallows of a sandbar among the rocks, house rule)
    const atSea = !!world && !!here && !!waterwayOf(world, here.id, amb.exit.to) && isWaterCraft(vehicles.find((v) => v.id === amb.ride.vehicleId));
    travel(amb.exit, amb.ride, true);
    if (!riders.length || !character) return;
    // (the shooter mode: they close in on the walkable map where the trip has set the party down, in real time, once it stands there)
    if (playMode === "shooter") {
      roadPending.current = { from: here?.id ?? "", riders, who: amb.a.who };
      return void toast.error(`The ${amb.a.who} close in on you!`);
    }
    toast.error(atSea ? `The ${amb.a.who} run you onto a sandbar among the rocks: you fight knee-deep in the shallows (house rule).` : `The ${amb.a.who} close in at the roadside.`);
    setTimeout(() => {
      const enemies = riders.map((o, i) => ({ ...foe(o, o.id, o.name), x: 10 + (i % 2) * 2, y: 3 + i * 2, z: 0, gang: "road", leader: i === 0 }));
      const rocks = [[6, 4], [7, 8], [12, 6], [4, 10], [13, 1]].map(([x, y], i) => ({ id: `rock-${i}`, kind: "furniture" as const, name: "Rock", x, y, w: 1, h: 1, blocks: true, cover: true }));
      fightArea.current = null;
      fightAreas.current = [];
      roadFightRef.current = { riders, who: amb.a.who };
      lastSavedHp.current = character.currentHp;
      lastSavedPoints.current = character.currentForcePoints;

      lastSavedOther.current = character.currentOtherPoints ?? 0;
      lastSavedUses.current = JSON.stringify(play.featureUses ?? {});
      fightBegun.current = true;
      initiateCombat(fighterNow(), enemies as any, combatKit(), false, { width: 16, height: 12, assets: rocks as any, open: true, floor: atSea ? "sea" : world ? trailOf(world, amb.exit.to).find((a) => a.kind === "planet")?.type : undefined }, { x: 3, y: 6 }, party.filter((c) => c.hp > 0).map(allyOf));
    }, 600);
  };

  // In the shooter mode a fight that comes to the party (a sea beast, riders at the roadside) is fought in real time where it stands on the
  // walkable map, never on the turn-based grid: the foes a few squares off round it (one set down in a wall is brought out to the nearest open
  // square by the shooter, shared/logic/shooter.ts unstick). False when the party is not standing on this place's map yet.
  // (`withParty` false: the character alone, as in the pit)
  const fightAroundParty = (enemies: any[], withParty = true) => {
    if (!character || !here || character.currentHp <= 0) return false;
    const spot = usePartySpot.getState();
    if (spot.areaId !== here.id) return false;
    const inTheOpen = here.kind === "building" || openAir(here);
    const field = world && inTheOpen && districtHere ? districtArena(world, districtHere.id) : undefined;
    const ground = here.layout ?? skirmishGround(here);
    const origin = !field && here.layout ? { x: here.layout.x, y: here.layout.y } : { x: 0, y: 0 };
    const start = { x: spot.x - origin.x, y: spot.y - origin.y, z: field ? here.layout?.level ?? 0 : 0 };
    const placed = enemies.map((e, i) => {
      const turn = 0.6 + (i / enemies.length) * 2 * Math.PI;
      return { ...e, x: Math.round(start.x + Math.cos(turn) * 6), y: Math.round(start.y + Math.sin(turn) * 6), z: start.z };
    });
    lastSavedHp.current = character.currentHp;
    lastSavedPoints.current = character.currentForcePoints;

    lastSavedOther.current = character.currentOtherPoints ?? 0;
    lastSavedUses.current = JSON.stringify(play.featureUses ?? {});
    fightBegun.current = true;
    startFight(
      fighterNow(), placed, combatKit(), false,
      field
        ? { width: field.width, height: field.height, assets: field.assets, platforms: field.platforms, links: field.links, district: field.district, open: true, floor: world?.areas[here.parentId ?? ""]?.type }
        : { width: ground.width, height: ground.height, assets: ground.assets.filter((a) => a.kind !== "npc"), floor: world?.areas[here.parentId ?? ""]?.type, open: !here.layout },
      start,
      withParty ? party.filter((c) => c.hp > 0).map(allyOf) : [],
      origin,
    );
    return true;
  };

  const fight = () => {
    if (!character || !here || character.currentHp <= 0) return;
    // Those who never noticed the party lose the first round; any other fight raises the alarm
    autoFought.current = here.id;
    const surprise = alert === ALERT.unaware;
    // (Enemies are not the law's concern: fighting them is no crime; see "The law in person")
    if (!surprise && here.alert !== ALERT.attacking) setWatch(ALERT.attacking);
    // In the open of a district (its street, a roof, a catwalk) the fight is on the district's own
    // map: the street, the buildings as blocks, the roofs and catwalks as raised floors, and
    // everyone who can see the party, the sentries on the roofs and catwalks as well
    const inTheOpen = here.kind === "building" || openAir(here);
    const field = world && inTheOpen && districtHere ? districtArena(world, districtHere.id) : undefined;
    if (field && world) {
      const front = here.kind === "building" ? districtFront(world, here.id) : undefined;
      const spot = usePartySpot.getState();
      const level = here.layout?.level ?? 0;
      const start = spot.areaId === here.id ? { x: spot.x, y: spot.y, z: level } : front ? { x: front.x, y: front.y, z: 0 } : { x: Math.floor(field.width / 2), y: Math.floor(field.height / 2), z: 0 };
      const sources = [here as Area, ...exposedRooms(world, here.id)].filter((a) => watchersOf(a).length);
      const occupied = new Set<string>([`${start.x},${start.y},${start.z}`]);
      const enemies = sources.flatMap((src) =>
        watchersOf(src).flatMap((o) => {
          const lay = src.layout;
          const z = lay?.level ?? 0;
          const posts = (lay?.assets ?? []).filter((a) => a.kind === "npc" && a.ref === o.id);
          return Array.from({ length: o.count }, (_, i) => {
            const a = posts[i];
            // Where it stands on the plan; a creature outside a building, near the way in
            let at = a && lay ? { x: lay.x + a.x, y: lay.y + a.y, z } : front ? { x: front.x + front.outward.x * 4, y: front.y + front.outward.y * 4 + i, z: 0 } : { x: start.x + 4 + i, y: start.y, z: 0 };
            while (occupied.has(`${at.x},${at.y},${at.z}`)) at = { ...at, x: at.x + 1 };
            occupied.add(`${at.x},${at.y},${at.z}`);
            return { ...foe(o, `${o.id}-${i}`, o.count > 1 ? `${o.name} ${i + 1}` : o.name), ...at };
          });
        }),
      );
      const twins = (name: string) => enemies.filter((e) => e.name === name);
      for (const enemy of [...enemies]) {
        const same = twins(enemy.name);
        if (same.length > 1) same.forEach((e, i) => (e.name = `${e.name} ${String.fromCharCode(65 + i)}`));
      }
      fightArea.current = here.id;
      fightAreas.current = sources.map((a) => a.id);
      lastSavedHp.current = character.currentHp;
      lastSavedPoints.current = character.currentForcePoints;

      lastSavedOther.current = character.currentOtherPoints ?? 0;
      lastSavedUses.current = JSON.stringify(play.featureUses ?? {});
      fightBegun.current = true;
      startFight(
        fighterNow(), enemies, combatKit(), surprise,
        { width: field.width, height: field.height, assets: field.assets, platforms: field.platforms, links: field.links, district: field.district, open: true, floor: world.areas[here.parentId ?? ""]?.type },
        start,
        party.filter((c) => c.hp > 0).map(allyOf),
      );
      return;
    }
    // A room with a gallery over part of it: the gallery is a raised floor of the same fight, with
    // whoever stands on it, and the stairs are the way up
    const tiers = world && !inTheOpen && here.layout ? levelsArena(world, here.id) : undefined;
    if (tiers && world && tiers.host.layout) {
      const base = tiers.host.layout;
      const spot = usePartySpot.getState();
      const onGallery = here.id === tiers.gallery.id;
      const z = onGallery ? (tiers.gallery.layout!.level ?? 0) - (base.level ?? 0) : 0;
      const stood = spot.areaId === here.id ? { x: spot.x - base.x, y: spot.y - base.y } : undefined;
      const ways = base.assets.filter((a) => a.side && a.kind !== "window");
      const doorway = ways.find((a) => a.to === cameFrom) ?? ways.find((a) => a.kind === "exit") ?? ways[0];
      const start = stood ? { ...stood, z } : doorway ? { x: doorway.x, y: doorway.y, z: 0 } : { x: 1, y: 1, z: 0 };
      const sources = [tiers.host, tiers.gallery].filter((a) => watchersOf(a).length);
      const occupied = new Set<string>([`${start.x},${start.y},${start.z}`]);
      const enemies = sources.flatMap((src) => {
        const lay = src.layout!;
        const zz = (lay.level ?? 0) - (base.level ?? 0);
        return watchersOf(src).flatMap((o) => {
          const posts = lay.assets.filter((a) => a.kind === "npc" && a.ref === o.id);
          return Array.from({ length: o.count }, (_, i) => {
            const a = posts[i];
            let at = a ? { x: lay.x - base.x + a.x, y: lay.y - base.y + a.y, z: zz } : { x: base.width - 2, y: Math.floor(base.height / 2) + i, z: 0 };
            while (occupied.has(`${at.x},${at.y},${at.z}`)) at = { ...at, x: at.x - 1 };
            occupied.add(`${at.x},${at.y},${at.z}`);
            return { ...foe(o, `${o.id}-${i}`, o.count > 1 ? `${o.name} ${i + 1}` : o.name), ...at };
          });
        });
      });
      const twins = (name: string) => enemies.filter((e) => e.name === name);
      for (const enemy of [...enemies]) {
        const same = twins(enemy.name);
        if (same.length > 1) same.forEach((e, i) => (e.name = `${e.name} ${String.fromCharCode(65 + i)}`));
      }
      fightArea.current = here.id;
      fightAreas.current = sources.map((a) => a.id);
      lastSavedHp.current = character.currentHp;
      lastSavedPoints.current = character.currentForcePoints;

      lastSavedOther.current = character.currentOtherPoints ?? 0;
      lastSavedUses.current = JSON.stringify(play.featureUses ?? {});
      fightBegun.current = true;
      startFight(
        fighterNow(), enemies, combatKit(), surprise,
        {
          width: base.width,
          height: base.height,
          assets: [...base.assets.filter((a) => a.kind !== "npc" && (a.kind !== "secret" || tiers.host.secretEntry?.found) && (a.kind !== "loot" || tiers.host.loot.some((c) => c.id === a.ref && !c.hidden)) && a.name !== "Loose flagstone"), ...tiers.assets],
          platforms: tiers.platforms,
          links: tiers.links,
          floor: world.areas[tiers.host.parentId ?? ""]?.type,
        },
        start,
        party.filter((c) => c.hp > 0).map(allyOf),
        { x: base.x, y: base.y },
      );
      return;
    }
    // The ground: the room as planned, or open ground with what cover there is. The party
    // stands where it stood on the map (else where it came in); the enemy where the plan has them.
    const ground = here.layout ?? skirmishGround(here);
    const ways = ground.assets.filter((a) => a.side && a.kind !== "window");
    const spot = usePartySpot.getState();
    const cameIn = here.layout && spot.areaId === here.id
      ? { x: spot.x - here.layout.x, y: spot.y - here.layout.y }
      : ways.find((a) => a.to === cameFrom) ?? ways.find((a) => a.kind === "exit") ?? ways[0];
    // Where they are drawn just now, else (not drawn, or caught in passing on someone else's square) where the plan has them
    const taken = new Set(cameIn ? [`${cameIn.x},${cameIn.y}`] : []);
    const spotOf = (a: { id: string; x: number; y: number }) => {
      const now = whereNow(a.id);
      const spot = now && !taken.has(`${now.x},${now.y}`) ? now : a;
      taken.add(`${spot.x},${spot.y}`);
      return spot;
    };
    const enemies = hostiles.flatMap((o) => {
      const spots = ground.assets.filter((a) => a.kind === "npc" && a.ref === o.id).map(spotOf);
      return Array.from({ length: o.count }, (_, i) => ({ ...foe(o, `${o.id}-${i}`, o.count > 1 ? `${o.name} ${i + 1}` : o.name), ...(spots[i] ? { x: spots[i].x, y: spots[i].y } : {}) }));
    });
    // Two of a kind are told apart by a letter
    const twins = (name: string) => enemies.filter((e) => e.name === name);
    for (const enemy of [...enemies]) {
      const same = twins(enemy.name);
      if (same.length > 1) same.forEach((e, i) => (e.name = `${e.name} ${String.fromCharCode(65 + i)}`));
    }
    fightArea.current = here.id;
    fightAreas.current = [here.id];
    lastSavedHp.current = character.currentHp;
    lastSavedPoints.current = character.currentForcePoints;

    lastSavedOther.current = character.currentOtherPoints ?? 0;
    lastSavedUses.current = JSON.stringify(play.featureUses ?? {});
    fightBegun.current = true;
    startFight(
      fighterNow(), enemies, combatKit(), surprise,
      {
        width: ground.width,
        height: ground.height,
        assets: ground.assets.filter((a) => a.kind !== "npc" && a.name !== "Loose flagstone" && (a.kind !== "secret" || here.secretEntry?.found) && (a.kind !== "loot" || here.loot.some((c) => c.id === a.ref && !c.hidden))),
        floor: world?.areas[here.parentId ?? ""]?.type,
        open: !here.layout,
      },
      cameIn ? { x: cameIn.x, y: cameIn.y } : undefined,
      party.filter((c) => c.hp > 0).map(allyOf),
      here.layout ? { x: here.layout.x, y: here.layout.y } : { x: 0, y: 0 },
    );
  };
  const { data: monsterNames = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["monster-names"],
    queryFn: async () => (await fetch("/api/sw5e/monsters?fields=id,name")).json(),
    staleTime: Infinity,
  });
  // The stat block of a mount in the rules data: "Dewback" is "Dewback, Adult"
  const mountStat = (name: string) => {
    const wanted = name.toLowerCase();
    const options = monsterNames.filter((m) => m.name.toLowerCase().startsWith(wanted));
    return options.find((m) => /adult|juvenile/i.test(m.name)) ?? options[0];
  };

  // ---- Fighting with companions and items
  // A companion as a combatant on the character's side
  const allyOf = (c: Companion) => ({
    id: c.id,
    name: c.name,
    hp: c.hp,
    maxHp: c.maxHp,
    initiative: 0,
    armorClass: c.armorClass,
    attackBonus: c.attack?.bonus ?? 2,
    damageDice: c.attack?.damage ?? "1d4",
    rangedAttacker: c.attack?.ranged ?? false,
    saves: c.saves,
    profile: c.profile,
    statBlockId: c.statBlock,
    speed: c.speed || 30,
    reach: c.attack?.ranged ? 5 : c.attack?.range ?? 5,
    range: c.attack?.ranged ? ([c.attack.range ?? 80, c.attack.long ?? (c.attack.range ?? 80) * 4] as [number, number]) : undefined,
    size: c.size,
    creature: c.creature,
    species: c.species,
    role: c.kind === "droid" ? "droid" : c.kind === "beast" ? "wildlife" : "ally",
  });

  // What the character can use in a fight: healing and mending, stabilizing a fallen companion,
  // grenades, a dose of poison on the weapon, and a substance
  const combatItems: CombatItemOption[] = (() => {
    if (!character) return [];
    const out: CombatItemOption[] = [];
    const strength = modifier(character.abilityScores?.strength);
    for (const name of Array.from(new Set<string>(character.equipment ?? []))) {
      const use = gearOf(name);
      if (!use) continue;
      const left = usesLeft(name, "uses" in use ? use.uses : undefined);
      const label = `${name}${left !== undefined ? ` (${left} left)` : ""}`;
      const companionOf = (id?: number | string) => party.find((c) => c.id === String(id));
      if (use.kind === "heal" || use.kind === "repair") {
        out.push({
          key: name,
          label,
          hint: use.kind === "heal" ? "heals a person or beast" : "mends a droid",
          target: "ally",
          use: (id) => {
            const ally = companionOf(id);
            const droid = ally ? !isOrganic(ally) : false;
            if (use.kind === "heal" && droid) return !!speed("A medpac works on beasts and humanoids, not on droids.");
            if (use.kind === "repair" && !droid) return !!speed("A repair kit is for droids and constructs.");
            const maxed = use.kind === "heal" && play.boon?.kind === "medpac";
            const amount = healFor(ally ?? "self", maxed, "dice" in use ? use.dice ?? 1 : 1);
            if (!useCombat.getState().itemEffect({ kind: "heal", label: name, targetId: id ?? character.id, amount })) return false;
            const spent = consume(name, use.uses);
            saveCharacter({ equipment: spent.equipment, playState: { ...play, charges: spent.charges, ...(maxed ? { boon: undefined } : {}) } });
            return true;
          },
        });
      } else if (use.kind === "stabilize") {
        out.push({
          key: name,
          label,
          hint: use.target === "droid" ? "gets a downed droid up" : "stabilizes the fallen",
          target: "ally",
          use: (id) => {
            const ally = companionOf(id);
            if (!ally) return !!speed("Use it on a companion who has fallen.");
            if ((use.target === "droid") === isOrganic(ally)) return !!speed(use.target === "droid" ? "An emergency battery is for droids." : "A traumakit is for beasts and people.");
            if (!useCombat.getState().itemEffect({ kind: "stabilize", label: name, targetId: ally.id, to: 1 })) return false;
            const spent = consume(name, use.uses);
            saveCharacter({ equipment: spent.equipment, playState: { ...play, charges: spent.charges } });
            return true;
          },
        });
      } else if (use.kind === "explosive" && (use.form === "grenade" || use.form === "detonator")) {
        out.push({
          key: name,
          label,
          hint: `${use.radius} ft., DC ${use.dc} ${use.save}${use.damage.length ? `, ${use.damage.map((d) => `${d.dice} ${d.type}`).join(" + ")}` : ""}${use.conditions.length ? `, ${use.conditions.join("/").toLowerCase()}` : ""}`,
          target: "foe",
          use: (id) => {
            if (id === undefined) return !!speed("There is nobody to throw it at.");
            const ok = useCombat.getState().itemEffect({
              kind: "explosive", label: name, targetId: id, radius: use.radius, maxFeet: 30 + strength * 5, dc: use.dc, save: use.save, damage: use.damage, conditions: use.conditions, conditionRounds: EXPLOSIVE_CONDITION_ROUNDS,
            });
            if (!ok) return false;
            const spent = consume(name);
            saveCharacter({ equipment: spent.equipment });
            return true;
          },
        });
      } else if (use.kind === "substance") {
        out.push({
          key: name,
          label,
          hint: `a high${use.ability ? ` on ${use.ability}` : ""}${use.temp ? `, ${use.temp} temporary hit points a turn` : ""}; a low follows`,
          target: "none",
          use: () => {
            const taken = takeSubstance(name, use, { ...play, charges: consume(name).charges });
            useCombat.getState().itemEffect({ kind: "substance", label: name, ability: use.ability, temp: use.temp, rounds: addictionLevel >= 2 ? 5 : 10 });
            saveCharacter({ equipment: consume(name).equipment, ...taken.changes, playState: taken.state });
            return true;
          },
        });
      } else if (use.kind === "poison") {
        out.push({
          key: name,
          label,
          hint: `+${use.dice} poison on the next hit, DC ${use.dc}`,
          target: "none",
          use: () => {
            useCombat.getState().itemEffect({ kind: "poison", label: name, dice: use.dice, dc: use.dc });
            saveCharacter({ equipment: consume(name).equipment, playState: { ...play, poison: { dice: use.dice, dc: use.dc } } });
            return true;
          },
        });
      } else if (use.kind === "explosive" && use.form === "mine") {
        // A mine: as an action, set where the character stands; arms at the start of their next turn (the book). Paired with the
        // remote detonator beforehand (a minute, from the detonator's card), it goes off only to it.
        const paired = (play.paired ?? []).includes(name);
        out.push({
          key: name,
          label: `${label}${paired ? " (paired)" : ""}`,
          hint: `set here, arms next turn; ${use.radius} ft., DC ${use.dc} ${use.save}${use.damage.length ? `, ${use.damage.map((d) => `${d.dice} ${d.type}`).join(" + ")}` : ""}${use.conditions.length ? `, ${use.conditions.join("/").toLowerCase()}` : ""}${use.lingers ? ", sets the ground ablaze" : ""}`,
          target: "none",
          use: () => {
            const ok = useCombat.getState().itemEffect({
              kind: "mine", label: name, radius: use.radius, dc: use.dc, save: use.save, damage: use.damage, conditions: use.conditions, conditionRounds: EXPLOSIVE_CONDITION_ROUNDS, lingers: use.lingers, paired,
            });
            if (!ok) return false;
            const spent = consume(name);
            const pairs = [...(play.paired ?? [])];
            if (paired) pairs.splice(pairs.indexOf(name), 1);
            saveCharacter({ equipment: spent.equipment, playState: { ...play, paired: pairs } });
            return true;
          },
        });
      } else if (use.kind === "teleport") {
        // A portable teleporter: step through to the enemy picked out, or away from the fight
        for (const mode of ["toward", "away"] as const) out.push({
          key: `${name}:${mode}`,
          label: `${label}: ${mode === "toward" ? "to the enemy picked out" : "away from the enemy"}`,
          hint: `a free square in sight within ${use.feet} ft.; no opportunity attacks`,
          target: mode === "toward" ? "foe" : "none",
          use: (id) => {
            if (mode === "toward" && id === undefined) return !!speed("There is nobody to step to.");
            if (!useCombat.getState().itemEffect({ kind: "teleport", label: name, feet: use.feet, mode, targetId: id })) return false;
            saveCharacter({ equipment: consume(name).equipment });
            return true;
          },
        });
      } else if (use.kind === "accessory" && use.facts.launcher) {
        // A rocketpack's integrated launcher (2026-11-02, the item audit: its text only before): "whenever you would make a ranged weapon
        // attack, you can instead fire this rocket launcher", a rocket carried each time; the rocket bursts round the target, hit or miss
        // (its ammunition's rider), so the burst is what is played (house reading)
        const launcher = use.facts.launcher;
        for (const rocket of Array.from(new Set<string>(character.equipment ?? [])).filter((n) => /^rocket,/i.test(n))) {
          const ru = gearOf(rocket);
          const rider = ru?.kind === "ammo" ? ru.rider : undefined;
          const blast = rider?.burst ? { radius: rider.burst.radius, dc: rider.burst.dc, save: rider.burst.save, damage: [{ dice: rider.burst.dice, type: rider.burst.type }] } : rider?.fire ? { radius: rider.fire.radius, dc: rider.fire.dc, save: "dexterity", damage: [{ dice: rider.fire.dice, type: "fire" }] } : undefined;
          if (!blast) continue;
          out.push({
            key: `${name}:${rocket}`,
            label: `${name}: fire a ${rocket.toLowerCase()} (${(character.equipment as string[]).filter((n) => n === rocket).length} left)`,
            hint: `range ${launcher.normal}/${launcher.long} ft.; ${blast.radius} ft., DC ${blast.dc} ${blast.save}, ${blast.damage.map((d) => `${d.dice} ${d.type}`).join(" + ")}${rider?.condition ? `, ${rider.condition.toLowerCase()}` : ""}`,
            target: "foe",
            use: (id) => {
              if (id === undefined) return !!speed("There is nobody to fire at.");
              const ok = useCombat.getState().itemEffect({ kind: "explosive", label: rocket, targetId: id, radius: blast.radius, maxFeet: launcher.long, dc: blast.dc, save: blast.save, damage: blast.damage, conditions: rider?.condition ? [rider.condition] : [], conditionRounds: rider?.rounds ?? 1 });
              if (!ok) return false;
              saveCharacter({ equipment: consume(rocket).equipment });
              return true;
            },
          });
        }
      } else if (use.kind === "extinguisher") {
        out.push({
          key: name,
          label,
          hint: `${use.cone}-ft. cone toward the enemy picked out: puts out fires; DC ${use.dc} Constitution or blinded`,
          target: "foe",
          use: (id) => {
            if (id === undefined) return !!speed("There is nobody to spray toward.");
            if (!useCombat.getState().itemEffect({ kind: "extinguish", label: name, targetId: id, cone: use.cone, dc: use.dc })) return false;
            const spent = consume(name, use.uses);
            saveCharacter({ equipment: spent.equipment, playState: { ...play, charges: spent.charges } });
            return true;
          },
        });
      } else if (use.kind === "calibrator") {
        // A calibrator (vibroweapons, handwraps) or collimator (lightweapons): as an action, +1 damage and its property for the fight
        const fits = carriedWeapons(character).some((w) => !w.ranged && w.type.toLowerCase().includes(use.weapon));
        if (!fits) continue;
        out.push({
          key: name,
          label,
          hint: `+${use.damage} damage${use.property ? `, ${use.property}` : ""} on your ${use.weapon}`,
          target: "none",
          use: () => {
            if (!useCombat.getState().itemEffect({ kind: "calibrate", label: name, damage: use.damage, property: use.property })) return false;
            saveCharacter({ equipment: consume(name).equipment });
            return true;
          },
        });
      } else if (use.kind === "antidote") {
        out.push({
          key: name,
          label,
          hint: "cures a poison",
          target: "none",
          use: () => {
            const cured = (character.conditions ?? []).includes("Poisoned");
            useCombat.setState((s) => ({
              combatants: s.combatants.map((c) => (c.isPlayer ? { ...c, conditions: (c.conditions ?? []).filter((x) => x.name !== "Poisoned") } : c)),
              combatLog: [...s.combatLog, `${character.name} uses ${name}${cured || s.combatants.find(isMine)?.conditions?.some((x) => x.name === "Poisoned") ? " and the poison is neutralized" : ": advantage against poison for an hour"}.`],
            }));
            const spent = consume(name, use.uses);
            saveCharacter({ equipment: spent.equipment, playState: { ...play, charges: spent.charges, protectedUntil: clockNow() + 60 }, ...(cured ? { conditions: (character.conditions ?? []).filter((c: string) => c !== "Poisoned") } : {}) });
            return true;
          },
        });
      }
    }
    return out;
  })();

  // What the character can use in a real-time fight (the shooter's item belt, shared/logic/shooter.ts GearAct; 2026-11-02, the user: every item
  // its use there too), read from each item's rules as `combatItems` reads them for the tabletop: dice at their average, a kit's uses left
  // A power an item casts (named in its text: shared/logic FightFacts.casts), read as the character would play it (realtimePowers), free of points
  const itemPower = (name: string): RtPower | undefined => {
    const row = (powerData as any[]).find((p) => String(p.name).toLowerCase() === name.toLowerCase());
    const read = row ? realtimePowers([row], Number(character?.level) || 1, character?.abilityScores)[0] : undefined;
    return read ? { ...read, cost: 0, item: true } : undefined;
  };
  // What a ring of storing holds (its text: "When found, it contains 1d7 - 1 levels of stored force powers chosen by the GM"): the GM's choice
  // taken by the ring's name (house rule): powers of its kind that a fight can play, up to its levels, refilled at a long rest
  const storedPowers = (ring: string, s: NonNullable<FightFacts["stores"]>): RtPower[] => {
    const pool = (powerData as any[]).filter((p) => /tech/i.test(String(p.powerType)) === (s.kind === "tech") && Number(p.level) >= 1 && Number(p.level) <= Math.min(s.top, s.levels));
    const out: RtPower[] = [];
    let left = s.levels;
    for (let i = 0; i < pool.length && left > 0 && out.length < 4; i++) {
      const p = pool[(hashString(`${ring}|${i}`) + i * 7) % pool.length];
      if (Number(p.level) > left || out.some((x) => x.name === p.name)) continue;
      const read = itemPower(p.name);
      if (!read) continue;
      out.push(read);
      left -= Number(p.level);
    }
    return out;
  };
  const fightGear = (): FightGear[] => {
    if (!character) return [];
    const carried = (character.equipment ?? []) as string[];
    const stock = (name: string, uses?: number) => {
      const n = carried.filter((x) => x === name).length;
      return uses && uses > 1 ? (n - 1) * uses + Math.max(0, uses - (play.charges?.[name] ?? 0)) : n;
    };
    const accessoryFor = (n: string) => accessoryOf({ name: n, description: factsOf(n)?.description });
    const detonator = carried.map(accessoryFor).find((a) => a.detonator)?.detonator;
    const con = modifier(character.abilityScores?.constitution);
    const out: FightGear[] = [];
    for (const name of Array.from(new Set(carried))) {
      const use = gearOf(name);
      const timed = itemFacts?.[name.toLowerCase()]?.timed;
      const add = (act: FightGear["act"], count = stock(name, use && "uses" in use ? use.uses : undefined)) => { if (count > 0) out.push({ name, count, act }); };
      if (timed) {
        if (timed.kind === "collimator") add({ act: "edge", damage: timed.effects.damage ?? 1, saber: /light/i.test(timed.weapon ?? "") });
        else add({ act: "boost", temp: timed.effects.tempHp ?? 0, ac: timed.effects.ac ?? 0, damage: timed.effects.damage ?? 0 });
        continue;
      }
      const acc = accessoryFor(name);
      if (acc.detonator) add({ act: "detonate", range: acc.detonator.range / 5, pairs: acc.detonator.mines }, 1);
      if (acc.launcher) {
        // A rocketpack's own launcher fires the rockets carried
        for (const r of Array.from(new Set(carried)).filter((n) => /^rocket,/i.test(n))) {
          const ru = gearOf(r);
          const rider = ru?.kind === "ammo" ? ru.rider : undefined;
          if (!rider?.burst && !rider?.fire) continue;
          const blast = rider.burst ? blastOf(r, { radius: rider.burst.radius, damage: [{ dice: rider.burst.dice, type: rider.burst.type }], conditions: rider.condition ? [rider.condition] : [], rounds: rider.rounds, ...(rider.fire ? { fire: rider.fire } : {}) }) : blastOf(r, { radius: rider.fire!.radius, damage: [{ dice: rider.fire!.dice, type: "fire" }], lingers: true, fireDice: rider.fire!.dice });
          out.push({ name: `${name}: ${r}`, count: stock(r), act: { act: "rocket", blast, damage: avgDice(rider.base?.dice ?? "2d6") } });
        }
      }
      if (!use) continue;
      if (use.kind === "heal") add({ act: "heal", amount: Math.max(1, Math.round((use.dice ?? 1) * (hitDie + 1) / 2 + con)) });
      else if (use.kind === "repair") add({ act: "heal", amount: Math.max(1, Math.round((use.dice ?? 1) * (hitDieOfSize("Medium") + 1) / 2)), droid: true });
      else if (use.kind === "stabilize") add({ act: "revive", droid: use.target === "droid" });
      else if (use.kind === "antidote") add({ act: "cure" });
      else if (use.kind === "substance") add({ act: "stim", temp: Math.round(avgDice(use.temp)), seconds: 60 });
      else if (use.kind === "poison") add({ act: "coat", damage: avgDice(use.dice) });
      else if (use.kind === "explosive") {
        const blast = blastOf(name, { ...use, rounds: EXPLOSIVE_CONDITION_ROUNDS, fireDice: use.lingers ? use.damage[0]?.dice : undefined });
        if (use.form === "grenade" || use.form === "detonator") add({ act: "throw", blast });
        else add({ act: "set", blast, mine: use.form === "mine", ...(detonator ? { pairs: detonator.mines } : {}) });
      } else if (use.kind === "teleport") add({ act: "blink", range: use.feet / 5 });
      else if (use.kind === "extinguisher") add({ act: "spray", range: use.cone / 5, blind: 6 });
      else if (use.kind === "calibrator") add({ act: "edge", damage: use.damage + avgDice(use.dice), saber: use.weapon === "lightweapon" });
      else if (use.kind === "binders") add({ act: "bind", droid: false });
      else if (use.kind === "bolt") add({ act: "bind", droid: true });
      else if (use.kind === "jammer") add({ act: "jam" }, 1);
    }
    // (2026-11-03) What the items in use give the belt (shared/logic FightFacts, read from their texts): a net or bolas thrown (picked up after:
    // `keep`), a harpoon fired, a shield overloaded or projected, a stealth field or anchored feet switched, a hidden blaster revealed, a blade's
    // own poison, a droid's kits, a jammer or an eye built in, a light, a leap of the boots, the powers an item casts and a ring has stored. What
    // is spent for the rest (`rest`) is counted in the feature uses until a short or long rest, not taken from the pack.
    const uses = play.featureUses ?? {};
    const restKey = (name: string, rest: "short" | "long") => `${rest === "short" ? "item~" : "item:"}${name}`;
    const addRest = (name: string, total: number, rest: "short" | "long", act: FightGear["act"]) => {
      const n = Math.max(0, total - (uses[restKey(name, rest)] ?? 0));
      if (n > 0) out.push({ name, count: n, act, rest });
    };
    const fighter = levelInClass(character, "fighter");
    for (const { source, fight: f } of fightItems) {
      const name = source.split(": ").pop()!;
      if (f.overload) addRest(name, f.overload.uses, f.overload.rest, { act: "overload", reach: f.overload.feet / 5 });
      if (f.amplify) addRest(name, f.amplify.uses, f.amplify.rest, { act: "amplify", ac: 2 });
      if (f.harpoon) out.push({ name, count: 1, keep: true, act: { act: "harpoon", range: f.harpoon.range[1] / 5, damage: avgDice(f.harpoon.dice), cable: f.harpoon.cable / 5 } });
      if (f.cloak) out.push({ name, count: 1, act: { act: "cloak" } });
      if (f.anchor) out.push({ name, count: 1, act: { act: "anchor" } });
      if (f.hiddenGun) addRest(name, 1, "short", { act: "hidden", damage: avgDice(f.hiddenGun.dice), type: f.hiddenGun.type, range: f.hiddenGun.range[1] / 5 });
      if (f.venom) addRest(name, 1, f.venom.rest, { act: "coat", damage: avgDice(f.venom.dice) });
      if (f.kit) {
        addRest(`${name}: restore`, 1, f.kit.rest, { act: "heal", amount: Math.max(1, Math.round(avgDice(f.kit.dice))), ...(f.kit.droid ? { droid: true } : {}) });
        addRest(`${name}: stabilize`, 1, f.kit.rest, { act: "revive", droid: f.kit.droid });
        if (f.kit.cures) addRest(`${name}: cure`, 1, f.kit.rest, { act: "cure" });
      }
      if (f.jammer) out.push({ name, count: 1, act: { act: "jam" } });
      if (f.remoteEye) out.push({ name, count: 1, act: { act: "eye", range: 6 } });
      if (f.flashlight) out.push({ name, count: 1, act: { act: "light" } });
      if (f.leap && fighter) addRest(name, Math.ceil(fighter / 2), "long", { act: "leap", range: f.leap.feet / 5 });
      for (const c of f.casts ?? []) {
        const power = itemPower(c.power);
        if (!power) continue;
        if (c.rest === "never") out.push({ name: `${name}: ${power.name}`, count: 1, act: { act: "cast", power } });
        else addRest(`${name}: ${power.name}`, c.uses, c.rest, { act: "cast", power });
      }
      if (f.stores) for (const power of storedPowers(name, f.stores)) addRest(`${name}: ${power.name}`, 1, "long", { act: "cast", power });
    }
    // (a net or bolas carried: thrown, and picked up again after the fight)
    for (const name of Array.from(new Set(carried))) {
      const f = fightFactsOf(name, factsOf(name)?.description ?? "");
      if (f?.snare) out.push({ name, count: carried.filter((x) => x === name).length, keep: true, act: { act: "snare", dc: f.snare.dc } });
    }
    // (what does most first: explosives, then healing)
    const rank: Record<string, number> = { throw: 0, rocket: 1, heal: 2, set: 3, detonate: 4, revive: 5 };
    return out.sort((a, b) => (rank[a.act.act] ?? 9) - (rank[b.act.act] ?? 9));
  };
  // What a foe carries into a real-time fight (house rule, 2026-11-02; shooter.ts FoeKit): the area actions of its stat block (a sphere or cube
  // thrown, a cone or line sprayed, one round itself), and for people of a soldierly sort now and then a fragmentation grenade and a medpac
  // (drawn from who they are, so the same foe carries the same); a nemesis what it learned to carry against the party (nemesis.ts learnKit)
  const foeKit = (c: any, nem?: NemesisRecord): FoeKit | undefined => {
    const roll = (tag: string) => (hashString(`${c.id}|${c.name}|${tag}`) % 1000) / 1000;
    // (a monster has only its stat block's own: a spit, a breath, a howl; no grenade, medpac or anything learned to carry)
    const beast = monstrous(c);
    const blasts: FoeBlast[] = [];
    for (const s of (c.profile?.specials ?? []) as { name: string; shape?: string; size?: number; range?: number; recharge?: number; perFight?: number; damage?: string; damageType?: string; conditions?: string[]; rounds?: number }[]) {
      if (!s.shape || (!s.damage && !s.conditions?.length)) continue;
      const size = s.size ?? 10;
      const sphere = s.shape === "sphere" || s.shape === "cube" || s.shape === "cylinder";
      // (a sphere it can aim is thrown; one with no range is round the creature itself)
      const thrown = sphere && !!s.range;
      const radius = s.shape === "cube" ? size / 2 : size;
      const kind = blastOf(s.name, { radius: thrown ? radius : 5, damage: s.damage ? [{ dice: s.damage, type: s.damageType ?? "kinetic" }] : [], conditions: s.conditions, rounds: s.rounds });
      blasts.push({
        kind, thrown, ...(s.shape === "line" ? { line: true } : {}), ...(sphere && !thrown ? { around: true } : {}), ...(beast ? { natural: true } : {}),
        range: thrown ? (s.range ?? 30) / 5 : (sphere ? radius : size) / 5,
        left: s.perFight ?? (s.recharge ? 99 : 1), every: s.recharge ? Math.min(30, 36 / Math.max(1, 7 - s.recharge)) : 12, cd: 2 + roll(s.name) * 4,
      });
    }
    const throwable = (name: string) => {
      const use = gearOf(name);
      if (use?.kind !== "explosive" || (use.form !== "grenade" && use.form !== "detonator")) return;
      const same = blasts.find((b) => b.kind.name === name);
      if (same) return void same.left++;
      blasts.push({ kind: blastOf(name, { ...use, rounds: EXPLOSIVE_CONDITION_ROUNDS, fireDice: use.lingers ? use.damage[0]?.dice : undefined }), thrown: true, range: 8, left: 1, every: 8, cd: 3 + roll(name) * 4 });
    };
    if (beast) return blasts.length ? { blasts, medpacs: 0, heal: 0 } : undefined;
    const who = `${c.name} ${c.role ?? ""}`;
    const person = !/droid|construct|beast|wildlife|horror/i.test(`${c.creature ?? ""} ${c.role ?? ""}`);
    const soldierly = person && /soldier|trooper|guard|officer|mercenary|hunter|captain|marauder|security|police|enforcer|bounty|thug|pirate|raider/i.test(who);
    let medpacs = 0;
    let antidote = false;
    let extinguisher = false;
    if (soldierly && c.rangedAttacker && roll("grenade") < 0.3) throwable("Grenade, fragmentation");
    if (soldierly && (c.leader || roll("medpac") < 0.35)) medpacs++;
    for (const n of nem?.kit ?? []) {
      if (/medpac/i.test(n)) medpacs++;
      else if (/antitox/i.test(n)) antidote = true;
      else if (/extinguisher/i.test(n)) extinguisher = true;
      else throwable(n);
    }
    if (nem && nem.rank >= 2) medpacs++;
    if (!blasts.length && !medpacs && !antidote && !extinguisher) return undefined;
    return { blasts, medpacs, heal: Math.round((hitDieOfSize(c.size) + 1) / 2 + 2), antidote, extinguisher };
  };
  // A caster in a real-time fight (2026-11-16, batch G: a foe's or a companion's stat block with a Forcecasting or Techcasting trait,
  // shared/logic castingOf): its powers read from their texts as the party's are (realtimePowers, at its caster level and with its own ability
  // scores), its points, and its uses a day. HOUSE RULE: one that casts innately (uses a day and no points) pays no points for them.
  const casterOf = (c: any): Partial<Unit> => {
    const monsters = monsterData as unknown as Sw5eMonster[];
    const monster = (c.statBlockId && monsters.find((m) => m.id === c.statBlockId)) || monsters.find((m) => m.name === c.name);
    const casting: StatCasting | undefined = c.profile?.casting ?? (monster ? statProfile(monster).casting : undefined);
    if (!casting) return {};
    const rows = casting.powers.map((p) => (powerData as any[]).find((x) => x.name === p.name)).filter(Boolean);
    // (no stat block to hand: the ability that gives its save DC)
    const mod = casting.dc ? casting.dc - 8 - (2 + Math.floor((Math.max(1, casting.level) - 1) / 4)) : 2;
    const scores = monster ? { intelligence: monster.intelligence, wisdom: monster.wisdom, charisma: monster.charisma } : { intelligence: 10 + 2 * mod, wisdom: 10 + 2 * mod, charisma: 10 + 2 * mod };
    const innate = casting.points === undefined;
    const powers = realtimePowers(rows, Math.max(1, casting.level), scores, 40).map((w) => (innate ? { ...w, cost: 0 } : w));
    if (!powers.length) return {};
    const perDay = Object.fromEntries(casting.powers.filter((p) => p.perDay).map((p) => [powers.find((w) => w.name === p.name)?.id ?? p.name, p.perDay!]));
    return { powers, points: casting.points ?? 0, perDay, castT: 1.5 + (hashString(`${c.id}|cast`) % 1000) / 500 };
  };
  // A foe with a comlink who calls for help when the fight goes on (house rule: shooter.ts SHOOT.backup): a leader, or one of the watch, a
  // soldier or officer, a guard; not a beast
  const callsForHelp = (c: any) => !monstrous(c) && !/beast|wildlife|horror/i.test(`${c.creature ?? ""} ${c.role ?? ""}`) && (!!c.leader || /guard|soldier|trooper|officer|police|security|enforcer|captain|patrol|sentry/i.test(`${c.name} ${c.role ?? ""}`));

  return {
    pitBout, roadFight, fightAroundParty, foe, startPitBout, fight, combatKit, restGear, startFight, allyOf, mountStat, ammoKit, launchBout, keepPitHp,
    bankPit, exitPit, combatItems,
  };
}
