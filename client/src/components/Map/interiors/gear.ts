// Which model stands for a piece of equipment (2026-10-19). One mapping serves the shelves (stock.ts), the people who carry things
// (figures hold, wear and carry them) and the list of what has no model yet (tools/model-coverage.ts). Pure: tests/interiors/gear.test.ts.
// An item's equipment category, name and class are the rules data's (shared/data/sw5e/equipment.json); nothing here is a rule.
import { hungWeapon, kitWeaponOf, KIT, THROWN_SIZE, type Kind } from "./weapons";
import { KITBASH, type KitLook } from "./kitbash";
import { KENNEY_BLASTER } from "./weapons";
import { assetPath, itemRef, modelInfo, needsBlade, pivotOf, socketCentred, type Fit } from "./items";
import { POOLS } from "./stock";
import { HEAD_PLACE, TORSO_PLACE } from "./anchors";
import { saberKitOf, type SaberKit } from "./saberplay";
import type { ThrowStyle } from "./limbs";
import { fightFactsOf } from "@shared/logic";
import { rarityRank } from "@shared/logic/enhancedItems";

export interface Item {
  name: string;
  equipmentCategory: string;
  armorClassification?: string;
  weaponClassification?: string;
}

// How well an item is covered: `dedicated` has a model of its own, `shared` one model that stands for its kind or class (most weapons
// share one of a dozen designs), `code` is built by the map's own code, `none` has nothing yet
export type Bucket = "dedicated" | "shared" | "code" | "none";
export interface Coverage {
  bucket: Bucket;
  // The model, under /assets, without ".glb"
  model?: string;
  // What it is, in a few words
  what: string;
}

const kit = (name: string) => `${KITBASH.replace("/assets/", "")}/${name}`;
const blaster = (name: string) => `${KENNEY_BLASTER.replace("/assets/", "")}/${name}`;

// Medical items that have their own model, by name
const MEDICAL: [RegExp, string, Bucket][] = [
  [/^medpac$/i, "medpac", "dedicated"],
  [/^traumakit$/i, "trauma-case", "dedicated"],
  [/antitoxkit|repair kit/i, "medpac", "shared"],
  [/^arm prosthesis$/i, "prosthesis-arm", "dedicated"],
  [/^forearm prosthesis$/i, "prosthesis-arm", "shared"],
  [/^hand prosthesis$/i, "prosthesis-hand", "dedicated"],
  [/^leg prosthesis$/i, "prosthesis-leg", "dedicated"],
  [/^foot prosthesis$/i, "prosthesis-leg", "shared"],
  [/^eye prosthesis$/i, "prosthesis-eye", "dedicated"],
];

export function coverageOf(item: Item): Coverage {
  const { name, equipmentCategory: category } = item;
  // A model made for this item (interiors/items.ts: the catalogue and the index of the item models)
  const ref = itemRef(name);
  if (ref?.model.startsWith("kitbash:")) return { bucket: "shared", model: kit(ref.model.slice(8)), what: ref.model.slice(8) };
  const own = ref && !ref.model.startsWith("weapon:") ? assetPath(ref.model) : undefined;
  if (ref && own) return { bucket: "dedicated", model: own, what: ref.blade ? `${ref.model}, ${ref.blade} blade` : ref.model };
  switch (category) {
    case "Weapon": {
      const hung = hungWeapon(name, item.weaponClassification);
      if (hung.file) return { bucket: "shared", model: `${(hung.dir ?? KENNEY_BLASTER).replace("/assets/", "")}/${hung.file}`, what: `${hung.kind} design` };
      return { bucket: "code", what: `${hung.kind}, drawn in code` };
    }
    case "Armor": {
      if (item.armorClassification === "Shield") return /generator/i.test(name) ? { bucket: "shared", model: kit("shield-generator"), what: "shield generator" } : { bucket: "shared", model: kit("shield-physical"), what: "physical shield" };
      const weight = ({ Light: "armour-light", Medium: "armour-medium", Heavy: "armour-heavy" } as Record<string, string>)[item.armorClassification ?? ""];
      return weight ? { bucket: "shared", model: kit(weight), what: `${item.armorClassification!.toLowerCase()} armour suit` } : { bucket: "none", what: "armour of no class" };
    }
    case "Kit": return { bucket: "shared", model: kit("kit-case"), what: "kit case, roll or bag" };
    case "Tool": return { bucket: "shared", model: kit("tool-roll"), what: "tool roll" };
    case "Medical": {
      const found = MEDICAL.find(([m]) => m.test(name));
      return found ? { bucket: found[2], model: kit(found[1]), what: found[1] } : { bucket: "none", what: "no model" };
    }
    case "Explosive": return /^grenade|thermal detonator/i.test(name) ? { bucket: "shared", model: blaster("grenade-a"), what: "grenade" } : { bucket: "none", what: "no model (mines, charges)" };
    case "Ammunition": return /cell|clip|mag\b|cartridge|collimator|calibrator/i.test(name) ? { bucket: "shared", model: blaster("clip-large"), what: "power clip" } : { bucket: "none", what: "no model (arrows, bolts, darts, missiles)" };
    case "Storage": return /^crate$/i.test(name) ? { bucket: "dedicated", model: blaster("crate-medium"), what: "crate" } : { bucket: "none", what: "no model" };
    default: return { bucket: "none", what: "no model" };
  }
}

