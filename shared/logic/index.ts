/**
 * Shared logic library for SW5E: pure functions usable on both client and server.
 *
 * World generation. A campaign world is a tree of areas, outermost to innermost:
 *   galaxy > region > system > planet > settlement > building > room
 * Areas of one kind are joined by paths (hyperlanes, sublight lanes, routes, streets, doors), and
 * every container has at least one gateway child: the way in and out. So any two places are
 * joined by a route that reads like travel: out through the door, down the street to the
 * starport, up to orbit, along the hyperlane, and back down on the other side.
 *
 * Every area is a place to stand: a room, the street in front of a building, the outskirts of a
 * settlement, a planet's orbit, a system's jump point. Regions and the galaxy only group systems.
 *
 * generateWorld, expandArea and populateArea need the rules data (stat blocks, equipment,
 * enhanced items, starship equipment, travel times) and run where it is loaded: on the server.
 * The edit and travel functions need only the world itself and run anywhere.
 */
export { caveMask, caveStyleOf, describeMask, MIN_WIDTH, MAX_WIDTH } from "./caves";
import { crValue } from "./statBlocks";
import { gearText, ammoItemFamily, ammoRider, calibratorOf, accessoryOf, containerOf, suitOf, airOf, foodOf, lightOf, generatorOf, type AmmoFamily, type AmmoRider, type AccessoryFacts, type SuitFacts, type EnvHazard } from "./gear";
export * from "./gear";
export * from "./comms";
export * from "./bases";
import { enhancedShipPart, type ShipAbilityName } from "./shipyard";
export * from "./shipyard";
export * from "./starshipInterior";
export * from "./racing";
export * from "./shipFight";
export * from "./weaponMasters";
import { enhancedValue } from "./downtime";
export * from "./downtime";
import { MOD_BASE_SLOTS, PROSTHESES, augmentSlots } from "./enhancedItems";
export * from "./enhancedItems";
export * from "./shopsAndMaterials";
export * from "./skies";
export * from "./partyGear";
export * from "./trafficAndFlight";
import { ECO_HIT, ECOLOGY, PACK_SCALE, ecologySpots, terrainFor, terrainHeight, type EcoSpot, type Terrain } from "./terrain";
export { ECO_HIT, PACK_SCALE, TERRAIN_STYLES, terrainStyleOf, makeTerrain, terrainFor, type TerrainStore, keepTerrainIn, TERRAIN_BUILD, terrainHeight, terrainSlope, terrainGradient, terrainFlow, terrainSplat, terrainColorAt, terrainSurface, type TerrainSurface, kitSpots, type KitSpot, type KitKind, ECOLOGY, ecologySpots, type EcoEntry, type EcoSpot, terrainNoise, levelDisc, levelBox, levelRoad, districtGround, districtRelief, districtHill, districtLand, SQUARE_M, WAY_GRADE, type DistrictGround, type DistrictGroundSpec, type DistrictRect, scatterOn, carveBasins, terrainWater, type TerrainWater, streamPower, erodeDroplets, thermalSettle, polishFlats, type Terrain, type TerrainSpec, type TerrainStyle, type TerrainPalette, type GroundOver, type LevelDisc, type LevelRoad, type ScatterRule } from "./terrain";
import type { Sw5eMonster } from "../data";
import gearData from "../data/sw5e/gear.json";
import { type Area, type World, lootRarities, childrenOf, type RoomAsset } from "./worldModel";
import { formOf } from "./roomLayout";
import { tagId, type DistrictArena } from "./districts";
export { SEARCH_BONUS, searchedAt, type HidingPlace, hidingPlaces, hidingRoom, type SearchResult, lawSearch, STOP, type StopFactors, type StopState, stopBegin, stopTick, stopSearchTotal, stopTrickWorks, stopBribeCost, stopBribeWorks } from "./lawSearch";
export { isHeld, submergedAt, breathesWater, QUEST_GEAR_WARNING, worldQuests, advanceQuests, validateWorld, kindLabel, auditBuildings, walkBuilding, addArea, removeArea, connectAreas, disconnectAreas, setGateway, setStart } from "./quests";
export { type PassageOffer, SMUGGLER_SHARE, BOARDING_MINUTES, passageCheckDC, stowawayFine, passageOffers, shipLands, hangarStoreys, visitorBerths, deckIdOf, shipBuildingIdOf, STATION, shipDeck, type Seat, seatsOf, type CrewMember, crewOf, INTERIOR_VERSION, boardShip, seatsOfShip, aboardShipId, moveShipInterior, rampLeadsTo, helmExits, type HeistHow, type HeistEnd, HEIST_COUNTDOWN, HEIST_MINUTES, heistDC, bribeCost, heistLifted, startHeist, heistStep, takeShip, hangarOpen, sellsFuelAt, repairPrice, outfitterStock, partsPlaceAt, fitting, fitShipPart, shipForTrip, LIMP_FACTOR, isLowFuel, fuelAfter, TANKER, tankerCall, passageFare, type EditResult, copyOf, updateArea } from "./shipLife";
export { type QuestTarget, type Quest, MASTER_RENOWN, ENCOUNTER_GAP, ENCOUNTER_CHANCE, AMBUSH_CHANCE, type Learner, forceAlignOf, leaningOf, pathToTeach, type EncounterOption, tollOf, optionsOf, type Teaching, teachingFor, type EncounterResult, encounterResult, deliveredResult, gangPurse, rollEncounter, nemesisAmbush, ambushIn, ambushEncounter, makeGang, alleysOf, alleyAt, gangStarts, gangSpots } from "./encounters";
export { slavePrice, slaveMarket, type Standing, type Ledger, emptyLedger, ledgerFor, type Customer, factionAt, attitudeOf, ATTITUDES, attitudeName, marketAt, type TradeLine, stockOf, priceOf, offerFor, haggleDC, addRenown, emptyStanding, openingHours, isOpen, openAt, afterHoursLock, hoursOfBuilding, packedness, type RoleScript, SCRIPTS, scriptsFor } from "./trade";
export { alertFor, arrivalAlert, setAlert, clearAlarms, CRIME_NAMES, responseFor, REPORT_LAG, RUN_STEP, WALK_STEP, REPORT_STAY, VIA_WORDS, lawBase, townPath, nearestPatrol, reportCrime, witnessOnTheWay, interceptWitness, WATCH_COOLDOWN, HEAT_POINTS, HEAT_DAY, SEARCH_STEP, REPORT_MINUTES, heatLevel, heatAt, addHeat, blockadeAt, blockedExit, calmedAt, inSight, leaveSight, hasCommlink, noteArrival, interceptCall, squadSightDC, searchNeighbours, type SearchStep, advanceSearch, shelterOwner, grantShelter, retireSquad, shelterExits, pursuitAt, lieLowDC, lieLow, lawmenAt, lawWatchDC, turnLawmen, pullPatrols, maxSquads, engageOfficers } from "./law";
export { settlementOf, type Mover, TRANSIT, whereAt, errandAt, shipAt, presenceIndex, withPresence, BAY_MOVE, BAY_DOOR, type BerthTimes, voyageTimes, type VisitingShip, visitorAt, bayStage, type BayBerth, bayBerth, bayDoor } from "./traffic";
export { generateWorld, expandArea, populateArea } from "./worldGen";
export { LIFE, livenWorld, markSeams, safeHarbour, arenaTiers, isArenaBowl, skirmishGround, floorPlan, ALERT_LEVELS, ALERT, type Approach, watchersOf, watchersAt, SIGHT_SQUARES, exposedRooms, watchDC, isCivilian, LAW_ROLES, isLawman, routeMinutes, NIGHT_OWLS, findPath, PIT_CLIMB_DC } from "./worldLife";
export { tripFuel, DAY, START_TIME, hourOf, dayOf, clockText, daylight, partOfDay, tripMinutes, type Wares, WARES, ROLE_WARES, waresOf, contrabandFrom, isContraband, exitsOf, type PartyShip, berthOf, hasPort, type ShipService, type Hangar, hangarsOf } from "./travel";
export { tagId, holdsShips, SPIRAL, spiralSpot, galleryStairs, ARENA, arenaSize, type Canopy, CANOPY_ALOFT, canopyOf, planBuilding, hangarRange, MERCHANT_WARES, OPENING, LOCKED_AT_NIGHT, type District, DISTRICT_MAX, districtsOf, districtAt, CITY_STREET, CITY_NEAR, onGround, cityLayout, type CityShell, cityShells, UPPER_DOOR, districtFrame, type WayIn, districtWaysIn, type SeamMark, seamMarks, districtGroundSpec, districtGroundOf, CANOPY_DECK, ROPE_BRIDGE, SKYBRIDGE, openAir, streetGround, PATIO_SENSOR_DC, planDistrict, repairAccess, planDistricts, type DistrictArena, districtArena, type Bulk, bulkOf, breakOf, type ShoveGround, type ShoveResult, shoveAsset, moveRoomAssets, districtFront } from "./districts";
export { type UseKind, useKindOf, camerasIn, standsAt, floorFaults, stairsApproach, stairsGoals, arrivalSquares, climbAt, floorLevelAt, floorsOf, canStep, LANDING, type Lane, type StairBlock, stairBlock, PANE_LATCH_DC, PANE_BREAK_DC, PANE_SENSOR_DC, PANE_SENSOR_SEEN, climbable, paneFor, fitPane, paneName, setPane, STOREY_FEET, GRAPPLE_DC, LEAP_DC, type ClimbGear, type ClimbWay, climbWay, climbGearOf, climbLabel, outsideClimbs, type VerticalMove, verticalMove, type Pull, gravityOf, SIZE_HEIGHT_FEET, jumpReach, FALL_FEET_PER_ROUND, type FallGear, type FallPlan, fallPlan, fallOutcome, wallSquare, colonnade, findSpot, furnishRoom, placeContents, isCounter, counterSides, afterFight, formOf, SHIP_FOOTPRINT, footprintOf, SHIP_STOREYS, visitorBerthSizes, type Exit, hashOf, unitOf } from "./roomLayout";
export { type ShipAbility, SHIPS, SHIP_SIZE_ORDER, sizeIndex, mod, bookRole, shipRoleNames, roleShip, type ShipWeapon, type ShipSheet, shipSheet } from "./starships";
export { crValue, statProfile, slimProfile, statBlockOccupant, fromStatBlock, isType, speciesFor, withStats } from "./statBlocks";
export { GROUND_HANGARS, BLOCK_LENGTH, AREA_KINDS, type AreaKind, type PathKind, PATH_KIND, type Occupant, type Ship, type LootCache, type Area, type Path, type World, type WorldOptions, type SettingSeed, type WorldCatalog, createRandom, type Random, SITES, isSatellite, BUILDINGS, isLocal, type Era, LAW_NAMES, lawText, ERAS, DEFAULT_ERA, eraOf, eraById, lawAt, LOOT, encounterBudget, lootRarities, type Gender, GIVEN_NAMES, type Kin, type Family, KIN_TIE, type Context, nextId, personFor, personIn, childrenOf, trailOf, ancestor, type StatSave, type StatAttack, type StatSpecial, type StatTrait, type StatReaction, type StatProfile, type StatCasting, castingOf, type Side, type AssetKind, type RoomAsset, type RoomLayout, type PaneSize, type Pane, type Form, CRIMES, type Crime, type Pursuit, type Squad, type ReportVia, type HeistStage, type Heist, type Stop, type Routine, type Visit, type Errand, type Voyage, type DistrictTheme, type EncounterKind, type EncounterPhase, type Rect, type Encounter, type DistrictPlan, type SiteGrounds } from "./worldModel";

