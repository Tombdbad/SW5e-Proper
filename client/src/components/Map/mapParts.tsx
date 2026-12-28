// The small parts the 3D map's files share: boxes and rails, labels, what takes a tap, the height of a floor and of a ramp. Moved out of LocalMap.tsx on 2026-12-28.
import { useRef, useEffect, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { Text, Billboard } from "@react-three/drei";
import * as THREE from "three";
import { create } from "zustand";
import { climbAt, type Companion, START_TIME, type RoomLayout, type World } from "@shared/logic";
import { facing } from "./interiors/packs";
import { AIM, useView, type AimPlan } from "./interiors/aim";
import { WallGeometry, WallMaterial, type WallSet } from "./surfaces";
import { seatFor } from "./models";

// The campaign clock, in minutes (shared/logic "Time"). Play keeps it; the map lights the scene by it.
export const useClock = create<{ minutes: number; set: (minutes: number) => void }>((set) => ({
  minutes: START_TIME,
  set: (minutes) => set({ minutes }),
}));
// The minute between the clock's ticks (a minute passes each real second while the clock runs), for what is
// drawn moving by the clock: a ship coming down into its berth, the doors of its hangar
let tickedAt = performance.now();
if (typeof window !== "undefined") (window as unknown as { __useClock?: typeof useClock }).__useClock = useClock; // (for the console and the tests)
useClock.subscribe((state, before) => { if (state.minutes !== before.minutes) tickedAt = performance.now(); });
// The minute for what must follow the clock to the minute (a search closing in, a heist's countdown), and in steps of five otherwise (2026-11-12, the user: the game
// stutters): a minute passes each real second, and everything that reads the minute draws again each time it changes. GameBoard (the whole page) and the scene both read it
// every minute, so the scene was rebuilt each second (about 190 ms on an integrated GPU: a hitch a second). Held at five-minute steps unless something is on a clock.
// (a step of fifteen: each redraw of the page and the scene still takes 200-300 ms on an integrated GPU, so one every five real seconds was a hitch every five seconds)
export const CLOCK_STEP = 15;
export function useMinutes(world?: World | null) {
  return useClock((c) => {
    const p = world?.pursuit;
    const live = !!world && ((!!p && c.minutes < p.searchUntil + 1) || (!!world.heist && c.minutes < (world.heist.takeoffAt ?? 0) + 1) || !!world.incidents?.some((i) => (i.status === "open" || i.status === "fled") && c.minutes < i.searchUntil + 1));
    return live ? c.minutes : Math.floor(c.minutes / CLOCK_STEP) * CLOCK_STEP;
  });
}
// (a test may hold it at a minute of its own, `window.__minuteAt`, to look at a ship coming or going a step at a time)
export const minuteNow = () => (typeof window !== "undefined" ? (window as unknown as { __minuteAt?: number }).__minuteAt : undefined) ?? useClock.getState().minutes + Math.min(1, (performance.now() - tickedAt) / 1000);

// ---------------------------------------------------------------------------------------------
// Plain solids for what is built round the models (walls, slabs, rails, ladders, posts). The
// models themselves (people, droids, creatures, furniture, ships, vehicles, buildings) are in
// models.tsx.
// ---------------------------------------------------------------------------------------------

export type V3 = [number, number, number];
export const Solid = ({ at, color, glow, rot, solid, material, children }: { at: V3; color: string; glow?: number; rot?: V3; solid?: boolean; material?: ReactNode; children: ReactNode }) => {
  const mesh = useRef<THREE.Mesh>(null);
  useEffect(() => {
    const m = mesh.current;
    if (!m || !solid) return;
    AIM.solids.add(m);
    return () => { AIM.solids.delete(m); };
  }, [solid]);
  return (
    <mesh ref={mesh} position={at} rotation={rot} castShadow>
      {children}
      {material ?? <meshLambertMaterial color={color} emissive={color} emissiveIntensity={glow ?? 0.08} />}
    </mesh>
  );
};
// An unseen box that the crosshair and the hook's line strike (a closed room's block seen from outside: what is drawn of it has no hit-box of its own)
export const AimBox = ({ at, size }: { at: V3; size: V3 }) => {
  const mesh = useRef<THREE.Mesh>(null);
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    AIM.solids.add(m);
    return () => { AIM.solids.delete(m); };
  }, []);
  return <mesh ref={mesh} position={at} visible={false}><boxGeometry args={size} /></mesh>;
};
// A box; with `wall` it is a plain room's wall, textured from its wall set (siteAssets `wallSet`)
export const Box = ({ at, size, color, glow, rot, solid, wall }: { at: V3; size: V3; color: string; glow?: number; rot?: V3; solid?: boolean; wall?: WallSet }) =>
  wall ? (
    <Solid at={at} color={color} rot={rot} solid={solid} material={<WallMaterial set={wall} tint={color} />}><WallGeometry size={size} at={at} /></Solid>
  ) : (
    <Solid at={at} color={color} glow={glow} rot={rot} solid={solid}><boxGeometry args={size} /></Solid>
  );