// The costume kits a figure can be drawn in (2026-11-29, tools/blender/build-armour.py; people.tsx costumeKit): plates over a bodyglove (trooper), Mandalorian-style
// armour (mando) and a bounty hunter's (merc), a Rebel's and an Imperial's flight suit (pilot, tiepilot), an Imperial officer's uniform (imperial), Jedi-style robes
// (jedi), a Rebel trooper's vest (rebel), a smuggler's vest and gun belt (smuggler), a spacer's jacket (spacer)
export type CostumeStyle = "trooper" | "mando" | "merc" | "pilot" | "tiepilot" | "imperial" | "jedi" | "rebel" | "smuggler" | "spacer";
// What a suit of armour of the rules data is drawn as: by what it is made of and what kind of suit it is, as its name says (the way suitStyleOf reads a
// suit's), its weight the rules data's own class. Beskar is Mandalorian; plastoid and composite plate a trooper's way; mesh, weave, battle and assault armour and an
// exoskeleton are a soldier of fortune's plates; a light combat suit or fibre armour a padded vest. Its colour: the metal or the plastoid it is
export function costumeOfArmour(name: string, weight?: "light" | "medium" | "heavy"): { costume: CostumeStyle; plate: string } | undefined {
  const n = name.toLowerCase();
  if (/beskar/.test(n)) return { costume: "mando", plate: "#8a949e" };
  if (/plastoid/.test(n)) return { costume: "trooper", plate: "#e9edf0" };
  if (/composite/.test(n)) return { costume: "trooper", plate: "#7b8794" };
  if (/exoskeleton|assault|battle|laminanium/.test(n) || weight === "heavy") return { costume: "merc", plate: /durasteel|exoskeleton/.test(n) ? "#59636d" : "#6f7448" };
  if (/mesh|weave/.test(n) || weight === "medium") return { costume: "merc", plate: /neutronium/.test(n) ? "#3f4650" : "#7b8794" };
  if (weight === "light") return { costume: "rebel", plate: "#4a4f3a" };
  return undefined;
}
// What clothes of the rules data are drawn as, where no armour is worn: a dress uniform an officer's, a traveller's clothes a spacer's jacket, clandestine ones a
// smuggler's vest (common, fine clothes and a costume are what the figure's role dresses it in)
export function costumeOfClothes(name: string): CostumeStyle | undefined {
  const n = name.toLowerCase();
  if (!/^clothes/.test(n)) return undefined;
  return /dress uniform/.test(n) ? "imperial" : /traveler|traveller/.test(n) ? "spacer" : /clandestine/.test(n) ? "smuggler" : undefined;
}

// The weight of armour a name stands for, from the rules data's own class (never from a list of names)
export const armourWeight = (item: Pick<Item, "armorClassification">): "light" | "medium" | "heavy" | "shield" | undefined =>
  ({ Light: "light", Medium: "medium", Heavy: "heavy", Shield: "shield" } as const)[(item.armorClassification ?? "") as "Light"];

// The kinds of weapon that are drawn in code when the item has no model of its own (the item models cover them now: sabers, bows, whips and
// thrown weapons by name; this is what a name the index lacks falls back to)
export const CODE_KINDS: Kind[] = ["saber", "dualsaber", "bow", "whip", "shield", "thrown", "other"];

// ---------------------------------------------------------------------------------------------
// What a figure carries, wears and holds (2026-10-19): the models that go on a person's body. `wantsOf` says which; the humanoid builder
// (models.tsx) knows where on the body each goes, and bakes them into the figure so that they swing with the limb they are on.
// ---------------------------------------------------------------------------------------------

