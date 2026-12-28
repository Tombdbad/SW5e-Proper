// Buildings and settlements as they are seen from afar, on the maps above the street. Moved out of models.tsx on 2026-12-28.
import { shipParts, useShipParts } from "./interiors/body";
import { buildShip, KitHull, SHIP_KIT } from "./shipModels";
import { archShape, Kit, Model, shade, C, planRect, upright, crate, domeOn, vaporator, tower, rocks, hullWreck } from "./kit";

export function BuildingModel({ type, wall }: { type: string; wall: string }) {
  // (a landing bay holds the starship kit's freighter once it is in, drawn on its own; the old procedural one until then)
  useShipParts();
  const bay = BAY_TYPES.test(type);
  const kit = bay && !!shipParts()?.[BAY_SHIP];
  return (
    <>
      <Model id={`bldg:${type}:${wall}:${kit ? "kit" : ""}`} build={(k) => buildBuilding(k, type, wall, kit)} />
      {kit && <BayShip />}
    </>
  );
}
const BAY_TYPES = /spaceport|landing|docking|speeder platform/;
const BAY_SHIP = "ship_civilian_medium";
// The freighter in a round landing bay: a building's model is a token, not drawn to the street's scale, so the ship is fitted to the bay's pit
// (the saucer freighter, 3 long and at most 2.4 across, set down on its floor and turned a little) rather than drawn at its real size
function BayShip() {
  const kit = SHIP_KIT[BAY_SHIP];
  const s = Math.min(3 / kit.length, 2.4 / kit.beam);
  return (
    <group position={[0, 0.12, 0]} rotation={[0, 0.6, 0]}>
      <KitHull ship={{ size: "Medium", role: "freighter", status: "landed", name: "bay freighter" }} name={BAY_SHIP} s={s} />
    </group>
  );
}

