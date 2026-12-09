// Weapon Masters: how a weapon type is learned from a Master by a trail of contacts, informants and five trials, and what a Master teaches (moved out of index.ts on
// 2026-12-09, the user's go-ahead to split the giant files a piece at a time). The code is as it was. index.ts re-exports this file, so everything that imports
// these names from "@shared/logic" is unchanged; this file imports index.ts for the world, the quests and the stat blocks, as dogfight.ts and racing.ts do.
import { advanceQuests, ancestor, childrenOf, copyOf, crValue, findPath, isHeld, statBlockOccupant, trailOf, unitOf, type Area, type LootCache, type Occupant, type Quest, type World } from "./index";
import type { Sw5eEquipment, Sw5eMonster } from "../data";
import powerData from "../data/sw5e/powers.json";

// ---------------------------------------------------------------------------------------------
// Weapon Masters (house rule, the user 2026-11-09; stage 1 of AUDIT/TRAINER_QUESTS_DESIGN.md). The books teach a weapon by the Training
// downtime (10 workweeks, 250 cr each); in this game a weapon type is learned from a Master instead. Once the character has been to
// TRAIL_SYSTEMS star systems and gained TRAIL_LEVELS levels since the log began, a teacher can be sought: a contact in a place visited earlier
// tells of a star system, an informant there names the Master's place, and the Master sets five trials, each waiting for a level
// (TRIAL_LEVELS). After the second the character is proficient with the type (simple and martial weapons), after the fifth a master of it
// (house rule: +1 to attack rolls with it, and its exotic weapons are learned too). The log lives in the character's play state.
// Power Masters (stage 2, the user 2026-11-09): the same trail for a school of powers (light, dark or universal Force powers, tech
// powers). A power needs a Master of its school when it is of 6th level or higher, from Expanded Content, of the other kind of casting
// than the character's, or of the alignment opposite theirs (`powerGate`): the first trial opens the school's powers to 5th level, the
// second to 6th, ... the fifth to 9th. One who cannot cast is started on the path by the first trial (an at-will and a 1st-level power of
// the school and points) and taught one power more by each later trial. A weapon trail and a power trail can be followed at once; each
// opens after its own 3 systems and 3 levels. The paid master of the street is gone.
// ---------------------------------------------------------------------------------------------

export type WeaponKind = "blaster" | "vibroweapon" | "lightweapon";
export const WEAPON_KINDS: WeaponKind[] = ["blaster", "vibroweapon", "lightweapon"];
export const WEAPON_KIND_NAMES: Record<WeaponKind, string> = { blaster: "blasters", vibroweapon: "vibroweapons", lightweapon: "lightweapons" };
export const TRAIL_SYSTEMS = 3;
export const TRAIL_LEVELS = 3;
export const TRIAL_LEVELS = [3, 5, 9, 13, 17];
export const PROFICIENT_STAGE = 2;
export const MASTERY_STAGE = 5;
export const MASTERY_ATTACK = 1;

export type PowerSchool = "light" | "dark" | "universal" | "tech";
export const POWER_SCHOOLS: PowerSchool[] = ["light", "dark", "universal", "tech"];
export const POWER_SCHOOL_NAMES: Record<PowerSchool, string> = { light: "light side Force powers", dark: "dark side Force powers", universal: "universal Force powers", tech: "tech powers" };
export type TrailSlot = "weapon" | "power";
export type TrailSubject = WeaponKind | PowerSchool;
export const slotOf = (kind: TrailSubject): TrailSlot => ((WEAPON_KINDS as string[]).includes(kind) ? "weapon" : "power");
export const subjectName = (kind: TrailSubject) => (slotOf(kind) === "weapon" ? WEAPON_KIND_NAMES[kind as WeaponKind] : POWER_SCHOOL_NAMES[kind as PowerSchool]);

// Someone of the trail: placed in `areaId` once the place they are to be found in (`within`: a settlement, or a star system not yet
// mapped) has rooms to put them in
export interface TrailPerson {
  id: string;
  name: string;
  within: string;
  areaId?: string;
  haunt?: string; // what kind of place suits them (a RegExp source)
}

// Who or what a trial puts in the world when it begins: the Master's pupil to beat, a beast to hunt, a stolen weapon to bring back
export interface TrailSpawn {
  trial: number;
  occupant?: Occupant;
  cache?: LootCache;
}

export interface WeaponTrail {
  kind: TrailSubject;
  tradition: string;
  seed: string;
  contact: TrailPerson;
  informant: TrailPerson;
  master: TrailPerson;
  found: boolean;
  stage: number; // trials passed, 0 to 5
  quests: Quest[]; // the search ("trail-find") and, once the Master is found, the trials ("trail-1" to "trail-5")
  spawns: TrailSpawn[];
  insight?: string; // the answer to the last trial
}

export interface TrainingLog {
  startLevel: number;
  systems: string[]; // star systems been to, in order
  places: string[]; // settlements been to, in order
  weapon?: WeaponTrail;
  power?: WeaponTrail;
  // Weapon types and schools of powers mastered (all five trials passed)
  mastered?: { kind: TrailSubject; tradition: string; insight?: string }[];
  // Where each kind of trail's count of systems and levels starts (the log's start, or where the last of that kind ended)
  marks?: Partial<Record<TrailSlot, { systems: number; level: number }>>;
}

