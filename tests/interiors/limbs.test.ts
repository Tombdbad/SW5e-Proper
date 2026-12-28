import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { DEKA, DEKA_LEGS, PARENT, SHIN_OF, advance, angles, applyPose, bob, bodyOf, carrying, ERRAND, errandAt, errandLength, gaitPose, LIMB, LIMBS, limbMaterial, pose, restPose, rollBall, standing, turnStep, turnStyleOf, turnPace, turnLead, turnBank, wrapYaw, TURN_RATE, type Pose, type Turning } from "../../client/src/components/Map/interiors/limbs";
import { footing, footwork, strideLength, solePoint, looking, lookStep, glance, HEADS, LOOK, type Head } from "../../client/src/components/Map/interiors/limbs";
import { Kit, buildDroid, figureSpec, FINISHES, lookOf } from "../../client/src/components/Map/models";

// The angle a limb's quaternion turns about an axis (signed by that axis)
const angleOf = (p: Pose, limb: number, axis: "x" | "y" | "z") => {
  const q = new THREE.Quaternion(p[limb * 4], p[limb * 4 + 1], p[limb * 4 + 2], p[limb * 4 + 3]);
  const a = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
  const v = { x: q.x, y: q.y, z: q.z }[axis] * Math.sign(q.w || 1);
  return Math.abs(v) < 1e-9 ? 0 : a * Math.sign(v);
};
const walking = () => {
  let s = standing();
  for (let i = 0; i < 30; i++) s = advance(s, 0.1, 1 / 30);
  return s;
};

test("a figure that stands has still limbs, and one that walks swings legs against each other and arms against their legs", () => {
  let s = standing();
  for (let i = 0; i < 30; i++) s = advance(s, 0, 1 / 30);
  assert.ok(angles(s).every((a) => a === 0));
  // A walk: 3 squares a second for a second
  const seen: number[][] = [];
  for (let i = 0; i < 30; i++) {
    s = advance(s, 0.1, 1 / 30);
    seen.push(angles(s));
  }
  const peak = (limb: number) => Math.max(...seen.map((a) => Math.abs(a[limb])));
  assert.ok(peak(LIMB.legR) > 0.4 && peak(LIMB.legR) < 0.7, `legs swing ${peak(LIMB.legR)}`);
  assert.ok(peak(LIMB.armR) > 0.3 && peak(LIMB.armR) < peak(LIMB.legR), "arms swing less");
  for (const a of seen) {
    assert.ok(Math.abs(a[LIMB.legR] + a[LIMB.legL]) < 1e-9, "the legs swing against each other");
    assert.ok(a[LIMB.armR] * a[LIMB.legR] <= 1e-12, "an arm swings against the leg on its side");
    assert.equal(a[LIMB.body], 0);
  }
});

test("the swing eases in and out, and a figure put somewhere else does not stride", () => {
  let s = standing();
  s = advance(s, 0.05, 1 / 30);
  assert.ok(s.amp < 0.3, "it takes a few frames to get going");
  for (let i = 0; i < 20; i++) s = advance(s, 0.12, 1 / 30);
  assert.ok(s.amp > 0.9);
  const after = advance(s, 50, 1 / 30);
  assert.ok(after.speed < s.speed, "a jump is not speed");
  for (let i = 0; i < 40; i++) s = advance(s, 0, 1 / 30);
  assert.ok(s.amp < 0.02, "and it comes to rest");
  assert.ok(bob({ phase: 1, amp: 1, speed: 3 }) > 0 && bob({ phase: 1, amp: 1, speed: 3 }) < 0.05);
});

test("each gait moves its own limbs: a beast trots in diagonal pairs, a bug in threes, wings beat, a droideka steps one leg at a time", () => {
  const s = { ...walking(), phase: Math.PI / 2 };
  const walk = gaitPose("walk", s);
  assert.ok(angleOf(walk, LIMB.legR, "x") > 0.5 && angleOf(walk, LIMB.legL, "x") < -0.5, "a walker's legs swing about the hip");
  const quad = gaitPose("quad", s);
  assert.ok(Math.abs(angleOf(quad, LIMB.legR, "x") - angleOf(quad, LIMB.hindL, "x")) < 1e-6, "the right fore moves with the left hind");
  assert.ok(angleOf(quad, LIMB.legR, "x") * angleOf(quad, LIMB.legL, "x") < 0, "and against the left fore");
  const hexa = gaitPose("hexa", s);
  assert.ok(Math.sign(angleOf(hexa, LIMB.legR, "y")) === Math.sign(angleOf(hexa, LIMB.midL, "y")) && Math.sign(angleOf(hexa, LIMB.legR, "y")) === Math.sign(angleOf(hexa, LIMB.hindR, "y")), "a bug's legs go in threes");
  assert.ok(angleOf(hexa, LIMB.legR, "y") * angleOf(hexa, LIMB.legL, "y") < 0);
  // Wings beat even at rest, the two sides mirrored
  const rest = gaitPose("wings", standing(), 0.3);
  assert.ok(Math.abs(angleOf(rest, LIMB.wingR, "z")) > 0.1 && Math.abs(angleOf(rest, LIMB.wingR, "z") + angleOf(rest, LIMB.wingL, "z")) < 1e-6);
  // A standing droideka's three legs lift one after another: never all three at once
  const turned = (p: Pose, l: number) => 2 * Math.acos(Math.min(1, Math.abs(p[l * 4 + 3])));
  for (let i = 0; i < 24; i++) {
    const t = gaitPose("droideka", { ...s, phase: (i / 24) * Math.PI * 2 });
    const lifted = DEKA_LEGS.filter((leg) => turned(t, leg.thigh) > 0.05).length;
    assert.ok(lifted <= 2, `at most two legs off the ground (${lifted})`);
  }
  // A rider sits astride: the feet out to either side and forward of the hips
  const ride = gaitPose("ride", standing());
  const foot = (limb: number) => new THREE.Vector3(0, -1, 0).applyQuaternion(new THREE.Quaternion(...Array.from(ride.slice(limb * 4, limb * 4 + 4)) as [number, number, number, number]));
  assert.ok(foot(LIMB.legR).x < -0.3 && foot(LIMB.legL).x > 0.3, "astride");
  assert.ok(foot(LIMB.legR).z > 0.3 && foot(LIMB.legL).z > 0.3, "knees forward");
  // A walker standing still has every limb at rest
  assert.ok(Array.from({ length: LIMBS }, (_, l) => l).every((l) => Math.abs(angleOf(gaitPose("walk", standing()), l, "x")) < 1e-9));
});

test("what glides or rolls does not bob, a floater rises and falls and leans into the way it goes", () => {
  const s = walking();
  for (const gait of ["glide", "roll"] as const) for (let i = 0; i < 10; i++) assert.equal(bodyOf(gait, { ...s, phase: i }, i).y, 0, `${gait} keeps level`);
  const ys = Array.from({ length: 20 }, (_, i) => bodyOf("hover", standing(), i * 0.2).y);
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.05, "a probe droid floats up and down");
  assert.ok(bodyOf("hover", s, 0).pitch > 0.05 && bodyOf("hover", standing(), 0).pitch === 0, "and noses down when it moves");
  assert.ok(bodyOf("walk", { ...s, phase: 1 }).y > 0, "a walker bobs");
});

test("a ball rolls by the ground it covers, about the axis square to its way, and keeps rolling true while its body turns", () => {
  const world = new THREE.Quaternion();
  const level = new THREE.Quaternion();
  // A quarter of its circumference toward +z turns it a quarter turn about +x
  const r = 0.2;
  const q = rollBall(world, { x: 0, z: (Math.PI / 2) * r }, r, level);
  const e = new THREE.Euler().setFromQuaternion(q);
  assert.ok(Math.abs(e.x - Math.PI / 2) < 1e-6 && Math.abs(e.y) < 1e-6 && Math.abs(e.z) < 1e-6, `about x by a quarter (${e.x})`);
  // Toward +x it turns about -z
  const w2 = new THREE.Quaternion();
  const q2 = rollBall(w2, { x: r, z: 0 }, r, level);
  const axis = new THREE.Vector3(q2.x, q2.y, q2.z).normalize();
  assert.ok(axis.z < -0.99, "about -z going +x");
  // The body turning does not turn the ball in the world: in the body's frame it is turned back by as much
  const yawed = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1);
  const w3 = new THREE.Quaternion();
  const inBody = rollBall(w3, { x: 0, z: 0 }, r, yawed);
  assert.ok(Math.abs(inBody.angleTo(yawed.clone().invert())) < 1e-9);
  // A jump (a big step in one frame) is not a roll
  const w4 = new THREE.Quaternion();
  rollBall(w4, { x: 0, z: 10 }, r, level);
  assert.ok(w4.angleTo(new THREE.Quaternion()) < 1e-9);
});

test("an animated build marks every vertex with its limb and pivot, and a plain one carries neither", () => {
  const build = (k: Kit) => {
    k.box([0.2, 0.2, 0.2], "#fff", {});
    k.limb(LIMB.legR, [0.1, 0.5, 0], () => {
      k.box([0.1, 0.4, 0.1], "#f00", { at: [0.1, 0.3, 0] });
      k.group([0, 0, 0.3], undefined, 2, () => k.box([0.1, 0.1, 0.1], "#0f0"));
    });
    k.limb(LIMB.armL, [-0.2, 0.9, 0], () => k.sphere(0.05, "#00f", { at: [-0.2, 0.8, 0] }));
  };
  const plain = new Kit();
  build(plain);
  assert.ok(plain.bake().matte && !plain.bake().matte!.getAttribute("limb"));
  const kit = new Kit();
  kit.animated = true;
  build(kit);
  const g = kit.bake().matte!;
  const [limb, pivot] = [g.getAttribute("limb"), g.getAttribute("pivot")];
  assert.ok(limb && pivot && limb.count === g.getAttribute("position").count);
  const seen = new Set<number>();
  for (let i = 0; i < limb.count; i++) seen.add(limb.getX(i));
  assert.deepEqual([...seen].sort(), [LIMB.body, LIMB.legR, LIMB.armL].sort());
  // The leg's pivot is where it was given, in the frame it was given in; the body's is nothing
  for (let i = 0; i < limb.count; i++) {
    if (limb.getX(i) === LIMB.legR) assert.ok(Math.abs(pivot.getY(i) - 0.5) < 1e-6 && Math.abs(pivot.getX(i) - 0.1) < 1e-6);
    if (limb.getX(i) === LIMB.body) assert.equal(pivot.getX(i), 0);
  }
});

// The limbs a figure's animated build marks
const limbsOf = (build: (k: Kit) => void) => {
  const kit = new Kit();
  kit.animated = true;
  build(kit);
  const out = new Set<number>();
  for (const g of Object.values(kit.bake())) {
    const a = g?.getAttribute("limb");
    for (let i = 0; a && i < a.count; i++) out.add(a.getX(i));
  }
  return out;
};

test("droids and beasts are built for their gaits: a BB's ball rolls, battle droids and beasts have legs that move, a droideka is one model that folds", () => {
  const spec = (kind: string, name: string, extra: Record<string, string> = {}) => figureSpec(kind, name, { looks: {}, ...extra });
  const bb = spec("droid", "BB-8");
  assert.equal(bb.gait, "roll");
  assert.equal(bb.ball, 0.2);
  assert.ok(limbsOf(bb.build).has(LIMB.roll), "the ball is its own limb");
  const b1 = spec("battledroid", "B1 battle droid");
  assert.equal(b1.gait, "walk");
  assert.ok([LIMB.legR, LIMB.legL].every((l) => limbsOf(b1.build).has(l)), "a battle droid's legs");
  assert.equal(spec("astromech", "R2 unit").gait, "glide", "an astromech glides, no bob");
  assert.equal(spec("droid", "Probe droid").gait, "hover");
  const deka = spec("droid", "Destroyer Droid");
  assert.equal(deka.form, "droideka");
  assert.equal(deka.gait, "droideka");
  assert.ok([LIMB.legR, LIMB.legL, LIMB.hindR, LIMB.shinR, LIMB.shinL, LIMB.shinHR].every((l) => limbsOf(deka.build).has(l)), "its three legs, each with a knee");
  assert.ok([LIMB.roll, LIMB.armR, LIMB.armL, LIMB.head].every((l) => limbsOf(deka.build).has(l)), "and the wheel, the arms and the head that fold into it, in the same model");
  const bantha = spec("beast", "Bantha", { size: "Huge" });
  assert.equal(bantha.gait, "quad");
  assert.ok([LIMB.legR, LIMB.legL, LIMB.hindR, LIMB.hindL, LIMB.tail].every((l) => limbsOf(bantha.build).has(l)), "four legs and a tail");
  assert.ok(bantha.fur && bantha.fur > 0, "a bantha is furry");
  assert.ok((bantha.seat ?? 0) > 0.6, "and can be sat on");
  assert.equal(spec("beast", "Acklay").gait, "quad", "an acklay walks on its four legs as a quadruped does");
  assert.equal(spec("beast", "Knobby White Spider").gait, "hexa");
  assert.equal(spec("beast", "Mynock").gait, "wings");
  assert.ok(limbsOf(spec("beast", "Mynock").build).has(LIMB.wingR));
  assert.equal(spec("beast", "Rancor").gait, "walk");
});