// A thing carried, as the rules data names it
export type GearItem = Item;
// What a character has on them, resolved from the equipment they chose (equippedNow) and carry
export interface Gear {
  // The weapons wielded, the main one first
  weapons: GearItem[];
  // The weight of armour worn, from the rules data's class (never from its name), and the shield carried
  bodyClass?: "light" | "medium" | "heavy";
  // The armour worn, as the rules data names it (what it is drawn as: costumeOfArmour)
  bodyArmour?: string;
  shield?: GearItem;
  // Everything else carried: kits, tools, medical supplies, prostheses
  carried: GearItem[];
  // The names of what is put on (the character's `wearing`): a suit, a mask, goggles
  worn?: string[];
  // The zoom of the scope fitted in the main weapon (the figure's gun carries it on its rail)
  optic?: number;
  // The modifications fitted in the main weapon, with their rarity (drawn on it: fitsOf)
  mods?: Mod[];
}
export interface Mod { name: string; rarity?: string }
export type Hand = "" | "pistol" | "rifle" | "saber" | "saber2" | "pike" | "gaffi" | "vibro" | "axe" | "bowcaster" | "bow" | "tool" | "tray" | "datapad" | "staff" | "play" | "throw";
// Where on the body a model goes: the main hand, the other arm (a shield), either hip, the back, the right arm or the left leg (prostheses),
// the front of the belt (a buckle, a power pack), the right shoulder (a pauldron, a cannon), the right wrist (a wristpad)
export type Slot = "weapon" | "shield" | "hipR" | "hipL" | "back" | "armR" | "legL" | "belt" | "shoulder" | "wrist" | "head" | "neck" | "torso" | "finger";
export interface Want {
  slot: Slot;
  // Under /assets, without ".glb"
  model: string;
  look: KitLook;
  // How big, against its own size (a person's hand is smaller than a rack's reach)
  scale: number;
  // For a model of the item catalogue: its name there (its sockets and parts are looked up by it), and, for a saber with a blade shape
  // of its own, that blade (the file under /assets, its catalogue name, and how long against the shape's own length)
  name?: string;
  blade?: { model: string; name: string; scale: number };
  // Where the hand closes on it, in the model's own (centred) frame: its `grip` socket; and where the second hand of a two-handed
  // weapon closes: its `off_hand` socket
  grip?: [number, number, number];
  offHand?: [number, number, number];
  // Where its shots leave: its `muzzle` socket (see Attach in models.tsx)
  muzzle?: [number, number, number];
  // Where the eye looks along it: its `eye` socket (the kit's guns)
  eye?: [number, number, number];
  // A blaster built as a whole gun (`model` "kit:<design>": weapons.ts KIT): the zoom of the scope on its rail, if it has one
  optic?: number;
  // The modifications drawn on it
  fits?: Fit[];
}
// The colour of each rarity, by rarityRank (the same as the names in the pack: DowntimePanels RARITY_TONE)
export const RARITY_HEX = ["#9ca3af", "#86efac", "#7dd3fc", "#c4b5fd", "#fcd34d", "#fda4af"];
// Where each modification sits on a weapon: a gun's scopes on its rail, what goes on a barrel under the muzzle, a stock or a magazine below, the rest on
// the sides of its receiver; a blade's on its sides above the grip, a grip's or a frame's below it; a saber's round its hilt
export function fitsOf(w: Want, mods: Mod[]): Fit[] {
  const saber = !!w.name?.startsWith("saber-");
  const box = w.model.startsWith("kit:") ? KIT[w.name ?? ""]?.box : modelInfo(w.name ?? "")?.box;
  if (!box) return [];
  const half = (box[5] - box[2]) / 2;
  const grip = w.grip ?? [0, 0, -half * 0.6];
  const middle = (part: string): number | undefined => { const p = pivotOf(w.name!, part); return p && p[2] - (box[2] + box[5]) / 2; };
  let sides = 0;
  const out: Fit[] = [];
  for (const mod of mods) {
    const model = itemRef(mod.name)?.model;
    if (!model?.startsWith("mod-") || out.length >= 6) continue;
    const base = { model, scale: saber ? 0.32 : 0.6, tint: RARITY_HEX[rarityRank(mod.rarity ?? "standard")] };
    const flank = () => { const n = sides++; return { side: n % 2 ? ("left" as const) : ("right" as const), step: n >> 1 }; };
    if (saber) {
      const { side, step } = flank();
      out.push({ ...base, y: grip[1], z: (middle("handle") ?? grip[2]) + (step - 0.5) * 0.024, side });
    } else if (w.muzzle) {
      const rail = KIT[w.name ?? ""]?.sockets.rail;
      if (model === "mod-scope") { if (!w.optic && rail) out.push({ ...base, y: rail[1], z: rail[2], side: "top" }); }
      else if (/barrel|bayonet|silencer|compensating|dampener|splitter|pulsator|flashlight|harpoon/i.test(mod.name)) out.push({ ...base, y: 0, z: w.muzzle[2] - 0.045 - 0.06 * out.filter((f) => f.side === "under" && f.z > 0).length, side: "under" });
      else if (/stock/i.test(mod.name)) out.push({ ...base, y: 0, z: -half + 0.04, side: "under" });
      else if (/magazine/i.test(mod.name)) out.push({ ...base, y: 0, z: grip[2] + 0.09, side: "under" });
      else { const { side, step } = flank(); out.push({ ...base, y: ((rail?.[1] ?? w.muzzle[1]) + grip[1]) / 2, z: grip[2] + 0.05 + 0.06 * step, side }); }
    } else if (/grip|frame/i.test(mod.name)) out.push({ ...base, scale: 0.4, y: 0, z: Math.max(-half + 0.02, grip[2] - 0.05), side: "under" });
    else { const { side, step } = flank(); out.push({ ...base, scale: 0.4, y: grip[1], z: grip[2] + 0.1 + 0.05 * step, side }); }
  }
  return out;
}

