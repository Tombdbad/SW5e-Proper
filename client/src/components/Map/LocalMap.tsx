import { useRef, useState, useEffect, useLayoutEffect, useMemo } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Text, useTexture, OrbitControls, PerspectiveCamera } from "@react-three/drei";
import * as THREE from "three";
import { useKeyboardControls } from "@react-three/drei";
import { create } from "zustand";
import { useMap } from "@/lib/stores/useMap";
import { useCoop } from "@/lib/coop";
import { useCombat, onPartySide } from "@/lib/stores/useCombat";
import { canopyOf, deckSquares, waterOf, isWaterCraft, isSubmersible, HELM_PACE, type WaterLife } from "@shared/logic";
import { standsAt, stairsGoals, arrivalSquares, climbAt, canStep, floorsOf, piecesIn, squaresOf, type Companion, type Cart, type PartyVehicle, type Vehicle, hangarStoreys } from "@shared/logic";
import { cityLayout, cityShells, afterHoursLock, alleyAt, alleysOf, ambushIn, bayBerth, bayDoor, gangSpots, gangStarts, lawAt, childrenOf, trailOf, exitsOf, floorPlan, createRandom, counterSides, isCounter, isLocal, formOf, openAir, districtAt, trapsIn, useKindOf, unitOf, ALERT, blockadeAt, type Squad, type Mover, type DistrictPlan, type Rect, type Area, type Exit, type Occupant, type RoomAsset, type RoomLayout, type Ship, type World, nodeAt, worldLook } from "@shared/logic";
import type { VerticalMove } from "@shared/logic";
import { transitMs, transitAt, geomOf, type TransitKind, type TransitGeom, type Edge as TransitEdge } from "./interiors/transit";
import GalaxyMap, { Probe, Rig, useTaps, tapTime, type MapAction } from "./GalaxyMap";
import { floorOf, tokenOf, SIDE_COLORS } from "./sprites";
import { CaveMound, CaveSlab } from "./interiors/CaveRoom";
import { PACKS, facing, hasWalls, isBaked, packOf, pieceOf, wallFilesOf, wallPackOf } from "./interiors/packs";
import { loadModel } from "./interiors/assets";
import { type Bend, type WallRun } from "./interiors/Walls";
import { AIM, aimAt, aimFrom, partyMotion, stance, useView, type Aimed } from "./interiors/aim";
import { motion, nowSeconds, setDown, climbPhase, mountPlace, turnStep, turnPace, type Motion, type Turning } from "./interiors/limbs";
import { useAir, jumpOf, flightOf, reelTo, vaultTo, vaultHeight, lowPiece, bindAirKeys, partyHeight, AIR, FEET, type JumpStats } from "./interiors/air";
import { ViewRig } from "./interiors/ViewRig";
import { ShooterLayer, type ShooterCtx } from "./interiors/Shooter";
import { useShoot, pieceNow } from "./interiors/shoot";
import { isArenaBowl, terrainStyleOf, districtGround, districtGroundOf, seamMarks, bulkOf, breakOf, shoveAsset } from "@shared/logic";
import { blastOf, type Prop } from "@shared/logic/shooter";
import { signOf, signpostOf } from "@shared/logic/signs";
import { CLUSTER } from "./babylon";
import { ReliefGround, reliefSets } from "./terrain";
import { bondOf, chatScene, talkNotes, talkPlace, townTalk } from "@shared/logic/relations";
import { type ChatPerson } from "@/lib/voice";
import { CROUCH_FACTOR, PRONE_FACTOR, stickWalk, useRun, WALK_FACTOR, type Walk } from "./interiors/stick";
import { packTone } from "./interiors/tones";
import { wealthOf } from "./interiors/wealth";
import { familyOf, crownOf, switchbackPieces, wellLook, WELL_SLAB, type WellLook } from "./interiors/architecture";
import { STREET_DECOR, extPackOf, roofPropOf, roofSpot, propScale, corniceOf, roofEdgeOf, edgeOnRoof, facadePlan, type OpeningKind, kitStairScale } from "./interiors/modular";
import { modIntParts, useModIntParts } from "./interiors/body";
import { BoardTable } from "@/components/Games/DejarikGame";
import { BoardRig, useBoard } from "@/components/Games/cards";
import { LIBRARY, Decks, FishSchools, Sea, SEA_Y, SWIM_Y, UNDER_SWIM_Y, UnderSea } from "./siteAssets";
import { CityBeyond, type CityPart, SignBoards, SignLights, GlowLights, LightPool, nearest, type MountedSign, type LightSlot, BasePieceModel, CanopyBridge, CanopyDeck, CanopyLadder, CanopyPlatform, CartModel, CurtainWall, SeamPilaster, FarGround, GardenGround, GroundSurface, Scatter, StallModel, ambientBackdrop, ambientBlockers, ambientCover, fixturesOf, groundTexture, floorLook, keeperSpot, paletteOf, stallState, useQuality, type Placed } from "./siteAssets";
import { WallAnchor, TIMBER_SET, wallMaterial, wallSet, type WallSet } from "./surfaces";
import { seatState, easeSit, smooth, errandLength, type SeatState, type Shot } from "./interiors/limbs";
import { usePartyLook, useRoomLights, Figure, turnOf, MotionContext, GroundContext, type CrewMember, stoolsOf, Chest, NodeModel, SpeederModel, DomeRoof, ModFacade, ModRoofTiles, ArchReliefs, RoofEdge, BridgeWalk, TubeWalk, openingOutline, styleOf } from "./models";
import { useLamps, Decor, ArchPiece, ModPiece } from "./furniture";
import { BuildingModel } from "./buildings";
import { RoomBlock, KitRoomBlock, BLOCK_WALL } from "./roomPieces";
import { hue, type Style } from "./kit";
import { HullOutline, shipMakeOf } from "./shipModels";
import { radiiOf as shapeRadii, insetAt, outline, type Side as FootSide } from "@shared/logic/footprint";
import { aroundSquares, nearestOpen, route } from "./routing";
import { Ascent, SlopedRail, Terrace } from "./stairs";
import { useClock, useMinutes, minuteNow, type V3, AimBox, Box, Cyl, RAMP_DECK, RUSTIC, Balustrade, Mast, WALLS, GROUND, STEEL, canopyRails, isLarge, riderSeat, Label, Hit, LEVEL_H, levelY, rise, rampAt, floorAt, BALUSTRADE_HEIGHT, type Sq, ring, along } from "./mapParts";
import { BayBerth, HangarRoof, FLOORS, WAY_COLORS, WALL_HEIGHT, isWay, PANE_SCALE, paneScaleOf, type WayPlace, wayPlace, type Meet, MeetFill, WindowLights, Doorway, RoomShell, SeaBeasts, CaveBeyond } from "./roomShell";
import { useTalkWorld, BOAT_FLOAT, CoopPeers, WOOD, type Setting, type LifeApi, sqKey, apart, squareOf, claims, claimSquare, claimedBy, whereNow, chatPerson, Life, Follower, HandledCarts, Wanderer, type Walker, type Stroll, Strollers, pickMount, Walkers, type SquadSpot, Squads, Barricade } from "./townsfolk";
import { usePartySpot, DuelPieces, PitBout } from "./fightScenes";
import { Sky, WorldLayer } from "./worldLayer";
export { usePartySpot, PitBoutFight, FightScene, SpaceScene } from "./fightScenes";
export { useTalkWorld, lifeLink, type LifeApi, whereNow, facingNow } from "./townsfolk";
export { RoomShell, vaultOf } from "./roomShell";
export { useClock, CLOCK_STEP, useMinutes, type V3, Box, Cyl, RAIL, RUSTIC, RIDER_HIPS, LEVEL_H, BALUSTRADE_HEIGHT } from "./mapParts";

// The flying games draw the same ships and speeders
export { ShipModel, SpeederModel } from "./models";

interface LocalMapProps {
  // The campaign's generated world and where the party is in it
  world?: World | null;
  hereId?: string | null;
  // The place being looked at (a system, planet, settlement or building is shown from the
  // inside, anything above a system as the galaxy); by default the place the party is in
  viewId?: string | null;
  // The place picked out
  selectedId?: string | null;
  // What a tap asks for (see MapAction)
  onAct?: (action: MapAction) => void;
  // Nothing can be done on foot just now (the character is dead, a place is being built)
  locked?: boolean;
  // Show what the party has not seen: any room can be opened up (the atlas)
  reveal?: boolean;
}

// The view that shows where someone standing in an area is: a building for its rooms and its
// street, the place itself for a settlement, planet or system
export function viewOf(world: World, areaId: string): string {
  const area = world.areas[areaId];
  if (!area) return world.rootId;
  if (area.kind === "room") return area.parentId ?? world.rootId;
  return area.kind === "galaxy" || area.kind === "region" ? world.rootId : area.id;
}
// Where the party is at this frame, on the same grid, and how fast it is going (squares a second, eased): read by the shooter's watchers (Play's
// notice loop, shooter.ts stepNotice); `area` is the room it is in, or the place on whose map it walks
export const partyLive = { area: null as string | null, x: 0, y: 0, speed: 0, at: 0 };

// The party going up to a roof or down from it (shared/logic verticalMove; the path is interiors/transit.ts): Play asks for it and waits
// until it is over, the scene carries the figure along it, and only then does Play move the party to the roof or the street
export interface TransitRun { id: number; kind: TransitKind; up: boolean; area: string; levels: number; start: number; ms: number }
let transitCount = 0;
// `ask` is the request, which the scene answers by walking the party to the foot of the way and beginning (`now`); the animation is timed by
// the wall clock, not the frames (a slow device still gets on with the game). Where nothing answers (no scene is drawn) the party goes at once.
export const useTransit = create<{ ask: (VerticalMove & { id: number }) | null; now: TransitRun | null; play: (move: VerticalMove) => Promise<void>; claim: (id: number) => void; begin: (id: number) => TransitRun | null; end: () => void }>((set, get) => {
  let finish: (() => void) | null = null;
  let claimTimer: ReturnType<typeof setTimeout> | undefined;
  let capTimer: ReturnType<typeof setTimeout> | undefined;
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  const done = () => {
    clearTimeout(claimTimer);
    clearTimeout(capTimer);
    clearTimeout(endTimer);
    set({ ask: null, now: null });
    const f = finish;
    finish = null;
    f?.();
  };
  return {
    ask: null,
    now: null,
    play: (move) => new Promise<void>((resolve) => {
      if (get().ask || get().now) return resolve();
      finish = resolve;
      set({ ask: { ...move, id: ++transitCount } });
      claimTimer = setTimeout(done, 700);
      capTimer = setTimeout(done, 25000);
    }),
    claim: (id) => { if (get().ask?.id === id) clearTimeout(claimTimer); },
    begin: (id) => {
      const a = get().ask;
      if (!a || a.id !== id) return null;
      // (test builds: localStorage sw5e.transitSlow = 8 makes it eight times slower, to look at a frame of it)
      const slow = (() => { try { return import.meta.env.VITE_TEST_MENU === "1" ? Math.max(1, Number(localStorage.getItem("sw5e.transitSlow")) || 1) : 1; } catch { return 1; } })();
      const run: TransitRun = { id, kind: a.kind, up: a.up, area: a.area, levels: a.levels, start: performance.now(), ms: transitMs(a.kind, a.levels) * slow };
      set({ now: run });
      endTimer = setTimeout(done, run.ms + 40);
      return run;
    },
    end: done,
  };
});

