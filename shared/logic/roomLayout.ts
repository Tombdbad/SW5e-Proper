// A room: the plan for its type, where its things stand, what is free to walk on, its levels and stairs, its panes, and climbing, jumping and falling.
import { radiiOf as shapeRadii, standing, type Shape } from "./footprint";
import { ammoDrops } from "./gear";
import { cellOf, gearUse, hazardsAt, isDroid } from "./partyGear";
import { BLOCK_LENGTH, type Occupant, type Area, type World, createRandom, type Random, BUILDINGS, isLocal, NOTABLES, childrenOf, ancestor, type Side, type RoomAsset, type RoomLayout, type Pane, type Form } from "./worldModel";
import { mod } from "./starships";

// What furnishes a room: name, where it goes (wall, corner, center, far = the wall opposite the
// way in, rows = ranks across the floor), size in squares, how many, and flags:
//   b blocks movement   c gives cover   s staff stand at it   t people sit at it
export type Furnishing = [name: string, place: "wall" | "corner" | "center" | "far" | "rows" | "grid", size: string, count: string, flags?: string];
interface RoomPlan { match: RegExp; size: [number, number, number, number]; items: Furnishing[] }

export const ROOM_PLANS: RoomPlan[] = [
  // The fighting arena (see BUILDINGS and planArena, which sizes its rooms and puts the pit in the middle of the floor): the betting hall with its
  // kiosks, odds board and refreshment stalls; the pens under the floor with the sign-up desk and the cages of the fighting beasts; the
  // fighters' gate; the tiers are bare terraces with a rail
  { match: /^arena floor$|^spectator tier/i, size: [16, 16, 16, 16], items: [] },
  { match: /^betting hall$/i, size: [14, 14, 6, 8], items: [["Betting kiosk", "far", "3x1", "2", "bcs"], ["Refreshment stall", "wall", "2x1", "2-3", "bcs"], ["Odds board", "wall", "3x1", "1"], ["Bench", "wall", "2x1", "1-2", "t"], ["Table", "center", "1x1", "1-2", "bct"], ["Security camera", "wall", "1x1", "1"]] },
  { match: /sign-up|fighters' pens/i, size: [16, 16, 16, 24], items: [["Sign-up desk", "far", "3x1", "1", "bcs"], ["Beast pen", "wall", "3x3", "3-4", "b"], ["Fight roster", "wall", "2x1", "1"], ["Weapon rack", "wall", "2x1", "1", "b"], ["Feed trough", "wall", "2x1", "1", "b"], ["Bench", "center", "2x1", "1-2", "t"]] },
  { match: /fighters' gate/i, size: [8, 8, 5, 6], items: [["Bench", "wall", "2x1", "1", "t"], ["Weapon rack", "wall", "2x1", "1", "b"], ["Notice board", "wall", "2x1", "1"]] },
  // The channels under a city planet's streets are long and narrow, their junctions and chambers larger (the sewers are built, with straight walls)
  { match: /channel|outfall|culvert|drain|duct/i, size: [10, 14, 3, 4], items: [["Pipe run", "wall", "3x1", "1-2", "b"], ["Rubble", "wall", "1x1", "0-2", "bc"], ["Crate", "wall", "1x1", "0-2", "bc"]] },
  { match: /junction|pump chamber|cistern|settling/i, size: [7, 9, 6, 8], items: [["Water tank", "corner", "2x2", "0-1", "bc"], ["Pipe run", "wall", "3x1", "1-2", "b"], ["Crate stack", "wall", "2x1", "0-2", "bc"], ["Rubble", "center", "1x1", "1-2", "bc"]] },
  { match: /access hatch|maintenance room/i, size: [5, 7, 5, 6], items: [["Workbench", "wall", "3x1", "0-1", "bs"], ["Crate", "wall", "1x1", "1-2", "bc"], ["Tool rack", "wall", "2x1", "0-1", "b"]] },
  { match: /landing platform|platform office/i, size: [12, 14, 9, 11], items: [["Fuel pump", "wall", "1x1", "1-2", "b"], ["Cargo pallet", "corner", "2x2", "1-2", "bc"], ["Tool cart", "wall", "1x1", "1", "bcs"]] },
  { match: /detention/i, size: [8, 10, 6, 7], items: [["Holding cell", "wall", "2x2", "3-4", "b"], ["Guard console", "center", "2x1", "1", "bcs"], ["Restraint rack", "corner", "1x1", "1", "b"], ["Access panel", "wall", "1x1", "1"], ["Security camera", "wall", "1x1", "1"]] },
  { match: /barracks|tents/i, size: [8, 10, 6, 8], items: [["Bunk", "wall", "2x1", "4-6", "b"], ["Footlocker", "wall", "1x1", "2-4", "bc"], ["Weapon rack", "wall", "2x1", "1", "b"], ["Mess table", "center", "2x1", "1", "bct"]] },
  { match: /docking|hangar|landing|berth|\barm\b/i, size: [13, 16, 10, 12], items: [["Fuel pump", "wall", "1x1", "1-2", "b"], ["Cargo pallet", "corner", "2x2", "2-3", "bc"], ["Tool cart", "wall", "1x1", "1-2", "bcs"], ["Loading crane", "wall", "2x1", "0-1", "b"], ["Fuel drum", "corner", "1x1", "0-2", "bcn"], ["Tire stack", "corner", "1x1", "0-1", "bcn"]] },
  { match: /main bar|^cantina$/i, size: [11, 13, 9, 11], items: [["Bar counter", "far", "5x1", "1", "bcs"], ["Back bar", "wall", "2x1", "0-1", "b"],["Bandstand", "corner", "3x2", "1"], ["Table", "center", "1x1", "4-6", "bct"], ["Booth", "wall", "2x1", "2-3", "bt"], ["Drink dispenser", "corner", "1x1", "1", "b"], ["Sabacc table", "center", "2x2", "0-1", "bct"], ["Banner", "wall", "1x1", "0-2", "n"], ["Floor lamp", "corner", "1x1", "0-1", "n"]] },
  { match: /bar\b|cantina|common room|commons/i, size: [9, 11, 8, 10], items: [["Bar counter", "far", "5x1", "1", "bcs"], ["Back bar", "wall", "2x1", "0-1", "b"],["Table", "center", "1x1", "3-5", "bct"], ["Booth", "wall", "2x1", "1-3", "bt"], ["Drink dispenser", "corner", "1x1", "1", "b"], ["Sabacc table", "center", "2x2", "0-1", "bct"], ["Banner", "wall", "1x1", "0-1", "n"], ["Floor lamp", "corner", "1x1", "0-1", "n"]] },
  { match: /stall|market|promenade|trade|shopfront/i, size: [10, 13, 7, 9], items: [["Market stall", "rows", "2x1", "4-7", "bcs"], ["Crate", "wall", "1x1", "2-4", "bc"], ["Awning post", "corner", "1x1", "0-2", "b"], ["Water jar", "corner", "1x1", "0-1", "n"]] },
  { match: /dance floor|gambling|gaming floor|high-stakes|lounge|salon|dining/i, size: [9, 12, 7, 9], items: [["Sabacc table", "center", "2x2", "1-3", "bct"], ["Table", "center", "1x1", "2-4", "bct"], ["Couch", "wall", "2x1", "1-2", "bt"], ["Drink dispenser", "corner", "1x1", "1", "b"], ["Security camera", "wall", "1x1", "1"], ["Banner", "wall", "1x1", "0-2", "n"], ["Floor lamp", "corner", "1x1", "0-1", "n"]] },
  { match: /sales floor|upgrade showroom/i, size: [8, 11, 6, 8], items: [["Sales counter", "far", "4x1", "1", "bcs"], ["Display shelf", "wall", "3x1", "2-4", "bc"], ["Display table", "center", "2x1", "1-2", "bc"], ["Wares rack", "corner", "1x1", "1-2", "bc"], ["Security camera", "wall", "1x1", "1"]] },
  // A droid dealer's shop (2026-10-21, the user's design): the droids for sale stand on plinths in rows, the customizations it sells on
  // its parts shelves, a counter, a charging station; the repair bay has a rig to work on a droid
  { match: /^droid showroom$/i, size: [9, 12, 8, 10], items: [["Sales counter", "far", "4x1", "1", "bcs"], ["Droid plinth", "rows", "1x1", "4-6", "bc"], ["Droid parts shelf", "wall", "3x1", "2", "bc"], ["Display case", "center", "2x1", "1", "bc"], ["Charging station", "corner", "1x1", "1-2", "b"], ["Security camera", "wall", "1x1", "1"]] },
  { match: /^droid repair bay$/i, size: [7, 9, 6, 8], items: [["Droid repair rig", "center", "2x2", "1", "bcs"], ["Workbench", "wall", "3x1", "1", "bs"], ["Droid parts shelf", "wall", "3x1", "1", "bc"], ["Parts bin", "corner", "1x1", "1-2", "bc"], ["Charging station", "corner", "1x1", "1", "b"]] },
  { match: /forge room/i, size: [6, 8, 5, 7], items: [["Forge", "wall", "2x1", "1", "bsn"], ["Workbench", "wall", "3x1", "1", "bsn"], ["Tool rack", "wall", "2x1", "1", "bn"], ["Fuel drum", "corner", "1x1", "1-2", "bcn"], ["Water jar", "corner", "1x1", "0-1", "n"]] },
  { match: /kitchen|pantry|dispensary|forge room|tailor|repair counter/i, size: [6, 8, 5, 7], items: [["Workbench", "wall", "3x1", "1-2", "bs"], ["Shelving", "wall", "3x1", "1-2", "b"], ["Parts bin", "center", "1x1", "1-2", "bc"], ["Kitchen counter", "wall", "2x1", "0-1", "bsn"], ["Stove", "wall", "1x1", "0-1", "bn"], ["Water jar", "corner", "1x1", "0-1", "n"]] },
  { match: /parade yard/i, size: [9, 12, 7, 9], items: [["Barricade", "center", "2x1", "1-2", "bc"], ["Weapon rack", "wall", "2x1", "1", "b"], ["Bench", "wall", "2x1", "1-2", "t"]] },
  { match: /bedchambers|guest rooms|palatial suite|grand hall|^hall$/i, size: [8, 11, 6, 8], items: [["Bed", "wall", "2x1", "2-4", "b"], ["Couch", "wall", "2x1", "1-2", "bt"], ["Low table", "center", "1x1", "1-2", "bct"], ["Cabinet", "corner", "1x1", "1-2", "b"], ["Pillar", "grid", "1x1", "0-2", "bc"], ["Brazier", "corner", "1x1", "0-2", "bn"], ["Banner", "wall", "1x1", "1-2", "n"], ["Rug", "center", "2x2", "0-1", "n"], ["Statue", "corner", "1x1", "0-1", "bcn"]] },
  { match: /ward|surgery|reception/i, size: [7, 9, 6, 7], items: [["Medical bed", "wall", "2x1", "2-4", "bt"], ["Bacta tank", "corner", "1x1", "1-2", "b"], ["Instrument cart", "center", "1x1", "1", "bs"], ["Supply cabinet", "wall", "2x1", "1", "b"], ["Privacy screen", "wall", "2x1", "0-2", "bn"], ["IV stand", "corner", "1x1", "0-2", "n"], ["Sink", "wall", "1x1", "0-1", "bn"]] },
  { match: /reactor|engine/i, size: [8, 10, 7, 9], items: [["Reactor core", "center", "2x2", "1", "bc"], ["Coolant tank", "corner", "1x1", "2", "b"], ["Monitoring console", "wall", "2x1", "1-2", "bs"], ["Pipe run", "wall", "3x1", "1-2", "b"], ["Generator", "corner", "1x1", "0-1", "bcn"]] },
  { match: /workfloor|engineering|workshop|maintenance|fuel|hydroponics|machine shop|pump house|scrapyard|salvage heap/i, size: [8, 10, 6, 8], items: [["Workbench", "wall", "3x1", "1-2", "bs"], ["Tool rack", "wall", "2x1", "1", "b"], ["Parts bin", "center", "1x1", "2-3", "bc"], ["Power coupling", "corner", "1x1", "1", "b"], ["Engine block", "center", "1x1", "0-1", "bcn"], ["Fuel drum", "corner", "1x1", "0-2", "bcn"]] },
  { match: /armory|vault|stash|stor|warehouse|cargo|container|hold|depot|cache|cellar|basement|compartment|parts|crib|pharmacy|locker|freight/i, size: [6, 9, 5, 8], items: [["Crate stack", "rows", "2x2", "2-4", "bc"], ["Shelving", "wall", "3x1", "1-3", "b"], ["Crate", "corner", "1x1", "1-3", "bc"], ["Lifter droid dock", "corner", "1x1", "0-1", "b"], ["Access panel", "wall", "1x1", "0-1"], ["Security camera", "wall", "1x1", "0-1"], ["Locker", "wall", "2x1", "0-2", "bn"]] },
  { match: /command|operations|control|comms|bridge|tower/i, size: [7, 9, 6, 8], items: [["Holo-table", "center", "2x2", "1", "bcs"], ["Console", "wall", "2x1", "2-4", "bs"], ["Sensor mast", "corner", "1x1", "0-1", "b"], ["Command chair", "far", "1x1", "1", "t"], ["Access panel", "wall", "1x1", "1"], ["Security camera", "wall", "1x1", "0-1"], ["Server rack", "wall", "1x1", "0-2", "bn"], ["Console bank", "wall", "3x1", "0-1", "bsn"]] },
  { match: /office|records|security|checkpoint|customs|desk|guard|watch|gatehouse|lookout|post\b/i, size: [6, 8, 5, 7], items: [["Desk", "center", "2x1", "1", "bcs"], ["Console", "wall", "2x1", "1-2", "bs"], ["Locker", "corner", "1x1", "1-2", "b"], ["Barricade", "center", "2x1", "0-1", "bc"], ["Security camera", "wall", "1x1", "0-1"], ["Alarm panel", "wall", "1x1", "0-1"]] },
  { match: /booth|den\b|tent|quarters|apartments/i, size: [5, 7, 5, 6], items: [["Couch", "wall", "2x1", "1-2", "bt"], ["Low table", "center", "1x1", "1", "bct"], ["Cabinet", "corner", "1x1", "1", "b"], ["Bed", "wall", "2x1", "0-2", "b"], ["Floor lamp", "corner", "1x1", "0-1", "n"], ["Cushions", "center", "1x1", "0-1", "n"], ["Water jar", "corner", "1x1", "0-1", "n"]] },
  { match: /^roof/i, size: [6, 10, 5, 8], items: [["Vent stack", "corner", "1x1", "1-2", "bc"], ["Water tank", "corner", "2x2", "0-1", "bc"], ["Antenna mast", "wall", "1x1", "1", "b"], ["Equipment crate", "wall", "2x1", "1-2", "bc"], ["Cooling unit", "center", "2x1", "0-1", "bc"]] },
  { match: /crypt|sanctum/i, size: [8, 10, 7, 9], items: [["Sarcophagus", "center", "1x2", "1-3", "bc"], ["Broken pillar", "corner", "1x1", "2-4", "bc"], ["Altar", "far", "2x1", "1", "bc"], ["Rubble", "wall", "1x1", "2-4", "bc"]] },
  { match: /cave|tunnel|chamber|mouth|breach|trailhead|perimeter|shelter|rooftop|collapsed|hull/i, size: [7, 11, 6, 9], items: [["Boulder", "center", "1x1", "2-4", "bc"], ["Rubble", "wall", "2x1", "2-4", "bc"], ["Rock pillar", "corner", "1x1", "1-3", "bc"], ["Campfire ring", "center", "1x1", "0-1", "t"]] },
  { match: /audience|hall|concourse|lobby|antechamber|reading|gate|entrance|arrivals|airlock|stacks/i, size: [9, 12, 7, 9], items: [["Pillar", "grid", "1x1", "2-4", "bc"], ["Bench", "wall", "2x1", "2-4", "t"], ["Dais", "far", "3x1", "0-1", "c"], ["Information terminal", "wall", "1x1", "1", "bs"], ["Security camera", "wall", "1x1", "0-1"], ["Info kiosk", "wall", "1x1", "0-1", "b"], ["Alarm panel", "wall", "1x1", "0-1"], ["Statue", "corner", "1x1", "0-2", "bcn"], ["Banner", "wall", "1x1", "1-3", "n"], ["Fountain", "center", "2x2", "0-1", "bcn"], ["Brazier", "corner", "1x1", "0-2", "bn"]] },
  { match: /./, size: [6, 8, 5, 7], items: [["Crate", "wall", "1x1", "1-3", "bc"], ["Bench", "wall", "2x1", "1-2", "t"], ["Terminal", "wall", "1x1", "0-1", "bs"]] },
];


// The compartments of a starship's interior (2026-11-09, shared/logic/starshipInterior.ts; house rule: the books give ships no deck plans). They are for the rooms of a building
// of type "starship" only (planFor): a building's own rooms of the same names (a cantina's lounge, a palace's library) keep their plans, so that the worlds are made as they were.
// A ship's rooms are sized by the ship's plan, not by `size` here; the seats are the ship's stations (the plan gives them a `station:` ref once it has furnished the room).
const SHIP_PLANS: RoomPlan[] = [
  { match: /^cockpit$/i, size: [4, 6, 4, 8], items: [["Pilot's seat", "far", "1x1", "1", "b"], ["Co-pilot's seat", "far", "1x1", "1", "b"], ["Navigation console", "wall", "1x1", "1", "bs"], ["Console bank", "wall", "2x1", "0-1", "bsn"]] },
  { match: /^bridge$/i, size: [8, 14, 6, 14], items: [["Pilot's seat", "far", "1x1", "1", "b"], ["Co-pilot's seat", "far", "1x1", "1", "b"], ["Navigation console", "wall", "1x1", "1", "bs"], ["Holo-table", "center", "2x2", "1", "bcs"], ["Console", "wall", "2x1", "3-5", "bs"], ["Command chair", "center", "1x1", "1", "bt"], ["Sensor mast", "corner", "1x1", "0-1", "b"], ["Console bank", "wall", "3x1", "0-1", "bsn"]] },
  { match: /^(navigation chamber|communications room|sensor suite|war room|briefing room|conference room|ready room|computer core)$/i, size: [5, 9, 5, 9], items: [["Holo-table", "center", "2x2", "1", "bcs"], ["Console", "wall", "2x1", "2-4", "bs"], ["Terminal", "wall", "1x1", "1-2", "bs"], ["Bench", "wall", "2x1", "1-2", "t"], ["Server rack", "wall", "1x1", "0-2", "bn"], ["Security camera", "wall", "1x1", "0-1"]] },
  { match: /^(captain's cabin|admiral's suite|officers' quarters|passenger cabin|guest suites|cabin|residences)$/i, size: [4, 8, 4, 8], items: [["Bed", "wall", "2x1", "1-2", "b"], ["Desk", "wall", "2x1", "1", "bs"], ["Cabinet", "corner", "1x1", "1-2", "b"], ["Locker", "wall", "2x1", "0-1", "bn"], ["Couch", "wall", "2x1", "0-1", "bt"], ["Low table", "center", "1x1", "0-1", "bct"], ["Floor lamp", "corner", "1x1", "0-1", "n"]] },
  { match: /^(crew quarters|barracks|troop bay|clone barracks|colonist quarters|droid rack bay)$/i, size: [5, 9, 5, 9], items: [["Bunk", "wall", "2x1", "4-8", "b"], ["Footlocker", "wall", "1x1", "2-4", "bc"], ["Locker", "wall", "2x1", "1-2", "bn"], ["Mess table", "center", "2x1", "0-1", "bct"]] },
  { match: /^(galley|refectory)$/i, size: [4, 8, 4, 8], items: [["Kitchen counter", "wall", "2x1", "1-2", "bsn"], ["Stove", "wall", "1x1", "1", "bn"], ["Shelving", "wall", "3x1", "1", "b"], ["Table", "center", "1x1", "1-3", "bct"], ["Water jar", "corner", "1x1", "0-1", "n"]] },
  { match: /^(mess hall|officers' mess|dining room)$/i, size: [5, 9, 5, 9], items: [["Table", "center", "2x1", "3-6", "bct"], ["Bench", "wall", "2x1", "2-4", "t"], ["Drink dispenser", "corner", "1x1", "1", "b"], ["Banner", "wall", "1x1", "0-2", "n"]] },
  { match: /^(lounge|recreation room|casino|grand salon|main hold|salon)$/i, size: [6, 10, 5, 9], items: [["Couch", "wall", "2x1", "1-3", "bt"], ["Low table", "center", "1x1", "1-3", "bct"], ["Sabacc table", "center", "2x2", "0-2", "bct"], ["Drink dispenser", "corner", "1x1", "1", "b"], ["Banner", "wall", "1x1", "0-2", "n"], ["Floor lamp", "corner", "1x1", "0-1", "n"]] },
  { match: /^(medbay|surgery|quarantine ward|pharmacy)$/i, size: [5, 9, 5, 9], items: [["Medical bed", "wall", "2x1", "2-4", "bt"], ["Bacta tank", "corner", "1x1", "1-2", "b"], ["Instrument cart", "center", "1x1", "1", "bs"], ["Supply cabinet", "wall", "2x1", "1", "b"], ["Privacy screen", "wall", "2x1", "0-2", "bn"]] },
  { match: /^(brig|interrogation room|holding pens)$/i, size: [5, 9, 5, 9], items: [["Holding cell", "wall", "2x2", "3-5", "b"], ["Guard console", "center", "2x1", "1", "bcs"], ["Restraint rack", "corner", "1x1", "1", "b"], ["Security camera", "wall", "1x1", "1"]] },
  { match: /^(armory|security station|munitions store|magazine)$/i, size: [5, 9, 5, 9], items: [["Weapon rack", "wall", "2x1", "3-5", "b"], ["Locker", "wall", "2x1", "1-3", "bn"], ["Workbench", "wall", "3x1", "0-1", "bs"], ["Crate stack", "rows", "2x2", "0-2", "bc"], ["Guard console", "wall", "2x1", "0-1", "bs"]] },
  { match: /^(training room|training hall|gym|meditation chamber)$/i, size: [6, 10, 6, 10], items: [["Barricade", "center", "2x1", "1-2", "bc"], ["Weapon rack", "wall", "2x1", "1", "b"], ["Bench", "wall", "2x1", "1-2", "t"], ["Rug", "center", "2x2", "0-1", "n"]] },
  { match: /^(hyperdrive core|power room|reactor control|shield generator|life support|coolant pumps|fuel cells)$/i, size: [5, 9, 5, 9], items: [["Monitoring console", "wall", "2x1", "2-3", "bs"], ["Generator", "center", "2x2", "0-1", "bcn"], ["Coolant tank", "corner", "1x1", "1-2", "b"], ["Pipe run", "wall", "3x1", "1-2", "b"], ["Server rack", "wall", "1x1", "0-2", "bn"]] },
  { match: /^(machine shop|droid bay|maintenance bay|fabrication shop|spare parts store)$/i, size: [5, 9, 5, 9], items: [["Workbench", "wall", "3x1", "1-2", "bs"], ["Tool rack", "wall", "2x1", "1", "b"], ["Parts bin", "center", "1x1", "2-3", "bc"], ["Charging station", "corner", "1x1", "0-1", "b"], ["Droid repair rig", "center", "2x2", "0-1", "bcs"]] },
  { match: /^(cargo hold|cargo bay|hold annex|boarding hold)$/i, size: [6, 12, 5, 9], items: [["Crate stack", "rows", "2x2", "3-6", "bc"], ["Crate", "corner", "1x1", "2-4", "bc"], ["Shelving", "wall", "3x1", "1-2", "b"], ["Lifter droid dock", "corner", "1x1", "0-1", "b"], ["Locker", "wall", "2x1", "0-1", "bn"]] },
  { match: /^(fighter bay|vehicle bay|launch bay|flight deck|dropship bay)$/i, size: [10, 24, 8, 16], items: [["Cargo pallet", "corner", "2x2", "2-3", "bc"], ["Fuel pump", "wall", "1x1", "1-2", "b"], ["Tool cart", "wall", "1x1", "1-2", "bcs"], ["Loading crane", "wall", "2x1", "0-1", "b"], ["Fuel drum", "corner", "1x1", "0-2", "bcn"]] },
  { match: /^(laboratory|observatory|archive|library|specimen hold|data center)$/i, size: [5, 9, 5, 9], items: [["Workbench", "wall", "3x1", "1-2", "bs"], ["Server rack", "wall", "1x1", "1-3", "bn"], ["Holo-table", "center", "2x2", "0-1", "bcs"], ["Display case", "center", "2x1", "0-1", "bc"], ["Terminal", "wall", "1x1", "1-2", "bs"], ["Shelving", "wall", "3x1", "1-2", "b"]] },
  { match: /^(arboretum|hydroponics|seed vault)$/i, size: [6, 10, 5, 9], items: [["Planter", "center", "2x1", "3-5", "bc"], ["Water tank", "corner", "1x1", "1", "b"], ["Bench", "wall", "2x1", "1-2", "t"], ["Workbench", "wall", "3x1", "0-1", "bs"]] },
  { match: /^(foundry|assembly line|refinery|droid factory|forge room)$/i, size: [6, 12, 5, 9], items: [["Engine block", "center", "1x1", "1-2", "bcn"], ["Forge", "wall", "2x1", "1-2", "bsn"], ["Workbench", "wall", "3x1", "1-2", "bs"], ["Pipe run", "wall", "3x1", "1-2", "b"], ["Parts bin", "center", "1x1", "1-2", "bc"], ["Fuel drum", "corner", "1x1", "0-2", "bcn"]] },
  { match: /^(throne room|trophy hall|audience hall|pleasure pit)$/i, size: [6, 12, 6, 10], items: [["Dais", "far", "3x1", "1", "c"], ["Couch", "wall", "2x1", "2-3", "bt"], ["Low table", "center", "1x1", "1-2", "bct"], ["Banner", "wall", "1x1", "1-3", "n"], ["Brazier", "corner", "1x1", "0-2", "bn"], ["Rug", "center", "2x2", "0-1", "n"]] },
  { match: /^(refresher|locker room|laundry)$/i, size: [3, 6, 3, 6], items: [["Sink", "wall", "1x1", "1-2", "bn"], ["Locker", "wall", "2x1", "1-2", "bn"], ["Bench", "wall", "2x1", "0-1", "t"]] },
  { match: /^(gunnery station|gun turret|point defence station)$/i, size: [3, 4, 3, 6], items: [["Gunnery seat", "far", "1x1", "1", "b"], ["Console", "wall", "1x1", "0-1", "bs"], ["Locker", "wall", "2x1", "0-1", "bn"]] },
  { match: /^(escape pod bay|lifeboat bay|equipment locker|crawlway|access shaft)$/i, size: [2, 4, 2, 6], items: [["Locker", "wall", "2x1", "0-2", "bn"], ["Pipe run", "wall", "3x1", "0-1", "b"], ["Parts bin", "corner", "1x1", "0-1", "bc"]] },
  { match: /^engine bay$/i, size: [3, 4, 5, 8], items: [["Power coupling", "far", "1x1", "1", "b"], ["Pipe run", "wall", "3x1", "1", "b"], ["Parts bin", "corner", "1x1", "1", "bc"]] },
  { match: /^engine room$/i, size: [5, 12, 6, 14], items: [["Reactor core", "center", "2x2", "1", "bc"], ["Coolant tank", "corner", "1x1", "2", "b"], ["Monitoring console", "wall", "2x1", "1-2", "bs"], ["Pipe run", "wall", "3x1", "1-2", "b"], ["Generator", "corner", "1x1", "0-1", "bcn"]] },
];

// Caves, ruins and trails are rock and rubble whatever a chamber is called
export const planFor = (room: Area, buildingType: string): RoomPlan => {
  // A droid dealer's showroom and repair bay are a shop's, whatever older worlds call them
  const named = buildingType === "droid dealer" && /^(showroom|repair bay)$/i.test(room.name) ? `droid ${room.name.toLowerCase()}` : room.name;
  const plan = (buildingType === "starship" ? SHIP_PLANS.find((p) => p.match.test(room.name)) : undefined) ?? ROOM_PLANS.find((p) => p.match.test(/^(cave|ruin|trailhead)$/.test(buildingType) && !/crypt|sanctum/i.test(room.name) ? "cave" : named))!;
  // A shop shows its wares: pieces of its own line stand on its sales floor
  const wares = /sales floor|upgrade showroom/i.test(room.name) ? SHOP_WARES[buildingType] : undefined;
  // (a round shop has aisles of its shelving down the middle too, two or three rows of them, its shelves round the curve, 2026-11-06, the user:
  // "Ailes of shelving in shops in the centre of the rooms, and curved shelving matching the room radius around the edge")
  const shelf = wares && room.layout?.shape ? wares.find(([name, place]) => place === "wall" && /shelf|rack|cabinet/i.test(name)) : undefined;
  const aisles: Furnishing[] = shelf ? [[shelf[0], "rows", "3x1", "2-3", shelf[4]]] : [];
  return wares ? { ...plan, items: [...aisles, ...plan.items, ...wares] } : plan;
};
// What each kind of shop has on show (physical pieces on the floor, not only the stock a trader lists)
const SHOP_WARES: Record<string, Furnishing[]> = {
  "general store": [["Goods shelf", "wall", "3x1", "2-3", "bc"], ["Produce bin", "center", "1x1", "2-3", "bc"], ["Cloth bolts", "wall", "2x1", "1", "bc"]],
  armsmith: [["Weapon rack", "wall", "2x1", "2-3", "bc"], ["Armor stand", "corner", "1x1", "2-3", "bc"], ["Display case", "center", "2x1", "1", "bc"]],
  "tech shop": [["Display case", "center", "2x1", "1-2", "bc"], ["Droid parts shelf", "wall", "3x1", "1-2", "bc"], ["Holo display", "corner", "1x1", "1", "bc"]],
  apothecary: [["Medical cabinet", "wall", "2x1", "2", "bc"], ["Herb rack", "wall", "2x1", "1-2", "bc"], ["Bacta tank", "corner", "1x1", "1", "b"]],
  outfitter: [["Clothing rack", "center", "2x1", "2-3", "bc"], ["Armor stand", "corner", "1x1", "1-2", "bc"], ["Cloth bolts", "wall", "2x1", "1", "bc"]],
  "curio shop": [["Curio shelf", "wall", "2x1", "2-3", "bc"], ["Statuette plinth", "corner", "1x1", "1-2", "bc"], ["Instrument rack", "wall", "2x1", "1", "bc"]],
  pawnshop: [["Curio shelf", "wall", "2x1", "1-2", "bc"], ["Display case", "center", "2x1", "1-2", "bc"], ["Weapon rack", "wall", "2x1", "1", "bc"]],
  shipyard: [["Starship part", "wall", "2x1", "2-3", "bc"], ["Display case", "center", "2x1", "1", "bc"], ["Weapon rack", "wall", "2x1", "1", "bc"]],
};

// What can be done with the wall-mounted and standing equipment of a room (house rule): a
// camera sees what is done in front of it, unless it is looped; an alarm panel raises or silences
// the building's alarm; an info kiosk gives the notices and what the law is doing; an access panel
// opens the locked doors of the building. Named by the furniture, so that worlds made before them
// can be given them (see addPanels).
export type UseKind = "camera" | "alarm" | "kiosk" | "access";
export const useKindOf = (name: string): UseKind | undefined =>
  /security camera|camera pole/i.test(name) ? "camera" : /alarm panel/i.test(name) ? "alarm" : /info kiosk|notice board|odds board/i.test(name) ? "kiosk" : /access panel/i.test(name) ? "access" : undefined;

// Whether a camera watches a room
export const camerasIn = (room: Pick<Area, "layout">) => !!room.layout?.assets.some((a) => useKindOf(a.name) === "camera");

// Gives rooms of a world made before them their panels, cameras and kiosks (life 10)
export function addPanels(world: World, r: Random) {
  for (const room of Object.values(world.areas)) {
    if (room.kind !== "room" || !room.layout || formOf(room)) continue;
    const building = world.areas[room.parentId ?? ""];
    if (!building || BUILDINGS[building.type]?.hostile) continue;
    const plan = planFor(room, building.type);
    const have = new Set(room.layout.assets.filter((a) => useKindOf(a.name)).map((a) => useKindOf(a.name)));
    for (const [name, place, size, count, flags = ""] of plan.items) {
      const kind = useKindOf(name);
      if (!kind || have.has(kind)) continue;
      const [w, h] = size.split("x").map(Number);
    for (let i = 0, wanted = range(count, r); i < wanted; i++) {
        const spot = findSpot(room.layout, r, place, w, h);
        if (!spot) break;
        const asset: RoomAsset = { id: `${room.id}-p${room.layout.assets.length + 1}`, kind: "furniture", name, ...spot, ...(flags.includes("b") ? { blocks: true } : {}) };
        room.layout.assets.push(asset);
        if (asset.blocks && floorFaults(room.layout)) room.layout.assets.pop();
        else have.add(kind);
      }
    }
  }
}

export const SECRET_WAYS = { built: ["Ventilation shaft", "Maintenance crawlway", "Loose wall panel", "Sewer grate", "Service hatch"], wild: ["Narrow fissure", "Half-buried tunnel", "Gap under the rubble", "Old animal run"] };
export const WINDOWLESS = /vault|cellar|basement|armory|detention|stash|compartment|crypt|tunnel|reactor|hold|den\b|stor/i;

export const OPPOSITE: Record<Side, Side> = { n: "s", s: "n", e: "w", w: "e" };
export const range = (text: string, r: Random) => {
  const [low, high = low] = text.split("-").map(Number);
  return r.int(low, high);
};
export const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// The curve of a round or oval room (see footprint.ts), worked out once per shape and size
const curves = new Map<string, boolean[][]>();
// Whether a square of a room is floor: all are, unless the room is round or oval and it lies outside the curve
export function standsAt(layout: RoomLayout, x: number, y: number): boolean {
  if (layout.mask) return layout.mask[y]?.[x] === "#";
  if (layout.well && Math.hypot(x + 0.5 - layout.width / 2, y + 0.5 - layout.height / 2) < layout.well) return false;
  if (!layout.shape) return true;
  const key = `${layout.shape}:${layout.width}x${layout.height}`;
  let grid = curves.get(key);
  if (!grid) {
    grid = standing(layout.width, layout.height, shapeRadii(layout.shape, layout.width, layout.height));
    curves.set(key, grid);
  }
  return grid[x]?.[y] ?? false;
}
// Whether a corridor's squares that touch a round room's squares only touch floor of the room (so it meets the curve on
// a standing stretch of a side, and not at a cut corner). `shape` is the curve it would have.
// How many of the room's squares beside a corridor stand (are floor) once the room takes the curve
export function standingBeside(room: RoomLayout, corridor: RoomLayout, shape: Shape): number {
  const curved = { ...room, shape };
  let n = 0;
  for (let y = corridor.y; y < corridor.y + corridor.height; y++) for (let x = corridor.x; x < corridor.x + corridor.width; x++) {
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const inRoom = nx >= room.x && nx < room.x + room.width && ny >= room.y && ny < room.y + room.height;
      if (inRoom && standsAt(curved, nx - room.x, ny - room.y)) n++;
    }
  }
  return n;
}
function meetsStanding(room: RoomLayout, corridor: RoomLayout, shape: Shape): boolean {
  const curved = { ...room, shape };
  for (let y = corridor.y; y < corridor.y + corridor.height; y++) for (let x = corridor.x; x < corridor.x + corridor.width; x++) {
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const inRoom = nx >= room.x && nx < room.x + room.width && ny >= room.y && ny < room.y + room.height;
      if (inRoom && !standsAt(curved, nx - room.x, ny - room.y)) return false;
    }
  }
  return true;
}
// Whether every square of a block of a room is floor
export const standsAll = (layout: RoomLayout, x: number, y: number, w: number, h: number) => {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (!standsAt(layout, xx, yy)) return false;
  return true;
};

// The squares of a room that are free to stand on (true), given its assets
function freeSquares(layout: RoomLayout): boolean[][] {
  const free = Array.from({ length: layout.height }, (_, y) => Array.from({ length: layout.width }, (_, x) => standsAt(layout, x, y)));
  for (const asset of layout.assets) {
    if (!asset.blocks) continue;
    for (let y = asset.y; y < asset.y + asset.h; y++) for (let x = asset.x; x < asset.x + asset.w; x++) if (free[y]?.[x] !== undefined) free[y][x] = false;
  }
  return free;
}

// Whether every way in or out of a room can still be walked to from the first. A way is reached from a free square of its own or
// beside it (stairs stand on squares nothing can walk through, so they are reached from the squares round them)
function walkable(layout: RoomLayout): boolean {
  const ways = layout.assets.filter((a) => a.kind === "door" || a.kind === "exit" || a.kind === "secret" || a.kind === "stairs");
  if (ways.length < 2) return true;
  const free = freeSquares(layout);
  const access = (w: RoomAsset) => {
    const out: [number, number][] = [];
    for (let y = w.y - 1; y <= w.y + w.h; y++) {
      for (let x = w.x - 1; x <= w.x + w.w; x++) {
        const inside = x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h;
        const corner = (x < w.x || x >= w.x + w.w) && (y < w.y || y >= w.y + w.h);
        if (!corner && free[y]?.[x]) out.push([x, y]);
        void inside;
      }
    }
    return out;
  };
  const seen = new Set<string>();
  const queue: [number, number][] = [];
  for (const sq of access(ways[0])) {
    seen.add(`${sq[0]},${sq[1]}`);
    queue.push(sq);
  }
  while (queue.length) {
    const [x, y] = queue.pop()!;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (!free[ny]?.[nx] || seen.has(`${nx},${ny}`)) continue;
      seen.add(`${nx},${ny}`);
      queue.push([nx, ny]);
    }
  }
  return ways.every((w) => access(w).some(([x, y]) => seen.has(`${x},${y}`)));
}

// What is wrong with the floor of a room, counted: a pair of pieces that touch only at a corner
// (the gap between them is too narrow to walk through, so a square on either side is cut off
// from the other), a stretch of floor that cannot be walked to from the rest, or a way in or out
// that cannot be reached. Furniture is placed only where this stays at nothing.
export function floorFaults(layout: RoomLayout): number {
  const free = freeSquares(layout);
  const { width: W, height: H } = layout;
  let faults = walkable(layout) ? 0 : 1;
  for (let y = 0; y + 1 < H; y++) {
    for (let x = 0; x + 1 < W; x++) {
      const [a, b, c, d] = [free[y][x], free[y][x + 1], free[y + 1][x], free[y + 1][x + 1]];
      if ((!a && !d && b && c) || (!b && !c && a && d)) faults++;
    }
  }
  const seen = Array.from({ length: H }, () => Array.from({ length: W }, () => false));
  let regions = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!free[y][x] || seen[y][x]) continue;
      regions++;
      const stack = [[x, y]];
      seen[y][x] = true;
      while (stack.length) {
        const [cx, cy] = stack.pop()!;
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          if (!free[ny]?.[nx] || seen[ny][nx]) continue;
          seen[ny][nx] = true;
          stack.push([nx, ny]);
        }
      }
    }
  }
  return faults + Math.max(0, regions - 1);
}

