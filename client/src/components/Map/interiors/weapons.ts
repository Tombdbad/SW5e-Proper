// Weapons as things (2026-10-19, the interiors overhaul). One catalogue serves the rack in an armsmith's
// shop and the hand of a guard: a weapon is known by its kind, drawn in detail where it hangs (a
// model from the Kenney Blaster Kit, under client/public/assets/kenney-blaster, for blasters; built in
// code for the rest) and in a few dozen triangles where someone holds it. Pure: nothing here draws
// (tests/interiors/weapons.test.ts); `StockDraw.tsx` does.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Kit } from "../models";
import kitJson from "@shared/art/weaponKit.json";
import { KITBASH } from "./kitbash";
import type { CreatureParts } from "./body";

export type Kind =
  | "pistol" | "carbine" | "rifle" | "heavy" | "launcher" | "bow"
  | "dagger" | "sword" | "axe" | "mace" | "spear" | "staff" | "whip" | "shield"
  | "saber" | "dualsaber" | "thrown" | "other";

// The first rule that matches the name decides; the weapon's class (as the data gives it) is the fallback
const RULES: [RegExp, Kind][] = [
  [/saberstaff|doublesaber|double-?blade|lightstaff|saber ?staff|doubleshoto|splitsaber|splitshoto|pikesaber|lightsaber pike|sunsaber/i, "dualsaber"],
  [/saber|lightfoil|lightkatana|lightnodachi|lightblade|lightcutlass|lightdagger|lightaxe|lightfist|lightclub|lightbaton|light(?:glaive|ring)|phase knife|wristsaber|sabermace|saberspear|sicklesaber|shoto|brightsaber|bustersaber|warsaber|claymoresaber/i, "saber"],
  [/launcher|mortar|cannon|chaingun|heavy repeater|disruptor sniper|anti-materiel|assault/i, "heavy"],
  [/grenade|mine|bolas|dart|chakram|net\b|atlatl/i, "thrown"],
  [/bow|slingshot|crossbow|bolt-thrower/i, "bow"],
  [/pistol|hold-out|wristblaster|needler|hand blaster|hand cannon|hand bkg|wrist launcher|scattergun/i, "pistol"],
  [/carbine|shotgun|switch/i, "carbine"],
  [/rifle|blaster|bkg|sniper|iws|radrifle|bo-rifle/i, "rifle"],
  [/shield/i, "shield"],
  [/whip|chained|flail/i, "whip"],
  [/dagger|knife|vibroknife|shiv|hidden blade|disguised blade|techblade|claw|knuckler|rapier|cutter/i, "dagger"],
  [/axe|hatchet|voulge|buster|battleaxe/i, "axe"],
  [/mace|hammer|club|baton|prod|gauntlet|shocker|stun/i, "mace"],
  [/spear|lance|pike|glaive|mancatcher|naginata/i, "spear"],
  [/staff|echostaff|techstaff/i, "staff"],
  [/sword|blade|sabre|cutlass|katana|claymore|nodachi|diresword|vibro/i, "sword"],
];
const BY_CLASS: Record<string, Kind> = { SimpleBlaster: "pistol", MartialBlaster: "rifle", ExoticBlaster: "rifle", SimpleVibroweapon: "sword", MartialVibroweapon: "sword", ExoticVibroweapon: "sword", SimpleLightweapon: "saber", MartialLightweapon: "saber", ExoticLightweapon: "saber" };

export function kindOfWeapon(name: string, classification = ""): Kind {
  for (const [pattern, kind] of RULES) if (pattern.test(name)) return kind;
  return BY_CLASS[classification] ?? "other";
}

// How long each kind is when it hangs, in squares (a square is a little under two metres)
export const LENGTH: Record<Kind, number> = {
  pistol: 0.26, carbine: 0.42, rifle: 0.58, heavy: 0.8, launcher: 0.8, bow: 0.7,
  dagger: 0.2, sword: 0.5, axe: 0.55, mace: 0.45, spear: 0.95, staff: 0.95, whip: 0.4, shield: 0.45,
  saber: 0.28, dualsaber: 0.7, thrown: 0.1, other: 0.3,
};

// The blasters of the Blaster Kit, by length (units of the kit; see tools/convert-assets.mjs), one file for each
// design. A hung weapon takes the design its name picks, scaled to LENGTH of its kind.
export const BLASTER_FILES: Record<"pistol" | "carbine" | "rifle" | "heavy", { file: string; length: number }[]> = {
  pistol: [{ file: "blaster-b", length: 0.42 }, { file: "blaster-c", length: 0.48 }, { file: "blaster-k", length: 0.46 }, { file: "blaster-o", length: 0.48 }, { file: "blaster-i", length: 0.52 }],
  carbine: [{ file: "blaster-h", length: 0.65 }, { file: "blaster-j", length: 0.61 }, { file: "blaster-l", length: 0.55 }, { file: "blaster-m", length: 0.62 }, { file: "blaster-n", length: 0.64 }, { file: "blaster-q", length: 0.71 }, { file: "blaster-r", length: 0.68 }],
  rifle: [{ file: "blaster-a", length: 0.8 }, { file: "blaster-g", length: 0.79 }, { file: "blaster-p", length: 0.86 }, { file: "blaster-d", length: 0.91 }],
  heavy: [{ file: "blaster-f", length: 1.31 }, { file: "blaster-e", length: 1.39 }],
};
export const KENNEY_BLASTER = "/assets/kenney-blaster";

// The blades, hafted weapons and launcher the Blaster Kit lacks, built from pieces of the other kits (kitbash.ts), one design for each kind
// and, for the heavy weapons, a launcher beside the blasters. Lengths are the files' own (tests/interiors/assets.test.ts holds them to it).
export const MELEE_FILES: Partial<Record<Kind, { file: string; length: number }>> = {
  dagger: { file: "vibro-dagger", length: 0.21 },
  sword: { file: "vibro-blade", length: 0.54 },
  axe: { file: "vibro-axe", length: 0.54 },
  mace: { file: "vibro-mace", length: 0.56 },
  spear: { file: "vibro-pike", length: 1.02 },
  staff: { file: "electrostaff", length: 0.99 },
};
export const LAUNCHER_FILE = { file: "launcher", length: 0.74 };
// How big a thrown weapon is in the hand and in the air (metres, its longest side; 2026-11-30, the user: "The scale of the bolas is too small"): the
// catalogue's models are made at the size of an item on a shelf, a bolas a hand across; used, its cords span most of a metre, a net is a bundle, a
// chakram a hand-span and more, a dart a finger's length, a grenade a fist
export const THROWN_SIZE: Record<string, number> = { bolas: 0.7, net: 0.4, chakram: 0.26, vibrodart: 0.24, "grenade-fragmentation": 0.12 };