test("figures are dressed in the textured finishes: skin, a face, cloth, leather, armour plate, scales and fur", () => {
  const finishesOf = (build: (k: Kit) => void) => {
    const kit = new Kit();
    build(kit);
    return new Set(Object.keys(kit.bake()));
  };
  const person = finishesOf(figureSpec("person", "Merchant", { looks: {} }).build);
  for (const f of ["skin", "face", "fabric"]) assert.ok(person.has(f), `a merchant has ${f} (${[...person]})`);
  const trooper = finishesOf(figureSpec("trooper", "Stormtrooper", { looks: {} }).build);
  assert.ok(trooper.has("shell"), "a trooper's white armour is moulded plastoid in plates (2026-11-05)");
  const droid = finishesOf(figureSpec("battledroid", "B1 battle droid", { looks: {} }).build);
  // (panelled plating since 2026-10-30: seams, rivets and vents)
  assert.ok(droid.has("droid") && !droid.has("sheen"), "a droid's metal is plating");
  // a robe is woven coarse, an armour's undersuit is ribbed
  assert.ok(finishesOf(figureSpec("force", "Jedi Knight", { role: "jedi", looks: {} }).build).has("weave"), "a Jedi's robe is a weave");
  assert.ok(trooper.has("mesh"), "a trooper's undersuit is ribbed");
  assert.ok(finishesOf(figureSpec("beast", "Bantha", { looks: {} }).build).has("fur"), "a bantha's hide is fur");
  assert.ok(finishesOf(figureSpec("beast", "Dewback", { looks: {} }).build).has("scales"), "a dewback's is scales");
  // A furry person: drawn in fur
  const wookiee = figureSpec("person", "Wookiee Berserker", { species: "wookiee", looks: { wookiee: lookOf({ name: "Wookiee", distinctions: "Covered in fur", hairColorOptions: "Brown, black", skinColorOptions: "Gray", heightAverage: "7'0\"" } as never) } });
  assert.ok(finishesOf(wookiee.build).has("fur") && (wookiee.fur ?? 0) > 0);
  assert.ok(FINISHES.includes("fur"));
});

test("a limb material carries its own pose, the program is shared by the copies, and what the material did before is kept", () => {
  const a = limbMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const b = limbMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }));
  assert.notEqual(a.userData.pose, b.userData.pose);
  assert.equal(a.customProgramCacheKey!(), b.customProgramCacheKey!());
  pose([a], { phase: Math.PI / 2, amp: 1, speed: 2 });
  assert.ok(Math.abs(angleOf(a.userData.pose, LIMB.legR, "x")) > 0.5 && angleOf(b.userData.pose, LIMB.legR, "x") === 0);
  assert.equal(a.userData.pose.length, LIMBS * 4);
  const p = restPose();
  p.set([0, 0, Math.sin(0.2), Math.cos(0.2)], LIMB.wingR * 4);
  applyPose([b], p);
  assert.ok(Math.abs(angleOf(b.userData.pose, LIMB.wingR, "z") - 0.4) < 1e-6);
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>" };
  a.onBeforeCompile(shader as never, {} as never);
  assert.ok(shader.uniforms.uQ.value === a.userData.pose);
  assert.match(shader.vertexShader, /attribute float limb/);
  assert.ok(shader.vertexShader.includes(`uniform vec4 uQ[${LIMBS}]`));
  assert.ok(shader.uniforms.uP.value === a.userData.pivots);
  // (a limb is turned about its own joint and then about each joint it hangs from: a forearm with its upper arm and the chest)
  assert.match(shader.vertexShader, /lqParent/);
  assert.match(shader.vertexShader, /objectNormal = lqTurn/);
  // (and then the body's wave, which starts at the pose's last slot)
  assert.match(shader.vertexShader, /transformed = lqWavePoint\(uQ\[24\], transformed\)/);
  assert.match(shader.vertexShader, /objectNormal = lqWaveNormal\(uQ\[24\], objectNormal, position\.z\)/);
  const flat = limbMaterial(new THREE.MeshBasicMaterial());
  const s2 = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <begin_vertex>" };
  flat.onBeforeCompile(s2 as never, {} as never);
  assert.doesNotMatch(s2.vertexShader, /objectNormal/);
  // A surface's own program change runs first, and the copy is handed the maps that come later
  const base = new THREE.MeshPhongMaterial() as THREE.MeshPhongMaterial & { followers?: Set<THREE.Material> };
  base.followers = new Set();
  base.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n// parallax"); };
  const copy = limbMaterial(base);
  const s3 = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>" };
  copy.onBeforeCompile(s3 as never, {} as never);
  assert.match(s3.vertexShader, /parallax/);
  assert.ok(base.followers.has(copy));
  copy.dispose();
  assert.ok(!base.followers.has(copy), "a copy let go is let go");
});

// ---- Sitting, standing and playing at a table (2026-10-27) ----
import { seatedPose, shotPose, blendPose, easeSit, envelope, seatState, SIT_SECONDS, STAND_SECONDS, SIT_LEG } from "../../client/src/components/Map/interiors/limbs";

test("sitting down takes 0.7 s and standing up 0.55 s, easing between 0 and 1 and no further", () => {
  let a = 0;
  for (let i = 0; i < 100; i++) a = easeSit(a, true, SIT_SECONDS / 100);
  assert.ok(Math.abs(a - 1) < 1e-6);
  assert.equal(easeSit(1, true, 1), 1);
  let b = 1;
  for (let i = 0; i < 100; i++) b = easeSit(b, false, STAND_SECONDS / 100);
  assert.ok(Math.abs(b) < 1e-6);
  assert.equal(easeSit(0, false, 1), 0);
  assert.ok(easeSit(0.5, true, 0.1) > 0.5 && easeSit(0.5, false, 0.1) < 0.5);
});

test("seated: both legs forward about a quarter turn, the arms by the act; the gestures differ from the rest and from each other", () => {
  const rest = seatedPose("rest", 0);
  assert.ok(Math.abs(angleOf(rest, LIMB.legR, "x") - SIT_LEG) < 0.02 && Math.abs(angleOf(rest, LIMB.legL, "x") - SIT_LEG) < 0.02, "thighs forward");
  const hold = seatedPose("hold", 0);
  assert.ok(angleOf(hold, LIMB.armR, "x") < angleOf(rest, LIMB.armR, "x") - 0.3, "the hands come up before the chest to hold cards");
  // the dealing arm sweeps over time
  const swing = [0, 0.2, 0.4, 0.6].map((t) => angleOf(seatedPose("deal", t), LIMB.armR, "z"));
  assert.ok(Math.max(...swing) - Math.min(...swing) > 0.3);
  const shots = (["draw", "bet", "call", "fold", "think"] as const).map((s) => Array.from(shotPose(s)).join());
  assert.equal(new Set(shots).size, 5);
  assert.ok(angleOf(shotPose("call"), LIMB.armR, "x") < -2, "a hand raised to come down on the table");
});

test("blending moves each limb from one pose to the other by the share asked; a gesture's strength rises and falls over its second", () => {
  const a = seatedPose("rest", 0);
  const b = shotPose("call");
  assert.deepEqual(Array.from(blendPose(a, b, 0)).map((v) => Math.round(v * 1e5)), Array.from(a).map((v) => Math.round(v * 1e5)));
  assert.deepEqual(Array.from(blendPose(a, b, 1)).map((v) => Math.round(v * 1e5)), Array.from(b).map((v) => Math.round(v * 1e5)));
  const half = angleOf(blendPose(a, b, 0.5), LIMB.armR, "x");
  assert.ok(half < angleOf(a, LIMB.armR, "x") && half > angleOf(b, LIMB.armR, "x"));
  assert.equal(envelope(-0.1), 0);
  assert.equal(envelope(1.5), 0);
  assert.ok(envelope(0.55) > 0.95);
  assert.ok(envelope(0.1) < envelope(0.3) && envelope(1.0) < envelope(0.7));
  assert.deepEqual(seatState(), { sit: false, act: "rest", drop: 0.22, cards: 0 });
});

// ---- How a person moves and fights (2026-10-30) ----
import { humanPose, eased, easeMotion, motion, holdOf, saberStyleOf, strikeSeconds, kickOf, FORM_STYLE, SABER_STYLES } from "../../client/src/components/Map/interiors/limbs";
import { gunKick } from "../../shared/logic/shooter";
const LEGS = { hip: 0.56, knee: 0.31 };
const settle = (m: ReturnType<typeof motion>) => { const e = eased(); for (let i = 0; i < 120; i++) easeMotion(e, m, 1 / 30); return e; };
const quatOf = (p: Pose, limb: number) => new THREE.Quaternion(p[limb * 4], p[limb * 4 + 1], p[limb * 4 + 2], p[limb * 4 + 3]);

test("a person is built jointed: knees, elbows, a trunk, a neck and a wrist, each with its pivot kept for the joints it carries", () => {
  const spec = figureSpec("trooper", "Stormtrooper", { role: "trooper", looks: {} });
  const k = new Kit();
  k.animated = true;
  spec.build(k);
  for (const l of [LIMB.legR, LIMB.shinR, LIMB.armR, LIMB.foreR, LIMB.chest, LIMB.head, LIMB.weapon]) assert.ok(k.jointMask & (1 << l), `limb ${l}`);
  // the knee is below the hip, the elbow below the shoulder, the shoulder above the waist
  assert.ok(k.pivots[LIMB.shinR * 3 + 1] < k.pivots[LIMB.legR * 3 + 1]);
  assert.ok(k.pivots[LIMB.foreR * 3 + 1] < k.pivots[LIMB.armR * 3 + 1]);
  assert.ok(k.pivots[LIMB.armR * 3 + 1] > k.pivots[LIMB.chest * 3 + 1]);
  assert.equal(spec.hold, "rifle");
  const baked = k.bake();
  assert.ok(Object.values(baked).some((g) => g?.userData.pivots && g.userData.joints === k.jointMask));
});

test("crouched, the knees bend and the body is lowered; prone, it is tipped onto its front; in the air the legs tuck", () => {
  const out = restPose();
  const stand = humanPose(standing(), 0, motion(), settle(motion()), "none", "niman", 10, LEGS, out);
  assert.ok(stand.drop < 0.01 && stand.tip === 0);
  const crouch = humanPose(standing(), 0, motion({ posture: 1 }), settle(motion({ posture: 1 })), "none", "niman", 10, LEGS, out);
  assert.ok(crouch.drop > 0.1, `drop ${crouch.drop}`);
  assert.ok(angleOf(out, LIMB.shinR, "x") > 1);
  const prone = humanPose(standing(), 0, motion({ posture: 2 }), settle(motion({ posture: 2 })), "rifle", "niman", 10, LEGS, out);
  assert.ok(prone.tip > 0.95 && prone.drop < 0.01);
  humanPose(standing(), 0, motion({ air: true }), settle(motion({ air: true })), "none", "niman", 10, LEGS, out);
  assert.ok(angleOf(out, LIMB.legL, "x") < -0.8 && angleOf(out, LIMB.shinL, "x") > 0.8);
});

test("a running stride swings further and bends the knee more than a walk", () => {
  const out = restPose();
  const walk = { phase: Math.PI, amp: 1, speed: 3.5 };
  const run = { phase: Math.PI, amp: 1, speed: 7 };
  humanPose(walk, 0, motion(), eased(), "none", "niman", 10, LEGS, out);
  const kneeWalk = angleOf(out, LIMB.shinR, "x");
  humanPose(run, 0, motion(), eased(), "none", "niman", 10, LEGS, out);
  assert.ok(angleOf(out, LIMB.shinR, "x") > kneeWalk + 0.3);
});

test("a long gun is held in both hands: both arms turn alike, carried low and raised to aim; a shot kicks it up, harder for a heavier gun", () => {
  const out = restPose();
  const carried = motion();
  humanPose(standing(), 0, carried, settle(carried), "rifle", "niman", 10, LEGS, out);
  assert.ok(quatOf(out, LIMB.armR).angleTo(quatOf(out, LIMB.armL)) < 2e-3);
  const low = angleOf(out, LIMB.armR, "x");
  const ready = motion({ ready: true });
  humanPose(standing(), 0, ready, settle(ready), "rifle", "niman", 10, LEGS, out);
  const up = angleOf(out, LIMB.armR, "x");
  assert.ok(up < low - 0.5, `${up} ${low}`);
  const kicked = (kick: number) => { const m = motion({ ready: true, firedAt: 9.95, kick }); humanPose(standing(), 0, m, settle(m), "rifle", "niman", 10, LEGS, out); return angleOf(out, LIMB.armR, "x"); };
  assert.ok(kicked(0.9) < kicked(0.2) && kicked(0.2) < up);
  assert.ok(quatOf(out, LIMB.armR).angleTo(quatOf(out, LIMB.armL)) < 2e-3);
});