// Where to stand to take a way between floors set in a room's floor (stairs up to a gallery, the way out of a pit), in the room's
// squares, best first. Stairs nobody can stand on are taken from beside them: from the square at their foot when it is known
// which way they climb, else from any square that touches one of their sides. Stairs that can be stood on are taken where they are.
// The map (LocalMap) walks to the first of these that is open; the access test (tests/world/access.test.ts) does the same.
export function stairsApproach(asset: Pick<RoomAsset, "x" | "y" | "w" | "h" | "blocks" | "toward">): { x: number; y: number }[] {
  const { x, y, w, h } = asset;
  if (!asset.blocks) return Array.from({ length: w * h }, (_, i) => ({ x: x + (i % w), y: y + Math.floor(i / w) }));
  const sides: Record<Side, { x: number; y: number }[]> = {
    n: Array.from({ length: w }, (_, i) => ({ x: x + i, y: y - 1 })),
    s: Array.from({ length: w }, (_, i) => ({ x: x + i, y: y + h })),
    w: Array.from({ length: h }, (_, i) => ({ x: x - 1, y: y + i })),
    e: Array.from({ length: h }, (_, i) => ({ x: x + w, y: y + i })),
  };
  // (the foot first, then its sides; never the top, where the flight meets the floor above)
  if (asset.toward) return [...sides[OPPOSITE[asset.toward]], ...(["n", "s", "e", "w"] as Side[]).filter((s) => s !== asset.toward && s !== OPPOSITE[asset.toward!]).flatMap((s) => sides[s])];
  return (["s", "n", "e", "w"] as Side[]).flatMap((s) => sides[s]);
}