// ---- The hand-held weapons built whole (2026-11-05 the blasters; 2026-12-07 every gun, blade and hafted weapon, each its own: the user, "the hand held
// weapons all look very similar ... so they have distinct appearance"; tools/blender/build-weapons.py) -------------------------------------------------
// Each design is one connected model with the sockets a hand and a scope need, in the frame of its own box (the origin its middle, z the way it points):
//   grip      where the right hand closes: the middle of a pistol grip, a blade's handle, a haft where the hand takes it
//   off_hand  where the left hand closes on a two-handed weapon (under a gun's handguard, lower on a haft); a one-handed one's is its grip
//   muzzle    the front of a gun's barrel;   rail   the top of its receiver, where a scope's mount sits;   eye   where the eye looks along it
//   tip       a blade's point, the end of a head
// A scope is a model of its own that sits on the rail (its `mount` socket on the gun's `rail`).
export interface KitModel {
  sockets: Record<string, V3>;
  box: number[];
  tris: number;
  zoom?: number;
  // The family it is painted as (PAINT), its size (how large it is drawn: PER_METRE) and the zoom of the scope it always carries
  family?: string;
  size?: "pistol" | "carbine" | "rifle" | "heavy" | "sniper" | "melee";
  optic?: number;
}
type V3 = [number, number, number];
export const KIT = kitJson as unknown as Record<string, KitModel>;
// The design each weapon of the books is drawn as, by its name in the rules data (lower case). Several names share a design only where the books
// give more names than the kit has shapes of that family and size.
const DESIGN_PAIRS: [string, string][] = [
  // blasters
  ["hold-out", "blaster_holdout"], ["wristblaster", "blaster_holdout"], ["light pistol", "blaster_light"], ["hand blaster", "blaster_light"], ["wristrifle", "blaster_light"],
  ["blaster pistol", "blaster_pistol"], ["heavy pistol", "blaster_heavy_pistol"], ["hand bkg", "blaster_heavy_pistol"], ["blaster carbine", "blaster_carbine"],
  ["heavy carbine", "blaster_heavy_carbine"], ["carbine rifle", "blaster_heavy_carbine"], ["blaster rifle", "blaster_rifle"], ["heavy blaster rifle", "blaster_heavy_rifle"],
  ["affixed rifle", "blaster_heavy_rifle"], ["marksman blaster", "blaster_marksman"], ["iws", "blaster_iws"], ["bo-rifle", "blaster_borifle"], ["sentry gun", "blaster_sentry"],
  ["blaster cannon", "blaster_cannon"], ["shoulder cannon", "blaster_shoulder"], ["shoulder blaster", "blaster_shoulder"], ["light repeater", "repeater_light"],
  ["subrepeater", "repeater_light"], ["repeating blaster", "repeater"], ["bkg", "repeater"], ["heavy repeater", "repeater_heavy"], ["assault cannon", "repeater_heavy"],
  ["rotary cannon", "repeater_rotary"], ["sniper rifle", "sniper"], ["anti-materiel blaster", "sniper"], ["scatter blaster", "scatter_blaster"],
  // the exotic blasters
  ["ion pistol", "ion_pistol"], ["ion carbine", "ion_carbine"], ["ion rifle", "ion_rifle"], ["ion cannon", "ion_cannon"],
  ["disruptor pistol", "disruptor_pistol"], ["disruptor carbine", "disruptor_carbine"], ["disruptor rifle", "disruptor_rifle"], ["disruptor sniper", "disruptor_sniper"],
  ["incinerator pistol", "incinerator_pistol"], ["incinerator carbine", "incinerator_carbine"], ["incinerator rifle", "incinerator_rifle"], ["incinerator sniper", "incinerator_sniper"],
  ["vapor projector", "vapor"], ["cryo pistol", "cryo_pistol"], ["cryo carbine", "cryo_carbine"], ["cryo rifle", "cryo_rifle"], ["cryo cannon", "cryo_cannon"],
  ["lightning pistol", "lightning_pistol"], ["lightning carbine", "lightning_carbine"], ["arc caster", "lightning_carbine"], ["lightning rifle", "lightning_rifle"], ["lightning cannon", "lightning_cannon"],
  ["sonic pistol", "sonic_pistol"], ["sonic carbine", "sonic_carbine"], ["sonic rifle", "sonic_rifle"], ["sonic cannon", "sonic_cannon"], ["radrifle", "radiation_rifle"], ["radiation cannon", "radiation_cannon"],
  ["shatter pistol", "shatter_pistol"], ["shatter rifle", "shatter_rifle"], ["shatter cannon", "shatter_cannon"],
  ["switch pistol", "switch_pistol"], ["switch carbine", "switch_carbine"], ["switch rifle", "switch_carbine"], ["switch sniper", "switch_sniper"], ["switch cannon", "switch_cannon"],
  ["beam rifle", "beam_rifle"], ["nightstinger rifle", "nightstinger"], ["stealth carbine", "stealth_carbine"], ["railgun", "railgun"], ["rocket rifle", "rocket_rifle"],
  ["needler", "needler"], ["tranquilizer rifle", "tranquilizer"],
  // slugthrowers and shotguns
  ["light slugpistol", "slug_pistol"], ["slugpistol", "slug_pistol"], ["heavy slugpistol", "slug_heavy_pistol"], ["revolver", "slug_revolver"], ["hand cannon", "slug_hand_cannon"],
  ["slugthrower", "slug_rifle"], ["hunting rifle", "slug_hunting"], ["cycler rifle", "slug_cycler"], ["anti-materiel rifle", "slug_antimateriel"], ["chaingun", "slug_chaingun"],
  ["smart pistol", "slug_smart_pistol"], ["smart cannon", "slug_smart_cannon"], ["shotgun", "shotgun"], ["heavy shotgun", "shotgun_heavy"], ["scattergun", "shotgun_sawn"],
  ["flechette cannon", "flechette_cannon"],
  // launchers
  ["grenade launcher", "launcher_grenade"], ["rocket launcher", "launcher_rocket"], ["torpedo launcher", "launcher_torpedo"], ["mortar launcher", "launcher_mortar"], ["wrist launcher", "launcher_wrist"],
].map(([name, design]) => [name, `gun_${design}`] as [string, string]).concat(([
  // blades
  ["vibroblade", "vibroblade"], ["vibrosword", "vibrosword"], ["warsword", "warsword"], ["diresword", "warsword"], ["vibroclaymore", "greatsword"], ["dire vibroblade", "greatsword"],
  ["vibrokatana", "katana"], ["vibronodachi", "nodachi"], ["vibrosabre", "sabre"], ["vibrocutlass", "cutlass"], ["vibrorapier", "rapier"], ["vibrostiletto", "stiletto"],
  ["disguised blade", "stiletto"], ["hooked vibroblade", "hooked"], ["jagged vibroblade", "jagged"], ["doublesword", "doublesword"], ["vibrodagger", "dagger"], ["vibroknife", "knife"],
  ["techblade", "techblade"], ["vibrocutter", "cutter"], ["disruptorshiv", "shiv"], ["wristblade", "wristblade"], ["hidden blade", "wristblade"], ["vibroclaw", "claw"],
  ["vibroknuckler", "knuckler"], ["stun gauntlet", "gauntlet"], ["vibrotonfa", "tonfa"], ["cesta", "cesta"], ["war hat", "warhat"],
  // clubs, axes and hafted weapons
  ["vibrobaton", "baton"], ["riot baton", "baton"], ["electrobaton", "shockbaton"], ["nervebaton", "shockbaton"], ["electroprod", "prod"], ["riot shocker", "prod"],
  ["vibromace", "mace"], ["vibrohammer", "hammer"], ["electrohammer", "electrohammer"], ["vibroaxe", "axe"], ["techaxe", "techaxe"], ["vibrobattleaxe", "battleaxe"],
  ["vibrobuster", "buster"], ["electrovoulge", "voulge"], ["vibrospear", "spear"], ["vibropike", "pike"], ["vibrolance", "lance"], ["vibroglaive", "glaive"],
  ["mancatcher", "mancatcher"], ["electrostaff", "electrostaff"], ["techstaff", "techstaff"], ["vibrostaff", "vibrostaff"], ["echostaff", "echostaff"],
] as [string, string][]).map(([name, design]) => [name, `melee_${design}`] as [string, string]));
export const DESIGN_OF: Record<string, string> = Object.fromEntries(DESIGN_PAIRS);
// A weapon the table does not name (a new one in the data) takes its family's design of its kind if it names a family, else the plain one of its kind
const FAMILY_WORDS = ["ion", "disruptor", "incinerator", "cryo", "lightning", "sonic", "radiation", "shatter", "switch", "slug"];
const SIZE_WORD: Partial<Record<Kind, string>> = { pistol: "pistol", carbine: "carbine", rifle: "rifle", heavy: "cannon" };
const BY_KIND: Partial<Record<Kind, string>> = {
  pistol: "gun_blaster_pistol", carbine: "gun_blaster_carbine", rifle: "gun_blaster_rifle", heavy: "gun_blaster_cannon", launcher: "gun_launcher_grenade",
  dagger: "melee_dagger", sword: "melee_vibroblade", axe: "melee_axe", mace: "melee_mace", spear: "melee_spear", staff: "melee_electrostaff",
};
// How large a design is drawn, in units of the figure for each metre of the model, by its size (a pistol larger than life, to be seen in a hand; the
// lengths the weapons were drawn at before, for the kit's designs of each size)
export const PER_METRE: Record<NonNullable<KitModel["size"]>, number> = { pistol: 1.25, carbine: 0.74, rifle: 0.73, heavy: 0.9, sniper: 0.65, melee: 0.556 };
// The design a weapon is drawn as when it is held (the same weapon is the same design each time), and its scale; none for a weapon with no design in the
// kit (a saber, a bow, a whip, a thrown weapon: those have models of their own)
export function kitWeaponOf(name: string, classification = ""): { design: string; kind: Kind; scale: number } | undefined {
  const kind = kindOfWeapon(name, classification);
  const family = FAMILY_WORDS.find((f) => new RegExp(`\\b${f}`, "i").test(name));
  const own = family && SIZE_WORD[kind] ? `gun_${family}_${SIZE_WORD[kind]}` : undefined;
  const design = DESIGN_OF[name.trim().toLowerCase()] ?? (own && KIT[own] ? own : BY_KIND[kind]);
  const size = design ? KIT[design]?.size : undefined;
  return design && size ? { design, kind, scale: PER_METRE[size] } : undefined;
}
// The colours of each family's regions (0 the frame or a blade's fittings, 1 polymer or a handle's wrap, 2 steel, 3 glow, 4 dark glass and slots, 5 the family's
// own colour, 6 wood), and how each region is drawn (assets.ts FINISH_OF_MARK: 2 glow, 5 gunmetal, 6 gunpoly: metal and polymer, both sides: the user, 2026-11-05).
// The build's previews are painted the same (build-weapons.py PREVIEW_PAINT).
export const PAINT: Record<string, string[]> = {
  blaster: ["#3b4149", "#1d2024", "#9aa5b1", "#ff5a36", "#0b1016", "#6b737d", "#5a3d26"],
  heavy: ["#4b5342", "#22251f", "#8d969c", "#ff7a2a", "#0d1210", "#c9a227", "#5a3d26"],
  sniper: ["#8b7d5e", "#3a3226", "#7f878f", "#ff3b3b", "#0b1016", "#5c5240", "#5a3d26"],
  ion: ["#d9dee4", "#2b3a52", "#aab6c2", "#6fb8ff", "#0c1a2a", "#3b7fd9", "#5a3d26"],
  disruptor: ["#1c1e21", "#2b2e31", "#5b636b", "#6cff3a", "#050806", "#2f7d24", "#5a3d26"],
  incinerator: ["#8a2b1d", "#1f1c1a", "#a59e96", "#ff8a1f", "#120a06", "#e0a526", "#5a3d26"],
  cryo: ["#dbe9ee", "#3a4b57", "#b4c3cc", "#93ecff", "#0f2430", "#3fb3d9", "#5a3d26"],
  lightning: ["#3b3448", "#1e1a26", "#b8763a", "#b48cff", "#0d0a14", "#6a4bc6", "#5a3d26"],
  sonic: ["#a8843a", "#3a2a1a", "#d0ad66", "#ffc14d", "#1a1208", "#7d5a22", "#5a3d26"],
  radiation: ["#3b3e36", "#22241f", "#8b9086", "#c4ff3a", "#0b0d08", "#d8c12c", "#5a3d26"],
  shatter: ["#cfcac0", "#4a4744", "#8c9096", "#e6ecff", "#1a1a1c", "#b0352a", "#5a3d26"],
  switch: ["#3c4a5e", "#22262c", "#a6b0bb", "#ff4fb0", "#0b0f16", "#f0a030", "#5a3d26"],
  slug: ["#2e3540", "#1f2226", "#8e969f", "#ffb347", "#0a0c10", "#b08d57", "#7a4e2a"],
  smart: ["#9aa3ad", "#2a2e33", "#c8d0d8", "#ff2f4f", "#0b0f16", "#e0e4e8", "#5a3d26"],
  pellets: ["#3f4540", "#1f2226", "#8e969f", "#ffb347", "#0a0c10", "#c46a2a", "#6e4526"],
  needle: ["#e3e8ec", "#2c3238", "#aab4bd", "#3fe0c0", "#0c1416", "#2bb3a0", "#5a3d26"],
  beam: ["#e8eaee", "#303540", "#b9c2cc", "#ff4d6d", "#12202e", "#c43a5a", "#5a3d26"],
  stealth: ["#16181b", "#1b1d20", "#2c3036", "#3a6a9a", "#08090b", "#24272b", "#5a3d26"],
  rail: ["#2f343b", "#1c1f23", "#c3cbd3", "#7cc8ff", "#0a0f14", "#4f6d8a", "#5a3d26"],
  launcher: ["#4b5536", "#23261d", "#8a8f86", "#ff9a3c", "#0d100a", "#d6b22a", "#5a3d26"],
  vapor: ["#5d6b5a", "#262a24", "#9aa39a", "#b6ff6a", "#0e140c", "#8fae3a", "#5a3d26"],
  borifle: ["#4a3a2c", "#2a211a", "#b08a52", "#c48bff", "#120d0a", "#7a5a3a", "#5a3d26"],
  vibro: ["#4a525c", "#22252a", "#c9d1d9", "#9fe8ff", "#0b0f14", "#4f7aa8", "#5a3d26"],
  heavyblade: ["#3a3f45", "#3a2a20", "#b5bdc5", "#ffb070", "#0b0f14", "#8a6a3a", "#4a3020"],
  ornate: ["#b08d3a", "#4a1f1f", "#d6dde4", "#9fe8ff", "#0b0f14", "#6a2a2a", "#4a3020"],
  electro: ["#3a3f47", "#1d2024", "#8a949e", "#7fd4ff", "#0a0e14", "#2f6fb0", "#4a3020"],
  riot: ["#1f2226", "#2a2d31", "#7a838c", "#e8f4ff", "#0a0c0e", "#e0b020", "#4a3020"],
  tech: ["#5b636d", "#26292e", "#aab4be", "#3fe8d0", "#0b1218", "#2a8f86", "#4a3020"],
  primitive: ["#6a5a40", "#4a3a2a", "#b0b5b8", "#ffd27a", "#0b0f14", "#8a6a40", "#8a6238"],
};
const FINISH = [5, 6, 5, 2, 5, 5, 6];
const paintOf = (family = "blaster"): Record<number, [string, number]> => Object.fromEntries((PAINT[family] ?? PAINT.blaster).map((hex, r) => [r, [hex, FINISH[r]]]));
const SCOPE_PAINT: Record<number, [string, number]> = { 0: ["#2b2f36", 6], 1: ["#4a525c", 5], 2: ["#8a949e", 5], 3: ["#ff3030", 2], 4: ["#16384f", 5] };
// The geometry of a weapon of the kit, painted as its family, with the scope of that zoom on a gun's rail (colours from the regions and the occlusion; `mark`
// says how each vertex is drawn). Null until the file is in
export function gunGeometry(parts: CreatureParts | null, design: string, zoom?: number): THREE.BufferGeometry | null {
  const gun = parts?.[design];
  if (!gun) return null;
  const out: THREE.BufferGeometry[] = [];
  const add = (piece: CreatureParts[string], paint: Record<number, [string, number]>, at: V3) => {
    for (const [region, g] of Object.entries(piece.part)) {
      const [hex, finish] = paint[Number(region)] ?? paint[0];
      const flat = g.index ? g.toNonIndexed() : g.clone();
      // (the file gives no normals: each triangle is flat, its corners take its own)
      flat.computeVertexNormals();
      const n = flat.attributes.position.count;
      const colour = new THREE.Color(hex);
      const color = new Float32Array(n * 3);
      const mark = new Float32Array(n * 2);
      const ao = flat.attributes.ao as THREE.BufferAttribute | undefined;
      for (let i = 0; i < n; i++) {
        const k = 0.55 + 0.45 * (ao ? ao.getX(i) : 1);
        color.set([colour.r * k, colour.g * k, colour.b * k], i * 3);
        mark.set([finish, 0], i * 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", flat.attributes.position.clone());
      geo.setAttribute("normal", flat.attributes.normal.clone());
      geo.setAttribute("color", new THREE.BufferAttribute(color, 3));
      geo.setAttribute("mark", new THREE.BufferAttribute(mark, 2));
      geo.translate(at[0], at[1], at[2]);
      out.push(geo);
    }
  };
  add(gun, paintOf(KIT[design]?.family), [0, 0, 0]);
  const size = zoom ? ([2, 3, 4, 6] as const).reduce((a, b) => (Math.abs(b - zoom) < Math.abs(a - zoom) ? b : a)) : 0;
  const scope = size ? parts?.[`scope_${size}x`] : undefined;
  const mount = size ? KIT[`scope_${size}x`]?.sockets.mount : undefined;
  const rail = KIT[design]?.sockets.rail;
  if (scope && mount && rail) add(scope, SCOPE_PAINT, [rail[0] - mount[0], rail[1] - mount[1], rail[2] - mount[2]]);
  const merged = out.length === 1 ? out[0] : mergeGeometries(out, false);
  merged?.computeBoundingBox();
  return merged;
}

// A small hash of the name (the same weapon is the same design each time)
const hashOf = (text: string) => Array.from(text).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);

export interface Hung {
  kind: Kind;
  // The model file (without ".glb"; the low detail is "<file>.lod"), the folder it is in, and the scale that sets it to its kind's length;
  // none where it is built in code
  file?: string;
  dir?: string;
  scale: number;
}
export function hungWeapon(name: string, classification = ""): Hung {
  const kind = kindOfWeapon(name, classification);
  if (kind === "heavy" && /launcher|mortar/i.test(name)) return { kind, file: LAUNCHER_FILE.file, dir: KITBASH, scale: LENGTH.heavy / LAUNCHER_FILE.length };
  const melee = MELEE_FILES[kind];
  if (melee) return { kind, file: melee.file, dir: KITBASH, scale: LENGTH[kind] / melee.length };
  const designs = kind === "pistol" || kind === "carbine" || kind === "rifle" || kind === "heavy" ? BLASTER_FILES[kind] : kind === "launcher" ? BLASTER_FILES.heavy : undefined;
  if (!designs) return { kind, scale: 1 };
  const d = designs[hashOf(name) % designs.length];
  return { kind, file: d.file, dir: KENNEY_BLASTER, scale: LENGTH[kind] / d.length };
}

// Built in code, lying along z and centred, `length` long: `detail` "hero" for where it hangs and "low" where it is held.
// Blasters have a model of their own where they hang, and these as the held ones (a few dozen triangles).
const STEEL = "#7b8794";
const DARK = "#2b2f36";
const GRIP = "#3a3530";
export function buildWeapon(k: Kit, kind: Kind, length: number, detail: "hero" | "low", blade = "#7fe3ff") {
  const L = length;
  const hero = detail === "hero";
  const seg = hero ? 10 : 5;
  switch (kind) {
    case "pistol":
    case "carbine":
    case "rifle":
    case "heavy":
    case "launcher": {
      const barrel = kind === "pistol" ? 0.5 : 0.62;
      k.box([L * 0.07, L * 0.12, L * 0.62], DARK, { at: [0, 0.02 * L, L * 0.08], round: hero ? 0.01 : 0, finish: "sheen" });
      k.rod([0, 0.02 * L, L * 0.2], [0, 0.02 * L, L * barrel * 0.95], L * 0.025, STEEL, { seg, finish: "sheen" });
      k.box([L * 0.06, L * 0.22, L * 0.1], GRIP, { at: [0, -L * 0.14, -L * 0.06], rot: [0.25, 0, 0] });
      if (kind !== "pistol") k.box([L * 0.06, L * 0.1, L * 0.34], GRIP, { at: [0, -L * 0.02, -L * 0.34] });
      if (hero) k.box([L * 0.02, L * 0.02, L * 0.05], "#ff5a4a", { at: [0, L * 0.09, L * 0.1], finish: "glow" });
      break;
    }
    case "bow":
      k.tube([[0, L * 0.5, 0], [0, L * 0.18, L * 0.12], [0, -L * 0.18, L * 0.12], [0, -L * 0.5, 0]], L * 0.02, "#6b4f36", { along: hero ? 8 : 3, around: 4, caps: false });
      k.rod([0, L * 0.5, 0], [0, -L * 0.5, 0], 0.004, "#d8d2c0", { seg: 3 });
      break;
    case "dagger":
    case "sword":
    case "axe":
    case "mace":
    case "spear":
    case "staff":
    case "whip": {
      const blade = kind === "dagger" || kind === "sword";
      const hilt = L * (kind === "spear" || kind === "staff" ? 1 : kind === "whip" ? 0.4 : 0.28);
      k.rod([0, 0, -L / 2], [0, 0, -L / 2 + hilt], L * 0.025, GRIP, { seg });
      if (blade) k.box([L * 0.05, L * 0.015, L * 0.66], "#b9c3cc", { at: [0, 0, L * 0.17], finish: "sheen" });
      if (kind === "sword" || kind === "dagger") k.box([L * 0.2, L * 0.03, L * 0.03], STEEL, { at: [0, 0, -L / 2 + hilt], finish: "sheen" });
      if (kind === "axe") k.box([L * 0.3, L * 0.02, L * 0.2], "#b9c3cc", { at: [0, 0, L * 0.38], finish: "sheen" });
      if (kind === "mace") k.sphere(L * 0.12, STEEL, { at: [0, 0, L * 0.4], seg: [seg, seg - 2], finish: "sheen" });
      if (kind === "spear" || kind === "staff") {
        k.rod([0, 0, -L / 2], [0, 0, L / 2], L * 0.02, kind === "staff" ? DARK : "#7b6a4a", { seg });
        k.cone(L * 0.04, L * 0.12, kind === "staff" ? "#ffd166" : "#c9ccd2", { at: [0, 0, L / 2 + L * 0.04], rot: [Math.PI / 2, 0, 0], finish: kind === "staff" ? "glow" : "sheen", seg: 6 });
      }
      if (kind === "whip") k.tube([[0, 0, -L * 0.1], [0, -L * 0.06, L * 0.15], [0, L * 0.02, L * 0.4]], L * 0.012, "#3a2a20", { along: hero ? 6 : 2, around: 4 });
      break;
    }
    case "saber":
    case "dualsaber": {
      // A hilt in the middle of the length and a blade (two for a dual saber) out of each end of it
      const dual = kind === "dualsaber";
      const hilt = L * 0.3;
      const long = dual ? L * 0.35 : L * 0.7;
      k.cyl(L * 0.035, hilt, "#9aa3ac", { rot: [Math.PI / 2, 0, 0], at: [0, 0, dual ? 0 : -L * 0.35 + hilt / 2], seg, finish: "sheen" });
      k.cyl(L * 0.04, L * 0.04, DARK, { at: [0, 0, dual ? hilt / 2 - L * 0.03 : -L * 0.35 + hilt - L * 0.03], rot: [Math.PI / 2, 0, 0], seg });
      const end = dual ? hilt / 2 : -L * 0.35 + hilt;
      k.cyl(L * 0.018, long, blade, { at: [0, 0, end + long / 2], rot: [Math.PI / 2, 0, 0], seg: 5, finish: "glow" });
      if (dual) k.cyl(L * 0.018, long, blade, { at: [0, 0, -end - long / 2], rot: [Math.PI / 2, 0, 0], seg: 5, finish: "glow" });
      break;
    }
    case "shield":
      k.cyl(L * 0.42, L * 0.04, STEEL, { rot: [Math.PI / 2, 0, 0], seg: hero ? 18 : 8, finish: "sheen" });
      k.cyl(L * 0.1, L * 0.07, "#d8b45a", { rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" });
      break;
    case "thrown":
      k.sphere(L * 0.5, "#4a5a3a", { seg: [seg, seg - 1] });
      k.cyl(L * 0.12, L * 0.18, STEEL, { at: [0, L * 0.5, 0], seg: 5, finish: "sheen" });
      break;
    default:
      k.box([L * 0.12, L * 0.12, L * 0.8], STEEL, { finish: "sheen" });
  }
}

// ---- What a shot looks like (2026-12-06, the user: "many of our weapons and their shots/laser/fire look exactly the same") --------------------------
// A shot is drawn after its weapon's family: what it fires (a bolt of light, a slug, a dart, an arrow, a rocket, a quarrel), what its damage is
// (an ion bolt's blue-white crackle, a disruptor's ragged green, an incinerator's fireball, cryo's frost, lightning's arc, sonic rings, a
// radiation weapon's sickly glow) and how big a gun fires it (a hold-out's short bolt, a heavy repeater's thick one, a sniper's long streak and its
// trail). A plain blaster keeps its side's colour (the foe's red, the party's blue: who shot is read at a glance), each family its own shade of it.
// Sizes are in metres (a scene draws them in its own units); `components/Map/vfx.tsx` draws them. Pure: tests/interiors/weapons.test.ts.
export type ShotFamily =
  | "blaster" | "heavy" | "repeater" | "sniper" | "beam" | "stealth" | "quarrel" | "scatter"
  | "ion" | "disruptor" | "fire" | "cryo" | "lightning" | "sonic" | "radiation"
  | "slug" | "shatter" | "rail" | "pellets" | "needle" | "arrow" | "energyArrow"
  | "rocket" | "torpedo" | "bomb" | "glob" | "spine" | "blade" | "harpoon";
// The muzzle's flash, and what is seen where it strikes
export type FlashKind = "star" | "puff" | "ring" | "arc" | "fire" | "frost" | "none";
export type ImpactKind = "sparks" | "blast" | "ion" | "acid" | "fire" | "frost" | "arc" | "ring" | "glow" | "dust" | "shards" | "none";
export interface ShotLook {
  family: ShotFamily;
  // The white-hot middle and the glow round it; `side`: the glow is the shooter's side's (the foe's, the party's) in this family's shade
  core: string;
  glow: string;
  side?: [string, string];
  // The streak's length and the core's thickness (m), the glow's width over the core's, how far over white the core burns (bloom; 0: a solid
  // thing, an arrow or a slug's body, drawn without light)
  length: number;
  width: number;
  halo: number;
  bright: number;
  // Pellets in one shot and the cone they open in (radians); how long a trail stays behind it (s: a sniper's ionised air, a rocket's smoke)
  count: number;
  spread: number;
  trail: number;
  flash: FlashKind;
  impact: ImpactKind;
  // How big its flash and its strike are (m)
  size: number;
}
// ---- A power as it is seen and heard, in both fights (vfx.tsx `power` draws it, fx.ts `power` sounds it): what it is made of, read from its damage
// type, its kind and its name; and the gadget a tech power comes out of (a drone that flies to its target, else the projector on the wrist)
export type PowerElement = "lightning" | "ion" | "energy" | "fire" | "cold" | "acid" | "sonic" | "kinetic" | "dark" | "mind" | "push" | "pull" | "heal" | "shield" | "scan" | "holo" | "force";
export const POWER_HEX: Record<PowerElement, string> = {
  lightning: "#a9b8ff", ion: "#59d8ff", energy: "#ff9a4a", fire: "#ff7a22", cold: "#a9e6ff", acid: "#9be22d", sonic: "#f2e6c8", kinetic: "#d9d2c4", dark: "#a04bff", mind: "#c39bff",
  push: "#d8e6ff", pull: "#c4b5fd", heal: "#5ff0a0", shield: "#6fc8ff", scan: "#ffd24a", holo: "#5fb4ff", force: "#b8dcff",
};
const ELEMENT_BY_TYPE: Record<string, PowerElement> = { lightning: "lightning", ion: "ion", energy: "energy", fire: "fire", cold: "cold", acid: "acid", poison: "acid", sonic: "sonic", kinetic: "kinetic", necrotic: "dark", psychic: "mind", force: "force", true: "force" };
const ELEMENT_BY_NAME: [RegExp, PowerElement][] = [
  [/lightning|storm(?!s)|shock|electr|volt|defibrill/, "lightning"], [/\bion|haywire|short circuit|overload|(destroy|stun|hold|disable) (droid|tech)|shutdown|reboot/, "ion"],
  [/heal|mend|kolto|bacta|medpac|restor|revitali|give life|repair droid|aid droid|spare the dying|cure|toxin purge/, "heal"],
  [/hologra|mirror image|illusi|mislead|disguise|decoy|cloak|camouflage|invisib|concealment/, "holo"],
  [/fire|flame|pyro|immolat|incendiar|combust|detonat|explosion|rocket|overheat/, "fire"], [/cryo|carbon|\brime|freez/, "cold"], [/acid|corros|toxi|poison|venom|gas\b|cloud|neuro|virus|plague/, "acid"],
  [/scream|sonic|echo|sound|shatter/, "sonic"], [/repulse|\bpush|propel|telekinetic (wave|burst|storm)|burst$|thrust/, "push"], [/\bpull|grasp|throw|tow|crush|choke|telekinesis/, "pull"],
  [/shield|barrier|ward|armor|buffer|protect|resist|immunity|deflect|reflect|sanctuary|absorb|disperse/, "shield"],
  [/scan|analy|detect|probe|sense|sight|locat|target|tracer|assess|reveal|find|frequency|precog|vision|light/, "scan"],
  [/mind|fear|horror|hysteria|insanity|dominate|coerce|charm|calm|halluc|memory|\bstun|paraly|hex|confusion|malacia|slow/, "mind"],
  [/drain|death|dark|necro|siphon|sap |wound|wrack|curse|affliction|kill|scourge|ruin|enfeeble|shroud/, "dark"],
];
const ELEMENT_BY_KIND: Record<string, PowerElement> = { heal: "heal", revive: "heal", cure: "heal", push: "push", pull: "pull", fear: "mind", stun: "mind", mind: "mind", blind: "scan", sense: "scan", mark: "scan", decoy: "holo", restrain: "pull", kill: "dark", slow: "mind", buff: "shield" };
export function powerElementOf(p: { name?: string; type?: string; kind?: string; tradition?: string }): PowerElement {
  const name = (p.name ?? "").toLowerCase();
  if (p.kind === "heal" || p.kind === "push" || p.kind === "pull" || p.kind === "decoy") return ELEMENT_BY_KIND[p.kind];
  const type = ELEMENT_BY_TYPE[(p.type ?? "").toLowerCase()];
  const named = ELEMENT_BY_NAME.find(([m]) => m.test(name))?.[1];
  // (a push that also bruises is still a push: "force" and "kinetic" damage say less than the name does)
  if (type && !(named && (type === "force" || type === "kinetic"))) return type;
  return named ?? ELEMENT_BY_KIND[p.kind ?? ""] ?? (p.tradition === "tech" ? "energy" : "force");
}
export const powerGadgetOf = (p: { name?: string; tradition?: string }): "drone" | "projector" | undefined =>
  p.tradition !== "tech" ? undefined : /drone|probe|servant|construct|dispenser|rocket|repair droid|aid droid|sentr|detonator|time bomb|protocols/i.test(p.name ?? "") ? "drone" : "projector";

// The side colours of the plain blasters (the shooter's: shooter.ts sides), and of a bolt turned back by a saber
export const SIDE_COLOR = { foe: "#ff3b30", party: "#4fb8ff", reflected: "#ffd60a" };
const FAMILY: Record<ShotFamily, Omit<ShotLook, "family">> = {
  blaster: { core: "#fff4f0", glow: "#ff3b30", side: ["#ff3b30", "#4fb8ff"], length: 1.2, width: 0.05, halo: 4.5, bright: 3, count: 1, spread: 0, trail: 0, flash: "star", impact: "sparks", size: 0.5 },
  heavy: { core: "#fff1e6", glow: "#ff5a1f", side: ["#ff5a1f", "#3f8cff"], length: 1.5, width: 0.09, halo: 4, bright: 3.5, count: 1, spread: 0, trail: 0.12, flash: "star", impact: "blast", size: 0.9 },
  repeater: { core: "#fff4f0", glow: "#ff453a", side: ["#ff453a", "#5ac8fa"], length: 0.75, width: 0.045, halo: 4.5, bright: 3, count: 1, spread: 0, trail: 0, flash: "star", impact: "sparks", size: 0.4 },
  sniper: { core: "#ffffff", glow: "#ff2d55", side: ["#ff2d55", "#8f9dff"], length: 2.4, width: 0.035, halo: 5, bright: 4, count: 1, spread: 0, trail: 0.5, flash: "star", impact: "sparks", size: 0.6 },
  beam: { core: "#ffffff", glow: "#ff4d6d", side: ["#ff4d6d", "#8ab4ff"], length: 0, width: 0.05, halo: 5, bright: 4, count: 1, spread: 0, trail: 0.14, flash: "star", impact: "glow", size: 0.7 },
  stealth: { core: "#eef6ff", glow: "#9fb7d6", length: 0.9, width: 0.03, halo: 2.5, bright: 0.5, count: 1, spread: 0, trail: 0, flash: "none", impact: "dust", size: 0.3 },
  quarrel: { core: "#fff6e0", glow: "#ff6a2a", side: ["#ff6a2a", "#3fe0c8"], length: 0.8, width: 0.09, halo: 3.5, bright: 3, count: 1, spread: 0, trail: 0, flash: "star", impact: "blast", size: 0.8 },
  scatter: { core: "#fff4f0", glow: "#ff6b3d", side: ["#ff6b3d", "#62d0ff"], length: 0.35, width: 0.04, halo: 4, bright: 3, count: 6, spread: 0.1, trail: 0, flash: "star", impact: "sparks", size: 0.4 },
  ion: { core: "#f2f8ff", glow: "#5aa8ff", length: 0.9, width: 0.07, halo: 5, bright: 3.5, count: 1, spread: 0, trail: 0, flash: "arc", impact: "ion", size: 0.8 },
  disruptor: { core: "#eaffd2", glow: "#62f03c", length: 1.0, width: 0.06, halo: 4, bright: 3, count: 1, spread: 0, trail: 0.3, flash: "star", impact: "acid", size: 0.7 },
  fire: { core: "#fff1c2", glow: "#ff7a1a", length: 0.45, width: 0.18, halo: 2.5, bright: 2.5, count: 1, spread: 0, trail: 0.35, flash: "fire", impact: "fire", size: 1.0 },
  cryo: { core: "#ffffff", glow: "#8fe3ff", length: 0.8, width: 0.06, halo: 4, bright: 2.5, count: 1, spread: 0, trail: 0.4, flash: "frost", impact: "frost", size: 0.8 },
  lightning: { core: "#ffffff", glow: "#a98bff", length: 0, width: 0.03, halo: 4, bright: 4, count: 1, spread: 0, trail: 0.08, flash: "arc", impact: "arc", size: 0.8 },
  sonic: { core: "#fff8e6", glow: "#e9d8a6", length: 0.3, width: 0.35, halo: 1, bright: 1.2, count: 1, spread: 0, trail: 0, flash: "ring", impact: "ring", size: 1.0 },
  radiation: { core: "#f4ffd0", glow: "#b8f03a", length: 0.5, width: 0.12, halo: 3.5, bright: 2.5, count: 1, spread: 0, trail: 0.4, flash: "star", impact: "glow", size: 0.9 },
  slug: { core: "#fff3c4", glow: "#ffb347", length: 0.5, width: 0.018, halo: 3, bright: 2.2, count: 1, spread: 0, trail: 0, flash: "puff", impact: "dust", size: 0.45 },
  shatter: { core: "#f3f4f6", glow: "#9ca3af", length: 0.35, width: 0.02, halo: 2, bright: 0.8, count: 1, spread: 0, trail: 0, flash: "none", impact: "shards", size: 0.5 },
  rail: { core: "#f5fbff", glow: "#7cc4ff", length: 3.0, width: 0.035, halo: 5, bright: 4.5, count: 1, spread: 0, trail: 0.7, flash: "star", impact: "sparks", size: 0.9 },
  pellets: { core: "#fff3c4", glow: "#ffb347", length: 0.3, width: 0.014, halo: 3, bright: 2, count: 8, spread: 0.11, trail: 0, flash: "puff", impact: "dust", size: 0.4 },
  needle: { core: "#f8fafc", glow: "#cbd5e1", length: 0.14, width: 0.012, halo: 2, bright: 0.9, count: 1, spread: 0, trail: 0, flash: "none", impact: "none", size: 0.2 },
  arrow: { core: "#8a6a48", glow: "#e8e0d0", length: 0.75, width: 0.05, halo: 1, bright: 0, count: 1, spread: 0, trail: 0, flash: "none", impact: "dust", size: 0.3 },
  energyArrow: { core: "#ffffff", glow: "#ff4d8a", side: ["#ff4d8a", "#5ff0ff"], length: 0.8, width: 0.06, halo: 3.5, bright: 3, count: 1, spread: 0, trail: 0.15, flash: "star", impact: "glow", size: 0.5 },
  rocket: { core: "#fff1c2", glow: "#ff9a3c", length: 0.5, width: 0.08, halo: 2, bright: 2.5, count: 1, spread: 0, trail: 1.2, flash: "fire", impact: "none", size: 1.2 },
  torpedo: { core: "#fff4e0", glow: "#ff5a2a", length: 0.4, width: 0.5, halo: 3, bright: 3, count: 1, spread: 0, trail: 0.3, flash: "star", impact: "blast", size: 1.4 },
  bomb: { core: "#3a3f46", glow: "#ffcf66", length: 0.6, width: 0.25, halo: 1, bright: 0, count: 1, spread: 0, trail: 0, flash: "none", impact: "none", size: 1 },
  glob: { core: "#f0ffd0", glow: "#9be22d", length: 0.25, width: 0.16, halo: 2, bright: 1.5, count: 1, spread: 0, trail: 0.2, flash: "none", impact: "acid", size: 0.7 },
  spine: { core: "#e8dcc0", glow: "#8a7a5a", length: 0.4, width: 0.04, halo: 1, bright: 0, count: 1, spread: 0, trail: 0, flash: "none", impact: "dust", size: 0.3 },
  blade: { core: "#ffffff", glow: "#5aa9ff", length: 1.1, width: 0.04, halo: 3.5, bright: 3, count: 1, spread: 0, trail: 0, flash: "none", impact: "sparks", size: 0.5 },
  harpoon: { core: "#cbd5e1", glow: "#94a3b8", length: 0.6, width: 0.05, halo: 1, bright: 0, count: 1, spread: 0, trail: 0, flash: "puff", impact: "dust", size: 0.3 },
};
// What a monster spits or flings, by its damage (a glob of acid, a spine of bone, a gout of fire)
const NATURAL: Record<string, [ShotFamily, string?]> = {
  acid: ["glob", "#9be22d"], poison: ["glob", "#6fcf3a"], fire: ["fire"], cold: ["cryo"], lightning: ["lightning"], necrotic: ["glob", "#8b5cf6"],
  psychic: ["glob", "#d68cff"], sonic: ["sonic"], kinetic: ["spine"], energy: ["glob", "#ffd27a"], ion: ["ion"],
};
// The family by the weapon's name, else by its damage; the starship weapons by theirs (a turbolaser, a pulse laser, a railgun, a torpedo)
const BY_NAME: [RegExp, ShotFamily][] = [
  [/bowcaster/i, "quarrel"],
  [/torpedo/i, "torpedo"],
  [/bomb/i, "bomb"],
  [/rocket|missile|mortar|launcher|cluster|warhead/i, "rocket"],
  [/rail ?gun/i, "rail"],
  [/needler|tranquili[sz]er|dart/i, "needle"],
  [/shatter/i, "shatter"],
  [/shotgun|scattergun|flechette/i, "pellets"],
  [/energy (?:bow|slingshot)|lightbow/i, "energyArrow"],
  [/bow\b|bolt-thrower|slingshot/i, "arrow"],
  [/\bion\b|sparkler/i, "ion"],
  [/disruptor/i, "disruptor"],
  [/incinerator|thermite|flame/i, "fire"],
  [/cryo/i, "cryo"],
  [/lightning|arc caster/i, "lightning"],
  [/sonic/i, "sonic"],
  [/radiation|radrifle/i, "radiation"],
  [/nightstinger|stealth/i, "stealth"],
  [/beam|particle/i, "beam"],
  [/scatter blaster/i, "scatter"],
  [/slug|gun battery|chaingun|revolver|hunting rifle|hand cannon|anti-materiel rifle|smart (?:pistol|cannon)|cycler/i, "slug"],
  [/sniper|marksman|anti-materiel|long-range/i, "sniper"],
  [/repeat|rotary|subrepeater|carbine rifle|auto|pulse|burst|rapid|point-defense|shoulder cannon|assault cannon/i, "repeater"],
  // (a starfighter's laser cannon fires the long bolt of the films; a heavy one or a turbolaser the thick one)
  [/^(?!.*(?:heavy|assault)).*laser cannon/i, "blaster"],
  [/heavy|cannon|bkg|sentry|turbolaser|plasburst/i, "heavy"],
];
const BY_TYPE: Record<string, ShotFamily> = { ion: "ion", acid: "disruptor", fire: "fire", cold: "cryo", lightning: "lightning", sonic: "sonic", necrotic: "radiation", kinetic: "slug" };
// How big the shot is by the size of the gun (a pistol's smaller than a rifle's)
const KIND_SIZE: Partial<Record<Kind, number>> = { pistol: 0.78, carbine: 0.9, rifle: 1, heavy: 1.25, launcher: 1.25, bow: 1 };
const LOOKS = new Map<string, ShotLook>();
export function shotLookOf(name: string, type = "energy", o: { natural?: boolean; blade?: boolean; harpoon?: boolean; burst?: boolean } = {}): ShotLook {
  const t = (type || "energy").toLowerCase();
  const key = `${name}|${t}|${o.natural ? 1 : 0}${o.blade ? 1 : 0}${o.harpoon ? 1 : 0}${o.burst ? 1 : 0}`;
  const known = LOOKS.get(key);
  if (known) return known;
  let family: ShotFamily;
  let tint: string | undefined;
  if (o.blade) family = "blade";
  else if (o.harpoon) family = "harpoon";
  else if (o.burst) family = /torpedo/i.test(name) ? "torpedo" : "rocket";
  else if (o.natural) [family, tint] = NATURAL[t] ?? ["spine"];
  else {
    family = BY_NAME.find(([pattern]) => pattern.test(name))?.[1] ?? BY_TYPE[t] ?? "blaster";
    // (a damage of its own outweighs a name that only says how big the gun is: a stat block's ion "arm cannon" fires ion bolts)
    if ((family === "blaster" || family === "heavy" || family === "repeater" || family === "sniper") && BY_TYPE[t] && t !== "kinetic") family = BY_TYPE[t];
  }
  // (a slug thrower's kinetic damage is a slug's; an energy weapon named for one is not: a "slug" named energy weapon keeps its bolt)
  if (family === "slug" && t !== "kinetic" && !/slug|gun battery|chaingun|revolver|hunting|hand cannon|anti-materiel rifle|smart|cycler/i.test(name)) family = "blaster";
  // (and a gun of kinetic damage named like a blaster, ordnance point defense, fires slugs)
  if (t === "kinetic" && !o.natural && (family === "blaster" || family === "repeater" || family === "heavy" || family === "sniper")) family = "slug";
  const base = FAMILY[family];
  const k = KIND_SIZE[kindOfWeapon(name)] ?? 1;
  const look: ShotLook = { family, ...base, ...(tint ? { glow: tint } : {}), length: base.length * k, width: base.width * k, size: base.size * k };
  LOOKS.set(key, look);
  return look;
}
// The colour a shot's glow is drawn in: its side's for a plain blaster (`foe`: the foe fired it), gold when a saber turned it back
export function shotColorOf(look: ShotLook, foe: boolean, reflected = false): string {
  if (reflected) return SIDE_COLOR.reflected;
  return look.side ? look.side[foe ? 0 : 1] : look.glow;
}
