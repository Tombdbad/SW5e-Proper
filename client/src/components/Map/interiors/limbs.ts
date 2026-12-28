// Moving figures (2026-10-19; gaits for every kind of body 2026-10-26). A figure is baked into one mesh per finish, so its limbs cannot be
// turned by moving parts. Instead every vertex of an animated build carries the limb it belongs to and the point that limb turns about
// (`limb` and `pivot` attributes, written by Kit.limb), and the material turns it in the vertex shader by a rotation per limb (a
// quaternion, so a leg can swing, a wing flap and a ball roll any way): one draw call, however the figure moves. Each moving figure has
// copies of the materials (the rotations are uniforms) that share one compiled program.
//
// The stride follows how far the figure itself moves each frame, so whoever moves the figure (the party, a follower, a stroller in a
// street) moves it without being told. How a body moves is its gait (GAITS): a person or a battle droid walks, a beast trots on four
// legs, a bug on six, a bird flaps, a BB unit rolls its ball under a head that stays level, a droideka rolls up and unfolds on three legs,
// and an astromech, a mouse droid or a slug glides without bobbing. Shadows stay in the pose the figure was built in.
// Pure but for the materials: tests/interiors/limbs.test.ts.
import * as THREE from "three";
import { patchOf, shaderPatch, WAVE_GLSL, WAVE_LIMB } from "../babylon";
import { gunKick } from "@shared/logic/shooter";
import clipsJson from "@shared/art/clips.json";
import { downPose, downState } from "./falls";
import { JOINTS, type Move, type Joint, type Joints, type J3, type SaberKit, type Style, beginSwing, comboOf, guardJoints, guardMoves, moveOf, moveSeconds, sampleMove, styleFor, wrapTurn, STAFF_ARMS, MELEE, POLE, fistStyle, type Fists, COMBO_GAP, BLOCK } from "./saberplay";
export { beginSwing, saberKitOf, SABER_KITS, type SaberKit } from "./saberplay";

// Limbs: 0 the body (still); the legs (front ones on a beast), the arms, a beast's hind and middle legs, a tail, a rolling ball or
// wheel, and wings (right and left by the figure's own sides). A builder marks the parts with Kit.limb.
// A beast (2026-11-04) is jointed a little too: its `chest` carries the neck and, with it, the head (which nods and looks about on its own), the
// head carries the ears (`earR`, `earL`: they flick and lay back) and the lower jaw (`jaw`: it pants and opens), and the tail has a tip (`tail2`)
// that follows the rest of it.
// Knees (2026-11-04, the user: "quadrupeds and bi-peds need knees"): the shin of each leg hangs from its thigh (`shinR`, `shinL` the fore legs'
// and a biped's, `shinHR`, `shinHL` the hind legs', `shinMR`, `shinML` the middle ones': SHIN_OF) and flexes as the leg swings through. A droideka's
// whole body hangs from `roll` (its legs, its chest with the arms and the head), which turns it as a wheel once it has folded onto it.
// The last, `wave`, is no turn at all but a body's undulation (babylon.ts WAVE_GLSL): a serpent's whole length, a lizard's spine and tail, a runner's tail
// are carried sideways by a wave that travels back along them (`setWave`).
// A person (2026-10-30, the user: "the lightsabre just waves with no character arm or body movement at all") is jointed further: the trunk
// above the waist (`chest`, which carries the arms, the head and all worn above it), the forearms below the elbows, the shins below the
// knees, and what the right hand holds (`weapon`, turned at the wrist; 2026-11-04: `weaponL`, what the left hand holds in a fight with two blades, and `whip1`, `whip2`, the two bends of a lightwhip's lash, one hanging from the last). These hang one from another (PARENT): a forearm turns about its
// elbow and is then carried by its upper arm, which the chest carries; a shin turns about its knee and then with its thigh.
export const LIMB = { body: 0, legR: 1, legL: 2, armR: 3, armL: 4, hindR: 5, hindL: 6, midR: 7, midL: 8, tail: 9, roll: 10, wingR: 11, wingL: 12, chest: 13, foreR: 14, foreL: 15, shinR: 16, shinL: 17, weapon: 18, head: 19, earR: 20, earL: 21, tail2: 22, jaw: 23, wave: 24, shinHR: 25, shinHL: 26, shinMR: 27, shinML: 28, weaponL: 29, whip1: 30, whip2: 31, hairA: 32, hairB: 33, lids: 34, armR2: 35, armL2: 36, foreR2: 37, foreL2: 38, gazeR: 39, gazeL: 40, neck: 41, footR: 42, footL: 43, blade: 44, bladeL: 45, skirtR: 46, skirtL: 47, cape: 48 } as const;
// (2026-11-04: `hairA` and `hairB`, hair that hangs from the nape, one under the other, swinging with the stride; `lids`, the lids of the eyes, which blink)
// (2026-11-05, the user: "besalisk 4 arm animation variations": `armR2`, `armL2` and their forearms `foreR2`, `foreL2`, the second pair of a four-armed person, from the chest
// under the first pair: they move in their own time, `lowerArms`)
// (2026-11-05: `gazeR` and `gazeL`, an eye's iris and its glint, which turn about the eyeball and look about)
// (2026-12-03, the user: "the neck position is all wrong for the head canted over - the neck should bend to allow the head to reach this position": `neck`, a
// person's neck, which turns about its root on the shoulders and carries the head, which turns about the top of the neck under the jaw. A beast's head
// hangs from it too, with no neck of its own drawn: its pivot nought, never turned)
// (2026-12-27: `footR` and `footL`, a person's feet below the ankle, each hanging from its shin: a foot stays flat on the ground while the leg passes over it)
// (2026-12-28: `blade` and `bladeL`, the light of a saber in the right and the left hand, which slides out of its hilt and back: bladeOut)
// (2026-12-28: `skirtR` and `skirtL`, the two sides of a robe's or a coat's skirt, which go with the thigh under them; `cape`, a cape below the shoulders)
export const LIMBS = 49;
// The limb each one hangs from (-1: from the body itself)
export const PARENT: number[] = [-1, 10, 10, 13, 13, 10, -1, -1, -1, -1, -1, -1, -1, 10, 3, 4, 1, 2, 14, 41, 19, 19, 9, 19, -1, 5, 6, 7, 8, 15, 18, 30, 19, 32, 19, 13, 13, 35, 36, 19, 19, 13, 16, 17, 18, 29, 10, 10, 13];
// The shin of each leg
export const SHIN_OF: Record<number, number> = { [LIMB.legR]: LIMB.shinR, [LIMB.legL]: LIMB.shinL, [LIMB.hindR]: LIMB.shinHR, [LIMB.hindL]: LIMB.shinHL, [LIMB.midR]: LIMB.shinMR, [LIMB.midL]: LIMB.shinML };

// How a stride looks: a leg swings this far forward and back at a walk, an arm a little less, against its leg
const LEG = 0.62;
const ARM = 0.5;
// Squares a second at which the swing is at full, the strides cycled for each square covered (a walk on the map is 3.5 squares a second, which
// came to 3.2 strides a second at one a square, a blur: 2026-11-01, the user) and the quickest a stride is cycled (a run is seven squares a second,
// but a figure's legs do not need to blur)
const FULL = 1.4;
const CYCLES_PER_SQUARE = 0.3;
const MAX_CYCLES = 2.2;
// (the most strides a second for a person with feet)
const MAX_STRIDES = 3;

export interface Stride {
  // Where in the cycle (radians), how much of the swing there is now (0 standing, 1 walking), and the speed smoothed over frames
  phase: number;
  amp: number;
  speed: number;
  // (2026-11-04) how fast the speed is changing (squares a second each second, smoothed: a lean into a start and back at a stop) and how fast
  // the figure is turning (radians a second, smoothed: a bank into the turn), with the heading it had last frame
  accel?: number;
  turn?: number;
  heading?: number;
  // (2026-12-27, a person with feet) which way it goes against the way it faces (radians, smoothed; about nought when it goes backwards too), and whether it
  // goes backwards: its stride then runs the other way round
  dir?: number;
  back?: boolean;
}
export const standing = (): Stride => ({ phase: 0, amp: 0, speed: 0 });

// One frame of a stride for a figure that moved `distance` squares in `dt` seconds. A jump (a figure put somewhere else) is not a walk.
// `cycle` scales how fast the legs go round for the same speed (a beast's long legs go slower, a droideka's three quicker)
export function advance(s: Stride, distance: number, dt: number, cycle = 1, heading?: number, stride?: number): Stride {
  if (dt <= 0) return s;
  const raw = distance / dt;
  const speed = raw > 20 ? 0 : s.speed + (raw - s.speed) * (1 - Math.exp(-dt * 12));
  const accel = (s.accel ?? 0) + ((raw > 20 ? 0 : (speed - s.speed) / dt) - (s.accel ?? 0)) * (1 - Math.exp(-dt * 5));
  // (the heading is where the figure is going; while it stands the last one is kept, and a turn eases away)
  let turn = s.turn ?? 0;
  let kept = s.heading;
  if (heading !== undefined && raw > 0.4 && raw < 20) {
    if (kept !== undefined) {
      let d = heading - kept;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      turn += (d / dt - turn) * (1 - Math.exp(-dt * 6));
    }
    kept = heading;
  } else turn *= Math.exp(-dt * 6);
  const target = Math.min(1, speed / FULL);
  const amp = s.amp + (target - s.amp) * (1 - Math.exp(-dt * 10));
  // Standing still, the legs come back to rest rather than freezing mid-stride
  // (a person with feet, `stride`: one round of the legs for each stride's length covered, so that the feet do not slide)
  const round = stride ? (raw > 20 ? 0 : Math.min(distance / stride, MAX_STRIDES * dt) * (s.back ? -1 : 1)) : Math.min(speed * CYCLES_PER_SQUARE, MAX_CYCLES) * cycle * dt;
  return { ...s, phase: s.phase + round * Math.PI * 2, amp, speed, accel, turn, heading: kept };
}

// The angle of each limb of a walker, about the x axis, positive swinging the foot or hand back
export function angles(s: Stride): number[] {
  const swing = Math.sin(s.phase) * s.amp;
  const out = new Array(LIMBS).fill(0);
  out[LIMB.legR] = swing * LEG;
  out[LIMB.legL] = -swing * LEG;
  out[LIMB.armR] = -swing * ARM;
  out[LIMB.armL] = swing * ARM;
  return out;
}
// How far the body rises with each step
export const bob = (s: Stride) => Math.abs(Math.sin(s.phase)) * 0.035 * s.amp;

// ---- Gaits ------------------------------------------------------------------------------------------------------------------------

// How each kind of body moves. `walk`: two legs and two arms (people, battle and protocol droids, brutes, runners); `quad`: four legs in
// diagonal pairs, the tail swaying (beasts); `hexa`: six or eight legs in alternating threes (bugs, spider droids); `wings`: wings that
// beat, faster when it flies on (fliers); `roll`: a ball under a level head (BB units); `droideka`: three legs that step one after another and fold onto a wheel
// (a droideka, which is one model); `glide`: no bob, a lean into a turn (astromechs on their treads, mouse and service droids, slugs, serpents);
// `hover`: floating with a slow rise and fall, tilted into the way it goes (probe droids, spirits)
// `slither` (2026-11-04): a long body carried by a wave, with legs, if it has any, stepping in threes (serpents, a krayt dragon); `crawl`: four
// legs that lift and splay outward as they come forward, the spine and the tail waving (lizards)
export type Gait = "walk" | "birdwalk" | "walker" | "quad" | "hexa" | "wings" | "roll" | "glide" | "hover" | "ride" | "slither" | "crawl" | "droideka";
export interface GaitStyle {
  // How fast the legs go round for the same speed
  cycle: number;
  // How far the body rises with each step (a share of the walker's) and rocks side to side (radians at full stride)
  bob: number;
  rock: number;
  // Floating: how high above the ground, and how far it rises and falls
  hover?: number;
  float?: number;
}
export const GAITS: Record<Gait, GaitStyle> = {
  walk: { cycle: 1, bob: 1, rock: 0 },
  // (2026-11-04) `birdwalk`: a walk on legs whose knee is behind (an AT-ST's, an AT-RT's): the knee bends the other way; `walker`: a heavy four-legged
  // walk, one foot lifted at a time in the order hind left, fore left, hind right, fore right, each foot placed on the ground by the leg's own
  // geometry (WALKER): it never trots and never has all four feet off the ground
  birdwalk: { cycle: 1, bob: 1, rock: 0 },
  walker: { cycle: 0.8, bob: 0, rock: 0.008 },
  quad: { cycle: 0.8, bob: 0.5, rock: 0.015 },
  hexa: { cycle: 1.6, bob: 0.15, rock: 0 },
  wings: { cycle: 1, bob: 0, rock: 0, float: 0.05 },
  roll: { cycle: 1, bob: 0, rock: 0 },
  droideka: { cycle: 1.8, bob: 0.3, rock: 0.02 },
  glide: { cycle: 1, bob: 0, rock: 0.025 },
  slither: { cycle: 1.4, bob: 0, rock: 0 },
  crawl: { cycle: 0.9, bob: 0.3, rock: 0.02 },
  hover: { cycle: 1, bob: 0, rock: 0, hover: 0, float: 0.06 },
  // A rider in the saddle: astride, the knees forward, the hands out on the reins, swaying with the beast's stride
  ride: { cycle: 1, bob: 0.6, rock: 0.03 },
};
const RIDE_E = new THREE.Euler();

// A quaternion per limb, as four numbers each (x, y, z, w)
export type Pose = Float32Array;
export const restPose = (): Pose => {
  const p = new Float32Array(LIMBS * 4);
  for (let i = 0; i < LIMBS; i++) p[i * 4 + 3] = 1;
  return p;
};
const Q = new THREE.Quaternion();
const AXIS = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
function setLimb(p: Pose, limb: number, axis: THREE.Vector3, angle: number) {
  Q.setFromAxisAngle(axis, angle);
  p.set([Q.x, Q.y, Q.z, Q.w], limb * 4);
}
export function setLimbQuaternion(p: Pose, limb: number, q: THREE.Quaternion) {
  p.set([q.x, q.y, q.z, q.w], limb * 4);
}

// The pose of a gait at a point of its stride; `t` is the seconds the figure has been about (for wings that beat at rest and a float).
// A ball's roll is not here: it follows the ground covered (`rollBall`)
export function gaitPose(gait: Gait, s: Stride, t = 0, out: Pose = restPose(), persona: Persona = NEUTRAL, wave?: Wave, fold = 0): Pose {
  const swing = Math.sin(s.phase) * s.amp;
  const counter = Math.sin(s.phase + Math.PI) * s.amp;
  const reset = (limb: number) => out.set([0, 0, 0, 1], limb * 4);
  for (let i = 1; i < LIMBS; i++) if (i !== LIMB.roll) reset(i);
  switch (gait) {
    case "walk":
    case "birdwalk": {
      const a = angles(s);
      // (a bird's knee is behind the hip and the foot ahead of it: bending the leg turns the shin the other way about the knee)
      const flex = gait === "birdwalk" ? -1 : 1;
      for (const limb of [LIMB.legR, LIMB.legL, LIMB.armR, LIMB.armL]) setLimb(out, limb, AXIS.x, a[limb]);
      setLimb(out, LIMB.tail, AXIS.y, Math.sin(s.phase) * 0.25 * s.amp);
      // (the knees bend as each leg swings through)
      setLimb(out, LIMB.shinR, AXIS.x, flex * s.amp * (0.12 + 0.6 * Math.max(0, -Math.cos(s.phase))));
      setLimb(out, LIMB.shinL, AXIS.x, flex * s.amp * (0.12 + 0.6 * Math.max(0, Math.cos(s.phase))));
      creatureLife(out, s, t, persona, 0.6);
      break;
    }
    case "walker": {
      // Each foot at its own point of the cycle, a quarter of it after the last
      for (const [thigh, shin, at] of [[LIMB.hindL, LIMB.shinHL, 0], [LIMB.legL, LIMB.shinL, 0.25], [LIMB.hindR, LIMB.shinHR, 0.5], [LIMB.legR, LIMB.shinR, 0.75]] as const) {
        walkerLeg(out, thigh, shin, (((s.phase / TAU + at) % 1) + 1) % 1, s.amp);
      }
      setLimb(out, LIMB.tail, AXIS.y, 0);
      creatureLife(out, s, t, persona, 0.3);
      break;
    }
    case "quad": {
      // Diagonal pairs move together: the right fore with the left hind
      setLimb(out, LIMB.legR, AXIS.x, swing * 0.5);
      setLimb(out, LIMB.hindL, AXIS.x, swing * 0.5);
      setLimb(out, LIMB.legL, AXIS.x, counter * 0.5);
      setLimb(out, LIMB.hindR, AXIS.x, counter * 0.5);
      // (each knee bends as its leg comes forward: the diagonal pairs together)
      const bend = (flip: number) => s.amp * (0.1 + 0.85 * Math.max(0, -Math.cos(s.phase + flip)));
      setLimb(out, LIMB.shinR, AXIS.x, bend(0));
      setLimb(out, LIMB.shinHL, AXIS.x, bend(0));
      setLimb(out, LIMB.shinL, AXIS.x, bend(Math.PI));
      setLimb(out, LIMB.shinHR, AXIS.x, bend(Math.PI));
      // (a mantis's forelimbs, folded, sway a little)
      setLimb(out, LIMB.armR, AXIS.x, Math.sin(t * 1.1 + persona.phase) * 0.08);
      setLimb(out, LIMB.armL, AXIS.x, Math.sin(t * 1.1 + persona.phase + 1.6) * 0.08);
      setLimb(out, LIMB.tail, AXIS.y, Math.sin(s.phase * 0.5 + t * 0.6) * (0.12 + 0.25 * s.amp));
      creatureLife(out, s, t, persona, 1);
      break;
    }
    case "crawl": {
      // Diagonal pairs step, each leg lifting and splaying outward as it comes forward; the head and ears live, the spine and tail wave
      crawlLegs(out, s, [[LIMB.legR, LIMB.hindL, LIMB.midL], [LIMB.legL, LIMB.hindR, LIMB.midR]], 0.7, 0.55);
      setLimb(out, LIMB.tail, AXIS.y, Math.sin(s.phase * 0.5 + t * 0.6) * (0.12 + 0.25 * s.amp));
      creatureLife(out, s, t, persona, 1);
      break;
    }
    case "slither": {
      // (a krayt dragon's six legs, in threes, short steps; a serpent has none and is carried by its wave)
      crawlLegs(out, s, [[LIMB.legR, LIMB.midL, LIMB.hindR], [LIMB.legL, LIMB.midR, LIMB.hindL]], 0.45, 0.35);
      break;
    }
    case "hexa": {
      // Alternating threes: right fore, left middle and right hind against the others; the legs sweep forward and back (about the upright)
      for (const [limb, sign] of [[LIMB.legR, 1], [LIMB.midL, 1], [LIMB.hindR, 1], [LIMB.legL, -1], [LIMB.midR, -1], [LIMB.hindL, -1]] as const) setLimb(out, limb, AXIS.y, swing * 0.35 * sign);
      setLimb(out, LIMB.armR, AXIS.x, swing * 0.2);
      setLimb(out, LIMB.armL, AXIS.x, counter * 0.2);
      break;
    }
    case "wings": {
      // The wings beat all the time (slowly at rest, quicker flying on), the legs tuck up in flight
      const beat = Math.sin(t * (5 + 6 * s.amp)) * (0.45 + 0.25 * s.amp);
      setLimb(out, LIMB.wingR, AXIS.z, beat);
      setLimb(out, LIMB.wingL, AXIS.z, -beat);
      setLimb(out, LIMB.legR, AXIS.x, 0.6 * s.amp);
      setLimb(out, LIMB.legL, AXIS.x, 0.6 * s.amp);
      setLimb(out, LIMB.tail, AXIS.x, Math.sin(t * 3) * 0.08);
      break;
    }
    case "droideka":
      dekaPose(out, fold, s, t, persona);
      break;
    case "ride":
      for (const [limb, side] of [[LIMB.legR, -1], [LIMB.legL, 1]] as const) {
        Q.setFromEuler(RIDE_E.set(-0.75, 0, side * 0.55));
        setLimbQuaternion(out, limb, Q);
      }
      setLimb(out, LIMB.armR, AXIS.x, -0.7 + Math.sin(s.phase) * 0.08 * s.amp);
      setLimb(out, LIMB.armL, AXIS.x, -0.7 + Math.sin(s.phase) * 0.08 * s.amp);
      break;
    case "glide":
    case "hover":
    case "roll":
      // Limbs that only hang (a probe's arms) sway a little
      setLimb(out, LIMB.armR, AXIS.x, Math.sin(t * 1.3) * 0.06 + s.amp * 0.25);
      setLimb(out, LIMB.armL, AXIS.x, Math.sin(t * 1.3 + 1.7) * 0.06 + s.amp * 0.25);
      setLimb(out, LIMB.legR, AXIS.x, Math.sin(t * 1.1 + 0.6) * 0.05 + s.amp * 0.2);
      setLimb(out, LIMB.legL, AXIS.x, Math.sin(t * 1.1 + 2.2) * 0.05 + s.amp * 0.2);
      // (a hutt's forearms, lifting and settling as it talks)
      setLimb(out, LIMB.foreR, AXIS.x, Math.sin(t * 0.9 + persona.phase) * 0.1 - 0.05);
      setLimb(out, LIMB.foreL, AXIS.x, Math.sin(t * 0.8 + persona.phase + 2) * 0.1 - 0.05);
      break;
  }
  // The wave: the tail's own swing gives way to it
  if (wave) {
    reset(LIMB.tail);
    reset(LIMB.tail2);
    setWave(out, wave, s, t, persona.phase);
  }
  return out;
}

// The legs of a walker such as an AT-AT (models.tsx buildConstruct draws them from these numbers): the hip, knee and foot heights, how far ahead of
// the foot the knee is, and how far the foot is put in front of and behind the hip at a full stride and lifted in its swing (all in the model's own units)
export const WALKER = { hip: 0.66, knee: 0.36, foot: 0.05, kneeForward: 0.06, reach: 0.09, lift: 0.07 };
// One leg of the walker at `u` of its cycle (0 to 1): on the ground for three quarters of it, the foot drawn back at an even pace under the body, then
// swung forward and set down. The foot's place is worked out and the two joints solved for it (a two-bone leg, the knee forward), so a foot on the ground
// stays on it, not lifted by the swing of the hip
function walkerLeg(out: Pose, thigh: number, shin: number, u: number, amp: number) {
  const W = WALKER;
  const a = Math.hypot(W.kneeForward, W.hip - W.knee), b = Math.hypot(W.kneeForward, W.knee - W.foot);
  const t0 = Math.atan2(W.knee - W.hip, W.kneeForward), s0 = Math.atan2(W.foot - W.knee, -W.kneeForward);
  const H = W.hip - W.foot;
  const STANCE = 0.75;
  let fz: number, fy = H;
  if (u < STANCE) fz = W.reach * amp * (1 - (2 * u) / STANCE);
  else {
    const x = (u - STANCE) / (1 - STANCE);
    fz = -W.reach * amp + 2 * W.reach * amp * (0.5 - 0.5 * Math.cos(Math.PI * x));
    fy = H - W.lift * amp * Math.sin(Math.PI * x);
  }
  const d = Math.min(Math.hypot(fz, fy), a + b - 1e-4);
  const gamma = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  const t = Math.atan2(-fy, fz) + gamma;
  const kz = a * Math.cos(t), ky = a * Math.sin(t);
  const sh = Math.atan2(-fy - ky, fz - kz);
  // (turns about x are clockwise seen from the side with the nose to the right: the opposite of the angle's way)
  setLimb(out, thigh, AXIS.x, -(t - t0));
  setLimb(out, shin, AXIS.x, -(sh - t - (s0 - t0)));
}

// A body's undulation: it starts at `origin` (a z in the figure's own frame) and runs back to the tail, `amp` metres to a side at full (reached
// a wavelength behind the origin), `length` the wavelength in metres. `idle` is the share of the swing it keeps standing (the rest comes with the
// stride), `drive` how far the wave runs for each radian of the stride, `rate` how fast it runs by the clock (radians a second).
export interface Wave { origin: number; amp: number; length: number; idle?: number; drive?: number; rate?: number }
const TAU = Math.PI * 2;
export function setWave(out: Pose, w: Wave, s: Stride, t: number, offset = 0): Pose {
  const idle = w.idle ?? 0.3;
  const amp = w.amp * (idle + (1 - idle) * s.amp);
  const phase = (s.phase * (w.drive ?? 1) + t * (w.rate ?? 1) + offset) % TAU;
  out.set([amp, TAU / w.length, phase, w.origin], LIMB.wave * 4);
  return out;
}
// Legs that step in two alternating sets: each swings fore and aft by `reach` and, coming forward, lifts and splays outward by `splay`
const CRAWL_E = new THREE.Euler();
const LEFT_LIMBS: ReadonlySet<number> = new Set([LIMB.legL, LIMB.midL, LIMB.hindL]);
function crawlLegs(out: Pose, s: Stride, sets: number[][], reach: number, splay: number) {
  sets.forEach((set, i) => {
    const ph = s.phase + i * Math.PI;
    const swing = Math.sin(ph) * s.amp;
    const lift = Math.max(0, -Math.cos(ph)) * s.amp;
    for (const limb of set) {
      Q.setFromEuler(CRAWL_E.set(swing * reach, 0, (LEFT_LIMBS.has(limb) ? 1 : -1) * lift * splay));
      setLimbQuaternion(out, limb, Q);
      // (and the knee bends as it comes forward)
      if (SHIN_OF[limb] !== undefined) setLimb(out, SHIN_OF[limb], AXIS.x, s.amp * 0.1 + lift * 0.9);
    }
  });
}

// ---- A droideka (destroyer droid) --------------------------------------------------------------------------------------------------------
// One model that folds onto its wheel (2026-11-04, the user: "the droidekaa switching from wheel to standing spawns a different model, this is WRONG:
// the component parts actuate and fold onto the wheel shape"). Standing, three legs go out and down from the hub, each a spoke (the thigh) to a
// knee and a curved plate (the shin: an arc of the wheel's own radius, a third of its circle) hanging from it; folded, each thigh swings round
// to lie along a radius and each shin about its knee onto the rim, the three plates making the whole ring, the thighs its spokes; the arms
// (which point forward on the legs' side) fold down into the wheel and the head and the body stay in the hub. The whole of it hangs from `roll`,
// which turns the wheel. The rotations are worked out here from the two shapes (the thigh turns the spoke onto its radius, the shin the plate
// onto its arc), so the parts the model draws and the pose that folds them cannot disagree.
export const DEKA = { hub: [0, 0.74, 0] as [number, number, number], rim: 0.3, tube: 0.06, outer: 0.36, lift: 0.38 };
export interface DekaLeg { thigh: number; shin: number; phi: number; knee: [number, number, number]; arc: [number, number, number][]; qThigh: THREE.Quaternion; qShin: THREE.Quaternion; axis: THREE.Vector3 }
const v3 = (v: THREE.Vector3): [number, number, number] => [v.x, v.y, v.z];
export const DEKA_LEGS: DekaLeg[] = (() => {
  const hub = new THREE.Vector3(...DEKA.hub);
  const R = DEKA.rim;
  const e = (28 * Math.PI) / 180;
  const up = new THREE.Vector3(0, 1, 0);
  // (the leg behind, the right fore and the left fore; where on the rim each one's plate begins when folded, in degrees from the front over the top)
  const legs = [[LIMB.hindR, LIMB.shinHR, Math.PI, 120], [LIMB.legR, LIMB.shinR, (Math.PI * 5) / 3, 240], [LIMB.legL, LIMB.shinL, Math.PI / 3, 0]] as const;
  return legs.map(([thigh, shin, phi, deg]) => {
    const u = new THREE.Vector3(Math.sin(phi), 0, Math.cos(phi));
    const spoke = u.clone().multiplyScalar(Math.cos(e)).addScaledVector(up, -Math.sin(e));
    const knee = hub.clone().addScaledVector(spoke, R);
    // (the plate hangs straight down from the knee, bowed outward: an arc of 120 degrees about a centre inside and below the knee)
    const centre = knee.clone().addScaledVector(up, -R * Math.sin(Math.PI / 3)).addScaledVector(u, -R * 0.5);
    const arc: [number, number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const th = Math.PI / 3 - ((Math.PI * 2) / 3) * (i / 12);
      arc.push(v3(centre.clone().addScaledVector(u, R * Math.cos(th)).addScaledVector(up, R * Math.sin(th))));
    }
    const aS = u.clone().multiplyScalar(0.5).addScaledVector(up, Math.sin(Math.PI / 3));
    const tS = u.clone().multiplyScalar(Math.sin(Math.PI / 3)).addScaledVector(up, -0.5);
    const psi = (deg * Math.PI) / 180;
    const aF = new THREE.Vector3(0, Math.sin(psi), Math.cos(psi));
    const tF = new THREE.Vector3(0, Math.cos(psi), -Math.sin(psi));
    const qThigh = new THREE.Quaternion().setFromUnitVectors(spoke, aF);
    // (the plate's frame at the knee, as it hangs and as it lies on the rim: the rotation between them, less the thigh's, is the knee's)
    const mS = new THREE.Matrix4().makeBasis(aS, tS, aS.clone().cross(tS));
    const mF = new THREE.Matrix4().makeBasis(aF, tF, aF.clone().cross(tF));
    const qAll = new THREE.Quaternion().setFromRotationMatrix(mF.multiply(mS.clone().transpose()));
    const qShin = qThigh.clone().invert().multiply(qAll);
    return { thigh, shin, phi, knee: v3(knee), arc, qThigh, qShin, axis: new THREE.Vector3(Math.cos(phi), 0, -Math.sin(phi)) };
  });
})();
const DEKA_Q = new THREE.Quaternion();
const DEKA_S = new THREE.Quaternion();
const DEKA_ID = new THREE.Quaternion();
const DEKA_E = new THREE.Euler();
// `fold`: 0 standing, 1 a wheel. Standing, the legs lift one after another (a slow, careful step: each thigh lifts, its knee tucking the plate up).
export function dekaPose(out: Pose, fold: number, s: Stride, t: number, persona: Persona = NEUTRAL) {
  const stand = 1 - fold;
  DEKA_LEGS.forEach((leg, i) => {
    const lift = Math.max(0, Math.sin(s.phase + i * 2.094)) * s.amp * stand;
    DEKA_Q.slerpQuaternions(DEKA_ID, leg.qThigh, fold);
    DEKA_Q.premultiply(DEKA_S.setFromAxisAngle(leg.axis, -lift * 0.4));
    setLimbQuaternion(out, leg.thigh, DEKA_Q);
    DEKA_Q.slerpQuaternions(DEKA_ID, leg.qShin, fold);
    DEKA_Q.premultiply(DEKA_S.setFromAxisAngle(leg.axis, -lift * 0.9));
    setLimbQuaternion(out, leg.shin, DEKA_Q);
  });
  // The arms point forward on the legs' side, swaying a little; folded they hang down inside the wheel, the head bowed
  for (const [limb, own] of [[LIMB.armR, 0], [LIMB.armL, 1.4]] as const) {
    Q.setFromEuler(DEKA_E.set(fold * 1.5 + stand * Math.sin(t * 0.8 + own + persona.phase) * 0.04, 0, 0));
    setLimbQuaternion(out, limb, Q);
  }
  Q.setFromEuler(DEKA_E.set(fold * 0.35, 0, 0));
  setLimbQuaternion(out, LIMB.head, Q);
}

