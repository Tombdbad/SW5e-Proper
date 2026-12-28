import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { create } from "zustand";
import { speederKind } from "@shared/logic";
import { genderOf } from "@shared/logic/relations";
import { WALL_TILE, wallMaterial, type WallSet } from "./surfaces";
import { useModels, splitByFinish } from "./interiors/assets";
import { advance, personaOf, footing, footwork, strideLength, looking, lookStep, glance, HEADS, type Head, FEET, type GroundAt, type Persona, type Wave, bob, LIMB, DEKA, limbMaterial, applyPivots, humanPose, easeMotion, eased, motion, nowSeconds, holdOf, saberStyleOf, type Motion, type Hold, type SaberStyle, standing, gaitPose, bodyOf, rollBall, restPose, applyPose, setLimbQuaternion, GAITS, easeSit, smooth, seatedPose, shotPose, blendPose, envelope, crewPose, standActPose, overlayAct, STAND_ACT_SECONDS, trackFigure, posedPoint, GLOWS, bowArms, gunArms, aimStep, aimTurns, type AimState, type Glow, type Gait, type Stride, type SeatState, type SeatPose, type SeatRole, turnStep, turnStyleOf, turnLead, turnBank, wrapYaw, type TurnStyle, type Turning, reachGrips } from "./interiors/limbs";
import { loadArmour, useArmourParts, bodyParts, useBodyParts, creatureParts, useCreatureParts, faceParts, useFaceParts, hairParts, useHairParts, gunParts, useGunParts, archParts, useArchParts, modParts, useModParts, modIntParts, useModIntParts, speciesParts, useSpeciesParts } from "./interiors/body";
import { ACT_OUT, CLIPS, fallOver, fallStep, falling, TALK_CLIP, clipState, setClip, flungState, saberKitOf, unbendOf, wholeTip, type SaberKit } from "./interiors/limbs";
import { fistsOf, type Fists } from "./interiors/saberplay";
import { ARROW, handOf, wantsOf, suitWorn, glovesOf, bootsOf, hasBandolier, costumeOfArmour, costumeOfClothes, type Gear, type Want } from "./interiors/gear";
import { gunGeometry } from "./interiors/weapons";
import { Exhaust, nozzlesOf, type ExhaustStyle } from "./vfx";
import { MOD_REGIONS, INTERIOR_LOOK, roofEdgeRuns, roofTileOf, roofTiles, skinScaleY, type ExtPack, type Skin, type BayPlace, type InteriorStyle, type RoomPiece } from "./interiors/modular";
import { archColour, turnFor, reliefOf, type Family } from "./interiors/architecture";
import { moduleAnchor } from "./interiors/anchors";
import { composeSaber, tintGlow, withFits, withHalo, type Fit, modelInfo, itemRef, assetPath, modelUrl } from "./interiors/items";
import { toneNameOf, type KitLook } from "./interiors/kitbash";
import { TONES } from "./interiors/tones";
import { speederWear, type Wear } from "./interiors/wear";
import { type Bend } from "./interiors/Walls";
import { buildDroid, HAILFIRE_CAMBER, UNITS_PER_M, droidStature, droidSeries, FOOT, droidBuilt, type Plan, NATURAL, creaturePlan, sizeCat, beastMetres, beastBuilt, beastScale, hideOf, buildCreature, SERPENT_NECK, slug, constructKind, MACHINE_GAIT, machineFit, buildConstruct } from "./creatureModels";
import { type V3, type Finish, FINISHES, MATERIALS, roundedRect, archShape, Kit, CACHE, useModel, Model, Meshes, furShellMaterial, hue, pickOf, shade, mix, C, planRect, upright, shell, type Style, r2, TexturedBody, DOOR_W, DOOR_H, doorShape } from "./kit";
import { buildSpeeder, MAKE_PAINT, buildMake } from "./vehicleShapes";
import { type Look, HUMAN_TONES, lookOf, useSpecies, type Attach, type Outfit, outfitOf, costumeKit, buildHumanoid, upper } from "./people";
import { ArchPiece, modColour, MOD_BASE, ModPiece } from "./furniture";
export { type BlockHole, BLOCK_WALL, RoomBlock, DoorLeaf, ModIntPiece, DRUM_MIN_R, type Drum, drumPlan, KitRoomBlock, Opening, CurvedPiece } from "./roomPieces";
export { BuildingModel, SettlementModel } from "./buildings";
export { Furniture, ArchPiece, ModPiece, Decor, useLamps, LampLight } from "./furniture";
export { type Look, type HeadPart, SPECIES_HEADS, HUMAN_TONES, type MarkFamily, MARK_FAMILIES, type Marks, marksOf, lookOf, useSpecies, type Attach, type Outfit, outfitOf, type CostumePart, type CostumeKit, costumeKit, costumeDress, sculpt, buildHumanoid, CONE_FROM, coneSkull, MARK_GRID, MARK_RECT, markGeometry, HAIR_MALE, HAIR_FEMALE, BEARDS, HANGING, hairStyleOf, beardOf, faceKindOf, browKindOf, headFitOf } from "./people";
export { buildSpeeder } from "./vehicleShapes";
export { type V3, type Finish, FINISHES, MATERIALS, type PartOptions, roundedRect, archShape, Kit, type Baked, useModel, Model, Meshes, furShellMaterial, hue, pickOf, C, planShape, planRect, type Style, DOOR_OPEN_SECONDS, DOOR_W, DOOR_H, WINDOW_REACH } from "./kit";
export * from "./creatureModels";
export * from "./shipModels";
// The finishes a figure's colours may be dressed in, over the plain ones they were drawn in
export const FIGURE_FINISHES: Finish[] = ["skin", "face", "fabric", "leather", "shell", "plate", "scales", "hair", "fur", "droid", "cyber", "weave", "mesh"];

// ---------------------------------------------------------------------------------------------
// Fur (2026-10-26, asked by the user: "give hairy creatures a more realistic look"). A furry body is drawn again in shells, each pushed
// out along the surface a little further than the last and drooping a little, and each keeps only the texels of the strand map
// (textures/figure/fur/strands.png) whose hair reaches that high: hairs that thin to their tips, darker at the roots. The shells are
// one instanced draw (the instance is the shell); on a moving figure the shells' material swings with the limbs (interiors/limbs.ts).
// ---------------------------------------------------------------------------------------------
export const FUR_SHELLS = { full: 12, lite: 6 };

// How many models are baked now (for the play-through test and the gallery)
export const bakedCount = () => CACHE.size;
export { shade, mix };

// Where the stools of a table stand, in squares from the corner of its footprint, and the way each faces (toward the middle): a Sabacc table has
// five (2026-10-27: the people who play at it sit on them: LocalMap Life, the gallery's `table`)
export const SABACC_STOOLS = 5;
export function stoolsOf(name: string, w: number, h: number): { x: number; y: number; face: number }[] {
  if (!/sabacc/i.test(name)) return [];
  const r = Math.min(w, h) * 0.5;
  return Array.from({ length: SABACC_STOOLS }, (_, i) => {
    const a = i * ((Math.PI * 2) / SABACC_STOOLS) + 0.6;
    return { x: w / 2 + Math.cos(a) * r, y: h / 2 + Math.sin(a) * r, face: Math.atan2(-Math.cos(a), -Math.sin(a)) };
  });
}

export function styleOf(biome: string, buildingType = ""): Style {
  if (/starship|station/.test(buildingType) || /station|gas giant|ocean/.test(biome)) return { corner: 0.85, arch: false, porthole: true, dome: false, band: true };
  if (/cave|ruin|trailhead/.test(buildingType)) return { corner: 0.6, arch: true, porthole: false, dome: false, band: false };
  if (biome === "desert") return { corner: 1.4, arch: true, porthole: false, dome: true, band: true };
  if (biome === "ice") return { corner: 1.1, arch: true, porthole: true, dome: true, band: false };
  if (/forest|jungle|swamp|temperate/.test(biome)) return { corner: 0.6, arch: true, porthole: false, dome: false, band: true };
  if (/volcanic|barren/.test(biome)) return { corner: 0.25, arch: false, porthole: false, dome: false, band: true };
  return { corner: 0.3, arch: false, porthole: false, dome: false, band: true };
}

// The floor of a room with rounded outside corners (the squares stay where they are)
export function RoundedFloor({ w, d, radii, color, y = -0.2, thick = 0.2, shadow = false }: { w: number; d: number; radii: [number, number, number, number]; color: string; y?: number; thick?: number; shadow?: boolean }) {
  const r = radii.map(r2) as [number, number, number, number];
  return <Model id={`floor:${w}x${d}:${r.join(",")}:${color}:${thick}`} position={[w / 2, y, d / 2]} shadow={shadow} build={(k) => upright(k, planRect(w, d, r), thick, color, { bevel: 0.01 })} />;
}

// A curved piece of wall at a rounded corner of an opened room: a quarter ring of radius `r`
// whose centre is `r` in from the corner, `h` high. `corner` 0 north-west, 1 north-east,
// 2 south-east, 3 south-west.
// With `wall` the curve is textured with that wall set, projected on the curve (the wall's colour multiplies it through the vertices)
// `from` and `to` (angles about the centre, 0 east and a quarter turn to the south, as `outline` in shared/logic footprint gives them) draw
// only that part of the quarter, where a door or window takes the rest
export function CornerWall({ r, h, thick, corner, color, wall, from, to }: { r: number; h: number; thick: number; corner: 0 | 1 | 2 | 3; color: string; wall?: WallSet; from?: number; to?: number }) {
  // Turned angles run from south (0) through east (pi/2) and north (pi) to west: each corner's
  // quarter turns outwards from the centre it curves round (an angle a of the outline is pi/2 - a turned, and runs the other way)
  const part = from !== undefined && to !== undefined;
  const start = part ? Math.PI / 2 - to : [Math.PI, Math.PI / 2, 0, -Math.PI / 2][corner];
  const arc = part ? to - from : Math.PI / 2;
  const build = (k: Kit) => shell(k, r - thick / 2, thick, h, color, { start, arc });
  const curve = useMemo(() => {
    if (!wall) return null;
    const k = new Kit();
    build(k);
    return k.bake(1 / WALL_TILE).matte ?? null;
  }, [wall, r, h, thick, corner, color, from, to]);
  useEffect(() => () => curve?.dispose(), [curve]);
  if (!wall) return <Model id={`cornerwall:${r2(r)}:${r2(h)}:${thick}:${corner}:${color}:${part ? `${r2(start)}+${r2(arc)}` : ""}`} build={build} />;
  // The same tint as the straight walls of the room (a plain room's walls are tinted by their colour, see LocalMap)
  return curve ? <mesh geometry={curve} material={wallMaterial(wall, { tint: color })} castShadow receiveShadow /> : null;
}

// A dome over a room: a turned dome with a rim and a lantern on top
// With `set` the shell is textured with that wall set (the room's own, so the dome is of what the building is built of: 2026-10-27, the
// user: domed roof textures were not applied), its coordinates projected on the curve as the walls' are
export function DomeRoof({ r, color, lit = true, set }: { r: number; color: string; lit?: boolean; set?: WallSet }) {
  const shell = (k: Kit) => {
    const profile: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const t = (i / 10) * (Math.PI / 2);
      profile.push([Math.cos(t) * r, Math.sin(t) * r * 0.85]);
    }
    k.lathe([[r + 0.08, 0], [r + 0.08, 0.08], ...profile.slice(1)], color, { seg: 28 });
  };
  return (
    <>
      {set && <TexturedBody id={`domeshell:${r2(r)}:${color}`} set={set} tint={color} build={shell} position={[0, 0, 0]} />}
      <Model
        id={`dome:${r2(r)}:${color}:${lit ? 1 : 0}:${set ?? ""}`}
        build={(k) => {
          if (!set) shell(k);
          k.torus(r + 0.04, 0.05, shade(color, 0.75), { at: [0, 0.08, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 32] });
          k.lathe([[0.12, 0], [0.12, 0.1], [0.06, 0.16], [0.08, 0.3], [0, 0.34]], shade(color, 0.8), { at: [0, r * 0.85 - 0.02, 0], seg: 12 });
          if (lit) k.sphere(0.05, C.amber, { at: [0, r * 0.85 + 0.36, 0], finish: "glow", seg: [8, 6] });
        }}
      />
    </>
  );
}
// What shows through an open doorway (2026-10-27, the user: the door opens and the wall texture is displayed within the door frame): the room
// beyond is not drawn (its block stands right behind the wall, so its own wall face was seen in the frame), so the frame's opening is filled with
// the dark of the way beyond, on the plane of the wall (the neighbour's face is on it too: the fill is drawn in front by a polygon offset).
// The leaf shuts it while it is closed.
// `deep`: the wall is cut through (RoomBlock `holes`), so the dark stands at its inside face and the cut's sides show in the frame
export function DoorVoid({ style, bend, deep = 0 }: { style?: Pick<Style, "arch" | "porthole">; bend?: Bend; deep?: number }) {
  const geo = useMemo(() => {
    const g = new THREE.ShapeGeometry(doorShape(style, 0), 10);
    if (!bend) return g;
    const bent = bend.apply(g);
    g.dispose();
    return bent;
  }, [style?.arch, style?.porthole, bend?.key]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} raycast={() => null} position={[0, 0, deep]}>
      <meshBasicMaterial color="#06080c" side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
    </mesh>
  );
}

// The outer edge of an opening's frame, in the wall's own coordinates (x along it about the middle, y up from the floor), for the hole it
// takes out of its square of wall (interiors/Walls.tsx `piercedWall`): a window by its size (`scale`, the PANE_SCALE of the map), a
// doorway, a way out or a secret way the doorway's shape
export function openingOutline(kind: string, style?: Pick<Style, "arch" | "porthole">, scale: V3 = [1, 1, 1]): [number, number][] {
  const arch = !!style?.arch;
  const port = !!style?.porthole;
  let points: THREE.Vector2[];
  if (kind === "window") {
    if (port) points = Array.from({ length: 24 }, (_, i) => new THREE.Vector2(Math.cos((i / 24) * Math.PI * 2) * 0.265, 0.66 + Math.sin((i / 24) * Math.PI * 2) * 0.265));
    else points = (arch ? archShape(0.84, 0.56) : roundedRect(0.84, 0.48, [0.08, 0.08, 0.08, 0.08], -0.42, 0)).getPoints(8).map((p) => new THREE.Vector2(p.x, p.y + 0.3));
  } else points = (arch ? archShape(DOOR_W, DOOR_H) : roundedRect(DOOR_W, DOOR_H, [0, 0, port ? 0.3 : 0.1, port ? 0.3 : 0.1], -DOOR_W / 2, 0)).getPoints(8);
  const out = points.map((p) => [p.x * scale[0], p.y * scale[1]] as [number, number]);
  // (getPoints closes the outline by repeating the first point)
  const [a, b] = [out[0], out[out.length - 1]];
  return Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9 ? out.slice(0, -1) : out;
}

