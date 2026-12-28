// Dealings with whoever is spoken to: wares and prices, ship services and parts, droids, surgeons and technicians, the slave trade, gambling and the pit.
import { useMemo, useState } from "react";
import { hagglingEdge, characterFeatures } from "@/lib/sw5e/characterCalculation";
import { type Occupant, translatorSlots, OWN_TONGUE_ONLY, languageBarrier, attitudeOf, haggleDC, breathesWater, dayOf, rarityRank, trailOf, hireFee, wageFor, COMPANION_LIMIT, companionFrom, type Companion, DROID_BASE_SLOTS, droidPlan, droidPartsStock, droidStock, droidListed, droidOffer, droidRepairPrice, DROID_MOTOR_COST, SIZE_TIME, type ShipPart, shipModEffects, type PartyShip, modCost, modDays, yardWorkforce, equipmentCost, equipmentDays, equipmentWorkforce, DAY, type PartLine, fitShipPart, tierUpgrade, partsPlaceAt, partsStock, shipSheet, clockText, berthOf, hangarsOf, repairPrice, outfitterStock, fitting, type RoleScript, factionAt, addRenown, scriptsFor, waresOf, openingHours, isOpen, marketAt, makesSold, stockOf, offerFor, attitudeName, lawText, PROSTHESES, augmentationLimit, partsFree, augmentPlan, type PassageOffer, lawAt, SMUGGLER_SHARE, passageCheckDC, stowawayFine, reportCrime, childrenOf, settlementOf, ancestor, slaveMarket, slavePrice, updateArea, passageOffers, type SurgeonLine, surgeonStock, modKindOf, modFitProblem, modFee, MOD_FIT_HOURS, type ModLine, MOD_BASE_SLOTS, augmentSlots, isArtificer, type ArtificerLine, artificerStock, modStock, ARTIFICER_REGARD, MOD_TRADES, WARES, canHire, isDroid, type Ledger, type World, type Customer, type Standing, type CompanionKind, type ItemFacts, type DroidStat, type Area, type Transport, type TradeLine, type Supplies, type Crime, type Fitted } from "@shared/logic";
import { sfx } from "@/components/Map/interiors/fx";
import { toast } from "sonner";
import { species as speciesList } from "@/lib/sw5e/species";
import { rollOnTable } from "@/lib/stores/useDice";
import type { TableDie } from "@/lib/sw5e/dice";
import { modifier, type PlayState, type CheckPlan } from "@/components/Play/playState";
import { type Offer, accept as acceptContract, type Contract, progress as contractProgress, payout as contractPayout, rewardItem, tierFor, TIER_NAME, workFrom, makeOffers, KIND_LABEL, needsGear, GEAR_WARNING, jobsOf, JOB_NAMES } from "@shared/logic/contracts";
import monsterData from "@shared/data/sw5e/monsters.json";
import type { Sw5eMonster } from "@shared/data";
import { reputation, CHANGE, CAPS, regardOf, genderOf, levelName, regardLevel } from "@shared/logic/relations";
import { Button } from "@/components/ui/button";
import { RARITY_TONE, money } from "@/components/Play/DowntimePanels";
import { pitArenaOf, type Ticket } from "@shared/logic/pitbets";
import { PitBets } from "@/components/Games/PitBets";
import { PartsCounter, partLabel } from "@/components/Play/ShipWorks";
import { getStarshipSize } from "@/lib/sw5e/starships";
import { useClock } from "@/components/Map/LocalMap";
import type { PlayMode } from "@shared/logic/shooter";
import type { QueryClient } from "@tanstack/react-query";
import type { ShipModRow } from "@shared/logic/shipyard";
import type { DayResult } from "@shared/logic/gear";
import type { ContractState } from "@/components/Play/playState";

export interface UseDealingsNeeds {
  character: any;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  recordDeal: (traderId: string, change: (entry: Ledger["traders"][string]) => Ledger["traders"][string], dealt?: boolean) => Promise<void>;
  play: PlayState;
  world: World | null;
  customer: Customer;
  faceOf: (edge: number, first: number, second?: number) => number;
  proficiency: number;
  skilled: (skill: string) => any;
  toldCheck: (roll: number, bonus: number, dc: number) => string;
  cState: ContractState;
  level: number;
  equipmentData: any[];
  clockNow: () => number;
  speciesTraits: { name: string; description: string; }[];
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  writeContracts: (next: Partial<ContractState>, extra?: Record<string, any>) => Promise<void>;
  enhancedRows: any[];
  standing: Standing;
  inCombat: boolean;
  dead: any;
  queryClient: QueryClient;
  gameCharacterId: number | undefined;
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
  downtimeFor: (only?: string[]) => JSX.Element;
  recruit: (o: Occupant, kind: CompanionKind, how: string, extra?: Partial<Companion>, changes?: Record<string, any>, campaign?: Record<string, any>) => string | number | undefined;
  dealtWith: (id: string, amount?: number, cap?: number) => Standing;
  partyFull: boolean;
  newId: (prefix: string) => string;
  saveParty: (next: Companion[], extra?: Record<string, any>) => Promise<void>;
  party: Companion[];
  factsOfItem: (name: string) => ItemFacts | undefined;
  speed: (what: string) => string | number;
  consume: (name: string, uses?: number) => { equipment: string[]; charges: Record<string, number>; };
  droidWith: (c: Companion) => Companion;
  today: number;
  droidPartRows: any[];
  traderLedger: (id: string) => { bought: Record<string, number>; sold: Record<string, number>; haggle?: "won" | "lost" | "tried"; stolen?: Record<string, number>; };
  droidStats: DroidStat[];
  upgradeMotor: (c: Companion) => string | number | undefined;
  partRow: (part: Pick<ShipPart, "kind" | "name">) => ShipModRow | undefined;
  shipRows: any[];
  ships: PartyShip[];
  saveParts: (next: ShipPart[], extra?: Record<string, any>) => Promise<void>;
  shipParts: ShipPart[];
  partSize: (settlementId?: string) => string;
  enhancedShipRows: any[];
  enhancedValueOf: (e: any) => number;
  shipsAt: (settlementId?: string) => PartyShip[];
  shipBusy: (ship: Pick<PartyShip, "work">) => { what: string; ready: number; by: "yard" | "crew"; } | undefined;
  here: Area | null;
  shipPlace: (sh: PartyShip) => string;
  fuelCap: (ship: Pick<PartyShip, "size" | "mods" | "fuel">) => number;
  passageRate: number;
  refuel: (ship: PartyShip) => void;
  abilityCheck: (what: string, dc: number, abilities: string[], _trained?: boolean, more?: Partial<CheckPlan>) => Promise<boolean>;
  cancelledCheck: React.MutableRefObject<boolean>;
  clock: number;
  transport: Transport | undefined;
  mountStat: (name: string) => { id: string; name: string; };
  ledger: Ledger;
  buy: (trader: Occupant, line: TradeLine) => undefined;
  die: (sides: number) => number;
  withSide: (f: ItemFacts) => Record<string, string> | undefined;
  supplies: Supplies;
  liveDays: (upTo: number, how?: "passenger" | "ship" | "wild") => { r: DayResult; exhausted: number; } | undefined;
  setCameFrom: React.Dispatch<React.SetStateAction<string | null>>;
  explore: (areaId?: string, alsoSave?: Record<string, any>, then?: (built: World) => World) => Promise<void>;
  callTheLaw: (areaId: string, crime: Crime) => Promise<void>;
  latestWorld: () => World | undefined;
  mountsTable: { name: string; cost: number; speed: number; capacity: number; }[];
  playMode: PlayMode;
  skillGate: (skill: string, ability: string, dc: number) => string;
  rideText: (minutes: number) => string;
  factsOf: (name: string) => any;
  fitOf: (name: string) => Fitted & { crystalMax?: string; };
  writeFit: (name: string, fit: Fitted & { crystalMax?: string; }, extra?: Record<string, any>) => Promise<void>;
  gamblePanel: (against: string, label: string, opponentBonus: number, house?: boolean) => JSX.Element | null;
}