// What a character is, for which Master fits them
export interface TrainerTraits {
  species?: string;
  homeworld?: string;
  className?: string;
  background?: string;
  forceAlign?: string;
}

export interface Tradition {
  id: string;
  title: string; // what the Master is, as the contact speaks of them
  kinds: TrailSubject[];
  fit: (t: TrainerTraits) => number;
  haunt: RegExp; // the places such a Master keeps to
  pupil: RegExp; // stat blocks the pupil is drawn from first
  trials: [string, string, string, string, string];
  insight: { question: string; choices: [string, string] };
}

const fitsText = (text: string | undefined, re: RegExp) => re.test(text ?? "");
// Retold kinds of teacher (AUDIT/TRAINER_QUESTS_DESIGN.md 7.3); no names or words from the films and books
export const TRADITIONS: Tradition[] = [
  {
    id: "temple-scholar", title: "a scholar of the old temples who still carries a blade", kinds: ["lightweapon", "light", "universal"],
    fit: (t) => (fitsText(t.forceAlign, /light|universal/i) ? 3 : 0) + (fitsText(t.className, /consular|guardian|sentinel/i) ? 2 : 0),
    haunt: /ruin|temple|shrine|tomb|archive|library|cave/i, pupil: /monk|officer|knight/i,
    trials: ["Spar with the Master's pupil until one of you yields", "Go into the most feared place of this world and come back", "Hunt the beast that troubles the wilds, alone", "Bring back the blade that was stolen from the Master", "Answer the Master's last question"],
    insight: { question: "Your beaten rival kneels and asks for mercy. What do you do?", choices: ["Spare them", "Strike them down"] },
  },
  {
    id: "dark-exile", title: "an exile who learned the blade on the dark side", kinds: ["lightweapon", "dark"],
    fit: (t) => (fitsText(t.forceAlign, /dark/i) ? 4 : 0) + (fitsText(t.species, /sith/i) ? 2 : 0),
    haunt: /ruin|tomb|cave|wreck|vault|crypt/i, pupil: /inquisitor|guard/i,
    trials: ["Defeat the exile's other pupil: there is room for only one", "Spend a night in the most feared place of this world", "Kill the beast that hunts in the wilds, alone", "Take back the blade a rival stole from the exile", "Show the exile what you will do with power"],
    insight: { question: "The exile hands you the beaten pupil's fate. What do you do?", choices: ["Spare them", "Strike them down"] },
  },
  {
    id: "temple-guardian", title: "a guardian of a pilgrims' temple, staff and bow in hand", kinds: ["vibroweapon", "blaster", "universal"],
    fit: (t) => (fitsText(t.forceAlign, /universal/i) ? 2 : 0) + (fitsText(t.className, /monk|consular/i) ? 2 : 0) + (fitsText(t.background, /acolyte|pilgrim|hermit/i) ? 2 : 0),
    haunt: /temple|shrine|monastery|chapel|garden/i, pupil: /monk|guard/i,
    trials: ["Hold the temple door against the guardian's pupil", "Walk the most feared road of this world without turning back", "Drive off the beast that preys on pilgrims", "Recover the relic weapon stolen from the temple", "Answer the guardian's question of faith"],
    insight: { question: "A thief of the temple is caught. What do you do?", choices: ["Let them go, warned", "Hand them to the law"] },
  },
  {
    id: "armorer", title: "a clan armorer who teaches the old warrior ways", kinds: ["blaster", "vibroweapon"],
    fit: (t) => (fitsText(t.species, /mandalorian/i) ? 4 : 0) + (fitsText(t.className, /fighter|scout|berserker/i) ? 2 : 0) + (fitsText(t.background, /bounty|mercenary|soldier/i) ? 2 : 0),
    haunt: /forge|workshop|armory|armoury|hangar|outpost|camp/i, pupil: /trooper|guard|warrior/i,
    trials: ["Beat the armorer's foundling in the ring", "Go where the clan's dead fell and come back", "Hunt the beast and bring its hide to the forge", "Bring back the weapon a thief took from the clan", "Swear, or refuse, the creed"],
    insight: { question: "The armorer asks if you will keep the clan's creed. What do you say?", choices: ["I will keep it", "I go my own way"] },
  },
  {
    id: "desert-tribe", title: "an elder of a desert tribe who fights with the old staff and rifle", kinds: ["vibroweapon", "blaster"],
    fit: (t) => (fitsText(t.species, /tusken/i) ? 4 : 0) + (fitsText(t.homeworld, /tatooine|desert|dune/i) ? 2 : 0) + (fitsText(t.background, /outlaw|outcast|hermit/i) ? 1 : 0),
    haunt: /camp|cave|outpost|ruin|hut/i, pupil: /tusken|raider|brute/i,
    trials: ["Beat the tribe's young warrior with the staff", "Cross the worst ground of this world and come back", "Kill the great beast of the wastes, alone", "Take back the rifle stolen from the tribe", "Choose what the tribe owes its enemies"],
    insight: { question: "A raider who wronged the tribe is in your hands. What do you do?", choices: ["Send them away", "Take their life"] },
  },
  {
    id: "forest-elder", title: "an elder hunter of the forest worlds, bowcaster and axe", kinds: ["blaster", "vibroweapon"],
    fit: (t) => (fitsText(t.species, /wookiee/i) ? 4 : 0) + (fitsText(t.homeworld, /kashyyyk|forest|jungle/i) ? 2 : 0) + (fitsText(t.className, /scout|berserker/i) ? 1 : 0),
    haunt: /lodge|camp|hut|grove|cave|outpost/i, pupil: /wookiee|hunter|berserker/i,
    trials: ["Wrestle the elder's young hunter", "Go down to the dark floor of the wilds and come back", "Hunt the elder's chosen beast, alone", "Bring back the bow a poacher stole", "Decide what a hunter owes the hunted"],
    insight: { question: "The poacher begs to keep a life's hunting. What do you do?", choices: ["Let them go", "Make an end of it"] },
  },
  {
    id: "unarmed-school", title: "a teacher of the old fighting arts, open hand and blade", kinds: ["vibroweapon"],
    fit: (t) => (fitsText(t.species, /echani/i) ? 4 : 0) + (fitsText(t.className, /monk/i) ? 3 : 0) + (fitsText(t.className, /operative/i) ? 1 : 0),
    haunt: /school|dojo|arena|pit|gym|hall|garden/i, pupil: /brawl|wrestler|warrior|monk/i,
    trials: ["Win a bout against the teacher's best pupil", "Fight in the most feared place of this world and come back", "Bring down the beast with your own hands", "Recover the blade stolen from the school", "Answer the teacher's question of restraint"],
    insight: { question: "Your opponent is down and the crowd wants blood. What do you do?", choices: ["Step back", "Finish it"] },
  },
  {
    id: "old-gunslinger", title: "an old gunslinger who has outlived every rival", kinds: ["blaster"],
    fit: (t) => (fitsText(t.className, /operative|scout/i) ? 2 : 0) + (fitsText(t.background, /smuggler|criminal|spacer|scoundrel|gambler/i) ? 3 : 0),
    haunt: /cantina|bar|tavern|den|casino|dock|hangar/i, pupil: /officer|trooper|thug|hunter/i,
    trials: ["Outdraw the gunslinger's last partner", "Walk into the worst place of this world and walk out", "Bring down the beast the bounty boards have posted", "Get back the pistol the gunslinger lost at cards", "Keep your word, or don't"],
    insight: { question: "You can keep your word to a rival and lose the prize, or break it. What do you do?", choices: ["Keep my word", "Take the prize"] },
  },
  {
    id: "cell-leader", title: "a resistance cell leader who trains fighters for the long war", kinds: ["blaster"],
    fit: (t) => (fitsText(t.background, /soldier|rebel|insurgent|resistance|refugee/i) ? 3 : 0) + (fitsText(t.className, /fighter|scout/i) ? 1 : 0),
    haunt: /safehouse|bunker|warehouse|outpost|camp|cellar/i, pupil: /trooper|officer|guard/i,
    trials: ["Beat the cell's best shot in a live drill", "Scout the most dangerous place of this world and report back", "Clear the beast from the cell's supply route", "Recover the rifles taken in a raid", "Obey the cell leader's hardest order, or refuse it"],
    insight: { question: "The leader orders you to leave a wounded prisoner behind. What do you do?", choices: ["Refuse the order", "Obey it"] },
  },
  {
    id: "coven", title: "a witch of a far-off coven who works the Force as old magic", kinds: ["dark", "universal"],
    fit: (t) => (fitsText(t.species, /zabrak|dathomiri/i) ? 3 : 0) + (fitsText(t.homeworld, /dathomir/i) ? 3 : 0) + (fitsText(t.forceAlign, /dark/i) ? 1 : 0),
    haunt: /cave|grove|ruin|shrine|crypt|hut|garden/i, pupil: /shaman|monk|warrior/i,
    trials: ["Best the coven's youngest sister in a duel", "Walk into the haunted place of this world and come back", "Bring the coven the beast's heart", "Recover the talisman a thief took from the coven", "Answer what you would give for power"],
    insight: { question: "The witch offers you power for a promise you cannot unmake. What do you say?", choices: ["I refuse", "I accept"] },
  },
  {
    id: "tech-savant", title: "a reclusive tech savant who rebuilds what others throw away", kinds: ["tech"],
    fit: (t) => (fitsText(t.className, /engineer|scout/i) ? 3 : 0) + (fitsText(t.background, /scientist|engineer|slicer|tinker|scholar/i) ? 2 : 0) + (fitsText(t.species, /droid|ugnaught|jawa|verpine/i) ? 2 : 0),
    haunt: /workshop|junkyard|lab|hangar|garage|droid|archive|warehouse/i, pupil: /tinkerer|engineer|scrapper|officer/i,
    trials: ["Beat the savant's apprentice in a live-fire test", "Recover data from the most dangerous place of this world", "Bring down the beast that wrecks the savant's traps", "Take back the prototype stolen from the workshop", "Decide what the savant's last invention is for"],
    insight: { question: "The savant's last invention could save lives or end them. Which way do you build it?", choices: ["To save lives", "To end them"] },
  },
];