test("a saber strike moves the arms and the trunk, each style its own guard and strikes; a parry raises the blade", () => {
  const out = restPose();
  const guardOf = (style: (typeof SABER_STYLES)[number]) => { const m = motion({ ready: true }); humanPose(standing(), 0, m, settle(m), "saber", style, 10, LEGS, out); return Array.from(out); };
  const guards = SABER_STYLES.map(guardOf);
  // no two styles stand alike
  for (let i = 0; i < guards.length; i++) for (let j = i + 1; j < guards.length; j++) assert.ok(guards[i].some((v, n) => Math.abs(v - guards[j][n]) > 1e-3), `${SABER_STYLES[i]} ${SABER_STYLES[j]}`);
  const m = motion({ ready: true });
  const e = settle(m);
  humanPose(standing(), 0, m, e, "saber", "djemso", 10, LEGS, out);
  const rest = angleOf(out, LIMB.armR, "x");
  m.swingAt = 10 - strikeSeconds("saber", "djemso", 0) * 0.38;
  humanPose(standing(), 0, m, e, "saber", "djemso", 10, LEGS, out);
  assert.ok(angleOf(out, LIMB.armR, "x") < rest - 0.8, "the overhead cut's wind-up raises the arms");
  // both hands stay on the hilt in a two-handed style
  assert.ok(quatOf(out, LIMB.armR).angleTo(quatOf(out, LIMB.armL)) < 2e-3);
  const b = motion({ ready: true, blocking: true });
  humanPose(standing(), 0, b, settle(b), "saber", "niman", 10, LEGS, out);
  assert.ok(Math.abs(angleOf(out, LIMB.weapon, "z")) > 0.5);
});

test("the style comes from a form the character knows, else from who they are, the same each time", () => {
  assert.equal(saberStyleOf("Kira", ["Feat: Soresu Form"]), "soresu");
  assert.equal(saberStyleOf("Kira", ["Vaapad Form"]), "juyo");
  assert.equal(saberStyleOf("Darth Kira"), saberStyleOf("Darth Kira"));
  assert.ok(["djemso", "juyo", "shien", "jarkai"].includes(saberStyleOf("Sith Marauder")));
  for (const style of Object.values(FORM_STYLE)) assert.ok(SABER_STYLES.includes(style));
  assert.equal(holdOf("bowcaster"), "rifle");
  assert.equal(holdOf("saber2"), "saber");
  assert.equal(holdOf("tray"), "carry");
});

test("a gun kicks and spreads by its kind and the weight of its shot", () => {
  assert.ok(kickOf("Hold-out blaster") < kickOf("Blaster pistol"));
  assert.ok(kickOf("Blaster pistol") < kickOf("Blaster rifle"));
  assert.ok(kickOf("Blaster rifle") < kickOf("Heavy repeating blaster"));
  assert.ok(gunKick("Sniper rifle").steady < gunKick("Blaster rifle").steady && gunKick("Blaster rifle").steady < gunKick("Blaster pistol").steady);
  assert.ok(gunKick("Shotgun").steady > 1.5);
  assert.ok(kickOf("Blaster rifle", 14) > kickOf("Blaster rifle", 7));
});

test("the legs cycle at a walker's pace, not a blur: a walk on the map is about a stride a second, a run about two", () => {
  const cycles = (speed: number) => {
    let s = standing();
    for (let i = 0; i < 60; i++) s = advance(s, speed / 30, 1 / 30);
    const start = s.phase;
    for (let i = 0; i < 30; i++) s = advance(s, speed / 30, 1 / 30);
    return (s.phase - start) / (Math.PI * 2);
  };
  assert.ok(cycles(3.5) > 0.8 && cycles(3.5) < 1.3, `a walk strides ${cycles(3.5)} a second`);
  assert.ok(cycles(2.1) < cycles(3.5), "crouched is slower");
  assert.ok(cycles(7) <= 2.2 + 1e-6, "a run is capped");
});

test("a rider's errand: the ride, down, in, a while inside, out, the load on the beast, up, and the purchases ride with them", () => {
  const ride = 13;
  const at = (t: number) => errandAt(t, ride);
  assert.equal(at(0).phase, "ride");
  assert.ok(Math.abs(at(ride / ERRAND.pace / 2).along - ride / 2) < 1e-9);
  const order: string[] = [];
  for (let t = 0; t < errandLength(ride); t += 0.1) if (order[order.length - 1] !== at(t).phase) order.push(at(t).phase);
  assert.deepEqual(order, ["ride", "down", "in", "shop", "out", "load", "up"]);
  // they are never in the saddle and in the shop at once, and the beast stays where the ride ended
  assert.equal(at(ride / ERRAND.pace + 3).along, ride);
  assert.ok(carrying("ride", 0.1) && carrying("down", 0.5) && carrying("up", 0.5), "the load is on for the ride and while getting down and up");
  assert.ok(!carrying("in", 0.5) && !carrying("shop", 0.5) && !carrying("out", 0.5), "it is not on while they are in the shop");
  assert.ok(!carrying("load", 0.2) && carrying("load", 0.8), "it goes on during the loading");
});

import { standActPose, overlayAct } from "../../client/src/components/Map/interiors/limbs";
test("standing acts (2026-11-02): cheering throws both arms up and pumps them; talking moves one hand; only the arms and head are laid over", () => {
  const up = (p: Pose, limb: number) => new THREE.Vector3(0, -1, 0).applyQuaternion(new THREE.Quaternion(p[limb * 4], p[limb * 4 + 1], p[limb * 4 + 2], p[limb * 4 + 3])).y;
  const cheer = standActPose("cheer", 0.3);
  // (an arm hangs down at rest: y -1; raised over the head it points up)
  assert.ok(up(cheer, LIMB.armR) > 0.5 && up(cheer, LIMB.armL) > 0.5, "both arms up");
  assert.notDeepEqual([...standActPose("cheer", 0.3)], [...standActPose("cheer", 0.5)], "pumping");
  const talk = standActPose("talk", 1);
  assert.ok(up(talk, LIMB.armR) > up(talk, LIMB.armL), "one hand up as they speak");
  const walking = gaitPose("walk", { phase: 1, amp: 1, speed: 2 });
  const laid = overlayAct(new Float32Array(walking), cheer, 1);
  assert.deepEqual([...laid.slice(LIMB.legR * 4, LIMB.legR * 4 + 4)], [...walking.slice(LIMB.legR * 4, LIMB.legR * 4 + 4)], "the legs keep walking");
  assert.deepEqual([...laid.slice(LIMB.armR * 4, LIMB.armR * 4 + 4)].map((v) => +v.toFixed(5)), [...cheer.slice(LIMB.armR * 4, LIMB.armR * 4 + 4)].map((v) => +v.toFixed(5)));
});

// What the shader does to a point: turned about its limb's pivot, then about each joint it hangs from (interiors/limbs.ts limbMaterial)
function posed(p: THREE.Vector3, limb: number, pose: Pose, pivots: ArrayLike<number>, own: THREE.Vector3): THREE.Vector3 {
  const turn = (v: THREE.Vector3, l: number, about: THREE.Vector3) => v.sub(about).applyQuaternion(new THREE.Quaternion(pose[l * 4], pose[l * 4 + 1], pose[l * 4 + 2], pose[l * 4 + 3])).add(about);
  const v = p.clone();
  if (limb > 0) {
    turn(v, limb, own);
    let pa = PARENT[limb];
    for (let i = 0; i < 3 && pa >= 0; i++) { turn(v, pa, new THREE.Vector3(pivots[pa * 3], pivots[pa * 3 + 1], pivots[pa * 3 + 2])); pa = PARENT[pa]; }
  }
  return v;
}

test("a droideka's legs fold onto a wheel: each thigh along a radius, each plate an arc of the rim, the three plates making the whole circle; standing, they reach the ground", () => {
  const hub = new THREE.Vector3(...DEKA.hub);
  const pivots = new Float32Array(LIMBS * 3);
  for (const leg of DEKA_LEGS) {
    pivots.set(DEKA.hub, leg.thigh * 3);
    pivots.set(leg.knee, leg.shin * 3);
  }
  const folded = restPose();
  gaitPose("droideka", standing(), 0, folded, undefined, undefined, 1);
  const ends: THREE.Vector3[] = [];
  const starts: THREE.Vector3[] = [];
  for (const leg of DEKA_LEGS) {
    const knee = new THREE.Vector3(...leg.knee);
    const at = (pt: number[]) => posed(new THREE.Vector3(...pt), leg.shin, folded, pivots, knee);
    const arc = leg.arc.map(at);
    for (const p of arc) {
      assert.ok(Math.abs(p.distanceTo(hub) - DEKA.rim) < 1e-4, `on the rim: ${p.distanceTo(hub)}`);
      assert.ok(Math.abs(p.x - hub.x) < 1e-4, "in the wheel's plane");
    }
    // (the knee is where the thigh reaches: on the rim too)
    const kneeAt = posed(knee.clone(), leg.thigh, folded, pivots, hub);
    assert.ok(Math.abs(kneeAt.distanceTo(hub) - DEKA.rim) < 1e-4 && arc[0].distanceTo(kneeAt) < 1e-4, "the plate begins where the spoke ends");
    starts.push(arc[0]);
    ends.push(arc[arc.length - 1]);
  }
  // each plate ends where another begins: a closed ring
  for (const e of ends) assert.ok(starts.some((p) => p.distanceTo(e) < 1e-4), "no gap in the rim");
  // the thirds of the circle are different ones
  const angles = starts.map((p) => Math.round(((Math.atan2(p.y - hub.y, p.z - hub.z) * 180) / Math.PI + 360) % 360));
  assert.equal(new Set(angles).size, 3);
  // standing: the plates' ends are on the ground, the knees above them, and nothing is turned
  const stand = restPose();
  gaitPose("droideka", standing(), 0, stand);
  for (const leg of DEKA_LEGS) {
    const end = leg.arc[leg.arc.length - 1];
    assert.ok(end[1] > DEKA.tube * 0.9 && end[1] < 0.14, `a foot on the ground: ${end[1]}`);
    assert.ok(leg.knee[1] > end[1] + 0.3);
    assert.ok(turned(stand, leg.thigh) < 1e-9 && turned(stand, leg.shin) < 1e-9);
  }
  // halfway the parts are between: neither standing nor on the rim
  const half = restPose();
  gaitPose("droideka", standing(), 0, half, undefined, undefined, 0.5);
  assert.ok(turned(half, DEKA_LEGS[0].thigh) > 0.1 && turned(half, DEKA_LEGS[0].thigh) < turned(folded, DEKA_LEGS[0].thigh));
});

function turned(p: Pose, l: number) { return 2 * Math.acos(Math.min(1, Math.abs(p[l * 4 + 3]))); }

test("a knee hangs from its thigh, and bends as the leg swings through: a biped's, a quadruped's fore and hind legs, in the right pairs", () => {
  for (const [thigh, shin] of Object.entries(SHIN_OF)) assert.equal(PARENT[shin], Number(thigh), `the shin ${shin} hangs from the thigh ${thigh}`);
  const s = { phase: 0, amp: 1, speed: 3 };
  // a walker: the knee of the leg coming forward bends, the other hardly
  const w = gaitPose("walk", { ...s, phase: Math.PI });
  assert.ok(angleOf(w, LIMB.shinR, "x") > 0.4 && angleOf(w, LIMB.shinL, "x") < 0.2 && angleOf(w, LIMB.shinL, "x") > 0);
  const w2 = gaitPose("walk", { ...s, phase: 0 });
  assert.ok(angleOf(w2, LIMB.shinL, "x") > 0.4 && angleOf(w2, LIMB.shinR, "x") < 0.2);
  // a quadruped: the diagonal pairs bend together
  const q = gaitPose("quad", { ...s, phase: Math.PI });
  assert.ok(angleOf(q, LIMB.shinR, "x") > 0.4 && Math.abs(angleOf(q, LIMB.shinR, "x") - angleOf(q, LIMB.shinHL, "x")) < 1e-6);
  assert.ok(angleOf(q, LIMB.shinL, "x") < 0.2 && Math.abs(angleOf(q, LIMB.shinL, "x") - angleOf(q, LIMB.shinHR, "x")) < 1e-6);
  // standing still: no bend at all
  const still = gaitPose("quad", standing());
  for (const l of [LIMB.shinR, LIMB.shinL, LIMB.shinHR, LIMB.shinHL]) assert.equal(angleOf(still, l, "x"), 0);
});

