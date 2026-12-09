// Downtime (Wretched Hives, Entertainment and Downtime): the book's procedure for bounty hunting, carousing, crafting, crime, gambling, racing and work, worked out from the
// derived downtime.json (moved out of index.ts on 2026-12-09, the user's go-ahead to split the giant files a piece at a time). The code is as it was. index.ts re-exports
// this file, so everything that imports these names from "@shared/logic" is unchanged. This file needs nothing from index.ts.
import downtimeData from "../data/sw5e/downtime.json";

// ---------------------------------------------------------------------------------------------
// Downtime (Wretched Hives, Entertainment and Downtime). The tables and the words of every
// activity come from the derived `downtime.json` (see deriveDowntime in the importer); what is
// worked out here is the book's procedure: spend the money, make up to three checks (each one
// after the first five harder), add the roll modifier to a d100, read the table, and see whether a
// complication follows. Where the book leaves a result to the GM (who a contact is, what a piece
// of lore says) a house rule decides, and says so in the result.
// ---------------------------------------------------------------------------------------------

export interface DowntimeRow {
  min?: number;
  max?: number;
  text: string;
}
export interface DowntimeTable {
  title: string;
  die: number;
  rows: { roll: number; text: string }[];
}
export interface DowntimeActivityData {
  id: string;
  name: string;
  intro: string;
  resources: string;
  // Everything under Resources, its sub-headings too ("[Skill Training, ...] ...")
  resourcesFull?: string;
  resolution: string;
  complicationText: string;
  results: DowntimeRow[];
  complications: DowntimeTable[];
  uptime?: { resources: string; resolution: string; results?: { successes?: number; dc?: number; text: string }[] };
}
export interface DowntimeData {
  rollModifier: { dc: number; bonus: number }[];
  rivals: string[];
  activities: DowntimeActivityData[];
  sellers: Record<string, { dc: number; modifier: number }>;
  ingredients: Record<string, { cr: { min: number; max?: number }; modifier: number }>;
  blueprintDc: Record<string, number>;
  reverseDc: Record<string, number>;
  value: Record<string, { min: number; max?: number }>;
  valueModifier: Record<string, number>;
  buyers: Record<string, { days: string; modifier: number }>;
}

export const DOWNTIME = downtimeData as unknown as DowntimeData;
export const downtimeActivity = (id: string): DowntimeActivityData | undefined => DOWNTIME.activities.find((a) => a.id === id);

// A workweek is five days of work and two of rest
export const WORKWEEK = 7;

// A check's total against the DCs of the roll modifier table, the DCs raised by 5 for each check
// made beyond the first: the modifier it earns, or none when it meets no DC
export function checkModifier(total: number, attempt = 0): { bonus: number; met: boolean; dc: number | null } {
  let best: { bonus: number; dc: number } | null = null;
  for (const tier of DOWNTIME.rollModifier) if (total >= tier.dc + 5 * attempt) best = { bonus: tier.bonus, dc: tier.dc + 5 * attempt };
  return best ? { bonus: best.bonus, met: true, dc: best.dc } : { bonus: 0, met: false, dc: null };
}

// The row of a d100 table a total lands on
export function resultRow(activity: DowntimeActivityData, total: number): DowntimeRow {
  const rows = activity.results;
  return (
    rows.find((r) => (r.min === undefined || total >= r.min) && (r.max === undefined || total <= r.max)) ??
    (total < (rows[0].max ?? 40) ? rows[0] : rows[rows.length - 1])
  );
}

// What an activity asks, read from its Resources and Resolution text
export interface ActivitySpec {
  id: string;
  name: string;
  // Workweeks it takes (the days of an activity that is not measured in workweeks)
  workweeks: number;
  days?: number;
  // The least money that has to be spent
  cost: number;
  // Costs by the social class dealt with (carousing, espionage)
  tiers?: { cls: "lower" | "middle" | "upper"; cost: number }[];
  // A stake, between a least and a most (gambling)
  stake?: { min: number; max: number };
  // A bonus of +1 for each so many credits beyond so many, up to a maximum (bounty hunting, research)
  spendBonus?: { per: number; beyond: number; max: number };
  // The checks that may be made: ability, and the skill or tool in brackets
  checks: { ability: string; using: string }[];
  // Up to three checks, each after the first five harder
  multi: boolean;
  // An entry fee and the rent of a vehicle (racing)
  entry?: number;
  rent?: number;
}

