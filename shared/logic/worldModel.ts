// The world as data: what an area, a person, a ship and a path are, the eras and the law, and the small helpers that look things up in it.
import type { BuildingLook } from "./stalberg";
import type { Shape } from "./footprint";
import type { NemesisState } from "./nemesis";
import type { Base } from "./bases";
import type { ShipModInstance, EnhancedShipPart } from "./shipyard";
import type { ResourceNode } from "./shopsAndMaterials";
import type { Captive, Discovery, Transport, Vehicle } from "./partyGear";
import type { Incident } from "./trafficAndFlight";
import type { Sw5eMonster, Sw5eEquipment, Sw5eEnhancedItem, Sw5eTravel, Sw5eRecord } from "../data";
import conditionData from "../data/sw5e/conditions.json";
import powerData from "../data/sw5e/powers.json";

// ---------------------------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------------------------

export const AREA_KINDS = ["galaxy", "region", "system", "planet", "settlement", "building", "room"] as const;
export type AreaKind = (typeof AREA_KINDS)[number];

export type PathKind = "hyperlane" | "sublight" | "route" | "street" | "door";

// The path kind that joins areas of each kind
export const PATH_KIND: Partial<Record<AreaKind, PathKind>> = {
  system: "hyperlane",
  planet: "sublight",
  settlement: "route",
  building: "street",
  room: "door",
};

export interface Occupant {
  id: string;
  name: string;
  role: string;
  disposition: "friendly" | "neutral" | "hostile";
  count: number;
  species?: string;
  // Stat block id in the monsters data; the combat figures below are copied from it
  statBlock?: string;
  cr?: string;
  xp?: number;
  armorClass?: number;
  hitPoints?: number;
  // Hit points now of those who are hurt and still standing (the survivors of a fight the party
  // did not finish), in the order they are fought; a creature past the list is unhurt
  wounds?: number[];
  // `range` is the reach of a melee attack or the normal range of a ranged one, in feet; `long` its long range
  attack?: { name: string; bonus: number; damage: string; damageType?: string; ranged?: boolean; range?: number; long?: number };
  // Everything else the stat block does in a fight: its other attacks, multiattack, area actions,
  // traits and reactions (see statProfile). Worlds made before have only `attack`.
  profile?: StatProfile;
  // Walking speed in feet, size and creature type, as the stat block gives them
  speed?: number;
  size?: string;
  creature?: string;
  // Ability modifiers, for saving throws
  saves?: Record<string, number>;
  // Equipment names from the equipment data
  loadout: string[];
  // A merchant's line of goods (a WARES key); others trade by their role (see waresOf)
  trade?: string;
  // Where they live and how their days go, and the ship they fly (see "Routines")
  routine?: Routine;
  // Wanted for a crime done here (an Incident id): the constables are looking for them
  wanted?: string;
  ship?: string;
  // Held in bonds that have to be opened before they can walk away (see "Companions")
  captive?: Captive;
  // A droid powered down by a fight: it can be stabilized, mended and put under a bolt
  disabled?: boolean;
  // The outdoor stall of a market that they keep (see SiteGrounds); they pack up at closing time
  stall?: string;
  // Put in the world for a job (shared/logic/contracts.ts): the contract's id
  contract?: string;
  // Who they are to themselves and their kin (see "People": a person's gender picks their given name; a family name is a family)
  gender?: Gender;
  family?: string;
}

export interface Ship {
  id: string;
  name: string;
  size: string;
  role: string;
  tier: number;
  status: "landed" | "docked" | "orbiting" | "wrecked";
  // Beaten in a fight but not destroyed: it can be taken as a prize
  disabled?: boolean;
  // Hull points left after a fight (the party's ships; absent: undamaged)
  hull?: number;
  owner: string;
  // Names from the starship equipment data
  equipment: string[];
  hyperdriveClass?: string;
  value: number;
  // Modifications installed (Starships of the Galaxy, chapter 4; see shipyard.ts), and the enhanced ship armor, shield and weapons fitted
  // (enhanced item names; a weapon's by the name of the weapon it improves)
  mods?: ShipModInstance[];
  enhanced?: { armor?: EnhancedShipPart; shield?: EnhancedShipPart; weapons?: Record<string, EnhancedShipPart> };
  // Work under way at a shipyard: the ship cannot fly before `ready` (a minute of the campaign clock)
  work?: { what: string; ready: number; by: "yard" | "crew" };
  // The ports it flies between (see "Routines")
  voyage?: Voyage;
}

export interface LootCache {
  id: string;
  name: string;
  kind: string;
  credits: number;
  items: { name: string; quantity: number; source: "equipment" | "enhancedItems"; rarity?: string }[];
  locked?: number; // DC to open
  hidden?: boolean;
  looted?: boolean;
  // A resource node (house rule, see "Gathering"): a vein, a patch, a wreck's guts, to be worked with a kit
  node?: ResourceNode;
}

export interface Area {
  id: string;
  kind: AreaKind;
  name: string;
  parentId: string | null;
  // Subtype: region name, star class, biome, settlement type, building type or room purpose
  type: string;
  description: string;
  tags: string[];
  position: { x: number; y: number; z: number };
  // 0 safe, 1 easy, 2 medium, 3 hard, 4 deadly: the encounter budget used when populating
  danger: number;
  faction?: string;
  // The way in and out of the parent area
  gateway?: boolean;
  occupants: Occupant[];
  ships: Ship[];
  loot: LootCache[];
  // Speeders parked at a building (an enemy's, to be taken as a prize; or a wreck to be mended)
  vehicles?: Vehicle[];
  // A room's floor plan: its place on the building's grid and what stands where (see planBuilding)
  layout?: RoomLayout;
  // A quiet way into this room from outside the building, and the DC to find it
  secretEntry?: { name: string; dc: number; found?: boolean };
  // How far the hostile creatures here have noticed the party (index into ALERT_LEVELS), and
  // whether they have been talked into letting the party pass
  alert?: number;
  allowed?: boolean;
  // A building where the alarm has been raised
  alarm?: boolean;
  // A shop whose alarm the party has disabled (until this minute, the next morning's opening; see shopArmed)
  disarmedUntil?: number;
  // The minute the watch here calms down, set when the party leaves out of sight (see calmedAt)
  calmAt?: number;
}

export interface Path {
  id: string;
  from: string;
  to: string;
  kind: PathKind;
  label: string;
  travel: string;
  locked?: number; // DC to open
  hidden?: boolean;
  // A way that is climbed, not walked: the DC of the check (out of a pit)
  climb?: number;
  // A way with a sensor on it (patio doors): going through trips the building's alarm unless it is slipped past (see "Balconies")
  alarmed?: boolean;
  // A round tower's spiral stair between two of its floors (see "Round towers")
  spiral?: boolean;
}

export interface World {
  version: 1;
  seed: number;
  name: string;
  partyLevel: number;
  partySize: number;
  // The faction whose forces are hostile
  antagonist: string;
  rootId: string;
  startId: string;
  areas: Record<string, Area>;
  paths: Path[];
  counter: number;
  // The families of the people met, by family name (worldModel.ts "People"); worlds made before have none
  families?: Record<string, Family>;
  // Which upgrade of the people in it the world has had (see livenWorld); absent in older worlds
  life?: number;
  // The era it is set in (ERAS); absent in worlds made before eras (the Galactic Civil War)
  era?: string;
  // The search the law is making for the party (see reportCrime); absent when there is none
  pursuit?: Pursuit;
  // The criminal reputation of each settlement: points, and the minute they were last counted (see heatAt)
  heat?: Record<string, { points: number; at: number }>;
  // People sent or sent off on an errand that is not part of their day: a witness walking to the garrison to report a crime, a patrol
  // called away to a scene (see Errand)
  errands?: Errand[];
  // Thefts nobody saw, which the shopkeeper finds when they count the stock before closing (see noteTheft, advanceDiscoveries)
  discoveries?: Discovery[];
  // Crimes done by the people of a settlement, and the search for them (see rollIncident), and the
  // last hour of the clock each settlement was rolled for
  incidents?: Incident[];
  incidentClock?: Record<string, number>;
  // A ship the party is trying to take (see startHeist); absent when there is none
  heist?: Heist;
  // The audience slips the party holds (a palace's id -> the minute the slip runs out; see SCRIPTS)
  audiences?: Record<string, number>;
  // The encounter waiting in the district the party is in (see rollEncounter), and the settlements
  // whose master has already taught the party
  encounter?: Encounter;
  mastersTaught?: string[];
  // The last encounter rolled (so one that was dealt with does not come round again that hour), and the
  // minute before which no other begins
  encounterSeen?: string;
  encounterNext?: number;
  // How the buildings of each district stand on its grid (see planDistrict)
  districtPlans?: Record<string, DistrictPlan>;
  // The party's bases: camps pitched and hostile sites claimed, and what stands and is kept in them (see bases.ts)
  bases?: Base[];
  // The enemies the party has made: those who ran, were left for dead or brought the party down, and now hold a grudge (see nemesis.ts)
  nemeses?: NemesisState;
}

export interface WorldOptions {
  seed?: number;
  name?: string;
  partyLevel?: number;
  partySize?: number;
  antagonist?: string;
  // Generated systems added so every region has at least this many (1 to 3)
  systemsPerRegion?: number;
  startPlanet?: string;
  // The era (an ERAS id); the enemy is one the era has, unless named
  era?: string;
  // "start": settlements, buildings and rooms for the starting planet only (the rest on demand);
  // "all": for every planet
  detail?: "start" | "all";
}

// Known systems and planets to build the galaxy around
export interface SettingSeed {
  systems: { name: string; region: string; planets?: string[]; description?: string; factions?: string[]; settlements?: string[] }[];
  planets: { name: string; climate?: string; terrain?: string[]; description?: string; locations?: string[]; species?: string[] }[];
}

export interface WorldCatalog {
  monsters: Sw5eMonster[];
  equipment: Sw5eEquipment[];
  enhancedItems: Sw5eEnhancedItem[];
  species: Sw5eRecord[];
  starshipEquipment: Sw5eRecord[];
  travel: Sw5eTravel;
  // Credits a character should have earned by each level, 1st level first (Player's Handbook)
  wealthByLevel: number[];
  setting?: SettingSeed;
  // Mounts, vehicles and travel pace (the transport dataset)
  transport?: Transport;
}

// ---------------------------------------------------------------------------------------------
// Deterministic random numbers (the same seed gives the same world)
// ---------------------------------------------------------------------------------------------

export function createRandom(seed: number) {
  let a = (seed >>> 0) || 1;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
    chance: (probability: number) => next() < probability,
    shuffle: <T>(items: readonly T[]): T[] => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}
export type Random = ReturnType<typeof createRandom>;

// ---------------------------------------------------------------------------------------------
// Generation tables (setting flavour; all rules content comes from the catalog)
// ---------------------------------------------------------------------------------------------

// Lawlessness by region name; unknown names count as frontier
export const REGION_DANGER: Record<string, number> = {
  "Deep Core": 2, Core: 0, Colonies: 0, "Inner Rim": 1, "Expansion Region": 1, "Mid Rim": 1,
  "Outer Rim": 2, "Wild Space": 3, "Unknown Regions": 3,
};

export const BIOMES = ["desert", "ice", "forest", "jungle", "swamp", "ocean", "volcanic", "urban", "temperate", "barren", "gas giant"] as const;

