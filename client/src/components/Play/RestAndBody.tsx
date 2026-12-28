// Rest, substances taken and worn off, tools worked with, and food and lodging as the days go by.
import { type Companion, hitDieOfSize, piecesWith, trailOf, shipModNamed, shipModEffects, clearAlarms, clockText, DAY, type GearUse, boonOf, type Boon, foodOf, passDays, type Base, type World, type Area, type PartyShip, type ToolFacts, type Supplies } from "@shared/logic";
import { combatFeatures, savedPools } from "@/lib/sw5e/characterCalculation";
import { rollDamage } from "@/lib/stores/useCombat";
import { modifier, type PlayState } from "@/components/Play/playState";
import { toast } from "sonner";
import { rollOnTable } from "@/lib/stores/useDice";
import type { TableDie } from "@/lib/sw5e/dice";
import { useClock } from "@/components/Map/LocalMap";
import type { QueryClient } from "@tanstack/react-query";

export interface UseRestAndBodyNeeds {
  die: (sides: number) => number;
  isOrganic: (c: { creature?: string; }) => boolean;
  party: Companion[];
  beasts: Companion[];
  play: PlayState;
  character: any;
  inCombat: boolean;
  lastSavedOther: React.MutableRefObject<number | null>;
  hitDiceLeft: number;
  hpCap: (tired?: number) => number;
  hitDie: number;
  lastSavedHp: React.MutableRefObject<number | null>;
  consume: (name: string, uses?: number) => { equipment: string[]; charges: Record<string, number>; };
  lastSavedPoints: React.MutableRefObject<number | null>;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
  level: number;
  dayPlace: () => { where: "ship" | "settlement" | "wild"; water: boolean; hot: boolean; capacity: number; conMod: number; survival: number; forageDc: number; garden: boolean; };
  baseHere: Base | undefined;
  world: World | null;
  here: Area | null;
  wearingNow: string[];
  faceOf: (edge: number, first: number, second?: number) => number;
  aboardShip: PartyShip | undefined;
  knownPowers: any[];
  clockNow: () => number;
  addictionLevel: number;
  ownD20: () => number;
  restTool: string;
  toolsCarried: string[];
  toolInfo: (name: string) => ToolFacts | undefined;
  proficiency: number;
  toolRoll: (name: string, dc: number, what: string, ability?: string, extra?: number) => Promise<{ success: boolean; total: number; roll: number; bonus: number; cancelled?: boolean; }>;
  weaponFits: (boon: Boon) => boolean;
  supplies: Supplies;
  queryClient: QueryClient;
  gameCharacterId: number | undefined;
  factsOf: (name: string) => any;
}

