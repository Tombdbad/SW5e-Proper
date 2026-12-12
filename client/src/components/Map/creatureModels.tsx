import * as THREE from "three";
import { LIMB, SHIN_OF, WALKER, DEKA, DEKA_LEGS, smooth, type Gait } from "./interiors/limbs";
import { creatureParts, fitLimb, type Piece, type CreatureParts } from "./interiors/body";
import { type V3, type Finish, type PartOptions, Kit, hue, pickOf, shade, mix, C, buildSpeeder, HUMAN_TONES, lookOf, outfitOf, sculpt, buildHumanoid } from "./models";

// Split out of models.tsx (2026-12-12): the droids, the creatures and the walking machines (what they look like and how big they stand). models.tsx re-exports everything here, so nothing that imports it changes.

// ---------------------------------------------------------------------------------------------
// Droids, by series: astromechs (R2, R5, C1, T3 and the BB ball), protocol droids, battle
// droids (B1, B2, BX, tactical), destroyers, probes and seekers, power droids, mouse and pit
// droids, medical units, assassins and security droids; anything else gets a sensor head on legs.
// ---------------------------------------------------------------------------------------------

export function droidKind(name: string): string {
  const n = name.toLowerCase();
  if (/\bbb\b|bb series|bb-/.test(n)) return "bb";
  if (/r5|c1 series/.test(n)) return "r5";
  if (/astromech|r2|t3|blastromech|utility droid|r4/.test(n)) return "astromech";
  if (/protocol|3p0|000 series|l0m|c-3|rx series/.test(n)) return "protocol";
  if (/b2|super battle/.test(n)) return "b2";
  if (/tactical|t-series/.test(n)) return "tactical";
  if (/b1|bx|commando|battle droid/.test(n)) return /bx|commando/.test(n) ? "bx" : "b1";
  if (/destroyer|droideka/.test(n)) return "destroyer";
  // (the hailfire's name has "ig-" in it, so before the IG droids)
  if (/hailfire|ig-227/.test(n)) return "hailfire";
  if (/hyena|bomber/.test(n)) return "hyena";
  if (/vulture|droid starfighter|droid fighter/.test(n)) return "vulture";
  if (/persuader|nr-n99|enforcer/.test(n)) return "persuader";
  if (/probe|seeker|id9|it-o|interrog|drk-1|tracker|marksman|z-58|remote|sd-k4/.test(n)) return "probe";
  if (/gonk|power droid|eg-6/.test(n)) return "gonk";
  if (/mouse|msE|pistoeka|sabotage/.test(n)) return "mouse";
  if (/pit droid|dum-series/.test(n)) return "pit";
  if (/medical|gh-7|2-1b|fx-/.test(n)) return "medical";
  if (/\big\b|ig series|ig-|assassin|hk/.test(n)) return /hk/.test(n) ? "hk" : "ig";
  if (/jk-13|jk-series/.test(n)) return "spider";
  if (/kx|k-2|security droid/.test(n)) return "kx";
  if (/spider|dsd/.test(n)) return "spider";
  if (/junk/.test(n)) return "junk";
  if (/service|server|waiter|bartender|labor|lifter|loader|binary/.test(n)) return "service";
  return "generic";
}

// A leg in two pieces on two joints (2026-11-04, the user: "quadrupeds and bi-peds need knees"): the thigh hangs from the hip on `limb`, the shin from
// the knee on its shin limb (interiors/limbs.ts SHIN_OF), which bends as the leg swings through. `radius` over the whole leg; `shoe` draws what is on the
// foot (in the shin's limb)
function kneed(k: Kit, limb: number, hip: V3, knee: V3, foot: V3, radius: number | ((t: number) => number), color: string, o: { along?: number; around?: number; finish?: Finish } = {}, shoe?: () => void) {
  const part = (a: number, b: number) => (typeof radius === "number" ? radius : (t: number) => radius(a + (b - a) * t));
  k.limb(limb, hip, () => {
    k.tube([hip, knee], part(0, 0.5), color, { ...o, along: o.along ?? 4 });
    k.sphere((typeof radius === "number" ? radius : radius(0.5)) * 1.08, color, { at: knee, finish: o.finish, seg: [6, 5] });
    k.limb(SHIN_OF[limb], knee, () => {
      k.tube([knee, foot], part(0.5, 1), color, { ...o, along: o.along ?? 4 });
      shoe?.();
    });
  });
}

// The limb of a leg that stands out from a body at an angle round it (x = sin, z = cos): fore or hind, left or right
const quarterLeg = (a: number) => (Math.cos(a) > 0 ? (Math.sin(a) > 0 ? LIMB.legL : LIMB.legR) : Math.sin(a) > 0 ? LIMB.hindL : LIMB.hindR);