// A base piece being set down (shared/logic bases.ts): Play picks the item, the map shows where it would stand by the party and a tap on
// an open square puts it there (MapAction "place"); `face` is turned by Play's Turn button
export const usePlacing = create<{ piece: { item: string; name: string; w: number; h: number; places: ("outdoors" | "indoors")[]; look: string } | null; face: number; set: (piece: { item: string; name: string; w: number; h: number; places: ("outdoors" | "indoors")[]; look: string } | null) => void; turn: () => void }>((set) => ({
  piece: null,
  face: 0,
  set: (piece) => set({ piece, face: 0 }),
  turn: () => set((s) => ({ face: (s.face + 1) % 4 })),
}));
// Two people about to talk, each as the model is told of them: their nature and view of the party, and what the other is to them
// (shared/logic/relations.ts talkNotes, bondOf); and what the town says (townTalk)
function talkersOf(world: World, a: Occupant, b: Occupant): [ChatPerson, ChatPerson] {
  const { standing, party } = useTalkWorld.getState();
  return [
    { ...chatPerson(a), notes: talkNotes(world, standing, a, party), bond: bondOf(world, a, b).text },
    { ...chatPerson(b), notes: talkNotes(world, standing, b, party), bond: bondOf(world, b, a).text },
  ];
}
const newsOf = (world: World, areaId: string) => townTalk(world, useTalkWorld.getState().party, trailOf(world, areaId).find((a) => a.kind === "settlement")?.id);
// A district's loading screen (BuildingScene): how many of its kinds of room have been got ready, of how many (none: no screen), and when
// the last one went (performance.now()); and the districts got ready this session, which do not show it again
export const useWarmup = create<{ total: number; done: number; ended?: number }>(() => ({ total: 0, done: 0 }));
const READY_DISTRICTS = new Set<string>();
// The kinds of room got ready this session, in any district (2026-11-28): their shaders and maps stay with Babylon for the session, so the
// next district opens only the kinds it has new (and its own streets)
const WARMED_KINDS = new Set<string>();
// ... and on this device between visits (2026-12-07, the user: "speed up the loading of districts - maybe caches"). Most kinds of room draw
// nothing with a shader that the kinds got ready before them or the streets have not compiled already, and were only built again behind the
// screen, 0.4 s a kind with every shader compiled (a spaceport district of 27 kinds came back after 22.6 to 27.6 s on an HD 530). So each
// kind got ready is remembered with the shaders it drew, and a district's streets with theirs; on a later visit a kind is got ready only if
// it drew a shader that is not compiled yet and is not one of the streets' (the streets are the last step), so every shader a room needs is
// still compiled behind the screen. The browser keeps compiled shaders on disk, so those compiled again go faster too. Kept in localStorage
// under the renderer's `shaderKey` (the browser, the graphics card and its driver, the renderer as built and the look chosen), each shader as
// a short hash, with the time the kind or streets were last got ready or met, for two weeks; a record for each of the last three keys used
// (the render scale monitor may lower the tier in play, and a visit starts from the device's own again). A kind left out whose room proves
// slow to be ready the first time it is opened (`COVERED_KINDS`) drops the records, and the next visit gets every kind ready again.
const WARM_STORE = "sw5e.warmedKinds";
const WARM_KEEP = 14 * 24 * 3600 * 1000;
// (a room of a kind left out taking longer than this to be ready on its first opening: it needed shaders compiled afresh, which on an HD 530
// took four to eight seconds a kind of room)
const WARM_SLOW = 2500;
type Warmed = Record<string, [number, string]>;
interface WarmRecord {
  kinds: Warmed;
  streets: Warmed;
  used: number;
}
let warmRecord: { key: string; record: WarmRecord } | null = null;
// (everything kept, by key: none if there is no storage or what is there is not ours)
function warmSaved(): Record<string, Partial<WarmRecord>> {
  try {
    const all = JSON.parse(localStorage.getItem(WARM_STORE) ?? "{}");
    return all && typeof all === "object" && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}
function warmStore(key: string): WarmRecord {
  if (warmRecord?.key === key) return warmRecord.record;
  const fresh = (list: unknown): Warmed => {
    const out: Warmed = {};
    for (const [k, v] of Object.entries((list ?? {}) as Record<string, unknown>)) {
      if (Array.isArray(v) && typeof v[0] === "number" && typeof v[1] === "string" && Date.now() - v[0] < WARM_KEEP) out[k] = [v[0], v[1]];
    }
    return out;
  };
  const saved = warmSaved()[key];
  warmRecord = { key, record: { kinds: fresh(saved?.kinds), streets: fresh(saved?.streets), used: Date.now() } };
  return warmRecord.record;
}
function saveWarm() {
  if (!warmRecord) return;
  const all = warmSaved();
  all[warmRecord.key] = { ...warmRecord.record, used: Date.now() };
  const kept = Object.entries(all).filter(([, r]) => typeof r?.used === "number").sort((a, b) => b[1].used! - a[1].used!).slice(0, 3);
  try {
    localStorage.setItem(WARM_STORE, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    /* no storage: remembered for this session only */
  }
}
function forgetWarmed() {
  try {
    localStorage.removeItem(WARM_STORE);
  } catch {
    /* nothing kept */
  }
  warmRecord = null;
}
// The kinds of room left out of a district's warm-up this session as needing no shader of their own, until each is first opened (timed then)
const COVERED_KINDS = new Set<string>();
// (the huts of a tree or stilt village are timber and thatch, not the pale plaster of the biome's towns: 2026-11-06, the user: "the colour applied to the trunk and cabins" was wrong)
const TIMBER: Record<string, string> = { forest: "#6b4f33", jungle: "#6a5636", swamp: "#5c4e36" };
// How long getting on or off a mount takes, and where the rider's feet are in the saddle (the seat is a figure's hips: RIDER_HIPS over its feet)
const MOUNT_MS = 1100;
// How far out past the ground of a place on the water a craft can be taken (squares)
const BOAT_REACH = 14;
// A companion in a seat of a craft (models.tsx CraftCrew)
const crewOf = (c: Companion): CrewMember => ({ kind: tokenOf({ name: c.name, role: c.kind === "droid" ? "utility droid" : c.role, creature: c.creature }), name: c.name, species: c.species, role: c.role, creature: c.creature, size: c.size, modules: c.kind === "droid" ? c.custom : undefined, ring: SIDE_COLORS.friendly });
// The craft a player is at the helm of, said in a line for the other players (co-op `pos`), and read back
const rideKey = (v: PartyVehicle) => [v.look ?? "", v.model, v.seats ?? "", v.name].join("|").slice(0, 90);

// ---- What glows in a fight lights what is round it (2026-11-16, batch F) ----
// A bolt in flight, where it strikes, a muzzle as it fires, and a lit saber in a fighter's hands throw their colour on the walls, the floor and
// the fighters, through a pool of clustered lights (siteAssets.tsx LightPool; babylon.ts lightBudget: 8 on full detail, 4 on lite, none where
// the device cannot cluster), the nearest and the brightest first. Read from the live fight (`window.__shooter`, the sim the shooter layer
// runs: interiors/Shooter.tsx is not touched), in the same frame of the scene as the shooter draws it (a square (x, y) at (x - cx, h, y - cz)).
const BOLT_LIGHT: Record<string, string> = { foe: "#ff3b30", ally: "#5ac8fa", player: "#7dd3fc", reflected: "#ffd60a" };
const FLASH_S = 0.08; // a muzzle flash, a second
const STRIKE_S = 0.14; // a bolt's strike
type Glint = { x: number; y: number; z: number; color: string; until: number; intensity: number; distance: number };
function FightLights({ session, ctx }: { session: { id: string | number }; ctx: { current: { cx: number; cz: number } } }) {
  const seen = useRef(new Map<number, { x: number; y: number; z: number; color: string; life: number }>());
  const glints = useRef<Glint[]>([]);
  const started = useRef(false);
  return (
    <LightPool
      count={8}
      fill={(camera, slots, now) => {
        const sim = (window as unknown as { __shooter?: { _session?: string | number; units: { x: number; y: number; h: number; hp: number; side: string; gun?: unknown; swing: number; blocking: boolean; blade?: { saber: boolean } }[]; bolts: { id: number; x: number; y: number; h: number; side: string; life: number; reflected?: boolean; natural?: boolean; harpoon?: boolean; blade?: boolean }[] } }).__shooter;
        if (!sim || sim._session !== session.id) return;
        const { cx, cz } = ctx.current;
        const live = new Set<number>();
        const candidates: LightSlot[] = [];
        for (const b of sim.bolts) {
          if (b.natural || b.harpoon || b.blade) continue;
          live.add(b.id);
          const color = b.reflected ? BOLT_LIGHT.reflected : BOLT_LIGHT[b.side] ?? BOLT_LIGHT.foe;
          const at = { x: b.x - cx, y: b.h, z: b.y - cz, color, life: b.life };
          // (a new bolt: its muzzle flashes where it left; not those already in flight when the lights came)
          if (started.current && !seen.current.has(b.id)) glints.current.push({ x: at.x, y: at.y, z: at.z, color: "#fff2b0", until: now + FLASH_S, intensity: 10, distance: 6 });
          seen.current.set(b.id, at);
          candidates.push({ x: at.x, y: at.y, z: at.z, color, intensity: 3, distance: 4 });
        }
        started.current = true;
        // (a bolt gone with flight left in it struck something where it was last seen; one that ran out of range just fades)
        for (const [id, at] of seen.current) if (!live.has(id)) { seen.current.delete(id); if (at.life > 0.1) glints.current.push({ x: at.x, y: at.y, z: at.z, color: at.color, until: now + STRIKE_S, intensity: 8, distance: 4.5 }); }
        glints.current = glints.current.filter((g) => g.until > now);
        for (const g of glints.current) candidates.push({ x: g.x, y: g.y, z: g.z, color: g.color, intensity: g.intensity, distance: g.distance });
        // (the sabers are lit by GlowLights, from the blades where the figures hold them: interiors/limbs.ts GLOWS, 2026-12-03)
        // (the flashes and strikes first, then the nearest)
        const near = nearest(candidates, (s) => [s.x, s.y, s.z], camera, 32).sort((a, b) => b.intensity - a.intensity);
        for (const s of near) slots.push(s);
      }}
    />
  );
}
// The party's own light (a glowrod switched on, a luminous weapon: GameBoard's protections().light) lights the map round it outside a fight too
export const useCarriedLight = create<{ on: boolean }>(() => ({ on: false }));
// (carried at the chest; dark until the renderer has clustered its lights, and where it cannot: babylon.ts CLUSTER, checked each frame)
function CarriedLight() {
  const light = useRef<THREE.PointLight>(null);
  useFrame(() => { if (light.current) light.current.intensity = CLUSTER.on ? 6 : 0; });
  return <pointLight ref={light} position={[0, 1.3, 0.3]} color="#fff1d6" intensity={0} distance={9} decay={2} />;
}
// The same, at the middle of the tread that point is on (stairs.tsx Ascent and Switchback: how many treads a flight has)
const treadAt = (l: RoomLayout, x: number, y: number, form?: string): number => {
  if (!l.climb || form !== "stairs" || l.ramp) return climbAt(l, x, y);
  const ew = l.climb.toward === "e" || l.climb.toward === "w";
  const along = ew ? l.width : l.height;
  const a = ew ? x : y;
  if (a <= 0 || a >= along) return climbAt(l, x, y);
  const count = l.switchback ? along * 3 : Math.max(4, Math.round(along * 2.4));
  const mid = ((Math.floor((a / along) * count) + 0.5) / count) * along;
  // (a straight flight's treads are drawn at the top of their rise)
  return Math.min(1, climbAt(l, ew ? mid : x, ew ? y : mid) + (l.switchback ? 0 : 0.5 / count));
};
const sameFootprint = (a: RoomLayout, b: RoomLayout) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
// The colour of a wall seen while another room is looked into (dimmed) or not
const dimWall = (wall: string, dim: boolean) => new THREE.Color(wall).multiplyScalar(dim ? 0.45 : 1).getStyle();
// Which sides of a gallery are its balustrade: the one opposite the wall it stands against (it runs flush with its host's wall there), so
// that the rail overlooks the room below. A gallery that stands clear of every wall rails its south side.
const railingOf = (gallery: Area, rooms: Area[]): string => {
  const host = rooms.find((r) => r.id === gallery.tags.find((t) => t.startsWith("host:"))?.slice(5));
  if (formOf(gallery) !== "gallery" || !gallery.layout || !host?.layout) return "";
  const g = gallery.layout;
  const h = host.layout;
  if (g.y === h.y) return "s";
  if (g.y + g.height === h.y + h.height) return "n";
  if (g.x === h.x) return "e";
  if (g.x + g.width === h.x + h.width) return "w";
  return "s";
};

// Where on a room's wall line something set in the wall sits (in the room's own squares), and
// how it is turned
const onWall = (layout: { width: number; height: number }, a: RoomAsset): { x: number; z: number; turn: number } =>
  a.side === "n" ? { x: a.x + 0.5, z: 0, turn: 0 } : a.side === "s" ? { x: a.x + 0.5, z: layout.height, turn: 0 } : a.side === "w" ? { x: 0, z: a.y + 0.5, turn: Math.PI / 2 } : { x: layout.width, z: a.y + 0.5, turn: Math.PI / 2 };
const OPPOSITE: Record<FootSide, FootSide> = { n: "s", s: "n", e: "w", w: "e" };
function meetsOf(room: Area, rooms: Area[]): Meet[] {
  const l = room.layout;
  if (!l || l.shape || formOf(room) || l.mask) return [];
  const out: Meet[] = [];
  for (const other of rooms) {
    const m = other.layout;
    if (!m?.shape || other === room || (m.level ?? 0) !== (l.level ?? 0)) continue;
    const radii = shapeRadii(m.shape, m.width, m.height);
    const line = outline(m.width, m.height, radii);
    const sides: [FootSide, boolean][] = [["e", m.x === l.x + l.width], ["w", m.x + m.width === l.x], ["s", m.y === l.y + l.height], ["n", m.y + m.height === l.y]];
    for (const [side, touching] of sides) {
      if (!touching) continue;
      const across = side === "e" || side === "w";
      const [lo, hi] = across ? [Math.max(l.y, m.y), Math.min(l.y + l.height, m.y + m.height)] : [Math.max(l.x, m.x), Math.min(l.x + l.width, m.x + m.width)];
      if (hi - lo <= 0) continue;
      const start = across ? l.y : l.x;
      const otherStart = across ? m.y : m.x;
      const depth = (u: number) => insetAt(m.width, m.height, radii, OPPOSITE[side], u + start - otherStart);
      const shift: [number, number] = [m.x - l.x, m.y - l.y];
      const place = (a: RoomAsset): WayPlace | undefined => {
        if (a.side !== side) return undefined;
        const along = across ? a.y : a.x;
        if (along < lo - start || along >= hi - start) return undefined;
        const theirs = across ? { ...a, side: OPPOSITE[side], x: 0, y: along + start - otherStart } : { ...a, side: OPPOSITE[side], x: along + start - otherStart, y: 0 };
        const p = wayPlace(line, m.width, m.height, theirs as RoomAsset);
        return { ...p, a, at: [p.at[0] + shift[0], p.at[1] + shift[1]] };
      };
      out.push({ side, a: lo - start, b: hi - start, depth, place });
    }
  }
  return out;
}
// A lit window seen from the street at night (2026-11-03, the user: the light of a room shines out of its windows, but not of a building locked for
// the night): the pane glows warm, and the light falls on the ground outside in a soft patch (a window on the ground floor; one above lights the
// street less, and only its pane shows). `out` is the way outward, as a step along x and z of the room's own frame.
let SPILL: THREE.CanvasTexture | null = null;
function spillTexture() {
  if (SPILL || typeof document === "undefined") return SPILL;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return (SPILL = new THREE.CanvasTexture(c));
}
function WindowGlow({ style, pane, bend }: { style?: Style; pane?: RoomAsset["pane"]; bend?: Bend }) {
  const scale = PANE_SCALE[pane?.size ?? "small"] ?? [1, 1, 1];
  const geo = useMemo(() => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(openingOutline("window", style, scale).map(([x, y]) => new THREE.Vector2(x, y))), 8);
    if (!bend) return g;
    const bent = bend.apply(g);
    g.dispose();
    return bent;
  }, [style?.arch, style?.porthole, scale.join(","), bend?.key]);
  useEffect(() => () => geo.dispose(), [geo]);
  // (one pane on each side of the wall's line, inside the glass: which way is out depends on the wall the window is in, and the one on the
  // inner side is hidden by the wall: with one, the windows of two walls in four were dark, 2026-11-03)
  return (
    <>
      {[0.03, -0.03].map((z) => (
        <mesh key={z} geometry={geo} position={[0, 0, z]} raycast={() => null}>
          <meshBasicMaterial color="#d9bf93" side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}
function WindowSpill({ at, out, width }: { at: [number, number]; out: [number, number]; width: number }) {
  const tex = spillTexture();
  return (
    <mesh position={[at[0] + out[0] * 1.95, 0.035, at[1] + out[1] * 1.95]} rotation={[-Math.PI / 2, 0, out[0] ? Math.PI / 2 : 0]} raycast={() => null} renderOrder={2}>
      <planeGeometry args={[Math.max(1.6, width * 2.4), 3.6]} />
      <meshBasicMaterial map={tex ?? undefined} color="#ffc878" transparent opacity={0.357} depthWrite={false} blending={THREE.AdditiveBlending} />
    </mesh>
  );
}

// The party at a card table (2026-10-27): where it is to sit (a Sabacc table's stool), whether it has sat, and the gesture its hands make. Play
// asks to sit (the map walks the party there and sits it down), plays the game, and asks to stand.
export const useTable = create<{ at: { areaId: string; assetId: string; stool: number } | null; seated: boolean; shot?: Shot; shotKey: number; sit: (at: { areaId: string; assetId: string; stool: number }) => void; arrived: () => void; stand: () => void; gesture: (shot: Shot) => void }>((set) => ({
  at: null,
  seated: false,
  shotKey: 0,
  sit: (at) => set({ at, seated: false }),
  arrived: () => set({ seated: true }),
  stand: () => set({ at: null, seated: false }),
  gesture: (shot) => set((s) => ({ shot, shotKey: s.shotKey + 1 })),
}));
export const LEADER = "leader";

// The test machine's switch: with it set, no one comes up to the party and no gang waits in an alley
export const noEncounters = () => {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem("sw5e.noEncounters") === "1";
  } catch {
    return false;
  }
};

// Says once when a person who has been following the party is close to the party at the place they were to be
// taken to (the front of that building)
function Delivery({ id, at, feet, door, onDeliver }: { id: string; at: React.MutableRefObject<Record<string, Sq>>; feet: React.MutableRefObject<{ x: number; y: number }>; door: Sq; onDeliver: () => void }) {
  const done = useRef(false);
  useFrame(() => {
    const them = at.current[id];
    if (done.current || !them) return;
    if (Math.hypot(feet.current.x - door.x, feet.current.y - door.y) <= 3.5 && Math.hypot(them.x - feet.current.x, them.y - feet.current.y) <= 7) {
      done.current = true;
      onDeliver();
    }
  });
  return null;
}

// Watches for the party walking into an alley (a couple of squares in from both ends), and says so once on each
// entry. The one it stands in when this begins does not count.
function AlleyWatch({ plan, feet, active, onEnter }: { plan?: DistrictPlan; feet: React.MutableRefObject<{ x: number; y: number }>; active: boolean; onEnter: (alley: Rect) => void }) {
  const last = useRef<string | null>(null);
  useFrame(() => {
    const a = alleyAt(plan, Math.round(feet.current.x), Math.round(feet.current.y));
    const key = a ? `${a.x},${a.y}` : "";
    if (last.current === null) last.current = key;
    if (key === last.current) return;
    last.current = key;
    if (a && active) onEnter(a);
  });
  return null;
}

// What bars the ends and the sides of an alley that a gang holds: stacked crates and junk on the open squares
// round it (the squares are barred to the party; this is only how they look)
function AlleyBlock({ squares }: { squares: Sq[] }) {
  return (
    <>
      {squares.map((q, i) => (
        <group key={`${q.x},${q.y}`} position={[q.x + 0.5, 0, q.y + 0.5]} rotation={[0, (i * 0.7) % 1.5, 0]}>
          <Box at={[0, 0.3, 0]} size={[0.8, 0.6, 0.8]} color={i % 3 ? "#6b5a45" : "#4a525c"} />
          {i % 2 === 0 && <Box at={[0.05, 0.8, 0]} size={[0.6, 0.4, 0.6]} color={i % 4 ? "#7a6a52" : "#59636d"} />}
        </group>
      ))}
    </>
  );
}
// Where a rider's beast waits by a door (2026-11-02, the user: "NPC beasts stand on the exact square at the entrance of the buildings their
// riders enter, beasts should not loiter on the same square, and should not stand on the square that shares the building entry"): out from
// the door and to one side, two or three squares from it, never on the square before the door or the line straight out from it (the way
// in stays clear), never where another beast waits (`taken`) or on any building's door square
function hitchBy(door: Sq, outward: Sq, open: (x: number, y: number) => boolean, taken: Set<string>, salt: string): Sq | undefined {
  const across = { x: Math.abs(outward.y), y: Math.abs(outward.x) };
  const spots: { q: Sq; d: number }[] = [];
  for (let k = 0; k <= 3; k++) for (let side = -3; side <= 3; side++) {
    if (side === 0 || Math.max(k, Math.abs(side)) < 2) continue;
    const q = { x: door.x + outward.x * k + across.x * side, y: door.y + outward.y * k + across.y * side };
    spots.push({ q, d: Math.hypot(k, side) + unitOf(`${salt}|${q.x},${q.y}`) * 0.5 });
  }
  return spots.sort((p, q) => p.d - q.d).map((p) => p.q).find((q) => open(q.x, q.y) && !taken.has(`${q.x},${q.y}`));
}

// ---------------------------------------------------------------------------------------------
// A building and the ground around it, to the scale of its floor plan. Standing outside, the
// party sees it closed: its ways in, its windows, a secret way once it has been found, and
// signposts to wherever its street leads. Inside, the room they are in is opened up. A tap on
// the ground walks there; a tap on a door, a cache, someone or a ship walks up to it first.
// ---------------------------------------------------------------------------------------------

const MARGIN = 6;
// Asks the renderer for distance detail in the scene a street or a room is drawn in (babylon.ts `Detail`: what is far is not drawn, casts no
// shadow, and is drawn plainer). A space fight or a map, where the far is what is looked at, does not.
function DistanceDetail() {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    scene.userData.detail = true;
    return () => { scene.userData.detail = false; };
  }, [scene]);
  return null;
}
// (the trees and rocks of the open ground are the asset library's, see `ambientBlockers`: what is here stands about the streets)
// (what stands about the streets and yards of each world: interiors/modular.ts STREET_DECOR)

// The square outside a wall that something set in it opens on to (on the building's grid)
const beyond = (l: RoomLayout, a: RoomAsset) => ({ x: l.x + a.x + (a.side === "e" ? 1 : a.side === "w" ? -1 : 0), y: l.y + a.y + (a.side === "s" ? 1 : a.side === "n" ? -1 : 0) });

function BuildingScene({ world, building, hereId, selectedId, onAct, locked, reveal }: { world: World; building: Area; hereId: string; selectedId?: string | null; onAct?: (action: MapAction) => void; locked?: boolean; reveal?: boolean }) {
  // The buildings that share this one's map: the district it stands in, once the district is
  // planned (shared logic "District plans"); a building of a wild site stands alone
  const district = districtAt(world, building.id);
  const districtPlan = district ? world.districtPlans?.[district.id] : undefined;
  const buildings: Area[] = useMemo(
    () => (district && districtPlan ? district.buildingIds.filter((id) => districtPlan.boxes[id]).map((id) => world.areas[id]).filter((b): b is Area => !!b) : [building]),
    [world, building.id],
  );
  const buildingIds = new Set(buildings.map((b) => b.id));
  // (which of them stand aloft in a tree or stilt village, shared/logic canopyOf)
  const canopyAt = useMemo(() => new Map(buildings.map((b) => [b.id, canopyOf(world, b.id)] as const)), [world, buildings]);
  // The ships that belong to each hangar, away or in: their comings and goings are drawn by the clock
  const based = (world as World & { based?: Record<string, Ship[]> }).based ?? {};
  const rooms = buildings.flatMap((b) => childrenOf(world, b.id).filter((a) => a.kind === "room"));
  const withPlan = rooms.filter((a) => a.layout);
  const plan = withPlan.length
    ? (() => {
        const x = Math.min(...withPlan.map((a) => a.layout!.x));
        const y = Math.min(...withPlan.map((a) => a.layout!.y));
        return { x, y, width: Math.max(...withPlan.map((a) => a.layout!.x + a.layout!.width)) - x, height: Math.max(...withPlan.map((a) => a.layout!.y + a.layout!.height)) - y };
      })()
    : undefined;
  const planned = !!plan && rooms.every((a) => a.layout);
  const trail = trailOf(world, building.id);
  const biome = trail.find((a) => a.kind === "planet")?.type ?? "";
  const wall = trail.some((a) => a.type === "station") || building.type === "starship" ? STEEL : canopyOf(world, building.id) ? TIMBER[biome] ?? "#6b4f33" : WALLS[biome] ?? "#b9ad96";
  // (the wall texture of the building's rooms outside: planks for a tree or stilt village's huts, as they are inside, else by the building's kind and the world)
  const buildingSet: WallSet = canopyOf(world, building.id) ? TIMBER_SET : wallSet(wallPackOf(building.type), biome);
  // The sky and the horizon over the street (none aboard a ship or on a station in space); kept by the building, not rebuilt with the world
  const look = useMemo(() => (building.type === "starship" || (trail.some((a) => a.type === "station") && biome !== "gas giant") ? null : worldLook(world, building.id)), [building.id]);
  const here = world.areas[hereId];
  // The room the party is in, or whether it stands outside; a room opened up to look at (the atlas)
  const inside = planned && here?.kind === "room" && buildingIds.has(here.parentId ?? "") ? here : null;
  const outside = buildingIds.has(hereId);
  const present = planned && (!!inside || outside);
  // While the district is got ready behind its loading screen (see below), the room being got ready is the one opened: one of each kind
  // of room (its building's kind, the pack it is furnished from, its form, above or below ground), which share their shaders and maps
  const [warming, setWarming] = useState<number | null>(null);
  const roomKey = rooms.map((r) => r.id).join(",");
  const warmKinds = useRef<string[]>([]);
  // (the shaders drawn in the step under way; each kind got ready with those it drew, and the kinds left out as needing none of their own:
  // remembered when the district is ready, see warmStore)
  const warmFx = useRef(new Set<string>());
  const warmSeen = useRef<Record<string, string>>({});
  const warmMet = useRef<string[]>([]);
  const kindOf = (r: Area) => {
    const type = world.areas[r.parentId ?? ""]?.type ?? building.type;
    return `${biome}|${type}|${packOf(r.name, type) ?? ""}|${formOf(r) ?? ""}|${(r.layout?.level ?? 0) < 0}`;
  };
  const warmRooms = useMemo(() => {
    const kinds = new Set<string>();
    const list = rooms.filter((r) => {
      if (!r.layout) return false;
      const kind = kindOf(r);
      if (kinds.has(kind) || WARMED_KINDS.has(kind)) return false;
      kinds.add(kind);
      return true;
    });
    warmKinds.current = [...kinds];
    return list;
  }, [roomKey]);
  const warmRoom = warming !== null ? warmRooms[warming] ?? null : null;
  const opened = warmRoom ?? inside ?? (reveal && planned ? rooms.find((a) => a.id === selectedId) ?? null : null);
  // The building the party is in or in front of (or the one being looked at)
  const me = buildings.find((b) => b.id === (inside?.parentId ?? hereId)) ?? building;
  const tapPlace = useTaps(onAct);
  // A fight in the open of this district is fought here, on its streets, roofs and catwalks
  // (a shooter fight, shared/logic/shooter.ts, is fought while walking: the map stays the walking map)
  const duel = useCombat((state) => state.inCombat && !state.realtime && !!district && state.arena.district === district.id);
  // (a real-time fight draws its own fighters, companions among them: the map's stand aside until it is over. A foe is named for its occupant and its number: FightStart.tsx)
  const units = useShoot((s) => s.session?.units);
  const inFight = useMemo(() => new Set((units ?? []).flatMap((u) => [u.id, u.id.replace(/-\d+$/, "")])), [units]);
  // (and those of the place a moment longer, till the fight is settled and the fallen are out of the world)
  const [settling, setSettling] = useState(inFight);
  useEffect(() => {
    if (inFight.size) return setSettling(inFight);
    const t = setTimeout(() => setSettling(inFight), 3000);
    return () => clearTimeout(t);
  }, [inFight]);
  const bystander = (o?: { id: string }) => !!o && !inFight.has(o.id) && !settling.has(o.id);
  const fighting = (o: Occupant) => !bystander(o);
  const duelist = useCombat((state) => (state.inCombat && !state.realtime ? state.combatants.find((c) => c.isPlayer) : undefined));
  // The street can be tapped (to walk, to go in, to pick someone out) when not in a fight
  const tappable = outside && !duel;

  // The ground: the district's streets, or the plan and a margin round it
  const ground = districtPlan && plan
    ? { x: Math.min(0, plan.x - 1), y: Math.min(0, plan.y - 1), w: Math.max(districtPlan.width, plan.x + plan.width + 1), h: Math.max(districtPlan.height, plan.y + plan.height + 1) }
    : plan ? { x: plan.x - MARGIN, y: plan.y - MARGIN, w: plan.width + MARGIN * 2, h: plan.height + MARGIN * 2 } : { x: -8, y: -8, w: 16, h: 16 };
  const cx = ground.x + ground.w / 2;
  const cz = ground.y + ground.h / 2;
  // What the site lays out on its open ground (a palace's wall and gardens, a market's stalls): the pieces
  // are drawn from the asset library and the squares they fill cannot be walked over
  const tier = useQuality((q) => q.tier);
  const fixtures = useMemo(() => fixturesOf(districtPlan, biome, tier), [districtPlan, biome, tier]);
  const seams = useMemo(() => (districtPlan?.seams ? seamMarks(world, districtPlan) : []), [districtPlan, roomKey]);
  // The rise and fall of the open ground under an open sky (2026-11-11, shared/logic districtGround): every building's box, room, garden, stall and curtain
  // wall stands on a level pad and the ways between them are graded to it, all at the street's level (y 0, where every room and door is drawn); the ground
  // between them and out to the rim of the map is the biome's land, a few metres up and down. None on the sea or under it, aboard a ship, on a station or a
  // paved city. `groundY` is its height (squares) at a point of the street's frame (the district's grid: a square's middle is x + 0.5), 0 where there is none.
  // (2026-11-12, the user: the buildings, their ways in and windows to follow the land, not flatten it: in a planned district each building stands at its own level,
  // shared/logic planDistrict "The lie of the land", and the ground is the one the plan was made on, districtGroundOf)
  const reliefGround = useMemo(() => {
    if (!planned || !look || building.type === "starship" || waterOf(world, building.id) || !groundTexture(biome, building.type, GROUND[biome] ?? "#1c222b")) return null;
    if (district && districtPlan) return districtGroundOf(world, district);
    const g = districtPlan?.grounds;
    const pads = [
      ...(districtPlan ? buildings.map((b) => districtPlan.boxes[b.id]).filter(Boolean) : []),
      ...rooms.filter((a) => a.layout && !a.layout.aloft && (a.layout.level ?? 0) <= 0).map((a) => a.layout!),
      ...(g?.gardens ?? []), ...(g?.stalls ?? []).map((st) => ({ x: st.x, y: st.y, width: st.w, height: st.h })), ...(g?.wall ? [g.wall] : []),
    ].map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
    return districtGround({ seed: hue(district?.id ?? building.id), biome, cx, cz, size: Math.max(240, ground.w + 80, ground.h + 80), pads, ways: (districtPlan?.ways ?? []).map((w) => ({ x: w.x, y: w.y, width: w.width, height: w.height })) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district?.id ?? building.id, planned, roomKey, biome, !!look, districtPlan]);
  const groundY = (x: number, z: number) => (reliefGround ? reliefGround.at(x, z) : 0);
  // (on a square: at its middle)
  const groundSq = (x: number, y: number) => groundY(x + 0.5, y + 0.5);
  // The level a building of the district stands at (shared/logic planDistrict "The lie of the land"): that of the box a point is in, else of the nearest (a catwalk between two)
  const padAt = (x: number, y: number) => {
    const levels = districtPlan?.levels;
    if (!levels) return 0;
    let [best, far] = [0, Infinity];
    for (const b of buildings) {
      const r = districtPlan!.boxes[b.id];
      if (!r) continue;
      const d = Math.max(r.x - x, x - (r.x + r.width), r.y - y, y - (r.y + r.height), 0);
      if (d < far) [far, best] = [d, levels[b.id] ?? 0];
    }
    return best;
  };
  // How far the land falls away below a room at its walls (where a building stands on the rolling land, the downhill side): the plinth it stands on
  const plinthOf = (l: RoomLayout) => {
    if (!reliefGround || l.aloft || (l.level ?? 0) < 0) return 0;
    const base = l.base ?? 0;
    let low = Infinity;
    for (let i = 0; i <= l.width; i++) low = Math.min(low, groundY(l.x + i, l.y), groundY(l.x + i, l.y + l.height));
    for (let j = 0; j <= l.height; j++) low = Math.min(low, groundY(l.x, l.y + j), groundY(l.x + l.width, l.y + j));
    return low < base - 0.02 ? base - low + 0.06 : 0;
  };
  // How high a level of a district fight is at a point: the street on the ground, an upper floor at its building's level (DuelPieces `high`)
  const duelHigh = (z: number | undefined, x: number, y: number) => (z ? z * LEVEL_H + padAt(x, y) : groundY(x, y));
  // (a cellar under the street leaves the street above it free to walk on, and so does a roof or
  // a catwalk, which stand over what is below)
  // (a covered walkway is no room here either: the wall it meets has its doorway framed and cut through, as for an open one)
  // (the rooms that stand on the street are sorted out once a render, not at every square asked about: a route asks thousands, 2026-11-28)
  const roomRects = useMemo(() => rooms.filter((a) => a.layout && floorsOf(a.layout)[1] >= 0 && formOf(a) !== "gallery" && !openAir(a) && !a.layout.tube).map((a) => a.layout!), [rooms]);
  const inRoom = (x: number, y: number) => roomRects.some((l) => x >= l.x && x < l.x + l.width && y >= l.y && y < l.y + l.height);

  // What is to be seen in the opened room: hidden doors, caches and secret ways only once found
  // (the pieces moved or broken here; a room is set right once the party is somewhere else: house rule)
  const pieces = useShoot((s) => s.pieces);
  useEffect(() => {
    if (pieces.area && pieces.area !== opened?.id) useShoot.setState({ pieces: { area: "", at: {} } });
  }, [opened?.id]);
  const seen = (room: Area) =>
    room.layout!.assets.filter((a) => {
      if (a.kind === "door") return !world.paths.find((p) => p.id === a.ref)?.hidden;
      if (a.kind === "secret") return !!room.secretEntry?.found;
      if (a.kind === "loot") return room.loot.some((c) => c.id === a.ref && !c.hidden);
      if (a.kind === "npc") return room.occupants.some((o) => o.id === a.ref);
      return true;
    }).map((a) => (a.kind === "ship" && !bayBerth(room, a, based[room.id], minuteNow()).ship ? { ...a, blocks: false, cover: false } : a))
      // (2026-11-16) the loose pieces a power moved or a blow broke in a real-time fight here (interiors/shoot.ts pieces)
      .map((a) => (pieces.area === room.id ? pieceNow(a, pieces.at) : a)).filter((a) => !(a as { gone?: boolean }).gone);
  const shown = opened ? seen(opened) : [];

  // The rest of the city round this district (shared/logic cityLayout, 2026-12-31): the other districts stand where they lie, plain shells of their
  // buildings (siteAssets CityBeyond), and a signpost to one of them points the way it lies. Under an open sky only, not on the water.
  const city = useMemo(() => (district && districtPlan && look && !waterOf(world, building.id) ? cityLayout(world, district.settlementId) : {}), [world.districtPlans, district?.id, !!look]);
  const cityHere = district ? city[district.id] : undefined;
  const cityParts = useMemo<CityPart[]>(
    () => {
      if (!cityHere) return [];
      // (on rolling land only those on this district's own ground: beyond it the hills rise, and would bury them; one land for the whole city is the next stage)
      const near = (id: string, x: number, y: number) => {
        const p = world.districtPlans?.[id];
        return !reliefGround || !p || Math.max(Math.abs(x + p.width / 2 - reliefGround.cx), Math.abs(y + p.height / 2 - reliefGround.cz)) <= reliefGround.size / 2 - 12;
      };
      return Object.entries(city)
        .filter(([id]) => id !== district!.id)
        .map(([id, at]) => ({ id, at: [at.x - cityHere.x, at.y - cityHere.y] as [number, number], shells: cityShells(world, id), wall }))
        .filter((p) => near(p.id, p.at[0], p.at[1]));
    },
    [city, cityHere, wall, reliefGround],
  );
  const cityGround = useMemo(() => (reliefGround ? (x: number, z: number) => reliefGround.at(x, z) : undefined), [reliefGround]);
  // (the way to another district of the city, from the middle of this one to the middle of that: null where it is not one)
  const towardDistrict = (areaId: string) => {
    const d = districtAt(world, areaId);
    const at = d && city[d.id], p = d && world.districtPlans?.[d.id];
    if (!d || !at || !p || !cityHere || !districtPlan || d.id === district?.id) return null;
    return { x: at.x + p.width / 2 - (cityHere.x + districtPlan.width / 2), y: at.y + p.height / 2 - (cityHere.y + districtPlan.height / 2), id: d.id };
  };

  // Outside: where the streets lead (a signpost for each way out of the district), a few things
  // standing about, and whoever and whatever is in front of each building
  const street = useMemo(() => {
    const none = { signs: [] as { exit: Exit; x: number; y: number }[], decor: [] as { kind: string; x: number; y: number; rot: number }[], folk: [] as { occupant: Occupant; x: number; y: number }[], caches: [] as { cache: Area["loot"][number]; x: number; y: number }[], sentries: [] as { buildingId: string; key: string; occupant: Occupant; at: { x: number; y: number } }[], rigs: [] as { v: Vehicle; mine: boolean; outward: { x: number; y: number }; x: number; y: number }[], doors: {} as Record<string, { door: { x: number; y: number }; outward: { x: number; y: number } }>, ambient: [] as Placed[], ambientBlocked: new Set<string>(), clear: new Set<string>() };
    if (!plan) return none;
    const r = createRandom(Number(buildings[0].id.replace(/\D/g, "") || 1) * 613 + 7);
    const taken = new Set<string>();
    const free = (x: number, y: number) => x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h && !inRoom(x, y) && !taken.has(`${x},${y}`) && !fixtures.blocked.has(`${x},${y}`);
    // Somewhere free near where a thing should stand; signposts keep clear of each other, so
    // that a finger can tell them apart
    const kept: { x: number; y: number }[] = [];
    const claim = (want: { x: number; y: number }, clear = 0) => {
      const spot = nearestOpen((x, y) => free(x, y) && !kept.some((k) => Math.max(Math.abs(k.x - x), Math.abs(k.y - y)) < clear), { x: Math.round(want.x), y: Math.round(want.y) });
      taken.add(`${spot.x},${spot.y}`);
      if (clear) kept.push(spot);
      return spot;
    };
    // In front of each building's main way in
    const fronts = buildings.map((b) => {
      const own = rooms.filter((a) => a.parentId === b.id);
      const root = own.find((a) => a.gateway && !formOf(a)) ?? own.find((a) => a.gateway) ?? own[0];
      const wayOut = root?.layout?.assets.find((a) => a.kind === "exit");
      const door = root?.layout && wayOut ? beyond(root.layout, wayOut) : { x: ground.x + 2, y: Math.round(cz) };
      taken.add(`${door.x},${door.y}`);
      const outward = { x: wayOut?.side === "w" ? -1 : wayOut?.side === "e" ? 1 : 0, y: wayOut?.side === "n" ? -1 : wayOut?.side === "s" ? 1 : 0 };
      return { b, root, wayOut, door, outward };
    });
    const doors = Object.fromEntries(fronts.map((f) => [f.b.id, { door: f.door, outward: f.outward }]));
    for (const room of rooms) for (const a of room.layout?.assets ?? []) if (a.side) { const b = beyond(room.layout!, a); taken.add(`${b.x},${b.y}`); }
    // A street leads off towards the place it goes to; the way out of the settlement is the far side
    const signs: { exit: Exit; x: number; y: number }[] = [];
    const lead = new Set<string>();
    for (const b of buildings) {
      for (const exit of exitsOf(world, b.id)) {
        if (exit.via === "enter" || exit.hidden || buildingIds.has(exit.to) || lead.has(`${exit.via}-${exit.to}`)) continue;
        lead.add(`${exit.via}-${exit.to}`);
        const to = world.areas[exit.to];
        const toward = towardDistrict(to.id);
        let dx = toward ? toward.x : to.position.x - b.position.x;
        let dz = toward ? toward.y : to.position.z - b.position.z;
        if (exit.via === "leave" || (!dx && !dz)) [dx, dz] = [-1, signs.length % 2 ? 0.6 : -0.6];
        const k = Math.min((ground.w / 2 - 1.5) / Math.max(0.001, Math.abs(dx)), (ground.h / 2 - 1.5) / Math.max(0.001, Math.abs(dz)));
        signs.push({ exit, ...claim({ x: cx - 0.5 + dx * k, y: cz - 0.5 + dz * k }, 4) });
      }
    }
    const folk = fronts.flatMap(({ b, door }) => b.occupants.filter((o) => !o.stall).flatMap((o, i) => Array.from({ length: Math.min(o.count, 3) }, (_, j) => ({ occupant: o, ...claim({ x: door.x - 2 - j, y: door.y + (i % 2 ? 2 + i : -2 - i) }) }))));
    const caches = fronts.flatMap(({ b, door }) => b.loot.filter((c) => !c.hidden).map((cache, i) => ({ cache, ...claim({ x: door.x + 1, y: door.y + 3 + i }) })));
    const kinds = STREET_DECOR[biome] ?? STREET_DECOR.temperate;
    // Street lamps (2026-11-03, the user: not scattered at random): along each avenue and alley at an even spacing, alternating sides
    // with the arm leaning over the way, and one beside every door with its arm over the step. Other decor stands about as before.
    const lamps: { kind: string; x: number; y: number; rot: number }[] = [];
    const lampAt = (x: number, y: number, toX: number, toY: number) => {
      if (!free(x, y)) return;
      taken.add(`${x},${y}`);
      lamps.push({ kind: "lamp", x, y, rot: Math.atan2(-toY, toX) });
    };
    if (kinds.includes("lamp")) {
      for (const w of districtPlan?.ways ?? []) {
        if (w.kind === "avenue") for (let i = 3, n = 0; i < w.width; i += 7, n++) lampAt(w.x + i, n % 2 ? w.y + w.height - 1 : w.y, 0, n % 2 ? -1 : 1);
        else for (let i = 2, n = 0; i < w.height; i += 7, n++) lampAt(n % 2 ? w.x + w.width - 1 : w.x, w.y + i, n % 2 ? -1 : 1, 0);
      }
      fronts.forEach(({ door, outward }, n) => {
        const side = n % 2 ? -1 : 1;
        lampAt(door.x + Math.abs(outward.y) * 2 * side, door.y + Math.abs(outward.x) * 2 * side, outward.x, outward.y);
      });
    }
    const count = Math.min(46, Math.max(9, Math.round((ground.w * ground.h) / 260)));
    const others = kinds.filter((kind) => kind !== "lamp");
    const scattered = others.length ? Array.from({ length: count }, () => ({ kind: r.pick(others), x: ground.x + r.int(0, ground.w - 1), y: ground.y + r.int(0, ground.h - 1), rot: 0 }))
      .filter((d) => free(d.x, d.y) && ![-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => inRoom(d.x + dx, d.y + dy) || taken.has(`${d.x + dx},${d.y + dy}`)))) : [];
    const decor = [...lamps, ...scattered];
    // The sentries of a way in stand out in front of it: one by the door, the others close by
    // until they set off on their round
    const sentries = fronts.flatMap(({ b, root, wayOut, door }) =>
      (root?.layout?.assets ?? [])
        .map((a) => ({ a, occupant: root!.occupants.find((o) => o.id === a.ref && o.role === "guard") }))
        .filter((s): s is { a: RoomAsset; occupant: Occupant } => s.a.kind === "npc" && !!s.occupant)
        .map(({ a, occupant }, i) => ({ buildingId: b.id, key: `${a.id}-out`, occupant, at: claim({ x: door.x + (i % 2 ? -1 : 1) * (wayOut?.side === "n" || wayOut?.side === "s" ? 1 : 0), y: door.y + (i % 2 ? -1 : 1) * (wayOut?.side === "e" || wayOut?.side === "w" ? 1 : 0) }) })),
    );
    // Speeders: the party's own, parked in this settlement (before the first building), and any
    // kept at a building, a few squares out from its door and to either side
    const settlementId = trail.find((a) => a.kind === "settlement")?.id;
    const mine = (((world as World & { parked?: PartyVehicle[] }).parked ?? []) as PartyVehicle[]).filter((v) => v.areaId === settlementId && !(isWaterCraft(v) && waterOf(world, building.id)));
    const rigs = fronts.flatMap(({ b, door, outward }, n) =>
      [...(n === 0 ? mine.map((v) => ({ v: v as Vehicle, mine: true })) : []), ...(b.vehicles ?? []).map((v) => ({ v, mine: false }))].map((rig, i) => {
        const side = (i % 2 ? 1 : -1) * (1 + Math.floor(i / 2));
        return { ...rig, outward, ...claim({ x: door.x + outward.x * 4 + Math.abs(outward.y) * side * 2, y: door.y + outward.y * 4 + Math.abs(outward.x) * side * 2 }) };
      }),
    );
    // The trees and boulders of the biome (the speeder races' own), on the open ground that is left: clear of
    // every room, of the squares before each way in, the signposts and what stands about them, of the streets
    // between the buildings and of a palace's grounds, so that no one is shut in or walled off from a door.
    // (They block, so they do not depend on the picture quality; the cover and the belt beyond do, below.)
    const clear = new Set<string>();
    const mark = (x: number, y: number, n: number) => { for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) clear.add(`${x + dx},${y + dy}`); };
    const markRect = (r: { x: number; y: number; width: number; height: number }, n = 0) => { for (let y = r.y - n; y < r.y + r.height + n; y++) for (let x = r.x - n; x < r.x + r.width + n; x++) clear.add(`${x},${y}`); };
    for (const key of taken) { const [tx, ty] = key.split(",").map(Number); mark(tx, ty, 2); }
    for (const d of decor) mark(d.x, d.y, 1);
    // (a stairwell, open to the sky, keeps the trees' crowns off it as well as their trunks: 2026-11-06, the user: "the tree with the foliage drawn INSIDE")
    for (const a of rooms) if (a.layout) markRect(a.layout, a.tags.some((t) => t.startsWith("block:")) ? 5 : 1);
    for (const w of districtPlan?.ways ?? []) markRect(w);
    const grounds = districtPlan?.grounds;
    if (grounds?.wall) markRect(grounds.wall, 1);
    for (const g of grounds?.gardens ?? []) markRect(g, 1);
    for (const st of grounds?.stalls ?? []) markRect({ x: st.x, y: st.y, width: st.w, height: st.h }, 1);
    const inGround = (x: number, y: number) => x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h;
    // (none on or under the sea: the decking is bare, and the open water and the sea floor have their own life, `Sea` and `UnderSea`)
    const ambient = waterOf(world, building.id) ? [] : ambientBlockers({ x: ground.x, y: ground.y, width: ground.w, height: ground.h }, buildings[0].id, biome, (x, y) => inGround(x, y) && !inRoom(x, y) && !clear.has(`${x},${y}`) && !fixtures.blocked.has(`${x},${y}`));
    const ambientBlocked = new Set<string>();
    for (const it of ambient) if (it.fills) for (let j = 0; j < it.fills[3]; j++) for (let i = 0; i < it.fills[2]; i++) ambientBlocked.add(`${it.fills[0] + i},${it.fills[1] + j}`);
    return { signs, decor, folk, caches, sentries, rigs, doors, ambient, ambientBlocked, clear };
  }, [world, district?.id ?? building.id]);
  // What grows low between them, and the belt of trees beyond the ground that can be walked on: only to be seen,
  // and fewer on a slow screen
  const cover = useMemo(
    () => (planned && !waterOf(world, building.id) ? ambientCover({ x: ground.x, y: ground.y, width: ground.w, height: ground.h }, buildings[0].id, biome, tier, (x, y) => x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h && !inRoom(x, y) && !street.clear.has(`${x},${y}`) && !street.ambientBlocked.has(`${x},${y}`) && !fixtures.blocked.has(`${x},${y}`)) : []),
    [street, tier, biome],
  );
  const backdrop = useMemo(() => {
    if (!planned || waterOf(world, building.id)) return [];
    // (no tree or rock of the belt stands in another district of the city: its shells stand there)
    const others = cityParts.map((p) => { const d = world.districtPlans?.[p.id]; return { x: p.at[0] - 2, y: p.at[1] - 2, w: (d?.width ?? 0) + 4, h: (d?.height ?? 0) + 4 }; });
    return ambientBackdrop({ x: ground.x, y: ground.y, width: ground.w, height: ground.h }, 40, buildings[0].id, biome, tier).filter((it) => !others.some((r) => it.x >= r.x && it.y >= r.y && it.x < r.x + r.w && it.y < r.y + r.h));
  }, [street, tier, biome, cityParts]);
  // (the trees, rocks and cover stood on the rolling ground: the height under each piece's middle)
  const stood = useMemo(() => {
    const on = (list: Placed[]) => (reliefGround ? list.map((it) => ({ ...it, h: (it.h ?? 0) + reliefGround.at(it.x, it.y) })) : list);
    return { ambient: on(street.ambient), cover: on(cover), backdrop: on(backdrop), fixtures: on(fixtures.placed) };
  }, [street, cover, backdrop, reliefGround, fixtures]);
  // The way in of the building the party is in front of, and which way it faces
  const myFront = street.doors[me.id] ?? Object.values(street.doors)[0] ?? { door: { x: ground.x + 2, y: Math.round(cz) }, outward: { x: -1, y: 0 } };

  // A blockade (shared logic "Criminal reputation") holds the ways out of the settlement while a
  // search is on: the squares two away from each signpost, all the way round it, are barricaded, so
  // that the sign cannot be walked up to. The barricade stands only where the ground is open.
  const minutes = useMinutes(world);
  // The shops that are shut for the night (shared logic afterHoursLock): their ways in are drawn locked
  const shut = useMemo(() => new Set(buildings.filter((b) => afterHoursLock(world, b.id, minutes) !== undefined).map((b) => b.id)), [world, buildings, Math.floor(minutes / 5)]);
  // The windows that are lit: at night, in a room whose lights are on, of a building that is not locked for the night (a locked shop is dark)
  const night = useLamps((s) => s.lit);
  const lightsOff = useRoomLights((s) => s.off);
  const lit = (room: Area) => night && !shut.has(room.parentId ?? "") && !lightsOff[`${world.seed}:${room.id}`];
  const glowrod = useCarriedLight((s) => s.on);
  // The signs (2026-11-16, batch F; shared/logic/signs.ts says what each shows, siteAssets.tsx SignBoards paints and draws them): over each
  // building's main way in, as the style of the place has it (a board flat on the wall, or a blade standing out beside the door) (the board that
  // stood over the middle of each roof, painted both sides, is gone: 2026-12-03, the user: "these should be attached above the main entry doors of
  // the buildings they are attached to, some are floating high above buildings, this is WRONG!"); the street's signposts painted with
  // where they lead; and inside the building the party is in, a sign on a wall of each room that has one (a hangar's bay number, a ward's
  // light box, a bar's neon). They replace the names that floated over the buildings and the signposts.
  const signs = useMemo<MountedSign[]>(() => {
    if (!planned) return [];
    const out: MountedSign[] = [];
    const faction = (b: Area) => b.faction ?? [...trail].reverse().find((a) => a.faction)?.faction ?? "";
    const turnOf = (dx: number, dy: number) => Math.atan2(dx, dy);
    for (const b of buildings) {
      const own = rooms.filter((a) => a.parentId === b.id && a.layout);
      const front = street.doors[b.id];
      const root = own.find((a) => a.gateway && !formOf(a)) ?? own.find((a) => a.gateway) ?? own[0];
      if (!front || !root?.layout || (!front.outward.x && !front.outward.y)) continue;
      const box = districtPlan?.boxes[b.id] ?? plan!;
      const across = front.outward.x ? box.height : box.width;
      const spec = signOf({ name: b.name, type: b.type, faction: faction(b), biome, wealth: wealthOf(b.type), seed: world.seed, span: across });
      if (!spec) continue;
      const { x: ox, y: oy } = front.outward;
      // (the door is in the wall between the square beyond it and the one inside: its middle on that line)
      const wx = front.door.x + 0.5 - ox * 0.5, wz = front.door.y + 0.5 - oy * 0.5;
      // (the floor of the room the street door opens into, the lowest that holds its square: not the gateway's, which may stand a storey up)
      const holds = own.filter((a) => { const m = a.layout!; return front.door.x >= m.x && front.door.x < m.x + m.width && front.door.y >= m.y && front.door.y < m.y + m.height; });
      const sill = holds.length ? Math.min(...holds.map((a) => levelY(a.layout!))) : levelY(root.layout);
      if (spec.shape === "blade") {
        // (standing out from the wall a square to the side of the door, its arm back to the wall)
        const arm = 0.3, reach = 0.12 + arm + spec.w / 2;
        out.push({ spec, at: [wx + ox * reach - oy * 1.2, sill + 2.3 + spec.h / 2, wz + oy * reach + ox * 1.2], turn: Math.atan2(-oy, ox), both: true, arm, owner: b.id });
      } else out.push({ spec, at: [wx + ox * 0.16, sill + 2.45 + spec.h / 2, wz + oy * 0.16], turn: turnOf(ox, oy), owner: b.id });
    }
    for (const { exit, x, y } of street.signs) {
      const to = world.areas[exit.to];
      if (!to) continue;
      const spec = signpostOf(`${exit.via === "leave" ? "Out to " : ""}${to.name}`, exit.via === "leave", biome, world.seed);
      const dx = x + 0.5 - cx, dz = y + 0.5 - cz;
      // (on top of the post, which is 1.6 high)
      out.push({ spec, at: [x + 0.5, groundSq(x, y) + 1.62 + spec.h / 2, y + 0.5], turn: Math.atan2(-dz, dx), both: true });
    }
    // Inside: the rooms of this building, on the first wall with no way through near its middle
    const shownInside = new Set<string>();
    for (const room of rooms.filter((a) => a.parentId === building.id && a.layout && !a.layout.mask)) {
      const l = room.layout!;
      const spec = signOf({ name: building.name, type: building.type, room: room.name, faction: faction(building), biome, wealth: wealthOf(building.type, room.name), seed: world.seed, span: Math.min(l.width, l.height) });
      // (one of each: a cantina's bar has its neon, its dance floor and gaming room no second copy of the same name)
      if (!spec || shownInside.has(`${spec.style}|${spec.text}`)) continue;
      shownInside.add(`${spec.style}|${spec.text}`);
      const floor = levelY(l);
      const high = Math.min(floor + 2.3 + spec.h / 2, floor + (l.tall ? LEVEL_H * 2 : LEVEL_H) - spec.h / 2 - 0.2);
      for (const side of ["n", "s", "w", "e"] as const) {
        const len = side === "n" || side === "s" ? l.width : l.height;
        if (len < spec.w + 0.6) continue;
        if (l.assets.some((a) => a.side === side && Math.abs((side === "n" || side === "s" ? a.x : a.y) + 0.5 - len / 2) < spec.w / 2 + 0.6)) continue;
        const at: V3 = side === "n" ? [l.x + l.width / 2, high, l.y + 0.14] : side === "s" ? [l.x + l.width / 2, high, l.y + l.height - 0.14] : side === "w" ? [l.x + 0.14, high, l.y + l.height / 2] : [l.x + l.width - 0.14, high, l.y + l.height / 2];
        out.push({ spec, at, turn: side === "n" ? 0 : side === "s" ? Math.PI : side === "w" ? Math.PI / 2 : -Math.PI / 2 });
        break;
      }
    }
    return out;
  }, [planned, world, buildings, street, districtPlan, biome, building.id]);
  // (for scripts, e2e/lights.mjs: where each sign hangs in the scene, and which way it faces)
  useEffect(() => {
    const w = window as unknown as { __signs?: unknown };
    w.__signs = signs.map((s) => ({ text: s.spec.text, style: s.spec.style, shape: s.spec.shape, at: [s.at[0] - cx, s.at[1], s.at[2] - cz], face: [Math.sin(s.turn), 0, Math.cos(s.turn)], both: !!s.both, w: s.spec.w, h: s.spec.h }));
    return () => { delete w.__signs; };
  }, [signs, cx, cz]);
  const settlementId = trail.find((a) => a.kind === "settlement")?.id;
  const blockade =!!settlementId && blockadeAt(world, settlementId, minutes);
  const barricades = useMemo(() => {
    if (!blockade) return [] as { sign: { x: number; y: number }; squares: { x: number; y: number }[]; guards: { x: number; y: number }[] }[];
    return street.signs.map(({ x, y }) => {
      const squares: { x: number; y: number }[] = [];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
        const [qx, qy] = [x + dx, y + dy];
        if (qx >= ground.x && qy >= ground.y && qx < ground.x + ground.w && qy < ground.y + ground.h && !inRoom(qx, qy)) squares.push({ x: qx, y: qy });
      }
      // Two officers stand on the side the street comes from
      const toward = (a: { x: number; y: number }) => Math.hypot(a.x - cx, a.y - cz);
      const guards = [...squares].sort((p, q) => toward(p) - toward(q)).slice(0, 2);
      return { sign: { x, y }, squares, guards };
    });
  }, [blockade, street]);
  // The encounter in the street (see "The people in a district"): who is about, and the alley a gang holds. A gang
  // bars every open square round its alley, so that the party cannot leave it until they are dealt with (this is
  // the blockade's own way of closing a road: squares that cannot be walked on).
  const enc = world.encounter && district && world.encounter.districtId === district.id && outside && !duel ? world.encounter : null;
  const gangRing = useMemo(() => {
    const a = enc?.kind === "robbery" ? enc.alley : undefined;
    const out: Sq[] = [];
    if (!a) return out;
    for (let y = a.y - 1; y <= a.y + a.height; y++) for (let x = a.x - 1; x <= a.x + a.width; x++) {
      if (x >= a.x && x < a.x + a.width && y >= a.y && y < a.y + a.height) continue;
      if (x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h && !inRoom(x, y)) out.push({ x, y });
    }
    return out;
  }, [enc?.id, enc?.kind, enc?.alley?.x, enc?.alley?.y]);
  const barred = useMemo(() => new Set([...barricades.flatMap((b) => b.squares), ...gangRing].map((q) => `${q.x},${q.y}`)), [barricades, gangRing]);

  // The party's base pieces here (shared/logic bases.ts): those set down out in front of the district's buildings, and those in the room
  // the party is in; they stand in the way, as furniture does
  const piecesHere = piecesIn(world, new Set([...buildingIds, ...rooms.map((r) => r.id)])).filter(({ piece }) => (inside ? piece.areaId === inside.id : buildingIds.has(piece.areaId)));
  const pieceSquares = new Set(piecesHere.flatMap(({ piece }) => squaresOf(piece).map((q) => `${q.x},${q.y}`)));
  const pieceFloor = (p: { x: number; y: number; w: number; h: number }) => (inside?.layout ? floorAt(inside.layout, p.x - inside.layout.x + p.w / 2, p.y - inside.layout.y + p.h / 2) : groundY(p.x + p.w / 2, p.y + p.h / 2));
  // Where the party can stand: the free floor of the room they are in, or the open ground outside.
  // People step aside, so only furniture (and what the party has set down) stands in the way.
  // (a parked speeder is some two squares long and a square wide: all of it is solid, not the one square it is set on)
  const rigSquares = useMemo(() => new Set(street.rigs.flatMap((r) => [-1, 0, 1].map((k) => `${r.x + Math.round(r.outward.x) * k},${r.y + Math.round(r.outward.y) * k}`))), [street]);
  // A place on the sea or under it (shared/logic "Water worlds", 2026-10-30): the decking of its gantries and catwalks; off it, and
  // off it the party swims (lower in the water, flat, at half its pace). Under the sea the whole of the place's ground is one bubble of air round
  // its buildings (2026-11-02, the user: "Underwater settlements/districts should NOT cause players to drown when WITHIN the bubble of
  // buildings"): the party walks its streets, and swims only where the water is: out past the ground, at the helm of a craft
  const water: WaterLife | null = waterOf(world, building.id);
  const deck = useMemo(() => (water === "sea" && districtPlan ? deckSquares(districtPlan, street.signs.map((g) => ({ x: g.x, y: g.y }))) : null), [water, districtPlan, street.signs.length]);
  const swimsAt = (x: number, y: number) => !!deck && !deck.has(`${x},${y}`);
  // The party's water craft whose helm the party is at, if any (see `boats` below)
  const afloatRef = useRef<{ v: PartyVehicle; x: number; y: number; face: number } | null>(null);
  // (the squares the street's things stand on, as a set: the check made a new list of them all at every square asked about, and the
  // routes of the people about the street, made again as the world changes, took a fifth of a second while the party walked, 2026-11-28)
  const thingSquares = useMemo(() => new Set([...street.signs, ...street.decor, ...street.folk, ...street.caches, ...street.rigs].map((t) => `${t.x},${t.y}`)), [street]);
  const outdoors = (x: number, y: number) => {
    if (x < ground.x || y < ground.y || x >= ground.x + ground.w || y >= ground.y + ground.h) return false;
    const k = `${x},${y}`;
    return !inRoom(x, y) && !barred.has(k) && !fixtures.blocked.has(k) && !street.ambientBlocked.has(k) && !pieceSquares.has(k) && !rigSquares.has(k) && !thingSquares.has(k);
  };
  // Where the people of an encounter are (their squares), where one comes in from (a way out of the district, or
  // the edge of the ground), and the squares a gang stands on round the party in its alley
  const folkAt = useRef<Record<string, Sq>>({});
  // (what a hangar's berths and roof doors do at any minute, and where the party and the people of an encounter stand, read by the play-through test)
  useEffect(() => {
    (window as unknown as { __street?: unknown }).__street = Object.assign(() => ({ party: { ...feet.current }, folk: { ...folkAt.current } }), {
      // The hours of a day in which a gang waits in the alley, in a lawless district
      ambushHours: (alley: Rect, day: number) => (district ? Array.from({ length: 24 }, (_, h) => h).filter((h) => ambushIn(world, district, alley, day, h)) : []),
      // On the water: the ground, the craft whose helm the party is at, and whether a square is open to the party, water, and open ground
      water: () => ({ ground, afloat: afloatRef.current?.v.id ?? null, aboard: aboard.map((c) => c.name), open: (x: number, y: number) => open(x, y), swims: (x: number, y: number) => swimsAt(x, y), outdoors: (x: number, y: number) => outdoors(x, y) }),
      // What a tap on the map would do (a script picks out a craft, a person, ...)
      act: (action: MapAction) => onAct?.(action),
    });
    (window as unknown as { __bay?: unknown }).__bay = (roomId: string, minutes: number) => {
      const room = world.areas[roomId];
      if (!room?.layout) return null;
      return {
        door: bayDoor(room, based[roomId], minutes),
        berths: room.layout.assets.filter((a) => a.kind === "ship").map((a) => { const b = bayBerth(room, a, based[roomId], minutes); return { id: a.id, ship: b.ship?.name, visitor: b.visitor, lift: b.lift }; }),
      };
    };
  });
  const encounterSpawn = (): Sq => {
    const sign = enc ? street.signs[hue(enc.id) % Math.max(1, street.signs.length)] : undefined;
    return nearestOpen(outdoors, sign ? { x: sign.x, y: sign.y } : { x: ground.x + 1, y: Math.round(cz) });
  };
  const gangCache = useRef({ key: "", spots: [] as Sq[] });
  const gangSpotsNow = (alley: Rect, n: number): Sq[] => {
    const p = squareOf(feet.current);
    const key = `${alley.x},${alley.y},${n},${p.x},${p.y}`;
    if (gangCache.current.key !== key) gangCache.current = { key, spots: gangSpots(alley, p, n) };
    return gangCache.current.spots;
  };
  const open = (x: number, y: number) => {
    if (inside) {
      const l = inside.layout!;
      const [lx, ly] = [x - l.x, y - l.y];
      return lx >= 0 && ly >= 0 && lx < l.width && ly < l.height && standsAt(l, lx, ly) && !shown.some((a) => !a.side && a.blocks && a.x <= lx && lx < a.x + a.w && a.y <= ly && ly < a.y + a.h) && !pieceSquares.has(`${x},${y}`);
    }
    // (at the helm of a water craft, only the water, and out past the ground)
    if (afloatRef.current) return wetAt(x, y);
    return outdoors(x, y);
  };
  // The water a craft goes on: open water of the ground, and the sea round it out to BOAT_REACH
  const wetAt = (x: number, y: number) => {
    const inGround = x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h;
    if (inGround) return outdoors(x, y) && swimsAt(x, y);
    return x >= ground.x - BOAT_REACH && y >= ground.y - BOAT_REACH && x < ground.x + ground.w + BOAT_REACH && y < ground.y + ground.h + BOAT_REACH;
  };
  // The companions and beasts that follow (a beast ridden is under the character), and the beast ridden
  const scene = world as World & { party?: Companion[]; beasts?: Companion[]; riding?: string; carts?: Cart[]; parked?: PartyVehicle[]; afloat?: string };
  // The party's carts (shared/logic `Cart`): with whoever pushes or pulls them, or parked
  const carts = scene.carts ?? [];
  const cartsOf = (handler: string) => carts.filter((c) => !c.parked && (c.handler ?? "me") === handler);
  // (thrown from it in a shooter fight: on foot from then on, the beast where it fell if it is down; the game's own record follows when the fight ends)
  const lost = useCombat((s) => (s.realtime ? s.combatants.find((c) => c.isPlayer)?.thrownFrom : undefined));
  const ridden = (scene.beasts ?? []).find((b) => b.id === scene.riding && b.id !== lost?.id && b.hp > 0);
  const fallen = lost && lost.hp <= 0 ? (scene.beasts ?? []).find((b) => b.id === lost.id) : undefined;
  const [fallenAt, setFallenAt] = useState<{ x: number; y: number; h: number; m: { current: Motion } } | null>(null);
  useEffect(() => {
    if (!fallen) return setFallenAt(null);
    const m = motion();
    setDown(m, true, nowSeconds());
    setFallenAt({ ...feet.current, h: heightNow(), m: { current: m } });
  }, [fallen?.id]);
  // Getting on or off a mount is seen (2026-11-06, the user: "animations for characters climbing on/off mounts"; it was at once): the rider steps up from
  // its left side, swings a leg over and sits (interiors/limbs.ts mountPose, mountPlace), or gets down the same way back, over MOUNT_MS; the beast it got off
  // stays under them until they are down. (2026-12-28: the helm of a water craft is taken the same way: over its side and down into the seat, `beast` none)
  const [mounting, setMounting] = useState<{ on: boolean; beast?: Companion; at: number } | null>(null);
  const lastRidden = useRef<Companion | undefined>(ridden);
  useEffect(() => {
    const was = lastRidden.current;
    lastRidden.current = ridden;
    if ((was?.id ?? null) === (ridden?.id ?? null)) return;
    const beast = ridden ?? was;
    if (!beast) return;
    setMounting({ on: !!ridden, beast, at: performance.now() });
    const done = setTimeout(() => setMounting(null), MOUNT_MS + 60);
    return () => clearTimeout(done);
  }, [ridden?.id]);
  const helmed = useRef(scene.afloat);
  useEffect(() => {
    const was = helmed.current;
    helmed.current = scene.afloat;
    if (!scene.afloat || scene.afloat === was || ridden) return;
    setMounting({ on: true, at: performance.now() });
    const done = setTimeout(() => setMounting(null), MOUNT_MS + 60);
    return () => clearTimeout(done);
  }, [scene.afloat]);
  const underRider = ridden ?? (mounting && !mounting.on ? mounting.beast : undefined);
  // (in the saddle the beast turns as a body does, at its own rates, with the rider on it, and steps round before it walks off the way it faces away
  // from: models.tsx turnOf, interiors/limbs.ts turnStep and turnPace)
  const mountTurn = useMemo(() => (ridden ? turnOf("beast", ridden.name, ridden.creature, ridden.size) : undefined), [ridden?.name, ridden?.creature, ridden?.size]);
  const mountTurning = useRef<Turning | null>(null);
  const followers = [...(scene.party ?? []), ...(scene.beasts ?? []).filter((b) => b.id !== ridden?.id && b.id !== mounting?.beast?.id && b.id !== fallen?.id)];
  // Co-op (2026-10-30; the user: a stranger who came to offer a job followed both players, each on their own screen only): a stranger of an
  // encounter belongs to the whole party, and walks behind ONE member of those standing here, the host if they are here, else the first by id.
  // Every screen picks the same one, so it is in the same place on all. (A player's own companions and beasts follow that player; the others see
  // them as `PeerPets`.)
  const coopWho = useCoop((s) => s.me);
  const coopAll = useCoop((s) => s.members);
  const coopSpots = useCoop((s) => s.peers);
  const leader = (() => {
    if (!coopWho) return null;
    const here = coopAll.filter((m) => m.connected && (m.id === coopWho || coopSpots[m.id]?.a === hereId)).sort((a, b) => (b.host ? 1 : 0) - (a.host ? 1 : 0) || (a.id < b.id ? -1 : 1));
    return here.length > 1 && here[0].id !== coopWho ? here[0].id : null;
  })();
  const leaderRef = useRef<string | null>(null);
  leaderRef.current = leader;
  const followFeet = useRef({ x: 0, y: 0 });
  useFrame(() => {
    const id = leaderRef.current;
    const spot = id ? useCoop.getState().peers[id] : undefined;
    followFeet.current = spot ? { x: spot.x, y: spot.y } : feet.current;
  });
  // A base piece being set down (usePlacing): where it would stand by the party, and putting it on a tapped square
  const pieceWanted = usePlacing((s) => s.piece);
  const placing = present && !locked && !duel ? pieceWanted : null;
  const placingFace = usePlacing((s) => s.face);
  const fits = (x: number, y: number) => {
    if (!placing || !placing.places.includes(inside ? "indoors" : "outdoors")) return false;
    const me = squareOf(feet.current);
    return squaresOf({ x, y, w: placing.w, h: placing.h, face: placingFace }).every((q) => open(q.x, q.y) && (q.x !== me.x || q.y !== me.y) && !claimedBy(q, LEADER));
  };
  const ghostSpot = (): Sq | null => {
    if (!placing) return null;
    const me = squareOf(feet.current);
    for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && fits(me.x + dx, me.y + dy)) return { x: me.x + dx, y: me.y + dy };
    return null;
  };
  const placeAt = (x: number, y: number) => {
    if (!placing) return;
    const ghost = ghostSpot();
    // A tap on a square the piece does not fit puts it where the outline shows, if that is close
    const at = fits(x, y) ? { x, y } : ghost && Math.max(Math.abs(ghost.x - x), Math.abs(ghost.y - y)) <= 1 ? ghost : null;
    if (!at) return onAct?.({ type: "note", text: placing.places.includes(inside ? "indoors" : "outdoors") ? `The ${placing.name.toLowerCase()} does not fit there: it needs ${placing.w} by ${placing.h} open squares, clear of everyone.` : `A ${placing.name.toLowerCase()} is set up ${placing.places.join(" or ")} only.` });
    onAct?.({ type: "place", areaId: hereId, x: at.x, y: at.y, face: placingFace, indoors: !!inside });
  };

  // Where they stand on arriving: where they stood, if they came from another part of this
  // building (so through a door they come out just beyond it); else at the way in
  const spot = usePartySpot();
  const entry = useMemo(() => {
    if (!present) return { x: 0, y: 0 };
    const last = usePartySpot.getState();
    const from = last.areaId ? world.areas[last.areaId] : undefined;
    if (from && (buildingIds.has(from.id) || buildingIds.has(from.parentId ?? ""))) {
      // At the way that joins the two rooms: a door's own square, the foot of stairs (or the top, coming up them)
      const l = inside?.layout;
      const at = l ? arrivalSquares(l, from.id, last).map((q) => ({ x: l.x + q.x, y: l.y + q.y })) : [];
      return nearestOpen(open, at.find((q) => open(q.x, q.y)) ?? at[0] ?? last);
    }
    // (come from another district of the city: by the signpost that points back the way they came, as if they had walked across it; shared/logic cityLayout)
    const back = !inside && from && cityHere ? towardDistrict(from.id) : null;
    const sign = back && street.signs.find((s) => towardDistrict(s.exit.to)?.id === back.id);
    if (sign) return nearestOpen(open, sign);
    if (!inside) return nearestOpen(open, myFront.door);
    const l = inside.layout!;
    // (a ship's deck has no door: whoever boards arrives beside the boarding ramp, not in the corner of the deck)
    const way = l.assets.find((a) => a.kind === "exit") ?? l.assets.find(isWay) ?? l.assets.find((a) => a.ref === "station:ramp");
    return nearestOpen(open, way ? { x: l.x + way.x, y: l.y + way.y } : { x: l.x, y: l.y });
  }, [hereId, present]);
  const standing = spot.areaId === hereId ? spot : entry;
  const token = useRef<THREE.Group>(null);
  // (the rider in the saddle, or getting on or off: moved by the frame while mounting)
  const riderG = useRef<THREE.Group>(null);
  const duelRef = useRef(duel ? duelist : undefined);
  duelRef.current = duel ? duelist : undefined;
  const feet = useRef({ x: standing.x, y: standing.y });
  const leadFeet = leader ? followFeet : feet;
  // Going up to a roof or down from it: the figure is carried along a path (interiors/transit.ts) with a line or a flame where the way
  // has one; where it ends is where the party stands on arriving (`spot` is set for the new place when the way begins)
  const transit = useTransit((s) => s.now);
  const rope = useRef<THREE.Group>(null);
  const hook = useRef<THREE.Mesh>(null);
  const flame = useRef<THREE.Mesh>(null);
  const carried = useRef<{ id: number; g: TransitGeom; start: [number, number] } | null>(null);
  // Where the way up or down is made: a ladder where the roof has its ladder, else (a leap, a line, grips, flight, a jump down) the edge of
  // the roof nearest the party that has open ground under it
  const transitGeom = (run: TransitRun): TransitGeom | null => {
    const roof = world.areas[run.area];
    const l = roof?.layout;
    if (!l) return null;
    const near: [number, number] = [feet.current.x + 0.5, feet.current.y + 0.5];
    const ladder = l.assets.find((a) => a.kind === "exit" && a.side);
    const top = floorAt(l, (ladder?.x ?? 0) + 0.5, (ladder?.y ?? 0) + 0.5) + 0.02;
    // (a tree or stilt hut's ladder stands out past its deck's rim, siteAssets CanopyLadder: the climber clings on its far side, and steps off it beyond)
    if (run.kind === "ladder" && ladder && l.aloft && !formOf(roof)) {
      const g = geomOf(l, top, { side: ladder.side as TransitEdge, x: ladder.x, y: ladder.y }, near);
      return { ...g, off: 1.0, pad: [g.wall[0] + g.out[0] * 1.6, g.wall[1] + g.out[1] * 1.6] };
    }
    if (run.kind === "ladder" && ladder) return geomOf(l, top, { side: ladder.side as TransitEdge, x: ladder.x, y: ladder.y }, near);
    let best: { side: TransitEdge; x: number; y: number; far: number } | null = null;
    const consider = (side: TransitEdge, i: number) => {
      const [wx, wz] = side === "n" ? [l.x + i + 0.5, l.y] : side === "s" ? [l.x + i + 0.5, l.y + l.height] : side === "w" ? [l.x, l.y + i + 0.5] : [l.x + l.width, l.y + i + 0.5];
      const [ox, oz] = side === "n" ? [l.x + i, l.y - 1] : side === "s" ? [l.x + i, l.y + l.height] : side === "w" ? [l.x - 1, l.y + i] : [l.x + l.width, l.y + i];
      if (!outdoors(ox, oz)) return;
      const far = Math.hypot(wx - near[0], wz - near[1]);
      if (!best || far < best.far) best = { side, x: side === "n" || side === "s" ? i : 0, y: side === "w" || side === "e" ? i : 0, far };
    };
    for (let i = 0; i < l.width; i++) { consider("n", i); consider("s", i); }
    for (let i = 0; i < l.height; i++) { consider("w", i); consider("e", i); }
    const pick = best as { side: TransitEdge; x: number; y: number } | null;
    if (pick) return geomOf(l, top, pick, near);
    return ladder ? geomOf(l, top, { side: ladder.side as TransitEdge, x: ladder.x, y: ladder.y }, near) : geomOf(l, top, undefined, near);
  };
  // The figure stays where the way ended until the party is moved to the roof or the street (a few frames; never longer than three seconds)
  const held = useRef<{ from: string; pose: ReturnType<typeof transitAt>; until: number } | null>(null);
  const asked = useTransit((s) => s.ask);
  useEffect(() => {
    if (!asked) return;
    if (!present) return void useTransit.getState().end();
    useTransit.getState().claim(asked.id);
    const g = transitGeom({ ...asked, start: 0, ms: 0 });
    if (!g) return void useTransit.getState().end();
    const begin = () => {
      // The party will stand where the way ends: on the roof's square it climbs onto, or the street square at the foot
      const [to, at] = asked.up ? [asked.area, g.roof] : [world.areas[asked.area]?.parentId ?? "", g.pad];
      carried.current = { id: asked.id, g, start: [feet.current.x + 0.5, feet.current.y + 0.5] };
      if (useTransit.getState().begin(asked.id) && to) usePartySpot.getState().stand(to, Math.floor(at[0]), Math.floor(at[1]));
    };
    // Walked to the foot of the way first (the street's squares, or the roof's), not carried across it
    const foot = asked.up ? g.pad : g.roof;
    if (Math.hypot(feet.current.x + 0.5 - foot[0], feet.current.y + 0.5 - foot[1]) < 0.9) return begin();
    walkTo([{ x: Math.floor(foot[0]), y: Math.floor(foot[1]) }], begin);
    if (!walk.current) begin();
  }, [asked?.id]);
  // At a card table (useTable): the party walks to a stool and sits on it; `sit` is how far down it is (0 to 1) and where the stool is, in the
  // building's squares
  const table = useTable((s) => s.at);
  const partySeat = useRef<SeatState>(seatState());
  const sit = useRef<{ k: number; x: number; y: number; face: number } | null>(null);
  const shotSeen = useRef(0);
  // Where the camera looks when the party is out of doors: at the party
  const eye = useRef<V3 | null>(null);
  // (cleared at once on leaving the street, not at the next frame: the camera is set on the new place in the same step, and with the
  // street's point still here it would be aimed at the street, which put it under a balcony or a roof climbed to)
  if (!(outside && planned) && !duel) eye.current = null;
  // (`pace` is a fraction of the full pace; a tap on the map is the full pace, the stick in the eye views sets its own)
  const walk = useRef<Walk | null>(null);
  // The party's water craft here (shared/logic "Over the water", house rules): moored on the water, where it was left (`berth`) or else off the
  // way in of the first building, its bow out from it. One whose helm the party is at (`afloat`) is under the party, who then goes only over the
  // water, at HELM_PACE; going to the decking, or in through a way in, it moors there and the party steps ashore. Under the sea only a
  // submersible is down there (a craft of the surface waits on the surface over the place).
  const settlementHere = trail.find((a) => a.kind === "settlement")?.id;
  const boatList = (scene.parked ?? []).filter((v) => v.areaId === settlementHere && isWaterCraft(v) && (water !== "under" || isSubmersible(v)));
  const boats = useMemo(() => {
    if (!water || !planned) return [];
    const wet = (x: number, y: number) => outdoors(x, y) && swimsAt(x, y);
    const taken = new Set<string>();
    const first = Object.values(street.doors)[0];
    const out: { v: PartyVehicle; x: number; y: number; face: number }[] = [];
    for (const v of boatList) {
      const berth = (v as PartyVehicle & { berth?: { x: number; y: number } }).berth;
      let at = berth && wet(berth.x, berth.y) && !taken.has(`${berth.x},${berth.y}`) ? berth : null;
      if (!at && first) {
        const o = { x: first.door.x + first.outward.x * 3, y: first.door.y + first.outward.y * 3 };
        for (let r = 0; r < 16 && !at; r++) for (let dy = -r; dy <= r && !at; dy++) for (let dx = -r; dx <= r && !at; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === r && wet(o.x + dx, o.y + dy) && !taken.has(`${o.x + dx},${o.y + dy}`)) at = { x: o.x + dx, y: o.y + dy };
        }
      }
      if (!at) continue;
      taken.add(`${at.x},${at.y}`);
      out.push({ v, x: at.x, y: at.y, face: first ? Math.atan2(first.outward.x || 0.0001, first.outward.y || 0.0001) : 0 });
    }
    return out;
  }, [water, planned, street, deck, JSON.stringify(boatList.map((v) => [v.id, (v as { berth?: unknown }).berth, v.status]))]);
  // (stepping ashore is seen at once, before the game has saved it)
  const [ashore, setAshore] = useState<string | null>(null);
  useEffect(() => setAshore(null), [scene.afloat]);
  const afloatBoat = (!inside && boats.find((b) => b.v.id === scene.afloat && b.v.id !== ashore)) || null;
  afloatRef.current = afloatBoat;
  // Who rides in the craft with the party: the followers on their feet who are not beasts and not large, as many as its other seats hold (the
  // rest swim after it)
  const aboard = afloatBoat ? followers.filter((c) => c.kind !== "beast" && c.hp > 0 && !isLarge(c.size)).slice(0, Math.max(0, (afloatBoat.v.seats ?? 2) - 1)) : [];
  partyHeight.ride = afloatBoat ? rideKey(afloatBoat.v) : "";
  const lastOut = useRef<{ x: number; y: number } | null>(null);
  const moor = (at: { x: number; y: number }, id = afloatRef.current?.v.id) => {
    if (!id) return;
    afloatRef.current = null;
    setAshore(id);
    onAct?.({ type: "moor", id, x: at.x, y: at.y });
  };
  // Taking the helm from beside the craft: aboard it; going in through a way in at the helm: moored where the party left the water
  useEffect(() => {
    const b = afloatBoat;
    if (!b || Math.hypot(feet.current.x - b.x, feet.current.y - b.y) > 2.5) return;
    feet.current = { x: b.x, y: b.y };
    walk.current = null;
    spot.stand(hereId, b.x, b.y);
  }, [afloatBoat?.v.id]);
  useEffect(() => {
    if (inside && scene.afloat && scene.afloat !== ashore && lastOut.current && boatList.some((v) => v.id === scene.afloat)) moor(lastOut.current, scene.afloat);
  }, [inside?.id]);
  // Over the shoulder or from the eyes (interiors/ViewRig.tsx), instead of the overhead view; `facing` is the way the character looks then
  const mode = useView((v) => v.mode);
  const tierNow = useQuality((q) => q.tier);
  // The district's rooms are got ready while the party is in the street (2026-11-01, the user: "moving between interior rooms is jarring"): what
  // a room asks for when it is first drawn (the maps of its floor and walls, the kit's walls and the pieces of its pack, each loaded, decoded and
  // tinted) is asked for here, one a moment, so that going in finds it in the caches (surfaces.tsx SURFACES, interiors/assets.ts FILES, drei's
  // texture cache) and not on the road
  const warmKey = rooms.map((r) => r.id).join(",");
  useEffect(() => {
    if (!rooms.length || typeof window === "undefined") return;
    const jobs = new Map<string, () => void>();
    const typeOf = (r: Area) => world.areas[r.parentId ?? ""]?.type ?? building.type;
    for (const b of buildings) {
      for (const look of [floorLook(floorOf(b.type), b.type), floorLook(floorOf(b.type), b.type, true)]) {
        if (look) jobs.set(`floor:${look.dir}/${look.set}`, () => useTexture.preload(["diffuse", "normal", "height"].map((m) => `/textures/${look.dir}/${look.set}/${m}.jpg`)));
      }
    }
    for (const r of rooms) {
      const pack = packOf(r.name, typeOf(r), kit);
      const wallPack = wallPackOf(typeOf(r), kit);
      jobs.set(`wall:${wallSet(wallPack, biome)}`, () => void wallMaterial(wallSet(wallPack, biome), { vertexColors: true }));
      if (wallPack && hasWalls(wallPack)) {
        const wallTone = packTone(PACKS[wallPack], wall);
        for (const url of Object.values(wallFilesOf(wallPack))) jobs.set(`file:${isBaked(url) ? "baked" : wallTone.id}|${url}`, () => void loadModel(url, "base", isBaked(url) ? undefined : wallTone));
      }
      if (!pack) continue;
      const tone = packTone(PACKS[pack], wall);
      for (const a of r.layout?.assets ?? []) {
        const file = a.kind === "furniture" ? pieceOf(pack, a.name) : undefined;
        if (file) jobs.set(`file:${isBaked(file) ? "baked" : tone.id}|${file}`, () => void loadModel(file, "base", isBaked(file) ? undefined : tone));
      }
    }
    const todo = [...jobs.values()];
    let timer = 0;
    const next = () => {
      todo.shift()?.();
      if (todo.length) timer = window.setTimeout(next, 90);
    };
    timer = window.setTimeout(next, 1500);
    return () => window.clearTimeout(timer);
  }, [warmKey, biome]);
  // The district's loading screen (2026-11-01, the user: "an initial loading screen that does not reappear when moving between
  // rooms/interior/exteriors"): when a district is first entered this session, each kind of room in it is opened in turn behind the
  // screen, the renderer drawing everything whether in view or not (babylon.ts `preparing`), until all it drew is ready (its shaders
  // compiled, its maps on the graphics card; five seconds at most a room). Babylon keeps those for the session, so going in and out
  // afterwards compiles nothing. Not on a renderer drawing in software (the play-through test's browser), which would take minutes.
  // (2026-11-28) The last step is the street itself, with no room opened (`warmRoom` is null there), given up to fifteen seconds: it was
  // left to after the screen, and some sixty shaders of the street were compiled while the party already stood in it (a half-drawn street
  // and a stutter for some seconds). A room in which nothing new was drawn (its shaders and maps all ready at once) takes two frames.
  // (2026-12-07) A kind of room whose shaders, as remembered from an earlier visit on this device, are all compiled already or among the
  // streets' is left out (see warmStore).
  const gl = useThree((state) => state.gl) as unknown as {
    preparing?: boolean; prepared?: () => boolean; software?: boolean; shaderKey?: () => string; shadersCompiled?: () => Set<string>; shadersDrawn?: (into: Set<string>) => void;
  };
  const shaderKey = gl.shaderKey?.() ?? "";
  const districtKey = district?.id ?? building.id;
  // The next step from `from` on: the first kind of room not known to need no shader of its own; those passed over are left out
  const nextWarm = (from: number) => {
    const store = shaderKey && gl.shadersCompiled ? warmStore(shaderKey) : null;
    const streets = store?.streets[districtKey]?.[1];
    let have: Set<string> | null = null;
    for (let i = from; i < warmRooms.length; i++) {
      const kind = kindOf(warmRooms[i]);
      const fx = store?.kinds[kind]?.[1];
      if (fx === undefined) return i;
      have ??= new Set([...gl.shadersCompiled!(), ...(streets ? streets.split(" ") : [])]);
      if (!fx.split(" ").every((h) => !h || have!.has(h))) return i;
      warmMet.current.push(kind);
    }
    return warmRooms.length;
  };
  useEffect(() => {
    // (a district of no rooms has no screen; one whose kinds of room were all got ready elsewhere still has its streets got ready)
    if (!planned || !rooms.some((r) => r.layout) || READY_DISTRICTS.has(districtKey) || !gl.prepared || gl.software) return;
    // (the count starts afresh: the last district's may have ended on the same step)
    warmTick.current.at = -1;
    warmSeen.current = {};
    warmMet.current = [];
    const first = nextWarm(0);
    setWarming(first);
    useWarmup.setState({ total: warmRooms.length + 1, done: first });
    return () => {
      gl.preparing = false;
      setWarming(null);
      useWarmup.setState({ total: 0, done: 0, ended: performance.now() });
    };
  }, [districtKey, planned]);
  useEffect(() => {
    gl.preparing = warming !== null;
  }, [warming !== null]);
  const warmTick = useRef({ at: -1, frames: 0, since: 0, ok: 0 });
  // (the frames are counted from when the step's room is in the scene: React may take more than a frame to put a big room in)
  const warmIn = useRef<number | null>(null);
  useLayoutEffect(() => {
    warmIn.current = warming;
  }, [warming]);
  useFrame(() => {
    if (warming === null || warmIn.current !== warming) return;
    const t = warmTick.current;
    if (t.at !== warming) {
      Object.assign(t, { at: warming, frames: 0, since: performance.now(), ok: 0 });
      warmFx.current.clear();
    }
    if (++t.frames < 2) return;
    // (the shaders of the frames drawn since the step's room went in: the frame before was still the last step's)
    gl.shadersDrawn?.(warmFx.current);
    // (all ready in the last frame drawn; the streets in two running, as every other frame draws them in their plainer materials: babylon.ts)
    t.ok = gl.prepared!() ? t.ok + 1 : 0;
    const room = warming < warmRooms.length;
    if (t.ok < (room ? 1 : 2) && performance.now() - t.since < (room ? 5000 : 15000)) return;
    if (warming < warmRooms.length) {
      warmSeen.current[kindOf(warmRooms[warming])] = [...warmFx.current].join(" ");
      const next = nextWarm(warming + 1);
      setWarming(next);
      useWarmup.setState({ done: next });
      return;
    }
    READY_DISTRICTS.add(districtKey);
    for (const k of warmKinds.current) WARMED_KINDS.add(k);
    for (const k of warmMet.current) COVERED_KINDS.add(k);
    // (remembered on this device for the next visit: each kind got ready with the shaders it drew, the streets with theirs, and the time a
    // kind left out was met; see warmStore)
    if (shaderKey && gl.shadersCompiled) {
      const store = warmStore(shaderKey);
      const now = Date.now();
      for (const [kind, fx] of Object.entries(warmSeen.current)) store.kinds[kind] = [now, fx];
      for (const kind of warmMet.current) if (store.kinds[kind]) store.kinds[kind][0] = now;
      store.streets[districtKey] = [now, [...warmFx.current].join(" ")];
      saveWarm();
    }
    setWarming(null);
    useWarmup.setState({ total: 0, done: 0, ended: performance.now() });
  });
  // A room of a kind left out of the warm-up as needing no shader of its own is timed the first time it is opened: ready within a few
  // frames, it did not; slow, it did after all, and what is remembered is dropped, so that the next visit gets every kind ready behind the
  // screen again (see warmStore)
  const firstOpen = useRef<{ kind: string; since: number; frames: number } | null>(null);
  useEffect(() => {
    firstOpen.current = null;
    if (!inside?.layout || !gl.prepared || gl.software) return;
    const kind = kindOf(inside);
    if (!COVERED_KINDS.has(kind)) return;
    COVERED_KINDS.delete(kind);
    firstOpen.current = { kind, since: performance.now(), frames: 0 };
  }, [inside?.id]);
  useFrame(() => {
    const f = firstOpen.current;
    if (!f) return;
    // (timed from the first frame after any loading screen, which gets the room the party is in ready with its streets: a party that
    // starts in a room was timed across the whole screen, and what was remembered dropped; checked from the third frame on, the first
    // being checked before the room is drawn at all)
    if (warming !== null) {
      f.frames = 0;
      return;
    }
    if (f.frames++ === 0) f.since = performance.now();
    if (f.frames < 3 || !gl.prepared!()) return;
    firstOpen.current = null;
    if (performance.now() - f.since > WARM_SLOW) forgetWarmed();
  });
  const viewing = mode !== "overhead" && present && !duel;
  const facing = useRef<number | null>(null);
  // How fast the party walks, as a fraction of the pace they have always had (7 squares a second): a tap on the map is the full pace, the stick sets its own
  const pace = useRef(1);
  useEffect(() => {
    if (!present) return;
    walk.current = null;
    // (the air is left behind with the place: a flight that sets down on a roof is standing on it)
    Object.assign(air.current, { mode: "ground", y: 0, vy: 0, burst: null, reel: null, drop: 0, landed: performance.now() });
    feet.current = { x: entry.x, y: entry.y };
    // (at the helm of a water craft, on the water where the craft is)
    const boat = afloatRef.current;
    if (boat && !wetAt(entry.x, entry.y)) feet.current = { x: boat.x, y: boat.y };
    spot.stand(hereId, feet.current.x, feet.current.y);
  }, [hereId, present]);
  // After a fight the party stands where the fight left them
  useEffect(() => {
    if (!walk.current && spot.areaId === hereId) feet.current = { x: spot.x, y: spot.y };
  }, [spot.x, spot.y, spot.areaId]);
  // How high the party stands: on the floor of the room they are in, up the steps of a stairwell
  const heightNow = () => {
    const l = inside?.layout;
    return l ? floorAt(l, feet.current.x - l.x + 0.5, feet.current.y - l.y + 0.5) : afloatRef.current ? (water === "under" ? UNDER_SWIM_Y : SEA_Y) : swimNow() ? (water === "under" ? UNDER_SWIM_Y : SWIM_Y) : groundY(feet.current.x + 0.5, feet.current.y + 0.5);
  };
  // How high a follower stands on the square it is on: the party's floor indoors or in the water, else the open ground there
  const followerHeight = (x: number, y: number) => (inside || afloatRef.current || swimNow() ? heightNow() : groundY(x + 0.5, y + 0.5));
  const swimNow = () => !inside && !afloatRef.current && !!water && swimsAt(Math.round(feet.current.x), Math.round(feet.current.y));
  // ---- Jumping, the hook and the jetpack in real time (interiors/air.ts). Space jumps (held with a pack, it lights it and climbs), F fires the hook
  // where the crosshair or the mouse points, Left Shift fires the pack's burst the same way; their buttons are the phone's; E, Enter and a click activate.
  // A jump is the Handbook's (shared/logic jumpReach) made a hop of that height; what stands low (furniture) is hopped over, a wall is not; the hook
  // reels the party along its line to where it bit (a roof's edge, where there is a way up for its line, is the climb of that way); a running pack flies
  // over what stands low, with its own pace, climb and burst; falling from the air when it gives out is a fall (the game rolls it).
  const sceneGl = useThree((s) => s.gl);
  const sceneCamera = useThree((s) => s.camera);
  const sceneMouse = useThree((s) => s.pointer);
  const mouseAt = useRef(0);
  useEffect(() => {
    const el = sceneGl.domElement;
    const moved = () => { mouseAt.current = performance.now(); };
    el.addEventListener("pointermove", moved);
    return () => el.removeEventListener("pointermove", moved);
  }, [sceneGl]);
  useEffect(() => {
    if (!present || locked || duel) return;
    return bindAirKeys();
  }, [present, locked, !!duel]);
  const air = useRef({
    mode: "ground" as "ground" | "jump" | "fly" | "reel" | "perch", y: 0, vy: 0, t: 0, peak: 0, drop: 0, dir: [0, 0] as [number, number], jump: jumpOf(10) as JumpStats,
    seen: { jump: 0, hook: 0, boost: 0 }, cool: { hook: 0, boost: 0 }, burst: null as { v: [number, number, number]; left: number } | null,
    reel: null as { from: { x: number; y: number }; to: { x: number; y: number }; t: number; length: number; base: number; vault?: boolean } | null,
    landed: 0, auto: false, ignited: 0, climbing: 0, shot: { until: 0, to: [0, 0, 0] as V3, hit: false },
  });
  const pushAt = useRef({ t: 0, dx: 0, dz: 0 });
  const burstStopped = useRef(false);
  const shotG = useRef<THREE.Group>(null);
  const shotRope = useRef<THREE.Mesh>(null);
  const shotHook = useRef<THREE.Mesh>(null);
  // A square that is blocked by what stands on it (furniture, a bench, a crate) and not by a wall or the edge of the ground: hopped or flown over
  const hoppable = (x: number, y: number) => {
    if (open(x, y)) return false;
    if (inside) {
      const l = inside.layout!;
      const [lx, ly] = [x - l.x, y - l.y];
      return lx >= 0 && ly >= 0 && lx < l.width && ly < l.height && standsAt(l, lx, ly);
    }
    return x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h && !inRoom(x, y) && !barred.has(`${x},${y}`);
  };
  // How high what stands on a square of the street reaches: the block of the rooms over it (a storey each, two for a room with a mezzanine) and the
  // balustrade of a roof or balcony at the top; flown over once the party is higher than that
  const topAt = (x: number, y: number) => {
    let top = 0;
    for (const a of rooms) {
      const l = a.layout;
      if (!l || x < l.x || x >= l.x + l.width || y < l.y || y >= l.y + l.height || floorsOf(l)[1] < 0) continue;
      const form = formOf(a);
      top = Math.max(top, form === "roof" || form === "balcony" ? levelY(l) + 0.6 : levelY(l) + LEVEL_H * (l.tall ? 2 : 1) + 0.35);
    }
    return top;
  };
  const overRoof = (x: number, y: number) => !inside && x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h && inRoom(x, y) && air.current.y >= topAt(x, y) + 0.1;
  // What stands on a square and can be vaulted: a piece of furniture about waist high (air.ts lowPiece), a crate, a barrel or a planter of the street, a bench or a
  // hedge of a garden (their own heights: siteAssets.tsx LIBRARY)
  const lowThing = (x: number, y: number): boolean => {
    if (!hoppable(x, y)) return false;
    if (inside) {
      const [lx, ly] = [x - inside.layout!.x, y - inside.layout!.y];
      const on = shown.filter((a) => !a.side && a.blocks && a.x <= lx && lx < a.x + a.w && a.y <= ly && ly < a.y + a.h);
      return on.length > 0 && on.every((a) => lowPiece(a.name));
    }
    const decor = street.decor.find((d) => d.x === x && d.y === y);
    if (decor) return lowPiece(decor.kind);
    const p = fixtures.placed.find((q) => q.fills && x >= q.fills[0] && x < q.fills[0] + q.fills[2] && y >= q.fills[1] && y < q.fills[1] + q.fills[3]);
    const high = p && LIBRARY[p.key]?.hit?.h;
    return !!p && high !== undefined && high * p.scale <= AIR.vault;
  };
  const airPassable = (x: number, y: number) => open(x, y) || (air.current.y >= AIR.hop && hoppable(x, y)) || overRoof(x, y);
  // What is under a square, to come down onto: the top of a building's block (a roof that is not a room of its own is stood on as well: 2026-10-28,
  // the user: the party fell through such a roof and stuck in it), else the ground
  const surfaceAt = (x: number, y: number) => (!inside && x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h && inRoom(x, y) ? topAt(x, y) : 0);
  // Walking on such a roof: onto squares of about the height stood at (a step of a hand's breadth up or down); a higher block is a wall, a lower
  // square, the street or the edge is a fall
  const perchPass = (x: number, y: number) => !inside && x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h && inRoom(x, y) && Math.abs(topAt(x, y) - air.current.y) <= 0.4;
  const perchDrop = (x: number, y: number) => open(x, y) || (!inside && inRoom(x, y) && topAt(x, y) < air.current.y - 0.4);
  // The roof or balcony room over a square of the street, and the nearest square of it that can be stood on
  const roofAt = (x: number, y: number) => rooms.find((a) => a.layout && (formOf(a) === "roof" || formOf(a) === "balcony") && x >= a.layout.x && x < a.layout.x + a.layout.width && y >= a.layout.y && y < a.layout.y + a.layout.height);
  const standOn = (room: Area, x: number, y: number) => {
    const l = room.layout!;
    const free = (lx: number, ly: number) => lx >= 0 && ly >= 0 && lx < l.width && ly < l.height && standsAt(l, lx, ly) && !l.assets.some((a) => !a.side && a.blocks && a.x <= lx && lx < a.x + a.w && a.y <= ly && ly < a.y + a.h);
    let best: { x: number; y: number } | null = null;
    for (let ly = 0; ly < l.height; ly++) for (let lx = 0; lx < l.width; lx++) if (free(lx, ly) && (!best || Math.hypot(l.x + lx - x, l.y + ly - y) < Math.hypot(best.x - x, best.y - y))) best = { x: l.x + lx, y: l.y + ly };
    return best;
  };
  // A step in the air, slid along what stops it
  const moveBy = (dx: number, dy: number) => {
    const f = feet.current;
    for (const [ax, ay] of [[dx, dy], [dx, 0], [0, dy]] as [number, number][]) {
      if (!ax && !ay) continue;
      const [nx, ny] = [f.x + ax, f.y + ay];
      if (airPassable(Math.round(nx), Math.round(ny))) {
        feet.current = { x: nx, y: ny };
        return true;
      }
    }
    return false;
  };
  const nearBox = (p: { x: number; y: number }, box: { x: number; y: number; width: number; height: number }, margin: number) =>
    Math.hypot(Math.max(box.x - p.x, 0, p.x - (box.x + box.width)), Math.max(box.y - p.y, 0, p.y - (box.y + box.height))) <= margin;
  const frontBox = () => districtPlan?.boxes[me.id] ?? plan;
  // What the crosshair (the eye views), the mouse (overhead, if it has moved) or the way the figure faces points at, as the shot's aim
  const aimNow = (hand: V3): Aimed => {
    // (out of doors on a district's rolling ground the aim is marched over the ground itself: its frame is the scene's, the street's less cx, cz)
    const floorY = !inside && reliefGround && !afloatRef.current && !swimNow() ? (x: number, z: number) => groundY(x + cx, z + cz) - 0.02 : heightNow();
    const muzzle = new THREE.Vector3(...hand);
    if (viewing) return aimAt(sceneCamera, floorY, muzzle);
    if (performance.now() - mouseAt.current < 6000) return aimAt(sceneCamera, floorY, muzzle, undefined, undefined, sceneMouse.clone());
    const yaw = token.current?.rotation.y ?? 0;
    return aimFrom(muzzle, new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), floorY, muzzle);
  };
  const handNow = (): V3 => [feet.current.x + 0.5 - cx, heightNow() + air.current.y + 1.0 - 0.4 * stance.k, feet.current.y + 0.5 - cz];
  // ---- The shooter mode's fight (interiors/Shooter.tsx, rules in shared/logic/shooter.ts) is played on this map: it asks here what stops a
  // bolt (a wall; low furniture only below the height of its top, so that a counter is cover), where a body can stand, how high the floor is,
  // and where the muzzle and the crosshair are
  const shootSession = useShoot((s) => s.session);
  // (in a shooter fight the figure holds what the fight has drawn: the gun, or the blade)
  const shootWield = useShoot((st) => (!st.session ? undefined : st.hud.weapon === "blade" ? (st.hud.saber ? "saber" : st.hud.bare ? "fists" : "vibro") : st.hud.gun ? (/rifle|carbine|repeat|cannon|bowcaster|launcher|shotgun|sniper|cycler/i.test(st.hud.gun) ? "rifle" : "pistol") : undefined)) as "saber" | "vibro" | "fists" | "rifle" | "pistol" | undefined;
  const shootFloor = (x: number, y: number) => {
    if (inside?.layout) return floorAt(inside.layout, x - inside.layout.x, y - inside.layout.y);
    let top: number | null = null;
    for (const a of rooms) {
      const l = a.layout;
      if (!l || x < l.x || x >= l.x + l.width || y < l.y || y >= l.y + l.height) continue;
      if (openAir(a) || formOf(a) === "gallery") top = Math.max(top ?? 0, levelY(l));
    }
    // (the open ground where no roof or catwalk is over it)
    return top ?? groundY(x, y);
  };
  const shootCtx = useRef<ShooterCtx>(null as unknown as ShooterCtx);
  const shotCache = useRef({ at: 0, shot: null as ReturnType<ShooterCtx["shot"]> });
  shootCtx.current = {
    cx, cz,
    waiting: () => useWarmup.getState().total > 0,
    env: {
      blocks: (x, y, h) => {
        const [i, j] = [Math.floor(x), Math.floor(y)];
        if (open(i, j)) return false;
        const floor = shootFloor(x, y);
        if (hoppable(i, j)) return h < floor + 0.9;
        return h < Math.max(floor + 4, inside ? 0 : topAt(i, j) + 0.1);
      },
      walkable: (x, y) => open(Math.floor(x), Math.floor(y)),
      floorAt: shootFloor,
      // (2026-11-16) a loose piece of the room moved by a power, by the tabletop's own rule (shoveAsset: a square at a time, stopping before a
      // wall, another piece or a body, never where it would bar a way); the corner on the map's grid
      shove: (id, dir, squares, who) => {
        const l = inside?.layout;
        if (!l || !inside) return null;
        const ground: Parameters<typeof shoveAsset>[0] = { width: l.width, height: l.height, assets: shown };
        const moved = shoveAsset(ground, id, dir, squares, { creatureAt: (x, y) => (who(x + l.x, y + l.y) ? { id: "", name: "" } : undefined), soft: (x, y) => feet.current.x === x + l.x && feet.current.y === y + l.y });
        if (!moved.squares && !moved.struck) return { x: moved.x + l.x, y: moved.y + l.y, squares: 0 };
        useShoot.getState().setPiece(inside.id, id, { x: moved.x, y: moved.y });
        return { x: moved.x + l.x, y: moved.y + l.y, squares: moved.squares, ...(moved.struck ? { struck: { x: moved.struck.x + l.x, y: moved.struck.y + l.y } } : {}) };
      },
    },
    // (2026-11-16) the loose pieces of the room the fight is in: what a power can move (not built in) and what breaks (shared/logic bulkOf, breakOf)
    props: (): Prop[] => {
      const l = inside?.layout;
      if (!l) return [];
      return shown.filter((a) => a.kind === "furniture" && !a.side && !a.height && !bulkOf(a).fixed && a.name !== "Loose flagstone" && a.name !== "Pit trap").map((a) => {
        const bulk = bulkOf(a);
        const br = breakOf(a);
        return {
          id: a.id, name: a.name, x: a.x + l.x, y: a.y + l.y, w: a.w, d: a.h, size: bulk.size, pounds: bulk.pounds,
          ...(br ? { hp: br.hp } : {}),
          ...(br?.burst ? { burst: blastOf(a.name, { radius: br.burst.radius, damage: [{ dice: br.burst.dice, type: br.burst.type }], ...(br.burst.fire ? { fire: { radius: br.burst.radius, dice: "1d4" } } : {}) }) } : {}),
        };
      });
    },
    // (a piece broken: gone from the room for the rest of the visit)
    broke: (id: string) => { if (inside) useShoot.getState().setPiece(inside.id, id, { x: 0, y: 0, gone: true }); },
    feet: () => feet.current,
    altitude: () => heightNow() + air.current.y,
    facing: () => facing.current ?? token.current?.rotation.y ?? 0,
    moving: () => !!walk.current,
    airborne: () => ["jump", "fly", "reel"].includes(air.current.mode),
    swimAt: () => (swimNow() && !afloatRef.current ? heightNow() : null),
    // (a portable teleporter in a fight: the party steps out on that square)
    place: (x, y) => {
      if (!open(x, y)) return false;
      walk.current = null;
      feet.current = { x, y };
      spot.stand(hereId, x, y);
      return true;
    },
    shot: (fresh = false) => {
      const c = shotCache.current;
      const t = performance.now();
      if (!fresh && c.shot && t - c.at < 70) return c.shot;
      const hand = handNow();
      const aim = aimNow(hand);
      const to = aim.blocked ?? aim.point;
      c.at = t;
      c.shot = { from: { x: hand[0] + cx, y: hand[2] + cz, h: hand[1] }, to: { x: to.x + cx, y: to.z + cz, h: to.y } };
      return c.shot;
    },
  };
  // The way the stick or keys point, from the walk they have queued
  const heading = (): [number, number] | null => {
    for (const p of walk.current?.path ?? []) {
      const [dx, dy] = [p.x - feet.current.x, p.y - feet.current.y];
      const length = Math.hypot(dx, dy);
      if (length > 0.3) return [dx / length, dy / length];
    }
    return null;
  };
  const land = (floor = 0) => {
    const A = air.current;
    const fell = Math.max(0, A.drop - floor) * FEET;
    // (from a height it rolls out of the fall: skeleton.ts Motion.rolledAt; what the fall costs is the game's)
    if (fell >= AIR.roll * FEET) partyMotion.current.rolledAt = nowSeconds();
    const perched = floor > 0.05;
    A.mode = perched ? "perch" : "ground";
    A.y = floor;
    A.vy = 0;
    A.t = 0;
    A.drop = 0;
    A.burst = null;
    A.reel = null;
    A.landed = performance.now();
    // Down on the top of a block: it is stood on where it is (no square of the street is its own)
    if (perched) return void (fell >= 10 && onAct?.({ type: "fall", feet: Math.round(fell) }));
    const q = { x: Math.round(feet.current.x), y: Math.round(feet.current.y) };
    if (!open(q.x, q.y)) {
      const n = nearestOpen(open, q);
      feet.current = { x: n.x, y: n.y };
    }
    spot.stand(hereId, feet.current.x, feet.current.y);
    if (fell >= 10) onAct?.({ type: "fall", feet: Math.round(fell) });
  };
  const ignite = () => {
    const A = air.current;
    const gear = useAir.getState().gear;
    if (!gear?.fly) return;
    if (!gear.fly.on) {
      A.auto = true;
      onAct?.({ type: "power", name: gear.fly.name, on: true });
    }
    A.ignited = performance.now();
    A.mode = "fly";
    A.drop = 0;
  };
  const beginJump = () => {
    const A = air.current;
    const gear = useAir.getState().gear;
    // (nobody jumps, or leaps at a wall, lying down)
    if (!active || useTransit.getState().now || useTable.getState().seated || useRun.getState().prone) return;
    const dir = heading();
    // Before a building with a way up that a leap reaches, a jump at its wall is the leap
    const box = frontBox();
    const yaw = token.current?.rotation.y ?? 0;
    // (pushed against what bars the way, nothing is queued to walk: the push itself says which way)
    const push = pushAt.current;
    const pressed = Math.hypot(push.dx, push.dz);
    const ahead = dir ?? (pressed > 0.1 && performance.now() - push.t < 250 ? [push.dx / pressed, push.dz / pressed] : [Math.sin(yaw), Math.cos(yaw)]);
    if (!inside && A.mode !== "perch" && box && gear?.ways.leap && nearBox({ x: feet.current.x + 0.5 + ahead[0] * 1.3, y: feet.current.y + 0.5 + ahead[1] * 1.3 }, box, 0.3)) return void onAct?.({ type: "climb", how: "leap" });
    const jump = jumpOf(gear?.strength ?? 10, gear?.g ?? 1, gear?.size ?? "Medium", !!dir);
    // (leg reinforcements double the long jump, a jump power triples it: AirGear.leap, stance.jump)
    jump.carry *= (gear?.leap ?? 1) * stance.jump;
    // Something low in the way is vaulted, as far as the jump would carry (at least across a counter); else it is a hop
    const over = A.mode === "ground" ? vaultTo(feet.current, ahead as [number, number], open, lowThing, Math.max(2.2, jump.carry * AIR.time)) : null;
    if (over) {
      walk.current = null;
      A.mode = "reel";
      A.reel = { from: { ...feet.current }, to: over, t: 0, length: Math.hypot(over.x - feet.current.x, over.y - feet.current.y), base: 0, vault: true };
      return;
    }
    A.y = (A.mode === "perch" ? A.y : 0) + 0.01;
    A.mode = "jump";
    A.jump = jump;
    A.vy = jump.rise;
    A.t = 0;
    A.peak = 0;
    A.drop = 0;
    A.dir = dir ?? [0, 0];
    walk.current = null;
  };
  const fireHook = () => {
    const A = air.current;
    const gear = useAir.getState().gear;
    if (!active || useTransit.getState().now || useTable.getState().seated) return;
    if (!gear?.hook) return void onAct?.({ type: "note", text: "You carry no grappling hook to fire." });
    if (A.cool.hook > 0 || A.mode === "reel") return;
    const hand = handNow();
    const aim = aimNow(hand);
    const from = new THREE.Vector3(...hand);
    const line = (aim.blocked ?? aim.point).clone().sub(from);
    const dist = line.length();
    const target = from.clone().add(line.clone().normalize().multiplyScalar(Math.min(dist, gear.hook.long)));
    A.cool.hook = AIR.hookCooldown;
    const grid = (v: THREE.Vector3): V3 => [v.x + cx, v.y, v.z + cz];
    if (aim.kind === "none" || dist > gear.hook.long || aim.person) {
      A.shot = { until: performance.now() + 450, to: grid(target), hit: false };
      return void onAct?.({ type: "note", text: aim.person ? "The hook is for ledges and walls: at a person it is a weapon, and weapons are drawn in a fight." : `Nothing to bite on within ${Math.round(gear.hook.long * FEET)} ft.` });
    }
    A.shot = { until: performance.now() + 900, to: grid(target), hit: true };
    // A building's wall or roof edge: the way up for the line, if there is one (the game asks for its check and shows the climb)
    const box = frontBox();
    if (!inside && box && nearBox({ x: target.x + cx, y: target.z + cz }, box, 1.8)) {
      if (gear.ways.hook) return void onAct?.({ type: "climb", how: "hook" });
      onAct?.({ type: "note", text: "The hook bites the wall, but its line is too short for the roof." });
    }
    const to = reelTo({ ...feet.current }, { x: target.x + cx - 0.5, y: target.z + cz - 0.5 }, open, hoppable);
    if (!to) return void onAct?.({ type: "note", text: "The hook bites, but there is nowhere to be pulled to." });
    walk.current = null;
    const base = (A.mode as string) === "perch" ? A.y : 0;
    A.mode = "reel";
    A.reel = { from: { ...feet.current }, to, t: 0, length: Math.hypot(to.x - feet.current.x, to.y - feet.current.y), base };
  };
  const fireBurst = () => {
    const A = air.current;
    const gear = useAir.getState().gear;
    if (!active || useTransit.getState().now || useTable.getState().seated) return;
    if (!gear?.fly) return void onAct?.({ type: "note", text: "You carry no jetpack or rocket boots." });
    if (A.cool.boost > 0 || A.mode === "reel") return;
    const hand = handNow();
    const aim = aimNow(hand);
    const d = (aim.blocked ?? aim.point).clone().sub(new THREE.Vector3(...hand)).normalize();
    // From above (overhead) the mouse points along the ground, and the burst climbs a little; from the eyes the pitch of the look counts
    if (!viewing) d.set(d.x, 0, d.z).normalize().setY(0.35).normalize();
    const f = flightOf(gear.fly.feet);
    ignite();
    A.y = Math.max(A.y, 0.05);
    A.burst = { v: [d.x * f.burst.speed, THREE.MathUtils.clamp(d.y * f.burst.speed, -5, 7), d.z * f.burst.speed], left: f.burst.time };
    A.cool.boost = AIR.boostCooldown;
  };
  // One frame of the air: the keys and buttons pressed since the last, then the jump, the flight or the reel in progress
  const airStep = (dt: number) => {
    const A = air.current;
    const store = useAir.getState();
    const gear = store.gear;
    A.cool.hook = Math.max(0, A.cool.hook - dt);
    A.cool.boost = Math.max(0, A.cool.boost - dt);
    if (store.taps.jump !== A.seen.jump) {
      A.seen.jump = store.taps.jump;
      if (A.mode === "ground" || A.mode === "perch") beginJump();
      // (in the shooter mode a fall is not rolled: Space pressed in the air lights the pack carried, and the fall is over)
      else if (A.mode === "jump" && gear?.fly && useView.getState().shooter) ignite();
    }
    if (store.taps.hook !== A.seen.hook) {
      A.seen.hook = store.taps.hook;
      fireHook();
    }
    if (store.taps.boost !== A.seen.boost) {
      A.seen.boost = store.taps.boost;
      fireBurst();
    }
    const face = (dx: number, dy: number) => { if (token.current && !viewing && (dx || dy)) token.current.rotation.y = Math.atan2(dx, dy); };
    // Stuck in a block (put there by a fall through a roof, or a hook's reel that ended in it): out to the nearest open square of the street
    if (A.mode === "ground" && !inside) {
      const q = { x: Math.round(feet.current.x), y: Math.round(feet.current.y) };
      if (!open(q.x, q.y) && inRoom(q.x, q.y)) {
        const n = nearestOpen(open, q);
        feet.current = { x: n.x, y: n.y };
        walk.current = null;
        spot.stand(hereId, n.x, n.y);
      }
    }
    if (A.mode === "jump") {
      A.t += dt;
      A.vy -= (A.drop ? 9.8 : A.jump.gravity) * dt;
      A.y += A.vy * dt;
      A.peak = Math.max(A.peak, A.y);
      if (A.jump.carry && !A.drop) {
        moveBy(A.dir[0] * A.jump.carry * dt, A.dir[1] * A.jump.carry * dt);
        face(A.dir[0], A.dir[1]);
      }
      // A pack lit by a Space still held once the jump has risen a little
      if (gear?.fly && store.held.jump && A.t > 0.22 && !A.drop) ignite();
      const floor = surfaceAt(Math.round(feet.current.x), Math.round(feet.current.y));
      if (A.y <= floor && A.vy <= 0) land(floor);
    } else if (A.mode === "fly" && gear?.fly) {
      const f = flightOf(gear.fly.feet);
      if (!gear.fly.on && performance.now() - A.ignited > 1500) {
        // The pack has run dry: down from where it was
        A.mode = "jump";
        A.drop = A.y;
        A.vy = Math.min(A.vy, 0);
        A.burst = null;
      } else {
        burstStopped.current = false;
        if (A.burst) {
          A.burst.left -= dt;
          burstStopped.current = !moveBy(A.burst.v[0] * dt, A.burst.v[2] * dt);
          face(A.burst.v[0], A.burst.v[2]);
          A.vy = A.burst.v[1];
          if (A.burst.left <= 0) A.burst = null;
        } else A.vy += ((store.held.jump ? f.climb : -f.sink) - A.vy) * Math.min(1, (store.held.jump ? 7 : 3) * dt);
        // (under a ceiling, the pack stops at it)
        const ceiling = inside && !openAir(inside) ? Math.min(f.ceiling, LEVEL_H - 0.45) : f.ceiling;
        const floorHere = surfaceAt(Math.round(feet.current.x), Math.round(feet.current.y));
        A.y = Math.min(ceiling, Math.max(floorHere, A.y + A.vy * dt));
        if (A.y >= ceiling && A.vy > 0) A.vy = 0;
        // Over a roof or a balcony and down to its height: set down on it (any roof of the district, as high as the balustrade is cleared)
        if (!inside && performance.now() - A.climbing > 1500) {
          const sq = { x: Math.round(feet.current.x), y: Math.round(feet.current.y) };
          const roof = roofAt(sq.x, sq.y);
          if (roof?.layout && A.y >= levelY(roof.layout) - 0.1 && A.y <= levelY(roof.layout) + 0.9) {
            const at = standOn(roof, sq.x, sq.y);
            if (at) {
              A.climbing = performance.now();
              onAct?.({ type: "alight", areaId: roof.id, x: at.x, y: at.y });
            }
          }
        }
        // Off the edge of a roof, flying: down to the street
        if (inside && (formOf(inside) === "roof" || formOf(inside) === "balcony") && performance.now() - A.climbing > 4000) {
          const push = pushAt.current;
          const pushing = performance.now() - push.t < 250 && Math.hypot(push.dx, push.dz) > 0.2;
          const next = { x: Math.round(feet.current.x + (push.dx / (Math.hypot(push.dx, push.dz) || 1)) * 0.9), y: Math.round(feet.current.y + (push.dz / (Math.hypot(push.dx, push.dz) || 1)) * 0.9) };
          const beyond = !open(next.x, next.y) && !hoppable(next.x, next.y);
          if ((pushing && beyond) || (A.burst && burstStopped.current)) {
            A.climbing = performance.now();
            onAct?.({ type: "climb", how: "fly", down: true });
          }
        }
        if (A.y <= floorHere + 0.001 && A.vy <= 0) land(floorHere);
      }
    } else if (A.mode === "fly") {
      A.mode = "jump";
      A.drop = A.y;
    } else if (A.mode === "reel" && A.reel) {
      const R = A.reel;
      R.t = Math.min(1, R.t + (dt * (R.vault ? AIR.vaultPace : AIR.reel)) / Math.max(R.vault ? 2 : 1, R.length));
      feet.current = { x: R.from.x + (R.to.x - R.from.x) * R.t, y: R.from.y + (R.to.y - R.from.y) * R.t };
      A.y = R.vault ? vaultHeight(R.t) : R.base + Math.sin(Math.PI * R.t) * 0.6;
      face(R.to.x - R.from.x, R.to.y - R.from.y);
      if (!R.vault) A.shot.until = Math.max(A.shot.until, performance.now() + 120);
      if (R.t >= 1) land(surfaceAt(Math.round(feet.current.x), Math.round(feet.current.y)));
    } else if (A.mode === "perch") {
      // On the top of a block: the height follows the roof under the feet; off its edge (pushed over it) is a fall
      const sq = { x: Math.round(feet.current.x), y: Math.round(feet.current.y) };
      const s = surfaceAt(sq.x, sq.y);
      if (s <= 0.05) {
        A.mode = "jump";
        A.drop = A.y;
        A.vy = 0;
      } else {
        A.y += (s - A.y) * Math.min(1, 12 * dt);
        const push = pushAt.current;
        const length = Math.hypot(push.dx, push.dz);
        if (performance.now() - push.t < 150 && length > 0.2) {
          const next = { x: Math.round(feet.current.x + (push.dx / length) * 0.9), y: Math.round(feet.current.y + (push.dz / length) * 0.9) };
          if (!perchPass(next.x, next.y) && perchDrop(next.x, next.y)) {
            walk.current = null;
            feet.current = { x: next.x, y: next.y };
            A.mode = "jump";
            A.drop = A.y;
            A.vy = 0;
            A.dir = [0, 0];
          }
        }
        if (A.auto && gear?.fly?.on && performance.now() - A.landed > 2500) {
          A.auto = false;
          onAct?.({ type: "power", name: gear.fly.name, on: false });
        }
      }
    } else if (A.mode === "ground" && A.auto && gear?.fly?.on && performance.now() - A.landed > 2500) {
      // A pack that was lit for the flight is put out again once the party has stood a while (what charge is left is kept)
      A.auto = false;
      onAct?.({ type: "power", name: gear.fly.name, on: false });
    }
    // The pack's flame and the hook's line
    if (flame.current) {
      const burning = A.mode === "fly" && (!!A.burst || store.held.jump);
      flame.current.visible = burning;
      if (burning) flame.current.scale.y = 0.8 + 0.5 * Math.abs(Math.sin(performance.now() / 45));
    }
    if (shotG.current && shotRope.current && shotHook.current) {
      const now = performance.now() < A.shot.until;
      shotG.current.visible = now;
      if (now) {
        const [hx, hy, hz] = [feet.current.x + 0.5, heightNow() + A.y + 1.0, feet.current.y + 0.5];
        const [tx, ty, tz] = A.shot.to;
        const v = new THREE.Vector3(tx - hx, ty - hy, tz - hz);
        const length = Math.max(0.05, v.length());
        shotRope.current.position.set((hx + tx) / 2, (hy + ty) / 2, (hz + tz) / 2);
        shotRope.current.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
        shotRope.current.scale.set(1, length, 1);
        shotHook.current.position.set(tx, ty, tz);
        shotHook.current.visible = A.shot.hit;
      }
    }
  };
  const sceneRoot = useThree((s) => s.scene);
  useEffect(() => {
    (window as unknown as { __air?: unknown }).__air = () => ({ ...air.current, feet: { ...feet.current }, height: heightNow() });
    // (a test puts the party in the air over a square, as if the pack had carried it there)
    (window as unknown as { __airAt?: unknown }).__airAt = (x: number, y: number, altitude: number) => {
      feet.current = { x, y };
      Object.assign(air.current, { mode: "fly", y: altitude, vy: 0, ignited: performance.now() + 60000 });
    };
    (window as unknown as { __aimInfo?: unknown }).__aimInfo = () => ({ solids: AIM.solids.size, targets: AIM.targets.size, boxes: [...AIM.solids].filter((o) => (o as THREE.Mesh).isMesh && !o.visible).map((o) => { const b = new THREE.Box3().setFromObject(o); return [b.min.x + cx, b.min.y, b.min.z + cz, b.max.x + cx, b.max.y, b.max.z + cz].map((v) => Math.round(v)); }) });
    // For test scripts: the big meshes of the scene, with what they are drawn with (a wall that shows a flat colour has no `map`)
    (window as unknown as { __bigMeshes?: unknown }).__bigMeshes = () => {
      const out: unknown[] = [];
      sceneRoot.updateMatrixWorld(true);
      sceneRoot.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible) return;
        const box = new THREE.Box3().setFromObject(m);
        const size = box.getSize(new THREE.Vector3());
        if (size.y < 2 || Math.max(size.x, size.z) < 4) return;
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshPhongMaterial;
        out.push({ min: [box.min.x + cx, box.min.y, box.min.z + cz].map((v) => Math.round(v * 10) / 10), size: [size.x, size.y, size.z].map((v) => Math.round(v * 10) / 10), mat: mat?.type, map: !!mat?.map, color: mat?.color?.getHexString?.(), solid: AIM.solids.has(m) });
      });
      return out;
    };
  });
  // The leader claims the square they stand on (`claims`): followers keep clear of it, and whoever stands there steps aside
  useEffect(() => () => { claims.delete(LEADER); }, []);
  useFrame((_, delta) => {
    claimSquare(LEADER, present && !duel ? squareOf(feet.current) : null);
    const going = walk.current;
    // Up to a roof or down from it: the figure is carried along its path, with a line or a flame where the way has one
    const run = useTransit.getState().now;
    const lift = run && carried.current?.id === run.id ? carried.current : null;
    if (run && lift && token.current && present) {
      walk.current = null;
      Object.assign(air.current, { mode: "ground", y: 0, vy: 0, burst: null, reel: null, drop: 0 });
      const pose = transitAt(run.kind, run.up, lift.g, lift.start, Math.min(1, (performance.now() - run.start) / run.ms));
      token.current.position.set(pose.x, pose.y, pose.z);
      token.current.rotation.y = pose.yaw;
      // (on the ladder or the line the figure climbs: hand over hand by the height it has gone, interiors/limbs.ts humanPose)
      partyMotion.current.climb = pose.climbing ? climbPhase(pose.y) : undefined;
      partyMotion.current.over = pose.edge === undefined ? undefined : { how: "edge", u: pose.edge };
      if (run.kind === "jump" && lift.g.top >= AIR.roll && performance.now() - run.start > run.ms * 0.94 && nowSeconds() - (partyMotion.current.rolledAt ?? -99) > 2) partyMotion.current.rolledAt = nowSeconds();
      partyMotion.current.air = false;
      token.current.visible = true;
      feet.current = { x: pose.x - 0.5, y: pose.z - 0.5 };
      held.current = { from: hereId, pose, until: performance.now() + 3000 };
      if (rope.current && hook.current) {
        const line = run.kind === "hook";
        rope.current.visible = hook.current.visible = line;
        if (line) {
          const length = Math.max(0.2, lift.g.top - pose.y + 0.12);
          rope.current.scale.y = length;
          hook.current.position.set(0, 1.05 + length, 0.2);
        }
      }
      if (flame.current) {
        flame.current.visible = pose.burning;
        if (pose.burning) flame.current.scale.y = 0.8 + 0.5 * Math.abs(Math.sin(performance.now() / 45));
      }
      eye.current = outside && planned ? [feet.current.x + 0.5 - cx, heightNow(), feet.current.y + 0.5 - cz] : null;
      return;
    }
    if (rope.current?.visible || flame.current?.visible) {
      rope.current && (rope.current.visible = false);
      hook.current && (hook.current.visible = false);
      flame.current && (flame.current.visible = false);
    }
    partyMotion.current.climb = undefined;
    if (held.current) {
      if (held.current.from === hereId && performance.now() < held.current.until && token.current) {
        const { pose } = held.current;
        token.current.position.set(pose.x, pose.y, pose.z);
        return;
      }
      held.current = null;
    }
    airStep(Math.min(delta, 0.1));
    // (a swimmer's height in the water is shared with the co-op game, so the others see them in it)
    partyHeight.y = air.current.y + (swimNow() ? (water === "under" ? UNDER_SWIM_Y : SWIM_Y) : 0);
    partyHeight.at = air.current.mode === "ground" ? null : { ...feet.current };
    // Down onto the stool they have walked to, and up off it when they leave the table; the hands gesture as the game does
    const tb = useTable.getState();
    if (sit.current) {
      const down = tb.seated && !!tb.at;
      sit.current.k = easeSit(sit.current.k, down, Math.min(delta, 0.1));
      partySeat.current.sit = down;
      if (tb.shotKey !== shotSeen.current) {
        shotSeen.current = tb.shotKey;
        partySeat.current.shot = tb.shot;
        partySeat.current.shotKey = tb.shotKey;
      }
      if (!down && sit.current.k <= 0) sit.current = null;
    }
    if (token.current) {
      const into = sit.current ? smooth(sit.current.k) : 0;
      token.current.position.set(feet.current.x + 0.5 + (sit.current ? (sit.current.x - feet.current.x) * into : 0), heightNow() + air.current.y, feet.current.y + 0.5 + (sit.current ? (sit.current.y - feet.current.y) * into : 0));
      // (crouched behind cover, and leaning into a saber's swing: a shooter fight's stance)
      token.current.rotation.order = "YXZ";
      // (outside a fight, the Crouch button's)
      if (!shootSession) {
        const ease = Math.min(1, Math.min(delta, 0.1) * 8);
        const g = useRun.getState();
        stance.k += ((g.crouch ? 1 : 0) - stance.k) * ease;
        stance.p += ((g.prone ? 1 : 0) - stance.p) * ease;
      }
      // (the figure bends and lies down by itself: its joints, told by the party's motion)
      const pm = partyMotion.current;
      const gr = useRun.getState();
      {
        const now = performance.now();
        const gap = Math.max(1e-3, Math.min(0.25, (now - partyLive.at) / 1000));
        const went = Math.hypot(feet.current.x - partyLive.x, feet.current.y - partyLive.y) / gap;
        partyLive.speed += ((went < 20 ? went : 0) - partyLive.speed) * Math.min(1, gap * 6);
        Object.assign(partyLive, { area: inside?.id ?? hereId, x: feet.current.x, y: feet.current.y, at: now });
      }
      if (!inside) lastOut.current = { x: Math.round(feet.current.x), y: Math.round(feet.current.y) };
      pm.posture = swimNow() ? 3 : shootSession ? (stance.k > 0.5 ? 1 : 0) : gr.prone ? 2 : gr.crouch ? 1 : 0;
      const vaulting = air.current.mode === "reel" && air.current.reel?.vault ? air.current.reel.t : undefined;
      pm.over = vaulting === undefined ? undefined : { how: "vault", u: vaulting };
      pm.air = air.current.mode !== "ground" && vaulting === undefined;
      pm.ready = !!shootSession;
      // (going up or down a ladder of a building's own, a way between floors: hand over hand, as up a roof's)
      pm.climb = inside && formOf(inside) === "ladder" ? climbPhase(token.current.position.y) : undefined;
      // (getting on or off a mount: the rider's place against it and the stage of the pose, by the time since it began)
      if (mounting && riderG.current) {
        const k = Math.min(1, (performance.now() - mounting.at) / MOUNT_MS);
        const u = mounting.on ? k : 1 - k;
        const at = mountPlace(u);
        if (mounting.beast) {
          riderG.current.position.set((isLarge(mounting.beast.size) ? 1.4 : 0.85) * at.side, riderSeat(mounting.beast) * at.up, 0);
          riderG.current.rotation.y = -Math.PI / 2 * (1 - at.face);
        } else {
          // (a craft lies with its stern to the quay: from there, over the stern and forward to the seat)
          riderG.current.position.set(0, 0.35 * at.side + (BOAT_FLOAT + 0.2) * at.up, -1.6 * at.side);
          riderG.current.rotation.y = 0;
        }
        pm.mount = u;
      } else {
        pm.mount = undefined;
        if (riderG.current && riderG.current.rotation.y !== 0) riderG.current.rotation.y = 0;
      }
      token.current.rotation.x = 0;
      token.current.scale.y = 1;
      partyHeight.f = token.current.rotation.y;
      partyHeight.s = swimNow() ? 3 : stance.p > 0.5 ? 2 : stance.k > 0.5 ? 1 : 0;
      // From the eyes the character is not drawn; over the shoulder they face where the camera looks
      token.current.visible = !(viewing && mode === "first");
      if (viewing && facing.current !== null) token.current.rotation.y = facing.current;
      if (sit.current && into > 0.3) token.current.rotation.y = sit.current.face;
    }
    eye.current = duelRef.current ? [(duelRef.current.x ?? 0) + 0.5 - cx, duelHigh(duelRef.current.z, (duelRef.current.x ?? 0) + 0.5, (duelRef.current.y ?? 0) + 0.5), (duelRef.current.y ?? 0) + 0.5 - cz] : outside && planned ? [feet.current.x + 0.5 - cx, heightNow(), feet.current.y + 0.5 - cz] : null;
    if (!going || air.current.mode === "jump" || air.current.mode === "reel") return;
    // (a tap's walk is a walk, half the pace, unless Run is on; the stick sets its own; crouched is slower still)
    const gait = useRun.getState();
    // (in the water, the character's swimming pace: shared/logic swimPace, their species' swimming speed or half; at the helm of a water craft, HELM_PACE)
    let step = Math.min(delta, 0.5) * 7 * Math.max(0.05, going.pace ?? (gait.run ? 1 : WALK_FACTOR)) * (afloatRef.current ? HELM_PACE : swimNow() ? useAir.getState().gear?.swim ?? 0.5 : shootSession ? 1 : gait.prone ? PRONE_FACTOR : gait.crouch ? CROUCH_FACTOR : 1);
    const riding = mountTurn && !mounting && facing.current === null && token.current && going.path.length;
    if (riding) {
      const [dx, dy] = [going.path[0].x - feet.current.x, going.path[0].y - feet.current.y];
      if (Math.hypot(dx, dy) > 0.001) {
        const want = Math.atan2(dx, dy);
        mountTurning.current = turnStep(mountTurning.current ?? { yaw: token.current!.rotation.y, rate: 0 }, want, Math.min(delta, 0.1), mountTurn!);
        token.current!.rotation.y = mountTurning.current.yaw;
        step *= turnPace(mountTurning.current, want);
      }
    } else mountTurning.current = null;
    while (step > 0 && going.path.length) {
      const next = going.path[0];
      const [dx, dy] = [next.x - feet.current.x, next.y - feet.current.y];
      const far = Math.hypot(dx, dy);
      if (token.current && far > 0.001 && facing.current === null && !riding) token.current.rotation.y = Math.atan2(dx, dy);
      if (far <= step) {
        feet.current = { ...next };
        going.path.shift();
        step -= far;
        // The join of two parts of a stairwell is crossed by walking onto it: the party goes on into the next flight or landing, no door to open
        const seam = inside?.layout?.assets.find((a) => a.seam && a.to && inside.layout!.x + a.x === next.x && inside.layout!.y + a.y === next.y);
        if (seam && inside) {
          walk.current = null;
          spot.stand(hereId, feet.current.x, feet.current.y);
          onAct?.({ type: "go", areaId: seam.to! });
          return;
        }
        // A loose flagstone gives way under the first foot to step on it
        const trap = inside ? trapsIn(inside, false).find((a) => inside.layout!.x + a.x === next.x && inside.layout!.y + a.y === next.y) : undefined;
        if (trap && inside) {
          walk.current = null;
          spot.stand(hereId, feet.current.x, feet.current.y);
          onAct?.({ type: "trap", areaId: inside.id, id: trap.id });
          return;
        }
      } else {
        feet.current = { x: feet.current.x + (dx / far) * step, y: feet.current.y + (dy / far) * step };
        step = 0;
      }
    }
    if (!going.path.length) {
      walk.current = null;
      spot.stand(hereId, feet.current.x, feet.current.y);
      going.then?.(going.total);
      // Stopping within two squares of a loose flagstone: the game sees whether it is noticed
      if (inside && trapsIn(inside, false).some((a) => Math.max(Math.abs(inside.layout!.x + a.x - feet.current.x), Math.abs(inside.layout!.y + a.y - feet.current.y)) <= 2)) onAct?.({ type: "near", areaId: inside.id });
      // Stopping within two squares of a secret way nobody has found: the game sees whether it is noticed
      for (const room of inside ? [inside] : rooms) {
        const way = room.secretEntry && !room.secretEntry.found ? room.layout?.assets.find((a) => a.kind === "secret") : undefined;
        if (!way) continue;
        const at = inside ? { x: room.layout!.x + way.x, y: room.layout!.y + way.y } : beyond(room.layout!, way);
        if (Math.max(Math.abs(at.x - feet.current.x), Math.abs(at.y - feet.current.y)) <= 2) onAct?.({ type: "near", areaId: room.id });
      }
    }
  });

  // What the people here have to go about their lives with: inside, the opened room's seats,
  // counters and stage; outside, a round about the building for the sentries of the way in
  const lifeApi = useRef<LifeApi | null>(null);
  // (a room's own: the one opened, and in an arena every part of its bowl, the floor and the tiers, which are all in sight of each other)
  const settingOf = (room: Area | null | undefined): Setting | null => {
    const opened = room;
    const l = opened?.layout;
    if (!l) return null;
    const isWayAt = (s: Sq) => l.assets.some((w) => w.side && w.x === s.x && w.y === s.y);
    // (only the squares that are floor: not the curve cut off a round room's corners, nor the open middle of an arena's tier)
    const free = (x: number, y: number) => x >= 0 && y >= 0 && x < l.width && y < l.height && standsAt(l, x, y) && !l.assets.some((a) => !a.side && a.blocks && a.x <= x && x < a.x + a.w && a.y <= y && y < a.y + a.h);
    const spots = (squares: Sq[]) => squares.filter((q) => free(q.x, q.y) && !isWayAt(q));
    const uses = opened!.tags.filter((t) => t.startsWith("use:")).map((t) => t.slice(4));
    return {
      open: free,
      seats: l.assets.filter((a) => a.kind === "furniture" && uses.includes(a.name) && !isCounter(a)).map((a) => {
        const around = spots(aroundSquares(a.x, a.y, a.w, a.h));
        // A Sabacc table: each of its stools, with the free square beside the table that is nearest it (no two stools take one)
        const used = new Set<string>();
        const stools = stoolsOf(a.name, a.w, a.h).flatMap((s) => {
          const [x, y] = [a.x + s.x - 0.5, a.y + s.y - 0.5];
          const spot = around.filter((q) => !used.has(sqKey(q))).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0];
          if (!spot) return [];
          used.add(sqKey(spot));
          return [{ spot, x, y, face: s.face }];
        });
        return { id: a.id, centre: [a.x + a.w / 2, 0, a.y + a.h / 2] as V3, spots: stools.length ? stools.map((s) => s.spot) : around, ...(stools.length ? { stools } : {}) };
      }),
      counters: l.assets.filter(isCounter).map((a) => ({ asset: a, front: spots(counterSides(l, a).front), behind: spots(counterSides(l, a).behind) })),
      stage: l.assets.filter((a) => a.name === "Bandstand").flatMap((a) => Array.from({ length: a.w * a.h }, (_, i) => ({ x: a.x + (i % a.w), y: a.y + Math.floor(i / a.w) }))),
      stageHeight: 0.22,
      round: [{ x: 1, y: 1 }, { x: l.width - 2, y: 1 }, { x: l.width - 2, y: l.height - 2 }, { x: 1, y: l.height - 2 }].map((c) => nearestOpen((x, y) => free(x, y) && !isWayAt({ x, y }), c)),
      watch: { x: Math.floor(l.width / 2), y: Math.floor(l.height / 2) },
      doors: l.assets.filter((a) => a.kind === "door" || a.kind === "exit").map((a) => ({ x: a.x, y: a.y })),
      // An arena's tier: its crowd stands on its floor (a terrace, flat), watching the middle of the pit over the rail
      ...(l.well ? { stands: (q: Sq) => (standsAt(l, q.x, q.y) ? 0 : undefined), pit: { x: l.width / 2 - 0.5, y: l.height / 2 - 0.5 } } : {}),
      talk: talkPlace(world.areas[opened!.parentId ?? ""]?.type ?? "", opened!.name, opened!.occupants.map((o) => o.role)),
      talkers: (a, b) => talkersOf(world, a, b),
      news: newsOf(world, opened!.id),
      scene: chatScene(talkPlace(world.areas[opened!.parentId ?? ""]?.type ?? "", opened!.name, opened!.occupants.map((o) => o.role)), [opened!.name, ...trailOf(world, opened!.id).filter((x) => x.kind === "building" || x.kind === "settlement" || x.kind === "planet").reverse().map((x) => x.name)], useClock.getState().minutes),
    };
  };
  const roomSetting = useMemo(() => settingOf(opened), [opened?.id, world]);
  // In an arena's bowl, the other parts of it: their people are alive too (they cheer, talk), each with its own setting
  const bowl = !!opened && isArenaBowl(opened) && world.areas[opened.parentId ?? ""]?.type === "arena";
  const bowlSettings = useMemo(() => (bowl ? Object.fromEntries(rooms.filter((a) => a !== opened && a.parentId === opened!.parentId && isArenaBowl(a)).map((a) => [a.id, settingOf(a)])) : {}), [opened?.id, world, bowl]);
  const streetSettings = useMemo(() => {
    if (!plan) return [] as { buildingId: string; setting: Setting; people: typeof street.sentries }[];
    return buildings.flatMap((b) => {
      const people = street.sentries.filter((s) => s.buildingId === b.id);
      const front = street.doors[b.id];
      if (!people.length || !front) return [];
      const box = districtPlan?.boxes[b.id] ?? plan;
      const corners = [{ x: box.x - 2, y: box.y - 2 }, { x: box.x + box.width + 1, y: box.y - 2 }, { x: box.x + box.width + 1, y: box.y + box.height + 1 }, { x: box.x - 2, y: box.y + box.height + 1 }].map((c) => nearestOpen(outdoors, c));
      // The round starts at the corner nearest the way in
      const first = corners.reduce((best, c, i) => (apart(c, front.door) < apart(corners[best], front.door) ? i : best), 0);
      const setting: Setting = { open: outdoors, ground: groundY, seats: [], counters: [], stage: [], stageHeight: 0, round: [...corners.slice(first), ...corners.slice(0, first)], watch: { x: front.door.x + front.outward.x * 4, y: front.door.y + front.outward.y * 4 }, doors: [front.door] };
      return [{ buildingId: b.id, setting, people }];
    });
  }, [world, district?.id ?? building.id]);
  const gateOf = (buildingId: string) => rooms.find((a) => a.parentId === buildingId && a.gateway && !formOf(a)) ?? rooms.find((a) => a.parentId === buildingId);
  // People on the street: going out of the door towards the signpost for where they are going,
  // coming in from the one for where they were, between the doors of two buildings of the
  // district, or passing between two other places
  const moving: Mover[] = (world as World & { moving?: Mover[] }).moving ?? [];
  const streetWalkers = useMemo((): Walker[] => {
    if (!plan || opened) return [];
    const buildingOf = (id: string) => trailOf(world, id).find((a) => a.kind === "building")?.id;
    const signTo = (id: string) => {
      const b = buildingOf(id);
      return (b && street.signs.find((sign) => sign.exit.to === b)) || street.signs.find((sign) => sign.exit.via === "leave");
    };
    const doorOf = (id: string): V3 | undefined => {
      const f = street.doors[id];
      return f ? [f.door.x + 0.5, 0, f.door.y + 0.5] : undefined;
    };
    const by = (sign?: { x: number; y: number }): V3 | undefined => (sign ? [sign.x + 1.3, 0, sign.y + 0.5] : undefined);
    return moving.filter((m) => m.kind === "person").flatMap((m) => {
      const [fb, tb] = [buildingOf(m.from), buildingOf(m.to)];
      const [fromHere, toHere] = [!!fb && buildingIds.has(fb), !!tb && buildingIds.has(tb)];
      const ends: [V3 | undefined, V3 | undefined] = fromHere && toHere ? [doorOf(fb!), doorOf(tb!)]
        : fromHere && !toHere ? [doorOf(fb!), by(signTo(m.to))]
        : toHere && !fromHere ? [by(signTo(m.from)), doorOf(tb!)]
        : !fromHere && !toHere && fb && tb ? [by(street.signs.find((sign) => sign.exit.to === fb)), by(street.signs.find((sign) => sign.exit.to === tb))]
        : [undefined, undefined];
      // A blockade stops whoever is going out of the district, or coming into it, at the barricade, where the
      // officers question them
      const crossing = fromHere !== toHere;
      const held = blockade && crossing;
      return ends[0] && ends[1] && ends[0] !== ends[1] ? [{ key: m.id, from: ends[0], to: ends[1], progress: held ? (fromHere ? Math.min(m.progress, 0.8) : 0.08) : m.progress, kind: "person" as const, name: m.name, ...(held ? { note: "Questioned at the blockade" } : {}) }] : [];
    });
  }, [moving, plan, opened, street, blockade]);
  // The search's squads, each where its room is: in front of its building's door (one beside the
  // other), or up on the roof or catwalk it is on
  const squadSpots = useMemo((): SquadSpot[] => {
    if (!plan || opened) return [];
    // The search for the party, and the searches for the people of the settlement who broke the law
    const sources: { squads: Squad[]; label?: string }[] = [];
    const p = world.pursuit;
    // (squads sent from the garrison are in sight from the minute they muster, running to the scene; those with no garrison come when the law does)
    if (p?.squads?.length && minutes < p.searchUntil) {
      const running = p.squads.filter((sq) => sq.to && (sq.from || minutes >= p.arrivesAt));
      const searching = p.squads.filter((sq) => !sq.to && (sq.from || minutes >= p.arrivesAt));
      if (running.length) sources.push({ squads: running, label: "(answering the call)" });
      if (searching.length) sources.push({ squads: searching, label: "(after the party)" });
    }
    for (const i of world.incidents ?? []) if ((i.status === "open" || i.status === "fled") && minutes >= i.arrivesAt && minutes < i.searchUntil && i.squads.length) sources.push({ squads: i.squads, label: `(after ${i.name})` });
    const taken = new Map<string, number>();
    return sources.flatMap(({ squads, label }) => squads.flatMap((squad): SquadSpot[] => {
      const area = world.areas[squad.at];
      const bId = area?.kind === "building" ? area.id : area?.parentId ?? "";
      if (!area || !buildingIds.has(bId)) return [];
      const l = area.layout;
      if (area.kind === "room" && l && openAir(area)) return [{ key: squad.id, squad, label, at: [l.x + l.width / 2, levelY(l), l.y + l.height / 2] }];
      const front = street.doors[bId];
      if (!front) return [];
      const n = taken.get(bId) ?? 0;
      taken.set(bId, n + 1);
      const side = (n % 2 ? 1 : -1) * (1 + Math.floor(n / 2)) * 1.8;
      const spot = nearestOpen(outdoors, { x: Math.round(front.door.x + front.outward.x * 2 + Math.abs(front.outward.y) * side), y: Math.round(front.door.y + front.outward.y * 2 + Math.abs(front.outward.x) * side) });
      return [{ key: squad.id, squad, label, at: [spot.x + 0.5, groundSq(spot.x, spot.y), spot.y + 0.5] }];
    }));
  }, [world, minutes, plan, opened, street, barred]);
  // People about the street of a district, between the doors of its buildings
  const strollFolk = useRef<{ district: string; folk: Occupant[] } | null>(null);
  const strolls = useMemo((): Stroll[] => {
    if (!plan || !districtPlan || buildings.length < 2) return [];
    const doors = buildings.map((b) => street.doors[b.id]?.door).filter((d): d is { x: number; y: number } => !!d);
    if (doors.length < 2) return [];
    const fronts = buildings.map((b) => street.doors[b.id]).filter((d): d is NonNullable<typeof d> => !!d);
    const count = Math.min(8, buildings.length * 2);
    // (the district's own people: each walker is one of them, by name, species and trade, for when they stop to talk; with fewer of them
    // about at this hour than there are walkers, people of the settlement's other districts passing through)
    const peopleOf = (bs: Area[]) => bs.flatMap((b) => childrenOf(world, b.id)).flatMap((r) => r.occupants)
      .filter((o) => isLocal(o) && o.disposition !== "hostile" && !o.captive && !o.disabled && tokenOf(o) === "person")
      .sort((p, q) => unitOf(`${district!.id}|${p.id}`) - unitOf(`${district!.id}|${q.id}`));
    const settlementId = trailOf(world, building.id).find((a) => a.kind === "settlement")?.id;
    // (chosen once for the district: the world changes as the clock goes, and a walker must not turn into someone else on the way)
    const folk = strollFolk.current?.district === district!.id ? strollFolk.current.folk : peopleOf(buildings);
    if (strollFolk.current?.district !== district!.id) {
      if (folk.length < count && settlementId) folk.push(...peopleOf(childrenOf(world, settlementId).filter((a) => a.kind === "building" && !buildings.includes(a))));
      strollFolk.current = { district: district!.id, folk };
    }
    // (every door square, and each beast's hitch once it is given: no beast waits on another's)
    const hitched = new Set(doors.map((d) => `${d.x},${d.y}`));
    const lengthOf = (path: Sq[]) => path.reduce((n, q, k) => n + (k ? Math.hypot(q.x - path[k - 1].x, q.y - path[k - 1].y) : 0), 0);
    const out: Stroll[] = [];
    for (let i = 0; i < count; i++) {
      const a = Math.floor(unitOf(`${district!.id}|stroll|${i}|a`) * doors.length);
      let b = Math.floor(unitOf(`${district!.id}|stroll|${i}|b`) * doors.length);
      if (b === a) b = (b + 1) % doors.length;
      const from = nearestOpen(outdoors, doors[a]);
      const to = nearestOpen(outdoors, doors[b]);
      const path = route(outdoors, from, [to]);
      if (!path || !path.length) continue;
      let full = [from, ...path];
      const salt = `${district!.id}|stroll|${i}`;
      // (nobody walks twice: past the people there are, a walker is nobody in particular and does not stop to talk)
      const who = folk[i];
      // (about one in four rides a beast, on a way long enough to be worth it: it has its errand at each door, interiors/limbs.ts errandAt;
      // the beast goes between its hitches by the two doors)
      let mount = lengthOf(full) >= 5 && unitOf(`${salt}|mount`) < 0.25 ? pickMount(salt) : undefined;
      if (mount) {
        const [ha, hb] = [fronts[a], fronts[b]].map((fr, k) => fr && hitchBy(fr.door, fr.outward, outdoors, hitched, `${salt}|${k}`));
        const ridden = ha && hb ? route(outdoors, ha, [hb]) : null;
        if (ha && hb && ridden?.length) {
          full = [ha, ...ridden];
          hitched.add(`${ha.x},${ha.y}`);
          hitched.add(`${hb.x},${hb.y}`);
        } else mount = undefined;
      }
      const run = lengthOf(full);
      out.push({ key: `stroll-${i}`, path: full, length: run, offset: unitOf(`${salt}|t`) * (mount ? errandLength(run) : run) * 2, mount, doors: [doors[a], doors[b]], who });
    }
    return out;
  }, [world, district?.id ?? building.id, street]);
  // Where the street's talk is, for the model that makes it (relations.ts `chatScene`)
  const streetScene = useMemo(() => chatScene("street", [district?.name ?? "", ...trail.filter((x) => x.kind === "settlement" || x.kind === "planet").reverse().map((x) => x.name)], useClock.getState().minutes), [district?.id, world]);
  // Hostiles who have noticed the party stop and watch it
  const watching = (area: Area | undefined, o: Occupant) => !!area && o.disposition === "hostile" && !!o.hitPoints && !area.allowed && (area.alert ?? (area === inside ? ALERT.confronting : -1)) >= ALERT.questioning;

  // Walk to a square, or up to something that stands on the given squares, then do what was asked
  const active = present && !locked && !duel;
  // Which steps can be taken in the room the party is in, on the building's grid (only a switchback has a rule: shared/logic canStep)
  const stepRule = () => {
    const l = inside?.layout;
    return l?.switchback ? (a: { x: number; y: number }, b: { x: number; y: number }) => canStep(l, { x: a.x - l.x, y: a.y - l.y }, { x: b.x - l.x, y: b.y - l.y }) : undefined;
  };
  const walkTo = (goals: { x: number; y: number }[], then?: (squares: number) => void) => {
    if (!active || useTransit.getState().now || useTable.getState().seated || air.current.mode === "jump" || air.current.mode === "reel" || air.current.mode === "perch") return;
    const from = { x: Math.round(feet.current.x), y: Math.round(feet.current.y) };
    // Loose flagstones have to be stepped on to be felt, so the path is not pulled straight over them
    const traps = inside ? new Set(trapsIn(inside, false).map((t) => `${inside.layout!.x + t.x},${inside.layout!.y + t.y}`)) : undefined;
    // (up a switchback the way is not pulled straight: it would cut across the well from one flight to the other)
    const step = stepRule();
    // (at the helm, to land or a way in: alongside it on the water, then moored there and ashore)
    if (afloatRef.current && !inside && goals.length && !goals.some((g) => open(g.x, g.y))) {
      const landing = goals.flatMap((g) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([dx, dy]) => ({ x: g.x + dx, y: g.y + dy }))).filter((q) => open(q.x, q.y) || (q.x === from.x && q.y === from.y));
      const way = landing.length ? route(open, from, landing) : null;
      if (!way) return void onAct?.({ type: "note", text: "The craft cannot come alongside there." });
      walk.current = { path: way, total: way.length, then: () => { moor({ x: Math.round(feet.current.x), y: Math.round(feet.current.y) }); walkTo(goals, then); } };
      return;
    }
    const path = route(open, from, goals.filter((g) => open(g.x, g.y) || (g.x === from.x && g.y === from.y)), step ? undefined : { keep: traps }, step);
    if (!path) onAct?.({ type: "note", text: gangRing.length ? "The gang bars the way out of the alley." : "There is no way through to there." });
    else walk.current = { path, then, total: path.length };
  };
  // A step the way a stick or key points, queued into the walk (so that flagstones, secret ways and arrivals all still happen): the
  // eight directions of the grid (nearest the push first), a diagonal only past two open squares, a blocked one slid along a
  // wall; the rules are in interiors/stick.ts `stickWalk`
  const stepToward = (dx: number, dz: number, speed = 1) => {
    if (!active || useTransit.getState().now || useTable.getState().seated) return;
    const A = air.current;
    // (a push of nothing is the stick or the keys let go: what they were walking ends there, where the party stands)
    if (Math.hypot(dx, dz) < 1e-6) {
      if (walk.current?.driven && (A.mode === "ground" || A.mode === "perch" || A.mode === "fly")) {
        walk.current = null;
        spot.stand(hereId, feet.current.x, feet.current.y);
      }
      return;
    }
    pushAt.current = { t: performance.now(), dx, dz };
    stance.movedAt = pushAt.current.t;
    if (A.mode === "jump" || A.mode === "reel") return;
    // Under a running pack the party flies over what stands low, at the pack's pace
    const gear = useAir.getState().gear;
    const flying = A.mode === "fly";
    // (in a fight the party's pace is what its buffs and states make it: interiors/aim.ts stance.pace)
    walk.current = stickWalk(walk.current, feet.current, dx, dz, speed * (flying && gear?.fly ? flightOf(gear.fly.feet).pace : 1) * Math.max(0.05, stance.pace), A.mode === "perch" ? perchPass : flying ? airPassable : open, stepRule());
  };
  // Sitting down at a card table: walk to the square beside the chosen stool, sit on it, ask the table's patrons to fill the other stools, and
  // hand Play the people who sit there (it opens the game); standing up is Play's `useTable.stand()`
  useEffect(() => {
    const at = useTable.getState().at;
    if (!at || !inside || inside.id !== at.areaId || !inside.layout) return;
    const l = inside.layout;
    const stool = roomSetting?.seats.find((s) => s.id === at.assetId)?.stools?.[at.stool];
    if (!stool) return void useTable.getState().stand();
    const name = l.assets.find((a) => a.id === at.assetId)?.name ?? "Sabacc table";
    const go = () => {
      sit.current = { k: 0, x: l.x + stool.x, y: l.y + stool.y, face: stool.face };
      useTable.getState().arrived();
      lifeApi.current?.recruit(at.assetId, 2);
      // (a moment for those asked to cross the room)
      setTimeout(() => {
        if (useTable.getState().at?.assetId !== at.assetId) return;
        const info = lifeApi.current?.table(at.assetId);
        onAct?.({ type: "table", areaId: inside.id, id: at.assetId, name, players: info?.players ?? [], croupier: info?.dealer });
      }, 2400);
    };
    const goal = { x: l.x + stool.spot.x, y: l.y + stool.spot.y };
    if (apart(squareOf(feet.current), goal) === 0) go();
    else {
      walkTo([goal], go);
      if (!walk.current) go();
    }
  }, [table?.assetId, table?.stool]);
  // The table a game is being played on (Games/cards.tsx useBoard): the house's own where the party sits at one, else a folding one set up on the open
  // square before them. Its top's middle (this scene's coordinates), its radius, how high the top is if it is drawn here, and the way to each seat, the
  // party's first
  const playing = useBoard((s) => !!s.view);
  const board = useMemo(() => {
    if (!playing || !active || shootSession) return null;
    const floor = heightNow();
    const seat = table && inside?.layout ? roomSetting?.seats.find((s) => s.id === table.assetId) : undefined;
    const asset = seat && inside!.layout!.assets.find((a) => a.id === table!.assetId);
    if (table && seat?.stools && asset) {
      const l = inside!.layout!;
      const info = lifeApi.current?.table(table.assetId);
      const order = [table.stool, ...(info?.players ?? []).map((p) => p.stool), ...(info?.free ?? []).filter((i) => i !== table.stool)];
      return { at: [l.x + seat.centre[0] - cx, floor + 0.575, l.y + seat.centre[2] - cz] as V3, r: Math.min(asset.w, asset.h) * 0.42, stand: undefined, ways: order.map((i) => Math.atan2(seat.stools![i].x + 0.5 - seat.centre[0], seat.stools![i].y + 0.5 - seat.centre[2])) };
    }
    const at = { x: Math.round(feet.current.x), y: Math.round(feet.current.y) };
    const yaw = facing.current ?? 0;
    const spot = ring(at).filter((q) => open(q.x, q.y) && !claimedBy(q)).sort((p, q) => Math.cos(Math.atan2(q.x - at.x, q.y - at.y) - yaw) - Math.cos(Math.atan2(p.x - at.x, p.y - at.y) - yaw))[0] ?? { x: at.x + Math.round(Math.sin(yaw)), y: at.y + Math.round(Math.cos(yaw)) };
    const way = Math.atan2(at.x - spot.x, at.y - spot.y);
    facing.current = way + Math.PI;
    return { at: [spot.x + 0.5 - cx, floor + 0.6, spot.y + 0.5 - cz] as V3, r: 0.46, stand: 0.6, ways: [way, way + Math.PI] };
  }, [playing, active, !!shootSession, table?.assetId, table?.stool, hereId]);
  // Leaving the room stands the party up from the table
  useEffect(() => () => { if (useTable.getState().at) useTable.getState().stand(); }, [hereId]);
  // Which way to look on starting the eye views: into the room if the party has only just come in by a way (not at the door they came through),
  // else the way the figure faces
  const startYaw = () => {
    const l = inside?.layout;
    const rest = token.current?.rotation.y ?? 0;
    if (!l || Math.hypot(feet.current.x - entry.x, feet.current.y - entry.y) > 0.5) return rest;
    const near = l.assets.filter((a) => a.side && (a.kind === "door" || a.kind === "exit" || a.kind === "secret")).sort((a, b) => Math.hypot(a.x + l.x - feet.current.x, a.y + l.y - feet.current.y) - Math.hypot(b.x + l.x - feet.current.x, b.y + l.y - feet.current.y))[0];
    if (!near || Math.hypot(near.x + l.x - feet.current.x, near.y + l.y - feet.current.y) > 3) return rest;
    return { w: Math.PI / 2, e: -Math.PI / 2, n: 0, s: Math.PI }[near.side!];
  };
  const around = aroundSquares;

  // Call whoever serves at a counter over: the party goes up to the near side of it and they come
  // to the other side, so the two talk across it
  const callOver = (counterId: string) => {
    const l = inside?.layout;
    const counter = roomSetting?.counters.find((c) => c.asset.id === counterId);
    const staff = lifeApi.current?.servedBy(counterId);
    if (!l || !counter) return;
    if (!staff) return onAct?.({ type: "note", text: `Nobody is serving at the ${counter.asset.name.toLowerCase()} just now.` });
    const here = { x: Math.round(feet.current.x) - l.x, y: Math.round(feet.current.y) - l.y };
    const close = counter.front.some((f) => apart(f, here) <= 1) ? [here] : counter.front;
    walkTo(close.map((f) => ({ x: l.x + f.x, y: l.y + f.y })), () => {
      const near = { x: Math.round(feet.current.x) - l.x, y: Math.round(feet.current.y) - l.y };
      lifeApi.current?.summon(counterId, near, () => onAct?.({ type: "occupant", id: staff.id }));
    });
  };
  const lastTap = useRef<{ id: string; at: number; note?: ReturnType<typeof setTimeout> }>({ id: "", at: 0 });
  // Someone in the room was tapped: staff are called over to their counter, anyone else walked up to
  const tapPerson = (p: { occupant: Occupant; at: Sq; counter?: string }) => {
    const l = inside?.layout;
    if (!l) return;
    if (p.counter) return callOver(p.counter);
    walkTo(around(l.x + p.at.x, l.y + p.at.y), () => onAct?.({ type: "occupant", id: p.occupant.id }));
  };

  // Something in the room the party is in was tapped
  const actOn = (a: RoomAsset) => {
    const l = inside!.layout!;
    if (a.kind === "furniture" && a.ref?.startsWith("station:")) walkTo(around(l.x + a.x, l.y + a.y, a.w, a.h), () => onAct?.({ type: "station", id: a.ref!.slice(8) }));
    // A Sabacc table: the party takes the free stool nearest it (never the dealer's), and sits; Play opens the game once it has
    else if (a.kind === "furniture" && /sabacc/i.test(a.name) && lifeApi.current && !useTable.getState().at) {
      const info = lifeApi.current.table(a.id);
      const stools = roomSetting?.seats.find((s) => s.id === a.id)?.stools ?? [];
      const me = squareOf(feet.current);
      const free = info.free.filter((i) => i > 0 || !info.dealer).sort((p, q) => apart({ x: l.x + stools[p].spot.x, y: l.y + stools[p].spot.y }, me) - apart({ x: l.x + stools[q].spot.x, y: l.y + stools[q].spot.y }, me));
      if (!free.length) onAct?.({ type: "note", text: "Every stool at the table is taken. Wait for a seat." });
      else useTable.getState().sit({ areaId: inside!.id, assetId: a.id, stool: free[0] });
    }
    else if (a.kind === "furniture" && useKindOf(a.name)) walkTo(around(l.x + a.x, l.y + a.y, a.w, a.h), () => onAct?.({ type: "use", areaId: inside!.id, id: a.id, name: a.name }));
    else if (isCounter(a)) {
      // A double tap on a counter calls whoever serves there; a tap only says who that is
      // The note waits to see whether a second tap follows: on a phone it would cover the counter
      const now = tapTime();
      const again = lastTap.current.id === a.id && now - lastTap.current.at < 500;
      clearTimeout(lastTap.current.note);
      lastTap.current = { id: a.id, at: again ? 0 : now };
      const staff = lifeApi.current?.servedBy(a.id);
      if (again) callOver(a.id);
      else lastTap.current.note = setTimeout(() => onAct?.({ type: "note", text: staff ? `${a.name}: ${staff.name} serves here. Double tap it to call them over.` : a.name }), 500);
    } else if (a.kind === "window") walkTo([{ x: l.x + a.x, y: l.y + a.y }], () => onAct?.({ type: "window", areaId: inside!.id, id: a.id, outside: false }));
    // Stairs nobody can stand on are taken from their foot (or from beside them), stairs that can be stood on where they are
    else if (a.kind === "stairs") {
      const goals = stairsGoals(a, (x, y) => open(l.x + x, l.y + y)).map((q) => ({ x: l.x + q.x, y: l.y + q.y }));
      walkTo(goals, () => a.to && onAct?.({ type: "go", areaId: a.to }));
    }
    else if (a.side) walkTo([{ x: l.x + a.x, y: l.y + a.y }], () => a.to && onAct?.({ type: "go", areaId: a.to, secret: a.kind === "secret" }));
    else if (a.kind === "loot" && a.ref) walkTo(around(l.x + a.x, l.y + a.y), () => onAct?.({ type: "loot", id: a.ref! }));
    else if (a.kind === "ship" && a.ref && bayBerth(inside!, a, based[inside!.id], minuteNow()).visitor) {
      const berth = bayBerth(inside!, a, based[inside!.id], minuteNow());
      onAct?.({ type: "note", text: berth.ship ? `The ${berth.ship.name}, a visiting ${berth.ship.role}: in for a few hours, its crew aboard. It is not for sale.` : `${a.name}: free for a ship that puts down.` });
    } else if (a.kind === "ship" && a.ref && !bayBerth(inside!, a, based[inside!.id], minuteNow()).ship) onAct?.({ type: "note", text: `${a.name}'s berth: the ship is away on a voyage and will be back.` });
    else if (a.kind === "ship" && a.ref) walkTo(around(l.x + a.x, l.y + a.y, a.w, a.h), () => onAct?.({ type: "ship", id: a.ref! }));
    // Any other piece: a card that says what it is (and moves it with the Force, for one who can)
    else if (a.kind === "furniture") onAct?.({ type: "use", areaId: inside!.id, id: a.id, name: a.name });
    else onAct?.({ type: "note", text: a.name });
  };
  // Something in an outside wall was tapped from the street
  const actOutside = (room: Area, a: RoomAsset) => {
    const at = [beyond(room.layout!, a)];
    if (a.kind === "window") walkTo(at, () => onAct?.({ type: "window", areaId: room.id, id: a.id, outside: true }));
    else if (a.kind === "exit" || a.kind === "secret") walkTo(at, (squares) => {
      // Going in at the place a person in need was to be taken to, with them close behind, is taking them there
      const them = enc?.kind === "help" && enc.phase === "follow" && enc.target === room.parentId ? folkAt.current[enc.id] : undefined;
      const delivered = !!them && Math.hypot(them.x - feet.current.x, them.y - feet.current.y) <= 40;
      if (delivered) onAct?.({ type: "encounter", step: "delivered" });
      setTimeout(() => onAct?.({ type: "go", areaId: room.id, secret: a.kind === "secret", squares }), delivered ? 120 : 0);
    });
    else onAct?.({ type: "note", text: `${a.name}: a passage between two parts of the building.` });
  };
  const wayColor = (a: RoomAsset) =>
    (a.kind === "door" && world.paths.find((p) => p.id === a.ref)?.locked) || (a.kind === "window" && a.pane?.latch === "locked" && !a.pane.broken) ? WAY_COLORS.locked
    : WAY_COLORS[a.kind as keyof typeof WAY_COLORS] ?? WAY_COLORS.door;
  const wayLabel = (a: RoomAsset) => {
    if (a.kind === "window") return undefined;
    const lock = a.kind === "door" ? world.paths.find((p) => p.id === a.ref)?.locked : undefined;
    return `${a.kind === "door" ? world.areas[a.to ?? ""]?.name ?? a.name : a.kind === "exit" ? "Outside" : a.name}${lock ? ` (locked, DC ${lock})` : ""}`;
  };

  // The camera looks at the opened room, at the party when it is out of doors, else at the building
  const focus: V3 = duelist && duel ? [(duelist.x ?? 0) + 0.5 - cx, duelHigh(duelist.z, (duelist.x ?? 0) + 0.5, (duelist.y ?? 0) + 0.5), (duelist.y ?? 0) + 0.5 - cz] : opened?.layout ? [opened.layout.x + opened.layout.width / 2 - cx, levelY(opened.layout) + rise(opened.layout) / 2, opened.layout.y + opened.layout.height / 2 - cz] : outside && planned ? [standing.x + 0.5 - cx, groundSq(standing.x, standing.y), standing.y + 0.5 - cz] : [0, 0, 0];
  // The ground hides a cellar: it is taken away while one is looked into
  const underground = !!opened?.layout && (opened.layout.level ?? 0) < 0;
  // (inside a building on the rolling land, the ground is let down to its floor under the whole of its box: where the land is higher outside, the bank it makes
  // against the walls would show inside its rooms; from the street the walls hide it, and the ground meets them where the land does)
  const sunkBox = opened?.layout && !openAir(opened) && (opened.layout.level ?? 0) >= 0 && opened.layout.base !== undefined ? districtPlan?.boxes[opened.parentId ?? ""] : undefined;
  const sunkUnder = useMemo(() => (sunkBox && opened?.layout ? [{ x: sunkBox.x, y: sunkBox.y, width: sunkBox.width, height: sunkBox.height, h: opened.layout.base ?? 0 }] : undefined), [sunkBox, opened?.layout?.base]);
  const reach = duel ? 22 : opened?.layout ? Math.max(opened.layout.width, opened.layout.height) * 1.1 + 6 : outside && planned ? 17 : plan ? Math.max(plan.width, plan.height) * 0.9 + 12 : 22;
  const floor = floorOf((opened ? world.areas[opened.parentId ?? ""] : me)?.type ?? building.type);
  // The rooms that have a roof of their own over them (a platform to climb to, shown on top of them)
  const roofed = new Set<string>();
  for (const room of rooms) {
    if (formOf(room) !== "roof" || !room.layout) continue;
    const under = rooms.find((o) => o !== room && o.layout && !formOf(o) && o.layout.x === room.layout!.x && o.layout.y === room.layout!.y && o.layout.width === room.layout!.width && o.layout.height === room.layout!.height && (o.layout.level ?? 0) + 1 === room.layout!.level);
    if (under) roofed.add(under.id);
  }
  // A stairwell stood in (interiors/architecture.ts wellLook; 2026-11-29, the user: "Textures are appearing between landings and stairs in stairwells, this is
  // WRONG"): the parts of it round the one stood in are drawn open, as rooms, the parts under them as one block a stack, and those over it not at all. (A round
  // tower's stairwell outside it is open to the sky and drawn open already.)
  const wellTag = opened?.layout && !openAir(opened) ? opened.tags.find((t) => t.startsWith("block:")) : undefined;
  const wellOf = (room: Area) => /^(stairs|corridor)$/.test(formOf(room) ?? "") && !!room.layout;
  const well: Map<string, WellLook> | null = wellTag && opened && wellOf(opened)
    ? wellLook(rooms.filter((r) => r.tags.includes(wellTag) && wellOf(r)).map((r) => ({ id: r.id, level: r.layout!.level ?? 0, flight: formOf(r) === "stairs", x: r.layout!.x, y: r.layout!.y, width: r.layout!.width, height: r.layout!.height })), opened.id)
    : null;
  // (any flight of a stairwell, seen from wherever: whether another flight stands under it and over it on its stack, for its treads and the wall between its flights)
  const stackOf = (room: Area): { slab: boolean; capped: boolean } => {
    const tag = formOf(room) === "stairs" ? room.tags.find((t) => t.startsWith("block:")) : undefined;
    const l = room.layout;
    if (!tag || !l) return { slab: false, capped: false };
    const on = (d: number) => rooms.some((o) => o !== room && o.layout && formOf(o) === "stairs" && o.tags.includes(tag) && sameFootprint(o.layout, l) && (o.layout.level ?? 0) === (l.level ?? 0) + d);
    return { slab: on(-1), capped: on(1) };
  };
  const sizeOfGround = Math.max(240, ground.w + 80, ground.h + 80);
  // The ground round the building: a textured plane where the world has one (siteAssets groundTexture), else the plain colour
  // (a ship's inside has no ground round it: the dark of the hull's skin, not the sand of the field it stands on)
  const hullDark = building.type === "starship";
  const groundTex = hullDark ? undefined : groundTexture(biome, building.type, GROUND[biome] ?? "#1c222b");
  // (the textured plane runs past the ground that can be walked on, so a tap beyond it walks nowhere)
  const walkHere = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const x = Math.floor(e.point.x + cx), y = Math.floor(e.point.z + cz);
    if (e.delta <= 8 && ((x >= ground.x && y >= ground.y && x < ground.x + ground.w && y < ground.y + ground.h) || (afloatRef.current && wetAt(x, y)))) {
      if (placing) placeAt(x, y);
      else walkTo([{ x, y }]);
    }
  };
  // The look of the building's walls by the world it stands on (models.tsx styleOf)
  const style = styleOf(wall === STEEL ? "station" : biome, building.type);
  // (what stands on its roof and frames its ways in: interiors/architecture.ts)
  const family = familyOf(wall === STEEL ? "station" : biome, building.type);
  // (and the modular kit's pack for this world and kind of building: interiors/modular.ts; its textures, roof props, door awnings and cornices)
  const pack = extPackOf(family, wall === STEEL ? "station" : biome, building.type);
  // How far each outside corner of a room is rounded (north-west, north-east, south-east, south-
  // west): a corner another room touches at the same height stays square, and so does one with a
  // door or window in the wall beside it (it is cut back to the nearest one)
  const radiiOf = (room: Area, most = style.corner): [number, number, number, number] => {
    const l = room.layout;
    // A round or oval room is drawn as its planned curve (shared/logic/footprint.ts), whatever touches it
    if (l?.shape) return shapeRadii(l.shape, l.width, l.height);
    if (!l || most <= 0) return [0, 0, 0, 0];
    const lv = l.level ?? 0;
    const top = lv + 1 + (l.climb?.levels ?? 0);
    const others = rooms.filter((o) => o !== room && o.layout && formOf(o) !== "gallery" && (o.layout.level ?? 0) < top && lv < (o.layout.level ?? 0) + 1 + (o.layout.climb?.levels ?? 0));
    const taken = (x: number, y: number) => others.some((o) => x >= o.layout!.x && x < o.layout!.x + o.layout!.width && y >= o.layout!.y && y < o.layout!.y + o.layout!.height);
    const ways = l.assets.filter((a) => a.side);
    const cap = Math.min(most, l.width / 2.5, l.height / 2.5);
    const corner = (cells: [number, number][], limits: number[]) => (cells.some(([x, y]) => taken(x, y)) ? 0 : Math.max(0, Math.min(cap, ...limits)));
    const { x, y, width: w, height: h } = l;
    const along = (side: string, f: (a: RoomAsset) => number) => ways.filter((a) => a.side === side).map(f);
    return [
      corner([[x - 1, y - 1], [x - 1, y], [x, y - 1]], [...along("n", (a) => a.x), ...along("w", (a) => a.y)]),
      corner([[x + w, y - 1], [x + w, y], [x + w - 1, y - 1]], [...along("n", (a) => w - a.x - 1), ...along("e", (a) => a.y)]),
      corner([[x + w, y + h], [x + w, y + h - 1], [x + w - 1, y + h]], [...along("s", (a) => w - a.x - 1), ...along("e", (a) => h - a.y - 1)]),
      corner([[x - 1, y + h], [x - 1, y + h - 1], [x, y + h]], [...along("s", (a) => a.x), ...along("w", (a) => h - a.y - 1)]),
    ];
  };
  // Inside a room the curve is kept small, so that the corner square stays a square to stand on
  const insideRadii = (room: Area) => (room.layout?.shape ? radiiOf(room) : radiiOf(room).map((r) => Math.min(r, 1.1))) as [number, number, number, number];
  // The room whose walls a roof or a gallery shares (2026-10-27): the roof's is the room under it (same footprint), the gallery's its host
  const roofUnder = (l: RoomLayout) => rooms.find((o) => roofed.has(o.id) && o.layout!.x === l.x && o.layout!.y === l.y && o.layout!.width === l.width && o.layout!.height === l.height);
  // (a ship's rooms are furnished and walled from its maker's kit, the tag `kit:` its building has)
  const kit = building.type === "starship" ? building.tags.find((t) => t.startsWith("kit:"))?.slice(4) : undefined;
  const likeOf = (room: Area): { buildingType: string; roomName: string; kit?: string } | undefined => {
    const f = formOf(room);
    const from = f === "gallery" ? rooms.find((r) => room.tags.includes(`host:${r.id}`)) : f === "roof" && room.layout ? roofUnder(room.layout) : undefined;
    return from ? { buildingType: building.type, roomName: from.name, kit } : undefined;
  };

  // The ground under the figures' feet (models.tsx GroundContext): on a flight of stairs the tread a foot is on, on open ground its slope
  const feetGround = useRef<((x: number, z: number, stepped: boolean) => number) | null>(null);
  feetGround.current = (x, z, stepped) => {
    const l = inside?.layout;
    const [px, py] = [x + cx, z + cz];
    return l && stepped ? levelY(l) + treadAt(l, px - l.x, py - l.y, formOf(inside!)) * rise(l) : shootFloor(px, py);
  };
  return (
    <GroundContext.Provider value={feetGround}>
      <group position={[-cx, 0, -cz]}>
        {/* The earth round a cellar being looked into (under the lowest part of a stairwell drawn open from it) */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, Math.min(levelY(opened?.layout), ...rooms.filter((r) => well?.get(r.id)?.draw === "open").map((r) => levelY(r.layout))) - 0.22, cz]} visible={underground}>
          <planeGeometry args={[sizeOfGround, sizeOfGround]} />
          <meshBasicMaterial color="#14100c" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.06, cz]} visible={!underground && !groundTex}>
          <planeGeometry args={[sizeOfGround, sizeOfGround]} />
          <meshBasicMaterial color={hullDark ? "#06080b" : GROUND[biome] ?? "#1c222b"} />
        </mesh>
        {/* The ground round the building: a tap walks there. The textured plane covers the whole of the ground, so no dark rim shows round it */}
        {water === "sea" ? (
          <group visible={!underground}>
            <Sea at={[cx, SEA_Y, cz]} size={sizeOfGround} lite={tier === "lite"} onTap={tappable ? walkHere : undefined} />
            {deck && <Decks deck={deck} boxes={districtPlan ? buildings.map((b) => districtPlan.boxes[b.id]).filter(Boolean) : []} lite={tier === "lite"} onTap={tappable ? walkHere : undefined} />}
            <FishSchools ground={ground} depth={SEA_Y - 0.45} count={4} lite={tier === "lite"} />
            <SeaBeasts ground={ground} under={false} feet={feet} exposed={() => swimNow() && !afloatRef.current} onCome={(name) => onAct?.({ type: "seaBeast", name, step: "coming" })} onReach={active ? (name) => onAct?.({ type: "seaBeast", name, step: "reached" }) : undefined} />
          </group>
        ) : water === "under" ? (
          <group visible={!underground}>
            <GroundSurface set="dense_sand" tint={new THREE.Color("#8fc0b4")} parallax={groundTex?.parallax ?? 0.03} w={sizeOfGround} h={sizeOfGround} at={[cx, -0.02, cz]} onTap={tappable ? walkHere : undefined} />
            <UnderSea boxes={districtPlan ? buildings.map((b) => districtPlan.boxes[b.id]).filter(Boolean) : []} ground={ground} lite={tier === "lite"} />
            <FishSchools ground={ground} depth={2.6} count={7} lite={tier === "lite"} round />
            <SeaBeasts ground={ground} under feet={feet} exposed={() => swimNow() && !afloatRef.current} onCome={(name) => onAct?.({ type: "seaBeast", name, step: "coming" })} onReach={active ? (name) => onAct?.({ type: "seaBeast", name, step: "reached" }) : undefined} />
          </group>
        ) : groundTex ? (
          <group visible={!underground}>
            <GroundSurface set={groundTex.set} tint={groundTex.tint} parallax={groundTex.parallax} w={reliefGround?.size ?? sizeOfGround} h={reliefGround?.size ?? sizeOfGround} at={reliefGround ? [reliefGround.cx, -0.02, reliefGround.cz] : [cx, -0.02, cz]} onTap={tappable ? walkHere : undefined} relief={reliefGround ? { ground: reliefGround, ...reliefSets(biome), flat: sunkUnder } : null} />
            {/* Under an open sky the ground goes on, plainly, to the horizon's haze */}
            {/* (a land of hills and valleys where the biome has them: client/src/components/Map/terrain.tsx; level under the place, rising away from it;
                let down under the place where its own ground has hollows, so that it does not show through them) */}
            {look && (terrainStyleOf(biome).relief >= 20 ? <ReliefGround biome={biome} seed={look.seed} inner={sizeOfGround / 2} at={[cx, -0.1, cz]} set={groundTex.set} tint={groundTex.tint} dip={reliefGround ? Math.max(0, -reliefGround.lowest) + 0.15 : 0} /> : <FarGround set={groundTex.set} tint={groundTex.tint} size={1000} at={[cx, -0.05, cz]} />)}
          </group>
        ) : (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.02, cz]} visible={!underground} receiveShadow onClick={tappable ? walkHere : undefined}>
            <planeGeometry args={[ground.w, ground.h]} />
            <meshLambertMaterial color={hullDark ? "#0b0e13" : new THREE.Color(GROUND[biome] ?? "#1c222b").multiplyScalar(1.5)} />
          </mesh>
        )}
        {/* (on a textured ground nothing is laid under a building: its dark patch was a fixed fake shadow, there by night and pointing
            nowhere; the sun and the lamps cast the real ones) */}
        {districtPlan && !groundTex && buildings.map((b) => {
          const box = districtPlan.boxes[b.id];
          return box ? (
            <mesh key={`lot-${b.id}`} rotation={[-Math.PI / 2, 0, 0]} position={[box.x + box.width / 2, -0.005, box.y + box.height / 2]} visible={!underground && water !== "sea"} raycast={() => null}>
              <planeGeometry args={[box.width + 1, box.height + 1]} />
              <meshLambertMaterial color={new THREE.Color(GROUND[biome] ?? "#1c222b").multiplyScalar(0.9)} />
            </mesh>
          ) : null;
        })}

        {/* A ship's hull round its decks, from the kit's outline (shipModels.tsx HullOutline; nothing where the hull is not measured) */}
        {hullDark && <HullOutline name={building.tags.find((t) => t.startsWith("hull:"))?.slice(5)} make={shipMakeOf(kit)} upTo={opened?.layout?.level ?? 0} levelH={LEVEL_H} dropped={building.tags.find((t) => t.startsWith("dropped:"))?.slice(8).split(",").map(Number)} />}
        {!planned && (
          <group position={[cx, 0, cz]} onClick={(e) => tapPlace(e, building.id)}>
            <group scale={2.4}><BuildingModel type={building.type} wall={wall} /></group>
            <Label at={[0, 8, 0]} size={0.8}>{rooms.length ? building.name : `${building.name} (nobody has been inside)`}</Label>
          </group>
        )}

        {/* The lit windows' light on the street (the nearest few: real lights) */}
        {planned && !opened && night && (
          <WindowLights
            feet={feet}
            windows={rooms.flatMap((room) => {
              const l = room.layout;
              if (!l || formOf(room) || (l.level ?? 0) < 0 || !lit(room)) return [];
              return l.assets.filter((a) => a.kind === "window" && a.side).map((a) => {
                const p = wayPlace(outline(l.width, l.height, radiiOf(room)), l.width, l.height, a);
                return { id: `${room.id}/${a.id}`, x: l.x + p.at[0], y: l.y + p.at[1], lift: levelY(l), out: (a.side === "n" ? [0, -1] : a.side === "s" ? [0, 1] : a.side === "w" ? [-1, 0] : [1, 0]) as [number, number] };
              });
            })}
          />
        )}
        {/* A tree or stilt village's decks under its rooms, its bridges, the ladder down from its ways in (siteAssets.tsx CanopyDeck) */}
        {planned && rooms.map((room) => {
          const l = room.layout;
          const kind = canopyAt.get(room.parentId ?? "");
          if (!l || !kind || !l.aloft || (l.level ?? 0) !== 0) return null;
          // (the deck or bridge the party is on is drawn by its RoomShell, the same way)
          if (room === opened && formOf(room)) return null;
          const ways = l.assets.filter((a) => a.kind === "exit" && a.side);
          return (
            <group key={`canopy-${room.id}`} position={[l.x, l.aloft + (l.base ?? 0), l.y]} onClick={reveal && formOf(room) ? (e) => tapPlace(e, room.id) : undefined}>
              {/* (a hut's deck and the rope bridges between huts, shared/logic planDistrict "Rope bridges", are drawn as they are from on them: RoomShell `canopy`) */}
              {formOf(room) === "corridor" || formOf(room) === "walkway" ? <CanopyBridge w={l.width} d={l.height} kind={kind} biome={biome} />
                : formOf(room) === "balcony" ? <CanopyPlatform w={l.width} d={l.height} open={canopyRails(l)} aloft={l.aloft} kind={kind} biome={biome} />
                : <CanopyDeck w={l.width} d={l.height} round={!!l.shape} aloft={l.aloft} kind={kind} biome={biome} seed={hue(room.id)}
                    clear={rooms.filter((o) => o !== room && o.parentId === room.parentId && o.layout && !sameFootprint(o.layout, l)).map((o) => ({ x0: o.layout!.x - l.x, y0: o.layout!.y - l.y, x1: o.layout!.x + o.layout!.width - l.x, y1: o.layout!.y + o.layout!.height - l.y }))} />}
              {ways.map((a) => {
                const out: [number, number] = a.side === "n" ? [0, -1] : a.side === "s" ? [0, 1] : a.side === "w" ? [-1, 0] : [1, 0];
                const at: [number, number] = a.side === "n" ? [a.x + 0.5, 0] : a.side === "s" ? [a.x + 0.5, l.height] : a.side === "w" ? [0, a.y + 0.5] : [l.width, a.y + 0.5];
                return <CanopyLadder key={a.id} at={at} out={out} aloft={l.aloft!} biome={biome} />;
              })}
            </group>
          );
        })}
        {planned && rooms.map((room) => {
          const l = room.layout!;
          // Inside a building the others of its district are not drawn: nobody looks at them from
          // there, and a district is a lot to draw (on a roof, on a catwalk or in the street it is all in sight)
          // (from a roof, a catwalk or a mezzanine the street and the buildings round it are in sight, so they stay)
          if (opened && !openAir(opened) && formOf(opened) !== "gallery" && districtPlan && room.parentId !== opened.parentId) return null;
          if (room === opened) {
            return (
              <group key={room.id} position={[l.x, levelY(l), l.y]}>
                <RoomShell
                  plan={l}
                  corners={formOf(room) || openAir(room) ? undefined : insideRadii(room)}
                  style={style}
                  mood={(formOf(room) && building.type !== "cave") || openAir(room) ? undefined : { buildingType: building.type, roomName: room.name, biome, kit }}
                  shipKit={kit}
                  biome={biome}
                  like={likeOf(room)}
                  width={l.width}
                  height={l.height}
                  assets={shown}
                  floor={floor}
                  wall={wall}
                  ships={room.ships}
                  bay={{ room, based: based[room.id] }}
                  fullWalls={viewing}
                  railing={railingOf(room, rooms)}
                  meets={meetsOf(room, rooms)}
                  tallWalls={!!l.tall}
                  floorless={well?.get(room.id)?.floor === false}
                  {...stackOf(room)}
                  ceiling={viewing && !openAir(room) && !bowl && !room.layout?.tube}
                  hangarDoor={l.roof === "hangar" ? () => bayDoor(room, based[room.id], minuteNow()) : undefined}
                  canopy={canopyAt.get(room.parentId ?? "")}
                  lightKey={`${world.seed}:${room.id}`}
                  // (a hangar is as high inside as it stands outside, its ceiling at its roof: hangarStoreys)
                  wallHeight={bowl && !l.well && viewing ? LEVEL_H : l.roof && viewing ? LEVEL_H * Math.max(l.tall ? 2 : 1, hangarStoreys(room)) - 0.2 : undefined}
                  looted={(a) => { const c = room.loot.find((c) => c.id === a.ref); return !!c && (c.node ? nodeAt(c.node, minutes).charges === 0 : !!c.looted); }}
                  nodeOf={(a) => room.loot.find((c) => c.id === a.ref)?.node}
                  wayColor={wayColor}
                  wayLabel={wayLabel}
                  onFloor={inside ? (x, y) => (placing ? placeAt(l.x + x, l.y + y) : walkTo([{ x: l.x + x, y: l.y + y }])) : undefined}
                  onAsset={inside ? actOn : undefined}
                >
                  {!l.well && /^arena floor$/i.test(room.name) && world.areas[room.parentId ?? ""]?.type === "arena" && <PitBout arena={room.parentId!} width={l.width} height={l.height} />}
                  {roomSetting && !duel && (
                    <Life
                      people={[
                        ...shown.filter((a) => a.kind === "npc").map((a) => ({ key: a.id, occupant: room.occupants.find((o) => o.id === a.ref)!, at: { x: a.x, y: a.y } as Sq | null })),
                        // Someone whose day brings them here from elsewhere takes a free seat
                        ...room.occupants.filter((o) => !l.assets.some((a) => a.kind === "npc" && a.ref === o.id)).map((o) => ({ key: `v-${o.id}`, occupant: o, at: null })),
                      ]}
                      setting={roomSetting}
                      party={() => (inside ? { x: Math.round(feet.current.x) - l.x, y: Math.round(feet.current.y) - l.y } : null)}
                      origin={{ x: l.x, y: l.y }}
                      fighting={fighting} frozen={(o) => watching(inside ?? undefined, o) || !!o.captive || !!o.disabled}
                      onTap={inside ? tapPerson : undefined}
                      api={lifeApi}
                      record={!!inside}
                    />
                  )}
                </RoomShell>
                <Label at={[l.width / 2, 2.6 + rise(l), l.height / 2]} size={0.5} color="#facc15">{room.name}</Label>
              </group>
            );
          }
          // The stairwell stood in goes on past the part stood in: the parts round it are rooms seen from within (no closed block across the seam, the join
          // with no door), stacked so that nothing of one stands in another; a tap on one walks to the seam into it (wellLook)
          const wellPart = well?.get(room.id);
          if (wellPart?.draw === "none") return null;
          if (wellPart?.draw === "open") {
            const seam = shown.find((a) => a.seam && a.to === room.id);
            return (
              <group key={room.id} position={[l.x, levelY(l), l.y]}>
                <RoomShell
                  aside
                  plan={l}
                  style={style}
                  biome={biome}
                  like={likeOf(room)}
                  width={l.width}
                  height={l.height}
                  assets={seen(room).filter((a) => a.kind !== "npc")}
                  floor={floor}
                  wall={wall}
                  fullWalls={viewing}
                  meets={meetsOf(room, rooms)}
                  canopy={canopyAt.get(room.parentId ?? "")}
                  ceiling={viewing && !wellPart.under}
                  wallTop={wellPart.under ? LEVEL_H - (wellPart.under.floored ? 0.2 : 0) : undefined}
                  floorless={!wellPart.floor}
                  slab={wellPart.slab}
                  capped={wellPart.capped}
                  wayColor={wayColor}
                  wayLabel={() => undefined}
                  onFloor={inside?.layout && seam ? () => walkTo([{ x: inside.layout!.x + seam.x, y: inside.layout!.y + seam.y }]) : undefined}
                />
              </group>
            );
          }
          // What is over the room being looked into is taken away, so that it can be seen
          const galleryOfOpened = !!opened && formOf(room) === "gallery" && room.tags.includes(`host:${opened.id}`);
          // (in an arena the tiers over the floor or a lower tier stay: the floor and every tier are in sight of each other)
          const bowlPart = isArenaBowl(room) && world.areas[room.parentId ?? ""]?.type === "arena";
          if (opened?.layout && levelY(l) > levelY(opened.layout) + 0.01 && sameFootprint(l, opened.layout) && !galleryOfOpened && !(bowl && bowlPart)) return null;
          // A room seen from outside it: closed, with what is set in its outside walls
          const form = formOf(room);
          // (a cave: its rooms under the ground are not seen from outside; from inside it, those round the one stood in are its rock)
          if (building.type === "cave" && room.parentId === building.id && (l.mask || form)) {
            const inCave = opened?.parentId === building.id;
            if (!inCave && (l.level ?? 0) < 0) return null;
            if (inCave) return <CaveBeyond key={room.id} room={room} biome={biome} tier={tierNow} tall={viewing} floor={floor} />;
          }
          // A room looked down into from its gallery is seen low, so that the gallery shows over it; so is the room behind a balcony
          // being stood on (its patio doors), which would stand in front of the balcony as a block
          const lookedFrom = opened && ((formOf(opened) === "gallery" && opened.tags.includes(`host:${room.id}`)) || (formOf(opened) === "balcony" && !!opened.layout?.assets.some((a) => a.kind === "door" && a.to === room.id)));
          if (bowlPart) {
            const people = l.assets.filter((a) => a.kind === "npc").map((a) => ({ key: a.id, occupant: room.occupants.find((o) => o.id === a.ref)!, at: { x: a.x, y: a.y } as Sq | null })).filter((p) => p.occupant);
            const setting = bowl ? bowlSettings[room.id] : null;
            return (
              <group key={room.id} position={[l.x, levelY(l), l.y]} onClick={reveal ? (e) => tapPlace(e, room.id) : undefined}>
                {l.well ? (
                  <Terrace w={l.width} h={l.height} well={l.well} wall={dimWall(wall, !!opened && !bowl)} base={l.level === 1 ? levelY(l) : 0} />
                ) : (
                  <RoomShell plan={l} corners={insideRadii(room)} width={l.width} height={l.height} assets={seen(room).filter((a) => a.kind !== "npc")} floor={floor} wall={wall} fullWalls wallHeight={LEVEL_H} wayColor={wayColor} wayLabel={() => undefined} biome={biome} like={{ buildingType: building.type, roomName: room.name, kit }} />
                )}
                {!l.well && /^arena floor$/i.test(room.name) && <PitBout arena={room.parentId!} width={l.width} height={l.height} />}
                {!duel && setting && people.length > 0 && (
                  // (their squares are claimed apart from those of the room the party is in: another floor, the same squares on the map)
                  <Life people={people} setting={setting} party={() => (inside ? { x: Math.round(feet.current.x) - l.x, y: Math.round(feet.current.y) - l.y } : null)} origin={{ x: l.x + 10000 * ((l.level ?? 0) + 2), y: l.y }} fighting={fighting} frozen={(o) => !!o.captive || !!o.disabled} onTap={inside ? tapPerson : undefined} />
                )}
              </group>
            );
          }
          // (a room with the opened one standing right on it keeps its full height, so that there is no gap under the floor)
          // (a hangar stands as high as its tallest ship needs: hangarStoreys)
          const storeys = l.roof ? Math.max(l.tall ? 2 : 1, hangarStoreys(room)) : l.tall ? 2 : 1;
          const carries = !!opened?.layout && sameFootprint(l, opened.layout) && levelY(opened.layout) >= levelY(l) + LEVEL_H * storeys - 0.01;
          // (a room with a mezzanine is two floors high, so that those on the gallery have the roof well over their heads;
          // while another room is opened it is lowered a little, but still clears a figure on the gallery)
          const tall = lookedFrom ? WALL_HEIGHT : opened && !carries ? (l.tall ? LEVEL_H * 1.3 : LEVEL_H / 2) : LEVEL_H * storeys;
          // (the floor of an opened room above, or of a roof, is a slab 0.2 thick with the same footprint, and
          // sits on this room: the block stops where the slab starts, so that their faces are never in one plane)
          const sunk = carries ? 0.2 : roofed.has(room.id) ? 0.18 : 0;
          // (a flight under the opened one, in a tower's stair block, stops at its floor: its climb would fill the flight above)
          // (and the stack of a stairwell stood in, under its parts drawn open: one block up to the floor of the lowest of them: wellLook)
          const body = wellPart?.draw === "block" && wellPart.top !== undefined ? (wellPart.top - (l.level ?? 0)) * LEVEL_H - 0.2
            : (carries && opened?.layout ? Math.min(tall + rise(l), levelY(opened.layout) - levelY(l)) : tall + rise(l)) - sunk;
          const lift = levelY(l);
          // (2026-11-12, the user: stone behind a ground-floor window's glass. A room over another stood on a solid block from the ground, which filled the room beneath it behind its
          // windows. Seen closed, the block starts where the room of the same footprint beneath it ends. Seen with a room opened the lower rooms are lowered, so the block stays whole.)
          const heldFrom = (here: RoomLayout, up: number, open: Area | null): number => {
            if (open) return 0;
            let top = 0;
            for (const o of rooms) {
              const m = o.layout;
              if (!m || o === room || !sameFootprint(m, here) || formOf(o) || m.roof || levelY(m) >= up - 0.01) continue;
              top = Math.max(top, levelY(m) + LEVEL_H * (m.tall ? 2 : 1));
            }
            return top >= up - 0.01 ? up : top;
          };
          const roof = hue(room.id);
          // (the look its district chose for the building, so that neighbours agree: shared/logic/stalberg.ts)
          const chosen = districtPlan?.looks?.[room.parentId ?? ""];
          const crown = crownOf(family, roof + (chosen?.crown ?? 0), Math.min(l.width, l.height));
          const prop = pack ? roofPropOf(pack, roof, Math.min(l.width, l.height)) : null;
          // (where a roof prop or crown stands: the middle, or a corner, drawn in over the roof when its corner is rounded away: modular.ts roofSpot)
          // (a dome on a round or oval room crowns it, at the middle and at the size of the middle one: the corner dome is for a rectangular roof, and off to one side of a drum it reads as misplaced)
          const crowned = !!l.shape && ((!!prop?.corner && /dome/.test(prop.piece)) || (!!crown?.corner && /dome/.test(crown.piece)));
          const propSpot = (corner: boolean, size: number, y: number): V3 => { const [sx, sz] = roofSpot(l.width, l.height, radiiOf(room), corner ? [l.width * (roof % 2 ? 0.25 : 0.75), l.height * (roof % 4 < 2 ? 0.28 : 0.72)] : [l.width / 2, l.height / 2], size / 2); return [sx, y, sz]; };
          const wallColor = new THREE.Color(wall).multiplyScalar((opened ? 0.45 : 1) * (1 - 0.06 * (chosen?.trim ?? 0))).getStyle();
          const slab = (color: string) => <Box at={[l.width / 2, 0.06, l.height / 2]} size={[l.width, 0.12, l.height]} color={color} />;
          const rail = (sides = "nesw") => (
            <>
              {sides.includes("n") && <Balustrade at={[l.width / 2, 0.04]} length={l.width} along="x" h={BALUSTRADE_HEIGHT} base={0.12} />}
              {sides.includes("s") && <Balustrade at={[l.width / 2, l.height - 0.04]} length={l.width} along="x" h={BALUSTRADE_HEIGHT} base={0.12} />}
              {sides.includes("w") && <Balustrade at={[0.04, l.height / 2]} length={l.height} along="z" h={BALUSTRADE_HEIGHT} base={0.12} />}
              {sides.includes("e") && <Balustrade at={[l.width - 0.04, l.height / 2]} length={l.height} along="z" h={BALUSTRADE_HEIGHT} base={0.12} />}
            </>
          );
          // (the four walls of an open-topped room: of the room's wall set, and not overlapping at the corners or the floor, where their faces lay in
          // one plane with another box's and flashed: 2026-10-27, the user's hangar exterior)
          const hollowSet = buildingSet;
          const hollow = (h: number, color: string) => (
            <>
              <Box at={[l.width / 2, h / 2, 0.08]} size={[l.width, h, 0.16]} color={color} solid wall={hollowSet} />
              <Box at={[l.width / 2, h / 2, l.height - 0.08]} size={[l.width, h, 0.16]} color={color} solid wall={hollowSet} />
              <Box at={[0.08, h / 2, l.height / 2]} size={[0.16, h, l.height - 0.32]} color={color} solid wall={hollowSet} />
              <Box at={[l.width - 0.08, h / 2, l.height / 2]} size={[0.16, h, l.height - 0.32]} color={color} solid wall={hollowSet} />
            </>
          );
          return (
            <WallAnchor key={room.id} at={[l.x, lift, l.y]}><group position={[l.x, lift, l.y]}>
              {/* What an upper floor stands on */}
              {/* What a raised room stands on, in the wall set of the room (it was a plain colour: the flat wall in the middle of the user's street) */}
              {/* (and a room on the rolling land stands on its plinth down to where the land falls away below its walls: plinthOf) */}
              {lift - Math.max((l.aloft ?? 0) + (l.base ?? 0) - plinthOf(l), heldFrom(l, lift, opened)) > 0.01 && form !== "gallery" && form !== "walkway" && !l.open && (() => {
                // (2026-11-11, the user: square corners on a building of rounded ones: the block follows the radii of the room it holds up, a roof those of the room under it, as the roof's own parapet does, and is drawn as every other block is)
                const held = lift - Math.max((l.aloft ?? 0) + (l.base ?? 0) - plinthOf(l), heldFrom(l, lift, opened));
                const under = form === "roof" ? roofUnder(l) : undefined;
                const inset = (r: number) => Math.max(0, r - 0.05);
                const radii = (under ? radiiOf(under) : radiiOf(room)).map(inset) as [number, number, number, number];
                return (
                  <>
                    <group position={[0.05, -held, 0.05]}><RoomBlock w={l.width - 0.1} d={l.height - 0.1} height={held} radii={radii} wall={new THREE.Color(wall).multiplyScalar(0.7).getStyle()} set={buildingSet} /></group>
                    {!opened && <AimBox at={[l.width / 2, -held / 2, l.height / 2]} size={[l.width - 0.1, held, l.height - 0.1]} />}
                  </>
                );
              })()}
              {form === "roof" ? (
                <group position={[0, 0.02, 0]} onClick={reveal ? (e) => tapPlace(e, room.id) : undefined}>
                  <RoomShell plan={l} width={l.width} height={l.height} assets={seen(room).filter((a) => a.kind !== "npc")} floor={floor} wall={wall} wayColor={wayColor} wayLabel={() => undefined} style={style} biome={biome} like={likeOf(room)} corners={(() => { const under = roofUnder(l); return under ? radiiOf(under) : undefined; })()} />
                  {/* Who stands on it, to be seen from the street */}
                  {!duel && l.assets.filter((a) => a.kind === "npc").map((a) => {
                    const o = room.occupants.find((x) => x.id === a.ref);
                    return o && bystander(o) ? (
                      <group key={a.id} position={[a.x + 0.5, 0, a.y + 0.5]}>
                        <Figure kind={tokenOf(o)} ring={SIDE_COLORS[o.disposition]} name={o.name} large={isLarge(o.size)} species={o.species} role={o.role} creature={o.creature} size={o.size} />
                        <Label at={[0, 1.7, 0]} size={0.26} color={SIDE_COLORS[o.disposition]}>{o.name}</Label>
                        <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={() => onAct?.({ type: "occupant", id: o.id })} label={o.name} person />
                      </group>
                    ) : null;
                  })}
                  {/* The ladder up the wall from the street, with its pad to be tapped */}
                  {l.assets.filter((a) => a.kind === "exit").map((a) => {
                    const at = onWall(l, a);
                    const step = beyond(l, a);
                    const sign = a.side === "s" || a.side === "e" ? 1 : -1;
                    // (from the ground at its foot, which on rolling land is not the building's level)
                    const drop = lift - groundSq(step.x, step.y);
                    const top = drop + 0.9;
                    const rungs = Math.max(2, Math.round(top / 0.4));
                    return (
                      <group key={a.id}>
                        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[step.x - l.x + 0.5, -drop - 0.02 + 0.03, step.y - l.y + 0.5]} onClick={tappable ? (e) => { e.stopPropagation(); if (e.delta <= 8) actOutside(room, a); } : undefined}>
                          <planeGeometry args={[0.92, 0.92]} />
                          <meshBasicMaterial color={WAY_COLORS.exit} transparent opacity={0.45} depthWrite={false} />
                        </mesh>
                        <group position={[at.x, -drop - 0.02, at.z]} rotation={[0, at.turn, 0]}>
                          {[-0.28, 0.28].map((x) => <Box key={x} at={[x, top / 2, sign * 0.12]} size={[0.06, top, 0.06]} color="#c8ccd2" />)}
                          {Array.from({ length: rungs }, (_, i) => <Box key={i} at={[0, 0.25 + (i * (top - 0.4)) / rungs, sign * 0.12]} size={[0.56, 0.05, 0.05]} color="#9aa0a8" />)}
                          <Label at={[0, top + 0.5, sign * 0.1]} size={0.3} color={WAY_COLORS.exit}>Ladder to the roof</Label>
                          {tappable && <Hit at={[0, top / 2, sign * 0.3]} size={[0.9, top, 0.8]} onTap={() => actOutside(room, a)} label={a.name} />}
                        </group>
                      </group>
                    );
                  })}
                </group>
              ) : l.open ? (
                // A round tower's stairwell, outside it and open to the sky (shared/logic "Round towers"): a gantry deck for each floor's landing, a steel
                // ramp between each two, each with its rail, on posts down to the deck under it
                (() => {
                  const ways = (side: string) => l.assets.some((a) => (a.kind === "door" || a.kind === "exit") && a.side === side);
                  const sides = (["n", "e", "s", "w"] as const).filter((side) => !ways(side));
                  const drop = Math.min(LEVEL_H, lift - (l.aloft ?? 0) - (l.base ?? 0));
                  // (of wood in a tree or timber village: planks on log posts with log rails; of steel elsewhere)
                  const wood = !!canopyAt.get(room.parentId ?? "") || family === "timber";
                  return (
                    <group onClick={reveal ? (e) => tapPlace(e, room.id) : undefined}>
                      {form === "stairs" && l.climb ? (
                        <>
                          <Ascent w={l.width} h={l.height} toward={l.climb.toward} up={rise(l)} form="stairs" switchback={l.switchback} ramp tone={wood ? RUSTIC.deck : RAMP_DECK} rustic={wood} {...stackOf(room)} />
                          {sides.map((side) => <SlopedRail key={side} plan={l} side={side} a={0} b={side === "n" || side === "s" ? l.width : l.height} up={rise(l)} color={wood ? RUSTIC.rail : undefined} />)}
                        </>
                      ) : (
                        <>
                          {slab(wood ? RUSTIC.deck : RAMP_DECK)}
                          {wood ? (["n", "s"] as const).filter((s) => sides.includes(s)).map((s) => <Balustrade key={s} at={[l.width / 2, s === "n" ? 0.04 : l.height - 0.04]} length={l.width} along="x" h={BALUSTRADE_HEIGHT} base={0.12} color={RUSTIC.rail} thick={1.8} />) : null}
                          {wood ? (["w", "e"] as const).filter((s) => sides.includes(s)).map((s) => <Balustrade key={s} at={[s === "w" ? 0.04 : l.width - 0.04, l.height / 2]} length={l.height} along="z" h={BALUSTRADE_HEIGHT} base={0.12} color={RUSTIC.rail} thick={1.8} />) : rail(sides.join(""))}
                        </>
                      )}
                      {drop > 0.01 && [[0.1, 0.1], [l.width - 0.1, 0.1], [0.1, l.height - 0.1], [l.width - 0.1, l.height - 0.1]].map(([px, pz], i) => <Box key={i} at={[px, -drop / 2, pz]} size={wood ? [0.2, drop, 0.2] : [0.1, drop, 0.1]} color={wood ? RUSTIC.post : "#59636d"} />)}
                    </group>
                  );
                })()
              ) : (form === "corridor" || form === "walkway" || form === "balcony") && canopyAt.get(room.parentId ?? "") && l.aloft ? (
                // (a bridge between the huts of a tree or stilt village: drawn with the decks above, no walls; tapped like any room)
                <group onClick={reveal ? (e) => tapPlace(e, room.id) : undefined} />
              ) : form === "walkway" ? (
                <group onClick={reveal ? (e) => tapPlace(e, room.id) : undefined}>
                  {/* (a covered walkway, where the air is bad or on a station: the kit's tube, the same seen from within) */}
                  {l.tube ? <TubeWalk w={l.width} d={l.height} tint={wall} /> : (
                    <group position={[0, 0.12, 0]}>
                      <BridgeWalk w={l.width} d={l.height} tint={wall} plain={<group position={[0, -0.12, 0]}>{slab("#59636d")}{rail()}</group>}
                        drops={(l.width > l.height ? [[0.1, l.height / 2], [l.width - 0.1, l.height / 2]] : [[l.width / 2, 0.1], [l.width / 2, l.height - 0.1]]).map(([px, pz]) => Math.max(0, lift + 0.12 - groundY(l.x + px, l.y + pz))) as [number, number]} />
                    </group>
                  )}
                  {/* Posts a tube stands on, down to the street */}
                  {l.tube && lift > 0.01 && [[0.1, 0.1], [l.width - 0.1, 0.1], [0.1, l.height - 0.1], [l.width - 0.1, l.height - 0.1]].map(([px, pz], i) => { const down = lift - groundY(l.x + px, l.y + pz); return down > 0.01 ? <Box key={i} at={[px, -down / 2, pz]} size={[0.1, down, 0.1]} color="#59636d" /> : null; })}
                </group>
              ) : form === "balcony" ? (
                // A balcony over the street (shared/logic "Balconies"): its floor and balustrade (reached by its patio doors, or from the street with climbing gear: outsideClimbs)
                <group onClick={reveal ? (e) => tapPlace(e, room.id) : undefined}>
                  {slab("#6b6f78")}
                  {rail()}
                </group>
              ) : form === "gallery" ? (
                <group onClick={reveal ? (e) => tapPlace(e, room.id) : undefined}>
                  {galleryOfOpened ? (
                    <mesh position={[l.width / 2, 0.06, l.height / 2]}>
                      <boxGeometry args={[l.width, 0.12, l.height]} />
                      <meshLambertMaterial color="#4a525c" transparent opacity={0.72} />
                    </mesh>
                  ) : slab(opened ? "#2b333c" : "#59636d")}
                  {!duel && l.assets.filter((a) => a.kind === "npc").map((a) => {
                    const o = room.occupants.find((x) => x.id === a.ref);
                    return o && bystander(o) ? (
                      <group key={a.id} position={[a.x + 0.5, 0.12, a.y + 0.5]}>
                        <Figure kind={tokenOf(o)} ring={SIDE_COLORS[o.disposition]} name={o.name} large={isLarge(o.size)} species={o.species} role={o.role} creature={o.creature} size={o.size} />
                        <Label at={[0, 1.7, 0]} size={0.26} color={SIDE_COLORS[o.disposition]}>{o.name}</Label>
                        <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={() => onAct?.({ type: "occupant", id: o.id })} label={o.name} person />
                      </group>
                    ) : null;
                  })}
                  {rail(railingOf(room, rooms) || "s")}
                </group>
              ) : lookedFrom ? (
                // The room under a mezzanine is looked down into, not boxed in: its floor, low walls and what is in it
                <group onClick={reveal ? (e) => tapPlace(e, room.id) : undefined}>
                  <RoomShell plan={l} width={l.width} height={l.height} assets={seen(room).filter((a) => a.kind !== "npc")} floor={floor} wall={wall} ships={room.ships} bay={{ room, based: based[room.id] }} wayColor={wayColor} wayLabel={() => undefined} biome={biome} like={{ buildingType: building.type, roomName: room.name, kit }} />
                  {!duel && l.assets.filter((a) => a.kind === "npc").map((a) => {
                    const o = room.occupants.find((x) => x.id === a.ref);
                    return o && bystander(o) ? (
                      <group key={a.id} position={[a.x + 0.5, 0, a.y + 0.5]}>
                        <Figure kind={tokenOf(o)} ring={SIDE_COLORS[o.disposition]} name={o.name} large={isLarge(o.size)} species={o.species} role={o.role} creature={o.creature} size={o.size} />
                        <Label at={[0, 1.7, 0]} size={0.26} color={SIDE_COLORS[o.disposition]}>{o.name}</Label>
                        <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={() => onAct?.({ type: "occupant", id: o.id })} label={o.name} person />
                      </group>
                    ) : null;
                  })}
                </group>
              ) : l.roof ? (
                <group onClick={reveal ? (e) => tapPlace(e, room.id) : undefined}>
                  {/* Open to the sky, the ships inside it to be seen; where the air is no good, doors in the roof slide back */}
                  <Box at={[l.width / 2, 0.04, l.height / 2]} size={[l.width - 0.1, 0.08, l.height - 0.1]} color={FLOORS.hangar} />
                  {hollow(tall, wallColor)}
                  {l.assets.filter((a) => a.kind === "ship").map((a) => (
                    <group key={a.id} position={[a.x, 0, a.y]}>
                      <BayBerth room={room} asset={a} based={based[room.id]} ceiling={l.roof === "hangar" ? LEVEL_H * storeys - 0.3 : undefined} rise={tall + 5} />
                    </group>
                  ))}
                  {l.roof === "hangar" && !opened && <HangarRoof width={l.width} height={l.height} y={tall + 0.05} door={() => bayDoor(room, based[room.id], minuteNow())} />}
                </group>
              ) : (
                <>
                  <group onClick={reveal ? (e) => tapPlace(e, room.id) : undefined}>
                    {/* A cave is rock, not a building: a mound over its winding floor, open at its mouth */}
                    {building.type === "cave" && l.mask && !form ? (
                      <CaveMound mask={l.mask} exits={l.assets.filter((a) => a.kind === "exit").map((a) => ({ x: a.x, y: a.y, side: a.side }))} w={l.width} h={l.height} biome={biome} tier={tierNow} seed={l.width * 31 + l.height} />
                    ) : (
                    <KitRoomBlock pack={pack} timber={family === "timber"} w={l.width} d={l.height} height={body} radii={form ? [0, 0, 0, 0] : radiiOf(room)} wall={wallColor} roof={roofed.has(room.id) || wellPart?.draw === "block" ? undefined : opened ? "#1a2028" : "#4a525c"} parapet={!opened && !form && !roofed.has(room.id)} band={style.band && !opened && !form} set={buildingSet}
                      holes={!opened && !l.mask ? l.assets.filter((a) => a.side && (a.kind === "exit" || a.kind === "window" || (a.kind === "secret" && room.secretEntry?.found) || (a.kind === "door" && !inRoom(beyond(l, a).x, beyond(l, a).y)))).map((a) => ({
                        // (cut through the wall where the frame stands: the same openings drawn below, the same outline the frame is made for)
                        // (and on the curve of a round or oval room, or a rounded corner, as on a straight side: roomPieces.tsx cutShell)
                        side: a.side as "n" | "e" | "s" | "w",
                        at: a.side === "n" || a.side === "s" ? a.x + 0.5 : a.y + 0.5,
                        outline: openingOutline(a.kind, style, paneScaleOf(a.kind, a.pane)),
                        kind: a.kind,
                      })) : undefined}
                      tint={wallColor} drum={!opened && !form && l.shape === "round" ? {
                        // (the ways in and the windows by their angle about the room's centre, 0 east and a quarter turn south, as interiors/architecture.ts reads them)
                        doors: l.assets.filter((a) => a.side && (a.kind === "door" || a.kind === "exit")).map((a) => Math.atan2(a.y + 0.5 - l.height / 2, a.x + 0.5 - l.width / 2)),
                        windows: l.assets.filter((a) => a.side && a.kind === "window").map((a) => Math.atan2(a.y + 0.5 - l.height / 2, a.x + 0.5 - l.width / 2)),
                        adobe: family === "adobe",
                        storeys,
                      } : undefined} />
                    )}
                    {/* The pack's wall modules on the plain stretches of the walls of a rectangular building (interiors/modular.ts facadePlan) */}
                    {pack && !opened && !form && !l.shape && !l.mask && building.type !== "cave" && body > 2 && (
                      <ModFacade pack={pack} wall={wall} w={l.width} d={l.height} height={body} plan={facadePlan(pack, l.width, l.height, radiiOf(room), l.assets.filter((a) => a.side && (a.kind === "exit" || a.kind === "window" || a.kind === "door" || a.kind === "secret")).map((a) => ({ side: a.side as "n" | "e" | "s" | "w", at: a.side === "n" || a.side === "s" ? a.x + 0.5 : a.y + 0.5, kind: (a.kind === "window" ? "window" : a.kind === "secret" ? "other" : inRoom(beyond(l, a).x, beyond(l, a).y) ? "other" : "door") as OpeningKind })), world.areas[room.parentId ?? ""]?.type ?? building.type)} />
                    )}
                    {/* (a timber or polar building, which has no modular pack: the kit's reliefs against its walls, interiors/architecture.ts reliefOf) */}
                    {!pack && !opened && !form && !l.mask && building.type !== "cave" && body > 2 && <ArchReliefs family={family} w={l.width} d={l.height} height={body} wall={wall} radii={radiiOf(room)} />}
                    {!opened && !form && !(building.type === "cave" && l.mask) && <AimBox at={[l.width / 2, body / 2, l.height / 2]} size={[l.width, body, l.height]} />}
                    {/* out to the curve of a round room it stands against */}
                    {!(building.type === "cave" && l.mask) && meetsOf(room, rooms).map((m, i) => <MeetFill key={`meet${i}`} meet={m} width={l.width} height={l.height} y={0} h={body} color={wallColor} wall={buildingSet} />)}
                  </group>
                  {!opened && !form && !roofed.has(room.id) && !(building.type === "cave" && l.mask) && (
                    <>
                      {pack && roofEdgeOf(pack, roof) && <RoofEdge w={l.width} d={l.height} y={edgeOnRoof(roofEdgeOf(pack, roof)!) ? tall + 0.05 : body - 0.02} piece={roofEdgeOf(pack, roof)!} pack={pack} wall={wall} radii={radiiOf(room)} out={edgeOnRoof(roofEdgeOf(pack, roof)!) ? 0.1 : 0.3} />}
                      {/* (the roof's deck of the pack's tiles, on a rectangular roof: interiors/modular.ts roofTiles) */}
                      {pack && !l.shape && radiiOf(room).every((r) => r < 0.3) && <ModRoofTiles pack={pack} wall={wall} w={l.width} d={l.height} y={tall + 0.02} />}
                      {/* What stands on the roof */}
                      {/* (a tower of a palace is capped with a spire, its great hall with a dome) */}
                      {/tower/i.test(room.name) ? <group position={[l.width / 2, tall + 0.1, l.height / 2]}><Cyl at={[0, 1.4, 0]} r={Math.min(l.width, l.height) * 0.42} h={2.8} color={paletteOf(biome).canvas[0]} top={0.03} /><Cyl at={[0, 3.0, 0]} r={0.04} h={0.8} color="#d8b45a" /></group>
                        : /audience chamber/i.test(room.name) && building.type === "palace" ? <group position={[l.width / 2, tall + 0.1, l.height / 2]}><DomeRoof r={Math.min(l.width, l.height) * 0.4} color={wall} set={buildingSet} /></group>
                        : room.gateway ? <group position={[l.width / 2, tall + 0.1, l.height / 2]}><DomeRoof r={Math.min(l.width, l.height) * 0.3} color={wall} set={buildingSet} /></group>
                        : pack && prop ? <ModPiece name={prop.piece} pack={pack} wall={wall} position={propSpot(!!prop.corner && !crowned, propScale(prop, Math.min(l.width, l.height)), tall + 0.05)} scale={crowned ? Math.min(l.width, l.height) * 0.36 : propScale(prop, Math.min(l.width, l.height))} />
                        : crown ? <ArchPiece name={crown.piece} wall={wall} thatch={family === "timber"} timber={family === "timber"} pack={pack} position={propSpot(!!crown.corner && !crowned, Math.min(l.width, l.height) * crown.fit, tall + 0.05)} scale={Math.min(l.width, l.height) * (crowned ? 0.36 : crown.fit)} />
                        : roof % 3 === 0 ? (() => { const [sx, , sz] = propSpot(true, 1, 0); return <><Box at={[sx, tall + 0.35, sz]} size={[1, 0.5, 0.8]} color="#59636d" /><Cyl at={[sx, tall + 0.65, sz]} r={0.25} h={0.1} color="#2b2f36" /></>; })()
                        : roof % 3 === 1 ? (() => { const [sx, , sz] = propSpot(true, 0.3, 0); return <Mast at={[sx, tall + 0.1, sz]} h={1.8} />; })()
                        : (() => { const [sx, , sz] = propSpot(true, 1, 0); return <Cyl at={[sx, tall + 0.4, sz]} r={0.5} h={0.6} color="#59636d" />; })()}
                    </>
                  )}
                </>
              )}
              {!opened && !l.open && form !== "roof" && form !== "balcony" && l.assets.filter((a) => a.side && (a.kind === "exit" || a.kind === "window" || (a.kind === "secret" && room.secretEntry?.found) || (a.kind === "door" && !inRoom(beyond(l, a).x, beyond(l, a).y)))).map((a) => {
                // on the block's own wall line: the curve of a round room's block, not the square round it
                const place = wayPlace(outline(l.width, l.height, form ? [0, 0, 0, 0] : radiiOf(room)), l.width, l.height, a);
                const at = { x: place.at[0], z: place.at[1], turn: place.turn };
                const step = beyond(l, a);
                return (
                  <group key={a.id}>
                  {a.kind !== "window" && a.kind !== "door" && (
                    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[step.x - l.x + 0.5, 0.02, step.y - l.y + 0.5]} onClick={tappable ? (e) => { e.stopPropagation(); if (e.delta <= 8) actOutside(room, a); } : undefined}>
                      <planeGeometry args={[0.92, 0.92]} />
                      <meshBasicMaterial color={a.kind === "exit" && shut.has(room.parentId ?? "") ? WAY_COLORS.locked : WAY_COLORS[a.kind as keyof typeof WAY_COLORS]} transparent opacity={0.45} depthWrite={false} />
                    </mesh>
                  )}
                  <group position={[at.x, 0, at.z]} rotation={[0, at.turn, 0]}>
                    <Doorway portal={a.kind === "exit" || a.kind === "door" ? { family, wall, pack } : undefined} rock={building.type === "cave" && !!l.mask ? { biome, tier: tierNow, seed: a.x * 7 + a.y * 13 + l.width, outside: true } : undefined} name={a.name} pane={a.pane} kind={a.kind} color={a.kind === "exit" && shut.has(room.parentId ?? "") ? WAY_COLORS.locked : a.kind === "window" ? wayColor(a) : WAY_COLORS[a.kind as keyof typeof WAY_COLORS]} label={a.kind === "exit" ? (shut.has(room.parentId ?? "") ? "Locked for the night" : a.name === "Way out" ? "Way in" : "Back way in") : a.kind === "secret" ? a.name : undefined} onTap={tappable ? () => actOutside(room, a) : undefined} style={style} wall={buildingSet} tint={wallColor} bend={place.bend} deep={!form && !l.shape && !l.mask && Math.min(l.width, l.height) > 2 * BLOCK_WALL + 0.2 ? BLOCK_WALL - 0.01 : 0} />
                    {a.kind === "window" && !form && lit(room) && <WindowGlow style={style} pane={a.pane} bend={place.bend} />}
                  </group>
                  {a.kind === "window" && !form && lit(room) && lift - (l.base ?? 0) < 0.5 && !place.bend && <WindowSpill at={[at.x, at.z]} out={a.side === "n" ? [0, -1] : a.side === "s" ? [0, 1] : a.side === "w" ? [-1, 0] : [1, 0]} width={0.84 * (PANE_SCALE[a.pane?.size ?? "small"]?.[0] ?? 1)} />}
                  </group>
                );
              })}
              {(reveal || (opened && shown.some((a) => a.to === room.id))) && <Label at={[l.width / 2, tall + 0.6, l.height / 2]} size={0.36} color="#aabbdd">{room.name}</Label>}
            </group></WallAnchor>
          );
        })}

        {/* The signs, and the light the lit ones throw at night (siteAssets.tsx; see `signs`) */}
        {planned && signs.length > 0 && (
          <>
            <SignBoards signs={signs} night={night} />
            <SignLights signs={signs} night={night} />
          </>
        )}

        {planned && !opened && (
          <>
            {street.signs.map(({ exit, x, y }) => (
              <group key={`${exit.via}-${exit.to}`} position={[x + 0.5, groundSq(x, y), y + 0.5]}>
                {/* (the board itself, painted with where it leads, is one of the scene's signs: `signs`) */}
                <Cyl at={[0, 0.8, 0]} r={0.07} h={1.6} color={WOOD} />
                {tappable && <Hit at={[0, 0.8, 0]} size={[1.2, 1.8, 1.2]} onTap={() => (blockade ? onAct?.({ type: "note", text: "The officers hold the way out: barricades across the road until the search is called off." }) : walkTo(around(x, y), () => onAct?.({ type: "exit", exit })))} label={`${exit.via === "leave" ? "Out to" : "To"} ${world.areas[exit.to].name}`} />}
              </group>
            ))}
            {barricades.map((b) => (
              <Barricade key={`${b.sign.x},${b.sign.y}`} squares={b.squares} guards={b.guards} ground={groundSq} onTap={tappable ? () => onAct?.({ type: "note", text: "Barricades. The officers are holding this way out until the search is called off." }) : undefined} />
            ))}
            {!duel && <Squads spots={squadSpots} onTap={tappable ? (squad, label) => onAct?.({ type: "note", text: `${squad.heavy ? "Troopers" : "Constables"} (${squad.count}) are searching the district ${label ?? ""}.` }) : undefined} />}
            {/* (a site's wall and gardens on their level pads: shared/logic districtGround) */}
            {districtPlan?.grounds?.wall && <group position={[0, groundY(districtPlan.grounds.wall.x + 1.5, districtPlan.grounds.wall.y + 1.5), 0]}><CurtainWall wall={districtPlan.grounds.wall} biome={biome} /></group>}
            {/* (a seam between neighbours that came out alike: shared/logic seamMarks) */}
            {seams.map((m) => <SeamPilaster key={`${m.building}-${m.x}-${m.y}`} mark={m} biome={biome} />)}
            {districtPlan?.grounds?.gardens?.map((r, i) => <group key={`garden-${i}`} position={[0, groundY(r.x + r.width / 2, r.y + r.height / 2), 0]}><GardenGround rects={[r]} biome={biome} /></group>)}
            <Scatter placed={stood.fixtures} biome={biome} />
            <Scatter placed={stood.ambient} biome={biome} />
            <Scatter placed={stood.cover} biome={biome} />
            <Scatter placed={stood.backdrop} biome={biome} />
            <CityBeyond parts={cityParts} ground={cityGround} />
            {fixtures.stalls.map((st) => {
              const keeper = buildings.flatMap((b) => b.occupants).find((o) => o.stall === st.id);
              const spot = keeperSpot(st);
              return (
                <group key={st.id}>
                  <group position={[st.x + st.w / 2, groundY(st.x + st.w / 2, st.y + st.h / 2), st.y + st.h / 2]} rotation={[0, st.south ? 0 : Math.PI, 0]}>
                    <StallModel trade={st.trade} state={stallState("market", minutes)} canvas={st.canvas} seed={hue(st.id)} />
                  </group>
                  {keeper && stallState("market", minutes) !== "packed" && (
                    <group position={[spot.x, groundY(spot.x, spot.y), spot.y]} rotation={[0, st.south ? 0 : Math.PI, 0]}>
                      <Figure kind={tokenOf(keeper)} ring={SIDE_COLORS[keeper.disposition]} name={keeper.name} species={keeper.species} role={keeper.role} />
                      <Label at={[0, 1.6, 0]} size={0.26} color={SIDE_COLORS[keeper.disposition]}>{keeper.name}</Label>
                      {tappable && <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={() => walkTo(around(Math.floor(st.x + st.w / 2), st.south ? st.y + st.h : st.y - 1), () => onAct?.({ type: "occupant", id: keeper.id }))} label={keeper.name} />}
                    </group>
                  )}
                  {tappable && !keeper && <Hit at={[st.x + st.w / 2, groundY(st.x + st.w / 2, st.y + st.h / 2) + 0.6, st.y + st.h / 2]} size={[st.w, 1.2, st.h]} onTap={() => onAct?.({ type: "note", text: stallState("market", minutes) === "packed" ? "The stall is packed up for the night; its keeper is gone home. It opens in the morning." : "Nobody keeps this stall just now." })} label="Stall" />}
                </group>
              );
            })}
            {street.decor.map((d, i) => (
              <group key={i} position={[d.x + 0.5, groundSq(d.x, d.y), d.y + 0.5]} rotation={[0, d.rot, 0]}>
                <group position={[-0.5, 0, -0.5]}>
                  <Decor kind={d.kind} seed={d.x * 7 + d.y * 13} wall={wall} />
                  {tappable && (d.kind === "kiosk" || d.kind === "camera") && <Hit at={[0.5, 0.8, 0.5]} size={[1, 1.8, 1]} onTap={() => walkTo(around(d.x, d.y), () => onAct?.({ type: "use", areaId: me.id, id: `street:${d.kind}:${d.x},${d.y}`, name: d.kind === "kiosk" ? "Info kiosk" : "Security camera" }))} label={d.kind === "kiosk" ? "Info kiosk" : "Security camera"} />}
                </group>
              </group>
            ))}
            {street.folk.map(({ occupant, x, y }, i) => bystander(occupant) && (
              <group key={`${occupant.id}-${i}`} position={[x + 0.5, groundSq(x, y), y + 0.5]}>
                <Figure kind={tokenOf(occupant)} ring={SIDE_COLORS[occupant.disposition]} name={occupant.name} large={isLarge(occupant.size)} species={occupant.species} role={occupant.role} creature={occupant.creature} size={occupant.size} />
                <Label at={[0, 1.6, 0]} size={0.26} color={SIDE_COLORS[occupant.disposition]}>{occupant.name}</Label>
                {tappable && <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={() => walkTo(around(x, y), () => onAct?.({ type: "occupant", id: occupant.id }))} label={occupant.name} />}
              </group>
            ))}
            {!duel && streetSettings.map(({ buildingId, setting, people }) => (
              <Life
                key={buildingId}
                people={people}
                setting={setting}
                party={() => (outside ? squareOf(feet.current) : null)}
                fighting={fighting} frozen={(o) => watching(gateOf(buildingId), o) || (!!world.areas[buildingId]?.alarm && o.disposition === "hostile") || !!o.captive || !!o.disabled}
                onTap={tappable ? (p) => walkTo(around(p.at.x, p.at.y), () => onAct?.({ type: "occupant", id: p.occupant.id })) : undefined}
              />
            ))}
            <Walkers walkers={streetWalkers} on={reliefGround ? groundY : undefined} />
            {/* Alleys: a gang may be waiting in one in a lawless place, and closes in when the party walks into it */}
            <AlleyWatch plan={districtPlan} feet={feet} active={tappable && !locked && !world.encounter && lawAt(world, building.id) === 0 && !noEncounters()} onEnter={(alley) => onAct?.({ type: "alley", alley })} />
            {gangRing.length > 0 && <AlleyBlock squares={gangRing} />}
            {enc && enc.kind !== "robbery" && (
              <Wanderer
                key={`${enc.id}|person`}
                id={enc.id}
                start={enc.phase === "approach" ? encounterSpawn() : nearestOpen(outdoors, { x: squareOf(leadFeet.current).x + 1, y: squareOf(leadFeet.current).y + 1 })}
                goal={() => squareOf(leadFeet.current)}
                stop={enc.phase === "follow" ? 1.9 : 1.6}
                speed={enc.phase === "follow" ? 6.2 : 3.6}
                warp={enc.phase === "follow"}
                open={outdoors}
                ground={groundY}
                at={folkAt}
                onArrive={enc.phase === "approach" && !leader ? () => onAct?.({ type: "encounter", step: "met" }) : undefined}
              >
                <Figure kind="person" ring={SIDE_COLORS.friendly} name={enc.person} />
                <Label at={[0, 1.7, 0]} size={0.28} color="#facc15">{enc.person}</Label>
              </Wanderer>
            )}
            {enc && enc.kind === "help" && enc.phase === "follow" && enc.target && street.doors[enc.target] && (
              <Delivery key={`${enc.id}|delivery`} id={enc.id} at={folkAt} feet={feet} door={street.doors[enc.target].door} onDeliver={() => onAct?.({ type: "encounter", step: "delivered" })} />
            )}
            {enc?.kind === "robbery" && enc.alley && enc.gang?.map((o, i) => {
              const alley = enc.alley!;
              const surround = () => gangSpotsNow(alley, enc.gang!.length)[i] ?? null;
              return (
                <Wanderer
                  key={o.id}
                  id={o.id}
                  start={enc.phase === "surround" ? surround() ?? gangStarts(alley, enc.gang!.length)[i] : gangStarts(alley, enc.gang!.length)[i]}
                  goal={surround}
                  stop={0.35}
                  speed={4.4}
                  open={outdoors}
                  ground={groundY}
                  at={folkAt}
                  onArrive={i === 0 ? () => onAct?.({ type: "encounter", step: "surrounded" }) : undefined}
                >
                  <Figure kind={tokenOf(o)} ring={SIDE_COLORS.hostile} name={o.name} role={o.role} creature={o.creature} size={o.size} />
                  <Label at={[0, 1.7, 0]} size={0.26} color={SIDE_COLORS.hostile}>{o.name}</Label>
                  {tappable && <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={() => onAct?.({ type: "encounter", step: "talk" })} label="Stranger" />}
                </Wanderer>
              );
            })}
            {!duel && <Strollers strolls={strolls} scene={streetScene} news={newsOf(world, building.id)} talkers={(a, b) => talkersOf(world, a, b)} party={() => (outside ? feet.current : null)} ground={groundY} />}
            {street.rigs.map(({ v, mine, outward, x, y }) => (
              <group key={v.id} position={[x + 0.5, groundSq(x, y), y + 0.5]} rotation={[0, Math.atan2(outward.x || 0.0001, outward.y || 0.0001), 0]}>
                <SpeederModel model={v.model} wrecked={v.status === "wrecked"} look={v.look} name={v.name} seats={v.seats} />
                <Label at={[0, 1.5, 0]} size={0.26} color={mine ? SIDE_COLORS.player : SIDE_COLORS.neutral}>{`${v.name}${v.status === "wrecked" ? " (wreck)" : ""}`}</Label>
                {tappable && <Hit at={[0, 0.5, 0]} size={[1.6, 1.2, 2.4]} onTap={() => walkTo(around(x, y), () => onAct?.({ type: "vehicle", id: v.id }))} label={v.name} />}
              </group>
            ))}
            {boats.filter((b) => b.v.id !== afloatBoat?.v.id).map((b) => (
              <group key={b.v.id} position={[b.x + 0.5, (water === "under" ? UNDER_SWIM_Y : SEA_Y) + BOAT_FLOAT, b.y + 0.5]} rotation={[0, b.face, 0]}>
                <SpeederModel model={b.v.model} wrecked={b.v.status === "wrecked"} look={b.v.look} name={b.v.name} seats={b.v.seats} />
                <Label at={[0, 1.7, 0]} size={0.26} color={SIDE_COLORS.player}>{`${b.v.name}${b.v.status === "wrecked" ? " (wreck)" : ""}`}</Label>
                {tappable && <Hit at={[0, 0.5, 0]} size={[1.6, 1.2, 2.4]} onTap={() => walkTo(around(b.x, b.y), () => onAct?.({ type: "vehicle", id: b.v.id }))} label={b.v.name} />}
              </group>
            ))}
            {street.caches.map(({ cache, x, y }) => (
              <group key={cache.id} position={[x, groundSq(x, y), y]}>
                {cache.node ? <NodeModel node={cache.node} empty={nodeAt(cache.node, minutes).charges === 0} /> : <Chest looted={cache.looted} />}
                {tappable && <Hit at={[0.5, 0.4, 0.5]} size={[1, 0.8, 1]} onTap={() => walkTo(around(x, y), () => onAct?.({ type: "loot", id: cache.id }))} label="Cache" />}
              </group>
            ))}
            {buildings.filter((b) => !signs.some((s) => s.owner === b.id)).map((b) => {
              // (a building with no sign of its own, a hideout or a wreck, keeps its name over it)
              const box = districtPlan?.boxes[b.id] ?? plan!;
              return <Label key={`name-${b.id}`} at={[box.x + box.width / 2, 4.6, box.y + box.height / 2]} size={0.8}>{b.name}</Label>;
            })}
          </>
        )}

        {present && <CoopPeers hereId={hereId} open={open} height={heightNow} water={inside ? null : water} />}
        {fallen && fallenAt && (
          <group position={[fallenAt.x + 0.5, fallenAt.h, fallenAt.y + 0.5]}>
            <MotionContext.Provider value={fallenAt.m}><Figure kind="beast" ring={SIDE_COLORS.player} name={fallen.name} large={isLarge(fallen.size)} creature={fallen.creature} size={fallen.size} /></MotionContext.Provider>
          </group>
        )}
        {duel && <DuelPieces ground={groundY} pad={padAt} />}
        {present && !duel && (
          <group ref={token} position={[standing.x + 0.5, 0, standing.y + 0.5]}>
            {/* The party's own light, carried at the chest (a clustered light: none where the device cannot cluster, see babylon.ts CLUSTER) */}
            {glowrod && !shootSession && <CarriedLight />}
            {/* In the saddle: the beast under the character, who sits on its back (and while getting off it) */}
            {underRider && <Figure kind="beast" ring={SIDE_COLORS.player} name={underRider.name} large={isLarge(underRider.size)} creature={underRider.creature} size={underRider.size} ridden />}
            {/* At the helm of a water craft: the craft under the character, who sits in its pilot's seat, the followers who fit in the others */}
            {afloatBoat && !ridden && (
              <group position={[0, BOAT_FLOAT, 0]}>
                <SpeederModel model={afloatBoat.v.model} look={afloatBoat.v.look} name={afloatBoat.v.name} seats={afloatBoat.v.seats} crew={mounting && !mounting.beast ? aboard.map(crewOf) : [{ kind: "player", player: true, ring: SIDE_COLORS.player }, ...aboard.map(crewOf)]} />
                <mesh position={[0, 1.9, 0]} raycast={() => null}><octahedronGeometry args={[0.12]} /><meshBasicMaterial color="#facc15" /></mesh>
              </group>
            )}
            {/* the rider's seat (not the feet) on the beast's back: a figure's hips are RIDER_HIPS over its feet */}
            <group ref={riderG} position={[0, underRider && !mounting ? riderSeat(underRider) : 0, 0]} visible={!afloatBoat || !!underRider || (!!mounting && !mounting.beast)}>
              <MotionContext.Provider value={partyMotion}>
                <Figure kind="player" ring={SIDE_COLORS.player} marker={!playing && !afloatBoat} riding={!!ridden && !mounting} seat={partySeat} unarmed={!!table} wield={shootWield} />
              </MotionContext.Provider>
            </group>
            <HandledCarts carts={cartsOf("me")} biome={biome} reach={ridden && isLarge(ridden.size) ? 1.7 : 1.05} onTap={active ? (id) => onAct?.({ type: "cart", id }) : undefined} />
            {/* A hook's line, held in the hands up to the hook on the edge, and a jetpack's flame at the back (only while a way up or down is made) */}
            <group ref={rope} visible={false} position={[0, 1.05, 0.2]} raycast={() => null}>
              <mesh position={[0, 0.5, 0]} raycast={() => null}><cylinderGeometry args={[0.012, 0.012, 1, 5]} /><meshBasicMaterial color="#d8d2c0" /></mesh>
            </group>
            <mesh ref={hook} visible={false} raycast={() => null}><boxGeometry args={[0.16, 0.06, 0.1]} /><meshBasicMaterial color="#6b7280" /></mesh>
            <mesh ref={flame} visible={false} position={[0, 0.55, -0.18]} rotation={[Math.PI, 0, 0]} raycast={() => null}><coneGeometry args={[0.09, 0.45, 8]} /><meshBasicMaterial color="#ffb347" transparent opacity={0.85} depthWrite={false} blending={THREE.AdditiveBlending} /></mesh>
          </group>
        )}
        {/* The hook fired in the air: its line from the hand, and the hook where it bit */}
        {present && !duel && (
          <group ref={shotG} visible={false}>
            <mesh ref={shotRope} raycast={() => null}><cylinderGeometry args={[0.014, 0.014, 1, 5]} /><meshBasicMaterial color="#d8d2c0" /></mesh>
            <mesh ref={shotHook} raycast={() => null}><boxGeometry args={[0.18, 0.08, 0.12]} /><meshBasicMaterial color="#9ca3af" /></mesh>
          </group>
        )}
        {present && !duel && followers.filter((c) => !aboard.includes(c) && !inFight.has(c.id)).map((c, i) => (
          <Follower key={`${hereId}:${c.id}`} companion={c} index={i} feet={feet} open={open} height={followerHeight} onTap={active ? () => onAct?.({ type: "companion", id: c.id }) : undefined} carts={cartsOf(c.id)} biome={biome} onCart={active ? (id) => onAct?.({ type: "cart", id }) : undefined} swimming={() => swimNow() && !afloatRef.current} />
        ))}
        {/* The party's carts left here */}
        {present && !duel && carts.filter((c) => c.parked && (inside ? c.parked.areaId === inside.id : buildingIds.has(c.parked.areaId))).map((c) => (
          <group key={c.id} position={[c.parked!.x + 0.5, pieceFloor({ x: c.parked!.x, y: c.parked!.y, w: 1, h: 1 }), c.parked!.y + 0.5]}>
            <CartModel full={Math.min(1, c.pack.length / 8)} biome={biome} />
            <Label at={[0, 1.2, 0]} size={0.22} color="#fde68a">{c.name}</Label>
            {active && !placing && <Hit at={[0, 0.5, 0]} size={[0.9, 1, 1.3]} onTap={() => walkTo(around(c.parked!.x, c.parked!.y), () => onAct?.({ type: "cart", id: c.id }))} label={c.name} />}
          </group>
        ))}
        {/* The party's base: what it has set down here (shared/logic bases.ts), tapped to be opened */}
        {present && !duel && piecesHere.map(({ piece }) => {
          const [sx, sy] = piece.face % 2 ? [piece.h, piece.w] : [piece.w, piece.h];
          return (
            <group key={piece.id} position={[piece.x, pieceFloor(piece), piece.y]}>
              <BasePieceModel look={piece.look} biome={biome} w={piece.w} h={piece.h} face={piece.face} />
              <Label at={[sx / 2, piece.role === "shelter" ? 1.7 : 1.0, sy / 2]} size={0.22} color="#fde68a">{piece.name}</Label>
              {active && !placing && <Hit at={[sx / 2, 0.5, sy / 2]} size={[sx, 1, sy]} onTap={() => walkTo(around(piece.x, piece.y, sx, sy), () => onAct?.({ type: "piece", id: piece.id }))} label={piece.name} />}
            </group>
          );
        })}
        {present && !duel && placing && ghostSpot() && (
          <group position={[ghostSpot()!.x, inside?.layout ? floorAt(inside.layout, ghostSpot()!.x - inside.layout.x + 0.5, ghostSpot()!.y - inside.layout.y + 0.5) : groundSq(ghostSpot()!.x, ghostSpot()!.y), ghostSpot()!.y]}>
            <BasePieceModel look={placing.look} biome={biome} w={placing.w} h={placing.h} face={placingFace} ghost />
          </group>
        )}
      </group>

      <Probe
        locate={(key) => {
          const [what, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
          // In a fight: the fighters, and the squares of the streets, roofs and catwalks by their height
          if (duelRef.current || (duel && key.startsWith("sq:"))) {
            const fighters = useCombat.getState().combatants;
            const fighter = key === "me" ? fighters.find((c) => c.isPlayer) : key.startsWith("foe:") ? fighters.filter((c) => !onPartySide(c) && c.hp > 0)[Number(id) || 0] : undefined;
            if (fighter) return [(fighter.x ?? 0) + 0.5 - cx, duelHigh(fighter.z, (fighter.x ?? 0) + 0.5, (fighter.y ?? 0) + 0.5) + 0.6, (fighter.y ?? 0) + 0.5 - cz];
            const piece = what === "asset" ? useCombat.getState().arena.assets.find((a) => a.id === id) : undefined;
            if (piece) return [piece.x + piece.w / 2 - cx, duelHigh(piece.z, piece.x + piece.w / 2, piece.y + piece.h / 2) + 0.5, piece.y + piece.h / 2 - cz];
            if (what === "sq") {
              const [qx, qy, qz = 0] = id.split(",").map(Number);
              return [qx + 0.5 - cx, duelHigh(qz, qx + 0.5, qy + 0.5) + 0.05, qy + 0.5 - cz];
            }
          }
          if (key === "me") return [feet.current.x + 0.5 - cx, heightNow() + 0.6, feet.current.y + 0.5 - cz];
          if (what === "sq") {
            const [qx, qy] = id.split(",").map(Number);
            const l = inside?.layout;
            return [qx + 0.5 - cx, l ? levelY(l) + rampAt(l, qx - l.x + 0.5, qy - l.y + 0.5) : groundSq(qx, qy), qy + 0.5 - cz];
          }
          if (what === "sign") {
            const sign = street.signs.find((s) => s.exit.to === id);
            return sign && [sign.x + 0.5 - cx, groundSq(sign.x, sign.y) + 0.8, sign.y + 0.5 - cz];
          }
          if (what === "vehicle") {
            const boat = boats.find((b) => b.v.id === id);
            if (boat) return [boat.x + 0.5 - cx, groundSq(boat.x, boat.y) + 0.6, boat.y + 0.5 - cz];
            const rig = street.rigs.find((r) => r.v.id === id);
            return rig && [rig.x + 0.5 - cx, groundSq(rig.x, rig.y) + 0.6, rig.y + 0.5 - cz];
          }
          // Something in a wall or on a floor, by the kind of thing it is or by what it stands for
          for (const room of rooms) {
            const l = room.layout;
            const a = l?.assets.find((x) => x.id === id || (what !== "asset" && x.kind === what && (x.ref === id || x.to === id || room.id === id)));
            if (!l || !a) continue;
            const now = a.kind === "npc" ? whereNow(a.id) : undefined;
            if (now) return [l.x + now.x + 0.5 - cx, levelY(l) + 0.6, l.y + now.y + 0.5 - cz];
            const at = a.side ? onWall(l, a) : { x: a.x + a.w / 2, z: a.y + a.h / 2 };
            // (up the floor of a flight, where the thing is drawn: a door at the head of a switchback is a floor up)
            return [l.x + at.x - cx, levelY(l) + rampAt(l, a.x + 0.5, a.y + 0.5) + 0.6, l.y + at.z - cz];
          }
          return undefined;
        }}
      />
      {shootSession && <ShooterLayer key={shootSession.id} session={shootSession} ctx={shootCtx} />}
      {shootSession && <FightLights key={`lights-${shootSession.id}`} session={shootSession} ctx={shootCtx} />}
      {/* (every lit blade a figure holds lights what is round it: interiors/limbs.ts GLOWS) */}
      <GlowLights />
      {board && <BoardTable {...board} />}
      {board ? <BoardRig at={board.at} way={board.ways[0]} r={board.r} /> : mode !== "overhead" && viewing ? (
        <ViewRig mode={mode} start={startYaw()} feet={() => [feet.current.x + 0.5 - cx, heightNow() + air.current.y, feet.current.y + 0.5 - cz]} facing={facing} step={stepToward} />
      ) : (
        <Rig target={focus} offset={opened ? [0, reach * 0.95, reach * 0.75] : [-reach * 0.75, reach * 0.75, reach * 0.6]} min={4} max={120} fov={45} follow={eye} ground={reliefGround && !underground ? (x, z) => groundY(x + cx, z + cz) : undefined} />
      )}
      <DistanceDetail />
      <Sky indoors={opened && !openAir(opened) && !formOf(opened) ? 1 : 0} look={look} ground={-0.05} fog={[150, 480]} floor={!groundTex && !water} under={water === "under" && !(opened && !openAir(opened))} />
    </GroundContext.Provider>
  );
}

