// A stat block's fighting profile, read from its text.
import { HIRE_ROLES } from "./partyGear";
import type { Sw5eMonster, Sw5eEquipment } from "../data";
import { type Occupant, type Area, type WorldCatalog, type Random, BIOME_WORDS, localRole, NOTABLES, ROLE_GEAR, FORCES, groupMultiplier, type Context, nextId, personFor, statBlockLoadout, attackRange, type StatAttack, type StatSpecial, type StatTrait, type StatReaction, type StatProfile, type StatCasting, DICE, compactDice, saveIn, multiattackOf, attackFrom, embeddedAttacks, castingOf } from "./worldModel";

// The stat block's fighting profile
export function statProfile(monster: Sw5eMonster): StatProfile {
  const behaviors = monster.behaviors ?? [];
  const attacks: StatAttack[] = [];
  for (const b of behaviors) {
    if (b.monsterBehaviorType !== "Action") continue;
    for (const one of /^multiattack/i.test(b.name) ? embeddedAttacks(b) : [b]) {
      const attack = attackFrom(one);
      if (attack && !attacks.some((a) => a.name === attack.name)) attacks.push(attack);
    }
  }
  const specials: StatSpecial[] = [];
  const traits: StatTrait[] = [];
  const reactions: StatReaction[] = [];
  let multiattack: string[] | undefined;
  for (const b of behaviors) {
    const text = (b.description ?? "").trim();
    const limit = String((b as any).restrictions ?? "");
    if (b.monsterBehaviorType === "Action" && /^multiattack/i.test(b.name)) {
      multiattack = multiattackOf(text, attacks);
    } else if (b.monsterBehaviorType === "Action" && !attacks.some((a) => a.name === b.name) && !attackFrom(b)) {
      const save = saveIn(text);
      if (!save || !(save.damage || save.conditions)) continue;
      const shape = text.match(/(\d+)-foot[- ](cone|cube|sphere|line|cylinder|radius)/i);
      const reach = text.match(/within (\d+) f(?:ee|oo)t/i);
      const recharge = limit.match(/Recharge (\d)/i);
      const uses = limit.match(/(\d+)\/(?:day|rest)/i);
      specials.push({
        name: b.name,
        text,
        ...save,
        ...(shape ? { shape: shape[2].toLowerCase() === "radius" ? "sphere" : (shape[2].toLowerCase() as StatSpecial["shape"]), size: Number(shape[1]) } : {}),
        ...(reach ? { range: Number(reach[1]) } : {}),
        ...(recharge ? { recharge: Number(recharge[1]) } : {}),
        ...(uses ? { perFight: Number(uses[1]) } : /1\/turn/i.test(limit) ? { perFight: 99 } : {}),
      });
    } else if (b.monsterBehaviorType === "Trait") {
      const name = b.name;
      const trait: StatTrait = { name, text, kind: "other" };
      if (/advantage on (?:an )?attack rolls? against a creature if[^.]*(?:at least one|an ally|allies)/i.test(text) || /^pack tactics/i.test(name)) trait.kind = "packTactics";
      else if (/regains? (\d+) hit points at the start of (?:its|his|her) turn/i.test(text)) Object.assign(trait, { kind: "regeneration", amount: Number(text.match(/regains? (\d+) hit points/i)![1]) });
      else if (/moves? at least (\d+) feet (?:straight )?toward[^.]*(?:and )?hits? (?:it|that|the target)/i.test(text)) {
        const run = text.match(/moves? at least (\d+) feet/i)!;
        const dice = text.match(new RegExp(`extra \\d+ \\((${DICE})\\) (\\w+) damage`, "i"));
        Object.assign(trait, { kind: "charge", feet: Number(run[1]), ...(dice ? { dice: compactDice(dice[1]), type: dice[2].toLowerCase() } : {}), save: saveIn(text) });
      } else if (/gain advantage on all melee weapon attack rolls[^.]*attack rolls against it have advantage/i.test(text)) trait.kind = "reckless";
      else if (/extra (?:\d+ )?\((\d+d\d+)\)[^.]*damage[^.]*(?:advantage|surprise|within 5 feet of it)|(?:advantage|surprise)[^.]*extra (?:\d+ )?\((\d+d\d+)\)/i.test(text) && /once per turn|once on each|first round|surprise|advantage/i.test(text)) {
        const dice = text.match(/extra (?:\d+ )?\((\d+d\d+)\)/i);
        if (dice) Object.assign(trait, { kind: "sneakAttack", dice: dice[1], type: "" });
      } else if (/bonus action[^.]*move up to (?:its|his|her) speed toward a hostile creature/i.test(text)) trait.kind = "aggressive";
      else if (/fails? a saving throw[^.]*(?:can )?choose to succeed/i.test(text)) Object.assign(trait, { kind: "legendaryResistance", amount: Number(String(text.match(/(\d+)\/day/i)?.[1] ?? limit.match(/(\d+)\/day/i)?.[1] ?? 3)) });
      else if (/doesn't provoke opportunity attacks when it flies out/i.test(text)) trait.kind = "flyby";
      else if (/no damage if (?:it|he|she) succeeds on the saving throw/i.test(text) || /^evasion$/i.test(name)) trait.kind = "evasion";
      else if (/advantage on saving throws against (?:force|powers|force powers)/i.test(text)) trait.kind = "forceResistance";
      traits.push(trait);
    } else if (b.monsterBehaviorType === "Reaction") {
      const ac = text.match(/adds? (\d+) to (?:its|his|her|their) (?:AC|Armor Class)/i);
      const reaction: StatReaction = { name: b.name, text, kind: "other" };
      if (ac) Object.assign(reaction, { kind: "acBonus", amount: Number(ac[1]), against: /ranged/i.test(text) && !/melee/i.test(text) ? "ranged" : /melee/i.test(text) && !/ranged/i.test(text) ? "melee" : "any" });
      else if (/halve/i.test(text) && /damage/i.test(text)) Object.assign(reaction, { kind: "halve", against: "any" });
      reactions.push(reaction);
    }
  }
  const list = (value: unknown) => (Array.isArray(value) ? value.map((v) => String(v).toLowerCase()) : []);
  // (the first casting trait that lists powers; a "War Casting" or a "can cast an at-will power" names none)
  let casting: StatCasting | undefined;
  for (const b of behaviors) if (!casting && b.monsterBehaviorType === "Trait") casting = castingOf(b.name, b.description ?? "");
  return {
    attacks,
    ...(multiattack?.length ? { multiattack } : {}),
    ...(casting ? { casting } : {}),
    specials,
    traits,
    reactions,
    resistances: list(monster.damageResistances),
    vulnerabilities: list(monster.damageVulnerabilities),
    immunities: list(monster.damageImmunities),
    conditionImmunities: list(monster.conditionImmunities),
  };
}

// The profile as an occupant keeps it in the saved world: the texts of traits that do nothing in a fight are left out
export function slimProfile(profile: StatProfile): StatProfile {
  return {
    ...profile,
    specials: profile.specials.map(({ text: _text, ...rest }) => ({ ...rest, text: "" })),
    traits: profile.traits.filter((t) => t.kind !== "other").map((t) => ({ ...t, text: "" })),
    reactions: profile.reactions.filter((r) => r.kind !== "other").map((r) => ({ ...r, text: "" })),
  };
}

// An occupant that uses a stat block: its combat figures and the gear it is shown using
export function statBlockOccupant(monster: Sw5eMonster, equipment: Sw5eEquipment[], id: string, count = 1, role = "creature", disposition: Occupant["disposition"] = "hostile"): Occupant {
  const attacks = (monster.behaviors ?? []).filter((b) => (b.attackType === "MeleeWeapon" || b.attackType === "RangedWeapon") && b.damageRoll);
  const best = [...attacks].sort((a, b) => (b.attackBonus ?? 0) - (a.attackBonus ?? 0))[0];
  return {
    id,
    name: monster.name,
    role,
    disposition,
    count,
    statBlock: monster.id,
    cr: String(monster.challengeRating),
    xp: monster.experiencePoints,
    armorClass: monster.armorClass,
    hitPoints: monster.hitPoints,
    attack: best ? { name: best.name, bonus: best.attackBonus ?? 0, damage: best.damageRoll!, damageType: best.damageType?.toLowerCase(), ranged: best.attackType === "RangedWeapon", ...attackRange(best.range) } : undefined,
    profile: slimProfile(statProfile(monster)),
    speed: Number(monster.speed) || 0,
    size: monster.size,
    creature: String(monster.types?.[0] ?? "").toLowerCase(),
    saves: Object.fromEntries(["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"].map((a) => [a, Number(monster[`${a}Modifier`]) || 0])),
    loadout: statBlockLoadout(monster, equipment),
  };
}

export const fromStatBlock = (ctx: Context, monster: Sw5eMonster, count: number, role: string, disposition: Occupant["disposition"]) =>
  statBlockOccupant(monster, ctx.catalog.equipment, nextId(ctx.world, "o"), count, role, disposition);

// As many of one kind of creature as the budget allows (never more than six, and at least
// `least` where the budget allows that many of something)
export function encounter(ctx: Context, pool: Sw5eMonster[], budget: number, role: string, least = 1): Occupant[] {
  const affordable = pool.filter((m) => m.experiencePoints > 0 && least * m.experiencePoints * groupMultiplier(least) <= budget);
  if (!affordable.length) return least > 1 ? encounter(ctx, pool, budget, role) : [];
  // Prefer creatures worth a real share of the budget over a crowd of trivial ones
  const worthwhile = affordable.filter((m) => m.experiencePoints >= budget / 8);
  const monster = ctx.random.pick(worthwhile.length ? worthwhile : affordable);
  let count = least;
  while (count < 6 && (count + 1) * monster.experiencePoints * groupMultiplier(count + 1) <= budget) count++;
  return [fromStatBlock(ctx, monster, count, role, "hostile")];
}

export const isType = (monster: Sw5eMonster, pattern: RegExp) => pattern.test((monster.types ?? []).join(" "));

export function forcesOf(ctx: Context, faction: string) {
  const force = FORCES.find((f) => f.match.test(faction))!;
  const people = ctx.catalog.monsters.filter((m) => !isType(m, /swarm/i));
  return { troops: people.filter((m) => force.troops.test(m.name)), leaders: people.filter((m) => force.leaders.test(m.name)) };
}

// Beasts for a biome: those whose text mentions it, else any beast
export function wildlife(ctx: Context, biome: string): Sw5eMonster[] {
  const beasts = ctx.catalog.monsters.filter((m) => isType(m, /beast|plant/i));
  const words = BIOME_WORDS[biome] ?? [];
  const native = beasts.filter((m) => {
    const text = `${m.name} ${m.flavorText ?? ""} ${m.sectionText ?? ""}`.toLowerCase();
    return words.some((w) => text.includes(w));
  });
  return native.length >= 4 ? native : beasts;
}

function pickGear(ctx: Context, pattern: RegExp): string | undefined {
  const options = ctx.catalog.equipment.filter((e) => pattern.test(e.name));
  return options.length ? ctx.random.pick(options).name : undefined;
}

// Mostly the planet's own peoples, else any of the core species
export function speciesFor(ctx: Context, speciesNames: string[]): string {
  const core = ctx.catalog.species.filter((s) => s.contentSource === "PHB" && !/droid/i.test(s.name));
  return speciesNames.length && ctx.random.chance(0.6) ? ctx.random.pick(speciesNames) : ctx.random.pick(core.length ? core : ctx.catalog.species).name;
}

export function person(ctx: Context, role: string, disposition: Occupant["disposition"], speciesNames: string[], species = speciesFor(ctx, speciesNames)): Occupant {
  const gear = (ROLE_GEAR[role] ?? []).map((pattern) => pickGear(ctx, pattern)).filter((g): g is string => !!g);
  const id = nextId(ctx.world, "o");
  const one: Occupant = { id, ...personFor(ctx, species, id), role, disposition, count: 1, species, loadout: gear };
  return HIRE_ROLES.includes(role) ? withStats(ctx.catalog, one, ctx.random, ctx.world.partyLevel) : one;
}

// The stat block a trade fights with (house rule: the books give no stat block for a bounty hunter
// for hire), none harder than the party's level can hire: Challenge Rating up to about half the level + 1
const TRADE_STATS: Record<string, RegExp> = {
  "bounty hunter": /headhunter|sniper|scout|trandoshan hunter|mistryl apprentice/i,
  smuggler: /officer, junior|trooper, scout|jawa scrapper/i,
  "pilot for hire": /navy pilot|officer, junior/i,
  mercenary: /trooper, (heavy|flame|demolitions|jump|shore|sniper)|trooper$|trandoshan warrior|wookiee berserker/i,
};
const xpCap = (level: number) => (level <= 2 ? 200 : level <= 4 ? 450 : level <= 8 ? 1100 : level <= 12 ? 2900 : 5900);
export function withStats(catalog: Pick<WorldCatalog, "monsters" | "equipment">, o: Occupant, r: Random, level: number): Occupant {
  if (o.hitPoints) return o;
  const pattern = TRADE_STATS[o.role];
  if (!pattern) return o;
  const people = catalog.monsters.filter((m) => !/droid|beast|swarm/i.test((m.types ?? []).join(" ")) && pattern.test(m.name));
  const fit = people.filter((m) => m.experiencePoints <= xpCap(level));
  const block = r.pick(fit.length ? fit : people.sort((a, b) => a.experiencePoints - b.experiencePoints).slice(0, 1));
  if (!block) return o;
  const stats = statBlockOccupant(block, catalog.equipment, o.id, 1, o.role, o.disposition);
  return { ...stats, name: o.name, species: o.species, loadout: o.loadout.length ? o.loadout : stats.loadout };
}

// The people of a room, one by one; now and then one of them has a trade worth knowing
export function locals(ctx: Context, room: Area, speciesNames: string[], wanted: number): Occupant[] {
  const role = localRole(room.name);
  return Array.from({ length: wanted }, (_, i) => person(ctx, i === 0 && ctx.random.chance(0.35) ? ctx.random.pick(NOTABLES) : role, "neutral", speciesNames));
}

// A cantina band: three or four players, usually of one people, each with an instrument from the equipment data
export function band(ctx: Context, speciesNames: string[]): Occupant[] {
  const instruments = ctx.catalog.equipment.filter((e) => e.equipmentCategory === "MusicalInstrument");
  const kin = speciesFor(ctx, speciesNames);
  return Array.from({ length: ctx.random.int(3, 4) }, () => ({
    ...person(ctx, "musician", "neutral", speciesNames, ctx.random.chance(0.75) ? kin : speciesFor(ctx, speciesNames)),
    loadout: instruments.length ? [ctx.random.pick(instruments).name] : [],
  }));
}

// A challenge rating as a number ("1/2" is half a point)
export const crValue = (cr: string | number) => {
  const [a, b] = String(cr).split("/");
  return b ? Number(a) / Number(b) : Number(a) || 0;
};
