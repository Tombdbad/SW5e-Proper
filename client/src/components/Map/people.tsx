// People: how a species looks (lookOf), what someone wears (outfitOf) and the body, the head and what is held, built from them (buildHumanoid). Moved out of
// models.tsx on 2026-12-28.
import { useEffect, useState } from "react";
import * as THREE from "three";
import { LIMB, type SaberKit } from "./interiors/limbs";
import { armourParts, bodyParts, faceParts, hairParts, speciesParts, fitLimb, fitBlock, NOMINAL, type Part } from "./interiors/body";
import { STAFF_ARMS } from "./interiors/saberplay";
import { tossStyleOf, type Slot, type SuitStyle, type CostumeStyle } from "./interiors/gear";
import speciesHeadsJson from "@shared/art/speciesHeads.json";
import { bodyAnchor, holdAt, bowAt, offHandAt, headFit, torsoFit, type HeadTraits } from "./interiors/anchors";
import { modelInfo, bowString } from "./interiors/items";
import { type V3, type Finish, type PartOptions, Kit, pickOf, shade, luminance, mix, C, shell, bottle } from "./kit";

// ---------------------------------------------------------------------------------------------
// People. What a species looks like is read from the rules data (`species`: skin, hair and eye
// colours, average height and its "distinctions": lekku, montrals, horns, tusks, fur, antennae,
// large eyes, head tentacles, ...), fetched once; what someone wears comes from what they do.
// ---------------------------------------------------------------------------------------------

interface SpeciesRecord { name: string; skinColorOptions?: string; hairColorOptions?: string; eyeColorOptions?: string; distinctions?: string; heightAverage?: string; heightRollMod?: string; size?: string; appearance?: string }

export interface Look {
  skin: string[];
  hair: string[];
  eyes: string[];
  scale: number;
  bulk: number;
  fur: boolean;
  scales: boolean;
  carapace: boolean;
  lekku: boolean;
  montrals: boolean;
  headTails: boolean;
  horns: number;
  hornsDown: boolean;
  tusks: boolean;
  snout: "" | "short" | "long" | "trunk" | "beak" | "muzzle" | "pig";
  eyeSize: "small" | "big" | "side";
  eyeCount: number;
  eyeStalks: boolean;
  glowEyes: boolean;
  antennae: boolean;
  ears: "" | "pointed" | "large" | "long" | "floppy";
  headTentacles: boolean;
  faceTentacles: boolean;
  mane: boolean;
  wings: boolean;
  arms: number;
  tail: boolean;
  head: "round" | "cone" | "cranium" | "dome" | "long" | "flat" | "hammer";
  longNeck: boolean;
  hunched: boolean;
  mask: "" | "rebreather" | "wraps" | "bone" | "goggles";
  hooded: boolean;
  slug: boolean;
  crest: boolean;
  spines: boolean;
  tattoos: boolean;
  // Markings on the face, read from what the books say of the species (its distinctions and the sentences of its text about its colouring: the server's `appearance`)
  marks?: Marks;
  // A droid built like a person: a metal head with lit eyes
  machine?: boolean;
  // (2026-11-05, tools/blender/build-species.py) the species' own sculpted head in figures/species.glb (SPECIES_HEADS), and the sculpted horns it wears
  speciesHead?: string;
  hornStyle?: "crown" | "curl" | "sweep";
  // (2026-11-30) horns that only one sex has, where the rules text says so (a Chagrian's "Horns (male)")
  hornSex?: "male" | "female";
}

// The species with a head of their own (species.glb `sphead_<key>`): where its eyes are (x, y, z, radius; the left is the mirror) and what of the
// code's own additions it already has (shared/art/speciesHeads.json, written by the script)
// (2026-11-29, the user: "we also have other species that have not had real facial textures/meshes made yet": nineteen more, the atlas now 5 by 5. `eyes` is a pair
// (x, y, z, radius of the left; the right the mirror), and for a Gran a third eye after it (its x, y, z, radius). `drops` are the code's own
// additions the head has in itself or must not be given (ears, a snout, tusks, antennae, eye stalks, face tentacles, a crest); `tusks`, where the code draws them hanging
// from the head (x, y, z of the right one's root, and its length))
// (2026-11-30, ten more, the atlas 6 by 6: a Talz's eyes are two pairs (the second pair's x is not 0); a head's regions are 0 bare skin, 1 horn and 3 fur (drawn in the fur
// finish, in the hair's colour, with the shells over it); `parts` are what grows out of the head, made for it in species.glb (a Chagrian's lethorns and horns, a Gotal's
// head cones ...): `pair` drawn mirrored too, `horns` only where the species has horns)
export interface HeadPart { name: string; pair?: boolean; horns?: boolean }
export const SPECIES_HEADS: Record<string, { cell: number[]; eyes: number[]; drops: string[]; tusks?: number[]; parts?: HeadPart[] }> = speciesHeadsJson;
const SPECIES_HEAD_OF: Record<string, string> = {
  "mon calamari": "moncal", rodian: "rodian", trandoshan: "trandoshan", besalisk: "besalisk", sullustan: "sullustan", toydarian: "toydarian",
  duros: "duros", bith: "bith", ithorian: "ithorian", quarren: "quarren", kaminoan: "kaminoan", neimoidian: "neimoidian", geonosian: "geonosian",
  gungan: "gungan", aqualish: "aqualish", nautolan: "nautolan", weequay: "weequay", "pau'an": "pauan",
  nikto: "nikto", dug: "dug", abyssin: "abyssin", karkarodon: "karkarodon", pyke: "pyke", muun: "muun", gran: "gran",
  talz: "talz", ortolan: "ortolan", gotal: "gotal", selkath: "selkath", kubaz: "kubaz", chagrian: "chagrian", arcona: "arcona", "sith pureblood": "sith",
  rakata: "rakata", kaleesh: "kaleesh", "kel dor": "keldor",
};

export const HUMAN_TONES = ["#f1d3b8", "#e0b897", "#c99a6e", "#a8754b", "#7a4f32", "#53351f"];
const COLOR_WORDS: [RegExp, string][] = [
  [/light blue|pale blue|bluish/, "#8fb6e8"], [/dark blue|deep blue/, "#2f4f8f"], [/blue/, "#4a78c2"], [/turquoise|teal|cyan/, "#3fa9a8"],
  [/light green|pale green/, "#9cc48a"], [/dark green|deep|drag green/, "#3c5e34"], [/olive/, "#6f7a3e"], [/green/, "#5f8f4e"],
  [/dark brown/, "#4e3420"], [/light brown/, "#a07a52"], [/brown|chestnut/, "#7a5233"], [/mahogany/, "#6e3a26"], [/ebony/, "#3a2a22"],
  [/dark gr[ae]y|slate/, "#4f545b"], [/silver/, "#b8c0c8"], [/gr[ae]y/, "#8a8f96"],
  [/orange/, "#d27d3c"], [/salmon/, "#e48e74"], [/light pink|pale pink/, "#f0c4c4"], [/pink/, "#e3a3a8"], [/crimson|scarlet/, "#9b1c2c"], [/red/, "#b9423c"],
  [/purple|violet|magenta/, "#7e5aa6"], [/gold|golden/, "#d4a94a"], [/yellow/, "#d6c057"], [/tan|cream|beige/, "#c7a17a"],
  [/chalk|white|pale|clear|translucent/, "#e8e4dc"], [/black|dark/, "#2a2a2e"], [/blond/, "#d9c27a"], [/auburn/, "#8a3a22"], [/amber|hazel/, "#b8862f"],
];

// The colours named in a list such as "Blue, brown, dark grey, green, or striped"
// (skin of these colours is not the flat colour of a paint: a red skin is a deep warm red, an orange one terracotta, a yellow one ochre)
const SKIN_WORDS: [RegExp, string][] = [[/orange/, "#c9733f"], [/yellow/, "#d4b455"], [/crimson|scarlet/, "#8f2a2c"], [/red/, "#a6382e"]];
function colorsIn(text = "", skin = false): string[] {
  // (2026-11-30: "Light to dark blue", a Chagrian's skin, is that colour from light to dark, not a person's tones: read as "light blue, blue, dark blue". "Light to dark
  // tones" are still a person's)
  const t = text.toLowerCase().replace(/light to dark (?!tones)([a-z]+)/g, "light $1, $1, dark $1");
  if (!t || /^none|varies|variable/.test(t)) return [];
  if (/light to dark|tones/.test(t)) return /pale|light tones/.test(t) && !/dark/.test(t) ? HUMAN_TONES.slice(0, 3) : HUMAN_TONES;
  // (2026-11-30, an Ortolan's skin and fur, "Light colors": no colour is named, so the pale ones of the palette, a pale blue first. Before, nothing was read, and the
  // Ortolan was drawn in a person's skin tones with no fur)
  if (/^light colou?rs$/.test(t.trim())) return ["#8fb6e8", "#9cc48a", "#f0c4c4", "#c7a17a"];
  // (2026-11-05, Zabrak: "Pale to dark brown, red, orange and yellow": a range of skin tones is the tones between its ends, and what follows are colours of their own)
  const span = skin ? t.match(/^\s*(?:pale|light|fair)\s+to\s+(dark brown|deep brown|brown)\b/) : null;
  if (span) return [...HUMAN_TONES.slice(0, /dark|deep/.test(span[1]) ? 5 : 4), ...colorsIn(t.slice(span[0].length), true)];
  const out: string[] = [];
  const words = skin ? [...SKIN_WORDS, ...COLOR_WORDS] : COLOR_WORDS;
  for (const part of t.split(/,|\bor\b|\band\b|\bto\b|;|\(/)) {
    const found = words.find(([re]) => re.test(part));
    if (found && !out.includes(found[1])) out.push(found[1]);
  }
  return out;
}

const inches = (text = "") => {
  const m = text.match(/(\d+)'\s*(\d+)?/);
  return m ? Number(m[1]) * 12 + Number(m[2] ?? 0) : 0;
};

// Markings on a face (2026-11-29, the user: "enhance the facial textures of other NPCs ... species markings"): a family of patterns, three of each (tools/build-head-textures.mjs
// MARKS, in textures/figure/marks/marks.webp), and the colours they come in. Read from the books: "white pigmentation on their faces" (a Togruta's white), "facial tattoos" (ink
// lines: a Zabrak, a Rattataki, a Sith), a "geometrically repeated tattoo" (a Mirialan's rows of diamonds), the tattoos of a clan (a Kiffar's stripe), "yellow markings" on the
// forehead and cheeks (a Pantoran's)
export type MarkFamily = "pigment" | "ink" | "geometric" | "stripe" | "dots";
export const MARK_FAMILIES: MarkFamily[] = ["pigment", "ink", "geometric", "stripe", "dots"];
export interface Marks { family: MarkFamily; colors: string[] }
export function marksOf(text: string): Marks | undefined {
  const t = text.toLowerCase();
  if (/white pigmentation on (their|the) faces?|white (facial )?markings on (their|the) faces?/.test(t)) return { family: "pigment", colors: ["#f2eee6"] };
  if (/qukuuf|tattoos?.{0,60}\bclan\b|\bclan\b.{0,60}tattoo/.test(t)) return { family: "stripe", colors: ["#d9b13c", "#1d1f24"] };
  if (/yellow markings/.test(t)) return { family: "dots", colors: ["#e3bf45"] };
  if (/geometric.{0,30}tattoo/.test(t)) return { family: "geometric", colors: ["#1e2230", "#2a1f2c"] };
  if (/tattoo/.test(t)) return { family: "ink", colors: ["#16181c", "#3a1414"] };
  return undefined;
}

export function lookOf(record?: SpeciesRecord): Look {
  const d = (record?.distinctions ?? "").toLowerCase();
  const name = (record?.name ?? "").toLowerCase();
  const roll = (record?.heightRollMod ?? "").match(/(\d+)d(\d+)/);
  const tall = inches(record?.heightAverage) + (roll ? (Number(roll[1]) * (Number(roll[2]) + 1)) / 2 : 0);
  const fallback = /small/i.test(record?.size ?? "") ? 42 : /tiny/i.test(record?.size ?? "") ? 14 : 67;
  const fur = /\bfur|furry|hair covered|furred|covered in fur|lagomorph|lupine|lion-like/.test(d);
  const skin = colorsIn(record?.skinColorOptions, true);
  const hair = colorsIn(record?.hairColorOptions);
  return {
    skin: skin.length ? skin : HUMAN_TONES,
    hair,
    eyes: colorsIn(record?.eyeColorOptions),
    scale: Math.max(0.3, Math.min(1.45, (tall || fallback) / 67)),
    bulk: /brawny|stocky|imposing|large frame|massive|bulbous|thick skull|great physical|porcine/.test(d) ? 1.22 : /spindly|long limbs|slender|skeletal|very tall/.test(d) ? 0.85 : 1,
    fur,
    scales: /scal|reptil/.test(d),
    carapace: /carapace|chitin|exoskeleton|insectoid/.test(d),
    lekku: /lekku/.test(d),
    montrals: /montral/.test(d),
    headTails: /head-tails/.test(d),
    horns: /single horn/.test(d) ? 1 : /small horns|chin horns|two transparent horns|horns or horn spots|head cones/.test(d) ? 2 : /horns/.test(d) ? 5 : 0,
    hornsDown: /iktotchi/.test(name),
    tusks: /tusk/.test(d),
    snout: /porcine/.test(d) ? "pig" : /trunk/.test(d) ? "trunk" : /beak/.test(d) ? "beak" : /lion-like|lupine|muzzle|canine(?! teeth)/.test(d) ? "muzzle" : /long snout|goat-like snout|prehensile snout|long pointed faces/.test(d) ? "long" : /snout/.test(d) ? "short" : fur ? "muzzle" : "",
    eyeSize: /goggle-like eyes/.test(d) ? "side" : /large.{0,20}eyes|bulbous eyes|large red eyes/.test(d) ? "big" : "small",
    eyeCount: /single eye/.test(d) ? 1 : /three eyes/.test(d) ? 3 : /four eyes/.test(d) ? 4 : /six eyes/.test(d) ? 6 : 2,
    eyeStalks: /eye stalks|stalk eyes/.test(d),
    glowEyes: /glowing.{0,10}eyes/.test(d) || /glowing/.test((record?.eyeColorOptions ?? "").toLowerCase()),
    antennae: /antenna/.test(d),
    ears: /long ears/.test(d) ? "long" : /floppy ears/.test(d) ? "floppy" : /large ears|large, pointed ears|sloping, large ears|large pointed ears/.test(d) ? "large" : /pointed ears|elongated ears/.test(d) ? "pointed" : "",
    headTentacles: /head tentacles|head-tendrils|snake-like "hair"|tendrils/.test(d),
    faceTentacles: /tentacle facial|tentacles that protrude|cheek tendrils/.test(d),
    mane: /lion-like|large beards/.test(d),
    wings: /wings|winged/.test(d),
    arms: /four arms|two pairs of arms/.test(d) ? 4 : 2,
    tail: /tail/.test(d),
    head: /curved neck/.test(d) ? "hammer" : /cone-like skull/.test(d) ? "cone" : /large cranium|large heads/.test(d) ? "cranium" : /domed heads/.test(d) ? "dome" : /elongated heads|elongated, tapered skull/.test(d) ? "long" : /flat\s+heads|horizontal.{0,20}head/.test(d) ? "flat" : "round",
    longNeck: /long necks/.test(d),
    hunched: /hunch/.test(d),
    mask: /wrappings/.test(d) ? "wraps" : /rebreather|breathing apparatus/.test(d) ? "rebreather" : /bone masks/.test(d) ? "bone" : /protective eyewear/.test(d) ? "goggles" : "",
    hooded: /^jawa$/.test(name),
    slug: /slug-like/.test(d),
    crest: /crest|ridged skull|bony and ridged/.test(d),
    spines: /spine|bone spurs|spurs|frills/.test(d),
    tattoos: /tattoo/.test(d),
    marks: marksOf(`${d} ${record?.appearance ?? ""}`),
    speciesHead: SPECIES_HEAD_OF[name],
    hornStyle: /iktotchi/.test(name) ? "sweep" : /devaronian/.test(name) ? "curl" : /single horn|small horns|chin horns|two transparent horns|horns or horn spots/.test(d) ? undefined : /horns/.test(d) ? "crown" : undefined,
    hornSex: /horns \(males?\)/.test(d) ? "male" : /horns \(females?\)/.test(d) ? "female" : undefined,
  };
}

// The species of the rules data, fetched once for the whole map
export const useSpecies = (() => {
  let started = false;
  const listeners = new Set<() => void>();
  let looks: Record<string, Look> = {};
  const load = () => {
    if (started || typeof fetch === "undefined") return;
    started = true;
    fetch("/api/sw5e/species?fields=name,skinColorOptions,hairColorOptions,eyeColorOptions,distinctions,heightAverage,heightRollMod,size,appearance")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: SpeciesRecord[] | { data?: SpeciesRecord[] }) => {
        const list = Array.isArray(rows) ? rows : rows.data ?? [];
        looks = Object.fromEntries(list.map((row) => [row.name.toLowerCase(), lookOf(row)]));
        listeners.forEach((l) => l());
      })
      .catch(() => {
        started = false;
      });
  };
  return function useSpeciesLooks(): Record<string, Look> {
    const [, redraw] = useState(0);
    useEffect(() => {
      load();
      const l = () => redraw((n) => n + 1);
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    }, []);
    return looks;
  };
})();