// The teachers of a weapon type, best fitted first
export function masterTraditions(kind: TrailSubject, traits: TrainerTraits): Tradition[] {
  // (a tie goes to the one listed first: a character with no Force alignment is not sent to the dark side)
  return TRADITIONS.filter((t) => t.kinds.includes(kind)).sort((a, b) => b.fit(traits) - a.fit(traits) || TRADITIONS.indexOf(a) - TRADITIONS.indexOf(b));
}

// Add where the character is now to the log: its star system and settlement, once each. Null when nothing changed
export function noteTravel(log: TrainingLog | undefined, world: World, hereId: string, level: number): TrainingLog | null {
  const base: TrainingLog = log ?? { startLevel: level, systems: [], places: [] };
  const system = ancestor(world, hereId, "system")?.id;
  const place = ancestor(world, hereId, "settlement")?.id;
  const systems = system && !base.systems.includes(system) ? [...base.systems, system] : base.systems;
  const places = place && !base.places.includes(place) ? [...base.places, place] : base.places;
  if (log && systems === base.systems && places === base.places) return null;
  return { ...base, systems, places };
}

// How far the character is from being able to seek a Master
// (each kind of trail, weapons or powers, counts from its own mark: the log's start, or where the last trail of that kind ended)
export function trailReadiness(log: TrainingLog | undefined, level: number, slot: TrailSlot = "weapon"): { systems: number; levels: number; open: boolean } {
  const mark = log?.marks?.[slot] ?? { systems: 0, level: log?.startLevel ?? level };
  const systems = Math.max(0, (log?.systems.length ?? 0) - mark.systems);
  const levels = Math.max(0, level - mark.level);
  return { systems, levels, open: !!log && !log[slot] && systems >= TRAIL_SYSTEMS && levels >= TRAIL_LEVELS };
}

