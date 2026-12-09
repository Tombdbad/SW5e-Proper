// Droid dealers, surgeons' and technicians' shops, the rarity of the goods, master artificers, and gathering and materials (moved out of index.ts on 2026-12-09, the user's
// go-ahead to split the giant files a piece at a time). The code is as it was. index.ts re-exports this file, so everything that imports these names from "@shared/logic" is
// unchanged; this file imports index.ts for the world, the wares and the market, and enhancedItems.ts for the slots and prostheses, as dogfight.ts and racing.ts do.
import { BUILDINGS, ROLE_WARES, WARES, ancestor, childrenOf, createRandom, findSpot, hashOf, kitAlias, marketAt, settlementOf, type Area, type LootCache, type Occupant, type Random, type RoomLayout, type World } from "./index";
import { MOD_BASE_SLOTS, PROSTHESES, augmentSlots, rarityRank } from "./enhancedItems";
import { enhancedValue } from "./downtime";
import type { Sw5eEquipment } from "../data";
import gearData from "../data/sw5e/gear.json";

// ---------------------------------------------------------------------------------------------
// Droid dealers (house rules; the books give no droid prices). A droid dealer's showroom and repair
// bay sell the droid stat blocks of the rules data (`monsters.json`, type droid) at 6 credits an
// experience point (150 at least): an astromech (CR 1/2) 600, a protocol droid a few hundred, a
// medical unit more. Droids built for war (security, battle, assassin, tactical, probe) are only
// sold where the law allows, or at 1.6 times by the black market, and nothing dearer than the
// settlement can carry is on the floor. The dealer buys the party's droids back at 40% of the
// price, less for the hurt; mends one at a credit rate by its challenge (5 + 5 per CR a hit point);
// and fits the customizations the party carries for the fee of a surgeon (see augmentPlan), with no
// check and no kit. The motor upgrade is the party's own (see DROID_MOTOR_COST).
// ---------------------------------------------------------------------------------------------

export interface DroidStat {
  id: string;
  name: string;
  experiencePoints: number;
  challengeRating?: string | number;
  hitPoints?: number;
  size?: string;
}
export interface DroidLine {
  id: string;
  name: string;
  xp: number;
  cr: string;
  price: number;
  combat: boolean;
  quantity: number;
}
export const COMBAT_DROIDS = /security|battle|destroyer|assassin|enforcer|tactical|probe|tracker|seeker|interrog|sabotage|hailfire|vulture|spider|persuader|bomber|remote|weaponized|blastromech|behemoth|DSD1|^B[12] series|^BX series|^HK|^IG|^IT-O|^T-Series|^Z-58|^KX/i;
// Droid prices (2026-10-21): the Expanded Content's Droids table where it names the droid (an R2 astromech 2,800 cr, a 3PO protocol
// droid 5,500 ...); for the others, a curve through that table by experience points (house rule: price = a x XP^b, fitted in the log
// of both), at least 150 credits
const DROID_TABLE = ((gearData as { droids?: { designation: string; cost: number }[] }).droids ?? []).filter((d) => d.cost > 0);
const tableDroid = (name: string) => DROID_TABLE.find((d) => {
  const key = d.designation.split(/\s+/)[0].toLowerCase();
  return new RegExp(`(^|[\\s,(-])${key.replace(/[-]/g, "\\-")}(\\b|[\\s,-])`, "i").test(name) || name.toLowerCase().startsWith(key);
});
let DROID_CURVE: { a: number; b: number } | null = null;
export function droidCurve(points: { xp: number; cost: number }[]): { a: number; b: number } {
  const pts = points.filter((p) => p.xp > 0 && p.cost > 0).map((p) => [Math.log(p.xp), Math.log(p.cost)]);
  if (pts.length < 2) return { a: 6, b: 1 };
  const mx = pts.reduce((n, p) => n + p[0], 0) / pts.length;
  const my = pts.reduce((n, p) => n + p[1], 0) / pts.length;
  const b = pts.reduce((n, p) => n + (p[0] - mx) * (p[1] - my), 0) / Math.max(1e-9, pts.reduce((n, p) => n + (p[0] - mx) ** 2, 0));
  return { a: Math.exp(my - b * mx), b };
}
// The curve is fitted once, from the droids of the table that have a stat block (the caller gives the stat blocks)
export function fitDroidPrices(droids: { name: string; experiencePoints: number }[]) {
  const pts = droids.map((d) => ({ xp: d.experiencePoints, cost: tableDroid(d.name)?.cost ?? 0 })).filter((p) => p.cost > 0);
  DROID_CURVE = droidCurve(pts);
}
export const droidPrice = (xp: number, name = "") => {
  const listed = name ? tableDroid(name) : undefined;
  if (listed) return listed.cost;
  const c = DROID_CURVE ?? { a: 6, b: 1 };
  return Math.max(150, Math.round((c.a * Math.pow(Math.max(1, xp), c.b)) / 10) * 10);
};
export const droidListed = (name: string) => !!tableDroid(name);
export const crNumber = (cr: string | number | undefined): number => {
  if (typeof cr === "number") return cr;
  if (!cr) return 0;
  if (cr.includes("/")) {
    const [a, b] = cr.split("/").map(Number);
    return b ? a / b : 0;
  }
  return Number(cr) || 0;
};