// How a catalogue model is looked at: left in its own colours when they mean something (a blade, a grenade's type, a suit's use), else in
// the palette of what it is (a weapon in gunmetal, armour, medicine, a kit)
export function lookOfModel(model: string): KitLook {
  const info = modelInfo(model);
  if (!info) return "kit";
  if (info.meta.tone === "none") return "plain";
  const kind = info.meta.kind ?? "";
  if (info.meta.slot === "weapon" || info.meta.slot === "weapon-accessory" || kind === "weapon") return "weapon";
  if (info.meta.slot === "shield" || info.meta.slot === "stand" || kind === "armour" || kind === "shield") return "armour";
  if (kind === "medical" || kind === "injector") return "medical";
  // Things worn on a body are leather and canvas
  if (["hipR", "hipL", "back", "belt", "shoulder", "wrist", "head", "neck", "feet", "hands", "forearm", "torso", "finger", "body"].includes(info.meta.slot ?? "")) return "worn";
  return "kit";
}
// What the slot of a catalogue model's `meta.slot` means on a figure, if it is worn at all
const SLOT_OF: Record<string, Slot> = { hipR: "hipR", hipL: "hipL", back: "back", belt: "belt", shoulder: "shoulder", wrist: "wrist" };
// What goes on the head, neck, trunk and fingers is placed by what it is (anchors.ts HEAD_PLACE, TORSO_PLACE): one of each place
const BODY_SLOTS = ["head", "neck", "torso", "finger"];

// A sealed suit a figure wears is drawn as one (2026-10-21; the rules data's suits: gear.ts `suitOf`): a space suit with a bubble helmet and
// a life-support pack, a diving or water suit with a brass dome, any other (hazard, chemical, flame-proof ...) with a hood and a filter
export type SuitStyle = "space" | "hazard" | "diving";
export function suitStyleOf(name: string): SuitStyle | undefined {
  if (!/suit$/i.test(name)) return undefined;
  if (/^space suit/i.test(name)) return "space";
  if (/^(diving|water) suit/i.test(name)) return "diving";
  return /^(hazard|chemical|flame-proof|stabilizer|dampening|conductive|mind-shielding) suit/i.test(name) ? "hazard" : undefined;
}
// The suit a figure has on, if any (only what is put on counts)
export const suitWorn = (gear: Gear | undefined): SuitStyle | undefined => gear?.worn?.map(suitStyleOf).find(Boolean);
// Gloves and boots drawn on the hands and feet: shock gloves and handwraps; boots, and rocket boots with their thrusters
export function glovesOf(gear: Gear | undefined): "plain" | "shock" | undefined {
  const names = (gear?.carried ?? []).map((i) => i.name);
  if (names.some((n) => /shock gloves/i.test(n))) return "shock";
  return names.some((n) => /gloves|handwraps/i.test(n)) ? "plain" : undefined;
}
export function bootsOf(gear: Gear | undefined): "plain" | "rocket" | undefined {
  const names = (gear?.carried ?? []).map((i) => i.name);
  if (names.some((n) => /rocket boots/i.test(n))) return "rocket";
  return names.some((n) => /boots|kickers/i.test(n)) ? "plain" : undefined;
}
export const hasBandolier = (gear: Gear | undefined) => (gear?.carried ?? []).some((i) => /^bandolier$/i.test(i.name));