const TRAIL_SYLLABLES = ["ka", "ren", "tho", "vel", "mar", "isa", "dun", "or", "zee", "lan", "qua", "bel", "tor", "ny", "sha", "rik", "om", "ves"];
// A made-up name for someone of a trail
function trailName(seed: string): string {
  const part = (salt: string, n: number) => Array.from({ length: n }, (_, i) => TRAIL_SYLLABLES[Math.floor(unitOf(`${seed}|${salt}|${i}`) * TRAIL_SYLLABLES.length)]).join("");
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  return `${cap(part("given", 2))} ${cap(part("family", 2 + Math.floor(unitOf(`${seed}|len`) * 2)))}`;
}

// The best room under an area for someone to wait in: one whose name or type fits `haunt`, then one of a building that does, then any
// room; a building or the area itself when nothing beneath it is mapped yet
function spotUnder(world: World, areaId: string, haunt: RegExp, seed: string): string {
  const under: Area[] = [];
  const walk = (id: string) => childrenOf(world, id).forEach((c) => { under.push(c); walk(c.id); });
  walk(areaId);
  const fits = (a: Area) => haunt.test(`${a.name} ${a.type}`);
  // (not a room behind a secret way in: the player may never find it)
  const rooms = under.filter((a) => a.kind === "room" && !a.secretEntry && !a.occupants.some((o) => o.disposition === "hostile"));
  const building = (a: Area) => (a.parentId ? world.areas[a.parentId] : undefined);
  const ranked = [
    rooms.filter(fits),
    rooms.filter((a) => { const b = building(a); return !!b && fits(b); }),
    rooms,
    under.filter((a) => a.kind === "building"),
    under.filter((a) => a.kind === "settlement"),
  ].find((list) => list.length);
  if (!ranked) return areaId;
  const sorted = [...ranked].sort((a, b) => a.id.localeCompare(b.id));
  return sorted[Math.floor(unitOf(`${seed}|spot`) * sorted.length)].id;
}

const trailOccupant = (p: TrailPerson, role: string): Occupant => ({ id: p.id, name: p.name, role, disposition: "friendly", count: 1, loadout: [] });

// "Back room, The Rusty Coupling, Mos Teth"
function spotName(world: World, areaId: string): string {
  return trailOf(world, areaId).filter((a) => ["planet", "settlement", "building", "room"].includes(a.kind)).reverse().map((a) => a.name).slice(0, 3).join(", ");
}

// Put the trail's people where they can be met, as far as the world is mapped: someone not yet placed goes into a room under the place
// they are to be found in, once it has one; someone whose area lost them (a place re-rolled) is put back. The Master is placed only once
// the informant has spoken. The world and the trail are returned as they were when there is nothing to do.
export function placeTrailPeople(world: World, trail: WeaponTrail): { world: World; trail: WeaponTrail } {
  let next = world;
  let t = trail;
  const keys: ("contact" | "informant" | "master")[] = ["contact", "informant", "master"];
  for (const key of keys) {
    const p = t[key];
    if (!next.areas[p.within]) continue;
    if (key === "master" && !t.quests.find((q) => q.id === "trail-find")?.objectives[2]?.completed) continue;
    let areaId = p.areaId && next.areas[p.areaId] ? p.areaId : undefined;
    if (!areaId) {
      const spot = spotUnder(next, p.within, new RegExp(p.haunt ?? "cantina|bar|tavern|market|port", "i"), `${t.seed}|${key}`);
      if (next.areas[spot].kind === "system") continue; // nothing mapped there yet
      areaId = spot;
    }
    if (p.areaId === areaId && next.areas[areaId].occupants.some((o) => o.id === p.id)) continue;
    if (next === world) next = copyOf(world);
    next.areas[areaId].occupants = [...next.areas[areaId].occupants.filter((o) => o.id !== p.id), trailOccupant(p, key)];
    t = { ...t, [key]: { ...p, areaId } };
  }
  if (t === trail) return { world, trail };
  // The search's objectives point at where the people now are
  const quests = t.quests.map((q) => {
    if (q.id !== "trail-find") return q;
    const objectives = q.objectives.map((o, i) => {
      if (!o.target) return o;
      if (i === 0 && t.contact.areaId) return { ...o, target: { ...o.target, areaId: t.contact.areaId } };
      if (i === 2 && t.informant.areaId) return { ...o, target: { ...o.target, areaId: t.informant.areaId } };
      if ((i === 3 || i === 4) && t.master.areaId) return { ...o, description: i === 3 ? `Go to ${spotName(next, t.master.areaId)}` : o.description, target: { ...o.target, areaId: t.master.areaId } };
      return o;
    });
    return { ...q, objectives };
  });
  return { world: next, trail: { ...t, quests } };
}

