// Racing, pod racing, the road chase and the convoy (moved out of index.ts on 2026-12-09, the user's go-ahead to split the giant files a piece at a time).
// The code is as it was: the speeder race and its course and racers, the pod race, the chase on a road ambush and the convoy the party pilots. index.ts
// re-exports this file, so everything that imports these names from "@shared/logic" is unchanged; this file imports index.ts for the world, the random
// numbers, the flight model's types and the stat blocks, as dogfight.ts and roadtrip.ts do.
import { createRandom, eraOf, lawAt, makeGang, statBlockOccupant, type Craft, type CrossingKind, type FlightInput, type Occupant, type Vec3, type World } from "./index";
import { ECOLOGY, ECO_HIT, PACK_SCALE, ecologySpots, terrainFor, terrainHeight, type EcoSpot, type Terrain } from "./terrain";
import type { Sw5eEquipment, Sw5eMonster } from "../data";

// ---- Racing (house rules; overhauled 2026-10-18 at the user's request). A race is three laps of a
// closed course: a track 16 m wide over rolling ground in a valley of hills, gates passed in order
// (the first is the start and finish line), ramps that throw a speeder into the air, and shortcuts
// between two gates down a narrow trail with a ravine to jump. The speeders are rigid bodies the size
// of their models (boxes measured from `buildSpeeder` in models.tsx at the race's scale) with a
// velocity apart from their heading, so that they slide in a fast turn; they hover on a spring over
// the ground and fly off a ramp's lip. Contacts are resolved by impulse (restitution, friction, and a
// turn by where a body was struck); a hit costs hull by how hard it was met head on, so a graze costs
// nothing. What stands by the track (trees, boulders, barriers, the garden by the start) collides with
// the shape of its model (`PropHit`, given with the pieces in siteAssets.tsx); shrubs and low boughs
// drag, crates and pylons break. Boost draws on a meter that drains while it is held and refills
// slowly after; nothing but an empty meter stops it. The race steps at 1/60 s however slowly the
// frames come, so nothing passes through anything.
export const RACE_PRIZES = [1000, 500, 250, 100];
export const RACE = {
  laps: 3, width: 16, step: 4, gates: 12, radius: 600, tick: 1 / 60,
  // Speeds in m/s: plain driving, boost (the old top speed of 40 and 15% more), and the accelerations
  drive: 38, boost: 46, accel: 16, boostAccel: 34, brake: 30, reverse: 8, coast: 10,
  // The boost meter, as a share of full: drained a second while held, refilled a second once `wait` has passed, faster in the air
  drain: 0.22, fill: 0.07, wait: 0.8, airFill: 0.15,
  // Grip (how fast sliding sideways is stopped, m/s²) on the track, off it and on oil; off the track's share of speed (2026-11-10, the user: no slowdown for a speeder
  // off the track: the land is the course, the track only the way round it, so both are the whole of it); steering (rad/s)
  grip: 30, roughGrip: 30, slickGrip: 6, rough: 1, steer: 1.9,
  // Hover height, gravity, the hover's spring and damping, and the step a speeder rides up without striking it
  hover: 0.7, gravity: 20, spring: 140, damp: 24, stepUp: 0.6,
  // Contacts: restitution, friction, and the head-on speed from which a hit costs hull (one, and one more each `hitPer` over it)
  restitution: 0.25, friction: 0.35, hitSpeed: 7, hitPer: 8, landHard: 11,
  // The finish window after the winner; a racer stuck or far off the course is towed back and passes through others for a while
  grace: 30, stuck: 3.5, off: 260, offTime: 8, ghost: 1.5,
};

export type SpeederKind = "bike" | "land" | "air" | "pod" | "beast";
// (2026-12-28, house rule) A beast ridden in a race or a chase goes by its name and its speed from its stat block: "Mount: Fathier, 60 ft.". It runs where a
// speeder hovers, at about half a speeder's pace and turning tighter, one faster on the page faster here; its hull is its wind
export const mountModel = (name: string, speed: number) => `Mount: ${name}, ${speed} ft.`;
export const mountOf = (model: string): { name: string; speed: number } | null => {
  const m = /^Mount: (.+), (\d+) ft\.$/.exec(model);
  return m ? { name: m[1], speed: Number(m[2]) } : null;
};
const paceOfMount = (model: string) => { const m = mountOf(model); return m ? within(m.speed / 50, 0.75, 1.3) : 1; };
export const speederKind = (model: string): SpeederKind => (mountOf(model) ? "beast" : /podracer/i.test(model) ? "pod" : /bike|swoop/i.test(model) ? "bike" : /air|snow|cloud/i.test(model) ? "air" : "land");
// The models are drawn 1.3 times their map size in a race (a landspeeder 3.4 m long, as the X-34). The
// boxes are their measured bounds at that size: half length and half width, how far the box's middle
// lies ahead of the model's origin, and its height; mass (tonnes), hull, and top speed and steering as
// shares of the plain figures
export const RACE_MODEL_SCALE = 1.3;
export const SPEEDER_BODY: Record<SpeederKind, { half: [number, number]; ahead: number; height: number; mass: number; hull: number; top: number; turn: number }> = {
  bike: { half: [1.79, 0.26], ahead: 0.51, height: 0.75, mass: 0.4, hull: 9, top: 1.04, turn: 1.12 },
  land: { half: [1.72, 0.91], ahead: -0.29, height: 0.8, mass: 1.1, hull: 14, top: 1, turn: 1 },
  air: { half: [1.96, 1.52], ahead: 0, height: 0.9, mass: 1, hull: 12, top: 1, turn: 0.95 },
  beast: { half: [1.35, 0.5], ahead: 0, height: 1.9, mass: 0.6, hull: 10, top: 0.55, turn: 1.35 },
  // A podracer (POD below): from the engines' intakes to the cockpit's tail, and the engines' span; built in metres (tools/blender/build-pods.py)
  pod: { half: [9, 2.9], ahead: 0, height: 1.8, mass: 2.6, hull: 18, top: 1, turn: 1 },
};
// A beast race is one lap of the course (three at a beast's pace would take ten minutes)
export const BEAST_LAPS = 1;
const inertiaOf = (kind: SpeederKind) => (SPEEDER_BODY[kind].mass * (SPEEDER_BODY[kind].half[0] ** 2 + SPEEDER_BODY[kind].half[1] ** 2)) / 3;

// ---- Pod racing (2026-11-27; the user: "a pod racing minigame inspired by the pod race in Episode I: much faster, longer tracks, real pod
// racer models, more fidelity", with original courses and pods). HOUSE RULES throughout: the books name pod racers only as a Racer background's
// specialty, and give the Racing activity's entry fee (250 cr) and the hire of a vehicle (1,000 cr), which a podrace charges. A podracer is two
// engines tethered by cables to an open cockpit, steered by running one engine harder than the other (a full stick takes back some of the
// inside engine's thrust, so a hard turn slows it). It runs about four times a speeder's pace round a course of 10-12 km a lap (`podCourse`:
// a canyon between cliffs, natural arches, a tunnel through a ridge, a field of rock spires, a jump over a ravine, open flats, a grid before
// the stands). Boost has no meter: it heats the engines, and an engine that reaches its limit catches fire, pulls the pod to its side and
// burns a hull point every few seconds until the pilot puts it out (Repair: a few seconds at reduced power and steering). A pod race steps
// at 1/180 s, a pod's engines are tested against the rock walls as well as its middle, so nothing is passed through at 800 km/h.
export const POD = {
  laps: 3, width: 44, step: 8, gates: 16, radius: 1650, tick: 1 / 180,
  // m/s: plain driving (540 km/h) and boost (810 km/h), and the accelerations
  drive: 150, boost: 225, accel: 30, boostAccel: 42, brake: 60, reverse: 10, coast: 12,
  // Sideways grip (m/s²: the engines drag the cockpit along their line), on oil; the yaw rate at a full stick (rad/s), halved at `steerHalf` m/s;
  // how much of the inside engine's thrust a full stick takes back; how hard a burning engine pulls the pod round (rad/s at a full loss)
  grip: 105, slickGrip: 24, steer: 1.3, steerHalf: 300, split: 0.35, pull: 0.6,
  // Hover height, the rise a pod rides up in a tick, the steepness that is a wall (rise a metre), contacts (as RACE's, at a pod's speeds)
  // (`band`: how far over its hover height the repulsors still hold it down, by the spring `hold`; `swell`: the most the land rises and falls by the
  // way, a speeder's 14 m)
  // (`snap`: a single blow that costs this share of a pod's hull or more snaps a cable: the pod is out)
  hover: 1.5, band: 6, hold: 30, swell: 5, stepUp: 1.1, wall: 1.4, hitSpeed: 12, hitPer: 9, landHard: 22, snap: 0.45,
  // Heat a second of boost at full thrust, and of plain driving (it cools a little); how fast it cools off the throttle; the share of thrust left to
  // a burning engine; the seconds a hull point burns; a repair's seconds, the power and steering left while the pilot works, the heat left after
  heatBoost: 0.11, heatDrive: -0.035, cool: 0.1, weak: 0.3, burn: 2.5, repair: 2.5, repairPower: 0.6, after: 0.5,
  // Rivals: the sideways acceleration they take a bend at, how far they look for what is on the track
  lateral: 80, look: 0.6,
  // Off the course past this (m) for RACE.offTime seconds: towed back; towed back at this speed
  off: 170, towSpeed: 30,
  // The purse by place (the book's Racing results pay 500 to 10,000 cr for a week of races), the entry fee and the hire of a pod (the book's)
  prizes: [4000, 2000, 1250, 500], entry: 250, hire: 1000,
  // Mending a pod of the party's own that was wrecked in a race (house rule)
  mend: 1000,
};
// The makes of pod (tools/blender/build-pods.py builds each; original designs after the film's look): hull, top speed and steering as shares of
// the plain figures, how fast its engines heat, and what one costs to buy (house rule: the books price no pod; a landspeeder is 10,000 cr, an
// airspeeder 14,500). A pod of the party's own races without the hire; wrecked in a race, it is mended for POD.mend
export type PodMake = "arrow" | "brute" | "ring" | "sting" | "scrap";
export const POD_MAKES: Record<PodMake, { name: string; note: string; hull: number; top: number; turn: number; heat: number; price: number }> = {
  arrow: { name: "Arrowhead", note: "long needle engines: quick, light, and soon broken", hull: 15, top: 1.02, turn: 1.04, heat: 1, price: 18000 },
  brute: { name: "Bruiser", note: "two great armoured engines behind grille intakes: heavy, hard to hurt, slow to turn", hull: 23, top: 0.985, turn: 0.92, heat: 0.95, price: 20000 },
  ring: { name: "Ringjet", note: "ring intakes that run cool: the steady all-rounder", hull: 18, top: 1, turn: 1, heat: 0.85, price: 16000 },
  sting: { name: "Stinger", note: "finned engines that turn sharp and run hot", hull: 16, top: 1.005, turn: 1.1, heat: 1.12, price: 18000 },
  scrap: { name: "Scrapper", note: "built from salvage, one engine unlike the other: tough, a little slow", hull: 20, top: 0.975, turn: 0.98, heat: 1.04, price: 12000 },
};
// Where podraces are held (house rule): on desert, rocky and volcanic worlds
export const podWorld = (biome?: string) => /desert|barren|volcanic/i.test(biome ?? "");
export const podMakeOf = (model: string): PodMake => (Object.keys(POD_MAKES) as PodMake[]).find((k) => model.toLowerCase().includes(POD_MAKES[k].name.toLowerCase())) ?? "ring";
export const podModel = (make: PodMake) => `Podracer (${POD_MAKES[make].name})`;
// The pilots of the field (original), each with a make and a way of racing: pace (a share of the plain speed), daring, how hot they let the
// engines run before easing off (past 1 they set them alight), and how keen they are to ram whoever is alongside
export const POD_PILOTS: { name: string; make: PodMake; pace: number; daring: number; margin: number; aggro: number; note: string }[] = [
  { name: "Brekka Vool", make: "brute", pace: 0.985, daring: 0.6, margin: 0.9, aggro: 0.85, note: "the champion, and a dirty one: rams whoever is alongside" },
  { name: "Mira Kesh", make: "arrow", pace: 0.99, daring: 0.5, margin: 0.82, aggro: 0.05, note: "fast and clean" },
  { name: "Ixo Daramar", make: "sting", pace: 0.975, daring: 0.9, margin: 1.06, aggro: 0.3, note: "boosts until the engines burn" },
  { name: "Old Tolluk", make: "ring", pace: 0.945, daring: 0.2, margin: 0.6, aggro: 0, note: "a careful veteran" },
  { name: "Pell Oranse", make: "scrap", pace: 0.93, daring: 0.4, margin: 0.75, aggro: 0.1, note: "a rookie in a pod of scrap" },
  { name: "Rhuul Garr", make: "brute", pace: 0.955, daring: 0.5, margin: 0.86, aggro: 0.6, note: "a heavy pod and a heavy hand" },
  { name: "Skarra Venn", make: "arrow", pace: 0.97, daring: 0.7, margin: 0.93, aggro: 0.2, note: "quick, in a light pod that breaks easily" },
];
const angleWrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const within = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const easeStep = (a: number, b: number, v: number) => {
  const t = within((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Mines go off under a racer (hurting it, and those near less) and throw it; an oil slick takes the grip away
export type HazardKind = "slick" | "mine";
export interface Hazard { id: number; kind: HazardKind; p: Vec3; r: number; spent: boolean }
export const HAZARD_STATS = { mine: { r: 0.8, trigger: 2.2, blast: 8, damage: 3, near: 1, lift: 8, push: 11 }, slick: { r: 9 } };

// The shape a piece is struck by, at its drawn size of 1 (siteAssets.tsx gives these with the pieces): a
// circle or a box of half sizes (along the piece's x, along its z), from `base` to `h` high; a wider
// circle that only drags (shrubs, low boughs); whether a speeder breaks it (crates, pylons), and its mass
// (`pair`: the circle stands twice, this far either side of the piece's middle along its x: an arch's legs)
export interface PropHit { r?: number; box?: [number, number]; h: number; base?: number; soft?: number; breaks?: boolean; mass?: number; pair?: number }
export interface RaceProp { id: number; key: string; p: Vec3; yaw: number; scale: number; v: number; hit?: PropHit }
// What a course is dressed with: the library's pieces for the world's trees, shrubs and boulders, and the shapes of every piece
// `crossings`: what the land of the world puts across the course (see "Skies and landforms": a gorge, a hill, a river or lava under bridges)
// `sea`: the course is over open water (a water craft's trip, "Over the water"): flat, marked by buoys, with rocks standing out of the sea
export interface RaceScenery { trees: string[]; shrubs: string[]; boulders: string[]; hits: Record<string, PropHit>; crossings?: CrossingKind[]; sea?: boolean; biome?: string }
export interface RaceGate { p: Vec3; yaw: number; half: number; s: number }
export interface RaceRamp { p: Vec3; yaw: number; len: number; wid: number; h: number }
// A ravine across a trail: `yaw` along the trail
export interface RaceDip { p: Vec3; yaw: number; len: number; wid: number; depth: number }
// A shortcut: its line every few metres, its width, the track distances where it leaves and joins, its ramp and ravine
export interface RaceTrail { points: Vec3[]; width: number; from: number; to: number; ramp: number; dip: number }
// Something on the track a rival steers round: the track point it is at, how far right of the centre, its half width
interface RaceMark { at: number; lat: number; half: number; prop?: number; hazard?: number }
export interface RaceTrack {
  seed: number; laps: number; width: number; step: number;
  // The centre line round the loop every `step` metres, the heading and the bend (radians a metre) at each point
  points: Vec3[]; yaws: number[]; bends: number[]; length: number;
  gates: RaceGate[]; ramps: RaceRamp[]; dips: RaceDip[]; trails: RaceTrail[]; props: RaceProp[]; hazards: Hazard[]; marks: RaceMark[];
  hills: number[];
  // The land (2026-11-10, shared/logic/terrain.ts): a height field of the biome's own kind over the whole course, a tenth of it near the track and all of it
  // far from it; a course without one (an older save) has the swells of `hills` as before
  land?: Terrain;
  // Distance to the nearest centre line (track or trail) on a grid of `cell` metres, for the lie of the ground, and how far round the lap
  // the nearest point of the main track is (-1 where a trail is nearer)
  field: { x0: number; z0: number; cell: number; n: number; d: Float32Array; s?: Float32Array };
  // The land's features across the course (2026-10-26, see "Skies and landforms"): a gorge the track drops into and climbs out of, a hill it
  // goes over, rivers or flows of lava it crosses on bridges
  features?: RaceFeature[];
  rivers?: RaceRiver[];
  bridges?: RaceBridge[];
  // A road (2026-10-27, "On the road: the trip"): the course is a way from here to there, not a lap. `finish`: how far round the loop the last
  // gate (the end of the road) is; `block`: a roadblock across it, where (round the loop) and which props make it
  road?: { finish: number; block?: RoadBlockSite };
  // Over open water (`RaceScenery` `sea`): the ground is the face of the water, level everywhere
  sea?: boolean;
  // A podrace's course (`podCourse`), how far past the way's edge the land eases from its swell to its full height (a speeder's: 30 to 300 m),
  // and where round the lap its sections lie (`layPodSections`)
  pod?: boolean; ease?: [number, number]; sections?: PodSections;
  extent: number; limit: number;
}
// A roadblock's place on its course: the props that make the barrier, the guards who stand by it (x, z, heading) and the speeders they keep at the
// roadside (2026-10-30, the user: guards that fire at a speeder crashing through, and sometimes ride after it); `chase` says whether this
// block's guards ride after a party that breaks through (seeded by the course, so the same road always does)
export interface RoadBlockSite { at: number; props: number[]; guards: { x: number; z: number; yaw: number }[]; rigs: { x: number; z: number; yaw: number }[]; chase: boolean }
// The spec of a road: how far round the loop it runs (a share of its length) and whether a roadblock stands across it
export interface RoadSpec { share?: number; block?: boolean }

// A gorge: the track drops `depth` metres into a slot between walls from `at - len / 2` to `at + len / 2` round the lap (`ramp` metres down
// and as many up); a hill: a rise of `depth` metres round the track point `p`, `len` across, that the track goes over
// A podrace's canyon (2026-11-27): cliffs `depth` high standing from `wall` metres off the centre line (it wanders a little, by `ph`) over the
// stretch, the plateau over them falling away into the land 150-210 m off; its tunnel: the same with walls nearer the way, a ceiling `roof`
// metres over it from `at - len / 2 + ramp` to `at + len / 2 - ramp`, and the ridge `depth` high over that
export interface RaceFeature { kind: "gorge" | "hill" | "canyon" | "tunnel"; at: number; len: number; depth: number; p: Vec3; ramp: number; wall?: number; roof?: number; ph?: number }
// A river (or a flow of lava) across the ground: its line, half its width, its banks' width, how far its surface lies under the land, the
// box it is in
export interface RaceRiver { lava: boolean; line: [number, number][]; half: number; bank: number; drop: number; box: [number, number, number, number] }
// A bridge where the course crosses a river: its deck's centre line (the course's own points) and the width of the way it carries
export interface RaceBridge { points: Vec3[]; width: number; lava: boolean }
// The deck reaches `deck` metres past the way's edge, its rails stand `rail` past it; lava burns a hull point each `lavaBurn` seconds
export const CROSSING = { gorgeDepth: 26, gorgeLen: 340, gorgeRamp: 90, hillHeight: 18, hillRadius: 80, riverHalf: 10, riverBank: 7, riverDrop: 2.6, lavaBurn: 0.5, deck: 2.4, rail: 1.7 };

// ---- The course

// The size of a course, a speeder race's or a podrace's: the loop's radius and its control points (at least, and how many more at most), the
// way's width, the step of its line and its gates; how near it may come back to itself (in widths) and from how far along that is tested, its
// tightest bend (radius, m), whether it has shortcuts, the straight kept for the grid behind the line and ahead of it, the distance grid's cell
// and reach, and over what distance from the way (past its edge) the land eases from the course's own swell to its full height
// (`shape`: the control points' distances from the centre, as shares of the radius: a lobe's, its neighbours', a pinched one's, and the rest's
// least and spread)
interface CourseSpec { shape: [number, number, number, number, number]; radius: number; points: [number, number]; width: number; step: number; gates: number; apart: number; clear: number; bend: number; shortcuts: boolean; grid: [number, number]; cell: number; reach: number; ease: [number, number]; pod?: boolean }
const SPEEDER_COURSE: CourseSpec = { shape: [1.55, 0.8, 0.6, 0.72, 0.28], radius: RACE.radius, points: [10, 3], width: RACE.width, step: RACE.step, gates: RACE.gates, apart: 90, clear: 2.4, bend: 22, shortcuts: true, grid: [40, 100], cell: 6, reach: 104, ease: [30, 300] };
const POD_COURSE: CourseSpec = { shape: [1.3, 0.92, 0.74, 0.82, 0.18], radius: POD.radius, points: [13, 3], width: POD.width, step: POD.step, gates: POD.gates, apart: 500, clear: 6, bend: 110, shortcuts: false, grid: [130, 260], cell: 8, reach: 230, ease: [40, 190], pod: true };

// A closed loop through control points round a centre: one or two pushed out into lobes (a long way
// round that a shortcut can cut across the neck of), others pinched in to make hairpins; through a
// centripetal Catmull-Rom spline (no loops or cusps), sampled every few metres
function raceLoop(r: ReturnType<typeof createRandom>, spec: CourseSpec = SPEEDER_COURSE): [number, number][] {
  const n = spec.points[0] + Math.floor(r.next() * spec.points[1]);
  const lobe = Math.floor(r.next() * n);
  const lobes = new Set(r.next() < 0.6 ? [lobe, (lobe + Math.floor(n / 2)) % n] : [lobe]);
  const nextTo = (i: number) => [...lobes].some((l) => Math.abs(((i - l + n + n / 2) % n) - n / 2) === 1);
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !lobes.has(i) && !nextTo(i));
  const pinched = new Set([r.pick(free), r.pick(free)]);
  const ctrl: [number, number][] = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + (r.next() - 0.5) * 0.3;
    const [lobeOut, nextOut, pinch, least, spread] = spec.shape;
    const shape = lobes.has(i) ? lobeOut : nextTo(i) ? nextOut : pinched.has(i) ? pinch : least + r.next() * spread;
    const rad = spec.radius * shape;
    return [Math.cos(a) * rad, Math.sin(a) * rad];
  });
  const dense: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [ctrl[(i - 1 + n) % n], ctrl[i], ctrl[(i + 1) % n], ctrl[(i + 2) % n]];
    const knot = (a: [number, number], b: [number, number]) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-3;
    const k1 = knot(p0, p1);
    const k2 = k1 + knot(p1, p2);
    const k3 = k2 + knot(p2, p3);
    for (let s = 0; s < 40; s++) {
      const t = k1 + ((k2 - k1) * s) / 40;
      const lerp = (a: [number, number], b: [number, number], ta: number, tb: number): [number, number] => {
        const w = (t - ta) / (tb - ta || 1e-6);
        return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w];
      };
      const a1 = lerp(p0, p1, 0, k1);
      const a2 = lerp(p1, p2, k1, k2);
      const a3 = lerp(p2, p3, k2, k3);
      const b1 = lerp(a1, a2, 0, k2);
      const b2 = lerp(a2, a3, k1, k3);
      dense.push(lerp(b1, b2, k1, k2));
    }
  }
  return dense;
}
// Resampled at an even step round the closed loop
function evenLoop(dense: [number, number][], step: number): { points: [number, number][]; length: number; step: number } {
  const lens = [0];
  for (let i = 1; i <= dense.length; i++) lens.push(lens[i - 1] + Math.hypot(dense[i % dense.length][0] - dense[i - 1][0], dense[i % dense.length][1] - dense[i - 1][1]));
  const length = lens[lens.length - 1];
  const n = Math.round(length / step);
  const even = length / n;
  const points: [number, number][] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * even;
    while (lens[j + 1] < s) j++;
    const w = (s - lens[j]) / (lens[j + 1] - lens[j] || 1);
    const [a, b] = [dense[j], dense[(j + 1) % dense.length]];
    points.push([a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]);
  }
  return { points, length, step: even };
}
// A loop fits when it never comes back near itself (the track's width twice over, and some; a podrace's six times, for its canyon's walls)
// and bends no tighter than 22 m (a podrace's 110 m)
function loopFits(points: [number, number][], step: number, width: number, spec: CourseSpec = SPEEDER_COURSE): boolean {
  const n = points.length;
  const apart = Math.ceil(spec.apart / step);
  for (let i = 0; i < n; i += 2) {
    for (let j = i + apart; j < n; j += 2) {
      if (n - (j - i) < apart) continue;
      if (Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) < width * spec.clear) return false;
    }
  }
  const yaws = loopYaws(points);
  const k = Math.max(3, Math.round(12 / step));
  for (let i = 0; i < n; i++) if (Math.abs(angleWrap(yaws[(i + k) % n] - yaws[(i - k + n) % n])) / (2 * k * step) > 1 / spec.bend) return false;
  return true;
}
const loopYaws = (points: [number, number][]) => points.map((_, i) => {
  const [a, b] = [points[(i - 1 + points.length) % points.length], points[(i + 1) % points.length]];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
});