// The wall runs of a rectangular building (interiors/modular.ts facadePlan): the pack's wall modules laid on the outside of the block, one baked model for the whole building so that a
// room costs a few draws, not one for each panel. `height` is the block's, the modules being 3.4 high; they stand a hair outside the block's wall.
export function ModFacade({ plan, pack, wall, w, d, height }: { plan: Skin[]; pack: ExtPack; wall: string; w: number; d: number; height: number }) {
  useModParts();
  const parts = modParts();
  if (!parts || !plan.length) return null;
  const OUT = 0.02;
  const turn = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 };
  const key = plan.map((s) => `${s.piece}${s.side}${s.at.toFixed(2)}${s.stretch.toFixed(2)}${s.y ?? ""}${s.scaleY ?? ""}${s.turn?.toFixed(2) ?? ""}${s.corner ? "c" : ""}${s.top ? "t" : ""}`).join(",");
  return (
    <Model
      id={`facade:${pack}:${wall}:${w}x${d}x${height.toFixed(2)}:${key}`}
      build={(k) => {
        for (const s of plan) {
          const piece = parts[s.piece];
          if (!piece) continue;
          // (a corner post stands on the block's corner itself; the rest a hair out from the wall's face, a door's pediment or balcony on the top of its storey)
          const y = s.top ? Math.min(height, 3.4) : s.y ?? 0;
          const at: V3 = s.corner
            ? [s.at, y, s.side === "n" ? 0 : d]
            : s.side === "n" ? [s.at, y, -OUT] : s.side === "s" ? [s.at, y, d + OUT] : s.side === "e" ? [w + OUT, y, s.at] : [-OUT, y, s.at];
          k.group(at, [0, s.corner ? 0 : turn[s.side], 0], undefined, () => {
            k.group(s.shift ? [s.shift[0], 0, s.shift[1]] : undefined, [0, s.turn ?? 0, 0], [s.stretch, skinScaleY(s, height), 1], () => {
              for (const [region, g] of Object.entries(piece.part)) {
                const r = Number(region);
                const look = MOD_REGIONS[pack][r];
                k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
              }
            });
          });
        }
      }}
    />
  );
}

// The deck of a rectangular roof (interiors/modular.ts roofTiles): the pack's roof tile laid in a field of two-square tiles, one baked model for the roof, `y` the roof's top
export function ModRoofTiles({ pack, wall, w, d, y }: { pack: ExtPack; wall: string; w: number; d: number; y: number }) {
  useModParts();
  const name = roofTileOf(pack);
  const piece = name ? modParts()?.[name] : undefined;
  if (!piece) return null;
  return (
    <Model
      id={`rooftiles:${pack}:${wall}:${w}x${d}`}
      position={[0, y, 0]}
      build={(k) => {
        for (const t of roofTiles(w, d)) {
          k.group([t.at[0], 0, t.at[1]], undefined, [t.stretch[0], 1, t.stretch[1]], () => {
            for (const [region, g] of Object.entries(piece.part)) {
              const r = Number(region);
              const look = MOD_REGIONS[pack][r];
              k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
            }
          });
        }
      }}
    />
  );
}

// The walls inside a round room's curve (interiors/modular.ts bayRing): the interior kit's bays in the building's style, one baked model for a quarter ring; `fallback` (the plain
// ring) stands until the kit is in. `wallH` is the room's wall height, the kit's bays being 3 high. About the ring's centre, as CornerWall.
export function ModBays({ bays, style, wall, wallH, fallback }: { bays: BayPlace[]; style: InteriorStyle; wall: string; wallH: number; fallback: ReactNode }) {
  useModIntParts();
  const piece = modIntParts()?.[`int_${style}_bay_blank`];
  if (!piece || !bays.length) return <>{fallback}</>;
  return (
    <Model
      id={`bays:${style}:${wall}:${wallH.toFixed(2)}:${bays.map((b) => `${b.angle.toFixed(3)}/${b.across.toFixed(3)}/${b.out.toFixed(2)}`).join(",")}`}
      build={(k) => {
        for (const b of bays) {
          k.group(undefined, [0, turnFor(b.angle), 0], undefined, () => {
            k.group([0, 0, b.out], undefined, [b.across, wallH / 3, 1], () => {
              for (const [region, g] of Object.entries(piece.part)) {
                const r = Number(region);
                const look = INTERIOR_LOOK[style][r];
                k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
              }
            });
          });
        }
      }}
    />
  );
}

// The interior kit's pieces of a room (interiors/modular.ts roomKitPlan, corridorPlan): its wall panels, corner posts, door, arch and window panels, columns, tiles, rails, or the
// corridor kit's segments, in the style's textures, one baked model for the room; `fallback` (the room's own walls) stands until the kit is in. `style` is the textures' style
// (a corridor's family takes the imperial style's look).
export function ModRoomPieces({ pieces, style, wall, fallback }: { pieces: RoomPiece[]; style: InteriorStyle; wall: string; fallback?: ReactNode }) {
  useModIntParts();
  const parts = modIntParts();
  if (!parts || !pieces.length) return <>{fallback}</>;
  return (
    <Model
      id={`roomkit:${style}:${wall}:${pieces.map((p) => `${p.piece}@${p.at[0].toFixed(2)},${p.at[1].toFixed(2)},${(p.y ?? 0).toFixed(2)}/${p.turn.toFixed(2)}/${p.scale.map((s) => s.toFixed(2)).join("x")}`).join(";")}`}
      build={(k) => {
        for (const p of pieces) {
          const piece = parts[p.piece];
          if (!piece) continue;
          k.group([p.at[0], p.y ?? 0, p.at[1]], [0, p.turn, 0], p.scale, () => {
            for (const [region, g] of Object.entries(piece.part)) {
              const r = Number(region);
              const look = INTERIOR_LOOK[style][r];
              k.add(g.clone(), modColour(look, archColour(r, wall, shade, false)), { finish: look?.finish ?? MOD_BASE[r] ?? "matte" });
            }
          });
        }
      }}
    />
  );
}

// The reliefs round a building of a family without a modular pack (interiors/architecture.ts reliefOf): one to each run of the block's outline, facing out, in the wall's colours
export function ArchReliefs({ family, w, d, height, wall, radii }: { family: Family; w: number; d: number; height: number; wall: string; radii?: [number, number, number, number] }) {
  const list = reliefOf(family);
  const runs = useMemo(() => roofEdgeRuns(w, d, radii, 0.3), [w, d, radii?.join(",")]);
  if (!list.length) return null;
  return (
    <>
      {runs.map((run, i) => {
        const r = list[i % list.length];
        return <ArchPiece key={i} name={r.piece} wall={wall} timber={family === "timber"} thatch={family === "timber"} position={[run.at[0], r.top ? height - 0.35 : 0, run.at[1]]} rotation={[0, run.turn, 0]} scale={r.top ? 1 : [1, height, 1]} />;
      })}
    </>
  );
}

// A run of one piece of the modular kit along the edge of a roof (a cornice, a parapet), at height `y`: as many two-square pieces as make the edge, each stretched a little to fill it,
// turned to face out (the piece is built with its front along +z). The edge is the roof's own outline (interiors/modular.ts `roofEdgeRuns`): straight sides, and an arc of pieces at each
// rounded corner, so that the cornice of a round or a rounded building follows its wall instead of squaring it (2026-11-11, the user).
export function RoofEdge({ w, d, y, piece, pack, wall, radii, out = 0.3 }: { w: number; d: number; y: number; piece: string; pack: ExtPack; wall: string; radii?: [number, number, number, number]; out?: number }) {
  const runs = useMemo(() => roofEdgeRuns(w, d, radii, out), [w, d, radii?.join(","), out]);
  return (
    <>
      {runs.map((run, i) => (
        <ModPiece key={i} name={piece} pack={pack} wall={wall} position={[run.at[0], y, run.at[1]]} rotation={[0, run.turn, 0]} scale={[run.stretch, 1, 1]} />
      ))}
    </>
  );
}

// A covered walkway (shared/logic RoomLayout `tube`): the kit's tube, four squares a piece (a deck under ribs and dark glazing, a lit spine), as many as
// make its length, each stretched a little to fill it. The same pieces are drawn from outside and from within (the glazing is a skin on both faces),
// so its inside is what its outside is (2026-11-06, the user). `w` by `d` squares, along the longer; until the kit is in, a deck under a glass vault.
export function TubeWalk({ w, d, tint = "#8a94a3" }: { w: number; d: number; tint?: string }) {
  useArchParts();
  const alongX = w > d;
  const length = alongX ? w : d;
  const pieces = Math.max(1, Math.round(length / 4));
  const each = length / pieces;
  if (!archParts()?.tube_walk) {
    return (
      <group position={[w / 2, 0, d / 2]} rotation={[0, alongX ? Math.PI / 2 : 0, 0]}>
        <mesh position={[0, -0.09, 0]} receiveShadow>
          <boxGeometry args={[2, 0.18, length]} />
          <meshLambertMaterial color="#59636d" />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[1.08, 1, 2.15]} raycast={() => null}>
          <cylinderGeometry args={[1, 1, length, 16, 1, true, -Math.PI / 2, Math.PI]} />
          <meshLambertMaterial color="#2a3a48" transparent opacity={0.35} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      </group>
    );
  }
  return (
    <group position={alongX ? [0, 0, d / 2] : [w / 2, 0, 0]} rotation={[0, alongX ? Math.PI / 2 : 0, 0]}>
      {Array.from({ length: pieces }, (_, i) => (
        <ArchPiece key={i} name="tube_walk" wall={tint} position={[0, 0, i * each]} scale={[1, 1, each / 4]} />
      ))}
    </group>
  );
}

// An open walkway between buildings, of the kit's bridge spans (2026-12-28): a deck on two girders with its rails, four squares a span, as many as make its length,
// each stretched a little to fill it; the same seen from on it as from the street. `drops`: how far it is to the ground at its two ends, where a pylon against
// the wall carries it, if it is that high. Until the kit is in, `plain`.
export function BridgeWalk({ w, d, tint = "#8a94a3", drops = [0, 0], plain = null }: { w: number; d: number; tint?: string; drops?: [number, number]; plain?: ReactNode }) {
  useArchParts();
  if (!archParts()?.bridge_span) return <>{plain}</>;
  const alongX = w > d;
  const length = alongX ? w : d;
  const pieces = Math.max(1, Math.round(length / 4));
  const each = length / pieces;
  const across = (alongX ? d : w) / 2;
  return (
    <group position={alongX ? [0, 0, d / 2] : [w / 2, 0, 0]} rotation={[0, alongX ? Math.PI / 2 : 0, 0]}>
      {Array.from({ length: pieces }, (_, i) => <ArchPiece key={i} name="bridge_span" wall={tint} position={[0, 0, i * each]} scale={[across, 1, each / 4]} />)}
      {drops.map((down, i) => (down > 1.6 ? <ArchPiece key={`p${i}`} name="pylon" wall={tint} position={[0, -down, i ? length - 0.1 : 0.1]} scale={[0.8, (down - 0.56) / 2.84, 1]} /> : null))}
    </group>
  );
}

// ---------------------------------------------------------------------------------------------
// Caches and resource nodes
// ---------------------------------------------------------------------------------------------

// A strongbox with a curved lid and a lit lock, standing open once it has been emptied
export function Chest({ looted }: { looted?: boolean }) {
  return (
    <Model
      id={`chest:${looted ? 1 : 0}`}
      position={[0.5, 0, 0.5]}
      build={(k) => {
        k.box([0.66, 0.34, 0.46], "#3a3320", { at: [0, 0.17, 0], round: 0.04 });
        for (const x of [-0.22, 0.22]) k.box([0.06, 0.35, 0.47], "#f5d342", { at: [x, 0.175, 0], finish: "sheen" });
        k.group([0, 0.34, -0.23], looted ? [-1.9, 0, 0] : undefined, undefined, () => {
          k.cyl(0.23, 0.66, "#4a4228", { at: [0, 0, 0.23], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 14, scale: [0.55, 1, 1] });
          for (const x of [-0.22, 0.22]) k.cyl(0.235, 0.06, "#f5d342", { at: [x, 0, 0.23], rot: [0, 0, Math.PI / 2], arc: Math.PI, start: 0, seg: 14, scale: [0.56, 1, 1], finish: "sheen" });
        });
        if (!looted) k.box([0.12, 0.1, 0.03], "#f5d342", { at: [0, 0.3, 0.24], round: 0.02, finish: "glow" });
        else k.box([0.56, 0.02, 0.36], "#1a160c", { at: [0, 0.33, 0] });
      }}
    />
  );
}

export interface NodeLook { family: string; tier: number }
// A resource node (house rule, see "Gathering" in shared/logic): a vein of ore, a patch of plants,
// a crystal cluster or a heap of parts, dull once it has run dry
export function NodeModel({ node, empty }: { node: NodeLook; empty?: boolean }) {
  return <Model id={`node:${node.family}:${node.tier}:${empty ? 1 : 0}`} position={[0.5, 0, 0.5]} build={(k) => buildNode(k, node, !!empty)} />;
}

function buildNode(k: Kit, node: NodeLook, empty: boolean) {
  const lit = empty ? "matte" : "glow";
  if (node.family === "plant") {
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26;
      const h = 0.3 + (i % 3) * 0.12;
      k.tube([[Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08], [Math.cos(a) * 0.16, h * 0.6, Math.sin(a) * 0.16], [Math.cos(a) * 0.26, h, Math.sin(a) * 0.26]], (t) => 0.025 * (1 - t * 0.6), empty ? "#4d4a35" : "#4f9a4f", { along: 8, around: 5 });
      k.blob(0.07, empty ? "#5d5a40" : "#5fb35a", { at: [Math.cos(a) * 0.2, h * 0.8, Math.sin(a) * 0.2], smooth: true, squash: [1.6, 0.4, 0.8], rot: [0, a, 0.3], seed: i });
      if (!empty && i % 2 === 0) k.sphere(0.05, "#f0c24b", { at: [Math.cos(a) * 0.27, h + 0.02, Math.sin(a) * 0.27], finish: lit, seg: [8, 6] });
    }
    return;
  }
  if (node.family === "hide") {
    k.blob(0.3, empty ? "#4d4540" : "#6e4b3a", { at: [0, 0.1, 0], smooth: true, squash: [1.4, 0.35, 1], seed: 4, rough: 0.2 });
    for (const d of [-0.2, 0, 0.2]) k.tube([[d, 0.12, -0.18], [d + 0.04, 0.26, 0], [d, 0.12, 0.18]], 0.02, "#d9d2c0", { along: 8, around: 5 });
    k.blob(0.1, "#d9d2c0", { at: [0.34, 0.12, 0], seed: 2, rough: 0.2, squash: [1.3, 0.8, 0.9] });
    return;
  }
  if (node.family === "crystal") {
    const color = ["#9ad1f0", "#c0a0f0", "#5fa8ff", "#ff6fa8"][node.tier] ?? "#9ad1f0";
    k.blob(0.28, "#4a4f58", { at: [0, 0.06, 0], seed: 6, rough: 0.3, squash: [1.2, 0.4, 1] });
    for (const [x, z, h, tx, tz] of [[0, 0, 0.5, 0, 0], [0.12, 0.08, 0.36, 0.35, 0.2], [-0.1, 0.1, 0.3, -0.3, 0.3], [0.04, -0.12, 0.28, 0.1, -0.4]]) {
      k.group([x, 0.12, z], [tz, 0, -tx], undefined, () => {
        k.cyl(0.06, h, empty ? "#6a6f78" : color, { at: [0, h / 2, 0], seg: 6, finish: empty ? "sheen" : "glass" });
        k.cone(0.06, 0.1, empty ? "#6a6f78" : color, { at: [0, h + 0.05, 0], seg: 6, finish: lit });
      });
    }
    return;
  }
  if (node.family === "salvage") {
    shell(k, 0.32, 0.03, 0.24, "#59636d", { at: [-0.05, 0, 0], start: 0.4, arc: 2.2, rot: [0.3, 0, 0.2] });
    k.box([0.3, 0.18, 0.24], "#3d4856", { at: [0.12, 0.12, 0.1], rot: [0.2, 0.5, 0.1], round: 0.03, finish: "sheen" });
    k.tube([[-0.25, 0.04, 0.2], [-0.05, 0.2, 0.25], [0.2, 0.05, 0.3]], 0.03, C.steel, { along: 8, around: 6, finish: "sheen" });
    if (!empty) k.box([0.1, 0.05, 0.1], C.green, { at: [-0.12, 0.26, -0.02], finish: "glow" });
    return;
  }
  const vein = ["#b0b8c0", "#7fd0ff", "#ffb347", "#ff6b6b"][node.tier] ?? "#b0b8c0";
  k.blob(0.36, "#4a4f58", { at: [0, 0.16, 0], seed: 9 + node.tier, rough: 0.3, squash: [1.2, 0.6, 1] });
  for (let i = 0; i < 4; i++) k.blob(0.07, empty ? "#5a5f68" : vein, { at: [Math.cos(i * 1.7) * 0.26, 0.2 + (i % 2) * 0.06, Math.sin(i * 1.7) * 0.2], seed: i, rough: 0.4, finish: empty ? "matte" : lit });
}
// The rooms whose lights have been switched off (2026-11-03, the user: light switches): by the world's seed and the room's id, kept in the
// browser. A room is lit unless it is here; a closed building's windows glow at night only for the rooms that are lit.
const LIGHTS_KEY = "sw5e.lightsOff";
const savedOff = (): Record<string, true> => {
  try { return JSON.parse(localStorage.getItem(LIGHTS_KEY) ?? "{}") as Record<string, true>; } catch { return {}; }
};
export const useRoomLights = create<{ off: Record<string, true>; toggle: (key: string) => void }>((set, get) => ({
  off: typeof localStorage === "undefined" ? {} : savedOff(),
  toggle: (key) => {
    const off = { ...get().off };
    if (off[key]) delete off[key];
    else off[key] = true;
    try { localStorage.setItem(LIGHTS_KEY, JSON.stringify(off)); } catch { /* (kept for this visit only) */ }
    set({ off });
  },
}));