// Words in a stat block's text that tie a creature to a biome
export const BIOME_WORDS: Record<string, string[]> = {
  desert: ["desert", "sand", "dune", "tatooine", "arid", "wastes"],
  ice: ["ice", "snow", "frozen", "tundra", "hoth", "arctic", "cold"],
  forest: ["forest", "tree", "woodland", "kashyyyk", "endor"],
  jungle: ["jungle", "rainforest", "felucia", "yavin", "tropical"],
  swamp: ["swamp", "bog", "marsh", "dagobah", "mud"],
  ocean: ["ocean", "sea", "aquatic", "underwater", "water", "naboo", "kamino"],
  volcanic: ["volcan", "lava", "mustafar", "molten"],
  urban: ["city", "sewer", "urban", "coruscant", "underworld", "garbage", "trash"],
  temperate: ["plain", "grass", "hill", "farm", "herd", "domesticated"],
  barren: ["cave", "rock", "asteroid", "canyon", "crater", "mountain"],
  "gas giant": ["cloud", "sky", "flying", "bespin"],
};

export const ROUTE_LABEL: Record<string, string[]> = {
  desert: ["Desert trail", "Speeder route"], ice: ["Ice road", "Glacier pass"], forest: ["Forest track", "River route"],
  jungle: ["Jungle trail", "River route"], swamp: ["Causeway", "Bog trail"], ocean: ["Sea lane", "Submarine tube"],
  volcanic: ["Ash road", "Lava-field crossing"], urban: ["Skylane", "Mag-lev line"], temperate: ["Highway", "Mag-lev line"],
  barren: ["Canyon road", "Crawler track"], "gas giant": ["Shuttle lane", "Tether line"],
};

// Settlement types and the buildings they are made of. "*" marks a gateway; "?" an optional one.
export const SETTLEMENTS: Record<string, { buildings: string[]; street: string[] }> = {
  city: { buildings: ["spaceport*", "city gate*", "cantina", "market", "garrison", "medcenter", "workshop?", "residences", "palace?", "estates", "warehouse", "archive?", "hideout?", "tenements", "junkyard", "droid dealer", "vehicle dealer?", "arena"], street: ["Avenue", "Skywalk", "Alley", "Transit tube"] },
  town: { buildings: ["landing field*", "town gate*", "cantina", "market", "workshop", "residences?", "garrison?", "medcenter?", "hideout?", "tenements?", "junkyard?", "warehouse?", "droid dealer?", "vehicle dealer?", "arena?"], street: ["Street", "Alley", "Dirt road"] },
  outpost: { buildings: ["landing pad*", "command post", "garrison", "warehouse", "workshop?"], street: ["Perimeter path", "Covered walkway"] },
  station: { buildings: ["docking ring*", "promenade", "operations center", "engineering", "habitat ring", "cargo bay?"], street: ["Ring corridor", "Turbolift", "Maintenance shaft"] },
  "cave system": { buildings: ["trailhead*", "cave", "cave?"], street: ["Trail", "Scree slope"] },
  ruins: { buildings: ["trailhead*", "ruin", "ruin?", "cave?"], street: ["Overgrown path", "Broken causeway"] },
  "crash site": { buildings: ["trailhead*", "wreck", "camp?"], street: ["Debris trail", "Gully"] },
  "raider camp": { buildings: ["trailhead*", "camp", "camp?", "cave?"], street: ["Trail", "Dry wash"] },
};
// The odds of an optional building where they are not even (the user, 2026-11-02: a palace in 60% of cities)
export const OPTIONAL_ODDS: Record<string, number> = {
  palace: 0.6,
};

// ---------------------------------------------------------------------------------------------
// Sites (the user's design, 2026-10-18). A settlement lists a building (the spaceport, the cantina, the
// market, the palace...) and the local map of that building is its site: the building itself and the
// buildings that belong to it, standing round it on one map of streets. A satellite is a building of the
// settlement that is shown only on the local map of its site (it has the tag site:<anchor id>); the
// settlement's own map shows the listed buildings alone. A town has half as many satellites as a city.
// Where the listed buildings stand in the settlement follows the town's plan (SPOTS): the port on one
// side, the palace on the other, the warehouses between the port and the market, the tenements beside
// the junkyard and the estates beside the palace.
// ---------------------------------------------------------------------------------------------

export const SITES: Record<string, string[]> = {
  spaceport: ["refuelling depot", "cargo hangar", "transit hub", "public hangar", "private hangar", "shipyard"],
  "landing field": ["refuelling depot", "shipyard"],
  cantina: ["cookshop", "rooming house", "gambling hall", "pawnshop"],
  market: ["general store", "armsmith", "tech shop", "apothecary", "outfitter", "curio shop"],
  palace: ["royal hangar", "guardhouse", "gatehouse"],
  warehouse: ["warehouse", "warehouse"],
  estates: ["manor house", "manor house"],
  junkyard: ["scrap dealer", "scrap dealer"],
  // The fighting arena is a district of its own (2026-11-02): the great round building alone on its ground
  arena: [],
};
// Settlements whose buildings are sites; the others (outposts, stations, wild sites) keep the old districts
export const SITED = ["city", "town"];
// Quoted names, like a cantina's, for the places that have a name of their own
export const NAMED_PLACES = ["cantina", "workshop", "hideout", "cookshop", "rooming house", "gambling hall", "pawnshop", "general store", "armsmith", "tech shop", "apothecary", "outfitter", "curio shop", "scrap dealer"];
export const SPOTS: Record<string, [number, number]> = {
  spaceport: [-8, -1], "landing field": [-8, -1], warehouse: [-4.2, -2.6], cantina: [-4.2, 2.4], market: [0, 0],
  "city gate": [-2, -8], "town gate": [-2, -8], workshop: [1.8, 3.4], "droid dealer": [3.6, 3], "vehicle dealer": [0.4, 5],
  medcenter: [3.2, -3.4], residences: [4.6, 1.4], archive: [5.8, -4.2], garrison: [4.4, -6.2], palace: [9, -0.5], estates: [8.4, 4.2],
  tenements: [-1.4, 7.6], junkyard: [-4.6, 7.6], hideout: [-7.4, 6.2], arena: [1, -6.4],
};
export const isSatellite = (a: Pick<Area, "tags">) => a.tags.some((t) => t.startsWith("site:"));

// Wilderness sites that suit each biome
export const WILD_SITES: Record<string, string[]> = {
  desert: ["raider camp", "cave system", "ruins", "crash site"], ice: ["cave system", "crash site", "ruins"],
  forest: ["ruins", "cave system", "raider camp"], jungle: ["ruins", "cave system", "crash site"],
  swamp: ["ruins", "cave system"], ocean: ["crash site", "ruins"], volcanic: ["cave system", "ruins"],
  urban: ["ruins", "raider camp"], temperate: ["raider camp", "ruins", "cave system"],
  barren: ["crash site", "cave system"], "gas giant": ["crash site"],
};

