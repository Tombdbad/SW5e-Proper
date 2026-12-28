// The clip baker (2026-12-12; the to-do: "Clip baker: CC0 clips (Quaternius Universal Animation Library) baked into skeleton.ts pose keys"). Reads the
// Universal Animation Library's humanoid clips (tools/refs/animations/Unreal-Godot/UAL1_Standard.glb, CC0, not in git: .gitignore says where it comes from)
// and writes shared/art/clips.json: for each chosen clip, at CLIP_FPS, the turn of each of the game's joints (limbs.ts: chest, head, upper arms, forearms,
// thighs, shins) and how the body as a whole goes (lowered, tipped, rolled, turned).
//
// How a clip is carried over to the game's figures, which are not built like the clip's skeleton (other proportions, arms that hang where its arms are
// held out): by where each part POINTS, not by its bones' own angles. For each frame the skeleton is posed and, in the figure's axes (x the figure's
// left, y up, z forward):
//   - the body as a whole follows the pelvis (its turn from how it stands at rest: how far it is tipped forward or back, rolled, turned; how far it is lowered);
//   - the chest turns as the top of the spine does against the pelvis, the head as the head against the top of the spine (these are upright at rest in both);
//   - each upper arm and thigh is the turn that points the figure's own part, as it hangs at rest (limbs.ts HANG_UPPER, straight down for a leg), the way the
//     clip's points, seen from the part it hangs from; each forearm and shin the same, seen from the upper arm or thigh as turned.
// So a hand or a foot ends where the clip puts it, whatever the lengths. The arms are written for arms that hang: limbs.ts straightens a figure's arms that are
// built bent round what it holds before laying a clip over them (straightenArms), as for the fallen.
//
// Usage: node tools/bake-clips.mjs            (writes shared/art/clips.json; UAL_FILE=<path> reads the library from elsewhere, as from a worktree)
//        node tools/bake-clips.mjs --list     (the clips in the library and their lengths)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = process.env.UAL_FILE ?? path.join(ROOT, "tools", "refs", "animations", "Unreal-Godot", "UAL1_Standard.glb");
const OUT = path.join(ROOT, "shared", "art", "clips.json");
export const CLIP_FPS = 20;
// The clips the game uses, and whether each goes round (a loop) or plays once. They are part of the game's download (shared/art/clips.json, imported by
// limbs.ts), so only what is used or next to be used: add a name here (node tools/bake-clips.mjs --list) and bake again. In use (2026-12-12): Death01 (one
// going over backwards), Hit_Chest and Hit_Head (a hit), Punch_Jab and Punch_Cross (a blow with empty hands), Fixing_Kneeling (a shooter foe at a medpac)
const WANTED = {
  Death01: false, Hit_Chest: false, Hit_Head: false, Punch_Jab: false, Punch_Cross: false, Fixing_Kneeling: true,
  Spell_Simple_Shoot: false, Interact: false, PickUp_Table: false, Idle_Talking_Loop: true, Sword_Attack: false, Roll: false, Pistol_Reload: false,
};
// The gaits (2026-12-27, the user's balance labs: feet that stay where they are put): one full cycle of each (two steps), at GAIT_SAMPLES even steps from the moment
// the right foot comes down. Only the legs are taken (the arms and trunk go on being the code's: they carry weapons and say who the person is): the turn of each
// thigh, shin and foot with the body held upright, how far off the ground the lower foot is (a run has both in the air), whether each foot bears weight, and `stride`, the ground one cycle covers as a share of the
// height of the hips, measured from how fast a foot that bears weight goes back under the body, so that a figure moving at that rate does not skate
const GAITS = { walk: "Walk_Loop", jog: "Jog_Fwd_Loop", sprint: "Sprint_Loop", crouch: "Crouch_Fwd_Loop" };
const GAIT_SAMPLES = 24;
// The game's hanging arm, as limbs.ts HANG_UPPER / HANG_FORE (the right's; the left mirrors x)
const HANG_UPPER = new THREE.Vector3(-0.05, -0.22, -0.02).normalize();
const HANG_FORE = new THREE.Vector3(0, -0.18, 0.08).normalize();
const DOWN = new THREE.Vector3(0, -1, 0);

// ---- reading the file (glTF binary: a JSON chunk and a binary chunk)
function readGlb(file) {
  const buf = fs.readFileSync(file);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLen));
  const accessor = (i) => {
    const a = gltf.accessors[i];
    const v = gltf.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    if (a.componentType !== 5126) throw new Error(`accessor ${i}: only floats are read`);
    const start = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const stride = v.byteStride ?? n * 4;
    const out = new Float32Array(a.count * n);
    const dv = new DataView(bin.buffer);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv.getFloat32(start + k * stride + c * 4, true);
    return { values: out, n };
  };
  return { gltf, accessor };
}