// The squares a player walks to to take stairs, of those `free` says can be stood on: the foot, if one is free, else any square
// beside them (or their own squares, for stairs that can be stood on). The map's tap (LocalMap) and the walk check use this.
export function stairsGoals(asset: Pick<RoomAsset, "x" | "y" | "w" | "h" | "blocks" | "toward">, free: (x: number, y: number) => boolean): { x: number; y: number }[] {
  const goals = stairsApproach(asset);
  const foot = asset.blocks && asset.toward ? goals.slice(0, asset.toward === "n" || asset.toward === "s" ? asset.w : asset.h).filter((q) => free(q.x, q.y)) : [];
  return foot.length ? foot : goals.filter((q) => free(q.x, q.y));
}

// Where someone coming into a room from another room of the building stands first, in the room's squares: at the way that
// joins the two (a door's own square, the foot of stairs nobody stands on), the one nearest to where they were (`last`, on the
// building's grid) if there are several; nothing when no way joins them (the map then puts them at the open square nearest `last`)
export function arrivalSquares(layout: RoomLayout, fromId: string, last: { x: number; y: number }): { x: number; y: number }[] {
  const ways = layout.assets.filter((a) => a.to === fromId && (a.kind === "door" || a.kind === "exit" || a.kind === "secret" || a.kind === "stairs" || a.kind === "window"));
  const near = (a: RoomAsset) => Math.hypot(layout.x + a.x - last.x, layout.y + a.y - last.y);
  const way = [...ways].sort((p, q) => near(p) - near(q))[0];
  if (!way) return [];
  return way.kind === "stairs" ? stairsApproach(way) : [{ x: way.x, y: way.y }];
}

