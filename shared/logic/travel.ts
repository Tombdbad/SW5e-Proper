// Getting about: the ways out of a place, how long and how much fuel they take, the clock, what is sold where, and berths and hangars.
import type { Sw5eEquipment } from "../data";
import { type AreaKind, type PathKind, type Occupant, type Ship, type World, indexOf, childrenOf, trailOf } from "./worldModel";
import { range, formOf, type Exit } from "./roomLayout";
import { holdsShips } from "./districts";

// Fuel for a trip, by Starships of the Galaxy ("Fuel Usage"): one unit for a jump to hyperspeed
// and one for each day in hyperspace; one for a day in realspace or a flight through atmosphere
export function tripFuel(kind: PathKind | "surface", travel = ""): number {
  if (kind !== "hyperlane") return 1;
  const hours = Number((travel.match(/(\d+(?:\.\d+)?)\s*hours?/) ?? [0, 24])[1]);
  return 1 + Math.ceil(hours / 24);
}

// ---------------------------------------------------------------------------------------------
// Time. A campaign keeps one clock in minutes of Galactic Standard Time (24-hour days); play
// begins at 08:00 on day 1. Moving takes the time the path says: a street at a walking pace
// (80 m a minute), a route by speeder, a lane or a jump in the hours given (a hyperdrive's class
// multiplies hyperspace time, Starships of the Galaxy); between the surface and orbit is an
// hour's flight; going through a door or in and out of a building a minute.
// ---------------------------------------------------------------------------------------------

