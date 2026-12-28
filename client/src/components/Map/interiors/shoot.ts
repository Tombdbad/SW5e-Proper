// The shooter mode's keys, buttons and the session the map plays (2026-10-29; shared/logic/shooter.ts has the rules, Shooter.tsx the scene). Fire is
// the left mouse button (held, for an automatic weapon; X on a keyboard), block the right (B; with a gun drawn the right button aims instead, and H toggles the sights), G throws a grenade, R reloads, Q swaps the gun
// for the blade, Z uses the item shown on the belt and T shows the next; W A S D walk, Space jumps, F fires the hook, Left Shift the pack's burst (interiors/air.ts) and E or Enter use what the
// crosshair is on, all as before. On a phone the same are buttons beside the stick.
import { create } from "zustand";
import type { FightGear, RtPower, Unit } from "@shared/logic/shooter";

// (the digits 1 to 4 cast the party's powers, C crouches behind cover)
// (2026-11-03: 1 to 9 cast the powers on the page shown, 0 shows the next page; Y holds the zoom of macrobinoculars, a scope or a far eye)
// (2026-11-05: H, or the Aim button, puts the gun to the shoulder and takes it down again (V already turns the view); the right mouse button holds it there while it is held
// (`sights`): the sights, and a scope if the gun has one)
export type ShootKey = "aim" | "sights" | "fire" | "grenade" | "reload" | "block" | "swap" | "crouch" | "item" | "next" | "power0" | "power1" | "power2" | "power3" | "power4" | "power5" | "power6" | "power7" | "power8" | "page" | "zoom";
export interface UnitMeta { role?: string; species?: string; creature?: string; size?: string; ring?: string }
// Everything a fight needs to begin: who is in it (the party's unit is the one of side "player"), what they look like, and what the party
// carries to use (its item belt: grenades, medpacs, mines, kits...; G throws the first grenade on it)
export interface Session {
  id: number;
  units: Unit[];
  meta: Record<string, UnitMeta>;
  seed: number;
  surprise: boolean;
  gear: FightGear[];
  // The powers that can be cast in real time (keys 1 to 4), and the force or tech points the party has for them
  powers?: RtPower[];
  points?: number;
  // (Multiclassing) a force-and-tech caster's second pool and the tradition it pays for
  points2?: number;
  tradition2?: "force" | "tech";
  // (2026-11-16) A co-op game's fight: played by the server for everyone in the place (`area`); `me` is this member's id there
  shared?: { area: string; me: string };
}
export interface Hud {
  hp: number; maxHp: number;
  weapon: "gun" | "blade"; hasGun: boolean; hasBlade: boolean; saber: boolean; bare: boolean;
  gun?: string; left: number; mag: number; reserve: number; reloading: boolean;
  grenade?: string; grenades: number;
  // the item shown on the belt (Z uses it, T shows the next), how many of it and how many kinds; the party poisoned, burning, blinded, its
  // temporary hit points; when a foe's grenade last came down near (a warning)
  item?: string; items: number; belt: number;
  poisoned: boolean; burning: boolean; blinded: boolean; temp: number;
  dangerAt: number;
  focus: number; focusMax: number; blocking: boolean;
  foes: number;
  // the points left and the powers on the keys (what each costs, and whether it can be cast now)
  points: number;
  // (a force-and-tech multiclass) the second pool, and its tradition
  points2?: number;
  tradition2?: "force" | "tech";
  powers: { name: string; cost: number; ready: boolean }[];
  // (2026-11-03) the page of powers shown (nine a page), what is on the party (its buffs and seconds left, unseen, anchored, held, slowed), what
  // it senses (foes beyond walls: how many), the zoom held and how far the crosshair is (feet), shots heard out of sight (the way they came
  // from, relative to the view, and when)
  page: number; pages: number;
  buffs: { name: string; t: number }[];
  states: string[];
  sensed: number;
  zoom: number; range: number;
  // (2026-11-05) the gun at the shoulder (0 to 1), the scope looked through (its zoom, 0 for the iron sights, and its name)
  ads: number; scope: number; optic?: string;
  pings: { a: number; at: number }[];
  crouching: boolean;
  // the beast ridden, and its hit points
  mount?: { name: string; hp: number; maxHp: number };
  // when (performance.now) the last hit landed, the party was last hurt, a foe fell, a bolt was turned: the overlay flashes for a moment after each
  hitAt: number; headAt: number; hurtAt: number; killAt: number; deflectAt: number;
  note?: string;
}
export const blankHud = (): Hud => ({ hp: 0, maxHp: 1, weapon: "gun", hasGun: false, hasBlade: false, saber: false, bare: false, left: 0, mag: 0, reserve: 0, reloading: false, grenades: 0, items: 0, belt: 0, poisoned: false, burning: false, blinded: false, temp: 0, dangerAt: 0, focus: 0, focusMax: 1, blocking: false, foes: 0, points: 0, powers: [], crouching: false, hitAt: 0, headAt: 0, hurtAt: 0, killAt: 0, deflectAt: 0, page: 0, pages: 1, buffs: [], states: [], sensed: 0, zoom: 0, range: 0, ads: 0, scope: 0, pings: [] });