// How far up the climb of a way between floors the floor is at a point of it (0 at its foot, 1 at its top), the point in squares
// from the room's north-west corner (the middle of a square half way into it). A straight flight, lift or ladder rises evenly
// towards `climb.toward`; a switchback rises along its low lane to the landing (a half), then back along the other lane to the top.
export function climbAt(l: Pick<RoomLayout, "width" | "height" | "climb" | "switchback">, x: number, y: number): number {
  if (!l.climb) return 0;
  const { toward } = l.climb;
  const along = toward === "e" || toward === "w" ? l.width : l.height;
  // From the near end (the side opposite `toward`)
  const u = toward === "e" ? x : toward === "w" ? l.width - x : toward === "s" ? y : l.height - y;
  if (!l.switchback) return Math.max(0, Math.min(1, u / along));
  const lane = (toward === "e" || toward === "w" ? y : x) < 1 ? 0 : 1;
  const run = along - 1;
  if (u >= run) return 0.5;
  const t = Math.max(0, Math.min(1, u / run));
  return lane === l.switchback.low ? t / 2 : 1 - t / 2;
}
// The floor's height at a square of a room, in levels (a floor of a building is one level)
export const floorLevelAt = (l: Pick<RoomLayout, "level" | "width" | "height" | "climb" | "switchback">, x: number, y: number) =>
  (l.level ?? 0) + climbAt(l, x + 0.5, y + 0.5) * (l.climb?.levels ?? 0);
// The lowest and highest floor a room stands on (a way between floors spans the two it joins; a room with a mezzanine is two floors high)
export const floorsOf = (l: Pick<RoomLayout, "level" | "climb" | "tall">): [number, number] => [l.level ?? 0, (l.level ?? 0) + (l.climb?.levels ?? 0) + (l.tall ? 1 : 0)];
// Whether someone can step between two squares of a room that touch (side or corner): never across the well of a switchback, from
// one flight to the other, but on its landing
export function canStep(l: Pick<RoomLayout, "width" | "height" | "climb" | "switchback">, from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  if (!l.switchback || !l.climb) return true;
  const across = (q: { x: number; y: number }) => (l.climb!.toward === "e" || l.climb!.toward === "w" ? q.y : q.x);
  const landing = (q: { x: number; y: number }) => climbAt(l, q.x + 0.5, q.y + 0.5) === 0.5;
  return across(from) === across(to) || (landing(from) && landing(to));
}

// ---------------------------------------------------------------------------------------------
// Stair blocks, redone 2026-11-06 (the user: "stairwells should be larger to accommodate landings for each floor level of a building, and stairs
// should STACK upon one another to allow access to ALL building levels from WITHIN a SINGLE stairwell asset with landings and doors at each floor
// level (the player should NOT need to enter the room to access the next stair set), we have too many doors and unused corridors").
// (First laid out 2026-10-20, the user's design: five lanes, a hall and a flight in the room's wall for each floor.) Rooms over and under one another
// stand on one footprint: a ground room (the host), the rooms stacked over it (a tower has several) and the basement under it. Beside the host's
// wall stands ONE stairwell, two squares wide, in two parts away from the wall:
//   the landings   LANDING squares deep against the wall: one for each floor of the column, stacked on one another, each with ONE doorway into the
//                  room on its floor (the host's wall holds a doorway for each floor in turn: the rooms over and under it hold theirs)
//   the flights    BLOCK_LENGTH squares long beyond the landings: a switchback for each floor, stacked on one another in the same two lanes, its foot
//                  at the landing of its floor (the lane `foot`) and its head at the landing of the floor above (the lane `head`)
// Every flight opens at its foot onto the landing of the floor it rises from and at its head onto the landing of the floor it rises to, so that
// the stairwell is climbed from the ground to the top (and down to the cellar) without going into a room in between. The two flights up
// from a floor are one room, a switchback climbing a level (`layout.switchback`, its far row the turn).
// ---------------------------------------------------------------------------------------------

export const LANDING = 2;
export type Lane = "foot" | "head";

export interface StairBlock {
  lanes: Lane[];
  // The landing on the ground floor (against the host's wall), and one for each floor of the column, the cellars' and the upper floors'
  hall: RoomLayout;
  landings: { floor: number; layout: RoomLayout }[];
  // A flight for each floor climbed (the first from the ground floor), and for each floor down (the first to the basement)
  ups: RoomLayout[];
  downs: RoomLayout[];
  // The doors of the block, two to a door (one in each room, sharing `key`): `room` is "host" (the footprint of the host: the host, a room over it or
  // a basement), "land<floor>", "up<n>" or "down<n>"; the square is the room's own, set in its wall `side`. The keys: floor<f> (the room on floor f and
  // the landing of that floor); foot-up<n> (landing n and the flight up n) and head-up<n> (the flight and landing n + 1); foot-down<n> (landing -n - 1
  // and the flight down n) and head-down<n> (the flight and landing -n)
  doors: { key: string; room: string; x: number; y: number; side: Side }[];
}

