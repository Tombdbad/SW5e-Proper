// Encounters in the alleys: gangs, ambushes, teachers, and what came of them.
import type { Sw5eMonster, Sw5eEquipment } from "../data";
import powerData from "../data/sw5e/powers.json";
import { type Occupant, type World, lawAt, type EncounterKind, type Rect, type Encounter, type DistrictPlan } from "./worldModel";
import { statBlockOccupant, person } from "./statBlocks";
import { unitOf } from "./roomLayout";
import type { District } from "./districts";
import { factionAt } from "./trade";

// ---------------------------------------------------------------------------------------------
// Quests the world can keep score of. Each objective names what completes it:
// defeat (no hostile creatures left in the area), loot (the cache there is emptied) or reach.
// ---------------------------------------------------------------------------------------------

export interface QuestTarget {
  // `serve`: something done for a person at that place (ask, hand over, choose), ticked by the player there (see serveTraining)
  kind: "defeat" | "loot" | "reach" | "serve";
  areaId: string;
  cacheId?: string;
  // `serve`: who it is done for (an occupant id) and, where it is a choice, the answers
  person?: string;
  choices?: string[];
}

export interface Quest {
  id: string;
  title: string;
  description: string;
  status: "inactive" | "active" | "completed";
  objectives: { description: string; completed: boolean; target?: QuestTarget }[];
  reward?: { credits: number; items: string[]; experience: number };
  // Set when an objective is under the sea and the character cannot breathe water: sub-aquatic gear is required
  warning?: string;
  // The objectives are done one after the other: only the first not done can be met, and the log shows no further (a trail of clues)
  ordered?: boolean;
  // The character level a training trial waits for (status "inactive" until then; see advanceTraining)
  gate?: number;
}

// ---------------------------------------------------------------------------------------------
// The people in a district (house rule). Now and then someone comes up to the party in the street:
// a person who needs help (and is taken where they must go), a fixer with a job and, once the
// party has earned renown with the settlement's faction, a master who teaches the path of powers
// the party lacks: the Force to one who has tech, tech to one who has the Force, and to one who
// has neither whichever suits their alignment and skills. They are people on the 3D map: they
// walk up to the party (nothing is asked of it before they arrive), and one in need follows it
// to the place they must reach. In a lawless place a gang may be waiting in an alley between
// buildings; when the party walks into it the gang closes in, bars the ways out and surrounds it,
// and the party fights them (the fight is over when their leader falls: the rest run) or pays the
// toll. One encounter is open at a time, a few hours apart at the least; it stays until it is
// dealt with or the party leaves the district. Rolls are keyed by district, day and hour, so the
// same visit always comes out the same way.
// ---------------------------------------------------------------------------------------------

export const MASTER_RENOWN = 3;

// Hours between one encounter ending and the next being able to begin
export const ENCOUNTER_GAP = 4;
// The chance an hour of a street visit brings someone up to the party (a gang's chance is for an alley walked into)
export const ENCOUNTER_CHANCE = 0.12;
export const AMBUSH_CHANCE = 0.45;

// What the party knows of itself, for who will teach it and what
export interface Learner {
  level: number;
  credits: number;
  force: boolean; // it can already use Force powers
  tech: boolean; // it can already use tech powers
  forceAlign: "Light" | "Dark" | "Universal" | "None";
  // What suits it when it has neither (see leaningOf)
  leaning: "force" | "tech";
  known: string[];
}

export const forceAlignOf = (text: string | null | undefined): Learner["forceAlign"] =>
  /dark/i.test(text ?? "") ? "Dark" : /light/i.test(text ?? "") ? "Light" : /universal/i.test(text ?? "") ? "Universal" : "None";

// Which path suits someone with neither: the Force for one with a Force alignment or whose
// Wisdom or Charisma is the greater, tech for one trained in technical skills or whose
// Intelligence is
export function leaningOf(forceAlignment: string | null | undefined, skills: string[], abilities: Record<string, number> = {}): Learner["leaning"] {
  if (forceAlignOf(forceAlignment) !== "None") return "force";
  if (skills.some((s) => /technology|piloting|investigation|engineering|mechanics/i.test(s))) return "tech";
  return Math.max(abilities.wisdom ?? 10, abilities.charisma ?? 10) > (abilities.intelligence ?? 10) ? "force" : "tech";
}

// The path a master offers: the one the learner lacks
export function pathToTeach(learner: Learner): "force" | "tech" | null {
  if (learner.force && learner.tech) return null;
  if (learner.force) return "tech";
  if (learner.tech) return "force";
  return learner.leaning;
}

