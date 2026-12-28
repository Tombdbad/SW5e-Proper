// The law stopping and searching the party, what can be done about people on watch, and falls out of doors.
import { watchersOf, ALERT, stopTrickWorks, SEARCH_BONUS, heatLevel, heatAt, settlementOf, stopBribeCost, stopBribeWorks, STOP, lawAt, hidingPlaces, isContraband, stopBegin, lawSearch, fallPlan, fallOutcome, type Area, type StopState, type World, type FightFacts, type PartyShip, type FallGear } from "@shared/logic";
import { toast } from "sonner";
import { realtimePowers } from "@/lib/sw5e/realtimePowers";
import { castingStats, powerCost } from "@/lib/sw5e/rules";
import { modifier, type PlayState, type CheckPlan, type CheckResult } from "@/components/Play/playState";
import { Button } from "@/components/ui/button";
import type { PlayMode } from "@shared/logic/shooter";
import type { QueryClient } from "@tanstack/react-query";
import type { Pull } from "@shared/logic/roomLayout";

export interface UseLawAndWatchNeeds {
  here: Area | null;
  alert: number;
  abilityCheck: (what: string, dc: number, abilities: string[], _trained?: boolean, more?: Partial<CheckPlan>) => Promise<boolean>;
  skilled: (skill: string) => any;
  cancelledCheck: React.MutableRefObject<boolean>;
  setWatch: (level: number, pass?: boolean) => void;
  character: any;
  stop: (StopState & { areaId: string; why: string; }) | null;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  setStop: React.Dispatch<React.SetStateAction<(StopState & { areaId: string; why: string; }) | null>>;
  world: World | null;
  clockNow: () => number;
  latestWorld: () => World | undefined;
  queryClient: QueryClient;
  gameCharacterId: number | undefined;
  factsOf: (name: string) => any;
  fightItems: { source: string; fight: FightFacts; }[];
  playMode: PlayMode;
  ships: PartyShip[];
  gravityNow: () => Pull;
  fallGear: (jumped: boolean) => FallGear;
  askCheck: (plan: CheckPlan) => Promise<CheckResult | null>;
  fallDamage: (dice: number, sides: number, halved: boolean) => number;
  lastSavedHp: React.MutableRefObject<number | null>;
  allowed: boolean;
  inCombat: boolean;
  dead: any;
  skillGate: (skill: string, ability: string, dc: number) => string;
  fight: () => void;
}