// The stairwell beside `host` on its `side`, its first lane `at` squares along that side from the host's corner (north or west), with `ups`
// flights up and `downs` down, each over (or under) the one before in the same lanes
export function stairBlock(host: Pick<RoomLayout, "x" | "y" | "width" | "height">, side: Side, at: number, mirror: boolean, ups: number, downs: number): StairBlock {
  const lanes: Lane[] = mirror ? ["head", "foot"] : ["foot", "head"];
  const F = BLOCK_LENGTH;
  const D = LANDING;
  // The rectangle of a part `n` squares long that starts `from` squares out from the host's wall
  const rect = (from: number, n: number) =>
    side === "e" ? { x: host.x + host.width + from, y: host.y + at, width: n, height: 2 }
    : side === "w" ? { x: host.x - from - n, y: host.y + at, width: n, height: 2 }
    : side === "s" ? { x: host.x + at, y: host.y + host.height + from, width: 2, height: n }
    : { x: host.x + at, y: host.y - from - n, width: 2, height: n };
  // A lane's square at a row (0 the near end) of a part `n` squares long
  const local = (lane: number, row: number, n: number) =>
    side === "e" ? { x: row, y: lane } : side === "w" ? { x: n - 1 - row, y: lane } : side === "s" ? { x: lane, y: row } : { x: lane, y: n - 1 - row };
  // The host's wall square beside a lane (the same in every room on its footprint)
  const onHost = (lane: number) => (side === "e" ? { x: host.width - 1, y: at + lane } : side === "w" ? { x: 0, y: at + lane } : side === "s" ? { x: at + lane, y: host.height - 1 } : { x: at + lane, y: 0 });
  const near = OPPOSITE[side];
  const foot = lanes.indexOf("foot");
  const head = lanes.indexOf("head");
  const floors = Array.from({ length: ups + downs + 1 }, (_, i) => i - downs);
  const landings = floors.map((floor) => ({ floor, layout: { ...rect(0, D), assets: [], form: "corridor" as Form, ...(floor ? { level: floor } : {}) } as RoomLayout }));
  const hall = landings.find((l) => l.floor === 0)!.layout;
  const doors: StairBlock["doors"] = [];
  for (const { floor } of landings) {
    doors.push({ key: `floor${floor}`, room: "host", ...onHost(foot), side }, { key: `floor${floor}`, room: `land${floor}`, ...local(foot, 0, D), side: near });
  }
  const flight = (f: number): RoomLayout => ({ ...rect(D, F), assets: [], level: f, form: "stairs", climb: { toward: side, levels: 1 }, switchback: { low: foot as 0 | 1 } });
  const upRooms: RoomLayout[] = [];
  const downRooms: RoomLayout[] = [];
  for (let f = -downs; f < ups; f++) {
    const tag = f >= 0 ? `up${f}` : `down${-1 - f}`;
    if (f >= 0) upRooms[f] = flight(f);
    else downRooms[-1 - f] = flight(f);
    // Its foot: from the landing of the floor it rises from, in the landing's far wall; its head: onto the landing of the floor above
    doors.push({ key: `foot-${tag}`, room: `land${f}`, ...local(foot, D - 1, D), side }, { key: `foot-${tag}`, room: tag, ...local(foot, 0, F), side: near });
    doors.push({ key: `head-${tag}`, room: tag, ...local(head, 0, F), side: near }, { key: `head-${tag}`, room: `land${f + 1}`, ...local(head, D - 1, D), side });
  }
  return { lanes, hall, landings, ups: upRooms, downs: downRooms, doors };
}
export const PANE_LATCH_DC = 12;
export const PANE_BREAK_DC = 10;
export const PANE_SENSOR_DC = 13;
export const PANE_SENSOR_SEEN = 13;
export const climbable = (pane?: Pane) => !!pane && (pane.size === "large" || pane.size === "wide");
const FORTIFIED = /^(garrison|command post|guardhouse|gatehouse|hideout|operations center|city gate|town gate)$/;
const GRAND = /^(palace|estates|manor house|gambling hall)$/;
const SHOPS = /^(general store|armsmith|tech shop|apothecary|outfitter|curio shop|pawnshop|droid dealer|vehicle dealer|market)$/;

// The window a room of a kind of building gets: slits in fortified places and rooms kept under guard, portholes on stations,
// great windows (locked, alarmed) in the houses of the rich, shop glass (locked at night) in shops, and a mix elsewhere
export function paneFor(buildingType: string, roomName: string, station: boolean, r: Random): Pane {
  if (station) return { size: "small", latch: "locked", dc: 15 };
  if (FORTIFIED.test(buildingType) || /guard|armou?ry|security|checkpoint|cell|watch|lookout/i.test(roomName)) return { size: "slit", latch: "locked", dc: 15 };
  if (GRAND.test(buildingType)) {
    const locked = r.chance(0.7);
    return { size: r.chance(0.6) ? "wide" : "large", latch: locked ? "locked" : "latched", ...(locked ? { dc: 15 } : {}), ...(buildingType === "palace" || r.chance(0.6) ? { alarmed: true } : {}) };
  }
  if (SHOPS.test(buildingType)) {
    const locked = r.chance(0.6);
    return { size: "large", latch: locked ? "locked" : "latched", ...(locked ? { dc: 12 } : {}), ...(r.chance(/armsmith|pawnshop|curio/.test(buildingType) ? 0.6 : 0.3) ? { alarmed: true } : {}) };
  }
  const roll = r.next();
  // (2026-11-12, the user: too many windows could be opened: a house's are mostly too small to get through, a fifth are large)
  return { size: r.chance(0.2) ? "large" : r.chance(0.3) ? "slit" : "small", latch: roll < 0.3 ? "open" : roll < 0.8 ? "latched" : "locked", ...(roll >= 0.8 ? { dc: 12 } : {}), ...(r.chance(0.1) ? { alarmed: true } : {}) };
}
// A window set at square `at` of a wall `length` squares long keeps clear of the corners (2026-11-12, the user: a window's frame hung over the edge of the building): its frame stands
// out of the wall and a corner may be rounded, so a large window wants two squares of wall to its corner and a great one more; where it has less it is a small one
export function fitPane(pane: Pane, at: number, length: number): Pane {
  const room = Math.min(at + 0.5, length - at - 0.5);
  const need = { slit: 0, small: 0, large: 1.65, wide: 1.9 }[pane.size];
  return room >= need ? pane : { ...pane, size: "small" };
}
// What a window is called, by its size
export const paneName = (pane: Pane, station: boolean) => (station && pane.size === "small" ? "Porthole" : { slit: "Window slit", small: "Small window", large: "Window", wide: "Great window" }[pane.size]);

// A window opened, its lock picked, its glass broken or its sensor disabled: a new world (the window is an asset of its room)
export function setPane(world: World, roomId: string, assetId: string, change: Partial<Pane>): World {
  const room = world.areas[roomId];
  if (!room?.layout) return world;
  const assets = room.layout.assets.map((a) => (a.id === assetId && a.pane ? { ...a, pane: { ...a.pane, ...change } } : a));
  return { ...world, areas: { ...world.areas, [roomId]: { ...room, layout: { ...room.layout, assets } } } };
}

// ---- Climbing the outside of a building (2026-10-21; the user: a balcony is not climbed to as standard, a grappling hook reaches it).
// A balcony, or a window above the ground floor, is reached from the street (and left for it) only with gear: flying (a jetpack or
// rocket boots running) or friction-grip gear worn (a climbing speed, the book) need no check; a grappling hook thrown up and its line
// climbed is a Strength (Athletics) check, DC 10, a minute a try (house rule). Its line is 50 ft. (the book) and each fibercord cable
// carried adds its own; a storey is 10 ft. (house rule), so the line reaches its feet / 10 floors up. Down again: the same gear, or a
// repulsor pack's slow fall. Roofs have their ladders.
export const STOREY_FEET = 10;
export const GRAPPLE_DC = 10;
export const LEAP_DC = 10;
export interface ClimbGear {
  // The gear running or worn that does it (an item's name)
  flying?: string;
  grips?: string;
  descent?: string;
  // Feet of line: the hook's and the cables'
  hookFeet?: number;
  lineFeet?: number;
  // The hook that is fired (real-time aim and fire on the map): its name, ranges and cable, in feet
  shot?: { name: string; range: number; long: number; cable: number };
  // How high the climber reaches with a running jump (jumpReach's `reach`, in feet; 2026-10-27, the user: jumping outside a fight too)
  reach?: number;
}
// Down without any of it (2026-10-26): a jump, which is a fall (see "Jumping, falling and gravity")
// Up without gear (2026-10-27): a running leap at the edge, when the jump's reach (jumpReach: the high jump plus 1½ times the climber's
// height) is as high as the edge; the climber hauls themselves over it with Strength (Athletics), DC 10 (house rule)
export type ClimbWay = { how: "fly" | "grips" | "hook" | "descent"; by: string; dc?: number } | { how: "leap"; by: string; dc: number; feet: number } | { how: "jump"; by: string; feet: number } | { how: "none"; why: string };
export function climbWay(levels: number, gear: ClimbGear, down = false): ClimbWay {
  if (gear.flying) return { how: "fly", by: gear.flying };
  if (gear.grips) return { how: "grips", by: gear.grips };
  if (down && gear.descent) return { how: "descent", by: gear.descent };
  const feet = levels * STOREY_FEET;
  if (!down && gear.reach !== undefined && gear.reach >= feet) return { how: "leap", by: "a running leap", dc: LEAP_DC, feet };
  if (gear.hookFeet && gear.hookFeet + (gear.lineFeet ?? 0) >= feet) return { how: "hook", by: "Grappling hook", dc: GRAPPLE_DC };
  if (down) return { how: "jump", by: "a jump", feet };
  if (gear.hookFeet) return { how: "none", why: `${feet} ft. up: the hook's line is ${gear.hookFeet + (gear.lineFeet ?? 0)} ft.` };
  return { how: "none", why: `${feet} ft. up a sheer wall: a grappling hook, friction-grip gear or a jetpack would get you there` };
}
// The climbing gear of what a character carries, wears and has running (each read from the item's text: gear.ts accessoryOf, gearUse)
export function climbGearOf(items: { name: string; description?: string; equipmentCategory?: string }[], worn: string[], isRunning: (name: string) => boolean): ClimbGear {
  const gear: ClimbGear = {};
  for (const item of items) {
    const use = gearUse({ name: item.name, equipmentCategory: item.equipmentCategory, description: item.description });
    const facts = use?.kind === "accessory" ? use.facts : undefined;
    if (facts?.fly && isRunning(item.name)) gear.flying = item.name;
    if (facts?.climb && worn.includes(item.name)) gear.grips = item.name;
    if (facts?.descent && isRunning(item.name)) gear.descent = item.name;
    if (use?.kind === "grapple") {
      gear.hookFeet = Math.max(gear.hookFeet ?? 0, use.feet);
      if (use.shot && (!gear.shot || use.shot.long > gear.shot.long)) gear.shot = { name: item.name, ...use.shot, cable: use.feet };
    }
    if (use?.kind === "rope") gear.lineFeet = (gear.lineFeet ?? 0) + use.feet;
  }
  return gear;
}
export const climbLabel = (way: ClimbWay, down: boolean) =>
  way.how === "jump" ? `Jump down (${way.feet} ft.) to` : way.how === "leap" ? `Leap up (${way.feet} ft.) to` : way.how === "fly" ? (down ? "Fly down to" : "Fly up to") : way.how === "grips" ? (down ? "Climb down (friction grips) to" : "Climb up (friction grips) to") : way.how === "descent" ? "Drop slowly (repulsor pack) to" : way.how === "hook" ? (down ? "Climb down the line to" : "Throw the grappling hook up to") : "";
// The ways up the outside of the building the party stands in front of (its balconies), or down from the balcony they stand on
export function outsideClimbs(world: World, areaId: string, gear: ClimbGear): Exit[] {
  const area = world.areas[areaId];
  if (!area) return [];
  const exit = (to: string, levels: number, down: boolean): Exit[] => {
    const way = climbWay(levels, gear, down);
    return way.how === "none" ? [] : [{ to, via: down ? "leave" : "enter", label: climbLabel(way, down), travel: "", scale: way, ...(down ? {} : { secret: true }) }];
  };
  // (a roof too, whether or not it has a ladder: 2026-10-27, the user: every roof is reached by jumping, a hook, grips or flight)
  const high = (r: Area) => formOf(r) === "balcony" || formOf(r) === "roof";
  if (area.kind === "building") return childrenOf(world, area.id).filter(high).flatMap((b) => exit(b.id, b.layout?.level ?? 1, false));
  if (area.kind === "room" && high(area) && area.parentId) return exit(area.parentId, area.layout?.level ?? 1, true);
  return [];
}
// A way that goes up to a roof, or down from one, by a ladder or by gear (2026-10-27): what the map draws the party doing on the way
// instead of setting them on the roof or the street at once (client interiors/transit.ts). A balcony is walked onto through its doors:
// only gear (a leap, a line, flight) takes the party up the wall to it.
export interface VerticalMove {
  // The roof or balcony
  area: string;
  up: boolean;
  levels: number;
  kind: "ladder" | "grips" | "hook" | "fly" | "leap" | "jump" | "descent";
}
// (a storey's height in metres, as the map draws it: LocalMap LEVEL_H)
export const ARCH_LEVEL = 3.4;
export function verticalMove(world: World, fromId: string, exit: Exit): VerticalMove | null {
  const from = world.areas[fromId];
  const to = world.areas[exit.to];
  // A hut of a tree or stilt village (canopyOf), whose way in from the forest floor is a ladder (2026-11-06, the user: "climbable ladders"; the party
  // went from the platform to the ground at once): up it going in, down it going out, as a roof's ladder is
  const hut = (a?: Area) => !!a && a.kind === "room" && !!a.layout?.aloft && (a.layout.level ?? 0) === 0 && !formOf(a);
  const intoHut = exit.via === "enter" && hut(to) && to.parentId === fromId;
  const outOfHut = exit.via === "leave" && hut(from) && from.parentId === exit.to;
  if (intoHut || outOfHut) {
    const h = intoHut ? to : from;
    if (exit.scale?.how === "none") return null;
    return { area: h.id, up: intoHut, levels: Math.max(1, Math.round(h.layout!.aloft! / ARCH_LEVEL)), kind: exit.scale?.how ?? "ladder" };
  }
  const high = (a?: Area) => !!a && a.kind === "room" && (formOf(a) === "roof" || formOf(a) === "balcony");
  const up = exit.via === "enter" && high(to) && to.parentId === fromId;
  const down = exit.via === "leave" && high(from) && from.parentId === exit.to;
  if (!up && !down) return null;
  const high_ = up ? to : from;
  const how = exit.scale?.how;
  if (how === "none") return null;
  if (!how && formOf(high_) !== "roof") return null;
  return { area: high_.id, up, levels: high_.layout?.level ?? 1, kind: how ?? "ladder" };
}