// (the ships, and the insides of ships, are in shipModels.tsx; re-exported at the top of this file)


// A speeder standing on the ground, hovering a hand's breadth up: a bike, a landspeeder with its
// windscreen, or an airspeeder with its canopy. A wreck lies tilted and dark, smoking.
// `look`: the make's model (shared/logic VEHICLE_MAKES), else the plain one of the class `model` names; `name` picks among a make's paints
// `seats`: how many it seats (its make's, shared/logic VEHICLE_MAKES; the seats beyond those its body has are a bench behind); `crew`: who
// sits where, by seat (the pilot's first: craftLayout); `aims`: each gun's aim, written each frame (yaw off the nose, pitch up, radians);
// `gunner`: a gun is lent to a craft that has none, for its gunner (2026-10-30, the road's gunner seat)
// `thrust`: the power of its engines while it is driven (vfx.tsx Exhaust: 0 idling, 1 full, more on a boost), drawn from the mouths of its own
// lit nozzles; none for one standing parked (2026-12-06)
export function SpeederModel({ model, wrecked, look, name = model, seats, crew, aims, gunner, thrust }: { model: string; wrecked?: boolean; look?: string; name?: string; seats?: number; crew?: (CrewMember | undefined)[]; aims?: { current: GunAim[] }; gunner?: boolean; thrust?: number | { current: number } }) {
  const kind = speederKind(model);
  const made = !!look && !!MAKE_PAINT[look];
  const layout = useMemo(() => craftLayout(look, model, seats, gunner), [look, model, seats, gunner]);
  const id = made ? `speeder:${look}:${wrecked ? 1 : 0}:${pickOf(MAKE_PAINT[look!], name)}` : `speeder:${kind}:${wrecked ? 1 : 0}:${pickOf(["a", "b", "c"], model)}`;
  const build = (k: Kit) => (made ? buildMake(k, look!, !!wrecked, name) : buildSpeeder(k, kind, !!wrecked, model));
  const wear: Wear = made ? (MILITARY_LOOKS.has(look!) && !wrecked ? { age: 0, damage: 0, grain: speederWear(name).grain } : speederWear(name, wrecked)) : speederWear(model, wrecked);
  return (
    <group position={[0, wrecked ? 0.05 : 0.28, 0]} rotation={wrecked ? [0.12, 0.5, 0.18] : [0, 0, 0]}>
      <Model id={id} build={build} wear={wear} />
      {!wrecked && <CraftCrew layout={layout} crew={crew} aims={aims} />}
      {!wrecked && thrust !== undefined && <SpeederExhaust id={`${id}|uv${wear.grain ?? 1}`} build={build} uv={wear.grain ?? 1} style={kind === "bike" || look === "swoop" ? "turbine" : "repulsor"} power={thrust} />}
    </group>
  );
}
// A speeder's exhaust from the mouths of its lit nozzles (the faces of its glowing parts that face aft, the model's own: the same baked model
// Model draws), a turbine's licking and flickering on a bike or a swoop, a repulsor craft's short and soft on the rest
const SPEEDER_EXHAUST = "#7fd4ff";
function SpeederExhaust({ id, build, uv, style, power }: { id: string; build: (k: Kit) => void; uv: number; style: ExhaustStyle; power: number | { current: number } }) {
  const m = useModel(id, build, uv);
  const nozzles = useMemo(() => (m.glow ? nozzlesOf([m.glow], 2, { rear: 0.45 }).map((n) => ({ ...n, len: n.r * (style === "turbine" ? 8 : 6) })) : []), [m, style]);
  if (!nozzles.length) return null;
  return <Exhaust nozzles={nozzles} color={SPEEDER_EXHAUST} style={style} power={power} flicker={style === "turbine" ? 0.15 : 0} />;
}

// ---- Seats and guns aboard a craft (2026-10-30; the user: "ALL speeders and water craft have seating positions for characters (relevant to
// the number of seats the vehicle has) ... characters drawn ACCURATELY within their seats ... Craft that have gunner positions should have
// animated turrets/characters with weapons that follow their operators aiming vectors (rotation and elevation)"). Where each seat is on each
// make, in the model's own units (nose to +z, the body as SpeederModel builds it): `at` the hips (`stand`: the feet), the way it faces
// (`face`, about y), how one sits there, whether it is the pilot's, a gunner's at gun `gun` (the gunner sits on the gun's swivel and turns
// with it) or a rider's; `hidden` inside a closed body (not drawn). A gun: its swivel (where its gunner's hips are, or feet standing), the
// way it points at rest, where the gun itself is on the swivel (`mount`, in the swivel's turn: before the gunner's chest) and what it is
// (a pintle blaster on a post, a turret ring with twin barrels).
export interface CrewMember { kind: string; name?: string; species?: string; role?: string; creature?: string; size?: string; player?: boolean; modules?: string[]; ring?: string }
// (`grips`: where a bike pilot's right hand closes on the bars, from the hips, the left on its mirror: interiors/limbs.ts reachGrips)
export interface CrewSeat { pose: SeatPose; role: SeatRole; pitch?: { current: number }; twist?: { current: number }; legs?: { current: number }; grips?: V3 }
export interface CraftSeat { at: V3; pose: SeatPose; role: SeatRole; face?: number; gun?: number; hidden?: boolean; grips?: V3 }
export interface CraftGun { at: V3; face: number; kind: "pintle" | "turret"; mount: V3 }
export interface CraftLayout { seats: CraftSeat[]; guns: CraftGun[]; bench: V3[] }
export interface GunAim { yaw: number; pitch: number }
// Rows of seats across a body: `across` to a row, from `z` back by `dz`, `half` from the middle to the outer seat, the pilot's on the left
const rowsOf = (n: number, across: number, z: number, dz: number, half: number, y: number, pose: SeatPose = "seated"): CraftSeat[] =>
  Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / across);
    const col = i % across;
    const x = across === 1 ? 0 : half - (col * 2 * half) / (across - 1);
    return { at: [x, y, z - row * dz] as V3, pose, role: i === 0 ? "pilot" : "rider" };
  });
// How many a make seats when nothing says (the plain ones of the Vehicles table)
const SEATS_BY_KIND: Record<string, number> = { bike: 2, land: 2, air: 4 };
// Where the right hand closes on each bike's bars, in the model's own units as buildSpeeder and buildMake draw them (the left on the mirror):
// the plain bike's grips (the 74-Z's), the ends of the swoop's and the hydrospeeder's bars, the sides of the BARC's and the 614-AvA's arched ones
const BARS: Record<string, V3> = { bike: [-0.22, 0.26, 0.2], swoop: [-0.22, 0.46, 0.05], hydro: [-0.21, 0.55, 0.35], barc: [-0.122, 0.373, 0.313], ava: [-0.113, 0.34, 0.262] };
export function craftLayout(look: string | undefined, model: string, seats?: number, lendGun = false): CraftLayout {
  const kind = speederKind(model);
  const n = Math.max(1, seats ?? SEATS_BY_KIND[kind] ?? 2);
  const out: CraftLayout = { seats: [], guns: [], bench: [] };
  switch (look) {
    case "swoop": out.seats = [{ at: [0, 0.44, -0.5], pose: "astride", role: "pilot" }]; break;
    case "hydro": out.seats = rowsOf(2, 1, -0.16, 0.4, 0, 0.5, "astride"); break;
    case "v35": out.seats = rowsOf(4, 2, 0.35, 0.5, 0.25, 0.4); break;
    case "flash": out.seats = rowsOf(2, 2, -0.45, 0.4, 0.17, 0.46); break;
    case "koro": out.seats = [{ at: [0, 0.42, -0.55], pose: "seated", role: "pilot" }]; break;
    case "xj6": out.seats = rowsOf(2, 1, -0.42, 0.38, 0, 0.5); break;
    case "bongo": out.seats = rowsOf(3, 1, 0.45, 0.55, 0, 0.44); break;
    // (the pilot under the glass of the bow, far enough back that the feet stay in the hull: buildMake)
    case "aquadon": out.seats = [{ at: [0, 0.5, 0.35], pose: "seated", role: "pilot" }, { at: [0.24, 0.46, -0.1], pose: "seated", role: "rider", hidden: true }, { at: [-0.24, 0.46, -0.1], pose: "seated", role: "rider", hidden: true }, { at: [0, 0.46, -0.6], pose: "seated", role: "rider", hidden: true }]; break;
    case "t47":
      // The snowspeeder's rear gunner sits back to back with the pilot, at the harpoon gun
      out.seats = [{ at: [0, 0.4, 0.32], pose: "seated", role: "pilot" }, { at: [0, 0, 0], pose: "seated", role: "gunner", gun: 0 }];
      out.guns = [{ at: [0, 0.4, -0.12], face: Math.PI, kind: "pintle", mount: [0, 0.42, 0.36] }];
      break;
    case "cloudcar":
      // The pilot in one pod, the gunner in the other with its twin cannons (the hips back from the dome, the feet on its floor: buildMake)
      out.seats = [{ at: [0.74, 0.48, -0.02], pose: "seated", role: "pilot" }, { at: [0, 0, 0], pose: "seated", role: "gunner", gun: 0 }];
      out.guns = [{ at: [-0.74, 0.48, -0.02], face: 0, kind: "turret", mount: [0, 0.22, 0.46] }];
      break;
    case "skiff": {
      // The helm at the stern, a deck gun at the bow, the rest along the rails facing out
      out.seats = [{ at: [0, 0.4, -1.65], pose: "stand", role: "pilot" }, { at: [0, 0, 0], pose: "stand", role: "gunner", gun: 0 }];
      for (const z of [-0.9, -0.35, 0.2, 0.75]) for (const x of [0.5, -0.5]) out.seats.push({ at: [x, 0.4, z], pose: "stand", role: "rider", face: x > 0 ? Math.PI / 2 : -Math.PI / 2 });
      out.seats.push({ at: [0.3, 0.4, 1.3], pose: "stand", role: "rider" }, { at: [-0.3, 0.4, 1.3], pose: "stand", role: "rider" });
      out.guns = [{ at: [0, 0.4, 0.95], face: 0, kind: "pintle", mount: [0, 0.85, 0.36] }];
      break;
    }
    case "itt": {
      // Two in the cab; the gunner stands in the roof hatch, turning with the turret over it; the troops on benches inside
      out.seats = [{ at: [0.28, 0.52, 0.62], pose: "seated", role: "pilot" }, { at: [0, 0, 0], pose: "stand", role: "gunner", gun: 0 }, { at: [-0.28, 0.52, 0.62], pose: "seated", role: "rider" }];
      for (const z of [0.25, -0.3, -0.85]) for (const x of [0.36, -0.36]) out.seats.push({ at: [x, 0.5, z], pose: "seated", role: "rider", face: x > 0 ? -Math.PI / 2 : Math.PI / 2, hidden: true });
      out.guns = [{ at: [0, 0.5, 0.05], face: 0, kind: "turret", mount: [0, 0.78, 0.12] }];
      break;
    }
    default:
      // The plain ones, and the makes drawn as them (the 74-Z, the BARC and the 614-AvA as the plain bike, the X-34 as the plain landspeeder)
      // (the hips on the saddle or the seat: the legs in the hull and the head under the canopy, buildSpeeder)
      if (kind === "bike") out.seats = rowsOf(Math.max(2, n), 1, -0.22, 0.4, 0, 0.33, "astride");
      else if (kind === "air") out.seats = rowsOf(Math.max(4, n), 2, 0.12, 0.5, 0.2, 0.44);
      else out.seats = n > 4 ? rowsOf(n, 3, -0.15, 0.5, 0.32, 0.46) : rowsOf(Math.max(2, n), 2, -0.2, 0.45, 0.2, 0.46);
  }
  // Seats past those the body has: riders on a bench behind the last row (its cushions drawn)
  const own = out.seats.length;
  for (let i = own; i < n; i++) {
    const last = out.seats.filter((x) => x.gun === undefined).at(-1)!;
    const at: V3 = [kind === "bike" ? 0 : (i - own) % 2 ? -0.2 : 0.2, last.at[1], last.at[2] - 0.42 * (1 + Math.floor((i - own) / (kind === "bike" ? 1 : 2)))];
    out.seats.push({ at, pose: last.pose, role: "rider" });
    out.bench.push(at);
  }
  // (the plain landspeeder draws two seats: the others of its rows are cushions too)
  if ((!look || look === "x34") && kind === "land") for (const st of out.seats.slice(2)) if (!out.bench.includes(st.at)) out.bench.push(st.at);
  out.seats = out.seats.slice(0, n);
  out.bench = out.bench.filter((at) => out.seats.some((st) => st.at === at));
  // A bike's pilot holds its bars
  const bars = BARS[look ?? ""] ?? (kind === "bike" ? BARS.bike : undefined);
  const rider = out.seats.find((st) => st.role === "pilot" && st.pose === "astride");
  if (bars && rider) rider.grips = [bars[0] - rider.at[0], bars[1] - rider.at[1], bars[2] - rider.at[2]];
  // A gunner's seat lent to a craft with no gun (the road's gunner): the second seat on a swivel with a pintle blaster before it (facing
  // back at rest on a bike, the gun up over the pilot's shoulders); a craft of one seat takes a gunner behind its pilot
  if (lendGun && !out.guns.length) {
    const st = out.seats[1] ?? { at: [0, out.seats[0].at[1], out.seats[0].at[2] - 0.5] as V3, pose: out.seats[0].pose, role: "rider" as SeatRole };
    // (on a bike the gun is held up high enough to swing forward over the pilot's head)
    const up = st.pose === "stand" ? 0.85 : st.pose === "astride" ? 0.7 : 0.42;
    out.guns = [{ at: st.at, face: kind === "bike" ? Math.PI : 0, kind: "pintle", mount: [0, up, 0.34] }];
    out.seats[1] = { at: [0, 0, 0], pose: st.pose, role: "gunner", gun: 0 };
  }
  return out;
}