// Rooms of each building type. The first room is the entrance. After "|" come content codes:
//   s staff   p patrons or residents   g guards   b leader   w wildlife   h horrors
//   d utility droid   S ship berth   K locked door   H hidden door   L:<kind> loot cache
//   m a band, with a stage to play on   D a service droid (most cantinas have one)   X a fence (the black market)
//   P captives, held in shackles, collars or cells (see "Companions")
//   @n the room this one opens off (its index in the list); without it, the room before
export const BUILDINGS: Record<string, { hostile?: "faction" | "criminal" | "wild" | "horror"; rooms: string[] }> = {
  spaceport: { rooms: ["Arrivals concourse|s p", "Customs office|s g", "Docking bay|S s d", "Control tower|s K @0", "Bonded warehouse|L:cargo K g @1"] },
  // The hangars and yards round a spaceport (see SITES). A ship that puts down chooses one of them;
  // each is a ground-floor hangar (GROUND_HANGARS), and keeps berths free for visitors ("berths:n", Medium ones, or "berths:n:<size>").
  // A town's landing field keeps one for a Large ship (a party's corvette has somewhere to put down).
  "refuelling depot": { rooms: ["Refuelling hangar|s d berths:2", "Pump house|d L:workshop K", "Depot office|s L:coin K @0"] },
  "cargo hangar": { rooms: ["Freight hangar|S s d L:cargo berths:1", "Cargo office|s L:coin K @0", "Customs bond store|L:cargo K g @0"] },
  "public hangar": { rooms: ["Public hangar|S s d berths:2", "Passenger lounge|p p s @0"] },
  "private hangar": { rooms: ["Private hangar|S s berths:1", "Owners' lounge|p s K @0"] },
  "landing field": { rooms: ["Landing field|S s berths:1:Large", "Fuel depot|d L:workshop", "Port office|s L:coin K @0"] },
  "landing pad": { rooms: ["Landing pad|S s", "Fuel depot|d L:workshop"] },
  "docking ring": { rooms: ["Airlock|s", "Docking arm|S d", "Customs lock|s g @0", "Freight lift|L:cargo @2"] },
  "city gate": { rooms: ["Gate|g", "Guard room|g L:armory K"] },
  "town gate": { rooms: ["Gate|g", "Watch post|L:armory K"] },
  trailhead: { rooms: ["Trailhead|", "Old shelter|L:remains"] },
  cantina: { rooms: ["Entrance|", "Main bar|s p p m D", "Dance floor|p p L:stage", "Private booth|p @1", "Gambling room|p p s @1", "Back room|p g K X @1", "Cellar|L:stash H"] },
  // What stands round a cantina (see SITES)
  cookshop: { rooms: ["Dining room|s p p", "Kitchen|s d @0", "Pantry|L:cargo K @1"] },
  "rooming house": { rooms: ["Lobby|s", "Guest rooms|p p @0", "Common room|p p s @0", "Attic store|L:stash K @1"] },
  "gambling hall": { rooms: ["Gaming floor|s p p", "Cashier's cage|s L:coin K @0", "High-stakes room|p p g K @0"] },
  pawnshop: { rooms: ["Sales floor|s p", "Vault room|L:stash K @0"] },
  promenade: { rooms: ["Promenade|p p", "Cantina|s p m D", "Trade stalls|s s L:coin @0", "Storeroom|L:cargo K"] },
  market: { rooms: ["Market gate|p", "Stalls|s s p", "Trader's office|s L:coin K", "Storehouse|L:cargo @1"] },
  // The shops of a market district (see SITES): each sells its own line of goods (SHOP_TRADE) and shows some of it
  "general store": { rooms: ["Sales floor|s p", "Stockroom|L:cargo K @0"] },
  armsmith: { rooms: ["Sales floor|s p g", "Forge room|d L:armory K @0"] },
  "tech shop": { rooms: ["Sales floor|s p", "Repair counter|s d @0", "Parts storage|L:workshop K @0"] },
  apothecary: { rooms: ["Sales floor|s p", "Dispensary|s L:medical K @0"] },
  outfitter: { rooms: ["Sales floor|s p", "Tailor's room|s @0", "Stockroom|L:cargo K @0"] },
  "curio shop": { rooms: ["Sales floor|s p", "Back store|L:stash K @0"] },
  garrison: { hostile: "faction", rooms: ["Gatehouse|g", "Barracks|g g", "Armory|L:armory K", "Detention block|g P K @0", "Command room|b g L:intel K @1"] },
  "command post": { hostile: "faction", rooms: ["Checkpoint|g", "Operations room|s g", "Comms array|d L:intel", "Supply depot|L:cargo K @0"] },
  "operations center": { rooms: ["Security desk|g", "Control room|s s d", "Records vault|L:intel K"] },
  medcenter: { rooms: ["Reception|s", "Ward|s p", "Surgery|s d", "Pharmacy|L:medical K @0"] },
  workshop: { rooms: ["Shopfront|s", "Workfloor|s d", "Parts storage|L:workshop"] },
  engineering: { rooms: ["Engineering deck|s d", "Reactor room|d K", "Tool crib|L:workshop @0"] },
  residences: { rooms: ["Lobby|", "Apartments|p p", "Rooftop|", "Basement|L:stash H @0"] },
  tenements: { rooms: ["Lobby|", "Apartments|p p", "Quarters|p", "Basement|L:stash H @0"] },
  "transit hub": { rooms: ["Mass transit concourse|p p s", "Ticket kiosk|s p", "Customs and security checkpoint|s g @0", "Control room|s d K @0"] },
  "droid dealer": { rooms: ["Showroom|s d", "Parts storage|L:workshop", "Repair bay|s d @0"] },
  "vehicle dealer": { rooms: ["Showroom|s", "Garage|s d L:workshop @0", "Yard|p"] },
  shipyard: { rooms: ["Yard office|s", "Mechanics hangar|S s d berths:1", "Machine shop|d L:workshop @1", "Upgrade showroom|s p @0"] },
  "habitat ring": { rooms: ["Commons|p p", "Quarters|p", "Hydroponics|s @0", "Locker hall|L:stash K @1"] },
  // A great house of several floors: the ground floor (entrance, security, the petitioners' hall, the audience
  // chamber, kitchens), the offices, guest rooms and servants' quarters over it, the palatial suite above
  // those, and a tower at either end (F<n>: the floor, 0 the ground). Security is high: the way in is held by
  // sentries, there is a checkpoint, and the rooms that matter are locked.
  palace: { rooms: [
    "Entrance hall|g g", "Security checkpoint|g g s @0", "Petitioners' hall|p p s @0", "Audience chamber|s g p V @2",
    "Guard post|g L:armory K @0", "Kitchens|s d p @0", "Offices|s @2", "Guest rooms|p p F1 @6", "Servants' quarters|p F1 @5",
    "Palatial suite|s p K F2 L:coin @7", "West tower|g F3 @9", "East tower|g F3 @8", "Vault|L:vault K g @3",
  ] },
  // Round a palace (see SITES)
  "royal hangar": { rooms: ["Royal hangar|S g g K berths:1", "Guardroom|g L:armory K @0"] },
  guardhouse: { rooms: ["Barracks|g g", "Armory|L:armory K g @0", "Parade yard|g @0"] },
  gatehouse: { rooms: ["Gate passage|g g", "Inspection room|g s K @0"] },
  // The houses of the well-to-do, by the palace
  estates: { rooms: ["Gatehouse|g", "Grand hall|p s", "Bedchambers|p p F1 @1", "Servants' quarters|p F1 @1", "Cellar|L:stash H @1"] },
  "manor house": { rooms: ["Hall|p s", "Salon|p p @0", "Bedchambers|p F1 @1", "Strongroom|L:vault K @0"] },
  // The scrap trade, by the tenements
  junkyard: { rooms: ["Scrap gate|s", "Scrapyard|s d L:workshop N:salvage @0", "Dealer's shack|s L:coin K @0"] },
  "scrap dealer": { rooms: ["Dealer's lean-to|s", "Salvage heap|d L:workshop N:salvage @0"] },
  warehouse: { rooms: ["Loading dock|s", "Storage floor|L:cargo", "Overseer's office|s L:coin K", "Hidden compartment|L:stash H @1"] },
  "cargo bay": { rooms: ["Cargo lock|s", "Container stacks|L:cargo", "Quarantine hold|L:cargo K"] },
  archive: { rooms: ["Antechamber|", "Reading hall|p s", "Stacks|s L:intel", "Sealed vault|L:relic K H"] },
  hideout: { hostile: "criminal", rooms: ["Lookout|g", "Common room|g g", "Stash room|L:stash K", "Boss's den|b L:vault K @1", "Escape tunnel|H", "Holding cells|P K @1"] },
  camp: { hostile: "criminal", rooms: ["Perimeter|g", "Tents|g g", "Supply cache|L:cargo", "Leader's tent|b L:coin @1", "Slave pens|P K @0"] },
  cave: { hostile: "wild", rooms: ["Cave mouth|N:plant", "Winding tunnel|w N:ore", "Den|w L:remains", "Deep chamber|w L:stash H N:crystal @1"] },
  ruin: { hostile: "horror", rooms: ["Broken gate|N:plant", "Collapsed hall|w N:crystal", "Inner sanctum|h L:relic K", "Crypt|h L:relic H N:crystal"] },
  wreck: { hostile: "wild", rooms: ["Hull breach|N:salvage", "Cargo hold|w L:cargo N:ore", "Bridge|L:intel K @0", "Engine room|d L:workshop N:salvage @1"] },
  // A landing place for speeders on the roofs of a city planet, where its districts meet
  "speeder platform": { rooms: ["Landing platform|S s d berths:2", "Platform office|s L:coin @0"] },
  // The fighting arena (2026-11-02; the user: "Pit fighting and betting should take place in a physical arena (its own district), with a very
  // large, round, amphitheatre style building ..."; rebuilt the same day to the user's design: "Tiers should be mezzanine levels (the arena
  // fighting floor AND combatants MUST remain visible from ALL tiers) accessed via stairwells from the betting kiosk room ... a few stalls and
  // stallholder NPCs selling refreshments in the arena entrance hall ... the pit boss's room should contain a variety of cages/pens to hold
  // fighting beasts, and be entirely separate from the spectator entrance. The arena fighting floor should ONLY be accessed from the pit boss
  // room ... 3-4 levels of spectator tiers [in big cities], 1-2 spectator tiers in smaller settlements ... [the pit boss's room] located BELOW
  // (basement level) the fighting arena with 2 separate (switchback) ramps leading UP to opposite ends of the arena"). The betting hall is the
  // spectators' way in (bookmakers at the kiosks, R: refreshment sellers at their stalls); the tiers (code A, the crowd) are made with the
  // building, as many as the settlement has (see "The arena" by planArena, which lays it all out); the fighters' gate is the fighters' way in,
  // down to the pens under the floor (the pit boss, pit fighters, the beasts' pens).
  arena: { rooms: ["Betting hall|s s R R p p", "Arena floor|s @0", "Fighters' pens|s p p @0", "Fighters' gate|s @0"] },
};

// Who works in a room, from what the room is for; otherwise whoever runs that kind of building
const ROOM_STAFF: [RegExp, string][] = [
  [/refuelling|pump house/i, "fuel attendant"], [/upgrade showroom/i, "starship outfitter"], [/ticket/i, "ticket agent"],
  [/betting/i, "bookmaker"], [/sign-up|fighters' pens/i, "pit boss"], [/fighters' gate/i, "gatekeeper"], [/arena floor/i, "announcer"],
  [/petitioners/i, "chamberlain"], [/guest rooms|palatial suite|salon/i, "steward"], [/gambling|gaming floor|cashier/i, "croupier"], [/kitchen|dining/i, "cook"],
  [/customs/i, "customs officer"], [/docking|hangar|fuel|workfloor|engineering|reactor|landing/i, "mechanic"],
  [/control|operations|command|security/i, "officer"], [/bar|cantina/i, "bartender"], [/stall|trader|shopfront|market/i, "merchant"],
  [/reception|ward|surgery|pharmacy/i, "medic"], [/audience/i, "official"], [/reading|stacks|archive/i, "archivist"],
  [/loading|overseer|cargo|freight|storage/i, "overseer"], [/hydroponics/i, "farmer"], [/arrivals|airlock|port office/i, "ticket agent"],
  [/office/i, "clerk"],
];
const BUILDING_STAFF: Record<string, string> = {
  spaceport: "dockmaster", "landing field": "dockmaster", "landing pad": "dockmaster", "docking ring": "dockmaster", cantina: "bartender",
  promenade: "merchant", market: "merchant", medcenter: "medic", workshop: "mechanic", engineering: "mechanic", garrison: "officer",
  "command post": "officer", "operations center": "officer", palace: "official", warehouse: "overseer", "cargo bay": "overseer",
  archive: "archivist", "habitat ring": "farmer", "droid dealer": "merchant", "vehicle dealer": "merchant", shipyard: "dockmaster", "transit hub": "dockmaster",
  "refuelling depot": "fuel attendant", "cargo hangar": "overseer", "public hangar": "dockmaster", "private hangar": "dockmaster", "royal hangar": "officer",
  cookshop: "cook", "rooming house": "clerk", "gambling hall": "croupier", pawnshop: "merchant", "general store": "merchant", armsmith: "merchant",
  "tech shop": "merchant", apothecary: "merchant", outfitter: "merchant", "curio shop": "merchant", guardhouse: "officer", gatehouse: "officer",
  estates: "clerk", "manor house": "clerk", junkyard: "merchant", "scrap dealer": "merchant", arena: "clerk",
};
export const staffRole = (buildingType: string, roomName: string) =>
  ROOM_STAFF.find(([pattern]) => pattern.test(roomName))?.[1] ?? BUILDING_STAFF[buildingType] ?? "clerk";

