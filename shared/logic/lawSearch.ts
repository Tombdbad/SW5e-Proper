// The law going through what the party carries: hiding places, a search, and a stop and search in real time.
import type { FightFacts } from "./enhancedItems";
import { gearUse, type GearFacts } from "./partyGear";
import type { Area } from "./worldModel";

// ---- A search by the law (2026-10-21; house rules: the books give a smugglepack's compartment and clandestine clothes' pockets their
// Investigation DC, not when the law looks). Going through a customs post or a security checkpoint where there is any law, and landing
// at a port where it is policed or strict, the party is searched: contraband carried openly is seized; what is hidden is found only if
// the searcher's Investigation check (d20 + 1, 3 or 5 by the law, one roll) meets the hiding place's DC, and then it is seized too.
export const SEARCH_BONUS = [0, 1, 3, 5];
export const searchedAt = (area: Pick<Area, "kind" | "name">) => area.kind === "room" && /^customs (office|lock)|checkpoint/i.test(area.name);
export interface HidingPlace { item: string; lb: number; dc: number }
// Where things can be hidden: a smugglepack's compartment carried, clandestine clothes' pockets worn (their texts: gear.ts containerOf)
// (2026-11-03: and the pockets of clandestine stitching sewn into clothes worn: `fitted`, each a modification's source "Clothes: Mod" and its
// FightFacts.pocket)
export function hidingPlaces(items: GearFacts[], worn: string[], fitted: { source: string; fight: FightFacts }[] = []): HidingPlace[] {
  const out: HidingPlace[] = [];
  for (const item of items) {
    const use = gearUse(item);
    if (use?.kind === "container" && use.hidden) out.push({ item: item.name, lb: use.hidden, dc: use.hiddenDc ?? 15 });
    if (use?.kind === "clothing" && use.pockets && worn.includes(item.name)) out.push({ item: item.name, lb: use.pockets.lb, dc: use.pockets.dc });
  }
  for (const f of fitted) {
    const host = f.source.split(": ")[0];
    if (f.fight.pocket && worn.includes(host)) out.push({ item: f.source, lb: f.fight.pocket.lb, dc: f.fight.pocket.dc });
  }
  return out;
}
// Pounds of hiding room left
export const hidingRoom = (places: HidingPlace[], hidden: Record<string, number>, weight: (name: string) => number) =>
  places.reduce((n, p) => n + p.lb, 0) - Object.entries(hidden).reduce((n, [name, count]) => n + weight(name) * count, 0);
export interface SearchResult { seized: string[]; found: boolean; roll: number; total: number; dc: number; passed?: string[] }
// The search itself: `carried` is every item carried (a name once a piece), `hidden` the pieces hidden of each; `d20` the searcher's die.
// (2026-12-24, house rule: the Disguised weapon property gives advantage on Deception "to hide the nature of" the weapon, the books say no more.) A contraband
// weapon carried openly that is `disguised` is passed off as something else when `bluff`, the party's Deception total with that advantage, meets the
// searcher's total; otherwise it is seized with the rest
export function lawSearch(carried: { name: string; contraband: boolean; disguised?: boolean }[], hidden: Record<string, number>, places: HidingPlace[], law: number, d20: number, bluff?: number): SearchResult {
  const tucked = { ...hidden };
  const open: string[] = [];
  const kept: string[] = [];
  const masked: string[] = [];
  for (const item of carried) {
    if ((tucked[item.name] ?? 0) > 0 && places.length) {
      tucked[item.name]--;
      if (item.contraband) kept.push(item.name);
    } else if (item.contraband) (item.disguised ? masked : open).push(item.name);
  }
  const dc = places.length ? Math.max(...places.map((p) => p.dc)) : 0;
  const total = d20 + (SEARCH_BONUS[Math.max(0, Math.min(3, law))] ?? 0);
  const found = kept.length > 0 && total >= dc;
  const fooled = masked.length > 0 && bluff !== undefined && bluff >= total;
  return { seized: [...open, ...(fooled ? [] : masked), ...(found ? kept : [])], found, roll: d20, total, dc, ...(fooled ? { passed: masked } : {}) };
}

