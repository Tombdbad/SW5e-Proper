import { create } from "zustand";
import { useCharacter, Character } from "./useCharacter";
import { rollDice, sumDiceResults, playerRoll, throwFor, type TableDie } from "@/lib/sw5e/dice";
import { rollOnTable } from "@/lib/stores/useDice";
import { areaWords, buffMechanics, buffSummary, conditionMechanics, describedOutcome, motionFeet, sizeRank, type BuffMods, type DescribedOutcome, type PowerArea, type PowerLater, type PowerMark, type PowerMotion, type PowerStrike, type StrikeRider } from "@/lib/sw5e/rules";
import { conditions as conditionList } from "@/lib/sw5e/conditions";
import type { RoomAsset, StatProfile, StatAttack, StatSpecial, StatSave, ShipFight as ShipFightData, ShipSheet as ShipSheetData, ShipHelmAction, ShipBoost } from "@shared/logic";
import type { AmmoRider } from "@shared/logic";
import { jumpReach, fallPlan, fallOutcome, propertyNumber, hasProperty } from "@shared/logic";
import { shipCombatant, startShipFight, shipMove, shipTurn, shipFire, shipHelm, shipBoost, shipPatch, shipRegenerate, shipDirect, shipInterfere, shipSpecial, shipFlee, endShipTurn, shipAi, shoveAsset, bulkOf, type Bulk } from "@shared/logic";
import { minimumRoll, type CombatFeature, type Amount } from "@/lib/sw5e/characterCalculation";
import { roadBus, shipBus, subscribeShip } from "@/lib/roadBus";

const roll = (quantity: number, sides: number) => sumDiceResults(rollDice(quantity, sides));


export type CombatType = 'personal' | 'starship' | 'vehicle';

export interface StarshipCombatant {
  id: string;
  name: string;
  shipType: string;
  currentSpeed: number;
  maxSpeed: number;
  shields: number;
  maxShields: number;
  hull: number;
  maxHull: number;
  initiative: number;
  weapons: {
    name: string;
    damage: string;
    range: string;
  }[];
  crew: {
    role: string;
    character?: Combatant;
  }[];
}

export interface Combatant {
  id: number | string;
  name: string;
  hp: number;
  // How high it stands, in levels (a level is 10 feet): 0 on the ground, above it on a roof or a catwalk
  z?: number;
  maxHp: number;
  initiative: number;
  armorClass: number;
  isPlayer?: boolean;
  abilities?: {
    strength: number;
    dexterity: number;
    constitution: number;
    intelligence: number;
    wisdom: number;
    charisma: number;
  };
  attackBonus?: number;
  damageBonus?: number;
  // Damage as printed on a stat block or weapon ("1d8 + 3"); used instead of the generic dice
  damageDice?: string;
  // The player's weapons: dice and names for the two kinds of attack
  meleeDice?: string;
  rangedDice?: string;
  meleeWeapon?: string;
  rangedWeapon?: string;
  // The bonus to hit and to damage with each (ability modifier, and proficiency when proficient)
  meleeAttack?: number;
  rangedAttack?: number;
  meleeDamage?: number;
  rangedDamage?: number;
  // Their properties (finesse, light, keen 1, vicious 1 ...) and damage types
  meleeProps?: string[];
  rangedProps?: string[];
  meleeType?: string;
  rangedType?: string;
  // The ability the melee weapon is used with (Strength, or Dexterity for a finesse weapon the character is better with)
  meleeAbility?: "strength" | "dexterity";
  // A weapon focus's critical rider for the melee and the ranged weapon (characterCalculation focusFor, 2026-12-28)
  meleeFocus?: "shaken" | "exposed" | "twice" | "die";
  rangedFocus?: "shaken" | "exposed" | "twice" | "die";
  // A focused critical hit has laid it open: the next attack against it, before that attacker's next turn, has advantage
  exposed?: { by: number | string };
  // More damage dice on each melee hit (a top-grade calibrator), and on an unarmed strike (shock gloves)
  meleeExtra?: { dice: string; type?: string };
  // A melee weapon to throw (the thrown property): how many are left to throw this fight (a returning one always comes back)
  thrown?: { name: string; dice: string; attack: number; damage: number; type?: string; props: string[]; range: [number, number]; ability?: "strength" | "dexterity"; returning: boolean; left: number };
  // The trade chosen for the next attacks (2026-10-26): a dire weapon's penalty to hit for as much more damage (negative), a piercing
  // weapon's bonus to hit for as much less damage (positive); and a defensive weapon's penalty to its first attack and damage of the turn
  // for as much AC until the next turn
  trade?: number;
  defend?: number;
  // Weapon properties chosen for the attacks to come (2026-10-26; Wretched Hives and Expanded Content weapon properties): a bright, biting
  // or corruption weapon's strike that forces a saving throw instead of the attack roll; a penetrating weapon's shot through cover and
  // into the creature behind; a switch weapon's alternate damage (its dice and the types it turns to, and which one is chosen: 0 its own)
  saveStrike?: boolean;
  penetrate?: boolean;
  rangedSwitch?: { dice: string; types: string[] };
  switched?: number;
  // What such a strike leaves: a bright weapon's burn (its damage again at the start of the creature's next turn), a biting weapon's
  // (the creature's first attack before the end of its next turn at disadvantage), a corruption weapon's blight (no hit points regained
  // until the striker's next turn begins: the striker's id)
  afterburn?: { amount: number; type: string };
  shaken?: boolean;
  blighted?: number | string;
  // A second light weapon in the other hand, and the character's unarmed strike (a Martial Arts
  // die or a species' natural weapon), for the bonus action attacks
  offhand?: { name: string; dice: string; attack: number; damage: number; type?: string; props?: string[] };
  unarmed?: { name: string; dice: string; attack: number; damage: number; type?: string; extra?: { dice: string; type?: string } };
  // The player's powers, ready to cast, and the points left to cast them with
  powers?: CombatPower[];
  powerPoints?: number;
  // (Multiclassing) a force-and-tech caster's second pool, for the powers and features of `otherKind` ("you keep your pools separate")
  otherPoints?: number;
  otherKind?: "force" | "tech";
  // Ability modifiers, for saving throws against powers
  saves?: Record<string, number>;
  // Whether a stat block's attack is made at range (melee otherwise)
  rangedAttacker?: boolean;
  // The square it stands on, its speed and how far it has moved this turn (feet), the reach of
  // its melee attack and the normal and long range of its ranged one (feet)
  x?: number;
  y?: number;
  speed?: number;
  moved?: number;
  reach?: number;
  range?: [number, number];
  // For the token drawn on the grid
  size?: string;
  creature?: string;
  role?: string;
  species?: string;
  // Conditions in force (what each does is read from the conditions data, see conditionMechanics)
  conditions?: ActiveCondition[];
  // Fights on the player's side without being the player: a companion (its id is the companion's)
  ally?: boolean;
  // A gang's members share a `gang`; when its `leader` falls the rest break and run (hit points to 0, `fled`)
  gang?: string;
  leader?: boolean;
  fled?: boolean;
  // For the Nemesis system (shared/logic/nemesis.ts): what the party's blows did to this enemy, by damage type, and (on the character)
  // the combat id of the enemy who last struck them
  struck?: Record<string, number>;
  lastHitBy?: string;
  // Temporary hit points, taken before real ones
  tempHp?: number;
  // A substance's high: the ability the extra d3 goes to, the turns it has left and what it gives
  // at the start of each turn
  high?: { name: string; ability?: string; rounds: number; temp?: string; low?: boolean; die?: number };
  // What the character has prepared or coated: a tool's die for one attack, one damage roll and one
  // attack against the character, and a dose of poison on the weapon (the dice, the DC, and whether
  // it has been spent). Spent ones are listed in the fight's `spent`.
  boons?: { attack?: number; damage?: number; damageFlat?: number; ac?: number; poison?: { dice: string; dc: number } };

  // ---- The turn's economy: what the creature has left of its turn (reset when its turn begins)
  // Actions and bonus actions left, reactions left until its next turn, and the attacks still to be
  // made of an Attack action under way (and the kind it began as, for what may follow it)
  actions?: number;
  bonus?: number;
  reactions?: number;
  reactionsPerRound?: number;
  attacksLeft?: number;
  attackKind?: "melee" | "ranged";
  // Feet of movement added by Dashing
  extraMove?: number;
  disengaged?: boolean;
  dodging?: boolean;
  // Hidden from the other side until it attacks
  hidden?: boolean;
  // Attacks recklessly until its next turn (advantage on its melee attacks, and against it)
  reckless?: boolean;
  // Guarding an ally: attacks against that ally have disadvantage while it stands within 5 feet
  guarding?: number | string;
  // Helped: the next attack it makes has advantage
  helped?: boolean;
  // Once-a-turn things already used this turn ("sneak", "quarry")
  usedTurn?: string[];
  // The creature it has marked as its quarry
  marked?: number | string;
  // Armor class added until the start of its next turn (Force Shield)
  acUntil?: number;

  // ---- What the character can do with its class and archetype features (see combatFeatures)
  features?: CombatFeature[];
  // Uses spent of each pool before the next rest, keyed by the feature's pool key
  uses?: Record<string, number>;
  // Focus points left, and the superiority dice (size and number left)
  focus?: number;
  dice?: { size: number; left: number };
  // A state entered at will (a rage), the turns it has left, and whether anything has happened in
  // it since the creature's last turn (a rage ends when nothing has)
  stance?: { label: string; rounds: number; damage: number; resist: string[]; active: boolean };
  // Force points to spend on the next hit for extra dice (Force-Empowered Strikes)
  empower?: number;
  // The maneuver (a feature key) to apply to the next attack
  maneuver?: string;
  // The hit points of each weapon's magazine
  // ---- What a stat block adds: its attacks, area actions and traits
  profile?: StatProfile;
  // Recharges and uses spent by its area actions, by name
  spentSpecials?: string[];
  // Saving throws it may choose to pass (legendary resistance) and the attack it opens with
  resistanceLeft?: number;
  // Damage types halved, doubled or ignored
  resist?: string[];
  vulnerable?: string[];
  immune?: string[];
  // Where it stood at the start of its turn (for a charge)
  turnStart?: { x: number; y: number };
  // The attacks it still has to make this turn, by name (a computer-run creature)
  queue?: string[];
  // Its Dexterity (Stealth) bonus, for the Hide action
  stealth?: number;
  // ---- The character's ammunition (2026-10-21; shared/logic gear.ts): the ranged weapon it feeds, the shots left in it (a bow draws
  // from the reserves, `max` 0), the round loaded (an ammunition item's name; none for the plain one), what each kind of round does, the
  // rounds carried by name, and whether an accessory reloads it for free once a turn. What a fight spends is counted in `spentAmmo`.
  ammo?: { weapon: string; family: string; left: number; max: number; round?: string; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number> };
  spentAmmo?: Record<string, number>;
  // Conditions it cannot be given (a sealed suit's)
  conditionImmune?: string[];
  // Heavily encumbered: disadvantage on Strength, Dexterity and Constitution attacks and saves
  burden?: boolean;
  // (2026-12-28) A co-op member's character in a shared tabletop fight (sitIn): played by that member's commands on its turn (playFor), not by this screen
  member?: string;
  // What its features give advantage or disadvantage on saving throws against (characterCalculation featureSaveEdges): conditions, "poison", damage types,
  // "force powers" / "tech powers"
  saveEdges?: { up: string[]; down: string[] };
  // Levels of exhaustion (the rules data's Exhaustion: 2 halves the speed, 3 gives disadvantage on attack rolls and saving throws, 5 takes
  // the speed to 0; 1, disadvantage on ability checks, is the checks' own)
  exhaustion?: number;
  // A decoy shadow (an item: "disadvantage on attack rolls against you"), and whether it is down until the creature's next turn (hurt)
  decoy?: boolean;
  decoyDown?: boolean;
  // A flying speed (a jetpack, rocket boots, a rocketpack running: it moves over what stands on the floor) and a slowed fall (a repulsor pack)
  fly?: number;
  slowFall?: boolean;
  // Jumping, climbing and falling (2026-10-26; shared/logic jumpReach, fallPlan): a climbing speed (friction grips) and the feet of a
  // grappling hook's line carried; heavy armour worn (a fall's dice are d8s); a jetpack or rocket boots carried but not running, to fire
  // in a burst before the ground
  climber?: { speed?: boolean; hookFeet?: number };
  heavyArmor?: boolean;
  burst?: string;
  // A bipod carried, and deployed: the weapon's Strength requirement is ignored, speed 0
  bipod?: boolean;
  braced?: boolean;
  // The weapon in hand (the first attack is made with whichever was drawn on the way in; "none" after it was stowed), and a holster
  // that is ready (a weapon drawn from it takes no action; a stowed weapon makes it ready again): see `drawPlan`
  inHand?: "melee" | "ranged" | "none";
  holster?: { ready: boolean };
  // A remote detonator carried (the feet it reaches), and the mines paired with it (names, as the pack holds them)
  detonator?: { range: number; paired: string[] };
  // Effects of a device it has saved against and is immune to for the fight (a fire extinguisher's mist)
  immuneTo?: string[];
  // What its armour and shield do (shared/logic gear.ts armorTraits): damage from weapons taken down by `absorb` (at least 1 of it stays),
  // the best of a weapon die rerolled (regulated), an AC bonus against the next attack of whoever hit it (reactive), a narrower critical
  // range against it (avoidant), a low d20 lifted against ion and lightning (insulated), the shield lost for an attack after a critical
  // hit (imbalanced, with the AC it gives)
  armorProps?: { absorb: number; regulated?: boolean; reactive?: number; avoidant?: number; insulated?: number; imbalanced?: boolean; shield?: number };
  // Who hit it since its turn began (reactive armour), and whether a critical hit has left its shield open until its next turn
  reactiveFrom?: (number | string)[];
  open?: boolean;
  // A weapon knocked from its hands by a disarming weapon's critical hit (Wretched Hives, Disarming): it lies at its feet, out of its reactions, until it picks it
  // up at the start of its turn (an object interaction, the Player's Handbook's "pick up a dropped weapon")
  dropped?: string;
  // The beast it rides (2026-12-27, the Player's Handbook's Mounted Combat, a controlled mount): it moves at the mount's speed (and flies if the mount does) and
  // takes the mount's space; an area that catches it catches the mount; the mount down, or itself knocked prone, it saves (Dexterity, DC 10) or is thrown off
  // prone beside it. Its foes strike at the rider (their choice, by the book). Written back to the beast when the fight is over.
  mounted?: { id: string; name: string; hp: number; maxHp: number; ac: number; speed: number; size?: string; fly?: boolean; dex?: number };
  // The mount it was thrown from (or jumped clear of), with its hit points, for the end of the fight
  thrownFrom?: Combatant["mounted"];
  // What a weapon-strike power left on it (rules.ts powerStrike, 2026-12-28), until its caster's next turn begins: damage if it moves, takes a reaction, or
  // stays where it was (`from`); `flat` the caster's modifier where the text gives no dice
  strikeMarks?: { kind: "still" | "moves" | "reacts"; dice?: string; flat?: number; type: string; by: number | string; source: string; from: { x: number; y: number } }[];
  // A hum about it (Sonic Strike, Sonic Charge), until its next turn begins: a hostile creature ending its turn within 5 feet takes this
  hum?: { dice: string; type: string; source: string };
  // Damage a power left to come (rules.ts powerLater): taken at the end of its turn, once, or each turn until it saves (`repeat`, the save ending the power)
  later?: { dice: string; type?: string; source: string; repeat?: boolean; save?: string; dc?: number }[];
  // An interlocking weapon taken apart (`interlock`): its properties as one, and what was in the off hand before
  split?: { props: string[]; offhand?: Combatant["offhand"] };
  // Advantage (1) or disadvantage (-1) on its Stealth to hide, from its armour and gear
  hideMode?: -1 | 0 | 1;
}

// Which side a combatant is on: the player's (with companions) or the enemy's
export const onPartySide = (c: Pick<Combatant, "isPlayer" | "ally">) => !!c.isPlayer || !!c.ally;

export interface ActiveCondition {
  name: string;
  // Turns of the afflicted creature it still lasts; LASTING for the whole fight
  rounds: number;
  // The saving throw that ends it, made at the end of each of the creature's turns
  save?: { ability: string; dc: number };
  // A grapple's escape DC (a stat block's; the Escape action is made against it)
  escape?: number;
  // Who caused it and with what; a concentration power's conditions end when its caster casts another
  by?: number | string;
  source?: string;
  concentration?: boolean;
  // Ends when the creature attacks or casts (invisibility from a power), or when it is hurt (sleep)
  endsOnAttack?: boolean;
  endsOnDamage?: boolean;
  // Ends at the start of the creature's next turn ("blinded until the start of their next turn")
  untilStart?: boolean;
  // A boon from a power (rules.ts powerBuff): the condition then has no entry in the conditions data, and these are what it does
  mods?: BuffMods;
  // (2026-12-28) A mark its caster put on it (Hex, Target Lock: the caster's hits on it deal the dice more), or a note of what a described effect does,
  // kept for its rounds and ending by itself (applyOutcome); both carry empty `mods`, so they change no roll themselves
  mark?: PowerMark;
  note?: string;
}

export const LASTING = 100;

// Where the fight is: a room's plan, or open ground. Squares are 5 feet.
export interface Arena {
  width: number;
  height: number;
  assets: RoomAsset[];
  // What the floor is (the building's type), for drawing it
  floor?: string;
  // Open ground, not a room: there are no walls round it
  open?: boolean;
  // A district's street, with what stands over it: raised floors (roofs, catwalks) at a height in
  // levels, and the ladders and stairs that join one height to another (the foot and the top).
  // The district's id says which map it is, so that the map draws the fight itself.
  platforms?: ArenaPlatform[];
  links?: ArenaLink[];
  district?: string;
  // The world's pull (1 standard; shared/logic gravityOf): jumps go as far divided by it, falls hurt as much more
  gravity?: number;
}
export interface ArenaPlatform {
  z: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface ArenaLink {
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
}
type Square = { x: number; y: number; z?: number };
// A square's key; the ground (height 0) is just "x,y", a raised floor "x,y,z"
export const key = (x: number, y: number, z = 0) => (z ? `${x},${y},${z}` : `${x},${y}`);
export const parseKey = (k: string): { x: number; y: number; z: number } => {
  const [x, y, z = 0] = k.split(",").map(Number);
  return { x, y, z };
};

// Squares between two creatures: a diagonal step counts as one (Player's Handbook grid rule); a
// level of height is two squares (10 feet), and the greatest of the three counts, as for a cube
// (2026-12-24, the Player's Handbook's "Creature Size": a Large creature takes 2 by 2 squares, Huge 3 by 3, Gargantuan 4 by 4, from its own square at the corner
// with the lowest x and y; between two creatures the squares are counted from the nearest square each covers)
export const spanOf = (size?: string): number => (/gargantuan/i.test(size ?? "") ? 4 : /huge/i.test(size ?? "") ? 3 : /large/i.test(size ?? "") ? 2 : 1);
// The size of the space a creature takes: its own, or its mount's when it rides one bigger (Combatant.mounted)
type Spaced = { x?: number; y?: number; z?: number; size?: string; mounted?: { hp: number; size?: string } };
export const spaceOf = (c: Spaced): string | undefined => (c.mounted && c.mounted.hp > 0 && spanOf(c.mounted.size) > spanOf(c.size) ? c.mounted.size : c.size);
const gapOn = (a: number, sa: number, b: number, sb: number) => Math.max(0, b - (a + sa - 1), a - (b + sb - 1));
export const squaresApart = (a: Spaced, b: Spaced) => {
  const [sa, sb] = [spanOf(spaceOf(a)), spanOf(spaceOf(b))];
  return Math.max(gapOn(a.x ?? 0, sa, b.x ?? 0, sb), gapOn(a.y ?? 0, sa, b.y ?? 0, sb), Math.round(Math.abs((a.z ?? 0) - (b.z ?? 0)) * 2));
};
// Every square a creature covers
export const squaresOf = (c: Spaced): [number, number][] => {
  const s = spanOf(spaceOf(c));
  const out: [number, number][] = [];
  for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) out.push([(c.x ?? 0) + dx, (c.y ?? 0) + dy]);
  return out;
};

const covers = (asset: RoomAsset, x: number, y: number) => !asset.side && asset.x <= x && x < asset.x + asset.w && asset.y <= y && y < asset.y + asset.h;
// Whether a square cannot be stood on: off the ground (or off the raised floor), or taken by
// something that blocks, at that height
const solid = (arena: Arena, x: number, y: number, z = 0) => {
  if (z === 0) return x < 0 || y < 0 || x >= arena.width || y >= arena.height || arena.assets.some((a) => a.blocks && !a.z && covers(a, x, y));
  const floor = (arena.platforms ?? []).some((p) => p.z === z && x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height);
  return !floor || arena.assets.some((a) => a.blocks && a.z === z && covers(a, x, y));
};

// What is left of a creature's speed by its conditions and its exhaustion (1 all of it, 0.5 half, 0 none)
export function speedFactor(c: Pick<Combatant, "conditions" | "exhaustion">): number {
  const tired = c.exhaustion ?? 0;
  return Math.min(1, tired >= 5 ? 0 : tired >= 2 ? 0.5 : 1, ...(c.conditions ?? []).map((x) => conditionMechanics(x.name).speed));
}

// Feet a creature can still move this turn, as its conditions allow
export function movementLeft(c: Combatant): number {
  const factor = speedFactor(c);
  // (riding, the mount's speed: Combatant.mounted)
  const speed = c.mounted && c.mounted.hp > 0 ? c.mounted.speed : c.speed ?? 30;
  return Math.max(0, Math.floor((speed * factor) / 5) * 5 + (c.extraMove ?? 0) - (c.moved ?? 0));
}

// Every square a creature can get to with the movement it has left, the feet it costs and how the last step of the way is made.
// Furniture that blocks and other creatures are walked around; no cutting corners. Besides walking and the ladders and stairs
// (2026-10-26, Player's Handbook "Jumping" and "Climbing"; house rules in shared/logic "Jumping, falling and gravity"):
// - a flyer goes up or down to any height beside it, 10 ft. of movement a level;
// - a wall is climbed to the floor over a square beside the creature (a roof's edge, a catwalk) at twice the feet when the creature
//   reaches it at the top of a high jump, at the feet with a climbing speed, or higher with a grappling hook's line (thrown with the
//   action); down again the same way;
// - off a raised floor: a long jump over a gap to the same height (each foot jumped costs a foot), or a jump down that is a fall
//   (`fall`: levels; it ends the move). A way without a fall is always taken before one with.
export type StepHow = "walk" | "stairs" | "fly" | "climb" | "hook" | "jump" | "drop";
export interface Step {
  cost: number;
  from?: string;
  how?: StepHow;
  fall?: number;
}
export function reachable(arena: Arena, combatants: Combatant[], rider: Combatant, limit = movementLeft(rider)): Map<string, Step> {
  // (riding a mount that flies, the rider flies: Combatant.mounted)
  const mover: Combatant = rider.mounted && rider.mounted.hp > 0 && rider.mounted.fly && !rider.fly ? { ...rider, fly: rider.mounted.speed } : rider;
  // (every square each other creature covers; a creature bigger than a square goes only where all of its squares are free: spanOf)
  const taken = new Set(combatants.filter((c) => c.id !== mover.id && c.hp > 0).flatMap((c) => squaresOf({ ...c, x: c.x ?? -1, y: c.y ?? -1 }).map(([x, y]) => key(x, y, c.z ?? 0))));
  // A flyer passes over what stands on the floor (only the edge of the ground stops it)
  const blocked = (x: number, y: number, z: number) => (mover.fly && !z ? x < 0 || y < 0 || x >= arena.width || y >= arena.height : solid(arena, x, y, z));
  const open = (x: number, y: number, z: number) => squaresOf({ x, y, size: spaceOf(mover) }).every(([sx, sy]) => !blocked(sx, sy, z) && !taken.has(key(sx, sy, z)));
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < arena.width && y < arena.height;
  const floorAt = (x: number, y: number, z: number) => (z === 0 ? inside(x, y) : (arena.platforms ?? []).some((p) => p.z === z && x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height));
  // The heights there are floors at, highest first
  const heights = Array.from(new Set([0, ...(arena.platforms ?? []).map((p) => p.z)])).sort((a, b) => b - a);
  const g = arena.gravity ?? 1;
  const hook = (mover.actions ?? 1) > 0 ? mover.climber?.hookFeet ?? 0 : 0;
  const start = { x: mover.x ?? 0, y: mover.y ?? 0, z: mover.z ?? 0 };
  const found = new Map<string, Step>([[key(start.x, start.y, start.z), { cost: 0 }]]);
  const queue: { x: number; y: number; z: number }[] = [start];
  // A way is kept when it is the first found, or better: without a fall, then cheaper
  const offer = (x: number, y: number, z: number, step: Step) => {
    if (step.cost > limit) return;
    const k = key(x, y, z);
    const had = found.get(k);
    if (had && (had.cost === 0 || (had.fall ? 1 : 0) < (step.fall ? 1 : 0) || ((had.fall ? 1 : 0) === (step.fall ? 1 : 0) && had.cost <= step.cost))) return;
    found.set(k, step);
    if (!step.fall) queue.push({ x, y, z });
  };
  // A ladder or a flight of stairs is walked either way, at 10 feet for each level it rises
  const links = (arena.links ?? []).flatMap((l) => [l, { from: l.to, to: l.from }]);
  while (queue.length) {
    const at = queue.shift()!;
    const from = key(at.x, at.y, at.z);
    const here = found.get(from)!.cost;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = at.x + dx;
      const y = at.y + dy;
      if ((!dx && !dy) || !open(x, y, at.z)) continue;
      if (dx && dy && (blocked(at.x + dx, at.y, at.z) || blocked(at.x, at.y + dy, at.z))) continue;
      offer(x, y, at.z, { cost: here + 5, from, how: "walk" });
    }
    for (const link of links) {
      if (link.from.x !== at.x || link.from.y !== at.y || link.from.z !== at.z || !open(link.to.x, link.to.y, link.to.z)) continue;
      offer(link.to.x, link.to.y, link.to.z, { cost: here + 10 * Math.max(1, Math.abs(link.to.z - link.from.z)), from, how: "stairs" });
    }
    if (mover.fly) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        for (const z of heights) if (z !== at.z && floorAt(at.x + dx, at.y + dy, z) && open(at.x + dx, at.y + dy, z)) offer(at.x + dx, at.y + dy, z, { cost: here + Math.max(5, 10 * Math.abs(z - at.z)), from, how: "fly" });
      }
      continue;
    }
    const jump = jumpReach(mover.abilities?.strength ?? 10, (mover.moved ?? 0) + here >= 10, g, mover.size ?? "Medium");
    // How a wall of so many feet is climbed, if it can be, and what it costs
    const climbing = (feet: number): Step | undefined =>
      mover.climber?.speed ? { cost: here + feet, from, how: "climb" } : feet <= jump.reach ? { cost: here + 2 * feet, from, how: "climb" } : feet <= hook ? { cost: here + 2 * feet, from, how: "hook" } : undefined;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      // Up: to the lowest floor over the square beside
      const up = heights.filter((z) => z > at.z && floorAt(at.x + dx, at.y + dy, z)).pop();
      if (up !== undefined && open(at.x + dx, at.y + dy, up)) {
        const step = climbing((up - at.z) * 10);
        if (step) offer(at.x + dx, at.y + dy, up, step);
      }
      if (!at.z) continue;
      // Off the edge: over a gap to the same height, or down to the floor below, climbed when it can be, jumped otherwise
      const most = Math.floor(jump.long / 5) + 1;
      for (let d = 1; d <= Math.max(1, most); d++) {
        const x = at.x + dx * d;
        const y = at.y + dy * d;
        if (!inside(x, y)) break;
        if (floorAt(x, y, at.z)) {
          if (d > 1 && open(x, y, at.z)) offer(x, y, at.z, { cost: here + 5 * d, from, how: "jump" });
          break;
        }
        const below = heights.find((z) => z < at.z && floorAt(x, y, z));
        if (below === undefined || !open(x, y, below)) continue;
        const climb = d === 1 ? climbing((at.z - below) * 10) : undefined;
        offer(x, y, below, climb ?? { cost: here + 5 * d, from, how: "drop", fall: at.z - below });
      }
    }
  }
  return found;
}

// Cover a target has from an attacker: what it stands behind, that is, cover on the line between
// them and within 5 feet of the target (a ship's hull counts from anywhere on the line). One
// thing in the way is half cover (+3 AC, Player's Handbook), more is three-quarters (+5).
export function coverBetween(arena: Arena, from: { x?: number; y?: number; z?: number }, to: { x?: number; y?: number; z?: number }): { bonus: number; name: string; blocked?: string } {
  const [x0, y0, x1, y1] = [from.x ?? 0, from.y ?? 0, to.x ?? 0, to.y ?? 0];
  const [z0, z1] = [from.z ?? 0, to.z ?? 0];
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  const inTheWay = new Set<RoomAsset>();
  // Something that stands higher than the line of fire at that square stops it. Whoever stands on
  // top of it (on the roof of a building) shoots over its edge: the squares of the edge do not
  // stop a line from a roof, those further in do
  const standsOn = (a: RoomAsset, x: number, y: number, z: number) => covers(a, x, y) && z >= (a.height ?? 0);
  const edge = (a: RoomAsset, x: number, y: number) => x === a.x || x === a.x + a.w - 1 || y === a.y || y === a.y + a.h - 1;
  let blocked: string | undefined;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    const level = z0 + ((z1 - z0) * i) / steps;
    const beside = Math.max(Math.abs(x - x1), Math.abs(y - y1)) <= 1;
    for (const asset of arena.assets) {
      const over = asset.height && (standsOn(asset, x0, y0, z0) || standsOn(asset, x1, y1, z1)) && edge(asset, x, y);
      if (asset.height && covers(asset, x, y) && level < asset.height - 0.001 && !over) blocked ??= asset.name.toLowerCase();
      else if (asset.cover && covers(asset, x, y) && (asset.z ?? 0) === z1 && (beside || asset.kind === "ship")) inTheWay.add(asset);
    }
  }
  const names = Array.from(inTheWay).map((a) => a.name.toLowerCase()).join(", ");
  if (blocked) return { bonus: 0, name: "", blocked };
  return inTheWay.size === 0 ? { bonus: 0, name: "" } : inTheWay.size === 1 ? { bonus: 3, name: `half cover: ${names}` } : { bonus: 5, name: `three-quarters cover: ${names}` };
}

// What an attack is made with: its reach or range, which the plan checks it against
export interface WeaponReach {
  reach?: number;
  range?: [number, number];
  // The weapon's properties, for a Strength or Dexterity it needs
  props?: string[];
}

// Whether a creature can act at all: standing, and not held by a condition
const upright = (c: Combatant) => c.hp > 0 && !cannotAct(c);