// Turning (2026-11-29, the user: "We need to enhance turning animations for monsters/creatures"): rate-limited and eased, slower the bigger the body,
// the head and forequarters leading, the feet stepping
const turnAbout = (metres: number, from = 0, to = Math.PI * 0.999) => {
  const style = turnStyleOf(metres);
  let t: Turning = { yaw: from, rate: 0 };
  let time = 0;
  let most = 0;
  let pastOnce = false;
  let last = 0;
  const dt = 1 / 60;
  for (let i = 0; i < 6000 && (Math.abs(wrapYaw(to - t.yaw)) > 1e-4 || Math.abs(t.rate) > 1e-6); i++) {
    const was = t;
    t = turnStep(t, to, dt, style);
    time += dt;
    most = Math.max(most, Math.abs(t.rate));
    // (the change of speed each frame is within the acceleration, braking a little harder)
    assert.ok(Math.abs(t.rate - was.rate) <= style.accel * dt * 1.6 + 1e-9 || t.rate === 0, `${metres} m: the turn sped up by ${(t.rate - was.rate).toFixed(3)} in a frame`);
    // (never past the heading: the way still to go keeps its sign)
    const left = wrapYaw(to - t.yaw);
    if (Math.abs(left) > 1e-6 && Math.sign(left) !== Math.sign(wrapYaw(to - from))) pastOnce = true;
    last = left;
  }
  return { time, most, style, pastOnce, last };
};

test("a creature turns as a body does: it gathers speed and brakes onto the heading, never past it, and a bigger one turns slower", () => {
  const person = turnAbout(1.8);
  assert.ok(!person.pastOnce, "it swung past the heading");
  assert.ok(Math.abs(person.last) < 1e-3, "it did not come round");
  assert.ok(person.most <= person.style.rate + 1e-9, "faster than its top rate");
  assert.ok(Math.abs(person.style.rate - TURN_RATE) < 1e-9, "a person's size turns at the top rate");
  // (about half a second to a second to turn right about at a person's size; never at once)
  assert.ok(person.time > 0.45 && person.time < 1.2, `a person turns about in ${person.time.toFixed(2)} s`);
  const sizes = [0.45, 1, 1.8, 2.5, 5, 9, 14];
  const times = sizes.map((m) => turnAbout(m).time);
  for (let i = 1; i < sizes.length; i++) assert.ok(times[i] >= times[i - 1] - 1e-9, `${sizes[i]} m turns about in ${times[i].toFixed(2)} s, quicker than ${sizes[i - 1]} m in ${times[i - 1].toFixed(2)} s`);
  // (a rancor, 5 m, takes over a second; a gargantuan beast a couple of seconds)
  assert.ok(times[4] > 1.1, `a rancor turns about in ${times[4].toFixed(2)} s`);
  assert.ok(times[6] > 2, `a gargantuan beast turns about in ${times[6].toFixed(2)} s`);
  // it turns the short way, across the line where the yaw wraps
  let t: Turning = { yaw: Math.PI - 0.2, rate: 0 };
  for (let i = 0; i < 300; i++) t = turnStep(t, -Math.PI + 0.2, 1 / 60, turnStyleOf(1.8));
  assert.ok(Math.abs(wrapYaw(t.yaw - (-Math.PI + 0.2))) < 1e-3, "it did not take the short way");
  // a turning body given the other way slows first, then turns back
  let u: Turning = { yaw: 0, rate: 4 };
  const rates: number[] = [];
  for (let i = 0; i < 120; i++) { u = turnStep(u, -1, 1 / 60, turnStyleOf(2.5)); rates.push(u.rate); }
  assert.ok(rates[0] < 4 && rates[0] > 0, "it did not slow before turning back");
  assert.ok(Math.abs(wrapYaw(u.yaw + 1)) < 1e-3, "it did not come back round");
});

test("a creature walks on at its pace only while it faces its way: it steps round on the spot first", () => {
  assert.equal(turnPace({ yaw: 0, rate: 0 }, 0.2), 1);
  assert.equal(turnPace({ yaw: 0, rate: 0 }, Math.PI), 0);
  assert.equal(turnPace({ yaw: 0, rate: 0 }, -1.8), 0);
  const mid = turnPace({ yaw: 0, rate: 0 }, 1);
  assert.ok(mid > 0 && mid < 1, `${mid}`);
  // (it eases: less the further it faces away)
  assert.ok(turnPace({ yaw: 0, rate: 0 }, 0.8) > turnPace({ yaw: 0, rate: 0 }, 1.2));
});

test("turning, the head and forequarters lead and the tail swings out; a flier banks into the turn; the feet step on the spot", () => {
  const p = gaitPose("quad", standing(), 0, restPose());
  const before = { chest: angleOf(p, LIMB.chest, "y"), head: angleOf(p, LIMB.head, "y"), tail: angleOf(p, LIMB.tail, "y") };
  turnLead(p, "quad", 1);
  assert.ok(angleOf(p, LIMB.chest, "y") - before.chest > 0.2, "the chest did not lead");
  assert.ok(angleOf(p, LIMB.head, "y") - before.head > 0.3, "the head did not lead");
  assert.ok(angleOf(p, LIMB.tail, "y") - before.tail < -0.2, "the tail did not swing out");
  const q = gaitPose("quad", standing(), 0, restPose());
  turnLead(q, "quad", -0.5);
  assert.ok(angleOf(q, LIMB.head, "y") < 0, "turning the other way, the head leads that way");
  // a flier turning left (the way rotation.y grows) leans left: a negative roll for a figure facing +z; one that walks hardly leans
  assert.ok(turnBank("wings", 1) < -0.3);
  assert.ok(Math.abs(turnBank("quad", 1)) < 0.05);
  // a turn on the spot steps the feet: the stride's swing rises as the ground the feet cover round the body adds to the walk
  const style = turnStyleOf(2.5, 0.6);
  let s = standing();
  let t: Turning = { yaw: 0, rate: 0 };
  for (let i = 0; i < 40; i++) {
    t = turnStep(t, Math.PI, 1 / 60, style);
    s = advance(s, Math.abs(t.rate) * (1 / 60) * style.reach, 1 / 60, 0.8);
  }
  assert.ok(s.amp > 0.3, `the feet did not step (swing ${s.amp.toFixed(2)})`);
  assert.ok(Math.abs(s.phase) > 0.3, "the stride did not go round");
});

// ---- Thrown weapons (2026-11-30, the user: "None of the thrown weapons are drawn in hand ... bolas and net should trap the defender") ----
import { posedPoint, boundFall, BOUND } from "../../client/src/components/Map/interiors/limbs";

test("a point of a posed figure is where the limb shaders put it: turned about its own limb's pivot, then about each joint it hangs from", () => {
  // (an upper arm raised and turned out at the shoulder, the forearm bent at the elbow: the hand where three's own turns put it)
  const pose = restPose();
  const qa = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.8, 0, 0.2));
  const qf = new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.1, 0, 0));
  pose.set([qa.x, qa.y, qa.z, qa.w], LIMB.armR * 4);
  pose.set([qf.x, qf.y, qf.z, qf.w], LIMB.foreR * 4);
  const pv = new Float32Array(LIMBS * 3);
  const shoulder = new THREE.Vector3(-0.19, 0.9, 0);
  const elbow = new THREE.Vector3(-0.24, 0.62, 0.02);
  const hand = new THREE.Vector3(-0.25, 0.4, 0.08);
  pv.set(shoulder.toArray(), LIMB.armR * 3);
  pv.set(elbow.toArray(), LIMB.foreR * 3);
  const want = hand.clone().sub(elbow).applyQuaternion(qf).add(elbow).sub(shoulder).applyQuaternion(qa).add(shoulder);
  assert.ok(posedPoint(pose, pv, LIMB.foreR, [hand.x, hand.y, hand.z]).distanceTo(want) < 1e-6);
});

test("a thrown weapon is held to be thrown, and once thrown the hand is empty: the weapon's limb is folded flat and nothing of it is drawn", () => {
  assert.equal(holdOf("throw"), "throw");
  const out = restPose();
  humanPose(standing(), 0, motion({ ready: true, empty: true }), settle(motion({ ready: true })), "throw", "niman", 10, LEGS, out);
  const only = restPose();
  only.set(out.slice(LIMB.weapon * 4, LIMB.weapon * 4 + 4), LIMB.weapon * 4);
  const pv = new Float32Array(LIMBS * 3);
  pv.set([-0.2, 0.9, 0.2], LIMB.weapon * 3);
  for (const p of [[-0.1, 1.2, 0.5], [-0.3, 0.7, 0.1]] as const) {
    const v = posedPoint(only, pv, LIMB.weapon, p);
    assert.ok(Math.abs(v.y - 0.9) < 1e-6 && Math.abs(v.z - 0.2) < 1e-6, "every point on the one line through the hand: no area, nothing drawn");
  }
  // (in the hand again, it is turned as anything held is: a turn of length one)
  humanPose(standing(), 0, motion({ ready: true }), settle(motion({ ready: true })), "throw", "niman", 10, LEGS, out);
  assert.ok(Math.abs(Math.hypot(...Array.from(out.slice(LIMB.weapon * 4, LIMB.weapon * 4 + 4))) - 1) < 1e-6);
});

test("each thrown weapon is thrown its own way: a bolas whirled overhead, a net swung up from the hip, a chakram from across the chest", () => {
  const at = (throwing: "twirl" | "cast" | "disc", u: number) => {
    const out = restPose();
    humanPose(standing(), 0, motion({ ready: true, act: "throw", actAt: 10, actFor: 0.6, throwing }), settle(motion({ ready: true })), "throw", "niman", 10 + u, LEGS, out);
    return out;
  };
  assert.ok(angleOf(at("twirl", 0.3), LIMB.armR, "x") < -2.5, "the arm up over the head");
  assert.ok(angleOf(at("cast", 0.3), LIMB.armR, "x") > 0, "the hands down and back at the hip");
  assert.ok(angleOf(at("disc", 0.3), LIMB.armR, "z") > 0.5, "the arm drawn across the chest");
  // (the bolas turns in the hand as it is whirled)
  const spun = (u: number) => Array.from(at("twirl", u).slice(LIMB.weapon * 4, LIMB.weapon * 4 + 4));
  assert.notDeepEqual(spun(0.2), spun(0.35));
});

test("one caught by a net or a bolas goes down, the fall gathering speed, struggles on the ground, and gets up once freed: on its front, the legs bound, for a bolas, on its back for a net", () => {
  const b = { at: 10, how: "legs" as const, until: 13 };
  assert.equal(boundFall(b, 9.9).k, 0);
  const early = boundFall(b, 10 + BOUND.fall * 0.25).k;
  const mid = boundFall(b, 10 + BOUND.fall * 0.5).k;
  assert.ok(early < 0.1 && mid > 2 * early && mid < 0.5, "slow at first, then faster (it falls)");
  assert.deepEqual(boundFall(b, 11.5), { k: 1, phase: "down" });
  assert.equal(boundFall(b, 13 + BOUND.rise / 2).phase, "rising");
  assert.ok(boundFall(b, 13 + BOUND.rise / 2).k > 0);
  assert.equal(boundFall(b, 13 + BOUND.rise + 0.01).k, 0);
  const out = restPose();
  assert.equal(humanPose(standing(), 0, motion({ bound: b }), settle(motion()), "none", "niman", 11.5, LEGS, out).tip, 1);
  assert.ok(angleOf(out, LIMB.legR, "z") > 0 && angleOf(out, LIMB.legL, "z") < 0, "the legs drawn together");
  assert.equal(humanPose(standing(), 0, motion({ bound: { ...b, how: "body" } }), settle(motion()), "none", "niman", 11.5, LEGS, out).tip, -1);
  assert.equal(humanPose(standing(), 0, motion({ bound: b }), settle(motion()), "none", "niman", 13 + BOUND.rise + 0.5, LEGS, out).tip, 0);
});

test("a blast throws one back a step, crouched, the arms up before the face; then it recovers", () => {
  const out = restPose();
  const hit = humanPose(standing(), 0, motion({ blastAt: 10 }), settle(motion()), "none", "niman", 10.3, LEGS, out);
  assert.ok(hit.step < -0.1, "thrown back");
  assert.ok(angleOf(out, LIMB.armR, "x") < -0.8 && angleOf(out, LIMB.armL, "x") < -0.8, "the arms up");
  assert.ok(Math.abs(humanPose(standing(), 0, motion({ blastAt: 10 }), settle(motion()), "none", "niman", 11.5, LEGS, out).step) < 1e-6);
});

// ---- Reaching, and a bow drawn and loosed (2026-12-03, the user: "try to remember how human limbs move"; "a 'knock, draw and loose' animation") ----
import { twoBone, bowDraw, BOW_CYCLE } from "../../client/src/components/Map/interiors/limbs";