// ---- A stop and search in real time (2026-11-03; the user, for the shooter: "stop and search / fly casual / smuggler outfit / hidden pockets /
// weak minded force powers"; house rules, the books give the law no procedure). In the shooter mode the law's search is not a roll: an officer
// flags the party down and scans it for `STOP.length` seconds while the party stands there. What the officer makes of it is its suspicion (0 to
// 100), which starts from what can be seen (contraband carried openly, heavy armour, the heat the party is under, the officer's Insight against
// the party's Deception) and moves while the scan runs: walking off raises it, running more, standing still and flying casual lowers it; a
// smuggler's outfit or a disguise starts it lower. When the scan ends: under `STOP.waved` the party is waved through, nothing seized; over
// `STOP.thorough` the search is thorough; between, the usual (lawSearch, with the searcher's passive Investigation: 10 + the law's bonus, -5 or
// +5 by how it went, in place of the die). Before it ends the party may try a mind trick (it works on the weak-minded: a save DC over the
// officer's passive Wisdom save, 10 + the law's bonus), a bribe (the party's passive Persuasion against 10 + twice the law, worse when the
// officer is wary), run (it is a crime: the search is on) or fight.
export const STOP = { length: 8, waved: 25, thorough: 60, walk: 6, run: 30, still: 5, bribe: 25 };
export interface StopFactors { openContraband: number; heat: number; heavyArmour: boolean; outfit: boolean; disguised: boolean; insight: number; deception: number; droidPasses?: boolean }
export interface StopState { law: number; t: number; suspicion: number; outcome?: "waved" | "searched" | "tricked" | "bribed" | "ran" | "fought" | "caught"; tried: string[] }
export function stopBegin(law: number, f: StopFactors): StopState {
  const start = 20 + 12 * f.openContraband + 8 * f.heat + (f.heavyArmour ? 10 : 0) - (f.outfit ? 15 : 0) - (f.disguised ? 20 : 0) - (f.droidPasses ? 10 : 0) + 3 * (f.insight - f.deception) + 5 * law;
  return { law, t: STOP.length, suspicion: Math.max(0, Math.min(100, start)), tried: [] };
}
// A moment of the scan: what the party does with its feet
export function stopTick(s: StopState, dt: number, party: { moving: boolean; running: boolean }): StopState {
  if (s.outcome) return s;
  const change = party.running ? STOP.run : party.moving ? STOP.walk : -STOP.still;
  const suspicion = Math.max(0, Math.min(100, s.suspicion + change * dt));
  const t = Math.max(0, s.t - dt);
  return { ...s, t, suspicion, ...(t === 0 ? { outcome: suspicion < STOP.waved ? "waved" : "searched" } : {}) };
}
// The searcher's passive Investigation once the scan is done
export const stopSearchTotal = (s: StopState) => 10 + (SEARCH_BONUS[Math.max(0, Math.min(3, s.law))] ?? 0) + (s.suspicion >= STOP.thorough ? 5 : s.suspicion < 40 ? -5 : 0);
// A mind trick on the officer: the weak-minded (a passive Wisdom save under the power's DC) let the party go; the rest turn hostile
export const stopTrickWorks = (dc: number, law: number) => dc > 10 + (SEARCH_BONUS[Math.max(0, Math.min(3, law))] ?? 0);
// A bribe: what it costs, and whether it takes
export const stopBribeCost = (law: number, heat = 0) => STOP.bribe * (1 + law) * (1 + heat);
export const stopBribeWorks = (persuasion: number, s: StopState) => 10 + persuasion >= 10 + 2 * s.law + (s.suspicion >= STOP.thorough ? 5 : 0);