export interface EncounterOption {
  label: string;
  abilities?: string[]; // the check, if there is one
  skill?: string;
  dc?: number;
  cost?: number; // paid before anything else
}

// What the party's credits come to as a gang's toll (a tenth)
export const tollOf = (credits: number) => Math.max(0, Math.floor(credits * 0.1));

export function optionsOf(enc: Encounter, level: number, path?: "force" | "tech" | null, credits = 0): EncounterOption[] {
  if (enc.kind === "help") return enc.phase === "follow" ? [{ label: "Send them on their way" }] : [{ label: "Help them" }, { label: "Walk on" }];
  if (enc.kind === "robbery" && enc.nemesis) return [{ label: "Face them" }];
  if (enc.kind === "robbery") return [{ label: "Fight the gang" }, { label: `Pay the toll (${tollOf(credits)} credits)`, cost: tollOf(credits) }];
  if (enc.kind === "fixer") return [{ label: "Hear the job" }, { label: "Walk on" }];
  const cost = 200 * level;
  return [{ label: `Learn ${path === "tech" ? "tech" : "the ways of the Force"} from them (${cost} credits, two days)`, cost }, { label: "Walk on" }];
}

// What a master gives one who takes up a path: its first powers (an at-will one and one of the
// first level, of the learner's alignment where the path has one, and none already known) and a
// pool of power points to cast them with (house rule: the character's level plus the casting
// ability's modifier, at least two). The points are spent from the same pool a caster's are.
export interface Teaching {
  path: "force" | "tech";
  powers: any[];
  points: number;
}

export function teachingFor(learner: Learner, seed: string, castMod = 0): Teaching | null {
  const path = pathToTeach(learner);
  if (!path) return null;
  const kind = path === "force" ? "Force" : "Tech";
  const fits = (p: any, level: number) =>
    p.powerType === kind && p.level === level && !learner.known.includes(p.name) && (path === "tech" || p.forceAlignment === "Universal" || p.forceAlignment === learner.forceAlign || (learner.forceAlign === "None" && p.forceAlignment === "Universal"));
  const pick = (level: number, salt: string) => {
    const pool = (powerData as any[]).filter((p) => fits(p, level));
    return pool.length ? pool[Math.floor(unitOf(`${seed}|${salt}`) * pool.length)] : undefined;
  };
  const powers = [pick(0, "at-will"), pick(1, "first")].filter(Boolean);
  if (!powers.length) return null;
  return { path, powers, points: Math.max(2, Math.min(14, learner.level + castMod)) };
}

// What an encounter comes to: the message to the party and what changes. `success` is the check's
// result (ignored where there is none).
export interface EncounterResult {
  message: string;
  // The encounter goes on, changed (a person in need who is to be taken somewhere); absent: it is over
  next?: Partial<Encounter>;
  credits?: number;
  renown?: number;
  damage?: number;
  crime?: boolean; // a brawl in the street, reported to the law
  quest?: Quest;
  teaching?: Teaching;
}

export function encounterResult(enc: Encounter, option: number, success: boolean, learner: Learner, targetName = "the place", castMod = 0): EncounterResult {
  if (enc.kind === "help") {
    if (enc.phase === "follow") return { message: `${enc.person} goes off on their own. You hope they find their way.` };
    if (option !== 0) return { message: `You walk on. Someone else will have to help ${enc.person}.` };
    return { message: `${enc.person}: "Thank you. If you could take me to ${targetName}, I'll find my own way from there."`, next: { phase: "follow" } };
  }
  if (enc.kind === "robbery") {
    // (a fight is begun on the map; this is the toll, which the caller takes off the credits)
    return { message: "They take the toll and step aside. The alley is yours again." };
  }
  if (enc.kind === "fixer") {
    if (option !== 0) return { message: "You leave the fixer to their deals." };
    const quest: Quest = {
      id: `job-${enc.id}`,
      title: `A job from ${enc.person}`,
      description: `${enc.person} wants a package taken to ${targetName}. It pays ${100 * learner.level} credits.`,
      status: "active",
      objectives: [{ description: `Take the package to ${targetName}`, completed: false, target: { kind: "reach", areaId: enc.target ?? "" } }],
      reward: { credits: 100 * learner.level, items: [], experience: 0 },
    };
    return { message: `${enc.person} hands you a chip with the drop point on it.`, quest };
  }
  if (option !== 0) return { message: "You thank the master and go on." };
  const teaching = teachingFor(learner, enc.id, castMod);
  return teaching
    ? { message: `${enc.person} takes you through the first lessons: ${teaching.powers.map((p) => p.name).join(" and ")}. You can now ${teaching.path === "force" ? "use the Force" : "use tech powers"}.`, teaching }
    : { message: `${enc.person} has nothing more to teach one of your kind.` };
}