// The trap squares of a room that have not been found, and those that have
export const trapsIn = (room: Pick<Area, "layout">, found: boolean) =>
  (room.layout?.assets ?? []).filter((a) => a.kind === "furniture" && a.name === (found ? "Pit trap" : "Loose flagstone") && a.ref);

// A room with a gallery over part of it, or the gallery itself, as a place to fight: the room's
// own grid with the gallery as a raised floor of half a level, and the stairs as the way up
export function levelsArena(world: World, roomId: string): { host: Area; gallery: Area; platforms: DistrictArena["platforms"]; links: DistrictArena["links"]; assets: RoomAsset[] } | undefined {
  const room = world.areas[roomId];
  if (!room?.layout) return undefined;
  const host = formOf(room) === "gallery" ? world.areas[tagId(room, "host") ?? ""] : room;
  if (!host?.layout) return undefined;
  const gallery = formOf(room) === "gallery" ? room : childrenOf(world, host.parentId ?? "").find((g) => formOf(g) === "gallery" && tagId(g, "host") === host.id);
  if (!gallery?.layout) return undefined;
  const [h, g] = [host.layout, gallery.layout];
  const z = (g.level ?? 0) - (h.level ?? 0);
  const stairs = h.assets.find((a) => a.kind === "stairs" && a.to === gallery.id);
  return {
    host,
    gallery,
    platforms: [{ z, x: g.x - h.x, y: g.y - h.y, width: g.width, height: g.height }],
    links: stairs ? [{ from: { x: stairs.x, y: stairs.y, z: 0 }, to: { x: stairs.x, y: stairs.y - 1, z } }] : [],
    assets: g.assets.filter((a) => a.kind === "furniture" && !a.side).map((a) => ({ ...a, id: `${gallery.id}-${a.id}`, x: g.x - h.x + a.x, y: g.y - h.y + a.y, z })),
  };
}