export function useLawAndWatch({
  here, alert, abilityCheck, skilled, cancelledCheck, setWatch, character, stop, saveCharacter, setStop, world, clockNow, latestWorld, queryClient,
  gameCharacterId, factsOf, fightItems, playMode, ships, gravityNow, fallGear, askCheck, fallDamage, lastSavedHp, allowed, inCombat, dead, skillGate,
  fight,
}: UseLawAndWatchNeeds) {
  // Talking to those who stopped you: Charisma against 10 + their Wisdom + how dangerous the
  // place is; threats work on those already facing you down, but are harder
  const talkDC = () => (here ? 10 + Math.max(0, ...watchersOf(here).map((o) => o.saves?.wisdom ?? 0)) + here.danger + (alert >= ALERT.confronting ? 5 : 0) : 10);
  const talk = async (skill: "deception" | "persuasion" | "intimidation") => {
    if (!here) return;
    const dc = talkDC();
    const passed = await abilityCheck(skill.charAt(0).toUpperCase() + skill.slice(1), dc, ["charisma"], skilled(skill));
    if (cancelledCheck.current) return;
    if (passed) {
      setWatch(ALERT.suspicious, true);
      toast.info("They let you pass, and keep an eye on you.");
    } else setWatch(alert + 1);
  };
  const stopPowers = () => {
    const known = [...(character?.forcePowers ?? []), ...(character?.techPowers ?? [])];
    const read = realtimePowers(known, Number(character?.level) || 1, character?.abilityScores, 99);
    const mind = read.find((p) => p.kind === "mind");
    const disguise = known.find((p: any) => /disguise yourself|alter your form|change the appearance of any number of creatures|illusory copy/i.test(String(p.description ?? "")));
    return { mind, mindRaw: mind && known.find((p: any) => p.name === mind.name), disguise };
  };
  const stopAct = (what: "trick" | "disguise" | "bribe" | "run" | "fight") => {
    if (!stop || stop.outcome || !character) return;
    const s = stop;
    const tried = [...s.tried, what];
    const points = Number(character.currentForcePoints) || 0;
    if (what === "trick") {
      const { mind, mindRaw } = stopPowers();
      if (!mind || !mindRaw) return;
      if (points < mind.cost) return void toast.error(`Not enough points for ${mind.name} (${mind.cost}).`);
      if (mind.cost) saveCharacter({ currentForcePoints: points - mind.cost });
      const dc = castingStats(character.abilityScores, Number(character.level) || 1, mindRaw).dc;
      if (stopTrickWorks(dc, s.law)) {
        toast.success(`${mind.name}: "You don't need to see my papers." The officer's eyes glaze. "We don't need to see your papers. Move along." (A save DC ${dc} over the officer's passive Wisdom save of ${10 + (SEARCH_BONUS[Math.min(3, s.law)] ?? 0)}: weak-minded.)`);
        return void setStop(null);
      }
      toast.error(`${mind.name}: the officer is not weak-minded (DC ${dc} against a passive Wisdom save of ${10 + (SEARCH_BONUS[Math.min(3, s.law)] ?? 0)}) and knows what you tried. The search will be thorough.`);
      return void setStop({ ...s, tried, suspicion: 100 });
    }
    if (what === "disguise") {
      const { disguise } = stopPowers();
      const kit = ((character.equipment ?? []) as string[]).some((n) => /^disguise kit/i.test(n));
      const cost = disguise ? powerCost({ level: Number(disguise.level) || 0 }) : 0;
      if (disguise && !kit && points < cost) return void toast.error(`Not enough points for ${disguise.name} (${cost}).`);
      if (disguise && !kit && cost) saveCharacter({ currentForcePoints: points - cost });
      toast.info(`${kit ? "A few touches from your disguise kit" : disguise?.name}: you are someone else now, and of less interest.`);
      return void setStop({ ...s, tried, suspicion: Math.max(0, s.suspicion - 25) });
    }
    if (what === "bribe") {
      const heatNow = world ? heatLevel(heatAt(world, settlementOf(world, s.areaId), clockNow())) : 0;
      const cost = stopBribeCost(s.law, heatNow);
      if ((character.credits ?? 0) < cost) return void toast.error(`A bribe here takes ${cost} credits.`);
      const persuasion = modifier(character.abilityScores?.charisma) + (skilled("persuasion") ? Number(character.proficiencyBonus) || 2 : 0);
      saveCharacter({ credits: (character.credits ?? 0) - cost });
      if (stopBribeWorks(persuasion, s)) {
        toast.success(`${cost} credits change hands. The officer finds nothing worth looking at. (Passive Persuasion ${10 + persuasion} against ${10 + 2 * s.law + (s.suspicion >= STOP.thorough ? 5 : 0)}.)`);
        return void setStop(null);
      }
      toast.error(`The officer pockets the ${cost} credits and looks at you harder. (Passive Persuasion ${10 + persuasion} against ${10 + 2 * s.law + (s.suspicion >= STOP.thorough ? 5 : 0)}.)`);
      return void setStop({ ...s, tried, suspicion: Math.min(100, s.suspicion + 30) });
    }
    setStop({ ...s, tried, outcome: what === "run" ? "ran" : "fought" });
  };
  const stopPanel = () => {
    if (!stop || stop.outcome) return null;
    const { mind, disguise } = stopPowers();
    const kit = ((character?.equipment ?? []) as string[]).some((n) => /^disguise kit/i.test(n));
    const wary = stop.suspicion >= STOP.thorough ? "wary" : stop.suspicion < STOP.waved ? "bored" : "watchful";
    return (
      <div className="fixed left-1/2 top-16 z-40 w-[min(92vw,420px)] -translate-x-1/2 rounded-lg border border-amber-500/60 bg-black/80 p-3 text-sm text-white shadow-xl" data-testid="stop-and-search">
        <div className="font-semibold text-amber-300">{stop.why}: an officer flags you down</div>
        <div className="mt-1 text-xs text-gray-300">The scanner sweeps you: {Math.ceil(stop.t)} s. Stand still and fly casual; walking off makes them warier, running worse.</div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded bg-gray-700" title="Suspicion">
          <div className="h-full" style={{ width: `${stop.suspicion}%`, background: stop.suspicion >= STOP.thorough ? "#ef4444" : stop.suspicion < STOP.waved ? "#4ade80" : "#facc15" }} />
        </div>
        <div className="mt-1 text-xs">The officer looks {wary} ({Math.round(stop.suspicion)}): {stop.suspicion < STOP.waved ? "they will wave you through" : stop.suspicion >= STOP.thorough ? "a thorough search (+5)" : stop.suspicion < 40 ? "a quick search (-5)" : "a search"}.</div>
        <div className="mt-2 flex flex-wrap gap-1">
          {mind && !stop.tried.includes("trick") && <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => stopAct("trick")} data-testid="stop-trick">{mind.name}{mind.cost ? ` (${mind.cost})` : ""}</Button>}
          {(disguise || kit) && !stop.tried.includes("disguise") && <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => stopAct("disguise")} data-testid="stop-disguise">{kit ? "Disguise kit" : disguise.name}</Button>}
          {!stop.tried.includes("bribe") && <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => stopAct("bribe")} data-testid="stop-bribe">Bribe</Button>}
          <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => stopAct("run")} data-testid="stop-run">Run</Button>
          <Button size="sm" variant="destructive" className="h-7 px-2" onClick={() => stopAct("fight")} data-testid="stop-fight">Fight</Button>
        </div>
      </div>
    );
  };
  // (2026-11-03) In the shooter mode the search is not a roll but a stop in real time (shared/logic STOP): the officer scans the party while it
  // stands there, and what it finds is by how that went (`d20`: the searcher's die, given when the stop is over)
  const searchParty = (areaId: string, why: string, d20?: number) => {
    const latest = latestWorld() ?? world;
    // (the character as it is now, after the trip was saved)
    const now = queryClient.getQueryData<any>(["game-character", gameCharacterId]) ?? character;
    if (!latest || !now) return;
    const law = lawAt(latest, areaId);
    const names = (now.equipment ?? []) as string[];
    const state = (now.playState ?? {}) as PlayState;
    const wearing = (state.wearing ?? []).filter((n) => names.includes(n));
    const places = hidingPlaces(names.map((n) => ({ name: n, ...(factsOf(n) ?? {}) })), wearing, fightItems);
    const tucked: Record<string, number> = Object.fromEntries(Object.entries(state.hidden ?? {}).map(([n, c]) => [n, Math.min(c, names.filter((x) => x === n).length)] as const).filter(([, c]) => c > 0));
    // (armour folded into a case looks like a case: a collapsible suit is not seized for what it is)
    const folded = fightItems.filter((x) => x.fight.disguised).map((x) => x.source.split(": ")[0]);
    const carried = names.map((n) => {
      const row = factsOf(n);
      // (a smugglepack or clandestine clothes look like any other: not seized for what they are)
      // (a weapon with the Disguised property may be passed off as something else: lawSearch's bluff, the Deception check with advantage below)
      return { name: n, contraband: !!row && isContraband(row, law) && !places.some((p) => p.item === n) && !folded.includes(n), disguised: ((row as any)?.properties ?? []).some((p: string) => /^disguised\b/i.test(p)) };
    });
    const deceive = modifier(now.abilityScores?.charisma) + (skilled("deception") ? Number(now.proficiencyBonus) || 2 : 0);
    if (playMode === "shooter" && d20 === undefined) {
      if (law <= 0) return void toast.info(`${why}: no one here searches anyone.`);
      // (a disguised weapon is not seen as what it is while the officer scans: the search at the end tells, lawSearch)
      const open = carried.filter((c) => c.contraband && !c.disguised).length - Object.entries(tucked).reduce((n, [name, c]) => n + (carried.some((x) => x.name === name && x.contraband) ? c : 0), 0);
      const heatNow = heatLevel(heatAt(latest, settlementOf(latest, areaId), clockNow()));
      const prof = Number(now.proficiencyBonus) || 2;
      const outfit = wearing.some((n) => /clandestine|smuggler|spacer/i.test(n)) || places.some((p) => / stitching/i.test(p.item));
      const heavy = wearing.some((n) => !folded.includes(n) && (factsOf(n) as any)?.armorClassification === "Heavy");
      setStop({
        ...stopBegin(law, { openContraband: Math.max(0, open), heat: heatNow, heavyArmour: heavy, outfit, disguised: false, droidPasses: fightItems.some((x) => x.fight.passes), insight: SEARCH_BONUS[Math.min(3, law)] ?? 0, deception: modifier(now.abilityScores?.charisma) + (skilled("deception") ? prof : 0) }),
        areaId, why,
      });
      return;
    }
    const d20b = () => 1 + Math.floor(Math.random() * 20);
    const result = lawSearch(carried, tucked, places, law, d20 ?? d20b(), carried.some((c) => c.contraband && c.disguised) ? Math.max(d20b(), d20b()) + deceive : undefined);
    const kept = places.length > 0 && Object.values(tucked).reduce((n, c) => n + c, 0) > 0;
    // (2026-11-03) The holds of the party's ships berthed in the settlement are searched too: contraband in the open seized, in hidden storage
    // only if the searcher's Investigation, at disadvantage (-5), reaches its DC 20
    const settlement = settlementOf(latest, areaId);
    const holdSeized: string[] = [];
    const holds = { ...(state.hold ?? {}) };
    for (const ship of ships.filter((s) => s.areaId && settlementOf(latest, s.areaId) === settlement)) {
      const h = holds[ship.id];
      if (!h) continue;
      const take = (place: "open" | "hidden") => {
        const left = { ...h[place] };
        for (const [name, n] of Object.entries(left)) {
          const row = factsOf(name);
          if (!(n > 0) || !row || !isContraband(row, law)) continue;
          holdSeized.push(`${name}${n > 1 ? ` ×${n}` : ""} (${ship.name}'s ${place === "hidden" ? "hidden storage" : "hold"})`);
          left[name] = 0;
        }
        return left;
      };
      holds[ship.id] = { open: take("open"), hidden: result.total - 5 >= 20 ? take("hidden") : h.hidden };
    }
    const note = (kept ? ` The searcher's Investigation ${result.total} against your hiding place's DC ${result.dc}: ${result.found ? "found" : "it holds"}.` : "")
      + (result.passed?.length ? ` You pass off ${result.passed.join(", ")} as something harmless (Disguised: Deception with advantage beat the searcher's ${result.total}; house rule).` : "");
    if (!result.seized.length && !holdSeized.length) return void toast.info(`${why}: the law searches you and finds nothing it seizes (house rule).${note}`);
    const equipment = [...names];
    const hidden = { ...tucked };
    for (const name of result.seized) {
      equipment.splice(equipment.indexOf(name), 1);
      if (result.found && hidden[name]) hidden[name]--;
    }
    saveCharacter({ equipment, playState: { ...state, hidden, ...(holdSeized.length ? { hold: holds } : {}) } });
    toast.error(`${why}: the law searches you and seizes ${[...result.seized, ...holdSeized].join(", ")} as contraband here (house rule).${note}`);
  };
  const fallOutside = async (feet: number, jumped: boolean): Promise<number | null> => {
    if (!character) return null;
    const plan = fallPlan(feet, gravityNow().g, fallGear(jumped));
    const checks: { burst?: number; jump?: number } = {};
    if (plan.jump) {
      const r = await askCheck({ what: `Landing the jump (Acrobatics, DC ${plan.jump.dc}: one die less; house rule)`, dc: plan.jump.dc, abilities: ["dexterity"], skills: ["acrobatics"] });
      if (!r) return null;
      checks.jump = r.total;
    }
    if (plan.burst && plan.dice - (checks.jump !== undefined && checks.jump >= (plan.jump?.dc ?? 99) ? 1 : 0) > 0) {
      const r = await askCheck({ what: `A burst of the ${plan.burst.by} before the ground (house rule)`, dc: plan.burst.dc, abilities: ["dexterity"], skills: ["acrobatics"] });
      if (!r) return null;
      checks.burst = r.total;
    }
    const out = fallOutcome(plan, checks);
    const damage = out.dice ? fallDamage(out.dice, plan.die, out.half) : 0;
    const hp = Math.max(1, (character.currentHp ?? 0) - damage);
    if (damage) {
      lastSavedHp.current = hp;
      saveCharacter({ currentHp: hp });
    }
    const pull = gravityNow();
    toast[damage ? "error" : "success"](`You ${out.text.replace(/\b(falls|drops|fires|lands)\b/g, (v) => v.slice(0, -1)).replace(/\btheir\b/g, "your").replace(/\bthem\b/g, "you")}${damage ? ` and take ${damage} damage${plan.die === 8 ? " (heavy armour: d8s)" : ""}` : ""}.${pull.g !== 1 ? ` The pull here is ${pull.label} (house rule).` : ""}`);
    return damage;
  };

  // The buttons for dealing with whoever is watching: talk, threaten, fight
  const watchButtons = character && (
    <div className="flex flex-wrap gap-2">
      {!allowed && (alert === ALERT.questioning || alert === ALERT.confronting) && (
        <>
          {alert === ALERT.questioning && (
            <>
              <Button size="sm" variant="outline" onClick={() => talk("deception")} disabled={inCombat || dead}>
                Bluff{skillGate("deception", "charisma", talkDC())}
              </Button>
              <Button size="sm" variant="outline" onClick={() => talk("persuasion")} disabled={inCombat || dead}>
                Persuade{skillGate("persuasion", "charisma", talkDC())}
              </Button>
            </>
          )}
          <Button size="sm" variant="outline" onClick={() => talk("intimidation")} disabled={inCombat || dead}>
            Intimidate{skillGate("intimidation", "charisma", talkDC())}
          </Button>
        </>
      )}
      <Button size="sm" variant="destructive" onClick={fight} disabled={inCombat || dead || character.currentHp <= 0}>
        {alert === ALERT.unaware ? "Ambush" : "Fight"}
      </Button>
    </div>
  );

  return {
    searchParty, fallOutside, watchButtons, stopPanel,
  };
}