export const DAY = 24 * 60;
export const START_TIME = 8 * 60;
export const hourOf = (minutes: number) => ((minutes % DAY) + DAY) % DAY / 60;
export const dayOf = (minutes: number) => Math.floor(minutes / DAY) + 1;
export const clockText = (minutes: number) => {
  const m = Math.floor(((minutes % DAY) + DAY) % DAY);
  return `Day ${dayOf(minutes)}, ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
// How light it is outside, 0 (night) to 1 (day): dawn from 05:00 to 07:00, dusk from 18:00 to 20:00
export function daylight(minutes: number): number {
  const h = hourOf(minutes);
  if (h >= 7 && h <= 18) return 1;
  if (h <= 5 || h >= 20) return 0;
  return h < 12 ? (h - 5) / 2 : (20 - h) / 2;
}
export const partOfDay = (minutes: number) => {
  const h = hourOf(minutes);
  return h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 21 ? "evening" : "night";
};

// How long a move takes, in minutes
export function tripMinutes(exit: Pick<Exit, "via" | "travel" | "needsShip" | "jump">, hyperdriveClass = 1): number {
  const t = exit.travel ?? "";
  const range = t.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*hours?/);
  if (range) return Math.round(((Number(range[1]) + Number(range[2])) / 2) * 60);
  const hours = t.match(/(\d+(?:\.\d+)?)\s*(?:hours?|h\b)/);
  if (hours) return Math.round(Number(hours[1]) * 60 * (exit.jump ? Math.max(0.5, hyperdriveClass) : 1));
  const days = t.match(/(\d+(?:\.\d+)?)\s*days?/);
  if (days) return Math.round(Number(days[1]) * DAY);
  const metres = t.match(/(\d+(?:\.\d+)?)\s*m\b/);
  if (metres) return Math.max(1, Math.round(Number(metres[1]) / 80));
  if (exit.needsShip) return 60;
  return 1;
}

// ---------------------------------------------------------------------------------------------
// Trade. Staff who keep a counter sell from a stock that changes daily: a bartender pours the
// drinks of the equipment data, a merchant keeps a line of goods (general goods, arms, tools,
// medical supplies, music and games), a mechanic tools and kits, a medic medical supplies, a
// dockmaster spacer's supplies, and a fence or smuggler the black market. Only things in the
// rules data are sold, at their listed cost moved by where they are sold:
//   - the region (the further from the Core, the dearer manufactured goods) and the kind of
//     settlement (cities are cheapest, outposts and wild places dearest);
//   - what the planet needs (desert and ice worlds pay more for life support, jungles for
//     medicine ...), and goods from this very planet (named in the item's text) are cheap;
//   - the day (prices drift a little) and the stock (the last one costs more);
//   - what the party has bought there today (each one dearer) or sold there (each one fetches less);
//   - contraband (house rule): what the law here seizes is not sold openly; the black market
//     sells it at a premium that grows with the law;
//   - how the trader takes to the party (attitudeOf), and a haggle that came off.
// Selling: equipment fetches half its cost in a market (Player's Handbook, "Selling Treasure"),
// moved by the same demand and attitude. A trader buys only the kind of thing they sell; the
// black market buys anything, contraband at the full cost and the rest cheaply (Wretched Hives:
// "a shady buyer"). Enhanced items are not bought over a counter (Wretched Hives: finding a buyer
// is a downtime activity).
// The party's dealings are kept in the campaign: renown with factions and the number of
// dealings with each trader (factionInfluence), and what was bought and sold today
// (availableResources). Haggling: Charisma (Persuasion) against the trader, once a day each.
// ---------------------------------------------------------------------------------------------

export interface Wares {
  label: string;
  categories: string[];
  // How many lines are on offer, and how many of each
  lines: [number, number];
  each: [number, number];
  black?: boolean;
}
export const WARES: Record<string, Wares> = {
  // The fuel attendant sells no goods: the trade panel carries the refuelling (Play/Dealings.tsx shipServices)
  fuel: { label: "Fuel and ship service", categories: [], lines: [0, 0], each: [0, 0] },
  bar: { label: "Drinks", categories: ["AlcoholicBeverage"], lines: [5, 8], each: [4, 12] },
  // An arena's refreshment stalls (2026-11-02): drink, from the stall
  refreshments: { label: "Refreshments", categories: ["AlcoholicBeverage"], lines: [2, 4], each: [6, 20] },
  general: { label: "General goods", categories: ["Utility", "Storage", "Clothing", "Communications", "DataRecordingAndStorage", "LifeSupport"], lines: [9, 14], each: [1, 5] },
  arms: { label: "Arms and armor", categories: ["Weapon", "Armor", "Ammunition", "WeaponOrArmorAccessory"], lines: [8, 12], each: [1, 4] },
  tech: { label: "Tools and kits", categories: ["Tool", "Kit"], lines: [6, 10], each: [1, 3] },
  outfit: { label: "Clothing and armor", categories: ["Clothing", "Armor"], lines: [8, 12], each: [1, 3] },
  medical: { label: "Medical supplies", categories: ["Medical"], lines: [5, 8], each: [1, 6] },
  leisure: { label: "Music and games", categories: ["MusicalInstrument", "GamingSet"], lines: [5, 8], each: [1, 3] },
  spacer: { label: "Spacer's supplies", categories: ["LifeSupport", "Storage", "Communications"], lines: [6, 10], each: [1, 4] },
  black: { label: "Black market", categories: ["Spice", "Explosive", "Weapon", "Armor", "Kit", "Utility", "Medical", "Clothing", "Communications"], lines: [7, 11], each: [1, 4], black: true },
  // Not equipment: the transport dataset's vehicles and mounts (the client adds them to the stock pool)
  vehicles: { label: "Speeders", categories: ["Vehicle"], lines: [2, 3], each: [1, 2] },
  mounts: { label: "Mounts and beasts", categories: ["Mount"], lines: [3, 5], each: [1, 2] },
  // Droids are not equipment: stat blocks (see droidStock), sold, bought back, repaired and fitted at a droid dealer
  droids: { label: "Droids", categories: ["Droid"], lines: [4, 6], each: [1, 1] },
  // A scrapyard's dealer (2026-10-21): used gear, and salvaged ship parts where there is a port (see partsStock in shipyard.ts)
  salvage: { label: "Salvage and used gear", categories: ["Utility", "Tool", "Storage"], lines: [5, 8], each: [1, 3] },
};
export const ROLE_WARES: Record<string, string> = { bartender: "bar", mechanic: "tech", medic: "medical", dockmaster: "spacer", "ticket agent": "spacer", fence: "black", smuggler: "black", "fuel attendant": "fuel" };
// What someone sells, if anything
export const waresOf = (o: Pick<Occupant, "role" | "trade" | "disposition">): Wares | undefined =>
  o.disposition === "hostile" ? undefined : WARES[o.trade ?? ROLE_WARES[o.role] ?? (o.role === "merchant" ? "general" : "")];

// The law level at which the law seizes an item (house rule; the books give no list):
// spice and lightweapons anywhere there is law, explosives, poisons, slicing gear and exotic weapons where it is
// policed, military blasters and heavy armor where it is strict. Infinity: legal everywhere.
export function contrabandFrom(item: Pick<Sw5eEquipment, "name" | "equipmentCategory" | "weaponClassification" | "armorClassification">): number {
  // Lightsabers are not sold over a counter in any era
  if (item.equipmentCategory === "Spice" || /Lightweapon$/.test(item.weaponClassification ?? "")) return 1;
  if (item.equipmentCategory === "Explosive" || /poison|computer spike|security spike|comm jammer|holotrace|slicer|spicer|forgery|clandestine|restraining bolt/i.test(item.name)) return 2;
  if (/^Exotic/.test(item.weaponClassification ?? "")) return 2;
  if (/^Martial/.test(item.weaponClassification ?? "") || item.armorClassification === "Heavy") return 3;
  return Infinity;
}
export const isContraband = (item: Parameters<typeof contrabandFrom>[0], law: number) => law >= contrabandFrom(item);



const ENTER: Partial<Record<AreaKind, string>> = { system: "Fly in to", planet: "Land at", settlement: "Go to", building: "Enter" };
export const LEAVE: Partial<Record<AreaKind, string>> = { planet: "Fly out to the jump point of", settlement: "Take off to the orbit of", building: "Leave for the outskirts of", room: "Step outside" };

// Everywhere one move can take you from an area: along its paths, in through a gateway, or out
export function exitsOf(world: World, id: string): Exit[] {
  const area = world.areas[id];
  if (!area) return [];
  const exits: Exit[] = [];
  for (const path of indexOf(world).paths.get(id) ?? []) {
    const to = path.from === id ? path.to : path.from;
    exits.push({ to, via: "path", label: path.label, travel: path.travel, pathId: path.id, locked: path.locked, hidden: path.hidden, ...(path.climb ? { climb: path.climb } : {}), ...(path.alarmed ? { alarmed: true } : {}), ...(path.kind === "hyperlane" || path.kind === "sublight" ? { needsShip: true, fuel: tripFuel(path.kind, path.travel), jump: path.kind === "hyperlane" || undefined } : {}) });
  }
  for (const child of childrenOf(world, id)) {
    // A ship from orbit can land at any settlement or point of interest on a planet, not only a gateway
    const landing = area.kind === "planet" && child.kind === "settlement";
    if ((child.gateway || landing) && ENTER[area.kind]) exits.push({ to: child.id, via: "enter", label: formOf(child) === "roof" ? "Climb the ladder to" : ENTER[area.kind]!, travel: "", ...(area.kind === "system" || area.kind === "planet" ? { needsShip: true, fuel: tripFuel("surface") } : {}) });
  }
  for (const child of childrenOf(world, id)) {
    if (child.secretEntry) exits.push({ to: child.id, via: "enter", label: `Slip in through the ${child.secretEntry.name.toLowerCase()} to`, travel: "", secret: true, hidden: !child.secretEntry.found || undefined });
  }
  const parent = area.parentId ? world.areas[area.parentId] : undefined;
  if (area.secretEntry && parent) {
    exits.push({ to: parent.id, via: "leave", label: `Slip out through the ${area.secretEntry.name.toLowerCase()} to`, travel: "", secret: true, hidden: !area.secretEntry.found || undefined });
  }
  // A settlement lifts off to its planet's orbit whether or not it is a gateway (see helmExits)
  if ((area.gateway || (area.kind === "settlement" && parent?.kind === "planet")) && parent && LEAVE[area.kind]) {
    exits.push({ to: parent.id, via: "leave", label: formOf(area) === "roof" ? "Climb down to" : LEAVE[area.kind]!, travel: "", ...(area.kind === "planet" || area.kind === "settlement" ? { needsShip: true, fuel: tripFuel("surface") } : {}) });
  }
  return exits;
}

// ---------------------------------------------------------------------------------------------
// The party's ships (saved in the campaign's `starships`). A ship stands at a berth: the settlement
// it landed at, a planet's orbit or a system's jump point. Every trip that needs a ship burns fuel.
// ---------------------------------------------------------------------------------------------

export interface PartyShip extends Ship {
  fuel: number;
  // The berth it stands at
  areaId: string;
  // Who sits at which station of the deck (a station's asset id -> "self" for the character or a companion's id)
  crew?: Record<string, string>;
  // What its last fight left of its shields, and the minute of the clock then: an hour's recharging restores them whole (the book's Recharging)
  shield?: { left: number; at: number };
  // The building (a hangar) of the port it put down in, chosen on landing (see hangarsOf)
  hangar?: string;
}

// Where a ship kept somewhere in an area takes off from
export function berthOf(world: World, areaId: string): string {
  const trail = trailOf(world, areaId);
  for (let i = trail.length - 1; i >= 0; i--) if (["settlement", "planet", "system"].includes(trail[i].kind)) return trail[i].id;
  return areaId;
}

// A port sells fuel: a starport settlement, or one with somewhere for ships to put down
export function hasPort(world: World, areaId: string): boolean {
  const area = world.areas[areaId];
  if (!area || area.kind !== "settlement") return false;
  return area.tags.includes("starport") || childrenOf(world, areaId).some((b) => /spaceport|landing|docking/i.test(b.type));
}

// ---------------------------------------------------------------------------------------------
// Hangars (the user's design, 2026-10-18). A ship that puts down at a port chooses a hangar to put down
// in, steps off, and deals with whoever works there: the fuel attendant of the refuelling hangar sells
// fuel, the mechanic of the mechanics' hangar mends the hull, the outfitter of the upgrade showroom
// next to it sells and fits starship equipment. The rest are berths: the terminal's docking bay, the
// public hangar, the private hangar, the freight hangar; the royal hangar is the dignitary's, and is
// open to the party only by invitation (renown of 3 or more with the faction that holds the port).
// Prices are HOUSE RULES (the books price no repairs or fittings, see repairPrice and fitting).
// ---------------------------------------------------------------------------------------------

export type ShipService = "refuel" | "repair" | "upgrade";
export interface Hangar {
  buildingId: string;
  roomId: string;
  name: string;
  kind: "terminal" | "field" | "refuelling" | "mechanics" | "public" | "private" | "freight" | "royal";
  services: ShipService[];
  note: string;
}
const HANGAR_KIND: Record<string, { kind: Hangar["kind"]; services: ShipService[]; note: string }> = {
  spaceport: { kind: "terminal", services: [], note: "The terminal's docking bay, under the control tower." },
  "landing field": { kind: "field", services: ["refuel"], note: "The open field, with its fuel depot." },
  "landing pad": { kind: "field", services: ["refuel"], note: "The landing pad, with its fuel depot." },
  "refuelling depot": { kind: "refuelling", services: ["refuel"], note: "Fuel is sold here, by the attendant." },
  shipyard: { kind: "mechanics", services: ["repair", "upgrade"], note: "Mechanics mend the hull; the showroom sells and fits upgrades." },
  "public hangar": { kind: "public", services: [], note: "Berths for public transport and visiting ships." },
  "private hangar": { kind: "private", services: [], note: "Berths for private ships." },
  "cargo hangar": { kind: "freight", services: [], note: "Freight berths, with the cargo office." },
  "royal hangar": { kind: "royal", services: [], note: "Reserved for the dignitary; by invitation." },
};
// The hangars of a port settlement that a ship can put down in (none for a settlement with no berths)
export function hangarsOf(world: World, settlementId: string): Hangar[] {
  const out: Hangar[] = [];
  for (const b of childrenOf(world, settlementId).filter((a) => a.kind === "building" && HANGAR_KIND[a.type])) {
    const room = childrenOf(world, b.id).find((r) => r.kind === "room" && !formOf(r) && holdsShips(r) && r.layout?.assets.some((x) => x.kind === "ship"));
    if (!room) continue;
    out.push({ buildingId: b.id, roomId: room.id, name: b.name, ...HANGAR_KIND[b.type] });
  }
  const order = ["refuelling", "mechanics", "public", "private", "freight", "terminal", "field", "royal"];
  return out.sort((p, q) => order.indexOf(p.kind) - order.indexOf(q.kind));
}