// What a dealer has on the floor today: a few droids by a seeded draw, none that the law forbids, none dearer than the settlement carries
export function droidStock(world: World, trader: Occupant, placeId: string, day: number, droids: DroidStat[], bought: Record<string, number> = {}): DroidLine[] {
  const market = marketAt(world, placeId);
  const black = !!WARES[trader.trade ?? ""]?.black;
  const r = createRandom(hashOf(trader.id) + day * 104729);
  const legal = (d: DroidStat) => !COMBAT_DROIDS.test(d.name) || market.law <= 1 || black;
  if (!DROID_CURVE) fitDroidPrices(droids);
  const pool = droids.filter((d) => d.experiencePoints > 0 && legal(d) && droidPrice(d.experiencePoints, d.name) <= market.cap);
  const picked = r.shuffle(pool).slice(0, r.int(WARES.droids.lines[0], WARES.droids.lines[1]));
  return picked
    .filter((d) => !(bought[`droid:${d.id}`] > 0))
    .map((d) => ({ id: d.id, name: d.name, xp: d.experiencePoints, cr: String(d.challengeRating ?? "0"), price: Math.round(droidPrice(d.experiencePoints, d.name) * (black ? 1.6 : 1) * (0.92 + (hashOf(`${d.id}:${day}`) % 17) / 100)), combat: COMBAT_DROIDS.test(d.name), quantity: 1 }))
    .sort((a, b) => a.price - b.price);
}

// What the dealer pays for one of the party's droids, by what it would sell for and how hurt it is
export const droidOffer = (xp: number, hp: number, maxHp: number, name = "") => Math.round(droidPrice(xp, name) * 0.4 * Math.max(0.25, hp / Math.max(1, maxHp)));

// The droid customizations a droid dealer sells (2026-10-21; house rule: Wretched Hives has them found, made or installed, the user wants
// them on sale): six to nine a day of the Droid Customization items, up to a rarity that rises with the wealth of the place (standard and
// premium in a town, prototype in a city, advanced too in a city of the Core worlds), at their value (Wretched Hives' random value of the
// rarity); a scrapyard's dealer has salvaged ones, standard and premium only, at 60%
export interface DroidPartLine {
  name: string;
  rarity: string;
  price: number;
  quantity: number;
}
export function droidPartsStock(world: World, trader: Occupant, placeId: string, day: number, rows: { id?: string; name: string; type: string; searchableRarity: string }[], bought: Record<string, number> = {}): DroidPartLine[] {
  const salvage = trader.trade === "salvage";
  if (trader.trade !== "droids" && !salvage) return [];
  const market = marketAt(world, placeId);
  const top = salvage ? 1 : tradeTop(world, placeId);
  const r = createRandom(hashOf(`${trader.id}|parts`) + day * 31337);
  const pool = rows.filter((x) => x.type === "DroidCustomization" && rarityRank(x.searchableRarity) <= top);
  return r.shuffle(pool).slice(0, salvage ? r.int(2, 4) : r.int(4, 7))
    .filter((x) => !(bought[x.name] > 0))
    .map((x) => ({ name: x.name, rarity: x.searchableRarity, price: Math.max(10, Math.round(enhancedValue(x) * market.regionFactor * market.settlementFactor * (salvage ? 0.6 : 1))), quantity: 1 }))
    .sort((a, b) => a.price - b.price);
}