// A person in need who has been taken where they had to go
export function deliveredResult(enc: Encounter, learner: Learner, targetName = "the place"): EncounterResult {
  return { message: `${enc.person} reaches ${targetName}, safe. They press a few credits into your hand.`, credits: 50 * learner.level, renown: 1 };
}

// What a gang that is beaten gives: its leader's purse, and no crime in it (the party was set on)
export const gangPurse = (level: number) => 25 * level;

const PEOPLE = ["Old Dathan", "Pell", "Maro Vell", "Sabe Tarn", "Ilsa Korr", "Teb Rooks", "Ysolde Nim", "Carro Dask"];
const GANGS = ["Three Hutt runners", "Two Rim hoodlums with vibroknives", "A gang of street kids with slugthrowers", "A bruiser and his two lookouts"];
const TROUBLES = ["a sick child needs a medpac they cannot pay for", "a brother has not come out of the alley behind the cantina", "a stall was smashed and the owner is bleeding"];

// Whether an encounter waits in the district for the party at this hour, and which one. `avoid` is
// the building the party is in (a fixer's job goes elsewhere). The master comes once to a
// settlement, to a party with renown enough with its faction and a path to be taught.
export function rollEncounter(world: World, district: District, day: number, hour: number, learner: Learner, renown: number, avoid: string): Encounter | null {
  const key = `${district.id}|${day}|${hour}`;
  if (unitOf(`${key}|spawn`) >= ENCOUNTER_CHANCE) return null;
  const settlementId = district.settlementId;
  // (the user, 2026-11-09) no master comes in the street any more: a path of powers is taken up from a power Master's trail ("Power
  // Masters"); an encounter of this kind in an older save still plays out
  const master = false && renown >= MASTER_RENOWN && !!pathToTeach(learner) && !!teachingFor(learner, key) && !(world.mastersTaught ?? []).includes(settlementId);
  const pick = unitOf(`${key}|kind`);
  const others = district.buildingIds.filter((id) => id !== avoid);
  // weights: help 60, fixer 40 (if there is a place to send them); a gang is another matter (see ambushIn)
  const fixer = others.length > 0 ? 40 : 0;
  const at = pick * (60 + fixer);
  const kind: EncounterKind = master && pick < 0.3 ? "master" : at < 60 || !fixer ? "help" : "fixer";
  const person = PEOPLE[Math.floor(unitOf(`${key}|person`) * PEOPLE.length)];
  const base = { id: `${key}|${kind}`, districtId: district.id, settlementId, person, faction: factionAt(world, settlementId), phase: "approach" as const, begun: 0 };
  if (kind === "master") {
    const path = pathToTeach(learner);
    const teacher = path === "force" ? "a Force master" : "a master of tech";
    return { ...base, kind, title: "A master in the street", text: `${person}, ${teacher}, has heard what you have done for people here and says you have the gift. For a fee they will start you on the path.` };
  }
  if (kind === "fixer") {
    const target = others[Math.floor(unitOf(`${key}|target`) * others.length)];
    return { ...base, kind, target, title: `A job from ${person}`, text: `${person} offers work: a package, no questions, to be taken to another building of this district.` };
  }
  const trouble = TROUBLES[Math.floor(unitOf(`${key}|trouble`) * TROUBLES.length)];
  // The person must be taken to a building of the district other than the one the party is in front of
  const target = others.length ? others[Math.floor(unitOf(`${key}|target`) * others.length)] : undefined;
  return { ...base, kind: "help", target, title: "Someone in trouble", text: `${person} comes up to you in the street and says ${trouble}.` };
}

// Whether a gang is waiting in an alley the party has walked into, in a lawless place
// A nemesis (nemesis.ts) has found the party in an alley: the same ambush, led by the one with the grudge. Nothing is demanded.
export function nemesisAmbush(world: World, district: District, alley: Rect, hunt: { gang: Occupant[]; text: string }, id: string, day: number, hour: number, begun: number): Encounter {
  return { ...ambushEncounter(world, district, alley, hunt.gang, day, hour, begun), id: `${district.id}|${day}|${hour}|alley${alley.x},${alley.y}|nemesis`, title: "Someone has come for you", text: hunt.text, person: hunt.gang[0]?.name ?? "a nemesis", nemesis: id };
}

export function ambushIn(world: World, district: District, alley: Rect, day: number, hour: number): boolean {
  if (lawAt(world, district.settlementId) !== 0) return false;
  return unitOf(`${district.id}|${day}|${hour}|alley${alley.x},${alley.y}`) < AMBUSH_CHANCE;
}