// The life of a beast over its gait (2026-11-04: it stood and walked like a toy): the breath lifting its neck, the head dipping with each fore
// step and, at rest, turning to look about and now and then lowered; ears that flick (each its own, now and then) and sweep back at a run; the
// tip of the tail following the rest of it a beat late; a jaw that pants at a run and parts a little now and then. `scale` is how much of
// it a body wears (a brute's head moves less than a beast's). Each beast keeps its own time (the persona's phase), so a herd is not in step.
function creatureLife(out: Pose, s: Stride, t: number, persona: Persona, scale: number) {
  const ph = persona.phase;
  const calm = 1 - s.amp;
  const breath = Math.sin(t * 1.7 + ph);
  // (the glance: a slow turn of the head to one side, then the other, with a pause between)
  const look = Math.sin(t * 0.31 + ph) * Math.max(0, Math.sin(t * 0.13 + ph * 2.1) * 2.2 - 0.9);
  const graze = Math.max(0, Math.sin(t * 0.17 + ph * 3.3)) ** 3;
  const nod = Math.sin(s.phase * 2 + 0.6) * 0.085 * s.amp;
  setEuler(out, LIMB.chest, (breath * 0.012 * (0.5 + calm) - nod * 0.4) * scale, 0, 0);
  setEuler(out, LIMB.head, (nod + graze * 0.22 * calm) * scale, look * 0.5 * calm * scale * Math.min(1.4, persona.fidget), look * 0.04 * calm * scale);
  for (const [limb, side, own] of [[LIMB.earR, -1, 1], [LIMB.earL, 1, 2.3]] as const) {
    const flick = Math.max(0, Math.sin(t * 0.93 + ph * own)) ** 40;
    setEuler(out, limb, (-0.3 * s.amp + Math.sin(t * 0.7 + ph * own) * 0.03) * scale, 0, side * (flick * 0.45 + Math.sin(t * 0.5 + ph + own) * 0.03) * scale);
  }
  setLimb(out, LIMB.tail2, AXIS.y, Math.sin(s.phase * 0.5 + t * 0.6 - 1.2) * (0.2 + 0.4 * s.amp) * scale);
  setEuler(out, LIMB.jaw, (s.amp * 0.1 * (0.5 + 0.5 * Math.sin(t * 13)) + Math.max(0, Math.sin(t * 0.4 + ph)) ** 6 * 0.08 * calm) * scale, 0, 0);
}

// ---- Turning (2026-11-29, the user: "We need to enhance turning animations for monsters/creatures") ------------------------------------------
// A creature snapped to each new heading, or swung to it at one quick rate whatever its size, and in a fight it never turned at all but slid from
// square to square. Now a body turns as a body does: it gathers speed into a turn and brakes onto the new heading (`turnStep`: never past it), and
// the bigger it is the slower it can turn and the longer it takes to get going (`turnStyleOf`: about two thirds of a second to turn right about at a
// person's size, a second and a half for a rancor, several for a krayt dragon). Whoever moves a creature turns it with `turnStep` and, while it
// still faces well away from its way, walks it on at what `turnPace` leaves, so that a big beast stops at a corner and steps round instead of
// sliding sideways; and the figure (models.tsx Mover) turns at the same rates whatever moves it. While it turns, its feet step as if it walked
// (a turn on the spot moves its feet round its own reach), and its head and forequarters lead (`turnLead`: the neck and head turned into the turn,
// ahead of the body, the more the faster it turns, the tail swung out the other way; a flier banks into it).
// (`exact`: its group is turned at these rates already, a mount under a rider: the body follows its group exactly and only its feet and head show the turn)
export interface TurnStyle { rate: number; accel: number; reach: number; exact?: boolean }
export interface Turning { yaw: number; rate: number }
// (radians a second at a person's size, and the size it is for, in metres)
export const TURN_RATE = 6.5;
const TURN_SIZE = 1.8;
export const wrapYaw = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
// The turning of a body `metres` big (its height, or its length if it is long and low), whose feet are about `reach` units from its middle
export function turnStyleOf(metres: number, reach = 0.25): TurnStyle {
  const m = Math.max(0.3, metres);
  const rate = Math.max(0.5, Math.min(9, TURN_RATE * Math.pow(TURN_SIZE / m, 0.7)));
  return { rate, accel: (rate * 4) / (1 + m / 8), reach: Math.max(0.05, reach) };
}
// One frame of a turn toward `want` (radians, as rotation.y): the turning speeds up at the style's acceleration toward its top rate, and slows as
// the heading nears, so that it stops on it (the speed at which it could still brake in time); a body turned the other way first slows, then turns
export function turnStep(t: Turning, want: number, dt: number, s: TurnStyle): Turning {
  if (dt <= 0) return t;
  const d = wrapYaw(want - t.yaw);
  if (Math.abs(d) < 1e-4 && Math.abs(t.rate) < 0.05) return { yaw: wrapYaw(want), rate: 0 };
  const aim = Math.sign(d) * Math.min(s.rate, Math.sqrt(2 * s.accel * Math.abs(d)));
  // (braking is quicker than setting off)
  const most = s.accel * dt * (Math.abs(aim) < Math.abs(t.rate) || Math.sign(aim) !== Math.sign(t.rate) ? 1.6 : 1);
  const rate = t.rate + Math.max(-most, Math.min(most, aim - t.rate));
  const turned = rate * dt;
  // (it does not swing past the heading: reaching it, it stops there)
  if (Math.sign(turned) === Math.sign(d) && Math.abs(turned) >= Math.abs(d)) return { yaw: wrapYaw(want), rate: 0 };
  return { yaw: wrapYaw(t.yaw + turned), rate };
}
// How much of its pace a creature keeps while it faces `off` radians away from the way it is going: all of it within 30 degrees, none past 95
// (it turns on the spot first), and between, an easing share (a beast walks out of a gentle bend at its pace and pivots at a corner)
export function turnPace(t: Turning, want: number): number {
  const off = Math.abs(wrapYaw(want - t.yaw));
  const [a, b] = [Math.PI / 6, (95 * Math.PI) / 180];
  if (off <= a) return 1;
  if (off >= b) return 0;
  const k = (b - off) / (b - a);
  return k * k * (3 - 2 * k);
}
// The head and forequarters leading a turn, laid over a gait's pose: `lead` is how fast the body is turning against its top rate (-1 to 1,
// positive turning the way rotation.y grows). The chest (which carries the neck and head) and the head turn into the turn, the tail swings out
// the other way (its tip later still), by `scale` (how much of it a body shows). A flier's bank is the body's (`turnBank`), not a limb's.
const TURN_Q = new THREE.Quaternion();
const TURN_P = new THREE.Quaternion();
function yawLimb(out: Pose, limb: number, angle: number) {
  if (Math.abs(angle) < 1e-5) return;
  TURN_Q.setFromAxisAngle(AXIS.y, angle);
  TURN_P.fromArray(out, limb * 4);
  TURN_Q.multiply(TURN_P);
  out.set([TURN_Q.x, TURN_Q.y, TURN_Q.z, TURN_Q.w], limb * 4);
}
export const TURN_LEAD = { chest: 0.32, head: 0.42, tail: -0.38, tail2: -0.22 };
export function turnLead(out: Pose, gait: Gait, lead: number, scale = 1): Pose {
  const k = Math.max(-1, Math.min(1, lead)) * scale;
  if (Math.abs(k) < 1e-4) return out;
  // (a walker such as an AT-AT has its head on a short neck, a roller and a droideka none to speak of)
  const reach = gait === "walker" ? 0.5 : gait === "roll" || gait === "droideka" || gait === "hover" || gait === "glide" ? 0.4 : 1;
  yawLimb(out, LIMB.chest, k * TURN_LEAD.chest * reach);
  yawLimb(out, LIMB.head, k * TURN_LEAD.head * reach);
  yawLimb(out, LIMB.tail, k * TURN_LEAD.tail * reach);
  yawLimb(out, LIMB.tail2, k * TURN_LEAD.tail2 * reach);
  return out;
}
// How far a body leans into a turn about its length (radians, as rotation.z of a figure facing +z, whose left is +x: turning the way rotation.y
// grows is turning left, and leaning left is a negative z): a flier banks hard, a floater a little, what walks hardly at all (its gait's own rock
// does the rest)
export function turnBank(gait: Gait, lead: number): number {
  const k = Math.max(-1, Math.min(1, lead));
  return -k * (gait === "wings" ? 0.42 : gait === "hover" ? 0.14 : gait === "glide" || gait === "slither" ? 0.05 : 0.02);
}

// How far the body of a gait rises (from the ground it stands on) and how far it is rocked about its length (z) and pitched about its
// width (x) just now. A floater rises and falls by the clock and leans into the way it goes; nothing that rolls or glides bobs.
export function bodyOf(gait: Gait, s: Stride, t = 0): { y: number; roll: number; pitch: number } {
  const g = GAITS[gait];
  const float = g.float ? Math.sin(t * 1.6) * g.float : 0;
  return {
    y: bob(s) * g.bob + (g.hover ?? 0) + float,
    roll: Math.sin(s.phase) * s.amp * g.rock,
    pitch: gait === "hover" || gait === "wings" ? Math.min(0.35, s.speed * 0.06) : 0,
  };
}

// A ball that rolls without slipping under a body that turns: it keeps its own turn in the world (the body's turning is taken out), and
// is rolled about the level axis square to the way it moved, by the ground covered over its radius. `world` is the ball's turn in the
// world, kept from frame to frame; the result is the ball's turn in the body's frame (for its limb).
const ROLL_AXIS = new THREE.Vector3();
const ROLL_Q = new THREE.Quaternion();
export function rollBall(world: THREE.Quaternion, moved: { x: number; z: number }, radius: number, body: THREE.Quaternion, out = new THREE.Quaternion()): THREE.Quaternion {
  const d = Math.hypot(moved.x, moved.z);
  if (d > 1e-6 && d < 3) {
    // The axis is up x the way it moved: rolling toward +z turns it about +x
    ROLL_AXIS.set(moved.z / d, 0, -moved.x / d);
    ROLL_Q.setFromAxisAngle(ROLL_AXIS, d / radius);
    world.premultiply(ROLL_Q).normalize();
  }
  return out.copy(body).invert().multiply(world);
}

// ---- Materials ----------------------------------------------------------------------------------------------------------------------

