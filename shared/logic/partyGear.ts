// What the party carries and who and what goes with it: gear, tools and gambling, companions, cells, shops by day and by night, ground transport, water worlds and
// the way over the water (moved out of index.ts on 2026-12-09, the user's go-ahead to split the giant files a piece at a time). The code is as it was. index.ts re-exports
// this file, so everything that imports these names from "@shared/logic" is unchanged; this file imports index.ts for the world, the law and the people, as dogfight.ts and
// racing.ts do. (Ground transport and the water craft are in one file because each uses the other.)
import { BUILDINGS, DAY, LOCKED_AT_NIGHT, OPENING, ancestor, childrenOf, footprintOf, formOf, fromStatBlock, hashOf, hourOf, isType, lawAt, nextId, openAir, openAt, personFor, reportCrime, settlementOf, speciesFor, trailOf, unitOf, type Area, type Context, type Crime, type DistrictPlan, type Occupant, type PartyShip, type Random, type RoomAsset, type StatProfile, type TradeLine, type World } from "./index";
import { accessoryOf, airOf, ammoItemFamily, ammoRider, calibratorOf, containerOf, foodOf, gearText, generatorOf, lightOf, suitOf, type AccessoryFacts, type AmmoFamily, type AmmoRider, type EnvHazard, type SuitFacts } from "./gear";

// ---------------------------------------------------------------------------------------------
// Gear, tools, companions and ground transport. What the party carries, and who and what goes
// along with it. Everything that comes from the books is read from the rules data (item
// descriptions, the tools and transport sets derived from the book text); what the books leave
// open is a house rule and is marked as one.
// ---------------------------------------------------------------------------------------------

// Hit die by size (5th edition: Tiny d4 to Gargantuan d20), for what a medpac or repair kit rolls
// when the creature is a stat block with no class
export const HIT_DIE_BY_SIZE: Record<string, number> = { Tiny: 4, Small: 6, Medium: 8, Large: 10, Huge: 12, Gargantuan: 20 };
export const hitDieOfSize = (size?: string) => HIT_DIE_BY_SIZE[size ?? "Medium"] ?? 8;

export const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const countOf = (text: string, pattern: RegExp): number => {
  const m = text.match(pattern);
  if (!m) return 0;
  return NUMBER_WORDS[m[1].toLowerCase()] ?? (Number(m[1]) || 0);
};

// What using an item does, read from its description (and its category, for those with none).
// `uses` is how many times a kit can be used before it is spent (undefined: once, and it is gone).
export type GearUse =
  | { kind: "heal"; uses?: number; dice?: number }
  | { kind: "repair"; uses?: number; dice?: number }
  // A vitapac: Hit Dice back (an enhanced consumable)
  | { kind: "vitapac"; hitDice: number }
  | { kind: "stabilize"; target: "organic" | "droid"; uses?: number }
  | { kind: "antidote"; uses?: number }
  | { kind: "substance"; ability?: string; pool?: "tech" | "force"; temp?: string; poolDice?: string; lowDice?: string; wisdomDc: number; constitutionDc: number; alcohol?: boolean; die?: number; highMinutes?: number; lowMinutes?: number }
  | { kind: "explosive"; form: "grenade" | "mine" | "charge" | "detonator"; radius: number; cone?: boolean; dc: number; save: string; damage: { dice: string; type: string }[]; conditions: string[]; lingers?: boolean }
  | { kind: "poison"; dc: number; dice: string }
  | { kind: "bolt"; dc: number }
  | { kind: "binders"; dc: number }
  | { kind: "spike"; tool: string; advantage?: boolean }
  | { kind: "ram"; bonus: number }
  | { kind: "scout" }
  | { kind: "cutter" }
  | { kind: "jammer" }
  | { kind: "beacon" }
  // Information gear (house rule): a credit chip, a datacard, a datacron or a holocron is read once
  // (a check against `dc`); a commlink or holocomm calls an allied contact
  | { kind: "data"; form: "chip" | "card" | "cron" | "holocron" | "blueprint"; dc: number; rarity?: string }
  | { kind: "call" }
  | { kind: "game" }
  | { kind: "instrument" }
  | { kind: "tool" }
  // Everything else the equipment data holds (2026-10-21; read in gear.ts): what feeds a weapon and what a round adds to a hit, a
  // calibrator or collimator, an accessory, a container, a sealed suit, an air supply, food, camping gear, clothes, a light, a hook and a
  // line, an extinguisher, a belt generator, the small tools, data and comms devices, a prosthesis
  | { kind: "ammo"; family: AmmoFamily; rider: AmmoRider }
  | { kind: "calibrator"; weapon: "vibroweapon" | "lightweapon"; damage: number; attack?: number; dice?: string; property?: string; rounds: number }
  | { kind: "accessory"; facts: AccessoryFacts }
  | { kind: "container"; lb?: number; pints?: number; hidden?: number; hiddenDc?: number; lock?: number; speed?: number }
  | { kind: "suit"; suit: SuitFacts }
  | { kind: "air"; hours: number; refill?: boolean; underwater?: boolean; perCell?: boolean }
  | { kind: "food"; days: number }
  | { kind: "camp"; what: "bedroll" | "blanket" | "tent" | "shelter" | "raft" }
  | { kind: "clothing"; style: "common" | "costume" | "uniform" | "fine" | "traveler" | "clandestine" | "sunshades"; pockets?: { lb: number; dc: number } }
  | { kind: "light"; bright: number; dim: number; hours: number }
  // `shot`: a hook that is fired (the wrist-mounted hook, a gauntlet's harpoon: range normal and long, in feet) and not only thrown by hand
  | { kind: "grapple"; feet: number; shot?: { range: number; long: number; damage?: string } }
  | { kind: "rope"; feet: number }
  | { kind: "extinguisher"; uses: number; cone: number; dc: number }
  | { kind: "generator"; answers: EnvHazard; minutes: number }
  | { kind: "clock" } | { kind: "mirror" } | { kind: "dig" } | { kind: "cook" } | { kind: "spanner" }
  | { kind: "pad" } | { kind: "stylus" } | { kind: "record" } | { kind: "access" } | { kind: "focus" }
  | { kind: "trace" } | { kind: "translate"; languages: number } | { kind: "scramble" }
  | { kind: "prosthesis"; part: string }
  // A portable teleporter (an enhanced consumable): a pair of linked portals, the far one up to `feet` away
  | { kind: "teleport"; feet: number };

export interface GearFacts {
  name: string;
  equipmentCategory?: string;
  description?: string;
}

const EXPLOSIVE_CONDITIONS: [RegExp, string][] = [
  [/\bblinded\b/i, "Blinded"], [/\bdeafened\b/i, "Deafened"], [/\bstunned\b/i, "Stunned"], [/\bunconscious\b/i, "Unconscious"],
  [/\bfrightened\b/i, "Frightened"], [/\bshocked\b/i, "Shocked"], [/\bpoisoned\b/i, "Poisoned"], [/\bprone\b/i, "Prone"],
];