// The rolling ground: three long swells, never steeper than about 1 in 10
function hillsAt(hills: number[], x: number, z: number): number {
  return 3.2 * Math.sin(x * 0.0105 + hills[0]) * Math.sin(z * 0.0123 + hills[1]) + 1.6 * Math.sin((0.6 * x + 0.8 * z) * 0.019 + hills[2]) + 0.8 * Math.sin((0.9 * x - 0.43 * z) * 0.033 + hills[3]);
}
function fieldAt(track: RaceTrack, x: number, z: number): number {
  const f = track.field;
  const fx = (x - f.x0) / f.cell;
  const fz = (z - f.z0) / f.cell;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  if (ix < 0 || iz < 0 || ix >= f.n - 1 || iz >= f.n - 1) return 999;
  const [wx, wz] = [fx - ix, fz - iz];
  const at = (i: number, j: number) => f.d[j * f.n + i];
  return (at(ix, iz) * (1 - wx) + at(ix + 1, iz) * wx) * (1 - wz) + (at(ix, iz + 1) * (1 - wx) + at(ix + 1, iz + 1) * wx) * wz;
}
// How far a point is from the nearest centre line, track or trail (from the grid; for scenery and the look of the ground)
export const raceDistance = (track: RaceTrack, x: number, z: number) => fieldAt(track, x, z);
// What the land's biome pack stands by a course (client/src/components/Map/terrain.tsx `RacePackDress`; the rocks, dead trees and palms of it are props the speeders strike,
// `mega:` in `track.props`): ground cover from the way's verge out to 160 m, the rest clear of the way by 16 m, none in a river or on the sea, the spots nearest the course
// kept when a tier is full. The same land, the same spots, on the server and in every browser.
export function raceEcology(track: RaceTrack, cap: Partial<Record<"cover" | "mid" | "rock", number>> = { cover: 1300, mid: 160, rock: 320 }): EcoSpot[] {
  const biome = track.land?.biome ?? "";
  if (!track.land || track.sea || !ECOLOGY[biome]) return [];
  const w2 = track.width / 2;
  const dry = (x: number, z: number) => !track.rivers?.length || !raceWater(track, x, z);
  return ecologySpots(track.land, biome, {
    within: (x, z) => { const d = raceDistance(track, x, z); return d > w2 + 5 && d < 420 && dry(x, z); },
    cover: (x, z) => raceDistance(track, x, z) < 160,
    focus: (x, z) => raceDistance(track, x, z),
    seed: 17,
    cap,
  }).filter((s) => s.tier === "cover" || raceDistance(track, s.x, s.z) > w2 + 16);
}
// Where a point lies across the main track (2026-11-11, the ground's wheel ruts): how far to the side of the centre line (metres, signed: the left of the
// heading is positive), the unit vector that points that way, and how far round the lap. Null where the track is not near (past 14 m) or a trail is nearer.
export function raceWay(track: RaceTrack, x: number, z: number): { lat: number; nx: number; nz: number; s: number } | null {
  if (fieldAt(track, x, z) > 14) return null;
  const s = fieldS(track, x, z);
  if (s < 0) return null;
  const n = track.points.length;
  const at = Math.round(s / track.step);
  let best = -1;
  let bestD = Infinity;
  for (let k = -3; k <= 3; k++) {
    const i = (((at + k) % n) + n) % n;
    const d = (track.points[i][0] - x) ** 2 + (track.points[i][2] - z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  const yaw = track.yaws[best];
  const [nx, nz] = [-Math.sin(yaw), Math.cos(yaw)];
  return { lat: (x - track.points[best][0]) * nx + (z - track.points[best][2]) * nz, nx, nz, s: best * track.step };
}

// How far round the lap the nearest point of the main track is (from the grid: blended between its cells, or the nearest cell's where
// they disagree, by the start line or between two stretches of track), -1 where a trail is nearer
function fieldS(track: RaceTrack, x: number, z: number): number {
  const f = track.field;
  if (!f.s) return -1;
  const fx = (x - f.x0) / f.cell;
  const fz = (z - f.z0) / f.cell;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  if (ix < 0 || iz < 0 || ix >= f.n - 1 || iz >= f.n - 1) return -1;
  const [wx, wz] = [fx - ix, fz - iz];
  const c = [f.s[iz * f.n + ix], f.s[iz * f.n + ix + 1], f.s[(iz + 1) * f.n + ix], f.s[(iz + 1) * f.n + ix + 1]];
  if (c.some((v) => v < 0) || Math.max(...c) - Math.min(...c) > 40) return c[(wz > 0.5 ? 2 : 0) + (wx > 0.5 ? 1 : 0)];
  return (c[0] * (1 - wx) + c[1] * wx) * (1 - wz) + (c[2] * (1 - wx) + c[3] * wx) * wz;
}
// A river's segments by cell of 24 m (each listed in the cells its channel reaches), so a point tests only those near it
const RIVER_CELLS = new WeakMap<RaceRiver, Map<number, [number, number, number, number, number][]>>();
function riverCells(rv: RaceRiver) {
  let cells = RIVER_CELLS.get(rv);
  if (cells) return cells;
  cells = new Map();
  const reach = rv.half + rv.bank;
  for (let i = 1; i < rv.line.length; i++) {
    const seg: [number, number, number, number, number] = [rv.line[i - 1][0], rv.line[i - 1][1], rv.line[i][0], rv.line[i][1], 0];
    for (let cx = Math.floor((Math.min(seg[0], seg[2]) - reach) / SEG_CELL); cx <= Math.floor((Math.max(seg[0], seg[2]) + reach) / SEG_CELL); cx++) {
      for (let cz = Math.floor((Math.min(seg[1], seg[3]) - reach) / SEG_CELL); cz <= Math.floor((Math.max(seg[1], seg[3]) + reach) / SEG_CELL); cz++) {
        const key = cellKey(cx, cz);
        const list = cells.get(key);
        if (list) list.push(seg);
        else cells.set(key, [seg]);
      }
    }
  }
  RIVER_CELLS.set(rv, cells);
  return cells;
}
// The river whose channel a point is in: how far from its middle, and how far down its banks (0 at the top, 1 at the water)
function riverAt(track: RaceTrack, x: number, z: number): { rv: RaceRiver; dr: number; sink: number } | null {
  for (const rv of track.rivers ?? []) {
    const [x0, z0, x1, z1] = rv.box;
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    let dr = Infinity;
    for (const seg of riverCells(rv).get(cellKey(Math.floor(x / SEG_CELL), Math.floor(z / SEG_CELL))) ?? []) dr = Math.min(dr, segDistance(x, z, seg));
    if (dr < rv.half + rv.bank) return { rv, dr, sink: easeStep(rv.half + rv.bank, rv.half, dr) };
  }
  return null;
}
// The height of the ground: the land (below), cut by the rivers' channels down to their surface (which a speeder hovers over), except
// where the course crosses one on a bridge, whose deck is level with the land
export function groundAt(track: RaceTrack, x: number, z: number, ramps = true): number {
  const y = landAt(track, x, z, ramps);
  const river = track.rivers?.length ? riverAt(track, x, z) : null;
  if (!river || river.sink <= 0) return y;
  if (onCourse(track, nearCentre(track, x, z), CROSSING.deck)) return y;
  return y - river.rv.drop * river.sink;
}
// The surface of a river or of lava at a point, for drawing it: its height and whether it is lava (null off every channel)
export function raceWater(track: RaceTrack, x: number, z: number): { level: number; lava: boolean; inside: boolean } | null {
  const river = track.rivers?.length ? riverAt(track, x, z) : null;
  return river ? { level: landAt(track, x, z, false) - river.rv.drop, lava: river.rv.lava, inside: river.dr < river.rv.half } : null;
}
// The land: the swells, hills rising away from the course on either side, a gorge's slot and a hill on the track, the ravines of the
// trails, and (unless left out, for drawing the ground under them) the ramps
function landAt(track: RaceTrack, x: number, z: number, ramps = true): number {
  if (track.sea) return 0;
  const d = fieldAt(track, x, z);
  // (the terrain's ground, eased down to a few metres' swell where the speeders run and up to its full height a few hundred metres off the track)
  const [e0, e1] = track.ease ?? [30, 300];
  const swell = Math.min(0.22, (track.pod ? POD.swell : 14) / Math.max(1, track.land?.max ?? 1));
  let y = track.land ? terrainHeight(track.land, x, z) * (swell + (1 - swell) * easeStep(track.width / 2 + e0, track.width / 2 + e1, d)) : hillsAt(track.hills, x, z) + easeStep(track.width / 2 + 8, track.width / 2 + 98, d) * (8 + 5 * Math.sin(x * 0.009 + track.hills[4]) * Math.cos(z * 0.008 + track.hills[5]));
  for (const f of track.features ?? []) {
    if (f.kind === "hill") {
      const r2 = ((x - f.p[0]) ** 2 + (z - f.p[2]) ** 2) / (f.len / 2) ** 2;
      if (r2 < 9) y += f.depth * Math.exp(-r2);
    } else if (f.kind === "canyon" || f.kind === "tunnel") {
      if (d > 215) continue;
      const s = fieldS(track, x, z);
      if (s < 0) continue;
      const a = easeStep(f.at - f.len / 2, f.at - f.len / 2 + f.ramp, s) * easeStep(f.at + f.len / 2, f.at + f.len / 2 - f.ramp, s);
      if (a <= 0) continue;
      // (the cliffs by the exact distance from the way, not the grid's: a face 7 m across is finer than its 8 m cells, which would cut it in teeth)
      const exact = d < 64 ? nearCentre(track, x, z).d : d;
      y += f.depth * a * canyonRise(f, s, exact < 999 ? exact : d);
    } else if (d < track.width / 2 + 12) {
      // The gorge's walls: cliffs, standing from 3 m off the track's edge to 9 m (the land beyond rises as it does anywhere)
      const s = fieldS(track, x, z);
      if (s < 0) continue;
      const a = easeStep(f.at - f.len / 2, f.at - f.len / 2 + f.ramp, s) * easeStep(f.at + f.len / 2, f.at + f.len / 2 - f.ramp, s);
      if (a > 0) y -= f.depth * a * (1 - easeStep(track.width / 2 + 3, track.width / 2 + 9, d));
    }
  }
  for (const dip of track.dips) {
    const [dx, dz] = [x - dip.p[0], z - dip.p[2]];
    const u = Math.abs(dx * Math.cos(dip.yaw) + dz * Math.sin(dip.yaw)) / (dip.len / 2);
    const v = Math.abs(-dx * Math.sin(dip.yaw) + dz * Math.cos(dip.yaw)) / (dip.wid / 2);
    if (u < 1 && v < 1) y -= dip.depth * easeStep(1, 0.45, u) * easeStep(1, 0.7, v);
  }
  if (ramps) {
    for (const ramp of track.ramps) {
      const [dx, dz] = [x - ramp.p[0], z - ramp.p[2]];
      const u = dx * Math.cos(ramp.yaw) + dz * Math.sin(ramp.yaw);
      const v = -dx * Math.sin(ramp.yaw) + dz * Math.cos(ramp.yaw);
      // (a bluff of the land: eased up from the ground to its lip, its sides falling away, so that a jump is a slope the land has and not a wedge laid on it)
      if (Math.abs(u) <= ramp.len / 2 && Math.abs(v) <= ramp.wid / 2) y += ramp.h * easeStep(-ramp.len / 2, ramp.len / 2, u) * (0.15 + 0.85 * (1 - easeStep(ramp.wid * 0.25, ramp.wid / 2, Math.abs(v))));
    }
  }
  return y;
}
// Where a canyon's cliff (a tunnel's wall) stands off the centre line `s` metres round the lap, and how much of its height stands at `d` metres
// off: nothing on the way, the cliff from its foot to two thirds of its height in 7 m (a tunnel's wall in 3), a ledge, the rest above it, the
// plateau's top broken a little, falling away 150-210 m off
export function canyonWall(f: RaceFeature, s: number): number {
  return f.kind === "tunnel" ? f.wall ?? 18 : (f.wall ?? 26) + 5 * Math.sin(s * 0.011 + (f.ph ?? 0)) + 2.5 * Math.sin(s * 0.037 + 2 * (f.ph ?? 0));
}
function canyonRise(f: RaceFeature, s: number, d: number): number {
  const wall = canyonWall(f, s);
  const face = f.kind === "tunnel" ? 3 : 7;
  const climb = easeStep(wall, wall + face, d) * 0.62 + easeStep(wall + face + 6, wall + face + 14, d) * 0.38;
  return climb * (1 - easeStep(150, 210, d)) * (f.kind === "canyon" ? 0.85 + 0.15 * Math.sin(s * 0.013 + d * 0.05 + (f.ph ?? 0)) : 1);
}
// A podrace's tunnel's ceiling over a point (the height of the way under its roof), or Infinity where there is none overhead
export function tunnelCeiling(track: RaceTrack, x: number, z: number): number {
  for (const f of track.features ?? []) {
    if (f.kind !== "tunnel") continue;
    if (Math.abs(x - f.p[0]) > f.len || Math.abs(z - f.p[2]) > f.len) continue;
    if (fieldAt(track, x, z) > (f.wall ?? 18) + 3) continue;
    const s = fieldS(track, x, z);
    if (s < f.at - f.len / 2 + f.ramp || s > f.at + f.len / 2 - f.ramp) continue;
    const i = Math.round(s / track.step) % track.points.length;
    return track.points[i][1] + (f.roof ?? 16);
  }
  return Infinity;
}
// For drawing a podrace's ground: whether a point lies by its canyon (its cliffs want a finer mesh), within `reach` metres of the way
export function inCanyon(track: RaceTrack, x: number, z: number, reach = 140): boolean {
  if (!track.sections?.canyon || fieldAt(track, x, z) > reach) return false;
  const s = fieldS(track, x, z);
  return s >= track.sections.canyon[0] - 60 && s <= track.sections.canyon[1] + 60;
}
// For drawing a podrace's canyon: its cliffs are drawn as a strip that follows the way (a square grid of heights cuts a cliff that runs across
// it into teeth), and the grid's ground under the strip is sunk out of sight: the height to sink it to, or null where the strip does not lie
export const CANYON_STRIP = { margin: 60, inner: 2, outer: 165 };
export function canyonSunk(track: RaceTrack, x: number, z: number): number | null {
  const f = track.features?.find((q) => q.kind === "canyon");
  if (!f || !inCanyon(track, x, z, CANYON_STRIP.outer)) return null;
  const s = fieldS(track, x, z);
  if (s < f.at - f.len / 2 - CANYON_STRIP.margin + 10 || s > f.at + f.len / 2 + CANYON_STRIP.margin - 10) return null;
  const near = nearCentre(track, x, z).d;
  const d = near < 999 ? near : fieldAt(track, x, z);
  if (d < canyonWall(f, s) - CANYON_STRIP.inner + 0.8 || d > CANYON_STRIP.outer - 6) return null;
  return track.points[Math.round(s / track.step) % track.points.length][1] - 4;
}
// For drawing the ground under a podrace's tunnel (the land's own cliffs would cut through the inside between the ground's samples): the
// height of the way where a point lies under the tunnel's ridge (its lid, `reach` metres either side of the way), else null
export function tunnelFloor(track: RaceTrack, x: number, z: number, reach = 26): number | null {
  for (const f of track.features ?? []) {
    if (f.kind !== "tunnel") continue;
    if (Math.abs(x - f.p[0]) > f.len || Math.abs(z - f.p[2]) > f.len) continue;
    if (fieldAt(track, x, z) > (f.wall ?? 18) + reach) continue;
    const s = fieldS(track, x, z);
    if (s < f.at - f.len / 2 + f.ramp || s > f.at + f.len / 2 - f.ramp) continue;
    return track.points[Math.round(s / track.step) % track.points.length][1];
  }
  return null;
}
// A podrace's sections (2026-11-27): its tunnel (450-600 m through a ridge 55-75 m high, the way 36 m wide under a ceiling 16 m up, on a
// near-straight), its canyon (1.4-1.8 km between cliffs 40-60 m high), its jump (a rise across the way and a ravine past its lip, 300 m across,
// cleared at racing speed and climbed out of below it) and a field of rock spires standing on the way. Each is clear of the start (700 m past
// the line, 400 m before it), of the land's crossings and of the others; where each lies round the lap is returned for the props to dress
export interface PodSections { tunnel?: [number, number]; canyon?: [number, number]; jump?: [number, number]; spires?: [number, number] }
function layPodSections(track: RaceTrack, r: ReturnType<typeof createRandom>, crossings: [number, number][]): PodSections {
  const { step, length, width: W } = track;
  const n = track.points.length;
  const taken: [number, number][] = [...crossings];
  const bendMost = (a: number, b: number) => {
    let most = 0;
    for (let s = a; s <= b; s += step) most = Math.max(most, track.bends[Math.round(s / step) % n]);
    return most;
  };
  const find = (len: number, bend: number): number => {
    for (const ease of [1, 1.6, 2.6]) {
      for (let tries = 0; tries < 60; tries++) {
        const at = 700 + len / 2 + r.next() * Math.max(1, length - 1100 - len);
        const [a, b] = [at - len / 2, at + len / 2];
        if (b > length - 400 || taken.some(([p, q]) => a < q + 140 && b > p - 140) || bendMost(a, b) > bend * ease) continue;
        taken.push([a, b]);
        return at;
      }
    }
    return -1;
  };
  const pointOf = (s: number) => track.points[Math.round(s / step) % n];
  const out: PodSections = {};
  track.features = track.features ?? [];
  const tl = 450 + r.next() * 150;
  const t = find(tl, 1 / 350);
  if (t >= 0) {
    const p = pointOf(t);
    track.features.push({ kind: "tunnel", at: t, len: tl, depth: 55 + r.next() * 20, p: [p[0], 0, p[2]], ramp: 45, wall: W / 2 - 4, roof: 16, ph: r.next() * 6 });
    out.tunnel = [t - tl / 2, t + tl / 2];
  }
  const cl = 1400 + r.next() * 400;
  const c = find(cl, 1 / 150);
  if (c >= 0) {
    const p = pointOf(c);
    track.features.push({ kind: "canyon", at: c, len: cl, depth: 40 + r.next() * 20, p: [p[0], 0, p[2]], ramp: 160, wall: W / 2 + 4, ph: r.next() * 6 });
    out.canyon = [c - cl / 2, c + cl / 2];
  }
  const j = find(380, 1 / 600);
  if (j >= 0) {
    const [ri, di] = [Math.round((j - 60) / step) % n, Math.round((j + 80) / step) % n];
    track.ramps.push({ p: [track.points[ri][0], 0, track.points[ri][2]], yaw: track.yaws[ri], len: 90, wid: W + 30, h: 6 });
    track.dips.push({ p: [track.points[di][0], 0, track.points[di][2]], yaw: track.yaws[di], len: 170, wid: W + 260, depth: 30 });
    out.jump = [j - 190, j + 190];
  }
  const sp = find(600, 1 / 200);
  if (sp >= 0) out.spires = [sp - 300, sp + 300];
  return out;
}

// Which way the ground rises, and how steeply (rise a metre, along x and z)
function slopeAt(track: RaceTrack, x: number, z: number): [number, number] {
  const e = 0.75;
  return [(groundAt(track, x + e, z) - groundAt(track, x - e, z)) / (2 * e), (groundAt(track, x, z + e) - groundAt(track, x, z - e)) / (2 * e)];
}

// Lookups by cell: the segments of the centre lines, and the props, so a racer only tests what is near it
interface TrackIndex { segs: Map<number, number[]>; seg: [number, number, number, number, number][]; props: Map<number, number[]> }
const INDEXES = new WeakMap<RaceTrack, TrackIndex>();
const SEG_CELL = 24;
const PROP_CELL = 12;
const cellKey = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);
function trackIndexOf(track: RaceTrack): TrackIndex {
  let index = INDEXES.get(track);
  if (index) return index;
  index = { segs: new Map(), seg: [], props: new Map() };
  const lines: [Vec3[], number, boolean][] = [[track.points, -1, true], ...track.trails.map((t, i) => [t.points, i, false] as [Vec3[], number, boolean])];
  for (const [pts, owner, closed] of lines) {
    const count = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const [a, b] = [pts[i], pts[(i + 1) % pts.length]];
      const id = index.seg.length;
      index.seg.push([a[0], a[2], b[0], b[2], owner]);
      const [x0, x1] = [Math.floor(Math.min(a[0], b[0]) / SEG_CELL), Math.floor(Math.max(a[0], b[0]) / SEG_CELL)];
      const [z0, z1] = [Math.floor(Math.min(a[2], b[2]) / SEG_CELL), Math.floor(Math.max(a[2], b[2]) / SEG_CELL)];
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const key = cellKey(cx, cz);
        const list = index.segs.get(key);
        if (list) list.push(id);
        else index.segs.set(key, [id]);
      }
    }
  }
  track.props.forEach((prop, id) => {
    if (!prop.hit) return;
    const reach = Math.max((prop.hit.r ?? 0) + (prop.hit.pair ?? 0), prop.hit.box ? Math.hypot(prop.hit.box[0], prop.hit.box[1]) : 0, prop.hit.soft ?? 0);
    for (let cx = Math.floor((prop.p[0] - reach) / PROP_CELL); cx <= Math.floor((prop.p[0] + reach) / PROP_CELL); cx++) {
      for (let cz = Math.floor((prop.p[2] - reach) / PROP_CELL); cz <= Math.floor((prop.p[2] + reach) / PROP_CELL); cz++) {
        const key = cellKey(cx, cz);
        const list = index.props.get(key);
        if (list) list.push(id);
        else index.props.set(key, [id]);
      }
    }
  });
  INDEXES.set(track, index);
  return index;
}
const segDistance = (x: number, z: number, s: [number, number, number, number, number]) => {
  const [ax, az, bx, bz] = s;
  const [dx, dz] = [bx - ax, bz - az];
  const t = within(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
};
// The nearest centre line within 48 m: how far, and whose (-1 the track, else the trail's number)
function nearCentre(track: RaceTrack, x: number, z: number): { d: number; owner: number } {
  const index = trackIndexOf(track);
  const [cx, cz] = [Math.floor(x / SEG_CELL), Math.floor(z / SEG_CELL)];
  let best = { d: 999, owner: -1 };
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    for (const id of index.segs.get(cellKey(cx + i, cz + j)) ?? []) {
      const d = segDistance(x, z, index.seg[id]);
      if (d < best.d) best = { d, owner: index.seg[id][4] };
    }
  }
  return best;
}
// Whether a point is on the running surface (the track or a trail)
function onCourse(track: RaceTrack, near: { d: number; owner: number }, margin = 1): boolean {
  return near.d <= (near.owner < 0 ? track.width / 2 : track.trails[near.owner].width / 2) + margin;
}

// The course of a race: the loop, its shortcuts, gates, ramps, hazards, what lines it and the ground it runs over
// Where the course can be cut: pairs of track points whose chord saves about 150 m, and for the first
// few of them a trail that branches off at half the angle between the track and the chord, joins the
// same way and keeps well clear of the track between; never over the start, up to two and apart
function shortcutsOf(flat: [number, number][], yaws: number[], step: number, W: number): { i: number; j: number; line: [number, number][] }[] {
  const n = flat.length;
  const distTo = (x: number, z: number, skip: (i: number) => boolean) => {
    let best = Infinity;
    for (let i = 0; i < n; i++) if (!skip(i)) best = Math.min(best, Math.hypot(flat[i][0] - x, flat[i][1] - z));
    return best;
  };
  const bezier = (a: [number, number], ta: [number, number], tb: [number, number], b: [number, number], t: number): [number, number] => {
    const u = 1 - t;
    return [u * u * u * a[0] + 3 * u * u * t * ta[0] + 3 * u * t * t * tb[0] + t * t * t * b[0], u * u * u * a[1] + 3 * u * u * t * ta[1] + 3 * u * t * t * tb[1] + t * t * t * b[1]];
  };
  const pairs: { i: number; j: number; save: number }[] = [];
  for (let i = Math.ceil(120 / step); i < n - Math.ceil(160 / step); i += 2) {
    for (let j = i + Math.ceil(160 / step); j <= Math.min(n - Math.ceil(100 / step), i + Math.ceil(1400 / step)); j += 2) {
      const arc = (j - i) * step;
      const chord = Math.hypot(flat[i][0] - flat[j][0], flat[i][1] - flat[j][1]);
      if (chord < 120 || chord > 480 || chord > arc * 0.62) continue;
      pairs.push({ i, j, save: arc - chord * 1.15 });
    }
  }
  // A shortcut worth taking but not the race: about 300 m saved, before its ravine
  pairs.sort((a, b) => Math.abs(a.save - 300) - Math.abs(b.save - 300));
  const trailLine = (i: number, j: number): [number, number][] | null => {
    const a = flat[i];
    const b = flat[j];
    const chord = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const pull = chord * 0.3;
    const across = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const [ya, yb] = [yaws[i] + angleWrap(across - yaws[i]) / 2, yaws[j] + angleWrap(across - yaws[j]) / 2];
    const ta: [number, number] = [a[0] + Math.cos(ya) * pull, a[1] + Math.sin(ya) * pull];
    const tb: [number, number] = [b[0] - Math.cos(yb) * pull, b[1] - Math.sin(yb) * pull];
    const count = Math.ceil(chord / step) + 2;
    const line = Array.from({ length: count + 1 }, (_, k) => bezier(a, ta, tb, b, k / count));
    for (let k = 2; k < count - 1; k += 2) {
      const [x, z] = line[k];
      const middle = k > count * 0.25 && k < count * 0.75;
      const clear = distTo(x, z, (q) => (q > i - 12 && q < i + 12) || (q > j - 12 && q < j + 12));
      if (clear < (middle ? W / 2 + 24 : W / 2 + 3)) return null;
    }
    return line;
  };
  const cuts: { i: number; j: number; line: [number, number][] }[] = [];
  let tested = 0;
  for (const c of pairs) {
    if (cuts.length >= 2 || tested > 160) break;
    if (cuts.some((t) => !(c.j + 80 / step < t.i || c.i - 80 / step > t.j))) continue;
    tested++;
    const line = trailLine(c.i, c.j);
    if (line) cuts.push({ i: c.i, j: c.j, line });
  }
  return cuts;
}
// The land's features across a course (shared/logic "Skies and landforms": the world's `crossings`): a gorge on a stretch with no hairpin,
// a hill, and a river (or lava) whose line across the ground crosses the track, and any trail it meets, near square, where bridges carry the
// way over it. Each is kept clear of the start, the gates, the shortcuts' ends and their jumps, and the others. Returns the stretches of the
// lap they take, for the jumps and hazards to keep off.
function layCrossings(track: RaceTrack, kinds: CrossingKind[], r: ReturnType<typeof createRandom>, gateAt: number[], upTo?: number): [number, number][] {
  // (a road is laid only as far as its end)
  const { step } = track;
  const length = upTo ?? track.length;
  const flat = track.points;
  const n = flat.length;
  const taken: [number, number][] = [];
  const clear = (a: number, b: number) => a > 140 && b < length - 90 && !taken.some(([p, q]) => a < q + 60 && b > p - 60) && !track.trails.some((t) => a < t.to + 70 && b > t.from - 70) && !gateAt.some((g) => g > a - 30 && g < b + 30);
  track.features = [];
  track.rivers = [];
  track.bridges = [];
  for (const kind of kinds) {
    if (kind === "gorge" || kind === "hill") {
      const len = kind === "gorge" ? CROSSING.gorgeLen : CROSSING.hillRadius * 2;
      for (let tries = 0; tries < 40; tries++) {
        const at = 160 + r.next() * (length - 300);
        // (a gate inside a gorge or on a hill is no harm: only the start and the shortcuts are kept clear)
        const [a, b] = [at - len / 2 - 20, at + len / 2 + 20];
        if (a <= 140 || b >= length - 90 || taken.some(([p, q]) => a < q + 60 && b > p - 60) || track.trails.some((t) => a < t.to + 70 && b > t.from - 70)) continue;
        if (kind === "gorge" && !Array.from({ length: Math.ceil(len / step) }, (_, k) => Math.round(a / step + k) % n).every((i) => track.bends[i] < 1 / 45)) continue;
        const p = flat[Math.round(at / step) % n];
        track.features.push({ kind, at, len, depth: kind === "gorge" ? CROSSING.gorgeDepth : CROSSING.hillHeight, p: [p[0], 0, p[2]], ramp: CROSSING.gorgeRamp });
        taken.push([a, b]);
        break;
      }
      continue;
    }
    const reach = CROSSING.riverHalf + CROSSING.riverBank;
    for (let tries = 0; tries < 30; tries++) {
      const i0 = Math.round((160 + r.next() * (length - 300)) / step) % n;
      const dir = track.yaws[i0] + Math.PI / 2 + (r.next() - 0.5) * 0.6;
      const [dx, dz] = [Math.cos(dir), Math.sin(dir)];
      const [amp, k, ph] = [18 + r.next() * 24, 0.006 + r.next() * 0.006, r.next() * Math.PI * 2];
      // It winds, but passes through the track point it was laid from
      const off = (t: number) => amp * (Math.sin(t * k + ph) - Math.sin(ph));
      const line: [number, number][] = [];
      for (let t = -track.extent * 1.5; t <= track.extent * 1.5; t += 16) line.push([flat[i0][0] + dx * t - dz * off(t), flat[i0][2] + dz * t + dx * off(t)]);
      const dist = (x: number, z: number) => {
        let best = Infinity;
        for (let q = 1; q < line.length; q++) best = Math.min(best, segDistance(x, z, [line[q - 1][0], line[q - 1][1], line[q][0], line[q][1], 0]));
        return best;
      };
      // Where it crosses the main track: runs of track points in its channel, each short (near square) and clear
      const wet = flat.map((p) => dist(p[0], p[2]) < reach);
      const runs: [number, number][] = [];
      for (let q = 0; q < n; q++) {
        if (!wet[q] || wet[(q - 1 + n) % n]) continue;
        let e = q;
        while (wet[(e + 1) % n] && e - q < n) e++;
        runs.push([q, e]);
      }
      if (!runs.length || !runs.every(([a, b]) => (b - a + 1) * step < reach * 3.2 && clear(a * step - 20, b * step + 20))) continue;
      // Not across a shortcut's jump (its ramp and the ravine past it)
      if (track.trails.some((t) => dist(track.ramps[t.ramp].p[0], track.ramps[t.ramp].p[2]) < reach + 20 || dist(track.dips[t.dip].p[0], track.dips[t.dip].p[2]) < reach + 20)) continue;
      const xs = line.map((p) => p[0]);
      const zs = line.map((p) => p[1]);
      const lava = kind === "lava";
      track.rivers.push({ lava, line, half: CROSSING.riverHalf, bank: CROSSING.riverBank, drop: CROSSING.riverDrop, box: [Math.min(...xs) - reach, Math.min(...zs) - reach, Math.max(...xs) + reach, Math.max(...zs) + reach] });
      // The bridges: the course's own points over the channel and one either side (their heights are the land's, set after)
      for (const [a, b] of runs) {
        taken.push([a * step - 20, b * step + 20]);
        track.bridges.push({ points: Array.from({ length: b - a + 3 }, (_, q) => flat[(a - 1 + q + n) % n]), width: track.width, lava });
      }
      for (const t of track.trails) {
        const tw = t.points.map((p) => dist(p[0], p[2]) < reach);
        for (let q = 0; q < tw.length; q++) {
          if (!tw[q] || (q > 0 && tw[q - 1])) continue;
          let e = q;
          while (e + 1 < tw.length && tw[e + 1]) e++;
          track.bridges.push({ points: t.points.slice(Math.max(0, q - 1), Math.min(t.points.length, e + 2)), width: t.width, lava });
        }
      }
      break;
    }
  }
  return taken;
}