// ---- Jumping, falling and gravity (2026-10-26; the user: "a jumping mechanic and gravity ... jet packs, climbing, grapple hooks ...
// relevant falling damage (depends on armour, and falling speed, jet packs need a burst before hitting the ground)").
// The books (Player's Handbook, Movement and Position; Environment, Falling): a long jump covers up to the Strength score in feet after
// 10 ft. on foot, half that standing; a high jump rises 3 + the Strength modifier feet, half that standing; a jumper reaches up the
// height of the jump plus 1½ times their own height; each foot jumped costs a foot of movement. Climbing costs a foot more each foot,
// unless the creature has a climbing speed. A fall does 1d6 kinetic damage for every 10 ft., at most 20d6, and the creature lands prone
// unless it took no damage. House rules (the books give no gravity, falling speed or armour on a fall; see REVIVAL_NOTES "Play rules"):
// - A world's pull: standard on most worlds, a little more or less by the world (0.9 or 1.1), light (0.7) on a barren world, heavy (1.5)
//   out of doors on a gas giant's platforms (the gravity hazard there; indoors the plating keeps it standard); aboard a ship, or with a
//   gravity generator running, standard. Jumps go as far divided by the pull; a fall does damage for its height times the pull.
// - Falling speed: 500 ft. a round times the pull.
// - Armour: heavy armour lands harder: the dice are d8s.
// - Flying (a jetpack, rocket boots running) or a repulsor pack's slowed descent sets the creature down unhurt. A jetpack or rocket boots
//   carried but not running can be fired in a burst before the ground (its reaction): a Dexterity (Acrobatics) check, DC 10, + 1 for
//   every 10 ft. of the fall (times the pull) past the first 30; on a success the fall does no damage, on a failure half.
// - A deliberate jump down: a Dexterity (Acrobatics) check, DC 10, takes the first 10 ft. off the fall.
// - A creature's height for its reach: Tiny 1½ ft., Small 3, Medium 6, Large 12, Huge 24, Gargantuan 48.
export interface Pull {
  g: number;
  label: string;
}
export function gravityOf(world: World, areaId: string, generator = false): Pull {
  const planet = ancestor(world, areaId, "planet");
  const area = world.areas[areaId];
  const building = area?.kind === "building" ? area : ancestor(world, areaId, "building");
  if (!planet || building?.type === "starship") return { g: 1, label: "standard (artificial)" };
  if (generator) return { g: 1, label: "standard (gravity generator)" };
  if (planet.type === "gas giant") return hazardsAt(world, areaId, 12 * 60).some((h) => h.hazard === "gravity") ? { g: 1.5, label: `heavy (${planet.name})` } : { g: 1, label: "standard (the platform's plating)" };
  if (planet.type === "barren") return { g: 0.7, label: `light (${planet.name})` };
  const g = [0.9, 1, 1, 1.1][hashOf(planet.id) % 4];
  return { g, label: g < 1 ? `a little light (${planet.name})` : g > 1 ? `a little heavy (${planet.name})` : "standard" };
}
export const SIZE_HEIGHT_FEET: Record<string, number> = { Tiny: 1.5, Small: 3, Medium: 6, Large: 12, Huge: 24, Gargantuan: 48 };
// How far a creature jumps: the long jump and the high jump in feet, and how high it reaches with its hands at the top of a high jump
export function jumpReach(strength: number, runUp: boolean, g = 1, size = "Medium"): { long: number; high: number; reach: number } {
  const mod = Math.floor((strength - 10) / 2);
  const long = Math.max(0, Math.floor((runUp ? strength : strength / 2) / g));
  const high = Math.max(0, Math.floor((runUp ? 3 + mod : (3 + mod) / 2) / g));
  return { long, high, reach: high + 1.5 * (SIZE_HEIGHT_FEET[size] ?? 6) };
}
export const FALL_FEET_PER_ROUND = 500;
export interface FallGear {
  heavy?: boolean;
  // Running: flight, a slowed descent (the item's or the gear's name)
  flying?: string;
  descent?: string;
  // A jetpack or rocket boots carried, not running, and a reaction to fire it with
  burst?: string;
  // Jumped down on purpose
  jumped?: boolean;
}
export interface FallPlan {
  feet: number;
  g: number;
  // Feet a round it falls, and the rounds the fall lasts
  speed: number;
  rounds: number;
  dice: number;
  die: 6 | 8;
  // Set down unhurt by what is running
  safe?: string;
  // The checks that soften it
  burst?: { by: string; dc: number };
  jump?: { dc: number };
}
export function fallPlan(feet: number, g = 1, gear: FallGear = {}): FallPlan {
  const speed = Math.round(FALL_FEET_PER_ROUND * g);
  const base = { feet, g, speed, rounds: Math.max(1, Math.ceil(feet / speed)), die: (gear.heavy ? 8 : 6) as 6 | 8 };
  const safe = gear.flying ?? gear.descent;
  if (safe) return { ...base, dice: 0, safe };
  const dice = Math.min(20, Math.floor((feet * g) / 10));
  return {
    ...base,
    dice,
    ...(gear.burst && dice ? { burst: { by: gear.burst, dc: 10 + Math.max(0, Math.floor((feet * g - 30) / 10)) } } : {}),
    ...(gear.jumped && dice ? { jump: { dc: 10 } } : {}),
  };
}
// What a fall comes to, given the checks made (their totals): the dice to roll, whether halved, and how it reads
export function fallOutcome(plan: FallPlan, checks: { burst?: number; jump?: number } = {}): { dice: number; half: boolean; text: string } {
  const how = plan.g !== 1 ? ` in ${plan.g}× gravity` : "";
  if (plan.safe) return { dice: 0, half: false, text: `drops ${plan.feet} feet${how} and ${plan.safe} sets them down gently` };
  let dice = plan.dice;
  const notes: string[] = [];
  if (plan.jump && checks.jump !== undefined) {
    if (checks.jump >= plan.jump.dc) {
      dice = Math.max(0, dice - 1);
      notes.push(`lands well (Acrobatics ${checks.jump})`);
    } else notes.push(`lands badly (Acrobatics ${checks.jump})`);
  }
  if (plan.burst && checks.burst !== undefined && dice) {
    if (checks.burst >= plan.burst.dc) return { dice: 0, half: false, text: `falls ${plan.feet} feet${how}, fires the ${plan.burst.by.toLowerCase()} in a burst just above the ground and lands on their feet (Acrobatics ${checks.burst}, DC ${plan.burst.dc})` };
    return { dice, half: true, text: `falls ${plan.feet} feet${how}; a late burst of the ${plan.burst.by.toLowerCase()} (Acrobatics ${checks.burst}, DC ${plan.burst.dc}) halves the blow` };
  }
  return { dice, half: false, text: `falls ${plan.feet} feet${how}${notes.length ? ` and ${notes.join(", ")}` : ""}` };
}

// The square inside a room that touches the given wall at the given step along it
export const wallSquare = (layout: RoomLayout, side: Side, along: number) =>
  side === "n" ? { x: along, y: 0 } : side === "s" ? { x: along, y: layout.height - 1 } : side === "w" ? { x: 0, y: along } : { x: layout.width - 1, y: along };

// Where the pillars of a hall stand (2026-11-09; the user: pillars "seem to be placed too often and randomly ... need updated logic to be placed regularly"): a colonnade, two rows
// along the longer side at a quarter and three quarters of the way across (one row down the middle of a narrow room), a pillar every three squares, the run centred and mirrored so
// that both ends match. Listed centre first and in pairs, so that a room that takes fewer pillars takes the middle ones, evenly; the caller keeps those that fit.
export function colonnade(width: number, height: number): { x: number; y: number }[] {
  const alongX = width >= height;
  const L = alongX ? width : height;
  const S = alongX ? height : width;
  if (L < 5 || S < 4) return [];
  const a = Math.max(1, Math.round(S * 0.25));
  const rows = S - 1 - a > a ? [a, S - 1 - a] : [Math.floor((S - 1) / 2)];
  // (an even run has no middle square: it takes an even number of pillars, so that the ends match)
  let m = Math.max(1, Math.floor((L - 2) / 3));
  if (L % 2 === 0 && m % 2 === 1) m = Math.max(2, m - 1);
  const columns = Array.from({ length: m }, (_, j) => {
    const p = (L - 1) / 2 + (j - (m - 1) / 2) * 3;
    return { j, at: j < (m - 1) / 2 ? Math.floor(p) : Math.ceil(p) };
  }).sort((p, q) => Math.abs(p.j - (m - 1) / 2) - Math.abs(q.j - (m - 1) / 2) || p.j - q.j);
  return columns.flatMap(({ at }) => rows.map((row) => (alongX ? { x: at, y: row } : { x: row, y: at })));
}

// Somewhere for an asset of the given size, where nothing stands and no way in is blocked
export function findSpot(layout: RoomLayout, r: Random, place: Furnishing[1], w: number, h: number, awayFrom?: Side): { x: number; y: number; w: number; h: number } | undefined {
  const taken = (x: number, y: number, ww: number, hh: number) =>
    x < 0 || y < 0 || x + ww > layout.width || y + hh > layout.height || !standsAll(layout, x, y, ww, hh) ||
    layout.assets.some((a) => a.x < x + ww && x < a.x + a.w && a.y < y + hh && y < a.y + a.h);
  const options: { x: number; y: number; w: number; h: number }[] = [];
  const add = (x: number, y: number, ww: number, hh: number) => { if (!taken(x, y, ww, hh)) options.push({ x, y, w: ww, h: hh }); };
  const { width: W, height: H } = layout;
  if (layout.shape && (place === "corner" || place === "wall" || place === "far")) {
    // A round or oval room's wall is its curve (2026-11-06, the user: "curved shelving matching the room radius around the edge"): a piece for the wall
    // or a corner stands on the ring of squares just inside the curve, its long side along the curve (across the line to the middle), a counter for the
    // far wall on the half of the ring away from the way in; the 3D map turns it to face the middle (interiors/packs.ts facing)
    const cx = W / 2;
    const cy = H / 2;
    const edge = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || !standsAt(layout, x, y);
    const onRim = (x: number, y: number, ww: number, hh: number) => {
      for (let j = y; j < y + hh; j++) for (let i = x; i < x + ww; i++) if (edge(i - 1, j) || edge(i + 1, j) || edge(i, j - 1) || edge(i, j + 1)) return true;
      return false;
    };
    const far = (x: number, y: number, ww: number, hh: number) => {
      if (place !== "far" || !awayFrom) return true;
      const [px, py] = [x + ww / 2 - cx, y + hh / 2 - cy];
      return awayFrom === "n" ? py > 0.5 : awayFrom === "s" ? py < -0.5 : awayFrom === "w" ? px > 0.5 : px < -0.5;
    };
    const long = Math.max(w, h);
    const short = Math.min(w, h);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      // (along the curve: lying east-west where the middle is north or south of it, north-south where it is east or west)
      const [px, py] = [x + 0.5 - cx, y + 0.5 - cy];
      const [ww, hh] = Math.abs(py) * W >= Math.abs(px) * H ? [long, short] : [short, long];
      if (x + ww <= W && y + hh <= H && onRim(x, y, ww, hh) && far(x, y, ww, hh)) add(x, y, ww, hh);
    }
    if (!options.length && place !== "far") for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (onRim(x, y, w, h)) add(x, y, w, h);
  } else if (place === "grid") {
    // (the next free place of the colonnade, in its order: a regular row, not a roll of the dice)
    for (const p of colonnade(W, H)) add(p.x, p.y, w, h);
    if (options.length) r.pick(options);
    return options[0];
  } else if (place === "corner") {
    for (const [x, y] of [[0, 0], [W - w, 0], [0, H - h], [W - w, H - h]]) add(x, y, w, h);
  } else if (place === "wall" || place === "far") {
    const sides: Side[] = place === "far" && awayFrom ? [OPPOSITE[awayFrom]] : ["n", "s", "e", "w"];
    for (const side of sides) {
      // Long side along the wall
      const [ww, hh] = side === "n" || side === "s" ? [Math.max(w, h), Math.min(w, h)] : [Math.min(w, h), Math.max(w, h)];
      // The far wall keeps a row behind the counter for whoever works there
      const inset = place === "far" ? 1 : 0;
      if (side === "n" || side === "s") for (let x = 0; x + ww <= W; x++) add(x, side === "n" ? inset : H - hh - inset, ww, hh);
      else for (let y = 0; y + hh <= H; y++) add(side === "w" ? inset : W - ww - inset, y, ww, hh);
    }
  } else {
    // Center and rows keep a square clear of the walls; rows fall on every other line
    for (let y = 1; y + h <= H - 1; y++) for (let x = 1; x + w <= W - 1; x++) if (place !== "rows" || (x % (w + 1) === 1 && y % (h + 1) === 1)) add(x, y, w, h);
  }
  return options.length ? r.pick(options) : undefined;
}