// A droid's plating is drawn in the plate finish (scratched, dented metal); its limbs are marked for its gait (figureSpec)
export function buildDroid(k: Kit, kind: string, name: string) {
  const before = k.restyle;
  // (panelled since 2026-10-30: seams, rivets, vents and worn edges; textures/figure/droid)
  k.restyle = { ...before, sheen: "droid" };
  droidBody(k, kind, name);
  k.restyle = before;
}
function droidBody(k: Kit, kind: string, name: string) {
  const accent = pickOf(["#3b6fb5", "#b8473e", "#3f8f5a", "#d9752b", "#7a4fa8", "#2b2f36"], name);
  const white = "#e3e6e8";
  const metal = "#9aa3ad";
  const dark = "#2b2f36";
  switch (kind) {
    case "astromech":
    case "r5": {
      // A barrel body under a dome (or the flat-topped head of an R5), two legs and a third foot
      k.lathe([[0.17, 0.12], [0.19, 0.16], [0.19, 0.56], [0.185, 0.58]], white, { seg: 20, finish: "sheen" });
      for (let i = 0; i < 3; i++) k.box([0.07, 0.16, 0.02], accent, { at: [Math.sin(i * 0.5 - 0.5) * 0.185, 0.38, Math.cos(i * 0.5 - 0.5) * 0.185], rot: [0, i * 0.5 - 0.5, 0], round: 0.01 });
      if (kind === "r5") {
        k.lathe([[0.185, 0.58], [0.17, 0.66], [0.13, 0.74], [0, 0.75]], metal, { seg: 20, finish: "sheen" });
        k.sphere(0.03, C.red, { at: [0, 0.68, 0.15], finish: "glow", seg: [8, 6] });
      } else {
        k.sphere(0.185, metal, { at: [0, 0.58, 0], half: true, finish: "sheen", seg: [20, 10] });
        k.box([0.12, 0.06, 0.04], accent, { at: [0, 0.68, 0.14], rot: [-0.6, 0, 0], round: 0.01 });
        k.cyl(0.035, 0.04, "#101318", { at: [0.04, 0.66, 0.16], rot: [Math.PI / 2 - 0.6, 0, 0], seg: 10, finish: "sheen" });
        k.sphere(0.018, C.red, { at: [-0.06, 0.7, 0.15], finish: "glow", seg: [6, 4] });
      }
      k.pair((s) => {
        k.box([0.07, 0.48, 0.15], white, { at: [s * 0.23, 0.3, 0], round: 0.03, finish: "sheen" });
        k.box([0.08, 0.06, 0.2], metal, { at: [s * 0.23, 0.03, 0.02], round: 0.02, finish: "sheen" });
        k.cyl(0.05, 0.05, accent, { at: [s * 0.2, 0.5, 0], rot: [0, 0, Math.PI / 2], seg: 10 });
      });
      k.box([0.1, 0.1, 0.12], metal, { at: [0, 0.07, 0.02], round: 0.02, finish: "sheen" });
      return;
    }
    case "bb": {
      // The ball rolls (LIMB.roll) under a head that stays level on top of it
      k.limb(LIMB.roll, [0, 0.2, 0], () => {
        k.sphere(0.2, white, { at: [0, 0.2, 0], seg: [20, 14], finish: "sheen" });
        for (const [rx, ry] of [[0, 0], [Math.PI / 2, 0], [0.8, 1.2]]) k.torus(0.2, 0.012, "#d9752b", { at: [0, 0.2, 0], rot: [rx, ry, 0], seg: [5, 24] });
        for (const [x, y, z] of [[0, 0.2, 0.2], [0.2, 0.2, 0], [-0.2, 0.2, 0], [0, 0.2, -0.2]] as V3[]) k.cyl(0.07, 0.008, "#9aa3ad", { at: [x * 0.98, y, z * 0.98], rot: [z ? Math.PI / 2 : 0, 0, x ? Math.PI / 2 : 0], seg: 14, finish: "sheen" });
      });
      k.sphere(0.11, white, { at: [0, 0.42, 0], half: true, seg: [16, 8], finish: "sheen" });
      k.cyl(0.11, 0.02, "#d9752b", { at: [0, 0.425, 0], seg: 16 });
      k.sphere(0.03, "#101318", { at: [0, 0.47, 0.08], finish: "sheen", seg: [8, 6] });
      k.cyl(0.004, 0.12, metal, { at: [0.03, 0.56, 0], seg: 4 });
      return;
    }
    case "protocol": {
      const plate = pickOf(["#c9a94a", "#b8bec4", "#8a5a3a", "#5a6a8a"], name);
      buildHumanoid(k, { ...lookOf(), scale: 1.02, bulk: 0.95, skin: [plate], machine: true }, { garment: "armor", armor: plate, top: plate, bottom: plate, accent: dark, head: "", hand: "" }, plate, "", "#ffd23f");
      k.box([0.12, 0.08, 0.06], "#1b1d21", { at: [0, 0.68, 0.06], round: 0.02 });
      return;
    }
    case "b1":
    case "bx":
    case "tactical": {
      // Thin limbs, a narrow chest, a long head reaching forward; a commando is darker and sturdier
      const tan = kind === "bx" ? "#4a4a42" : kind === "tactical" ? "#5a6f9a" : "#c9b48a";
      const thick = kind === "bx" ? 1.5 : 1;
      k.pair((s) => {
        kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.07, 0.56, 0], [s * 0.08, 0.3, 0.03], [s * 0.07, 0.06, -0.01], 0.022 * thick, tan, { along: 4, around: 6, finish: "sheen" }, () => k.box([0.06, 0.04, 0.16], tan, { at: [s * 0.07, 0.03, 0.03], round: 0.015, finish: "sheen" }));
        k.tube([[s * 0.15, 0.86, 0], [s * 0.18, 0.66, 0.05], [s * 0.12, 0.55, 0.2]], 0.02 * thick, tan, { along: 6, around: 6, finish: "sheen" });
      });
      k.box([0.14, 0.12, 0.1], tan, { at: [0, 0.6, 0], round: 0.03, finish: "sheen" });
      k.cyl(0.02, 0.18, tan, { at: [0, 0.72, 0], seg: 6 });
      k.box([0.26, 0.2, 0.14], tan, { at: [0, 0.86, 0], round: 0.05, finish: "sheen" });
      k.box([0.18, 0.22, 0.1], shade(tan, 0.75), { at: [0, 0.84, -0.12], round: 0.04, finish: "sheen" });
      k.cyl(0.018, 0.12, tan, { at: [0, 1.0, 0.02], rot: [0.4, 0, 0], seg: 6 });
      if (kind === "tactical") k.box([0.18, 0.05, 0.2], tan, { at: [0, 1.1, 0.06], round: 0.02, finish: "sheen" });
      else k.capsule(0.05, 0.2, tan, { at: [0, 1.08, 0.1], rot: [Math.PI / 2 - 0.2, 0, 0], finish: "sheen", seg: 8 });
      k.pair((s) => k.sphere(0.016, kind === "tactical" ? "#ffd23f" : "#101318", { at: [s * 0.03, 1.1, 0.17], finish: kind === "tactical" ? "glow" : "sheen", seg: [6, 4] }));
      k.box([0.03, 0.04, 0.32], "#15171b", { at: [0.12, 0.56, 0.32], round: 0.008, finish: "sheen" });
      return;
    }
    case "b2": {
      const blue = "#5a6a7f";
      k.pair((s) => {
        kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.1, 0.56, 0], [s * 0.12, 0.3, 0.04], [s * 0.1, 0.06, 0], 0.045, blue, { along: 4, around: 7, finish: "sheen" }, () => k.box([0.1, 0.06, 0.2], blue, { at: [s * 0.1, 0.03, 0.04], round: 0.02, finish: "sheen" }));
        k.tube([[s * 0.24, 0.92, 0], [s * 0.28, 0.72, 0.05], [s * 0.24, 0.58, 0.16]], 0.05, blue, { along: 6, around: 7, finish: "sheen" });
        k.box([0.1, 0.12, 0.22], shade(blue, 0.8), { at: [s * 0.24, 0.56, 0.2], round: 0.03, finish: "sheen" });
      });
      k.box([0.24, 0.14, 0.16], blue, { at: [0, 0.6, 0], round: 0.05, finish: "sheen" });
      k.box([0.42, 0.34, 0.3], blue, { at: [0, 0.88, -0.02], rot: [0.25, 0, 0], round: 0.1, finish: "sheen" });
      k.sphere(0.06, blue, { at: [0, 1.04, 0.08], seg: [10, 8], finish: "sheen" });
      k.sphere(0.02, C.red, { at: [0, 1.04, 0.13], finish: "glow", seg: [6, 4] });
      return;
    }
    case "destroyer": {
      // ONE model that folds onto its wheel (2026-11-04; interiors/limbs.ts DEKA): standing, three legs go out and down from the hub, each a spoke (the
      // thigh) to a knee and a curved plate (the shin) hanging from it; folded, the thighs lie along radii as the wheel's spokes and the plates, each
      // a third of the circle, make its rim, the arms fold down inside it and the head and body stay in the hub. All of it hangs from `roll`, which
      // turns the wheel. (The shield's shimmer is not in the model: Droideka draws it round the standing one.)
      const bronze = "#7a6a4a";
      const hub: V3 = [...DEKA.hub];
      const hy = hub[1];
      k.limb(LIMB.roll, hub, () => {
        for (const leg of DEKA_LEGS) {
          k.limb(leg.thigh, hub, () => {
            k.tube([hub, leg.knee], 0.035, bronze, { along: 4, around: 6, finish: "sheen" });
            k.sphere(0.055, shade(bronze, 0.7), { at: leg.knee, finish: "sheen", seg: [8, 6] });
            k.limb(leg.shin, leg.knee, () => {
              k.tube(leg.arc, DEKA.tube, bronze, { along: 16, around: 8, finish: "sheen" });
              k.sphere(0.065, shade(bronze, 0.6), { at: leg.arc[leg.arc.length - 1], finish: "sheen", seg: [8, 6] });
            });
          });
        }
        k.sphere(0.13, shade(bronze, 0.8), { at: hub, finish: "sheen", seg: [12, 8] });
        k.torus(0.16, 0.07, bronze, { at: [0, hy + 0.04, -0.02], rot: [0, Math.PI / 2, 0], arc: Math.PI * 1.3, finish: "sheen", seg: [10, 18] });
        k.limb(LIMB.head, [0, hy + 0.04, 0.06], () => {
          k.capsule(0.09, 0.14, bronze, { at: [0, hy + 0.06, 0.12], rot: [Math.PI / 2, 0, 0], finish: "sheen" });
          k.pair((s) => k.sphere(0.018, "#ff5a3a", { at: [s * 0.04, hy + 0.1, 0.2], finish: "glow", seg: [6, 4] }));
        });
        // The arms point forward from the shoulders, each with its twin blasters, and fold straight down inside the wheel
        k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.12, hy + 0.08, 0.02], () => {
          k.tube([[s * 0.12, hy + 0.08, 0.02], [s * 0.16, hy + 0.04, 0.12], [s * 0.15, hy + 0.02, 0.2]], 0.03, bronze, { along: 6, around: 6, finish: "sheen" });
          k.cyl(0.022, 0.1, "#15171b", { at: [s * 0.15, hy + 0.02, 0.25], rot: [Math.PI / 2, 0, 0], seg: 8 });
        }));
      });
      return;
    }
    case "hailfire": {
      // An IG-227 hailfire, from its reference render: two huge open hoops, no spokes and no hubs, each a ribbed tread round a pair of olive rims, leaning
      // out at the top; a boxy silver drive pod low inside each; short struts across to a small domed body with its red eye, and above it a fan of
      // missile tubes on either side, each on its own mount. Every part is joined to the next (a test makes sure nothing floats). The hoops turn
      // (their own limbs, about their tilted axles); the pods, struts and body do not
      const tread = "#3f4044";
      const olive = "#8c8566";
      const silver = "#b4b6b0";
      const R = 0.5;
      const phi = HAILFIRE_CAMBER;
      const W = 0.078;
      const xb = 0.28;
      const xc = xb + R * Math.sin(phi);
      const yc = R * Math.cos(phi) + (W / 2) * Math.sin(phi) + 0.005;
      k.pair((s) => {
        const th = -s * phi;
        k.group([s * xc, yc, 0], [0, 0, th], undefined, () => k.limb(s > 0 ? LIMB.wingL : LIMB.wingR, [0, 0, 0], () => {
          const N = 84;
          for (let i = 0; i < N; i++) {
            const a = (i / N) * Math.PI * 2;
            const rr = R - 0.03;
            k.box([W, 0.045, 0.034], tread, { at: [0, Math.sin(a) * rr, Math.cos(a) * rr], rot: [Math.PI / 2 - a, 0, 0], finish: "sheen" });
          }
          for (const dx of [-W * 0.45, W * 0.45]) k.torus(R - 0.06, 0.016, olive, { at: [dx, 0, 0], rot: [0, Math.PI / 2, 0], seg: [5, 40], finish: "sheen" });
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2 + 0.15;
            const rr = R - 0.07;
            k.box([W * 0.72, 0.02, 0.08], olive, { at: [0, Math.sin(a) * rr, Math.cos(a) * rr], rot: [Math.PI / 2 - a, 0, 0], finish: "sheen" });
          }
        }));
        // the drive pod sits at the low front of the hoop, its bottom against the rim, leaning with it
        const px = s * (xc - 0.31 * Math.sin(phi)), py = yc - 0.31 * Math.cos(phi);
        k.group([px, py, 0.08], [0, 0, th], undefined, () => {
          k.box([0.17, 0.25, 0.36], silver, { round: 0.04, finish: "sheen" });
          k.cyl(0.055, 0.03, dark, { at: [-s * 0.09, 0.02, 0.04], rot: [0, 0, Math.PI / 2], seg: 12, finish: "sheen" });
          k.box([0.12, 0.08, 0.2], shade(silver, 0.8), { at: [0, 0.16, -0.04], round: 0.03, finish: "sheen" });
        });
        // (short struts: from inside the pod to inside the body)
        for (const z of [0.18, 0.06, -0.06]) k.rod([px - s * 0.07, py + 0.06, z], [s * 0.15, 0.34, z * 0.5], 0.012, metal, { finish: "sheen" });
      });
      k.sphere(0.13, olive, { at: [0, 0.38, 0.04], scale: [1.4, 0.8, 1.1], seg: [14, 10], finish: "sheen" });
      k.box([0.24, 0.09, 0.22], dark, { at: [0, 0.26, 0.02], round: 0.03, finish: "sheen" });
      k.box([0.1, 0.08, 0.12], shade(olive, 0.8), { at: [0, 0.31, -0.12], round: 0.02, finish: "sheen" });
      k.pair((s) => k.sphere(0.022, C.red, { at: [s * 0.04, 0.4, 0.15], finish: "glow", seg: [6, 4] }));
      k.pair((s) => {
        // each fan of 12 tubes is held on a mount from the shoulder of the body, against a plate behind it
        k.box([0.24, 0.04, 0.12], shade(olive, 0.9), { at: [s * 0.2, 0.465, 0], round: 0.01, finish: "sheen" });
        k.box([0.18, 0.12, 0.06], shade(olive, 0.85), { at: [s * 0.26, 0.52, -0.07], round: 0.01, finish: "sheen" });
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) {
            k.cyl(0.016, 0.17, "#6a6d68", { at: [s * (0.2 + c * 0.04), 0.5 + r * 0.04 + c * 0.012, 0.0], rot: [Math.PI / 2 - 0.5, 0, -s * 0.35], seg: 6, finish: "sheen" });
          }
        }
      });
      k.rod([0.04, 0.47, 0.0], [0.04, 0.72, -0.1], 0.008, metal, { finish: "sheen" });
      return;
    }
    case "vulture":
    case "hyena": {
      // A droid starfighter on the folded struts of its wings (the book's walking Vulture and Hyena): a long hull with its sensor eye and
      // twin cannons ahead, fins behind, and four jointed legs; the bomber is fatter, with its bomb bay slung underneath
      const bomber = kind === "hyena";
      const hull = bomber ? "#6a6f66" : "#8a8f86";
      const y = 0.38;
      k.capsule(bomber ? 0.14 : 0.1, bomber ? 0.5 : 0.42, hull, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: 12, finish: "sheen" });
      k.sphere(0.04, C.red, { at: [0, y + 0.02, bomber ? 0.34 : 0.3], finish: "glow", seg: [8, 6] });
      k.pair((s) => k.cyl(0.015, 0.28, "#15171b", { at: [s * 0.09, y - 0.03, 0.38], rot: [Math.PI / 2, 0, 0], seg: 6 }));
      k.pair((s) => k.box([0.02, 0.2, 0.22], hull, { at: [s * 0.09, y + 0.1, -0.27], rot: [0, 0, s * 0.35], round: 0.006, finish: "sheen" }));
      if (bomber) k.capsule(0.075, 0.3, "#4a4f46", { at: [0, y - 0.17, 0], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "sheen" });
      k.pair((s) => {
        kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.1, y - 0.04, 0.17], [s * 0.3, y + 0.02, 0.2], [s * 0.38, 0.02, 0.24], 0.022, "#4a4f46", { along: 4, around: 6, finish: "sheen" });
        kneed(k, s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.1, y - 0.04, -0.17], [s * 0.3, y + 0.02, -0.2], [s * 0.38, 0.02, -0.24], 0.022, "#4a4f46", { along: 4, around: 6, finish: "sheen" });
      });
      return;
    }
    case "persuader": {
      // An NR-N99 persuader: a droid's torso, head and twin cannons on a tracked tank chassis
      const hull = "#5b6168";
      k.pair((s) => {
        k.box([0.16, 0.2, 0.92], dark, { at: [s * 0.3, 0.12, 0], round: 0.06, finish: "sheen" });
        for (let i = 0; i < 5; i++) k.cyl(0.075, 0.18, metal, { at: [s * 0.3, 0.1, -0.36 + i * 0.18], rot: [0, 0, Math.PI / 2], seg: 10, finish: "sheen" });
      });
      k.box([0.6, 0.18, 0.8], hull, { at: [0, 0.3, 0], round: 0.06, finish: "sheen" });
      k.box([0.42, 0.34, 0.3], hull, { at: [0, 0.55, 0.05], round: 0.08, finish: "sheen" });
      k.sphere(0.1, dark, { at: [0, 0.8, 0.08], scale: [1, 0.85, 1.1], seg: [12, 8], finish: "sheen" });
      k.pair((s) => k.sphere(0.02, C.red, { at: [s * 0.04, 0.81, 0.17], finish: "glow", seg: [6, 4] }));
      k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.26, 0.64, 0.05], () => {
        k.box([0.1, 0.14, 0.14], shade(hull, 0.8), { at: [s * 0.27, 0.62, 0.05], round: 0.03, finish: "sheen" });
        k.cyl(0.04, 0.5, "#15171b", { at: [s * 0.3, 0.6, 0.34], rot: [Math.PI / 2, 0, 0], seg: 8 });
      }));
      return;
    }
    case "probe": {
      // A floating ball with an eye and antennae, and limbs hanging below it
      k.sphere(0.2, dark, { at: [0, 1.0, 0], seg: [16, 12], finish: "sheen" });
      k.torus(0.2, 0.025, metal, { at: [0, 1.0, 0], rot: [Math.PI / 2, 0, 0], finish: "sheen", seg: [6, 20] });
      for (let i = 0; i < 3; i++) k.sphere(0.03, i ? C.amber : C.red, { at: [Math.sin(i * 0.6 - 0.6) * 0.19, 1.03, Math.cos(i * 0.6 - 0.6) * 0.19], finish: "glow", seg: [8, 6] });
      // (the arms hang and sway as it floats)
      for (let i = 0; i < 5; i++) {
        const a = i * 1.256;
        k.limb([LIMB.armR, LIMB.armL, LIMB.legR, LIMB.legL, LIMB.armR][i], [Math.sin(a) * 0.12, 0.86, Math.cos(a) * 0.12], () => k.tube([[Math.sin(a) * 0.12, 0.86, Math.cos(a) * 0.12], [Math.sin(a) * 0.2, 0.6, Math.cos(a) * 0.2], [Math.sin(a) * 0.16, 0.32, Math.cos(a) * 0.16]], 0.012, metal, { along: 6, around: 4, finish: "sheen" }));
      }
      k.pair((s) => k.cyl(0.006, 0.4, metal, { at: [s * 0.08, 1.35, -0.04], rot: [0, 0, s * 0.3], seg: 4 }));
      return;
    }
    case "gonk": {
      k.box([0.34, 0.42, 0.3], "#8a8f86", { at: [0, 0.5, 0], round: 0.08, finish: "sheen" });
      k.box([0.36, 0.06, 0.32], "#5a5f58", { at: [0, 0.73, 0], round: 0.02 });
      k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.12, 0.3, 0], () => {
        k.box([0.08, 0.3, 0.12], "#5a5f58", { at: [s * 0.12, 0.15, 0], round: 0.03, finish: "sheen" });
        k.box([0.12, 0.05, 0.18], "#3a3f38", { at: [s * 0.12, 0.025, 0.02], round: 0.02 });
      }));
      k.sphere(0.02, C.green, { at: [0.08, 0.6, 0.155], finish: "glow", seg: [6, 4] });
      return;
    }
    case "mouse":
      k.box([0.26, 0.14, 0.36], dark, { at: [0, 0.1, 0], round: 0.05, finish: "sheen" });
      k.box([0.2, 0.04, 0.2], metal, { at: [0, 0.18, -0.04], round: 0.015, finish: "sheen" });
      k.sphere(0.02, C.red, { at: [0, 0.13, 0.19], finish: "glow", seg: [6, 4] });
      return;
    case "pit":
      k.pair((s) => kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.06, 0.36, 0], [s * 0.1, 0.18, 0.05], [s * 0.08, 0.02, 0], 0.02, "#a8763a", { along: 4, around: 5, finish: "sheen" }));
      k.box([0.12, 0.18, 0.1], "#a8763a", { at: [0, 0.44, 0], round: 0.03, finish: "sheen" });
      k.cyl(0.16, 0.04, "#a8763a", { at: [0, 0.6, 0.02], rot: [0.3, 0, 0], seg: 18, finish: "sheen" });
      k.sphere(0.03, C.red, { at: [0, 0.6, 0.12], finish: "glow", seg: [6, 4] });
      return;
    case "medical": {
      k.lathe([[0.12, 0.05], [0.14, 0.1], [0.12, 0.5], [0.16, 0.7], [0.16, 0.9], [0.1, 1.0], [0, 1.02]], "#c9cdd2", { seg: 14, finish: "sheen" });
      k.cyl(0.11, 0.3, "#9fe7ff", { at: [0, 0.78, 0.02], seg: 14, finish: "glass" });
      k.sphere(0.1, "#c9cdd2", { at: [0, 1.1, 0], scale: [0.9, 1.2, 0.9], finish: "sheen", seg: [12, 10] });
      k.pair((s) => {
        k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.15, 0.88, 0], () => k.tube([[s * 0.15, 0.88, 0], [s * 0.25, 0.7, 0.05], [s * 0.22, 0.55, 0.18]], 0.02, metal, { along: 6, around: 5, finish: "sheen" }));
        k.sphere(0.022, "#58c98b", { at: [s * 0.04, 1.12, 0.09], finish: "glow", seg: [6, 4] });
      });
      return;
    }
    case "ig":
    case "hk":
    case "kx": {
      // A tall thin frame; an assassin droid's head a stack of discs, a security droid's a flat oval
      const frame = kind === "ig" ? "#5a5f66" : kind === "hk" ? "#8a4a3a" : "#24272b";
      k.group(undefined, undefined, kind === "kx" ? 1.2 : 1.1, () => {
        k.pair((s) => {
          kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.07, 0.56, 0], [s * 0.09, 0.3, 0.04], [s * 0.07, 0.06, 0], 0.025, frame, { along: 4, around: 6, finish: "sheen" }, () => k.box([0.06, 0.04, 0.16], frame, { at: [s * 0.07, 0.02, 0.03], round: 0.015, finish: "sheen" }));
          k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.17, 0.9, 0], () => k.tube([[s * 0.17, 0.9, 0], [s * 0.21, 0.66, 0.0], [s * 0.2, 0.46, 0.06]], 0.022, frame, { along: 6, around: 6, finish: "sheen" }));
        });
        k.lathe([[0.1, 0.52], [0.12, 0.6], [0.16, 0.78], [0.19, 0.9], [0.06, 0.96]], frame, { seg: 12, finish: "sheen", scale: [1, 1, 0.65] });
        if (kind === "ig") {
          k.cyl(0.02, 0.14, frame, { at: [0, 1.02, 0], seg: 6 });
          for (const [y, r] of [[1.1, 0.09], [1.16, 0.07], [1.21, 0.05]]) k.cyl(r, 0.04, frame, { at: [0, y, 0], seg: 14, finish: "sheen" });
          for (let i = 0; i < 3; i++) k.sphere(0.012, C.red, { at: [Math.sin(i * 2.1) * 0.09, 1.1, Math.cos(i * 2.1) * 0.09], finish: "glow", seg: [6, 4] });
          k.rod([-0.25, 0.48, 0.1], [-0.25, 1.0, 0.3], 0.018, "#15171b", { square: true, finish: "sheen" });
        } else {
          k.sphere(0.11, frame, { at: [0, 1.06, 0], scale: [1.05, 0.85, 1.15], finish: "sheen", seg: [14, 10] });
          k.pair((s) => k.sphere(0.018, kind === "hk" ? "#ffd23f" : "#f5f5f5", { at: [s * 0.04, 1.07, 0.11], finish: "glow", seg: [6, 4] }));
        }
      });
      return;
    }
    case "spider": {
      k.sphere(0.24, "#5a5f58", { at: [0, 0.7, 0], seg: [16, 12], finish: "sheen" });
      for (let i = 0; i < 4; i++) {
        const a = i * 1.571 + 0.785;
        kneed(k, quarterLeg(a), [Math.sin(a) * 0.15, 0.65, Math.cos(a) * 0.15], [Math.sin(a) * 0.4, 0.75, Math.cos(a) * 0.4], [Math.sin(a) * 0.5, 0.02, Math.cos(a) * 0.5], 0.03, "#3a3f38", { along: 5, around: 6, finish: "sheen" });
      }
      k.cyl(0.03, 0.5, "#15171b", { at: [0, 0.7, 0.35], rot: [Math.PI / 2, 0, 0], seg: 8 });
      k.sphere(0.04, C.red, { at: [0, 0.78, 0.2], finish: "glow", seg: [6, 4] });
      return;
    }
    case "junk": {
      for (let i = 0; i < 6; i++) k.box([0.2 + (i % 3) * 0.06, 0.16, 0.18], ["#6a5a4a", "#59636d", "#8a6a3a"][i % 3], { at: [Math.sin(i) * 0.12, 0.2 + i * 0.13, Math.cos(i * 1.7) * 0.06], rot: [i * 0.4, i, i * 0.2], round: 0.03, finish: "sheen" });
      k.sphere(0.03, C.amber, { at: [0.05, 0.98, 0.12], finish: "glow", seg: [6, 4] });
      return;
    }
    case "service": {
      k.lathe([[0.18, 0.06], [0.2, 0.1], [0.16, 0.5], [0.12, 0.7], [0, 0.72]], "#8a8f96", { seg: 16, finish: "sheen" });
      k.cyl(0.2, 0.03, metal, { at: [0, 0.82, 0.04], seg: 18, finish: "sheen" });
      k.sphere(0.09, "#5a5f66", { at: [0, 0.82, 0], half: true, seg: [12, 6], finish: "sheen" });
      k.sphere(0.022, C.glow, { at: [0, 0.85, 0.08], finish: "glow", seg: [6, 4] });
      for (let i = 0; i < 3; i++) k.cyl(0.04, 0.04, "#2b2f36", { at: [Math.sin(i * 2.1) * 0.13, 0.04, Math.cos(i * 2.1) * 0.13], rot: [Math.PI / 2, 0, 0], seg: 10 });
      return;
    }
    default: {
      // A sensor head on four legs, two lights for eyes
      k.sphere(0.22, dark, { at: [0, 0.82, 0], seg: [16, 12], finish: "sheen" });
      k.torus(0.22, 0.02, metal, { at: [0, 0.82, 0], rot: [Math.PI / 2, 0, 0], finish: "sheen", seg: [6, 20] });
      k.sphere(0.035, C.red, { at: [-0.08, 0.86, 0.19], finish: "glow", seg: [8, 6] });
      k.sphere(0.028, C.amber, { at: [0.09, 0.84, 0.2], finish: "glow", seg: [8, 6] });
      for (let i = 0; i < 4; i++) {
        const a = i * 1.571 + 0.785;
        kneed(k, quarterLeg(a), [Math.sin(a) * 0.1, 0.7, Math.cos(a) * 0.1], [Math.sin(a) * 0.24, 0.4, Math.cos(a) * 0.24], [Math.sin(a) * 0.26, 0.02, Math.cos(a) * 0.26], 0.022, metal, { along: 4, around: 5, finish: "sheen" });
      }
      k.cyl(0.008, 0.3, metal, { at: [0.06, 1.15, 0], seg: 4 });
    }
  }
}

// How far the hailfire's hoops lean out at the top (radians; the user: 25 degrees)
export const HAILFIRE_CAMBER = (25 * Math.PI) / 180;
// How big a droid is (2026-11-04; the user: "there seem to be a number of SIGNIFICANT mis-matches" in the scales of droids). A figure of scale 1 is
// 67 inches (1.702 m) tall and 1.21 units high (lookOf), so 1 m is UNITS_PER_M units. Each series is built at a size of its own (a probe's ball
// floated at 1.5, a B1 stood shorter than a person), so a droid is scaled after it is built to the stature it has in the books or the films:
// DROID_METRES (the stat block's text where it gives one: the pit droid "1.19 meters tall", the Viper "1.6 meters in height", the JK-13
// "chest-high"; otherwise the canon height, from the films and the encyclopaedias as I remember them: the one place to adjust them)
export const UNITS_PER_M = 1.21 / 1.702;
export const DROID_METRES: Record<string, number> = {
  astromech: 1.09, r5: 1.12, bb: 0.67, protocol: 1.67, b1: 1.91, bx: 1.91, tactical: 1.9, b2: 1.95, destroyer: 1.83, probe: 1.6, gonk: 1.2,
  mouse: 0.25, pit: 1.19, medical: 1.2, ig: 1.96, hk: 1.96, kx: 2.16, spider: 1.9, junk: 1.5, service: 1.2, hailfire: 5.5, vulture: 2.4,
  hyena: 2.6, persuader: 3.0,
};
// (a rule's size is the space it takes, not how tall it stands: what the stat block's size changes is the footprint ring and, for a series
// that serves several sizes, how big this one is)
const SIZE_METRES: Record<string, number> = { tiny: 0.5, small: 1.0, medium: 1.75, large: 2.8, huge: 4.6, gargantuan: 7 };
export function droidStature(series: string, name: string, size = ""): number {
  const sz = size.toLowerCase();
  if (series === "probe") return sz === "tiny" ? 0.6 : sz === "small" ? 0.9 : DROID_METRES.probe;
  if (series === "junk") return sz === "huge" ? 4.5 : sz === "large" ? 3 : DROID_METRES.junk;
  if (series === "spider" && /jk-13|jk-series/i.test(name)) return 1.2;
  return DROID_METRES[series] ?? SIZE_METRES[sz] ?? SIZE_METRES.medium;
}
// The series a droid is drawn as: what its name says, else what the token says it is
export function droidSeries(kind: string, name: string): string {
  const series = droidKind(name || kind);
  return series === "generic" && kind === "astromech" ? "astromech" : series === "generic" && kind === "battledroid" ? "b1" : series;
}
// How high a figure stands (units), for what is put over its head (its name, its hit points, what it says): a droid's own height, a war machine's,
// else a person's or a beast's by whether it is large
export function figureTop(kind: string, name: string, size = "", large = false): number {
  if (kind === "astromech" || kind === "battledroid" || kind === "droid") {
    const machine = constructKind(name);
    if (machine) return machineFit(machine, name).h;
    return droidStature(droidSeries(kind, name), name, size) * UNITS_PER_M;
  }
  // (a beast at its own size: beastScale)
  if (kind === "beast" || kind === "horror") return beastBuilt(creaturePlan(name, "", size)).h * beastScale(name, "", size);
  // (a person's head stands on a neck since 2026-12-03: its top 2.4 cm higher; 2 lower since 2026-12-04, a shorter neck)
  return large ? 1.88 : 1.204;
}
// How big a person's head is against the head the parts were made for (2026-12-03: a tenth smaller, on a longer neck)
export const HEAD_SCALE = 0.9;
// How wide the ring under a figure is, against a medium one's: the footprint its size takes
export const FOOT: Record<string, number> = { tiny: 0.6, small: 0.9, medium: 1, large: 1.5, huge: 2.2, gargantuan: 3 };
// How high a series stands as it is built (its top, in units): measured from the model itself, once. (A protocol droid is a person: it is
// built at 1.02 of a person's height and whatever sculpted body is in, so it is not measured.)
const BUILT = new Map<string, number>([["protocol", 1.234 * 1.02]]);
export function droidBuilt(series: string): number {
  let h = BUILT.get(series);
  if (h === undefined) {
    const k = new Kit();
    k.animated = true;
    buildDroid(k, series, series);
    const b = new THREE.Box3();
    for (const p of k.parts) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox!); }
    h = b.max.y;
    BUILT.set(series, h);
  }
  return h;
}