// What someone wears and carries
// A loaded model for a place on a body (interiors/gear.ts `wantsOf` says which; `scale` is how large)
export interface Attach {
  // The model's name (gear.ts), to tell one figure's gear from another's
  id: string;
  slot: Slot;
  geometry: THREE.BufferGeometry;
  scale: number;
  // The point of the model's own frame the hand closes on (its `grip` socket), where it has one, and where the second hand does
  grip?: [number, number, number];
  offHand?: [number, number, number];
  // Where its shots leave (its `muzzle` socket), where it has one; else the middle of its front end
  muzzle?: [number, number, number];
  // Where the eye looks along it (its `eye` socket), where it has one
  eye?: [number, number, number];
  // The model's name in the catalogue, for what is fitted to the body (a mask, an amulet)
  name?: string;
}
export interface Outfit {
  // The weight of armour worn (pauldrons, a heavier plate): from what the character wears
  weight?: "light" | "medium" | "heavy";
  garment: "tunic" | "robe" | "armor" | "jacket" | "vest" | "apron" | "coat" | "labcoat" | "flightsuit" | "overalls" | "uniform" | "rags" | "bare";
  top: string;
  bottom: string;
  accent: string;
  head: "" | "trooper" | "scout" | "pilot" | "tiepilot" | "hood" | "cap" | "bounty" | "guard" | "helmet" | "deathtrooper" | "navy" | "bubble" | "hazmat" | "dive" | "rebel";
  hand: "" | "pistol" | "rifle" | "saber" | "saber2" | "pike" | "gaffi" | "vibro" | "axe" | "bowcaster" | "bow" | "tool" | "tray" | "datapad" | "staff" | "play" | "throw";
  blade?: string;
  armor?: string;
  cape?: string;
  belt?: boolean;
  pack?: boolean;
  bandolier?: boolean;
  // A sealed suit worn (a flightsuit's cut with its own helmet, pack and fittings), gloves, and boots (2026-10-21)
  suit?: SuitStyle;
  gloves?: "plain" | "shock";
  boots?: "plain" | "rocket";
  // How a saber in the hand is fought with (interiors/saberplay.ts): what is drawn in the hands besides the wielded model (a second blade, a lash)
  kit?: SaberKit;
  // The costume kit drawn over the body (2026-11-29, tools/blender/build-armour.py: people.tsx costumeKit), and its second colour (a vest, tabards, the clan's mark on
  // Mandalorian plates); `accent` is its trim (the stripe down a smuggler's trousers, a pilot's helmet's paint)
  costume?: CostumeStyle;
  second?: string;
}

const TOPS = ["#7a4b2a", "#5b6b8a", "#8a7a62", "#4f6b4a", "#7d3b4a", "#3d4856", "#a0826a", "#6a5a7a", "#9a6a3a", "#4a6a7a"];
const BOTTOMS = ["#3d4856", "#2b2f36", "#5a4a3a", "#4a4f3a", "#3a3530"];

// Clothes by what someone is (a stat block's name, an occupant's role), varied by their name
export function outfitOf(name: string, role = "", look?: Look, force?: { blade: string } | null): Outfit {
  const n = `${name} ${role}`.toLowerCase();
  const top = pickOf(TOPS, name || role);
  const bottom = pickOf(BOTTOMS, name || role, 3);
  const base = { top, bottom, accent: pickOf(["#c8a24a", "#9a3a2a", "#3a6a9a", "#5a8a4a"], name, 5), head: "" as Outfit["head"], hand: "" as Outfit["hand"] };
  const white = "#e9edf0";
  // (one who uses the Force: Jedi-style robes, the tunic wrapped, tabards and an obi of a deeper shade; darker for one of the dark side)
  if (force) {
    const dark = /sith|dark|inquisitor/.test(n);
    const top = dark ? pickOf(["#18181b", "#2b2522", "#3a1d22"], name) : pickOf(["#d9cdb4", "#cbbd9e", "#6b4f36", "#4a3626"], name);
    return { ...base, garment: "robe", top, bottom: dark ? "#141416" : "#3a2c20", head: "", hand: "saber", blade: force.blade, belt: true, costume: "jedi", second: shade(top, dark ? 1.35 : 0.84) };
  }
  if (/death trooper/.test(n)) return { ...base, garment: "armor", armor: "#2a2d32", head: "deathtrooper", hand: "rifle", costume: "trooper" };
  if (/purge trooper/.test(n)) return { ...base, garment: "armor", armor: "#202226", accent: "#9b1c2c", head: "helmet", hand: "staff", costume: "trooper" };
  if (/navy pilot|tie pilot/.test(n)) return { ...base, garment: "flightsuit", top: "#1d1f24", bottom: "#1d1f24", head: "tiepilot", hand: "pistol", costume: "tiepilot" };
  if (/navy trooper/.test(n)) return { ...base, garment: "uniform", top: "#4a4f57", bottom: "#2b2f36", head: "navy", hand: "pistol", belt: true, costume: "imperial" };
  if (/trooper|stormtrooper|clone/.test(n)) {
    const scout = /scout/.test(n);
    return { ...base, garment: "armor", armor: /shore/.test(n) ? "#d9cfb8" : white, head: scout ? "scout" : "trooper", hand: scout ? "pistol" : /flame/.test(n) ? "tool" : "rifle", pack: /jump|flame|heavy|demolition/.test(n), accent: /captain|headhunter/.test(n) ? "#d97a2b" : base.accent, costume: "trooper" };
  }
  // (a Rebel soldier: a padded vest over a shirt, an open helmet)
  if (/rebel|resistance|commando/.test(n)) return { ...base, garment: "tunic", top: pickOf(["#7d8a96", "#8a8070", "#6a7a5a"], name), bottom: pickOf(["#4a4f3a", "#3d4856"], name, 2), head: pickOf(["rebel", "rebel", ""], name, 3) as Outfit["head"], hand: "rifle", costume: "rebel", second: pickOf(["#3d4856", "#4a4f3a", "#2b2f36"], name, 4) };
  if (/grand admiral/.test(n)) return { ...base, garment: "uniform", top: white, bottom: white, head: "cap", hand: "", belt: true, costume: "imperial" };
  if (/royal guard|senate guard|shadow guard|guard champion|guard sentinel/.test(n)) {
    const color = /senate/.test(n) ? "#2f4f8f" : /shadow/.test(n) ? "#1d1f24" : "#9b1c2c";
    return { ...base, garment: "robe", top: color, bottom: color, head: "guard", hand: "pike", cape: color };
  }
  if (/inquisitor/.test(n)) return { ...base, garment: "armor", armor: "#1d1d22", accent: "#9b1c2c", head: "", hand: "saber2", blade: "#ff4040", costume: "mando", second: "#9b1c2c" };
  if (/sith|dark lord|dark side/.test(n)) return { ...base, garment: "robe", top: "#18181b", bottom: "#18181b", head: "hood", hand: "saber", blade: "#ff4040", costume: "jedi", second: "#26262b" };
  if (/jedi/.test(n)) {
    const top = pickOf(["#d9cdb4", "#cbbd9e", "#e2d8c2"], name, 3);
    return { ...base, garment: "robe", top, bottom: "#6b4f36", head: "", hand: "saber", blade: pickOf(["#7fe3ff", "#6ef08a"], name), costume: "jedi", second: shade(top, 0.86) };
  }
  if (/officer|isb|commander|admiral|moff|captain/.test(n) || role === "officer" || role === "leader") return { ...base, garment: "uniform", top: /isb/.test(n) ? "#1d1f24" : "#56624f", bottom: "#2b2f36", head: "cap", hand: "pistol", belt: true, costume: "imperial" };
  if (/gamorrean/.test(n)) return { ...base, garment: "bare", top: "#5a4a3a", head: "", hand: "axe", bandolier: true, belt: true };
  if (/trandoshan/.test(n)) return { ...base, garment: "flightsuit", top: "#c9b26a", bottom: "#c9b26a", head: "", hand: "rifle", costume: "spacer", second: "#8a7a42" };
  if (/tusken/.test(n)) return { ...base, garment: "robe", top: "#b9a07a", bottom: "#8a7356", head: "", hand: "gaffi", belt: true, bandolier: true };
  if (/wookiee/.test(n) || (look?.fur && look.scale > 1.2)) return { ...base, garment: "bare", head: "", hand: /hunter|berserker/.test(n) || role === "mercenary" ? "bowcaster" : "", bandolier: true };
  if (/jawa/.test(n) || look?.hooded) return { ...base, garment: "robe", top: "#6b4f36", bottom: "#5a4230", head: "hood", hand: /tinkerer/.test(n) ? "tool" : "pistol", belt: true, bandolier: true };
  if (/kolkpravis/.test(n)) return { ...base, garment: "armor", armor: "#6b4f36", head: "helmet", hand: "axe", costume: "merc" };
  if (/monk|priest|acolyte|scholar|archivist|sage/.test(n)) return { ...base, garment: "robe", top: pickOf(["#8a7a62", "#5a4a6a", "#4a5a6a"], name), bottom: "#3a3530", head: "hood", hand: "" };
  // (Mandalorian plates, a T of a visor, the clan's colour on them; a bounty hunter's the same plates under a helmet of their own)
  if (/bounty hunter|headhunter|mandalorian/.test(n)) return { ...base, garment: "armor", armor: pickOf(["#5f6f5a", "#8a8f96", "#6b4f36", "#3f5f7a"], name), head: "bounty", hand: "rifle", cape: pickOf(["#3a3530", "#5a2a2a"], name), pack: true, costume: /mandalorian/.test(n) ? "mando" : pickOf(["mando", "merc"] as CostumeStyle[], name, 6), second: pickOf(["#9b2a2a", "#d9b13c", "#2f4f8f", "#2b2f36"], name, 3) };
  if (/mercenar/.test(n)) return { ...base, garment: "armor", armor: pickOf(["#6f7448", "#59636d", "#7a5a3a"], name), head: pickOf(["helmet", ""], name) as Outfit["head"], hand: "rifle", costume: "merc", second: pickOf(["#9b2a2a", "#3a3530"], name, 3) };
  if (/guard|sentry|sentries|constable|watch|security|patrol|warden|enforcer/.test(n)) return { ...base, garment: "armor", armor: pickOf(["#59636d", "#4a5a6a", "#7b8794"], role || name), head: "helmet", hand: "rifle", costume: "merc", second: "#2b2f36" };
  if (/bartender|barkeep|cook|chef/.test(n)) return { ...base, garment: "apron", accent: "#e8dcc0", hand: /bartender|barkeep/.test(n) ? "tray" : "" };
  if (/medic|doctor|surgeon|healer/.test(n)) return { ...base, garment: "labcoat", top: white, bottom: "#5b6b8a", head: "", hand: "datapad" };
  if (/dignitary|governor|regent|queen|king|prince|duke|baron|chancellor/.test(n)) return { ...base, garment: "robe", top: pickOf(["#5a2a6a", "#7a2a3a", "#2a4a6a"], name), bottom: "#2b2f36", accent: "#d8b45a", head: "", hand: "", cape: pickOf(["#3a1a4a", "#6a1a2a"], name), belt: true };
  if (/chamberlain|steward|herald/.test(n)) return { ...base, garment: "coat", top: "#3a2a4a", accent: "#d8b45a", head: "", hand: "datapad", belt: true };
  if (/croupier/.test(n)) return { ...base, garment: "vest", top: "#e8e0d0", accent: "#9a2a3a", hand: "", belt: true };
  if (/mechanic|engineer|technician|tinker|repair|attendant|outfitter/.test(n)) {
    const top = pickOf(["#a0703a", "#5a6a7a", "#7a7a5a"], name);
    return { ...base, garment: "overalls", top, bottom: "", head: "", hand: "tool", belt: true, costume: "spacer", second: shade(top, 0.72) };
  }
  if (/dockmaster|ticket|clerk|agent|official/.test(n)) return { ...base, garment: "coat", top: pickOf(["#3d4856", "#4a3a3a"], name), accent: "#f0a03c", head: "cap", hand: "datapad" };
  // (a pilot in a flight suit, its flak vest and the box of its life support; the helmet on now and then)
  if (/pilot/.test(n)) return { ...base, garment: "flightsuit", top: pickOf(["#d9752b", "#d9752b", "#6b4f36", "#4a5a3a"], name), bottom: "", head: pickOf(["", "pilot"], name, 3) as Outfit["head"], hand: "pistol", belt: true, costume: "pilot", second: "#e9e4d8", accent: pickOf(["#b9423c", "#d9b13c", "#2f4f8f"], name, 4) };
  // (a smuggler's open vest over a shirt, a gun belt slung low, a stripe down the trousers)
  if (/smuggl|scoundrel|gambler/.test(n)) return { ...base, garment: "vest", top: "#e8e0d0", bottom: pickOf(["#2b3a55", "#2b2f36", "#4a3a2a"], name, 2), second: pickOf(["#1d1f24", "#4a3a2a", "#3a4a5a"], name), accent: pickOf(["#b9423c", "#d9b13c"], name, 5), hand: "pistol", belt: true, costume: "smuggler" };
  if (/thug|gang|enforcer|bruiser|brawl|pirate|raider/.test(n)) return { ...base, garment: "vest", accent: "#2b2522", second: "#2b2522", hand: "vibro", belt: true, costume: "smuggler" };
  if (/fence|spy|informant/.test(n)) return { ...base, garment: "robe", top: "#2b2f36", bottom: "#2b2f36", head: "hood", hand: "" };
  if (/merchant|trader|shop|vendor|dealer|seller|stallholder/.test(n)) return { ...base, garment: "coat", accent: base.accent, head: "", hand: "datapad", belt: true };
  if (/noble|aristocrat|governor|senator|crime lord|boss/.test(n)) return { ...base, garment: "robe", top: pickOf(["#5a2a6a", "#7a5a2a", "#2a4a6a"], name), bottom: "#2b2f36", accent: "#d8b45a", head: "", hand: "", cape: "#3a1a4a" };
  if (/captive|slave|prisoner/.test(n)) return { ...base, garment: "rags", top: "#8a7a62", bottom: "#5a4a3a", head: "", hand: "" };
  if (/musician|singer|performer|dancer/.test(n)) return { ...base, garment: pickOf(["tunic", "vest"], name) as Outfit["garment"], top: pickOf(["#7d3b4a", "#3a6a9a", "#9a6a3a"], name), head: "", hand: /musician/.test(n) ? "play" : "" };
  if (/scaveng|scrapper|farmer|settler|nomad/.test(n)) return { ...base, garment: "rags", top: pickOf(["#a08a6a", "#8a7a62"], name), head: "", hand: "", belt: true };
  if (/hunter/.test(n)) return { ...base, garment: "vest", accent: "#5a4a3a", hand: "rifle", belt: true, costume: "rebel", second: "#5a4a3a" };
  if (/player/.test(n)) return { ...base, garment: "jacket", top: "#7a4b2a", bottom: "#3d4856", accent: "#e8e0d0", head: "", hand: "pistol", belt: true, costume: "spacer", second: "#5a3a22" };
  const garment = pickOf(["tunic", "jacket", "tunic", "coat", "vest"], name || role, 1) as Outfit["garment"];
  // (a jacket is a spacer's, its patches darker; a vest a padded one of pockets over the shirt, in the accent's colour)
  return { ...base, garment, head: "", hand: "", ...(garment === "jacket" ? { costume: "spacer" as CostumeStyle, second: shade(top, 0.7) } : garment === "vest" ? { costume: "rebel" as CostumeStyle, second: base.accent } : {}) };
}

// A person, built standing on the origin facing +z, a little over a square tall for a human.
// Heights and widths follow the look; `skin`, `hair` and `eye` are this one's colours.
// A sculpted part drawn in the colours the person is dressed in, one geometry a region of it (interiors/body.ts REGIONS); `make` fits a copy
// Costume (2026-11-29; the user: "improve Armour/clothing to match REAL star wars aesthetics", then "Continue converting the full costume ... set"): a kit's pieces for
// each sculpted part, and its helmet or cap, once the file is in (tools/blender/build-armour.py, interiors/body.ts armourParts): `kit_<style>_<part>`. A bounty hunter's
// kit is the Mandalorian plates under a helmet of its own. A right-leg piece (a holster) is drawn on the right leg only
export type CostumePart = "torso" | "arm" | "fore" | "thigh" | "thighR" | "shin" | "helmet";
export type CostumeKit = { style: CostumeStyle } & Partial<Record<CostumePart, Part>>;
const COSTUME_PARTS: CostumePart[] = ["torso", "arm", "fore", "thigh", "thighR", "shin", "helmet"];
const COSTUME_FROM: Partial<Record<CostumeStyle, CostumeStyle>> = { merc: "mando" };
// (the kits of plates over a bodyglove: the body under them is the bodyglove's colour, the plates the armour's)
const PLATED = new Set<CostumeStyle>(["trooper", "mando", "merc"]);
export function costumeKit(style: CostumeStyle): CostumeKit | null {
  const a = armourParts();
  if (!a) return null;
  const from = COSTUME_FROM[style];
  const kit: CostumeKit = { style };
  for (const n of COSTUME_PARTS) {
    const p = a[`kit_${style}_${n}`]?.part ?? (from ? a[`kit_${from}_${n}`]?.part : undefined);
    if (p) kit[n] = p;
  }
  return COSTUME_PARTS.some((n) => kit[n]) ? kit : null;
}
// The colours of a kit's regions (build-armour.py REGIONS): 0 the plate in the armour's colour (moulded plastoid if pale, plated metal if dark: the dress its colour has),
// or a garment's own colour (the top's on the trunk and arms, the bottom's on the legs); 1 the dark of lenses, gaps and boots; 2 the grey metal of fittings; 3 the
// second colour (a vest, a tabard, the clan's mark); 4 leather; 5 a trim (a smuggler's stripe); 6 7 8 small lights. A helmet has its own paint
const KIT_LIGHTS: Record<number, { color: string; finish?: Finish }> = { 6: { color: "#e5484d", finish: "glow" }, 7: { color: "#5ad1ff", finish: "glow" }, 8: { color: "#f0c24b", finish: "glow" } };
export function costumeDress(style: CostumeStyle, part: CostumePart, o: Outfit): Record<number, { color: string; finish?: Finish }> {
  const plated = PLATED.has(style);
  const legs = part === "thigh" || part === "thighR" || part === "shin";
  const main = plated ? o.armor ?? "#e9edf0" : legs ? o.bottom || o.top : o.top;
  const out: Record<number, { color: string; finish?: Finish }> = {
    0: { color: main },
    1: { color: "#101215", finish: "sheen" },
    2: { color: "#7d848c", finish: "sheen" },
    3: { color: o.second ?? o.accent, finish: plated ? "sheen" : undefined },
    4: { color: "#4a3626" },
    5: { color: o.accent },
    ...KIT_LIGHTS,
  };
  if (part === "helmet") {
    if (style === "pilot") Object.assign(out, { 0: { color: "#e9e4d8", finish: "sheen" }, 3: { color: o.accent, finish: "sheen" } });
    // (a black helmet's lenses blacker and glossier than the shell, to be seen at all)
    else if (style === "tiepilot") Object.assign(out, { 0: { color: "#30333a", finish: "sheen" }, 1: { color: "#040506", finish: "sheen" }, 3: { color: "#8a9098", finish: "sheen" } });
    else if (style === "rebel") Object.assign(out, { 0: { color: o.second ?? "#d9d2c0", finish: "sheen" } });
    else if (style === "imperial") Object.assign(out, { 0: { color: o.top } });
    // (a death trooper's lenses are dark glass, not lit)
    if (o.head === "deathtrooper") Object.assign(out, { 1: { color: "#0b1510", finish: "sheen" }, 2: { color: "#3a3f46", finish: "sheen" } });
  }
  return out;
}
// The helmets that close over the face (no face is drawn under them), and those it shows under (a pilot's, a Rebel trooper's, a cap)
const CLOSED_HELMETS = new Set<string>(["trooper", "deathtrooper", "bounty", "helmet", "tiepilot"]);
const OPEN_HELMETS = new Set<string>(["pilot", "rebel", "cap"]);

