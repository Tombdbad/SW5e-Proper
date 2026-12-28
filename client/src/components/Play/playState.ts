// What the play screen and its parts share: the state of play kept with the character, a check as it is asked and answered, and small helpers.
import type { Contract } from "@shared/logic/contracts";
import { savedPools } from "@/lib/sw5e/characterCalculation";
import type { Boon, Fitted, Note, Recording, Supplies, ShipPart } from "@shared/logic";

export const hashString = (t: string) => Array.from(t).reduce((n, ch) => (Math.imul(n, 31) + ch.charCodeAt(0)) | 0, 7) >>> 0;

// What the character is in the middle of, kept with the character (`playState`)
export interface PlayState {
  // At the helm of the party's water craft (its id), out on the water of a place on the sea or under it (shared/logic "Over the water")
  afloat?: string;
  // Uses of the kit that is open, by item name
  charges?: Record<string, number>;
  // The tool each graded tool kit raises, picked by the player (by the kit's name: characterCalculation activeEffects)
  toolPicks?: Record<string, string | undefined>;
  // What is stowed in each of the party's ships, in the open hold and in hidden storage (by ship id: item name to count)
  hold?: Record<string, { open: Record<string, number>; hidden: Record<string, number> }>;
  // The tool's special use prepared at the last rest, for one thing before the next
  boon?: Boon;
  // A dose of poison on the weapon
  poison?: { dice: string; dc: number };
  // A substance in the blood: a high until `ends` (clock minutes) or until it is used, then a low
  substance?: { name: string; ability?: string; pool?: "tech" | "force"; phase: "high" | "low"; ends: number; lowMinutes: number; boost: number; reduce: number; temp?: string; wisdomDc: number; constitutionDc: number; die?: number };
  addiction?: number;
  lastSubstance?: number;
  protectedUntil?: number;
  // Credits owed to the gaming tables
  debt?: number;
  // A comm jammer's hour: alarms are not raised before this minute of the clock
  jammerUntil?: number;
  // The settlement's cameras are looped until this minute of the clock (they record nothing)
  loopUntil?: number;
  // Ships a homing beacon was left on
  tracked?: { id: string; name: string }[];
  // Uses spent before the next rest of each class, archetype and species feature that has them
  // (keyed as the feature's pool: "Source:Name"), and of the focus points
  featureUses?: Record<string, number>;
  // Enhanced items: the names attuned to, the ability each side effect falls on (by item name),
  // the stimpac, adrenal, barrier and collimator in force, and the augmentations installed (the
  // body parts each takes; prostheses are listed too)
  attuned?: string[];
  sides?: Record<string, string>;
  buffs?: { name: string; kind: string; effects: any; weapon?: string; fight?: boolean; until?: number }[];
  augments?: { name: string; parts: string[]; prosthesis?: boolean }[];
  // Modifications fitted in plain items (by item name), with the item's rarity (a chassis raises
  // it) and the color crystal of a lightweapon; the minute before which a failed fitting waits
  fitted?: Record<string, Fitted & { crystalMax?: string }>;
  tinkerUntil?: number;
  // The day each allied contact was last called
  called?: Record<string, number>;
  // Ship parts in the hold (see shipyard.ts): bought, salvaged or taken out of the ship
  shipParts?: ShipPart[];
  // What each ranged weapon has in it (2026-10-21): shots left, and the special round loaded (none: the plain one). A weapon never
  // fired comes loaded with its plain round (house rule)
  loads?: Record<string, { left: number; round?: string }>;
  // A tripod set up (a minute, out of a fight) under the two-handed blaster: braced in the next fight
  tripodSet?: boolean;
  // Food and water by the day (shared/logic gear.ts `passDays`) and the lifestyle paid in settlements
  supplies?: Supplies;
  // Gear put on (2026-10-21): sealed suits, clothes, a respirator or mask, sunshades, belts and packs worn; and the minutes of air left
  // in each suit or respirator (by name; a full one is its capacity)
  wearing?: string[];
  air?: Record<string, number>;
  // Powered gear running (by item name: until a minute of the clock), and the minutes of charge left in each (a full one is its rating)
  running?: Record<string, number>;
  charge?: Record<string, number>;
  // Time spent in the place's hazards: since when, the hours already dealt with, and the hazards (to see a change)
  exposure?: { areaId: string; kinds: string; since: number; last: number; hours: number };
  // The Variant: Encumbrance (on unless switched off; off, armor's Strength requirement counts instead, as the book says), and what is
  // hidden in a smugglepack's compartment or clandestine clothes' pockets (item name: count)
  encumbrance?: "variant" | "basic";
  hidden?: Record<string, number>;
  // Mines paired with a remote detonator (item names; the book: a minute to pair up to two within 10 feet)
  paired?: string[];
  // A blueprint missed: the minute before the next try (the book: wait 24 hours)
  blueprintUntil?: number;
  // Notes written on a datapad, wristpad or stylus pen, recordings made with a holorecorder, and the languages set on a translator or a
  // vocoder mask (item name: languages); see shared/logic comms.ts
  notes?: Note[];
  recordings?: Recording[];
  translators?: Record<string, string[]>;
  // From a long rest aboard a ship with an armory, a recreation room and the like: advantage on the first attack roll, and on the first
  // ability check (of the skills named, or any)
  firstAttack?: boolean;
  firstCheck?: string[] | "any";
}

// What each level of the watch means for the party (house rule, see shared/logic)
export const WATCH_NOTE = [
  "They have not noticed you. You can slip past, take things or strike first, each on a Stealth check.",
  "They heard something and are looking around. One more slip and they will find you.",
  "They have stopped you and want to know your business. Talk your way through, go back, or fight.",
  "Weapons are out: leave the way you came or it comes to a fight.",
  "They attack on sight.",
];
// (the shooter's: no checks, the eye; at confronting and above the fight has begun)
export const WATCH_NOTE_SHOOTER = [
  "They have not noticed you. Keep out of their sight: the eye over the crosshair opens as one of them notices you. Seen, it is a fight.",
  "They heard something and are looking around: the eye shows how near they are to seeing you.",
  "They have stopped you and want to know your business. Talk your way through, go back, or fight.",
  ...WATCH_NOTE.slice(3),
];

export interface CheckPlan { what: string; dc: number; abilities: string[]; skills?: string[]; tool?: string; extra?: number }
export interface CheckResult { success: boolean; total: number; roll: number; bonus: number }
export const d20 = () => Math.floor(Math.random() * 20) + 1;
export const modifier = (score?: number) => Math.floor(((score ?? 10) - 10) / 2);
// (Multiclassing) a force-and-tech caster's second pool for a fight, kept apart: its points and its kind
export const secondPool = (character: any): { otherPoints?: number; otherKind?: "force" | "tech" } => {
  const second = character ? savedPools(character)[1] : undefined;
  return second ? { otherPoints: second.current, otherKind: second.kind === "Force" ? "force" : "tech" } : {};
};

export type HudTab = "here" | "party" | "trade" | "quests" | "nemeses" | "comms" | "pack" | "downtime" | "gm" | "sound" | "test";
// A test copy is built with VITE_TEST_MENU=1 (`deploy/windows-start.ps1 -Mode test`) and has a god-mode menu; the build the game is played on never does
export const TEST_MENU = import.meta.env.VITE_TEST_MENU === "1";

// The party's contracts: those taken, how many of each kind are done, and the ids of the finished
export type ContractState = { active: Contract[]; done: Record<string, number>; finished: string[] };
