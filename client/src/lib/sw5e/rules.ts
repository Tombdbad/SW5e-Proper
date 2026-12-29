import lookups from "@shared/data/sw5e/lookups.json";
import advancement from "@shared/data/sw5e/characterAdvancement.json";
import { SW5EClass, getClassById, getPowerProgression } from './classes';
import { Species } from './species';
import { Skill } from './skills';
import { Background } from './backgrounds';
import { equipment } from './equipment';
import { conditions } from './conditions';

type Class = SW5EClass & Record<string, any>;

export type AbilityScores = {
  strength: number;
  dexterity: number;
  constitution: number;
  intelligence: number;
  wisdom: number;
  charisma: number;
};

export type Character = {
  id?: string;
  userId: string;
  name: string;
  speciesId: string;
  backgroundId: string;
  classes: CharacterClass[];
  abilityScores: AbilityScores;
  hitPoints: number;
  temporaryHitPoints: number;
  credits: number;
  level?: number;
  // Other properties...
};

export type CharacterClass = {
  classId: string;
  level: number;
  archetypeId?: string;
  hitDieResults?: number[];
};

// Ability score modifier calculation
export const getAbilityModifier = (score: number): number => {
  return Math.floor((score - 10) / 2);
};

// Calculate proficiency bonus based on character level
export const calculateProficiencyBonus = (level: number): number => {
  return Math.ceil(1 + (level / 4));
};

// Force or tech points: the class table's points plus the casting modifier. Force users add
// Wisdom or Charisma (their choice, so the better one); tech users add Intelligence.
export const calculatePowerPoints = (
  classId: string,
  level: number,
  abilityScores: AbilityScores
): number => {
  const progression = getPowerProgression(classId, level);
  if (progression.type === "None" || progression.points === 0) return 0;
  const modifier = progression.type === "Force"
    ? Math.max(getAbilityModifier(abilityScores.wisdom), getAbilityModifier(abilityScores.charisma))
    : getAbilityModifier(abilityScores.intelligence);
  return Math.max(0, progression.points + modifier);
};

// Powers a class knows at a level, from its class table
export const calculatePowersKnown = (classId: string, level: number): number => {
  return getPowerProgression(classId, level).powersKnown;
};

// Highest power level a class can cast at a level, from its class table
export const calculateMaxPowerLevel = (level: number, classId?: string): number => {
  return classId ? getPowerProgression(classId, level).maxPowerLevel : 0;
};

// Check if a character meets the prerequisites for a power
export const meetsPowerPrerequisites = (character: any, power: any): boolean => {
  if (!power.prerequisites) return true;

  return !power.prerequisites.some((prereq: string) => {
    if (prereq.startsWith('Level ')) {
      const requiredLevel = parseInt(prereq.split(' ')[1]);
      return character.level < requiredLevel;
    }
    // Add more prerequisite checks as needed
    return false;
  });
};

// Point buy system constants
export const MAX_POINT_BUY_POINTS = 27;
export const ABILITY_SCORE_COSTS: Record<string, number> = lookups.abilityScorePointCost;

// Aliases for getAbilityModifier for backward compatibility
export const calculateModifier = getAbilityModifier;
export const getAbilityModifiers = getAbilityModifier; // Add plural version for compatibility

  // Define MAX_POINT_BUY_POINTS for ability score point-buy system


// Calculate total character level from all classes
export const getCharacterLevel = (classes: CharacterClass[]): number => {
  return classes.reduce((total, characterClass) => total + characterClass.level, 0);
};

// Alias for getCharacterLevel
export const calculateCharacterLevel = getCharacterLevel;


// Calculate maximum hit points based on class, level, constitution, and species
  export const calculateHitPoints = (
    character: Character,
    characterClasses: { class: Class; level: number }[] | undefined,
    abilityScores: AbilityScores,
    species: Species,
    hitDiceResults?: number[][]
  ): number => {
    const constitutionModifier = getAbilityModifier(abilityScores.constitution);
    let totalHP = 0;

    // Process each class the character has levels in
    if (!characterClasses || characterClasses.length === 0) {
      // Default calculation if no classes are provided
      return Math.max(1, 8 + constitutionModifier); // Use default hit die of 8
    }

  if (!characterClasses || characterClasses.length === 0) {
    // Default calculation if no classes are provided
    return Math.max(1, 8 + constitutionModifier); // Use default hit die of 8
  }

  // Process each class the character has levels in
  characterClasses.forEach((classInfo, classIndex) => {
    const { class: charClass, level } = classInfo;

    // For first level in first class, maximum hit points are granted
    if (classIndex === 0) {
      totalHP += charClass.hitDie + constitutionModifier;

      // For remaining levels, either use provided hit dice results or average
      if (level > 1) {
        for (let i = 1; i < level; i++) {
          if (hitDiceResults && hitDiceResults[classIndex] && hitDiceResults[classIndex][i]) {
            totalHP += hitDiceResults[classIndex][i] + constitutionModifier;
          } else {
            // Use average hit points if no results provided
            totalHP += Math.floor(charClass.hitDie / 2) + 1 + constitutionModifier;
          }
        }
      }
    } else {
      // For multiclass levels, calculate HP for each level
      for (let i = 0; i < level; i++) {
        if (hitDiceResults && hitDiceResults[classIndex] && hitDiceResults[classIndex][i]) {
          totalHP += hitDiceResults[classIndex][i] + constitutionModifier;
        } else {
          // Use average hit points if no results provided
          totalHP += Math.floor(charClass.hitDie / 2) + 1 + constitutionModifier;
        }
      }
    }
  });

  return totalHP;
};

// Calculate skill modifier based on ability scores and proficiencies
export const calculateSkillModifier = (
  abilityScores: AbilityScores,
  skill: Skill,
  proficiencyBonus: number,
  isProficient: boolean,
  hasExpertise: boolean
): number => {
  const abilityModifier = getAbilityModifier(abilityScores[skill.ability as keyof AbilityScores]);

  if (hasExpertise) {
    return abilityModifier + (proficiencyBonus * 2);
  } else if (isProficient) {
    return abilityModifier + proficiencyBonus;
  }

  return abilityModifier;
};

// Calculate saving throw modifier
export const calculateSavingThrowModifier = (
  abilityScores: AbilityScores,
  ability: keyof AbilityScores,
  proficiencyBonus: number,
  isProficient: boolean
): number => {
  const abilityModifier = getAbilityModifier(abilityScores[ability]);

  if (isProficient) {
    return abilityModifier + proficiencyBonus;
  }

  return abilityModifier;
};

// Calculate initiative modifier
export const calculateInitiativeModifier = (
  abilityScores: AbilityScores,
  bonusInitiative: number = 0
): number => {
  return getAbilityModifier(abilityScores.dexterity) + bonusInitiative;
};

// Calculate carrying capacity based on strength and size
export const calculateCarryingCapacity = (
  abilityScores: AbilityScores,
  species: Species
): { normal: number; heavy: number; maximum: number } => {
  // Base carrying capacity is strength score × 15
  let baseCapacity = abilityScores.strength * 15;

  // Adjust for size
  const sizeMultipliers = {
    tiny: 0.5,
    small: 0.75,
    medium: 1,
    large: 2,
    huge: 4,
    gargantuan: 8
  };

  const sizeMultiplier = sizeMultipliers[species.size.toLowerCase() as keyof typeof sizeMultipliers] || 1;
  baseCapacity *= sizeMultiplier;

  return {
    normal: baseCapacity,
    heavy: baseCapacity * 2,
    maximum: baseCapacity * 3
  };
};

// Calculate passive perception
export const calculatePassivePerception = (
  abilityScores: AbilityScores,
  proficiencyBonus: number,
  isProficient: boolean,
  hasExpertise: boolean
): number => {
  const wisdomModifier = getAbilityModifier(abilityScores.wisdom);
  let bonus = 0;

  if (hasExpertise) {
    bonus = proficiencyBonus * 2;
  } else if (isProficient) {
    bonus = proficiencyBonus;
  }

  return 10 + wisdomModifier + bonus;
};