// Whether an attack can be made from where the attacker stands, and what bears on it: reach and
// range (long range and an enemy within 5 feet give a ranged attack disadvantage), conditions,
// the target's cover, and the turn's own doings: dodging, hiding, reckless attacks, a helper, a
// guard standing by the target, allies at the target's side (pack tactics)
export function attackPlan(arena: Arena, combatants: Combatant[], attacker: Combatant, target: Combatant, type: "melee" | "ranged", weapon: WeaponReach = {}) {
  const feet = squaresApart(attacker, target) * 5;
  const odds = attackOdds(attacker, target, type, feet <= 5);
  const reasons = [...odds.reasons];
  let down = odds.down;
  let up = odds.up;
  let possible = true;
  let why = "";
  if (type === "melee") {
    possible = feet <= (weapon.reach ?? attacker.reach ?? 5);
    if (!possible) why = `${target.name} is ${feet} ft. away`;
  } else {
    const [normal, long] = weapon.range ?? attacker.range ?? [80, 320];
    possible = feet <= long;
    if (!possible) why = `${target.name} is ${feet} ft. away, beyond ${long} ft.`;
    if (possible && feet > normal) {
      down = true;
      reasons.push("long range");
    }
    if (!(attacker.features ?? []).some((f) => f.noCloseRangedPenalty) && combatants.some((c) => c.hp > 0 && onPartySide(c) !== onPartySide(attacker) && !cannotAct(c) && squaresApart(c, attacker) <= 1)) {
      down = true;
      reasons.push("an enemy within 5 feet");
    }
  }
  const cover: { bonus: number; name: string; blocked?: string } = feet > 5 ? coverBetween(arena, attacker, target) : { bonus: 0, name: "" };
  if (cover.blocked) {
    possible = false;
    why = `${cover.blocked} is in the way: ${target.name} cannot be seen from here`;
  }
  // The turn's doings
  if (target.dodging && upright(target)) {
    down = true;
    reasons.push(`${target.name} is dodging`);
  }
  if (target.hidden) {
    down = true;
    reasons.push(`${target.name} is hidden`);
  }
  if (attacker.hidden) {
    up = true;
    reasons.push(`${attacker.name} is hidden`);
  }
  if (attacker.reckless && type === "melee") {
    up = true;
    reasons.push(`${attacker.name} attacks recklessly`);
  }
  if (target.reckless) {
    up = true;
    reasons.push(`${target.name} is reckless`);
  }
  if (attacker.helped) {
    up = true;
    reasons.push("helped");
  }
  if (attacker.burden) {
    down = true;
    reasons.push("heavily encumbered");
  }
  if (target.decoy && !target.decoyDown) {
    down = true;
    reasons.push(`${target.name}'s decoy shadow`);
  }
  if ((attacker.exhaustion ?? 0) >= 3) {
    down = true;
    reasons.push(`exhaustion ${attacker.exhaustion}`);
  }
  if (attacker.shaken) {
    down = true;
    reasons.push("shaken by a biting strike or a focused critical hit");
  }
  if (target.exposed) {
    up = true;
    reasons.push(`${target.name} laid open by a focused critical hit`);
  }
  // A weapon's Strength or Dexterity requirement (Player's Handbook weapon properties): disadvantage unless the wielder meets it; a
  // braced bipod or tripod lifts the Strength one
  for (const [property, ability] of [["strength", "strength"], ["dexterity", "dexterity"]] as const) {
    const need = propertyNumber(weapon.props, property);
    const score = attacker.abilities?.[ability] ?? 10;
    if (need > 1 && score < need && !(property === "strength" && attacker.braced)) {
      down = true;
      reasons.push(`${property === "strength" ? "Strength" : "Dexterity"} ${need} needed`);
    }
  }
  const guard = combatants.find((c) => c.id !== target.id && c.guarding === target.id && upright(c) && squaresApart(c, target) <= 1);
  if (guard) {
    down = true;
    reasons.push(`${guard.name} guards ${target.name}`);
  }
  if (attacker.profile?.traits.some((t) => t.kind === "packTactics")) {
    const mate = combatants.find((c) => c.id !== attacker.id && onPartySide(c) === onPartySide(attacker) && upright(c) && squaresApart(c, target) <= 1);
    if (mate) {
      up = true;
      reasons.push(`pack tactics: ${mate.name} is beside ${target.name}`);
    }
  }
  // Advantage and disadvantage from any number of sources cancel to a straight roll
  const mode = Number(up) - Number(down);
  return { possible, why, mode, crit: odds.crit, barred: odds.barred, reasons, cover, feet, up, down };
}

// The nearest free square to where a creature should stand
function freeSquare(arena: Arena, taken: Set<string>, want: Square): Square {
  const z = want.z ?? 0;
  for (let ring = 0; ring < arena.width + arena.height; ring++) {
    for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
      const x = want.x + dx;
      const y = want.y + dy;
      if (!solid(arena, x, y, z) && !taken.has(key(x, y, z))) return z ? { x, y, z } : { x, y };
    }
  }
  return want;
}

// Moves a creature towards a target until it is within the given distance, as far as its
// movement goes. Returns where it ends up and the feet spent.
function stepTowards(arena: Arena, combatants: Combatant[], mover: Combatant, target: Combatant, withinFeet: number): { x: number; y: number; z: number; cost: number } {
  const here = { x: mover.x ?? 0, y: mover.y ?? 0, z: mover.z ?? 0, cost: 0 };
  if (squaresApart(mover, target) * 5 <= withinFeet) return here;
  // How far every square is from the target, walking round furniture
  const field = reachable(arena, combatants.filter((c) => c.id === target.id), { ...target, id: "field" }, 10000);
  const options = reachable(arena, combatants, mover);
  let best = { ...here, score: Infinity };
  options.forEach((step, k) => {
    const { x, y, z } = parseKey(k);
    const apart = squaresApart({ x, y, z }, target) * 5;
    // Close enough is best, and of those the nearest to walk to; otherwise whatever gets nearest
    // (a fall is worth avoiding: one of more than a level is never taken)
    if ((step as Step).fall && (step as Step).fall! > 1) return;
    const score = (apart <= withinFeet ? step.cost / 1000 : 100 + (field.get(k)?.cost ?? 9999) + step.cost / 1000) + ((step as Step).fall ?? 0) * 40;
    if (score < best.score) best = { x, y, z, cost: step.cost, score };
  });
  return best;
}

const mechanicsOf = (c: Combatant) => (c.conditions ?? []).map((condition) => ({ condition, m: condition.mods ? buffMechanics(condition.mods) : conditionMechanics(condition.name) }));
// What the boons of powers on a creature add up to: armor class, a bonus to saving throws, and the damage types they halve
const boonsOf = (c: Combatant) => {
  const mods = (c.conditions ?? []).flatMap((x) => (x.mods ? [x.mods] : []));
  return { ac: mods.reduce((n, m) => n + (m.ac ?? 0), 0), saves: mods.reduce((n, m) => n + (m.saves ?? 0), 0), resist: mods.flatMap((m) => m.resist ?? []) };
};

// The condition that keeps a creature from acting, if any
export const cannotAct = (c: Combatant): string | undefined => mechanicsOf(c).find((x) => x.m.incapacitated)?.condition.name;

// How conditions on either side bear on an attack: advantage (+1) or disadvantage (-1), whether a
// hit is a critical hit, and the condition that forbids the attack altogether
export function attackOdds(attacker: Combatant, target: Combatant, type: "melee" | "ranged", near = type === "melee") {
  const reasons: string[] = [];
  let up = false;
  let down = false;
  for (const { condition, m } of mechanicsOf(attacker)) {
    if (m.ownAttacks[type]) reasons.push(`${attacker.name} is ${condition.name.toLowerCase()}`);
    up ||= m.ownAttacks[type] > 0;
    down ||= m.ownAttacks[type] < 0;
  }
  let crit = false;
  for (const { condition, m } of mechanicsOf(target)) {
    // What a condition says of attackers within 5 feet and of those further off
    const against = m.attacksAgainst[near ? "melee" : "ranged"];
    if (against) reasons.push(`${target.name} is ${condition.name.toLowerCase()}`);
    up ||= against > 0;
    down ||= against < 0;
    crit ||= m.meleeHitsCrit && near;
  }
  const barred = mechanicsOf(attacker).find((x) => x.m.cantAttackSource && x.condition.by === target.id)?.condition.name;
  return { mode: Number(up) - Number(down), up, down, crit, barred, reasons };
}

// Who an attack or power is aimed at: the enemy picked out if it still stands, else the nearest
// Who is in a power's area (2026-12-24; rules.ts powerArea), on the grid in feet between squares' middles: a radius or cube round the one picked out (it with
// them), or a radius, cone, line or cube from the caster toward them (the caster never). A cone is as wide as it is far (5e's), a line as wide as the text
// says, a cube from the caster lies ahead of them. `choose`: only the caster's foes
export function areaTargets(combatants: Combatant[], caster: Combatant, target: Combatant, area: PowerArea): Combatant[] {
  const at = (c: Combatant) => ({ x: (c.x ?? 0) * 5, y: (c.y ?? 0) * 5 });
  const o = at(caster);
  const t = at(target);
  const dir = Math.hypot(t.x - o.x, t.y - o.y) || 1;
  const [ux, uy] = [(t.x - o.x) / dir, (t.y - o.y) / dir];
  const inside = (c: Combatant): boolean => {
    const p = at(c);
    if (area.at === "target") {
      if (area.shape === "cube") return Math.max(Math.abs(p.x - t.x), Math.abs(p.y - t.y)) <= area.feet / 2;
      return squaresApart(c, target) * 5 <= area.feet;
    }
    if (c.id === caster.id) return false;
    if (area.shape === "radius") return squaresApart(c, caster) * 5 <= area.feet;
    const along = (p.x - o.x) * ux + (p.y - o.y) * uy;
    const across = Math.abs(-(p.x - o.x) * uy + (p.y - o.y) * ux);
    if (along <= 0 || along > area.feet + 2.5) return false;
    if (area.shape === "cone") return across <= along / 2 + 2.5;
    // (a square counts when the area takes in more than its edge)
    if (area.shape === "line") return across < (area.width ?? 5) / 2 + 2.5;
    return across < area.feet / 2 + 2.5;
  };
  return combatants.filter((c) => c.hp > 0 && (c.z ?? 0) === (target.z ?? 0) && inside(c) && (!area.choose || onPartySide(c) !== onPartySide(caster)));
}
// The squares of the arena an area power would take in, cast now at the one picked out (2026-12-27: the map draws them before the cast), each square read
// by areaTargets as if one stood in it; the caster's own squares left out of an area from them
export function areaSquares(arena: Pick<Arena, "width" | "height">, caster: Combatant, target: Combatant, area: PowerArea): [number, number][] {
  const mine = new Set(squaresOf(caster).map(([x, y]) => `${x},${y}`));
  const spots: Combatant[] = [];
  for (let y = 0; y < arena.height; y++) for (let x = 0; x < arena.width; x++) spots.push({ id: `sq:${x},${y}`, name: "", hp: 1, maxHp: 1, x, y, z: target.z } as Combatant);
  return areaTargets(spots, caster, target, { ...area, choose: false })
    .filter((c) => !(area.at === "self" && mine.has(`${c.x},${c.y}`)))
    .map((c) => [c.x ?? 0, c.y ?? 0] as [number, number]);
}
export function pickTarget(combatants: Combatant[], attacker: Combatant, targetId: number | string | null): Combatant | undefined {
  const foes = combatants.filter((c) => onPartySide(c) !== onPartySide(attacker) && c.hp > 0);
  return foes.find((c) => c.id === targetId) ?? [...foes].sort((a, b) => squaresApart(a, attacker) - squaresApart(b, attacker))[0];
}

// Whether a power aimed at an enemy cannot reach it from where the caster stands
export function powerOutOfRange(combatants: Combatant[], caster: Combatant, power: CombatPower, targetId: number | string | null): boolean {
  if (power.range === undefined || power.kind === "heal" || power.kind === "other" || power.onSelf) return false;
  // (an area from the caster: the one picked out only shows which way it goes, it need not be in reach)
  if (power.area?.at === "self") return false;
  const target = pickTarget(combatants, caster, targetId);
  return !!target && squaresApart(caster, target) * 5 > Math.max(5, power.range);
}

// A d20 with advantage or disadvantage
export const rollD20 = (mode = 0): number => {
  const a = roll(1, 20);
  if (!mode) return a;
  const b = roll(1, 20);
  return mode > 0 ? Math.max(a, b) : Math.min(a, b);
};

// The same for the player, thrown on the table (see onTable)
const playerD20 = (mode: number, label: string): number => {
  const faces = playerRoll(mode ? 2 : 1, 20, label);
  return mode ? (mode > 0 ? Math.max(...faces) : Math.min(...faces)) : faces[0];
};

// Runs a store action with the player's dice thrown on the dice-roller overlay (the attack roll, the
// damage dice, the saving throws of the character). Enemy dice are not thrown: they stay random.
// One at a time: a call made while the overlay is up (a second tap, a second enemy step) is ignored
let tableBusy = false;
export const onTable = async (act: () => void): Promise<void> => {
  if (tableBusy) return;
  tableBusy = true;
  try {
    await throwFor(act, {
      save: () => structuredClone(dataOf(useCombat.getState())),
      restore: (saved) => useCombat.setState(structuredClone(saved)),
      request: (label: string, dice: TableDie[]) => rollOnTable(label, dice),
    });
  } finally {
    tableBusy = false;
  }
};

// The state without its actions, which cannot be copied
const dataOf = (s: CombatState) => Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== "function"));

// A saving throw against a DC, as the creature's conditions allow it
// `type`: the damage type of the effect, for Insulated armour (a d20 below its number counts as its number against ion and lightning); `against`: the
// conditions it gives and the kind of power it is, for the features that save with advantage or disadvantage against those (saveEdges)
function savingThrow(c: Combatant, ability: string, dc: number, type?: string, against?: { conditions?: string[]; power?: string }): boolean {
  const all = mechanicsOf(c);
  if (all.some((x) => x.m.autoFailSaves.includes(ability))) return false;
  const high = c.high && c.high.ability === ability ? roll(1, c.high.die ?? 3) * (c.high.low ? -1 : 1) : 0;
  const burdened = !!c.burden && ["strength", "dexterity", "constitution"].includes(ability);
  const tags = [type, ...(against?.conditions ?? []), against?.power && `${against.power} powers`].filter(Boolean).map((t) => String(t).toLowerCase().replace(/^poisoned$/, "poison"));
  const edged = (list?: string[]) => tags.some((t) => (list ?? []).includes(t) || (list ?? []).includes(`${ability}:${t}`));
  const down = all.some((x) => x.m.disadvantageSaves.includes(ability)) || burdened || (c.exhaustion ?? 0) >= 3 || edged(c.saveEdges?.down);
  // A power's boon: advantage on saving throws, set against any disadvantage; a feature's against what the save is against, or on the ability's saves (Danger Sense)
  const up = all.some((x) => x.m.advantageSaves.includes(ability) || x.m.advantageSaves.includes("all")) || edged(c.saveEdges?.up) || (c.features ?? []).some((f) => f.saveAdvantage?.includes(ability));
  const mode = Number(up) - Number(down);
  const d = c.isPlayer ? playerD20(mode, `Saving throw (${ability})`) : rollD20(mode);
  const insulated = type && /^(ion|lightning)$/i.test(type) ? c.armorProps?.insulated ?? 0 : 0;
  return Math.max(d, insulated) + (c.saves?.[ability] ?? 0) + high + boonsOf(c).saves >= dc;
}

// ---- A described effect put on its targets (2026-12-28). A power, feature or trait the fight does not play by itself is cast or used as its text says (its
// points, uses and action spent), its text shown, and what it would do is offered, read from the text where the wording is regular (rules.ts
// describedOutcome): the saving throw it names against the caster's DC, its damage dice by type (half on a save when it says so), healing, temporary hit
// points, a condition and its length, or a note of what it does that lasts so many rounds and ends by itself. The player picks the targets and changes what
// the text leaves open (which effect of a choice); applyOutcome puts it on them, the dice rolled once for all, each target its own save.
export interface OutcomeOffer { source: string; by: number | string; text: string; dc: number; tradition?: string; read: DescribedOutcome; target?: number | string; concentration?: boolean }
export interface OutcomePick {
  targets: (number | string)[];
  save?: { ability: string; dc: number } | null;
  damage?: { dice: string; type: string } | null;
  half?: boolean;
  heal?: string | null;
  temp?: string | null;
  condition?: { name: string; rounds: number } | null;
  note?: { text: string; rounds: number } | null;
}
function applyOutcomeTo(w: Work, offer: OutcomeOffer, pick: OutcomePick) {
  const dice = (d?: string | null) => (d ? Math.max(0, rollDamage(d, false)) : 0);
  const damage = dice(pick.damage?.dice);
  const heal = dice(pick.heal);
  const temp = dice(pick.temp);
  const valid = conditionList.some((c) => c.name === pick.condition?.name);
  for (const id of pick.targets) {
    const i = idx(w, id);
    if (i < 0) continue;
    const c = w.combatants[i];
    const saved = pick.save ? savingThrow(c, pick.save.ability, pick.save.dc, pick.damage?.type, { conditions: pick.condition ? [pick.condition.name] : [], power: offer.tradition }) : false;
    const parts: string[] = [];
    if (pick.save) parts.push(saved ? `saves (${pick.save.ability.slice(0, 3).toUpperCase()} ${pick.save.dc})` : `fails the ${pick.save.ability.slice(0, 3).toUpperCase()} ${pick.save.dc} save`);
    const take = saved ? (pick.half ? Math.floor(damage / 2) : 0) : damage;
    if (pick.damage && take > 0 && c.hp > 0) {
      parts.push(`takes ${Math.floor(take * damageFactor(c, pick.damage.type))} ${pick.damage.type} damage`);
      damageCreature(w, i, take, pick.damage.type, offer.source);
    }
    const now = w.combatants[i];
    let next = now;
    if (heal > 0 && now.hp >= 0) { next = { ...next, hp: Math.min(next.maxHp, next.hp + heal) }; parts.push(`regains ${heal} hit points`); }
    if (temp > 0) { next = { ...next, tempHp: Math.max(next.tempHp ?? 0, temp) }; parts.push(`gains ${temp} temporary hit points`); }
    if (pick.condition && valid && !saved && !(next.conditionImmune ?? []).includes(pick.condition.name) && next.hp > 0) {
      next = withConditions(next, [{ name: pick.condition.name, rounds: Math.max(1, pick.condition.rounds), by: offer.by, source: offer.source, concentration: offer.concentration }]);
      parts.push(`is ${pick.condition.name.toLowerCase()} for ${pick.condition.rounds >= LASTING ? "the fight" : `${pick.condition.rounds} turn${pick.condition.rounds === 1 ? "" : "s"}`}`);
    }
    if (pick.note?.text.trim() && !(pick.save && saved)) {
      next = withConditions(next, [{ name: `${offer.source}: ${pick.note.text.trim().slice(0, 60)}`, rounds: Math.max(1, pick.note.rounds), by: offer.by, source: offer.source, concentration: offer.concentration, mods: {}, note: pick.note.text.trim() }]);
      parts.push(`${pick.note.text.trim()} (${pick.note.rounds >= LASTING ? "for the fight" : `${pick.note.rounds} turn${pick.note.rounds === 1 ? "" : "s"}`})`);
    }
    w.combatants[i] = next;
    w.log.push(`${offer.source}: ${c.name} ${parts.join(", ") || "is unaffected"}.`);
  }
}

// ---- Grappling and shoving (Player's Handbook, Making an Attack: Grappling, Shoving a Creature; 2026-10-26: the fight had neither, and
// a creature grappled by a stat block's attack could not get out). Each is an ability check contest: Strength (Athletics) against the
// target's Strength (Athletics) or Dexterity (Acrobatics), whichever is better; a grapple or shove takes the place of one attack and
// works on a creature no more than one size larger within reach. A grapple ends when the grappler lets go, is incapacitated, or the two
// are no longer within reach of each other (the book's dragging is not played: walking away lets go, house rule).
export interface Athletic {
  athletics?: number;
  acrobatics?: number;
}
const abilityMod = (c: Combatant, ability: "strength" | "dexterity") => Math.floor(((c.abilities?.[ability] ?? 10) - 10) / 2);
const athleticsOf = (c: Combatant & Athletic) => c.athletics ?? abilityMod(c, "strength");
const acrobaticsOf = (c: Combatant & Athletic) => c.acrobatics ?? abilityMod(c, "dexterity");
// One side's d20 for a contest: the player's on the table; exhaustion gives disadvantage on ability checks
const contestD20 = (c: Combatant, label: string) => {
  const mode = (c.exhaustion ?? 0) >= 1 ? -1 : 0;
  return c.isPlayer ? playerD20(mode, label) : rollD20(mode);
};
export function contest(attacker: Combatant & Athletic, defender: Combatant & Athletic, label: string): { won: boolean; text: string } {
  const a = contestD20(attacker, `${label}: Athletics`) + athleticsOf(attacker);
  const useAcro = acrobaticsOf(defender) > athleticsOf(defender);
  const d = contestD20(defender, `${label}: ${useAcro ? "Acrobatics" : "Athletics"}`) + (useAcro ? acrobaticsOf(defender) : athleticsOf(defender));
  // A tie leaves things as they were (the book: the situation remains the same)
  return { won: a > d, text: `Athletics ${a} against ${useAcro ? "Acrobatics" : "Athletics"} ${d}` };
}
// The grapple holding a creature, if any
export const grappledBy = (held: Combatant) => (held.conditions ?? []).find((c) => c.name === "Grappled");
// Grapples that no longer hold: the grappler down, unable to act, or out of reach of the one held
function looseGrapples(w: { combatants: Combatant[]; log: string[] }) {
  w.combatants = w.combatants.map((c) => {
    const g = grappledBy(c);
    if (!g || g.by === undefined) return c;
    const holder = w.combatants.find((x) => x.id === g.by);
    if (holder && holder.hp > 0 && !cannotAct(holder) && squaresApart(holder, c) <= Math.max(1, Math.floor((holder.reach ?? 5) / 5))) return c;
    w.log.push(`${c.name} is no longer grappled.`);
    return { ...c, conditions: (c.conditions ?? []).filter((x) => !(x.source === "a grapple" && x.by === g.by)) };
  });
}

// Adds conditions to a creature; one it already has is replaced
function withConditions(c: Combatant, added: ActiveCondition[]): Combatant {
  const names = added.map((a) => a.name);
  return { ...c, conditions: [...(c.conditions ?? []).filter((x) => !names.includes(x.name)), ...added] };
}

// Takes hit points off a creature; damage ends the conditions that say so (a sleeper wakes)
const hurt = (c: Combatant, amount: number): Combatant => {
  const absorbed = Math.min(c.tempHp ?? 0, amount);
  return {
    ...c,
    tempHp: (c.tempHp ?? 0) - absorbed,
    hp: Math.max(0, c.hp - (amount - absorbed)),
    conditions: c.conditions?.filter((x) => !x.endsOnDamage),
  };
};

const lasts = (rounds: number) => (rounds >= LASTING ? "for the fight" : rounds === 1 ? "for 1 turn" : `for ${rounds} turns`);

// A known power with what the app can resolve of it (see powerEffect in lib/sw5e/rules)
export interface CombatPower {
  name: string;
  cost: number;
  // Force or tech: which pool pays for it (a force-and-tech multiclass keeps two)
  tradition?: "force" | "tech";
  kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other";
  dice?: string;
  // A weapon attack made as part of the casting, and what rides on its hit (kind "strike"; rules.ts powerStrike)
  strike?: PowerStrike;
  // A boon for the caster (kind "buff"; rules.ts powerBuff)
  buff?: BuffMods;
  temp?: string;
  dodge?: boolean;
  flat?: boolean;
  save?: string;
  halfOnSave?: boolean;
  halfOnMiss?: boolean;
  conditions?: string[];
  conditionRounds?: number;
  repeatSave?: boolean;
  hitPointPool?: string;
  onSelf?: boolean;
  concentration?: boolean;
  endsOnAttack?: boolean;
  endsOnDamage?: boolean;
  // Feet: 0 the caster only, 5 touch; no figure, no limit
  range?: number;
  // What its casting takes: an action (the default), a bonus action, a reaction, or longer
  castTime?: "action" | "bonus" | "reaction" | "long";
  // It moves a creature or an object (read from its text: rules.ts powerMotion)
  motion?: PowerMotion;
  // A save power's area (rules.ts powerArea): every creature in it saves
  area?: PowerArea;
  // Damage it leaves to come (rules.ts powerLater)
  later?: PowerLater;
  // (2026-12-28) A power the fight does not play by itself: its text, what it would put on its targets for the player to apply (rules.ts describedOutcome,
  // offerOutcome), and a mark it puts on its target (rules.ts powerMark)
  text?: string;
  outcome?: DescribedOutcome;
  mark?: PowerMark;
  summary: string;
  // The caster's numbers for this power
  modifier: number;
  attack: number;
  dc: number;
  // A flat bonus to its damage and healing rolls (a machinist's catalyzer on a tech power)
  bonus?: number;
}

export type CombatOutcome = "victory" | "stable" | "dead" | "left" | null;

// What using an item does in a fight. The numbers (the amount healed, the dice and DCs of an
// explosive) are read from the item's text by the caller.
export type ItemEffect =
  | { kind: "heal"; label: string; targetId: number | string; amount: number }
  | { kind: "stabilize"; label: string; targetId: number | string; to: number }
  | { kind: "explosive"; label: string; targetId: number | string; radius: number; maxFeet: number; dc: number; save: string; damage: { dice: string; type: string }[]; conditions: string[]; conditionRounds: number }
  | { kind: "substance"; label: string; ability?: string; temp?: string; rounds: number }
  | { kind: "poison"; label: string; dice: string; dc: number }
  // A calibrator or collimator applied to the melee weapon (gear.ts calibratorOf): +N damage and a property for the fight
  | { kind: "calibrate"; label: string; damage: number; attack?: number; dice?: string; property?: string }
  // A fire extinguisher: a cone toward the creature picked out snuffs unenhanced fires and blinds those who fail the save
  | { kind: "extinguish"; label: string; targetId: number | string; cone: number; dc: number; save?: string }
  // A mine set where the character stands: it arms at the start of their next turn, and goes off for anyone who comes within its radius
  // (or when its detonator is used, if it was paired)
  // A portable teleporter: the character steps through a portal pair to a free square in sight, up to `feet` (and five beyond: they come
  // out within 5 feet of the far portal), either to the one picked out or away from every enemy; the portals are not drawn and nobody else
  // uses them (the book lets anyone pass until the start of the user's next turn: not played)
  | { kind: "teleport"; label: string; feet: number; mode: "toward" | "away"; targetId?: number | string }
  | { kind: "mine"; label: string; radius: number; dc: number; save: string; damage: { dice: string; type: string }[]; conditions: string[]; conditionRounds: number; paired: boolean; lingers?: boolean };

// ---------------------------------------------------------------------------------------------
// Dice and damage
// ---------------------------------------------------------------------------------------------

// Rolls "2d6 + 1" or "1d8 + 1d4 - 1": a critical hit rolls the dice twice, and `extraDice` more of
// the first die besides (Brutal Critical); a hit always does at least 1. `label` (the player's roll)
// throws the dice on the table under that name.
export function rollDamage(expression: string, isCritical: boolean, extraDice = 0, threshold = false, regulated = false, label?: string): number {
  const terms = expression.replace(/\s+/g, "").match(/[+-]?[^+-]+/g) ?? [];
  let total = 0;
  let first = true;
  for (const term of terms) {
    const sign = term.startsWith("-") ? -1 : 1;
    const body = term.replace(/^[+-]/, "");
    const dice = body.match(/^(\d+)d(\d+)$/);
    if (dice) {
      const count = Number(dice[1]) * (isCritical ? 2 : 1) + (isCritical && first ? extraDice : 0);
      first = false;
      const sides = Number(dice[2]);
      const thrown = (n: number) => (label === undefined ? rollDice(n, sides) : playerRoll(n, sides, label));
      if (threshold || regulated) {
        // A minimum roll threshold: a die cannot roll below it (Player's Handbook, chapter 7)
        // Regulated armour: a die that rolls its maximum is rolled again, and the new roll stands; the
        // rerolls are thrown together with the dice, in one go
        const low = (r: number) => (threshold ? Math.max(r, minimumRoll(sides)) : r);
        const rolled = thrown(count).map(low);
        const rerolls = regulated ? thrown(rolled.filter((r) => r === sides).length).map(low) : [];
        for (const r of rolled) total += sign * (regulated && r === sides ? rerolls.shift()! : r);
      } else total += sign * sumDiceResults(thrown(count));
    } else total += sign * (Number(body) || 0);
  }
  return Math.max(1, total);
}

// An amount of the kind features give: dice and a flat part
export const rollAmount = (amount: Amount, isCritical = false): number => (amount.dice ? rollDamage(amount.dice, isCritical) : 0) + amount.flat;

// The number of dice in an expression ("2d6 + 3" is 2)
const diceIn = (expression: string) => Number(expression.match(/(\d+)d\d+/)?.[1] ?? 0);

// The size of the first die in an expression ("1d8 + 3" is 8)
const dieSize = (expression: string) => Number(expression.match(/\d+d(\d+)/)?.[1] ?? 0);

const dieRoll = (sides: number) => roll(1, sides);

// What the character's chosen trade does to this attack: dire (up to its number: less to hit, as much more damage), piercing (more to
// hit, less damage), defensive (less to hit and to damage on the turn's first attack, as much AC until the next turn)
export function tradeOf(c: Combatant, spec: AttackSpec): { attack: number; damage: number; ac: number } {
  const out = { attack: 0, damage: 0, ac: 0 };
  const t = c.trade ?? 0;
  const dire = propertyNumber(spec.properties, "dire");
  const piercing = propertyNumber(spec.properties, "piercing");
  if (t < 0 && dire) {
    const n = Math.min(dire, -t);
    out.attack -= n;
    out.damage += n;
  } else if (t > 0 && piercing) {
    const n = Math.min(piercing, t);
    out.attack += n;
    out.damage -= n;
  }
  const defensive = propertyNumber(spec.properties, "defensive");
  if ((c.defend ?? 0) > 0 && defensive && !(c.usedTurn ?? []).includes("did:attack")) {
    const n = Math.min(defensive, c.defend!);
    out.attack -= n;
    out.damage -= n;
    out.ac = n;
  }
  return out;
}

// A property's number ("keen 1" is 1), read in shared/logic/gear.ts for both fights; exported here as before
export { propertyNumber };
// Double-weapon fighting (Player's Handbook, chapter 9): after the Attack action with a weapon with the light and double properties held in two hands, a bonus
// action's attack with its other end: its die the number with "double", the ability modifier not added to its attack roll unless it is negative
export function doubleEnd(c: Combatant): NonNullable<Combatant["offhand"]> | undefined {
  const props = c.meleeProps ?? [];
  const d = props.map((p) => /^double \((\d+d\d+)(?: (\w+))?\)/i.exec(p)).find(Boolean);
  if (!d || !hasProperty(props, "light") || c.offhand || c.inHand === "ranged" || c.inHand === "none" || !c.meleeWeapon) return undefined;
  const mod = Math.floor(((c.abilities?.[c.meleeAbility ?? "strength"] ?? 10) - 10) / 2);
  return { name: `${c.meleeWeapon} (other end)`, dice: d[1], attack: (c.meleeAttack ?? 0) - Math.max(0, mod), damage: c.meleeDamage ?? 0, type: d[2] ?? c.meleeType, props: props.filter((p) => !/^double\b/i.test(p)) };
}
// The weapon a creature holds, that can be knocked from its hands: the character's drawn one; a stat block's first attack that is no part of its body
const NATURAL_ATTACK = /\b(claws?|bites?|tail|slam|gore|horns?|tentacles?|sting(er)?|talons?|hoof|hooves|tusks?|fists?|unarmed|beak|pincers?|stomp|crush|constrict|breath|spit|ram|trample|headbutt|kick|punch|touch|tongue|mandibles?|wing)\b/i;
export function weaponHeld(c: Combatant): string | undefined {
  if (c.isPlayer || !c.profile?.attacks?.length) return c.inHand === "none" ? undefined : c.inHand === "ranged" ? c.rangedWeapon : c.meleeWeapon ?? c.rangedWeapon;
  return statSpecs(c).map((s) => s.name).find((n) => !NATURAL_ATTACK.test(n));
}

// ---------------------------------------------------------------------------------------------
// What a creature attacks with
// ---------------------------------------------------------------------------------------------

export interface AttackSpec {
  name: string;
  type: "melee" | "ranged";
  // To hit, and the dice and flat bonus of the damage (a stat block's damage is complete in `dice`)
  bonus: number;
  dice: string;
  damageBonus: number;
  damageType?: string;
  reach: number;
  range?: [number, number];
  properties: string[];
  // Strength or Dexterity, for what a rage adds
  ability?: "strength" | "dexterity";
  // From a stat block: its extra damage and the saving throw that comes with the hit, and a grapple it makes (escape DC)
  extra?: { dice: string; type?: string };
  save?: StatSave;
  grapple?: { dc: number; maxSize?: string; restrains?: boolean };
  statBlock?: boolean;
  // A bonus action attack with the weapon in the other hand: no modifier to damage unless negative
  offhand?: boolean;
  // Its weapon focus's critical rider (Combatant meleeFocus, rangedFocus)
  focusCrit?: "shaken" | "exposed" | "twice" | "die";
}