// The seats of a craft and who is in them; each gun turned to its aim (a gun with nobody at it, or no aim given, rests where it points)
function CraftCrew({ layout, crew, aims }: { layout: CraftLayout; crew?: (CrewMember | undefined)[]; aims?: { current: GunAim[] } }) {
  return (
    <>
      {layout.bench.map((at, i) => <mesh key={`b${i}`} position={[at[0], at[1] - 0.06, at[2]]}><boxGeometry args={[0.32, 0.1, 0.3]} /><meshLambertMaterial color="#5a4030" /></mesh>)}
      {layout.seats.map((st, i) => st.gun === undefined && crew?.[i] && !st.hidden && (
        <group key={i} position={st.at} rotation={[0, st.face ?? 0, 0]}>
          <Figure {...crew[i]!} ring={crew[i]!.ring ?? "#38bdf8"} crew={{ pose: st.pose, role: st.role, grips: st.grips }} />
        </group>
      ))}
      {layout.guns.map((g, gi) => {
        const at = layout.seats.findIndex((st) => st.gun === gi);
        return <GunMount key={`g${gi}`} gun={g} index={gi} aims={aims} seat={at >= 0 ? layout.seats[at] : undefined} who={at >= 0 ? crew?.[at] : undefined} />;
      })}
    </>
  );
}
// A gun on its swivel, turned (about y) and raised (about x) to its aim, and its gunner turning with it, the arms raised as it is. Standing,
// the gunner steps round with the gun; seated, the trunk turns at the waist (`twist`, crewPose) as far as it reaches and the hips after it,
// the legs staying where the seat has them, in the hull (`legs`); astride, the trunk turns as far as it reaches and a bike's gunner swings
// round to face the other way along the saddle when the gun goes over to that side (2026-12-06, the user: "legs poking out in places")
const wrapTurn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
function GunMount({ gun, index, aims, seat, who }: { gun: CraftGun; index: number; aims?: { current: GunAim[] }; seat?: CraftSeat; who?: CrewMember }) {
  const yaw = useRef<THREE.Group>(null);
  const pitchG = useRef<THREE.Group>(null);
  const bodyG = useRef<THREE.Group>(null);
  const pitch = useRef(0);
  const twist = useRef(0);
  const legs = useRef(0);
  const turned = useRef(0);
  const crewSeat = useMemo<CrewSeat | undefined>(() => (seat ? { pose: seat.pose, role: "gunner", pitch, twist, legs } : undefined), [seat]);
  useFrame((_, dt) => {
    const aim = aims?.current[index];
    const turn = aim ? -aim.yaw : gun.face;
    if (yaw.current) yaw.current.rotation.y = turn;
    pitch.current = aim ? aim.pitch : 0;
    if (pitchG.current) pitchG.current.rotation.x = -pitch.current;
    if (!seat || seat.pose === "stand") {
      twist.current = 0;
      if (bodyG.current) bodyG.current.rotation.y = turn;
      return;
    }
    // (the gun's turn off the seat's way)
    const off = wrapTurn(turn - gun.face);
    if (seat.pose === "seated") {
      twist.current = Math.max(-1.3, Math.min(1.3, off));
      legs.current = twist.current - off;
      if (bodyG.current) bodyG.current.rotation.y = gun.face + off - twist.current;
      return;
    }
    // (astride, the body's turn: back to the seat's way, or round the other way, a half-turn a second)
    const want = Math.abs(off) > Math.PI / 2 ? Math.PI : 0;
    const step = Math.min(dt, 0.1) * Math.PI;
    let body = turned.current + Math.max(-step, Math.min(step, wrapTurn(want - turned.current)));
    const reach = 1.75;
    let rest = wrapTurn(off - body);
    if (Math.abs(rest) > reach) {
      body = wrapTurn(off - Math.sign(rest) * reach);
      rest = Math.sign(rest) * reach;
    }
    turned.current = body;
    twist.current = rest;
    if (bodyG.current) bodyG.current.rotation.y = gun.face + body;
  });
  const [mx, my, mz] = gun.mount;
  return (
    <group position={gun.at}>
      <group ref={yaw} rotation={[0, gun.face, 0]}>
        {gun.kind === "pintle" && <Model id={`craft:gun:post:${mx},${my},${mz}`} build={(k) => k.rod([mx, my * 0.15, mz], [mx, my - 0.03, mz], 0.03, "#5b6470", { seg: 6 })} />}
        {gun.kind === "turret" && <group position={gun.mount}><Model id="craft:gun:ring" build={(k) => { k.cyl(0.24, 0.16, "#7b818a", { at: [0, -0.04, 0], seg: 14, finish: "sheen" }); k.sphere(0.2, "#868c95", { at: [0, 0.03, 0], seg: [12, 6], half: true, finish: "sheen" }); }} /></group>}
        <group ref={pitchG} position={gun.mount}>
          <Model id={`craft:gun:${gun.kind}`} build={(k) => {
            if (gun.kind === "turret") {
              k.box([0.3, 0.14, 0.22], "#5d636c", { at: [0, 0.08, 0.06], round: 0.03, finish: "sheen" });
              k.pair((sd) => k.cyl(0.03, 0.7, "#2f343b", { at: [sd * 0.08, 0.08, 0.5], rot: [Math.PI / 2, 0, 0], seg: 6, finish: "sheen" }));
            } else {
              k.box([0.1, 0.12, 0.2], "#444b55", { at: [0, 0, 0], round: 0.02 });
              k.box([0.08, 0.08, 0.8], "#2f343b", { at: [0, 0.02, 0.42], round: 0.02 });
              k.pair((sd) => k.rod([sd * 0.07, -0.02, -0.08], [sd * 0.1, -0.06, -0.2], 0.02, "#2f343b", { seg: 5 }));
            }
          }} />
        </group>
      </group>
      {seat && who && (
        <group ref={bodyG} rotation={[0, gun.face, 0]}>
          <group position={seat.at}>
            <Figure {...who} ring={who.ring ?? "#38bdf8"} crew={crewSeat} />
          </group>
        </group>
      )}
    </group>
  );
}

// The makes of speeder beyond the three plain ones (shared/logic VEHICLE_MAKES, 2026-10-26): each drawn after the machine of the films and
// series it is named for, at the scale of the plain ones (the nose to +z, the body hovering at the height SpeederModel lifts it to).
// False when the look is not one of them (the plain bike, landspeeder and airspeeder stand for the rest)
// (the Empire's and the Republic's machines are kept clean; the others are aged by their name)
const MILITARY_LOOKS = new Set(["barc", "ava", "itt"]);
// A bow's string, in two lengths from where it is tied to the nock, and the arrow on it (set each frame by Mover from the posed bow and hand)
const BOW_V = Array.from({ length: 6 }, () => new THREE.Vector3());
const AIM_V = Array.from({ length: 3 }, () => new THREE.Vector3());
const AXIS_Z = new THREE.Vector3(0, 0, 1);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const ARROW_LENGTH = (() => { const b = modelInfo(ARROW.model)?.box; return b ? (b[5] - b[2]) * ARROW.scale : 0.75; })();
const cord = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
  m.position.copy(a).add(b).multiplyScalar(0.5);
  const d = BOW_V[5].copy(b).sub(a);
  m.scale.set(1, Math.max(d.length(), 1e-4), 1);
  m.quaternion.setFromUnitVectors(AXIS_Y, d.normalize());
};
function BowRig({ rig, color, glow }: { rig: React.MutableRefObject<{ root: THREE.Group; upper: THREE.Mesh; lower: THREE.Mesh; arrow: THREE.Group } | null>; color: string; glow: boolean }) {
  const root = useRef<THREE.Group>(null);
  const upper = useRef<THREE.Mesh>(null);
  const lower = useRef<THREE.Mesh>(null);
  const arrow = useRef<THREE.Group>(null);
  useEffect(() => {
    if (root.current && upper.current && lower.current && arrow.current) rig.current = { root: root.current, upper: upper.current, lower: lower.current, arrow: arrow.current };
    return () => { rig.current = null; };
  }, [rig]);
  const url = modelUrl(ARROW.model)!;
  const got = useModels([url], "centre")[url];
  const parts = useMemo(() => (got ? splitByFinish(got) : []), [got]);
  const material = glow ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} roughness={0.8} />;
  return (
    <group ref={root} visible={false}>
      <mesh ref={upper} raycast={() => null}><cylinderGeometry args={[0.0035, 0.0035, 1, 5]} />{material}</mesh>
      <mesh ref={lower} raycast={() => null}><cylinderGeometry args={[0.0035, 0.0035, 1, 5]} />{material}</mesh>
      <group ref={arrow} visible={false}>
        <group scale={ARROW.scale}>{parts.map((p) => <mesh key={p.finish} geometry={p.geo} material={MATERIALS[p.finish]} raycast={() => null} />)}</group>
      </group>
    </group>
  );
}
// A person's face (2026-11-05, the user: "a few variations to retain originality between characters"): one of two kinds for each sex (the heads `head_m`, `head_m2`,
// `head_f`, `head_f2` of tools/blender/build-head.py TYPES: the nose, the lips, the brow ridge, the chin), the brows one of three (`brows_<kind>_<0..2>`: soft and arched,
// straight and thick, thin with a high arch), and the head a little wider or narrower and taller or shorter. All from the name's hash, in the bits the hair does not use.
// (nine more bits of a name's hash, above the hue's own: the kind of face, the brows, the fit of the head)
export const faceBits = (text: string) => {
  let h = 2166136261;
  for (const ch of text) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return ((h >>> 7) & 0x1ff) << 9;
};

// ---------------------------------------------------------------------------------------------
// The figure on the map: a ring in the colour of its side and the model of who or what it is.
// `kind` comes from tokenOf (sprites.tsx); the species, role, creature type and name pick the
// model within it. The player's species and whether they use the Force come from Play.
// ---------------------------------------------------------------------------------------------

// (`forms`: the lightsaber forms named in the character's sheet, for the style their figure fights in)
export const usePartyLook = create<{ species?: string; name?: string; force?: boolean; blade?: string; gear?: Gear; forms?: string[]; set: (look: { species?: string; name?: string; force?: boolean; blade?: string; gear?: Gear; forms?: string[] }) => void }>((set) => ({
  set: (look) => set(look),
}));

// The species named in someone's name ("Trandoshan Hunter", "Wookiee Berserker", "Jawa Scrapper")
function speciesInName(name: string, looks: Record<string, Look>): string | undefined {
  const n = name.toLowerCase();
  return Object.keys(looks).find((s) => s.length > 3 && new RegExp(`\\b${s.replace(/[^a-z' -]/g, "")}\\b`).test(n));
}

const HUMAN = lookOf({ name: "Human", skinColorOptions: "Light to dark tones", hairColorOptions: "Black, blond, orange, brown, gray to white", heightAverage: "4'8\"", heightRollMod: "+2d10\"" });

// `wants` are the models this figure carries (interiors/gear.ts), which Figure loads and bakes in
// `gait` is how it moves (interiors/limbs.ts GAITS), `ball` the radius of a ball it rolls on (a BB unit; `wheel`: a wheel that rolls only
// the way it faces), `fur` how long its hair is where it is furry (FurShells), `form` a droideka's (it rolls up to run: Droideka), `seat`
// how high a rider sits on it (a beast that can be ridden)
// `hold` and `saber`: what a person's hands hold and the lightsaber style they fight in (interiors/limbs.ts humanPose)
export interface FigureSpec { kit?: SaberKit; fists?: Fists; key: string; build: (k: Kit) => void; height: number; scale?: number; foot?: number; wants?: Want[]; blade?: string; gait: Gait; wave?: Wave; ball?: number; wheel?: boolean; camber?: number; fur?: number; form?: "droideka"; seat?: number; hold?: Hold; saber?: SaberStyle }

// How each series of droid moves: battle and protocol droids, assassins and power droids walk; a BB unit rolls; an astromech glides on its
// treads (a little waddle), as do mouse, service, medical and junk droids; a probe floats; spider and sensor droids go on four legs
const DROID_GAIT: Record<string, Gait> = { bb: "roll", astromech: "glide", r5: "glide", protocol: "walk", b1: "walk", bx: "walk", tactical: "walk", b2: "walk", ig: "walk", hk: "walk", kx: "walk", pit: "walk", gonk: "walk", destroyer: "droideka", hailfire: "roll", vulture: "quad", hyena: "quad", persuader: "glide", probe: "hover", mouse: "glide", service: "glide", junk: "glide", medical: "glide", spider: "quad", generic: "quad" };
// How each body plan of a creature moves
function creatureGait(p: Plan): Gait {
  switch (p.plan) {
    case "quad": return p.sprawl ? "crawl" : "quad";
    case "serpent": return "slither";
    case "brute":
    case "runner": return "walk";
    case "flyer": return p.perch ? "walk" : "wings";
    case "bug": return p.mantis ? "quad" : "hexa";
    case "critter": return p.kind === "lizard" ? "crawl" : p.kind === "hippo" || p.kind === "rat" ? "quad" : p.kind === "bug" ? "hexa" : p.kind === "frog" ? "glide" : "walk";
    case "spirit": return "hover";
    default: return "glide";
  }
}
// How a creature's body undulates over its gait (interiors/skeleton.ts Wave; 2026-11-04, the user: "a serpent like slithering animation ... a basic
// version of this to bi-ped beast tails and lizards"): a serpent from its neck back to the tail's tip, a lizard from the shoulders (the spine bends
// with each step and the tail lashes), a runner's or a long-tailed beast's tail from its root, a hutt's tail, a monkey-lizard's tail. The wave
// starts at the z the plan's tail or neck does, so what is ahead of it (the head, the legs) keeps its shape.
export function waveOf(p: Plan): Wave | undefined {
  switch (p.plan) {
    case "serpent":
      if (p.legs) return { origin: SERPENT_NECK, amp: 0.05, length: 1.0, idle: 0.15, drive: 1 };
      if (p.head === "maw") return { origin: SERPENT_NECK, amp: 0.1, length: 1.1, idle: 0.2, drive: 0.9, rate: 0.7 };
      if (p.head === "fish") return { origin: SERPENT_NECK, amp: 0.13, length: 0.8, idle: 0.3, drive: 1.2, rate: 1.1 };
      return { origin: SERPENT_NECK, amp: 0.14, length: 0.7, idle: 0.3, drive: 1.3, rate: 1.4 };
    case "quad":
      if (p.sprawl) return { origin: p.len * 0.25, amp: 0.05, length: p.len * 1.4, idle: 0.2, drive: 1, rate: 0.8 };
      return p.tail >= 0.5 ? { origin: -p.len / 2 - p.girth * 0.5, amp: 0.05 + 0.04 * p.tail, length: 0.7, idle: 0.4, drive: 0.8, rate: 1.2 } : undefined;
    case "runner":
      return { origin: -0.15, amp: 0.07, length: 0.8, idle: 0.35, drive: 1, rate: 1.1 };
    case "critter":
      if (p.kind === "lizard") return { origin: 0.08, amp: 0.035, length: 0.4, idle: 0.2, drive: 1.6, rate: 1.4 };
      if (p.kind === "monkey") return { origin: -0.05, amp: 0.05, length: 0.45, idle: 0.5, drive: 1, rate: 1.2 };
      return undefined;
    case "slug":
      return p.hutt ? { origin: -0.45, amp: 0.08, length: 0.8, idle: 0.6, drive: 0.5, rate: 0.7 } : undefined;
    default:
      return undefined;
  }
}
// How long a creature's fur is, and how high a rider sits on its back
const furOf = (p: Plan): number | undefined => (hideOf(p) !== "fur" ? undefined : p.plan === "quad" ? p.girth * 0.16 : p.plan === "brute" ? 0.035 * p.bulk : p.plan === "critter" ? 0.012 : 0.022);
const seatOf = (p: Plan): number => (p.plan === "quad" ? p.h + p.girth * 1.5 : p.plan === "runner" ? 0.8 : p.plan === "brute" ? 0.42 + 0.55 * p.bulk : p.plan === "serpent" ? p.r * 2 + 0.1 : 0.5);