// Armor class from the armor and shield actually carried (names as in the equipment data).
// Armor entries read "11 + Dex modifier", "13 + Dex modifier (max 2)" or "17"; shields "+1".
export const calculateArmorClass = (
  abilityScores: AbilityScores,
  carried: string[] = [],
  armorBonus: number = 0
): number => {
  const dexModifier = getAbilityModifier(abilityScores.dexterity);
  const names = carried.map((n) => String(n).toLowerCase());
  const owned = equipment.filter((e) => e.category === "Armor" && names.includes(e.name.toLowerCase()));
  let best = 10 + dexModifier;
  for (const armor of owned.filter((e) => e.armorClassification !== "Shield")) {
    const base = Number((String(armor.armorClass).match(/^\d+/) ?? [0])[0]);
    const cap = String(armor.armorClass).match(/max (\d+)/);
    const dex = !/dex/i.test(String(armor.armorClass)) ? 0 : cap ? Math.min(Number(cap[1]), dexModifier) : dexModifier;
    best = Math.max(best, base + dex);
  }
  const shield = Math.max(0, ...owned.filter((e) => e.armorClassification === "Shield").map((e) => Number((String(e.armorClass).match(/\d+/) ?? [0])[0])));
  return best + shield + armorBonus;
};

// (Multiclassing prerequisites, proficiencies and casting: characterCalculation.ts, "Multiclassing")

// Enhancement: Character advancement tracking
export const calculateExperienceForLevel = (level: number): number => {
  const table = (advancement as any[]).map((row) => row.experiencePoints as number);
  return table[Math.min(table.length, Math.max(1, level)) - 1];
};

// Calculate experience needed for next level
export const experienceToNextLevel = (currentLevel: number): number => {
  if (currentLevel >= 20) return 0; // Already max level

  const currentLevelXP = calculateExperienceForLevel(currentLevel);
  const nextLevelXP = calculateExperienceForLevel(currentLevel + 1);

  return nextLevelXP - currentLevelXP;
};

// Validate weapon proficiencies
// The class's list reads "All blasters", "simple vibroweapons", "martial vibroweapons with the
// finesse property" or "martial blasters that lack the auto, special, strength, and two-handed
// properties"; a weapon is classed "SimpleBlaster", "MartialVibroweapon" and so on.
export const hasWeaponProficiency = (
  classId: string,
  weapon: { name?: string; weaponClassification?: string; properties?: string[] }
): boolean => weaponListCovers(getClassById(classId)?.weaponProficiencies ?? [], weapon);