// What the character attacks with, for each kind of attack
export function playerSpec(c: Combatant, kind: "melee" | "ranged" | "unarmed" | "offhand" | "thrown"): AttackSpec | undefined {
  if (kind === "thrown") {
    const t = c.thrown;
    if (!t || t.left <= 0) return undefined;
    return { name: t.name, type: "ranged", bonus: t.attack, dice: t.dice, damageBonus: t.damage, damageType: t.type, reach: 5, range: t.range, properties: t.props, ability: t.ability ?? "strength" };
  }
  // (2026-12-28) A weapon a power gives (Sonic Fists, Dark Shear: rules.ts powerBuff `weapon`) is the melee weapon while it lasts: proficient, Strength, or
  // Dexterity when it is finesse and that is better
  const giving = kind === "melee" ? (c.conditions ?? []).find((x) => x.mods?.weapon) : undefined;
  const given = giving?.mods?.weapon;
  if (given) {
    const mod = (a: string) => Math.floor(((c.abilities?.[a as keyof typeof c.abilities] ?? 10) - 10) / 2);
    const ability = given.props.includes("finesse") && mod("dexterity") > mod("strength") ? "dexterity" : "strength";
    return { name: giving!.source ?? given.name, type: "melee", bonus: mod(ability) + (c.attackBonus ?? 2), dice: given.dice, damageBonus: mod(ability), damageType: given.type, reach: 5, properties: given.props, ability };
  }
  if (kind === "melee") {
    return {
      name: c.meleeWeapon ?? c.unarmed?.name ?? "Unarmed strike",
      type: "melee",
      bonus: c.meleeAttack ?? Math.floor(((c.abilities?.strength ?? 10) - 10) / 2) + (c.attackBonus ?? 2),
      dice: c.meleeDice ?? c.unarmed?.dice ?? "1",
      damageBonus: c.meleeDice ? c.meleeDamage ?? Math.floor(((c.abilities?.strength ?? 10) - 10) / 2) : c.unarmed ? c.unarmed.damage : Math.floor(((c.abilities?.strength ?? 10) - 10) / 2),
      damageType: c.meleeType ?? c.unarmed?.type,
      reach: c.reach ?? 5,
      properties: c.meleeProps ?? [],
      ability: c.meleeAbility ?? "strength",
      extra: c.meleeDice ? c.meleeExtra : c.unarmed?.extra,
      ...(c.meleeDice && c.meleeFocus ? { focusCrit: c.meleeFocus } : {}),
    };
  }
  if (kind === "ranged") {
    if (!c.rangedDice) return undefined;
    return {
      name: c.rangedWeapon ?? "Ranged weapon",
      type: "ranged",
      bonus: c.rangedAttack ?? Math.floor(((c.abilities?.dexterity ?? 10) - 10) / 2) + (c.attackBonus ?? 2),
      dice: c.switched && c.rangedSwitch ? c.rangedSwitch.dice : c.rangedDice,
      damageBonus: c.rangedDamage ?? Math.floor(((c.abilities?.dexterity ?? 10) - 10) / 2),
      damageType: c.switched && c.rangedSwitch ? c.rangedSwitch.types[(c.switched - 1) % c.rangedSwitch.types.length] : c.rangedType,
      reach: 5,
      range: c.range ?? [80, 320],
      properties: c.rangedProps ?? [],
      ability: "dexterity",
      ...(c.rangedFocus ? { focusCrit: c.rangedFocus } : {}),
    };
  }
  if (kind === "unarmed") {
    const u = c.unarmed ?? { name: "Unarmed strike", dice: "1", attack: Math.floor(((c.abilities?.strength ?? 10) - 10) / 2) + (c.attackBonus ?? 2), damage: Math.floor(((c.abilities?.strength ?? 10) - 10) / 2), type: "kinetic" };
    return { name: u.name, type: "melee", bonus: u.attack, dice: u.dice, damageBonus: u.damage, damageType: u.type, reach: 5, properties: ["finesse"], ability: "strength", extra: u.extra };
  }
  const o = c.offhand;
  // (2026-12-24) No second weapon, but a double one in hand: the attack with its other end (doubleEnd)
  const end = o ? undefined : doubleEnd(c);
  if (end) return { name: end.name, type: "melee", bonus: end.attack, dice: end.dice, damageBonus: end.damage, damageType: end.type, reach: c.reach ?? 5, properties: end.props ?? [], ability: c.meleeAbility ?? "strength", offhand: true };
  // The modifier counts for the off hand's damage only when it is negative, or a style says so
  const modifier = (c.features ?? []).some((f) => f.offhandModifier) ? o?.damage ?? 0 : Math.min(0, o?.damage ?? 0);
  return o && { name: o.name, type: "melee", bonus: o.attack, dice: o.dice, damageBonus: modifier, damageType: o.type, reach: 5, properties: o.props ?? [], ability: "strength", offhand: true };
}

// A stat block's attacks as specs; a creature with no profile (an older world, a companion) has the
// one attack its figures give
export function statSpecs(c: Combatant): AttackSpec[] {
  const fromProfile = (c.profile?.attacks ?? []).map((a: StatAttack): AttackSpec => ({
    name: a.name,
    type: a.ranged ? "ranged" : "melee",
    bonus: a.bonus,
    dice: a.damage,
    damageBonus: 0,
    damageType: a.damageType,
    reach: a.ranged ? 5 : a.range,
    range: a.ranged ? [a.range, a.long ?? a.range * 4] : undefined,
    properties: [],
    extra: a.extra,
    save: a.save,
    grapple: a.grapple,
    statBlock: true,
  }));
  if (fromProfile.length) return fromProfile;
  const ranged = c.rangedAttacker !== false;
  return [{
    name: "Attack",
    type: ranged ? "ranged" : "melee",
    bonus: c.attackBonus ?? 3,
    dice: c.damageDice ?? "1d6",
    damageBonus: 0,
    reach: ranged ? 5 : c.reach ?? 5,
    range: ranged ? c.range ?? [80, 320] : undefined,
    properties: [],
    statBlock: true,
  }];
}

// The attacks a creature makes with its Attack action, by name, as many as it can: a stat block's
// Multiattack, else the best attack once
export function attackPlanFor(c: Combatant, specs: AttackSpec[]): AttackSpec[] {
  const named = (c.profile?.multiattack ?? []).map((n) => specs.find((s) => s.name === n)).filter((s): s is AttackSpec => !!s);
  if (named.length) return named;
  const best = [...specs].sort((a, b) => b.bonus - a.bonus || diceIn(b.dice) - diceIn(a.dice))[0];
  return best ? [best] : [];
}

// How a damage type is taken: 0 immune, 0.5 resistant, 2 vulnerable
export const damageFactor = (c: Combatant, type?: string): number => {
  const t = (type ?? "").toLowerCase();
  if (!t) return 1;
  const stance = c.stance?.resist ?? [];
  if ((c.immune ?? []).includes(t) || (c.profile?.immunities ?? []).includes(t)) return 0;
  if ((c.vulnerable ?? []).includes(t) || (c.profile?.vulnerabilities ?? []).includes(t)) return 2;
  const boon = boonsOf(c).resist;
  if ((c.resist ?? []).includes(t) || (c.profile?.resistances ?? []).includes(t) || stance.includes(t) || boon.includes(t) || boon.includes("all")) return 0.5;
  return 1;
};

// Attacks the character can make as a bonus action now, and why not
export function bonusAttackKinds(c: Combatant): { kind: "unarmed" | "melee" | "ranged" | "offhand"; label: string; source: string }[] {
  if (!c.isPlayer || (c.bonus ?? 0) <= 0 || (c.attacksLeft ?? 0) < 0) return [];
  const did = (what: string) => (c.usedTurn ?? []).includes(`did:${what}`);
  const out: { kind: "unarmed" | "melee" | "ranged" | "offhand"; label: string; source: string }[] = [];
  for (const f of c.features ?? []) {
    if (!f.bonusAttack || !f.bonusAttack.after.some(did)) continue;
    if (f.bonusAttack.unarmed) out.push({ kind: "unarmed", label: `${c.unarmed?.name ?? "Unarmed strike"}`, source: f.name });
    else out.push({ kind: c.meleeDice || !c.rangedDice ? "melee" : "ranged", label: "Weapon attack", source: f.name });
  }
  // Two-weapon fighting (Player's Handbook): after the Attack action with a light weapon, one with another light weapon
  if (c.offhand && did("attack-light") && !out.some((o) => o.kind === "offhand")) out.push({ kind: "offhand", label: c.offhand.name, source: "Two-weapon fighting" });
  // Double-weapon fighting: the same, with the other end of a light double weapon (doubleEnd)
  const end = doubleEnd(c);
  if (end && did("attack-light") && !out.some((o) => o.kind === "offhand")) out.push({ kind: "offhand", label: end.name, source: "Double-weapon fighting" });
  return out;
}

// ---------------------------------------------------------------------------------------------
// The fight's working copy: the creatures, the log and what has ended the fight, changed in place
// by the rules below and then written back to the store in one step
// ---------------------------------------------------------------------------------------------

export interface PendingHit {
  attackerId: number | string;
  targetId: number | string;
  // What was rolled: the attack total against the armor class, the damage and its type, a critical
  attackName: string;
  total: number;
  ac: number;
  damage: number;
  damageType?: string;
  crit: boolean;
  melee: boolean;
  note: string;
  // The saving throw and extra damage that come with the hit
  save?: StatSave;
  extra?: { dice: string; type?: string };
  // More saving throws a hit brings (a weapon's shocking, sonorous or neuralizing property, a round's), and what a fall to 0 hit points
  // does (disintegrate: a Constitution save or dust; a cryo round: frozen in carbonite)
  more?: StatSave[];
  finish?: { dc: number; what: "disintegrated" | "frozen" };
  grapple?: { dc: number; maxSize?: string; restrains?: boolean };
  // A weapon with the disruptive property: the concentration save for this damage is the full damage, not half
  disruptive?: boolean;
  options: { key: string; label: string; kind: "halve" | "reduce" | "ac" | "acDie"; feature: string }[];
}

interface Work {
  combatants: Combatant[];
  log: string[];
  arena: Arena;
  round: number;
  inCombat: boolean;
  outcome: CombatOutcome;
  deathSaves: { successes: number; failures: number };
  pending: PendingHit | null;
  turnDone: boolean;
  currentTurn: number;
  spent: ("attack" | "damage" | "ac" | "poison")[];
  zones: Zone[];
  mines: Mine[];
}

const idx = (w: Work, id: number | string) => w.combatants.findIndex((c) => c.id === id);

// A gang whose leader has fallen breaks and runs: the rest are out of the fight (no hit points
// left to fight with; they are not counted among the slain)
function breakGang(list: Combatant[], log: string[]): Combatant[] {
  const gangs = new Set(list.filter((c) => c.leader && c.gang && c.hp <= 0).map((c) => c.gang));
  if (!gangs.size) return list;
  let ran = false;
  const next = list.map((c) => {
    if (!c.gang || c.leader || c.hp <= 0 || !gangs.has(c.gang)) return c;
    ran = true;
    return { ...c, hp: 0, fled: true };
  });
  if (ran) log.push("With their leader down, the rest of the gang breaks and runs.");
  return next;
}

// Takes hit points off a creature (damage types resisted or doubled, temporary hit points first),
// and settles what that does to the fight: a fallen creature, the party's victory, the character
// down or dead outright. Returns the damage taken.
// Damage to a dying character: a failed death save (two on a critical hit), or death if it is at least the hit point maximum
export function dyingDamage(saves: { successes: number; failures: number }, damage: number, maxHp: number, crit = false): { saves: { successes: number; failures: number }; dead: boolean } {
  if (damage >= maxHp) return { saves, dead: true };
  const next = { ...saves, failures: saves.failures + (crit ? 2 : 1) };
  return { saves: next, dead: next.failures >= 3 };
}
// Keeping a power going when hurt (Player's Handbook, Concentration): a Constitution saving throw, DC 10 or half
// the damage taken, whichever is higher; a weapon with the disruptive property makes it the full damage instead of half (Expanded Content, Disruptive)
export const concentrationDC = (damage: number, disruptive = false) => Math.max(10, disruptive ? damage : Math.floor(damage / 2));
// Whether anyone's power is held by this creature's concentration (a condition it put on someone, itself included, that lasts only while it concentrates)
const holdsPower = (w: { combatants: Combatant[] }, c: Combatant) => w.combatants.some((x) => (x.conditions ?? []).some((cond) => cond.concentration && cond.by === c.id));
function loseConcentration(w: Work, c: Combatant) {
  w.combatants = w.combatants.map((x) => ((x.conditions ?? []).some((cond) => cond.concentration && cond.by === c.id) ? { ...x, conditions: (x.conditions ?? []).filter((cond) => !(cond.concentration && cond.by === c.id)) } : x));
}
export function damageCreature(w: Work, at: number, amount: number, type?: string, attackerName?: string, disruptive = false): number {
  const c = w.combatants[at];
  const adjusted = Math.floor(amount * damageFactor(c, type));
  const before = c.hp;
  w.combatants[at] = { ...hurt(c, adjusted), stance: c.stance ? { ...c.stance, active: true } : c.stance, ...(c.decoy && adjusted > 0 ? { decoyDown: true } : {}) };
  const now = w.combatants[at];
  // Hurt while concentrating: the power ends if the creature falls, or fails its Constitution save (hit points taken, not the damage rolled: temporary ones soak it)
  const lost = before - now.hp + Math.max(0, (c.tempHp ?? 0) - (now.tempHp ?? 0));
  if (adjusted > 0 && lost > 0 && holdsPower(w, c)) {
    if (now.hp <= 0) {
      loseConcentration(w, c);
      w.log.push(`${c.name} can no longer concentrate: the power ends.`);
    } else {
      const dc = concentrationDC(adjusted, disruptive);
      if (!savingThrow(now, "constitution", dc)) {
        loseConcentration(w, c);
        w.log.push(`${c.name} fails a DC ${dc} Constitution save to keep concentrating${disruptive ? " (a disruptive weapon: the full damage)" : ""}: the power ends.`);
      } else w.log.push(`${c.name} keeps concentrating (DC ${dc} Constitution save).`);
    }
  }
  if (before > 0 && now.hp === 0) {
    w.log.push(`${c.name} is ${c.isPlayer ? "down" : "defeated"}!`);
    w.combatants = breakGang(w.combatants, w.log);
    if (!w.combatants.some((x) => !onPartySide(x) && x.hp > 0)) {
      w.log.push("Victory! All enemies defeated.");
      w.inCombat = false;
      w.outcome = "victory";
    } else if (c.isPlayer && c.member) {
      // (a co-op member down in a shared fight: out of it, unconscious and stable, their death saves not played on the host's screen: house rule)
      w.log.push(`${c.name} falls unconscious, out of the fight (stable).`);
    } else if (c.isPlayer) {
      const massive = adjusted - before >= c.maxHp;
      w.log.push(massive ? "The blow kills you outright." : "You fall unconscious and begin making death saving throws.");
      w.deathSaves = { successes: 0, failures: 0 };
      if (massive) {
        w.inCombat = false;
        w.outcome = "dead";
      }
    }
  }
  // Hurt while dying (Player's Handbook, Damage at 0 Hit Points): a death saving throw failure, or death outright if the damage is at
  // least the hit point maximum
  if (before <= 0 && c.isPlayer && !c.member && adjusted > 0 && w.inCombat) {
    const after = dyingDamage(w.deathSaves, adjusted, c.maxHp);
    w.deathSaves = after.saves;
    w.log.push(after.dead && after.saves.failures < 3 ? `${c.name} takes ${adjusted} damage while dying: it kills them outright.` : `${c.name} takes damage while dying: a death saving throw failure (${Math.min(3, after.saves.failures)} of 3).${after.dead ? " You die." : ""}`);
    if (after.dead) {
      w.inCombat = false;
      w.outcome = "dead";
    }
  }
  void attackerName;
  return adjusted;
}

// A creature's armor class now: what it wears, a tool's prepared die (spent once), and what it
// holds up until its next turn (Force Shield)
export const armorClassNow = (c: Combatant, attackerId?: number | string) =>
  c.armorClass + (c.acUntil ?? 0) + boonsOf(c).ac
  // Reactive armour: more AC against the next attack of whoever hit it; an Imbalanced shield, none after a critical hit
  + (attackerId !== undefined && c.reactiveFrom?.includes(attackerId) ? c.armorProps?.reactive ?? 0 : 0)
  - (c.open ? c.armorProps?.shield ?? 0 : 0);

// The points a power or feature of a kind is paid from: the second pool when it holds that kind, else the first
export const pointsKey = (c: Pick<Combatant, "otherKind">, kind?: "force" | "tech"): "powerPoints" | "otherPoints" => (kind && c.otherKind === kind ? "otherPoints" : "powerPoints");

// Feature uses left in a pool, and whether a feature can be paid for now
const usesLeft = (c: Combatant, f: CombatFeature) => (f.uses ? f.uses.max - (c.uses?.[f.pool] ?? 0) : Infinity);
const canPay = (c: Combatant, f: CombatFeature) =>
  !f.cost || f.cost.pool === "die" || (f.cost.pool === "focus" ? (c.focus ?? 0) >= f.cost.points : (c[pointsKey(c, f.cost.kind)] ?? 0) >= f.cost.points);
const pay = (c: Combatant, f: CombatFeature): Combatant => ({
  ...c,
  uses: f.uses ? { ...(c.uses ?? {}), [f.pool]: (c.uses?.[f.pool] ?? 0) + 1 } : c.uses,
  ...(f.cost?.pool === "focus" ? { focus: (c.focus ?? 0) - f.cost.points } : f.cost && f.cost.pool === "power" ? { [pointsKey(c, f.cost.kind)]: (c[pointsKey(c, f.cost.kind)] ?? 0) - f.cost.points } : {}),
});

// A creature that can use a reaction now
const canReact = (c: Combatant) => c.hp > 0 && (c.reactions ?? 1) > 0 && !cannotAct(c);

// What the character could do with a reaction against a hit that has landed
function reactionOptions(target: Combatant, hit: Omit<PendingHit, "options">): PendingHit["options"] {
  if (!target.isPlayer || !canReact(target)) return [];
  const out: PendingHit["options"] = [];
  for (const f of target.features ?? []) {
    if (f.activation !== "reaction" && !f.acDie) continue;
    if (usesLeft(target, f) <= 0 || !canPay(target, f)) continue;
    if (f.reduce) {
      if (f.reduce.against === "ranged" && hit.melee) continue;
      if (f.reduce.against === "melee" && !hit.melee) continue;
      out.push({ key: `reduce:${f.key}`, label: `${f.name}: ${f.reduce.halve ? "halve the damage" : `reduce the damage by ${f.reduce.amount?.dice ?? ""}${f.reduce.amount?.flat ? ` + ${f.reduce.amount.flat}` : ""}`}`, kind: f.reduce.halve ? "halve" : "reduce", feature: f.key });
    }
    if (f.acBonus && hit.total < hit.ac + f.acBonus.flat) {
      out.push({ key: `ac:${f.key}`, label: `${f.name}: +${f.acBonus.flat} to Armor Class (turns this hit into a miss)`, kind: "ac", feature: f.key });
    }
    if (f.acDie && hit.total < hit.ac + dieSize(`1${f.acDie}`) && (target[pointsKey(target, f.cost?.kind)] ?? 0) >= (f.cost?.points ?? 1)) {
      out.push({ key: `acDie:${f.key}`, label: `${f.name}: roll a ${f.acDie} and add it to Armor Class`, kind: "acDie", feature: f.key });
    }
  }
  return out;
}

// Keeps the tally the Nemesis system reads after the fight (see `struck` and `lastHitBy` on a Combatant)
function tally(w: Work, ti: number, attacker: Combatant | undefined, dealt: number, type?: string) {
  const t = w.combatants[ti];
  if (!attacker || dealt <= 0 || !t) return;
  if (t.isPlayer) {
    if (!onPartySide(attacker)) w.combatants[ti] = { ...t, lastHitBy: String(attacker.id) };
    return;
  }
  if (onPartySide(attacker) && !onPartySide(t)) {
    const kind = (type ?? "kinetic").toLowerCase();
    w.combatants[ti] = { ...t, struck: { ...(t.struck ?? {}), [kind]: (t.struck?.[kind] ?? 0) + dealt } };
  }
}

// Lands a hit that has been rolled: the character's chosen reaction (or none) is applied first,
// then damage, then what comes with the hit
function landHit(w: Work, hit: Omit<PendingHit, "options">, choice: PendingHit["options"][number] | null) {
  const ti = idx(w, hit.targetId);
  const ai = idx(w, hit.attackerId);
  if (ti < 0) return;
  let target = w.combatants[ti];
  let damage = hit.damage;
  const parts: string[] = [];
  if (choice) {
    const f = (target.features ?? []).find((x) => x.key === choice.feature);
    if (f) {
      w.combatants[ti] = { ...pay(target, f), reactions: (target.reactions ?? 1) - 1 };
      markBites(w, ti, "reacts", "it takes a reaction");
      target = w.combatants[ti];
      if (choice.kind === "halve") {
        damage = Math.floor(damage / 2);
        parts.push(`${f.name}: damage halved`);
      } else if (choice.kind === "reduce" && f.reduce?.amount) {
        const cut = rollAmount(f.reduce.amount);
        damage = Math.max(0, damage - cut);
        parts.push(`${f.name}: -${cut}`);
      } else if (choice.kind === "ac" && f.acBonus) {
        const bonus = f.acBonus.flat;
        w.combatants[ti] = { ...target, acUntil: (target.acUntil ?? 0) + bonus };
        target = w.combatants[ti];
        if (hit.total < hit.ac + bonus) {
          w.log.push(`${hit.attackName} at ${target.name}: ${f.name} (+${bonus} AC) turns the hit into a miss.`);
          return;
        }
        parts.push(`${f.name}: +${bonus} AC, still hits`);
      } else if (choice.kind === "acDie" && f.acDie) {
        const die = dieRoll(dieSize(`1${f.acDie}`));
        if (hit.total < hit.ac + die) {
          w.log.push(`${hit.attackName} at ${target.name}: ${f.name} (+${die} AC) turns the hit into a miss.`);
          return;
        }
        parts.push(`${f.name}: +${die} AC, still hits`);
      }
    }
  }
  const attacker = w.combatants[ai];
  const factor = damageFactor(target, hit.damageType);
  const dealt = Math.floor(damage * factor);
  w.log.push(
    `${attacker?.name ?? "Something"} hits ${target.name}${hit.note ? ` (${hit.note})` : ""} with ${hit.attackName} for ${dealt} damage${hit.crit ? " (critical hit)" : ""}${factor === 0.5 ? ", resisted" : factor === 2 ? ", vulnerable" : factor === 0 ? ", immune" : ""}${parts.length ? `; ${parts.join("; ")}` : ""}.`,
  );
  damageCreature(w, ti, damage, hit.damageType, attacker?.name, !!hit.disruptive);
  tally(w, ti, attacker, dealt, hit.damageType);
  const after = w.combatants[ti];
  if (!w.inCombat) return;
  // Extra damage and a saving throw that come with the hit (a stat block's stinger, a poison)
  if (hit.extra && after.hp > 0) {
    const extra = rollDamage(hit.extra.dice, hit.crit);
    w.log.push(`${target.name} takes ${Math.floor(extra * damageFactor(after, hit.extra.type))} more ${hit.extra.type ?? ""} damage.`.replace("  ", " "));
    damageCreature(w, ti, extra, hit.extra.type, attacker?.name);
  }
  // A power's boon on the attacker: extra dice on each weapon hit (Force Focus, Dark Aura)
  for (const mods of (attacker?.conditions ?? []).flatMap((x) => (x.mods?.extra ? [x.mods.extra] : []))) {
    if (w.combatants[ti].hp <= 0) break;
    const more = rollDamage(mods.dice, hit.crit);
    const type = mods.type ?? hit.damageType;
    w.log.push(`${target.name} takes ${Math.floor(more * damageFactor(w.combatants[ti], type))} more ${type ?? ""} damage.`.replace("  ", " "));
    damageCreature(w, ti, more, type, attacker?.name);
  }
  // (2026-12-28) A mark the attacker put on the target (Hex, Target Lock: ActiveCondition.mark): its extra dice on each hit
  for (const marked of (w.combatants[ti].conditions ?? []).filter((x) => x.mark && attacker && x.by === attacker.id)) {
    if (w.combatants[ti].hp <= 0) break;
    const more = rollDamage(marked.mark!.dice, hit.crit);
    const type = marked.mark!.type ?? hit.damageType;
    w.log.push(`${target.name} takes ${Math.floor(more * damageFactor(w.combatants[ti], type))} more ${type ?? ""} damage (${marked.source}).`.replace("  ", " "));
    damageCreature(w, ti, more, type, attacker?.name);
  }
  // Damage back at whoever hit (Shocking Shield, Shroud of Darkness: a boon's `thorns`), within its reach
  const thorns = (w.combatants[ti].conditions ?? []).find((x) => x.mods?.thorns)?.mods?.thorns;
  if (thorns && ai >= 0 && w.combatants[ai].hp > 0 && (!thorns.melee || hit.melee) && squaresApart(w.combatants[ai], w.combatants[ti]) * 5 <= thorns.feet) {
    const back = rollDamage(thorns.dice, false);
    w.log.push(`${w.combatants[ai].name} takes ${Math.floor(back * damageFactor(w.combatants[ai], thorns.type))} ${thorns.type} damage back from ${target.name}.`);
    damageCreature(w, ai, back, thorns.type, target.name);
  }
  const now = w.combatants[ti];
  // A stat block's grapple on a hit: held until it escapes (its escape DC), and restrained too where the text says so
  if (hit.grapple && now.hp > 0 && w.inCombat && attacker && (!hit.grapple.maxSize || sizeRank(now.size ?? "Medium") <= sizeRank(hit.grapple.maxSize)) && !(now.conditionImmune ?? []).some((c) => /grappled/i.test(c))) {
    const hold = { rounds: LASTING, by: attacker.id, source: "a grapple", escape: hit.grapple.dc };
    w.combatants[ti] = withConditions(now, [{ name: "Grappled", ...hold }, ...(hit.grapple.restrains ? [{ name: "Restrained", ...hold }] : [])]);
    w.log.push(`${target.name} is grappled${hit.grapple.restrains ? " and restrained" : ""} by ${attacker.name} (escape DC ${hit.grapple.dc}).`);
  }
  if (hit.save && now.hp > 0 && w.inCombat) riderSave(w, ti, hit.save, attacker?.id, hit.attackName);
  for (const more of hit.more ?? []) if (w.combatants[ti].hp > 0 && w.inCombat) riderSave(w, ti, more, attacker?.id, hit.attackName);
  // Brought to 0 hit points by a disintegrating weapon or round: a Constitution save or dust; by a cryo round: frozen in carbonite
  if (hit.finish && w.combatants[ti].hp <= 0 && after.hp >= 0 && target.hp > 0) {
    if (hit.finish.what === "frozen") w.log.push(`${target.name} is frozen in carbonite for an hour.`);
    else if (!savingThrow(w.combatants[ti], "constitution", hit.finish.dc)) w.log.push(`${target.name} fails a DC ${hit.finish.dc} Constitution save and is disintegrated: a pile of fine gray dust.`);
  }
}

// ---------------------------------------------------------------------------------------------
// Weapon riders and ammunition (2026-10-21). A weapon's shocking, sonorous or neuralizing property (or one a calibrator gives) forces a
// save on a hit (Player's Handbook / Expanded Content weapon properties): DC the property's number, 1d4 more and a condition until the
// end of the target's next turn. A round carries its own rider (shared/logic gear.ts `ammoRider`).
// ---------------------------------------------------------------------------------------------

const PROPERTY_RIDERS: { name: string; ability: string; type: string; condition: string }[] = [
  { name: "shocking", ability: "dexterity", type: "lightning", condition: "shocked" },
  { name: "sonorous", ability: "constitution", type: "sonic", condition: "deafened" },
  { name: "neuralizing", ability: "wisdom", type: "psychic", condition: "frightened" },
];
export function propertyRiders(props: string[] | undefined): StatSave[] {
  const out: StatSave[] = [];
  for (const r of PROPERTY_RIDERS) {
    const n = propertyNumber(props, r.name);
    if (n > 1) out.push({ dc: n, ability: r.ability, damage: "1d4", damageType: r.type, conditions: [r.condition], rounds: 1 });
  }
  return out;
}
// A round's rider on a hit, as a saving throw
export function roundSave(rider: AmmoRider | undefined): StatSave | undefined {
  if (!rider?.save || !rider.dc) return undefined;
  return { dc: rider.dc, ability: rider.save, damage: rider.dice, damageType: rider.type, half: rider.half, conditions: rider.condition ? [rider.condition] : undefined, rounds: rider.rounds ?? 1 };
}
// Ground on fire (an incendiary round or mine): those who start their turn in it save or burn
export interface Zone {
  x: number;
  y: number;
  z: number;
  // Squares from the middle
  radius: number;
  save: string;
  dc: number;
  dice: string;
  type: string;
  rounds: number;
  source: string;
}
// Everyone within some squares of a point makes a saving throw (an explosion): damage, half on a save where it says so, and a condition
function areaSave(w: Work, centre: { x?: number; y?: number; z?: number }, squares: number, save: StatSave, by: number | string, source: string) {
  for (let i = 0; i < w.combatants.length; i++) {
    const c = w.combatants[i];
    if (c.hp <= 0 || squaresApart(c, centre) > squares) continue;
    riderSave(w, i, save, by, source);
  }
  w.combatants = breakGang(w.combatants, w.log);
}
// ---- Mines (2026-10-21; the books' text: "set to detonate when a creature comes within up to 15 feet of it or paired with a remote
// detonator. As an action, you can prime and set a mine on a surface you can reach, which arms at the start of your next turn").
// House rules: the party (the one who set it and those with them) knows where it lies and does not set it off; a mine not set off is
// picked up again when the fight is over; a paired mine goes off only to the detonator.
export interface Mine {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  // Feet (the radius within which it goes off and its blast)
  radius: number;
  dc: number;
  save: string;
  damage: { dice: string; type: string }[];
  conditions: string[];
  conditionRounds: number;
  by: number | string;
  // Which side set it (the party's mines do not trip for the party)
  party: boolean;
  armed: boolean;
  paired: boolean;
  // Leaves the ground burning for a minute (an incendiary mine)
  lingers?: boolean;
}
// A blast of a mine: everyone within its radius saves; the damage in full or in half on a save (each kind of damage as its type is
// resisted), conditions on a failed one
function explodeMine(w: Work, mine: Mine) {
  const centre = { x: mine.x, y: mine.y, z: mine.z };
  w.mines = w.mines.filter((m) => m.id !== mine.id);
  for (let i = 0; i < w.combatants.length; i++) {
    const c = w.combatants[i];
    if (c.hp <= 0 || squaresApart(c, centre) * 5 > mine.radius || !w.inCombat) continue;
    const saved = savingThrow(c, mine.save, mine.dc, mine.damage[0]?.type);
    const rolled = mine.damage.map((d) => ({ ...d, amount: rollDamage(d.dice, false) }));
    const total = rolled.reduce((n, d) => n + (saved ? Math.floor(d.amount / 2) : d.amount), 0);
    w.log.push(`${c.name} ${saved ? "saves" : "fails the save"}${total > 0 ? ` and takes ${total} damage` : ""}.`);
    for (const d of rolled) damageCreature(w, i, saved ? Math.floor(d.amount / 2) : d.amount, d.type, mine.label);
    const after = w.combatants[i];
    if (!saved && mine.conditions.length && after.hp > 0 && !(after.conditionImmune ?? []).some((n) => mine.conditions.includes(n))) {
      w.combatants[i] = withConditions(after, mine.conditions.filter((n) => !(after.conditionImmune ?? []).includes(n)).map((name) => ({ name, rounds: mine.conditionRounds, save: { ability: mine.save, dc: mine.dc }, source: mine.label })));
      w.log.push(`${c.name} is ${mine.conditions.join(" and ").toLowerCase()}.`);
    }
  }
  w.combatants = breakGang(w.combatants, w.log);
  // Ground set ablaze burns for a minute (10 rounds), as the ground an incendiary round leaves does
  if (mine.lingers && mine.damage[0]) {
    w.zones.push({ x: mine.x, y: mine.y, z: mine.z, radius: Math.max(0, Math.round(mine.radius / 5) - 1), save: mine.save, dc: mine.dc, dice: mine.damage[0].dice, type: mine.damage[0].type, rounds: 10, source: mine.label });
    w.log.push(`The ground round the ${mine.label} is ablaze.`);
  }
}
// A creature that has come to a square: any armed mine of the other side within its radius that is not paired goes off
function tripMines(w: Work, mi: number) {
  const mover = w.combatants[mi];
  for (const mine of [...w.mines]) {
    if (!mine.armed || mine.paired || mine.party === onPartySide(mover) || mover.hp <= 0 || !w.inCombat) continue;
    if (squaresApart(mover, mine) * 5 > mine.radius) continue;
    w.log.push(`${mover.name} comes within ${mine.radius} ft. of the ${mine.label} set there: it goes off!`);
    explodeMine(w, mine);
  }
}