export const Cyl = ({ at, r, h, color, glow, top = r }: { at: V3; r: number; h: number; color: string; glow?: number; top?: number }) => <Solid at={at} color={color} glow={glow}><cylinderGeometry args={[top, r, h, 18]} /></Solid>;
// A balustrade run: a top rail, a lower one and posts, in pale steel. The one a walkway, a balcony and a gallery have, seen from outside and from
// within alike (from within it was a wall of the building's texture: 2026-11-01, the user). `at` is the middle of the run on the floor plan.
export const RAIL = "#c8ccd2";
// The decking of a round tower's ramps and gantries (shared/logic "Round towers")
export const RAMP_DECK = "#6f7882";
// (in a tree or timber village the same stairwell is of wood: 2026-11-06, the user: "the stairwells need to be re-modelled to match the aesthetic of the
// settlement, wooden and rustic"; planks, a peeled-log rail, posts of the same)
export const RUSTIC = { deck: "#8a6a45", deck2: "#7a5c3b", rail: "#6b4f33", post: "#5a4128" };
export const Balustrade = ({ at, length, along, h = 1, base = 0, color = RAIL, thick = 1 }: { at: [number, number]; length: number; along: "x" | "z"; h?: number; base?: number; color?: string; thick?: number }) => {
  const x = along === "x";
  const posts = Math.max(2, Math.round(length / 0.9) + 1);
  const on = (u: number, y: number): V3 => (x ? [u, y, 0] : [0, y, u]);
  return (
    <group position={[at[0], base, at[1]]}>
      <Box at={on(0, h)} size={x ? [length, 0.05 * thick, 0.06 * thick] : [0.06 * thick, 0.05 * thick, length]} color={color} />
      <Box at={on(0, h * 0.5)} size={x ? [length, 0.03 * thick, 0.03 * thick] : [0.03 * thick, 0.03 * thick, length]} color={color} />
      {Array.from({ length: posts }, (_, i) => <Box key={i} at={on(-length / 2 + (i * length) / (posts - 1), h / 2)} size={[0.05 * thick, h, 0.05 * thick]} color={color} />)}
    </group>
  );
};
export const Mast = ({ at, h = 2.2 }: { at: V3; h?: number }) => (
  <>
    <Cyl at={[at[0], at[1] + h / 2, at[2]]} r={0.06} h={h} color="#d7d2c4" />
    <Box at={[at[0], at[1] + h * 0.75, at[2]]} size={[0.5, 0.06, 0.06]} color="#d7d2c4" />
    <Box at={[at[0], at[1] + h * 0.5, at[2]]} size={[0.36, 0.06, 0.06]} color="#d7d2c4" />
  </>
);
// Wall colour by the world the place stands on
export const WALLS: Record<string, string> = { desert: "#c9a56e", ice: "#cfd8dc", urban: "#8a94a3", volcanic: "#6b5a55", forest: "#a69f80", jungle: "#9aa080", swamp: "#8f9278", ocean: "#b8c4c8", barren: "#a59c8f", temperate: "#b9ad96", "gas giant": "#8f98a8" };
export const GROUND: Record<string, string> = { desert: "#4a3a22", ice: "#39505c", urban: "#1c222b", volcanic: "#2a1a18", forest: "#1f3324", jungle: "#1a3a22", swamp: "#252f22", ocean: "#12303d", barren: "#33302c", temperate: "#26361f", "gas giant": "#1d2233" };
export const STEEL = "#7b8794";
// The sides of a hut's deck with a rail: those it has no way on (the one onto the hut)
export const canopyRails = (l: Pick<RoomLayout, "assets">) => ["n", "e", "s", "w"].filter((s) => !l.assets.some((a) => a.side === s && (a.kind === "door" || a.kind === "exit"))).join("");