const nearestSystems = (world: World, fromId: string, skip: string[]) =>
  Object.values(world.areas)
    .filter((a) => a.kind === "system" && !skip.includes(a.id))
    .map((s) => ({ s, steps: findPath(world, fromId, s.id)?.length ?? Infinity }))
    .filter((x) => Number.isFinite(x.steps))
    .sort((a, b) => a.steps - b.steps || a.s.id.localeCompare(b.s.id))
    .map((x) => x.s);

// Begin the search for a Master of a weapon type. `monsters` and `equipment` are the rules data (the pupil and the beast are stat blocks),
// so this runs on the server. The contact is someone in a settlement visited before (one of another star system first), the informant
// is in the nearest star system not yet been to, and the Master is in the informant's system.
export function startTrail(world: World, data: { monsters: Sw5eMonster[]; equipment: Sw5eEquipment[] }, log: TrainingLog, kind: TrailSubject, traits: TrainerTraits, hereId: string, seed: string): { world: World; log: TrainingLog } | { error: string } {
  const slot = slotOf(kind);
  if (log[slot]) return { error: `You are already following the trail of a Master of ${slot === "weapon" ? "weapons" : "powers"}.` };
  const tradition = masterTraditions(kind, traits)[0];
  if (!tradition) return { error: "No Master teaches that." };
  const hereSystem = ancestor(world, hereId, "system")?.id ?? "";
  const hereSettlement = ancestor(world, hereId, "settlement")?.id;
  const earlier = log.places.filter((id) => world.areas[id] && id !== hereSettlement);
  const contactAt = earlier.find((id) => ancestor(world, id, "system")?.id !== hereSystem) ?? earlier[0];
  if (!contactAt) return { error: "You need to have been somewhere before, where a rumour can be heard." };
  const informantSystem = nearestSystems(world, hereId, [...log.systems, hereSystem])[0] ?? nearestSystems(world, hereId, [hereSystem])[0];
  if (!informantSystem) return { error: "There is no other star system to send you to." };
  const key = `${seed}|${kind}`;
  const contact: TrailPerson = { id: `trail-${seed}-contact`, name: trailName(`${key}|contact`), within: contactAt };
  const informant: TrailPerson = { id: `trail-${seed}-informant`, name: trailName(`${key}|informant`), within: informantSystem.id };
  const master: TrailPerson = { id: `trail-${seed}-master`, name: trailName(`${key}|master`), within: informantSystem.id, haunt: tradition.haunt.source };
  const find: Quest = {
    id: "trail-find",
    title: `Find a Master of ${subjectName(kind)}`,
    description: `Somewhere is ${tradition.title}. Others have heard of them: start where you have been before. (House rule: ${slot === "weapon" ? "weapons are learned from a Master" : "great, rare and foreign powers are learned from a Master"}.)`,
    status: "active",
    ordered: true,
    objectives: [
      { description: `Ask ${contact.name} in ${world.areas[contactAt].name} about a teacher`, completed: false, target: { kind: "serve", areaId: contactAt, person: contact.id } },
      { description: `Travel to ${systemName(informantSystem.name)}`, completed: false, target: { kind: "reach", areaId: informantSystem.id } },
      { description: `Find ${informant.name}, who knows where the Master is`, completed: false, target: { kind: "serve", areaId: informantSystem.id, person: informant.id } },
      { description: "Go where the informant sent you", completed: false, target: { kind: "reach", areaId: informantSystem.id } },
      { description: `Ask ${master.name} to teach you`, completed: false, target: { kind: "serve", areaId: informantSystem.id, person: master.id } },
    ],
  };
  // The pupil (a person of the tradition's kind near the first trial's level) and the beast (near the third's)
  const near = (pool: Sw5eMonster[], cr: number) => [...pool].sort((a, b) => Math.abs(crValue(a.challengeRating) - cr) - Math.abs(crValue(b.challengeRating) - cr) || a.name.localeCompare(b.name))[0];
  const people = data.monsters.filter((m) => m.hitPoints > 0 && /humanoid/i.test(String(m.types ?? "")));
  // (a pupil for one character of the first trial's level, fought alone: challenge 1 or less)
  const pupilBlock = near(people.filter((m) => tradition.pupil.test(m.name) && crValue(m.challengeRating) <= 1), 1) ?? near(people, 1);
  const beasts = data.monsters.filter((m) => m.hitPoints > 0 && /beast/i.test(String(m.types ?? "")));
  const beastBlock = near(beasts, Math.ceil(TRIAL_LEVELS[2] / 2));
  const spawns: TrailSpawn[] = [];
  if (pupilBlock) spawns.push({ trial: 1, occupant: { ...statBlockOccupant(pupilBlock, data.equipment, `trail-${seed}-pupil`, 1, "pupil"), name: `${trailName(`${key}|pupil`)} (the Master's pupil)` } });
  if (beastBlock) spawns.push({ trial: 3, occupant: { ...statBlockOccupant(beastBlock, data.equipment, `trail-${seed}-beast`, 1, "creature"), name: `${beastBlock.name} (the Master's quarry)` } });
  // (a power Master's relic is a holocron, which is no item of the rules data: the case is what is taken back)
  const weapon = slot === "weapon" ? data.equipment.find((e) => new RegExp(`^Martial${kind}$`, "i").test(String((e as { weaponClassification?: string }).weaponClassification ?? ""))) : undefined;
  spawns.push({ trial: 4, cache: { id: `trail-${seed}-relic`, name: slot === "weapon" ? "Stolen weapon case" : "Stolen holocron case", kind: "case", credits: 0, items: weapon ? [{ name: weapon.name, quantity: 1, source: "equipment" }] : [], locked: 12 } });
  const trail: WeaponTrail = { kind, tradition: tradition.id, seed, contact, informant, master, found: false, stage: 0, quests: [find], spawns };
  const placed = placeTrailPeople(world, trail);
  return { world: placed.world, log: { ...log, [slot]: placed.trail } };
}