// Those in a line (5 feet wide) or a cone from the attacker toward a point, `feet` long
function inShape(from: Combatant, toward: { x?: number; y?: number }, shape: "line" | "cone", feet: number, c: Combatant): boolean {
  const dx = (toward.x ?? 0) - (from.x ?? 0);
  const dy = (toward.y ?? 0) - (from.y ?? 0);
  const len = Math.hypot(dx, dy) || 1;
  const cx = (c.x ?? 0) - (from.x ?? 0);
  const cy = (c.y ?? 0) - (from.y ?? 0);
  const along = (cx * dx + cy * dy) / len;
  if (along <= 0 || along * 5 > feet + 2.5) return false;
  const across = Math.abs(cx * dy - cy * dx) / len;
  return shape === "line" ? across <= 0.5 : across <= along * 0.5 + 0.01;
}
// Rounds fired: from the weapon's load, or (a bow) straight from the rounds carried; counted for the party to lose after the fight
function spendRound(w: Work, ai: number, n: number) {
  const c = w.combatants[ai];
  const a = c.ammo;
  if (!a) return;
  if (a.max > 0) {
    w.combatants[ai] = { ...c, ammo: { ...a, left: Math.max(0, a.left - n) } };
    return;
  }
  const round = a.round ?? a.plain;
  const used = Math.min(n, a.reserves[round] ?? 0);
  w.combatants[ai] = { ...c, ammo: { ...a, reserves: { ...a.reserves, [round]: (a.reserves[round] ?? 0) - used } }, spentAmmo: { ...(c.spentAmmo ?? {}), [round]: (c.spentAmmo?.[round] ?? 0) + used } };
}
// Drawing a weapon (Player's Handbook, Equipping and Unequipping Weapons: one object interaction a turn is free, the rest take the action).
// The first attack of a fight is made with the weapon the character came in with; changing to the other kind takes the turn's free
// interaction, a second change the action. A holster (Expanded Content: "draw a weapon stored in a holster without using an action; once
// you've done so, you can't do so again until you store a weapon in the holster as an action") makes one draw free of both.
export function drawPlan(c: Combatant, kind: "melee" | "ranged"): { cost: "none" | "holster" | "interaction" | "action" } {
  if (c.inHand === undefined || c.inHand === kind) return { cost: "none" };
  if (c.holster?.ready) return { cost: "holster" };
  return { cost: (c.usedTurn ?? []).includes("interact") ? "action" : "interaction" };
}
// Takes the draw for an attack of `kind` (the free kinds only; false when it would cost the action and there is no stopping for it)
function takeDraw(w: Work, mi: number, kind: "melee" | "ranged"): boolean {
  const me = w.combatants[mi];
  const plan = drawPlan(me, kind);
  if (plan.cost === "action") {
    w.log.push(`Changing weapons again this turn takes your action: use Switch weapon first.`);
    return false;
  }
  if (plan.cost === "holster") w.combatants[mi] = { ...me, holster: { ready: false }, inHand: kind };
  else if (plan.cost === "interaction") w.combatants[mi] = { ...me, usedTurn: [...(me.usedTurn ?? []), "interact"], inHand: kind };
  else w.combatants[mi] = { ...me, inHand: kind };
  if (plan.cost !== "none") w.log.push(`${me.name} draws ${(kind === "melee" ? me.meleeWeapon : me.rangedWeapon) ?? `the ${kind} weapon`}${plan.cost === "holster" ? " from the holster (no action)" : " (the turn's free object interaction)"}.`);
  return true;
}

// Reloading (Player's Handbook, Reload): an action or a bonus action; free once a turn with an ammo pouch, power belt, bandolier,
// quiver or feed belt for the round. A power cell or generator fills the weapon; cartridges, bolts, darts and rockets go in one a shot
// up to the reload number; a flechette clip or projector canister is three shots (the book: three attacks in a line). Returns why not.
export function reloadPlan(c: Combatant, round?: string): { why: string; take: number; shots: number; cost: "free" | "bonus" | "action" } {
  const a = c.ammo;
  if (!a || a.max <= 0) return { why: "nothing to reload", take: 0, shots: 0, cost: "action" };
  const want = round ?? a.round ?? a.plain;
  const have = a.reserves[want] ?? 0;
  if (have <= 0) return { why: `no ${want.toLowerCase()} left`, take: 0, shots: 0, cost: "action" };
  if (a.left >= a.max && (a.round ?? a.plain) === want) return { why: "it is fully loaded", take: 0, shots: 0, cost: "action" };
  const per = a.shotsPer[want] ?? 1;
  const fills = ["cell", "generator"].includes(a.family);
  const take = fills ? 1 : Math.min(have, Math.ceil(a.max / per));
  const shots = fills ? a.max : Math.min(a.max, take * per);
  const free = a.free && !(c.usedTurn ?? []).includes("reload-free");
  const cost = free ? "free" : (c.bonus ?? 0) > 0 ? "bonus" : "action";
  if (cost === "action" && (c.actions ?? 0) <= 0) return { why: "no action or bonus action left", take, shots, cost };
  return { why: "", take, shots, cost };
}

// A saving throw that comes with a hit or an area action: damage on a failure (half on a success
// when the text says so) and the conditions that go with it
function riderSave(w: Work, at: number, save: StatSave, by: number | string | undefined, source: string) {
  const c = w.combatants[at];
  if (c.hp <= 0) return;
  // A creature that can choose to pass a saving throw does so against a damaging effect
  const passed = c.resistanceLeft && c.resistanceLeft > 0 && (save.damage || save.conditions) && !savingThrow(c, save.ability, save.dc, save.damageType, { conditions: save.conditions });
  let saved = passed ? true : savingThrow(c, save.ability, save.dc, save.damageType, { conditions: save.conditions });
  if (passed) w.combatants[at] = { ...c, resistanceLeft: (c.resistanceLeft ?? 0) - 1 };
  // Evasion: no damage on a successful save and half on a failed one (Dexterity)
  const evasive = save.ability === "dexterity" && ((c.features ?? []).some((f) => f.evasion) || (c.profile?.traits ?? []).some((t) => t.kind === "evasion"));
  let amount = 0;
  if (save.damage) {
    const full = rollDamage(save.damage, false);
    amount = saved ? (save.half || evasive ? (evasive ? 0 : Math.floor(full / 2)) : 0) : evasive && save.half ? Math.floor(full / 2) : full;
  }
  const taken = amount > 0 ? damageCreature(w, at, amount, save.damageType) : 0;
  const after = w.combatants[at];
  let landed = "";
  if (!saved && save.conditions?.length && after.hp > 0 && !save.conditions.some((n) => (after.profile?.conditionImmunities ?? []).includes(n) || (after.conditionImmune ?? []).includes(n.toLowerCase()))) {
    w.combatants[at] = withConditions(after, save.conditions.map((name) => ({
      name: conditionList.find((x) => x.name.toLowerCase() === name)?.name ?? name,
      rounds: save.rounds ?? 1,
      save: (save.rounds ?? 1) > 1 ? { ability: save.ability, dc: save.dc } : undefined,
      by,
      source,
    })));
    landed = `, and is ${save.conditions.join(" and ")}${(save.rounds ?? 1) > 1 ? ` ${lasts(save.rounds ?? 1)}` : ""}`;
  }
  w.log.push(`${c.name} ${passed ? "chooses to succeed" : saved ? "saves" : "fails the saving throw"} (${save.ability.slice(0, 3).toUpperCase()} DC ${save.dc})${taken ? ` and takes ${taken} damage` : ""}${landed}.`);
}

// ---------------------------------------------------------------------------------------------
// Making an attack
// ---------------------------------------------------------------------------------------------

interface AttackFlags {
  // Part of a stat block's or character's own Attack action; false for an opportunity attack etc.
  viaAction?: boolean;
  // The bonus attack that follows another; an opportunity attack
  opportunity?: boolean;
  // Moved this turn in a straight line (a charge): feet
  charged?: number;
}

// One attack from one creature to another, with everything that bears on it: the plan (reach,
// range, cover, advantage), the roll, prepared dice, the weapon's properties, a rage, sneak attack
// and other extra damage, then the target's reactions before the damage lands.
// Returns false when the attack cannot be made (nothing was spent).
// The strikes that force a saving throw instead of the attack roll (Wretched Hives): the property, the save, and what a failed save adds
const SAVE_STRIKES: { prop: string; ability: "dexterity" | "constitution" | "wisdom" }[] = [
  { prop: "bright", ability: "dexterity" },
  { prop: "biting", ability: "constitution" },
  { prop: "corruption", ability: "wisdom" },
];
// The DC is 8 + the attack bonus with the weapon or the property's number, whichever is lower (a specialized weapon's number stands
// alone: house reading of "bypasses the base and cap"); advantage on the attack is disadvantage on the save and the other way round; a
// failed save takes the weapon's damage (house reading: its dice and modifier, not what features add to a hit) and the property's rider
function saveStrike(w: Work, ai: number, ti: number, spec: AttackSpec, attackMode: number, s: (typeof SAVE_STRIKES)[number]): boolean {
  const attacker = w.combatants[ai];
  const target = w.combatants[ti];
  const n = propertyNumber(spec.properties, s.prop);
  const specialized = (spec.properties ?? []).some((p) => new RegExp(`^specialized \\(${s.prop}\\)`, "i").test(p));
  const dc = specialized ? n : Math.min(8 + spec.bonus, n);
  const mode = Math.sign(-attackMode) as -1 | 0 | 1;
  const d = target.isPlayer ? playerD20(mode, `Saving throw (${s.ability})`) : rollD20(mode);
  const total = d + (target.saves?.[s.ability] ?? 0);
  w.combatants[ai] = { ...w.combatants[ai], hidden: false, helped: false };
  const what = `${attacker.name} strikes at ${target.name} with ${spec.name} (${s.prop} ${n}): ${s.ability.slice(0, 3).toUpperCase()} save ${total} against DC ${dc}`;
  if (total >= dc) {
    w.log.push(`${what}, saved.`);
    return true;
  }
  const amount = damageCreature(w, ti, Math.max(1, rollDamage(spec.dice, false, 0, false, false, attacker.isPlayer ? "Damage roll" : undefined) + spec.damageBonus), spec.damageType, attacker.name);
  const after = w.combatants[ti];
  let rider = "";
  if (after.hp > 0) {
    if (s.prop === "bright") {
      const burn = Math.max(1, abilityMod(attacker, spec.ability === "dexterity" ? "dexterity" : "strength"));
      w.combatants[ti] = { ...after, afterburn: { amount: burn, type: spec.damageType ?? "fire" } };
      rider = `; it burns for ${burn} more at the start of its turn`;
    } else if (s.prop === "biting") {
      w.combatants[ti] = { ...after, shaken: true };
      rider = "; its next attack is at disadvantage";
    } else {
      w.combatants[ti] = { ...after, blighted: attacker.id };
      rider = `; it cannot regain hit points until ${attacker.name}'s next turn`;
    }
  }
  w.log.push(`${what}, failed: ${amount} ${spec.damageType ?? ""} damage${rider}.`);
  w.combatants = breakGang(w.combatants, w.log);
  return true;
}

function makeAttack(w: Work, ai: number, ti: number, spec: AttackSpec, flags: AttackFlags = {}): boolean {
  const attacker = w.combatants[ai];
  const target = w.combatants[ti];
  if (!attacker || !target || target.hp <= 0) return false;
  const plan = attackPlan(w.arena, w.combatants, attacker, target, spec.type, { reach: spec.reach, range: spec.range, props: spec.statBlock ? undefined : spec.properties });
  // (laid open by a focused critical hit: this attack has had the advantage, Combatant.exposed)
  if (target.exposed) w.combatants[ti] = { ...w.combatants[ti], exposed: undefined };
  // The character's rounds: none left, no shot; a special round changes the weapon's damage and brings its own rider
  const fed = !spec.statBlock && spec.type === "ranged" && attacker.ammo && attacker.ammo.weapon === spec.name ? attacker.ammo : undefined;
  const loaded = fed ? (fed.max > 0 ? fed.left : fed.reserves[fed.round ?? fed.plain] ?? 0) : 1;
  if (fed && loaded <= 0) {
    w.log.push(`${spec.name} is out of ammunition: reload${fed.max > 0 ? "" : ` (no ${(fed.round ?? fed.plain).toLowerCase()} left)`}.`);
    return false;
  }
  const rider = fed ? fed.riders[fed.round ?? fed.plain] : undefined;
  if (rider?.base) spec = { ...spec, dice: rider.base.dice, damageType: rider.base.type };
  if (rider?.becomes) spec = { ...spec, damageType: rider.becomes };
  // An enhanced round: its bonus to the shot's attack and damage
  if (rider?.bonus) spec = { ...spec, bonus: spec.bonus + rider.bonus, damageBonus: spec.damageBonus + rider.bonus };
  if (plan.barred) {
    w.log.push(`${attacker.name} is ${plan.barred.toLowerCase()} and cannot attack ${target.name}.`);
    return false;
  }
  if (!plan.possible) {
    w.log.push(`${attacker.name} cannot attack: ${plan.why}.`);
    return false;
  }
  if (fed) spendRound(w, ai, 1);
  // A bright, biting or corruption weapon's strike: the target saves instead of the attack roll
  const saving = !spec.statBlock && attacker.isPlayer && attacker.saveStrike && spec.type === "melee" ? SAVE_STRIKES.find((s) => propertyNumber(spec.properties, s.prop) > 0) : undefined;
  if (saving) return saveStrike(w, ai, ti, spec, plan.mode, saving);
  // A penetrating shot: the ammunition of the penetrating number, cover a step less, and the creature behind the target hit as well
  const pen = !spec.statBlock && attacker.isPlayer && attacker.penetrate && spec.type === "ranged" ? propertyNumber(spec.properties, "penetrating") : 0;
  if (pen > 1 && fed) spendRound(w, ai, Math.max(0, Math.min(pen - 1, loaded - 1)));
  // A flechette clip or a projector: no attack roll, a line or a cone toward the target, a save for everyone in it
  if (rider?.area) {
    w.log.push(`${attacker.name} fires ${fed!.round} from ${spec.name} in a ${rider.area.length}-foot ${rider.area.shape}.`);
    const save: StatSave = { dc: rider.area.dc, ability: rider.area.save, damage: rider.area.dice, damageType: rider.area.type, half: rider.area.half, conditions: rider.condition ? [rider.condition] : undefined, rounds: 1 };
    for (let i = 0; i < w.combatants.length; i++) if (i !== ai && w.combatants[i].hp > 0 && inShape(attacker, target, rider.area.shape, rider.area.length, w.combatants[i])) riderSave(w, i, save, attacker.id, fed!.round ?? spec.name);
    w.combatants = breakGang(w.combatants, w.log);
    return true;
  }
  const notes: string[] = [];
  if (plan.mode) notes.push(`${plan.mode > 0 ? "advantage" : "disadvantage"}: ${plan.reasons.join(", ")}`);
  if (plan.cover.name) notes.push(plan.cover.name);
  const d = attacker.isPlayer ? playerD20(plan.mode, "Attack roll") : rollD20(plan.mode);
  let bonus = spec.bonus;
  // A substance's extra d3 on attacks made with its ability
  if (attacker.high && attacker.high.ability === spec.ability) {
    const d3 = dieRoll(attacker.high.die ?? 3) * (attacker.high.low ? -1 : 1);
    bonus += d3;
    notes.push(`${d3 > 0 ? "+" : ""}${d3} ${attacker.high.low ? "low" : "high"}`);
  }
  // A tool's prepared die, once, on an attack
  if (attacker.isPlayer && attacker.boons?.attack && !w.spent.includes("attack")) {
    const die = dieRoll(attacker.boons.attack);
    bonus += die;
    notes.push(`+${die} prepared`);
    w.spent.push("attack");
  }
  // A maneuver applied with the attack roll: its superiority die is added to the roll
  const chosen = attacker.maneuver ? (attacker.features ?? []).find((f) => f.key === attacker.maneuver) : undefined;
  let maneuverUsed: CombatFeature | undefined;
  if (chosen?.maneuver && usesLeft(attacker, chosen) > 0) {
    if (chosen.maneuver.timing === "attack") {
      const die = dieRoll(chosen.maneuver.die);
      bonus += die;
      notes.push(`${chosen.name} +${die}`);
      maneuverUsed = chosen;
    }
  }
  // A prepared die of armor work against one attack
  let guardBonus = 0;
  if (target.isPlayer && target.boons?.ac && !w.spent.includes("ac")) {
    guardBonus = dieRoll(target.boons.ac);
    notes.push(`armor work +${guardBonus} AC`);
    w.spent.push("ac");
  }
  const coverBonus = pen ? (plan.cover.bonus >= 5 ? 3 : 0) : plan.cover.bonus;
  if (pen && plan.cover.bonus) notes.push(`penetrating: cover a step less`);
  const ac = armorClassNow(target, attacker.id) + coverBonus + guardBonus;
  if (target.reactiveFrom?.includes(attacker.id) && target.armorProps?.reactive) notes.push(`reactive armor +${target.armorProps.reactive} AC`);
  if (target.open && target.armorProps?.shield) notes.push(`shield open (-${target.armorProps.shield} AC)`);
  // A dire or piercing weapon's trade, and a defensive weapon's penalty on the first attack of the turn (Expanded Content weapon
  // properties; the character's choice, see setTrade)
  const trade = !spec.statBlock && attacker.isPlayer ? tradeOf(attacker, spec) : { attack: 0, damage: 0, ac: 0 };
  if (trade.attack) {
    bonus += trade.attack;
    notes.push(`${trade.attack > 0 ? "+" : ""}${trade.attack} ${trade.ac ? "defensive" : trade.attack > 0 ? "piercing" : "dire"}`);
  }
  if (trade.ac) w.combatants[ai] = { ...w.combatants[ai], acUntil: (w.combatants[ai].acUntil ?? 0) + trade.ac };
  const total = d === 1 ? 0 : d + bonus;
  // The critical range is 20, or wider by a keen weapon; avoidant armour narrows it (never below 20 alone)
  // (and by a feature: Improved Critical with weapons, Vow of Precision with unarmed strikes)
  const unarmedBlow = /^unarmed strike/i.test(spec.name);
  const featureKeen = Math.max(0, ...(attacker.features ?? []).map((f) => (f.critRange && (f.critRange.with === "unarmed") === unarmedBlow ? f.critRange.by : 0)));
  const critRange = 21 - Math.max(1, propertyNumber(spec.properties, "keen") + featureKeen + 1 - (target.armorProps?.avoidant ?? 0));
  const critHit = d >= critRange && d !== 1;
  const hit = d !== 1 && (total >= ac || critHit);
  const crit = d !== 1 && (critHit || (hit && plan.crit));
  // A stat block's reaction (a parry) that turns the hit into a miss
  let parried = false;
  if (hit && !crit && !target.isPlayer && canReact(target)) {
    const parry = (target.profile?.reactions ?? []).find((r) => r.kind === "acBonus" && r.amount && (r.against === "any" || r.against === spec.type) && total < ac + r.amount);
    if (parry) {
      w.combatants[ti] = { ...target, reactions: (target.reactions ?? 1) - 1 };
      markBites(w, ti, "reacts", "it takes a reaction");
      parried = true;
      w.log.push(`${attacker.name} attacks ${target.name} with ${spec.name}, but ${target.name} uses ${parry.name} (+${parry.amount} AC): miss.`);
    }
  }
  // Attacking gives away a creature that was hidden or invisible by a power
  const revealed = attacker.conditions?.filter((c) => c.endsOnAttack) ?? [];
  const cur = w.combatants[ai];
  w.combatants[ai] = {
    ...cur,
    ...(maneuverUsed ? { ...pay(cur, maneuverUsed), maneuver: undefined } : {}),
    hidden: false,
    helped: false,
    shaken: false,
    stance: cur.stance ? { ...cur.stance, active: true } : cur.stance,
    conditions: revealed.length ? cur.conditions!.filter((x) => !x.endsOnAttack) : cur.conditions,
  };
  if (revealed.length) w.log.push(`${attacker.name} is no longer ${revealed.map((c) => c.name.toLowerCase()).join(" or ")}.`);
  if (parried) return true;
  // A missile, a rocket or a combustive arrow explodes where it strikes, hit or miss; incendiary rounds leave the ground burning
  const explode = () => {
    if (rider?.burst) {
      w.log.push(`${fed!.round} explodes (${rider.burst.radius} ft.).`);
      areaSave(w, target, Math.max(1, Math.round(rider.burst.radius / 5)), { dc: rider.burst.dc, ability: rider.burst.save, damage: rider.burst.dice, damageType: rider.burst.type, half: rider.burst.half }, attacker.id, fed!.round ?? spec.name);
    }
    if (rider?.fire) {
      w.zones.push({ x: target.x ?? 0, y: target.y ?? 0, z: target.z ?? 0, radius: Math.max(0, Math.round(rider.fire.radius / 5) - 1), save: "dexterity", dc: rider.fire.dc, dice: rider.fire.dice, type: "fire", rounds: 10, source: fed!.round ?? spec.name });
      w.log.push(`The ground round ${target.name} is ablaze for a minute.`);
    }
  };
  if (!hit) {
    w.log.push(`${attacker.name} attacks ${target.name} with ${spec.name}${notes.length ? ` (${notes.join("; ")})` : ""} but misses${d === 1 ? " (a natural 1)" : ` (${total} against ${ac})`}.`);
    if (rider?.burst?.hitOrMiss) explode();
    return true;
  }

  // The creature behind a target a penetrating shot hits: within 15 feet past it on the line of the shot, hit if the roll would hit it
  if (pen) {
    const [dx, dy] = [(target.x ?? 0) - (attacker.x ?? 0), (target.y ?? 0) - (attacker.y ?? 0)];
    const len = Math.hypot(dx, dy) || 1;
    const behind = w.combatants
      .map((c, i) => ({ c, i }))
      .filter(({ c, i }) => i !== ti && i !== ai && c.hp > 0 && squaresApart(target, c) <= 3 && (((c.x ?? 0) - (target.x ?? 0)) * dx + ((c.y ?? 0) - (target.y ?? 0)) * dy) / (len * (Math.hypot((c.x ?? 0) - (target.x ?? 0), (c.y ?? 0) - (target.y ?? 0)) || 1)) >= 0.8)
      .sort((a, b) => squaresApart(target, a.c) - squaresApart(target, b.c))[0];
    if (behind && (critHit || total >= armorClassNow(behind.c, attacker.id))) {
      const through = damageCreature(w, behind.i, Math.max(1, rollDamage(spec.dice, false) + spec.damageBonus), spec.damageType, attacker.name);
      w.log.push(`The shot goes through ${target.name} into ${behind.c.name}: ${through} damage.`);
    }
  }

  // ---- Damage
  let extraWeaponDice = 0;
  if (crit) {
    extraWeaponDice += propertyNumber(spec.properties, "brutal");
    // (a weapon focus: one more weapon die, Polearm and Rifle Focus)
    if (spec.focusCrit === "die") extraWeaponDice += 1;
    if (spec.type === "melee") extraWeaponDice += Math.max(0, ...(attacker.features ?? []).map((f) => f.critDice ?? 0));
  }
  const attackerUsed = [...(w.combatants[ai].usedTurn ?? [])];
  // A fighting style's minimum roll threshold on weapon dice (a two-handed weapon, a blaster up close)
  const threshold = (attacker.features ?? []).some((f) => f.minRoll && (f.minRoll.weapon === "any" || (f.minRoll.weapon === "twoHanded" && hasProperty(spec.properties, "two-handed")) || (f.minRoll.weapon === "blaster" && spec.type === "ranged" && plan.feet <= 30)));
  let damage = rollDamage(spec.dice, crit, extraWeaponDice, threshold, !!target.armorProps?.regulated, attacker.isPlayer ? "Damage roll" : undefined);
  damage = Math.max(1, damage + spec.damageBonus + trade.damage);
  const additions: string[] = [];
  const note = (label: string, amount: number) => additions.push(`${label} +${amount}`);
  // A weapon focus's critical rider (2026-12-28, characterCalculation focusFor): the ability modifier added twice (Crushing, Heavy); the target's next attack at
  // disadvantage (Blade, Carbine: shaken); the next attack against it at advantage (Sidearm, Trip: exposed)
  if (crit && spec.focusCrit === "twice") {
    const mod = Math.floor(((attacker.abilities?.[spec.ability ?? "strength"] ?? 10) - 10) / 2);
    if (mod > 0) { damage += mod; note("weapon focus", mod); }
  }
  // A feature's bonus to the weapon's damage on a critical hit (Devastating Critical, Vengeance)
  if (crit && !unarmedBlow) {
    const extra = Math.max(0, ...(attacker.features ?? []).map((f) => (f.critBonus && (!f.critBonus.melee || spec.type === "melee") ? f.critBonus.amount : 0)));
    if (extra > 0) { damage += extra; note("critical", extra); }
  }
  if (crit && spec.focusCrit === "shaken") w.combatants[ti] = { ...w.combatants[ti], shaken: true };
  if (crit && spec.focusCrit === "exposed") w.combatants[ti] = { ...w.combatants[ti], exposed: { by: attacker.id } };
  // Vicious: the maximum on a weapon die adds its number
  const vicious = propertyNumber(spec.properties, "vicious");
  if (vicious && !spec.statBlock) {
    const size = dieSize(spec.dice);
    if (size && roll(1, size) === size) {
      damage += vicious;
      note("vicious", vicious);
    }
  }
  // Heavy: Strength attacks add half the Strength modifier (minimum 1)
  if (hasProperty(spec.properties, "heavy") && spec.ability === "strength" && attacker.abilities) {
    const half = Math.max(1, Math.floor(Math.floor((attacker.abilities.strength - 10) / 2) / 2));
    damage += half;
    note("heavy", half);
  }
  // A rage's bonus on melee weapon attacks with Strength
  if (attacker.stance?.damage && spec.type === "melee" && spec.ability === "strength") {
    damage += attacker.stance.damage;
    note(attacker.stance.label, attacker.stance.damage);
  }
  // Extra damage the character's features add
  if (attacker.isPlayer || attacker.ally) {
    for (const f of attacker.features ?? []) {
      const e = f.extraDamage;
      if (!e) continue;
      const onceKey = `once:${f.key}`;
      if (e.oncePerTurn && attackerUsed.includes(onceKey)) continue;
      if (f.marks && attacker.marked !== target.id) continue;
      if (e.weapon === "finesse" && !(spec.type === "ranged" || hasProperty(spec.properties, "finesse"))) continue;
      if (e.weapon === "melee" && spec.type !== "melee") continue;
      if (e.needs === "advantage") {
        const flanked = w.combatants.some((c) => c.id !== target.id && c.hp > 0 && onPartySide(c) !== onPartySide(target) && !cannotAct(c) && squaresApart(c, target) <= 1);
        if (!(plan.mode > 0 || (flanked && plan.mode >= 0))) continue;
      }
      if (e.perPoint) {
        const key = pointsKey(attacker, f.cost?.kind);
        const n = Math.min(attacker.empower ?? 0, e.maxDice ?? 99, attacker[key] ?? 0);
        if (n <= 0) continue;
        const sum = rollDamage(`${n}${e.dice.replace(/^\d+/, "")}`, crit);
        damage += sum;
        note(f.name, sum);
        w.combatants[ai] = { ...w.combatants[ai], [key]: (w.combatants[ai][key] ?? 0) - n, empower: 0 };
        continue;
      }
      // A cost paid per hit (a die of Kinetic Combat, a force point)
      if (f.cost && f.activation === "free") {
        if (usesLeft(w.combatants[ai], f) <= 0 || !canPay(w.combatants[ai], f)) continue;
        w.combatants[ai] = pay(w.combatants[ai], f);
      }
      const sum = rollDamage(e.dice, crit);
      damage += sum;
      note(f.name, sum);
      if (e.oncePerTurn) attackerUsed.push(onceKey);
    }
  }
  // A stat block's own: a sneak attack, a charge, an attack's extra damage
  if (!attacker.isPlayer) {
    const sneak = (attacker.profile?.traits ?? []).find((t) => t.kind === "sneakAttack" && t.dice);
    if (sneak && !attackerUsed.includes("once:sneak")) {
      const flanked = w.combatants.some((c) => c.id !== target.id && c.hp > 0 && onPartySide(c) !== onPartySide(target) && !cannotAct(c) && squaresApart(c, target) <= 1);
      if (plan.mode > 0 || (flanked && plan.mode >= 0)) {
        const sum = rollDamage(sneak.dice!, crit);
        damage += sum;
        note(sneak.name, sum);
        attackerUsed.push("once:sneak");
      }
    }
    const charge = (attacker.profile?.traits ?? []).find((t) => t.kind === "charge" && t.feet);
    if (charge && (flags.charged ?? 0) >= (charge.feet ?? 0) && !attackerUsed.includes("once:charge")) {
      if (charge.dice) {
        const sum = rollDamage(charge.dice, crit);
        damage += sum;
        note(charge.name, sum);
      }
      attackerUsed.push("once:charge");
      if (charge.save) {
        w.combatants[ai] = { ...w.combatants[ai], usedTurn: attackerUsed };
        // The saving throw is made once the hit lands, below
        spec = { ...spec, save: spec.save ?? charge.save };
      }
    }
  }
  // Prepared damage dice and a dose of poison (the character's)
  if (attacker.isPlayer) {
    if (attacker.boons?.damage && !w.spent.includes("damage")) {
      const die = dieRoll(attacker.boons.damage);
      damage += die;
      note("prepared", die);
      w.spent.push("damage");
    }
    if (attacker.boons?.damageFlat && !w.spent.includes("damage")) {
      damage += attacker.boons.damageFlat;
      note("honed", attacker.boons.damageFlat);
      w.spent.push("damage");
    }
    const poison = attacker.boons?.poison;
    if (poison && !w.spent.includes("poison")) {
      const full = rollDamage(poison.dice, false);
      const saved = rollD20(0) + (target.saves?.constitution ?? 0) >= poison.dc;
      const taken = saved ? Math.floor(full / 2) : full;
      damage += taken;
      note(saved ? "poison (saved)" : "poison", taken);
      w.spent.push("poison");
    }
  }
  // A maneuver applied on a hit: its die in damage, and the saving throw that comes with it
  let maneuverSave: StatSave | undefined;
  if (chosen?.maneuver && chosen.maneuver.timing === "hit" && usesLeft(w.combatants[ai], chosen) > 0) {
    const die = dieRoll(chosen.maneuver.die);
    if (chosen.maneuver.damage) {
      damage += die;
      note(chosen.name, die);
    }
    if (chosen.maneuver.save) maneuverSave = { dc: chosen.maneuver.save.dc, ability: chosen.maneuver.save.ability, conditions: chosen.maneuver.save.conditions.length ? chosen.maneuver.save.conditions : undefined, rounds: 1 };
    w.combatants[ai] = { ...pay(w.combatants[ai], chosen), maneuver: undefined };
    if (!chosen.maneuver.damage && !maneuverSave) note(chosen.name, 0);
  }
  // The attacker's once-a-turn record, and what the attack was (for the bonus actions it opens)
  w.combatants[ai] = {
    ...w.combatants[ai],
    usedTurn: Array.from(new Set([...attackerUsed, ...(flags.viaAction ? ["did:attack"] : []), ...(flags.viaAction && hasProperty(spec.properties, "light") ? ["did:attack-light"] : [])])),
    marked: attacker.features?.some((f) => f.marks) && !attacker.marked ? target.id : w.combatants[ai].marked,
  };
  // Absorptive armor or shield: the damage of a weapon is lowered by its number, but a hit always leaves at least 1
  const absorbed = target.armorProps?.absorb ?? 0;
  if (absorbed > 0 && damage > 0) {
    const was = damage;
    damage = Math.max(1, damage - absorbed);
    if (damage !== was) note("absorbed", damage - was);
  }
  // Reactive armor remembers whoever hit it; a critical hit on an Imbalanced shield leaves it open, and no reaction, until its turn
  const struck = w.combatants[ti];
  if (struck.armorProps?.reactive || (crit && struck.armorProps?.imbalanced)) {
    w.combatants[ti] = {
      ...struck,
      ...(struck.armorProps?.reactive ? { reactiveFrom: [...(struck.reactiveFrom ?? []), attacker.id] } : {}),
      ...(crit && struck.armorProps?.imbalanced ? { open: true, reactions: 0 } : {}),
    };
    if (crit && struck.armorProps?.imbalanced) w.log.push(`${struck.name}'s shield is knocked wide by the critical hit: no reactions, and its bonus is lost against the next attack.`);
  }
  // Disarming (Wretched Hives): a critical hit on one holding a weapon, no more than one size larger (none larger for a light weapon), Strength save against 8 + the
  // attack's bonus or it drops the weapon at its feet
  const holding = crit && hasProperty(spec.properties, "disarming") && !w.combatants[ti].dropped ? weaponHeld(w.combatants[ti]) : undefined;
  if (holding && sizeRank(w.combatants[ti].size ?? "Medium") <= sizeRank(attacker.size ?? "Medium") + (hasProperty(spec.properties, "light") ? 0 : 1)) {
    const dc = 8 + bonus;
    if (savingThrow(w.combatants[ti], "strength", dc)) w.log.push(`${w.combatants[ti].name} keeps hold of ${holding} (disarming: STR save against DC ${dc}).`);
    else {
      w.combatants[ti] = { ...w.combatants[ti], dropped: holding };
      w.log.push(`${w.combatants[ti].name} drops ${holding} (disarming: failed STR save against DC ${dc}): it lies at their feet.`);
    }
  }
  const hitNote = [notes.join("; "), additions.join(", "), `${plan.feet} ft.`].filter(Boolean).join("; ");
  const bare: Omit<PendingHit, "options"> = {
    attackerId: attacker.id,
    targetId: target.id,
    attackName: spec.name,
    total,
    ac,
    damage,
    damageType: spec.damageType,
    crit,
    melee: spec.type === "melee",
    note: hitNote,
    save: spec.save ?? maneuverSave,
    extra: spec.extra,
    // A round's rider and the weapon's shocking, sonorous or neuralizing number (a calibrator's too); disintegrating weapons and rounds
    more: [roundSave(rider), ...(spec.statBlock ? [] : propertyRiders(spec.properties))].filter((x): x is StatSave => !!x),
    finish: rider?.finish ?? (!spec.statBlock && propertyNumber(spec.properties, "disintegrate") > 1 ? { dc: propertyNumber(spec.properties, "disintegrate"), what: "disintegrated" as const } : undefined),
    grapple: spec.grapple,
    disruptive: !spec.statBlock && hasProperty(spec.properties, "disruptive") ? true : undefined,
  };
  explode();
  const options = reactionOptions(target, bare);
  if (options.length) {
    w.pending = { ...bare, options };
    return true;
  }
  landHit(w, bare, null);
  return true;
}