export function sculpt(k: Kit, part: Part, dressed: Record<number, { color: string; finish?: Finish }>, make: (g: THREE.BufferGeometry) => THREE.BufferGeometry, o: PartOptions = {}) {
  for (const [region, g] of Object.entries(part)) {
    const d = dressed[Number(region)];
    if (d) k.add(make(g), d.color, { ...o, finish: d.finish });
  }
}

export function buildHumanoid(k: Kit, look: Look, o: Outfit, skin: string, hair: string, eye: string, seed = 0, attach: Attach[] = [], fem = false) {
  const b = look.bulk;
  const fur = look.fur;
  const flesh = fur && hair ? hair : skin;
  const armored = o.garment === "armor";
  const plate = o.armor ?? "#e9edf0";
  // (the bodyglove under plates: black under a trooper's, a dark flight suit under Mandalorian or a bounty hunter's plates)
  const under = o.costume === "mando" || o.costume === "merc" ? "#2b2f36" : "#1b1d21";
  const bare = o.garment === "bare";
  const robe = o.garment === "robe";
  const suit = o.garment === "flightsuit" || o.garment === "overalls";
  // (armour and clothes as costume, 2026-11-29: where the kit is in (tools/blender/build-armour.py) its pieces are drawn over the body: plates over a bodyglove that
  // shows between them, instead of the body dressed in the plate's colour with boxes on it; a garment's vest, tabards, harness, belts and boots over its clothes)
  const costume = o.costume && !look.machine ? costumeKit(o.costume) : null;
  const plated = !!costume && PLATED.has(costume.style);
  const legs = plated ? under : armored ? plate : bare ? flesh : suit ? o.top : o.bottom;
  const torsoColor = plated ? under : armored ? shade(plate, 0.9) : bare ? flesh : o.top;
  const sleeve = plated ? under : armored ? plate : bare || o.garment === "vest" ? flesh : o.top;
  const hipW = 0.085 * b;
  const prosLeg = attach.find((a) => a.slot === "legL");
  // The textured finishes this person's colours are dressed in (Kit.dress): skin (fur, scales, a carapace, a droid's plating), the weave
  // of the clothes, leather boots, belts and straps, and armour plate
  const before = k.dress;
  const LEATHER = ["#2a2420", "#2b2522", "#4a3626", "#8a7356", "#3a2c20"];
  const woven = o.garment === "robe" || o.garment === "rags";
  const suited = o.garment === "flightsuit" || !!o.suit;
  k.dress = {
    ...Object.fromEntries([o.top, o.bottom, o.accent, o.second, o.cape, armored ? under : undefined].filter((c): c is string => !!c).map((c) => [c, "fabric" as Finish])),
    ...Object.fromEntries(LEATHER.map((c) => [c, "leather" as Finish])),
    // (a robe, a cloak and rags in a coarse weave; an armour's undersuit and a flight suit in a ribbed, quilted stuff)
    ...(woven ? Object.fromEntries([o.top, o.bottom].map((c) => [c, "weave" as Finish])) : {}),
    ...(o.cape ? { [o.cape]: "weave" as Finish } : {}),
    ...(armored || plated ? { [under]: "mesh" as Finish } : {}),
    ...(suited ? { [o.top]: "mesh" as Finish } : {}),
    // (pale armour is moulded plastoid in plates, a darker one is plated metal)
    ...(armored || plated ? { [plate]: (luminance(plate) > 0.5 ? "shell" : "plate") as Finish } : {}),
    ...(hair ? { [hair]: (fur ? "fur" : "hair") as Finish } : {}),
    // (a prosthetic limb is plated like a droid, its joints show their works)
    ...(prosLeg || attach.some((a) => a.slot === "armR") ? { "#8a949e": "droid" as Finish, "#59636d": "cyber" as Finish } : {}),
    [skin]: look.machine ? "droid" : look.carapace ? "plate" : look.scales ? "scales" : "skin",
  };
  k.group(undefined, undefined, look.scale, () => {
    // Legs and feet
    // (jointed at the knee, 2026-10-30: the thigh swings from the hip and the shin, with the foot, bends at the knee)
    const knee = (s: number): V3 => [s * hipW * 1.05, 0.31, 0.025];
    // (the sculpted parts of interiors/body.ts where they are loaded and this body needs nothing special of its leg)
    const sculpted = bodyParts();
    k.pair((s) => k.limb(s > 0 ? LIMB.legL : LIMB.legR, [s * hipW, 0.56, 0], () => {
      const metalLeg = !!prosLeg && s > 0;
      const molded = !!sculpted && !metalLeg;
      const thighFit = (g: THREE.BufferGeometry) => fitLimb(g, { from: [s * hipW, 0.56, 0], to: knee(s), nominal: NOMINAL.thigh!, bulk: b, side: s > 0 ? 1 : -1 });
      if (molded) {
        sculpt(k, sculpted!.thigh, { 0: { color: legs, finish: armored && !plated ? "sheen" : "matte" } }, thighFit);
        if (costume?.thigh) sculpt(k, costume.thigh, costumeDress(costume.style, "thigh", o), thighFit);
        if (costume?.thighR && s < 0) sculpt(k, costume.thighR, costumeDress(costume.style, "thighR", o), thighFit);
      } else k.tube([[s * hipW, 0.56, 0], [s * hipW * 1.03, 0.44, 0.012], knee(s)], (t) => (0.064 - t * 0.01) * b, metalLeg ? "#8a949e" : legs, { along: 5, around: 7, finish: armored || metalLeg ? "sheen" : "matte" });
      if (!molded) k.sphere(0.054 * b, metalLeg ? "#59636d" : legs, { at: knee(s), seg: [8, 6], finish: armored || metalLeg ? "sheen" : "matte" });
      if (armored && !(molded && plated)) {
        k.capsule(0.056 * b, 0.1, plate, { at: [s * hipW, 0.43, 0.014], finish: "sheen", seg: 8 });
        k.sphere(0.046 * b, under, { at: [s * hipW * 1.05, 0.31, 0.03], seg: [8, 6] });
      }
      const shinFrom = k.parts.length;
      k.limb(s > 0 ? LIMB.shinL : LIMB.shinR, knee(s), () => {
      // A leg of metal where there is a prosthesis, drawn over with the model
      if (metalLeg) alongLimb(k, prosLeg!, knee(s), [s * hipW, 0.05, 0.01], "x");
      const boot = o.boots ? "#2b2f36" : bare ? flesh : armored ? plate : o.garment === "uniform" ? "#15171b" : "#2a2420";
      const bootFinish: Finish = armored || o.garment === "uniform" || o.boots ? "sheen" : "matte";
      const shinFit = (g: THREE.BufferGeometry) => fitLimb(g, { from: knee(s), to: [s * hipW, 0.08, -0.01], nominal: NOMINAL.shin!, bulk: b, side: s > 0 ? 1 : -1 });
      if (molded) {
        sculpt(k, sculpted!.shin, { 0: { color: legs, finish: armored && !plated ? "sheen" : "matte" }, 1: { color: plated ? under : boot, finish: bootFinish } }, shinFit);
        if (costume?.shin) sculpt(k, costume.shin, costumeDress(costume.style, "shin", o), shinFit);
      } else {
        k.tube([knee(s), [s * hipW * 1.02, 0.19, 0.01], [s * hipW, 0.08, -0.01]], (t) => (0.054 - t * 0.01) * b, metalLeg ? "#8a949e" : legs, { along: 5, around: 7, finish: armored || metalLeg ? "sheen" : "matte" });
        k.box([0.1 * b, 0.09, 0.2], boot, { at: [s * hipW, 0.045, 0.03], round: 0.035, finish: bootFinish });
      }
      if ((o.garment === "uniform" || o.boots) && !(molded && costume?.shin)) k.cyl(0.05 * b, 0.2, boot, { at: [s * hipW, 0.16, 0], seg: 10, finish: "sheen" });
      // Rocket boots: a thruster at each heel, glowing
      if (o.boots === "rocket") {
        k.cyl(0.032 * b, 0.07, "#59636d", { at: [s * hipW, 0.06, -0.09], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" });
        k.sphere(0.022 * b, "#ffb347", { at: [s * hipW, 0.06, -0.13], finish: "glow", seg: [6, 5] });
      }
      // a shin guard
      if (armored && !(molded && plated)) k.capsule(0.05 * b, 0.1, plate, { at: [s * hipW, 0.19, 0.02], finish: "sheen", seg: 8 });
      });
      // (2026-12-27) The foot turns at the ankle: what the shin has below it goes with the foot (the seam stretches as a boot's does)
      const foot = s > 0 ? LIMB.footL : LIMB.footR;
      k.limb(foot, [s * hipW, 0.08, -0.01], () => {});
      const ankle = k.pointOf([0, 0.085, 0])[1];
      k.reassign(shinFrom, (v) => (v.y < ankle ? foot : -1));
    }));
    // A robe or a coat falls from the waist, each side of its skirt on a limb that goes with the thigh under it (interiors/limbs.ts clothSwing); a tail behind
    const skirtFrom = k.parts.length;
    if (robe) k.lathe([[0.27 * b, 0.03], [0.28 * b, 0.06], [0.22 * b, 0.28], [0.175 * b, 0.5], [0.15 * b, 0.62]], o.bottom, { seg: 16, scale: [1, 1, 0.85] });
    if (o.garment === "coat" || o.garment === "labcoat") k.lathe([[0.21 * b, 0.28], [0.2 * b, 0.32], [0.17 * b, 0.5], [0.15 * b, 0.62]], o.top, { seg: 14, scale: [1, 1, 0.8] });
    if (o.garment === "rags") k.lathe([[0.19 * b, 0.36], [0.18 * b, 0.4], [0.16 * b, 0.5], [0.145 * b, 0.6]], shade(o.top, 0.85), { seg: 9, scale: [1, 1, 0.8] });
    if (k.parts.length > skirtFrom) {
      k.limb(LIMB.skirtR, [-hipW, 0.56, 0], () => {});
      k.limb(LIMB.skirtL, [hipW, 0.56, 0], () => {});
      const waist = k.pointOf([0, 0.5, 0])[1];
      k.reassign(skirtFrom, (v) => (v.y > waist ? -1 : v.x > 0 ? LIMB.skirtL : LIMB.skirtR));
    }
    if (look.tail) k.tube([[0, 0.55, -0.08], [0, 0.38, -0.25], [0.04, 0.12, -0.4], [0.1, 0.03, -0.58]], (t) => 0.05 * (1 - t * 0.7) * b, flesh, { along: 12, around: 7 });
    const capeFrom = k.parts.length;
    if (o.cape) k.lathe([[0.3 * b, 0.1], [0.24 * b, 0.4], [0.2 * b, 0.95]], o.cape, { seg: 14, start: Math.PI / 2 + 0.25, arc: Math.PI - 0.5, finish: "cloth", at: [0, 0, -0.02] });
    if (o.cape) {
      k.limb(LIMB.cape, [0, 0.93, -0.1], () => {});
      k.reassign(capeFrom, () => LIMB.cape);
    }
    // Everything above the hips, leaning forward when the species is hunched
    // (the trunk turns at the small of the back: interiors/skeleton.ts LIMB.chest)
    k.limb(LIMB.chest, [0, 0.6, 0], () => k.group([0, 0.56, 0], look.hunched ? [0.32, 0, 0] : undefined, undefined, () => upper(k, look, o, { b, flesh, torsoColor, sleeve, plate, under, armored, bare, hair, skin, eye, seed, attach, fem, costume, plated })));
    // Kits, tools and gear worn on the hips, the back, the belt and the shoulder, where this species has them (interiors/anchors.ts)
    for (const a of attach) {
      if (a.slot === "hipR" || a.slot === "hipL" || a.slot === "back" || a.slot === "belt" || a.slot === "shoulder") {
        const { at, rot } = bodyAnchor(a.slot, { bulk: b, hunched: look.hunched, wings: look.wings, longNeck: look.longNeck });
        k.addModel(a.geometry, { at, rot, scale: a.scale });
      }
    }
  });
  k.dress = before;
}

// A model lying along a limb: its `axis` end (the hand or foot, +x for the prostheses) at `to`, its other end at `from`, scaled to the
// length between them
function alongLimb(k: Kit, a: Attach, from: V3, to: V3, axis: "x") {
  const before = k.restyle;
  k.restyle = { ...before, sheen: "droid", matte: "cyber" };
  alongLimbDrawn(k, a, from, to, axis);
  k.restyle = before;
}
function alongLimbDrawn(k: Kit, a: Attach, from: V3, to: V3, axis: "x") {
  const g = a.geometry;
  g.boundingBox ?? g.computeBoundingBox();
  const length = g.boundingBox!.max.x - g.boundingBox!.min.x;
  const [p, q] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const dir = q.clone().sub(p);
  const scale = dir.length() / Math.max(length, 0.01);
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(axis === "x" ? 1 : 0, 0, 0), dir.normalize()));
  const mid = p.add(q).multiplyScalar(0.5);
  k.addModel(g, { at: [mid.x, mid.y, mid.z], rot: [e.x, e.y, e.z], scale });
}

// A held weapon or shield set on a hand: `grip` is how far along it (0 the rear, 1 the muzzle or point) the hand takes it, unless the model
// says where its own grip is (its `grip` socket), when the hand closes there exactly
// A bow (its catalogue model held as a bow) stands upright in the left hand held out toward the target, the right hand at the string
// (2026-12-03, the user: "bows are held in the wrong orientation": it lay along the line of the shot, held like a gun)
const isBow = (a?: Attach) => !!a?.name && modelInfo(a.name)?.meta.hand === "bow";
// (its string is drawn apart, pulled back by the drawing hand: the model's own is taken out, and where it is tied marked: BowString)
const STRUNG = new WeakMap<THREE.BufferGeometry, ReturnType<typeof bowString>>();
function bowInHand(k: Kit, a: Attach, hand: V3, dir: V3) {
  const { at, rot } = bowAt(hand, dir, a.scale, a.grip);
  if (!STRUNG.has(a.geometry)) STRUNG.set(a.geometry, bowString(a.geometry));
  const s = STRUNG.get(a.geometry);
  k.addModel(s?.body ?? a.geometry, { at, rot, scale: a.scale });
  // (its arrow leaves from the hand on the grip)
  k.mark("muzzle", hand);
  if (!s) return;
  const place = (p: V3): V3 => { const v = new THREE.Vector3(...p).multiplyScalar(a.scale).applyEuler(new THREE.Euler(...rot)).add(new THREE.Vector3(...at)); return [v.x, v.y, v.z]; };
  k.mark("stringTop", place(s.top), "#" + new THREE.Color(...s.color).getHexString());
  k.mark("stringBottom", place(s.bottom), s.glow ? "glow" : "cord");
}
// A dart is held point first, between the fingers by the ear when it is cocked to throw (2026-12-03, the user: "vibrodarts are held
// back-to-front": held as a knife is, point up from the fist, the cocked arm turned its point back over the shoulder). In the rest pose
// the point is down and back; the cocked forearm (interiors/limbs.ts, hold "throw") turns it to the target
const DART_HOLD: V3 = [0, -0.82, -0.6];

function inHand(k: Kit, a: Attach, hand: V3, dir: V3, grip: number, blade?: string, gun = false) {
  const g = a.geometry;
  g.boundingBox ?? g.computeBoundingBox();
  const length = g.boundingBox!.max.z - g.boundingBox!.min.z;
  const { at, rot } = holdAt(hand, dir, length, a.scale, grip, a.grip);
  k.addModel(g, { at, rot, scale: a.scale });
  if (a.slot !== "weapon") return;
  const box = g.boundingBox!;
  const m = new THREE.Vector3(...(a.muzzle ?? [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.max.z])).multiplyScalar(a.scale).applyEuler(new THREE.Euler(...rot)).add(new THREE.Vector3(...at));
  // (a saber's model: its blade, from the hand to the point, lights what is round it; the first one held is where the shots leave)
  if (blade && a.name?.startsWith("saber-")) k.markBlade(hand, [m.x, m.y, m.z], blade);
  if (!k.marks.muzzle) k.mark("muzzle", [m.x, m.y, m.z]);
  // A gun's sight line (2026-12-03: limbs.ts gunArms holds it by its sights): its `eye` socket (where the eye looks along it; a model without one, over its
  // back at a quarter of its length), a point further along the line, one above the eye, the end of its stock, and where the left hand goes
  if (!gun) return;
  const e = a.eye ?? [(box.min.x + box.max.x) / 2, box.max.y + 0.01, box.min.z + (box.max.z - box.min.z) * 0.28];
  const place = (p: V3): V3 => { const v = new THREE.Vector3(...p).multiplyScalar(a.scale).applyEuler(new THREE.Euler(...rot)).add(new THREE.Vector3(...at)); return [v.x, v.y, v.z]; };
  k.mark("gunEye", place(e));
  k.mark("gunAxis", place([e[0], e[1], e[2] + 0.1]));
  k.mark("gunUp", place([e[0], e[1] + 0.05, e[2]]));
  // (the butt: the middle of the gun's rear face, the last few hundredths of its length, which is what is pressed into the shoulder)
  const pos = g.attributes.position as THREE.BufferAttribute;
  // (across, the middle of the rear face too, not of the whole gun: a magazine on one side puts the gun's own middle off its stock)
  let [lo, hi, left, right] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) <= box.min.z + (box.max.z - box.min.z) * 0.03) { lo = Math.min(lo, pos.getY(i)); hi = Math.max(hi, pos.getY(i)); left = Math.min(left, pos.getX(i)); right = Math.max(right, pos.getX(i)); }
  k.mark("gunButt", place([left <= right ? (left + right) / 2 : (box.min.x + box.max.x) / 2, lo <= hi ? (lo + hi) / 2 : (box.min.y + box.max.y) / 2, box.min.z]));
  if (a.offHand) k.mark("gunOffHand", place(a.offHand));
}

interface Body { b: number; flesh: string; torsoColor: string; sleeve: string; plate: string; under: string; armored: boolean; bare: boolean; hair: string; skin: string; eye: string; seed: number; attach: Attach[]; fem?: boolean; costume?: CostumeKit | null; plated?: boolean }