// "the Hoth System", "the Kessel system"
const systemName = (name: string) => `the ${name}${/system$/i.test(name) ? "" : " system"}`;
const traditionOf = (trail: WeaponTrail) => TRADITIONS.find((t) => t.id === trail.tradition) ?? TRADITIONS[0];
const isTrial = (q: Quest) => /^trail-\d$/.test(q.id);

// The five trials, set when the Master is found. Each waits for its level; its objectives are picked when it begins (advanceTraining)
const ordinalLevel = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
function trialQuests(trail: WeaponTrail): Quest[] {
  return traditionOf(trail).trials.map((title, i) => ({
    id: `trail-${i + 1}`,
    title: `Trial ${i + 1} of ${trail.master.name}: ${title}`,
    description: slotOf(trail.kind) === "power"
      ? `Opens at level ${TRIAL_LEVELS[i]}. Passing it opens ${subjectName(trail.kind)} to ${ordinalLevel(i + 5)} level${i === 0 ? " (and starts one who cannot cast on the path)" : ""}.`
      : i + 1 === PROFICIENT_STAGE ? `Passing it makes you proficient with ${subjectName(trail.kind)}.` : i + 1 === MASTERY_STAGE ? `Passing it makes you a master of ${subjectName(trail.kind)} (house rule: +${MASTERY_ATTACK} to attack with them, exotic ones learned too).` : `Opens at level ${TRIAL_LEVELS[i]}.`,
    status: "inactive" as const,
    gate: TRIAL_LEVELS[i],
    ordered: true,
    objectives: [],
  }));
}

// The objectives of a trial as it begins, read off the Master's world: the pupil in the Master's room, the most dangerous place of the
// Master's planet, the beast in a place held by enemies there, the stolen weapon in another, and the last question
function trialObjectives(world: World, trail: WeaponTrail, i: number): Quest["objectives"] {
  const masterAt = trail.master.areaId ?? trail.master.within;
  const planet = ancestor(world, masterAt, "planet");
  const onPlanet = planet ? Object.values(world.areas).filter((a) => a.id !== masterAt && a.kind !== "planet" && ancestor(world, a.id, "planet")?.id === planet.id) : [];
  const worst = [...onPlanet].sort((a, b) => b.danger - a.danger || a.id.localeCompare(b.id))[0];
  const held = onPlanet.filter(isHeld).sort((a, b) => b.danger - a.danger || a.id.localeCompare(b.id));
  const back = { description: `Return to ${trail.master.name}`, completed: false, target: { kind: "serve" as const, areaId: masterAt, person: trail.master.id } };
  const pupil = trail.spawns.find((s) => s.trial === 1)?.occupant;
  const beast = trail.spawns.find((s) => s.trial === 3)?.occupant;
  if (i === 1) return pupil ? [{ description: `Beat ${pupil.name}`, completed: false, target: { kind: "defeat", areaId: masterAt } }, back] : [back];
  if (i === 2) return worst ? [{ description: `Go to ${spotName(world, worst.id)} and come back`, completed: false, target: { kind: "reach", areaId: worst.id } }, back] : [back];
  if (i === 3) {
    const lair = held.find((a) => a.id !== worst?.id) ?? worst;
    return lair && beast ? [{ description: `Hunt down ${beast.name} at ${spotName(world, lair.id)}`, completed: false, target: { kind: "defeat", areaId: lair.id } }, back] : [back];
  }
  if (i === 4) {
    const den = held[0] ?? worst;
    return den ? [{ description: `Take the ${slotOf(trail.kind) === "weapon" ? "stolen weapon" : "stolen holocron"} back from ${spotName(world, den.id)}`, completed: false, target: { kind: "loot", areaId: den.id, cacheId: `trail-${trail.seed}-relic` } }, back] : [back];
  }
  const ask = traditionOf(trail).insight;
  return [{ description: ask.question, completed: false, target: { kind: "serve", areaId: masterAt, person: trail.master.id, choices: [...ask.choices] } }];
}

