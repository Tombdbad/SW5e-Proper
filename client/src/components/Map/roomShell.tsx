// A room as it is drawn: its floor, walls, doorways, windows, vault and what stands in it (RoomShell), and what lies beyond it. Moved out of LocalMap.tsx on 2026-12-28.
import { Suspense, useRef, useState, useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { uniqueKeys } from "@/lib/uniqueKeys";
import { spanOf } from "@/lib/stores/useCombat";
import { standsAt, climbAt, bayBerth, SPIRAL, useKindOf, daylight, type Area, type RoomAsset, type RoomLayout, type Ship, type ResourceNode } from "@shared/logic";
import { SIDE_COLORS, type FloorKind } from "./sprites";
import { type Tier, moodOf } from "./interiors/atmosphere";
import { Atmosphere } from "./interiors/Atmosphere.tsx";
import { Stock } from "./interiors/Stock.tsx";
import { CaveDressing, CaveWalls, MaskFloor, RampFloor, RockArch, RockWall } from "./interiors/CaveRoom";
import { PACKS, facing, hasWalls, packOf, wallFilesOf, wallPackOf } from "./interiors/packs";
import { PackWalls, cornerCentre, CORNER_START, bendOf, holeOf, piercedWall, openingHalf, openingSpans, type Bend } from "./interiors/Walls";
import { roof as viewRoof } from "./interiors/aim";
import { packTone, toneColour } from "./interiors/tones";
import { lookOf, wealthOf } from "./interiors/wealth";
import { holdsOf } from "./interiors/stock";
import { useDisplay } from "./interiors/display";
import { portalOf, turnFor, baysFor, type Family } from "./interiors/architecture";
import { awningOf, bayRing, interiorStyleOf, INTERIOR_BAY_MIN_R, kitWallsFor, corridorFamilyOf, corridorPlan, roomKitPlan, curvedBayOf, HALL, type ExtPack, type InteriorStyle } from "./interiors/modular";
import { SEA_Y, CanopyBridge, CanopyPlatform, type CanopyKind, floorLook, timberFloor, FloorSurface, useQuality } from "./siteAssets";
import { WALL_TILE, TIMBER_SET, boxUV, wallMaterial, wallSet, type WallSet } from "./surfaces";
import { useRoomLights, curvedKind, ringSpan, Figure, Chest, NodeModel, DoorVoid, RoundedFloor, CornerWall, ModRoomPieces, ModBays, BridgeWalk, TubeWalk, openingOutline, type ShipFaction } from "./models";
import { CurvedPiece, DoorLeaf, ModIntPiece, Opening } from "./roomPieces";
import { Furniture, ArchPiece, ModPiece } from "./furniture";
import { ShipModel, ShipDoor, ShipViewOut, SideRamp, Turbolift, shipMakeOf } from "./shipModels";
import { UNITS_PER_M } from "./creatureModels";
import { hue, type Style } from "./kit";
import { outline, outlineAt, outlineOf, wallStretches, type Outline, type Side as FootSide } from "@shared/logic/footprint";
import { Ascent, RingRail, SlopedRail, SpiralStair, SpiralWell, StairsAsset } from "./stairs";
import { useClock, CLOCK_STEP, minuteNow, type V3, Box, Cyl, RAMP_DECK, RUSTIC, Balustrade, canopyRails, Label, Hit, Solids, LEVEL_H, levelY, rise, rampAt, BALUSTRADE_HEIGHT, ring, along, PEN_BEASTS } from "./mapParts";

// The painted berth of a ship that is not in it: one out on a voyage (its pilot is off with it), the place it
// will come back to, or one kept for visitors, so that a hangar is not drawn empty without saying why
function Berth({ w, h, name, note }: { w: number; h: number; name: string; note: string }) {
  return (
    <>
      <Box at={[w / 2, 0.02, h / 2]} size={[w, 0.04, h]} color="#2f3a45" />
      {[[0.1, 0.1], [w - 0.1, 0.1], [0.1, h - 0.1], [w - 0.1, h - 0.1]].map(([x, z], i) => <Box key={i} at={[x, 0.08, z]} size={[0.5, 0.06, 0.5]} color="#f5d342" />)}
      <Label at={[w / 2, 0.9, h / 2]} size={0.34} color="#f5d342">{`${name}: ${note}`}</Label>
    </>
  );
}

// What a berth of a hangar shows: its ship, which comes in or goes out by the clock (the minute between ticks, see `bayBerth`), or the
// painted berth. `rise` is how high it goes to be clear of the roof. Going out it lifts clear of the roof, then pitches its bow (+x) up
// and climbs away, faster and faster, until it is out of sight; coming in it is the same flight the other way: in from far off astern,
// bow down, levelling out over its berth and settling (2026-10-26, the user: ships vanished once they were over the building)
const BAY_CLIMB = 0.35; // the share of the move spent straight up out of the roof
const BAY_FAR = 260; // how far off (squares) a ship is when it is gone from sight
export function BayBerth({ room, asset, based, ceiling, rise: up = 8 }: { room: Pick<Area, "id" | "ships">; asset: RoomAsset; based?: Ship[]; ceiling?: number; rise?: number }) {
  const group = useRef<THREE.Group>(null);
  const pivot = useRef<THREE.Group>(null);
  const [shown, setShown] = useState(() => bayBerth(room, asset, based, minuteNow()));
  const was = useRef("");
  const keyOf = (b: ReturnType<typeof bayBerth>) => `${b.ship?.id ?? ""}|${b.away}`;
  useFrame(() => {
    const b = bayBerth(room, asset, based, minuteNow());
    const g = group.current;
    if (g) {
      if (b.lift <= BAY_CLIMB) {
        g.position.set(0, (b.lift / BAY_CLIMB) * up, 0);
        if (pivot.current) pivot.current.rotation.z = 0;
      } else {
        const t = (b.lift - BAY_CLIMB) / (1 - BAY_CLIMB);
        const away = t * t * BAY_FAR;
        // out along the bow going, in from astern coming
        g.position.set((b.leaving ? 1 : -1) * away, up + away * 0.45, 0);
        if (pivot.current) pivot.current.rotation.z = (b.leaving ? 1 : -1) * Math.min(0.55, t * 2.2);
      }
      g.visible = b.lift < 0.97;
    }
    if (keyOf(b) !== (was.current || keyOf(shown))) setShown(b);
    was.current = keyOf(b);
  });
  return (
    <>
      <group ref={group}>
        {/* the ship turns about its middle */}
        <group ref={pivot} position={[asset.w / 2, 0, asset.h / 2]}>
          <group position={[-asset.w / 2, 0, -asset.h / 2]}>{shown.ship && <ShipModel ship={shown.ship} w={asset.w} h={asset.h} ceiling={ceiling} perMetre={UNITS_PER_M} />}</group>
        </group>
      </group>
      {!shown.ship && <Berth w={asset.w} h={asset.h} name={asset.name} note={shown.away ? "away on a voyage" : "free for visiting ships"} />}
    </>
  );
}

// Two panels of a roof that slide apart and together: the door of a hangar on a world whose air is no good
// to breathe, over the ships inside. They are open only for a ship coming or going (`door`, from 0 to 1, is
// read each frame from the clock).
// The roof of a hangar opens from its middle. Each half is three telescoping sections: as it opens the sections slide toward the wall
// and each rises a little over the one below, so they nest and no section reaches past the building. (`door` is how open the roof is:
// 0 shut, 1 open.)
export function HangarRoof({ width, height, y, door }: { width: number; height: number; y: number; door: () => number }) {
  const sections = useRef<(THREE.Group | null)[]>([]);
  const span = width / 2 / 3;
  useFrame(() => {
    const open = door();
    for (let side = 0; side < 2; side++) {
      const wall = side === 0 ? 0 : width;
      const sign = side === 0 ? 1 : -1;
      for (let k = 0; k < 3; k++) {
        const g = sections.current[side * 3 + k];
        if (!g) continue;
        // shut, a section sits in its third of the half (k 0 at the wall, 2 at the middle); open, all three are at the wall's third
        const shut = wall + sign * (k + 0.5) * span;
        const opened = wall + sign * span / 2;
        g.position.x = shut + (opened - shut) * open;
        g.position.y = y + k * 0.16 * open;
      }
    }
  });
  return (
    <>
      {[0, 1].map((side) =>
        [0, 1, 2].map((k) => (
          <group key={`${side}-${k}`} ref={(el) => { sections.current[side * 3 + k] = el; }} position={[(side === 0 ? 1 : -1) * (k + 0.5) * span + (side === 0 ? 0 : width), y, height / 2]}>
            <Box at={[0, 0, 0]} size={[span - 0.03, 0.14, height + 0.1]} color="#59636d" />
            <Box at={[0, 0.1, 0]} size={[span - 0.2, 0.06, height - 0.3]} color="#3a434c" />
          </group>
        )),
      )}
    </>
  );
}


export const FLOORS: Record<FloorKind, string> = { plating: "#1d2530", hangar: "#232a31", sand: "#8f7447", rock: "#3a3835", stone: "#45423d", clay: "#4a3a2d" };
export const WAY_COLORS = { door: "#f59e0b", locked: "#f87171", exit: "#4ade80", secret: "#c084fc", window: "#7dd3fc" };
export const WALL_HEIGHT = 0.8;
const FULL_WALL_HEIGHT = 3.0;
// The rock roof of a cave in the eye views: highest over the middle of a chamber, lower towards its walls (CaveRoom caveShellGeometry)
const CAVE_ROOF = 3.5;
const WALL_THICK = 0.16;
export const isWay = (a: RoomAsset) => !!a.side && a.kind !== "window";

// A door, way out, secret way or window, drawn along x about the origin, its frame in the
// building's style (arched, rounded or square; round windows in hulls)
// (a window by its size: a slit, a small pane, a window one climbs through, a great window; shared/logic "Windows")
// (2026-11-03, the user: the windows were too small to light a room: a large one is now 1.1 m wide and 1.1 m high, a great one 1.6 by 1.5)
export const PANE_SCALE: Record<string, V3> = { slit: [0.3, 1.9, 1], small: [0.85, 1.4, 1], large: [1.3, 2.3, 1], wide: [1.9, 3.1, 1] };
export const paneScaleOf = (kind: string, pane?: RoomAsset["pane"]): V3 | undefined => (kind === "window" ? PANE_SCALE[pane?.size ?? "small"] ?? [1, 1, 1] : undefined);
// Where a door, way out or window of a room's wall stands (2026-10-26): on the wall line (`outline`) across from its square, so on the
// curve of a round room; turned along the line there (the turn `onWall` gives on a straight side), and bent onto it where it curves
export interface WayPlace {
  a: RoomAsset;
  s: number;
  at: [number, number];
  turn: number;
  bend?: Bend;
}
export function wayPlace(line: Outline, width: number, height: number, a: RoomAsset): WayPlace {
  const side = a.side as FootSide;
  const s = outlineOf(line, width, height, side, side === "n" || side === "s" ? a.x : a.y);
  // the way the wall's own x runs along the line: the north and west sides with it, the south and east against it
  const sigma = side === "n" || side === "w" ? 1 : -1;
  const point = outlineAt(line, s);
  return { a, s, at: point.p, turn: Math.atan2(-sigma * point.t[1], sigma * point.t[0]), bend: bendOf(line, s, sigma) };
}
// Where a room stands against a round or oval room of its floor (a corridor to it, 2026-10-26, the user: "Corridors for round/oval
// buildings should meet the curved wall with a matching radius"): the stretch [a, b] of the room's side that the round room's bounding
// square shares (in the room's own squares), how far beyond that side the round room's curve lies at each point along it (`depth`), and
// where a door of the room on that stretch stands: on the round room's curve, as the round room's own door there does
export interface Meet {
  side: FootSide;
  a: number;
  b: number;
  depth: (u: number) => number;
  place: (a: RoomAsset) => WayPlace | undefined;
}
// What fills the room out to the round room's curve beyond its side: a slab `height` high from `y` (the floor of the room looked into,
// or the body of its closed block), the room's side on one edge and the curve on the other
export function MeetFill({ meet, width, height, y, h, color, wall }: { meet: Meet; width: number; height: number; y: number; h: number; color: string; wall?: WallSet }) {
  const geometry = useMemo(() => {
    const n = 16;
    const us = Array.from({ length: n + 1 }, (_, i) => meet.a + ((meet.b - meet.a) * i) / n);
    if (Math.max(...us.map(meet.depth)) < 0.01) return null;
    // points (x, z) of the room's plan: along its side, then back along the curve
    const at = (u: number, d: number): [number, number] => (meet.side === "e" ? [width + d, u] : meet.side === "w" ? [-d, u] : meet.side === "s" ? [u, height + d] : [u, -d]);
    const points = [...us.map((u) => at(u, 0)), ...[...us].reverse().map((u) => at(u, meet.depth(u)))];
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z))), { depth: h, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(Math.PI / 2);
    g.translate(0, h, 0);
    const uv = boxUV(g, 1 / WALL_TILE);
    g.dispose();
    return uv;
  }, [meet.side, meet.a, meet.b, width, height, h]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} position={[0, y, 0]} castShadow receiveShadow>
      {wall ? <primitive attach="material" object={wallMaterial(wall, { tint: color })} /> : <meshLambertMaterial color={color} />}
    </mesh>
  );
}
// The square of wall a door or window is set in: whole but for the frame's outer outline (models.tsx `openingOutline`), so that only
// what is inside the frame is open (a window's square was open from the floor up, beside and under the frame, and an arched doorway's
// square open over the arch); bent onto a curved wall; `lift` raises the opening in a room whose floor climbs. `span` is the stretch of wall it
// takes, along its own x (a large or great window more than a square: `openingSpans`)
function PiercedWall({ kind, pane, style, wallH, lift = 0, bend, color, wall, span }: { kind: RoomAsset["kind"]; pane?: RoomAsset["pane"]; style?: Style; wallH: number; lift?: number; bend?: Bend; color: string; wall: WallSet; span?: [number, number] }) {
  const scale = paneScaleOf(kind, pane);
  const geometry = useMemo(() => {
    const hole = holeOf(openingOutline(kind, style, scale).map(([x, y]) => [x, y + lift] as [number, number]));
    const flat = piercedWall(hole, wallH, WALL_THICK, span ?? 1);
    if (!flat) return null;
    const shaped = bend ? bend.apply(flat) : flat;
    if (shaped !== flat) flat.dispose();
    const textured = boxUV(shaped, 1 / WALL_TILE);
    shaped.dispose();
    return textured;
  }, [kind, style?.arch, style?.porthole, scale?.join(","), wallH, lift, bend?.key, span?.join(",")]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return <Solids><mesh geometry={geometry} material={wallMaterial(wall, { tint: color })} castShadow receiveShadow /></Solids>;
}
// A spot at a window pointing out and a little down; its target stands beside it in the same group (a target of its own, outside the scene,
// is in the scene's own frame, which the district's group is moved from)
function WindowSpot({ at, to }: { at: V3; to: V3 }) {
  const light = useRef<THREE.SpotLight>(null);
  const target = useRef<THREE.Object3D>(null);
  useLayoutEffect(() => {
    if (light.current && target.current) light.current.target = target.current;
  });
  return (
    <>
      <spotLight ref={light} position={at} color="#ffcf8a" intensity={5.95} distance={9} decay={2} angle={0.95} penumbra={0.6} userData={{ cluster: true }} />
      <object3D ref={target} position={to} />
    </>
  );
}
// The few lit windows nearest the party light the street for real (a point light each, clustered with the lamps'); the rest only show
// their pane and patch. Chosen twice a second.
export function WindowLights({ windows, feet }: { windows: { id: string; x: number; y: number; lift: number; out: [number, number] }[]; feet: { current: { x: number; y: number } } }) {
  const [near, setNear] = useState<typeof windows>([]);
  const all = useRef(windows);
  all.current = windows;
  const key = windows.map((w) => w.id).join(",");
  useEffect(() => {
    const pick = () => {
      const f = feet.current;
      setNear((was) => {
        const next = [...all.current].sort((a, b) => (a.x - f.x) ** 2 + (a.y - f.y) ** 2 - ((b.x - f.x) ** 2 + (b.y - f.y) ** 2)).slice(0, 6);
        return next.length === was.length && next.every((w, i) => w.id === was[i].id) ? was : next;
      });
    };
    pick();
    const t = window.setInterval(pick, 500);
    return () => window.clearInterval(t);
  }, [key]);
  return (
    <>
      {/* (a spot, not a point light: a light standing out from the wall that shines every way lit the wall the window is in; a cone that points
          outward, wider than the window's light needs to be, has the wall wholly behind it) */}
      {near.map((w) => <WindowSpot key={w.id} at={[w.x + w.out[0] * 0.5, w.lift + 1.3, w.y + w.out[1] * 0.5]} to={[w.x + w.out[0] * 6, w.lift + 0.2, w.y + w.out[1] * 6]} />)}
    </>
  );
}

// A doorway's leaf swings (or rolls up, for a hangar) when it is tapped, and shuts again when it is tapped once more. Its leaf is of what
// the room's walls are (`wall`, the room's wall set); `bend` lays it and its frame on a curved wall
export function Doorway({ kind, color, label, onTap, style, pane, name = "", wall, tint, bend, rock, portal, deep, ship, kit }: { kit?: InteriorStyle; ship?: { make: ShipFaction; out: 1 | -1 }; deep?: number; portal?: { family: Family; wall: string; pack?: ExtPack | null }; kind: RoomAsset["kind"]; color: string; label?: string; onTap?: () => void; style?: Style; pane?: RoomAsset["pane"]; name?: string; wall?: WallSet; tint?: string; bend?: Bend; rock?: { biome: string; tier: Tier; seed: number; outside?: boolean } }) {
  const [open, setOpen] = useState(false);
  const isDoor = kind === "door" || kind === "exit";
  // A cave's ways (2026-10-30, the user: "The entry to caves (a standard door) looks all wrong"): no frame and no leaf; the way out is an
  // arch of rock (with the dark of the cave behind it, seen from outside), a way between its rooms the rock's own opening
  if (rock && (isDoor || kind === "secret")) {
    return (
      <>
        {kind === "exit" && <RockArch biome={rock.biome} tier={rock.tier} seed={rock.seed} dark={!!rock.outside} />}
        {label && <Label at={[0, kind === "exit" ? 2.9 : 1.9, 0]} size={0.3} color={color}>{label}</Label>}
        {onTap && <Hit at={[0, 0.75, 0]} size={[1, 1.5, 0.9]} onTap={onTap} label={label ?? kind} />}
      </>
    );
  }
  const mode = /hangar|bay|dock/i.test(name) ? "rise" : "hinge";
  const metal = /hangar|bay|dock|gate|vault|cell|airlock/i.test(name);
  const tap = onTap ? () => { setOpen((o) => !o); onTap(); } : undefined;
  // A ship's (models.tsx "A ship's inside"): the boarding ramp let down through its wall, its doors in the maker's shape, its glass looking out
  if (ship && kind === "furniture" && /^boarding ramp/i.test(name)) {
    return (
      <>
        <SideRamp make={ship.make} out={ship.out} />
        {label && <Label at={[0, 1.9, 0]} size={0.3} color={color}>{label}</Label>}
        {onTap && <Hit at={[0, 0.75, 0]} size={[1, 1.5, 0.9]} onTap={onTap} label={label ?? name} />}
      </>
    );
  }
  if (ship && isDoor && !bend && mode === "hinge") {
    return (
      <>
        <ShipDoor make={ship.make} open={open} color={color} />
        {open && <DoorVoid deep={deep} />}
        {label && <Label at={[0, 1.9, 0]} size={0.3} color={color}>{label}</Label>}
        {tap && <Hit at={[0, 0.75, 0]} size={[1, 1.5, 0.9]} onTap={tap} label={label ?? kind} />}
      </>
    );
  }
  return (
    <>
      <Opening kind={kind} color={color} style={style} scale={kind === "window" && pane ? PANE_SCALE[pane.size] : undefined} bend={bend} />
      {ship && kind === "window" && !bend && <ShipViewOut outline={openingOutline("window", style, paneScaleOf(kind, pane))} out={ship.out} wide={pane?.size === "wide"} />}
      {portal && isDoor && !bend && <ArchPiece name={portalOf(portal.family)} wall={portal.wall} thatch={portal.family === "timber"} timber={portal.family === "timber"} pack={portal.pack} position={[0, 0, 0.13]} />}
      {/* (what shades the door from the street, by the pack: the desert's awning on poles, the frontier's canvas) */}
      {portal?.pack && isDoor && !bend && awningOf(portal.pack) && <ModPiece name={awningOf(portal.pack)!} pack={portal.pack} wall={portal.wall} position={[0, 0, 0.02]} />}
      {/* (the dark of the way beyond shows only while the leaf is open: drawn in front of a shut leaf it hid the door, 2026-11-12) */}
      {isDoor && open && <DoorVoid style={style} bend={bend} deep={deep} />}
      {isDoor && <DoorLeaf open={open} mode={mode} metal={metal} style={style} wall={wall} tint={tint} bend={bend} kit={kit} />}
      {label && <Label at={[0, kind === "window" || kind === "secret" ? 1.2 : 1.9, 0]} size={0.3} color={color}>{label}</Label>}
      {tap && <Hit at={[0, 0.75, 0]} size={[1, 1.5, 0.9]} onTap={tap} label={label ?? kind} way={kind !== "window"} yields={kind === "window"} />}
    </>
  );
}

// Something standing on the floor that glides to a new square when it is moved (a crate shoved
// by the Force) instead of jumping there: a short hop and a turn on the way
export function Glide({ x, y, z = 0, children }: { x: number; y: number; z?: number; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const move = useRef<{ from: THREE.Vector3; to: THREE.Vector3; start: number } | null>(null);
  const placed = useRef("");
  const key = `${x},${y},${z}`;
  useLayoutEffect(() => {
    const g = group.current;
    if (!g) return;
    const to = new THREE.Vector3(x, z, y);
    if (!placed.current) g.position.copy(to);
    else if (placed.current !== key) move.current = { from: g.position.clone(), to, start: performance.now() };
    placed.current = key;
  }, [key]);
  useFrame(() => {
    const m = move.current;
    const g = group.current;
    if (!m || !g) return;
    const far = m.from.distanceTo(m.to);
    const t = Math.min(1, (performance.now() - m.start) / (260 + far * 90));
    g.position.lerpVectors(m.from, m.to, 1 - (1 - t) ** 3);
    g.position.y += Math.sin(Math.PI * t) * Math.min(0.7, 0.12 + far * 0.08);
    g.rotation.y = Math.sin(Math.PI * t) * 0.3;
    if (t >= 1) {
      move.current = null;
      g.position.copy(m.to);
      g.rotation.y = 0;
    }
  });
  return <group ref={group}>{children}</group>;
}

export function RoomShell({ width, height, assets, floor, wall, ships = [], bay, walls = true, fullWalls = false, railing = "", tallWalls = false, ceiling = false, hangarDoor, wallHeight, aside, floorless, wallTop, slab, capped, looted, nodeOf, wayColor, wayLabel, onFloor, onAsset, plan, corners, style, mood, biome, like, meets = [], lightKey, canopy, shipKit, children }: {
  width: number;
  // A ship's room (its building's `kit:` tag): the maker's doors, glass with a view out and turbolift (models.tsx, "A ship's inside")
  shipKit?: string;
  // The room is of a tree or stilt village (shared/logic canopyOf): a deck, a bridge or a rope bridge of it is drawn from on it as it is from outside
  canopy?: CanopyKind;
  // Which switch this room's lights are on (useRoomLights): a room with light fittings has a switch by its first door
  lightKey?: string;
  // The walls this high, whatever the view (an arena's floor: up to its first tier)
  wallHeight?: number;
  // A part of the stairwell stood in, seen from the part beside it (interiors/architecture.ts wellLook): `aside`, it is not the room stood in (the camera's roof
  // is not its own); `floorless`, no floor slab (the flight under it is what is seen there); `wallTop`, its walls stop that high, under the part drawn on it;
  // `slab` and `capped`, a flight's treads open beneath and the wall between its flights up to its top (Switchback)
  aside?: boolean;
  floorless?: boolean;
  wallTop?: number;
  slab?: boolean;
  capped?: boolean;
  // The world's biome, for the wall set of a room with no mood (a roof, a gallery, a room looked down into): the walls were plaster there,
  // whatever the building was of (2026-10-27, the user: texture clashes on walls)
  biome?: string;
  // A room whose walls are another room's (a gallery's balustrade is its host's, a roof's parapet is the room under it): its pack and wall set
  like?: { buildingType: string; roomName: string; kit?: string };
  // Where the room stands against a round room's curve (`meetsOf`): it is filled out to the curve, and its doors there stand on it
  meets?: Meet[];
  height: number;
  // How far each outside corner is rounded: north-west, north-east, south-east, south-west
  corners?: [number, number, number, number];
  // The building's look, for its doors and windows
  style?: Style;
  // What this room is, for its light, its air and what is in it (interiors/): the kind of building, the room's name, the world
  mood?: { buildingType: string; roomName: string; biome: string; kit?: string };
  // The room's level and what it is, for stairs, lifts and ladders (their floor rises)
  plan?: Pick<RoomLayout, "level" | "aloft" | "form" | "climb" | "width" | "height" | "mask" | "switchback" | "well" | "ramp" | "shape" | "open" | "tube">;
  assets: RoomAsset[];
  floor: FloorKind;
  wall: string;
  ships?: Ship[];
  // The hangar these are the berths of, whose ships come and go by the clock (with the ships that belong to it)
  bay?: { room: Pick<Area, "id" | "ships">; based?: Ship[] };
  // Open ground has no walls, only posts at its corners
  walls?: boolean;
  // Walls as high as a room's, for the views from the character's eyes (the overhead view keeps them low to look over)
  fullWalls?: boolean;
  // A gallery's walls are its balustrade (BALUSTRADE_HEIGHT)
  // The sides that are a balustrade ("n", "e", "s", "w"): a gallery's edge that overlooks the room below
  railing?: string;
  // A two-storey room is its full height when it is looked into (so that a gallery over it has room above its rail)
  tallWalls?: boolean;
  // A ceiling over the room, for those views too: what is overhead there is the room's own roof, not the sky
  ceiling?: boolean;
  // A hangar whose roof slides open (2026-12-05): how open it is now, 0 shut to 1 open; its roof is drawn instead of a ceiling, and the ships at its berths come and go through it
  hangarDoor?: () => number;
  looted?: (asset: RoomAsset) => boolean;
  // The resource node a cache stands for, if it is one
  nodeOf?: (asset: RoomAsset) => ResourceNode | undefined;
  wayColor?: (asset: RoomAsset) => string;
  wayLabel?: (asset: RoomAsset) => string | undefined;
  // A square of the floor, or something in the room, was tapped
  onFloor?: (x: number, y: number) => void;
  onAsset?: (asset: RoomAsset) => void;
  children?: ReactNode;
}) {
  // What the shop shows today (a droid dealer's droids and parts), set by Play
  const onShow = useDisplay();
  // (the maker of a ship this room is aboard: its own kit, or the starship's that its mood or the room it is like names)
  const shipMake = shipMakeOf(shipKit ?? [mood, like].find((m) => m?.buildingType === "starship")?.kit);
  // (a shelf or counter standing on a round room's ring of squares inside its curve: drawn along the curve, CurvedPiece)
  const ringed = (a: RoomAsset) => {
    if (!plan?.shape || a.kind !== "furniture" || !curvedKind(a.name) || !ringSpan(a, width, height)) return false;
    const off = (x: number, y: number) => x < 0 || y < 0 || x >= width || y >= height || !standsAt(plan as RoomLayout, x, y);
    for (let y = a.y; y < a.y + a.h; y++) for (let x = a.x; x < a.x + a.w; x++) if (off(x - 1, y) || off(x + 1, y) || off(x, y - 1) || off(x, y + 1)) return true;
    return false;
  };
  // A cave has walls of rock and a rim of formations; every room has the light, the air and the stock its kind of place would
  // (interiors/): its wealth turns the furniture's browns, steels and golds into its own woods, metal and trim
  const detail = useQuality((q) => q.tier);
  // Whether the room's lights are on (they are, unless switched off), and the switch
  const lightsOn = useRoomLights((s) => !(lightKey && s.off[lightKey]));
  const toggleLights = useRoomLights((s) => s.toggle);
  // The daylight now (0 at night): the mood's shaft of light is only drawn by day, and where no window lets a real one in
  const dayNow = daylight(useClock((c) => Math.floor(c.minutes / CLOCK_STEP) * CLOCK_STEP));
  const rocky = !!mood && mood.buildingType === "cave";
  // A cave room whose floor winds (layout.mask): floor squares, rock round them, no straight walls; a cave's sloping passage (a stairs
  // room, 2026-10-30) has the whole of its rectangle for floor, and the same rock round it
  const fullMask = useMemo(() => Array.from({ length: height }, () => "#".repeat(width)), [width, height]);
  const mask = rocky ? plan?.mask ?? (plan?.form ? fullMask : undefined) : undefined;
  const ceilingColour = rocky ? "#34302b" : mood && /starship/.test(mood.buildingType) ? "#3a424b" : "#8c8a84";
  const wealth = mood ? wealthOf(mood.buildingType, mood.roomName) : null;
  const look = useMemo(() => (wealth && mood ? lookOf(wealth, mood.biome) : undefined), [wealth, mood?.biome]);
  const atmosphere = useMemo(() => (mood && wealth ? moodOf(mood.buildingType, mood.roomName, wealth, mood.biome) : null), [mood?.buildingType, mood?.roomName, mood?.biome, wealth]);
  // The squares that are taken (furniture, and the ways in and the squares beside them), as a string that only changes when they do
  const takenKey = useMemo(() => {
    const set = new Set<string>();
    for (const a of assets) {
      if (a.side) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) set.add(`${a.x + dx},${a.y + dy}`);
      else for (let x = a.x; x < a.x + a.w; x++) for (let y = a.y; y < a.y + a.h; y++) set.add(`${x},${y}`);
    }
    return [...set].sort().join(";");
  }, [assets]);
  // A shaft's walls run up with the floor
  const climbs = plan?.climb ? rise(plan as RoomLayout) : 0;
  // (a tree or stilt village's deck, bridge or rope bridge: drawn as from outside, siteAssets CanopyPlatform, CanopyBridge)
  const canopyWay = !!canopy && !!plan?.aloft && (plan.form === "corridor" || plan.form === "walkway" || plan.form === "balcony");
  // (seen from overhead, a switchback's walls stop at its landing, so that both flights can be looked into)
  // (a roof terrace or a balcony keeps its waist-high parapet in the eye views too: 2026-10-27, the user)
  const parapet = plan?.form === "roof" || plan?.form === "balcony";
  // A grand room is two or three storeys high under a vault, in the eye views (vaultOf)
  const vault = mood && fullWalls && ceiling && !mask && !plan?.form ? vaultOf(mood.buildingType, mood.roomName, width, height) : 0;
  const wallH = wallTop ?? (wallHeight ?? (vault ? LEVEL_H * Math.max(vault, tallWalls ? 2 : 1) - 0.2 : tallWalls ? LEVEL_H * 2 - 0.2 : fullWalls && !parapet ? FULL_WALL_HEIGHT : WALL_HEIGHT)) + (plan?.switchback && !fullWalls ? climbs / 2 : climbs);
  // The ceiling stays at the room's height where the walls are a balustrade (a gallery)
  const ramp = (x: number, y: number) => (plan?.climb ? rampAt(plan as RoomLayout, x + 0.5, y + 0.5) : 0);
  // (a cave's way between floors is a slope of rock, not steps: the user, 2026-10-30)
  const sloped = rocky && !!plan?.climb && !plan.switchback;
  const slopeKey = sloped ? `${plan!.climb!.toward}:${climbs}` : "";
  const slope = useMemo(() => (sloped ? (x: number, z: number) => climbAt(plan as RoomLayout, x, z) * climbs : undefined), [slopeKey, width, height]);
  // The camera over the shoulder keeps under the roof (aim.ts `roof`): its height over the floor where one stands
  const roofAbove = ceiling && walls && !aside ? (mask ? CAVE_ROOF - 0.55 : wallH - climbs) : null;
  useEffect(() => {
    if (roofAbove === null) return;
    viewRoof.above = roofAbove;
    return () => { if (viewRoof.above === roofAbove) viewRoof.above = null; };
  }, [roofAbove]);
  // The kit this room is furnished and walled from, and its palette
  // (a room that is `like` another has that room's walls but none of its furniture, light or air: `pack` is for the walls only)
  const wallPack = mood && !rocky ? wallPackOf(mood.buildingType, mood.kit) : like ? wallPackOf(like.buildingType, like.kit) : undefined;
  const pack = mood && !rocky ? packOf(mood.roomName, mood.buildingType, mood.kit) : undefined;
  const wallLook = useMemo(() => (wallPack ? packTone(PACKS[wallPack], wall) : undefined), [wallPack, wall]);
  const packLook = useMemo(() => (pack === wallPack ? wallLook : pack ? packTone(PACKS[pack], wall) : undefined), [pack, wallPack, wallLook, wall]);
  // (the huts of a tree or stilt village are walled in planks inside, as they are outside: surfaces.tsx TIMBER_SET)
  const wallTexture = canopy ? TIMBER_SET : wallSet(wallPack, mood?.biome ?? biome ?? "");
  const [nw, ne, se, sw] = rocky ? [0, 0, 0, 0] : corners ?? [0, 0, 0, 0];
  const rounded = nw + ne + se + sw > 0;
  // (a tree or stilt village's huts are floored in planks too: siteAssets.tsx `timberFloor`; the roofs and the open decks keep theirs)
  const floorTexture = canopy && plan?.form !== "roof" ? timberFloor() : floorLook(floor, mood?.buildingType, plan?.form === "roof");
  // The wall line round the room (straight sides, a quarter circle at each rounded corner: shared/logic footprint `outline`), where each
  // door, way out and window stands on it (on the curve of a round room), and the wall that is left round them: straight runs and arcs
  const wallLine = useMemo(() => outline(width, height, [nw, ne, se, sw]), [width, height, nw, ne, se, sw]);
  // (asset ids can repeat in a room, so the keys are made unique: React warned of twins 50 to 111 times in a fight, T-004)
  const keyOf = useMemo(() => { const keys = uniqueKeys(assets); return new Map(assets.map((a, i) => [a, keys[i]] as const)); }, [assets]);
  // The interior kit's style for a built room's straight walls, doors, stairs and halls (interiors/modular.ts roomKitPlan), and the corridor kit's family for a corridor of an
  // imperial or hull building (corridorPlan): not a cave, a tree village's hut or a ship's own kit (2026-12-05)
  const built = !!mood && !rocky && !canopy && !shipMake && !mask;
  const kitStyle = built && kitWallsFor(wallPack) ? interiorStyleOf(wallPack, mood!.biome) : null;
  const corrFamily = built && plan?.form === "corridor" && !plan.aloft ? corridorFamilyOf(interiorStyleOf(wallPack, mood!.biome), wallPack) : null;
  // (a ship's boarding ramp is let down through the hull wall it is `toward`: drawn as set in that wall, though it is no way in it)
  const sideRamp = (a: RoomAsset) => !a.side && !!a.toward && !!shipMake && a.kind === "furniture" && /^boarding ramp/i.test(a.name);
  // (a window up a flight's wall stands as high as the floor beside it: from overhead, where the walls are cut low to look in, it was a frame in the air over the
  // stairs, 2026-11-29: it is cut away with the wall it stands in)
  const cutAway = (a: RoomAsset) => !fullWalls && !!plan?.climb && a.kind === "window" && climbAt(plan as RoomLayout, a.x + 0.5, a.y + 0.5) * climbs + 1 > (wallTop ?? WALL_HEIGHT + (plan.switchback ? climbs / 2 : climbs));
  const setIn = useMemo(() => assets.filter((a) => (a.side || sideRamp(a)) && !cutAway(a)).map((a) => (sideRamp(a) ? { ...wayPlace(wallLine, width, height, { ...a, side: a.toward }), a } : meets.map((m) => m.place(a)).find(Boolean) ?? wayPlace(wallLine, width, height, a))), [assets, wallLine, meets, shipMake, fullWalls, wallTop]);
  // (a stretch against a round room has no wall of its own: the round room's curve is the wall there)
  const onLine = (side: FootSide, u: number) => {
    const piece = wallLine.pieces.find((p) => p.kind === "line" && p.side === side);
    if (!piece || piece.kind !== "line") return 0;
    const [px, pz] = side === "n" ? [u, 0] : side === "s" ? [u, height] : side === "w" ? [0, u] : [width, u];
    return piece.start + Math.max(0, Math.min(piece.length, (px - piece.from[0]) * piece.dir[0] + (pz - piece.from[1]) * piece.dir[1]));
  };
  const meetGaps = meets.map((m) => [onLine(m.side, m.a), onLine(m.side, m.b)].sort((x, y) => x - y) as [number, number]);
  const met = (p: WayPlace) => meets.some((m) => m.place(p.a));
  // (a tree or timber village's stairwell is of wood, not steel: planks, logs and rope-tied rails)
  const rustic = !!canopy;
  // (each door takes its square of the wall, each window as much as its frame is wide, a large one more than a square: 2026-11-12, the user saw stone
  // through a window's glass, the edges of its hole walled over)
  const holed = setIn.filter((p) => (isWay(p.a) || p.a.kind === "window") && !met(p));
  const holeSpans = openingSpans(holed.map((p) => ({ s: p.s, half: openingHalf(holeOf(openingOutline(p.a.kind, style, paneScaleOf(p.a.kind, p.a.pane))), p.a.kind === "window") })), wallLine.length);
  // (the stretch an opening takes, along its own x: that runs with the path on the north and west sides and against it on the south and east)
  const spanOf = (p: WayPlace): [number, number] | undefined => {
    const sp = holeSpans[holed.indexOf(p)];
    if (!sp) return undefined;
    return p.a.side === "n" || p.a.side === "w" ? [sp[0] - p.s, sp[1] - p.s] : [p.s - sp[1], p.s - sp[0]];
  };
  const cut = wallStretches(wallLine, width, height, [...holeSpans, ...meetGaps]);
  // The rounded corners, each a quarter ring (or what is left of it beside a door or window)
  const cornerList = cut.arcs.map((c) => ({ corner: c.corner, r: c.r, from: c.from, to: c.to }));
  // (a side that is only seams, where a landing meets its flight, is no wall at all: the stairwell goes on there, with no door and no rail)
  const seamed = new Set((["n", "e", "s", "w"] as const).filter((s) => assets.some((a) => a.seam && a.side === s) && !assets.some((a) => !a.seam && isWay(a) && a.side === s)));
  // Each wall runs between its corners, stopping short of a rounded one; a north or south wall closes the corner with the side wall at its end, a half
  // thickness past it, but not past a corner whose side is seams (2026-11-29: it ran into the wall of the next part of the stairwell, the two in one plane)
  const ns = (a: number, b: number, z: number): [V3, V3] => {
    const [x0, x1] = [a - (a === 0 && !seamed.has("w") ? WALL_THICK / 2 : 0), b + (b === width && !seamed.has("e") ? WALL_THICK / 2 : 0)];
    return [[(x0 + x1) / 2, wallH / 2, z], [x1 - x0, wallH, WALL_THICK]];
  };
  const sides = [
    { side: "n", length: width, ends: [nw, ne], at: (a: number, b: number): [V3, V3] => ns(a, b, 0), along: (a: RoomAsset) => a.x },
    { side: "s", length: width, ends: [sw, se], at: (a: number, b: number): [V3, V3] => ns(a, b, height), along: (a: RoomAsset) => a.x },
    { side: "w", length: height, ends: [nw, sw], at: (a: number, b: number): [V3, V3] => [[0, wallH / 2, (a + b) / 2], [WALL_THICK, wallH, b - a]], along: (a: RoomAsset) => a.y },
    { side: "e", length: height, ends: [ne, se], at: (a: number, b: number): [V3, V3] => [[width, wallH / 2, (a + b) / 2], [WALL_THICK, wallH, b - a]], along: (a: RoomAsset) => a.y },
  ];
  const floorTap = onFloor
    ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta > 8) return;
        const p = e.object.worldToLocal(e.point.clone());
        onFloor(Math.max(0, Math.min(width - 1, Math.floor(p.x + width / 2))), Math.max(0, Math.min(height - 1, Math.floor(p.z + height / 2))));
      }
    : undefined;
  return (
    <>
      {/* The floor; a tap on it walks to the square (both floors are centred on the room's middle) */}
      {floorless ? null : canopyWay ? (
        // (a deck or bridge in the trees: its planks are the floor; under them a pane the taps land on. A box, not a turned plane: floorTap reads the point in
        // the mesh's own frame, where a turned plane's depth is always 0, so every tap landed on the middle row: 2026-11-06)
        <>
          <mesh position={[width / 2, 0.01, height / 2]} onClick={floorTap}>
            <boxGeometry args={[width, 0.04, height]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
          {plan?.form === "balcony" ? <CanopyPlatform w={width} d={height} open={canopyRails({ assets })} aloft={plan.aloft ?? 0} kind={canopy!} biome={biome ?? ""} /> : <CanopyBridge w={width} d={height} kind={canopy!} biome={biome ?? ""} />}
        </>
      ) : plan?.well ? (
        // An arena's tier: the terrace round the open middle, with its rail (a tap on it walks to the square)
        <group position={[width / 2, 0, height / 2]} onClick={onFloor ? (e) => { e.stopPropagation(); if (e.delta > 8) return; const p = e.eventObject.worldToLocal(e.point.clone()); onFloor(Math.max(0, Math.min(width - 1, Math.floor(p.x + width / 2))), Math.max(0, Math.min(height - 1, Math.floor(p.z + height / 2)))); } : undefined}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
            <ringGeometry args={[plan.well, Math.min(width, height) / 2, 96, 1]} />
            <meshLambertMaterial color="#6f6a61" />
          </mesh>
          <mesh position={[0, -0.12, 0]} raycast={() => null}>
            <cylinderGeometry args={[plan.well, plan.well, 0.28, 96, 1, true]} />
            <meshLambertMaterial color="#59544c" side={THREE.DoubleSide} />
          </mesh>
          <RingRail r={plan.well + 0.12} h={BALUSTRADE_HEIGHT} />
        </group>
      ) : mask && slope ? (
        <RampFloor mask={mask} width={width} height={height} color={FLOORS[floor]} lift={slope} liftKey={slopeKey} onClick={floorTap} />
      ) : mask ? (
        <MaskFloor mask={mask} width={width} height={height} color={FLOORS[floor]} onClick={floorTap} />
      ) : rounded ? (
        <group onClick={floorTap}>
          <RoundedFloor w={width} d={height} radii={[nw, ne, se, sw]} color={FLOORS[floor]} />
        </group>
      ) : (
        <mesh position={[width / 2, -0.1, height / 2]} receiveShadow onClick={floorTap}>
          <boxGeometry args={[width, 0.2, height]} />
          <meshLambertMaterial color={FLOORS[floor]} />
        </mesh>
      )}
      {/* Over the slab, its texture (siteAssets floorLook); the slab shows until the maps are in */}
      {!mask && !plan?.well && !canopyWay && !floorless && floorTexture && (
        <Suspense fallback={null}>
          <FloorSurface look={floorTexture} w={width} h={height} radii={[nw, ne, se, sw]} onTap={floorTap} />
        </Suspense>
      )}
      {plan?.climb && plan.form && !sloped && !(shipMake && plan.form === "lift") && <Ascent w={width} h={height} toward={plan.climb.toward} up={climbs} form={plan.form} switchback={plan.switchback} ramp={plan.ramp} onTap={onFloor} rock={rocky ? { biome: mood!.biome } : undefined} tone={plan.open ? (rustic ? RUSTIC.deck : RAMP_DECK) : undefined} rustic={rustic && !!plan.open} slab={slab} capped={capped} />}
      {shipMake && plan?.form === "lift" && plan.climb && <Turbolift w={width} h={height} up={climbs} toward={plan.climb.toward} />}
      {/* A covered walkway is the kit's tube from within, as it is from without (its deck a hair over the floor's) */}
      {canopyWay
        ? null
        : walls && plan?.tube
        ? <group position={[0, 0.01, 0]}><TubeWalk w={width} d={height} tint={wall} /></group>
        : walls && plan?.form === "walkway"
        ? <group position={[0, 0.01, 0]}><BridgeWalk w={width} d={height} tint={wall} plain={(["n", "e", "s", "w"] as const).filter((s) => !assets.some((a) => isWay(a) && a.side === s)).map((s) => <Balustrade key={s} at={s === "n" ? [width / 2, 0.04] : s === "s" ? [width / 2, height - 0.04] : s === "w" ? [0.04, height / 2] : [width - 0.04, height / 2]} length={s === "n" || s === "s" ? width : height} along={s === "n" || s === "s" ? "x" : "z"} h={BALUSTRADE_HEIGHT} />)} /></group>
        : walls && mask
        ? <Solids><CaveWalls mask={mask} ways={assets.filter((a) => a.side).map((a) => ({ x: a.x, y: a.y, side: a.side }))} w={width} h={height} biome={mood!.biome} tier={detail} seed={width * 31 + height} tall={fullWalls} ceiling={ceiling && fullWalls ? CAVE_ROOF : undefined} lift={slope} liftKey={slopeKey} /></Solids>
        : walls
        ? (() => {
            // (the sides that are only seams have no wall: `seamed`, above)
            const runs = cut.runs.filter((r) => r.b - r.a >= 0.01 && !seamed.has(r.side as "n")).map((r) => ({ ...r, at: sides.find((s) => s.side === r.side)!.at }));
            // Round each doorway and window the wall stands whole but for the frame's own outline (beside it, under a window and over
            // both), bent onto the curve where the wall curves
            const tint = wallLook && wallPack && hasWalls(wallPack) ? toneColour(wallLook) : wall;
            // (the sides that are a balustrade: a gallery's overlooking edge; an open walkway is the kit's bridge, above)
            // (and a round tower's gantry landings and ramps, open to the sky: shared/logic "Round towers")
            const rails = plan?.open || (plan?.form === "corridor" && plan.aloft) ? ["n", "e", "s", "w"].filter((s) => !assets.some((a) => isWay(a) && a.side === s)).join("") : railing;
            // The interior kit (2026-12-05): a corridor of an imperial or hull building is the corridor kit's tube; another built room's straight walls are the style's panels,
            // its doors' and exits' the style's door and arch panels where its walls stand full height (interiors/modular.ts)
            const kitWays = setIn.filter((p) => !p.bend && p.a.side && !p.a.seam && !met(p)).map((p) => ({ id: keyOf.get(p.a) ?? p.a.id, side: p.a.side as "n" | "e" | "s" | "w", at: p.a.side === "n" || p.a.side === "s" ? p.a.x + 0.5 : p.a.y + 0.5, kind: p.a.kind, pane: p.a.pane }));
            // (a corridor's kit is a tube with its ceiling: only where the walls stand full height, not in the cut-away view looking down into the room)
            const fullKit = wallH >= 2.5;
            const corrPieces = corrFamily && fullKit ? corridorPlan(corrFamily, width, height, kitWays) : null;
            const kitRailRuns = plan?.climb && plan.open ? [] : runs.filter((r) => rails.includes(r.side)).map(({ side, a, b }) => ({ side: side as "n" | "e" | "s" | "w", a, b }));
            const roomKit = !corrPieces && kitStyle && !plan?.tube ? roomKitPlan(kitStyle, width, height, runs.filter((r) => !rails.includes(r.side)).map(({ side, a, b }) => ({ side: side as "n" | "e" | "s" | "w", a, b })), kitRailRuns, fullKit ? kitWays : [], wallH, { hall: HALL.test(mood!.roomName), columns: fullKit && HALL.test(mood!.roomName), ceiling: ceiling && fullWalls && fullKit && !vault && !hangarDoor }) : null;
            const covered = new Set(corrPieces ? kitWays.map((o) => o.id) : roomKit?.covered ?? []);
            // (a way in or a window on a round room's curve: the style's door, arch or window bay, at full height)
            const curvedBays = kitStyle && fullKit && !corrPieces ? setIn.filter((p) => p.bend && p.a.side && !p.a.seam && !met(p)).flatMap((p) => {
              const c = cornerList.find((k) => k.r >= INTERIOR_BAY_MIN_R && Math.abs(Math.hypot(p.at[0] - cornerCentre(k, width, height)[0], p.at[1] - cornerCentre(k, width, height)[1]) - k.r) < 0.35);
              const bay = c ? curvedBayOf(kitStyle, p.a.kind, p.a.pane, p.at, cornerCentre(c, width, height), c.r, baysFor(c.r)) : null;
              if (!c || !bay) return [];
              covered.add(keyOf.get(p.a) ?? p.a.id);
              const [cx, cz] = cornerCentre(c, width, height);
              return [<group key={`bay${p.a.id}`} position={[cx, 0, cz]} rotation={[0, turnFor(bay.angle), 0]}><ModIntPiece name={bay.piece} style={kitStyle} wall={tint} position={[0, 0, bay.out]} scale={[bay.across, wallH / 3, 1]} /></group>];
            }) : [];
            const pierced = rocky ? [] : setIn.filter((p) => (isWay(p.a) || p.a.kind === "window") && !met(p) && !p.a.seam && !covered.has(keyOf.get(p.a) ?? p.a.id)).map((p) => (
              <group key={`pierced${p.a.id}`} position={[p.at[0], 0, p.at[1]]} rotation={[0, p.turn, 0]}>
                <PiercedWall kind={p.a.kind} pane={p.a.pane} style={style} wallH={rails.includes(p.a.side!) ? BALUSTRADE_HEIGHT : wallH} lift={ramp(p.a.x, p.a.y)} bend={p.bend} color={tint} wall={wallTexture} span={spanOf(p)} />
              </group>
            ));
            const solid = (list: typeof runs) => list.map(({ side, a, b, at }) => {
              if (rocky) return <RockWall key={`${side}${a}`} side={side} a={a} b={b} w={width} h={height} height={1.1} seed={Math.round(a * 10) + side.charCodeAt(0) + width} biome={mood!.biome} tier={detail} />;
              const [position, size] = at(a, b);
              // (along a ramp the rail climbs with the floor)
              if (rails.includes(side) && plan?.climb && plan.open) return <SlopedRail key={`${side}${a}`} plan={plan} side={side as "n" | "e" | "s" | "w"} a={a} b={b} up={climbs} color={rustic && plan.open ? RUSTIC.rail : undefined} />;
              if (rails.includes(side)) return <Balustrade key={`${side}${a}`} at={[position[0], position[2]]} length={b - a} along={side === "n" || side === "s" ? "x" : "z"} h={BALUSTRADE_HEIGHT} color={rustic && plan?.open ? RUSTIC.rail : undefined} thick={rustic && plan?.open ? 1.8 : 1} />;
              const high = wallH;
              return <Box key={`${side}${a}`} at={[position[0], high / 2, position[2]]} size={[size[0], high, size[2]]} color={wall} solid wall={wallTexture} />;
            });
            const plain = solid(runs);
            // (a gallery's balustrade is the kit's wall too, at its own height: it was plaster beside the room's sandstone)
            const railed = runs.filter((r) => rails.includes(r.side));
            const standing = runs.filter((r) => !rails.includes(r.side));
            // A room of a pack with walls has the kit's, straight and bent round its corners, in its palette; the plain ones stand until the kit is in
            const corner = cornerList.map((c) => {
              const [x, z] = cornerCentre(c, width, height);
              return (
                <group key={`corner${c.corner}:${c.from}`} position={[x, 0, z]}>
                  {/* (a ring of a round room's curve: the interior kit's bays, bent to it, in the style of the building; the plain ring stands until they are in) */}
                  {c.r >= INTERIOR_BAY_MIN_R && !rocky ? (
                    <Solids><ModBays bays={bayRing(c.r, CORNER_START[c.corner], c.from, c.to)} style={interiorStyleOf(wallPack, biome ?? "")} wall={tint} wallH={wallH} fallback={<CornerWall r={c.r} h={wallH} thick={WALL_THICK} corner={c.corner} from={c.from} to={c.to} color={tint} wall={wallTexture} />} /></Solids>
                  ) : (
                    <Solids><CornerWall r={c.r} h={wallH} thick={WALL_THICK} corner={c.corner} from={c.from} to={c.to} color={tint} wall={wallTexture} /></Solids>
                  )}
                </group>
              );
            });
            return (
              <>
                {corrPieces ? (
                  <Solids><ModRoomPieces pieces={corrPieces} style="imperial" wall={tint} fallback={<>{plain}{corner}</>} /></Solids>
                ) : roomKit ? (
                  <>
                    <Solids><ModRoomPieces pieces={roomKit.pieces} style={kitStyle!} wall={tint} fallback={<>{solid(runs.filter((r) => !rails.includes(r.side)))}{kitRailRuns.length ? solid(railed) : null}</>} /></Solids>
                    {corner}
                    {kitRailRuns.length ? null : solid(railed)}
                  </>
                ) : wallLook && wallPack && hasWalls(wallPack) && !rocky ? (
                  <>
                    <PackWalls runs={standing} corners={cornerList.filter((c) => c.r < INTERIOR_BAY_MIN_R)} width={width} height={height} wallH={wallH} thick={WALL_THICK} tone={wallLook!} wall={wallTexture} kit={wallFilesOf(wallPack)} fallback={<>{solid(standing)}{corner}</>} />
                    {corner.filter((_, i) => cornerList[i].r >= INTERIOR_BAY_MIN_R)}
                    {solid(railed)}
                  </>
                ) : <>{plain}{corner}</>}
                {pierced}
                {curvedBays}
                {/* Out to a round room's curve: the floor, and the side walls carried on to meet it */}
                {meets.map((m, i) => {
                  const across = m.side === "e" || m.side === "w";
                  const length = across ? height : width;
                  const ends = [m.a === 0 ? 0 : undefined, m.b === length ? length : undefined].filter((u): u is number => u !== undefined && m.depth(u) > 0.01);
                  return (
                    <group key={`meet${i}`}>
                      <MeetFill meet={m} width={width} height={height} y={-0.2} h={0.2} color={FLOORS[floor]} />
                      {ends.map((u) => {
                        const d = m.depth(u);
                        const out = m.side === "e" ? width + d / 2 : m.side === "w" ? -d / 2 : m.side === "s" ? height + d / 2 : -d / 2;
                        const at: V3 = across ? [out, wallH / 2, u] : [u, wallH / 2, out];
                        const size: V3 = across ? [d + WALL_THICK / 2, wallH, WALL_THICK] : [WALL_THICK, wallH, d + WALL_THICK / 2];
                        return <Box key={u} at={at} size={size} color={tint} solid wall={wallTexture} />;
                      })}
                    </group>
                  );
                })}
              </>
            );
          })()
        : [[0, 0], [width, 0], [0, height], [width, height]].map(([x, z], i) => <Cyl key={i} at={[x, 0.3, z]} r={0.08} h={0.6} color={wall} />)}
      {setIn.filter((p) => (walls || p.a.kind !== "window") && !p.a.seam).map(({ a, at, turn, bend }) => (
        <group key={keyOf.get(a) ?? a.id} position={[at[0], ramp(a.x, a.y), at[1]]} rotation={[0, turn, 0]}>
          <Doorway kind={a.kind} color={wayColor?.(a) ?? WAY_COLORS[a.kind as keyof typeof WAY_COLORS] ?? WAY_COLORS.door} label={wayLabel?.(a)} onTap={onAsset ? () => onAsset(a) : undefined} style={style} pane={a.pane} name={a.name} wall={wallTexture} tint={wallLook && wallPack && hasWalls(wallPack) ? toneColour(wallLook) : wall} bend={bend} kit={kitStyle && wallH >= 2.5 ? kitStyle : undefined} rock={rocky ? { biome: mood!.biome, tier: detail, seed: a.x * 7 + a.y * 13 + width } : undefined} ship={shipMake ? { make: shipMake, out: (a.side ?? a.toward) === "n" || (a.side ?? a.toward) === "w" ? -1 : 1 } : undefined} />
        </group>
      ))}
      {assets.filter((a) => !a.side && !sideRamp(a) && a.kind !== "npc" && a.name !== "Loose flagstone").map((a) => (
        <Glide key={keyOf.get(a) ?? a.id} x={a.x} y={a.y} z={(a.z ?? 0) * LEVEL_H}>
          {a.kind === "ship" ? (bay ? <BayBerth room={bay.room} asset={a} based={bay.based} ceiling={hangarDoor ? wallH - 0.3 : undefined} rise={hangarDoor ? wallH + 5 : undefined} /> : ships.find((ship) => ship.id === a.ref) ? <ShipModel ship={ships.find((ship) => ship.id === a.ref)!} w={a.w} h={a.h} perMetre={UNITS_PER_M} /> : <Berth w={a.w} h={a.h} name={a.name} note="away on a voyage" />)
            // (a round tower's spiral: drawn from its way up, over both halves of its 2 by 2 squares; on the top floor, the well it comes up through)
            : a.kind === "stairs" && a.name === `${SPIRAL} up` ? <group position={[1, 0, 1]}><SpiralStair up={LEVEL_H} /></group>
            : a.kind === "stairs" && a.name === `${SPIRAL} down` ? (assets.some((o) => o.name === `${SPIRAL} up`) ? null : <group position={[1, 0, a.h === 2 ? 1 : 0]}><SpiralWell /></group>)
            : a.kind === "stairs" ? <StairsAsset w={a.w} h={a.h} up={/up/i.test(a.name)} rock={rocky ? { biome: mood!.biome } : undefined} kit={kitStyle ?? undefined} />
            : a.kind === "loot" ? (nodeOf?.(a) ? <NodeModel node={nodeOf(a)!} empty={looted?.(a)} /> : <Chest looted={looted?.(a)} />)
            : (
              ringed(a) ? (
                // (a shelf or counter on a round room's ring, drawn along the curve: roomPieces.tsx CurvedPiece)
                <group position={[-a.x, 0, -a.y]}>
                  <CurvedPiece kind={curvedKind(a.name)!} span={ringSpan(a, width, height)!} width={width} height={height} color={look?.wood ?? "#6b5a48"} trim={look?.metal ?? "#9aa3ad"} />
                </group>
              ) : <>
                <Furniture name={a.cell?.open ? `${a.name} (open)` : a.name} w={a.w} h={a.h} seed={hue(a.id)} look={look} pack={pack} tone={pack ? packLook : undefined} face={facing(a, width, height, !!plan?.shape)} round={!!plan?.shape} bare={!!mood && !!holdsOf(a.name, mood.buildingType, mood.roomName)} hull={a.ref?.startsWith("hull:") ? a.ref.slice(5) : undefined} />
                {/* A fighting beast in its pen (an arena's pens: models.tsx draws the cage) */}
                {a.name === "Beast pen" && <group position={[a.w / 2, 0.06, a.h / 2]} rotation={[0, hue(a.id) % 6, 0]}><Figure kind="beast" ring="#9ca3af" name={PEN_BEASTS[hue(a.id) % PEN_BEASTS.length]} /></group>}
                {mood && holdsOf(a.name, mood.buildingType, mood.roomName) && <Stock name={a.name} w={a.w} h={a.h} seed={hue(a.id)} buildingType={mood.buildingType} roomName={mood.roomName} tone={packLook} wares={onShow.shelves[a.id]} face={facing(a, width, height, !!plan?.shape)} />}
                {/* A droid for sale on its plinth (the dealer's stock of the day) */}
                {onShow.droids[a.id] && (
                  <group position={[a.w / 2, 0.14, a.h / 2]}>
                    <Figure kind="droid" ring="#fbbf24" name={onShow.droids[a.id].name} creature="droid" />
                  </group>
                )}
              </>
            )}
          {/* Furniture that can be stood on (a bench, the stage) leaves the tap to the floor beneath, so it walks to that square */}
          {onAsset && !(onFloor && a.kind === "furniture" && !a.blocks && !useKindOf(a.name)) && <Hit at={[a.w / 2, 0.5, a.h / 2]} size={[a.w, 1, a.h]} onTap={() => onAsset(a)} label={a.name} />}
        </Glide>
      ))}
      {ceiling && walls && (
        // The roof seen from inside: rock over a cave, a deck head in a ship, a plain ceiling elsewhere, on the room's own footprint
        mask ? null
        : vault ? <Vault w={width} h={height} y={wallH} round={nw > 0 && nw === ne && ne === se && se === sw} color={/palace|estates|manor/.test(mood!.buildingType) ? "#ddd3bf" : "#c9c4b8"} rib={/palace/.test(mood!.buildingType) ? "#b8964e" : "#9a9184"} />
        // (a hangar's roof seen from inside is its own: the sections that slide back to let a ship in or out, at the roof's height: 2026-12-05, the user)
        : hangarDoor ? <HangarRoof width={width} height={height} y={wallH + 0.05} door={hangarDoor} />
        : rounded ? <RoundedFloor w={width} d={height} radii={[nw, ne, se, sw]} color={ceilingColour} y={wallH} thick={0.1} shadow />
        : shipMake ? (
          // (the roof keeps the sun out but for what comes in at the windows: 2026-11-03, the user)
          <mesh position={[width / 2, wallH + 0.05, height / 2]} raycast={() => null} castShadow>
            <boxGeometry args={[width, 0.1, height]} />
            <meshLambertMaterial color={ceilingColour} />
          </mesh>
        )
        // (a building's ceiling in the texture of its walls, not plain grey: 2026-12-05, the user; a room of the interior kit has its style's ceiling tiles under it)
        : <Box at={[width / 2, wallH + 0.05, height / 2]} size={[width, 0.1, height]} color={wall} wall={wallTexture} />
      )}
      {/* The light switch: a plate on the wall inside, a hand's breadth from the first way in, tapped (or used) to put the room's lights out or on */}
      {atmosphere && look && walls && lightKey && !mask && (() => {
        const p = setIn.find((q) => (q.a.kind === "door" || q.a.kind === "exit") && q.a.side && !q.bend && !met(q));
        if (!p) return null;
        const side = p.a.side!;
        const x = side === "n" || side === "s" ? 1 : 0;
        const ins = side === "n" ? [0, 1] : side === "s" ? [0, -1] : side === "w" ? [1, 0] : [-1, 0];
        // (beside the frame, on the side of the way's square with more room; in a side wall on the far side, where there is room: on the near one it is seen in front
        // of the doorway from overhead, and took the taps meant for it)
        const along = x ? (p.at[0] < width / 2 ? 0.85 : -0.85) : p.at[1] > 1.2 ? -0.85 : 0.85;
        const at: V3 = [p.at[0] + (x ? along : 0) + ins[0] * 0.06, 1.25, p.at[1] + (x ? 0 : along) + ins[1] * 0.06];
        const plate: V3 = x ? [0.12, 0.18, 0.03] : [0.03, 0.18, 0.12];
        return (
          <group>
            <mesh position={at} raycast={() => null}>
              <boxGeometry args={plate} />
              <meshLambertMaterial color="#d6d1c4" />
            </mesh>
            <mesh position={[at[0] + ins[0] * 0.02, at[1] + (lightsOn ? 0.035 : -0.035), at[2] + ins[1] * 0.02]} raycast={() => null}>
              <boxGeometry args={x ? [0.04, 0.06, 0.03] : [0.03, 0.06, 0.04]} />
              <meshBasicMaterial color={lightsOn ? "#ffd27a" : "#59606a"} />
            </mesh>
            <Hit at={at} size={[0.5, 0.5, 0.5]} onTap={() => toggleLights(lightKey)} label={lightsOn ? "Light switch (on)" : "Light switch (off)"} yields />
          </group>
        );
      })()}
      {atmosphere && look && walls && <Atmosphere mood={atmosphere} look={look} w={width} h={height} on={lightsOn} tier={detail} day={dayNow} windows={assets.filter((a) => a.kind === "window").length} shaft={dayNow > 0 && !assets.some((a) => a.kind === "window") ? dayNow : 0} />}
      {/* (not in a sloping passage, which is walked from wall to wall) */}
      {rocky && !plan?.form && <CaveDressing w={width} h={height} seed={width * 31 + height} biome={mood!.biome} tier={detail} takenKey={takenKey} mask={mask} />}
      {children}
    </>
  );
}