// ---------------------------------------------------------------------------------------------
// Creatures, by body plan. The well-known beasts of the setting are matched by name; the rest
// get a plan from what the stat block says they are and how big, varied by their name.
// ---------------------------------------------------------------------------------------------

type QuadHead = "long" | "blunt" | "cat" | "dog" | "rhino" | "reptile" | "boar";
export type Plan =
  | { plan: "quad"; len: number; h: number; girth: number; head: QuadHead; horns?: "curl" | "forward" | "back" | "tusks"; tail: number; fur?: boolean; legs?: number; color: string; belly?: string; spikes?: boolean; neck?: number; stripes?: string; sprawl?: boolean }
  | { plan: "brute"; bulk: number; arms: number; head: "rancor" | "ape" | "wampa" | "horned"; color: string; fur?: boolean }
  | { plan: "runner"; head: "bird" | "lizard" | "tauntaun"; color: string; crest?: string; fur?: boolean }
  | { plan: "serpent"; len: number; r: number; head: "dragon" | "maw" | "fish" | "snake"; legs?: number; color: string; belly?: string }
  | { plan: "flyer"; span: number; head: "bat" | "bird" | "dragon" | "manta"; color: string; perch?: boolean }
  | { plan: "bug"; legs: number; color: string; mantis?: boolean; h: number }
  | { plan: "tentacles"; count: number; color: string; eye?: boolean; maw?: boolean; ground?: boolean }
  | { plan: "critter"; kind: "rat" | "frog" | "lizard" | "cat" | "rabbit" | "bird" | "monkey" | "hippo" | "bug"; color: string }
  | { plan: "slug"; color: string; hutt?: boolean }
  | { plan: "spirit"; color: string }
  | { plan: "plant"; kind: "tree" | "shrub" | "vines" | "flytrap"; color: string };

const BEASTS: [RegExp, Plan][] = [
  [/bantha/, { plan: "quad", len: 0.8, h: 0.45, girth: 0.34, head: "blunt", horns: "curl", tail: 0.25, fur: true, color: "#7a5c40" }],
  [/dewback/, { plan: "quad", len: 0.9, h: 0.22, girth: 0.24, head: "reptile", tail: 0.8, color: "#6f7a5a", belly: "#a9a07a", sprawl: true }],
  [/reek/, { plan: "quad", len: 0.85, h: 0.42, girth: 0.32, head: "rhino", horns: "forward", tail: 0.3, color: "#8a6a5a", belly: "#b09a7a" }],
  [/ronto|fambaa|ghest|scrange/, { plan: "quad", len: 0.9, h: 0.5, girth: 0.36, head: "reptile", tail: 0.6, color: "#8a7a6a", belly: "#b5a890", neck: 1.4 }],
  [/eopie|fathier|aryx|katarn/, { plan: "quad", len: 0.75, h: 0.55, girth: 0.22, head: "long", tail: 0.35, color: "#c9b8a0", neck: 1.3 }],
  [/shaak|nerf|moof|hrumph|happabore|woodoo/, { plan: "quad", len: 0.75, h: 0.32, girth: 0.3, head: "blunt", horns: "back", tail: 0.15, fur: true, color: "#8a6a4a" }],
  [/nexu|tusk cat|vornskr|tuk'ata|loth|maalraas|veermok|narglatch|voxyn/, { plan: "quad", len: 0.7, h: 0.3, girth: 0.17, head: "cat", tail: 0.6, color: "#b08a5a", stripes: "#3a2a1a", spikes: true }],
  [/kath hound|massiff|anooba|sibian|vulptex|gutkurr|boar-wolf|hound/, { plan: "quad", len: 0.65, h: 0.3, girth: 0.18, head: "dog", tail: 0.35, fur: true, color: "#6a5a4a", spikes: true }],
  [/boar|zalaaca|lylek|blurrg/, { plan: "quad", len: 0.7, h: 0.32, girth: 0.25, head: "boar", horns: "tusks", tail: 0.2, color: "#5a4a3a" }],
  [/rancor/, { plan: "brute", bulk: 1.35, arms: 2, head: "rancor", color: "#6b5a48" }],
  [/wampa/, { plan: "brute", bulk: 1.15, arms: 2, head: "wampa", color: "#ece8e0", fur: true }],
  [/gundark/, { plan: "brute", bulk: 1.0, arms: 4, head: "ape", color: "#6b5a48" }],
  [/terentatek|rakghoul|flesh raider|sando/, { plan: "brute", bulk: 1.05, arms: 2, head: "horned", color: "#6a5a5a" }],
  [/tauntaun/, { plan: "runner", head: "tauntaun", color: "#c9c4b8", fur: true }],
  [/kaadu/, { plan: "runner", head: "bird", color: "#d9b84a" }],
  [/varactyl|dragonsnake/, { plan: "runner", head: "lizard", color: "#5f8f4e", crest: "#d9752b" }],
  [/krayt/, { plan: "serpent", len: 1.8, r: 0.16, head: "dragon", legs: 6, color: "#c9b48a", belly: "#e0d2b0" }],
  [/exogorth|mole serpent|war wyrm|bor gullet/, { plan: "serpent", len: 2.0, r: 0.2, head: "maw", color: "#6a6a62" }],
  [/opee|sea killer|aiwha/, { plan: "serpent", len: 1.4, r: 0.18, head: "fish", color: "#a86a3a" }],
  [/hssiss|snake|serpent/, { plan: "serpent", len: 1.3, r: 0.1, head: "snake", color: "#3f6a3a" }],
  [/mynock/, { plan: "flyer", span: 0.9, head: "manta", color: "#4a4a50" }],
  [/porg/, { plan: "flyer", span: 0.4, head: "bird", color: "#e8dcc8", perch: true }],
  [/condor dragon|battle hydra/, { plan: "flyer", span: 1.8, head: "dragon", color: "#7a5a4a" }],
  [/hawk-bat|bogwing|shyrack|sketto|stintaril/, { plan: "flyer", span: 0.9, head: "bat", color: "#5a4a4a" }],
  [/geejaw|jubba|pelko|steelpecker|twirrl|whisper|flutterplume|convor|bird/, { plan: "flyer", span: 0.7, head: "bird", color: "#5a7a9a" }],
  [/acklay/, { plan: "bug", legs: 6, color: "#6f8a4a", mantis: true, h: 0.7 }],
  [/spider|kinrath|knobby/, { plan: "bug", legs: 8, color: "#d9d4c8", h: 0.35 }],
  [/fexian|orbalisk|brain worm|pelko|rock wart|k'lor/, { plan: "critter", kind: "bug", color: "#4a5a3a" }],
  [/dianoga/, { plan: "tentacles", count: 7, color: "#6a5a7a", eye: true }],
  [/rathtar/, { plan: "tentacles", count: 9, color: "#8a3a2a", maw: true }],
  [/sarlacc/, { plan: "tentacles", count: 8, color: "#c9a07a", maw: true, ground: true }],
  [/womp rat|hive rat|scurrier|greysor|rat/, { plan: "critter", kind: "rat", color: "#6a5a4a" }],
  [/worrt|clodhopper/, { plan: "critter", kind: "frog", color: "#7a6a3a" }],
  // (the monkey-lizard first: its name ends in "lizard")
  [/monkey-lizard|kowakian/, { plan: "critter", kind: "monkey", color: "#c9a06a" }],
  [/ysalamir|gizka|lizard(?!-)|mucous salamander/, { plan: "critter", kind: "lizard", color: "#7a8a5a" }],
  [/jakrab|vulptex/, { plan: "critter", kind: "rabbit", color: "#b8a080" }],
  [/nuna/, { plan: "critter", kind: "bird", color: "#9a7a5a" }],
  [/mott|steep|swamp slug|spotlight sloth/, { plan: "critter", kind: "hippo", color: "#7a6a6a" }],
  [/hutt/, { plan: "slug", color: "#7c8a4a", hutt: true }],
  [/slug|wyyyschokk|worm/, { plan: "slug", color: "#7a6a5a" }],
  [/spirit|abeloth|manifestation|vessel|starweird|ghost/, { plan: "spirit", color: "#9a7aff" }],
  [/\btree\b/, { plan: "plant", kind: "tree", color: "#4a6a3a" }],
  [/shrub/, { plan: "plant", kind: "shrub", color: "#4a7a3a" }],
  [/vines/, { plan: "plant", kind: "vines", color: "#3a6a3a" }],
  [/carnivorous plant|plant/, { plan: "plant", kind: "flytrap", color: "#5a8a3a" }],
];

export const NATURAL = ["#6a5a4a", "#7a6a52", "#5a5a52", "#8a7a5a", "#4a5a42", "#7a5a4a", "#5a4a5a"];

export function creaturePlan(name: string, creature = "", size = ""): Plan {
  const n = name.toLowerCase();
  const found = BEASTS.find(([re]) => re.test(n));
  if (found) return found[1];
  const color = pickOf(NATURAL, name);
  const c = creature.toLowerCase();
  if (/undead|elemental/.test(c)) return { plan: "spirit", color: "#9a7aff" };
  if (/plant|tree/.test(c)) return { plan: "plant", kind: hue(name) % 2 ? "shrub" : "flytrap", color: "#4a7a3a" };
  if (/aberration/.test(c)) return hue(name) % 2 ? { plan: "tentacles", count: 6, color: "#5b3b6b", eye: true } : { plan: "brute", bulk: 1, arms: 2, head: "horned", color: "#5b4b5b" };
  if (/tiny/i.test(size)) return { plan: "critter", kind: (["rat", "lizard", "frog", "rabbit"] as const)[hue(name) % 4], color };
  const heads: QuadHead[] = ["dog", "cat", "long", "reptile", "boar", "blunt"];
  return { plan: "quad", len: 0.7, h: 0.32, girth: 0.22, head: heads[hue(name) % heads.length], tail: 0.4, fur: hue(name) % 3 === 0, color };
}

// Beasts at their size (2026-11-06, the user: "Analyse beast & mounts scales against SW5e rules/lore & star wars images & web search results"). They were
// all drawn at one size, half as big again for any size from Large up, so a Huge bantha or rancor stood no taller than a Large tauntaun. Now each is
// scaled to how big it is: the setting's own figure for the grown beast where there is one (Wookieepedia's, through its archivum.wiki mirror, and the
// Star Wars fiction reference's list of domesticated creatures, 2026-11-06), the height to the top of its back or head, or nose to tail for what is
// long and low (a womp rat) and wingtip to wingtip for what flies; a stat block of another size (an adolescent, an ancient) is that much smaller or
// bigger by the squares its size takes; else the height its size gives. A beast never spans more than its size's room allows on the map (MAX_SPAN:
// a greater krayt dragon is far longer in the films than the map can hold). The SW5e sizes are those of shared/data/sw5e/monsters.json.
type SizeCat = "tiny" | "small" | "medium" | "large" | "huge" | "gargantuan";
const SIZE_STEP: Record<SizeCat, number> = { tiny: 0.5, small: 0.75, medium: 1, large: 2, huge: 3, gargantuan: 4 };
const BEAST_METRES: [RegExp, { m: number; at: SizeCat; long?: boolean }][] = [
  [/bantha/, { m: 2.5, at: "huge" }],
  [/dewback/, { m: 1.8, at: "large" }],
  [/reek/, { m: 2.24, at: "huge" }],
  [/ronto/, { m: 4.25, at: "huge" }],
  [/fambaa/, { m: 5, at: "huge" }],
  [/falumpaset/, { m: 3, at: "large" }],
  [/eopie/, { m: 2.2, at: "large" }],
  [/fathier/, { m: 3, at: "large" }],
  [/aryx/, { m: 1.9, at: "large" }],
  [/shaak/, { m: 1.8, at: "large" }],
  [/nerf/, { m: 2, at: "large" }],
  [/blurrg/, { m: 2.6, at: "large" }],
  [/nexu/, { m: 1, at: "medium" }],
  [/massiff|kath hound/, { m: 0.95, at: "small" }],
  [/anooba/, { m: 1, at: "medium" }],
  [/loth|tooka/, { m: 0.45, at: "tiny" }],
  [/rancor/, { m: 5, at: "huge" }],
  [/wampa/, { m: 3, at: "large" }],
  [/tauntaun/, { m: 2.5, at: "large" }],
  [/kaadu/, { m: 2.1, at: "large" }],
  [/varactyl/, { m: 4, at: "large" }],
  [/acklay/, { m: 3.05, at: "huge" }],
  [/womp rat/, { m: 2, at: "medium", long: true }],
  [/mynock/, { m: 1, at: "small", long: true }],
  [/aiwha/, { m: 9, at: "huge", long: true }],
];
// (with no figure of its own: the height its size gives, or the length for what is long and low and the span of what flies)
const SIZE_TALL: Record<SizeCat, number> = { tiny: 0.35, small: 0.8, medium: 1.4, large: 2.4, huge: 4.5, gargantuan: 8 };
const SIZE_LONG: Record<SizeCat, number> = { tiny: 0.6, small: 1.2, medium: 2.2, large: 4, huge: 8, gargantuan: 14 };
// (the most a beast of a size spans on the map, in units: a little past the squares it takes)
const MAX_SPAN: Record<SizeCat, number> = { tiny: 0.9, small: 1.4, medium: 2.4, large: 4.4, huge: 6.5, gargantuan: 11 };
export const sizeCat = (size: string): SizeCat | undefined => (["tiny", "small", "medium", "large", "huge", "gargantuan"] as SizeCat[]).find((c) => size.toLowerCase().includes(c));
// How big a creature is meant to be: metres, and whether that is its length (or span) rather than its height
export function beastMetres(name: string, size = ""): { m: number; long: boolean; cat: SizeCat } {
  const n = name.toLowerCase();
  const cat = sizeCat(size);
  const lore = BEAST_METRES.find(([re]) => re.test(n))?.[1];
  if (lore) {
    const k = cat ? Math.max(0.15, Math.min(2, SIZE_STEP[cat] / SIZE_STEP[lore.at])) : 1;
    return { m: lore.m * k, long: !!lore.long, cat: cat ?? lore.at };
  }
  const c = cat ?? "medium";
  const plan = creaturePlan(name, "", size);
  const long = plan.plan === "serpent" || (plan.plan === "flyer" && !plan.perch);
  return { m: long ? SIZE_LONG[c] : SIZE_TALL[c], long, cat: c };
}
// How a body plan is built: its height (units, the top of it) and its longest span across (nose to tail, or wing to wing), measured once
const BEAST_BUILT = new Map<string, { h: number; span: number }>();
export function beastBuilt(p: Plan): { h: number; span: number } {
  // (measured again once the sculpted creature parts are in: interiors/body.ts creatureParts)
  const key = `${JSON.stringify(p)}:${creatureParts() ? 1 : 0}`;
  let b = BEAST_BUILT.get(key);
  if (!b) {
    const k = new Kit();
    k.animated = true;
    buildCreature(k, p, 0);
    const box = new THREE.Box3();
    for (const part of k.parts) { part.geo.computeBoundingBox(); box.union(part.geo.boundingBox!); }
    b = box.isEmpty() ? { h: 1, span: 1 } : { h: Math.max(0.05, box.max.y), span: Math.max(0.05, box.max.x - box.min.x, box.max.z - box.min.z) };
    BEAST_BUILT.set(key, b);
  }
  return b;
}
// The scale a beast is drawn at (models.tsx Figure, its seat for a rider: seatFor)
export function beastScale(name: string, creature = "", size = ""): number {
  const plan = creaturePlan(name, creature, size);
  const built = beastBuilt(plan);
  const want = beastMetres(name, size);
  const s = (want.m * UNITS_PER_M) / (want.long ? built.span : built.h);
  return Math.max(0.15, Math.min(s, MAX_SPAN[want.cat] / built.span));
}

// What a creature's hide is drawn in (Kit.dress): fur with its shells, scales, a carapace's plate, a thick hide's leather, or skin
export function hideOf(p: Plan): Finish {
  if ("fur" in p && p.fur) return "fur";
  switch (p.plan) {
    case "quad": return p.head === "reptile" ? "scales" : p.head === "rhino" || p.head === "boar" || p.head === "blunt" ? "leather" : "skin";
    case "brute": return "leather";
    case "runner": return p.head === "lizard" ? "scales" : "skin";
    case "serpent": return p.head === "fish" ? "skin" : "scales";
    case "bug": return "plate";
    case "critter": return p.kind === "rat" || p.kind === "rabbit" || p.kind === "bird" ? "fur" : p.kind === "lizard" || p.kind === "monkey" ? "scales" : p.kind === "bug" ? "plate" : "skin";
    case "flyer": return p.head === "bird" ? "fur" : "leather";
    case "slug":
    case "tentacles": return "skin";
    default: return "matte";
  }
}
export function buildCreature(k: Kit, p: Plan, seed: number) {
  const before = k.dress;
  const hide = hideOf(p);
  if (hide !== "matte") k.dress = { ...before, [p.color]: hide, ...("belly" in p && p.belly ? { [p.belly]: hide === "fur" ? "fur" : "skin" } : {}) };
  creatureBody(k, p, seed);
  k.dress = before;
}
function creatureBody(k: Kit, p: Plan, seed: number) {
  switch (p.plan) {
    case "quad": return quadruped(k, p, seed);
    case "brute": return brute(k, p, seed);
    case "runner": return runner(k, p, seed);
    case "serpent": return serpent(k, p);
    case "flyer": return flyer(k, p);
    case "bug": return bug(k, p);
    case "tentacles": return tentacles(k, p);
    case "critter": return critter(k, p, seed);
    case "slug": return slug(k, p);
    case "spirit": return spirit(k, p);
    case "plant": return plant(k, p, seed);
  }
}

// A beast on four (or six) legs, facing +z
function quadruped(k: Kit, p: Extract<Plan, { plan: "quad" }>, seed: number) {
  const { len, h, girth, color } = p;
  const belly = p.belly ?? shade(color, 1.18);
  const y = h + girth * 0.55;
  const front = len / 2;
  // (a sculpted barrel with the shoulders, ribs and haunches, the underside in the belly's colour; legs with a hoof, a paw or a reptile's foot,
  // fitted to the hip, the knee and the ankle: interiors/body.ts; the capsules and tubes until it is in)
  const beasts = creatureParts();
  const barrel = beasts?.quad_body;
  const kind = p.head === "reptile" ? "foot" : p.head === "cat" || p.head === "dog" ? "paw" : "hoof";
  const thigh = beasts?.quad_thigh;
  const shin = beasts?.[`quad_${kind}`];
  if (barrel) mould(k, barrel, color, "#e8dcc0", { at: [0, y, 0], scale: [girth / 0.3, girth / 0.3, (len + girth * 2) / 1.2] }, { 2: { color: p.belly ?? color } });
  else if (p.fur) k.blob(girth * 1.12, color, { at: [0, y, 0], smooth: true, rough: 0.16, seed, squash: [1, 0.92, (len + girth * 1.4) / (girth * 2.2)] });
  else {
    k.capsule(girth, len, color, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: 12 });
    k.capsule(girth * 0.82, len * 0.9, belly, { at: [0, y - girth * 0.22, 0.01], rot: [Math.PI / 2, 0, 0], seg: 10 });
  }
  if (p.stripes) for (let i = 0; i < 4; i++) k.torus(girth * 1.0, girth * 0.08, p.stripes, { at: [0, y + girth * 0.1, front * 0.6 - i * len * 0.25], rot: [0, 0, 0], arc: Math.PI, seg: [4, 12], scale: [1, 1, 0.5] });
  if (p.spikes) for (let i = 0; i < 5; i++) k.cone(girth * 0.12, girth * 0.4, shade(color, 0.7), { at: [0, y + girth * 0.95, front * 0.7 - i * len * 0.3], rot: [-0.3, 0, 0], seg: 5 });
  const legs = p.legs ?? 4;
  const rows = legs / 2;
  for (let r = 0; r < rows; r++) {
    const z = rows === 1 ? 0 : front * 0.85 * (1 - (2 * r) / (rows - 1));
    // The front legs, the hind legs and any between, each swinging from its hip (the quad gait)
    const [right, left] = r === 0 ? [LIMB.legR, LIMB.legL] : r === rows - 1 ? [LIMB.hindR, LIMB.hindL] : [LIMB.midR, LIMB.midL];
    k.pair((s) => {
      const x = s * girth * 0.72;
      const knee: V3 = [x * 1.05, h * 0.5, z + (r === 0 ? 0.03 : -0.05)];
      const limb = s > 0 ? left : right;
      const hip: V3 = [x, y - girth * 0.2, z];
      // (the thigh from the hip, the shin and foot from the knee: it bends there as the leg swings through)
      k.limb(limb, hip, () => {
        if (thigh && shin) {
          const hide = r === 0 ? color : shade(color, 0.95);
          const bulk = (girth / 0.3) * (r === 0 ? 1 : 1.1);
          const ankle: V3 = [x, 0.08, z];
          sculpt(k, thigh.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: hip, to: knee, nominal: 0.25, bulk }));
          k.limb(SHIN_OF[limb], knee, () => sculpt(k, shin.part, { 0: { color: hide }, 1: { color: kind === "hoof" ? "#2a2420" : shade(color, 0.5) } }, (g) => fitLimb(g, { from: knee, to: ankle, nominal: 0.23, bulk })));
          return;
        }
        k.tube([hip, knee], (t) => girth * (0.36 - t * 0.09), r === 0 ? color : shade(color, 0.95), { along: 5, around: 7 });
        k.limb(SHIN_OF[limb], knee, () => {
          k.tube([knee, [x, 0.05, z]], (t) => girth * (0.27 - t * 0.09), r === 0 ? color : shade(color, 0.95), { along: 5, around: 7 });
          k.cyl(girth * 0.2, 0.06, "#2a2420", { at: [x, 0.03, z + 0.01], seg: 8 });
        });
      });
    });
  }
  // The neck (the forebody turns about the withers: it rises with the breath and dips with each step) and the head on it (it nods and looks
  // about from the top of the neck, interiors/limbs.ts creatureLife)
  const neck = p.neck ?? 1;
  const headAt: V3 = [0, y + girth * 0.5 * neck, front + girth * 0.9];
  k.limb(LIMB.chest, [0, y + girth * 0.2, front * 0.6], () => {
    k.tube([[0, y + girth * 0.2, front], [0, y + girth * 0.45 * neck, front + girth * 0.5], headAt], girth * 0.45, color, { along: 6, around: 8 });
    k.limb(LIMB.head, [headAt[0], headAt[1] - girth * 0.2, headAt[2] - girth * 0.5], () => k.group(headAt, undefined, girth / 0.3, () => quadHead(k, p, color)));
  });
  // The tail, in two: its tip follows the rest a beat late
  if (p.tail > 0) {
    const b = -front - girth * 0.6;
    const T: V3[] = [[0, y, b], [0, y * 0.75, b - p.tail * 0.4], [0.05, y * 0.35, b - p.tail * 0.85], [0.1, 0.06, b - p.tail]];
    const r = (t: number) => girth * 0.35 * (1 - t * 0.85);
    k.limb(LIMB.tail, T[0], () => {
      k.tube([T[0], T[1], T[2]], (t) => r(t * 0.8), color, { along: 8, around: 6 });
      k.limb(LIMB.tail2, T[2], () => k.tube([T[2], T[3]], (t) => r(0.8 + t * 0.2), color, { along: 4, around: 6 }));
    });
  }
}

