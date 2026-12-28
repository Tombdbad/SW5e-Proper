// The body as the figures of the 3D map are posed on it: its limbs and their joints, the recorded clips, and the sums that place a limb. Moved out of limbs.ts on 2026-12-28.
import * as THREE from "three";
import clipsJson from "@shared/art/clips.json";
import { type Move, type Joint, type J3, type SaberKit, wrapTurn, type Fists } from "./saberplay";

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
export const LEG = 0.62;
export const ARM = 0.5;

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

// ---- Gaits ------------------------------------------------------------------------------------------------------------------------

// How each kind of body moves. `walk`: two legs and two arms (people, battle and protocol droids, brutes, runners); `quad`: four legs in
// diagonal pairs, the tail swaying (beasts); `hexa`: six or eight legs in alternating threes (bugs, spider droids); `wings`: wings that
// beat, faster when it flies on (fliers); `roll`: a ball under a level head (BB units); `droideka`: three legs that step one after another and fold onto a wheel
// (a droideka, which is one model); `glide`: no bob, a lean into a turn (astromechs on their treads, mouse and service droids, slugs, serpents);
// `hover`: floating with a slow rise and fall, tilted into the way it goes (probe droids, spirits)
// `slither` (2026-11-04): a long body carried by a wave, with legs, if it has any, stepping in threes (serpents, a krayt dragon); `crawl`: four
// legs that lift and splay outward as they come forward, the spine and the tail waving (lizards)
export type Gait = "walk" | "birdwalk" | "walker" | "quad" | "hexa" | "wings" | "roll" | "glide" | "hover" | "ride" | "slither" | "crawl" | "droideka";
const RIDE_E = new THREE.Euler();

// A quaternion per limb, as four numbers each (x, y, z, w)
export type Pose = Float32Array;
export const restPose = (): Pose => {
  const p = new Float32Array(LIMBS * 4);
  for (let i = 0; i < LIMBS; i++) p[i * 4 + 3] = 1;
  return p;
};
export const Q = new THREE.Quaternion();
export const AXIS = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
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

// The legs of a walker such as an AT-AT (creatureModels.tsx buildConstruct draws them from these numbers): the hip, knee and foot heights, how far ahead of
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

// Writes a pose into the materials of a moving figure
export function applyPose(materials: Iterable<THREE.Material>, p: Pose) {
  for (const m of materials) (m.userData.pose as Float32Array | undefined)?.set(p);
}
// A walker's pose at a point of its stride, written into its materials
export function pose(materials: Iterable<THREE.Material>, s: Stride) {
  applyPose(materials, gaitPose("walk", s));
}

export const E = new THREE.Euler();
export function setEuler(p: Pose, limb: number, x: number, y: number, z: number) {
  Q.setFromEuler(E.set(x, y, z));
  p.set([Q.x, Q.y, Q.z, Q.w], limb * 4);
}

// How a lightsaber is fought with: one movement style for each family of the forms (shared/data/sw5e/lightsaberForms.json), each with its
// guard and its strikes. Shii-Cho sweeps wide; Makashi fences one-handed, side on, the other hand behind the back; Soresu keeps a tight
// guard and short cuts; Ataru leaps and spins; Shien holds the blade back over the shoulder and Djem So high, both striking hard; Niman is
// balanced; Juyo (and Vaapad) low and fast; Jar'Kai cuts crosswise; Trakata flicks and spins; Sokan lunges.
export type SaberStyle = "shiicho" | "makashi" | "soresu" | "ataru" | "shien" | "djemso" | "niman" | "juyo" | "jarkai" | "trakata" | "sokan";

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
// How each thrown weapon is thrown (Motion.throwing): "overhand", the arm drawn back over the shoulder and whipped through (a grenade, an atlatl's
// sling); "twirl", whirled round over the head and let go as the arm sweeps forward (a bolas); "disc", from across the chest, the arm whipped out flat
// (a chakram); "flick", a short snap from by the ear (a dart); "cast", swung up from the hip in both hands, the arms opening as it goes (a net)
export type ThrowStyle = "overhand" | "twirl" | "disc" | "flick" | "cast";

// How a power is cast (Motion.cast): "push", both hands driven out palms first; "pull", both hands out and then drawn back; "lightning", both arms thrown wide and shaking;
// "choke", one hand closing on the air; "heal", both hands cupped at the chest; "shield", one arm raised across the front; "tech", a wrist pad worked with the other hand
export type CastKind = "push" | "pull" | "lightning" | "choke" | "heal" | "shield" | "tech";
// (`muzzle`: where a held gun's shots leave, a bow's arrow; the hand where nothing is marked)
export interface Track { muzzle: THREE.Vector3; hand: THREE.Vector3; head: THREE.Vector3; neck: THREE.Vector3; chest: THREE.Vector3; hips: THREE.Vector3; knees: THREE.Vector3; feet: THREE.Vector3; size: number; at: number }

// ---- Motion-captured clips (2026-12-12) ----
// Quaternius' Universal Animation Library (CC0), baked by tools/bake-clips.mjs into shared/art/clips.json: for each clip, at `fps`, the turn of each joint
// (written for arms that hang, as the fallen's: straightenArms) and the body as a whole: [drop (a share of the hips' height), tip forward, turn, roll]
interface ClipData { seconds: number; loop: boolean; keys: Record<string, number[][]>; body: number[][] }
export const CLIP_DATA = clipsJson as unknown as { fps: number; joints: string[]; clips: Record<string, ClipData> };
export const CLIPS: Record<string, ClipData> = CLIP_DATA.clips;
const CLIP_JOINTS = CLIP_DATA.joints as Joint[];
// (`until`: told to stop, it fades out from then; setClip keeps a scene's)
export interface ClipPlay { name: string; at: number; speed?: number; loop?: boolean; hold?: boolean; until?: number }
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
export const DEATH_CLIP = "Death01";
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
// Getting on a mount (2026-11-06, the user: "animations for characters climbing on/off mounts"), from the left as riders do: standing at its side, the left
// foot up into the stirrup and the hands on the saddle; the right leg swung up and over its back; down into the seat, in the pose a rider keeps (gaitPose
// "ride"). Getting off is the same the other way. `u` is how far on (0 beside it, 1 in the seat); the joints at each stage, eased between.
export type Keyed = Partial<Record<Joint, J3>>;

export const smoothK = (v: number) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
export const add3 = (a: J3 | undefined, b: J3, k = 1): J3 => [(a?.[0] ?? 0) + b[0] * k, (a?.[1] ?? 0) + b[1] * k, (a?.[2] ?? 0) + b[2] * k];

// How one person carries themselves (2026-11-04; the user: "a more AAA ... feel to the NPCs/characters ... and their animations"): the same walk is
// not everyone's. A persona is worked out from who they are (a name's hash), so the same person always moves the same way, and a crowd does not
// move as one: how long the stride, how much the hips and shoulders sway, how much the body bobs, how far the shoulders slump forward and the
// head drops (a weary one, a proud one stands tall: negative), how far the arms swing, how much they fidget at rest, and where each is in its own
// slow cycles (so two people standing together do not shift their weight at the same moment)
export interface Persona { stride: number; sway: number; bounce: number; slump: number; swing: number; fidget: number; phase: number }
export const NEUTRAL: Persona = { stride: 1, sway: 1, bounce: 1, slump: 0, swing: 1, fidget: 1, phase: 0 };