// ---- posing the skeleton
function skeleton(gltf) {
  const parent = new Map();
  gltf.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)));
  const byName = new Map(gltf.nodes.map((n, i) => [n.name, i]));
  const rest = gltf.nodes.map((n) => ({
    t: new THREE.Vector3(...(n.translation ?? [0, 0, 0])),
    r: new THREE.Quaternion(...(n.rotation ?? [0, 0, 0, 1])),
    s: new THREE.Vector3(...(n.scale ?? [1, 1, 1])),
  }));
  return { parent, byName, rest };
}
// World transforms of every node, with the local rotations / translations given (else the rest's)
function worlds(sk, local) {
  const out = new Array(local.length);
  const go = (i) => {
    if (out[i]) return out[i];
    const m = new THREE.Matrix4().compose(local[i].t, local[i].r, local[i].s);
    const p = sk.parent.get(i);
    out[i] = p === undefined ? m : go(p).clone().multiply(m);
    return out[i];
  };
  for (let i = 0; i < local.length; i++) go(i);
  return out.map((m) => {
    const t = new THREE.Vector3(), r = new THREE.Quaternion(), s = new THREE.Vector3();
    m.decompose(t, r, s);
    return { t, r };
  });
}
// A clip's sampler at time t (linear, slerp for rotations)
function sampler(accessor, ch, samplers) {
  const s = samplers[ch.sampler];
  const times = accessor(s.input).values;
  const { values, n } = accessor(s.output);
  return (t) => {
    let i = 0;
    while (i < times.length - 2 && times[i + 1] <= t) i++;
    const span = times[i + 1] - times[i] || 1;
    const k = Math.max(0, Math.min(1, (t - times[i]) / span));
    if (n === 4) {
      const a = new THREE.Quaternion().fromArray(values, i * 4);
      const b = new THREE.Quaternion().fromArray(values, Math.min(times.length - 1, i + 1) * 4);
      return a.slerp(b, times.length > 1 ? k : 0);
    }
    const a = new THREE.Vector3().fromArray(values, i * 3);
    const b = new THREE.Vector3().fromArray(values, Math.min(times.length - 1, i + 1) * 3);
    return a.lerp(b, times.length > 1 ? k : 0);
  };
}

const { gltf, accessor } = readGlb(SOURCE);
const sk = skeleton(gltf);
const J = (name) => {
  const i = sk.byName.get(name);
  if (i === undefined) throw new Error(`no bone ${name}`);
  return i;
};
const B = { pelvis: J("pelvis"), spine: J("spine_03"), head: J("Head"), neck: J("neck_01"), armL: J("upperarm_l"), foreL: J("lowerarm_l"), handL: J("hand_l"), armR: J("upperarm_r"), foreR: J("lowerarm_r"), handR: J("hand_r"), thighL: J("thigh_l"), calfL: J("calf_l"), footL: J("foot_l"), thighR: J("thigh_r"), calfR: J("calf_r"), footR: J("foot_r"), ballL: J("ball_l"), ballR: J("ball_r") };

// The figure's axes from the skeleton at rest: x to its left (from the right thigh to the left), y up (from the pelvis to the head), z forward (x × y)
const restW = worlds(sk, sk.rest);
const left = restW[B.thighL].t.clone().sub(restW[B.thighR].t).normalize();
const up0 = restW[B.head].t.clone().sub(restW[B.pelvis].t).normalize();
const fwd = new THREE.Vector3().crossVectors(left, up0).normalize();
const up = new THREE.Vector3().crossVectors(fwd, left).normalize();
// (source world → figure: the rows are the figure's axes)
const toFig = new THREE.Matrix4().makeBasis(left, up, fwd).transpose();
const qToFig = new THREE.Quaternion().setFromRotationMatrix(toFig);
const fig = (v) => v.clone().applyMatrix4(toFig);
const figQ = (q) => qToFig.clone().multiply(q).multiply(qToFig.clone().invert());
// (the toes are ahead of the ankle: a check that forward is forward)
const toe = fig(restW[B.ballL].t.clone().sub(restW[B.footL].t));
if (toe.z <= 0) throw new Error(`the figure's forward is backwards (toe ${toe.toArray()})`);
const pelvisRest = fig(restW[B.pelvis].t).y;

if (process.argv.includes("--list")) {
  for (const a of gltf.animations) {
    const end = Math.max(...a.channels.map((c) => { const v = accessor(a.samplers[c.sampler].input).values; return v[v.length - 1]; }));
    console.log(`${a.name.padEnd(26)} ${end.toFixed(2)} s`);
  }
  process.exit(0);
}