export const isLarge = (size?: string) => /large|huge|gargantuan/i.test(size ?? "");
// How far a person's seat is over their feet (the legs turn at 0.56 in `buildHumanoid`; the seat is a little under the hip joint)
export const RIDER_HIPS = 0.5;
export const riderSeat = (b: Pick<Companion, "name" | "creature" | "size">) => seatFor(b.name, b.creature, b.size) - RIDER_HIPS;

export const Label = ({ at, size = 0.34, color = "white", children }: { at: V3; size?: number; color?: string; children: string }) => {
  const eyes = useView((v) => v.eyes);
  const fontSize = eyes ? size * 0.32 : size;
  return (
    <Billboard position={at}>
      {/* (audit T-007) a long name wraps in two or three lines, about twelve letters' height wide, instead of running off a phone screen */}
      <Text fontSize={fontSize} color={color} anchorX="center" anchorY="middle" textAlign="center" maxWidth={fontSize * 12} outlineWidth={fontSize * 0.08} outlineColor="#000000">
        {children}
      </Text>
    </Billboard>
  );
};

// Something to tap that is easier to hit than what is drawn. It is also what the crosshair of the first-person and shoulder views can
// aim at (interiors/aim.ts): `label` says what it is, and the action key calls `onTap` as a tap does
// `person`: someone standing there; a tap under the pointer goes to them before anything else it passes through (2026-10-26: a bench in
// front of a disabled droid took every tap meant for the droid, and the party walked to the bench instead)
// `way`: a way in or out; `yields`: a window, whose tap goes to a way the pointer also passes through (2026-12-28: in a round entrance the window
// beside the door took the tap meant for the way out)
export const Hit = ({ at, size, onTap, label, plan, person = false, way = false, yields = false }: { at: V3; size: V3; onTap: () => void; label?: string; plan?: () => AimPlan; person?: boolean; way?: boolean; yields?: boolean }) => {
  const mesh = useRef<THREE.Mesh>(null);
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    m.userData.aim = { label, onTap, plan };
    m.userData.person = person;
    m.userData.way = way;
    AIM.targets.add(m);
    return () => { AIM.targets.delete(m); };
  });
  return (
    <mesh ref={mesh} position={at} onClick={(e) => {
      if (!person && e.intersections.some((i) => i.object !== mesh.current && (i.object.userData?.person || (yields && i.object.userData?.way)))) return;
      e.stopPropagation();
      if (e.delta <= 8) onTap();
    }}>
      <boxGeometry args={size} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
};
// A figure that turns to where the camera looks (over the shoulder) and is not drawn from the eyes
export const Turner = ({ facing, on, base, hide, children }: { facing: { current: number | null }; on: boolean; base: number; hide: boolean; children: ReactNode }) => {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!g.current) return;
    g.current.visible = !hide;
    g.current.rotation.y = on && facing.current !== null ? facing.current - base : 0;
  });
  return <group ref={g}>{children}</group>;
};

// Walls drawn as groups (a rounded corner): they block the view and the shot as the boxes do
export const Solids = ({ children }: { children: ReactNode }) => {
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    const g = group.current;
    if (!g) return;
    AIM.solids.add(g);
    return () => { AIM.solids.delete(g); };
  }, []);
  return <group ref={group}>{children}</group>;
};