// What a trial puts in the world as it begins: the pupil turns on you in the Master's room, the beast waits in its lair, the case is hidden
function spawnTrial(world: World, trail: WeaponTrail, i: number, objectives: Quest["objectives"]): World {
  const spawn = trail.spawns.find((s) => s.trial === i);
  const at = objectives[0]?.target?.areaId;
  if (!spawn || !at || !world.areas[at] || objectives.length < 2) return world;
  const next = copyOf(world);
  const area = next.areas[at];
  if (spawn.occupant && !area.occupants.some((o) => o.id === spawn.occupant!.id)) area.occupants = [...area.occupants, { ...spawn.occupant, disposition: "hostile" }];
  if (spawn.cache && !area.loot.some((c) => c.id === spawn.cache!.id)) area.loot = [...area.loot, spawn.cache];
  return next;
}

// What the trail comes to as the world changes: its people placed as their places are mapped, the search's and the trials' objectives
// ticked (see advanceQuests), the next trial begun once the one before is passed and the character has its level, and the stage raised
// as each is passed. `gained` lists each trial passed this time (its trail's kind and the stage reached). A master made ends the trail
// and marks where the count for the next of its kind starts. Both trails (weapons, powers) are advanced.
export interface TrainingGain {
  slot: TrailSlot;
  kind: TrailSubject;
  stage: number;
  tradition: string;
  seed: string;
}
export function advanceTraining(world: World, log: TrainingLog, hereId: string, level: number): { world: World; log: TrainingLog; finished: Quest[]; changed: boolean; gained: TrainingGain[] } {
  let w = world;
  let next = log;
  let changed = false;
  const finished: Quest[] = [];
  const gained: TrainingGain[] = [];
  for (const slot of ["weapon", "power"] as TrailSlot[]) {
    const trail = next[slot];
    if (!trail) continue;
    const r = advanceTrail(w, trail, hereId, level);
    if (!r.changed) continue;
    changed = true;
    w = r.world;
    finished.push(...r.finished);
    for (let stage = trail.stage + 1; stage <= r.trail.stage; stage++) gained.push({ slot, kind: trail.kind, stage, tradition: trail.tradition, seed: trail.seed });
    next = r.trail.stage >= MASTERY_STAGE
      ? { ...next, [slot]: undefined, mastered: [...(next.mastered ?? []), { kind: r.trail.kind, tradition: r.trail.tradition, insight: r.trail.insight }], marks: { ...(next.marks ?? {}), [slot]: { systems: next.systems.length, level } } }
      : { ...next, [slot]: r.trail };
  }
  return { world: w, log: next, finished, changed, gained };
}

function advanceTrail(world: World, start: WeaponTrail, hereId: string, level: number): { world: World; trail: WeaponTrail; finished: Quest[]; changed: boolean } {
  const placed = placeTrailPeople(world, start);
  let w = placed.world;
  let trail = placed.trail;
  let changed = w !== world || trail !== start;
  const ticked = advanceQuests(w, trail.quests, hereId);
  if (ticked.changed) {
    trail = { ...trail, quests: ticked.quests };
    changed = true;
  }
  const waiting = trail.quests.find((q) => isTrial(q) && q.status === "inactive");
  if (waiting && !trail.quests.some((q) => isTrial(q) && q.status === "active") && level >= (waiting.gate ?? 1)) {
    const i = Number(waiting.id.slice(-1));
    const objectives = trialObjectives(w, trail, i);
    w = spawnTrial(w, trail, i, objectives);
    trail = { ...trail, quests: trail.quests.map((q) => (q.id === waiting.id ? { ...q, status: "active" as const, objectives } : q)) };
    changed = true;
  }
  const passed = trail.quests.filter((q) => isTrial(q) && q.status === "completed").length;
  if (passed !== trail.stage) {
    trail = { ...trail, stage: passed };
    changed = true;
  }
  return { world: w, trail: changed ? trail : start, finished: ticked.finished, changed };
}

// Do what an objective asks of a person (ask, return, answer): only the next objective of its quest, and only where that person is.
// Finding the Master sets the trials. `choice` is the answer to a question.
export function serveTraining(world: World, log: TrainingLog, slot: TrailSlot, questId: string, index: number, hereId: string, choice?: string): { log: TrainingLog; message: string; finished?: Quest } | { error: string } {
  const trail = log[slot];
  const quest = trail?.quests.find((q) => q.id === questId);
  const objective = quest?.objectives[index];
  if (!trail || !quest || quest.status !== "active" || !objective || objective.completed || objective.target?.kind !== "serve") return { error: "There is nothing to do here." };
  if (quest.ordered && quest.objectives.findIndex((o) => !o.completed) !== index) return { error: "Something else has to be done first." };
  const target = objective.target;
  const at = world.areas[target.areaId];
  if (!at || !at.occupants.some((o) => o.id === target.person) || !trailOf(world, hereId).some((a) => a.id === at.id)) return { error: "The one you are looking for is not here." };
  if (target.choices && (!choice || !target.choices.includes(choice))) return { error: "An answer is needed." };
  const objectives = quest.objectives.map((o, i) => (i === index ? { ...o, completed: true } : o));
  const done = objectives.every((o) => o.completed);
  let quests = trail.quests.map((q) => (q.id === questId ? { ...q, objectives, status: done ? ("completed" as const) : q.status } : q));
  const tradition = traditionOf(trail);
  let message: string;
  if (questId === "trail-find" && index === 0) message = `${trail.contact.name} lowers their voice: "There is ${tradition.title}. Go to ${systemName(world.areas[trail.informant.within]?.name ?? "a far")} and ask for ${trail.informant.name}."`;
  else if (questId === "trail-find" && index === 2) message = `${trail.informant.name}: "${trail.master.name} keeps to themselves, not far from here. I'll tell you where, and you didn't hear it from me."`;
  else if (questId === "trail-find" && index === 4) {
    message = `${trail.master.name} looks you over for a long moment. "We will see what you are made of." Five trials, each when you are ready for it.`;
    quests = [...quests, ...trialQuests(trail)];
  } else if (target.choices) message = `${trail.master.name} hears your answer, "${choice}", nods, and says no more about it.`;
  else message = `${trail.master.name}: "Good. Rest, and come back when you are ready for more."`;
  const updated: WeaponTrail = { ...trail, quests, found: trail.found || (questId === "trail-find" && done), insight: target.choices ? choice : trail.insight };
  return { log: { ...log, [slot]: updated }, message, ...(done ? { finished: quests.find((q) => q.id === questId) } : {}) };
}