const arc = (from, to) => new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
const r3 = (n) => Math.round(n * 1000) / 1000;
const euler = (q) => { const e = new THREE.Euler().setFromQuaternion(q.normalize()); return [r3(e.x), r3(e.y), r3(e.z)]; };

// The skeleton posed by a clip at time t: each node's world turn and place
function posed(anim, t) {
  const local = sk.rest.map((r) => ({ t: r.t.clone(), r: r.r.clone(), s: r.s.clone() }));
  for (const c of anim.channels) {
    const at = sampler(accessor, c, anim.samplers);
    if (c.target.path === "rotation") local[c.target.node].r.copy(at(t));
    else if (c.target.path === "translation") local[c.target.node].t.copy(at(t));
  }
  return worlds(sk, local);
}
// The pelvis, top of the spine and head standing at ease (the idle clip's first frame): the game's figures stand at rest as a person does, not as the
// skeleton's T-pose, so the body, chest and head are turned from how these stand at ease (in the figure's axes)
const IDLE = posed(gltf.animations.find((a) => a.name === "Idle_Loop"), 0);
const EASE = { pelvis: figQ(IDLE[B.pelvis].r), spine: figQ(IDLE[B.spine].r), head: figQ(IDLE[B.head].r), height: fig(IDLE[B.pelvis].t).y };

function bake(anim, loop) {
  const end = Math.max(...anim.channels.map((c) => { const v = accessor(anim.samplers[c.sampler].input).values; return v[v.length - 1]; }));
  const frames = Math.max(2, Math.round(end * CLIP_FPS) + 1);
  const keys = { chest: [], head: [], armR: [], foreR: [], armL: [], foreL: [], legR: [], shinR: [], legL: [], shinL: [] };
  const body = [];
  for (let f = 0; f < frames; f++) {
    const W = posed(anim, Math.min(end, f / CLIP_FPS));
    const P = (i) => fig(W[i].t);
    // (each part's turn in the world from how it stands at ease)
    const from = (i, ease) => figQ(W[i].r).multiply(ease.clone().invert());
    // The body: the pelvis's turn from standing at ease, and how far it is lowered (a share of its height standing)
    const body3 = from(B.pelvis, EASE.pelvis);
    const pe = new THREE.Euler().setFromQuaternion(body3, "YXZ");
    body.push([r3(Math.max(0, (EASE.height - P(B.pelvis).y) / EASE.height)), r3(pe.x), r3(pe.y), r3(pe.z)]);
    // The chest as the top of the spine is, from the body as the game turns it; the head as the head is, from the chest
    const spine = from(B.spine, EASE.spine);
    keys.chest.push(euler(body3.clone().invert().multiply(spine)));
    keys.head.push(euler(spine.clone().invert().multiply(from(B.head, EASE.head))));
    const pelvis = body3;
    // The limbs by where they point: in the frame of what they hang from (the chest's for the arms, the pelvis's for the legs), then the lower part in the
    // upper part's frame as turned
    const limb = (frame, a, b, c, restUpper, restLower, keyU, keyL) => {
      const inv = frame.clone().invert();
      const qa = arc(restUpper, P(b).sub(P(a)).applyQuaternion(inv));
      const inv2 = frame.clone().multiply(qa).invert();
      const qf = arc(restLower, P(c).sub(P(b)).applyQuaternion(inv2));
      keys[keyU].push(euler(qa));
      keys[keyL].push(euler(qf));
    };
    const mirror = (v) => v.clone().setX(-v.x);
    // (the figure's right is -x: the right arm hangs as HANG_UPPER; the left mirrors it)
    limb(spine, B.armR, B.foreR, B.handR, HANG_UPPER, HANG_FORE, "armR", "foreR");
    limb(spine, B.armL, B.foreL, B.handL, mirror(HANG_UPPER), mirror(HANG_FORE), "armL", "foreL");
    limb(pelvis, B.thighR, B.calfR, B.footR, DOWN, DOWN, "legR", "shinR");
    limb(pelvis, B.thighL, B.calfL, B.footL, DOWN, DOWN, "legL", "shinL");
  }
  return { seconds: r3(end), loop, keys, body };
}

