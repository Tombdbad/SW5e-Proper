// Downtime: its checks, what a week of it brings, and its panel.
import { dayOf, trailOf, factionAt, isWaterCraft, mountModel, shipSheet, tierBonus, PROFICIENCY_TIERS, tierAdvantage, type DowntimeState, WORKWEEK, DAY, addRenown, exitsOf, childrenOf, updateArea, type World, type Area, type ToolFacts, type PartyShip, type Companion, type Occupant, type Standing, type Exit, type Crime } from "@shared/logic";
import { isBoutDay, weekdayName, nextBoutDay } from "@shared/logic/pitbets";
import { toast } from "sonner";
import { DowntimePanel, spendDays } from "@/components/Play/DowntimePanels";
import { tokenOf } from "@/components/Map/sprites";
import { crewmate } from "@shared/logic/roadtrip";
import { useMemo } from "react";
import { SKILLS } from "@/lib/sw5e/constants";
import { modifier, d20, type CheckPlan, type CheckResult } from "@/components/Play/playState";
import { carriedWeapons } from "@/lib/sw5e/characterCalculation";
import { passiveD20, type PlayMode } from "@shared/logic/shooter";
import { useClock } from "@/components/Map/LocalMap";
import type { Pull } from "@shared/logic/roomLayout";

export interface UseDowntimeWorkNeeds {
  character: any;
  clockNow: () => number;
  pitBase: React.MutableRefObject<{ credits: number; equipment: string[]; }>;
  playMode: PlayMode;
  world: World | null;
  here: Area | null;
  pitFrom: React.MutableRefObject<string | null>;
  setCameFrom: React.Dispatch<React.SetStateAction<string | null>>;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  setPitOpen: React.Dispatch<React.SetStateAction<boolean>>;
  level: number;
  clock: number;
  equipmentData: any[];
  toolData: ToolFacts[];
  campaign: any;
  ships: PartyShip[];
  beasts: Companion[];
  riding: Companion | undefined;
  party: Companion[];
  shipRows: any[];
  proficiency: number;
  shipBusy: (ship: Pick<PartyShip, "work">) => { what: string; ready: number; by: "yard" | "crew"; } | undefined;
  hereId: string | null;
  gravityNow: () => Pull;
  downtime: DowntimeState;
  askCheck: (plan: CheckPlan) => Promise<CheckResult | null>;
  dead: any;
  inCombat: boolean;
  hostiles: Occupant[];
  tierOf: (name: string, base: number) => number;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
  standing: Standing;
  openLock: (exit: Exit, extra?: Record<string, any>, alarm?: boolean, crime?: Crime) => void;
}

