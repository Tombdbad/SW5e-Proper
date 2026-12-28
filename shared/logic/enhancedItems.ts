// Enhanced items in play (Wretched Hives, "Enhanced Items": attunement, consumables, cybernetics, prostheses), modifiable items, colour crystals, droid customisations,
// information gear and cybernetic augmentation (moved out of index.ts on 2026-12-09, the user's go-ahead to split the giant files a piece at a time). The code is as it
// was. index.ts re-exports this file, so everything that imports these names from "@shared/logic" is unchanged; this file imports index.ts for the gear facts and the
// hash, as dogfight.ts and racing.ts do.
import { NUMBER_WORDS, enhancedConsumableUse, hashOf, type GearUse } from "./index";
import { enhancedShipPart } from "./shipyard";

// ---------------------------------------------------------------------------------------------
// Enhanced items in play (Wretched Hives, "Enhanced Items": attunement, consumables, cybernetic
// augmentations; the Prosthetics of the Equipment chapter). What an item does is read from its
// text where the wording is regular; the rest is shown and not applied.
// ---------------------------------------------------------------------------------------------

export const ITEM_ABILITIES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"] as const;

export interface ItemEffects {
  // A bonus to the weapon's own attack and damage rolls (or to unarmed strikes, for handwraps)
  attack?: number;
  damage?: number;
  unarmed?: boolean;
  // A bonus to armor class, and "your AC becomes 13 + your Dexterity modifier" without armor
  ac?: number;
  acBase?: { base: number; ability: string };
  // A droid's "base AC becomes 19" (plating)
  acSet?: number;
  // "Your Strength score becomes 19" (no effect when it is higher already), "increases by 1, to a
  // maximum of 20" (`max`; a package raises the maximum as well)
  setScores?: Record<string, number>;
  raiseScores?: Record<string, { by: number; max: number }>;
  // Speed gained, in feet, and temporary hit points given (adrenals, barriers)
  speed?: number;
  tempHp?: number;
  // A machinist's catalyzer: bonuses to tech attack rolls, tech save DCs and damage and healing rolls with tech powers
  techAttack?: number;
  techDc?: number;
  techDamage?: number;
  // "Damage you take is reduced by N" while wielding an enhanced shield or wearing armor (at least 1 of it stays)
  absorb?: number;
  // Side effect: one other ability score falls by 1
  falls?: boolean;
  // Senses and the like, read from the text: darkvision in feet; advantage (1) or
  // disadvantage (-1) on Dexterity (Stealth) checks; attack rolls against the wearer at disadvantage (a decoy shadow, lost until the
  // wearer's next turn when they are hurt); damage from weapons reduced by the proficiency bonus; water to be had at will
  darkvision?: number;
  stealth?: number;
  decoy?: boolean;
  weaponGuard?: boolean;
  water?: boolean;
  // (2026-11-02, the item audit) A level of proficiency raised in a skill, a saving throw ("wisdom saving throws") or a tool, by steps or to a
  // tier (Wretched Hives' six: 1 trained, 2 proficient, 3 expertise, 4 mastery, 5 high mastery, 6 grand mastery; see PROFICIENCY_TIERS)
  proficiency?: Record<string, { by?: number; to?: number }>;
  // Bonuses (negative: penalties) to force and tech powers: melee and ranged power attacks, and save DCs by the ability saved with
  powers?: { force?: PowerBonus; tech?: PowerBonus };
  // A bonus to damage rolls with force powers (a Sith robe's "with weapons and force powers")
  forceDamage?: number;
  // Damage types resisted while it is worn ("resistant to all unenhanced damage": every type)
  resist?: string[];
  // A weapon modification: properties it takes away ("loses the two-handed property"), and those whose number it lowers a step
  // ("this weapon's dexterity number is reduced by one step": dexterity 15 to 13, and at 11 the property goes)
  drops?: string[];
  lowers?: string[];
  // (2026-11-03) "reduced by five steps": how many steps each number falls (one step when `lowers` alone names it)
  lowerSteps?: Record<string, number>;
  // What the item does in a real-time fight (2026-11-03; the user: the rest of the items "need their own rules written, visual effects, character
  // animations, and implementation", the shooter first): read from the text, see FightFacts
  fight?: FightFacts;
  // A class augment's one more option of a class option family (its singular, lower case: "berserker instinct", "discovery"), one more maneuver known and one
  // more superiority die
  classOption?: string;
  maneuvers?: number;
  superiority?: number;
}
// An item's part in the shooter (shared/logic/shooter.ts), read from its wording. Dice are kept as written; the fight takes them at their average.
export interface FightFacts {
  // More damage on each hit of the weapon it is in ("roll a d4 and add the result", "an additional 1d6 sonic damage": one type of the text's
  // list, the GM's choice taken by the item's name: house rule), or only the first hit on each foe ("the first time you hit a creature ... each
  // round", "a creature that has not yet acted")
  extra?: { dice: string; type?: string };
  opener?: { dice: string; type?: string };
  // Range gained in feet (normal/long), damage types whose resistance its shots ignore, a foe's saber turning its bolts less often, no long-range
  // penalty (a scope), a light in a cone of so many feet (bright: it shows the way and gives the bearer away)
  range?: [number, number];
  pierce?: string[];
  maser?: boolean;
  scope?: boolean;
  flashlight?: number;
  // A free reload ("reload this weapon once without using an action"): the shooter's reload is quicker
  quickReload?: boolean;
  // A weapon's strength number lowered so many steps (a recoil dampener): it kicks less
  recoil?: number;
  // A hit slows the foe hit by so many feet; dealing damage quickens the party by so many feet for a moment
  slowOnHit?: number;
  hasteOnHit?: number;
  // Once a rest: a hit goes on to another foe within so many feet, a hit sets off a cone of damage, a hit shoves the foe so far and down
  chain?: { feet: number; rest: "short" | "long" };
  burstOnHit?: { dice: string; type: string; cone: number; rest: "short" | "long" };
  shoveOnHit?: { feet: number; prone: boolean; rest: "short" | "long" };
  // A coat of poison it can give the blade itself (Venomous Oscillator), a poison applied at once (Chem Integrator)
  venom?: { dice: string; rest: "short" | "long" };
  quickPoison?: boolean;
  // A second weapon in it: a blade on a blaster (a bayonet, an axe), a blaster in a hilt; a hidden blaster to be revealed for one shot
  melee?: { dice: string; type: string };
  ranged?: { dice: string; type: string; range: [number, number]; reload: number };
  hiddenGun?: { dice: string; type: string; range: [number, number] };
  // Unarmed strikes: their dice and type, and a reach; a bonus to melee damage with Strength (an arm)
  unarmed?: { dice: string; type: string };
  reach?: boolean;
  meleeDamage?: number;
  // Defences: half damage from a burst, cone or breath (the save's "no damage ... half"), once to 1 hit point instead of 0, a critical hit
  // made a normal one, kinetic and energy damage cut while temporary hit points last (by half the proficiency bonus), hit points a level
  evade?: boolean;
  endure?: boolean;
  critImmune?: boolean;
  tempGuard?: boolean;
  hpPerLevel?: number;
  // Acts of its own on the belt: a shield overloaded (foes within 5 ft. shoved and knocked down, uses a rest), a shield projected round
  // companions (+AC), a harpoon or hook fired (range in feet, damage, cable), a stealth field (minutes of use), feet anchored (no push)
  overload?: { uses: number; rest: "short" | "long"; feet: number };
  amplify?: { uses: number; rest: "short" | "long" };
  harpoon?: { range: [number, number]; dice: string; cable: number };
  cloak?: { minutes: number };
  anchor?: { speed: number };
  // A power it casts (named in the text, read as the power is: client/src/lib/sw5e/realtimePowers.ts), how often, and how many stored levels
  casts?: { power: string; uses: number; rest: "short" | "long" | "never" }[];
  stores?: { kind: "force" | "tech"; levels: number; top: number };
  // Movement: flight in feet while it runs (minutes it lasts; falls when hurt), a long jump doubled, leaps of 10 ft. a charge, falls halved
  flight?: { feet: number; minutes: number; fragile?: boolean };
  jump?: number;
  leap?: { feet: number; perCharge: true };
  fallHalf?: boolean;
  // Senses: truesight in feet, a far eye (advantage on sight beyond 30 ft.: the zoom), an eye sent off on its legs, darkvision's harsh side
  truesight?: number;
  zoom?: boolean;
  remoteEye?: boolean;
  glare?: boolean;
  // Hidden from what looks for it: a droid that passes for a living being, a Force presence hidden, armour that folds into a case
  passes?: boolean;
  forceHidden?: boolean;
  disguised?: boolean;
  // Force and tech powers through it: damage per point spent (by a factor), temporary hit points per point on a heal, range gained (feet),
  // radius gained (feet), push or pull farther (feet), cold damage slows, a d12 kept for the next power after a save is failed
  pointDamage?: { kind: "force" | "tech"; per: number };
  healTemp?: number;
  powerRange?: number;
  powerRadius?: number;
  powerPush?: number;
  coldSlows?: boolean;
  powerDie?: boolean;
  // A tech subroutine (Wretched Hives): spend more points on a power for its effect, a number of times a rest equal to the proficiency bonus
  subroutine?: "distant" | "twinned" | "quickened" | "improved" | "heightened" | "extended" | "seeking" | "careful" | "lingering" | "pinpoint" | "refocused";
  // Points back on a kill or critical (the Intelligence modifier, once a rest)
  killPoints?: boolean;
  // Resistance to all damage for the first moments of a fight (a hood drawn), resistance to one type chosen by the GM (taken by the name)
  firstResist?: boolean;
  // A net or bolas: what it hits (Large or smaller) is held until it frees itself (the check's DC, the ability)
  snare?: { dc: number; ability: string };
  // An enhanced grenade launcher: damage dice more, and a bonus to each grenade's damage
  launcher?: { dice: number; bonus: number };
  // A hidden pocket sewn in (pounds, the Investigation DC to find it)
  pocket?: { lb: number; dc: number };
  // Faster on a dash (feet), a hood that lets its wearer hide in half cover, a lightweapon's critical that leaves the foe open, an edge's
  // doubled die on advantage, weapon dice more when the Force throws it, a force-imbued strike made lightning for a point, a tech shield's
  // bonus raised
  dash?: number;
  hood?: boolean;
  critFollow?: boolean;
  doubles?: number;
  levitate?: number;
  jolt?: { dice: string; type: string };
  guardBonus?: number;
  // A droid's built-in medical or repair kit (each use once a rest): hit points restored, and whether it stabilizes and cures
  kit?: { dice: string; droid: boolean; cures: boolean; rest: "short" | "long" };
  // A comm jammer built in (an implant's interceptor mode), a respirator mode's resistance to poison
  jammer?: boolean;
  respirator?: boolean;
}
export interface PowerBonus { melee?: number; ranged?: number; dc?: Record<string, number> }