// Whether a creature leaving a square provokes the attacks of those whose reach it leaves, and
// what happens: each of them that can uses its reaction on one melee attack (Player's Handbook,
// Opportunity Attacks). Returns false when the mover fell on the way and goes no further.
function provoke(w: Work, mi: number, from: { x: number; y: number; z?: number }, to: { x: number; y: number; z?: number }): boolean {
  const mover = w.combatants[mi];
  if (mover.disengaged || (mover.profile?.traits ?? []).some((t) => t.kind === "flyby")) return true;
  for (let i = 0; i < w.combatants.length; i++) {
    const foe = w.combatants[i];
    if (i === mi || onPartySide(foe) === onPartySide(mover) || !canReact(foe) || foe.hp <= 0) continue;
    const reachSquares = Math.max(1, Math.floor((foe.reach ?? 5) / 5));
    if (squaresApart(foe, from) > reachSquares || squaresApart(foe, to) <= reachSquares) continue;
    // Its melee attack, as it would make one on its turn
    // (not with a weapon knocked from its hands: Combatant.dropped; the character's fists then)
    const specs = foe.isPlayer ? [playerSpec(foe, foe.dropped && foe.dropped === foe.meleeWeapon ? "unarmed" : "melee")!] : statSpecs(foe).filter((s) => s.type === "melee" && s.name !== foe.dropped);
    const spec = specs.sort((a, b) => b.bonus - a.bonus)[0];
    if (!spec) continue;
    w.combatants[i] = { ...foe, reactions: (foe.reactions ?? 1) - 1 };
    markBites(w, i, "reacts", "it takes a reaction");
    if (w.combatants[i].hp <= 0) continue;
    w.log.push(`${mover.name} leaves ${foe.name}'s reach: opportunity attack.`);
    // The mover stands where it was while the blow falls
    makeAttack(w, i, mi, spec, { opportunity: true });
    if (w.combatants[mi].hp <= 0 || !w.inCombat || w.pending) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// Moving, turns and the stat blocks' own actions
// ---------------------------------------------------------------------------------------------

// Walks a creature to a square it can reach: each square it leaves the reach of an enemy from
// provokes an opportunity attack, and a creature that falls on the way goes no further.
// Returns the feet it walked (0 when it did not move).
function walk(w: Work, mi: number, x: number, y: number, z = 0): number {
  const mover = w.combatants[mi];
  const map = reachable(w.arena, w.combatants, mover);
  const target = map.get(key(x, y, z));
  if (!mover || !target || !target.cost) return 0;
  // (moving of its own accord: a strike power's mark bites, Combatant.strikeMarks)
  markBites(w, mi, "moves", "it moves");
  if (w.combatants[mi].hp <= 0) return 0;
  const path: Square[] = [];
  for (let k: string | undefined = key(x, y, z); k; k = map.get(k)?.from) path.unshift(parseKey(k));
  let at = path[0];
  let feet = 0;
  const notes: string[] = [];
  for (let i = 1; i < path.length; i++) {
    if (!provoke(w, mi, at, path[i])) {
      w.combatants[mi] = { ...w.combatants[mi], x: at.x, y: at.y, z: at.z ?? 0, moved: (mover.moved ?? 0) + feet };
      return feet;
    }
    const step = map.get(key(path[i].x, path[i].y, path[i].z ?? 0))!;
    const rise = ((path[i].z ?? 0) - (at.z ?? 0)) * 10;
    const across = Math.max(Math.abs(path[i].x - at.x), Math.abs(path[i].y - at.y)) * 5;
    feet = step.cost;
    if (step.how === "hook") {
      w.combatants[mi] = { ...w.combatants[mi], actions: Math.max(0, (w.combatants[mi].actions ?? 1) - 1) };
      notes.push(`throws the grappling hook ${rise > 0 ? "up" : "over the edge"} and climbs ${Math.abs(rise)} ft. ${rise > 0 ? "up" : "down"} the line (an action)`);
    } else if (step.how === "climb") notes.push(`climbs ${Math.abs(rise)} ft. ${rise > 0 ? "up" : "down"}${mover.climber?.speed ? "" : rise > 0 ? " (a jump to the edge, then the climb at double cost)" : " (at double cost)"}`);
    else if (step.how === "jump") notes.push(`jumps ${across - 5} ft. across the gap`);
    else if (step.how === "fly") notes.push(`flies ${Math.abs(rise)} ft. ${rise > 0 ? "up" : "down"}`);
    at = path[i];
    if (step.fall) {
      w.combatants[mi] = { ...w.combatants[mi], x: at.x, y: at.y, z: at.z ?? 0, moved: (mover.moved ?? 0) + feet };
      w.log.push(`${mover.name} moves ${feet} ft.${notes.length ? ` ${mover.name} ${notes.join(", ")}.` : ""}`);
      w.log.push(`${mover.name} jumps down: ${fall(w, mi, step.fall, true)}.`);
      return feet;
    }
    // A mine of the other side that this step comes within the range of goes off, with the mover standing there
    if (w.mines.length) {
      w.combatants[mi] = { ...w.combatants[mi], x: at.x, y: at.y, z: at.z ?? 0 };
      tripMines(w, mi);
      if (w.combatants[mi].hp <= 0 || !w.inCombat) {
        w.combatants[mi] = { ...w.combatants[mi], moved: (mover.moved ?? 0) + feet };
        return feet;
      }
    }
  }
  w.combatants[mi] = { ...w.combatants[mi], x, y, z, moved: (mover.moved ?? 0) + target.cost };
  w.log.push(`${mover.name} moves ${target.cost} ft.${notes.length ? ` ${mover.name} ${notes.join(", ")}.` : ""}`);
  return target.cost;
}

// Closes with a target until within the given feet, as far as movement goes; true when it got there
function approachTarget(w: Work, mi: number, target: Combatant, withinFeet: number): boolean {
  const mover = w.combatants[mi];
  const end = stepTowards(w.arena, w.combatants, mover, target, withinFeet);
  if (end.cost) walk(w, mi, end.x, end.y, end.z);
  return squaresApart(w.combatants[mi], target) * 5 <= withinFeet;
}

// What a creature has when its turn begins
function beginTurn(w: Work, i: number) {
  // (what this one's strike powers left on others ends now, a still mark biting first: strikesEnd; what its focused critical hits laid open closes)
  strikesEnd(w, i);
  w.combatants.forEach((o, k) => { if (o.exposed && o.exposed.by === w.combatants[i]?.id) w.combatants[k] = { ...o, exposed: undefined }; });
  const c = w.combatants[i];
  if (!c) return;
  const next: Combatant = {
    ...c,
    moved: 0,
    extraMove: 0,
    actions: 1,
    bonus: 1,
    reactions: c.reactionsPerRound ?? 1,
    attacksLeft: 0,
    attackKind: undefined,
    disengaged: false,
    dodging: false,
    reckless: false,
    guarding: undefined,
    acUntil: 0,
    decoyDown: false,
    reactiveFrom: undefined,
    open: false,
    usedTurn: [],
    queue: undefined,
    turnStart: { x: c.x ?? 0, y: c.y ?? 0 },
  };
  // A weapon knocked from its hands is picked up again (Combatant.dropped)
  if (c.dropped && c.hp > 0) {
    next.dropped = undefined;
    w.log.push(`${c.name} picks up ${c.dropped} (an object interaction).`);
  }
  // What was "until the start of its next turn" ends now; the mines this creature set arm
  if (c.conditions?.some((x) => x.untilStart)) {
    next.conditions = c.conditions.filter((x) => !x.untilStart);
    for (const gone of c.conditions.filter((x) => x.untilStart)) w.log.push(`${c.name} is no longer ${gone.name.toLowerCase()}.`);
  }
  for (const mine of w.mines) {
    if (!mine.armed && mine.by === c.id) {
      mine.armed = true;
      w.log.push(`The ${mine.label} ${c.name} set arms${mine.paired ? " (paired with the detonator)" : ""}.`);
    }
  }
  const temp = c.high?.temp && !c.high.low && c.hp > 0 ? rollDamage(c.high.temp, false) : 0;
  if (temp) {
    w.log.push(`${c.name} gains ${temp} temporary hit points.`);
    next.tempHp = Math.max(c.tempHp ?? 0, temp);
  }
  // A stat block's regeneration, and its area actions that recharge
  const regen = (c.profile?.traits ?? []).find((t) => t.kind === "regeneration");
  if (regen?.amount && c.hp > 0 && c.hp < c.maxHp && c.blighted === undefined) {
    next.hp = Math.min(c.maxHp, c.hp + regen.amount);
    w.log.push(`${c.name} regains ${next.hp - c.hp} hit points.`);
  }
  if (c.spentSpecials?.length) {
    next.spentSpecials = c.spentSpecials.filter((name) => {
      const special = (c.profile?.specials ?? []).find((s) => s.name === name);
      if (special?.recharge && dieRoll(6) >= special.recharge) {
        w.log.push(`${c.name}'s ${name} recharges.`);
        return false;
      }
      return true;
    });
  }
  w.combatants[i] = next;
  // A bright weapon's strike burns on; the blight of the creature's own corruption strikes lifts
  const burn = next.afterburn;
  if (burn) {
    w.combatants[i] = { ...w.combatants[i], afterburn: undefined };
    if (w.combatants[i].hp > 0) w.log.push(`${c.name} burns on: ${damageCreature(w, i, burn.amount, burn.type)} ${burn.type} damage.`);
  }
  w.combatants = w.combatants.map((o) => (o.blighted !== undefined && o.blighted === c.id ? { ...o, blighted: undefined } : o));
}

// Ends the turn of whoever's it is: conditions run down, a high wears off, a rage that nothing has
// fed ends; then the next creature's turn begins (and the round, when everyone has had theirs)
function endTurn(w: Work, current: number): number {
  // (a biting strike's disadvantage lasts until the end of the creature's next turn)
  if (w.combatants[current]?.shaken) w.combatants[current] = { ...w.combatants[current], shaken: false };
  // (ending its turn beside a foe humming with a strike power: humBites)
  humBites(w, current);
  // (2026-12-24) Damage a power left to come (Combatant.later): once now, or each turn until a save ends the power and what it put on this one; a power whose
  // save was rolled here does not roll its condition's save again this turn
  const rolled = new Set<string>();
  const owing = w.combatants[current];
  if (owing?.later?.length && owing.hp > 0) {
    const left: NonNullable<Combatant["later"]> = [];
    let me = owing;
    for (const due of owing.later) {
      if (due.repeat && due.save && due.dc !== undefined) {
        rolled.add(due.source);
        if (savingThrow(me, due.save, due.dc)) {
          w.log.push(`${me.name} saves against ${due.source}: it ends.`);
          me = { ...me, conditions: (me.conditions ?? []).filter((x) => x.source !== due.source) };
          continue;
        }
      }
      const amount = Math.floor(rollDamage(due.dice, false) * damageFactor(me, due.type));
      me = hurt(me, amount);
      w.log.push(`${me.name} takes ${amount} ${due.type ?? ""} damage from ${due.source}.`.replace(/\s+damage/, " damage"));
      if (me.hp <= 0) { w.log.push(`${me.name} is defeated!`); break; }
      if (due.repeat) left.push(due);
    }
    w.combatants[current] = { ...me, later: left.length && me.hp > 0 ? left : undefined };
  }
  const ending = w.combatants[current];
  if (ending?.conditions?.length && ending.hp > 0) {
    const kept: ActiveCondition[] = [];
    for (const condition of ending.conditions) {
      if (condition.save && !rolled.has(condition.source ?? "") && savingThrow({ ...ending, conditions: kept.concat(condition) }, condition.save.ability, condition.save.dc, undefined, { conditions: [condition.name] })) {
        w.log.push(`${ending.name} saves and is no longer ${condition.name.toLowerCase()}.`);
      } else if (condition.rounds < LASTING && condition.rounds <= 1) {
        w.log.push(`${ending.name} is no longer ${condition.name.toLowerCase()}.`);
      } else kept.push(condition.rounds < LASTING ? { ...condition, rounds: condition.rounds - 1 } : condition);
    }
    w.combatants[current] = { ...ending, conditions: kept };
  }
  // (damage each turn lasts as long as what the power put on this one: Hysteria's fright)
  const still = w.combatants[current];
  if (still?.later?.some((l) => l.repeat)) {
    const later = still.later.filter((l) => !l.repeat || (still.conditions ?? []).some((x) => x.source === l.source));
    w.combatants[current] = { ...still, later: later.length ? later : undefined };
  }
  const after = w.combatants[current];
  if (after?.high && after.hp > 0) {
    const rounds = after.high.rounds - 1;
    if (rounds <= 0) w.log.push(`${after.name}'s high from ${after.high.name} ends.`);
    w.combatants[current] = { ...after, high: rounds > 0 ? { ...after.high, rounds } : undefined };
  }
  // A rage lasts a minute, and ends when the turn passes with no attack made and no damage taken
  const raging = w.combatants[current];
  if (raging?.stance) {
    const rounds = raging.stance.rounds - 1;
    if (raging.hp <= 0 || rounds <= 0 || !raging.stance.active) {
      w.log.push(`${raging.name}'s ${raging.stance.label.replace(/ing$/, "e")} ends${rounds > 0 && raging.hp > 0 ? " (nothing fed it this turn)" : ""}.`);
      w.combatants[current] = { ...raging, stance: undefined };
    } else w.combatants[current] = { ...raging, stance: { ...raging.stance, rounds, active: false } };
  }
  w.combatants[current] = { ...w.combatants[current], helped: false, queue: undefined };
  const wrapped = current === w.combatants.length - 1;
  const next = wrapped ? 0 : current + 1;
  if (wrapped) {
    w.round += 1;
    w.log.push(`Round ${w.round} begins!`);
    // Fire and the like burn down a round at a time
    w.zones = w.zones.map((z) => ({ ...z, rounds: z.rounds - 1 })).filter((z) => z.rounds > 0);
  }
  beginTurn(w, next);
  // Starting a turn in burning ground: a saving throw against it (a construct with disadvantage is not tracked)
  const starter = w.combatants[next];
  for (const z of w.zones) {
    if (starter && starter.hp > 0 && (starter.z ?? 0) === z.z && squaresApart(starter, z) <= z.radius) riderSave(w, next, { dc: z.dc, ability: z.save, damage: z.dice, damageType: z.type, half: true }, undefined, z.source);
  }
  if (!wrapped) w.log.push(`${w.combatants[next]?.name}'s turn`);
  return next;
}

// ---- Weapon-strike powers (2026-12-28; rules.ts powerStrike, T-016's first family). Damage a creature takes from one, by its resistances, the defeat said
function strikeDamage(w: Work, i: number, dice: string | undefined, flat: number | undefined, type: string, why: string) {
  const c = w.combatants[i];
  if (!c || c.hp <= 0) return;
  const amount = Math.max(0, Math.floor(((dice ? rollDamage(dice, false) : 0) + (flat ?? 0)) * damageFactor(c, type)));
  w.combatants[i] = hurt(c, amount);
  w.log.push(`${c.name} takes ${amount} ${type} damage ${why}.`);
  if (w.combatants[i].hp === 0) w.log.push(`${c.name} is defeated!`);
}
// What rides on a hit: more damage at once (hidden, leap), a hum about the caster, or a mark on the target that bites when it moves, reacts or stays put
function strikeRider(w: Work, me: number, ti: number, rider: StrikeRider, source: string, modifier: number, wasHidden: boolean) {
  const caster = w.combatants[me];
  const t = w.combatants[ti];
  if (!caster || !t) return;
  if (rider.kind === "hidden") return void (wasHidden && rider.dice && strikeDamage(w, ti, rider.dice, 0, rider.type, `more from ${source} (it did not see the blow coming)`));
  if (rider.kind === "leap") {
    // (to another creature within 5 feet of the target: the caster's foe nearest it; the caster's own choice by the text)
    const next = w.combatants.map((c, i) => ({ c, i })).filter(({ c }) => c.hp > 0 && c.id !== t.id && c.id !== caster.id && onPartySide(c) !== onPartySide(caster) && squaresApart(c, t) <= 1)[0];
    if (next) strikeDamage(w, next.i, undefined, Math.max(0, modifier), rider.type, `as ${source} leaps from ${t.name}`);
    return;
  }
  if (rider.kind === "hum") {
    w.combatants[me] = { ...caster, hum: { dice: rider.dice ?? "1d4", type: rider.type, source } };
    return void w.log.push(`${caster.name} hums with ${source}: a foe ending its turn beside them takes ${rider.dice} ${rider.type} damage.`);
  }
  if (t.hp <= 0) return;
  const mark: NonNullable<Combatant["strikeMarks"]>[number] = { kind: rider.kind, ...(rider.dice ? { dice: rider.dice } : { flat: Math.max(0, modifier) }), type: rider.type, by: caster.id, source, from: { x: t.x ?? 0, y: t.y ?? 0 } };
  w.combatants[ti] = { ...t, strikeMarks: [...(t.strikeMarks ?? []).filter((m) => m.source !== source), mark] };
  w.log.push(`${source} rides on ${t.name}: ${rider.kind === "still" ? "unless it moves 5 feet" : rider.kind === "moves" ? "if it moves" : "if it takes a reaction"} before ${caster.name}'s next turn, it takes ${mark.dice ?? `${mark.flat}`} ${rider.type} damage.`);
}
// A mark that bites (it moved, or took a reaction): its damage, and the power ends
function markBites(w: Work, i: number, kind: "moves" | "reacts", why: string) {
  const marks = (w.combatants[i]?.strikeMarks ?? []).filter((m) => m.kind === kind);
  if (!marks.length) return;
  w.combatants[i] = { ...w.combatants[i], strikeMarks: w.combatants[i].strikeMarks!.filter((m) => m.kind !== kind) };
  for (const m of marks) strikeDamage(w, i, m.dice, m.flat, m.type, `from ${m.source} (${why})`);
}
// The caster's turn begins: what its strikes left ends (one that did not move takes its still mark's damage first), and its hum stops
function strikesEnd(w: Work, casterIndex: number) {
  const caster = w.combatants[casterIndex];
  if (!caster) return;
  if (caster.hum) w.combatants[casterIndex] = { ...caster, hum: undefined };
  w.combatants.forEach((c, i) => {
    const mine = (c.strikeMarks ?? []).filter((m) => m.by === caster.id);
    if (!mine.length) return;
    w.combatants[i] = { ...c, strikeMarks: c.strikeMarks!.filter((m) => m.by !== caster.id) };
    for (const m of mine) if (m.kind === "still" && (c.x ?? 0) === m.from.x && (c.y ?? 0) === m.from.y) strikeDamage(w, i, m.dice, m.flat, m.type, `from ${m.source} (it did not move)`);
  });
}
// A creature ends its turn beside one humming with a strike power that is hostile to it
function humBites(w: Work, i: number) {
  const c = w.combatants[i];
  if (!c || c.hp <= 0) return;
  for (const h of w.combatants) if (h.hum && h.hp > 0 && onPartySide(h) !== onPartySide(c) && squaresApart(h, c) <= 1) strikeDamage(w, i, h.hum.dice, 0, h.hum.type, `from ${h.name}'s ${h.hum.source} (it ends its turn beside them)`);
}

// (2026-12-27, Mounted Combat) The rider's mount takes damage (Combatant.mounted); down, the rider is thrown (throwRider)
function hurtMount(w: Work, i: number, amount: number, why: string) {
  const c = w.combatants[i];
  const m = c?.mounted;
  if (!m || m.hp <= 0 || amount <= 0) return;
  const hp = Math.max(0, m.hp - amount);
  w.combatants[i] = { ...c, mounted: { ...m, hp } };
  w.log.push(`${m.name} takes ${amount} damage from ${why}${hp === 0 ? " and goes down" : ""}.`);
  if (hp === 0) throwRider(w, i);
}
// An attack at a rider's mount (the foe's choice: see the foe's turn): rolled against the mount's Armor Class with the odds the rider's square gives; a hit is
// the attack's damage on the mount (hurtMount: down, the rider is thrown)
function strikeMount(w: Work, ai: number, ti: number, spec: AttackSpec) {
  const a = w.combatants[ai];
  const rider = w.combatants[ti];
  const m = rider?.mounted;
  if (!a || !m) return;
  const plan = attackPlan(w.arena, w.combatants, a, rider, spec.type, { reach: spec.reach, range: spec.range });
  const d = rollD20(plan.mode);
  const crit = d === 20;
  if (d === 1 || (!crit && d + spec.bonus < m.ac)) return void w.log.push(`${a.name} attacks ${m.name}, ${rider.name}'s mount, with ${spec.name} but misses (${d === 1 ? "a 1" : d + spec.bonus} against AC ${m.ac}).`);
  w.log.push(`${a.name} hits ${m.name}, ${rider.name}'s mount, with ${spec.name}${crit ? " (critical hit)" : ""}.`);
  hurtMount(w, ti, Math.max(0, rollDamage(spec.dice, crit) + spec.damageBonus + (spec.extra ? rollDamage(spec.extra.dice, crit) : 0)), spec.name);
}
// Thrown from the saddle: the mount down, or the rider knocked prone on it. A Dexterity save, DC 10: made, the rider keeps the saddle (or, the mount down,
// lands on their feet beside it); failed, they fall prone beside it. Off a mount that is down, they fight on foot at their own speed
export function throwRider(w: Work, i: number) {
  const c = w.combatants[i];
  const m = c?.mounted;
  if (!m) return;
  const down = m.hp <= 0;
  const kept = savingThrow(c, "dexterity", 10);
  if (kept && !down) {
    w.combatants[i] = { ...c, conditions: (c.conditions ?? []).filter((x) => !/^prone$/i.test(x.name)) };
    return void w.log.push(`${c.name} keeps the saddle of ${m.name} (DEX save against DC 10).`);
  }
  const off: Combatant = { ...c, mounted: undefined, thrownFrom: m };
  w.combatants[i] = kept ? off : withConditions(off, [{ name: "Prone", rounds: 1, source: "a fall from the saddle" }]);
  w.log.push(kept ? `${c.name} jumps clear of ${m.name} and lands on their feet.` : `${c.name} is thrown from ${m.name} and lands prone (failed DEX save against DC 10).`);
}

// An area action or a stat block's special: the creatures in its area save, and take what it deals
function useSpecial(w: Work, ai: number, special: StatSpecial, aim: Combatant) {
  const actor = w.combatants[ai];
  const radius = special.size ?? 10;
  const foes = w.combatants
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.hp > 0 && onPartySide(c) !== onPartySide(actor));
  // A cone or line starts at the user; a sphere or cube is centred on the one aimed at
  const centre = special.shape === "cone" || special.shape === "line" || !special.shape ? actor : aim;
  const reach = special.shape === "cone" || special.shape === "line" ? special.size ?? 30 : Math.max(5, special.shape ? radius : 0);
  const hit = special.shape ? foes.filter(({ c }) => squaresApart(c, centre) * 5 <= reach) : foes.filter(({ c }) => c.id === aim.id);
  const who = hit.length ? hit : foes.filter(({ c }) => c.id === aim.id);
  w.log.push(`${actor.name} uses ${special.name}${who.length > 1 ? ` on ${who.length} creatures` : ""}.`);
  const save: StatSave = { dc: special.dc ?? 10, ability: special.ability ?? "dexterity", damage: special.damage, damageType: special.damageType, half: special.half, conditions: special.conditions, rounds: special.rounds };
  for (const { c } of who) {
    const at = idx(w, c.id);
    if (at >= 0 && w.combatants[at].hp > 0 && w.inCombat) riderSave(w, at, save, actor.id, special.name);
    // (a rider's mount is in the area with them: it saves too, with its own Dexterity save, and takes the same: Combatant.mounted)
    const m = at >= 0 ? w.combatants[at].mounted : undefined;
    if (m && m.hp > 0 && special.damage) {
      const full = rollDamage(special.damage, false);
      const saved = rollD20(0) + (m.dex ?? 0) >= (special.dc ?? 10);
      hurtMount(w, at, saved ? (special.half ? Math.floor(full / 2) : 0) : full, special.name);
    }
  }
  // Limited uses and recharges
  if (special.recharge || special.perFight) {
    w.combatants[ai] = { ...w.combatants[ai], spentSpecials: [...(w.combatants[ai].spentSpecials ?? []), special.name] };
  }
}

// Whether an area action of a stat block is ready: not recharging, uses left
function specialReady(c: Combatant, special: StatSpecial): boolean {
  const spent = (c.spentSpecials ?? []).filter((n) => n === special.name).length;
  if (special.recharge) return spent === 0;
  if (special.perFight) return spent < special.perFight;
  return true;
}

// One step of a computer-run creature's turn (an enemy's, or a companion's): it picks its target,
// closes in, and makes its attacks one by one, or uses an area action; at the end its turn passes
function aiStep(w: Work, surprise: boolean, aimedAt: number | string | null) {
  const i = w.currentTurn;
  const actor = w.combatants[i];
  const finish = () => {
    w.currentTurn = endTurn(w, i);
  };
  if (!actor) return;
  if (actor.hp <= 0) return finish();
  const held = cannotAct(actor);
  if (held) {
    w.log.push(`${actor.name} is ${held.toLowerCase()} and cannot act.`);
    return finish();
  }
  if (surprise && w.round === 1 && !onPartySide(actor)) {
    w.log.push(`${actor.name} is surprised and cannot act.`);
    return finish();
  }
  const target = pickTarget(w.combatants, actor, onPartySide(actor) ? aimedAt : null);
  if (!target) return finish();
  const specs = statSpecs(actor);
  const ti = idx(w, target.id);
  // An area action, when one is ready and there is somebody to use it on (one turn in two)
  if (actor.queue === undefined) {
    const ready = (actor.profile?.specials ?? []).filter((s) => specialReady(actor, s) && (s.range === undefined || squaresApart(actor, target) * 5 <= s.range + (s.size ?? 0)));
    const usable = ready.filter((s) => (s.shape === "cone" || s.shape === "line" ? squaresApart(actor, target) * 5 <= (s.size ?? 30) : true));
    if (usable.length && (specs.length === 0 || Math.random() < 0.5)) {
      useSpecial(w, i, usable[Math.floor(Math.random() * usable.length)], target);
      w.combatants[i] = { ...w.combatants[i], actions: 0, queue: [] };
      return finish();
    }
    const plan = attackPlanFor(actor, specs);
    w.combatants[i] = { ...actor, queue: plan.map((s) => s.name) };
  }
  const now = w.combatants[i];
  const queue = now.queue ?? [];
  if (!queue.length) return finish();
  let spec = specs.find((s) => s.name === queue[0]) ?? specs[0];
  // A melee attack that cannot be reached is swapped for a ranged one the creature has, if any
  const feet = () => squaresApart(w.combatants[i], target) * 5;
  const inRange = (s: AttackSpec) => (s.type === "melee" ? feet() <= s.reach : feet() <= (s.range?.[1] ?? 320));
  if (!inRange(spec)) {
    const want = spec.type === "melee" ? spec.reach : spec.range?.[0] ?? 80;
    approachTarget(w, i, target, want);
    // Still too far: it spends its action to Dash (Player's Handbook) and runs on
    if (!inRange(spec) && (w.combatants[i].actions ?? 0) > 0 && (w.combatants[i].queue?.length ?? 0) > 0 && !(w.combatants[i].usedTurn ?? []).includes("did:dash")) {
      const cur = w.combatants[i];
      const speed = Math.floor((cur.speed ?? 30) / 5) * 5;
      w.combatants[i] = { ...cur, extraMove: (cur.extraMove ?? 0) + speed, actions: 0, usedTurn: [...(cur.usedTurn ?? []), "did:dash"] };
      w.log.push(`${cur.name} dashes.`);
      approachTarget(w, i, target, want);
      if (!inRange(spec)) {
        w.log.push(`${cur.name} closes in on ${target.name} but cannot reach this turn.`);
        return finish();
      }
      // The dash was its action: no attack this turn
      return finish();
    }
  }
  if (!inRange(spec)) {
    const other = specs.filter((s) => s.type !== spec.type && inRange(s)).sort((a, b) => b.bonus - a.bonus)[0];
    if (other) spec = other;
  }
  if (!inRange(spec)) {
    w.log.push(`${actor.name} closes in on ${target.name} but cannot reach this turn.`);
    return finish();
  }
  // (2026-12-28, Mounted Combat: an attacker may strike the rider or the mount) A mount easier to hit than its rider (a lower Armor Class) is struck instead
  const steed = w.combatants[ti].mounted;
  if (steed && steed.hp > 0 && steed.ac < armorClassNow(w.combatants[ti])) {
    strikeMount(w, i, ti, spec);
    w.combatants[i] = { ...w.combatants[i], queue: queue.slice(1) };
    if (queue.length <= 1) return finish();
    return;
  }
  const charged = Math.max(0, (w.combatants[i].moved ?? 0));
  const made = makeAttack(w, i, ti, spec, { viaAction: true, charged });
  const after = w.combatants[i];
  w.combatants[i] = { ...after, queue: queue.slice(1) };
  if (!made) return finish();
  if (queue.length <= 1 && !w.pending) return finish();
}

// ---------------------------------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------------------------------

export type StandardAction = "dash" | "disengage" | "dodge" | "help" | "guard" | "hide";
export type GrappleMove = "grapple" | "shove-prone" | "shove-away" | "escape" | "release";

interface CombatState {
  inCombat: boolean;
  // The fight is played in real time (the shooter mode, shared/logic/shooter.ts): the combatants are the roll of who is in it and how they stand,
  // kept up to date from the live fight, and it ends through `finishRealtime` the way a turn-based fight ends
  realtime: boolean;
  combatants: Combatant[];
  currentTurn: number;
  round: number;
  combatLog: string[];
  // Death saving throws while the player is at 0 hit points, and how the fight ended
  deathSaves: { successes: number; failures: number };
  outcome: CombatOutcome;
  // How the enemy stood when the party left the fight (the field is cleared then); otherwise
  // the combatants themselves say
  remains: { id: number | string; hp: number }[];
  // The same for the companions, when the fight was left
  allyRemains: { id: number | string; hp: number }[];
  surprise: boolean;
  // The ground the fight is on, and the enemy the player has picked out
  arena: Arena;
  targetId: number | string | null;
  // A piece of the ground picked out for a power to move (its asset id)
  objectId: string | null;
  // (2026-12-27) The character's area power whose squares the map shows before the cast (its index in their powers), while its button is pointed at
  areaPreview?: number | null;
  // (2026-12-28) A described effect waiting to be put on its targets (OutcomeOffer), and putting it on them, or not (null)
  offer?: OutcomeOffer | null;
  applyOutcome: (pick: OutcomePick | null) => void;
  // Prepared boons and doses of poison that were used up in this fight
  spent: ("attack" | "damage" | "ac" | "poison")[];
  // Ground on fire and the like, that hurts those who start their turn in it
  zones: Zone[];
  // Mines set in this fight (the ones left are picked up when it is over)
  mines: Mine[];
  // The character's weapon load and the rounds spent, kept when a fight is left (the fighters are cleared then)
  ammoAfter: { weapon: string; left: number; round?: string; spent: Record<string, number> } | null;
  // A hit on the character waiting for them to choose a reaction (or none)
  pending: PendingHit | null;
  // The turn ends by itself when nothing is left to do with it
  autoEnd: boolean;

  // Combat actions
  initiateCombat: (
    player: Character,
    enemies: Omit<Combatant, "isPlayer">[],
    // The player's weapons, powers and power points
    weapons?: Partial<Combatant>,
    // The enemies never saw it coming: they do nothing in the first round
    surprise?: boolean,
    // The room's plan and the square the player comes in at; open floor without one
    arena?: Arena,
    playerAt?: { x: number; y: number },
    // Companions fighting on the player's side, with where they stand
    allies?: Omit<Combatant, "isPlayer">[],
  ) => void;
  // The player uses an item that acts on the fight (see ItemEffect); the turn is not ended here
  itemEffect: (effect: ItemEffect) => boolean;
  // Marks a boon or a dose of poison as used
  spend: (what: "attack" | "damage" | "ac" | "poison") => void;
  // The creature whose turn it is walks to a square it can reach
  moveTo: (x: number, y: number, z?: number) => void;
  // It closes with a target until within the given feet, as far as its movement goes; true when it got there
  approach: (targetId: number | string, withinFeet: number) => boolean;
  setTarget: (id: number | string) => void;
  setObject: (id: string | null) => void;
  setAutoEnd: (on: boolean) => void;
  endCombat: () => void;
  beginRealtime: () => void;
  syncRealtime: (patch: Record<string, Partial<Combatant>>) => void;
  finishRealtime: (outcome: Exclude<CombatOutcome, null>, rounds: number, patch?: Record<string, Partial<Combatant>>) => void;
  nextTurn: () => void;
  // (2026-12-28) The shared tabletop fight, on the host's screen: a seated member's character sits in (placed beside the host's, its own initiative), is taken
  // out when they leave, and what they do on their turn is played (refused when it is not their turn or not a command a player has)
  sitIn: (member: string, fighter: Combatant) => void;
  standUp: (member: string) => void;
  playFor: (member: string, name: string, args: unknown[]) => boolean;
  rollInitiative: (dexModifier: number) => number;
  // The character attacks: part of the Attack action (melee, ranged), or a bonus action attack
  attack: (kind: "melee" | "ranged" | "unarmed" | "offhand" | "thrown") => void;
  // The dire or piercing trade and the defensive penalty chosen for the attacks to come (see Combatant.trade, defend)
  setTrade: (trade: number, defend: number) => void;
  // A save strike, a penetrating shot or a switch weapon's damage chosen for the attacks to come (see Combatant.saveStrike)
  setWeaponMode: (change: Partial<Pick<Combatant, "saveStrike" | "penetrate" | "switched">>) => void;
  // A standard action of the Player's Handbook, as an action or, where a feature allows, a bonus action
  standard: (what: StandardAction, asBonus?: boolean, allyId?: number | string) => void;
  // The Player's Handbook's special melee attacks and the way out of a hold (see `contest`): grapple the target, shove it prone or 5
  // feet away, escape a grapple, or let go of one
  grapple: (what: GrappleMove) => void;
  // A class, archetype or species feature with a use, a cost or an effect
  useFeature: (key: string, targetId?: number | string) => void;
  // Force points set aside for the next hit (Force-Empowered Strikes)
  setEmpower: (points: number) => void;
  // The maneuver (by feature key) to apply to the next attack, or none
  setManeuver: (key: string | null) => void;
  // The character's answer to a reaction offered: an option's key, or null to let the blow land
  resolvePending: (choice: string | null) => void;
  // One step of the turn of whoever is not the character (an enemy, a companion)
  aiStep: () => void;
  // The creature whose turn it is does nothing, and why
  pass: (reason: string) => void;
  // Ammunition (2026-10-21): reload the ranged weapon (a round named, or what it had), fire it in burst or rapid mode, brace a bipod
  reload: (round?: string) => void;
  spray: (mode: "burst" | "rapid") => void;
  brace: () => void;
  // Switch to the other kind of weapon (free by the plan, else the action), put the weapon in hand into the holster (an action), and set
  // off the mines paired with a remote detonator (an action)
  draw: (kind: "melee" | "ranged") => void;
  stow: () => void;
  interlock: () => void;
  detonate: () => void;
  // Casts one of the character's powers; a power that moves things is told what to move and which way
  castPower: (index: number, choice?: MotionChoice) => void;
  deathSave: () => void;
}

// The attacks one Attack action makes: the most of Extra Attack, else one
export const attacksPerAction = (c: Combatant): number =>
  Math.max(1, ...(c.features ?? []).map((f) => f.attacksPerAction ?? 1), c.isPlayer ? 1 : c.profile?.multiattack?.length ?? 1);

// What the character can do with a bonus action now
export function bonusFeatures(c: Combatant): CombatFeature[] {
  if (!c.isPlayer || (c.bonus ?? 0) <= 0 || c.hp <= 0) return [];
  return (c.features ?? []).filter((f) => f.activation === "bonus" && !f.bonusAttack && !f.actions && usesLeft(c, f) > 0 && canPay(c, f) && (!f.heal || c.hp < c.maxHp || f.heal.target === "touch"));
}

// Whether the turn has nothing left that the character is likely to do with it
export function turnSpent(c: Combatant): boolean {
  if (!c.isPlayer) return false;
  if ((c.actions ?? 0) > 0 || (c.attacksLeft ?? 0) > 0) return false;
  if ((c.bonus ?? 0) > 0) {
    // Only what the app can do for the character holds the turn open; a feature to be applied by hand does not
    if (bonusAttackKinds(c).length || bonusFeatures(c).some((f) => f.automated)) return false;
    if ((c.features ?? []).some((f) => f.actions?.length)) return false;
  }
  return true;
}

const patchOf = (w: Work): Partial<CombatState> => ({
  arena: w.arena,
  combatants: w.combatants,
  combatLog: w.log,
  inCombat: w.inCombat,
  outcome: w.outcome,
  deathSaves: w.deathSaves,
  pending: w.pending,
  currentTurn: w.currentTurn,
  round: w.round,
  spent: w.spent,
  zones: w.zones,
  mines: w.mines,
});

const workOf = (s: CombatState): Work => ({
  combatants: [...s.combatants],
  log: [...s.combatLog],
  arena: s.arena,
  round: s.round,
  inCombat: s.inCombat,
  outcome: s.outcome,
  deathSaves: s.deathSaves,
  pending: s.pending,
  turnDone: false,
  spent: [...s.spent],
  currentTurn: s.currentTurn,
  zones: [...(s.zones ?? [])],
  mines: (s.mines ?? []).map((m) => ({ ...m })),
});

// ---------------------------------------------------------------------------------------------
// Moving creatures and things with a power (rules.ts powerMotion; shared/logic shoveAsset, and
// bulkOf for what furniture weighs). A creature is moved a square at a time along the line,
// stopping before a wall, furniture or someone else (it strikes them) and dropping off the edge
// of a roof or gantry (1d6 per 10 feet and prone, Player's Handbook "Falling").
// ---------------------------------------------------------------------------------------------

export type MotionChoice = { mode: "away" | "toward" | "at"; objectId?: string };

const middleOf = (a: RoomAsset) => ({ x: a.x + (a.w - 1) / 2, y: a.y + (a.h - 1) / 2 });
const cellsOf = (a: RoomAsset) => Array.from({ length: a.w * a.h }, (_, i) => ({ x: a.x + (i % a.w), y: a.y + Math.floor(i / a.w), z: a.z ?? 0 }));
// Squares from a creature to the nearest square of a piece
export const squaresToAsset = (c: Combatant, a: RoomAsset) => Math.min(...cellsOf(a).map((cell) => squaresApart(c, cell)));
const way = (from: { x?: number; y?: number }, to: { x?: number; y?: number }) => ({ x: (to.x ?? 0) - (from.x ?? 0), y: (to.y ?? 0) - (from.y ?? 0) });

// What a power can do with a piece of the fight's ground: how far it would move it, or why not
export function objectReach(motion: PowerMotion | undefined, asset: RoomAsset | undefined): { feet: number; bulk?: Bulk; why?: string } {
  if (!motion || motion.rider || !motion.objects || !asset) return { feet: 0, why: "it does not move objects" };
  // A building's block on a district's map stays where it is
  const bulk = asset.height ? { size: "Gargantuan" as const, pounds: Infinity, fixed: true } : bulkOf(asset);
  if (bulk.fixed) return { feet: 0, bulk, why: `the ${asset.name.toLowerCase()} is fixed in place` };
  if (motion.maxPounds !== undefined && bulk.pounds > motion.maxPounds) return { feet: 0, bulk, why: `the ${asset.name.toLowerCase()} is too heavy (about ${bulk.pounds.toLocaleString()} lb)` };
  const feet = motionFeet(motion, bulk.size, true);
  return feet ? { feet, bulk } : { feet: 0, bulk, why: `the ${asset.name.toLowerCase()} is too big (${bulk.size.toLowerCase()})` };
}

// Shoves a creature along a line: where it ends up, what it struck, how far it fell
function shoveCreature(w: Work, at: number, dir: { x: number; y: number }, squares: number, soft?: (x: number, y: number) => boolean): { squares: number; struck?: { what: "wall" | "object" | "creature"; name?: string; index?: number }; fell?: number } {
  const c = w.combatants[at];
  const most = Math.max(Math.abs(dir.x), Math.abs(dir.y));
  if (!most || squares <= 0) return { squares: 0 };
  const [ux, uy] = [dir.x / most, dir.y / most];
  const start = { x: c.x ?? 0, y: c.y ?? 0 };
  let [x, y, z] = [start.x, start.y, c.z ?? 0];
  const arena = w.arena;
  const floorAt = (fx: number, fy: number, fz: number) => (fz === 0 ? fx >= 0 && fy >= 0 && fx < arena.width && fy < arena.height : (arena.platforms ?? []).some((p) => p.z === fz && fx >= p.x && fx < p.x + p.width && fy >= p.y && fy < p.y + p.height));
  const blockAt = (fx: number, fy: number, fz: number) => arena.assets.find((a) => a.blocks && !a.side && (a.z ?? 0) === fz && covers(a, fx, fy));
  const whoAt = (fx: number, fy: number, fz: number) => w.combatants.findIndex((o, j) => j !== at && o.hp > 0 && o.x === fx && o.y === fy && (o.z ?? 0) === fz);
  const stopper = (fx: number, fy: number, fz: number): { what: "wall" | "object" | "creature"; name?: string; index?: number } | "soft" | undefined => {
    if (fz === 0 && !floorAt(fx, fy, 0)) return { what: "wall" };
    const block = blockAt(fx, fy, fz);
    if (block) return { what: "object", name: block.name };
    if (soft?.(fx, fy)) return "soft";
    const j = whoAt(fx, fy, fz);
    return j >= 0 ? { what: "creature", name: w.combatants[j].name, index: j } : undefined;
  };
  let moved = 0;
  let struck: ReturnType<typeof shoveCreature>["struck"];
  let fell: number | undefined;
  for (let k = 1; k <= squares; k++) {
    const [nx, ny] = [Math.round(start.x + ux * k), Math.round(start.y + uy * k)];
    if (nx === x && ny === y) continue;
    const hit = (nx !== x && ny !== y ? stopper(nx, y, z) ?? stopper(x, ny, z) : undefined) ?? stopper(nx, ny, z);
    if (hit) {
      if (hit !== "soft") struck = hit;
      break;
    }
    if (z > 0 && !floorAt(nx, ny, z)) {
      // Over the edge: down to the highest floor below, if there is room to land
      const below = [...new Set((arena.platforms ?? []).map((p) => p.z))].filter((lz) => lz < z).sort((a, b) => b - a).find((lz) => floorAt(nx, ny, lz)) ?? 0;
      const landing = stopper(nx, ny, below);
      if (landing) {
        if (landing !== "soft") struck = landing;
        break;
      }
      fell = z - below;
      [x, y, z] = [nx, ny, below];
      moved++;
      break;
    }
    [x, y] = [nx, ny];
    moved++;
  }
  w.combatants[at] = { ...c, x, y, z };
  return { squares: moved, struck, fell };
}

// A fall of so many levels (10 feet each; Player's Handbook, Falling: 1d6 kinetic for every 10 feet, prone unless unhurt), as the
// world's pull, the armour, the gear running or carried and a jump on purpose make it (shared/logic fallPlan, house rules)
function fall(w: Work, at: number, levels: number, jumped = false): string {
  const c = w.combatants[at];
  const able = c.hp > 0 && !cannotAct(c);
  const plan = fallPlan(levels * 10, w.arena.gravity ?? 1, {
    heavy: c.heavyArmor,
    flying: c.fly ? "their jets" : undefined,
    descent: c.slowFall ? "the repulsor pack" : undefined,
    burst: c.burst && able && (c.reactions ?? 1) > 0 ? c.burst : undefined,
    jumped: jumped && able,
  });
  const checks: { burst?: number; jump?: number } = {};
  if (plan.jump) checks.jump = contestD20(c, "Landing: Acrobatics") + acrobaticsOf(c);
  const left = plan.dice - (checks.jump !== undefined && checks.jump >= (plan.jump?.dc ?? 99) ? 1 : 0);
  if (plan.burst && left > 0) {
    checks.burst = contestD20(c, `A burst of the ${plan.burst.by}: Acrobatics`) + acrobaticsOf(c);
    w.combatants[at] = { ...w.combatants[at], reactions: Math.max(0, (c.reactions ?? 1) - 1) };
  }
  const out = fallOutcome(plan, checks);
  if (!out.dice) return `${out.text}${plan.safe || checks.burst !== undefined ? "" : ", unhurt"}`;
  const rolled = rollDamage(`${out.dice}d${plan.die}`, false);
  const amount = damageCreature(w, at, out.half ? Math.floor(rolled / 2) : rolled, "kinetic");
  if (w.combatants[at].hp > 0) w.combatants[at] = withConditions(w.combatants[at], [{ name: "Prone", rounds: 1, source: "a fall" }]);
  return `${out.text} and takes ${amount} damage${plan.die === 8 ? " (heavy armour: d8s)" : ""}${w.combatants[at].hp > 0 ? ", landing prone" : ""}`;
}

// What happens when a moved creature or object strikes someone at the end of its move: both
// take the power's damage, unless the one moved keeps its footing (its save; an object always
// fails it) or the one struck dodges half of it (its save)
function strike(w: Work, motion: PowerMotion, dc: number, mover: number | null, struck: number | null): string {
  const s = motion.strike;
  if (!s || (mover === null && struck === null)) return "";
  if (s.save && s.who === "mover" && mover !== null && savingThrow(w.combatants[mover], s.save, dc)) return `, but ${w.combatants[mover].name} rolls with it (${s.save.slice(0, 3).toUpperCase()} save)`;
  const amount = rollDamage(s.dice, false);
  const parts: string[] = [];
  if (struck !== null) {
    const saved = !!(s.save && s.who === "struck" && savingThrow(w.combatants[struck], s.save, dc));
    const taken = damageCreature(w, struck, saved && s.half ? Math.floor(amount / 2) : amount, s.type);
    parts.push(`${w.combatants[struck].name} takes ${taken} ${s.type} damage${saved ? " (half on a save)" : ""}`);
  }
  if (mover !== null) parts.push(`${w.combatants[mover].name} takes ${damageCreature(w, mover, amount, s.type)}`);
  return `: ${parts.join(" and ")}`;
}

// The pieces an area power sweeps aside (Force Repulse, Force Current): those no bigger than it
// moves, within its reach of the caster, pushed straight away from them
function sweepObjects(w: Work, caster: Combatant, motion: PowerMotion): string[] {
  const area = motion.area;
  if (!area) return [];
  const lines: string[] = [];
  for (const asset of w.arena.assets.filter((a) => a.kind === "furniture" && !a.side && !a.height)) {
    const bulk = bulkOf(asset);
    if (bulk.fixed || sizeRank(bulk.size) > sizeRank(area.size) || squaresToAsset(caster, asset) * 5 > area.reach) continue;
    const res = shoveAsset({ ...w.arena, open: !!(w.arena.open || w.arena.district) }, asset.id, way(caster, middleOf(asset)), Math.floor(area.feet / 5), {
      creatureAt: (x, y, z) => {
        const c = w.combatants.find((o) => o.hp > 0 && o.x === x && o.y === y && (o.z ?? 0) === z);
        return c ? { id: String(c.id), name: c.name } : undefined;
      },
    });
    if (!res.squares) continue;
    w.arena = { ...w.arena, assets: w.arena.assets.map((a) => (a.id === asset.id ? { ...a, x: res.x, y: res.y, z: res.z || undefined } : a)) };
    lines.push(`The ${asset.name.toLowerCase()} is swept ${res.squares * 5} feet aside.`);
  }
  return lines;
}

// When the character's action leaves nothing worth doing, the turn passes
function settle(w: Work, autoEnd: boolean) {
  if (!w.inCombat || w.pending) return;
  looseGrapples(w);
  // (a rider knocked prone on their mount saves or is thrown: throwRider)
  w.combatants.forEach((c, i) => {
    if (c.mounted && c.mounted.hp > 0 && c.hp > 0 && (c.conditions ?? []).some((x) => /^prone$/i.test(x.name))) throwRider(w, i);
  });
  const me = w.combatants[w.currentTurn];
  if (autoEnd && me?.isPlayer && me.hp > 0 && turnSpent(me)) w.currentTurn = endTurn(w, w.currentTurn);
}

export const useCombat = create<CombatState>((set, get) => ({
  inCombat: false,
  realtime: false,
  combatants: [],
  currentTurn: 0,
  round: 1,
  combatLog: [],
  deathSaves: { successes: 0, failures: 0 },
  outcome: null,
  remains: [],
  allyRemains: [],
  pending: null,
  autoEnd: true,

  surprise: false,
  arena: { width: 10, height: 7, assets: [] },
  targetId: null,

  setAutoEnd: (on) => set({ autoEnd: on }),

  moveTo: (x, y, z = 0) =>
    set((state) => {
      if (state.pending) return state;
      const w = workOf(state);
      const moved = walk(w, state.currentTurn, x, y, z);
      if (!moved && w.log.length === state.combatLog.length) return state;
      looseGrapples(w);
      return patchOf(w);
    }),

  approach: (targetId, withinFeet) => {
    const state = get();
    const target = state.combatants.find((c) => c.id === targetId);
    if (!target || state.pending) return false;
    const w = workOf(state);
    const got = approachTarget(w, state.currentTurn, target, withinFeet);
    set(patchOf(w));
    return got;
  },

  setTarget: (id) => set({ targetId: id }),

  objectId: null,
  setObject: (id) => set({ objectId: id }),

  spent: [],
  offer: null,
  zones: [],
  mines: [],
  ammoAfter: null,

  spend: (what) => set((state) => ({ spent: state.spent.includes(what) ? state.spent : [...state.spent, what] })),

  initiateCombat: (player, enemies, weapons, surprise = false, arena = { width: 10, height: 7, assets: [] }, playerAt, allies = []) => {
    // Calculate initiatives
    const dexModifier = Math.floor((player.abilityScores.dexterity - 10) / 2);
    const advantage = (weapons?.features ?? []).some((f) => f.initiativeAdvantage);
    const playerInitiative = Math.max(roll(1, 20), advantage ? roll(1, 20) : 0) + dexModifier;
    const playerCombatant: Combatant = { ...playerFighter(player, weapons), initiative: playerInitiative };
    // Everyone gets a square: the player where they came in, the enemy where they stood
    const taken = new Set<string>();
    const stand = <T extends Combatant>(c: T, want: Square): T => {
      const spot = freeSquare(arena, taken, want);
      taken.add(key(spot.x, spot.y, spot.z ?? 0));
      return { ...c, ...spot, z: spot.z ?? 0, moved: 0 };
    };
    const middle = Math.floor(arena.height / 2);
    const placedPlayer = stand(playerCombatant, playerAt ?? { x: 0, y: middle });

    // Companions stand close by the player, and roll for themselves
    const allyCombatants = allies.map((ally) =>
      stand({ ...ally, ally: true, isPlayer: false, initiative: roll(1, 20) + (ally.saves?.dexterity ?? 0) }, ally.x !== undefined && ally.y !== undefined ? { x: ally.x, y: ally.y, z: ally.z } : { x: placedPlayer.x ?? 0, y: placedPlayer.y ?? 0, z: placedPlayer.z }),
    );

    // Add initiative to enemies: a die and the stat block's Dexterity modifier
    const enemyCombatants = enemies.map((enemy) => stand({
      ...enemy,
      initiative: roll(1, 20) + (enemy.saves?.dexterity ?? 1),
      isPlayer: false,
    }, enemy.x !== undefined && enemy.y !== undefined ? { x: enemy.x, y: enemy.y, z: enemy.z } : { x: arena.width - 1, y: middle }));

    // Combine and sort by initiative
    const allCombatants = [placedPlayer, ...allyCombatants, ...enemyCombatants].sort(
      (a, b) => b.initiative - a.initiative,
    ).map((c) => ({
      ...c,
      actions: 1,
      bonus: 1,
      reactions: 1,
      attacksLeft: 0,
      usedTurn: [] as string[],
      resistanceLeft: (c.profile?.traits ?? []).find((t) => t.kind === "legendaryResistance")?.amount,
    }));
    const w: Work = {
      combatants: allCombatants,
      log: [
        surprise ? "You strike first: the enemy is surprised." : "Combat initiated! Roll for initiative!",
        ...(arena.gravity && arena.gravity !== 1 ? [`The pull here is ${arena.gravity}× standard: jumps go ${arena.gravity > 1 ? "less far" : "further"}, falls hurt ${arena.gravity > 1 ? "more" : "less"} (house rule).`] : []),
      ],
      arena,
      round: 1,
      inCombat: true,
      outcome: null,
      deathSaves: { successes: 0, failures: 0 },
      pending: null,
      turnDone: false,
      spent: [],
      zones: [],
      mines: [],
      currentTurn: 0,
    };
    beginTurn(w, 0);
    set({
      ...patchOf(w),
      surprise,
      arena,
      targetId: null,
      objectId: null,
      remains: [],
      ammoAfter: null,
    });
  },

  endCombat: () => {
    set((state) => ({
      ammoAfter: (() => {
        const p = state.combatants.find((c) => c.isPlayer);
        return p?.ammo ? { weapon: p.ammo.weapon, left: p.ammo.left, round: p.ammo.round, spent: p.spentAmmo ?? {} } : null;
      })(),
      remains: state.combatants.filter((c) => !onPartySide(c)).map((c) => ({ id: c.id, hp: c.hp })),
      allyRemains: state.combatants.filter((c) => c.ally).map((c) => ({ id: c.id, hp: c.hp })),
      inCombat: false,
      realtime: false,
      offer: null,
      combatants: [],
      currentTurn: 0,
      round: 1,
      combatLog: [],
      outcome: "left",
      pending: null,
    }));
  },

  beginRealtime: () => set({ realtime: true }),
  // The live fight's numbers go into the combatants (by id): hit points, who fled, what the party did to each, the ammunition
  syncRealtime: (patch) =>
    set((state) => (state.realtime ? { combatants: state.combatants.map((c) => (patch[String(c.id)] ? { ...c, ...patch[String(c.id)] } : c)) } : state)),
  finishRealtime: (outcome, rounds, patch = {}) =>
    set((state) => ({
      combatants: state.combatants.map((c) => (patch[String(c.id)] ? { ...c, ...patch[String(c.id)] } : c)),
      inCombat: false,
      realtime: false,
      outcome,
      round: Math.max(1, rounds),
      pending: null,
    })),

  nextTurn: () =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      w.currentTurn = endTurn(w, state.currentTurn);
      return patchOf(w);
    }),

  pass: (reason) => {
    set((state) => ({ combatLog: [...state.combatLog, `${state.combatants[state.currentTurn]?.name} ${reason}.`] }));
    get().nextTurn();
  },

  reload: (round) =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      if (!me?.isPlayer || !me.ammo || me.hp <= 0 || cannotAct(me)) return state;
      const plan = reloadPlan(me, round);
      if (plan.why) {
        w.log.push(`Cannot reload: ${plan.why}.`);
        return patchOf(w);
      }
      const want = round ?? me.ammo.round ?? me.ammo.plain;
      const a = me.ammo;
      w.combatants[mi] = {
        ...me,
        ...(plan.cost === "free" ? { usedTurn: [...(me.usedTurn ?? []), "reload-free"] } : plan.cost === "bonus" ? { bonus: (me.bonus ?? 1) - 1 } : { actions: (me.actions ?? 1) - 1 }),
        ammo: { ...a, left: plan.shots, round: want === a.plain ? undefined : want, reserves: { ...a.reserves, [want]: (a.reserves[want] ?? 0) - plan.take } },
        spentAmmo: { ...(me.spentAmmo ?? {}), [want]: (me.spentAmmo?.[want] ?? 0) + plan.take },
      };
      w.log.push(`${me.name} reloads ${a.weapon} with ${plan.take > 1 ? `${plan.take} x ` : ""}${want.toLowerCase()}${plan.cost === "free" ? " (from a pouch or belt: no action)" : plan.cost === "bonus" ? " (a bonus action)" : ""}: ${plan.shots} shots.`);
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  // Burst: a 10-foot cube round the target, everyone in it saves (Dexterity, DC 8 + the attack bonus) or takes the weapon's damage, the
  // target the hit's riders too; rapid: the target saves or takes the damage dice twice. Each spends its number of rounds (Player's
  // Handbook weapon properties); a weapon with a Strength requirement needs it met
  spray: (mode) =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      if (!me?.isPlayer || me.hp <= 0 || cannotAct(me)) return state;
      const spec = playerSpec(me, "ranged");
      const foe = pickTarget(w.combatants, me, state.targetId);
      if (!spec || !foe) return state;
      const n = propertyNumber(spec.properties, mode);
      if (n <= 0) return state;
      if ((me.actions ?? 0) <= 0 && (me.attacksLeft ?? 0) <= 0) {
        w.log.push("No action left this turn.");
        return patchOf(w);
      }
      const str = propertyNumber(spec.properties, "strength");
      if (str > 1 && (me.abilities?.strength ?? 10) < str && !me.braced) {
        w.log.push(`${mode === "burst" ? "Burst" : "Rapid"} fire needs Strength ${str}.`);
        return patchOf(w);
      }
      const a = me.ammo;
      const left = a ? (a.max > 0 ? a.left : a.reserves[a.round ?? a.plain] ?? 0) : n;
      if (a && left < n) {
        w.log.push(`${mode === "burst" ? "Burst" : "Rapid"} fire takes ${n} rounds; ${left} left.`);
        return patchOf(w);
      }
      const plan = attackPlan(w.arena, w.combatants, me, foe, "ranged", { reach: spec.reach, range: spec.range, props: spec.properties });
      if (!plan.possible) {
        w.log.push(`Cannot fire: ${plan.why}.`);
        return patchOf(w);
      }
      // (the weapon is drawn once the shot is certain: a refused burst leaves the turn's free interaction alone)
      if (!takeDraw(w, mi, "ranged")) return patchOf(w);
      spendRound(w, mi, n);
      const rider = a ? a.riders[a.round ?? a.plain] : undefined;
      const dc = 8 + spec.bonus;
      const type = rider?.becomes ?? spec.damageType;
      const hits = mode === "burst" ? w.combatants.map((c, i) => ({ c, i })).filter(({ c }) => c.hp > 0 && squaresApart(c, foe) <= 1 && c.id !== me.id) : [{ c: foe, i: idx(w, foe.id) }];
      w.log.push(`${me.name} ${mode === "burst" ? "sprays the area round" : "unloads on"} ${foe.name} with ${spec.name} (${n} rounds, DC ${dc} Dexterity).`);
      for (const { c, i } of hits) {
        const mod = c.id === foe.id ? -plan.mode : 0;
        const roll20 = rollD20(mod) + (c.saves?.dexterity ?? Math.floor(((c.abilities?.dexterity ?? 10) - 10) / 2));
        if (roll20 >= dc) {
          w.log.push(`${c.name} saves (${roll20}).`);
          continue;
        }
        const dice = mode === "rapid" ? spec.dice.replace(/^(\d+)d/, (_, k) => `${Number(k) * 2}d`) : spec.dice;
        const amount = Math.max(1, rollDamage(dice, false) + spec.damageBonus);
        const taken = damageCreature(w, i, amount, type, me.name);
        w.log.push(`${c.name} fails (${roll20}) and takes ${taken} ${type ?? ""} damage.`.replace("  ", " "));
        if (c.id === foe.id) for (const more of [roundSave(rider), ...propertyRiders(spec.properties)].filter((x): x is StatSave => !!x)) if (w.combatants[i].hp > 0 && w.inCombat) riderSave(w, i, more, me.id, spec.name);
      }
      w.combatants = breakGang(w.combatants, w.log);
      const cur = w.combatants[mi];
      const fresh = (me.attacksLeft ?? 0) <= 0;
      w.combatants[mi] = { ...cur, actions: fresh ? (cur.actions ?? 1) - 1 : cur.actions, attacksLeft: 0, attackKind: "ranged", hidden: false };
      if (!w.combatants.some((c) => !onPartySide(c) && c.hp > 0)) {
        w.inCombat = false;
        w.outcome = "victory";
        w.log.push("Victory! All enemies defeated.");
      }
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  // A bipod deployed takes an action (a tripod takes a minute: set up before a fight, house reading); braced, the speed is 0
  brace: () =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      if (!me?.isPlayer || (me.actions ?? 0) <= 0) return state;
      w.combatants[mi] = { ...me, braced: !me.braced, actions: (me.actions ?? 1) - 1, speed: me.braced ? (me as any).baseSpeed ?? me.speed : 0, ...(me.braced ? {} : { baseSpeed: me.speed } as any) };
      w.log.push(me.braced ? `${me.name} folds the bipod.` : `${me.name} deploys a bipod and goes prone behind the weapon: its Strength requirement no longer bites; speed 0.`);
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  draw: (kind) =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      if (!me?.isPlayer || me.hp <= 0 || cannotAct(me)) return state;
      if (kind === "melee" ? !me.meleeWeapon : !me.rangedWeapon) return state;
      const plan = drawPlan(me, kind);
      if (plan.cost === "none") return state;
      if (plan.cost === "action") {
        if ((me.actions ?? 0) <= 0 || (me.attacksLeft ?? 0) > 0) {
          w.log.push("Changing weapons again takes your action, and you have none to spare.");
          return patchOf(w);
        }
        w.combatants[mi] = { ...me, actions: (me.actions ?? 1) - 1, inHand: kind };
        w.log.push(`${me.name} uses their action to draw ${(kind === "melee" ? me.meleeWeapon : me.rangedWeapon) ?? `the ${kind} weapon`}.`);
      } else takeDraw(w, mi, kind);
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  // Interlocking (Player's Handbook): the object interaction takes the weapon apart into two (each with its damage and its properties but double: the second in the
  // off hand, for two-weapon fighting) or puts it back together; the free interaction once a turn, an action after that (drawPlan's "interact")
  interlock: () =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      if (!me?.isPlayer || !hasProperty(me.meleeProps, "interlocking") || me.inHand === "ranged" || me.inHand === "none" || (me.attacksLeft ?? 0) > 0) return state;
      const free = !(me.usedTurn ?? []).includes("interact");
      if (!free && (me.actions ?? 0) <= 0) return state;
      const cost = free ? { usedTurn: [...(me.usedTurn ?? []), "interact"] } : { actions: (me.actions ?? 1) - 1 };
      if (me.split) {
        w.combatants[mi] = { ...me, ...cost, meleeProps: me.split.props, offhand: me.split.offhand, split: undefined };
        w.log.push(`${me.name} locks ${me.meleeWeapon} back together (${free ? "an object interaction" : "an action"}).`);
      } else {
        const props = (me.meleeProps ?? []).filter((p) => !/^double\b/i.test(p));
        const half = { name: `${me.meleeWeapon ?? "the weapon"} (second half)`, dice: me.meleeDice ?? "1d4", attack: me.meleeAttack ?? 0, damage: me.meleeDamage ?? 0, type: me.meleeType, props };
        w.combatants[mi] = { ...me, ...cost, meleeProps: props, offhand: half, split: { props: me.meleeProps ?? [], offhand: me.offhand } };
        w.log.push(`${me.name} takes ${me.meleeWeapon} apart into two (${free ? "an object interaction" : "an action"}): one in each hand.`);
      }
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  stow: () =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      if (!me?.isPlayer || !me.holster || me.holster.ready || me.inHand === "none" || (me.actions ?? 0) <= 0 || (me.attacksLeft ?? 0) > 0) return state;
      w.combatants[mi] = { ...me, actions: (me.actions ?? 1) - 1, inHand: "none", holster: { ready: true } };
      w.log.push(`${me.name} stows their weapon in the holster (an action): the next draw from it is free.`);
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  detonate: () =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      if (!me?.isPlayer || !me.detonator || me.hp <= 0 || cannotAct(me)) return state;
      if ((me.actions ?? 0) <= 0 && (me.attacksLeft ?? 0) <= 0) {
        w.log.push("No action left this turn.");
        return patchOf(w);
      }
      const paired = w.mines.filter((m) => m.paired && m.armed && m.by === me.id);
      const near = paired.filter((m) => squaresApart(me, m) * 5 <= me.detonator!.range);
      if (!near.length) {
        w.log.push(paired.length ? `The paired mines are beyond ${me.detonator.range} ft.: the detonator does not reach them.` : "No paired mine is armed.");
        return patchOf(w);
      }
      w.combatants[mi] = { ...me, actions: (me.actions ?? 1) - 1, attacksLeft: 0 };
      w.log.push(`${me.name} presses the detonator: ${near.length} mine${near.length > 1 ? "s" : ""} go${near.length > 1 ? "" : "es"} off.`);
      for (const mine of near) explodeMine(w, mine);
      if (w.inCombat && !w.combatants.some((x) => !onPartySide(x) && x.hp > 0)) {
        w.log.push("Victory! All enemies defeated.");
        w.inCombat = false;
        w.outcome = "victory";
      }
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  rollInitiative: (dexModifier) => {
    const result = roll(1, 20) + dexModifier;
    return result;
  },

  attack: (kind) =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      if (!me?.isPlayer || me.hp <= 0 || cannotAct(me)) return state;
      const spec = playerSpec(me, kind);
      const foe = pickTarget(w.combatants, me, state.targetId);
      if (!spec || !foe) return state;
      const viaAction = kind === "melee" || kind === "ranged" || kind === "thrown";
      if (viaAction && (me.attacksLeft ?? 0) <= 0 && (me.actions ?? 0) <= 0) {
        w.log.push("No action left this turn.");
        return patchOf(w);
      }
      if (!viaAction && !bonusAttackKinds(me).some((o) => o.kind === kind)) return state;
      const before = w.log.length;
      // Another kind of weapon than the one in hand is drawn first (a free interaction, or the holster; a second change is refused)
      const hand = me.inHand;
      if (viaAction && !takeDraw(w, mi, kind === "thrown" ? "melee" : (kind as "melee" | "ranged"))) return patchOf(w);
      const made = makeAttack(w, mi, idx(w, foe.id), spec, { viaAction });
      if (!made) {
        // (an attack that could not be made leaves the weapon where it was)
        w.combatants[mi] = { ...w.combatants[mi], inHand: hand, usedTurn: me.usedTurn, holster: me.holster };
        return { ...patchOf(w), combatLog: w.log.length === before ? [...w.log, "That attack cannot be made from here."] : w.log };
      }
      // A weapon thrown is gone from the hand until the fight is over, unless it returns; the last one thrown leaves the hand empty
      if (kind === "thrown" && w.combatants[mi].thrown && !w.combatants[mi].thrown!.returning) {
        const t = w.combatants[mi].thrown!;
        const left = t.left - 1;
        const lastInHand = left <= 0 && w.combatants[mi].meleeWeapon === t.name;
        w.combatants[mi] = { ...w.combatants[mi], thrown: { ...t, left }, ...(lastInHand ? { meleeWeapon: undefined, meleeDice: undefined, meleeAttack: undefined, meleeDamage: undefined, meleeProps: undefined } : {}) };
        w.log.push(left > 0 ? `${t.name}: ${left} left to throw.` : `${t.name}: none left in hand (picked up after the fight)${lastInHand ? "; melee attacks are unarmed now" : ""}.`);
      }
      const cur = w.combatants[mi];
      if (viaAction) {
        const fresh = (me.attacksLeft ?? 0) <= 0;
        w.combatants[mi] = { ...cur, actions: fresh ? (cur.actions ?? 1) - 1 : cur.actions, attacksLeft: (fresh ? attacksPerAction(me) : me.attacksLeft ?? 0) - 1, attackKind: spec.type };
      } else {
        w.combatants[mi] = { ...cur, bonus: (cur.bonus ?? 1) - 1 };
      }
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  grapple: (what) =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi] as Combatant & Athletic;
      if (!me || me.hp <= 0 || cannotAct(me)) return state;
      if (what === "release") {
        const held = w.combatants.findIndex((c) => grappledBy(c)?.by === me.id);
        if (held < 0) return state;
        w.combatants[held] = { ...w.combatants[held], conditions: (w.combatants[held].conditions ?? []).filter((c) => !(c.name === "Grappled" && c.by === me.id)) };
        w.log.push(`${me.name} lets go of ${w.combatants[held].name}.`);
        return patchOf(w);
      }
      // A grapple or shove takes the place of one attack of the Attack action; an escape takes the whole action
      const fresh = (me.attacksLeft ?? 0) <= 0;
      if ((fresh || what === "escape") && (me.actions ?? 0) <= 0) {
        w.log.push("No action left this turn.");
        return patchOf(w);
      }
      if (what === "escape") {
        const hold = grappledBy(me);
        if (!hold) return state;
        if (!fresh) {
          w.log.push("Escaping a grapple takes a whole action.");
          return patchOf(w);
        }
        const holder = w.combatants.find((c) => c.id === hold.by) as (Combatant & Athletic) | undefined;
        // Against a stat block's escape DC where it gives one, else the grappler's Athletics
        const dc = hold.escape;
        let won: boolean;
        let text: string;
        if (dc || !holder) {
          const useAcro = acrobaticsOf(me) > athleticsOf(me);
          const total = contestD20(me, "Escaping the grapple") + (useAcro ? acrobaticsOf(me) : athleticsOf(me));
          won = total >= (dc ?? 10);
          text = `${useAcro ? "Acrobatics" : "Athletics"} ${total} against DC ${dc ?? 10}`;
        } else ({ won, text } = contest(me, holder, "Escaping the grapple"));
        const after: Combatant = { ...me, actions: (me.actions ?? 1) - 1, attacksLeft: 0, usedTurn: [...(me.usedTurn ?? []), "did:escape"] };
        w.combatants[mi] = won ? { ...after, conditions: (after.conditions ?? []).filter((c) => !(c.source === "a grapple" && c.by === hold.by)) } : after;
        w.log.push(`${me.name} tries to break free (${text}): ${won ? "free" : "still held"}.`);
        settle(w, state.autoEnd);
        return patchOf(w);
      }
      const foe = pickTarget(w.combatants, me, state.targetId) as (Combatant & Athletic) | undefined;
      if (!foe) return state;
      if (squaresApart(me, foe) > Math.max(1, Math.floor((me.reach ?? 5) / 5))) {
        w.log.push(`${foe.name} is out of reach.`);
        return patchOf(w);
      }
      if (sizeRank(foe.size ?? "Medium") > sizeRank(me.size ?? "Medium") + 1) {
        w.log.push(`${foe.name} is too big to ${what === "grapple" ? "grapple" : "shove"} (more than one size larger).`);
        return patchOf(w);
      }
      if (what === "grapple" && grappledBy(foe)?.by === me.id) {
        w.log.push(`${me.name} already holds ${foe.name}.`);
        return patchOf(w);
      }
      const { won, text } = contest(me, foe, what === "grapple" ? "Grapple" : "Shove");
      w.combatants[mi] = { ...me, actions: fresh ? (me.actions ?? 1) - 1 : me.actions, attacksLeft: (fresh ? attacksPerAction(me) : me.attacksLeft ?? 0) - 1, usedTurn: [...(me.usedTurn ?? []), `did:${what}`, "did:attack"] };
      const fi = idx(w, foe.id);
      if (!won) w.log.push(`${me.name} tries to ${what === "grapple" ? "grapple" : "shove"} ${foe.name} (${text}): it fails.`);
      else if (what === "grapple") {
        w.combatants[fi] = withConditions(w.combatants[fi], [{ name: "Grappled", rounds: LASTING, by: me.id, source: "a grapple" }]);
        w.log.push(`${me.name} grapples ${foe.name} (${text}): its speed is 0 until it breaks free or is let go.`);
      } else if (what === "shove-prone") {
        w.combatants[fi] = withConditions(w.combatants[fi], [{ name: "Prone", rounds: 1, by: me.id, source: "a shove" }]);
        w.log.push(`${me.name} shoves ${foe.name} to the ground (${text}): prone.`);
      } else {
        const res = shoveCreature(w, fi, way(me, foe), 1);
        w.log.push(`${me.name} shoves ${foe.name} (${text}): ${res.squares ? "5 feet back" : "it cannot be pushed further"}${res.fell ? `, and it falls ${res.fell * 10} feet` : ""}.`);
        looseGrapples(w);
      }
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  standard: (what, asBonus = false, allyId) =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      if (!me || me.hp <= 0 || cannotAct(me)) return state;
      const capital = what.charAt(0).toUpperCase() + what.slice(1);
      if (asBonus) {
        if ((me.bonus ?? 0) <= 0 || !(me.features ?? []).some((f) => f.actions?.includes(capital))) return state;
      } else if ((me.actions ?? 0) <= 0 && (me.attacksLeft ?? 0) <= 0) {
        w.log.push("No action left this turn.");
        return patchOf(w);
      }
      let next: Combatant = { ...me, usedTurn: [...(me.usedTurn ?? []), `did:${what}`] };
      if (asBonus) next.bonus = (me.bonus ?? 1) - 1;
      else next = { ...next, actions: (me.actions ?? 1) - 1, attacksLeft: 0 };
      const speed = Math.floor(((me.speed ?? 30) * speedFactor(me)) / 5) * 5;
      if (what === "dash") {
        next.extraMove = (me.extraMove ?? 0) + speed;
        w.log.push(`${me.name} dashes: ${speed} ft. more movement this turn.`);
      } else if (what === "disengage") {
        next.disengaged = true;
        w.log.push(`${me.name} disengages: movement this turn provokes no opportunity attacks.`);
      } else if (what === "dodge") {
        next.dodging = true;
        w.log.push(`${me.name} dodges: attacks against them have disadvantage until their next turn.`);
      } else if (what === "hide") {
        // (a foe both blinded and deafened can neither see nor hear the one hiding: it is not among those it hides from; the Deafened condition)
        const senses = (c: Combatant) => !(["blinded", "deafened"].every((n) => (c.conditions ?? []).some((x) => x.name.toLowerCase() === n)));
        const sight = Math.max(0, ...w.combatants.filter((c) => c.hp > 0 && onPartySide(c) !== onPartySide(me) && senses(c)).map((c) => 10 + (c.saves?.wisdom ?? 0)));
        const d = rollD20(me.hideMode ?? 0);
        const total = d + (me.stealth ?? Math.floor(((me.abilities?.dexterity ?? 10) - 10) / 2));
        next.hidden = total >= sight;
        w.log.push(`${me.name} tries to hide: Stealth ${total} against ${sight}${next.hidden ? ", unseen: the next attack has advantage and attacks against them have disadvantage" : ", seen"}.`);
      } else if (what === "help" || what === "guard") {
        const friend = w.combatants.find((c) => c.id === allyId) ?? w.combatants.find((c) => c.id !== me.id && onPartySide(c) && c.hp > 0);
        if (!friend) {
          w.log.push("There is nobody to " + what + ".");
          return patchOf(w);
        }
        if (what === "help") {
          const fi = idx(w, friend.id);
          w.combatants[fi] = { ...w.combatants[fi], helped: true };
          w.log.push(`${me.name} helps ${friend.name}: their next attack has advantage.`);
        } else {
          next.guarding = friend.id;
          w.log.push(`${me.name} guards ${friend.name}: attacks against them have disadvantage while they are within 5 feet.`);
        }
      }
      w.combatants[mi] = next;
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  setTrade: (trade, defend) =>
    set((state) => ({
      combatants: state.combatants.map((c) => (c.isPlayer ? { ...c, trade, defend } : c)),
    })),

  setWeaponMode: (change) =>
    set((state) => ({
      combatants: state.combatants.map((c) => (c.isPlayer ? { ...c, ...change } : c)),
    })),

  setEmpower: (points) =>
    set((state) => ({
      combatants: state.combatants.map((c) => (c.isPlayer ? { ...c, empower: Math.max(0, Math.min(points, c[pointsKey(c, c.features?.find((f) => f.extraDamage?.perPoint)?.cost?.kind)] ?? 0)) } : c)),
    })),

  setManeuver: (maneuverKey) =>
    set((state) => ({
      combatants: state.combatants.map((c) => (c.isPlayer ? { ...c, maneuver: maneuverKey ?? undefined } : c)),
    })),

  useFeature: (featureKey, targetId) =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const w = workOf(state);
      const mi = state.currentTurn;
      const me = w.combatants[mi];
      const f = (me?.features ?? []).find((x) => x.key === featureKey);
      if (!me || !f || me.hp <= 0) return state;
      if (cannotAct(me) && f.activation !== "reaction") return state;
      // A maneuver for the attack roll or a hit is chosen now and spent when the attack is made
      if (f.maneuver && f.maneuver.timing !== "use") {
        w.combatants[mi] = { ...me, maneuver: me.maneuver === f.key ? undefined : f.key };
        return patchOf(w);
      }
      // A state already entered is ended for nothing
      if (f.stance && me.stance) {
        w.combatants[mi] = { ...me, stance: undefined };
        w.log.push(`${me.name} ends their ${f.stance.label.replace(/ing$/, "e")}.`);
        return patchOf(w);
      }
      if (usesLeft(me, f) <= 0) {
        w.log.push(`${f.name}: no uses left before a rest.`);
        return patchOf(w);
      }
      if (!canPay(me, f)) {
        w.log.push(`${f.name}: not enough ${f.cost?.pool === "focus" ? "focus" : "power"} points.`);
        return patchOf(w);
      }
      const needs = f.activation;
      if (needs === "action" && (me.actions ?? 0) <= 0) {
        w.log.push(`${f.name}: no action left.`);
        return patchOf(w);
      }
      if (needs === "bonus" && (me.bonus ?? 0) <= 0) {
        w.log.push(`${f.name}: no bonus action left.`);
        return patchOf(w);
      }
      let user: Combatant = pay(me, f);
      const spendEconomy = (c: Combatant): Combatant =>
        needs === "action" ? { ...c, actions: (c.actions ?? 1) - 1, attacksLeft: 0 } : needs === "bonus" ? { ...c, bonus: (c.bonus ?? 1) - 1 } : c;
      // A state entered at will (a rage), or left again
      if (f.stance) {
        user = spendEconomy({ ...user, stance: { label: f.stance.label, rounds: 10, damage: f.stance.damage, resist: f.stance.resist, active: true } });
        w.log.push(`${me.name} enters a ${f.stance.label.replace(/ing$/, "e")}${f.stance.damage ? ` (+${f.stance.damage} damage with Strength melee attacks)` : ""}${f.stance.resist.length ? `, resisting ${f.stance.resist.join(" and ")} damage` : ""}.`);
      } else if (f.heal) {
        const who = f.heal.target === "touch" ? w.combatants.find((c) => c.id === targetId) ?? me : me;
        const amount = Math.max(1, rollAmount(f.heal.amount));
        const wi = idx(w, who.id);
        if (who.id === me.id) user = { ...user, hp: Math.min(me.maxHp, me.hp + amount) };
        else w.combatants[wi] = { ...w.combatants[wi], hp: Math.min(who.maxHp, who.hp + amount) };
        user = spendEconomy(user);
        w.log.push(`${me.name} uses ${f.name}: ${who.id === me.id ? "regains" : `${who.name} regains`} ${amount} hit points.`);
      } else if (f.maneuver?.heal) {
        // A maneuver that heals or shields: the superiority die and the maneuver's modifier
        const who = w.combatants.find((c) => c.id === targetId) ?? me;
        const amount = Math.max(1, dieRoll(f.maneuver.die) + f.maneuver.modifier);
        const wi = idx(w, who.id);
        const apply = (c: Combatant): Combatant => (f.maneuver!.heal === "temp" ? { ...c, tempHp: Math.max(c.tempHp ?? 0, amount) } : { ...c, hp: Math.min(c.maxHp, c.hp + amount) });
        if (who.id === me.id) user = apply(user);
        else w.combatants[wi] = apply(w.combatants[wi]);
        user = spendEconomy(user);
        w.log.push(`${me.name} uses ${f.name}: ${who.id === me.id ? "gains" : `${who.name} gains`} ${amount} ${f.maneuver.heal === "temp" ? "temporary hit points" : "hit points"}.`);
      } else if (f.extraAction) {
        user = { ...user, actions: (user.actions ?? 0) + 1 };
        w.log.push(`${me.name} uses ${f.name}: one more action this turn.`);
      } else if (f.reckless) {
        user = { ...user, reckless: true };
        w.log.push(`${me.name} attacks recklessly: advantage on melee attacks this turn, and attacks against them have advantage until their next turn.`);
      } else if (f.save) {
        const foe = pickTarget(w.combatants, me, targetId ?? state.targetId);
        if (!foe || squaresApart(me, foe) * 5 > f.save.range) {
          w.log.push(`${f.name}: no enemy within ${f.save.range} ft.`);
          return patchOf(w);
        }
        user = spendEconomy(user);
        w.combatants[mi] = user;
        w.log.push(`${me.name} uses ${f.name} on ${foe.name}.`);
        const damage = rollAmount(f.save.damage);
        riderSave(w, idx(w, foe.id), { dc: f.save.dc, ability: f.save.ability, damage: `${damage}`, damageType: f.save.type, half: true }, me.id, f.name);
        settle(w, state.autoEnd);
        return patchOf(w);
      } else {
        // Everything else: its use is spent, and what it says is for the player to apply
        // (and what it would put on its targets is offered, read from its text: offerOutcome)
        user = spendEconomy(user);
        w.log.push(`${me.name} uses ${f.name}: ${f.text.replace(/\s+/g, " ").slice(0, 160)}${f.text.length > 160 ? "…" : ""}`);
        const read = describedOutcome(f.text);
        if (read.save || read.damage.length || read.heal || read.temp || read.conditions.length || f.rolls.length) {
          w.combatants[mi] = user;
          settle(w, state.autoEnd);
          // (the feature's DC: 8 + proficiency + the best of the mental abilities, as combatFeatures reads a feature's save)
          const dc = 8 + (me.attackBonus ?? 2) + Math.max(0, ...["wisdom", "charisma", "intelligence"].map((a) => Math.floor(((me.abilities?.[a as keyof typeof me.abilities] ?? 10) - 10) / 2)));
          return { ...patchOf(w), offer: { source: f.name, by: me.id, text: f.text, dc, read, target: targetId ?? state.targetId ?? undefined } };
        }
      }
      w.combatants[mi] = user;
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  resolvePending: (choice) =>
    set((state) => {
      const p = state.pending;
      if (!p) return state;
      const w = workOf(state);
      w.pending = null;
      const picked = p.options.find((o) => o.key === choice) ?? null;
      const { options: _options, ...hit } = p;
      landHit(w, hit, picked);
      settle(w, state.autoEnd);
      return patchOf(w);
    }),

  aiStep: () =>
    set((state) => {
      if (!state.inCombat || state.pending) return state;
      const actor = state.combatants[state.currentTurn];
      if (!actor || actor.isPlayer) return state;
      const w = workOf(state);
      aiStep(w, state.surprise, state.targetId);
      return patchOf(w);
    }),

  // The player uses an item in the fight. False when it cannot be used as asked (the target is out of throwing range).
  itemEffect: (effect) => {
    const state = get();
    const user = state.combatants[state.currentTurn];
    if (!user?.isPlayer) return false;
    // Using an object takes the action (Player's Handbook, Use an Object)
    if ((user.actions ?? 0) <= 0 && (user.attacksLeft ?? 0) <= 0) {
      set({ combatLog: [...state.combatLog, "No action left this turn."] });
      return false;
    }
    const log = [...state.combatLog];
    let combatants = [...state.combatants];
    const at = combatants.findIndex((c) => c.id === (effect as any).targetId);
    const commit = (extra: Partial<CombatState> = {}) => {
      const ui = combatants.findIndex((c) => c.isPlayer);
      combatants[ui] = { ...combatants[ui], actions: (combatants[ui].actions ?? 1) - 1, attacksLeft: 0 };
      const w = workOf({ ...get(), combatants, combatLog: log, ...extra } as CombatState);
      settle(w, state.autoEnd);
      set({ ...patchOf(w), ...extra });
    };
    if (effect.kind === "heal") {
      if (at < 0) return false;
      const target = combatants[at];
      combatants[at] = { ...target, hp: Math.min(target.maxHp, target.hp + effect.amount) };
      log.push(`${user.name} uses ${effect.label} on ${target.name}: ${effect.amount} hit points${target.hp <= 0 ? ", back on their feet" : ""}.`);
    } else if (effect.kind === "stabilize") {
      if (at < 0) return false;
      const target = combatants[at];
      combatants[at] = { ...target, hp: Math.max(target.hp, effect.to) };
      log.push(`${user.name} uses ${effect.label} on ${target.name}, who is stable again.`);
    } else if (effect.kind === "explosive") {
      if (at < 0) return false;
      const centre = combatants[at];
      if (squaresApart(user, centre) * 5 > effect.maxFeet) {
        log.push(`${centre.name} is ${squaresApart(user, centre) * 5} ft. away, beyond the ${effect.maxFeet} ft. a throw reaches.`);
        set({ combatLog: log });
        return false;
      }
      log.push(`${user.name} throws ${effect.label} at ${centre.name}.`);
      combatants = combatants.map((c) => {
        if (c.hp <= 0 || squaresApart(c, centre) * 5 > effect.radius) return c;
        const saved = savingThrow(c, effect.save, effect.dc, effect.damage[0]?.type, { conditions: effect.conditions });
        const full = effect.damage.reduce((sum, d) => sum + rollDamage(d.dice, false), 0);
        const amount = saved ? Math.floor(full / 2) : full;
        let next = amount > 0 ? hurt(c, amount) : c;
        const afflicted = !saved && effect.conditions.length > 0 && next.hp > 0;
        if (afflicted) next = withConditions(next, effect.conditions.map((name) => ({ name, rounds: effect.conditionRounds, save: { ability: effect.save, dc: effect.dc }, by: user.id, source: effect.label })));
        log.push(`${c.name} ${saved ? "saves" : "fails the save"}${amount > 0 ? ` and takes ${amount} damage` : ""}${afflicted ? `, and is ${effect.conditions.join(" and ").toLowerCase()}` : ""}${next.hp <= 0 && c.hp > 0 ? ` (${c.isPlayer ? "down" : "defeated"})` : ""}.`);
        return next;
      });
      combatants = breakGang(combatants, log);
      const won = !combatants.some((c) => !onPartySide(c) && c.hp > 0);
      if (won) log.push("Victory! All enemies defeated.");
      commit(won ? { inCombat: false, outcome: "victory" as CombatOutcome } : {});
      return true;
    } else if (effect.kind === "substance") {
      combatants = combatants.map((c) => (c.id === user.id ? { ...c, high: { name: effect.label, ability: effect.ability, rounds: effect.rounds, temp: effect.temp } } : c));
      log.push(`${user.name} takes ${effect.label}: a high for ${effect.rounds} turns.`);
    } else if (effect.kind === "calibrate") {
      combatants = combatants.map((c) => (c.id === user.id ? { ...c, meleeDamage: (c.meleeDamage ?? 0) + effect.damage, meleeAttack: (c.meleeAttack ?? 0) + (effect.attack ?? 0), meleeExtra: effect.dice ? { dice: effect.dice, type: c.meleeType } : c.meleeExtra, meleeProps: [...(c.meleeProps ?? []), ...(effect.property ? [effect.property] : [])] } : c));
      log.push(`${user.name} applies ${effect.label} to ${user.meleeWeapon ?? "the weapon"}: ${[effect.attack && `+${effect.attack} to hit`, effect.damage && `+${effect.damage} damage`, effect.dice && `+${effect.dice} damage`, effect.property].filter(Boolean).join(", ")} for the fight.`);
    } else if (effect.kind === "poison") {
      combatants = combatants.map((c) => (c.id === user.id ? { ...c, boons: { ...c.boons, poison: { dice: effect.dice, dc: effect.dc } } } : c));
      log.push(`${user.name} coats their weapon with ${effect.label}.`);
    } else if (effect.kind === "extinguish") {
      // A cone of misty air toward the one picked out: unenhanced fires in it go out; each creature in it saves (Constitution) or is
      // blinded until the start of its next turn, and one that saves is immune to the mist for the rest of the fight
      if (at < 0) return false;
      const aim = combatants[at];
      const inCone = (p: { x?: number; y?: number }) => squaresApart(user, p) > 0 && inShape(user, aim, "cone", effect.cone, p as Combatant);
      log.push(`${user.name} sprays ${effect.label} toward ${aim.name}: a ${effect.cone}-foot cone of misty air.`);
      const zones = state.zones.filter((z) => z.type === "fire" && !/\(|Mk /.test(z.source) && inCone(z));
      if (zones.length) log.push(`${zones.length === 1 ? "The fire" : "The fires"} in the mist go${zones.length === 1 ? "es" : ""} out.`);
      combatants = combatants.map((c) => {
        if (c.hp <= 0 || c.id === user.id || !inCone(c) || (c.immuneTo ?? []).includes("extinguisher")) return c;
        if ((c.conditionImmune ?? []).includes("Blinded")) return c;
        if (savingThrow(c, effect.save ?? "constitution", effect.dc, undefined, { conditions: ["blinded"] })) {
          log.push(`${c.name} saves against the mist and is immune to it now.`);
          return { ...c, immuneTo: [...(c.immuneTo ?? []), "extinguisher"] };
        }
        log.push(`${c.name} fails the save and is blinded until the start of their next turn.`);
        return withConditions(c, [{ name: "Blinded", rounds: LASTING, untilStart: true, by: user.id, source: effect.label }]);
      });
      commit({ zones: state.zones.filter((z) => !zones.includes(z)) });
      return true;
    } else if (effect.kind === "teleport") {
      const me = user;
      const z = me.z ?? 0;
      const reach = Math.floor((effect.feet + 5) / 5);
      const taken = new Set(combatants.filter((c) => c.hp > 0 && c.id !== me.id).map((c) => key(c.x ?? -1, c.y ?? -1, c.z ?? 0)));
      const foes = combatants.filter((c) => !onPartySide(c) && c.hp > 0);
      const aim = effect.targetId !== undefined ? combatants.find((c) => c.id === effect.targetId) : undefined;
      if (effect.mode === "toward" && !aim) return false;
      let best: { x: number; y: number; score: number } | undefined;
      for (let x = (me.x ?? 0) - reach; x <= (me.x ?? 0) + reach; x++) for (let y = (me.y ?? 0) - reach; y <= (me.y ?? 0) + reach; y++) {
        if ((x === me.x && y === me.y) || solid(state.arena, x, y, z) || taken.has(key(x, y, z))) continue;
        if (coverBetween(state.arena, me, { x, y, z }).blocked) continue;
        const spot = { x, y, z };
        const score = effect.mode === "toward"
          ? (squaresApart(spot, aim!) < 1 ? 99 : squaresApart(spot, aim!)) * 10 + squaresApart(spot, me) / 100
          // away: the most room from the nearest enemy wins (negated, so the lowest score is best), then the shortest hop
          : -Math.min(...foes.map((f) => squaresApart(spot, f)), 99) * 10 + squaresApart(spot, me) / 100;
        if (!best || score < best.score) best = { x, y, score };
      }
      if (!best || (effect.mode === "toward" && squaresApart(best, aim!) > 1) || (effect.mode === "away" && best && foes.length && Math.min(...foes.map((f) => squaresApart(best!, f))) <= Math.min(...foes.map((f) => squaresApart(me, f))))) {
        log.push(`${user.name} finds no square in sight within ${effect.feet} ft. to step to.`);
        set({ combatLog: log });
        return false;
      }
      const at3 = combatants.findIndex((c) => c.id === me.id);
      combatants[at3] = { ...combatants[at3], x: best.x, y: best.y, z };
      log.push(`${user.name} opens ${effect.label}'s portals and steps through, ${effect.mode === "toward" ? `out beside ${aim!.name}` : "away from the enemy"} (no opportunity attacks: nothing was walked).`);
      commit();
      return true;
    } else if (effect.kind === "mine") {
      const at2 = combatants.findIndex((c) => c.id === user.id);
      const mine: Mine = {
        id: `mine-${state.mines.length + 1}-${state.round}-${Math.floor(Math.random() * 1e6)}`, label: effect.label, x: user.x ?? 0, y: user.y ?? 0, z: user.z ?? 0, radius: effect.radius, dc: effect.dc, save: effect.save,
        damage: effect.damage, conditions: effect.conditions, conditionRounds: effect.conditionRounds, by: user.id, party: onPartySide(user), armed: false, paired: effect.paired, lingers: effect.lingers,
      };
      log.push(`${user.name} primes and sets ${effect.label} where they stand${effect.paired ? ", paired with the detonator" : ""}: it arms at the start of their next turn, and goes off within ${effect.radius} ft. of it${effect.paired ? " only when the detonator is used" : " for anyone but the party"}.`);
      if (at2 >= 0 && effect.paired && user.detonator) {
        const pairs = [...user.detonator.paired];
        const k = pairs.indexOf(effect.label);
        if (k >= 0) pairs.splice(k, 1);
        combatants[at2] = { ...combatants[at2], detonator: { ...user.detonator, paired: pairs } };
      }
      commit({ mines: [...state.mines, mine] });
      return true;
    }
    commit();
    return true;
  },

  // Cast one of the player's powers at the first standing enemy (or on themselves, to heal or hide).
  // Casting is an action, or a bonus action for the powers whose casting time says so. A power
  // that moves things moves the enemy picked out or, when one is given, a piece of the ground:
  // away from the caster, towards them, or (a piece) at the enemy picked out.
  castPower: (index, choice) =>
    set((state) => {
      const caster = state.combatants[state.currentTurn];
      const power = caster?.powers?.[index];
      const key = caster ? pointsKey(caster, power?.tradition) : "powerPoints";
      if (!caster?.isPlayer || !power || (caster[key] ?? 0) < power.cost) return state;
      const bonusCast = power.castTime === "bonus";
      if (bonusCast ? (caster.bonus ?? 0) <= 0 : (caster.actions ?? 0) <= 0 && (caster.attacksLeft ?? 0) <= 0) {
        return { ...state, combatLog: [...state.combatLog, `${power.name}: no ${bonusCast ? "bonus " : ""}action left this turn.`] };
      }
      const motion = power.motion;
      const objectId = choice ? choice.objectId : state.objectId;
      const picked = motion && !motion.rider && motion.objects && objectId ? state.arena.assets.find((a) => a.id === objectId) : undefined;
      if (picked ? squaresToAsset(caster, picked) * 5 > Math.max(5, power.range ?? 1000) : powerOutOfRange(state.combatants, caster, power, state.targetId)) {
        return picked ? { ...state, combatLog: [...state.combatLog, `${power.name}: the ${picked.name.toLowerCase()} is out of range.`] } : state;
      }
      const log = [...state.combatLog];
      const combatants = state.combatants.map((c) => {
        // A new concentration power ends the one before it; casting gives a hidden caster away
        const dropped = (c.conditions ?? []).filter((x) => (power.concentration && x.concentration && x.by === caster.id) || (c.id === caster.id && x.endsOnAttack));
        if (dropped.length) log.push(`${c.name} is no longer ${dropped.map((x) => x.name.toLowerCase()).join(" or ")}.`);
        const conditions = dropped.length ? c.conditions!.filter((x) => !dropped.includes(x)) : c.conditions;
        return c.id === caster.id
          ? {
              ...c,
              conditions,
              [key]: (c[key] ?? 0) - power.cost,
              hidden: false,
              ...(bonusCast ? { bonus: (c.bonus ?? 1) - 1 } : { actions: (c.actions ?? 1) - 1, attacksLeft: 0 }),
              usedTurn: [...(c.usedTurn ?? []), "did:cast"],
            }
          : dropped.length ? { ...c, conditions } : c;
      });
      const hit = (targetIndex: number, amount: number) => {
        combatants[targetIndex] = hurt(combatants[targetIndex], amount);
        if (combatants[targetIndex].hp === 0) log.push(`${combatants[targetIndex].name} is defeated!`);
      };
      // Puts the power's conditions on a creature that is still standing
      const afflict = (i: number) => {
        if (!power.conditions?.length || combatants[i].hp <= 0) return "";
        const rounds = power.conditionRounds ?? 1;
        combatants[i] = withConditions(combatants[i], power.conditions.map((name) => ({
          name,
          rounds,
          save: power.repeatSave && power.save ? { ability: power.save, dc: power.dc } : undefined,
          by: caster.id,
          source: power.name,
          concentration: power.concentration,
          endsOnAttack: power.endsOnAttack,
          endsOnDamage: power.endsOnDamage,
        })));
        return `${power.conditions.join(" and ").toLowerCase()} ${lasts(rounds)}`;
      };
      // (2026-12-24) Damage it leaves to come (Combatant.later, settled at the end of their turns), on one it hit or who failed its save and still stands
      const linger = (i: number) => {
        if (!power.later || combatants[i].hp <= 0) return;
        combatants[i] = { ...combatants[i], later: [...(combatants[i].later ?? []), { ...power.later, source: power.name, dc: power.dc }] };
      };
      const selfIndex = combatants.findIndex((c) => c.id === caster.id);
      let offer: OutcomeOffer | null = null;
      // (2026-12-28) A weapon-strike power (rules.ts powerStrike): the casting is an attack with the character's own weapon, its extra damage riding on it; on a
      // hit, what the text adds (strikeRider). With no weapon of the kind the power fails, the action spent
      if (power.kind === "strike" && power.strike) {
        const s = power.strike;
        const w = workOf({ ...state, combatants, combatLog: log } as CombatState);
        const me = idx(w, caster.id);
        const spec = playerSpec(w.combatants[me], s.attack);
        const foe = pickTarget(w.combatants, w.combatants[me], state.targetId);
        if (!spec || !foe) w.log.push(`${caster.name} casts ${power.name}, but ${spec ? "has no one to strike" : `has no ${s.attack} weapon to strike with`}: the power fails.`);
        else {
          const ti = idx(w, foe.id);
          const [before, wasHidden] = [w.combatants[ti].hp, !!caster.hidden];
          w.log.push(`${caster.name} casts ${power.name}.`);
          // (an extra of the weapon's own type, Saber Strike: `type` "")
          makeAttack(w, me, ti, { ...spec, ...(s.extra ? { extra: { ...s.extra, type: s.extra.type || spec.damageType } } : {}) }, { viaAction: true });
          const landed = (w.combatants[ti]?.hp ?? 0) < before || w.pending?.targetId === foe.id;
          if (landed && s.rider) strikeRider(w, idx(w, caster.id), idx(w, foe.id), s.rider, power.name, power.modifier, wasHidden);
          // The condition the hit gives: outright until the end of the caster's next turn (Storming Shot: shocked), or on a failed save (Saber Strike: prone)
          const hitNow = w.combatants[idx(w, foe.id)];
          if (landed && s.condition && hitNow && hitNow.hp > 0 && !(hitNow.conditionImmune ?? []).includes(s.condition.name)) {
            const resisted = s.condition.save && savingThrow(hitNow, s.condition.save, power.dc, undefined, { conditions: [s.condition.name], power: power.tradition });
            if (resisted) w.log.push(`${hitNow.name} resists being ${s.condition.name.toLowerCase()} (${s.condition.save!.slice(0, 3).toUpperCase()} save, DC ${power.dc}).`);
            else {
              // (one turn: a prone creature stands up on its own turn, as powerCondition has it)
              w.combatants[idx(w, foe.id)] = withConditions(hitNow, [{ name: s.condition.name, rounds: 1, by: caster.id, source: power.name }]);
              w.log.push(`${hitNow.name} is ${s.condition.name === "Prone" ? "knocked prone" : `${s.condition.name.toLowerCase()} until the end of the caster's next turn`}.`);
            }
          }
        }
        settle(w, state.autoEnd);
        return { ...state, ...patchOf(w) };
      }
      // Whom the power's own save or hit leaves to be pushed or pulled (Force Repulse, Wire Line)
      let pushed: number | null = null;
      if (motion && !motion.rider && (picked || motion.creatures)) {
        const w = workOf({ ...state, combatants, combatLog: log } as CombatState);
        const me = idx(w, caster.id);
        const mode = choice?.mode ?? "away";
        const meNow = w.combatants[me];
        const creatureAt = (x: number, y: number, z: number) => {
          const c = w.combatants.find((o) => o.hp > 0 && o.x === x && o.y === y && (o.z ?? 0) === z);
          return c ? { id: String(c.id), name: c.name } : undefined;
        };
        const mine = mode === "toward" ? (x: number, y: number) => x === meNow.x && y === meNow.y : undefined;
        if (picked) {
          const reach = objectReach(motion, picked);
          if (!reach.feet) w.log.push(`${caster.name} casts ${power.name}, but ${reach.why}.`);
          else {
            const target = mode === "at" ? pickTarget(w.combatants, meNow, state.targetId) : undefined;
            const from = middleOf(picked);
            const dir = mode === "at" && target ? way(from, target) : mode === "toward" ? way(from, meNow) : way(meNow, from);
            const res = shoveAsset({ ...w.arena, open: !!(w.arena.open || w.arena.district) }, picked.id, dir, Math.floor(reach.feet / 5), { creatureAt, soft: mine });
            w.arena = { ...w.arena, assets: w.arena.assets.map((a) => (a.id === picked.id ? { ...a, x: res.x, y: res.y, z: res.z || undefined } : a)) };
            let line = `${caster.name} casts ${power.name}: the ${picked.name.toLowerCase()} (${reach.bulk!.size.toLowerCase()}) ${res.squares ? `${mode === "at" ? "flies" : mode === "toward" ? "slides" : "is shoved"} ${res.squares * 5} feet${mode === "at" && target ? ` at ${target.name}` : mode === "toward" ? ` towards ${caster.name}` : ""}` : "does not move"}`;
            if (res.struck?.what === "creature") {
              const struck = w.combatants.findIndex((c) => String(c.id) === res.struck!.id);
              line += ` and strikes ${res.struck.name}${strike(w, motion, power.dc, null, struck >= 0 ? struck : null)}`;
            } else if (res.struck) line += res.struck.what === "wall" ? " and hits the wall" : ` and crashes into the ${(res.struck.name ?? "").toLowerCase()}`;
            if (res.blocked) line += " (it will not go where it would block the way)";
            if (res.fell) line += ` and drops ${res.fell * 10} feet`;
            w.log.push(`${line}.`);
          }
        } else {
          const ti = w.combatants.indexOf(pickTarget(w.combatants, meNow, state.targetId)!);
          if (ti < 0) return state;
          const t = w.combatants[ti];
          const feet = motionFeet(motion, t.size ?? "Medium", false);
          if (!feet) w.log.push(`${caster.name} casts ${power.name}, but ${t.name} is too large to move.`);
          else if (motion.save && savingThrow(t, motion.save, power.dc, undefined, { power: power.tradition })) w.log.push(`${caster.name} casts ${power.name}: ${t.name} resists (${motion.save.slice(0, 3).toUpperCase()} save, DC ${power.dc}).`);
          else {
            const res = shoveCreature(w, ti, mode === "toward" ? way(t, meNow) : way(meNow, t), Math.floor(feet / 5), mine);
            let line = `${caster.name} casts ${power.name}: ${t.name} ${res.squares ? `is ${mode === "toward" ? "pulled" : "thrown"} ${res.squares * 5} feet` : "does not budge"}`;
            if (res.struck) line += ` and strikes ${res.struck.what === "creature" ? res.struck.name : res.struck.what === "object" ? `the ${(res.struck.name ?? "").toLowerCase()}` : "a wall"}${strike(w, motion, power.dc, ti, res.struck.index ?? null)}`;
            if (res.fell) line += `, goes over the edge and ${fall(w, ti, res.fell)}`;
            w.log.push(`${line}.`);
            if (power.conditions?.length && w.combatants[ti].hp > 0) {
              w.combatants[ti] = withConditions(w.combatants[ti], power.conditions.map((name) => ({ name, rounds: power.conditionRounds ?? 1, by: caster.id, source: power.name, concentration: power.concentration })));
              w.log.push(`${t.name} is ${power.conditions.join(" and ").toLowerCase()} ${lasts(power.conditionRounds ?? 1)}.`);
            }
          }
        }
        settle(w, state.autoEnd);
        return { ...state, ...patchOf(w), objectId: null };
      }
      if (power.kind === "heal") {
        const amount = Math.max(1, rollDamage(power.dice!, false, 0, false, false, caster.isPlayer ? `${power.name} (healing)` : undefined) + (power.flat ? 0 : power.modifier + (power.bonus ?? 0)));
        combatants[selfIndex] = { ...combatants[selfIndex], hp: Math.min(combatants[selfIndex].maxHp, combatants[selfIndex].hp + amount) };
        log.push(`${caster.name} casts ${power.name} and regains ${amount} hit points.`);
      } else if (power.kind === "buff") {
        // A boon on the caster: temporary hit points now, a Dodge action, and the rest as a condition that keeps its turns and its concentration
        const me = combatants[selfIndex];
        const [dice, flat] = (power.temp ?? "").split("+");
        const temp = power.temp ? (dice.includes("d") ? rollDamage(dice, false, 0, false, false, `${power.name} (temporary hit points)`) : Number(dice)) + Number(flat ?? 0) : 0;
        const lasting = power.buff && Object.keys(power.buff).length ? [{ name: power.name, rounds: power.conditionRounds ?? 1, by: caster.id, source: power.name, concentration: power.concentration, mods: power.buff }] : [];
        combatants[selfIndex] = { ...withConditions(me, lasting), tempHp: Math.max(me.tempHp ?? 0, temp), ...(power.dodge ? { dodging: true } : {}) };
        log.push(`${caster.name} casts ${power.name}: ${[temp && `${temp} temporary hit points`, power.dodge && "takes the Dodge action", power.buff && Object.keys(power.buff).length && `${buffSummary(power.buff)} ${lasts(power.conditionRounds ?? 1)}`].filter(Boolean).join("; ")}.`);
      } else if (power.kind === "condition" && power.onSelf) {
        log.push(`${caster.name} casts ${power.name} and is ${afflict(selfIndex)}.`);
      } else if (power.kind === "attack" || power.kind === "save" || power.kind === "condition") {
        const targetIndex = combatants.indexOf(pickTarget(combatants, combatants[selfIndex], state.targetId)!);
        if (targetIndex === -1) return state;
        const target = combatants[targetIndex];
        if (power.kind === "condition") {
          const pool = power.hitPointPool ? rollDamage(power.hitPointPool, false) : Infinity;
          if (target.hp <= pool) log.push(`${caster.name} casts ${power.name}: ${target.name} is ${afflict(targetIndex)}.`);
          else log.push(`${caster.name} casts ${power.name} (${pool}), but ${target.name} has too many hit points left to be affected.`);
        } else if (power.kind === "attack") {
          // A touch power is a melee attack; any other is made at range, with all that goes with it
          const odds = attackPlan(state.arena, combatants, { ...combatants[selfIndex], reach: 5, range: [power.range ?? 1000, power.range ?? 1000] }, target, power.range === 5 ? "melee" : "ranged");
          const d = caster.isPlayer ? playerD20(odds.mode, `${power.name} (attack roll)`) : rollD20(odds.mode);
          const note = `${odds.mode ? ` with ${odds.mode > 0 ? "advantage" : "disadvantage"}` : ""}${odds.cover.bonus ? ` (${odds.cover.name})` : ""}`;
          if (d !== 1 && (d === 20 || d + power.attack >= armorClassNow(target) + odds.cover.bonus)) {
            const amount = rollDamage(power.dice!, d === 20, 0, false, false, caster.isPlayer ? `${power.name} (damage)` : undefined) + (power.bonus ?? 0);
            log.push(`${caster.name} casts ${power.name} at ${target.name}${note} and hits for ${amount} damage${d === 20 ? " (critical)" : ""}.`);
            hit(targetIndex, amount);
            pushed = targetIndex;
            linger(targetIndex);
            if (power.conditions?.length && combatants[targetIndex].hp > 0) {
              if (power.save && savingThrow(target, power.save, power.dc, undefined, { conditions: power.conditions, power: power.tradition })) log.push(`${target.name} saves against the rest.`);
              else log.push(`${target.name} is ${afflict(targetIndex)}.`);
            }
          } else if (power.halfOnMiss && power.dice) {
            // (half the damage on a miss, and nothing to come: Acid Dart)
            const amount = Math.floor((rollDamage(power.dice, false) + (power.bonus ?? 0)) / 2);
            log.push(`${caster.name} casts ${power.name} at ${target.name}${note} but misses: ${amount} damage splashes it.`);
            if (amount > 0) hit(targetIndex, amount);
          } else log.push(`${caster.name} casts ${power.name} at ${target.name}${note} but misses.`);
        } else if (power.area) {
          // (2026-12-24) An area: everyone in it saves (areaTargets), one damage roll for all (the books' way), each its own save; friends caught too unless the
          // caster chooses who
          const caught = areaTargets(combatants, combatants[selfIndex], target, power.area);
          const full = power.dice ? rollDamage(power.dice, false) + (power.bonus ?? 0) : 0;
          log.push(`${caster.name} casts ${power.name} (${areaWords(power.area)}): ${caught.length ? caught.map((c) => c.name).join(", ") : "nobody"} in it.`);
          for (const c of caught) {
            const i = combatants.indexOf(c);
            const saved = savingThrow(c, power.save ?? "", power.dc, undefined, { conditions: power.conditions, power: power.tradition });
            const amount = saved ? (power.halfOnSave ? Math.floor(full / 2) : 0) : full;
            log.push(`${c.name} ${saved ? "saves" : "fails the save"}${power.dice ? ` and takes ${amount} damage` : ""}.`);
            if (amount > 0) hit(i, amount);
            if (!saved && pushed === null) pushed = i;
            if (!saved) linger(i);
            const landed = saved ? "" : afflict(i);
            if (landed) log.push(`${c.name} is ${landed}.`);
          }
        } else {
          const saved = savingThrow(target, power.save ?? "", power.dc, undefined, { conditions: power.conditions, power: power.tradition });
          const full = power.dice ? rollDamage(power.dice, false) + (power.bonus ?? 0) : 0;
          const amount = saved ? (power.halfOnSave ? Math.floor(full / 2) : 0) : full;
          log.push(`${caster.name} casts ${power.name}: ${target.name} ${saved ? "saves" : "fails the save"}${power.dice ? ` and takes ${amount} damage` : ""}.`);
          if (amount > 0) hit(targetIndex, amount);
          if (!saved) pushed = targetIndex;
          if (!saved) linger(targetIndex);
          const landed = saved ? "" : afflict(targetIndex);
          if (landed) log.push(`${target.name} is ${landed}.`);
        }
      } else {
        // (2026-12-28) Described: a mark it puts on its target is kept (powerMark); what else it does is offered, read from its text, for the player to put on
        // the targets they pick (offerOutcome, applyOutcome)
        const aimed = pickTarget(combatants, combatants[selfIndex], state.targetId);
        const ai = aimed ? combatants.indexOf(aimed) : -1;
        if (power.mark && ai >= 0) {
          combatants[ai] = withConditions(combatants[ai], [{ name: power.name, rounds: power.outcome?.rounds ?? LASTING, by: caster.id, source: power.name, concentration: power.concentration, mods: {}, mark: power.mark }]);
          log.push(`${caster.name} casts ${power.name} on ${combatants[ai].name}: +${power.mark.dice}${power.mark.type ? ` ${power.mark.type}` : ""} on each of ${caster.name}'s hits on it.`);
        } else log.push(`${caster.name} casts ${power.name}: ${(power.text ?? power.summary).replace(/\s+/g, " ").slice(0, 200)}${(power.text ?? "").length > 200 ? "…" : ""}`);
        offer = { source: power.name, by: caster.id, text: power.text ?? power.summary, dc: power.dc, tradition: power.tradition, read: power.outcome ?? describedOutcome(power.text ?? "", ""), target: aimed?.id, concentration: power.concentration };
      }
      const settled = breakGang(combatants, log);
      const won = !settled.some((c) => !onPartySide(c) && c.hp > 0);
      if (won) log.push("Victory! All enemies defeated.");
      const w = workOf({ ...state, combatants: settled, combatLog: log, inCombat: won ? false : state.inCombat, outcome: won ? ("victory" as CombatOutcome) : state.outcome } as CombatState);
      // A push or pull that comes with the hit or the failed save, and the pieces an area power sweeps aside
      if (motion?.rider && pushed !== null && w.combatants[pushed]?.hp > 0) {
        const t = w.combatants[pushed];
        const feet = motionFeet(motion, t.size ?? "Medium", false);
        const meNow = w.combatants[idx(w, caster.id)];
        const toward = motion.way === "toward" || choice?.mode === "toward";
        if (feet) {
          const res = shoveCreature(w, pushed, toward ? way(t, meNow) : way(meNow, t), Math.floor(feet / 5), toward ? (x, y) => x === meNow.x && y === meNow.y : undefined);
          if (res.squares || res.fell) w.log.push(`${t.name} is ${toward ? "pulled" : "pushed"} ${res.squares * 5} feet${res.struck ? ` up against ${res.struck.what === "creature" ? res.struck.name : res.struck.what === "object" ? `the ${(res.struck.name ?? "").toLowerCase()}` : "a wall"}` : ""}${res.fell ? `, goes over the edge and ${fall(w, pushed, res.fell)}` : ""}.`);
        }
      }
      if (motion?.area) for (const line of sweepObjects(w, w.combatants[idx(w, caster.id)], motion)) w.log.push(line);
      settle(w, state.autoEnd);
      return { ...state, ...patchOf(w), ...(offer ? { offer } : {}) };
    }),

  applyOutcome: (pick) =>
    set((state) => {
      const offer = state.offer;
      if (!offer) return state;
      if (!pick) return { offer: null };
      const w = workOf(state);
      applyOutcomeTo(w, offer, pick);
      settle(w, state.autoEnd);
      return { ...patchOf(w), offer: null };
    }),

  // A death saving throw: 10 or more succeeds, a 1 counts twice, a 20 puts the player back up with 1 hit point
  deathSave: () =>
    set((state) => {
      const player = state.combatants.find((c) => c.isPlayer);
      if (!player || player.hp > 0) return state;
      const d = playerRoll(1, 20, "Death save")[0];
      if (d === 20) {
        return {
          ...state,
          combatants: state.combatants.map((c) => (c.isPlayer ? { ...c, hp: 1 } : c)),
          deathSaves: { successes: 0, failures: 0 },
          combatLog: [...state.combatLog, "Death save: 20! You regain 1 hit point and get back up."],
        };
      }
      const saves = {
        successes: state.deathSaves.successes + (d >= 10 ? 1 : 0),
        failures: state.deathSaves.failures + (d === 1 ? 2 : d < 10 ? 1 : 0),
      };
      const line = `Death save: ${d}, ${d >= 10 ? "success" : d === 1 ? "two failures" : "failure"} (${saves.successes} of 3 successes, ${Math.min(3, saves.failures)} of 3 failures).`;
      if (saves.failures >= 3) return { ...state, deathSaves: saves, combatLog: [...state.combatLog, line, "You die."], inCombat: false, outcome: "dead" as CombatOutcome };
      if (saves.successes >= 3) return { ...state, deathSaves: saves, combatLog: [...state.combatLog, line, "You are stable, and left for dead."], inCombat: false, outcome: "stable" as CombatOutcome };
      return { ...state, deathSaves: saves, combatLog: [...state.combatLog, line] };
    }),

  sitIn: (member, fighter) =>
    set((state) => {
      if (!state.inCombat || state.combatants.some((c) => c.member === member)) return state;
      const host = state.combatants.find((c) => c.isPlayer && !c.member);
      const taken = new Set(state.combatants.filter((c) => c.hp > 0).map((c) => key(c.x ?? 0, c.y ?? 0, c.z ?? 0)));
      const spot = freeSquare(state.arena, taken, { x: host?.x ?? 0, y: host?.y ?? 0, z: host?.z });
      const dex = Math.floor(((fighter.abilities?.dexterity ?? 10) - 10) / 2);
      // (its own character's id, so that its screen knows it and writes its hit points back; another id if that is taken)
      const id = fighter.id !== undefined && !state.combatants.some((c) => c.id === fighter.id) ? fighter.id : `member-${member}`;
      const seated: Combatant = { ...fighter, id, member, isPlayer: true, ally: false, ...spot, z: spot.z ?? 0, moved: 0, initiative: roll(1, 20) + dex };
      // (in the order by initiative, after the turn going on if it rolled higher: it acts from the next round)
      const now = state.combatants[state.currentTurn];
      const order = [...state.combatants, seated].sort((a, b) => (b.initiative ?? 0) - (a.initiative ?? 0));
      return { combatants: order, currentTurn: Math.max(0, order.indexOf(now)), combatLog: [...state.combatLog, `${seated.name} joins the fight (initiative ${seated.initiative}).`] };
    }),
  standUp: (member) =>
    set((state) => {
      const at = state.combatants.findIndex((c) => c.member === member);
      if (at < 0) return state;
      const gone = state.combatants[at];
      const combatants = state.combatants.filter((_, i) => i !== at);
      const now = state.combatants[state.currentTurn];
      const turn = now === gone ? at % Math.max(1, combatants.length) : combatants.indexOf(now);
      return { combatants, currentTurn: Math.max(0, turn), combatLog: [...state.combatLog, `${gone.name} leaves the fight.`] };
    }),
  playFor: (member, name, args) => {
    const state = get();
    const actor = state.combatants[state.currentTurn];
    if (!state.inCombat || !actor || actor.member !== member || !SEAT_COMMANDS.includes(name)) return false;
    // (the seat's own target, picked on their screen, then the command as on a screen of one)
    const [first, ...rest] = args;
    if (name === "target") { state.setTarget(first as string | number); return true; }
    (state[name as keyof CombatState] as (...a: unknown[]) => void)(first, ...rest);
    return true;
  },
}));