test("an arm reaches a point with its hand, the elbow bending only about its hinge and pointing the way an elbow goes, never past the arm's length", () => {
  const S = new THREE.Vector3(-0.19, 0.9, 0), E = new THREE.Vector3(-0.24, 0.72, 0.03), H = new THREE.Vector3(-0.22, 0.53, 0.1);
  const handOf = (u: THREE.Quaternion, l: THREE.Quaternion) => H.clone().sub(E).applyQuaternion(l).add(E).sub(S).applyQuaternion(u).add(S);
  const elbowOf = (u: THREE.Quaternion) => E.clone().sub(S).applyQuaternion(u).add(S);
  for (const [T, pole] of [[new THREE.Vector3(0.05, 1.05, 0.12), new THREE.Vector3(-1, 0.2, -0.8)], [new THREE.Vector3(-0.3, 0.75, 0.25), new THREE.Vector3(0, -1, -0.5)]] as const) {
    const [u, l] = twoBone(S, E, H, T, pole);
    assert.ok(handOf(u, l).distanceTo(T) < 1e-6, "the hand where it reaches");
    assert.ok(Math.abs(elbowOf(u).distanceTo(S) - E.distanceTo(S)) < 1e-9, "the upper arm its own length");
    const axis = T.clone().sub(S).normalize();
    const out = elbowOf(u).sub(S); out.addScaledVector(axis, -out.dot(axis));
    const p = pole.clone().addScaledVector(axis, -pole.dot(axis));
    assert.ok(out.dot(p) > 0, "the elbow toward its pole");
  }
  // (too far: the arm straight toward it, no longer)
  const [u, l] = twoBone(S, E, H, new THREE.Vector3(1.5, 0.9, 0), new THREE.Vector3(0, -1, 0));
  const reach = E.distanceTo(S) + H.distanceTo(E);
  assert.ok(Math.abs(handOf(u, l).distanceTo(S) - reach) < reach * 0.002, "straight out");
});

test("a bow is held drawn, loosed at the shot, and drawn again: the hand to the quiver, an arrow nocked, the string drawn back to the anchor", () => {
  assert.deepEqual(bowDraw({ firedAt: 0, ready: true }, 1, 5), { phase: "drawn", k: 1, draw: 1, nocked: true });
  assert.equal(bowDraw({ firedAt: 0, ready: false }, 0, 5).phase, "carried");
  const at = (t: number) => bowDraw({ firedAt: 10, ready: true }, 1, 10 + t);
  assert.deepEqual([at(0.01).phase, at(0.01).nocked, at(0.01).draw], ["loose", false, 0], "the string straight, the arrow gone");
  assert.equal(at((BOW_CYCLE.loose + BOW_CYCLE.quiver) / 2).phase, "quiver");
  assert.deepEqual([at((BOW_CYCLE.quiver + BOW_CYCLE.nock) / 2).phase, at((BOW_CYCLE.quiver + BOW_CYCLE.nock) / 2).nocked], ["nock", true]);
  const drawing = [0.1, 0.5, 0.9].map((k) => at(BOW_CYCLE.nock + k * (BOW_CYCLE.drawn - BOW_CYCLE.nock)).draw);
  assert.ok(drawing[0] < drawing[1] && drawing[1] < drawing[2] && drawing[2] < 1, "drawn back by degrees");
  assert.equal(at(BOW_CYCLE.drawn + 0.01).phase, "drawn");
});

// ---- Aiming (2026-12-03, the user: "The muzzle of weapons SHOULD be facing the EXACT aim direction ... The arms should move first but for large aim
// adjustments ... should move the character's body") ----
import { aimStep, AIM_LIMIT, type AimState } from "../../client/src/components/Map/interiors/limbs";

test("a gun is brought onto its mark: the arms and shoulders first, and for a big turn the body comes round after them while the aim stays on", () => {
  // (a gun held level ahead, turned by the aim's turns and the body's: up about -x, across and the body's about y)
  const barrel = (a: AimState) => new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(-1, 0, 0), a.up).applyAxisAngle(new THREE.Vector3(0, 1, 0), a.across + a.body);
  const run = (mark: THREE.Vector3, seconds: number) => {
    let a: AimState = { across: 0, up: 0, body: 0 };
    let worst = 0;
    for (let i = 0; i < seconds * 60; i++) {
      // (in the figure's own frame: the body's turn carries the mark round the other way)
      const local = mark.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -a.body);
      const grip = new THREE.Vector3(0, 1.2, 0);
      const muzzle = grip.clone().add(barrel({ ...a, body: 0 }).multiplyScalar(0.5));
      a = aimStep(a, grip, muzzle, local, 1 / 60);
      if (i > seconds * 60 - 10) worst = Math.max(worst, barrel(a).angleTo(mark.clone().sub(new THREE.Vector3(0, 1.2, 0).add(barrel(a).multiplyScalar(0.5)))));
    }
    return { a, worst };
  };
  // (a small turn: the arms and shoulders, the body hardly)
  const small = run(new THREE.Vector3(0.6, 1.6, 4), 1.5);
  assert.ok(small.worst < 0.01, `on the mark (${small.worst})`);
  assert.ok(Math.abs(small.a.body) < 0.02 && small.a.up > 0, "the arms raised, the body not turned");
  // (a big one, well to the side: the body comes round, the shoulders back to an easy turn, and the aim still on it)
  const big = run(new THREE.Vector3(4, 1.2, 1), 4);
  assert.ok(big.worst < 0.01, `on the mark (${big.worst})`);
  assert.ok(big.a.body > 0.8 && Math.abs(big.a.across) <= AIM_LIMIT.across + 1e-9, "the body turned to it");
});

// ---- A gun held by its sights (2026-12-03, the user: "we should have front and rear sights on these weapons such that these align with the characters aim
// so the barrel points correctly at the target") ----
import { gunArms, ADS_RELIEF, ADS_RIFLE, HAND_HOLLOW, GAZE } from "../../client/src/components/Map/interiors/limbs";

test("down the sights a gun's sight line runs from the eye (where the head has brought it) to the mark, the rear sight a hand's breadth before it, the right hand on the grip", () => {
  const pv = new Float32Array(LIMBS * 3);
  const put = (l: number, p: [number, number, number]) => pv.set(p, l * 3);
  put(LIMB.legR, [-0.09, 0.56, 0]); put(LIMB.chest, [0, 0.6, 0]); put(LIMB.head, [0, 1.0, 0]);
  put(LIMB.armR, [-0.19, 0.9, 0]); put(LIMB.foreR, [-0.24, 0.72, 0.03]); put(LIMB.weapon, [-0.22, 0.53, 0.1]);
  put(LIMB.armL, [0.19, 0.9, 0]); put(LIMB.foreL, [0.24, 0.72, 0.03]);
  // (a rifle hanging in the right hand as built: its sight line along +z, 0.11 over the grip, the stock 0.15 behind)
  const gun = { eye: [-0.22, 0.64, 0.0] as const, axis: [-0.22, 0.64, 0.1] as const, up: [-0.22, 0.69, 0.0] as const, butt: [-0.22, 0.6, -0.15] as const, offHand: [-0.22, 0.58, 0.3] as const };
  const eye: [number, number, number] = [-0.04, 1.12, 0.09];
  const mark = new THREE.Vector3(0.6, 1.2, 8);
  for (const hold of ["rifle", "pistol"] as const) {
    const pose = restPose();
    gunArms(pose, pv, gun, eye, [0.25, 0.53, 0.1], hold, mark, 1, 1, { firedAt: 0, kick: 0 }, 10);
    const at = (p: readonly [number, number, number]) => posedPoint(pose, pv, LIMB.weapon, p);
    const [e, a] = [at(gun.eye), at(gun.axis)];
    const line = a.clone().sub(e).normalize();
    const eyeNow = posedPoint(pose, pv, LIMB.head, eye);
    assert.ok(eyeNow.distanceTo(new THREE.Vector3(...eye)) > 0.01, `${hold}: the head is bowed to the gun`);
    const toMark = mark.clone().sub(eyeNow).normalize();
    assert.ok(line.angleTo(toMark) < 1e-3, `${hold}: the sights on the line from the eye to the mark (${line.angleTo(toMark)})`);
    const relief = e.distanceTo(eyeNow);
    if (hold === "rifle") assert.ok(relief > ADS_RIFLE.relief[0] - 1e-6 && relief < ADS_RIFLE.relief[1] + 1e-6, `a rifle's rear sight a hand's breadth before the eye (${relief})`);
    else assert.ok(relief > 0.12 && relief < ADS_RELIEF.pistol + 1e-3, `a pistol held out, as far as the arm reaches (${relief})`);
    // (the right hand is the weapon's pivot: where the hand is, the grip is)
    const hand = posedPoint(pose, pv, LIMB.foreR, [-0.22, 0.53, 0.1]);
    const grip = at([-0.22, 0.53, 0.1]);
    assert.ok(hand.distanceTo(grip) < 1e-6, `${hold}: the grip in the hand`);
  }
});