function bakeGait(anim) {
  const end = Math.max(...anim.channels.map((c) => { const v = accessor(anim.samplers[c.sampler].input).values; return v[v.length - 1]; }));
  const FINE = 240;
  const ease = { footR: figQ(IDLE[B.footR].r), footL: figQ(IDLE[B.footL].r) };
  const at = (u) => {
    const W = posed(anim, (((u % 1) + 1) % 1) * end);
    return { W, P: (i) => fig(W[i].t) };
  };
  // Each foot's lowest point (the heel's or the ball's) and how fast it goes back, all round the cycle
  const track = (foot, ball) => Array.from({ length: FINE }, (_, i) => { const { P } = at(i / FINE); return { a: P(foot), b: P(ball) }; });
  const feet = { R: track(B.footR, B.ballR), L: track(B.footL, B.ballL) };
  const floor = (side) => ({ a: Math.min(...feet[side].map((p) => p.a.y)), b: Math.min(...feet[side].map((p) => p.b.y)) });
  const back = (side, i, k) => (feet[side][(i + FINE - 1) % FINE][k].z - feet[side][(i + 1) % FINE][k].z) * (FINE / 2);
  // (bearing weight: the heel or the ball within three centimetres of the lowest it goes, and going back)
  const low = (side, i) => { const g = floor(side), p = feet[side][i]; return (p.a.y - g.a < 0.03 || p.b.y - g.b < 0.03) && back(side, i, p.a.y - g.a < 0.03 ? "a" : "b") > 0; };
  // (the ground a cycle covers: the middle value of how fast a weight-bearing ball goes back)
  const speeds = ["R", "L"].flatMap((side) => feet[side].flatMap((p, i) => (low(side, i) && p.b.y - floor(side).b < 0.02 ? [back(side, i, "b")] : []))).sort((x, y) => x - y);
  const stride = speeds[Math.floor(speeds.length / 2)];
  const bears = { R: feet.R.map((_, i) => low("R", i)), L: feet.L.map((_, i) => low("L", i)) };
  // The right foot comes down: the first of its longest run on the ground
  let start = 0, best = -1;
  for (let i = 0; i < FINE; i++) if (bears.R[i] && !bears.R[(i + FINE - 1) % FINE]) { let n = 0; while (n < FINE && bears.R[(i + n) % FINE]) n++; if (n > best) { best = n; start = i; } }
  const keys = { legR: [], shinR: [], footR: [], legL: [], shinL: [], footL: [] };
  const air = [], down = [];
  for (let s = 0; s < GAIT_SAMPLES; s++) {
    const u = start / FINE + s / GAIT_SAMPLES;
    const { W, P } = at(u);
    for (const [side, thigh, calf, foot] of [["R", B.thighR, B.calfR, B.footR], ["L", B.thighL, B.calfL, B.footL]]) {
      const qa = arc(DOWN, P(calf).sub(P(thigh)));
      const qf = arc(DOWN, P(foot).sub(P(calf)).applyQuaternion(qa.clone().invert()));
      const world = figQ(W[foot].r).multiply(ease["foot" + side].clone().invert());
      keys["leg" + side].push(euler(qa));
      keys["shin" + side].push(euler(qf));
      keys["foot" + side].push(euler(qa.clone().multiply(qf).invert().multiply(world)));
    }
    const i = Math.round((((u % 1) + 1) % 1) * FINE) % FINE;
    down.push([bears.R[i] ? 1 : 0, bears.L[i] ? 1 : 0]);
    air.push(r3(Math.min(...["R", "L"].map((side) => { const g = floor(side), p = feet[side][i]; return Math.min(p.a.y - g.a, p.b.y - g.b); })) / EASE.height));
  }
  console.log(`gait ${anim.name}: ${end.toFixed(3)} s, stride ${stride.toFixed(2)} m (${(stride / end).toFixed(2)} m/s), hips ${EASE.height.toFixed(3)} m, on the ground R ${bears.R.filter(Boolean).length / FINE} L ${bears.L.filter(Boolean).length / FINE}, spread of speeds ${speeds[Math.floor(speeds.length * 0.1)].toFixed(2)}..${speeds[Math.floor(speeds.length * 0.9)].toFixed(2)}`);
  return { seconds: r3(end), stride: r3(stride / EASE.height), keys, air, down };
}
const gaits = {};
for (const [name, clip] of Object.entries(GAITS)) gaits[name] = bakeGait(gltf.animations.find((a) => a.name === clip));

const clips = {};
for (const a of gltf.animations) if (a.name in WANTED) clips[a.name] = bake(a, WANTED[a.name]);
const missing = Object.keys(WANTED).filter((n) => !clips[n]);
if (missing.length) throw new Error(`not in the library: ${missing.join(", ")}`);
fs.writeFileSync(OUT, JSON.stringify({ source: "Quaternius, Universal Animation Library (Standard), CC0 1.0: quaternius.com/packs/universalanimationlibrary.html", baker: "tools/bake-clips.mjs", fps: CLIP_FPS, joints: ["chest", "head", "armR", "foreR", "armL", "foreL", "legR", "shinR", "legL", "shinL"], body: "drop (share of the pelvis's height), tip forward (x), turn (y), roll (z), radians", clips, gaits }));
console.log(`wrote ${path.relative(ROOT, OUT)}: ${Object.keys(clips).length} clips, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