// The character as a fighter: the sheet's numbers and the fight kit (Play/FightStart.tsx combatKit); its initiative is rolled where it comes in (initiateCombat, sitIn)
export function playerFighter(player: Character, weapons?: Partial<Combatant>): Combatant {
  return {
    id: player.id ?? "player",
    name: player.name,
    hp: player.currentHp,
    maxHp: player.maxHp,
    initiative: 0,
    armorClass: player.armorClass,
    isPlayer: true,
    abilities: player.abilityScores,
    // Proficiency bonus for the character's level
    attackBonus: Math.ceil(1 + (Number((player as any).level) || 1) / 4),
    saves: Object.fromEntries(Object.entries(player.abilityScores ?? {}).map(([ability, score]) => [ability, Math.floor((Number(score) - 10) / 2)])),
    // Conditions the character came into the fight with last through it
    conditions: ((player as any).conditions ?? [])
      .filter((name: string) => conditionList.some((c) => c.name === name))
      .map((name: string) => ({ name, rounds: LASTING })),
    speed: Number((player as any).speed) || 30,
    ...weapons,
  };
}

// The commands a seated member's screen sends (and the host's fight plays): those a player makes on their turn
const SEAT_COMMANDS = ["attack", "moveTo", "approach", "castPower", "standard", "grapple", "useFeature", "setEmpower", "setManeuver", "resolvePending", "reload", "spray", "brace", "draw", "stow", "interlock", "detonate", "setTrade", "setWeaponMode", "itemEffect", "nextTurn", "target"];
// On a seated member's screen (2026-12-28): the fight shown is the host's (showTable), and what the player does is sent to the host, not played here
// (the foes' steps are the host's too: aiStep does nothing here)
export function seatAt(send: ((name: string, args: unknown[]) => void) | null, member?: string) {
  seat = send;
  seatMember = send ? member ?? null : null;
  const store = useCombat.getState() as unknown as Record<string, unknown>;
  for (const name of [...SEAT_COMMANDS, "aiStep"]) {
    const field = name === "target" ? "setTarget" : name;
    const real = (own[name] ??= store[field] as (...a: unknown[]) => unknown);
    const relayed = name === "aiStep" ? () => undefined : (...args: unknown[]) => { if (name === "target") useCombat.setState({ targetId: args[0] as string }); seat?.(name, args); return name === "itemEffect" || name === "approach" ? true : undefined; };
    useCombat.setState({ [field]: send ? relayed : real } as Partial<CombatState>);
  }
}
let seat: ((name: string, args: unknown[]) => void) | null = null;
let seatMember: string | null = null;
// This screen's own character in the fight: the one with no member on the host's screen (and a fight of one), the seat's own on a seated member's
export const isMine = (c: Pick<Combatant, "isPlayer" | "member">) => !!c.isPlayer && (seatMember ? c.member === seatMember : !c.member);
const own: Record<string, (...a: unknown[]) => unknown> = {};
// The fight as the host's screen sent it, shown on a seat's screen (its actions stay this screen's: seatAt)
export const showTable = (state: unknown) => { if (state && typeof state === "object") useCombat.setState(state as Partial<CombatState>); };
// The fight as it stands, to send: everything but the actions
export const tableState = () => dataOf(useCombat.getState());

