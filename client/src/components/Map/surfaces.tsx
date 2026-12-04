// The textures of the 3D map's surfaces (2026-10-24): Poly Haven sets (CC0, public/textures, see CREDITS.md) for the stone of caves,
// rocks and stone walls, the bark of trees and logs, the leaves of canopies and fronds, and the walls of rooms. Each is lit by its
// normal map and shifted by its height map (offset parallax, as the ground is). A material is made once and shared. Its maps are put
// in when they load: until then a surface is drawn in its vertex colour alone, and the placeholders are flat, so nothing is black.
// This module is shared by models.tsx and siteAssets.tsx, so it imports neither.
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import * as THREE from "three";
import type { V3 } from "./models";
import { shaderPatch } from "./babylon";

export const NORMAL_SCALE = new THREE.Vector2(1.3, 1.3); // how steep the normal maps read (as the ground's)
export const WALL_TILE = 2; // squares of wall in one repeat of a wall texture

// Texture coordinates for a mesh that has none: each triangle is projected along the axis its normal points most along (a box
// mapping), in model units times `grain`. The triangles are unjoined, so the seams between faces show as breaks in a pattern.
// `origin` is where the geometry's own zero stands in its building (a room's corner, a box's middle): the pattern is laid out in the
// building's frame, so that two walls in one plane draw the same pixels and cannot be told apart where their faces fight
export function boxUV(source: THREE.BufferGeometry, grain: number, origin: V3 = [0, 0, 0]): THREE.BufferGeometry {
  const geo = source.index ? source.toNonIndexed() : source.clone();
  const p = geo.attributes.position as THREE.BufferAttribute;
  const n = geo.attributes.normal as THREE.BufferAttribute;
  const uv = new Float32Array(p.count * 2);
  for (let t = 0; t < p.count; t += 3) {
    let nx = 0, ny = 0, nz = 0;
    for (let k = 0; k < 3; k++) {
      nx += n.getX(t + k);
      ny += n.getY(t + k);
      nz += n.getZ(t + k);
    }
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    for (let k = 0; k < 3; k++) {
      const i = t + k;
      const [x, y, z] = [p.getX(i) + origin[0], p.getY(i) + origin[1], p.getZ(i) + origin[2]];
      const [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y];
      uv[i * 2] = u * grain;
      uv[i * 2 + 1] = v * grain;
    }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geo;
}

// Offset parallax for a Phong material: the height at a point (0.5 is level) moves the maps toward the viewer. The height map is
// passed as a uniform object, so that it can be filled in when it loads.
export function parallaxShader(shader: THREE.WebGLProgramParametersWithUniforms, heightMap: { value: THREE.Texture | null }, parallax: number) {
  shader.uniforms.heightMap = heightMap;
  shader.uniforms.parallax = { value: parallax };
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vWorld;")
    .replace("#include <project_vertex>", "#include <project_vertex>\n  vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform sampler2D heightMap;\nuniform float parallax;\nvarying vec3 vWorld;")
    .replace("#include <map_fragment>", `
  // Offset parallax: the height here (0.5 is level) moves the texture toward the viewer
  vec3 toEye = normalize( cameraPosition - vWorld );
  vec2 shift = - toEye.xz / max( toEye.y, 0.2 ) * ( texture2D( heightMap, vMapUv ).r - 0.5 ) * parallax;
  vec4 sampledDiffuseColor = texture2D( map, vMapUv + shift );
  diffuseColor *= sampledDiffuseColor;`)
    .replace("#include <normal_fragment_maps>", `
  vec3 mapN = texture2D( normalMap, vNormalMapUv + shift ).xyz * 2.0 - 1.0;
  mapN.xy *= normalScale;
  normal = normalize( tbn * mapN );`);
}

// The ground's version of the same, with its height map at hand
export function groundShader(shader: THREE.WebGLProgramParametersWithUniforms, heightMap: THREE.Texture, parallax: number) {
  parallaxShader(shader, { value: heightMap }, parallax);
}

// The mean colour of a photograph as the ground shader sees it (stored values, not light): the shader takes the picture divided by this as the pattern
export function meanOf(image: CanvasImageSource): [number, number, number] {
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(image, 0, 0, 1, 1);
    const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
    return [Math.max(0.05, r / 255), Math.max(0.05, gr / 255), Math.max(0.05, b / 255)];
  } catch {
    return [0.5, 0.5, 0.5];
  }
}