// The loop turned to start on its straightest stretch (40 m behind the line for the grid, 100 m ahead; a podrace's longer grid and its stands, 130 and 260)
function fromStart(points: [number, number][], step: number, grid: [number, number] = SPEEDER_COURSE.grid): [number, number][] {
  const n = points.length;
  const yaws = loopYaws(points);
  let start = 0;
  let straightest = Infinity;
  const back = Math.ceil(grid[0] / step);
  const ahead = Math.ceil(grid[1] / step);
  for (let i = 0; i < n; i++) {
    let turn = 0;
    for (let k = -back; k < ahead; k++) turn += Math.abs(angleWrap(yaws[(i + k + 1 + n) % n] - yaws[(i + k + n) % n]));
    if (turn < straightest) [straightest, start] = [turn, i];
  }
  return Array.from({ length: n }, (_, i) => points[(i + start) % n]);
}

// The course of a race: the loop, its shortcuts, gates, ramps, hazards, what lines it and the ground it runs over
// `solid`: what stands by the course is struck (trees, boulders, logs, barriers, crates). Roads and chases are laid solid; a race is not: its rivals
// were tuned without it (they steer round what is on the track, not round the trees beside it, and a solid wood wrecks one in five of them).
export function raceCourse(seed: number, scenery: RaceScenery, laps = RACE.laps, road?: RoadSpec, solid = !!road): RaceTrack {
  return layCourse(seed, scenery, laps, road, solid, SPEEDER_COURSE);
}
// A podrace's course (POD; "Pod racing" above): a loop of 10-12 km, 44 m wide, with no shortcuts, its canyon, tunnel, arches, spires and jump
// (`layPodSections`), the stands and hangars by its start, and what stands by it struck (solid)
export function podCourse(seed: number, scenery: RaceScenery, laps = POD.laps): RaceTrack {
  return layCourse(seed, scenery, laps, undefined, true, POD_COURSE);
}
function layCourse(seed: number, scenery: RaceScenery, laps: number, road: RoadSpec | undefined, solid: boolean, spec: CourseSpec): RaceTrack {
  const r = createRandom(seed * 7 + 3);
  const W = spec.width;
  const pod = !!spec.pod;
  // A loop that fits, with a shortcut if one of a few tries gives one (a podrace has none: the first loop that fits)
  let pick: { length: number; step: number; flat: [number, number][]; cuts: ReturnType<typeof shortcutsOf> } | null = null;
  for (let tries = 0; tries < 30 && !(pick && (pick.cuts.length || !spec.shortcuts)); tries++) {
    const loop = evenLoop(raceLoop(r, spec), spec.step);
    if (!loopFits(loop.points, loop.step, W, spec) && (pick || tries < 29)) continue;
    const flat = fromStart(loop.points, loop.step, spec.grid);
    const cuts = spec.shortcuts ? shortcutsOf(flat, loopYaws(flat), loop.step, W) : [];
    if (!pick || cuts.length > pick.cuts.length) pick = { length: loop.length, step: loop.step, flat, cuts };
  }
  const { flat, step } = pick!;
  // (on open water there are no trails to cut through, nor ravines and jumps)
  const cuts = scenery.sea ? [] : pick!.cuts;
  const loop = { length: pick!.length };
  const n = flat.length;
  const yaws = loopYaws(flat);
  const bends = yaws.map((_, i) => Math.abs(angleWrap(yaws[(i + 3) % n] - yaws[(i - 3 + n) % n])) / (6 * step));
  const hills = Array.from({ length: 6 }, () => r.next() * Math.PI * 2);
  const points: Vec3[] = flat.map(([x, z]) => [x, 0, z]);
  const right = (i: number): [number, number] => [-Math.sin(yaws[(i + n) % n]), Math.cos(yaws[(i + n) % n])];
  const pointAt = (i: number, lat = 0): [number, number] => {
    const [px, pz] = flat[((i % n) + n) % n];
    const [rx, rz] = right(i);
    return [px + rx * lat, pz + rz * lat];
  };
  const track: RaceTrack = {
    seed, laps, width: W, step, points, yaws, bends, length: loop.length, gates: [], ramps: [], dips: [], trails: [], props: [], hazards: [], marks: [], hills, ...(scenery.sea ? { sea: true } : {}),
    field: { x0: 0, z0: 0, cell: spec.cell, n: 0, d: new Float32Array(0) }, extent: 0, limit: 0, ...(pod ? { pod: true, ease: spec.ease } : {}),
  };
  // The shortcuts' trails, every few metres along, each with a ramp at its middle and a ravine past the
  // ramp's lip: jumped at speed, or dropped into and climbed out of
  for (const c of cuts) {
    const width = 9;
    const lens = [0];
    for (let k = 1; k < c.line.length; k++) lens.push(lens[k - 1] + Math.hypot(c.line[k][0] - c.line[k - 1][0], c.line[k][1] - c.line[k - 1][1]));
    const total = lens[lens.length - 1];
    const along = (s: number): [number, number, number] => {
      let k = 1;
      while (k < lens.length - 1 && lens[k] < s) k++;
      const w = (s - lens[k - 1]) / (lens[k] - lens[k - 1] || 1);
      const [a, b] = [c.line[k - 1], c.line[k]];
      return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, Math.atan2(b[1] - a[1], b[0] - a[0])];
    };
    const count = Math.max(2, Math.round(total / step));
    const pts: Vec3[] = Array.from({ length: count + 1 }, (_, k) => {
      const [x, z] = along((k * total) / count);
      return [x, 0, z];
    });
    const lip = total * 0.5;
    const [rx, rz, ryaw] = along(lip - 10);
    track.ramps.push({ p: [rx, 0, rz], yaw: ryaw, len: 24, wid: width + 3, h: 4.6 });
    const [dx, dz, dyaw] = along(lip + 20);
    track.dips.push({ p: [dx, 0, dz], yaw: dyaw, len: 34, wid: 34, depth: 8 });
    track.trails.push({ points: pts, width, from: c.i * step, to: c.j * step, ramp: track.ramps.length - 1, dip: track.dips.length - 1 });
  }
  const inTrail = (s: number, margin: number) => track.trails.some((t) => s > t.from - margin && s < t.to + margin);

  // The distance grid, now that the centre lines are known (each segment stamps the cells near it)
  const extent = Math.max(...flat.map(([x, z]) => Math.max(Math.abs(x), Math.abs(z)))) + (pod ? 340 : 170);
  const cell = spec.cell;
  const fn = Math.ceil((extent * 2) / cell) + 1;
  const field = new Float32Array(fn * fn).fill(999);
  track.field = { x0: -extent, z0: -extent, cell, n: fn, d: field };
  track.extent = extent;
  // The land: the biome's own, a third of its height at most (a hover race is not a mountain climb), with the rim eased down
  if (!scenery.sea) track.land = terrainFor({ seed: seed * 13 + 5, biome: scenery.biome ?? "temperate", size: extent * 2 + 440, n: 161, scale: 0.5, erosion: "light" });
  const index = trackIndexOf(track);
  const reach = spec.reach;
  // (with how far round the lap the nearest point of the main track is: its segments are the index's first, in order)
  const along = new Float32Array(fn * fn).fill(-1);
  track.field.s = along;
  index.seg.forEach((s, id) => {
    const [x0, x1] = [Math.max(0, Math.floor((Math.min(s[0], s[2]) - reach + extent) / cell)), Math.min(fn - 1, Math.ceil((Math.max(s[0], s[2]) + reach + extent) / cell))];
    const [z0, z1] = [Math.max(0, Math.floor((Math.min(s[1], s[3]) - reach + extent) / cell)), Math.min(fn - 1, Math.ceil((Math.max(s[1], s[3]) + reach + extent) / cell))];
    const [sx, sz] = [s[2] - s[0], s[3] - s[1]];
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const [px, pz] = [i * cell - extent, j * cell - extent];
      const d = segDistance(px, pz, s);
      if (d < field[j * fn + i]) {
        field[j * fn + i] = d;
        along[j * fn + i] = s[4] < 0 ? (id + within(((px - s[0]) * sx + (pz - s[1]) * sz) / (sx * sx + sz * sz || 1), 0, 1)) * step : -1;
      }
    }
  });

  // Gates: evenly round the lap, the first on the start line; one that would fall where a shortcut
  // leaves the track is moved 90 m past where it joins (time to settle onto the track), so that both ways
// pass every gate
  const G = spec.gates;
  const gateAt: number[] = [];
  for (let k = 0; k < G; k++) {
    let s = (k * loop.length) / G;
    const t = track.trails.find((tr) => s > tr.from - 20 && s < tr.to + 90);
    if (t) s = t.to + 90;
    if (gateAt.length && s - gateAt[gateAt.length - 1] < 70) continue;
    if (s > loop.length - 70) continue;
    gateAt.push(s);
  }
  // A road ends where its last gate stands (clear of a shortcut's ends), with the gates before it as they were
  let roadEnd = 0;
  if (road) {
    roadEnd = within(Math.round(loop.length * (road.share ?? 0.78)), 600, loop.length - 130);
    const cut = track.trails.find((t) => roadEnd > t.from - 40 && roadEnd < t.to + 90);
    if (cut) roadEnd = cut.from - 90 > 520 ? cut.from - 90 : Math.min(loop.length - 100, cut.to + 90);
    gateAt.splice(0, gateAt.length, ...gateAt.filter((s) => s < roadEnd - 90), roadEnd);
  }
  const atS = (s: number) => Math.round(s / step) % n;
  // (a podrace's gates are the lap's checkpoints, not openings to thread: passed anywhere within 40 m of the way's edges)
  track.gates = gateAt.map((s) => {
    const i = atS(s);
    return { p: points[i], yaw: yaws[i], half: W / 2 + (pod ? 40 : 0.8), s };
  });
  // The land's features across the course (and a podrace's sections), then the heights of the course over the ground they make (the gates' feet are the track's points)
  // (a podrace has its own canyon and jump, and no speeder's gorge or hill: at a pod's speed their crests throw the pods off the way)
  const crossings = layCrossings(track, (scenery.crossings ?? []).filter((k) => !pod || (k !== "gorge" && k !== "hill")), r, gateAt, road ? roadEnd : undefined);
  if (pod && !scenery.sea) track.sections = layPodSections(track, r, crossings);
  const crossed = (s: number, margin: number) => crossings.some(([a, b]) => s > a - margin && s < b + margin);
  for (const p of points) p[1] = groundAt(track, p[0], p[2], false);
  for (const t of track.trails) for (const p of t.points) p[1] = groundAt(track, p[0], p[2], false);
  const near = (s: number, list: number[], gap: number) => list.some((q) => Math.abs(q - s) < gap || Math.abs(q - s) > loop.length - gap);
  const used: number[] = [...gateAt];
  // Two ramps on the main track, on the straight, on one half of it (the other half drives by)
  const straight = (i: number, from: number, to: number) => {
    for (let k = from; k <= to; k++) if (bends[(i + k + n) % n] > 1 / 140) return false;
    return true;
  };
  const rampAt: number[] = [];
  for (let tries = 0; tries < (scenery.sea || pod ? 0 : 400) && rampAt.length < 2; tries++) {
    const s = 220 + r.next() * ((road ? roadEnd - 60 : loop.length) - 360);
    const i = atS(s);
    if (inTrail(s, 40) || near(s, used, 50) || near(s, rampAt, 300) || crossed(s, 60) || !straight(i, -Math.ceil(20 / step), Math.ceil(70 / step))) continue;
    const side = r.next() < 0.5 ? -1 : 1;
    const [x, z] = pointAt(i, (side * W) / 4);
    track.ramps.push({ p: [x, 0, z], yaw: yaws[i], len: 22, wid: 12, h: 4 });
    rampAt.push(s);
  }
  const reserved = [...used, ...rampAt, ...rampAt.map((s) => s + 30)];

  // Props: drawn from the library by key, struck by its shape at their scale
  const hitOf = (key: string, scale: number): PropHit | undefined => {
    const hit = scenery.hits[key];
    if (!hit) return undefined;
    return { ...hit, r: hit.r !== undefined ? hit.r * scale : undefined, box: hit.box ? [hit.box[0] * scale, hit.box[1] * scale] : undefined, h: hit.h * scale, base: (hit.base ?? 0) * scale, soft: hit.soft !== undefined ? hit.soft * scale : undefined, ...(hit.pair !== undefined ? { pair: hit.pair * scale } : {}) };
  };
  // A coarse grid of what is taken, so props keep apart
  const taken = new Set<number>();
  const free = (x: number, z: number, radius: number) => {
    const c = 3;
    for (let i = Math.floor((x - radius) / c); i <= Math.floor((x + radius) / c); i++) for (let j = Math.floor((z - radius) / c); j <= Math.floor((z + radius) / c); j++) if (taken.has(cellKey(i, j))) return false;
    return true;
  };
  const take = (x: number, z: number, radius: number) => {
    const c = 3;
    for (let i = Math.floor((x - radius) / c); i <= Math.floor((x + radius) / c); i++) for (let j = Math.floor((z - radius) / c); j <= Math.floor((z + radius) / c); j++) taken.add(cellKey(i, j));
  };
  const clearOfJumps = (x: number, z: number, margin: number) => track.ramps.every((ramp) => {
    const [dx, dz] = [x - ramp.p[0], z - ramp.p[2]];
    const u = dx * Math.cos(ramp.yaw) + dz * Math.sin(ramp.yaw);
    const v = -dx * Math.sin(ramp.yaw) + dz * Math.cos(ramp.yaw);
    return !(u > -ramp.len / 2 - margin && u < ramp.len / 2 + 60 && Math.abs(v) < ramp.wid / 2 + margin);
  });
  const put = (key: string, x: number, z: number, yaw: number, scale: number, o: { radius?: number; v?: number; force?: boolean } = {}) => {
    const radius = o.radius ?? 1.5;
    if (!o.force && !free(x, z, radius)) return false;
    take(x, z, radius);
    track.props.push({ id: track.props.length, key, p: [x, groundAt(track, x, z, false), z], yaw, scale, v: o.v ?? Math.floor(r.next() * 6), hit: hitOf(key, scale) });
    return true;
  };
  // The gates' posts (a podrace's checkpoint beacons stand at the way's edges)
  for (const g of track.gates) {
    const [rx, rz] = [-Math.sin(g.yaw), Math.cos(g.yaw)];
    const off = pod ? W / 2 + 3 : g.half + 0.5;
    for (const side of [-1, 1]) put("gate", g.p[0] + rx * side * off, g.p[2] + rz * side * off, g.yaw, 1, { radius: 1, force: true });
  }
  // Hazards and things on the track, kept apart, away from the start, the gates and the jumps
  const onTrackAt: number[] = [];
  const spot = (minGap: number, test: (i: number) => boolean = () => true) => {
    for (let tries = 0; tries < 200; tries++) {
      const s = 160 + r.next() * ((road ? roadEnd - 40 : loop.length) - 230);
      if (inTrail(s, 20) || near(s, reserved, 40) || near(s, onTrackAt, minGap) || crossed(s, 25) || !test(atS(s))) continue;
      onTrackAt.push(s);
      return atS(s);
    }
    return -1;
  };
  const mark = (at: number, lat: number, half: number, ref: { prop?: number; hazard?: number }) => track.marks.push({ at, lat, half, ...ref });
  // (a road has no mines or pylons: a public way, with oil, spilled cargo and its bends' barriers)
  for (let k = 0; k < (road || pod ? 0 : 3); k++) {
    const i = spot(70);
    if (i < 0) continue;
    const lat = (r.next() - 0.5) * 10;
    const [x, z] = pointAt(i, lat);
    track.hazards.push({ id: track.hazards.length, kind: "mine", p: [x, groundAt(track, x, z, false), z], r: HAZARD_STATS.mine.r, spent: false });
    mark(i, lat, HAZARD_STATS.mine.trigger, { hazard: track.hazards.length - 1 });
  }
  for (let k = 0; k < (pod ? 0 : 2); k++) {
    const i = spot(70, (q) => bends[q] > 1 / 90);
    if (i < 0) continue;
    const lat = (r.next() - 0.5) * 4;
    const [x, z] = pointAt(i, lat);
    track.hazards.push({ id: track.hazards.length, kind: "slick", p: [x, groundAt(track, x, z, false), z], r: HAZARD_STATS.slick.r, spent: false });
  }
  for (let k = 0; k < (pod ? 0 : road ? 2 : 3); k++) {
    const i = spot(70, (q) => bends[q] < 1 / 120);
    if (i < 0) continue;
    const lat = (r.next() < 0.5 ? -1 : 1) * (2.5 + r.next() * 3);
    const [x, z] = pointAt(i, lat);
    if (put("crate_stack", x, z, yaws[i] + (r.next() - 0.5) * 0.6, 1.6, { radius: 1, force: true })) mark(i, lat, 1.4, { prop: track.props.length - 1 });
  }
  // A slalom of pylons, five of them from side to side
  if (!road && !pod) {
    const i = spot(120, (q) => straight(q, 0, Math.ceil(64 / step)));
    if (i >= 0) {
      for (let k = 0; k < 5; k++) {
        const q = (i + Math.round((k * 14) / step)) % n;
        const lat = k % 2 ? 2.5 : -2.5;
        const [x, z] = pointAt(q, lat);
        put("pylon", x, z, yaws[q], 2, { radius: 0.6, force: true });
        mark(q, lat, 0.6, { prop: track.props.length - 1 });
      }
    }
  }
  // Barriers on the outside of the tight bends, and nowhere near where a trail leaves or joins (a podrace has none: it runs over open land)
  if (!pod) {
    const outside = (i: number) => (angleWrap(yaws[(i + 2) % n] - yaws[(i - 2 + n) % n]) > 0 ? -1 : 1);
    let run = 0;
    for (let i = 0; i < n; i++) {
      const s = i * step;
      if (bends[i] < 1 / 70 || track.trails.some((t) => Math.abs(s - t.from) < 45 || Math.abs(s - t.to) < 45) || near(s, gateAt, 8)) {
        run = 0;
        continue;
      }
      run += step * (1 + (W / 2 + 3) * bends[i]);
      if (run < 3.6) continue;
      run = 0;
      const [x, z] = pointAt(i, outside(i) * (W / 2 + 3));
      put(scenery.sea ? "buoy" : "barrier", x, z, yaws[i], scenery.sea ? 1.6 : 1.8, { radius: 0.6, force: true });
    }
  }
  // The bridges' rails, on the deck along both edges
  for (const b of track.bridges ?? []) {
    for (let k = 1; k < b.points.length - 1; k++) {
      const [p, q] = [b.points[k - 1], b.points[k + 1]];
      const yaw = Math.atan2(q[2] - p[2], q[0] - p[0]);
      for (const side of [-1, 1]) {
        const off = side * (b.width / 2 + CROSSING.rail);
        put("barrier", b.points[k][0] - Math.sin(yaw) * off, b.points[k][2] + Math.cos(yaw) * off, yaw, 1.8, { radius: 0.6, force: true });
      }
    }
  }
  // A podrace's arena by its start: long stands either side of the straight packed with the crowd, the pit hangars behind them, the start
  // gantry over the line, banners and lamps along the way; then its arches (natural spans of rock over the way, in the canyon and out on the
  // flats), the field of rock spires standing on the way (each marked for the rivals to steer round), and hoodoos and boulders off it
  if (pod) {
    const sections = track.sections ?? {};
    const inside = (s: number, span: [number, number] | undefined, margin: number) => !!span && s > span[0] - margin && s < span[1] + margin;
    for (let s = -110; s <= 230; s += 42) {
      const i = atS((s + loop.length) % loop.length);
      for (const side of [-1, 1]) {
        const [x, z] = pointAt(i, side * (W / 2 + 22));
        put("pod_stand", x, z, yaws[i] + (side > 0 ? Math.PI : 0), 1, { radius: 9, force: true, v: Math.abs(Math.round(s / 42)) % 4 });
        if (Math.abs(s - 60) < 130 && Math.round(s / 42) % 2 === 0) {
          const [hx, hz] = pointAt(i, side * (W / 2 + 60));
          put("pod_hangar", hx, hz, yaws[i] + (side > 0 ? Math.PI : 0), 1, { radius: 14, force: true });
        }
      }
    }
    put("start_arch", flat[0][0], flat[0][1], yaws[0] + Math.PI / 2, 1, { radius: 4, force: true });
    for (let s = -140; s <= 280; s += 28) {
      const i = atS((s + loop.length) % loop.length);
      for (const side of [-1, 1]) {
        const [x, z] = pointAt(i, side * (W / 2 + 5));
        put(Math.round(s / 28) % 2 ? "banner" : "lamp", x, z, yaws[i], 3, { radius: 1 });
      }
    }
    const archAt: number[] = [];
    const arch = (s: number) => {
      if (near(s, archAt, 170) || near(s, gateAt, 30) || inside(s, sections.tunnel, 80) || inside(s, sections.jump, 60) || inside(s, sections.spires, 40) || crossed(s, 60) || s < 500 || s > loop.length - 300) return;
      const i = atS(s);
      const scale = 0.95 + r.next() * 0.2;
      put("rock_arch", points[i][0], points[i][2], yaws[i] + Math.PI / 2, scale, { radius: 6, force: true, v: archAt.length });
      archAt.push(s);
    };
    if (sections.canyon) for (let k = 0; k < 8 && archAt.length < 3; k++) arch(sections.canyon[0] + 200 + r.next() * (sections.canyon[1] - sections.canyon[0] - 400));
    for (let k = 0; k < 40 && archAt.length < 6; k++) arch(500 + r.next() * (loop.length - 800));
    // (spires on alternate sides 100-130 m apart, 10-14 m off the middle, the middle line open past them; the last stands in the middle, passed
    // either side)
    if (sections.spires) {
      let s = sections.spires[0] + 30;
      const side = r.next() < 0.5 ? -1 : 1;
      for (let k = 0; k < 6 && s < sections.spires[1] - 20; k++, s += 100 + r.next() * 30) {
        const i = atS(s);
        const lat = k === 5 ? (r.next() - 0.5) * 2 : (k % 2 ? side : -side) * (10 + r.next() * 4);
        const [x, z] = pointAt(i, lat);
        const scale = 0.75 + r.next() * 0.45;
        if (put("rock_pillar", x, z, r.next() * 6, scale, { radius: 6, force: true })) mark(i, lat, (scenery.hits.rock_pillar?.r ?? 3.6) * scale, { prop: track.props.length - 1 });
      }
    }
  }
  // By the start: grandstands on the outside of the straight, banners and lamps along it, and on the
  // inside a formal garden of hedges, clipped trees, statues and a fountain
  if (!road && !pod) {
    const [sx, sz] = flat[0];
    const outward = Math.sign(-Math.sin(yaws[0]) * sx + Math.cos(yaws[0]) * sz) || 1;
    for (const s of [-24, 24]) {
      const i = atS((s + loop.length) % loop.length);
      const [x, z] = pointAt(i, outward * (W / 2 + 13));
      put("grandstand", x, z, yaws[i] + (outward > 0 ? Math.PI : 0), 2.2, { radius: 8, force: true });
    }
    for (let s = -36; s <= 90; s += 15) {
      const i = atS((s + loop.length) % loop.length);
      for (const side of [-1, 1]) {
        const [x, z] = pointAt(i, side * (W / 2 + 3.2));
        put(side === outward ? "banner" : "lamp", x, z, yaws[i], side === outward ? 2.2 : 2.4, { radius: 0.8 });
      }
    }
    for (let s = -40; s <= 100; s += 3.6) {
      const i = atS((s + loop.length) % loop.length);
      const [x, z] = pointAt(i, -outward * (W / 2 + 7));
      if (Math.round(s / 3.6) % 7 === 3) put("topiary", x, z, 0, 2.2, { radius: 1, v: 1 });
      else put("hedge", x, z, yaws[i], 2, { radius: 1 });
    }
    for (const [s, lat, key, scale] of [[30, 24, "fountain", 3], [-10, 18, "statue", 2.4], [70, 18, "statue", 2.4], [10, 30, "column", 2.4], [50, 30, "column", 2.4]] as [number, number, string, number][]) {
      const i = atS((s + loop.length) % loop.length);
      const [x, z] = pointAt(i, -outward * (W / 2 + lat));
      put(key, x, z, yaws[i], scale, { radius: key === "fountain" ? 5 : 1.5 });
    }
  }
  // A road: lamps and a banner at its two ends, and the roadblock if it has one: crates across the way (a speeder going fast
  // enough breaks through them), barriers to the sides, and the guards' tent and lamps by it
  if (road) {
    for (const s of [0, roadEnd]) {
      for (let d = -36; d <= 36; d += 18) {
        const i = atS((s + d + loop.length) % loop.length);
        for (const side of [-1, 1]) {
          const [x, z] = pointAt(i, side * (W / 2 + 3.2));
          put(scenery.sea ? "buoy" : d === 0 ? "banner" : "lamp", x, z, yaws[i], scenery.sea ? 2.2 : d === 0 ? 2.2 : 2.4, { radius: 0.8 });
        }
      }
    }
    if (road.block) {
      let at = roadEnd - 200;
      for (let d = 180; d <= 460; d += 10) {
        const s = roadEnd - d;
        const i = atS(s);
        const [x, , z] = points[i];
        if (s < 200 || inTrail(s, 40) || crossed(s, 70) || near(s, reserved, 50) || near(s, onTrackAt, 40) || !straight(i, -Math.ceil(30 / step), Math.ceil(30 / step)) || track.ramps.some((ramp) => Math.hypot(ramp.p[0] - x, ramp.p[2] - z) < 70)) continue;
        at = s;
        break;
      }
      const i = atS(at);
      const props: number[] = [];
      for (let lat = -(W / 2 - 1); lat <= W / 2 - 0.9; lat += 2) {
        const [x, z] = pointAt(i, lat);
        if (put("crate_stack", x, z, yaws[i] + (r.next() - 0.5) * 0.3, 1.9, { radius: 0.9, force: true })) props.push(track.props.length - 1);
      }
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const [x, z] = pointAt(i, side * (W / 2 + 1.8 + k * 3.6));
          put("barrier", x, z, yaws[i] + Math.PI / 2, 1.8, { radius: 0.9, force: true });
        }
        const [tx, tz] = pointAt(atS(at - 14), side * (W / 2 + 10));
        put("base_tent", tx, tz, yaws[i] + (side > 0 ? Math.PI : 0), 2, { radius: 3, force: true });
        const [lx, lz] = pointAt(i, side * (W / 2 + 0.8));
        put("lamp", lx, lz, yaws[i], 2.4, { radius: 0.5, force: true });
      }
      // The guards: two stand by the speeders kept on either side before the barrier, two beyond it at the road's edges
      const guards: RoadBlockSite["guards"] = [];
      const rigs: RoadBlockSite["rigs"] = [];
      for (const side of [-1, 1]) {
        const [rx, rz] = pointAt(atS(at - 8), side * (W / 2 + 4.2));
        rigs.push({ x: rx, z: rz, yaw: yaws[atS(at - 8)] });
        const [ax, az] = pointAt(atS(at - 8), side * (W / 2 + 2.4));
        guards.push({ x: ax, z: az, yaw: yaws[atS(at - 8)] + (side > 0 ? -1 : 1) * 1.2 });
      }
      for (const side of [-1, 1]) {
        const [gx, gz] = pointAt(atS(at + 5), side * (W / 2 + 2.6));
        guards.push({ x: gx, z: gz, yaw: yaws[atS(at + 5)] + (side > 0 ? -1 : 1) * 1.5 });
      }
      track.road = { finish: roadEnd, block: { at, props, guards, rigs, chase: ((Math.imul(track.seed | 0, 2654435761) >>> 0) % 100) < 55 } };
    } else track.road = { finish: roadEnd };
  }
  // Trees, boulders and shrubs: woods where a slow pattern says so, scattered elsewhere, kept off the
  // running surface and the jumps' landings; trails are lined close, so that a shortcut is a narrow way
  const woods = (x: number, z: number) => Math.sin(x * 0.013 + hills[2]) * Math.sin(z * 0.011 + hills[3]) + 0.5 * Math.sin((x + z) * 0.021 + hills[4]);
  const scatter = (keys: string[], count: number, from: number, to: number, scaleFrom: number, scaleTo: number, spacing: number, wooded: boolean) => {
    if (!keys.length) return;
    let placed = 0;
    for (let tries = 0; tries < count * 12 && placed < count; tries++) {
      const x = (r.next() * 2 - 1) * (extent - 40);
      const z = (r.next() * 2 - 1) * (extent - 40);
      const d = fieldAt(track, x, z);
      if (d < from || d > to) continue;
      const exact = nearCentre(track, x, z);
      if (exact.d < from - 0.5) continue;
      if (riverAt(track, x, z)) continue;
      if (wooded && woods(x, z) < 0.15 && r.next() < 0.75) continue;
      if (!clearOfJumps(x, z, 4)) continue;
      if (put(r.pick(keys), x, z, r.next() * Math.PI * 2, scaleFrom + r.next() * (scaleTo - scaleFrom), { radius: spacing })) placed++;
    }
  };
  for (const t of track.trails) {
    const dip = track.dips[t.dip];
    for (let k = 2; k < t.points.length - 2; k += 2) {
      const [x, , z] = t.points[k];
      const [a, b] = [t.points[k - 1], t.points[k + 1]];
      const yaw = Math.atan2(b[2] - a[2], b[0] - a[0]);
      if (Math.hypot(x - dip.p[0], z - dip.p[2]) < dip.len) continue;
      for (const side of [-1, 1]) {
        if (r.next() < 0.35) continue;
        const off = t.width / 2 + 1.8 + r.next() * 3;
        const [px, pz] = [x - Math.sin(yaw) * side * off, z + Math.cos(yaw) * side * off];
        if (nearCentre(track, px, pz).d < t.width / 2 + 1.2 || riverAt(track, px, pz)) continue;
        const tree = r.next() < 0.45;
        put(r.pick(tree ? scenery.trees : scenery.boulders.length ? scenery.boulders : scenery.trees), px, pz, r.next() * 6, tree ? 2.6 + r.next() * 0.8 : 1.4 + r.next() * 0.8, { radius: 1.6 });
      }
    }
  }
  // (a podrace's open land: few trees, boulders at its scale well off the way, hoodoos standing further out)
  if (pod) {
    scatter(scenery.trees, 50, W / 2 + 14, W / 2 + 200, 2.8, 4, 6, false);
    scatter(scenery.boulders, 220, W / 2 + 12, W / 2 + 210, 3, 7, 7, false);
    scatter(["rock_pillar"], 36, W / 2 + 34, W / 2 + 260, 0.6, 1.3, 14, false);
    scatter(scenery.shrubs, 120, W / 2 + 6, W / 2 + 150, 2.6, 3.6, 3, false);
  } else scatter(scenery.trees, 320, W / 2 + 6, W / 2 + 170, 2.6, 3.8, 3.5, true);
  // (over the sea, buoys along both edges of the way, every 32 metres, and the rocks are islets and stacks standing out of the water)
  if (scenery.sea) {
    for (let s = 40; s < (road ? roadEnd : loop.length) - 20; s += 32) {
      const i = atS(s);
      if (inTrail(s, 10) || near(s, gateAt, 12)) continue;
      for (const side of [-1, 1]) {
        const [x, z] = pointAt(i, side * (W / 2 + 1.6));
        put("buoy", x, z, yaws[i], 1.6, { radius: 0.8 });
      }
    }
  }
  if (!pod) {
    scatter(scenery.boulders, scenery.sea ? 70 : 110, W / 2 + (scenery.sea ? 9 : 3.5), W / 2 + 130, scenery.sea ? 2.5 : 1.4, scenery.sea ? 6.5 : 2.8, scenery.sea ? 6 : 2.5, false);
    scatter(scenery.shrubs, 240, W / 2 + 2.5, W / 2 + 110, 1.8, 2.8, 1.8, false);
  }
  // The land's Megascans pieces, struck as they stand (2026-11-11, the user: "add collision hitboxes to assets in the speeder minigames"): the rocks, the dead trees and the palms
  // the pack stands beside the course (`raceEcology`, which the 3D scene draws from the same props), kept off the jumps' landings and apart from what stands there already
  if (track.land && !scenery.sea) {
    for (const s of raceEcology(track)) {
      const hit = ECO_HIT[s.kind];
      if (!hit || s.tier === "cover") continue;
      const size = s.scale * PACK_SCALE;
      const radius = hit.r * size;
      if (!free(s.x, s.z, radius) || !clearOfJumps(s.x, s.z, 4)) continue;
      take(s.x, s.z, radius);
      track.props.push({ id: track.props.length, key: `mega:${s.kind}:${"ABC"[s.variant]}`, p: [s.x, groundAt(track, s.x, s.z, false), s.z], yaw: s.yaw, scale: s.scale, v: s.variant, hit: { r: radius, h: hit.h * size, ...(hit.soft ? { soft: hit.soft * size } : {}) } });
    }
  }
  // Rivals' marks for the hazards and props on the track were set above; the time allowed is generous
  track.limit = pod ? Math.ceil((laps * loop.length) / (POD.drive * 0.45)) + 90 : Math.ceil(((road ? roadEnd : laps * loop.length)) / 22) + 60 + (road?.block ? 60 : 0);
  // (the index of what stands by the course is first made before its props are placed, and so holds none: made again, with them, the next time it is
  // asked for, if they are to be struck)
  if (solid) INDEXES.delete(track);
  return track;
}