export function upper(k: Kit, look: Look, o: Outfit, p: Body) {
  const { b, flesh, torsoColor, sleeve, plate, armored } = p;
  // Hips and the trunk: a turned body, flattened front to back (the sculpted trunk, hips and neck where they are loaded)
  const hipColor = armored ? plate : o.garment === "flightsuit" || o.garment === "overalls" ? o.top : p.bare ? flesh : o.bottom;
  const parts = bodyParts();
  // (a woman's own trunk where she wears no kit over it: body.glb torso_f; a kit's pieces are fitted to the other)
  const trunk = parts && p.fem && !p.costume?.torso ? parts.more?.torso_f?.part ?? parts.torso : parts?.torso;
  if (parts && trunk) {
    sculpt(k, trunk, { 0: { color: torsoColor, finish: armored && !p.plated ? "sheen" : "matte" }, 1: { color: p.plated ? p.under : hipColor, finish: armored && !p.plated ? "sheen" : "matte" }, 2: { color: (armored || p.plated) && o.head ? p.under : flesh } }, (g) => fitBlock(g, [b, 1, b]));
    if (p.costume?.torso) sculpt(k, p.costume.torso, costumeDress(p.costume.style, "torso", o), (g) => fitBlock(g, [b, 1, b]));
  } else {
    k.box([0.3 * b, 0.14, 0.19], hipColor, { round: 0.05, finish: armored ? "sheen" : "matte" });
    k.lathe([[0.13 * b, 0], [0.14 * b, 0.06], [0.16 * b, 0.16], [0.185 * b, 0.26], [0.19 * b, 0.32], [0.15 * b, 0.39], [0.06, 0.43], [0, 0.43]], torsoColor, { scale: [1, 1, 0.62], seg: 12, finish: armored ? "sheen" : "matte" });
  }
  // A garment worn over the trunk, following its curve, open at the front by `gap` either side
  // (on a woman's trunk, its curve: in at the waist, out at the bust, deeper there front to back)
  const wrap = (color: string, gap: number, from = 0.03, to = 0.39, front = 0) => {
    const r = p.fem && !p.costume?.torso
      ? (y: number) => (y < 0.06 ? 0.148 : y < 0.16 ? 0.148 - (y - 0.06) * 0.15 : y < 0.26 ? 0.133 + (y - 0.16) * 0.5 : y < 0.32 ? 0.183 : 0.183 - (y - 0.32) * 0.5) * b * 1.04
      : (y: number) => (y < 0.06 ? 0.15 : y < 0.16 ? 0.15 + (y - 0.06) * 0.2 : y < 0.26 ? 0.17 + (y - 0.16) * 0.25 : y < 0.32 ? 0.197 : 0.197 - (y - 0.32) * 0.5) * b * 1.04;
    const ys = [from, 0.06, 0.11, 0.16, 0.21, 0.26, 0.32, to].filter((y) => y >= from && y <= to);
    k.lathe(ys.map((y) => [r(y), y] as [number, number]), color, { scale: [1, 1, p.fem && !p.costume?.torso ? 0.73 : 0.64], seg: 16, start: front + gap, arc: Math.PI * 2 - gap * 2, finish: "cloth" });
  };
  // What is worn over it (a kit's own pieces are on the trunk already: its vest, harness, chest box, plates)
  const front = 0.12 * b;
  const kitted = !!parts && !!p.costume?.torso;
  if (!kitted) switch (o.garment) {
    case "armor":
      // Medium and heavy armour carries pauldrons, heavy ones a back plate
      if (o.weight === "medium" || o.weight === "heavy") k.pair((s) => k.sphere((o.weight === "heavy" ? 0.085 : 0.07) * b, plate, { at: [s * 0.2 * b, 0.37, 0], scale: [1.05, 0.75, 1.15], finish: "sheen", seg: [8, 6] }));
      if (o.weight === "heavy") k.box([0.26 * b, 0.26, 0.04], shade(plate, 0.85), { at: [0, 0.22, -0.11 * b], round: 0.02, finish: "sheen" });
      k.box([0.32 * b, 0.19, 0.2 * b], plate, { at: [0, 0.27, 0.01], round: 0.07, finish: "sheen" });
      k.box([0.24 * b, 0.11, 0.17 * b], plate, { at: [0, 0.12, 0.01], round: 0.05, finish: "sheen" });
      k.torus(0.15 * b, 0.025, plate, { at: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.65, 1], finish: "sheen", seg: [6, 18] });
      k.box([0.07, 0.05, 0.04], o.accent, { at: [0.08 * b, 0.32, front + 0.02], round: 0.015, finish: "sheen" });
      break;
    case "vest":
      wrap(o.accent, 0.35);
      break;
    case "jacket":
      k.box([0.07 * b, 0.33, 0.02], o.accent, { at: [0, 0.2, front - 0.004], round: 0.01 });
      wrap(o.top, 0.22, 0.03, 0.4);
      break;
    case "apron":
      k.lathe([[0.155 * b, -0.3], [0.15 * b, -0.1], [0.152 * b, 0.0], [0.17 * b, 0.16], [0.19 * b, 0.27], [0.18 * b, 0.32]], o.accent, { scale: [1, 1, 0.68], seg: 12, start: -0.85, arc: 1.7, finish: "cloth" });
      break;
    case "uniform":
      k.pair((s) => k.box([0.012, 0.3, 0.02], shade(o.top, 0.75), { at: [s * 0.03, 0.2, front + 0.004] }));
      for (let i = 0; i < 3; i++) k.box([0.022, 0.016, 0.01], ["#e5484d", "#5ad1ff", "#f0c24b"][i], { at: [0.06 * b + i * 0.026, 0.3, front + 0.008], finish: "glow" });
      break;
    case "flightsuit":
      k.box([0.16 * b, 0.12, 0.06], o.top === "#1d1f24" ? "#3a3f46" : "#d9d2c0", { at: [0, 0.28, front + 0.02], round: 0.02, finish: "sheen" });
      k.pair((s) => k.box([0.025, 0.36, 0.02], "#2b2f36", { at: [s * 0.07 * b, 0.21, front + 0.008] }));
      break;
    case "overalls":
      k.pair((s) => k.box([0.03, 0.3, 0.02], shade(o.top, 0.8), { at: [s * 0.07 * b, 0.25, front + 0.006] }));
      k.box([0.18 * b, 0.12, 0.02], shade(o.top, 0.9), { at: [0, 0.16, front + 0.006], round: 0.01 });
      break;
    case "labcoat":
    case "coat":
      k.box([0.05 * b, 0.33, 0.02], o.garment === "labcoat" ? "#5b6b8a" : o.accent, { at: [0, 0.2, front + 0.003] });
      if (o.accent === "#f0a03c") k.torus(0.155 * b, 0.012, o.accent, { at: [0, 0.22, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.66, 1], finish: "glow", seg: [4, 18] });
      break;
  }
  if ((o.belt || o.garment === "tunic" || o.garment === "robe" || o.garment === "rags") && !kitted) k.torus(0.142 * b, 0.022, o.garment === "rags" ? "#8a7356" : "#2b2522", { at: [0, 0.05, 0], rot: [Math.PI / 2, 0, 0], scale: [1, 0.66, 1], seg: [6, 18] });
  if (o.hand === "tool" || o.garment === "overalls") for (let i = 0; i < 3; i++) k.box([0.04, 0.06, 0.03], ["#7b8794", "#f0a03c", "#59636d"][i], { at: [-0.1 + i * 0.1, 0.02, front - 0.01], round: 0.01, finish: "sheen" });
  if (o.bandolier) {
    k.torus(0.2 * b, 0.022, "#4a3626", { at: [0, 0.22, 0], rot: [Math.PI / 2, 0.7, 0], scale: [1, 0.62, 1], seg: [5, 20] });
    for (let i = 0; i < 4; i++) k.box([0.03, 0.035, 0.02], "#9aa3ad", { at: [-0.08 + i * 0.055, 0.12 + i * 0.06, front + 0.01], rot: [0, 0, -0.7], finish: "sheen" });
  }
  if (o.pack) k.box([0.22 * b, 0.26, 0.1], armored ? shade(p.plate, 0.85) : o.suit ? shade(o.accent, 0.8) : "#4a4f3a", { at: [0, 0.24, -0.13 * b], round: 0.04, finish: "sheen" });
  // A sealed suit's fittings: a control panel on the chest; the tanks of a space suit, the hoses of a diving suit, a hazard suit's filter
  if (o.suit) {
    k.box([0.12 * b, 0.09, 0.03], "#2b2f36", { at: [0, 0.27, front + 0.012], round: 0.01, finish: "sheen" });
    k.box([0.08 * b, 0.02, 0.02], C.glow, { at: [0, 0.285, front + 0.03], finish: "glow" });
    if (o.suit === "space") k.pair((s) => k.cyl(0.05, 0.28, "#c9ccd2", { at: [s * 0.08 * b, 0.3, -0.19 * b], seg: 10, finish: "sheen" }));
    if (o.suit === "diving") k.pair((s) => k.tube([[s * 0.05 * b, 0.42, 0.0], [s * 0.13 * b, 0.32, front + 0.05], [s * 0.07 * b, 0.18, front + 0.05]], 0.012, "#b9893a", { along: 8, around: 5, finish: "sheen" }));
    if (o.suit === "hazard") k.cyl(0.035, 0.12, "#59636d", { at: [0.08 * b, 0.36, front + 0.02], seg: 8, finish: "sheen" });
  }
  // What is worn on the trunk and at the throat (a vest, an amulet, a collar), fitted to the build (interiors/anchors.ts)
  for (const a of p.attach) {
    if ((a.slot !== "torso" && a.slot !== "neck") || !a.name) continue;
    const fit = torsoFit(a.name, modelInfo(a.name)?.box ?? [-0.05, -0.05, -0.05, 0.05, 0.05, 0.05], b);
    if (fit) k.addModel(a.geometry, { at: fit.at, rot: fit.rot, scale: fit.scale * a.scale });
  }
  if (look.wings) k.pair((s) => {
    const wing = new THREE.Shape();
    wing.moveTo(0, 0);
    wing.quadraticCurveTo(0.25, 0.25, 0.5, 0.35);
    wing.quadraticCurveTo(0.35, 0.05, 0.4, -0.15);
    wing.quadraticCurveTo(0.2, -0.05, 0, -0.1);
    k.extrude(wing, 0.01, shade(flesh, 0.8), { at: [s * 0.06, 0.3, -0.12], rot: [0, s > 0 ? -0.5 : Math.PI + 0.5, 0], finish: "cloth" });
  });
  // Arms, posed for what is in the hand
  const sh = 0.34;
  const poses: Record<string, { r: V3[]; l: V3[] }> = {
    // A long gun is built shouldered and aimed (2026-10-30); carried, the arms lower it to the low ready (interiors/limbs.ts humanPose)
    // A bow is drawn: the left arm out straight toward the target holding it, the right hand back by the chin at the string (2026-12-03)
    bow: { r: [[-0.2 * b, sh, 0], [-0.3 * b, 0.36, -0.12], [-0.08 * b, 0.4, 0.04]], l: [[0.2 * b, sh, 0], [0.12 * b, 0.33, 0.19], [0.03 * b, 0.32, 0.4]] },
    rifle: { r: [[-0.2 * b, sh, 0], [-0.26 * b, 0.16, 0.06], [-0.11 * b, 0.27, 0.2]], l: [[0.2 * b, sh, 0], [0.14 * b, 0.19, 0.16], [-0.02 * b, 0.26, 0.36]] },
    bowcaster: { r: [[-0.2 * b, sh, 0], [-0.26 * b, 0.16, 0.06], [-0.11 * b, 0.27, 0.2]], l: [[0.2 * b, sh, 0], [0.14 * b, 0.19, 0.16], [-0.02 * b, 0.26, 0.36]] },
    saber: { r: [[-0.2 * b, sh, 0], [-0.24 * b, 0.13, 0.06], [-0.12, 0.05, 0.2]], l: [[0.2 * b, sh, 0], [0.19 * b, 0.13, 0.08], [-0.06, 0.06, 0.21]] },
    // A double blade is held in both hands, one behind the other along it (the staff's long way: the left hand on the staff behind the right)
    // (the hands are `STAFF_ARMS` of interiors/saberplay.ts, from which limbs.ts reaches the left hand to the hilt wherever the staff is turned)
    saber2: { r: [[-0.2 * b, sh, 0], STAFF_ARMS.right.elbow, STAFF_ARMS.right.hand], l: [[0.2 * b, sh, 0], STAFF_ARMS.left.elbow, STAFF_ARMS.left.hand] },
    // Two blades, one in each hand, the left a mirror of the right
    dual: { r: [[-0.2 * b, sh, 0], [-0.24 * b, 0.13, 0.06], [-0.12, 0.05, 0.2]], l: [[0.2 * b, sh, 0], [0.24 * b, 0.13, 0.06], [0.12, 0.05, 0.2]] },
    tray: { r: [[-0.2 * b, sh, 0], [-0.24 * b, 0.12, -0.01], [-0.22 * b, 0.12, 0.2]], l: [[0.2 * b, sh, 0], [0.25 * b, 0.12, -0.02], [0.25 * b, -0.06, 0.06]] },
    datapad: { r: [[-0.2 * b, sh, 0], [-0.24 * b, 0.12, 0], [-0.1, 0.12, 0.17]], l: [[0.2 * b, sh, 0], [0.24 * b, 0.12, 0], [0.06, 0.13, 0.17]] },
    // Playing an instrument held out in front of the chest in both hands (what a band plays: interiors/gear.ts, `Hand` "play")
    play: { r: [[-0.2 * b, sh, 0], [-0.21 * b, 0.17, 0.07], [-0.07, 0.2, 0.2]], l: [[0.2 * b, sh, 0], [0.2 * b, 0.2, 0.11], [0.09, 0.22, 0.25]] },
  };
  const hang = { r: [[-0.2 * b, sh, 0], [-0.25 * b, 0.12, -0.02], [-0.25 * b, -0.06, 0.06]] as V3[], l: [[0.2 * b, sh, 0], [0.25 * b, 0.12, -0.02], [0.25 * b, -0.06, 0.06]] as V3[] };
  const wielded = p.attach.find((a) => a.slot === "weapon");
  const bow = o.hand === "bow" || isBow(wielded);
  let pose = poses[o.kit === "dual" ? "dual" : bow ? "bow" : o.hand] ?? hang;
  // The second hand of a two-handed weapon closes on the weapon's own `off_hand` socket, where an arm can reach it
  if (!bow && wielded?.offHand && (o.hand === "rifle" || o.hand === "bowcaster" || o.hand === "play")) {
    const [right, left] = [pose.r[2], pose.l[2]];
    wielded.geometry.boundingBox ?? wielded.geometry.computeBoundingBox();
    const length = wielded.geometry.boundingBox!.max.z - wielded.geometry.boundingBox!.min.z;
    const off = offHandAt(right, [left[0] - right[0], left[1] - right[1], left[2] - right[2]], length, wielded.scale, 0.3, wielded.grip, wielded.offHand, pose.l[0]);
    if (off) pose = { r: pose.r, l: [pose.l[0], pose.l[1], off] };
  }
  const glove = o.gloves ? "#2b2f36" : armored || p.plated ? p.under : p.bare || o.garment !== "uniform" ? flesh : "#15171b";
  // Each arm turns at the shoulder and its forearm at the elbow; what the right hand holds turns at the wrist (interiors/limbs.ts)
  for (const [i, arm] of [pose.r, pose.l].entries()) {
    const s = i ? 1 : -1;
    const shoulder: V3 = [s * 0.19 * b, sh, 0];
    k.limb(i ? LIMB.armL : LIMB.armR, shoulder, () => {
    // An arm of metal where there is a prosthesis, drawn over with the model
    const metal = !i && !!p.attach.find((a) => a.slot === "armR");
    const prosthesis = !i ? p.attach.find((a) => a.slot === "armR") : undefined;
    const elbow = arm[1];
    const molded = !!parts && !metal;
    const armFit = (g: THREE.BufferGeometry, from: V3, to: V3, nominal: number) => fitLimb(g, { from, to, nominal, bulk: b, side: s > 0 ? 1 : -1 });
    k.sphere((molded ? 0.054 : 0.062) * b, armored && !p.plated ? plate : sleeve, { at: shoulder, seg: [8, 6], finish: armored && !p.plated ? "sheen" : "matte" });
    if (molded) {
      sculpt(k, parts!.arm, { 0: { color: sleeve, finish: armored && !p.plated ? "sheen" : "matte" } }, (g) => armFit(g, arm[0], elbow, NOMINAL.arm!));
      if (p.costume?.arm) sculpt(k, p.costume.arm, costumeDress(p.costume.style, "arm", o), (g) => armFit(g, arm[0], elbow, NOMINAL.arm!));
    } else k.tube([arm[0], [(arm[0][0] + elbow[0]) / 2, (arm[0][1] + elbow[1]) / 2, (arm[0][2] + elbow[2]) / 2], elbow], (t) => (0.05 - t * 0.006) * b, metal ? "#8a949e" : sleeve, { along: 4, around: 6, finish: armored || metal ? "sheen" : "matte" });
    if (!molded) k.sphere(0.044 * b, armored ? p.under : metal ? "#59636d" : sleeve, { at: elbow, seg: [8, 6], finish: metal ? "sheen" : undefined });
    k.limb(i ? LIMB.foreL : LIMB.foreR, elbow, () => {
    if (prosthesis) alongLimb(k, prosthesis, elbow, arm[2], "x");
    if (molded) {
      sculpt(k, parts!.fore, { 0: { color: sleeve, finish: armored && !p.plated ? "sheen" : "matte" }, 1: { color: glove, finish: o.gloves ? "sheen" : undefined } }, (g) => armFit(g, elbow, arm[2], NOMINAL.fore!));
      if (p.costume?.fore) sculpt(k, p.costume.fore, costumeDress(p.costume.style, "fore", o), (g) => armFit(g, elbow, arm[2], NOMINAL.fore!));
    } else {
      k.tube([elbow, [(elbow[0] + arm[2][0]) / 2, (elbow[1] + arm[2][1]) / 2, (elbow[2] + arm[2][2]) / 2], arm[2]], (t) => (0.044 - t * 0.008) * b, metal ? "#8a949e" : sleeve, { along: 4, around: 6, finish: armored || metal ? "sheen" : "matte" });
      k.sphere((o.gloves ? 0.05 : 0.044) * b, metal ? "#59636d" : glove, { at: arm[2], scale: [0.85, 1.1, 0.95], seg: [7, 5], finish: o.gloves ? "sheen" : undefined });
    }
    // (where the left hand is, for a gun held in both: limbs.ts gunArms)
    if (i) k.mark("handL", arm[2]);
    // Shock gloves crackle at the knuckles
    if (o.gloves === "shock") k.sphere(0.02 * b, "#7fe3ff", { at: [arm[2][0], arm[2][1], arm[2][2] + 0.04], finish: "glow", seg: [6, 4] });
    // What the hands hold: the weapon in the right (turned at the wrist), a shield on the left forearm
    const first = k.parts.length;
    if (!i) k.limb(LIMB.weapon, arm[2], () => {
      const wielded = p.attach.find((a) => a.slot === "weapon");
      const [right, left] = [pose.r[2], pose.l[2]];
      if (o.kit === "whip") whipAt(k, right, o.blade ?? "#7fe3ff");
      else if (!wielded) held(k, o, right, left);
      else if (bow) return;
      else if (o.hand === "throw" && wielded.name && tossStyleOf(wielded.name) === "flick") inHand(k, wielded, right, DART_HOLD, 0.5);
      else if (o.hand === "rifle" || o.hand === "bowcaster" || o.hand === "play") inHand(k, wielded, right, [left[0] - right[0], left[1] - right[1], left[2] - right[2]], 0.3, undefined, o.hand !== "play");
      else if (o.hand === "pike" || o.hand === "staff" || o.hand === "gaffi") inHand(k, wielded, right, [0, 1, 0.05], 0.35, o.blade ?? "#7fe3ff");
      else if (o.hand === "pistol") inHand(k, wielded, right, [0, 0.08, 1], 0.2, undefined, true);
      else inHand(k, wielded, right, [0, 0.6, 0.55], 0.15, o.blade ?? "#7fe3ff");
    });
    const saberIn = p.attach.some((a) => a.slot === "weapon" && a.name?.startsWith("saber-"));
    if (!i && o.kit !== "whip" && (saberIn || o.hand.startsWith("saber"))) k.lightOf(first, LIMB.blade, arm[2], o.hand === "pike" || o.hand === "staff" ? [0, 1, 0.05] : [0, 0.6, 0.55]);
    // A bow in the left hand, on that hand's own limb, so that it goes where the left arm goes
    if (i && bow && wielded) k.limb(LIMB.weaponL, arm[2], () => bowInHand(k, wielded, arm[2], [pose.r[2][0] - arm[2][0], 0, pose.r[2][2] - arm[2][2]]));
    // The other blade of a fight with two (the left hand's own limb: interiors/limbs.ts weaponL)
    // (drawn the same as the right hand's: the same model, not a thinner one of rods)
    if (i && o.kit === "dual") k.limb(LIMB.weaponL, arm[2], () => {
      const same = p.attach.find((a) => a.slot === "weapon");
      if (same) inHand(k, same, arm[2], [0, 0.6, 0.55], 0.15, o.blade ?? "#7fe3ff");
      else saberAt(k, arm[2], o.blade ?? "#7fe3ff");
    });
    if (i && o.kit === "dual") k.lightOf(first, LIMB.bladeL, arm[2], [0, 0.6, 0.55]);
    for (const a of p.attach) {
      if (!i && a.slot === "wrist") {
        // A band round the forearm just above the hand, its axis along the forearm, as wide as the arm is
        const from = new THREE.Vector3(...arm[1]);
        const to = new THREE.Vector3(...arm[2]);
        const dir = to.clone().sub(from);
        const at = from.clone().add(dir.clone().multiplyScalar(0.8));
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize()));
        k.addModel(a.geometry, { at: [at.x, at.y, at.z], rot: [e.x, e.y, e.z], scale: a.scale * b });
      } else if (i && a.slot === "finger") {
        // A ring on the left hand, small as it is: drawn large enough to be seen
        k.addModel(a.geometry, { at: [arm[2][0], arm[2][1] - 0.012, arm[2][2] + 0.02], rot: [0, 0, 0], scale: 3 });
      } else if (i && a.slot === "shield") {
        // A generator is worn on the forearm with its emitter forward; a physical shield is carried on the arm's outer side
        if (/generator/.test(a.id)) k.addModel(a.geometry, { at: [arm[1][0] + 0.07 * b, arm[1][1] - 0.02, arm[1][2] + 0.06], rot: [Math.PI / 2, 0, 0], scale: a.scale * 0.7 });
        else k.addModel(a.geometry, { at: [arm[2][0] + 0.08, arm[2][1] + 0.05, arm[2][2] + 0.1], rot: [0, 0.35, 0], scale: a.scale });
      }
    }
    });
    });
    // The second pair of a four-armed person (a Besalisk; the user, 2026-11-05: "four arm animation variations"): limbs of their own (interiors/limbs.ts `lowerArms`: an upper
    // arm from the chest under the first pair and a forearm), resting bent with the hands at the belt, in their own time (they were one tube hung on the first pair's forearm)
    if (look.arms === 4) {
      const lowShoulder: V3 = [s * 0.17 * b, 0.2, 0.02];
      const lowElbow: V3 = [s * 0.2 * b, 0.0, -0.015];
      const lowHand: V3 = [s * 0.13 * b, 0.04, 0.19];
      const mid = (a: V3, c: V3): V3 => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
      const lowFit = (g: THREE.BufferGeometry, from: V3, to: V3, nominal: number) => fitLimb(g, { from, to, nominal, bulk: b, side: s > 0 ? 1 : -1 });
      k.limb(i ? LIMB.armL2 : LIMB.armR2, lowShoulder, () => {
        k.sphere((parts ? 0.05 : 0.056) * b, armored ? plate : sleeve, { at: lowShoulder, seg: [8, 6], finish: armored ? "sheen" : "matte" });
        if (parts) sculpt(k, parts.arm, { 0: { color: sleeve, finish: armored ? "sheen" : "matte" } }, (g) => lowFit(g, lowShoulder, lowElbow, NOMINAL.arm!));
        else {
          k.tube([lowShoulder, mid(lowShoulder, lowElbow), lowElbow], (t) => (0.046 - t * 0.006) * b, sleeve, { along: 4, around: 6, finish: armored ? "sheen" : "matte" });
          k.sphere(0.04 * b, armored ? p.under : sleeve, { at: lowElbow, seg: [8, 6] });
        }
        k.limb(i ? LIMB.foreL2 : LIMB.foreR2, lowElbow, () => {
          if (parts) sculpt(k, parts.fore, { 0: { color: sleeve, finish: armored ? "sheen" : "matte" }, 1: { color: glove, finish: o.gloves ? "sheen" : undefined } }, (g) => lowFit(g, lowElbow, lowHand, NOMINAL.fore!));
          else {
            k.tube([lowElbow, mid(lowElbow, lowHand), lowHand], (t) => (0.042 - t * 0.008) * b, sleeve, { along: 4, around: 6, finish: armored ? "sheen" : "matte" });
            k.sphere((o.gloves ? 0.05 : 0.044) * b, glove, { at: lowHand, scale: [0.85, 1.1, 0.95], seg: [7, 5], finish: o.gloves ? "sheen" : undefined });
          }
        });
      });
    }
  }
  // The neck and the head (2026-12-03, the user: "we also need our human characters to have necks - currently the heads sit directly on the
  // shoulders of the body - this is WRONG": the head was a fifth of the figure's height, where a real one is an eighth, and its jaw came down to the
  // top of the trunk. It is a tenth smaller (HEAD_SCALE: its hair, helmets, masks and faces with it) on a neck 3.6 cm longer, a column wider at its
  // root in the shoulders than under the jaw: about 5 cm of neck shows, and a person is 3 cm taller). (2026-12-04, the user: "shorten the neck so
  // the butt sits in the pocket": 2 units shorter, as a person's eye is no higher over the shoulders than a real one's, so that the head bowed and
  // canted down to a rifle's stock brings the eye onto its sight line with the butt in the pocket of the shoulder)
  const neckH = look.longNeck ? 0.196 : 0.096;
  // (its root flares out over the top of the trunk across the shoulders as the muscles from the neck to the shoulders do, so that the neck rises
  // out of sloping shoulders and not out of a flat shelf; but only across: front to back the flare is shallow, within the chest and the back
  // (2026-12-03, the user: "Necks protrude too far to front and back"), and the column is about as deep as it is wide, as a neck is)
  const neckColor = ((armored || p.plated) && o.head) || (p.costume?.helmet && CLOSED_HELMETS.has(o.head)) ? p.under : flesh;
  const neckTop = 0.43 + neckH + 0.01;
  // (the flare stays on the shoulders, its top a low dome inside the root of the neck, which bends away from it; its upper rings go with the neck, so
  // that a neck leaning far to one side, a rifle's stock under the cheek, stretches the slope of the shoulder up to it on the other side and does not
  // leave the dome's top bare under the ear)
  const flare = k.parts.length, flareTop = k.pointOf([0, 0.415, 0])[1];
  k.lathe([[0.118 * b, 0.366], [0.104 * b, 0.386], [0.086 * b, 0.405], [0.068 * b, 0.424], [0.056 * b, 0.433], [0.03 * b, 0.441], [0, 0.443]], neckColor, { scale: [1, 1, 0.46], seg: 20 });
  // A face is dressed in the finer pores of a face (not fur, scales or plating)
  const body = k.dress;
  // The neck bends (2026-12-03, the user: "the neck position is all wrong for the head canted over - the neck should bend to allow the head to reach
  // this position"): it turns at its root on the shoulders (LIMB.neck) and the head turns on the top of it, under the jaw, so that a head bowed and canted
  // down to a gun's stock is carried there by a neck bent along its length (limbs.ts adsHead shares the turn) and not swung over on a stiff column.
  // The face's own neck below the jaw goes with the neck, the column's top within the head with the head: the seam is under the jaw, where the
  // triangles across it stretch as skin does. The neck bends at its root between the shoulders, level with the top of the trunk (2026-12-04, the
  // user: "the neck joint needs to be repositioned slightly lower"; lower still, inside the trunk, its root slid sideways and the head came off it). The seam on the face runs along the jaw, from the throat under the chin up to the nape, so that the chin and the
  // underside of the jaw go with the head (2026-12-04, the user: "the chin disappears with the head canted into aiming position": cut level with
  // the jaw's pivot, the lower half of the chin stayed with the neck and was squashed into it as the head bowed)
  const headY = 0.525 + (neckH - 0.08) - 0.012;
  const jaw = headY - 0.08 * HEAD_SCALE;
  const from = k.parts.length;
  k.limb(LIMB.neck, [0, 0.38, -0.01], () => {
    k.lathe([[0.049 * b, 0.4], [0.047 * b, 0.44], [0.045 * b, (0.44 + neckTop) / 2], [0.044 * b, neckTop], [0, neckTop]], neckColor, { scale: [1, 1, 0.88], seg: 16 });
    const headFrom = k.parts.length;
    if (body && body[p.flesh] === "skin") k.dress = { [p.flesh]: "face", ...Object.fromEntries(Object.entries(body).filter(([c]) => c !== p.flesh)) };
    // (the head turns on its neck: to look where the gun points while the trunk is bladed)
    let throat: V3 = [0, 0, 0], nape: V3 = [0, 0, 0];
    k.limb(LIMB.head, [0, jaw, -0.01], () => k.group([0, headY, 0.005], undefined, HEAD_SCALE, () => {
      head(k, look, o, p);
      k.mark("chin", [0, -0.078, 0.07]);
      k.mark("eyeR", [-0.04, 0.017, 0.085]);
      // (the face's seam with the neck: from the throat just under the chin to the nape under the skull)
      [throat, nape] = [k.pointOf([0, -0.138, 0.033]), k.pointOf([0, -0.077, -0.094])];
    }));
    k.dress = body;
    const cut = k.pointOf([0, jaw, 0])[1];
    const slope = (nape[1] - throat[1]) / (nape[2] - throat[2]);
    const seam = (v: THREE.Vector3) => (v.z < nape[2] ? nape[1] : throat[1] + (v.z - throat[2]) * slope);
    k.reassign(from, (v) => (v.y > cut ? LIMB.head : -1), (_, i) => i < headFrom);
    k.reassign(headFrom, (v) => (v.y < seam(v) ? LIMB.neck : -1), (finish) => finish === "head");
  });
  k.reassign(flare, (v) => (v.y > flareTop ? LIMB.neck : -1), (_, i) => i === flare);
}