// The map of the campaign's world: the galaxy, a system, a planet, a settlement, or a building
// and the ground round it, whichever is being looked at; stock scenery for a campaign that has
// no generated world
export default function LocalMap({ world, hereId, viewId, selectedId, onAct, locked, reveal }: LocalMapProps = {}) {
  if (!world || !hereId || !world.areas[hereId]) return <Scenery />;
  const view = world.areas[viewId ?? ""] ?? world.areas[viewOf(world, hereId)];
  // The buildings of a district share one scene, so going from one to the next does not rebuild it
  if (view.kind === "building") return <BuildingScene key={districtAt(world, view.id)?.id ?? view.id} world={world} building={view} hereId={hereId} selectedId={selectedId} onAct={onAct} locked={locked} reveal={reveal} />;
  if (view.kind === "system" || view.kind === "planet" || view.kind === "settlement") return <WorldLayer world={world} view={view} hereId={hereId} selectedId={selectedId} onAct={onAct} />;
  return <GalaxyMap world={world} hereId={hereId} selectedId={selectedId} onAct={onAct} />;
}

// Local map terrain and objects
function Scenery() {
  const { currentLocation } = useMap();
  const terrainRef = useRef<THREE.Mesh>(null);
  const playerRef = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const [subscribe, getKeys] = useKeyboardControls();
  
  // Textures
  const terrainTexture = useTexture("/textures/grass.png");
  terrainTexture.wrapS = terrainTexture.wrapT = THREE.RepeatWrapping;
  terrainTexture.repeat.set(20, 20);
  
  // Set initial camera position
  useEffect(() => {
    camera.position.set(0, 10, 10);
    camera.lookAt(0, 0, 0);
  }, [camera]);
  
  // Handle player movement
  useFrame((_, delta) => {
    if (!playerRef.current) return;
    
    const keys = getKeys();
    const speed = 5 * delta;
    
    if (keys.forward) {
      playerRef.current.position.z -= speed;
    }
    
    if (keys.backward) {
      playerRef.current.position.z += speed;
    }
    
    if (keys.leftward) {
      playerRef.current.position.x -= speed;
    }
    
    if (keys.rightward) {
      playerRef.current.position.x += speed;
    }
    
    // Limit player to terrain bounds
    const maxDistance = 45;
    playerRef.current.position.x = Math.max(-maxDistance, Math.min(maxDistance, playerRef.current.position.x));
    playerRef.current.position.z = Math.max(-maxDistance, Math.min(maxDistance, playerRef.current.position.z));
    
    // Camera follows player
    camera.position.x = playerRef.current.position.x;
    camera.position.z = playerRef.current.position.z + 10;
    camera.lookAt(
      playerRef.current.position.x,
      playerRef.current.position.y,
      playerRef.current.position.z
    );
  });
  
  // Generate objects based on location description
  const generateObjects = () => {
    if (!currentLocation) return null;
    
    const objects = [];
    const numObjects = Math.floor(Math.random() * 20) + 10;
    
    for (let i = 0; i < numObjects; i++) {
      const type = Math.random() > 0.7 ? "building" : "tree";
      const x = (Math.random() - 0.5) * 80;
      const z = (Math.random() - 0.5) * 80;
      const scale = Math.random() * 0.5 + 0.5;
      
      objects.push(
        <group key={`object-${i}`} position={[x, 0, z]} scale={[scale, scale, scale]}>
          {type === "building" ? (
            <mesh>
              <boxGeometry args={[3, 4, 3]} />
              <meshLambertMaterial color="#888888" />
            </mesh>
          ) : (
            <mesh>
              <cylinderGeometry args={[0, 1.5, 5, 8]} />
              <meshLambertMaterial color="#228822" />
            </mesh>
          )}
        </group>
      );
    }
    
    return objects;
  };

  return (
    <>
      {/* Terrain */}
      <mesh 
        ref={terrainRef} 
        rotation={[-Math.PI / 2, 0, 0]} 
        receiveShadow
      >
        <planeGeometry args={[100, 100, 32, 32]} />
        <meshLambertMaterial 
          map={terrainTexture} 
          color={0x88bb88}
        />
      </mesh>
      
      {/* Player */}
      <mesh ref={playerRef} position={[0, 1, 0]} castShadow>
        <boxGeometry args={[1, 2, 1]} />
        <meshLambertMaterial color="#4444cc" />
      </mesh>
      
      {/* Environment objects */}
      {generateObjects()}
      
      {/* Location marker */}
      {currentLocation && (
        <group position={[0, 0, 0]}>
          <mesh position={[0, 0.1, 0]}>
            <ringGeometry args={[3, 3.5, 32]} />
            <meshBasicMaterial color="#ffcc00" transparent opacity={0.7} />
          </mesh>
          <Text
            position={[0, 3, 0]}
            fontSize={1.5}
            color="white"
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.05}
            outlineColor="#000000"
          >
            {currentLocation.name}
          </Text>
        </group>
      )}
      
      {/* Controls */}
      <OrbitControls 
        enableZoom={true}
        enablePan={true}
        enableRotate={true}
        minDistance={5}
        maxDistance={50}
      />
      
      {/* Lighting */}
      <ambientLight intensity={0.5} />
      <directionalLight 
        position={[10, 20, 10]} 
        intensity={1} 
        castShadow 
        shadow-mapSize-width={2048} 
        shadow-mapSize-height={2048}
      />
    </>
  );
}