// (2026-12-03, the user: "Currently the weapon is held right up to the character's face and the stock clips into the character's head, this is WRONG!"; 2026-12-04:
// "shorten the neck so the butt sits in the pocket", "the barrel clips straight through the palm of the hand", "currently the character is looking down")
test("a person aiming a blaster rifle, carbine or sniper rifle down its sights keeps the butt in the shoulder and brings the head down to the stock: no part of the gun is in the head, the handguard lies in the left hand, the eyes look along the sights", async () => {
  const fs = await import("node:fs"), path = await import("node:path");
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const { piecesOf, partsOf, setGunParts, setFaceParts, setBodyParts } = await import("../../client/src/components/Map/interiors/body");
  const { gunGeometry } = await import("../../client/src/components/Map/interiors/weapons");
  const { wantsOf } = await import("../../client/src/components/Map/interiors/gear");
  const dir = path.resolve(import.meta.dirname, "../../client/public/figures");
  const piecesFrom = (name: string): Promise<ReturnType<typeof piecesOf>> => {
    const buf = fs.readFileSync(path.join(dir, name));
    return new Promise((resolve, reject) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "", (g) => resolve(piecesOf(g.scene)), reject));
  };
  const guns = await piecesFrom("weapons.glb");
  setGunParts(guns);
  setFaceParts(await piecesFrom("head.glb"));
  setBodyParts(await new Promise<ReturnType<typeof partsOf>>((resolve, reject) => { const buf = fs.readFileSync(path.join(dir, "body.glb")); new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "", (g) => resolve(partsOf(g.scene)), reject); }));
  try {
    for (const weapon of ["Blaster rifle", "Blaster carbine", "Sniper rifle"]) {
      const want = wantsOf("rifle", { weapons: [{ name: weapon, equipmentCategory: "Weapon", weaponClassification: "MartialBlaster" }], carried: [] } as never).find((w) => w.slot === "weapon")!;
      const geometry = gunGeometry(guns, want.model.slice(4), want.optic)!;
      const spec = figureSpec("person", "Kel Marksman", { role: "citizen", looks: {}, wield: "rifle", attach: [{ id: want.model, slot: "weapon", scale: want.scale, grip: want.grip, offHand: want.offHand, muzzle: want.muzzle, eye: want.eye, name: want.name, geometry } as never] });
      const k = new Kit();
      k.animated = true;
      spec.build(k);
      const pv = k.pivots, marks = k.marks as Record<string, { at: [number, number, number] }>;
      const m = motion({ ready: true });
      const p = restPose();
      humanPose(standing(), 0, m, settle(m), "rifle", "niman", 10, { hip: pv[LIMB.legR * 3 + 1], knee: pv[LIMB.shinR * 3 + 1] }, p);
      const mark = new THREE.Vector3(0.3, 1.3, 8);
      gunArms(p, pv, { eye: marks.gunEye.at, axis: marks.gunAxis.at, up: marks.gunUp.at, butt: marks.gunButt.at, offHand: marks.gunOffHand?.at }, marks.eyeR.at, marks.handL.at, "rifle", mark, 1, 1, { firedAt: 0, kick: 0 }, 10);
      // the sights on the mark from the eye
      const eye = posedPoint(p, pv, LIMB.head, marks.eyeR.at);
      const [e, a] = [posedPoint(p, pv, LIMB.weapon, marks.gunEye.at), posedPoint(p, pv, LIMB.weapon, marks.gunAxis.at)];
      assert.ok(a.clone().sub(e).angleTo(mark.clone().sub(eye)) < 2e-3, `${weapon}: down the sights`);
      // the butt pressed into the pocket of the shoulder (within a centimetre: the head reaches the sight line down on its neck), well below the eye
      const sc = pv[LIMB.legR * 3 + 1] / 0.56;
      const pocket = new THREE.Vector3(pv[LIMB.armR * 3], pv[LIMB.armR * 3 + 1], pv[LIMB.armR * 3 + 2]).add(new THREE.Vector3(...ADS_RIFLE.pocket).multiplyScalar(sc));
      const butt = posedPoint(p, pv, LIMB.weapon, marks.gunButt.at);
      const missed = butt.distanceTo(posedPoint(p, pv, LIMB.chest, [pocket.x, pocket.y, pocket.z]));
      assert.ok(missed < 0.015 * sc, `${weapon}: the butt in the shoulder (${missed.toFixed(3)} from the pocket)`);
      assert.ok(eye.y - butt.y > 0.05 * sc, `${weapon}: the butt well below the eye, not up at the face (${(eye.y - butt.y).toFixed(3)})`);
      // no vertex of the gun under the skin of the head by more than a few millimetres (the cheek pressed to the stock): each against the head's surface
      // nearest it, in the head's own frame (the turns of the trunk, then of the head, undone)
      const Q = (l: number) => new THREE.Quaternion(p[l * 4], p[l * 4 + 1], p[l * 4 + 2], p[l * 4 + 3]);
      const pivot = (l: number) => new THREE.Vector3(pv[l * 3], pv[l * 3 + 1], pv[l * 3 + 2]);
      const toHead = (v: THREE.Vector3) => {
        for (const l of [LIMB.roll, LIMB.chest, LIMB.neck, LIMB.head]) v.sub(pivot(l)).applyQuaternion(Q(l).invert()).add(pivot(l));
        return v;
      };
      const skin: THREE.Vector3[] = [], normal: THREE.Vector3[] = [], gunAt: THREE.Vector3[] = [];
      for (const part of k.parts) {
        const pos = part.geo.attributes.position as THREE.BufferAttribute, limb = part.geo.attributes.limb as THREE.BufferAttribute, nor = part.geo.attributes.normal as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const l = Math.round(limb.getX(i));
          if (l === LIMB.head && part.finish === "head") { skin.push(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i))); normal.push(new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i))); }
          if (l === LIMB.weapon) gunAt.push(toHead(posedPoint(p, pv, l, [pos.getX(i), pos.getY(i), pos.getZ(i)])));
        }
      }
      assert.ok(skin.length > 500, "the sculpted head");
      let deepest = 0;
      for (const v of gunAt) {
        let near = 0, best = Infinity;
        for (let i = 0; i < skin.length; i++) { const d = skin[i].distanceToSquared(v); if (d < best) { best = d; near = i; } }
        if (best < 0.05 * 0.05) deepest = Math.max(deepest, -v.clone().sub(skin[near]).dot(normal[near]));
      }
      assert.ok(deepest < 0.008 * sc, `${weapon}: the gun stays out of the head (${deepest.toFixed(4)} under the skin at most)`);
      // the handguard lies in the left hand: in the hollow of its fingers, across the palm, which faces it from under the gun (not through the palm)
      const zG = a.clone().sub(e).normalize(), yG = posedPoint(p, pv, LIMB.weapon, marks.gunUp.at).sub(e).normalize();
      const [E, H] = [new THREE.Vector3(pv[LIMB.foreL * 3], pv[LIMB.foreL * 3 + 1], pv[LIMB.foreL * 3 + 2]), new THREE.Vector3(...marks.handL.at)];
      const palm0 = new THREE.Vector3(-1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), H.clone().sub(E).normalize()));
      const [Ep, Hp] = [posedPoint(p, pv, LIMB.foreL, E.toArray() as [number, number, number]), posedPoint(p, pv, LIMB.foreL, H.toArray() as [number, number, number])];
      const palm = posedPoint(p, pv, LIMB.foreL, H.clone().add(palm0).toArray() as [number, number, number]).sub(Hp);
      const hollow = Hp.clone().addScaledVector(Hp.clone().sub(Ep).normalize(), HAND_HOLLOW.along * sc).addScaledVector(palm, HAND_HOLLOW.in * sc);
      const guard = posedPoint(p, pv, LIMB.weapon, marks.gunOffHand!.at).addScaledVector(yG, HAND_HOLLOW.r * sc);
      assert.ok(hollow.distanceTo(guard) < 0.004 * sc, `${weapon}: the handguard in the hollow of the left hand (${hollow.distanceTo(guard).toFixed(4)} from it)`);
      assert.ok(palm.dot(yG) > 0.5 && Math.abs(palm.dot(zG)) < 0.05, `${weapon}: the palm up under the handguard, the gun across it (${palm.dot(yG).toFixed(2)}, ${palm.dot(zG).toFixed(2)})`);
      // the head stays upright on its neck (2026-12-04, the user: "The head is almost completely off the neck"): the neck leans little from the trunk,
      // the head turns little on the top of the neck, and it is canted no more than a soldier's on the range
      const turnOf = (q: THREE.Quaternion) => 2 * Math.acos(Math.min(1, Math.abs(q.w)));
      assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(Q(LIMB.neck)).angleTo(new THREE.Vector3(0, 1, 0)) < 0.35, `${weapon}: the neck leans little`);
      assert.ok(turnOf(Q(LIMB.head)) < 0.35, `${weapon}: the head turns little on its neck (${turnOf(Q(LIMB.head)).toFixed(2)})`);
      // the face is bowed less than a third of a right angle (the head turned a little to the left, which lifts it), and the eyes look along the sights
      const face = new THREE.Vector3(0, 0, 1).applyQuaternion(Q(LIMB.roll).multiply(Q(LIMB.chest)).multiply(Q(LIMB.neck)).multiply(Q(LIMB.head)));
      assert.ok(face.y > -Math.sin(Math.PI / 6), `${weapon}: the face not bowed to the ground (${(Math.asin(face.y) * 180 / Math.PI).toFixed(1)} degrees)`);
      const gaze = new THREE.Vector3(0, 0, 1).applyQuaternion(Q(LIMB.roll).multiply(Q(LIMB.chest)).multiply(Q(LIMB.neck)).multiply(Q(LIMB.head)).multiply(Q(LIMB.gazeR)));
      assert.ok(gaze.angleTo(zG) < face.angleTo(zG) - GAZE.up * 0.8, `${weapon}: the eyes turned up along the sights (${(gaze.angleTo(zG) * 180 / Math.PI).toFixed(1)} degrees off them, the face ${(face.angleTo(zG) * 180 / Math.PI).toFixed(1)})`);
    }
  } finally {
    setGunParts(null);
    setFaceParts(null);
    setBodyParts(null);
  }
});

// ---- A power cast, each kind its own gesture (2026-12-11; the to-do: "casting poses per power kind") ----
import { castKindOf, castLineOf, type CastKind } from "../../client/src/components/Map/interiors/limbs";

test("a power's gesture is chosen from what it does, its damage type and its name", () => {
  const of = (name: string, extra: Record<string, string> = {}) => castKindOf({ name, ...extra });
  assert.equal(of("Force Push", { kind: "push" }), "push");
  assert.equal(of("Repulse"), "push");
  assert.equal(of("Force Pull", { kind: "pull" }), "pull");
  assert.equal(of("Force Lightning", { type: "lightning" }), "lightning");
  assert.equal(of("Force Storm"), "lightning");
  assert.equal(of("Electrocute", { tradition: "tech" }), "lightning");
  assert.equal(of("Force Choke"), "choke");
  assert.equal(of("Force Grip", { kind: "restrain" }), "choke");
  assert.equal(of("Force Heal", { kind: "heal" }), "heal");
  assert.equal(of("Kolto Cloud"), "heal");
  assert.equal(of("Energy Shield", { kind: "buff" }), "shield");
  assert.equal(of("Force Barrier"), "shield");
  assert.equal(of("Flame Blast", { tradition: "tech", kind: "damage" }), "tech");
  assert.equal(of("Force Bolt", { kind: "damage", tradition: "force" }), undefined, "no gesture of its own: the plain cast");
});

test("a tabletop fight's log line names the caster's power", () => {
  assert.deepEqual(castLineOf("Adept casts Force Push: Trooper is thrown 10 feet.", "Adept"), { power: "Force Push", rest: ": Trooper is thrown 10 feet." });
  assert.deepEqual(castLineOf("Adept casts Force Lightning at Trooper (+4) and hits for 12 damage.", "Adept"), { power: "Force Lightning", rest: " at Trooper (+4) and hits for 12 damage." });
  assert.deepEqual(castLineOf("Adept casts Kolto Cloud and regains 9 hit points.", "Adept"), { power: "Kolto Cloud", rest: " and regains 9 hit points." });
  assert.equal(castLineOf("Adept casts Energy Shield (3), but Trooper has too many hit points left.", "Adept")?.power, "Energy Shield");
  assert.equal(castLineOf("Trooper casts Force Push.", "Adept"), null, "not this caster's line");
  assert.equal(castLineOf("Adept attacks Trooper with a Vibroblade.", "Adept"), null);
});

test("each kind of cast is its own pose, none is the plain cast, and none breaks the figure", () => {
  const out = restPose();
  const pose = (cast: CastKind | undefined, since: number) => {
    humanPose(standing(), 0, motion({ ready: true, act: "cast", actAt: 10, actFor: 0.55, cast }), settle(motion({ ready: true })), "none", "niman", 10 + since, LEGS, out);
    return out.slice() as Pose;
  };
  const kinds: CastKind[] = ["push", "pull", "lightning", "choke", "heal", "shield", "tech"];
  // (0.25 s into the wind-up, and 0.58 s: just after it, the follow-through still nearly whole: the gesture fades back over ACT_OUT)
  for (const since of [0.25, 0.58]) {
    const plain = pose(undefined, since);
    const poses = kinds.map((k) => pose(k, since));
    poses.forEach((p, i) => {
      assert.ok(Array.from(p).every(Number.isFinite), `${kinds[i]} at ${since}: every number is real`);
      assert.notDeepEqual(Array.from(p), Array.from(plain), `${kinds[i]} at ${since} is not the plain cast`);
    });
    for (let i = 0; i < kinds.length; i++) for (let j = i + 1; j < kinds.length; j++) assert.notDeepEqual(Array.from(poses[i]), Array.from(poses[j]), `${kinds[i]} and ${kinds[j]} at ${since} differ`);
  }
  // a push drives both hands out in front (after its wind-up); a pull draws them back, the forearms folded; lightning throws both arms wide; a shield raises one arm, not both
  const pushed = pose("push", 0.58);
  assert.ok(angleOf(pushed, LIMB.armR, "x") < -1.2 && angleOf(pushed, LIMB.armL, "x") < -1.2, "push: both arms out in front");
  const pulled = pose("pull", 0.58);
  assert.ok(angleOf(pulled, LIMB.foreR, "x") < -1.3 && angleOf(pulled, LIMB.foreL, "x") < -1.3, "pull: both forearms folded in");
  const arcing = pose("lightning", 0.3);
  assert.ok(angleOf(arcing, LIMB.armR, "z") > 0.3 && angleOf(arcing, LIMB.armL, "z") < -0.3, "lightning: the arms wide");
  const guarded = pose("shield", 0.3);
  assert.ok(angleOf(guarded, LIMB.armL, "x") < -1.4 && angleOf(guarded, LIMB.armR, "x") > -1, "shield: the one arm up");
});

// ---- Going down, lying, getting up; flung and held by a power (2026-12-12; the to-do: "death and hit-reaction animations", "targets react") ----
import { DOWN, FLUNG, downState, flungState, howDown, setDown, unbendOf, wholeTip } from "../../client/src/components/Map/interiors/limbs";

test("going down: the knees give, then it falls, the fall gathering speed, and lies; revived, it gets up and the record goes", () => {
  const d = { at: 10, how: "back" as const };
  assert.equal(downState(d, 9.9), null, "not yet");
  const buckling = downState(d, 10 + DOWN.buckle / 2)!;
  assert.equal(buckling.phase, "buckle");
  assert.ok(buckling.tip === 0 && buckling.k > 0 && buckling.k < 1, "the knees going, still upright");
  const half = downState(d, 10 + DOWN.buckle + DOWN.fall / 2)!;
  assert.equal(half.phase, "fall");
  assert.ok(Math.abs(half.tip - 0.25) < 1e-9, "half the time, a quarter of the way over: it falls faster as it goes");
  assert.deepEqual(downState(d, 30), { k: 1, tip: 1, u: 1, phase: "down" });
  const up = { ...d, until: 40 };
  const rising = downState(up, 40 + DOWN.rise * 0.3)!;
  assert.equal(rising.phase, "rising");
  assert.ok(rising.tip > 0 && rising.k === 1, "still mostly down: up onto the knees first");
  assert.equal(downState(up, 40 + DOWN.rise), null, "up again");
  // (a figure without joints goes over whole, sooner, and comes up again)
  assert.equal(wholeTip(d, 10), 0);
  assert.equal(wholeTip(d, 11), 1);
  assert.equal(wholeTip(up, 40 + DOWN.rise), 0);
});

