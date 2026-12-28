// Locks picked and forced, a place searched, loot taken and materials gathered.
import { type Exit, type Crime, type World, updateArea, reportCrime, hoursOfBuilding, shopArmed, disarmDC, disarmShop, tripShopAlarm, trapsIn, childrenOf, type LootCache, nodeAt, NODE_RESPAWN, FAMILIES, harvestKit, RARITY_TIERS, harvestDc, HARVEST_MINUTES, harvestYield, type ResourceNode, materialsOf, MATERIALS, type Area, type GearUse, type Occupant } from "@shared/logic";
import { toast } from "sonner";
import { USE_CLIP, PICKUP_CLIP, KNEEL_CLIP } from "@/components/Map/interiors/limbs";
import { useClock } from "@/components/Map/LocalMap";
import type { CheckPlan } from "@/components/Play/playState";

export interface UseBreakingNeeds {
  world: World | null;
  here: Area | null;
  clockNow: () => number;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  lockKit: () => string | undefined;
  slipped: (what: string, crime: Crime) => boolean;
  latestWorld: () => World | undefined;
  abilityCheck: (what: string, dc: number, abilities: string[], _trained?: boolean, more?: Partial<CheckPlan>) => Promise<boolean>;
  trainedWith: (name: string) => boolean;
  cancelledCheck: React.MutableRefObject<boolean>;
  afterHours: React.MutableRefObject<Map<string, number>>;
  actOut: (clip: string) => undefined;
  carries: (pattern: RegExp) => any;
  character: any;
  gearOf: (name: string) => GearUse | undefined;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  consume: (name: string, uses?: number) => { equipment: string[]; charges: Record<string, number>; };
  setExploring: React.Dispatch<React.SetStateAction<boolean>>;
  hostiles: Occupant[];
  unseen: (what: string) => boolean;
  toolRoll: (name: string, dc: number, what: string, ability?: string, extra?: number) => Promise<{ success: boolean; total: number; roll: number; bonus: number; cancelled?: boolean; }>;
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
}