// ---------------------------------------------------------------------------------------------
// A fight between starships (shared/logic "Starship combat"): the store keeps the fight and what
// came into it (which world ship each is), and runs the engine's rules with the real dice.
// ---------------------------------------------------------------------------------------------

interface ShipFightState {
  fight: ShipFightData | null;
  // The party's ship in the campaign's list, and the world ship behind each of the enemy's
  partyShipId: string | null;
  foeRefs: Record<string, string>;
  // The area the fight is in
  areaId: string | null;
  targetId: string | null;
  // Whether the helm's crewmember or a gunner at the guns makes the attacks
  start: (party: { id: string; ref: string; sheet: ShipSheetData; crew: number; gunners?: number; hull?: number; shield?: number }, foes: { id: string; ref: string; sheet: ShipSheetData; hull?: number }[], areaId: string) => void;
  setTarget: (id: string) => void;
  move: (x: number, y: number) => void;
  turn: (steps: number) => void;
  // (`at`: the target of a friend's order in co-op, whose own pick it is)
  fire: (weapon: number, disable?: boolean, at?: string) => void;
  helm: (action: ShipHelmAction) => void;
  boost: (what: ShipBoost) => void;
  patch: () => void;
  regenerate: () => void;
  direct: () => void;
  interfere: (at?: string) => void;
  // A crew action of one of the ship's modifications, at the target
  special: (index: number, at?: string) => void;
  flee: () => void;
  endTurn: () => void;
  // One step of a computer-run ship's turn; false when it is the character's
  aiStep: () => boolean;
  leave: () => void;
  // In co-op: this screen shows the fight of the friend who flies the ship (their member id), and asks them for each crew action
  pilot: string | null;
}