// ---- The racers

// `boost` is held on the Boost button; `throttle` -1 brakes and backs up, otherwise the speeder drives;
// `auto` hands the party's speeder to the rivals' driving (a test hook: localStorage sw5e.autopilot)
// `fire`: in a chase, the party's blaster (see "On the road")
// `aim`: the party at the gun while a crewmate drives (`auto`): where the blaster points, radians off the speeder's nose
// (`aim`: the gun turned this far off the nose, radians to the right; `pitch`: raised this far, for a gun that aims at the sky: the convoy's)
// (a podracer's: `repair` puts out a burning engine; `power` the share of thrust the levers give, 0 to 1, where they are worked one to each engine)
export interface RaceInput extends FlightInput { boost?: boolean; auto?: boolean; fire?: boolean; aim?: number; pitch?: number; repair?: boolean; power?: number; riders?: { id: string; aim: number; fire: boolean }[] }
export interface Racer {
  id: number; name: string; party: boolean; model: string; kind: SpeederKind; pace: number; daring: number;
  // The middle of its box at hover height, heading, nose pitch, forward speed
  craft: Craft;
  v: Vec3; spin: number; bank: number;
  boost: number; boosting: boolean; rest: number; air: boolean; rough: boolean;
  // On a shortcut's trail now (whoever steers: the party's own driving sets no `trail`)
  onTrail: boolean;
  // Gates passed, in order over all laps (the start line first), and how far it is to the next
  gates: number; toGate: number;
  hull: number; hullMax: number; finish: number | null; wrecked: boolean;
  // A rival's line: metres right of the centre, the track point and trail point it is at, the trail it is on (-1 none)
  lane: number; home: number; at: number; tat: number; trail: number;
  stuck: number; off: number; backing: number; ghost: number;
  // In a chase: one of the riders after the party, and the seconds to its next shot (the party's own too)
  hostile?: boolean; reload?: number;
  // A speeder kept at a roadside, its rider not yet on it (a roadblock's): it does not move, and nothing strikes it
  idle?: boolean;
  // How long it has been over lava since the hull last burned
  burn?: number;
  // A vehicle of a convoy (the party's craft in it too), and one of its haulers (`convoyStart`)
  convoy?: boolean; cargo?: boolean;
  // Where its gun points (off the nose, radians to the right; raised), for its turret and gunner to be drawn turned to it
  gun?: { yaw: number; pitch: number };
  // A podracer (POD): its make; each engine's heat (1: it catches fire) and whether it burns (the left first), each engine's share of thrust
  // in the last tick (for its flame and its sound), the seconds of a repair left, how long it has burned, and the seconds since the hull last
  // burned; a pod pilot's ways (POD_PILOTS): how hot they let the engines run, how keen they are to ram
  make?: PodMake; heat?: [number, number]; fire?: [boolean, boolean]; thrust?: [number, number]; fixing?: number; alight?: number; scorch?: number; margin?: number; aggro?: number;
  // (a pod whose cable snapped: its engines tore away from the cockpit)
  snapped?: boolean;
  // A podrace in co-op (2026-11-27): the pod a member of the party's co-op game drives (their member id), steered by what their page sends
  pilot?: string;
}
// (`shot`: a blaster bolt from `p` to `to`; `power` 1 when it hit)
// (`side`: whose shot it was in a convoy, the convoy's or the raiders')
// (`fire`: a pod's engine catches fire, `power` 0 the left, 1 the right; `fixed`: its pilot puts it out)
export interface RaceEvent { kind: "hit" | "smash" | "mine" | "land" | "tow" | "gate" | "wreck" | "finish" | "shot" | "stop" | "fire" | "fixed"; p: Vec3; by: number; power: number; to?: Vec3; side?: "us" | "them" }
// `events` and `said` are what happened in the last step (for sparks and the HUD's messages); `first` is the winner's time
// `chase`: a race that is a chase on the road (who is after the party, and the state of the chase's own dice)
// `block`: a road's roadblock, `ahead`, the party `stopped` at it, `open` (waved through, its crates gone), `run` (the party chose to ram it) or
// `ran` (gone past it); `mate`: a crewmate who drives, or fires from the gun when the party drives (their pace at the wheel), `mateReload` their gun's
export interface Race { t: number; limit: number; laps: number; gateCount: number; racers: Racer[]; hazards: Hazard[]; broken: number[]; over: boolean; log: string[]; events: RaceEvent[]; said: string[]; first: number | null; chase?: { who: string; seed: number }; block?: { state: "ahead" | "stopped" | "open" | "run" | "ran"; who?: string; mounted?: boolean }; mate?: { name: string; pace: number }; mateReload?: number;
  // The reload of each friend's own weapon who rides along (co-op: RaceInput.riders, their aim off the nose)
  riderReload?: Record<string, number>;
  // The roadblock's guards' guns (seconds to the next shot of each; `gone`: it has gone to its speeder)
  guards?: { reload: number; gone: boolean }[];
  // A convoy's air: the ships over it (`convoyStart`)
  convoy?: ConvoyAir }
const RIVALS = [["Rhys", 0.95, 0.5], ["Tavi", 0.97, 0.8], ["the Hutt's runner", 0.92, 0.3], ["Kessa", 0.99, 0.9], ["Doro", 0.93, 0.4], ["Vex", 0.98, 0.7], ["Brann", 0.94, 0.6]] as const;

export const raceLap = (race: Race, racer: Racer) => Math.min(race.laps, Math.max(1, Math.floor((racer.gates - 1) / race.gateCount) + 1));
export const raceNextGate = (race: Race, racer: Racer) => racer.gates % race.gateCount;
// How far along a road a racer is, in metres (negative on the grid behind the start line)
export const roadAt = (track: RaceTrack, rc: Racer) => {
  const s = rc.at * track.step;
  return s > track.length - 80 ? s - track.length : s;
};

// The grid: two abreast, rows back from the start line, all facing along the track; the party in the second row
export function raceStart(track: RaceTrack, seed: number, model: string, rivalModels: string[]): Race {
  const r = createRandom(seed + 5);
  const field = r.shuffle(RIVALS);
  const count = 1 + rivalModels.length;
  const order = [1, 2, 0, 3, 4, 5, 6, 7].filter((k) => k < count);
  const n = track.points.length;
  const racers: Racer[] = order.map((who, slot) => {
    const row = Math.floor(slot / 2);
    const lat = slot % 2 === 0 ? -3.4 : 3.4;
    const at = (n - Math.round((7 + row * 9) / track.step)) % n;
    const yaw = track.yaws[at];
    const [px, pz] = [track.points[at][0] - Math.sin(yaw) * lat, track.points[at][2] + Math.cos(yaw) * lat];
    const party = who === 0;
    const rival = party ? null : field[(who - 1) % field.length];
    const m = party ? model : rivalModels[who - 1];
    const kind = speederKind(m);
    const hull = SPEEDER_BODY[kind].hull;
    return {
      id: who, name: rival ? rival[0] : "You", party, model: m, kind, pace: rival ? rival[1] : 1, daring: rival ? rival[2] : 0.6,
      craft: { p: [px, groundAt(track, px, pz) + RACE.hover, pz], yaw, pitch: 0, speed: 0 }, v: [0, 0, 0], spin: 0, bank: 0,
      boost: 1, boosting: false, rest: 0, air: false, rough: false, onTrail: false, gates: 0, toGate: 0, hull, hullMax: hull, finish: null, wrecked: false,
      lane: lat, home: within(lat + (r.next() - 0.5) * 3, -4, 4), at, tat: 0, trail: -1, stuck: 0, off: 0, backing: 0, ghost: 0,
    };
  });
  racers.sort((a, b) => a.id - b.id);
  // (beasts take the longer for being the slower)
  const beasts = speederKind(model) === "beast";
  const limit = track.limit * (beasts ? 2 : 1);
  return { t: 0, limit, laps: track.laps, gateCount: track.gates.length, racers, hazards: (beasts ? [] : track.hazards).map((h) => ({ ...h, p: [...h.p] as Vec3 })), broken: [], over: false, log: [], events: [], said: [], first: null };
}
// A podrace's grid (house rule): the party's pod of `make` and the pilots of POD_PILOTS (`rivals` of them), two abreast 20 m apart in rows
// 26 m back from the line; where the party starts is drawn by the seed (from the second row to the fourth). Each pod's hull is its make's.
// (`podField`: who races against the party on a seed's day, for the bookmaker's board before the start)
export function podField(seed: number, rivals = POD_PILOTS.length): typeof POD_PILOTS {
  return createRandom(seed + 11).shuffle([...POD_PILOTS]).slice(0, Math.max(1, Math.min(POD_PILOTS.length, rivals)));
}
// (`crew`: the co-op members racing with the party, each in a pod of their own make; they take the grid's places after the party's, and as many
// pilots of the field stand down, so that eight pods race)
export function podStart(track: RaceTrack, seed: number, make: PodMake, rivals = POD_PILOTS.length, crew: { id: string; name: string; make: PodMake }[] = []): Race {
  const r = createRandom(seed + 12);
  const field = podField(seed, Math.max(1, rivals - crew.length));
  const count = field.length + 1 + crew.length;
  const mine = Math.min(count - 1, 2 + Math.floor(r.next() * Math.min(5, Math.max(1, count - 2))));
  const n = track.points.length;
  // (the crew's places: the slots after the party's, round the grid)
  const crewSlot = (slot: number) => crew.findIndex((_, c) => (mine + 1 + c) % count === slot);
  const racers: Racer[] = Array.from({ length: count }, (_, slot) => {
    const party = slot === mine;
    const c = crewSlot(slot);
    const mate = c >= 0 ? crew[c] : null;
    const k = Array.from({ length: slot }, (_, q) => q).filter((q) => q !== mine && crewSlot(q) < 0).length;
    const who = party || mate ? null : field[k];
    const row = Math.floor(slot / 2);
    const lat = slot % 2 === 0 ? -10 : 10;
    const at = (n - Math.round((16 + row * 26) / track.step)) % n;
    const yaw = track.yaws[at];
    const [px, pz] = [track.points[at][0] - Math.sin(yaw) * lat, track.points[at][2] + Math.cos(yaw) * lat];
    const m: PodMake = who ? who.make : mate ? mate.make : make;
    const hull = POD_MAKES[m].hull;
    return {
      id: party ? 0 : mate ? 100 + c : k + 1, name: who ? who.name : mate ? mate.name : "You", party, ...(mate ? { pilot: mate.id } : {}), model: podModel(m), kind: "pod", make: m, pace: who ? who.pace : 1, daring: who ? who.daring : 0.6,
      craft: { p: [px, groundAt(track, px, pz) + POD.hover, pz], yaw, pitch: 0, speed: 0 }, v: [0, 0, 0], spin: 0, bank: 0,
      boost: 1, boosting: false, rest: 0, air: false, rough: false, onTrail: false, gates: 0, toGate: 0, hull, hullMax: hull, finish: null, wrecked: false,
      lane: lat, home: within(lat + (r.next() - 0.5) * 8, -14, 14), at, tat: 0, trail: -1, stuck: 0, off: 0, backing: 0, ghost: 0,
      heat: [0.15, 0.15], fire: [false, false], thrust: [0, 0], fixing: 0, alight: 0, scorch: 0, margin: who ? who.margin : 0.9, aggro: who ? who.aggro : 0,
    };
  });
  racers.sort((a, b) => a.id - b.id);
  return { t: 0, limit: track.limit, laps: track.laps, gateCount: track.gates.length, racers, hazards: [], broken: [], over: false, log: [], events: [], said: [], first: null };
}

// The nearest point of a line to a position, looked for a few points either side of where it was
function nearestPoint(points: Vec3[], x: number, z: number, from: number, span: number, closed: boolean): number {
  let best = from;
  let bestD = Infinity;
  for (let k = -span; k <= span; k++) {
    let i = from + k;
    if (closed) i = ((i % points.length) + points.length) % points.length;
    else if (i < 0 || i >= points.length) continue;
    const d = (points[i][0] - x) ** 2 + (points[i][2] - z) ** 2;
    if (d < bestD) [bestD, best] = [d, i];
  }
  return best;
}

// A rival's driving: along its lane of the track (or down a shortcut it chose to take), off the throttle
// for a bend it would run wide in, boost on the straights, round what is on the track ahead of it
// (hazards, crates, pylons, slower racers), and backing out when it is stuck
function rivalInput(rc: Racer, track: RaceTrack, race: Race, h: number): RaceInput {
  const n = track.points.length;
  const [x, , z] = rc.craft.p;
  const u = rc.craft.speed;
  if (rc.backing > 0) {
    rc.backing -= h;
    return { steer: { x: rc.lane > 0 ? 1 : -1, y: 0 }, throttle: -1 };
  }
  if (rc.stuck > 1.2) rc.backing = 1;
  const look = 10 + Math.abs(u) * 0.55;
  const lap = raceLap(race, rc);
  let tx: number;
  let tz: number;
  let input: RaceInput = { steer: { x: 0, y: 0 }, throttle: 0 };
  if (rc.trail < 0 && rc.finish === null) {
    track.trails.forEach((t, k) => {
      const ahead = (Math.round(t.from / track.step) - rc.at + n) % n;
      if (ahead > 2 && ahead < 10 && ((rc.id * 31 + k * 17 + lap * 7) % 10) / 10 < rc.daring) {
        rc.trail = k;
        rc.tat = 0;
      }
    });
  }
  if (rc.trail >= 0) {
    const t = track.trails[rc.trail];
    rc.tat = nearestPoint(t.points, x, z, rc.tat, 6, false);
    if (rc.tat >= t.points.length - 3) {
      rc.trail = -1;
      rc.at = Math.round(t.to / track.step) % n;
    }
  }
  if (rc.trail >= 0) {
    const t = track.trails[rc.trail];
    const ti = Math.min(t.points.length - 1, rc.tat + Math.round(look / track.step));
    [tx, , tz] = t.points[ti];
    // Fast at the jump, to clear the ravine
    const ramp = track.ramps[t.ramp];
    const toRamp = Math.hypot(ramp.p[0] - x, ramp.p[2] - z);
    input = { ...input, boost: toRamp < 90 && rc.boost > 0.05 };
  } else {
    // What is on the track ahead, and where to go round it
    let goal = rc.home + 1.5 * Math.sin(race.t * 0.13 + rc.id * 2);
    const body = SPEEDER_BODY[rc.kind];
    const things: { k: number; lat: number; half: number }[] = [];
    for (const m of track.marks) {
      const k = (m.at - rc.at + n) % n;
      if (k < 1 || k > 12) continue;
      if (m.prop !== undefined && race.broken.includes(m.prop)) continue;
      if (m.hazard !== undefined && (race.hazards[m.hazard]?.spent ?? true)) continue;
      things.push({ k, lat: m.lat, half: m.half });
    }
    for (const o of race.racers) {
      if (o === rc || o.ghost > 0 || o.finish !== null) continue;
      const k = (o.at - rc.at + n) % n;
      if (k < 1 || k > 8 || (o.craft.speed > u - 3 && !o.wrecked)) continue;
      const yaw = track.yaws[o.at];
      const lat = -(o.craft.p[0] - track.points[o.at][0]) * Math.sin(yaw) + (o.craft.p[2] - track.points[o.at][2]) * Math.cos(yaw);
      things.push({ k, lat, half: SPEEDER_BODY[o.kind].half[1] });
    }
    things.sort((a, b) => a.k - b.k);
    for (const th of things) {
      const room = th.half + body.half[1] + 1.2;
      if (Math.abs(th.lat - goal) >= room) continue;
      const left = th.lat - room - 0.6;
      const right = th.lat + room + 0.6;
      const edge = track.width / 2 - body.half[1] - 0.8;
      goal = right > edge ? left : left < -edge ? right : Math.abs(left - rc.lane) < Math.abs(right - rc.lane) ? left : right;
      break;
    }
    // Lined up on the next gate's opening when it is near
    const gate = track.gates[raceNextGate(race, rc)];
    const toGate = (Math.round(gate.s / track.step) - rc.at + n) % n;
    if (toGate * track.step < 70) goal = within(goal, -gate.half + 3, gate.half - 3);
    rc.lane += within(goal - rc.lane, -5 * h, 5 * h);
    const ti = (rc.at + Math.round(look / track.step)) % n;
    const yaw = track.yaws[ti];
    tx = track.points[ti][0] - Math.sin(yaw) * rc.lane;
    tz = track.points[ti][2] + Math.cos(yaw) * rc.lane;
    // The bends ahead: brake for one it could not take at this speed in the distance it has
    let brake = false;
    let open = true;
    for (let k = 1; k <= Math.ceil(110 / track.step); k++) {
      const bend = track.bends[(rc.at + k) % n];
      if (bend > 1 / 120) open = false;
      const fast = Math.sqrt(24 / Math.max(bend, 1e-4)) * (0.94 + 0.06 * rc.pace);
      if (u > fast && (u * u - fast * fast) / (2 * RACE.brake * 0.8) > k * track.step - 4) brake = true;
    }
    input = { ...input, throttle: brake ? -1 : 0, boost: !brake && open && rc.boost > 0.3 + (1 - rc.pace) * 4 };
  }
  const diff = angleWrap(Math.atan2(tz - z, tx - x) - rc.craft.yaw);
  if (Math.abs(diff) > 1 && u > 15) input.throttle = -1;
  // Steering counters its own spin so that it does not swing
  input.steer = { x: within(diff * 2.4 - rc.spin * 0.25, -1, 1), y: 0 };
  return input;
}