// How many storeys high a grand room stands in the eye views, under a vault (2026-10-30, the user: "Palaces should have high vaulted
// ceilings - double or even triple height in grand, large rooms"): a palace's audience chamber or throne room three, its halls and its
// other large rooms two, a great house's hall and an archive's reading hall two; 0 for a room of the usual height. Only the view from
// inside is raised: a room stacked over it is taken away while it is looked into, as it always was.
export function vaultOf(buildingType: string, roomName: string, w: number, h: number): number {
  if (buildingType === "palace") return /audience|throne/i.test(roomName) ? 3 : /hall/i.test(roomName) || w * h >= 70 ? 2 : 0;
  if (/^(estates|manor house)$/.test(buildingType)) return /hall/i.test(roomName) && w * h >= 36 ? 2 : 0;
  if (buildingType === "archive") return /reading hall/i.test(roomName) ? 2 : 0;
  return 0;
}

// The vault over a grand room: a barrel along its length (a half ellipse across it, as high as a third of its span), closed at each end,
// on ribs a little more than a square apart; over a round room a dome on a ring
function Vault({ w, h, y, round, color, rib }: { w: number; h: number; y: number; round: boolean; color: string; rib: string }) {
  const span = Math.min(w, h);
  const length = Math.max(w, h);
  const alongX = w >= h;
  const rise = span * 0.36;
  const barrel = useMemo(() => {
    if (round) return null;
    const [n, m] = [16, Math.max(2, Math.round(length * 2))];
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= m; i++)
      for (let j = 0; j <= n; j++) {
        const a = (Math.PI * j) / n;
        const [across, up, along] = [Math.cos(a) * span / 2, Math.sin(a) * rise, (i / m - 0.5) * length];
        pos.push(alongX ? along : across, up, alongX ? across : along);
      }
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, [w, h, round]);
  // The half ellipse that closes each end of the barrel, and that each rib follows
  const lunette = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(span / 2, 0);
    for (let j = 1; j <= 16; j++) shape.lineTo(Math.cos((Math.PI * j) / 16) * span / 2, Math.sin((Math.PI * j) / 16) * rise);
    return new THREE.ShapeGeometry(shape);
  }, [span, rise]);
  useEffect(() => () => { barrel?.dispose(); lunette.dispose(); }, [barrel, lunette]);
  if (round) {
    return (
      <group position={[w / 2, y, h / 2]}>
        <mesh scale={[w / 2, span * 0.5, h / 2]} raycast={() => null} castShadow>
          <sphereGeometry args={[1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshLambertMaterial color={color} side={THREE.DoubleSide} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} scale={[w / 2, h / 2, 1]} raycast={() => null}>
          <torusGeometry args={[0.99, 0.03, 6, 40]} />
          <meshLambertMaterial color={rib} />
        </mesh>
        {/* the lantern at its crown */}
        <mesh position={[0, span * 0.5 - 0.02, 0]} raycast={() => null}><cylinderGeometry args={[span * 0.08, span * 0.08, 0.06, 16]} /><meshBasicMaterial color="#f3e2b0" /></mesh>
      </group>
    );
  }
  const ribs = Math.max(1, Math.floor(length / 2.2));
  return (
    <group position={[w / 2, y, h / 2]}>
      {barrel && <mesh geometry={barrel} raycast={() => null} castShadow><meshLambertMaterial color={color} side={THREE.DoubleSide} /></mesh>}
      {[-1, 1].map((end) => (
        <mesh key={end} geometry={lunette} position={alongX ? [end * length / 2, 0, 0] : [0, 0, end * length / 2]} rotation={[0, alongX ? Math.PI / 2 : 0, 0]} raycast={() => null} castShadow>
          <meshLambertMaterial color={color} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {Array.from({ length: ribs }, (_, i) => {
        const at = ((i + 1) / (ribs + 1) - 0.5) * length;
        return (
          <group key={i} position={alongX ? [at, 0, 0] : [0, 0, at]} rotation={[0, alongX ? Math.PI / 2 : 0, 0]}>
            <mesh scale={[span / 2 - 0.02, rise - 0.02, 1]} raycast={() => null}>
              <torusGeometry args={[1, 0.035, 6, 24, Math.PI]} />
              <meshLambertMaterial color={rib} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

// The great beasts of the sea round a place on it or under it (2026-10-30, the user: "water dwelling beasts"): the rules data's own, an opee
// sea killer and (under the sea) a sando aqua monster, cruising slow rings well out beyond the buildings; on the sea the opee rolls up to the
// face of the water and down again
// A swimmer long in the water draws the first of them (2026-10-30, house rule: `exposed` says the party swims, not at the helm of a craft):
// after SEA_BAIT seconds in the water on the sea (twice that under it, where the streets are water) it leaves its ring and comes at the
// party (`onCome` warns), faster than anyone swims; out of the water before it gets there, and it goes back; there, it is a fight
// (`onReach`). Once a minute at most.
const SEA_BAIT = 10;
const SEA_HUNT = 3.6;
export function SeaBeasts({ ground, under, feet, exposed, onCome, onReach }: { ground: { x: number; y: number; w: number; h: number }; under: boolean; feet?: { current: { x: number; y: number } }; exposed?: () => boolean; onCome?: (name: string) => void; onReach?: (name: string) => void }) {
  const hunt = useRef({ mode: "circle" as "circle" | "hunt" | "back", wet: 0, dry: 0, rest: 0, x: 0, z: 0 });
  const beasts = useMemo(() => [
    { name: "Opee Sea Killer", r: Math.max(ground.w, ground.h) * 0.62 + 6, speed: 0.05, depth: under ? 3.5 : SEA_Y - 0.9, phase: 0 },
    ...(under ? [{ name: "Sando Aqua Monster", r: Math.max(ground.w, ground.h) * 0.9 + 14, speed: -0.025, depth: 9, phase: 2.2 }] : []),
  ], [ground.w, ground.h, under]);
  const refs = useRef<(THREE.Group | null)[]>([]);
  const [cx, cz] = [ground.x + ground.w / 2, ground.y + ground.h / 2];
  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.1);
    const h = hunt.current;
    const wet = !!exposed?.() && !!feet;
    h.rest = Math.max(0, h.rest - dt);
    h.wet = wet ? h.wet + dt : 0;
    h.dry = wet ? 0 : h.dry + dt;
    beasts.forEach((b, i) => {
      const g = refs.current[i];
      if (!g) return;
      const a = t * b.speed + b.phase;
      const ring = [cx + Math.cos(a) * b.r, cz + Math.sin(a) * b.r];
      // (the first beast hunts a swimmer; the other only circles)
      if (i === 0 && feet && onReach) {
        if (h.mode === "circle" && h.rest <= 0 && h.wet > SEA_BAIT * (under ? 2 : 1)) {
          h.mode = "hunt";
          h.x = ring[0];
          h.z = ring[1];
          onCome?.(b.name);
        }
        if (h.mode === "hunt" && h.dry > 1.5) h.mode = "back";
        if (h.mode !== "circle") {
          const [tx, tz] = h.mode === "hunt" ? [feet.current.x + 0.5, feet.current.y + 0.5] : ring;
          const [dx, dz] = [tx - h.x, tz - h.z];
          const d = Math.hypot(dx, dz);
          const step = Math.min(d, dt * (h.mode === "hunt" ? SEA_HUNT : SEA_HUNT * 1.5));
          if (d > 0.01) {
            h.x += (dx / d) * step;
            h.z += (dz / d) * step;
          }
          g.position.set(h.x, b.depth, h.z);
          g.rotation.set(0, Math.atan2(dx, dz), 0);
          if (h.mode === "hunt" && d < 2.2) {
            h.mode = "back";
            h.rest = 60;
            h.wet = 0;
            onReach(b.name);
          } else if (h.mode === "back" && d < 0.5) h.mode = "circle";
          return;
        }
      }
      g.position.set(ring[0], b.depth + (under ? Math.sin(t * 0.4 + i) * 0.8 : Math.max(0, Math.sin(t * 0.21)) * 0.7 - 0.2), ring[1]);
      // (along its ring, nose first, the body undulating)
      g.rotation.set(Math.sin(t * 0.9 + i) * 0.08, -a + (b.speed > 0 ? Math.PI : 0), Math.sin(t * 1.3 + i) * 0.06);
    });
  });
  return (
    <>
      {beasts.map((b, i) => (
        <group key={b.name} ref={(el) => { refs.current[i] = el; }} scale={under && i === 1 ? 3.2 : 1.6}>
          <Figure kind="beast" ring={SIDE_COLORS.hostile} name={b.name} creature="beast" large size="Huge" />
        </group>
      ))}
    </>
  );
}

// A room of a cave next to the one stood in (2026-10-30): its floor and its rock (with its roof in the eye views), lit by what lights the
// room stood in, so that what is seen through an opening is the cave going on and not the world outside. A sloping passage slopes.
export function CaveBeyond({ room, biome, tier, tall, floor }: { room: Area; biome: string; tier: Tier; tall: boolean; floor: FloorKind }) {
  const l = room.layout!;
  const mask = useMemo(() => l.mask ?? Array.from({ length: l.height }, () => "#".repeat(l.width)), [l.mask, l.width, l.height]);
  const climbs = l.climb && !l.switchback ? rise(l) : 0;
  const slopeKey = climbs ? `${l.climb!.toward}:${climbs}` : "";
  const slope = useMemo(() => (climbs ? (x: number, z: number) => climbAt(l, x, z) * climbs : undefined), [slopeKey, l.width, l.height]);
  return (
    <group position={[l.x, levelY(l), l.y]}>
      {slope ? <RampFloor mask={mask} width={l.width} height={l.height} color={FLOORS[floor]} lift={slope} liftKey={slopeKey} /> : <MaskFloor mask={mask} width={l.width} height={l.height} color={FLOORS[floor]} />}
      <Solids><CaveWalls mask={mask} ways={l.assets.filter((a) => a.side).map((a) => ({ x: a.x, y: a.y, side: a.side }))} w={l.width} h={l.height} biome={biome} tier={tier} seed={l.width * 31 + l.height} tall={tall} ceiling={tall ? CAVE_ROOF : undefined} lift={slope} liftKey={slopeKey} /></Solids>
    </group>
  );
}