export const useShipFight = create<ShipFightState>((set, get) => {
  const rng = Math.random;
  const update = (fn: (fight: ShipFightData) => ShipFightData) => set((s) => (s.fight ? { fight: fn(s.fight) } : s));
  const mine = (s: ShipFightState) => s.fight?.ships.find((x) => x.id === s.partyShipId);
  return {
    fight: null,
    pilot: null,
    partyShipId: null,
    foeRefs: {},
    areaId: null,
    targetId: null,
    start: (party, foes, areaId) => {
      const fight = startShipFight(
        [shipCombatant(party.id, "party", party.sheet, { x: 0, y: 0, facing: 0 }, party.crew, party.hull, party.gunners)].map((c) => ({ ...c, shield: Math.min(c.shield, party.shield ?? c.shield) })),
        foes.map((f) => shipCombatant(f.id, "foe", f.sheet, { x: 0, y: 0, facing: 0 }, f.sheet.weapons.length, f.hull)),
        rng,
      );
      set({ fight, partyShipId: party.id, foeRefs: { [party.id]: party.ref, ...Object.fromEntries(foes.map((f) => [f.id, f.ref])) }, areaId, targetId: foes[0]?.id ?? null });
    },
    setTarget: (id) => set({ targetId: id }),
    move: (x, y) => {
      const s = get();
      const me = mine(s);
      if (!me || s.fight!.ships[s.fight!.turn].id !== me.id) return;
      update((f) => shipMove(f, me.id, x, y));
    },
    turn: (steps) => {
      const me = mine(get());
      if (me) update((f) => shipTurn(f, me.id, steps));
    },
    fire: (weapon, disable, at) => {
      const s = get();
      const me = mine(s);
      const target = at ?? s.targetId ?? s.fight?.ships.find((x) => x.side === "foe" && !x.destroyed && !x.fled)?.id;
      if (!me || !target || !s.fight) return;
      // A gunner other than the helm fires without the helm's disadvantage when the crew has one to spare
      const out = shipFire(s.fight, me.id, weapon, target, rng, { disable, gunner: me.gunners > 0 });
      set({ fight: out.fight });
    },
    helm: (action) => {
      const me = mine(get());
      if (me) update((f) => shipHelm(f, me.id, action));
    },
    boost: (what) => {
      const me = mine(get());
      if (me) update((f) => shipBoost(f, me.id, what, rng));
    },
    patch: () => {
      const me = mine(get());
      if (me) update((f) => shipPatch(f, me.id, rng));
    },
    regenerate: () => {
      const me = mine(get());
      if (me) update((f) => shipRegenerate(f, me.id, rng));
    },
    direct: () => {
      const me = mine(get());
      if (me) update((f) => shipDirect(f, me.id, me.id));
    },
    special: (index, at) => {
      const s = get();
      const me = mine(s);
      const target = at ?? s.targetId ?? s.fight?.ships.find((x) => x.side === "foe" && !x.destroyed && !x.fled)?.id ?? "";
      if (me) update((f) => shipSpecial(f, me.id, index, target, rng));
    },
    interfere: (at) => {
      const s = get();
      const me = mine(s);
      const target = at ?? s.targetId;
      if (me && target) update((f) => shipInterfere(f, me.id, target, rng));
    },
    flee: () => {
      const me = mine(get());
      if (me) update((f) => shipFlee(f, me.id));
    },
    endTurn: () => update((f) => (f.outcome ? f : endShipTurn(f, rng))),
    aiStep: () => {
      const s = get();
      if (!s.fight || s.fight.outcome || s.pilot) return false;
      const current = s.fight.ships[s.fight.turn];
      if (!current || current.id === s.partyShipId) return false;
      if (current.destroyed || current.fled) {
        set({ fight: endShipTurn(s.fight, rng) });
        return true;
      }
      const out = shipAi(s.fight, current.id, rng);
      set({ fight: out.fight.outcome ? out.fight : endShipTurn(out.fight, rng) });
      return true;
    },
    leave: () => set({ fight: null, partyShipId: null, foeRefs: {}, areaId: null, targetId: null, pilot: null }),
  };
});
// The ship fight played by its crew in co-op (2026-12-28). The pilot's screen plays it: while it runs, whoever is by the ship is called every few
// seconds; each friend aboard is one more action (and a gunner), as a companion at a station is, and is sent the fight whenever it changes. A friend may
// have the ship do whatever is a crew action; flying it, jumping away and ending the turn are the pilot's.
const CREW_ORDERS = ["fire", "boost", "patch", "regenerate", "direct", "interfere", "special"] as const;
export function hostShipFight(title: string): () => void {
  const aboard = new Set<string>();
  const crewed = (by: number) => useShipFight.setState((s) => (s.fight ? {
    fight: { ...s.fight, ships: s.fight.ships.map((x) => (x.id === s.partyShipId ? { ...x, crew: x.crew + by, gunners: x.gunners + by, actionsMax: x.actionsMax + by, actions: Math.max(0, x.actions + by) } : x)) },
  } : s));
  const show = (to: string) => {
    const { fight, partyShipId, foeRefs, areaId } = useShipFight.getState();
    if (fight) roadBus.send?.({ t: "ship", to, table: { fight: { ...fight, log: fight.log.slice(-12) }, partyShipId, foeRefs, areaId } });
  };
  const call = () => {
    const s = useShipFight.getState();
    if (s.fight && !s.fight.outcome) roadBus.send?.({ t: "ship", invite: { kind: "turns", title, shipId: s.partyShipId, areaId: s.areaId } });
  };
  const crew = subscribeShip(() => {
    for (const id of Object.keys(shipBus.mates)) if (!aboard.has(id)) { aboard.add(id); crewed(1); show(id); }
    for (const id of [...aboard]) if (!shipBus.mates[id]) { aboard.delete(id); crewed(-1); }
  });
  const moved = useShipFight.subscribe((s, was) => { if (s.fight !== was.fight) aboard.forEach(show); });
  shipBus.onCmd = (name, args, from) => {
    const s = useShipFight.getState();
    if (!aboard.has(from) || !s.fight || s.fight.outcome || s.fight.ships[s.fight.turn]?.id !== s.partyShipId) return;
    if ((CREW_ORDERS as readonly string[]).includes(name)) (s[name as (typeof CREW_ORDERS)[number]] as (...a: unknown[]) => void)(...args);
  };
  call();
  const timer = setInterval(call, 3000);
  return () => {
    clearInterval(timer);
    crew();
    moved();
    shipBus.onCmd = null;
    roadBus.send?.({ t: "ship", call: "over" });
    shipBus.mates = {};
  };
}
// A friend's screen: the fight as the pilot's sends it, and what the friend has the ship do, asked of the pilot
export function joinShipFight(pilot: string): () => void {
  const own = useShipFight.getState();
  const ask = (name: string, ...args: unknown[]) => void roadBus.send?.({ t: "ship", to: pilot, cmd: name, args });
  const at = () => useShipFight.getState().targetId ?? useShipFight.getState().fight?.ships.find((x) => x.side === "foe" && !x.destroyed && !x.fled)?.id;
  const none = () => {};
  const take = () => {
    if (shipBus.table) useShipFight.setState((s) => ({ ...shipBus.table, pilot, targetId: s.targetId ?? null }));
  };
  useShipFight.setState({
    pilot, move: none, turn: none, helm: none, flee: none, endTurn: none,
    fire: (weapon, disable) => ask("fire", weapon, disable ?? false, at()), boost: (what) => ask("boost", what), patch: () => ask("patch"), regenerate: () => ask("regenerate"),
    direct: () => ask("direct"), interfere: () => ask("interfere", at()), special: (index) => ask("special", index, at()),
  });
  const off = subscribeShip(take);
  take();
  return () => {
    off();
    const { move, turn, helm, flee, endTurn, fire, boost, patch, regenerate, direct, interfere, special } = own;
    useShipFight.setState({ move, turn, helm, flee, endTurn, fire, boost, patch, regenerate, direct, interfere, special });
    useShipFight.getState().leave();
  };
}