// A hilt and its blade drawn by the code (a fight's second saber, and the first until its model is in): `reach` how long the blade is against the usual
function saberAt(k: Kit, [x, y, z]: V3, blade: string, reach = 1.1) {
  k.cyl(0.018, 0.12, "#9aa3ad", { at: [x, y, z + 0.02], rot: [0.9, 0, 0], seg: 8, finish: "sheen" });
  const tip: V3 = [x + 0.02 * reach, y + 0.04 + 0.44 * reach, z + 0.06 + 0.36 * reach];
  k.rod([x, y + 0.04, z + 0.06], tip, 0.016, blade, { finish: "glow", seg: 8 });
  k.rod([x, y + 0.04, z + 0.06], tip, 0.03, blade, { finish: "haze", seg: 8 });
  k.markBlade([x, y + 0.04, z + 0.06], tip, blade);
}
// A lightwhip (2026-11-04): a hilt and a lash of three lengths, each hung from the last (limbs `weapon`, `whip1`, `whip2`) so that the lash can bend and
// follow the hand (interiors/limbs.ts lashBend)
function whipAt(k: Kit, hand: V3, blade: string) {
  const d = new THREE.Vector3(0, 0.6, 0.55).normalize();
  const at = (t: number): V3 => [hand[0] + d.x * t, hand[1] + d.y * t, hand[2] + d.z * t];
  k.rod(at(-0.04), at(0.08), 0.02, "#3a3a40", { finish: "sheen", seg: 8 });
  k.cyl(0.026, 0.02, "#9aa3ad", { at: at(0.085), rot: [0.9, 0, 0], seg: 8, finish: "sheen" });
  k.markBlade(at(0.085), at(0.4), blade);
  const lash = (a: V3, b: V3, r: number) => {
    k.rod(a, b, r, blade, { finish: "glow", seg: 6 });
    k.rod(a, b, r * 2.3, blade, { finish: "haze", seg: 6 });
  };
  // (a short length with the hilt, then two long ones that hang from it and from each other, each of two or three pieces bent a little further down than
  // the last, so that the lash is curved and, hung, droops in a curve (limbs.ts `lashBend` hangs the two long ones under their own weight when the whip
  // is not being used))
  const line = (from: V3, a0: number, pieces: [number, number][]): { pts: V3[]; a: number } => {
    const pts: V3[] = [from];
    let a = a0;
    let [x, y, z] = from;
    for (const [length, bend] of pieces) {
      a += bend;
      const [dy, dz] = [d.y * Math.cos(a) - d.z * Math.sin(a), d.y * Math.sin(a) + d.z * Math.cos(a)];
      [x, y, z] = [x + d.x * length, y + dy * length, z + dz * length];
      pts.push([x, y, z]);
    }
    return { pts, a };
  };
  const first = line(at(0.09), 0, [[0.18, 0]]);
  const p1 = first.pts[1];
  const second = line(p1, 0, [[0.24, 0], [0.24, 0.2]]);
  const p2 = second.pts[2];
  const third = line(p2, second.a, [[0.24, 0.12], [0.24, 0.2], [0.22, 0.28]]);
  lash(first.pts[0], p1, 0.011);
  k.limb(LIMB.whip1, p1, () => {
    k.sphere(0.012, blade, { at: p1, finish: "glow", seg: [6, 4] });
    second.pts.slice(0, -1).forEach((p, i) => { lash(p, second.pts[i + 1], 0.0095 - i * 0.0005); k.sphere(0.0095, blade, { at: second.pts[i + 1], finish: "glow", seg: [6, 4] }); });
    k.limb(LIMB.whip2, p2, () => {
      third.pts.slice(0, -1).forEach((p, i) => { lash(p, third.pts[i + 1], 0.0085 - i * 0.0008); k.sphere(0.0085 - i * 0.0008, blade, { at: third.pts[i + 1], finish: "glow", seg: [6, 4] }); });
    });
  });
}
// What someone holds: a blaster, a rifle across the body, a lit blade, a staff
function held(k: Kit, o: Outfit, right: V3, left: V3) {
  const [rx, ry, rz] = right;
  switch (o.hand) {
    case "pistol":
      k.box([0.04, 0.08, 0.05], "#2b2f36", { at: [rx, ry - 0.03, rz + 0.01], round: 0.01, finish: "sheen" });
      k.box([0.035, 0.04, 0.16], "#15171b", { at: [rx, ry, rz + 0.08], round: 0.01, finish: "sheen" });
      break;
    case "rifle":
    case "bowcaster": {
      const a: V3 = [rx - 0.03, ry - 0.04, rz - 0.06];
      const dir = new THREE.Vector3(...left).sub(new THREE.Vector3(...right)).normalize();
      const b: V3 = [left[0] + dir.x * 0.2, left[1] + dir.y * 0.2, left[2] + dir.z * 0.2];
      k.rod(a, b, 0.026, o.hand === "bowcaster" ? "#6b4f36" : "#15171b", { square: true, finish: "sheen" });
      k.box([0.04, 0.09, 0.04], "#2b2f36", { at: [rx, ry - 0.06, rz + 0.02], round: 0.01 });
      if (o.hand === "bowcaster") k.torus(0.12, 0.012, "#9aa3ad", { at: [b[0], b[1], b[2]], rot: [Math.PI / 2, 0, Math.atan2(dir.x, dir.z)], arc: Math.PI, seg: [4, 12], finish: "sheen" });
      break;
    }
    case "saber":
    case "saber2": {
      const blade = o.blade ?? "#7fe3ff";
      k.cyl(0.018, 0.12, "#9aa3ad", { at: [rx, ry, rz + 0.02], rot: [0.9, 0, 0], seg: 8, finish: "sheen" });
      k.rod([rx, ry + 0.04, rz + 0.06], [rx + 0.02, ry + 0.48, rz + 0.42], 0.016, blade, { finish: "glow", seg: 8 });
      k.rod([rx, ry + 0.04, rz + 0.06], [rx + 0.02, ry + 0.48, rz + 0.42], 0.03, blade, { finish: "haze", seg: 8 });
      k.markBlade([rx, ry + 0.04, rz + 0.06], [rx + 0.02, ry + 0.48, rz + 0.42], blade);
      if (o.hand === "saber2") {
        // (the other end of a double: a blade of the same kind as the first, glow and halo, the shaft between)
        k.rod([rx, ry - 0.04, rz - 0.02], [rx - 0.02, ry - 0.52, rz - 0.44], 0.016, blade, { finish: "glow", seg: 8 });
        k.rod([rx, ry - 0.04, rz - 0.02], [rx - 0.02, ry - 0.52, rz - 0.44], 0.03, blade, { finish: "haze", seg: 8 });
        k.markBlade([rx, ry - 0.04, rz - 0.02], [rx - 0.02, ry - 0.52, rz - 0.44], blade);
      }
      // (a crossguard's two short blades at the side of the hilt)
      if (o.kit === "crossguard") for (const side of [-1, 1]) k.rod([rx + side * 0.012, ry + 0.07, rz + 0.08], [rx + side * 0.1, ry + 0.1, rz + 0.13], 0.012, blade, { finish: "glow", seg: 6 });
      break;
    }
    case "pike":
    case "staff":
      k.rod([rx, ry - 0.5, rz + 0.02], [rx, ry + 0.75, rz + 0.04], 0.016, o.hand === "staff" ? "#2b2f36" : "#7b6a4a", { finish: "sheen" });
      k.cone(0.03, 0.12, o.hand === "staff" ? "#ffd166" : "#c9ccd2", { at: [rx, ry + 0.8, rz + 0.04], finish: o.hand === "staff" ? "glow" : "sheen", seg: 6 });
      break;
    case "gaffi":
      k.rod([rx, ry - 0.35, rz + 0.02], [rx, ry + 0.6, rz + 0.05], 0.02, "#6b5a3a");
      k.torus(0.08, 0.02, "#6b5a3a", { at: [rx, ry + 0.62, rz + 0.1], rot: [0, Math.PI / 2, 0], arc: Math.PI, seg: [5, 10] });
      break;
    case "vibro":
    case "axe":
      k.cyl(0.018, 0.16, "#3a2c20", { at: [rx, ry, rz + 0.03], seg: 6 });
      k.box(o.hand === "axe" ? [0.02, 0.16, 0.14] : [0.015, 0.4, 0.05], "#c9ccd2", { at: [rx, ry + (o.hand === "axe" ? 0.12 : 0.27), rz + (o.hand === "axe" ? 0.09 : 0.03)], round: 0.006, finish: "sheen" });
      break;
    case "tool":
      k.cyl(0.02, 0.18, "#f0a03c", { at: [rx, ry, rz + 0.06], rot: [1.3, 0, 0], seg: 6, finish: "sheen" });
      break;
    case "tray":
      k.cyl(0.12, 0.012, "#9aa3ad", { at: [rx, ry + 0.03, rz], seg: 16, finish: "sheen" });
      bottle(k, [rx + 0.04, ry + 0.035, rz], "#58c98b");
      break;
    case "datapad":
      k.box([0.12, 0.012, 0.09], "#2b2f36", { at: [(rx + left[0]) / 2, ry + 0.02, rz + 0.01], rot: [0.5, 0, 0], round: 0.005 });
      k.box([0.1, 0.004, 0.07], C.glow, { at: [(rx + left[0]) / 2, ry + 0.028, rz + 0.01], rot: [0.5, 0, 0], finish: "glow" });
      break;
  }
}