// The pose a weapon is held in, from its kind: a blaster pistol at the side, a rifle across the body, a blade up and forward
export function handOf(item: GearItem | undefined): Hand | undefined {
  if (!item || item.equipmentCategory !== "Weapon") return undefined;
  // (a gun of the weapon kit is held as it is built: in one hand when its second hand's place is its grip, else across the body: weapons.ts KIT)
  const w = weaponWant(item.name, item.weaponClassification);
  if (w?.model.startsWith("kit:gun_") && w.grip && w.offHand) return w.grip.join() === w.offHand.join() ? "pistol" : "rifle";
  const kind = hungWeapon(item.name, item.weaponClassification).kind;
  // (2026-12-03: a bow is drawn and loosed: limbs.ts holdOf "bow"; a bowcaster is shouldered as a gun)
  if (kind === "bow" && isBowModel(item.name)) return "bow";
  // (2026-11-30: a thrown weapon, a net, a bolas, a chakram, a dart, an atlatl, is held to be thrown: limbs.ts holdOf "throw")
  const by: Partial<Record<Kind, Hand>> = { pistol: "pistol", carbine: "rifle", rifle: "rifle", heavy: "rifle", launcher: "rifle", saber: "saber", dualsaber: "saber2", sword: "vibro", dagger: "vibro", axe: "axe", mace: "axe", spear: "pike", staff: "staff", bow: "bowcaster", thrown: "throw" };
  return by[kind];
}

// How a weapon is used in a fight (2026-11-30, the clash gallery `?section=clash`): fired (a gun, a bow: the kick and a bolt), swung (a blade, an axe, a pike, a staff,
// a saber: the strikes of its style), thrown, or none of these (a whip that is no saber, a shield, a trap: it is carried and has no strike of its own yet)
export type WeaponUse = "fire" | "swing" | "throw" | "none";
// (`arrow`: a bow, whose shot is an arrow, not a bolt: drawn as the vibrodart's model at an arrow's length, ARROW; 2026-12-03, the user: "Shots from the
// bow are drawn as blaster/laser fire this is WRONG, they should use the same asset as the vibrodart (this may need to be scaled up)")
export interface WeaponFacts { kind: Kind; hand: Hand | undefined; use: WeaponUse; saber: boolean; kit: SaberKit; toss?: Toss; arrow?: boolean }
// The model a bow's arrow is drawn with, and how much it is enlarged: the dart, 0.12 m, made an arrow of about 0.75 m
export const ARROW = { model: "vibrodart", scale: 6.2 };
export const isBowModel = (name: string) => { const ref = itemRef(name); return !!ref && modelInfo(ref.model)?.meta.hand === "bow"; };
// How a thrown weapon goes (2026-11-30, the user: "ensure that these weapons are unique with relevant defensive reactions (ie. bolas and net should trap the
// defender ...)"): how it is thrown (skeleton.ts ThrowStyle, by its model: a bolas whirled, a net cast, a chakram skimmed, a dart flicked, anything else
// overhand), the model that flies, and what the rules data says it does: it comes back to the hand (the "returning" property), it snares (the text's
// "restrained until it is freed", shared/logic fightFactsOf: a bolas the legs, a net the body), or it is a sling that throws a grenade (an atlatl: the
// grenade flies, and bursts)
export interface Toss { style: ThrowStyle; flies: string; returns: boolean; snare?: "legs" | "body"; grenade: boolean }
const TOSS_STYLE: [RegExp, ThrowStyle][] = [[/^bolas$/, "twirl"], [/^net$/, "cast"], [/^chakram$/, "disc"], [/dart$/, "flick"]];
// How a thrown weapon's model is thrown (the figure holds a dart point first: models.tsx)
export const tossStyleOf = (model: string): ThrowStyle => TOSS_STYLE.find(([m]) => m.test(model))?.[1] ?? "overhand";
export function weaponFacts(name: string, classification = "", rules?: { description?: string; properties?: string[] }): WeaponFacts {
  const kind = hungWeapon(name, classification).kind;
  const hand = handOf({ name, equipmentCategory: "Weapon", weaponClassification: classification } as GearItem);
  const saber = hand === "saber" || hand === "saber2";
  const use: WeaponUse = hand === "pistol" || hand === "rifle" || hand === "bowcaster" || hand === "bow" ? "fire" : saber || hand === "vibro" || hand === "axe" || hand === "pike" || hand === "staff" ? "swing" : hand === "throw" ? "throw" : "none";
  const facts: WeaponFacts = { kind, hand, use, saber, kit: saber ? saberKitOf(name, hand) : "single", ...(isBowModel(name) ? { arrow: true } : {}) };
  if (use !== "throw") return facts;
  const model = itemRef(name)?.model ?? "";
  const text = rules?.description ?? "";
  const grenade = /throw (?:a )?grenades?/i.test(text);
  const snared = fightFactsOf(name, text)?.snare;
  facts.toss = {
    style: grenade ? "overhand" : tossStyleOf(model),
    flies: grenade ? "grenade-fragmentation" : model,
    returns: (rules?.properties ?? []).some((p) => /^returning/i.test(p)),
    ...(snared ? { snare: /hit by an? bolas/i.test(text) ? ("legs" as const) : ("body" as const) } : {}),
    grenade,
  };
  return facts;
}

