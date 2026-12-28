// Trade: what a trader has for sale and at what price, and the slave trade's dealings.
import { standing } from "./footprint";
import { rarityRank } from "./enhancedItems";
import { gearRarity, systemCarries, tradeTop } from "./shopsAndMaterials";
import type { Sw5eEquipment } from "../data";
import { type Occupant, type World, createRandom, CRIME, lawAt, trailOf, ancestor } from "./worldModel";
import { hashOf } from "./roomLayout";
import { OPENING, LOCKED_AT_NIGHT } from "./districts";
import { hourOf, waresOf, contrabandFrom, isContraband } from "./travel";

// ---- The slave trade (2026-11-03; the user: "purchase/sale of slaves"; house rules, the books price no people). Where a crime syndicate rules
// (a Hutt cartel, Black Sun, pirates) a black-market dealer deals in people held in collars: a captive's freedom bought (they go free, and the
// people of the place think better of the party), or a captive bought as a servant (a companion who fights for no wage; a heinous crime where
// the law holds); a companion sold into the pens (heinous where there is law). The price is by how much the person can do.
export const slavePrice = (cr: number | string = 0) => {
  const frac = String(cr).match(/^(\d+)\/(\d+)$/);
  const n = typeof cr === "number" ? cr : frac ? Number(frac[1]) / Number(frac[2]) : Number(cr) || 0;
  return Math.round(300 + 200 * Math.max(0.25, n));
};
export const slaveMarket = (faction: string | undefined) => CRIME.test(faction ?? "");

// The party's dealings, as kept in the campaign
export interface Standing {
  // Renown with each faction, -10 to 10 (Wretched Hives: renown is earned by acting for a faction)
  renown: Record<string, number>;
  // Dealings with each trader, by occupant id
  dealings: Record<string, number>;
  // What each person feels for the party, -100 to 100, by occupant id (shared/logic/relations.ts); absent in campaigns made before
  regard?: Record<string, number>;
}
export interface Ledger {
  day: number;
  // Per trader: what the party bought and sold today, and whether a haggle was tried (and how it went)
  traders: Record<string, { bought: Record<string, number>; sold: Record<string, number>; haggle?: "won" | "lost" | "tried"; stolen?: Record<string, number> }>;
}
export const emptyLedger = (day: number): Ledger => ({ day, traders: {} });
export const ledgerFor = (ledger: Ledger | undefined | null, day: number): Ledger => (ledger && ledger.day === day ? ledger : emptyLedger(day));

// Who the party is, as a trader sees them
export interface Customer {
  species?: string;
  homeworld?: string;
  alignment?: string;
  standing: Standing;
  // Allied and hostile contacts and rivals in the settlement (from downtime): they move how its people take to the customer
  contacts?: { allied: number; hostile: number };
}

// Which way a faction leans, for how it takes to a character's alignment
const DARK_FACTIONS = /empire|sith|first order|remnant|black sun|hutt|separatist|trade federation/i;
const LIGHT_FACTIONS = /republic|rebel|resistance|jedi/i;

// The faction that holds the place a trader works in
export function factionAt(world: World, areaId: string): string | undefined {
  for (const area of [...trailOf(world, areaId)].reverse()) if (area.faction) return area.faction;
  return undefined;
}