export function useDealings({
  character, saveCharacter, recordDeal, play, world, customer, faceOf, proficiency, skilled, toldCheck, cState, level, equipmentData, clockNow,
  speciesTraits, saveCampaign, writeContracts, enhancedRows, standing, inCombat, dead, queryClient, gameCharacterId, pass, downtimeFor, recruit,
  dealtWith, partyFull, newId, saveParty, party, factsOfItem, speed, consume, droidWith, today, droidPartRows, traderLedger, droidStats, upgradeMotor,
  partRow, shipRows, ships, saveParts, shipParts, partSize, enhancedShipRows, enhancedValueOf, shipsAt, shipBusy, here, shipPlace, fuelCap,
  passageRate, refuel, abilityCheck, cancelledCheck, clock, transport, mountStat, ledger, buy, die, withSide, supplies, liveDays, setCameFrom, explore,
  callTheLaw, latestWorld, mountsTable, playMode, skillGate, rideText, factsOf, fitOf, writeFit, gamblePanel,
}: UseDealingsNeeds) {
  const haggling = useMemo(() => (character ? hagglingEdge(characterFeatures(character)) : {}), [character?.species, character?.feats]);
  const [tradeTab, setTradeTab] = useState<"buy" | "sell">("buy");
  // A ticket agent's passage to one of the party's ships: whether the ship list is open
  const [shipPick, setShipPick] = useState(false);
  const [itemShown, setItemShown] = useState<string | null>(null);
  const sell = (trader: Occupant, name: string, offer: number) => {
    const at = (character.equipment ?? []).indexOf(name);
    if (at < 0 || offer <= 0) return;
    saveCharacter({ credits: (character.credits ?? 0) + offer, equipment: (character.equipment ?? []).filter((_: string, i: number) => i !== at) });
    recordDeal(trader.id, (e) => ({ ...e, sold: { ...e.sold, [name]: (e.sold[name] ?? 0) + 1 } }));
    sfx.coins();
    toast.success(`Sold ${name} for ${offer} credits.`);
  };
  // Haggling (house rule for the DC): Charisma (Persuasion), with what the character's features
  // give for it; once a day with each trader. Made, prices are 10% better today; missed by 5 or
  // more, a little worse.
  // The languages a translator carried or a vocoder mask worn gives (house rule: comms.ts)
  const translatedNow = (): string[] => ((character?.equipment ?? []) as string[]).filter((n) => translatorSlots(n) > 0 && (!/^vocoder/i.test(n) || (play.wearing ?? []).includes(n))).flatMap((n) => play.translators?.[n] ?? []);
  // Whether someone who speaks only their own people's tongue can be understood by the party
  const languageBarrierWith = (o: { species?: string }) => {
    const row = o.species ? speciesList.find((s) => s.name.toLowerCase() === o.species!.toLowerCase()) : undefined;
    const native = row?.languages.find((l) => OWN_TONGUE_ONLY.includes(l));
    return languageBarrier(native, (character?.languages ?? []) as string[], translatedNow());
  };
  const haggle = async (trader: Occupant, placeId: string) => {
    const attitude = attitudeOf(world!, trader, placeId, customer).score;
    const dc = haggleDC(trader, attitude);
    // No common language: disadvantage (cancelling an advantage), unless a translator or vocoder covers it
    const barrier = languageBarrierWith(trader);
    const twice = (haggling.advantage && !barrier) || (!haggling.advantage && barrier);
    const [first, second] = await rollOnTable("Haggling (Persuasion)", (twice ? ["d20", "d20"] : ["d20"]) as TableDie[]);
    const roll = faceOf(haggling.advantage && !barrier ? 1 : !haggling.advantage && barrier ? -1 : 0, first, second);
    const bonus = modifier(character.abilityScores?.charisma) + (haggling.expertise ? 2 * proficiency : skilled("persuasion") ? proficiency : 0);
    const won = roll + bonus >= dc;
    const how = [haggling.advantage && `advantage from ${haggling.advantage}`, haggling.expertise && `expertise from ${haggling.expertise}`, barrier && "no common language: a translator would help (house rule)"].filter(Boolean).join(", ");
    toast[won ? "success" : "error"](`Haggling (Persuasion${how ? `, ${how}` : ""}): ${toldCheck(roll, bonus, dc)}. ${won ? "Prices 10% better today." : roll + bonus <= dc - 5 ? "They take offence: prices a little worse today." : "They will not budge."}`);
    recordDeal(trader.id, (e) => ({ ...e, haggle: won ? "won" : roll + bonus <= dc - 5 ? "lost" : "tried" }), false);
  };
  const takeContract = (offer: Offer) => {
    if (!world) return;
    if (cState.active.length >= 4) return void toast.error("Four jobs at a time is plenty: finish or drop one.");
    const placed = acceptContract(world, offer, level, monsterData as unknown as Sw5eMonster[], equipmentData as any, clockNow(), breathesWater(speciesTraits));
    if ("error" in placed) return void toast.error(placed.error);
    saveCampaign({ galaxyMap: placed.world });
    writeContracts({ active: [...cState.active, placed.contract] });
    toast.success(`Job taken from ${offer.giverName}: ${offer.title}. It pays ${offer.reward.toLocaleString()} credits.`);
  };
  const reportContract = (c: Contract) => {
    if (!world || contractProgress(world, c).status !== "ready") return;
    const pay = contractPayout(c, c.captured ? 0.25 : 0);
    const xp = Math.round(c.reward / 5);
    const before = cState.done[c.giver] ?? 0;
    // (2026-11-02) the higher tiers pay a rare item too, and a job done raises the giver's regard (a deed: CHANGE.helped)
    const item = rewardItem(c, enhancedRows);
    writeContracts({ active: cState.active.filter((x) => x.id !== c.id), done: { ...cState.done, [c.giver]: before + 1 }, finished: [...cState.finished, c.id] }, { credits: (character.credits ?? 0) + pay, experience: (character.experience ?? 0) + xp, ...(item ? { equipment: [...(character.equipment ?? []), item] } : {}) });
    saveCampaign({ factionInfluence: reputation(world, standing, c.giver, CHANGE.helped).standing });
    toast.success(`${c.giverName} pays ${pay.toLocaleString()} credits${item ? ` and ${item} (${c.rewardRarity?.toLowerCase()})` : ""}${c.captured ? " (a quarter more: taken alive)" : ""} and ${xp} XP.${tierFor(before + 1) > tierFor(before) ? ` They trust you with ${TIER_NAME[tierFor(before + 1)].toLowerCase()} work now.` : ""}`);
  };
  const contractPanel = (o: Occupant, areaId: string) => {
    if (!world || !character) return null;
    if (!workFrom(world, o, areaId).length) return null;
    const done = cState.done[o.id] ?? 0;
    const mine = cState.active.filter((c) => c.giver === o.id);
    const offers = makeOffers(world, o, areaId, done, dayOf(clockNow())).filter((x) => !cState.active.some((c) => c.id === x.id) && !cState.finished.includes(x.id));
    return (
      <div className="mt-2 border-t border-gray-600 pt-2 text-xs" data-testid="contracts">
        <p className="font-semibold text-amber-200">Work for {o.name}</p>
        <p className="text-gray-400">{done} job{done === 1 ? "" : "s"} done for them: they offer {TIER_NAME[tierFor(done)].toLowerCase()} work{tierFor(done) < 3 ? ` (more trust after ${[1, 3, 6][tierFor(done)]} done)` : ""}.</p>
        {mine.map((c) => {
          const p = contractProgress(world, c);
          return (
            <div key={c.id} className="mt-1 rounded border border-amber-700/60 p-1" data-testid="contract-mine">
              <p className="font-semibold">{c.title}</p>
              <p className={p.status === "ready" ? "text-green-300" : "text-gray-300"}>{p.text}</p>
              {c.warning && <p className="text-red-300" data-testid="contract-warning">{c.warning}</p>}
              {p.status === "ready" && <Button size="sm" className="mt-1 h-6 px-2" onClick={() => reportContract(c)} data-testid="contract-report">Report and be paid ({contractPayout(c, c.captured ? 0.25 : 0).toLocaleString()} cr)</Button>}
            </div>
          );
        })}
        {offers.map((offer) => (
          <div key={offer.id} className="mt-1 rounded border border-gray-600 p-1" data-testid="contract-offer">
            <p><b>{KIND_LABEL[offer.kind]}</b>: {offer.title} <span className="text-amber-200">{offer.reward.toLocaleString()} cr</span>{offer.rewardRarity && <span className={`ml-1 ${RARITY_TONE[rarityRank(offer.rewardRarity)]}`} data-testid="contract-reward-item"> and a {offer.rewardRarity.toLowerCase()} item</span>}</p>
            <p className="text-gray-400">{offer.brief}</p>
            {!breathesWater(speciesTraits) && needsGear(world, offer) && <p className="text-red-300" data-testid="contract-offer-warning">{GEAR_WARNING}</p>}
            <Button size="sm" variant="outline" className="mt-1 h-6 px-2" disabled={inCombat || dead} onClick={() => takeContract(offer)} data-testid="contract-take">Take the job</Button>
          </div>
        ))}
      </div>
    );
  };
  // What else this person does with the party: the activities of the Downtime panel that are theirs (a pit boss's pit, a dockmaster's races), shown
  // when asked for
  const [jobsFor, setJobsFor] = useState<string | null>(null);
  const jobsPanel = (o: Occupant, areaId: string) => {
    if (!world || !character) return null;
    const building = trailOf(world, areaId).find((a) => a.kind === "building");
    const ids = jobsOf(o, building?.type ?? "", trailOf(world, areaId).find((a) => a.kind === "planet")?.type);
    if (!ids.length) return null;
    return (
      <div className="mt-2 border-t border-gray-600 pt-2 text-xs" data-testid="odd-jobs">
        <Button size="sm" variant="outline" className="h-6 px-2" onClick={() => setJobsFor(jobsFor === o.id ? null : o.id)} data-testid="odd-jobs-toggle">
          {jobsFor === o.id ? "Never mind" : `Ask ${o.name} about ${ids.slice(0, 4).map((id) => JOB_NAMES[id] ?? id).join(", ")}${ids.length > 4 ? " and more" : ""}`}
        </Button>
        {jobsFor === o.id && ids.includes("pit-bets") && (
          <div className="mt-1">
            {building && pitArenaOf(world, building.id) ? (
              <PitBets
                arena={pitArenaOf(world, building.id)!}
                monsters={monsterData as unknown as Sw5eMonster[]}
                minute={clockNow()}
                credits={character.credits ?? 0}
                tickets={(((play as any).pitTickets ?? []) as Ticket[])}
                onBet={(ticket) => {
                  const current = (queryClient.getQueryData<any>(["game-character", gameCharacterId])?.playState ?? {}) as Record<string, any>;
                  const held = (current.pitTickets ?? []) as Ticket[];
                  const today = dayOf(clockNow());
                  // (tickets a week old are given up: the house does not pay them)
                  saveCharacter({ credits: Math.max(0, (character.credits ?? 0) - ticket.stake), playState: { ...current, pitTickets: [...held.filter((t) => today - t.day <= 7), ticket] } });
                  saveCampaign(pass(5));
                  toast.info(`Ticket bought: ${ticket.stake} credits on ${ticket.name.split(" against ")[ticket.pick]} (${ticket.name}), at ${ticket.pays}:1. Come back after the bout to collect.`);
                }}
                onCollect={(ticket, owed) => {
                  const current = (queryClient.getQueryData<any>(["game-character", gameCharacterId])?.playState ?? {}) as Record<string, any>;
                  const held = (current.pitTickets ?? []) as Ticket[];
                  saveCharacter({ credits: (character.credits ?? 0) + owed, playState: { ...current, pitTickets: held.filter((t) => t.id !== ticket.id) } });
                  saveCampaign(pass(1));
                  if (owed) toast.success(`The bookmaker pays ${owed.toLocaleString()} credits.`);
                }}
              />
            ) : <p className="text-gray-400">There is no pit here to bet on.</p>}
          </div>
        )}
        {jobsFor === o.id && ids.some((id) => id !== "pit-bets") && <div className="mt-1">{downtimeFor(ids)}</div>}
      </div>
    );
  };

  // Hiring (house rule): a signing fee of five days' wages, then the wage each day
  const hire = (o: Occupant, placeId: string) => {
    if (!world || !character) return;
    const attitude = attitudeOf(world, o, placeId, customer).score;
    const fee = hireFee(o.xp, attitude);
    if (fee > (character.credits ?? 0)) return toast.error(`${o.name} wants ${fee} credits to sign on and you have ${character.credits ?? 0}.`);
    recruit(o, "hireling", "hired", { wage: wageFor(o.xp) }, { credits: (character.credits ?? 0) - fee }, { factionInfluence: dealtWith(o.id, CHANGE.hired, CAPS.deed) });
  };

  // The card for what was picked out on the map: a place, someone, or a ship
  // A trader's counter: today's stock at today's prices, what they would give for what the party
  // carries, how they take to the party and why, and a haggle
  // A droid dealer: droids for sale, the party's droids bought back, mended and fitted (see droidStock)
  const buyDroid = async (trader: Occupant, d: { id: string; name: string; price: number }) => {
    if (!world || inCombat || dead) return;
    if (d.price > (character.credits ?? 0)) return toast.error(`${d.name} costs ${d.price.toLocaleString()} credits and you have ${(character.credits ?? 0).toLocaleString()}.`);
    if (partyFull) return toast.error(`You can lead ${COMPANION_LIMIT} companions at most (house rule).`);
    const response = await fetch("/api/world/occupant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ statBlock: d.id }) });
    if (!response.ok) return toast.error("Could not load that droid.");
    const o: Occupant = { ...(await response.json()), disposition: "neutral", role: "droid" };
    const companion = companionFrom(o, "droid", clockNow(), newId("c"), { how: "bought", name: d.name });
    saveCharacter({ credits: character.credits - d.price });
    saveParty([...party, companion]);
    recordDeal(trader.id, (e) => ({ ...e, bought: { ...e.bought, [`droid:${d.id}`]: (e.bought[`droid:${d.id}`] ?? 0) + 1 } }));
    toast.success(`${d.name} bought for ${d.price.toLocaleString()} credits: it follows you.`);
  };
  const sellDroid = (trader: Occupant, c: Companion, offer: number) => {
    saveParty(party.filter((x) => x.id !== c.id), { credits: (character.credits ?? 0) + offer });
    recordDeal(trader.id, (e) => ({ ...e, sold: { ...e.sold, [`droid:${c.name}`]: (e.sold[`droid:${c.name}`] ?? 0) + 1 } }), false);
    toast.success(`${c.name} sold for ${offer.toLocaleString()} credits.`);
  };
  const repairDroidAt = (c: Companion, cost: number) => {
    if (cost > (character.credits ?? 0)) return toast.error(`The repair costs ${cost.toLocaleString()} credits.`);
    saveParty(party.map((x) => (x.id === c.id ? { ...x, hp: x.maxHp } : x)), { credits: character.credits - cost });
    saveCampaign(pass(30));
    toast.success(`${c.name} is mended for ${cost.toLocaleString()} credits (half an hour).`);
  };
  // The dealer's technician fits a customization the party carries: the surgeon's fee, no check, no kit
  const fitAtDealer = (c: Companion, item: string) => {
    const f = factsOfItem(item);
    if (!f?.droid || inCombat || dead) return;
    const slots = c.motor ?? DROID_BASE_SLOTS;
    if ((c.custom ?? []).length >= slots) return speed(`${c.name}'s motor supports ${slots} customizations: upgrade it first.`);
    if ((c.custom ?? []).includes(f.name)) return speed("It already has that.");
    const plan = droidPlan(f.rarity, c.size ?? "medium");
    if (plan.cost > (character.credits ?? 0)) return speed(`The fitting costs ${money(plan.cost)}.`);
    const stock = c.stock ?? { armorClass: c.armorClass, speed: c.speed };
    const spent = consume(item);
    saveParty(party.map((x) => (x.id === c.id ? droidWith({ ...x, stock, custom: [...(x.custom ?? []), f.name] }) : x)), { equipment: spent.equipment, credits: character.credits - plan.cost, playState: { ...play, charges: spent.charges } });
    saveCampaign(pass(plan.hours * 60));
    toast.success(`${f.name} fitted to ${c.name} by the dealer's technician (${money(plan.cost)}, ${plan.hours} hours).`);
  };
  const buyDroidPart = (trader: Occupant, line: { name: string; price: number }, fitTo?: Companion) => {
    if (!world || inCombat || dead) return;
    const fee = fitTo ? droidPlan(factsOfItem(line.name)?.rarity ?? "Standard", fitTo.size ?? "medium").cost : 0;
    const total = line.price + fee;
    if (total > (character.credits ?? 0)) return toast.error(`That comes to ${total.toLocaleString()} credits.`);
    recordDeal(trader.id, (e) => ({ ...e, bought: { ...e.bought, [line.name]: (e.bought[line.name] ?? 0) + 1 } }));
    if (fitTo) {
      const f = factsOfItem(line.name);
      if (!f?.droid) return toast.error("The facts of that part are still loading.");
      if ((fitTo.custom ?? []).length >= (fitTo.motor ?? DROID_BASE_SLOTS)) return toast.error(`${fitTo.name}'s motor is full: upgrade it first.`);
      const plan = droidPlan(f.rarity, fitTo.size ?? "medium");
      const stock = fitTo.stock ?? { armorClass: fitTo.armorClass, speed: fitTo.speed };
      saveParty(party.map((x) => (x.id === fitTo.id ? droidWith({ ...x, stock, custom: [...(x.custom ?? []), f.name] }) : x)), { credits: character.credits - total });
      saveCampaign(pass(plan.hours * 60));
      return toast.success(`${line.name} bought and fitted to ${fitTo.name} by the dealer's technician (${total.toLocaleString()} credits, ${plan.hours} hours).`);
    }
    saveCharacter({ credits: character.credits - line.price, equipment: [...(character.equipment ?? []), line.name] });
    toast.success(`${line.name} bought for ${line.price.toLocaleString()} credits; fit it from your droid's card or here.`);
  };
  const droidPartsPanel = (trader: Occupant, placeId: string) => {
    if (!world) return null;
    const lines = droidPartsStock(world, trader, placeId, today, droidPartRows, traderLedger(trader.id).bought);
    const droids = party.filter((c) => c.kind === "droid");
    if (!lines.length) return null;
    return (
      <div className="space-y-0.5" data-testid="droid-parts">
        <p className="font-semibold text-gray-300">{trader.trade === "salvage" ? "Salvaged droid parts" : "Customizations for sale"}</p>
        <ul className="max-h-40 space-y-0.5 overflow-y-auto">
          {lines.map((l) => (
            <li key={l.name} className="flex flex-wrap items-center gap-1" data-testid="droid-part-line">
              <span className="flex-1">{l.name} <span className="text-gray-400">{l.rarity}</span></span>
              <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || l.price > (character.credits ?? 0)} onClick={() => buyDroidPart(trader, l)} data-testid="droid-part-buy">Buy {l.price.toLocaleString("en-GB")} cr</Button>
              {trader.trade === "droids" && droids.map((c) => (
                <Button key={c.id} size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead} onClick={() => buyDroidPart(trader, l, c)} data-testid="droid-part-fit">and fit to {c.name}</Button>
              ))}
            </li>
          ))}
        </ul>
        <p className="text-gray-500">House rule: customizations are sold over the counter here (Wretched Hives has them found or made), at their value; fitting them yourself takes astrotech's implements and a check by whoever does it, the technician does it for a fee with no check.</p>
      </div>
    );
  };
  const droidShop = (trader: Occupant, placeId: string, label: string) => {
    if (!world) return null;
    const traded = traderLedger(trader.id);
    const stock = droidStock(world, trader, placeId, today, droidStats, traded.bought);
    const droids = party.filter((c) => c.kind === "droid");
    const carried: string[] = Array.from(new Set<string>(character.equipment ?? []));
    const fits = carried.filter((n) => factsOfItem(n)?.droid);
    return (
      <div className="mt-2 space-y-1 border-t border-gray-600 pt-2 text-xs" data-testid="droid-shop">
        <p><span className="font-semibold text-amber-200">{label}</span> <span className="text-gray-400">Credits: {character.credits ?? 0}. Prices from the Expanded Content's droid table; droids it does not list on a curve through it (house rule).</span></p>
        <p className="font-semibold text-gray-300">For sale</p>
        <ul className="max-h-40 space-y-0.5 overflow-y-auto">
          {stock.map((d) => (
            <li key={d.id} className="flex items-center gap-1">
              <span className="flex-1">{d.name} <span className="text-gray-400">CR {d.cr}{d.combat ? ", built for war" : ""}{droidListed(d.name) ? ", the book's price" : ""}</span></span>
              <span className="text-amber-200">{d.price} cr</span>
              <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || d.price > (character.credits ?? 0) || partyFull} onClick={() => buyDroid(trader, d)} data-testid={`droid-buy-${d.id}`}>Buy</Button>
            </li>
          ))}
          {!stock.length && <li className="text-gray-400">{droidStats.length ? "No droid on the floor today." : "Loading..."}</li>}
        </ul>
        {droids.length > 0 && <p className="font-semibold text-gray-300">Your droids</p>}
        {droids.map((c) => {
          const offer = droidOffer(c.xp ?? 50, c.hp, c.maxHp, c.name);
          const mend = droidRepairPrice(c.cr, c.maxHp - c.hp);
          return (
            <div key={c.id} className="space-y-0.5" data-testid={`droid-mine-${c.id}`}>
              <div className="flex items-center gap-1">
                <span className="flex-1">{c.name} <span className="text-gray-400">{c.hp}/{c.maxHp} hp, {(c.custom ?? []).length}/{c.motor ?? DROID_BASE_SLOTS} customizations</span></span>
                {mend > 0 && <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || mend > (character.credits ?? 0)} onClick={() => repairDroidAt(c, mend)} data-testid={`droid-repair-${c.id}`}>Repair ({mend} cr)</Button>}
                <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead} onClick={() => sellDroid(trader, c, offer)} data-testid={`droid-sell-${c.id}`}>Sell ({offer} cr)</Button>
              </div>
              {fits.filter((n) => !(c.custom ?? []).includes(factsOfItem(n)!.name)).map((n) => {
                const fee = droidPlan(factsOfItem(n)!.rarity, c.size ?? "medium").cost;
                return (
                  <div key={n} className="flex items-center gap-1 pl-3">
                    <span className="flex-1 text-gray-300">Fit {n}</span>
                    <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || fee > (character.credits ?? 0)} onClick={() => fitAtDealer(c, n)} data-testid={`droid-fit-${c.id}`}>Fit ({fee} cr)</Button>
                  </div>
                );
              })}
              {(c.motor ?? DROID_BASE_SLOTS) < 6 && (
                <div className="pl-3">
                  <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead} onClick={() => upgradeMotor(c)}>Upgrade the motor to {(c.motor ?? DROID_BASE_SLOTS) + 1} slots ({money(DROID_MOTOR_COST[(c.motor ?? DROID_BASE_SLOTS) + 1] * (SIZE_TIME[(c.size ?? "medium").toLowerCase()] ?? 1))})</Button>
                </div>
              )}
            </div>
          );
        })}
        {!droids.length && <p className="text-gray-400">You have no droids to sell, mend or fit. A disabled droid is mended and bolted from its card.</p>}
        {droidPartsPanel(trader, placeId)}
        <p className="text-gray-500">The dealer pays two fifths of a droid's price for yours.</p>
      </div>
    );
  };
  const [yardWeapon, setYardWeapon] = useState<Record<string, string>>({});
  // A part needs a weapon chosen when it is a weapon system for one weapon, or an enhanced ship weapon
  const needsWeapon = (part: Pick<ShipPart, "kind" | "name" | "type">) => {
    const row = partRow(part);
    return (!!row && row.type === "Weapon" && !/^Hardpoint$/i.test(row.name) && !shipModEffects(row).weapon?.allPrimary) || (part.kind === "enhanced" && part.type === "ShipWeapon");
  };
  // The yard's fee and days for fitting a part the party brings: the installation half of the book's cost; for an enhanced part,
  // house rule: a tenth of its worth and a day
  const yardFee = (ship: PartyShip, part: ShipPart): { fee: number; days: number } => {
    const row = partRow(part);
    if (row) return { fee: modCost(row, ship.size).installed - modCost(row, ship.size).material, days: modDays(row, ship.size, yardWorkforce(ship.size, "mod")) };
    const eq = shipRows.find((r: any) => r.name === part.name);
    if (eq) return { fee: equipmentCost(eq, ship.size).installed - equipmentCost(eq, ship.size).material, days: equipmentDays(eq, ship.size, 2 * equipmentWorkforce(ship.size)) };
    return { fee: Math.round(part.worth / 10), days: 1 };
  };
  const workUntil = (days: number) => clockNow() + Math.round(days * DAY);
  const buyPart = (holderId: string, line: PartLine, install: boolean, shipId?: string) => {
    const credits = character.credits ?? 0;
    const cost = install ? line.installed ?? line.price : line.price;
    if (cost > credits) return void toast.error(`That costs ${cost} credits; you have ${credits}.`);
    const part: ShipPart = { ...line.part, id: newId("part") };
    if (install && shipId) {
      const ship = ships.find((x) => x.id === shipId);
      if (!ship) return;
      const fit = fitShipPart(ship, part, shipRows);
      if (fit.error) return void toast.error(fit.error);
      const days = line.days ?? 1;
      saveParts([...shipParts, ...fit.returned], { credits: credits - cost });
      saveCampaign({ starships: ships.map((x) => (x.id === ship.id ? { ...fit.ship, work: { what: `fitting ${part.name}`, ready: workUntil(days), by: "yard" } } : x)) });
      toast.success(`The yard fits ${part.name} to ${ship.name} for ${cost} credits: ${days} days of work.${fit.returned.length ? ` ${fit.returned.map((x) => x.name).join(", ")} goes to your hold.` : ""}`);
      return;
    }
    saveParts([...shipParts, part], { credits: credits - cost });
    toast.success(`${part.name} bought for ${cost} credits; it is in your hold.`);
  };
  const sellPart = (part: ShipPart, offer: number) => {
    saveParts(shipParts.filter((x) => x.id !== part.id), { credits: (character.credits ?? 0) + offer });
    toast.success(`${part.name} sold for ${offer} credits.`);
  };
  // The yard fits a part from the hold
  const yardInstall = (ship: PartyShip, part: ShipPart, weapon?: string) => {
    const { fee, days } = yardFee(ship, part);
    const credits = character.credits ?? 0;
    if (fee > credits) return void toast.error(`The yard asks ${fee} credits; you have ${credits}.`);
    const fit = fitShipPart(ship, part, shipRows, weapon);
    if (fit.error) return void toast.error(fit.error);
    saveParts([...shipParts.filter((x) => x.id !== part.id), ...fit.returned], { credits: credits - fee });
    saveCampaign({ starships: ships.map((x) => (x.id === ship.id ? { ...fit.ship, work: { what: `fitting ${part.name}`, ready: workUntil(days), by: "yard" } } : x)) });
    toast.success(`The yard fits ${part.name} for ${fee} credits: ready in ${days} days.`);
  };
  const yardTier = (ship: PartyShip) => {
    const to = (ship.tier ?? 0) + 1;
    const plan = tierUpgrade(ship.size, to, yardWorkforce(ship.size, "tier"));
    const credits = character.credits ?? 0;
    if (plan.cost > credits) return void toast.error(`Tier ${to} costs ${plan.cost} credits; you have ${credits}.`);
    saveCharacter({ credits: credits - plan.cost });
    saveCampaign({ starships: ships.map((x) => (x.id === ship.id ? { ...x, tier: to, work: { what: `the upgrade to tier ${to}`, ready: workUntil(plan.days), by: "yard" } } : x)) });
    toast.success(`${ship.name} goes up to tier ${to} for ${plan.cost} credits: ${plan.days} days in the yard.`);
  };
  // The parts counter of a scrapyard's dealer or a shipyard's outfitter
  const partsCounter = (o: Occupant, holderId: string) => {
    if (!world) return null;
    const place = partsPlaceAt(world, o, holderId, today);
    if (!place) return null;
    const settlement = trailOf(world, holderId).find((a) => a.kind === "settlement");
    const building = trailOf(world, holderId).find((a) => a.kind === "building");
    const size = partSize(settlement?.id);
    const lines = shipRows.length ? partsStock(place, size, shipRows, enhancedShipRows.map((e) => ({ ...e, value: enhancedValueOf(e) }))) : [];
    const inYard = place.kind === "yard" ? shipsAt(settlement?.id).find((x) => x.hangar === building?.id) : undefined;
    return (
      <PartsCounter
        kind={place.kind}
        lines={lines}
        owned={shipParts}
        credits={character.credits ?? 0}
        disabled={inCombat || dead}
        size={size}
        shipHere={inYard?.name}
        installBlocked={(line) => (!inYard ? "Put your ship down in this shipyard's hangar first." : inYard.size !== size ? "Priced for another size." : needsWeapon(line.part) ? "Buy it, then have the mechanic fit it to a weapon." : shipBusy(inYard) ? "The yard is busy with your ship." : "")}
        onBuy={(line, install) => buyPart(holderId, line, install, inYard?.id)}
        onSell={sellPart}
      />
    );
  };

  // What a shipyard's mechanics do for the party's ship in their hangar: the next tier (the book's cost with the yard's workforce) and
  // fitting the parts the party brings (the installation half of the cost; no check)
  const yardWork = (ship: PartyShip) => {
    const weaponFor = yardWeapon;
    const setWeaponFor = setYardWeapon;
    const sheet = shipSheet(ship, shipRows, proficiency);
    const busy = shipBusy(ship);
    const credits = character.credits ?? 0;
    const to = (ship.tier ?? 0) + 1;
    const tier = to <= 5 ? tierUpgrade(ship.size, to, yardWorkforce(ship.size, "tier")) : undefined;
    const damaged = ship.hull !== undefined && ship.hull < sheet.hullMax;
    return (
      <div className="space-y-1" data-testid="yard-work">
        {busy && <p className="text-amber-300">The yard is at work: {busy.what}, ready {clockText(busy.ready)}.</p>}
        {tier && (
          <div className="flex items-center gap-1">
            <span className="flex-1">Upgrade to tier {to}: {tier.cost.toLocaleString("en-GB")} cr, {tier.days} days (the book's cost and time)</span>
            <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || !!busy || damaged || tier.cost > credits} title={damaged ? "Mend the hull first" : ""} onClick={() => yardTier(ship)} data-testid="yard-tier">Upgrade</Button>
          </div>
        )}
        {shipParts.map((part) => {
          const { fee, days } = yardFee(ship, part);
          const weapons = sheet.weapons.map((w) => w.name);
          const weapon = weaponFor[part.id] ?? weapons[0];
          const wrongSize = part.size && part.size !== ship.size && part.type !== "Weapon" && part.kind !== "enhanced";
          return (
            <div key={part.id} className="flex items-center gap-1" data-testid="yard-fit">
              <span className="flex-1">{part.name} <span className="text-gray-400">{partLabel(part)}</span></span>
              {needsWeapon(part) && weapons.length > 0 && (
                <select className="bg-gray-800 text-xs" value={weapon} onChange={(e) => setWeaponFor((m) => ({ ...m, [part.id]: e.target.value }))}>
                  {weapons.map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              )}
              <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || !!busy || !!wrongSize || fee > credits} title={wrongSize ? `Assembled for a ${part.size} ship` : ""} onClick={() => yardInstall(ship, part, needsWeapon(part) ? weapon : undefined)} data-testid="yard-fit-part">
                Fit ({fee.toLocaleString("en-GB")} cr, {days} days)
              </Button>
            </div>
          );
        })}
      </div>
    );
  };
  // Passage to a ship of the party in this settlement (house rule: the books give no fare for a shuttle): the fare and the walk to its berth
  const PASSAGE_FARE = 25;
  const passageTo = (sh: PartyShip) => {
    if (!world || !here) return;
    const settlement = berthOf(world, here.id);
    if (!trailOf(world, sh.areaId).some((a) => a.id === settlement)) return void toast.error(`${sh.name} is ${shipPlace(sh)}: fly there.`);
    if ((character.credits ?? 0) < PASSAGE_FARE) return void toast.error(`Passage costs ${PASSAGE_FARE} credits (house rule) and you have ${character.credits ?? 0}.`);
    const destination = sh.hangar ?? sh.areaId;
    saveCharacter({ credits: character.credits - PASSAGE_FARE });
    saveCampaign({ ...pass(20), currentLocation: destination });
    setShipPick(false);
    toast.info(`A shuttle takes you to ${sh.name} (${PASSAGE_FARE} credits, house rule).`);
  };
  const shipServices = (o: Occupant, holderId: string) => {
    if (!world) return null;
    const building = trailOf(world, holderId).find((a) => a.kind === "building");
    const settlement = building ? trailOf(world, building.id).find((a) => a.kind === "settlement") : undefined;
    const hangar = building && settlement ? hangarsOf(world, settlement.id).find((h) => h.buildingId === building.id) : undefined;
    if (!building || !settlement || !hangar) return null;
    const refuels = hangar.services.includes("refuel") && ["fuel attendant", "mechanic", "dockmaster"].includes(o.role);
    const repairs = hangar.services.includes("repair") && o.role === "mechanic";
    const upgrades = hangar.services.includes("upgrade") && o.role === "starship outfitter";
    if (!refuels && !repairs && !upgrades) return null;
    const mine = ships.filter((s) => s.areaId === settlement.id && s.hangar === building.id);
    if (!mine.length) return <p className="mt-1 text-xs text-gray-400" data-testid="ship-service-none">Your ship is not in this hangar. Put it down here first: take the helm and choose the hangar.</p>;
    const prof = Math.ceil(1 + level / 4);
    const credits = character.credits ?? 0;
    return (
      <div className="mt-1 space-y-2 border-t border-gray-600 pt-1 text-xs" data-testid="ship-services">
        {mine.map((ship) => {
          const cap = fuelCap(ship);
          const price = getStarshipSize(ship.size)?.fuelCost ?? passageRate;
          const sheet = shipRows.length ? shipSheet(ship, shipRows, prof) : undefined;
          const missing = sheet ? Math.max(0, sheet.hullMax - (ship.hull ?? sheet.hullMax)) : 0;
          const mend = repairPrice(missing, ship.size);
          return (
            <div key={ship.id} className="space-y-1">
              <p className="font-semibold text-amber-200">{ship.name}: fuel {ship.fuel}/{cap}{sheet ? `, hull ${ship.hull ?? sheet.hullMax}/${sheet.hullMax}` : ""}</p>
              {refuels && (
                <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || ship.fuel >= cap} onClick={() => refuel(ship)} data-testid="service-refuel">
                  Refuel ({price} cr a unit, {Math.max(0, cap - ship.fuel)} to fill)
                </Button>
              )}
              {repairs && (
                <Button
                  size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || missing <= 0 || mend > credits} data-testid="service-repair"
                  onClick={() => {
                    saveCharacter({ credits: credits - mend });
                    saveCampaign({ starships: ships.map((s) => (s.id === ship.id ? { ...s, hull: undefined } : s)), ...pass(Math.max(30, missing * 6)) });
                    toast.success(`${ship.name}: ${missing} hull points mended for ${mend} credits.`);
                  }}
                >
                  {missing > 0 ? `Mend the hull (${missing} points, ${mend} cr)` : "The hull is sound"}
                </Button>
              )}
              {repairs && sheet && yardWork(ship)}
              {upgrades && shipRows.length > 0 && (
                <div className="space-y-0.5" data-testid="service-upgrades">
                  {outfitterStock(shipRows, o.id).map((item) => {
                    const fit = fitting(ship.equipment, item, shipRows);
                    return (
                      <div key={item.name} className="flex items-center gap-1">
                        <span className="flex-1">{item.name} <span className="text-gray-400">{item.type}</span></span>
                        <Button
                          size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || !!fit.error || fit.price > credits} title={fit.error}
                          onClick={() => {
                            saveCharacter({ credits: credits - fit.price });
                            saveCampaign({ starships: ships.map((s) => (s.id === ship.id ? { ...s, equipment: fit.equipment } : s)), ...pass(60) });
                            toast.success(`${item.name} fitted to ${ship.name} for ${fit.price} credits.`);
                          }}
                        >
                          {fit.error ? "Fitted" : `Fit (${fit.price} cr)`}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        <p className="text-gray-500">Prices for repairs and fittings are house rules (the books price none); a part replaces the one of its kind, taken in part exchange for half its cost.</p>
      </div>
    );
  };
  const runScript = async (script: RoleScript, buildingId: string | undefined) => {
    if (!world || !here || !buildingId || inCombat || dead) return;
    const faction = factionAt(world, buildingId);
    if (script.cost && script.cost > (character.credits ?? 0)) return void toast.error(`${script.label}: it takes ${script.cost} credits and you have ${character.credits ?? 0}.`);
    if (script.needs === "audience" && (world.audiences?.[buildingId] ?? 0) <= clockNow() && (faction ? standing.renown[faction] ?? 0 : 0) < 3) {
      return void toast.error("The dignitary receives no one without a slip from the chamberlain (or renown of 3 or more with the court). House rule.");
    }
    toast.info(script.text);
    const ok = await abilityCheck(script.label, script.dc, script.abilities, script.skill ? skilled(script.skill) : false);
    if (cancelledCheck.current) return;
    if (script.cost) saveCharacter({ credits: (character.credits ?? 0) - script.cost });
    const changes: Record<string, any> = pass(script.minutes + (!ok && script.effect === "cleared" ? 60 : 0));
    if (ok && script.effect === "audience") changes.galaxyMap = { ...world, audiences: { ...(world.audiences ?? {}), [buildingId]: clockNow() + 12 * 60 } };
    if (ok && script.effect === "renown" && faction) changes.factionInfluence = addRenown(standing, faction, 1);
    saveCampaign(changes);
    toast[ok ? "success" : "error"](ok ? script.win : script.lose);
  };
  const scriptPanel = (o: Occupant, holderId: string) => {
    const list = scriptsFor(o.role);
    if (!list.length || !world) return null;
    const buildingId = trailOf(world, holderId).find((a) => a.kind === "building")?.id;
    return (
      <div className="mt-1 space-y-1 border-t border-gray-600 pt-1" data-testid="scripts">
        {list.map((sc) => (
          <div key={sc.id} className="flex items-center gap-2 text-xs">
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => runScript(sc, buildingId)} data-testid={`script-${sc.id}`}>{sc.label}</Button>
            <span className="text-gray-400">DC {sc.dc}{sc.needs ? ", by slip or renown" : ""}</span>
          </div>
        ))}
        <p className="text-xs text-gray-500">A few things they will do for you; the checks and what they bring are house rules.</p>
      </div>
    );
  };
  const tradePanel = (trader: Occupant, placeId: string) => {
    if (!world) return null;
    const wares = waresOf(trader)!;
    const [from, to] = openingHours(world, trader, placeId);
    if (!isOpen(world, trader, placeId, clock)) {
      return <p className="mt-1 text-xs text-amber-300" data-testid="trade-closed">{wares.label}: closed. Open {String(from % 24).padStart(2, "0")}:00 to {String(to % 24).padStart(2, "0")}:00 (house rule).</p>;
    }
    if (trader.trade === "droids") return droidShop(trader, placeId, wares.label);
    const attitude = attitudeOf(world, trader, placeId, customer);
    const market = marketAt(world, placeId);
    // Speeders and mounts are for sale beside the equipment (they come from the transport set)
    const stockPool = [
      ...equipmentData,
      // (the makes of speeder this world sees, each at its class's price and speed: house rule, shared/logic VEHICLE_MAKES)
      ...makesSold(trailOf(world, placeId).find((a) => a.kind === "planet")?.type).flatMap((m) => { const v = transport?.vehicles.find((x) => x.name === m.model); return v ? [{ name: m.name, cost: v.cost, equipmentCategory: "Vehicle", description: `A ${m.model.toLowerCase()} (${m.from}): ${v.mph} mph; seats ${m.seats} (house rule).` }] : []; }),
      ...(transport?.mounts ?? []).filter((m) => !!mountStat(m.name)).map((m) => ({ name: m.name, cost: m.cost, equipmentCategory: "Mount", description: `${m.speed} ft. a round; carries ${m.capacity} lb.` })),
    ];
    const lines = equipmentData.length ? stockOf(world, trader, placeId, stockPool, today, customer, ledger) : [];
    const mine: string[] = Array.from(new Set((character.equipment ?? []).filter((x: any) => typeof x === "string")));
    const offers = mine
      .map((name) => ({ name, item: equipmentData.find((e) => e.name === name) }))
      .filter((x) => x.item)
      .map((x) => ({ name: x.name, offer: offerFor(world, trader, placeId, x.item, today, customer, ledger) }))
      .filter((x) => x.offer > 0);
    const haggled = traderLedger(trader.id).haggle;
    return (
      <div className="mt-2 border-t border-gray-600 pt-2" data-testid="trade">
        <p className="text-xs">
          <span className="font-semibold text-amber-200">{wares.label}</span> · {attitudeName(attitude.score)}
          {attitude.reasons.length > 0 && <span className="text-gray-400">: {attitude.reasons.join(", ")}</span>}
        </p>
        <p className="text-xs text-gray-400">
          {[lawText(market.law), ...market.notes].join("; ")}. Credits: {character.credits ?? 0}.
        </p>
        {shipServices(trader, placeId)}
        {trader.role === "ticket agent" && ships.length > 0 && (
          <div className="mt-1" data-testid="passage-options">
            <Button size="sm" variant="outline" className="h-6 px-2" onClick={() => setShipPick((v) => !v)} data-testid="passage-to-ship">Passage to your ship</Button>
            {shipPick && (
              <div className="mt-1 space-y-1 text-xs" data-testid="select-ship">
                <p className="text-gray-400">Select which ship (a shuttle fare of {PASSAGE_FARE} credits, house rule):</p>
                {ships.map((sh) => (
                  <div key={sh.id} className="flex items-center justify-between gap-2">
                    <span>{sh.name} <span className="text-gray-400">({shipPlace(sh)})</span></span>
                    <Button size="sm" variant="outline" className="h-6 px-2" onClick={() => passageTo(sh)} data-testid={`passage-${sh.id}`}>Go</Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="mt-1 flex gap-1">
          <Button size="sm" variant={tradeTab === "buy" ? "default" : "outline"} className="h-6 px-2" onClick={() => setTradeTab("buy")}>Buy</Button>
          <Button size="sm" variant={tradeTab === "sell" ? "default" : "outline"} className="h-6 px-2" onClick={() => setTradeTab("sell")}>Sell</Button>
          <Button size="sm" variant="outline" className="h-6 px-2" disabled={!!haggled || inCombat || dead} onClick={() => haggle(trader, placeId)}>
            {haggled === "won" ? "Haggled: -10%" : haggled === "lost" ? "Offended" : haggled ? "Haggled" : "Haggle"}
          </Button>
        </div>
        <ul className="mt-1 max-h-72 overflow-y-auto space-y-0.5 text-xs" data-testid={tradeTab === "buy" ? "trade-stock" : "trade-offers"}>
          {tradeTab === "buy" &&
            (lines.length ? lines.map((line) => (
              <li key={line.name}>
                <div className="flex items-center gap-1">
                  <button className="flex-1 text-left" onClick={() => setItemShown(itemShown === line.name ? null : line.name)}>
                    {line.name} <span className="text-gray-400">x{line.quantity}</span>
                    {line.rarity && <span className={`ml-1 ${RARITY_TONE[rarityRank(line.rarity)]}`} data-testid="trade-rarity">{line.rarity.toLowerCase()}</span>}
                    {line.contraband && <span className="ml-1 text-red-300">contraband</span>}
                  </button>
                  <span className="text-amber-200">{line.price} cr</span>
                  <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || line.price > (character.credits ?? 0)} onClick={() => buy(trader, line)}>Buy</Button>
                </div>
                {itemShown === line.name && line.description && <p className="text-gray-400">{line.description}</p>}
              </li>
            )) : <li className="text-gray-400">{equipmentData.length ? "Nothing for sale today." : "Loading..."}</li>)}
          {tradeTab === "sell" &&
            (offers.length ? offers.map((x) => (
              <li key={x.name} className="flex items-center gap-1">
                <span className="flex-1">{x.name}</span>
                <span className="text-amber-200">{x.offer} cr</span>
                <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead} onClick={() => sell(trader, x.name, x.offer)}>Sell</Button>
              </li>
            )) : <li className="text-gray-400">They want nothing you carry.</li>)}
        </ul>
      </div>
    );
  };
  const hireSection = (o: Occupant, placeId: string) => {
    if (!world) return null;
    const attitude = attitudeOf(world, o, placeId, customer).score;
    const fee = hireFee(o.xp, attitude);
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid="hire">
        <p className="text-gray-300">
          For hire: {fee.toLocaleString()} credits to sign on (five days' wages), then {wageFor(o.xp)} credits a day. CR {o.cr}, AC {o.armorClass}, {o.hitPoints} hit points. (House rule: the books give no wages.)
        </p>
        <Button size="sm" disabled={partyFull || inCombat || dead || fee > (character.credits ?? 0)} onClick={() => hire(o, placeId)} data-testid="hire-button">
          Hire {partyFull ? `(${COMPANION_LIMIT} companions at most)` : fee > (character.credits ?? 0) ? "(not enough credits)" : ""}
        </Button>
      </div>
    );
  };

  // Cybernetic augmentation at a medic (house rule: the surgeon's check is d20 + 5). The book's
  // time, cost and DC: 8 hours (by size) at 100 credits an hour, a check against the rarity's DC;
  // a failed enhancement is a level of exhaustion, a failed replacement a part lost for as long as
  // the work took (shown, not enforced); removal takes half, a failure destroys the augmentation.
  const SURGEON_BONUS = 5;
  const sizeOfPatient = "medium";
  const partsTaken = (play.augments ?? []).flatMap((a) => a.parts);
  // `price`: bought from the surgeon at that price and fitted at once (the part is not in the pack yet)
  const installAugment = (name: string, price = 0) => {
    if (inCombat || dead || !world) return false;
    const refuse = (what: string) => { speed(what); return false; };
    const f = factsOfItem(name);
    const prosthesis = PROSTHESES[name.toLowerCase()];
    const parts = f?.parts ?? prosthesis ?? [];
    const rarity = f?.rarity ?? "Standard";
    if (!f && !prosthesis) return false;
    const counted = (play.augments ?? []).filter((a) => !a.prosthesis).length;
    if (!prosthesis && counted >= augmentationLimit(level)) return refuse(`Your body supports ${augmentationLimit(level)} augmentations (your proficiency bonus; prostheses are extra).`);
    if (!partsFree(partsTaken, parts)) return refuse("That part of the body already has a replacement.");
    const plan = augmentPlan(rarity, sizeOfPatient);
    if ((character.credits ?? 0) < plan.cost + price) return refuse(`The surgeon wants ${money(plan.cost + price)} (${plan.hours} hours at 100 credits${price ? `, and ${money(price)} for the part` : ""}).`);
    const roll = die(20);
    const total = roll + SURGEON_BONUS;
    const ok = total >= plan.dc;
    const spent = price ? { equipment: [...((character.equipment ?? []) as string[])], charges: play.charges ?? {} } : consume(name);
    const changes: Record<string, any> = { credits: (character.credits ?? 0) - plan.cost - price };
    // (a part bought and not fitted by a failed operation is yours to try again with)
    if (!ok && price) changes.equipment = [...spent.equipment, name];
    if (ok) {
      changes.equipment = spent.equipment;
      changes.playState = { ...play, charges: spent.charges, augments: [...(play.augments ?? []), { name, parts, ...(prosthesis ? { prosthesis: true } : {}) }], sides: f ? withSide(f) : play.sides };
    } else if (f?.augment === "enhancement") changes.exhaustionLevel = Math.min(6, (character.exhaustionLevel ?? 0) + 1);
    saveCharacter(changes);
    saveCampaign(pass(plan.hours * 60));
    toast[ok ? "success" : "error"](
      ok
        ? `${name} fitted (surgeon ${roll} + ${SURGEON_BONUS} = ${total} against DC ${plan.dc}; ${plan.hours} hours, ${money(plan.cost)}).${f?.effects.falls ? " A side effect lowers another ability score by 1." : ""}`
        : `The work on ${name} failed (${roll} + ${SURGEON_BONUS} = ${total} against DC ${plan.dc}); the time and ${money(plan.cost)} are spent.${f?.augment === "enhancement" ? " A level of exhaustion." : f?.augment === "replacement" ? ` You are without that part for ${plan.hours} hours (house rule: shown, not enforced).` : ""}`,
    );
    return true;
  };
  const removeAugment = (index: number) => {
    if (inCombat || dead) return;
    const a = (play.augments ?? [])[index];
    if (!a) return;
    const f = factsOfItem(a.name);
    const plan = augmentPlan(f?.rarity ?? "Standard", sizeOfPatient, true);
    if ((character.credits ?? 0) < plan.cost) return speed(`The surgeon wants ${money(plan.cost)}.`);
    const roll = die(20);
    const ok = roll + SURGEON_BONUS >= plan.dc;
    const next = (play.augments ?? []).filter((_, i) => i !== index);
    const { [a.name]: _gone, ...sides } = play.sides ?? {};
    saveCharacter({ credits: (character.credits ?? 0) - plan.cost, ...(ok ? { equipment: [...(character.equipment ?? []), a.name] } : {}), playState: { ...play, augments: next, sides } });
    saveCampaign(pass(plan.hours * 60));
    toast[ok ? "success" : "error"](`${a.name} removed (${roll} + ${SURGEON_BONUS} against DC ${plan.dc}): ${ok ? "salvaged" : "destroyed in the removal"}. ${plan.hours} hours, ${money(plan.cost)}.`);
  };
  // Passage off world, sold by a ticket agent at the port, or by a smuggler who asks no questions, or
  // slipped into the hold of a freighter (see "Passage off world" in shared logic; house rule)
  const bookPassage = async (offer: PassageOffer, how: "ticket" | "smuggler" | "stowaway") => {
    if (!world || !here || inCombat || dead) return;
    const law = lawAt(world, here.id);
    const fare = how === "ticket" ? offer.fare : how === "smuggler" ? Math.ceil(offer.fare * SMUGGLER_SHARE) : 0;
    if (fare > (character.credits ?? 0)) return void toast.error(`Passage to ${offer.name} costs ${fare} credits and you have ${character.credits ?? 0}.`);
    if (how !== "ticket" && law > 0) {
      const dc = passageCheckDC(how, law);
      const ok = how === "smuggler" ? await abilityCheck("Fooling the customs scan", dc, ["charisma"], skilled("deception")) : await abilityCheck("Slipping aboard unseen", dc, ["dexterity"], skilled("stealth"));
      if (cancelledCheck.current) return;
      if (!ok) {
        const fine = how === "stowaway" ? Math.min(character.credits ?? 0, stowawayFine(law)) : 0;
        if (fine) saveCharacter({ credits: (character.credits ?? 0) - fine });
        saveCampaign({ galaxyMap: reportCrime(world, here.id, "trespass", clockNow()), ...pass(10) });
        return void toast.error(how === "smuggler" ? "The customs scan flags the hold, and the smuggler is gone. Nothing was paid; the port is roused." : `Caught in the hold${fine ? `: fined ${fine} credits` : ""}. The port is roused.`);
      }
    }
    if (fare) {
      saveCharacter({ credits: (character.credits ?? 0) - fare });
      toast.info(`${how === "smuggler" ? "Passage paid under the table" : "Ticket bought"}: ${fare} credits (house rule: the books price no fares).`);
    }
    // (a ticket or a smuggler's passage is fed aboard; a stowaway lives on their own rations and the ship's water: see liveDays)
    const arrival = dayOf(useClock.getState().minutes + offer.minutes);
    if (arrival > supplies.day) liveDays(arrival, how === "stowaway" ? "ship" : "passenger");
    const changes: Record<string, any> = { currentLocation: offer.to, ...pass(offer.minutes) };
    setCameFrom(here.id);
    toast.info(`${Math.round(offer.minutes / 6) / 10} hours to ${offer.name}: it is ${clockText(useClock.getState().minutes)}.`);
    if (childrenOf(world, offer.to).length === 0) explore(offer.to, changes);
    else saveCampaign(changes);
  };
  // ---- The slave trade (2026-11-03; shared/logic slavePrice, slaveMarket; house rules): a black-market dealer where a syndicate rules deals in
  // the people held in the settlement's pens and cells. A captive's freedom bought: they go free, and are glad of it. A captive bought as a
  // servant: a companion who fights for no wage, still collared (free them later with a security kit or the dealer's word). One of the party's
  // own companions sold into the pens. Buying or selling a person is a heinous crime where any law holds (it is reported).
  const slavePanel = (dealer: Occupant) => {
    if (!world || !here || !character) return null;
    const settlement = settlementOf(world, here.id);
    const ruler = ancestor(world, here.id, "planet")?.faction ?? ancestor(world, here.id, "system")?.faction;
    if (!slaveMarket(ruler)) return null;
    const held = Object.values(world.areas).filter((a) => a.kind === "room" && settlementOf(world, a.id) === settlement).flatMap((a) => a.occupants.filter((o) => o.captive).map((o) => ({ o, areaId: a.id })));
    const sellable = party.filter((c) => c.kind !== "droid" && c.hp > 0);
    const law = lawAt(world, here.id);
    const crime = () => { if (law >= 1) void callTheLaw(here.id, "heinous"); };
    const buy = (o: Occupant, areaId: string, servant: boolean) => {
      const price = slavePrice(o.cr);
      if ((character.credits ?? 0) < price) return void toast.error(`${dealer.name} wants ${price} credits for ${o.name}.`);
      if (servant && partyFull) return void toast.error(`You can lead ${COMPANION_LIMIT} companions at most (house rule).`);
      const current = latestWorld() ?? world;
      const area = current.areas[areaId];
      if (!area) return;
      if (servant) {
        const companion = companionFrom({ ...o, captive: undefined }, "hireling", clockNow(), newId("c"), { how: "bought in the pens" }, mountsTable);
        saveCampaign({ galaxyMap: updateArea(current, areaId, { occupants: area.occupants.filter((x) => x.id !== o.id) }).world, factionInfluence: reputation(current, standing, o.id, CHANGE.robbed).standing });
        saveParty([...party, companion], { credits: (character.credits ?? 0) - price });
        toast.warning(`${o.name} is yours for ${price} credits, collar and all: a companion who fights for no wage (house rule). A heinous trade${law >= 1 ? ", and the law hears of it" : ""}.`);
      } else {
        saveCampaign({ galaxyMap: updateArea(current, areaId, { occupants: area.occupants.map((x) => (x.id === o.id ? { ...x, captive: undefined, role: "freed", disposition: "friendly" as const } : x)) }).world, factionInfluence: reputation(current, standing, o.id, CHANGE.freed).standing });
        saveCharacter({ credits: (character.credits ?? 0) - price });
        toast.success(`${price} credits buy ${o.name}'s freedom. The collar comes off.`);
        return;
      }
      crime();
    };
    const sell = (c: Companion) => {
      const price = Math.round(slavePrice(c.cr) / 2);
      saveParty(party.filter((x) => x.id !== c.id), { credits: (character.credits ?? 0) + price });
      toast.warning(`${dealer.name} pays ${price} credits and ${c.name} is led away to the pens. A heinous trade${law >= 1 ? ", and the law hears of it" : ""}.`);
      crime();
    };
    return (
      <div className="mt-2 space-y-1 text-xs" data-testid="slave-trade">
        <div className="font-semibold text-red-300">The pens (house rule: a syndicate's trade in people)</div>
        {held.length ? held.map(({ o, areaId }) => (
          <div key={o.id} className="flex flex-wrap items-center gap-1">
            <span>{o.name}{o.species ? `, ${o.species}` : ""} ({slavePrice(o.cr)} cr)</span>
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => buy(o, areaId, false)} data-testid={`slave-free-${o.id}`}>Buy their freedom</Button>
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => buy(o, areaId, true)} data-testid={`slave-buy-${o.id}`}>Buy as a servant</Button>
          </div>
        )) : <div className="text-gray-400">No one in the pens today.</div>}
        {sellable.map((c) => (
          <div key={c.id} className="flex items-center gap-1">
            <span>Sell {c.name} into the pens ({Math.round(slavePrice(c.cr) / 2)} cr)</span>
            <Button size="sm" variant="destructive" className="h-6 px-2" disabled={inCombat || dead} onClick={() => sell(c)} data-testid={`slave-sell-${c.id}`}>Sell</Button>
          </div>
        ))}
      </div>
    );
  };
  const passagePanel = (agent: Occupant) => {
    if (!world || !here) return null;
    const dealer = agent.role === "smuggler";
    const offers = passageOffers(world, berthOf(world, here.id), passageRate).slice(0, 6);
    if (!offers.length) return <p className="mt-1 text-xs text-gray-400">No lanes lead out of here that anyone sells passage on.</p>;
    const law = lawAt(world, here.id);
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid={`passage-${agent.id}`}>
        <p className="font-semibold text-gray-200">{dealer ? "Off world, no questions" : "Tickets off world"}</p>
        <p className="text-gray-400">
          {dealer
            ? `${Math.round(SMUGGLER_SHARE * 100)}% of the fare; ${law > 0 ? (playMode === "shooter" ? `fool the customs scan${skillGate("deception", "charisma", passageCheckDC("smuggler", law))} (a failure reports you), or slip into the hold for free by quick hands.` : `Deception DC ${passageCheckDC("smuggler", law)} to fool the customs scan (a failure reports you), or Stealth DC ${passageCheckDC("stowaway", law)} to ride in the hold for free.`) : "no customs here to fool."}`
            : "Berths on the liners, a half hour's wait to board. House rule: the books price no fares."}
        </p>
        {offers.map((offer) => {
          const fare = dealer ? Math.ceil(offer.fare * SMUGGLER_SHARE) : offer.fare;
          return (
            <div key={offer.to} className="flex flex-wrap items-center justify-between gap-1">
              <span>
                {offer.name} <span className="text-gray-400">({offer.system}, {rideText(offer.minutes)})</span>
              </span>
              <span className="flex gap-1">
                <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => bookPassage(offer, dealer ? "smuggler" : "ticket")} data-testid={`passage-buy-${offer.to}`}>
                  {fare} cr
                </Button>
                {dealer && (
                  <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => bookPassage(offer, "stowaway")}>
                    Stow away
                  </Button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  // What the surgeon sells today (the prostheses the place can afford, three to five augmentations by the wealth of the place); bought, the
  // part is carried, to be fitted now or later
  const buyOfSurgeon = (surgeon: Occupant, line: SurgeonLine, fit: boolean) => {
    if (inCombat || dead) return;
    if (line.price > (character.credits ?? 0)) return void toast.error(`${line.name} costs ${money(line.price)}.`);
    const sold = () => recordDeal(surgeon.id, (e) => ({ ...e, bought: { ...e.bought, [line.name]: (e.bought[line.name] ?? 0) + 1 } }));
    if (fit) return void (installAugment(line.name, line.price) && sold());
    sold();
    saveCharacter({ credits: character.credits - line.price, equipment: [...(character.equipment ?? []), line.name] });
    toast.success(`${line.name} bought for ${money(line.price)}; have it fitted here or later.`);
  };
  const augmentPanel = (surgeon: Occupant, placeId: string) => {
    const waiting = Array.from(new Set<string>((character.equipment ?? []).filter((n: string) => factsOfItem(n)?.type === "CyberneticAugmentation" || PROSTHESES[n.toLowerCase()])));
    const installed = play.augments ?? [];
    const sale = world ? surgeonStock(world, surgeon, placeId, today, enhancedRows, equipmentData as any, traderLedger(surgeon.id).bought) : [];
    if (!waiting.length && !installed.length && !sale.length) return null;
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid={`augment-${surgeon.id}`}>
        {sale.length > 0 && (
          <div className="space-y-0.5" data-testid="surgeon-stock">
            <p className="font-semibold text-gray-200">For sale</p>
            <ul className="max-h-40 space-y-0.5 overflow-y-auto">
              {sale.map((l) => {
                const plan = augmentPlan(l.rarity, sizeOfPatient);
                return (
                  <li key={l.name} className="flex flex-wrap items-center gap-1" data-testid="surgeon-line">
                    <span className="flex-1">{l.name} <span className="text-gray-400">{l.kind === "prosthesis" ? "prosthesis" : l.rarity}, surgery DC {plan.dc}</span></span>
                    <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || l.price > (character.credits ?? 0)} onClick={() => buyOfSurgeon(surgeon, l, false)} data-testid="surgeon-buy">Buy {l.price.toLocaleString("en-GB")} cr</Button>
                    <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || l.price + plan.cost > (character.credits ?? 0)} onClick={() => buyOfSurgeon(surgeon, l, true)} data-testid="surgeon-fit">and fit it (+{plan.cost.toLocaleString("en-GB")} cr)</Button>
                  </li>
                );
              })}
            </ul>
            <p className="text-gray-500">House rule: Wretched Hives has augmentations found, made or installed; here the surgeon sells them at their value, as many as the wealth of the place allows (never legendary or artifact).</p>
          </div>
        )}
        {(waiting.length > 0 || installed.length > 0) && <p className="font-semibold text-gray-200">Surgery</p>}
        <p className="text-gray-400">8 hours (a Medium patient) at 100 credits an hour, a check against the item's rarity (DC 10 to 30); the surgeon rolls d20 + {SURGEON_BONUS} (house rule). Your body supports {augmentationLimit(level)} augmentations; prostheses are extra.</p>
        {waiting.map((name) => {
          const f = factsOfItem(name);
          const plan = augmentPlan(f?.rarity ?? "Standard", sizeOfPatient);
          return (
            <div key={name} className="flex items-center justify-between gap-2">
              <span>{name} <span className="text-gray-400">DC {plan.dc}, {money(plan.cost)}</span></span>
              <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`install-${name}`} onClick={() => installAugment(name)}>Fit it</Button>
            </div>
          );
        })}
        {installed.map((a, i) => (
          <div key={`${a.name}-${i}`} className="flex items-center justify-between gap-2">
            <span>{a.name} <span className="text-gray-400">fitted</span></span>
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} data-testid={`remove-${a.name}`} onClick={() => removeAugment(i)}>Remove</Button>
          </div>
        ))}
      </div>
    );
  };
  // A technician fits a modification for a fee (an hour, no check, no kit: house rule); `price` is what a part just bought costs
  const fitAtShop = (trader: Occupant | null, item: string, mod: string, price = 0) => {
    if (inCombat || dead) return;
    const f = factsOfItem(mod);
    const base = factsOf(item);
    const kind = base ? modKindOf({ name: item, equipmentCategory: base.equipmentCategory, weaponClassification: (base as any).weaponClassification }) : undefined;
    if (!f?.modKind) return void toast.error("The facts of that modification are still loading.");
    const fit = fitOf(item);
    const problem = modFitProblem(f, kind, fit, factsOfItem);
    if (problem) return speed(problem);
    const fee = modFee(f.rarity);
    if ((character.credits ?? 0) < fee + price) return speed(`That comes to ${money(fee + price)}.`);
    if (price && trader) recordDeal(trader.id, (e) => ({ ...e, bought: { ...e.bought, [mod]: (e.bought[mod] ?? 0) + 1 } }));
    const spent = price ? { equipment: [...((character.equipment ?? []) as string[])], charges: play.charges ?? {} } : consume(mod);
    writeFit(item, { ...fit, mods: [...fit.mods, f.name] }, { credits: (character.credits ?? 0) - fee - price, equipment: spent.equipment, playState: { ...play, charges: spent.charges } });
    saveCampaign(pass(MOD_FIT_HOURS * 60));
    toast.success(`${f.name} fitted in ${item} by the technician (${money(fee + price)}, an hour, no check).${(play.attuned ?? []).includes(item) ? "" : " It works once the item is attuned."}`);
  };
  // What the party's items would take of a modification: those it fits (the kind, rarity and slots)
  const itemsFor = (mod: string, limit = 3): string[] => {
    const f = factsOfItem(mod);
    if (!f?.modKind) return [];
    return Array.from(new Set<string>((character.equipment ?? []) as string[])).filter((n) => {
      const base = factsOf(n);
      const kind = base ? modKindOf({ name: n, equipmentCategory: base.equipmentCategory, weaponClassification: (base as any).weaponClassification }) : undefined;
      return !!kind && !modFitProblem(f, kind, fitOf(n), factsOfItem);
    }).slice(0, limit);
  };
  const buyMod = (trader: Occupant, line: ModLine, fitTo?: string) => {
    if (inCombat || dead) return;
    if (line.price > (character.credits ?? 0)) return void toast.error(`${line.name} costs ${money(line.price)}.`);
    if (fitTo) return fitAtShop(trader, fitTo, line.name, line.price);
    recordDeal(trader.id, (e) => ({ ...e, bought: { ...e.bought, [line.name]: (e.bought[line.name] ?? 0) + 1 } }));
    saveCharacter({ credits: character.credits - line.price, equipment: [...(character.equipment ?? []), line.name] });
    toast.success(`${line.name} bought for ${money(line.price)}; fit it yourself with the right tools, or have a technician do it for a fee.`);
  };
  // A master artificer fits a chassis the party carries (house rule, "Master artificers"): no check and no kit, eight hours, twice the fee of a
  // modification of its rarity
  const artificerChassis = (trader: Occupant, item: string, chassisName: string) => {
    const c = factsOfItem(chassisName);
    const fit = fitOf(item);
    if (!c?.chassis || inCombat || dead) return;
    const fee = 2 * modFee(c.rarity);
    if ((character.credits ?? 0) < fee) return speed(`That comes to ${money(fee)}.`);
    const spent = consume(chassisName);
    recordDeal(trader.id, (e) => e);
    writeFit(item, { ...fit, rarity: c.rarity }, { credits: (character.credits ?? 0) - fee, equipment: spent.equipment, playState: { ...play, charges: spent.charges } });
    saveCampaign(pass(8 * 60));
    toast.success(`${trader.name} works ${chassisName} into ${item} (${money(fee)}, eight hours): a ${c.rarity.toLowerCase()} chassis now, ${MOD_BASE_SLOTS} slots${augmentSlots(c.rarity) ? ` and ${augmentSlots(c.rarity)} augment` : ""}.`);
  };
  const modsPanel = (trader: Occupant, placeId: string) => {
    if (!world) return null;
    const master = isArtificer(world, trader, placeId);
    const regard = regardOf(standing, trader.id);
    const lines: ArtificerLine[] = master ? artificerStock(world, trader, placeId, today, enhancedRows, regard, traderLedger(trader.id).bought) : modStock(world, trader, placeId, today, enhancedRows, traderLedger(trader.id).bought);
    const carriedMods = Array.from(new Set<string>((character.equipment ?? []) as string[])).filter((n) => !!factsOfItem(n)?.modKind);
    // (what an artificer can work into the party's items: a chassis carried, one step above the item's rarity, of its kind)
    const carried = Array.from(new Set<string>((character.equipment ?? []) as string[]));
    const chassisWork = master ? carried.flatMap((n) => {
      const c = factsOfItem(n);
      if (!c?.chassis) return [];
      return carried.filter((item) => {
        const base = factsOf(item);
        const kind = base ? modKindOf({ name: item, equipmentCategory: base.equipmentCategory, weaponClassification: (base as any).weaponClassification }) : undefined;
        return kind === c.chassis && rarityRank(c.rarity) === rarityRank(fitOf(item).rarity) + 1;
      }).slice(0, 2).map((item) => ({ chassis: n, item, fee: 2 * modFee(c.rarity), needs: (ARTIFICER_REGARD[c.rarity.toLowerCase()] ?? 0) > regard ? ARTIFICER_REGARD[c.rarity.toLowerCase()] : undefined }));
    }) : [];
    if (!lines.length) return null;
    return (
      <div className="space-y-0.5" data-testid="mod-shop">
        <p className="font-semibold text-gray-300">{master ? `Master artificer: ${trader.name}'s rare work` : trader.trade === "salvage" ? "Used modifications" : "Modifications for sale"}</p>
        {master && <p className="text-gray-400" data-testid="artificer-note">House rule: one city in four has a master artificer. Prototype work for anyone; advanced once {genderOf(trader) === "female" ? "she thinks" : genderOf(trader) === "male" ? "he thinks" : "they think"} of you as friendly (regard 40), legendary once devoted (80). You stand at {levelName(regardLevel(regard))} ({regard}): trade and jobs done for {genderOf(trader) === "female" ? "her" : genderOf(trader) === "male" ? "him" : "them"} raise it.</p>}
        <ul className="max-h-40 space-y-0.5 overflow-y-auto">
          {lines.map((l) => l.needs ? (
            <li key={l.name} className="flex flex-wrap items-center gap-1 text-gray-500" data-testid="mod-line-locked">
              <span className="flex-1">{l.name} <span className={RARITY_TONE[rarityRank(l.rarity)]}>{l.kind}, {l.rarity.toLowerCase()}</span></span>
              <span>when {levelName(regardLevel(l.needs))} to you</span>
            </li>
          ) : (
            <li key={l.name} className="flex flex-wrap items-center gap-1" data-testid="mod-line">
              <span className="flex-1">{l.name} <span className={master ? RARITY_TONE[rarityRank(l.rarity)] : "text-gray-400"}>{l.kind}, {l.rarity.toLowerCase()}</span></span>
              <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || l.price > (character.credits ?? 0)} onClick={() => buyMod(trader, l)} data-testid="mod-buy">Buy {l.price.toLocaleString("en-GB")} cr</Button>
              {itemsFor(l.name).map((item) => (
                <Button key={item} size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || l.price + modFee(l.rarity) > (character.credits ?? 0)} onClick={() => buyMod(trader, l, item)} data-testid="mod-buy-fit">and fit in {item} (+{modFee(l.rarity)} cr)</Button>
              ))}
            </li>
          ))}
        </ul>
        {chassisWork.map((w) => (
          <div key={`${w.chassis}-${w.item}`} className="flex items-center gap-1 pl-2" data-testid="artificer-chassis">
            <span className="flex-1 text-gray-300">{w.chassis} into {w.item}</span>
            {w.needs ? <span className="text-gray-500">when {levelName(regardLevel(w.needs))} to you</span> : <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || w.fee > (character.credits ?? 0)} onClick={() => artificerChassis(trader, w.item, w.chassis)} data-testid="artificer-chassis-fit">Work it in ({w.fee} cr, 8 hours)</Button>}
          </div>
        ))}
        {carriedMods.length > 0 && <p className="font-semibold text-gray-300">Have the technician fit what you carry</p>}
        {carriedMods.map((mod) => itemsFor(mod, 2).map((item) => (
          <div key={`${mod}-${item}`} className="flex items-center gap-1 pl-2" data-testid="mod-fit-line">
            <span className="flex-1 text-gray-300">{mod} in {item}</span>
            <Button size="sm" variant="outline" className="h-5 px-2" disabled={inCombat || dead || modFee(factsOfItem(mod)!.rarity) > (character.credits ?? 0)} onClick={() => fitAtShop(trader, item, mod)} data-testid="mod-fit">Fit ({modFee(factsOfItem(mod)!.rarity)} cr)</Button>
          </div>
        )))}
        <p className="text-gray-500">House rule: modifications are sold over the counter here (Wretched Hives has them found or made), at their value; the technician fits one in an hour for a hundred credits a rarity step, with no check and no kit. A modified item needs attunement.</p>
      </div>
    );
  };
  // What a friendly person here does for the party: sells (their stock, and what they would pay for the party's), fits ships, parts, scripts,
  // modifications, passage, hires, plays. Shown in the HUD's Trade tab
  const dealings = (o: Occupant, holderId: string) => (
    <>
      {contractPanel(o, holderId)}
      {jobsPanel(o, holderId)}
      {waresOf(o) && tradePanel(o, holderId)}
      {!waresOf(o) && shipServices(o, holderId)}
      {partsCounter(o, holderId)}
      {o.trade === "salvage" && droidPartsPanel(o, holderId)}
      {scriptPanel(o, holderId)}
      {o.role === "medic" && augmentPanel(o, holderId)}
      {((o.trade ? !!MOD_TRADES[o.trade] || !!WARES[o.trade]?.black : ["mechanic", "fence", "smuggler"].includes(o.role)) || (!!world && isArtificer(world, o, holderId))) && modsPanel(o, holderId)}
      {(o.role === "ticket agent" || (o.role === "smuggler" && o.disposition !== "hostile")) && passagePanel(o)}
      {(o.trade ? !!WARES[o.trade]?.black : ["fence", "smuggler"].includes(o.role)) && o.disposition !== "hostile" && slavePanel(o)}
      {canHire(o) && hireSection(o, here?.id ?? holderId)}
      {!isDroid(o) && o.species && o.role !== "guard" && o.role !== "freed" && gamblePanel(o.id, o.name, o.role === "gambler" ? 4 : 2)}
    </>
  );

  return {
    dealings,
  };
}
