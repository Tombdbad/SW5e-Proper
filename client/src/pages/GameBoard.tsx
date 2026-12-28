import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useParams, Link } from "react-router-dom";
import { Canvas } from "@react-three/fiber";
import { EFFECTS, babylonGl, onEffects, setEffects, type Effects } from "@/components/Map/babylon";
import { KeyboardControls, PerformanceMonitor } from "@react-three/drei";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HandsGame, type HandsResult } from "@/components/Map/interiors/ShooterHud";
import { CommsPanel, type CommsContact, type CommsMate } from "@/components/Play/CommsPanel";
import { COMMS_ISSUE, canCall, commsOf, incomingCall, needsComms } from "@shared/logic/comms";
import { NemesisPanel } from "@/components/Play/NemesisPanel";
import { emptyNemeses, settleFight, tickNemeses, type FightFoe } from "@shared/logic/nemesis";
import { Loader2 } from "lucide-react";
import GalaxyMap from "@/components/Map/GalaxyMap";
import { useQuality } from "@/components/Map/siteAssets";
import { partyMotion, stance, useNotice, useView, VIEW_LABEL } from "@/components/Map/interiors/aim";
import { useRun } from "@/components/Map/interiors/stick";
import LocalMap, { FightScene, SpaceScene, viewOf, usePartySpot, partyLive, whereNow, facingNow, useClock, useMinutes, CLOCK_STEP, useTable, lifeLink, noEncounters, useWarmup, useTalkWorld, useCarriedLight, LEVEL_H } from "@/components/Map/LocalMap";
import { useAir, hookStats, type AirGear } from "@/components/Map/interiors/air";
import { AirButtons } from "@/components/Map/interiors/AirButtons";
import { useShoot } from "@/components/Map/interiors/shoot";
import { modeOf, passiveD20, passiveDamage, NOTICE, stepNotice, handsKindOf, handsMargin, handsPlan, handsTotal, type HandsKind, type HandsPlan, type Sneaker, type Watcher, type PlayMode } from "@shared/logic/shooter";
import { SabaccTable, BUY_IN_CHIPS, type TableOpponent } from "@/components/Games/SabaccTable";
import { PazaakGame } from "@/components/Games/PazaakGame";
import { workFrom, type Contract } from "@shared/logic/contracts";
import { DejarikGame } from "@/components/Games/DejarikGame";
import { pitArenasIn, cardFor, pitNews, podOdds } from "@shared/logic/pitbets";
import { usePartyLook } from "@/components/Map/models";
import { FORM_STYLE, nowSeconds } from "@/components/Map/interiors/limbs";
import { Compass, CompassRig } from "@/components/Map/Compass";
import PlayCombat, { ShipCombatPanel } from "@/components/Combat/PlayCombat";
import SoundControls from "@/components/ui/SoundControls";
import { moodOfPlace, musicOverlay, setMusicBase, sting } from "@/lib/music";
import { ambience, ambienceOfPlace, sfx } from "@/components/Map/interiors/fx";
import { useCombat, useShipFight, hostShipFight, rollDamage, onPartySide, isMine, playerFighter, seatAt, showTable, tableState, type Combatant } from "@/lib/stores/useCombat";
import { useMap } from "@/lib/stores/useMap";
import GMReportManager from "@/components/Campaign/GMReportManager";
import { toast } from "sonner";
import { partyRemark, watchFight } from "@/lib/barks";
import { useCoop, saveShared, sharePets, resumeCoop, proposeTravel, arrivedTravel, cancelTravel, coopOthers, sayToMates, coopActive, tableBus, openTable, sendTableState, joinTable, tableCommand, endTable } from "@/lib/coop";
import { roadBus, podBus, subscribePod } from "@/lib/roadBus";
import { CoopButton, CoopDialog, CoopLink, TravelRoomPanel, ShipCall } from "@/components/Play/CoopUI";
import { unitsOf } from "@shared/logic/coop";
import { classColumnTotal, hitDiceLabel, nextHitDie } from "@/lib/sw5e/characterCalculation";
import { gearOf as figureGearOf, carriedWeapons, castingKind, checkManeuvers, equippedNow, featureBuild, withItemEffects, isAttuned } from "@/lib/sw5e/characterCalculation";
import { getSpeciesById } from "@/lib/sw5e/species";
import { getClassById, getClassLevelValue } from "@/lib/sw5e/classes";
import { calculateExperienceForLevel, powerRangeFeet } from "@/lib/sw5e/rules";
import { getStarshipSize } from "@/lib/sw5e/starships";
import { SKILLS } from "@/lib/sw5e/constants";
import CheckDialog, { autoChecks, type CheckOption, type CheckRequest, type CheckRoller } from "@/components/Play/CheckDialog";
import { useDisplay } from "@/components/Map/interiors/display";
import { itemRef } from "@/components/Map/interiors/items";
import { feats } from "@/lib/sw5e/feats";
import { MinigamePage, type Minigame } from "@/components/Map/FlightScene";
import { tokenOf } from "@/components/Map/sprites";
import type { CrewMember as SeatedCrew } from "@/components/Map/models";
import { driveMinutes, crewmate, metText, type Leg, type LegTime } from "@shared/logic/roadtrip";
import { dogfightPayout } from "@shared/logic/dogfightSim";
import { SCENARIOS, scenarioAdvice, scenarioOf, classOf, type ScenarioId } from "@shared/logic/dogfight";
import { CAPS, CHANGE, genderOf, kinLine, levelName, personById, regardLevel, reputation } from "@shared/logic/relations";
import { ancestor, createRandom, personIn } from "@shared/logic";
import { findOccupant } from "@shared/logic/contracts";
import PitArena from "@/components/Map/PitArena";
import monsterData from "@shared/data/sw5e/monsters.json";
import type { Sw5eMonster } from "@shared/data";
import { rollOnTable, useDice } from "@/lib/stores/useDice";
import type { TableDie } from "@/lib/sw5e/dice";
import { exitsOf, trailOf, childrenOf, updateArea, advanceQuests, hasPort, shipForTrip, passageFare, planBuilding, afterFight, safeHarbour, setAlert, watchDC, watchersOf, ALERT, LIFE, reportCrime, pursuitAt, CRIME_NAMES, type Crime, advanceSearch, retireSquad, isCivilian, type Squad, calmedAt, heatAt, heatLevel, settlementOf, camerasIn, type CrewMember, droidPrice, type DroidStat, rollIncident, advanceIncidents, lawmenAt, lawWatchDC, turnLawmen, engageOfficers, pullPatrols, cellDC, shelfStock, advanceDiscoveries, VIA_WORDS, aboardShipId, flightPayout, raceResult, convoyResult, POD, POD_MAKES, podField, podResult, podWorld, type PodMake, pilotMinutes, routeCount, pitOpponent, type FlightMode, bribeCost, type Heist, districtAt, rollEncounter, gangPurse, optionsOf, tollOf, pathToTeach, leaningOf, forceAlignOf, type Encounter, type Learner, watchersAt, exposedRooms, openAir, trapsIn, climbGearOf, outsideClimbs, type FightFacts, SEARCH_BONUS, stopTick, stopSearchTotal, type StopState, START_TIME, hourOf, dayOf, clockText, lawAt, withPresence, withPartyShips, moveRoomAssets, gearUse, toolFor, toolTrained, gambleMode, gambleResult, GAMBLE_ROUNDS, GAMBLE_HOUSE_DC, GAMBLE_STAKE, GAMBLE_COMPLICATION, GAMBLE_COMPLICATIONS, seasonCompanion, COMPANION_LIMIT, BEAST_LIMIT, carryingCapacity, cartCapacity, isCartItem, cartHandler, type Cart, pieceTypeOf, renameBase, baseAt, type Base, crOf, hitDieOfSize, mountModel, kmOf, chaseResult, type RoadAmbush, type GearUse, type ToolFacts, type Boon, type GambleApproach, type Companion, type PartyVehicle, type Vehicle, type Transport, type Ride, waresOf, stockOf, addRenown, emptyStanding, ledgerFor, factionAt, type Standing, type Ledger, type Customer, type TradeLine, DOWNTIME, downtimeActivity, activitySpec, checkModifier, resultRow, outcomeOf, failureOf, complicationChance, complicationTable, complicationEffect, enhancedValue, priceFactor, foundRarity, trainingOptions, ingredientRarity, emptyDowntime, shipSheet, type DowntimeActivityData, type ActivitySpec, type DowntimeOutcome, type DowntimeState, type TrainingOption, type Occupant, ITEM_ABILITIES, type ItemFacts, PROFICIENCY_TIERS, raisedTier, tierAdvantage, tierBonus, SIZE_TIME, DROID_MOTOR_COST, DROID_BASE_SLOTS, type Fitted, REFINE_UNITS, makeRemains, withCacheAsset, familiesForTool, familiesForEnhanced, ALL_FAMILIES, type MaterialFamily, kitAlias, materialsWorth, spendMaterials, droidPartsStock, droidDisplay, modStock, baseNameOf, accessoryOf, armorTraits, stealthMode, FORAGE_DC, HOT_LANDS, liquidOf, type Supplies, isSubmersible, swimPace, hazardsAt, gravityOf, jumpReach, type FallGear, exposure, HAZARD_HOUR, suitOf, airOf, breathRule, type Protections, type EnvHazard, loadOf, containerOf, weightOf, shipModNamed, type ShipPart, type World, type Area, type Exit, type PartyShip, type Quest, noteTravel, advanceTraining, schoolTeaching, subjectName, MASTERY_ATTACK, type TrainingLog, type PowerSchool } from "@shared/logic";
import { DaysPassing, DistrictLoading, PodInviteBanner, afterWarmup, money } from "@/components/Play/DowntimePanels";
import { hashString, type PlayState, type CheckPlan, type CheckResult, d20, modifier, type HudTab, TEST_MENU, type ContractState } from "@/components/Play/playState";
import { useDealings } from "@/components/Play/Dealings";
import { usePickedCard } from "@/components/Play/PickedCard";
import { useHudTabs } from "@/components/Play/HudTabs";
import { useDowntimeWork } from "@/components/Play/DowntimeWork";
import { useTestBoard } from "@/components/Play/TestBoard";
import { useAct } from "@/components/Play/Act";
import { useBreaking } from "@/components/Play/Breaking";
import { useEncounters } from "@/components/Play/Encounters";
import { useFightStart } from "@/components/Play/FightStart";
import { useJourneys } from "@/components/Play/Journeys";
import { useLawAndWatch } from "@/components/Play/LawAndWatch";
import { useRestAndBody } from "@/components/Play/RestAndBody";
import { usePartyThings } from "@/components/Play/PartyThings";
import { useShipHelm } from "@/components/Play/ShipHelm";

// Define control keys for the game
const controls = [
  { name: "forward", keys: ["KeyW", "ArrowUp"] },
  { name: "backward", keys: ["KeyS", "ArrowDown"] },
  { name: "leftward", keys: ["KeyA", "ArrowLeft"] },
  { name: "rightward", keys: ["KeyD", "ArrowRight"] },
  { name: "action", keys: ["KeyE", "Space"] },
  { name: "menu", keys: ["Escape", "Tab"] },
];