const money = (s: string) => Number(s.replace(/,/g, ""));

export function activitySpec(activity: DowntimeActivityData): ActivitySpec {
  const text = `${activity.resources} ${activity.resolution}`;
  const first = activity.resources.match(/([\d,]+)\s*cr/);
  const tiers = activity.resources.match(/lower-, middle-, or upper-class costs ([\d,]+), ([\d,]+),? or ([\d,]+) cr/i);
  const stake = activity.resources.match(/stake of at least ([\d,]+) cr to a maximum of ([\d,]+) cr/i);
  const bonus = text.match(/\+1 bonus per ([\d,]+) cr (?:spent )?beyond the initial ([\d,]+) cr, up to a maximum bonus of \+(\d+)/i);
  const abilities = "Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma";
  const checks: { ability: string; using: string }[] = [];
  for (const m of activity.resolution.matchAll(new RegExp(`(${abilities}) \\(([^)]+)\\)`, "g"))) {
    if (!checks.some((c) => c.ability === m[1].toLowerCase() && c.using === m[2].toLowerCase())) checks.push({ ability: m[1].toLowerCase(), using: m[2].toLowerCase() });
  }
  // "an Intelligence check with the appropriate gaming set / artisan's tools"
  for (const m of activity.resolution.matchAll(new RegExp(`(${abilities}) check with (?:the appropriate|a|an) ([a-z' ]+?)(?:[,.]| or )`, "g"))) {
    const using = /gaming/i.test(m[2]) ? "gaming set" : /artisan|tools/i.test(m[2]) ? "tools" : m[2].trim();
    if (!checks.some((c) => c.using === using)) checks.push({ ability: m[1].toLowerCase(), using });
  }
  if (/attack roll using one of the character's weapons/i.test(activity.resolution)) checks.push({ ability: "strength", using: "attack roll" });
  const days = activity.resources.match(/at least (\w+) days/i);
  const entry = activity.resources.match(/([\d,]+) cr entry fee/i);
  const rent = activity.resources.match(/rent one for ([\d,]+) cr/i);
  return {
    id: activity.id,
    name: activity.name,
    workweeks: 1,
    ...(days ? { days: ({ five: 5, ten: 10, seven: 7 } as Record<string, number>)[days[1].toLowerCase()] ?? Number(days[1]) } : {}),
    cost: first ? money(first[1]) : 0,
    ...(tiers ? { tiers: [{ cls: "lower" as const, cost: money(tiers[1]) }, { cls: "middle" as const, cost: money(tiers[2]) }, { cls: "upper" as const, cost: money(tiers[3]) }] } : {}),
    ...(stake ? { stake: { min: money(stake[1]), max: money(stake[2]) } } : {}),
    ...(bonus ? { spendBonus: { per: money(bonus[1]), beyond: money(bonus[2]), max: Number(bonus[3]) } } : {}),
    checks,
    multi: /at least one, but up to three/i.test(activity.resolution),
    ...(entry ? { entry: money(entry[1]) } : {}),
    ...(rent ? { rent: money(rent[1]) } : {}),
  };
}

// The bonus that spending more earns (+1 for each so many credits beyond the least)
export function spendBonus(spec: ActivitySpec, spent: number): number {
  if (!spec.spendBonus) return 0;
  return Math.max(0, Math.min(spec.spendBonus.max, Math.floor((spent - spec.spendBonus.beyond) / spec.spendBonus.per)));
}

// What a result says happens, read from its words. Money comes back as `credits`; `stakeBack` is the
// share of the stake returned (gambling: the stake is paid first, and what is returned is what the
// result gives back).
export interface DowntimeOutcome {
  credits: number;
  stakeBack?: number;
  allied: number;
  hostile: number;
  blackmail: number;
  lore: number;
  loreItem: boolean;
  jailed: boolean;
  exhaustion: number;
  title: boolean;
  favor: boolean;
  advance: number;
  repairs: number;
}

const COUNTS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, half: 0.5 };