// What an NPC holds, by the pose their outfit gives (the name stands for a design of that kind; the data has them all) ...
export const HAND_WEAPON: Partial<Record<Hand, string>> = { pistol: "Blaster pistol", rifle: "Blaster rifle", vibro: "Vibroblade", axe: "Vibroaxe", pike: "Vibropike", staff: "Electrostaff", saber: "Lightsaber", saber2: "Doublesaber" };
// ... or one of the common weapons held that way, picked by their name, so that a crowd does not carry one gun (2026-12-07; the same person holds the same
// each time; each is a design of the weapon kit held as the pose holds it: one hand for a pistol, two for a rifle)
export const HAND_WEAPONS: Partial<Record<Hand, string[]>> = {
  pistol: ["Blaster pistol", "Heavy pistol", "Light pistol", "Hold-out", "Slugpistol", "Ion pistol"],
  rifle: ["Blaster rifle", "Blaster carbine", "Heavy carbine", "Repeating blaster", "Slugthrower", "Heavy blaster rifle"],
  vibro: ["Vibroblade", "Vibrosword", "Vibrosabre", "Vibrocutlass", "Vibrodagger", "Techblade"],
  axe: ["Vibroaxe", "Vibromace", "Vibrohammer", "Vibrobaton", "Techaxe", "Riot baton"],
  pike: ["Vibropike", "Vibrospear", "Vibroglaive"],
  staff: ["Electrostaff", "Techstaff", "Vibrostaff"],
};
// ... and, for one who fights with a saber of a kind (saberplay.ts SaberKit), the weapon of the books that is that kind (2026-11-04)
export const KIT_WEAPON: Record<SaberKit, string> = { single: "Lightsaber", broad: "Broadsaber", crossguard: "Crossguard saber", staff: "Doublesaber", dual: "Lightsaber", whip: "Saberwhip" };

// The base weapon an enhanced weapon is built on ("sniper rifle", "any blaster"): its name in the rules data, so that it takes that design
const BASE_WEAPON: [RegExp, string][] = [[/vibroweapon|vibro/, "Vibroblade"], [/lightweapon|saber/, "Lightsaber"], [/blaster|^any$|pistol/, "Blaster pistol"], [/sniper/, "Sniper rifle"], [/rifle|nightstinger/, "Blaster rifle"], [/shotgun/, "Shotgun"], [/launcher/, "Grenade launcher"]];
const baseWeaponOf = (sub: string) => BASE_WEAPON.find(([m]) => m.test(sub))?.[1] ?? sub;

const weaponWant = (name: string, classification?: string): Want | undefined => {
  // A weapon with a model made for it (sabers, bows, whips, thrown weapons, a bowcaster...)
  // (2026-11-30, the user: "None of the thrown weapons are drawn in hand": the net, the bolas, the chakram and the dart are the catalogue's "thrown" models)
  const ref = itemRef(name);
  const own = ref && !ref.model.startsWith("weapon:") ? assetPath(ref.model) : undefined;
  if (ref && own && (modelInfo(ref.model)?.meta.slot === "weapon" || modelInfo(ref.model)?.meta.slot === "thrown")) {
    const blade = needsBlade(ref) && assetPath(`blade-${ref.blade}`) ? { model: assetPath(`blade-${ref.blade}`)!, name: `blade-${ref.blade}`, scale: ref.bladeScale ?? 1 } : undefined;
    // (a saber model is a hilt and a short blade, a third of a metre in all: in a hand it is drawn nearly three times that, a blade of a real length)
    return { slot: "weapon", model: own, look: lookOfModel(ref.model), scale: ref.model.startsWith("saber-") ? 0.85 * 2.8 : heldScale(ref.model), name: ref.model, grip: socketCentred(ref.model, "grip"), offHand: socketCentred(ref.model, "off_hand"), muzzle: socketCentred(ref.model, "muzzle"), ...(blade ? { blade } : {}) };
  }
  // An enhanced weapon built on a base weapon takes that weapon's design
  if (ref?.model.startsWith("weapon:")) {
    const base = baseWeaponOf(ref.model.slice(7));
    if (base !== name) return weaponWant(base);
  }
  // A gun, a blade or a hafted weapon is a design of the weapon kit, each weapon its own, with its sockets and the scope it always carries (weapons.ts)
  const built = kitWeaponOf(name, classification);
  if (built) {
    const m = KIT[built.design];
    // (with its muzzle and the eye of its sights: limbs.ts gunArms holds a gun by its sights)
    return { slot: "weapon", model: `kit:${built.design}`, look: "weapon", scale: built.scale * 0.85, name: built.design, grip: m.sockets.grip, offHand: m.sockets.off_hand, muzzle: m.sockets.muzzle, eye: m.sockets.eye, ...(m.optic ? { optic: m.optic } : {}) };
  }
  const hung = hungWeapon(name, classification);
  return hung.file ? { slot: "weapon", model: `${(hung.dir ?? KENNEY_BLASTER).replace("/assets/", "")}/${hung.file}`, look: "weapon", scale: hung.scale * 0.85 } : undefined;
};