test("a scene keeps a figure's down state: newly down it falls, already down it lies, healed it gets up, and down again it falls again", () => {
  const m = motion();
  // (read through a function: each assertion would otherwise narrow the type of what the next call changes)
  const downOf = () => m.down;
  setDown(m, false, 5);
  assert.equal(downOf(), undefined, "standing: nothing");
  setDown(m, true, 10, "front");
  assert.deepEqual(downOf(), { at: 10, how: "front" });
  setDown(m, true, 11, "back");
  assert.deepEqual(downOf(), { at: 10, how: "front" }, "still down: kept as it went down");
  setDown(m, false, 20);
  assert.equal(downOf()?.until, 20, "healed: it gets up");
  setDown(m, true, 20.5);
  assert.deepEqual(downOf(), { at: 20.5, how: "back" }, "down again while getting up: it goes down again");
  setDown(m, false, 30);
  setDown(m, false, 30 + DOWN.rise + 0.1);
  assert.equal(downOf(), undefined, "up: the record goes");
  const lying = motion();
  setDown(lying, true, 50, "back", true);
  assert.equal(downState(lying.down, 50)!.phase, "down", "down already when first drawn: lying, not seen to fall");
  assert.ok(["back", "front"].includes(howDown("Trooper 3")) && howDown("Trooper 3") === howDown("Trooper 3"), "the same one always goes the same way");
  assert.ok(new Set(Array.from({ length: 30 }, (_, i) => howDown(`foe-${i}`))).size === 2, "some on their backs, some on their fronts");
});

test("a person goes down by the joints: lowered on buckling knees, then over onto its back or front, limp, the eyes shut; healed, it stands as before", () => {
  const pose = (m: ReturnType<typeof motion>, now: number) => {
    const out = restPose();
    const root = humanPose(standing(), now, m, settle(motion({ ready: true })), "rifle", "niman", now, LEGS, out);
    return { out, root };
  };
  const standingNow = pose(motion({ ready: true }), 10);
  // (going over forwards is the code's own fall: the knees give first; going over backwards is the motion-captured death, below)
  const buckled = pose(motion({ ready: true, down: { at: 10, how: "front" } }), 10 + DOWN.buckle * 0.95);
  assert.ok(buckled.root.drop > 0.08 && buckled.root.tip === 0, "the knees give: lower, still upright");
  for (const how of ["back", "front"] as const) {
    const lying = pose(motion({ ready: true, down: { at: 10, how } }), 20);
    assert.ok(Array.from(lying.out).every(Number.isFinite), `${how}: every number is real`);
    assert.ok(how === "front" ? lying.root.tip === 1 : lying.root.tip < -0.9, `${how}: all the way over (${lying.root.tip})`);
    assert.ok(lying.root.drop < 0.03, `${how}: lying, the knees lower nothing`);
    assert.ok(angleOf(lying.out, LIMB.lids, "x") > 1, `${how}: the eyes shut`);
    assert.notDeepEqual(Array.from(lying.out), Array.from(standingNow.out));
    // (it lies still: a moment later the joints are as they were, nothing breathing, nothing looking about)
    const later = pose(motion({ ready: true, down: { at: 10, how } }), 23.7);
    for (const l of [LIMB.chest, LIMB.head, LIMB.armR, LIMB.legL, LIMB.gazeR]) for (const ax of ["x", "y", "z"] as const) assert.ok(Math.abs(angleOf(lying.out, l, ax) - angleOf(later.out, l, ax)) < 1e-6, `${how}: still (limb ${l} ${ax})`);
  }
  // (lying on its back the arms are flung out on the ground; on its front one arm is up by the head)
  assert.ok(angleOf(pose(motion({ down: { at: 10, how: "back" } }), 20).out, LIMB.armR, "z") < -0.8, "on the back, the arms out (the right's turn out is negative, as the legs')");
  assert.ok(angleOf(pose(motion({ down: { at: 10, how: "front" } }), 20).out, LIMB.armR, "x") < -2, "on the front, an arm up by the head");
  // (got up: as one who never went down)
  const up = pose(motion({ ready: true, down: { at: 10, how: "back", until: 20 } }), 20 + DOWN.rise + 0.01);
  const plain = pose(motion({ ready: true }), 20 + DOWN.rise + 0.01);
  assert.deepEqual(Array.from(up.out), Array.from(plain.out));
  assert.equal(up.root.tip, plain.root.tip);
});

import { CLIPS, CLIP_BLEND, CLIP_FPS, DEATH_CLIP, HIT_WEIGHT, clipPose, clipState, hitClipOf } from "../../client/src/components/Map/interiors/limbs";
import { HEAVY_CLIP, KNEEL_CLIP, PICKUP_CLIP, PLAIN_CAST_CLIP, RELOAD_CLIP, TALK_CLIP, USE_CLIP } from "../../client/src/components/Map/interiors/limbs";

test("every clip the game names is baked (tools/bake-clips.mjs WANTED), and a reload ends where it began, the gun back in the hands", () => {
  for (const name of [DEATH_CLIP, hitClipOf(0), hitClipOf(0.2), HEAVY_CLIP, KNEEL_CLIP, PICKUP_CLIP, PLAIN_CAST_CLIP, RELOAD_CLIP, TALK_CLIP, USE_CLIP]) assert.ok(CLIPS[name], `${name} is baked`);
  const [first, last] = [clipPose(RELOAD_CLIP, 0), clipPose(RELOAD_CLIP, CLIPS[RELOAD_CLIP].body.length - 1)];
  assert.ok(Math.abs(first.body[0] - last.body[0]) < 0.05 && Math.abs(first.keyed.armR![0] - last.keyed.armR![0]) < 0.3, "the reload comes back to its start");
});

test("the baked clips are whole: every joint and the body at every frame, real numbers, standing at ease where a clip stands still", () => {
  assert.ok(Object.keys(CLIPS).length >= 10, "the clips the game uses are baked (tools/bake-clips.mjs)");
  for (const [name, c] of Object.entries(CLIPS)) {
    assert.ok(c.seconds > 0 && c.body.length === Math.round(c.seconds * CLIP_FPS) + 1, `${name}: a key every 1/${CLIP_FPS} s`);
    for (const k of Object.values(c.keys)) assert.equal(k.length, c.body.length, `${name}: as many keys for each joint`);
    for (const f of [...c.body, ...Object.values(c.keys).flat()]) assert.ok(f.every(Number.isFinite), `${name}: real numbers`);
  }
  // (talking at ease stands as the game's figures stand at rest: the body not lowered or turned much, the chest upright)
  const talk = clipPose("Idle_Talking_Loop", 0);
  assert.ok(talk.body[0] < 0.05 && Math.abs(talk.body[1]) < 0.1 && Math.abs(talk.keyed.chest![0]) < 0.15, "at ease, upright");
  // (the death ends lying on the back: the pelvis a quarter turn back, the hips near the ground)
  const dead = clipPose(DEATH_CLIP, CLIPS[DEATH_CLIP].body.length - 1);
  assert.ok(dead.body[1] < -1.3 && dead.body[0] > 0.8, "dead: on its back, down on the ground");
});

test("a clip fades in, plays, and fades out after its end (or stays on its last frame, or goes round); a hit plays a blow and keeps the aim", () => {
  const len = CLIPS.Punch_Jab.seconds;
  assert.equal(clipState({ name: "Punch_Jab", at: 10 }, 9.9), null, "not yet");
  const start = clipState({ name: "Punch_Jab", at: 10 }, 10 + CLIP_BLEND / 2)!;
  assert.ok(Math.abs(start.k - 0.5) < 1e-9 && start.frame > 0, "fading in");
  assert.equal(clipState({ name: "Punch_Jab", at: 10 }, 10 + len / 2)!.k, 1);
  assert.ok(clipState({ name: "Punch_Jab", at: 10 }, 10 + len + CLIP_BLEND / 2)!.k < 0.6, "fading out after its end");
  assert.equal(clipState({ name: "Punch_Jab", at: 10 }, 10 + len + CLIP_BLEND + 0.01), null, "gone");
  assert.equal(clipState({ name: "Punch_Jab", at: 10, hold: true }, 30)!.frame, CLIPS.Punch_Jab.body.length - 1, "held on its last frame");
  assert.ok(clipState({ name: "Idle_Talking_Loop", at: 10 }, 30)!.k === 1, "a loop goes round");
  assert.equal(clipState({ name: "No such clip", at: 10 }, 11), null);
  // a hit: the blow's clip, HIT_WEIGHT of it, and gone after it
  const out = restPose();
  const plain = restPose();
  const m = motion({ ready: true, hitAt: 10 });
  const clip = CLIPS[hitClipOf(10)];
  humanPose(standing(), 10 + clip.seconds / 2, m, settle(m), "none", "niman", 10 + clip.seconds / 2, LEGS, out);
  humanPose(standing(), 10 + clip.seconds / 2, motion({ ready: true }), settle(m), "none", "niman", 10 + clip.seconds / 2, LEGS, plain);
  assert.notDeepEqual(Array.from(out), Array.from(plain), "hit: the blow shows");
  assert.ok(HIT_WEIGHT < 1);
  humanPose(standing(), 12, m, settle(m), "none", "niman", 12, LEGS, out);
  humanPose(standing(), 12, motion({ ready: true }), settle(m), "none", "niman", 12, LEGS, plain);
  assert.deepEqual(Array.from(out), Array.from(plain), "over: as before");
  // a clip a scene asks for takes the body: a kneel lowers it
  const kneel = humanPose(standing(), 13, motion({ clip: { name: "Fixing_Kneeling", at: 10 } }), settle(motion()), "none", "niman", 13, LEGS, restPose());
  assert.ok(kneel.drop > 0.15, `kneeling: lowered (${kneel.drop})`);
});

import { setClip } from "../../client/src/components/Map/interiors/limbs";

test("one with empty hands strikes with a jab, then a cross; one holding a weapon does not punch", () => {
  const at = (hold: "none" | "rifle", swing: number, now: number) => {
    const out = restPose();
    const m = motion({ ready: true, swingAt: 10, swing });
    humanPose(standing(), now, m, settle(m), hold, "niman", now, LEGS, out);
    return out;
  };
  const still = (hold: "none" | "rifle", now: number) => { const out = restPose(); const m = motion({ ready: true }); humanPose(standing(), now, m, settle(m), hold, "niman", now, LEGS, out); return out; };
  const jab = at("none", 0, 10.35);
  const cross = at("none", 1, 10.35);
  assert.notDeepEqual(Array.from(jab), Array.from(still("none", 10.35)), "a blow shows");
  assert.notDeepEqual(Array.from(jab), Array.from(cross), "the jab and the cross differ");
  assert.deepEqual(Array.from(at("none", 0, 13)), Array.from(still("none", 13)), "over after the clip");
});

test("a scene's clip begins, keeps playing while wanted, and fades out when it is not; the record goes after", () => {
  const m = motion();
  // (read through a function: each assertion would otherwise narrow the type of what the next call changes)
  const clipOf = () => m.clip;
  setClip(m, "Fixing_Kneeling", 10, true);
  assert.deepEqual(clipOf(), { name: "Fixing_Kneeling", at: 10, loop: true });
  setClip(m, "Fixing_Kneeling", 12, true);
  assert.equal(clipOf()?.at, 10, "still wanted: not begun again");
  setClip(m, undefined, 14);
  assert.equal(clipOf()?.until, 14, "not wanted: fading out");
  assert.ok(clipState(clipOf(), 14 + CLIP_BLEND / 2)!.k <= 0.5 + 1e-9);
  assert.equal(clipState(clipOf(), 14 + CLIP_BLEND + 0.01), null);
  setClip(m, undefined, 14 + CLIP_BLEND + 0.01);
  assert.equal(clipOf(), undefined, "gone");
  setClip(m, "Fixing_Kneeling", 20, true);
  setClip(m, undefined, 21);
  setClip(m, "Fixing_Kneeling", 21.05, true);
  assert.deepEqual(clipOf(), { name: "Fixing_Kneeling", at: 21.05, loop: true }, "wanted again while fading: begun again");
});