// A sculpted part of a beast (interiors/body.ts, creature.glb) in the colours of its hide, what is bone in it (a horn, a tooth, a beak) in another
function mould(k: Kit, piece: Piece, hide: string, bone = "#e8dcc0", o: PartOptions = {}, more: Record<number, { color: string }> = {}) {
  sculpt(k, piece.part, { 0: { color: hide, finish: o.finish }, 1: { color: bone, finish: o.finish ?? "matte" }, ...more }, (g) => g.clone(), o);
}
// A pair of ears on their own joints (they flick and lay back): the part, where its base stands on the right, and how it is turned (the left
// is the mirror)
function ears(k: Kit, beasts: CreatureParts, name: string, hide: string, base: number[], rot: V3, scale = 1) {
  const ear = beasts[name];
  if (!ear) return;
  k.pair((s) => k.limb(s > 0 ? LIMB.earL : LIMB.earR, [s * base[0], base[1], base[2]], () => mould(k, ear, hide, hide, { at: [s * base[0], base[1], base[2]], rot: [rot[0], 0, s * rot[2]], scale })));
}

// The head of a four-legged beast from its sculpted part: the horns, tusks and frills that stand out of it are drawn here
function moldedQuadHead(k: Kit, p: Extract<Plan, { plan: "quad" }>, color: string, piece: Piece, beasts: CreatureParts) {
  mould(k, piece, color);
  const [ex, ey, ez, er] = piece.eyes!;
  const glow = p.head === "cat";
  k.pair((s) => k.sphere(er, glow ? "#e8d24a" : "#15171b", { at: [s * ex, ey, ez], finish: glow ? "glow" : "sheen", seg: [8, 6] }));
  if (piece.ear) {
    if (p.head === "cat") ears(k, beasts, "ear_cat", color, piece.ear, [-0.2, 0, -0.2]);
    else if (p.head === "dog") ears(k, beasts, "ear_dog", color, piece.ear, [-0.1, 0, -0.35]);
    else if (p.head === "long") ears(k, beasts, "ear_long", color, piece.ear, [-0.2, 0, -0.3]);
  }
  switch (p.head) {
    case "blunt":
      if (p.horns === "curl") k.pair((s) => k.tube([[s * 0.14, 0.1, 0], [s * 0.26, 0.12, -0.06], [s * 0.3, 0.0, 0.06], [s * 0.22, -0.08, 0.14], [s * 0.2, -0.02, 0.2]], (t) => 0.06 * (1 - t * 0.7), "#c9b8a0", { along: 14, around: 7 }));
      if (p.horns === "back") k.pair((s) => k.tube([[s * 0.1, 0.12, 0], [s * 0.18, 0.2, -0.12], [s * 0.2, 0.18, -0.24]], (t) => 0.04 * (1 - t * 0.7), "#c9b8a0", { along: 8, around: 6 }));
      if (p.fur) k.blob(0.12, shade(color, 0.85), { at: [0, -0.16, 0.06], smooth: true, rough: 0.2, seed: 5, squash: [1, 1.4, 0.8] });
      return;
    case "rhino":
      k.cone(0.06, 0.28, "#e8dcc0", { at: [0, 0.04, 0.3], rot: [Math.PI / 2 - 0.3, 0, 0], seg: 8 });
      k.pair((s) => k.cone(0.045, 0.2, "#e8dcc0", { at: [s * 0.14, 0.12, 0.12], rot: [Math.PI / 2 - 0.6, 0, s * -0.4], seg: 7 }));
      k.cyl(0.22, 0.04, shade(color, 0.8), { at: [0, 0.12, -0.08], rot: [Math.PI / 2 + 0.6, 0, 0], arc: Math.PI, start: -Math.PI / 2, seg: 14 });
      return;
    case "cat":
      k.pair((s) => k.cone(0.012, 0.06, "#f0ece0", { at: [s * 0.04, -0.1, 0.16], rot: [Math.PI, 0, 0], seg: 4 }));
      return;
    case "boar":
      k.pair((s) => k.tube([[s * 0.06, -0.08, 0.16], [s * 0.1, -0.02, 0.22], [s * 0.1, 0.06, 0.24]], (t) => 0.025 * (1 - t * 0.7), "#e8dcc0", { along: 6, around: 5 }));
      return;
  }
}

// The head of a four-legged beast, built for a body 0.3 thick
function quadHead(k: Kit, p: Extract<Plan, { plan: "quad" }>, color: string) {
  const beasts = creatureParts();
  if (beasts?.[p.head]?.eyes) return moldedQuadHead(k, p, color, beasts[p.head], beasts);
  const eye = (at: V3, r = 0.03) => k.sphere(r, "#15171b", { at, finish: "sheen", seg: [8, 6] });
  switch (p.head) {
    case "blunt":
      k.blob(0.2, color, { smooth: true, rough: 0.12, seed: 2, squash: [1, 0.95, 1.15] });
      k.box([0.18, 0.14, 0.12], shade(color, 1.2), { at: [0, -0.06, 0.16], round: 0.05 });
      k.pair((s) => eye([s * 0.12, 0.05, 0.14]));
      if (p.horns === "curl") k.pair((s) => k.tube([[s * 0.14, 0.1, 0], [s * 0.26, 0.12, -0.06], [s * 0.3, 0.0, 0.06], [s * 0.22, -0.08, 0.14], [s * 0.2, -0.02, 0.2]], (t) => 0.06 * (1 - t * 0.7), "#c9b8a0", { along: 14, around: 7 }));
      if (p.horns === "back") k.pair((s) => k.tube([[s * 0.1, 0.12, 0], [s * 0.18, 0.2, -0.12], [s * 0.2, 0.18, -0.24]], (t) => 0.04 * (1 - t * 0.7), "#c9b8a0", { along: 8, around: 6 }));
      if (p.fur) k.blob(0.12, shade(color, 0.85), { at: [0, -0.16, 0.06], smooth: true, rough: 0.2, seed: 5, squash: [1, 1.4, 0.8] });
      return;
    case "reptile":
      k.capsule(0.13, 0.26, color, { at: [0, 0, 0.12], rot: [Math.PI / 2, 0, 0], scale: [1, 0.65, 1], seg: 10 });
      k.box([0.2, 0.04, 0.3], shade(color, 0.6), { at: [0, -0.05, 0.16], round: 0.02 });
      k.pair((s) => eye([s * 0.1, 0.06, 0.08]));
      k.pair((s) => k.sphere(0.012, "#15171b", { at: [s * 0.04, 0.02, 0.38], seg: [6, 4] }));
      return;
    case "rhino":
      k.blob(0.2, color, { smooth: true, rough: 0.1, seed: 4, squash: [1.05, 0.85, 1.25] });
      k.cone(0.06, 0.28, "#e8dcc0", { at: [0, 0.04, 0.3], rot: [Math.PI / 2 - 0.3, 0, 0], seg: 8 });
      k.pair((s) => k.cone(0.045, 0.2, "#e8dcc0", { at: [s * 0.14, 0.12, 0.12], rot: [Math.PI / 2 - 0.6, 0, s * -0.4], seg: 7 }));
      k.cyl(0.22, 0.04, shade(color, 0.8), { at: [0, 0.12, -0.08], rot: [Math.PI / 2 + 0.6, 0, 0], arc: Math.PI, start: -Math.PI / 2, seg: 14 });
      k.pair((s) => eye([s * 0.14, 0.06, 0.12], 0.025));
      return;
    case "long":
      k.capsule(0.1, 0.28, color, { at: [0, -0.04, 0.14], rot: [Math.PI / 2 + 0.5, 0, 0], seg: 10 });
      k.pair((s) => k.cone(0.035, 0.12, color, { at: [s * 0.07, 0.14, -0.02], rot: [-0.2, 0, s * -0.3], seg: 6 }));
      k.pair((s) => eye([s * 0.09, 0.05, 0.06], 0.022));
      return;
    case "cat":
      k.sphere(0.15, color, { scale: [1, 0.9, 1.05], seg: [14, 10] });
      k.box([0.12, 0.08, 0.1], shade(color, 1.15), { at: [0, -0.04, 0.13], round: 0.04 });
      k.pair((s) => k.cone(0.04, 0.1, color, { at: [s * 0.09, 0.14, -0.01], rot: [-0.2, 0, s * -0.2], seg: 5 }));
      k.pair((s) => k.sphere(0.028, "#e8d24a", { at: [s * 0.065, 0.04, 0.12], finish: "glow", seg: [8, 6] }));
      k.pair((s) => k.cone(0.012, 0.06, "#f0ece0", { at: [s * 0.04, -0.1, 0.16], rot: [Math.PI, 0, 0], seg: 4 }));
      return;
    case "dog":
      k.sphere(0.14, color, { scale: [1, 0.9, 1.0], seg: [14, 10] });
      k.capsule(0.07, 0.12, shade(color, 1.1), { at: [0, -0.04, 0.17], rot: [Math.PI / 2, 0, 0], seg: 8 });
      k.sphere(0.03, "#15171b", { at: [0, -0.02, 0.29], seg: [6, 4] });
      k.pair((s) => k.cone(0.045, 0.12, color, { at: [s * 0.08, 0.14, -0.02], rot: [-0.1, 0, s * -0.35], seg: 5 }));
      k.pair((s) => eye([s * 0.06, 0.05, 0.11], 0.022));
      return;
    case "boar":
      k.blob(0.17, color, { smooth: true, rough: 0.12, seed: 8, squash: [1, 0.9, 1.15] });
      k.cyl(0.08, 0.08, shade(color, 1.25), { at: [0, -0.04, 0.2], rot: [Math.PI / 2, 0, 0], seg: 12 });
      k.pair((s) => k.tube([[s * 0.06, -0.08, 0.16], [s * 0.1, -0.02, 0.22], [s * 0.1, 0.06, 0.24]], (t) => 0.025 * (1 - t * 0.7), "#e8dcc0", { along: 6, around: 5 }));
      k.pair((s) => eye([s * 0.1, 0.06, 0.1], 0.022));
      return;
  }
}