// A copy of a material that turns the limbs of a mesh built with Kit.animated by its pose (set `material.userData.pose`, a quaternion a
// limb). What the material did to its program before (a textured surface's parallax) is kept.
// The joints' pivots (where each limb turns, in the figure's own frame) are in `material.userData.pivots`, three numbers a limb, copied from
// the model (Kit.bake keeps them on its geometry: `geometry.userData.pivots`); a limb's own pivot is also on each of its vertices.
export function limbMaterial<T extends THREE.Material>(base: T): T {
  const m = base.clone() as T;
  const values = restPose();
  const pivots = new Float32Array(LIMBS * 3);
  m.userData.pose = values;
  m.userData.pivots = pivots;
  // the joints each limb hangs from, for the Babylon renderer (babylon.ts LimbPlugin), which turns the limbs in its own shader
  m.userData.limbParents = PARENT;
  const patch = patchOf(base);
  if (patch) shaderPatch(m, patch);
  const lit = base instanceof THREE.MeshLambertMaterial || base instanceof THREE.MeshPhongMaterial;
  const before = base.onBeforeCompile;
  const beforeKey = base.customProgramCacheKey?.();
  const parents = PARENT.map((p, i) => (p >= 0 ? `if (i == ${i}) return ${p};` : "")).join(" ");
  m.onBeforeCompile = (shader, renderer) => {
    before?.call(base, shader, renderer);
    shader.uniforms.uQ = { value: values };
    shader.uniforms.uP = { value: pivots };
    // A quaternion a limb (body: none); the vertex is turned about its pivot, then about each joint it hangs from, the normal with it
    const head = `#include <common>\nattribute float limb;\nattribute vec3 pivot;\nuniform vec4 uQ[${LIMBS}];\nuniform vec3 uP[${LIMBS}];
vec3 lqTurn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
int lqParent(int i) { ${parents} return -1; }
${WAVE_GLSL}`;
    const chain = (point: boolean, v: string) => `{ int li = int(limb + 0.5); if (li > 0) {
  ${point ? `${v} = pivot + lqTurn(uQ[li], ${v} - pivot);` : `${v} = lqTurn(uQ[li], ${v});`}
  int pa = lqParent(li);
  for (int s = 0; s < 5; s++) { if (pa < 0) break; ${point ? `${v} = uP[pa] + lqTurn(uQ[pa], ${v} - uP[pa]);` : `${v} = lqTurn(uQ[pa], ${v});`} pa = lqParent(pa); }
} }`;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", head)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${chain(true, "transformed")}\ntransformed = lqWavePoint(uQ[${WAVE_LIMB}], transformed);`);
    if (lit) shader.vertexShader = shader.vertexShader.replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${chain(false, "objectNormal")}\nobjectNormal = lqWaveNormal(uQ[${WAVE_LIMB}], objectNormal, position.z);`);
  };
  m.customProgramCacheKey = () => `limbs4:${lit ? "lit" : "flat"}:${beforeKey ?? ""}`;
  // A surface whose maps load later hands them to its copies too (surfaces.tsx surfaceMaterial), until the copy is let go
  const followers = (base as THREE.Material & { followers?: Set<THREE.Material> }).followers;
  if (followers) {
    followers.add(m);
    m.addEventListener("dispose", () => followers.delete(m));
  }
  return m;
}

// Writes a pose into the materials of a moving figure
export function applyPose(materials: Iterable<THREE.Material>, p: Pose) {
  for (const m of materials) (m.userData.pose as Float32Array | undefined)?.set(p);
}
// Writes a model's joint pivots into the materials of a moving figure
export function applyPivots(materials: Iterable<THREE.Material>, p: Float32Array) {
  for (const m of materials) (m.userData.pivots as Float32Array | undefined)?.set(p);
}
// A walker's pose at a point of its stride, written into its materials
export function pose(materials: Iterable<THREE.Material>, s: Stride) {
  applyPose(materials, gaitPose("walk", s));
}

// ---- Sitting, standing and playing at a table (2026-10-27; the user: "we need seated NPC assets and the animations for sitting and standing and
// playing the game") ----------------------------------------------------------------------------------------------------------------
// A person at a card table sits on a stool: the whole body drops to the seat, the legs come forward, and the arms do what the game asks.
// `SeatState` is what the map says about a figure (a ref the figure reads each frame, so the map need not redraw); the figure eases
// into the seat (`easeSit`) and out of it, and blends the seated pose over its walking one (`blendPose`).
// Pure but for THREE's quaternions: tests/interiors/limbs.test.ts.

// What the arms rest in: nothing special (`rest`), cards held up before the chest (`hold`), the croupier dealing (`deal`)
export type Act = "rest" | "hold" | "deal";
// One-shot gestures laid over it, each over about a second: drawing a card, pushing chips in, calling (a hand slammed down), folding (the
// hands spread), and thinking (a hand to the chin)
export type Shot = "draw" | "bet" | "call" | "fold" | "think";
export interface SeatState {
  sit: boolean;
  act: Act;
  // The gesture and a number that changes to start it again
  shot?: Shot;
  shotKey?: number;
  // How far the body drops on the seat (in the figure's own units, before its scale), and how many cards it holds up
  drop: number;
  cards: number;
  // On their feet (or seated, for talk): cheering (the arms thrown up and pumping, a bounce: an arena's crowd) or talking (a hand that
  // gestures as they speak, the head nodding), eased in and out (`STAND_ACT_SECONDS`); see `standActPose`
  stand?: StandAct;
}
// (2026-11-02; the user: "NPCs that talk to one another" and an arena's "viewing platform (populate this with NPCs with cheering animations)")
export type StandAct = "cheer" | "talk";
export const STAND_ACT_SECONDS = 0.4;
// The limbs a standing act moves: the arms, the forearms and the head (the legs keep walking or standing)
const ACT_LIMBS = [LIMB.armR, LIMB.armL, LIMB.foreR, LIMB.foreL, LIMB.head, LIMB.armR2, LIMB.armL2, LIMB.foreR2, LIMB.foreL2];
// What the arms do in a standing act at clock `t` (`phase` keeps a crowd from moving as one); `out` holds only the limbs of ACT_LIMBS
export function standActPose(act: StandAct, t: number, phase = 0, out: Pose = restPose()): Pose {
  for (let i = 1; i < LIMBS; i++) out.set([0, 0, 0, 1], i * 4);
  const u = t + phase;
  if (act === "cheer") {
    // Both arms high and pumping, the fists shaken, the head thrown back now and then
    const pump = Math.sin(u * 7.5);
    setEuler(out, LIMB.armR, -2.75 + pump * 0.32, 0, -0.32);
    setEuler(out, LIMB.armL, -2.75 - pump * 0.32 * Math.cos(u * 0.7), 0, 0.32);
    setEuler(out, LIMB.foreR, -0.35 - Math.max(0, pump) * 0.4, 0, 0);
    setEuler(out, LIMB.foreL, -0.35 - Math.max(0, -pump) * 0.4, 0, 0);
    setEuler(out, LIMB.head, -0.22 + Math.sin(u * 1.3) * 0.08, 0, 0);
    // (a second pair of arms pumps against the first: a half beat behind, lower, out to the sides)
    setEuler(out, LIMB.armR2, -1.9 - pump * 0.3, 0, -0.55);
    setEuler(out, LIMB.armL2, -1.9 + pump * 0.3, 0, 0.55);
    setEuler(out, LIMB.foreR2, -0.5 - Math.max(0, -pump) * 0.4, 0, 0);
    setEuler(out, LIMB.foreL2, -0.5 - Math.max(0, pump) * 0.4, 0, 0);
  } else {
    // (a second pair of arms, if there is one, gestures on its own: the left lower hand opens a beat after the right upper one, the right at rest)
    setEuler(out, LIMB.armL2, -0.45 + Math.sin(u * 2.1 + 1.3) * 0.16, -0.1, 0.12 + Math.sin(u * 1.4 + 2.0) * 0.1);
    setEuler(out, LIMB.foreL2, -0.6 + Math.sin(u * 3.0 + 0.8) * 0.25, 0, 0);
    setEuler(out, LIMB.armR2, -0.08 + Math.sin(u * 0.9) * 0.04, 0, -0.05);
    setEuler(out, LIMB.foreR2, -0.15, 0, 0);
    // One hand opens and turns as they speak, the other at rest; the head nods and turns a little
    setEuler(out, LIMB.armR, -0.55 + Math.sin(u * 2.6) * 0.18, 0.15, -0.18 + Math.sin(u * 1.7) * 0.12);
    setEuler(out, LIMB.foreR, -1.0 + Math.sin(u * 3.4) * 0.3, 0, 0);
    setEuler(out, LIMB.armL, -0.12 + Math.sin(u * 1.1) * 0.05, 0, 0.08);
    setEuler(out, LIMB.foreL, -0.25, 0, 0);
    setEuler(out, LIMB.head, Math.sin(u * 3.1) * 0.08, Math.sin(u * 0.9) * 0.12, 0);
  }
  return out;
}
// The limbs of a standing act laid over a pose by `k` (0 to 1): only the arms, forearms and head move
export function overlayAct(base: Pose, act: Pose, k: number, out: Pose = base): Pose {
  for (const i of ACT_LIMBS) {
    QA.set(base[i * 4], base[i * 4 + 1], base[i * 4 + 2], base[i * 4 + 3]);
    QB.set(act[i * 4], act[i * 4 + 1], act[i * 4 + 2], act[i * 4 + 3]);
    QA.slerp(QB, k);
    out.set([QA.x, QA.y, QA.z, QA.w], i * 4);
  }
  return out;
}
export const seatState = (): SeatState => ({ sit: false, act: "rest", drop: 0.22, cards: 0 });
export const SIT_SECONDS = 0.7;
export const STAND_SECONDS = 0.55;
export const SHOT_SECONDS = 1.1;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const smooth = (v: number) => v * v * (3 - 2 * v);
// How far into the seat a figure is after `dt` more seconds (0 standing, 1 seated)
export const easeSit = (amount: number, sitting: boolean, dt: number) => clamp01(amount + (sitting ? 1 / SIT_SECONDS : -1 / STAND_SECONDS) * dt);
// A one-shot's strength `since` seconds after it began: up and down in a smooth swell, nothing before or after
export const envelope = (since: number, length = SHOT_SECONDS) => (since <= 0 || since >= length ? 0 : Math.sin((since / length) * Math.PI) ** 0.8);

const E = new THREE.Euler();
// Cloth that hangs (2026-12-28): each side of a skirt is carried by the thigh under it, most of the way (a stride, a seat, a kneel), so that the leg does not come
// through it; a cape streams out behind with the pace and a start, never forward through the back. `ax`, `az`: how hair would swing just now
const SKIRT_WITH = 0.7;
export function clothSwing(out: Pose, ax: number, az: number, amp: number, run: number, phase: number, still: boolean) {
  for (const [skirt, leg] of [[LIMB.skirtR, LIMB.legR], [LIMB.skirtL, LIMB.legL]] as const) {
    CLOTH_Q.fromArray(out, leg * 4);
    CLOTH_R.identity().slerp(CLOTH_Q, SKIRT_WITH).toArray(out, skirt * 4);
  }
  const back = still ? 0 : Math.max(0, 0.1 * amp + 0.45 * run * amp + ax * 0.8 + Math.sin(2 * phase + 0.4) * 0.05 * amp);
  setEuler(out, LIMB.cape, Math.min(0.9, back), 0, still ? 0 : az * 0.8);
}
const CLOTH_Q = new THREE.Quaternion();
const CLOTH_R = new THREE.Quaternion();
function setEuler(p: Pose, limb: number, x: number, y: number, z: number) {
  Q.setFromEuler(E.set(x, y, z));
  p.set([Q.x, Q.y, Q.z, Q.w], limb * 4);
}
// Seated: the thighs forward, the knees a little apart; the arms by what they are doing (`t` is the clock, for the small movements)
export const SIT_LEG = -1.38;
export function seatedPose(act: Act, t: number, out: Pose = restPose()): Pose {
  for (let i = 1; i < LIMBS; i++) out.set([0, 0, 0, 1], i * 4);
  setEuler(out, LIMB.legR, SIT_LEG, 0, -0.1);
  setEuler(out, LIMB.legL, SIT_LEG, 0, 0.1);
  const sway = Math.sin(t * 1.1) * 0.03;
  switch (act) {
    case "hold":
      // Both hands up before the chest, the cards held between them
      setEuler(out, LIMB.armR, -1.15 + sway, 0, 0.5);
      setEuler(out, LIMB.armL, -1.15 - sway, 0, -0.5);
      break;
    case "deal":
      // One hand holding the deck, the other sweeping out card after card, side to side
      setEuler(out, LIMB.armL, -1.0, 0, -0.4);
      setEuler(out, LIMB.armR, -1.2 + Math.sin(t * 6) * 0.16, 0, -0.1 + Math.sin(t * 3) * 0.55);
      break;
    default:
      // Resting on the table's edge
      setEuler(out, LIMB.armR, -0.62 + sway, 0, -0.12);
      setEuler(out, LIMB.armL, -0.62 - sway, 0, 0.12);
  }
  return out;
}
// What the arms do for a one-shot at its fullest
export function shotPose(shot: Shot, out: Pose = restPose()): Pose {
  for (let i = 1; i < LIMBS; i++) out.set([0, 0, 0, 1], i * 4);
  setEuler(out, LIMB.legR, SIT_LEG, 0, -0.1);
  setEuler(out, LIMB.legL, SIT_LEG, 0, 0.1);
  switch (shot) {
    case "draw":
      // Reaching out over the table for a card, the other hand holding the rest
      setEuler(out, LIMB.armR, -1.85, 0, 0.12);
      setEuler(out, LIMB.armL, -1.15, 0, -0.5);
      break;
    case "bet":
      // Pushing chips into the middle
      setEuler(out, LIMB.armR, -1.7, 0, 0.18);
      setEuler(out, LIMB.armL, -0.7, 0, 0.12);
      break;
    case "call":
      // A hand raised, to come down on the table
      setEuler(out, LIMB.armR, -2.65, 0, -0.35);
      setEuler(out, LIMB.armL, -0.7, 0, 0.12);
      break;
    case "fold":
      // The hands spread, the cards laid down
      setEuler(out, LIMB.armR, -0.9, 0, -0.75);
      setEuler(out, LIMB.armL, -0.9, 0, 0.75);
      break;
    case "think":
      // A hand to the chin
      setEuler(out, LIMB.armR, -2.0, 0, 0.5);
      setEuler(out, LIMB.armL, -0.62, 0, 0.12);
      break;
  }
  return out;
}
// Aboard a craft (2026-10-30; the user: "characters drawn ACCURATELY within their seats"): how someone sits in a seat of a speeder or a boat
// (`seated`: thighs forward, shins down; `astride`: a bike's saddle, the knees out and the feet back, leaning over the bars; `stand`: on a
// deck), and what the hands do (`pilot`: on the controls, `rider`: in the lap or on a rail, `gunner`: both on the gun's grips, raised and
// lowered with its `pitch`, radians up, and the trunk turned at the waist by `twist`, radians about the vertical, toward a gun that has swung
// off the way the legs point; seated, the thighs turned back by `legs` against hips that have turned further, so that the legs stay in the
// hull: models.tsx GunMount). The body itself is set by the map so that the hips sit on the seat (models.tsx Mover)
export type SeatPose = "seated" | "astride" | "stand";
export type SeatRole = "pilot" | "rider" | "gunner";
const TWIST = new THREE.Euler(0, 0, 0, "YXZ");
// A limb's turn about the vertical (`y`, first) with its bend and its spread after it
const turnLimb = (p: Pose, limb: number, x: number, y: number, z: number) => {
  Q.setFromEuler(TWIST.set(x, y, z, "YXZ"));
  p.set([Q.x, Q.y, Q.z, Q.w], limb * 4);
};
export function crewPose(pose: SeatPose, role: SeatRole, t: number, pitch = 0, out: Pose = restPose(), twist = 0, legs = 0): Pose {
  for (let i = 1; i < LIMBS; i++) out.set([0, 0, 0, 1], i * 4);
  const sway = Math.sin(t * 1.3) * 0.025;
  if (pose === "seated") {
    // (in a craft's seat the legs reach forward to the pedals, as in a car's, the shins sloping down: the feet a quarter of a unit under the
    // hips, inside the hull and not hanging out under it; 2026-12-06, the user: "legs poking out of the bottom")
    turnLimb(out, LIMB.legR, -1.52, legs, -0.08);
    turnLimb(out, LIMB.legL, -1.52, legs, 0.08);
    setEuler(out, LIMB.shinR, 0.92, 0, 0);
    setEuler(out, LIMB.shinL, 0.92, 0, 0);
  } else if (pose === "astride") {
    setEuler(out, LIMB.legR, -1.0, 0, -0.42);
    setEuler(out, LIMB.legL, -1.0, 0, 0.42);
    setEuler(out, LIMB.shinR, 1.7, 0, 0);
    setEuler(out, LIMB.shinL, 1.7, 0, 0);
  } else {
    setEuler(out, LIMB.legR, 0.05, 0, -0.08);
    setEuler(out, LIMB.legL, -0.12, 0, 0.08);
    setEuler(out, LIMB.shinL, 0.15, 0, 0);
  }
  const lean = pose === "astride" ? 0.38 : 0.06;
  if (role === "gunner") {
    // Both hands on the grips: the arms go up and down with the gun, the head and chest follow it a little
    const p = Math.max(-0.6, Math.min(1.2, pitch));
    turnLimb(out, LIMB.chest, lean * 0.5 - p * 0.25, twist, 0);
    setEuler(out, LIMB.armR, -1.3 - p * 0.85, 0, 0.18);
    setEuler(out, LIMB.armL, -1.3 - p * 0.85, 0, -0.18);
    setEuler(out, LIMB.foreR, -0.45, 0, 0);
    setEuler(out, LIMB.foreL, -0.45, 0, 0);
    setEuler(out, LIMB.head, -p * 0.45 - lean * 0.5, 0, 0);
  } else if (role === "pilot") {
    // (astride, the arms reach down and forward to a bike's bars, which are lower than the shoulders and ahead of the knees)
    setEuler(out, LIMB.chest, lean + sway * 0.5, 0, 0);
    setEuler(out, LIMB.armR, pose === "astride" ? -0.72 : -0.85, 0, pose === "astride" ? -0.22 : 0.05);
    setEuler(out, LIMB.armL, pose === "astride" ? -0.72 : -0.85, 0, pose === "astride" ? 0.22 : -0.05);
    setEuler(out, LIMB.foreR, pose === "astride" ? -0.35 : -0.6, 0, 0);
    setEuler(out, LIMB.foreL, pose === "astride" ? -0.35 : -0.6, 0, 0);
    setEuler(out, LIMB.head, -lean * 0.8, 0, 0);
  } else {
    // A rider looks about now and then; seated, the hands in the lap; standing or astride, a hand on a rail or on the one in front
    setEuler(out, LIMB.chest, lean * 0.6, Math.sin(t * 0.31) * 0.12, 0);
    setEuler(out, LIMB.head, -lean * 0.5, Math.sin(t * 0.23 + 1) * 0.5, 0);
    if (pose === "seated") {
      setEuler(out, LIMB.armR, -0.35 + sway, 0, -0.05);
      setEuler(out, LIMB.armL, -0.35 - sway, 0, 0.05);
      setEuler(out, LIMB.foreR, -1.0, 0, 0);
      setEuler(out, LIMB.foreL, -1.0, 0, 0);
    } else {
      setEuler(out, LIMB.armR, -0.9, 0, -0.25);
      setEuler(out, LIMB.armL, 0.1 + sway, 0, 0.1);
      setEuler(out, LIMB.foreR, -0.5, 0, 0);
    }
  }
  return out;
}

// Both hands on a craft's grips (2026-12-07, the user: on the swoop and the 74-Z the hands came close to the grips but not onto them): the
// right hand reached to `grip` and the left to its mirror (in the figure's own frame, as its joints' `pivots` are: Kit.bake), the trunk leaning
// forward from `lean` as far as it must for the arms to reach (a rider crouched over a bike's bars), `sway` on top, and the head raised to look
// ahead over them. Two-bone: each arm's own lengths from its pivots (the shoulder's, the elbow's, the hand's: `weapon` turns at the right hand),
// the elbows let fall and out. Returns how far the right hand ends from its grip: nothing, unless the grips are out of reach.
const [GS, GE, GH, GC, GT, GU, GF, GD, GP, GW, GR] = Array.from({ length: 11 }, () => new THREE.Vector3());
const [GQc, GQa, GQf] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const GX = new THREE.Vector3(1, 0, 0);
const GRIP_LEAN_MOST = 1.0;
export function reachGrips(p: Pose, pivots: ArrayLike<number>, grip: [number, number, number], lean: number, sway = 0): number {
  const pivot = (v: THREE.Vector3, limb: number, mirror = false) => v.set(pivots[limb * 3] * (mirror ? -1 : 1), pivots[limb * 3 + 1], pivots[limb * 3 + 2]);
  pivot(GC, LIMB.chest);
  // (the grip where the chest's turn leaves it: the hand is reached to it in the frame the arm hangs in)
  const target = (k: number, side: number) => {
    GQc.setFromAxisAngle(GX, -k);
    return GT.set(grip[0] * side, grip[1], grip[2]).sub(GC).applyQuaternion(GQc).add(GC);
  };
  // The lean: the least from `lean` that brings the right grip within reach
  pivot(GS, LIMB.armR);
  pivot(GE, LIMB.foreR);
  pivot(GH, LIMB.weapon);
  const reach = (GS.distanceTo(GE) + GE.distanceTo(GH)) * 0.97;
  let k = lean;
  while (k < GRIP_LEAN_MOST && target(k, 1).distanceTo(GS) > reach) k += 0.02;
  setEuler(p, LIMB.chest, k + sway, 0, 0);
  setEuler(p, LIMB.head, -k * 0.85, 0, 0);
  let miss = 0;
  for (const side of [1, -1]) {
    // (the right arm's pivots, or the left's: its hand is the right's mirror)
    pivot(GS, side > 0 ? LIMB.armR : LIMB.armL);
    pivot(GE, side > 0 ? LIMB.foreR : LIMB.foreL);
    pivot(GH, LIMB.weapon, side < 0);
    const t = target(k + sway, side);
    const u0 = GU.subVectors(GE, GS);
    const f0 = GF.subVectors(GH, GE);
    const l1 = u0.length(), l2 = f0.length();
    const to = GD.subVectors(t, GS);
    const d = Math.min(l1 + l2 - 0.002, Math.max(Math.abs(l1 - l2) + 0.01, to.length()));
    to.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    // (the elbow out to its own side and down, a little back)
    GP.set(side > 0 ? -0.55 : 0.55, -0.8, -0.25);
    GP.addScaledVector(to, -GP.dot(to)).normalize();
    const elbow = GW.copy(GS).addScaledVector(to, a).addScaledVector(GP, h);
    GQa.setFromUnitVectors(u0.normalize(), GP.subVectors(elbow, GS).normalize());
    // (the forearm from the elbow to the grip, in the frame the upper arm's turn leaves it)
    const hand = GR.copy(GS).addScaledVector(to, d).sub(elbow).normalize().applyQuaternion(GQc.copy(GQa).invert());
    GQf.setFromUnitVectors(f0.normalize(), hand);
    setLimbQuaternion(p, side > 0 ? LIMB.armR : LIMB.armL, GQa);
    setLimbQuaternion(p, side > 0 ? LIMB.foreR : LIMB.foreL, GQf);
    if (side > 0) miss = Math.max(0, t.distanceTo(GS) - (l1 + l2));
  }
  return miss;
}

const QA = new THREE.Quaternion();
const QB = new THREE.Quaternion();
// Each limb of `a` turned toward `b` by `k` (0 to 1) into `out` (which may be `a`)
export function blendPose(a: Pose, b: Pose, k: number, out: Pose = restPose()): Pose {
  for (let i = 0; i < LIMBS; i++) {
    QA.set(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]);
    QB.set(b[i * 4], b[i * 4 + 1], b[i * 4 + 2], b[i * 4 + 3]);
    QA.slerp(QB, k);
    out.set([QA.x, QA.y, QA.z, QA.w], i * 4);
  }
  return out;
}

// ---- How a person moves and fights (2026-10-30; the user: "proper character positions for prone/crouch/walk/run/jump movements, with
// relevant arm and body positions for carrying pistols/rifles/carbines/etc, plus recoil animations ... a range of lightsabre animations for
// the variety of lightsabre forms"). A jointed person (the limbs above, built by models.tsx buildHumanoid) is posed each frame from its
// stride and what the scene says it is doing (`Motion`, a ref the scene writes): standing, crouched or prone; in the air; carrying its
// weapon or holding it ready, aimed up or down; the kick of a shot (stronger for a heavier gun); a strike of its blade, in the style of
// the lightsaber form it fights in; a parry held up; a flinch when hit. What the hands hold sets the arms (`Hold`); a two-handed grip
// moves both arms alike, so the hands stay on the weapon. Angles are radians in the figure's frame (it faces +z, its right is -x):
// about x, negative raises a limb forward (and bends an elbow up), positive leans the chest forward; about y, positive turns to the
// figure's left; about z, positive tips the top to the figure's right. Pure but for THREE's quaternions: tests/interiors/limbs.test.ts.

// What the hands hold, from the outfit's `hand`: nothing (the arms swing), something carried before the body (a tray, a datapad, a tool,
// an instrument: the arms keep still), a pistol (one hand, the other free), a rifle or carbine or bowcaster (both hands), a lightsaber
// (both hands on the hilt; one-handed in some forms), a one-handed blade or axe, a staff, pike or gaffi stick, a thing to throw (2026-11-30: a net, a
// bolas, a chakram, a dart, an atlatl: in the right hand, cocked by the shoulder when ready)
export type Hold = "none" | "carry" | "pistol" | "rifle" | "saber" | "melee" | "pole" | "throw" | "bow";
export function holdOf(hand: string): Hold {
  if (hand === "pistol") return "pistol";
  if (hand === "bow") return "bow";
  if (hand === "throw") return "throw";
  if (hand === "rifle" || hand === "bowcaster") return "rifle";
  if (hand === "saber" || hand === "saber2") return "saber";
  if (hand === "vibro" || hand === "axe") return "melee";
  if (hand === "pike" || hand === "staff" || hand === "gaffi") return "pole";
  return hand ? "carry" : "none";
}

// How a lightsaber is fought with: one movement style for each family of the forms (shared/data/sw5e/lightsaberForms.json), each with its
// guard and its strikes. Shii-Cho sweeps wide; Makashi fences one-handed, side on, the other hand behind the back; Soresu keeps a tight
// guard and short cuts; Ataru leaps and spins; Shien holds the blade back over the shoulder and Djem So high, both striking hard; Niman is
// balanced; Juyo (and Vaapad) low and fast; Jar'Kai cuts crosswise; Trakata flicks and spins; Sokan lunges.
export type SaberStyle = "shiicho" | "makashi" | "soresu" | "ataru" | "shien" | "djemso" | "niman" | "juyo" | "jarkai" | "trakata" | "sokan";
// (each form of the books, by its name, to the style it is drawn in: how it looks, not what it does in the rules)
export const FORM_STYLE: Record<string, SaberStyle> = {
  "Shii-Cho Form": "shiicho", "Makashi Form": "makashi", "Soresu Form": "soresu", "Ataru Form": "ataru", "Shien Form": "shien", "Djem So Form": "djemso",
  "Niman Form": "niman", "Juyo Form": "juyo", "Vaapad Form": "juyo", "Jar'Kai Form": "jarkai", "Trakata Form": "trakata", "Sokan Form": "sokan",
  "Drallig Form": "makashi", "Twilight Form": "makashi", "Ishu Form": "soresu", "Vonil Form": "niman", "Aqinos Form": "niman", "Trispzest Form": "juyo",
  "Bakuuni Hand Form": "sokan", "Ysannanite Form": "jarkai",
};
export const SABER_STYLES: SaberStyle[] = ["shiicho", "makashi", "soresu", "ataru", "shien", "djemso", "niman", "juyo", "jarkai", "trakata", "sokan"];
// The style someone fights in: the first form they know that has one (a feature or feat named for it), else one by who they are (a Sith or
// an inquisitor fights hard and fast, a Jedi in one of the classic forms), picked by their name so it stays the same
export function saberStyleOf(name: string, known: string[] = []): SaberStyle {
  for (const k of known) {
    const hit = Object.keys(FORM_STYLE).find((f) => k.toLowerCase().includes(f.toLowerCase().replace(/ form$/, "")));
    if (hit) return FORM_STYLE[hit];
  }
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool: SaberStyle[] = /sith|dark|inquisitor|vader/i.test(name) ? ["djemso", "juyo", "shien", "jarkai"] : /jedi|knight|master|padawan|guardian|sentinel|consular/i.test(name) ? ["soresu", "ataru", "shiicho", "makashi", "niman", "shien"] : SABER_STYLES;
  return pool[h % pool.length];
}

// What the scene says a person is doing. Times are seconds on `nowSeconds()`'s clock; `swing` counts the strikes (the style's are taken in
// turn), `kick` is how hard the weapon kicks (0 a hold-out, 1 a heavy repeater)
// (posture: 0 standing, 1 crouched, 2 prone, 3 swimming (2026-10-30): a crawl when it moves, treading water when it does not)
export interface Motion {
  posture: 0 | 1 | 2 | 3;
  ready: boolean;
  // Its weapon drawn (true) or put away on the belt (false): what a belt holds (`stows`) is reached for, a saber's blade lit once it is out and let out before it is put
  // away. Unset, it is in the hand and lit (on the map, whoever is not in a fight has it put away: models.tsx Mover)
  drawn?: boolean;
  pitch: number;
  air: boolean;
  firedAt: number;
  kick: number;
  swingAt: number;
  swing: number;
  blocking: boolean;
  hitAt: number;
  style?: SaberStyle;
  // (how it fights bare-handed, where a scene says so and not its species or its sheet: saberplay.ts fistsOf)
  fists?: Fists;
  // (2026-11-04) what is in the hands, if the figure's own is not what is wanted (the gallery), and where the swings are in their combo
  // (saberplay.ts `beginSwing`: `chain` the move of the combo, `combo` the combo, `prevAt` when the swing before began)
  kit?: SaberKit;
  chain?: number;
  combo?: number;
  prevAt?: number;
  // A move to play, when it began and the one before it (a duel laid out by saberplay.ts `planDuel`, which is told the moves rather than leaving the chain to find them)
  play?: { move: Move; at: number; prev?: { move: Move; at: number } };
  // A blow to meet (2026-12-05, the user: the fighters "are static ... ensure that these animations are ALL present in game"): when it lands, and how many
  // have been met (`parryBlow`). A figure with a blade meets it with the next of its form's and weapon's own guard moves (a double blade's spins), timed so
  // that the blades meet as it lands; one whose weapon has no guard moves raises it to the block and lets it fall again
  parryAt?: number;
  parries?: number;
  // What the hands are about besides the weapon (2026-11-02: a foe's throw, spray, call for help, medpac), begun at `actAt` and lasting
  // `actFor` seconds (its wind-up: shared/logic/shooter.ts SHOOT.act); the follow-through comes after it
  act?: "throw" | "spray" | "call" | "heal" | "cast";
  actAt?: number;
  actFor?: number;
  // What kind of power a "cast" is (2026-12-11, one pose for every power before): each its own gesture (CastKind); unset is the plain one
  cast?: CastKind;
  // On a ladder (2026-11-06, the user: "climbable ladders - generate animations"): how far through its hand-over-hand cycle the climber is, in radians
  // (the map sets it from the height climbed: interiors/transit.ts, LocalMap); unset off a ladder
  climb?: number;
  // Over a thing in the way (2026-12-28, the user's movement labs: `overPose`): a vault, a hand on its top and the legs swung past it, or an edge, hung from by the
  // hands, pulled up to and climbed onto; `u` how far through (0 to 1), set by the map from where the body is on its way
  over?: { how: "vault" | "edge"; u: number };
  // When it came down from a height and rolled out of the fall
  rolledAt?: number;
  // Getting on or off a mount or a speeder: 0 standing beside it to 1 in the saddle (mountPose); unset otherwise
  mount?: number;
  // How a thing is thrown with `act` "throw" (2026-11-30, the user: "None of the thrown weapons are drawn in hand ... ensure that these weapons are unique"): each
  // thrown weapon its own way (ThrowStyle); it leaves the hand as the arm comes through, at `actAt` + `actFor`
  throwing?: ThrowStyle;
  // Nothing in the right hand: what it held has been thrown (it is in the hand again once this is unset: caught, or another drawn)
  empty?: boolean;
  // Caught by a net or a bolas (2026-11-30; the rules data: "restrained until it is freed"): hit at `at`, it goes down (BOUND), its legs bound together
  // ("legs", a bolas: it topples onto its front, the hands out to break the fall) or wrapped in the net ("body": knocked onto its back, the arms up
  // against it); on the ground it struggles, and from `until`, freed, it gets up
  bound?: { at: number; how: "legs" | "body"; until: number };
  // Caught in a blast (a grenade bursting by it, 2026-11-30): thrown back a step and crouched, the arms up before the face, the head turned away
  blastAt?: number;
  // Down (2026-12-12; the to-do: "death and hit-reaction animations"; it was the whole figure tipped over stiff in a third of a second): killed or knocked out
  // at `at`, it crumples, the knees going and the trunk folding, and goes over onto its back or its front (`how`), then lies limp with the eyes shut. From
  // `until`, revived, it gets up again (DOWN, downState; setDown keeps it). A figure without joints (a beast, a droid on wheels) is tipped over whole by Mover
  down?: { at: number; how: "back" | "front"; until?: number; push?: { x: number; z: number } };
  // Thrown or pulled by a power (2026-12-12, the to-do: "targets react: stagger, lift, knock-back for Force powers on people"; the shooter's knock): from `at`
  // for `for` seconds it flies, lifted off its feet, the body tipped the way it goes (`back`: travelling backwards, pushed from in front or pulled from behind)
  // and the arms and legs trailing; then it lands staggering (FLUNG)
  flung?: { at: number; for: number; back: boolean };
  // Off its balance (2026-12-28, the shooter's Unit.off): where its weight is against its feet, in metres forward (`f`) and to its left (`s`). It leans that way,
  // the hips bending against it and the arms going out; the catch-steps are its own walk (the scene moves it) and its planted feet
  tipped?: { f: number; s: number };
  // Held where it stands by a power (a Force grip, a restraint; 2026-12-12): drawn up onto its toes, rigid, the arms pinned and straining against it
  pinned?: boolean;
  // A motion-captured clip to play (2026-12-12; CLIPS, tools/bake-clips.mjs): which, from when, how fast, and whether it goes round or (`hold`) stays on its
  // last frame; laid over all else as it fades in (CLIP_BLEND) and gone as it fades out after its end
  clip?: ClipPlay;
  // Where the figure's parts are this frame, in the world (`Track`): put here by a scene that wants them, written by the figure each frame (models.tsx
  // Mover: trackFigure) so that what it throws leaves its hand and what binds it lies on its body
  track?: Track;
  // What it aims at, in the world (2026-12-03, the user: "The muzzle of weapons SHOULD be facing the EXACT aim direction - the weapon (via character
  // arm movements) should move slightly as aim is adjusted, The arms should move first but for large aim adjustments ... should move the
  // character's body"): put here by the scene; the figure brings its muzzle onto it (aimStep)
  aimAt?: THREE.Vector3 | null;
  // Aiming down the sights (0 to 1, the sim's own: shooter.ts `ads`): the gun lifted until its sights are before the eye (gunArms)
  ads?: number;
  // What it looks at, in the world (2026-12-27: lookStep): put here by a scene that knows (a fighter's nearest foe); unset, it looks at whoever is near and
  // before it (glance). A gun held up to aim has the head for itself
  lookAt?: THREE.Vector3 | null;
}
// A blow coming at a figure, landing at `at` (seconds on nowSeconds()'s clock): it parries it (humanPose), if what is in its hands can
export function parryBlow(m: Motion, at: number): void {
  m.parryAt = at;
  m.parries = (m.parries ?? 0) + 1;
}
// How each thrown weapon is thrown (Motion.throwing): "overhand", the arm drawn back over the shoulder and whipped through (a grenade, an atlatl's
// sling); "twirl", whirled round over the head and let go as the arm sweeps forward (a bolas); "disc", from across the chest, the arm whipped out flat
// (a chakram); "flick", a short snap from by the ear (a dart); "cast", swung up from the hip in both hands, the arms opening as it goes (a net)
export type ThrowStyle = "overhand" | "twirl" | "disc" | "flick" | "cast";

// How a power is cast (Motion.cast): "push", both hands driven out palms first; "pull", both hands out and then drawn back; "lightning", both arms thrown wide and shaking;
// "choke", one hand closing on the air; "heal", both hands cupped at the chest; "shield", one arm raised across the front; "tech", a wrist pad worked with the other hand
export type CastKind = "push" | "pull" | "lightning" | "choke" | "heal" | "shield" | "tech";
// The gesture of a power, from what it does (`kind`: the fights' power kinds, push, pull, heal, buff, restrain ...), its damage type and its name; a tech power with no
// gesture of its own is worked on the wrist pad; the rest are the plain cast (undefined)
export function castKindOf(p: { name?: string; kind?: string; type?: string; tradition?: string }): CastKind | undefined {
  const name = (p.name ?? "").toLowerCase();
  if (p.type === "lightning" || /lightning|storm|shock|electrocut/.test(name)) return "lightning";
  if (p.kind === "push" || /\bpush\b|repulse|thrust|shockwave/.test(name)) return "push";
  if (p.kind === "pull" || /\bpull\b|grasp|snatch/.test(name)) return "pull";
  if (p.kind === "heal" || p.kind === "revive" || p.kind === "cure" || /heal|mend|kolto|cure|restor|revive|rejuvenat/.test(name)) return "heal";
  if (p.kind === "buff" || p.kind === "decoy" || /shield|barrier|ward|armor|deflect|\bblur\b|fortif/.test(name)) return "shield";
  if (p.kind === "restrain" || p.kind === "kill" || /choke|strangle|crush|throttle|suffocat/.test(name)) return "choke";
  if (p.tradition === "tech") return "tech";
  return undefined;
}
// A tabletop fight's log line that says someone casts a power ("X casts Force Push: Y is thrown 10 feet", "X casts Energy Shield and ..."): the power's name and what follows it
export function castLineOf(line: string, caster: string): { power: string; rest: string } | null {
  if (!line.startsWith(`${caster} casts `)) return null;
  const after = line.slice(caster.length + 7);
  const m = /^(.+?)(?=[:,.]| at | and | \(|$)/.exec(after);
  return m ? { power: m[1], rest: after.slice(m[1].length) } : null;
}
// ... and all that is known of it, for how it looks and sounds (weapons.ts powerElementOf): from the caster's own list of powers, else from its name
export interface CastSeenAs { name: string; tradition?: "force" | "tech"; type?: string; kind?: string; radius?: number }
export function castOf(line: string, who: { name: string; powers?: { name: string; tradition?: "force" | "tech"; kind?: string; type?: string; area?: { feet: number; at?: string } }[] }): CastSeenAs | undefined {
  const cast = castLineOf(line, who.name);
  if (!cast) return undefined;
  const p = who.powers?.find((x) => x.name === cast.power);
  return { name: cast.power, tradition: p?.tradition, type: p?.type, kind: p?.kind === "heal" || p?.kind === "buff" ? p.kind : undefined, radius: p?.area ? p.area.feet / 5 : undefined };
}
// The world points of a figure (trackFigure): the right hand (where it holds what it throws), the top of the head, the neck, the front of the chest, the
// hips, the knees and the feet (each between the two legs'); `size` turns an item's metres into the world's at this figure's scale (as a held item is
// drawn: the species' scale, the figure's), `at` when it was last written
// ---- What glows lights what is round it (2026-12-03, the user: "blaster fire (and other relevant shots + light weapons - ie. lightsabres of ALL varieties)
// should emit light using babylon.js features (see the implementation of lighted building signs)") ----
// Every lit blade a figure holds (any saber, a double's, a second blade, a lightwhip: models.tsx marks it where it is drawn, Mover keeps it where the
// hand has it) and anything else that glows in flight (the gallery's bolts) is in GLOWS; a scene's GlowLights (siteAssets.tsx) lights the nearest of
// them through its pool of clustered lights, as the signs are lit. `seen`: when it was last put where it is (one not seen this last moment is not drawn).
export interface Glow { at: THREE.Vector3; color: string; intensity: number; distance: number; seen: number }
export const GLOWS = new Set<Glow>();
// (for scripts: what glows now, e2e and a look in the browser)
if (typeof window !== "undefined") (window as unknown as { __glows?: Set<Glow> }).__glows = GLOWS;
// (`muzzle`: where a held gun's shots leave, a bow's arrow; the hand where nothing is marked)
export interface Track { muzzle: THREE.Vector3; hand: THREE.Vector3; head: THREE.Vector3; neck: THREE.Vector3; chest: THREE.Vector3; hips: THREE.Vector3; knees: THREE.Vector3; feet: THREE.Vector3; size: number; at: number }
export const tracker = (): Track => ({ muzzle: new THREE.Vector3(), hand: new THREE.Vector3(), head: new THREE.Vector3(), neck: new THREE.Vector3(), chest: new THREE.Vector3(), hips: new THREE.Vector3(), knees: new THREE.Vector3(), feet: new THREE.Vector3(), size: 0, at: -1 });
// How long a figure caught by a net or a bolas takes to go down (the fall gathering speed) and to get up again once freed (seconds)
export const BOUND = { fall: 0.55, rise: 0.95 };
// How far down it is (0 standing, 1 on the ground) and in which part of it
export function boundFall(b: Motion["bound"], now: number): { k: number; phase: "falling" | "down" | "rising" } {
  if (!b || now < b.at) return { k: 0, phase: "down" };
  if (now >= b.until) {
    const r = (now - b.until) / BOUND.rise;
    return r >= 1 ? { k: 0, phase: "rising" } : { k: 1 - smoothK(r), phase: "rising" };
  }
  const since = now - b.at;
  return since < BOUND.fall ? { k: (since / BOUND.fall) ** 2, phase: "falling" } : { k: 1, phase: "down" };
}
// The joints of a bound figure: going down, on the ground struggling (`t` the clock), getting up
function boundPose(how: "legs" | "body", phase: "falling" | "down" | "rising", t: number): Keyed {
  if (how === "legs") {
    // (the legs held together at the ankles whatever else they do)
    if (phase === "falling") return { legR: [0, 0, 0.07], legL: [0, 0, -0.07], shinR: [0.05, 0, 0], shinL: [0.05, 0, 0], armR: [-2.5, 0, -0.3], armL: [-2.5, 0, 0.3], foreR: [-0.25, 0, 0], foreL: [-0.25, 0, 0], head: [-0.45, 0, 0] };
    if (phase === "rising") return { legR: [-1.1, 0, 0.05], legL: [-1.1, 0, -0.05], shinR: [1.6, 0, 0], shinL: [1.6, 0, 0], armR: [-1.0, 0, 0], armL: [-1.0, 0, 0], chest: [-0.3, 0, 0] };
    // (face down, up on the elbows, twisting to reach back at its ankles, the bound legs kicking as one)
    const kick = Math.max(0, Math.sin(t * 5.2));
    const twist = Math.sin(t * 2.6);
    return { legR: [0.28 * kick, 0, 0.07], legL: [0.28 * kick, 0, -0.07], shinR: [0.5 * kick, 0, 0], shinL: [0.5 * kick, 0, 0], chest: [-0.55, 0.32 * twist, 0], head: [-0.55, -0.3 * twist, 0], armR: [-1.55 + 0.3 * twist, 0, -0.25], armL: [-1.55 - 0.3 * twist, 0, 0.25], foreR: [-1.1, 0, 0], foreL: [-1.1, 0, 0] };
  }
  // A net: the arms up before the face as it strikes, the knees giving; on its back under it, curled up, pushing at it and kicking
  if (phase === "falling") return { armR: [-2.0, 0, -0.45], armL: [-2.0, 0, 0.45], foreR: [-1.7, 0, 0], foreL: [-1.7, 0, 0], legR: [-0.45, 0, -0.08], legL: [-0.25, 0, 0.08], shinR: [0.8, 0, 0], shinL: [0.5, 0, 0], head: [0.35, 0, 0], chest: [0.25, 0, 0] };
  if (phase === "rising") return { legR: [-1.2, 0, -0.1], legL: [-1.2, 0, 0.1], shinR: [1.7, 0, 0], shinL: [1.7, 0, 0], chest: [0.5, 0, 0], armR: [-0.6, 0, -0.3], armL: [-0.6, 0, 0.3] };
  const a = Math.sin(t * 4.4);
  const b = Math.sin(t * 3.1 + 1.3);
  return { chest: [0.35 + 0.1 * a, 0.25 * b, 0], head: [0.3, -0.3 * b, 0], armR: [-1.35 + 0.3 * a, 0, -0.35], armL: [-1.35 - 0.3 * a, 0, 0.35], foreR: [-1.25 - 0.2 * a, 0, 0], foreL: [-1.25 + 0.2 * a, 0, 0], legR: [-0.75 + 0.35 * b, 0, -0.1], legL: [-0.75 - 0.35 * b, 0, 0.1], shinR: [1.15 - 0.3 * b, 0, 0], shinL: [1.15 + 0.3 * b, 0, 0] };
}
// How long a blast throws a figure back (seconds)
export const BLAST_FOR = 0.9;

export * from "./falls";

// ---- Arms built bent (2026-12-12) ----
// A person's arms are built posed for what the hand holds (models.tsx buildHumanoid: a long gun shouldered, a saber held up before the body, a tray, a datapad), and every
// pose turns them from there. The fallen, the flung and the held are written for arms that hang (as an empty-handed person's are built): `unbendOf` is how far each
// arm, the upper arm and then the forearm, must be turned from how it was built to hang, found from where the figure's own shoulders, elbows and hands are (its pivots,
// the left hand's mark). Laid under those poses as they take hold (humanPose), so a trooper who falls drops the rifle's grip and lies as anyone does
export interface Unbend { armR: THREE.Quaternion; foreR: THREE.Quaternion; armL: THREE.Quaternion; foreL: THREE.Quaternion }
// (how an arm hangs as built empty-handed, models.tsx `hang`: the upper arm down and a little back, the forearm down and a little forward; the right's, -x out)
const HANG_UPPER = new THREE.Vector3(-0.05, -0.22, -0.02).normalize();
const HANG_FORE = new THREE.Vector3(0, -0.18, 0.08).normalize();
export function unbendOf(pv: ArrayLike<number>, handL?: readonly [number, number, number]): Unbend | undefined {
  const P = (l: number) => new THREE.Vector3(pv[l * 3], pv[l * 3 + 1], pv[l * 3 + 2]);
  const side = (shoulder: THREE.Vector3, elbow: THREE.Vector3, hand: THREE.Vector3, mirror: number): [THREE.Quaternion, THREE.Quaternion] | undefined => {
    const upper = elbow.clone().sub(shoulder);
    const fore = hand.clone().sub(elbow);
    if (upper.lengthSq() < 1e-8 || fore.lengthSq() < 1e-8) return undefined;
    const qa = new THREE.Quaternion().setFromUnitVectors(upper.normalize(), HANG_UPPER.clone().setX(HANG_UPPER.x * mirror));
    // (the forearm as built, turned with the upper arm: what turns it onto the hanging forearm)
    const want = HANG_FORE.clone().setX(HANG_FORE.x * mirror).applyQuaternion(qa.clone().invert());
    return [qa, new THREE.Quaternion().setFromUnitVectors(fore.normalize(), want)];
  };
  const r = side(P(LIMB.armR), P(LIMB.foreR), P(LIMB.weapon), 1);
  const l = handL ? side(P(LIMB.armL), P(LIMB.foreL), new THREE.Vector3(...handL), -1) : undefined;
  if (!r || !l) return undefined;
  return { armR: r[0], foreR: r[1], armL: l[0], foreL: l[1] };
}
// Each arm of a pose straightened by `s` (0 as built to 1 hanging) before its own turns: the upper arm turned to hang (qa) and then as the pose has it, and the
// forearm turned to hang (qf) and then as the pose has it in the hanging upper arm's frame (qa⁻¹ · pose · qa), so a pose written for hanging arms comes out as written
const UQ = { a: new THREE.Quaternion(), f: new THREE.Quaternion(), inv: new THREE.Quaternion(), cur: new THREE.Quaternion(), id: new THREE.Quaternion() };
function straightenArms(out: Pose, u: Unbend, s: number): void {
  for (const [arm, fore, qa, qf] of [[LIMB.armR, LIMB.foreR, u.armR, u.foreR], [LIMB.armL, LIMB.foreL, u.armL, u.foreL]] as const) {
    const a = UQ.a.copy(UQ.id).slerp(qa, s);
    const f = UQ.f.copy(UQ.id).slerp(qf, s);
    UQ.cur.fromArray(out, arm * 4).multiply(a);
    out.set([UQ.cur.x, UQ.cur.y, UQ.cur.z, UQ.cur.w], arm * 4);
    UQ.cur.fromArray(out, fore * 4);
    UQ.inv.copy(a).invert().multiply(UQ.cur).multiply(a).multiply(f);
    out.set([UQ.inv.x, UQ.inv.y, UQ.inv.z, UQ.inv.w], fore * 4);
  }
}

// ---- Motion-captured clips (2026-12-12) ----
// Quaternius' Universal Animation Library (CC0), baked by tools/bake-clips.mjs into shared/art/clips.json: for each clip, at `fps`, the turn of each joint
// (written for arms that hang, as the fallen's: straightenArms) and the body as a whole: [drop (a share of the hips' height), tip forward, turn, roll]
interface ClipData { seconds: number; loop: boolean; keys: Record<string, number[][]>; body: number[][] }
const CLIP_DATA = clipsJson as unknown as { fps: number; joints: string[]; clips: Record<string, ClipData> };
export const CLIP_FPS = CLIP_DATA.fps;
export const CLIPS: Record<string, ClipData> = CLIP_DATA.clips;
const CLIP_JOINTS = CLIP_DATA.joints as Joint[];
// (`until`: told to stop, it fades out from then; setClip keeps a scene's)
export interface ClipPlay { name: string; at: number; speed?: number; loop?: boolean; hold?: boolean; until?: number }
// How long a clip takes to fade in over what the figure is doing, and out again after its end (seconds)
export const CLIP_BLEND = 0.15;
// Where a clip is: how much of the body it has (`k`, 0 to 1) and its frame (fractional); null before it, after it has faded out, or when it is not baked
export function clipState(c: ClipPlay | undefined, now: number): { k: number; frame: number } | null {
  const clip = c ? CLIPS[c.name] : undefined;
  if (!c || !clip) return null;
  const since = (now - c.at) * (c.speed ?? 1);
  if (since < 0) return null;
  let k = Math.min(1, since / CLIP_BLEND);
  if (c.until !== undefined && now > c.until) {
    k = Math.min(k, 1 - (now - c.until) / CLIP_BLEND);
    if (k <= 0) return null;
  }
  const last = clip.body.length - 1;
  if (c.loop ?? clip.loop) return { k, frame: ((since * CLIP_FPS) % last + last) % last };
  if (since <= clip.seconds || c.hold) return { k, frame: Math.min(last, since * CLIP_FPS) };
  const out = 1 - (since - clip.seconds) / CLIP_BLEND;
  return out > 0 ? { k: Math.min(k, out), frame: last } : null;
}
// A clip's joints and body at a frame, between its two nearest keys
export function clipPose(name: string, frame: number): { keyed: Keyed; body: [number, number, number, number] } {
  const clip = CLIPS[name];
  const i = Math.max(0, Math.min(clip.body.length - 1, Math.floor(frame)));
  const j = Math.min(clip.body.length - 1, i + 1);
  const u = Math.max(0, Math.min(1, frame - i));
  const mix3 = (a: number[], b: number[]): J3 => [a[0] + wrapTurn(b[0] - a[0]) * u, a[1] + wrapTurn(b[1] - a[1]) * u, a[2] + wrapTurn(b[2] - a[2]) * u];
  const keyed: Keyed = {};
  for (const jn of CLIP_JOINTS) keyed[jn] = mix3(clip.keys[jn][i], clip.keys[jn][j]);
  const [a, b] = [clip.body[i], clip.body[j]];
  return { keyed, body: [a[0] + (b[0] - a[0]) * u, a[1] + wrapTurn(b[1] - a[1]) * u, a[2] + wrapTurn(b[2] - a[2]) * u, a[3] + wrapTurn(b[3] - a[3]) * u] };
}
// Keeps a scene's clip (Motion.clip) to what it wants each frame: `name` begins it (looping, or once) unless it is already playing; nothing (undefined) stops
// it, fading out (a stopped clip's record goes once it has)
export function setClip(m: Motion, name: string | undefined, now: number, loop = false): void {
  const c = m.clip;
  if (name) {
    if (!c || c.name !== name || c.until !== undefined) m.clip = { name, at: now, loop };
  } else if (c && c.until === undefined) m.clip = { ...c, until: now };
  else if (c && !clipState(c, now)) m.clip = undefined;
}
// Which clip a hit plays (a blow to the chest or the head, by when it landed: not the same every time), and the death that goes over backwards
export const hitClipOf = (at: number): string => (Math.floor(at * 7.3) % 3 === 0 ? "Hit_Head" : "Hit_Chest");
export const DEATH_CLIP = "Death01";
// The empty-handed cast (2026-12-13; the hand is thrust out PLAIN_CAST_AT seconds in, when the power goes) and a blade's heavy blow
export const PLAIN_CAST_CLIP = "Spell_Simple_Shoot";
export const PLAIN_CAST_AT = 0.25;
export const HEAVY_CLIP = "Sword_Attack";
// The clips a scene plays for what a figure does (2026-12-24): reloading a gun (the shooter, the tabletop fight's "X reloads"), kneeling to patch up one who is
// down or work at something on the ground, using something (a medpac, a stim, a console), talking on its feet (models.tsx Mover, a person's StandAct "talk").
// PICKUP_CLIP is baked for loot and things taken from a table, not wired yet
export const RELOAD_CLIP = "Pistol_Reload";
export const KNEEL_CLIP = "Fixing_Kneeling";
export const PICKUP_CLIP = "PickUp_Table";
export const USE_CLIP = "Interact";
export const TALK_CLIP = "Idle_Talking_Loop";
// (how much of the body a hit's clip takes: the rest is what the figure was doing, so one aiming keeps its aim through it)
export const HIT_WEIGHT = 0.75;

// ---- Walking on feet (2026-12-27: the two movement labs of the user's; the feet slid along the ground, 60% and more of the way) ----
// The legs of a walk, a jog, a sprint and a crouched walk, motion-captured (the same library, tools/bake-clips.mjs): one round of the legs each, from the
// moment the right foot touches down. `stride` is the ground covered in a round and `air` how far the lower foot is off the ground, as shares of the hips'
// height; `down` whether the right and the left foot bear weight. The legs go round once for each stride covered (advance), which is what keeps a planted foot still
interface GaitClip { seconds: number; stride: number; keys: Record<string, number[][]>; air: number[]; down: number[][] }
const FOOT_GAITS = (clipsJson as unknown as { gaits: Record<"walk" | "jog" | "sprint" | "crouch", GaitClip> }).gaits;
const GAIT_NAMES = ["walk", "jog", "sprint", "crouch"] as const;
const GAIT_JOINTS = ["legR", "legL", "shinR", "shinL", "footR", "footL"] as const;
// How much of each at a speed (squares a second) and a crouch: the map's usual pace (3.5) is a jog of 5 m/s, its run (7) a sprint
export function gaitShares(speed: number, crouch: number): [number, number, number, number] {
  const run = smoothK((speed - 1.2) / 2), dash = smoothK((speed - 4) / 2.5);
  // (the library's crouched walk sits nearly on its heels: a share of it with the upright one is as low as the game's crouch)
  const low = crouch * 0.62 * (1 - 0.3 * smoothK((speed - 1) / 1.5));
  return [(1 - run) * (1 - low), run * (1 - dash) * (1 - low), run * dash * (1 - low), low];
}
// How full the step is: from a standstill the first steps are short
export const treadOf = (amp: number) => smoothK(amp / 0.32);
// The ground one round of the legs covers, as a share of the hips' height
export function strideLength(s: Stride, crouch = 0): number {
  const w = gaitShares(s.speed, crouch);
  let len = 0;
  for (let i = 0; i < 4; i++) len += w[i] * FOOT_GAITS[GAIT_NAMES[i]].stride;
  return len * Math.max(0.35, treadOf(s.amp));
}
const GAIT_NOW = { keys: {} as Record<(typeof GAIT_JOINTS)[number], J3>, air: 0, down: [0, 0] as [number, number] };
// (a figure rises and falls about half as far as the library's, whose jog is a bounding one: the mean sink of each gait's hips, as shares of their height,
// worked out once from a figure's own legs)
const BOUNCE = 0.5;
let gaitSinks: number[] | null = null;
function meanSink(w: readonly number[], pv: Float32Array): number {
  gaitSinks ??= GAIT_NAMES.map((name) => {
    const c = FOOT_GAITS[name], p = restPose(), v = new THREE.Vector3();
    let sum = 0;
    c.air.forEach((air, i) => {
      for (const j of GAIT_JOINTS) setEuler(p, LIMB_OF[j], c.keys[j][i][0], c.keys[j][i][1], c.keys[j][i][2]);
      sum += lowestSole(p, pv, v) / pv[LIMB.legR * 3 + 1] - air;
    });
    return sum / c.air.length;
  });
  return w.reduce((n, k, i) => n + k * gaitSinks![i], 0);
}
const lowestSole = (p: Pose, pv: Float32Array, v: THREE.Vector3) => Math.min(posedPoint(p, pv, LIMB.footR, solePoint(pv, LIMB.footR, "heel"), v).y, posedPoint(p, pv, LIMB.footR, solePoint(pv, LIMB.footR, "ball"), v).y, posedPoint(p, pv, LIMB.footL, solePoint(pv, LIMB.footL, "heel"), v).y, posedPoint(p, pv, LIMB.footL, solePoint(pv, LIMB.footL, "ball"), v).y);
function footGait(s: Stride, crouch: number): typeof GAIT_NOW {
  const w = gaitShares(s.speed, crouch);
  // (the right foot touches down where the old swing had it furthest forward: the arms, the hair and the sway go by the same phase)
  const u = (((s.phase - Math.PI * 1.5) / (Math.PI * 2)) % 1 + 1) % 1;
  const g = GAIT_NOW;
  for (const j of GAIT_JOINTS) g.keys[j] = [0, 0, 0];
  g.air = 0;
  g.down = [0, 0];
  for (let i = 0; i < 4; i++) {
    if (w[i] < 0.001) continue;
    const c = FOOT_GAITS[GAIT_NAMES[i]];
    const n = c.air.length, at = u * n, a = Math.floor(at) % n, b = (a + 1) % n, f = at - Math.floor(at);
    for (const j of GAIT_JOINTS) for (let x = 0; x < 3; x++) g.keys[j][x] += w[i] * (c.keys[j][a][x] + (c.keys[j][b][x] - c.keys[j][a][x]) * f);
    g.air += w[i] * (c.air[a] + (c.air[b] - c.air[a]) * f);
    for (const x of [0, 1]) g.down[x] += w[i] * c.down[a][x];
  }
  return g;
}
// The points of a sole that touch the ground, by the ankle's pivot: the heel and the ball of the foot
const SOLE = { heel: -0.055, ball: 0.1 };
export const solePoint = (pv: Float32Array, foot: number, part: keyof typeof SOLE): [number, number, number] => [pv[foot * 3], 0, pv[foot * 3 + 2] + SOLE[part] * ((pv[LIMB.legR * 3 + 1] || 0.56) / 0.56)];
// Feet kept where they are put. After the body has been placed, each foot that bears weight stays at the point of the ground it came down on (the leg reaches
// for it from the hip: twoBone), a foot that lifts comes back to its stride, and one that stands steps round when the body has turned or moved too far over it.
// Going sideways the feet go the way the body goes; on stairs and slopes each foot is on its own tread, the hips sunk to the lower one
export interface Footing { k: number; hip: number; theta: number; feet: { on: boolean; x: number; z: number; yaw: number; ox: number; oz: number; oyaw: number; gy: number; step: number; spent: boolean; from: [number, number, number] }[] }
export const footing = (): Footing => ({ k: 0, hip: 0, theta: 0, feet: [0, 1].map(() => ({ on: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, oyaw: 0, gy: 0, step: -1, spent: false, from: [0, 0, 0] })) });
export type GroundAt = (x: number, z: number, stepped: boolean) => number;
export const FEET = { near: 16, reach: 0.34, stray: 0.1, turn: 0.5, step: 0.24, lift: 0.05 };
const FW = { a: new THREE.Vector3(), b: new THREE.Vector3(), h: new THREE.Vector3(), H: new THREE.Vector3(), K: new THREE.Vector3(), A: new THREE.Vector3(), T: new THREE.Vector3(), pole: new THREE.Vector3(), w: new THREE.Vector3(), inv: new THREE.Matrix4(), q: new THREE.Quaternion(), foot: new THREE.Quaternion(), yaw: new THREE.Quaternion(), Y: new THREE.Vector3(0, 1, 0) };
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
// (`world`: the body's matrix in the world, `base` the height of the ground it stands on there, `yaw` the way it faces, `want` whether its feet are to be kept)
export function footwork(F: Footing, pose: Pose, pv: Float32Array, root: Root, o: { world: THREE.Matrix4; base: number; yaw: number; dir: number; want: boolean; dt: number; ground?: GroundAt | null }): void {
  F.k += ((o.want ? 1 : 0) - F.k) * (1 - Math.exp(-o.dt * 12));
  if (!o.want && F.k < 0.01) { F.k = 0; F.hip = 0; for (const f of F.feet) { f.on = false; f.step = -1; f.ox = f.oz = f.oyaw = f.gy = 0; } return; }
  const tread = root.tread ?? 0;
  const walking = tread > 0.5;
  F.theta += wrapPi(o.dir * tread - F.theta) * (1 - Math.exp(-o.dt * 12));
  const theta = F.theta * F.k;
  const w = FW;
  w.inv.copy(o.world).invert();
  const e = o.world.elements;
  const size = Math.hypot(e[0], e[1], e[2]);
  const sc = (pv[LIMB.legR * 3 + 1] / 0.56) * size;
  const under = o.ground ? o.ground(e[12], e[14], false) : 0;
  const [sin, cos] = [Math.sin(theta), Math.cos(theta)];
  let sink = 0;
  for (const i of [0, 1]) {
    const [leg, shin, foot] = i ? [LIMB.legL, LIMB.shinL, LIMB.footL] : [LIMB.legR, LIMB.shinR, LIMB.footR];
    const f = F.feet[i];
    w.H.fromArray(pv, leg * 3); w.K.fromArray(pv, shin * 3); w.A.fromArray(pv, foot * 3);
    posedPoint(pose, pv, shin, [w.A.x, w.A.y, w.A.z], w.a);
    posedPoint(pose, pv, foot, solePoint(pv, foot, "ball"), w.b);
    posedPoint(pose, pv, foot, solePoint(pv, foot, "heel"), w.h);
    posedPoint(pose, pv, leg, [w.K.x, w.K.y, w.K.z], w.pole).sub(w.T.copy(w.H).add(w.a).multiplyScalar(0.5));
    w.pole.z += 0.04;
    // (the stride turned the way it goes, the knees half as far, the feet passing one before the other and not through each other)
    let [sx, sz] = [0, 0];
    if (Math.abs(theta) > 0.02) {
      const [x, z] = [w.a.x - w.H.x, w.a.z - w.H.z];
      sx = x * cos + z * sin - x;
      sz = -x * sin + z * cos - z + (i ? -1 : 1) * Math.sin(theta) * 0.06;
      w.pole.applyAxisAngle(w.Y, theta / 2);
    }
    w.a.x += sx; w.a.z += sz; w.b.x += sx; w.b.z += sz; w.h.x += sx; w.h.z += sz;
    w.a.applyMatrix4(o.world); w.b.applyMatrix4(o.world); w.h.applyMatrix4(o.world);
    // (a foot the body has gone too far past lets go for the rest of its step: the quicker the walk, the shorter its time on the ground)
    const bears = walking ? (root.down?.[i] ?? 0) > 0.5 : true;
    if (!bears || !walking) f.spent = false;
    const contact = bears && !f.spent;
    const max = FEET.reach * sc;
    let up = 0;
    if (f.on && Math.hypot(f.x - w.b.x, f.z - w.b.z) > 3 * max) f.on = false;
    if (!f.on && contact) {
      // (put down where it is)
      f.on = true; f.step = -1;
      f.x = w.b.x + f.ox; f.z = w.b.z + f.oz; f.yaw = o.yaw + f.oyaw;
    } else if (f.on && !contact) { f.on = false; f.step = -1; }
    if (f.on && f.step < 0) {
      f.ox = f.x - w.b.x; f.oz = f.z - w.b.z; f.oyaw = wrapPi(f.yaw - o.yaw);
      const far = Math.hypot(f.ox, f.oz);
      if (walking && far > max) { f.on = false; f.spent = true; }
      if (far > max) { f.ox *= max / far; f.oz *= max / far; f.x = w.b.x + f.ox; f.z = w.b.z + f.oz; }
      if (Math.abs(f.oyaw) > 0.9) { f.oyaw = Math.sign(f.oyaw) * 0.9; f.yaw = o.yaw + f.oyaw; }
      if (!walking && F.feet[1 - i].step < 0 && (far > FEET.stray * sc || Math.abs(f.oyaw) > FEET.turn)) { f.step = 0; f.from = [f.ox, f.oz, f.oyaw]; }
    } else if (f.step >= 0) {
      f.step += o.dt / FEET.step;
      const left = 1 - smoothK(f.step);
      f.ox = f.from[0] * left; f.oz = f.from[1] * left; f.oyaw = f.from[2] * left;
      up = Math.sin(Math.PI * Math.min(1, f.step)) * FEET.lift * sc;
      if (f.step >= 1) { f.step = -1; f.x = w.b.x; f.z = w.b.z; f.yaw = o.yaw; f.ox = f.oz = f.oyaw = 0; }
    } else {
      const k = Math.exp(-o.dt * 12);
      f.ox *= k; f.oz *= k; f.oyaw *= k;
    }
    let gy = 0;
    if (o.ground) {
      gy = o.ground(w.b.x + f.ox, w.b.z + f.oz, true) - under;
      if (Math.abs(gy) > 0.5 * sc) gy = 0;
    }
    f.gy += (gy - f.gy) * (1 - Math.exp(-o.dt * 25));
    if (contact) sink = Math.min(sink, f.gy);
    // (a foot that bears weight has its sole on the ground, whatever the body's sway and tilt have done with it)
    const settle = contact && f.step < 0 ? o.base - Math.min(w.b.y, w.h.y) + F.hip : 0;
    w.T.copy(w.a);
    w.T.x += f.ox * F.k; w.T.z += f.oz * F.k; w.T.y += (f.gy - F.hip + up + Math.max(-0.08, Math.min(0.08, settle)) * (walking ? 0.8 : 1)) * F.k;
    const turned = (theta / 3 + f.oyaw * F.k);
    if (w.T.distanceToSquared(w.a) + sx * sx + sz * sz < 1e-9 && Math.abs(turned) < 1e-3) continue;
    w.T.applyMatrix4(w.inv);
    if (walking && f.on && w.T.distanceTo(w.H) > w.H.distanceTo(w.K) + w.K.distanceTo(w.A)) { f.on = false; f.spent = true; }
    w.foot.fromArray(pose, leg * 4).multiply(w.q.fromArray(pose, shin * 4)).multiply(w.q.fromArray(pose, foot * 4)).premultiply(w.yaw.setFromAxisAngle(w.Y, turned));
    const [upper, lower] = twoBone(w.H, w.K, w.A, w.T, w.pole);
    setLimbQuaternion(pose, leg, upper);
    setLimbQuaternion(pose, shin, lower);
    setLimbQuaternion(pose, foot, w.q.copy(upper).multiply(lower).invert().multiply(w.foot));
  }
  F.hip += (sink - F.hip) * (1 - Math.exp(-o.dt * 14));
}

// ---- Looking (2026-12-27: the user's head-led lab) ----
// The eyes go to what is looked at first, the head follows on its neck, and the upper back turns after it when it is well to the side; each as far as it
// can (radians: the eyes in the head, the head and neck together on the chest, the chest on the hips, and a nod down and up). `rate` how fast each follows
export const LOOK = { eyes: 0.38, eyesUp: 0.25, neck: 1.3, chest: 0.5, down: 0.85, up: 0.95, wide: 1.95, rate: { eyes: 22, head: 6.5, chest: 3.2 } };
export interface Look { k: number; yaw: number; pitch: number; chest: number; ey: number; ep: number; at: THREE.Vector3; who: Head | null; until: number; away: boolean }
export const looking = (): Look => ({ k: 0, yaw: 0, pitch: 0, chest: 0, ey: 0, ep: 0, at: new THREE.Vector3(), who: null, until: 0, away: true });
// The heads of the figures about, where they were last drawn (models.tsx Mover), for each other to look at
export interface Head { at: THREE.Vector3; seen: number }
export const HEADS = new Set<Head>();
// Whom someone looks at of those near: the one most before them; someone they stand face to face with for most of the time (with a look away now and then, as
// people talking do), a passer-by with a glance, and someone in a fight (`ready`) at whoever is before them, all the time
export function glance(L: Look, self: Head, yaw: number, ready: boolean, now: number, random: () => number = Math.random): void {
  if (L.who && (now - L.who.seen > 0.5 || L.who.at.distanceTo(self.at) > (ready ? 11 : 4.5))) { L.who = null; L.until = Math.min(L.until, now + 0.3); }
  if (now < L.until) return;
  let best: Head | null = null, score = Infinity, off = 0, near = 0;
  const reach = ready ? 10 : 3.6;
  for (const h of HEADS) {
    if (h === self || now - h.seen > 0.5 || Math.abs(h.at.y - self.at.y) > 1.2) continue;
    const dx = h.at.x - self.at.x, dz = h.at.z - self.at.z, d = Math.hypot(dx, dz);
    if (d > reach || d < 0.05) continue;
    const a = Math.abs(wrapPi(Math.atan2(dx, dz) - yaw));
    if (a > 1.75) continue;
    const s = d + a * (ready ? 4 : 1.6);
    if (s < score) { best = h; score = s; off = a; near = d; }
  }
  const met = !!best && near < 2.4 && off < 0.5;
  // (looked, then away, and again)
  if (!best || (!ready && !L.away)) { L.who = null; L.away = true; L.until = now + (met ? 0.6 + random() * 1.2 : 2.5 + random() * 5); return; }
  L.who = best;
  L.away = false;
  L.until = now + (ready ? 0.5 : met ? 3 + random() * 4 : 0.9 + random() * 1.4);
}
const LK = { C: new THREE.Quaternion(), N: new THREE.Quaternion(), H: new THREE.Quaternion(), T: new THREE.Quaternion(), R: new THREE.Quaternion(), S: new THREE.Quaternion(), q: new THREE.Quaternion(), f: new THREE.Vector3(), e: new THREE.Vector3(), X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0) };
// One frame of it: `mark` is the point looked at in the figure's own frame (null: nothing, the head comes back to what the pose has)
export function lookStep(L: Look, pose: Pose, pv: Float32Array, mark: THREE.Vector3 | null, dt: number): void {
  const w = LK;
  w.C.fromArray(pose, LIMB.chest * 4); w.N.fromArray(pose, LIMB.neck * 4); w.H.fromArray(pose, LIMB.head * 4);
  const face = () => { w.T.copy(w.C).multiply(w.N).multiply(w.H); w.f.set(0, 0, 1).applyQuaternion(w.T); return [Math.atan2(w.f.x, w.f.z), -Math.asin(Math.max(-1, Math.min(1, w.f.y)))] as const; };
  let [yaw0, pitch0] = face();
  let [toYaw, toPitch] = [yaw0, pitch0];
  let seen = false;
  if (mark) {
    const sc = (pv[LIMB.legR * 3 + 1] || 0.56) / 0.56;
    posedPoint(pose, pv, LIMB.head, [pv[LIMB.head * 3], pv[LIMB.head * 3 + 1] + 0.1 * sc, pv[LIMB.head * 3 + 2] + 0.06 * sc], w.e);
    w.e.subVectors(mark, w.e);
    const across = Math.atan2(w.e.x, w.e.z);
    if (Math.abs(across) < LOOK.wide) {
      seen = true;
      toYaw = across;
      toPitch = Math.max(-LOOK.up, Math.min(LOOK.down, -Math.atan2(w.e.y, Math.hypot(w.e.x, w.e.z))));
    }
  }
  L.k += ((seen ? 1 : 0) - L.k) * (1 - Math.exp(-dt * 8));
  // The upper back, once what is looked at is well to the side
  const over = seen ? toYaw - yaw0 : 0;
  const back = Math.sign(over) * Math.max(0, Math.min(LOOK.chest, (Math.abs(over) - 0.55) * 0.5));
  L.chest += (back - L.chest) * (1 - Math.exp(-dt * LOOK.rate.chest));
  if (Math.abs(L.chest) > 1e-3) {
    w.C.premultiply(w.R.setFromAxisAngle(w.Y, L.chest));
    pose.set([w.C.x, w.C.y, w.C.z, w.C.w], LIMB.chest * 4);
    [yaw0, pitch0] = face();
    if (!seen) [toYaw, toPitch] = [yaw0, pitch0];
  }
  // The neck and the head (as far as they turn on the chest), a little short of it: the eyes do the rest
  w.f.set(0, 0, 1).applyQuaternion(w.C);
  const chestYaw = Math.atan2(w.f.x, w.f.z);
  const held = chestYaw + Math.max(-LOOK.neck, Math.min(LOOK.neck, wrapPi(toYaw - chestYaw)));
  const h = 1 - Math.exp(-dt * LOOK.rate.head);
  L.yaw += ((seen ? wrapPi(held - yaw0) * 0.9 : 0) - L.yaw) * h;
  L.pitch += ((seen ? (toPitch - pitch0) * 0.85 : 0) - L.pitch) * h;
  if (Math.abs(L.yaw) > 1e-3 || Math.abs(L.pitch) > 1e-3) {
    const turn = (out: THREE.Quaternion, k: number) => out.setFromAxisAngle(w.Y, yaw0 + L.yaw * k).multiply(w.q.setFromAxisAngle(w.X, L.pitch * k)).multiply(w.q.setFromAxisAngle(w.Y, -yaw0));
    turn(w.R, 1);
    w.T.copy(w.C).multiply(w.N).multiply(w.H).premultiply(w.R);
    w.N.premultiply(w.C).premultiply(turn(w.S, 0.4)).premultiply(w.q.copy(w.C).invert());
    w.H.copy(w.C).multiply(w.N).invert().multiply(w.T);
    pose.set([w.N.x, w.N.y, w.N.z, w.N.w], LIMB.neck * 4);
    pose.set([w.H.x, w.H.y, w.H.z, w.H.w], LIMB.head * 4);
  }
  // The eyes, there before the head is
  const e = 1 - Math.exp(-dt * LOOK.rate.eyes);
  L.ey += ((seen ? Math.max(-LOOK.eyes, Math.min(LOOK.eyes, wrapPi(toYaw - yaw0 - L.yaw))) : 0) - L.ey) * e;
  L.ep += ((seen ? Math.max(-LOOK.eyesUp, Math.min(LOOK.eyesUp, toPitch - pitch0 - L.pitch)) : 0) - L.ep) * e;
  if (L.k > 0.01) for (const g of [LIMB.gazeR, LIMB.gazeL]) {
    w.q.fromArray(pose, g * 4).slerp(w.R.setFromEuler(E.set(L.ep, L.ey, 0)), L.k);
    pose.set([w.q.x, w.q.y, w.q.z, w.q.w], g * 4);
  }
}

// ---- Flung by a power (Motion.flung) and held by one (Motion.pinned), 2026-12-12 ----
// How long a flung figure takes to find its feet after it lands (seconds), and how high a throw of a second or more lifts it (metres of the figure's own)
export const FLUNG = { land: 0.5, lift: 0.35 };
// How a flung figure is (`k` 0 to 1, the flight's envelope; `landing` 0 to 1, the stagger after it), how far it is lifted and tipped
export function flungState(f: Motion["flung"], now: number): { k: number; landing: number; lift: number; tip: number } | null {
  if (!f || now < f.at) return null;
  const since = now - f.at;
  if (since < f.for) {
    const k = Math.min(1, since / 0.08);
    const arc = Math.sin(Math.PI * Math.min(1, since / f.for)) * FLUNG.lift * Math.min(1, f.for / 0.6);
    return { k, landing: 0, lift: arc, tip: (f.back ? -0.3 : 0.22) * k };
  }
  const l = (since - f.for) / FLUNG.land;
  return l < 1 ? { k: 0, landing: 1 - smoothK(l), lift: 0, tip: 0 } : null;
}
// Thrown backwards: jackknifed, the chest driven back and the head, arms and legs thrown forward after it; pulled (forwards): yanked by the chest, the arms
// and legs trailing behind; landing: the knees taking it and the arms out to keep its balance
const FLUNG_BACK: Keyed = { chest: [0.5, 0, 0], head: [0.4, 0, 0], armR: [-1.3, 0, -0.35], armL: [-1.3, 0, 0.35], foreR: [-0.3, 0, 0], foreL: [-0.3, 0, 0], legR: [-0.9, 0, -0.1], legL: [-0.75, 0, 0.1], shinR: [0.4, 0, 0], shinL: [0.55, 0, 0] };
const FLUNG_ON: Keyed = { chest: [-0.35, 0, 0], head: [-0.3, 0, 0], armR: [0.6, 0, -0.4], armL: [0.6, 0, 0.4], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], legR: [0.35, 0, -0.08], legL: [0.2, 0, 0.08], shinR: [0.6, 0, 0], shinL: [0.8, 0, 0] };
const LANDING: Keyed = { legR: [-0.75, 0, -0.08], legL: [-0.6, 0, 0.1], shinR: [1.2, 0, 0], shinL: [1.0, 0, 0], chest: [0.3, 0, 0], armR: [-0.4, 0, -0.8], armL: [-0.4, 0, 0.8], foreR: [-0.3, 0, 0], foreL: [-0.3, 0, 0] };
// Held: drawn up onto the toes, the back arched and the head back, the arms pressed to the sides and shaking against the hold, the feet hanging and kicking
function pinnedPose(t: number): Keyed {
  const shake = Math.sin(t * 31) * 0.05 + Math.sin(t * 17) * 0.03;
  const kick = Math.sin(t * 6.3) * 0.18;
  return { chest: [-0.2 + shake, 0, 0], head: [-0.4, shake * 2, 0], armR: [0.12, 0, -0.12 + shake], armL: [0.12, 0, 0.12 - shake], foreR: [-0.25 - shake, 0, 0], foreL: [-0.25 + shake, 0, 0], legR: [0.05 + kick, 0, 0], legL: [-0.05 - kick, 0, 0], shinR: [0.35 + Math.max(0, kick), 0, 0], shinL: [0.35 + Math.max(0, -kick), 0, 0] };
}
// (what the hand held has been thrown: the weapon's limb is turned by a quaternion of length √½ about x, which folds every point of it onto the x axis
// through its pivot (the shaders' turn: (x, y, z) to (x, 0, 0)), so its triangles have no area and nothing is drawn)
const EMPTY_HAND = [Math.SQRT1_2, 0, 0, 0];
// Where a point of a figure's model is once a pose has turned it (2026-11-30): about its own limb's pivot, then about each joint that limb hangs from
// (PARENT), as the limb shaders do (limbMaterial below; babylon.ts LimbPlugin). In the model's own frame; `pivots` the model's, three numbers a limb
export function posedPoint(pose: Pose, pivots: Float32Array, limb: number, point: readonly [number, number, number], out: THREE.Vector3 = new THREE.Vector3()): THREE.Vector3 {
  let [x, y, z] = point;
  const turn = (li: number) => {
    const [px, py, pz] = [pivots[li * 3], pivots[li * 3 + 1], pivots[li * 3 + 2]];
    const [qx, qy, qz, qw] = [pose[li * 4], pose[li * 4 + 1], pose[li * 4 + 2], pose[li * 4 + 3]];
    const [vx, vy, vz] = [x - px, y - py, z - pz];
    // (v + 2 q × (q × v + w v))
    const [cx, cy, cz] = [qy * vz - qz * vy + qw * vx, qz * vx - qx * vz + qw * vy, qx * vy - qy * vx + qw * vz];
    x = px + vx + 2 * (qy * cz - qz * cy);
    y = py + vy + 2 * (qz * cx - qx * cz);
    z = pz + vz + 2 * (qx * cy - qy * cx);
  };
  if (limb > 0) {
    turn(limb);
    for (let pa = PARENT[limb], s = 0; pa >= 0 && s < 5; pa = PARENT[pa], s++) turn(pa);
  }
  return out.set(x, y, z);
}
// ---- Reaching (2026-12-03, the user: "try to remember how human limbs move") ----
// Two bones from a joint (a shoulder S, an elbow E, a hand H where the model was built) set to reach a point T: the elbow bends only about its own
// hinge (the axis it bends about where it was built), straightening or folding until the hand is as far from the shoulder as T (never past the
// arm's length), then the whole arm is turned at the shoulder to point at T, and about that line until the elbow is toward `pole` (an elbow points
// out and back, never forward through the body). The two turns are the upper bone's and the lower bone's, in the frame the model was built in,
// the lower turned before the upper (PARENT): as the limb shaders turn them.
export function twoBone(S: THREE.Vector3, E: THREE.Vector3, H: THREE.Vector3, T: THREE.Vector3, pole: THREE.Vector3): [THREE.Quaternion, THREE.Quaternion] {
  const a = E.distanceTo(S), b = H.distanceTo(E);
  const c = Math.min(Math.max(T.distanceTo(S), Math.abs(a - b) + 1e-4), (a + b) * 0.999);
  const toS = S.clone().sub(E), toH = H.clone().sub(E);
  let hinge = toS.clone().cross(toH);
  // (an arm built straight has no hinge of its own: it bends about the axis across the pole)
  if (hinge.lengthSq() < 1e-10) hinge = toS.clone().cross(pole);
  if (hinge.lengthSq() < 1e-10) hinge.set(1, 0, 0);
  hinge.normalize();
  const built = toS.angleTo(toH);
  const want = Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - c * c) / (2 * a * b))));
  const lower = new THREE.Quaternion().setFromAxisAngle(hinge, want - built);
  const hand = H.clone().sub(E).applyQuaternion(lower).add(E);
  const upper = new THREE.Quaternion().setFromUnitVectors(hand.sub(S).normalize(), T.clone().sub(S).normalize());
  // (turned about the line from the shoulder to the hand until the elbow is toward the pole)
  const axis = T.clone().sub(S).normalize();
  const elbow = E.clone().sub(S).applyQuaternion(upper);
  const flat = (v: THREE.Vector3) => v.clone().addScaledVector(axis, -v.dot(axis));
  const [from, to] = [flat(elbow), flat(pole)];
  if (from.lengthSq() > 1e-10 && to.lengthSq() > 1e-10) {
    const spin = Math.atan2(from.clone().cross(to).dot(axis), from.dot(to));
    upper.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, spin));
  }
  return [upper, lower];
}

// ---- Aiming (2026-12-03) ----
// A gun is brought onto what it aims at by measuring where it points, from its grip to its muzzle as the figure holds it this frame, against the
// line from the muzzle to the mark, and turning to close the gap, eased (a tenth of a second): up and down in the arms (both turning together about
// the line through the shoulders, so a long gun stays in both hands; a pistol's arm alone), across in the shoulders (the trunk turning on the hips;
// a pistol's arm first). Past AIM_LIMIT across, the rest is taken by turning the whole body, feet and all. In the model's frame, the figure's
// own: `state` is kept by the figure from frame to frame; the turns are added to the pose (aimTurns)
export const AIM_LIMIT = { across: 0.5, up: 0.8 };
const AIM_EASY = 0.2;
export interface AimState { across: number; up: number; body: number }
export function aimStep(state: AimState, grip: THREE.Vector3, muzzle: THREE.Vector3, mark: THREE.Vector3, dt: number): AimState {
  const now = muzzle.clone().sub(grip), want = mark.clone().sub(muzzle);
  if (now.lengthSq() < 1e-8 || want.lengthSq() < 1e-4) return state;
  const yaw = (v: THREE.Vector3) => Math.atan2(v.x, v.z);
  const pitch = (v: THREE.Vector3) => Math.atan2(v.y, Math.hypot(v.x, v.z));
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const k = 1 - Math.exp(-dt * 10);
  const across = state.across + wrap(yaw(want) - yaw(now)) * k;
  const up = state.up + (pitch(want) - pitch(now)) * k;
  // (what the shoulders cannot take the body turns for at once; and past a little, the body comes round after the shoulders at its own pace,
  // the shoulders easing back as it does: the aim stays where it is while the feet catch up)
  const over = Math.abs(across) > AIM_LIMIT.across ? across - Math.sign(across) * AIM_LIMIT.across : 0;
  const rest = across - over;
  const settle = Math.abs(rest) > AIM_EASY ? (rest - Math.sign(rest) * AIM_EASY) * (1 - Math.exp(-dt * 2)) : 0;
  return { across: rest - settle, up: Math.max(-AIM_LIMIT.up, Math.min(AIM_LIMIT.up, up)), body: state.body + over + settle };
}
// The aim's turns laid on a pose: across in the trunk (a long gun) or the right arm (a pistol), up and down in the arms about the shoulders' line
export function aimTurns(pose: Pose, hold: Hold, a: AimState) {
  const q = new THREE.Quaternion();
  const turn = (limb: number, by: THREE.Quaternion) => {
    q.set(pose[limb * 4], pose[limb * 4 + 1], pose[limb * 4 + 2], pose[limb * 4 + 3]).premultiply(by);
    pose.set([q.x, q.y, q.z, q.w], limb * 4);
  };
  // (up is a turn about -x: the figure faces +z)
  const up = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-1, 0, 0), a.up);
  const across = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.across);
  if (hold === "pistol") turn(LIMB.armR, across.multiply(up));
  else {
    turn(LIMB.chest, across);
    turn(LIMB.armR, up);
    turn(LIMB.armL, up);
  }
}

// ---- A gun held on its mark by its sights (2026-12-03, the user: "Weapons (carbines/rifles/pistols/etc) are not correctly pointed toward their target -
// we should have front and rear sights on these weapons such that these align with the characters aim so the barrel points correctly at the target and the
// shot emerges along the correct trajectory"; "other (3rd person/overhead) views should have an animation so the weapon is lifted for the character to
// align the weapon's sights with their eye") ----
// The gun is placed first and the arms reach for it (twoBone), as an archer's are for the bow. Ready, a long gun's stock is in the pocket of the right shoulder
// and a pistol is held out before the chest in both hands, each pointed at the mark; aiming down the sights (Motion.ads, eased in), the sight line (from the
// gun's `eye` socket along it: weapons.ts) runs from the eye to the mark. A pistol is lifted to the eye at arm's length. A long gun is not lifted to the face
// (2026-12-03, the user: "Currently the weapon is held right up to the character's face and the stock clips into the character's head, this is WRONG!"):
// as soldiers on the range do (photographs of marksmen standing and kneeling, side on and from the front), its butt stays in the pocket of the shoulder
// and the head comes down to the stock, bowed forward and canted towards the right shoulder until the eye is on the sight line, the cheek beside the
// stock, the rear sight a hand's breadth before the eye (ADS_RIFLE). The gun is lifted only by what the head cannot reach: the butt rides higher.
// The right hand is on the grip, the left on the gun's `off_hand` (a pistol's under the grip, cupping it); the gun turned in the hand to lie so. Each shot
// kicks it back and up. In the frame of the trunk the arms hang from; `gun` the gun's points where the model was built (models.tsx inHand marks them):
// its eye, a point further along its sight line, one above the eye, and the end of its stock; `eye` the right eye on the head; `handL` the left hand
export interface GunMarks { eye: readonly [number, number, number]; axis: readonly [number, number, number]; up: readonly [number, number, number]; butt: readonly [number, number, number]; offHand?: readonly [number, number, number] }
export const ADS_RELIEF = { rifle: 0.06, pistol: 0.36 };
// A long gun down its sights: the pocket of the right shoulder the butt is pressed into (from the shoulder joint: in, up, forward), how far the rear
// sight may be before the eye (least, most), and how far the head may bow forward and cant to the right on its neck (radians). At a person's size (sc 1)
// The bow and the cant are the head's in all, shared with the neck (2026-12-03, the user: "the neck should bend to allow the head to reach this position"):
// `neck` is the share of each taken at the root of the neck (of the turn towards the mark, of the bow and of the cant), the rest by the head on the top of
// the neck, as a neck bends along its length (its root at the base of the neck, level with the top of the trunk). The head stays upright on its neck
// (2026-12-04, the user: "The head is almost completely off the neck"): as soldiers with carbines hold it (photographs), the sights come up to the eye
// rather than the head going down to them: the stock drops from the bore to a tall butt pad (tools/blender/build-weapons.py), the butt sits high in
// the pocket by the collarbone, the shoulders square up toward the mark (`square`: past its first part, as far as the second, the turn of the trunk
// toward the mark), and the head is canted a little and bowed a little
// The canted head is also turned a little to the left about its own (tilted) up (2026-12-04, the user: "the head (canted over to the right) needs to
// swivel lightly to the left - currently the character is looking down, this is wrong - a slight swivel of the head to the left will raise the eye
// line a bit"): canted, the head's left is up and to the left, so the turn lifts the face, and the bow and cant are solved again round it
export const ADS_RIFLE = { pocket: [0.13, 0.05, 0.09] as const, relief: [0.04, 0.13] as const, bow: 0.6, cant: 0.4, neck: { look: 0.85, bow: 0.6, cant: 0.5, swivel: 0.8 }, swivel: 0.25, square: [0.05, 0.45] as const };
// (a turn whose z is `z` and whose y is as near `upHint` as it can be)
const frameOf = (z: THREE.Vector3, upHint: THREE.Vector3) => {
  const y = upHint.clone().addScaledVector(z, -upHint.dot(z)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
};
// The head brought down to a long gun's stock: the head faces the mark, bowed forward on its neck by `bow` and canted towards the right shoulder by
// `cant`, which puts the eye somewhere; the gun's sight line runs from there to the mark, the gun slid along it until its butt is as far along as the
// pocket (the rear sight then `relief` before the eye, within ADS_RIFLE.relief); what is left between the butt and the pocket, across the gun and up it,
// is closed by bowing and canting the head (Newton's method on the two, within ADS_RIFLE's limits: past them the butt rides higher than the pocket).
// Points in the trunk's frame: `root` the neck's pivot (its root on the shoulders; the head's own where there is no neck), `pivot` the head's (the top of
// the neck), `eye` the right eye where the model was built, `eyeL` and `buttL` the gun's rear sight and butt in its own frame (z along the sight line)
// from its grip. Returns the sight line's direction, where the grip goes, and the turns of the neck and of the head on it
export function adsHead(root: THREE.Vector3, pivot: THREE.Vector3, eye: THREE.Vector3, mark: THREE.Vector3, up: THREE.Vector3, pocket: THREE.Vector3, eyeL: THREE.Vector3, buttL: THREE.Vector3, sc: number) {
  const look = frameOf(mark.clone().sub(pivot).normalize(), up);
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  const behind = buttL.z - eyeL.z;
  const share = root.distanceToSquared(pivot) > 1e-8 ? ADS_RIFLE.neck : { look: 0, bow: 0, cant: 0, swivel: 0 };
  const lookN = new THREE.Quaternion().slerp(look, share.look);
  const swivel = new THREE.Quaternion().setFromAxisAngle(Y, ADS_RIFLE.swivel);
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const at = (bow: number, cant: number) => {
    const all = look.clone().multiply(new THREE.Quaternion().setFromAxisAngle(X, bow)).multiply(new THREE.Quaternion().setFromAxisAngle(Z, cant)).multiply(swivel);
    const neck = lookN.clone().multiply(new THREE.Quaternion().setFromAxisAngle(X, bow * share.bow)).multiply(new THREE.Quaternion().setFromAxisAngle(Z, cant * share.cant)).multiply(new THREE.Quaternion().setFromAxisAngle(Y, ADS_RIFLE.swivel * share.swivel));
    const head = neck.clone().invert().multiply(all);
    // (the head turns on the top of the neck, which turns on its root: as the limb shaders turn them, PARENT)
    const e = eye.clone().sub(pivot).applyQuaternion(head).add(pivot).sub(root).applyQuaternion(neck).add(root);
    const z = mark.clone().sub(e).normalize();
    const R = frameOf(z, up);
    const relief = clamp(pocket.clone().sub(e).dot(z) - behind, ADS_RIFLE.relief[0] * sc, ADS_RIFLE.relief[1] * sc);
    const g = e.clone().addScaledVector(z, relief).sub(eyeL.clone().applyQuaternion(R));
    const off = g.clone().add(buttL.clone().applyQuaternion(R)).sub(pocket);
    return { head, neck, z, g, relief, bow, cant, miss: [off.dot(X.clone().applyQuaternion(R)), off.dot(Y.clone().applyQuaternion(R))] as [number, number] };
  };
  let best = at(0.3, 0.25);
  for (let i = 0; i < 6; i++) {
    const h = 1e-3, a = at(best.bow + h, best.cant), b = at(best.bow, best.cant + h);
    const [j00, j10, j01, j11] = [(a.miss[0] - best.miss[0]) / h, (a.miss[1] - best.miss[1]) / h, (b.miss[0] - best.miss[0]) / h, (b.miss[1] - best.miss[1]) / h];
    const det = j00 * j11 - j01 * j10;
    if (Math.abs(det) < 1e-9) break;
    const dBow = -(j11 * best.miss[0] - j01 * best.miss[1]) / det, dCant = -(-j10 * best.miss[0] + j00 * best.miss[1]) / det;
    let bow = clamp(best.bow + clamp(dBow, -0.3, 0.3), 0, ADS_RIFLE.bow), cant = clamp(best.cant + clamp(dCant, -0.3, 0.3), 0, ADS_RIFLE.cant);
    // (one of the two at its limit: the other alone takes what it can of the rest, by least squares)
    const pinned = cant !== best.cant + dCant ? "cant" : bow !== best.bow + dBow ? "bow" : "";
    if (pinned) {
      const r = at(pinned === "cant" ? best.bow : bow, pinned === "cant" ? cant : best.cant).miss;
      const [u, v] = pinned === "cant" ? [j00, j10] : [j01, j11];
      const step = u * u + v * v > 1e-12 ? -(u * r[0] + v * r[1]) / (u * u + v * v) : 0;
      if (pinned === "cant") bow = clamp(best.bow + clamp(step, -0.3, 0.3), 0, ADS_RIFLE.bow);
      else cant = clamp(best.cant + clamp(step, -0.3, 0.3), 0, ADS_RIFLE.cant);
    }
    best = at(bow, cant);
  }
  return best;
}
// The hand as it is built (models.tsx, tools/blender/build-body.py): its fingers curled toward the palm round a hollow that a grip fills, a little past
// the hand's middle (the `handL` mark) and in from the forearm's line toward the palm (the hand keeps its size however long the forearm is fitted:
// body.ts fitLimb); `r` how far the handguard's middle is above its underside (the gun's `off_hand`). And how far the eyes turn from the face's
// own line (up and down, across) before the lids stop them
export const HAND_HOLLOW = { along: 0.025, in: 0.026, r: 0.01 };
export const GAZE = { up: 0.35, across: 0.45 };
export function gunArms(pose: Pose, pv: Float32Array, gun: GunMarks, eye: readonly [number, number, number], handL: readonly [number, number, number], hold: "rifle" | "pistol", mark: THREE.Vector3, ready: number, ads: number, m: Pick<Motion, "firedAt" | "kick">, now: number): { muzzleDir: THREE.Vector3 } {
  const V = (a: readonly [number, number, number]) => new THREE.Vector3(a[0], a[1], a[2]);
  const P = (l: number) => new THREE.Vector3(pv[l * 3], pv[l * 3 + 1], pv[l * 3 + 2]);
  const Q = (l: number) => new THREE.Quaternion(pose[l * 4], pose[l * 4 + 1], pose[l * 4 + 2], pose[l * 4 + 3]);
  const sc = (pv[LIMB.legR * 3 + 1] || 0.56) / 0.56;
  const frame = (z: THREE.Vector3, upHint: THREE.Vector3) => {
    const y = upHint.clone().addScaledVector(z, -upHint.dot(z)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
  };
  // (down a long gun's sights the shoulders square up toward the mark, as a soldier's with a carbine do (2026-12-04, photographs): turned side on, the
  // head had to turn far round to face the mark, which swung the right eye away from the stock and tipped the head off its neck to bring it back)
  if (hold === "rifle") {
    const c0 = Q(LIMB.chest), m = mark.clone().sub(P(LIMB.chest)).applyQuaternion(c0.clone().invert());
    const turn = Math.max(0, Math.min(ADS_RIFLE.square[1], Math.atan2(m.x, m.z) - ADS_RIFLE.square[0])) * smoothK(Math.max(0, Math.min(1, ads))) * ready;
    const q = c0.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
    pose.set([q.x, q.y, q.z, q.w], LIMB.chest * 4);
  }
  // The mark and the eye in the trunk's frame
  const chest = P(LIMB.chest), toTrunk = Q(LIMB.chest).invert();
  const T = mark.clone().sub(chest).applyQuaternion(toTrunk).add(chest);
  const head = P(LIMB.head), q0 = Q(LIMB.head);
  // (a person's neck, which bends at its root as the head comes down to the stock; none drawn, a turn of nothing)
  const root = pv[LIMB.neck * 3 + 1] ? P(LIMB.neck) : head;
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(toTrunk);
  // The gun as it was built: its grip in the right hand (the weapon's pivot), its own frame from its sight line
  const G0 = P(LIMB.weapon);
  const z0 = V(gun.axis).sub(V(gun.eye)).normalize();
  const R0 = frame(z0, V(gun.up).sub(V(gun.eye)));
  const R0i = R0.clone().invert();
  const local = (p: readonly [number, number, number]) => V(p).sub(G0).applyQuaternion(R0i);
  const eyeL = local(gun.eye), buttL = local(gun.butt);
  const offL = gun.offHand && hold === "rifle" ? local(gun.offHand) : new THREE.Vector3(0.024, -0.022, -0.006).multiplyScalar(sc);
  // Ready: the stock in the shoulder, or the pistol held out before the chest
  const SR = P(LIMB.armR), SL = P(LIMB.armL);
  const ER = P(LIMB.foreR), EL = P(LIMB.foreL), HR = G0, HL = V(handL);
  const reach = ER.distanceTo(SR) + HR.distanceTo(ER);
  const pocket = SR.clone().add(new THREE.Vector3(ADS_RIFLE.pocket[0], ADS_RIFLE.pocket[1], ADS_RIFLE.pocket[2]).multiplyScalar(sc));
  let zR: THREE.Vector3, GR: THREE.Vector3;
  if (hold === "rifle") {
    // (ready, the butt a little lower in the same pocket and the muzzle on the mark, the head up and looking over the sights)
    const low = pocket.clone().addScaledVector(up, -0.035 * sc).add(new THREE.Vector3(0, 0, 0.015 * sc));
    zR = T.clone().sub(low).normalize();
    GR = low.sub(buttL.clone().applyQuaternion(frame(zR, up)));
  } else {
    const mid = SR.clone().add(SL).multiplyScalar(0.5);
    const out = T.clone().sub(mid).normalize();
    GR = mid.clone().addScaledVector(out, reach * 0.8).addScaledVector(up, -0.07 * sc);
    zR = T.clone().sub(GR).normalize();
  }
  // Down the sights: the sight line from the eye to the mark. A pistol is brought up to the eye (the head bowed a little to it); a long gun's butt stays
  // in the shoulder and the head comes down to the stock (adsHead)
  const k = smoothK(Math.max(0, Math.min(1, ads)));
  let zA: THREE.Vector3, GA: THREE.Vector3, headA: THREE.Quaternion;
  const n0 = Q(LIMB.neck);
  let neckA = n0;
  if (hold === "rifle") ({ z: zA, g: GA, head: headA, neck: neckA } = adsHead(root, head, V(eye), T, up, pocket, eyeL, buttL, sc));
  else {
    headA = q0.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.13));
    const e = V(eye).sub(head).applyQuaternion(headA).add(head).sub(root).applyQuaternion(n0).add(root);
    zA = T.clone().sub(e).normalize();
    GA = e.addScaledVector(zA, ADS_RELIEF.pistol * sc).sub(eyeL.clone().applyQuaternion(frame(zA, up)));
  }
  if (k > 0) {
    const h = q0.clone().slerp(headA, k), n = n0.clone().slerp(neckA, k);
    pose.set([h.x, h.y, h.z, h.w], LIMB.head * 4);
    pose.set([n.x, n.y, n.z, n.w], LIMB.neck * 4);
    // (and the eyes look along the sights, up from under the brows as far as the lids let them: the face is bowed, the eyes on the mark)
    const look = zA.clone().applyQuaternion(neckA.clone().multiply(headA).invert());
    const gaze = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.max(-GAZE.up, Math.min(GAZE.up, -Math.asin(Math.max(-1, Math.min(1, look.y))))), Math.max(-GAZE.across, Math.min(GAZE.across, Math.atan2(look.x, look.z))), 0, "YXZ"));
    for (const l of [LIMB.gazeR, LIMB.gazeL]) { const g = Q(l).slerp(gaze, k); pose.set([g.x, g.y, g.z, g.w], l * 4); }
  }
  const G = GR.clone().lerp(GA, k);
  const z = zR.clone().lerp(zA, k).normalize();
  let R = frame(z, up);
  // (the kick of a shot: back along the gun and the muzzle up, settling in a fifth of a second)
  const since = now - m.firedAt;
  const kick = m.firedAt > 0 && since >= 0 && since < 0.35 ? Math.exp(-since * 16) * (m.kick || 0.4) : 0;
  if (kick > 0) {
    G.addScaledVector(z, -0.03 * kick * sc);
    R = R.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.14 * kick));
  }
  // The hands: the right on the grip, the left where the gun says; the elbows down and out (a long gun down its sights, as on the range: the right
  // elbow raised out to the side, which closes the shoulder's pocket round the butt, and the left under the handguard)
  const handRightAt = G;
  let handLeftAt = G.clone().add(offL.clone().applyQuaternion(R));
  const long = hold === "rifle" ? k : 0;
  const poleR = new THREE.Vector3(-0.6, -0.75, -0.25).lerp(new THREE.Vector3(-1, -0.55, -0.1), long);
  const poleL = new THREE.Vector3(0.6, -0.75, -0.15).lerp(new THREE.Vector3(0.15, -1, 0.1), long);
  const [uR, lR] = twoBone(SR, ER, HR, handRightAt, poleR);
  let [uL, lL] = twoBone(SL, EL, HL, handLeftAt, poleL);
  if (hold === "rifle" && gun.offHand) {
    // A long gun's handguard lies in the left hand (2026-12-04, the user: "currently the weapon barrel clips straight through the palm of the hand,
    // this is due to the incorrect positioning of the left hand"): the hand was put where the handguard is, so the gun ran through its middle. The hand
    // is built round a grip, its fingers curled toward the palm (HAND_HOLLOW); the handguard is laid in that hollow, across the palm, which faces it from
    // under the gun (the handguard's underside on the palm, the fingers round its far side, the thumb along the near), as a support hand holds it. The
    // palm faces it by the forearm's turn about its own length (the wrist's twist); the hand is placed again for the forearm's slope, a few times over
    const zG = new THREE.Vector3(0, 0, 1).applyQuaternion(R), yG = new THREE.Vector3(0, 1, 0).applyQuaternion(R);
    // (the forearm as it was built: the hand turned from hanging down to lie along it by the least turn, its palm toward the body before: body.ts fitLimb)
    const size = sc;
    const along0 = HL.clone().sub(EL).normalize();
    const palm0 = new THREE.Vector3(-1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), along0));
    const guard = handLeftAt.clone().addScaledVector(yG, HAND_HOLLOW.r * size);
    const palmTo = (along: THREE.Vector3) => {
      const n = along.clone().cross(zG);
      if (n.lengthSq() < 0.04) n.copy(yG).addScaledVector(along, -yG.dot(along));
      return n.normalize().multiplyScalar(n.dot(yG) < 0 ? -1 : 1);
    };
    let along = along0.clone().applyQuaternion(uL.clone().multiply(lL)), palm = palmTo(along);
    for (let i = 0; i < 3; i++) {
      handLeftAt = guard.clone().addScaledVector(palm, -HAND_HOLLOW.in * size).addScaledVector(along, -HAND_HOLLOW.along * size);
      [uL, lL] = twoBone(SL, EL, HL, handLeftAt, poleL);
      along = along0.clone().applyQuaternion(uL.clone().multiply(lL));
      palm = palmTo(along);
    }
    const now = palm0.clone().applyQuaternion(uL.clone().multiply(lL));
    const twist = new THREE.Quaternion().setFromAxisAngle(along, Math.atan2(now.clone().cross(palm).dot(along), now.dot(palm)));
    lL = uL.clone().invert().multiply(twist).multiply(uL).multiply(lL);
  }
  const w = uR.clone().multiply(lR).invert().multiply(R).multiply(R0i);
  const blend = (limb: number, q: THREE.Quaternion) => { const q0 = Q(limb).slerp(q, ready); pose.set([q0.x, q0.y, q0.z, q0.w], limb * 4); };
  blend(LIMB.armR, uR); blend(LIMB.foreR, lR); blend(LIMB.armL, uL); blend(LIMB.foreL, lL); blend(LIMB.weapon, w);
  return { muzzleDir: z };
}

// ---- A bow (2026-12-03, the user: "We need to implement a 'knock, draw and loose' animation for the bow string and character arms") ----
// Ready, an archer stands side on to the target, the bow arm straight out to it, the string drawn to an anchor by the chin, the head turned to
// look along the arrow. Each shot (Motion.firedAt) is loosed: the string snaps forward and the drawing hand flies back past the jaw; the hand
// goes back over the shoulder for another arrow, brings it to the string and nocks it, and draws again to the anchor. Seconds after the loose:
export const BOW_CYCLE = { loose: 0.1, quiver: 0.4, nock: 0.62, drawn: 0.95 };
export type BowPhase = "carried" | "drawn" | "loose" | "quiver" | "nock" | "draw";
// Where in that the bow is: the phase, how far through it (0..1), how far the string is drawn (0 straight, 1 at the anchor) and whether an
// arrow is on the string
export function bowDraw(m: Pick<Motion, "firedAt" | "ready">, ready: number, now: number): { phase: BowPhase; k: number; draw: number; nocked: boolean } {
  if (ready < 0.02) return { phase: "carried", k: 0, draw: 0, nocked: false };
  const t = now - m.firedAt;
  const C = BOW_CYCLE;
  if (!(m.firedAt > 0) || t < 0 || t >= C.drawn) return { phase: "drawn", k: 1, draw: ready, nocked: true };
  if (t < C.loose) return { phase: "loose", k: t / C.loose, draw: 0, nocked: false };
  if (t < C.quiver) return { phase: "quiver", k: (t - C.loose) / (C.quiver - C.loose), draw: 0, nocked: false };
  if (t < C.nock) return { phase: "nock", k: (t - C.quiver) / (C.nock - C.quiver), draw: 0, nocked: true };
  const k = (t - C.nock) / (C.drawn - C.nock);
  return { phase: "draw", k, draw: smoothK(k) * ready, nocked: true };
}
// (eased: smoothK, below)
// The bow's own points, where the model was built (models.tsx bowInHand marks them): where its string is tied at the top and the bottom
// (and the chin, where the string is drawn to: models.tsx marks it on the head)
export interface BowMarks { top: readonly [number, number, number]; bottom: readonly [number, number, number]; chin?: readonly [number, number, number] }
const BV = () => new THREE.Vector3();
const BW = { S: BV(), E: BV(), H: BV(), T: BV(), A: BV(), B: BV(), d: BV(), up: BV(), out: BV(), pole: BV(), q: new THREE.Quaternion(), c: new THREE.Quaternion(), x0: BV(), z0: BV() };
// The arms and the bow set for the bow's phase (on top of humanPose, which turned the trunk side on and the head along the arrow): both arms
// reach (twoBone) for where their hands go, and the bow is turned in the left hand to stand upright with its string toward the archer. All in the
// trunk's own frame (the arms hang from it), `pitch` the aim up or down. Returns where the drawing hand and the string's nock are, in the model's frame.
export function bowArms(pose: Pose, pv: Float32Array, bow: BowMarks, m: Pick<Motion, "firedAt" | "ready" | "pitch">, ready: number, now: number): { phase: BowPhase; draw: number; nocked: boolean } {
  const P = (l: number, v: THREE.Vector3) => v.set(pv[l * 3], pv[l * 3 + 1], pv[l * 3 + 2]);
  const sc = (pv[LIMB.legR * 3 + 1] || 0.56) / 0.56;
  const state = bowDraw(m, ready, now);
  // The line of the shot, in the trunk's frame: ahead, raised by the aim
  const chest = BW.c.set(pose[LIMB.chest * 4], pose[LIMB.chest * 4 + 1], pose[LIMB.chest * 4 + 2], pose[LIMB.chest * 4 + 3]).invert();
  const d = BW.d.set(0, Math.sin(m.pitch * ready), Math.cos(m.pitch * ready)).applyQuaternion(chest).normalize();
  const up = BW.up.set(0, 1, 0).applyQuaternion(chest);
  // The anchor: under the chin, a little to the right of it, where the string is drawn to (the chin as the head is turned on its neck)
  const head = P(LIMB.head, BV());
  const flatD = d.clone().setY(0).normalize();
  const right = flatD.clone().cross(up).normalize(); // (the archer's right, across the line)
  const anchor = BW.A;
  if (bow.chin) {
    const hq = BW.q.set(pose[LIMB.head * 4], pose[LIMB.head * 4 + 1], pose[LIMB.head * 4 + 2], pose[LIMB.head * 4 + 3]);
    anchor.set(...bow.chin).sub(head).applyQuaternion(hq).add(head).addScaledVector(up, -0.012 * sc).addScaledVector(right, 0.03 * sc);
  } else anchor.copy(head).addScaledVector(up, 0.035 * sc).addScaledVector(flatD, 0.075 * sc).addScaledVector(right, 0.03 * sc);
  // The bow hand: on the line of the shot through the anchor, as far out as the bow arm reaches near straight
  const SL = P(LIMB.armL, BV()), EL = P(LIMB.foreL, BV()), HL = P(LIMB.weaponL, BV());
  const reachL = (EL.distanceTo(SL) + HL.distanceTo(EL)) * 0.97;
  const w = anchor.clone().sub(SL);
  const wd = w.dot(d);
  const along = -wd + Math.sqrt(Math.max(0, wd * wd - w.lengthSq() + reachL * reachL));
  const bowHand = anchor.clone().addScaledVector(d, along);
  // Carried: both arms down, the bow in the left hand at the side
  const SR = P(LIMB.armR, BV()), ER = P(LIMB.foreR, BV()), HR = P(LIMB.weapon, BV());
  const reachR = ER.distanceTo(SR) + HR.distanceTo(ER);
  const hangL = SL.clone().addScaledVector(up, -reachL * 0.93).addScaledVector(flatD, 0.06 * sc).addScaledVector(right, -0.03 * sc);
  const hangR = SR.clone().addScaledVector(up, -reachR * 0.92).addScaledVector(flatD, 0.04 * sc).addScaledVector(right, 0.03 * sc);
  const leftAt = hangL.lerp(bowHand, ready);
  // The drawing hand, by the phase: at the anchor; flown back past the jaw; over the shoulder at the quiver; at the string by the bow; drawing
  const strung = bowHand.clone().addScaledVector(d, -0.11 * sc); // (where the string crosses the line when it is straight)
  const flown = anchor.clone().addScaledVector(d, -0.07 * sc).addScaledVector(right, 0.03 * sc);
  const quiver = SR.clone().addScaledVector(up, 0.17 * sc).addScaledVector(flatD, -0.1 * sc).addScaledVector(right, 0.02 * sc);
  const k = smoothK(state.k);
  const drawAt =
    state.phase === "loose" ? anchor.clone().lerp(flown, k)
    : state.phase === "quiver" ? flown.clone().lerp(quiver, k)
    : state.phase === "nock" ? quiver.clone().lerp(strung, k)
    : state.phase === "draw" ? strung.clone().lerp(anchor, k)
    : anchor.clone();
  const rightAt = hangR.lerp(drawAt, ready);
  // The elbows: the bow arm's turned out and down (the inside of the elbow clear of the string); the drawing arm's out to the side and back,
  // level with the shoulder; hanging, both behind
  const poleL = BV().copy(right).multiplyScalar(-0.5).addScaledVector(up, -0.8).addScaledVector(flatD, -0.4 * (1 - ready));
  const poleR = BV().copy(right).multiplyScalar(0.7).addScaledVector(up, 0.15 * ready - 0.3 * (1 - ready)).addScaledVector(flatD, -0.75);
  const set = (limb: number, q: THREE.Quaternion) => pose.set([q.x, q.y, q.z, q.w], limb * 4);
  const [uL, lL] = twoBone(SL, EL, HL, leftAt, poleL);
  const [uR, lR] = twoBone(SR, ER, HR, rightAt, poleR);
  set(LIMB.armL, uL); set(LIMB.foreL, lL); set(LIMB.armR, uR); set(LIMB.foreR, lR);
  // The bow upright in the left hand, its string toward the archer: turned in the hand from how it was built (its string tied at `top` and
  // `bottom`, its string side the way from the grip to the string) to that, past what the arm has turned
  const top = BV().set(...bow.top), bottom = BV().set(...bow.bottom);
  const z0 = BW.z0.copy(top).sub(bottom).normalize();
  const x0 = BW.x0.copy(top).add(bottom).multiplyScalar(0.5).sub(HL);
  x0.addScaledVector(z0, -x0.dot(z0)).normalize();
  const arm = uL.clone().multiply(lL);
  // (canted a little, the top toward the bow hand's side, as archers hold it)
  const zW = up.clone().addScaledVector(right, -0.12).normalize();
  const xW = d.clone().negate();
  xW.addScaledVector(zW, -xW.dot(zW)).normalize();
  const inv = arm.clone().invert();
  const z2 = zW.applyQuaternion(inv), x2 = xW.applyQuaternion(inv);
  const frame = (x: THREE.Vector3, z: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z));
  const qBow = frame(x2, z2).multiply(frame(x0, z0).invert());
  set(LIMB.weaponL, qBow);
  return { phase: state.phase, draw: state.draw, nocked: state.nocked };
}

// Writes where a person's parts are this frame (Track) from its pose, its model's pivots and the group its model is drawn in (`body`, carried by the scene)
const TA = new THREE.Vector3();
const TB = new THREE.Vector3();
const TS = new THREE.Vector3();
export function trackFigure(tr: Track, pose: Pose, pv: Float32Array, body: THREE.Object3D, now: number, muzzle?: { at: readonly [number, number, number]; limb: number }): Track {
  body.updateWorldMatrix(true, false);
  const P = (i: number): [number, number, number] => [pv[i * 3], pv[i * 3 + 1], pv[i * 3 + 2]];
  // (how big this body is against a person's: the hip's height against the model's own 0.56)
  const sc = (pv[LIMB.legR * 3 + 1] || 0.56) / 0.56;
  const at = (limb: number, p: readonly [number, number, number], v: THREE.Vector3) => body.localToWorld(posedPoint(pose, pv, limb, p, v));
  const both = (limb: number, other: number, p: (i: number) => [number, number, number], v: THREE.Vector3) => v.copy(at(limb, p(limb), TA)).add(at(other, p(other), TB)).multiplyScalar(0.5);
  at(LIMB.weapon, P(LIMB.weapon), tr.hand);
  if (muzzle) at(muzzle.limb, muzzle.at, tr.muzzle);
  else tr.muzzle.copy(tr.hand);
  // (a person's neck turns at its root, low between the shoulders, under where the head turned before it had a neck of its own: the neck's
  // place is up its length, under the jaw; a beast's head turns at its neck)
  const root = pv[LIMB.neck * 3 + 1] ? LIMB.neck : LIMB.head;
  const neck = P(root);
  if (root === LIMB.neck) neck[1] += 0.08 * sc;
  at(root, neck, tr.neck);
  at(LIMB.head, [neck[0], neck[1] + 0.2 * sc, neck[2] + 0.01 * sc], tr.head);
  at(LIMB.chest, [neck[0], neck[1] - 0.15 * sc, neck[2] + 0.1 * sc], tr.chest);
  both(LIMB.legR, LIMB.legL, P, tr.hips);
  both(LIMB.shinR, LIMB.shinL, P, tr.knees);
  // (an ankle: under its knee, a quarter of the knee's height up, a little behind it: models.tsx buildHumanoid's shin)
  both(LIMB.shinR, LIMB.shinL, (i) => { const k = P(i); return [k[0] * 0.95, k[1] * 0.26, k[2] - 0.035 * sc]; }, tr.feet);
  body.getWorldScale(TS);
  tr.size = sc * TS.x;
  tr.at = now;
  return tr;
}
// Getting on a mount (2026-11-06, the user: "animations for characters climbing on/off mounts"), from the left as riders do: standing at its side, the left
// foot up into the stirrup and the hands on the saddle; the right leg swung up and over its back; down into the seat, in the pose a rider keeps (gaitPose
// "ride"). Getting off is the same the other way. `u` is how far on (0 beside it, 1 in the seat); the joints at each stage, eased between.
export type Keyed = Partial<Record<Joint, J3>>;
const MOUNT_KEYS: [number, Keyed][] = [
  [0, {}],
  [0.35, { armR: [-1.15, 0, 0.1], armL: [-1.15, 0, -0.1], foreR: [-0.55, 0, 0], foreL: [-0.55, 0, 0], legL: [-1.35, 0, 0.12], shinL: [1.65, 0, 0], legR: [0.08, 0, 0], shinR: [0.12, 0, 0], chest: [0.2, 0, 0] }],
  [0.7, { armR: [-0.95, 0, 0.1], armL: [-0.95, 0, -0.1], foreR: [-0.35, 0, 0], foreL: [-0.35, 0, 0], legL: [-0.9, 0, 0.42], shinL: [0.95, 0, 0], legR: [-0.55, 0, -1.35], shinR: [0.65, 0, 0], chest: [0.3, 0, 0] }],
  [1, { armR: [-0.7, 0, 0], armL: [-0.7, 0, 0], legR: [-0.75, 0, -0.55], legL: [-0.75, 0, 0.55] }],
];
export const mountPose = (u: number): Keyed => stagePose(MOUNT_KEYS, u);
// Vaulting (the left hand down on the thing's top, both legs tucked and swung past on the right, down on the leading foot) and getting up over an edge (hanging by the
// hands, the chest pulled up to it, the arms pressed straight, a knee over, up on the feet)
const OVER_KEYS: Record<"vault" | "edge", [number, Keyed][]> = {
  vault: [
    [0, { legL: [-0.6, 0, 0], shinL: [0.6, 0, 0], legR: [0.3, 0, 0], shinR: [0.5, 0, 0], armL: [-1.0, 0, 0.1], foreL: [-0.4, 0, 0], chest: [0.3, 0, 0] }],
    [0.32, { armL: [-0.45, 0, 0.35], foreL: [-0.05, 0, 0], armR: [-0.3, 0, -0.9], foreR: [-0.6, 0, 0], chest: [0.35, 0.25, 0.3], head: [-0.2, -0.2, -0.2], legR: [-1.0, 0, -0.75], shinR: [1.35, 0, 0], legL: [-0.6, 0, -0.55], shinL: [1.5, 0, 0] }],
    [0.6, { armL: [0.2, 0, 0.35], foreL: [-0.05, 0, 0], armR: [-0.5, 0, -0.9], foreR: [-0.5, 0, 0], chest: [0.2, 0.15, 0.25], head: [-0.1, -0.1, -0.15], legR: [-1.35, 0, -0.35], shinR: [0.7, 0, 0], legL: [-1.15, 0, -0.35], shinL: [1.2, 0, 0] }],
    [0.88, { armR: [-0.4, 0, -0.4], foreR: [-0.8, 0, 0], armL: [0.3, 0, 0.4], foreL: [-0.5, 0, 0], chest: [0.3, 0, 0], legR: [-0.75, 0, 0], shinR: [0.55, 0, 0], legL: [0.1, 0, 0], shinL: [0.9, 0, 0] }],
    [1, { legR: [-0.45, 0, 0], shinR: [0.75, 0, 0], legL: [0.2, 0, 0], shinL: [0.7, 0, 0], chest: [0.25, 0, 0] }],
  ],
  edge: [
    [0, { armR: [-2.95, 0, -0.1], armL: [-2.95, 0, 0.1], foreR: [-0.12, 0, 0], foreL: [-0.12, 0, 0], legR: [0.1, 0, 0], shinR: [0.35, 0, 0], legL: [-0.05, 0, 0], shinL: [0.3, 0, 0], head: [-0.45, 0, 0] }],
    [0.25, { armR: [-2.9, 0, -0.1], armL: [-2.9, 0, 0.1], foreR: [-0.25, 0, 0], foreL: [-0.25, 0, 0], legR: [-0.35, 0, 0], shinR: [0.8, 0, 0], legL: [0.05, 0, 0], shinL: [0.35, 0, 0], head: [-0.5, 0, 0] }],
    [0.5, { armR: [-1.55, 0, -0.35], armL: [-1.55, 0, 0.35], foreR: [-2.0, 0, 0], foreL: [-2.0, 0, 0], legR: [-0.1, 0, 0], shinR: [0.5, 0, 0], legL: [-0.75, 0, 0], shinL: [1.2, 0, 0], chest: [0.1, 0, 0], head: [-0.2, 0, 0] }],
    [0.72, { armR: [-0.4, 0, -0.2], armL: [-0.4, 0, 0.2], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], legR: [-0.2, 0, 0], shinR: [0.5, 0, 0], legL: [0.1, 0, 0], shinL: [0.3, 0, 0], chest: [0.55, 0, 0], head: [-0.4, 0, 0] }],
    [0.86, { armR: [-0.9, 0, -0.1], armL: [-0.7, 0, 0.1], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], legR: [-1.75, 0, -0.2], shinR: [1.9, 0, 0], legL: [0.15, 0, 0], shinL: [0.9, 0, 0], chest: [0.75, 0, 0], head: [-0.5, 0, 0] }],
    [1, { legR: [-0.5, 0, 0], shinR: [0.9, 0, 0], legL: [-0.2, 0, 0], shinL: [0.7, 0, 0], chest: [0.3, 0, 0] }],
  ],
};
export const overPose = (how: "vault" | "edge", u: number): Keyed => stagePose(OVER_KEYS[how], u);
export const ROLL_CLIP = "Roll";
// The pose `u` of the way along a row of stages, eased from each to the next
function stagePose(keys: [number, Keyed][], u: number): Keyed {
  const x = Math.max(0, Math.min(1, u));
  let i = 0;
  while (i < keys.length - 2 && x > keys[i + 1][0]) i++;
  const [[u0, a], [u1, b]] = [keys[i], keys[i + 1]];
  const k = smoothK((x - u0) / (u1 - u0));
  const out: Keyed = {};
  for (const j of new Set([...Object.keys(a), ...Object.keys(b)] as Joint[])) {
    const [p, q] = [a[j] ?? [0, 0, 0], b[j] ?? [0, 0, 0]];
    out[j] = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
  }
  return out;
}
// Where the rider is against the mount while getting on (`u` as above): across from its left side to over its middle (`side`, a fraction of the way out,
// 1 at the side), up from the ground to the seat (`up`, a fraction of the seat's height, a little over at the top of the swing), and how far round from
// facing its flank to facing ahead (`face`, 0 to 1)
export function mountPlace(u: number): { side: number; up: number; face: number } {
  const x = Math.max(0, Math.min(1, u));
  const rise = smoothK((x - 0.2) / 0.55);
  return { side: 1 - smoothK((x - 0.4) / 0.5), up: rise + 0.12 * Math.sin(Math.PI * smoothK((x - 0.35) / 0.55)), face: smoothK((x - 0.45) / 0.5) };
}

// Where each hand is in the climb (1 at its highest reach, -1 at the shoulder): the right and the left, half a cycle apart (pure: tests/interiors/limbs)
export const climbCycle = (phase: number): [number, number] => [Math.sin(phase), Math.sin(phase + Math.PI)];
// How far through the cycle a climber is who has gone `height` metres up or down a ladder: once round every two rungs (rungs 0.32 apart, the map's)
export const RUNG = 0.32;
export const climbPhase = (height: number) => (height / (2 * RUNG)) * Math.PI * 2;
export const motion = (o: Partial<Motion> = {}): Motion => ({ posture: 0, ready: false, pitch: 0, air: false, firedAt: -99, kick: 0.4, swingAt: -99, swing: 0, blocking: false, hitAt: -99, ...o });
export const nowSeconds = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
// How hard a ranged weapon kicks (shared/logic/shooter.ts gunKick: the same rule widens its spread)
export const kickOf = (name: string, damage = 0): number => gunKick(name, damage).kick;

// The motion's states eased over frames (0 to 1): a figure goes into a crouch, up into a guard, onto its belly, over a moment, not at once
// (`whirl`: how far round a double blade has been spun in its block, radians: it spins as fast as the block is held and, let go, runs on to a whole turn)
// (`pin`: how far drawn up into a power's hold, Motion.pinned)
// What a belt holds: a pistol, a saber, a blade or a thing to throw; a rifle, a staff or a bow is carried in the hand
export const stows = (hold: Hold) => hold === "pistol" || hold === "saber" || hold === "melee" || hold === "throw";
// How long a weapon takes to come off the belt, and a blade to light and to go out (seconds)
export const DRAW = { hand: 0.4, light: 0.26, dark: 0.2 };
// A saber's blade out to `lit` of its length (0 in its hilt, 1 whole), as the turn of its limb: a quaternion with no turn, only a squeeze across its axis (the limb
// shaders and posedPoint turn a point by v + 2 q × (q × v + w v), which for w = 0 shortens what lies across q). The blade is drawn across the figure's side axis
export const bladeOut = (lit: number): [number, number, number, number] => (lit >= 1 ? [0, 0, 0, 1] : [Math.sqrt((1 - Math.max(0, lit)) / 2), 0, 0, 0]);
export interface Eased { draw?: number; lit?: number; ready: number; crouch: number; prone: number; air: number; block: number; swim: number; climb: number; mount: number; whirl?: number; pin?: number; over?: number; overHow?: { how: "vault" | "edge"; u: number } }
export const eased = (): Eased => ({ ready: 0, crouch: 0, prone: 0, air: 0, block: 0, swim: 0, climb: 0, mount: 0, whirl: 0, pin: 0 });
export const WHIRL = { rate: 16, settle: 9 };
export function easeMotion(e: Eased, m: Motion, dt: number, hold: Hold = "none", drawn: boolean | undefined = m.drawn): Eased {
  const k = 1 - Math.exp(-dt * 9);
  if (drawn === undefined) e.draw = e.lit = undefined;
  else {
    const lit = e.lit ?? 0;
    e.draw = !stows(hold) ? 1 : Math.max(0, Math.min(1, (e.draw ?? 0) + (drawn ? dt : lit > 0 ? 0 : -dt) / DRAW.hand));
    e.lit = Math.max(0, Math.min(1, lit + (drawn && !m.down && e.draw > 0.8 ? dt / DRAW.light : -dt / DRAW.dark)));
  }
  const inHand = (e.draw ?? 1) > 0.6;
  e.ready += (((m.ready || m.blocking) && inHand ? 1 : 0) - e.ready) * k;
  e.crouch += ((m.posture === 1 ? 1 : 0) - e.crouch) * k;
  e.prone += ((m.posture === 2 ? 1 : 0) - e.prone) * (1 - Math.exp(-dt * 6));
  e.air += ((m.air ? 1 : 0) - e.air) * (1 - Math.exp(-dt * 14));
  e.block += ((m.blocking ? 1 : 0) - e.block) * (1 - Math.exp(-dt * 16));
  e.swim += ((m.posture === 3 ? 1 : 0) - e.swim) * (1 - Math.exp(-dt * 5));
  e.climb += ((m.climb !== undefined ? 1 : 0) - e.climb) * (1 - Math.exp(-dt * 10));
  e.over = (e.over ?? 0) + ((m.over ? 1 : 0) - (e.over ?? 0)) * (1 - Math.exp(-dt * 16));
  if (m.over) e.overHow = m.over;
  e.mount += ((m.mount !== undefined ? 1 : 0) - e.mount) * (1 - Math.exp(-dt * 18));
  e.pin = (e.pin ?? 0) + ((m.pinned ? 1 : 0) - (e.pin ?? 0)) * (1 - Math.exp(-dt * 7));
  const w = e.whirl ?? 0;
  const left = (Math.PI * 2 - (w % (Math.PI * 2))) % (Math.PI * 2);
  e.whirl = (w + (e.block >= 0.5 ? WHIRL.rate * e.block : left > 1e-3 ? Math.min(left / dt, WHIRL.settle) : 0) * dt) % (Math.PI * 200);
  return e;
}

export const smoothK = (v: number) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
export const add3 = (a: J3 | undefined, b: J3, k = 1): J3 => [(a?.[0] ?? 0) + b[0] * k, (a?.[1] ?? 0) + b[1] * k, (a?.[2] ?? 0) + b[2] * k];
const blendJ = (a: Joints, b: Joints, k: number): Joints => {
  if (k <= 0) return a;
  const out: Joints = { ...a };
  for (const j of JOINTS) {
    if (!a[j] && !b[j]) continue;
    const x = a[j] ?? [0, 0, 0];
    const y = b[j] ?? [0, 0, 0];
    // (a turn the blade has made is not turned back: the short way round)
    out[j] = [x[0] + wrapTurn(y[0] - x[0]) * k, x[1] + wrapTurn(y[1] - x[1]) * k, x[2] + wrapTurn(y[2] - x[2]) * k];
  }
  return out;
};
// How a person holds what is in their hands and fights with it: a saber by its form and its kind (saberplay.ts), a blade or a pole their own way
export const styleOf = (hold: Hold, saber: SaberStyle, kit: SaberKit = "single"): Style | undefined => (hold === "saber" ? styleFor(kit, saber) : hold === "melee" ? MELEE : hold === "pole" ? POLE : undefined);
// How long the move a figure is on takes (the first combo's `n`th, when there is no figure's own)
export const strikeSeconds = (hold: Hold, saber: SaberStyle, n: number, kit: SaberKit = "single"): number => {
  const st = styleOf(hold, saber, kit);
  if (!st) return 0.45;
  const c = comboOf(st, { combo: 0, chain: n });
  return moveSeconds(st, c[((n % c.length) + c.length) % c.length]);
};

// What the pose asks of the body as a whole: how far it is lowered (bent knees), lifted (a leap), turned about (a spin) and tipped onto its front (prone)
// (2026-11-04: `sway` the body's shift sideways over the foot it stands on, `roll` its tilt side to side (hips dropping with the stride, a bank into
// a turn), `pitch` its lean forward and back (into a start, back at a stop))
export interface Root { drop: number; lift: number; spin: number; tip: number; sway: number; roll: number; pitch: number; step: number; tread?: number; down?: [number, number]; loose?: boolean }

// How one person carries themselves (2026-11-04; the user: "a more AAA ... feel to the NPCs/characters ... and their animations"): the same walk is
// not everyone's. A persona is worked out from who they are (a name's hash), so the same person always moves the same way, and a crowd does not
// move as one: how long the stride, how much the hips and shoulders sway, how much the body bobs, how far the shoulders slump forward and the
// head drops (a weary one, a proud one stands tall: negative), how far the arms swing, how much they fidget at rest, and where each is in its own
// slow cycles (so two people standing together do not shift their weight at the same moment)
export interface Persona { stride: number; sway: number; bounce: number; slump: number; swing: number; fidget: number; phase: number }
export const NEUTRAL: Persona = { stride: 1, sway: 1, bounce: 1, slump: 0, swing: 1, fidget: 1, phase: 0 };
export function personaOf(seed: number): Persona {
  // (a small generator from the seed: the same numbers every time)
  let x = (Math.floor(Math.abs(seed)) % 2147483647) + 1;
  const next = () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
  next();
  const range = (a: number, b: number) => a + (b - a) * next();
  return { stride: range(0.9, 1.12), sway: range(0.6, 1.6), bounce: range(0.7, 1.4), slump: range(-0.05, 0.14), swing: range(0.75, 1.3), fidget: range(0.6, 1.5), phase: range(0, Math.PI * 2) };
}
// The lengths of a leg (from the pivots: the hip's height, the knee's), to work out how far bent knees lower the body
// (`pivots`: the model's, for one with feet: it walks on them, footGait)
export interface LegSize { hip: number; knee: number; pivots?: Float32Array }
const LIMB_OF: Record<Joint, number> = { legR: 1, legL: 2, shinR: 16, shinL: 17, armR: 3, armL: 4, foreR: 14, foreL: 15, chest: 13, weapon: 18, head: 19, weaponL: 29, whip1: 30, whip2: 31, footR: 42, footL: 43 };

// The follow-through after a throw or a spray (seconds), and how a figure without joints (a beast, a plant) shows the same: it rears back over
// the wind-up and snaps forward after (a breath, a spit), and lunges into a blow (`creatureLunge`: the pitch forward and the reach forward)
export const ACT_OUT = 0.3;
export function creatureLunge(now: number, swingAt: number, swingFor: number, actAt: number, actFor: number): { pitch: number; reach: number; rise: number } {
  const s = now - swingAt;
  if (s >= 0 && s < swingFor + 0.25) {
    const k = Math.min(1, s / swingFor);
    // (drawn back, then thrown forward at the instant it lands, then recovering)
    const p = s < swingFor ? -0.12 * Math.sin(Math.PI * k) + 0.3 * k ** 4 : 0.3 * (1 - (s - swingFor) / 0.25);
    return { pitch: p, reach: Math.max(0, p) * 1.2, rise: 0 };
  }
  const a = now - actAt;
  if (a >= 0 && a < actFor + ACT_OUT) {
    if (a < actFor) { const k = smooth(Math.min(1, a / actFor)); return { pitch: -0.32 * k, reach: -0.1 * k, rise: 0.12 * k }; }
    const k = 1 - (a - actFor) / ACT_OUT;
    return { pitch: 0.25 * k, reach: 0.2 * k, rise: 0 };
  }
  return { pitch: 0, reach: 0, rise: 0 };
}
// Where a blade points as the joints give it (the trunk, arm, forearm and wrist about x, and the turn of the trunk and arm about y)
const aimOf = (j: Joints) => ({ pitch: (j.chest?.[0] ?? 0) + (j.armR?.[0] ?? 0) + (j.foreR?.[0] ?? 0) + (j.weapon?.[0] ?? 0), yaw: (j.chest?.[1] ?? 0) + (j.armR?.[1] ?? 0) + (j.weapon?.[1] ?? 0) });
const LASH = { first: 0.05, second: 0.11, gain: 0.7 };
// Where the lash hangs from a hand, the way the model is drawn (models.tsx `whipAt`: the first length along the weapon's own line, which is 47.5 degrees
// above level when the hand's turns about x add up to nothing; a turn of `p` about x lowers it by `p`): the second length falls steeply, the third a
// little less (the tip is curled in the model), so that a whip let go of hangs and does not stand up (2026-11-04, the user: "it should naturally
// droop with a textile looking quality")
const LASH_LINE = (47.5 * Math.PI) / 180;
const HANG = { first: (-62 * Math.PI) / 180, second: (-98 * Math.PI) / 180 };
// The two bends of a whip's lash: the lash follows the hand, so each bend is the turn the hand has made since a moment before (the further along the
// lash, the longer ago), whatever way it was going; at rest the lash hangs under its own weight, swaying and rippling as cloth does, and at the end of a
// blow its tip cracks over and settles
function lashBend(style: Style, move: ReturnType<typeof moveOf>, since: number, dur: number, guard: Joints, oneHand: boolean, now: Joints, impactAt: number, t: number, chained = false): Joints {
  const at = (back: number) => {
    const x = since - back;
    return x >= 0 && x < dur ? aimOf(sampleMove(move, x / dur, guard, oneHand).joints) : aimOf(guard);
  };
  const here = aimOf(now);
  const one = at(LASH.first);
  const two = at(LASH.second);
  const active = since >= 0 && since < dur;
  // (hanging: fully when not in use, let go of over the first moments of a blow (a chained blow starts with it let go already), and taken up again over
  // most of a second after it)
  const hang = active ? 0.05 + (chained ? 0 : 0.95 * Math.exp(-since / 0.14)) : since < 0 ? 1 : 0.05 + 0.95 * smoothK((since - dur) / 0.9);
  let crack = 0;
  if (active && impactAt >= 0 && since > impactAt) crack = 0.9 * Math.exp(-(since - impactAt) / 0.09) * Math.sin((since - impactAt) * 48);
  const g = LASH.gain;
  // (what the lash does as the hand moves it: each length lags the one before)
  const lag1: J3 = [Math.max(-0.8, Math.min(0.8, (one.pitch - here.pitch) * g)), Math.max(-0.8, Math.min(0.8, (one.yaw - here.yaw) * g)), 0];
  const lag2: J3 = [Math.max(-1.0, Math.min(1.0, (two.pitch - one.pitch) * g * 1.2)) + crack * 0.6, Math.max(-1.0, Math.min(1.0, (two.yaw - one.yaw) * g * 1.2)), 0];
  // (what it does hanging: each length falls from the one before whatever the hand does, whole turns not turned back; the hand's line is 47.5
  // degrees up less its own turns about x, so the length that points at `target` is turned by LASH_LINE - target - pitch)
  const b1 = wrapTurn(LASH_LINE - HANG.first - here.pitch);
  const b2 = wrapTurn(HANG.first - HANG.second);
  // (a slow pendulum and a ripple running down it, the tip a beat behind the rest, more as it is used)
  const slow = active ? since * 16 : t * 2.3;
  const sway = hang * 0.3 + (active ? 0.08 : 0);
  const rip = hang * 0.14;
  const hung1: J3 = [b1 + Math.sin(t * 1.7 + 0.4) * 0.07 * hang + Math.sin(slow * 1.3) * rip, Math.sin(slow) * sway, 0];
  const hung2: J3 = [b2 + Math.sin(t * 2.1 + 1.6) * 0.14 * hang + Math.sin(slow * 1.3 - 1.2) * rip * 1.5, Math.sin(slow - 1.1) * sway * 1.6, Math.sin(t * 1.4 + 0.5) * 0.08 * hang];
  const mix = (x: J3, y: J3): J3 => [x[0] + wrapTurn(y[0] - x[0]) * hang, x[1] + wrapTurn(y[1] - x[1]) * hang, x[2] + wrapTurn(y[2] - x[2]) * hang];
  return { whip1: mix(lag1, hung1), whip2: mix(lag2, hung2) };
}

// Both hands on a double blade (2026-11-04, the user: "the staff is not positioned in the hands correctly, the character is holding the blade"): the
// right hand and the staff are where the arm and the wrist put them; the left hand is reached to the hilt, `STAFF_ARMS.gap` along the shaft from the
// right, whichever way the staff is turned. Two-bone: the arm's own lengths (from how it is drawn), the elbow let fall and out
const [Qa, Qf, Qw, Qg, Qh, Qt] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
// (the right forearm's line in its own frame, as the double blade's arms are drawn: the staff is twirled about it)
const STAFF_FOREARM = new THREE.Vector3(...STAFF_ARMS.right.hand).sub(new THREE.Vector3(...STAFF_ARMS.right.elbow)).normalize();
const Eu = new THREE.Euler();
const turnOf = (q: THREE.Quaternion, j: J3 | undefined) => q.setFromEuler(Eu.set(j?.[0] ?? 0, j?.[1] ?? 0, j?.[2] ?? 0));
const vec = (p: J3) => new THREE.Vector3(p[0], p[1], p[2]);
// (2026-12-04, the user: "The left hand is at the wrong angle for double blade sabres so the handle clips right through the palm"): the hand is turned
// on its forearm (the wrist rolled) so that its palm faces the shaft and its thumb runs up the shaft toward the right hand, and it is the hollow of its
// curled fingers (HAND_HOLLOW, as the rifle's left hand) that is put on the shaft, not the hand's own point, which is the heel of the palm
export function gripStaff(j: Joints, twirl = 0): { armL: J3; foreL: J3; miss: number } {
  const A = STAFF_ARMS;
  turnOf(Qa, j.armR);
  turnOf(Qf, j.foreR);
  turnOf(Qw, j.weapon);
  if (twirl) Qw.premultiply(Qt.setFromAxisAngle(STAFF_FOREARM, twirl));
  const sr = vec(A.shoulder).setX(-A.shoulder[0]);
  const er = vec(A.right.elbow);
  const hr = vec(A.right.hand);
  const hand = sr.clone().add(er.clone().sub(sr).applyQuaternion(Qa)).add(hr.clone().sub(er).applyQuaternion(Qg.copy(Qa).multiply(Qf)));
  const axis = vec(A.dir).normalize().applyQuaternion(Qh.copy(Qg).multiply(Qw));
  const onShaft = hand.addScaledVector(axis, -A.gap);
  const sl = vec(A.shoulder);
  const el = vec(A.left.elbow);
  const hl = vec(A.left.hand);
  const u0 = el.clone().sub(sl);
  const f0 = hl.clone().sub(el);
  const [l1, l2] = [u0.length(), f0.length()];
  const f0n = f0.clone().normalize();
  // (the palm as the hand is built: fitLimb turns the left hand's (-1, 0, 0) from hanging to the forearm's line)
  const palm0 = new THREE.Vector3(-1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), f0n));
  let q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  let target = onShaft.clone();
  let placed = target.clone();
  for (let pass = 0; pass < 3; pass++) {
    const to = target.clone().sub(sl);
    const d = Math.min(l1 + l2 - 0.005, Math.max(Math.abs(l1 - l2) + 0.02, to.length()));
    const dir = to.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const pole = new THREE.Vector3(0.3, -1, -0.2);
    const perp = pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const elbow = sl.clone().addScaledVector(dir, a).addScaledVector(perp, h);
    q1 = new THREE.Quaternion().setFromUnitVectors(u0.clone().normalize(), elbow.clone().sub(sl).normalize());
    const reach = sl.clone().addScaledVector(dir, d);
    const local = reach.clone().sub(elbow).normalize().applyQuaternion(q1.clone().invert());
    q2 = new THREE.Quaternion().setFromUnitVectors(f0n, local);
    // the wrist rolled: the palm (where the hand is turned to now) brought to face the shaft, square to the forearm, the thumb up the shaft
    const fore = reach.clone().sub(elbow).normalize();
    const want = fore.clone().cross(axis);
    if (want.lengthSq() > 1e-6) {
      want.normalize();
      const q12 = q1.clone().multiply(q2);
      const now = palm0.clone().applyQuaternion(q12);
      const roll = Math.atan2(now.clone().cross(want).dot(fore), now.dot(want));
      q2.multiply(new THREE.Quaternion().setFromAxisAngle(f0n, roll));
    }
    // (where the hand point goes so that the hollow of the fingers is on the shaft)
    const q12 = q1.clone().multiply(q2);
    placed = sl.clone().add(u0.clone().applyQuaternion(q1)).add(f0.clone().applyQuaternion(q12));
    const palm = palm0.clone().applyQuaternion(q12);
    const hollow = placed.clone().addScaledVector(fore, HAND_HOLLOW.along).addScaledVector(palm, HAND_HOLLOW.in);
    target = target.clone().add(onShaft.clone().sub(hollow));
  }
  const [e1, e2] = [new THREE.Euler().setFromQuaternion(q1, "XYZ"), new THREE.Euler().setFromQuaternion(q2, "XYZ")];
  // (how far the hollow of the hand ends from the shaft: nothing, unless the arm cannot reach)
  const q12 = q1.clone().multiply(q2);
  const fore = f0n.clone().applyQuaternion(q12);
  const hollow = placed.clone().addScaledVector(fore, HAND_HOLLOW.along).addScaledVector(palm0.clone().applyQuaternion(q12), HAND_HOLLOW.in);
  return { armL: [e1.x, e1.y, e1.z], foreL: [e2.x, e2.y, e2.z], miss: hollow.distanceTo(onShaft) };
}
// The face kept clear of a blade (2026-12-04, the user: "the crossguard clips into the characters face"): where the arms, the wrist and the trunk put a
// saber held in the hand (one hand or both: a single blade, a broadsaber, a crossguard), its hilt, its blade and a crossguard's prongs (which stand
// out to either side of the hilt) are found in the trunk's frame, the way the arms are drawn (models.tsx `poses.saber`, for a body of bulk 1); if any
// is in the head (an ellipsoid round it, a finger's width over its skin), the arms are swung about the shoulders, the hands carried out to the side,
// just as far as clears it, whichever way is the shorter
// (a double blade's arms are STAFF_ARMS, its blades reaching both ways from the hand, and it may be twirled)
interface HeldArms { elbowR: readonly number[]; handR: readonly number[]; dir: readonly number[]; from: number; to: number }
const SABER_ARMS: HeldArms = { elbowR: [-0.24, 0.13, 0.06], handR: [-0.12, 0.05, 0.2], dir: [0, 0.6, 0.55], from: -0.1, to: 0.72 };
// (a whip's hilt and the first of its lash)
const WHIP_HELD: HeldArms = { elbowR: SABER_ARMS.elbowR, handR: SABER_ARMS.handR, dir: SABER_ARMS.dir, from: -0.08, to: 0.25 };
const STAFF_HELD: HeldArms = { elbowR: STAFF_ARMS.right.elbow, handR: STAFF_ARMS.right.hand, dir: STAFF_ARMS.dir, from: -0.68, to: 0.64 };
const SHOULDER_R = [-0.19, 0.34, 0] as const;
// (in the same frame: the head's middle and its half sizes, with the width of a hilt over them; along the blade from the hand: the pommel, the prongs, the blade's end; the prongs' half span)
const FACE = { at: [0, 0.525, 0.014], r: [0.118, 0.152, 0.148] } as const;
const HILT = { prongs: 0.095, span: 0.127 };
const [Fa, Ff, Fw] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const FV = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
// How far into the head the saber is: the least of (distance in the head's half sizes) over points along it; under 1 is in it
export function saberToFace(j: Joints, prongs: boolean, held: HeldArms = SABER_ARMS, twirl = 0, grow: readonly number[] = NO_GROW): number {
  const [S, E, H, D, X] = FV;
  turnOf(Fa, j.armR);
  turnOf(Ff, j.foreR);
  turnOf(Fw, j.weapon);
  if (twirl) Fw.premultiply(Qt.setFromAxisAngle(STAFF_FOREARM, twirl));
  S.set(...SHOULDER_R);
  E.set(held.elbowR[0], held.elbowR[1], held.elbowR[2]).sub(S).applyQuaternion(Fa).add(S);
  Ff.premultiply(Fa);
  H.set(held.handR[0] - held.elbowR[0], held.handR[1] - held.elbowR[1], held.handR[2] - held.elbowR[2]).applyQuaternion(Ff).add(E);
  Fw.premultiply(Ff);
  D.set(held.dir[0], held.dir[1], held.dir[2]).normalize().applyQuaternion(Fw);
  X.set(1, 0, 0).applyQuaternion(Fw);
  let least = Infinity;
  const p = new THREE.Vector3();
  const at = (along: number, side: number) => {
    p.copy(H).addScaledVector(D, along).addScaledVector(X, side);
    // (the margin is for the hilt and the prongs, round the face and the sides of the head below the brow; over the crown, and for the blade, the head
    // is as it is)
    const g = p.y - FACE.at[1] > 0.4 * FACE.r[1] || along > HILT.prongs + 0.03 ? NO_GROW : grow;
    const d = Math.hypot((p.x - FACE.at[0]) / (FACE.r[0] * g[0]), (p.y - FACE.at[1]) / (FACE.r[1] * g[1]), (p.z - FACE.at[2]) / (FACE.r[2] * g[2]));
    if (d < least) least = d;
  };
  for (let i = 0; i <= 12; i++) at(held.from + ((held.to - held.from) * i) / 12, 0);
  if (prongs) for (const side of [-1, -0.5, 0.5, 1]) at(HILT.prongs, side * HILT.span);
  return least;
}
// (a crossguard's prongs are kept well off the face, out beside the head, not just off its skin: the head's size grown by `CROSSGUARD_CLEAR` before
// it and to either side, below the brow; over the crown, where a blade whirled over the head passes, as it is)
const NO_GROW = [1, 1, 1] as const;
export const CROSSGUARD_CLEAR = [1.55, 1, 1.55] as const;
export function clearFace(j: Joints, prongs: boolean, twoHands: boolean, held: HeldArms = SABER_ARMS, twirl = 0): Joints {
  const grow = prongs ? CROSSGUARD_CLEAR : NO_GROW;
  // (a little over the line, for what the breath and the stride add after)
  const need = 1.06;
  if (saberToFace(j, prongs, held, twirl, grow) >= need) return j;
  // (the arms swung about the shoulders, both alike: about the upright (the hands carried out to the side), about the line to the front (out and up
  // beside the head, for an arm raised over it) or about the line across (lower))
  const turned = (axis: 0 | 1 | 2, by: number): Joints => {
    const add = (v: J3 | undefined): J3 => { const o: J3 = [v?.[0] ?? 0, v?.[1] ?? 0, v?.[2] ?? 0]; o[axis] += by; return o; };
    return { ...j, armR: add(j.armR), ...(twoHands ? { armL: add(j.armL) } : {}) };
  };
  let best = j, most = saberToFace(j, prongs, held, twirl, grow);
  for (let k = 1; k <= 16; k++) for (const [axis, sign] of [[1, -1], [1, 1], [2, -1], [0, 1], [2, 1]] as const) {
    const t = turned(axis, sign * 0.06 * k);
    const d = saberToFace(t, prongs, held, twirl, grow);
    if (d >= need) return t;
    if (d > most) { most = d; best = t; }
  }
  return best;
}
// A second pair of arms (2026-11-05, the user: "besalisk 4 arm animation variations"). The model rests them bent, the forearms forward and the hands at the belt (models.tsx
// `buildHumanoid`), under the first pair, which hangs or holds the gun. They keep their own time and rhythm: against the first pair at a walk (the right lower with the left upper, a little
// less, so the four swing like a crawling beast's legs), a gesture now and then at rest (a hand lifts and opens, one at a time, each side its own rhythm by the person), drawn in at the
// belt while the first pair aims or fights (and braced against the trunk's twist, so the hands keep their place as the shoulders turn), tucked in a crouch, thrown up in the air,
// sculling in water, hanging when prone.
export interface LowerCtx { t: number; amp: number; swing: number; run: number; calm: number; ready: number; hold: Hold; crouch: number; prone: number; swim: number; air: number; persona: Persona }
export function lowerArms(out: Pose, J: Joints, c: LowerCtx): void {
  const { t, amp, swing, run, calm, ready, persona } = c;
  const twist = J.chest?.[1] ?? 0;
  const pitch = J.chest?.[0] ?? 0;
  const upright = 1 - c.prone;
  for (const side of ["R", "L"] as const) {
    const sgn = side === "R" ? -1 : 1;
    // (each side has its own phase: the lower arms never gesture together)
    const phase = persona.phase * 1.3 + (side === "R" ? 0 : 2.4);
    const rate = 0.42 + 0.1 * persona.fidget + (side === "R" ? 0 : 0.07);
    // a gesture swells now and then (a cube of the sine, so that most of the time it is nothing)
    const g = Math.max(0, Math.sin(t * rate + phase)) ** 3 * calm * persona.fidget;
    let arm = -sgn * swing * ARM * 0.7 * (1 + 0.5 * run) * persona.swing;
    let fore = -0.05 * amp;
    let ay = 0;
    let az = -sgn * 0.04;
    arm += -0.32 * g - 0.12 * ready - 0.4 * c.crouch;
    fore += -0.75 * g - 0.18 * ready - 0.3 * c.crouch;
    az += -sgn * 0.22 * g;
    ay = -twist * 0.55 * ready + sgn * 0.1 * g;
    arm += -pitch * 0.25;
    // (a breath lifts the hands a touch)
    arm += Math.sin(t * 1.9 + persona.phase + (side === "R" ? 0 : 1)) * 0.012 * calm;
    // in the air: thrown up and out; in the water: sculling, tucked when swimming on
    arm += -1.4 * c.air;
    az += -sgn * 0.6 * c.air;
    if (c.swim > 0.001) {
      arm += (-0.35 + 0.3 * Math.sin(t * 3 + phase)) * c.swim;
      fore += -0.5 * c.swim;
      az += -sgn * 0.5 * c.swim;
    }
    // prone: let go and hang
    arm = arm * upright + 0.35 * c.prone;
    fore = fore * upright - 0.3 * c.prone;
    setEuler(out, side === "R" ? LIMB.armR2 : LIMB.armL2, arm, ay, az);
    setEuler(out, side === "R" ? LIMB.foreR2 : LIMB.foreL2, fore, 0, 0);
  }
}
const SOLE_V = new THREE.Vector3();
// A person's pose this frame
// (`unbend`: how far this figure's arms are from hanging as built, unbendOf: the fallen, flung and held are posed from hanging arms)
export function humanPose(s: Stride, t: number, m: Motion, e: Eased, hold: Hold, saber: SaberStyle, now: number, legs: LegSize, out: Pose = restPose(), persona: Persona = NEUTRAL, kitOf: SaberKit = "single", unbend?: Unbend, fists?: Fists): Root {
  for (let i = 1; i < LIMBS; i++) out.set([0, 0, 0, 1], i * 4);
  // (on a ladder both hands are on the rungs, getting on a mount on its saddle: what they held is slung for it)
  if (e.climb > 0.5 || e.mount > 0.5 || m.over) hold = "none";
  // (its weapon on the belt, the hand is empty: drawing it, the hand goes down to the belt and comes up with it)
  const away = e.draw !== undefined && e.draw < 0.5;
  const drawing = e.draw !== undefined && stows(hold) ? Math.sin(Math.PI * e.draw) : 0;
  if (away) hold = "none";
  const amp = s.amp;
  const run = Math.max(0, Math.min(1, (s.speed - 2.6) / 3));
  const swing = Math.sin(s.phase) * amp;
  const { crouch: c, prone: p, air: a } = e;
  const upright = 1 - p;
  const J: Joints = {};
  const put = (j: Joint, v: J3, k = 1) => { J[j] = add3(J[j], v, k); };
  // At rest the body is alive: it breathes (the ribs lift, the shoulders rise a little, the head settles), shifts its weight from one foot
  // to the other over several seconds (the loaded leg straight, the other eased, the hips dropping to the unloaded side, the shoulders
  // leveling against them), and the head steadies against the trunk. Fades out as the figure walks, aims, crouches, lies down or leaps.
  const calm = (1 - smoothK(amp / 0.3)) * upright * (1 - 0.75 * e.ready) * (1 - 0.6 * c) * (1 - a) * (1 - e.swim);
  const breath = Math.sin(t * 1.9 + persona.phase);
  const shift = Math.sin(t * 0.43 + persona.phase * 1.7);
  const loadL = Math.max(0, shift) * calm * persona.fidget;
  const loadR = Math.max(0, -shift) * calm * persona.fidget;
  put("legR", [-0.07 * loadL, 0, -0.03 * loadL]);
  put("shinR", [0.16 * loadL, 0, 0]);
  put("legL", [-0.07 * loadR, 0, 0.03 * loadR]);
  put("shinL", [0.16 * loadR, 0, 0]);
  // The legs: a stride (longer at a run, shorter crouched), the knee bending as the leg swings through; crouched, the knees deep and the
  // weight forward; in the air, tucked; prone, straight
  const reach = LEG * (1 + 0.4 * run) * (1 - 0.45 * c);
  const flex = 0.55 + 0.85 * run;
  // (one with feet walks by the motion-captured gaits, and its crouch is a crouched walk's when it moves)
  const gait = legs.pivots ? footGait(s, c) : null;
  const tread = gait ? treadOf(amp) * (1 - a) : 0;
  const long = 1 + (persona.stride - 1) * 0.5;
  if (gait) {
    for (const j of ["legR", "legL"] as const) put(j, [gait.keys[j][0] * long, gait.keys[j][1], gait.keys[j][2]], tread);
    for (const j of ["shinR", "shinL"] as const) put(j, gait.keys[j], tread);
  } else {
    put("legR", [swing * reach, 0, 0]);
    put("legL", [-swing * reach, 0, 0]);
    put("shinR", [amp * (0.12 + flex * Math.max(0, -Math.cos(s.phase))), 0, 0]);
    put("shinL", [amp * (0.12 + flex * Math.max(0, Math.cos(s.phase))), 0, 0]);
  }
  const low = c * (1 - tread);
  put("legR", [-0.75 * low, 0, -0.08 * low]);
  put("legL", [-1.12 * low, 0, 0.08 * low]);
  put("shinR", [1.5 * low, 0, 0]);
  put("shinL", [1.62 * low, 0, 0]);
  put("legR", [-0.75 * a, 0, -0.1 * a]);
  put("legL", [-1.05 * a, 0, 0.1 * a]);
  put("shinR", [1.25 * a, 0, 0]);
  put("shinL", [1.1 * a, 0, 0]);
  // The trunk: leaning into a run and over a crouch, breathing, twisting a little against the stride (and against the hips, which twist the other
  // way: `spin` below), a slump or a proud chest by who they are, the shoulders leveling against the hips' drop; into a start the trunk leans
  // forward and back at a stop (`accel`)
  const lean = Math.max(-0.1, Math.min(0.14, (s.accel ?? 0) * 0.016)) * Math.min(1, 0.4 + amp);
  // (standing on the left foot (shift > 0) the body tips toward it: a negative roll, about z positive tips the top to the figure's right)
  const hipRoll = -shift * 0.022 * calm * persona.sway;
  put("chest", [0.04 * amp + 0.2 * run * amp + 0.32 * c + breath * 0.014 * (1 - 0.5 * e.ready) + persona.slump * (0.6 * calm + 0.5 * amp) + lean * 0.6, -swing * 0.1 * persona.sway, -hipRoll * 0.8]);
  // (the head steadies against the trunk's lean, the chin drops with a slump, and a breath lifts it a touch)
  put("head", [-0.1 * run * amp - 0.2 * c - 0.5 * (0.04 * amp + 0.2 * run * amp + lean * 0.6) + persona.slump * 0.7 - breath * 0.006, Math.sin(t * 0.31) * Math.sin(t * 0.17) * 0.3 * (1 - e.ready) * persona.fidget + (legs.pivots ? Math.max(-0.5, Math.min(0.5, (s.turn ?? 0) * 0.16)) * Math.min(1, s.speed) * (1 - e.ready) : 0), hipRoll * 0.5]);
  // The arms by what the hands hold
  const ready = e.ready;
  const free = (side: "R" | "L", k: number) => {
    const sgn = side === "R" ? -1 : 1;
    const armX = sgn * swing * ARM * (1 + 0.7 * run) * persona.swing;
    // (the ribs lift the arms a touch with a breath, the arms hang a little forward and sway at rest; the elbow flexes as the hand comes forward,
    // relaxing on the back swing)
    put(`arm${side}`, [armX * k - 0.35 * c - 0.6 * a + Math.sin(t * 0.8 + persona.phase + (sgn > 0 ? 1 : 0)) * 0.02 * calm * k, 0, -sgn * (0.08 + 0.35 * a + breath * 0.012 * calm)]);
    put(`fore${side}`, [-(0.1 + 0.15 * amp + 1.0 * run * amp) * k - 0.35 * c - 0.5 * Math.max(0, -armX) * k * (1 - 0.3 * run), 0, 0]);
  };
  const kit = m.kit ?? kitOf;
  // (nothing in the hands: fought with by a style of its own, saberplay.ts fistsOf; out of a fight the arms swing as anyone's do)
  const bare = hold === "none" ? m.fists ?? fists : undefined;
  const style = bare ? fistStyle(bare) : styleOf(hold, saber, kit);
  let kicking = false;
  let lift = 0;
  let spin = 0;
  let step = 0;
  // (a double blade spun in the hand: about the forearm's line, laid on the wrist's turn below)
  let twirl = 0;
  switch (bare && (ready > 0.001 || now - m.swingAt < 1.5) ? "fists" : hold) {
    case "none":
      free("R", 1);
      free("L", 1);
      break;
    case "carry":
      put("armR", [Math.sin(t * 1.2) * 0.02, 0, 0]);
      put("armL", [Math.sin(t * 1.2 + 1) * 0.02, 0, 0]);
      break;
    case "pistol": {
      // Down at the side, pointed at the ground; ready, out at shoulder height in both hands, aimed
      free("L", 1 - ready);
      put("armR", [(-swing * ARM * 0.4) * (1 - ready) + (-1.45 - m.pitch) * ready, 0.12 * ready, 0]);
      put("foreR", [-0.3 * (1 - ready), 0, 0]);
      put("weapon", [0.55 * (1 - ready) + 1.45 * ready, 0, 0]);
      put("armL", [(-1.3 - m.pitch) * ready, -0.5 * ready, 0]);
      put("foreL", [-0.55 * ready, 0, 0]);
      put("chest", [0, 0.15 * ready, 0]);
      put("head", [0, -0.12 * ready, 0]);
      break;
    }
    case "rifle": {
      // Carried at the low ready, the muzzle down; ready, at the shoulder, aimed (both arms alike: the hands stay on the gun)
      const arms = 0.72 * (1 - ready) + (-0.2 - m.pitch) * ready + swing * 0.05;
      put("armR", [arms, 0, 0]);
      put("armL", [arms, 0, 0]);
      // (the gun lies inward across the face: the shoulders turn bladed to it and the head looks down the sights)
      put("chest", [0.04 * ready, -0.42 * ready, 0]);
      put("head", [0.06 * ready, 0.36 * ready, 0]);
      break;
    }
    case "bow": {
      // A bow: side on to the target, the head turned back along the arrow (the arms and the bow are set after, by bowArms, from where the
      // figure's own joints are); carried, a little turned
      put("chest", [0.03 * ready, -1.0 * ready - 0.1 * (1 - ready), 0]);
      put("head", [0.04 * ready, 0.9 * ready, 0.05 * ready]);
      break;
    }
    case "throw": {
      // A thing to throw in the right hand: carried at the side, swinging a little; ready, cocked by the shoulder, the elbow out, the left hand out before
      // the body toward what it will throw at
      free("L", 1 - ready);
      put("armR", [(-swing * ARM * 0.6) * (1 - ready) - 0.55 * ready, 0, -0.35 * ready]);
      put("foreR", [-0.3 * (1 - ready) - 1.85 * ready, 0, 0]);
      put("armL", [-1.0 * ready, 0, 0.1 * ready]);
      put("foreL", [-0.35 * ready, 0, 0]);
      put("chest", [0, 0.22 * ready, 0]);
      put("head", [0, -0.15 * ready, 0]);
      break;
    }
    default: {
      if (!style) break;
      // A blade, staff or whip: carried at the side (pointed down and forward) or held in its guard; a move of its combo runs through its keys
      // (the next of a chain starting from where the last one was); a parry blends to the block
      const guard = guardJoints(style);
      const two = kit === "dual";
      if (bare) { free("R", 1 - ready); free("L", 1 - ready); }
      const carried: Joints = bare ? {} : { armR: [0.35, 0, 0], foreR: [-0.35, 0, 0], weapon: [0.75, 0, 0], ...(style.oneHand && !two ? {} : { armL: [0.35, 0, 0], foreL: [-0.35, 0, 0] }), ...(two ? { weaponL: [0.75, 0, 0] } : {}) };
      let joints = blendJ(carried, guard, ready);
      const oneHand = !!style.oneHand;
      const seed = Math.floor(persona.phase * 3);
      // (a figure told which move to play, and when it began (`play`: the gallery's duels), plays that; one meeting a blow (`parryAt`) plays the next of its
      // guard moves, begun so that its own blow (the meeting of the blades) falls as the other lands, unless it has swung since; else the move of its combo
      // it is on)
      const guards = guardMoves(style);
      let parried: Motion["play"] | undefined;
      if (!m.play && m.parryAt !== undefined && guards.length) {
        const g = guards[((m.parries ?? 1) - 1 + guards.length) % guards.length];
        const at = m.parryAt - g.keys[g.hit][0] * moveSeconds(style, g);
        if (at >= m.swingAt) parried = { move: g, at };
      }
      const play = m.play ?? parried;
      const began = play ? play.at : m.swingAt;
      const since = now - began;
      const move = play ? play.move : moveOf(style, m, 0, seed);
      const chained = play ? !!play.prev && play.at - play.prev.at < COMBO_GAP : (m.chain ?? 0) > 0 && m.prevAt !== undefined && m.swingAt - m.prevAt < COMBO_GAP;
      const dur = moveSeconds(style, move);
      let impactAt = -1;
      let loose = 0;
      if (since >= 0 && since < dur) {
        const sample = sampleMove(move, since / dur, guard, oneHand);
        joints = sample.joints;
        loose = sample.free;
        lift = sample.lift;
        spin = sample.spin;
        step = sample.step;
        twirl = sample.twirl;
        // (a move that follows one begins from where the last was, not from the guard: they run into each other)
        const LEAD = 0.16;
        if (since < LEAD && chained) {
          const before = play ? play.prev!.move : moveOf(style, m, 1, seed);
          const u = (began - (play ? play.prev!.at : m.prevAt!)) / moveSeconds(style, before);
          if (u < 1) {
            const from = sampleMove(before, u, guard, oneHand);
            const k = smoothK(since / LEAD);
            joints = blendJ(from.joints, joints, k);
            loose = from.free + (loose - from.free) * k;
            twirl = from.twirl + wrapTurn(twirl - from.twirl) * k;
            lift = from.lift + (lift - from.lift) * k;
            spin = from.spin + (spin - from.spin) * k;
            step = from.step + (step - from.step) * k;
          }
        }
        impactAt = move.keys[move.hit][0] * dur;
        kicking = !!bare;
      }
      // (a weapon with no guard moves of its own is raised to the block as the blow comes and let fall after it)
      const raise = !guards.length && m.parryAt !== undefined ? Math.max(0, 1 - Math.abs(now - m.parryAt + 0.05) / 0.4) : 0;
      const blockK = Math.max(e.block, smoothK(raise * 1.6));
      if (since >= 0 && since < dur) { /* in a move */ } else if (blockK > 0.001) {
        const b = style.block ?? BLOCK;
        const held = { ...guard, ...guardJoints({ ...style, guard: b }) };
        // (a double blade is spun before the body, a wheel of blades, the left hand let go: `whirl`, kept going by easeMotion; any other blade shifts to
        // meet what comes)
        if (kit === "staff") { twirl = e.whirl ?? 0; loose = Math.max(loose, e.block); }
        else held.weapon = add3(held.weapon, [Math.sin(t * 7) * 0.12, 0, Math.sin(t * 4.3) * 0.15]);
        joints = blendJ(joints, held, blockK);
      } else if (kit === "staff" && (e.whirl ?? 0) % (Math.PI * 2) > 1e-3) twirl = e.whirl ?? 0;
      // A guard is alive between blows: the blade wavers and circles a little, the weight shifts from foot to foot and the knees give, the trunk
      // turns a touch, each figure in its own time (2026-12-05: a fighter in its guard stood as still as a statue); it comes back over half a second
      // after a move, and is gone while blocking
      {
        const after = since < 0 ? 1 : since < dur ? 0 : smoothK((since - dur) / 0.5);
        const live = ready * after * (1 - blockK) * (1 - a) * upright * persona.fidget;
        if (live > 0.001) {
          const w = t * 1.35 + persona.phase;
          const shiftL = Math.sin(t * 0.9 + persona.phase * 1.3);
          joints = {
            ...joints,
            weapon: add3(joints.weapon, [Math.sin(w) * 0.07 * live, Math.sin(w * 0.73 + 1.1) * 0.06 * live, Math.sin(w * 0.91 + 2.3) * 0.08 * live]),
            armR: add3(joints.armR, [Math.sin(w * 0.8 + 0.4) * 0.05 * live, 0, 0]),
            ...(joints.armL ? { armL: add3(joints.armL, [Math.sin(w * 0.8 + (oneHand && kit !== "dual" ? 1.9 : 0.4)) * 0.05 * live, 0, 0]) } : {}),
            chest: add3(joints.chest, [Math.sin(t * 1.7 + persona.phase) * 0.015 * live, Math.sin(t * 0.55 + persona.phase * 2) * 0.07 * live, 0]),
            shinL: add3(joints.shinL, [(0.06 + 0.06 * shiftL) * live, 0, 0]),
            shinR: add3(joints.shinR, [(0.06 - 0.06 * shiftL) * live, 0, 0]),
          };
        }
      }
      // (a double blade's, before the left hand is put back on it: it follows the staff)
      if (kit === "staff") joints = clearFace(joints, false, false, STAFF_HELD, twirl);
      // A double blade is held in both hands, the second reached to the hilt wherever the staff is turned (unless the move lets that hand go)
      if (kit === "staff" && !oneHand) {
        const hold = ready * (1 - loose) * (1 - e.block * 0.5);
        if (hold > 0.001) {
          const g = gripStaff(joints, twirl);
          joints = blendJ(joints, { ...joints, armL: g.armL, foreL: g.foreL }, hold);
        }
      }
      // (a saber held in the hand is kept out of the face)
      if (kit === "single" || kit === "broad" || kit === "crossguard") joints = clearFace(joints, kit === "crossguard", !oneHand);
      // (two blades: each hand's, the left as the right's mirror)
      if (kit === "dual") {
        joints = clearFace(joints, false, false);
        const flip = (v: J3 | undefined): J3 => [v?.[0] ?? 0, -(v?.[1] ?? 0), -(v?.[2] ?? 0)];
        const left = clearFace({ armR: flip(joints.armL), foreR: flip(joints.foreL), weapon: flip(joints.weaponL) }, false, false);
        joints = { ...joints, armL: flip(left.armR) };
      }
      if (kit === "whip") joints = clearFace(joints, false, false, WHIP_HELD);
      // A lash trails its hand: each bend is where the hand was a moment ago against where it is (and the whip hangs when it is not used, and
      // cracks at the end of a blow)
      if (kit === "whip") joints = { ...joints, ...lashBend(style, move, since, dur, guard, oneHand, joints, impactAt, t + persona.phase, chained) };
      // (the legs of a stance or a strike are laid over the stride, less the further it walks)
      for (const j of JOINTS) {
        const v = joints[j];
        if (!v) continue;
        const legsOf = j.startsWith("leg") || j.startsWith("shin");
        put(j, v, legsOf ? ready * (1 - amp * 0.7) * (1 - a) : 1);
      }
      // (a free left hand hangs as it would; one with a blade of its own (two blades) is where its moves put it)
      if (style.oneHand && !two) free("L", (1 - ready) * 0.6);
      break;
    }
  }
  // The kick of a shot: the gun and the arms jump up, the shoulders back, more for a heavier gun; then they settle
  const sinceShot = now - m.firedAt;
  if (sinceShot >= 0 && sinceShot < 0.45 && (hold === "pistol" || hold === "rifle")) {
    const r = m.kick * Math.exp(-sinceShot * 11) * Math.min(1, sinceShot / 0.025);
    if (hold === "pistol") {
      put("armR", [-0.3 * r, 0, 0]);
      put("foreR", [-0.3 * r, 0, 0]);
      put("weapon", [-0.45 * r, 0, 0]);
      put("armL", [-0.3 * r, 0, 0]);
    } else {
      put("armR", [-0.2 * r, 0, 0]);
      put("armL", [-0.2 * r, 0, 0]);
      put("weapon", [-0.08 * r, 0, 0]);
    }
    put("chest", [-0.16 * r, 0.06 * r, 0]);
    put("head", [-0.08 * r, 0, 0]);
  }
  // A throw (the arm drawn back over the shoulder, the body turned away, then whipped through), a spray (both hands out level, swept across),
  // a call (the comlink at the mouth, the head bent to it), a medpac (both hands at the wound, the head down): laid over the rest, eased in
  // and out (ACT_OUT the follow-through)
  const sinceAct = now - (m.actAt ?? -99);
  const len = m.actFor ?? 0.5;
  // (how far the arms are posed as hanging ones, for those built bent round what they hold: straightenArms below; a power's gestures are written for hanging
  // arms, 2026-12-13: a caster with a rifle kept its arms round it)
  let straighten = 0;
  let plainCast: { frame: number; k: number } | null = null;
  if (m.act && sinceAct >= 0 && sinceAct < len + ACT_OUT) {
    const fade = sinceAct > len ? 1 - (sinceAct - len) / ACT_OUT : Math.min(1, sinceAct / 0.12);
    const after = sinceAct > len;
    if (m.act === "cast") straighten = fade;
    const over = (j: Joint, v: J3) => { const a = J[j] ?? [0, 0, 0]; J[j] = [a[0] * (1 - fade) + v[0] * fade, a[1] * (1 - fade) + v[1] * fade, a[2] * (1 - fade) + v[2] * fade]; };
    if (m.act === "throw") {
      // (each thrown thing its own way: Motion.throwing; the wind-up, then the follow-through from the moment it leaves the hand)
      const style = m.throwing ?? "overhand";
      if (style === "twirl") {
        if (!after) {
          // (whirled round over the head, the arm up and the wrist turning it, the other hand pointing the way)
          over("armR", [-2.9, 0, 0.15]);
          over("foreR", [-0.35, 0, 0]);
          over("weapon", [0, sinceAct * 17, 0]);
          over("armL", [-1.4, 0, -0.1]);
          over("chest", [0, 0.25, 0]);
          over("head", [0, -0.2, 0]);
        } else {
          over("armR", [-1.2, 0, -0.1]);
          over("foreR", [-0.1, 0, 0]);
          over("chest", [0.25, -0.35, 0]);
          over("legL", [-0.45, 0, 0]);
          over("shinL", [0.45, 0, 0]);
        }
      } else if (style === "disc") {
        if (!after) {
          // (drawn back across the chest to the other shoulder, the trunk coiled, the eyes on the mark, the knees a little bent)
          over("armR", [-1.3, 0, 0.85]);
          over("foreR", [-1.5, 0, 0]);
          over("armL", [-0.4, 0, -0.3]);
          over("chest", [0.05, 0.55, 0]);
          over("head", [0, -0.5, 0]);
          over("legR", [-0.25, 0, 0]);
          over("shinR", [0.4, 0, 0]);
        } else {
          over("armR", [-1.45, 0, -0.7]);
          over("foreR", [-0.05, 0, 0]);
          over("chest", [0.1, -0.5, 0]);
          over("head", [0, 0.3, 0]);
          over("legL", [-0.4, 0, 0]);
          over("shinL", [0.4, 0, 0]);
        }
      } else if (style === "flick") {
        if (!after) {
          // (up by the ear, the elbow high, the other hand pointing)
          over("armR", [-2.5, 0, -0.2]);
          over("foreR", [-2.0, 0, 0]);
          // (the wrist cocked back, so that the dart's point stays toward the target as the forearm folds behind the head)
          over("weapon", [2.0, 0, 0]);
          over("armL", [-1.1, 0, 0.15]);
          over("chest", [0, 0.3, 0]);
          over("head", [0, -0.2, 0]);
        } else {
          over("armR", [-1.45, 0, 0]);
          over("foreR", [-0.1, 0, 0]);
          over("chest", [0.12, -0.2, 0]);
        }
      } else if (style === "cast") {
        if (!after) {
          // (both hands low at the right hip, the trunk turned and bent, the knees bent)
          over("armR", [0.35, 0, -0.25]);
          over("foreR", [-0.6, 0, 0]);
          over("armL", [-0.5, 0, 0.9]);
          over("foreL", [-0.7, 0, 0]);
          over("chest", [0.25, -0.55, 0]);
          over("legR", [-0.45, 0, 0]);
          over("shinR", [0.75, 0, 0]);
          over("legL", [-0.35, 0, 0]);
          over("shinL", [0.6, 0, 0]);
        } else {
          // (swung up and out, the arms opening)
          over("armR", [-2.1, 0, -0.35]);
          over("armL", [-2.1, 0, 0.35]);
          over("foreR", [-0.1, 0, 0]);
          over("foreL", [-0.1, 0, 0]);
          over("chest", [-0.12, 0.2, 0]);
        }
      } else if (!after) {
        over("armR", [-2.75, 0, 0.25]);
        over("foreR", [-1.5, 0, 0]);
        over("armL", [-1.2, 0, -0.2]);
        over("chest", [-0.15, 0.55, 0]);
        over("head", [0, -0.45, 0]);
      } else {
        over("armR", [-1.05, 0, 0]);
        over("foreR", [-0.1, 0, 0]);
        over("chest", [0.3, -0.45, 0]);
        over("legL", [-0.5, 0, 0]);
        over("shinL", [0.5, 0, 0]);
      }
    } else if (m.act === "spray") {
      const sweep = Math.sin(sinceAct * 9) * 0.25;
      over("armR", [-1.5 - m.pitch, 0.1, 0]);
      over("foreR", [-0.15, 0, 0]);
      over("armL", [-1.35 - m.pitch, -0.45, 0]);
      over("foreL", [-0.5, 0, 0]);
      over("chest", [after ? 0.1 : -0.12, sweep, 0]);
      over("weapon", [1.45, 0, 0]);
    } else if (m.act === "call") {
      over("armL", [-1.25, 0, 0.35]);
      over("foreL", [-2.1, 0, 0]);
      over("head", [0.15, 0.2, 0.22]);
      over("chest", [0.05, 0.15, 0]);
    } else if (m.act === "cast" && m.cast === "push") {
      // (both hands drawn back to the hips, then driven out palm first, the body going with them and the back leg braced)
      over("armR", after ? [-1.5 - m.pitch, 0, 0.15] : [-0.5, 0, 0.35]);
      over("foreR", after ? [-0.05, 0, 0] : [-1.7, 0, 0]);
      over("armL", after ? [-1.5 - m.pitch, 0, -0.15] : [-0.5, 0, -0.35]);
      over("foreL", after ? [-0.05, 0, 0] : [-1.7, 0, 0]);
      over("chest", [after ? 0.24 : -0.12, 0, 0]);
      if (after) { over("legL", [-0.35, 0, 0]); over("shinL", [0.3, 0, 0]); }
    } else if (m.act === "cast" && m.cast === "pull") {
      // (both hands thrust out open, then closed and drawn back to the chest as on a rope, the body leaning away)
      over("armR", after ? [-0.6, 0, 0.3] : [-1.5 - m.pitch, 0, 0.12]);
      over("foreR", after ? [-1.9, 0, 0] : [-0.05, 0, 0]);
      over("armL", after ? [-0.6, 0, -0.3] : [-1.5 - m.pitch, 0, -0.12]);
      over("foreL", after ? [-1.9, 0, 0] : [-0.05, 0, 0]);
      over("chest", [after ? -0.22 : 0.12, 0, 0]);
    } else if (m.act === "cast" && m.cast === "lightning") {
      // (both arms thrown wide and up, the hands shaking as it pours out, the head back)
      const shake = Math.sin(sinceAct * 55) * 0.09;
      over("armR", [-1.7 - m.pitch + shake, 0, 0.55]);
      over("armL", [-1.7 - m.pitch - shake, 0, -0.55]);
      over("foreR", [-0.15 + shake, 0, 0]);
      over("foreL", [-0.15 - shake, 0, 0]);
      over("chest", [-0.2, 0, 0]);
      over("head", [-0.3 + shake, 0, 0]);
    } else if (m.act === "cast" && m.cast === "choke") {
      // (one arm out and the hand closing on the air, the wrist bent, the other arm held back, the head down to it)
      const squeeze = after ? 0 : Math.sin(sinceAct * 8) * 0.04;
      over("armR", [-1.55 - m.pitch, 0, 0.1]);
      over("foreR", [-0.3 + squeeze, 0, 0]);
      over("armL", [-0.3, 0, -0.2]);
      over("foreL", [-1.0, 0, 0]);
      over("chest", [0.1, -0.2, 0]);
      over("head", [0.1, -0.15, 0]);
    } else if (m.act === "cast" && m.cast === "heal") {
      // (both hands cupped before the chest, palms up, the head bowed over them)
      over("armR", [-0.9, 0, 0.45]);
      over("foreR", [-1.25, 0, 0]);
      over("armL", [-0.9, 0, -0.45]);
      over("foreL", [-1.25, 0, 0]);
      over("head", [0.35, 0, 0]);
      over("chest", [0.12, 0, 0]);
    } else if (m.act === "cast" && m.cast === "shield") {
      // (one arm raised across the front, the forearm up and the palm out, the body turned half away behind it)
      over("armL", [-1.9, 0, -0.6]);
      over("foreL", [-0.9, 0, 0]);
      over("armR", [-0.4, 0, 0.15]);
      over("chest", [-0.05, 0.4, 0]);
      over("head", [0, -0.3, 0]);
    } else if (m.act === "cast" && m.cast === "tech") {
      // (a forearm raised and the other hand working the pad on its wrist, the head down to it)
      over("armL", [-0.5, 0, -0.2]);
      over("foreL", [-1.7, 0, 0]);
      over("armR", [-0.9, 0, 0.1]);
      over("foreR", [-1.25 + Math.sin(sinceAct * 14) * 0.12, 0, 0]);
      over("head", [0.45, 0.2, 0]);
      over("chest", [0.18, 0, 0]);
    } else if (m.act === "cast" && hold === "none" && CLIPS[PLAIN_CAST_CLIP]) {
      // (empty-handed, the motion-captured cast: the hand thrust out as the power goes, PLAIN_CAST_AT into the clip; laid below, once clips can be)
      plainCast = { frame: Math.max(0, (PLAIN_CAST_AT + sinceAct - len) * CLIP_FPS), k: fade };
    } else if (m.act === "cast") {
      // (a power: the off hand drawn in to the chest, then thrown out flat at the target, the body behind it)
      over("armL", after ? [-1.55 - m.pitch, -0.1, -0.1] : [-0.9, 0, 0.5]);
      over("foreL", after ? [-0.05, 0, 0] : [-1.6, 0, 0]);
      over("chest", [after ? 0.12 : -0.1, after ? -0.3 : 0.25, 0]);
      over("head", [0, after ? -0.15 : 0.1, 0]);
    } else {
      over("armR", [-0.75, 0, 0.1]);
      over("foreR", [-1.05, 0, 0]);
      over("armL", [-0.6, 0, -0.1]);
      over("foreL", [-1.25, 0, 0]);
      over("head", [0.5, 0, 0]);
      over("chest", [0.35, 0, 0]);
    }
  }
  // A clip laid over all the joints with weight k (a hit, a death, what a scene asks for), its body's turn kept for the whole (`clipBody` below)
  let clipBody: [number, number, number, number] | null = null;
  let clipK = 0;
  const layClip = (name: string, frame: number, k: number, keyed = clipPose(name, frame)) => {
    for (const j of JOINTS) if (J[j]) J[j] = [J[j]![0] * (1 - k), J[j]![1] * (1 - k), J[j]![2] * (1 - k)];
    for (const j of Object.keys(keyed.keyed) as Joint[]) put(j, keyed.keyed[j]!, k);
    straighten += (1 - straighten) * k;
    clipBody = keyed.body;
    clipK = k;
  };
  // Hit (2026-12-12: a motion-captured blow to the chest or the head, HIT_WEIGHT of it over what the figure is doing, so one aiming keeps its aim; a flinch
  // where the clips are not baked)
  // An unarmed blow (2026-12-12: nothing in the hands had no strike at all): a motion-captured jab, then a cross, by turns (Motion.swing counts them)
  if (hold === "none" && (!bare || bare === "brawl")) {
    const name = m.swing % 2 ? "Punch_Cross" : "Punch_Jab";
    const blow = clipState({ name, at: m.swingAt }, now);
    if (blow) layClip(name, blow.frame, blow.k);
  }
  // A heavy blow with a blade that is not a saber (2026-12-13): every third swing the motion-captured sword attack, over the style's own strike
  if (hold === "melee" && !m.play && m.swing % 3 === 2) {
    const heavy = clipState({ name: HEAVY_CLIP, at: m.swingAt }, now);
    if (heavy) layClip(HEAVY_CLIP, heavy.frame, heavy.k);
  }
  // The empty-handed cast (above)
  if (plainCast) layClip(PLAIN_CAST_CLIP, Math.min(CLIPS[PLAIN_CAST_CLIP].body.length - 1, (plainCast as { frame: number; k: number }).frame), (plainCast as { frame: number; k: number }).k);
  const sinceHit = now - m.hitAt;
  const hit = clipState({ name: hitClipOf(m.hitAt), at: m.hitAt }, now);
  if (hit) layClip(hitClipOf(m.hitAt), hit.frame, hit.k * HIT_WEIGHT);
  else if (sinceHit >= 0 && sinceHit < 0.4 && !CLIPS[hitClipOf(m.hitAt)]) {
    const f = Math.sin((sinceHit / 0.4) * Math.PI);
    put("chest", [-0.28 * f, 0.15 * f, 0.08 * f]);
    put("head", [-0.25 * f, 0, 0]);
  }
  // Caught in a blast (Motion.blastAt): thrown back a step and crouched, the arms up before the face, the head turned away; then it recovers
  const sinceBlast = now - (m.blastAt ?? -99);
  let blast = 0;
  if (sinceBlast >= 0 && sinceBlast < BLAST_FOR) {
    const f = sinceBlast < 0.1 ? sinceBlast / 0.1 : 1 - smoothK((sinceBlast - 0.1) / (BLAST_FOR - 0.1));
    blast = f;
    put("chest", [-0.3 * f, 0.4 * f, 0]);
    put("head", [-0.15 * f, 0.55 * f, 0]);
    put("armR", [-1.6 * f, 0, 0.35 * f]);
    put("foreR", [-1.6 * f, 0, 0]);
    put("armL", [-1.6 * f, 0, -0.35 * f]);
    put("foreL", [-1.6 * f, 0, 0]);
    put("legR", [-0.45 * f, 0, 0]);
    put("shinR", [0.75 * f, 0, 0]);
    put("legL", [-0.3 * f, 0, 0]);
    put("shinL", [0.55 * f, 0, 0]);
  }
  // Flung by a power (Motion.flung): off its feet, the body thrown the way it goes, then landing on bent knees; held by one (Motion.pinned): drawn up, rigid,
  // straining (each laid over all before it as it takes hold, the hold eased in and out)
  const flung = flungState(m.flung, now);
  const pin = e.pin ?? 0;
  for (const [keyed, k] of [[flung && m.flung!.back ? FLUNG_BACK : FLUNG_ON, flung?.k ?? 0], [LANDING, flung?.landing ?? 0], [pin > 0.001 ? pinnedPose(t) : {}, pin]] as const) {
    if (k <= 0.001) continue;
    for (const j of JOINTS) if (J[j]) J[j] = [J[j]![0] * (1 - k), J[j]![1] * (1 - k), J[j]![2] * (1 - k)];
    for (const j of Object.keys(keyed) as Joint[]) put(j, keyed[j]!, k);
    straighten += (1 - straighten) * k;
    clipK *= 1 - k;
  }
  const off = m.tipped ? Math.min(1, Math.hypot(m.tipped.f, m.tipped.s) / 0.5) * (m.down ? 0 : 1) * (1 - (flung?.k ?? 0)) : 0;
  if (off > 0.01) {
    const { f, s: side } = m.tipped!;
    put("chest", [-0.45 * f, 0, 0.35 * side]);
    put("head", [-0.2 * f, 0, 0.15 * side]);
    // (the arms swing out and up; both hands on a long gun or a blade keep to it, and only lift)
    const free = hold === "none" || hold === "pistol" || hold === "throw" ? 1 : 0.25;
    const wheel = Math.sin(t * 11) * 0.35;
    put("armL", [-0.3 + wheel, 0, 1.05], off * free);
    if (hold === "none") put("armR", [-0.3 - wheel, 0, -1.05], off);
    put("foreL", [-0.35, 0, 0], off * free);
  }
  // Prone: the legs straight out behind, the chest raised on the elbows, the head up to see, the arms forward (a gun held out before the face)
  if (p > 0.001) {
    for (const j of ["legR", "legL", "shinR", "shinL"] as const) if (J[j]) J[j] = [J[j]![0] * upright, J[j]![1] * upright, J[j]![2] * upright];
    put("legR", [0, 0, -0.12 * p]);
    put("legL", [0, 0, 0.12 * p]);
    put("chest", [-0.75 * p, 0, 0]);
    put("head", [-0.55 * p, 0, 0]);
    const armsForward = hold === "rifle" ? -0.55 - (J.armR?.[0] ?? 0) : hold === "pistol" ? -0.15 : -1.6;
    put("armR", [armsForward * p, 0, 0]);
    put("armL", [(hold === "pistol" ? -0.2 : armsForward) * p, 0, 0]);
    put("foreR", [-0.9 * p * (hold === "none" ? 1 : 0), 0, 0]);
    put("foreL", [-0.9 * p * (hold === "none" || hold === "pistol" ? 1 : 0), 0, 0]);
  }
  // Swimming (2026-10-30): moving, a front crawl, the body flat in the water, the arms reaching over in turn and pulling through under it, the
  // legs kicking; still, treading water, upright, the arms sculling and the legs cycling. What the hands hold is held as it can be.
  let flat = 0;
  if (e.swim > 0.001) {
    const k = e.swim;
    const moving = Math.min(1, Math.max(amp * 2.5, s.speed / 0.6));
    flat = k * moving;
    for (const j of JOINTS) if (J[j]) J[j] = [J[j]![0] * (1 - k), J[j]![1] * (1 - k), J[j]![2] * (1 - k)];
    const stroke = t * 3.4;
    // (the crawl: each arm goes round, a half turn apart, the elbow bending as it pulls; the head turns to breathe every other stroke)
    put("armR", [(-1.55 + 1.5 * Math.sin(stroke)) * flat, 0, 0.12 * flat]);
    put("armL", [(-1.55 + 1.5 * Math.sin(stroke + Math.PI)) * flat, 0, -0.12 * flat]);
    put("foreR", [-0.55 * Math.max(0, Math.cos(stroke)) * flat, 0, 0]);
    put("foreL", [-0.55 * Math.max(0, Math.cos(stroke + Math.PI)) * flat, 0, 0]);
    put("legR", [0.28 * Math.sin(stroke * 2) * flat, 0, 0]);
    put("legL", [-0.28 * Math.sin(stroke * 2) * flat, 0, 0]);
    put("shinR", [0.2 * Math.max(0, Math.sin(stroke * 2)) * flat, 0, 0]);
    put("shinL", [0.2 * Math.max(0, -Math.sin(stroke * 2)) * flat, 0, 0]);
    put("chest", [-0.15 * flat, Math.sin(stroke) * 0.18 * flat, 0]);
    put("head", [-0.75 * flat, Math.max(0, Math.sin(stroke / 2)) ** 4 * 0.9 * flat, 0]);
    // (treading water: the arms out, sculling to and fro, the legs pedalling)
    const tread = k * (1 - moving);
    put("armR", [-0.25 * tread, Math.sin(t * 3) * 0.35 * tread, 1.0 * tread]);
    put("armL", [-0.25 * tread, -Math.sin(t * 3) * 0.35 * tread, -1.0 * tread]);
    put("foreR", [-0.5 * tread, 0, 0]);
    put("foreL", [-0.5 * tread, 0, 0]);
    put("legR", [(-0.45 + 0.35 * Math.sin(t * 2.6)) * tread, 0, -0.1 * tread]);
    put("legL", [(-0.45 - 0.35 * Math.sin(t * 2.6)) * tread, 0, 0.1 * tread]);
    put("shinR", [(0.7 + 0.4 * Math.cos(t * 2.6)) * tread, 0, 0]);
    put("shinL", [(0.7 - 0.4 * Math.cos(t * 2.6)) * tread, 0, 0]);
  }
  // Climbing a ladder: facing the rungs, hand over hand and foot over foot, each hand reaching up with the other side's foot (the cycle, Motion.climb,
  // goes round once every two rungs); the elbow bends as its hand comes down to the shoulder, the knee as its foot comes up; the head tipped back to
  // the next rung. Laid over whatever else the figure was doing, eased in as it takes hold
  if (e.climb > 0.001) {
    const k = e.climb;
    for (const j of JOINTS) if (J[j]) J[j] = [J[j]![0] * (1 - k), J[j]![1] * (1 - k), J[j]![2] * (1 - k)];
    const [r, l] = climbCycle(m.climb ?? 0);
    put("armR", [(-2.5 - 0.45 * r) * k, 0, 0.12 * k]);
    put("armL", [(-2.5 - 0.45 * l) * k, 0, -0.12 * k]);
    put("foreR", [(-0.3 - 0.75 * (1 - r) / 2) * k, 0, 0]);
    put("foreL", [(-0.3 - 0.75 * (1 - l) / 2) * k, 0, 0]);
    put("legR", [(-0.55 - 0.55 * l) * k, 0, -0.05 * k]);
    put("legL", [(-0.55 - 0.55 * r) * k, 0, 0.05 * k]);
    put("shinR", [(0.75 + 0.6 * (1 + l) / 2) * k, 0, 0]);
    put("shinL", [(0.75 + 0.6 * (1 + r) / 2) * k, 0, 0]);
    put("chest", [0.06 * k, 0, 0]);
    put("head", [-0.32 * k, 0, 0]);
  }
  // Getting on or off a mount (mountPose): the stages laid over all else as it begins
  if (e.mount > 0.001) {
    const k = e.mount;
    for (const j of JOINTS) if (J[j]) J[j] = [J[j]![0] * (1 - k), J[j]![1] * (1 - k), J[j]![2] * (1 - k)];
    const keyed = mountPose(m.mount ?? 1);
    for (const j of Object.keys(keyed) as Joint[]) put(j, keyed[j]!, k);
  }
  // Over a thing in the way, or up over an edge (overPose), let go of as it ends
  const over = e.over ?? 0;
  if (over > 0.001 && e.overHow) {
    for (const j of JOINTS) if (J[j]) J[j] = [J[j]![0] * (1 - over), J[j]![1] * (1 - over), J[j]![2] * (1 - over)];
    const keyed = overPose(e.overHow.how, e.overHow.u);
    for (const j of Object.keys(keyed) as Joint[]) put(j, keyed[j]!, over);
    straighten += (1 - straighten) * over;
  }
  // Rolled out of a long drop
  const tumble = clipState({ name: ROLL_CLIP, at: m.rolledAt ?? -99 }, now);
  if (tumble) layClip(ROLL_CLIP, tumble.frame, tumble.k);
  // Caught by a net or a bolas (Motion.bound): going down, struggling on the ground, getting up, laid over all else; the body as a whole goes over (`tip` below)
  const fell = boundFall(m.bound, now);
  if (fell.k > 0.001) {
    const k = fell.k;
    for (const j of JOINTS) if (J[j]) J[j] = [J[j]![0] * (1 - k), J[j]![1] * (1 - k), J[j]![2] * (1 - k)];
    const keyed = boundPose(m.bound!.how, fell.phase, t);
    for (const j of Object.keys(keyed) as Joint[]) put(j, keyed[j]!, k);
    clipK *= 1 - k;
  }
  // Down (Motion.down): going down, lying limp, getting up, laid over all else; the body as a whole goes over (`tip` below)
  // (going over backwards, the motion-captured death: dying, it plays through and lies as it ends; getting up, the code's own, from how it lies)
  const dn = downState(m.down, now);
  const deathClip = !!dn && m.down!.how === "back" && !!CLIPS[DEATH_CLIP] && dn.phase !== "rising";
  if (deathClip) {
    const since = now - m.down!.at;
    layClip(DEATH_CLIP, Math.min(CLIPS[DEATH_CLIP].body.length - 1, since * CLIP_FPS), smoothK(since / CLIP_BLEND));
  } else if (dn && dn.k > 0.001) {
    const k = dn.k;
    for (const j of JOINTS) if (J[j]) J[j] = [J[j]![0] * (1 - k), J[j]![1] * (1 - k), J[j]![2] * (1 - k)];
    const keyed = downPose(m.down!.how, dn);
    for (const j of Object.keys(keyed) as Joint[]) put(j, keyed[j]!, k);
    straighten += (1 - straighten) * k;
    clipK *= 1 - k;
  }
  // A clip a scene asked for (Motion.clip), over all else
  const asked = clipState(m.clip, now);
  if (asked && asked.k > 0.001) layClip(m.clip!.name, asked.frame, asked.k);
  // (lying still: the eyes shut and fixed)
  const still = deathClip ? now - m.down!.at > CLIPS[DEATH_CLIP].seconds * 0.8 : !!dn && dn.phase !== "rising" && dn.tip > 0.5;
  // The feet: flat under whatever the legs are doing (a stance, a crouch, a kneel), as the gait has them in a stride, and hanging, the toes down, off the ground
  const treads = tread * upright * (1 - e.swim) * (1 - e.climb) * (1 - e.mount) * (1 - over) * (1 - fell.k) * (1 - (dn?.k ?? 0)) * (1 - pin) * (1 - (flung?.k ?? 0)) * (1 - (flung?.landing ?? 0)) * (1 - clipK);
  if (gait) {
    const off = Math.max(p, a, e.swim, fell.k, dn?.tip ?? 0, pin, flung?.k ?? 0, clipBody ? Math.min(1, Math.abs((clipBody as number[])[1]) / 0.8) * clipK : 0);
    for (const [leg, shin, foot] of [["legR", "shinR", "footR"], ["legL", "shinL", "footL"]] as const) {
      const bent = (J[leg]?.[0] ?? 0) + (J[shin]?.[0] ?? 0) - (gait.keys[leg][0] * long + gait.keys[shin][0]) * treads;
      const flat = Math.max(-0.9, Math.min(0.8, -bent));
      put(foot, gait.keys[foot], treads);
      put(foot, [flat * (1 - off) + 0.45 * off, 0, -(J[leg]?.[2] ?? 0) * (1 - off) * (1 - treads)]);
    }
  }
  if (drawing > 0.001) {
    for (const j of ["armR", "foreR", "weapon"] as const) if (J[j]) J[j] = [J[j]![0] * (1 - drawing), J[j]![1] * (1 - drawing), J[j]![2] * (1 - drawing)];
    put("armR", [0.62, 0, -0.32], drawing);
    put("foreR", [-1.25, 0, 0], drawing);
  }
  for (const j of JOINTS) if (J[j]) setEuler(out, LIMB_OF[j], J[j]![0], J[j]![1], J[j]![2]);
  if (unbend && straighten > 0.001) straightenArms(out, unbend, straighten);
  if (twirl) {
    const q = Qt.set(out[LIMB.weapon * 4], out[LIMB.weapon * 4 + 1], out[LIMB.weapon * 4 + 2], out[LIMB.weapon * 4 + 3]).premultiply(Qg.setFromAxisAngle(STAFF_FOREARM, twirl));
    out.set([q.x, q.y, q.z, q.w], LIMB.weapon * 4);
  }
  if (m.empty || away) out.set(EMPTY_HAND, LIMB.weapon * 4);
  if (away) out.set(EMPTY_HAND, LIMB.weaponL * 4);
  if (e.lit !== undefined && e.lit < 1) for (const l of [LIMB.blade, LIMB.bladeL]) out.set(bladeOut(e.lit), l * 4);
  lowerArms(out, J, { t, amp, swing, run, calm, ready, hold, crouch: c, prone: p, swim: e.swim, air: a, persona });
  // Hair that hangs (models.tsx `head()`: long, wavy, bob, tail, braid): two limbs one under the other from the nape. They swing with the stride (a lift and
  // fall twice a step, more at a run), are flung back by a start and forward by a stop, swing out of a turn, lag a turn of the head, and drift a little at
  // rest; the lower one lags the upper one. And the lids blink every few seconds (a person's own times).
  {
    const drift = Math.sin(t * 0.8 + persona.phase) * 0.025 * (0.5 + calm);
    const headPitch = J.head?.[0] ?? 0;
    const headYaw = J.head?.[1] ?? 0;
    const ax = Math.max(-0.3, Math.min(0.3, (s.accel ?? 0) * 0.025)) * (0.4 + amp) + (0.08 + 0.15 * run) * amp + Math.sin(2 * s.phase + 0.7) * 0.1 * amp - headPitch * 0.35 + drift;
    const az = Math.max(-0.15, Math.min(0.15, (s.turn ?? 0) * 0.04)) + Math.sin(t * 0.6 + persona.phase * 2) * 0.02 * (0.5 + calm) + swing * 0.08;
    const ay = -headYaw * 0.5;
    setEuler(out, LIMB.hairA, ax, ay, az);
    setEuler(out, LIMB.hairB, ax * 0.6 + Math.sin(2 * s.phase - 0.4) * 0.12 * amp + Math.sin(t * 1.1 + persona.phase * 3) * 0.03 * (0.5 + calm), ay * 0.6, az * 0.8);
    clothSwing(out, ax, az, amp, run, s.phase, still);
    const u = (t * 0.23 + persona.phase / (Math.PI * 2)) % 1;
    setEuler(out, LIMB.lids, still ? 1.1 : u < 0.035 ? 1.1 * Math.sin((Math.PI * u) / 0.035) : 0, 0, 0);
    // The eyes look about (2026-11-05, "the eyes do not look about"): every second or two they flick to a new place (a tenth of a second), less when the person is on the move or
    // fighting, and they trail a turn of the head
    const phase = t * 0.55 + persona.phase;
    const flick = clamp01((phase % 1) * 9);
    const spot = (n: number) => [Math.sin(n * 12.9898 + persona.phase * 3.1) * 0.2, Math.sin(n * 78.233 + persona.phase) * 0.09];
    const [from, to] = [spot(Math.floor(phase) - 1), spot(Math.floor(phase))];
    const ease = flick * flick * (3 - 2 * flick);
    const looking = still ? 0 : 0.35 + 0.65 * calm;
    const gy = (from[0] + (to[0] - from[0]) * ease) * looking - headYaw * 0.4;
    const gp = (from[1] + (to[1] - from[1]) * ease) * looking - headPitch * 0.3;
    setEuler(out, LIMB.gazeR, still ? 0 : gp, still ? 0 : gy, 0);
    setEuler(out, LIMB.gazeL, still ? 0 : gp, still ? 0 : gy, 0);
  }
  // How far the bent knees lower the body: the standing leg (the longer of the two) holds it up
  const height = (thigh: number, shin: number) => (legs.hip - legs.knee) * Math.cos(thigh) + legs.knee * Math.cos(thigh + shin);
  const stand = Math.max(height(J.legR?.[0] ?? 0, J.shinR?.[0] ?? 0), height(J.legL?.[0] ?? 0, J.shinL?.[0] ?? 0));
  // (going down, the knees lower it until it goes over; flung or held, it is off the ground)
  const gone = deathClip ? 0 : dn?.tip ?? 0;
  // (one with feet: its lowest sole is on the ground, or as far off it as the gait's is in the air)
  let sole = 0;
  if (gait) {
    sole = lowestSole(out, legs.pivots!, SOLE_V) - gait.air * legs.hip * treads;
    if (treads > 0.001) sole += (meanSink(gaitShares(s.speed, c), legs.pivots!) * legs.hip - sole) * (1 - BOUNCE) * treads;
  }
  let drop = legs.hip > 0 ? (gait ? sole : Math.max(0, legs.hip - stand)) * upright * (1 - a) * (1 - e.swim) * (1 - e.climb) * (1 - e.mount) * (1 - over) * (1 - fell.k) * (1 - gone) * (1 - (flung?.k ?? 0)) * (1 - pin) : 0;
  // The body as a whole: it shifts over the foot it stands on (at rest, by the weight shift; walking, once a stride), the hips drop to the
  // unloaded side and twist against the shoulders, it banks into a turn and leans into a start and back at a stop
  const grounded = upright * (1 - a) * (1 - e.swim) * (1 - e.climb) * (1 - e.mount) * (1 - over) * (1 - 0.8 * c) * (1 - fell.k) * (1 - (dn?.k ?? 0)) * (1 - pin);
  const bank = Math.max(-0.12, Math.min(0.12, -(s.turn ?? 0) * 0.03)) * Math.min(1, s.speed / 2) * grounded;
  // (walking, the stance foot is the one swinging back: the right when sin > 0, the figure's right being -x)
  const sway = (shift * 0.012 * calm * persona.sway - Math.sin(s.phase) * 0.011 * amp * persona.sway) * grounded;
  const roll = hipRoll + Math.sin(s.phase) * 0.028 * amp * persona.sway * grounded + bank - (off > 0.01 ? Math.max(-0.35, Math.min(0.35, m.tipped!.s * 0.6)) : 0);
  const pitch = lean * 0.5 * grounded + (off > 0.01 ? Math.max(-0.4, Math.min(0.4, m.tipped!.f * 0.6)) : 0);
  spin += swing * 0.07 * persona.sway * grounded;
  // (bound: over onto its front (a bolas) or its back (a net: a tip below nothing, which models.tsx Mover lays the other way))
  // (down: over onto its front or its back the same way; flung: tipped the way it flies and lifted in an arc; held: drawn up off the ground)
  let tip = gone > 0.001 ? gone * (m.down!.how === "front" ? 1 : -1) : fell.k > 0.001 ? fell.k * (m.bound!.how === "legs" ? 1 : -1) : Math.max(p, flat) + (flung?.tip ?? 0);
  lift += (flung?.lift ?? 0) + 0.22 * pin * (legs.hip / 0.56 || 1);
  let turned = spin;
  let rolled = roll;
  // (a clip's body: lowered as its hips are, tipped as far as its pelvis is (onto the back or front at a quarter turn), turned and rolled with it)
  const cb = clipBody as [number, number, number, number] | null;
  if (cb && clipK > 0.001) {
    const ctip = Math.max(-1, Math.min(1, cb[1] / (Math.PI / 2)));
    drop = drop * (1 - clipK) + cb[0] * legs.hip * (1 - Math.abs(ctip)) * clipK;
    tip = tip * (1 - clipK) + ctip * clipK;
    turned += cb[2] * clipK;
    rolled = roll * (1 - clipK) + cb[3] * clipK;
  }
  // (over a thing in the way the whole body leans onto the hand put down on it, the legs swung out past the other side)
  if (over > 0.001 && e.overHow?.how === "vault") rolled -= 0.6 * over * Math.sin(Math.PI * Math.min(1, e.overHow.u * 1.1));
  return { drop, lift, spin: turned, tip, sway, roll: rolled, pitch, step: Math.max(-0.4, Math.min(0.7, step - 0.3 * blast)), ...(kicking ? { loose: true } : {}), ...(gait ? { tread: treads, down: gait.down } : {}) };
}

// ---- A rider's errand ---------------------------------------------------------------------------------------------------------------
// Some of the people about a street come on a beast (2026-11-01, the user): they ride to a building, get down, walk in at its door, come out
// with their purchases, load them onto the beast, get up and ride on. One leg of it by the clock, from the moment the leg begins (the ride, then
// each step in seconds); a stroll is two legs, there and back, each ending at a door.
export const ERRAND = { pace: 2.6, down: 1.2, in: 1.6, shop: 7, out: 1.6, load: 1.8, up: 1.2 };
export type ErrandPhase = "ride" | "down" | "in" | "shop" | "out" | "load" | "up";
export const errandLength = (ride: number): number => ride / ERRAND.pace + ERRAND.down + ERRAND.in + ERRAND.shop + ERRAND.out + ERRAND.load + ERRAND.up;
// Where `t` seconds into a leg of `ride` squares it is: the phase, how far through it (0 to 1) and the squares ridden
export function errandAt(t: number, ride: number): { phase: ErrandPhase; k: number; along: number } {
  const riding = ride / ERRAND.pace;
  if (t < riding) return { phase: "ride", k: riding ? t / riding : 1, along: Math.min(ride, t * ERRAND.pace) };
  let rest = t - riding;
  for (const phase of ["down", "in", "shop", "out", "load", "up"] as const) {
    const span = ERRAND[phase];
    if (rest < span) return { phase, k: rest / span, along: ride };
    rest -= span;
  }
  return { phase: "up", k: 1, along: ride };
}
// What is loaded on the beast: the purchases go on in the loading and stay on through the mounting and the next ride until the next door
export const carrying = (phase: ErrandPhase, k: number): boolean => phase === "ride" || phase === "down" || phase === "up" || (phase === "load" && k > 0.5);