// Why the people of a room are there, from what the room is for. Each is someone of their own,
// with a name, not a crowd.
const LOCAL_ROLES: [RegExp, string][] = [
  [/arena floor|spectator tier/i, "spectator"], [/betting/i, "punter"], [/sign-up|fighters'/i, "pit fighter"],
  [/bar|cantina|booth|back room|common room|commons/i, "patron"], [/stall|market|promenade|trade/i, "shopper"],
  [/apartment|quarters|lobby|guest rooms|bedchambers|salon/i, "resident"], [/ward|reception/i, "patient"], [/concourse|arrivals|airlock|gate/i, "traveller"],
  [/reading|stacks|antechamber/i, "reader"], [/audience|petitioner/i, "petitioner"],
];
export const localRole = (roomName: string) => LOCAL_ROLES.find(([pattern]) => pattern.test(roomName))?.[1] ?? "local";
const LOCALS = new Set([...LOCAL_ROLES.map(([, role]) => role), "local", "civilians", "musician", "service droid"]);
// Someone who is part of the life of a place rather than someone the story is about
export const isLocal = (o: Pick<Occupant, "role">) => LOCALS.has(o.role);
export const NOTABLES = ["smuggler", "bounty hunter", "informant", "gambler", "pilot for hire", "mercenary"];

// How rooms join, by the kind of place
export const DOORS = { built: ["Door", "Corridor", "Archway", "Stairs"], station: ["Hatch", "Corridor", "Bulkhead door"], wild: ["Passage", "Crawlway", "Narrow gap", "Path"], sewer: ["Grate", "Culvert", "Maintenance door", "Drain mouth"] };
export const doorsOf = (buildingType: string, settlementType: string) =>
  buildingType === "sewer" || buildingType === "sewer access" ? DOORS.sewer : ["cave", "ruin", "wreck", "camp", "trailhead"].includes(buildingType) ? DOORS.wild : settlementType === "station" ? DOORS.station : DOORS.built;

// What each role carries: one item per pattern, picked from the equipment data by name
export const ROLE_GEAR: Record<string, RegExp[]> = {
  dockmaster: [/^datapad$/i, /^commlink/i],
  "customs officer": [/^(blaster pistol|light pistol)$/i, /^binders$/i, /^commlink/i],
  mechanic: [/^(mechanic's kit|astrotech's implements|armormech's implements)$/i, /^(fusion cutter|hydrospanner)$/i],
  pilot: [/^(blaster pistol|light pistol)$/i, /^commlink/i],
  bartender: [/^(hold-out|scattergun|slugpistol)$/i],
  merchant: [/^(hold-out|light pistol)$/i, /^(datapad|credit chip)$/i],
  clerk: [/^(datapad|datacard)$/i],
  medic: [/^(medpac|traumakit)$/i, /^(antitoxkit|bioanalysis kit)$/i],
  officer: [/^(blaster pistol|heavy pistol)$/i, /^(combat suit|fiber armor)$/i, /^commlink/i],
  official: [/^commlink/i, /^datapad$/i],
  overseer: [/^blaster pistol$/i, /^datapad$/i],
  archivist: [/^(datapad|holorecorder)$/i],
  farmer: [/^(chef's kit|biochemist's kit)$/i],
  guard: [/^(blaster rifle|blaster carbine)$/i, /^(combat suit|mesh armor)$/i],
  smuggler: [/^(blaster pistol|heavy pistol|hold-out)$/i, /^(security kit|slicer's kit)$/i],
  fence: [/^(hold-out|vibrodagger)$/i, /^datapad$/i],
  "bounty hunter": [/^(blaster rifle|heavy carbine|wrist launcher)$/i, /^(mesh armor|weave armor)$/i, /^(binders|grappling hook)$/i],
  mercenary: [/^(blaster rifle|blaster carbine|heavy carbine)$/i, /^(combat suit|mesh armor)$/i],
  informant: [/^(commlink|pocket scrambler)$/i, /^(vibrodagger|hold-out)$/i],
  gambler: [/^(sabacc deck|pazaak deck|chance cubes)$/i, /^hold-out$/i],
  "pilot for hire": [/^(blaster pistol|heavy pistol)$/i, /^(mechanic's kit|astrotech's implements)$/i],
};

// Stat blocks a faction fields, by name. The first group is its rank and file, the second its leaders.
export const FORCES: { match: RegExp; troops: RegExp; leaders: RegExp }[] = [
  { match: /trade federation|separatist|banking|techno|czerka|droid/i, troops: /^(B1 Series|B2 Series|BX Series|DSD1|Destroyer Droid|Vulture)/, leaders: /^(T-Series Tactical|Super Tactical|IG-100|Melee Destroyer)/ },
  { match: /hutt|black sun|pirate|syndicate|cartel|crime|bounty|exchange/i, troops: /^(Gamorrean Guard|Trandoshan (Warrior|Hunter)|Weaponized Gonk|Junk Droid|B1 Series, B1-A|Ig Series)/, leaders: /^(Hutt|Trandoshan (Elite|Huntmaster)|IG Series|Mistryl)/ },
  { match: /tusken|raider|tribe|kolkpravis|nomad/i, troops: /^(Tusken (Raider|Brute)|Kolkpravis (Warrior|Blackarm)|Flesh Raider$|Jawa)/, leaders: /^(Tusken Chieftain|Kolkpravis (Tarkhan|Baatar|Khan)|Flesh Raider (Apprentice|Berserker))/ },
  { match: /sith|inquisit|dark/i, troops: /^(Trooper|Purge Trooper|Tuk'ata|Sith Probe)/, leaders: /^(Inquisitor|Imperial (Shadow|Royal) Guard|Dark Side Spirit)/ },
  { match: /./, troops: /^(Trooper|Navy Trooper|Officer, Junior|Navy Pilot|KX-Series)/, leaders: /^(Officer, Senior|Trooper, Captain|ISB|Death Trooper|Imperial (Senate|Guard))/ },
];


// ---------------------------------------------------------------------------------------------
// Eras and the law. Setting, not rules: the books give no era table, so these are the broad
// periods of the setting. An era decides who governs the settled galaxy, which enemies a
// campaign can have, and how hard the law bites in each region: 0 lawless (anything goes),
// 1 frontier (the authority is thinly spread), 2 policed (contraband is seized), 3 strict
// (patrols, checkpoints, restricted weapons too). Planets held by a crime syndicate are lawless
// whatever their region; planets held by the authority are at least policed.
// ---------------------------------------------------------------------------------------------

export interface Era {
  id: string;
  name: string;
  span: string;
  // Who governs where there is law, and who a campaign can be fought against
  authority: string;
  antagonists: string[];
  // Faction names in the setting seeds that mean someone else in this era
  renames: [RegExp, string][];
  law: Record<string, number>;
  summary: string;
}

export const LAW_NAMES = ["lawless", "frontier", "policed", "strict"] as const;
export const lawText = (law: number) => (law === 0 ? "lawless" : `${LAW_NAMES[law]} law`);

export const ERAS: Era[] = [
  {
    id: "old-republic", name: "Old Republic", span: "about 3,650 BBY", authority: "Galactic Republic",
    antagonists: ["Sith Empire", "Hutt Cartel", "Czerka Corporation"],
    renames: [[/galactic empire|empire|first order|new republic/i, "Galactic Republic"], [/separatist/i, "Local militia"], [/rebel/i, "Local militia"]],
    law: { "Deep Core": 2, Core: 3, Colonies: 2, "Inner Rim": 2, "Expansion Region": 1, "Mid Rim": 1, "Outer Rim": 0, "Wild Space": 0, "Unknown Regions": 0 },
    summary: "The Republic and the Jedi Order face a returning Sith Empire; the Outer Rim is left to the Hutts and Czerka.",
  },
  {
    id: "clone-wars", name: "Clone Wars", span: "22-19 BBY", authority: "Galactic Republic",
    antagonists: ["Separatist Alliance", "Trade Federation", "Hutt Cartel", "Black Sun"],
    renames: [[/galactic empire|empire|first order|new republic/i, "Galactic Republic"], [/separatist/i, "Separatist Alliance"], [/rebel/i, "Local militia"]],
    law: { "Deep Core": 3, Core: 3, Colonies: 3, "Inner Rim": 2, "Expansion Region": 2, "Mid Rim": 1, "Outer Rim": 1, "Wild Space": 0, "Unknown Regions": 0 },
    summary: "Clone armies of the Republic against the droid armies of the Separatists; the underworld profits from both.",
  },
  {
    id: "galactic-civil-war", name: "Galactic Civil War", span: "0-4 ABY", authority: "Galactic Empire",
    antagonists: ["Galactic Empire", "Black Sun", "Hutt Cartel"],
    renames: [[/galactic republic|new republic|first order|^empire/i, "Galactic Empire"], [/separatist/i, "Local militia"]],
    law: { "Deep Core": 3, Core: 3, Colonies: 3, "Inner Rim": 2, "Expansion Region": 2, "Mid Rim": 2, "Outer Rim": 1, "Wild Space": 0, "Unknown Regions": 0 },
    summary: "The Empire rules by fear; the Rebel Alliance fights back from hidden bases; the Hutts and Black Sun run the Rim.",
  },
  {
    id: "new-republic", name: "New Republic", span: "5-28 ABY", authority: "New Republic",
    antagonists: ["Imperial Remnant", "Hutt Cartel", "Black Sun"],
    renames: [[/galactic republic|rebel/i, "New Republic"], [/galactic empire|^empire|first order/i, "Imperial Remnant"], [/separatist/i, "Local militia"]],
    law: { "Deep Core": 1, Core: 2, Colonies: 2, "Inner Rim": 1, "Expansion Region": 1, "Mid Rim": 1, "Outer Rim": 0, "Wild Space": 0, "Unknown Regions": 1 },
    summary: "A young republic disarms and looks inward; warlords of the fallen Empire hold out in the Deep Core and beyond.",
  },
  {
    id: "first-order", name: "First Order", span: "34-35 ABY", authority: "First Order",
    antagonists: ["First Order", "Hutt Cartel"],
    renames: [[/galactic republic|new republic|galactic empire|^empire/i, "First Order"], [/rebel/i, "Resistance"], [/separatist/i, "Local militia"]],
    law: { "Deep Core": 3, Core: 3, Colonies: 2, "Inner Rim": 2, "Expansion Region": 1, "Mid Rim": 1, "Outer Rim": 1, "Wild Space": 0, "Unknown Regions": 3 },
    summary: "The First Order strikes from the Unknown Regions and seizes the Core; the Resistance scatters.",
  },
];
export const DEFAULT_ERA = "galactic-civil-war";
// A world made before eras is set in the Galactic Civil War, the campaign default
export const eraOf = (world: Pick<World, "era">): Era => ERAS.find((e) => e.id === world.era) ?? ERAS.find((e) => e.id === DEFAULT_ERA)!;
export const eraById = (id?: string): Era => ERAS.find((e) => e.id === id || e.name === id) ?? ERAS.find((e) => e.id === DEFAULT_ERA)!;
// A faction named in the setting seeds, as it is called in the era
export const eraFaction = (name: string, era: Era) => era.renames.find(([pattern]) => pattern.test(name))?.[1] ?? name;
// Who holds a generated system: the authority more often than not, else the era's enemies or locals
export const eraFactions = (era: Era) => [era.authority, era.authority, ...era.antagonists, "Local militia", "Czerka Corporation", "Tusken tribes"];
export const CRIME = /hutt|black sun|pirate|syndicate|cartel|crime|exchange|smuggler/i;

// How hard the law bites in an area (see above)
export function lawAt(world: World, areaId: string): number {
  const era = eraOf(world);
  const region = ancestor(world, areaId, "region");
  const planet = ancestor(world, areaId, "planet");
  const system = ancestor(world, areaId, "system");
  const faction = planet?.faction ?? system?.faction ?? "";
  let law = era.law[region?.type ?? region?.name ?? ""] ?? 1;
  if (CRIME.test(faction) || /tusken|raider/i.test(faction)) law = 0;
  else if (faction === era.authority) law = Math.max(law, 2);
  return law;
}

// Loot caches: container names, equipment categories (optionally only names matching `only`),
// enhanced item types and how often one turns up, and credits as a share of what a character is
// expected to earn over the party's current level. `rare` caches reach one rarity higher.
export const LOOT: Record<string, { names: string[]; equipment: string[]; only?: RegExp; enhanced: string[]; enhancedChance: number; credits: number; rare?: boolean }> = {
  armory: { names: ["Weapons locker", "Arms rack"], equipment: ["Weapon", "Armor", "Ammunition", "Explosive"], enhanced: ["Weapon", "Armor", "Shield", "ItemModification"], enhancedChance: 0.25, credits: 0 },
  medical: { names: ["Medical cabinet", "Supply cart"], equipment: ["Medical", "Kit"], only: /medpac|traumakit|antitoxkit|emergency battery|repair kit|bioanalysis|biochemist|prosthesis/i, enhanced: ["Consumable", "Consumable", "CyberneticAugmentation"], enhancedChance: 0.4, credits: 0 },
  workshop: { names: ["Parts bin", "Tool chest"], equipment: ["Tool", "Kit", "Utility"], enhanced: ["ItemModification", "DroidCustomization"], enhancedChance: 0.3, credits: 0.005 },
  cargo: { names: ["Cargo crate", "Shipping container"], equipment: ["Storage", "LifeSupport", "Utility", "AlcoholicBeverage", "Clothing", "Ammunition"], enhanced: ["Consumable"], enhancedChance: 0.1, credits: 0.01 },
  stash: { names: ["Hidden stash", "False-bottomed crate"], equipment: ["Spice", "Explosive", "GamingSet", "MusicalInstrument", "WeaponOrArmorAccessory"], enhanced: ["Consumable", "AdventuringGear"], enhancedChance: 0.3, credits: 0.04 },
  stage: { names: ["Instrument case", "Amp locker"], equipment: ["MusicalInstrument"], enhanced: [], enhancedChance: 0, credits: 0.005 },
  coin: { names: ["Strongbox", "Till"], equipment: ["DataRecordingAndStorage"], only: /credit chip|datapad|datacard/i, enhanced: [], enhancedChance: 0, credits: 0.03 },
  vault: { names: ["Vault", "Wall safe"], equipment: [], enhanced: ["Weapon", "Armor", "Shield", "Focus", "CyberneticAugmentation"], enhancedChance: 0.8, credits: 0.15, rare: true },
  relic: { names: ["Reliquary", "Sealed casket"], equipment: [], enhanced: ["Focus", "Weapon", "Armor", "Shield"], enhancedChance: 0.9, credits: 0.02, rare: true },
  intel: { names: ["Data terminal", "File locker"], equipment: ["DataRecordingAndStorage", "Communications"], enhanced: [], enhancedChance: 0, credits: 0.01 },
  remains: { names: ["Abandoned pack", "Scattered remains"], equipment: ["Utility", "LifeSupport", "Weapon", "Medical"], enhanced: ["Consumable"], enhancedChance: 0.1, credits: 0.01 },
};

// Ships by size: what they are, and how many weapons they mount
export const SHIP_ROLES: Record<string, { roles: string[]; weapons: number }> = {
  Tiny: { roles: ["Courier drone", "Escape pod", "Scout skiff"], weapons: 1 },
  Small: { roles: ["Starfighter", "Interceptor", "Shuttle", "Courier"], weapons: 2 },
  Medium: { roles: ["Light freighter", "Transport", "Gunship", "Yacht"], weapons: 3 },
  Large: { roles: ["Corvette", "Frigate", "Bulk freighter"], weapons: 4 },
  Huge: { roles: ["Cruiser", "Carrier", "Star destroyer"], weapons: 6 },
  Gargantuan: { roles: ["Battleship", "Dreadnought"], weapons: 8 },
};

// Encounter budgets: XP per character by level for easy, medium, hard and deadly fights, and the
// multiplier for the number of opponents. These are the 5th edition figures SW5e is built on.
const XP_BUDGET: number[][] = [
  [25, 50, 75, 100], [50, 100, 150, 200], [75, 150, 225, 400], [125, 250, 375, 500], [250, 500, 750, 1100],
  [300, 600, 900, 1400], [350, 750, 1100, 1700], [450, 900, 1400, 2100], [550, 1100, 1600, 2400], [600, 1200, 1900, 2800],
  [800, 1600, 2400, 3600], [1000, 2000, 3000, 4500], [1100, 2200, 3400, 5100], [1250, 2500, 3800, 5700], [1400, 2800, 4300, 6400],
  [1600, 3200, 4800, 7200], [2000, 3900, 5900, 8800], [2100, 4200, 6300, 9500], [2400, 4900, 7300, 10900], [2800, 5700, 8500, 12700],
];
export const groupMultiplier = (count: number) => (count <= 1 ? 1 : count === 2 ? 1.5 : count <= 6 ? 2 : count <= 10 ? 2.5 : 3);

export function encounterBudget(partyLevel: number, partySize: number, danger: number): number {
  if (danger <= 0) return 0;
  const row = XP_BUDGET[Math.min(20, Math.max(1, Math.round(partyLevel))) - 1];
  return row[Math.min(4, Math.round(danger)) - 1] * Math.max(1, partySize);
}

// Enhanced item rarities a party of this level can expect to find; the best caches reach one higher
export function lootRarities(partyLevel: number, rare = false): string[] {
  const ladder = ["Standard", "Premium", "Prototype", "Advanced", "Legendary"];
  const top = Math.min(ladder.length - 1, Math.floor((partyLevel - 1) / 4) + (rare ? 1 : 0));
  return ladder.slice(Math.max(0, top - 1), top + 1);
}

const SYLLABLES = {
  start: ["Ka", "Tor", "Bes", "Dan", "Ry", "Ord", "Nal", "Vel", "Xa", "Mon", "Ith", "Zel", "Cor", "Dra", "Fel", "Gar", "Hos", "Jak", "Lo", "Myr", "Nar", "On", "Pol", "Quar", "Rak", "Sul", "Tal", "Ul", "Var", "Yav", "Ans", "Bri", "Cato", "Dor"],
  middle: ["a", "e", "i", "o", "u", "an", "en", "or", "ar", "il", "ess", "oo", "at", "in"],
  end: ["dor", "tine", "ria", "nar", "wan", "sk", "th", "is", "os", "ra", "lon", "dine", "var", "meer", "to", "bah", "len", "phus", "rin", "x"],
};
// Given names by gender (2026-10-30; the user: "assign gender to NPCs and have this inform name generation"): "other" is for the few
// who are neither, and takes the names that suit anyone
export type Gender = "male" | "female" | "other";
export const GIVEN_NAMES: Record<Gender, string[]> = {
  male: ["Jace", "Tycho", "Dax", "Vex", "Bren", "Kaiden", "Rook", "Orin", "Hesk", "Dorn", "Venn", "Corran", "Dallan", "Evar", "Garen", "Harlo", "Joss", "Kellan", "Lorn", "Marek", "Niko", "Oren", "Pell", "Quinn", "Raff", "Soren", "Teric", "Ulric", "Brix", "Teodor"],
  female: ["Kira", "Mara", "Liana", "Zara", "Nyra", "Talia", "Mirel", "Sabe", "Juno", "Ilya", "Brynn", "Cala", "Deya", "Elara", "Faye", "Greta", "Hana", "Isha", "Kessa", "Lenna", "Maris", "Neela", "Odessa", "Pria", "Rhea", "Sela", "Tamsin", "Una", "Vela", "Yara"],
  other: ["Cass", "Lyn", "Senn", "Kit", "Ren", "Sage", "Tarn", "Vale", "Arlo", "Rowan", "Ash", "Wynn"],
};
const LAST_NAMES = ["Antilla", "Vos", "Syndar", "Kryze", "Bane", "Vizla", "Fenn", "Cobb", "Valen", "Solus", "Wren", "Onyo", "Kestra", "Dromar", "Thul", "Organa", "Tarkas", "Maro", "Quill", "Renz",
  "Adare", "Brask", "Calder", "Dane", "Eres", "Falk", "Grell", "Harrow", "Idris", "Jorrin", "Kade", "Lothe", "Marsh", "Nox", "Orrin", "Pryce", "Quen", "Rask", "Sable", "Tane", "Ulaan", "Varro", "Wick", "Xan",
  "Yarrow", "Zane", "Ardent", "Bexley", "Corso", "Dray", "Esker", "Fallow", "Garrow", "Holt", "Ives", "Jarek", "Kolb", "Lanner", "Mace", "Nara", "Ostrander", "Perrin", "Rhode", "Skiff", "Torrin", "Umber", "Verro", "Wexler"];

// Families: everyone with a family name is of one family and one species. A member is related to one who was there before, and the
// tie between any two is the strongest chain of such links (each link has a strength; a chain's is their product).
export type Kin = "parent" | "child" | "sibling" | "spouse" | "cousin";
export interface Family {
  name: string;
  species: string;
  // `kin` is what this member is to `to` (the first member has neither)
  members: { id: string; given: string; to?: string; kin?: Kin }[];
}
export const KIN_TIE: Record<Kin, number> = { spouse: 0.6, parent: 0.7, child: 0.7, sibling: 0.6, cousin: 0.35 };
export const SHIP_WORDS = [["Wandering", "Silent", "Crimson", "Lucky", "Iron", "Second", "Distant", "Broken", "Golden", "Last"], ["Star", "Kestrel", "Venture", "Horizon", "Mynock", "Gambit", "Promise", "Comet", "Nexu", "Dawn"]];

// ---------------------------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------------------------

export interface Context {
  world: World;
  random: Random;
  catalog: WorldCatalog;
  names: Set<string>;
}

export const nextId = (world: World, prefix: string) => `${prefix}${++world.counter}`;

export function uniqueName(ctx: Context, make: () => string): string {
  for (let i = 0; i < 30; i++) {
    const name = make();
    if (!ctx.names.has(name)) {
      ctx.names.add(name);
      return name;
    }
  }
  // Every plain name is taken: tell this one apart by a place name
  const name = `${placeName(ctx.random)} ${make()}`;
  ctx.names.add(name);
  return name;
}

export const placeName = (r: Random) => r.pick(SYLLABLES.start) + (r.chance(0.6) ? r.pick(SYLLABLES.middle) : "") + r.pick(SYLLABLES.end);
const pickSurname = (r: Random, taken: (name: string) => boolean): string => {
  const free = LAST_NAMES.filter((n) => !taken(n));
  if (free.length) return r.pick(free);
  // Every plain family name is in use: make one
  for (;;) {
    const name = placeName(r);
    if (!taken(name)) return name;
  }
};

// A name for a new person of this species: a gender, a given name that suits it, and a family. A third of the time they are of a
// family of that species already in the world (a family name is never shared by two species), related to one of its members.
export function personFor(ctx: Context, species: string, id: string) {
  return personIn((ctx.world.families ??= {}), ctx.random, species, id);
}
// The same on a set of families of its own (a nemesis made while playing is named with the world's families; see GameBoard)
export function personIn(families: Record<string, Family>, r: Random, species: string, id: string): { name: string; gender: Gender; family: string } {
  const gender: Gender = r.chance(0.04) ? "other" : r.chance(0.5) ? "male" : "female";
  const sameSpecies = Object.values(families).filter((f) => f.species === species);
  const family = sameSpecies.length && r.chance(0.35) ? r.pick(sameSpecies) : undefined;
  const lend = (g: Gender, used: Set<string>) => {
    const free = GIVEN_NAMES[g].filter((n) => !used.has(n));
    return r.pick(free.length ? free : GIVEN_NAMES[g]);
  };
  if (family) {
    const f = family;
    const to = r.pick(f.members);
    const hasSpouse = f.members.some((m) => m.kin === "spouse" && (m.id === to.id || m.to === to.id));
    const hasParent = f.members.some((m) => (m.id === to.id && m.kin === "child") || (m.to === to.id && m.kin === "parent"));
    const roll = r.next();
    const kin: Kin = roll < 0.3 ? "sibling" : roll < 0.55 ? "child" : roll < 0.75 && !hasSpouse ? "spouse" : roll < 0.85 && !hasParent ? "parent" : "cousin";
    const given = lend(gender, new Set(f.members.map((m) => m.given)));
    f.members.push({ id, given, to: to.id, kin });
    return { name: `${given} ${f.name}`, gender, family: f.name };
  }
  const surname = pickSurname(r, (n) => !!families[n]);
  const given = lend(gender, new Set());
  families[surname] = { name: surname, species, members: [{ id, given }] };
  return { name: `${given} ${surname}`, gender, family: surname };
}
export const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function makeArea(ctx: Context, kind: AreaKind, parentId: string | null, fields: Partial<Area> & { name: string; type: string }): Area {
  const area: Area = {
    id: nextId(ctx.world, "a"),
    kind,
    parentId,
    description: "",
    tags: [],
    position: { x: 0, y: 0, z: 0 },
    danger: 0,
    occupants: [],
    ships: [],
    loot: [],
    ...fields,
  };
  ctx.world.areas[area.id] = area;
  return area;
}

// Children and paths by area, rebuilt when the world has grown since it was last asked for
interface WorldIndex {
  stamp: string;
  children: Map<string, Area[]>;
  paths: Map<string, Path[]>;
}
export const indexes = new WeakMap<World, WorldIndex>();

export function indexOf(world: World): WorldIndex {
  const stamp = `${world.counter}:${world.paths.length}`;
  let index = indexes.get(world);
  if (index && index.stamp === stamp) return index;
  index = { stamp, children: new Map(), paths: new Map() };
  for (const area of Object.values(world.areas)) {
    if (!area.parentId) continue;
    const list = index.children.get(area.parentId);
    if (list) list.push(area);
    else index.children.set(area.parentId, [area]);
  }
  for (const path of world.paths) {
    for (const end of [path.from, path.to]) {
      const list = index.paths.get(end);
      if (list) list.push(path);
      else index.paths.set(end, [path]);
    }
  }
  indexes.set(world, index);
  return index;
}

export const childrenOf = (world: World, id: string): Area[] => indexOf(world).children.get(id) ?? [];

// Ancestors from the galaxy down to the area itself
export function trailOf(world: World, id: string): Area[] {
  const trail: Area[] = [];
  for (let area: Area | undefined = world.areas[id]; area; area = area.parentId ? world.areas[area.parentId] : undefined) trail.unshift(area);
  return trail;
}

export const ancestor = (world: World, id: string, kind: AreaKind) => trailOf(world, id).find((a) => a.kind === kind);

export const distance = (a: Area, b: Area) => Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z);

export const linked = (world: World, a: string, b: string) => world.paths.some((p) => (p.from === a && p.to === b) || (p.from === b && p.to === a));

export function addPath(world: World, from: Area, to: Area, label: string, travel: string, extra: Partial<Path> = {}): Path | undefined {
  const kind = PATH_KIND[from.kind];
  if (!kind || from.kind !== to.kind || from.id === to.id || linked(world, from.id, to.id)) return undefined;
  const path: Path = { id: nextId(world, "p"), from: from.id, to: to.id, kind, label, travel, ...extra };
  world.paths.push(path);
  return path;
}

// Joins a group into one network: a minimum spanning tree by distance (so links are short and
// sensible), plus a few extra links between near neighbours so there is more than one way round
export function connectGroup(ctx: Context, group: Area[], describe: (a: Area, b: Area) => { label: string; travel: string } & Partial<Path>, extraChance: number) {
  if (group.length < 2) return;
  const joined = [group[0]];
  const rest = group.slice(1);
  while (rest.length) {
    let best = { d: Infinity, from: joined[0], index: 0 };
    rest.forEach((candidate, index) => {
      for (const from of joined) {
        const d = distance(from, candidate);
        if (d < best.d) best = { d, from, index };
      }
    });
    const [to] = rest.splice(best.index, 1);
    const { label, travel, ...extra } = describe(best.from, to);
    addPath(ctx.world, best.from, to, label, travel, extra);
    joined.push(to);
  }
  for (const area of group) {
    if (!ctx.random.chance(extraChance)) continue;
    const near = group.filter((o) => o.id !== area.id && !linked(ctx.world, area.id, o.id)).sort((a, b) => distance(area, a) - distance(area, b))[0];
    if (near) {
      const { label, travel, ...extra } = describe(area, near);
      addPath(ctx.world, area, near, label, travel, extra);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Who and what is where
// ---------------------------------------------------------------------------------------------

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// The equipment a stat block is shown using: its weapon attacks and its armor, matched by name
export function statBlockLoadout(monster: Sw5eMonster, equipment: Sw5eEquipment[]): string[] {
  const found = new Set<string>();
  const match = (text: string, categories: string[]) => {
    const wanted = normalize(text);
    if (!wanted) return;
    const candidates = equipment
      .filter((e) => categories.includes(e.equipmentCategory) && normalize(e.name).length > 3 && wanted.includes(normalize(e.name)))
      .sort((a, b) => b.name.length - a.name.length);
    if (candidates[0]) found.add(candidates[0].name);
  };
  for (const behavior of monster.behaviors ?? []) {
    if (behavior.attackType === "MeleeWeapon" || behavior.attackType === "RangedWeapon") match(behavior.name, ["Weapon", "Explosive"]);
  }
  match(monster.armorType ?? "", ["Armor"]);
  return [...found];
}

// "range 100/400 ft." or "reach 5 ft." as feet
export const attackRange = (text = ""): { range?: number; long?: number } => {
  const found = text.match(/(\d+)(?:\/(\d+))?\s*ft/);
  return found ? { range: Number(found[1]), ...(found[2] ? { long: Number(found[2]) } : {}) } : {};
};

// ---------------------------------------------------------------------------------------------
// What a stat block does in a fight, read from its actions, traits and reactions. The numbers are
// the ones printed in the text; only the wording is matched here, never a creature's name.
// ---------------------------------------------------------------------------------------------

// A saving throw that comes with a hit or an action: "a DC 15 Constitution saving throw, taking
// 18 (4d8) poison damage on a failed save, or half as much on a successful one", "or become frightened"
export interface StatSave {
  dc: number;
  ability: string;
  damage?: string;
  damageType?: string;
  half?: boolean;
  conditions?: string[];
  // Turns the conditions last (10 to the minute)
  rounds?: number;
}

export interface StatAttack {
  name: string;
  bonus: number;
  damage: string;
  damageType?: string;
  ranged: boolean;
  // Reach, or the normal range of a ranged attack, in feet; `long` is the long range
  range: number;
  long?: number;
  // What the hit brings with it: extra damage and a saving throw
  extra?: { dice: string; type?: string };
  save?: StatSave;
  // "the target is grappled (escape DC 16) if it is Large or smaller", and restrained while it lasts (2026-10-26: read, it was ignored)
  grapple?: { dc: number; maxSize?: string; restrains?: boolean };
}

export interface StatSpecial extends Partial<StatSave> {
  name: string;
  text: string;
  // The area it fills: "30-foot cone", "10-foot cube", "10-foot-radius sphere", and how far away it can be aimed
  shape?: "cone" | "cube" | "sphere" | "line" | "cylinder";
  size?: number;
  range?: number;
  // Limits: recharges on this roll of a d6 or more, so many times in a fight
  recharge?: number;
  perFight?: number;
}

export interface StatTrait {
  name: string;
  text: string;
  kind: "packTactics" | "regeneration" | "charge" | "reckless" | "sneakAttack" | "aggressive" | "legendaryResistance" | "flyby" | "evasion" | "forceResistance" | "other";
  // Hit points regained, the feet a charge needs, the extra damage, uses a day
  amount?: number;
  feet?: number;
  dice?: string;
  type?: string;
  save?: StatSave;
}

export interface StatReaction {
  name: string;
  text: string;
  kind: "acBonus" | "halve" | "other";
  amount?: number;
  against?: "melee" | "ranged" | "any";
}

export interface StatProfile {
  attacks: StatAttack[];
  // The attacks made on its turn, by name, in order ("makes two attacks: one with its bite and one with its claws")
  multiattack?: string[];
  specials: StatSpecial[];
  traits: StatTrait[];
  reactions: StatReaction[];
  resistances?: string[];
  vulnerabilities?: string[];
  immunities?: string[];
  conditionImmunities?: string[];
  // The powers it casts (a Forcecasting or Techcasting trait), read from the trait's own text: see castingOf
  casting?: StatCasting;
}
// (2026-11-16) A stat block's casting: force or tech, its caster level, points, save DC and attack bonus, and the powers it knows by name (as
// powers.json has them), at will, by level, or so many times a day
export interface StatCasting {
  tradition: "force" | "tech";
  level: number;
  points?: number;
  dc?: number;
  attack?: number;
  powers: { name: string; level: number; perDay?: number }[];
}

const COUNT_WORDS: Record<string, number> = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };
const ABILITY_NAMES = "Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma";
export const DICE = "\\d+d\\d+(?:\\s*[+-]\\s*\\d+)?";
export const compactDice = (dice: string) => dice.replace(/\s+/g, " ").replace(/ ?([+-]) ?/g, " $1 ").trim();
const conditionNames: string[] = (conditionData as { name: string }[]).map((c) => c.name.toLowerCase());
const conditionPattern = new RegExp(`\\b(?:be|become|becomes|is|are|been|gain|gains|knocked)\\s+(?:also\\s+|then\\s+)?(${conditionNames.join("|")})\\b`, "gi");

// How long an effect lasts in turns (10 to the minute); an unstated duration is one turn
const roundsOf = (text: string): number => {
  const span = text.match(/for (?:up to )?(\d+) (round|minute|hour)/i);
  if (span) return Math.min(100, Number(span[1]) * ({ round: 1, minute: 10, hour: 600 } as Record<string, number>)[span[2].toLowerCase()]);
  return 1;
};

// "must succeed on a DC 15 Constitution saving throw ... or be paralyzed": the DC, the damage on a
// failed save and the conditions
export function saveIn(text: string): StatSave | undefined {
  const found = text.match(new RegExp(`DC (\\d+) (${ABILITY_NAMES}) saving throw`, "i"));
  if (!found) return undefined;
  const after = text.slice(found.index! + found[0].length);
  const damage = after.match(new RegExp(`(?:taking|takes?|suffer\\w*) (?:an extra |an additional )?\\d+ \\((${DICE})\\) (\\w+) damage`, "i"));
  const conditions: string[] = [];
  for (const c of after.matchAll(conditionPattern)) if (!conditions.includes(c[1].toLowerCase())) conditions.push(c[1].toLowerCase());
  // "knocked prone" and the like are caught by the pattern; so are "is also poisoned"
  return {
    dc: Number(found[1]),
    ability: found[2].toLowerCase(),
    ...(damage ? { damage: compactDice(damage[1]), damageType: damage[2].toLowerCase() } : {}),
    half: /half as much|half damage/i.test(after),
    ...(conditions.length ? { conditions, rounds: roundsOf(after) } : {}),
  };
}

// The attacks named in a Multiattack, by name and count: "makes four blaster rifle attacks",
// "makes two attacks: one with its bite and one with its claws", "attacks twice with Force Saber",
// "makes 2 Lightsaber Strikes". An action that is not a weapon attack is left out; when the text
// names no attack the creature has, its best attack is made the stated number of times.
export function multiattackOf(text: string, attacks: StatAttack[]): string[] | undefined {
  if (!attacks.length) return undefined;
  const words = "one|two|three|four|five|six|seven|eight|once|twice|a|an|\\d+";
  const countOf = (word: string) => ({ once: 1, twice: 2 } as Record<string, number>)[word] ?? COUNT_WORDS[word] ?? (Number(word) || 0);
  const flat = (name: string) => name.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/ +/g, " ").trim();
  const named = (a: StatAttack, within: string) => new RegExp(`\\b${flat(a.name)}s?\\b`).test(within);
  const out: string[] = [];
  for (const sentence of text.split(/(?<=\.)\s+/)) {
    // Of two alternatives ("one bite attack or one pummel attack") the first is made
    const plain = flat(sentence).split(/ or (?:uses?|takes?|can use|makes? (?:a|one|two))\b/)[0].split(/ or (?=(?:one|two|three|once|twice|\d+) )/)[0];
    const parts: string[] = [];
    // "one with its bite and two with its claws": a count before each "with"
    for (const w of plain.matchAll(new RegExp(`\\b(${words})\\b(?: attacks?)? with (?:its |his |her |their |the |a |an )?([a-z0-9 ]+?)(?= and | or |$)`, "g"))) {
      const target = attacks.find((a) => named(a, w[2]));
      if (target) for (let i = 0; i < countOf(w[1]); i++) parts.push(target.name);
    }
    if (!parts.length) {
      // "attacks twice with Force Saber", "makes two attacks with its blaster", "makes four blaster rifle attacks"
      const total = plain.match(new RegExp(`\\b(?:attacks? (once|twice)|(one|two|three|four|five|six|seven|eight|\\d+) (?:[a-z0-9 ]+ )?attacks?)\\b`));
      const count = total ? countOf(total[1] ?? total[2]) : 0;
      if (count) {
        const mentioned = attacks.filter((a) => named(a, plain));
        const pool = mentioned.length ? mentioned : [[...attacks].sort((a, b) => b.bonus - a.bonus)[0]];
        for (let i = 0; i < count; i++) parts.push(pool[i % pool.length].name);
      } else {
        // "makes 2 Lightsaber Strikes": a count, then the attack's name
        for (const a of attacks) {
          const m = plain.match(new RegExp(`\\b(${words}) ${flat(a.name)}s?\\b`));
          if (m) for (let i = 0; i < countOf(m[1]); i++) parts.push(a.name);
        }
      }
    }
    out.push(...parts);
  }
  return out.length ? out : undefined;
}

// One weapon attack of a stat block. The data types most of them (attackType, attackBonus, damageRoll);
// those it leaves untyped are read from their own text: "Melee Weapon Attack: +9 to hit, reach 10 ft.,
// one target. Hit: 24 (4d8 + 6) kinetic damage."
export function attackFrom(b: NonNullable<Sw5eMonster["behaviors"]>[number]): StatAttack | undefined {
  const text = b.description ?? "";
  // ("Hit:" as the books have it; some stat blocks write "Hit 3 (1d4 + 2)" or "hit 12 (2d6+5)", and "Attack +9" with no colon)
  const hit = text.split(/\bHit(?::|\s+(?=\d))/i)[1] ?? "";
  const typed = (b.attackType === "MeleeWeapon" || b.attackType === "RangedWeapon") && !!b.damageRoll;
  const written = text.match(/\b(melee|ranged)(?: or (?:melee|ranged))? (?:weapon|power|spell|tech|force) attack:?\s*\+?(\d+) to hit/i);
  if (!typed && !written) return undefined;
  const damage = typed ? { dice: b.damageRoll!, type: b.damageType } : hit.match(new RegExp(`\\d+ \\((${DICE})\\) (\\w+) damage`, "i")) && { dice: hit.match(new RegExp(`\\d+ \\((${DICE})\\) (\\w+) damage`, "i"))![1], type: hit.match(new RegExp(`\\d+ \\((${DICE})\\) (\\w+) damage`, "i"))![2] };
  if (!damage) return undefined;
  const ranged = typed ? b.attackType === "RangedWeapon" : /^ranged/i.test(written![1]);
  const feet = attackRange(typed ? b.range : text.match(/(?:reach|range) [^,]*ft/i)?.[0]);
  const extra = hit.match(new RegExp(`(?:plus|and|&|an extra|additional)\\s+(?:an extra |an additional )?\\d+ \\((${DICE})\\) (\\w+) damage`, "i"));
  const save = saveIn(hit);
  const held = hit.match(/target is grappled \(escape DC (\d+)\)/i);
  const grapple = held ? { dc: Number(held[1]), ...(hit.match(/if it is (tiny|small|medium|large|huge|gargantuan) or smaller/i) ? { maxSize: hit.match(/if it is (tiny|small|medium|large|huge|gargantuan) or smaller/i)![1].replace(/^./, (c) => c.toUpperCase()) } : {}), ...(/(?:until|while) (?:this|the) grapple[^.]*restrained|grappled and restrained|restrained until/i.test(hit) ? { restrains: true } : {}) } : undefined;
  return {
    name: b.name,
    bonus: typed ? b.attackBonus ?? 0 : Number(written![2]),
    damage: compactDice(damage.dice),
    damageType: damage.type?.toLowerCase(),
    ranged,
    range: feet.range ?? (ranged ? 80 : 5),
    ...(feet.long ? { long: feet.long } : ranged && feet.range ? { long: feet.range * 4 } : {}),
    ...(extra && !/saving throw[^.]*taking/i.test(extra[0]) ? { extra: { dice: compactDice(extra[1]), type: extra[2].toLowerCase() } } : {}),
    ...(save ? { save } : {}),
    ...(grapple ? { grapple } : {}),
  };
}

// A stat block (the Voxyn) that wrote its attacks inside its Multiattack entry: "Bite. Melee Weapon Attack: +9 to hit, ... Tail. Melee Weapon
// Attack: ...". Each is read as an attack of its own, up to the next one's name.
export function embeddedAttacks(b: NonNullable<Sw5eMonster["behaviors"]>[number]): NonNullable<Sw5eMonster["behaviors"]> {
  const text = b.description ?? "";
  const heads = [...text.matchAll(/(?:^|\s)([A-Z][a-z]+(?: [A-Z][a-z]+)*)\.\s+(?=(?:Melee|Ranged)(?: or (?:Melee|Ranged))? (?:Weapon|Power) Attack)/g)];
  return heads.map((m, i) => ({ ...b, name: m[1], attackType: "None", damageRoll: undefined, description: text.slice(m.index! + m[0].length, heads[i + 1]?.index ?? text.length) }));
}

// A casting trait's powers (2026-11-16, for the shooter's casters; none is named here): the text lists them under "At will:", "1st-level:",
// "3/day each:" and the like ("At-Will: denounce, force disarm ... 1st level: dark side tendrils ..."; "element of surprise (3/day)"), then
// says the caster's level, ability, save DC, attack bonus and points. A listed name counts only where powers.json has a power of that name.
const POWER_BY_NAME = new Map((powerData as { name: string; level: number; powerType: string }[]).map((p) => [p.name.toLowerCase(), p]));
export function castingOf(name: string, text: string): StatCasting | undefined {
  if (!/cast/i.test(name)) return undefined;
  const flat = text.replace(/\s+/g, " ");
  const marker = /\b(at[- ]will|(\d+)(?:st|nd|rd|th)[- ]level|(\d+)\s*\/\s*day(?: each)?)\s*:/gi;
  const heads = [...flat.matchAll(marker)];
  // (one stat block lists its powers with no heads: "can innately cast the following tech powers (tech save DC 14): a, b (3/day), c")
  const sections = heads.length
    ? heads.map((m, i) => ({ head: m, body: flat.slice(m.index! + m[0].length, heads[i + 1]?.index ?? flat.length) }))
    : [{ head: null as RegExpMatchArray | null, body: flat.split(/powers?(?: \([^)]*\))?:/i)[1] ?? "" }];
  const powers: StatCasting["powers"] = [];
  for (const { head, body } of sections) {
    // (the list runs until the sentence that describes the caster)
    const list = body.split(/\.\s|\s(?=The |It |Its |It's |Abeloth |Her |His )/)[0];
    for (const raw of list.split(/,|\band\b/)) {
      const each = raw.trim().match(/^([a-z' /-]+?)\s*(?:\((\d+)\s*\/\s*day\))?\.?$/i);
      const power = each && POWER_BY_NAME.get(each[1].trim().toLowerCase());
      if (!power || powers.some((p) => p.name === power.name)) continue;
      const perDay = each[2] ? Number(each[2]) : head?.[3] ? Number(head[3]) : undefined;
      powers.push({ name: power.name, level: Number(power.level) || 0, ...(perDay ? { perDay } : {}) });
    }
  }
  if (!powers.length) return undefined;
  const tradition: "force" | "tech" = /tech/i.test(name) || /tech (?:save|points|powers)|techcast/i.test(flat) ? "tech" : "force";
  const level = Number(flat.match(/(\d+)(?:st|nd|rd|th)[- ]level (?:force|tech)[- ]?caster/i)?.[1] ?? 0) || Math.max(1, ...powers.map((p) => p.level * 2 - 1));
  const points = flat.match(/(\d+) (?:force|tech) points/i);
  const dc = flat.match(/DC ?(\d+)/i);
  const attack = flat.match(/\+ ?(\d+) to hit/i);
  return { tradition, level, ...(points ? { points: Number(points[1]) } : {}), ...(dc ? { dc: Number(dc[1]) } : {}), ...(attack ? { attack: Number(attack[1]) } : {}), powers };
}

// ---------------------------------------------------------------------------------------------
// Room layouts. Every room of a building is a rectangle of 5-foot squares on one grid for the
// whole building, so rooms that open off each other share a wall and the door sits in it. Each
// room is then dressed for what it is for, and whoever and whatever is in it is given a square.
// The dressing follows how floor plans for the tabletop are usually drawn: furniture against the
// walls with the middle left to walk in, a counter between staff and public, tables with seats
// in public rooms, crates in stacks that give cover, a dais or command table at the far end from
// the way in, sentries by the doors, and a quiet way in through a back room.
// ---------------------------------------------------------------------------------------------

export type Side = "n" | "e" | "s" | "w";
export type AssetKind = "door" | "exit" | "window" | "secret" | "furniture" | "npc" | "loot" | "ship" | "stairs";

export interface RoomAsset {
  id: string;
  kind: AssetKind;
  name: string;
  // The squares it stands on, counted from the room's north-west corner
  x: number;
  y: number;
  w: number;
  h: number;
  // Doors, windows and secret ways are set in a wall
  side?: Side;
  // In a fight in the open (a district), what it stands on: a height in levels (a roof or a
  // catwalk is above the street), and how high it stands (a building, which a shot cannot pass)
  z?: number;
  height?: number;
  // Nobody can stand on it; a creature behind it has cover
  blocks?: boolean;
  cover?: boolean;
  // A flight of stairs set in a room's floor: the way it climbs (its foot is the square beyond its other end)
  toward?: Side;
  // A window: how big it is and how it is shut (see "Windows")
  pane?: Pane;
  // The path a door is, the room it leads to, or the occupant, cache or ship the asset stands for
  ref?: string;
  to?: string;
  // A door that is no door: the join of two parts of one stairwell (a landing and the flight that leaves it), drawn as an opening in no wall and
  // crossed by walking onto it (see "Stair blocks")
  seam?: boolean;
  // A holding cell or slave pen: the DC of its lock and whether it has been opened (see cellOf). Older ones have none: shut, DC 15.
  cell?: { dc: number; open?: boolean };
}

export interface RoomLayout {
  // The room's north-west corner on the building's grid, and its size in squares
  x: number;
  y: number;
  width: number;
  height: number;
  assets: RoomAsset[];
  // Which floor it is on: 0 the ground, below 0 beneath it, above 0 over it (a gallery is half a
  // floor up). For stairs, lifts and ladders, the lower landing's floor.
  level?: number;
  // What it is when it is a way between floors or between rooms rather than a room to use (see Levels)
  form?: Form;
  // Stairs, lifts and ladders: the floor rises by this many levels towards the given side
  climb?: { toward: Side; levels: number };
  // Double height: something stands inside it over the floor (a gallery), so nothing is built above it
  tall?: boolean;
  // A room a ship can stand in: open to the sky, or roofed with doors that slide back where the air is hostile
  roof?: "open" | "hangar";
  // A round or oval room: the squares outside its curve are not floor (see footprint.ts, standsAt)
  shape?: Shape;
  // A cave's floor: rows of `#` (stands) and `.` (rock), where the room is not a rectangle of floor but a winding passage or a chamber (see caves.ts)
  mask?: string[];
  // A switchback (the flights of a stair block, see "Stair blocks"): two lanes side by side across the room, the rows running the
  // way it climbs (`climb.toward`) from its near end, the last row a landing. `low` is the lane (0 the one at the lower x or y)
  // whose flight starts at the near end at the room's floor and rises to the landing at half the climb; the other lane rises on
  // from the landing back to the near end, at the full climb. Nobody steps from one lane to the other but on the landing.
  switchback?: { low: 0 | 1 };
  // A ring of floor round an open middle (an arena's spectator tier, 2026-11-02): the squares within `well` squares of the room's middle are not
  // floor; they look down on what is below
  well?: number;
  // A switchback drawn as a slope rather than steps (the ramps the pit fighters and their beasts come up into an arena by)
  ramp?: boolean;
  // How far above the ground the building's floor stands, in metres (a tree village's huts on their platforms, a swamp's on stilts: canopyOf)
  aloft?: number;
  // The level its building stands at on the district's land, in squares over the land at the middle of the map (planDistrict "The lie of the land";
  // the map draws every floor of the building that much higher)
  base?: number;
  // Open to the sky outside the building's walls (2026-11-06, the user: round buildings of several floors "should utilise the ramp assets on their
  // exteriors"): the landings and ramps of a round tower's stairwell, decks and slopes with a rail, no walls or roof (tag "open-air", linkColumns)
  open?: boolean;
  // A covered walkway (2026-11-06, the user: "Any covered walkways ... should have their interiors drawn to CORRECTLY represent the exterior aesthetic"):
  // an elevated walkway where the air outside is bad or on a station, a tube of glass on ribs over its deck (tag "tube", see linkLevels), not open air
  tube?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Windows (2026-10-20, house rules: the books give none). A window is a slit (an arrow slit, a vent) or small (a porthole, a high
// pane), to look through; or large (a casement, a shop's glass) or wide (a great window), which a Medium or smaller creature can
// climb through. It is open, latched (shut from inside: from outside it is jimmied, Dexterity DC 12, Sleight of Hand) or locked
// (picked like a door's lock, or the glass broken: Strength DC 10, heard by whoever is in the room). An alarmed window has a sensor,
// seen with a passive Perception of 13 or more: going through it trips the building's alarm unless it is disabled first
// (Intelligence DC 13, a security or slicer's kit helps; a failure trips it). From inside a window opens without a check. Only a
// window on the ground floor is climbed through from the street; going in that way is unseen, as a secret way is (unless the alarm
// goes up).
// ---------------------------------------------------------------------------------------------

export type PaneSize = "slit" | "small" | "large" | "wide";
export interface Pane {
  size: PaneSize;
  latch: "open" | "latched" | "locked";
  // What a lock takes to pick
  dc?: number;
  alarmed?: boolean;
  broken?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Levels. A building is not one flat floor: cellars, vaults and detention blocks lie beneath it,
// apartments, offices and towers are over it, and anything a ship can stand in is on the top
// floor, open to the sky (or with doors that slide back where the air is not fit to breathe).
// Where two rooms are on different floors, a stairwell (or a lift, or a ladder) of its own lies
// between them; large buildings have corridors, urban and ocean worlds elevated walkways, tall
// rooms a gallery, and some buildings a ladder up the outside wall. Those ways are rooms of
// their own so that nothing is ever put in them.
// ---------------------------------------------------------------------------------------------

export type Form = "stairs" | "lift" | "ladder" | "corridor" | "walkway" | "gallery" | "roof" | "pit" | "balcony";

// ---------------------------------------------------------------------------------------------
// The law's response (house rule; the books leave it to the game master). A crime raised here
// sends officers to the scene, in the law's own time: strict worlds within minutes, with heavy
// troopers; policed ones in ten minutes with a squad; frontier ones in half an hour with a
// constable or two. Lawless space sends no one, unless the crime was against the cartel that
// rules the place: its enforcers come then, whatever the law. The officers search the settlement
// the crime was done in for a time that depends on the crime and the law. The search is called
// off when its time is up, or when the party lies low in that district (a Stealth check). Leaving
// the district ends the search for the party: it does not follow them.
// ---------------------------------------------------------------------------------------------

export const CRIMES = { trespass: 1, theft: 1, brawl: 2, assault: 2, heinous: 3 } as const;
export type Crime = keyof typeof CRIMES;

export interface Pursuit {
  crime: Crime;
  scene: string; // the area where it was done
  district: string; // the settlement the officers search (see settlementOf)
  arrivesAt: number; // the minute the officers reach the scene
  searchUntil: number; // the minute the search for the offenders is called off
  officers: number;
  heavy: boolean; // security troopers rather than constables
  cartel: boolean; // the cartel's own enforcers answer, not the law
  met?: string[]; // the areas where a squad has already found the party (see engageOfficers)
  // The squads walking the district (see advanceSearch); absent in searches begun before they were
  squads?: Squad[];
  // Rooms where people saw the party while the search was on, the room they were last seen in,
  // and whether the search knows who they are (by questioning, or by a call on the comm)
  seen?: string[];
  known?: string;
  identified?: boolean;
  // Calls to security on the comm, due at a minute (see noteArrival)
  reports?: { area: string; at: number; who: string }[];
  // A room whose owner has hidden the party in it (see grantShelter)
  sheltered?: string;
  // What the search last did, for the map's status line
  lastNote?: string;
  // Where the officers set out from and how the law was told (see reportCrime), for the map's status line
  from?: string;
  via?: ReportVia;
}

// A squad of officers walking the district: where it is, how many it has, and when it next moves
export interface Squad {
  id: string;
  at: string;
  count: number;
  heavy: boolean;
  next: number; // the minute it next moves
  step: number; // how many squares it has walked (0 at the scene)
  // Answering a call: the room it is running for (it searches the district once it is there), and where it set out from (see dispatchSquads)
  to?: string;
  from?: string;
}

// How the law is told of a crime (house rule: the books give no police). A lawman who sees it, an alarm and a shopkeeper's panic
// button reach the garrison at once; a camera is watched by a clerk who takes a minute; someone with a commlink calls it in; anyone
// else walks to the garrison to report it (the witness is seen leaving, and the officers are only sent when they arrive).
export type ReportVia = "law" | "alarm" | "shopkeeper" | "camera" | "call" | "witness";

// ---------------------------------------------------------------------------------------------
// Taking a ship that is not the party's (house rule; the books give no heist). A ship that is not
// an enemy's can be bought, or taken by a side quest of four stages, each a choice with a check:
//   customs ... bribe the customs officer (credits), or forge a clearance (Deception)
//   terminal .. slice the hangar terminal (Intelligence, a slicer's kit helps). That starts the
//               countdown: the ship lifts off when it runs out, whatever the party has done
//   guards .... intimidate or charm the security (Charisma), or fight them (Strength or Dexterity)
//   lockout ... overcome the ship's lockout (Intelligence, a slicer's or security kit)
// A failed check raises the alarm, a crime the law answers, and the stage can be tried again while
// the countdown lasts. A failed fight, or four failures in all, ends it with the party caught.
// Taking the ship is a heinous crime. Leaving the quest is no crime.
// ---------------------------------------------------------------------------------------------

export type HeistStage = "customs" | "terminal" | "guards" | "lockout";
export interface Heist {
  shipId: string;
  shipName: string;
  value: number; // its price, which sets the bribe
  areaId: string; // the place the ship stands in
  stage: HeistStage;
  takeoffAt?: number; // the minute the ship lifts off, once the terminal is sliced
  fails: number;
}

// ---------------------------------------------------------------------------------------------
// Routines. The people of a settlement have homes and days: staff keep their counters in the
// building's hours, patrons work by day and drink in the evening, shoppers do the rounds of the
// market, musicians play the night, the fence keeps the back room after dark, and now and then
// someone takes a speeder to another settlement for the day. Ship owners fly voyages between
// ports, and are about only while their ship is in. Where someone is, is worked out from the
// clock (whereAt, shipAt), not stored: the world keeps each person once, in the room they belong
// to, with their routine, and withPresence shows the world as it is at a given minute.
// Setting, not rules (the books give no daily routines).
// ---------------------------------------------------------------------------------------------

// A stop in a day: the area, and the hours (`to` may run past 24 into the next morning)
export interface Stop {
  at: string;
  from: number;
  to: number;
}
export interface Routine {
  home: string;
  stops: Stop[];
  // Every `every` days the day is spent elsewhere: out at 07:00, back by 21:00, `trip` hours each way
  // `by` is what carries them (a speeder, an airspeeder, a mount or a hauler)
  outing?: { at: string; every: number; phase: number; trip: number; by?: string };
  // Every `every` days, between `from` and `to` o'clock, an hour or two at another place of the same settlement: called to the palace
  // (an audience), or a round of the shops of a trader they deal with (see settleRoutines)
  visits?: Visit[];
  // A patrol: lawmen who walk the settlement's buildings by day instead of standing at one post (see lawBase, nearestPatrol)
  patrol?: boolean;
}
export interface Visit {
  at: string;
  every: number;
  phase: number;
  from: number;
  to: number;
  why: "palace" | "trader";
}
// Someone on an errand that is not part of their day (house rule): they leave where they were at `leaveAt`, arrive at `to` at `arriveAt`, stay
// until `stayUntil` and are back by `backAt`. `to: null` is a patrol called away: not about at all until `backAt`.
export interface Errand {
  id: string;
  who: string;
  kind: "report" | "dispatched";
  from: string;
  to: string | null;
  leaveAt: number;
  arriveAt: number;
  stayUntil: number;
  backAt: number;
}
export interface Voyage {
  // Area ids: the ship's own berth first, then the ports it calls at (berth rooms, or settlements,
  // planets and systems that nobody has mapped yet)
  ports: string[];
  // Hours in each port, minutes on each leg (from port i to the next), and where in the cycle day 1 starts
  stay: number;
  legs: number[];
  phase: number;
  // Hours in its own berth, where it is most of the time (absent in voyages made before life 5:
  // those stay as long in their own berth as anywhere)
  homeStay?: number;
}

// ---------------------------------------------------------------------------------------------
// Districts (house rule; the books give no city). A settlement's buildings stand in districts of
// up to six that belong together and share one map of streets and alleys: the palace with the
// garrison and the archive (the civic quarter); the market with the workshops, the warehouses and
// the homes of the working people (market row); the spaceport with the gates, the cantina and
// whatever hides near them (the docks). Settlements of five or six buildings are one district.
// The grouping is worked out from what the buildings are, so older worlds have it too.
// ---------------------------------------------------------------------------------------------

export type DistrictTheme = "civic" | "market" | "docks" | "residential" | "yards";

export type EncounterKind = "help" | "robbery" | "fixer" | "master";

// Where an encounter stands: the person walks up to the party (approach) and speaks (talk); one in
// need is then taken to the place they must reach (follow). A gang closes in on the party in an
// alley (ambush) and surrounds it (surround).
export type EncounterPhase = "approach" | "talk" | "follow" | "ambush" | "surround";

// A rectangle of the district's grid of squares
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Encounter {
  id: string;
  kind: EncounterKind;
  districtId: string;
  settlementId: string;
  person: string;
  title: string;
  text: string;
  phase: EncounterPhase;
  // The game minute it began
  begun: number;
  target?: string; // the place the party is to reach: a fixer's job, or where the person in need must be taken (a building of the district)
  faction?: string; // whose renown the party earns or loses
  // A gang: the alley it waits in, and its members (the leader first)
  alley?: Rect;
  gang?: Occupant[];
  // The id of the nemesis (see nemesis.ts) who leads this gang: they have come for revenge, not a toll
  nemesis?: string;
}

// ---------------------------------------------------------------------------------------------
// District plans (house rule; the books give no city). The buildings of a district stand on one
// grid of 5-foot squares: alleys of three squares between neighbours in a row, an avenue of six
// between rows and a street round the whole. A building keeps its rooms as they were planned and
// is moved as a whole, so a room's place on its grid is now a place in the district. Then:
//   - every building of three rooms or more gets a second way in, on the other side of it;
//   - every building gets a roof that can be climbed to by a ladder up its outside wall, seen
//     from the street, with sentries on it (snipers, where the building is hostile);
//   - roofs at the same height with up to a dozen squares between them are joined by a catwalk.
// The roof, the ladder and the catwalk are rooms of their own, open to the air, so that what is
// on them can be seen from the street and shot at from it, and the other way about.
// ---------------------------------------------------------------------------------------------

export interface DistrictPlan {
  id: string;
  name: string;
  theme: DistrictTheme;
  width: number;
  height: number;
  // Each building's box on the district's grid, in squares
  boxes: Record<string, { x: number; y: number; width: number; height: number }>;
  // Paved ground between the buildings
  ways: { x: number; y: number; width: number; height: number; kind: "avenue" | "alley" }[];
  // What the site lays out on the open ground: a curtain wall, gardens, a market's stalls
  grounds?: SiteGrounds;
  // The level each building stands at on the district's land, in squares (see "The lie of the land"); none where the ground is level
  levels?: Record<string, number>;
  // Each building's look (crown, trim, band), chosen together so that neighbours agree where they should and differ where they should (shared/logic/stalberg.ts)
  looks?: Record<string, BuildingLook>;
  // Neighbours whose looks came out with the same crown (where three crowns could not colour the street, 2026-11-15): the map marks the join between them with a
  // pilaster on each facing wall, so that they read as two houses (`seamMarks`)
  seams?: [string, string][];
}

// Open ground of a site, in squares of the district's grid. The wall and the stalls block movement and shots;
// the gardens are ground for the map to plant (shrubs, trees, beds, fountains, statues) from its asset library.
export interface SiteGrounds {
  wall?: { x: number; y: number; width: number; height: number; gates: { side: Side; at: number; width: number }[] };
  gardens?: { x: number; y: number; width: number; height: number }[];
  stalls?: { id: string; x: number; y: number; w: number; h: number; trade: string }[];
}

// Read while other files load, so they stand here, below every circle of imports: how long a flight of stairs is (roomLayout.ts), and the buildings that are
// a hangar on the ground (districts.ts)
export const BLOCK_LENGTH = 4;
export const GROUND_HANGARS = ["refuelling depot", "cargo hangar", "public hangar", "private hangar", "royal hangar", "shipyard"];