// A great brute on two legs with long arms: a rancor's jaws, a wampa's horns, a gundark's ears
function brute(k: Kit, p: Extract<Plan, { plan: "brute" }>, seed: number) {
  const b = p.bulk;
  const c = p.color;
  const skin = shade(c, 0.9);
  const hunch = p.head === "rancor" ? 0.55 : 0.25;
  // (a sculpted trunk, arm, forearm with a hand and claws, thigh and leg with a clawed foot, from creature.glb; the tubes and boxes until it is in)
  const beasts = creatureParts();
  const parts = beasts?.brute_torso && beasts.brute_upper && beasts.brute_fore && beasts.quad_thigh && beasts.brute_leg ? beasts : undefined;
  const bone = "#e8dcc0";
  // (the thigh from the hip, the leg and its clawed foot from the knee, which bends as the leg swings through)
  k.pair((s) => {
    const limb = s > 0 ? LIMB.legL : LIMB.legR;
    const hip: V3 = [s * 0.16 * b, 0.42, -0.05];
    const knee: V3 = [s * 0.19 * b, 0.24, 0.07];
    const ankle: V3 = [s * 0.17 * b, 0.055, -0.02];
    k.limb(limb, hip, () => {
      if (parts) {
        sculpt(k, parts.quad_thigh.part, { 0: { color: c } }, (g) => fitLimb(g, { from: hip, to: knee, nominal: 0.25, bulk: b }));
        k.limb(SHIN_OF[limb], knee, () => sculpt(k, parts.brute_leg.part, { 0: { color: c }, 1: { color: bone, finish: "matte" } }, (g) => fitLimb(g, { from: knee, to: ankle, nominal: 0.23, bulk: b })));
        return;
      }
      k.tube([hip, knee], (t) => (0.1 - t * 0.02) * b, c, { along: 5, around: 8 });
      k.limb(SHIN_OF[limb], knee, () => {
        k.tube([knee, [s * 0.17 * b, 0.05, -0.02]], (t) => (0.09 - t * 0.03) * b, c, { along: 5, around: 8 });
        k.box([0.14 * b, 0.07, 0.22 * b], skin, { at: [s * 0.17 * b, 0.035, 0.04], round: 0.03 });
        for (let i = -1; i <= 1; i++) k.cone(0.018, 0.06, "#e8dcc0", { at: [s * 0.17 * b + i * 0.04, 0.03, 0.16 * b], rot: [Math.PI / 2, 0, 0], seg: 4 });
      });
    });
  });
  // (the trunk, the arms it carries and the head breathe together about the hips: interiors/limbs.ts creatureLife)
  k.limb(LIMB.chest, [0, 0.42, 0], () => k.group([0, 0.42, 0], [hunch, 0, 0], undefined, () => {
    if (parts) mould(k, parts.brute_torso, c, bone, { scale: [b, 1, b] });
    else if (p.fur) k.blob(0.3 * b, c, { at: [0, 0.3, 0], smooth: true, rough: 0.2, seed, squash: [1, 1.15, 0.85] });
    else k.lathe([[0.2 * b, 0], [0.24 * b, 0.12], [0.3 * b, 0.3], [0.32 * b, 0.42], [0.24 * b, 0.56], [0, 0.6]], c, { scale: [1, 1, 0.75], seg: 16 });
    const arms = p.arms === 4 ? [0.42, 0.24] : [0.42];
    for (const ay of arms) k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.28 * b, ay, 0], () => {
      const hand: V3 = [s * 0.36 * b, ay - (p.head === "rancor" ? 0.72 : 0.5), 0.2];
      if (parts) {
        const shoulder: V3 = [s * 0.28 * b, ay, 0];
        const elbow: V3 = [s * 0.4 * b, ay - 0.25, 0.04];
        // (the wrist is a hand's length short of the hand's centre, along the forearm)
        const dir = new THREE.Vector3(hand[0] - elbow[0], hand[1] - elbow[1], hand[2] - elbow[2]).normalize();
        const wrist: V3 = [hand[0] - dir.x * 0.1, hand[1] - dir.y * 0.1, hand[2] - dir.z * 0.1];
        sculpt(k, parts.brute_upper.part, { 0: { color: c } }, (g) => fitLimb(g, { from: shoulder, to: elbow, nominal: 0.26, bulk: b }));
        sculpt(k, parts.brute_fore.part, { 0: { color: c }, 1: { color: bone, finish: "matte" } }, (g) => fitLimb(g, { from: elbow, to: wrist, nominal: 0.26, bulk: b }));
        return;
      }
      k.tube([[s * 0.28 * b, ay, 0], [s * 0.4 * b, ay - 0.25, 0.04], hand], (t) => (0.085 - t * 0.03) * b, c, { along: 8, around: 8 });
      k.sphere(0.07 * b, skin, { at: hand, seg: [10, 8] });
      for (let i = -1; i <= 1; i++) k.cone(0.016, 0.1, "#e8dcc0", { at: [hand[0] + i * 0.035, hand[1] - 0.06, hand[2] + 0.04], rot: [Math.PI - 0.4, 0, 0], seg: 4 });
    }));
    k.group([0, 0.62, 0.12], [-hunch * 0.8, 0, 0], undefined, () => k.limb(LIMB.head, [0, -0.04, -0.06], () => {
      const beasts = creatureParts();
      if (beasts?.[p.head]?.eyes) moldedBruteHead(k, p, c, skin, beasts[p.head], beasts);
      else if (p.head === "rancor") {
        k.blob(0.18, c, { smooth: true, rough: 0.12, seed: seed + 1, squash: [1.05, 0.9, 1.1] });
        k.box([0.28, 0.08, 0.26], skin, { at: [0, -0.12, 0.08], round: 0.04 });
        for (let i = 0; i < 6; i++) k.cone(0.016, 0.06, "#f0ece0", { at: [-0.1 + i * 0.04, -0.08, 0.2], rot: [Math.PI, 0, 0], seg: 4 });
        k.pair((s) => k.sphere(0.022, "#e8d24a", { at: [s * 0.08, 0.06, 0.14], finish: "glow", seg: [8, 6] }));
      } else if (p.head === "wampa") {
        k.sphere(0.14, c, { scale: [1, 1, 1.05], seg: [14, 10] });
        k.box([0.12, 0.08, 0.06], "#5a4a4a", { at: [0, -0.04, 0.12], round: 0.03 });
        k.pair((s) => k.tube([[s * 0.1, 0.08, 0], [s * 0.2, 0.06, -0.04], [s * 0.2, -0.06, 0.04], [s * 0.15, -0.1, 0.1]], (t) => 0.035 * (1 - t * 0.7), "#c9b8a0", { along: 10, around: 6 }));
        k.pair((s) => k.sphere(0.018, "#15171b", { at: [s * 0.05, 0.03, 0.12], seg: [6, 4] }));
      } else if (p.head === "ape") {
        k.sphere(0.13, c, { seg: [14, 10] });
        k.pair((s) => k.sphere(0.09, shade(c, 0.85), { at: [s * 0.14, 0.04, -0.02], scale: [0.3, 1, 0.8], seg: [10, 8] }));
        k.box([0.14, 0.07, 0.07], skin, { at: [0, -0.05, 0.11], round: 0.03 });
        k.pair((s) => k.sphere(0.02, "#e8d24a", { at: [s * 0.05, 0.03, 0.11], finish: "glow", seg: [6, 4] }));
      } else {
        k.blob(0.13, c, { smooth: true, rough: 0.15, seed: seed + 2 });
        k.pair((s) => k.cone(0.03, 0.14, "#d8ccb0", { at: [s * 0.08, 0.14, 0], rot: [-0.3, 0, s * -0.3], seg: 6 }));
        k.pair((s) => k.sphere(0.022, "#ff5a3a", { at: [s * 0.05, 0.02, 0.11], finish: "glow", seg: [6, 4] }));
      }
    }));
  }));
}

// A brute's head from its sculpted part: the eyes, the teeth, the horns and the ears that go with it
function moldedBruteHead(k: Kit, p: Extract<Plan, { plan: "brute" }>, c: string, skin: string, piece: Piece, beasts: CreatureParts) {
  mould(k, piece, c);
  const [ex, ey, ez, er] = piece.eyes!;
  const glow = p.head === "rancor" ? "#e8d24a" : p.head === "ape" ? "#e8d24a" : p.head === "horned" ? "#ff5a3a" : "";
  k.pair((s) => k.sphere(er, glow || "#15171b", { at: [s * ex, ey, ez], finish: glow ? "glow" : "sheen", seg: [8, 6] }));
  if (p.head === "rancor") {
    // The jaw hangs on its own joint (it opens with a breath or a bite); a row of teeth in each half
    for (let i = 0; i < 6; i++) k.cone(0.016, 0.06, "#f0ece0", { at: [-0.1 + i * 0.04, -0.105, 0.17], rot: [Math.PI, 0, 0], seg: 4 });
    k.limb(LIMB.jaw, (piece.jaw ?? [0, -0.1, -0.04]) as V3, () => {
      if (beasts.rancor_jaw) mould(k, beasts.rancor_jaw, skin);
      for (let i = 0; i < 5; i++) k.cone(0.014, 0.05, "#f0ece0", { at: [-0.08 + i * 0.04, -0.075, 0.2], seg: 4 });
    });
  } else if (p.head === "wampa") {
    k.pair((s) => k.tube([[s * 0.1, 0.08, 0], [s * 0.2, 0.06, -0.04], [s * 0.2, -0.06, 0.04], [s * 0.15, -0.1, 0.1]], (t) => 0.035 * (1 - t * 0.7), "#c9b8a0", { along: 10, around: 6 }));
  } else if (p.head === "ape") {
    if (piece.ear) k.pair((s) => k.limb(s > 0 ? LIMB.earL : LIMB.earR, [s * piece.ear![0], piece.ear![1], piece.ear![2]], () => beasts.ear_round && mould(k, beasts.ear_round, shade(c, 0.85), shade(c, 0.85), { at: [s * piece.ear![0], piece.ear![1], piece.ear![2]], rot: [0, 0, s * -1.45], scale: 1.4 })));
  } else {
    k.pair((s) => k.cone(0.03, 0.14, "#d8ccb0", { at: [s * 0.08, 0.14, 0], rot: [-0.3, 0, s * -0.3], seg: 6 }));
  }
}

// A runner on two strong legs with a long neck and a tail for balance
function runner(k: Kit, p: Extract<Plan, { plan: "runner" }>, seed: number) {
  const c = p.color;
  const y = 0.62;
  const legsFrom = creatureParts();
  const sculpted = legsFrom?.quad_body && legsFrom.quad_thigh && legsFrom.bird_bone && legsFrom.bird_foot ? legsFrom : undefined;
  if (sculpted) mould(k, sculpted.quad_body, c, "#e8dcc0", { at: [0, y, -0.02], rot: [-0.2, 0, 0], scale: [0.6, 0.6, 0.57] }, { 2: { color: c } });
  else if (p.fur) k.blob(0.22, c, { at: [0, y, -0.02], smooth: true, rough: 0.14, seed, squash: [0.85, 0.9, 1.35] });
  else k.capsule(0.18, 0.32, c, { at: [0, y, -0.02], rot: [Math.PI / 2 - 0.2, 0, 0], seg: 12 });
  k.pair((s) => {
    const limb = s > 0 ? LIMB.legL : LIMB.legR;
    const hip: V3 = [s * 0.11, y - 0.05, 0];
    const knee: V3 = [s * 0.13, 0.36, 0.12];
    const hock: V3 = [s * 0.12, 0.16, -0.06];
    k.limb(limb, hip, () => {
      if (sculpted) {
        // the thigh to the knee; from the knee (which bends) the long bone to the hock, then the foot with its three toes
        const hide = shade(c, 0.95);
        sculpt(k, sculpted.quad_thigh.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: hip, to: knee, nominal: 0.25, bulk: 0.6 }));
        k.limb(SHIN_OF[limb], knee, () => {
          sculpt(k, sculpted.bird_bone.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: knee, to: hock, nominal: 0.2, bulk: 1 }));
          sculpt(k, sculpted.bird_foot.part, { 0: { color: hide }, 1: { color: "#2a2420", finish: "matte" } }, (g) => fitLimb(g, { from: hock, to: [s * 0.11, 0.03, 0.0], nominal: 0.12, bulk: 1 }));
        });
        return;
      }
      k.tube([hip, knee], 0.07, shade(c, 0.95), { along: 4, around: 7 });
      k.limb(SHIN_OF[limb], knee, () => {
        k.tube([knee, hock, [s * 0.11, 0.04, 0.02]], (t) => 0.07 * (1 - t * 0.5), shade(c, 0.95), { along: 7, around: 7 });
        k.box([0.06, 0.03, 0.16], "#2a2420", { at: [s * 0.11, 0.015, 0.06], round: 0.01 });
      });
    });
    k.tube([[s * 0.1, y + 0.02, 0.16], [s * 0.12, y - 0.1, 0.24], [s * 0.1, y - 0.16, 0.3]], 0.025, c, { along: 6, around: 5 });
  });
  const headAt: V3 = [0, y + 0.42, 0.34];
  const beasts = creatureParts();
  const molded = beasts?.[p.head]?.eyes ? beasts[p.head] : undefined;
  // The neck turns with the breath and the stride, the head on it nods and looks about (interiors/limbs.ts creatureLife); the tail in two
  k.limb(LIMB.chest, [0, y + 0.06, 0.1], () => {
    k.tube([[0, y + 0.08, 0.14], [0, y + 0.26, 0.2], headAt], (t) => 0.09 - t * 0.03, c, { along: 8, around: 8 });
    k.limb(LIMB.head, [0, headAt[1] - 0.06, headAt[2] - 0.08], () => k.group(headAt, undefined, undefined, () => runnerHead(k, p, c, molded, beasts)));
  });
  k.limb(LIMB.tail, [0, y, -0.2], () => {
    k.tube([[0, y, -0.2], [0, y - 0.05, -0.4]], (t) => 0.1 * (1 - t * 0.3), c, { along: 8, around: 7 });
    k.limb(LIMB.tail2, [0, y - 0.05, -0.4], () => k.tube([[0, y - 0.05, -0.4], [0, y - 0.15, -0.62]], (t) => 0.07 * (1 - t * 0.75), c, { along: 8, around: 7 }));
  });
  if (p.crest) for (let i = 0; i < 5; i++) k.cone(0.025, 0.12, p.crest, { at: [0, y + 0.2 - i * 0.02, 0.1 - i * 0.1], rot: [-0.6, 0, 0], seg: 5 });
}

// A runner's head: sculpted (the part its file has) or from primitives
function runnerHead(k: Kit, p: Extract<Plan, { plan: "runner" }>, c: string, molded: Piece | undefined, beasts: CreatureParts | null) {
  if (molded) {
    mould(k, molded, c);
    if (p.head === "bird" && beasts?.beak) mould(k, beasts.beak, "#e8a03a", "#e8a03a");
    if (p.head === "tauntaun") k.pair((s) => k.tube([[s * 0.06, 0.04, -0.02], [s * 0.13, 0.06, -0.06], [s * 0.15, -0.04, 0.0], [s * 0.1, -0.08, 0.06]], (t) => 0.03 * (1 - t * 0.6), "#c9b8a0", { along: 10, around: 6 }));
    if (p.head === "lizard" && p.crest) for (let i = 0; i < 4; i++) k.cone(0.03, 0.18, p.crest, { at: [0, 0.06, -0.02 - i * 0.05], rot: [-0.9 - i * 0.15, 0, 0], seg: 5 });
    const [ex, ey, ez, er] = molded.eyes!;
    k.pair((s) => k.sphere(er, "#15171b", { at: [s * ex, ey, ez], finish: "sheen", seg: [8, 6] }));
    return;
  }
  if (p.head === "bird") {
    k.sphere(0.09, c, { seg: [12, 10] });
    k.capsule(0.05, 0.12, "#e8a03a", { at: [0, -0.02, 0.12], rot: [Math.PI / 2, 0, 0], scale: [1.3, 0.6, 1], seg: 8 });
  } else if (p.head === "tauntaun") {
    k.capsule(0.07, 0.12, c, { at: [0, 0, 0.05], rot: [Math.PI / 2 + 0.3, 0, 0], seg: 10 });
    k.pair((s) => k.tube([[s * 0.06, 0.04, -0.02], [s * 0.13, 0.06, -0.06], [s * 0.15, -0.04, 0.0], [s * 0.1, -0.08, 0.06]], (t) => 0.03 * (1 - t * 0.6), "#c9b8a0", { along: 10, around: 6 }));
  } else {
    k.capsule(0.07, 0.14, c, { at: [0, 0, 0.08], rot: [Math.PI / 2, 0, 0], scale: [1, 0.75, 1], seg: 10 });
    if (p.crest) for (let i = 0; i < 4; i++) k.cone(0.03, 0.18, p.crest, { at: [0, 0.06, -0.02 - i * 0.05], rot: [-0.9 - i * 0.15, 0, 0], seg: 5 });
  }
  k.pair((s) => k.sphere(0.016, "#15171b", { at: [s * 0.055, 0.03, 0.05], seg: [6, 4] }));
}

// A long body winding over the ground: a dragon with its legs, a worm's round maw, a fish
export const SERPENT_NECK = 0.45;
// A dragon's legs in pairs down its length (the front, the middle, the hind: a krayt dragon's six), each from the flank out to the knee and down to a
// splayed foot with its claws (the thigh and the reptile's foot of creature.glb, fitted; a tube, a pad and three claws until it is in), stepping in
// threes (interiors/limbs.ts crawlLegs)
function serpentLegs(k: Kit, p: Extract<Plan, { plan: "serpent" }>, base: number) {
  const { len, r, color } = p;
  const beasts = creatureParts();
  const thigh = beasts?.quad_thigh;
  const foot = beasts?.quad_foot;
  const rows = (p.legs ?? 0) / 2;
  const hide = shade(color, 0.92);
  for (let i = 0; i < rows; i++) {
    const z = SERPENT_NECK - len * (0.15 + (rows === 1 ? 0 : (0.5 * i) / (rows - 1)));
    const [right, left] = i === 0 ? [LIMB.legR, LIMB.legL] : i === rows - 1 ? [LIMB.hindR, LIMB.hindL] : [LIMB.midR, LIMB.midL];
    k.pair((s) => {
      const hip: V3 = [s * r * 0.8, base - r * 0.2, z];
      const knee: V3 = [s * r * 2.4, base * 0.72, z + 0.03];
      const ankle: V3 = [s * r * 2.5, 0.08, z + 0.07];
      const limb = s > 0 ? left : right;
      k.limb(limb, hip, () => {
        if (thigh && foot) {
          sculpt(k, thigh.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: hip, to: knee, nominal: 0.25, bulk: 0.75 }));
          k.limb(SHIN_OF[limb], knee, () => sculpt(k, foot.part, { 0: { color: hide }, 1: { color: shade(color, 0.55), finish: "matte" } }, (g) => fitLimb(g, { from: knee, to: ankle, nominal: 0.23, bulk: 0.75 })));
          return;
        }
        k.tube([hip, knee], (t) => r * (0.42 - t * 0.1), hide, { along: 4, around: 7 });
        k.limb(SHIN_OF[limb], knee, () => {
          k.tube([knee, ankle], (t) => r * (0.32 - t * 0.1), hide, { along: 4, around: 7 });
          k.box([r * 0.7, 0.04, r * 1.3], shade(color, 0.75), { at: [ankle[0], 0.02, ankle[2] + 0.04], round: 0.015 });
          for (let c = -1; c <= 1; c++) k.cone(0.014, 0.07, "#e8dcc0", { at: [ankle[0] + c * r * 0.25, 0.025, ankle[2] + r * 0.8], rot: [Math.PI / 2, 0, 0], seg: 4 });
        });
      });
    });
  }
}
function serpent(k: Kit, p: Extract<Plan, { plan: "serpent" }>) {
  const { len, r, color } = p;
  // A moving serpent is built straight and bent by the wave in its shader (interiors/limbs.ts Wave: it starts at the neck, SERPENT_NECK); one
  // that is only looked at keeps a curve of its own. A dragon with legs (a krayt dragon) is lifted on them.
  const base = r + (p.head === "fish" ? 0.3 : 0) + (p.legs ? 0.2 : 0);
  const curve = k.animated ? 0 : 0.18;
  const pts: V3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push([Math.sin(t * Math.PI * 2) * curve, base + (i === 0 ? r * 0.6 : 0), SERPENT_NECK - t * len]);
  }
  k.tube(pts, (t) => r * (t < 0.15 ? 0.9 + t : 1.05 - t * 0.85), color, { along: 32, around: 10 });
  if (p.belly) k.tube(pts.map(([x, y, z]) => [x, y - r * 0.35, z] as V3), (t) => r * 0.7 * (1.0 - t * 0.85), p.belly, { along: 28, around: 8 });
  if (p.legs) serpentLegs(k, p, base);
  const [hx, hy, hz] = pts[0];
  const heads = creatureParts();
  const headPiece = heads?.[`serpent_${p.head}`];
  k.group([hx, hy, hz + r * 0.6], undefined, r / 0.16, () => {
    if (headPiece) {
      mould(k, headPiece, color);
      if (headPiece.eyes) {
        const [ex, ey, ez, er] = headPiece.eyes;
        k.pair((s) => k.sphere(er, "#e8d24a", { at: [s * ex, ey, ez], finish: "glow", seg: [6, 4] }));
      }
      if (p.head === "dragon") for (let i = 0; i < 3; i++) k.pair((s) => k.cone(0.03, 0.18, "#e8dcc0", { at: [s * (0.08 + i * 0.03), 0.12, -0.02 - i * 0.07], rot: [-1.0, 0, s * -0.4], seg: 6 }));
      else if (p.head === "maw") for (let i = 0; i < 10; i++) k.cone(0.02, 0.08, "#f0ece0", { at: [Math.cos(i * 0.628) * 0.13, Math.sin(i * 0.628) * 0.13, 0.08], rot: [Math.PI / 2, 0, i * 0.628 + Math.PI / 2], seg: 4 });
      else if (p.head === "fish") k.pair((s) => k.cone(0.06, 0.2, shade(color, 0.8), { at: [s * 0.18, -0.02, -0.05], rot: [0, 0, s * -1.2], seg: 5 }));
    } else if (p.head === "dragon") {
      k.capsule(0.15, 0.3, color, { at: [0, 0.02, 0.15], rot: [Math.PI / 2, 0, 0], scale: [1, 0.75, 1], seg: 10 });
      k.box([0.24, 0.05, 0.34], shade(color, 0.7), { at: [0, -0.08, 0.2], round: 0.02 });
      for (let i = 0; i < 3; i++) k.pair((s) => k.cone(0.03, 0.18, "#e8dcc0", { at: [s * (0.08 + i * 0.03), 0.12, -0.02 - i * 0.07], rot: [-1.0, 0, s * -0.4], seg: 6 }));
      k.pair((s) => k.sphere(0.022, "#e8d24a", { at: [s * 0.09, 0.07, 0.18], finish: "glow", seg: [6, 4] }));
    } else if (p.head === "maw") {
      k.torus(0.15, 0.06, shade(color, 1.1), { at: [0, 0, 0.06], seg: [8, 18] });
      for (let i = 0; i < 10; i++) k.cone(0.02, 0.08, "#f0ece0", { at: [Math.cos(i * 0.628) * 0.13, Math.sin(i * 0.628) * 0.13, 0.08], rot: [Math.PI / 2, 0, i * 0.628 + Math.PI / 2], seg: 4 });
      k.cyl(0.11, 0.02, "#2a0a0a", { at: [0, 0, 0.04], rot: [Math.PI / 2, 0, 0], seg: 14 });
    } else if (p.head === "fish") {
      k.blob(0.18, color, { smooth: true, rough: 0.1, seed: 3, squash: [0.8, 1, 1.3] });
      k.pair((s) => k.cone(0.06, 0.2, shade(color, 0.8), { at: [s * 0.18, -0.02, -0.05], rot: [0, 0, s * -1.2], seg: 5 }));
      k.pair((s) => k.sphere(0.03, "#e8d24a", { at: [s * 0.1, 0.06, 0.14], finish: "glow", seg: [6, 4] }));
    } else {
      k.capsule(0.08, 0.12, color, { at: [0, 0, 0.08], rot: [Math.PI / 2, 0, 0], scale: [1.1, 0.7, 1], seg: 10 });
      k.pair((s) => k.sphere(0.015, "#e8d24a", { at: [s * 0.05, 0.03, 0.12], finish: "glow", seg: [6, 4] }));
    }
  });
}