function buildBuilding(k: Kit, type: string, wall: string, kitShip = false) {
  const trim = shade(wall, 0.75);
  if (/cantina/.test(type)) {
    // A great dome with smaller ones round it, an arched way in under a lit sign, vaporators
    domeOn(k, [0, 0, 0], 1.5, wall);
    domeOn(k, [1.35, 0, 0.75], 0.8, wall);
    domeOn(k, [-1.1, 0, 0.9], 0.6, wall);
    const arch = archShape(0.7, 0.9);
    k.extrude(arch, 0.5, "#3a2c20", { at: [0, 0, 1.15] });
    k.box([0.6, 0.14, 0.06], C.glow, { at: [0, 1.05, 1.42], round: 0.03, finish: "glow" });
    vaporator(k, [-1.3, 0, -0.9]);
    return;
  }
  if (BAY_TYPES.test(type)) {
    // A round bay sunk into the ground, ringed with lights, a control tower, a ship in it (BayShip, the kit's, when it is in)
    k.lathe([[2.4, 0], [2.4, 0.45], [2.2, 0.5], [2.15, 0.12], [0, 0.12]], /docking/.test(type) ? C.steel : wall, { seg: 36 });
    k.cyl(2.12, 0.02, "#2c333b", { at: [0, 0.13, 0], seg: 36 });
    k.torus(1.8, 0.03, C.amber, { at: [0, 0.15, 0], rot: [Math.PI / 2, 0, 0], seg: [4, 40], finish: "glow" });
    for (let i = 0; i < 8; i++) k.sphere(0.07, "#ff5a5a", { at: [Math.cos(i * 0.785) * 2.3, 0.5, Math.sin(i * 0.785) * 2.3], finish: "glow", seg: [6, 4] });
    if (/spaceport|docking/.test(type)) tower(k, [2.2, 0, -2.0], 0.36, 2.4, /docking/.test(type) ? C.steel : wall);
    if (!kitShip) k.group([0, 0.4, 0], [0, 0.6, 0], 0.5, () => buildShip(k, "freighter", false, false, "#b9b1a0"));
    return;
  }
  if (/market|promenade/.test(type)) {
    for (const [x, z, c] of [[-0.9, -0.8, "#c8663a"], [0.9, -0.7, "#e8dcc0"], [-0.8, 0.9, "#4f8a8b"], [0.9, 0.9, "#a1495a"]] as [number, number, string][]) {
      k.box([1.0, 0.6, 0.9], wall, { at: [x, 0.3, z], round: 0.08 });
      k.cyl(0.7, 1.15, c, { at: [x, 0.62, z], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, open: true, seg: 14, finish: "cloth", scale: [0.5, 1, 1] });
    }
    return;
  }
  if (/garrison|command post|operations|gate/.test(type)) {
    if (/gate/.test(type)) {
      const gate = archShape(1.6, 1.6);
      const outer = archShape(2.8, 2.1);
      outer.holes.push(gate);
      k.extrude(outer, 0.8, wall, { at: [0, 0, -0.4], bevel: 0.05 });
      k.box([1.5, 1.3, 0.1], C.amber, { at: [0, 0.65, 0], finish: "glow" });
      return;
    }
    // A low bunker curving up to a gun deck, with turrets, a mast and a lit door
    k.lathe([[2.1, 0], [2.1, 0.15], [1.9, 0.6], [1.6, 1.0], [1.5, 1.1], [0, 1.12]], "#59636d", { seg: 28, finish: "sheen" });
    k.lathe([[0.9, 1.1], [0.9, 1.5], [0.7, 1.75], [0, 1.78]], "#4a545f", { seg: 20, finish: "sheen" });
    for (const [x, z, r] of [[-1.2, 1.0, 0], [1.2, -1.0, Math.PI]]) {
      k.sphere(0.3, "#2f363d", { at: [x, 1.1, z], half: true, finish: "sheen" });
      k.cyl(0.05, 0.8, "#2f363d", { at: [x + Math.sin(r) * 0.4, 1.2, z + Math.cos(r) * 0.4], rot: [Math.PI / 2, 0, 0], seg: 8 });
    }
    vaporator(k, [0.3, 1.75, 0.2], 1.4);
    k.extrude(archShape(0.8, 0.9), 0.3, C.red, { at: [0, 0, 1.85], finish: "glow" });
    return;
  }
  if (/medcenter/.test(type)) {
    upright(k, planRect(2.8, 2.0, 0.6), 1.5, "#e9edf0", { bevel: 0.06 });
    domeOn(k, [0, 1.5, 0], 0.85, "#e9edf0");
    upright(k, planRect(2.84, 2.04, 0.62), 0.2, C.glow, { y: 0.9, finish: "glow" });
    return;
  }
  if (/workshop|engineering/.test(type)) {
    const color = /engineering/.test(type) ? C.steel : wall;
    upright(k, planRect(2.6, 2.0, 0.3), 1.1, color, { bevel: 0.05 });
    k.cyl(1.0, 2.6, shade(color, 0.85), { at: [0, 1.1, 0], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 16, scale: [0.6, 1, 1] });
    k.cyl(0.5, 1.4, "#59636d", { at: [1.7, 0.7, 0.5], seg: 16, finish: "sheen" });
    k.cyl(0.2, 1.0, "#3b3f45", { at: [-0.8, 2.0, -0.5], seg: 12, finish: "sheen" });
    k.extrude(archShape(1.0, 0.9), 0.06, C.amber, { at: [0, 0, 1.0], finish: "glow" });
    return;
  }
  if (/residences|habitat/.test(type)) {
    upright(k, planRect(1.6, 1.8, 0.4), 1.2, wall, { at: [-0.6, 0, 0], bevel: 0.05 });
    upright(k, planRect(1.4, 1.4, 0.5), 2.0, wall, { at: [0.8, 0, -0.3], bevel: 0.05 });
    domeOn(k, [0.8, 2.0, -0.3], 0.6, wall);
    domeOn(k, [-0.6, 1.2, 0], 0.5, wall);
    for (let i = 0; i < 3; i++) k.box([0.3, 0.2, 0.05], "#ffd98a", { at: [0.8, 0.5 + i * 0.55, 0.42], round: 0.05, finish: "glow" });
    return;
  }
  if (/palace/.test(type)) {
    k.lathe([[2.3, 0], [2.3, 0.9], [2.2, 1.0], [0, 1.0]], wall, { seg: 32 });
    domeOn(k, [0, 1.0, 0], 1.6, wall);
    for (const [x, z] of [[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]]) tower(k, [x, 0, z], 0.35, 2.4, wall);
    k.extrude(archShape(0.9, 1.2), 0.4, "#3a2c20", { at: [0, 0, 2.1] });
    k.torus(2.3, 0.06, trim, { at: [0, 0.9, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 40] });
    return;
  }
  if (/estates|manor/.test(type)) {
    // A great house with a tiled roof and a tower, in a walled garden with a gate
    upright(k, planRect(3.4, 3.0, 0.1), 0.32, "#8a8478", { y: 0 });
    upright(k, planRect(3.0, 2.6, 0.1), 0.02, "#5a8a4a", { y: 0.32 });
    upright(k, planRect(1.8, 1.2, 0.2), 0.9, wall, { at: [0, 0, -0.4], y: 0.34, bevel: 0.04 });
    k.cone(1.15, 0.7, "#8a4a3a", { at: [0, 1.58, -0.4], seg: 4, rot: [0, Math.PI / 4, 0] });
    tower(k, [0.95, 0.34, -0.9], 0.22, 1.5, wall);
    for (const [x, z] of [[-1.4, 1.2], [-1.0, 1.25], [1.0, 1.2], [1.4, 1.25]]) k.blob(0.2, "#3f7d3a", { at: [x, 0.5, z], smooth: true, rough: 0.15, seed: x * 3 });
    k.box([0.5, 0.3, 0.08], C.gold, { at: [0, 0.5, 1.5], round: 0.03, finish: "sheen" });
    return;
  }
  if (/junkyard|scrap/.test(type)) {
    // Heaps of scrap, a crane and stacked containers
    rocks(k, [[-1.0, -0.6, 0.9, "#6a5a4a"], [1.0, 0.6, 0.8, "#59636d"], [0.2, 1.1, 0.5, "#7a5a3a"]]);
    for (const [x, z, c, y] of [[-1.5, 1.0, "#a1495a", 0], [-1.5, 1.0, "#4f8a8b", 0.5], [1.7, -0.8, "#c8663a", 0]] as [number, number, string, number][]) k.box([1.0, 0.5, 0.5], c, { at: [x, 0.25 + y, z], round: 0.02 });
    k.cyl(0.06, 2.2, C.steelDark, { at: [0.4, 1.1, -1.0], seg: 8, finish: "sheen" });
    k.rod([0.4, 2.2, -1.0], [1.5, 1.6, -0.4], 0.04, C.amber, { finish: "sheen" });
    k.box([0.18, 0.18, 0.18], C.steelDark, { at: [1.5, 1.4, -0.4], finish: "sheen" });
    return;
  }
  if (/tenements/.test(type)) {
    for (const [x, z, h] of [[-0.9, 0, 2.0], [0.2, -0.3, 2.6], [1.2, 0.2, 1.6]]) {
      upright(k, planRect(0.9, 1.2, 0.1), h, wall, { at: [x, 0, z], bevel: 0.03 });
      for (let i = 0; i < Math.floor(h / 0.5); i++) k.box([0.2, 0.14, 0.04], "#ffd98a", { at: [x, 0.3 + i * 0.5, z + 0.62], round: 0.03, finish: i % 3 ? "matte" : "glow" });
    }
    return;
  }
  if (/warehouse|cargo/.test(type)) {
    k.box([3.2, 1.0, 2.0], C.steel, { at: [0, 0.5, 0], round: 0.06, finish: "sheen" });
    k.cyl(1.0, 3.2, "#59636d", { at: [0, 1.0, 0], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 18, finish: "sheen" });
    for (let i = 0; i < 5; i++) k.torus(1.0, 0.03, "#3b4148", { at: [-1.4 + i * 0.7, 1.0, 0], rot: [0, Math.PI / 2, 0], arc: Math.PI, seg: [4, 16] });
    k.box([1.6, 0.9, 0.05], "#2f363d", { at: [0, 0.45, 1.02], round: 0.02 });
    crate(k, [2.0, 0, 0.6], [0.6, 0.6, 0.6], C.olive);
    return;
  }
  if (/archive/.test(type)) {
    tower(k, [0, 0, 0], 1.0, 3.0, wall);
    k.lathe([[1.9, 0], [1.9, 0.45], [1.7, 0.5], [0, 0.5]], wall, { seg: 28 });
    return;
  }
  if (/hideout/.test(type)) {
    k.sphere(1.4, "#3b3f45", { at: [0, -0.4, 0], theta: [0, 1.2], seg: [20, 8] });
    k.extrude(archShape(0.7, 0.6), 0.3, C.red, { at: [0, 0, 1.1], finish: "glow" });
    rocks(k, [[-1.8, 0.8, 0.5], [1.6, -0.9, 0.4]]);
    return;
  }
  if (/camp/.test(type)) {
    for (const [x, z, c] of [[-1, -0.5, "#8a6f4a"], [1, -0.3, "#7a6040"], [0, 1.1, "#96794f"]] as [number, number, string][]) k.cone(0.8, 1.2, c, { at: [x, 0.6, z], seg: 9, finish: "cloth" });
    k.blob(0.18, "#ffb347", { at: [0, 0.18, 0], smooth: true, rough: 0.3, seed: 3, squash: [1, 1.6, 1], finish: "glow" });
    return;
  }
  if (/cave/.test(type)) {
    rocks(k, [[0, 0, 1.9], [1.6, 0.8, 0.9, "#5a5753"], [-1.4, 0.6, 0.7]]);
    k.sphere(0.75, "#0a0a0a", { at: [0, 0.4, 1.5], scale: [1, 0.8, 0.5], seg: [12, 10] });
    return;
  }
  if (/ruin/.test(type)) {
    k.box([3.4, 0.2, 2.6], "#6d6a66", { at: [0, 0.1, 0], round: 0.05 });
    for (const [x, z, h] of [[-1.3, -0.9, 2], [1.3, -0.9, 1.1], [-1.3, 0.9, 0.7], [1.3, 0.9, 1.7], [0, -0.9, 1.4]]) {
      k.lathe([[0.3, 0], [0.3, 0.08], [0.24, 0.14], [0.22, h], [0, h]], "#8a8680", { at: [x, 0.2, z], seg: 12 });
      k.blob(0.2, "#8a8680", { at: [x, 0.2 + h, z], seed: x + z, rough: 0.4, squash: [1, 0.5, 1] });
    }
    k.extrude(archShape(1.0, 1.4), 0.3, "#7e7a74", { at: [0, 0.2, -1.05], bevel: 0.04 });
    rocks(k, [[0.3, 0.5, 0.45]]);
    return;
  }
  if (/wreck/.test(type)) {
    hullWreck(k);
    rocks(k, [[1.6, 1, 0.4, "#3a3835"]]);
    return;
  }
  if (/trailhead/.test(type)) {
    k.cyl(0.08, 1.6, "#8a6f4a", { at: [0, 0.8, 0], seg: 8 });
    k.box([0.9, 0.35, 0.06], "#c9a56e", { at: [0.3, 1.3, 0], round: 0.04 });
    rocks(k, [[-0.8, 0.5, 0.45]]);
    return;
  }
  upright(k, planRect(2.4, 2.2, 0.7), 1.4, wall, { bevel: 0.05 });
  domeOn(k, [0, 1.4, 0], 0.8, wall);
}