export function useRestAndBody({
  die, isOrganic, party, beasts, play, character, inCombat, lastSavedOther, hitDiceLeft, hpCap, hitDie, lastSavedHp, consume, lastSavedPoints,
  saveCharacter, saveCampaign, pass, level, dayPlace, baseHere, world, here, wearingNow, faceOf, aboardShip, knownPowers, clockNow, addictionLevel,
  ownD20, restTool, toolsCarried, toolInfo, proficiency, toolRoll, weaponFits, supplies, queryClient, gameCharacterId, factsOf,
}: UseRestAndBodyNeeds) {
  // What a rest does for the companions: each spends a Hit Die on a short rest (the fallen are
  // brought round with 1 hit point), all hit points back on a long one; a meal adds to a short
  // rest's healing, and droids mended by astrotech's implements get a die more
  const restParty = (long: boolean, work: Awaited<ReturnType<typeof workTool>>): { party: Companion[]; beasts: Companion[]; notes: string[] } => {
    const notes: string[] = [];
    const tend = (c: Companion) => {
      if (long) return { ...c, hp: c.maxHp };
      if (c.hp >= c.maxHp && c.hp > 0) return c;
      const base = Math.max(1, die(hitDieOfSize(c.size)) + (c.saves?.constitution ?? 0));
      const extra = (work?.mealHp ?? 0) + (work?.repairDie && !isOrganic(c) ? die(work.repairDie) : 0);
      return { ...c, hp: Math.min(c.maxHp, Math.max(c.hp, 0) + base + extra) };
    };
    if (party.length) notes.push(long ? "companions back to full" : "companions tended");
    return { party: party.map(tend), beasts: beasts.map(tend), notes };
  };
  // Uses of features a rest gives back: a short rest those that come back on one (and the focus
  // points), a long rest all of them
  const restoredUses = (kind: "short" | "long"): Record<string, number> => {
    const used = { ...(play.featureUses ?? {}) };
    if (kind === "long") return {};
    for (const f of combatFeatures(character)) if (f.uses?.recharge === "short") delete used[f.pool];
    delete used.focus;
    // (an item's uses that come back with a short rest: fightWithItems)
    for (const k of Object.keys(used)) if (k.startsWith("item~")) delete used[k];
    return used;
  };
  const shortRest = async () => {
    if (!character || inCombat) return;
    const changes: Record<string, any> = {};
    const notes: string[] = [];
    for (const pool of savedPools(character)) {
      if (pool.kind !== "Tech" || pool.current >= pool.max) continue;
      changes[pool.field.current] = pool.max;
      if (pool.field.current === "currentOtherPoints") lastSavedOther.current = pool.max;
      notes.push("tech points restored");
    }
    const work = await workTool("short");
    let spentDie = false;
    if (hitDiceLeft > 0 && character.currentHp < hpCap()) {
      const healed = Math.max(0, rollDamage(`1d${hitDie}`, false) + modifier(character.abilityScores?.constitution)) + (work?.mealHp ?? 0);
      changes.currentHp = lastSavedHp.current = Math.min(hpCap(), character.currentHp + healed);
      changes.hitDiceUsed = (character.hitDiceUsed ?? 0) + 1;
      spentDie = true;
      notes.push(`a Hit Die (d${hitDie}) restores ${healed} hit points`);
    }
    // Resting clears what was prepared before, and a coat of poison dries
    let state: PlayState = { ...play, boon: undefined, poison: undefined, featureUses: restoredUses("short") };
    if (work) {
      if (work.boon) state.boon = work.boon;
      if (work.food) Object.assign(changes, { equipment: consume(work.food).equipment });
      if (work.herbal && (character.conditions ?? []).some((c: string) => /poison|disease/i.test(c))) changes.conditions = (character.conditions ?? []).filter((c: string) => !/poison|disease/i.test(c));
      notes.push(work.note);
    }
    // Features that give points back at the end of a short rest (Force Recovery), each used once for its pool
    for (const f of combatFeatures(character)) {
      if (!f.onRest || (f.uses && (state.featureUses?.[f.pool] ?? 0) >= f.uses.max)) continue;
      // (into the pool of the kind it names: a force-and-tech multiclass keeps two)
      const pools = savedPools(character);
      const pool = pools.find((p) => p.kind.toLowerCase() === f.onRest!.kind) ?? pools[0];
      const field = pool?.field.current ?? "currentForcePoints";
      const max = pool?.max ?? character.maxForcePoints ?? 0;
      const have = changes[field] ?? character[field] ?? 0;
      if (have >= max) continue;
      const amount = Math.max(1, (f.onRest.points.dice ? rollDamage(f.onRest.points.dice, false) : 0) + f.onRest.points.flat);
      changes[field] = Math.min(max, have + amount);
      if (field === "currentForcePoints") lastSavedPoints.current = changes[field];
      else lastSavedOther.current = changes[field];
      state.featureUses = { ...(state.featureUses ?? {}), [f.pool]: (state.featureUses?.[f.pool] ?? 0) + 1 };
      notes.push(`${f.name}: ${changes[field] - have} ${f.onRest.kind} points back`);
    }
    const healed = restParty(false, work);
    notes.push(...healed.notes);
    if (spentDie || Object.keys(changes).length || party.length || state.boon !== play.boon || play.poison || JSON.stringify(state.featureUses) !== JSON.stringify(play.featureUses ?? {})) {
      saveCharacter({ ...changes, playState: state, ...(party.length || beasts.length ? { companionData: { ...(character.companionData ?? {}), party: healed.party, beasts: healed.beasts } } : {}) });
    }
    saveCampaign(pass(60));
    toast.info(`Short rest (1 hour): ${notes.filter(Boolean).join("; ") || (hitDiceLeft ? "nothing to recover" : "no Hit Dice left")}.`);
  };
  const rest = async () => {
    if (!character || inCombat) return;
    if (character.currentHp < 1) {
      toast.error("A long rest needs at least 1 hit point to begin with.");
      return;
    }
    lastSavedHp.current = character.maxHp;
    lastSavedPoints.current = character.maxForcePoints;
    const work = await workTool("long");
    const state: PlayState = { ...play, boon: undefined, poison: undefined, featureUses: {} };
    if (work?.boon) state.boon = work.boon;
    const regained = Math.max(1, Math.floor(level / 2)) + (work?.mealDice ?? 0);
    const extra: Record<string, any> = {};
    if (work?.food) extra.equipment = consume(work.food).equipment;
    const poisoned = work?.herbal && (character.conditions ?? []).some((c: string) => /poison|disease/i.test(c));
    if (poisoned) extra.conditions = (character.conditions ?? []).filter((c: string) => !/poison|disease/i.test(c));
    // A day without a substance, and a long rest, may lower an addiction
    const clean = detox();
    if (clean.playState) state.addiction = clean.playState.addiction;
    const healed = restParty(true, work);
    // Sleeping in the wild (house rules; the books leave camping to the GM): without a bedroll, a tent or a shelter only a quarter of
    // the spent Hit Dice come back (as the book's Resting in Armor variant); on an ice world the night's cold calls for a DC 10
    // Constitution save or a level of exhaustion (the DMG's extreme cold, once a rest), unless a tent or shelter, a heat generator with a
    // cell to run it, or resistance to cold keeps it off (a blanket gives advantage)
    const camp = dayPlace().where === "wild";
    const gear = (pattern: RegExp) => ((character.equipment ?? []) as string[]).some((n) => pattern.test(n));
    // (a tent or shelter in the pack, or one pitched at the base here)
    const sheltered = gear(/^tent|^emergency shelter/i) || piecesWith(baseHere, "shelter").length > 0;
    const bedded = sheltered || gear(/^bedroll/i);
    const land = world && here ? trailOf(world, here.id).find((a) => a.kind === "planet")?.type : undefined;
    let coldLevel = 0;
    const campNotes: string[] = [];
    if (camp && !bedded) campNotes.push("Sleeping rough (no bedroll, tent or shelter): a quarter of the Hit Dice back (house rule)");
    if (camp && land === "ice" && !sheltered && !gear(/^heat generator/i) && !(play.wearing ?? []).some((n) => /diving suit/i.test(n))) {
      const twice = gear(/^blanket/i) || wearingNow.some((n) => /traveler/i.test(n));
      const [a, b] = await rollOnTable("The cold of the night (Constitution)", (twice ? ["d20", "d20"] : ["d20"]) as TableDie[]);
      const roll = faceOf(twice ? 1 : 0, a, b);
      const total = roll + modifier(character.abilityScores?.constitution);
      if (total < 10) {
        coldLevel = 1;
        campNotes.push(`The cold of the night: Constitution ${total} against DC 10, a level of exhaustion`);
      } else campNotes.push(`The cold of the night: Constitution ${total} against DC 10, you keep warm`);
    }
    // Aboard the party's ship, its suites give the rest more (Starships of the Galaxy, suite systems; see shipyard.ts SuiteRest)
    const suites = aboardShip ? (aboardShip.mods ?? []).map((m) => shipModNamed(m.name)).filter(Boolean).map((row) => ({ name: row!.name, rest: shipModEffects(row!).rest })).filter((x) => x.rest) : [];
    const allDice = suites.some((x) => x.rest!.hitDice === "all");
    const moreDice = suites.reduce((n, x) => n + (typeof x.rest!.hitDice === "number" ? x.rest!.hitDice : 0), 0);
    const lessTired = Math.max(1, ...suites.map((x) => x.rest!.exhaustion ?? (x.rest!.biobed ? 4 : 1)));
    if (suites.some((x) => x.rest!.firstAttack)) state.firstAttack = true;
    const firstCheck = suites.map((x) => x.rest!.firstCheck).filter(Boolean) as (string[] | "any")[];
    if (firstCheck.length) state.firstCheck = firstCheck.includes("any") ? "any" : [...new Set(firstCheck.flat() as string[])];
    const forceUser = (character.forcePowers ?? []).length > 0;
    const topLevel = Math.max(0, ...knownPowers.map((p: any) => Number(p.level) || 0));
    const tempPoints = suites.some((x) => (forceUser ? x.rest!.tempForce : x.rest!.tempTech)) && knownPowers.length
      ? Math.max(1, topLevel + (forceUser ? Math.max(modifier(character.abilityScores?.wisdom), modifier(character.abilityScores?.charisma)) : modifier(character.abilityScores?.intelligence)))
      : 0;
    const roughDice = camp && !bedded ? Math.max(1, Math.floor(level / 4)) : regained;
    // Exhaustion from hunger and thirst stays until the character has eaten and drunk (the book)
    const floorTired = Math.max(0, play.supplies?.lack ?? 0);
    const tiredAfter = (character.exhaustionLevel ?? 0) > 0 || coldLevel ? Math.max(floorTired, Math.min(floorTired > 0 ? character.exhaustionLevel ?? 0 : 6, (character.exhaustionLevel ?? 0) - lessTired + coldLevel)) : 0;
    lastSavedHp.current = hpCap(tiredAfter);
    await saveCharacter({
      currentHp: hpCap(tiredAfter),
      currentForcePoints: character.maxForcePoints + tempPoints,
      ...(character.maxOtherPoints ? { currentOtherPoints: (lastSavedOther.current = character.maxOtherPoints) } : {}),
      hitDiceUsed: allDice ? 0 : Math.max(0, (character.hitDiceUsed ?? 0) - roughDice - moreDice),
      ...((character.exhaustionLevel ?? 0) > 0 || coldLevel ? { exhaustionLevel: tiredAfter } : {}),
      playState: state,
      ...(party.length || beasts.length ? { companionData: { ...(character.companionData ?? {}), party: healed.party, beasts: healed.beasts } } : {}),
      ...extra,
    });
    saveCampaign({ ...pass(8 * 60), ...(world && Object.values(world.areas).some((a) => a.alarm) ? { galaxyMap: clearAlarms(world) } : {}) });
    toast.info(`Long rest (8 hours): hit points and power points restored, ${allDice ? "all" : roughDice + moreDice} Hit Dice regained.${work?.note ? ` ${work.note}.` : ""}${party.length ? " Your companions are back to full." : ""} Alarms have died down.${suites.length ? ` Aboard: ${suites.map((x) => x.name).join(", ")}${tempPoints ? ` (${tempPoints} temporary points)` : ""}.` : ""}${campNotes.length ? ` ${campNotes.join(". ")}.` : ""}${floorTired ? " Hunger and thirst keep their exhaustion until you eat and drink." : ""}`);
  };

  // Wait: an hour, or until the next morning (07:00) or evening (18:00)
  const waitFor = (minutes: number, what: string) => {
    saveCampaign(pass(minutes));
    toast.info(`${what}: it is ${clockText(useClock.getState().minutes)}.`);
  };
  const until = (hour: number) => {
    const now = useClock.getState().minutes;
    const today = now - (now % DAY) + hour * 60;
    return (today > now ? today : today + DAY) - now;
  };

  // House rule, not in the books: a dead character can be brought back so the campaign can go on
  const revive = () => {
    lastSavedHp.current = 1;
    saveCharacter({ currentHp: 1, conditions: [] });
    toast.info("House rule: revived with 1 hit point.");
  };
  const takeSubstance = (name: string, use: Extract<GearUse, { kind: "substance" }>, state: PlayState) => {
    const now = clockNow();
    const changes: Record<string, any> = {};
    let note = "";
    let addiction = addictionLevel;
    // Taking another while high or low: a saving throw against addiction first
    const busy = state.substance;
    if (busy) {
      const roll = ownD20() + modifier(character.abilityScores?.constitution);
      if (roll < use.constitutionDc) {
        addiction = Math.min(6, addiction + 1);
        note += `Addiction save failed (${roll} against ${use.constitutionDc}): level ${addiction}. `;
      }
    }
    const carriedLow = busy?.phase === "low" ? Math.max(0, busy.ends - now) : 0;
    const lowMinutes = 10 * (addiction >= 3 ? 4 : addiction >= 1 ? 2 : 1) + carriedLow;
    const boost = use.poolDice ? Math.max(1, rollDamage(use.poolDice, false) >> (addiction >= 4 ? 1 : 0)) : 0;
    const reduce = use.lowDice ? rollDamage(use.lowDice, false) : 0;
    // A graded spice's die and hours (its text: "an additional d12 ... For the next hour ... a low that lasts 8 hours")
    const graded = (use.lowMinutes ?? 10) * (addiction >= 3 ? 4 : addiction >= 1 ? 2 : 1) + carriedLow;
    const high = { name, ability: use.ability, pool: use.pool, phase: "high" as const, ends: now + Math.max(10, use.highMinutes ?? 10), lowMinutes: use.lowMinutes ? graded : lowMinutes, boost, reduce, temp: use.temp, wisdomDc: use.wisdomDc, constitutionDc: use.constitutionDc, die: use.die ?? 3 };
    if (boost) {
      // Current and maximum tech or force points rise together
      changes.maxForcePoints = (character.maxForcePoints ?? 0) + boost;
      changes.currentForcePoints = (character.currentForcePoints ?? 0) + boost;
      lastSavedPoints.current = changes.currentForcePoints;
    }
    note += `a high${use.ability ? ` (+d${use.die ?? 3} on ${use.ability} checks, attacks and saves)` : ""}${boost ? ` (+${boost} points)` : ""}${use.temp ? ` (${use.temp} temporary hit points each turn in a fight)` : ""}, until your next check or fight`;
    return { state: { ...state, addiction, substance: high, lastSubstance: now }, changes, note };
  };

  // The high ends (it was used, or ten minutes went by): a Wisdom saving throw against the low
  const endHigh = (reason: string) => {
    const s = play.substance;
    if (!character || !s || s.phase !== "high") return;
    const changes: Record<string, any> = {};
    if (s.boost) {
      changes.maxForcePoints = Math.max(0, (character.maxForcePoints ?? 0) - s.boost);
      changes.currentForcePoints = Math.max(0, Math.min(changes.maxForcePoints, (character.currentForcePoints ?? 0) - s.boost));
      lastSavedPoints.current = changes.currentForcePoints;
    }
    const roll = ownD20() + modifier(character.abilityScores?.wisdom);
    const saved = roll >= s.wisdomDc;
    if (saved) {
      saveCharacter({ ...changes, playState: { ...play, substance: undefined } });
      toast.info(`${s.name}: the high ends (${reason}). Wisdom save ${roll} against ${s.wisdomDc}: no low.`);
      return;
    }
    // The low reverses the high
    if (s.boost) {
      changes.maxForcePoints = Math.max(0, changes.maxForcePoints - s.boost);
      changes.currentForcePoints = Math.max(0, Math.min(changes.maxForcePoints, changes.currentForcePoints - s.boost));
    }
    if (s.reduce) {
      changes.maxHp = Math.max(1, character.maxHp - s.reduce);
      changes.currentHp = lastSavedHp.current = Math.max(1, Math.min(changes.maxHp, character.currentHp - s.reduce));
    }
    saveCharacter({ ...changes, playState: { ...play, substance: { ...s, phase: "low", ends: clockNow() + s.lowMinutes } } });
    toast.error(`${s.name}: the high ends (${reason}). Wisdom save ${roll} against ${s.wisdomDc}: a low for ${s.lowMinutes} minutes (-d3 with ${s.ability ?? "its ability"})${s.reduce ? `, ${s.reduce} fewer hit points` : ""}.`);
  };
  // The low ends: a Constitution saving throw against addiction
  const endLow = () => {
    const s = play.substance;
    if (!character || !s || s.phase !== "low") return;
    const changes: Record<string, any> = {};
    if (s.boost) {
      changes.maxForcePoints = (character.maxForcePoints ?? 0) + s.boost;
    }
    if (s.reduce) changes.maxHp = character.maxHp + s.reduce;
    const roll = ownD20() + modifier(character.abilityScores?.constitution);
    const hooked = roll < s.constitutionDc;
    const addiction = Math.min(6, addictionLevel + (hooked ? 1 : 0));
    saveCharacter({ ...changes, playState: { ...play, substance: undefined, addiction } });
    toast[hooked ? "error" : "info"](`${s.name}: the low ends. Constitution save ${roll} against ${s.constitutionDc}: ${hooked ? `you are hooked (addiction level ${addiction})` : "no addiction"}.`);
  };

  // Abstaining for a day and a long rest: a Wisdom save to lower the level of addiction (see rest)
  const detox = (): Record<string, any> => {
    if (!addictionLevel || play.substance) return {};
    const last = play.lastSubstance ?? -Infinity;
    if (clockNow() - last < DAY) return {};
    const roll = ownD20() + modifier(character.abilityScores?.wisdom);
    const dc = 10 + addictionLevel;
    if (roll >= dc) {
      toast.success(`A day without: Wisdom save ${roll} against ${dc}. Addiction falls to level ${addictionLevel - 1}.`);
      return { playState: { ...play, addiction: addictionLevel - 1 } };
    }
    toast.info(`A day without: Wisdom save ${roll} against ${dc}. The craving holds.`);
    return {};
  };
  // What the chosen tool does for this rest: the check (DC 15) and what it gives. Returns what the
  // rest should add: a prepared boon for the next fight, extra healing from a meal, a cure.
  const workTool = async (rest: "short" | "long") => {
    if (!restTool || !toolsCarried.includes(restTool)) return null;
    const info = toolInfo(restTool);
    const boon = info ? boonOf(info, proficiency) : undefined;
    if (!info || !boon) return null;
    const result: { boon?: Boon; mealHp?: number; mealDice?: number; herbal?: boolean; repairDie?: number; credit?: number; note: string; food?: string } = { note: "" };
    if (boon.kind === "meal") {
      const food = (character.equipment ?? []).find((n: string) => /rations/i.test(n));
      if (!food) {
        toast.error("A meal needs food: you carry no rations.");
        return null;
      }
      result.food = food;
    }
    const check = await toolRoll(restTool, 15, `${boon.feature}`);
    if (!check.success) return { note: `${boon.feature} failed.` } as typeof result;
    if (boon.kind === "meal") {
      if (rest === "short") result.mealHp = 1;
      else result.mealDice = 2;
      result.note = rest === "short" ? "a meal: one extra hit point for each Hit Die spent, you and up to five companions" : "a meal: two more Hit Dice regained, and advantage on Constitution saves against disease for a day";
    } else if (boon.kind === "herbal") {
      result.herbal = true;
      result.note = "herbal remedies cure one poison or disease";
    } else if (boon.kind === "repair") {
      result.repairDie = boon.die;
      result.note = `droids regain d${boon.die} extra for each Hit Die they spend`;
    } else if (!weaponFits(boon) && boon.kind !== "check" && boon.kind !== "medpac" && boon.kind !== "poison" && boon.kind !== "note" && boon.kind !== "ac") {
      result.note = `${boon.feature} worked, but you carry nothing to use it on (${boon.weapon})`;
    } else {
      result.boon = boon;
      result.note = boon.die ? `${boon.feature}: a d${boon.die} for ${boon.kind === "ac" ? "armor class against one attack" : boon.kind === "check" ? "one check" : boon.kind === "medpac" ? "the next medpac (the most it can give)" : `one ${boon.kind}`}, until your next rest` : `${boon.feature} ready until your next rest`;
    }
    return result;
  };
  // The days up to `upTo` lived out (passDays). By default where the party is now; a journey says how it was spent (2026-10-26: all the
  // days of a five-day passage were judged by the place it ended at, outside a settlement, so a passenger with no water of their own
  // died of thirst on the way): a paying passenger is fed and watered aboard (house rule: the fare includes board), the party's own
  // ship has its water and the pack's rations (or its hydroponics), and days on the roads are days in the wild
  const liveDays = (upTo: number, how?: "passenger" | "ship" | "wild") => {
    if (!character || upTo <= supplies.day) return;
    const latestPlay = (queryClient.getQueryData<any>(["game-character", gameCharacterId])?.playState ?? play) as PlayState;
    if (how === "passenger") {
      saveCharacter({ playState: { ...latestPlay, supplies: { ...supplies, day: upTo, hungry: 0, water: Math.max(supplies.water, dayPlace().capacity) } } });
      return;
    }
    const place = how ? { ...dayPlace(), where: how === "ship" ? ("ship" as const) : ("wild" as const) } : dayPlace();
    const rations = ((character.equipment ?? []) as string[]).filter((n) => !!foodOf({ name: n, description: factsOf(n)?.description }));
    const r = passDays(supplies, upTo, place, character.credits ?? 0, rations, Math.random);
    const equipment = [...((character.equipment ?? []) as string[])];
    for (const n of r.eaten) equipment.splice(equipment.indexOf(n), 1);
    const exhausted = Math.min(6, (character.exhaustionLevel ?? 0) + r.exhaustion);
    saveCharacter({
      // (credits only when something was paid: a journey's own save of a fare must not be undone by a stale figure)
      ...(r.cost ? { credits: (character.credits ?? 0) - r.cost } : {}),
      ...(r.eaten.length ? { equipment } : {}),
      ...(r.exhaustion ? { exhaustionLevel: exhausted, ...(exhausted >= 6 ? { conditions: Array.from(new Set([...(character.conditions ?? []), "Dead"])) } : {}) } : {}),
      playState: { ...latestPlay, supplies: r.supplies },
    });
    return { r, exhausted };
  };

  return {
    endHigh, takeSubstance, endLow, liveDays, revive, shortRest, rest, waitFor, until,
  };
}