// A flyer hovering with its wings spread (a mynock flat as a ray); a porg sits on the ground
function flyer(k: Kit, p: Extract<Plan, { plan: "flyer" }>) {
  const y = p.perch ? 0.14 : 1.05;
  const c = p.color;
  const span = p.span;
  if (p.perch) {
    k.blob(0.13, c, { at: [0, y, 0], smooth: true, rough: 0.05, seed: 2, squash: [1, 1.1, 1] });
    k.blob(0.08, "#c96a3a", { at: [0, y - 0.04, 0.08], smooth: true, rough: 0.05, seed: 3, squash: [1, 0.9, 0.6] });
    k.pair((s) => k.sphere(0.035, "#15171b", { at: [s * 0.05, y + 0.06, 0.1], finish: "sheen", seg: [8, 6] }));
    k.cone(0.025, 0.04, "#e8a03a", { at: [0, y + 0.02, 0.13], rot: [Math.PI / 2, 0, 0], seg: 5 });
    k.pair((s) => k.sphere(0.07, shade(c, 0.85), { at: [s * 0.12, y, -0.02], scale: [0.3, 0.8, 1], seg: [8, 6] }));
    return;
  }
  const wing = new THREE.Shape();
  if (p.head === "manta") {
    wing.moveTo(0, 0.12);
    wing.quadraticCurveTo(span * 0.3, 0.1, span * 0.55, -0.1);
    wing.quadraticCurveTo(span * 0.3, -0.12, 0, -0.25);
  } else {
    wing.moveTo(0, 0.08);
    wing.quadraticCurveTo(span * 0.25, 0.2, span * 0.55, 0.05);
    wing.lineTo(span * 0.45, -0.08);
    wing.quadraticCurveTo(span * 0.35, -0.02, span * 0.3, -0.14);
    wing.quadraticCurveTo(span * 0.2, -0.06, span * 0.12, -0.16);
    wing.quadraticCurveTo(0.06, -0.08, 0, -0.12);
  }
  // The wings beat from the shoulders (the wings gait), the tail trails
  const sculpted = creatureParts();
  const wingPart = sculpted?.[p.head === "manta" ? "wing_manta" : p.head === "bird" ? "wing_bird" : "wing_bat"];
  const wingColor = shade(c, p.head === "bird" ? 1.15 : 0.85);
  const scaleBy = (span / 0.9) ** 0.5;
  if (wingPart && sculpted?.quad_body) {
    // (a feathered, ribbed or membraned wing, made for a span of 0.9; the body is the beast's barrel, small)
    k.pair((s) => k.limb(s > 0 ? LIMB.wingL : LIMB.wingR, [s * 0.05, y, 0], () => mould(k, wingPart, wingColor, wingColor, { at: [s * 0.05, y, 0], scale: [s * span / 0.9, 1, scaleBy], finish: "cloth" })));
    const g = 0.07 * scaleBy;
    mould(k, sculpted.quad_body, c, "#e8dcc0", { at: [0, y, 0], scale: [g / 0.3, g / 0.3, (0.2 + 2 * g) / 1.2] }, { 2: { color: c } });
  } else {
    k.pair((s) => k.limb(s > 0 ? LIMB.wingL : LIMB.wingR, [s * 0.05, y, 0], () => k.extrude(wing, 0.01, wingColor, { at: [s * 0.05, y, 0], rot: [-Math.PI / 2, 0, 0], scale: [s, 1, 1], finish: "cloth" })));
    k.capsule(0.07 * (span / 0.9) ** 0.5, 0.2, c, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: 10 });
  }
  k.limb(LIMB.tail, [0, y, -0.15], () => k.tube([[0, y, -0.15], [0, y - 0.02, -0.32], [0.03, y - 0.05, -0.5]], (t) => 0.025 * (1 - t * 0.7), c, { along: 6, around: 5 }));
  k.group([0, y + 0.02, 0.18], undefined, (span / 0.9) ** 0.5, () => {
    // (a bird has the bird's head and beak, a dragon a lizard's, a bat a cat's with its ears, small; a manta its own)
    const small = p.head === "bird" ? 0.67 : p.head === "dragon" ? 0.85 : p.head === "bat" ? 0.4 : 0;
    const piece = small ? sculpted?.[p.head === "bird" ? "bird" : p.head === "dragon" ? "lizard" : "cat"] : undefined;
    if (piece?.eyes) {
      mould(k, piece, c, "#e8dcc0", { scale: small });
      if (p.head === "bird" && sculpted?.beak) mould(k, sculpted.beak, "#e8a03a", "#e8a03a", { scale: small });
      if (p.head === "bat" && piece.ear && sculpted?.ear_cat) k.pair((s) => mould(k, sculpted.ear_cat, c, c, { at: [s * piece.ear![0] * small, piece.ear![1] * small, piece.ear![2] * small], rot: [-0.2, 0, s * -0.2], scale: small * 1.3 }));
      if (p.head === "dragon") k.pair((s) => k.cone(0.015, 0.08, "#e8dcc0", { at: [s * 0.04, 0.05, -0.02], rot: [-1, 0, 0], seg: 4 }));
      const [ex, ey, ez, er] = piece.eyes;
      k.pair((s) => k.sphere(er * small, "#15171b", { at: [s * ex * small, ey * small, ez * small], finish: "sheen", seg: [6, 4] }));
      return;
    }
    if (p.head === "bird") {
      k.sphere(0.06, c, { seg: [10, 8] });
      k.cone(0.025, 0.08, "#e8a03a", { at: [0, -0.01, 0.07], rot: [Math.PI / 2, 0, 0], seg: 5 });
    } else if (p.head === "dragon") {
      k.capsule(0.06, 0.14, c, { at: [0, 0, 0.06], rot: [Math.PI / 2, 0, 0], seg: 8 });
      k.pair((s) => k.cone(0.015, 0.08, "#e8dcc0", { at: [s * 0.04, 0.05, -0.02], rot: [-1, 0, 0], seg: 4 }));
    } else if (p.head === "manta") {
      k.sphere(0.06, c, { scale: [1.2, 0.6, 1], seg: [10, 8] });
      k.cyl(0.03, 0.02, "#2a0a0a", { at: [0, -0.01, 0.055], rot: [Math.PI / 2, 0, 0], seg: 10 });
    } else {
      k.sphere(0.06, c, { seg: [10, 8] });
      k.pair((s) => k.cone(0.025, 0.07, c, { at: [s * 0.04, 0.06, 0], seg: 4 }));
    }
    k.pair((s) => k.sphere(0.012, p.head === "manta" ? "#e8d24a" : "#15171b", { at: [s * 0.03, 0.02, 0.05], finish: p.head === "manta" ? "glow" : "sheen", seg: [6, 4] }));
  });
}

// An insect or spider on jointed legs; the acklay rears up on scythed forelimbs
function bug(k: Kit, p: Extract<Plan, { plan: "bug" }>) {
  const c = p.color;
  const y = p.h;
  // (a ringed thorax and abdomen, a head, and legs in two jointed pieces, from creature.glb; the blobs and tubes until it is in)
  const beasts = creatureParts();
  const sc = beasts?.bug_thorax && beasts.bug_abdomen && beasts.bug_head && beasts.bug_leg_a && beasts.bug_leg_b ? beasts : undefined;
  // (a leg in two jointed pieces: the upper in the limb being drawn, the lower from the knee on `lower`)
  const leg = (lower: number, from: V3, knee: V3, foot: V3, hide: string, bulk = 1) => {
    sculpt(k, sc!.bug_leg_a.part, { 0: { color: hide } }, (g) => fitLimb(g, { from, to: knee, nominal: 0.25, bulk }));
    k.limb(lower, knee, () => sculpt(k, sc!.bug_leg_b.part, { 0: { color: hide } }, (g) => fitLimb(g, { from: knee, to: foot, nominal: 0.35, bulk })));
  };
  if (sc) {
    mould(k, sc.bug_thorax, c, "#e8dcc0", { at: [0, y, -0.05] });
    mould(k, sc.bug_abdomen, shade(c, 0.85), "#e8dcc0", { at: [0, y + 0.02, -0.3] });
  } else {
    k.blob(0.16, c, { at: [0, y, -0.05], smooth: true, rough: 0.08, seed: 1, squash: [1, 0.8, 1.3], finish: "sheen" });
    k.blob(0.2, shade(c, 0.85), { at: [0, y + 0.02, -0.3], smooth: true, rough: 0.1, seed: 2, squash: [1, 0.9, 1.3], finish: "sheen" });
  }
  const legs = p.legs - (p.mantis ? 2 : 0);
  // The legs in threes (the hexa gait): the first pair, the last, and those between. The acklay's four are a quadruped's (the quad gait: the
  // fore pair and the hind pair, spread along the body, each knee bending as the leg swings through)
  for (let i = 0; i < legs / 2; i++) {
    const z = p.mantis ? (i === 0 ? 0.14 : -0.3) : 0.05 - i * 0.12;
    const [right, left] = i === 0 ? [LIMB.legR, LIMB.legL] : i === legs / 2 - 1 ? [LIMB.hindR, LIMB.hindL] : [LIMB.midR, LIMB.midL];
    k.pair((s) => {
      const limb = s > 0 ? left : right;
      const from: V3 = [s * 0.1, y, z];
      const knee: V3 = [s * (0.3 + y * 0.3), y + 0.12, z + 0.04];
      const foot: V3 = [s * (0.42 + y * 0.2), 0.02, z + 0.08];
      k.limb(limb, from, () => {
        if (sc) return leg(SHIN_OF[limb], from, knee, foot, shade(c, 0.8));
        k.tube([from, knee], 0.02, shade(c, 0.8), { along: 4, around: 5, finish: "sheen" });
        k.limb(SHIN_OF[limb], knee, () => k.tube([knee, foot], 0.02, shade(c, 0.8), { along: 4, around: 5, finish: "sheen" }));
      });
    });
  }
  const headAt: V3 = p.mantis ? [0, y + 0.4, 0.2] : [0, y, 0.15];
  if (p.mantis) {
    k.tube([[0, y + 0.05, 0.05], [0, y + 0.25, 0.12], headAt], 0.07, c, { along: 6, around: 7, finish: "sheen" });
    k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.08, y + 0.3, 0.15], () => {
      if (sc) leg(s > 0 ? LIMB.foreL : LIMB.foreR, [s * 0.08, y + 0.3, 0.15], [s * 0.18, y + 0.55, 0.25], [s * 0.2, y + 0.2, 0.45], c, 1.6);
      else k.tube([[s * 0.08, y + 0.3, 0.15], [s * 0.18, y + 0.55, 0.25], [s * 0.2, y + 0.2, 0.45]], 0.03, c, { along: 8, around: 6, finish: "sheen" });
      k.cone(0.03, 0.3, "#e8dcc0", { at: [s * 0.2, y + 0.08, 0.5], rot: [Math.PI - 0.4, 0, 0], seg: 5 });
    }));
  }
  k.group(headAt, undefined, undefined, () => {
    if (sc) mould(k, sc.bug_head, c, "#e8dcc0");
    else k.sphere(0.08, c, { scale: [1.1, 0.9, 1.1], seg: [10, 8], finish: "sheen" });
    for (let i = 0; i < (p.legs === 8 ? 6 : 2); i++) k.sphere(0.014, C.red, { at: [(i % 2 ? 1 : -1) * (0.025 + Math.floor(i / 2) * 0.02), 0.03 + Math.floor(i / 2) * 0.015, 0.07], finish: "glow", seg: [6, 4] });
    k.pair((s) => k.cone(0.012, 0.06, "#2a2a2e", { at: [s * 0.03, -0.04, 0.08], rot: [Math.PI / 2 + 0.6, 0, 0], seg: 4 }));
  });
}

// A body of tentacles: a dianoga with its eye on a stalk, a rathtar's ring of teeth, a sarlacc's pit
function tentacles(k: Kit, p: Extract<Plan, { plan: "tentacles" }>) {
  const c = p.color;
  if (p.ground) {
    k.torus(0.42, 0.12, "#c9a87a", { at: [0, 0.04, 0], rot: [Math.PI / 2, 0, 0], seg: [8, 24] });
    k.cyl(0.36, 0.02, "#3a1a1a", { at: [0, 0.02, 0], seg: 20 });
    k.cone(0.12, 0.3, "#d98a8a", { at: [0, 0.18, 0], seg: 10 });
  } else k.blob(0.24, c, { at: [0, 0.32, 0], smooth: true, rough: 0.2, seed: 4, squash: [1, 0.85, 1] });
  for (let i = 0; i < p.count; i++) {
    const a = (i / p.count) * Math.PI * 2;
    const [sx, sz] = [Math.sin(a), Math.cos(a)];
    const base = p.ground ? 0.1 : 0.22;
    k.tube([[sx * 0.18, base, sz * 0.18], [sx * 0.38, base + 0.12, sz * 0.38], [sx * 0.52, base - 0.05, sz * 0.5], [sx * 0.62 + sz * 0.1, 0.05, sz * 0.62 - sx * 0.1]], (t) => 0.05 * (1 - t * 0.8), shade(c, i % 2 ? 0.9 : 1.05), { along: 12, around: 6 });
  }
  if (p.eye) {
    k.tube([[0, 0.5, 0], [0.05, 0.75, 0.05], [0.02, 0.95, 0.1]], 0.025, c, { along: 8, around: 6 });
    k.sphere(0.06, "#f0ece0", { at: [0.02, 0.98, 0.12], seg: [10, 8] });
    k.sphere(0.03, "#e84a3a", { at: [0.02, 0.98, 0.17], finish: "glow", seg: [8, 6] });
  }
  if (p.maw && !p.ground) {
    k.torus(0.12, 0.03, "#6a1a1a", { at: [0, 0.4, 0.2], rot: [-0.3, 0, 0], seg: [6, 16] });
    for (let i = 0; i < 8; i++) k.cone(0.014, 0.06, "#f0ece0", { at: [Math.cos(i * 0.785) * 0.11, 0.4 + Math.sin(i * 0.785) * 0.1, 0.22], rot: [Math.PI / 2, 0, i * 0.785 + Math.PI / 2], seg: 4 });
  }
}

