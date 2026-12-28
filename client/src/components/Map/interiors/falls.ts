// Going down, lying and getting up (moved out of limbs.ts, 2026-12-28, which re-exports it), and the limp body that falls the way it was pushed
import * as THREE from "three";
import { CLIPS, DEATH_CLIP, LIMB, add3, clipPose, posedPoint, restPose, smoothK, twoBone, type Keyed, type Motion, type Pose } from "./skeleton";
import type { Joint } from "./saberplay";

// ---- Going down, lying, getting up (Motion.down, 2026-12-12) ----
// How long a figure takes to go down (seconds): the knees go (`buckle`), then it falls, the fall gathering speed (`fall`); getting up (`rise`)
export const DOWN = { buckle: 0.3, fall: 0.55, rise: 1.1 };
// Where a figure is in going down or getting up: `k` how much of its body is the fallen one's (0 none, 1 all), `tip` how far over it has gone (0 upright,
// 1 on the ground) and `u` how far through its phase; null when it is not down at all
export interface DownState { k: number; tip: number; u: number; phase: "buckle" | "fall" | "down" | "rising" }
export function downState(d: Motion["down"], now: number): DownState | null {
  if (!d || now < d.at) return null;
  if (d.until !== undefined && now >= d.until) {
    const r = (now - d.until) / DOWN.rise;
    if (r >= 1) return null;
    // (up onto the knees and the hands first, then the body comes upright by two thirds of the way, and the rest is the legs and arms coming back)
    return { k: 1 - smoothK((r - 0.35) / 0.65), tip: 1 - smoothK(r / 0.65), u: r, phase: "rising" };
  }
  const since = now - d.at;
  if (since < DOWN.buckle) return { k: smoothK(since / DOWN.buckle), tip: 0, u: since / DOWN.buckle, phase: "buckle" };
  const f = (since - DOWN.buckle) / DOWN.fall;
  return f < 1 ? { k: 1, tip: f * f, u: f, phase: "fall" } : { k: 1, tip: 1, u: 1, phase: "down" };
}
// How far over a figure without joints is (a beast, a droid on wheels: it has no knees to give, so it goes over whole, quicker), 0 upright to 1 lying
export function wholeTip(d: Motion["down"], now: number): number {
  if (!d || now < d.at) return 0;
  if (d.until !== undefined && now >= d.until) return 1 - smoothK((now - d.until) / (DOWN.rise * 0.6));
  return smoothK((now - d.at) / 0.45);
}
// Where a body off its balance is against its feet, for Motion.tipped: the shooter's (squares, on the map) turned the way it faces, in metres
export function tippedOf(off: { x: number; y: number; vx: number; vy: number } | undefined, facing: number, w: number): Motion["tipped"] {
  if (!off) return undefined;
  const [x, z] = [(off.x + off.vx / w) * 1.5, (off.y + off.vy / w) * 1.5];
  return { f: x * Math.sin(facing) + z * Math.cos(facing), s: x * Math.cos(facing) - z * Math.sin(facing) };
}
// Which way someone goes over, by who they are (a name, an id): most on their backs, one in three on their fronts; `push`, what felled it (in the scene,
// squares a second), against the way it faces, where that is known
export function howDown(key: string, push?: { x: number; y: number }, facing = 0): "back" | "front" {
  const along = push ? push.x * Math.sin(facing) + push.y * Math.cos(facing) : 0;
  if (Math.abs(along) > 0.05) return along < 0 ? "back" : "front";
  let h = 7;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 9973;
  return h % 3 === 0 ? "front" : "back";
}
// Keeps a figure's Motion.down to whether it is down (a scene calls it each time it draws the figure): newly down, it goes down; no longer down (revived,
// stabilized and healed), it gets up, and once up the record goes. `settled`: it was down already when the scene began, so it lies there and is not seen to fall
export function setDown(m: Motion, down: boolean, now: number, how: "back" | "front" = "back", settled = false, push?: { x: number; y: number }): void {
  if (down) {
    if (!m.down || m.down.until !== undefined) m.down = { at: settled ? now - 99 : now, how, ...(push ? { push: { x: push.x, z: push.y } } : {}) };
  } else if (m.down && m.down.until === undefined) m.down.until = now;
  else if (m.down && m.down.until !== undefined && now - m.down.until > DOWN.rise) m.down = undefined;
}
const mixKeyed = (a: Keyed, b: Keyed, k: number): Keyed => {
  const out: Keyed = {};
  for (const j of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<Joint>) {
    const x = a[j] ?? [0, 0, 0];
    const y = b[j] ?? [0, 0, 0];
    out[j] = [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k];
  }
  return out;
};
// The knees gone, the near one first and deeper, the trunk folding over them (or the chest thrown back and the head after it, for one going over backwards),
// the arms slack and swinging out
const BUCKLED = {
  back: { legR: [-1.0, 0, 0.06], legL: [-0.85, 0, -0.1], shinR: [1.75, 0, 0], shinL: [1.5, 0, 0], chest: [-0.3, 0.2, 0.05], head: [-0.45, 0.25, 0], armR: [-0.35, 0, -0.55], armL: [-0.15, 0, 0.7], foreR: [-0.4, 0, 0], foreL: [-0.2, 0, 0] },
  front: { legR: [-1.05, 0, 0.06], legL: [-0.9, 0, -0.1], shinR: [1.8, 0, 0], shinL: [1.55, 0, 0], chest: [0.55, -0.15, 0], head: [0.45, 0.2, 0], armR: [-0.25, 0, -0.35], armL: [-0.1, 0, 0.45], foreR: [-0.3, 0, 0], foreL: [-0.15, 0, 0] },
} satisfies Record<"back" | "front", Keyed>;
// (an arm out to the side: the right's turn about z is negative, the left's positive, as the legs' spread; the arms are posed as hanging ones, straightenArms)
// Lying limp: on the back, the arms flung out on the ground, a knee a little bent, the head fallen to one side; on the front, an arm up by the head and the
// other by the side, a knee drawn out to the side, the face turned to the ground's side
const LYING = {
  back: { legR: [-0.28, 0, -0.1], shinR: [0.5, 0, 0], legL: [0.02, 0, 0.14], shinL: [0.06, 0, 0], chest: [0.05, 0.15, 0], head: [-0.15, 0.8, 0.1], armR: [0.05, 0, -1.15], foreR: [-0.45, 0, 0], armL: [0.1, 0, 0.85], foreL: [-0.2, 0, 0] },
  front: { legR: [0.05, 0, -0.08], shinR: [0.1, 0, 0], legL: [-0.5, 0, 0.5], shinL: [0.9, 0, 0], chest: [-0.1, 0.1, 0], head: [-0.35, 0.85, 0], armR: [-2.7, 0, -0.35], foreR: [-0.5, 0, 0], armL: [0.2, 0, 0.2], foreL: [-0.1, 0, 0] },
} satisfies Record<"back" | "front", Keyed>;
// Getting up: onto the knees, the trunk forward over them, the hands pushing off the ground
const KNEELING: Keyed = { legR: [-1.5, 0, -0.1], legL: [-1.25, 0, 0.12], shinR: [2.1, 0, 0], shinL: [1.9, 0, 0], chest: [0.75, 0, 0], head: [-0.3, 0, 0], armR: [-0.7, 0, -0.15], armL: [-0.7, 0, 0.15], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0] };
// The joints of a figure going down, lying or getting up (Motion.down)
export function downPose(how: "back" | "front", st: DownState): Keyed {
  if (st.phase === "buckle") return BUCKLED[how];
  if (st.phase === "fall") {
    // (as it goes over, the arms are flung up and out and the legs straighten toward how it will lie)
    const fling = Math.sin(Math.PI * st.u);
    const p = mixKeyed(BUCKLED[how], LYING[how], smoothK(st.u));
    return { ...p, armR: add3(p.armR, [-0.6, 0, -0.3], fling), armL: add3(p.armL, [-0.6, 0, 0.3], fling) };
  }
  if (st.phase === "down") return LYING[how];
  // (getting up: from how it lies, the motion-captured death's last frame for one that went over backwards)
  const lying = how === "back" && CLIPS[DEATH_CLIP] ? clipPose(DEATH_CLIP, CLIPS[DEATH_CLIP].body.length - 1).keyed : LYING[how];
  return mixKeyed(lying, KNEELING, smoothK(st.u / 0.35));
}