// What a saber-wielding stat block fights with: by its name where the name says (the stories' own), else by who it is, picked by its name so that it
// stays the same: the dark side's brutes, duellists and double blades, the Jedi's now and then a second blade
export function npcSaberKit(name: string, role = "", hand = ""): SaberKit {
  const n = `${name} ${role}`.toLowerCase();
  if (/kylo|knights? of ren|\bren\b/.test(n)) return "crossguard";
  if (/maul|savage|inquisitor/.test(n) || hand === "saber2") return "staff";
  if (/ahsoka|ventress|asajj|jar'?kai|dual/.test(n)) return "dual";
  if (/lumiya|vernestra|whip/.test(n)) return "whip";
  if (/marauder|juggernaut|champion|executioner|brute/.test(n)) return "broad";
  let h = 7;
  for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool: SaberKit[] = /sith|dark|inquisitor|vader|acolyte|fallen/.test(n) ? ["single", "crossguard", "staff", "dual", "broad", "single"] : ["single", "single", "single", "single", "dual", "single"];
  return pool[h % pool.length];
}
// How a monster or a creature turns (interiors/limbs.ts turnStyleOf; 2026-11-29, the user: "We need to enhance turning animations for monsters/creatures"):
// by how big it is (a beast's own figure, beastMetres: its height, or its length if it is long; a war machine's height) and how far its feet are from
// its middle (a little under half its span). People and droids turn as they did: undefined.
export function turnOf(kind: string, name: string, creature = "", size = ""): TurnStyle | undefined {
  const machine = constructKind(name);
  if (machine) {
    const fit = machineFit(machine, name);
    return turnStyleOf(fit.h / UNITS_PER_M, fit.h * 0.45);
  }
  if (kind === "beast" || kind === "horror") {
    const plan = creaturePlan(name, creature, size);
    return turnStyleOf(beastMetres(name, size).m, beastBuilt(plan).span * beastScale(name, creature, size) * 0.4);
  }
  if (kind === "swarm") return turnStyleOf(0.5, 0.3);
  if (kind === "hutt" || /hutt/i.test(name)) return turnStyleOf(3.5, 0.7);
  return undefined;
}

export function figureSpec(kind: string, name: string, opts: { role?: string; creature?: string; species?: string; size?: string; looks: Record<string, Look>; party?: { species?: string; name?: string; force?: boolean; blade?: string; gear?: Gear; forms?: string[] }; player?: boolean; attach?: Attach[]; gear?: Gear; modules?: { name: string; geometry: THREE.BufferGeometry }[]; unarmed?: boolean; wield?: Outfit["hand"] | "fists"; kit?: SaberKit }): FigureSpec {
  const { role = "", creature = "", size = "", looks, party } = opts;
  const seed = hue(name || kind);
  // (a person's own face: the hue is a number below 360, the hair and beard take its bits; the face's kind, brows and fit are other bits of the name: `faceBits`)
  const faces = seed | faceBits(name || kind);
  // (which of the two heads: by the given name, as the world gives a person their gender; a name that is neither, by its hash)
  const gender = genderOf({ id: name || kind, name: name || kind, role, creature });
  const fem = gender === "female" || (gender === "other" && (seed & 2) !== 0);
  // (a war machine is a construct's token, a droid's kind, as figureTop has it: a person whose name says "speeder bike" or "turret", a crew
  // member of a 74-Z, is a person, not a bike swivelling on its gunner's seat: 2026-12-06)
  const machine = kind === "astromech" || kind === "battledroid" || kind === "droid" ? constructKind(name) : undefined;
  if (machine) {
    // (to its own size, whatever the stat block's x1.5: MACHINE_METRES)
    const fit = machineFit(machine, name);
    return { key: `con:${machine}`, build: (k) => buildConstruct(k, machine), height: fit.h, scale: fit.scale, foot: FOOT[size.toLowerCase()] ?? 1, gait: MACHINE_GAIT[machine] ?? "glide" };
  }
  if (kind === "astromech" || kind === "battledroid" || kind === "droid") {
    const series = droidSeries(kind, name);
    // The customizations it carries are fixed to its body where each belongs (interiors/anchors.ts moduleAnchor)
    const modules = opts.modules ?? [];
    const build = (k: Kit) => {
      buildDroid(k, series, name);
      modules.forEach((m, i) => {
        const a = moduleAnchor(series, m.name, i);
        k.addModel(m.geometry, { at: a.at, rot: a.rot, scale: a.scale });
      });
    };
    // (scaled to the stature it has, whatever its size's 1.5: a Large droideka is 1.83 m, a Tiny probe 0.6 m)
    const height = droidStature(series, name, size) * UNITS_PER_M;
    return {
      key: `droid:${series}:${pickOf(["a", "b", "c", "d", "e", "f"], name)}${modules.length ? `:m${modules.map((m) => m.name).join("+")}` : ""}`,
      build, height, scale: height / droidBuilt(series), foot: FOOT[size.toLowerCase()] ?? 1,
      gait: DROID_GAIT[series] ?? "glide",
      ...(series === "bb" ? { ball: 0.2 } : series === "hailfire" ? { ball: 0.5, wheel: true, camber: HAILFIRE_CAMBER } : {}),
      ...(series === "destroyer" ? { form: "droideka" as const } : {}),
    };
  }
  if (kind === "beast" || kind === "horror") {
    const plan = creaturePlan(name, creature, size);
    // (to its own size: beastScale)
    const scale = beastScale(name, creature, size);
    return { key: `beast:${plan.plan}:${JSON.stringify(plan)}:${seed % 4}${creatureParts() ? ":sc" : ""}`, build: (k) => buildCreature(k, plan, seed % 4), height: plan.plan === "brute" ? 1.4 : plan.plan === "flyer" && !plan.perch ? 1.3 : 1.0, scale, foot: FOOT[sizeCat(size) ?? "medium"] ?? 1, gait: creatureGait(plan), wave: waveOf(plan), fur: furOf(plan), seat: seatOf(plan) };
  }
  if (kind === "swarm") {
    const plan = creaturePlan(name.replace(/swarm of /i, ""), creature, "tiny");
    const tiny: Plan = plan.plan === "flyer" ? { ...plan, span: 0.35 } : plan.plan === "critter" ? plan : { plan: "critter", kind: "bug", color: pickOf(NATURAL, name) };
    return {
      key: `swarm:${JSON.stringify(tiny)}${creatureParts() ? ":sc" : ""}`,
      build: (k) => {
        for (let i = 0; i < 6; i++) k.group([Math.sin(i * 2.3) * 0.28, tiny.plan === "flyer" ? -0.6 + (i % 3) * 0.15 : 0, Math.cos(i * 1.7) * 0.28], [0, i * 1.1, 0], 0.45, () => buildCreature(k, tiny, i));
      },
      height: 0.8,
      gait: tiny.plan === "flyer" ? "wings" : "hexa",
    };
  }
  if (kind === "hutt" || /hutt/i.test(name)) return { key: `beast:hutt${creatureParts() ? ":sc" : ""}`, build: (k) => slug(k, { plan: "slug", color: "#7c8a4a", hutt: true }), height: 1.2, gait: "glide", wave: waveOf({ plan: "slug", color: "", hutt: true }) };
  if (kind === "crowd") {
    return {
      key: `crowd:${seed % 6}${bodyParts() ? ":sc" : ""}`,
      build: (k) => [[-0.2, -0.12], [0.2, -0.06], [0, 0.2]].forEach(([x, z], i) => k.group([x, 0, z], [0, i * 0.8, 0], 0.72, () => buildHumanoid(k, HUMAN, outfitOf(`${name}${i}`), pickOf(HUMAN_TONES, `${name}${i}`), pickOf(HUMAN.hair, `${name}${i}`), ""))),
      height: 1.0,
      gait: "walk",
    };
  }
  // People (the character is told apart from others who use the Force by `player`)
  const player = opts.player ?? kind === "player";
  const speciesName = ((player ? party?.species : opts.species) ?? speciesInName(name, looks) ?? "human").toLowerCase();
  const look = looks[speciesName] ?? (speciesName === "human" ? HUMAN : lookOf({ name: speciesName }));
  const who = player ? party?.name || "player" : name || role || kind;
  const skin = pickOf(look.skin, who);
  // Fur is rarely white where the species has other colours (a Wookiee is brown or black)
  const furs = look.fur ? look.hair.filter((c) => c !== "#e8e4dc") : [];
  const hair = look.hair.length ? pickOf(furs.length ? furs : look.hair, who, 2) : "";
  const eye = look.eyes.length ? pickOf(look.eyes, who, 4) : "";
  const forceUser = kind === "force" || (player && party?.force);
  const blade = forceUser ? (player ? party?.blade : undefined) ?? (/sith|inquisitor|dark|guard/i.test(name) ? "#ff4040" : "#7fe3ff") : undefined;
  let outfit = player ? outfitOf(forceUser ? who : "player", forceUser ? "jedi" : "player", look, forceUser ? { blade: blade! } : null) : outfitOf(name || kind, kind === "officer" ? "officer" : kind === "trooper" ? `trooper ${role}` : role, look, forceUser && !/inquisitor|guard/i.test(name) ? { blade: blade! } : null);
  // What the character has chosen to wield and wear shows on them (the weapon's pose, the weight of armour)
  // A figure given gear (the gallery's species rows) wears it like the player does
  let gear = opts.gear ?? (player ? party?.gear : undefined);
  // (a weapon the fight has drawn is the one in the hand: the first of the gear's that is held that way)
  if (gear && opts.wield) {
    const drawn = gear.weapons.find((x) => handOf(x) === opts.wield || (opts.wield === "rifle" && (handOf(x) === "bowcaster" || handOf(x) === "bow")) || (opts.wield === "vibro" && handOf(x) === "axe"));
    if (drawn) gear = { ...gear, weapons: [drawn, ...gear.weapons.filter((x) => x !== drawn)] };
  }
  if (gear) {
    const hand = handOf(gear.weapons[0]);
    if (hand) outfit = { ...outfit, hand };
    if (gear.bodyClass) outfit = { ...outfit, garment: gear.bodyClass === "light" ? "vest" : "armor", armor: gear.bodyClass === "heavy" ? "#59636d" : "#7b8794", weight: gear.bodyClass, cape: gear.bodyClass === "light" ? outfit.cape : undefined };
    // (2026-11-29: and as the kit its armour is: Mandalorian plates for beskar, a trooper's for plastoid or composite, a soldier of fortune's for mesh, weave, battle
    // armour, a padded vest for a light suit; clothes of the rules data where none is worn)
    const worn = gear.bodyArmour ? costumeOfArmour(gear.bodyArmour, gear.bodyClass) : undefined;
    if (worn) outfit = { ...outfit, costume: worn.costume, ...(worn.costume === "rebel" ? { garment: "tunic" as const, second: worn.plate } : { armor: worn.plate, second: outfit.accent }) };
    else if (!gear.bodyClass) {
      const clothes = [...gear.carried, ...(gear.worn ?? []).map((name) => ({ name }))].map((c) => costumeOfClothes(c.name)).find(Boolean);
      if (clothes) outfit = { ...outfit, costume: clothes, ...(clothes === "imperial" ? { garment: "uniform" as const } : clothes === "smuggler" ? { garment: "vest" as const, second: "#1d1f24" } : { garment: "jacket" as const, second: shade(outfit.top, 0.7) }) };
    }
  }
  // A suit put on is drawn as one; gloves, boots and a bandolier carried are drawn on the figure (the models are pairs and sashes, which a
  // limb that swings could not carry)
  if (gear) {
    const suit = suitWorn(gear);
    if (suit) {
      const colours = { space: ["#e9edf0", "#d9752b"], hazard: ["#d9b324", "#2b2f36"], diving: ["#2f4a63", "#b9893a"] }[suit];
      outfit = { ...outfit, garment: "flightsuit", top: colours[0], bottom: colours[0], accent: colours[1], head: suit === "space" ? "bubble" : suit === "diving" ? "dive" : "hazmat", suit, pack: true, belt: true, armor: undefined, weight: undefined, cape: undefined };
    }
    const [gloves, boots] = [glovesOf(gear), bootsOf(gear) ?? (suit ? "plain" : undefined)];
    outfit = { ...outfit, ...(gloves || suit ? { gloves: gloves ?? "plain" } : {}), ...(boots ? { boots } : {}), ...(hasBandolier(gear) ? { bandolier: true } : {}) };
  }
  // (someone at a card table has left their weapon at the door: nothing in the hand, no blaster on the hip; and one who fights with their fists)
  if (opts.unarmed || opts.wield === "fists") outfit = { ...outfit, hand: "" };
  // (what a fight has put in the hand: a saber for one who fights with one)
  else if (opts.wield) outfit = { ...outfit, hand: opts.wield, ...(opts.wield.startsWith("saber") && !outfit.blade ? { blade: /sith|inquisitor|dark/i.test(`${name} ${role}`) ? "#ff4040" : "#7fe3ff" } : {}) };
  // How the saber in the hand is fought with: a character's by what they carry (two sabers, a crossguard, a double blade, a whip), a stat block's by
  // its name and who it is
  let kit: SaberKit | undefined;
  if (!opts.unarmed && (outfit.hand === "saber" || outfit.hand === "saber2")) {
    const main = gear?.weapons[0];
    const off = gear?.weapons.slice(1).find((x) => handOf(x) === "saber")?.name;
    kit = opts.kit ?? (gear && main ? saberKitOf(main.name, outfit.hand, off) : player ? "single" : npcSaberKit(name, role ?? "", outfit.hand));
    // (a double blade is held the way a staff is)
    if (kit === "staff" && outfit.hand === "saber") outfit = { ...outfit, hand: "saber2" };
    outfit = { ...outfit, kit };
  }
  const wants = wantsOf(outfit.hand, gear, role || name, name, kit).filter((w) => !opts.unarmed || w.slot !== "weapon");
  // (armour: its kit is fetched once someone wears it, and the figure is built again when it is in: the key says whether it is)
  const kitIn = outfit.costume && !look.machine ? (costumeKit(outfit.costume) ? "k" : (void loadArmour(), "")) : "";
  const attach = opts.attach ?? [];
  const key = `hum:${speciesName}:${skin}:${hair}:${eye}:${outfit.garment}:${outfit.top}:${outfit.bottom}:${outfit.accent}:${outfit.head}:${outfit.hand}${kit ? `~${kit}` : ""}:${outfit.blade ?? ""}:${outfit.armor ?? ""}:${outfit.cape ?? ""}:${outfit.weight ?? ""}:${outfit.costume ?? ""}${outfit.second ?? ""}:${outfit.pack ? 1 : 0}${outfit.bandolier ? 1 : 0}${outfit.belt ? 1 : 0}${outfit.suit ?? ""}${outfit.gloves ?? ""}${outfit.boots ?? ""}:${faces & 262140}${fem ? "f" : "m"}${attach.length ? `:g${attach.map((a) => `${a.slot}=${a.id}@${a.scale}`).join("+")}` : ""}${bodyParts() ? ":sc" : ""}${creatureParts() ? "c" : ""}${faceParts() ? "h" : ""}${hairParts() ? "r" : ""}${speciesParts() ? "s" : ""}${kitIn}`;
  return { key, build: (k) => buildHumanoid(k, look, outfit, skin, hair, eye, faces, attach, fem), height: 1.25 * look.scale, wants, blade: outfit.blade, gait: "walk", hold: holdOf(outfit.hand), kit, saber: saberStyleOf(player ? who : name || role, player ? party?.forms : []), fists: fistsOf(speciesName, player ? "" : `${name} ${role}`, player ? party?.forms : []), ...(look.fur && hair ? { fur: 0.02 * look.scale } : {}) };
}

// How far this figure moves: the stride follows how far the group itself moves along the ground between frames, so whoever moves it
// (the party, a follower, a stroller in a street, a fighter) moves it without being told (interiors/limbs.ts). `apply` is given the
// stride, the group, what it moved along the ground this frame (world units), the seconds it has been about, and the frame's seconds
// `style` (a monster or a creature: interiors/limbs.ts "Turning"): it turns at its own rates whatever turns its group: the body is drawn at the heading it has
// come round to (`off`, from its group's), its feet step round as it turns (the ground its feet cover, `reach` from its middle, counts as walked), and `lead` is
// how fast it is turning against its top rate, for its head and forequarters to lead the turn. Its group's heading is read in the world, so whatever turns
// it (a walk, a fight, a craft it rides) is followed; lying down (fallen) it is not turned.
function useStride(group: React.RefObject<THREE.Group>, apply: (stride: Stride, g: THREE.Group, moved: { x: number; z: number }, t: number, dt: number, turning?: { off: number; lead: number }) => void, cycle = 1, style?: TurnStyle, feet?: () => { hip: number; crouch: number } | null) {
  const stride = useRef(standing());
  const last = useRef<THREE.Vector3 | null>(null);
  const here = useMemo(() => new THREE.Vector3(), []);
  const clock = useRef(Math.random() * 10);
  const turned = useRef<Turning | null>(null);
  const facing = useMemo(() => ({ q: new THREE.Quaternion(), f: new THREE.Vector3() }), []);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const dt = Math.min(delta, 0.1);
    clock.current += dt;
    g.getWorldPosition(here);
    // Only along the ground: a figure that rises onto a stair or a stage is not striding
    const moved = last.current ? { x: here.x - last.current.x, z: here.z - last.current.z } : { x: 0, z: 0 };
    (last.current ??= new THREE.Vector3()).copy(here);
    let spun = 0;
    let turning: { off: number; lead: number } | undefined;
    if (style) {
      g.getWorldQuaternion(facing.q);
      facing.f.set(0, 0, 1).applyQuaternion(facing.q);
      if (Math.hypot(facing.f.x, facing.f.z) > 0.5) {
        const yaw = Math.atan2(facing.f.x, facing.f.z);
        // (a mount under a rider is turned at its rates by whoever moves it: its body keeps to its group, and the turn is read from how fast that turns)
        const t = style.exact
          ? { yaw, rate: turned.current ? (turned.current.rate + (wrapYaw(yaw - turned.current.yaw) / dt - turned.current.rate) * Math.min(1, dt * 12)) : 0 }
          : turnStep(turned.current ?? { yaw, rate: 0 }, yaw, dt, style);
        turned.current = t;
        spun = Math.min(Math.abs(t.rate), style.rate) * dt * style.reach;
        turning = { off: wrapYaw(t.yaw - yaw), lead: t.rate / style.rate };
      } else turned.current = null;
    }
    const d = Math.hypot(moved.x, moved.z);
    const heading = d > 1e-6 ? Math.atan2(moved.x, moved.z) : undefined;
    // (a person with feet, `feet`: the legs go round by the ground covered, the other way round when it goes backwards: interiors/limbs.ts strideLength)
    const on = feet?.();
    let length: number | undefined;
    if (on) {
      const e = g.matrixWorld.elements;
      const s = stride.current;
      length = strideLength(s, on.crouch) * on.hip * Math.hypot(e[4], e[5], e[6]);
      if (heading !== undefined && d / dt > 0.15) {
        const off = wrapYaw(heading - Math.atan2(e[8], e[10]));
        s.back = Math.abs(off) > (s.back ? 1.4 : 1.9);
        const to = s.back ? wrapYaw(off - Math.PI) : off;
        s.dir = (s.dir ?? 0) + wrapYaw(to - (s.dir ?? 0)) * (1 - Math.exp(-dt * 10));
      }
    }
    stride.current = advance(stride.current, d + spun, dt, cycle, heading, length);
    apply(stride.current, g, moved, clock.current, dt, turning);
  });
}