export default function GameBoard() {
  const { campaignId } = useParams<{ campaignId: string }>();
  // Co-op (lib/coop.ts): in a game of this campaign each member plays their own character and stands in a place of their own; the campaign is shared
  const coopHere = useCoop((s) => s.status !== "off" && s.campaignId === Number(campaignId));
  const coopCharacter = useCoop((s) => (s.status !== "off" && s.campaignId === Number(campaignId) ? s.members.find((m) => m.id === s.me)?.characterId : undefined));
  const coopPlace = useCoop((s) => (s.status !== "off" && s.campaignId === Number(campaignId) ? s.members.find((m) => m.id === s.me)?.areaId : undefined));
  const coopRoom = useCoop((s) => s.room);
  const coopMembers = useCoop((s) => s.members);
  const coopSays = useCoop((s) => s.says);
  const coopMe = useCoop((s) => s.me);
  const [coopOpen, setCoopOpen] = useState(false);
  // a trip begun by the travel room (it is not sent to the room again), the ship a trip is to take, and the rooms already acted on
  const fromRoom = useRef(false);
  const forceShip = useRef<string | undefined>(undefined);
  const launched = useRef(0);
  const boarding = useRef(0);
  useEffect(() => { resumeCoop(); }, []);
  const [showSidebar, setShowSidebar] = useState(true);
  // Which part of the HUD is open (the HUD is in tabs: what is here, the party, a trader's wares, quests, the pack, downtime, the GM, and on a test copy a test menu)
  const [hudTab, setHudTab] = useState<HudTab>("here");
  // (whether what is picked out on the map is somebody who deals with the party: set where the HUD is drawn, read when the pick changes)
  const dealerRef = useRef(false);
  const [activeMapTab, setActiveMapTab] = useState<"galaxy" | "local">("galaxy");
  const [showCombat, setShowCombat] = useState(false);
  // The pit arena (a dedicated page): open, and the credits and equipment the party had when it opened
  const [pitOpen, setPitOpen] = useState(false);
  const pitBase = useRef<{ credits: number; equipment: string[] }>({ credits: 0, equipment: [] });
  const { data: pitEnhanced = [] } = useQuery<any[]>({
    queryKey: ["enhanced-names"],
    queryFn: async () => (await fetch("/api/sw5e/enhancedItems?fields=id,name,type,searchableRarity,subtype")).json(),
    staleTime: Infinity,
  });
  const { inCombat, initiateCombat: startCombat, endCombat } = useCombat();
  // Every fight is fought in the pull of the world it is on (shared/logic gravityOf; house rule)
  const initiateCombat: typeof startCombat = (player, enemies, kit, surprise, arena, at, allies) =>
    startCombat(player, enemies, kit, surprise, arena ? { ...arena, gravity: gravityNow().g } : arena, at, allies);
  const fightArena = useCombat((s) => s.arena);
  // A fight played in real time (the shooter mode): the map stays the walking map, and the turn-based scene and panel are not shown
  const realtime = useCombat((s) => s.realtime);
  const shooterAt = useRef<string | null>(null);
  const mapOpened = useRef(0);
  // The map's render scale: full on a device that keeps up, lower on one that does not. It is
  // remembered, so that a reload starts where the device settled and not with a full-size first frame
  const [sharpness, setSharpness] = useState(() => {
    try {
      const saved = Number(localStorage.getItem("sw5e.sharpness"));
      return saved >= 0.5 && saved <= 1.5 ? saved : 1.5;
    } catch {
      return 1.5;
    }
  });
  useEffect(() => {
    try { localStorage.setItem("sw5e.sharpness", String(sharpness)); } catch {}
  }, [sharpness]);
  // The render scale the player chose in Options ("auto" follows the device, as above); a number is kept whatever the frame rate
  const [resolution, setResolution] = useState<"auto" | number>(() => {
    try {
      const saved = Number(localStorage.getItem("sw5e.resolution"));
      return saved >= 0.5 && saved <= 3 ? saved : "auto";
    } catch {
      return "auto";
    }
  });
  useEffect(() => {
    try {
      if (resolution === "auto") localStorage.removeItem("sw5e.resolution");
      else localStorage.setItem("sw5e.resolution", String(resolution));
    } catch {}
  }, [resolution]);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [, effectsChanged] = useState(0);
  useEffect(() => onEffects(() => effectsChanged((n) => n + 1)), []);
  const detailFixed = useQuality((q) => q.fixed);
  const viewMode = useView((v) => v.mode);
  const gait = useRun();
  // Full screen (2026-10-30): the page fills the display, no address bar, tabs or borders. An iPhone's browser has no such mode for a web page: there the
  // way is Share, then Add to Home Screen, which opens the game without the browser's bars (the page says so)
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const on = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFullscreen = () => {
    const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    if (document.fullscreenElement) return void document.exitFullscreen?.();
    const ask = root.requestFullscreen ? () => root.requestFullscreen({ navigationUI: "hide" }) : root.webkitRequestFullscreen ? () => root.webkitRequestFullscreen!() : null;
    if (!ask) return void window.alert("This browser cannot show a web page full screen. On an iPhone or iPad: tap Share, then Add to Home Screen, and open the game from that icon: it fills the screen.");
    Promise.resolve(ask()).catch(() => window.alert("The browser would not go full screen. Try again, or press F11 on a computer."));
  };
  // V cycles the view on foot (overhead, over the shoulder, first person); the mode only matters where the party walks
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.code !== "KeyV" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || /^(input|textarea|select)$/i.test((e.target as HTMLElement)?.tagName ?? "")) return;
      useView.getState().next();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  const detailTier = useQuality((q) => q.tier);
  const combatants = useCombat((s) => s.combatants);
  const { currentLocation, setCurrentLocation } = useMap();

  // Fetch campaign data
  const { data, isLoading, error } = useQuery({
    queryKey: [`/api/campaigns/${campaignId}`],
    enabled: !!campaignId,
  });
  const campaign: any = data;
  // How the campaign is played (shared/logic/shooter.ts), chosen once it has a world: the tabletop (dice, turns) or the real-time shooter, which
  // has no top-down view. `askMode` shows the choice.
  const playMode: PlayMode = modeOf(campaign?.specialRules);
  const modeChosen = !!campaign?.specialRules?.mode;
  const [askMode, setAskMode] = useState(false);
  useEffect(() => { useView.getState().setShooter(playMode === "shooter"); }, [playMode]);
  // (no dice are thrown in the shooter mode, outside a fight either: shared/logic/shooter.ts passiveFace; off again when Play closes)
  useEffect(() => {
    useDice.getState().setPassive(playMode === "shooter");
    return () => useDice.getState().setPassive(false);
  }, [playMode]);
  // (asked of whoever opens the campaign first; a co-op guest only joins a campaign whose mode is chosen, CoopJoin)
  useEffect(() => { if (campaign?.galaxyMap && !modeChosen) setAskMode(true); }, [!!campaign?.galaxyMap, modeChosen]);
  // (chosen once, when the campaign begins, and fixed after: 2026-11-15, the user; the server refuses a change too, server/routes.ts)
  const chooseMode = (mode: PlayMode) => {
    setAskMode(false);
    if (modeChosen) return;
    queryClient.setQueryData([`/api/campaigns/${campaignId}`], (old: any) => ({ ...old, specialRules: { ...(old?.specialRules ?? {}), mode } }));
    fetch(`/api/campaigns/${campaignId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ specialRules: { ...(campaign?.specialRules ?? {}), mode } }) })
      .then((r) => { if (!r.ok) toast.error("Could not save the mode"); });
  };

  // The character is the one the campaign belongs to
  const gameCharacterId =(coopCharacter ?? (data as any)?.characterId) as number | undefined;
  const { data: rawCharacter, isLoading: characterLoading } = useQuery<any>({
    queryKey: ["game-character", gameCharacterId],
    queryFn: async () => {
      const r = await fetch(`/api/characters/${gameCharacterId}`);
      if (!r.ok) throw new Error("Failed to load character");
      return r.json();
    },
    enabled: !!gameCharacterId,
  });
  // What the carried enhanced items do (read from their texts on the server), and the character as
  // Play sees it with them applied: ability scores, armor class, weapons. The sheet is untouched
  // (`rawCharacter`); saves send only what they change.
  const { data: itemFacts } = useQuery<Record<string, ItemFacts>>({
    queryKey: ["item-facts"],
    queryFn: async () => (await fetch("/api/sw5e/itemFacts")).json(),
    staleTime: Infinity,
  });
  const itemClock = useClock((c) => Math.floor(c.minutes / CLOCK_STEP) * CLOCK_STEP);
  const character = useMemo(() => withItemEffects(rawCharacter, itemFacts, itemClock), [rawCharacter, itemFacts, itemClock]);

  // Write the player's hit points and power points back to the database whenever combat changes them
  const queryClient = useQueryClient();
  const lastSavedHp = useRef<number | null>(null);
  const lastSavedPoints = useRef<number | null>(null);
  // (Multiclassing) the second pool of a force-and-tech caster
  const lastSavedOther = useRef<number | null>(null);
  const lastSavedUses = useRef<string | null>(null);
  // The fight store outlives this page. A fight left over from another visit (perhaps another
  // character's) is dropped, and only a fight begun here is written back or acted on.
  const fightBegun = useRef(false);
  useEffect(() => {
    if (useCombat.getState().inCombat || useCombat.getState().combatants.length) endCombat();
  }, []);
  useEffect(() => {
    const p = combatants.find(isMine);
    if (!p || !character || !fightBegun.current || p.id !== character.id) return;
    // (a pit bout over: its hit points are the pit's, who carry the beaten party out at 1)
    if (pitBout.current && !useCombat.getState().inCombat) return;
    if (lastSavedHp.current === null) lastSavedHp.current = character.currentHp;
    if (lastSavedPoints.current === null) lastSavedPoints.current = character.currentForcePoints;
    const changes: Record<string, any> = {};
    if (p.hp !== lastSavedHp.current) changes.currentHp = lastSavedHp.current = p.hp;
    if (p.powerPoints !== undefined && p.powerPoints !== lastSavedPoints.current) changes.currentForcePoints = lastSavedPoints.current = p.powerPoints;
    if (lastSavedOther.current === null) lastSavedOther.current = character.currentOtherPoints ?? 0;
    if (p.otherPoints !== undefined && p.otherPoints !== lastSavedOther.current) changes.currentOtherPoints = lastSavedOther.current = p.otherPoints;
    // Uses of features and focus points spent stay spent until a rest (focus points: each class's table at its level)
    const focusMax = classColumnTotal(character, "Focus Points");
    const usedNow = { ...(p.uses ?? {}), ...(focusMax ? { focus: focusMax - (p.focus ?? focusMax) } : {}) };
    const usedJson = JSON.stringify(usedNow);
    if (lastSavedUses.current !== null && usedJson !== lastSavedUses.current) {
      lastSavedUses.current = usedJson;
      changes.playState = { ...(character.playState ?? {}), featureUses: usedNow };
    }
    if (!Object.keys(changes).length) return;
    fetch(`/api/characters/${character.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    }).then(() => queryClient.invalidateQueries({ queryKey: ["game-character"] }));
  }, [combatants, character?.id]);

  // The generated world, when the campaign has one, and where in it the party is
  const world: World | null = campaign?.galaxyMap ?? null;
  const placeId: string | undefined = coopPlace ?? campaign?.currentLocation;
  const hereId: string | null = world ? (placeId && world.areas[placeId] ? placeId : world.startId) : null;
  const here: Area | null = world && hereId ? world.areas[hereId] : null;
  // Walking out of the place ends a shooter fight as one the party left; and if the real-time scene never starts (the map is not showing the
  // place), the fight is not left running with nothing playing it
  useEffect(() => {
    if (useCombat.getState().realtime && shooterAt.current && hereId !== shooterAt.current) {
      useShoot.getState().end();
      useCombat.getState().finishRealtime("left", 1);
    }
  }, [hereId]);
  const shootBegan = useShoot((s) => s.session?.id);
  useEffect(() => {
    if (!shootBegan) return;
    const t = setTimeout(() => {
      const s = useShoot.getState();
      if (s.session?.id === shootBegan && s.hud.maxHp <= 1 && useCombat.getState().realtime) {
        s.end();
        useCombat.getState().finishRealtime("left", 1);
        toast.error("The shooter view could not start here. Set the mode to Tabletop to fight this place turn by turn.");
      }
    }, 5000);
    return () => clearTimeout(t);
  }, [shootBegan]);
  const [cameFrom, setCameFrom] = useState<string | null>(null);
  const [exploring, setExploring] = useState(false);
  const fightArea = useRef<string | null>(null);
  const fightAreas = useRef<string[]>([]);
  // The encounter whose gang is being fought (it is not in the area's own people: see startGangFight)
  const gangFight = useRef<Encounter | null>(null);
  // The riders of an ambush on the road being fought (see roadFight)
  const roadFightRef = useRef<{ riders: Occupant[]; who: string } | null>(null);
  // Riders who close in on the party at the end of the trip in the shooter mode: their fight begins once the party stands on the map there
  const roadPending = useRef<{ from: string; riders: Occupant[]; who: string } | null>(null);

  // Load campaign data when available
  useEffect(() => {
    if (data && !isLoading) {
      // Set initial location if available
      if (here) {
        setCurrentLocation({ id: here.id, name: here.name, type: here.type, description: here.description, coordinates: here.position });
        return;
      }
      const startName = (data as any).currentLocation || (data as any).startingLocation;
      const startLoc = ((data as any).locations || []).find((l: any) => l.name === startName);
      if (startLoc) {
        setCurrentLocation({ coordinates: { x: 0, y: 0, z: 0 }, ...startLoc });
      }
    }
  }, [data, isLoading, setCurrentLocation, here?.id]);

  // Show combat UI when in combat
  useEffect(() => {
    setShowCombat(inCombat && !realtime);
  }, [inCombat, realtime]);

  // Time passes on the map (not while a trip is being driven: the trip takes the time of its ride, when it ends). While flight gear burns
  // (`flightOn`, see chargeOf) it passes at real time, a minute a minute, also in a real-time fight, so that the gear's charge runs down there too
  const [flightOn, setFlightOn] = useState(false);
  const clockRunning = !!campaign?.galaxyMap && (!inCombat || (realtime && flightOn)) && (character?.currentHp ?? 0) > 0;
  const driving = useRef(false);
  const slow = useRef({ on: false, n: 0 });
  slow.current.on = flightOn;
  useEffect(() => {
    if (!clockRunning) return;
    const tick = setInterval(() => {
      if (document.visibilityState !== "visible" || driving.current) return;
      if (slow.current.on && ++slow.current.n % 60 !== 0) return;
      const now = useClock.getState().minutes + 1;
      useClock.getState().set(now);
      if (now % 60 === 0) saveClock(now);
    }, 1000);
    const hidden = () => document.visibilityState === "hidden" && saveClock();
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", hidden);
      saveClock();
    };
  }, [clockRunning, campaignId]);

  // Save campaign fields; the page shows them at once
  const saveCampaign = async (changes: Record<string, any>) => {
    // In a co-op game the change goes to the others as a patch (and the party's place is this member's own); the page shows it at once
    if (coopHere && saveShared(changes)) {
      const { currentLocation: _own, ...shared } = changes;
      queryClient.setQueryData([`/api/campaigns/${campaignId}`], (old: any) => ({ ...old, ...shared }));
      return;
    }
    queryClient.setQueryData([`/api/campaigns/${campaignId}`], (old: any) => ({ ...old, ...changes }));
    const response = await fetch(`/api/campaigns/${campaignId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    });
    if (!response.ok) toast.error("Could not save the campaign");
  };
  const saveCharacter = async (changes: Record<string, any>) => {
    queryClient.setQueryData(["game-character", gameCharacterId], (old: any) => ({ ...old, ...changes }));
    await fetch(`/api/characters/${character.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    });
    queryClient.invalidateQueries({ queryKey: ["game-character"] });
  };
  // Change a few fields of the play state as it stands now (not as this render saw it)
  const patchPlay = (changes: Record<string, any>) => {
    const current = (queryClient.getQueryData<any>(["game-character", gameCharacterId])?.playState ?? {}) as Record<string, any>;
    return saveCharacter({ playState: { ...current, ...changes } });
  };

  // The campaign clock (shared/logic "Time"): read once when the campaign opens, then one game
  // minute passes every real second on the map (not in a fight, not while the tab is hidden).
  // It is saved every game hour, when the tab is hidden, and with anything that takes time.
  // The page and the map follow the clock in steps of five minutes (each step redraws them); the
  // clock line in the HUD shows every minute (ClockLine)
  const clock = useClock((c) => Math.floor(c.minutes / CLOCK_STEP) * CLOCK_STEP);
  const clockFor = useRef<string | null>(null);
  const clockValue = (total: number) => ({ total, days: dayOf(total) - 1, hours: Math.floor(hourOf(total)), minutes: Math.floor(total % 60) });
  const saveClock = (total = useClock.getState().minutes) =>
    coopHere && saveShared({ timeElapsed: clockValue(total) }) ? Promise.resolve() :
    fetch(`/api/campaigns/${campaignId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timeElapsed: clockValue(total) }), keepalive: true }).catch(() => {});
  useEffect(() => {
    if (!campaign || clockFor.current === String(campaignId)) return;
    clockFor.current = String(campaignId);
    useClock.getState().set(Number(campaign.timeElapsed?.total) || START_TIME);
  }, [campaign, campaignId]);
  // The world as it is just now: people where their routines put them, ships where their voyages
  // do (shared/logic "Routines"). Shown on the map and in the HUD; edits go to `world`.
  // (with the party's companions and speeders, which the map draws with it)
  const scene = useMemo(() => {
    if (!world) return null;
    // The party's own ships stand in the berths they have left empty
    const present = withPartyShips(withPresence(world, clock), Array.isArray(campaign?.starships) ? campaign.starships : []);
    const all: Companion[] = character?.companionData?.party ?? [];
    return Object.assign(present, { party: all.filter((c) => c.kind !== "beast"), beasts: [...(character?.companionData?.beasts ?? []), ...all.filter((c) => c.kind === "beast")], riding: character?.companionData?.riding as string | undefined, afloat: character?.playState?.afloat as string | undefined, parked: campaign?.vehicles ?? [], starships: Array.isArray(campaign?.starships) ? campaign.starships : [], carts: ((character?.companionData?.carts ?? []) as Cart[]).map((c) => ({ ...c, handler: c.parked ? null : cartHandler(c, [...all, ...(character?.companionData?.beasts ?? [])]) })) });
  }, [world, clock, character?.companionData, character?.playState?.afloat, campaign?.vehicles, campaign?.starships]);
  const hereNow: Area | null = scene && hereId ? scene.areas[hereId] ?? null : null;

  // Let time pass: the clock moves on and the new time goes with the next save
  const pass = (minutes: number) => {
    const total = Math.round(useClock.getState().minutes + minutes);
    useClock.getState().set(total);
    return { timeElapsed: clockValue(total) };
  };

  // An ability check against a DC: d20 + the better of the given abilities (+ proficiency if trained)
  const proficiency = Math.ceil(1 + (Number(character?.level) || 1) / 4);
  // ---- Checks: the player picks who makes it (the character or a companion with a stat block) and
  // against which of the skills that bear on it. The bonus is shown for each choice.
  const [checkAsk, setCheckAsk] = useState<{ request: CheckRequest; plan: CheckPlan; resolve: (r: CheckResult | null) => void } | null>(null);
  const cancelledCheck = useRef(false);
  const { data: monsterSheets = [] } = useQuery<any[]>({
    queryKey: ["monster-sheets"],
    queryFn: async () => (await fetch("/api/sw5e/monsters?fields=id,name,strengthModifier,dexterityModifier,constitutionModifier,intelligenceModifier,wisdomModifier,charismaModifier,skills")).json(),
    staleTime: Infinity,
  });
  const skillAbility = (skill: string) => SKILLS.find((x) => x.name.toLowerCase() === skill)?.ability ?? "intelligence";
  const optionsFor = (rollerId: string, plan: CheckPlan): CheckOption[] => {
    const skills = plan.skills?.length ? plan.skills : SKILLS.filter((x) => plan.abilities.includes(x.ability)).map((x) => x.name.toLowerCase());
    const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
    if (rollerId === "me") {
      const mod = (ab: string) => modifier(character.abilityScores?.[ab]);
      const best = plan.abilities.reduce((a, b) => (mod(b) > mod(a) ? b : a), plan.abilities[0]);
      const toolProf = plan.tool && trainedWith(plan.tool) ? proficiency : 0;
      const rows: CheckOption[] = [{ skill: null, label: "No skill", ability: best, bonus: mod(best) + toolProf, note: toolProf ? plan.tool! : "", edge: false }];
      // Clothes worn (house rules): fine clothes or a dress uniform help Persuasion where officials and the well-to-do are, a costume Deception
      const dressed = (re: RegExp) => wearingNow.some((n) => re.test(n));
      const genteel = !!(world && here && trailOf(world, here.id).some((a) => a.kind === "building" && /^(palace|estates|manor house|garrison|archive|operations center|command post)$/.test(a.type)));
      for (const sk of skills) {
        const ab = skillAbility(sk);
        const dt = dtState;
        const clothesEdge = (sk === "persuasion" && genteel && dressed(/clothes, fine|dress uniform/i)) || (sk === "deception" && dressed(/clothes, costume/i));
        // (its tier: the sheet's and downtime's, raised by what is worn, a clothing pattern's "one step" or "grand mastery"; mastery and up
        // always has advantage: Wretched Hives' proficiency tiers)
        const tier = tierOf(sk, dt.expertise.includes(sk) ? 3 : skilled(sk) ? 2 : dt.trained.includes(sk) ? 1 : 0);
        const prof = tierBonus(tier, proficiency);
        const note = tier === 1 ? "half proficiency" : tier === 2 ? "trained" : PROFICIENCY_TIERS[tier];
        rows.push({ skill: sk, label: cap(sk), ability: ab, bonus: mod(ab) + Math.max(prof, toolProf), note: `${toolProf && toolProf >= prof ? `${note}, ${plan.tool}` : note}${clothesEdge ? ", dressed for it" : ""}`, edge: (!!toolProf && skilled(sk)) || clothesEdge || tierAdvantage(tier) });
      }
      return rows;
    }
    const mate = (character.companionData?.party ?? []).find((c: Companion) => c.id === rollerId);
    const sheet = monsterSheets.find((m) => m.id === mate?.statBlock);
    if (!sheet) return [{ skill: null, label: "No skill", ability: plan.abilities[0], bonus: 0, note: "", edge: false }];
    const mod = (ab: string) => Number(sheet[`${ab}Modifier`]) || 0;
    const best = plan.abilities.reduce((a, b) => (mod(b) > mod(a) ? b : a), plan.abilities[0]);
    const listed: Record<string, number> = {};
    for (const t of sheet.skills ?? []) { const m = String(t).match(/^(.*?)\s*([+-]\d+)/); if (m) listed[m[1].trim().toLowerCase()] = Number(m[2]); }
    const rows: CheckOption[] = [{ skill: null, label: "No skill", ability: best, bonus: mod(best), note: "", edge: false }];
    for (const sk of skills) rows.push({ skill: sk, label: cap(sk), ability: skillAbility(sk), bonus: sk in listed ? listed[sk] : mod(skillAbility(sk)), note: sk in listed ? "trained" : "untrained", edge: false });
    return rows;
  };
  const askCheck = (plan: CheckPlan): Promise<CheckResult | null> => {
    const rollers: CheckRoller[] = [{ id: "me", name: character?.name ?? "You", options: optionsFor("me", plan) }];
    // (the shooter mode asks nothing: the character's best is taken at once, as a passive check)
    const unasked = autoChecks() || playMode === "shooter";
    if (!unasked) {
      for (const c of (character?.companionData?.party ?? []) as Companion[]) {
        if (c.hp > 0 && monsterSheets.some((m) => m.id === c.statBlock)) rollers.push({ id: c.id, name: c.name, options: optionsFor(c.id, plan) });
      }
    }
    let best = { roller: "me", skill: null as string | null, bonus: -99 };
    for (const r of rollers) for (const o of r.options) if (o.bonus > best.bonus) best = { roller: r.id, skill: o.skill, bonus: o.bonus };
    const meBest = [...rollers[0].options].sort((a, b) => b.bonus - a.bonus)[0];
    // (the shooter does by hand what is done with the hands in the moment: a lock, slicing, a strain, quick fingers; shooter.ts handsKindOf)
    const kind = playMode === "shooter" ? handsKindOf(plan.what) : undefined;
    if (kind) return handsCheck(plan, meBest, kind);
    if (unasked) return Promise.resolve(performCheck(plan, "me", meBest.skill));
    return new Promise((resolve) => setCheckAsk({ request: { what: plan.what, dc: plan.dc, rollers, best: { roller: best.roller, skill: best.skill } }, plan, resolve }));
  };
  // Done by hand in the shooter (house rule, shooter.ts handsPlan): the game sized by how the passive check stands to the DC, advantage and
  // disadvantage as the tabletop has them (a rest aboard, heavy load, exhaustion); null when it is stopped
  const [hands, setHands] = useState<{ what: string; plan: HandsPlan; resolve: (r: HandsResult | null) => void; key: number } | null>(null);
  const handsCheck = async (plan: CheckPlan, option: CheckOption, kind: HandsKind): Promise<CheckResult | null> => {
    const rested = !!play.firstCheck && (play.firstCheck === "any" || (!!option.skill && play.firstCheck.includes(option.skill)) || (!!plan.tool && play.firstCheck.includes("tool")));
    const burdened = (loadNow().disadvantage && ["strength", "dexterity", "constitution"].includes(option.ability)) || (character.exhaustionLevel ?? 0) >= 1;
    const up = option.edge || rested;
    const edge = up && !burdened ? 1 : burdened && !up ? -1 : 0;
    const bonus = option.bonus + (plan.extra ?? 0);
    const game = handsPlan(kind, handsMargin(bonus, plan.dc, edge));
    const r = await new Promise<HandsResult | null>((resolve) => setHands({ what: plan.what, plan: game, resolve, key: Date.now() }));
    if (!r) return null;
    if (rested) setTimeout(() => patchPlay({ firstCheck: undefined }), 0);
    toast[r.won ? "success" : "error"](`${plan.what}: ${r.won ? "done." : "failed."}`);
    return { success: r.won, total: handsTotal(plan.dc, r.won, r.done), roll: 0, bonus };
  };
  // (a fight that begins meanwhile stops it)
  useEffect(() => {
    if (!hands || !inCombat) return;
    hands.resolve(null);
    setHands(null);
  }, [inCombat, !!hands]);
  // Roll it: d20 (two, the higher, with advantage) + the chosen bonus (+ the substance's d3 for the character)
  const performCheck = async (plan: CheckPlan, rollerId: string, skill: string | null): Promise<CheckResult> => {
    const option = optionsFor(rollerId, plan).find((o) => o.skill === skill) ?? optionsFor(rollerId, plan)[0];
    const mine = rollerId === "me";
    // A long rest aboard a ship with a recreation room, laboratory or investigation suite: advantage on the first check (of those skills)
    const rested = mine && !!play.firstCheck && (play.firstCheck === "any" || (!!option.skill && play.firstCheck.includes(option.skill)) || (!!plan.tool && play.firstCheck.includes("tool")));
    if (rested) setTimeout(() => patchPlay({ firstCheck: undefined }), 0);
    // Heavily encumbered: disadvantage on Strength, Dexterity and Constitution checks (the variant); exhaustion (level 1 and up):
    // disadvantage on every ability check (the rules data; 2026-10-26, it was applied to downtime checks only)
    const burdened = mine && ((loadNow().disadvantage && ["strength", "dexterity", "constitution"].includes(option.ability)) || (character.exhaustionLevel ?? 0) >= 1);
    const up = option.edge || rested;
    // The d20s (two with advantage or disadvantage) and the substance's die are thrown on the table, and read from it
    const twice = (up && !burdened) || (burdened && !up);
    const subDie = mine && play.substance?.ability === option.ability ? play.substance.die ?? 3 : 0;
    // (the shooter mode: no dice, a passive check, 10 + the bonus, +5 with advantage, -5 with disadvantage; house rule)
    const passive = playMode === "shooter";
    const thrown = await rollOnTable(plan.what, [...(twice ? (["d20", "d20"] as TableDie[]) : (["d20"] as TableDie[])), ...(subDie ? [`d${subDie}` as TableDie] : [])]);
    const first = thrown[0];
    const roll = passive ? passiveD20(up && !burdened ? 1 : burdened && !up ? -1 : 0) : up && !burdened ? Math.max(first, thrown[1]) : burdened && !up ? Math.min(first, thrown[1]) : first;
    const s = mine ? (play.substance?.ability === option.ability ? (play.substance.phase === "high" ? 1 : -1) : 0) * (subDie ? thrown[twice ? 2 : 1] : 0) : 0;
    if (s > 0) setTimeout(() => endHigh("used on a check"), 0);
    let bonus = option.bonus + s + (plan.extra ?? 0);
    let total = roll + bonus;
    // A maneuver of the skill: a superiority die is spent on a check that would fail and that the die could save (the book lets the
    // player wait until after the roll, before the outcome is said; house rule: it is spent for them, and only then)
    let maneuverNote = "";
    if (mine && !passive && option.skill && total < plan.dc) {
      const help = checkManeuvers(character).find((m) => m.skill === option.skill);
      const spentDice = play.featureUses?.["Maneuver:dice"] ?? 0;
      if (help && spentDice < help.count && total + help.size >= plan.dc) {
        const die = (await rollOnTable(`${help.name} (superiority die)`, [`d${help.size}` as TableDie]))[0];
        bonus += die;
        total += die;
        maneuverNote = ` (${help.name}: +${die} from a superiority die)`;
        patchPlay({ featureUses: { ...(play.featureUses ?? {}), "Maneuver:dice": spentDice + 1 } });
      }
    }
    const success = total >= plan.dc;
    const who = mine ? "" : `${(character.companionData?.party ?? []).find((c: Companion) => c.id === rollerId)?.name}: `;
    // (the shooter rolls nothing: the check is a threshold, the character's passive total against what is needed, as Fallout: New Vegas shows
    // it: [Persuasion 14/16])
    if (passive) toast[success ? "success" : "error"](`${who}${plan.what} [${option.skill ? option.label : option.ability.charAt(0).toUpperCase() + option.ability.slice(1)} ${total}/${plan.dc}]: ${success ? "success." : "not enough."}`);
    else toast[success ? "success" : "error"](`${who}${plan.what}${option.skill ? ` (${option.label}${option.edge ? ", advantage" : ""})` : ""}: ${roll} ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)} = ${total} against DC ${plan.dc}${maneuverNote}. ${success ? "Success." : "Failed."}`);
    return { success, total, roll, bonus };
  };
  const finishCheck = async (rollerId: string | null, skill: string | null) => {
    if (!checkAsk) return;
    const { plan, resolve } = checkAsk;
    setCheckAsk(null);
    resolve(rollerId === null ? null : await performCheck(plan, rollerId, skill));
  };
  // An ability check against a DC: asks who rolls and with which skill; false if it is called off
  const abilityCheck = async (what: string, dc: number, abilities: string[], _trained?: boolean, more: Partial<CheckPlan> = {}): Promise<boolean> => {
    cancelledCheck.current = false;
    const r = await askCheck({ what, dc, abilities, ...more });
    if (!r) cancelledCheck.current = true;
    return !!r?.success;
  };
  const carries = (pattern: RegExp) => (character?.equipment ?? []).some((name: string) => pattern.test(name));
  const skilled = (skill: string) => (character?.skillProficiencies ?? []).some((s: string) => s.toLowerCase() === skill);
  // A skill's, saving throw's ("wisdom saving throws") or tool's proficiency tier (shared/logic PROFICIENCY_TIERS, 0 untrained to 6 grand
  // mastery) from its tier on the sheet, raised by the items in use (withItemEffects `itemProficiency`)
  const tierOf = (name: string, base: number) => raisedTier(base, (character as any)?.itemProficiency?.[name.toLowerCase()] ?? []);

  // Hostile creatures here; in the open of a district also those on the roofs and catwalks in sight
  const hostiles = world && here ? watchersAt(world, here.id) : (here?.occupants ?? []).filter((o) => o.disposition === "hostile" && o.hitPoints);

  // A world from before the people in it had lives of their own is brought up to date once, on
  // the server (it needs the rules data): crowds become people, cantinas get a band
  const livened = useRef(false);
  useEffect(() => {
    if (!world || (world.life ?? 0) >= LIFE || livened.current) return;
    livened.current = true;
    const sent = world;
    fetch("/api/world/liven", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ world }) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("The server could not update this world"))))
      .then((body) => {
        // Something changed the world meanwhile: try again from the new one
        if ((queryClient.getQueryData([`/api/campaigns/${campaignId}`]) as any)?.galaxyMap !== sent) livened.current = false;
        else saveCampaign({ galaxyMap: body.world });
      })
      .catch((error) => console.error(error));
  }, [world]);

  // A building from before rooms had floor plans gets its plan the first time the party is in
  // it or in front of it
  const planned = useRef<string | null>(null);
  const buildingId = here?.kind === "room" ? here.parentId : here?.kind === "building" ? here.id : null;
  const unplanned = !!world && !!buildingId && childrenOf(world, buildingId).some((a) => a.kind === "room" && !a.layout);
  useEffect(() => {
    if (!world || (world.life ?? 0) < LIFE || !buildingId || !unplanned || planned.current === buildingId) return;
    planned.current = buildingId;
    const next: World = JSON.parse(JSON.stringify(world));
    planBuilding(next, buildingId);
    saveCampaign({ galaxyMap: next });
  }, [buildingId, unplanned, world?.life]);

  // The 3D map: the place being looked at (the party's own, unless another was opened), and
  // whatever was last picked out on it
  const [viewId, setViewId] = useState<string | null>(null);
  const [picked, setPickedNow] = useState<{ kind: "area" | "occupant" | "ship" | "vehicle" | "companion" | "asset" | "window" | "piece" | "cart"; id: string; name?: string } | null>(null);
  // The card for what was picked lets taps through for a moment: it comes up over the lower part
  // of the map, where the second tap of a double tap would otherwise land on it. (Closed in the
  // same step as the pick, so that not even the next tap in the queue finds it open.)
  const [cardOpen, setCardOpen] = useState(true);
  const setPicked = (next: { kind: "area" | "occupant" | "ship" | "vehicle" | "companion" | "asset" | "window" | "piece" | "cart"; id: string; name?: string } | null) => {
    setPickedNow(next);
    setCardOpen(false);
  };
  useEffect(() => {
    if (cardOpen) return;
    const timer = setTimeout(() => setCardOpen(true), 450);
    return () => clearTimeout(timer);
  }, [cardOpen, picked?.id, picked?.kind]);
  useEffect(() => {
    setViewId(null);
    setPicked(null);
  }, [hereId]);
  // Picking out someone who deals with the party opens their wares and dealings in the HUD, not over the map
  useEffect(() => {
    if (picked?.kind !== "occupant" || !dealerRef.current) return;
    setShowSidebar(true);
    setHudTab("trade");
  }, [picked?.id, picked?.kind]);
  // For test scripts: pick someone or something out as a tap on the map would (e2e/works.mjs, when a moving person is hard to hit)
  useEffect(() => {
    (window as any).__play = { pick: (kind: "occupant" | "asset" | "ship", id: string) => setPicked({ kind, id }) };
    return () => { delete (window as any).__play; };
  }, []);

  // The watch (house rule): how far the hostile creatures here have noticed the party. Where
  // nothing was recorded (an older save, enemies the game master added) they stand ready.
  const [sneaking, setSneaking] = useState(false);
  // The law's search for the party (see reportCrime in shared logic): shown on the map, and lied low from
  const clockMinutes = useMinutes(world);
  // (The watch calms down once the party has been out of its sight for WATCH_COOLDOWN minutes: see leaveSight)
  const alert = hostiles.length && !(here && calmedAt(here, clockMinutes)) ? here?.alert ?? ALERT.confronting : ALERT.unaware;
  const allowed = hostiles.length > 0 && !!here?.allowed;
  const heat = world && here ? heatLevel(heatAt(world, settlementOf(world, here.id), clockMinutes)) : 0;
  const pursuit = world ? pursuitAt(world, clockMinutes, here?.id) : null;
  const setWatch = (level: number, pass = false) => {
    if (!world || !here) return;
    let next = setAlert(world, here.id, level, pass);
    // A comm jammer keeps the alarm from going up through the building (it cannot call out)
    const parent = here.parentId;
    if (level === ALERT.attacking && parent && !world.areas[parent]?.alarm && (character?.playState?.jammerUntil ?? 0) > useClock.getState().minutes) next = updateArea(next, parent, { alarm: undefined }).world;
    saveCampaign({ galaxyMap: next });
  };
  // What the armour worn and the shield wielded do besides their class (shared/logic gear.ts armorTraits: the Strength requirement and
  // Cumbersome cost speed, Bulky, Obtrusive and Silent steer Stealth, Absorptive, Regulated, Reactive, Avoidant, Insulated and Imbalanced
  // are played in a fight, Rigid halves the Dexterity bonus to Dexterity saves)
  const wornTraits = () => {
    const worn = equippedNow(character);
    const rows: { name: string; properties?: string[]; stealthDisadvantage?: boolean; shieldBonus?: number; absorb?: number }[] = [worn.body, worn.shield].filter(Boolean).map((n) => {
      const name = n as string;
      const row: any = factsOf(name) ?? factsOf(name.replace(/\s*\([^)]*\)\s*$/, ""));
      return { name, properties: row?.properties, stealthDisadvantage: !!row?.stealthDisadvantage, shieldBonus: row?.armorClassification === "Shield" ? Number(String(row?.ac ?? "").match(/\d+/)?.[0] ?? 0) : 0 };
    });
    // An enhanced shield's or armor's "damage you take is reduced by N"; headgear's "by your proficiency bonus" (from weapons: the
    // books say unenhanced weapons, and the fight does not tell them apart, so all of them: house reading)
    // Modifications fitted in the armour, shield and clothes worn (once attuned; 2026-11-02, they were not counted): the properties they give
    // (a clothing pattern's "insulated 1", an armour mod's "absorbing 2") and those they take away (Balanced Shielding: no longer imbalanced)
    for (const n of Array.from(new Set([worn.body, worn.shield, ...wearingNow].filter(Boolean) as string[]))) {
      const fit = (character?.playState as any)?.fitted?.[n];
      if (!fit?.mods?.length || !isAttuned(character, n)) continue;
      const mods = (fit.mods as string[]).map((m) => itemFacts?.[m.toLowerCase()]).filter(Boolean) as ItemFacts[];
      const drops = mods.flatMap((f) => f.effects.drops ?? []);
      const own = rows.find((r) => r.name === n);
      if (own && drops.length) own.properties = (own.properties ?? []).filter((p) => !drops.some((d) => p.toLowerCase().startsWith(d)));
      rows.push({ name: `${n}, modified`, properties: mods.flatMap((f) => f.properties ?? []) });
    }
    if ((character as any)?.itemAbsorb) rows.push({ name: "enhanced item", absorb: (character as any).itemAbsorb });
    if ((character as any)?.itemSenses?.weaponGuard) rows.push({ name: "enhanced item", absorb: proficiency });
    const traits = armorTraits(rows, Number(character?.abilityScores?.strength) || 10);
    // An item's own advantage or disadvantage on Stealth (an echo belt, dampening boots, cybernetic legs)
    const sneak = (character as any)?.itemSenses?.stealth ?? 0;
    return { ...traits, stealthAdvantage: traits.stealthAdvantage || sneak > 0, stealthDisadvantage: traits.stealthDisadvantage || sneak < 0 };
  };
  // A stealth field generator running: advantage on Stealth that relies on sight (its text); armor that is bulky or flagged, a shield that
  // is obtrusive: disadvantage; silent armor: advantage; a mix cancels (the book's armor properties). The shooter's watchers read the same
  // (shooter.ts noticeRate: louder or quieter, and the party's passive Stealth)
  const stealthEdge = () => {
    const field = ((character.equipment ?? []) as string[]).some((n) => /stealth field generator/i.test(n) && running(n));
    const traits = wornTraits();
    return stealthMode({ stealthDisadvantage: traits.stealthDisadvantage, stealthAdvantage: traits.stealthAdvantage || field });
  };
  const stealthBonus = () => modifier(character.abilityScores?.dexterity) + (skilled("stealth") ? proficiency : 0);
  // A d20 thrown on the table for a check made by hand here (haggling, gentling, the cold): the higher of two with advantage, the lower with
  // disadvantage; in the shooter, the passive face (10, 15 or 5: passiveD20), the table having thrown nothing. And how it is told: the dice on
  // the tabletop, the threshold in the shooter ([12/15])
  const faceOf = (edge: number, first: number, second = first) => (playMode === "shooter" ? passiveD20(edge) : edge > 0 ? Math.max(first, second) : edge < 0 ? Math.min(first, second) : first);
  const toldCheck = (roll: number, bonus: number, dc: number) => (playMode === "shooter" ? `[${roll + bonus}/${dc}]` : `${roll} ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)} = ${roll + bonus} against DC ${dc}`);
  const stealthRoll = () => {
    const mode = stealthEdge();
    const a = d20();
    const roll = playMode === "shooter" ? passiveD20(mode) : mode > 0 ? Math.max(a, d20()) : mode < 0 ? Math.min(a, d20()) : a;
    const bonus = stealthBonus();
    return { roll, bonus, total: roll + bonus };
  };
  useEffect(() => {
    if (!world || !here || inCombat) return;
    const settlement = settlementOf(world, here.id);
    if (world.areas[settlement]?.kind !== "settlement") return;
    const now = clockNow();
    const hour = Math.floor(now / 60);
    const last = world.incidentClock?.[settlement];
    let next: World = world;
    if (last === undefined || hour > last) {
      for (let h = (last ?? hour) + 1; h <= Math.min(hour, (last ?? hour) + 6); h++) next = rollIncident(next, settlement, h, h * 60);
      next = { ...next, incidentClock: { ...(next.incidentClock ?? {}), [settlement]: hour } };
    }
    for (const fresh of (next.incidents ?? []).filter((i) => !(world.incidents ?? []).some((x) => x.id === i.id))) toast.warning(fresh.note);
    const step = advanceIncidents(next, now);
    for (const note of step.notes) toast.info(note);
    next = step.world;
    if (next !== world) saveCampaign({ galaxyMap: next });
  }, [clockMinutes, here?.id]);

  // Doing something under their noses: Dexterity (Stealth) against their passive Perception.
  // A miss puts them one step further on.
  const unseen = (what: string) => {
    if (!world || !here) return false;
    // (the shooter: seen if one of them is looking at the party just now, the eye half open or more; then they have seen it)
    if (playMode === "shooter") {
      const who = seenDoing(["hostile"]);
      if (!who) return true;
      toast.error(`${what}: ${who} sees you!`);
      setWatch(ALERT.confronting);
      return false;
    }
    const dc = watchDC(world, here.id);
    const { roll, bonus, total } = stealthRoll();
    const made = total >= dc;
    toast[made ? "success" : "error"](`${what} (Stealth): ${roll} ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)} = ${total} against their passive Perception ${dc}. ${made ? "Unnoticed." : "Noticed."}`);
    if (!made) setWatch(alert + 1);
    return made;
  };
  // The law in person (see "The law in person" in shared logic): a stat block for lawmen who have
  // none, the lawmen turning on the party, and the Stealth check that keeps them from seeing a crime
  const lawBlock = async (id: "trooper" | "officer-junior"): Promise<Occupant | undefined> => {
    try {
      const response = await fetch("/api/world/occupant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ statBlock: id }) });
      return response.ok ? ((await response.json()) as Occupant) : undefined;
    } catch {
      return undefined;
    }
  };
  const latestWorld = (): World | undefined => ((queryClient.getQueryData([`/api/campaigns/${campaignId}`]) as any)?.galaxyMap as World | undefined) ?? world ?? undefined;
  const callTheLaw = async (areaId: string, crime: Crime) => {
    const current = latestWorld();
    if (!current) return;
    const block = await lawBlock(lawAt(current, areaId) >= 3 ? "trooper" : "officer-junior");
    const base = latestWorld() ?? current;
    saveCampaign({ galaxyMap: reportCrime(turnLawmen(pullPatrols(base, areaId, clockNow()), areaId, block), areaId, crime, clockNow()) });
  };
  const lawUnseen = (what: string, crime: Crime): boolean => {
    // A camera sees it too, in a place of the law, unless the cameras are looped: the crime is reported
    // (a moment later, so that whatever is saved for the act itself is not written over)
    if (world && here && camerasIn(here) && here.danger === 0 && lawAt(world, here.id) >= 2 && (character?.playState?.loopUntil ?? 0) <= clockNow()) {
      toast.warning(`${what}: a security camera records it.`);
      const areaId = here.id;
      setTimeout(() => {
        const latest = latestWorld();
        if (latest) saveCampaign({ galaxyMap: reportCrime(latest, areaId, crime, clockNow(), "camera") });
      }, 60);
    }
    // (the lawmen on patrol who are here now count: the world shown is the world as the clock has it)
    const live = world && here ? withPresence(latestWorld() ?? world, clockNow()) : undefined;
    if (!world || !here || !live || !lawmenAt(live, here.id).length) return true;
    // (the shooter: seen if a lawman is looking at the party just now, as the eye shows)
    if (playMode === "shooter") {
      const who = seenDoing(["law"]);
      if (!who) return true;
      toast.error(`${what}: ${who} sees you! They turn on you.`);
      void callTheLaw(here.id, crime);
      return false;
    }
    const dc = lawWatchDC(live, here.id);
    const { roll, bonus, total } = stealthRoll();
    const made = total >= dc;
    toast[made ? "success" : "error"](`${what} (Stealth): ${roll} ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)} = ${total} against the guards' passive Perception ${dc}. ${made ? "Unnoticed." : "Seen! They turn on you."}`);
    if (!made) void callTheLaw(here.id, crime);
    return made;
  };
  // Whatever is done that is not meant to be seen: the enemy's watchers first (Stealth against their Perception, a miss raises the
  // alert), then the law's own and any camera (lawUnseen), whatever the danger of the place. (Before this, only the lawmen of a safe
  // place were asked, and the panels were never: troopers stood by while a lock was sliced or a case emptied.)
  const slipped = (what: string, crime: Crime): boolean => {
    if (hostiles.length > 0 && !unseen(what)) return false;
    return lawUnseen(what, crime);
  };
  // In the shooter a talk option shows its threshold before it is chosen, as Fallout: New Vegas does: [Persuasion 14/16] (the character's
  // passive total, 10 + its best bonus with that skill, against the DC); the tabletop rolls, so it shows nothing
  const skillGate = (skill: string, ability: string, dc: number) => {
    if (playMode !== "shooter" || !character) return "";
    const best = Math.max(...optionsFor("me", { what: skill, dc, abilities: [ability], skills: [skill] }).map((o) => o.bonus));
    return ` [${skill.charAt(0).toUpperCase()}${skill.slice(1)} ${10 + best}/${dc}]`;
  };
  const exits: Exit[] = world && here ? exitsOf(world, here.id) : [];
  // Shops the party has picked the lock of tonight, and when (they stay open to it until morning)
  const afterHours = useRef(new Map<string, number>());

  // The party's ships, and how a trip that needs one is made: in a ship of their own berthed
  // here (it burns fuel), or as a passenger (the fare is a house rule, see passageFare)
  const ships: PartyShip[] = Array.isArray(campaign?.starships) ? campaign.starships : [];
  const passageRate = getStarshipSize("Medium")?.fuelCost ?? 100;
  const tripBy = (exit: Exit) => {
    // (a trip begun by the travel room goes in the ship its pilot chose, or by passage when the member chose that)
    const forced = forceShip.current;
    const { ship, reason } = forced === "passage" ? { ship: undefined, reason: "passage" } : forced ? { ship: ships.find((s) => s.id === forced), reason: "" } : here ? shipForTrip(ships, here.id, exit) : { ship: undefined, reason: "" };
    return { ship, reason, fare: ship ? 0 : passageFare(exit, passageRate) };
  };

  // Walk, drive or fly along an exit. A place nobody has been to is built on arrival.
  // A pilot's route being driven, between two settlements, as a trip of legs of open road (shared/logic/roadtrip.ts; see travel): the legs, the one
  // being driven, the hull carried on, the time each took, the riders of the ambushes of its legs (and of a roadblock that was run, after the party on
  // the next leg), and whether the party is being asked what it does about an ambush before the leg begins
  // (`water`: by water craft, its look)
  const [trip, setTrip] = useState<{ exit: Exit; ride: Ride; legs: Leg[]; i: number; hull: number; took: LegTime[]; riders: Occupant[][]; pursuit: { a: RoadAmbush; riders: Occupant[] } | null; phase: "ask" | "drive"; vehicle: string; seed: number; water?: string; look?: string; seats?: number } | null>(null);
  driving.current = !!trip;
  // An ambush on the road (shared/logic "On the road", house rules): the trip it stopped, who and why, the riders as people to fight, and
  // whether the party is running for it (the chase)
  const [roadHit, setRoadHit] = useState<{ exit: Exit; ride: Ride; a: RoadAmbush; riders: Occupant[]; seed: number; chase?: boolean } | null>(null);

  // Taking a ship that is not the party's (shared logic "Taking a ship"): a side quest of stages, each
  // a choice with its own check. The clock runs on whatever is done; the ship lifts off without them
  // when the countdown runs out.
  const heistOf = world?.heist;

  // A fight between starships (shared/logic "Starship combat"): the party's ship against the
  // hostile ships in orbit where it is. What came of it is written back when the fight ends.
  const shipFight = useShipFight((s) => s.fight);
  const { data: shipRows = [] } = useQuery<any[]>({
    queryKey: ["starship-equipment"],
    queryFn: async () => (await fetch("/api/sw5e/starshipEquipment")).json(),
    staleTime: Infinity,
  });
  // The enhanced ship armor, shields and weapons (with their text, for the bonus they give)
  const { data: enhancedShipRows = [] } = useQuery<any[]>({
    queryKey: ["enhanced-ship-parts"],
    queryFn: async () => ((await (await fetch("/api/sw5e/enhancedItems?search=Ship&fields=id,name,type,searchableRarity,text")).json()) as any[]).filter((e) => /^Ship(Armor|Shield|Weapon)$/.test(e.type)),
    staleTime: Infinity,
  });
  // A ship's fuel capacity: its size's, half again with an extra fuel tank
  const fuelCap = (ship: Pick<PartyShip, "size" | "mods" | "fuel">) => Math.floor((getStarshipSize(ship.size)?.fuelCapacity ?? ship.fuel) * (shipRows.length ? shipSheet({ ...(ship as any), name: "", role: "", tier: 0, equipment: [] }, shipRows).fuelFactor ?? 1 : 1));
  // Work under way at a yard or by the crew keeps a ship on the ground
  const shipBusy = (ship: Pick<PartyShip, "work">) => (ship.work && ship.work.ready > useClock.getState().minutes ? ship.work : undefined);
  // The party as a ship's crew: the character, and every companion that is not a beast
  const crewMembers = (): CrewMember[] => [{ id: "self", hp: character?.currentHp ?? 0 }, ...party.map((c) => ({ id: c.id, hp: c.hp, kind: c.kind }))];
  // In co-op the ship's crew is called to it, and plays it with the pilot
  const crewedFight = !!shipFight && coopHere && !useShipFight.getState().pilot;
  useEffect(() => (crewedFight ? hostShipFight(ships.find((s) => s.id === useShipFight.getState().partyShipId)?.name ?? "The ship") : undefined), [crewedFight]);
  // The shooter mode's ship fight, flown as a dogfight against the ships in orbit (see engage): what the flight left of each, as a ship fight's end
  const [spaceFight, setSpaceFight] = useState<{ mineId: string; areaId: string; refs: string[]; game: Extract<Minigame, { kind: "dogfight" }> } | null>(null);

  // Pick or slice a lock: Dexterity or Intelligence, with a security or slicer's kit (proficiency
  // when trained with it); a spike for that kit rerolls a failed check (Security spike, Computer spike)
  // (2026-12-24) The party's figure on the map acts it out: the motion-captured pick-up for what it takes, a hand put to what it works (a lock, a console): limbs.ts
  const actOut = (clip: string) => void (partyMotion.current.clip = { name: clip, at: nowSeconds(), loop: false });
  const lockKit = () => (character.equipment ?? []).find((n: string) => /^(security kit|slicer's kit)$/i.test(n)) as string | undefined;

  // Locks, searches, loot and gathering (components/Play/Breaking.tsx)
  const {
    explore, unlock, breakIn, revealHidden, harvest, takeLoot, openLock,
  } = useBreaking({
    world, here, clockNow: (...a) => clockNow(...a), saveCampaign, lockKit, slipped, latestWorld, abilityCheck,
    trainedWith: (...a) => trainedWith(...a), cancelledCheck, afterHours, actOut, carries, character, gearOf: (...a) => gearOf(...a), saveCharacter,
    consume: (...a) => consume(...a), setExploring, hostiles, unseen, toolRoll: (...a) => toolRoll(...a), pass,
  });

  const level = Number(character?.level) || 1;
  const klass = getClassById(character?.class ?? "");
  const knownPowers: any[] = [...(character?.forcePowers ?? []), ...(character?.techPowers ?? [])].filter((power) => power?.name);
  const dead = (character?.conditions ?? []).includes("Dead");

  // The people of the district the party is in (shared logic "The people in a district"): an
  // encounter now and then, and a master who teaches the path of powers the character lacks
  const districtHere = world && hereId ? districtAt(world, hereId) : undefined;
  const learner: Learner = {
    level,
    credits: character?.credits ?? 0,
    force: (character?.forcePowers ?? []).length > 0 || castingKind(character) === "Force",
    tech: (character?.techPowers ?? []).length > 0 || castingKind(character) === "Tech",
    forceAlign: forceAlignOf(character?.forceAlignment) !== "None" ? forceAlignOf(character?.forceAlignment) : /good/i.test(character?.alignment ?? "") ? "Light" : /evil/i.test(character?.alignment ?? "") ? "Dark" : "None",
    leaning: leaningOf(character?.forceAlignment, character?.skillProficiencies ?? [], character?.abilityScores ?? {}),
    known: knownPowers.map((p) => p.name),
  };

  // Weapon Masters (house rule, shared/logic "Weapon Masters"): the star systems and settlements been to are logged; the trail's people
  // are placed as their places are mapped, its objectives ticked and its trials begun at their levels
  const training: TrainingLog | undefined = (character?.playState as any)?.training;
  useEffect(() => {
    if (!world || !hereId || !character || inCombat) return;
    const noted = noteTravel(training, world, hereId, level);
    const log = noted ?? training;
    if (!log) return;
    const result = advanceTraining(world, log, hereId, level);
    if (!noted && !result.changed) return;
    if (result.world !== world) saveCampaign({ galaxyMap: result.world });
    patchPlay({ training: result.log });
    for (const quest of result.finished) toast.success(`Quest complete: ${quest.title}.`);
    // What each trial passed gives (house rule): a weapon type at the second and fifth; a school of powers opened a level further each
    // time, and one who cannot cast that kind of power is taught by the Master (shared/logic schoolTeaching)
    const taught: Record<"forcePowers" | "techPowers", any[]> = { forcePowers: [], techPowers: [] };
    let points = 0;
    for (const g of result.gained) {
      const name = subjectName(g.kind);
      if (g.slot === "weapon") {
        if (g.stage === 2) toast.success(`You are now proficient with ${name} (taught by a Master: house rule).`);
        if (g.stage === 5) toast.success(`You are now a master of ${name} (house rule: +${MASTERY_ATTACK} to attack with them, exotic ones too).`);
        continue;
      }
      const tech = g.kind === "tech";
      const caster = castingKind(character);
      toast.success(`${g.stage === 5 ? "Mastered" : "Trial passed"}: ${name} can be learned to ${g.stage + 4}th level (house rule).`);
      if (caster === (tech ? "Tech" : "Force")) continue;
      const castMod = Math.max(...(tech ? ["intelligence"] : ["wisdom", "charisma"]).map((a) => modifier(character.abilityScores?.[a])));
      const known = [...knownPowers.map((p) => p.name), ...taught.forcePowers.map((p) => p.name), ...taught.techPowers.map((p) => p.name)];
      const lesson = schoolTeaching(g.kind as PowerSchool, g.stage, { level, known }, `${g.seed}|${g.stage}`, castMod);
      const key = tech ? "techPowers" : "forcePowers";
      taught[key].push(...lesson.powers.map((row) => ({
        id: row.id, name: row.name, level: row.level, castingTime: row.castingPeriodText ?? row.castingPeriod ?? "", range: row.range ?? "", duration: row.duration ?? "",
        concentration: !!row.concentration, ...(tech ? {} : { forceAlignment: row.forceAlignment }), description: row.description ?? "", higherLevelDescription: row.higherLevelDescription, source: row.contentSource,
      })));
      points += lesson.points;
      if (lesson.powers.length) toast.success(`The Master teaches you ${lesson.powers.map((p) => p.name).join(" and ")}${lesson.points ? `, and ${lesson.points} points to cast with` : ""}.`);
    }
    const changes: Record<string, any> = {};
    for (const key of ["forcePowers", "techPowers"] as const) if (taught[key].length) changes[key] = [...(character[key] ?? []), ...taught[key]];
    if (points) {
      changes.maxForcePoints = (character.maxForcePoints ?? 0) + points;
      changes.currentForcePoints = (character.currentForcePoints ?? 0) + points;
      lastSavedPoints.current = changes.currentForcePoints;
    }
    if (Object.keys(changes).length) saveCharacter(changes);
  }, [world, hereId, level, JSON.stringify(training ?? null), inCombat]);

  // The character's figure on the map: their species, and a lit blade for one who uses the Force
  // (red on the dark side)
  useEffect(() => {
    usePartyLook.getState().set({ species: character?.species, name: character?.name, force: learner.force, blade: learner.forceAlign === "Dark" ? "#ff4040" : (character?.name?.length ?? 0) % 2 ? "#6ef08a" : "#7fe3ff", gear: character ? figureGearOf(character) : undefined, forms: character ? [...Object.keys(FORM_STYLE), "Teras Kasi", "Echani"].filter((f) => JSON.stringify(character).includes(f)) : [] });
  }, [character?.species, character?.name, learner.force, learner.forceAlign, JSON.stringify(character?.equipment ?? []), JSON.stringify(character?.armor ?? null)]);
  const encounterHere = world?.encounter && districtHere?.id === world.encounter.districtId ? world.encounter : null;
  // A gang is on the party once it has them surrounded (or has had time enough to: it is never left out of reach)
  const gangReady = encounterHere?.kind === "robbery" && (encounterHere.phase === "surround" || (encounterHere.phase === "ambush" && clockMinutes - encounterHere.begun >= 12));
  useEffect(() => {
    if (!world || !character || inCombat || dead || exploring) return;
    const open = world.encounter;
    // Walking out of the district leaves the encounter behind (and one from before encounters were people on the map has no phase)
    if (open && (!open.phase || districtHere?.id !== open.districtId)) return void saveCampaign({ galaxyMap: { ...world, encounter: undefined } });
    if (open || !districtHere || !hereId || noEncounters()) return;
    // Someone comes up to the party only on the street (not indoors), and a few hours after the last had its say
    if (world.areas[hereId]?.kind !== "building" || clockMinutes < (world.encounterNext ?? 0)) return;
    const hour = Math.floor(hourOf(clockMinutes));
    const faction = factionAt(world, districtHere.settlementId) ?? "";
    const building = trailOf(world, hereId).find((a) => a.kind === "building");
    const rolled = rollEncounter(world, districtHere, dayOf(clockMinutes), hour, learner, standing.renown[faction] ?? 0, building?.id ?? "");
    if (rolled && rolled.id !== world.encounterSeen) {
      saveCampaign({ galaxyMap: { ...world, encounter: { ...rolled, begun: clockMinutes }, encounterSeen: rolled.id } });
      toast.info(rolled.kind === "master" ? "Someone is making their way through the street toward you." : "A figure is coming up the street toward you.");
    }
  }, [hereId, here?.kind, Math.floor(hourOf(clockMinutes)), world?.encounter?.id, inCombat, dead, exploring, character?.credits]);
  // A day passes: grudges cool and the rested and the "dead" get up
  useEffect(() => {
    const current = latestWorld();
    if (!current?.nemeses) return;
    const out = tickNemeses(current.nemeses, clockNow());
    if (out.state === current.nemeses) return;
    saveCampaign({ galaxyMap: { ...current, nemeses: out.state } });
    sayNemesis(out.events);
  }, [dayOf(clockMinutes)]);

  // What the character fights with: the weapons carried (see carriedWeapons), a species' natural
  // weapon when unarmed, and the powers known with the caster's numbers for each
  // A saved power has its name, level and text; its range, duration and concentration are looked up
  const { data: powerRows } = useQuery<any>({
    queryKey: ["power-facts"],
    queryFn: () => fetch("/api/sw5e/powers?fields=name,range,duration,concentration,castingPeriodText&limit=1000").then((r) => r.json()),
    enabled: knownPowers.length > 0,
    staleTime: Infinity,
  });
  const powerFacts = (name: string) => (Array.isArray(powerRows) ? powerRows : powerRows?.items ?? []).find((p: any) => p.name === name);
  const rangeFeet = powerRangeFeet;
  // After a fight: the rounds fired come out of the pack, and the weapon keeps what is left in it
  const settleAmmo = (after: { weapon: string; left: number; round?: string; spent: Record<string, number> } | null | undefined) => {
    if (!after) return;
    setTimeout(() => {
      const current = queryClient.getQueryData<any>(["game-character", gameCharacterId]);
      if (!current) return;
      const equipment = [...((current.equipment ?? []) as string[])];
      for (const [name, n] of Object.entries(after.spent)) for (let i = 0; i < n; i++) {
        const at = equipment.indexOf(name);
        if (at >= 0) equipment.splice(at, 1);
      }
      saveCharacter({ equipment, playState: { ...(current.playState ?? {}), loads: { ...(current.playState?.loads ?? {}), [after.weapon]: { left: after.left, round: after.round } } } });
    }, 2500);
  };
  // The character as a fight takes them: in the dark without a light or darkvision, effectively blinded (Player's Handbook, Vision and
  // Light); a sealed suit's speed, resistances and immunities (Expanded Content, Environmental Suits)
  const fighterNow = () => {
    const dark = exposures.find((e) => e.hazard === "dark" && !e.safe);
    return dark ? { ...character, conditions: Array.from(new Set([...(character.conditions ?? []), "Blinded"])) } : character;
  };
  // A shooter bout waiting for the party to stand on the floor, and where the party signed up
  const pitPending = useRef<any[] | null>(null);
  const pitFrom = useRef<string | null>(null);
  // (ridden down in the saddle: the riders after the party are on beasts of the same kind, house rule: a speeder would have it at once)
  const chasedOn = (ride: Ride) => ((b) => b && mountModel(b.name, b.speed))(beasts.find((b) => b.id === ride.mountId));

  // Once they attack, the fight begins by itself (once for each time the party walks into it)
  const autoFought = useRef<string | null>(null);
  const partyStoodAt = usePartySpot((s) => s.areaId);
  useEffect(() => {
    const p = roadPending.current;
    if (!p || !here || here.id === p.from || partyStoodAt !== here.id || inCombat) return;
    roadPending.current = null;
    fightArea.current = null;
    fightAreas.current = [];
    roadFightRef.current = { riders: p.riders, who: p.who };
    if (!fightAroundParty(p.riders.map((o, i) => ({ ...foe(o, o.id, o.name), gang: "road", leader: i === 0 })))) roadFightRef.current = null;
  }, [partyStoodAt, here?.id, inCombat]);
  // A pit bout of the shooter mode begins once the party stands on the arena floor (openPit, launchBout)
  useEffect(() => {
    if (pitPending.current && here && partyStoodAt === here.id && !inCombat) startPitBout();
  }, [partyStoodAt, here?.id, inCombat]);
  // In the shooter mode the party can open fire first: X (the fire key of a fight) with hostiles here and no fight on begins one, as the Fight button does
  // (an unnoticed party strikes with surprise)
  useEffect(() => {
    if (playMode !== "shooter") return;
    const h = (e: KeyboardEvent) => {
      if (e.code !== "KeyX" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || /^(input|textarea|select)$/i.test((e.target as HTMLElement)?.tagName ?? "") || (e.target as HTMLElement)?.closest?.("[role=dialog]")) return;
      if (!here || !character || !hostiles.length || useCombat.getState().inCombat || dead || character.currentHp <= 0 || partyStoodAt !== here.id) return;
      autoFought.current = here.id;
      fight();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });
  useEffect(() => {
    if (autoFought.current && autoFought.current !== here?.id) autoFought.current = null;
    // (the shooter mode has no "talk them round" step to wait for: once their weapons are out, it is a fight)
    const engaged = playMode === "shooter" ? alert >= ALERT.confronting : alert === ALERT.attacking;
    // (a real-time fight is played on the map, so it waits until the map has the party standing in the place)
    if (playMode === "shooter" && partyStoodAt !== here?.id) return;
    if (!here || !character || !engaged || !hostiles.length || inCombat || dead || character.currentHp <= 0 || autoFought.current === here.id) return;
    autoFought.current = here.id;
    toast.error("They attack!");
    fight();
  }, [here?.id, alert, hostiles.length, !!character, playMode, partyStoodAt]);

  // A theft nobody saw is found when the shopkeeper counts the stock before closing (see noteTheft in shared logic): then the report goes in
  useEffect(() => {
    if (!world?.discoveries?.some((d) => d.due <= clockMinutes)) return;
    const found = advanceDiscoveries(world, clockMinutes);
    if (found !== world) saveCampaign({ galaxyMap: found });
  }, [clockMinutes, world?.discoveries?.length]);

  // The search walks the district (see advanceSearch in shared logic): its squads move a room every
  // couple of minutes, question the people they pass, and where one walks in on the party it rolls to
  // stay hidden. Found, the squad stands there hostile and the fight begins by itself.
  const searching = useRef(false);
  useEffect(() => {
    if (!world || !here || !pursuit?.pursuit.squads?.length || inCombat || dead || searching.current || !character || character.currentHp <= 0) return;
    searching.current = true;
    const jammed = (character.playState?.jammerUntil ?? 0) > clockNow();
    const run = async () => {
      let current: World = world;
      for (let i = 0; i < 20; i++) {
        const step = advanceSearch(current, clockNow(), { area: here.id, jammed });
        if (step.world !== current) {
          current = step.world;
          saveCampaign({ galaxyMap: current });
        }
        if (!step.sighted) break;
        const { squad, area, dc } = step.sighted;
        // (the shooter mode makes no Stealth check, not even a passive one: a passive 10 + bonus always met the DC of 10, and the squad
        // "walked in" unseen again and again. There the squad stands at the way in for the minutes it searches the room, as watchers of the
        // notice loop with the DC as their passive Perception (a sheltered party is harder to find): seen, they close in; not, they move on)
        if (playMode === "shooter") {
          if (!searchers.current.some((s) => s.squad.id === squad.id)) {
            searchers.current = [...searchers.current, { squad, area, perception: dc, until: performance.now() + SQUAD_SEARCH_MS }];
            toast.warning(`${squad.count} ${squad.heavy ? "troopers" : "constables"} come in to search ${world.areas[area]?.name ?? "the place"}: keep out of their sight.`);
          }
          continue;
        }
        const check = stealthRoll();
        if (check.total >= dc) {
          toast.success(`${squad.count} ${squad.heavy ? "troopers" : "constables"} walk in (Stealth ${check.total} against ${dc}): you keep out of their sight.`);
          continue;
        }
        const block = await lawBlock(squad.heavy || pursuit.pursuit.cartel ? "trooper" : "officer-junior");
        if (!block) break;
        toast.error(`${squad.count} ${squad.heavy ? "troopers" : "constables"} spot you (Stealth ${check.total} against ${dc}): they close in.`);
        current = engageOfficers(retireSquad(current, squad.id), area, block, clockNow(), squad.count);
        saveCampaign({ galaxyMap: current });
        break;
      }
    };
    run().finally(() => {
      searching.current = false;
    });
  }, [clockMinutes, here?.id, pursuit?.pursuit.squads?.length, inCombat, !!character]);

  // ---- The shooter's watchers (2026-11-15, the user: no tabletop checks in the shooter; Skyrim's eye) ----
  // Who could notice the party where it is, each with its awareness (shooter.ts stepNotice), run ten times a second while the shooter is not
  // fighting: the hostiles here who have not seen it yet (full, they have: the fight begins), the lawmen in sight (full, a crime done under
  // their eyes is seen), a search squad standing in the way in (full, they close in), and the people of the place (a theft from a shop is seen
  // by its keeper). Out of the shooter it does nothing: the tabletop rolls.
  // (a squad searches the room the party is in for 12 real seconds (house rule): the map's clock runs a minute a second, so its own two minutes
  // a room would be gone before anyone could hide or be seen)
  const SQUAD_SEARCH_MS = 12000;
  const searchers = useRef<{ squad: Squad; area: string; perception: number; until: number }[]>([]);
  const noticeLevels = useRef<Record<string, number>>({});
  const noticeKinds = useRef<Record<string, "hostile" | "law" | "squad" | "people">>({});
  const noticeNames = useRef<Record<string, string>>({});
  const noticeArea = useRef<string | null>(null);
  const noticeTick = useRef<() => void>(() => {});
  // The most aware watcher of these kinds, and their name
  const mostAware = (kinds: ("hostile" | "law" | "squad" | "people")[]) => {
    let best = { level: 0, id: "" };
    for (const [id, level] of Object.entries(noticeLevels.current)) if (kinds.includes(noticeKinds.current[id]) && level > best.level) best = { level, id };
    return { level: best.level, who: noticeNames.current[best.id] };
  };
  const engagingSquad = useRef(false);
  const hiddenFound = useRef<{ area: string; done: boolean; since: number }>({ area: "", done: false, since: 0 });
  noticeTick.current = () => {
    // (the map has the party standing in this place: what it draws is where the watchers are)
    if (playMode !== "shooter" || !world || !here || !character || inCombat || dead || character.currentHp <= 0 || useShoot.getState().session || partyLive.area !== here.id || useWarmup.getState().total > 0) {
      if (useNotice.getState().show) useNotice.setState({ level: 0, show: false, who: undefined });
      return;
    }
    // (a new place: nobody there has been watching the party yet; squads searching elsewhere are left behind)
    if (noticeArea.current !== here.id) {
      noticeArea.current = here.id;
      noticeLevels.current = {};
      searchers.current = searchers.current.filter((s) => s.area === here.id);
    }
    const now = clockNow();
    searchers.current = searchers.current.filter((s) => s.until > performance.now());
    const layout = here.layout;
    const origin = layout ? { x: layout.x, y: layout.y } : { x: 0, y: 0 };
    const party = { x: partyLive.x, y: partyLive.y };
    // What is hidden is seen by walking near it (the shooter's search, house rule): within 1.5 squares, and half a square farther for each
    // point the passive Perception is over the search's DC (12 + the danger), to 6; and once the party has looked round the place for 20
    // seconds with its passive Perception at the DC, all of it (the hidden ways, which stand nowhere on the map, too)
    if (hiddenFound.current.area !== here.id) hiddenFound.current = { area: here.id, done: false, since: performance.now() };
    if (!hiddenFound.current.done && !hostiles.length) {
      const looks = 10 + modifier(character.abilityScores?.wisdom) + (skilled("perception") ? proficiency : 0) - (12 + here.danger);
      const reach = Math.max(1.5, Math.min(6, 1.5 + looks * 0.5));
      const loose = new Set(trapsIn(here, false).map((t) => t.id));
      const spots = (layout?.assets ?? []).filter((a) => (a.kind === "loot" && here.loot.some((c) => c.id === a.ref && c.hidden)) || (a.kind === "secret" && !!here.secretEntry && !here.secretEntry.found) || loose.has(a.id));
      const near = spots.some((a) => Math.hypot(a.x + origin.x - party.x, a.y + origin.y - party.y) <= reach);
      const looked = looks >= 0 && performance.now() - hiddenFound.current.since > 20000;
      if (near || looked) {
        hiddenFound.current.done = true;
        revealHidden(true);
      }
    }
    // Where someone of the place stands: as the map draws them (the room the party is in), else their square in the plan, else a little off
    const placed = (o: Occupant, far = 6) => {
      const asset = layout?.assets.find((a) => a.kind === "npc" && a.ref === o.id);
      const live = asset ? whereNow(asset.id) : undefined;
      const sq = live ?? (asset ? { x: asset.x, y: asset.y } : undefined);
      return sq ? { x: sq.x + origin.x, y: sq.y + origin.y, face: asset ? facingNow(asset.id) : undefined } : { x: party.x + far, y: party.y, face: undefined };
    };
    // (the alarm up through the building: +5, as watchDC)
    const alarm = !!(here.kind === "room" && here.parentId && world.areas[here.parentId]?.alarm);
    const watchers: Watcher[] = [];
    const kinds: Record<string, "hostile" | "law" | "squad" | "people"> = {};
    const names: Record<string, string> = {};
    const add = (id: string, kind: "hostile" | "law" | "squad" | "people", name: string, w: Omit<Watcher, "id">) => {
      watchers.push({ id, ...w });
      kinds[id] = kind;
      names[id] = name;
    };
    if (hostiles.length && !allowed && alert < ALERT.confronting) {
      for (const o of watchersOf(here)) add(`h:${o.id}`, "hostile", o.name, { ...placed(o), perception: 10 + (o.saves?.wisdom ?? 0) + (alarm ? 5 : 0) });
      for (const r of exposedRooms(world, here.id)) for (const o of watchersOf(r)) add(`h:${o.id}`, "hostile", o.name, { x: party.x + 8, y: party.y, perception: 10 + (o.saves?.wisdom ?? 0) });
    }
    const live = withPresence(latestWorld() ?? world, now);
    for (const o of lawmenAt(live, here.id)) add(`l:${o.id}`, "law", o.name, { ...placed(o, 5), perception: 10 + (o.saves?.wisdom ?? 0) + (alarm ? 5 : 0) });
    for (const o of here.occupants.filter(isCivilian)) add(`p:${o.id}`, "people", o.name, { ...placed(o), perception: 10 + (o.saves?.wisdom ?? 0) });
    const door = layout?.assets.find((a) => a.kind === "door");
    for (const s of searchers.current) add(`s:${s.squad.id}`, "squad", `the ${s.squad.heavy ? "troopers" : "constables"}`, { ...(door ? { x: door.x + origin.x, y: door.y + origin.y } : { x: party.x + 5, y: party.y }), perception: s.perception });
    const pm = partyMotion.current;
    const hour = Math.floor(now / 60) % 24;
    const outdoors = !layout || openAir(here);
    const sneaker: Sneaker = { x: party.x, y: party.y, speed: partyLive.speed, posture: pm.posture, air: pm.air, stealth: stealthBonus(), edge: stealthEdge(), dark: outdoors && (hour < 6 || hour >= 20) };
    const before = noticeLevels.current;
    noticeLevels.current = stepNotice(before, watchers, sneaker, 0.1);
    noticeKinds.current = kinds;
    noticeNames.current = names;
    // Those who have just seen the party act on it
    for (const [id, level] of Object.entries(noticeLevels.current)) {
      if (level < 1 || (before[id] ?? 0) >= 1) continue;
      if (kinds[id] === "hostile") {
        toast.error(`${names[id]} sees you!`);
        setWatch(ALERT.confronting);
      } else if (kinds[id] === "squad" && !engagingSquad.current) {
        const s = searchers.current.find((x) => `s:${x.squad.id}` === id);
        if (!s) continue;
        engagingSquad.current = true;
        searchers.current = searchers.current.filter((x) => x !== s);
        void lawBlock(s.squad.heavy || pursuit?.pursuit.cartel ? "trooper" : "officer-junior").then((block) => {
          const base = latestWorld();
          if (!block || !base) return;
          toast.error(`${s.squad.count} ${s.squad.heavy ? "troopers" : "constables"} spot you: they close in.`);
          saveCampaign({ galaxyMap: engageOfficers(retireSquad(base, s.squad.id), s.area, block, clockNow(), s.squad.count) });
        }).finally(() => { engagingSquad.current = false; });
      }
    }
    // The eye: shown while sneaking (crouched, prone, or moving quietly) and whenever a hostile or a search squad is looking
    const danger = mostAware(["hostile", "squad"]);
    const all = mostAware(["hostile", "squad", "law", "people"]);
    const quiet = pm.posture === 1 || pm.posture === 2 || sneaking;
    const shown = quiet ? all : danger;
    const show = quiet ? watchers.length > 0 : danger.level > 0.02;
    const cur = useNotice.getState();
    if (cur.show !== show || Math.abs(cur.level - shown.level) > 0.01 || cur.who !== shown.who) useNotice.setState({ level: shown.level, who: shown.who, show });
  };
  useEffect(() => {
    if (playMode !== "shooter") return;
    const timer = setInterval(() => noticeTick.current(), 100);
    return () => {
      clearInterval(timer);
      useNotice.setState({ level: 0, show: false, who: undefined });
    };
  }, [playMode]);
  // Doing something not meant to be seen, in the shooter: seen if any of these watchers is looking at the party now (over `caution`); those who
  // see it have seen the party (their awareness is full)
  const seenDoing = (kinds: ("hostile" | "law" | "squad" | "people")[]): string | undefined => {
    const looking = Object.entries(noticeLevels.current).filter(([id, level]) => kinds.includes(noticeKinds.current[id]) && level >= NOTICE.caution);
    for (const [id] of looking) noticeLevels.current[id] = 1;
    return looking.length ? noticeNames.current[looking.sort((a, b) => b[1] - a[1])[0][0]] ?? "someone" : undefined;
  };

  // How a fight ended, whichever way it did. The fallen leave the area and their gear stays
  // behind; those still standing keep the hit points they have, so that leaving, being knocked
  // out or dying does not give the enemy their strength back. Won: the room is clear. Stable: the
  // character comes to hours later with 1 hit point, back where they came from. Dead: dead.
  // (2026-11-16) Another member began a fight where this one stands (a co-op game in the shooter): this screen joins it, as the Fight button would
  const fightOn = useCoop((s) => s.fightOn);
  useEffect(() => {
    if (!fightOn || playMode !== "shooter" || inCombat || fightOn.area !== hereId || Date.now() - fightOn.at > 15000) return;
    fight();
  }, [fightOn?.at]);
  // (2026-12-28) The shared tabletop fight (server/coop.ts "The shared tabletop fight"). This screen hosts one when a tabletop fight begins here while another
  // member stands in this place: it is sent as it stands after each change (at most ten times a second), a member who sits in is put in it (sitIn), their
  // commands are played on their turn (playFor), a seat that leaves is taken out, a seated member who is down has their turn passed. Or this screen sits in
  // one that another member began here, as the shooter's shared fight is joined: its character goes over as a fighter, the fight it is sent is shown, what
  // the player does is sent (seatAt), and at the end it settles only its own character (as a guest of the world).
  const seated = useRef(false);
  const tableArea = useRef<string | null>(null);
  useEffect(() => {
    if (!inCombat && tableArea.current) {
      sendTableState(tableArea.current, tableState());
      endTable(tableArea.current, useCombat.getState().outcome ?? "over");
      tableArea.current = null;
      return;
    }
    if (!inCombat || realtime || playMode === "shooter" || seated.current || tableArea.current || !hereId || !coopActive()) return;
    if (!coopOthers().some((m) => m.connected && m.areaId === hereId)) return;
    tableArea.current = hereId;
    openTable(hereId, tableState());
  }, [inCombat, realtime]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = useCombat.subscribe(() => {
      if (!tableArea.current || timer) return;
      timer = setTimeout(() => {
        timer = null;
        const s = useCombat.getState();
        if (tableArea.current) sendTableState(tableArea.current, tableState());
        const now = s.combatants[s.currentTurn];
        if (s.inCombat && !s.pending && now?.member && now.hp <= 0) s.nextTurn();
      }, 100);
    });
    tableBus.onJoin = (from, _name, fighter) => { if (tableArea.current && fighter && typeof fighter === "object") useCombat.getState().sitIn(from, fighter as Combatant); };
    tableBus.onCmd = (from, name, args) => { if (tableArea.current) useCombat.getState().playFor(from, name, args); };
    tableBus.onLeave = (from) => useCombat.getState().standUp(from);
    return () => { stop(); if (timer) clearTimeout(timer); tableBus.onJoin = tableBus.onCmd = tableBus.onLeave = undefined; };
  }, []);
  const tableOn = useCoop((s) => s.tableOn);
  useEffect(() => {
    if (!tableOn || !character || playMode === "shooter" || inCombat || tableOn.area !== hereId || Date.now() - tableOn.at > 15000) return;
    const me = useCoop.getState().me;
    if (!me) return;
    const area = tableOn.area;
    seated.current = true;
    fightBegun.current = true;
    seatAt((name, args) => tableCommand(area, name, args), me);
    // (the host's last state may already be over, or emptied by the host leaving the fight: the end is this screen's own, with the outcome for its character
    // as it last stood)
    let last: Combatant | undefined;
    tableBus.onState = (state) => {
      const s = state as { inCombat?: boolean; combatants?: Combatant[] } | null;
      if (!s || typeof s !== "object" || !s.combatants?.length) return;
      showTable(s.inCombat === false ? { ...s, inCombat: true, outcome: null } : s);
      last = useCombat.getState().combatants.find(isMine) ?? last;
    };
    tableBus.onEnd = (result) => {
      const mine = useCombat.getState().combatants.find(isMine) ?? last;
      seatAt(null);
      tableBus.onState = tableBus.onEnd = undefined;
      useCombat.setState({ inCombat: false, outcome: !mine || mine.hp <= 0 ? "stable" : result === "victory" ? "victory" : "left" });
      seated.current = false;
    };
    joinTable(area, playerFighter(fighterNow() as any, combatKit() as Partial<Combatant>));
    toast.info(`You join ${tableOn.name || "another player"}'s fight.`);
  }, [tableOn?.at]);
  const outcome = useCombat((state) => state.outcome);
  useEffect(() => {
    if (inCombat || !outcome || !character || !fightBegun.current) return;
    fightBegun.current = false;
    // (a member who joined another's co-op fight settles only their own character: the world is the one who began it's to write)
    const guest = !!useShoot.getState().last?.guest || seated.current;
    const pit = pitBout.current;
    pitBout.current = false;
    // (a fight that is over may be begun again where the party stands: "They attack" must not stay spent for the room)
    autoFought.current = null;
    // The first attack's advantage from a rest aboard is spent with the fight
    if (play.firstAttack) setTimeout(() => patchPlay({ firstAttack: undefined }), 1500);
    // The rounds fired are gone from the pack; the weapon keeps its load
    {
      const fighters = useCombat.getState();
      const me = fighters.combatants.find(isMine);
      settleAmmo(me?.ammo ? { weapon: me.ammo.weapon, left: me.ammo.left, round: me.ammo.round, spent: me.spentAmmo ?? {} } : fighters.ammoAfter);
    }
    // What the item belt used in a shooter fight is gone from the pack: one of an item, or one use of a kit (a traumakit's five, an
    // extinguisher's); a substance taken runs its high and low as on the tabletop; an antidote guards for the hour
    const shotUsed = useShoot.getState().last?.used ?? {};
    {
      useShoot.setState({ last: null });
      if (Object.keys(shotUsed).length) {
        setTimeout(() => {
          const current = queryClient.getQueryData<any>(["game-character", gameCharacterId]);
          if (!current) return;
          const equipment = [...((current.equipment ?? []) as string[])];
          const charges: Record<string, number> = { ...(current.playState?.charges ?? {}) };
          let state: PlayState = { ...(current.playState ?? {}), charges };
          let changes: Record<string, any> = {};
          // (what an item does once a rest, or a number of times, is counted in the feature uses until a short or long rest, not taken from
          // the pack: fightWithItems's restGear, the belt's `rest`)
          const featureUses: Record<string, number> = { ...(current.playState?.featureUses ?? {}) };
          for (const [name, n] of Object.entries(shotUsed)) {
            // (a class feature used on the belt: its pool's uses, as the turn-based fight counts them)
            if (name.startsWith("feature:")) {
              const pool = name.slice("feature:".length);
              featureUses[pool] = (featureUses[pool] ?? 0) + n;
              delete shotUsed[name];
              continue;
            }
            const rest = restGear.current[name] ?? (/subroutine$/i.test(name) ? "long" : undefined);
            if (!rest) continue;
            const key = `${rest === "short" ? "item~" : "item:"}${/subroutine$/i.test(name) ? "Subroutines" : name}`;
            featureUses[key] = (featureUses[key] ?? 0) + n;
            delete shotUsed[name];
          }
          state = { ...state, featureUses };
          for (const [name, n] of Object.entries(shotUsed)) for (let i = 0; i < n; i++) {
            const use = gearOf(name);
            const uses = use && "uses" in use ? use.uses : undefined;
            if (uses && uses > 1 && (charges[name] ?? 0) + 1 < uses) { charges[name] = (charges[name] ?? 0) + 1; continue; }
            if (uses && uses > 1) charges[name] = 0;
            const at = equipment.indexOf(name);
            if (at >= 0) equipment.splice(at, 1);
            // (and from what the pit's winnings are added to, so the next bout's banking does not give them back)
            const was = pitBase.current.equipment.indexOf(name);
            if (was >= 0) pitBase.current.equipment.splice(was, 1);
            if (use?.kind === "substance") {
              const taken = takeSubstance(name, use, state);
              state = taken.state;
              changes = { ...changes, ...taken.changes };
            } else if (use?.kind === "antidote") state = { ...state, protectedUntil: clockNow() + 60 };
          }
          saveCharacter({ ...changes, equipment, playState: state });
        }, 2600);
      }
    }
    // Mines not set off are picked up again (house rule), the paired ones still paired
    {
      const left = useCombat.getState().mines;
      if (left.length) {
        setTimeout(() => {
          const current = queryClient.getQueryData<any>(["game-character", gameCharacterId]);
          if (!current) return;
          saveCharacter({
            equipment: [...((current.equipment ?? []) as string[]), ...left.map((m) => m.label)],
            playState: { ...(current.playState ?? {}), paired: [...(current.playState?.paired ?? []), ...left.filter((m) => m.paired).map((m) => m.label)] },
          });
          toast.info(`You pick up the ${left.map((m) => m.label.toLowerCase()).join(" and ")} that did not go off.`);
        }, 3000);
        useCombat.setState({ mines: [] });
      }
    }
    const areaId = fightArea.current;
    const areaIds = fightAreas.current.length ? [...fightAreas.current] : areaId ? [areaId] : [];
    fightArea.current = null;
    fightAreas.current = [];
    let slain = 0;
    let xp = 0;
    let fallenKind = false;
    const fightNow = useCombat.getState();
    // A gang fought in an alley: those struck down are worth their experience; their boss's purse is the party's, and the
    // alley is open again. Left alone (the fight left), the gang is still there; left for dead, the gang takes its toll.
    const gang = gangFight.current;
    gangFight.current = null;
    // Riders of an ambush on the road: those struck down are worth their experience, and what they carried is the party's
    const road = roadFightRef.current;
    roadFightRef.current = null;
    if (road) {
      const down = fightNow.combatants.filter((c) => c.gang === "road" && c.hp <= 0 && !c.fled);
      xp += down.reduce((sum, c) => sum + (road.riders.find((o) => o.id === String(c.id))?.xp ?? 0), 0);
      if (outcome === "victory") {
        saveCharacter({ credits: (character.credits ?? 0) + gangPurse(level) });
        toast.success(`The ${road.who} are beaten off. Their leader's purse is yours: ${gangPurse(level)} credits.`);
      }
    }
    if (gang?.gang) {
      const down = fightNow.combatants.filter((c) => c.gang === gang.id && c.hp <= 0 && !c.fled);
      xp += down.reduce((sum, c) => sum + (gang.gang!.find((o) => o.id === String(c.id))?.xp ?? 0), 0);
      const current = latestWorld();
      if (outcome === "victory" && current) {
        saveCharacter({ credits: (character.credits ?? 0) + gangPurse(level) });
        saveCampaign({ galaxyMap: closeEncounter(current) });
        toast.success(`The gang is broken. The boss's purse is yours: ${gangPurse(level)} credits.`);
      } else if (outcome === "stable" && current) {
        saveCharacter({ credits: Math.max(0, (character.credits ?? 0) - tollOf(character.credits ?? 0)) });
        saveCampaign({ galaxyMap: closeEncounter(current) });
      }
    }
    if (areaId && world?.areas[areaId]) {
      const area = world.areas[areaId];
      const fight = useCombat.getState();
      const remaining = fight.combatants.length ? fight.combatants.filter((c) => !onPartySide(c)).map((c) => ({ id: c.id, hp: c.hp })) : fight.remains;
      // Each area whose hostiles joined the fight is written back (the street's and the roofs')
      let galaxyMap: World = world;
      for (const id of areaIds) {
        const part = galaxyMap.areas[id];
        if (!part) continue;
        const { occupants, gear, remains, kept, slain: down, xp: earned, people, changed } = afterFight(part, remaining, (n) => {
          const f = factsOf(n);
          return f?.equipmentCategory === "Weapon" ? { name: n, properties: (f as any).properties } : undefined;
        });
        slain += down;
        xp += earned;
        fallenKind ||= people;
        // (a co-op guest takes the experience: house rule, each member the whole of it; the world is written by the one who began the fight)
        if (guest || !changed) continue;
        const carcasses = remains.map((r, i) => makeRemains(`n-${Date.now().toString(36)}-${id}-${i}`, r.name, r.cr, r.count));
        const loot = [...(gear.length ? [...part.loot, { id: `l-${Date.now().toString(36)}-${id}`, name: "Gear of the fallen", kind: "remains", credits: 0, items: gear }] : part.loot), ...carcasses];
        // Their places on the plan: one for each still standing
        const layout = part.layout && {
          ...part.layout,
          assets: part.layout.assets.filter((a) => {
            if (a.kind !== "npc" || !kept.has(a.ref ?? "")) return true;
            const left = kept.get(a.ref!)!;
            kept.set(a.ref!, left - 1);
            return left > 0;
          }),
        };
        const placed = layout && carcasses.reduce((l, c) => withCacheAsset({ id, layout: l }, c) ?? l, layout);
        galaxyMap = updateArea(galaxyMap, id, { occupants, loot, ...(placed ? { layout: placed } : {}) }).world;
      }
      // Furniture a power moved in the fight stays where it was put
      if (!guest) for (const id of areaIds) {
        const part = galaxyMap.areas[id];
        if (!part?.layout) continue;
        const moves: Record<string, { x: number; y: number }> = {};
        for (const a of fightNow.arena.assets) {
          const was = part.layout.assets.find((x) => x.id === a.id);
          if (was?.kind === "furniture" && (was.x !== a.x || was.y !== a.y)) moves[a.id] = { x: a.x, y: a.y };
        }
        if (Object.keys(moves).length) galaxyMap = moveRoomAssets(galaxyMap, id, moves);
      }
      if (galaxyMap !== world) saveCampaign({ galaxyMap });
      // The families of the named people the party killed hear of it, each by the strength of the tie (shared/logic/relations.ts)
      let regarded: Standing = standing;
      const mourned: string[] = [];
      for (const id of areaIds) {
        const after = new Set((galaxyMap.areas[id]?.occupants ?? []).map((o) => o.id));
        for (const o of world.areas[id]?.occupants ?? []) {
          if (!o.family || after.has(o.id)) continue;
          const r = reputation(world, regarded, o.id, o.disposition === "hostile" ? CHANGE.attacked / 2 : CHANGE.killed);
          regarded = r.standing;
          mourned.push(...r.heard.filter((h) => h.delta <= -10).slice(0, 2).map((h) => h.name ?? "a relative"));
        }
      }
      if (guest) regarded = standing;
      if (mourned.length && !guest) toast.info(`${[...new Set(mourned)].slice(0, 3).join(", ")} will hear of it: kin remember.`);
      // Renown: a fight costs standing with the side that lost it; the beasts of the wild have none
      if (slain && fallenKind && outcome !== "dead" && !guest) {
        const losers = world.areas[area.parentId ?? ""]?.faction ?? world.antagonist;
        const holder = factionAt(world, areaId);
        let renown = addRenown(regarded, losers, -1);
        if (holder && holder !== losers) renown = addRenown(renown, holder, 1);
        saveCampaign({ factionInfluence: renown });
      } else if (regarded !== standing) saveCampaign({ factionInfluence: regarded });
    }
    // The enemies who got away, were left for dead or brought the party down hold a grudge from now on (shared/logic/nemesis.ts)
    {
      const current = latestWorld() ?? world;
      if (current && fightNow.combatants.length && !guest) {
        const bodies = [...(gang?.gang ?? []), ...areaIds.flatMap((id) => world?.areas[id]?.occupants ?? [])];
        const bodyOf = (id: string) => bodies.find((o) => o.id === id) ?? bodies.find((o) => id.replace(/-\d+$/, "") === o.id);
        const foes: FightFoe[] = [];
        for (const c of fightNow.combatants) {
          const body = onPartySide(c) ? undefined : bodyOf(String(c.id));
          if (body) foes.push({ id: String(c.id), name: c.name, body, hp: c.hp, maxHp: c.maxHp, fled: c.fled, leader: c.leader, struck: c.struck });
        }
        if (foes.length) {
          const me = fightNow.combatants.find(isMine);
          const families = structuredClone(current.families ?? {});
          const settled = settleFight(current.nemeses ?? emptyNemeses(current.seed), {
            outcome: outcome === "left" ? "fled" : outcome === "victory" || outcome === "stable" || outcome === "dead" ? outcome : "fled",
            foes, now: clockNow(), settlementId: districtHere?.settlementId, areaId: areaId ?? undefined, downedBy: me?.lastHitBy,
            faction: factionAt(current, areaId ?? hereId ?? "") ?? current.antagonist,
            person: (species, rid) => personIn(families, createRandom(current.seed + hashString(rid + species)), species, rid),
            // (what the party used on them, for a survivor to come back ready for: the shooter's belt, the tabletop's explosives)
            partyUsed: [...Object.keys(shotUsed), ...fightNow.combatLog.flatMap((l) => (l.match(/(Grenade, \w+|Thermal detonator|Mine, \w+|Charge, \w+)/) ?? []).slice(1))],
          });
          if (settled.state !== current.nemeses) saveCampaign({ galaxyMap: { ...(latestWorld() ?? current), nemeses: settled.state, families } });
          sayNemesis(settled.events);
        }
      }
    }
    // Companions keep the hit points they ended with; those of flesh and blood who fell make death
    // saving throws at once (a droid is only powered down; a traumakit or medpac in the fight saved them)
    const survivors: Companion[] = [];
    const allyNow = fightNow.combatants.length ? fightNow.combatants.filter((c) => c.ally).map((c) => ({ id: String(c.id), hp: c.hp })) : fightNow.allyRemains.map((a) => ({ id: String(a.id), hp: a.hp }));
    for (const c of party) {
      const now = allyNow.find((a) => a.id === c.id);
      let hp = now ? now.hp : c.hp;
      if (hp <= 0 && isOrganic(c) && c.hp > 0) {
        let good = 0;
        let bad = 0;
        while (good < 3 && bad < 3) {
          const d = die(20);
          if (d === 20) { good = 3; hp = 1; break; }
          if (d >= 10) good++; else bad += d === 1 ? 2 : 1;
        }
        if (bad >= 3) {
          toast.error(`${c.name} did not make it.`);
          continue;
        }
        toast.info(`${c.name} fell and is stable, at ${hp} hit point${hp === 1 ? "" : "s"}.`);
      }
      survivors.push({ ...c, hp: Math.max(0, hp) });
    }
    // Rare ingredients (Crafting): a creature of a rarity's Challenge Rating, one time in three, leaves one
    if (areaId && world?.areas[areaId] && outcome === "victory") {
      const rare = { ...dtState.rare };
      let found = false;
      for (const o of world.areas[areaId].occupants) {
        if (o.disposition !== "hostile" || !o.cr) continue;
        const rarity = ingredientRarity(crOf(o));
        if (!rarity || Math.random() > 1 / 3) continue;
        rare[rarity] = (rare[rarity] ?? 0) + 1;
        found = true;
      }
      if (found) {
        setTimeout(() => saveCharacter({ playState: { ...((character.playState as any) ?? {}), downtime: { ...dtState, rare } } }), 120);
        toast.info("A rare ingredient is taken from what was fought (for crafting enhanced items).");
      }
    }
    // What was used up: prepared dice and poison
    const spent = fightNow.spent;
    const state: PlayState = { ...play };
    const me = fightNow.combatants.find(isMine);
    if (me?.uses) {
      const focusMax = classColumnTotal(character, "Focus Points");
      state.featureUses = { ...me.uses, ...(focusMax ? { focus: focusMax - (me.focus ?? focusMax) } : {}) };
    }
    if (spent.length) {
      if (play.boon && spent.includes(play.boon.kind as any)) state.boon = undefined;
      if (spent.includes("poison")) state.poison = undefined;
    }
    // (2026-12-27) The mount ridden into the fight: its wounds kept; thrown from it or with it down, the character is on foot after
    const steed = me?.mounted ?? me?.thrownFrom;
    const herd = steed ? { beasts: beasts.map((b) => (b.id === steed.id ? { ...b, hp: Math.max(0, steed.hp) } : b)), riding: me?.mounted && me.mounted.hp > 0 ? steed.id : null } : {};
    if (party.length || spent.length || me?.uses || steed) saveCharacter({ playState: state, ...(party.length || steed ? { companionData: { ...(character.companionData ?? {}), ...(party.length ? { party: survivors } : {}), ...herd } } : {}) });
    // A fight is a minute at least (house rule: ten rounds a minute)
    saveCampaign(pass(Math.max(1, Math.ceil(fightNow.round / 10))));
    // A high used in the fight is over with it
    if (play.substance?.phase === "high") setTimeout(() => endHigh("the fight is over"), 50);
    // (a pit bout's hit points, prize and knock-out are the pit's: PitArena)
    if (pit) return;
    if (outcome === "dead") {
      saveCharacter({ currentHp: 0, conditions: ["Dead"] });
      toast.error(`${character.name} has died.`);
    } else {
      if (xp) saveCharacter({ experience: (character.experience ?? 0) + xp });
      if (outcome === "stable") {
        lastSavedHp.current = 1;
        saveCharacter({ currentHp: 1 });
        // Not into the same fight again: in the nearest room with nobody hostile in it
        const refuge = (world && areaId && safeHarbour(world, areaId)) || cameFrom;
        if (world && refuge && world.areas[refuge]) saveCampaign({ currentLocation: refuge });
        // House rule (the books give none): left for dead, the party comes to hours later and those who stood over it have lost interest, so a
        // fight is not begun again at once, with 1 hit point, in a room where nowhere is safe; their watch is only "suspicious" (they will notice
        // the party again, and the doors are not barred). Without this the fight did not start again and the doors stayed shut.
        {
          let calmed = latestWorld();
          if (calmed) {
            for (const id of areaIds) if (calmed.areas[id] && (calmed.areas[id].alert ?? ALERT.confronting) > ALERT.suspicious) calmed = setAlert(calmed, id, ALERT.suspicious);
            if (calmed !== latestWorld()) saveCampaign({ galaxyMap: calmed });
          }
        }
        toast.info(`Left for dead, you come to hours later with 1 hit point${refuge && world?.areas[refuge] ? `, in ${world.areas[refuge].name}.` : "."}`);
      } else if (outcome === "victory") {
        const me = fightNow.combatants.find(isMine);
        if (me && me.hp <= 0) {
          lastSavedHp.current = 1;
          saveCharacter({ currentHp: 1 });
          toast.info("Your companions pull you through: 1 hit point.");
        }
        toast.success(`Victory${xp ? `: ${xp} XP` : ""}`);
      }
      else if (slain) toast.info(`${slain} of them fell before you left; the rest are as hurt as you left them.`);
    }
  }, [inCombat, outcome]);

  // Trade (shared/logic "Trade"): the equipment data with prices and descriptions, who the party
  // is to a trader, its renown and dealings (factionInfluence) and today's purchases and sales
  // (availableResources)
  // (with each item's weight: without it everything weighed nothing, so the pack never counted toward the load, a hiding place or a
  // beast's; the user, 2026-10-26: "the encumbrance ... currently ignores the weight of the player inventory")
  const { data: equipmentData = [] } = useQuery<any[]>({
    queryKey: ["equipment-for-trade", "weight"],
    queryFn: async () => (await fetch("/api/sw5e/equipment?fields=name,cost,weight,equipmentCategory,weaponClassification,armorClassification,description")).json(),
    staleTime: Infinity,
  });
  const { data: toolData = [] } = useQuery<ToolFacts[]>({
    queryKey: ["tools-data"],
    queryFn: async () => (await fetch("/api/sw5e/tools")).json(),
    staleTime: Infinity,
  });
  const { data: transport } = useQuery<Transport>({
    queryKey: ["transport-data"],
    queryFn: async () => (await fetch("/api/sw5e/transport")).json(),
    staleTime: Infinity,
  });
  // The droid stat blocks of the rules data: what a droid dealer has to sell, by experience points
  const { data: droidStats = [] } = useQuery<DroidStat[]>({
    queryKey: ["droid-stats"],
    queryFn: async () => {
      const rows: any[] = await (await fetch("/api/sw5e/monsters?fields=id,name,types,experiencePoints,challengeRating,hitPoints,size")).json();
      return rows.filter((m) => /droid/i.test(String(m.types)) && !/swarm/i.test(String(m.types))).map((m) => ({ id: m.id, name: m.name, experiencePoints: Number(m.experiencePoints) || 0, challengeRating: m.challengeRating, hitPoints: m.hitPoints, size: m.size }));
    },
    staleTime: Infinity,
  });
  const today = dayOf(clock);
  const standing: Standing = campaign?.factionInfluence?.renown ? campaign.factionInfluence : emptyStanding();
  const ledger: Ledger = ledgerFor(campaign?.availableResources, today);
  const speciesFacts = getSpeciesById(character?.species ?? "");
  const dtState: DowntimeState = { ...emptyDowntime(), ...((character?.playState as any)?.downtime ?? {}) };
  const tradeSettlement = world && hereId ? [...trailOf(world, hereId)].reverse().find((a) => a.kind === "settlement")?.id : undefined;
  const customer: Customer = {
    species: speciesFacts?.name ?? character?.species,
    homeworld: (speciesFacts as any)?.homeworld,
    alignment: character?.alignment,
    standing,
    contacts: tradeSettlement
      ? {
          allied: dtState.contacts.filter((c) => c.kind === "allied" && c.where === tradeSettlement).length,
          hostile: dtState.contacts.filter((c) => c.kind === "hostile" && c.where === tradeSettlement).length + dtState.rivals.filter((r) => r.where === tradeSettlement).length,
        }
      : undefined,
  };
  const traderLedger = (id: string) => ledger.traders[id] ?? { bought: {}, sold: {} };
  // A deal or a favour makes a person warmer (to the cap of what it is: talk, trade, a deed), and their kin hear a little of it (shared/logic/relations.ts)
  const dealtWith = (id: string, amount: number = CHANGE.trade, cap: number = CAPS.trade): Standing => {
    const base = { ...standing, dealings: { ...standing.dealings, [id]: (standing.dealings[id] ?? 0) + 1 } };
    return world ? reputation(world, base, id, amount, cap).standing : base;
  };
  const recordDeal = (traderId: string, change: (entry: Ledger["traders"][string]) => Ledger["traders"][string], dealt = true) =>
    saveCampaign({
      availableResources: { ...ledger, traders: { ...ledger.traders, [traderId]: change(traderLedger(traderId)) } },
      ...(dealt ? { factionInfluence: dealtWith(traderId) } : {}),
    });
  const buy = (trader: Occupant, line: TradeLine) => {
    if (line.category === "Vehicle" || line.category === "Mount") return void buyTransport(trader, line);
    if (line.price > (character.credits ?? 0)) {
      toast.error(`${line.name} costs ${line.price} credits and you have ${character.credits ?? 0}.`);
      return;
    }
    saveCharacter({ credits: character.credits - line.price, equipment: [...(character.equipment ?? []), line.name] });
    recordDeal(trader.id, (e) => ({ ...e, bought: { ...e.bought, [line.name]: (e.bought[line.name] ?? 0) + 1 } }));
    sfx.coins();
    toast.success(`Bought ${line.name} for ${line.price} credits.${line.contraband ? " Contraband here (house rule): keep it out of sight." : ""}`);
  };

  // Quests keep score of the world: objectives tick off as their targets are met, and a finished
  // quest pays its reward
  const quests: Quest[] = Array.isArray(campaign?.quests) ? campaign.quests : [];
  const payQuests = (finished: Quest[]) => {
    const credits = finished.reduce((sum, q) => sum + (q.reward?.credits ?? 0), 0);
    const experience = finished.reduce((sum, q) => sum + (q.reward?.experience ?? 0), 0);
    const items = finished.flatMap((q) => q.reward?.items ?? []);
    saveCharacter({
      ...(credits ? { credits: (character.credits ?? 0) + credits } : {}),
      ...(experience ? { experience: (character.experience ?? 0) + experience } : {}),
      ...(items.length ? { equipment: [...(character.equipment ?? []), ...items] } : {}),
    });
    // Renown (Wretched Hives): those who hold the place are glad of it; the enemy is not
    const holder = world && hereId ? factionAt(world, hereId) : undefined;
    let renown = standing;
    for (const _ of finished) {
      if (holder && holder !== world?.antagonist) renown = addRenown(renown, holder, 2);
      renown = addRenown(renown, world?.antagonist, -1);
    }
    if (renown !== standing) saveCampaign({ factionInfluence: renown });
    for (const quest of finished) {
      const reward = [quest.reward?.credits && `${quest.reward.credits} credits`, quest.reward?.experience && `${quest.reward.experience} XP`, ...(quest.reward?.items ?? [])].filter(Boolean);
      toast.success(`Quest complete: ${quest.title}.${reward.length ? ` Reward: ${reward.join(", ")}.` : ""}`);
    }
  };
  useEffect(() => {
    if (!world || !hereId || !character || inCombat) return;
    const result = advanceQuests(world, quests, hereId);
    if (!result.changed) return;
    saveCampaign({ quests: result.quests });
    if (result.finished.length) payQuests(result.finished);
  }, [world, hereId, campaign?.quests, character?.id, inCombat]);

  // Rests, by the Player's Handbook. Short: spend a Hit Die (the class die + Constitution) to heal;
  // tech points come back. Long: all hit points and power points, and half the Hit Dice, come back.
  // (Multiclassing: the Hit Dice of each class are kept apart; the next one spent is the largest left, a house rule)
  const hitDie = (character ? nextHitDie(character) : null) ?? klass?.hitDie ?? 8;
  const hitDiceLeft = Math.max(0, level - (character?.hitDiceUsed ?? 0));
  // The hit point maximum as exhaustion leaves it (the rules data: level 4 and up halves it; 2026-10-26, it was not applied)
  const hpCap = (tired: number = character?.exhaustionLevel ?? 0): number => (!character ? 0 : tired >= 4 ? Math.max(1, Math.floor(character.maxHp / 2)) : character.maxHp);

  // ---------------------------------------------------------------------------------------------
  // Gear, tools, companions and vehicles (shared/logic "Gear, tools, companions and ground
  // transport"). What an item does is read from its description; what the books leave open is a
  // house rule and says so where it is used.
  // ---------------------------------------------------------------------------------------------
  const play: PlayState = (character?.playState ?? {}) as PlayState;
  const partyList: Companion[] = Array.isArray(character?.companionData?.party) ? character.companionData.party : [];
  // Beasts are not companions (2026-10-26, the user's ask): they follow, can be ridden and loaded, and keep out of fights. They are kept
  // apart (`companionData.beasts`); a beast saved among the companions before is read as one of the beasts (and moved there on the next save)
  const party: Companion[] = partyList.filter((c) => c.kind !== "beast");

  // Encounters on the way (components/Play/Encounters.tsx)
  const {
    sayNemesis, closeEncounter, answerEncounter, showMercy,
  } = useEncounters({
    latestWorld, clockNow: (...a) => clockNow(...a), saveCampaign, standing, world, character, hereId, learner, level, lastSavedHp, quests,
    lastSavedPoints, pass, saveCharacter, districtHere, foe: (...a) => foe(...a), fightArea, fightAreas, gangFight, lastSavedOther, lastSavedUses, play, fightBegun,
    startFight: (...a) => startFight(...a), fighterNow, combatKit: (...a) => combatKit(...a), here, party, allyOf: (...a) => allyOf(...a),
  });
  const beasts: Companion[] = [...(Array.isArray(character?.companionData?.beasts) ? character.companionData.beasts : []), ...partyList.filter((c) => c.kind === "beast")];
  // The beast the character rides (none on foot)
  const riding: Companion | undefined = beasts.find((b) => b.id === character?.companionData?.riding && b.hp > 0);
  // A graded piece of adventuring gear (binders, a camtono, a jetpack "(Fine)") is its plain item with the grade's text, so that all that reads
  // an item's rules (accessories, containers, suits, weight, the law's search) reads it the same
  const gradedAsPlain = (name: string) => {
    const f = itemFacts?.[name.toLowerCase()];
    if (f?.type !== "AdventuringGear" || !f.use) return undefined;
    const base = equipmentData.find((e) => e.name.toLowerCase() === baseNameOf(name).toLowerCase());
    return base ? { ...base, name, description: f.text } : undefined;
  };
  const factsOf = (name: string) => equipmentData.find((e) => e.name === name) ?? gradedAsPlain(name);
  // What an item does: a plain item's from its description; an enhanced consumable's as the plain item it is a grade of
  const gearOf = (name: string): GearUse | undefined => itemFacts?.[name.toLowerCase()]?.use ?? (factsOf(name) ? gearUse({ name, equipmentCategory: factsOf(name)?.equipmentCategory, description: factsOf(name)?.description }) : undefined);
  const die = (sides: number) => Math.floor(Math.random() * sides) + 1;
  // The character's own save or check made without a prompt: rolled on the tabletop, passive (10) in the shooter mode (house rule)
  const ownD20 = () => (playMode === "shooter" ? passiveD20(0) : die(20));
  const clockNow = () => useClock.getState().minutes;
  const speed = (what: string) => toast.info(what);

  // One of an item gone, or a use of the kit that is open
  const consume = (name: string, uses?: number): { equipment: string[]; charges: Record<string, number> } => {
    const equipment: string[] = [...(character.equipment ?? [])];
    const charges = { ...(play.charges ?? {}) };
    const at = equipment.indexOf(name);
    if (at < 0) return { equipment, charges };
    if (uses && uses > 1) {
      const used = (charges[name] ?? 0) + 1;
      if (used >= uses) {
        equipment.splice(at, 1);
        charges[name] = 0;
      } else charges[name] = used;
    } else equipment.splice(at, 1);
    return { equipment, charges };
  };
  const usesLeft = (name: string, uses?: number) => (uses && uses > 1 ? uses - (play.charges?.[name] ?? 0) : undefined);

  // (a beast in the list goes to the beasts: those who add one write `[...party, beast]`)
  const saveParty = (next: Companion[], extra: Record<string, any> = {}) =>
    saveCharacter({ companionData: { ...(character.companionData ?? {}), party: next.filter((c) => c.kind !== "beast"), beasts: [...beasts, ...next.filter((c) => c.kind === "beast" && !beasts.some((b) => b.id === c.id))] }, ...extra });
  // `ridden`: the beast ridden after this save; null gets down (undefined would take the default and keep the rider in the saddle)
  const saveBeasts = (next: Companion[], extra: Record<string, any> = {}, ridden: string | null | undefined = character.companionData?.riding) =>
    saveCharacter({ companionData: { ...(character.companionData ?? {}), party, beasts: next, riding: ridden && next.some((b) => b.id === ridden && b.hp > 0) ? ridden : null }, ...extra });
  // Carts (shared/logic `Cart`, 2026-10-26): a hovercart is not carried in the pack but stands on the map, pushed or pulled by someone of
  // the party, holding what is loaded into it; a hovercart that comes into the pack (bought, given, found) is set on the map at once
  const carts: Cart[] = Array.isArray(character?.companionData?.carts) ? character.companionData.carts : [];
  const saveCarts = (next: Cart[], extra: Record<string, any> = {}) => saveCharacter({ companionData: { ...(character.companionData ?? {}), carts: next }, ...extra });
  // (one packed away on purpose stays in the pack, folded: `play.foldedCarts` of them)
  const cartItems = ((character?.equipment ?? []) as string[]).filter(isCartItem);
  const folded = Math.min(cartItems.length, Number((character?.playState as any)?.foldedCarts ?? 0));
  // Put right once, in one save (two saves of the companion data made together lost one another): beasts saved among the companions
  // before are moved to the beasts, and hovercarts in the pack are set on the map
  const strayBeasts = partyList.some((c) => c.kind === "beast");
  useEffect(() => {
    if (!character || (!strayBeasts && cartItems.length <= folded)) return;
    const out = cartItems.slice(folded);
    const equipment = [...(character.equipment as string[])];
    for (const name of out) equipment.splice(equipment.lastIndexOf(name), 1);
    const nextCarts = [...carts, ...out.map((name) => ({ id: newId("cart"), name, pack: [], handler: "me", mode: "pull" as const, parked: null }))];
    saveCharacter({ companionData: { ...(character.companionData ?? {}), party, beasts, carts: nextCarts }, ...(out.length ? { equipment, playState: { ...(character.playState ?? {}), foldedCarts: folded } } : {}) });
    if (out.length) toast.info(`${out.join(", ")}: set on the map, pulled behind you. Load it from the Pack tab; push, pull or park it from the Party tab or by tapping it.`);
  }, [character?.id, partyList.length, cartItems.length, folded]);
  const isOrganic = (c: { creature?: string }) => !/droid|construct/i.test(c.creature ?? "");

  // What the character can do for a creature with an item: whom, and how much a die gives
  const hitDieOfCharacter = hitDie;
  const healFor = (who: "self" | Companion, max = false, dice = 1) => {
    const sides = who === "self" ? hitDieOfCharacter : hitDieOfSize(who.size);
    const bonus = who === "self" ? modifier(character.abilityScores?.constitution) : who.saves?.constitution ?? 0;
    // An enhanced medpac or repair kit rolls more dice (its text: "rolls four dice equal to the size of their Hit Die")
    let rolled = 0;
    for (let i = 0; i < Math.max(1, dice); i++) rolled += max ? sides : die(sides);
    return Math.max(1, rolled + bonus);
  };

  // Substances (Wretched Hives, "Substances"): a high for a minute, then a Wisdom save against a
  // low of ten minutes, then a Constitution save against addiction. House rule: out of a fight the
  // high waits for the next ability check, and ends with it (the map clock would run it out unused),
  // or after ten minutes at least (a graded spice's hour, where it says so; 2026-10-26: a high "for the
  // next minute" ran out in the minute that taking it passes, before it could be used)
  const addictionLevel = play.addiction ?? 0;
  // Time moves a substance along; ten minutes of waiting ends a high nobody used
  useEffect(() => {
    const s = play.substance;
    if (!character || !s || inCombat) return;
    if (s.phase === "high" && clock >= s.ends) endHigh("ten minutes went by");
    else if (s.phase === "low" && clock >= s.ends) endLow();
  }, [clock, play.substance?.phase, play.substance?.ends, inCombat]);
  // What a high or a low adds to a check with an ability: +d3 on a high (which then ends), -d3 on a low
  const substanceFor = (ability: string): number => {
    const s = play.substance;
    if (!s || s.ability !== ability) return 0;
    return s.phase === "high" ? die(s.die ?? 3) : -die(s.die ?? 3);
  };

  // ---- Tools (Wretched Hives, "Tool Proficiencies")
  const toolInfo = (name: string) => toolFor(name, factsOf(name)?.equipmentCategory, toolData);
  const trainedWith = (name: string) => toolTrained(character, name, factsOf(name)?.equipmentCategory);
  const toolsCarried: string[] = Array.from(new Set<string>((character?.equipment ?? []).filter((n: string) => ["Kit", "Tool", "GamingSet", "MusicalInstrument"].includes(factsOf(n)?.equipmentCategory ?? "") || kitAlias(n) !== n)));
  const setsCarried = toolsCarried.filter((n) => factsOf(n)?.equipmentCategory === "GamingSet");
  // A check with a tool: the ability (Intelligence unless said), with proficiency when trained with
  // the tool and advantage when also trained in a skill the tool is for (house rule: the book
  // leaves it to the GM, "consider allowing the character to make the check with advantage")
  const toolRoll = async (name: string, dc: number, what: string, ability = "intelligence", extra = 0): Promise<{ success: boolean; total: number; roll: number; bonus: number; cancelled?: boolean }> => {
    const info = toolInfo(name);
    const skills = (info?.skills ?? []).flatMap((x) => x.skill.map((y) => y.toLowerCase())).filter((y) => SKILLS.some((x) => x.name.toLowerCase() === y));
    cancelledCheck.current = false;
    const r = await askCheck({ what: `${what} (${name})`, dc, abilities: [ability], skills, tool: name, extra });
    if (!r) cancelledCheck.current = true;
    return r ?? { success: false, total: 0, roll: 0, bonus: 0, cancelled: true };
  };

  // A tool's special use is worked at a rest, once. The tool chosen for the coming rest:
  const [restTool, setRestTool] = useState("");
  const weaponFits = (boon: Boon) => {
    if (!boon.weapon) return true;
    const kinds = carriedWeapons(character).map((w) => `${w.type} ${w.name}`.toLowerCase());
    const wanted = boon.weapon === "blaster or vibroweapon" ? /blaster|vibro/ : boon.weapon === "lightweapon" ? /light/ : /vibro/;
    return kinds.some((k) => wanted.test(k));
  };

  // ---- The house table (2026-10-27): real hands of Sabacc at a table, with chips bought in at a stake (a chip is `unit` credits, a buy-in 20 chips)
  const [tableGame, setTableGame] = useState<{ areaId: string; id: string; name: string; place: string; players: TableOpponent[]; croupier?: { id: string; name: string }; unit: number | null; chips: number } | null>(null);
  const tableRef = useRef(tableGame);
  tableRef.current = tableGame;
  // Chips cashed in: the credits go to the character as they are now (not as they were when the table opened)
  const cashOut = (chips: number) => {
    const t = tableRef.current;
    if (!t) return;
    if (t.unit && chips > 0) {
      const now = queryClient.getQueryData<any>(["game-character", gameCharacterId]) ?? character;
      saveCharacter({ credits: (now.credits ?? 0) + chips * t.unit });
      toast[chips >= BUY_IN_CHIPS ? "success" : "info"](`You cash out ${chips} chips: ${(chips * t.unit).toLocaleString()} credits (you bought in for ${(BUY_IN_CHIPS * t.unit).toLocaleString()}).`);
    }
    lifeLink.current?.hold([...t.players.map((p) => p.id)], false);
    useTable.getState().stand();
    setTableGame(null);
  };
  const buyIn = (unit: number) => {
    const t = tableRef.current;
    if (!t) return;
    saveCharacter({ credits: Math.max(0, (character.credits ?? 0) - BUY_IN_CHIPS * unit) });
    lifeLink.current?.hold(t.players.map((p) => p.id), true);
    setTableGame({ ...t, unit, chips: BUY_IN_CHIPS });
  };
  // A party moved away from the table (a way taken from the panel, a fight) cashes out what it has
  useEffect(() => {
    if (tableGame && (inCombat || here?.id !== tableGame.areaId)) cashOut(tableGame.unit ? tableGame.chips : 0);
  }, [here?.id, inCombat]);

  // ---- Contracts (2026-10-27; shared/logic/contracts.ts): the jobs the people of a place give, now that the downtime activities are work for them
  // (the Downtime tab is for test builds only). They live in the character's play state: the jobs taken, the jobs done for each giver, the jobs
  // finished (so that a day's offers are not offered twice)
  const cState: ContractState = { active: [], done: {}, finished: [], ...(((character?.playState as any)?.contracts) ?? {}) };
  const writeContracts = (next: Partial<ContractState>, extra: Record<string, any> = {}) => {
    const current = (queryClient.getQueryData<any>(["game-character", gameCharacterId])?.playState ?? {}) as Record<string, any>;
    const merged: ContractState = { active: cState.active, done: cState.done, finished: cState.finished, ...next };
    return saveCharacter({ ...extra, playState: { ...current, contracts: { ...merged, finished: merged.finished.slice(-80) } } });
  };
  // (the Downtime tab is for test builds: a tab remembered from one is not shown in the game)
  useEffect(() => { if (!TEST_MENU && hudTab === "downtime") setHudTab("here"); }, [hudTab]);

  // ---- A game of Pazaak, Dejarik or Sabacc with someone (2026-10-27): the rules of the game itself, the stake put up and the winner paid
  type Duel = { game: "pazaak" | "dejarik" | "sabacc"; against: string; stake: number; unit: number; skill: number };
  const [duel, setDuel] = useState<Duel | null>(null);
  const realGameOf = (set: string): Duel["game"] | undefined => (/pazaak/i.test(set) ? "pazaak" : /dejarik/i.test(set) ? "dejarik" : /sabacc/i.test(set) ? "sabacc" : undefined);
  const startDuel = (game: Duel["game"], against: string, bonus: number) => {
    const unit = Math.max(1, Math.round(stake / BUY_IN_CHIPS));
    const cost = game === "sabacc" ? unit * BUY_IN_CHIPS : stake;
    if (stake < GAMBLE_STAKE[0] || cost > (character.credits ?? 0)) return void toast.error(`The stake is ${GAMBLE_STAKE[0]} to ${GAMBLE_STAKE[1].toLocaleString()} credits, and no more than you have (${character.credits ?? 0}).`);
    saveCharacter({ credits: (character.credits ?? 0) - cost });
    setDuel({ game, against, stake: cost, unit, skill: Math.max(0, Math.min(3, Math.round(bonus / 2))) });
    setPicked(null);
  };
  const endDuel = (paid: number, won: boolean) => {
    const d = duel;
    if (!d) return;
    if (paid > 0) {
      const now = queryClient.getQueryData<any>(["game-character", gameCharacterId]) ?? character;
      saveCharacter({ credits: (now.credits ?? 0) + paid });
    }
    if (d.game !== "sabacc") toast[won ? "success" : paid ? "info" : "error"](won ? `You beat ${d.against} and take ${paid} credits.` : paid ? `Stake returned: ${paid} credits.` : `${d.against} takes your ${d.stake} credits.`);
    else toast.info(`You leave the table with ${paid} credits.`);
    saveCampaign(pass(20));
    setDuel(null);
  };

  // ---- Games (Wretched Hives, "Gambling (Uptime)"): five checks, stake 20 to 2,000 credits
  type Gamble = { against: string; label: string; set: string; stake: number; round: number; wins: number; log: string[]; opponentBonus: number; house: boolean; result?: { change: number; debt: number; text: string; complications: string[] } };
  const [gamble, setGamble] = useState<Gamble | null>(null);
  const [stake, setStake] = useState(100);
  const approaches: { id: GambleApproach; label: string; ability: string; needsTraining: boolean }[] = [
    { id: "game", label: "Play the game (Intelligence)", ability: "intelligence", needsTraining: false },
    { id: "deception", label: "Bluff (Charisma, Deception)", ability: "charisma", needsTraining: true },
    { id: "insight", label: "Read them (Wisdom, Insight)", ability: "wisdom", needsTraining: true },
  ];
  const startGamble = (against: string, label: string, set: string, opponentBonus: number, house = false) => {
    if (stake < GAMBLE_STAKE[0] || stake > Math.min(GAMBLE_STAKE[1], character.credits ?? 0)) {
      toast.error(`The stake is ${GAMBLE_STAKE[0]} to ${GAMBLE_STAKE[1].toLocaleString()} credits, and no more than you have (${character.credits ?? 0}).`);
      return;
    }
    setGamble({ against, label, set, stake, round: 0, wins: 0, log: [], opponentBonus, house });
  };
  const gambleRound = (approach: GambleApproach) => {
    if (!gamble || gamble.result) return;
    const trained = trainedWith(gamble.set);
    const choice = approaches.find((a) => a.id === approach)!;
    const rival: GambleApproach = (["game", "deception", "insight"] as GambleApproach[])[die(3) - 1];
    const mode = gamble.house ? 0 : gambleMode(approach, rival);
    const twice = (m: number) => {
      const a = die(20);
      const b = die(20);
      return m > 0 ? Math.max(a, b) : m < 0 ? Math.min(a, b) : a;
    };
    const skillBonus = approach === "game" ? (trained ? proficiency : 0) : skilled(approach === "deception" ? "deception" : "insight") ? proficiency : 0;
    const high = substanceFor(choice.ability);
    if (high > 0 && play.substance?.phase === "high") setTimeout(() => endHigh("used at the table"), 0);
    const bonus = modifier(character.abilityScores?.[choice.ability]) + skillBonus + high;
    let mine = twice(mode) + bonus;
    let line: string;
    let won: boolean;
    if (gamble.house) {
      won = mine >= GAMBLE_HOUSE_DC;
      line = `Round ${gamble.round + 1}: ${mine} against the house's DC ${GAMBLE_HOUSE_DC}: ${won ? "a win" : "a loss"}.`;
    } else {
      let theirs = twice(-mode) + gamble.opponentBonus;
      // A tie is played again
      while (theirs === mine) {
        mine = twice(mode) + bonus;
        theirs = twice(-mode) + gamble.opponentBonus;
      }
      won = mine > theirs;
      line = `Round ${gamble.round + 1}: you ${approach === "game" ? "play" : approach === "deception" ? "bluff" : "read them"}, they ${rival === "game" ? "play" : rival === "deception" ? "bluff" : "read you"}${mode ? ` (${mode > 0 ? "advantage" : "disadvantage"})` : ""}: ${mine} to ${theirs}: ${won ? "a win" : "a loss"}.`;
    }
    const wins = gamble.wins + (won ? 1 : 0);
    const round = gamble.round + 1;
    if (round < GAMBLE_ROUNDS) return setGamble({ ...gamble, round, wins, log: [...gamble.log, line] });
    const result = gambleResult(wins, gamble.stake);
    // Each win has a one in ten chance of drawing the wrong kind of attention
    const complications = Array.from({ length: wins }, () => (Math.random() < GAMBLE_COMPLICATION ? GAMBLE_COMPLICATIONS[die(6) - 1] : "")).filter(Boolean);
    saveCharacter({ credits: Math.max(0, (character.credits ?? 0) + result.change), ...(result.debt ? { playState: { ...play, debt: (play.debt ?? 0) + result.debt } } : {}) });
    setGamble({ ...gamble, round, wins, log: [...gamble.log, line], result: { ...result, complications } });
  };

  // ---- Companions: hiring, freeing, mending droids, gentling beasts
  const baseOf = (id: string): Area | undefined => (world ? Object.values(world.areas).find((a) => a.occupants.some((o) => o.id === id)) : undefined);
  const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  const partyFull = party.length >= COMPANION_LIMIT;
  const beastsFull = beasts.length >= BEAST_LIMIT;
  const mountsTable = transport?.mounts ?? [];
  // Edit the occupants of the area an occupant belongs to
  const editBase = (occupantId: string, change: (list: Occupant[]) => Occupant[], extra: Record<string, any> = {}) => {
    const area = baseOf(occupantId);
    if (!area || !world) return;
    saveCampaign({ galaxyMap: updateArea(world, area.id, { occupants: change(area.occupants) }).world, ...extra });
  };
  // Load an item from the pack onto a companion or a beast (it no longer counts toward the character's load, and is not to hand until it
  // is taken back), and take it back
  const carrierOf = (id: string) => party.find((c) => c.id === id) ?? beasts.find((c) => c.id === id);
  const withCarrier = (c: Companion, next: Companion, extra: Record<string, any>) =>
    c.kind === "beast" ? saveBeasts(beasts.map((x) => (x.id === c.id ? next : x)), extra) : saveParty(party.map((x) => (x.id === c.id ? next : x)), extra);
  // A cart: with the party (someone pushes or pulls it) or parked somewhere; what it holds and how much it can
  const cartOf = (id: string) => carts.find((c) => c.id === id);
  const cartLoad = (c: Cart) => ({ weight: Math.round(c.pack.reduce((n, name) => n + pounds(name), 0) * 10) / 10, capacity: cartCapacity(factsOf(c.name)?.description) });
  const cartAtHand = (c: Cart) => !c.parked || c.parked.areaId === hereId;
  const patchCart = (c: Cart, next: Partial<Cart>, extra: Record<string, any> = {}) => saveCarts(carts.map((x) => (x.id === c.id ? { ...x, ...next } : x)), extra);

  // Companions, beasts, carts and the base (components/Play/PartyThings.tsx)
  const {
    recruit, cartPanel, dismount, mountBeast, dismiss, packPanel,
  } = usePartyThings({
    beastsFull, partyFull, clockNow, newId, mountsTable, editBase, saveParty, party, character, saveBeasts, beasts, world, here, saveCampaign,
    inCombat, dead, riding, cartOf, carrierOf, withCarrier, cartAtHand, patchCart, hereId, saveCarts, carts, folded, cartLoad,
    pounds: (...a) => pounds(...a), carrierLoad: (...a) => carrierLoad(...a),
  });

  // ---- Bases (shared/logic bases.ts; all house rules): a camp pitched where the party stands, a hostile site claimed once cleared, and
  // what is set down and kept in them. A base is kept in the world, so it stays put for the campaign.
  const buildingHere = world && here ? (here.kind === "room" ? world.areas[here.parentId ?? ""] : here.kind === "building" ? here : undefined) : undefined;
  const baseHere = world && buildingHere ? baseAt(world, buildingHere.id) : undefined;
  const pieceTypeFor = (name: string) => pieceTypeOf({ name, lb: containerOf({ name, description: factsOf(name)?.description })?.lb });

  // Everyone in the party carries a commlink (house rule, shared/logic/comms.ts): one is issued to a character or a companion without. A droid
  // has a transceiver built in and a beast cannot carry one.
  useEffect(() => {
    if (!character) return;
    if (!commsOf(character.equipment)) {
      saveCharacter({ equipment: [...(character.equipment ?? []), COMMS_ISSUE] });
      toast.info("A commlink was added to your pack (house rule: everyone in the party carries one).");
    }
    const lacking = party.filter((c) => needsComms(c) && !commsOf(c.loadout));
    if (lacking.length) {
      saveParty(party.map((c) => (lacking.includes(c) ? { ...c, loadout: [...(c.loadout ?? []), COMMS_ISSUE] } : c)));
      toast.info(`${lacking.map((c) => c.name).join(", ")} ${lacking.length > 1 ? "were" : "was"} issued a commlink (house rule).`);
    }
  }, [character?.id, character?.equipment?.length, party.length]);

  // Wages come due as the days pass; a hireling not paid leaves
  const paidThrough: number = character?.companionData?.paidThrough ?? today;
  useEffect(() => {
    if (!character || !party.length || today <= paidThrough || inCombat) return;
    const wage = party.reduce((sum, c) => sum + c.wage, 0);
    const owed = wage * (today - paidThrough);
    if (!wage) return void saveCharacter({ companionData: { ...(character.companionData ?? {}), paidThrough: today } });
    if ((character.credits ?? 0) >= owed) {
      saveCharacter({ credits: character.credits - owed, companionData: { ...(character.companionData ?? {}), paidThrough: today } });
      toast.info(`Wages: ${owed} credits for ${today - paidThrough} day${today - paidThrough === 1 ? "" : "s"}.`);
    } else {
      const gone = party.filter((c) => c.wage > 0);
      saveCharacter({ companionData: { ...(character.companionData ?? {}), party: party.filter((c) => c.wage === 0), paidThrough: today } });
      toast.error(`You cannot pay ${owed} credits: ${gone.map((c) => c.name).join(", ")} ${gone.length > 1 ? "leave" : "leaves"} (house rule).`);
    }
  }, [today, party.length, inCombat]);

  // Food and water as the days pass (Player's Handbook, Food and Water; lifestyle expenses): where the party is decides how it is fed
  const WILD_TYPES = ["cave system", "ruins", "crash site", "raider camp", "sewer system"];
  const dayPlace = () => {
    const settlement = world && here ? trailOf(world, here.id).find((a) => a.kind === "settlement") : undefined;
    const planet = world && here ? trailOf(world, here.id).find((a) => a.kind === "planet") : undefined;
    const land = planet?.type ?? "";
    const capacity = ((character?.equipment ?? []) as string[]).reduce((n, name) => n + (factsOf(name)?.equipmentCategory === "Storage" ? liquidOf({ name, description: factsOf(name)?.description }) : 0), 0);
    const where: "settlement" | "ship" | "wild" = aboardShip ? (settlement && hasPort(world!, settlement.id) ? "settlement" : "ship") : settlement && !WILD_TYPES.includes(settlement.type) ? "settlement" : "wild";
    const survival = modifier(character?.abilityScores?.wisdom) + (skilled("survival") ? proficiency : 0);
    return { where, water: !!(character as any)?.itemSenses?.water, hot: HOT_LANDS.includes(land), capacity, conMod: modifier(character?.abilityScores?.constitution), survival, forageDc: planet ? FORAGE_DC[land] ?? 15 : 99, garden: !!aboardShip?.mods?.some((m) => /hydroponics/i.test(m.name)) };
  };
  const supplies: Supplies = play.supplies ?? { day: today, hungry: 0, water: 0, lack: 0, lifestyle: "Modest" };
  useEffect(() => {
    if (!character || !world || inCombat || dead) return;
    if (!play.supplies) return void patchPlay({ supplies: { ...supplies, water: dayPlace().capacity } });
    if (today <= supplies.day) return;
    const lived = liveDays(today);
    if (!lived) return;
    const { r, exhausted } = lived;
    const days = today - supplies.day;
    const said = [
      r.cost ? `${r.supplies.lifestyle ?? "Modest"} lifestyle: ${r.cost} credits for ${days} day${days > 1 ? "s" : ""}` : "",
      r.eaten.length ? `${r.eaten.length} day${r.eaten.length > 1 ? "s'" : "'s"} rations eaten` : "",
      ...r.notes.slice(-3),
      exhausted >= 6 ? "Six levels of exhaustion: death (the book)." : r.exhaustion ? `Exhaustion ${exhausted}.` : "",
    ].filter(Boolean).join(" ");
    if (said) (r.exhaustion ? toast.warning : toast.info)(said);
  }, [today, inCombat, !!world, !!character]);

  // ---- The hazards of the place (2026-10-21; shared/logic hazardsAt, gear.ts exposure and HAZARD_HOUR): what the party wears, its
  // species and its lights answer them; an hour unprotected costs a save; air runs down while breathed; a place that kills is refused
  const speciesTraits: { name: string; description: string }[] = ((speciesFacts as any)?.traits ?? []) as any[];
  const wearingNow: string[] = (play.wearing ?? []).filter((n) => ((character?.equipment ?? []) as string[]).includes(n));
  const suitFacts = (n: string) => suitOf({ name: n, description: factsOf(n)?.description });
  const airCapacity = (n: string) => {
    const suit = suitFacts(n);
    if (suit?.air) return suit.air * 60;
    const a = airOf({ name: n, description: factsOf(n)?.description });
    return a && !a.refill ? a.hours * 60 : 0;
  };
  const breather = () => wearingNow.filter((n) => airCapacity(n) > 0).sort((a, b) => (play.air?.[b] ?? airCapacity(b)) - (play.air?.[a] ?? airCapacity(a)))[0];
  const running = (n: string) => (play.running?.[n] ?? 0) > clockNow();
  // Up the outside of a building and down again with climbing gear (shared/logic outsideClimbs): added to the ways from here (the
  // list is only read by the handlers and the panels below, which run after this)
  const climbGear = climbGearOf(((character?.equipment ?? []) as string[]).map((n) => ({ name: n, ...(factsOf(n) ?? {}) })), wearingNow, running);
  // A running leap at an edge (2026-10-27, the user: jumping outside a fight too): as high as the character's jump reaches in the world's pull
  // (shared/logic jumpReach; a gravity generator running makes it standard)
  if (world && here && character) {
    const pull = gravityOf(world, here.id, ((character.equipment ?? []) as string[]).some((n) => /gravity generator/i.test(n) && running(n))).g;
    climbGear.reach = jumpReach(character.abilityScores?.strength ?? 10, true, pull, String((speciesFacts as any)?.size ?? "Medium")).reach;
  }
  if (world && here) exits.push(...outsideClimbs(world, here.id, climbGear));
  // What the party has for the real-time moves of the map (interiors/air.ts: Space jumps, F fires the hook, Left Shift fires a pack's burst): the hook
  // that is fired and the pack that flies (the one running, else the best carried), and which ways up the building in front of them each would give
  // (2026-11-03: and what flies built into what is worn, a modification or a droid's part: integrated jetboosters, repulsor lifts, a helisaber)
  const fightItems: { source: string; fight: FightFacts }[] = (character as any)?.itemFight ?? [];
  const airFlyer = [...((character?.equipment ?? []) as string[]).map((n) => ({ n, f: accessoryOf({ name: n, description: factsOf(n)?.description }).fly })), ...fightItems.filter((x) => x.fight.flight).map((x) => ({ n: x.source.split(": ").pop()!, f: x.fight.flight!.feet as number | undefined }))].filter((x) => x.f).sort((a, b) => (running(b.n) ? 1 : 0) - (running(a.n) ? 1 : 0) || (b.f ?? 0) - (a.f ?? 0))[0];
  const upWays = (gear: typeof climbGear) => (world && here ? outsideClimbs(world, here.id, gear).filter((e) => e.via === "enter") : []);
  const airGear: AirGear | null = world && here && character ? (() => {
    const fly = airFlyer ? upWays({ flying: airFlyer.n }) : [];
    return {
      strength: character.abilityScores?.strength ?? 10,
      size: String((speciesFacts as any)?.size ?? "Medium"),
      swim: swimPace(speciesFacts?.speed?.swim ? `swim ${speciesFacts.speed.swim} ft.` : "", speciesFacts?.speed?.walk ?? 30),
      g: gravityOf(world, here.id, ((character.equipment ?? []) as string[]).some((n) => /gravity generator/i.test(n) && running(n))).g,
      // (a grappling harpoon in the armour, a harpoon reel on a weapon, a wrist-mounted hook fire and reel as a hook does)
      hook: climbGear.shot ? hookStats(climbGear.shot) : (() => { const h = fightItems.find((x) => x.fight.harpoon); return h ? hookStats({ name: h.source.split(": ").pop()!, range: h.fight.harpoon!.range[0], long: h.fight.harpoon!.range[1], cable: h.fight.harpoon!.cable }) : undefined; })(),
      leap: fightItems.some((x) => x.fight.jump) ? Math.max(...fightItems.map((x) => x.fight.jump ?? 1)) : undefined,
      fly: airFlyer ? { name: airFlyer.n, feet: airFlyer.f!, on: running(airFlyer.n) } : undefined,
      ways: {
        leap: upWays({ reach: climbGear.reach }).length > 0,
        hook: upWays({ hookFeet: climbGear.hookFeet, lineFeet: climbGear.lineFeet }).length > 0,
        fly: fly.length > 0,
        up: fly.length ? Math.min(...fly.map((e) => (world!.areas[e.to]?.layout?.level ?? 1) * LEVEL_H)) : undefined,
      },
    };
  })() : null;
  const airKey = JSON.stringify(airGear);
  useEffect(() => { useAir.getState().setGear(airGear); }, [airKey]);
  const pounds = (n: string) => weightOf(factsOf(n)?.weight);
  // Searched by the law at a customs post or checkpoint, or landing at a port where it is policed (house rule): contraband carried
  // openly is seized, what is hidden only if the searcher's Investigation finds it
  // ---- A stop and search in real time (2026-11-03; the shooter mode: shared/logic STOP). The scan runs while the party stands there: walking
  // off makes the officer warier, running more, standing still and flying casual less. Before it ends the party may try a mind trick (one of
  // its powers that works on a mind not yet hostile; the weak-minded fall for it), a disguise (a power that changes how it looks, or a
  // disguise kit: once), a bribe, or run, or fight.
  const [stop, setStop] = useState<(StopState & { areaId: string; why: string }) | null>(null);
  const stopLive = !!stop && !stop.outcome;
  useEffect(() => {
    if (!stopLive) return;
    const id = setInterval(() => {
      const moving = performance.now() - stance.movedAt < 250;
      setStop((s) => (s && !s.outcome ? { ...s, ...stopTick(s, 0.1, { moving, running: moving && useRun.getState().run }) } : s));
    }, 100);
    return () => clearInterval(id);
  }, [stopLive]);
  useEffect(() => {
    if (!stop?.outcome) return;
    const s = stop;
    setStop(null);
    if (s.outcome === "waved") toast.success(`${s.why}: the officer looks you over and waves you through (house rule: the stop and search).`);
    else if (s.outcome === "searched") searchParty(s.areaId, s.why, Math.max(1, stopSearchTotal(s) - (SEARCH_BONUS[Math.min(3, s.law)] ?? 0)));
    else if (s.outcome === "ran") { toast.error(`${s.why}: you bolt. The law is after you.`); void callTheLaw(s.areaId, "trespass"); }
    else if (s.outcome === "fought") { toast.error(`${s.why}: you go for your weapon.`); void callTheLaw(s.areaId, "assault"); }
  }, [stop?.outcome]);
  // The world's pull here (shared/logic gravityOf, house rule): a gravity generator running makes it standard
  const gravityNow = () => (world && here ? gravityOf(world, here.id, protections().generators.includes("gravity")) : { g: 1, label: "standard" });
  // A fall outside a fight (shared/logic fallPlan and fallOutcome; the book's 1d6 a 10 ft., and the house rules: the world's pull, heavy
  // armour's d8s, flight or a repulsor pack running sets down, a jetpack or rocket boots carried fired in a burst, a jump's landing).
  // As with a pit trap, a fall outside a fight never takes the last hit point (house rule). Null when a check was cancelled.
  const fallGear = (jumped: boolean): FallGear => {
    const carried = (character?.equipment ?? []) as string[];
    const flies = (n: string) => !!accessoryOf({ name: n, description: factsOf(n)?.description }).fly;
    const flying = carried.find((n) => running(n) && flies(n));
    const body = character ? equippedNow(character).body : undefined;
    return {
      heavy: !!body && /heavy/i.test(String(factsOf(body)?.armorClassification ?? "")),
      flying,
      descent: carried.find((n) => /repulsor pack/i.test(n) && running(n)),
      // (the shooter mode has no check for the burst: the player fires the pack before the ground, Space or Left Shift, or hits it)
      burst: flying || playMode === "shooter" ? undefined : carried.find((n) => !running(n) && flies(n)),
      jumped,
    };
  };
  const fallDamage = (dice: number, sides: number, halved: boolean) => {
    // (emergency landing braces in the armour take the fall at half: FightFacts.fallHalf, the reaction always taken)
    const braces = ((character as any)?.itemFight ?? []).some((x: { fight: FightFacts }) => x.fight.fallHalf);
    const half = halved || braces;
    if (playMode === "shooter") return passiveDamage(dice, sides, half);
    const rolled = Array.from({ length: dice }, () => die(sides)).reduce((a, b) => a + b, 0);
    return half ? Math.floor(rolled / 2) : rolled;
  };
  // A glowrod switched on, or a luminous weapon: the party's own light (also lights the 3D map round it: LocalMap useCarriedLight)
  const carriedLight = ((character?.equipment ?? []) as string[]).some((n) => /^glowrod/i.test(n) && running(n)) || (character ? carriedWeapons(character).some((w) => w.properties.some((p) => /^(luminous|bright)/i.test(p))) : false);
  useEffect(() => { useCarriedLight.setState({ on: carriedLight }); }, [carriedLight]);
  const protections = (): Protections => ({
    wearing: wearingNow,
    carried: (character?.equipment ?? []) as string[],
    resist: [...wearingNow.flatMap((n) => suitFacts(n)?.resist ?? []), ...speciesTraits.flatMap((t) => Array.from(String(t.description ?? "").matchAll(/resistance to (\w+) damage/gi)).map((m) => m[1].toLowerCase()))],
    darkvision: speciesTraits.some((t) => /^darkvision/i.test(t.name)) || ((character as any)?.itemSenses?.darkvision ?? 0) > 0,
    light: carriedLight,
    generators: ((character?.equipment ?? []) as string[]).filter((n) => running(n)).map((n) => (/heat generator/i.test(n) ? "cold" : /gravity generator/i.test(n) ? "gravity" : "")).filter(Boolean) as EnvHazard[],
    water: supplies.water > 0,
    air: (() => { const b = breather(); return b ? play.air?.[b] ?? airCapacity(b) : 0; })(),
    gills: speciesTraits.some((t) => /breathe air and water|can breathe water|breathe underwater/i.test(String(t.description ?? ""))),
    suits: Object.fromEntries(wearingNow.map((n) => [n, suitFacts(n)?.protects ?? []])),
  });
  // ---- What the character carries (Player's Handbook, Lifting and Carrying; the Variant: Encumbrance on by default): everything in the
  // pack counts. Before 2026-10-26 the companions and beasts silently took whatever went over half the capacity, so the pack's weight
  // hardly ever told (the user: "it ignores the weight of the player inventory"); now only a hovercart pushed along takes its 2,000 lb (since then a cart on the map, `carts`),
  // and companions and beasts carry what is loaded onto them (`loadOnto`), up to their own capacity (`carryingCapacity`)
  const variantOn = play.encumbrance !== "basic";
  // (a hovercart is a cart on the map since 2026-10-26, holding what is loaded into it: `carts`; one folded in the pack weighs its 150 lb)
  const otherCarriers = () => 0;
  // What a companion or a beast carries for the party, and what it can
  const carrierLoad = (c: Companion) => ({ weight: Math.round((c.pack ?? []).reduce((n, name) => n + pounds(name), 0) * 10) / 10, capacity: carryingCapacity(c, transport?.mounts ?? []) });
  const loadNow = () => {
    const names = (character?.equipment ?? []) as string[];
    const items = names.map((n) => {
      const f = factsOf(n);
      return { name: n, weight: f?.weight, containerLb: f?.equipmentCategory === "Storage" ? containerOf({ name: n, description: f?.description })?.lb : undefined };
    });
    // (a utility vest worn: its light items carried free, read from its text, "the wearer can carry up to 10 light items (up to 1.00 lb each)")
    const vest = wearingNow.map((n) => accessoryOf({ name: n, description: factsOf(n)?.description }).carryFree).find(Boolean);
    return loadOf(items, { strength: Number(character?.abilityScores?.strength) || 10, size: (speciesFacts as any)?.size, variant: variantOn, others: otherCarriers(), freeItems: vest, build: featureBuild(character) });
  };
  // (at the helm of a submersible the party breathes the craft's air: shared/logic "Over the water")
  const afloatIn = (Array.isArray(campaign?.vehicles) ? (campaign.vehicles as PartyVehicle[]) : []).find((v) => v.id === play.afloat);
  const hazardsHere = (world && here ? hazardsAt(world, here.id, clockMinutes) : []).filter((h) => !(h.hazard === "underwater" && isSubmersible(afloatIn)));
  const exposures = hazardsHere.map((h) => ({ why: h.why, ...exposure(h.hazard, protections()) }));
  // The place the party has just set out from (2026-10-30: a party that left a street under the sea drowned on the way, because the trip's
  // hours passed on the clock a moment before the new place came in): no exposure is counted there until the party is somewhere else
  const departed = useRef<string | null>(null);
  useEffect(() => {
    if (departed.current && here?.id !== departed.current) departed.current = null;
  }, [here?.id]);
  useEffect(() => {
    if (!character || !world || !here || inCombat || dead || departed.current === here.id) return;
    const now = clockMinutes;
    const live = exposures.filter((e) => !e.safe || e.breathing);
    const kinds = live.map((e) => e.hazard).join(",");
    const ex = play.exposure;
    if (!kinds) {
      if (ex) patchPlay({ exposure: undefined });
      return;
    }
    if (!ex || ex.areaId !== here.id || ex.kinds !== kinds) {
      patchPlay({ exposure: { areaId: here.id, kinds, since: now, last: now, hours: 0 } });
      const bad = live.filter((e) => !e.safe);
      if (bad.length) toast.warning(`${bad.map((e) => `${e.why}: ${HAZARD_HOUR[e.hazard].text}`).join(" ")}`);
      return;
    }
    const minutes = now - ex.last;
    if (minutes < 5) return;
    const changes: Record<string, any> = {};
    const air = { ...(play.air ?? {}) };
    // Breathing from a suit or respirator
    const b = breather();
    if (b && live.some((e) => e.breathing)) {
      const left = Math.max(0, (air[b] ?? airCapacity(b)) - minutes);
      air[b] = left;
      if (left <= 0) toast.error(`${b}: out of air. Get out, or refill it from an oxygen tank.`);
      else if (left <= 30 && (play.air?.[b] ?? airCapacity(b)) > 30) toast.warning(`${b}: ${left} minutes of air left.`);
    }
    // Under water with nothing to breathe: the breath runs out (Player's Handbook, Suffocating), then the character drops
    const drowning = live.find((e) => e.hazard === "underwater" && !e.safe);
    if (drowning) {
      const breath = breathRule(modifier(character.abilityScores?.constitution)).minutes;
      if (now - ex.since >= breath && character.currentHp > 0) {
        changes.currentHp = 0;
        toast.error(`You run out of breath under the water and go down (Player's Handbook, Suffocating): at 0 hit points, dying.`);
      } else if (!ex.hours && now - ex.since < breath) toast.warning(`Holding your breath: ${Math.max(0, Math.round(breath - (now - ex.since)))} minutes left.`);
    }
    // Each full hour unprotected: the hazard's save
    const hours = Math.floor((now - ex.since) / 60);
    let hp = changes.currentHp ?? character.currentHp;
    let tired = character.exhaustionLevel ?? 0;
    const conditions = new Set<string>(character.conditions ?? []);
    const notes: string[] = [];
    for (let h = ex.hours + 1; h <= hours; h++) {
      for (const e of live.filter((x) => !x.safe && x.hazard !== "underwater")) {
        const rule = HAZARD_HOUR[e.hazard];
        let failed = !rule.save;
        if (rule.save) {
          const armorHeavy = e.hazard === "heat" && /medium|heavy/i.test(String(equippedNow(character).body ? factsOf(equippedNow(character).body!)?.armorClassification ?? "" : ""));
          const a = d20();
          const roll = armorHeavy ? Math.min(a, d20()) : a;
          const save = roll + modifier(character.abilityScores?.[rule.save]) + ((character.savingThrowProficiencies ?? []).map((x: string) => x.toLowerCase()).includes(rule.save) ? proficiency : 0);
          const dc = (rule.dc ?? 10) + (e.hazard === "heat" ? h - 1 : 0);
          failed = save < dc;
          notes.push(`${e.why}, hour ${h}: ${rule.save.slice(0, 3)} save ${save} against DC ${dc}, ${failed ? "failed" : "made"}`);
        }
        if (!failed) continue;
        if (rule.exhaustion) tired = Math.min(6, tired + 1);
        if (rule.damage) {
          const resisted = protections().resist.includes(rule.type ?? "");
          const amount = Math.max(1, Math.floor(rollDamage(rule.damage, false) / (resisted ? 2 : 1)));
          hp = Math.max(1, hp - amount);
          notes.push(`${amount} ${rule.type}`);
        }
        if (rule.condition) conditions.add(rule.condition);
      }
    }
    if (hours > ex.hours) {
      if (hp !== character.currentHp) changes.currentHp = hp;
      if (tired !== (character.exhaustionLevel ?? 0)) changes.exhaustionLevel = tired;
      if (conditions.size !== (character.conditions ?? []).length) changes.conditions = [...conditions];
      if (notes.length) toast.warning(notes.join("; ") + ". (House rules where the books give none; the DMG's for cold and heat.)");
    }
    if (Object.keys(changes).length) saveCharacter(changes);
    patchPlay({ exposure: { ...ex, last: now, hours }, air });
  }, [clockMinutes, here?.id, inCombat]);

  // ---- Vehicles and the ground routes between settlements
  const vehicles: PartyVehicle[] = Array.isArray(campaign?.vehicles) ? campaign.vehicles : [];
  const inBuildingsHere: { building: Area; vehicle: Vehicle }[] = world && here
    ? [here, ...trailOf(world, here.id), ...childrenOf(world, here.id)].filter((a, i, all) => a.kind === "building" && all.indexOf(a) === i).flatMap((b) => (b.vehicles ?? []).map((v) => ({ building: b, vehicle: v })))
    : [];
  // Who is talking and where, for the spoken replies (components/Play/TalkPanel.tsx; the local model sees only this card)
  const talkPlayer = { name: String(character?.name ?? "The player"), species: character?.species, class: klass?.name ?? character?.class, alignment: character?.alignment };
  // What the people of the world know of the party, for their talk among themselves (LocalMap useTalkWorld)
  useEffect(() => useTalkWorld.setState({ standing, party: talkPlayer.name }), [standing, talkPlayer.name]);
  // What the pit has on today and what is said of it (shared/logic/pitbets.ts), for the bouts the map shows and the people's talk of them
  // (worked out again every half hour of the clock: a bout is over half an hour after it begins)
  const pitHalfHour = Math.floor(clockMinutes / 30);
  useEffect(() => {
    if (!world || !here || !monsterData) return void useTalkWorld.setState({ pit: [], matches: [] });
    const settlement = trailOf(world, here.id).find((a) => a.kind === "settlement");
    const arenas = settlement ? pitArenasIn(world, settlement.id) : [];
    const monsters = monsterData as unknown as Sw5eMonster[];
    const minute = pitHalfHour * 30;
    useTalkWorld.setState({ pit: arenas.flatMap((a) => pitNews(a, minute, monsters)), matches: arenas.flatMap((a) => cardFor(a, dayOf(minute), monsters)) });
  }, [world, here?.id, pitHalfHour, monsterData]);
  // A warm contact who rings (shared/logic/comms.ts incomingCall: house rule); the page says so once a day each and the Comms tab offers the answer
  const ringing = useMemo(() => {
    if (!world || !commsOf(character?.equipment)) return null;
    const people = Object.entries(standing.regard ?? {}).flatMap(([id, regard]) => {
      const found = findOccupant(world, id);
      if (!found || !found.occupant.loadout?.some((n) => /^(commlink|holocomm)/i.test(n))) return [];
      return [{ id, regard, reasons: [...(workFrom(world, found.occupant, found.area.id).length ? ["they have work for you, if you want it"] : []), "to ask how you are getting on", "to tell you what they heard in town"] }];
    });
    return incomingCall(dayOf(clockMinutes), clockMinutes % 1440, people);
  }, [world, standing, character?.equipment, clockMinutes]);
  // Shouts in a turn-based fight (lib/barks.ts)
  useEffect(() => (inCombat ? watchFight({ scene: talkScene(), player: talkPlayer.name }) : undefined), [inCombat]);
  const rungFor = useRef("");
  useEffect(() => {
    if (!ringing || !world) return;
    const key = `${dayOf(clockMinutes)}|${ringing.id}`;
    if (rungFor.current === key) return;
    rungFor.current = key;
    sfx.comms();
    toast(`${personById(world, ringing.id)?.name ?? "Someone"} is calling you (Comms tab).`);
  }, [ringing]);
  const talkScene = (): string => {
    if (!world || !here) return "";
    const trail = trailOf(world, here.id);
    const planet = trail.find((a) => a.kind === "planet");
    const town = trail.find((a) => a.kind === "settlement");
    const law = lawAt(world, here.id);
    return [
      `${here.name}${town && town.id !== here.id ? `, in ${town.name}` : ""}${planet ? `, on ${planet.name}${planet.type ? ` (a ${planet.type} world)` : ""}` : ""}. It is ${clockText(useClock.getState().minutes)}.`,
      law >= 2 ? "The law is strict here." : law === 0 ? "There is little law here." : "",
      here.description ? String(here.description).slice(0, 160) : "",
    ].filter(Boolean).join(" ");
  };

  // Fights: what each side brings, and how each kind begins (components/Play/FightStart.tsx)
  const {
    pitBout, roadFight, fightAroundParty, foe, startPitBout, fight, combatKit, restGear, startFight, allyOf, mountStat, ammoKit, launchBout, keepPitHp,
    bankPit, exitPit, combatItems,
  } = useFightStart({
    initiateCombat, playMode, latestWorld, world, beasts, character, play, shooterAt, hereId, campaignId, itemFacts, factsOf, level, wornTraits,
    running, loadNow, skilled, hpCap, wearingNow, suitFacts, exposures, tierOf, weaponFits, addictionLevel, riding, knownPowers, powerFacts, rangeFeet,
    equipmentData, pitPending, lastSavedHp, saveCharacter, pitBase, inCombat, fightArea, fightAreas, setPitOpen, pitFrom, saveCampaign,
    commitDowntime: (...a) => commitDowntime(...a), roadHit, setRoadHit, here, vehicles, travel: (...a) => travel(...a), roadPending, roadFightRef, lastSavedPoints,
    lastSavedOther, lastSavedUses, fightBegun, fighterNow, party, districtHere, autoFought, alert, setWatch, cameFrom, hostiles, gearOf, usesLeft,
    isOrganic, speed, healFor, consume, takeSubstance: (...a) => takeSubstance(...a), clockNow, hitDie, fightItems,
  });

  // Toggle sidebar
  const toggleSidebar = () => {
    setShowSidebar(!showSidebar);
  };

  // Going somewhere: on foot, by ride, by ship, and the rides themselves (components/Play/Journeys.tsx)
  const {
    buyTransport, travel, ridesFor, leaveBy, acquireShip, refuel, rideText, travelText, tripNote, stealVehicle, takeVehicle, mendVehicle, tripLegDone,
  } = useJourneys({
    here, world, fromRoom, coopHere, openRoom: (...a) => openRoom(...a), vehicles, character, level, equipmentData, setTrip, tripBy, setRoadHit,
    loadNow, saveCharacter, play, patchPlay, supplies, liveDays: (...a) => liveDays(...a), departed, pass, ships, setCameFrom, searchParty: (...a) => searchParty(...a), explore, playMode, sneaking,
    stealthRoll, clockNow, saveCampaign, trip, roadFight, clockMinutes, hostiles, allowed, cameFrom, unseen, alert, unlock, afterHours, breakIn,
    lawUnseen, askCheck, fallOutside: (...a) => fallOutside(...a), wearingNow, carries, abilityCheck, skilled, cancelledCheck, lockKit, trainedWith, latestWorld, passageRate,
    fuelCap, protections, transport, party, beasts, riding, toolsCarried, toolRoll, newId, ledger, traderLedger, beastsFull, mountStat, mountsTable,
    saveParty,
  });

  // Caches are out of reach while those who stopped the party, or let it pass, are watching
  const lootWatched = hostiles.length > 0 && (allowed || alert >= ALERT.questioning);
  const OPENS = ["system", "planet", "settlement", "building"];

  // The law stopping and searching the party, and what can be done about a watch (components/Play/LawAndWatch.tsx)
  const {
    searchParty, fallOutside, watchButtons, stopPanel,
  } = useLawAndWatch({
    here, alert, abilityCheck, skilled, cancelledCheck, setWatch, character, stop, saveCharacter, setStop, world, clockNow, latestWorld, queryClient,
    gameCharacterId, factsOf, fightItems, playMode, ships, gravityNow, fallGear, askCheck, fallDamage, lastSavedHp, allowed, inCombat, dead, skillGate,
    fight,
  });
  // Aboard the party's own ship (see "Ships in the round" in shared logic): its deck is a room of a
  // building that stands where the ship does. The pilot's seat opens the helm, which lists every
  // take-off, landing and jump from there; the ramp leads out.
  const aboardId = aboardShipId(here);
  const aboardShip = aboardId ? ships.find((s) => s.id === aboardId) : undefined;

  // Rest, substances and the days going by (components/Play/RestAndBody.tsx)
  const {
    endHigh, takeSubstance, endLow, liveDays, revive, shortRest, rest, waitFor, until,
  } = useRestAndBody({
    die, isOrganic, party, beasts, play, character, inCombat, lastSavedOther, hitDiceLeft, hpCap, hitDie, lastSavedHp, consume, lastSavedPoints,
    saveCharacter, saveCampaign, pass, level, dayPlace, baseHere, world, here, wearingNow, faceOf, aboardShip, knownPowers, clockNow, addictionLevel,
    ownD20, restTool, toolsCarried, toolInfo, proficiency, toolRoll, weaponFits, supplies, queryClient, gameCharacterId, factsOf,
  });
  const [helmOpen, setHelmOpen] = useState(false);
  const openRoom = (exit: Exit, aboard: boolean) => {
    if (!world) return;
    const crafts = craftsFor(exit, aboard);
    if (!crafts.some((c) => !c.blocked)) return void toast.error("Nothing can take the party there just now.");
    proposeTravel({ exit, crafts, title: world.areas[exit.to]?.name ?? "the next place", ship: !!exit.needsShip, aboard });
  };
  useEffect(() => {
    const room = coopRoom;
    if (!coopHere || !room || room.phase !== "underway" || !coopMe || !room.pending.includes(coopMe) || !world) return;
    const unit = unitsOf(room).find((u) => u.leader === coopMe);
    const craft = unit && room.crafts.find((c) => c.id === unit.craft);
    if (!unit || !craft) return;
    const exit = room.exit as Exit;
    if (room.aboard) {
      const ship = craft.shipId ? ships.find((s) => s.id === craft.shipId) : undefined;
      if (!ship) return;
      if (aboardShip?.id !== ship.id) {
        // Its deck stands already: the server puts the crew aboard. Else the pilot makes the deck by boarding, and the crew follows.
        if (!(craft.deck && world.areas[craft.deck]) && boarding.current !== room.id) {
          boarding.current = room.id;
          boardNow(ship);
        }
        return;
      }
      if (launched.current === room.id) return;
      launched.current = room.id;
      fromRoom.current = true;
      try { if (flyShip(exit)) arrivedTravel(); else cancelTravel(); } finally { fromRoom.current = false; }
      return;
    }
    if (launched.current === room.id) return;
    launched.current = room.id;
    const found = ridesFor(exit).find((r) => r.id === craft.rideId);
    const ride = found ? { ...found, ...(found.blocked && /^seats/.test(found.blocked) ? { blocked: undefined } : {}) } : undefined;
    fromRoom.current = true;
    forceShip.current = craft.kind === "ship" ? craft.shipId : craft.rideId === "passage" ? "passage" : undefined;
    try { travel(exit, ride); } finally { fromRoom.current = false; forceShip.current = undefined; }
  }, [coopRoom, coopMe, aboardShip?.id, !!world]);
  // The companions and beasts that follow this player are told to the others, who draw them walking behind their owner
  useEffect(() => {
    if (!coopHere) return;
    sharePets([...party, ...beasts.filter((b) => b.id !== riding?.id)].map(({ id, name, kind, hp, role, species, creature, size, statBlock }) => ({ id, name, kind, hp, role, species, creature, size, statBlock })));
  }, [coopHere, JSON.stringify([...party, ...beasts].map((c) => [c.id, c.name, c.hp > 0, c.kind])), riding?.id]);
  // A pilot's crew in a speeder (co-op): the road leg is streamed to them, and a gunner among them fires the speeder's gun instead of a crewmate
  const roadCrew = (() => {
    if (!coopHere || !coopRoom || coopRoom.phase !== "underway" || !coopMe) return null;
    const unit = unitsOf(coopRoom).find((u) => u.leader === coopMe);
    const others = unit ? unit.crew.filter((id) => id !== coopMe) : [];
    return unit && others.length ? { pilot: true, gunner: others.some((id) => coopRoom.seats[id]?.role === "gunner") } : null;
  })();

  // What a tap or a key on the map does (components/Play/Act.tsx)
  const {
    act,
  } = useAct({
    exits, world, here, inCombat, dead, exploring, leaveBy, encounterHere, districtHere, character, clockMinutes, clockNow, level, latestWorld,
    saveCampaign, learner, saveCharacter, closeEncounter, standing, pass, equipmentData, fightArea, fightAreas, playMode, fightAroundParty, foe,
    lastSavedHp, lastSavedPoints, lastSavedOther, lastSavedUses, play, fightBegun, initiateCombat, fighterNow, combatKit, party, allyOf, buildingHere,
    pieceTypeFor, baseHere, setPicked, OPENS, setViewId, switchOn: (...a) => switchOn(...a), switchOff: (...a) => switchOff(...a), fallOutside,
    lawUnseen, travel, climbGear, airFlyer, skilled, proficiency, gravityNow, fallGear, fallDamage, setCameFrom, setTableGame, scene, setHelmOpen,
    disembarkNow: (...a) => disembarkNow(...a), vehicles, patchPlay, harvest, lootWatched, takeLoot, aboardShip,
  });

  // What is being looked at, and the way down to it from the galaxy
  const view: Area | null = world && hereId ? world.areas[viewId ?? ""] ?? world.areas[viewOf(world, hereId)] : null;
  const viewTrail = world && view ? trailOf(world, view.id).filter((a) => a.kind !== "region") : [];
  const onFoot = !!view && !!here && view.kind === "building" && (view.id === here.id || view.id === here.parentId);
  // The droid customizations a dealer (or a scrapyard) sells today; bought, one is carried as an item, to fit later or at once
  // Every enhanced item's name, type, rarity and subtype: what the droid dealers, surgeons and technicians draw their stock from
  const { data: enhancedRows = [] } = useQuery<any[]>({
    queryKey: ["enhanced-rows-all"],
    queryFn: async () => (await (await fetch("/api/sw5e/enhancedItems?fields=id,name,type,searchableRarity,subtype")).json()) as any[],
    staleTime: Infinity,
  });
  const droidPartRows = useMemo(() => enhancedRows.filter((e) => e.type === "DroidCustomization"), [enhancedRows]);
  // What the shop the party is in shows today: the droids of the day on its plinths, the customizations it sells on its shelves
  const showroomKey = `${here?.id}|${today}|${droidStats.length}|${droidPartRows.length}|${enhancedRows.length}|${equipmentData.length}|${JSON.stringify(here?.occupants.map((o) => [traderLedger(o.id).bought, traderLedger(o.id).stolen]) ?? [])}`;
  useEffect(() => {
    const room = world && here?.kind === "room" ? world.areas[here.id] : undefined;
    if (!world || !room) {
      useDisplay.getState().set({ droids: {}, shelves: {} });
      return;
    }
    const trader = room.occupants.find((o) => o.trade === "droids");
    let droids: Record<string, { name: string; price: number }> = {};
    let shelves: Record<string, string[]> = {};
    if (trader && droidStats.length) {
      const bought = traderLedger(trader.id).bought;
      droids = Object.fromEntries(droidDisplay(world, room.id, today, droidStats, bought).map(({ plinth, line }) => [plinth, { name: line.name, price: line.price }]));
      const parts = droidPartsStock(world, trader, room.id, today, droidPartRows, bought).map((l) => itemRef(l.name)?.model).filter((m): m is string => !!m);
      shelves = Object.fromEntries((room.layout?.assets ?? []).filter((a) => /droid parts shelf|display case/i.test(a.name)).map((a) => [a.id, parts]));
    }
    // A shop's shelves show what is left of its stock: the models of the items dealt out to each piece (see shelfStock), a few of each
    const shopkeeper = room.occupants.find((o) => o.role === "merchant" && waresOf(o) && o.trade !== "droids");
    if (shopkeeper && equipmentData.length && /sales floor/i.test(room.name)) {
      const lines = stockOf(world, shopkeeper, room.id, equipmentData as any, today, customer, ledger).filter((l) => l.category !== "Vehicle" && l.category !== "Mount");
      for (const [id, onPiece] of Object.entries(shelfStock(room, lines))) {
        const models = onPiece.flatMap((l) => Array.from({ length: Math.min(3, l.quantity) }, () => itemRef(l.name)?.model)).filter((m): m is string => !!m);
        if (models.length) shelves[id] = models;
      }
    }
    // The parts bins show the models of the modifications the room's seller has today
    const seller = room.occupants.map((o) => modStock(world, o, room.id, today, enhancedRows, traderLedger(o.id).bought)).find((lines) => lines.length);
    const mods = (seller ?? []).map((l) => itemRef(l.name)?.model).filter((m): m is string => !!m);
    if (mods.length) for (const a of room.layout?.assets ?? []) if (/parts bin/i.test(a.name) && !shelves[a.id]) shelves[a.id] = mods;
    useDisplay.getState().set({ droids, shelves });
  }, [showroomKey]);
  // ---- Ship parts and the work on a ship (2026-10-21; shipyard.ts): bought from a scrapyard or a shipyard, carried in the hold
  // (playState.shipParts), fitted by a shipyard (its fee, no check) or by the crew (the material cost already paid, a workforce, days of
  // the clock and an Intelligence (Mechanic's Kit) check by whoever leads)
  const shipParts: ShipPart[] = play.shipParts ?? [];

  // The party's ship: boarding, flying, and its fights settled (components/Play/ShipHelm.tsx)
  const {
    craftsFor, boardNow, flyShip, disembarkNow, shipButton, finishSpaceFight, goToMember, finishShipFight,
  } = useShipHelm({
    world, here, saveCampaign, character, ships, shipRows, level, crewMembers, playMode, party, skilled, setSpaceFight, coopHere, spaceFight, standing,
    pass, lastSavedHp, shipParts, saveCharacter, setCameFrom, aboardShip, setHelmOpen, inCombat, dead, exploring, fromRoom, openRoom, shipBusy,
    explore, tripBy, ridesFor, vehicles, hostiles, shipFight, acquireShip, heistOf,
  });
  const saveParts = (next: ShipPart[], extra: Record<string, any> = {}) => saveCharacter({ playState: { ...play, shipParts: next }, ...extra });
  const shipsAt = (settlementId?: string) => ships.filter((x) => x.areaId === settlementId);
  const partSize = (settlementId?: string) => shipsAt(settlementId)[0]?.size ?? ships[0]?.size ?? "Small";
  const partRow = (part: Pick<ShipPart, "kind" | "name">) => (part.kind === "mod" ? shipModNamed(part.name) : undefined);
  const enhancedValueOf = (e: any) => enhancedValue({ id: e.id, name: e.name, searchableRarity: e.searchableRarity, type: e.type });

  // Where a ship is: its hangar's settlement, or the settlement it sits in, or the planet it is in orbit over
  const shipPlace = (sh: PartyShip) => {
    if (!world) return "";
    const at = sh.hangar ?? sh.areaId;
    const settlement = [...trailOf(world, at)].reverse().find((a) => a.kind === "settlement");
    if (settlement) return `berthed at ${settlement.name}`;
    const planet = [...trailOf(world, at)].reverse().find((a) => a.kind === "planet");
    return planet ? `in orbit over ${planet.name}` : "berthed at a port";
  };

  // ---- Cards and panels for companions, droids, captives, beasts, games and tools
  const watched = hostiles.length > 0;
  const carriesAny = (test: (name: string) => boolean) => (character?.equipment ?? []).some((n: string) => test(n));

  // A game of chance, five rounds (Wretched Hives, "Gambling (Uptime)"), against the house or a person
  const gamblePanel = (against: string, label: string, opponentBonus: number, house = false) => {
    if (!setsCarried.length) return null;
    const mine = gamble?.against === against ? gamble : null;
    const set = mine?.set ?? setsCarried[0];
    return (
      <div className="mt-2 border-t border-gray-600 pt-2 text-xs" data-testid="gamble">
        {!mine && (
          <>
            <p className="font-semibold text-amber-200">{house ? "Play against the house" : `A game with ${label}`}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <select className="h-7 rounded bg-gray-700 px-1" value={gambleSet || setsCarried[0]} onChange={(e) => setGambleSet(e.target.value)} aria-label="Gaming set">
                {setsCarried.map((n) => <option key={n} value={n}>{n}{trainedWith(n) ? "" : " (untrained)"}</option>)}
              </select>
              <input type="number" className="h-7 w-20 rounded bg-gray-700 px-1" min={GAMBLE_STAKE[0]} max={Math.min(GAMBLE_STAKE[1], character.credits ?? 0)} value={stake} onChange={(e) => setStake(Number(e.target.value))} aria-label="Stake" data-testid="gamble-stake" />
              <Button size="sm" disabled={inCombat || dead || watched} onClick={() => startGamble(against, label, gambleSet || setsCarried[0], opponentBonus, house)} data-testid="gamble-start">
                {realGameOf(gambleSet || setsCarried[0]) ? "Quick game" : "Play"} for {stake} cr
              </Button>
              {!house && realGameOf(gambleSet || setsCarried[0]) && (
                <Button size="sm" variant="outline" disabled={inCombat || dead || watched} onClick={() => startDuel(realGameOf(gambleSet || setsCarried[0])!, label, opponentBonus)} data-testid="gamble-real">
                  Play it properly ({realGameOf(gambleSet || setsCarried[0])})
                </Button>
              )}
            </div>
            <p className="text-gray-400">Five checks; {house ? `the house wants ${GAMBLE_HOUSE_DC}` : "a contest: bluffing beats the game, the game beats reading, reading beats bluffing"}. Stake {GAMBLE_STAKE[0]} to {GAMBLE_STAKE[1].toLocaleString()}.</p>
          </>
        )}
        {mine && (
          <>
            <p className="font-semibold text-amber-200">{mine.set} against {house ? "the house" : label}: round {Math.min(GAMBLE_ROUNDS, mine.round + (mine.result ? 0 : 1))} of {GAMBLE_ROUNDS}, {mine.wins} won, stake {mine.stake}</p>
            <ul className="text-gray-300">{mine.log.map((line, i) => <li key={i}>{line}</li>)}</ul>
            {!mine.result && (
              <div className="mt-1 flex flex-wrap gap-1">
                {approaches.filter((a) => !(house && a.id !== "game") && !(a.needsTraining && !trainedWith(mine.set))).map((a) => (
                  <Button key={a.id} size="sm" variant="outline" className="h-auto whitespace-normal text-left" onClick={() => gambleRound(a.id)} data-testid={`gamble-${a.id}`}>
                    {a.label}
                  </Button>
                ))}
              </div>
            )}
            {mine.result && (
              <div data-testid="gamble-result">
                <p className={mine.result.change > 0 ? "text-green-300" : mine.result.change < 0 ? "text-red-300" : ""}>{mine.result.text} ({mine.result.change > 0 ? "+" : ""}{mine.result.change} credits{mine.result.debt ? `, debt ${mine.result.debt}` : ""})</p>
                {mine.result.complications.map((text) => <p key={text} className="text-yellow-300">Trouble: {text}</p>)}
                <Button size="sm" variant="outline" className="mt-1" onClick={() => setGamble(null)}>Leave the table</Button>
              </div>
            )}
          </>
        )}
      </div>
    );
  };
  const [gambleSet, setGambleSet] = useState("");
  // ---- Gear put on and powered gear (2026-10-21). Suits, clothes, masks and belts are put on (a few minutes, house rule); powered
  // gear runs on its charge (a glowrod 10 hours, a belt generator 10 minutes, a jetpack a minute a power cell ...: the item's text) and
  // is charged again by fitting a power cell, or free at a power source (a settlement or the party's ship, an hour: house rule)
  const POWERED: [RegExp, number][] = [[/^glowrod/i, 600], [/heat generator|gravity generator/i, 10], [/jetpack|propulsion pack|repulsor pack/i, 10], [/rocket boots|stealth field generator/i, 1], [/rocketpack/i, 5], [/underwater respirator/i, 120], [/^commlink/i, 600]];
  const rating = (name: string) => POWERED.find(([re]) => re.test(name))?.[1] ?? 0;
  const perCell = (name: string) => {
    const a = accessoryOf({ name, description: factsOf(name)?.description });
    return a.perCell ? a.minutes ?? 1 : /underwater respirator/i.test(name) ? 60 : rating(name);
  };
  const chargeOf = (name: string) => (running(name) ? Math.max(0, Math.round(((play.running![name] ?? 0) - clockNow()) * 10) / 10) : play.charge?.[name] ?? rating(name));
  // Flight gear switched on slows the clock to real time (house rule, 2026-11-02, both modes): the clock runs a minute each real second, so a
  // jetpack's "1 minute per power cell" was a second of flight and the party fell out of the air. While it burns a minute on the clock is a
  // minute, so the charge is the book's and the clock agrees with it (see the clock's tick)
  const flyingGear = Object.keys(play.running ?? {}).some((n) => running(n) && !!accessoryOf({ name: n, description: factsOf(n)?.description }).fly);
  useEffect(() => setFlightOn(flyingGear), [flyingGear]);
  const atPowerSource = () => dayPlace().where !== "wild";
  const switchOn = (name: string) => {
    let left = chargeOf(name);
    // (the shooter mode fits a power cell from the pack by itself when the charge is out, as its guns reload from the pack: house rule)
    const carried = (character?.equipment ?? []) as string[];
    const cell = left <= 0 && playMode === "shooter" ? carried.indexOf("Power cell") : -1;
    if (cell >= 0) left = Math.min(rating(name), perCell(name));
    if (left <= 0) return void toast.error(`${name} is out of charge: fit a power cell${atPowerSource() ? " or recharge it here" : ""}.`);
    const powered = { ...play, running: { ...(play.running ?? {}), [name]: clockNow() + left }, charge: { ...(play.charge ?? {}), [name]: 0 } };
    if (cell >= 0) saveCharacter({ equipment: carried.filter((_, i) => i !== cell), playState: powered });
    else patchPlay({ running: powered.running, charge: powered.charge });
    toast.success(`${name} on${cell >= 0 ? " with a fresh power cell" : ""}: ${left >= 60 ? `${Math.round(left / 6) / 10} hours` : `${left} minute${left === 1 ? "" : "s"}`} of charge.`);
  };
  const switchOff = (name: string) => {
    patchPlay({ running: { ...(play.running ?? {}), [name]: 0 }, charge: { ...(play.charge ?? {}), [name]: chargeOf(name) } });
  };

  // ---- Enhanced items (Wretched Hives, "Enhanced Items"): attunement, stimpacs and the like,
  // cybernetic augmentation. What an item does is read from its text on the server (itemFacts).
  const factsOfItem = (name: string): ItemFacts | undefined => itemFacts?.[name.toLowerCase()];
  // "One ability score (chosen by the GM) decreases by 1": house rule, one of the others at random,
  // chosen when the item is attuned or installed and kept
  const sideFor = (f: ItemFacts) => {
    const raised = Object.keys(f.effects.raiseScores ?? {});
    const others = ITEM_ABILITIES.filter((a) => !raised.includes(a));
    return others[Math.floor(Math.random() * others.length)];
  };
  const withSide = (f: ItemFacts) => (f.effects.falls ? { ...(play.sides ?? {}), [f.name]: sideFor(f) } : play.sides);
  // What waits for a fight ends with it
  const wasFighting = useRef(false);
  useEffect(() => {
    if (inCombat) wasFighting.current = true;
    else if (wasFighting.current) {
      wasFighting.current = false;
      if ((play.buffs ?? []).some((b) => b.fight)) saveCharacter({ playState: { ...play, buffs: (play.buffs ?? []).filter((b) => !b.fight) } });
    }
  }, [inCombat]);
  const fitOf = (name: string): Fitted & { crystalMax?: string } => play.fitted?.[name] ?? { rarity: "Standard", mods: [] };
  const writeFit = (name: string, fit: Fitted & { crystalMax?: string }, extra: Record<string, any> = {}) =>
    saveCharacter({ ...extra, playState: { ...((extra.playState as any) ?? play), fitted: { ...(play.fitted ?? {}), [name]: fit } } });
  // The numbers a droid has with its customizations: plating sets a base, an unarmored formula
  // (13 + Dexterity) counts when better, and speed adds
  const droidWith = (c: Companion): Companion => {
    const stock = c.stock ?? { armorClass: c.armorClass, speed: c.speed };
    const list = (c.custom ?? []).map((n) => factsOfItem(n)).filter(Boolean) as ItemFacts[];
    let ac = stock.armorClass;
    for (const f of list) {
      if (f.effects.acSet) ac = Math.max(ac, f.effects.acSet);
      if (f.effects.acBase) ac = Math.max(ac, f.effects.acBase.base + (c.saves?.[f.effects.acBase.ability] ?? 0));
    }
    return { ...c, armorClass: ac, speed: stock.speed + list.reduce((n, f) => n + (f.effects.speed ?? 0), 0) };
  };
  const upgradeMotor = (c: Companion) => {
    const to = (c.motor ?? DROID_BASE_SLOTS) + 1;
    const cost = (DROID_MOTOR_COST[to] ?? 0) * (SIZE_TIME[(c.size ?? "medium").toLowerCase()] ?? 1);
    if (!cost || inCombat || dead) return;
    if ((character.credits ?? 0) < cost) return speed(`The motor upgrade costs ${money(cost)}.`);
    saveParty(party.map((x) => (x.id === c.id ? { ...x, motor: to } : x)), { credits: (character.credits ?? 0) - cost });
    saveCampaign(pass(8 * 60 * (SIZE_TIME[(c.size ?? "medium").toLowerCase()] ?? 1)));
    toast.success(`${c.name}'s motor now supports ${to} customizations (${money(cost)}).`);
  };

  // Who was picked out on the map, and the building whose counter or stall they stand at (a stallholder of the market in the district stands at a
  // stall, not at the building the party is in front of); `gate` is a sentry keeping the way into a room
  const occupantPick = (id: string) => {
    if (!here) return { o: undefined, holderId: "", gate: undefined };
    const ownO = (hereNow ?? here).occupants.find((x) => x.id === id);
    const nearB = !ownO && here.kind === "building" && world ? (districtAt(world, here.id)?.buildingIds ?? []).map((bid) => (scene ?? world).areas[bid]).find((b) => b?.occupants.some((x) => x.id === id)) : undefined;
    const o = ownO ?? nearB?.occupants.find((x) => x.id === id);
    const holderId = nearB?.id ?? here.id;
    const gate = !o && here.kind === "building" && world ? childrenOf(world, here.id).find((room) => room.occupants.some((x) => x.id === id)) : undefined;
    return { o, holderId, gate };
  };

  // ---- Downtime: the character's checks and what is kept (see DowntimePanel)
  const downtime: DowntimeState = { ...emptyDowntime(), ...((character?.playState as any)?.downtime ?? {}) };

  // Downtime (components/Play/DowntimeWork.tsx)
  const {
    commitDowntime, downtimeFor,
  } = useDowntimeWork({
    character, clockNow, pitBase, playMode, world, here, pitFrom, setCameFrom, saveCampaign, setPitOpen, level, clock, equipmentData, toolData,
    campaign, ships, beasts, riding, party, shipRows, proficiency, shipBusy, hereId, gravityNow, downtime, askCheck, dead, inCombat, hostiles, tierOf,
    saveCharacter, pass, standing, openLock,
  });

  // What a trader, a port, a surgeon or a slaver offers (components/Play/Dealings.tsx)
  const {
    dealings,
  } = useDealings({
    character, saveCharacter, recordDeal, play, world, customer, faceOf, proficiency, skilled, toldCheck, cState, level, equipmentData, clockNow,
    speciesTraits, saveCampaign, writeContracts, enhancedRows, standing, inCombat, dead, queryClient, gameCharacterId, pass, downtimeFor, recruit,
    dealtWith, partyFull, newId, saveParty, party, factsOfItem, speed, consume, droidWith, today, droidPartRows, traderLedger, droidStats,
    upgradeMotor, partRow, shipRows, ships, saveParts, shipParts, partSize, enhancedShipRows, enhancedValueOf, shipsAt, shipBusy, here, shipPlace,
    fuelCap, passageRate, refuel, abilityCheck, cancelledCheck, clock, transport, mountStat, ledger, buy, die, withSide, supplies, liveDays,
    setCameFrom, explore, callTheLaw, latestWorld, mountsTable, playMode, skillGate, rideText, factsOf, fitOf, writeFit, gamblePanel,
  });
  const dealingNow = (() => {
    if (picked?.kind !== "occupant" || !world || !here) return null;
    const { o, holderId } = occupantPick(picked.id);
    if (!o || (o.disposition === "hostile" && !!o.hitPoints) || o.captive || o.disabled || o.role === "freed") return null;
    return { o, holderId };
  })();
  dealerRef.current = !!dealingNow;

  // The test copy's menu (components/Play/TestBoard.tsx)
  const {
    startTestCombat, testMenu,
  } = useTestBoard({
    character, foe, lastSavedHp, lastSavedPoints, lastSavedOther, fightBegun, initiateCombat, fighterNow, combatKit, world, here, ships, shipRows,
    newId, level, saveCampaign, partSize, enhancedShipRows, enhancedValueOf, saveParts, shipParts, transport, vehicles, partyFull, beastsFull,
    saveParty, party, clockNow, mountsTable, saveCharacter, equipmentData, enhancedRows, droidStats, dead, revive, explore, pass,
  });

  // The card of what is picked out on the map (components/Play/PickedCard.tsx)
  const {
    card,
  } = usePickedCard({
    world, saveCampaign, saveCharacter, character, cState, inCombat, dead, askCheck, writeContracts, fight, pass, pieceTypeFor, setPicked, pounds,
    buildingHere, shortRest, rest, waitFor, until, hostiles, here, unseen, carries, gearOf, toolRoll, consume, playMode, substanceFor, editBase,
    standing, actOut, slipped, setWatch, abilityCheck, cancelledCheck, lockKit, level, newId, baseOf, die, play, toolsCarried, trainedWith, partyFull,
    recruit, beastsFull, faceOf, skilled, proficiency, toldCheck, clock, equipmentData, today, customer, ledger, knownPowers, powerFacts, rangeFeet,
    scene, lastSavedPoints, clockNow, latestWorld, seenDoing, traderLedger, buy, carriesAny, watched, picked, exits, OPENS, climbGear, view, setViewId,
    exploring, leaveBy, travelText, tripNote, explore, lawUnseen, fallOutside, travel, pursuit, occupantPick, allowed, alert, watchButtons, skillGate,
    talkPlayer, talkScene, showSidebar, setHudTab, dealings, inBuildingsHere, vehicles, stealVehicle, takeVehicle, mendVehicle, patchPlay, cartOf,
    cartPanel, carrierOf, riding, dismount, mountBeast, dismiss, packPanel, quests, hereNow, shipButton, ships,
  });
  // The card goes to the top of the map when what was picked is in its lower half, so as not to
  // cover it (the second tap of a double tap, a look at the place)
  const cardAtTop = (() => {
    if (!card || picked?.kind !== "area" || typeof document === "undefined") return false;
    const at = (window as any).__map3d?.at?.(`area:${picked.id}`);
    const box = document.querySelector("canvas")?.getBoundingClientRect();
    return !!at && !!box && at.y - box.top > box.height * 0.45;
  })();

  const pointsName = castingKind(character) === "Tech" ? "Tech Points" : "Force Points";

  // The music (lib/music.ts): the mood of where the party is (a cantina, a town, the wild, a place held by foes, space), a fight's music
  // over it while a fight lasts (tabletop, real-time, the arena, a starship fight), and a stinger when the character dies
  // (while the campaign loads, what played before goes on: no mood is guessed from nothing)
  const placeMood = world && hereId ? moodOfPlace(world, hereId, !!aboardShip) : null;
  useEffect(() => {
    if (placeMood) setMusicBase(placeMood);
  }, [placeMood]);
  // (2026-12-24) The ambience of the place under the music: a crowd, the wind, machinery (interiors/fx.ts ambienceOfPlace); faded across when the party moves on
  const placeSound = world && hereId ? ambienceOfPlace(world, hereId, !!aboardShip) : null;
  const placeSoundKey = placeSound ? `${placeSound.kind}:${placeSound.strength}` : "";
  useEffect(() => {
    if (!placeSound || placeSound.kind === "none") return;
    const bed = ambience(placeSound.kind, placeSound.strength);
    return () => bed.stop();
  }, [placeSoundKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // (2026-12-24, house rule) Companions grow with the party (shared/logic seasonCompanion): whenever the character's level is known or changes, and when one joins
  useEffect(() => {
    const level = Number(character?.level) || 0;
    if (!level || !party.length || inCombat) return;
    const grown = party.map((c) => seasonCompanion(c, level));
    if (grown.every((c, i) => c === party[i])) return;
    const up = grown.filter((c, i) => (c.grown?.levels ?? 0) > (party[i].grown?.levels ?? 0));
    saveParty(grown);
    if (up.length) toast.success(`${up.map((c) => c.name).join(", ")} ${up.length > 1 ? "grow" : "grows"} with you: more hit points${up.some((c) => (c.grown?.bonus ?? 0) > 0) ? ", sharper attacks" : ""} (house rule).`);
  }, [character?.level, party.length, inCombat]); // eslint-disable-line react-hooks/exhaustive-deps
  const fighting = inCombat || pitOpen || !!shipFight;
  useEffect(() => (fighting ? musicOverlay("combat") : undefined), [fighting]);
  useEffect(() => {
    if (dead) sting("defeat");
  }, [dead]);
  // The sounds of going somewhere (interiors/fx.ts), read off the way between where the party was and where it is: a door, a jump to
  // hyperspace, lifting off a world or setting down on one; an alarm raised where the party is; a quest completed
  const wasHere = useRef<string | null>(null);
  useEffect(() => {
    const from = wasHere.current;
    wasHere.current = hereId ?? null;
    if (!world || !from || !hereId || from === hereId) return;
    const a = world.areas[from];
    const b = world.areas[hereId];
    const way = world.paths.find((p) => (p.from === from && p.to === hereId) || (p.from === hereId && p.to === from));
    const sky = (k?: string) => k === "planet" || k === "system" || k === "region" || k === "galaxy";
    if (way?.kind === "hyperlane") sfx.jump();
    else if (sky(b?.kind) && a && !sky(a.kind)) sfx.takeoff(false);
    else if (sky(a?.kind) && b && !sky(b.kind)) sfx.takeoff(true);
    else if (way?.kind === "door" || a?.kind === "room" || b?.kind === "room") sfx.door(true);
    // (2026-12-24) Into a new settlement or building, now and then a companion says a word about it (lib/barks.ts partyRemark; colour only)
    if (b && (b.kind === "settlement" || b.kind === "building") && !inCombat) void partyRemark({ placeId: b.id, place: b.name, scene: talkScene(), player: talkPlayer.name, companions: party.map((c) => ({ id: c.id, name: c.name, species: c.species, hp: c.hp, kind: c.kind, how: c.how })) });
  }, [hereId]);
  const alarmHere = !!here?.alarm || (!!here?.parentId && !!world?.areas[here.parentId]?.alarm);
  useEffect(() => {
    if (alarmHere) sfx.alarm();
  }, [alarmHere]);
  const questsDone = quests.filter((q) => q.status === "completed").length;
  const questsSeen = useRef<number | null>(null);
  useEffect(() => {
    if (questsSeen.current !== null && questsDone > questsSeen.current) sting("quest");
    questsSeen.current = questsDone;
  }, [questsDone]);

  // The panel's tabs: where the party is, who is in it, its quests and its pack (components/Play/HudTabs.tsx)
  const {
    hudHere, hudParty, hudQuests, hudPack,
  } = useHudTabs({
    world, pursuit, stealthRoll, pass, saveCampaign, saveCharacter, character, here, clockMinutes, hereNow, abilityCheck, skilled, latestWorld,
    clockNow, heistOf, ships, setExploring, level, campaign, quests, callTheLaw, hostiles, setWatch, openLock, gearOf, factsOf, consume, party,
    playMode, askCheck, substanceFor, revealHidden, learner, hereId, training, patchPlay, rawCharacter, play, payQuests, knownPowers, lastSavedHp,
    hpCap, lastSavedOther, lastSavedPoints, toolsCarried, toolInfo, trainedWith, proficiency, writeContracts, cState, inCombat, dead, speed, die,
    standing, toldCheck, cartOf, carrierOf, carrierLoad, pounds, withCarrier, cartAtHand, cartLoad, patchCart, folded, pieceTypeFor, buildingHere,
    baseHere, setPicked, partyFull, newId, saveParty, wearingNow, fightItems, passageRate, fuelCap, crewMembers, partRow, shipRows, toolRoll,
    saveParts, shipParts, factsOfItem, withSide, toolData, fitOf, cancelledCheck, writeFit, ownD20, droidWith, upgradeMotor, scene, isOrganic, healFor,
    takeSubstance, ammoKit, rating, chargeOf, perCell, running, switchOff, switchOn, atPowerSource, airCapacity, supplies, exits, commitDowntime,
    downtime, itemFacts, usesLeft, addictionLevel, carries, shortRest, rest, waitFor, until, restTool, setRestTool, hudTab, aboardShip, setHelmOpen,
    helmOpen, disembarkNow, exploring, shipBusy, rideText, flyShip, lockKit, exposures, protections, shipButton, allowed, alert, watchButtons,
    vehicles, inBuildingsHere, mendVehicle, stealVehicle, takeVehicle, setsCarried, gamblePanel, harvest, lootWatched, takeLoot, ridesFor, leaveBy,
    travelText, tripNote, carriesAny, sneaking, setSneaking, skillGate, explore, refuel, currentLocation, dismiss, packPanel, beasts, riding, dismount,
    mountBeast, carts, cartPanel, loadNow, variantOn, shipPlace,
  });

  if (isLoading || characterLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-900">
        <Loader2 className="h-8 w-8 animate-spin text-yellow-400" />
      </div>
    );
  }

  if (error || !campaign || !character) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white">
        <div className="text-xl mb-4">Failed to load game</div>
        <Link to="/">
          <Button>Return to Home</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="relative h-[100dvh] w-screen bg-black overflow-hidden">
      {checkAsk && <CheckDialog request={checkAsk.request} onRoll={(roller, skill) => finishCheck(roller, skill)} onCancel={() => finishCheck(null, null)} />}
      {duel && (
        <div className="pointer-events-none fixed bottom-2 left-2 right-2 z-[55] flex justify-end md:left-auto md:w-[460px]" data-testid="duel-game">
          {duel.game === "pazaak" && <PazaakGame player={character.name} rival={duel.against} stake={duel.stake} skill={duel.skill} onDone={endDuel} />}
          {duel.game === "dejarik" && <DejarikGame player={character.name} rival={duel.against} stake={duel.stake} onDone={endDuel} />}
          {duel.game === "sabacc" && <SabaccTable place={`a game with ${duel.against}`} player={character.name} opponents={[{ id: "duel", name: duel.against }]} unit={duel.unit} trained={trainedWith("Sabacc deck")} onChips={() => {}} onClose={(chips) => endDuel(chips * duel.unit, chips >= BUY_IN_CHIPS)} />}
        </div>
      )}
      {tableGame && (
        <div className="pointer-events-none fixed bottom-2 left-2 right-2 z-[55] flex justify-end md:left-auto md:w-[460px]" data-testid="table-game">
          {tableGame.unit === null ? (
            <div className="pointer-events-auto w-full rounded-lg border border-amber-700/60 bg-gray-950/95 p-3 text-sm text-gray-100 shadow-xl" data-testid="table-stake">
              <div className="font-bold text-amber-300">{tableGame.name}: take a seat</div>
              <div className="text-xs text-gray-400">At the table: {tableGame.players.length ? tableGame.players.map((p) => p.name).join(", ") : "nobody yet"}{tableGame.croupier ? `, dealt by ${tableGame.croupier.name}` : ""}. Classic Sabacc, the 76-card deck; you buy in for {BUY_IN_CHIPS} chips and cash out what you have left.</div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {[1, 5, 10, 25, 50].map((u) => (
                  <button key={u} className="rounded bg-amber-700 px-2 py-1 hover:bg-amber-600 disabled:opacity-40" disabled={(character.credits ?? 0) < BUY_IN_CHIPS * u} onClick={() => buyIn(u)} data-testid={`table-stake-${u}`}>{u} cr a chip (buy in {(BUY_IN_CHIPS * u).toLocaleString()})</button>
                ))}
                <button className="rounded border border-gray-600 px-2 py-1 hover:bg-gray-800" onClick={() => cashOut(0)} data-testid="table-stake-no">Not now</button>
              </div>
              <div className="mt-1 text-xs text-gray-400">You have {(character.credits ?? 0).toLocaleString()} credits.</div>
            </div>
          ) : (
            <SabaccTable
              place={tableGame.place}
              player={character.name}
              opponents={tableGame.players.length ? tableGame.players : [{ id: "house1", name: "A stranger" }, { id: "house2", name: "A card sharp" }]}
              croupier={tableGame.croupier}
              unit={tableGame.unit}
              trained={trainedWith("Sabacc deck")}
              onGesture={(who, shot) => (who === "me" ? useTable.getState().gesture(shot) : lifeLink.current?.gesture(who, shot))}
              onSay={(who, text) => lifeLink.current?.say(who, text)}
              onHand={() => saveCampaign(pass(4))}
              onChips={(chips) => setTableGame((t) => (t && t.chips !== chips ? { ...t, chips } : t))}
              onClose={cashOut}
            />
          )}
        </div>
      )}
      {roadHit && !roadHit.chase && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" data-testid="road-ambush">
          <div className="max-w-md space-y-2 rounded border border-red-500/60 bg-gray-900 p-4 text-sm text-gray-100">
            <p className="text-base font-semibold text-red-300">Ambush on the road!</p>
            <p>
              On the way to {world?.areas[roadHit.exit.to]?.name ?? "the next settlement"}, {roadHit.riders.length} riders of the {roadHit.a.who.replace(/ riders$/, "")} come out of cover behind you on {roadHit.ride.mountId ? "beasts of their own" : roadHit.a.model === "Swoop bike" ? "swoops" : "speeder bikes"}.
            </p>
            <p className="text-xs text-gray-400">Why: {roadHit.a.why}. (House rule: the books give no encounters on the road.)</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setRoadHit({ ...roadHit, chase: true })} data-testid="ambush-run">Run for it (you {roadHit.ride.mountId ? "ride" : "drive"}; Fire shoots back)</Button>
              <Button size="sm" variant="outline" onClick={() => roadFight(roadHit, roadHit.riders)} data-testid="ambush-fight">Stop and fight</Button>
            </div>
          </div>
        </div>
      )}
      {roadHit?.chase && (
        <MinigamePage
          game={{ kind: "chase", title: `Chased by the ${roadHit.a.who}`, seed: roadHit.seed, vehicle: chasedOn(roadHit.ride) ?? String(vehicles.find((v) => v.id === roadHit.ride.vehicleId)?.model ?? "Landspeeder"), biome: world ? trailOf(world, roadHit.exit.to).find((a) => a.kind === "planet")?.type : undefined, riders: roadHit.riders.map((o) => ({ name: o.name, model: chasedOn(roadHit.ride) ?? roadHit.a.model })), who: roadHit.a.who }}
          onExit={() => roadFight(roadHit, roadHit.riders)}
          onDone={(r) => {
            if (r.kind !== "chase") return;
            const end = chaseResult(r.race);
            if (end.outcome === "caught") return roadFight(roadHit, roadHit.riders.filter((o) => end.left.includes(o.name)));
            setRoadHit(null);
            toast.success(`${end.note.charAt(0).toUpperCase()}${end.note.slice(1)}.`);
            travel(roadHit.exit, roadHit.ride, true);
          }}
        />
      )}
      {spaceFight && <MinigamePage key={spaceFight.game.seed} game={spaceFight.game} onExit={() => setSpaceFight(null)} onDone={(r) => r.kind === "dogfight" && finishSpaceFight(r.state)} />}
      {trip && trip.phase === "ask" && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" data-testid="road-ambush">
          <div className="max-w-md space-y-2 rounded border border-red-500/60 bg-gray-900 p-4 text-sm text-gray-100">
            <p className="text-base font-semibold text-red-300">Ambush on the {trip.water ? "water" : "road"}!</p>
            <p>
              On the way to {world?.areas[trip.exit.to]?.name ?? "the next settlement"} (leg {trip.i + 1} of {trip.legs.length}), {trip.riders[trip.i].length} riders of the {trip.legs[trip.i].ambush?.who.replace(/ riders$/, "")} come out {trip.water ? "from behind the rocks after you on hydrospeeders" : `of cover behind you on ${trip.legs[trip.i].ambush?.model === "Swoop bike" ? "swoops" : "speeder bikes"}`}.
            </p>
            <p className="text-xs text-gray-400">Why: {trip.legs[trip.i].ambush?.why}. (House rule: the books give no encounters on the {trip.water ? "water" : "road"}.)</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setTrip({ ...trip, phase: "drive" })} data-testid="ambush-run">Run for it (you drive, or take the gun; Fire shoots back)</Button>
              <Button size="sm" variant="outline" onClick={() => { const t = trip; setTrip(null); roadFight({ exit: t.exit, ride: { ...t.ride, pilot: false, minutes: driveMinutes(t.ride.minutes, t.took) }, a: t.legs[t.i].ambush!, riders: t.riders[t.i], seed: t.seed }, t.riders[t.i]); }} data-testid="ambush-fight">Stop and fight</Button>
            </div>
          </div>
        </div>
      )}
      {trip && trip.phase === "drive" && character && world && (
        <MinigamePage
          key={`${trip.seed}-${trip.i}`}
          game={(() => {
            const leg = trip.legs[trip.i];
            const riders = [...(leg.ambush ? trip.riders[trip.i] : []), ...(trip.pursuit?.riders ?? [])];
            const a = trip.pursuit?.a ?? leg.ambush;
            const km = kmOf(trip.exit.travel) ?? 0;
            const intro = [
              trip.i === 0 ? `${world.areas[trip.exit.to]?.name ?? "The next settlement"} lies ${km} km off: ${trip.legs.length} legs of ${trip.water ? "open water, marked by buoys (house rule)" : "road"}.` : "",
              trip.water ? (trip.i === 0 ? "" : "Open water on, past rocks and stacks.") : metText(trip.legs[trip.i - 1]?.biome, leg.biome),
              trip.pursuit ? `The ${trip.pursuit.a.who} you ran past are after you!` : riders.length ? `${riders.length} riders of the ${a?.who} are after you!` : "",
              party.some((c) => c.kind !== "beast" && c.hp > 0) ? "A crewmate can drive while you take the gun: Swap seats." : "",
            ].filter(Boolean);
            return {
              kind: "road" as const, title: `${trip.water ? "Crossing" : "Road"} to ${world.areas[trip.exit.to]?.name ?? "the next settlement"}`, seed: leg.seed, vehicle: trip.vehicle, biome: leg.biome, leg: { i: trip.i, n: trip.legs.length }, intro, hull: trip.hull,
              ...(trip.water ? { water: true } : {}), look: trip.look, seats: trip.seats,
              // (who rides along, in the craft's seats: the companions on their feet who are not beasts, as many as it seats)
              crew: party.filter((c) => c.kind !== "beast" && c.hp > 0 && !/large|huge|gargantuan/i.test(c.size ?? "")).slice(0, Math.max(0, (trip.seats ?? 2) - 1)).map((c) => ({ kind: tokenOf({ name: c.name, role: c.kind === "droid" ? "utility droid" : c.role, creature: c.creature }), name: c.name, species: c.species, role: c.role, creature: c.creature, size: c.size, modules: c.kind === "droid" ? c.custom : undefined })),
              mate: roadCrew?.gunner ? undefined : crewmate(party.map((c) => ({ name: c.name, kind: c.kind, hp: c.hp }))), block: leg.block, riders: riders.length ? riders.map((o) => ({ name: o.name, model: a?.model ?? "Speederbike" })) : undefined, who: a?.who,
              talk: { persuasion: modifier(character.abilityScores?.charisma) + (skilled("persuasion") ? proficiency : 0), deception: modifier(character.abilityScores?.charisma) + (skilled("deception") ? proficiency : 0) },
              credits: character.credits ?? 0,
            };
          })()}
          coop={roadCrew ?? undefined}
          onExit={() => { setTrip(null); if (coopHere && coopRoom?.phase === "underway" && coopMe && coopRoom.pending.includes(coopMe)) cancelTravel(); }}
          onDone={tripLegDone}
        />
      )}
      <KeyboardControls map={controls}>
        {/* The 3D map. On a phone it has the top of the screen and the HUD the rest */}
        <div className={`absolute inset-x-0 top-0 md:h-full ${showSidebar ? "md:right-80" : ""} ${showSidebar || showCombat ? "h-[46dvh]" : "h-full"}`} data-testid="map-3d">
        {/* A district being got ready the first time it is entered (LocalMap BuildingScene): its rooms are drawn behind this */}
        <DistrictLoading />
        <DaysPassing />
        {/* Outside a fight the scene starts under the strip of map buttons and hint, not behind it */}
        <div className={`absolute inset-x-0 bottom-0 ${inCombat || shipFight ? "top-0" : "top-16 md:top-12"}`}>
        <Canvas
          shadows
          dpr={resolution === "auto" ? sharpness : resolution}
          camera={{
            position: [0, 15, 15],
            fov: 75,
            near: 0.1,
            far: 1000
          }}
          gl={babylonGl}
          onCreated={() => { mapOpened.current = performance.now(); }}
        >
          <color attach="background" args={["#000000"]} />
          <CompassRig />
          {/* A slow device draws fewer pixels: the render scale steps down while frames are below
              25 a second, and back up when there is room. (Not judged by a district's loading
              screen, whose frames are slow while its shaders compile, nor the twelve seconds after
              it: it lowered the render scale and could change the tier, which compiles every
              shader again in the room just entered, 2026-12-07) */}
          <PerformanceMonitor
            bounds={() => [25, 50]}
            onDecline={({ fps }) => {
              if (resolution !== "auto" || afterWarmup(mapOpened.current)) return;
              setSharpness((s) => Math.max(0.5, Math.round((s - 0.25) * 100) / 100));
              // (and once the render scale is down and it is still slow, fewer plants and no flowers in the gardens of a site: the lighter look has
              // shaders of its own, a stall of some seconds, so not for a passing dip)
              if (sharpness <= 0.75 && fps < 18) useQuality.getState().lower();
            }}
            onIncline={() => {
              if (resolution !== "auto" || afterWarmup(mapOpened.current)) return;
              setSharpness((s) => Math.min(1.5, Math.round((s + 0.25) * 100) / 100));
              if (sharpness >= 1.25) useQuality.getState().raise();
            }}
          />
          
          {/* (no lights of the canvas's own: each scene brings its light, LocalMap's Sky by the hour. A white sun fixed here, with no
              shadow, lit every place the same by day and by night and filled in every shadow: 2026-11-03, the user) */}
          {/* A fight is shown on the floor it is fought on; otherwise the place being looked at */}
          {shipFight ? (
            <SpaceScene />
          ) : inCombat && !realtime && !fightArena.district ? (
            <FightScene areaId={here?.layout ? here.id : null} origin={here?.layout} />
          ) : world ? (
            <LocalMap world={scene} hereId={hereId} viewId={viewId} selectedId={picked?.kind === "area" ? picked.id : null} onAct={act} locked={dead || exploring} />
          ) : activeMapTab === "galaxy" ? (
            <GalaxyMap />
          ) : (
            <LocalMap />
          )}
        </Canvas>
        {coopHere && <CoopLink campaignId={campaignId} />}
        {coopOpen && world && character && (
          <CoopDialog campaignId={Number(campaignId)} characterId={character.id} areaName={(id) => world.areas[id]?.name ?? id} onClose={() => setCoopOpen(false)} onGoTo={goToMember} />
        )}
        {coopHere && coopRoom && <TravelRoomPanel room={coopRoom} nameOf={(id) => coopMembers.find((m) => m.id === id)?.name ?? id} />}
        {coopHere && character && (
          <ShipCall placeId={here?.id} aboardId={aboardId} rows={shipRows} skill={Math.ceil(1 + level / 4)} busy={inCombat || dead || !!spaceFight || (!!shipFight && !useShipFight.getState().pilot)} />
        )}
        {coopHere && character && <PodInviteBanner character={character} me={coopMe} commit={commitDowntime} />}
        {stopPanel()}
        {hands && <HandsGame key={hands.key} what={hands.what} plan={hands.plan} onDone={(r) => { hands.resolve(r); setHands(null); }} />}
        {askMode && world && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" data-testid="mode-dialog" role="dialog" aria-label="How to play this campaign">
            <div className="max-h-full w-full max-w-2xl space-y-3 overflow-y-auto rounded border border-gray-600 bg-gray-900 p-4 text-sm">
              <h2 className="text-lg font-semibold text-yellow-300">How will this campaign be played?</h2>
              <p className="text-gray-300">The world is ready. Choose how this campaign is played. <span className="font-semibold text-yellow-200">The choice is final:</span> the mode cannot be changed once the campaign has begun, and players who join it in co-op play in the same mode.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <button className={`rounded border p-3 text-left hover:bg-gray-800 ${playMode === "tabletop" && modeChosen ? "border-yellow-400" : "border-gray-600"}`} data-testid="mode-tabletop" onClick={() => chooseMode("tabletop")}>
                  <div className="font-semibold text-sky-300">Tabletop RPG</div>
                  <div className="text-gray-300">Dice and turn-based combat on the grid, as the books play: initiative, actions, bonus actions, saving throws. The map can be seen from above, over the shoulder or from the eyes.</div>
                </button>
                <button className={`rounded border p-3 text-left hover:bg-gray-800 ${playMode === "shooter" && modeChosen ? "border-yellow-400" : "border-gray-600"}`} data-testid="mode-shooter" onClick={() => chooseMode("shooter")}>
                  <div className="font-semibold text-red-300">Real-time shooter</div>
                  <div className="text-gray-300">First or third person, no dice and no turns. Aim and fire your blaster, throw grenades, take cover, swing and guard with a lightsaber, with the jumping, grappling hook and jetpack you already have. There is no top-down view.</div>
                </button>
              </div>
              <p className="text-xs text-gray-400">Shooter keys: mouse to look (click the view to capture it, Esc to release), left button fires, right button guards with a saber, G grenade, Z use the item shown on the belt (medpacs, kits, mines, charges, the detonator, a teleporter, an extinguisher, binders...), T show the next, R reload, Q swap gun and blade, C crouch (braced on a bipod or tripod), 1 to 4 powers, W A S D walk, Space jump, F hook, E use. On a phone: the buttons beside the stick. Foes use their gear too: grenades, a flamethrower's cone, medpacs, and a call for backup that a comm jammer stops (house rules).</p>
            </div>
          </div>
        )}
        {optionsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" data-testid="options-dialog" role="dialog" aria-label="Options" onClick={() => setOptionsOpen(false)}>
            <div className="max-h-full w-full max-w-md space-y-4 overflow-y-auto rounded border border-gray-600 bg-gray-900 p-4 text-sm" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-yellow-300">Options</h2>
                <Button size="sm" variant="outline" className="h-6 px-2 text-xs" data-testid="options-close" onClick={() => setOptionsOpen(false)}>Close</Button>
              </div>
              <section className="space-y-2">
                <h3 className="font-semibold text-sky-300">Graphics</h3>
                <p className="text-xs text-gray-400">Resolution: how many pixels the map draws, as a share of the screen's CSS size. Auto starts high and steps down while the frame rate is under 25 (now {Math.round(sharpness * 100)}%). A fixed value stays where you put it. This device's pixels are {window.devicePixelRatio}× that size.</p>
                <div className="flex flex-wrap gap-1" data-testid="resolution-options">
                  {([["auto", "Auto"], [0.5, "50%"], [0.75, "75%"], [1, "100%"], [1.5, "150%"], [2, "200%"], [Math.round(window.devicePixelRatio * 100) / 100, "Native"]] as const).map(([v, label]) => (
                    <Button key={label} size="sm" variant={resolution === v ? "default" : "outline"} className="h-7 px-2 text-xs" data-testid={`resolution-${label.toLowerCase()}`} onClick={() => setResolution(v)}>{label}</Button>
                  ))}
                </div>
                <p className="text-xs text-gray-400">Detail: how much the map draws. Auto follows the device (now {detailTier}), Lite draws fewer plants (phones), Full everything.</p>
                <div className="flex gap-1">
                  {([[undefined, "Auto"], ["lite", "Lite"], ["full", "Full"]] as const).map(([v, label]) => (
                    <Button key={label} size="sm" variant={detailFixed === v ? "default" : "outline"} className="h-7 px-2 text-xs" data-testid={`detail-${label.toLowerCase()}`} onClick={() => useQuality.getState().fix(v)}>{label}</Button>
                  ))}
                </div>
              </section>
              <section className="space-y-2">
                <h3 className="font-semibold text-sky-300">Effects</h3>
                <p className="text-xs text-gray-400">Each one costs frame rate on a weaker graphics chip; Auto leaves them to the detail above and the device. They apply on Full detail.</p>
                {([
                  ["shadows", "Shadows", [["auto", "Auto"], ["off", "Off"], ["low", "Low"], ["high", "High"]]],
                  ["occlusion", "Ambient occlusion", [["auto", "Auto"], ["off", "Off"], ["on", "On"]]],
                  ["smoothing", "Edge smoothing", [["auto", "Auto"], ["off", "Off"], ["fxaa", "Fast"], ["msaa", "4× MSAA"]]],
                  ["bloom", "Glow", [["auto", "Auto"], ["off", "Off"], ["on", "On"]]],
                ] as [keyof Effects, string, [string, string][]][]).map(([key, label, choices]) => (
                  <div key={key} className="flex flex-wrap items-center gap-1" data-testid={`effect-${key}`}>
                    <span className="w-36 text-gray-300">{label}</span>
                    {choices.map(([value, name]) => (
                      <Button key={value} size="sm" variant={EFFECTS[key] === value ? "default" : "outline"} className="h-7 px-2 text-xs" data-testid={`effect-${key}-${value}`} onClick={() => setEffects({ [key]: value } as Partial<Effects>)}>{name}</Button>
                    ))}
                  </div>
                ))}
              </section>
              <section className="space-y-2">
                <h3 className="font-semibold text-sky-300">Display</h3>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" data-testid="fullscreen-toggle" title="Fill the whole screen: no address bar, buttons or borders (F11 on a computer)" onClick={toggleFullscreen}>
                    {fullscreen ? "Exit full screen" : "Full screen"}
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={toggleSidebar}>
                    {showSidebar ? "Hide HUD" : "Show HUD"}
                  </Button>
                </div>
              </section>
              <section className="space-y-2">
                <h3 className="font-semibold text-sky-300">Play</h3>
                <p className="text-xs text-gray-300" data-testid="mode-toggle" title="How the campaign is played: chosen when it began, and fixed">
                  Mode: {playMode === "shooter" ? "Shooter" : "Tabletop"} (fixed for this campaign)
                </p>
              </section>
            </div>
          </div>
        )}
        <Compass />
        </div>
        {/* The real-time moves' buttons over the overhead view (the eye views draw their own beside the stick) */}
        {world && airGear && viewMode === "overhead" && !inCombat && !shipFight && !dead && (
          <div className="pointer-events-none absolute inset-0 z-10" data-testid="air-pad">
            <AirButtons right={12} bottom={12} />
          </div>
        )}

        {/* Where the map is looking: the way down from the galaxy, each step a tap away. Only the
            buttons take taps; the rest of the strip lets them through to the map. */}
        {!inCombat && !shipFight && (
          <div className="pointer-events-none absolute inset-x-1 top-1 z-10">
            <div className="flex items-center gap-1">
              {world && view ? (
                <div className="pointer-events-auto flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" data-testid="map-trail">
                  {viewTrail.map((area, index) => (
                    <Button
                      key={area.id}
                      size="sm"
                      variant={area.id === view.id ? "default" : "outline"}
                      className="h-8 shrink-0 px-2 text-xs sm:h-6"
                      onClick={() => { setViewId(area.id); setPicked(null); }}
                    >
                      {index === 0 ? "Galaxy" : area.name.replace(/ System$/, "")}
                    </Button>
                  ))}
                  {view.id !== viewOf(world, here!.id) && (
                    <Button size="sm" variant="outline" className="h-8 shrink-0 px-2 text-xs sm:h-6 border-yellow-400 text-yellow-400" onClick={() => { setViewId(null); setPicked(null); }} data-testid="map-party">
                      Back to the party
                    </Button>
                  )}
                </div>
              ) : (
                <div className="pointer-events-auto flex flex-1 flex-wrap items-center gap-1">
                  <Button size="sm" className="h-8 px-2 text-xs sm:h-6" variant={activeMapTab === "galaxy" ? "default" : "outline"} onClick={() => setActiveMapTab("galaxy")}>
                    Galaxy Map
                  </Button>
                  <Button size="sm" className="h-8 px-2 text-xs sm:h-6" variant={activeMapTab === "local" ? "default" : "outline"} onClick={() => setActiveMapTab("local")}>
                    Local Map
                  </Button>
                  {/* (a turn-based practice fight: never in the shooter mode, which has no walkable map without a world) */}
                  {playMode !== "shooter" && (
                    <Button size="sm" className="h-8 px-2 text-xs sm:h-6" variant="destructive" onClick={startTestCombat} disabled={character.currentHp <= 0 || dead}>
                      Test Combat
                    </Button>
                  )}
                </div>
              )}
              <Button size="sm" variant="outline" className="pointer-events-auto h-8 shrink-0 px-2 text-xs sm:h-6" data-testid="options-button" title="Graphics, play mode, full screen and the HUD" onClick={() => setOptionsOpen(true)}>
                Options
              </Button>
              {world && character && <CoopButton onOpen={() => setCoopOpen(true)} />}
              {onFoot && (
                <Button
                  size="sm" variant="outline" className="pointer-events-auto h-8 shrink-0 px-2 text-xs sm:h-6" data-testid="view-toggle"
                  title="Overhead, over the shoulder, or first person (V). Drag to look; W A S D or the stick to walk; E, Space or Use to act on what the crosshair is on"
                  onClick={() => useView.getState().next()}
                >
                  View: {VIEW_LABEL[viewMode]}
                </Button>
              )}
              {onFoot && viewMode === "overhead" && (
                <>
                  <Button size="sm" variant="outline" className={`pointer-events-auto h-8 shrink-0 px-2 text-xs sm:h-6 ${gait.run ? "border-yellow-400 text-yellow-300" : ""}`} data-testid="run-toggle-bar" title="Walk or run (R). Walking is half the speed" onClick={() => gait.toggle()}>
                    {gait.run ? "Run" : "Walk"}
                  </Button>
                  <Button size="sm" variant="outline" className={`pointer-events-auto h-8 shrink-0 px-2 text-xs sm:h-6 ${gait.crouch ? "border-yellow-400 text-yellow-300" : ""}`} data-testid="crouch-toggle-bar" title="Crouch (C)" onClick={() => gait.toggleCrouch()}>
                    Crouch
                  </Button>
                  <Button size="sm" variant="outline" className={`pointer-events-auto h-8 shrink-0 px-2 text-xs sm:h-6 ${gait.prone ? "border-yellow-400 text-yellow-300" : ""}`} data-testid="prone-toggle-bar" title="Go prone (Z)" onClick={() => gait.toggleProne()}>
                    Prone
                  </Button>
                </>
              )}
            </div>
            {world && view && (
              <p className="mt-0.5 text-[11px] leading-tight text-gray-300 drop-shadow" data-testid="map-hint">
                {onFoot
                  ? "Tap the ground to walk; tap a door, sign, crate, person or ship to go up to it."
                  : `Tap a place to pick it out, double tap to ${view.kind === "settlement" ? "go to it or look at it" : "open it"}.`}
              </p>
            )}
            {heistOf && here?.id === heistOf.areaId && heistOf.takeoffAt !== undefined && clockMinutes < heistOf.takeoffAt && (
              <p className="mt-0.5 text-[11px] leading-tight font-semibold text-yellow-300 drop-shadow" data-testid="heist-countdown">
                {heistOf.shipName} lifts off in {heistOf.takeoffAt - clockMinutes} min, with or without you.
              </p>
            )}
            {pursuit && (
              <p className="mt-0.5 text-[11px] leading-tight font-semibold text-red-300 drop-shadow" data-testid="pursuit">
                {pursuit.phase === "coming"
                  ? `${pursuit.pursuit.cartel ? "Enforcers" : "Security"} reach the scene in ${pursuit.minutes} min: ${pursuit.pursuit.officers} ${pursuit.pursuit.heavy ? "heavy troopers" : "officers"} after ${CRIME_NAMES[pursuit.pursuit.crime]}${pursuit.pursuit.from ? `, sent from ${pursuit.pursuit.from}` : ""}${pursuit.pursuit.via ? ` (${VIA_WORDS[pursuit.pursuit.via]})` : ""}.`
                  : pursuit.here
                    ? `Officers are searching this district for the offenders: ${pursuit.minutes} min left. Lie low, or leave the district.`
                    : `Officers are still searching the district: ${pursuit.minutes} min left.`}
              </p>
            )}
            {pursuit && pursuit.phase === "searching" && (
              <p className="mt-0.5 text-[11px] leading-tight text-red-200 drop-shadow" data-testid="search-status">
                {pursuit.pursuit.squads?.length ? `${pursuit.pursuit.squads.length} squad${pursuit.pursuit.squads.length > 1 ? "s" : ""} on foot${pursuit.pursuit.identified ? ", and they know who you are" : ""}. ` : ""}
                {pursuit.pursuit.lastNote ?? ""}
              </p>
            )}
            {heat > 0 && (
              <p className="mt-0.5 text-[11px] leading-tight text-red-200 drop-shadow" data-testid="reputation">
                {["", "Known to the watch here", "Wanted here", "Marked: the ways out are blockaded during a search"][heat]}.
              </p>
            )}
          </div>
        )}

        {card && (
          <Card className={`absolute ${cardAtTop ? "top-12" : "bottom-2"} left-2 z-10 w-[min(22rem,calc(100%-1rem))] bg-gray-800 bg-opacity-90 text-white p-3 text-sm ${cardOpen ? "" : "pointer-events-none"}`} data-testid="map-card">
            {card}
          </Card>
        )}
        </div>

        {/* Character HUD */}
        {showSidebar && (
          <div className="absolute inset-x-0 bottom-0 h-[54dvh] bg-gray-800 text-white p-4 overflow-y-auto md:inset-x-auto md:right-0 md:top-0 md:h-full md:w-80">
            <h2 className="text-xl font-bold mb-4 text-yellow-400">{character.name}</h2>
            <div className="mb-4">
              <div className="flex justify-between mb-1">
                <span>HP</span>
                <span>{character.currentHp}/{hpCap()}{hpCap() < character.maxHp ? " (max halved: exhaustion)" : ""}</span>
              </div>
              <div className="w-full bg-gray-700 rounded-full h-2.5">
                <div 
                  className="bg-red-600 h-2.5 rounded-full" 
                  style={{ width: `${Math.min(100, (character.currentHp / hpCap()) * 100)}%` }}
                ></div>
              </div>
            </div>

            <p className="text-sm text-gray-300 mb-4" data-testid="play-credits">
              Credits: {(character.credits ?? 0).toLocaleString()} · AC {character.armorClass}
              {play.debt ? <span className="ml-1 text-red-300">· owes {play.debt.toLocaleString()}</span> : null}
            </p>

            {(play.boon || play.poison || play.substance || addictionLevel > 0) && (
              <div className="mb-4 space-y-0.5 text-xs" data-testid="play-status">
                {play.boon && <p className="text-cyan-200">Prepared: {play.boon.tool}, {play.boon.feature}{play.boon.die ? ` (d${play.boon.die})` : ""} until your next rest.</p>}
                {play.poison && <p className="text-green-300">Poison on the weapon: {play.poison.dice}, DC {play.poison.dc}.</p>}
                {play.substance && <p className={play.substance.phase === "high" ? "text-yellow-200" : "text-red-300"}>{play.substance.name}: {play.substance.phase === "high" ? "a high, waiting for your next check or fight" : `a low for ${Math.max(0, play.substance.ends - clock)} more minutes`}.</p>}
                {addictionLevel > 0 && <p className="text-red-300">Addiction level {addictionLevel}: lows last longer{addictionLevel >= 2 ? ", highs are shorter" : ""}.</p>}
              </div>
            )}

            {encounterHere && (["talk", "follow", "surround"].includes(encounterHere.phase) || gangReady) && (
              <div className="mb-4 space-y-2 rounded border border-yellow-500/60 p-2 text-xs" data-testid="encounter">
                <h3 className="font-semibold text-yellow-300">{encounterHere.title}</h3>
                <p className="text-gray-300">
                  {encounterHere.phase === "follow"
                    ? `${encounterHere.person} is following you. Take them to ${world?.areas[encounterHere.target ?? ""]?.name ?? "the place they named"}: walk to its front door with them.`
                    : encounterHere.text}
                </p>
                <div className="flex flex-wrap gap-1">
                  {optionsOf(encounterHere, level, pathToTeach(learner), character.credits ?? 0).map((option, index) => (
                    <Button key={option.label} size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={inCombat || dead || (option.cost ?? 0) > (character.credits ?? 0) || (encounterHere.kind === "robbery" && (!gangReady || here?.kind !== "building"))} onClick={() => answerEncounter(index)}>
                      {option.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {dead && (
              <div className="mb-4 p-2 rounded bg-red-900/50 text-sm" data-testid="play-dead">
                <p className="font-semibold">{character.name} is dead.</p>
                <p className="text-gray-300">By the rules this character's story is over. As a house rule you can bring them back.</p>
                <Button size="sm" variant="outline" className="mt-1" onClick={revive}>
                  Revive (house rule)
                </Button>
              </div>
            )}
            <p className="text-sm text-gray-300 mb-4" data-testid="play-hit-dice">
              Level {level} · Hit Dice {hitDiceLeft}/{level} ({hitDiceLabel(character)}{hitDiceLabel(character).includes("+") ? ", the largest spent first: house rule" : ""}) · {character.experience ?? 0} XP
              {level < 20 && (character.experience ?? 0) >= calculateExperienceForLevel(level + 1) && !inCombat && (
                <Link to={`/characters/${character.id}`} className="block text-yellow-400 underline" data-testid="play-level-up">
                  Level up available: open the character sheet
                </Link>
              )}
            </p>

            <div className="mb-4">
              <div className="flex justify-between mb-1">
                <span>{pointsName}</span>
                <span>{character.currentForcePoints}/{character.maxForcePoints}</span>
              </div>
              <div className="w-full bg-gray-700 rounded-full h-2.5">
                <div 
                  className="bg-blue-600 h-2.5 rounded-full" 
                  style={{ width: `${character.maxForcePoints ? (character.currentForcePoints / character.maxForcePoints) * 100 : 0}%` }}
                ></div>
              </div>
            </div>

            <div className="mb-3 flex flex-wrap gap-1" data-testid="hud-tabs">
              {(["here", "party", "trade", "quests", "nemeses", "comms", "pack", ...(TEST_MENU ? ["downtime"] : []), "gm", "sound", ...(TEST_MENU ? ["test"] : [])] as HudTab[]).map((tab) => (
                <Button key={tab} role="tab" aria-selected={hudTab === tab} size="sm" variant={hudTab === tab ? "default" : "outline"} className="h-8 px-2 text-xs" onClick={() => setHudTab(tab)} data-testid={`hud-tab-${tab}`}>
                  {{ here: "Here", party: "Party", trade: "Trade", quests: "Quests", nemeses: "Enemies", comms: "Comms", pack: "Inventory", downtime: "Downtime", gm: "GM Interface", sound: "Sound", test: "Test" }[tab]}
                  {tab === "nemeses" && (world?.nemeses?.mercy.length ?? 0) > 0 && hudTab !== "nemeses" && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-red-400" />}
                  {tab === "trade" && dealingNow && hudTab !== "trade" && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-300" />}
                </Button>
              ))}
            </div>
            {hudHere()}
            {hudParty()}
            <div className={hudTab === "trade" ? "" : "hidden"} data-testid="hud-trade">
              {dealingNow ? (
                <div className="space-y-1" data-testid="trade-hud">
                  <p className="font-semibold text-amber-200">{dealingNow.o.name}</p>
                  <p className="text-xs text-gray-300">{[dealingNow.o.species, dealingNow.o.role, dealingNow.o.disposition].filter(Boolean).join(", ")}</p>
                  {dealings(dealingNow.o, dealingNow.holderId)}
                </div>
              ) : (
                <p className="text-sm text-gray-400" data-testid="trade-none">Tap a trader, dealer or stallholder on the map and what they sell, buy and do comes up here.</p>
              )}
            </div>
            {hudTab === "nemeses" && <NemesisPanel state={world?.nemeses} onMercy={showMercy} disabled={inCombat || dead} />}
            {hudTab === "comms" && world && character && (() => {
              const planetOf = (id: string) => ancestor(world, id, "planet")?.id;
              const mine = commsOf(character.equipment);
              // People the party is warm to who carry a commlink, and the other players of a co-op game
              const contacts: CommsContact[] = Object.entries(standing.regard ?? {})
                .filter(([, r]) => r >= 20)
                .flatMap(([id, r]) => {
                  const found = findOccupant(world, id);
                  if (!found || !found.occupant.loadout?.some((n) => /^(commlink|holocomm)/i.test(n))) return [];
                  const o = found.occupant;
                  const call = canCall({ fromPlanet: hereId ? planetOf(hereId) : undefined, toPlanet: planetOf(found.area.id), fromHas: !!mine, toHas: true, transceiver: aboardShip?.name });
                  return [{ via: call.via, id: o.id, name: o.name, species: o.species, role: o.role, disposition: o.disposition, creature: o.creature, gender: genderOf(o), attitude: levelName(regardLevel(r)), kin: kinLine(world, o), where: found.area.name, ok: call.ok, why: call.why }];
                });
              const mates: CommsMate[] = coopHere
                ? coopOthers().filter((m) => m.connected).map((m) => {
                    const call = canCall({ fromPlanet: hereId ? planetOf(hereId) : undefined, toPlanet: planetOf(m.areaId), fromHas: !!mine, toHas: true });
                    return { id: m.id, name: m.name, where: world.areas[m.areaId]?.name ?? "somewhere", ok: call.ok, why: call.why };
                  })
                : [];
              return (
                <CommsPanel
                  hasComms={!!mine}
                  contacts={contacts}
                  mates={mates}
                  says={coopSays}
                  player={talkPlayer}
                  ship={aboardShip?.name}
                  ring={ringing ?? undefined}
                  scene={(where) => `A call over commlinks: you are at ${here?.name ?? "somewhere"}, they are at ${where}. ${talkScene()}`}
                  onSpoke={(id) => { const o = personById(world, id); if (o) saveCampaign({ factionInfluence: reputation(world, standing, o.id, CHANGE.talk, CAPS.talk).standing }); }}
                  onSay={(text, to) => sayToMates(text, { species: character.species, role: klass?.name ?? character.class, gender: String(character.appearance?.gender ?? "").toLowerCase() }, to)}
                />
              );
            })()}
            {hudQuests()}
            {hudPack()}
            {hudTab === "downtime" && TEST_MENU && (
              <div>
                {character && downtimeFor()}
              </div>
            )}
            {hudTab === "gm" && (
              <div>
            <GMReportManager
              character={character}
              campaign={campaign}
              world={world}
              here={here}
              exits={exits}
              saveCharacter={saveCharacter}
              saveCampaign={saveCampaign}
              disabled={inCombat || dead}
            />
              </div>
            )}
            {hudTab === "sound" && (
              <div data-testid="hud-sound">
                <SoundControls />
              </div>
            )}
            {TEST_MENU && hudTab === "test" && (
              <div>
              {testMenu()}
              </div>
            )}
      </div>
        )}

        {/* Combat UI */}
        {pitOpen && <PitArena enhanced={pitEnhanced} opponentFor={(bout) => pitOpponent(monsterData as unknown as Sw5eMonster[], bout, Math.random)} launch={launchBout} keepHp={keepPitHp} bank={bankPit} onExit={exitPit} realtime={playMode === "shooter"} />}
        {showCombat && !pitOpen && <PlayCombat items={combatItems} />}
        {shipFight && <ShipCombatPanel onFinish={finishShipFight} />}
      </KeyboardControls>
    </div>
  );
}