// ---- A limp body (2026-12-28, the user's physics lab; movement plan, step 4) ----
// A person near the eye who goes down does not play a recorded fall: its joints become points that gravity, the floor and the push that felled it move, held
// together as a body is (rods for the bones, the pelvis and the chest rigid, limits where a joint stops), so that it falls the way it was struck and lies as it
// landed. Once it is still nothing more is worked out. It is looks only: who is down, and where, is the fight's. In the figure's own frame (x its left, y up,
// z ahead, the floor at nought), its measures the model's
const N = 15;
const P = { hipR: 0, hipL: 1, waist: 2, shR: 3, shL: 4, neck: 5, top: 6, elR: 7, elL: 8, haR: 9, haL: 10, knR: 11, knL: 12, anR: 13, anL: 14 } as const;
export const LIMP = { step: 1 / 120, rounds: 8, most: 6, push: 1.4, friction: 0.25, drag: 0.012, still: 0.05, rest: 0.35, longest: 4, tone: 0.35, stray: 0.7, up: 0.5 };
const RADIUS = [0.085, 0.085, 0.07, 0.06, 0.06, 0.06, 0.07, 0.035, 0.035, 0.03, 0.03, 0.045, 0.045, 0.035, 0.035];
// The rods: two points and the least and most of their rest length they may be apart
const RODS: [number, number, number, number][] = [
  // (the pelvis and the chest, each rigid; the spine between them bends and twists a little)
  [P.hipR, P.hipL, 1, 1], [P.hipR, P.waist, 1, 1], [P.hipL, P.waist, 1, 1], [P.shR, P.shL, 1, 1], [P.shR, P.waist, 1, 1], [P.shL, P.waist, 1, 1], [P.neck, P.shR, 1, 1], [P.neck, P.shL, 1, 1], [P.neck, P.waist, 1, 1],
  [P.hipR, P.shR, 0.8, 1.06], [P.hipL, P.shL, 0.8, 1.06], [P.hipR, P.shL, 0.82, 1.06], [P.hipL, P.shR, 0.82, 1.06],
  // (the head nods and rolls on the neck, not through the shoulders)
  [P.neck, P.top, 1, 1], [P.top, P.shR, 0.8, 1.2], [P.top, P.shL, 0.8, 1.2], [P.top, P.waist, 0.86, 1.02],
  [P.shR, P.elR, 1, 1], [P.shL, P.elL, 1, 1], [P.elR, P.haR, 1, 1], [P.elL, P.haL, 1, 1], [P.hipR, P.knR, 1, 1], [P.hipL, P.knL, 1, 1], [P.knR, P.anR, 1, 1], [P.knL, P.anL, 1, 1],
];
// (kept at least so far apart, in the model's units: the knees, the ankles, the hands from the trunk, an ankle from its hip: a knee folds only so far)
const APART: [number, number, number][] = [[P.knR, P.knL, 0.13], [P.anR, P.anL, 0.12], [P.haR, P.waist, 0.17], [P.haL, P.waist, 0.17], [P.elR, P.waist, 0.17], [P.elL, P.waist, 0.17], [P.anR, P.hipR, 0.24], [P.anL, P.hipL, 0.24], [P.haR, P.shR, 0.12], [P.haL, P.shL, 0.12], [P.haR, P.top, 0.12], [P.haL, P.top, 0.12]];
export interface Limp {
  // where each point is and was a step ago; the model's own (as built, standing), the rods' rest lengths
  p: Float64Array; q: Float64Array; built: Float64Array; rods: Float64Array;
  t: number; left: number; calm: number; still: boolean; legs: [number, number];
  // the pose as it lies, kept once it is still
  body: { at: THREE.Vector3; turn: THREE.Quaternion }; pose: Pose;
}
// (made when first asked for: limbs.ts and this file load each other)
let limpLimbs: number[] | undefined;
const LIMP_LIMBS = () => limpLimbs ??= [LIMB.chest, LIMB.neck, LIMB.head, LIMB.armR, LIMB.armL, LIMB.foreR, LIMB.foreL, LIMB.legR, LIMB.legL, LIMB.shinR, LIMB.shinL, LIMB.footR, LIMB.footL];
const BUILT_AT = (): [number, number][] => [[P.hipR, LIMB.legR], [P.hipL, LIMB.legL], [P.waist, LIMB.chest], [P.shR, LIMB.armR], [P.shL, LIMB.armL], [P.neck, LIMB.head], [P.elR, LIMB.foreR], [P.elL, LIMB.foreL], [P.haR, LIMB.weapon], [P.knR, LIMB.shinR], [P.knL, LIMB.shinL], [P.anR, LIMB.footR], [P.anL, LIMB.footL]];
const V = Array.from({ length: 12 }, () => new THREE.Vector3());
const HEAD_UP = 0.2;
// A body gone limp as it stands in `pose` (`matrix`: the body's place in the figure's frame), pushed at (`push`: x to its left and z ahead, in the frame's units a
// second at the height of the chest)
export function goLimp(pose: Pose, pv: Float32Array, handL: readonly [number, number, number], matrix: THREE.Matrix4, push: { x: number; z: number }): Limp {
  const L: Limp = { p: new Float64Array(N * 3), q: new Float64Array(N * 3), built: new Float64Array(N * 3), rods: new Float64Array(RODS.length), t: 0, left: 0, calm: 0, still: false, legs: [0, 0], body: { at: new THREE.Vector3(), turn: new THREE.Quaternion() }, pose: restPose() };
  const limbOf = new Array<number>(N).fill(0);
  for (const [i, limb] of BUILT_AT()) { L.built.set([pv[limb * 3], pv[limb * 3 + 1], pv[limb * 3 + 2]], i * 3); limbOf[i] = limb; }
  L.built.set(handL, P.haL * 3);
  limbOf[P.haL] = LIMB.foreL;
  limbOf[P.haR] = LIMB.foreR;
  L.built.set([pv[LIMB.head * 3], pv[LIMB.head * 3 + 1] + HEAD_UP, pv[LIMB.head * 3 + 2]], P.top * 3);
  limbOf[P.top] = LIMB.head;
  for (let i = 0; i < N; i++) {
    posedPoint(pose, pv, limbOf[i], [L.built[i * 3], L.built[i * 3 + 1], L.built[i * 3 + 2]], V[0]).applyMatrix4(matrix);
    L.p.set([V[0].x, V[0].y, V[0].z], i * 3);
  }
  const chest = L.p[P.shR * 3 + 1] || 1;
  for (let i = 0; i < N; i++) {
    const k = Math.max(0, L.p[i * 3 + 1] / chest) * LIMP.step;
    L.q.set([L.p[i * 3] - push.x * k, L.p[i * 3 + 1], L.p[i * 3 + 2] - push.z * k], i * 3);
  }
  RODS.forEach(([a, b], i) => { L.rods[i] = apart(L.built, a, b); });
  L.legs = [apart(L.p, P.hipR, P.anR), apart(L.p, P.hipL, P.anL)];
  return L;
}
const apart = (p: Float64Array, a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
function pull(p: Float64Array, a: number, b: number, want: number, k: number) {
  const dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2];
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
  const m = ((d - want) / d) * 0.5 * k;
  p[a * 3] += dx * m; p[a * 3 + 1] += dy * m; p[a * 3 + 2] += dz * m;
  p[b * 3] -= dx * m; p[b * 3 + 1] -= dy * m; p[b * 3 + 2] -= dz * m;
}
// A hinge bends one way only: the middle joint `m` of a - m - b is kept on the side of the line a - b that `side` × (b - a) points to (an elbow's back, a knee's front)
function hinge(p: Float64Array, a: number, m: number, b: number, sx: number, sy: number, sz: number) {
  const lx = p[b * 3] - p[a * 3], ly = p[b * 3 + 1] - p[a * 3 + 1], lz = p[b * 3 + 2] - p[a * 3 + 2];
  let nx = ly * sz - lz * sy, ny = lz * sx - lx * sz, nz = lx * sy - ly * sx;
  const n = Math.hypot(nx, ny, nz);
  if (n < 1e-4) return;
  nx /= n; ny /= n; nz /= n;
  const off = (p[m * 3] - (p[a * 3] + p[b * 3]) / 2) * nx + (p[m * 3 + 1] - (p[a * 3 + 1] + p[b * 3 + 1]) / 2) * ny + (p[m * 3 + 2] - (p[a * 3 + 2] + p[b * 3 + 2]) / 2) * nz;
  if (off >= 0) return;
  const c = -off * 0.5;
  p[m * 3] += nx * c; p[m * 3 + 1] += ny * c; p[m * 3 + 2] += nz * c;
  for (const e of [a, b]) { p[e * 3] -= nx * c * 0.5; p[e * 3 + 1] -= ny * c * 0.5; p[e * 3 + 2] -= nz * c * 0.5; }
}
// `gravity` in the frame's units a second a second
export function limpStep(L: Limp, dt: number, gravity: number): void {
  if (L.still) return;
  const { p, q } = L;
  L.left = Math.min(L.left + dt, LIMP.step * 8);
  while (L.left >= LIMP.step) {
    L.left -= LIMP.step;
    L.t += LIMP.step;
    let fastest = 0;
    for (let i = 0; i < N * 3; i += 3) {
      const down = p[i + 1] <= RADIUS[i / 3] + 0.004;
      const k = 1 - (down ? LIMP.friction : LIMP.drag);
      const vx = (p[i] - q[i]) * k, vy = (p[i + 1] - q[i + 1]) * (1 - LIMP.drag), vz = (p[i + 2] - q[i + 2]) * k;
      fastest = Math.max(fastest, vx * vx + vy * vy + vz * vz);
      q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2];
      p[i] += vx; p[i + 1] += vy - gravity * LIMP.step * LIMP.step; p[i + 2] += vz;
    }
    // (the legs give way over a moment rather than at once)
    const tone = Math.max(0, 1 - L.t / LIMP.tone);
    for (let r = 0; r < LIMP.rounds; r++) {
      if (tone > 0) { pull(p, P.hipR, P.anR, L.legs[0], tone * 0.3); pull(p, P.hipL, P.anL, L.legs[1], tone * 0.3); }
      for (let i = 0; i < RODS.length; i++) {
        const [a, b, lo, hi] = RODS[i];
        const rest = L.rods[i];
        if (lo === hi) { pull(p, a, b, rest, 1); continue; }
        const d = apart(p, a, b);
        if (d < rest * lo) pull(p, a, b, rest * lo, 1); else if (d > rest * hi) pull(p, a, b, rest * hi, 1);
      }
      for (const [a, b, least] of APART) if (apart(p, a, b) < least) pull(p, a, b, least, 1);
      // (the axis to the left through the hips for the knees, through the shoulders for the elbows)
      const h = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], s = [p[P.shL * 3] - p[P.shR * 3], p[P.shL * 3 + 1] - p[P.shR * 3 + 1], p[P.shL * 3 + 2] - p[P.shR * 3 + 2]];
      hinge(p, P.hipR, P.knR, P.anR, h[0], h[1], h[2]); hinge(p, P.hipL, P.knL, P.anL, h[0], h[1], h[2]);
      hinge(p, P.shR, P.elR, P.haR, -s[0], -s[1], -s[2]); hinge(p, P.shL, P.elL, P.haL, -s[0], -s[1], -s[2]);
      for (let i = 0; i < N; i++) if (p[i * 3 + 1] < RADIUS[i]) p[i * 3 + 1] = RADIUS[i];
    }
    // (it does not slide out of the place the fight has it in)
    const hx = (p[0] + p[3]) / 2, hz = (p[2] + p[5]) / 2, far = Math.hypot(hx, hz);
    if (far > LIMP.stray) { const k = (LIMP.stray - far) / far; for (let i = 0; i < N * 3; i += 3) { p[i] += hx * k; q[i] += hx * k; p[i + 2] += hz * k; q[i + 2] += hz * k; } }
    L.calm = Math.sqrt(fastest) / LIMP.step < LIMP.still ? L.calm + LIMP.step : 0;
    if (L.calm > LIMP.rest || L.t > LIMP.longest) { L.still = true; break; }
  }
}
// The turn that carries a rigid triangle as built (a to its right, b to its left, c off the line between them) to where it is
const M = { a: new THREE.Matrix4(), b: new THREE.Matrix4() };
const at = (p: Float64Array, i: number, out: THREE.Vector3) => out.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
function triad(p: Float64Array, a: number, b: number, c: number, out: THREE.Matrix4) {
  const x = at(p, b, V[0]).sub(at(p, a, V[1])).normalize();
  const mid = at(p, a, V[1]).add(at(p, b, V[2])).multiplyScalar(0.5);
  const y = at(p, c, V[2]).sub(mid);
  y.addScaledVector(x, -y.dot(x)).normalize();
  return out.makeBasis(x, y, V[3].crossVectors(x, y));
}
function turnOf(L: Limp, a: number, b: number, c: number, out: THREE.Quaternion) {
  triad(L.p, a, b, c, M.a).multiply(triad(L.built, a, b, c, M.b).transpose());
  return out.setFromRotationMatrix(M.a);
}
const T = { hips: new THREE.Quaternion(), chest: new THREE.Quaternion(), q: new THREE.Quaternion(), inv: new THREE.Quaternion() };
const HALF = new THREE.Quaternion();
const put4 = (out: Pose, limb: number, q: THREE.Quaternion) => { out[limb * 4] = q.x; out[limb * 4 + 1] = q.y; out[limb * 4 + 2] = q.z; out[limb * 4 + 3] = q.w; };
// The pose of the points, and where the body is in the figure's frame
export function limpPose(L: Limp): void {
  turnOf(L, P.hipR, P.hipL, P.waist, T.hips);
  turnOf(L, P.shR, P.shL, P.waist, T.chest);
  const { at: where, turn } = L.body;
  turn.copy(T.hips);
  at(L.p, P.hipR, where).add(at(L.p, P.hipL, V[0])).multiplyScalar(0.5);
  where.sub(at(L.built, P.hipR, V[0]).add(at(L.built, P.hipL, V[1])).multiplyScalar(0.5).applyQuaternion(turn));
  put4(L.pose, LIMB.chest, T.q.copy(T.hips).invert().multiply(T.chest));
  // (the head's turn on the neck, half in the neck)
  T.inv.copy(T.chest).invert();
  const up = at(L.p, P.top, V[0]).sub(at(L.p, P.neck, V[1])).applyQuaternion(T.inv).normalize();
  T.q.setFromUnitVectors(at(L.built, P.top, V[2]).sub(at(L.built, P.neck, V[3])).normalize(), up);
  put4(L.pose, LIMB.neck, HALF.identity().slerp(T.q, 0.5));
  put4(L.pose, LIMB.head, HALF);
  // Each arm in the chest's frame and each leg in the hips': the shoulder or hip as built, the hand or foot where it is from there, the elbow or knee toward where it is
  for (const [s, e, h, upper, lower, frame, ahead] of [
    [P.shR, P.elR, P.haR, LIMB.armR, LIMB.foreR, T.chest, -0.03], [P.shL, P.elL, P.haL, LIMB.armL, LIMB.foreL, T.chest, -0.03],
    [P.hipR, P.knR, P.anR, LIMB.legR, LIMB.shinR, T.hips, 0.03], [P.hipL, P.knL, P.anL, LIMB.legL, LIMB.shinL, T.hips, 0.03],
  ] as const) {
    T.inv.copy(frame).invert();
    const S = at(L.built, s, V[4]);
    const to = at(L.p, h, V[5]).sub(at(L.p, s, V[6])).applyQuaternion(T.inv).add(S);
    const pole = at(L.p, e, V[7]).sub(V[6]).applyQuaternion(T.inv);
    pole.z += ahead;
    const [qu, ql] = twoBone(S, at(L.built, e, V[8]), at(L.built, h, V[9]), to, pole);
    put4(L.pose, upper, qu);
    put4(L.pose, lower, ql);
  }
}
// Which way it lies: the chest up (on its back) or down
export const limpLies = (L: Limp): "back" | "front" => { turnOf(L, P.shR, P.shL, P.waist, T.chest); return V[0].set(0, 0, 1).applyQuaternion(T.chest).y >= 0 ? "back" : "front"; };
// The limp body laid over a pose and the body's own place by `k` (1 all of it; less as it gets up)
const QA = new THREE.Quaternion(), QB = new THREE.Quaternion();
// What one figure keeps of its fall: the limp body, and which going-down it belongs to
export interface Falling { limp: Limp | null; of: number }
export const falling = (): Falling => ({ limp: null, of: -1 });
// The bodies falling now (LIMP.most at once; whoever goes down beyond that has the recorded fall)
const FALLERS = new Map<Falling, number>();
const WAY = new THREE.Vector3(), WHERE = new THREE.Quaternion(), SIZE = new THREE.Vector3();
// One figure's fall, each frame once its pose is written: limp from the moment it goes down (`near`: near enough to be worth it), lying, and out of it as it gets up
export function fallStep(F: Falling, m: Motion, pose: Pose, pv: Float32Array, handL: readonly [number, number, number], body: THREE.Object3D, world: THREE.Matrix4, near: boolean, now: number, dt: number): void {
  const d = m.down;
  if (!d) { if (F.limp) { F.limp = null; FALLERS.delete(F); } return; }
  world.decompose(WAY, WHERE, SIZE);
  const size = SIZE.y || 1;
  if (Math.abs(d.at - F.of) > 0.05) {
    F.of = d.at;
    F.limp = null;
    FALLERS.delete(F);
    for (const [f, t] of FALLERS) if (now - t > 0.5) FALLERS.delete(f);
    if (near && now - d.at < 0.15 && FALLERS.size < LIMP.most) {
      body.updateMatrix();
      if (d.push) WAY.set(d.push.x, 0, d.push.z).applyQuaternion(WHERE.invert()).divideScalar(size);
      else WAY.set(0, 0, (d.how === "back" ? -1 : 1) * LIMP.push / size);
      F.limp = goLimp(pose, pv, handL, body.matrix, WAY);
    }
  }
  const L = F.limp;
  if (!L) return;
  if (!L.still) {
    FALLERS.set(F, now);
    limpStep(L, dt, 6.54 / size);
    limpPose(L);
    // (it gets up from the side it lies on)
    d.how = limpLies(L);
    if (L.still) FALLERS.delete(F);
  }
  const k = d.until !== undefined && now >= d.until ? 1 - smoothK((now - d.until) / LIMP.up) : 1;
  if (k > 0.001) layLimp(L, pose, body, k * smoothK(L.t / 0.08));
}
export const fallOver = (F: Falling) => FALLERS.delete(F);
export function layLimp(L: Limp, pose: Pose, body: { position: THREE.Vector3; quaternion: THREE.Quaternion }, k: number): void {
  for (const l of LIMP_LIMBS()) put4(pose, l, QA.fromArray(pose, l * 4).slerp(QB.fromArray(L.pose, l * 4), k));
  body.position.lerp(L.body.at, k);
  body.quaternion.slerp(L.body.turn, k);
}