// ---------------------------------------------------------------------------------------------
// A room on its grid of 5-foot squares: the floor, walls cut down to waist height so that the
// room can be looked into, what is set in the walls, and what stands on the floor.
// ---------------------------------------------------------------------------------------------

// A floor of a building is this many squares of height (2026-10-19: 40% more than it was, 2,
// so that the tallest species stands in a room); a room stands on the floor of its level
// (a gallery on half of one), and a stairwell, lift or ladder rises from its lower level.
// A room with a mezzanine (`layout.tall`) is two floors high
// (a storey was 2.8 and a room's walls 2.4 until 2026-10-30; the user: "ceiling and roof textures are too low (when using over the shoulder
// view, the ceiling obscures the view when the player looks down)": now 3.4 and 3.0, and the camera keeps under the ceiling, aim.ts `roof`)
export const LEVEL_H = 3.4;
// (and a tree or stilt village's rooms on their platforms, `aloft` metres up: shared/logic canopyOf)
// (and every floor of a building on a district's rolling land at the level its building stands at, `base`: shared/logic planDistrict "The lie of the land")
export const levelY = (l?: Pick<RoomLayout, "level" | "aloft" | "base">) => (l?.level ?? 0) * LEVEL_H + (l?.aloft ?? 0) + (l?.base ?? 0);
export const rise = (l?: Pick<RoomLayout, "climb">) => (l?.climb ? l.climb.levels * LEVEL_H : 0);
// How far up the floor of a way between floors is at a point of it (squares from the room's
// north-west corner, the middle of a square being half way into it): evenly up a flight, lift or
// ladder, up one lane of a switchback to its landing and back along the other (shared/logic climbAt)
export const rampAt = (l: RoomLayout, x: number, y: number) => climbAt(l, x, y) * rise(l);
// Where the soles of someone standing at a point of a room are, in the building's own height
export const floorAt = (l: RoomLayout, x: number, y: number) => levelY(l) + rampAt(l, x, y);
// A gallery's balustrade: waist high to a figure, so that the floor below stays open to the ceiling
export const BALUSTRADE_HEIGHT = 1.0;


// ---------------------------------------------------------------------------------------------
// Life. Everyone in a place is someone of their own and goes about their business: patrons sit
// at their tables and now and then one or two go up to the bar, call on someone at another
// table or take another seat; the band plays on its stage, stops all together for a break and
// mingles, sits in or goes to the bar until the next set; staff keep behind their counters,
// serve whoever comes up to them and come over when called; a service droid waits on customers
// (the party too, if they stand about) and wipes the tables people leave; sentries keep the post
// by the way out while another walks a round and checks in with them, and now and then they
// change places. Hostiles who have noticed the party stop and watch it. This is only what is
// shown: the world keeps everyone's square in the room plan, and a fight starts from where they
// are drawn at that moment (`whereNow`).
// ---------------------------------------------------------------------------------------------

export type Sq = { x: number; y: number };
export const ring = (s: Sq) => [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => ({ x: s.x + dx, y: s.y + dy }))).filter((q) => q.x !== s.x || q.y !== s.y);
// Where `rest` squares along a path is, and the way it runs there
export function along(path: { x: number; y: number }[], rest: number): { x: number; y: number; dx: number; dy: number } {
  let [px, py] = [path[0].x, path[0].y];
  let [dx, dy] = [0, 0];
  for (let i = 1; i < path.length; i++) {
    const [ax, ay, bx, by] = [path[i - 1].x, path[i - 1].y, path[i].x, path[i].y];
    const leg = Math.hypot(bx - ax, by - ay);
    [dx, dy] = [bx - ax, by - ay];
    if (rest <= leg || i === path.length - 1) {
      const k = leg ? Math.min(1, rest / leg) : 0;
      [px, py] = [ax + (bx - ax) * k, ay + (by - ay) * k];
      break;
    }
    rest -= leg;
  }
  return { x: px, y: py, dx, dy };
}
// The beasts kept in an arena's pens (drawn in the cages: the pens are furniture, the beasts are not people of the room)
export const PEN_BEASTS = ["Nexu", "Reek", "Acklay", "Gundark", "Rancor", "Kath hound"];