// The weapon types a character has learned from Masters: proficient (stage 2) or master (stage 5)
export function weaponTraining(log: TrainingLog | undefined): Partial<Record<WeaponKind, "proficient" | "master">> {
  const out: Partial<Record<WeaponKind, "proficient" | "master">> = {};
  for (const m of log?.mastered ?? []) if (slotOf(m.kind) === "weapon") out[m.kind as WeaponKind] = "master";
  const t = log?.weapon;
  if (t && !out[t.kind as WeaponKind] && t.stage >= PROFICIENT_STAGE) out[t.kind as WeaponKind] = t.stage >= MASTERY_STAGE ? "master" : "proficient";
  return out;
}

// The schools of powers a character has trials passed in, 1 to 5 (a school mastered is 5)
export function powerTraining(log: TrainingLog | undefined): Partial<Record<PowerSchool, number>> {
  const out: Partial<Record<PowerSchool, number>> = {};
  for (const m of log?.mastered ?? []) if (slotOf(m.kind) === "power") out[m.kind as PowerSchool] = MASTERY_STAGE;
  const t = log?.power;
  if (t && t.stage > 0) out[t.kind as PowerSchool] = Math.max(out[t.kind as PowerSchool] ?? 0, t.stage);
  return out;
}

// The school a power belongs to: tech, or the Force by its alignment
export interface PowerFacts {
  level: number;
  powerType?: string;
  forceAlignment?: string;
  contentSource?: string;
  source?: string;
}
const isForcePower = (p: PowerFacts) => p.powerType ? p.powerType === "Force" : !!p.forceAlignment && p.forceAlignment !== "None";
export const powerSchool = (p: PowerFacts): PowerSchool => (!isForcePower(p) ? "tech" : /light/i.test(p.forceAlignment ?? "") ? "light" : /dark/i.test(p.forceAlignment ?? "") ? "dark" : "universal");

// How many trials of its school's Master a character needs before learning a power (0: none; house rule, see "Power Masters"): one for a
// power of Expanded Content, of the other kind of casting than theirs, or of the alignment opposite theirs; for a power of 6th level or
// more, its level less four (6th: two ... 9th: five). `caster` is the character's kind of casting; `align` their Force alignment.
export function powerGate(p: PowerFacts, caster: "Force" | "Tech" | "None", align: string): number {
  const force = isForcePower(p);
  const school = powerSchool(p);
  const foreign = caster === "None" || (force ? caster !== "Force" : caster !== "Tech");
  const opposite = (school === "light" && /dark/i.test(align)) || (school === "dark" && /light/i.test(align));
  const rare = (p.contentSource ?? p.source) === "EC";
  return Math.max(p.level >= 6 ? p.level - 4 : 0, foreign || opposite || rare ? 1 : 0);
}

// What a power Master teaches one who cannot cast powers of the school: at the first trial an at-will and a 1st-level power and a pool of
// points (the street master's measure: level plus the casting modifier, at least two); at each later trial one power more, of a level up
// to the trial's number less one, and two points. Powers of Expanded Content are taught too; none already known.
export function schoolTeaching(school: PowerSchool, stage: number, learner: { level: number; known: string[] }, seed: string, castMod = 0): { powers: any[]; points: number } {
  const fits = (p: any, level: number) => powerSchool(p) === school && p.level === level && !learner.known.includes(p.name);
  const pick = (levels: number[], salt: string) => {
    for (const level of levels) {
      const pool = (powerData as any[]).filter((p) => fits(p, level)).sort((a, b) => a.name.localeCompare(b.name));
      if (pool.length) return pool[Math.floor(unitOf(`${seed}|${salt}`) * pool.length)];
    }
    return undefined;
  };
  if (stage <= 1) return { powers: [pick([0], "at-will"), pick([1], "first")].filter(Boolean), points: Math.max(2, Math.min(14, learner.level + castMod)) };
  const top = Math.min(4, stage - 1);
  const power = pick(Array.from({ length: top + 1 }, (_, i) => top - i), `stage${stage}`);
  return { powers: power ? [power] : [], points: 2 };
}