// Whether a list of weapon proficiencies as the books print them covers a weapon: the class lists
// above, or what a class gives one who multiclasses into it ("all vibroweapons", "simple
// lightweapons"; a weapon named outright, "Techblades")
export const weaponListCovers = (
  proficiencies: string[],
  weapon: { name?: string; weaponClassification?: string; properties?: string[] }
): boolean => {
  const [, tier, kind] = (weapon.weaponClassification ?? "").match(/^(Simple|Martial|Exotic)(\w+)$/) ?? [];
  if (!tier) return false;
  const has = (weapon.properties ?? []).map((p) => p.toLowerCase().replace(/\s*(\(.*|\d.*)$/, ""));
  const list = proficiencies.join(", ").toLowerCase();
  const clauses = list.split(/,? ?(?=(?:all|simple|martial|exotic) \w+s\b)/).filter(Boolean);
  const name = String(weapon.name ?? "").toLowerCase();
  return clauses.some((clause) => {
    const [, which, kinds, how, named] = clause.match(/^(all|simple|martial|exotic) (\w+)s(?: (with the|that lack the) (.*) propert(?:y|ies))?/) ?? [];
    if (!which) return !!name && clause.split(/,\s*/).some((n) => n.trim() === name || n.trim() === `${name}s`);
    if (kinds !== kind.toLowerCase()) return false;
    // "All" covers simple and martial weapons; exotic ones are learned one by one
    if (which === "all" ? tier === "Exotic" : which !== tier.toLowerCase()) return false;
    const properties = (named ?? "").split(/,\s*|\s+and\s+/).map((p) => p.replace(/^and /, "").trim()).filter(Boolean);
    return how === "with the" ? properties.every((p) => has.includes(p)) : !properties.some((p) => has.includes(p));
  });
};

// Validate armor proficiencies
export const hasArmorProficiency = (
  character: Character,
  armorType: string,
  classes: Class[]
): boolean => {
  // Check if any class grants proficiency with this armor type
  for (const characterClass of classes) {
    if (characterClass.armorProficiencies?.includes(armorType)) {
      return true;
    }
  }

  return false;
};

// Get starting equipment based on class and background
export const getStartingEquipment = (
  characterClass: Class,
  background: Background
): string[] => {
  const equipment: string[] = [];

  // Add class starting equipment
  if (characterClass.startingEquipment) {
    equipment.push(...characterClass.startingEquipment);
  }

  // Add background equipment
  if (background.equipment) {
    equipment.push(...background.equipment);
  }

  return equipment;
};

// Starting wealth by class (Player's Handbook variant), e.g. "8d4 x 100 cr": the roll, or its average
export const calculateStartingCredits = (classId: string, rollResult?: number): number => {
  const wealth = (getClassById(classId)?.startingWealth ?? "").match(/(\d+)d(\d+)\s*x\s*(\d+)/);
  if (!wealth) return 0;
  const [dice, die, multiplier] = [Number(wealth[1]), Number(wealth[2]), Number(wealth[3])];
  return (rollResult ?? Math.floor((dice * (die + 1)) / 2)) * multiplier;
};

// ---------------------------------------------------------------------------------------------
// Casting. Powers are stored on the character as chosen in creation (name, level, description,
// and forceAlignment for force powers). What a power does is read from its description.
// ---------------------------------------------------------------------------------------------

export interface PowerEffect {
  // attack: the caster rolls to hit; save: the target saves against the caster's DC;
  // heal: the caster regains hit points; condition: a condition lands without a roll;
  // other: nothing the app can resolve by itself
  kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other";
  dice?: string;
  damageType?: string;
  // strike: a weapon attack made as part of the casting (powerStrike)
  strike?: PowerStrike;
  // A boon for the caster (kind "buff"): what it gives, the temporary hit points it brings ("5", "1d4 + 4"), and whether it
  // is a Dodge action taken in the casting
  buff?: BuffMods;
  temp?: string;
  dodge?: boolean;
  // A heal of a set amount ("regains 70 hit points", "4d8+15"): the casting modifier is not added to it
  flat?: boolean;
  save?: keyof AbilityScores;
  halfOnSave?: boolean;
  // An attack power that still does half its damage on a miss (Acid Dart)
  halfOnMiss?: boolean;
  // The condition the power puts on its target, for how many of the target's turns, and
  // whether the target saves again at the end of each of them
  conditions?: string[];
  conditionRounds?: number;
  repeatSave?: boolean;
  // Only a creature with no more hit points than this roll is affected
  hitPointPool?: string;
  // The condition ends when its bearer attacks or casts a power, or when its bearer is hurt
  endsOnAttack?: boolean;
  endsOnDamage?: boolean;
  // The condition is for the caster (or a willing creature), not for an enemy
  onSelf?: boolean;
  concentration?: boolean;
  // A save power's area (powerArea): every creature in it saves, not only the one picked out
  area?: PowerArea;
  // Damage that comes later (powerLater): at the end of the target's next turn, or at the end of each of its turns until it saves
  later?: PowerLater;
  summary: string;
}

// What a condition does in a fight, read from the condition's own text (conditions data)
export interface ConditionMechanics {
  // Cannot act on its turn
  incapacitated: boolean;
  // Cannot attack whoever put the condition on it
  cantAttackSource: boolean;
  // +1 advantage, -1 disadvantage, by the kind of attack
  ownAttacks: { melee: number; ranged: number };
  attacksAgainst: { melee: number; ranged: number };
  // A hit from within 5 feet is a critical hit
  meleeHitsCrit: boolean;
  autoFailSaves: string[];
  disadvantageSaves: string[];
  // Advantage on saving throws ("all", or the abilities), from a power's boon rather than a condition
  advantageSaves: string[];
  // What is left of its speed: 1 all of it, 0.5 half, 0 none
  speed: number;
}

// What a power gives the caster for as long as it lasts (a boon: a power with no roll to resolve, read from its text by powerBuff).
// It rides on the caster as a condition with these `mods`, so its length, concentration and ending are the conditions' own.
export interface BuffMods {
  // A bonus to armor class, and to every saving throw
  ac?: number;
  saves?: number;
  // Advantage on saving throws ("all" or the abilities), on the caster's attack rolls, and disadvantage on attacks against the caster
  advSaves?: string[];
  advAttacks?: boolean;
  disAgainst?: boolean;
  // Damage types taken at half ("all" for every one)
  resist?: string[];
  // Extra damage on each of the caster's weapon hits ("your weapon attacks deal an extra 1d4 force damage on a hit"); no type: the weapon's
  extra?: { dice: string; type?: string };
  // (2026-12-28) Damage back at whoever hits the caster ("Whenever a creature within 5 feet of you hits you with a melee attack, it takes 2d8 lightning
  // damage": Shocking Shield; "hits you with an attack": Shroud of Darkness), and a weapon the power gives ("you have a natural weapon which deals 1d10 sonic
  // damage": Sonic Fists; "It counts as a simple lightweapon ... It deals 2d6 psychic damage": Dark Shear), used for the caster's melee attacks while it lasts
  thorns?: { dice: string; type: string; melee: boolean; feet: number };
  weapon?: { name: string; dice: string; type: string; props: string[] };
}
// A power's range in feet, for both fights: "60 feet" is 60, "Touch" 5, "Self" 0, "Self (15-foot cone)" 15; anything else has no limit (undefined)
export const powerRangeFeet = (text = ""): number | undefined => {
  const feet = text.match(/(\d+)[- ]f(?:ee|oo)t/i);
  return feet ? Number(feet[1]) : /^touch/i.test(text) ? 5 : /^self/i.test(text) ? 0 : undefined;
};
// A mark a power puts on its target (2026-12-28: Hex, Target Lock): "you deal an extra 1d6 necrotic damage to the target whenever you hit it with an attack"
export interface PowerMark { dice: string; type?: string; weapon: boolean }
export function powerMark(text: string): PowerMark | undefined {
  const m = text.replace(/\s+/g, " ").match(/you deal an extra (\d+d\d+)(?: (\w+))? damage to the target whenever you hit it with an? (weapon )?attack/i);
  if (!m) return undefined;
  const type = m[2] && DAMAGE_KINDS.includes(m[2].toLowerCase()) ? m[2].toLowerCase() : undefined;
  return { dice: m[1], ...(type ? { type } : {}), weapon: !!m[3] };
}

// What a power, feature or trait the fight does not play by itself would put on its targets (2026-12-28), read from its text where the wording is regular,
// for the player to confirm or change and apply (useCombat offerOutcome, applyOutcome; outside a fight, GameBoard's described cast): the saving throw it
// names, the damage dice by type (half on a save when it says so), healing, temporary hit points, the conditions it names, how long it lasts. Nothing is
// guessed that the text does not say; what it leaves open (which effect of a choice, whom) is the player's.
export interface DescribedOutcome {
  save?: keyof AbilityScores;
  damage: { dice: string; type: string }[];
  half: boolean;
  heal?: string;
  temp?: string;
  conditions: string[];
  rounds: number;
}
export function describedOutcome(text: string, duration = ""): DescribedOutcome {
  const plain = text.split(/\*\*\*(?:Force Potency|Overcharge Tech|Tech Potency)/i)[0].replace(/[*_]/g, "").replace(/\s+/g, " ");
  const save = plain.match(new RegExp(`(${ABILITY_WORDS}) saving throw`))?.[1]?.toLowerCase() as keyof AbilityScores | undefined;
  const damage: { dice: string; type: string }[] = [];
  for (const m of plain.matchAll(/(\d+d\d+(?: ?\+ ?\d+)?) (\w+) damage/gi)) {
    const type = m[2].toLowerCase();
    if (DAMAGE_KINDS.includes(type) && !damage.some((d) => d.type === type)) damage.push({ dice: m[1].replace(/\s+/g, ""), type });
  }
  const heal = plain.match(/regains? (?:a number of )?hit points equal to (\d+d\d+)/i)?.[1] ?? plain.match(/regains? (\d+d\d+(?: ?\+ ?\d+)?) hit points/i)?.[1]?.replace(/\s+/g, "");
  const temp = plain.match(/(\d+d\d+(?: ?\+ ?\d+)?|\d+) temporary hit points/i)?.[1]?.replace(/\s+/g, "");
  const names = conditions.map((c) => c.name);
  const named = names.filter((n) => new RegExp(`\\b${n}\\b`, "i").test(plain) && n !== "Exhaustion");
  return { ...(save ? { save } : {}), damage, half: /half as much damage|half damage on a successful|takes half damage/i.test(plain), ...(heal ? { heal } : {}), ...(temp ? { temp } : {}), conditions: named, rounds: durationRounds(duration) ?? 1 };
}

// The boon's mechanics in the shape a condition has, so the fight reads both the same way
export function buffMechanics(mods: BuffMods): ConditionMechanics {
  return {
    incapacitated: false,
    cantAttackSource: false,
    ownAttacks: { melee: mods.advAttacks ? 1 : 0, ranged: mods.advAttacks ? 1 : 0 },
    attacksAgainst: { melee: mods.disAgainst ? -1 : 0, ranged: mods.disAgainst ? -1 : 0 },
    meleeHitsCrit: false,
    autoFailSaves: [],
    disadvantageSaves: [],
    advantageSaves: mods.advSaves ?? [],
    speed: 1,
  };
}

export function buffSummary(mods: BuffMods): string {
  return [
    mods.ac && `+${mods.ac} AC`,
    mods.saves && `+${mods.saves} to saving throws`,
    mods.advSaves?.length && `advantage on ${mods.advSaves.join(" and ")} saving throws`,
    mods.advAttacks && "advantage on attack rolls",
    mods.disAgainst && "attacks against you have disadvantage",
    mods.resist?.length && `resists ${mods.resist.join(", ")} damage`,
    mods.extra && `+${mods.extra.dice} ${mods.extra.type ?? ""} damage on weapon hits`.replace("  ", " "),
    mods.thorns && `${mods.thorns.dice} ${mods.thorns.type} back at whoever hits you${mods.thorns.melee ? " in melee" : ""}`,
    mods.weapon && `${mods.weapon.name}: a ${mods.weapon.dice} ${mods.weapon.type} weapon`,
  ].filter(Boolean).join("; ") || "no effect on the dice";
}

const ABILITY_WORDS = "Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma";
const mechanicsCache = new Map<string, ConditionMechanics>();

export function conditionMechanics(name: string, seen: string[] = []): ConditionMechanics {
  const key = name.toLowerCase();
  const cached = mechanicsCache.get(key);
  if (cached) return cached;
  const text = conditions.find((c) => c.name.toLowerCase() === key)?.description ?? "";
  const abilities = (pattern: RegExp) =>
    (text.match(pattern)?.[1].match(new RegExp(ABILITY_WORDS, "g")) ?? []).map((a) => a.toLowerCase());
  const m: ConditionMechanics = {
    incapacitated: /can't take actions/i.test(text),
    cantAttackSource: /can't attack the/i.test(text),
    ownAttacks: { melee: 0, ranged: 0 },
    attacksAgainst: { melee: 0, ranged: 0 },
    meleeHitsCrit: /hits the creature is a critical hit if the attacker is within 5 feet/i.test(text),
    autoFailSaves: abilities(/automatically fails ([\w ]+?) saving throws/i),
    disadvantageSaves: abilities(/disadvantage on ([\w ]+?) saving throws/i),
    advantageSaves: [],
    speed: /speed becomes 0|can't move/i.test(text) ? 0 : /speed is reduced by half/i.test(text) ? 0.5 : 1,
  };
  const sign = (word: string) => (/^dis/i.test(word) ? -1 : 1);
  // "the creature's attack rolls have disadvantage", "has disadvantage on ability checks and attack rolls"
  const own = text.match(/creature's attack rolls have (advantage|disadvantage)/i) ?? text.match(/has (advantage|disadvantage) on (?:ability checks and )?attack rolls/i);
  if (own) m.ownAttacks = { melee: sign(own[1]), ranged: sign(own[1]) };
  const ownMelee = text.match(/has (advantage|disadvantage) on melee attack rolls/i);
  if (ownMelee) m.ownAttacks.melee = sign(ownMelee[1]);
  const against = text.match(/attack rolls against the creature have (advantage|disadvantage)/i);
  if (against) m.attacksAgainst = { melee: sign(against[1]), ranged: sign(against[1]) };
  // "has advantage if the attacker is within 5 feet of the creature. Otherwise, the attack roll has disadvantage"
  const near = text.match(/attack roll against the creature has (advantage|disadvantage) if the attacker is within 5 feet[^.]*\.(?: Otherwise, the attack roll has (advantage|disadvantage))?/i);
  if (near) m.attacksAgainst = { melee: sign(near[1]), ranged: near[2] ? sign(near[2]) : 0 };
  // "is incapacitated (see the condition)": what that condition does applies too
  for (const other of conditions) {
    const otherKey = other.name.toLowerCase();
    if (otherKey === key || seen.includes(otherKey) || !new RegExp(`creature is ${otherKey} \\(see the condition\\)`, "i").test(text)) continue;
    const inner = conditionMechanics(other.name, [...seen, key]);
    m.incapacitated ||= inner.incapacitated;
  }
  mechanicsCache.set(key, m);
  return m;
}

// The plain-words line shown beside a condition in a fight
export function conditionSummary(name: string, boon?: BuffMods): string {
  if (boon) return buffSummary(boon);
  const m = conditionMechanics(name);
  const word = (n: number) => (n > 0 ? "advantage" : "disadvantage");
  const both = (v: { melee: number; ranged: number }, what: string) =>
    v.melee && v.melee === v.ranged ? [`${what} have ${word(v.melee)}`]
      : [v.melee && `${what} in melee have ${word(v.melee)}`, v.ranged && `${what} at range have ${word(v.ranged)}`].filter(Boolean) as string[];
  return [
    m.incapacitated && "cannot act",
    m.speed === 0 ? "cannot move" : m.speed < 1 && "half speed",
    m.cantAttackSource && "cannot attack whoever caused it",
    ...both(m.ownAttacks, "its attacks"),
    ...both(m.attacksAgainst, "attacks against it"),
    m.meleeHitsCrit && "melee hits are critical",
    m.autoFailSaves.length && `fails ${m.autoFailSaves.join(" and ")} saves`,
    m.disadvantageSaves.length && `disadvantage on ${m.disadvantageSaves.join(" and ")} saves`,
  ].filter(Boolean).join("; ") || "no effect on the dice";
}

// How many rounds a duration lasts ("1 minute", "up to 1 hour", "until the end of your next turn")
const durationRounds = (text: string): number | undefined => {
  const span = text.match(/(\d+) (round|minute|hour)/i);
  if (span) return Math.min(100, Number(span[1]) * ({ round: 1, minute: 10, hour: 600 } as Record<string, number>)[span[2].toLowerCase()]);
  if (/(end|start) of (?:your|its|their) next turn/i.test(text)) return 1;
  return undefined;
};

// The conditions a power puts on a creature: "is stunned", "or be charmed", "become frightened",
// "is also poisoned", "falls unconscious", and with them "While poisoned in this way, the target
// is paralyzed". Sentences that only mention a condition ("if the target is invisible", "can't be
// knocked prone", "any effect causing a target to be charmed") are not read as imposing it.
function powerCondition(power: { description?: string; duration?: string; concentration?: boolean }) {
  const text = (power.description ?? "").split(/\*\*\*/)[0];
  const names = conditions.map((c) => c.name.toLowerCase()).join("|");
  const proper = (word: string) => conditions.find((c) => c.name.toLowerCase() === word.toLowerCase())!.name;
  const pattern = new RegExp(`\\b(?:is|be|becomes?|falls?|knocks?|knocked)(?: a creature| it| the target)? (?:also |either |then )?(${names})\\b([^.]*)`, "i");
  for (const sentence of text.split(/(?<=\.)\s+/)) {
    const found = sentence.match(pattern);
    if (!found) continue;
    const before = sentence.slice(0, found.index);
    if (/\b(if|while|when|unless)\b/i.test(before) && !/\bfail/i.test(before)) continue;
    if (/(can't|cannot|can|caus\w+ [\w ]*?to|or|ignoring|already)(?: be)?\s*$/i.test(before) && !/(succeed|saving throw|save)[^,]* or\s*$/i.test(before)) continue;
    const all = [proper(found[1])];
    // A creature that can stand up again does so on its turn
    const shaken = /thereby ends the condition/i.test(conditions.find((c) => c.name === all[0])!.description) && !/unable to stand/i.test(text);
    const rounds = shaken ? 1 : durationRounds(found[2]) ?? durationRounds(power.duration ?? "") ?? 1;
    // What else the text ties to it
    const more = new RegExp(`(?:while ${found[1]} (?:in this way|by this power)[^.]*?\\bis|${found[1]}, becoming|${found[1]} and) (${names})\\b`, "i").exec(text);
    if (more && !all.includes(proper(more[1]))) all.push(proper(more[1]));
    const pool = text.match(/Roll (\d+d\d+)[;,] (?:the total is how many hit points|if the creature's remaining hit points)/i);
    return {
      conditions: all,
      conditionRounds: rounds,
      repeatSave: /(?:end|start) of each of (?:its|their|the target's|the creature's) turns[^.]*(?:saving throw|save)|repeat the saving throw/i.test(text),
      // "The power ends for an affected creature if it takes any damage", "until ... the sleeper takes damage"
      endsOnDamage: /\b(?:ends|until the power ends)[^.]*\btakes (?:any )?damage|takes damage[^.]*\b(?:awoken|power ends)/i.test(text),
      // "the invisibility ends if you attack or cast a power", "ends if the target attacks"
      endsOnAttack: /ends (?:early )?(?:on a target )?if (?:you|the target|it|the creature) attacks?\b/i.test(text),
      concentration: !!power.concentration,
      // "Roll 5d8": only a creature with no more hit points than the roll is affected
      hitPointPool: pool?.[1],
    };
  }
  return undefined;
}

// The boons a power gives its caster, read from its text: temporary hit points ("You gain 5 temporary hit points"), "a +2 bonus to AC",
// "advantage on all saving throws", "advantage on attack rolls", "creatures have disadvantage on attack rolls against you",
// "resistance to acid, cold ... damage", "you take the Dodge action". A power that offers a choice of effects, that works only if a
// target fails a save, or whose boon is bound to a condition ("against effects that cause ...", "against melee attacks") is left to the
// player. (HOUSE RULE: a boon meant for "a creature you touch" or "willing creatures" goes on the caster in the fight.)
const ABILITY_LIST = "Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma";
const DAMAGE_KINDS = ["acid", "cold", "energy", "fire", "force", "ion", "kinetic", "lightning", "necrotic", "poison", "psychic", "sonic"];

export function powerBuff(power: { description?: string; duration?: string }): { mods: BuffMods; temp?: string; dodge?: boolean; rounds: number } | undefined {
  const text = (power.description ?? "").split(/\*\*\*(?:Force Potency|Overcharge Tech|Tech Potency)/i)[0].replace(/\s+/g, " ");
  if (/\*\*\*|(?:one|any number) of the following|On a (?:failed|successful) save/i.test(text)) return undefined;
  const mods: BuffMods = {};
  const temp = text.match(/\bgains? (\d+d\d+(?: ?\+ ?\d+)?|\d+) temporary hit points/i)?.[1].replace(/\s+/g, "");
  const ac = text.match(/\+(\d+) (?:bonus )?to (?:your |its |their |the target's )?(?:AC|Armor Class)\b(?! against)( and saving throws)?/i);
  if (ac) {
    mods.ac = Number(ac[1]);
    if (ac[2]) mods.saves = Number(ac[1]);
  }
  const abilities = new RegExp(`advantage on (all|(?:${ABILITY_LIST})(?:,? (?:and |or )?(?:${ABILITY_LIST}))*) saving throws(?! against)`, "i").exec(text);
  if (abilities) mods.advSaves = abilities[1].toLowerCase() === "all" ? ["all"] : (abilities[1].toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => !["and", "or"].includes(w));
  if (/(?:you|it|the target|the creature) (?:have|has) advantage on attack rolls(?!,? (?:and |or )?(?:against|made))/i.test(text) && !/(?<!dis)advantage on attack rolls against/i.test(text)) mods.advAttacks = true;
  if (/advantage on attack rolls, ability checks, and saving throws/i.test(text)) mods.advSaves = ["all"];
  if (/(?:any creature|other creatures|creatures|attackers?) (?:has|have) disadvantage on attack rolls against (?:you|them|the target|it)\b/i.test(text)) mods.disAgainst = true;
  const resist: string[] = [];
  for (const m of text.matchAll(/resistance to ((?:[a-z]+,? (?:and |or )?)*[a-z]+) damage/gi)) {
    if (/^all\b/i.test(m[1])) resist.push("all");
    else resist.push(...(m[1].toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => DAMAGE_KINDS.includes(w)));
  }
  if (resist.length) mods.resist = Array.from(new Set(resist));
  // (a mark on one target, "to the target whenever you hit it", is not read: the boon has no target to keep)
  const rider = text.match(/(?:your weapon attacks|weapon attacks you make|any attack you make|attacks? you make) deals? an extra (\d+d\d+)(?: (\w+))? damage(?: on a hit| when you hit)?/i)
    ?? text.match(/deals an extra (\d+d\d+)() damage with weapon attacks/i)
    // (Flaming Shots: "When a target takes damage from the chosen weapon, the target takes an extra 1d6 fire damage")
    ?? text.match(/When a target takes damage from the chosen weapon, the target takes an extra (\d+d\d+) (\w+) damage/i);
  if (rider) mods.extra = { dice: rider[1], ...(rider[2] && DAMAGE_KINDS.includes(rider[2].toLowerCase()) ? { type: rider[2].toLowerCase() } : {}) };
  const back = text.match(/whenever a creature (?:within (\d+) feet of you )?hits you with an? (melee )?attack, it takes (\d+d\d+) (\w+) damage/i);
  if (back && DAMAGE_KINDS.includes(back[4].toLowerCase())) mods.thorns = { dice: back[3], type: back[4].toLowerCase(), melee: !!back[2], feet: Number(back[1] ?? 1000) };
  const natural = text.match(/you have a natural weapon which deals (\d+d\d+) (\w+) damage on a hit/i)
    ?? text.match(/It counts as a (?:simple|martial) \w+ with which you are proficient\. It deals (\d+d\d+) (\w+) damage(?:, and has the ([^.(]+?) propert)?/i);
  if (natural && DAMAGE_KINDS.includes(natural[2].toLowerCase())) {
    const props = (natural[3] ?? "").split(/,\s*(?:and\s+)?|\s+and\s+/).map((p) => p.trim()).filter(Boolean);
    mods.weapon = { name: (power as { name?: string }).name ?? "Power weapon", dice: natural[1], type: natural[2].toLowerCase(), props };
  }
  const dodge = /you take the Dodge action/i.test(text);
  if (!temp && !dodge && !Object.keys(mods).length) return undefined;
  return { mods, temp, dodge: dodge || undefined, rounds: durationRounds(power.duration ?? "") ?? 1 };
}

// A heal of a fixed amount, in the sentence that casts it ("The target regains 4d8+15 hit points", "causing it to regain 70 hit points",
// "regains all its hit points"); what a power lets its caster do later ("you can use a bonus action to cause ... to regain", "at the start of
// each of its turns") is not the cast. 9999 stands for all of them.
function fixedHeal(text: string): string | undefined {
  for (const sentence of text.replace(/\*\*\*/g, "").split(/(?<=\.)\s+/)) {
    if (/\b(?:can use|bonus action|reaction|at the start|each (?:of its )?turns?|whenever|if the|if you|when you)\b/i.test(sentence)) continue;
    if (/\bregains? all (?:its|their|the) hit points/i.test(sentence)) return "9999";
    const set = sentence.match(/\bregains? (\d+d\d+(?: ?\+ ?\d+)?|\d{2,}) hit points/i);
    if (set) return set[1].replace(/\s+/g, "");
  }
  return undefined;
}

// Points a power costs: its level + 1; at-will powers (level 0) are free
export const powerCost = (power: { level: number }): number => (power.level > 0 ? power.level + 1 : 0);

// A power read as a boon for its caster (see powerBuff), as the effect the fight plays
function boonOf(power: { level: number; description?: string; duration?: string; concentration?: boolean }): PowerEffect | undefined {
  const boon = powerBuff(power);
  if (!boon) return undefined;
  const lastsFor = boon.rounds >= 100 ? "the fight" : boon.rounds === 1 ? "1 turn" : `${boon.rounds} turns`;
  const summary = [boon.temp && `${boon.temp.replace("+", " + ")} temporary hit points`, boon.dodge && "Dodge action", Object.keys(boon.mods).length && buffSummary(boon.mods)].filter(Boolean).join("; ");
  return { kind: "buff", buff: boon.mods, temp: boon.temp, dodge: boon.dodge, conditionRounds: boon.rounds, concentration: !!power.concentration, onSelf: true, summary: `${summary} for ${lastsFor}` };
}

// A power's area, read from its text and its range (2026-12-24): where it is centred (`at`: on the one picked out, or on the caster) and its shape and size in
// feet. "a 20-foot-radius sphere centered on a point", "a 15-foot cone", "a line 100 feet long and 5 feet wide", "a 15-foot cube", "the target and each
// creature within 5 feet of it", "each creature (you choose) within 15 feet of you", "each creature within range, other than you" with a "Self (10-foot
// radius)" range. `choose`: the caster picks who is caught (taken as its foes); otherwise every creature in it, friends too, as the text says.
export interface PowerArea { at: "target" | "self"; shape: "radius" | "cone" | "line" | "cube"; feet: number; width?: number; choose?: boolean }
export function powerArea(text: string, range = ""): PowerArea | undefined {
  const self = /^self\b/i.test(range.trim());
  const choose = /creatures? (?:you choose|of your choice)|hostile creatures?/i.test(text);
  let m: RegExpMatchArray | null;
  if ((m = `${text} ${range}`.match(/(\d+)-foot[- ]radius(?: (?:sphere|cylinder))?/i))) return { at: self || /(?:centered|centred) on you/i.test(text) ? "self" : "target", shape: "radius", feet: Number(m[1]), ...(choose ? { choose } : {}) };
  if ((m = `${text} ${range}`.match(/(\d+)-foot cone/i))) return { at: "self", shape: "cone", feet: Number(m[1]), ...(choose ? { choose } : {}) };
  if ((m = text.match(/line (\d+) feet long and (\d+) feet wide/i)) || (m = `${text} ${range}`.match(/(\d+)-foot[- ]long,? (\d+)-foot[- ]wide line/i))) return { at: "self", shape: "line", feet: Number(m[1]), width: Number(m[2]) };
  if ((m = `${text} ${range}`.match(/(\d+)-foot cube/i))) return { at: self ? "self" : "target", shape: "cube", feet: Number(m[1]), ...(choose ? { choose } : {}) };
  if ((m = text.match(/each creature within (\d+) feet of (?:it|the target|the point|that point|the sphere)/i))) return { at: "target", shape: "radius", feet: Number(m[1]) };
  if ((m = text.match(/(?:each|every|all) creatures?(?: you choose| of your choice)? within (\d+) feet(?: of you)?/i))) return { at: "self", shape: "radius", feet: Number(m[1]), ...(choose ? { choose } : {}) };
  if (/each creature within range, other than you/i.test(text) && (m = range.match(/(\d+)-foot/))) return { at: "self", shape: "radius", feet: Number(m[1]) };
  return undefined;
}
// A weapon-strike power (2026-12-28, T-016's first family: Rime, Sonic and Ionic Strike and their kin): "As part of the action used to cast this power, you must
// make a melee (ranged) weapon attack ... otherwise the power fails. On a hit, the target suffers the attack's normal effects, and ...". The attack is the
// character's own weapon's; "At 5th level, the melee attack deals an extra 1d8 cold damage", a die more at 11th and 17th. The riders whose wording is regular:
// still (Rime Strike: it takes damage at the start of the caster's next turn unless it moved 5 feet), moves (Force Technique, Sonic Shot: damage when it
// moves of its own accord before then), reacts (Ionic Strike: damage when it takes a reaction), hum (Sonic Strike, Sonic Charge: a hostile creature ending its
// turn within 5 feet of the caster takes damage), leap (Lightning Charge: the casting modifier in damage to another creature within 5 feet of the target),
// hidden (Venomous Strike: more damage when the caster was hidden from it). A rider's dice grow with the steps as the extra's do; the rest of a text is
// described (the player decides).
export type StrikeRider = { kind: "still" | "moves" | "reacts" | "hum" | "hidden"; dice?: string; type: string } | { kind: "leap"; type: string };
// Also (2026-12-28) "As a part of the action ..." (Storming Shot), "you can move up to your speed and make one melee weapon attack. On a hit, the attack deals an
// extra 1d10 damage of the weapon's type" (Saber Strike: `type` "" is the weapon's own), and a condition the hit gives: "becomes shocked until the end of your
// next turn" (Storming Shot), "must succeed on a Strength saving throw or be knocked prone" (Saber Strike)
export interface PowerStrike { attack: "melee" | "ranged"; extra?: { dice: string; type: string }; rider?: StrikeRider; condition?: { name: string; save?: string } }
export function powerStrike(text: string, steps = 1): PowerStrike | undefined {
  const m = text.match(/As (?:a )?part of the action used to cast (?:this|the) power, you (?:must|can move up to your speed and) make (?:a|one) (melee|ranged) weapon attack/i);
  if (!m) return undefined;
  const die = (n: string, d: string, k: number) => `${Number(n) * k}d${d}`;
  const ex = text.match(/At 5th level,? the (?:melee|ranged) attack deals an extra (\d+)d(\d+) (\w+) damage/i);
  const own = text.match(/On a hit, the attack deals an extra (\d+)d(\d+) damage of the weapon's type/i);
  const extra = ex && steps > 1 ? { dice: die(ex[1], ex[2], steps - 1), type: ex[3].toLowerCase() } : own ? { dice: die(own[1], own[2], 1), type: "" } : undefined;
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  const becomes = text.match(/On a hit, the target suffers the attack's normal effects and becomes (shocked|blinded|deafened|frightened|poisoned|prone|stunned) until the end of your next turn/i);
  const saved = text.match(/if you hit with the attack, the target must succeed on an? (\w+) saving throw or be (?:knocked )?(prone|blinded|deafened|frightened|poisoned|shocked|stunned)/i);
  const condition = becomes ? { name: cap(becomes[1]) } : saved ? { name: cap(saved[2]), save: saved[1].toLowerCase() } : undefined;
  const pick = (re: RegExp, kind: "still" | "moves" | "reacts" | "hum" | "hidden"): StrikeRider | undefined => {
    const r = text.match(re);
    if (!r) return undefined;
    return r[1] && r[2] ? { kind, dice: die(r[1], r[2], steps), type: r[3].toLowerCase() } : { kind, type: (r[5] || r[3] || "").toLowerCase() };
  };
  const rider =
    pick(/if the target doesn't move at least 5 feet before the start of your next turn, it immediately takes (\d+)d(\d+) (\w+) damage/i, "still") ??
    pick(/If the target willingly moves before then, it immediately takes (?:(\d+)d(\d+) (\w+) damage|()(\w+) damage equal to your)/i, "moves") ??
    pick(/If the target willingly takes a reaction before the start of your next turn, it immediately takes (\d+)d(\d+) (\w+) damage/i, "reacts") ??
    pick(/If a hostile creature ends its turn within 5 feet of you(?: before the start of your next turn)?, it takes (\d+)d(\d+) (\w+) damage/i, "hum") ??
    pick(/if you were hidden from it, it takes an additional (\d+)d(\d+) (\w+) damage/i, "hidden");
  const leap = text.match(/leaps from the target to a different creature[^.]*within 5 feet of it\. The second creature takes (\w+) damage equal to your/i);
  return { attack: m[1].toLowerCase() as "melee" | "ranged", ...(extra ? { extra } : {}), ...(rider ? { rider } : leap ? { rider: { kind: "leap", type: leap[1].toLowerCase() } } : {}), ...(condition ? { condition } : {}) };
}
const strikeWords = (s: PowerStrike) => `a ${s.attack} weapon attack${s.extra ? ` (+${s.extra.dice}${s.extra.type ? ` ${s.extra.type}` : ""})` : ""}${s.condition ? `, ${s.condition.save ? `${s.condition.save.slice(0, 3).toUpperCase()} save or ` : ""}${s.condition.name.toLowerCase()}` : ""}${s.rider ? `, ${s.rider.kind === "leap" ? `${s.rider.type} leaps to another creature` : `${"dice" in s.rider && s.rider.dice ? `${s.rider.dice} ` : ""}${s.rider.type} when it ${({ still: "stays put", moves: "moves", reacts: "reacts", hum: "ends its turn beside you", hidden: "did not see you" } as const)[s.rider.kind]}`}` : ""}`;

// Damage a power does later, read from its text (2026-12-24): "and 2d4 acid damage at the end of its next turn" (Acid Dart, Corrosive Sphere: once, on a hit or
// a failed save), "At the end of each of the target's turns ... must succeed on a Wisdom saving throw or take 4d10 psychic damage. On a successful save, the
// power ends" (Hysteria: each turn, the save ending it and what it put on the target). Grows with the at-will steps as the first damage does.
export interface PowerLater { dice: string; type?: string; repeat?: boolean; save?: keyof AbilityScores }
export function powerLater(text: string, steps = 1): PowerLater | undefined {
  const grow = (d: string) => d.replace(/^(\d+)/, (n) => String(Number(n) * steps));
  const once = text.match(/(\d+d\d+) (\w+) damage at the end of its next turn/i);
  if (once) return { dice: grow(once[1]), type: once[2].toLowerCase() };
  const each = text.match(new RegExp(`At the end of each of the target's turns[^.]*?(${ABILITY_WORDS}) saving throw or take (\\d+d\\d+) (\\w+) damage`, "i"));
  if (each) return { dice: grow(each[2]), type: each[3].toLowerCase(), repeat: true, save: each[1].toLowerCase() as keyof AbilityScores };
  return undefined;
}
export const areaWords = (a: PowerArea) => `${a.shape === "radius" ? `${a.feet}-foot radius` : a.shape === "line" ? `${a.feet}-foot line` : `${a.feet}-foot ${a.shape}`}${a.at === "self" ? " from the caster" : ""}`;

export function powerEffect(power: { level: number; description?: string; duration?: string; concentration?: boolean; range?: string }, casterLevel: number): PowerEffect {
  const text = power.description ?? "";
  const heal = text.match(/regains? (?:a number of )?hit points equal to (\d+)d(\d+)/i);
  // Damage dealt when the power is cast, not what it does later ("While charmed ...", "At the end of each ...")
  const damage = text.split(/(?<=\.)\s+/).filter((sentence) => !/^(While|At the (end|start) of each)\b/.test(sentence)).join(" ").match(/(\d+)d(\d+)(?:\s*\+\s*\d+)? (\w+) damage/i);
  // At-will powers grow at 5th, 11th and 17th level
  const steps = power.level === 0 && /5th level/.test(text) ? 1 + [5, 11, 17].filter((l) => casterLevel >= l).length : 1;
  const strike = powerStrike(text, steps);
  if (strike) return { kind: "strike", strike, summary: strikeWords(strike) };
  if (heal) {
    const dice = `${Number(heal[1]) * steps}d${heal[2]}`;
    return { kind: "heal", dice, summary: `heals ${dice} + casting modifier` };
  }
  const fixed = fixedHeal(text);
  if (fixed) return { kind: "heal", dice: fixed, flat: true, summary: fixed === "9999" ? "restores all hit points" : `heals ${fixed.replace("+", " + ")}` };
  const imposed = powerCondition(power);
  const lasting = imposed
    ? `${imposed.conditions.join(" and ").toLowerCase()} for ${imposed.conditionRounds >= 100 ? "the fight" : imposed.conditionRounds === 1 ? "1 turn" : `${imposed.conditionRounds} turns`}${imposed.repeatSave ? ", save each turn" : ""}`
    : "";
  const saveMatch = text.match(new RegExp(`(${ABILITY_WORDS}) sav(?:ing throw|e)`));
  const save = saveMatch?.[1].toLowerCase() as keyof AbilityScores | undefined;
  const laterOf = powerLater(text, steps);
  const later = laterOf ? { later: laterOf } : {};
  const laterWords = laterOf ? `, ${laterOf.dice} ${laterOf.type ?? ""} ${laterOf.repeat ? "each turn until saved" : "at the end of its next turn"}`.replace(/\s+/g, " ") : "";
  if (!damage) {
    if (!imposed) return boonOf(power) ?? { kind: "other", summary: "effect described in its text" };
    if (save) {
      const area = powerArea(text, power.range);
      return { kind: "save", save, ...imposed, ...(area ? { area } : {}), ...later, summary: `${saveMatch![1]} save or ${lasting}${area ? `, ${areaWords(area)}` : ""}${laterWords}` };
    }
    // No roll: on the caster when the text speaks of the caster or a willing creature, else on the enemy
    const onSelf = /willing creatures?|You or a creature you touch|A creature you touch becomes|You become/.test(text);
    // Nothing the caster would do to themselves in a fight (a trance, feigned death)
    const harmful = imposed.conditions.some((name) => {
      const m = conditionMechanics(name);
      return m.incapacitated || m.ownAttacks.melee < 0 || m.attacksAgainst.melee > 0;
    });
    if (onSelf && harmful) return { kind: "other", summary: "effect described in its text" };
    return {
      kind: "condition", ...imposed, repeatSave: false, onSelf,
      summary: `${onSelf ? "you are" : "target is"} ${lasting}${imposed.hitPointPool ? ` if it has no more than ${imposed.hitPointPool} hit points` : ""}`,
    };
  }
  const dice = `${Number(damage[1]) * steps}d${damage[2]}`;
  const damageType = damage[3].toLowerCase();
  if (/(ranged|melee) (force|tech) attack/i.test(text)) {
    // A condition that comes with a hit: outright, or after the save the text asks for
    // ("On a miss, the dart splashes the target with acid for half as much of the initial damage": half on a miss)
    const halfOnMiss = /On a miss,[^.]*half (?:as much|the)/i.test(text);
    return { kind: "attack", dice, damageType, ...imposed, ...later, ...(halfOnMiss ? { halfOnMiss } : {}), save: imposed ? save : undefined, summary: `power attack, ${dice} ${damageType}${imposed ? `, and ${save ? `${saveMatch![1]} save or ` : ""}${lasting}` : ""}${laterWords}` };
  }
  if (save) {
    const halfOnSave = /half as much damage on a successful|takes half damage/i.test(text);
    const area = powerArea(text, power.range);
    return {
      ...(area ? { area } : {}),
      ...later,
      kind: "save",
      dice,
      damageType,
      save,
      halfOnSave,
      ...imposed,
      summary: `${saveMatch![1]} save, ${dice} ${damageType}${halfOnSave ? " (half on a save)" : ""}${imposed ? `, ${lasting} on a failure` : ""}${area ? `, ${areaWords(area)}` : ""}${laterWords}`,
    };
  }
  return boonOf(power) ?? { kind: "other", summary: "effect described in its text" };
}

// ---------------------------------------------------------------------------------------------
// Powers that move a creature or an object, read from their text: Force Push/Pull and Force
// Throw ("A Tiny creature or object can be moved up to 20 feet, a Small ... 10 feet", growing at
// 5th, 11th and 17th level), Telekinesis ("move the creature up to 30 feet", "an object that ...
// weighs up to 2,500 lbs up to 30 feet"), Force Propel ("weigh up to a combined total of 15
// pounds ... move 60 feet"), and the pushes and pulls that come with a failed save or a hit
// ("is pushed back 5 feet", "pushed 10 feet away from you", "moved 5 feet in a direction of your
// choice", "pull the creature up to 10 feet closer to you"), with the objects an area power
// shoves aside ("All small objects ... are also pushed 5 feet back").
// ---------------------------------------------------------------------------------------------

export const SIZES = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"] as const;
export type Size = (typeof SIZES)[number];
export const sizeRank = (size?: string) => Math.max(0, SIZES.findIndex((s) => s.toLowerCase() === (size ?? "Medium").toLowerCase().trim()));

export interface PowerMotion {
  // The largest creature and the largest object it can move (absent: it cannot move that kind)
  creatures?: Size;
  objects?: Size;
  // The heaviest object, in pounds
  maxPounds?: number;
  // How far, by the size of what is moved; `any` for every size it can move
  feet: Partial<Record<Size | "any", number>>;
  // The saving throw a creature makes against being moved (an object fails it)
  save?: string;
  // Which way: as the caster chooses, away from the caster, or towards them
  way: "choice" | "away" | "toward";
  // Damage when what is moved strikes another creature or object at the end of the move: the
  // one moved saves (Force Push/Pull), or the one struck saves for half (Force Propel)
  strike?: { dice: string; type: string; save?: string; who?: "mover" | "struck"; half?: boolean };
  // It only moves its target after the power's own save fails or its attack hits
  rider?: boolean;
  // Objects in its area are pushed too: how far, the largest, and the area's reach in feet
  area?: { feet: number; size: Size; reach: number };
}

const SIZE_WORDS = "Tiny|Small|Medium|Large|Huge|Gargantuan";
const asSize = (word: string): Size => SIZES.find((s) => s.toLowerCase() === word.toLowerCase()) ?? "Medium";

export function powerMotion(power: { level: number; description?: string; range?: string }, casterLevel: number): PowerMotion | undefined {
  const all = (power.description ?? "").replace(/\s+/g, " ");
  // What a higher slot adds is not used; the headings of a power's parts ("***Object.***") are kept as text
  const text = all.split(/\*\*\*(?:Force Potency|Overcharge Tech|Tech Potency)/i)[0].replace(/\*\*\*/g, "");
  // The base text, and what a higher level adds (at-will powers only)
  const clauses = [...text.matchAll(/At (\d+)(?:st|nd|rd|th) level,([^.]*)\./g)].filter(([, at]) => power.level === 0 && casterLevel >= Number(at)).map(([, , clause]) => clause);
  const base = text.replace(/This power improves when you reach higher levels\..*$/, "").replace(/At \d+(?:st|nd|rd|th) level,[^.]*\./g, "");
  const feet: PowerMotion["feet"] = {};
  const sized = new RegExp(`(${SIZE_WORDS}) creature(?: or object)?(?: can be moved)? (?:up to|to up) (\\d+) feet`, "gi");
  for (const source of [base, ...clauses]) for (const m of source.matchAll(sized)) feet[asSize(m[1])] = Math.max(feet[asSize(m[1])] ?? 0, Number(m[2]));
  const strikeOf = (): PowerMotion["strike"] => {
    let dice = "";
    let type = "";
    let save: string | undefined;
    let who: "mover" | "struck" | undefined;
    let half = false;
    const struck = base.match(/strikes another creature or object, (?:it must make an? (\w+) saving throw\.[^.]*\. On a failed save, )?they both take (\d+d\d+) (\w+) damage/i);
    const collide = base.match(/collide with[^.]*take (\d+d\d+) (\w+) damage\. If the target is a creature, it must make an? (\w+) saving throw[^.]*\.[^.]*half/i);
    if (struck) [dice, type, save, who] = [struck[2], struck[3], struck[1]?.toLowerCase(), struck[1] ? "mover" : undefined];
    else if (collide) [dice, type, save, who, half] = [collide[1], collide[2], collide[3].toLowerCase(), "struck", true];
    else return undefined;
    for (const clause of clauses) {
      const grown = clause.match(/damage increases to (\d+d\d+)/i);
      if (grown) dice = grown[1];
    }
    return { dice, type: type.toLowerCase(), save, who, half };
  };
  const saveOf = base.match(/The target must make an? (\w+) saving throw\. (?:An object automatically fails|On a failed save, you move the creature)/i)?.[1]?.toLowerCase();
  const choice = /in a direction of your choice|in any direction/i.test(base);
  // A creature or an object moved by size (Force Push/Pull, Force Throw)
  const either = base.match(new RegExp(`move an? (${SIZE_WORDS}) or smaller creature or object`, "i"));
  if (either && Object.keys(feet).length) return { creatures: asSize(either[1]), objects: asSize(either[1]), feet, save: saveOf, way: choice ? "choice" : "away", strike: strikeOf() };
  // Telekinesis: a creature up to a size, an object up to a weight, both a set distance
  const creature = base.match(new RegExp(`move an? (${SIZE_WORDS}) or smaller creature\\b`, "i"));
  const creatureFeet = base.match(/move the creature up to (\d+) feet/i);
  const object = base.match(/move an object that[^.]*?weighs up to ([\d,]+) (?:lbs|pounds) up to (\d+) feet/i);
  if ((creature && creatureFeet) || object) {
    return {
      creatures: creature && creatureFeet ? asSize(creature[1]) : undefined,
      objects: object ? "Gargantuan" : undefined,
      maxPounds: object ? Number(object[1].replace(/,/g, "")) : undefined,
      feet: { any: Number((creatureFeet ?? object)![creatureFeet ? 1 : 2]) },
      save: saveOf,
      way: "choice",
      strike: strikeOf(),
    };
  }
  // Force Propel: anything up to a combined weight, a set distance
  const propel = base.match(/weigh up to a combined total of (\d+) pounds\. The creatures or objects immediately move (\d+) feet/i);
  if (propel) return { creatures: "Tiny", objects: "Gargantuan", maxPounds: Number(propel[1]), feet: { any: Number(propel[2]) }, way: choice ? "choice" : "away", strike: strikeOf() };
  // A push or a pull that comes with the power's own save or hit
  const push = base.match(/(?:is (?:also )?pushed(?: back)? (\d+) feet(?: away from you)?|is pushed (\d+) feet away from you|moved (\d+) feet in a direction of your choice|pull(?:s)? (?:the creature |it )?up to (\d+) feet closer to you|pulled (\d+) feet directly toward)/i);
  if (!push) return undefined;
  const distance = Number(push[1] ?? push[2] ?? push[3] ?? push[4] ?? push[5]);
  const limit = base.match(new RegExp(`if (?:it|the creature) is (${SIZE_WORDS}) or smaller`, "i"));
  const objects = base.match(new RegExp(`All (small|(?:${SIZE_WORDS}) or smaller) objects[^.]*?pushed (\\d+) feet`, "i"));
  const reach = Number((power.range ?? "").match(/(\d+)-foot/)?.[1] ?? 0);
  return {
    creatures: limit ? asSize(limit[1]) : "Gargantuan",
    feet: { any: distance },
    way: push[4] || push[5] ? "toward" : push[3] ? "choice" : "away",
    rider: true,
    area: objects && reach ? { feet: Number(objects[2]), size: /^small$/i.test(objects[1]) ? "Small" : asSize(objects[1].split(" ")[0]), reach } : undefined,
  };
}

// What a power that moves things does, in a few words for its button
export function motionSummary(m: PowerMotion): string {
  const what = m.creatures && m.objects ? "a creature or an object" : m.objects ? "an object" : "a creature";
  const sized = SIZES.filter((size) => m.feet[size]).map((size) => `${size.toLowerCase()} ${m.feet[size]} ft`).reverse();
  const far = sized.length ? sized.join(", ") : `${m.feet.any ?? 0} ft`;
  const limits = [m.creatures && m.creatures !== "Gargantuan" ? `creatures up to ${m.creatures.toLowerCase()}` : "", m.maxPounds ? `objects up to ${m.maxPounds.toLocaleString()} lb` : ""].filter(Boolean).join(", ");
  return `moves ${what}: ${far}${limits ? ` (${limits})` : ""}${m.save ? `; ${m.save} save` : ""}${m.strike ? `; ${m.strike.dice} ${m.strike.type} when it strikes something` : ""}`;
}

// How far a power moves something of a size, in feet (0: it cannot move it)
export function motionFeet(motion: PowerMotion, size: string, object: boolean): number {
  const most = object ? motion.objects : motion.creatures;
  if (!most || sizeRank(size) > sizeRank(most)) return 0;
  return motion.feet[asSize(size)] ?? motion.feet.any ?? 0;
}

// The caster's modifier, attack bonus and save DC for a power. Force powers use Wisdom (light),
// Charisma (dark) or the better of the two (universal); tech powers use Intelligence.
export function castingStats(
  abilityScores: AbilityScores,
  level: number,
  power: { forceAlignment?: string },
): { modifier: number; attack: number; dc: number } {
  const wis = getAbilityModifier(abilityScores.wisdom);
  const cha = getAbilityModifier(abilityScores.charisma);
  const modifier = !("forceAlignment" in power)
    ? getAbilityModifier(abilityScores.intelligence)
    : power.forceAlignment === "Light" ? wis : power.forceAlignment === "Dark" ? cha : Math.max(wis, cha);
  const proficiency = calculateProficiencyBonus(level);
  return { modifier, attack: proficiency + modifier, dc: 8 + proficiency + modifier };
}