export function outcomeOf(text: string): DowntimeOutcome {
  const out: DowntimeOutcome = { credits: 0, allied: 0, hostile: 0, blackmail: 0, lore: 0, loreItem: false, jailed: false, exhaustion: 0, title: false, favor: false, advance: 0, repairs: 0 };
  const t = text.replace(/,/g, "");
  const earn = t.match(/(?:earn(?:ing)?|win(?:ning)?|collect|resulting in a|result in a|paying)\D{0,24}?(\d+) cr/i);
  if (earn && !/left over/i.test(t)) out.credits = Number(earn[1]);
  const leftOver = t.match(/with (\d+) cr left over/i);
  if (leftOver) out.credits = Number(leftOver[1]);
  // Gambling's results are shares of the stake
  if (/lose (?:your|their) entire stake/i.test(t)) out.stakeBack = 0;
  else if (/lose half your stake/i.test(t)) out.stakeBack = 0.5;
  else if (/break even/i.test(t)) out.stakeBack = 1;
  else if (/win an amount equal to three times your stake/i.test(t)) out.stakeBack = 4;
  else if (/win an amount equal to your stake/i.test(t)) out.stakeBack = 2;
  const allied = t.match(/(?:make|makes) (an?|one|two|three) allied contacts?/i);
  if (allied) out.allied = COUNTS[allied[1].toLowerCase()] ?? 1;
  if (/hostile contact/i.test(t)) out.hostile = /two or more hostile/i.test(t) ? 2 : 1;
  const blackmail = t.match(/blackmail (one|two|three) (?:person|people)/i);
  if (blackmail) out.blackmail = COUNTS[blackmail[1].toLowerCase()];
  const lore = t.match(/learn (one|two|three|five) pieces? of lore/i);
  if (lore) out.lore = COUNTS[lore[1].toLowerCase()] ?? 5;
  out.loreItem = /location of an item worth/i.test(t);
  out.jailed = /(?:caught|arrested|jailed|jail)\b/i.test(t);
  out.exhaustion = /exhaustion/i.test(t) ? 1 : 0;
  out.title = /\b(title|nickname)\b/i.test(t);
  out.favor = /\bfavor\b/i.test(t);
  const advance = t.match(/advancing (?:only )?(half|one|two|three|four) workweeks?/i);
  if (advance) out.advance = COUNTS[advance[1].toLowerCase()] ?? 1;
  const repairs = t.match(/(\d+) cr in repairs/i);
  if (repairs) out.repairs = Number(repairs[1]);
  return out;
}

// The chance of a complication, in percent, from the activity's own words: "a 10 percent chance",
// and "an additional 10 percent chance ... for each check made during Resolution beyond the first"
export function complicationChance(activity: DowntimeActivityData, checksMade = 1, shady = false): number {
  const text = activity.complicationText;
  if (/shady (?:seller|buyer), they have a 50 percent chance/i.test(text)) return shady ? 50 : 10;
  const base = Number(text.match(/(\d+) percent chance/i)?.[1] ?? 10);
  const extra = /additional (\d+) percent chance[^.]*for each check made[^.]*beyond the first/i.exec(text);
  return Math.min(100, base + (extra ? Number(extra[1]) * Math.max(0, checksMade - 1) : 0));
}

// The table complications come from: the one for the social class where an activity has one for each
export function complicationTable(activity: DowntimeActivityData, cls?: "lower" | "middle" | "upper"): DowntimeTable | undefined {
  if (activity.complications.length > 1 && cls) {
    const named = activity.complications.find((t) => new RegExp(`^${cls}`, "i").test(t.title));
    if (named) return named;
  }
  return activity.complications[0];
}

// What a complication does that the game can apply, read from its text: money lost (a number, or
// dice times a number), a debt, a scar or nickname, a rival or foe made, a spell in jail
export interface ComplicationEffect {
  credits: number;
  rival: boolean;
  jailed: boolean;
  scar: boolean;
  nickname: boolean;
  banned: boolean;
  text: string;
}
export function complicationEffect(text: string, dice: (expr: string) => number): ComplicationEffect {
  const t = text.replace(/,/g, "");
  let credits = 0;
  const lifted = t.match(/(\d+d\d+) x (\d+) cr/i);
  if (lifted && /lifts|steal|lose|pays?/i.test(t)) credits = dice(lifted[1]) * Number(lifted[2]);
  const extra = t.match(/spent an additional (\d+) cr/i);
  if (extra) credits = Number(extra[1]);
  return {
    credits,
    rival: /\b(ire|revenge|foe|vows?|swears?|wants? (?:their|it) money back|challenged you|will kill|besmirching|grudge|bounty)\b/i.test(t),
    jailed: /\bjail|arrested\b/i.test(t),
    scar: /\bscar\b/i.test(t),
    nickname: /nickname/i.test(t),
    banned: /\bbanned\b/i.test(t),
    text,
  };
}