// How a figure's stride goes with its size (2026-11-04, the user: the AT-AT's, AT-ST's and AT-TE's legs were "FAR too fast for their movement speed"): the legs
// go round for the ground covered, and a figure scaled up by `fit` takes longer strides, so goes round 1 / fit^0.6 as fast (a figure x17 at a tile or
// two a second steps about every seven seconds; the full 1 / fit would be one step in twenty and the legs would hardly move in a short walk). It was
// multiplied by fit, which made them the faster the bigger they were
const STRIDE_WITH_SIZE = 0.6;
export const strideCycle = (gait: Gait, fit = 1, persona = 1) => (GAITS[gait].cycle * persona) / Math.pow(fit, STRIDE_WITH_SIZE);

const COARSE = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

// A figure made of light (a dejarik creature, 2026-12-28): every finish drawn in one colour, seen through
const HoloContext = createContext<string | null>(null);
const holoMaterial = (color: string) => new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color(color).multiplyScalar(2.2), emissive: new THREE.Color(color).multiplyScalar(0.28), transparent: true, opacity: 0.82 });
// One of the creatures of a hologram game (Games/DejarikGame.tsx): `tall` units high (less if it would be wider than `wide`), walking by its own gait as it is moved about the board, tipped over
// by a MotionContext's `down`
export function HoloBeast({ plan, tall, wide, color }: { plan: Plan; tall: number; wide: number; color: string }) {
  const built = beastBuilt(plan);
  const fit = Math.min(tall / built.h, wide / built.span);
  return (
    <HoloContext.Provider value={color}>
      <group scale={fit}><Mover id={`beast:${plan.plan}:${JSON.stringify(plan)}:0${creatureParts() ? ":sc" : ""}`} build={(k) => buildCreature(k, plan, 0)} fit={fit} gait={creatureGait(plan)} wave={waveOf(plan)} /></group>
    </HoloContext.Provider>
  );
}
// How many shells a furry figure is drawn with: fewer on a phone
const FUR_DETAIL = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches ? FUR_SHELLS.lite : FUR_SHELLS.full;