// A pod pilot's driving (house rules, "Pod racing"): its lane of the way, round the spires and slower pods ahead (looking further the faster
// it goes), toward whoever is alongside if it likes to ram, off the throttle for a bend it would run wide in, boost on the straights while its
// engines are cooler than it lets them run (a reckless pilot's run past their limit and catch fire), and a fire put out after a moment's
// struggle (sooner the steadier the pilot)
function podRivalInput(rc: Racer, track: RaceTrack, race: Race, h: number): RaceInput {
  const n = track.points.length;
  const [x, , z] = rc.craft.p;
  const u = rc.craft.speed;
  if (rc.backing > 0) {
    rc.backing -= h;
    return { steer: { x: rc.lane > 0 ? 1 : -1, y: 0 }, throttle: -1 };
  }
  if (rc.stuck > 1.2) rc.backing = 1.2;
  const step = track.step;
  const body = SPEEDER_BODY.pod;
  const half = track.width / 2;
  const burning = !!rc.fire?.some(Boolean);
  const repair = burning && !rc.fixing && (rc.alight ?? 0) > 0.4 + rc.daring * 1.1;
  // What stands on the way ahead (the spires), and pods ahead and slower: round them on the side nearer the lane
  let goal = rc.home + 4 * Math.sin(race.t * 0.11 + rc.id * 2);
  const reach = Math.ceil((60 + Math.abs(u) * 1.4) / step);
  const things: { k: number; lat: number; half: number; beside?: boolean }[] = [];
  // (a spire counts until the pod's tail is past it)
  for (const m of track.marks) {
    const k = ((m.at - rc.at + n + n / 2) % n) - n / 2;
    if (k < -Math.ceil(12 / step) || k > reach) continue;
    if (m.prop !== undefined && race.broken.includes(m.prop)) continue;
    things.push({ k, lat: m.lat, half: m.half });
  }
  const latOf = (o: Racer) => {
    const yaw = track.yaws[o.at];
    return -(o.craft.p[0] - track.points[o.at][0]) * Math.sin(yaw) + (o.craft.p[2] - track.points[o.at][2]) * Math.cos(yaw);
  };
  let mark: { lat: number; dk: number } | null = null;
  for (const o of race.racers) {
    if (o === rc || o.ghost > 0 || o.finish !== null) continue;
    const k = ((o.at - rc.at + n + n / 2) % n) - n / 2;
    const lat = latOf(o);
    // (one alongside, for a pilot who rams)
    if (!o.wrecked && Math.abs(k) * step < 22 && Math.abs(lat - rc.lane) < 16 && (!mark || Math.abs(k) < mark.dk)) mark = { lat, dk: Math.abs(k) };
    // (a pod alongside is kept clear of, unless this one is lunging at it)
    if (Math.abs(k) * step < 24 && !o.wrecked) things.push({ k: 0, lat, half: SPEEDER_BODY[o.kind].half[1] + 1, beside: true });
    if (o.wrecked || k < 1 || k > Math.ceil((30 + Math.abs(u) * 0.8) / step) || o.craft.speed > u - 6) continue;
    things.push({ k, lat, half: SPEEDER_BODY[o.kind].half[1] });
  }
  let straight = true;
  for (let k = 1; k <= Math.ceil(240 / step); k++) if (track.bends[(rc.at + k) % n] > 1 / 450) straight = false;
  // (a rammer lunges at whoever is alongside for a moment every few seconds, then lets them be)
  const lunge = (race.t + rc.id * 1.37) % 5 < 0.7;
  const ramming = !!mark && (rc.aggro ?? 0) > 0 && straight && lunge;
  if (ramming) goal += (mark!.lat - goal) * (rc.aggro ?? 0);
  // The lane: clear of the nearest thing ahead (a spire, a slower pod), on the side that leads toward clearing the one after it; clear of a pod
  // alongside while nothing is near ahead (unless lunging at it)
  const edge = half - body.half[1] - 4;
  goal = within(goal, -edge, edge);
  const clearOf = (th: { lat: number; half: number }, want: number) => {
    const room = th.half + body.half[1] + 4;
    if (Math.abs(want - th.lat) >= room) return want;
    const sides = [th.lat - room, th.lat + room];
    const inside = sides.filter((c) => c >= -edge - 2 && c <= edge + 2);
    return (inside.length ? inside : sides).reduce((a, b) => (Math.abs(a - want) < Math.abs(b - want) ? a : b));
  };
  const ahead = things.filter((th) => !th.beside).sort((a, b) => a.k - b.k);
  if (ahead.length > 1) goal = clearOf(ahead[1], goal);
  if (ahead.length) goal = clearOf(ahead[0], goal);
  if (!ramming && !ahead.some((th) => th.k * step < 150)) for (const th of things) if (th.beside) goal = clearOf(th, goal);
  rc.lane += within(goal - rc.lane, -18 * h, 18 * h);
  // The bends ahead: off the throttle for one it could not take at this speed in the distance it has
  let brake = false;
  for (let k = 1; k <= Math.ceil(300 / step); k++) {
    const bend = track.bends[(rc.at + k) % n];
    const fast = Math.sqrt(POD.lateral / Math.max(bend, 1e-5)) * (0.94 + 0.06 * rc.pace);
    if (u > fast && (u * u - fast * fast) / (2 * POD.brake * 0.8) > k * step - 10) brake = true;
  }
  // (through the field of spires at a speed it can weave at)
  const spires = track.sections?.spires;
  const s = rc.at * step;
  if (spires && s > spires[0] - 150 && s < spires[1] && u > 85 + 20 * rc.pace) brake = true;
  // Boost while the engines run cooler than the pilot lets them (a reckless one's limit wanders past the fire)
  const heat = Math.max(...(rc.heat ?? [0, 0]));
  const limit = (rc.margin ?? 0.9) + 0.05 * Math.sin(race.t * 0.31 + rc.id * 1.7);
  const input: RaceInput = { steer: { x: 0, y: 0 }, throttle: brake ? -1 : 0, boost: !brake && straight && !burning && heat < limit, repair };
  // Steering: the turn the bend under it asks for at this speed (a pod turns less the faster it goes, so it is given ahead of any error), and a
  // heading toward its lane (back onto it over a distance that grows with speed), as a turn of its own
  const yaw0 = track.yaws[rc.at];
  const lat = -(x - track.points[rc.at][0]) * Math.sin(yaw0) + (z - track.points[rc.at][2]) * Math.cos(yaw0);
  const psi = angleWrap(rc.craft.yaw - yaw0);
  if (Math.abs(psi) > 0.9 && u > 40) input.throttle = -1;
  const most = (POD.steer * POD_MAKES[rc.make ?? "ring"].turn) / (1 + Math.abs(u) / POD.steerHalf);
  const ia = (rc.at + Math.round(Math.min(40, Math.abs(u) * 0.25) / step)) % n;
  const curve = angleWrap(track.yaws[(ia + 2) % n] - track.yaws[(ia - 2 + n) % n]) / (4 * step);
  const want = u * curve + 4 * (-Math.atan((lat - rc.lane) / (25 + 0.3 * Math.abs(u))) - psi);
  input.steer = { x: within(want / Math.max(0.2, most), -1, 1), y: 0 };
  return input;
}

const cross2 = (ax: number, az: number, bx: number, bz: number) => ax * bz - az * bx;
interface Box2 { c: [number, number]; f: [number, number]; r: [number, number]; hl: number; hw: number }
const boxOf = (rc: Racer): Box2 => {
  const b = SPEEDER_BODY[rc.kind];
  const [cy, sy] = [Math.cos(rc.craft.yaw), Math.sin(rc.craft.yaw)];
  return { c: [rc.craft.p[0], rc.craft.p[2]], f: [cy, sy], r: [-sy, cy], hl: b.half[0], hw: b.half[1] };
};
const cornersOf = (b: Box2): [number, number][] => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => [b.c[0] + b.f[0] * b.hl * i + b.r[0] * b.hw * j, b.c[1] + b.f[1] * b.hl * i + b.r[1] * b.hw * j]);
const insideBox = (b: Box2, p: [number, number]) => {
  const [dx, dz] = [p[0] - b.c[0], p[1] - b.c[1]];
  return Math.abs(dx * b.f[0] + dz * b.f[1]) <= b.hl + 1e-6 && Math.abs(dx * b.r[0] + dz * b.r[1]) <= b.hw + 1e-6;
};
// Two boxes that overlap: the axis of least overlap (from A to B), how deep, and where they touch
function boxContact(A: Box2, B: Box2): { n: [number, number]; depth: number; point: [number, number] } | null {
  const d: [number, number] = [B.c[0] - A.c[0], B.c[1] - A.c[1]];
  let depth = Infinity;
  let n: [number, number] = [1, 0];
  for (const ax of [A.f, A.r, B.f, B.r]) {
    const ra = A.hl * Math.abs(A.f[0] * ax[0] + A.f[1] * ax[1]) + A.hw * Math.abs(A.r[0] * ax[0] + A.r[1] * ax[1]);
    const rb = B.hl * Math.abs(B.f[0] * ax[0] + B.f[1] * ax[1]) + B.hw * Math.abs(B.r[0] * ax[0] + B.r[1] * ax[1]);
    const dist = d[0] * ax[0] + d[1] * ax[1];
    const o = ra + rb - Math.abs(dist);
    if (o <= 0) return null;
    if (o < depth) [depth, n] = [o, dist < 0 ? [-ax[0], -ax[1]] : [ax[0], ax[1]]];
  }
  const pts = [...cornersOf(B).filter((p) => insideBox(A, p)), ...cornersOf(A).filter((p) => insideBox(B, p))];
  const point: [number, number] = pts.length ? [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length] : [(A.c[0] + B.c[0]) / 2, (A.c[1] + B.c[1]) / 2];
  return { n, depth, point };
}
// A box and a circle that overlap: the way from the box to the circle, how deep, and where they touch
function circleContact(A: Box2, cx: number, cz: number, radius: number): { n: [number, number]; depth: number; point: [number, number] } | null {
  const [dx, dz] = [cx - A.c[0], cz - A.c[1]];
  const lx = dx * A.f[0] + dz * A.f[1];
  const lz = dx * A.r[0] + dz * A.r[1];
  const qx = within(lx, -A.hl, A.hl);
  const qz = within(lz, -A.hw, A.hw);
  let nx = lx - qx;
  let nz = lz - qz;
  let dist = Math.hypot(nx, nz);
  let depth: number;
  if (dist > 1e-6) {
    if (dist >= radius) return null;
    [nx, nz] = [nx / dist, nz / dist];
    depth = radius - dist;
  } else {
    const [px, pz] = [A.hl - Math.abs(lx), A.hw - Math.abs(lz)];
    [nx, nz, depth] = px < pz ? [Math.sign(lx) || 1, 0, px + radius] : [0, Math.sign(lz) || 1, pz + radius];
    dist = 0;
  }
  return { n: [A.f[0] * nx + A.r[0] * nz, A.f[1] * nx + A.r[1] * nz], depth, point: [A.c[0] + A.f[0] * qx + A.r[0] * qz, A.c[1] + A.f[1] * qx + A.r[1] * qz] };
}

// A line of the race's log about a racer: "Kessa hits", "You hit"
const says = (rc: Racer, third: string, second: string) => (rc.party ? `You ${second}` : `${rc.name} ${third}`);