// How a trader takes to the party, -4 to 4, and why
export function attitudeOf(world: World, trader: Occupant, placeId: string, customer: Customer): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  const add = (n: number, why: string) => {
    if (!n) return;
    score += n;
    reasons.push(`${why} (${n > 0 ? "+" : ""}${n})`);
  };
  const faction = factionAt(world, placeId);
  // The campaign's enemy starts with some bad blood; its people are not all its soldiers
  const renown = faction ? customer.standing.renown[faction] ?? (faction === world.antagonist ? -3 : 0) : 0;
  if (faction) add(Math.max(-2, Math.min(2, Math.trunc(renown / 3))), `${renown >= 0 ? "standing" : "bad blood"} with ${faction}`);
  const species = (customer.species ?? "").toLowerCase();
  if (species && (trader.species ?? "").toLowerCase() === species) add(1, `a fellow ${trader.species}`);
  const planet = ancestor(world, placeId, "planet");
  if (planet && species && (planet.tags.includes(`species:${customer.species}`) || (customer.homeworld && planet.name.toLowerCase() === customer.homeworld.toLowerCase()))) add(1, "one of the locals' own people");
  const light = /light/i.test(customer.alignment ?? "");
  const dark = /dark/i.test(customer.alignment ?? "");
  if (faction && (light || dark) && (DARK_FACTIONS.test(faction) || LIGHT_FACTIONS.test(faction))) add(DARK_FACTIONS.test(faction) === dark ? 1 : -1, `${faction} ${DARK_FACTIONS.test(faction) === dark ? "likes" : "distrusts"} your kind`);
  const black = waresOf(trader)?.black;
  if (black && /chaotic/i.test(customer.alignment ?? "")) add(1, "you look like you can keep quiet");
  if (black && /lawful/i.test(customer.alignment ?? "")) add(-1, "you look like trouble with the law");
  const dealt = customer.standing.dealings[trader.id] ?? 0;
  if (dealt >= 3) add(dealt >= 10 ? 2 : 1, dealt >= 10 ? "a regular" : "a familiar face");
  // What this person in particular feels for the party (shared/logic/relations.ts): a level for each 20 points of regard
  const personal = Math.max(-4, Math.min(4, Math.trunc((customer.standing.regard?.[trader.id] ?? 0) / 20)));
  if (personal) add(personal, personal > 0 ? "they like you" : "they have no love for you");
  if (customer.contacts?.allied) add(Math.min(2, customer.contacts.allied), "friends in town");
  if (customer.contacts?.hostile) add(-Math.min(2, customer.contacts.hostile), "enemies and rivals in town");
  return { score: Math.max(-4, Math.min(4, score)), reasons };
}
export const ATTITUDES = ["hostile", "cold", "wary", "cool", "neutral", "warm", "friendly", "generous", "devoted"];
export const attitudeName = (score: number) => ATTITUDES[score + 4];

// What a planet's people need more of, by equipment category
const DEMAND: Record<string, Record<string, number>> = {
  desert: { LifeSupport: 1.3, AlcoholicBeverage: 1.15, Storage: 1.1 },
  ice: { LifeSupport: 1.3, Clothing: 1.25 },
  volcanic: { LifeSupport: 1.35, Medical: 1.1 },
  jungle: { Medical: 1.25, LifeSupport: 1.1 },
  swamp: { Medical: 1.25, LifeSupport: 1.1 },
  ocean: { LifeSupport: 1.2 },
  barren: { LifeSupport: 1.25, AlcoholicBeverage: 1.1 },
  urban: { Communications: 0.85, DataRecordingAndStorage: 0.85, Clothing: 0.9 },
  forest: { Tool: 0.9 },
  temperate: {},
  "gas giant": { LifeSupport: 1.3 },
};
const REGION_PRICE: Record<string, number> = { "Deep Core": 1, Core: 0.92, Colonies: 0.95, "Inner Rim": 1, "Expansion Region": 1.05, "Mid Rim": 1.08, "Outer Rim": 1.15, "Wild Space": 1.3, "Unknown Regions": 1.35 };
const SETTLEMENT_PRICE: Record<string, number> = { city: 0.95, town: 1, station: 1.05, outpost: 1.1, village: 1.1 };
// The most a trader keeps in stock per item, by the kind of settlement
const SETTLEMENT_CAP: Record<string, number> = { city: Infinity, station: 10000, town: 4000, outpost: 1500, village: 1200 };