const loader = new THREE.TextureLoader();
const flat = (rgb: [number, number, number], alpha = 255) => {
  const t = new THREE.DataTexture(new Uint8Array([...rgb, alpha]), 1, 1);
  t.needsUpdate = true;
  return t;
};
// One map of a set; a map that does not load stays flat (the surface stays as it was)
function loadMap(url: string, colour: boolean): Promise<THREE.Texture | null> {
  return new Promise((done) => {
    loader.load(
      url,
      (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        if (colour) t.colorSpace = THREE.SRGBColorSpace;
        done(t);
      },
      undefined,
      () => done(null),
    );
  });
}

export interface SurfaceOptions {
  vertexColors?: boolean; // the colours of the vertices multiply the photograph (a model's parts, a room's walls)
  tint?: string; // else the photograph as it is
  lift?: number; // brightens the photograph (a dark one, such as leaf litter, reads as a plant's green)
  parallax: number; // how far the height map shifts the maps (in repeats; see parallaxShader)
  shininess?: number;
  specular?: string;
  side?: THREE.Side;
  // How steep the normal map reads (default NORMAL_SCALE's)
  normalScale?: number;
  // The set's `diffuse-cutout.webp` in place of its diffuse.jpg: a photograph with an alpha channel, drawn with the clear parts cut out
  // (leaves with gaps between them; seen from both sides, shadows cut the same). The material is alpha-tested at this level.
  cutout?: number;
  // A picture of its own (in the folder, set "" for the folder itself) in place of the set's diffuse map, and no normal or height map
  picture?: string;
  // (a cut-out picture that is mostly clear, a face's markings: nothing is drawn until it is in, where the plain white stand-in would cover the whole part)
  clear?: boolean;
  // (drawn a hair in front of what it lies on, in the same place: a decal)
  decal?: boolean;
}
const SURFACES = new Map<string, THREE.MeshPhongMaterial>();
// A surface's material, with the copies of it that wait for its maps
export type SurfaceMaterial = THREE.MeshPhongMaterial & { followers?: Set<THREE.Material> };
// The material of a texture set (public/textures/<folder>/<set>): shared by everyone asking for the same one
export function surfaceMaterial(folder: string, set: string, o: SurfaceOptions): THREE.MeshPhongMaterial {
  const key = [folder, set, o.vertexColors ? "v" : "", o.tint ?? "", o.lift ?? 1, o.parallax, o.shininess ?? 8, o.specular ?? "", o.side ?? 0, o.normalScale ?? "", o.cutout ?? "", o.picture ?? "", o.clear ? "c" : "", o.decal ? "d" : ""].join("|");
  const have = SURFACES.get(key);
  if (have) return have;
  const height = { value: flat([128, 128, 128]) as THREE.Texture | null };
  const m = new THREE.MeshPhongMaterial({
    vertexColors: o.vertexColors ?? false,
    color: new THREE.Color(o.tint ?? "#ffffff").multiplyScalar(o.lift ?? 1),
    map: flat([255, 255, 255], o.clear ? 0 : 255),
    normalMap: flat([128, 128, 255]),
    normalScale: o.normalScale !== undefined ? new THREE.Vector2(o.normalScale, o.normalScale) : NORMAL_SCALE,
    specular: new THREE.Color(o.specular ?? "#202020"),
    shininess: o.shininess ?? 8,
    side: o.cutout ? THREE.DoubleSide : (o.side ?? THREE.FrontSide),
    alphaTest: o.cutout ?? 0,
    ...(o.decal ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
  });
  m.onBeforeCompile = (shader) => parallaxShader(shader, height, o.parallax);
  m.customProgramCacheKey = () => `surface:${o.parallax}`;
  shaderPatch(m, { kind: "parallax", height, parallax: o.parallax });
  // Copies made of it before its maps came (a moving figure's limb materials, interiors/limbs.ts) are given them too (kept off
  // `userData`, which a copy clones)
  (m as SurfaceMaterial).followers = new Set();
  // The maps come in a browser only: the tests import this module without a document, and there the surfaces stay flat
  if (typeof document !== "undefined") {
    const base = `/textures/${folder}/${set}`;
    const none = Promise.resolve(null);
    // (a cut-out set may have a Megascans one beside it, `diffuse-cutout-megascans.webp` (tools/blender/build-megascans-trees.py, git-ignored: the Fab Standard License):
    // that is used where it is there)
    const cutout = o.cutout && !o.picture ? loadMap(`${base}/diffuse-cutout-megascans.webp`, true).then((t) => t ?? loadMap(`${base}/diffuse-cutout.webp`, true)) : null;
    // (2026-11-12, the user: the plain walls did not match the rough stone: a wall set may have a Megascans one beside it, `diffuse-megascans.jpg`, `normal-megascans.jpg`, `height-megascans.jpg`
    // (the 1K maps of the Megascans Plaster Wall and Hewn Sandstone Wall, tools/refs/megascans, git-ignored: the Fab Standard License), used where it is there)
    const pick = (name: string, colour: boolean) => (folder === "wall" && !o.picture ? loadMap(`${base}/${name}-megascans.jpg`, colour).then((t) => t ?? loadMap(`${base}/${name}.jpg`, colour)) : loadMap(`${base}/${name}.jpg`, colour));
    Promise.all([cutout ?? (o.picture ? loadMap(`/textures/${folder}/${o.picture}`, true) : pick("diffuse", true)), o.picture ? none : pick("normal", false), o.picture ? none : pick("height", false)]).then(([d, n, h]) => {
      for (const target of [m, ...((m as SurfaceMaterial).followers as Set<THREE.MeshPhongMaterial>)]) {
        if (d) target.map = d;
        if (n) target.normalMap = n;
        target.needsUpdate = true;
      }
      if (h) height.value = h;
    });
  }
  SURFACES.set(key, m);
  return m;
}

// The walls of rooms: which set a room's plain walls get, by its pack style (`packOf`), else by its world (sandstone on the desert,
// plaster elsewhere). `wallSet` is pure; the sets are the Poly Haven wall sets in public/textures/wall.
export type WallSet = "painted_plaster_wall" | "brick_wall_001" | "concrete_wall_003" | "corrugated_iron_02" | "rusty_metal_02" | "sandstone_blocks_05" | "brown_planks_03";
// The walls of a tree or stilt village's huts, inside and out (2026-11-11, the user: the interiors to match): the planks photograph, a set of public/textures/wood
export const TIMBER_SET: WallSet = "brown_planks_03";
export function wallSet(pack: string | undefined, biome: string): WallSet {
  // (a ship's plain bulkheads: clean concrete-grey plating, rusted for the freighters and the underworld's)
  if (pack?.startsWith("ship_")) return pack === "ship_civilian" || pack === "ship_criminal" ? "rusty_metal_02" : "concrete_wall_003";
  switch (pack) {
    case "industrial": return "corrugated_iron_02";
    case "hull": return "rusty_metal_02";
    case "criminal": return "brick_wall_001";
    case "station":
    case "military": return "concrete_wall_003";
    default: return biome === "desert" ? "sandstone_blocks_05" : "painted_plaster_wall";
  }
}
// A wall's material: the photograph in the room's wall colour (lightened toward white so the photograph shows), or the kit's own colours
export function wallMaterial(set: WallSet, o: { tint?: string; vertexColors?: boolean } = {}): THREE.MeshPhongMaterial {
  const tint = o.tint ? new THREE.Color(o.tint).lerp(new THREE.Color("#ffffff"), 0.5).getStyle() : undefined;
  return surfaceMaterial(set === TIMBER_SET ? "wood" : "wall", set, { vertexColors: o.vertexColors, tint, lift: 1.5, parallax: 0.03 });
}
// A plain wall's box, with texture coordinates in squares
// Where the room being drawn stands in its building (set by the building's scene), for the wall textures' frame
export const WallOrigin = createContext<V3>([0, 0, 0]);
export const WallAnchor = ({ at, children }: { at: V3; children: ReactNode }) => <WallOrigin.Provider value={at}>{children}</WallOrigin.Provider>;
export function WallGeometry({ size, at = [0, 0, 0] }: { size: V3; at?: V3 }) {
  const room = useContext(WallOrigin);
  const origin: V3 = [room[0] + at[0], room[1] + at[1], room[2] + at[2]];
  const geo = useMemo(() => boxUV(new THREE.BoxGeometry(...size), 1 / WALL_TILE, origin), [size.join(","), origin.join(",")]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <primitive attach="geometry" object={geo} />;
}
export function WallMaterial({ set, tint }: { set: WallSet; tint: string }) {
  return <primitive attach="material" object={wallMaterial(set, { tint })} />;
}

// The finishes that are drawn with a texture (models.tsx MATERIALS): the stone of rock, the bark of trees and logs, the leaves of
// canopies and fronds. Their texture coordinates are box-projected at this many repeats per model unit.
export const SURFACE_GRAIN: Record<string, number> = { stone: 1, bark: 1.5, leaf: 0.9, skin: 3, face: 5, fabric: 4, leather: 3, plate: 2, shell: 5, scales: 3.5, hair: 4, fur: 3, droid: 1.6, cyber: 2.5, weave: 3, mesh: 3 };