// Small things of the wild: rats, frogs, lizards, hares, a kowakian, a fat mott, a crawling bug
function critter(k: Kit, p: Extract<Plan, { plan: "critter" }>, seed: number) {
  const c = p.color;
  const eye = (at: V3, r = 0.02) => k.sphere(r, "#15171b", { at, finish: "sheen", seg: [6, 4] });
  const beasts = creatureParts();
  // A small beast from sculpted parts: the barrel (its girth and length), the head (its size, its place and tilt) with its eyes, and its ears
  const small = (girth: number, len: number, at: V3, head: string, size: number, headAt: V3, ear?: { name: string; scale: number; rot: V3 }, beak?: string) => {
    const piece = beasts?.[head];
    if (!beasts?.quad_body || !piece?.eyes) return false;
    mould(k, beasts.quad_body, c, "#e8dcc0", { at, scale: [girth / 0.3, girth / 0.3, (len + 2 * girth) / 1.2] }, { 2: { color: c } });
    k.group(headAt, undefined, size, () => {
      mould(k, piece, c);
      if (beak && beasts[beak]) mould(k, beasts[beak], "#e8a03a", "#e8a03a");
      if (ear && piece.ear && beasts[ear.name]) k.pair((s) => mould(k, beasts[ear.name], c, c, { at: [s * piece.ear![0], piece.ear![1], piece.ear![2]], rot: [ear.rot[0], 0, s * ear.rot[2]], scale: ear.scale }));
      const [ex, ey, ez, er] = piece.eyes!;
      k.pair((s) => k.sphere(er, "#15171b", { at: [s * ex, ey, ez], finish: "sheen", seg: [6, 4] }));
    });
    return true;
  };
  switch (p.kind) {
    case "rat":
      if (small(0.11, 0.12, [0, 0.14, 0], "dog", 0.4, [0, 0.16, 0.2], { name: "ear_round", scale: 0.45, rot: [-0.1, 0, -0.5] })) k.tube([[0, 0.12, -0.18], [0.05, 0.08, -0.35], [0.12, 0.03, -0.5]], 0.012, "#c9a0a0", { along: 6, around: 4 });
      else {
        k.blob(0.13, c, { at: [0, 0.14, 0], smooth: true, rough: 0.1, seed, squash: [0.9, 0.85, 1.5] });
        k.cone(0.07, 0.16, c, { at: [0, 0.14, 0.24], rot: [Math.PI / 2, 0, 0], seg: 8 });
        k.pair((s) => k.sphere(0.04, shade(c, 1.2), { at: [s * 0.06, 0.22, 0.14], scale: [0.4, 1, 0.8], seg: [8, 6] }));
        k.tube([[0, 0.12, -0.18], [0.05, 0.08, -0.35], [0.12, 0.03, -0.5]], 0.012, "#c9a0a0", { along: 6, around: 4 });
        k.pair((s) => eye([s * 0.04, 0.17, 0.2]));
      }
      k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.06, 0.08, 0.08], () => k.tube([[s * 0.06, 0.08, 0.08], [s * 0.07, 0.02, 0.1]], 0.014, c, { along: 2, around: 4 })));
      k.pair((s) => k.limb(s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.06, 0.08, -0.1], () => k.tube([[s * 0.06, 0.08, -0.1], [s * 0.07, 0.02, -0.08]], 0.016, c, { along: 2, around: 4 })));
      return;
    case "frog":
      k.blob(0.18, c, { at: [0, 0.15, 0], smooth: true, rough: 0.12, seed, squash: [1.1, 0.75, 1] });
      k.pair((s) => k.sphere(0.05, "#d9c04a", { at: [s * 0.08, 0.27, 0.1], finish: "sheen", seg: [8, 6] }));
      k.pair((s) => k.tube([[s * 0.12, 0.1, -0.06], [s * 0.22, 0.1, -0.02], [s * 0.2, 0.02, 0.06]], 0.035, c, { along: 6, around: 5 }));
      return;
    case "lizard": {
      // (the legs sprawl out from the flank, each ending in a fan of toes; they step in diagonal pairs, the spine bends and the tail lashes: gait "crawl")
      const lizardTail = () => k.tube([[0, 0.07, -0.12], [k.animated ? 0 : 0.06, 0.05, -0.3], [0, 0.03, -0.48]], (t) => 0.04 * (1 - t * 0.85), c, { along: 12, around: 5 });
      const lizardLegs = () => {
        for (const z of [0.08, -0.08]) k.pair((s) => k.limb(z > 0 ? (s > 0 ? LIMB.legL : LIMB.legR) : s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.05, 0.07, z], () => {
          const foot: V3 = [s * 0.12, 0.012, z + 0.04];
          k.tube([[s * 0.05, 0.07, z], [s * 0.11, 0.05, z + 0.01], foot], 0.015, c, { along: 4, around: 4 });
          for (const a of [-0.55, 0, 0.55]) k.cone(0.007, 0.045, shade(c, 0.7), { at: [foot[0] + (Math.sin(a) + s * 0.4) * 0.02, 0.012, foot[2] + Math.cos(a) * 0.02], rot: [Math.PI / 2, 0, -a - s * 0.4], seg: 4 });
        }));
      };
      if (small(0.06, 0.2, [0, 0.08, 0], "lizard", 0.5, [0, 0.09, 0.2])) {
        lizardTail();
        lizardLegs();
        return;
      }
      k.capsule(0.06, 0.24, c, { at: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0], seg: 8 });
      lizardTail();
      k.capsule(0.045, 0.06, c, { at: [0, 0.09, 0.2], rot: [Math.PI / 2, 0, 0], seg: 8 });
      lizardLegs();
      k.pair((s) => eye([s * 0.03, 0.12, 0.23], 0.012));
      return;
    }
    case "rabbit":
      if (small(0.1, 0.1, [0, 0.14, 0], "cat", 0.42, [0, 0.24, 0.12], { name: "ear_long", scale: 0.8, rot: [-0.1, 0, -0.2] })) return;
      k.blob(0.12, c, { at: [0, 0.14, 0], smooth: true, rough: 0.08, seed, squash: [0.9, 1, 1.3] });
      k.sphere(0.07, c, { at: [0, 0.24, 0.12], seg: [10, 8] });
      k.pair((s) => k.capsule(0.022, 0.14, c, { at: [s * 0.03, 0.38, 0.1], rot: [-0.2, 0, s * -0.2], seg: 6 }));
      k.pair((s) => eye([s * 0.035, 0.26, 0.17], 0.014));
      return;
    case "monkey":
      // (a monkey-lizard: arms that swing, a spine and a long tail that lash with each step; the tail trails and its tip lifts)
      k.blob(0.1, c, { at: [0, 0.3, 0], smooth: true, rough: 0.1, seed, squash: [1, 1.3, 0.9] });
      k.sphere(0.08, c, { at: [0, 0.46, 0.02], seg: [10, 8] });
      k.pair((s) => k.capsule(0.02, 0.14, c, { at: [s * 0.1, 0.52, 0], rot: [0, 0, s * -0.9], seg: 6 }));
      k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.06, 0.24, 0], () => k.tube([[s * 0.06, 0.24, 0], [s * 0.08, 0.12, 0.04], [s * 0.06, 0.02, 0]], 0.02, c, { along: 4, around: 4 })));
      k.pair((s) => k.limb(s > 0 ? LIMB.armL : LIMB.armR, [s * 0.09, 0.38, 0.02], () => {
        k.tube([[s * 0.09, 0.38, 0.02], [s * 0.13, 0.28, 0.05], [s * 0.11, 0.2, 0.1]], 0.016, c, { along: 4, around: 4 });
        k.sphere(0.02, shade(c, 0.8), { at: [s * 0.11, 0.19, 0.11], seg: [6, 4] });
      }));
      k.tube([[0, 0.25, -0.08], [0, 0.2, -0.3], [0, 0.15, -0.5], [0, k.animated ? 0.2 : 0.3, -0.68]], (t) => 0.024 * (1 - t * 0.7), c, { along: 14, around: 5 });
      k.pair((s) => eye([s * 0.03, 0.48, 0.08], 0.014));
      return;
    case "bird":
      if (small(0.12, 0.1, [0, 0.2, 0], "bird", 0.6, [0, 0.3, 0.12], undefined, "beak")) {
        k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.04, 0.12, 0], () => k.cyl(0.01, 0.12, "#e8a03a", { at: [s * 0.04, 0.06, 0], seg: 4 })));
        return;
      }
      k.blob(0.13, c, { at: [0, 0.2, 0], smooth: true, rough: 0.06, seed, squash: [1, 0.9, 1.2] });
      k.sphere(0.06, c, { at: [0, 0.3, 0.12], seg: [10, 8] });
      k.cone(0.02, 0.06, "#e8a03a", { at: [0, 0.29, 0.19], rot: [Math.PI / 2, 0, 0], seg: 5 });
      k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * 0.04, 0.12, 0], () => k.cyl(0.01, 0.12, "#e8a03a", { at: [s * 0.04, 0.06, 0], seg: 4 })));
      return;
    case "hippo":
      if (small(0.24, 0.3, [0, 0.24, 0], "blunt", 0.55, [0, 0.26, 0.4])) {
        for (const z of [0.18, -0.18]) k.pair((s) => k.limb(z > 0 ? (s > 0 ? LIMB.legL : LIMB.legR) : s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.14, 0.12, z], () => k.cyl(0.05, 0.12, shade(c, 0.9), { at: [s * 0.14, 0.06, z], seg: 8 })));
        return;
      }
      k.blob(0.24, c, { at: [0, 0.24, 0], smooth: true, rough: 0.08, seed, squash: [1, 0.85, 1.35] });
      k.box([0.24, 0.16, 0.18], shade(c, 1.1), { at: [0, 0.22, 0.32], round: 0.07 });
      for (const z of [0.18, -0.18]) k.pair((s) => k.limb(z > 0 ? (s > 0 ? LIMB.legL : LIMB.legR) : s > 0 ? LIMB.hindL : LIMB.hindR, [s * 0.14, 0.12, z], () => k.cyl(0.05, 0.12, shade(c, 0.9), { at: [s * 0.14, 0.06, z], seg: 8 })));
      k.pair((s) => eye([s * 0.08, 0.32, 0.3], 0.018));
      return;
    case "bug":
      k.blob(0.1, c, { at: [0, 0.08, 0], smooth: true, rough: 0.1, seed, squash: [1, 0.6, 1.3], finish: "sheen" });
      for (let i = 0; i < 3; i++) k.pair((s) => k.limb([[LIMB.legR, LIMB.legL], [LIMB.midR, LIMB.midL], [LIMB.hindR, LIMB.hindL]][i][s > 0 ? 1 : 0], [s * 0.05, 0.07, 0.05 - i * 0.05], () => k.tube([[s * 0.05, 0.07, 0.05 - i * 0.05], [s * 0.12, 0.08, 0.06 - i * 0.05], [s * 0.15, 0.01, 0.07 - i * 0.05]], 0.01, shade(c, 0.7), { along: 3, around: 4 })));
      k.pair((s) => k.sphere(0.014, C.red, { at: [s * 0.03, 0.1, 0.12], finish: "glow", seg: [6, 4] }));
      return;
  }
}

// A hutt's arms (2026-11-04, the user: "the Hutt [has no] hands"): short and thick from the shoulders, the forearms bent forward to rest on the belly
// in hands with a broad palm, four stubby fingers and a thumb (hutt_upper and hutt_fore of creature.glb, fitted shoulder to elbow to wrist; a tube, a
// fist and three fingers until it is in). The arms hang from their own joints, the forearms from the arms (interiors/limbs.ts glide).
function hutt_arms(k: Kit, c: string) {
  const parts = creatureParts();
  const upper = parts?.hutt_upper;
  const fore = parts?.hutt_fore;
  k.pair((s) => {
    const shoulder: V3 = [s * 0.4, 0.58, 0.12];
    const elbow: V3 = [s * 0.5, 0.42, 0.2];
    const wrist: V3 = [s * 0.34, 0.47, 0.4];
    k.limb(s > 0 ? LIMB.armL : LIMB.armR, shoulder, () => {
      if (upper && fore) sculpt(k, upper.part, { 0: { color: c } }, (g) => fitLimb(g, { from: shoulder, to: elbow, nominal: 0.2, bulk: 1, side: s > 0 ? -1 : 1 }));
      else k.tube([shoulder, elbow], 0.06, c, { along: 4, around: 6 });
      k.limb(s > 0 ? LIMB.foreL : LIMB.foreR, elbow, () => {
        if (upper && fore) {
          sculpt(k, fore.part, { 0: { color: c } }, (g) => fitLimb(g, { from: elbow, to: wrist, nominal: 0.2, bulk: 1, side: s > 0 ? -1 : 1 }));
          return;
        }
        k.tube([elbow, wrist], (t) => 0.055 - t * 0.012, c, { along: 4, around: 6 });
        k.sphere(0.06, shade(c, 1.05), { at: [wrist[0] - s * 0.04, wrist[1] + 0.02, wrist[2] + 0.07], scale: [1.2, 0.7, 1], seg: [8, 6] });
        for (let i = -1; i <= 1; i++) k.cone(0.016, 0.07, shade(c, 1.05), { at: [wrist[0] - s * 0.04 + i * 0.035, wrist[1] - 0.02, wrist[2] + 0.14], rot: [Math.PI / 2 + 0.3, 0, 0], seg: 5 });
      });
    });
  });
}

// A slug: a hutt sits up with its arms folded on its belly; others crawl
export function slug(k: Kit, p: Extract<Plan, { plan: "slug" }>) {
  const c = p.color;
  const hutt = p.hutt ? creatureParts()?.hutt : undefined;
  if (hutt) {
    // (a sculpted body from the tail's tip to the brow, with the folds, the jowls and the wide mouth: creature.glb)
    mould(k, hutt, c);
    const [ex, ey, ez, er] = hutt.eyes ?? [0.1, 0.98, 0.28, 0.035];
    k.pair((s) => k.sphere(er, "#f0a03c", { at: [s * ex, ey, ez], finish: "glow", seg: [8, 6] }));
    hutt_arms(k, c);
    return;
  }
  if (p.hutt) {
    k.lathe([[0.42, 0], [0.48, 0.1], [0.46, 0.32], [0.38, 0.55], [0.26, 0.72], [0.18, 0.8], [0, 0.82]], c, { at: [0, 0, -0.08], seg: 18, scale: [1, 1, 1.15] });
    k.tube([[0, 0.12, -0.5], [0.12, 0.06, -0.85], [0.3, 0.04, -1.05], [0.42, 0.04, -1.08]], (t) => 0.3 * (1 - t * 0.85), c, { along: 12, around: 9 });
    k.blob(0.26, shade(c, 1.12), { at: [0, 0.9, 0.06], smooth: true, rough: 0.05, seed: 2, squash: [1.25, 0.9, 1.05] });
    k.box([0.32, 0.03, 0.04], "#3a2a1a", { at: [0, 0.82, 0.3], round: 0.012 });
    k.pair((s) => k.sphere(0.035, "#f0a03c", { at: [s * 0.1, 0.98, 0.28], finish: "glow", seg: [8, 6] }));
    hutt_arms(k, c);
    k.lathe([[0.36, 0.3], [0.4, 0.42], [0.3, 0.56]], shade(c, 1.2), { at: [0, 0, 0.05], seg: 16, start: -Math.PI / 2 + 0.5, arc: Math.PI - 1.0 });
    return;
  }
  k.tube([[0, 0.12, 0.35], [0.05, 0.13, 0.1], [-0.04, 0.12, -0.15], [0, 0.08, -0.4]], (t) => 0.14 * (1 - t * 0.6), c, { along: 12, around: 9 });
  k.pair((s) => {
    k.tube([[s * 0.04, 0.2, 0.36], [s * 0.07, 0.32, 0.42]], 0.012, c, { along: 2, around: 4 });
    k.sphere(0.022, "#15171b", { at: [s * 0.07, 0.34, 0.43], seg: [6, 4] });
  });
}

// A ghost of the dark side: a robed shape, translucent, lit from within
function spirit(k: Kit, p: Extract<Plan, { plan: "spirit" }>) {
  k.lathe([[0.02, 0.15], [0.26, 0.2], [0.22, 0.5], [0.18, 0.85], [0.08, 0.98], [0, 1.0]], p.color, { seg: 16, finish: "haze" });
  k.sphere(0.12, p.color, { at: [0, 1.08, 0], finish: "haze", seg: [12, 10] });
  k.sphere(0.07, mix(p.color, "#ffffff", 0.6), { at: [0, 0.7, 0], finish: "glow", seg: [10, 8] });
  k.pair((s) => k.sphere(0.02, "#ffffff", { at: [s * 0.04, 1.1, 0.1], finish: "glow", seg: [6, 4] }));
}

// Plants that fight: a walking tree, a thorn bush, a tangle of vines, a snapping flytrap
function plant(k: Kit, p: Extract<Plan, { plan: "plant" }>, seed: number) {
  const c = p.color;
  if (p.kind === "tree") {
    k.tube([[0, 0, 0], [0.05, 0.6, 0.02], [0, 1.2, -0.02]], (t) => 0.16 * (1 - t * 0.5), "#5f3f28", { along: 8, around: 8 });
    k.pair((s) => k.tube([[0, 0.9, 0], [s * 0.3, 1.1, 0.1], [s * 0.45, 0.95, 0.25]], (t) => 0.06 * (1 - t * 0.6), "#5f3f28", { along: 6, around: 6 }));
    k.blob(0.42, c, { at: [0, 1.45, 0], smooth: true, rough: 0.3, seed, squash: [1.2, 0.8, 1.1] });
    k.pair((s) => k.sphere(0.03, "#e8d24a", { at: [s * 0.05, 0.95, 0.12], finish: "glow", seg: [6, 4] }));
    return;
  }
  if (p.kind === "shrub") {
    k.blob(0.3, c, { at: [0, 0.25, 0], smooth: true, rough: 0.35, seed, squash: [1.2, 0.85, 1.2] });
    for (let i = 0; i < 8; i++) k.cone(0.02, 0.1, "#d9d2c0", { at: [Math.sin(i) * 0.3, 0.25 + Math.cos(i * 1.3) * 0.15, Math.cos(i) * 0.3], rot: [Math.cos(i) * 1.2, 0, -Math.sin(i) * 1.2], seg: 4 });
    return;
  }
  if (p.kind === "vines") {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      k.tube([[0, 0, 0], [Math.sin(a) * 0.2, 0.3, Math.cos(a) * 0.2], [Math.sin(a + 0.8) * 0.35, 0.55, Math.cos(a + 0.8) * 0.3], [Math.sin(a + 1.6) * 0.2, 0.85, Math.cos(a + 1.6) * 0.2]], (t) => 0.04 * (1 - t * 0.7), shade(c, 0.9 + (i % 3) * 0.08), { along: 12, around: 5 });
    }
    return;
  }
  k.tube([[0, 0, 0], [0.05, 0.3, 0], [0, 0.55, 0.05]], 0.04, "#4a6a2a", { along: 6, around: 6 });
  for (const s of [1, -1]) {
    k.sphere(0.16, c, { at: [0, 0.65, 0.08], rot: [s * 0.5 - Math.PI / 2, 0, 0], theta: [0, Math.PI / 2], seg: [12, 6], finish: "cloth" });
  }
  for (let i = 0; i < 8; i++) k.cone(0.012, 0.06, "#f0ece0", { at: [Math.cos(i * 0.4 - 1.4) * 0.15, 0.65, 0.08 + Math.sin(i * 0.4 - 1.4) * 0.15 + 0.02], seg: 4 });
  k.pair((s) => k.blob(0.1, c, { at: [s * 0.15, 0.05, 0.05], smooth: true, squash: [1.5, 0.3, 1], seed: s + 3 }));
}

// ---------------------------------------------------------------------------------------------
// War machines with stat blocks of their own: walkers, tanks, turrets
// ---------------------------------------------------------------------------------------------

export function constructKind(name: string): string | undefined {
  const n = name.toLowerCase();
  if (/at-st/.test(n)) return "atst";
  if (/at-rt/.test(n)) return "atrt";
  if (/at-at/.test(n)) return "atat";
  if (/at-te/.test(n)) return "atte";
  if (/\baat\b|armored assault tank/.test(n)) return "aat";
  if (/tx-225|occupier|tank/.test(n)) return "tank";
  if (/p-tower/.test(n)) return "ptower";
  if (/df\.9/.test(n)) return "df9";
  if (/sonic cannon/.test(n)) return "sonic";
  if (/sentry gun/.test(n)) return "sentry";
  if (/turret/.test(n)) return "turret";
  if (/speeder bike|74-z/.test(n)) return "bike";
  if (/brain walker/.test(n)) return "brain";
  // (the hailfire, vulture and hyena droids are droids: buildDroid)
  return undefined;
}