// Everything about where a trader works that moves prices, with the reasons shown to the player
export function marketAt(world: World, placeId: string) {
  const region = ancestor(world, placeId, "region");
  const planet = ancestor(world, placeId, "planet");
  const settlement = ancestor(world, placeId, "settlement");
  const regionFactor = REGION_PRICE[region?.type ?? region?.name ?? ""] ?? 1.1;
  const settlementFactor = settlement ? SETTLEMENT_PRICE[settlement.type] ?? 1.1 : 1.2;
  const demand = DEMAND[planet?.type ?? ""] ?? {};
  const notes: string[] = [];
  if (regionFactor !== 1) notes.push(`${region?.name ?? "this region"} ${regionFactor > 1 ? "+" : ""}${Math.round((regionFactor - 1) * 100)}%`);
  if (settlementFactor !== 1) notes.push(`${settlement?.type ?? "the wilds"} ${settlementFactor > 1 ? "+" : ""}${Math.round((settlementFactor - 1) * 100)}%`);
  const wanted = Object.entries(demand).filter(([, f]) => f > 1).map(([c]) => c.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase());
  const cheap = Object.entries(demand).filter(([, f]) => f < 1).map(([c]) => c.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase());
  if (wanted.length) notes.push(`${planet?.type} world: ${wanted.join(", ")} in demand`);
  if (cheap.length) notes.push(`${cheap.join(", ")} plentiful`);
  return { law: lawAt(world, placeId), planet, settlement, regionFactor, settlementFactor, demand, cap: settlement ? SETTLEMENT_CAP[settlement.type] ?? 2000 : 800, notes };
}

export interface TradeLine {
  name: string;
  category: string;
  cost: number;
  quantity: number;
  price: number;
  contraband: boolean;
  description?: string;
  rarity?: string;
}

// What a trader has for sale today, at today's prices for this customer
export function stockOf(world: World, trader: Occupant, placeId: string, equipment: Sw5eEquipment[], day: number, customer: Customer, ledger?: Ledger): TradeLine[] {
  const wares = waresOf(trader);
  if (!wares) return [];
  const market = marketAt(world, placeId);
  const r = createRandom(hashOf(trader.id) + day * 7919);
  const categories = market.law === 0 && !wares.black && trader.role === "merchant" ? [...wares.categories, "Spice", "Explosive"] : wares.categories;
  // (2026-11-02, the user: vendors "offer too many items, these should be limited (as relevant to their solar system)": what the system
  // carries at all, nothing rarer than the place deals in, and 2 to 4 lines a stall, 4 to 7 a shop or counter)
  const top = tradeTop(world, placeId, !!wares.black);
  const pool = equipment.filter((e) => categories.includes(e.equipmentCategory) && e.cost > 0 && e.cost <= market.cap && (wares.black ? contrabandFrom(e) <= 3 : !isContraband(e, market.law)) && rarityRank(gearRarity(e)) <= top && systemCarries(world, placeId, e));
  const [few, many] = trader.stall ? [2, 4] : [4, 7];
  const picked = r.shuffle(pool).slice(0, r.int(Math.min(wares.lines[0], few), Math.min(wares.lines[1], many)));
  const today = ledgerFor(ledger, day).traders[trader.id];
  // What the party sold here today is for sale again
  const resold = Object.entries(today?.sold ?? {}).map(([name]) => equipment.find((e) => e.name === name)).filter((e): e is Sw5eEquipment => !!e && !picked.includes(e));
  return [...picked, ...resold]
    .map((item) => {
      const quantity = (picked.includes(item) ? r.int(wares.each[0], wares.each[1]) : 0) + (today?.sold?.[item.name] ?? 0) - (today?.bought?.[item.name] ?? 0) - (today?.stolen?.[item.name] ?? 0);
      return { item, quantity };
    })
    .filter(({ quantity }) => quantity > 0)
    .map(({ item, quantity }) => ({
      name: item.name,
      category: item.equipmentCategory,
      cost: item.cost,
      quantity,
      price: priceOf(world, trader, placeId, item, day, customer, ledger, quantity),
      contraband: isContraband(item, market.law),
      rarity: gearRarity(item),
      description: (item as any).description,
    }))
    .sort((a, b) => a.category.localeCompare(b.category) || a.price - b.price);
}

