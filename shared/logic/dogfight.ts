// ---------------------------------------------------------------------------------------------
// Dogfight (HOUSE RULES; the books give no real-time fight, so this is the starship fight of
// Starships of the Galaxy played in seconds instead of rounds, and sized by the book's own ship sizes).
//
// Every ship in the arena is a `Vessel` wrapped round a `ShipCombatant`: its hull, shields, armor and
// weapons are the ship sheet's (`shipSheet`), its damage goes through the same `shipDamage` as the
// turn-based fight, and its ordnance is the ammunition the sheet counts (a Small missile launcher
// holds 4, an assault launcher on a Huge ship 8 or 24, a bomb deployer 4, a bomb layer 8). What the
// arena adds is size:
//   Tiny to Medium   fighters and small craft. They fly fast and turn hard; a foe's pilot holds back
//                    (`foePace`) so that the party's craft can get onto it. Hull and shields from the sheet.
//   Large            a corvette or cruiser: slow, with turrets and point defense, still shielded by its sheet.
//   Huge, Gargantuan the capital ships. They crawl. Their shields are generators on the hull: while any
//                    stands the hull takes no damage at all; shoot them out first. Their turrets
//                    (batteries and point defense) can be shot out too but need not be. A carrier's
//                    hangar bays launch fighters until the bays are destroyed.
//   Station          bigger than any ship and not moving. Its generators gate its hull as a capital ship's
//                    do and its hangars launch fighters, but its armor cannot be broken from outside
//                    (the hull stops at `STATION.floor` of its worth). It is destroyed from within: with
//                    the generators down the port opens, and a craft small enough flies in, down the
//                    tunnel and into the reactor chamber, puts ordnance into the core and flies out up the
//                    exhaust shaft before it goes (tunnel.ts, and the race's rules for the run).
// In the air of a planet (2026-10-26, the user: "in-atmosphere flying and air battles (defend settlement against bombing raids, conduct bombing
// raids against settlements, protect/destroy ground vehicles)"): the same fight over the ground of a world. The ground is y = 0 and cannot
// be flown through (a craft that strikes it takes damage by how fast it came down); bombs fall under the world's pull; a ceiling stands
// where the air thins. Buildings, flak turrets and ground vehicles are vessels with a `ground` role (they do not fly): a settlement's
// buildings to be defended from bombers or bombed, a convoy to be escorted or struck.
// The foes' numbers (damage, rates of fire, accuracy) are labelled house rules below; the bot in
// tests/ships/dogfight.test.ts plays the fight to keep them honest.
// ---------------------------------------------------------------------------------------------
import { bookRole, SHIP_SIZE_ORDER, shipSheet, type ShipSheet, type ShipWeapon } from "./starships";
import { createRandom } from "./worldModel";
import { headingOf, type Vec3 } from "./trafficAndFlight";
import { terrainFor, terrainHeight, terrainGradient, type LevelDisc, type LevelRoad, type Terrain } from "./terrain";
import { shipCombatant, type ShipCombatant } from "./shipFight";
import { type Craft } from "./index";
import type { Clearance, Tunnel } from "./tunnel";
import shipData from "../data/sw5e/ships.json";

export type { Vec3, Craft };
export type ArenaClass = "Tiny" | "Small" | "Medium" | "Large" | "Huge" | "Gargantuan" | "Station";
export const ARENA_CLASSES = [...SHIP_SIZE_ORDER, "Station"] as ArenaClass[];
export const classIndex = (cls: ArenaClass) => ARENA_CLASSES.indexOf(cls);
// A capital ship (shielded by generators) or bigger
export const isCapital = (cls: ArenaClass) => classIndex(cls) >= classIndex("Huge");