export function useBreaking({
  world, here, clockNow, saveCampaign, lockKit, slipped, latestWorld, abilityCheck, trainedWith, cancelledCheck, afterHours, actOut, carries,
  character, gearOf, saveCharacter, consume, setExploring, hostiles, unseen, toolRoll, pass,
}: UseBreakingNeeds) {
  const openLock = (exit: Exit, extra: Record<string, any> = {}, alarm = false, crime?: Crime) => {
    if (!world || !exit.pathId) return;
    const paths = world.paths.map((p) => (p.id === exit.pathId ? { ...p, locked: undefined } : p));
    let galaxyMap: World = { ...world, paths };
    // A blast sets off the alarm of the building the party stands in
    const buildingId = here?.kind === "room" ? here.parentId : here?.kind === "building" ? here.id : null;
    if (alarm && buildingId) galaxyMap = updateArea(galaxyMap, buildingId, { alarm: true }).world;
    if (crime && here) galaxyMap = reportCrime(galaxyMap, here.id, crime, clockNow());
    saveCampaign({ galaxyMap, ...extra });
  };
  // A shop that is shut: its lock is picked like any other (Dexterity or Intelligence, the better of the two, with a
  // security kit), and the trespass is a crime where the law sees it
  const breakIn = async (buildingId: string, dc: number) => {
    if (!world || !here) return;
    const b = world.areas[buildingId];
    const [from, to] = hoursOfBuilding(b?.type ?? "") ?? [8, 20];
    toast.info(`${b?.name ?? "It"} is shut: open ${String(from % 24).padStart(2, "0")}:00 to ${String(to % 24).padStart(2, "0")}:00 (house rule). The door is locked.`);
    const kit = lockKit();
    if (!slipped("Picking the lock", "trespass")) return;
    // A shop is armed at night in a place that has law at all (house rule, see shopArmed): a sensor on its door rings through to the
    // garrison unless it is disabled first
    let tripped = false;
    if (shopArmed(latestWorld() ?? world, buildingId, clockNow())) {
      const off = await abilityCheck("Door alarm", disarmDC(world, buildingId), ["intelligence", "dexterity"], !!kit && trainedWith(kit));
      if (cancelledCheck.current) return;
      if (off) {
        saveCampaign({ galaxyMap: disarmShop(latestWorld() ?? world, buildingId, clockNow()) });
        toast.success("The door sensor is dead until the shop opens.");
      } else tripped = true;
    }
    const ok = await abilityCheck("Lock (after hours)", dc, ["dexterity", "intelligence"], !!kit && trainedWith(kit));
    if (cancelledCheck.current) return;
    if (tripped) {
      toast.error("The door alarm rings through to the garrison.");
      saveCampaign({ galaxyMap: tripShopAlarm(latestWorld() ?? world, buildingId, buildingId, "trespass", clockNow()) });
    }
    if (!ok) return;
    afterHours.current.set(buildingId, clockNow());
    toast.success("The lock gives. Tap the door again to go in.");

  };
  const unlock = async (exit: Exit) => {
    if (!world || !exit.pathId) return;
    actOut(USE_CLIP);
    const kit = lockKit();
    const dc = exit.locked ?? 10;
    // A code cylinder holds its bearer's clearance: it opens a lock of DC 15 or less (house rule)
    if (dc <= 15 && carries(/^code cylinder$/i)) {
      toast.success("The code cylinder is accepted: the lock opens.");
      return void openLock(exit, {}, false);
    }
    if (!slipped("Picking the lock", "trespass")) return;
    let ok = await abilityCheck("Lock", dc, ["dexterity", "intelligence"], !!kit && trainedWith(kit));
    if (!ok && kit) {
      const spike = (character.equipment ?? []).find((n: string) => { const g = gearOf(n); return g?.kind === "spike" && g.tool.toLowerCase() === kit.toLowerCase(); });
      if (spike) {
        saveCharacter({ equipment: consume(spike).equipment });
        toast.info(`${spike} spent: reroll.`);
        ok = await abilityCheck("Lock (rerolled)", dc, ["dexterity", "intelligence"], trainedWith(kit));
      }
    }
    if (ok) openLock(exit, {}, false, "trespass");
  };
  // What is hidden here is found: the ways, the caches, the secret ways in, the loose flagstones (a search that succeeds; in the shooter, the
  // party walking near enough to see it)
  const revealHidden = (quiet = false) => {
    if (!world || !here) return;
    const hiddenPaths = world.paths.filter((p) => p.hidden && !p.climb && (p.from === here.id || p.to === here.id));
    const hiddenLoot = here.loot.filter((c) => c.hidden);
    const loose = trapsIn(here, false);
    // Secret ways: out of this room, or into the rooms of the building the party stands before
    const secretRooms = [here, ...childrenOf(world, here.id)].filter((a) => a.secretEntry && !a.secretEntry.found);
    if (hiddenPaths.length + hiddenLoot.length + secretRooms.length + loose.length === 0) {
      if (!quiet) toast.info("There is nothing hidden here.");
      return;
    }
    // (found by walking near it, the party is told what caught its eye; a search says so in what it opens)
    if (quiet && (hiddenLoot.length || hiddenPaths.length)) toast.success(`Found: ${[hiddenLoot.length ? "something hidden" : "", hiddenPaths.length ? "a hidden way" : ""].filter(Boolean).join(" and ")}.`);
    if (loose.length) toast.success("Found: a loose flagstone over a pit.");
    const next = updateArea(world, here.id, {
      loot: here.loot.map((c) => ({ ...c, hidden: undefined })),
      ...(loose.length && here.layout ? { layout: { ...here.layout, assets: here.layout.assets.map((a) => (loose.some((l) => l.id === a.id) ? { ...a, name: "Pit trap" } : a)) } } : {}),
    }).world;
    const areas = { ...next.areas };
    for (const room of secretRooms) areas[room.id] = { ...areas[room.id], secretEntry: { ...room.secretEntry!, found: true } };
    if (secretRooms.length) toast.success(`Found: ${secretRooms.map((room) => `a ${room.secretEntry!.name.toLowerCase()}${room.id === here.id ? "" : ` into ${room.name}`}`).join(", ")}.`);
    saveCampaign({ galaxyMap: { ...next, areas, paths: next.paths.map((p) => (hiddenPaths.some((h) => h.id === p.id) ? { ...p, hidden: undefined } : p)) } });
  };

  // Go into a place nobody has mapped yet: the server builds what is inside
  const explore = async (areaId?: string, alsoSave: Record<string, any> = {}, then?: (built: World) => World) => {
    if (!world || !here) return;
    setExploring(true);
    try {
      const response = await fetch("/api/world/expand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ world, areaId: areaId ?? here.id }),
      });
      if (!response.ok) throw new Error("The server could not build this place");
      const built: World = (await response.json()).world;
      await saveCampaign({ galaxyMap: then ? then(built) : built, ...alsoSave });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setExploring(false);
    }
  };

  // Open a cache (its lock first, if it has one) and take what is in it
  const takeLoot = async (cache: LootCache) => {
    if (!world || !here) return;
    // Spoils of a place the enemy holds are nobody's property: only what is kept in a place of the law is theft (but whoever is
    // watching sees it, in either)
    if (!slipped("Taking it", here.danger === 0 ? "theft" : "trespass")) return;
    if (cache.locked && !await abilityCheck("Lock", cache.locked, ["dexterity", "intelligence"], carries(/security kit|slicer's kit/i))) return;
    const gained = cache.items.flatMap((item) => Array.from({ length: item.quantity }, () => item.name));
    actOut(PICKUP_CLIP);
    saveCharacter({ equipment: [...(character.equipment ?? []), ...gained], credits: (character.credits ?? 0) + cache.credits });
    const loot = here.loot.map((c) => (c.id === cache.id ? { ...c, items: [], credits: 0, locked: undefined, looted: true } : c));
    saveCampaign({ galaxyMap: updateArea(world, here.id, { loot }).world });
    toast.success(`Taken: ${[cache.credits && `${cache.credits} credits`, ...gained].filter(Boolean).join(", ") || "nothing"}`);
  };

  // Work a resource node (house rule, see "Gathering and materials" in shared logic): a check with
  // the family's kit, 10 minutes, a few units into the character's stacks
  const harvest = async (cache: LootCache) => {
    if (!world || !here || !cache.node) return;
    // (down on one knee at the work: the motion-captured kneel, once through)
    actOut(KNEEL_CLIP);
    if (hostiles.length > 0 && !unseen("Working it")) return;
    const now = useClock.getState().minutes;
    const node = nodeAt(cache.node, now);
    if (node.charges <= 0 && node.once) return void toast.info(`${cache.name} is picked clean.`);
    if (node.charges <= 0) {
      const days = Math.max(1, Math.ceil((NODE_RESPAWN - (now - (node.emptiedAt ?? now))) / 1440));
      return void toast.info(`${cache.name} is worked out; it recovers in about ${days} day${days > 1 ? "s" : ""}. (House rule.)`);
    }
    const family = FAMILIES[node.family];
    const kit: string | undefined = harvestKit(node.family, node.tier, (character.equipment ?? []) as string[]);
    if (!kit && node.tier > 0) return void toast.error(`It takes ${family.kitNames} to work this ${RARITY_TIERS[node.tier].toLowerCase()} find. (House rule: bare hands only manage the lowest tier.)`);
    const dc = harvestDc(node.tier) + (kit ? 0 : 5);
    const r = await toolRoll(kit ?? "bare hands", dc, `${family.verb[0].toUpperCase()}${family.verb.slice(1)} ${cache.name} (${family.skill})`, family.ability);
    if ((r as any).cancelled) return;
    const total = pass(HARVEST_MINUTES);
    const after = useClock.getState().minutes;
    const ruined = !r.success && r.roll === 1;
    const used = r.success || ruined;
    const gained = r.success ? harvestYield(r.total, dc, !!kit && trainedWith(kit)) : 0;
    if (ruined) toast.error(`A natural 1: you spoil part of ${cache.name}.`);
    const next: ResourceNode = used ? { ...node, charges: node.charges - 1, ...(node.charges - 1 <= 0 ? { emptiedAt: after } : {}) } : node;
    const loot = here.loot.map((c) => (c.id === cache.id ? { ...c, node: next } : c));
    if (gained) {
      const stock = materialsOf(character);
      stock[node.material] = (stock[node.material] ?? 0) + gained;
      saveCharacter({ playState: { ...(character.playState ?? {}), materials: stock } });
      toast.success(`Gathered ${gained} x ${MATERIALS[node.material].name} (${next.charges} of ${node.max} harvests left here).`);
    }
    saveCampaign({ galaxyMap: updateArea(world, here.id, { loot }).world, ...total });
  };

  return {
    explore, unlock, breakIn, revealHidden, harvest, takeLoot, openLock,
  };
}