// Hull lost to a blow: none below the hit speed, one at it and one more each `hitPer` m/s over
function hurt(rc: Racer, impact: number, race: Race, what: string, at: Vec3): number {
  const T = rc.kind === "pod" ? POD : RACE;
  if (impact < T.hitSpeed || rc.wrecked) return 0;
  const damage = 1 + Math.floor((impact - T.hitSpeed) / T.hitPer);
  rc.hull = Math.max(0, rc.hull - damage);
  race.log.push(`${says(rc, "hits", "hit")} ${what} (${damage} hull)`);
  // (a pod: a blow that costs it POD.snap of its hull or more at once snaps a cable, and the engines tear away from the cockpit)
  if (rc.kind === "pod" && damage >= POD.snap * rc.hullMax) {
    rc.hull = 0;
    rc.snapped = true;
    race.log.push(`${rc.party ? "Your" : `${rc.name}'s`} cable snaps!`);
  }
  if (rc.hull <= 0) {
    rc.wrecked = true;
    rc.boosting = false;
    race.events.push({ kind: "wreck", p: at, by: rc.id, power: impact });
    race.log.push(`${says(rc, "is", "are")} out of the race`);
  }
  return damage;
}
// Sparks where something was struck hard enough to see
const spark = (race: Race, at: Vec3, by: number, impact: number) => impact > 3 && race.events.push({ kind: "hit", p: at, by, power: impact });

// A racer against something that does not move (or, with `mass`, something light it knocks away): the
// impulse along the normal with restitution, friction along the surface, and the turn from where it struck
function strike(rc: Racer, n: [number, number], depth: number, point: [number, number], mass: number, push: boolean): number {
  const body = SPEEDER_BODY[rc.kind];
  const m = rc.wrecked ? body.mass * 40 : body.mass;
  const I = inertiaOf(rc.kind) * (rc.wrecked ? 40 : 1);
  const [ax, az] = [point[0] - rc.craft.p[0], point[1] - rc.craft.p[2]];
  if (push) {
    rc.craft.p[0] -= n[0] * (depth + 0.005);
    rc.craft.p[2] -= n[1] * (depth + 0.005);
  }
  const vcx = rc.v[0] - rc.spin * az;
  const vcz = rc.v[2] + rc.spin * ax;
  const vn = vcx * n[0] + vcz * n[1];
  if (vn <= 0) return 0;
  const rn = cross2(ax, az, n[0], n[1]);
  const j = ((1 + RACE.restitution) * vn) / (1 / m + (rn * rn) / I + 1 / mass);
  rc.v[0] -= (j / m) * n[0];
  rc.v[2] -= (j / m) * n[1];
  rc.spin -= (rn * j) / I;
  const [tx0, tz0] = [vcx - vn * n[0], vcz - vn * n[1]];
  const tl = Math.hypot(tx0, tz0);
  if (tl > 1e-4) {
    const [tx, tz] = [tx0 / tl, tz0 / tl];
    const rt = cross2(ax, az, tx, tz);
    const jt = Math.min(RACE.friction * j, tl / (1 / m + (rt * rt) / I + 1 / mass));
    rc.v[0] -= (jt / m) * tx;
    rc.v[2] -= (jt / m) * tz;
    rc.spin -= (rt * jt) / I;
  }
  return j / m / (1 + RACE.restitution);
}

// One racer's tick of driving: the meter, thrust and brakes, grip, steering, the slope, the hover and
// gravity, the move, a step too high to ride up struck as a wall, and a hard landing
function drive(rc: Racer, input: RaceInput, track: RaceTrack, race: Race, h: number) {
  const body = SPEEDER_BODY[rc.kind];
  const [x, y, z] = rc.craft.p;
  const yaw = rc.craft.yaw;
  const [fx, fz] = [Math.cos(yaw), Math.sin(yaw)];
  const [rx, rz] = [-fz, fx];
  const ground = groundAt(track, x, z);
  const lift = y - ground;
  const air = lift > RACE.hover * 1.6;
  const near = nearCentre(track, x, z);
  const rough = !onCourse(track, near);
  rc.off = near.d > RACE.off ? rc.off + h : 0;
  const slick = race.hazards.some((hz) => hz.kind === "slick" && (hz.p[0] - x) ** 2 + (hz.p[2] - z) ** 2 < hz.r * hz.r);
  rc.rough = rough;
  rc.onTrail = near.owner >= 0 && !rough;
  const live = !rc.wrecked;
  // Down in a flow of lava (off a bridge, low over it): the hull burns, a point each half second
  const river = live && !air && track.rivers?.length ? riverAt(track, x, z) : null;
  if (river?.rv.lava && river.sink > 0.6 && !onCourse(track, near, CROSSING.deck)) {
    rc.burn = (rc.burn ?? 0) + h;
    if (rc.burn >= CROSSING.lavaBurn) {
      rc.burn -= CROSSING.lavaBurn;
      hurt(rc, RACE.hitSpeed, race, "the lava", [x, y, z]);
    }
  } else rc.burn = 0;
  const boosting = live && !!input.boost && rc.boost > 0.02 && !air && rc.finish === null;
  if (boosting) {
    rc.boost = Math.max(0, rc.boost - RACE.drain * h);
    rc.rest = 0;
  } else {
    rc.rest += h;
    if (rc.rest > RACE.wait) rc.boost = Math.min(1, rc.boost + RACE.fill * h);
  }
  if (air && live) rc.boost = Math.min(1, rc.boost + RACE.airFill * h);
  rc.boosting = boosting;
  let u = rc.v[0] * fx + rc.v[2] * fz;
  let w = rc.v[0] * rx + rc.v[2] * rz;
  if (!air) {
    if (!live) u -= Math.sign(u) * Math.min(Math.abs(u), 14 * h);
    else {
      const top = (boosting ? RACE.boost : RACE.drive * rc.pace) * body.top * paceOfMount(rc.model) * wear(race, rc) * (rough ? RACE.rough : 1) * (rc.finish !== null ? 0.6 : 1);
      if (input.throttle < 0) u = u > 0.5 ? Math.max(0, u - RACE.brake * h) : Math.max(-RACE.reverse, u - RACE.accel * 0.5 * h);
      else if (u < top) u = Math.min(top, u + (boosting ? RACE.boostAccel : RACE.accel) * h);
      else u = Math.max(top, u - RACE.coast * h);
    }
    const stop = Math.min(Math.abs(w), (slick ? RACE.slickGrip : rough || !live ? RACE.roughGrip : RACE.grip) * h);
    w -= Math.sign(w) * stop;
    u -= Math.sign(u) * Math.min(Math.abs(u), stop * 0.15);
  }
  const turn = live ? (input.steer.x * RACE.steer * body.turn) / (1 + Math.abs(u) / 60) : 0;
  rc.spin += (turn - rc.spin) * Math.min(1, (air ? 2 : live ? 9 : 4) * h);
  let vx = fx * u + rx * w;
  let vz = fz * u + rz * w;
  const [gx, gz] = slopeAt(track, x, z);
  if (!air) {
    vx -= RACE.gravity * 0.5 * gx * h;
    vz -= RACE.gravity * 0.5 * gz * h;
  }
  let vy = rc.v[1];
  const k = within((RACE.hover * 1.6 - lift) / (RACE.hover * 0.6), 0, 1);
  vy += (-RACE.gravity + k * (RACE.gravity + RACE.spring * (RACE.hover - lift) - RACE.damp * vy)) * h;
  let [nx, ny, nz] = [x + vx * h, y + vy * h, z + vz * h];
  const ahead = groundAt(track, nx, nz);
  if (ahead > ny + RACE.stepUp) {
    // A face too steep to ride up: struck like a wall, and the racer stays where it was
    const [sx, sz] = slopeAt(track, nx, nz);
    const sl = Math.hypot(sx, sz) || 1;
    const [wx, wz] = [-sx / sl, -sz / sl];
    const vn = vx * wx + vz * wz;
    if (vn < 0) {
      vx -= (1 + RACE.restitution) * vn * wx;
      vz -= (1 + RACE.restitution) * vn * wz;
      spark(race, [nx, ahead, nz], rc.id, -vn);
      hurt(rc, -vn, race, "the ground", [nx, ahead, nz]);
    }
    [nx, nz] = [x, z];
  }
  const floor = groundAt(track, nx, nz) + 0.2;
  if (ny < floor) {
    if (vy < -RACE.landHard) {
      hurt(rc, RACE.hitSpeed + (-vy - RACE.landHard), race, "the ground hard", [nx, floor, nz]);
      race.events.push({ kind: "land", p: [nx, floor, nz], by: rc.id, power: -vy });
    }
    ny = floor;
    vy = Math.max(0, vy);
  }
  if (rc.air && !air && rc.v[1] < -6) race.events.push({ kind: "land", p: [nx, ny, nz], by: rc.id, power: -rc.v[1] });
  rc.craft.p = [nx, ny, nz];
  rc.v = [vx, vy, vz];
  rc.craft.yaw = yaw + rc.spin * h;
  rc.craft.speed = u;
  rc.air = air;
  // How it is drawn: the nose along the slope or the flight, banked into the turn
  const pitch = air ? within(Math.atan2(vy, Math.max(4, Math.abs(u))) * 0.7, -0.5, 0.5) : Math.atan(gx * fx + gz * fz);
  rc.craft.pitch += (pitch - rc.craft.pitch) * Math.min(1, 6 * h);
  rc.bank += (within(rc.spin * Math.abs(u) * 0.012, -0.5, 0.5) - rc.bank) * Math.min(1, 5 * h);
}

// A podracer's tick of driving (house rules, "Pod racing"): a repair under way, the two engines' thrust (the stick takes back some of the
// inside one's, a burning one gives a third of its share and pulls the pod round to its side), their heat (boost heats them, plain driving
// cools them a little, the throttle off more), a fire and the hull it burns, thrust and brakes, grip, the yaw, the slope, the hover and
// gravity, the move; a rise too high to ride up under the pod's middle, or a rock wall met by either engine's intake, struck as a wall; a
// hard landing; the tunnel's ceiling
function scorch(rc: Racer, race: Race) {
  rc.hull = Math.max(0, rc.hull - 1);
  race.log.push(`${says(rc, "loses a hull point to the fire", "lose a hull point to the fire")}`);
  if (rc.hull <= 0 && !rc.wrecked) {
    rc.wrecked = true;
    rc.boosting = false;
    race.events.push({ kind: "wreck", p: [...rc.craft.p] as Vec3, by: rc.id, power: 0 });
    race.log.push(`${says(rc, "is", "are")} out of the race`);
  }
}
function drivePod(rc: Racer, input: RaceInput, track: RaceTrack, race: Race, h: number) {
  const body = SPEEDER_BODY.pod;
  const make = POD_MAKES[rc.make ?? "ring"];
  const [x, y, z] = rc.craft.p;
  const yaw = rc.craft.yaw;
  const [fx, fz] = [Math.cos(yaw), Math.sin(yaw)];
  const [rx, rz] = [-fz, fx];
  const ground = groundAt(track, x, z);
  const lift = y - ground;
  // (the repulsors hold a pod down to the ground as well as up off it, within `band` metres: it rides over a dune's crest, and flies only
  // where the ground falls away, off the jump's lip or a cliff)
  const air = lift > POD.hover + POD.band;
  const near = nearCentre(track, x, z);
  rc.off = fieldAt(track, x, z) > POD.off ? rc.off + h : 0;
  rc.rough = !onCourse(track, near);
  rc.onTrail = false;
  const live = !rc.wrecked;
  // Down in a flow of lava (off a bridge, low over it): the hull burns
  const river = live && !air && track.rivers?.length ? riverAt(track, x, z) : null;
  if (river?.rv.lava && river.sink > 0.6 && !onCourse(track, near, CROSSING.deck)) {
    rc.burn = (rc.burn ?? 0) + h;
    if (rc.burn >= CROSSING.lavaBurn) {
      rc.burn -= CROSSING.lavaBurn;
      hurt(rc, POD.hitSpeed, race, "the lava", [x, y, z]);
    }
  } else rc.burn = 0;
  const heat: [number, number] = [...(rc.heat ?? [0, 0])] as [number, number];
  const fire: [boolean, boolean] = [...(rc.fire ?? [false, false])] as [boolean, boolean];
  // A repair: asked for while an engine burns, it takes its seconds, then the fire is out and the engines are left warm
  if (live && input.repair && !rc.fixing && (fire[0] || fire[1])) {
    rc.fixing = POD.repair;
    race.log.push(says(rc, "reaches out to put the fire out", "reach out to put the fire out"));
  }
  if (rc.fixing) {
    rc.fixing = Math.max(0, rc.fixing - h);
    if (rc.fixing === 0) {
      fire[0] = fire[1] = false;
      heat[0] = Math.min(heat[0], POD.after);
      heat[1] = Math.min(heat[1], POD.after);
      rc.alight = 0;
      race.events.push({ kind: "fixed", p: [x, y, z], by: rc.id, power: 0 });
      race.log.push(says(rc, "puts the fire out", "put the fire out"));
    }
  }
  const fixing = !!rc.fixing;
  const power = live ? within(input.power ?? 1, 0, 1) * (fixing ? POD.repairPower : 1) : 0;
  const s = live ? within(input.steer.x, -1, 1) : 0;
  const base: [number, number] = [power * (1 - POD.split * Math.max(0, -s)), power * (1 - POD.split * Math.max(0, s))];
  const thrust: [number, number] = [fire[0] ? base[0] * POD.weak : base[0], fire[1] ? base[1] * POD.weak : base[1]];
  const boosting = live && !!input.boost && !fire[0] && !fire[1] && !fixing && !air && rc.finish === null && power > 0.3 && input.throttle >= 0;
  // The heat: boost heats each engine by its share of thrust, plain driving cools it a little, off the throttle more; at 1 it catches fire
  for (const k of [0, 1] as const) {
    if (fire[k]) {
      heat[k] = 1;
      continue;
    }
    const rate = input.throttle < 0 || power < 0.05 || !live ? -POD.cool : boosting ? POD.heatBoost * make.heat * base[k] : POD.heatDrive;
    heat[k] = within(heat[k] + rate * h, 0, 1);
    if (heat[k] >= 1 && live) {
      fire[k] = true;
      race.events.push({ kind: "fire", p: [x + rx * (k ? 1 : -1) * 2.2 + fx * 6, y, z + rz * (k ? 1 : -1) * 2.2 + fz * 6], by: rc.id, power: k });
      race.log.push(`${rc.party ? "Your" : `${rc.name}'s`} ${k ? "right" : "left"} engine catches fire!`);
    }
  }
  if (fire[0] || fire[1]) {
    rc.alight = (rc.alight ?? 0) + h;
    rc.scorch = (rc.scorch ?? 0) + h;
    if (rc.scorch >= POD.burn) {
      rc.scorch -= POD.burn;
      scorch(rc, race);
    }
  } else rc.scorch = 0;
  rc.heat = heat;
  rc.fire = fire;
  rc.thrust = thrust;
  rc.boosting = boosting;
  rc.boost = 1;
  let u = rc.v[0] * fx + rc.v[2] * fz;
  let w = rc.v[0] * rx + rc.v[2] * rz;
  const mean = (thrust[0] + thrust[1]) / 2;
  if (!air) {
    if (!live) u -= Math.sign(u) * Math.min(Math.abs(u), 20 * h);
    else {
      const top = (boosting ? POD.boost : POD.drive * rc.pace) * make.top * mean * (rc.finish !== null ? 0.5 : 1);
      if (input.throttle < 0) u = u > 0.5 ? Math.max(0, u - POD.brake * h) : Math.max(-POD.reverse, u - POD.accel * 0.3 * h);
      else if (u < top) u = Math.min(top, u + (boosting ? POD.boostAccel : POD.accel) * Math.max(0.3, mean) * h);
      else u = Math.max(top, u - POD.coast * h);
    }
    const slick = race.hazards.some((hz) => hz.kind === "slick" && (hz.p[0] - x) ** 2 + (hz.p[2] - z) ** 2 < hz.r * hz.r);
    const stop = Math.min(Math.abs(w), (slick ? POD.slickGrip : live ? POD.grip : POD.grip * 0.3) * h);
    w -= Math.sign(w) * stop;
    u -= Math.sign(u) * Math.min(Math.abs(u), stop * 0.05);
  }
  // The yaw: the stick's (less at speed, and less while the pilot works at a repair), and the pull of a burning engine toward its side
  const pull = ((thrust[0] - base[0]) - (thrust[1] - base[1])) * POD.pull;
  const turn = live ? s * POD.steer * make.turn * (fixing ? 0.6 : 1) / (1 + Math.abs(u) / POD.steerHalf) + pull : 0;
  rc.spin += (turn - rc.spin) * Math.min(1, (air ? 1.5 : live ? 7 : 3) * h);
  let vx = fx * u + rx * w;
  let vz = fz * u + rz * w;
  const [gx, gz] = slopeAt(track, x, z);
  if (!air) {
    vx -= RACE.gravity * 0.5 * gx * h;
    vz -= RACE.gravity * 0.5 * gz * h;
  }
  let vy = rc.v[1];
  const hold = lift < POD.hover + POD.band;
  vy += (-RACE.gravity + (hold ? RACE.gravity + (lift < POD.hover ? RACE.spring : POD.hold) * (POD.hover - lift) - RACE.damp * vy : 0)) * h;
  let [nx, ny, nz] = [x + vx * h, y + vy * h, z + vz * h];
  const ahead = groundAt(track, nx, nz);
  if (ahead > ny + POD.stepUp) {
    // A face too steep to ride up under its middle: struck like a wall, and the pod stays where it was
    const [sx, sz] = slopeAt(track, nx, nz);
    const sl = Math.hypot(sx, sz) || 1;
    const [wx, wz] = [-sx / sl, -sz / sl];
    const vn = vx * wx + vz * wz;
    if (vn < 0) {
      vx -= (1 + RACE.restitution) * vn * wx;
      vz -= (1 + RACE.restitution) * vn * wz;
      spark(race, [nx, ahead, nz], rc.id, -vn);
      hurt(rc, -vn, race, "the rock", [nx, ahead, nz]);
    }
    [nx, nz] = [x, z];
  } else {
    // Either engine's intake against a rock wall (a cliff of the canyon, the tunnel's side): the blow at the intake, which turns the pod
    for (const side of [-1, 1]) {
      const off = body.half[0] - 0.6;
      const lat = side * (body.half[1] - 0.5);
      const [px, pz] = [nx + fx * off + rx * lat, nz + fz * off + rz * lat];
      const py = ny + Math.tan(rc.craft.pitch) * off;
      const g = groundAt(track, px, pz);
      if (g < py - 0.6) continue;
      const [sx, sz] = slopeAt(track, px, pz);
      const steep = Math.hypot(sx, sz);
      if (steep < POD.wall) continue;
      rc.v = [vx, vy, vz];
      const dv = strike(rc, [sx / steep, sz / steep], 0, [px, pz], Infinity, false);
      [vx, vz] = [rc.v[0], rc.v[2]];
      if (dv > 0) {
        spark(race, [px, g, pz], rc.id, dv);
        hurt(rc, dv, race, "the rock wall", [px, g, pz]);
        [nx, nz] = [x, z];
      }
    }
  }
  const floor = groundAt(track, nx, nz) + 0.3;
  if (ny < floor) {
    if (vy < -POD.landHard) {
      hurt(rc, POD.hitSpeed + (-vy - POD.landHard), race, "the ground hard", [nx, floor, nz]);
      race.events.push({ kind: "land", p: [nx, floor, nz], by: rc.id, power: -vy });
    }
    ny = floor;
    vy = Math.max(0, vy);
  }
  // Under the tunnel's roof
  if (track.sections?.tunnel) {
    const ceiling = tunnelCeiling(track, nx, nz) - body.height;
    if (ny > ceiling) {
      ny = ceiling;
      vy = Math.min(0, vy);
    }
  }
  if (rc.air && !air && rc.v[1] < -8) race.events.push({ kind: "land", p: [nx, ny, nz], by: rc.id, power: -rc.v[1] });
  rc.craft.p = [nx, ny, nz];
  rc.v = [vx, vy, vz];
  rc.craft.yaw = yaw + rc.spin * h;
  rc.craft.speed = u;
  rc.air = air;
  const pitch = air ? within(Math.atan2(vy, Math.max(10, Math.abs(u))) * 0.7, -0.4, 0.4) : Math.atan(gx * fx + gz * fz);
  rc.craft.pitch += (pitch - rc.craft.pitch) * Math.min(1, 6 * h);
  rc.bank += (within(rc.spin * Math.abs(u) * 0.006, -0.7, 0.7) - rc.bank) * Math.min(1, 5 * h);
}

// Back on the track a little behind where it was (or before a gate it went past), facing along it,
// passing through the others for a moment
function tow(rc: Racer, track: RaceTrack, race: Race, before?: number) {
  const n = track.points.length;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < n; i++) {
    const d = (track.points[i][0] - rc.craft.p[0]) ** 2 + (track.points[i][2] - rc.craft.p[2]) ** 2;
    if (d < bestD) [bestD, best] = [d, i];
  }
  const pod = rc.kind === "pod";
  const at = before !== undefined ? (before - Math.ceil((pod ? 40 : 16) / track.step) + n) % n : (best - Math.ceil((pod ? 40 : 12) / track.step) + n) % n;
  const yaw = track.yaws[at];
  const lat = within(rc.home, pod ? -14 : -4, pod ? 14 : 4);
  const [x, z] = [track.points[at][0] - Math.sin(yaw) * lat, track.points[at][2] + Math.cos(yaw) * lat];
  const speed = pod ? POD.towSpeed : 8;
  rc.craft = { p: [x, groundAt(track, x, z) + (pod ? POD.hover : RACE.hover), z], yaw, pitch: 0, speed };
  rc.v = [Math.cos(yaw) * speed, 0, Math.sin(yaw) * speed];
  rc.spin = 0;
  rc.at = at;
  rc.trail = -1;
  rc.stuck = 0;
  rc.off = 0;
  rc.backing = 0;
  rc.ghost = RACE.ghost;
  race.events.push({ kind: "tow", p: rc.craft.p, by: rc.id, power: before !== undefined ? 1 : 0 });
  race.log.push(before !== undefined ? `${says(rc, "missed a gate and is", "missed a gate and are")} ${rc.kind === "beast" ? "led" : "towed"} back to it` : `${says(rc, "is", "are")} ${rc.kind === "beast" ? "led" : "towed"} back to the track`);
}

// One tick of the race at RACE.tick or less
function raceTick(race: Race, track: RaceTrack, input: RaceInput, h: number, crew?: Record<string, RaceInput>) {
  race.t += h;
  const index = trackIndexOf(track);
  // Every half second each racer's place on the track is found afresh (it is followed tick by tick between)
  const resync = Math.floor(race.t / 0.5) !== Math.floor((race.t - h) / 0.5);
  const before = race.racers.map((rc) => [rc.craft.p[0], rc.craft.p[2]] as [number, number]);
  for (const rc of race.racers) {
    if (rc.idle) continue;
    const own = rc.party && rc.finish === null && !rc.wrecked && !input.auto;
    // (a co-op member's pod: what their page sent, or the rivals' driving while nothing comes from it, or when they hand it over)
    const mate = rc.pilot && rc.finish === null && !rc.wrecked ? crew?.[rc.pilot] : undefined;
    let steer: RaceInput = rc.wrecked ? { steer: { x: 0, y: 0 }, throttle: 0 as const } : own ? input : mate && !mate.auto ? mate : rc.hostile ? chaseInput(rc, track, race, h) : rc.kind === "pod" ? podRivalInput(rc, track, race, h) : rivalInput(rc, track, race, h);
    // A crewmate at the wheel drives at their own pace, safely, and stops short of a roadblock (a speed to be at by each distance from it)
    // (in a convoy with nobody else to drive, the convoy's droid pilot keeps the party's craft in the column at its pace)
    if (rc.party && input.auto && (race.mate || race.convoy) && !rc.wrecked) {
      rc.pace = race.convoy ? CONVOY.pace / RACE.drive : race.mate!.pace;
      rc.daring = 0.1;
      const blk = track.road?.block;
      if (blk && race.block?.state === "ahead") {
        const ahead = blk.at - roadAt(track, rc);
        const target = ahead > 70 ? 99 : Math.max(0, (ahead - 12) * 0.6);
        if (ahead > -4 && rc.craft.speed > target) steer = { ...steer, boost: false, throttle: -1 };
      }
    } else if (rc.party) rc.pace = 1;
    if (rc.kind === "pod") drivePod(rc, steer, track, race, h);
    else drive(rc, steer, track, race, h);
    rc.ghost = Math.max(0, rc.ghost - h);
    if (rc.trail < 0 || rc.party) rc.at = nearestPoint(track.points, rc.craft.p[0], rc.craft.p[2], resync ? 0 : rc.at, resync ? track.points.length : 8, true);
  }
  // What stands by the track: struck by shape, dragged through, or broken
  for (const rc of race.racers) {
    if (rc.idle) continue;
    let box = boxOf(rc);
    const body = SPEEDER_BODY[rc.kind];
    const [x, y, z] = rc.craft.p;
    const seen = new Set<number>();
    let dragged = false;
    const span = Math.max(2.5, body.half[0]);
    for (let cx = Math.floor((x - span) / PROP_CELL); cx <= Math.floor((x + span) / PROP_CELL); cx++) {
      for (let cz = Math.floor((z - span) / PROP_CELL); cz <= Math.floor((z + span) / PROP_CELL); cz++) {
        for (const id of index.props.get(cellKey(cx, cz)) ?? []) {
          if (seen.has(id)) continue;
          seen.add(id);
          const prop = track.props[id];
          const hit = prop.hit!;
          if (race.broken.includes(id)) continue;
          const [base, top] = [prop.p[1] + (hit.base ?? 0), prop.p[1] + hit.h];
          if (y > top || y + body.height + 0.35 < base) continue;
          if (hit.soft && !dragged && Math.hypot(prop.p[0] - x, prop.p[2] - z) < hit.soft + body.half[1]) {
            dragged = true;
            const keep = 1 - 2.2 * h;
            rc.v[0] *= keep;
            rc.v[2] *= keep;
          }
          // (an arch's legs: its circle either side of its middle)
          const [ux, uz] = hit.pair ? [Math.cos(prop.yaw) * hit.pair, Math.sin(prop.yaw) * hit.pair] : [0, 0];
          const contact = hit.r !== undefined ? (hit.pair ? circleContact(box, prop.p[0] + ux, prop.p[2] + uz, hit.r) ?? circleContact(box, prop.p[0] - ux, prop.p[2] - uz, hit.r) : circleContact(box, prop.p[0], prop.p[2], hit.r)) : hit.box ? boxContact(box, { c: [prop.p[0], prop.p[2]], f: [Math.cos(prop.yaw), Math.sin(prop.yaw)], r: [-Math.sin(prop.yaw), Math.cos(prop.yaw)], hl: hit.box[0], hw: hit.box[1] }) : null;
          if (!contact) continue;
          const at: Vec3 = [contact.point[0], y + 0.5, contact.point[1]];
          const [ax, az] = [contact.point[0] - x, contact.point[1] - z];
          const vn = (rc.v[0] - rc.spin * az) * contact.n[0] + (rc.v[2] + rc.spin * ax) * contact.n[1];
          if (hit.breaks && vn > 4) {
            const dv = strike(rc, contact.n, contact.depth, contact.point, hit.mass ?? 0.1, false);
            box = boxOf(rc);
            race.broken.push(id);
            race.events.push({ kind: "smash", p: at, by: rc.id, power: vn });
            race.log.push(`${says(rc, "smashes", "smash")} through a ${prop.key.replace(/_/g, " ")}`);
            hurt(rc, dv, race, `a ${prop.key.replace(/_/g, " ")}`, at);
            continue;
          }
          const dv = strike(rc, contact.n, contact.depth, contact.point, Infinity, true);
          box = boxOf(rc);
          spark(race, at, rc.id, dv);
          hurt(rc, dv, race, prop.key === "gate" ? "a gate post" : `a ${prop.key.replace(/_\w+$/, "").replace(/_/g, " ")}`, at);
        }
      }
    }
    // Mines go off under a racer that is low over them (one high in a jump flies over)
    for (const hz of race.hazards) {
      if (hz.kind !== "mine" || hz.spent || rc.ghost > 0) continue;
      if (Math.hypot(hz.p[0] - x, hz.p[2] - z) > HAZARD_STATS.mine.trigger + body.half[1] || y - hz.p[1] > 2.5) continue;
      hz.spent = true;
      race.events.push({ kind: "mine", p: [...hz.p] as Vec3, by: rc.id, power: HAZARD_STATS.mine.blast });
      race.log.push(`${says(rc, "sets", "set")} off a mine`);
      for (const o of race.racers) {
        const d = Math.hypot(o.craft.p[0] - hz.p[0], o.craft.p[2] - hz.p[2]);
        if (d > HAZARD_STATS.mine.blast || o.ghost > 0) continue;
        const share = 1 - d / HAZARD_STATS.mine.blast;
        const [dx, dz] = d > 0.01 ? [(o.craft.p[0] - hz.p[0]) / d, (o.craft.p[2] - hz.p[2]) / d] : [Math.cos(o.craft.yaw), Math.sin(o.craft.yaw)];
        o.v[0] += dx * HAZARD_STATS.mine.push * share;
        o.v[2] += dz * HAZARD_STATS.mine.push * share;
        o.v[1] += HAZARD_STATS.mine.lift * share;
        o.spin += (o.id % 2 ? 1 : -1) * 2.5 * share;
        if (o === rc || d < HAZARD_STATS.mine.blast / 2) {
          const damage = o === rc ? HAZARD_STATS.mine.damage : HAZARD_STATS.mine.near;
          o.hull = Math.max(0, o.hull - damage);
          if (o.hull <= 0 && !o.wrecked) {
            o.wrecked = true;
            race.events.push({ kind: "wreck", p: o.craft.p, by: o.id, power: 0 });
            race.log.push(`${says(o, "is", "are")} out of the race`);
          }
        }
      }
    }
  }
  blockGuards(race, track, h);
  if (race.chase) chaseFire(race, input, h);
  // Racers against each other: boxes, the impulse between them by their masses, and each one's hull by
  // the blow it took (a bike knocked by a landspeeder takes more); one passing high over another is clear
  for (let a = 0; a < race.racers.length; a++) {
    for (let b = a + 1; b < race.racers.length; b++) {
      const A = race.racers[a];
      const B = race.racers[b];
      if (A.ghost > 0 || B.ghost > 0 || A.finish !== null || B.finish !== null) continue;
      // (a wrecked pod breaks up where it stops: the others pass through what is left of it)
      if ((A.wrecked && A.kind === "pod") || (B.wrecked && B.kind === "pod")) continue;
      const [ba, bb] = [SPEEDER_BODY[A.kind], SPEEDER_BODY[B.kind]];
      if (Math.hypot(A.craft.p[0] - B.craft.p[0], A.craft.p[2] - B.craft.p[2]) > ba.half[0] + bb.half[0] + 0.5) continue;
      if (Math.abs(A.craft.p[1] - B.craft.p[1]) > (ba.height + bb.height) / 2 + 0.2) continue;
      const contact = boxContact(boxOf(A), boxOf(B));
      if (!contact) continue;
      const [mA, mB] = [ba.mass * (A.wrecked ? 40 : 1), bb.mass * (B.wrecked ? 40 : 1)];
      const [iA, iB] = [inertiaOf(A.kind) * (A.wrecked ? 40 : 1), inertiaOf(B.kind) * (B.wrecked ? 40 : 1)];
      const { n: nn, depth, point } = contact;
      const shareA = mB / (mA + mB);
      A.craft.p[0] -= nn[0] * depth * shareA;
      A.craft.p[2] -= nn[1] * depth * shareA;
      B.craft.p[0] += nn[0] * depth * (1 - shareA);
      B.craft.p[2] += nn[1] * depth * (1 - shareA);
      const [rax, raz] = [point[0] - A.craft.p[0], point[1] - A.craft.p[2]];
      const [rbx, rbz] = [point[0] - B.craft.p[0], point[1] - B.craft.p[2]];
      const rvx = B.v[0] - B.spin * rbz - (A.v[0] - A.spin * raz);
      const rvz = B.v[2] + B.spin * rbx - (A.v[2] + A.spin * rax);
      const vn = rvx * nn[0] + rvz * nn[1];
      if (vn >= 0) continue;
      // (two pods part more readily, and slide along each other: a knock turns them a little, and two side by side are pushed apart at 3 m/s at
      // least, so that pods that touch do not lock each other's steering and run off a bend together)
      const pods = A.kind === "pod" && B.kind === "pod";
      const turnShare = pods ? 0.3 : 1;
      const [cA, cB] = [cross2(rax, raz, nn[0], nn[1]) * turnShare, cross2(rbx, rbz, nn[0], nn[1]) * turnShare];
      const e = pods ? 0.5 : 0.3;
      const j = Math.max((-(1 + e) * vn) / (1 / mA + 1 / mB + (cA * cA) / iA + (cB * cB) / iB), pods ? 3 / (1 / mA + 1 / mB) : 0);
      A.v[0] -= (j / mA) * nn[0];
      A.v[2] -= (j / mA) * nn[1];
      A.spin -= (cA * j) / iA;
      B.v[0] += (j / mB) * nn[0];
      B.v[2] += (j / mB) * nn[1];
      B.spin += (cB * j) / iB;
      const [tx0, tz0] = [rvx - vn * nn[0], rvz - vn * nn[1]];
      const tl = Math.hypot(tx0, tz0);
      if (tl > 1e-4) {
        const [tx, tz] = [tx0 / tl, tz0 / tl];
        const [tA, tB] = [cross2(rax, raz, tx, tz) * turnShare, cross2(rbx, rbz, tx, tz) * turnShare];
        const jt = Math.min((pods ? 0.1 : RACE.friction) * j, tl / (1 / mA + 1 / mB + (tA * tA) / iA + (tB * tB) / iB));
        A.v[0] += (jt / mA) * tx;
        A.v[2] += (jt / mA) * tz;
        A.spin += (tA * jt) / iA;
        B.v[0] -= (jt / mB) * tx;
        B.v[2] -= (jt / mB) * tz;
        B.spin -= (tB * jt) / iB;
      }
      const at: Vec3 = [point[0], (A.craft.p[1] + B.craft.p[1]) / 2 + 0.5, point[1]];
      spark(race, at, -1, -vn);
      hurt(A, j / mA / (1 + e), race, B.party ? "you" : B.name, at);
      hurt(B, j / mB / (1 + e), race, A.party ? "you" : A.name, at);
    }
  }
  // Gates, crossed in order through their opening; the finish is the start line once the laps are run (on a road, its last gate)
  const total = track.road ? race.gateCount : race.laps * race.gateCount + 1;
  race.racers.forEach((rc, i) => {
    if (rc.finish !== null || rc.wrecked || rc.idle) return;
    // A pursuer passes no gates: it is only towed back when it is stuck or lost
    if (rc.hostile) {
      rc.stuck = Math.hypot(rc.v[0], rc.v[2]) < 2 && !rc.air && race.t > 1 ? rc.stuck + h : 0;
      if (rc.stuck > RACE.stuck || rc.off > RACE.offTime) tow(rc, track, race);
      return;
    }
    const gate = track.gates[rc.gates % race.gateCount];
    const [gx, gz] = [Math.cos(gate.yaw), Math.sin(gate.yaw)];
    const [x0, z0] = before[i];
    const [x1, z1] = [rc.craft.p[0], rc.craft.p[2]];
    const d0 = (x0 - gate.p[0]) * gx + (z0 - gate.p[2]) * gz;
    const d1 = (x1 - gate.p[0]) * gx + (z1 - gate.p[2]) * gz;
    if (d0 < 0 && d1 >= 0) {
      const f = d0 / (d0 - d1);
      const [qx, qz] = [x0 + (x1 - x0) * f, z0 + (z1 - z0) * f];
      // Through the opening: the racer's middle passes inside the posts' middles
      if (Math.abs(-(qx - gate.p[0]) * gz + (qz - gate.p[2]) * gx) <= gate.half + 0.5) {
        rc.gates++;
        race.events.push({ kind: "gate", p: gate.p, by: rc.id, power: rc.gates });
        if (rc.gates >= total) {
          rc.finish = race.t - h * (1 - f);
          race.first = race.first ?? rc.finish;
          rc.ghost = 9999;
          const place = race.racers.filter((o) => o.finish !== null).length;
          race.events.push({ kind: "finish", p: gate.p, by: rc.id, power: place });
          race.log.push(`${says(rc, "finishes", "finish")} ${place}${["st", "nd", "rd"][place - 1] ?? "th"}`);
        }
      }
    }
    const next = track.gates[rc.gates % race.gateCount];
    rc.toGate = Math.hypot(next.p[0] - x1, next.p[2] - z1);
    // Stuck against something, or lost far off the course: towed back
    // (one held back by its own pilot's brake, the party's or a co-op member's, is not stuck)
    const held = rc.party ? input : rc.pilot ? crew?.[rc.pilot] : undefined;
    const slow = Math.hypot(rc.v[0], rc.v[2]) < 2 && !rc.air && (!held || held.auto || held.throttle >= 0);
    rc.stuck = slow && race.t > 1 ? rc.stuck + h : 0;
    // Gone 60 m down the track past the next gate without going through it: towed back to it
    const gateAt = Math.round(next.s / track.step) % track.points.length;
    const past = ((((rc.at - gateAt) * track.step + track.length / 2) % track.length) + track.length) % track.length - track.length / 2;
    if (rc.trail < 0 && !rc.onTrail && past > 60 && past < 400) tow(rc, track, race, gateAt);
    else if (rc.stuck > RACE.stuck || rc.off > RACE.offTime) tow(rc, track, race);
  });
  // A roadblock: a party that comes to rest short of it is stopped (the page asks what it does: `settleBlock`); one that goes by it ran it
  const blocked = track.road?.block;
  if (blocked && race.block?.state === "ahead") {
    const me = race.racers.find((rc) => rc.party);
    if (me && !me.wrecked && me.finish === null) {
      const ahead = blocked.at - roadAt(track, me);
      if (ahead < -6) {
        race.block.state = "ran";
        race.log.push("You run the roadblock");
      } else if (ahead < 60 && race.t > 2 && !me.air && Math.abs(me.craft.speed) < 2.5) {
        race.block.state = "stopped";
        race.events.push({ kind: "stop", p: me.craft.p, by: me.id, power: ahead });
        race.log.push("You are stopped at the roadblock");
      }
    }
  }
  // A convoy: the ships over it, and it is over when `convoyOver` says
  if (race.convoy) {
    convoyTick(race, track, input, h);
    if (convoyOver(race) || race.t >= race.limit) race.over = true;
    return;
  }
  const party = race.racers.find((rc) => rc.party);
  // (with co-op members racing, it runs until every one of them, the party too, has finished or is out)
  const humans = race.racers.filter((rc) => rc.party || rc.pilot);
  const done = humans.length > 1 ? humans.every((rc) => rc.finish !== null || rc.wrecked) : !!party && (party.finish !== null || party.wrecked);
  if (done || (race.first !== null && race.t >= race.first + graceOf(race)) || race.t >= race.limit || race.racers.every((rc) => rc.finish !== null || rc.wrecked)) race.over = true;
  // A chase is over too when every rider after the party is down
  if (race.chase && race.racers.some((rc) => rc.hostile) && race.racers.filter((rc) => rc.hostile).every((rc) => rc.wrecked)) race.over = true;
}

// One step of a race, in ticks of RACE.tick: the party's racer is steered by `input`, the rivals by
// their own line. Returns the next race; `events` holds what happened in this step (for sparks and sounds)
// (`crew`: a podrace's co-op members' inputs by member id)
export function stepRace(race: Race, track: RaceTrack, input: RaceInput, dt: number, crew?: Record<string, RaceInput>): Race {
  if (race.over) return race;
  const next: Race = {
    ...race,
    racers: race.racers.map((rc) => ({ ...rc, craft: { ...rc.craft, p: [...rc.craft.p] as Vec3 }, v: [...rc.v] as Vec3 })),
    hazards: race.hazards.map((h) => ({ ...h })),
    broken: [...race.broken],
    log: [...race.log],
    events: [],
    said: [],
    block: race.block && { ...race.block },
    guards: race.guards?.map((g) => ({ ...g })),
    convoy: race.convoy && { ...race.convoy, flyers: race.convoy.flyers.map((f) => ({ ...f, p: [...f.p] as Vec3, goal: [...f.goal] as Vec3 })) },
  };
  // (a podrace's ticks are finer: POD.tick)
  const tick = race.racers.some((rc) => rc.kind === "pod") ? POD.tick : RACE.tick;
  const ticks = Math.max(1, Math.ceil(dt / tick - 1e-6));
  for (let i = 0; i < ticks && !next.over && next.block?.state !== "stopped"; i++) raceTick(next, track, input, dt / ticks, crew);
  next.said = next.log.slice(race.log.length);
  next.log = next.log.slice(-60);
  return next;
}

// Where each racer placed: finished ones by their time, then the rest by gates passed and how near the
// next one they are, those out of the race last
export function raceOrder(race: Race): Racer[] {
  return [...race.racers].sort((a, b) => {
    if (a.finish !== null || b.finish !== null) return a.finish === null ? 1 : b.finish === null ? -1 : a.finish - b.finish;
    if (a.wrecked !== b.wrecked) return a.wrecked ? 1 : -1;
    return b.gates - a.gates || a.toGate - b.toGate;
  });
}

// What the party's race pays: the prize of its place (house rule), or nothing when it did not finish
// (`me`: whose result, by racer id: a co-op member's own pod; the party's by default)
// How long after the winner the others may still come in (twice as long for beasts)
const graceOf = (race: Race) => RACE.grace * (race.racers.some((rc) => rc.kind === "beast") ? 2 : 1);
export function raceResult(race: Race, prizes: number[] = RACE_PRIZES, me?: number): { place: number; credits: number; note: string } {
  const order = raceOrder(race);
  const isMe = (racer: Racer) => (me === undefined ? racer.party : racer.id === me);
  const place = order.findIndex(isMe) + 1;
  const mine = race.racers.find(isMe)!;
  const time = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
  const hull = `hull ${mine.hull} of ${mine.hullMax}`;
  if (mine.finish === null) return { place: race.racers.length, credits: 0, note: `you did not finish the race (${mine.wrecked ? (mine.kind === "beast" ? "your mount could run no further" : "out with no hull") : race.first !== null ? "the winner was home " + graceOf(race) + " s before you" : "out of time"}; ${hull}; house rule)` };
  return { place, credits: prizes[place - 1] ?? 0, note: `${place}${["st", "nd", "rd"][place - 1] ?? "th"} of ${race.racers.length} in ${time(mine.finish)} over ${race.laps} lap${race.laps === 1 ? "" : "s"}, ${hull}` };
}
// What a podrace pays the party (house rules, "Pod racing"): the purse of its place (POD.prizes; nothing if it did not finish), and a bet
// on a pilot to win (`podOdds` in pitbets.ts), the stake and its winnings paid back when that pilot won. The entry fee and the pod's hire
// (the book's Racing activity) were paid when the party entered.
export function podResult(race: Race, bet?: { on: string; stake: number; pays: number }, me?: number): { place: number; purse: number; winnings: number; winner: string; note: string } {
  const { place, credits, note } = raceResult(race, POD.prizes, me);
  const first = raceOrder(race)[0];
  const winner = first?.finish !== null ? ((me === undefined ? first.party : first.id === me) ? "You" : first.party ? "the party's pilot" : first.name) : "";
  const won = !!bet && bet.stake > 0 && winner === bet.on;
  const winnings = won ? Math.floor(bet!.stake * bet!.pays) : 0;
  const betNote = bet && bet.stake > 0 ? (won ? `; your ${bet.stake} cr on ${bet.on === "You" ? "yourself" : bet.on} paid ${winnings} cr` : `; your ${bet.stake} cr on ${bet.on === "You" ? "yourself" : bet.on} is lost`) : "";
  return { place, purse: credits, winnings, winner, note: `${note}${credits ? `: a purse of ${credits} cr` : ""}${betNote} (house rules)` };
}

// ---- On the road (2026-10-26; the user: "procedural attacks against hunted players (empire (depending on alignment), pirates, enemy
// factions) while travelling on speeders between planet settlement locations - extend the existing speeder race mechanic to speeder
// travel"). All house rules (the books give no encounters on the road): a trip in the party's own speeder between settlements may be
// ambushed (`roadAmbush`); the party runs for it (a chase: the race's course and driving, one lap to safety, the riders after it
// shoot and ram, and the party fires back) or stands and fights (the fight of the combat engine, with the riders' stat blocks:
// `roadAmbushers`). A chase lost (the speeder wrecked) is the fight, with the riders still mounted.
export const CHASE = {
  // A rider's blaster: the reach (m), the seconds between shots, the chance to hit at point blank (less with distance), the hull a hit costs
  range: 55, every: 2.4, hit: 0.27, damage: 1,
  // The party's: reach, seconds between shots, the cone it is aimed in (radians off the nose, or off the tail when it fires back over its
  // shoulder at a rider behind it, at `back` of the chance), chance, damage
  partyRange: 75, partyEvery: 0.5, cone: 0.35, back: 0.35, partyHit: 0.5, partyDamage: 2,
  // A crewmate's gun while the party drives (seconds between shots, chance), and how much steadier the party's aim is at the gun than at the wheel
  mate: { every: 1.3, hit: 0.3 }, gunner: 1.25,
  // A friend riding along with their own blaster (co-op): slower and lighter than the craft's gun
  rider: { every: 0.8, hit: 0.42, damage: 1 },
  // A craft shot about loses speed: the share of its speed left at half its hull, and at a quarter
  worn: [0.93, 0.85],
  // Where the riders start behind the party (m) and how much faster than a plain racer they drive
  behind: 70, pace: 1.1,
};
// How much of its speed a craft in a fight on the road still has: its engine suffers as its hull does (a beast's wind is its own, not an engine)
export const wear = (race: Race, rc: Pick<Racer, "hull" | "hullMax" | "kind">) =>
  !(race.chase || race.convoy) || rc.kind === "beast" ? 1 : rc.hull <= rc.hullMax / 4 ? CHASE.worn[1] : rc.hull <= rc.hullMax / 2 ? CHASE.worn[0] : 1;
const chaseRoll = (race: Race) => {
  const c = race.chase!;
  c.seed = (Math.imul(c.seed, 1664525) + 1013904223) >>> 0;
  return c.seed / 4294967296;
};
// A rider's driving: the race's line, held level with the party (alongside it to shoot, onto it to ram), boost to catch up
function chaseInput(rc: Racer, track: RaceTrack, race: Race, h: number): RaceInput {
  const me = race.racers.find((r) => r.party)!;
  const n = track.points.length;
  const gap = ((((me.at - rc.at) % n) + n) % n) * track.step;
  const behind = gap < track.length / 2 ? gap : gap - track.length;
  const yaw = track.yaws[me.at];
  const lat = -(me.craft.p[0] - track.points[me.at][0]) * Math.sin(yaw) + (me.craft.p[2] - track.points[me.at][2]) * Math.cos(yaw);
  rc.home = within(behind < 20 && behind > -4 ? lat : lat + (rc.id % 2 ? 3 : -3), -5, 5);
  const input = rivalInput(rc, track, race, h);
  // Far behind: boost; close: hold the party's pace (off the throttle when faster); past it: drop back, never to a stop
  const u = rc.craft.speed;
  const pace = Math.max(12, me.craft.speed);
  if (behind > 25) input.boost = rc.boost > 0.1;
  else if (behind > -6) {
    input.boost = false;
    if (u > pace + (behind > 8 ? 4 : 0)) input.throttle = -1;
  } else {
    input.boost = false;
    if (u > pace * 0.75) input.throttle = -1;
  }
  return input;
}
const bearing = (from: Racer, to: Vec3) => Math.abs(angleWrap(Math.atan2(to[2] - from.craft.p[2], to[0] - from.craft.p[0]) - from.craft.yaw));
const flatDist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
function knockOut(race: Race, rc: Racer, by: string) {
  rc.wrecked = true;
  rc.boosting = false;
  race.events.push({ kind: "wreck", p: rc.craft.p, by: rc.id, power: 0 });
  race.log.push(rc.party ? `Your ${rc.kind === "beast" ? "mount" : "speeder"} is shot out from under you by ${by}` : `You shoot down ${rc.name}`);
}
// The blasters of a chase: each rider fires at the party when it is near and ahead of it; the party fires (Fire held) at the rider nearest
// its nose
function chaseFire(race: Race, input: RaceInput, h: number) {
  const me = race.racers.find((r) => r.party)!;
  if (me.wrecked || me.finish !== null) return;
  for (const rc of race.racers) {
    if (!rc.hostile || rc.wrecked) continue;
    rc.reload = (rc.reload ?? 0) - h;
    const d = flatDist(rc.craft.p, me.craft.p);
    if (rc.reload > 0 || d > CHASE.range || bearing(rc, me.craft.p) > 0.6) continue;
    rc.reload = CHASE.every * (0.8 + chaseRoll(race) * 0.5);
    const hit = chaseRoll(race) < CHASE.hit * (1 - (d / CHASE.range) * 0.5);
    const to: Vec3 = hit ? [me.craft.p[0], me.craft.p[1] + 0.6, me.craft.p[2]] : [me.craft.p[0] + (chaseRoll(race) - 0.5) * 6, me.craft.p[1] + 1 + chaseRoll(race) * 2, me.craft.p[2] + (chaseRoll(race) - 0.5) * 6];
    race.events.push({ kind: "shot", p: [rc.craft.p[0], rc.craft.p[1] + 0.8, rc.craft.p[2]], to, by: rc.id, power: hit ? 1 : 0 });
    if (!hit) continue;
    me.hull = Math.max(0, me.hull - CHASE.damage);
    race.log.push(`${rc.name} hits you (${CHASE.damage} hull)`);
    if (me.hull <= 0) return knockOut(race, me, rc.name);
  }
  me.reload = (me.reload ?? 0) - h;
  const reach = race.racers.filter((rc) => rc.hostile && !rc.wrecked && flatDist(rc.craft.p, me.craft.p) <= CHASE.partyRange).sort((a, b) => flatDist(a.craft.p, me.craft.p) - flatDist(b.craft.p, me.craft.p));
  const from: Vec3 = [me.craft.p[0], me.craft.p[1] + 0.8, me.craft.p[2]];
  // The crewmate at the gun while the party drives: the nearest rider in reach, in any direction, at a worse chance than the party's own aim
  if (input.aim !== undefined) me.gun = { yaw: input.aim, pitch: input.pitch ?? 0 };
  if (race.mate && !input.auto) {
    race.mateReload = (race.mateReload ?? 1.5) - h;
    const near = reach[0];
    if (near) me.gun = { yaw: angleWrap(Math.atan2(near.craft.p[2] - me.craft.p[2], near.craft.p[0] - me.craft.p[0]) - me.craft.yaw), pitch: 0 };
    if (near && race.mateReload <= 0) {
      race.mateReload = CHASE.mate.every * (0.8 + chaseRoll(race) * 0.5);
      const d = flatDist(near.craft.p, me.craft.p);
      const hit = chaseRoll(race) < CHASE.mate.hit * (1 - (d / CHASE.partyRange) * 0.5);
      race.events.push({ kind: "shot", p: from, to: hit ? [near.craft.p[0], near.craft.p[1] + 0.5, near.craft.p[2]] : [near.craft.p[0] + (chaseRoll(race) - 0.5) * 5, near.craft.p[1] + 1, near.craft.p[2] + (chaseRoll(race) - 0.5) * 5], by: me.id, power: hit ? 1 : 0 });
      if (hit) {
        near.hull = Math.max(0, near.hull - CHASE.partyDamage);
        if (near.hull <= 0) knockOut(race, near, race.mate.name);
      }
    }
  }
  for (const friend of input.riders ?? []) {
    const waits = (race.riderReload ??= {});
    waits[friend.id] = Math.max(0, (waits[friend.id] ?? 0) - h);
    if (!friend.fire || waits[friend.id] > 0) continue;
    waits[friend.id] = CHASE.rider.every;
    const yaw = me.craft.yaw + friend.aim;
    const at = reach.find((rc) => Math.abs(angleWrap(Math.atan2(rc.craft.p[2] - me.craft.p[2], rc.craft.p[0] - me.craft.p[0]) - yaw)) <= CHASE.cone * 1.4);
    const hit = !!at && chaseRoll(race) < CHASE.rider.hit;
    race.events.push({ kind: "shot", p: from, to: at ? [at.craft.p[0], at.craft.p[1] + (hit ? 0.5 : 1.6), at.craft.p[2]] : [from[0] + Math.cos(yaw) * CHASE.partyRange, from[1], from[2] + Math.sin(yaw) * CHASE.partyRange], by: me.id, power: hit ? 1 : 0 });
    if (!hit) continue;
    at!.hull = Math.max(0, at!.hull - CHASE.rider.damage);
    if (at!.hull <= 0) knockOut(race, at!, "your party");
  }
  if (!input.fire || me.reload > 0) return;
  me.reload = CHASE.partyEvery;
  // At the gun (a crewmate drives): the blaster points where `aim` says, round the whole circle, with a steadier hand than a driver's
  const gunner = input.aim !== undefined;
  const aimYaw = me.craft.yaw + (input.aim ?? 0);
  const off = (rc: Racer) => Math.abs(angleWrap(Math.atan2(rc.craft.p[2] - me.craft.p[2], rc.craft.p[0] - me.craft.p[0]) - aimYaw));
  const ahead = gunner ? reach.find((rc) => off(rc) <= CHASE.cone * 1.4) : reach.find((rc) => bearing(me, rc.craft.p) <= CHASE.cone);
  const target = ahead ?? (gunner ? undefined : reach.find((rc) => bearing(me, rc.craft.p) >= Math.PI - CHASE.cone * 2));
  if (!target) {
    race.events.push({ kind: "shot", p: from, to: [from[0] + Math.cos(aimYaw) * CHASE.partyRange, from[1], from[2] + Math.sin(aimYaw) * CHASE.partyRange], by: me.id, power: 0 });
    return;
  }
  const hit = chaseRoll(race) < CHASE.partyHit * (gunner ? CHASE.gunner : ahead ? 1 : CHASE.back);
  race.events.push({ kind: "shot", p: from, to: [target.craft.p[0], target.craft.p[1] + 0.5, target.craft.p[2]], by: me.id, power: hit ? 1 : 0 });
  if (!hit) return;
  target.hull = Math.max(0, target.hull - CHASE.partyDamage);
  if (target.hull <= 0) knockOut(race, target, "you");
}
// A chase: the party at the start line of a one-lap course (the last stretch to safety), the riders after it some way behind
export function chaseStart(track: RaceTrack, seed: number, model: string, riders: { name: string; model: string }[], who: string): Race {
  const race = raceStart(track, seed, model, []);
  const n = track.points.length;
  race.racers.push(
    ...riders.map((r, i): Racer => {
      const at = (n - Math.round((7 + CHASE.behind + Math.floor(i / 2) * 9) / track.step)) % n;
      const yaw = track.yaws[at];
      const lat = i % 2 === 0 ? -3.4 : 3.4;
      const [px, pz] = [track.points[at][0] - Math.sin(yaw) * lat, track.points[at][2] + Math.cos(yaw) * lat];
      const kind = speederKind(r.model);
      return {
        id: i + 1, name: r.name, party: false, model: r.model, kind, pace: CHASE.pace + (i % 3) * 0.015, daring: 0,
        craft: { p: [px, groundAt(track, px, pz) + RACE.hover, pz], yaw, pitch: 0, speed: 0 }, v: [0, 0, 0], spin: 0, bank: 0,
        boost: 1, boosting: false, rest: 0, air: false, rough: false, onTrail: false, gates: 0, toGate: 0, hull: SPEEDER_BODY[kind].hull, hullMax: SPEEDER_BODY[kind].hull, finish: null, wrecked: false,
        lane: lat, home: lat, at, tat: 0, trail: -1, stuck: 0, off: 0, backing: 0, ghost: 0, hostile: true, reload: 2 + i * 0.7,
      };
    }),
  );
  return { ...race, chase: { who, seed: (seed * 2654435761) >>> 0 || 1 } };
}
// A leg of a road trip (see "The trip"): the party at the start of a road, alone or with riders after it, its crewmate if it has one, and the hull it
// carries from the legs before
export function roadStart(track: RaceTrack, seed: number, model: string, o: { riders?: { name: string; model: string }[]; who?: string; mate?: { name: string; pace: number }; hull?: number; block?: { who: string; model: string } } = {}): Race {
  const race = o.riders?.length ? chaseStart(track, seed, model, o.riders, o.who ?? "riders") : raceStart(track, seed, model, []);
  const me = race.racers.find((rc) => rc.party)!;
  if (o.hull !== undefined) me.hull = within(Math.round(o.hull), 1, me.hullMax);
  const site = track.road?.block;
  // The speeders kept at the roadside, with nobody on them yet (the guards ride them after a party that breaks through, if the block's do)
  if (site?.chase) {
    const model = o.block?.model ?? "Speederbike";
    site.rigs.forEach((rig, i) => {
      const kind = speederKind(model);
      const at = nearestPoint(track.points, rig.x, rig.z, 0, track.points.length, true);
      race.racers.push({
        id: race.racers.length, name: `${o.block?.who ?? "Guard"} ${i + 1}`, party: false, model, kind, pace: CHASE.pace + (i % 3) * 0.015, daring: 0,
        craft: { p: [rig.x, groundAt(track, rig.x, rig.z) + RACE.hover, rig.z], yaw: rig.yaw, pitch: 0, speed: 0 }, v: [0, 0, 0], spin: 0, bank: 0,
        boost: 1, boosting: false, rest: 0, air: false, rough: false, onTrail: false, gates: 0, toGate: 0, hull: SPEEDER_BODY[kind].hull, hullMax: SPEEDER_BODY[kind].hull, finish: null, wrecked: false,
        lane: 0, home: 0, at, tat: 0, trail: -1, stuck: 0, off: 0, backing: 0, ghost: 9999, idle: true,
      });
    });
  }
  return { ...race, block: site ? { state: "ahead", who: o.block?.who } : undefined, mate: o.mate, guards: site ? site.guards.map((_, i) => ({ reload: 1.2 + i * 0.55, gone: false })) : undefined };
}
// The roadblock's guards fire at a party that crashes through (rams the barrier, or comes at it too fast to stop). If this block's do, the two
// at the speeders get on them and ride after the party as a chase (the idle speeders come alive where they stand)
function blockGuards(race: Race, track: RaceTrack, h: number) {
  const site = track.road?.block;
  const me = race.racers.find((r) => r.party);
  if (!site || !race.guards || !race.block || !me || me.wrecked || me.finish !== null) return;
  const state = race.block.state;
  const ahead = site.at - roadAt(track, me);
  const crashing = state === "run" || state === "ran" || (state === "ahead" && ahead < 45 && ahead > -10 && me.craft.speed > 12);
  if (!crashing) return;
  if (!race.chase) race.chase = { who: race.block.who ?? "the guards", seed: (track.seed * 2654435761) >>> 0 || 1 };
  if (site.chase && !race.block.mounted && (state === "run" || state === "ran")) {
    race.block.mounted = true;
    let k = 0;
    for (const rc of race.racers) {
      if (!rc.idle) continue;
      rc.idle = false;
      rc.hostile = true;
      rc.ghost = 0;
      rc.reload = 2.2 + k++ * 0.7;
    }
    race.guards[0].gone = true;
    race.guards[1].gone = true;
    race.log.push(`The ${race.block.who ?? "guards"} board their speeders`);
  }
  race.guards.forEach((g, i) => {
    if (g.gone) return;
    g.reload -= h;
    const post = site.guards[i];
    const d = Math.hypot(post.x - me.craft.p[0], post.z - me.craft.p[2]);
    if (g.reload > 0 || d > 70) return;
    g.reload = 1.3 * (0.8 + chaseRoll(race) * 0.5);
    const hit = chaseRoll(race) < 0.3 * (1 - (d / 70) * 0.5);
    const from: Vec3 = [post.x, groundAt(track, post.x, post.z) + 1.4, post.z];
    const to: Vec3 = hit ? [me.craft.p[0], me.craft.p[1] + 0.6, me.craft.p[2]] : [me.craft.p[0] + (chaseRoll(race) - 0.5) * 6, me.craft.p[1] + 1 + chaseRoll(race) * 2, me.craft.p[2] + (chaseRoll(race) - 0.5) * 6];
    race.events.push({ kind: "shot", p: from, to, by: -2, power: hit ? 1 : 0 });
    if (!hit) return;
    me.hull = Math.max(0, me.hull - CHASE.damage);
    race.log.push(`A guard hits you (${CHASE.damage} hull)`);
    if (me.hull <= 0) knockOut(race, me, "the guards");
  });
}
// What the party does at the roadblock it is stopped at: the barrier is opened (its crates cleared away), or it runs at it
export function settleBlock(race: Race, track: RaceTrack, how: "open" | "run"): Race {
  const blk = track.road?.block;
  if (!blk || race.block?.state !== "stopped") return race;
  return { ...race, block: { state: how }, broken: how === "open" ? [...race.broken, ...blk.props.filter((id) => !race.broken.includes(id))] : race.broken, log: [...race.log, how === "open" ? "The barrier is opened" : "You gun it at the barrier"] };
}
// How a chase ended: through to safety, the riders all down, or caught (the speeder wrecked, or the time run out); who is still after the party
export function chaseResult(race: Race): { outcome: "escaped" | "beaten" | "caught"; left: string[]; note: string } {
  const me = race.racers.find((r) => r.party)!;
  const riders = race.racers.filter((r) => r.hostile);
  const left = riders.filter((r) => !r.wrecked).map((r) => r.name);
  const down = riders.length - left.length;
  const outcome = riders.every((r) => r.wrecked) && !me.wrecked ? "beaten" : me.finish !== null ? "escaped" : "caught";
  const hull = `hull ${me.hull} of ${me.hullMax}`;
  const note =
    outcome === "beaten" ? `every rider of the ${race.chase?.who ?? "ambush"} shot down (${hull})` :
    outcome === "escaped" ? `you got away from the ${race.chase?.who ?? "ambush"}${down ? `, ${down} of them shot down` : ""} (${hull})` :
    `the ${race.chase?.who ?? "ambush"} caught you${me.wrecked ? ": your speeder is wrecked" : ""}; ${left.length} close in`;
  return { outcome, left, note: `${note} (house rule)` };
}

// Whether a trip in the party's own speeder is ambushed, and by whom (seeded: the same trip at the same minute rolls the same). The
// chance grows where there is less law; the authority's patrols hunt the party when it is wanted, or for its alignment (an Imperial
// authority, the Empire or the First Order, hunts the light-sided; the Republic the dark-sided); pirates work the lawless roads; else the
// world's antagonist sends riders.
export interface RoadAmbush { by: "patrol" | "pirates" | "faction"; who: string; why: string; model: string }
// (`always`: a test build's switch, every trip ambushed)
export function roadAmbush(world: World, toId: string, o: { alignment?: string; wanted?: boolean; seed: number; always?: boolean }): RoadAmbush | null {
  const era = eraOf(world);
  const law = lawAt(world, toId);
  const light = /light/i.test(o.alignment ?? "");
  const dark = /dark/i.test(o.alignment ?? "");
  const imperial = /empire|first order/i.test(era.authority);
  const hunted = (imperial && light) || (!imperial && dark);
  const r = createRandom(o.seed);
  const chance = Math.min(0.6, 0.06 + 0.05 * (3 - law) + (hunted && law >= 1 ? 0.12 : 0) + (o.wanted ? 0.3 : 0));
  if (!r.chance(chance) && !o.always) return null;
  if ((o.wanted || hunted) && law >= 1 && r.chance(0.7)) {
    return { by: "patrol", who: `${era.authority} patrol`, model: "Speederbike", why: o.wanted ? "you are wanted" : `the ${era.authority} hunts the ${light ? "light" : "dark"}-sided (house rule: by alignment)` };
  }
  if (law <= 1 && r.chance(0.6)) return { by: "pirates", who: "swoop gang", model: "Swoop bike", why: "the roads out here are lawless" };
  return { by: "faction", who: `${world.antagonist} riders`, model: "Speederbike", why: `${world.antagonist} is hostile to you` };
}
// The riders of an ambush as people to fight: troopers of a patrol or of an army (a scout trooper each; leading them a shore trooper, a
// mounted trooper from the party's 5th level, a captain from its 9th), a gang's otherwise
export function roadAmbushers(monsters: Sw5eMonster[], equipment: Sw5eEquipment[], ambush: RoadAmbush, level: number, seed: string): Occupant[] {
  const military = ambush.by === "patrol" || /empire|first order|imperial|republic|separatist|federation/i.test(ambush.who);
  if (!military) {
    return makeGang(monsters, equipment, level, seed).map((o, i) => ({ ...o, name: i === 0 ? `Leader of the ${ambush.who}` : `Rider ${String.fromCharCode(64 + i)}` }));
  }
  const byId = new Map(monsters.map((m) => [m.id, m]));
  const leader = byId.get(level >= 9 ? "trooper-captain" : level >= 5 ? "trooper-mounted" : "trooper-shore");
  const rider = byId.get("trooper-scout");
  if (!leader || !rider) return [];
  const count = Math.max(2, Math.min(4, 2 + Math.floor((level - 1) / 4)));
  return [
    { ...statBlockOccupant(leader, equipment, `road-${seed}-lead`, 1, "patrol leader", "hostile"), name: "Patrol leader", species: undefined },
    ...Array.from({ length: count }, (_, i) => ({ ...statBlockOccupant(rider, equipment, `road-${seed}-${i + 1}`, 1, "scout trooper", "hostile"), name: `Scout trooper ${String.fromCharCode(65 + i)}`, species: undefined })),
  ];
}


// ---- The convoy (2026-10-30; the user: "a minigame for the reverse of the dogfight 'attacking a convoy' where players are piloting the convoy
// vehicles (and firing turrets mounted on the convoy vehicles at the attacking ships), and being attacked by ships (there should also be bot
// controlled ships to defend the convoy)"). HOUSE RULES (the books give no real-time fight). A convoy of haulers drives a road (the trip's
// course, `raceCourse` with a road) at a steady pace, the party's own craft riding with it; fighters and bombers of the world's antagonist come
// at it in waves and fighters of the convoy's side fly cover. The party drives (its crewmate at its gun, if it has one) or takes its gun and
// leaves the wheel to its crewmate or to the convoy's droid pilot, who keeps it in the column; the gun turns all round and up into the sky. Each
// hauler's turret is manned and fires at the nearest raider in reach. Won when the haulers left get to the end of the road (or the sky is
// clear of raiders and every wave has come); lost when every hauler is destroyed or the party's craft is. Pays for each hauler through and
// each raider shot down.
export const CONVOY = {
  // The convoy's pace (m/s) and the road between its vehicles (m); a hauler's hull
  pace: 24, gap: 28, haulerHull: 30,
  // Raiders and the convoy's own fighters: hull, speed (m/s), turn (rad/s), reach of the guns (m), seconds between shots, the cone they fire
  // in (radians off the nose), the chance of a hit at point blank (less with distance) and its damage
  fighter: { hull: 8, speed: 62, turn: 1.2, range: 180, every: 0.3, cone: 0.28, hit: 0.45, damage: 2 },
  bomber: { hull: 18, speed: 44, turn: 0.75, bombs: 3, hit: 0.6, damage: 7, splash: 3, blast: 12 },
  escort: { hull: 10, speed: 66, turn: 1.35, range: 220, every: 0.4, cone: 0.14, hit: 0.16, damage: 2 },
  // A hauler's turret (and a crewmate's at the party's gun): reach, seconds between shots, chance, damage, how fast it turns (rad/s)
  turret: { range: 300, every: 0.7, hit: 0.07, damage: 2, turn: 2.4 },
  // The party's own hand at the gun: reach, seconds between shots, the cone a target counts as in the sights, chance, damage
  party: { range: 420, every: 0.2, cone: 0.05, hit: 0.6, damage: 2 },
  // How low a ship flies over the ground, and how high it comes in
  floor: 14, height: 75,
  pay: { hauler: 150, downed: 60 },
};
export interface Flyer {
  id: number; side: "raider" | "escort"; kind: "fighter" | "bomber"; name: string;
  p: Vec3; yaw: number; pitch: number; speed: number; hull: number; hullMax: number;
  // Seconds to the next shot; the racer (or, for an escort, the raider) it goes for; what it is doing and for how long; where it heads
  reload: number; target: number; state: "approach" | "attack" | "break"; timer: number; goal: Vec3;
  wrecked: boolean; bombs: number;
}
// The air over a convoy: the ships, the waves still to come (`at`: the share of the road the party has driven), whose ships they are
export interface ConvoyAir { flyers: Flyer[]; waves: { at: number; fighters: number; bombers: number }[]; wave: number; who: string; ally: string; seed: number; downed: number; nextId: number }
const convoyRoll = (air: ConvoyAir) => {
  air.seed = (Math.imul(air.seed, 1664525) + 1013904223) >>> 0;
  return air.seed / 4294967296;
};
const dirOf = (yaw: number, pitch: number): Vec3 => [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)];
const offAngle = (dir: Vec3, from: Vec3, to: Vec3) => {
  const d: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const len = Math.hypot(d[0], d[1], d[2]) || 1;
  return Math.acos(within((dir[0] * d[0] + dir[1] * d[1] + dir[2] * d[2]) / len, -1, 1));
};
const dist3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// The gates a racer set down at track point `at` has already gone through (none on the grid behind the start line)
const gatesBehind = (track: RaceTrack, at: number) => {
  const s = at * track.step;
  const along = s > track.length - 80 ? s - track.length : s;
  return along < 0 ? 0 : track.gates.filter((g) => g.s <= along).length;
};
// The convoy: the party's craft at the back of a column of haulers on the road, the convoy's fighters over it and the first wave of raiders to come
export function convoyStart(track: RaceTrack, seed: number, model: string, o: { haulers?: number; hauler?: string; level?: number; who?: string; ally?: string } = {}): Race {
  const race = raceStart(track, seed, model, []);
  const n = track.points.length;
  const me = race.racers.find((rc) => rc.party)!;
  me.convoy = true;
  const count = within(o.haulers ?? 3, 1, 6);
  const haulerModel = o.hauler ?? "Landspeeder";
  for (let k = 0; k < count; k++) {
    const at = (me.at + Math.round((CONVOY.gap * (k + 1)) / track.step)) % n;
    const yaw = track.yaws[at];
    const lat = k % 2 ? -2.2 : 2.2;
    const [px, pz] = [track.points[at][0] - Math.sin(yaw) * lat, track.points[at][2] + Math.cos(yaw) * lat];
    const kind = speederKind(haulerModel);
    race.racers.push({
      id: race.racers.length, name: `Hauler ${k + 1}`, party: false, model: haulerModel, kind, pace: CONVOY.pace / RACE.drive, daring: 0,
      craft: { p: [px, groundAt(track, px, pz) + RACE.hover, pz], yaw, pitch: 0, speed: CONVOY.pace * 0.6 }, v: [Math.cos(yaw) * CONVOY.pace * 0.6, 0, Math.sin(yaw) * CONVOY.pace * 0.6], spin: 0, bank: 0,
      boost: 0, boosting: false, rest: 0, air: false, rough: false, onTrail: false, gates: gatesBehind(track, at), toGate: 0, hull: CONVOY.haulerHull, hullMax: CONVOY.haulerHull, finish: null, wrecked: false,
      lane: lat, home: lat, at, tat: 0, trail: -1, stuck: 0, off: 0, backing: 0, ghost: 0, convoy: true, cargo: true, reload: 1 + k * 0.3, gun: { yaw: 0, pitch: 0.3 },
    });
  }
  const level = o.level ?? 1;
  const air: ConvoyAir = {
    flyers: [], wave: 0, who: o.who ?? "raiders", ally: o.ally ?? "the convoy's escort", seed: (seed * 2654435761) >>> 0 || 1, downed: 0, nextId: 100,
    waves: [
      { at: 0, fighters: 3 + Math.floor(level / 4), bombers: level >= 4 ? 1 : 0 },
      { at: 0.35, fighters: 3 + Math.floor(level / 5), bombers: level >= 8 ? 2 : 1 },
      { at: 0.7, fighters: 2 + Math.floor(level / 4), bombers: level >= 11 ? 2 : level >= 3 ? 1 : 0 },
    ],
  };
  // The convoy's fighters, over the column
  for (let i = 0; i < 2; i++) {
    const at = me.craft.p;
    air.flyers.push({ id: air.nextId++, side: "escort", kind: "fighter", name: `${air.ally} ${i + 1}`, p: [at[0] - Math.cos(me.craft.yaw) * 60, at[1] + 55 + i * 12, at[2] - Math.sin(me.craft.yaw) * 60 + (i ? 20 : -20)], yaw: me.craft.yaw, pitch: 0, speed: CONVOY.escort.speed, hull: CONVOY.escort.hull, hullMax: CONVOY.escort.hull, reload: 1, target: -1, state: "approach", timer: 0, goal: [0, 0, 0], wrecked: false, bombs: 0 });
  }
  return { ...race, limit: Math.max(race.limit, (track.road?.finish ?? 2000) / CONVOY.pace * 2.2 + 60), convoy: air };
}
// A wave of raiders comes in ahead of the column, high, spread across the road
function convoyWave(race: Race, track: RaceTrack, air: ConvoyAir) {
  const wave = air.waves[air.wave++];
  const lead = race.racers.filter((rc) => rc.convoy && !rc.wrecked).sort((a, b) => roadAt(track, b) - roadAt(track, a))[0];
  if (!wave || !lead) return;
  const n = track.points.length;
  const at = (lead.at + Math.round(650 / track.step)) % n;
  const [cx, , cz] = track.points[at];
  const total = wave.fighters + wave.bombers;
  for (let i = 0; i < total; i++) {
    const side = (i - (total - 1) / 2) * 45;
    const yaw = track.yaws[at] + Math.PI;
    const p: Vec3 = [cx - Math.sin(yaw) * side, groundAt(track, cx, cz) + CONVOY.height + 50 + (i % 2) * 25, cz + Math.cos(yaw) * side];
    const bomber = i >= wave.fighters;
    const st = bomber ? CONVOY.bomber : CONVOY.fighter;
    air.flyers.push({ id: air.nextId++, side: "raider", kind: bomber ? "bomber" : "fighter", name: `${air.who} ${bomber ? "bomber" : "fighter"}`, p, yaw, pitch: -0.1, speed: st.speed, hull: st.hull, hullMax: st.hull, reload: 1.5 + convoyRoll(air), target: -1, state: "attack", timer: 0, goal: p, wrecked: false, bombs: bomber ? CONVOY.bomber.bombs : 0 });
  }
  race.log.push(air.wave === 1 ? `${air.who} ships ahead: they come for the convoy` : `More ${air.who} ships come in`);
}
// Flown toward a point at the ship's own speed, turning as fast as it can, never lower than the floor over the ground
function flyToward(f: Flyer, track: RaceTrack, to: Vec3, turn: number, h: number) {
  const [dx, dy, dz] = [to[0] - f.p[0], to[1] - f.p[1], to[2] - f.p[2]];
  f.yaw += within(angleWrap(Math.atan2(dz, dx) - f.yaw), -turn * h, turn * h);
  f.pitch += within(within(Math.atan2(dy, Math.hypot(dx, dz)), -0.55, 0.55) - f.pitch, -turn * h * 0.8, turn * h * 0.8);
  const d = dirOf(f.yaw, f.pitch);
  f.p = [f.p[0] + d[0] * f.speed * h, f.p[1] + d[1] * f.speed * h, f.p[2] + d[2] * f.speed * h];
  const floor = groundAt(track, f.p[0], f.p[2]) + CONVOY.floor;
  if (f.p[1] < floor) {
    f.p[1] = floor;
    f.pitch = Math.max(f.pitch, 0.15);
  }
}
function downFlyer(race: Race, air: ConvoyAir, f: Flyer, by: string) {
  f.wrecked = true;
  race.events.push({ kind: "wreck", p: [...f.p] as Vec3, by: f.id, power: 0 }, { kind: "mine", p: [...f.p] as Vec3, by: f.id, power: 10 });
  if (f.side === "raider") air.downed++;
  race.log.push(f.side === "raider" ? `${by} ${by === "You" ? "shoot" : "shoots"} down a ${f.kind === "bomber" ? "bomber" : "raider"}` : `${f.name} is shot down`);
}
function hitVehicle(race: Race, rc: Racer, damage: number, by: string) {
  if (rc.wrecked || rc.finish !== null) return;
  rc.hull = Math.max(0, rc.hull - damage);
  if (rc.party) race.log.push(`${by} hits you (${damage} hull)`);
  if (rc.hull > 0) return;
  rc.wrecked = true;
  rc.boosting = false;
  race.events.push({ kind: "wreck", p: rc.craft.p, by: rc.id, power: 0 }, { kind: "mine", p: rc.craft.p, by: rc.id, power: 10 });
  race.log.push(rc.party ? `Your craft is shot out from under you by ${by}` : `${rc.name} is destroyed`);
}
// A gun on a vehicle, turned toward the nearest raider in reach and fired once it bears (a hauler's turret; the crewmate at the party's gun)
function turretFire(race: Race, air: ConvoyAir, rc: Racer, h: number, who: string) {
  const g = { ...(rc.gun ?? { yaw: 0, pitch: 0.3 }) };
  rc.gun = g;
  rc.reload = (rc.reload ?? 1) - h;
  const from: Vec3 = [rc.craft.p[0], rc.craft.p[1] + 1.6, rc.craft.p[2]];
  const target = air.flyers.filter((f) => f.side === "raider" && !f.wrecked && dist3(f.p, from) < CONVOY.turret.range).sort((a, b) => dist3(a.p, from) - dist3(b.p, from))[0];
  const want = target ? { yaw: angleWrap(Math.atan2(target.p[2] - from[2], target.p[0] - from[0]) - rc.craft.yaw), pitch: Math.atan2(target.p[1] - from[1], Math.hypot(target.p[0] - from[0], target.p[2] - from[2])) } : { yaw: 0, pitch: 0.3 };
  const step = CONVOY.turret.turn * h;
  g.yaw = angleWrap(g.yaw + within(angleWrap(want.yaw - g.yaw), -step, step));
  g.pitch += within(want.pitch - g.pitch, -step, step);
  if (!target || rc.reload > 0 || Math.abs(angleWrap(want.yaw - g.yaw)) > 0.12 || Math.abs(want.pitch - g.pitch) > 0.12) return;
  rc.reload = CONVOY.turret.every * (0.8 + convoyRoll(air) * 0.5);
  const d = dist3(target.p, from);
  const hit = convoyRoll(air) < CONVOY.turret.hit * (1 - (d / CONVOY.turret.range) * 0.6);
  race.events.push({ kind: "shot", p: from, to: hit ? [...target.p] as Vec3 : [target.p[0] + (convoyRoll(air) - 0.5) * 14, target.p[1] + (convoyRoll(air) - 0.5) * 10, target.p[2] + (convoyRoll(air) - 0.5) * 14], by: rc.id, power: hit ? 1 : 0, side: "us" });
  if (!hit) return;
  target.hull -= CONVOY.turret.damage;
  if (target.hull <= 0) downFlyer(race, air, target, who);
}
// One tick of the air over the convoy: the waves, each ship's flying and firing, the turrets, the party's gun
function convoyTick(race: Race, track: RaceTrack, input: RaceInput, h: number) {
  const air = race.convoy!;
  const me = race.racers.find((rc) => rc.party)!;
  const column = race.racers.filter((rc) => rc.convoy && !rc.wrecked && rc.finish === null);
  const raiders = air.flyers.filter((f) => f.side === "raider" && !f.wrecked);
  const share = Math.max(0, roadAt(track, me)) / (track.road?.finish ?? 1);
  // The next wave: the first a few seconds in, the others where the road says, or as soon as the sky is clear of the last
  const next = air.waves[air.wave];
  if (next && race.t > 3 && (share >= next.at || (!raiders.length && air.wave > 0 && race.t > 12))) convoyWave(race, track, air);
  const fwd = (rc: Racer): Vec3 => [Math.cos(rc.craft.yaw), 0, Math.sin(rc.craft.yaw)];
  for (const f of air.flyers) {
    if (f.wrecked) continue;
    f.reload -= h;
    f.timer += h;
    if (f.side === "escort") {
      // The convoy's fighters go for the nearest raider and fire when it is in their sights; with none, they fly ahead of the column
      const foe = raiders.filter((r) => !r.wrecked).sort((a, b) => dist3(a.p, f.p) - dist3(b.p, f.p))[0];
      if (foe) {
        const lead: Vec3 = (() => { const d = dirOf(foe.yaw, foe.pitch); const t = dist3(foe.p, f.p) / 300; return [foe.p[0] + d[0] * foe.speed * t, foe.p[1] + d[1] * foe.speed * t, foe.p[2] + d[2] * foe.speed * t]; })();
        flyToward(f, track, lead, CONVOY.escort.turn, h);
        const d = dist3(foe.p, f.p);
        if (f.reload <= 0 && d < CONVOY.escort.range && offAngle(dirOf(f.yaw, f.pitch), f.p, lead) < CONVOY.escort.cone) {
          f.reload = CONVOY.escort.every * (0.8 + convoyRoll(air) * 0.5);
          const hit = convoyRoll(air) < CONVOY.escort.hit * (1 - (d / CONVOY.escort.range) * 0.5);
          race.events.push({ kind: "shot", p: [...f.p] as Vec3, to: hit ? [...foe.p] as Vec3 : [foe.p[0] + (convoyRoll(air) - 0.5) * 16, foe.p[1] + (convoyRoll(air) - 0.5) * 10, foe.p[2] + (convoyRoll(air) - 0.5) * 16], by: f.id, power: hit ? 1 : 0, side: "us" });
          if (hit) {
            foe.hull -= CONVOY.escort.damage;
            if (foe.hull <= 0) downFlyer(race, air, foe, f.name);
          }
        }
      } else {
        const lead = column.sort((a, b) => roadAt(track, b) - roadAt(track, a))[0] ?? me;
        const fw = fwd(lead);
        flyToward(f, track, [lead.craft.p[0] + fw[0] * 140 + Math.sin(race.t * 0.4 + f.id) * 60, lead.craft.p[1] + CONVOY.height, lead.craft.p[2] + fw[2] * 140 + Math.cos(race.t * 0.4 + f.id) * 60], CONVOY.escort.turn * 0.6, h);
      }
      continue;
    }
    // A raider: picks a vehicle of the column (a bomber a hauler), comes round ahead of it, makes its run and breaks away high
    let target = race.racers[f.target];
    if (!target || target.wrecked || target.finish !== null || !target.convoy) {
      const pool = f.kind === "bomber" ? column.filter((rc) => rc.cargo) : column;
      target = (pool.length ? pool : column)[Math.floor(convoyRoll(air) * Math.max(1, (pool.length ? pool : column).length))];
      if (!target) {
        flyToward(f, track, [f.p[0] + Math.cos(f.yaw) * 100, f.p[1] + 20, f.p[2] + Math.sin(f.yaw) * 100], 0.5, h);
        continue;
      }
      f.target = race.racers.indexOf(target);
    }
    const tp = target.craft.p;
    if (f.state === "approach") {
      const fw = fwd(target);
      const side = f.id % 2 ? 1 : -1;
      f.goal = [tp[0] + fw[0] * 280 - fw[2] * 90 * side, groundAt(track, tp[0], tp[2]) + CONVOY.height, tp[2] + fw[2] * 280 + fw[0] * 90 * side];
      flyToward(f, track, f.goal, (f.kind === "bomber" ? CONVOY.bomber : CONVOY.fighter).turn, h);
      if (Math.hypot(f.goal[0] - f.p[0], f.goal[2] - f.p[2]) < 80 || f.timer > 14) { f.state = "attack"; f.timer = 0; }
    } else if (f.state === "attack") {
      const aim: Vec3 = [tp[0] + target.v[0] * 0.6, tp[1] + (f.kind === "bomber" ? 42 : 1), tp[2] + target.v[2] * 0.6];
      flyToward(f, track, aim, (f.kind === "bomber" ? CONVOY.bomber : CONVOY.fighter).turn, h);
      const d = dist3(f.p, tp);
      if (f.kind === "fighter") {
        if (f.reload <= 0 && d < CONVOY.fighter.range && offAngle(dirOf(f.yaw, f.pitch), f.p, tp) < CONVOY.fighter.cone) {
          f.reload = CONVOY.fighter.every * (0.8 + convoyRoll(air) * 0.5);
          const hit = convoyRoll(air) < CONVOY.fighter.hit * (1 - (d / CONVOY.fighter.range) * 0.5);
          race.events.push({ kind: "shot", p: [...f.p] as Vec3, to: hit ? [tp[0], tp[1] + 0.6, tp[2]] : [tp[0] + (convoyRoll(air) - 0.5) * 8, tp[1] + convoyRoll(air) * 2, tp[2] + (convoyRoll(air) - 0.5) * 8], by: f.id, power: hit ? 1 : 0, side: "them" });
          if (hit) hitVehicle(race, target, CONVOY.fighter.damage, `a ${air.who} fighter`);
        }
        if (d < 30 || offAngle(dirOf(f.yaw, 0), f.p, tp) > 1.6) { f.state = "break"; f.timer = 0; }
      } else {
        // A bomber lets a bomb go over its hauler: it lands on it, or near, and the blast hurts whatever is close
        if (f.bombs > 0 && Math.hypot(tp[0] - f.p[0], tp[2] - f.p[2]) < 9) {
          f.bombs--;
          const hit = convoyRoll(air) < CONVOY.bomber.hit;
          const at: Vec3 = hit ? [tp[0], tp[1], tp[2]] : [tp[0] + (convoyRoll(air) - 0.5) * 24, groundAt(track, tp[0], tp[2]), tp[2] + (convoyRoll(air) - 0.5) * 24];
          race.events.push({ kind: "mine", p: at, by: f.id, power: 12 });
          race.log.push(`A bomb falls on the column`);
          if (hit) hitVehicle(race, target, CONVOY.bomber.damage, `a ${air.who} bomber`);
          for (const rc of column) if (rc !== target && Math.hypot(rc.craft.p[0] - at[0], rc.craft.p[2] - at[2]) < CONVOY.bomber.blast) hitVehicle(race, rc, CONVOY.bomber.splash, "a bomb's blast");
          f.state = "break";
          f.timer = 0;
        } else if (f.timer > 18) { f.state = "break"; f.timer = 0; }
      }
    } else {
      // Breaking away: on and up, then round for another run
      if (f.timer < 0.05) f.goal = [f.p[0] + Math.cos(f.yaw) * 320, groundAt(track, f.p[0], f.p[2]) + CONVOY.height + 60, f.p[2] + Math.sin(f.yaw) * 320];
      flyToward(f, track, f.goal, (f.kind === "bomber" ? CONVOY.bomber : CONVOY.fighter).turn, h);
      if (f.timer > 4.5) { f.state = "approach"; f.timer = 0; f.target = -1; }
    }
    // A fighter fires at the convoy's own fighters too when one crosses its nose
    if (f.kind === "fighter" && f.reload <= 0) {
      const esc = air.flyers.find((e) => e.side === "escort" && !e.wrecked && dist3(e.p, f.p) < 140 && offAngle(dirOf(f.yaw, f.pitch), f.p, e.p) < CONVOY.fighter.cone);
      if (esc) {
        f.reload = CONVOY.fighter.every * 1.5;
        const hit = convoyRoll(air) < 0.25;
        race.events.push({ kind: "shot", p: [...f.p] as Vec3, to: [...esc.p] as Vec3, by: f.id, power: hit ? 1 : 0, side: "them" });
        if (hit) {
          esc.hull -= CONVOY.fighter.damage;
          if (esc.hull <= 0) downFlyer(race, air, esc, f.name);
        }
      }
    }
  }
  // The haulers' turrets
  for (const rc of column) if (rc.cargo) turretFire(race, air, rc, h, rc.name);
  if (me.wrecked) return;
  // The party's gun: aimed by the party at it (`aim` and `pitch`), else by the crewmate while the party drives
  if (input.aim === undefined) {
    if (race.mate && !input.auto) turretFire(race, air, me, h, race.mate.name);
    return;
  }
  me.gun = { yaw: input.aim, pitch: input.pitch ?? 0 };
  me.reload = (me.reload ?? 0) - h;
  if (!input.fire || me.reload > 0) return;
  me.reload = CONVOY.party.every;
  const from: Vec3 = [me.craft.p[0], me.craft.p[1] + 1.6, me.craft.p[2]];
  const dir = dirOf(me.craft.yaw + input.aim, input.pitch ?? 0);
  const inSights = raiders.filter((f) => !f.wrecked && dist3(f.p, from) < CONVOY.party.range).map((f) => ({ f, off: offAngle(dir, from, f.p), d: dist3(f.p, from) })).filter((x) => x.off < CONVOY.party.cone + 6 / x.d).sort((a, b) => a.off - b.off)[0];
  if (!inSights) {
    race.events.push({ kind: "shot", p: from, to: [from[0] + dir[0] * 300, from[1] + dir[1] * 300, from[2] + dir[2] * 300], by: me.id, power: 0, side: "us" });
    return;
  }
  const hit = convoyRoll(air) < CONVOY.party.hit * (1 - (inSights.d / CONVOY.party.range) * 0.5);
  race.events.push({ kind: "shot", p: from, to: hit ? [...inSights.f.p] as Vec3 : [inSights.f.p[0] + dir[2] * 6, inSights.f.p[1] + 3, inSights.f.p[2] - dir[0] * 6], by: me.id, power: hit ? 1 : 0, side: "us" });
  if (!hit) return;
  inSights.f.hull -= CONVOY.party.damage;
  if (inSights.f.hull <= 0) downFlyer(race, air, inSights.f, "You");
}
// Whether the convoy is over: the party's craft down, every hauler down or through, or the sky clear with every wave come
export function convoyOver(race: Race): boolean {
  const air = race.convoy;
  if (!air) return false;
  const me = race.racers.find((rc) => rc.party)!;
  const haulers = race.racers.filter((rc) => rc.cargo);
  if (me.wrecked || haulers.every((rc) => rc.wrecked) || haulers.every((rc) => rc.wrecked || rc.finish !== null)) return true;
  return air.wave >= air.waves.length && air.flyers.every((f) => f.side !== "raider" || f.wrecked) && race.t > 5;
}
// How a convoy ended and what it pays (house rule): each hauler that got through (or was safe under a clear sky), each raider shot down
export function convoyResult(race: Race): { outcome: "through" | "lost" | "wrecked"; through: number; lost: number; downed: number; credits: number; note: string } {
  const air = race.convoy!;
  const me = race.racers.find((rc) => rc.party)!;
  const haulers = race.racers.filter((rc) => rc.cargo);
  const lost = haulers.filter((rc) => rc.wrecked).length;
  const through = haulers.length - lost;
  const outcome = me.wrecked ? "wrecked" : through > 0 ? "through" : "lost";
  const credits = (outcome === "wrecked" ? 0 : through * CONVOY.pay.hauler) + air.downed * CONVOY.pay.downed;
  const note = `${through} of ${haulers.length} haulers ${outcome === "lost" ? "left" : "through"}, ${air.downed} ${air.who} ship${air.downed === 1 ? "" : "s"} shot down, hull ${me.hull} of ${me.hullMax}${me.wrecked ? " (your craft was shot down: no pay for the cargo)" : ""} (house rule)`;
  return { outcome, through: outcome === "wrecked" ? 0 : through, lost, downed: air.downed, credits, note };
}