// Anything that moves (2026-10-26; people since 2026-10-19): the same body as `Model` bakes, built with its limbs marked (Kit.animated),
// drawn with materials of its own that move its limbs by its gait and the stride (interiors/limbs.ts). A person or a battle droid walks,
// a beast trots on four legs and a bug on six, a bird beats its wings, a BB unit rolls its ball under its head, a probe floats, and what
// rolls or glides does not bob. `ball` is the radius of a ball it rolls on (`wheel`: one that only rolls the way it faces); `fur` the
// length of its hair, drawn in shells that move with it
// `crew`: aboard a craft (Crew): posed in its seat, the hips at the group's origin
// `turn`: a monster or a creature, which turns at its own rates and leads with its head (turnOf; useStride)
function Mover({ id, build, fit = 1, gait, wave, fold, ball, wheel, camber, fur, seat, ring, hold: carried = "none", saber = "niman", kit, fists, fighting, crew, persona, turn }: { id: string; build: (k: Kit) => void; fists?: Fists; fit?: number; gait: Gait; wave?: Wave; fold?: { current: number }; ball?: number; wheel?: boolean; camber?: number; fur?: number; seat?: { current: SeatState }; ring?: React.RefObject<THREE.Mesh>; hold?: Hold; saber?: SaberStyle; kit?: SaberKit; fighting?: boolean; crew?: CrewSeat; persona?: Persona; turn?: TurnStyle }) {
  const m = useModel(`${id}:anim`, (k) => { k.animated = true; build(k); });
  const light = useContext(HoloContext);
  const mats = useMemo(() => Object.fromEntries(FINISHES.map((f) => [f, limbMaterial(light ? holoMaterial(light) : MATERIALS[f])])) as Record<Finish, THREE.Material>, [light]);
  const furMat = useMemo(() => (fur ? limbMaterial(furShellMaterial(fur, FUR_DETAIL)) : null), [fur]);
  // A jointed person (knees, elbows, a trunk, a neck: buildHumanoid) is posed from what the scene says it does (MotionContext); the joints'
  // pivots come with the model
  const joints = useMemo(() => {
    const g = Object.values(m).find((x) => x?.userData?.pivots) as THREE.BufferGeometry | undefined;
    const pivots = g?.userData.pivots as Float32Array | undefined;
    const mask = (g?.userData.joints as number | undefined) ?? 0;
    const jointed = gait === "walk" && !!pivots && !!(mask & (1 << LIMB.chest)) && !!(mask & (1 << LIMB.shinR));
    const marks = (g?.userData.marks as Record<string, { at: V3; limb: number; color?: string }> | undefined) ?? {};
    // (arms that can be reached to a craft's grips: a trunk, shoulders, elbows and a right hand)
    const arms = !!pivots && [LIMB.chest, LIMB.armR, LIMB.armL, LIMB.foreR, LIMB.foreL, LIMB.weapon].every((l) => mask & (1 << l));
    // (how far it reaches to the side, for lying on its side when it goes down: the baked model's widest)
    let halfWidth = 0;
    for (const geo of Object.values(m)) {
      if (!geo) continue;
      if (!geo.boundingBox) geo.computeBoundingBox();
      halfWidth = Math.max(halfWidth, Math.abs(geo.boundingBox!.min.x), Math.abs(geo.boundingBox!.max.x));
    }
    // (how far its arms are from hanging as built, for the fallen, the flung and the held: interiors/limbs.ts unbendOf)
    const unbend = jointed && pivots ? unbendOf(pivots, marks.handL?.at) : undefined;
    const feet = jointed && !!pivots && pivots[LIMB.footR * 3 + 1] > 0;
    return { pivots, jointed, marks, arms, halfWidth, unbend, feet, legs: { hip: pivots ? pivots[LIMB.legR * 3 + 1] : 0, knee: pivots ? pivots[LIMB.shinR * 3 + 1] : 0, ...(feet ? { pivots } : {}) } };
  }, [m, gait]);
  const told = useContext(MotionContext);
  const ground = useContext(GroundContext);
  const sceneCamera = useThree((s) => s.camera);
  const steps = useMemo(() => ({ F: footing(), world: new THREE.Matrix4(), inv: new THREE.Matrix4(), look: looking(), head: { at: new THREE.Vector3(), seen: -99 } as Head, eye: new THREE.Vector3() }), []);
  useEffect(() => {
    if (!joints.feet) return;
    HEADS.add(steps.head);
    return () => { HEADS.delete(steps.head); };
  }, [steps, joints]);
  const bowRig = useRef<{ root: THREE.Group; upper: THREE.Mesh; lower: THREE.Mesh; arrow: THREE.Group } | null>(null);
  const glows = useMemo(() => (["blade", "blade2"] as const).flatMap((n) => { const mark = joints.marks[n]; return mark ? [{ mark, glow: { at: new THREE.Vector3(), color: mark.color ?? "#7fe3ff", intensity: 3, distance: 4, seen: -1 } as Glow }] : []; }), [joints]);
  useEffect(() => {
    for (const g of glows) GLOWS.add(g.glow);
    return () => { for (const g of glows) GLOWS.delete(g.glow); };
  }, [glows]);
  const fall = useMemo(falling, []);
  useEffect(() => () => { fallOver(fall); }, [fall]);
  const own = useMemo(() => motion({ ready: !!fighting }), [fighting]);
  const ease = useMemo(() => eased(), []);
  useEffect(() => () => { Object.values(mats).forEach((x) => x.dispose()); }, [mats]);
  useEffect(() => () => furMat?.dispose(), [furMat]);
  useEffect(() => {
    if (joints.pivots) applyPivots([...Object.values(mats), ...(furMat ? [furMat] : [])], joints.pivots);
  }, [joints, mats, furMat]);
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const here = useMemo(() => new THREE.Vector3(), []);
  const work = useMemo(() => ({ held: "", aim: { across: 0, up: 0, body: 0 } as AimState, ads: 0, pose: restPose(), seated: restPose(), shot: restPose(), act: restPose(), acting: 0, lastAct: "talk" as "cheer" | "talk", phase: Math.random() * 6.3, sit: 0, shotKey: undefined as number | undefined, shotAt: -99, world: new THREE.Quaternion(), turn: new THREE.Quaternion(), out: new THREE.Quaternion(), scale: new THREE.Vector3(), forward: new THREE.Vector3(), angle: 0 }), []);
  const cards = useRef<THREE.Group>(null);
  const all = useMemo(() => [...Object.values(mats), ...(furMat ? [furMat] : [])], [mats, furMat]);
  useStride(group, (stride, g, moved, t, dt, turning) => {
    const w = work;
    if (crew) {
      // In a seat: the seat's pose, the hips on the seat (a person's from its joints; anything else at about half its height), shaken a
      // little by the craft
      crewPose(crew.pose, crew.role, t, crew.pitch?.current ?? 0, w.pose, crew.twist?.current ?? 0, crew.legs?.current ?? 0);
      // (a bike's pilot with both hands on its bars: the grips from the hips in the craft's units, here in the figure's own)
      if (crew.grips && crew.role === "pilot" && joints.arms) {
        const k = fit || 1;
        const hip = joints.legs.hip || 0.5;
        reachGrips(w.pose, joints.pivots!, [crew.grips[0] / k, crew.grips[1] / k + hip, crew.grips[2] / k], 0.38, Math.sin(t * 1.3) * 0.0125);
      }
      applyPose(all, w.pose);
      if (ring?.current) ring.current.visible = false;
      if (body.current) {
        const hip = joints.pivots ? joints.legs.hip || 0.5 : 0.45;
        body.current.position.set(0, -(crew.pose === "stand" ? 0 : hip) + Math.sin(t * 23 + id.length) * 0.006, 0);
        body.current.rotation.set(0, 0, 0);
      }
      return;
    }
    const mo = told?.current ?? own;
    // (another weapon taken in hand: it is drawn anew; one on the belt is not in the hand: skeleton.ts Motion.drawn)
    if (w.held !== id) { if (w.held && ease.draw !== undefined) ease.draw = ease.lit = 0; w.held = id; }
    const hold = ease.draw !== undefined && ease.draw < 0.5 ? "none" : carried;
    const root = joints.jointed ? humanPose(stride, t, mo, easeMotion(ease, mo, dt, carried, mo.drawn ?? (ground ? mo.ready || mo.blocking : undefined)), carried, mo.style ?? saber, nowSeconds(), joints.legs, w.pose, persona, kit, joints.unbend, fists) : (gaitPose(gait, stride, t, w.pose, persona, wave, fold?.current ?? 0), null);
    // A bow: both arms reach for where the shot's phase puts the hands, the bow upright in the left (interiors/limbs.ts bowArms); its string and
    // the arrow on it are drawn after the pose, from where the bow and the hand are
    // A gun brought onto what it aims at (interiors/limbs.ts aimStep): its grip and muzzle where the figure holds them now, against the mark,
    // in the figure's own frame; a bow's aim is its line of shot (bowArms reads Motion.pitch: set here from the mark)
    // A gun held by its sights (interiors/limbs.ts gunArms): placed on the line to the mark (ahead, where there is none) and the arms reaching for it;
    // aiming down the sights is eased in over a fifth of a second, the head brought down to a long gun's stock (gunArms turns it); for a mark well to
    // the side the body turns
    const gm = joints.marks;
    // (down, flung or held by a power, the arms are the body's own, not reaching for a gun's sights or a mark: interiors/skeleton.ts Motion.down, flung, pinned)
    // (nor while a clip a scene asked for has the body: interiors/skeleton.ts Motion.clip; a hit's clip leaves the aim alone)
    // (nor while it casts a power or throws: its hands make the gesture, interiors/skeleton.ts Motion.act; 2026-12-13, a caster with a rifle kept it aimed)
    const acting = !!mo.act && mo.act !== "heal" && mo.actAt !== undefined && nowSeconds() - mo.actAt < (mo.actFor ?? 0) + ACT_OUT;
    const helpless = acting || !!mo.down || !!mo.pinned || !!flungState(mo.flung, nowSeconds()) || (clipState(mo.clip, nowSeconds())?.k ?? 0) > 0.5;
    const sighted = !helpless && (hold === "rifle" || hold === "pistol") && joints.jointed && joints.pivots && body.current && gm.gunEye && gm.gunAxis && gm.gunUp && gm.gunButt && gm.eyeR && gm.handL;
    if (sighted && joints.pivots && body.current) {
      const pv = joints.pivots;
      w.ads += ((mo.ready ? mo.ads ?? 0 : 0) - w.ads) * (1 - Math.exp(-dt * 12));
      const mark = mo.aimAt ? body.current.worldToLocal(AIM_V[0].copy(mo.aimAt)) : AIM_V[0].set(0, 1.3 * (pv[LIMB.legR * 3 + 1] / 0.56), 30);
      const across = Math.atan2(mark.x, mark.z);
      const over = Math.abs(across) > 0.35 ? across - Math.sign(across) * 0.35 : 0;
      w.aim = { across: 0, up: 0, body: w.aim.body + over * (1 - Math.exp(-dt * 6)) };
      gunArms(w.pose, pv, { eye: gm.gunEye.at, axis: gm.gunAxis.at, up: gm.gunUp.at, butt: gm.gunButt.at, offHand: gm.gunOffHand?.at }, gm.eyeR.at, gm.handL.at, hold as "rifle" | "pistol", mark, ease.ready, w.ads, mo, nowSeconds());
    }
    const aiming = !helpless && !sighted && joints.jointed && joints.pivots && body.current && mo.aimAt && mo.ready && (hold === "rifle" || hold === "pistol" || hold === "bow");
    if (sighted) { /* (held by its sights, above) */ } else if (aiming && joints.pivots && body.current && mo.aimAt) {
      const pv = joints.pivots;
      const mark = body.current.worldToLocal(AIM_V[0].copy(mo.aimAt));
      const muzzleMark = joints.marks.muzzle;
      if (hold === "bow") {
        const from = posedPoint(w.pose, pv, LIMB.head, [pv[LIMB.head * 3], pv[LIMB.head * 3 + 1], pv[LIMB.head * 3 + 2]], AIM_V[1]);
        const to = AIM_V[2].copy(mark).sub(from);
        mo.pitch = Math.atan2(to.y, Math.hypot(to.x, to.z));
        w.aim = { across: 0, up: 0, body: w.aim.body + (Math.atan2(to.x, to.z) - 0) * (1 - Math.exp(-dt * 6)) };
      } else if (muzzleMark) {
        aimTurns(w.pose, hold, w.aim);
        const grip = posedPoint(w.pose, pv, LIMB.weapon, [pv[LIMB.weapon * 3], pv[LIMB.weapon * 3 + 1], pv[LIMB.weapon * 3 + 2]], AIM_V[1]);
        const muzzle = posedPoint(w.pose, pv, muzzleMark.limb, muzzleMark.at, AIM_V[2]);
        w.aim = aimStep(w.aim, grip, muzzle, mark, dt);
      }
    } else w.aim = { across: w.aim.across * 0.9, up: w.aim.up * 0.9, body: w.aim.body * 0.9 };
    const { stringTop, stringBottom } = joints.marks;
    const bowNow = !helpless && hold === "bow" && joints.jointed && joints.pivots && stringTop && stringBottom ? bowArms(w.pose, joints.pivots, { top: stringTop.at, bottom: stringBottom.at, chin: joints.marks.chin?.at }, mo, ease.ready, nowSeconds()) : null;
    // (a creature turning: its head and forequarters lead, its tail swings out: interiors/limbs.ts turnLead)
    if (turning && !joints.jointed) turnLead(w.pose, gait, turning.lead);
    // At a table (people only): the body eases down onto the seat and the seated pose is laid over the walking one; a gesture swells over the arms
    const s = gait === "walk" ? seat?.current : undefined;
    w.sit = s ? easeSit(w.sit, s.sit, dt) : 0;
    if (s && w.sit > 0.001) {
      seatedPose(s.act, t, w.seated);
      if (s.shot && s.shotKey !== w.shotKey) { w.shotKey = s.shotKey; w.shotAt = t; }
      const e = s.shot ? envelope(t - w.shotAt) : 0;
      if (e > 0.001) blendPose(w.seated, shotPose(s.shot!, w.shot), e, w.seated);
      blendPose(w.pose, w.seated, smooth(w.sit), w.pose);
    }
    // Cheering or talking (a person on their feet, or talking in their seat): the arms and head laid over, eased in and out
    w.acting = Math.max(0, Math.min(1, w.acting + (s?.stand ? dt : -dt) / STAND_ACT_SECONDS));
    if (s?.stand) w.lastAct = s.stand;
    // (talking on its feet, 2026-12-24: the motion-captured talking loop has the whole body, interiors/limbs.ts TALK_CLIP, from the next frame; in a seat, or a
    // figure without joints, the hand gesture as before)
    const talkClip = w.lastAct === "talk" && w.sit < 0.3 && joints.jointed && !!CLIPS[TALK_CLIP];
    if (talkClip && s?.stand === "talk") setClip(mo, TALK_CLIP, nowSeconds(), true);
    else if (mo.clip?.name === TALK_CLIP) setClip(mo, undefined, nowSeconds());
    if (s && w.acting > 0.001 && !talkClip) overlayAct(w.pose, standActPose(w.lastAct, t, w.phase, w.act), smooth(w.acting) * (w.lastAct === "cheer" ? 1 - smooth(w.sit) : 1), w.pose);
    // (the ring that marks a standing figure is not drawn under one on a stool)
    if (ring?.current) ring.current.visible = w.sit < 0.3;
    if (cards.current) {
      cards.current.visible = !!s && s.cards > 0 && w.sit > 0.85;
      if (cards.current.visible) cards.current.children.forEach((c, i) => { c.visible = i < s!.cards; });
    }
    if (ball) {
      g.getWorldQuaternion(w.turn);
      g.getWorldScale(w.scale);
      const r = ball * w.scale.x;
      if (wheel) {
        // A wheel turns about its axle by the ground covered the way it faces
        w.forward.set(0, 0, 1).applyQuaternion(w.turn);
        // (a wheel that folds and unfolds: it turns only once folded, and what it has turned is undone as it unfolds, by the short way)
        const f = fold ? fold.current : 1;
        if (f > 0.5) w.angle += (moved.x * w.forward.x + moved.z * w.forward.z) / r;
        w.angle = ((w.angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        if (camber) {
          // (two cambered hoops: each turns about its own axle, tilted out at the top: its own limb)
          for (const side of [1, -1]) setLimbQuaternion(w.pose, side > 0 ? LIMB.wingL : LIMB.wingR, w.out.setFromAxisAngle(AXIS_TILT.set(Math.cos(camber), -side * Math.sin(camber), 0), w.angle));
        } else setLimbQuaternion(w.pose, LIMB.roll, w.out.setFromAxisAngle(AXIS_X, fold ? w.angle * f : w.angle));
      } else setLimbQuaternion(w.pose, LIMB.roll, rollBall(w.world, moved, r, w.turn, w.out));
    }
    const b = bodyOf(gait, stride, t);
    if (root?.tread !== undefined) b.y = 0;
    if (body.current) {
      body.current.position.y = b.y - smooth(w.sit) * (s?.drop ?? 0) + (w.lastAct === "cheer" ? Math.abs(Math.sin((t + w.phase) * 7.5)) * 0.06 * smooth(w.acting) : 0);
      body.current.rotation.z = b.roll;
      body.current.rotation.x = b.pitch + smooth(w.sit) * 0.06;
      body.current.rotation.order = "YXZ";
      // (a creature is drawn at the heading it has come round to, behind its group's, banked into the turn: useStride)
      body.current.rotation.y = (turning?.off ?? 0) + w.aim.body;
      if (turning) body.current.rotation.z += turnBank(gait, turning.lead);
      body.current.position.z = 0;
      if (root) {
        // Bent knees lower the body, a leap lifts it, a spinning cut turns it about; prone, it lies forward on its front, the chest on the
        // ground about the square it stood on (a bob at a run is more than at a walk)
        const h = joints.legs.hip || 0.56;
        // (a tip below nothing lies it on its back, knocked over by a net: interiors/skeleton.ts Motion.bound; raised as far either way)
        body.current.position.y += -root.drop + root.lift + (root.tread !== undefined ? 0 : bob(stride) * Math.min(1, stride.speed / 4)) + Math.abs(root.tip) * 0.16 * (h / 0.56);
        body.current.rotation.y = root.spin + (turning?.off ?? 0) + w.aim.body;
        body.current.rotation.x += root.tip * (Math.PI / 2);
        body.current.position.z = -root.tip * 0.62 * (h / 0.56) + root.step;
        // (shifting over the foot it stands on, the hips dropping, a bank into a turn, a lean into a start: interiors/limbs.ts humanPose)
        body.current.position.x = root.sway;
        body.current.rotation.z += root.roll;
        body.current.rotation.x += root.pitch;
      } else {
        body.current.position.x = 0;
        // (one without joints that goes down, Motion.down: rolled over whole onto its side, its legs or wheels out to the side, lifted by its own half-width so
        // that it lies on the ground and not in it; and up again. It was tipped back about its width, which stood a beast on its tail)
        const over = mo.down ? wholeTip(mo.down, nowSeconds()) : 0;
        if (over > 0.001) {
          const a = (Math.PI / 2) * 0.92 * over;
          body.current.rotation.z += a;
          body.current.position.y += joints.halfWidth * Math.sin(a);
        }
      }
    }
    // Its feet are kept where they are put down, for one near the eye (interiors/limbs.ts footwork; those far off walk by their gait alone)
    if (root && joints.feet && joints.pivots && body.current) {
      const pv = joints.pivots;
      const near = here.setFromMatrixPosition(g.matrixWorld).distanceToSquared(sceneCamera.position) < (COARSE ? FEET.near / 4 : FEET.near) * FEET.near;
      const steady = Math.max(ease.air, ease.prone, ease.swim, ease.climb, ease.mount, ease.pin ?? 0) < 0.1 && w.sit < 0.05 && !helpless && !mo.bound && Math.abs(root.tip) < 0.05 && !root.loose && root.lift < 0.02 && Math.abs(root.spin) < 0.7;
      const want = near && steady;
      if (want || steps.F.k > 0) {
        const e = g.matrixWorld.elements;
        body.current.position.y += steps.F.hip * steps.F.k / (Math.hypot(e[4], e[5], e[6]) || 1);
        body.current.updateMatrix();
        footwork(steps.F, w.pose, joints.pivots, root, { world: steps.world.multiplyMatrices(g.matrixWorld, body.current.matrix), base: e[13], yaw: Math.atan2(e[8], e[10]) + body.current.rotation.y, dir: (stride.dir ?? 0) - w.aim.body, want, dt, ground: ground?.current });
      }
      // It looks at whoever it has before it: the eyes first, then the head, then the upper back (interiors/limbs.ts lookStep; a gun aimed has the head)
      body.current.updateMatrix();
      steps.world.multiplyMatrices(g.matrixWorld, body.current.matrix);
      const now = nowSeconds();
      const able = !helpless && !mo.bound;
      posedPoint(w.pose, pv, LIMB.head, [pv[LIMB.head * 3], pv[LIMB.head * 3 + 1] + 0.1, pv[LIMB.head * 3 + 2]], steps.head.at).applyMatrix4(steps.world);
      if (able) steps.head.seen = now;
      const L = steps.look;
      if (near && able && !sighted && !aiming && ease.swim < 0.1 && ease.climb < 0.1 && ease.mount < 0.1) {
        const e = steps.world.elements;
        if (!mo.lookAt) glance(L, steps.head, Math.atan2(e[8], e[10]), mo.ready, now);
        const at = mo.lookAt ?? L.who?.at;
        lookStep(L, w.pose, pv, at ? steps.eye.copy(at).applyMatrix4(steps.inv.copy(steps.world).invert()) : null, dt);
      } else if (near && able && !sighted && !aiming) lookStep(L, w.pose, pv, null, dt);
      // Going down near the eye, it falls as it was struck (interiors/falls.ts; a phone and those far off have the recorded fall)
      if (gm.handL) fallStep(fall, mo, w.pose, pv, gm.handL.at, body.current, g.matrixWorld, near && !COARSE, now, dt);
    }
    applyPose(all, w.pose);
    // (the ring that marks a figure's side is not drawn under one that has gone down)
    if (ring?.current && mo.down && mo.down.until === undefined && nowSeconds() >= mo.down.at) ring.current.visible = false;
    // Where its hand, head, chest, hips, knees and feet are, for a scene that asked (Motion.track: what it throws leaves its hand, what binds it lies on it)
    if (mo.track && joints.jointed && joints.pivots && body.current) trackFigure(mo.track, w.pose, joints.pivots, body.current, nowSeconds(), joints.marks.muzzle);
    if (bowRig.current) {
      const r = bowRig.current;
      r.root.visible = !!bowNow;
      if (bowNow && joints.pivots && stringTop && stringBottom) {
        const pv = joints.pivots;
        const top = posedPoint(w.pose, pv, stringTop.limb, stringTop.at, BOW_V[0]);
        const bottom = posedPoint(w.pose, pv, stringBottom.limb, stringBottom.at, BOW_V[1]);
        const hand = posedPoint(w.pose, pv, LIMB.weapon, [pv[LIMB.weapon * 3], pv[LIMB.weapon * 3 + 1], pv[LIMB.weapon * 3 + 2]], BOW_V[2]);
        const grip = posedPoint(w.pose, pv, LIMB.weaponL, [pv[LIMB.weaponL * 3], pv[LIMB.weaponL * 3 + 1], pv[LIMB.weaponL * 3 + 2]], BOW_V[3]);
        // (the string is pulled where the hand is while it draws and holds; else it is straight)
        const pulled = bowNow.phase === "draw" || bowNow.phase === "drawn";
        const nock = BOW_V[4].copy(top).add(bottom).multiplyScalar(0.5);
        if (pulled) nock.copy(hand);
        cord(r.upper, top, nock);
        cord(r.lower, bottom, nock);
        r.arrow.visible = bowNow.nocked;
        if (bowNow.nocked) {
          const along = BOW_V[5].copy(grip).sub(nock).setY(grip.y - nock.y).normalize();
          r.arrow.position.copy(nock).addScaledVector(along, ARROW_LENGTH / 2 - 0.02);
          r.arrow.quaternion.setFromUnitVectors(AXIS_Z, along);
        }
      }
    }
    // Its lit blades, where they are now, to light what is round them (unless it is not drawn)
    if (glows.length && body.current) {
      let shown = true;
      body.current.traverseAncestors((o) => { if (!o.visible) shown = false; });
      const now = nowSeconds();
      if (shown) for (const { mark, glow } of glows) {
        if (joints.jointed && joints.pivots) posedPoint(w.pose, joints.pivots, mark.limb, mark.at, glow.at);
        else glow.at.set(...mark.at);
        body.current.localToWorld(glow.at);
        glow.intensity = 3 * (ease.lit ?? 1);
        glow.seen = now;
      }
    }
  }, strideCycle(gait, fit, gait === "walk" && persona ? persona.stride : 1), turn, joints.feet ? () => ({ hip: joints.legs.hip * (1 + ((persona?.stride ?? 1) - 1) * 0.5), crouch: ease.crouch }) : undefined);
  return (
    <group ref={group}>
      <group ref={body}>
        <Meshes model={m} materials={mats} fur={furMat ? { shells: FUR_DETAIL, material: furMat } : undefined} />
        {carried === "bow" && joints.marks.stringTop && <BowRig rig={bowRig} color={joints.marks.stringTop.color ?? "#332e29"} glow={joints.marks.stringBottom?.color === "glow"} />}
        {/* The cards a seated player holds up before the chest: a fan of backs, toward the table */}
        {seat && (
          <group ref={cards} visible={false} position={[0, 0.94, 0.3]} rotation={[-0.45, 0, 0]}>
            {[-0.16, 0, 0.16].map((a, i) => (
              <mesh key={i} position={[a * 0.55, 0, i * 0.004]} rotation={[0, 0, -a]} raycast={() => null}>
                <boxGeometry args={[0.1, 0.15, 0.006]} />
                <meshLambertMaterial color={i === 1 ? "#e8e0cc" : "#d9d1bd"} />
              </mesh>
            ))}
          </group>
        )}
      </group>
    </group>
  );
}
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_TILT = new THREE.Vector3();

// A droideka (destroyer droid, 2026-10-26; the book's Ball Form: "15 ft. (attack form) or 60 ft. (ball form)"): it rolls up into a wheel to run
// and unfolds onto its three legs once it stops, to stand guard, deal with someone or fight; standing, it steps about slowly on its legs.
// `deployed` keeps it unfolded (in a fight, where it can only attack standing). It is ONE model (2026-11-04, the user: the other form "spawns a
// different model: this is WRONG"): its legs, arms and head are limbs that fold onto the wheel in under half a second (interiors/skeleton.ts DEKA,
// `fold`), the wheel turns by the ground it covers (shown only as far as it is folded: it settles upright as it unfolds), the whole body sinks
// onto its rim, and the shield's shimmer round the standing one fades as it folds. (Its shadow stays that of the standing form.)
const FOLD_SECONDS = 0.45;
function Droideka({ id, build, deployed, fit }: { id: string; build: (k: Kit) => void; deployed?: boolean; fit?: number }) {
  const outer = useRef<THREE.Group>(null);
  const lowered = useRef<THREE.Group>(null);
  const shield = useRef<THREE.Mesh>(null);
  const fold = useRef(0);
  const state = useRef({ form: 0, still: 0 });
  useStride(outer, (stride, _g, _moved, _t, dt) => {
    const s = state.current;
    // Rolls up to go faster than a careful step; unfolds once it has stood still a moment
    s.still = stride.speed < 0.4 ? s.still + dt : 0;
    const target = deployed ? 0 : stride.speed > 1.1 ? 1 : s.still > 0.25 ? 0 : Math.round(s.form);
    s.form += Math.max(-dt / FOLD_SECONDS, Math.min(dt / FOLD_SECONDS, target - s.form));
    const f = s.form * s.form * (3 - 2 * s.form);
    fold.current = f;
    if (lowered.current) lowered.current.position.y = -DEKA.lift * f;
    if (shield.current) {
      shield.current.visible = f < 0.98;
      shield.current.scale.setScalar(Math.max(0.05, 1 - f));
    }
  });
  return (
    <group ref={outer}>
      <group ref={lowered}><Mover id={id} build={build} fit={fit} gait="droideka" fold={fold} ball={DEKA.outer} wheel /></group>
      <mesh ref={shield} position={[0, 0.55, 0.05]} material={MATERIALS.haze}><sphereGeometry args={[0.6, 16, 10]} /></mesh>
    </group>
  );
}

// How high a rider sits on a beast (its back), in model units at a scale of 1
// (where a rider sits on a beast, in units over the ground: the plan's seat at the beast's scale)
export const seatFor = (name: string, creature = "", size = "") => seatOf(creaturePlan(name, creature, size)) * beastScale(name, creature, size);

// Sabers made of a hilt and another blade (a model of the hilt and one of the blade, joined once)
const COMPOSED = new Map<string, THREE.BufferGeometry>();
// What a want is once composed: its model, its scope or blade, the colour of the blade, the modifications on it
const wantKey = (w: Want, blade?: string) =>
  (w.optic ? `${w.model}+scope${w.optic}` : "") + (w.blade ? `${w.model}+${w.blade.name}x${w.blade.scale}` : w.model) + (blade && w.name?.startsWith("saber-") ? `~${blade}` : "") +
  (w.fits ?? []).map((x) => `+${x.model}@${x.side}${x.z.toFixed(3)}${x.tint}`).join("");
// The geometry of things held, worn or looked at (gear.ts Want), loaded and composed: null until its files are in. `blade_`: a saber's colour
export function useWantGeometry(wants: Want[], blade_?: string): (w: Want) => THREE.BufferGeometry | null {
  // (one set of hooks per kind of model, in its own palette)
  const toneOf = (look: KitLook) => { const n = toneNameOf(look); return n ? TONES[n] : undefined; };
  // A saber with a blade shape of its own is two files: the hilt and the blade
  // (a gun of the weapon kit is no file of its own: it is made from the guns' shelf, interiors/weapons.ts)
  const urlsOf = (w: Want) => (w.model.startsWith("kit:") ? [] : [`/assets/${w.model}.glb`, ...(w.blade ? [`/assets/${w.blade.model}.glb`] : [])]);
  const loaded = Object.fromEntries((["armour", "kit", "medical", "prosthetic", "weapon", "worn", "plain"] as KitLook[]).map((look) => [look, useModels(wants.filter((w) => w.look === look).flatMap(urlsOf), "centre", toneOf(look))]));
  const modFiles = useModels([...new Set(wants.flatMap((w) => w.fits ?? []).map((x) => `/assets/${assetPath(x.model)}.glb`))], "centre", TONES.weapon);
  const bare = (w: Want): THREE.BufferGeometry | null => {
    if (w.model.startsWith("kit:")) {
      const parts = gunParts();
      if (!parts) return null;
      const key = `gun:${w.model}:${w.optic ?? 0}`;
      let gun = COMPOSED.get(key);
      if (!gun) { gun = gunGeometry(parts, w.model.slice(4), w.optic) ?? undefined; if (gun) COMPOSED.set(key, gun); }
      return gun ?? null;
    }
    const files = loaded[w.look];
    const hilt = files[`/assets/${w.model}.glb`];
    if (!hilt) return null;
    let made: THREE.BufferGeometry | null | undefined = hilt;
    if (w.blade) {
      const blade = files[`/assets/${w.blade.model}.glb`];
      if (!blade) return null;
      const key = `${w.look}|${w.model}|${w.blade.model}|${w.blade.scale}`;
      made = COMPOSED.get(key);
      if (!made) { made = composeSaber(hilt, w.name!, blade, w.blade.name, w.blade.scale); COMPOSED.set(key, made); }
    }
    // A saber's blade takes its wielder's colour (a Jedi's, a Sith's, the character's own)
    if (blade_ && w.slot === "weapon" && w.name?.startsWith("saber-")) {
      const key = `tint:${blade_}|${w.look}|${w.model}|${w.blade?.model ?? ""}|${w.blade?.scale ?? 1}`;
      let tinted = COMPOSED.get(key);
      if (!tinted) { tinted = tintGlow(made, blade_); COMPOSED.set(key, tinted); }
      made = tinted;
    }
    // ... and a soft halo (a paler, wider haze round each blade)
    if (w.slot === "weapon" && w.name?.startsWith("saber-")) {
      const key = `halo:${blade_ ?? ""}|${w.look}|${w.model}|${w.blade?.model ?? ""}|${w.blade?.scale ?? 1}`;
      let haloed = COMPOSED.get(key);
      if (!haloed) { haloed = withHalo(made); COMPOSED.set(key, haloed); }
      made = haloed;
    }
    return made;
  };
  // (the modifications fitted in it, once their models are in)
  return (w: Want): THREE.BufferGeometry | null => {
    const made = bare(w);
    if (!made || !w.fits?.length) return made;
    const fits = w.fits.map((fit) => ({ fit, geometry: modFiles[`/assets/${assetPath(fit.model)}.glb`] }));
    if (!fits.every((x) => x.geometry)) return null;
    const key = `fits:${wantKey(w, blade_)}`;
    let done = COMPOSED.get(key);
    if (!done) { done = withFits(made, fits as { fit: Fit; geometry: THREE.BufferGeometry }[]); COMPOSED.set(key, done); }
    return done;
  };
}

// What a person in the scene is doing (interiors/skeleton.ts Motion), for the figures inside it: a ref the scene writes each frame
export const MotionContext = createContext<{ current: Motion } | null>(null);
// How high the ground is at a point of the scene (in the world), for the feet of the figures on it: `stepped` at the tread a foot is on, else as a body goes up it
export const GroundContext = createContext<{ current: GroundAt | null } | null>(null);

// `fighting`: drawn in a fight (a droideka stays unfolded); `riding`: sitting on a mount (the legs keep still)
// `seat`: a ref the map keeps for a person at a table (interiors/limbs.ts SeatState): sitting down, standing up, what the arms do
// `wield`: what to put in the hand whatever the outfit has (a fight's saber). How the figure moves (crouched, aiming, firing, swinging) is
// what the nearest MotionContext above it says
// `crew`: in a seat of a craft (CraftCrew): seated there, its hands on the controls or a gun, nothing in them
// (`ridden`: a mount with a rider on its back, whose group is turned at its own rates by whoever moves it: its body keeps to the group, so that the rider does)
// The party's own gun as its figure holds it (2026-12-03: the first-person view draws it when the sights are up: interiors/ViewRig.tsx ViewModel): its
// model, how big, where the eye looks along it, and whether it is a pistol (held out) or a long gun (at the cheek)
export const PARTY_GUN: { current: { geometry: THREE.BufferGeometry; scale: number; eye?: V3; pistol: boolean } | null } = { current: null };
// (for scripts: the gun the first-person view draws)
if (typeof window !== "undefined") (window as unknown as { __partyGun?: unknown }).__partyGun = PARTY_GUN;

export function Figure({ kind, ring, name = "", large, marker, species, role, creature, size, player, gear, modules, fighting, riding, ridden, seat, unarmed: bare, wield, kit: kitAsked, crew }: { kind: string; ring: string; name?: string; large?: boolean; marker?: boolean; species?: string; role?: string; creature?: string; size?: string; player?: boolean; gear?: Gear; modules?: string[]; fighting?: boolean; riding?: boolean; ridden?: boolean; seat?: { current: SeatState }; unarmed?: boolean; wield?: Outfit["hand"] | "fists"; kit?: SaberKit; crew?: CrewSeat }) {
  const unarmed = bare || !!crew;
  const ringMesh = useRef<THREE.Mesh>(null);
  const looks = useSpecies();
  const party = usePartyLook();
  // (people are drawn from the sculpted body once it is loaded: interiors/body.ts; this renders again then)
  useBodyParts();
  useCreatureParts();
  useFaceParts();
  useHairParts();
  useGunParts();
  useSpeciesParts();
  useArmourParts();
  const me = player ?? kind === "player";
  // (a monster or a creature turns at its own rates, leading with its head: turnOf)
  const turn = useMemo(() => { const t = me ? undefined : turnOf(kind, name, creature, size); return t && ridden ? { ...t, exact: true } : t; }, [me, kind, name, creature, size, ridden]);
  const base = figureSpec(kind, name, { role, creature, species, size, looks, party: me ? party : undefined, player: me, gear, unarmed, wield, kit: kitAsked });
  // (how this person carries themselves: their stride, sway, slump and fidgets come from who they are: interiors/limbs.ts personaOf)
  const persona = useMemo(() => personaOf(hue((me ? party?.name : name) || name || kind)), [me, party?.name, name, kind]);
  // What a person holds, wears and carries is loaded and baked into the body once it is all in; until then the code's own weapon is in the hand
  const wants = base.wants ?? [];
  const geometryOfWant = useWantGeometry(wants, base.blade);
  // A droid's customizations (the items fitted to it) are models of the catalogue, loaded and fixed to its body
  const moduleFiles = (modules ?? []).map((n) => { const ref = itemRef(n); const path = ref && !ref.model.includes(":") ? assetPath(ref.model) : undefined; return path && ref ? { name: ref.model, url: `/assets/${path}.glb` } : undefined; }).filter((m): m is { name: string; url: string } => !!m);
  const moduleGeo = useModels(moduleFiles.map((m) => m.url), "centre");
  const modulesReady = moduleFiles.length > 0 && moduleFiles.every((m) => moduleGeo[m.url]);
  const ready = wants.length > 0 && wants.every((w) => geometryOfWant(w));
  // (the party's gun, for its first-person view)
  const partyGun = me && ready ? wants.find((w) => w.slot === "weapon") : undefined;
  const partyGunGeo = partyGun ? geometryOfWant(partyGun) : null;
  useEffect(() => {
    if (!me) return;
    const hand = base.hold;
    PARTY_GUN.current = partyGun && partyGunGeo && (hand === "rifle" || hand === "pistol") ? { geometry: partyGunGeo, scale: partyGun.scale, eye: partyGun.eye, pistol: hand === "pistol" } : null;
  }, [me, partyGun, partyGunGeo, base.hold]);
  const spec = ready
    ? figureSpec(kind, name, { role, creature, species, size, looks, party: me ? party : undefined, player: me, gear, unarmed, wield, kit: kitAsked, attach: wants.map((w) => ({ id: wantKey(w, base.blade), slot: w.slot, scale: w.scale, grip: w.grip, offHand: w.offHand, muzzle: w.muzzle, eye: w.eye, name: w.name, geometry: geometryOfWant(w)! })) })
    : modulesReady
      ? figureSpec(kind, name, { role, creature, species, size, looks, modules: moduleFiles.map((m) => ({ name: m.name, geometry: moduleGeo[m.url]! })) })
      : base;
  return (
    <group scale={spec.scale ?? (large ? 1.5 : 1)}>
      {/* a rider's ring is the mount's (a droid's is its size's footprint, whatever it is scaled to) */}
      {!riding && !crew && ring !== "none" && (
        <mesh ref={ringMesh} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} scale={spec.scale ? (spec.foot ?? 1) / spec.scale : 1}>
          <ringGeometry args={[0.34, 0.44, 24]} />
          <meshBasicMaterial color={ring} />
        </mesh>
      )}
      {spec.form === "droideka" ? <Droideka id={spec.key} build={spec.build} deployed={fighting} fit={spec.scale} /> : <Mover id={spec.key} build={spec.build} fit={spec.scale} camber={spec.camber} gait={riding ? "ride" : spec.gait} wave={riding ? undefined : spec.wave} ball={spec.ball} wheel={spec.wheel} fur={spec.fur} seat={seat} ring={ringMesh} hold={crew ? "none" : base.hold} saber={base.saber} kit={base.kit} fists={base.fists} fighting={fighting} crew={crew} persona={persona} turn={riding || crew ? undefined : turn} />}
      {marker && (
        <mesh position={[0, Math.max(1.55, spec.height + 0.3), 0]}>
          <octahedronGeometry args={[0.12]} />
          <meshBasicMaterial color="#facc15" />
        </mesh>
      )}
    </group>
  );
}

// ---------------------------------------------------------------------------------------------
// Curved pieces for a round room's ring (2026-11-06, the user: "curved shelving matching the room radius around the edge"): a shelf, rack, cabinet or
// counter that stands on the ring of squares inside a round or oval room's curve (shared/logic findSpot) is drawn as an arc of the curve over the
// angle its squares take up, instead of the straight piece: a back panel on the curve, three shelves (a counter: a solid front and a top), end panels.
// Drawn in the room's frame (its north-west corner at the origin); an oval room's ellipse is the unit circle scaled to its two half widths.
export const curvedKind = (name: string): "shelf" | "counter" | undefined =>
  /counter|bar\b|desk/i.test(name) ? "counter" : /shelf|shelving|rack|cabinet|bookcase|curio|bin|bolts/i.test(name) ? "shelf" : undefined;
// The angles the piece spans about the room's middle (radians, about +y from +x toward +z), or none when it is not on the ring
export function ringSpan(a: { x: number; y: number; w: number; h: number }, width: number, height: number): [number, number] | undefined {
  const cx = width / 2;
  const cz = height / 2;
  const corners = [[a.x, a.y], [a.x + a.w, a.y], [a.x, a.y + a.h], [a.x + a.w, a.y + a.h]].map(([x, z]) => Math.atan2(z - cz, x - cx));
  const mid = Math.atan2(a.y + a.h / 2 - cz, a.x + a.w / 2 - cx);
  const rel = corners.map((t) => Math.atan2(Math.sin(t - mid), Math.cos(t - mid)));
  const lo = Math.min(...rel);
  const hi = Math.max(...rel);
  if (hi - lo > Math.PI * 0.9) return undefined;
  return [mid + lo, mid + hi];
}