const fittedWant = (w: Want, gear?: Pick<Gear, "optic" | "mods">): Want => {
  const seen = gear?.optic && w.model.startsWith("kit:") ? { ...w, optic: Math.max(w.optic ?? 0, gear.optic) } : w;
  const fits = gear?.mods?.length ? fitsOf(seen, gear.mods) : [];
  return fits.length ? { ...seen, fits } : seen;
};
// The model of one item, to be looked at by itself (ItemModel.tsx ItemViewer): a weapon with what is fitted in it, or the model of anything else
export function wantOfItem(item: Item, fitted?: Pick<Gear, "optic" | "mods">): Want | undefined {
  const ref = itemRef(item.name);
  const weapon = item.weaponClassification || ref?.model.startsWith("weapon:") || modelInfo(ref?.model ?? "")?.meta.slot === "weapon" ? weaponWant(item.name, item.weaponClassification) : undefined;
  if (weapon) return fittedWant(weapon, fitted);
  const own = ref && assetPath(ref.model);
  if (ref && own) return { slot: "belt", model: own, look: lookOfModel(ref.model), scale: 1, name: ref.model };
  const model = coverageOf(item).model;
  return model ? { slot: "belt", model, look: KIT_LOOK[model.replace("kenney-kitbash/", "")] ?? "plain", scale: 1 } : undefined;
}

// How much an item model is enlarged where it is held (the figure's own 0.85; a thrown weapon to its size in use, weapons.ts THROWN_SIZE); what it
// throws is drawn the same in the air
export function heldScale(model: string): number {
  const size = THROWN_SIZE[model];
  const b = modelInfo(model)?.box;
  if (!size || !b) return 0.85;
  return (0.85 * size) / Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2], 0.01);
}

const BY_ROLE: [RegExp, Want][] = [
  [/medic|doctor|surgeon|healer|nurse/i, { slot: "hipL", model: kit("medpac"), look: "medical", scale: 0.5 }],
  [/mechanic|engineer|technician|tinker|repair|smith/i, { slot: "hipR", model: kit("tool-roll"), look: "kit", scale: 0.45 }],
  [/merchant|trader|dealer|vendor|clerk/i, { slot: "hipR", model: kit("kit-bag"), look: "kit", scale: 0.5 }],
  [/scout|ranger|hunter|trapper|trailblazer/i, { slot: "back", model: kit("kit-roll"), look: "kit", scale: 0.55 }],
];

// The models a person has: their weapon (by their outfit's pose for an NPC, by what they wield for a character), a shield, kits and
// tools on the hips and back, prostheses on the limbs they replace
// A stable number from a name, to pick the same instrument for the same musician each time
const hashName = (text: string) => Array.from(text).reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);