// Wretched Hives, "Proficiency Tiers": trained adds half the proficiency bonus, proficient the bonus, expertise and above twice it; mastery and
// above always have advantage (high and grand mastery's rerolls of the dice are taken as advantage here: house simplification)
export const PROFICIENCY_TIERS = ["untrained", "trained", "proficient", "expertise", "mastery", "high mastery", "grand mastery"] as const;
export const tierBonus = (tier: number, proficiency: number) => (tier <= 0 ? 0 : tier === 1 ? Math.floor(proficiency / 2) : tier === 2 ? proficiency : 2 * proficiency);
export const tierAdvantage = (tier: number) => tier >= 4;
// A tier raised by what items give: "to" a tier, or "by" steps (from untrained the first step is to trained)
export function raisedTier(base: number, raises: { by?: number; to?: number }[]): number {
  let tier = base;
  for (const r of raises) {
    if (r.to !== undefined) tier = Math.max(tier, r.to);
    if (r.by) tier += r.by;
  }
  return Math.max(0, Math.min(6, tier));
}
const ALL_DAMAGE = ["acid", "cold", "energy", "fire", "ion", "kinetic", "lightning", "necrotic", "poison", "psychic", "sonic"];

// What a stimpac, an adrenal, a barrier or a collimator does for how long; `fight` ones last for
// the minute of a fight (ten rounds) and wait for the next one when taken outside it (house
// rule, like a substance's high)
export interface TimedEffect {
  kind: "stimpac" | "adrenal" | "barrier" | "collimator" | "catalyzer";
  minutes: number;
  effects: ItemEffects;
  // A collimator is applied to one kind of weapon
  weapon?: string;
}

export interface ItemFacts {
  name: string;
  type: string;
  subtype?: string;
  rarity: string;
  // Attunement slots it takes (0: none needed)
  attune: number;
  effects: ItemEffects;
  text: string;
  // Augmentations: replacement or enhancement, and the body parts replaced
  augment?: "enhancement" | "replacement";
  parts?: string[];
  timed?: TimedEffect;
  // A modification: the kind of item it goes in ("blaster", "armor", "augment"...) and the
  // properties it gives the item ("absorbing 2")
  modKind?: string;
  properties?: string[];
  // A chassis: the kind of item it upgrades, and the rarity it brings
  chassis?: string;
  // A droid customization: a part (replaces a physical part) or a protocol
  droid?: "part" | "protocol";
  // A consumable read as the plain item it is a grade of (enhancedConsumableUse), and an enhanced ship part's slot and bonus
  use?: GearUse;
  shipPart?: { slot: "armor" | "shield" | "weapon"; bonus: number };
  // A graded tool kit's raise of the tool the player picks (toolGradeOf)
  toolGrade?: { by?: number; to?: number };
}

export const ATTUNEMENT_LIMIT_NOTE = "A creature can be attuned to as many items as its proficiency bonus; standard, premium and prototype items take one, advanced, legendary and artifact two.";
export const attunementLimit = (level: number) => 2 + Math.floor(((Number(level) || 1) - 1) / 4);
export const attunementSlots = (requires: boolean, rarity: string) => (!requires ? 0 : /advanced|legendary|artifact/i.test(rarity) ? 2 : 1);

const plainText = (text: string) => text.replace(/[*_]/g, "").replace(/\s+/g, " ").trim();
const abilityOf = (word: string) => (ITEM_ABILITIES as readonly string[]).find((a) => a === word.toLowerCase());