export function useDowntimeWork({
  character, clockNow, pitBase, playMode, world, here, pitFrom, setCameFrom, saveCampaign, setPitOpen, level, clock, equipmentData, toolData, campaign,
  ships, beasts, riding, party, shipRows, proficiency, shipBusy, hereId, gravityNow, downtime, askCheck, dead, inCombat, hostiles, tierOf,
  saveCharacter, pass, standing, openLock,
}: UseDowntimeWorkNeeds) {
  const openPit = () => {
    if (!character || character.currentHp <= 0) return;
    // (HOUSE RULE, 2026-11-02, the user: "Pit fights should only be fought on weekends": the sign-up is for the weekend's card too)
    const day = dayOf(clockNow());
    if (!isBoutDay(day)) return void toast.error(`The pit fights on Saturday and Sunday only (the sixth and seventh day of the week). Today is ${weekdayName(day)}, day ${day}; the next fights are on day ${nextBoutDay(day)}.`);
    pitBase.current = { credits: Number(character.credits) || 0, equipment: [...(character.equipment ?? [])] };
    // The shooter mode fights the bouts on the arena floor of this building, so the party goes out onto it (and back when it leaves the pit)
    if (playMode === "shooter" && world && here) {
      const building = trailOf(world, here.id).find((a) => a.kind === "building");
      const floor = Object.values(world.areas).find((a) => /^arena floor$/i.test(a.name) && trailOf(world, a.id).some((b) => b.id === building?.id));
      if (!floor) return void toast.error("This place has no arena floor to fight on.");
      pitFrom.current = here.id;
      if (floor.id !== here.id) {
        setCameFrom(here.id);
        saveCampaign({ currentLocation: floor.id });
      }
    }
    setPitOpen(true);
  };

  // The Downtime panel, for the whole of it (the test menu) or for one person's own activities (`only`; the Trade tab)
  const downtimeFor = (only?: string[]) => (
    <DowntimePanel
      only={only}
      character={character}
      level={level}
      day={dayOf(clock)}
      settlement={settlementHere ? { id: settlementHere.id, name: settlementHere.name, type: String(settlementHere.type ?? ""), faction: factionAt(world!, settlementHere.id) } : null}
      blocked={downtimeBlocked}
      equipment={equipmentData}
      tools={toolData}
      people={downtimePeople}
      hasVehicle={Array.isArray(campaign?.vehicles) && campaign.vehicles.length > 0}
      hasShip={ships.length > 0}
      vehicleModel={campaign?.vehicles?.[0]?.model}
      waterCraft={isWaterCraft(campaign?.vehicles?.[0])}
      mountModel={((b) => b && mountModel(b.name, b.speed))(beasts.find((b) => b.id === riding?.id) ?? beasts.find((b) => b.mount && b.hp > 0))}
      vehicle={campaign?.vehicles?.[0] ? { look: campaign.vehicles[0].look, seats: campaign.vehicles[0].seats } : undefined}
      crew={party.filter((c) => c.kind !== "beast" && c.hp > 0 && !/large|huge|gargantuan/i.test(c.size ?? "")).slice(0, Math.max(0, (campaign?.vehicles?.[0]?.seats ?? 2) - 1)).map((c) => ({ kind: tokenOf({ name: c.name, role: c.kind === "droid" ? "utility droid" : c.role, creature: c.creature }), name: c.name, species: c.species, role: c.role, creature: c.creature, size: c.size, modules: c.kind === "droid" ? c.custom : undefined }))}
      mate={crewmate(party.map((c) => ({ name: c.name, kind: c.kind, hp: c.hp })))}
      shipSpec={ships[0] ? { size: ships[0].size, role: ships[0].role } : undefined}
      partyShips={shipRows.length ? ships.map((sh) => ({ id: sh.id, name: sh.name, sheet: shipSheet(sh, shipRows, proficiency), owner: sh.owner, where: world?.areas[sh.areaId]?.name, busy: shipBusy(sh) ? `${shipBusy(sh)!.what} at the yard` : sh.status === "wrecked" ? "wrecked" : undefined })) : []}
      shipRows={shipRows}
      biome={world && hereId ? trailOf(world, hereId).find((a) => a.kind === "planet")?.type : undefined}
      gravity={gravityNow().g}
      foeFaction={world?.antagonist}
      state={downtime}
      check={checkFor}
      ask={askCheck}
      commit={commitDowntime}
      spendBlackmail={spendBlackmail}
      spendLore={spendLore}
      openPit={openPit}
    />
  );
  // The settlement the party is in: the nearest one up the tree from here
  const settlementHere = world && hereId ? [...trailOf(world, hereId)].reverse().find((a) => a.kind === "settlement") ?? null : null;
  // (worked out when the world or the settlement changes, not at every redraw)
  const settlementKey = settlementHere?.id;
  const downtimePeople = useMemo(() => {
    if (!world || !settlementKey) return [] as { name: string; cls: "lower" | "middle" | "upper" }[];
    const out: { name: string; cls: "lower" | "middle" | "upper" }[] = [];
    const inside = new Set<string>();
    for (const a of Object.values(world.areas)) {
      if (a.id === settlementKey || trailOf(world, a.id).some((t) => t.id === settlementKey)) inside.add(a.id);
    }
    for (const area of Object.values(world.areas)) {
      if (!area.occupants.length || !inside.has(area.id)) continue;
      for (const o of area.occupants) {
        if (o.disposition === "hostile" || /droid|beast|wildlife/i.test(o.role)) continue;
        const role = o.role.toLowerCase();
        out.push({ name: o.name, cls: /noble|official|diplomat|governor|senator|aristocrat|magistrate/.test(role) ? "upper" : /merchant|trader|shop|dock|medic|mechanic|barkeep|bartender|clerk|guild|banker|scholar|pilot/.test(role) ? "middle" : "lower" });
      }
    }
    return out;
  }, [world, settlementKey]);
  const downtimeBlocked = !character ? "no character" : dead ? "the character is dead" : inCombat ? "not in a fight" : hostiles.length ? "not with enemies about" : null;
  const checkFor = (c: { ability: string; using: string }) => {
    const using = c.using.toLowerCase();
    const level2 = level;
    const prof = Math.ceil(1 + level2 / 4);
    const skillRows = SKILLS.map((s) => s.name.toLowerCase());
    let bonus = modifier(character.abilityScores?.[c.ability]);
    let note = "";
    let tier = 0;
    const proficientSkills: string[] = (character.skillProficiencies ?? []).map((s: string) => s.toLowerCase());
    const skillKnown = skillRows.includes(using);
    if (using === "attack roll") {
      const best = carriedWeapons(character).sort((a, b) => b.attackBonus - a.attackBonus)[0];
      bonus = best?.attackBonus ?? bonus;
      note = best ? best.name : "unarmed";
    } else if (skillKnown) {
      // (its tier, raised by items worn: Wretched Hives' tiers)
      tier = tierOf(using, downtime.expertise.includes(using) ? 3 : proficientSkills.includes(using) ? 2 : downtime.trained.includes(using) ? 1 : 0);
      bonus += tierBonus(tier, prof);
      note = tier === 1 ? "half proficiency" : tier === 2 ? "trained" : tier ? PROFICIENCY_TIERS[tier] : "";
    } else {
      // A tool or kit, or a gaming set: the best the character is trained with that fits the name
      const names: string[] = [...(character.toolProficiencies ?? []), ...(character.equipment ?? [])];
      const hit = names.find((n) => n.toLowerCase().includes(using.replace(/ kit$| set$/, "")) || using.includes(n.toLowerCase()));
      const trained = (character.toolProficiencies ?? []).some((n: string) => n.toLowerCase().replace(/[^a-z]/g, "") === (hit ?? using).toLowerCase().replace(/[^a-z]/g, "")) || (using.includes("gaming") && (character.toolProficiencies ?? []).some((n: string) => /gaming|sabacc|dejarik|pazaak|chance/i.test(n)));
      tier = tierOf(hit ?? using, trained ? (downtime.expertise.includes(using) ? 3 : 2) : downtime.trained.includes(using) ? 1 : 0);
      bonus += tierBonus(tier, prof);
      note = tier === 1 ? "half proficiency" : tier === 2 ? "trained" : tier ? PROFICIENCY_TIERS[tier] : "untrained";
    }
    // Exhaustion: disadvantage on ability checks; mastery and up: advantage
    const exhausted = (character.exhaustionLevel ?? 0) >= 1;
    const edge = (tierAdvantage(tier) ? 1 : 0) - (exhausted ? 1 : 0);
    const first = d20();
    const second = d20();
    // (the shooter mode: no dice, a passive check; house rule)
    const roll = playMode === "shooter" ? passiveD20(edge) : edge > 0 ? Math.max(first, second) : edge < 0 ? Math.min(first, second) : first;
    return { roll, bonus, total: roll + bonus, note: `${note}${exhausted ? "; exhausted: disadvantage" : ""}${tierAdvantage(tier) ? "; advantage" : ""}${playMode === "shooter" ? "; passive" : ""}`.replace(/^; /, "") };
  };
  // `lived`: days whose living the activity itself paid for (Work: "you earn enough to support a ... lifestyle for the week"), which the
  // daily lifestyle and food (passDays) then skip; before 2026-10-26 a workweek's lifestyle was charged on top of what the work paid for it
  const commitDowntime = (what: { character?: Record<string, any>; downtime: Partial<DowntimeState>; days: number; log?: string[]; renown?: number; lived?: number; act?: string }) => {
    if (!character) return;
    if (what.act && what.days >= 1) spendDays(what.act, Math.round(what.days));
    const next: DowntimeState = { ...downtime, ...what.downtime };
    const today2 = dayOf(useClock.getState().minutes);
    next.log = [...downtime.log, ...(what.log ?? []).map((text) => ({ day: today2, text }))].slice(-40);
    const charChanges: Record<string, any> = { ...(what.character ?? {}) };
    const basePlay = (charChanges.playState ?? character.playState ?? {}) as any;
    const fed = what.lived && basePlay.supplies ? { supplies: { ...basePlay.supplies, day: Math.max(basePlay.supplies.day ?? today2, today2) + what.lived } } : {};
    charChanges.playState = { ...basePlay, ...fed, downtime: next };
    saveCharacter(charChanges);
    const campaignChanges: Record<string, any> = {};
    // Rivals do not rest while the character does (Wretched Hives): in each workweek one of them may act
    if (what.days >= WORKWEEK && next.rivals.length) {
      const credits2 = Number(charChanges.credits ?? character.credits) || 0;
      for (const rival of next.rivals) {
        if (Math.random() > 0.35) continue;
        if (Math.random() < 0.5) {
          const lost = Math.min(Math.floor(credits2 * 0.15), (Math.floor(Math.random() * 6) + 1) * 100);
          if (lost > 0) {
            charChanges.credits = (Number(charChanges.credits ?? character.credits) || 0) - lost;
            next.log.push({ day: today2, text: `${rival.name} (${rival.whereName}) has your goods stolen: ${lost} cr.` });
          }
        } else {
          next.log.push({ day: today2, text: `${rival.name} (${rival.whereName}) spreads rumors about you; ${rival.motive.slice(0, 80)}` });
          if (settlementHere && rival.where === settlementHere.id) what.renown = (what.renown ?? 0) - 1;
        }
      }
      charChanges.playState = { ...(charChanges.playState as any), downtime: next };
      saveCharacter(charChanges);
    }
    if (what.days > 0) Object.assign(campaignChanges, pass(what.days * DAY));
    if (what.renown && settlementHere) {
      const holder = factionAt(world!, settlementHere.id);
      if (holder) campaignChanges.factionInfluence = addRenown(standing, holder, what.renown);
    }
    if (Object.keys(campaignChanges).length) saveCampaign(campaignChanges);
    if (what.log?.length) toast.info(what.log[0].slice(0, 160));
  };
  const spendBlackmail = (id: string) => {
    const item = downtime.blackmail.find((b) => b.id === id);
    if (!item || !world || !here) return;
    // The nearest locked way out of here opens, no check (the blackmailed see to it)
    const locked = exitsOf(world, here.id).find((e) => e.locked && e.pathId);
    if (!locked) return void toast.info("Nothing is locked here that blackmail would open.");
    openLock(locked, {}, false);
    commitDowntime({ downtime: { blackmail: downtime.blackmail.filter((b) => b.id !== id) }, days: 0, log: [`Blackmail on ${item.name} spent: ${locked.label} is opened for you.`] });
  };
  const spendLore = (id: string) => {
    const item = downtime.lore.find((l) => l.id === id);
    if (!item || !world || !here) return;
    // What is hidden in the room: ways, caches, secret entrances, without a check
    const hiddenPaths = world.paths.filter((p) => p.hidden && (p.from === here.id || p.to === here.id));
    const secretRooms = [here, ...childrenOf(world, here.id)].filter((a) => a.secretEntry && !a.secretEntry.found);
    const next = updateArea(world, here.id, { loot: here.loot.map((c) => ({ ...c, hidden: undefined })) }).world;
    const areas = { ...next.areas };
    for (const room of secretRooms) areas[room.id] = { ...areas[room.id], secretEntry: { ...room.secretEntry!, found: true } };
    saveCampaign({ galaxyMap: { ...next, areas, paths: next.paths.map((p) => (hiddenPaths.some((h) => h.id === p.id) ? { ...p, hidden: undefined } : p)) } });
    commitDowntime({ downtime: { lore: downtime.lore.filter((l) => l.id !== id) }, days: 0, log: [`Lore spent (${item.topic}): what is hidden here is found.`] });
  };

  return {
    commitDowntime, downtimeFor,
  };
}