// Shared by buying and selling: where, when, and what the item is
function marketFactor(world: World, placeId: string, item: Sw5eEquipment, day: number): number {
  const market = marketAt(world, placeId);
  const text = String((item as any).description ?? "");
  const local = market.planet && text.includes(market.planet.name) ? 0.6 : 1;
  const drift = 0.9 + (hashOf(`${item.name}:${day}:${market.settlement?.id ?? placeId}`) % 21) / 100;
  return market.regionFactor * market.settlementFactor * (market.demand[item.equipmentCategory] ?? 1) * local * drift;
}

// What a trader asks for one more of an item
export function priceOf(world: World, trader: Occupant, placeId: string, item: Sw5eEquipment, day: number, customer: Customer, ledger?: Ledger, inStock = 2): number {
  const law = lawAt(world, placeId);
  const today = ledgerFor(ledger, day).traders[trader.id];
  const attitude = attitudeOf(world, trader, placeId, customer).score;
  const risk = waresOf(trader)?.black && isContraband(item, law) ? 1 + 0.6 * law : 1;
  const pressure = 1 + 0.05 * (today?.bought?.[item.name] ?? 0);
  const scarce = inStock <= 1 ? 1.15 : 1;
  const haggle = today?.haggle === "won" ? 0.9 : today?.haggle === "lost" ? 1.05 : 1;
  return Math.max(1, Math.round(item.cost * marketFactor(world, placeId, item, day) * risk * pressure * scarce * haggle * (1 - 0.05 * attitude)));
}

// What a trader offers for one of an item the party carries; 0 if they will not buy it
export function offerFor(world: World, trader: Occupant, placeId: string, item: Sw5eEquipment, day: number, customer: Customer, ledger?: Ledger): number {
  const wares = waresOf(trader);
  if (!wares || item.cost <= 0) return 0;
  const law = lawAt(world, placeId);
  const contraband = isContraband(item, law);
  if (!wares.black && (contraband || !wares.categories.includes(item.equipmentCategory))) return 0;
  const today = ledgerFor(ledger, day).traders[trader.id];
  const attitude = attitudeOf(world, trader, placeId, customer).score;
  const share = wares.black ? (contrabandFrom(item) <= 3 ? 0.8 : 0.3) : 0.5;
  const glut = Math.max(0.2, 1 - 0.1 * (today?.sold?.[item.name] ?? 0));
  const haggle = today?.haggle === "won" ? 1.1 : today?.haggle === "lost" ? 0.95 : 1;
  return Math.max(1, Math.round(item.cost * share * marketFactor(world, placeId, item, day) * glut * haggle * (1 + 0.05 * attitude)));
}

// The DC to haggle with a trader (house rule): 12, +2 for the black market, -1 for each step of goodwill
export const haggleDC = (trader: Occupant, attitude: number) => 12 + (waresOf(trader)?.black ? 2 : 0) - attitude;