// Fixed dressing for a room: furniture by what the room is for, kept only where it leaves the doors reachable
export function furnishRoom(room: Area, r: Random, buildingType: string) {
  const layout = room.layout!;
  const plan = planFor(room, buildingType);
  const own = createRandom(Number(room.id.replace(/D/g, "") || 1) * 7919 + 131);
  const wayIn = layout.assets.find((a) => a.kind === "exit" || a.kind === "door")?.side;
  let n = layout.assets.length;
  for (const [name, place, size, count, flags = ""] of plan.items) {
    const [w, h] = size.split("x").map(Number);
    // (the pieces added in 2026-11-09 are flagged "n": they draw from a generator of their own, so that the dice the rest of the world is made with fall as they did; and a colonnade
    // has the same on both sides, so its pillars come in pairs, the rest of what was drawn only spending its dice)
    const fresh = flags.includes("n");
    const dice = fresh ? own : r;
    const drawn = range(count, dice);
    const paired = place === "grid" ? (drawn ? Math.max(2, drawn - (drawn % 2)) : 0) : drawn;
    for (let i = 0, wanted = drawn; i < wanted; i++) {
      // (an arena's pit is in the very middle of its floor)
      const middle = name === "Fighting pit" ? { x: Math.floor((layout.width - w) / 2), y: Math.floor((layout.height - h) / 2), w, h } : undefined;
      const spot = middle && !layout.assets.some((a) => a.x < middle.x + w && middle.x < a.x + a.w && a.y < middle.y + h && middle.y < a.y + a.h) ? middle : findSpot(layout, dice, place, w, h, wayIn)
        // (a band's stage that finds no 3x2 corner takes a smaller one: audit T-045, the same fallback as `livenWorld`)
        ?? (name === "Bandstand" ? findSpot(layout, r, "corner", 2, 2, wayIn) ?? findSpot(layout, r, "wall", 2, 1, wayIn) : undefined);
      if (!spot) break;
      if (i >= paired) continue;
      const asset: RoomAsset = { id: `${room.id}-${++n}`, kind: "furniture", name, ...spot, ...(flags.includes("b") ? { blocks: true } : {}), ...(flags.includes("c") ? { cover: true } : {}) };
      layout.assets.push(asset);
      if (asset.blocks && floorFaults(layout)) layout.assets.pop();
      else room.tags = room.tags.filter((t) => t !== `use:${name}`).concat(flags.includes("s") || flags.includes("t") ? [`use:${name}`] : []);
    }
  }
}

// Mends a floor made before furniture was kept clear of corner-to-corner gaps: each piece that
// cuts the floor up is moved to the nearest place where it does not, or taken out if there is none
export function repairFloor(room: Area, r: Random) {
  const layout = room.layout!;
  const loose = (a: RoomAsset) => a.kind === "npc" || a.kind === "loot" || a.kind === "ship";
  layout.assets = layout.assets.filter((a) => !loose(a));
  const without = (piece: RoomAsset) => ({ ...layout, assets: layout.assets.filter((a) => a !== piece) });
  const fits = (x: number, y: number, w: number, h: number) =>
    x >= 0 && y >= 0 && x + w <= layout.width && y + h <= layout.height && !layout.assets.some((a) => a.x < x + w && x < a.x + a.w && a.y < y + h && y < a.y + a.h);
  for (let guard = 0; guard < 24 && floorFaults(layout); guard++) {
    const base = floorFaults(layout);
    let worst: RoomAsset | undefined;
    let least = base;
    for (const piece of layout.assets.filter((a) => a.kind === "furniture" && a.blocks)) {
      const faults = floorFaults(without(piece));
      if (faults < least) {
        worst = piece;
        least = faults;
      }
    }
    if (!worst) break;
    layout.assets = layout.assets.filter((a) => a !== worst);
    // The nearest place for it, either way round, that leaves the floor whole
    const spots: { x: number; y: number; w: number; h: number; d: number }[] = [];
    for (const [w, h] of worst.w === worst.h ? [[worst.w, worst.h]] : [[worst.w, worst.h], [worst.h, worst.w]]) {
      for (let y = 0; y + h <= layout.height; y++) for (let x = 0; x + w <= layout.width; x++) if (fits(x, y, w, h)) spots.push({ x, y, w, h, d: Math.abs(x - worst.x) + Math.abs(y - worst.y) });
    }
    for (const spot of spots.sort((a, b) => a.d - b.d)) {
      layout.assets.push({ ...worst, x: spot.x, y: spot.y, w: spot.w, h: spot.h });
      if (!floorFaults(layout)) break;
      layout.assets.pop();
    }
  }
  placeContents(room, r);
}

// Gives everyone and everything in a room a square: staff at their counters and consoles, patrons
// at tables, sentries by the doors, a leader at the far end, beasts in the open; caches against
// the walls furthest from the way in; ships in the middle of the floor. Called again whenever
// the room's contents change.
export function placeContents(room: Area, r: Random = createRandom(room.id.length * 7919 + room.occupants.length)) {
  const layout = room.layout;
  if (!layout) return;
  layout.assets = layout.assets.filter((a) => a.kind !== "npc" && a.kind !== "loot" && a.kind !== "ship");
  const { width: W, height: H } = layout;
  let n = layout.assets.length;
  const used = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || !standsAt(layout, x, y) || layout.assets.some((a) => (a.blocks || a.kind === "npc" || a.kind === "loot" || a.kind === "ship") && a.x <= x && x < a.x + a.w && a.y <= y && y < a.y + a.h);
  const ways = layout.assets.filter((a) => a.kind === "door" || a.kind === "exit");
  // (every kind of way keeps its square: a secret way or a flight of stairs has nothing put on it)
  const anyWay = layout.assets.filter((a) => a.kind === "door" || a.kind === "exit" || a.kind === "secret" || a.kind === "stairs");
  const onWay = (x: number, y: number) => anyWay.some((d) => d.x <= x && x < d.x + d.w && d.y <= y && y < d.y + d.h);
  const wayIn = ways[0];
  const beside = (targets: RoomAsset[]) => {
    const spots: { x: number; y: number }[] = [];
    for (const t of targets) for (let y = t.y - 1; y <= t.y + t.h; y++) for (let x = t.x - 1; x <= t.x + t.w; x++) if (!used(x, y) && !onWay(x, y)) spots.push({ x, y });
    return spots;
  };
  const anywhere = () => {
    const spots: { x: number; y: number }[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!used(x, y) && !onWay(x, y)) spots.push({ x, y });
    return spots;
  };
  const furthest = (spots: { x: number; y: number }[]) => (wayIn ? [...spots].sort((a, b) => Math.hypot(b.x - wayIn.x, b.y - wayIn.y) - Math.hypot(a.x - wayIn.x, a.y - wayIn.y)).slice(0, 3) : spots);
  const uses = room.tags.filter((t) => t.startsWith("use:")).map((t) => t.slice(4));
  const stations = layout.assets.filter((a) => a.kind === "furniture" && uses.includes(a.name) && a.blocks);
  const seats = layout.assets.filter((a) => a.kind === "furniture" && uses.includes(a.name));
  // Staff stand behind their counters, away from the customers
  const behind = layout.assets.filter(isCounter).flatMap((s) => counterSides(layout, s).behind).filter((s) => !used(s.x, s.y) && !onWay(s.x, s.y));
  // (a stallholder keeps a stall and a bookmaker a kiosk, where a room has both)
  // (and the pit boss the sign-up desk; a counter with no room behind it, against a wall, is served from its side: 2026-11-02, the arena's stallholders
  // stood behind the bookmakers' kiosks)
  const ownCounter = (o: Occupant) => (o.role === "stallholder" ? /stall/i : o.role === "bookmaker" ? /kiosk/i : o.role === "pit boss" ? /sign-up desk/i : undefined);
  // (each of them takes a counter no one of their trade stands at yet)
  const ownCounters = (o: Occupant) => {
    const re = ownCounter(o);
    const all = re ? layout.assets.filter((a) => isCounter(a) && re.test(a.name)) : [];
    const kept = (c: RoomAsset) => layout.assets.some((a) => a.kind === "npc" && a.x >= c.x - 1 && a.x <= c.x + c.w && a.y >= c.y - 1 && a.y <= c.y + c.h && room.occupants.find((x) => x.id === a.ref)?.role === o.role);
    const free = all.filter((c) => !kept(c));
    return free.length ? free : all;
  };
  const behindOf = (o: Occupant) => ownCounters(o).flatMap((c) => counterSides(layout, c).behind).filter((q) => !onWay(q.x, q.y));
  const besideOwn = (o: Occupant) => beside(ownCounters(o));
  const stage = layout.assets.filter((a) => a.name === "Bandstand").flatMap((a) => Array.from({ length: a.w * a.h }, (_, i) => ({ x: a.x + (i % a.w), y: a.y + Math.floor(i / a.w) })));
  const dispenser = layout.assets.filter((a) => /drink dispenser|bar counter/i.test(a.name));
  const exit = ways.find((a) => a.kind === "exit") ?? wayIn;
  // (an arena's crowd stands at the rail of its tier, the two rows nearest the open middle)
  const atRail = () => (layout.well ? anywhere().filter((q) => Math.hypot(q.x + 0.5 - W / 2, q.y + 0.5 - H / 2) < layout.well! + 2) : []);

  // A ship stands mid-floor; a smaller berth if the furniture would leave the floor cut up
  // (a hangar keeps berths free for visitors too: empty ship places, which a ship that puts down takes)
  const berths: { name: string; size: string; ref: string }[] = [
    ...room.ships.map((ship) => ({ name: ship.name, size: ship.size, ref: ship.id })),
    ...visitorBerthSizes(room).map((size, i) => ({ name: "Visitors' berth", size, ref: `${room.id}-berth${i + 1}` })),
  ];
  const feet = berths.map((b) => footprintOf(b.size));
  const spread = feet.reduce((sum, [fw]) => sum + Math.min(W - 4, fw), 0) + 2 * Math.max(0, feet.length - 1);
  let cursor = Math.floor((W - spread) / 2);
  for (const ship of berths) {
    const [fw, fh] = footprintOf(ship.size);
    let w = Math.min(W - 4, fw);
    let h = Math.min(H - 4, fh);
    const left = cursor;
    cursor += w + 2;
    const asset = (x: number, y: number): RoomAsset => ({ id: `${room.id}-${++n}`, kind: "ship", name: ship.name, x, y, w, h, blocks: true, cover: true, ref: ship.ref });
    // Mid-floor (or in its place in a row of berths), or the nearest place to it that covers no way and leaves the floor whole; smaller if need be
    const home = { x: Math.max(1, feet.length > 1 ? left : Math.floor((W - w) / 2)), y: Math.floor((H - h) / 2) };
    let put = false;
    for (let tries = 0; tries < 10 && !put; tries++) {
      const spots: { x: number; y: number }[] = [];
      for (let y = 0; y + h <= H; y++) for (let x = 0; x + w <= W; x++) if (!anyWay.some((d) => d.x < x + w && x < d.x + d.w && d.y < y + h && y < d.y + d.h)) spots.push({ x, y });
      spots.sort((p, q) => Math.hypot(p.x - home.x, p.y - home.y) - Math.hypot(q.x - home.x, q.y - home.y));
      for (const spot of spots.slice(0, 40)) {
        layout.assets.push(asset(spot.x, spot.y));
        if (!floorFaults(layout)) { put = true; break; }
        layout.assets.pop();
      }
      if (put || (w <= 2 && h <= 2)) break;
      if (tries % 2) w = Math.max(2, w - 1);
      else h = Math.max(2, h - 1);
    }
    if (!put) layout.assets.push(asset(home.x, home.y));
  }
  // Caches go against a wall far from the way in, where the floor stays in one piece
  for (const cache of room.loot) {
    const walls = anywhere().filter((s) => s.x === 0 || s.y === 0 || s.x === W - 1 || s.y === H - 1);
    const candidates = [...furthest(walls.length ? walls : anywhere()), ...walls, ...anywhere()];
    const asset = (spot: { x: number; y: number }): RoomAsset => ({ id: `${room.id}-${++n}`, kind: "loot", name: cache.name, x: spot.x, y: spot.y, w: 1, h: 1, blocks: true, cover: true, ref: cache.id });
    const sound = candidates.find((spot) => {
      layout.assets.push(asset(spot));
      const faults = floorFaults(layout);
      layout.assets.pop();
      return !faults;
    });
    layout.assets.push(asset(sound ?? r.pick(furthest(walls.length ? walls : anywhere())) ?? { x: 0, y: 0 }));
  }
  let posted = false;
  for (const occupant of room.occupants) {
    for (let i = 0; i < Math.min(occupant.count, 6); i++) {
      const guard = occupant.role === "guard";
      // The first sentry keeps the post by the way out; the rest by any door
      const post = guard && !posted && exit ? beside([exit]) : [];
      if (post.length) posted = true;
      const free = (spots: { x: number; y: number }[]) => spots.filter((s) => !used(s.x, s.y));
      const preferred =
        layout.well && (isLocal(occupant) || NOTABLES.includes(occupant.role)) ? atRail()
        : occupant.role === "leader" ? furthest(anywhere())
        : guard ? (post.length ? post : beside(ways))
        : occupant.role === "wildlife" || occupant.role === "horror" ? anywhere().filter((s) => s.x > 0 && s.y > 0 && s.x < W - 1 && s.y < H - 1)
        : occupant.role === "musician" ? (free(stage).length ? free(stage) : beside(seats))
        : occupant.role === "service droid" ? beside(dispenser)
        : isLocal(occupant) || NOTABLES.includes(occupant.role) ? beside(seats)
        : occupant.count === 1 ? (free(behindOf(occupant)).length ? free(behindOf(occupant)) : free(besideOwn(occupant)).length ? free(besideOwn(occupant)) : free(behind).length ? free(behind) : beside(stations))
        : beside(seats);
      // Those held in a cell are inside it (see cellOf)
      const cell = cellOf(room, occupant);
      const inside = cell ? Array.from({ length: cell.w * cell.h }, (_, k) => ({ x: cell.x + (k % cell.w), y: cell.y + Math.floor(k / cell.w) })).filter((q) => !layout.assets.some((a) => a.kind === "npc" && a.x === q.x && a.y === q.y)) : [];
      const spots = inside.length ? inside : preferred.length ? preferred : anywhere();
      if (!spots.length) break;
      const spot = inside.length ? inside[0] : r.pick(spots);
      layout.assets.push({ id: `${room.id}-${++n}`, kind: "npc", name: occupant.count > 1 ? `${occupant.name} ${i + 1}` : occupant.name, x: spot.x, y: spot.y, w: 1, h: 1, ref: occupant.id });
    }
  }
}