// A head at the origin (its middle), with what the species and the outfit put on it
// The iris and pupil of an eye (2026-11-04): a cap of a sphere facing +z, a circle of 0.0075 across at the edge, whose coordinates lay the picture of
// textures/figure/eye on it by where each vertex is (the middle of the picture the middle of the cap)
let IRIS: THREE.BufferGeometry | undefined;
// A Cerean's skull (2026-11-29): the person's head drawn up above the brow into a tall cone, rounded at its top and leaning a little back, its face and its texture
// the person's (it was a lathed cone with no face). In the head's own frame (the skull 0.100 by 0.118 by 0.112 about its middle); `g` is changed. The normals are made
// again where the head was drawn up, the same either side of a seam of the texture coordinates (by where the vertices are); below it they are the head's own.
export const CONE_FROM = 0.045;
export function coneSkull(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const before = g.attributes.normal ? (g.attributes.normal as THREE.BufferAttribute).clone() : undefined;
  const ys: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    ys.push(y);
    if (y <= CONE_FROM) continue;
    const u = Math.min(1, (y - CONE_FROM) / 0.073);
    const lift = CONE_FROM + (y - CONE_FROM) * (1 + 1.55 * u);
    const t = Math.min(1, (lift - CONE_FROM) / 0.2);
    const narrow = 1 - 0.34 * t * t;
    pos.setXYZ(i, pos.getX(i) * narrow, lift, pos.getZ(i) * narrow - 0.035 * t * t);
  }
  pos.needsUpdate = true;
  if (!before) return g;
  g.computeVertexNormals();
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const sum = new Map<string, THREE.Vector3>();
  const keyOf = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(i);
    const v = sum.get(k) ?? new THREE.Vector3();
    v.x += nor.getX(i); v.y += nor.getY(i); v.z += nor.getZ(i);
    sum.set(k, v);
  }
  for (let i = 0; i < pos.count; i++) {
    if (ys[i] < CONE_FROM - 0.006) nor.setXYZ(i, before.getX(i), before.getY(i), before.getZ(i));
    else {
      const v = sum.get(keyOf(i))!.clone().normalize();
      nor.setXYZ(i, v.x, v.y, v.z);
    }
  }
  nor.needsUpdate = true;
  return g;
}

// The face of a head for its markings (2026-11-29): the triangles of the head's part that lie in MARK_RECT of its cell (the cell is where its coordinates are), lifted a
// hair off it along their normals (MARK_LIFT, in the head's own units), their coordinates turned to cell `cell` of the markings' picture (MARK_GRID by MARK_GRID cells,
// each MARK_RECT of a head's cell: tools/build-head-textures.mjs paints them in the same face plane). Made once for each head and cell.
export const MARK_GRID = 4;
export const MARK_RECT = { u0: 0.19, u1: 0.81, v0: 0.14, v1: 0.82 };
const MARK_LIFT = 0.0008;
const MARKED = new Map<string, THREE.BufferGeometry>();
export function markGeometry(head: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const key = `${head.uuid}:${cell}`;
  const have = MARKED.get(key);
  if (have) return have.clone();
  const pos = head.attributes.position as THREE.BufferAttribute;
  const nor = head.attributes.normal as THREE.BufferAttribute | undefined;
  const uv = head.attributes.uv as THREE.BufferAttribute | undefined;
  const out = new THREE.BufferGeometry();
  if (!uv || !nor) return out;
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i));
  }
  const local = (i: number): [number, number] => [(uv.getX(i) - u0) / (u1 - u0 || 1), (uv.getY(i) - v0) / (v1 - v0 || 1)];
  const inside = ([a, b]: [number, number]) => a >= MARK_RECT.u0 && a <= MARK_RECT.u1 && b >= MARK_RECT.v0 && b <= MARK_RECT.v1;
  const index = head.index ? Array.from(head.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  const [cx, cy] = [cell % MARK_GRID, Math.floor(cell / MARK_GRID)];
  const P: number[] = [], N: number[] = [], T: number[] = [];
  for (let t = 0; t + 2 < index.length; t += 3) {
    const tri = [index[t], index[t + 1], index[t + 2]];
    const at = tri.map(local);
    if (!at.every(inside)) continue;
    tri.forEach((i, j) => {
      const [nx, ny, nz] = [nor.getX(i), nor.getY(i), nor.getZ(i)];
      P.push(pos.getX(i) + nx * MARK_LIFT, pos.getY(i) + ny * MARK_LIFT, pos.getZ(i) + nz * MARK_LIFT);
      N.push(nx, ny, nz);
      T.push((cx + (at[j][0] - MARK_RECT.u0) / (MARK_RECT.u1 - MARK_RECT.u0)) / MARK_GRID, (cy + (at[j][1] - MARK_RECT.v0) / (MARK_RECT.v1 - MARK_RECT.v0)) / MARK_GRID);
    });
  }
  out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(T, 2));
  MARKED.set(key, out);
  return out.clone();
}

function irisCap(): THREE.BufferGeometry {
  if (!IRIS) {
    const g = new THREE.SphereGeometry(0.0165, 16, 3, 0, Math.PI * 2, 0, 0.565);
    g.rotateX(Math.PI / 2);
    g.scale(0.85, 0.85, 0.65);
    const p = g.attributes.position as THREE.BufferAttribute;
    let r = 0;
    for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getY(i)));
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = 0.5 + p.getX(i) / (2 * r); uv[i * 2 + 1] = 0.5 + p.getY(i) / (2 * r); }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    IRIS = g;
  }
  return IRIS.clone();
}

// Which hair a person has (2026-11-04; the hair meshes of tools/blender/build-hair.py, interiors/body.ts HAIR_FILE): drawn from their name's hash (`seed`,
// bits 2 to 8 of it are in the model's key), from a list for each of the two heads; "" is none. A beard, for some of the men: the same way.
export const HAIR_MALE = ["hair_crop", "hair_short", "hair_short", "hair_quiff", "hair_slick", "hair_messy", "hair_curls", "hair_buzz", "hair_tail", "hair_knot", "hair_long", "hair_mohawk", "", "hair_crop", "hair_short", "hair_messy"];
export const HAIR_FEMALE = ["hair_long", "hair_long", "hair_wavy", "hair_wavy", "hair_bob", "hair_tail", "hair_knot", "hair_braid", "hair_messy", "hair_slick", "hair_short", "hair_curls", "hair_bob", "hair_wavy", "hair_tail", "hair_long"];
export const BEARDS = ["", "", "", "", "beard_stubble", "beard_moustache", "beard_goatee", "beard_short", "beard_full", "", "beard_short", "", "beard_stubble", "", "beard_full", ""];
// (the styles with hair that hangs free: it swings)
export const HANGING = new Set(["hair_long", "hair_wavy", "hair_bob", "hair_tail", "hair_braid"]);
export const hairStyleOf = (seed: number, fem: boolean) => (fem ? HAIR_FEMALE : HAIR_MALE)[(seed >> 2) & 15];
export const beardOf = (seed: number) => BEARDS[(seed >> 5) & 15];
export const faceKindOf = (seed: number, fem: boolean) => `${fem ? "f" : "m"}${(seed >> 9) & 1 ? "2" : ""}`;
export const browKindOf = (seed: number) => ((seed >> 10) & 3) % 3;
export const headFitOf = (seed: number): V3 => {
  const w = ((seed >> 12) & 7) - 3.5;
  const h = ((seed >> 15) & 7) - 3.5;
  return [1 + w * 0.0065, 1 + h * 0.007, 1 - w * 0.003];
};