// Renown changes, as kept in the campaign's standing (Wretched Hives: acting for a faction earns
// renown; acting against it costs it)
export function addRenown(standing: Standing, faction: string | undefined, amount: number): Standing {
  if (!faction || !amount) return standing;
  const now = standing.renown[faction] ?? 0;
  return { ...standing, renown: { ...standing.renown, [faction]: Math.max(-10, Math.min(10, now + amount)) } };
}
export const emptyStanding = (): Standing => ({ renown: {}, dealings: {} });
export function openingHours(world: World, trader: Occupant, placeId: string): [number, number] {
  const building = ancestor(world, placeId, "building");
  // The black market keeps the night
  if (waresOf(trader)?.black) return [18, 28];
  return OPENING[building?.type ?? ""] ?? [8, 20];
}
export function isOpen(world: World, trader: Occupant, placeId: string, minutes: number): boolean {
  const [from, to] = openingHours(world, trader, placeId);
  const h = hourOf(minutes);
  return to - from >= 24 || (h >= from && h < to) || (to > 24 && h < to - 24);
}
export const openAt = (type: string, minutes: number) => {
  const [from, to] = OPENING[type] ?? [8, 20];
  const h = hourOf(minutes);
  return to - from >= 24 || (h >= from && h < to) || (to > 24 && h < to - 24);
};
export function afterHoursLock(world: World, buildingId: string, minutes: number): number | undefined {
  const b = world.areas[buildingId];
  if (!b || b.kind !== "building" || !LOCKED_AT_NIGHT.includes(b.type) || openAt(b.type, minutes)) return undefined;
  return 12 + 3 * Math.min(2, lawAt(world, buildingId));
}
export const hoursOfBuilding = (type: string): [number, number] | undefined => (LOCKED_AT_NIGHT.includes(type) ? OPENING[type] ?? [8, 20] : undefined);
// How far a stall of a market is packed up: 0 with its wares out, 1 packed away. The stallholder packs up in the
// forty minutes before closing, and sets out again in the forty after opening.
export function packedness(buildingType: string, minutes: number): number {
  const [from, to] = OPENING[buildingType] ?? [8, 20];
  if (to - from >= 24) return 0;
  const h = hourOf(minutes) + (to > 24 && hourOf(minutes) < to - 24 ? 24 : 0);
  if (h < from || h >= to) return 1;
  const ramp = 40 / 60;
  if (h < from + ramp) return 1 - (h - from) / ramp;
  if (h > to - ramp) return (h - (to - ramp)) / ramp;
  return 0;
}

// ---------------------------------------------------------------------------------------------
// Scripted exchanges (2026-10-18; a few, to be filled out later). Someone whose work is a way to get something
// done has a few things they will do for the party: each is a check (or a fee), a result in words, and
// at most one effect on the world. The effects are all house rules, and the card says so.
// ---------------------------------------------------------------------------------------------

export interface RoleScript {
  id: string;
  label: string;
  // What the party says or does
  text: string;
  abilities: string[];
  skill?: string;
  dc: number;
  // Credits paid whatever the result
  cost?: number;
  // Minutes it takes
  minutes: number;
  win: string;
  lose: string;
  // What a success does: a slip for the audience chamber for the day, renown with the faction that holds the place,
  // or a report of the party's cargo cleared
  effect?: "audience" | "renown" | "cleared";
  // Needs: a slip for the audience, or renown of at least this much with the faction
  needs?: "audience";
}
export const SCRIPTS: Record<string, RoleScript[]> = {
  "customs officer": [
    { id: "declare", label: "Declare your cargo", text: "You lay your manifest on the counter and answer the questions.", abilities: ["charisma"], skill: "persuasion", dc: 10, minutes: 10, win: "The officer stamps the manifest and waves you through.", lose: "The officer sends you to the back of the queue; the inspection takes an hour.", effect: "cleared" },
    { id: "smooth", label: "Smooth the inspection (50 cr)", text: "A chip slides across the counter with the manifest.", abilities: ["charisma"], skill: "deception", dc: 13, cost: 50, minutes: 5, win: "The officer pockets the chip and finds nothing to look at.", lose: "The officer pockets the chip and looks at everything.", effect: "cleared" },
  ],
  chamberlain: [
    { id: "petition", label: "Enter a petition", text: "You give your name and your business to the chamberlain.", abilities: ["charisma"], skill: "persuasion", dc: 12, minutes: 30, win: "You are given a slip for the audience chamber: good for today.", lose: "You are put on the list for another day, and told to wait.", effect: "audience" },
  ],
  dignitary: [
    { id: "audience", label: "Present your petition", text: "You are called before the dignitary, and say what you have come for.", abilities: ["charisma"], skill: "persuasion", dc: 14, minutes: 20, win: "The dignitary hears you out, and the court is told that you are to be helped.", lose: "The dignitary has heard it all before, and the guards show you out.", effect: "renown", needs: "audience" },
  ],
  "ticket agent": [],
};
export const scriptsFor = (role: string): RoleScript[] => SCRIPTS[role] ?? [];