test("arms built bent round a rifle fall, are flung and are held as arms that hang do: the upper arm and the forearm each pointing the same way", () => {
  // (the right and left arms as people.tsx buildHumanoid builds them, b = 1: hanging empty-handed, and a long gun shouldered)
  const build = (r: number[][], l: number[][]) => {
    const pv = new Float32Array(LIMBS * 3);
    pv.set(r[0], LIMB.armR * 3); pv.set(r[1], LIMB.foreR * 3); pv.set(r[2], LIMB.weapon * 3);
    pv.set(l[0], LIMB.armL * 3); pv.set(l[1], LIMB.foreL * 3);
    return { pv, handR: r[2] as [number, number, number], handL: l[2] as [number, number, number], elbowR: r[1] as [number, number, number], elbowL: l[1] as [number, number, number] };
  };
  const hang = build([[-0.2, 0.34, 0], [-0.25, 0.12, -0.02], [-0.25, -0.06, 0.06]], [[0.2, 0.34, 0], [0.25, 0.12, -0.02], [0.25, -0.06, 0.06]]);
  const rifle = build([[-0.2, 0.34, 0], [-0.26, 0.16, 0.06], [-0.11, 0.27, 0.2]], [[0.2, 0.34, 0], [0.14, 0.19, 0.16], [-0.02, 0.26, 0.36]]);
  const unbend = unbendOf(rifle.pv, rifle.handL)!;
  assert.ok(unbend, "found from the pivots and the left hand");
  const dirs = (b: typeof hang, out: Pose) => {
    const e = posedPoint(out, b.pv, LIMB.foreR, b.elbowR).clone();
    const h = posedPoint(out, b.pv, LIMB.weapon, b.handR).clone();
    // (from the shoulders where the trunk's turn has carried them)
    const s = posedPoint(out, b.pv, LIMB.armR, Array.from(b.pv.slice(LIMB.armR * 3, LIMB.armR * 3 + 3)) as [number, number, number]).clone();
    const el = posedPoint(out, b.pv, LIMB.foreL, b.elbowL).clone();
    const sl = posedPoint(out, b.pv, LIMB.armL, Array.from(b.pv.slice(LIMB.armL * 3, LIMB.armL * 3 + 3)) as [number, number, number]).clone();
    return [e.clone().sub(s).normalize(), h.clone().sub(e).normalize(), el.clone().sub(sl).normalize()];
  };
  for (const m of [motion({ ready: true, down: { at: 10, how: "back" } }), motion({ ready: true, down: { at: 10, how: "front" } }), motion({ ready: true, pinned: true }), motion({ ready: true, flung: { at: 19.7, for: 0.6, back: true } })]) {
    const plain = restPose();
    humanPose(standing(), 20, m, settle(m), "rifle", "niman", 20, LEGS, plain);
    const bent = restPose();
    humanPose(standing(), 20, m, settle(m), "rifle", "niman", 20, LEGS, bent, undefined, undefined, unbend);
    const [a, b] = [dirs(hang, plain), dirs(rifle, bent)];
    a.forEach((v, i) => assert.ok(v.distanceTo(b[i]) < 1e-5, `segment ${i} points the same way (${JSON.stringify(m.down ?? m.flung ?? "held")})`));
  }
  // (standing at the ready, nothing is straightened: the rifle stays shouldered)
  const ready = restPose();
  const asBuilt = restPose();
  humanPose(standing(), 20, motion({ ready: true }), settle(motion({ ready: true })), "rifle", "niman", 20, LEGS, ready, undefined, undefined, unbend);
  humanPose(standing(), 20, motion({ ready: true }), settle(motion({ ready: true })), "rifle", "niman", 20, LEGS, asBuilt);
  assert.deepEqual(Array.from(ready), Array.from(asBuilt));
});

test("flung by a power: lifted off its feet in an arc, tipped the way it flies, then landing on bent knees; held by one: drawn up and straining", () => {
  const at = (flung: { at: number; for: number; back: boolean }, now: number) => {
    const out = restPose();
    const root = humanPose(standing(), now, motion({ ready: true, flung }), settle(motion({ ready: true })), "none", "niman", now, LEGS, out);
    return { out, root };
  };
  const plain = humanPose(standing(), 10.3, motion({ ready: true }), settle(motion({ ready: true })), "none", "niman", 10.3, LEGS, restPose());
  const back = at({ at: 10, for: 0.6, back: true }, 10.3);
  assert.ok(back.root.lift > plain.lift + 0.2, "off its feet at the top of the arc");
  assert.ok(back.root.tip < -0.2, "thrown backwards: tipped back");
  assert.ok(angleOf(back.out, LIMB.armR, "x") < -1 && angleOf(back.out, LIMB.armL, "x") < -1, "the arms thrown forward after the chest");
  const on = at({ at: 10, for: 0.6, back: false }, 10.3);
  assert.ok(on.root.tip > 0.15 && angleOf(on.out, LIMB.armR, "x") > 0.3, "pulled forwards: tipped forward, the arms trailing");
  const landed = at({ at: 10, for: 0.6, back: true }, 10.6 + FLUNG.land * 0.2);
  assert.ok(landed.root.drop > 0.03 && landed.root.lift === plain.lift, "landed: down on bent knees");
  assert.equal(flungState({ at: 10, for: 0.6, back: true }, 10.6 + FLUNG.land + 0.01), null, "found its feet");
  // held: off the ground, the arms by its sides, against the hold
  const held = motion({ ready: true, pinned: true });
  const out = restPose();
  const root = humanPose(standing(), 12, held, settle(held), "none", "niman", 12, LEGS, out);
  assert.ok(root.lift > plain.lift + 0.15 && root.drop < 1e-6, "drawn up off the ground");
  assert.ok(Math.abs(angleOf(out, LIMB.armR, "x")) < 0.4 && Math.abs(angleOf(out, LIMB.armL, "x")) < 0.4, "the arms pinned to its sides");
  assert.ok(angleOf(out, LIMB.head, "x") < -0.2, "the head thrown back");
});

// ---- Feet and looking (2026-12-27, the user's movement labs) ----
const figure = () => {
  const spec = figureSpec("person", "Dax bartender", { role: "bartender", looks: {} });
  const k = new Kit();
  k.animated = true;
  spec.build(k);
  return k.pivots;
};
// A person who goes `speed` squares a second at `angle` from the way it faces, over `ground`: how far a foot that bears weight slides against the ground covered,
// how far its sole is from the ground, and how long its legs are
const walkOn = (pv: Float32Array, speed: number, o: { angle?: number; crouch?: boolean; turn?: number; ground?: (x: number, z: number, stepped: boolean) => number } = {}) => {
  let s = standing();
  const [e, m, F, p, dt, angle] = [eased(), motion(o.crouch ? { posture: 1 } : {}), footing(), restPose(), 1 / 60, o.angle ?? 0];
  const legs = { hip: pv[LIMB.legR * 3 + 1], knee: pv[LIMB.shinR * 3 + 1], pivots: pv };
  const long = (a: number, b: number) => Math.hypot(...[0, 1, 2].map((i) => pv[a * 3 + i] - pv[b * 3 + i]));
  let [x, z, slid, stood, off, stretch, yaw] = [0, 0, 0, 0, 0, 0, 0];
  const last: (THREE.Vector3 | null)[] = [null, null];
  for (let i = 0; i < 300; i++) {
    x += Math.sin(angle) * speed * dt; z += Math.cos(angle) * speed * dt; yaw += (o.turn ?? 0) * dt;
    s.back = Math.abs(angle) > 1.9;
    const dir = (s.dir = s.back ? wrapYaw(angle - Math.PI) : angle);
    s = advance(s, speed * dt, dt, 1, angle, strideLength(s, e.crouch) * legs.hip);
    const root = humanPose(s, i * dt, m, easeMotion(e, m, dt), "none", "niman", i * dt, legs, p);
    const base = o.ground?.(x, z, false) ?? 0;
    const at = new THREE.Matrix4().compose(new THREE.Vector3(x + root.sway, base - root.drop + F.hip * F.k, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(root.pitch, yaw + root.spin, root.roll, "YXZ")), new THREE.Vector3(1, 1, 1));
    footwork(F, p, pv, root, { world: at, base, yaw: yaw + root.spin, dir, want: true, dt, ground: o.ground });
    if (i < 100) continue;
    for (const f of [0, 1]) {
      const [leg, shin, foot] = f ? [LIMB.legL, LIMB.shinL, LIMB.footL] : [LIMB.legR, LIMB.shinR, LIMB.footR];
      const ball = posedPoint(p, pv, foot, solePoint(pv, foot, "ball")).applyMatrix4(at).clone();
      const heel = posedPoint(p, pv, foot, solePoint(pv, foot, "heel")).applyMatrix4(at);
      const knee = posedPoint(p, pv, shin, [pv[shin * 3], pv[shin * 3 + 1], pv[shin * 3 + 2]]).clone();
      const ankle = posedPoint(p, pv, foot, [pv[foot * 3], pv[foot * 3 + 1], pv[foot * 3 + 2]]).clone();
      stretch = Math.max(stretch, Math.abs(ankle.distanceTo(knee) - long(shin, foot)), Math.abs(knee.distanceTo(new THREE.Vector3(pv[leg * 3], pv[leg * 3 + 1], pv[leg * 3 + 2])) - long(leg, shin)));
      if (!F.feet[f].on || F.feet[f].step >= 0) { last[f] = null; continue; }
      if (last[f]) { slid += Math.hypot(ball.x - last[f]!.x, ball.z - last[f]!.z); stood++; }
      last[f] = ball;
      if (!o.ground) off = Math.max(off, Math.abs(Math.min(ball.y, heel.y)));
    }
  }
  return { slide: slid / Math.max(1e-9, stood * speed * dt), stood, off, stretch, phase: s.phase, feet: F };
};

test("a foot that bears weight stays where it was put down, at a walk, a jog and a run, backwards and crouched, on the flat and on stairs, and no leg stretches", () => {
  const pv = figure();
  assert.ok(pv[LIMB.footR * 3 + 1] > 0.05 && pv[LIMB.footR * 3 + 1] < 0.12, "an ankle");
  for (const [speed, o] of [[1, {}], [1.75, {}], [3.5, {}], [5, {}], [7, {}], [3.5, { angle: Math.PI }], [1.5, { crouch: true }], [2, { ground: (_x: number, z: number, st: boolean) => (st ? (Math.floor(z * 3) + 0.5) / 3 : z) * 0.42 }]] as const) {
    const r = walkOn(pv, speed, o);
    const what = `${speed} squares/s ${JSON.stringify(o)}`;
    assert.ok(r.stood > 5, `${what}: feet on the ground ${r.stood}`);
    assert.ok(r.slide < 0.05, `${what}: slides ${(r.slide * 100).toFixed(1)}%`);
    assert.ok(r.off < 0.03, `${what}: the sole ${r.off} from the ground`);
    assert.ok(r.stretch < 1e-4, `${what}: a leg stretched by ${r.stretch}`);
  }
  assert.ok(walkOn(pv, 3.5, { angle: Math.PI }).phase < 0, "backwards, the stride runs the other way");
  assert.ok(walkOn(pv, 3.5, { angle: Math.PI / 2 }).slide < 0.12, "sideways");
});

test("one who stands and turns steps round with one foot at a time, and one who stands still does not move its feet", () => {
  const pv = figure();
  const r = walkOn(pv, 0, { turn: 1.2 });
  for (const f of r.feet.feet) assert.ok(Math.abs(f.oyaw) < 0.95, "the feet come round with the body");
  const still = walkOn(pv, 0);
  assert.ok(still.feet.feet.every((f) => f.on && f.step < 0));
});

test("someone who looks at a thing: the eyes are there first, then the head, and the back turns only for what is well to the side", () => {
  const pv = figure();
  const faceOf = (p: Pose) => {
    const q = [LIMB.chest, LIMB.neck, LIMB.head].reduce((a, l) => a.multiply(new THREE.Quaternion().fromArray(p, l * 4)), new THREE.Quaternion());
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    return { yaw: Math.atan2(f.x, f.z), pitch: -Math.asin(f.y) };
  };
  const look = (mark: THREE.Vector3 | null, frames: number, L = looking()) => {
    let p = restPose();
    for (let i = 0; i < frames; i++) { p = restPose(); lookStep(L, p, pv, mark, 1 / 60); }
    return { L, p, ...faceOf(p) };
  };
  const side = new THREE.Vector3(2, 1.3, 2);
  const soon = look(side, 4), later = look(side, 120);
  assert.ok(soon.L.ey > 0.25 && soon.yaw < 0.35, `the eyes lead: ${soon.L.ey}, ${soon.yaw}`);
  assert.ok(later.yaw > 0.6 && Math.abs(later.yaw + later.L.ey - Math.PI / 4) < 0.08, `the head and eyes on it: ${later.yaw} + ${later.L.ey}`);
  assert.ok(Math.abs(later.L.chest) < 0.16);
  const far = look(new THREE.Vector3(3, 1.3, -0.4), 200);
  assert.ok(far.L.chest > 0.3 && far.L.chest <= LOOK.chest, "the back turns after it");
  assert.ok(look(new THREE.Vector3(0, 0, 0.8), 120).pitch > 0.4, "down at the ground");
  assert.ok(Math.abs(look(new THREE.Vector3(0, 1.3, -3), 120).yaw) < 0.02, "not at what is behind");
  assert.ok(Math.abs(look(null, 120, later.L).yaw) < 0.02, "and back again");
});

test("people glance at who is before them, and look away again; one in a fight keeps its eyes on them", () => {
  const head = (x: number, z: number): Head => ({ at: new THREE.Vector3(x, 1.3, z), seen: 100 });
  const [me, front, behind] = [head(0, 0), head(0, 2), head(0, -1)];
  HEADS.clear();
  for (const h of [me, front, behind]) HEADS.add(h);
  const L = looking();
  glance(L, me, 0, false, 100, () => 0.5);
  assert.equal(L.who, front);
  front.seen = 200;
  glance(L, me, 0, false, L.until + 0.01, () => 0.5);
  assert.equal(L.who, null, "away for a while");
  const F = looking();
  for (let t = 100; t < 110; t += 0.25) { for (const h of [me, front, behind]) h.seen = t; glance(F, me, 0, true, t); assert.equal(F.who, front); }
  HEADS.clear();
});