// The encounter of a gang that has been walked in on
export function ambushEncounter(world: World, district: District, alley: Rect, gang: Occupant[], day: number, hour: number, begun: number): Encounter {
  return {
    id: `${district.id}|${day}|${hour}|alley${alley.x},${alley.y}|robbery`,
    kind: "robbery",
    districtId: district.id,
    settlementId: district.settlementId,
    person: "the gang",
    title: "A gang in the alley",
    text: `${gang.length} toughs close in from both ends of the alley, and their boss steps out in front of you: "A toll to use our alley. Or we take it."`,
    phase: "ambush",
    begun,
    alley,
    gang,
    faction: factionAt(world, district.settlementId),
  };
}

// The gang (the leader first): the leader a hard case for the party's level, the rest street
// toughs, from the humanoid stat blocks that are no soldiers of the law. A stat block is a stat
// block: only the name and role say what they are here.
const GANG_LEADERS: [number, string][] = [[1, "wookiee-berserker"], [3, "trandoshan-warrior"], [6, "trandoshan-hunter"]];
export function makeGang(monsters: Sw5eMonster[], equipment: Sw5eEquipment[], level: number, seed: string): Occupant[] {
  const byId = new Map(monsters.map((m) => [m.id, m]));
  const leaderId = [...GANG_LEADERS].reverse().find(([from]) => level >= from)?.[1] ?? GANG_LEADERS[0][1];
  const leader = byId.get(leaderId) ?? byId.get("tusken-brute");
  const tough = byId.get("tusken-raider") ?? byId.get("kolkpravis-warrior");
  if (!leader || !tough) return [];
  const members = Math.max(2, Math.min(4, 2 + Math.floor((level - 1) / 4)));
  const out: Occupant[] = [{ ...statBlockOccupant(leader, equipment, `gang-${seed}-boss`, 1, "gang boss", "hostile"), name: "Gang boss", species: undefined }];
  for (let i = 0; i < members; i++) out.push({ ...statBlockOccupant(tough, equipment, `gang-${seed}-${i + 1}`, 1, "thug", "hostile"), name: `Street tough ${String.fromCharCode(65 + i)}`, species: undefined });
  return out;
}

// ---------------------------------------------------------------------------------------------
// Alleys. A gang waits in the alleys between the buildings of a lawless district (the plan's
// `ways` of kind alley). An alley is walked into when the party is a couple of squares inside it
// from both ends; the gang then starts at its ends, comes to the party and stands round it.
// ---------------------------------------------------------------------------------------------

const alleyLength = (a: Rect) => Math.max(a.width, a.height);
export const alleysOf = (plan?: DistrictPlan): Rect[] => (plan?.ways ?? []).filter((w) => w.kind === "alley" && alleyLength(w) >= 8);
export function alleyAt(plan: DistrictPlan | undefined, x: number, y: number, depth = 2): Rect | undefined {
  return alleysOf(plan).find((a) => {
    if (x < a.x || y < a.y || x >= a.x + a.width || y >= a.y + a.height) return false;
    const along = a.height >= a.width ? y - a.y : x - a.x;
    return along >= depth && alleyLength(a) - 1 - along >= depth;
  });
}
// Where the gang starts: along the two ends of the alley, in turn
export function gangStarts(alley: Rect, count: number): { x: number; y: number }[] {
  const vertical = alley.height >= alley.width;
  return Array.from({ length: count }, (_, i) => {
    const end = i % 2 ? alleyLength(alley) - 1 : 0;
    const across = Math.floor(i / 2) % (vertical ? alley.width : alley.height);
    return vertical ? { x: alley.x + across, y: alley.y + end } : { x: alley.x + end, y: alley.y + across };
  });
}
// Where they stand round the party: the squares of the alley nearest to it, the leader on the
// nearest (the party's own square is left alone)
export function gangSpots(alley: Rect, party: { x: number; y: number }, count: number): { x: number; y: number }[] {
  const squares: { x: number; y: number }[] = [];
  for (let y = alley.y; y < alley.y + alley.height; y++) for (let x = alley.x; x < alley.x + alley.width; x++) if (x !== party.x || y !== party.y) squares.push({ x, y });
  const far = (q: { x: number; y: number }) => Math.max(Math.abs(q.x - party.x), Math.abs(q.y - party.y)) * 10 + Math.abs(q.x - party.x) + Math.abs(q.y - party.y);
  return squares.sort((p, q) => far(p) - far(q) || p.y - q.y || p.x - q.x).slice(0, count);
}