// ---------------------------------------------------------------------------------------------
// Pit arena (HOUSE RULES; the book's Pit Fighting roll is not used here). A gladiatorial run: each bout
// is a fight of the combat engine against a creature from the rules' stat blocks, and each win makes the
// next opponent harder. A win pays a prize that grows with the bouts won, and an enhanced item of a rarity
// the bout's level can find. Losing a bout ends the run and the party is carried out at 1 hit point.
// ---------------------------------------------------------------------------------------------

export const PIT = { prize: 200, growth: 1.7, pool: 6, maxCR: 20 };
// The prize for winning bout n (1-based): 200 cr, then 1.7 times the last, in tens of credits
export const pitPrize = (bout: number) => Math.round((PIT.prize * PIT.growth ** (bout - 1)) / 10) * 10;
// The opponent of bout n: a creature whose challenge rating is near the bout's (one more for each win),
// drawn from the six nearest (a creature of the rules' stat blocks, not a droid or a swarm)
export const pitTargetCR = (bout: number) => Math.min(PIT.maxCR, bout);
export function pitOpponent(monsters: Sw5eMonster[], bout: number, roll: () => number): Sw5eMonster | null {
  const target = pitTargetCR(bout);
  const pool = monsters
    .filter((m) => m.hitPoints > 0 && !/droid|swarm/i.test((m.types ?? []).join(" ")))
    .sort((a, b) => Math.abs(crValue(a.challengeRating) - target) - Math.abs(crValue(b.challengeRating) - target) || a.name.localeCompare(b.name))
    .slice(0, PIT.pool);
  return pool.length ? pool[Math.floor(roll() * pool.length)] : null;
}
// The level a bout's prize and item are for: a bout is worth two levels more than the one before
export const pitLevel = (bout: number) => Math.min(20, 2 * bout + 1);
// The enhanced item a win gives: of the rarities the bout's level finds (the same ladder as the loot tables)
export function pitItem(enhanced: { name: string; searchableRarity: string }[], bout: number, roll: () => number): string | null {
  const rarities = lootRarities(pitLevel(bout));
  const pool = enhanced.filter((e) => rarities.includes(e.searchableRarity));
  const from = pool.length ? pool : enhanced;
  return from.length ? from[Math.floor(roll() * from.length)].name : null;
}