// Enhanced items for sale or to be found: their value by rarity. The book rolls percentile dice
// twice, keeps the higher and multiplies by the rarity's modifier (not below the rarity's least; half
// for consumables and modifications). Here the two rolls come from the item's own name, so a given
// item is always worth the same.
export function enhancedValue(item: { id?: string; name: string; searchableRarity?: string; type?: string }): number {
  const rarity = item.searchableRarity ?? "Standard";
  const modifier = DOWNTIME.valueModifier[rarity] ?? 10;
  const band = DOWNTIME.value[rarity] ?? { min: 0 };
  let h = 2166136261;
  for (const ch of item.id ?? item.name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const a = (h % 100) + 1;
  const b = ((h >>> 8) % 100) + 1;
  let value = Math.max(a, b) * modifier;
  value = Math.max(value, band.min);
  if (band.max !== undefined) value = Math.min(value, band.max);
  if (item.type === "Consumable" || item.type === "ItemModification") value = Math.round(value / 2);
  return Math.max(1, value);
}

// The multiplier of an item's value a seller asks, or a buyer offers, from the roll's row text:
// "a seller asking five times the item's value, or a shady seller asking two and a half times"
export function priceFactor(text: string): { plain: number; shady: number | null; favor: boolean } {
  const words: Record<string, number> = { "one-quarter": 0.25, "one quarter": 0.25, half: 0.5, "the full": 1, "one and a half times": 1.5, "two and a half times": 2.5, twice: 2, "five times": 5 };
  const find = (s: string): number => {
    for (const [word, value] of Object.entries(words)) if (s.toLowerCase().includes(word)) return value;
    return 1;
  };
  const shady = text.split(/or a shady (?:seller|buyer)/i);
  const isShadyOnly = /^\s*a shady (?:seller|buyer)/i.test(text);
  return {
    plain: isShadyOnly ? find(text) : find(shady[0]),
    shady: shady[1] !== undefined ? find(shady[1]) : isShadyOnly ? find(text) : null,
    favor: /\bfavor\b/i.test(text),
  };
}

// The rarity of the best enhanced item a check finds a seller for: the highest whose DC it meets
export function foundRarity(total: number): string | null {
  let best: string | null = null;
  for (const [rarity, row] of Object.entries(DOWNTIME.sellers)) if (total >= row.dc) best = rarity;
  return best;
}

// What happens when none of the checks of an activity meets a DC: the book's worked example ends
// "In this instance, ... they are caught and jailed", "they lose their entire stake, and accrue a
// debt equal to that amount", "they lose all of their bouts, and suffer one level of exhaustion"
export function failureOf(activity: DowntimeActivityData): { text: string; outcome: DowntimeOutcome; debt: boolean } | null {
  const found = Array.from(activity.resolution.matchAll(/In this instance[^.]*\./g)).pop();
  if (!found) return null;
  return { text: found[0].replace(/^In this instance,\s*/i, "").replace(/^since they failed to meet a DC,\s*/i, ""), outcome: outcomeOf(found[0]), debt: /accrue a debt/i.test(found[0]) };
}

// The things that can be trained, with their workweeks and the credits a workweek costs (null: the
// tool's own value), read from the Training activity's Resources text
export interface TrainingOption {
  id: string;
  kind: "language" | "weapon" | "tool" | "skill" | "save" | "feat";
  level: "training" | "proficiency" | "expertise";
  label: string;
  weeks: number;
  perWeek: number | null;
}
export function trainingOptions(): TrainingOption[] {
  const text = downtimeActivity("training")?.resourcesFull ?? "";
  const section = (title: RegExp) => text.match(new RegExp(`\\[(?:${title.source})\\]([^\\[]*)`, "i"))?.[1] ?? "";
  const out: TrainingOption[] = [];
  const list = (s: string, re: RegExp) => (s.match(re)?.[1] ?? "").split(/,\s*(?:or\s+)?|\s+or\s+/).map((n) => Number(n.replace(/[^\d]/g, ""))).filter(Boolean);
  const lang = section(/Language or Weapon/);
  const lw = lang.match(/takes (\d+) workweeks and costs ([\d,]+) cr per workweek/);
  if (lw) {
    for (const kind of ["language", "weapon"] as const) out.push({ id: `${kind}`, kind, level: "proficiency", label: kind === "language" ? "Learn a language" : "Train in a weapon", weeks: Number(lw[1]), perWeek: money(lw[2]) });
  }
  const levels = ["training", "proficiency", "expertise"] as const;
  const tool = section(/Tool Training, Proficiency, or Expertise/);
  const toolWeeks = list(tool, /takes ([\d, or]+) workweeks/);
  toolWeeks.forEach((weeks, i) => out.push({ id: `tool-${levels[i]}`, kind: "tool", level: levels[i], label: `Tool: ${levels[i]}`, weeks, perWeek: null }));
  const skill = section(/Skill Training, Proficiency, or Expertise/);
  const skillWeeks = list(skill, /takes ([\d, or]+) workweeks/);
  const credits = (part: string) => Array.from(part.matchAll(/([\d,]+) cr/g)).map((m) => money(m[1]));
  const skillCosts = credits(skill.match(/costs at least ([^.]*?) per workweek/)?.[1] ?? "");
  skillWeeks.forEach((weeks, i) => out.push({ id: `skill-${levels[i]}`, kind: "skill", level: levels[i], label: `Skill: ${levels[i]}`, weeks, perWeek: skillCosts[i] ?? 250 }));
  const save = section(/Saving Throw Training or Proficiency/);
  const saveWeeks = list(save, /takes ([\d, or]+) workweeks/);
  const saveCosts = credits(save.match(/costs ([^.]*?) per workweek/)?.[1] ?? "");
  saveWeeks.forEach((weeks, i) => out.push({ id: `save-${levels[i]}`, kind: "save", level: levels[i], label: `Saving throw: ${levels[i]}`, weeks, perWeek: saveCosts[i] ?? 750 }));
  const feat = section(/Feat/).match(/takes (\d+) workweeks and costs at least ([\d,]+) cr per workweek/);
  if (feat) out.push({ id: "feat", kind: "feat", level: "proficiency", label: "A feat", weeks: Number(feat[1]), perWeek: money(feat[2]) });
  return out;
}

// The rarity of the rare ingredient a creature of this Challenge Rating gives for crafting: the
// highest rarity whose range of Challenge Ratings it falls in
export function ingredientRarity(cr: number): string | null {
  let best: string | null = null;
  for (const [rarity, row] of Object.entries(DOWNTIME.ingredients)) if (cr >= row.cr.min && (row.cr.max === undefined || cr <= row.cr.max)) best = rarity;
  return best;
}

// What a character keeps of its downtime between visits to a settlement: contacts made, blackmail
// and lore held, blueprints learned, rivals, trainings under way, titles, and a log
export interface DowntimeContact {
  id: string;
  kind: "allied" | "hostile";
  cls: "lower" | "middle" | "upper";
  // The settlement it is in, and who it is (a person of that settlement where the world has one)
  where: string;
  whereName: string;
  name: string;
}
export interface DowntimeRival {
  id: string;
  name: string;
  motive: string;
  where: string;
  whereName: string;
  since: number;
}
export interface DowntimeTraining {
  id: string;
  option: string;
  label: string;
  topic: string;
  weeks: number;
  perWeek: number;
  done: number;
}
export interface DowntimeState {
  contacts: DowntimeContact[];
  blackmail: { id: string; cls: "lower" | "middle" | "upper"; where: string; whereName: string; name: string }[];
  lore: { id: string; topic: string; where: string; whereName: string }[];
  blueprints: string[];
  rare: Record<string, number>;
  // Skills, tools and saving throws trained to half proficiency, and to expertise, in downtime
  trained: string[];
  expertise: string[];
  rivals: DowntimeRival[];
  training: DowntimeTraining[];
  titles: string[];
  log: { day: number; text: string }[];
}
export const emptyDowntime = (): DowntimeState => ({ contacts: [], blackmail: [], lore: [], blueprints: [], rare: {}, trained: [], expertise: [], rivals: [], training: [], titles: [], log: [] });