// What stands on a droid dealer's plinths today: the droids of the day's stock, one to a plinth, in the order of the plinths
export function droidDisplay(world: World, roomId: string, day: number, droids: DroidStat[], bought: Record<string, number> = {}): { plinth: string; line: DroidLine }[] {
  const room = world.areas[roomId];
  const trader = room?.occupants.find((o) => o.trade === "droids");
  if (!room?.layout || !trader) return [];
  const plinths = room.layout.assets.filter((a) => a.kind === "furniture" && /droid plinth/i.test(a.name)).sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = droidStock(world, trader, roomId, day, droids, bought);
  return plinths.slice(0, lines.length).map((p, i) => ({ plinth: p.id, line: lines[i] }));
}
// ---------------------------------------------------------------------------------------------
// Surgeons' and technicians' shops (2026-10-21; house rules: Wretched Hives has cybernetic augmentations and modifications found, made or
// installed, the user wants them on sale). How good the stock is follows the wealth of the place (`tradeTop`, since 2026-11-02): standard in
// a village or outpost, premium in a town, a station or a city, prototype in a city of the Core worlds (advanced and better only from a
// master artificer or a mission). Prices are the item's value (Wretched Hives' random value of its rarity, half for a modification) moved by the region and the
// settlement like any other price. A surgeon (a medic) lists every prosthesis the place can afford and three to five augmentations a day;
// an armsmith, a tech shop, an outfitter or a mechanic sells the modifications of what they trade in (five to eight a day), a scrapyard
// used ones at 60%, the black market any at 1.6 times and a rarity more.
// ---------------------------------------------------------------------------------------------
export interface EnhancedRow { id?: string; name: string; type: string; searchableRarity: string; subtype?: string }
export function shopTier(world: World, placeId: string): number {
  const market = marketAt(world, placeId);
  const region = ancestor(world, placeId, "region");
  const rich = ["Deep Core", "Core", "Colonies", "Inner Rim"].includes(region?.type ?? region?.name ?? "");
  const settlement = market.settlement?.type ?? "outpost";
  return settlement === "city" ? (rich ? 3 : 2) : settlement === "station" ? 2 : settlement === "town" ? 1 : 0;
}
// ---- Rarity of the goods (2026-11-02; the user: "we also need a rarity applied to items, weapons, armour, etc. (the most rare items should
// be available through mission rewards, and NPCs who can apply rare upgrades (etc.) should be few and far between, and unlocked through high
// reputation with these characters"). Enhanced items carry the books' rarity (`searchableRarity`). HOUSE RULE for plain gear, which the books
// give none (the user's choice): Standard under 1,000 credits, Premium from 1,000, Prototype from 3,000; a lightweapon one step rarer.
export const RARITY_NAMES = ["Standard", "Premium", "Prototype", "Advanced", "Legendary", "Artifact"];
export function gearRarity(item: { cost?: number; weaponClassification?: string; searchableRarity?: string }): string {
  if (item.searchableRarity) return item.searchableRarity;
  const cost = item.cost ?? 0;
  const step = cost >= 3000 ? 2 : cost >= 1000 ? 1 : 0;
  return RARITY_NAMES[Math.min(2, step + (/lightweapon/i.test(item.weaponClassification ?? "") ? 1 : 0))];
}
// The rarest an ordinary trader, technician or surgeon deals in (HOUSE RULE, the user's choice): Premium in a city, station or town,
// Prototype in a city of the Core worlds, Standard elsewhere; the black market one step more (Prototype at most). Advanced and better come
// from missions (see contracts.ts `rewardRarity`) and the few master artificers (`artificerIn`).
export function tradeTop(world: World, placeId: string, black = false): number {
  const tier = shopTier(world, placeId);
  return Math.min(2, (tier >= 3 ? 2 : tier >= 1 ? 1 : 0) + (black ? 1 : 0));
}
// What a star system's traders can get at all (HOUSE RULE; the user: stock "limited (as relevant to their solar system)"): each system has its
// own share of the plain goods, the same every visit (a hash of the system and the item): 55%, a quarter more of what its world needs
// (DEMAND), more in the Core worlds and less out on the Rim, a tenth less for each step of rarity; goods named for its own world always.
const RICH_REGIONS = ["Deep Core", "Core", "Colonies", "Inner Rim"];
const FAR_REGIONS = ["Outer Rim", "Wild Space", "Unknown Regions"];
export function systemCarries(world: World, placeId: string, item: Sw5eEquipment): boolean {
  const system = ancestor(world, placeId, "system");
  if (!system) return true;
  const market = marketAt(world, placeId);
  if (market.planet && String((item as any).description ?? "").includes(market.planet.name)) return true;
  const region = ancestor(world, placeId, "region");
  const where = region?.type ?? region?.name ?? "";
  const share = 0.55 + ((market.demand[item.equipmentCategory] ?? 1) > 1 ? 0.25 : 0) + (RICH_REGIONS.includes(where) ? 0.15 : FAR_REGIONS.includes(where) ? -0.15 : 0) - 0.1 * rarityRank(gearRarity(item));
  return hashOf(`${system.id}|${item.name}`) % 100 < share * 100;
}
// ---- Master artificers (2026-11-02; the user: "NPCs who can apply rare upgrades (etc.) should be few and far between, and unlocked through
// high reputation with these characters"). HOUSE RULE (the user's choice): about one city in four has one, the first technician of its
// workshop (else its tech shop, armsmith, droid dealer, shipyard, outfitter; nothing is stored: the same person every visit). They sell
// and fit the modifications and chassis above what shops carry: the prototype ones to anyone, the advanced once they are friendly to the
// party (regard 40), the legendary once devoted (80); never artifacts. Their work is dearer by a quarter.
const ARTIFICER_SHOPS = ["workshop", "tech shop", "armsmith", "droid dealer", "shipyard", "outfitter"];
const ARTISAN = /mechanic|merchant|engineer|technician|dealer|smith|outfitter/i;
export const ARTIFICER_REGARD: Record<string, number> = { prototype: 0, advanced: 40, legendary: 80 };
export function artificerIn(world: World, settlementId: string): string | undefined {
  const settlement = world.areas[settlementId];
  if (settlement?.kind !== "settlement" || settlement.type !== "city" || hashOf(`${settlementId}|artificer`) % 4) return undefined;
  const buildings = childrenOf(world, settlementId).filter((b) => b.kind === "building");
  for (const type of ARTIFICER_SHOPS) {
    for (const building of buildings.filter((b) => b.type === type).sort((a, b) => a.id.localeCompare(b.id))) {
      for (const room of childrenOf(world, building.id)) {
        const o = room.occupants.filter((x) => x.disposition !== "hostile" && !x.captive && !x.contract && ARTISAN.test(x.role)).sort((a, b) => a.id.localeCompare(b.id))[0];
        if (o) return o.id;
      }
    }
  }
  return undefined;
}
export const isArtificer = (world: World, o: Pick<Occupant, "id">, placeId: string) => artificerIn(world, settlementOf(world, placeId)) === o.id;
export interface ArtificerLine extends ModLine { chassis?: boolean; needs?: number }
export function artificerStock(world: World, trader: Occupant, placeId: string, day: number, rows: EnhancedRow[], regard: number, bought: Record<string, number> = {}): ArtificerLine[] {
  if (!isArtificer(world, trader, placeId)) return [];
  const market = marketAt(world, placeId);
  const r = createRandom(hashOf(`${trader.id}|artifice`) + day * 7177);
  const factor = market.regionFactor * market.settlementFactor * 1.25;
  const of = (rarity: string, mods: number, chassis: number) => [
    ...r.shuffle(rows.filter((x) => x.type === "ItemModification" && x.searchableRarity.toLowerCase() === rarity)).slice(0, mods),
    ...r.shuffle(rows.filter((x) => / Chassis \(/.test(x.name) && x.searchableRarity.toLowerCase() === rarity)).slice(0, chassis),
  ];
  return [...of("prototype", 2, 1), ...of("advanced", 2, 1), ...of("legendary", 1, 1)]
    .filter((x) => !(bought[x.name] > 0))
    .map((x): ArtificerLine => {
      const needs = ARTIFICER_REGARD[x.searchableRarity.toLowerCase()] ?? 100;
      const chassis = / Chassis \(/.test(x.name);
      return { name: x.name, rarity: x.searchableRarity, kind: chassis ? "chassis" : String(x.subtype ?? "").toLowerCase(), price: Math.max(10, Math.round(enhancedValue(x) * factor)), ...(chassis ? { chassis } : {}), ...(regard < needs ? { needs } : {}) };
    });
}
export interface SurgeonLine { name: string; kind: "augment" | "prosthesis"; rarity: string; price: number; parts: string[] }
export function surgeonStock(world: World, trader: Occupant, placeId: string, day: number, rows: EnhancedRow[], equipment: { name: string; equipmentCategory: string; cost: number }[], bought: Record<string, number> = {}): SurgeonLine[] {
  if (trader.role !== "medic" || trader.disposition === "hostile") return [];
  const market = marketAt(world, placeId);
  const top = tradeTop(world, placeId);
  const r = createRandom(hashOf(`${trader.id}|surgery`) + day * 15485863);
  const factor = market.regionFactor * market.settlementFactor;
  const augments = r.shuffle(rows.filter((x) => x.type === "CyberneticAugmentation" && rarityRank(x.searchableRarity) <= top)).slice(0, r.int(3, 5))
    .map((x): SurgeonLine => ({ name: x.name, kind: "augment", rarity: x.searchableRarity, price: Math.max(10, Math.round(enhancedValue(x) * factor)), parts: [] }));
  const prostheses = equipment
    .filter((e) => e.equipmentCategory === "Medical" && PROSTHESES[e.name.toLowerCase()] && e.cost > 0 && e.cost <= market.cap)
    .map((e): SurgeonLine => ({ name: e.name, kind: "prosthesis", rarity: "Standard", price: Math.max(1, Math.round(e.cost * factor)), parts: PROSTHESES[e.name.toLowerCase()] }));
  return [...prostheses, ...augments].filter((l) => !(bought[l.name] > 0)).sort((a, b) => Number(a.kind === "augment") - Number(b.kind === "augment") || a.price - b.price);
}
// What kinds of modification each trade sells (an item's `subtype`)
export const MOD_TRADES: Record<string, string[]> = {
  arms: ["blaster", "vibroweapon", "armor"],
  tech: ["wristpad", "focus generator", "augment"],
  outfit: ["clothing", "armor"],
  salvage: ["blaster", "vibroweapon", "armor", "clothing", "wristpad"],
};
export interface ModLine { name: string; rarity: string; kind: string; price: number }
export function modStock(world: World, trader: Occupant, placeId: string, day: number, rows: EnhancedRow[], bought: Record<string, number> = {}): ModLine[] {
  if (trader.disposition === "hostile") return [];
  const trade = trader.trade ?? ROLE_WARES[trader.role] ?? "";
  const black = !!WARES[trade]?.black;
  const kinds = black ? undefined : MOD_TRADES[trade];
  if (!black && !kinds) return [];
  const market = marketAt(world, placeId);
  const top = trade === "salvage" ? 1 : tradeTop(world, placeId, black);
  const r = createRandom(hashOf(`${trader.id}|mods`) + day * 49979687);
  const pool = rows.filter((x) => x.type === "ItemModification" && rarityRank(x.searchableRarity) <= top && (!kinds || kinds.includes(String(x.subtype ?? "").toLowerCase())));
  const factor = market.regionFactor * market.settlementFactor * (black ? 1.6 : trade === "salvage" ? 0.6 : 1);
  return r.shuffle(pool).slice(0, trader.stall ? r.int(2, 4) : r.int(4, 7))
    .filter((x) => !(bought[x.name] > 0))
    .map((x) => ({ name: x.name, rarity: x.searchableRarity, kind: String(x.subtype ?? "").toLowerCase(), price: Math.max(10, Math.round(enhancedValue(x) * factor)) }))
    .sort((a, b) => a.price - b.price);
}
// What a technician charges to fit a modification (an hour, no check, no kit: house rule, as a droid dealer's technician does)
export const MOD_FIT_HOURS = 1;
export const modFee = (rarity: string) => 100 * (rarityRank(rarity) + 1);
// Why a modification cannot go in an item (undefined when it can): the kind, the chassis's rarity, free slots, and no two of one augment
export function modFitProblem(mod: { name: string; rarity: string; modKind?: string }, itemKind: string | undefined, fit: { rarity: string; mods: string[] }, factsOf: (name: string) => { modKind?: string; name: string } | undefined): string | undefined {
  if (!mod.modKind || !itemKind) return "That is not a modification for this item.";
  const augment = mod.modKind === "augment";
  if (!augment && mod.modKind !== itemKind) return `That is a ${mod.modKind} modification.`;
  if (rarityRank(mod.rarity) > rarityRank(fit.rarity)) return `This ${fit.rarity.toLowerCase()} item cannot hold ${mod.rarity.toLowerCase()} modifications (fit a better chassis).`;
  const used = fit.mods.map((m) => factsOf(m)).filter(Boolean) as { modKind?: string; name: string }[];
  if (augment ? used.filter((u) => u.modKind === "augment").length >= augmentSlots(fit.rarity) : used.filter((u) => u.modKind !== "augment").length >= MOD_BASE_SLOTS) return augment ? "No augment slot is free." : "All four slots are taken.";
  if (augment && used.some((u) => u.name === mod.name)) return "An item cannot have two of the same augment.";
  return undefined;
}
// The blueprints one can learn from a find of this rarity: any enhanced item that is made, including modifications and chassis
export const blueprintPool = <T extends { name: string; rarity: string; timed?: unknown }>(facts: T[], rarity: string, known: string[]): T[] =>
  facts.filter((f) => f.rarity.toLowerCase() === rarity && !f.timed && !known.includes(f.name) && !/^Blueprint \(/i.test(f.name));

// The cost of mending a droid to full: a hit point is 5 credits and 5 for each point of challenge
export const droidRepairPrice = (cr: string | number | undefined, missing: number) => Math.max(0, Math.ceil(missing * (5 + 5 * crNumber(cr))));

// ---------------------------------------------------------------------------------------------
// Gathering and materials (HOUSE RULES). Star Wars 5e has no rules for harvesting or mining: it has
// the Scavenging kit ("harvest and scavenge ores and metals"), the Bioanalysis kit ("harvest and
// store plants"), the Archaeologist kit ("collect crystals, gems, relics"), Jeweler's implements
// (refine gems) and Tinker's implements (improvise an item from scraps), and the Crafting downtime
// activity, which spends raw materials worth half an item's value. So here:
//  - Caves, ruins and wrecks hold resource nodes (a vein, a patch, a hulk's guts) of four families;
//    a node has a tier that matches the book's rarities (standard, premium, prototype, advanced) and
//    its check DC is the book's blueprint DC for that rarity (10, 14, 18, 22).
//  - A harvest is a check with the family's kit (10 minutes). Without a kit only the lowest tier can
//    be worked, at +5 to the DC. A tool the character is trained with adds the proficiency bonus (in
//    GameBoard) and one more unit. Every 5 over the DC is one more unit.
//  - A node gives a few harvests and then runs dry; it recovers three days after it was emptied.
//  - Materials are kept in stacks (`playState.materials`). In the Crafting downtime activity the
//    raw materials (half the item's value) can be paid with them at their value, a shortfall is paid
//    in credits. Refining 4 units of a material makes one of the refined kind, worth half as much
//    again as the four were (a kit of the family and a check at the tier's DC).
// ---------------------------------------------------------------------------------------------

export type MaterialFamily = "ore" | "plant" | "crystal" | "salvage" | "hide";
export interface ResourceNode {
  family: MaterialFamily;
  tier: number;
  material: string;
  charges: number;
  max: number;
  // The minute on the clock when it ran dry
  emptiedAt?: number;
  // A carcass or a wreck: it is worked once and does not come back
  once?: boolean;
}
export const RARITY_TIERS = ["Standard", "Premium", "Prototype", "Advanced"];
export const NODE_RESPAWN = 3 * 24 * 60;
export const HARVEST_MINUTES = 10;

export const FAMILIES: Record<MaterialFamily, { label: string; verb: string; kits: RegExp; kitNames: string; ability: string; skill: string; refiners: RegExp }> = {
  ore: { kitNames: "a scavenging kit (a shovel serves for the first two tiers)", label: "Ore and metal", verb: "mine", kits: /scavenging kit/i, ability: "intelligence", skill: "Investigation", refiners: /armormech|armstech|scavenging kit/i },
  plant: { kitNames: "a bioanalysis kit or biochemist's kit (a shovel serves for the first two tiers)", label: "Plants and herbs", verb: "gather", kits: /bioanalysis kit|biochemist's kit/i, ability: "wisdom", skill: "Nature", refiners: /biochemist|bioanalysis|chef/i },
  crystal: { kitNames: "an archaeologist kit or jeweler's implements", label: "Crystals and gems", verb: "cut free", kits: /archaeologist kit|jeweler's implements/i, ability: "intelligence", skill: "Investigation", refiners: /jeweler|artificer|archaeologist/i },
  hide: { kitNames: "a scavenging kit, bioanalysis kit or poisoner's kit", label: "Hides and parts", verb: "skin", kits: /scavenging kit|bioanalysis kit|poisoner's kit/i, ability: "wisdom", skill: "Survival", refiners: /scavenging kit|synthweaver|poisoner|bioanalysis/i },
  salvage: { kitNames: "a scavenging kit, tinker's or astrotech's implements or a mechanic's kit", label: "Salvage and parts", verb: "strip", kits: /scavenging kit|tinker's implements|mechanic's kit|astrotech's implements/i, ability: "intelligence", skill: "Technology", refiners: /tinker|mechanic|astrotech|cybertech/i },
};

// Raw materials by family and tier, each with a value in credits per unit
export const MATERIALS: Record<string, { name: string; family: MaterialFamily; tier: number; value: number; refined?: boolean }> = {};
const RAW: Record<MaterialFamily, [string, number][]> = {
  ore: [["Scrap metal", 5], ["Durasteel ore", 40], ["Phrik ore", 300], ["Cortosis ore", 2000]],
  plant: [["Medicinal herbs", 5], ["Bacta moss", 40], ["Kolto bloom", 300], ["Ancient sap", 2000]],
  crystal: [["Rough crystal", 10], ["Raw gemstone", 50], ["Kyber shard", 400], ["Pure kyber", 2500]],
  hide: [["Hide scraps", 6], ["Tough hide", 45], ["Venom gland", 320], ["Prime trophy", 2200]],
  salvage: [["Scrap electronics", 8], ["Power cell", 45], ["Droid brain core", 350], ["Intact hypermatter cell", 2200]],
};
for (const family of Object.keys(RAW) as MaterialFamily[]) {
  RAW[family].forEach(([name, value], tier) => {
    MATERIALS[`${family}-${tier}`] = { name, family, tier, value };
    MATERIALS[`${family}-${tier}-r`] = { name: `Refined ${name.toLowerCase()}`, family, tier, value: Math.round(value * 6), refined: true };
  });
}
export const REFINE_UNITS = 4;

export type Materials = Record<string, number>;
export const materialsOf = (character: { playState?: any } | null | undefined): Materials => ({ ...((character?.playState as any)?.materials ?? {}) });
export const materialsWorth = (stock: Materials) => Object.entries(stock).reduce((sum, [id, n]) => sum + (MATERIALS[id]?.value ?? 0) * n, 0);

export const harvestDc = (tier: number) => [10, 14, 18, 22][Math.min(3, Math.max(0, tier))];
// The kit that works a node: one of the family's kits, else (house rule) a shovel for the first two tiers of ore and plants (digging)
export const SHOVEL_TIER = 1;
export function harvestKit(family: MaterialFamily, tier: number, equipment: string[]): string | undefined {
  const real = equipment.find((n) => FAMILIES[family].kits.test(kitAlias(n)));
  if (real) return real;
  return (family === "ore" || family === "plant") && tier <= SHOVEL_TIER ? equipment.find((n) => /^shovel$/i.test(n)) : undefined;
}

export function makeNode(r: Random, id: string, family: MaterialFamily, danger: number): LootCache {
  const tier = Math.min(3, Math.floor(danger / 2) + (danger > 0 && r.chance(0.25) ? 1 : 0));
  const max = r.int(2, 4);
  const material = `${family}-${tier}`;
  const names: Record<MaterialFamily, string[]> = {
    ore: ["Mineral vein", "Exposed seam", "Ore outcrop"],
    plant: ["Patch of growth", "Hardy undergrowth", "Cluster of blooms"],
    crystal: ["Crystal cluster", "Gem-bearing rock", "Glittering geode"],
    salvage: ["Stripped wreckage", "Salvageable machinery", "Heap of parts"],
    hide: ["Carcass"],
  };
  return { id, name: r.pick(names[family]), kind: "node", credits: 0, items: [], node: { family, tier, material, charges: max, max } };
}

// A node as it stands at a time on the clock: one that ran dry has come back after its respawn
export function nodeAt(node: ResourceNode, now: number): ResourceNode {
  if (node.once || node.charges > 0 || node.emptiedAt === undefined || now - node.emptiedAt < NODE_RESPAWN) return node;
  return { ...node, charges: node.max, emptiedAt: undefined };
}

// Gives the caves, ruins and wrecks of an older world their nodes, in a room of the kind the plan names
export function addNodes(world: World, r: Random) {
  for (const building of Object.values(world.areas).filter((a) => a.kind === "building")) {
    const template = BUILDINGS[building.type];
    if (!template || !["cave", "ruin", "wreck"].includes(building.type)) continue;
    for (const room of Object.values(world.areas).filter((a) => a.kind === "room" && a.parentId === building.id)) {
      if (room.loot.some((c) => c.node)) continue;
      const entry = template.rooms.map((line) => line.split("|")).find(([name]) => name === room.name);
      const family = entry?.[1]?.split(" ").find((c) => c.startsWith("N:"))?.slice(2) as MaterialFamily | undefined;
      if (!family) continue;
      const cache = makeNode(r, `n${++world.counter}`, family, room.danger);
      room.loot.push(cache);
      if (room.layout) {
        const spot = findSpot(room.layout, r, "wall", 1, 1);
        if (spot) room.layout.assets.push({ id: `${room.id}-n${room.layout.assets.length + 1}`, kind: "loot", name: cache.name, ...spot, blocks: true, cover: true, ref: cache.id });
      }
    }
  }
}

// What a harvest gives: a unit, one more for every 5 over the DC, and one more with a trained tool
export const harvestYield = (total: number, dc: number, trained: boolean) => Math.min(6, Math.max(1, 1 + Math.floor((total - dc) / 5) + (trained ? 1 : 0)));

// What a kill or a wreck gives (house rule): a creature's hide and glands, a droid's parts. The tier follows the
// Challenge Rating as the book's rare ingredients do (1-3 standard, 4-7 premium, 8-11 prototype, 12 and up advanced).
export const tierOfCr = (cr: number) => (cr < 4 ? 0 : cr < 8 ? 1 : cr < 12 ? 2 : 3);
export function makeRemains(id: string, name: string, cr: string | number | undefined, count: number, droid = false): LootCache {
  const family: MaterialFamily = droid ? "salvage" : "hide";
  const tier = tierOfCr(crNumber(cr));
  const charges = Math.max(1, Math.min(4, count));
  return { id, name: `${droid ? "Wreck of" : "Carcass of"} ${name}`, kind: "node", credits: 0, items: [], node: { family, tier, material: `${family}-${tier}`, charges, max: charges, once: true } };
}

// Materials worth about this many credits, split over the families, the dearest tier first
export function haulOf(worth: number, families: MaterialFamily[]): Materials {
  const out: Materials = {};
  for (const family of families) {
    let left = worth / families.length;
    for (let tier = 3; tier >= 0; tier--) {
      const unit = MATERIALS[`${family}-${tier}`].value;
      const n = Math.min(12, Math.floor(left / unit));
      if (n > 0) { out[`${family}-${tier}`] = n; left -= n * unit; }
    }
  }
  return out;
}

// Which materials a thing can be made of (house rule): each tool works its own stuff. A blaster is ore and
// parts, medicine is plants, a lightweapon needs crystal, clothes need fibre and hides. Other families do not
// count toward the raw materials.
const TOOL_FAMILIES: [RegExp, MaterialFamily[]][] = [
  [/armormech/i, ["ore", "hide", "salvage"]], [/armstech/i, ["ore", "salvage"]], [/artificer/i, ["crystal", "ore", "salvage"]],
  [/astrotech/i, ["salvage", "ore"]], [/artillerist/i, ["ore", "salvage"]], [/artist/i, ["crystal", "ore", "plant", "hide"]],
  [/audiotech/i, ["salvage", "ore"]], [/bioanalysis|biochemist|poisoner|spicer|brewer|chef/i, ["plant", "hide"]],
  [/biotech|geneticist/i, ["plant", "hide", "crystal"]], [/constructor/i, ["ore", "salvage"]], [/cybertech/i, ["salvage", "crystal", "ore"]],
  [/demolitions/i, ["ore", "plant", "salvage"]], [/disguise/i, ["plant", "hide"]], [/forgery/i, ["plant", "salvage"]],
  [/gadgeteer/i, ["salvage", "ore", "crystal"]], [/jeweler/i, ["crystal", "ore"]], [/mechanic/i, ["ore", "salvage"]],
  [/munitions/i, ["ore", "salvage", "plant"]], [/security/i, ["ore", "salvage"]], [/slicer/i, ["salvage"]],
  [/surveyor/i, ["salvage", "ore"]], [/synthweaver/i, ["plant", "hide"]], [/tinker/i, ["salvage", "ore", "crystal", "plant", "hide"]],
];
export const ALL_FAMILIES: MaterialFamily[] = ["ore", "plant", "crystal", "salvage", "hide"];
export function familiesForTool(tool?: string): MaterialFamily[] {
  return (tool && TOOL_FAMILIES.find(([pattern]) => pattern.test(tool))?.[1]) || ALL_FAMILIES;
}
// An enhanced item by its kind (type and subtype in the data)
export function familiesForEnhanced(type: string, subtype?: string): MaterialFamily[] {
  const kind = `${type} ${subtype ?? ""}`.toLowerCase();
  if (/lightweapon|focus/.test(kind)) return ["crystal", "ore", "salvage"];
  if (/weapon|blaster|vibro|ammunition|explosive/.test(kind)) return ["ore", "salvage"];
  if (/armor|shield/.test(kind)) return ["ore", "hide", "salvage"];
  if (/stimpac|medpac|adrenal|substance|consumable/.test(kind)) return ["plant", "hide"];
  if (/droid|wristpad|technology|augment|cybernetic/.test(kind)) return ["salvage", "crystal", "ore"];
  if (/clothing|adventuringgear|body|hands|back|feet|shoulders|finger/.test(kind)) return ["plant", "hide", "crystal"];
  return ALL_FAMILIES;
}

// Pays a cost in credits with materials first: the dearest unit that still fits in what is left is
// taken, down to the cheapest; what no unit fits is left to credits
export function spendMaterials(stock: Materials, cost: number, families: MaterialFamily[] = ALL_FAMILIES): { stock: Materials; paid: number; spent: [string, number][]; shortfall: number } {
  const left = { ...stock };
  const spent: Record<string, number> = {};
  let owed = cost;
  const ids = Object.keys(left).filter((id) => MATERIALS[id] && left[id] > 0 && families.includes(MATERIALS[id].family)).sort((a, b) => MATERIALS[b].value - MATERIALS[a].value);
  for (const id of ids) {
    const unit = MATERIALS[id].value;
    const n = Math.min(left[id], Math.floor(owed / unit));
    if (n > 0) { left[id] -= n; spent[id] = n; owed -= n * unit; }
  }
  // The last of it may be covered by one more unit than is owed, if that is better than paying in credits
  if (owed > 0) {
    const covering = ids.filter((id) => left[id] > 0).sort((a, b) => MATERIALS[a].value - MATERIALS[b].value).find((id) => MATERIALS[id].value >= owed && MATERIALS[id].value <= owed * 1.5);
    if (covering) { left[covering]--; spent[covering] = (spent[covering] ?? 0) + 1; owed = 0; }
  }
  for (const id of Object.keys(left)) if (left[id] <= 0) delete left[id];
  return { stock: left, paid: cost - owed, spent: Object.entries(spent), shortfall: owed };
}

// A cache made in play (a carcass, a wreck) given a place on the floor of the room it lies in
export function withCacheAsset(area: Pick<Area, "id" | "layout">, cache: LootCache, r: Random = createRandom(Math.floor(Math.random() * 2 ** 31))): RoomLayout | undefined {
  if (!area.layout) return undefined;
  const spot = findSpot(area.layout, r, "wall", 1, 1) ?? findSpot(area.layout, r, "center", 1, 1);
  if (!spot) return area.layout;
  return { ...area.layout, assets: [...area.layout.assets, { id: `${area.id}-c${area.layout.assets.length + 1}-${cache.id}`, kind: "loot", name: cache.name, ...spot, ref: cache.id }] };
}

