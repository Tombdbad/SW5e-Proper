// The shapes of speeders, walkers' cabins and every make of craft (buildSpeeder, buildMake); who sits in them and their guns are in craft.tsx. Moved out of models.tsx on 2026-12-28.
import * as THREE from "three";
import { type V3, type Finish, roundedRect, Kit, pickOf, shade, C, slab } from "./kit";

export function buildSpeeder(k: Kit, kind: string, wrecked: boolean, model: string) {
  const paint = wrecked ? "#4b4742" : kind === "bike" ? pickOf(["#c8663a", "#3f5f3a", "#8a8f96"], model) : kind === "air" ? pickOf(["#4a7bd0", "#e8e4dc", "#c84a3a"], model) : pickOf(["#d0a23a", "#b5562f", "#7d8c9a"], model);
  const dark = wrecked ? "#2b2926" : "#2b2f36";
  const lit: Finish = wrecked ? "matte" : "glow";
  const glass: Finish = wrecked ? "matte" : "glass";
  const trim = wrecked ? dark : shade(paint, 0.7);
  const glowColor = wrecked ? dark : C.glow;
  const R = Math.PI / 2;
  // (2026-12-06, the user: "the general size of the speeders seems slightly off ... the character is positioned in the vehicle too low with
  // barely their head exposed at the top, and legs poking out of the bottom": hulls deep enough to sit in, a seated rider's legs inside the
  // hull and the head under the canopy, craftLayout's seats at their height; and more to each make than a slab)
  if (kind === "bike") {
    // A speeder bike (the 74-Z of Return of the Jedi): a slim body swelling to the engine at the back with its cooling rings and fins, the
    // saddle and the control head with its screen and grips, a cannon under the nose, a foot pedal and an intake either side, and the two
    // long rods reaching forward to the steering vanes
    k.group(undefined, [R, 0, 0], undefined, () => k.lathe([[0, -1.0], [0.12, -0.98], [0.18, -0.86], [0.205, -0.62], [0.2, -0.2], [0.18, 0.22], [0.14, 0.52], [0.085, 0.78], [0.03, 0.92], [0, 0.94]], paint, { seg: 16, finish: "sheen", scale: [1, 1, 0.82] }));
    k.box([0.22, 0.07, 0.6], "#2a2420", { at: [0, 0.19, -0.32], round: 0.03 });
    k.box([0.2, 0.11, 0.22], paint, { at: [0, 0.18, 0.16], round: 0.045, finish: "sheen" });
    k.box([0.12, 0.012, 0.08], glowColor, { at: [0, 0.24, 0.13], rot: [-0.5, 0, 0], finish: lit });
    k.rod([-0.21, 0.26, 0.2], [0.21, 0.26, 0.2], 0.014, dark, { seg: 6 });
    k.pair((s) => {
      k.cyl(0.022, 0.08, "#1b1d21", { at: [s * 0.22, 0.26, 0.2], rot: [0, 0, R], seg: 8 });
      k.rod([s * 0.07, 0.05, 0.62], [s * 0.1, 0.1, 1.52], 0.014, dark, { seg: 5 });
      k.box([0.022, 0.24, 0.26], paint, { at: [s * 0.12, 0.13, 1.52], round: 0.01, finish: "sheen" });
      k.box([0.14, 0.018, 0.16], trim, { at: [s * 0.18, 0.06, 1.5], round: 0.006, finish: "sheen" });
      k.box([0.07, 0.022, 0.18], dark, { at: [s * 0.2, -0.07, 0.22], round: 0.01 });
      k.box([0.035, 0.06, 0.2], "#121418", { at: [s * 0.16, 0.04, 0.44] });
      k.box([0.18, 0.018, 0.26], trim, { at: [s * 0.25, -0.02, -0.78], rot: [0, s * 0.15, 0], round: 0.006, finish: "sheen" });
    });
    k.cyl(0.024, 0.42, dark, { at: [0, -0.11, 0.6], rot: [R, 0, 0], seg: 6, finish: "sheen" });
    k.box([0.02, 0.17, 0.3], paint, { at: [0, 0.2, -0.84], rot: [-0.35, 0, 0], round: 0.006, finish: "sheen" });
    for (const z of [-0.56, -0.66, -0.76]) k.torus(0.2, 0.012, trim, { at: [0, 0, z], seg: [5, 18], scale: [1, 0.82, 1], finish: "sheen" });
    k.cyl(0.13, 0.14, dark, { at: [0, 0, -1.02], rot: [R, 0, 0], seg: 14, finish: "sheen" });
    k.cyl(0.1, 0.02, glowColor, { at: [0, 0, -1.095], rot: [R, 0, 0], seg: 14, finish: lit });
  } else if (kind === "air") {
    // An airspeeder: a wedge with rounded edges over a narrower keel, the canopy over two rows of seats (the riders' heads under it, their
    // legs in the hull), an intake either side, air brakes, two engines behind with a fin over each
    const wedge = (w: number, nose: number, tail: number) => {
      const s = new THREE.Shape();
      s.moveTo(0, nose);
      s.quadraticCurveTo(w * 0.62, nose - 0.3, w, 0.2);
      s.lineTo(w * 0.94, tail);
      s.lineTo(-w * 0.94, tail);
      s.lineTo(-w, 0.2);
      s.quadraticCurveTo(-w * 0.62, nose - 0.3, 0, nose);
      return s;
    };
    k.extrude(wedge(0.8, 1.5, -1.2), 0.26, paint, { at: [0, 0.46, 0], rot: [R, 0, 0], bevel: 0.06, finish: "sheen" });
    k.extrude(wedge(0.62, 1.2, -1.05), 0.08, shade(paint, 0.62), { at: [0, 0.16, 0], rot: [R, 0, 0], bevel: 0.04, finish: "sheen" });
    k.box([0.86, 0.012, 1.3], "#16120e", { at: [0, 0.526, -0.13], round: 0.004 });
    k.sphere(0.5, "#1b2a38", { at: [0, 0.5, -0.13], seg: [16, 10], half: true, scale: [0.84, 1.3, 1.36], finish: glass });
    k.box([0.5, 0.05, 0.3], trim, { at: [0, 0.54, 1.0], rot: [0.12, 0, 0], round: 0.02, finish: "sheen" });
    k.pair((s) => {
      k.box([0.45, 0.04, 0.5], dark, { at: [s * 0.95, 0.26, -0.6], round: 0.02 });
      k.box([0.06, 0.12, 0.32], "#121418", { at: [s * 0.72, 0.36, 0.3], rot: [0, s * 0.25, 0] });
      k.cyl(0.15, 0.62, dark, { at: [s * 0.5, 0.26, -1.25], rot: [R, 0, 0], seg: 14, finish: "sheen" });
      k.torus(0.15, 0.016, trim, { at: [s * 0.5, 0.26, -0.95], seg: [5, 14], finish: "sheen" });
      k.cyl(0.11, 0.02, glowColor, { at: [s * 0.5, 0.26, -1.565], rot: [R, 0, 0], seg: 14, finish: lit });
      k.box([0.02, 0.24, 0.34], paint, { at: [s * 0.5, 0.5, -1.28], rot: [-0.3, 0, 0], round: 0.008, finish: "sheen" });
    });
  } else {
    // An open landspeeder (the X-34 of A New Hope): a rounded hull over a narrower keel, the open cockpit sunk into it (the riders seen from
    // the waist up) with its seat backs, its dashboard and a curved windscreen, a trim strip down each side, three turbines behind on their
    // pylons (one high on the back, two low at the sides), each with its intake ring and its lit nozzle, and repulsor pads under it
    k.extrude(roundedRect(1.24, 2.2, [0.2, 0.2, 0.55, 0.55], -0.62, -1.05), 0.26, paint, { at: [0, 0.48, 0], rot: [R, 0, 0], bevel: 0.07, finish: "sheen" });
    k.extrude(roundedRect(1.0, 1.9, [0.2, 0.2, 0.4, 0.4], -0.5, -0.92), 0.08, shade(paint, 0.62), { at: [0, 0.17, 0], rot: [R, 0, 0], bevel: 0.04, finish: "sheen" });
    k.box([0.98, 0.012, 1.15], "#16120e", { at: [0, 0.556, -0.42], round: 0.004 });
    k.pair((s) => k.box([0.3, 0.3, 0.08], "#6b4a33", { at: [s * 0.2, 0.66, -0.36], rot: [-0.15, 0, 0], round: 0.04 }));
    k.box([0.9, 0.08, 0.16], dark, { at: [0, 0.58, 0.22], rot: [0.35, 0, 0], round: 0.02, finish: "sheen" });
    k.cyl(0.55, 0.26, "#9fd4ea", { at: [0, 0.68, 0.26], arc: Math.PI * 0.7, start: -Math.PI * 0.35, open: true, seg: 14, finish: glass, scale: [1, 1, 0.5] });
    k.pair((s) => k.box([0.03, 0.03, 2.0], trim, { at: [s * 0.63, 0.36, -0.05], round: 0.01, finish: "sheen" }));
    for (const [x, y] of [[-0.56, 0.3], [0.56, 0.3], [0, 0.66]]) {
      k.group([x, y, -1.15], [R, 0, 0], undefined, () => k.lathe([[0, -0.4], [0.12, -0.37], [0.155, -0.22], [0.155, 0.24], [0.13, 0.38], [0.1, 0.42], [0, 0.42]], dark, { seg: 14, finish: "sheen" }));
      k.torus(0.15, 0.018, trim, { at: [x, y, -0.76], seg: [5, 14], finish: "sheen" });
      k.cyl(0.1, 0.02, glowColor, { at: [x, y, -1.56], rot: [R, 0, 0], seg: 12, finish: lit });
      k.box(x ? [0.16, 0.05, 0.3] : [0.06, 0.16, 0.3], trim, { at: [x * 0.82, x ? y : y - 0.12, -0.92], round: 0.015 });
    }
    k.pair((s) => k.cyl(0.09, 0.02, glowColor, { at: [s * 0.35, 0.04, 0.5], seg: 12, finish: lit }));
  }
  if (wrecked) k.blob(0.22, "#6b6862", { at: [0.1, 0.9, 0], smooth: true, seed: 3, rough: 0.3, finish: "haze" });
}
export const MAKE_PAINT: Record<string, string[]> = {
  swoop: ["#c8462f", "#2f6fae", "#d8a23a"], barc: ["#8a8f78", "#b7b9b3"], ava: ["#33363b"], v35: ["#5e8a86", "#b0a48a", "#7b6f9a"], flash: ["#c9b98f", "#9a3a32"],
  skiff: ["#8a7a5a"], itt: ["#d8dbe0"], t47: ["#e6e2d8"], cloudcar: ["#d9752b"], koro: ["#4f6e4c", "#6e5a8a"], xj6: ["#e8c23a"],
  // the water craft (2026-10-30, shared/logic WATER_LOOKS)
  bongo: ["#c9a24a", "#b8763c"], aquadon: ["#d8dde2", "#5f7f96"], hydro: ["#2f7fa8", "#d04a3a", "#e0e2e4"],
};
export function buildMake(k: Kit, look: string, wrecked: boolean, name: string): boolean {
  const palette = MAKE_PAINT[look];
  if (!palette) return false;
  const paint = wrecked ? "#4b4742" : pickOf(palette, name);
  const dark = wrecked ? "#2b2926" : "#2b2f36";
  const lit: Finish = wrecked ? "matte" : "glow";
  const glass: Finish = wrecked ? "matte" : "glass";
  const glowColor = wrecked ? dark : C.glow;
  // A turbine along z: its body from `back` to `front` (z) about (x, y), with a lit nozzle at the back
  const engine = (x: number, y: number, back: number, front: number, r: number, color = dark) => {
    const mid = (back + front) / 2;
    const half = (front - back) / 2;
    k.group([x, y, mid], [Math.PI / 2, 0, 0], undefined, () => k.lathe([[0, -half], [r * 0.85, -half * 0.95], [r, -half * 0.5], [r, half * 0.6], [r * 0.8, half * 0.95], [0, half]], color, { seg: 12, finish: "sheen" }));
    k.cyl(r * 0.7, 0.02, glowColor, { at: [x, y, back - 0.01], rot: [Math.PI / 2, 0, 0], seg: 12, finish: lit });
  };
  // A body seen from above (a shape in x and z, +z the nose), `depth` deep from `top` down
  const slab = (points: [number, number][], top: number, depth: number, color = paint, bevel = 0.05) => {
    const s = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
    k.extrude(s, depth, color, { at: [0, top, 0], rot: [Math.PI / 2, 0, 0], bevel, finish: "sheen" });
  };
  switch (look) {
    case "swoop": {
      // A great engine with its intake at the front, the rider sitting low behind it on a short tail (Solo, The Clone Wars)
      engine(0, 0.24, -0.2, 0.95, 0.22, paint);
      k.torus(0.2, 0.035, dark, { at: [0, 0.24, 0.95], seg: [6, 18], finish: "sheen" });
      k.cyl(0.17, 0.02, "#111317", { at: [0, 0.24, 0.96], rot: [Math.PI / 2, 0, 0], seg: 16 });
      k.box([0.22, 0.14, 0.9], paint, { at: [0, 0.2, -0.6], round: 0.05, finish: "sheen" });
      k.box([0.2, 0.07, 0.45], "#2a2420", { at: [0, 0.31, -0.55], round: 0.03 });
      k.rod([-0.26, 0.46, 0.05], [0.26, 0.46, 0.05], 0.016, dark, { seg: 5 });
      k.pair((s) => {
        k.rod([s * 0.1, 0.3, 0.12], [s * 0.2, 0.46, 0.05], 0.014, dark, { seg: 5 });
        k.box([0.02, 0.2, 0.32], paint, { at: [s * 0.13, 0.32, -0.95], rot: [-0.3, 0, 0], finish: "sheen" });
        engine(s * 0.12, 0.12, -1.15, -0.75, 0.05);
      });
      return true;
    }
    case "barc": {
      // The Republic's heavy scout bike: a bulky body, a long prong forward with blaster cannons, cannons at the back (Revenge of the Sith)
      k.group(undefined, [Math.PI / 2, 0, 0], undefined, () => k.lathe([[0, -1.0], [0.14, -0.95], [0.22, -0.6], [0.23, 0.15], [0.17, 0.55], [0.07, 0.8], [0, 0.82]], paint, { seg: 14, finish: "sheen", scale: [1.3, 1, 0.85] }));
      k.box([0.14, 0.08, 0.8], dark, { at: [0, 0.1, 1.15], round: 0.02, finish: "sheen" });
      k.box([0.56, 0.035, 0.18], paint, { at: [0, 0.14, 1.5], round: 0.01, finish: "sheen" });
      k.pair((s) => {
        k.rod([s * 0.08, 0.1, 0.9], [s * 0.08, 0.1, 1.65], 0.018, dark, { seg: 5 });
        k.cyl(0.12, 0.42, dark, { at: [s * 0.2, 0.04, -0.85], rot: [Math.PI / 2, 0, 0], seg: 12, finish: "sheen" });
        k.cyl(0.09, 0.02, glowColor, { at: [s * 0.2, 0.04, -1.07], rot: [Math.PI / 2, 0, 0], seg: 12, finish: lit });
        k.rod([s * 0.3, 0.12, -0.6], [s * 0.3, 0.12, -0.1], 0.02, dark, { seg: 5 });
      });
      k.box([0.26, 0.08, 0.5], "#3a2c20", { at: [0, 0.22, -0.35], round: 0.04 });
      k.torus(0.13, 0.016, dark, { at: [0, 0.33, 0.3], rot: [0.3, 0, 0], arc: Math.PI, seg: [5, 12] });
      return true;
    }
    case "ava": {
      // The Empire's later bike: long, slim and dark, a cannon under the nose and two upright vanes either side of it (Rebels, Andor)
      k.group(undefined, [Math.PI / 2, 0, 0], undefined, () => k.lathe([[0, -0.95], [0.1, -0.9], [0.15, -0.55], [0.14, 0.3], [0.09, 0.75], [0.03, 0.95], [0, 0.97]], paint, { seg: 14, finish: "sheen", scale: [0.95, 1, 0.75] }));
      k.cyl(0.028, 0.55, dark, { at: [0, -0.02, 0.95], rot: [Math.PI / 2, 0, 0], seg: 6, finish: "sheen" });
      k.pair((s) => k.box([0.02, 0.3, 0.42], paint, { at: [s * 0.15, 0.14, 0.72], round: 0.008, finish: "sheen" }));
      k.box([0.2, 0.07, 0.45], "#1c1e22", { at: [0, 0.18, -0.35], round: 0.03 });
      k.torus(0.12, 0.015, dark, { at: [0, 0.3, 0.25], rot: [0.3, 0, 0], arc: Math.PI, seg: [5, 12] });
      engine(0, 0.04, -1.15, -0.7, 0.12);
      return true;
    }
    case "v35": {
      // A closed courier speeder: a long rounded body, a bubble canopy over its two rows of seats (tall enough over a seated rider's head:
      // craftLayout), two big engines either side at the back on their pylons, the bumper and its lamps at the nose, a stripe down each side
      k.extrude(roundedRect(1.3, 2.3, [0.3, 0.3, 0.45, 0.45], -0.65, -1.1), 0.34, paint, { at: [0, 0.4, 0], rot: [Math.PI / 2, 0, 0], bevel: 0.07, finish: "sheen" });
      k.box([1.04, 0.012, 1.3], "#16120e", { at: [0, 0.476, 0.1], round: 0.004 });
      k.sphere(0.5, "#1b2a38", { at: [0, 0.45, 0.1], seg: [16, 10], half: true, scale: [1.1, 1.38, 1.4], finish: glass });
      k.box([1.1, 0.06, 0.12], dark, { at: [0, 0.2, 1.22], round: 0.03, finish: "sheen" });
      k.pair((s) => {
        engine(s * 0.62, 0.38, -1.5, -0.55, 0.19);
        k.box([0.16, 0.06, 0.3], shade(paint, 0.7), { at: [s * 0.5, 0.36, -0.95], round: 0.02 });
        k.box([0.02, 0.05, 2.0], shade(paint, 0.65), { at: [s * 0.665, 0.24, 0], round: 0.01, finish: "sheen" });
        k.cyl(0.045, 0.02, wrecked ? dark : "#fff1c9", { at: [s * 0.4, 0.22, 1.29], rot: [Math.PI / 2, 0, 0], seg: 10, finish: lit });
      });
      k.box([0.9, 0.18, 0.6], shade(paint, 0.8), { at: [0, 0.5, -0.7], round: 0.06, finish: "sheen" });
      return true;
    }
    case "flash": {
      // Naboo's flash speeder: low and long with a pointed nose, the open cockpit sunk into it with its seat backs and a small windscreen,
      // a pod either side on its strut, small fins behind
      slab([[0, 1.5], [0.35, 1.1], [0.55, 0.3], [0.55, -1.1], [-0.55, -1.1], [-0.55, 0.3], [-0.35, 1.1]], 0.5, 0.3);
      k.box([0.66, 0.012, 0.86], "#1f1a16", { at: [0, 0.556, -0.32], round: 0.004 });
      k.pair((s) => k.box([0.26, 0.26, 0.07], "#5a3a2a", { at: [s * 0.17, 0.66, -0.62], rot: [-0.15, 0, 0], round: 0.035 }));
      k.cyl(0.45, 0.2, "#9fd4ea", { at: [0, 0.62, 0.18], arc: Math.PI * 0.6, start: -Math.PI * 0.3, open: true, seg: 12, finish: glass, scale: [1, 1, 0.45] });
      k.box([0.08, 0.012, 1.0], shade(paint, 0.7), { at: [0, 0.556, 0.75], finish: "sheen" });
      k.pair((s) => {
        k.capsule(0.13, 1.3, shade(paint, 0.85), { at: [s * 0.68, 0.3, -0.2], rot: [Math.PI / 2, 0, 0], finish: "sheen" });
        k.cyl(0.095, 0.02, glowColor, { at: [s * 0.68, 0.3, -0.99], rot: [Math.PI / 2, 0, 0], seg: 12, finish: lit });
        k.box([0.16, 0.04, 0.4], shade(paint, 0.75), { at: [s * 0.58, 0.32, -0.25], round: 0.012 });
        k.box([0.02, 0.18, 0.26], paint, { at: [s * 0.4, 0.62, -1.0], rot: [-0.35, 0, s * 0.25], round: 0.006, finish: "sheen" });
      });
      return true;
    }
    case "skiff": {
      // A cargo skiff (Jabba's, Boba Fett's): a long open deck with rails, a raised bow, a helm at the stern and engines under it
      k.box([1.6, 0.16, 3.4], paint, { at: [0, 0.32, 0], round: 0.04, finish: "sheen" });
      k.box([1.3, 0.14, 3.0], shade(paint, 0.65), { at: [0, 0.18, 0], round: 0.04 });
      for (let i = 0; i < 7; i++) k.box([1.5, 0.012, 0.02], shade(paint, 0.8), { at: [0, 0.405, -1.5 + i * 0.5] });
      k.box([1.4, 0.24, 0.5], paint, { at: [0, 0.42, 1.78], rot: [-0.35, 0, 0], round: 0.04, finish: "sheen" });
      k.pair((s) => {
        for (let i = 0; i < 6; i++) k.cyl(0.018, 0.5, dark, { at: [s * 0.76, 0.65, -1.5 + i * 0.6], seg: 5, finish: "sheen" });
        k.rod([s * 0.76, 0.9, -1.55], [s * 0.76, 0.9, 1.55], 0.02, dark, { seg: 5 });
        engine(s * 0.45, 0.12, -1.95, -1.2, 0.13);
      });
      k.box([0.36, 0.55, 0.3], dark, { at: [0, 0.68, -1.4], round: 0.04, finish: "sheen" });
      k.torus(0.13, 0.02, "#59636d", { at: [0, 1.0, -1.25], rot: [-0.4, 0, 0], seg: [5, 14], finish: "sheen" });
      k.box([0.2, 0.04, 0.12], C.amber, { at: [0, 0.92, -1.28], finish: lit });
      return true;
    }
    case "itt": {
      // The Empire's troop transport: an armoured box on repulsors, a sloped cab with a dark window band, doors down its sides, a turret
      // (tall enough to sit in: a seated rider's head under its roof and the feet above its floor, craftLayout)
      k.box([1.3, 0.95, 2.1], paint, { at: [0, 0.72, -0.15], round: 0.06, finish: "sheen" });
      k.box([1.24, 0.62, 0.62], paint, { at: [0, 0.58, 1.1], rot: [-0.4, 0, 0], round: 0.06, finish: "sheen" });
      k.box([1.0, 0.13, 0.04], "#14181d", { at: [0, 0.8, 1.36], rot: [-0.4, 0, 0], finish: glass });
      k.pair((s) => {
        for (const z of [-0.75, 0.1]) k.box([0.03, 0.62, 0.55], shade(paint, 0.72), { at: [s * 0.66, 0.7, z], finish: "sheen" });
        k.box([0.08, 0.1, 2.0], "#3a3f46", { at: [s * 0.62, 0.22, -0.1], round: 0.02, finish: "sheen" });
        k.box([0.02, 0.04, 1.9], "#3a3f46", { at: [s * 0.655, 1.0, -0.2], finish: "sheen" });
        k.cyl(0.04, 0.02, wrecked ? dark : "#fff1c9", { at: [s * 0.42, 0.36, 1.36], rot: [Math.PI / 2, 0, 0], seg: 10, finish: lit });
        engine(s * 0.42, 0.5, -1.45, -1.15, 0.14);
      });
      // (the roof hatch; the turret over it turns with its gunner's aim: craftLayout, GunMount)
      k.cyl(0.27, 0.04, shade(paint, 0.7), { at: [0, 1.2, 0.15], seg: 14, finish: "sheen" });
      k.box([1.0, 0.04, 0.08], "#3a3f46", { at: [0, 1.2, -1.0] });
      return true;
    }
    case "t47": {
      // The snowspeeder: a flat wedge, a notch between its two engine housings at the back, the cockpit forward, cannons either side of
      // the nose, orange bands (The Empire Strikes Back)
      // (deep enough that its crew sit in it, their heads under the canopy: craftLayout)
      slab([[0, 1.4], [0.32, 1.3], [0.9, -0.55], [0.9, -1.1], [0.22, -1.1], [0.16, -0.7], [-0.16, -0.7], [-0.22, -1.1], [-0.9, -1.1], [-0.9, -0.55], [-0.32, 1.3]], 0.5, 0.36);
      k.box([0.5, 0.012, 0.9], "#16120e", { at: [0, 0.556, 0.1], round: 0.004 });
      k.sphere(0.4, "#1b2a38", { at: [0, 0.5, 0.1], seg: [16, 10], half: true, scale: [0.8, 1.5, 1.25], finish: glass });
      k.box([0.3, 0.06, 0.5], shade(paint, 0.8), { at: [0, 0.56, -0.55], round: 0.02, finish: "sheen" });
      k.pair((s) => {
        k.box([0.12, 0.012, 1.0], wrecked ? dark : "#d9752b", { at: [s * 0.5, 0.557, -0.35], rot: [0, s * 0.27, 0] });
        k.cyl(0.17, 0.62, shade(paint, 0.82), { at: [s * 0.6, 0.32, -0.85], rot: [Math.PI / 2, 0, 0], seg: 14, finish: "sheen" });
        k.torus(0.17, 0.016, shade(paint, 0.6), { at: [s * 0.6, 0.32, -0.56], seg: [5, 14], finish: "sheen" });
        k.cyl(0.12, 0.02, glowColor, { at: [s * 0.6, 0.32, -1.165], rot: [Math.PI / 2, 0, 0], seg: 14, finish: lit });
        k.rod([s * 0.42, 0.24, 0.55], [s * 0.42, 0.24, 1.25], 0.028, dark, { seg: 6 });
        k.box([0.1, 0.07, 0.28], dark, { at: [s * 0.42, 0.24, 0.5], round: 0.02 });
        k.box([0.04, 0.012, 0.5], shade(paint, 0.7), { at: [s * 0.62, 0.557, 0.1], rot: [0, s * 0.27, 0] });
      });
      return true;
    }
    case "cloudcar": {
      // Bespin's twin-pod cloud car: two round pods side by side, a wing between them and an ion engine in the middle
      // (each pod big enough to sit in, its front a glass dome over the top half where the one in it is seen, head and shoulders, the legs
      // in the painted half under it, lined dark inside; 2026-12-06, the user: "barely their head exposed": craftLayout)
      const front: [number, number][] = [[0.55, -0.2], [0.55, 0.1], [0.52, 0.32], [0.45, 0.5], [0.33, 0.64], [0.17, 0.72], [0, 0.75]];
      const down = { start: -Math.PI / 2, arc: Math.PI };
      const R = Math.PI / 2;
      const trim = shade(paint, 0.7);
      k.pair((s) => {
        const pod = { at: [s * 0.74, 0.62, 0] as V3, rot: [R, 0, 0] as V3, seg: 20 };
        k.lathe([[0, -1.0], [0.16, -0.98], [0.33, -0.9], [0.45, -0.76], [0.52, -0.56], [0.55, -0.32], [0.55, -0.2]], paint, { ...pod, finish: "sheen" });
        k.lathe(front, paint, { ...pod, ...down, finish: "sheen" });
        k.lathe(front.map(([r, z]) => [r * 0.95, z] as [number, number]), "#23272d", { ...pod, ...down, finish: "cloth" });
        k.lathe(front, "#9fd4ea", { ...pod, start: Math.PI / 2, arc: Math.PI, finish: glass });
        k.cyl(0.54, 0.02, "#23272d", { at: [s * 0.74, 0.62, -0.2], rot: [R, 0, 0], seg: 20, finish: "cloth" });
        k.box([0.5, 0.03, 0.62], "#2c3036", { at: [s * 0.74, 0.18, 0.2] });
        k.box([0.36, 0.42, 0.06], "#3a3230", { at: [s * 0.74, 0.62, -0.15], round: 0.03 });
        k.torus(0.553, 0.018, trim, { at: [s * 0.74, 0.62, -0.2], seg: [5, 24], finish: "sheen" });
        k.torus(0.553, 0.018, trim, { at: [s * 0.74, 0.62, -0.62], scale: [0.95, 0.95, 1], seg: [5, 24], finish: "sheen" });
        // the twin blasters under the pod, the tail fin swept back over it
        k.pair((g) => k.rod([s * 0.74 + g * 0.1, 0.12, -0.1], [s * 0.74 + g * 0.1, 0.12, 0.85], 0.026, dark, { seg: 6 }));
        k.box([0.24, 0.06, 0.3], dark, { at: [s * 0.74, 0.12, -0.05], round: 0.02 });
        k.box([0.03, 0.32, 0.42], trim, { at: [s * 0.74, 1.18, -0.62], rot: [-0.45, 0, 0], round: 0.01, finish: "sheen" });
      });
      k.box([1.0, 0.14, 0.7], shade(paint, 0.85), { at: [0, 0.62, -0.1], round: 0.04, finish: "sheen" });
      engine(0, 0.62, -0.85, 0.25, 0.2);
      return true;
    }
    case "koro": {
      // Zam Wesell's Koro-2: a teardrop body with the cockpit at its back and two long prongs reaching forward (Attack of the Clones)
      k.capsule(0.3, 0.7, paint, { at: [0, 0.42, -0.45], rot: [Math.PI / 2, 0, 0], scale: [1, 0.75, 1], finish: "sheen" });
      k.sphere(0.34, "#1b2a38", { at: [0, 0.58, -0.55], seg: [14, 10], half: true, scale: [1, 1.62, 1.2], finish: glass });
      k.pair((s) => {
        k.rod([s * 0.2, 0.38, -0.15], [s * 0.28, 0.36, 1.35], 0.07, paint, { seg: 8, finish: "sheen" });
        k.sphere(0.05, glowColor, { at: [s * 0.28, 0.36, 1.4], seg: [8, 6], finish: lit });
        k.box([0.02, 0.22, 0.3], shade(paint, 0.8), { at: [s * 0.16, 0.6, -0.95], rot: [-0.3, 0, s * 0.3], finish: "sheen" });
      });
      k.cyl(0.08, 0.02, glowColor, { at: [0, 0.42, -1.12], rot: [Math.PI / 2, 0, 0], seg: 10, finish: lit });
      return true;
    }
    case "bongo": {
      // A Gungan bongo (The Phantom Menace): a body like a squid's, three bubble canopies along its back, fins round it like a
      // cuttlefish's, and the tentacle-fins that drive it trailing behind
      // (tall enough over a seated rider, and deep enough under one that the feet stay in it, a bubble over each seat: craftLayout;
      // 2026-12-06, the user: "legs poking out")
      k.capsule(0.42, 1.5, paint, { at: [0, 0.42, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.85, 1], finish: "sheen" });
      [-0.65, -0.1, 0.45].forEach((z, i) => k.sphere(i === 1 ? 0.3 : 0.28, "#9fd8e8", { at: [0, 0.72, z], seg: [12, 8], half: true, scale: [1, 1.45, 1.1], finish: glass }));
      k.pair((s) => {
        k.box([0.5, 0.03, 1.4], shade(paint, 0.85), { at: [s * 0.55, 0.4, 0], rot: [0, 0, s * -0.15], round: 0.012, finish: "sheen" });
        for (let i = 0; i < 3; i++) k.rod([s * 0.12 * (i - 1), 0.42, -1.05], [s * (0.18 + 0.2 * i), 0.36 - 0.05 * i, -2.1 - 0.15 * i], 0.05 - i * 0.01, shade(paint, 0.75), { seg: 6, finish: "sheen" });
      });
      k.sphere(0.12, glowColor, { at: [0, 0.4, 1.12], seg: [8, 6], finish: lit });
      return true;
    }
    case "aquadon": {
      // A submersible (house rule): a fat round hull the crew sits inside (2026-10-30: big enough to hold them seated, craftLayout), a broad
      // window at its nose where the pilot is seen, a fin on its back, a lit screw behind (2026-12-06: the bow's upper half glass, over the
      // pilot's head and shoulders, the lower half painted and lined dark, the cabin behind a bulkhead)
      const bow: [number, number][] = [[0.6, 0.15], [0.6, 0.55], [0.57, 0.75], [0.49, 0.92], [0.36, 1.06], [0.19, 1.14], [0, 1.16]];
      const hull = { at: [0, 0.62, 0] as V3, rot: [Math.PI / 2, 0, 0] as V3, seg: 20 };
      k.lathe([[0, -1.35], [0.2, -1.32], [0.4, -1.22], [0.54, -1.02], [0.6, -0.75], [0.6, 0.15]], paint, { ...hull, finish: "sheen" });
      k.lathe(bow, paint, { ...hull, start: -Math.PI / 2, arc: Math.PI, finish: "sheen" });
      k.lathe(bow.map(([r, z]) => [r * 0.95, z] as [number, number]), "#23272d", { ...hull, start: -Math.PI / 2, arc: Math.PI, finish: "cloth" });
      k.lathe(bow, "#7fc4e0", { ...hull, start: Math.PI / 2, arc: Math.PI, finish: glass });
      k.cyl(0.59, 0.02, "#23272d", { at: [0, 0.62, 0.15], rot: [Math.PI / 2, 0, 0], seg: 20, finish: "cloth" });
      k.box([0.6, 0.03, 0.75], "#2c3036", { at: [0, 0.21, 0.55] });
      k.torus(0.603, 0.02, shade(paint, 0.7), { at: [0, 0.62, 0.15], seg: [5, 24], finish: "sheen" });
      k.box([0.04, 0.4, 0.55], shade(paint, 0.7), { at: [0, 1.36, -0.35], round: 0.02, finish: "sheen" });
      k.pair((s) => k.box([0.5, 0.04, 0.3], shade(paint, 0.7), { at: [s * 0.65, 0.5, -0.9], round: 0.012, finish: "sheen" }));
      k.torus(0.3, 0.045, dark, { at: [0, 0.62, -1.42], seg: [6, 16], finish: "sheen" });
      k.cyl(0.22, 0.02, glowColor, { at: [0, 0.62, -1.43], rot: [Math.PI / 2, 0, 0], seg: 12, finish: lit });
      return true;
    }
    case "hydro": {
      // A hydrospeeder (house rule): a speeder bike's body on a hull that skims the water, a spray vane at the stern
      k.box([0.55, 0.16, 1.7], paint, { at: [0, 0.14, 0], round: 0.07, finish: "sheen" });
      k.capsule(0.16, 0.9, shade(paint, 0.9), { at: [0, 0.3, 0.15], rot: [Math.PI / 2, 0, 0], finish: "sheen" });
      k.box([0.24, 0.08, 0.5], "#2a2420", { at: [0, 0.38, -0.3], round: 0.03 });
      k.rod([-0.25, 0.55, 0.35], [0.25, 0.55, 0.35], 0.016, dark, { seg: 5 });
      engine(0, 0.2, -1.1, -0.6, 0.13);
      k.box([0.5, 0.2, 0.03], shade(paint, 0.8), { at: [0, 0.28, -1.0], round: 0.01, finish: "sheen" });
      return true;
    }
    case "xj6": {
      // Anakin's yellow airspeeder: two long turbojets out in front, joined by a glowing binder, towing the open cockpit behind them
      k.pair((s) => {
        engine(s * 0.32, 0.42, 0.2, 1.8, 0.15, paint);
        k.cyl(0.11, 0.02, "#111317", { at: [s * 0.32, 0.42, 1.81], rot: [Math.PI / 2, 0, 0], seg: 12 });
        k.rod([s * 0.32, 0.42, 0.3], [s * 0.14, 0.42, -0.2], 0.03, dark, { seg: 5 });
      });
      k.rod([-0.3, 0.42, 1.3], [0.3, 0.42, 1.3], 0.012, glowColor, { seg: 5, finish: lit });
      // (the tub deep and long enough that the pilot's feet are in its nose, not hanging under it, the chest and head over its rim;
      // 2026-12-06, the user: "legs poking out of the bottom": craftLayout)
      k.capsule(0.28, 1.0, paint, { at: [0, 0.42, -0.6], rot: [Math.PI / 2, 0, 0], scale: [1.15, 0.85, 1], finish: "sheen" });
      k.box([0.4, 0.03, 0.9], "#2a2420", { at: [0, 0.652, -0.62], round: 0.012 });
      k.cyl(0.3, 0.14, "#9fd4ea", { at: [0, 0.72, -0.3], arc: Math.PI * 0.6, start: -Math.PI * 0.3, open: true, seg: 10, finish: glass, scale: [1, 1, 0.45] });
      k.box([0.02, 0.22, 0.3], paint, { at: [0, 0.72, -1.2], rot: [-0.4, 0, 0], finish: "sheen" });
      return true;
    }
  }
  return false;
}