export function wantsOf(hand: Hand, gear?: Gear, role = "", name = "", saberKit?: SaberKit): Want[] {
  const out: Want[] = [];
  // A musician plays an instrument, one of the catalogue's by their name
  if (hand === "play" && !gear) {
    const model = POOLS.instruments[hashName(name || role) % POOLS.instruments.length];
    const own = assetPath(model);
    return own ? [{ slot: "weapon", model: own, look: lookOfModel(model), scale: 1, name: model, grip: socketCentred(model, "grip"), offHand: socketCentred(model, "off_hand") }] : [];
  }
  const main = gear ? gear.weapons[0] : undefined;
  // A person with no weapon of their own wielded holds what their pose says (an NPC's blaster, a Force user's saber)
  const pool = HAND_WEAPONS[hand];
  const npcWeapon = !gear && pool && (name || role) ? pool[hashName(name || role) % pool.length] : HAND_WEAPON[hand];
  const w = main ? weaponWant(main.name, main.weaponClassification) : (!gear || hand === "saber" || hand === "saber2") && npcWeapon ? weaponWant(saberKit && (hand === "saber" || hand === "saber2") ? KIT_WEAPON[saberKit] : npcWeapon) : undefined;
  if (w) out.push(fittedWant(w, gear));
  if (!gear) {
    const r = BY_ROLE.find(([m]) => m.test(role));
    if (r) out.push(r[1]);
    return out;
  }
  if (gear.shield) {
    // A named shield has a model of its own, sized by its weight (about as wide as the kit's, at this scale)
    const ref = itemRef(gear.shield.name);
    const own = ref && !ref.model.startsWith("kitbash:") ? assetPath(ref.model) : undefined;
    if (ref && own) out.push({ slot: "shield", model: own, look: lookOfModel(ref.model), scale: /generator/i.test(gear.shield.name) ? 0.6 : 0.8, name: ref.model });
    else out.push(/generator/i.test(gear.shield.name) ? { slot: "shield", model: kit("shield-generator"), look: "armour", scale: 0.5 } : { slot: "shield", model: kit("shield-physical"), look: "armour", scale: 0.5 });
  }
  const free: Slot[] = ["hipR", "hipL", "back", "belt", "shoulder", "wrist"];
  const placed: string[] = [];
  for (const item of gear.carried) {
    // An item with a model made for it that is worn (a holster, a quiver, a pack, a buckle, a pauldron, a wristpad) goes where its model says,
    // or on the other hip when that one is taken
    const ref = itemRef(item.name);
    const info = ref && !ref.model.includes(":") ? modelInfo(ref.model) : undefined;
    const worn = info ? SLOT_OF[info.meta.slot ?? ""] : undefined;
    // Head, neck, trunk and fingers: one of each place, a mask or goggles only when put on
    if (ref && info && BODY_SLOTS.includes(info.meta.slot ?? "")) {
      const slotName = info.meta.slot as Slot;
      const place = slotName === "head" ? HEAD_PLACE[ref.model] : slotName === "finger" ? "finger" : TORSO_PLACE[ref.model];
      const key = `${slotName}:${place}${slotName === "finger" ? `:${placed.filter((x) => x.startsWith("finger")).length}` : ""}`;
      if (place && !placed.includes(key) && (slotName !== "head" || !!gear.worn?.includes(item.name)) && (slotName !== "finger" || placed.filter((x) => x.startsWith("finger")).length < 2)) {
        placed.push(key);
        out.push({ slot: slotName, model: assetPath(ref.model)!, look: lookOfModel(ref.model), scale: 1, name: ref.model });
      }
      continue;
    }
    if (ref && info && worn) {
      const slot = free.includes(worn) ? worn : worn === "hipR" && free.includes("hipL") ? "hipL" : worn === "hipL" && free.includes("hipR") ? "hipR" : undefined;
      if (slot) {
        free.splice(free.indexOf(slot), 1);
        out.push({ slot, model: assetPath(ref.model)!, look: lookOfModel(ref.model), scale: 1, name: ref.model });
      }
      continue;
    }
    const c = coverageOf(item);
    const name = c.model?.replace("kenney-kitbash/", "");
    if (!name) continue;
    if (/^(arm|forearm|hand) prosthesis$/i.test(item.name) && !out.some((x) => x.slot === "armR")) out.push({ slot: "armR", model: kit("prosthesis-arm"), look: "prosthetic", scale: 1 });
    else if (/^(leg|foot) prosthesis$/i.test(item.name) && !out.some((x) => x.slot === "legL")) out.push({ slot: "legL", model: kit("prosthesis-leg"), look: "prosthetic", scale: 1 });
    else if (/^(kit-case|kit-bag|kit-roll|tool-roll|medpac|trauma-case)$/.test(name) && free.length) {
      const slot = name === "kit-roll" && free.includes("back") ? "back" : free.find((s) => s !== "back") ?? free[0];
      free.splice(free.indexOf(slot), 1);
      out.push({ slot, model: c.model!, look: KIT_LOOK[name], scale: slot === "back" ? 0.55 : 0.45 });
    }
  }
  return out;
}
const KIT_LOOK: Record<string, KitLook> = { "kit-case": "kit", "kit-bag": "kit", "kit-roll": "kit", "tool-roll": "kit", medpac: "medical", "trauma-case": "medical" };