// What a text gives: the bonuses of the weapon, armor class, ability scores, speed. Conditional
// lines ("when you do so", "instead of", "while ... attuned to this armor, X and Y") are left out.
export function parseItemEffects(source: string): ItemEffects {
  const effects: ItemEffects = {};
  const text = plainText(source);
  for (const sentence of text.split(/(?<=\.)\s+/)) {
    if (/\binstead of\b|\bwhen you do so\b|\blose the\b|\bfor each saving throw\b/i.test(sentence)) continue;
    // (a set's bonus, "while wearing and attuned to this cloak and Jensaarai Armor", needs the other piece: not read)
    if (/while wearing and attuned to this \w+ and /i.test(sentence)) continue;
    const dark = sentence.match(/you (?:have|gain) darkvision (?:to a range of|out to) (\d+) feet/i);
    if (dark) effects.darkvision = Math.max(effects.darkvision ?? 0, Number(dark[1]));
    const sneak = sentence.match(/(advantage|disadvantage) on Dexterity \(Stealth\) checks/i);
    if (sneak) effects.stealth = /^dis/i.test(sneak[1]) ? -1 : 1;
    if (/disadvantage on attack rolls against you/i.test(sentence)) effects.decoy = true;
    if (/damage that you take from (?:unenhanced )?weapons is reduced by an amount equal to your proficiency bonus/i.test(sentence)) effects.weaponGuard = true;
    if (/produce the chosen liquid/i.test(sentence) || /liquid from the table/i.test(sentence)) effects.water = true;
    // Proficiency raised a tier or more, in a named skill, saving throw or tool ("these tools" names none: the tool is the GM's, not read)
    const steps = sentence.match(/level of proficiency in ([A-Z][A-Za-z' ]+?) increases by (\w+) steps?/);
    if (steps && !/these/i.test(steps[1])) effects.proficiency = { ...(effects.proficiency ?? {}), [steps[1].toLowerCase()]: { by: NUMBER_WORDS[steps[2].toLowerCase()] ?? (Number(steps[2]) || 1) } };
    const tierTo = sentence.match(/You (?:have|gain) (expertise|mastery|high mastery|grand mastery) in ([A-Z][A-Za-z' ]+?)\./);
    if (tierTo && !/these/i.test(tierTo[2])) effects.proficiency = { ...(effects.proficiency ?? {}), [tierTo[2].toLowerCase()]: { to: PROFICIENCY_TIERS.indexOf(tierTo[1].toLowerCase() as never) } };
    // Force and tech powers: "+1 bonus to ranged force attacks and a -1 penalty to melee force attacks", "+2 bonus to the tech save DC of
    // powers that require a Strength or Constitution saving throw", a focus's "+1 bonus to the force attack rolls for force powers you cast"
    for (const m of sentence.matchAll(/([+-]\d+) (?:bonus|penalty) to (melee|ranged) (force|tech) attacks/gi)) {
      const kind = m[3].toLowerCase() as "force" | "tech";
      const p = { ...(effects.powers?.[kind] ?? {}) };
      p[m[2].toLowerCase() as "melee" | "ranged"] = (p[m[2].toLowerCase() as "melee" | "ranged"] ?? 0) + Number(m[1]);
      effects.powers = { ...(effects.powers ?? {}), [kind]: p };
    }
    for (const m of sentence.matchAll(/([+-]\d+) (?:bonus|penalty) to the (force|tech) save DC of powers that require an? (\w+) or (\w+) saving throw/gi)) {
      const kind = m[2].toLowerCase() as "force" | "tech";
      const p = { ...(effects.powers?.[kind] ?? {}), dc: { ...(effects.powers?.[kind]?.dc ?? {}) } };
      for (const a of [m[3], m[4]].map((x) => abilityOf(x)).filter(Boolean) as string[]) p.dc[a] = (p.dc[a] ?? 0) + Number(m[1]);
      effects.powers = { ...(effects.powers ?? {}), [kind]: p };
    }
    const focus = sentence.match(/\+(\d+) bonus to the (force|tech) attack rolls for (?:force|tech) powers you cast through this/i);
    if (focus) {
      const kind = focus[2].toLowerCase() as "force" | "tech";
      effects.powers = { ...(effects.powers ?? {}), [kind]: { ...(effects.powers?.[kind] ?? {}), melee: Number(focus[1]), ranged: Number(focus[1]) } };
    }
    const robe = sentence.match(/\+(\d+) bonus to damage rolls with weapons and force powers/i);
    if (robe) { effects.damage = Number(robe[1]); effects.forceDamage = Number(robe[1]); }
    // Resistance while worn: a type named, or all ("unenhanced": a foe's attacks are)
    if (/resist[ae]n(?:t|ce) to (?:all )?unenhanced damage/i.test(sentence)) effects.resist = ALL_DAMAGE;
    else for (const m of sentence.matchAll(/(?:have|has) resistance to (\w+) damage/gi)) if (ALL_DAMAGE.includes(m[1].toLowerCase())) effects.resist = Array.from(new Set([...(effects.resist ?? []), m[1].toLowerCase()]));
    // A weapon modification's lost or lowered properties
    for (const m of sentence.matchAll(/loses the ([a-z-]+) property/gi)) effects.drops = Array.from(new Set([...(effects.drops ?? []), m[1].toLowerCase()]));
    const lower = sentence.match(/(?:weapon|item|armor|armor or shield)'s (\w+) number is reduced by (\w+) steps?/i);
    if (lower) {
      effects.lowers = Array.from(new Set([...(effects.lowers ?? []), lower[1].toLowerCase()]));
      effects.lowerSteps = { ...(effects.lowerSteps ?? {}), [lower[1].toLowerCase()]: NUMBER_WORDS[lower[2].toLowerCase()] ?? (Number(lower[2]) || 1) };
    }
    const bonus = sentence.match(/\+(\d+) bonus to (attack and damage rolls|attack rolls and damage rolls|attack rolls|damage rolls)/i);
    if (bonus && !robe && !/force attack|tech attack|force powers|grenade|save DC|wrist launcher|dart/i.test(sentence) && effects.attack === undefined && effects.damage === undefined) {
      const n = Number(bonus[1]);
      if (/attack/i.test(bonus[2])) effects.attack = n;
      if (/damage/i.test(bonus[2])) effects.damage = n;
      if (/unarmed strikes/i.test(sentence)) effects.unarmed = true;
    }
    const ac = sentence.match(/\+(\d+) bonus to AC/i);
    if (ac && effects.ac === undefined) effects.ac = Number(ac[1]);
    const absorb = sentence.match(/damage you take is reduced by (\d+)/i);
    if (absorb && effects.absorb === undefined) effects.absorb = Number(absorb[1]);
    const plating = sentence.match(/base AC becomes (\d+)/i);
    if (plating) effects.acSet = Number(plating[1]);
    const quick = sentence.match(/(?:your|its) (?:movement )?speed increases by (\d+) feet/i);
    if (quick && effects.speed === undefined && !/\bwhile\b|\bwhen\b/i.test(sentence)) effects.speed = Number(quick[1]);
    const base = sentence.match(/AC (?:becomes|is) (\d+) \+ your (\w+) modifier/i);
    if (base && abilityOf(base[2]) && /aren't wearing armor|not wearing armor|don't have armor integrated/i.test(sentence)) effects.acBase = { base: Number(base[1]), ability: abilityOf(base[2])! };
    for (const m of sentence.matchAll(/(?:your|the target's) (\w+) score (?:becomes|is(?: treated as)?) (\d+)/gi)) {
      const a = abilityOf(m[1]);
      if (a) effects.setScores = { ...(effects.setScores ?? {}), [a]: Number(m[2]) };
    }
    const raise = sentence.match(/(?:your|the target's) (\w+) score increases by (\d+)(?:, to a maximum of (\d+)|, and (?:your|its) maximum for this score increases by (\d+))/i);
    if (raise && abilityOf(raise[1])) effects.raiseScores = { ...(effects.raiseScores ?? {}), [abilityOf(raise[1])!]: { by: Number(raise[2]), max: raise[3] ? Number(raise[3]) : 20 + Number(raise[4]) } };
    // (an augment's plain "Your Charisma score increases by 1.": to the usual maximum of 20; its side effect is `falls`)
    const plainRaise = !raise && sentence.match(/^Your (\w+) score increases by (\d+)\.$/i);
    if (plainRaise && abilityOf(plainRaise[1])) effects.raiseScores = { ...(effects.raiseScores ?? {}), [abilityOf(plainRaise[1])!]: { by: Number(plainRaise[2]), max: 20 } };
    if (/^One ability score other than \w+ \(chosen by the GM\) decreases by 1\./i.test(sentence)) effects.falls = true;
    // (2026-12-28) A class augment: "You learn an additional Berserker Instinct option", "You gain one Monastic Vow option", "You learn an additional discovery"
    // (one more of the class's option family: characterCalculation optionSlots); "You learn an additional maneuver, and you gain one additional superiority die"
    const option = sentence.match(/^You (?:learn an additional|gain one) ([A-Z][\w' ]+?) option\b/) ?? sentence.match(/^You learn an additional (discovery)\b/i);
    if (option) effects.classOption = option[1].toLowerCase();
    if (/^You learn an additional maneuver\b/i.test(sentence)) effects.maneuvers = (effects.maneuvers ?? 0) + 1;
    if (/\byou gain one additional superiority die\b/i.test(sentence)) effects.superiority = (effects.superiority ?? 0) + 1;
  }
  if (/Side Effect:\s*One ability score/i.test(text)) effects.falls = true;
  return effects;
}

// What an item does in the shooter (FightFacts), read from its wording (2026-11-03). `name` picks the GM's choices the text leaves open (one damage
// type of a list, a stored power): the same item always the same (house rule). Undefined when it has no part in a fight.
const REST_OF = (text: string): "short" | "long" => (/short or long rest/i.test(text) ? "short" : "long");
export function fightFactsOf(name: string, source: string): FightFacts | undefined {
  const D = "(\\d*d\\d+(?:\\s*\\+\\s*\\d+)?)";
  const text = plainText(source);
  const f: FightFacts = {};
  const pick = <T,>(list: T[]) => list[hashOf(name) % list.length];
  const types = (list: string) => list.split(/,\s*|\s+or\s+/).map((t) => t.trim().toLowerCase()).filter((t) => ALL_DAMAGE.includes(t) || t === "force");
  // Weapon damage: a die rolled and added, an additional die of one of several types, an extra die on the first hit
  const roll = text.match(/When you deal damage with this weapon, you can roll an? (d\d+) and add the result/i);
  if (roll) f.extra = { dice: `1${roll[1]}` };
  const extra = text.match(new RegExp(`When you deal damage with this weapon, you deal an additional ${D} ([a-z, ]+?) damage`, "i"));
  if (extra) {
    const list = types(extra[2]);
    f.extra = { dice: extra[1].replace(/\s+/g, ""), ...(list.length ? { type: list.length > 1 ? pick(list) : list[0] } : {}) };
  }
  const first = text.match(new RegExp(`(?:The first time you hit a creature|hit a creature that has not yet acted)[^.]*?(?:takes|deal) an additional ${D}(?: (\\w+))? damage`, "i"));
  if (first) f.opener = { dice: first[1].replace(/\s+/g, ""), ...(first[2] && ALL_DAMAGE.includes(first[2].toLowerCase()) ? { type: first[2].toLowerCase() } : {}) };
  const range = text.match(/(?:This weapon's|its) range increases by (\d+)\/(\d+)/i) ?? text.match(/If it already has the thrown property, the range increases by (\d+)\/(\d+)/i);
  if (range && !/thrown/i.test(range[0])) f.range = [Number(range[1]), Number(range[2])];
  const pierce = Array.from(text.matchAll(/ignores resistance to (\w+) damage/gi)).map((m) => m[1].toLowerCase());
  if (pierce.length) f.pierce = pierce;
  if (/reduce the damage of a shot from this weapon[^.]*disadvantage/i.test(text)) f.maser = true;
  if (/does not suffer disadvantage due to being made at long range/i.test(text)) f.scope = true;
  const light = text.match(/sheds bright light in a (\d+)-foot cone/i);
  if (light) f.flashlight = Number(light[1]);
  if (/reload this weapon once without using an action|if the powered weapon would be reloaded, it can be done without using an action/i.test(text)) f.quickReload = true;
  const recoil = text.match(/This weapon's strength number is reduced by (\w+) steps?/i);
  if (recoil) f.recoil = NUMBER_WORDS[recoil[1].toLowerCase()] ?? 1;
  const slow = text.match(/when you hit a creature with a ranged attack using this weapon, its speed is reduced by (\d+) feet/i);
  if (slow) f.slowOnHit = Number(slow[1]);
  const haste = text.match(/when you deal damage with this weapon, your walking speed increases by (\d+) feet/i);
  if (haste) f.hasteOnHit = Number(haste[1]);
  const chain = text.match(/repeat the attack against another creature (?:up to |within )(\d+) feet/i);
  if (chain) f.chain = { feet: Number(chain[1]), rest: REST_OF(text) };
  const burst = text.match(new RegExp(`When you hit with the weapon, you can create [^.]*?burst\\. Each creature in a (\\d+)-foot cone[^.]*?taking ${D} (\\w+) damage`, "i"));
  if (burst) f.burstOnHit = { cone: Number(burst[1]), dice: burst[2].replace(/\s+/g, ""), type: burst[3].toLowerCase(), rest: REST_OF(text) };
  const shove = text.match(/When you hit with the weapon, you can force the target[^.]*\. On a failed save, the creature is pushed back (\d+) feet( and knocked prone)?/i);
  if (shove) f.shoveOnHit = { feet: Number(shove[1]), prone: !!shove[2], rest: REST_OF(text) };
  const venom = text.match(new RegExp(`coat this weapon in a thin layer of poison[^]*?takes ${D} poison damage`, "i"));
  if (venom) f.venom = { dice: venom[1].replace(/\s+/g, ""), rest: REST_OF(text) };
  if (/apply poisons to this weapon as a bonus action/i.test(text)) f.quickPoison = true;
  // A second weapon: a blade (a bayonet, an axe) or a blaster in a hilt; a hidden blaster
  const blade = text.match(new RegExp(`(?:allowing you to )?make a melee weapon attack with it\\.[^.]*?deals ${D} (\\w+) damage`, "i"));
  if (blade) f.melee = { dice: blade[1].replace(/\s+/g, ""), type: blade[2].toLowerCase() };
  const hilt = text.match(new RegExp(`The blaster is a ranged weapon with the range (\\d+)\\/(\\d+) and reload (\\d+)[^.]*?deals ${D} (\\w+) damage`, "i"));
  if (hilt) f.ranged = { range: [Number(hilt[1]), Number(hilt[2])], reload: Number(hilt[3]), dice: hilt[4].replace(/\s+/g, ""), type: hilt[5].toLowerCase() };
  const hidden = text.match(new RegExp(`hidden blaster[^]*?It deals ${D} (\\w+) damage on a hit, has a range of (\\d+)\\/(\\d+)`, "i"));
  if (hidden) f.hiddenGun = { dice: hidden[1].replace(/\s+/g, ""), type: hidden[2].toLowerCase(), range: [Number(hidden[3]), Number(hidden[4])] };
  const fist = text.match(new RegExp(`(?:Your unarmed strikes with this arm deal|which is a vibroweapon with the reach property and deals) ${D} (\\w+) damage`, "i"));
  if (fist) f.unarmed = { dice: fist[1].replace(/\s+/g, ""), type: fist[2].toLowerCase() };
  if (/(?:Unarmed strikes with this hand have|which is a vibroweapon with) the reach property/i.test(text)) f.reach = true;
  const arm = text.match(/When you hit with a melee weapon attack using Strength with a weapon wielded by this arm, you gain a \+(\d+) bonus to the damage roll/i);
  if (arm) f.meleeDamage = Number(arm[1]);
  // Defences
  if (/saving throw to take only half damage, you instead take no damage if you succeed/i.test(text)) f.evade = true;
  if (/reduced to 0 hit points[^.]*?you can drop to 1 hit point instead/i.test(text)) f.endure = true;
  if (/any critical hit against you becomes a normal hit/i.test(text)) f.critImmune = true;
  if (/While you have temporary hit points, kinetic and energy damage you take is reduced/i.test(text)) f.tempGuard = true;
  const hp = text.match(/Your hit point maximum increases by an amount equal to (twice |three times )?your level/i);
  if (hp) f.hpPerLevel = hp[1] ? (/twice/i.test(hp[1]) ? 2 : 3) : 1;
  if (/you have resistance to all damage until the end of your first turn/i.test(text)) f.firstResist = true;
  // Acts of its own
  const over = text.match(/overload this shield\. Each [^.]*?within (\d+) feet of you[^.]*\. On a failed save, they are pushed back[^.]*\. You can use this feature (\w+)/i);
  if (over) f.overload = { feet: Number(over[1]), uses: NUMBER_WORDS[over[2].toLowerCase()] ?? (/twice/i.test(over[2]) ? 2 : 1), rest: REST_OF(text) };
  const amp = text.match(/amplify this shield[^.]*\. Each creature within \d+ feet of you gains a bonus to AC[^.]*\. You can use this feature (\w+)/i);
  if (amp) f.amplify = { uses: /twice/i.test(amp[1]) ? 2 : NUMBER_WORDS[amp[1].toLowerCase()] ?? 1, rest: REST_OF(text) };
  const harp = text.match(new RegExp(`(?:harpoon|grappl\\w*)[^.]*?make a ranged weapon attack with a range of (\\d+)\\/(\\d+)\\. On a hit, it deals ${D} kinetic damage[^]*?connected to the target by a (\\d+) foot cable`, "i"));
  if (harp) f.harpoon = { range: [Number(harp[1]), Number(harp[2])], dice: harp[3].replace(/\s+/g, ""), cable: Number(harp[4]) };
  const field = text.match(/turn on its stealth field to cause yourself to become invisible[^]*?maximum duration of (\d+) hours?/i);
  if (field) f.cloak = { minutes: Number(field[1]) * 60 };
  const anchor = text.match(/anchor or deanchor your feet[^.]*\. While anchored, your speed is (\d+)/i) ?? (/activate or deactivate (?:t)?heir mag-locks[^.]*\. While the mag locks are engaged, you move at half speed/i.test(text) ? ["", "15"] : null);
  if (anchor) f.anchor = { speed: Number(anchor[1]) };
  // Powers it casts: "cast the infiltrate tech power", "You know the detect enhancement and toxin scan tech powers. You can cast each power once
  // per day", "spend 1 or more charges to cast the voltaic shielding tech power", "gain the effect of the tactical advantage tech power"
  const casts: NonNullable<FightFacts["casts"]> = [];
  const uses = (/(\d+) charges/i.exec(text)?.[1]) ? Number(/(\d+) charges/i.exec(text)![1]) : /once per day|once per (?:long )?rest|must complete a (?:short or )?long rest before you can|regain the ability to do so when you finish a long rest|Once you've done so, you can't do so again until you complete a long rest/i.test(text) ? 1 : 0;
  const rest: "short" | "long" | "never" = uses ? REST_OF(text) : "never";
  for (const m of text.matchAll(/(?:cast|gain the effect of) the ([a-z' -]+?) (?:tech|force) power/gi)) casts.push({ power: m[1].trim().toLowerCase(), uses, rest });
  const known = text.match(/You (?:know|learn) the ([a-z' -]+?)(?: and ([a-z' -]+?))? tech powers?\. You can cast (?:each power|it) once/i);
  if (known) for (const p of [known[1], known[2]].filter(Boolean)) casts.push({ power: p.trim().toLowerCase(), uses: 1, rest: "long" });
  const castRelease = text.match(/cast ([a-z' -]+?) at (\d)(?:st|nd|rd|th) level without expending tech points/i);
  if (castRelease) casts.push({ power: castRelease[1].trim().toLowerCase(), uses: 1, rest: "long" });
  if (casts.length) f.casts = Array.from(new Map(casts.map((c) => [c.power, c])).values());
  const store = text.match(/This ring stores (force|tech) powers cast into it[^]*?can store up to (\d+) levels[^]*?When found, it contains (\d)d(\d+) - 1 levels/i);
  if (store) f.stores = { kind: store[1].toLowerCase() as "force" | "tech", levels: Math.max(1, Math.round((Number(store[4]) + 1) / 2) - 1), top: Number(store[2]) };
  // Movement
  const fly = text.match(/you have a (\d+)-foot flying speed|you have a flying speed of (\d+) feet/i);
  if (fly && !/pauldron|boots of bounding|action surge/i.test(text)) f.flight = { feet: Number(fly[1] ?? fly[2]), minutes: Number(text.match(/to a maximum of (\d+) minutes/i)?.[1] ?? text.match(/last(?:s)? for (\d+) minutes?/i)?.[1] ?? 10), ...(/whenever you take damage you must make a concentration check/i.test(text) ? { fragile: true } : {}) };
  if (/long jump, you can cover a number of feet up to twice your Strength score/i.test(text)) f.jump = 2;
  if (/expend 1 or more charges to engage the rocket boosters and leap/i.test(text)) f.leap = { feet: 10, perCharge: true };
  if (/reduce any falling damage you would take by half/i.test(text)) f.fallHalf = true;
  // Senses
  const truesight = text.match(/you have truesight to a range of (\d+) feet/i);
  if (truesight) f.truesight = Number(truesight[1]);
  if (/advantage on Wisdom \(Perception\) checks that rely on sight beyond \d+ feet/i.test(text)) f.zoom = true;
  if (/remove or replace this eye[^.]*\. While removed, the eye sprouts/i.test(text)) f.remoteEye = true;
  if (/While active and in bright light, you have disadvantage on attack rolls/i.test(text)) f.glare = true;
  // Hidden from those who look
  if (/scanners of \w+ rarity or lower automatically fail to determine that you are a droid/i.test(text)) f.passes = true;
  if (/you are hidden from detection through the Force/i.test(text)) f.forceHidden = true;
  if (/collapse into a case[^]*?indistinguishable from a normal case/i.test(text)) f.disguised = true;
  // Through a focus or wristpad
  const per = text.match(/(?:you deal additional damage equal to|increase the damage by) (?:(two and a half times|one and a half times|twice|half) )?(?:\(rounded down\) )?the number of (force|tech) points spent/i);
  if (per) f.pointDamage = { kind: per[2].toLowerCase() as "force" | "tech", per: ({ "two and a half times": 2.5, "one and a half times": 1.5, twice: 2, half: 0.5 } as Record<string, number>)[per[1]?.toLowerCase() ?? ""] ?? 1 };
  const temp = text.match(/restores hit points to a creature, the creature gains a number of temporary hit points equal to (twice )?the number of tech points spent/i);
  if (temp) f.healTemp = temp[1] ? 2 : 1;
  const reach = text.match(/you can increase the range of that force power by (\d+) feet/i);
  if (reach) f.powerRange = Number(reach[1]);
  const radius = text.match(/affects an area in a radius or a cube, you can increase the radius or length of the cube by (\d+) feet/i);
  if (radius) f.powerRadius = Number(radius[1]);
  const push = text.match(/pushes or pulls a creature, you can increase the distance pushed or pulled by (\d+) feet/i);
  if (push) f.powerPush = Number(push[1]);
  if (/deal cold damage to a creature with a tech power[^.]*slowed/i.test(text)) f.coldSlows = true;
  if (/fails its saving throw[^.]*you gain a d12 that you can roll and add to the damage or healing of a tech power/i.test(text)) f.powerDie = true;
  const sub = name.match(/^(Distant|Twinned|Quickened|Improved|Heightened|Extended|Seeking|Careful|Lingering|Pinpoint|Refocused) Subroutine$/i);
  if (sub && /Subroutine modification|tech points in this way/i.test(text)) f.subroutine = sub[1].toLowerCase() as FightFacts["subroutine"];
  if (/(?:critical hit or reduce a creature to 0 hit points)[^.]*regain a number of tech points equal to your Intelligence modifier/i.test(text)) f.killPoints = true;
  const snare = text.match(/creature hit by an? (?:net|bolas) is restrained until it is freed[^]*?make a DC (\d+) (\w+) check, freeing itself/i);
  if (snare) f.snare = { dc: Number(snare[1]), ability: snare[2].toLowerCase() };
  const launch = text.match(/(?:\+(\d+) bonus to the save DC and damage rolls of grenades fired|\+\d+ bonus to the save DC and deal (\w+) additional damage dic?e with grenades fired)/i);
  if (launch) f.launcher = { dice: launch[2] ? NUMBER_WORDS[launch[2].toLowerCase()] ?? 1 : 0, bonus: launch[1] ? Number(launch[1]) : 0 };
  const pocket = text.match(/(one|two|three|four|five|six|seven|eight) hidden pockets?, (?:which|each of which) can store up to (\d+) lbs?\. Finding (?:this hidden pocket|these hidden pockets) requires a DC (\d+) Investigation/i);
  if (pocket) f.pocket = { lb: (NUMBER_WORDS[pocket[1].toLowerCase()] ?? 1) * Number(pocket[2]), dc: Number(pocket[3]) };
  const dash = text.match(/Whenever you take the Dodge or Dash actions, your walking speed increases by (\d+) feet/i);
  if (dash) f.dash = Number(dash[1]);
  if (/with its hood up, you can try to hide when you are lightly obscured/i.test(text)) f.hood = true;
  if (/When you score a critical hit with this weapon, you have advantage on the next attack roll/i.test(text)) f.critFollow = true;
  const doubles = text.match(/When you have advantage on an attack roll[^.]*same result on both dice[^.]*?(one|two|three) additional weapon di/i);
  if (doubles) f.doubles = NUMBER_WORDS[doubles[1].toLowerCase()];
  const lev = text.match(/levitated by the Force to deal damage[^.]*additional damage equal to (one|two|three) of its weapon damage dice/i);
  if (lev) f.levitate = NUMBER_WORDS[lev[1].toLowerCase()];
  const jolt = text.match(new RegExp(`requires a melee weapon attack, you can spend 1 force point to change the weapon's damage type to (\\w+) and deal an additional ${D} \\w+ damage`, "i"));
  if (jolt) f.jolt = { type: jolt[1].toLowerCase(), dice: jolt[2].replace(/\s+/g, "") };
  if (/tech power with this wristpad that gives you a bonus to AC or saving throws, you can increase that bonus by \+1/i.test(text)) f.guardBonus = 1;
  const kit = text.match(new RegExp(`activate the (medical kit|repair tools)[^]*?restore ${D} hit points to an? (creature|droid)`, "i"));
  if (kit) f.kit = { dice: kit[2].replace(/\s+/g, ""), droid: /repair|droid/i.test(kit[1] + kit[3]), cures: /cure a target of one poison/i.test(text), rest: REST_OF(text) };
  if (/Interceptor Mode:[^.]*comm jammer/i.test(text)) f.jammer = true;
  if (/Respirator Mode:[^.]*resistance to poison damage/i.test(text)) f.respirator = true;
  return Object.keys(f).length ? f : undefined;
}
// "Resistance to one type of damage ... the DM chooses the type or determines it randomly from the options below": one of the table's, by the
// item's name (house rule: the same armour always resists the same)
export function chosenResistance(name: string, source: string): string | undefined {
  const text = plainText(source);
  if (!/resistance to one type of damage while you wear this/i.test(text)) return undefined;
  const list = ALL_DAMAGE.filter((t) => new RegExp(`\\| *\\d+ *\\| *${t}`, "i").test(text));
  return list.length ? list[hashOf(name) % list.length] : undefined;
}

// A stimpac, adrenal, barrier or collimator's effect, for how long
export function parseTimedEffect(name: string, consumableType: string | undefined, source: string): TimedEffect | undefined {
  const text = plainText(source);
  const length = text.match(/lasts? (?:for )?(\d+) (minute|hour)s?/i) ?? text.match(/for (\d+) (minute|hour)s?/i);
  const minutes = length ? Number(length[1]) * (/hour/i.test(length[2]) ? 60 : 1) : 1;
  const collimator = text.match(/apply this \w+ to one (\w+)(?: or \w+)? within 5 feet, granting it a \+(\d+) bonus to attack and damage rolls for 1 minute/i);
  if (collimator) return { kind: "collimator", minutes: 1, weapon: collimator[1].toLowerCase(), effects: { attack: Number(collimator[2]), damage: Number(collimator[2]) } };
  // A machinist's catalyzer: "+N bonus to its tech attack rolls, tech save DC, and damage and healing rolls with tech powers" (the first
  // grade only the damage and healing); a minute, so it waits for a fight like a collimator
  const catalyzer = /catalyzer/i.test(name) ? text.match(/\+(\d+) bonus to its ([^.]*?) with tech powers/i) : undefined;
  if (catalyzer) {
    const n = Number(catalyzer[1]);
    const effects: ItemEffects = { techDamage: n };
    if (/tech attack rolls/i.test(catalyzer[2])) effects.techAttack = n;
    if (/tech save DC/i.test(catalyzer[2])) effects.techDc = n;
    return { kind: "catalyzer", minutes: 1, effects };
  }
  if (consumableType === "Stimpacs") return { kind: "stimpac", minutes, effects: parseItemEffects(text) };
  if (consumableType === "Barriers") {
    const hp = Number((text.match(/barrier has (\d+) hit points/i) ?? [])[1]);
    const hours = Number((text.match(/lasts (\d+) hours?/i) ?? [])[1]) || 1;
    return hp ? { kind: "barrier", minutes: hours * 60, effects: { tempHp: hp } } : undefined;
  }
  if (consumableType === "Adrenals") {
    const effects: ItemEffects = {};
    const speed = text.match(/speed increases by (\d+) feet/i);
    if (speed) effects.speed = Number(speed[1]);
    const hp = text.match(/current and maximum hit points increase by (\d+)/i);
    if (hp) effects.tempHp = Number(hp[1]);
    return { kind: "adrenal", minutes, effects };
  }
  return undefined;
}

// Body parts an augmentation takes, from "This augmentation replaces an arm", "both legs", "your
// eyes and face". Two arms, two legs, two eyes, two ears; one face, torso and throat.
export function augmentationParts(text: string): string[] {
  const m = plainText(text).match(/replaces ([^.]*)\./i);
  if (!m) return [];
  const parts: string[] = [];
  const clause = m[1].toLowerCase();
  // An arm, a forearm and a hand are one limb (one place for a replacement); so are a leg and a foot
  const groups: [RegExp, string, RegExp][] = [
    [/\b(?:arms?|forearms?|hands?)\b/, "arm", /\b(?:both|arms|forearms|hands)\b/],
    [/\b(?:legs?|foot|feet)\b/, "leg", /\b(?:both|legs|feet)\b/],
    [/\beyes?\b/, "eye", /\b(?:both|eyes)\b/],
    [/\bears?\b/, "ear", /\b(?:both|ears)\b/],
    [/\bface\b/, "face", /$^/],
    [/\btorso\b/, "torso", /$^/],
    [/\bthroat\b/, "throat", /$^/],
  ];
  for (const [present, key, both] of groups) {
    if (present.test(clause)) for (let i = 0; i < (both.test(clause) ? 2 : 1); i++) parts.push(key);
  }
  return parts;
}

// The prosthetics of the Equipment chapter (house rule for their effects: none beyond replacing
// the part; the books give them no numbers)
export const PROSTHESES: Record<string, string[]> = {
  "arm prosthesis": ["arm"], "forearm prosthesis": ["arm"], "hand prosthesis": ["arm"],
  "leg prosthesis": ["leg"], "foot prosthesis": ["leg"], "eye prosthesis": ["eye"], "ear prosthesis": ["ear"],
  "facial prosthesis": ["face"], "throat prosthesis": ["throat"], "torso prosthesis": ["torso"],
};
export const BODY_PARTS: Record<string, number> = { arm: 2, leg: 2, eye: 2, ear: 2, face: 1, torso: 1, throat: 1 };

// What an enhanced item row amounts to in play; undefined for those with nothing to apply
export function itemFactsOf(row: { name: string; type: string; subtype?: string; searchableRarity: string; requiresAttunement?: boolean; text?: string; consumableType?: string; cyberneticAugmentationType?: string }, equipment?: { name: string; equipmentCategory: string }[]): ItemFacts | undefined {
  const text = row.text ?? "";
  const base = { name: row.name, type: row.type, subtype: row.subtype, rarity: row.searchableRarity, attune: attunementSlots(!!row.requiresAttunement, row.searchableRarity), text: plainText(text) };
  if (row.type === "Consumable") {
    const timed = parseTimedEffect(row.name, row.consumableType, text);
    if (timed) return { ...base, effects: {}, timed };
    // (2026-10-21) the rest are graded plain items: a grenade, a spice, a medpac, a round
    const use = equipment ? enhancedConsumableUse(row, equipment) : undefined;
    return use ? { ...base, effects: {}, use } : undefined;
  }
  const part = enhancedShipPart(row);
  if (part) return { ...base, effects: {}, shipPart: { slot: part.slot, bonus: part.bonus } };
  if (row.type === "ItemModification") {
    // (a clothing pattern's "gains the insulated 1 armor property" too)
    // (and a numbered one: "gains the barbed (1d4) property", "the smart (15, +2) property", "thrown (10/30)")
    const properties = Array.from(plainText(text).matchAll(/gains? (?:the )?([a-z\-]+(?: \d+| \([^)]*\))?) (?:armor )?property/gi)).map((m) => m[1].toLowerCase());
    // (clandestine stitching: a hidden pocket in the clothes it is sewn into, see hidingPlaces)
    return { ...base, text: base.text.slice(0, 320), effects: withFight(row.name, text, parseItemEffects(text)), modKind: String(row.subtype ?? "").toLowerCase(), properties };
  }
  if (/ Chassis \(/.test(row.name)) {
    const kind = chassisKind(row);
    return kind ? { ...base, text: base.text.slice(0, 200), effects: {}, chassis: kind } : undefined;
  }
  if (row.type === "DroidCustomization") {
    // (a vocoder is a translator built in: "The vocoder includes five languages ..." "all registered languages"; the pack's language picker, comms.ts)
    const vocoder = plainText(text).match(/vocoder includes (\w+|all registered) languages/i)?.[1];
    const languages = vocoder ? (/^all/i.test(vocoder) ? 999 : Number(vocoder) || NUMBER_WORDS[vocoder.toLowerCase()] || 5) : 0;
    return { ...base, effects: withFight(row.name, text, parseItemEffects(text)), droid: /protocol/i.test((row as any).droidCustomizationType ?? "") ? "protocol" : "part", ...(languages ? { use: { kind: "translate", languages } as GearUse } : {}) };
  }
  if (row.type === "CyberneticAugmentation") {
    return { ...base, effects: withFight(row.name, text, parseItemEffects(text)), augment: /replacement/i.test(row.cyberneticAugmentationType ?? row.subtype ?? "") ? "replacement" : "enhancement", parts: augmentationParts(text) };
  }
  if (["Weapon", "Armor", "Shield", "Focus", "AdventuringGear"].includes(row.type)) {
    // Graded plain gear (binders, a camtono, clandestine clothes, a jetpack, rocket boots, a restraining bolt, a smugglepack, a credit chip, a
    // datacron) is its plain item at the grade's numbers, and a blueprint can be learned
    const use = row.type === "AdventuringGear" && equipment ? enhancedConsumableUse(row, equipment) : undefined;
    return { ...base, effects: withFight(row.name, text, parseItemEffects(text)), ...(use ? { use } : {}), ...(toolGradeOf(text) ? { toolGrade: toolGradeOf(text) } : {}) };
  }
  return undefined;
}
// (2026-12-28) A graded tool kit, "Tool (Fine)": "Your level of proficiency in these tools increases by two steps", "You have grand mastery in these tools".
// The text does not say which tools: the player picks them (playState.toolPicks; characterCalculation activeEffects raises that tool's tier)
const STEP_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
export function toolGradeOf(text: string): { by?: number; to?: number } | undefined {
  const plain = plainText(text);
  const steps = plain.match(/Your level of proficiency in these tools increases by (\w+) steps?/i)?.[1];
  if (steps && STEP_WORDS[steps.toLowerCase()]) return { by: STEP_WORDS[steps.toLowerCase()] };
  if (/You have grand mastery in these tools/i.test(plain)) return { to: 6 };
  return undefined;
}
// What the pack says of an item the game finds no effect, use or slot in (2026-12-28): one about something the game has no use for says why; any other is
// one of the character's features while it is in use (characterCalculation itemFeatures: its charges counted, read by the feature readers, its outcome
// offered in a fight), and says so
export function itemNote(f: Pick<ItemFacts, "text" | "effects" | "use" | "timed" | "chassis" | "shipPart" | "toolGrade" | "properties">, companion = false): string | undefined {
  if (Object.keys(f.effects ?? {}).length || f.use || f.timed || f.chassis || f.shipPart || f.toolGrade || f.properties?.length) return undefined;
  const t = f.text ?? "";
  if (/tracker droid interface/i.test(t)) return "Works through the tracker droid interface power, whose bond the game does not play: no use here";
  if (/against structures|barriers/i.test(t)) return "The game's fights have no structures to break: no use here";
  if (/track your steps|footprints/i.test(t)) return "Nobody tracks the party by its steps in the game: no use here";
  if (/other than you attempts to activate/i.test(t)) return "No one in the game takes up the party's weapons: no use here";
  if (/Undersized special trait/i.test(t)) return "The game plays no Undersized trait for droids: no use here";
  // (fitted in a companion droid: the game plays a companion by its stat block, so the part's rule is shown here for the player to apply)
  if (companion) return "Fitted in a companion, whose fight is its stat block's: its rule is shown here for you to apply";
  return "Its rule is yours to apply: while it is in use it is among your features, its uses or charges counted, and in a fight what it does is offered for you to put on the targets you pick";
}
// An item's effects with its part in a fight (fightFactsOf), and the resistance the GM chooses for it (chosenResistance)
function withFight(name: string, text: string, effects: ItemEffects): ItemEffects {
  const fight = fightFactsOf(name, text);
  const chosen = chosenResistance(name, text);
  return { ...effects, ...(fight ? { fight } : {}), ...(chosen ? { resist: Array.from(new Set([...(effects.resist ?? []), chosen])) } : {}) };
}

// ---- Modifiable items (Wretched Hives, "Modifiable Items"; and its "Common Modifications" variant,
// which is the house setting here: every plain weapon, armor, shield, wristpad, focus generator
// and piece of clothing is a standard chassis with four modification slots)
export const RARITY_ORDER = ["standard", "premium", "prototype", "advanced", "legendary", "artifact"];
export const rarityRank = (rarity: string) => Math.max(0, RARITY_ORDER.indexOf(String(rarity).toLowerCase()));
// Base slots 4; augment slots by rarity (prototype and advanced 1, legendary and artifact 2)
export const MOD_BASE_SLOTS = 4;
export const augmentSlots = (rarity: string) => [0, 0, 1, 1, 2, 2][rarityRank(rarity)];
export const MOD_KINDS = ["blaster", "vibroweapon", "lightweapon", "armor", "clothing", "wristpad", "focus generator"] as const;

// Which kind of modification a plain item takes
export function modKindOf(item: { name: string; equipmentCategory?: string; weaponClassification?: string; armorClassification?: string }): string | undefined {
  const name = item.name.toLowerCase();
  const weapon = String(item.weaponClassification ?? "").toLowerCase();
  if (item.equipmentCategory === "Weapon") return /blaster/.test(weapon) ? "blaster" : /vibro/.test(weapon) ? "vibroweapon" : /light/.test(weapon) ? "lightweapon" : undefined;
  if (item.equipmentCategory === "Armor") return "armor";
  if (item.equipmentCategory === "Clothing") return "clothing";
  if (name === "wristpad") return "wristpad";
  if (name === "focus generator") return "focus generator";
  return undefined;
}
// What a chassis row upgrades
function chassisKind(row: { name: string; type: string; subtype?: string }): string | undefined {
  const sub = String(row.subtype ?? "").toLowerCase();
  if (/blaster/.test(row.name.toLowerCase())) return "blaster";
  if (/vibroweapon/.test(row.name.toLowerCase())) return "vibroweapon";
  if (/lightweapon/.test(row.name.toLowerCase())) return "lightweapon";
  if (row.type === "Armor" || row.type === "Shield") return "armor";
  if (row.type === "AdventuringGear") return "clothing";
  if (row.type === "Focus") return /tech/.test(sub) ? "wristpad" : "focus generator";
  return undefined;
}
// What a modification kind goes into: the kind of the item, with armor mods in shields too
export const modFits = (modKind: string, itemKind: string) => modKind === itemKind || (modKind === "augment");

// A plain item as modified: its rarity (standard unless a chassis was fitted) and what is in it
export interface Fitted {
  rarity: string;
  mods: string[];
  crystal?: string;
}

// ---- Color crystals (Forcecasting Color Crystal Modifier, Color Crystal): the check's DC reached
// gives the d100's modifier; the crystal is the color rolled or any below it
export const CRYSTAL_MODIFIER: [number, number][] = [[1, -15], [5, -10], [10, -5], [15, 0], [20, 5], [25, 10], [30, 20]];
export const CRYSTALS: [number, string][] = [
  [20, "Blue"], [40, "Red"], [60, "Green"], [70, "Yellow"], [80, "Purple"], [90, "Orange"], [93, "Viridian"], [96, "Cyan"], [97, "Bronze"], [98, "Silver"], [99, "White"], [Infinity, "Black"],
];
export const crystalModifier = (check: number) => CRYSTAL_MODIFIER.filter(([dc]) => check >= dc).map(([, m]) => m).pop() ?? -15;
export const crystalFor = (d100: number) => CRYSTALS.find(([top]) => d100 <= top)![1];
// The colors at or below one rolled, in the table's order
export const crystalsUpTo = (color: string) => CRYSTALS.map(([, c]) => c).slice(0, CRYSTALS.findIndex(([, c]) => c === color) + 1);

// ---- Droid customizations (Wretched Hives): a motor supports two, upgraded to six
export const DROID_MOTOR_COST: Record<number, number> = { 3: 2000, 4: 10000, 5: 50000, 6: 200000 };
export const DROID_BASE_SLOTS = 2;
export const droidPlan = (rarity: string, size = "medium", removing = false) => augmentPlan(rarity, size, removing);

// ---- Information gear (house rule): what reading a credit chip, datacard, datacron or holocron
// gives. A chip is credits; the others, a d100: lore of a place, a blueprint, or credits.
export function readOutcome(form: "chip" | "card" | "cron" | "holocron" | "blueprint", d100: number): "credits" | "lore" | "blueprint" {
  if (form === "chip") return "credits";
  if (form === "blueprint") return "blueprint";
  if (form === "holocron") return d100 <= 60 ? "lore" : "blueprint";
  return d100 <= 40 ? "lore" : d100 <= 75 ? "blueprint" : "credits";
}
// The rarity of a blueprint a level can find (the book's tiers: levels 1-4 standard and premium...)
export const blueprintRarity = (level: number, d100: number): string => {
  const top = level >= 17 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
  return RARITY_ORDER[Math.min(top, Math.floor((d100 / 100) * (top + 1)))];
};
// Credits in a chip or a card: 2d6 x 25 x the level's tier (1 to 4)
export const readCredits = (two6: number, level: number) => two6 * 25 * Math.max(1, Math.ceil(level / 5));

// Effects of what is active, added up (scores are applied by scoresWith)
export function sumEffects(list: ItemEffects[]): ItemEffects {
  const total: ItemEffects = {};
  for (const e of list) {
    if (e.ac) total.ac = (total.ac ?? 0) + e.ac;
    if (e.speed) total.speed = (total.speed ?? 0) + e.speed;
    if (e.tempHp) total.tempHp = Math.max(total.tempHp ?? 0, e.tempHp);
    if (e.absorb) total.absorb = (total.absorb ?? 0) + e.absorb;
    if (e.acBase && (!total.acBase || e.acBase.base > total.acBase.base)) total.acBase = e.acBase;
  }
  return total;
}

// Ability scores with items applied: set first (no effect when the score is higher already), then
// raised up to the cap, then a side effect lowers the ability chosen for it by 1
export function scoresWith(scores: Record<string, number>, list: ItemEffects[], falls: string[] = []): Record<string, number> {
  const out: Record<string, number> = { ...scores };
  for (const e of list) for (const [a, v] of Object.entries(e.setScores ?? {})) out[a] = Math.max(out[a] ?? 10, v);
  for (const e of list) for (const [a, r] of Object.entries(e.raiseScores ?? {})) out[a] = Math.min((out[a] ?? 10) + r.by, Math.max(out[a] ?? 10, r.max));
  for (const a of falls) if (a in out) out[a] = Math.max(1, out[a] - 1);
  return out;
}

// A short line saying what an item's effects are
export function describeEffects(e: ItemEffects): string {
  const parts: string[] = [];
  if (e.attack || e.damage) parts.push(`+${e.attack ?? 0}/+${e.damage ?? 0} attack/damage${e.unarmed ? " (unarmed)" : ""}`);
  if (e.ac) parts.push(`+${e.ac} AC`);
  if (e.acBase) parts.push(`AC ${e.acBase.base} + ${e.acBase.ability.slice(0, 3)} unarmored`);
  for (const [a, v] of Object.entries(e.setScores ?? {})) parts.push(`${a.slice(0, 3)} ${v}`);
  for (const [a, r] of Object.entries(e.raiseScores ?? {})) parts.push(`${a.slice(0, 3)} +${r.by} (max ${r.max})`);
  if (e.speed) parts.push(`+${e.speed} ft. speed`);
  if (e.tempHp) parts.push(`${e.tempHp} temporary hit points`);
  if (e.absorb) parts.push(`damage taken -${e.absorb} (at least 1)`);
  if (e.techDamage) parts.push(`tech powers +${e.techDamage} damage and healing${e.techAttack ? `, +${e.techAttack} attack` : ""}${e.techDc ? `, +${e.techDc} save DC` : ""}`);
  for (const [what, r] of Object.entries(e.proficiency ?? {})) parts.push(r.to !== undefined ? `${PROFICIENCY_TIERS[r.to]} in ${what}` : `${what} +${r.by} step${r.by === 1 ? "" : "s"} of proficiency`);
  const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  for (const kind of ["force", "tech"] as const) {
    const p = e.powers?.[kind];
    if (!p) continue;
    if (p.melee && p.melee === p.ranged) parts.push(`${signed(p.melee)} ${kind} power attacks`);
    else {
      if (p.melee) parts.push(`${signed(p.melee)} melee ${kind} attacks`);
      if (p.ranged) parts.push(`${signed(p.ranged)} ranged ${kind} attacks`);
    }
    for (const [ab, n] of Object.entries(p.dc ?? {})) parts.push(`${signed(n)} ${kind} save DC (${ab.slice(0, 3)})`);
  }
  if (e.forceDamage) parts.push(`+${e.forceDamage} force power damage`);
  if (e.resist?.length) parts.push(e.resist.length >= ALL_DAMAGE.length ? "resists all damage" : `resists ${e.resist.join(", ")}`);
  if (e.drops?.length) parts.push(`weapon loses ${e.drops.join(", ")}`);
  if (e.lowers?.length) parts.push(`weapon's ${e.lowers.join(", ")} a step lower`);
  if (e.falls) parts.push("side effect: another score -1");
  return parts.join(", ");
}

// ---- Cybernetic augmentation
// The check's DC by rarity (Installation/Removal DC by Rarity)
export const INSTALL_DC: Record<string, number> = { standard: 10, premium: 14, prototype: 18, advanced: 22, legendary: 26, artifact: 30 };
export const SIZE_TIME: Record<string, number> = { tiny: 0.25, small: 0.5, medium: 1, large: 2, huge: 5, gargantuan: 10 };
export const AUGMENT_HOURS = 8;
export const SURGEON_RATE = 100; // credits per hour with an NPC

// How many augmentations a creature supports (the proficiency bonus; prostheses do not count
// against it but do count towards the side effects)
export const augmentationLimit = attunementLimit;

export function augmentPlan(rarity: string, size = "medium", removing = false) {
  const hours = AUGMENT_HOURS * (SIZE_TIME[size.toLowerCase()] ?? 1) * (removing ? 0.5 : 1);
  return { hours, cost: hours * SURGEON_RATE, dc: INSTALL_DC[rarity.toLowerCase()] ?? 10 };
}

// The body's side effects by how many augmentations (prostheses too) it carries
export const AUGMENT_SIDE_EFFECTS: [number, string][] = [
  [2, "disadvantage on saving throws against effects that deal ion damage"],
  [4, "vulnerability to ion damage"],
  [6, "counts as a droid for powers that affect only droids or constructs"],
];
export const sideEffectsOf = (count: number) => AUGMENT_SIDE_EFFECTS.filter(([n]) => count >= n).map(([, text]) => text);

// Whether the parts an augmentation takes are free, given the parts taken already
export function partsFree(taken: string[], wants: string[]): boolean {
  const used: Record<string, number> = {};
  for (const p of taken) used[p] = (used[p] ?? 0) + 1;
  const need: Record<string, number> = {};
  for (const p of wants) need[p] = (need[p] ?? 0) + 1;
  return Object.entries(need).every(([p, n]) => (used[p] ?? 0) + n <= (BODY_PARTS[p] ?? 1));
}