// How far the party's gun is at the shoulder, 0 to 1, each frame (the walk reads it: aiming slows the party)
// (and the zoom the camera is at, 1 for none: a look turns by less the further in it is)
export const ADS = { k: 0, zoom: 1 };

interface ShootStore {
  session: Session | null;
  // What the last fight used up (grenades thrown, medpacs, a kit's uses: by item name), for the game to take out of the pack
  last: { used: Record<string, number>; guest?: boolean } | null;
  begin: (s: Omit<Session, "id">) => void;
  end: (used?: Record<string, number>, guest?: boolean) => void;
  taps: Record<ShootKey, number>;
  held: Record<ShootKey, boolean>;
  down: (key: ShootKey) => void;
  up: (key: ShootKey) => void;
  hud: Hud;
  setHud: (hud: Partial<Hud>) => void;
  // (2026-11-16, batch G) The loose pieces of the room the party is in that a power moved or a blow broke (by asset id: the corner in the room's
  // squares, or gone). The map draws and walks by it; the room is set right when the party is somewhere else (house rule: a place is as it was
  // when the party next comes)
  pieces: { area: string; at: Record<string, Piece> };
  setPiece: (area: string, id: string, piece: Piece) => void;
}
export interface Piece { x: number; y: number; gone?: boolean }
// Where a room's piece stands now (moved or broken in a fight), or where the room has it
export const pieceNow = <A extends { id: string; x: number; y: number }>(a: A, at: Record<string, Piece>): A & { gone?: boolean } => (at[a.id] ? { ...a, x: at[a.id].x, y: at[a.id].y, gone: at[a.id].gone } : a);
let counter = 0;
const KEY_LIST: ShootKey[] = ["aim", "sights", "fire", "grenade", "reload", "block", "swap", "crouch", "item", "next", "power0", "power1", "power2", "power3", "power4", "power5", "power6", "power7", "power8", "page", "zoom"];
const noKeys = () => Object.fromEntries(KEY_LIST.map((k) => [k, false])) as Record<ShootKey, boolean>;
const noTaps = () => Object.fromEntries(KEY_LIST.map((k) => [k, 0])) as Record<ShootKey, number>;
export const useShoot = create<ShootStore>((set, get) => ({
  session: null,
  last: null,
  begin: (s) => set({ session: { ...s, id: ++counter }, last: null, hud: blankHud(), held: noKeys() }),
  end: (used = {}, guest = false) => set({ session: null, last: { used, ...(guest ? { guest } : {}) }, hud: blankHud() }),
  taps: noTaps(),
  held: noKeys(),
  down: (key) => set({ taps: { ...get().taps, [key]: get().taps[key] + 1 }, held: { ...get().held, [key]: true } }),
  up: (key) => set({ held: { ...get().held, [key]: false } }),
  hud: blankHud(),
  setHud: (hud) => set({ hud: { ...get().hud, ...hud } }),
  pieces: { area: "", at: {} },
  setPiece: (area, id, piece) => set({ pieces: { area, at: { ...(get().pieces.area === area ? get().pieces.at : {}), [id]: piece } } }),
}));

const KEYS: Record<string, ShootKey> = { KeyX: "fire", KeyG: "grenade", KeyR: "reload", KeyB: "block", KeyQ: "swap", KeyC: "crouch", KeyZ: "item", KeyT: "next", Digit1: "power0", Digit2: "power1", Digit3: "power2", Digit4: "power3", Digit5: "power4", Digit6: "power5", Digit7: "power6", Digit8: "power7", Digit9: "power8", Digit0: "page", KeyY: "zoom", KeyH: "aim" };
// Bound while a fight is on. Not while typing or in a dialog, nor with a modifier
export function bindShootKeys(): () => void {
  const typing = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    return /^(input|textarea|select)$/i.test(t?.tagName ?? "") || !!t?.isContentEditable || !!t?.closest?.("[role=dialog],[role=alertdialog]");
  };
  const down = (e: KeyboardEvent) => {
    const key = KEYS[e.code];
    if (!key || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!e.repeat) useShoot.getState().down(key);
  };
  const up = (e: KeyboardEvent) => {
    const key = KEYS[e.code];
    if (key) useShoot.getState().up(key);
  };
  const blur = () => (Object.values(KEYS) as ShootKey[]).forEach((k) => useShoot.getState().up(k));
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", blur);
  return () => {
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", blur);
  };
}