// What staff stand at to serve (the furnishings flagged "s" in ROOM_PLANS, known by name so that
// plans made before the flag was kept still work)
export const isCounter = (a: Pick<RoomAsset, "kind" | "name">) => a.kind === "furniture" && /counter|stall|desk|console|terminal|workbench|tool cart|instrument cart|holo-table|betting kiosk|podium/i.test(a.name);

// The squares round a counter (or a desk, a stall, a console), split by the side they are on:
// `behind` is the side away from the room's way in, where whoever serves stands; `front` is
// everything else, where customers come up to it. Squares outside the room are left out.
export function counterSides(layout: RoomLayout, station: RoomAsset): { behind: { x: number; y: number }[]; front: { x: number; y: number }[] } {
  const way = layout.assets.find((a) => a.kind === "exit") ?? layout.assets.find((a) => a.kind === "door");
  const wide = station.w >= station.h;
  const middle = wide ? station.y + (station.h - 1) / 2 : station.x + (station.w - 1) / 2;
  const towards = way ? Math.sign((wide ? way.y : way.x) - middle) : 1;
  const behind: { x: number; y: number }[] = [];
  const front: { x: number; y: number }[] = [];
  for (let y = station.y - 1; y <= station.y + station.h; y++) {
    for (let x = station.x - 1; x <= station.x + station.w; x++) {
      if (x < 0 || y < 0 || x >= layout.width || y >= layout.height) continue;
      if (x >= station.x && x < station.x + station.w && y >= station.y && y < station.y + station.h) continue;
      const across = wide ? (y < station.y ? -1 : y >= station.y + station.h ? 1 : 0) : x < station.x ? -1 : x >= station.x + station.w ? 1 : 0;
      (across && towards && across === -towards ? behind : front).push({ x, y });
    }
  }
  return { behind, front };
}

// What a fight leaves of the hostile creatures in an area, however it ended (won, left, or the
// character knocked out): the fallen are gone and leave their gear, and those still standing keep
// the hit points they have, so that leaving or losing never gives the enemy its strength back.
// `standing` says how each enemy of the fight (id `<occupant id>-<index>`) ended up.
// `weaponOf` (optional) gives the weapon facts of a loadout name: the fallen then leave spare ammunition for their ranged weapons too.
export function afterFight(area: Pick<Area, "occupants">, standing: { id: string | number; hp: number }[], weaponOf?: (name: string) => { name: string; properties?: string[] | null } | undefined) {
  const gear: { name: string; quantity: number; source: "equipment" }[] = [];
  // Beasts and horrors that fell leave a carcass to be skinned (house rule, see "Gathering and materials")
  const remains: { name: string; cr?: string; count: number }[] = [];
  // For each occupant that is still here, how many of them are
  const kept = new Map<string, number>();
  let slain = 0;
  let xp = 0;
  let people = false;
  // Droids that fell are powered down, not destroyed: they stay where they fell, to be mended
  const disabled: Occupant[] = [];
  const occupants = area.occupants.flatMap((o) => {
    if (o.disposition !== "hostile" || !o.hitPoints) return [o];
    const now = Array.from({ length: o.count }, (_, i) => standing.find((s) => s.id === `${o.id}-${i}`)?.hp ?? o.wounds?.[i] ?? o.hitPoints!);
    const alive = now.filter((hp) => hp > 0);
    const down = o.count - alive.length;
    const droid = isDroid(o) && o.creature === "droid";
    if (down) {
      slain += down;
      xp += (o.xp ?? 0) * down;
      if (!["wildlife", "horror"].includes(o.role)) people = true;
      gear.push(...o.loadout.map((name) => ({ name, quantity: down, source: "equipment" as const })));
      if (weaponOf && !droid) {
        const weapons = o.loadout.map(weaponOf).filter((w): w is NonNullable<typeof w> => !!w);
        for (let i = 0; i < down; i++) for (const a of ammoDrops(weapons, unitOf, `${o.id}-${i}`)) gear.push({ ...a, source: "equipment" as const });
      }
      if (!droid &&!["humanoid"].includes((o.creature ?? "").toLowerCase()) && ["wildlife", "horror"].includes(o.role)) remains.push({ name: o.name, cr: o.cr, count: down });
      if (droid) disabled.push({ ...o, id: alive.length ? `${o.id}-down` : o.id, count: down, disposition: "neutral", role: "disabled droid", disabled: true, wounds: Array(down).fill(0), loadout: [], routine: undefined, ship: undefined });
    }
    if (!(droid && !alive.length)) kept.set(o.id, alive.length);
    if (!alive.length) return [];
    if (!down && !alive.some((hp, i) => hp !== (o.wounds?.[i] ?? o.hitPoints))) return [o];
    return [{ ...o, count: alive.length, wounds: alive.some((hp) => hp < o.hitPoints!) ? alive : undefined }];
  });
  for (const wreck of disabled) {
    const there = occupants.find((o) => o.id === wreck.id && o.disabled);
    if (there) there.count += wreck.count, there.wounds = [...(there.wounds ?? []), ...(wreck.wounds ?? [])];
    else occupants.push(wreck);
  }
  return { occupants, gear, remains, kept, slain, xp, people, changed: occupants.length !== area.occupants.length || occupants.some((o, i) => o !== area.occupants[i]) };
}
export const formOf = (a: Pick<Area, "tags">): Form | undefined => a.tags.find((t) => t.startsWith("form:"))?.slice(5) as Form | undefined;

// ---------------------------------------------------------------------------------------------
// Ships in the round (house rule: the books give ships no deck plans, only the sizes of their
// stat blocks). A ship's size sets how many squares it covers on a hangar floor and a hangar is
// built to hold the largest ship that berths in it with a margin round it. Since 2026-11-09 the
// ships are drawn at their real size (the starship kit, tools/blender/build-ships.py, the lengths
// within the book's size bands: Tiny up to 25 ft., Small 25 to 50, Medium 50 to 250, Large 250 to
// 2,500), so a berth is the plan of the kit's largest ship of its size at the map's scale (a
// Medium berth fits a 38 m freighter) and a hangar stands as many storeys high as its tallest
// ship needs. Huge and Gargantuan ships never put down (the user): they stay in orbit, and the helm
// offers them no landing. Inside, the party's ship has one deck, drawn on the 3D map: the bow to the east
// with the pilot's seat, navigation, and gunnery, bunks and a table amidships, cargo and the
// reactor aft, and the boarding ramp at the stern. The party boards by tapping the ship, flies
// by tapping the pilot's seat (the helm lists every take-off, landing and jump from where the
// ship stands) and walks down the ramp to leave. The deck is a room of a building of type
// "starship" that stands wherever its ship does.
// ---------------------------------------------------------------------------------------------

// (squares at the map's scale of 0.711 to the metre, the people's: the kit's longest and broadest of each size, rounded up; tests/ships/kit.test.ts
// checks every kit ship fits. Huge and Gargantuan keep a berth only for the code that asks; none puts down.)
export const SHIP_FOOTPRINT: Record<string, [number, number]> = { Tiny: [5, 4], Small: [11, 9], Medium: [28, 20], Large: [78, 32], Huge: [78, 32], Gargantuan: [78, 32] };
export const footprintOf = (size: string): [number, number] => SHIP_FOOTPRINT[size] ?? SHIP_FOOTPRINT.Small;
// How many storeys (3.4 squares each) a hangar stands for a ship of a size to clear its roof (the kit's tallest of the size)
export const SHIP_STOREYS: Record<string, number> = { Tiny: 1, Small: 2, Medium: 3, Large: 7, Huge: 7, Gargantuan: 7 };

// Berths a hangar keeps free for ships that put down in it (code berths:<n>[:<size>]): the size of each, Medium unless the tag gives one
export function visitorBerthSizes(room: Partial<Pick<Area, "tags">>): string[] {
  const [n, size] = room.tags?.find((t) => t.startsWith("code:berths:"))?.slice(12).split(":") ?? [];
  return Array.from({ length: Number(n) || 0 }, () => (size && size in SHIP_STOREYS ? size : "Medium"));
}

// ---------------------------------------------------------------------------------------------
// Travel
// ---------------------------------------------------------------------------------------------

export interface Exit {
  to: string;
  via: "path" | "enter" | "leave";
  label: string;
  travel: string;
  pathId?: string;
  locked?: number;
  hidden?: boolean;
  needsShip?: boolean;
  // A secret way in or out: whoever uses it arrives unnoticed
  secret?: boolean;
  // Fuel units a ship burns on the way (see tripFuel)
  fuel?: number;
  // A hyperspace jump: the ship needs a hyperdrive
  jump?: boolean;
  // A way that has to be climbed (out of a pit): the DC of the check
  climb?: number;
  // A way up or down the outside of a building, by the gear that does it (see outsideClimbs)
  scale?: ClimbWay;
  // A sensor on the way (see Path)
  alarmed?: boolean;
}

export const hashOf = (text: string) => Array.from(text).reduce((n, ch) => (Math.imul(n, 31) + ch.charCodeAt(0)) | 0, 7) >>> 0;

// A number in [0, 1) from a key: the same key always gives the same number
export function unitOf(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