export function gearUse(item: GearFacts): GearUse | undefined {
  const name = item.name.toLowerCase();
  const text = (item.description ?? "").replace(/\s+/g, " ");
  const category = item.equipmentCategory ?? "";
  // A grappling hook or harpoon, whatever its category (2026-10-27, the user: the Wrist-Mounted Grappling Hook of their pack was not read as a hook): its
  // cable, and for the ones that are fired "a range of 30/60"
  if (/grappling (hook|harpoon)/.test(name)) {
    const range = text.match(/range of (\d+)\/(\d+)/i);
    return {
      kind: "grapple",
      feet: Number(text.match(/(\d+) ?-?foot (?:cable|length)/i)?.[1] ?? (/wrist|harpoon/.test(name) ? 60 : 50)),
      shot: range ? { range: Number(range[1]), long: Number(range[2]), damage: text.match(/deals (\d+d\d+)/i)?.[1] } : { range: 30, long: 50 },
    };
  }
  if (category === "Kit" || category === "Tool") return { kind: "tool" };
  if (category === "GamingSet") return { kind: "game" };
  if (category === "MusicalInstrument") return { kind: "instrument" };
  if (category === "Spice" || category === "AlcoholicBeverage") {
    const ability = (text.match(/using (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)/i) ?? [])[1]?.toLowerCase();
    const pool = /tech points/i.test(text) ? "tech" : /force points/i.test(text) ? "force" : undefined;
    const wis = Number((text.match(/DC (\d+) Wisdom saving throw or experience a low/i) ?? text.match(/DC (\d+) Wisdom saving throw to resist addiction/i) ?? [])[1]) || 14;
    const con = Number((text.match(/DC (\d+) Constitution saving throw (?:to resist addiction|or experience a low)/i) ?? [])[1]) || 14;
    const word = (x?: string) => (x ? ({ minute: 1, hour: 60 } as Record<string, number>)[x.toLowerCase()] : undefined);
    const lasts = (re: RegExp) => {
      const m = text.match(re);
      return m ? (Number(m[1]) || 1) * (word(m[2]) ?? 1) : undefined;
    };
    return {
      kind: "substance",
      die: Number(text.match(/roll an additional d(\d+)/i)?.[1] ?? 3),
      highMinutes: lasts(/For the next (\d+ )?(minute|hour)s?/i),
      lowMinutes: lasts(/low that lasts (\d+ |an? )?(minute|hour)s?/i),
      ability,
      pool,
      temp: (text.match(/gains (\d+d\d+) temporary hit points/i) ?? [])[1],
      poolDice: pool ? (text.match(/increases their current and maximum \w+ points by (\d+d\d+)/i) ?? [])[1] : undefined,
      lowDice: (text.match(/maximum hit points are reduced by (\d+d\d+)/i) ?? text.match(/maximum \w+ points are reduced by (\d+d\d+)/i) ?? [])[1],
      wisdomDc: category === "AlcoholicBeverage" ? con : wis,
      constitutionDc: category === "AlcoholicBeverage" ? wis : con,
      alcohol: category === "AlcoholicBeverage",
    };
  }
  if (category === "Explosive") {
    const form = /^grenade/.test(name) ? "grenade" : /^mine/.test(name) ? "mine" : /^charge/.test(name) ? "charge" : "detonator";
    const cone = /(\d+)-foot cone/i.exec(text);
    // (a grenade's "within 30 feet + your Strength modifier x 5" is how far it is thrown, not its blast)
    const radius = cone ? Number(cone[1]) : Number((text.match(/creature within (\d+) feet/i) ?? text.match(/(\d+)-foot[- ]radius/i) ?? text.match(/in a (\d+)-foot radius/i) ?? [])[1]) || 10;
    const save = (text.match(/DC \d+ (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw/i) ?? [])[1]?.toLowerCase() ?? "dexterity";
    const dc = Number((text.match(/DC (\d+) \w+ saving throw/i) ?? [])[1]) || 14;
    const clause = (text.match(/(?:takes|taking) ([^.]*?) damage on a failed save/i) ?? [])[1] ?? "";
    const damage = Array.from(clause.matchAll(/(\d+d\d+)\s+([a-z]+)/gi)).map((m) => ({ dice: m[1], type: m[2].toLowerCase() }));
    const afterSave = text.split(/saving throw\./i).slice(1).join(" ");
    const conditions = EXPLOSIVE_CONDITIONS.filter(([pattern]) => pattern.test(afterSave) || (/gas|fog/.test(name) && pattern.source.includes("poisoned") && pattern.test(text))).map(([, n]) => n);
    return { kind: "explosive", form, radius, cone: !!cone, dc, save, damage, conditions, lingers: /for 1 minute/i.test(text) && /enters|starts its turn/i.test(text) };
  }
  if (category === "Medical") {
    const rolled = countOf(text, /rolls (\w+) dice equal to the size/i) || undefined;
    if (/medpac/.test(name)) return { kind: "heal", ...(rolled ? { dice: rolled } : {}) };
    if (/repair kit/.test(name)) return { kind: "repair", uses: countOf(text, /(\w+) uses/i) || 3, ...(rolled ? { dice: rolled } : {}) };
    if (/traumakit/.test(name)) return { kind: "stabilize", target: "organic", uses: countOf(text, /(\w+) uses/i) || 5 };
    if (/emergency battery/.test(name)) return { kind: "stabilize", target: "droid", uses: countOf(text, /(\w+) uses/i) || 10 };
    if (/antitoxkit/.test(name)) return { kind: "antidote", uses: countOf(text, /(\w+) charges/i) || 5 };
    if (/^poison/.test(name)) return { kind: "poison", dc: Number((text.match(/DC (\d+)/i) ?? [])[1]) || 14, dice: (text.match(/(\d+d\d+) poison damage/i) ?? [])[1] ?? "2d4" };
    return gearRole(item);
  }
  if (category === "DataRecordingAndStorage") {
    if (/^credit chip/.test(name)) return { kind: "data", form: "chip", dc: Number((text.match(/DC (\d+)/i) ?? [])[1]) || 15 };
    if (/^(datacard|data disk)/.test(name)) return { kind: "data", form: "card", dc: 12 };
    if (/^datacron/.test(name)) return { kind: "data", form: "cron", dc: 15 };
    if (/^holocron/.test(name)) return { kind: "data", form: "holocron", dc: 15 };
  }
  if (category === "Communications" && /^(commlink|holocomm)/.test(name)) return { kind: "call" };
  if (/restraining bolt/.test(name)) return { kind: "bolt", dc: Number((text.match(/DC (\d+) Constitution saving throw/i) ?? [])[1]) || 14 };
  if (/^binders/.test(name)) return { kind: "binders", dc: Number((text.match(/DC (\d+) Strength or Dexterity/i) ?? [])[1]) || 14 };
  if (/computer spike/.test(name)) return { kind: "spike", tool: "Slicer's kit" };
  if (/security spike/.test(name)) return { kind: "spike", tool: "Security kit" };
  if (/ram, portable/.test(name)) return { kind: "ram", bonus: Number((text.match(/\+(\d+) bonus/i) ?? [])[1]) || 4 };
  if (/macrobinoculars/.test(name)) return { kind: "scout" };
  if (/fusion cutter/.test(name)) return { kind: "cutter" };
  if (/comm jammer/.test(name)) return { kind: "jammer" };
  if (/homing beacon/.test(name)) return { kind: "beacon" };
  return gearRole(item);
}

// What an enhanced consumable does (2026-10-21): it is written like the plain item it is a grade of (a grenade, a spice, a medpac, a
// cartridge, a spike), so it is read as that item with its own text: the grade's DC and dice, a medpac's dice, a round's bonus; a vitapac
// gives Hit Dice back. `equipment` is the equipment data (for the plain item's category).
export const baseNameOf = (name: string) => name.replace(/\s*\((?:[^()]*)\)\s*$/, "").replace(/\s+Mk\s+[IVX]+$/i, "").trim();
export function enhancedConsumableUse(row: { name: string; text?: string; consumableType?: string; type?: string }, equipment: { name: string; equipmentCategory: string }[]): GearUse | undefined {
  // (a graded piece of adventuring gear, binders or a jetpack of a better grade, reads as its plain item the same way)
  if (row.type && row.type !== "Consumable" && row.type !== "AdventuringGear") return undefined;
  const text = (row.text ?? "").replace(/\s+/g, " ");
  // A blueprint (an item): learned over an hour with an Intelligence check, its DC by the rarity it is of (the item's text)
  const blueprint = /^Blueprint \(/i.test(row.name) ? text.match(/DC (\d+) Intelligence check/i) : undefined;
  if (blueprint) return { kind: "data", form: "blueprint", dc: Number(blueprint[1]), rarity: (row.name.match(/\((\w+)\)/) ?? [])[1] ?? "Standard" };
  const base = equipment.find((e) => e.name.toLowerCase() === baseNameOf(row.name).toLowerCase());
  const portal = /^portable teleporter/i.test(row.name) ? text.match(/up to ([\d,]+) feet away/i) : undefined;
  if (portal) return { kind: "teleport", feet: Number(portal[1].replace(/,/g, "")) };
  const hitDice = text.match(/regains (\w+) Hit Dice/i);
  if (/^vitapac/i.test(row.name) && hitDice) return { kind: "vitapac", hitDice: NUMBER_WORDS[hitDice[1].toLowerCase()] ?? (Number(hitDice[1]) || 1) };
  const category = base?.equipmentCategory ?? (row.consumableType === "Explosives" ? "Explosive" : row.consumableType === "Poisons" ? "Medical" : undefined);
  if (!category) return undefined;
  const use = gearUse({ name: base?.name ?? row.name, equipmentCategory: category, description: text });
  if (use?.kind === "ammo") {
    const bonus = Number(text.match(/\+(\d+) bonus to attack and damage rolls made with this enhanced/i)?.[1] ?? 0);
    return { ...use, rider: { ...use.rider, ...(bonus ? { bonus } : {}) } };
  }
  if (use?.kind === "spike" && /to gain advantage on the check/i.test(text)) return { ...use, advantage: true };
  return use;
}

// The hazards of a place (2026-10-21; house rules for where, the gear that answers them is the books': gear.ts `exposure`): the cold of
// an ice world and the heat of a desert by day or a volcanic world out of doors, no air at the open sites of a barren world, sewer gas
// and volcanic fumes underground, the dark of caves, sewers and ruins (and of the wilds at night), radiation by a reactor, the gravity of a
// gas giant's platforms, and the water over a sunken wreck or ruin of an ocean world
const WILD_PLACES = ["cave system", "ruins", "crash site", "raider camp"];
export function hazardsAt(world: World, areaId: string, minute: number): { hazard: EnvHazard; why: string }[] {
  const area = world.areas[areaId];
  if (!area) return [];
  const planet = ancestor(world, areaId, "planet");
  const settlement = ancestor(world, areaId, "settlement");
  const building = area.kind === "building" ? area : ancestor(world, areaId, "building");
  if (!planet || building?.type === "starship") return [];
  const land = planet.type;
  const wild = !!settlement && WILD_PLACES.includes(settlement.type);
  const outdoors = area.kind === "settlement" || area.kind === "planet" || area.kind === "building" || (area.kind === "room" && (openAir(area) || /^(roof|balcony)$/.test(formOf(area) ?? "")));
  const hour = hourOf(minute);
  const night = hour < 6 || hour >= 20;
  const out: { hazard: EnvHazard; why: string }[] = [];
  if (outdoors && land === "ice") out.push({ hazard: "cold", why: `the cold of ${planet.name}` });
  if (outdoors && ((land === "desert" && hour >= 10 && hour < 18) || land === "volcanic")) out.push({ hazard: "heat", why: `the heat of ${planet.name}${land === "desert" ? " by day" : ""}` });
  if (outdoors && wild && land === "barren") out.push({ hazard: "vacuum", why: `the thin, airless open of ${planet.name}` });
  if (outdoors && land === "gas giant") out.push({ hazard: "gravity", why: `the pull of ${planet.name}` });
  if (area.kind === "room" && ((building && /^(sewer|sewer access)$/.test(building.type)) || /^Sewer /.test(area.name))) out.push({ hazard: "toxic", why: "sewer gas" });
  if (building?.type === "cave" && land === "volcanic" && area.kind === "room") out.push({ hazard: "toxic", why: "volcanic fumes" });
  if (area.kind === "room" && ((building && /^(cave|sewer|ruin)$/.test(building.type)) || /crypt|cellar|tunnel|^Sewer /i.test(area.name)) && !openAir(area)) out.push({ hazard: "dark", why: `the dark of ${area.name}` });
  else if (outdoors && wild && night) out.push({ hazard: "dark", why: "the night in the wilds" });
  if (area.kind === "room" && /reactor/i.test(area.name)) out.push({ hazard: "radiation", why: `the ${area.name.toLowerCase()}` });
  if (area.kind === "room" && wild && land === "ocean" && building && /^(wreck|ruin)$/.test(building.type) && !/hull breach|broken gate/i.test(area.name)) out.push({ hazard: "underwater", why: `${building.name} lies under the sea` });
  // (a place built under the sea is one bubble of air round its buildings, streets and all: nobody drowns within it, 2026-11-02, the user:
  // "Underwater settlements/districts should NOT cause players to drown when WITHIN the bubble of buildings". Only the sea itself, the wrecks and
  // ruins of the sea floor, has the hazard)
  return out;
}

// The uses of the rest of the equipment (2026-10-21), read from the text where it has a rule (gear.ts), named where the books give the
// item none (a bedroll, a mirror, a shovel: house rules where the game applies them)
function gearRole(item: GearFacts): GearUse | undefined {
  const name = item.name.toLowerCase();
  const category = item.equipmentCategory ?? "";
  const facts = { name: item.name, description: item.description };
  const text = gearText(facts);
  if (category === "Ammunition") {
    const cal = calibratorOf(facts);
    if (cal) return { kind: "calibrator", ...cal };
    const family = ammoItemFamily(item.name);
    return family ? { kind: "ammo", family, rider: ammoRider(facts) } : undefined;
  }
  if (category === "WeaponOrArmorAccessory") return { kind: "accessory", facts: accessoryOf(facts) };
  if (category === "Storage") return { kind: "container", ...(containerOf(facts) ?? {}) };
  if (category === "LifeSupport") {
    const suit = suitOf(facts);
    if (/suit$/.test(name) && suit) return { kind: "suit", suit };
    const air = airOf(facts);
    if (air) return { kind: "air", ...air };
    const food = foodOf(facts);
    if (food) return { kind: "food", ...food };
    if (/raft/.test(name)) return { kind: "camp", what: "raft" };
    if (/shelter/.test(name)) return { kind: "camp", what: "shelter" };
    return suit ? { kind: "suit", suit } : undefined;
  }
  if (category === "Clothing") {
    const style = /sunshades/.test(name) ? "sunshades" : /clandestine/.test(name) ? "clandestine" : /costume/.test(name) ? "costume" : /uniform/.test(name) ? "uniform" : /fine/.test(name) ? "fine" : /traveler/.test(name) ? "traveler" : "common";
    const box = containerOf(facts);
    return { kind: "clothing", style, ...(box?.hidden ? { pockets: { lb: box.hidden, dc: box.hiddenDc ?? 15 } } : {}) };
  }
  if (category === "Utility") {
    if (/bedroll/.test(name)) return { kind: "camp", what: "bedroll" };
    if (/blanket/.test(name)) return { kind: "camp", what: "blanket" };
    if (/tent/.test(name)) return { kind: "camp", what: "tent" };
    if (/chronometer/.test(name)) return { kind: "clock" };
    if (/fibercord/.test(name)) return { kind: "rope", feet: Number(name.match(/(\d+) ft/)?.[1] ?? 50) };
    const food = foodOf(facts);
    if (food) return { kind: "food", ...food };
    if (/fire extinguisher/.test(name)) return { kind: "extinguisher", uses: Number(text.match(/used (\d+) times/i)?.[1] ?? 5), cone: Number(text.match(/(\d+) foot cone/i)?.[1] ?? 15), dc: Number(text.match(/DC (\d+)/)?.[1] ?? 14) };
    const light = lightOf(facts);
    if (light) return { kind: "light", ...light };
    if (/grappling hook/.test(name)) return { kind: "grapple", feet: Number(text.match(/(\d+)-foot length/i)?.[1] ?? 50) };
    const generator = generatorOf(facts);
    if (generator) return { kind: "generator", ...generator };
    if (/hydrospanner|mess kit/.test(name)) return { kind: "tool" };
    if (/mirror/.test(name)) return { kind: "mirror" };
    if (/shovel/.test(name)) return { kind: "dig" };
    return undefined;
  }
  if (category === "DataRecordingAndStorage") {
    if (/datapad|wristpad/.test(name)) return { kind: "pad" };
    if (/stylus/.test(name)) return { kind: "stylus" };
    if (/holorecorder/.test(name)) return { kind: "record" };
    if (/code cylinder/.test(name)) return { kind: "access" };
    if (/focus generator/.test(name)) return { kind: "focus" };
    return undefined;
  }
  if (category === "Communications") {
    if (/commlink/.test(name)) return { kind: "call" };
    if (/holotrace/.test(name)) return { kind: "trace" };
    if (/translator|vocoder/.test(name)) return { kind: "translate", languages: Number(text.match(/between up to (\w+) languages/i)?.[1]?.replace(/^five$/i, "5").replace(/^fifteen$/i, "15") ?? 5) || 5 };
    if (/scrambler/.test(name)) return { kind: "scramble" };
    return undefined;
  }
  if (category === "Medical" && /prosthesis$/.test(name)) return { kind: "prosthesis", part: name.replace(/ prosthesis$/, "") };
  return undefined;
}

// A tool the character can have proficiency in: the equipment's kits and implements, a gaming set
// or an instrument. Gaming sets and instruments each have one tool entry in the tools data.
export interface ToolFacts {
  name: string;
  kind: "kit" | "implements" | "gaming" | "instrument";
  summary?: string;
  skills?: { skill: string[]; text: string }[];
  feature?: { name: string; text: string };
  activities?: { activity: string; dc: number | null }[];
  worksOn?: string;
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
// Gear that does a kit's work (house rule, 2026-10-21; the books give a hydrospanner and a mess kit no rules): a hydrospanner is a
// mechanic's kit, a mess kit a chef's kit, with the proficiency of that kit
export const KIT_STAND_IN: [RegExp, string][] = [[/^hydrospanner$/i, "Mechanic's kit"], [/^mess kit$/i, "Chef's kit"]];
export const kitAlias = (name: string) => KIT_STAND_IN.find(([re]) => re.test(name))?.[1] ?? name;
// The tool entry for an item the character carries (a Dejarik set is a gaming set)
export function toolFor(itemName: string, category: string | undefined, tools: ToolFacts[]): ToolFacts | undefined {
  if (category === "GamingSet") return tools.find((t) => t.kind === "gaming");
  if (category === "MusicalInstrument") return tools.find((t) => t.kind === "instrument");
  const wanted = squash(kitAlias(itemName));
  return tools.find((t) => squash(t.name) === wanted);
}

// Whether a character is trained with a tool (the tool itself, or its gaming set / instrument group)
export function toolTrained(character: { toolProficiencies?: string[] | null }, itemName: string, category?: string): boolean {
  const known = (character.toolProficiencies ?? []).map(squash);
  const wanted = squash(kitAlias(itemName));
  if (known.includes(wanted) || known.includes(squash(itemName))) return true;
  if (category === "GamingSet") return known.some((k) => /gamingset|dejarik|pazaak|sabacc|chancecubes|kirgatz|chattaragul/.test(k));
  if (category === "MusicalInstrument") return known.some((k) => /instrument|bandfill|horn|drum|fanfar|fizzz|flute|lute|mandoviol|ommni|shawm|traz|valahorn|xantha|slitherhorn/.test(k));
  return false;
}

// A tool's special use, as the game applies it: a die (its size is the proficiency bonus, twice
// that with expertise) added once before the next rest, to one thing. Read from the feature's text;
// uses the game cannot apply are kept as notes.
export interface Boon {
  tool: string;
  feature: string;
  kind: "attack" | "damage" | "ac" | "check" | "medpac" | "meal" | "repair" | "herbal" | "poison" | "note";
  die: number;
  text: string;
  // For a boon that belongs to one kind of weapon ("blaster", "vibroweapon", "lightweapon")
  weapon?: string;
}
export function boonOf(tool: Pick<ToolFacts, "name" | "feature">, proficiency: number, expertise = false): Boon | undefined {
  const feature = tool.feature;
  if (!feature) return undefined;
  const text = feature.text;
  const die = Math.max(2, expertise ? proficiency * 2 : proficiency);
  const base = { tool: tool.name, feature: feature.name, die, text };
  const weapon = /lightweapon|focus generator/i.test(text) ? "lightweapon" : /blaster or vibroweapon/i.test(text) ? "blaster or vibroweapon" : /vibroweapon/i.test(text) ? "vibroweapon" : undefined;
  if (/bonus to AC against one attack/i.test(text)) return { ...base, kind: "ac" };
  if (/bonus to one (?:weapon attack|force attack|attack roll)/i.test(text)) return { ...base, kind: "attack", weapon };
  if (/bonus to one weapon damage roll|bonus to one force damage/i.test(text)) return { ...base, kind: "damage", weapon };
  if (/Hone Blade|extra damage equal to your Intelligence modifier/i.test(`${feature.name} ${text}`)) return { ...base, kind: "damage", weapon: "vibroweapon", die: 0 };
  if (/bonus to one check you make with the instrument/i.test(text)) return { ...base, kind: "check" };
  if (/medpac is consumed/i.test(text)) return { ...base, kind: "medpac" };
  if (/prepare a tasty meal|prepare and serve a meal/i.test(text)) return { ...base, kind: "meal" };
  if (/for each Hit Die the droid spends/i.test(text)) return { ...base, kind: "repair" };
  if (/remove one poison or disease/i.test(text)) return { ...base, kind: "herbal" };
  if (/dose of poison/i.test(text)) return { ...base, kind: "poison" };
  return { ...base, kind: "note", die: 0 };
}

// The condition names an explosive's text can put on a creature, as the conditions data has them
export const EXPLOSIVE_CONDITION_ROUNDS = 10; // "for 1 minute"

// ---------------------------------------------------------------------------------------------
// Gambling (Wretched Hives, "Gambling (Uptime)"): five checks, against the house at a fixed DC or
// against an opponent in a contest of three approaches that beat each other in a circle.
// ---------------------------------------------------------------------------------------------

export type GambleApproach = "deception" | "game" | "insight";
export const GAMBLE_ROUNDS = 5;
export const GAMBLE_HOUSE_DC = 20;
export const GAMBLE_STAKE: [number, number] = [20, 2000];

// The mode of a roll for a player's approach against an opponent's (-1 disadvantage, 0 straight, 1 advantage)
export function gambleMode(mine: GambleApproach, theirs: GambleApproach): number {
  if (mine === theirs) return 0;
  const beats: Record<GambleApproach, GambleApproach> = { deception: "game", game: "insight", insight: "deception" };
  return beats[mine] === theirs ? 1 : -1;
}
export function gambleResult(successes: number, stake: number): { change: number; debt: number; text: string } {
  if (successes <= 0) return { change: -stake, debt: stake, text: "You lose your entire stake, and accrue a debt equal to that amount." };
  if (successes === 1) return { change: -stake, debt: 0, text: "You lose your entire stake." };
  if (successes === 2) return { change: -Math.floor(stake / 2), debt: 0, text: "You lose half your stake." };
  if (successes === 3) return { change: 0, debt: 0, text: "You break even. Not bad." };
  if (successes === 4) return { change: stake, debt: 0, text: "You win an amount equal to your stake." };
  return { change: stake * 3, debt: 0, text: "You win an amount equal to three times your stake." };
}
// The chance that a round draws attention (10% for each success, Wretched Hives)
export const GAMBLE_COMPLICATION = 0.1;
export const GAMBLE_COMPLICATIONS = [
  "You are accused of cheating. You decide whether you did cheat or were framed.",
  "The town guards raid the gambling hall.",
  "A noble in town loses badly to you and loudly vows to get revenge.",
  "You won a sum from a low-ranking member of a nefarious guild, and the guild wants its money back.",
  "A local crime boss insists you start frequenting their gambling parlor, and no others.",
  "A high-stakes gambler insists that you take part in a game.",
];

// ---------------------------------------------------------------------------------------------
// Companions: the people and creatures that go along with the party. Each comes from a stat block
// of the rules data, so it fights with the numbers printed there.
//   hireling  a mercenary, bounty hunter or pilot, paid by the day (house rule: the books give no wages)
//   freed     someone set free from bonds, who chose to follow the party
//   droid     a disabled enemy droid mended and put under a restraining bolt, or reprogrammed
//   beast     a creature gentled with Animal Handling, or a mount bought in a market
//   character another of the user's characters, brought along as they stand on their sheet
// ---------------------------------------------------------------------------------------------

export type CompanionKind = "hireling" | "freed" | "droid" | "beast" | "character";

export interface Companion {
  id: string;
  name: string;
  kind: CompanionKind;
  statBlock?: string;
  species?: string;
  role: string;
  size?: string;
  creature?: string;
  armorClass: number;
  maxHp: number;
  hp: number;
  attack?: Occupant["attack"];
  profile?: StatProfile;
  speed: number;
  saves?: Record<string, number>;
  cr?: string;
  xp?: number;
  loadout: string[];
  // Credits a day (house rule)
  wage: number;
  // Can be ridden: a beast of a size that carries a rider
  mount?: boolean;
  // The restraining bolt on a droid (its grade), or "reprogrammed"
  bolt?: string;
  // The minute of the clock they joined, and how they came to
  joined: number;
  how?: string;
  // A droid's customizations fitted, the slots its motor supports, and the armor class and speed
  // it had before any (house rule: plating sets a base, so they are worked out from these)
  custom?: string[];
  motor?: number;
  stock?: { armorClass: number; speed: number };
  // What has been loaded onto them to carry (item names, one entry each, as the character's equipment): it does not count toward the
  // character's load, and cannot be used until it is taken back
  pack?: string[];
  // The party's level when it joined, and what growing with the party has added since (seasonCompanion)
  joinedLevel?: number;
  grown?: { levels: number; hp: number; bonus: number };
}

// ---- Companions grow with the party (2026-12-24, house rule: the books give hirelings, freed captives and droids no levels). For each level the party gains
// after one joins (`joinedLevel`, the party's level then; one saved before this is counted from the level it is first seen at): hit points up by a tenth of what
// it had on joining (3 at least), and every fourth level +1 to its attacks and to the DCs of the saves they force (proficiency's pace). `grown` is what has
// been added so far, so growing again adds only the difference. Beasts follow and do not fight: they do not grow.
export const SEASON = { hpShare: 0.1, hpLeast: 3, bonusEvery: 4 };
export function seasonCompanion(c: Companion, partyLevel: number): Companion {
  if (c.kind === "beast") return c;
  const joinedLevel = c.joinedLevel ?? partyLevel;
  const levels = Math.max(0, partyLevel - joinedLevel);
  const was = c.grown ?? { levels: 0, hp: 0, bonus: 0 };
  const baseHp = c.maxHp - was.hp;
  const hp = levels * Math.max(SEASON.hpLeast, Math.round(baseHp * SEASON.hpShare));
  const bonus = Math.floor(levels / SEASON.bonusEvery);
  if (c.joinedLevel === joinedLevel && levels === was.levels && hp === was.hp && bonus === was.bonus) return c;
  const dHp = hp - was.hp;
  const dBonus = bonus - was.bonus;
  const lift = <T extends { bonus: number; save?: { dc: number } }>(a: T): T => ({ ...a, bonus: a.bonus + dBonus, ...(a.save ? { save: { ...a.save, dc: a.save.dc + dBonus } } : {}) });
  return {
    ...c,
    joinedLevel,
    grown: { levels, hp, bonus },
    maxHp: c.maxHp + dHp,
    hp: Math.max(0, Math.min(c.maxHp + dHp, c.hp + Math.max(0, dHp))),
    ...(dBonus && c.attack ? { attack: { ...c.attack, bonus: c.attack.bonus + dBonus } } : {}),
    ...(dBonus && c.profile ? { profile: { ...c.profile, attacks: c.profile.attacks.map(lift) } } : {}),
  };
}

export const COMPANION_LIMIT = 4;
// Beasts are not companions (2026-10-26, the user: "beasts should NOT be party members, they should follow"): they follow the party, can
// be ridden and loaded, and keep out of fights. House rule: four at most, as companions.
export const BEAST_LIMIT = 4;

// What a companion or a beast can carry, in pounds (house rule, after the Player's Handbook's Lifting and Carrying): the mount table's
// capacity where the book gives one (transport.json), else a Strength score of 10 + twice the stat block's Strength save, times 15,
// doubled for each size above Medium (the book's Size and Strength); a beast that can be ridden carries as one size larger (house rule:
// it is built to bear a load)
export function carryingCapacity(c: Pick<Companion, "name" | "kind" | "size" | "saves" | "mount">, mounts: { name: string; capacity?: string | number }[] = []): number {
  const listed = mounts.find((m) => m.name.toLowerCase() === c.name.toLowerCase())?.capacity;
  const book = Number(String(listed ?? "").replace(/[^\d.]/g, ""));
  if (book) return book;
  const SIZES = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];
  const FACTOR = [0.5, 1, 1, 2, 4, 8];
  const at = Math.max(0, SIZES.indexOf(c.size ?? "Medium"));
  const size = FACTOR[Math.min(FACTOR.length - 1, at + (c.kind === "beast" && c.mount ? 1 : 0))] ?? 1;
  return Math.round((10 + 2 * (c.saves?.strength ?? 0)) * 15 * size);
}

// Carts (2026-10-26, the user: "The hover cart needs a physical entity that players or party members can push/pull"). A hovercart (the
// Expanded Content's: "a speed of 30 feet and can store 2,000 lb.") is not carried in the pack: it hovers on the map beside whoever
// handles it, pushed ahead of them or pulled behind, and holds what is loaded into it. House rules: someone of the party has to push
// or pull it (the character, a companion or a beast; a beast pulls); it goes where they go, and with the party on any ride; left parked,
// it stays where it was left, with what is in it, until someone takes it again.
export interface Cart {
  id: string;
  name: string;
  // What is loaded into it, by item name
  pack: string[];
  // Who pushes or pulls it ("me" for the character, else a companion's or a beast's id); none while it is parked
  handler?: string | null;
  mode: "push" | "pull";
  // Where it was left: the area and the square of the map (the building's plan, as the party's feet)
  parked?: { areaId: string; x: number; y: number } | null;
}
// What a cart holds, from the item's text ("can store 2,000 lb.")
export const cartCapacity = (description = "", fallback = 2000): number => {
  const m = description.match(/store\s+([\d,]+)\s*lb/i);
  return m ? Number(m[1].replace(/,/g, "")) : fallback;
};
// The items of a pack that are carts (they are taken out of the pack and set on the map)
export const isCartItem = (name: string) => /^hovercart\b/i.test(name);
// A cart's handler, if they are still with the party (else the character takes it over)
export function cartHandler(cart: Cart, present: { id: string; kind?: string; hp?: number }[]): string {
  if (!cart.handler || cart.handler === "me") return "me";
  return present.some((c) => c.id === cart.handler && (c.hp ?? 1) > 0) ? cart.handler : "me";
}

// A hostile site that can be claimed as a base (bases.ts): a building whose kind houses enemies (a hideout, a camp, a cave, a ruin, a
// wreck, a sewer), once none of them is left standing in it (house rule)
export function claimableSite(world: World, buildingId: string): { ok: boolean; why?: string } {
  const building = world.areas[buildingId];
  if (!building || building.kind !== "building") return { ok: false, why: "Only a building can be claimed." };
  if (!BUILDINGS[building.type]?.hostile) return { ok: false, why: `A ${building.type} is not a hostile site: pitch a camp instead.` };
  const standing = [building, ...childrenOf(world, buildingId)].flatMap((a) => a.occupants).filter((o) => o.disposition === "hostile" && (o.hitPoints ?? 1) > 0 && !o.captive && !o.disabled);
  if (standing.length) return { ok: false, why: `${standing.reduce((n, o) => n + (o.count ?? 1), 0)} of its holders still stand in it.` };
  return { ok: true };
}

// House rule: a share of what a creature is worth in experience, for each day of its service.
// CR 1/8 and 1/2 cost 10 credits a day, CR 1 20, CR 2 45, CR 5 180.
export const wageFor = (xp = 50) => Math.max(10, Math.round(xp / 10));
// House rule: a signing fee of five days' wages, 5% less for each step of goodwill
export const hireFee = (xp = 50, attitude = 0) => Math.max(0, Math.round(wageFor(xp) * 5 * (1 - 0.05 * attitude)));

// The roles that are for hire (house rule): those whose trade is going where the work is
export const HIRE_ROLES = ["bounty hunter", "smuggler", "pilot for hire", "mercenary"];
export const canHire = (o: Occupant) => HIRE_ROLES.includes(o.role) && o.disposition !== "hostile" && !!o.hitPoints && !o.captive && !o.disabled;

// A beast that can be ridden: one of the book's mounts, or any beast big enough to carry a rider
export function carriesRider(creature: { name?: string; size?: string }, mounts: { name: string }[] = []): boolean {
  const name = (creature.name ?? "").toLowerCase();
  return /large|huge|gargantuan/i.test(creature.size ?? "") || mounts.some((m) => name.includes(m.name.toLowerCase()));
}

// One of a group of occupants, as a companion
export function companionFrom(o: Occupant, kind: CompanionKind, joined: number, id: string, extra: Partial<Companion> = {}, mounts: { name: string }[] = []): Companion {
  const hurt = o.wounds?.[0];
  return {
    id,
    name: o.name,
    kind,
    statBlock: o.statBlock,
    species: o.species,
    role: o.role,
    size: o.size,
    creature: o.creature,
    armorClass: o.armorClass ?? 10,
    maxHp: o.hitPoints ?? 4,
    hp: Math.max(1, Math.min(o.hitPoints ?? 4, hurt ?? o.hitPoints ?? 4)),
    attack: o.attack,
    profile: o.profile,
    speed: o.speed || 30,
    saves: o.saves,
    cr: o.cr,
    xp: o.xp,
    loadout: [...o.loadout],
    wage: kind === "hireling" ? wageFor(o.xp) : 0,
    mount: kind === "beast" && carriesRider(o, mounts),
    joined,
    ...extra,
  };
}

// Bonds on a captive, and how to be rid of them (house rule: the books give the DCs of locks, 15
// for a moderate one, and of reprogramming a security routine, 20)
export interface Captive {
  restraint: "shackles" | "collar" | "cell";
  dc: number;
}
export const FREEING: Record<Captive["restraint"], { label: string; tools: string[]; ability: string[]; skill?: string }> = {
  shackles: { label: "Open the shackles", tools: ["Security kit"], ability: ["dexterity", "intelligence"] },
  cell: { label: "Pick the cell's lock", tools: ["Security kit"], ability: ["dexterity", "intelligence"] },
  collar: { label: "Slice the collar's lock", tools: ["Slicer's kit"], ability: ["intelligence"] },
};

// ---------------------------------------------------------------------------------------------
// Cells (house rule; the books give the DCs of locks and chains: 15 for a moderate lock, 20 for a stronger one). Those who are
// held are held in a holding cell or slave pen of the room, a barred and locked piece of it, with the bonds of their own inside:
// the cell has to be opened before they can be reached (its lock picked or sliced, the door broken down, or every cell of the
// block opened from the guard console), and then their shackles or collar dealt with as before. A prisoner in a cell with
// no bonds but the cell (restraint "cell") is free once it is open. Rooms made before cells have none: their captives are freed
// as they always were.
// ---------------------------------------------------------------------------------------------

export const CELL_LOCK_DC = 15;
export const isCellAsset = (a: Pick<RoomAsset, "kind" | "name">) => a.kind === "furniture" && /^(holding cell|slave pen)$/i.test(a.name);
export const cellOpen = (a: Pick<RoomAsset, "cell">) => !!a.cell?.open;
export const cellDC = (a: Pick<RoomAsset, "cell">) => a.cell?.dc ?? CELL_LOCK_DC;

// The cell a captive is held in: the captives of a room are shared out round its cells by order of their ids
export function cellOf(room: Pick<Area, "layout" | "occupants">, o: Pick<Occupant, "id" | "captive">): RoomAsset | undefined {
  if (!o.captive || !room.layout) return undefined;
  const cells = room.layout.assets.filter(isCellAsset).sort((a, b) => a.id.localeCompare(b.id));
  if (!cells.length) return undefined;
  const held = room.occupants.filter((x) => x.captive).sort((a, b) => a.id.localeCompare(b.id));
  return cells[Math.max(0, held.findIndex((x) => x.id === o.id)) % cells.length];
}

// Opens a cell (or, with no id, every cell of the room: the guard console)
export function openCells(world: World, roomId: string, assetId?: string): World {
  const room = world.areas[roomId];
  if (!room?.layout) return world;
  const assets = room.layout.assets.map((a) => (isCellAsset(a) && (!assetId || a.id === assetId) ? { ...a, cell: { dc: cellDC(a), open: true } } : a));
  return { ...world, areas: { ...world.areas, [roomId]: { ...room, layout: { ...room.layout, assets } } } };
}

// Whether the captive can be reached: no cell to open (a room made before them), or it is open
export const reachable = (room: Pick<Area, "layout" | "occupants">, o: Pick<Occupant, "id" | "captive">): boolean => {
  const cell = cellOf(room, o);
  return !cell || cellOpen(cell);
};

// ---------------------------------------------------------------------------------------------
// Shops by day and by night (house rule: the books give shops no stock to steal and no alarms). What a shop has for sale is
// on the pieces of its sales floor (shelves, racks, cases, bins), dealt out from its trader's stock for the day (stockOf); a
// piece behind glass or a lock (case, weapon rack, cabinet) is picked first. By day the shopkeeper is at the counter and watches:
// taking a piece of stock is Dexterity (Sleight of Hand) against their passive Perception, and seen, they hit the panic
// button and the law is on its way at once. Taken unseen, the missing item is found when the stock is counted before closing,
// and reported then. By night the shop is shut, its door locked and its alarm armed (a sensor on the door, another on the
// stock) in a place that has law at all: the sensors are disabled from the shop's alarm panel, or at the door while the lock is
// picked, (Intelligence against 12 + the law; a security or slicer's kit helps) until the morning's opening, or the alarm rings
// through to the garrison. A camera records what is done in front of it (see camerasIn) unless it is looped.
// ---------------------------------------------------------------------------------------------

export const STOCK_PIECES = /^(goods shelf|produce bin|cloth bolts|weapon rack|armor stand|display case|droid parts shelf|holo display|medical cabinet|herb rack|clothing rack|curio shelf|statuette plinth|instrument rack|wares rack|display shelf|display table|starship part)$/i;
export const LOCKED_PIECES = /^(display case|weapon rack|medical cabinet|holo display)$/i;
export const STOCK_LOCK_DC = 15;
export const stockPieces = (room: Pick<Area, "layout">): RoomAsset[] => (room.layout?.assets ?? []).filter((a) => a.kind === "furniture" && STOCK_PIECES.test(a.name)).sort((a, b) => a.id.localeCompare(b.id));

// The trader's stock dealt out round the pieces of the sales floor (the same every time for the same lines)
export function shelfStock(room: Pick<Area, "layout">, lines: TradeLine[]): Record<string, TradeLine[]> {
  const pieces = stockPieces(room);
  const out: Record<string, TradeLine[]> = Object.fromEntries(pieces.map((a) => [a.id, [] as TradeLine[]]));
  if (pieces.length) lines.forEach((line, i) => out[pieces[i % pieces.length].id].push(line));
  return out;
}

// The minute a shop next opens
export function nextOpening(type: string, minutes: number): number {
  const from = (OPENING[type] ?? [8, 20])[0] % 24;
  const today = Math.floor(minutes / DAY) * DAY + from * 60;
  return today > minutes ? today : today + DAY;
}

// Whether a shop's alarm is armed: shut for the night, in a place that has some law, and not disabled since
export function shopArmed(world: World, buildingId: string, minutes: number): boolean {
  const b = world.areas[buildingId];
  if (!b || b.kind !== "building" || !LOCKED_AT_NIGHT.includes(b.type) || openAt(b.type, minutes) || lawAt(world, buildingId) < 1) return false;
  return !(b.disarmedUntil && b.disarmedUntil > minutes);
}
export const disarmDC = (world: World, buildingId: string) => 12 + lawAt(world, buildingId);
export function disarmShop(world: World, buildingId: string, minutes: number): World {
  const b = world.areas[buildingId];
  return b ? { ...world, areas: { ...world.areas, [buildingId]: { ...b, disarmedUntil: nextOpening(b.type, minutes) } } } : world;
}
// The alarm goes up in the shop: its building is on alarm, and the garrison is told at once
export function tripShopAlarm(world: World, buildingId: string, areaId: string, crime: Crime, now: number): World {
  const b = world.areas[buildingId];
  const raised = b ? { ...world, areas: { ...world.areas, [buildingId]: { ...b, alarm: true } } } : world;
  return reportCrime(raised, areaId, crime, now, "alarm");
}

// A theft nobody saw: the shopkeeper finds out when the stock is counted, ten minutes before closing (or ten minutes on, if it is
// near closing already)
export interface Discovery {
  area: string;
  shop: string;
  due: number;
  items: number;
}
export function noteTheft(world: World, shopId: string, roomId: string, now: number, items = 1): World {
  const b = world.areas[shopId];
  if (!b) return world;
  const [, to] = OPENING[b.type] ?? [8, 20];
  const closing = Math.floor(now / DAY) * DAY + to * 60;
  // (a shop that is shut: found when the keeper opens in the morning and sees the empty place on the shelf)
  const due = !openAt(b.type, now) ? nextOpening(b.type, now) + 20 : closing - 10 > now + 10 ? closing - 10 : now + 10;
  const list = world.discoveries ?? [];
  const prior = list.find((d) => d.shop === shopId && d.due >= now);
  return { ...world, discoveries: prior ? list.map((d) => (d === prior ? { ...d, items: d.items + items } : d)) : [...list, { area: roomId, shop: shopId, due, items }] };
}
// Counts the stock of every shop whose time has come: a loss is reported as a theft, by a witness (the shopkeeper, who calls it in or
// walks to the garrison)
export function advanceDiscoveries(world: World, now: number): World {
  const list = world.discoveries ?? [];
  const due = list.filter((d) => d.due <= now);
  if (!due.length) return world;
  let next: World = { ...world, discoveries: list.filter((d) => d.due > now) };
  for (const d of due) next = reportCrime(next, d.area, "theft", d.due, "witness");
  return next;
}

// A Challenge Rating as a number ("1/2" is 0.5)
export const crOf = (o: Pick<Occupant, "cr">): number => {
  const text = String(o.cr ?? "0");
  if (text.includes("/")) {
    const [a, b] = text.split("/").map(Number);
    return b ? a / b : 0;
  }
  return Number(text) || 0;
};
// Wisdom (Animal Handling) to gentle a wild creature (house rule): 10 + its Challenge Rating
// rounded up, 2 less when it is hurt. The most a character of a level can manage is a creature of
// Challenge Rating level + 2.
export const gentleDC = (o: Pick<Occupant, "cr">, hurt: boolean): number => 10 + Math.ceil(crOf(o)) + (hurt ? -2 : 0);
export const gentleLimit = (level: number) => level + 2;

// Disabled droids: after a fight a droid is not destroyed but powered down. It can be stabilized,
// mended, and put under a restraining bolt or reprogrammed (Restraining bolt, Repair kit and Emergency battery items; Slicer's kit).
export const isDroid = (o: Pick<Occupant, "creature" | "name">) => /droid/i.test(o.creature ?? "") || /\bdroid\b/i.test(o.name);
export const repairDC = (o: Pick<Occupant, "cr">) => 10 + Math.max(0, Math.ceil(crOf(o)));
// Reprogramming a droid that is not under a bolt: "reprogram a security routine" is DC 20 (Slicer's kit)
export const reprogramDC = (o: Pick<Occupant, "cr">) => 20 + (crOf(o) >= 5 ? 2 : 0);

// ---------------------------------------------------------------------------------------------
// Ground transport. Routes between settlements give their length in kilometres. The party can go
// on foot at the Player's Handbook travel pace (3 miles an hour, 8 hours a day), on a mount at its
// speed in feet / 10 miles an hour (the same scale: 30 ft. is 3 mph), in a speeder of its own at
// the miles an hour of the Expanded Content's Vehicles table, or in a hired ride (house rule: the
// books price no fares).
// ---------------------------------------------------------------------------------------------

export const KM_PER_MILE = 1.609;
export interface Transport {
  mounts: { name: string; cost: number; speed: number; capacity: number }[];
  vehicles: { name: string; cost: number; mph: number }[];
  pace: { pace: string; feetPerMinute: number; milesPerHour: number; milesPerDay: number; effect: string }[];
}
export interface Vehicle {
  id: string;
  name: string;
  // The kind in the Vehicles table: Airspeeder, Landspeeder or Speederbike
  model: string;
  mph: number;
  value: number;
  status: "parked" | "wrecked";
  owner: string;
  // House rule: the Vehicles table has no seats
  seats: number;
  // Its make's look (`VEHICLE_MAKES`), for the map; none for one made before makes
  look?: string;
  // Belongs to the people of the settlement, not to an enemy: taking it is theft
  civil?: boolean;
}
export interface PartyVehicle extends Vehicle {
  // The settlement it is parked at
  areaId: string;
  // A water craft: the square of the place where it was moored ("Over the water"), cleared when it goes elsewhere
  berth?: { x: number; y: number };
}
export const SEATS: Record<string, number> = { Speederbike: 2, Airspeeder: 4, Landspeeder: 6 };

export const kmOf = (travel = ""): number | undefined => {
  const m = travel.match(/(\d+(?:\.\d+)?)\s*km\b/i);
  return m ? Number(m[1]) : undefined;
};

// Hours and nights: a day's travel is 8 hours at the Player's Handbook pace, and the other 16 are rest
export function journeyMinutes(travelHours: number): number {
  const nights = Math.max(0, Math.ceil(travelHours / 8) - 1);
  return Math.max(1, Math.round((travelHours + nights * 16) * 60));
}

export interface Ride {
  id: string;
  label: string;
  minutes: number;
  fare: number;
  // A party vehicle flown by the party itself, in 3D, between settlements (see pilotMinutes)
  pilot?: boolean;
  // The party vehicle or mount used
  vehicleId?: string;
  mountId?: string;
  // Why it cannot be used just now
  blocked?: string;
}

// `waterway`: the way is over open sea (no foot, beast or speeder of the land crosses it) or a swamp's channels (a water craft may go by them);
// without one a water craft has no water to go on ("Over the water", house rules)
export function groundRides(args: { km: number; vehicles: PartyVehicle[]; companions: Companion[]; riders: number; transport: Transport; hire?: boolean | "remote"; transit?: boolean; waterway?: "sea" | "marsh" }): Ride[] {
  const { km, vehicles, companions, riders, transport } = args;
  const rides: Ride[] = [];
  const sea = args.waterway === "sea";
  const overSea = sea ? { blocked: "open sea: a water craft or a water taxi (house rule)" } : {};
  const pace = transport.pace.find((p) => p.pace === "Normal")?.milesPerHour ?? 3;
  rides.push({ id: "foot", label: "On foot", minutes: journeyMinutes(km / (pace * KM_PER_MILE)), fare: 0, ...overSea });
  const mounts = companions.filter((c) => c.mount && c.hp > 0);
  mounts.forEach((mount, i) => {
    // 30 ft. a round is the walking pace of 3 miles an hour, so a speed of N feet is N / 10 mph
    const mph = Math.max(1, mount.speed / 10);
    const twin = mounts.filter((m) => m.name === mount.name).length > 1;
    rides.push({ id: `mount-${mount.id}`, label: `Riding ${mount.name}${twin ? ` (${mount.hp}/${mount.maxHp} hp)` : ""}`, minutes: journeyMinutes(km / (mph * KM_PER_MILE)), fare: 0, mountId: mount.id, ...overSea });
  });
  for (const v of vehicles) {
    const blocked = v.status === "wrecked" ? "wrecked: needs repair" : riders > v.seats ? `seats ${v.seats}, party of ${riders}` : sea && !isWaterCraft(v) ? "a speeder of the land does not cross open sea (house rule)" : !args.waterway && isWaterCraft(v) ? "a water craft: no water on this route" : undefined;
    rides.push({ id: `vehicle-${v.id}`, label: v.name, minutes: Math.max(5, Math.round((km / (v.mph * KM_PER_MILE)) * 60)), fare: 0, vehicleId: v.id, ...(blocked ? { blocked } : {}) });
  }
  if (args.hire) {
    const mph = transport.vehicles.find((v) => v.name === "Landspeeder")?.mph ?? 220;
    // House rule: a town's cab or a village's hauler. The hauler (outposts, villages) is dearer and
    // slower to find, 2 credits + 1 per 10 km in a town and double that out in the sticks
    const remote = args.hire === "remote";
    rides.push({ id: "hired", label: sea ? "Water taxi" : remote ? "Hired hauler" : "Hired ride", minutes: Math.max(10, Math.round((km / (mph * KM_PER_MILE)) * 60) + (remote ? 40 : 10)), fare: (2 + Math.ceil(km / 10)) * (remote ? 2 : 1) });
  }
  // The transit line between two hubs: a fast mass-transit train that anyone may take, at a fare
  // far under a hired ride's (house rule: the books price no fares)
  if (args.transit) rides.push({ id: "transit", label: "Transit line", minutes: Math.max(10, Math.round((km / (180 * KM_PER_MILE)) * 60) + 15), fare: 2 + Math.ceil(km / 12) });
  return rides;
}

// Who runs a ride for hire: only places with a port or a town's worth of traffic (house rule)
export const hasRidesForHire = (world: World, settlementId: string): false | true | "remote" => {
  const s = world.areas[settlementId];
  if (!s || s.kind !== "settlement") return false;
  if (["city", "town", "station"].includes(s.type)) return true;
  return ["outpost", "village"].includes(s.type) ? "remote" : false;
};

// The vehicle a model name stands for (74-Z Speeder Bike is a speederbike)
export function modelOf(name: string, vehicles: Transport["vehicles"]): Transport["vehicles"][number] | undefined {
  const n = name.toLowerCase();
  if (/bike/.test(n)) return vehicles.find((v) => /bike/i.test(v.name));
  return vehicles.find((v) => n.includes(v.name.toLowerCase()));
}

// Makes of speeder (2026-10-26, the user: "extend the vehicles to include other types of star wars machines", from the films and the
// live-action and animated series). House rule: the Expanded Content's Vehicles table prices three classes (Airspeeder, Landspeeder,
// Speederbike: cost and mph); each make here is a name and a look of one class, at that class's price and speed, with seats of its own
// (the table has none). Where a make belongs to a kind of world or a side it is only found there (a snowspeeder on ice, a cloud car over
// gas giants and oceans, a skiff in the deserts; the Empire's and the Republic's own machines are prizes taken from their garrisons and
// posts, never sold). `look` names its model on the map (models.tsx `SpeederModel`).
export interface VehicleMake {
  name: string;
  model: "Speederbike" | "Landspeeder" | "Airspeeder";
  look: string;
  seats: number;
  // Where it is seen (planet types), and whether a shop sells it (military makes are only taken)
  worlds?: string[];
  military?: boolean;
  from: string;
}
export const VEHICLE_MAKES: VehicleMake[] = [
  { name: "74-Z speeder bike", model: "Speederbike", look: "74z", seats: 2, military: true, from: "Return of the Jedi" },
  { name: "Speederbike", model: "Speederbike", look: "74z", seats: 2, from: "the Vehicles table" },
  { name: "Swoop bike", model: "Speederbike", look: "swoop", seats: 1, from: "Solo, The Clone Wars" },
  { name: "BARC speeder", model: "Speederbike", look: "barc", seats: 2, military: true, from: "Revenge of the Sith, The Clone Wars" },
  { name: "614-AvA speeder bike", model: "Speederbike", look: "ava", seats: 1, military: true, from: "Rebels, The Mandalorian, Andor" },
  { name: "X-34 landspeeder", model: "Landspeeder", look: "x34", seats: 2, from: "A New Hope" },
  { name: "Landspeeder", model: "Landspeeder", look: "x34", seats: 6, from: "the Vehicles table" },
  { name: "V-35 Courier", model: "Landspeeder", look: "v35", seats: 4, from: "A New Hope" },
  { name: "Flash speeder", model: "Landspeeder", look: "flash", seats: 2, from: "The Phantom Menace" },
  { name: "Bantha-II cargo skiff", model: "Landspeeder", look: "skiff", seats: 12, worlds: ["desert", "barren", "volcanic"], from: "Return of the Jedi, The Book of Boba Fett" },
  { name: "Imperial troop transport", model: "Landspeeder", look: "itt", seats: 8, military: true, from: "Rebels" },
  { name: "Airspeeder", model: "Airspeeder", look: "air", seats: 4, from: "the Vehicles table" },
  { name: "T-47 snowspeeder", model: "Airspeeder", look: "t47", seats: 2, worlds: ["ice", "temperate", "barren"], from: "The Empire Strikes Back" },
  { name: "Storm IV cloud car", model: "Airspeeder", look: "cloudcar", seats: 2, worlds: ["gas giant", "ocean", "urban"], from: "The Empire Strikes Back" },
  { name: "Koro-2 airspeeder", model: "Airspeeder", look: "koro", seats: 1, worlds: ["urban", "temperate", "ocean", "forest", "jungle"], from: "Attack of the Clones" },
  { name: "XJ-6 airspeeder", model: "Airspeeder", look: "xj6", seats: 2, worlds: ["urban"], from: "Attack of the Clones" },
  // Water craft (2026-10-30, the user: "water and subaquatic transports"; house rule: the books price no boat, so a craft that skims the
  // water is priced and paced as a speeder bike and a submersible as a landspeeder; only sold on ocean and swamp worlds)
  { name: "Gungan bongo", model: "Landspeeder", look: "bongo", seats: 3, worlds: ["ocean", "swamp"], from: "The Phantom Menace" },
  { name: "Aquadon submersible", model: "Landspeeder", look: "aquadon", seats: 4, worlds: ["ocean"], from: "house rule" },
  { name: "Hydrospeeder", model: "Speederbike", look: "hydro", seats: 2, worlds: ["ocean", "swamp"], from: "house rule" },
];
// The makes that go on and under the water (house rule): on a world of the sea they cross it, and a submersible goes under it
export const WATER_LOOKS = new Set(["bongo", "aquadon", "hydro"]);
export const SUBMERSIBLE_LOOKS = new Set(["bongo", "aquadon"]);
export const makeOf = (name = ""): VehicleMake | undefined => {
  const n = name.toLowerCase();
  return VEHICLE_MAKES.find((m) => m.name.toLowerCase() === n) ?? VEHICLE_MAKES.find((m) => n.includes(m.name.toLowerCase()) && m.name.length > 10);
};
// The makes a dealer on a world of this type sells
export const makesSold = (planetType = ""): VehicleMake[] => VEHICLE_MAKES.filter((m) => !m.military && (!m.worlds || m.worlds.includes(planetType)) && m.name !== m.model);
// A make for a vehicle of a class, picked by a number (a hash of its id, so that a world's dice are not drawn again)
export function makeFor(model: string, pick: number, planetType = "", military = false): VehicleMake | undefined {
  const pool = VEHICLE_MAKES.filter((m) => m.model === model && m.name !== m.model && !!m.military === military && (!m.worlds || m.worlds.includes(planetType)));
  return pool.length ? pool[Math.abs(pick) % pool.length] : undefined;
}

// The line of goods each shop sells (a WARES key)
export const SHOP_TRADE: Record<string, string> = {
  "general store": "general", armsmith: "arms", "tech shop": "tech", apothecary: "medical", outfitter: "outfit", "curio shop": "leisure",
  pawnshop: "general", cookshop: "bar", "scrap dealer": "tech", junkyard: "tech", shipyard: "spacer",
};

// Who runs a speeder lot or a stable (life 5): the shopfront of a city's or town's workshop sells
// speeders; one stall in two of a town's or outpost's market, on a world that is not paved over, sells mounts
export function dealerTrade(world: World, building: Area, room: Area, r: Random): string | undefined {
  const settlement = ancestor(world, room.id, "settlement");
  const planet = ancestor(world, room.id, "planet");
  if (!settlement) return undefined;
  // Each shop keeps its own line of goods
  if (SHOP_TRADE[building.type] && /sales floor|upgrade showroom|repair counter|dispensary|tailor/i.test(room.name)) return SHOP_TRADE[building.type];
  if (building.type === "workshop" && /shopfront/i.test(room.name) && ["city", "town", "station"].includes(settlement.type)) return "vehicles";
  if (building.type === "vehicle dealer" && /showroom/i.test(room.name)) return "vehicles";
  if (building.type === "droid dealer" && /showroom|repair bay/i.test(room.name)) return "droids";
  // The dealer of a scrapyard sells salvage (and ship parts where there is a port)
  if (["junkyard", "scrap dealer"].includes(building.type) && /dealer|scrap gate|scrapyard|lean-to/i.test(room.name)) return "salvage";
  if (building.type === "market" && /stalls/i.test(room.name) && ["town", "outpost", "village"].includes(settlement.type) && !["urban", "gas giant"].includes(planet?.type ?? "") && hashOf(room.id) % 2 === 0) return "mounts";
  return undefined;
}

// People held in bonds, for freeing (house rule; see Captive). Each is someone of the planet's peoples.
export function captivesOf(ctx: Context, room: Area, building: Area, speciesNames: string[]): Occupant[] {
  const r = ctx.random;
  const pool = ctx.catalog.monsters.filter((m) => isType(m, /humanoid|human/i) && m.experiencePoints <= 200 && !/trooper|guard|champion|officer|inquisitor|hutt|kolkpravis|trandoshan|tusken|admiral|crime lord|wrestler|gorax|navy|death|purge|isb/i.test(m.name));
  if (!pool.length) return [];
  return Array.from({ length: r.int(1, 3) }, () => {
    const restraint: Captive["restraint"] = building.type === "camp" ? (r.chance(0.5) ? "collar" : "shackles") : building.type === "hideout" ? "cell" : r.chance(0.3) ? "collar" : "cell";
    const block = fromStatBlock(ctx, r.pick(pool), 1, "captive", "friendly");
    const species = speciesFor(ctx, speciesNames);
    return { ...block, ...personFor(ctx, species, block.id), species, loadout: [], captive: { restraint, dc: restraint === "collar" ? 20 : 15 } };
  });
}

// Speeders at an enemy's base are a prize (a bike or two); wrecks in the wild want mending
export function placeVehicles(ctx: Context, building: Area) {
  const transport = ctx.catalog.transport;
  if (!transport || building.vehicles?.length) return;
  const r = ctx.random;
  const owner = building.faction ?? ctx.world.antagonist;
  const make = (model: string, name: string, status: Vehicle["status"]): Vehicle | undefined => {
    const v = transport.vehicles.find((x) => x.name === model);
    return v ? { id: nextId(ctx.world, "v"), name, model: v.name, mph: v.mph, value: v.cost, status, owner, seats: SEATS[v.name] ?? 2 } : undefined;
  };
  const bikeName = ctx.catalog.monsters.find((m) => /speeder bike/i.test(m.name))?.name ?? "Speederbike";
  // Each gets a make of its class (VEHICLE_MAKES), picked by its id so that the world's dice are drawn as they were before makes
  const planetType = ancestor(ctx.world, building.id, "planet")?.type ?? "";
  const withMake = (v: Vehicle | undefined, military = false, named = (m: VehicleMake) => m.name): Vehicle | undefined => {
    const m = v && makeFor(v.model, hashOf(v.id + building.id), planetType, military);
    return v && m ? { ...v, name: named(m), look: m.look, seats: m.seats } : v;
  };
  let found: Vehicle | undefined;
  if (building.type === "wreck") found = withMake(make(r.pick(["Landspeeder", "Airspeeder", "Speederbike"]), "Wrecked speeder", "wrecked"), false, (m) => `Wrecked ${m.name}`);
  // (a garrison's or a command post's is a military bike: a 74-Z, a BARC, a 614-AvA; a gang's a swoop or a plain bike)
  else if (["camp", "hideout", "garrison", "command post"].includes(building.type) && r.chance(0.45)) found = withMake(make("Speederbike", bikeName, "parked"), ["garrison", "command post"].includes(building.type));
  if (found) building.vehicles = [found];
  // Rides parked at the buildings of a settlement belong to its people (house rule): one at a
  // house, shop or port in about half of them, and a showroom's worth at a vehicle dealer
  else if (!BUILDINGS[building.type]?.hostile && CIVIL_RIDES[building.type] !== undefined && r.chance(CIVIL_RIDES[building.type])) {
    const models = building.type === "vehicle dealer" ? ["Landspeeder", "Speederbike", "Airspeeder", r.pick(["Landspeeder", "Speederbike"])] : [r.pick(["Landspeeder", "Landspeeder", "Speederbike", "Airspeeder"])];
    const owners = ["Dren", "Mala", "Orrin", "Teva", "Kell", "Sorra", "Bram", "Iska"];
    const vehicles = models.flatMap((m, i) => {
      const plain = make(m, `${r.pick(owners)}'s ${m.toLowerCase()}`, "parked");
      const who = plain?.name.split("'")[0] ?? "";
      const v = plain && withMake({ ...plain, id: plain.id + i });
      return v ? [{ ...v, civil: true, owner: building.type === "vehicle dealer" ? "the dealer" : who, name: building.type === "vehicle dealer" ? `${v.name} for sale` : `${who}'s ${v.name}` }] : [];
    });
    if (vehicles.length) building.vehicles = vehicles;
  }
}
const CIVIL_RIDES: Record<string, number> = { residences: 0.6, tenements: 0.4, market: 0.5, workshop: 0.6, cantina: 0.4, spaceport: 0.5, "transit hub": 0.3, "vehicle dealer": 1, warehouse: 0.3, medcenter: 0.3, promenade: 0.4, estates: 0.9, "manor house": 0.9, junkyard: 0.4, "scrap dealer": 0.5 };

// The party's ships stand in the berths of the port they are at: where a berth has been left
// empty (a ship bought or taken from it, or one away on a voyage) the party's ship takes it. For
// showing only, like withPresence.
export function withPartyShips<T extends World>(world: T, ships: PartyShip[]): T {
  if (!ships.length) return world;
  const areas = { ...world.areas };
  const used = new Set<string>();
  for (const ship of ships) {
    const place = world.areas[ship.areaId];
    if (!place) continue;
    // Berth rooms under the settlement (or the building) the ship is at; the hangar it put down in before any other. It takes the
    // smallest free berth it fits (its footprint, SHIP_FOOTPRINT), in that hangar or else anywhere in the place; only where none
    // is big enough the largest free one (where it is drawn smaller, to fit)
    const rooms = Object.values(world.areas)
      .filter((a) => a.kind === "room" && a.layout && trailOf(world, a.id).some((t) => t.id === place.id) && a.layout.assets.some((x) => x.kind === "ship"))
      .sort((p, q) => Number(q.parentId === ship.hangar) - Number(p.parentId === ship.hangar));
    const [fw, fh] = footprintOf(ship.size);
    const free = rooms.flatMap((room, order) =>
      areas[room.id].layout!.assets
        .filter((a) => a.kind === "ship" && !used.has(a.id) && !areas[room.id].ships.some((s) => s.id === a.ref))
        .map((berth) => ({ room: room.id, berth, order, fits: Math.max(berth.w, berth.h) >= Math.max(fw, fh) && Math.min(berth.w, berth.h) >= Math.min(fw, fh) })),
    );
    const area = (b: RoomAsset) => b.w * b.h;
    const fitting = free.filter((f) => f.fits).sort((p, q) => p.order - q.order || area(p.berth) - area(q.berth));
    // (the hangar it put down in is kept to only while it has a berth it fits)
    const best = fitting.find((f) => f.order === 0 && rooms[0].parentId === ship.hangar) ?? fitting.sort((p, q) => area(p.berth) - area(q.berth))[0] ?? free.sort((p, q) => area(q.berth) - area(p.berth))[0];
    if (best) {
      const current = areas[best.room];
      used.add(best.berth.id);
      areas[best.room] = {
        ...current,
        ships: [...current.ships, ship],
        layout: { ...current.layout!, assets: current.layout!.assets.map((a) => (a === best.berth ? { ...a, ref: ship.id, name: ship.name } : a)) },
      };
    }
  }
  return { ...world, areas };
}


// ---------------------------------------------------------------------------------------------
// Water worlds (2026-10-30; the user: "water planets (like Kamino) where the only ground is made up of gantry ways surrounding buildings
// and catwalks between these gantries. Kamino should be made up of mainly circular buildings. We also need subaquatic districts (ie. the
// gungan city on Naboo) we need swimming mechanics, water dwelling beasts, water and subaquatic transports"). House rules, all of it:
//   - every city, town and outpost of an ocean world stands on the sea or under it; a place that is not the world's way in is under it
//     three times in five (by its id, so a world made before this has its places the same each time), the rest stand on the sea;
//   - on the sea, the buildings stand on piles out of the water, each ringed by a gantry two squares wide, and catwalks two wide join each
//     building's gantry to the next and the ways out of the place (`deckSquares`); the rest of the ground is open water, to be swum;
//   - under the sea the buildings stand on the sea floor under domes of air, and the whole place is one bubble of air (2026-11-02; first the streets
//     between the domes were the sea and the party drowned in them): its streets are walked, nobody swims or drowns inside it; the sea is out past it;
//   - a creature swims at half its walking pace unless it has a swimming speed (the Handbook's rule for swimming without one); see
//     `swimPace`. Nearly every building of an ocean world is round (linkRounds).
// ---------------------------------------------------------------------------------------------
export type WaterLife = "sea" | "under";
export function waterOf(world: World, areaId: string): WaterLife | null {
  const planet = ancestor(world, areaId, "planet");
  if (planet?.type !== "ocean") return null;
  const settlement = ancestor(world, areaId, "settlement");
  if (!settlement || !["city", "town", "outpost"].includes(settlement.type)) return null;
  return !settlement.gateway && unitOf(`${settlement.id}|under`) < 0.6 ? "under" : "sea";
}
// How wide a gantry round a building and a catwalk are, in squares
export const GANTRY = 2;
// The squares of a place on the sea that are decking: a gantry round each building's box, its site's grounds (a garden, a market's
// stalls) decked over, and catwalks joining the buildings each to its nearest neighbour already joined (so all are joined, by the
// shortest ways) and each of `anchors` (the ways out of the place) to its nearest building. A catwalk runs straight, then turns once.
export function deckSquares(plan: Pick<DistrictPlan, "boxes" | "grounds">, anchors: { x: number; y: number }[] = []): Set<string> {
  const out = new Set<string>();
  const fill = (x0: number, y0: number, x1: number, y1: number) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) out.add(`${x},${y}`); };
  const boxes = Object.values(plan.boxes);
  for (const b of boxes) fill(b.x - GANTRY, b.y - GANTRY, b.x + b.width + GANTRY - 1, b.y + b.height + GANTRY - 1);
  for (const g of [...(plan.grounds?.gardens ?? []), ...(plan.grounds?.stalls ?? []).map((t) => ({ x: t.x, y: t.y, width: t.w, height: t.h }))]) fill(g.x - 1, g.y - 1, g.x + g.width, g.y + g.height);
  const mid = (b: { x: number; y: number; width: number; height: number }) => ({ x: Math.floor(b.x + b.width / 2), y: Math.floor(b.y + b.height / 2) });
  // (a catwalk two wide from one point to another: along x, then along y)
  const walk = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    fill(a.x, a.y, b.x, a.y + GANTRY - 1);
    fill(b.x, a.y, b.x + GANTRY - 1, b.y);
  };
  const joined = boxes.slice(0, 1);
  const left = boxes.slice(1);
  while (left.length) {
    let best = { i: 0, j: 0, d: Infinity };
    left.forEach((b, i) => joined.forEach((a, j) => { const d = Math.abs(mid(a).x - mid(b).x) + Math.abs(mid(a).y - mid(b).y); if (d < best.d) best = { i, j, d }; }));
    const [b] = left.splice(best.i, 1);
    walk(mid(joined[best.j]), mid(b));
    joined.push(b);
  }
  for (const p of anchors) {
    const near = boxes.reduce<{ x: number; y: number } | null>((n, b) => (!n || Math.abs(mid(b).x - p.x) + Math.abs(mid(b).y - p.y) < Math.abs(n.x - p.x) + Math.abs(n.y - p.y) ? mid(b) : n), null);
    if (near) walk(p, near);
    fill(p.x - 1, p.y - 1, p.x + 1, p.y + 1);
  }
  return out;
}
// ---- Over the water (2026-10-30, the user: "water and subaquatic transports"; HOUSE RULES, the books give no travel by sea). Between two
// places of an ocean world that stand on the sea or under it there is no road: the way is open water. Nobody walks or rides a beast over it,
// and a speeder of the land does not cross it (its repulsors are made for the ground, not for open sea and spray); a water craft
// (`WATER_LOOKS`) does, and a ride for hire is a water taxi. A trip by water craft is driven as legs of open water (`planTrip` `water`;
// the course `RaceScenery` `sea`), marked by buoys, with no roadblock; on a swamp world a water craft goes by the channels and lakes the
// same way. In a place on the sea the party's water craft is moored at the decking, and taken out and steered on the water (the party at
// its helm, three times the walking pace); a submersible (`SUBMERSIBLE_LOOKS`) carries its crew in air under the sea, and into a place
// under it.
export const isWaterCraft = (v?: { look?: string } | null) => !!v?.look && WATER_LOOKS.has(v.look);
export const isSubmersible = (v?: { look?: string } | null) => !!v?.look && SUBMERSIBLE_LOOKS.has(v.look);
export const HELM_PACE = 3;
// The water the way between two places of one planet goes over, if any: open sea on an ocean world (between its places on the sea, under
// it, and its islands' wild places alike), a swamp's channels on a swamp world (only a water craft takes those)
export function waterwayOf(world: World, fromId: string, toId: string): "sea" | "marsh" | undefined {
  const planet = ancestor(world, toId, "planet");
  if (!planet || ancestor(world, fromId, "planet")?.id !== planet.id) return undefined;
  return planet.type === "ocean" ? "sea" : planet.type === "swamp" ? "marsh" : undefined;
}
// Set down in a dome (2026-10-30, the user: "a water taxi or a surface craft drops you off inside the town's first dome"; house rule): a
// party brought to a place under the sea by anything but a submersible comes in through the lock of its first dome, the way in of the
// first building of the place that has rooms under a roof, and does not start out in the water holding its breath
export function domeOf(world: World, placeId: string): string | undefined {
  const settlement = world.areas[settlementOf(world, placeId)];
  if (!settlement) return undefined;
  for (const b of childrenOf(world, settlement.id).filter((a) => a.kind === "building")) {
    const rooms = childrenOf(world, b.id).filter((a) => a.kind === "room" && !openAir(a));
    if (rooms.length) return (rooms.find((r) => r.gateway) ?? rooms[0]).id;
  }
  return undefined;
}
// A swimmer's pace as a share of its walking pace: its own swimming speed where it has one ("swim 30 ft."), else half (house rule, from
// the Handbook's extra foot of movement for each foot swum)
export function swimPace(speedText = "", walk = 30): number {
  const m = /swim(?:ming)?(?: speed)?(?: of)?\s*(\d+)/i.exec(speedText);
  return m ? Math.min(1, Number(m[1]) / Math.max(1, walk)) : 0.5;
}