// ---- Vectors (x ahead, y up, z to starboard when yaw and pitch are 0, as the flight model has them)
export const vadd = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vsub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vmul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const vdot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vcross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vlen = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const vdist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const vnorm = (a: Vec3): Vec3 => {
  const l = vlen(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// A craft's axes in the world: ahead, up and to starboard
export interface Frame { f: Vec3; u: Vec3; r: Vec3 }
export function frameOf(yaw: number, pitch: number, roll = 0): Frame {
  const f = headingOf(yaw, pitch);
  const r0 = vnorm([-f[2], 0, f[0]]);
  const u0 = vcross(r0, f);
  if (!roll) return { f, r: r0, u: u0 };
  // Rolled to starboard (positive) the top of the craft tips toward its right
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  return { f, r: vadd(vmul(r0, c), vmul(u0, -s)), u: vadd(vmul(u0, c), vmul(r0, s)) };
}
// A point of a vessel's own frame (x ahead, y up, z starboard) in the world, and a world point in the vessel's frame
export function toWorld(at: { p: Vec3; yaw: number; pitch: number }, local: Vec3, roll = 0): Vec3 {
  const { f, u, r } = frameOf(at.yaw, at.pitch, roll);
  return [at.p[0] + f[0] * local[0] + u[0] * local[1] + r[0] * local[2], at.p[1] + f[1] * local[0] + u[1] * local[1] + r[1] * local[2], at.p[2] + f[2] * local[0] + u[2] * local[1] + r[2] * local[2]];
}
export function toLocal(at: { p: Vec3; yaw: number; pitch: number }, world: Vec3, roll = 0): Vec3 {
  const { f, u, r } = frameOf(at.yaw, at.pitch, roll);
  const d = vsub(world, at.p);
  return [vdot(d, f), vdot(d, u), vdot(d, r)];
}
// A craft's yaw to starboard (`dyaw`, about its own up) and then pitch up (`dpitch`, about its own starboard), both small angles, and the
// angles read back from the new axes. Turned like this the nose goes the way the stick says in any attitude: raising the heading's angles
// instead turns a craft that is pointing up at the sky about the vertical, which spins the view about the nose and barely moves it sideways,
// and stops it at a limit. Nothing is turned about the nose, so the roll is the pilot's (it changes a little only as it must when the nose
// swings round a rolled craft's frame).
export function turned(yaw: number, pitch: number, roll: number, dyaw: number, dpitch: number): { yaw: number; pitch: number; roll: number } {
  if (!dyaw && !dpitch) return { yaw, pitch, roll };
  const { f, u, r } = frameOf(yaw, pitch, roll);
  const [cy, sy, cp, sp] = [Math.cos(dyaw), Math.sin(dyaw), Math.cos(dpitch), Math.sin(dpitch)];
  const f1 = vadd(vmul(f, cy), vmul(r, sy));
  const f2 = vnorm(vadd(vmul(f1, cp), vmul(u, sp)));
  const u2 = vsub(vmul(u, cp), vmul(f1, sp));
  const pitch2 = Math.asin(clamp(f2[1], -1, 1));
  const yaw2 = Math.hypot(f2[0], f2[2]) > 1e-9 ? Math.atan2(f2[2], f2[0]) : yaw;
  const level = frameOf(yaw2, pitch2);
  return { yaw: yaw2, pitch: pitch2, roll: Math.atan2(vdot(u2, level.r), vdot(u2, level.u)) };
}

// ---- The arena's scale (house rules)
export const ARENA = {
  tick: 1 / 60,
  // A tabletop round is six seconds: shields regenerate their rate in that time, once they have not been hit for `shieldWait`
  round: 6,
  shieldWait: 3,
  // Metres of arena for each foot of a weapon's range, held between these
  feet: 0.08,
  rangeMin: 140,
  rangeMax: 520,
  // Metres a second for each foot a round the sheet gives as speed (350 ft a round: 70 m/s)
  speed: 0.2,
  // The party's craft: the cruise throttle at 0, the aim assist (radians off the nose, besides the target's own size), the
  // chance of a shot on target to hit, and the pitch limit
  cruise: 0.4,
  assist: 0.3,
  aimParty: 0.9,
  pitchLimit: 1.2,
  // Rates of fire in seconds: guns, turret batteries, point defense, a launcher's interval, a bomb's
  gun: 0.6,
  battery: 4,
  pd: 0.5,
  launch: 1.2,
  drop: 0.9,
  // The party's shield recharges slowly (house rule): it waits `partyWait` seconds without a hit, then takes back this share of the
  // sheet's rate (a foe's shield takes back all of it after `shieldWait`). A ship with no shield fitted is lent one for the sortie, this
  // share of its hull points strong.
  partyWait: 5,
  partyRegen: 0.3,
  lentShield: 0.75,
  // The throttle is a setting that holds: W and S move it by `throttleRate` of its range a second, a notch of the wheel by `dialStep`. The
  // craft rolls at its turn rate times `roll` (held between the two); the mouse and the pad never roll it, only A and D do.
  throttleRate: 0.5,
  dialStep: 0.1,
  roll: 1.4,
  rollMin: 0.8,
  rollMax: 3,
  // The roll is a turning speed that eases to what the keys ask for (seconds to take up the difference): let go, it dies away in a moment and
  // the craft stays where it is turned
  rollEase: 0.12,
  // Aimed with the mouse's cursor (the guns follow it, so the cone it picks a target from is small: it is as exact as a pointer), the pick of
  // what is under the cursor is this many radians wide, besides the target's own size
  cursorAssist: 0.05,
  // A part chosen as the target is aimed at from this wide a cone round the nose (the cone for any other part is a share of `assist`)
  subAssist: 0.8,
  // How far from the craft the parts of a ship can be chosen as the target
  subRange: 900,
  // Foes: the chance of a shot on target hitting is the sheet's (d20 + attack against AC) times this, and their fire is slowed
  aimFoe: 0.3,
  foeReload: 3.2,
  // The edge of the arena, in metres from where the fight began: past it the craft is called back and, a few seconds on, has fled
  bound: 3400,
  fleeAfter: 8,
  // Ramming: damage by speed at the impact (a hull strike at 40 m/s is about 14), the speed below which a scrape costs nothing
  rammed: 0.25,
  graze: 16,
  limit: 150,
};

// What each size of ship is in the arena: its length in metres, the semi-axes of the ellipsoid its hull is hit and rammed as,
// the share of the sheet's speed it keeps (the larger the slower: a Huge ship crawls and a Gargantuan one barely moves), how well
// it turns, the share of its speed a foe's pilot holds back, and what shooting it down pays (house rule)
export interface ClassSpec { length: number; half: Vec3; pace: number; turn: number; foePace: number; foeTurn: number; bounty: number }
export const CLASSES: Record<ArenaClass, ClassSpec> = {
  Tiny: { length: 5, half: [2.6, 1.4, 2.4], pace: 1, turn: 0.7, foePace: 0.45, foeTurn: 0.4, bounty: 100 },
  Small: { length: 12, half: [6, 2.4, 5.4], pace: 1, turn: 0.6, foePace: 0.45, foeTurn: 0.37, bounty: 250 },
  Medium: { length: 32, half: [16, 5, 11], pace: 0.9, turn: 0.5, foePace: 0.6, foeTurn: 0.5, bounty: 500 },
  Large: { length: 96, half: [48, 10, 15], pace: 0.5, turn: 0.3, foePace: 1, foeTurn: 1, bounty: 1200 },
  Huge: { length: 340, half: [170, 30, 60], pace: 0.1, turn: 0.12, foePace: 1, foeTurn: 1, bounty: 3000 },
  Gargantuan: { length: 860, half: [430, 70, 130], pace: 0.04, turn: 0.06, foePace: 1, foeTurn: 1, bounty: 6000 },
  Station: { length: 1900, half: [950, 950, 950], pace: 0, turn: 0.012, foePace: 1, foeTurn: 1, bounty: 12000 },
};
// The station: its hull stops at `floor` of its worth under fire from outside; the reactor core's health; the seconds to spare when the core goes (on top of the
// time the way out takes at three quarters of the craft's top speed); the biggest craft that fits the port is Medium
export const STATION = { floor: 0.4, reactor: 30, escape: 6, port: "Medium" as ArenaClass };

// ---- Parts: what stands on a capital ship's hull. Each has hit points of its own.
export type PartKind = "generator" | "battery" | "pd" | "hangar" | "port";
export interface Part {
  id: number;
  kind: PartKind;
  // Its place in the vessel's frame (x ahead, y up, z to starboard), the radius it is hit as, and its health
  at: Vec3;
  r: number;
  hp: number;
  hpMax: number;
  alive: boolean;
  // The turret's reload, and which sheet weapon it fires (a hangar: the bay's launch timer)
  wait: number;
  weapon: number;
  // A hangar's complement still aboard, and a port's door (0 shut to 1 open)
  stock: number;
  open: number;
}

// ---- A gun: one of the sheet's weapons, with the arena's range, rate of fire and what is left of its ammunition
export type GunKind = "laser" | "battery" | "pd" | "missile" | "torpedo" | "rocket" | "bomb";
export interface Gun {
  i: number;
  name: string;
  cat: ShipWeapon["category"];
  kind: GunKind;
  dice: string;
  type: string;
  range: number;
  reload: number;
  wait: number;
  ammo: number;
  ammoMax: number;
  radius: number;
  ionizing: boolean;
  // To hit, and to damage (from weapon systems and enhanced ship weapons), and whether damage dice of 1 and 2 are rolled again
  bonus: number;
  plus: number;
  reroll: boolean;
  turret: boolean;
  // The saving throw DC of a warhead that the book fixes (a bomb's 15); else the shooter's own
  dc: number | null;
}

export interface Bay { part: number; stock: number }
// A vessel on the ground (in the air of a planet): a building, a flak turret, or a ground vehicle that drives along a route (its points, the
// leg it is on, and whether it has got to the end)
export type GroundKind = "building" | "flak" | "vehicle";
export interface GroundRole { kind: GroundKind; target?: boolean; route?: Vec3[]; leg?: number; arrived?: boolean }
// The air of a planet: the land (for the scene), the pull (bombs fall at 9.8 m/s² times it), the ceiling, the goal, and the count of what the
// party has to save or destroy, lost, got through; `why` says how a failed fight was lost
// `land`: the ground (2026-11-10, shared/logic/terrain.ts): the biome's own hills and mountains from the fight's seed, level under a settlement and along
// the convoy's road (a pad and a road are where they are built, not where the hills let them be)
export interface AirLand { biome: string; seed: number; discs: LevelDisc[]; roads: LevelRoad[] }
export interface AirField { biome: string; g: number; ceiling: number; goal: "defend" | "raid" | "escort" | "strike"; total: number; lost: number; arrived: number; why: string; land: AirLand }
// The ground of an air fight: 9.6 km across, the relief a little more than a world's land has at a settlement's scale (a fighter should have
// ridges to fly along and valleys to hide in), the rim eased down so that the plain beyond joins it
export const airTerrain = (land: AirLand): Terrain => terrainFor({ seed: land.seed, biome: land.biome, size: 9600, n: 257, scale: 2.4, erosion: "light", rim: 0.07 }, { discs: land.discs, roads: land.roads });
// The height of the ground at a point (0 where the fight is not in the air of a planet)
export const airGround = (s: { air: AirField | null }, x: number, z: number): number => (s.air ? terrainHeight(airTerrain(s.air.land), x, z) : 0);
// Which way the ground rises there: the rise a metre, along x and z
export const airGradient = (s: { air: AirField | null }, x: number, z: number): [number, number] => (s.air ? terrainGradient(airTerrain(s.air.land), x, z) : [0, 0]);
export const AIR = {
  gravity: 9.8,
  ceiling: 1300,
  // A craft that strikes the ground: no harm below this speed into it, and damage by the speed above it
  graze: 6,
  crash: 0.6,
  // Foes keep above this height, and bombers make their runs at this one
  floor: 45,
  bombRun: 140,
  // A bomb in the air lives this long; a building's, a flak turret's and a vehicle's hull points (house rules)
  bombLife: 14,
  hull: { building: 50, flak: 30, vehicle: 40 } as Record<GroundKind, number>,
  // How fast a convoy drives (m/s)
  convoy: 14,
};
export interface Vessel {
  id: number;
  side: "party" | "foe";
  name: string;
  cls: ArenaClass;
  role: string;
  owner: string;
  imperial: boolean;
  c: ShipCombatant;
  p: Vec3;
  yaw: number;
  pitch: number;
  // A foe's roll is its lean into a turn; the party's is the roll the pilot has put on the craft
  roll: number;
  // The party's rolling speed (radians a second, to the right positive)
  rollVel: number;
  speed: number;
  top: number;
  turn: number;
  accel: number;
  half: Vec3;
  volume: HullVolume;
  reach: number;
  ac: number;
  guns: Gun[];
  parts: Part[];
  // Seconds since it was hit (shields regenerate after a wait)
  calm: number;
  // The carrier that launched it
  home: number | null;
  // How a foe flies: which side it slants to, how long it breaks off, what it is hunting, a missile's reload, the evasive timer
  ai: { side: 1 | -1; breakUntil: number; fire: number; missile: number; jink: number };
  // Seconds of explosion left once its hull is gone; 0 while it flies
  dying: number;
  // What it pays when it goes down
  bounty: number;
  // On the ground (in the air of a planet): what it is
  ground?: GroundRole;
  // The world's ship it stands for (StartOptions.foes)
  ref?: string;
}

// ---- Shots in the air: a turret's bolt, a missile or torpedo, a rocket, a bomb
export interface Projectile {
  id: number;
  kind: "bolt" | "missile" | "torpedo" | "rocket" | "bomb";
  by: number;
  side: "party" | "foe";
  p: Vec3;
  v: Vec3;
  life: number;
  dice: string;
  type: string;
  radius: number;
  // Homing: the vessel and part it chases (part -1: the hull), how fast it turns, how close it fuses
  target: number | null;
  part: number;
  turn: number;
  fuse: number;
  // Damage added to its dice, and whether dice of 1 and 2 are rolled again
  bonus: number;
  reroll?: boolean;
  dc: number | null;
  // Seconds since it left the rail (a bomb arms after a moment)
  armed: number;
  // The weapon that fired it (for the scene: a turbolaser's bolt is drawn as one)
  gun?: string;
}

// Something that happened in the last step, for the scene: a shot fired, a hit, a blast, a shield taking a hit, a launch
// (`gun` and `type`: the weapon fired and its damage, `vessel` the one that fired and `target` the one aimed at, for the scene to draw the
// shot as that weapon's, and to the ship it hit: 2026-12-06)
export interface Shot { from: Vec3; to: Vec3; by: "player" | "foe"; hit: boolean; at: number; heavy?: boolean; gun?: string; type?: string; vessel?: number; target?: number }
export interface Fx { kind: "boom" | "spark" | "shield" | "launch" | "pd" | "wreck" | "port"; p: Vec3; size: number; by?: number }

export type ScenarioId = "skirmish" | "cruiser" | "carrier" | "battleship" | "dreadnought" | "station" | "defend" | "raid" | "escort" | "strike";
// `air`: fought in the air of the planet, over its ground (house rule)
export interface Scenario { id: ScenarioId; name: string; intro: string; limit: number; interior: boolean; tag: string; air?: boolean }
export const SCENARIOS: Scenario[] = [
  { id: "skirmish", name: "Skirmish", tag: "fighters", limit: 120, interior: false, intro: "A patrol of fighters and a bomber close on your craft. Shoot them down; boost to get onto them, and keep the shields up." },
  { id: "cruiser", name: "Cruiser hunt", tag: "Large", limit: 210, interior: false, intro: "A cruiser with its fighter escort. Its batteries are slow and its point defense shoots down missiles: fly in close, and put your ordnance into the hull." },
  { id: "carrier", name: "Carrier strike", tag: "Huge", limit: 330, interior: false, intro: "A carrier crawls through the system, launching fighters while its bays stand. Take out the shield generators, then the hangar bays, then bring the hull down." },
  { id: "battleship", name: "Battleship assault", tag: "Huge", limit: 330, interior: false, intro: "A battleship: all hull and guns. No shot touches the hull while a shield generator stands; the batteries can be left alone, if you can stay clear of them." },
  { id: "dreadnought", name: "Dreadnought", tag: "Gargantuan", limit: 420, interior: false, intro: "The largest ship in the sky: four generators, a forest of turrets and a hangar deck. It barely moves; its fighters do." },
  { id: "station", name: "Station raid", tag: "Station", limit: 480, interior: true, intro: "A battle station. Shoot out its shield generators, find the port, and fly in: down the tunnel, torpedo the reactor core, and out up the shaft before it goes. Its armor will not break from outside." },
  { id: "defend", name: "Air raid: defend the settlement", tag: "in the air", limit: 240, interior: false, air: true, intro: "Bombers and their escort come in low over the settlement. Shoot the bombers down before they are over the buildings: each building lost is pay lost, and half of them lost is the raid won." },
  { id: "raid", name: "Air raid: bomb a settlement", tag: "in the air", limit: 270, interior: false, air: true, intro: "Bomb the marked buildings of a hostile settlement. Bombs fall: release them ahead of the target, on the sight. Flak turrets and fighters defend it; a bomb rack is lent if your ship carries none." },
  { id: "escort", name: "Convoy escort", tag: "in the air", limit: 260, interior: false, air: true, intro: "A convoy of ground vehicles crosses open country to the far side. Keep the fighters and bombers off it until it gets there." },
  { id: "strike", name: "Convoy strike", tag: "in the air", limit: 230, interior: false, air: true, intro: "Destroy a convoy of ground vehicles before it gets away; a flak speeder rides with it and fighters fly cover. A bomb rack is lent if your ship carries none." },
];
export const scenarioOf = (id: string): Scenario => SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];

// A fighter chasing the party's craft down the tunnel: where it is, and how long to its next shot
export interface TunnelFoe { id: number; p: Vec3; yaw: number; pitch: number; hp: number; hpMax: number; wait: number; lag: number }
// The run through a station (tunnel.ts has the geometry): the party's craft in the tunnel's own frame, its boost meter (the
// race's), the centre-line point it is nearest, the gates passed in order, what has gone off or been shot out, the chasers, the core
export interface Interior {
  tunnel: Tunnel;
  craft: Craft;
  boost: number;
  boosting: boolean;
  rest: number;
  near: number;
  where: Clearance["where"];
  gates: number;
  t: number;
  // The core's health, and the seconds left to get out once it is gone (0 until then)
  core: { hp: number; hpMax: number };
  escape: number;
  mines: boolean[];
  turrets: { hp: number; wait: number }[];
  doors: number[];
  pursuers: TunnelFoe[];
  spawned: boolean;
  stuck: number;
  phase: "run" | "escape" | "out" | "lost";
}

// `fire`, `missile` and `bomb` fire a kind of weapon; `trigger` fires the active weapon (the mouse's left button) and `cycle`, a count of
// presses, makes the next weapon the active one (the right button). `retarget` and `pick` are counts of presses too.
// `steer` is yaw (x, to the right) and pitch (y, down) in the craft's own frame, `roll` the roll to starboard, `throttle` the throttle's
// setting being moved up or down while it is held and `dial` a count of notches (the wheel); `subtarget` moves the target on to the next
// part of the locked ship; `god` is the test build's unlimited hull and weapons. `aim` is where the pilot's cursor points, as a ray in the
// world (the camera's place and the way it looks through the cursor): the guns are aimed along it, and without it they are aimed along the
// nose (the reticule).
export interface DogfightInput { steer: { x: number; y: number }; throttle: -1 | 0 | 1; aim?: { o: Vec3; d: Vec3 }; roll?: number; dial?: number; fire?: boolean; missile?: boolean; bomb?: boolean; trigger?: boolean; retarget?: number; subtarget?: number; pick?: number; cycle?: number; god?: boolean; hands?: Record<string, { d: Vec3; fire: boolean }> }

// ---- The crew (HOUSE RULE: the books' crew actions belong to the turn-based ship fight, shipFight.ts). Everyone seated at a gunnery seat works a
// swivel gun that turns all round the ship, with the shot of its battery if it has one and of its first laser if not: a companion at the foe that is
// the target, or the nearest, half as often as the pilot's guns fire; a friend in co-op (`mate`) wherever they point it, as often as the pilot's.
// A gunner adds their own proficiency to the ship's Dexterity. The co-pilot turns the ship a tenth faster, the engineer has the shields coming back
// sooner, the navigator's plots give every gun +1 to hit, and the pilot's own Piloting is worth 2% of the turn a point.
export interface ShipCrew { piloting?: number; gunners?: { name: string; skill: number }[]; copilot?: boolean; engineer?: boolean; navigator?: boolean }
export interface GunPost { id: string; name: string; skill: number; mate: boolean; wait: number; was?: { id: string; name: string; skill: number } }
export const CREW = { seats: 3, slow: 2, copilot: 1.1, piloting: 0.02, engineer: 0.6, navigator: 1 };
const crewPosts = (crew?: ShipCrew): GunPost[] => (crew?.gunners ?? []).slice(0, CREW.seats).map((g, i) => ({ id: `crew${i}`, name: g.name, skill: g.skill, mate: false, wait: i * 0.4 }));
const crewTurn = (crew?: ShipCrew) => (crew?.copilot ? CREW.copilot : 1) * clamp(1 + (crew?.piloting ?? 0) * CREW.piloting, 0.9, 1.25);

export interface Dogfight {
  seed: number;
  scenario: ScenarioId;
  t: number;
  acc: number;
  limit: number;
  // How far from where the fight began the arena reaches (a station's far side must be inside it)
  bound: number;
  vessels: Vessel[];
  shots: Projectile[];
  nextId: number;
  // The party's vessel id, the target locked (a vessel id or null), the count of retarget, ordnance-pick and weapon-cycle presses seen, the
  // ordnance gun chosen, and the active weapon (an index of `weaponSlots`)
  me: number;
  lock: number | null;
  // The part of the locked ship that is the target (-1: the ship, whatever the reticule is on)
  lockPart: number;
  retargetSeen: number;
  subSeen: number;
  pickSeen: number;
  cycleSeen: number;
  sel: number;
  slot: number;
  // The throttle's setting (0 to 1) and the notches of the dial seen; the flares the party can still release (an upgrade); whether the test
  // build's unlimited hull and weapons are on
  throttle: number;
  dialSeen: number;
  flares: number;
  god: boolean;
  // What the reticule is on now (for the scene): a vessel and the part of it (-1: the hull; -2: a turret or the core in the tunnel), how far, where
  aim: { vessel: number; part: number; dist: number; point: Vec3 } | null;
  // Kills by class, parts shot out, the foes at the start and the party's shots and hits
  kills: Record<string, number>;
  partsDown: Record<string, number>;
  // Damage the party's craft took, by what dealt it (laser, pd, bolt, missile, torpedo, rocket, bomb, ram, wall, mine, chaser)
  taken: Record<string, number>;
  foesTotal: number;
  fired: number;
  hits: number;
  bumps: number;
  // Seconds before another collision costs hull (one blow at a time, not one a tick)
  bumpWait: number;
  // What the last step did, for the scene and the HUD
  events: Shot[];
  fx: Fx[];
  said: string[];
  log: string[];
  warnings: { missile: number; outside: number };
  // The sheet launched fighters are built from, the station run once begun, and whether the station's reactor has gone
  fighter: ShipSheet | null;
  interior: Interior | null;
  stationDown: boolean;
  outcome: null | "clear" | "shot-down" | "time" | "fled" | "station" | "lost-in-station" | "failed";
  // In the air of a planet (null in space)
  air: AirField | null;
  over: boolean;
  tier: number;
  // Weapons the party's craft was given because the ship had none fitted, or for the raid (house rules), named for the report
  loaned: string[];
  // Who works the swivel guns, and who else is at a station
  posts: GunPost[];
  crew: ShipCrew;
  // What the player is told before the fight begins
  briefing: string[];
}

// ---- Size, speed and turning from the sheet
export const classOf = (size: string): ArenaClass => (size in CLASSES ? (size as ArenaClass) : "Medium");

export function topSpeed(sheet: ShipSheet, cls: ArenaClass, foe: boolean): number {
  const spec = CLASSES[cls];
  return Math.max(0, sheet.speed * ARENA.speed * spec.pace * (foe ? spec.foePace : 1));
}
// Radians a second: a Small attack fighter (350 ft a round, turning 100) turns at 1.9; the larger the ship, the slower it comes about
export function turnRate(sheet: ShipSheet, cls: ArenaClass, foe: boolean): number {
  const spec = CLASSES[cls];
  const ratio = sheet.speed / Math.max(50, sheet.turning);
  const rate = 0.9 * ratio * spec.turn * (foe ? spec.foeTurn / spec.turn : 1);
  return clamp(rate, cls === "Station" ? 0.004 : 0.02, 2.2);
}

// ---- Guns from the sheet's weapons
export function gunKind(w: ShipWeapon, cls: ArenaClass): GunKind {
  if (w.category === "Quaternary") return "bomb";
  if (w.category === "Tertiary") {
    const n = (w.ammoName ?? w.name).toLowerCase();
    return /torpedo/.test(n) ? "torpedo" : /rocket|cluster/.test(n) ? "rocket" : "missile";
  }
  if (w.category === "Secondary") return "battery";
  return classIndex(cls) >= classIndex("Large") && /point-defense/i.test(w.name) ? "pd" : "laser";
}
export const rangeOf = (w: ShipWeapon) => clamp(Math.round(w.far * ARENA.feet), ARENA.rangeMin, ARENA.rangeMax);
// The bomb a launcher drops in the arena: the heaviest the book lists for its size, the proton bomb (4d10 in a 100-foot burst, 8d10 in a
// 200-foot one on a Huge ship or larger), not the sheet's default bomblets (house rule: the ordnance is chosen for the sortie). A Tiny craft keeps the sheet's.
const PROTON = (shipData as unknown as { ammunition: { quaternary: { name: string; dice?: string; diceHuge?: string; radius?: number; radiusHuge?: number; dc?: number; type?: string }[] } }).ammunition.quaternary.find((b) => b.name === "Proton Bomb");
export function gunsOf(sheet: ShipSheet, cls: ArenaClass): Gun[] {
  return sheet.weapons.map((w, i) => {
    const kind = gunKind(w, cls);
    const heavy = kind === "bomb" && cls !== "Tiny" && PROTON;
    const big = classIndex(cls) >= classIndex("Huge");
    const rapid = Number(w.properties.match(/rapid (\d+)/i)?.[1] ?? 0);
    const base = kind === "laser" ? ARENA.gun : kind === "battery" ? ARENA.battery : kind === "pd" ? ARENA.pd : kind === "bomb" ? ARENA.drop : ARENA.launch;
    const reload = base * (w.heavy ? 1.5 : 1) * (rapid ? 0.75 : 1);
    return {
      i,
      name: w.name,
      cat: w.category,
      kind,
      dice: heavy ? ((big ? PROTON!.diceHuge : PROTON!.dice) ?? w.dice) : w.dice,
      type: heavy ? (PROTON!.type ?? w.damageType) : w.damageType,
      range: kind === "bomb" ? 60 : rangeOf(w),
      reload,
      wait: 0,
      ammo: w.ammo ?? 0,
      ammoMax: w.ammo ?? 0,
      radius: heavy ? clamp(Math.round(((big ? PROTON!.radiusHuge : PROTON!.radius) ?? 100) * 0.4), 18, 90) : w.radius ? clamp(Math.round(w.radius * 0.4), 18, 90) : kind === "rocket" ? 8 : kind === "torpedo" ? 12 : kind === "missile" ? 10 : 0,
      ionizing: w.ionizing,
      bonus: w.attackBonus ?? 0,
      plus: w.damageBonus ?? 0,
      reroll: !!w.rerollLow,
      turret: w.arc === "turret",
      dc: kind === "bomb" ? (heavy ? PROTON!.dc ?? 15 : w.save?.dc ?? 15) : (w.save?.dc ?? null),
    };
  });
}

// A weapon for a ship that has none fitted (the party's ship in the play-through test, or one stripped by a yard): house rule
export function fallbackWeapon(size: string): ShipWeapon {
  const big = SHIP_SIZE_ORDER.indexOf(size) >= SHIP_SIZE_ORDER.indexOf("Large");
  return { name: big ? "Ship's battery" : "Ship's cannon", category: big ? "Secondary" : "Primary", dice: big ? "3d8" : "2d6", damageType: "energy", near: 1200, far: 4800, arc: big ? "turret" : "forward", keen: 0, heavy: false, ionizing: false, properties: "Power (house rule)" };
}
// A bomb rack lent for a raid on the ground (house rule): the sheet's bomb deployer, four bombs
export function bombRack(): ShipWeapon {
  return { name: "Bomb deployer", category: "Quaternary", dice: "4d10", damageType: "energy", near: 0, far: 0, arc: "forward", ammo: 4, ammoName: "Proton bomb", keen: 0, heavy: false, ionizing: false, properties: "Lent for the raid (house rule)", save: { ability: "dexterity", dc: 15 } };
}
export function breachTorpedo(): ShipWeapon {
  return { name: "Breaching torpedo", category: "Tertiary", dice: "4d10", damageType: "energy", near: 1200, far: 4800, arc: "forward", ammo: 2, ammoName: "Breaching torpedo", keen: 0, heavy: true, ionizing: false, properties: "Proton warhead for a reactor (house rule)", save: { ability: "dexterity" } };
}

// ---- Layouts: the shape of a capital ship's hull and where its parts stand. Positions are in the hull's own frame (x ahead, y up, z to
// starboard) from the hull's measures; the scene builds the model from the same numbers, so a turret is where its model is and a shot
// that touches the model touches the hull.
// A big ship (Large and up) has the shape the map draws it with (models.tsx buildShip, 2026-10-26; the user: "the larger ships do not
// match their assets style and shape in the dogfighting mode"): the Empire's, the First Order's and the Sith's a wedge with a smaller
// upper tier and its tower astern, everyone else's a corvette with a hammerhead bow, a slim neck and a block of engines astern. The map
// builds them on 6 by 4 squares; here they are stretched to the class's measures (`CLASSES`).
export type HullStyle = "small" | "corvette" | "wedge" | "station";
export interface HullSpec {
  style: HullStyle;
  length: number;
  beam: number;
  height: number;
  // The deck: the height of the top of the hull along its middle (the hull is centred on its origin), and the tower's place (x, height above the deck)
  deck: number;
  tower: [number, number];
}
// The corvette's three blocks as shares of the half sizes: from `x[0]` to `x[1]` along (-1 the stern, 1 the bow), `y` and `z` their half
// height and half width. The neck is round (a lathe on the map) and tapers: `neck` gives its radius (as a share of the bow block's) along it.
export const CORVETTE = {
  bow: { x: [0.661, 1] as [number, number], y: 0.692, z: 0.923 },
  neck: { x: [-0.356, 0.729] as [number, number], y: 0.646, z: 0.323 },
  engines: { x: [-1, -0.288] as [number, number], y: 1, z: 1 },
  // The neck's radius along it (0 at the stern end, 1 at the bow end), as a share of its widest
  taper: [[0, 1], [0.062, 1], [0.312, 0.81], [0.812, 0.714], [0.938, 0.857], [1, 0.857]] as [number, number][],
};
// The wedge: the lower tier is the whole plan from the keel up to `step` (a share of the half height above the middle), the upper tier
// stands on it from `upper.bow` to `upper.stern` along and `upper.z` wide at the stern; the tower is at `tower` along
export const WEDGE = { step: 0.25, upper: { bow: 0.745, stern: -0.82, z: 0.686 }, tower: -0.527 };
const big = (cls: ArenaClass) => classIndex(cls) >= classIndex("Large") && cls !== "Station";
export function hullSpec(cls: ArenaClass, role: string, imperial = false): HullSpec {
  const [hx, hy, hz] = CLASSES[cls].half;
  const base = { length: hx * 2, beam: hz * 2, height: hy * 2, deck: hy };
  void role;
  if (cls === "Station") return { style: "station", ...base, tower: [0, 0] };
  if (!big(cls)) return { style: "small", ...base, tower: [0, 0] };
  // The wedge's tower is built at the beam's scale (the map's tower stands 0.86 of its squares over the deck, the wedge is 3.5 wide)
  if (imperial) return { style: "wedge", ...base, tower: [hx * WEDGE.tower, ((hz * 2) / 3.5) * 0.86] };
  return { style: "corvette", ...base, deck: hy * CORVETTE.bow.y, tower: [hx * 0.9, 2] };
}
// The corvette's neck: its half height and half width at a place along it (null off the neck)
function neckAt(half: Vec3, x: number): [number, number] | null {
  const [hx, hy, hz] = half;
  const [a, b] = CORVETTE.neck.x;
  const t = (x / hx - a) / (b - a);
  if (t < 0 || t > 1) return null;
  const k = CORVETTE.taper.findIndex((p) => p[0] >= t);
  const [p, q] = [CORVETTE.taper[Math.max(0, k - 1)], CORVETTE.taper[Math.max(0, k)]];
  const share = p[1] + (q[1] - p[1]) * ((t - p[0]) / (q[0] - p[0] || 1));
  return [CORVETTE.neck.y * hy * share, CORVETTE.neck.z * hz * share];
}
// The upper tier of a wedge: its half width at a place along it (0 off it)
const upperHalf = (half: Vec3, x: number) => {
  const { bow, stern, z } = WEDGE.upper;
  const u = x / half[0];
  return u < stern || u > bow ? 0 : z * half[2] * ((bow - u) / (bow - stern));
};
// The top and the bottom of the hull at a point of its plan (x along, z across), for standing parts on it and looking out from its bridge;
// where the point is off the hull, those of the deck nearest it
export function hullSpan(cls: ArenaClass, role: string, imperial: boolean, x: number, z = 0): [number, number] {
  const half = CLASSES[cls].half;
  const [hx, hy, hz] = half;
  const spec = hullSpec(cls, role, imperial);
  if (spec.style === "wedge") return [Math.abs(z) < upperHalf(half, x) ? hy : hy * WEDGE.step, -hy];
  if (spec.style !== "corvette") return [hy, -hy];
  const u = x / hx;
  let top = 0;
  for (const block of [CORVETTE.bow, CORVETTE.engines]) if (u >= block.x[0] && u <= block.x[1] && Math.abs(z) <= block.z * hz) top = Math.max(top, block.y * hy);
  const neck = neckAt(half, x);
  if (neck) top = Math.max(top, neck[0] * Math.sqrt(Math.max(0, 1 - (z / neck[1]) ** 2)));
  return [top || CORVETTE.neck.y * hy * 0.7, -(top || CORVETTE.neck.y * hy * 0.7)];
}

// What a hull occupies: an ellipsoid of the class's half sizes, a convex solid given by planes (n·p <= d) in the hull's frame, or several
// convex solids together (the corvette's blocks). A wedge narrows to the bow.
export interface HullPlane { n: Vec3; d: number }
export type HullVolume = { kind: "ellipsoid" } | { kind: "convex"; planes: HullPlane[] } | { kind: "compound"; parts: HullPlane[][] };
// A box from `lo` to `hi` (corners in the hull's frame) as six planes
const boxPlanes = (lo: Vec3, hi: Vec3): HullPlane[] => [
  { n: [1, 0, 0], d: hi[0] }, { n: [-1, 0, 0], d: -lo[0] }, { n: [0, 1, 0], d: hi[1] }, { n: [0, -1, 0], d: -lo[1] }, { n: [0, 0, 1], d: hi[2] }, { n: [0, 0, -1], d: -lo[2] },
];
export function hullVolume(cls: ArenaClass, role: string, imperial = false): HullVolume {
  const spec = hullSpec(cls, role, imperial);
  const [hx, hy, hz] = CLASSES[cls].half;
  // A plane through two points of the plan (x, z) on the starboard side, facing out; mirrored for port
  const edge = (ax: number, az: number, bx: number, bz: number, side: 1 | -1): HullPlane => {
    const ex = bx - ax;
    const ez = bz - az;
    const l = Math.hypot(ex, ez) || 1;
    // (nz, -nx) is perpendicular to the edge; take the one that points away from the plan's middle
    let nx = ez / l;
    let nz = -ex / l;
    if (nx * ax + nz * az < 0) {
      nx = -nx;
      nz = -nz;
    }
    const n: Vec3 = [nx, 0, nz * side];
    return { n, d: nx * ax + nz * az };
  };
  switch (spec.style) {
    case "wedge":
      return { kind: "convex", planes: [{ n: [0, 1, 0], d: hy }, { n: [0, -1, 0], d: hy }, { n: [-1, 0, 0], d: hx }, edge(hx, 0, -hx, hz, 1), edge(hx, 0, -hx, hz, -1)] };
    case "corvette": {
      const block = (b: { x: [number, number]; y: number; z: number }) => boxPlanes([b.x[0] * hx, -b.y * hy, -b.z * hz], [b.x[1] * hx, b.y * hy, b.z * hz]);
      return { kind: "compound", parts: [block(CORVETTE.bow), block(CORVETTE.neck), block(CORVETTE.engines)] };
    }
    default:
      return { kind: "ellipsoid" };
  }
}
// The width of the hull's deck at a station along its length, for placing turrets on it (a wedge narrows to the bow; a corvette is as wide
// as the block or the neck there)
export function deckHalfWidth(cls: ArenaClass, role: string, x: number, imperial = false): number {
  const spec = hullSpec(cls, role, imperial);
  const half = CLASSES[cls].half;
  const [hx, , hz] = half;
  if (spec.style === "wedge") return Math.max(2, (hz * (hx - x)) / (2 * hx));
  if (spec.style === "corvette") {
    const u = x / hx;
    const block = [CORVETTE.bow, CORVETTE.engines].find((b) => u >= b.x[0] && u <= b.x[1]);
    if (block) return block.z * hz;
    return Math.max(2, neckAt(half, x)?.[1] ?? 2);
  }
  return hz;
}

interface PartSeed { kind: PartKind; at: Vec3; r: number }
// Turrets along the deck in pairs, generators where the map's model has its domes (the wedge's tower) or on the corvette's bow block and astern,
// hangar bays under the hull. Offsets across the hull are shares of the deck's half width where it is, so that a wedge's turrets stand on the
// wedge, and heights are the hull's own there (`hullSpan`), so that a corvette's turrets stand on its neck.
export function partSeeds(cls: ArenaClass, role: string, seed: number, imperial = false): PartSeed[] {
  const rand = createRandom(seed + 31);
  const spec = hullSpec(cls, role, imperial);
  const L = spec.length;
  const carrier = /carrier|tender|mobile|industrial/i.test(role);
  const w = (x: number, share: number) => deckHalfWidth(cls, role, x, imperial) * share;
  const out: PartSeed[] = [];
  // A pair either side of the middle, `lift` over the deck there (under the keel when `keel`)
  const pair = (kind: PartKind, x: number, share: number, r: number, lift = 1, keel = false) => {
    const z = w(x, share);
    const [top, bottom] = hullSpan(cls, role, imperial, x, z);
    const y = keel ? bottom - lift : top + lift;
    out.push({ kind, at: [x, y, z], r }, { kind, at: [x, y, -z], r });
  };
  const one = (kind: PartKind, x: number, r: number, lift = 1, keel = false) => {
    const [top, bottom] = hullSpan(cls, role, imperial, x, 0);
    out.push({ kind, at: [x, keel ? bottom - lift : top + lift, 0], r });
  };
  // The shield generators where the model has its domes: either side of the wedge's tower, on the corvette's bow block
  const domes = (r: number) => {
    if (spec.style === "wedge") {
      const unit = spec.beam / 3.5;
      const [top] = hullSpan(cls, role, imperial, spec.tower[0], 0);
      for (const s of [1, -1]) out.push({ kind: "generator", at: [spec.tower[0], top + unit * 0.73, s * unit * 0.42], r });
    } else pair("generator", spec.tower[0] - L * 0.08, 0.45, r, r * 0.3);
  };
  switch (cls) {
    case "Large": {
      pair("battery", L * 0.12, 0.5, 4.5);
      pair("pd", L * 0.3, 0.4, 3);
      if (rand.chance(0.5)) one("pd", -L * 0.3, 3);
      break;
    }
    case "Huge": {
      domes(9);
      one("generator", -L * 0.38, 8, 4);
      for (let i = 0; i < 3; i++) pair("battery", L * (0.3 - i * 0.12), 0.55 + i * 0.1, 7, 1.5);
      pair("battery", L * 0.05, 0.5, 7, 1.5, true);
      for (let i = 0; i < 4; i++) pair("pd", L * (0.4 - i * 0.2), 0.3 + (i % 2) * 0.35, 4.5);
      if (carrier) {
        one("hangar", L * 0.3, 14, 1, true);
        one("hangar", -L * 0.02, 14, 1, true);
      } else if (rand.chance(0.5)) one("hangar", L * 0.42, 11, 1, true);
      break;
    }
    case "Gargantuan": {
      domes(14);
      pair("generator", spec.tower[0] + L * (spec.style === "wedge" ? 0.2 : -0.62), 0.45, 12, 12);
      for (let i = 0; i < 5; i++) pair("battery", L * (0.38 - i * 0.14), 0.5 + (i % 2) * 0.3, 10, 2);
      for (let i = 0; i < 4; i++) pair("battery", L * (0.3 - i * 0.18), 0.45, 10, 2, true);
      for (let i = 0; i < 6; i++) pair("pd", L * (0.42 - i * 0.15), 0.2 + (i % 3) * 0.28, 6);
      one("hangar", L * 0.32, 20, 2, true);
      one("hangar", -L * 0.1, 20, 2, true);
      break;
    }
    case "Station": {
      const R = L / 2;
      // Four generator towers at mid latitudes, the batteries across the shell (two stand by each generator), bays and the port on the equator
      const on = (lon: number, lat: number, lift = 0): Vec3 => [Math.cos(lat) * Math.cos(lon) * (R + lift), Math.sin(lat) * (R + lift), Math.cos(lat) * Math.sin(lon) * (R + lift)];
      const gens: [number, number][] = [];
      for (let i = 0; i < 4; i++) {
        const lon = (i / 4) * Math.PI * 2 + 0.5 + rand.next() * 0.3;
        const lat = (i % 2 ? 0.55 : -0.5) + rand.next() * 0.1;
        gens.push([lon, lat]);
        out.push({ kind: "generator", at: on(lon, lat, 26), r: 40 });
      }
      for (const [lon, lat] of gens) for (let k = 0; k < 2; k++) out.push({ kind: k ? "pd" : "battery", at: on(lon + (k ? 0.07 : -0.07), lat + 0.04 * (k ? 1 : -1), 8), r: 16 });
      for (let i = 0; i < 12; i++) out.push({ kind: i % 3 === 0 ? "pd" : "battery", at: on(rand.next() * Math.PI * 2, (rand.next() - 0.5) * 2.2, 8), r: 16 });
      for (let i = 0; i < 2; i++) out.push({ kind: "hangar", at: on(Math.PI * (i + 0.5), 0.08, 2), r: 44 });
      // The port: on the equator, on the side the party arrives from
      out.push({ kind: "port", at: on(Math.PI + 0.9, -0.04, 0), r: 60 });
      break;
    }
    default:
      break;
  }
  return out;
}

// A part's health from the ship: generators are worth the shields they replace (spread over the generators), turrets by size
export function buildParts(cls: ArenaClass, role: string, sheet: ShipSheet, seed: number, imperial = false): Part[] {
  const seeds = partSeeds(cls, role, seed, imperial);
  const gens = seeds.filter((s) => s.kind === "generator").length || 1;
  const scale = Math.max(1, sheet.hullMax / 60);
  return seeds.map((s, id) => {
    const hp =
      s.kind === "generator" ? Math.max(12, Math.round((sheet.shieldMax * 0.3) / gens + 5 * scale)) :
      s.kind === "battery" ? Math.round(6 + 4 * scale) :
      s.kind === "pd" ? Math.round(4 + 2 * scale) :
      s.kind === "hangar" ? Math.round(14 + 6 * scale) :
      9999;
    return { id, kind: s.kind, at: s.at, r: s.r, hp, hpMax: hp, alive: true, wait: 1 + (id % 5) * 0.8, weapon: -1, stock: s.kind === "hangar" ? (cls === "Station" ? 12 : cls === "Gargantuan" ? 8 : 6) : 0, open: 0 };
  });
}

// ---- Building a ship for the arena from a sheet
export interface ShipInput { name: string; owner?: string; imperial?: boolean; cls?: ArenaClass }
export function makeVessel(sheet: ShipSheet, input: ShipInput, side: "party" | "foe", at: { p: Vec3; yaw: number; pitch?: number }, seed: number, id: number): Vessel {
  const cls = input.cls ?? classOf(sheet.size);
  const spec = CLASSES[cls];
  const foe = side === "foe";
  const c = shipCombatant(`v${id}`, side, sheet, { x: 0, y: 0, facing: 0 });
  const imperial = input.imperial ?? /empire|imperial|first order|sith/i.test(input.owner ?? "");
  const parts = isCapital(cls) ? buildParts(cls, sheet.role, sheet, seed, imperial) : [];
  // A capital ship's shield is its generators: the sheet's shield pool is theirs, so the hull starts with none of its own
  if (isCapital(cls) && foe) c.shield = 0;
  const guns = gunsOf(sheet, cls);
  // Turrets fire the sheet's weapons: batteries the secondary ones, point defense the primary
  const battery = guns.findIndex((g) => g.kind === "battery");
  const point = guns.findIndex((g) => g.kind === "pd");
  const anyGun = guns.findIndex((g) => g.kind === "laser" || g.kind === "battery");
  for (const p of parts) p.weapon = p.kind === "battery" ? (battery >= 0 ? battery : anyGun) : p.kind === "pd" ? (point >= 0 ? point : anyGun) : -1;
  const top = topSpeed(sheet, cls, foe);
  const reach = Math.max(...spec.half);
  return {
    id,
    side,
    name: sheet.name || input.name,
    cls,
    role: sheet.role,
    owner: input.owner ?? (foe ? "pirates" : "the party"),
    imperial,
    c,
    p: at.p,
    yaw: at.yaw,
    pitch: at.pitch ?? 0,
    roll: 0,
    rollVel: 0,
    speed: cls === "Station" ? 0 : top * (foe ? 0.7 : 0),
    top,
    turn: turnRate(sheet, cls, foe),
    accel: Math.max(0.5, top * 0.5),
    half: spec.half,
    volume: hullVolume(cls, sheet.role, imperial),
    reach,
    ac: sheet.ac,
    guns,
    parts,
    calm: 99,
    home: null,
    ai: { side: id % 2 ? 1 : -1, breakUntil: 0, fire: 1 + (id % 4) * 0.7, missile: 4 + (id % 3) * 3, jink: 0 },
    dying: 0,
    bounty: spec.bounty,
  };
}

// ---- Foes: what each kind of ship carries, from the starship equipment data
export type StarshipRow = Parameters<typeof shipSheet>[1][number];
export type FoeKind = "droid" | "interceptor" | "fighter" | "bomber" | "gunship" | "cruiser" | "carrier" | "battleship" | "warship" | "station" | "flak" | "hauler" | "building";
interface FoeKit { size: string; role: string; cls?: ArenaClass; primary: [RegExp, number]; secondary?: [RegExp, number]; tertiary?: RegExp; quaternary?: RegExp; shield: boolean; armor: string }
const KITS: Record<FoeKind, FoeKit> = {
  droid: { size: "Tiny", role: "Droid", primary: [/^(Light laser cannon|Blaster cannon|Laser cannon)$/, 1], shield: false, armor: "Deflection" },
  // What a carrier or station launches: no shields, no armor, as the canon's drone fighters (house rule)
  interceptor: { size: "Small", role: "Superiority Fighter", primary: [/^(Light laser cannon|Laser cannon|Blaster cannon)$/, 2], shield: false, armor: "Lightweight" },
  fighter: { size: "Small", role: "Attack Fighter", primary: [/^(Laser cannon|Light laser cannon|Assault laser cannon|Twin laser cannon|Blaster cannon)$/, 2], shield: true, armor: "Reinforced" },
  bomber: { size: "Small", role: "Bomber", primary: [/^(Light laser cannon|Laser cannon)$/, 1], tertiary: /^Torpedo launcher$/, quaternary: /^Bomb deployer$/, shield: true, armor: "Deflection" },
  gunship: { size: "Medium", role: "Gunship", primary: [/^(Laser cannon|Twin laser cannon|Assault laser cannon)$/, 2], secondary: [/^(Particle beam|Slug railgun)$/, 1], tertiary: /^Missile launcher$/, shield: true, armor: "Deflection" },
  cruiser: { size: "Large", role: "Cruiser", primary: [/^Blaster point-defense$/, 2], secondary: [/^(Double turbolaser battery|Turbolaser battery)$/, 2], tertiary: /^Assault missile launcher$/, shield: true, armor: "Deflection" },
  carrier: { size: "Huge", role: "Carrier", primary: [/^(Blaster point-defense|Laser cannon point-defense)$/, 2], secondary: [/^(Light turbolaser battery|Turbolaser battery)$/, 2], tertiary: /^Assault torpedo launcher$/, shield: true, armor: "Deflection" },
  battleship: { size: "Huge", role: "Battleship", primary: [/^(Blaster point-defense|Laser cannon point-defense)$/, 2], secondary: [/^(Heavy turbolaser battery|Assault turbolaser battery)$/, 2], tertiary: /^Assault missile launcher$/, quaternary: /^Bomb layer$/, shield: true, armor: "Reinforced" },
  warship: { size: "Gargantuan", role: "Warship", primary: [/^(Laser cannon point-defense|Blaster point-defense)$/, 2], secondary: [/^(Heavy turbolaser battery|Assault turbolaser battery)$/, 2], tertiary: /^Assault torpedo launcher$/, shield: true, armor: "Reinforced" },
  station: { size: "Gargantuan", role: "Industrial Center", cls: "Station", primary: [/^(Laser cannon point-defense|Blaster point-defense)$/, 2], secondary: [/^(Heavy turbolaser battery|Assault turbolaser battery)$/, 2], tertiary: /^Assault torpedo launcher$/, shield: true, armor: "Reinforced" },
  // On the ground (house rules): a flak turret's guns and missiles, a hauler and a building with none
  flak: { size: "Small", role: "Flak", primary: [/^(Laser cannon|Twin laser cannon|Assault laser cannon|Light laser cannon)$/, 2], tertiary: /^Missile launcher$/, shield: false, armor: "Reinforced" },
  hauler: { size: "Medium", role: "Hauler", primary: [/^$/, 0], shield: false, armor: "Reinforced" },
  building: { size: "Large", role: "Building", primary: [/^$/, 0], shield: false, armor: "Reinforced" },
};
export const FOE_NAMES: Record<FoeKind, string[]> = {
  droid: ["Vulture", "Needle", "Buzzer", "Sting"],
  interceptor: ["Drone", "Interceptor"],
  fighter: ["Talon", "Shrike", "Raptor", "Falcon", "Viper", "Kestrel"],
  bomber: ["Hammer", "Anvil", "Mallet"],
  gunship: ["Bulldog", "Marauder", "Brute"],
  cruiser: ["Vigilant", "Reprisal", "Tenacity", "Resolute"],
  carrier: ["Dominion", "Sovereign", "Hegemon"],
  battleship: ["Retribution", "Annihilator", "Thunderhead"],
  warship: ["Executor", "Leviathan", "Juggernaut"],
  station: ["Starfall Citadel", "The Anvil", "Bastion Prime"],
  flak: ["Flak turret", "Flak battery"],
  hauler: ["Hauler", "Cargo crawler", "Fuel tanker", "Supply transport"],
  building: ["Barracks", "Fuel depot", "Comms tower", "Warehouse", "Power station", "Command post", "Hangar", "Armory", "Refinery"],
};

// The equipment of a foe, by name: the first row that matches a pattern in each category and mount (the rows are the book's; the
// patterns choose among them)
export function foeEquipment(rows: StarshipRow[], kind: FoeKind, tier: number, rand: ReturnType<typeof createRandom>): string[] {
  const kit = KITS[kind];
  const mount = ["Tiny", "Small", "Medium"].includes(kit.size) ? "Small" : "Huge";
  const weapons = rows.filter((r) => r.type === "Weapon" && r.weaponSize === mount);
  const take = (category: string, pattern: RegExp, count: number) => {
    const pool = weapons.filter((r) => r.weaponCategory === category && pattern.test(r.name));
    const any = weapons.filter((r) => r.weaponCategory === category);
    return Array.from({ length: count }, () => (pool.length ? rand.pick(pool) : any.length ? rand.pick(any) : undefined)?.name).filter(Boolean) as string[];
  };
  const names: string[] = [];
  names.push(...take("Primary", kit.primary[0], kit.primary[1]));
  if (kit.secondary) names.push(...take("Secondary", kit.secondary[0], kit.secondary[1]));
  if (kit.tertiary) names.push(...take("Tertiary", kit.tertiary, 1));
  if (kit.quaternary) names.push(...take("Quaternary", kit.quaternary, 1));
  const armor = rows.find((r) => r.type === "Armor" && r.name.startsWith(kit.armor));
  if (armor) names.push(armor.name);
  if (kit.shield) {
    const shield = rows.find((r) => r.type === "Shield" && r.name.startsWith(kit.size === "Small" && tier < 2 ? "Quick-Charge" : isCapital(kit.cls ?? classOf(kit.size)) ? "Fortress" : "Directional"));
    if (shield) names.push(shield.name);
  }
  return names;
}

export function foeSheet(rows: StarshipRow[], kind: FoeKind, tier: number, rand: ReturnType<typeof createRandom>, name?: string): ShipSheet {
  const kit = KITS[kind];
  const equipment = foeEquipment(rows, kind, tier, rand);
  return shipSheet({ name: name ?? rand.pick(FOE_NAMES[kind]), size: kit.size, role: kit.role, tier, equipment }, rows, Math.max(2, tier + 1));
}

// The shield a ship with none is lent (house rule): a deflector of three quarters of its hull points, regenerating at a die of its hull a round
export function lentShield(sheet: ShipSheet): Pick<ShipSheet, "hasShield" | "shieldMax" | "shieldDie" | "shieldDice" | "shieldRegen" | "shieldKind"> {
  return { hasShield: true, shieldMax: Math.max(4, Math.round(sheet.hullMax * ARENA.lentShield)), shieldDie: sheet.hullDie, shieldDice: sheet.hullDice, shieldRegen: Math.max(1, sheet.hullDie), shieldKind: "Deflector" };
}

// What the party flies: a ship's sheet, with a weapon lent if it has none (a yard stripped it, or the test ship has no equipment) and a
// shield if it has none
export function partySheet(sheet: ShipSheet, scenario: ScenarioId): { sheet: ShipSheet; loaned: string[] } {
  const loaned: string[] = [];
  let weapons = [...sheet.weapons];
  const firing = weapons.some((w) => w.category === "Primary" || w.category === "Secondary");
  if (!firing) {
    weapons = [fallbackWeapon(sheet.size), ...weapons];
    loaned.push(weapons[0].name);
  }
  // The raid: the contact lends two breaching torpedoes if the ship carries none, so that the core can be reached
  if (scenario === "station" && !weapons.some((w) => w.category === "Tertiary" && (w.ammo ?? 0) >= 2)) {
    weapons = [...weapons, breachTorpedo()];
    loaned.push("Breaching torpedo");
  }
  if ((scenario === "raid" || scenario === "strike") && !weapons.some((w) => w.category === "Quaternary" && (w.ammo ?? 0) > 0)) {
    weapons = [...weapons, bombRack()];
    loaned.push("Bomb deployer");
  }
  if (!sheet.hasShield) loaned.push("Deflector shield");
  return { sheet: { ...sheet, ...(sheet.hasShield ? {} : lentShield(sheet)), weapons }, loaned };
}

// ---- A fight begins
export interface StartOptions {
  seed: number;
  scenario: ScenarioId;
  rows: StarshipRow[];
  // The party's ship, as a sheet, and what it is called and who owns it (for the model); `hull`, the hull it has now (a ship already hurt)
  // `shield`: what is left of its shield, and `crew`: who is at its stations
  ship: { sheet: ShipSheet; owner?: string; hull?: number; shield?: number; crew?: ShipCrew };
  // In the air of a planet: its land, its pull and who the foe is (see airStart)
  air?: AirOptions;
  // A skirmish against these ships and no others (the shooter mode's Engage: the hostile ships in orbit, each with the world's id as `ref`)
  foes?: { ref: string; sheet: ShipSheet; owner?: string }[];
}
// Distance ahead the capital target lies, and who defends it
const SETUPS: Record<ScenarioId, { foe: FoeKind; at: number; escorts: (cls: ArenaClass) => FoeKind[] }> = {
  skirmish: { foe: "fighter", at: 0, escorts: (cls) => skirmishFoes(cls) },
  cruiser: { foe: "cruiser", at: 520, escorts: () => ["fighter", "fighter"] },
  // (the air's fights are laid out by airStart)
  defend: { foe: "bomber", at: 0, escorts: () => [] },
  raid: { foe: "building", at: 0, escorts: () => [] },
  escort: { foe: "fighter", at: 0, escorts: () => [] },
  strike: { foe: "hauler", at: 0, escorts: () => [] },
  carrier: { foe: "carrier", at: 760, escorts: () => ["fighter"] },
  battleship: { foe: "battleship", at: 820, escorts: () => ["fighter"] },
  dreadnought: { foe: "warship", at: 1300, escorts: () => ["fighter"] },
  station: { foe: "station", at: 2500, escorts: () => ["fighter", "fighter"] },
};
// What a skirmish is against, by the party's size: the same weight as the party's craft
function skirmishFoes(cls: ArenaClass): FoeKind[] {
  switch (cls) {
    case "Tiny": return ["droid", "droid", "droid", "fighter"];
    case "Small": return ["fighter", "fighter", "fighter", "bomber"];
    case "Medium": return ["fighter", "fighter", "fighter", "gunship"];
    case "Large": return ["fighter", "fighter", "fighter", "fighter", "gunship", "gunship"];
    default: return ["cruiser", "fighter", "fighter", "fighter", "fighter", "fighter"];
  }
}

// What a scenario asks of a ship of a class, said before the fight begins (advice, not a rule)
export function scenarioAdvice(id: ScenarioId, cls: ArenaClass): string {
  const i = classIndex(cls);
  switch (id) {
    case "skirmish":
      return `${skirmishFoes(cls).length} foes of about your own weight.`;
    case "cruiser":
      return i <= classIndex("Small") ? "A cruiser's shields outlast a fighter's guns: keep your missiles and bombs for its hull, and stay clear of its missiles." : i >= classIndex("Large") ? "You are the cruiser's own size: a slugging match." : "A fair fight for a ship your size.";
    case "carrier":
    case "battleship":
    case "dreadnought":
      return i <= classIndex("Small")
        ? "Hard for a craft this small: shoot out the generators first, then bomb what is left, and keep moving past the guns."
        : i <= classIndex("Large")
          ? "Heavy going: the generators first, then the hull; the guns need not be shot out, but they hurt."
          : "A match of giants.";
    case "station":
      return i > classIndex(STATION.port)
        ? "Your ship is too big for the station's port: one of its strike craft flies the run in."
        : "Shoot out the generators, fly in through the port, torpedo the reactor and get out up the shaft. Two breaching torpedoes are lent if you carry none.";
    case "defend":
      return "The bombers first: their escort can wait. Keep off the ground.";
    case "raid":
      return i >= classIndex("Large") ? "A big ship makes a slow bomber: the flak will find you." : "Come in low and fast, release on the sight, and pull up.";
    case "escort":
      return "Stay over the convoy: the bombers make for it, the fighters for you.";
    case "strike":
      return "Bombs or guns on the haulers; the flak speeder shoots back.";
  }
}

export function dogfightStart(o: StartOptions): Dogfight {
  if (scenarioOf(o.scenario).air) return airStart(o);
  const rand = createRandom(o.seed);
  const scenario = scenarioOf(o.scenario);
  const setup = SETUPS[scenario.id];
  const tier = clamp(o.ship.sheet.tier, 0, 5);
  // The port takes a craft of Medium size at most: a larger ship sends one of its strike craft down the tunnel (house rule)
  const tooBig = scenario.interior && classIndex(classOf(o.ship.sheet.size)) > classIndex(STATION.port);
  const flown = tooBig ? foeSheet(o.rows, "fighter", tier, rand, `${o.ship.sheet.name}'s strike craft`) : o.ship.sheet;
  const { sheet: mine, loaned } = partySheet(flown, scenario.id);
  const s: Dogfight = {
    seed: o.seed, scenario: scenario.id, t: 0, acc: 0, limit: scenario.limit, bound: ARENA.bound, vessels: [], shots: [], nextId: 1, me: 0, lock: null, lockPart: -1, retargetSeen: 0, subSeen: 0, pickSeen: 0, cycleSeen: 0, sel: 0, slot: 0, throttle: ARENA.cruise, dialSeen: 0, flares: Math.max(1, tier), god: false,
    aim: null, kills: {}, partsDown: {}, taken: {}, foesTotal: 0, fired: 0, hits: 0, bumps: 0, bumpWait: 0, events: [], fx: [], said: [], log: [], warnings: { missile: 0, outside: 0 },
    fighter: null, interior: null, stationDown: false, outcome: null, over: false, tier, loaned, posts: tooBig ? [] : crewPosts(o.ship.crew), crew: tooBig ? {} : o.ship.crew ?? {}, briefing: [scenario.intro], air: null,
  };
  const party = makeVessel(mine, { name: mine.name, owner: o.ship.owner }, "party", { p: [0, 0, 0], yaw: 0 }, o.seed, s.nextId++);
  party.speed = party.top * ARENA.cruise;
  party.calm = 99;
  if (o.ship.hull !== undefined && !tooBig) party.c.hull = clamp(Math.round(o.ship.hull), 1, party.c.hull);
  if (o.ship.shield !== undefined && !tooBig) party.c.shield = clamp(Math.round(o.ship.shield), 0, party.c.shield);
  if (!tooBig) party.turn *= crewTurn(o.ship.crew);
  s.me = party.id;
  s.vessels.push(party);
  // The ships given, ringed round the party as a skirmish's are
  if (o.foes?.length) {
    o.foes.forEach((f, i) => {
      const angle = (i / o.foes!.length) * Math.PI * 2 + (rand.next() - 0.5) * 0.5;
      const dist = 220 + rand.next() * 90 + Math.max(...CLASSES[classOf(f.sheet.size)].half);
      const v = makeVessel(f.sheet, { name: f.sheet.name, owner: f.owner }, "foe", { p: [Math.cos(angle) * dist, (rand.next() - 0.5) * 80, Math.sin(angle) * dist], yaw: angle + Math.PI }, o.seed + s.nextId, s.nextId++);
      v.speed = v.top * 0.7;
      v.ref = f.ref;
      s.vessels.push(v);
    });
    s.fighter = foeSheet(o.rows, "interceptor", tier, rand, "Interceptor");
    s.foesTotal = o.foes.length;
    // (a capital ship among them is given a capital fight's time)
    if (o.foes.some((f) => isCapital(classOf(f.sheet.size)))) s.limit = scenarioOf("carrier").limit;
    s.briefing.push(...sortieLines(o.ship.sheet.name, tooBig, loaned));
    return s;
  }
  const imperial = rand.chance(0.5);
  const owner = imperial ? "the Empire" : rand.pick(["pirates", "the Black Sun", "a warlord", "the Hutts"]);
  s.fighter = foeSheet(o.rows, "interceptor", tier, rand, "Interceptor");
  const place = (kind: FoeKind, p: Vec3, yaw: number, speedShare = 0.7) => {
    const kit = KITS[kind];
    const sheet = foeSheet(o.rows, kind, tier, rand);
    const v = makeVessel(sheet, { name: sheet.name, owner, imperial, cls: kit.cls }, "foe", { p, yaw }, o.seed + s.nextId, s.nextId++);
    v.speed = v.top * speedShare;
    s.vessels.push(v);
    return v;
  };
  // The target first, then its escort ringed round the party
  if (scenario.id !== "skirmish") {
    const slant = (rand.next() - 0.5) * 0.9;
    const target = place(setup.foe, [setup.at, (rand.next() - 0.5) * 120, (rand.next() - 0.5) * 260], Math.PI / 2 + slant + (rand.chance(0.5) ? Math.PI : 0), 0.8);
    if (target.cls === "Station") target.yaw = 0;
    s.bound = Math.max(ARENA.bound, setup.at + Math.max(...target.half) + 1500);
    // The carrier's and station's fighters begin launching when the party is within reach
    if (target.cls === "Station") for (const part of target.parts) if (part.kind === "hangar") part.wait = 3 + rand.next() * 6;
  }
  const escorts = setup.escorts(party.cls);
  escorts.forEach((kind, i) => {
    const angle = (i / escorts.length) * Math.PI * 2 + (rand.next() - 0.5) * 0.5;
    const dist = 200 + rand.next() * 90 + (scenario.id === "skirmish" ? 0 : 160);
    const base = scenario.id === "skirmish" ? 0 : setup.at * 0.55;
    place(kind, [base + Math.cos(angle) * dist, (rand.next() - 0.5) * 80, Math.sin(angle) * dist], angle + Math.PI);
  });
  s.foesTotal = s.vessels.filter((v) => v.side === "foe").length;
  s.briefing.push(...sortieLines(o.ship.sheet.name, tooBig, loaned));
  return s;
}

// What the pilot is told about the ship before the fight: a ship too big for the port, and what was lent (house rules)
const sortieLines = (name: string, tooBig: boolean, loaned: string[]) => [
  ...(tooBig ? [`${name} is too big for the station's port: you fly one of its strike craft.`] : []),
  ...(loaned.length ? [`${loaned.join(" and ")} lent for the sortie (house rule).`] : []),
];
// ---- In the air of a planet (house rules; see the head of the file)
export interface AirOptions { biome?: string; g?: number; owner?: string }
// A box for a building's hull: the planes of its six faces
const boxVolume = (half: Vec3): HullVolume => ({ kind: "convex", planes: [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n, i) => ({ n: n as Vec3, d: half[Math.floor(i / 2)] })) });
// A piece on the ground: a building (a box of the size given), a flak turret, a ground vehicle on a route
export function groundVessel(rows: StarshipRow[], kind: GroundKind, side: "party" | "foe", at: Vec3, yaw: number, tier: number, rand: ReturnType<typeof createRandom>, id: number, extra: { half?: Vec3; name?: string; owner?: string; route?: Vec3[]; target?: boolean } = {}): Vessel {
  const kit: FoeKind = kind === "building" ? "building" : kind === "flak" ? "flak" : "hauler";
  const base = foeSheet(rows, kit, tier, rand, extra.name);
  const hull = AIR.hull[kind] + tier * 6;
  const sheet: ShipSheet = { ...base, hullMax: hull, ac: kind === "building" ? 8 : kind === "flak" ? 13 : 11, hasShield: false, shieldMax: 0 };
  const v = makeVessel(sheet, { name: sheet.name, owner: extra.owner ?? (side === "party" ? "the settlement" : "the enemy"), cls: kind === "building" ? "Large" : kind === "flak" ? "Small" : "Medium" }, side, { p: at, yaw }, id * 7, id);
  v.c = { ...v.c, hull, shield: 0 };
  v.speed = 0;
  v.top = kind === "vehicle" ? AIR.convoy : 0;
  v.turn = kind === "flak" ? 2.5 : 0.8;
  if (kind === "building") {
    const half = extra.half ?? [14, 8, 14];
    v.half = half;
    v.volume = boxVolume(half);
    v.reach = Math.max(...half);
    v.p = [at[0], at[1] + half[1], at[2]];
  } else {
    v.half = kind === "flak" ? [3, 2.5, 3] : [9, 3, 4];
    v.volume = { kind: "ellipsoid" };
    v.reach = Math.max(...v.half);
    v.p = [at[0], at[1] + v.half[1], at[2]];
  }
  v.ground = { kind, ...(extra.target ? { target: true } : {}), ...(extra.route ? { route: extra.route, leg: 0 } : {}) };
  v.bounty = kind === "building" ? 300 : kind === "flak" ? 150 : 250;
  return v;
}
export function airStart(o: StartOptions): Dogfight {
  const rand = createRandom(o.seed);
  const scenario = scenarioOf(o.scenario);
  const goal = scenario.id as AirField["goal"];
  const tier = clamp(o.ship.sheet.tier, 0, 5);
  const { sheet: mine, loaned } = partySheet(o.ship.sheet, scenario.id);
  const g = o.air?.g ?? 1;
  const s: Dogfight = {
    seed: o.seed, scenario: scenario.id, t: 0, acc: 0, limit: scenario.limit, bound: ARENA.bound, vessels: [], shots: [], nextId: 1, me: 0, lock: null, lockPart: -1, retargetSeen: 0, subSeen: 0, pickSeen: 0, cycleSeen: 0, sel: 0, slot: 0, throttle: 0.6, dialSeen: 0, flares: Math.max(1, tier), god: false,
    aim: null, kills: {}, partsDown: {}, taken: {}, foesTotal: 0, fired: 0, hits: 0, bumps: 0, bumpWait: 0, events: [], fx: [], said: [], log: [], warnings: { missile: 0, outside: 0 },
    fighter: null, interior: null, stationDown: false, outcome: null, over: false, tier, loaned, posts: crewPosts(o.ship.crew), crew: o.ship.crew ?? {}, briefing: [scenario.intro],
    air: { biome: o.air?.biome ?? "temperate", g, ceiling: AIR.ceiling, goal, total: 0, lost: 0, arrived: 0, why: "", land: { biome: o.air?.biome ?? "temperate", seed: o.seed, discs: [], roads: [] } },
  };
  const imperial = /empire|imperial/i.test(o.air?.owner ?? "") || (!o.air?.owner && rand.chance(0.5));
  const owner = o.air?.owner ?? (imperial ? "the Empire" : rand.pick(["pirates", "the Black Sun", "a warlord", "the Hutts"]));
  // A place `up` metres over the ground at x, z (the ground is the land's: set when the fight's pads and roads are known)
  const at = (x: number, up: number, z: number): Vec3 => [x, airGround(s, x, z) + up, z];
  const foe = (kind: FoeKind, p: Vec3, yaw: number, speedShare = 0.8) => {
    const kit = KITS[kind];
    const sheet = foeSheet(o.rows, kind, tier, rand);
    const v = makeVessel(sheet, { name: sheet.name, owner, imperial, cls: kit.cls }, "foe", { p, yaw }, o.seed + s.nextId, s.nextId++);
    v.speed = v.top * speedShare;
    s.vessels.push(v);
    return v;
  };
  // The settlement: a ring of buildings round its middle, their sizes varied
  const town = (side: "party" | "foe", count: number, targets: number) => {
    const names = [...FOE_NAMES.building].sort(() => rand.next() - 0.5);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand.next() * 0.4;
      const r = 70 + rand.next() * 170;
      const half: Vec3 = [10 + rand.next() * 14, 6 + rand.next() * 14, 10 + rand.next() * 14];
      s.vessels.push(groundVessel(o.rows, "building", side, at(Math.cos(a) * r, 0, Math.sin(a) * r), rand.next() * Math.PI, tier, rand, s.nextId++, { half, name: names[i % names.length], owner: side === "foe" ? owner : "the settlement", target: i < targets }));
    }
  };
  const road = (from: Vec3, to: Vec3): Vec3[] => [from, [(from[0] + to[0]) / 2, 0, (from[2] + to[2]) / 2 + (rand.next() - 0.5) * 300], to];
  const convoy = (side: "party" | "foe", count: number, route: Vec3[], flak: boolean) => {
    for (let i = 0; i < count + (flak ? 1 : 0); i++) {
      const place = at(route[0][0] - i * 45, 0, route[0][2]);
      const piece = groundVessel(o.rows, flak && i === 1 ? "flak" : "vehicle", side, place, 0, tier, rand, s.nextId++, { owner: side === "foe" ? owner : "the convoy", route, target: true });
      piece.top = AIR.convoy;
      s.vessels.push(piece);
    }
  };
  let start: { p: Vec3; yaw: number } = { p: [-900, 260, 0], yaw: 0 };
  const land = s.air!.land;
  if (goal === "defend") {
    land.discs.push({ x: 0, z: 0, r: 330, blend: 520 });
    town("party", 7, 7);
    start = { p: at(-250, 230, 0), yaw: 0 };
    const bombers = 3 + Math.floor(tier / 2);
    for (let i = 0; i < bombers; i++) foe("bomber", at(1900 + i * 60, AIR.bombRun + rand.next() * 40, (i - (bombers - 1) / 2) * 140), Math.PI, 0.9);
    foe("fighter", at(1700, 260, -260), Math.PI);
    foe("fighter", at(1700, 260, 260), Math.PI);
  } else if (goal === "raid") {
    land.discs.push({ x: 0, z: 0, r: 330, blend: 520 });
    town("foe", 8, 4);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      s.vessels.push(groundVessel(o.rows, "flak", "foe", at(Math.cos(a) * 130, 0, Math.sin(a) * 130), 0, tier, rand, s.nextId++, { owner }));
    }
    start = { p: at(-1300, 260, 0), yaw: 0 };
    foe("fighter", at(300, 300, -400), Math.PI);
    foe("fighter", at(300, 300, 400), Math.PI);
  } else if (goal === "escort") {
    const route = road([-1500, 0, 0], [1500, 0, 0]);
    land.roads.push({ line: route.map((p) => [p[0], p[2]]), width: 60, blend: 240 });
    convoy("party", 3, route, false);
    start = { p: at(-1450, 200, 120), yaw: 0 };
    for (let i = 0; i < 2; i++) foe("bomber", at(400 + i * 120, AIR.bombRun + 30, 1500), -Math.PI / 2, 0.9);
    foe("fighter", at(300, 280, 1500), -Math.PI / 2);
    foe("fighter", at(500, 280, -1500), Math.PI / 2);
  } else {
    const route = road([-600, 0, 0], [2000, 0, 0]);
    land.roads.push({ line: route.map((p) => [p[0], p[2]]), width: 60, blend: 240 });
    convoy("foe", 3, route, true);
    start = { p: at(-1900, 260, 500), yaw: 0 };
    foe("fighter", at(-300, 300, 300), Math.PI);
    foe("fighter", at(-300, 300, -300), Math.PI);
  }
  const party = makeVessel(mine, { name: mine.name, owner: o.ship.owner }, "party", { p: start.p, yaw: start.yaw }, o.seed, s.nextId++);
  party.speed = party.top * 0.6;
  party.calm = 99;
  s.me = party.id;
  s.vessels.unshift(party);
  s.fighter = foeSheet(o.rows, "interceptor", tier, rand, "Interceptor");
  const theirs = s.vessels.filter((v) => v.ground && (goal === "defend" || goal === "escort" ? v.side === "party" : v.side === "foe" && v.ground.target));
  s.air!.total = theirs.length;
  s.foesTotal = s.vessels.filter((v) => v.side === "foe").length;
  s.bound = 3600;
  s.briefing.push(...sortieLines(o.ship.sheet.name, false, loaned));
  if (g !== 1) s.briefing.push(`The pull here is ${g}× standard: bombs fall ${g > 1 ? "faster" : "slower"} (house rule).`);
  return s;
}

export function sortieNotes(sheet: ShipSheet, scenario: ScenarioId): string[] {
  const tooBig = scenarioOf(scenario).interior && classIndex(classOf(sheet.size)) > classIndex(STATION.port);
  // (what the shipyard has fitted to the ship is in the fight: its numbers, its weapons' bonuses, flares and feedback)
  const fitted = !tooBig && sheet.mods?.length ? [`Upgrades fitted: ${sheet.mods.join(", ")}.`] : [];
  return [...sortieLines(sheet.name, tooBig, tooBig ? [] : partySheet(sheet, scenario).loaned), ...fitted];
}