function head(k: Kit, look: Look, o: Outfit, p: Body) {
  const face = p.flesh;
  // (the machine's head, the masks and the heads with a snout, in head.glb: tools/blender/build-head.py, build-gear.py; the primitives below stay for until it is in)
  const gear = faceParts();
  const helmet = o.head;
  const covered = ["trooper", "scout", "pilot", "tiepilot", "bounty", "guard", "helmet", "deathtrooper"].includes(helmet) || look.mask === "wraps";
  if (look.head === "hammer" && !covered && !(look.speciesHead && speciesParts()?.[`sphead_${look.speciesHead}`])) {
    // A neck that curves forward into a wide head with an eye at either end
    k.tube([[0, -0.08, 0], [0, 0.0, 0.05], [0, 0.04, 0.12]], 0.05, face, { along: 6, around: 8 });
    k.capsule(0.07, 0.2, face, { at: [0, 0.06, 0.15], rot: [0, 0, Math.PI / 2], seg: 12 });
    k.pair((s) => k.sphere(0.022, "#15171b", { at: [s * 0.15, 0.08, 0.2], finish: "sheen", seg: [8, 6] }));
    return;
  }
  // The skull
  const skull: Record<Look["head"], { scale: V3; at: V3; rot?: V3 }> = {
    round: { scale: [0.92, 1.05, 0.98], at: [0, 0, 0] },
    cone: { scale: [0.9, 1.0, 0.95], at: [0, 0, 0] },
    cranium: { scale: [1.08, 1.38, 1.12], at: [0, 0.035, -0.01] },
    dome: { scale: [0.95, 1.3, 1.22], at: [0, 0.03, -0.02], rot: [-0.35, 0, 0] },
    long: { scale: [0.82, 1.25, 1.4], at: [0, 0.03, -0.03], rot: [-0.55, 0, 0] },
    flat: { scale: [1.25, 0.82, 1.08], at: [0, -0.01, 0] },
    hammer: { scale: [1, 1, 1], at: [0, 0, 0] },
  };
  const sk = skull[look.head];
  // (a costume kit's helmet where it is in (tools/blender/build-armour.py): one that closes over the face in place of the head; an open one, a pilot's, a Rebel trooper's
  // or an officer's cap, drawn over the head below, where the head is a person's round one with nothing growing out of it)
  const kitHelmet = p.costume?.helmet && (CLOSED_HELMETS.has(helmet) || OPEN_HELMETS.has(helmet)) ? p.costume.helmet : undefined;
  const kitStyle = p.costume?.style;
  if (kitHelmet && kitStyle && CLOSED_HELMETS.has(helmet)) {
    const dressed = costumeDress(kitStyle, "helmet", o);
    const shell = dressed[0].color;
    const dress = k.dress;
    k.dress = { ...dress, [shell]: (luminance(shell) > 0.5 ? "shell" : "plate") as Finish };
    sculpt(k, kitHelmet, dressed, (g) => g.clone());
    k.dress = dress;
    return;
  }
  const openHelmet = kitHelmet && kitStyle && OPEN_HELMETS.has(helmet) && look.head === "round" && !look.speciesHead && !look.montrals && !look.lekku && !look.horns && !look.headTentacles && !look.antennae && !look.mask ? kitHelmet : undefined;
  if (helmet === "trooper" || helmet === "deathtrooper" || helmet === "navy") {
    const shell = helmet === "deathtrooper" || helmet === "navy" ? "#1b1d21" : o.armor ?? "#e9edf0";
    k.sphere(0.128, shell, { scale: [0.95, 1.06, 1.06], finish: "sheen", seg: [18, 14] });
    k.torus(0.125, 0.016, shell, { at: [0, -0.03, 0], rot: [Math.PI / 2, 0, 0], scale: [0.97, 1.08, 1], finish: "sheen", seg: [6, 20] });
    if (helmet !== "navy") {
      k.pair((s) => k.sphere(0.034, helmet === "deathtrooper" ? "#4ade80" : "#101318", { at: [s * 0.045, 0.012, 0.108], scale: [1.2, 0.8, 0.5], finish: helmet === "deathtrooper" ? "glow" : "sheen", seg: [10, 8] }));
      k.box([0.07, 0.04, 0.04], "#2b2f36", { at: [0, -0.06, 0.11], round: 0.015 });
      k.pair((s) => k.cyl(0.03, 0.02, "#9aa3ad", { at: [s * 0.122, -0.01, 0], rot: [0, 0, Math.PI / 2], seg: 10, finish: "sheen" }));
    } else k.box([0.14, 0.05, 0.03], "#101318", { at: [0, 0.0, 0.11], round: 0.02, finish: "sheen" });
    return;
  }
  if (helmet === "scout") {
    k.sphere(0.122, o.armor ?? "#e9edf0", { scale: [0.95, 1.0, 1.05], finish: "sheen", seg: [16, 12] });
    k.box([0.17, 0.045, 0.05], "#101318", { at: [0, 0.015, 0.1], round: 0.018, finish: "sheen" });
    k.box([0.05, 0.06, 0.08], o.armor ?? "#e9edf0", { at: [0, -0.06, 0.11], round: 0.02, finish: "sheen" });
    return;
  }
  if (helmet === "tiepilot") {
    k.sphere(0.13, "#1d1f24", { scale: [0.95, 1.05, 1.05], finish: "sheen", seg: [16, 12] });
    k.pair((s) => k.sphere(0.04, "#0b0d10", { at: [s * 0.05, 0.015, 0.105], finish: "glass", seg: [10, 8] }));
    k.box([0.06, 0.05, 0.05], "#3a3f46", { at: [0, -0.06, 0.11], round: 0.015 });
    k.pair((s) => k.tube([[s * 0.02, -0.07, 0.12], [s * 0.05, -0.16, 0.13], [s * 0.04, -0.24, 0.12]], 0.012, "#3a3f46", { along: 6, around: 5 }));
    return;
  }
  // A sealed suit's helmet: a bubble over the face (a space suit), a brass dome with a window (diving), a hood with a visor and a filter
  // (hazard); the face shows through the bubble, not through the others
  if (helmet === "dive") {
    k.sphere(0.145, "#b9893a", { scale: [1, 1.05, 1.05], finish: "sheen", seg: [18, 14] });
    k.sphere(0.06, "#bfe8f5", { at: [0, 0.01, 0.1], scale: [1.15, 1, 0.5], finish: "glass", seg: [12, 8] });
    k.pair((s) => k.cyl(0.018, 0.02, "#8a6a2a", { at: [s * 0.1, 0.01, 0.07], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" }));
    k.torus(0.13, 0.02, "#8a6a2a", { at: [0, -0.1, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 18], finish: "sheen" });
    return;
  }
  if (helmet === "hazmat") {
    k.sphere(0.138, o.top, { scale: [0.98, 1.06, 1.06], finish: "cloth", seg: [16, 12] });
    k.box([0.15, 0.06, 0.03], "#1b2a38", { at: [0, 0.02, 0.118], round: 0.02, finish: "glass" });
    k.cyl(0.03, 0.06, "#59636d", { at: [0, -0.06, 0.13], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "sheen" });
    return;
  }
  if (helmet === "guard") {
    k.lathe([[0.13, -0.12], [0.135, -0.05], [0.13, 0.05], [0.1, 0.15], [0.05, 0.22], [0, 0.24]], o.top, { seg: 18, finish: "sheen" });
    k.box([0.09, 0.012, 0.02], "#0b0d10", { at: [0, 0.02, 0.128] });
    return;
  }
  if (helmet === "bounty") {
    k.sphere(0.128, o.armor ?? "#8a8f96", { scale: [0.95, 1.05, 1.05], finish: "sheen", seg: [16, 12] });
    k.box([0.14, 0.03, 0.03], "#0b0d10", { at: [0, 0.03, 0.115], round: 0.008 });
    k.box([0.03, 0.09, 0.03], "#0b0d10", { at: [0, -0.02, 0.118], round: 0.008 });
    k.cyl(0.006, 0.12, "#9aa3ad", { at: [-0.12, 0.08, 0.02], rot: [0.3, 0, 0], seg: 4 });
    return;
  }
  if ((helmet === "helmet" || helmet === "pilot") && !openHelmet) {
    k.sphere(0.13, helmet === "pilot" ? "#d9752b" : o.armor ?? "#59636d", { theta: [0, 1.9], scale: [0.95, 1.05, 1.05], finish: "sheen", seg: [16, 10] });
    k.sphere(0.108, face, { scale: sk.scale, at: sk.at, seg: [14, 10] });
    k.box([0.15, 0.05, 0.03], "#1b2a38", { at: [0, 0.02, 0.105], round: 0.02, finish: "glass" });
    return;
  }
  if (look.machine) {
    if (gear?.machine_head) {
      // (a shell with sockets for the lenses, a mouth grille and ear discs; the lenses are lit, the code's)
      sculpt(k, gear.machine_head.part, { 0: { color: face, finish: "sheen" }, 1: { color: "#1b1d21", finish: "sheen" } }, (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: [sk.scale[0] / 0.92, sk.scale[1] / 1.05, sk.scale[2] / 0.98] });
      k.pair((s) => k.sphere(0.021, p.eye || "#ffd23f", { at: [s * 0.042, 0.02, 0.113], finish: "glow", seg: [10, 7] }));
      return;
    }
    k.sphere(0.12, face, { scale: [0.92, 1.0, 0.95], finish: "sheen", seg: [16, 12] });
    k.pair((s) => k.sphere(0.024, p.eye || "#ffd23f", { at: [s * 0.042, 0.02, 0.1], finish: "glow", seg: [8, 6] }));
    k.box([0.05, 0.02, 0.02], "#1b1d21", { at: [0, -0.05, 0.105], round: 0.006 });
    return;
  }
  if (look.mask === "wraps") {
    if (gear?.mask_wraps) {
      // (wound in cloth, ridged a wrap to a ridge; two goggles and a grille)
      sculpt(k, gear.mask_wraps.part, { 0: { color: "#b9a07a", finish: "weave" }, 1: { color: "#2b2522", finish: "sheen" }, 2: { color: "#6b5a3a", finish: "sheen" } }, (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: [sk.scale[0] / 0.92, sk.scale[1] / 1.05, sk.scale[2] / 0.98] });
      return;
    }
    k.blob(0.12, "#b9a07a", { smooth: true, rough: 0.12, seed: p.seed, squash: [0.95, 1.08, 1.0] });
    k.pair((s) => k.cyl(0.026, 0.05, "#2b2522", { at: [s * 0.042, 0.02, 0.105], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "sheen" }));
    k.cyl(0.022, 0.06, "#6b5a3a", { at: [0, -0.05, 0.11], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" });
    return;
  }
  // (the sculpted head: skull, brow, nose, lips, chin and, where this species has no ears of its own, ears; interiors/body.ts)
  const plainEars = !look.ears && !look.fur && !look.headTentacles && !look.lekku && !look.montrals && helmet !== "hood" && look.head !== "hammer";
  // (a species with a muzzle, a snout or a beak has a head of its own in body.glb; a trunk or a beak goes on the flat-faced one)
  const body = bodyParts();
  // (a species with a head of its own, sculpted from the reference stills: species.glb, once it is in; it takes the place of the snouted heads and the person's)
  const kinds = speciesParts();
  const own = look.speciesHead ? kinds?.[`sphead_${look.speciesHead}`]?.part : undefined;
  const ownSpec = own && look.speciesHead ? SPECIES_HEADS[look.speciesHead] : undefined;
  const variant = own ? "" : look.snout === "muzzle" ? "head_muzzle" : look.snout === "long" ? "head_long" : look.snout === "short" ? "head_short" : look.snout === "pig" ? "head_pig" : look.snout ? "head_flat" : "";
  // (a person's head with its own texture coordinates and baked normal map, where the face is skin: build-head.py; else the one before it)
  const kind = faceKindOf(p.seed, !!p.fem);
  const fresh = !variant && k.dress?.[face] === "face" ? (faceParts()?.[`head_${kind}`] ?? faceParts()?.[p.fem ? "head_f" : "head_m"])?.part : undefined;
  // (a head with a snout: the new one if it is in (its heads are in the file as head_muzzle, head_long ...), else body.glb's)
  const snouted = variant ? gear?.[variant]?.part : undefined;
  const headParts = own ?? (variant ? snouted ?? body?.more?.[variant]?.part : fresh ?? body?.head);
  // (a Cerean's cone of a skull is the person's head drawn up into it: coneSkull; on any other head it is the lathe below)
  const cone = look.head === "cone" && !own && !!fresh && headParts === fresh;
  // (a species' own head is drawn under its mask too: a Kubaz's goggles, a Kaleesh's bone mask, made to sit on it)
  const molded = headParts && (!look.mask || !!own) && !look.machine && (own || (look.head !== "cone" && look.head !== "hammer") || cone) ? headParts : undefined;
  const drawn = (g: THREE.BufferGeometry) => (cone ? coneSkull(g) : g);
  const drops = new Set(ownSpec?.drops ?? []);
  // (made for a skull of 0.100 by 0.118 by 0.112: the sphere's scale, as it was; the hair and brows, made for the same skull, take it too)
  const fit = headFitOf(p.seed);
  const skullScale: V3 = [sk.scale[0] * 0.98 * fit[0], sk.scale[1] * 0.975 * fit[1], sk.scale[2] * 1.027 * fit[2]];
  // Hair, brows and beards drawn as cards (tools/blender/build-hair.py), where this head is the one they were made for
  const hairs = molded && fresh && headParts === fresh ? hairParts() : null;
  // (2026-11-30: an own head's regions: its bare skin in the species finish, its horn, and its fur (3), drawn in the fur finish in the hair's colour with the shells over it
  // (a Talz's, an Ortolan's, a Gotal's); the bare skin of a furred head is the skin's colour, not the hair's. What grows out of it (`parts`) is dressed the same way)
  const furredHead = !!own?.[3];
  const bareSkin = furredHead ? p.skin : face;
  const hornOf = mix("#6e5a44", p.skin, 0.25);
  if (look.head === "cone" && !own && !cone) k.lathe([[0, -0.11], [0.095, -0.085], [0.115, 0], [0.095, 0.1], [0.06, 0.2], [0, 0.25]], face, { seg: 16 });
  // (its own head is made at its own size and shape, its sockets where SPECIES_HEADS puts the eyes: only a person's small differences of build are laid on it)
  else if (molded && own) sculpt(k, own, { 0: { color: bareSkin, finish: "species" }, 1: { color: hornOf, finish: "species" }, 3: { color: face, finish: "fur" } }, (g) => g.clone(), { scale: [fit[0], fit[1], fit[2]] });
  else if (molded) {
    const scale = skullScale;
    // (where the face is skin the new heads are drawn in the head finish, their own coordinates and baked maps; fur and scales keep the dress their colour has, the
    // mark painted on the vertices for the nose and the mouth)
    const baked = (fresh && headParts === fresh) || (snouted && headParts === snouted && k.dress?.[face] === "face");
    const dressed: Record<number, { color: string; finish?: Finish }> = { 0: { color: face, finish: baked ? "head" : undefined } };
    if (plainEars) dressed[3] = { color: face };
    sculpt(k, molded, dressed, (g) => { const c = g.clone(); if (baked) c.deleteAttribute("mark"); return drawn(c); }, { at: sk.at, rot: sk.rot, scale });
    // (its markings: the face again, a hair off it, cut out by the family's pattern, one of three by the person: markGeometry)
    if (look.marks && fresh && headParts === fresh && molded[0]) {
      const m = look.marks;
      const cell = MARK_FAMILIES.indexOf(m.family) * 3 + (((p.seed >> 12) & 3) % 3);
      const dark = m.family === "ink" || m.family === "geometric";
      const color = dark && luminance(face) < 0.2 ? "#d8d0c4" : m.colors[(p.seed >> 13) % m.colors.length];
      const dress = k.dress;
      k.dress = undefined;
      k.add(drawn(markGeometry(molded[0], cell)), color, { at: sk.at, rot: sk.rot, scale, finish: "marks" });
      k.dress = dress;
    }
  } else k.sphere(0.115, face, { scale: sk.scale, at: sk.at, rot: sk.rot, seg: [12, 9] });
  // Eyes
  const eyeColor = look.glowEyes ? p.eye || "#ff3b30" : look.eyeSize === "small" ? "#15171b" : p.eye && p.eye !== "#2a2a2e" ? shade(p.eye, 0.6) : "#101318";
  const eyeFinish: Finish = look.glowEyes ? "glow" : "sheen";
  const eyes = (positions: V3[], r: number) => positions.forEach((at) => k.sphere(r, eyeColor, { at, finish: eyeFinish, seg: r > 0.03 ? [8, 6] : [5, 4] }));
  if (own && ownSpec) {
    // (in the sockets of the species' own head: big and dark, or in the eye's colour)
    const [ex, ey, ez, er] = ownSpec.eyes;
    const own_eye = look.glowEyes ? eyeColor : p.eye && p.eye !== "#2a2a2e" ? shade(p.eye, 0.75) : "#101318";
    // (2026-11-30: glossy, as they were drawn: not dressed in a finish of the clothes whose colour theirs happens to match, which left a Selkath's eyes matte leather
    // and they read as empty sockets)
    const dress = k.dress;
    k.dress = undefined;
    // (one eye in the middle, an Abyssin's, is drawn once)
    if (ex === 0) k.sphere(er, own_eye, { at: [0, ey * fit[1], ez * fit[2]], finish: eyeFinish, seg: er > 0.03 ? [12, 9] : [8, 6] });
    else k.pair((s) => k.sphere(er, own_eye, { at: [s * ex * fit[0], ey * fit[1], ez * fit[2]], finish: eyeFinish, seg: er > 0.03 ? [12, 9] : [8, 6] }));
    // (and after the pair, a third in the middle (a Gran's), or a second pair where its x is not 0 (a Talz's))
    if (ownSpec.eyes.length >= 8) {
      const [tx, ty, tz, tr] = ownSpec.eyes.slice(4, 8);
      const more = (s: number) => k.sphere(tr, own_eye, { at: [s * tx * fit[0], ty * fit[1], tz * fit[2]], finish: eyeFinish, seg: [8, 6] });
      if (tx === 0) more(1);
      else k.pair(more);
    }
    k.dress = dress;
    // (what grows out of the head, made for it: a Chagrian's lethorns and a male's horns, a Gotal's head cones, an Ortolan's ears, a Selkath's lobes, a Sith's face
    // tentacles, a Rakata's eye stalks, a Kaleesh's tusks, a Kel Dor's goggles and breath mask (4 metal, 5 dark metal and hose); horns only where the rules give the species horns, and to the sex they name)
    for (const x of ownSpec.parts ?? []) {
      const piece = kinds?.[x.name]?.part;
      if (!piece || (x.horns && (!look.horns || (look.hornSex && look.hornSex !== (p.fem ? "female" : "male"))))) continue;
      const dressed: Record<number, { color: string; finish?: Finish }> = { 0: { color: bareSkin }, 1: { color: hornOf, finish: "sheen" }, 3: { color: face, finish: "fur" }, 4: { color: "#8d8a82", finish: "sheen" }, 5: { color: "#33302e", finish: "sheen" } };
      if (x.pair) k.pair((s) => sculpt(k, piece, dressed, (g) => g.clone(), { scale: [s * fit[0], fit[1], fit[2]] }));
      else sculpt(k, piece, dressed, (g) => g.clone(), { scale: [fit[0], fit[1], fit[2]] });
    }
  } else if (look.eyeStalks) {
    k.pair((s) => {
      k.tube([[s * 0.03, 0.08, 0.02], [s * 0.05, 0.16, 0.04], [s * 0.06, 0.22, 0.06]], 0.012, face, { along: 6, around: 5 });
      eyes([[s * 0.06, 0.23, 0.07]], 0.028);
    });
  } else if (look.eyeCount === 1) eyes([[0, 0.02, 0.105]], 0.03);
  else if (look.eyeCount === 3) eyes([[-0.045, 0.015, 0.1], [0.045, 0.015, 0.1], [0, 0.06, 0.095]], 0.02);
  else if (look.eyeCount >= 4) eyes([[-0.04, 0.02, 0.1], [0.04, 0.02, 0.1], [-0.07, 0.05, 0.08], [0.07, 0.05, 0.08], ...(look.eyeCount > 4 ? ([[-0.02, 0.06, 0.1], [0.02, 0.06, 0.1]] as V3[]) : [])], 0.016);
  else if (look.eyeSize === "side") eyes([[-0.088, 0.03, 0.05], [0.088, 0.03, 0.05]], 0.042);
  else if (look.eyeSize === "big") eyes([[-0.052, 0.018, 0.085], [0.052, 0.018, 0.085]], 0.036);
  else if (look.glowEyes) eyes([[-0.04, 0.015, 0.1], [0.04, 0.015, 0.1]], 0.016);
  else k.pair((s) => {
    // An eye: its white, the iris in the eye's colour and the pupil, under a brow in the hair's colour (or a darker skin), set in a lid
    const at: V3 = [s * 0.04 * (molded ? skullScale[0] : 1), 0.015, molded ? 0.09 : 0.098];
    // (on the sculpted head the eye is a size smaller and the iris smaller still, a ring of white round it: the lids are in the head)
    const fine = !!hairs || !!snouted;
    const iris = p.eye && p.eye !== "#2a2a2e" ? p.eye : "#4e3420";
    if (fine) {
      // (the white a little off white, an iris disc drawn with its own picture (fibres, a dark ring, a black pupil), a catchlight, and the lid on the limb that blinks)
      // (2026-11-05, "weird expressions": the eye was a size too large and the lid too high, a stare; now a smaller eye, the iris covered a little by the lid at rest)
      k.sphere(0.0148, "#e8e2d8", { at, scale: [1.1, 0.74, 0.6], finish: "sheen", seg: [10, 7] });
      // (the iris and its glint turn about the eyeball, so that the eye looks about: limbs gazeR and gazeL)
      k.limb(s > 0 ? LIMB.gazeL : LIMB.gazeR, at, () => {
        k.add(irisCap(), iris, { at: [at[0], at[1], at[2] + 0.0008], scale: 0.9, finish: "eye" });
        k.sphere(0.0021, "#ffffff", { at: [at[0] - 0.0026, at[1] + 0.0030, at[2] + 0.0100], finish: "glow", seg: [5, 4] });
      });
      k.limb(LIMB.lids, [0, 0.015, molded ? 0.088 : 0.096], () => k.sphere(0.0166, face, { at: [at[0], at[1] + 0.0028, at[2] - 0.0015], scale: [1.12, 0.52, 0.64], theta: [0, 1.34], seg: [8, 4] }));
      // (the lower lid: a low cap that rises under the iris, so that no white shows under it: a stare shows white all round the iris)
      k.sphere(0.0166, face, { at: [at[0], at[1] - 0.0036, at[2] - 0.0008], scale: [1.14, 0.45, 0.7], theta: [1.8, Math.PI], seg: [8, 4] });
    } else {
      k.sphere(0.019, "#ece6dc", { at, scale: [1.2, 0.85, 0.6], finish: "sheen", seg: [8, 6] });
      k.sphere(0.0105, iris, { at: [at[0], at[1], at[2] + 0.009], scale: [1, 1, 0.5], finish: "sheen", seg: [8, 6] });
      k.sphere(0.005, "#0b0b0d", { at: [at[0], at[1], at[2] + 0.0125], scale: [1, 1, 0.5], finish: "sheen", seg: [6, 4] });
      k.sphere(0.021, face, { at: [at[0], at[1] + 0.006, at[2] - 0.002], scale: [1.2, 0.5, 0.62], theta: [0, 1.2], seg: [8, 4] });
    }
    if (!look.fur && !hairs) k.box([0.034, 0.007, 0.012], p.hair || shade(face, 0.6), { at: [s * 0.042, 0.04, molded ? 0.102 : 0.104], rot: [0.1, 0, s * -0.12], round: 0.003 });
  });
  // (the brows: cards of the hair's colour on the brow ridge, where this head has hair of the cards')
  const brows = hairs ? hairs[`brows_${kind}_${browKindOf(p.seed)}`] ?? hairs.brows : undefined;
  if (hairs && !look.fur && brows) sculpt(k, brows.part, { 0: { color: p.hair ? shade(p.hair, 0.85) : shade(face, 0.55), finish: "strand" } }, (g) => drawn(g.clone()), { at: sk.at, rot: sk.rot, scale: skullScale });
  // The middle of the face: a snout, a trunk, a beak, a muzzle, or a nose and a mouth
  const fore = shade(face, 1.1);
  if (drops.has("snout")) { /* (in the head) */ }
  else if (look.snout === "pig") {
    k.cyl(0.045, 0.05, fore, { at: [0, -0.034, molded ? 0.128 : 0.115], rot: [Math.PI / 2, 0, 0], seg: 12 });
    k.pair((s) => k.sphere(0.01, "#15171b", { at: [s * 0.016, -0.034, molded ? 0.153 : 0.14], seg: [6, 4] }));
  } else if (look.snout === "trunk") k.tube([[0, -0.01, 0.1], [0, -0.06, 0.15], [0, -0.13, 0.15]], (t) => 0.03 * (1 - t * 0.5), face, { along: 8, around: 6 });
  else if (look.snout === "beak") {
    if (molded && body?.more?.beak) sculpt(k, body.more.beak.part, { 0: { color: "#c9a24a", finish: "sheen" } }, (g) => g.clone());
    else k.cone(0.03, 0.09, "#c9a24a", { at: [0, -0.02, 0.14], rot: [Math.PI / 2, 0, 0], seg: 8, finish: "sheen" });
  } else if (molded) { /* (the muzzle, long and short snouts are in the head) */ }
  else if (look.snout === "muzzle") k.box([0.08, 0.06, 0.07], fore, { at: [0, -0.04, 0.1], round: 0.03 });
  else if (look.snout === "long") k.capsule(0.035, 0.07, fore, { at: [0, -0.04, 0.12], rot: [Math.PI / 2 + 0.3, 0, 0], seg: 8 });
  else if (look.snout === "short") k.capsule(0.032, 0.03, fore, { at: [0, -0.035, 0.11], rot: [Math.PI / 2, 0, 0], seg: 8 });
  else if (!look.mask && !molded) {
    // A nose with a bridge and nostrils, lips, and the line of the cheekbones
    k.box([0.016, 0.04, 0.02], face, { at: [0, 0.0, 0.108], rot: [-0.25, 0, 0], round: 0.007 });
    k.sphere(0.017, fore, { at: [0, -0.016, 0.114], scale: [1.05, 0.9, 0.95], seg: [8, 6] });
    k.pair((s) => k.sphere(0.0045, shade(face, 0.45), { at: [s * 0.007, -0.026, 0.117], seg: [5, 4] }));
    const lip = mix(face, "#b5524a", 0.32);
    k.capsule(0.0048, 0.022, lip, { at: [0, -0.047, 0.106], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.7], seg: 6 });
    k.capsule(0.0058, 0.018, shade(lip, 0.92), { at: [0, -0.055, 0.105], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.7], seg: 6 });
    k.box([0.03, 0.0025, 0.004], shade(face, 0.45), { at: [0, -0.051, 0.11] });
  }
  const overlay = { at: sk.at, rot: sk.rot, scale: skullScale };
  // (a mask on a species' own head is laid on it as the head is drawn, at its own size: the Kaleesh's face is a person's under the bone mask, the Kubaz's head is made to
  // take the goggles' strap and its eyes are in their cups)
  const masked = own ? { scale: [fit[0], fit[1], fit[2]] as V3 } : overlay;
  if (drops.has("mask")) { /* (made with the head) */ }
  else if (look.mask === "rebreather") {
    if (gear?.mask_rebreather) sculpt(k, gear.mask_rebreather.part, { 0: { color: "#9aa3ad", finish: "sheen" }, 1: { color: "#2b2f36", finish: "sheen" } }, (g) => g.clone(), masked);
    else {
      k.pair((s) => k.cyl(0.026, 0.03, "#101318", { at: [s * 0.042, 0.02, 0.1], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "glass" }));
      k.box([0.09, 0.06, 0.05], "#9aa3ad", { at: [0, -0.05, 0.105], round: 0.02, finish: "sheen" });
      k.pair((s) => k.cyl(0.008, 0.06, "#9aa3ad", { at: [s * 0.05, -0.06, 0.09], rot: [0.4, 0, s * 0.8], seg: 4 }));
    }
  } else if (look.mask === "bone") {
    if (gear?.mask_bone) sculpt(k, gear.mask_bone.part, { 0: { color: "#e8dcc0", finish: "matte" } }, (g) => g.clone(), masked);
    else k.sphere(0.118, "#e8dcc0", { phi: [Math.PI * 0.15, Math.PI * 0.7], theta: [0.6, 1.3], seg: [12, 8], finish: "sheen" });
  } else if (look.mask === "goggles") {
    if (gear?.mask_goggles) sculpt(k, gear.mask_goggles.part, { 0: { color: "#4a3626", finish: "leather" }, 1: { color: "#2b2f36", finish: "sheen" }, 2: { color: "#0e1a22", finish: "glass" } }, (g) => g.clone(), masked);
    else k.pair((s) => k.cyl(0.026, 0.03, "#2b2f36", { at: [s * 0.042, 0.02, 0.105], rot: [Math.PI / 2, 0, 0], seg: 10, finish: "glass" }));
  }
  // What grows out of the head
  // (tusks: where the species' own head says, hanging down from under its lip (an Aqualish's), else up from the lower jaw)
  const hung = ownSpec?.tusks;
  if (look.tusks && hung) {
    const [tx, ty, tz, tl] = hung;
    k.pair((s) => k.tube([[s * tx * fit[0], ty * fit[1], tz * fit[2]], [s * (tx + 0.004) * fit[0], (ty - tl * 0.55) * fit[1], (tz + 0.012) * fit[2]], [s * (tx - 0.002) * fit[0], (ty - tl) * fit[1], (tz + 0.006) * fit[2]]], (t) => 0.0115 * (1 - t * 0.75), "#e8dcc0", { along: 6, around: 6, finish: "sheen" }));
  } else if (look.tusks && !drops.has("tusks")) k.pair((s) => k.tube([[s * 0.035, -0.06, 0.09], [s * 0.045, -0.04, 0.12], [s * 0.05, 0.0, 0.13]], (t) => 0.012 * (1 - t * 0.7), "#e8dcc0", { along: 5, around: 5 }));
  // (a Twi'lek's head-tails and a Togruta's montrals: modelled, ridged, tapering, in head.glb where they are in; else tubes)
  const tail = (name: string, color: string) => gear?.[name] ? (s: number) => sculpt(k, gear[name].part, { 0: { color } }, (g) => g.clone(), { scale: [s, 1, 1] }) : undefined;
  const lekkuOf = tail("lekku", face);
  const tailsFrom = k.parts.length;
  if (look.lekku) {
    if (lekkuOf) k.pair(lekkuOf);
    else k.pair((s) => k.tube([[s * 0.05, 0.01, -0.07], [s * 0.07, -0.12, -0.14], [s * 0.06, -0.3, -0.16], [s * 0.05, -0.44, -0.13]], (t) => 0.045 * (1 - t * 0.6), face, { along: 12, around: 8 }));
  }
  if (look.montrals && gear?.montral_top) {
    const stripe = mix(face, "#f5f5f0", 0.75);
    k.pair(tail("montral_top", stripe)!);
    k.pair(tail("montral_side", stripe)!);
    sculpt(k, gear.montral_back.part, { 0: { color: stripe } }, (g) => g.clone());
  } else if (look.montrals) {
    const stripe = mix(face, "#f5f5f0", 0.75);
    k.pair((s) => k.tube([[s * 0.06, 0.07, 0], [s * 0.1, 0.17, -0.02], [s * 0.085, 0.27, -0.08]], (t) => 0.04 * (1 - t * 0.7), stripe, { along: 8, around: 7 }));
    k.pair((s) => k.tube([[s * 0.08, -0.02, 0.02], [s * 0.11, -0.16, 0.06], [s * 0.1, -0.3, 0.07]], (t) => 0.036 * (1 - t * 0.6), stripe, { along: 8, around: 7 }));
    k.tube([[0, 0.0, -0.08], [0, -0.14, -0.15], [0, -0.3, -0.16]], (t) => 0.036 * (1 - t * 0.6), stripe, { along: 8, around: 7 });
  }
  // (2026-11-05: head-tails sway as hair does: what hangs below the nape swings with the stride on `hairA`, what hangs below the shoulders' line on `hairB`; a montral that
  // stands up from the head does not move; interiors/limbs.ts humanPose)
  if (look.lekku || look.montrals) {
    k.limb(LIMB.hairA, [0, -0.01, -0.09], () => {});
    k.limb(LIMB.hairB, [0, -0.14, -0.12], () => {});
    const [yA, yB] = [k.pointOf([0, -0.02, 0])[1], k.pointOf([0, -0.15, 0])[1]];
    k.reassign(tailsFrom, (p) => (p.y < yB ? LIMB.hairB : p.y < yA ? LIMB.hairA : -1));
  }
  // (sculpted horns where species.glb has them: a Zabrak's crown, a Devaronian's curled pair, an Iktotchi's pair sweeping down past the face; made on the person's skull, so laid on as the hair is)
  // (none where the species' own head has its horns, or has them made for it: a Gotal's cones, a Chagrian's pair)
  const hornPart = look.hornStyle ? kinds?.[look.hornStyle === "crown" ? "horns_crown" : look.hornStyle === "curl" ? "horns_curl" : "horns_sweep"] : undefined;
  const hornColor = look.hornStyle === "curl" ? "#3a3029" : look.hornStyle === "sweep" ? shade(face, 0.82) : mix(face, "#d8ccb0", 0.45);
  if (drops.has("horns")) { /* (in the head, or its parts) */ }
  else if (hornPart && look.hornStyle === "crown") sculpt(k, hornPart.part, { 0: { color: hornColor, finish: "sheen" }, 1: { color: hornColor, finish: "sheen" } }, (g) => g.clone(), overlay);
  else if (hornPart) k.pair((s) => sculpt(k, hornPart.part, { 0: { color: hornColor, finish: "sheen" }, 1: { color: hornColor, finish: "sheen" } }, (g) => g.clone(), { ...overlay, scale: [overlay.scale[0] * s, overlay.scale[1], overlay.scale[2]] }));
  else if (look.horns === 1) k.cone(0.02, 0.07, "#e8dcc0", { at: [0, 0.12, 0.05], rot: [0.4, 0, 0], seg: 6 });
  else if (look.horns === 2 && !look.hornsDown) k.pair((s) => k.cone(0.018, 0.06, "#d8ccb0", { at: [s * 0.045, 0.11, 0.04], rot: [0.3, 0, s * -0.3], seg: 6 }));
  else if (look.hornsDown) k.pair((s) => k.tube([[s * 0.07, 0.08, 0.02], [s * 0.12, 0.04, 0.03], [s * 0.13, -0.06, 0.05], [s * 0.1, -0.12, 0.07]], (t) => 0.025 * (1 - t * 0.75), "#d8ccb0", { along: 8, around: 6 }));
  else if (look.horns >= 3) for (let i = 0; i < 5; i++) k.cone(0.012, 0.04, "#d8ccb0", { at: [Math.cos(i * 1.256 + 0.3) * 0.06, 0.105, Math.sin(i * 1.256 + 0.3) * 0.06], seg: 5 });
  if (look.antennae && !drops.has("antennae")) k.pair((s) => {
    k.tube([[s * 0.035, 0.1, 0], [s * 0.06, 0.18, 0.02], [s * 0.075, 0.24, 0.06]], 0.007, face, { along: 6, around: 4 });
    k.sphere(0.014, face, { at: [s * 0.075, 0.245, 0.065], seg: [6, 4] });
  });
  // Plain ears where the species has none of its own and nothing covers them
  if (plainEars && !molded) k.pair((s) => {
    k.sphere(0.026, face, { at: [s * 0.108, 0.005, -0.01], scale: [0.35, 1, 0.7], seg: [8, 6] });
    k.sphere(0.01, shade(face, 0.75), { at: [s * 0.114, 0.0, -0.006], scale: [0.4, 1, 0.8], seg: [5, 4] });
  });
  if (drops.has("ears")) { /* (in the head, or none) */ }
  else if (look.ears === "pointed") k.pair((s) => k.cone(0.025, 0.08, face, { at: [s * 0.115, 0.01, -0.01], rot: [0, 0, s * -1.3], seg: 6 }));
  else if (look.ears === "large") k.pair((s) => k.sphere(0.06, face, { at: [s * 0.12, 0.03, -0.01], scale: [0.25, 1, 0.75], seg: [10, 8] }));
  else if (look.ears === "long") k.pair((s) => k.tube([[s * 0.08, 0.08, -0.02], [s * 0.14, 0.0, -0.04], [s * 0.15, -0.2, -0.04], [s * 0.13, -0.36, -0.02]], (t) => 0.04 * (1 - t * 0.5), face, { along: 10, around: 6, scale: [0.6, 1, 1] }));
  else if (look.ears === "floppy") k.pair((s) => k.sphere(0.06, face, { at: [s * 0.12, -0.04, -0.01], scale: [0.25, 1.3, 0.7], rot: [0, 0, s * 0.3], seg: [10, 8] }));
  if (look.headTentacles && kinds?.head_tentacles) sculpt(k, kinds.head_tentacles.part, { 0: { color: face } }, (g) => g.clone(), overlay);
  else if (look.headTentacles) for (let i = 0; i < 6; i++) {
    const a = -1.2 + i * 0.48;
    k.tube([[Math.sin(a) * 0.08, 0.04, -0.06], [Math.sin(a) * 0.12, -0.1, -0.13], [Math.sin(a) * 0.13, -0.3, -0.14], [Math.sin(a) * 0.12, -0.42, -0.12]], (t) => 0.03 * (1 - t * 0.6), face, { along: 10, around: 6 });
  }
  if (look.faceTentacles && !drops.has("faceTentacles")) for (let i = 0; i < 4; i++) {
    const x = -0.045 + i * 0.03;
    k.tube([[x, -0.07, 0.08], [x * 1.2, -0.13, 0.1], [x * 1.3, -0.2, 0.08]], (t) => 0.014 * (1 - t * 0.6), face, { along: 6, around: 5 });
  }
  if (look.crest && !drops.has("crest")) k.cyl(0.11, 0.02, shade(face, 0.85), { at: [0, 0.07, -0.01], rot: [0, Math.PI / 2, Math.PI / 2], arc: Math.PI, start: -Math.PI / 2, scale: [1, 1, 0.8], seg: 10 });
  if (look.spines && !drops.has("spines")) for (let i = 0; i < 4; i++) k.cone(0.012, 0.05, shade(face, 0.8), { at: [0, 0.08 - i * 0.05, -0.1 - (i < 2 ? 0 : 0.01)], rot: [-1.2, 0, 0], seg: 5 });
  // (a face with tattoos has ink lines laid on it in one of three patterns (build-hair.py TATTOOS), dark on any skin; five dark boxes where the head is the old one)
  const ink = hairs ? hairs[`tattoo_${kind}_${browKindOf(p.seed)}`] : undefined;
  if (look.tattoos && ink && !look.marks) {
    // (not in the dress of the dark colours: ink is drawn plain)
    const dressed = k.dress;
    k.dress = undefined;
    sculpt(k, ink.part, { 0: { color: luminance(face) < 0.2 ? "#d8d0c4" : "#16181c", finish: "matte" } }, (g) => drawn(g.clone()), { at: sk.at, rot: sk.rot, scale: skullScale });
    k.dress = dressed;
  }
  else if (look.tattoos && !molded) for (const [x, y] of [[-0.05, 0.05], [0.05, 0.05], [0, -0.08], [-0.07, -0.02], [0.07, -0.02]]) k.box([0.022, 0.008, 0.01], "#1b1d21", { at: [x, y, 0.105 - Math.abs(x) * 0.25], rot: [0, x * 3, 0] });
  if (look.mane) k.blob(0.15, p.hair || shade(face, 0.7), { at: [0, -0.01, -0.04], smooth: true, rough: 0.25, seed: p.seed + 3, squash: [1.1, 1.05, 0.9] });
  // Hair, a hood or a cap
  const hairColor = p.hair;
  if (helmet === "hood") {
    // Open at the front (+z, where a sphere's angle round its axis is a quarter turn)
    k.sphere(0.145, o.top, { theta: [0, 2.0], phi: [Math.PI / 2 + 0.75, Math.PI * 2 - 1.5], seg: [16, 10], finish: "cloth", rot: [-0.25, 0, 0] });
    if (look.hooded) {
      k.cone(0.06, 0.12, o.top, { at: [0, 0.16, -0.03], rot: [-0.3, 0, 0], seg: 8, finish: "cloth" });
      k.sphere(0.11, "#0b0b0d", { at: [0, -0.005, 0.01], seg: [12, 10] });
      k.pair((s) => k.sphere(0.022, "#ffd23f", { at: [s * 0.04, 0.01, 0.1], finish: "glow", seg: [8, 6] }));
    }
  } else if (openHelmet && kitStyle) {
    // (a pilot's helmet, a Rebel trooper's, an officer's cap, over the face; the hair under it)
    sculpt(k, openHelmet, costumeDress(kitStyle, "helmet", o), (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: skullScale });
  } else if (helmet === "cap") {
    k.cyl(0.12, 0.06, o.top, { at: [0, 0.1, 0], seg: 18 });
    k.box([0.14, 0.012, 0.07], shade(o.top, 0.7), { at: [0, 0.075, 0.11], round: 0.005 });
  } else if (hairColor && !own && !look.fur && !look.headTentacles && !look.lekku && !look.montrals && look.head === "round") {
    if (hairs) {
      // (a style by who they are, and a beard for some men: HAIR_MALE, HAIR_FEMALE, BEARDS)
      const named = hairStyleOf(p.seed, !!p.fem);
      if (named && hairs[named]) {
        const from = k.parts.length;
        sculpt(k, hairs[named].part, { 0: { color: hairColor, finish: "strand" } }, (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: skullScale });
        // (hair that hangs free swings: the part of it below the nape on the limb `hairA`, below the shoulders' line on `hairB`, under it; interiors/limbs.ts humanPose)
        if (HANGING.has(named)) {
          k.limb(LIMB.hairA, [0, -0.01, -0.09], () => {});
          k.limb(LIMB.hairB, [0, -0.14, -0.12], () => {});
          const [yA, yB] = [k.pointOf([0, -0.02, 0])[1], k.pointOf([0, -0.15, 0])[1]];
          k.reassign(from, (p) => (p.y < yB ? LIMB.hairB : p.y < yA ? LIMB.hairA : -1));
        }
      }
      const beard = p.fem ? "" : beardOf(p.seed);
      if (beard && hairs[beard]) sculpt(k, hairs[beard].part, { 0: { color: shade(hairColor, 0.92), finish: "strand" } }, (g) => g.clone(), { at: sk.at, rot: sk.rot, scale: skullScale });
    } else {
      const style = (p.seed >> 2) % 5;
      if (style !== 3) k.sphere(0.123, hairColor, { theta: [0, 1.3], rot: [-0.55, 0, 0], scale: [1.02, 1, 1.05], seg: [14, 7] });
      if (style === 1) k.tube([[0, 0.02, -0.11], [0, -0.1, -0.14], [0, -0.2, -0.12]], (t) => 0.03 * (1 - t * 0.6), hairColor, { along: 6, around: 6 });
      if (style === 2) k.blob(0.1, hairColor, { at: [0, -0.07, -0.07], smooth: true, rough: 0.15, seed: p.seed, squash: [1.1, 1.4, 0.7] });
      if (style === 4) k.sphere(0.05, hairColor, { at: [0, 0.07, -0.1], seg: [10, 8] });
    }
  }
  // A space suit's bubble over the whole head, on its collar ring
  if (helmet === "bubble") {
    k.sphere(0.17, "#cfeaf7", { scale: [1, 1.05, 1.05], finish: "glass", seg: [16, 12] });
    k.torus(0.13, 0.022, "#c9ccd2", { at: [0, -0.1, 0], rot: [Math.PI / 2, 0, 0], seg: [6, 18], finish: "sheen" });
  }
  // What is put on the head (goggles, a mask, an earpiece, a helmet): fitted to the skull this species has (interiors/anchors.ts)
  const traits: HeadTraits = { skull: sk.scale[0], lift: sk.at[1], snout: !!look.snout };
  for (const a of p.attach) {
    if (a.slot !== "head" || !a.name) continue;
    const fit = headFit(a.name, modelInfo(a.name)?.box ?? [-0.05, -0.05, -0.05, 0.05, 0.05, 0.05], traits);
    if (fit) k.addModel(a.geometry, { at: fit.at, rot: fit.rot, scale: fit.scale * a.scale });
  }
}

// How big a person's head is against the head the parts were made for (2026-12-03: a tenth smaller, on a longer neck)
export const HEAD_SCALE = 0.9;