export function SettlementModel({ type, wall }: { type: string; wall: string }) {
  return <Model id={`town:${type}:${wall}`} build={(k) => buildSettlement(k, type, wall)} />;
}

function buildSettlement(k: Kit, type: string, wall: string) {
  if (/city/.test(type)) {
    // Spires of different heights on a round plaza, lit windows up their sides
    k.cyl(2.3, 0.2, "#3b4654", { at: [0, 0.1, 0], seg: 32 });
    for (const [i, [x, z, h, r]] of ([[0, 0, 3.4, 0.5], [-1.1, 0.6, 2.2, 0.4], [1, -0.6, 2.6, 0.45], [0.9, 1, 1.5, 0.4], [-0.9, -1, 1.8, 0.35]] as const).entries()) tower(k, [x, 0.2, z], r, h, i % 2 ? "#8a94a3" : "#a3adba");
    k.torus(1.2, 0.05, "#59636d", { at: [0, 1.6, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 30], finish: "sheen" });
    return;
  }
  if (/town/.test(type)) {
    domeOn(k, [0, 0, 0], 1.1, wall);
    domeOn(k, [1.4, 0, 0.5], 0.7, wall);
    domeOn(k, [-1.2, 0, 0.8], 0.8, wall);
    upright(k, planRect(1.2, 0.9, 0.3), 0.8, wall, { at: [0.3, 0, -1.3], bevel: 0.04 });
    vaporator(k, [-0.6, 0, -1.2]);
    return;
  }
  if (/outpost/.test(type)) {
    k.lathe([[1.6, 0], [1.6, 0.2], [1.3, 0.9], [1.0, 1.05], [0, 1.08]], "#59636d", { seg: 24, finish: "sheen" });
    vaporator(k, [0, 1.05, 0], 2.0);
    crate(k, [1.9, 0, 0], [0.8, 0.6, 0.8], C.olive);
    k.cyl(0.8, 0.16, "#2c333b", { at: [-2, 0.08, 0.6], seg: 20 });
    return;
  }
  if (/station/.test(type)) {
    k.torus(1.8, 0.28, C.steel, { at: [0, 1.4, 0], rot: [Math.PI / 2.4, 0, 0], seg: [12, 40], finish: "sheen" });
    for (let i = 0; i < 4; i++) k.cyl(0.05, 1.8, "#59636d", { at: [0, 1.4, 0], rot: [Math.PI / 2.4, i * 0.785, Math.PI / 2], seg: 6 });
    k.lathe([[0.3, 0.2], [0.5, 0.5], [0.5, 2.3], [0.3, 2.6], [0, 2.7]], "#a3adba", { seg: 18, finish: "sheen" });
    k.sphere(0.1, "#ff5a5a", { at: [0, 2.75, 0], finish: "glow", seg: [8, 6] });
    return;
  }
  if (/cave/.test(type)) {
    rocks(k, [[0, 0, 1.6], [1.5, 0.5, 1, "#5a5753"], [-1.3, 0.9, 0.8]]);
    k.sphere(0.6, "#0a0a0a", { at: [0.2, 0.4, 1.3], scale: [1, 0.8, 0.5], seg: [12, 10] });
    return;
  }
  if (/ruin/.test(type)) return buildBuilding(k, "ruin", wall);
  if (/crash/.test(type)) {
    hullWreck(k);
    k.box([0.8, 0.2, 0.5], "#59636d", { at: [1.8, 0.1, 1.2], rot: [0, 0.5, 0.2], round: 0.03 });
    k.blob(0.2, "#ffb347", { at: [-1.6, 0.25, -0.5], smooth: true, rough: 0.3, seed: 2, squash: [1, 1.5, 1], finish: "glow" });
    return;
  }
  if (/camp/.test(type)) return buildBuilding(k, "camp", wall);
  domeOn(k, [0, 0, 0], 1.4, wall);
}