// How big each war machine is, in metres (2026-11-04; the user: "you missed the AAT, AT-AT, AT-ST and others"): the stat block's own text where it states
// a size (the AT-AT "stands 22.5 meters tall", the AT-RT "3.2 meters tall", the Occupier "7.30 meters long and 1.82 meters tall", the P-Tower's dish
// "2.8 meter high"), else the Star Wars databank (the AT-ST 9.04 m, the AT-TE 22.02 m long, the AAT 9.19 m long, the 74-Z 3.2 m). `len`: what is measured
// is its length (a tank is long and low), else its height
export const MACHINE_METRES: Record<string, { h?: number; len?: number }> = {
  atst: { h: 9.04 }, atrt: { h: 3.2 }, atat: { h: 22.5 }, atte: { len: 22.02 }, aat: { len: 9.19 }, tank: { len: 7.3 }, ptower: { h: 3.4 }, df9: { h: 5 }, sonic: { h: 2.6 },
  sentry: { h: 1.3 }, turret: { h: 1 }, bike: { len: 3.2 }, brain: { h: 1.1 },
};
// (the AT-ST's and AT-RT's knees are behind: birdwalk; the AT-AT puts one foot down at a time: walker)
export const MACHINE_GAIT: Record<string, Gait> = { atst: "birdwalk", atrt: "birdwalk", atat: "walker", atte: "hexa", brain: "quad" };
// How big a built model is: its height and its length (the box round it), measured once
const BOX = new Map<string, { h: number; len: number }>();
function builtOf(key: string, build: (k: Kit) => void): { h: number; len: number } {
  let m = BOX.get(key);
  if (!m) {
    const k = new Kit();
    k.animated = true;
    build(k);
    const b = new THREE.Box3();
    for (const p of k.parts) { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox!); }
    m = { h: b.max.y, len: b.max.z - b.min.z };
    BOX.set(key, m);
  }
  return m;
}
// The scale a war machine is drawn at, and how high it stands then (units)
export function machineFit(machine: string, name: string): { scale: number; h: number } {
  const built = builtOf(`con:${machine}`, (k) => buildConstruct(k, machine));
  const dims = machine === "turret" && /hidden/i.test(name) ? { h: 0.7 } : MACHINE_METRES[machine] ?? { h: 1.5 };
  const scale = dims.len ? (dims.len * UNITS_PER_M) / built.len : (dims.h! * UNITS_PER_M) / built.h;
  return { scale, h: built.h * scale };
}

export function buildConstruct(k: Kit, kind: string) {
  const grey = "#8a8f96";
  const dark = "#4a4f56";
  const steel = "#2b2f36";
  const glass = "#1b2a38";
  const gun = (at: V3, len: number, r = 0.02) => k.cyl(r, len, "#15171b", { at, rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" });
  switch (kind) {
    case "atst": {
      // The chicken walker: a boxy cab with a sloped, windowed face on two long bird legs, the knee behind, a three-toed foot, twin chin guns
      // and a cheek cannon on each side
      k.pair((s) => kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.16, 0.66, 0.02], [s * 0.19, 0.38, -0.2], [s * 0.2, 0.04, 0.04], 0.032, dark, { along: 5, around: 7, finish: "sheen" }, () => {
        k.box([0.14, 0.035, 0.2], dark, { at: [s * 0.2, 0.02, 0.08], round: 0.012, finish: "sheen" });
        k.box([0.05, 0.03, 0.1], dark, { at: [s * 0.2, 0.03, -0.06], round: 0.01, finish: "sheen" });
      }));
      k.box([0.42, 0.07, 0.2], steel, { at: [0, 0.68, 0], round: 0.02, finish: "sheen" });
      k.box([0.4, 0.26, 0.44], grey, { at: [0, 0.84, 0], round: 0.06, finish: "sheen" });
      k.box([0.34, 0.2, 0.1], grey, { at: [0, 0.82, 0.25], rot: [-0.5, 0, 0], round: 0.04, finish: "sheen" });
      k.box([0.26, 0.07, 0.02], glass, { at: [0, 0.86, 0.3], rot: [-0.5, 0, 0], finish: "glass" });
      k.box([0.22, 0.04, 0.24], dark, { at: [0, 0.98, -0.04], round: 0.015, finish: "sheen" });
      k.pair((s) => {
        gun([s * 0.08, 0.7, 0.34], 0.28);
        k.box([0.07, 0.09, 0.2], dark, { at: [s * 0.25, 0.8, 0.18], round: 0.02, finish: "sheen" });
        gun([s * 0.25, 0.8, 0.38], 0.24, 0.014);
      });
      return;
    }
    case "atrt": {
      // A one-man walker: two thin legs bent behind, a small open cab with its trooper standing in it, a repeating cannon and a mortar tube
      k.pair((s) => kneed(k, s > 0 ? LIMB.legL : LIMB.legR, [s * 0.1, 0.6, 0], [s * 0.12, 0.32, -0.15], [s * 0.1, 0.04, 0.05], 0.026, grey, { along: 5, around: 6, finish: "sheen" }, () => k.box([0.08, 0.03, 0.16], dark, { at: [s * 0.1, 0.02, 0.07], round: 0.01, finish: "sheen" })));
      k.box([0.26, 0.1, 0.24], dark, { at: [0, 0.62, 0], round: 0.03, finish: "sheen" });
      k.box([0.22, 0.2, 0.26], grey, { at: [0, 0.72, -0.02], round: 0.04, finish: "sheen" });
      k.group([0, 0.55, 0.02], undefined, 0.42, () => buildHumanoid(k, lookOf(), outfitOf("trooper"), HUMAN_TONES[1], "", ""));
      gun([0.08, 0.7, 0.24], 0.3, 0.016);
      k.cyl(0.02, 0.16, dark, { at: [-0.08, 0.76, 0.12], rot: [Math.PI / 2 - 0.5, 0, 0], seg: 8 });
      k.rod([-0.08, 0.82, -0.1], [-0.08, 1.06, -0.12], 0.006, dark, { finish: "sheen" });
      return;
    }
    case "atat": {
      // The imperial walker: a long boxed body on four elephantine legs (the knee ahead, a round foot), the neck reaching forward from the front
      // and a wedge head with its twin chin cannons. The head nods
      for (const z of [0.2, -0.2]) {
        k.pair((s) => {
          const limb = z > 0 ? (s > 0 ? LIMB.legL : LIMB.legR) : s > 0 ? LIMB.hindL : LIMB.hindR;
          kneed(k, limb, [s * 0.18, WALKER.hip, z], [s * 0.2, WALKER.knee, z + WALKER.kneeForward], [s * 0.2, WALKER.foot, z], (t) => 0.058 - t * 0.012, grey, { along: 6, around: 8, finish: "sheen" }, () => {
            // (a rounded pad: it does not dig its edge in as the leg tilts)
            k.sphere(0.085, dark, { at: [s * 0.2, 0.04, z + 0.01], scale: [1, 0.47, 1.15], seg: [10, 6], finish: "sheen" });
          });
        });
      }
      k.box([0.42, 0.24, 0.62], grey, { at: [0, 0.8, 0], round: 0.04, finish: "sheen" });
      k.box([0.36, 0.05, 0.54], dark, { at: [0, 0.65, 0], round: 0.02, finish: "sheen" });
      for (let i = 0; i < 3; i++) k.box([0.3, 0.03, 0.1], dark, { at: [0, 0.93, -0.18 + i * 0.18], round: 0.01, finish: "sheen" });
      k.box([0.46, 0.08, 0.2], steel, { at: [0, 0.72, 0.2], round: 0.02, finish: "sheen" });
      k.limb(LIMB.head, [0, 0.82, 0.3], () => {
        k.tube([[0, 0.82, 0.3], [0, 0.85, 0.42], [0, 0.8, 0.52]], 0.055, dark, { along: 5, around: 8, finish: "sheen" });
        k.box([0.2, 0.16, 0.26], grey, { at: [0, 0.78, 0.6], round: 0.05, finish: "sheen" });
        k.box([0.16, 0.09, 0.08], grey, { at: [0, 0.76, 0.74], rot: [-0.4, 0, 0], round: 0.03, finish: "sheen" });
        k.pair((s) => { k.box([0.05, 0.025, 0.02], glass, { at: [s * 0.06, 0.8, 0.73], finish: "glass" }); gun([s * 0.07, 0.69, 0.72], 0.2, 0.016); });
      });
      return;
    }
    case "atte": {
      // A low six-legged troop carrier: a long flat hull with its cab at the front, the mass-driver cannon on top, and three legs on a side that
      // bow out and up from the hull before they come down
      for (const [z, [r, l]] of [[0.3, [LIMB.legR, LIMB.legL]], [0, [LIMB.midR, LIMB.midL]], [-0.3, [LIMB.hindR, LIMB.hindL]]] as [number, [number, number]][]) {
        k.pair((s) => kneed(k, s > 0 ? l : r, [s * 0.15, 0.2, z], [s * 0.24, 0.27, z], [s * 0.28, 0.02, z + 0.02], 0.026, dark, { along: 5, around: 6, finish: "sheen" }, () => k.cyl(0.05, 0.03, steel, { at: [s * 0.28, 0.015, z + 0.02], seg: 8, finish: "sheen" })));
      }
      k.box([0.34, 0.13, 0.66], grey, { at: [0, 0.26, -0.1], round: 0.04, finish: "sheen" });
      k.box([0.28, 0.1, 0.26], grey, { at: [0, 0.24, 0.36], round: 0.04, finish: "sheen" });
      k.box([0.22, 0.08, 0.12], grey, { at: [0, 0.22, 0.52], rot: [0.5, 0, 0], round: 0.03, finish: "sheen" });
      k.box([0.3, 0.06, 0.18], dark, { at: [0, 0.34, -0.38], round: 0.02, finish: "sheen" });
      k.sphere(0.05, steel, { at: [0, 0.35, 0.02], seg: [10, 8], finish: "sheen" });
      gun([0, 0.36, 0.26], 0.46, 0.028);
      k.pair((s) => k.box([0.04, 0.09, 0.4], dark, { at: [s * 0.18, 0.27, -0.1], round: 0.01, finish: "sheen" }));
      return;
    }
    case "aat": {
      // The Trade Federation's hover tank: a long wedge of hull on a wide skirt of repulsors, a command tower on the rear half, a long main cannon
      // out ahead of it, a smaller gun on each side and the engines behind
      const tan = "#a9824a";
      k.sphere(0.5, shade(tan, 0.8), { at: [0, 0.07, -0.02], scale: [0.55, 0.14, 0.95], seg: [16, 10], finish: "sheen" });
      for (const z of [0.28, 0, -0.28]) k.pair((s) => k.cyl(0.06, 0.04, steel, { at: [s * 0.24, 0.02, z], seg: 10, finish: "sheen" }));
      k.box([0.34, 0.09, 0.62], tan, { at: [0, 0.16, -0.04], round: 0.04, finish: "sheen" });
      k.box([0.26, 0.08, 0.3], tan, { at: [0, 0.14, 0.38], rot: [0.35, 0, 0], round: 0.03, finish: "sheen" });
      k.box([0.18, 0.18, 0.24], shade(tan, 1.1), { at: [0, 0.3, -0.12], round: 0.04, finish: "sheen" });
      k.box([0.14, 0.04, 0.02], glass, { at: [0, 0.32, 0.01], finish: "glass" });
      gun([0, 0.3, 0.38], 0.78, 0.018);
      k.pair((s) => { k.box([0.06, 0.06, 0.2], dark, { at: [s * 0.2, 0.2, 0.2], round: 0.015 }); gun([s * 0.2, 0.2, 0.4], 0.32, 0.012); });
      k.pair((s) => k.box([0.1, 0.1, 0.16], steel, { at: [s * 0.16, 0.17, -0.42], round: 0.03, finish: "sheen" }));
      return;
    }
    case "tank": {
      // The imperial occupier: a long, low slab of a hull with ribbed armoured sponsons down each side, a sloped nose, cargo pods on the deck, a
      // trooper's hatch with a small turret and its cannon
      k.box([0.44, 0.1, 0.98], grey, { at: [0, 0.09, 0], round: 0.03, finish: "sheen" });
      k.box([0.34, 0.07, 0.3], grey, { at: [0, 0.1, 0.52], rot: [0.3, 0, 0], round: 0.02, finish: "sheen" });
      k.box([0.34, 0.08, 0.7], dark, { at: [0, 0.18, -0.06], round: 0.02, finish: "sheen" });
      k.pair((s) => {
        k.box([0.1, 0.11, 0.84], steel, { at: [s * 0.26, 0.1, 0], round: 0.02, finish: "sheen" });
        for (let i = 0; i < 7; i++) k.box([0.04, 0.12, 0.03], dark, { at: [s * 0.32, 0.1, -0.36 + i * 0.12], finish: "sheen" });
      });
      for (let i = 0; i < 3; i++) k.box([0.1, 0.07, 0.14], "#c9752b", { at: [(i - 1) * 0.11, 0.26, -0.3], round: 0.01, finish: "sheen" });
      k.box([0.14, 0.06, 0.16], grey, { at: [0, 0.26, 0.12], round: 0.02, finish: "sheen" });
      gun([0, 0.27, 0.34], 0.34, 0.016);
      return;
    }
    case "ptower": {
      // A light laser cannon: a squat pylon under a big dish, with its power routers round the dish's edge and cells in it
      k.lathe([[0.2, 0], [0.2, 0.05], [0.07, 0.14], [0.06, 0.5], [0, 0.5]], steel, { seg: 12, finish: "sheen" });
      k.limb(LIMB.head, [0, 0.55, 0], () => {
        k.cyl(0.44, 0.04, dark, { at: [0, 0.78, 0.04], rot: [0.9, 0, 0], seg: 20, finish: "sheen" });
        for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; k.box([0.04, 0.05, 0.04], grey, { at: [Math.cos(a) * 0.43, 0.78 - Math.sin(a) * 0.43 * Math.sin(0.9), 0.04 + Math.sin(a) * 0.43 * Math.cos(0.9)], finish: "sheen" }); }
        k.sphere(0.06, C.red, { at: [0, 0.86, 0.14], finish: "glow", seg: [8, 6] });
        k.rod([0, 0.82, 0.08], [0, 0.95, 0.3], 0.02, "#15171b", { finish: "sheen" });
      });
      return;
    }
    case "df9": {
      // An anti-infantry battery: a tall cylindrical housing with a rotating turret and its laser cannon on top
      k.lathe([[0.17, 0], [0.17, 0.06], [0.13, 0.12], [0.12, 0.76], [0.14, 0.8], [0, 0.8]], dark, { seg: 16, finish: "sheen" });
      k.limb(LIMB.head, [0, 0.86, 0], () => {
        k.sphere(0.13, grey, { at: [0, 0.9, 0], seg: [14, 10], finish: "sheen" });
        gun([0, 0.92, 0.3], 0.4, 0.024);
        k.sphere(0.025, C.red, { at: [0, 0.96, 0.12], finish: "glow", seg: [6, 4] });
      });
      return;
    }
    case "sonic": {
      // A Geonosian sonic cannon: a bulbous ribbed pod on a squat pedestal with a horned barrel tilted up
      k.cyl(0.32, 0.08, "#7a6a4a", { at: [0, 0.04, 0], seg: 14, finish: "sheen" });
      k.sphere(0.26, "#9a8a64", { at: [0, 0.28, -0.04], scale: [1, 0.8, 1.2], seg: [14, 10], finish: "sheen" });
      k.limb(LIMB.head, [0, 0.34, 0], () => {
        k.cyl(0.09, 0.6, "#6a5a3a", { at: [0, 0.6, 0.28], rot: [Math.PI / 2 - 0.7, 0, 0], seg: 10, finish: "sheen" });
        for (let i = 0; i < 4; i++) k.torus(0.1, 0.018, "#7a6a4a", { at: [0, 0.45 + i * 0.07, 0.15 + i * 0.07], rot: [Math.PI / 2 - 0.7, 0, 0], seg: [5, 12], finish: "sheen" });
        k.cone(0.12, 0.2, "#6a5a3a", { at: [0, 0.82, 0.5], rot: [Math.PI / 2 - 0.7, 0, 0], seg: 10 });
      });
      return;
    }
    case "sentry": {
      // A sentry gun: a gun on a squat tripod, with a box of ammunition at its side
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; k.rod([0, 0.36, 0], [Math.sin(a) * 0.3, 0.01, Math.cos(a) * 0.3], 0.018, dark, { finish: "sheen" }); }
      k.sphere(0.07, steel, { at: [0, 0.38, 0], seg: [10, 8], finish: "sheen" });
      k.limb(LIMB.head, [0, 0.4, 0], () => {
        k.box([0.1, 0.1, 0.3], grey, { at: [0, 0.44, 0.04], round: 0.025, finish: "sheen" });
        gun([0, 0.45, 0.28], 0.3, 0.014);
        k.box([0.08, 0.1, 0.1], "#59636d", { at: [0.1, 0.4, -0.02], round: 0.01 });
      });
      return;
    }
    case "turret": {
      // An automatic turret: a pedestal under a ball with twin barrels, and an eye
      k.lathe([[0.3, 0], [0.3, 0.06], [0.16, 0.14], [0.12, 0.5], [0, 0.5]], dark, { seg: 16, finish: "sheen" });
      k.limb(LIMB.head, [0, 0.55, 0], () => {
        k.sphere(0.2, grey, { at: [0, 0.6, 0], seg: [14, 10], finish: "sheen" });
        k.pair((s) => k.cyl(0.03, 0.5, "#15171b", { at: [s * 0.07, 0.62, 0.32], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" }));
        k.sphere(0.03, C.red, { at: [0, 0.68, 0.18], finish: "glow", seg: [6, 4] });
      });
      return;
    }
    case "bike":
      buildSpeeder(k, "bike", false, "74-Z");
      k.group([0, 0.12, -0.25], undefined, 0.9, () => buildHumanoid(k, lookOf(), outfitOf("scout trooper"), HUMAN_TONES[1], "", ""));
      return;
    case "brain": {
      // A B'omarr brain walker: a jar with a brain in it on eight long legs, bowed up above the jar and down to the ground
      for (let i = 0; i < 8; i++) {
        const a = i * (Math.PI / 4) + Math.PI / 8;
        kneed(k, quarterLeg(a), [Math.sin(a) * 0.09, 0.5, Math.cos(a) * 0.09], [Math.sin(a) * 0.32, 0.8, Math.cos(a) * 0.32], [Math.sin(a) * 0.6, 0.01, Math.cos(a) * 0.6], 0.011, "#7b8794", { along: 5, around: 5, finish: "sheen" });
      }
      k.box([0.2, 0.08, 0.2], dark, { at: [0, 0.4, 0], round: 0.03, finish: "sheen" });
      k.cyl(0.14, 0.26, "#9fd4ea", { at: [0, 0.56, 0], seg: 16, finish: "glass" });
      k.blob(0.09, "#d98a9a", { at: [0, 0.56, 0], smooth: true, rough: 0.3, seed: 2 });
      k.cyl(0.15, 0.03, steel, { at: [0, 0.71, 0], seg: 16, finish: "sheen" });
      return;
    }
  }
}
