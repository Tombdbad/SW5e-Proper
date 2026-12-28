// The real-time shooter mode (2026-10-29; the user: "a real time (first/third person) shooter mode that does away with the dice rolling and turn
// based combat for intense FPS combat with thrown grenades, blaster fire, animated lightsabre combat; inspiration KOTOR and Star Wars
// Battlefront 2"; "top down view should NOT be available"). The campaign is played in one of two modes (`modeOf`): the tabletop (dice, turns)
// or this one. In it a fight is not rolled: a shot is a bolt that flies, and hits what it passes through; damage is the weapon's printed
// dice taken at their average; a miss is the shooter's spread; a grenade is a thrown thing that bounces and bursts; a lightsaber is a swing with
// an arc, and held up it turns the bolts of those in front of it back. All of this is HOUSE RULE (the books have no real-time play).
//
// Pure: the scene (client/src/components/Map/interiors/Shooter.tsx) gives each frame the party's place and what the map allows (`Env`), and gets
// events back. Units are squares (5 ft.) and seconds; x and y are the map's grid (a square (i, j) holds [i, i+1) x [j, j+1)), h is height.
// Seeded, so a test replays a fight exactly.
import { firesVolleys, propertyNumber, propertyRange } from "./gear";

export type PlayMode = "tabletop" | "shooter";
export const modeOf = (rules: unknown): PlayMode => ((rules as { mode?: string } | null | undefined)?.mode === "shooter" ? "shooter" : "tabletop");

// ---- Numbers (house rules) -------------------------------------------------------------------------------------------------------------
export const SHOOT = {
  height: 1.3, radius: 0.3, eye: 1.15, head: 0.8,
  headshot: 1.5,
  boltSpeed: 24, boltLife: 2.2,
  // The party's aim: a cone's half angle (radians) at rest, what moving, flying and each shot in a row add, and how fast it settles
  spread: { base: 0.03, moving: 0.03, air: 0.05, perShot: 0.012, max: 0.16, settle: 0.12 },
  // What a hit on the party loses to armor: a fraction per point of Armor Class over 10, to at most this
  armor: 0.02, armorMax: 0.4,
  // Enemies: how far they see, how long they wait to react, how often a volley comes (seconds), and what their aim is off by
  sight: 16, react: [0.5, 1.1] as [number, number], volley: [1.3, 2.3] as [number, number], telegraph: 0.35, burstGap: 0.18,
  aimError: 0.1, aimPerBonus: 0.008, aimPerArmor: 0.05,
  fleeAt: 0.22, fleeTime: 3.5,
  // The saber: reach (squares), the arc (half angle), the swing and the instant it lands, the chain's window, and the focus that holds it up
  saber: { reach: 1.9, arc: 1.15, swing: 0.45, lands: 0.2, chain: 1.0, comboBonus: 0.15, comboMax: 3 },
  focus: { max: 20, perBolt: 4, perStrike: 7, regen: 5, broken: 1.2 },
  grenade: { fuse: 0.5, speed: 12, reach: 10, up: 5, gravity: 18, bounce: 0.45, friction: 0.55, near: 0.4, edge: 0.5, blind: 5 },
  flash: 0.6,
  // At most this many of a side aim at once (a crowd takes turns: a fight against many is a fight, not a wall of bolts)
  maxShooters: 3,
  // Crouching behind cover (house rule): a smaller body, a steadier aim, and a lower mark for those who shoot at it
  crouch: { height: 0.8, spread: 0.6 },
  // (2026-12-24, house rule) A foe with a gun takes cover too: a spot within `reach` squares where it is hidden crouched and can fire standing (coverSpot), looked
  // for again every `every` seconds; it keeps down there between volleys and stands to aim and fire
  cover: { reach: 3, every: 2 },
  // Aiming down the sights (2026-11-05, the user: "an aim button and scopes of various zoom levels"; house rule, the books have no such turn): how long the gun takes to come
  // up, how much narrower the cone of the shots is aimed (a share of the cone), how much narrower again through a scope, how much of its pace the party keeps while aiming,
  // the zoom the iron sights give, and the shot at long range that an aimed scope makes less bad (the share of the long-range penalty left)
  ads: { time: 0.22, spread: 0.55, scoped: 0.8, pace: 0.55, iron: 1.25, farScoped: 0.5, kick: 0.65 },
  // How often a foe looks for its way round a wall (seconds), and how many squares it will search
  path: { every: 0.6, limit: 4000, ahead: 6 },
  // (2026-11-16) One that runs goes this far off, by a way it can walk, and looks for another when it gets there or this often (seconds); one
  // run off in fear (a power, a burst that frightens) comes back when its fear is over, and does not leave the fight (house rule)
  flee: { far: 9, every: 1.5 },
  // Powers (house rule: the books' turns do not exist here): how wide the cone is that a power finds its target in (half angle), the pause after
  // one, how fast something pushed or pulled flies (squares a second), and the longest a condition lasts
  power: { cone: 0.5, pause: 0.9, knock: 9, longest: 8 },
  // Gear (2026-11-02; the user: every item has its use in the shooter too). What a poisoned body's aim is worse by, a blinded party's, the
  // seconds an item takes in the hand (the party cannot fire meanwhile; a foe stands still for its medpac), how long a burning body keeps
  // burning out of the fire, how long a mine takes to arm and a charge's timer (the book's six seconds), how near a mine is set off, how far a
  // hand reaches to bind, heal or revive, and a thrown thing's speed when a foe lobs it
  poisoned: 1.5, blinded: 2.5,
  use: 0.8, medpac: 1.2, burnAfter: 1.5, burnDps: 1.5,
  mine: { arm: 1.5, timer: 6, trigger: 0.6 },
  hand: 1.7,
  lob: { min: 6, max: 14, every: [7, 12] as [number, number] },
  // A foe's cry for help (house rule): after a while of fighting, or once its side is half down; the help comes this many seconds later
  backup: { after: 10, delay: 12 },
  // What a foe does with its hands takes a moment the party can see and cut short (2026-11-02, the user: foes throwing, spraying, healing or
  // calling "need relevant animations"): the wind-up of a throw, of a spray or a breath, the call on the comlink; a blow that staggers it this
  // long or more breaks it off
  act: { throw: 0.5, spray: 0.55, call: 1.4, breaks: 0.4 },
  // A blow in close (2026-11-02, the user: "balance melee damage"; a beast struck five times in six seconds and never missed): the stat
  // block's attacks a round come as one blow every `round` seconds shared between them (the tabletop's six-second round at the pace the
  // party's own fire keeps), each landing as often as its attack roll would against the Armor Class (`hitChance`), after a wind-up the party
  // can step out of
  melee: { round: 4, fastest: 1.2, windup: 0.5 },
  // (2026-11-03) A foe's natural 20 (one hit in twenty) is a critical: its dice twice, taken here as 1.7 times the blow. The cloaked are seen
  // only this near, and for a second after each shot (its flash); held fast, the aim is this much worse; a slowed level takes a third of the
  // pace; a hologram lasts at most this long; a duplicate takes the blow at the book's chances (three left: 6 or more on a d20, two: 8, one: 11)
  crit: 0.05, critBy: 1.7,
  cloak: { near: 1.8, shown: 1.0 },
  held: { aim: 1.6, longest: 18 },
  slowLevel: 0.33,
  decoy: 20,
  images: [0, 0.5, 0.65, 0.75],
  // A lowered AC is taken as more damage from the party's blows (it rolls no attack here): this share a point
  acDown: 0.05,
  // A thrown blade's speed (a saber throw, a thrown weapon), a dash's reach (squares: a saber strike's move)
  thrown: 16, dash: 6,
  // (2026-11-16, batch G) A caster among the foes or the companions (a stat block's Forcecasting or Techcasting, a companion's powers): the
  // moment the power takes to come (a hand thrown out: the party sees it and can stagger it), the pause before its next, the longest a
  // condition it lays on the party holds (the party makes no save in real time: the hold is short instead, house rule), and the farthest it
  // shoves the party (squares)
  npc: { windup: 0.6, every: [3.5, 6.5] as [number, number], partyHold: 2, partyShove: 3 },
  // (2026-11-16, batch G) The class features in real time (house rules; client realtimeFeatures): each attack an Attack action makes beyond the
  // first adds this share to each shot and blow; a state entered at will (a rage) lasts this long, an extra action this long; a feature's "once
  // a turn" is once in this many seconds, and so is a reaction
  feature: { extraAttack: 0.5, stance: 60, surge: 6, turn: 6 },
  // (2026-11-16) How high a loose piece stands (squares): a bolt below it strikes it, as the map's furniture stops one
  propTop: 0.9,
  // Balance (house rule, 2026-12-28; the tabletop fight keeps the books' prone): a push sets a body moving at so many squares a second. It sways about its feet
  // (`w`, how fast one tips), and once it is past them (`ankle`) it catches itself with steps of at most `reach` squares, one every `stride` seconds, each
  // taking some of the speed (`brake`); past `steps` of them, or tipped over `tip` squares, it goes down for `down` seconds (the party for `partyDown`), the
  // last `up` of them spent getting up, and nothing fells it again for `sure` seconds after. An average body keeps its feet up to about 1.2 squares a second
  // In the saddle (house rule, after the Player's Handbook's Mounted Combat): the save to keep it, and how much of a push reaches a rider
  saddle: { dc: 10, brace: 0.6 },
  balance: { w: 3.2, ankle: 0.06, reach: 0.42, stride: 0.25, brake: 0.85, steps: 4, tip: 0.6, down: 2.2, partyDown: 1.5, up: 1, sure: 5, low: 0.45, crouch: 0.75, pace: 0.4,
    // What pushes: a blast at its middle, a blow in close (more on a critical, for each blow of a chain, from a Large or a Huge striker), a power that strikes with
    // force, and what is left of a flight when it ends (a square flown)
    blast: 1.5, blow: 0.35, crit: 1.6, chain: 0.25, large: 0.9, huge: 1.4, power: 0.7, flight: 0.3,
    // (bare hands, by the style: client interiors/saberplay.ts fistsOf; each a share of the usual blow's push)
    fists: { brawl: 1, teraskasi: 1.4, echani: 1, wrruushi: 1.8, stava: 0.8 } },
};
// What each shot and blow does with an Attack action of so many attacks (Extra Attack), as a share of one (house rule: SHOOT.feature)
export const extraAttackShare = (attacks: number) => 1 + SHOOT.feature.extraAttack * Math.max(0, Math.floor(attacks) - 1);
// How often an attack roll lands: a d20 + the bonus against the Armor Class (a 1 always misses, a 20 always hits), as a chance and not a die
export const hitChance = (bonus: number, ac: number) => clamp((21 - ac + bonus) / 20, 0.05, 0.95);
// A monster (2026-11-02, the user: "Monsters should not use grenades, weapons, or items"): a beast, a plant, an aberration, the undead, an
// elemental, wildlife. It fights with what it is: its bite, claws, spit and breath, never a blaster, a grenade or a medpac.
export const monstrous = (o: { creature?: string; role?: string }) => /beast|plant|tree|aberration|undead|elemental|monstrosity|ooze|swarm of (?:tiny |small )?beasts/i.test(o.creature ?? "") || /wildlife|horror|beast/i.test(o.role ?? "");

// ---- Dice, read as their average ---------------------------------------------------------------------------------------------------------
export function avgDice(expr: string | undefined, bonus = 0): number {
  const text = String(expr ?? "").replace(/\s+/g, "");
  let total = bonus;
  for (const m of text.matchAll(/([+-]?)(\d*)d(\d+)|([+-]?)(\d+)(?!d)/g)) {
    if (m[3]) total += (m[1] === "-" ? -1 : 1) * (Number(m[2] || 1) * (Number(m[3]) + 1)) / 2;
    else if (m[5]) total += (m[4] === "-" ? -1 : 1) * Number(m[5]);
  }
  return Math.max(0, total);
}
// Outside a fight the shooter has no dice either (house rule, 2026-11-02; the user: a prompt to roll on landing from a jetpack "is WRONG"):
// a check is the Player's Handbook's passive check, 10 + the bonus, +5 with advantage and -5 with disadvantage (`passiveD20`), made at once
// with no prompt; any other die the tabletop would throw shows its middle face (`passiveFace`: d20 10, d8 4, d6 3, d4 2)
export const passiveFace = (sides: number) => Math.max(1, Math.floor((sides + 1) / 2));
export const passiveD20 = (edge: number) => 10 + 5 * Math.sign(edge);
// A fall in the shooter (house rule): no check is made in the air (the pack is lit, or fired in a burst, by the player before the ground:
// Space or Left Shift), and what is not done in time hits the ground: the dice at their average, rounded down
export const passiveDamage = (dice: number, sides: number, half = false) => {
  const total = Math.floor((dice * (sides + 1)) / 2);
  return half ? Math.floor(total / 2) : total;
};

// ---- Being noticed (2026-11-15) ---------------------------------------------------------------------------------------------------------
// The user: the shooter mode "should not be mixing the tabletop checks with shooter mechanics"; Skyrim's eye was the model. HOUSE RULE: no
// Stealth check is made in the shooter. Each watcher's awareness of the party fills from 0 to 1 while it can see or hear the party, and empties
// when it cannot. It fills faster the nearer the party is, the more of it shows (standing, crouched, prone), the louder it moves (still, walking,
// running, flying; armour that is bulky or obtrusive is louder and silent armour quieter: the book's Stealth disadvantage and advantage), in the
// light, in front of the watcher rather than behind it, and by how far the watcher's passive Perception is over the party's own passive
// Stealth (10 + the Stealth bonus): each point 20% faster or slower. Heard but not seen, a fifth of what sight would give (Skyrim's sound and
// sight factors). Full, the watcher has seen the party; over `caution` it is looking for it (the eye half open).
export const NOTICE = {
  range: 16, // squares a watcher notices anything within
  fill: 0.9, // a second's awareness at point-blank range, standing, walking, in the light, in front, at even numbers
  fade: 0.22, // a second's loss once the watcher neither sees nor hears anything
  caution: 0.4,
  perPoint: 1.2,
  behind: 0.35, // what sight gives behind a watcher's shoulders (it still hears)
  heard: 0.2, // what noise gives out of sight
  dark: 0.55,
  posture: [1, 0.5, 0.3, 0.6] as const, // standing, crouched, prone, swimming
};
export interface Watcher { id: string; x: number; y: number; perception: number; face?: number; seeing?: boolean }
export interface Sneaker { x: number; y: number; speed: number; posture: 0 | 1 | 2 | 3; air: boolean; stealth: number; edge: number; dark: boolean; unseen?: boolean }
// How loud the party moves: still, at a walk (under 3 squares a second), running, or flying a pack (house rule); crouched or prone, half
export function noiseOf(p: Pick<Sneaker, "speed" | "posture" | "air" | "edge">): number {
  const base = p.air ? 1.5 : p.speed < 0.2 ? 0.1 : p.speed < 3 ? 0.6 : 1.2;
  return base * (p.posture === 1 || p.posture === 2 ? 0.5 : 1) * (p.edge < 0 ? 1.5 : p.edge > 0 ? 0.6 : 1);
}
// A watcher's awareness gained a second (0 when it is out of range)
export function noticeRate(w: Watcher, p: Sneaker): number {
  const d = Math.hypot(w.x - p.x, w.y - p.y);
  if (d > NOTICE.range) return 0;
  const near = Math.pow(1 - d / NOTICE.range, 1.5);
  // (in front: within 70 degrees of where it faces; a face of the angle atan2(dx, dy), as the map turns its figures)
  const ahead = w.face === undefined || d < 0.8 ? 1 : Math.cos(Math.atan2(p.x - w.x, p.y - w.y) - w.face) > Math.cos(1.22) ? 1 : NOTICE.behind;
  const seen = w.seeing === false || p.unseen ? 0 : NOTICE.posture[p.posture] * (p.dark ? NOTICE.dark : 1) * ahead;
  const heard = noiseOf(p) * (w.seeing === false ? NOTICE.heard : 1) * 0.5;
  const odds = clamp(Math.pow(NOTICE.perPoint, w.perception - (10 + p.stealth)), 0.12, 6);
  return NOTICE.fill * near * (seen + heard) * odds;
}
// ---- Done by hand (2026-11-15) -----------------------------------------------------------------------------------------------------------
// HOUSE RULE: the shooter makes no check for what is done with the hands in the moment. A lock is picked on a dial (Skyrim's lockpicking: the
// sweet spot is wider the better the character's passive check, 10 + its bonus, stands over the DC, and wider still with advantage); slicing
// (alarms, sensors, panels, consoles, cameras, hotwiring), a strain (a climb, a haul, breaking glass) and quick hands (sleight of hand, slipping
// aboard) are a cursor stopped in a window of a bar, so many times, with so many misses allowed. Everything else (talk, knowledge, crafting) is
// the passive check against the DC, shown as a threshold: [Persuasion 14/16].
export type HandsKind = "pick" | "slice" | "strain" | "nimble";
export function handsKindOf(what: string): HandsKind | undefined {
  if (/^(lock\b|window lock|jimmy the latch|pick the cell's lock)/i.test(what)) return "pick";
  if (/slip past the sensor|door alarm|guard console|hotwiring|loop the camera|from the panel|disable the (window's )?sensors?/i.test(what)) return "slice";
  if (/climbing out|grappling hook's line|leap at the edge|break the glass|force the door|break the (chains|collar|cell door)/i.test(what)) return "strain";
  if (/sleight of hand|slipping aboard/i.test(what)) return "nimble";
  return undefined;
}
// The passive check (10 + the bonus, +5 with advantage, -5 with disadvantage) over the DC: what sizes the game
export const handsMargin = (bonus: number, dc: number, edge: number) => passiveD20(edge) + bonus - dc;
export interface HandsPlan { kind: HandsKind; nodes: number; misses: number; window: number; partial: number; speed: number }
export function handsPlan(kind: HandsKind, margin: number): HandsPlan {
  const grow = Math.pow(1.15, margin);
  // A dial: the sweet spot's half-width in degrees, and the band either side of it where the lock turns part of the way
  if (kind === "pick") return { kind, nodes: 1, misses: 3, window: clamp(9 * grow, 2.5, 40), partial: 22, speed: 0 };
  // A bar: the share of it each window takes, how many to hit, the misses allowed, and the cursor's sweeps a second
  const nodes = kind === "slice" ? 3 : kind === "nimble" ? 2 : 1;
  return { kind, nodes, misses: kind === "strain" ? 2 : 3, window: clamp(0.13 * grow, 0.035, 0.45), partial: 0, speed: kind === "strain" ? 0.75 : 0.9 };
}
// How far a lock turns with the pick at `pick` degrees and its sweet spot at `spot`: all the way (1) in the sweet spot, less across the band
// beside it, a jiggle (0.08) beyond
export function lockTurn(plan: HandsPlan, pick: number, spot: number): number {
  const off = Math.abs(pick - spot);
  if (off <= plan.window) return 1;
  if (off <= plan.window + plan.partial) return Math.max(0.08, 1 - (off - plan.window) / plan.partial);
  return 0.08;
}
// Where the cursor of a bar is at `t` seconds: back and forth across it
export const barAt = (plan: HandsPlan, t: number) => {
  const u = (t * plan.speed) % 2;
  return u <= 1 ? u : 2 - u;
};
// What the game's end is told as the check's total (some callers read how far it was failed by: a fall at 5 under)
export const handsTotal = (dc: number, won: boolean, done: number) => (won ? dc : done === 0 ? dc - 5 : dc - 1);

// Every watcher's awareness `dt` seconds on (those no longer there are dropped); a watcher that has seen the party stays at 1 until it is told
// otherwise
export function stepNotice(levels: Record<string, number>, watchers: Watcher[], p: Sneaker, dt: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of watchers) {
    const was = levels[w.id] ?? 0;
    if (was >= 1) { out[w.id] = 1; continue; }
    const gain = noticeRate(w, p);
    out[w.id] = clamp(gain > 0.02 ? was + gain * dt : was - NOTICE.fade * dt, 0, 1);
  }
  return out;
}

// ---- Weapons ---------------------------------------------------------------------------------------------------------------------
export interface Gun {
  name: string;
  damage: number;
  type: string;
  // Seconds between shots; automatic weapons hold the trigger (and spread more)
  interval: number;
  auto: boolean;
  // Range in squares, normal and long (past normal the spread widens, past long a bolt dies)
  range: number;
  long: number;
  mag: number;
  left: number;
  // What is in the pack to reload from: cells (a power cell or generator refills the whole magazine) or single rounds (a cartridge, an arrow)
  reserve: number;
  cells?: boolean;
  // How hard it kicks (0 to 1: a hold-out barely, a heavy repeater or a sniper rifle hard) and how steady its aim is (a share of the party's
  // spread: a rifle's long barrel is steadier than a pistol, a scattergun wilder): see `gunKick`
  kick?: number;
  steady?: number;
  // What reloads have used up so far (to be taken out of the pack when the fight is over)
  spent: number;
  reload: number;
  // A launcher fires the grenades in the pack (`shell`, set by the scene to the one next to throw) and they burst where they strike; a round
  // that explodes (a rocket, a missile: its ammunition's rider) bursts where its bolt stops
  launcher?: boolean;
  shell?: GrenadeKind;
  burst?: GrenadeKind;
  // A bipod or tripod carried: crouched and still, the aim is steadier and the kick less (house rule for "increased stability")
  brace?: boolean;
  // An enhanced grenade launcher: damage dice more on each grenade it fires (at the grenade's own die), and a bonus
  boost?: { dice: number; bonus: number };
  // A focusing scope: no worse aim past the normal range (aimed: it is the "take aim" of the books); the scope looked through when aiming (`opticOf`)
  scope?: boolean;
  optic?: Optic;
  // What its modifications add (2026-11-03; see Rider): more damage on every hit or the first on each foe, types whose resistance it ignores,
  // bolts a foe's saber turns less often, a hit that slows or quickens, chains on to the next foe, sets off a cone or shoves
  rider?: Rider;
}
// A weapon's riders, read from the modifications fitted in it (shared/logic fightFactsOf): damage at its dice' average
export interface Rider {
  extra?: { damage: number; type?: string };
  opener?: { damage: number; type?: string };
  pierce?: string[];
  maser?: boolean;
  slow?: number;
  haste?: number;
  // Once a rest each (the name of the item that gives it is what is spent: Unit.once)
  chain?: { squares: number; item: string };
  burst?: { damage: number; type: string; cone: number; item: string };
  shove?: { squares: number; prone: boolean; item: string };
  // A lightweapon's critical (here the third blow of a chain) leaves the foe open: the next blow cannot be turned; an edge's doubled die
  critFollow?: boolean;
  doubles?: number;
}
export interface Blade {
  name: string;
  damage: number;
  type: string;
  // A lightsaber (or any blade that lets the wielder hold off bolts)
  saber: boolean;
  // Nothing in the hands: an unarmed strike
  bare?: boolean;
  rider?: Rider;
  // Reach in squares beyond the usual (a magnetic forearm, a shock arm's reach property)
  reach?: number;
  // How hard its blow pushes beyond the usual (bare hands, by the style: SHOOT.balance.fists)
  push?: number;
}
// ---- Scopes (house rule) -----------------------------------------------------------------------------------------------------------------
// The books give a Focusing Scope ("take aim ... the next attack does not suffer disadvantage due to being made at long range") and name five more (Brutal and Dire scopes, which
// give a property), but no magnification. Here a scope magnifies by its grade (standard 2x, premium 3x, advanced 4x, artifact 6x); a sniper-class weapon (its normal range from 120
// feet: a sniper rifle, a disruptor or incinerator sniper) carries a 4x scope of its own; the best of what is fitted and what is built in is the one looked through.
export interface Optic {
  name: string;
  zoom: number;
}
export const SCOPES: { match: RegExp; zoom: number }[] = [
  { match: /multispectral optics|devastating|ascendancy/i, zoom: 6 },
  { match: /deadly|mastery/i, zoom: 4 },
  { match: /brutal scope|dire fighting scope/i, zoom: 3 },
  { match: /focusing scope/i, zoom: 2 },
];
export const SNIPER_RANGE = 24;   // squares (120 feet)
export const SCOPE_SIZES = [2, 3, 4, 6] as const;
// The scope a gun is looked through: from the names of what is fitted in it, else the one built in
export function opticOf(fitted: string[], gun?: { name?: string; range?: number }): Optic | undefined {
  let best: Optic | undefined;
  for (const name of fitted) {
    const found = SCOPES.find((x) => x.match.test(name));
    if (found && /scope|optics/i.test(name) && (!best || found.zoom > best.zoom)) best = { name, zoom: found.zoom };
  }
  if (gun && (gun.range ?? 0) >= SNIPER_RANGE && !/launcher|bow|thrower|pistol|hold-?out/i.test(gun.name ?? "") && (!best || best.zoom < 4)) best = { name: "Sniper scope", zoom: 4 };
  return best;
}
// The size of scope model that shows a zoom (the nearest of the four that are made: tools/blender/build-weapons.py)
export const scopeSizeOf = (zoom: number): (typeof SCOPE_SIZES)[number] => SCOPE_SIZES.reduce((a, b) => (Math.abs(b - zoom) < Math.abs(a - zoom) ? b : a));

// How a gun kicks and how steady it is, by its kind (its name) and how heavy a shot it fires (house rule, 2026-10-30: the user asked for "recoil
// animations and spread depending on the weapon's fire power and type"). Each shot of a hard-kicking gun throws the aim off further, so a heavy
// gun fired fast sprays; a rifle or a sniper rifle aimed with care groups its shots tighter than a pistol.
export function gunKick(name: string, damage = 0): { kick: number; steady: number } {
  const n = name.toLowerCase();
  const [kick, steady] = /hold-?out|derringer|sporting/.test(n) ? [0.15, 1.1] : /shotgun|scatter/.test(n) ? [0.8, 1.9] : /sniper|slugthrower rifle|cycler/.test(n) ? [0.85, 0.35]
    : /heavy|repeat|cannon|launcher|rotary/.test(n) ? [0.8, 1.3] : /carbine/.test(n) ? [0.4, 0.85] : /rifle|bowcaster/.test(n) ? [0.55, 0.65] : /pistol|blaster$/.test(n) ? [0.3, 1] : [0.4, 1];
  return { kick: Math.max(0.1, Math.min(1, kick + Math.max(0, damage - 7) * 0.025)), steady };
}
// The party's gun from the fight kit (`combatKit`): printed dice at their average, rate by how heavy the shot is, automatic weapons trade damage for volume
export function gunOf(kit: { rangedWeapon?: string; rangedDice?: string; rangedDamage?: number; rangedType?: string; rangedProps?: string[]; ammo?: { left: number; max: number; family?: string; round?: string; plain?: string; reserves: Record<string, number> } }): Gun | undefined {
  if (!kit.rangedWeapon) return undefined;
  const props = kit.rangedProps ?? [];
  const auto = firesVolleys(props);
  const each = avgDice(kit.rangedDice, kit.rangedDamage ?? 0);
  const damage = auto ? Math.max(1, each * 0.45) : each;
  const interval = auto ? 0.2 : each <= 4.5 ? 0.33 : each <= 8 ? 0.5 : each <= 12 ? 0.85 : 1.4;
  const [range, long] = (propertyRange(props) ?? [60, 240]).map((ft) => ft / 5);
  const a = kit.ammo;
  // (a bow draws a round at a time from the pack: its magazine is the one nocked)
  const mag = a ? (a.max > 0 ? a.max : 1) : propertyNumber(props, "reload") || 12;
  const loaded = a ? a.reserves[a.round ?? a.plain ?? ""] : undefined;
  const reserve = a ? Math.max(0, loaded ?? Object.values(a.reserves).reduce((x, y) => x + Math.max(0, y), 0)) : 0;
  const cells = a ? a.family === "cell" || a.family === "generator" : false;
  return { name: kit.rangedWeapon, damage, type: (kit.rangedType ?? "energy").toLowerCase(), interval, auto, range, long, mag, left: a ? a.left : mag, reserve, cells, spent: 0, reload: a && a.max <= 0 ? 0.7 : 1.6, ...gunKick(kit.rangedWeapon, each), ...(opticOf([], { name: kit.rangedWeapon, range }) ? { optic: opticOf([], { name: kit.rangedWeapon, range }) } : {}) };
}
// (`meleeExtra`: more dice on each blow, a top-grade calibrator's or shock gloves' on an unarmed strike)
export function bladeOf(kit: { meleeWeapon?: string; meleeDice?: string; meleeDamage?: number; meleeType?: string; meleeExtra?: { dice: string } }): Blade | undefined {
  if (!kit.meleeWeapon) return undefined;
  return { name: kit.meleeWeapon, damage: Math.max(1, avgDice(kit.meleeDice, kit.meleeDamage ?? 0) + avgDice(kit.meleeExtra?.dice)), type: (kit.meleeType ?? "kinetic").toLowerCase(), saber: /lightsaber|saber|lightfoil|shoto|doublesaber/i.test(kit.meleeWeapon) };
}

// A grenade from the rules text: how far it bursts, what it does ("2d8 acid"), or that it only blinds
export interface GrenadeKind {
  name: string;
  radius: number;
  damage: number;
  type: string;
  blinds: boolean;
  // What else the burst does, in seconds (house rule: a condition's turns at six seconds each, at most SHOOT.power.longest): stuns (stunned,
  // shocked, paralyzed, unconscious), knocks down (prone: topple), frightens (the brave are only shaken), poisons (a worse aim)
  stun?: number;
  prone?: boolean;
  fear?: number;
  poison?: number;
  // The ground it leaves burning (or full of gas) for so many seconds, and what that does each second to whoever stands in it
  lingers?: number;
  dps?: number;
  // (an incendiary rocket: its burst, and the ground ablaze over a wider radius, squares)
  lingerRadius?: number;
  // Bursts in a cone the way it faces (a breaching charge), not all round
  cone?: boolean;
}
export function grenadeOf(item: { name: string; description?: string }): GrenadeKind | undefined {
  if (!/grenade/i.test(item.name) || /launcher/i.test(item.name)) return undefined;
  const text = item.description ?? "";
  const radius = Number(text.match(/within (\d+) feet/i)?.[1] ?? 10) / 5;
  const dmg = text.match(/(\d+d\d+(?:\s*\+\s*\d+)?) (\w+) damage/i);
  return { name: item.name, radius, damage: dmg ? avgDice(dmg[1]) : 0, type: (dmg?.[2] ?? "kinetic").toLowerCase(), blinds: /blinded/i.test(text) };
}
// Seconds a condition lasts here: its turns at six seconds each, at most SHOOT.power.longest
export const secondsOf = (rounds = 1) => Math.min(SHOOT.power.longest, Math.max(1, rounds) * 6);
// A burst read from the rules (an explosive's `gearUse`, a stat block's area action, an exploding round): the dice at their average, the
// conditions it brings as seconds of what the shooter has (see GrenadeKind), the ground left burning
// (`fire`: a burst that also leaves the ground ablaze, over its own radius in feet, at its dice a turn)
export function blastOf(name: string, b: { radius: number; cone?: boolean; damage: { dice: string; type: string }[]; conditions?: string[]; lingers?: boolean; rounds?: number; fireDice?: string; fire?: { radius: number; dice: string } }): GrenadeKind {
  if (b.fire) return { ...blastOf(name, { ...b, fire: undefined }), lingers: 60, dps: Math.max(0.5, avgDice(b.fire.dice) / 6), lingerRadius: Math.max(1, b.fire.radius / 5) };
  const has = (re: RegExp) => (b.conditions ?? []).some((c) => re.test(c));
  const secs = secondsOf(b.rounds ?? 1);
  const total = b.damage.reduce((n, d) => n + avgDice(d.dice), 0);
  // (the type of the heaviest part names the burst: a thermal detonator's 2d10 kinetic over its 2d6 fire)
  const main = [...b.damage].sort((x, y) => avgDice(y.dice) - avgDice(x.dice))[0];
  const lingerType = main?.type ?? (has(/poison/i) ? "poison" : "fire");
  return {
    name, radius: Math.max(1, b.radius / 5), damage: b.lingers ? 0 : total, type: (b.lingers ? lingerType : main?.type ?? "kinetic").toLowerCase(), blinds: has(/blind/i),
    ...(has(/stun|shock|paralyz|unconscious|incapacitat|restrain/i) ? { stun: has(/shock/i) && !has(/stun|paralyz/i) ? Math.min(2, secs) : secs } : {}),
    ...(has(/prone/i) ? { prone: true } : {}),
    ...(has(/frighten/i) ? { fear: secs } : {}),
    ...(has(/poison/i) ? { poison: secs } : {}),
    // (ground set ablaze or filled for "1 minute": the fight's minute, at the dice a turn spread over its six seconds)
    ...(b.lingers ? { lingers: 60, dps: Math.max(0.5, (avgDice(b.fireDice) || total) / 6) } : {}),
    ...(b.cone ? { cone: true } : {}),
  };
}

// ---- The units and the field -------------------------------------------------------------------------------------------------------
export type Side = "player" | "ally" | "foe";
// (2026-12-28, the Player's Handbook's Mounted Combat; house rules in real time: SHOOT.saddle) The beast under a rider: its hit points and Armor Class, its
// pace as a share of the rider's own, how high its back is (squares: the scene sets it by the beast it draws), its Dexterity save
export interface Mount { id: string; name: string; creature?: string; size?: string; hp: number; maxHp: number; ac: number; pace: number; lift: number; dex: number; shaken?: { x: number; y: number } }
export interface Unit {
  // The mount ridden, and the one it was thrown from in this fight
  mount?: Mount;
  thrownFrom?: Mount;
  id: string;
  name: string;
  side: Side;
  x: number;
  y: number;
  h: number;
  facing: number;
  hp: number;
  maxHp: number;
  ac: number;
  speed: number;
  gun?: Gun;
  blade?: Blade;
  // The stat block's attack: a bonus to hit, shots in a volley, how far it reaches (squares)
  bonus: number;
  volley: number;
  reach: number;
  leader?: boolean;
  gang?: string;
  // Stands its ground (a soldier, a hunter, a nemesis) rather than running at a fifth of its hit points
  brave: boolean;
  // What the party's blows did to it by type, and who last struck the character (for the Nemesis system)
  struck: Record<string, number>;
  mode: "idle" | "engage" | "flee" | "gone";
  dead: boolean;
  fled: boolean;
  // timers, seconds
  wait: number; fire: number; volleyLeft: number; strafe: number; strafeDir: number; flee: number; blind: number; stagger: number; burst: number; swing: number; chain: number; combo: number; recoil: number; reloading: number; focusLock: number;
  // The unit is aiming a volley at its target (the scene draws the telegraph)
  aiming: number;
  focus: number;
  blocking: boolean;
  // A swing has landed its blow / a reload is under way (so each happens once)
  landed: boolean;
  wasReloading: boolean;
  // Crouching behind cover (the party's; a foe's too since 2026-12-24, at the spot it took: coverAt, looked for again when coverT runs out)
  crouch?: boolean;
  coverAt?: { x: number; y: number } | null;
  coverT?: number;
  // Aiming down the sights (the party's): the scene says it is held; `ads` is how far the gun has come up, 0 to 1 (SHOOT.ads.time)
  aimHeld?: boolean;
  ads?: number;
  // The party's force or tech points and the powers it can use in real time (keys 1 to 4), and the pause before the next
  points?: number;
  // (Multiclassing) a force-and-tech caster's second pool, for the powers of `tradition2` ("you keep your pools separate")
  points2?: number;
  tradition2?: "force" | "tech";
  powers?: RtPower[];
  powerCd?: number;
  // Being pushed or pulled: a velocity (squares a second), for how long, and the damage if it strikes a wall
  // (`far`: the squares it flies, which its landing has to take up; `prone`: it lands on the ground)
  knock?: { vx: number; vy: number; t: number; strike: number; type: string; by?: string; far?: number; prone?: boolean };
  // Balance (SHOOT.balance): how much of a push it feels (1 an average body: its size and Strength), where it is against its feet while it sways or stumbles
  // (squares, squares a second, the next step, the steps taken), seconds until it is on its feet again, seconds nothing can fell it
  brace?: number;
  off?: { x: number; y: number; vx: number; vy: number; t: number; n: number };
  down?: number;
  sure?: number;
  // (which way it went over, from how the push took it against the way it faced)
  fell?: "back" | "front";
  // (what felled it, squares a second: the way its figure falls)
  blow?: { x: number; y: number };
  // The squares a foe is walking to get round a wall, how long until it looks again, and how long until it checks it is not stuck in one
  path?: { x: number; y: number }[];
  pathT: number;
  stuckT: number;
  // (2026-11-16) Where one that runs makes for and when it looks again; run off in fear (it comes back when that is over)
  fleeTo?: { x: number; y: number };
  fleeT?: number;
  scared?: boolean;
  // ---- What the rules add (2026-11-02): seconds poisoned (a worse aim, a slower swing) and burning (and how hard), temporary hit points, damage
  // types it shrugs off, takes double or ignores, conditions it cannot be given, damage its armour takes off every blow (at least 1 stays),
  // hit points a stat block's regeneration gives every six seconds
  poisoned: number;
  burning: number;
  burnDps?: number;
  // fire's and gas's damage not yet dealt (see seep)
  dot?: Record<string, number>;
  temp: number;
  resist?: string[];
  vulnerable?: string[];
  immune?: string[];
  condImmune?: string[];
  absorb?: number;
  regen?: number;
  regenT?: number;
  // A dose of poison on the blade for the next blow that lands (its damage), and a substance's high (seconds: a steadier aim, temporary hit
  // points again every six seconds)
  venom?: number;
  high?: { t: number; temp: number; every: number };
  // What a foe carries and uses (see FoeKit), seconds of an item in its hands (a medpac: it stands still), and its next go at a thrown thing
  kit?: FoeKit;
  using?: number;
  // Taken alive (binders, a restraining bolt): out of the fight, not dead
  bound?: boolean;
  // Waiting off the map for a call for help (see SHOOT.backup); `caller` carries a comlink and calls
  reserve?: boolean;
  caller?: boolean;
  // Small enough to bind (Small or Medium); a droid or construct (bolts, repair kits, emergency batteries)
  small?: boolean;
  droid?: boolean;
  // What its attack's hit brings besides damage (a stat block's "or be poisoned": its conditions, see GrenadeKind)
  rider?: GrenadeKind;
  // A monster (see `monstrous`): its shots are spat or flung, not fired from a gun
  natural?: boolean;
  // What its hands (or jaws) are about: a throw, a spray or breath, a call for help, under way for `t` seconds more (SHOOT.act)
  act?: { kind: "throw" | "spray" | "call" | "cast"; t: number; blast?: FoeBlast; target?: string; power?: RtPower };
  // (2026-11-16) A caster's uses left of its "3/day" powers (by power id), and its pause before the next power
  perDay?: Record<string, number>;
  castT?: number;
  // (the party only) half damage from a burst, a cone or a breath, by the item that gives it (Reflex Enhancer: "no damage if you succeed on
  // a saving throw, and only half damage if you fail", taken at its middle: house rule); once a fight, to drop to 1 hit point instead of 0
  evade?: boolean;
  // (the item that gives it, spent for the rest when it holds: an "once" event)
  endure?: string;
  // ---- (2026-11-03: the items and powers that were not yet played)
  // What it is under for so many seconds: held fast (a net, bolas, a power: it cannot move and aims worse), slowed (a share of its pace lost),
  // charmed or oblivious (a mind trick: it does not fight, or does not notice; a blow breaks it), turned (a droid's targeting scrambled: it
  // fights for the party), its weapon pulled away (disarmed: it fights with its fists), its AC lowered
  held?: number;
  slowed?: number;
  slowBy?: number;
  // The share of its pace left on foot under what it carries and its exhaustion (the sheet's own encumbrance; a mount carries both instead)
  laden?: number;
  charmed?: number;
  oblivious?: number;
  turned?: number;
  disarmed?: boolean;
  acDown?: number;
  // Marked by the party (a hex, a target lock, a shatterpoint): each hit of the party's on it does this much more, or lands as with advantage
  mark?: { t: number; damage: number; type?: string; edge?: boolean };
  // The first hit on it of a weapon that strikes harder at first (an opener: Rider.opener) has landed
  opened?: boolean;
  // Buffs on it (a power's: Buff), the party's timed ones from items too
  buffs?: Buff[];
  // Large or bigger (a net or bolas holds only Large or smaller; Huge and up are not held)
  huge?: boolean;
  // A hologram or illusory double: draws fire, does nothing, gone when struck or its time is up (seconds)
  decoy?: boolean;
  life?: number;
  // The party's own: once-a-rest features still unused this rest (by item name: Rider.chain, burst, shove, Enhanced Endurance, a kill's points),
  // a critical hit taken as a normal one, kinetic and energy cut while temporary hit points last (by this much), feet anchored (no push),
  // a stealth field running, seconds it was last seen (a shot gives the cloaked away), points back on a kill
  once?: Record<string, boolean>;
  critImmune?: boolean;
  tempGuard?: number;
  anchored?: boolean;
  cloaked?: boolean;
  shown?: number;
  killPoints?: { points: number; item: string };
  // What the party's powers gain through its focus or wristpad (FightFacts): damage a point, temporary hit points a point on a heal, range,
  // radius and push in squares, cold that slows, a d12 kept for the next power, a tech shield's bonus, subroutines
  channel?: { perPoint?: { kind: "force" | "tech"; per: number }; healTemp?: number; range?: number; radius?: number; push?: number; coldSlows?: boolean; die?: boolean; guard?: number; subroutines?: string[]; subUses?: number; levitate?: number; jolt?: { damage: number; type: string } };
  powerDie?: number;
  // The party's senses: how far it sees foes through walls (squares; a Force or tech sense, an eye sent out), sees what is hidden (truesight),
  // hears where shots come from; a light carried; a far eye's zoom
  senses?: { through?: number; truesight?: number; hearing?: number; light?: number; zoom?: number };
  // A weapon imbued by a power for its next blow or shot (the "As part of the action used to cast this power" cantrips, a saber strike's extra)
  imbue?: { damage: number; type: string; stagger?: number; slow?: boolean; afflict?: GrenadeKind; name?: string };
  // (2026-11-16, batch G) What the party's class features do of themselves in real time (read from their texts: client realtimeFeatures): extra
  // dice on a hit once every so many seconds (a sneak attack's once a turn), with the edge the text asks for (a foe unaware, staggered, blind,
  // held or marked, or a companion beside it), only with a blade if so, only on the one it marked if so; and a reaction every so many seconds
  // that cuts a blow or bolt (by an amount, by half) or turns a blow aside (Armor Class against the hit)
  // (2026-11-16, co-op) A member's own spread and crosshair point, kept while another member's input is played (see withActor)
  spreadNow?: number;
  aimAt?: { x: number; y: number; h: number };
  knack?: {
    extra?: { damage: number; every: number; needs: "advantage" | "none"; melee: boolean; marks?: boolean; marked?: string; t: number; name: string };
    react?: { cut?: number; halve?: boolean; ac?: number; against: "melee" | "ranged" | "any"; every: number; t: number; name: string };
  };
}
// What a power (or an item casting one) gives the party for so many seconds (2026-11-03, house rules after the powers' texts; a duration of an
// hour or more lasts the fight): AC, temporary hit points, resistances or immunity, a faster pace (a share added), damage back at whoever strikes
// in close, invisibility (that a hostile act ends, `breaks`), more damage on every weapon hit, illusory duplicates that take hits, a steadier
// aim (a share off the spread), a reaction readied for the next blow taken, holding at 1 hit point, fearlessness, hit points a second
export interface Buff {
  name: string;
  t: number;
  ac?: number;
  temp?: number;
  resist?: string[];
  immune?: boolean;
  speed?: number;
  retort?: { damage: number; type: string };
  cloak?: boolean;
  breaks?: boolean;
  empower?: { damage: number; type: string };
  images?: number;
  aim?: number;
  react?: "absorb" | "reflect" | "blink";
  endure?: boolean;
  fearless?: boolean;
  regen?: number;
  // a weapon spun round the body (a saber dance): damage a second to each foe within so many squares
  orbit?: { dps: number; radius: number; type: string };
  // foes sensed through walls within so many squares, what is hidden seen within so many (a Force or tech sense)
  sense?: { through?: number; truesight?: number };
  // (2026-11-16, a class feature's) more damage on each blow of a blade (a rage's), and a share off the time between shots (an extra action)
  melee?: number;
  quick?: number;
}
// What a foe has to use besides its attack (2026-11-02, house rule): the area actions of its stat block (a flamethrower's cone, a grenade's
// sphere: thrown, `left` times or every so many seconds as its recharge goes), medpacs for itself, an antidote and an extinguisher for its own
// poison and fire. A nemesis carries what it learned to carry against the party (nemesis.ts `kit`).
// (`natural`: a monster's: spat, flung or breathed, a glob that bursts where it strikes and not a grenade with a fuse)
export interface FoeBlast { kind: GrenadeKind; thrown: boolean; range: number; left: number; every: number; cd: number; line?: boolean; around?: boolean; natural?: boolean }
export interface FoeKit { blasts: FoeBlast[]; medpacs: number; heal: number; antidote?: boolean; extinguisher?: boolean }
// A power as the fight plays it (the game reads these from the power's text: client/src/lib/sw5e/realtimePowers.ts). The dice are taken at
// their average, a condition lasts seconds, a push or a pull sends a creature a distance.
// (2026-11-03, the powers that were left to the tabletop, each a house rule after its text: client/src/lib/sw5e/realtimePowers.ts reads them)
// imbue: the next blow or shot carries more (a weapon cantrip); buff: on the party itself (Buff); blink: a step through space to the aim; sense:
// foes seen through walls for a time; mark: more damage on one foe; slow, restrain (held fast); mind: a foe that has not noticed the party
// stays unaware, or one that has stops fighting (charmed); zone: ground that hurts, slows or hides at the aim; decoy: a hologram that draws fire;
// kill: one with few enough hit points dies; revive, cure: a fallen companion, the party's poison; disarm: a foe's gun pulled away; turn: a
// droid fights for the party; throw: the blade thrown and back; dash: across the floor to a foe and a blow
export type PowerKind = "damage" | "heal" | "stun" | "fear" | "blind" | "push" | "pull" | "imbue" | "buff" | "blink" | "sense" | "mark" | "slow" | "restrain" | "mind" | "zone" | "decoy" | "kill" | "revive" | "cure" | "disarm" | "turn" | "throw" | "dash";
export interface RtPower {
  id: string;
  name: string;
  cost: number;
  kind: PowerKind;
  // damage dealt (or hit points healed), and its type
  damage: number;
  type: string;
  // how far it reaches (squares), the radius round its target that it also takes (squares), how long a condition lasts, how far a creature is moved (squares)
  range: number;
  radius: number;
  seconds: number;
  distance: number;
  // the damage when what is pushed strikes a wall
  strike: number;
  // (the newer kinds) the buff given, shots split over the nearest foes, a ceiling of hit points (kill, a stun dart), only droids, ground
  // left at the aim, an AC lowered, how many foes it takes, what a blow or shot imbued also does, only people (a mind power), the force or
  // tech it is (for a focus's or wristpad's bonuses), its level, and a power cast from an item (no points: its charges)
  buff?: Buff;
  hits?: number;
  maxHp?: number;
  droids?: boolean;
  field?: { type: string; dps: number; obscure?: boolean; slow?: boolean; poison?: boolean };
  ac?: number;
  targets?: number;
  rider?: { stagger?: number; slow?: boolean };
  people?: boolean;
  tradition?: "force" | "tech";
  level?: number;
  item?: boolean;
  // (2026-11-16) A push or pull that moves objects (rules.ts powerMotion, at the character's level): the largest it moves, the heaviest, and
  // how many squares by the size of what is moved
  // (`choice`: the text lets the caster push or pull; here it pulls while the party is aiming, and pushes otherwise: house rule)
  objects?: { size: Prop["size"]; maxPounds?: number; choice?: boolean; squares: Partial<Record<Prop["size"], number>> };
}
// (`natural`: spat or flung by a monster, drawn as what it is: a glob, a spine)
// (`rider`: the weapon's riders, carried by the party's shots; `blade`: a thrown blade, drawn as one; `plain`: no riders at all, a harpoon's or
// a hidden blaster's; `arrow`: a bow's, drawn as an arrow, not a bolt of light: ARROW_WEAPON)
export interface Bolt { id: number; owner: string; side: Side; x: number; y: number; h: number; vx: number; vy: number; vh: number; damage: number; type: string; life: number; reflected?: boolean; cell: [number, number]; burst?: GrenadeKind; natural?: boolean; rider?: Rider; blade?: boolean; plain?: boolean; harpoon?: boolean; arrow?: boolean }
// The weapons whose shots are arrows: the bows of the rules data (Compound bow, Energy bow, Lightbow, Shortbow); a bowcaster fires bolts (2026-12-03)
export const ARROW_WEAPON = /bow$/i;
// (`snare`: a net or bolas, the DC to free oneself from it)
export interface Grenade { id: number; owner: string; side: Side; x: number; y: number; h: number; vx: number; vy: number; vh: number; fuse: number; kind: GrenadeKind; bounces: number; impact?: boolean; natural?: boolean; snare?: number }
// A mine or charge set on the ground: arming, then set off by a body of the other side that comes near (a mine), its timer (a charge), or the
// remote detonator it is paired with (`paired`: only that)
export interface Mine { id: number; owner: string; side: Side; x: number; y: number; h: number; facing: number; kind: GrenadeKind; arm: number; timer?: number; paired: boolean; name: string }
// Ground that hurts whoever stands in it (fire, gas) for so many seconds more
// (`obscure`: smoke, fog or darkness, those in it cannot see out or be seen well; `slow`: it slows those in it)
export interface Field { id: number; owner: string; x: number; y: number; h: number; radius: number; t: number; dps: number; type: string; poison?: number; obscure?: boolean; slow?: boolean }
// What the party carries into a fight and can use there (keys Z and T, the Item button): read by the game from each item's rules (`gearUse`)
export type GearAct =
  | { act: "heal"; amount: number; droid?: boolean }
  | { act: "revive"; droid: boolean }
  | { act: "cure" }
  | { act: "stim"; temp: number; seconds: number; every?: number }
  | { act: "boost"; temp: number; ac: number; damage: number }
  | { act: "coat"; damage: number }
  | { act: "throw"; blast: GrenadeKind }
  // (`pairs`: a remote detonator carried pairs this many set at once, which then go off only to it)
  | { act: "set"; blast: GrenadeKind; mine: boolean; pairs?: number }
  | { act: "detonate"; range: number; pairs: number }
  | { act: "blink"; range: number }
  | { act: "spray"; range: number; blind: number }
  | { act: "edge"; damage: number; saber: boolean }
  | { act: "bind"; droid: boolean }
  | { act: "jam" }
  | { act: "rocket"; blast: GrenadeKind; damage: number }
  // (2026-11-03) A net or bolas thrown (it holds a Large or smaller foe until it frees itself: the DC against its bonus); a harpoon or hook fired
  // (a foe smaller than the party is reeled in, else the party to it; at a wall the hook's own reel: `hook`); a shield overloaded (foes within
  // reach shoved and knocked down) or projected round companions; a stealth field or anchored feet switched on and off; a hidden blaster
  // revealed for one shot; a power cast from the item (its charges); a leap of the boots; an eye sent out; a light switched on and off
  | { act: "snare"; dc: number }
  | { act: "harpoon"; range: number; damage: number; cable: number }
  | { act: "overload"; reach: number }
  | { act: "amplify"; ac: number }
  | { act: "cloak" }
  | { act: "anchor" }
  | { act: "hidden"; damage: number; type: string; range: number }
  | { act: "cast"; power: RtPower }
  | { act: "leap"; range: number }
  | { act: "eye"; range: number }
  | { act: "light" }
  // (2026-11-16, batch G) The class features used in a fight (read from their texts: client realtimeFeatures; house rules where the books'
  // actions and turns do not exist): hit points or temporary ones at once (a second wind, a rallying maneuver); a state for so many seconds (a
  // rage: more damage on the blade's blows, resistances); an extra action (a surge: shots come quicker for a moment); damage to each foe near
  // and in sight, with what it brings (a feature that makes those near save: no save here, it takes hold); the next hit carries more and what
  // it brings (a maneuver on the attack or the hit)
  | { act: "rally"; hp: number; temp: number }
  | { act: "stance"; seconds: number; melee: number; resist: string[] }
  | { act: "surge"; seconds: number }
  | { act: "wave"; damage: number; type: string; range: number; afflict?: GrenadeKind }
  | { act: "strike"; damage: number; type?: string; afflict?: GrenadeKind };
// (`rest`: used up for the rest, not from the pack: the game counts it in the character's feature uses until a short or long rest)
// (`keep`: not used up: a net or bolas, a harpoon, picked up or reeled in again)
// (`pool`: a class feature's, its uses counted in the character's feature uses under this key, shared with the others of the same pool)
export interface FightGear { name: string; count: number; act: GearAct; rest?: "short" | "long"; keep?: boolean; pool?: string }
export type Event =
  // (`weapon` and `damage`: the gun's name and damage type, for the sound of its shot: client fx.ts shotKindOf; left out for a thrown blade, a harpoon or an arrow)
  | { type: "shot"; from: string; x: number; y: number; h: number; weapon?: string; damage?: string }
  | { type: "hit"; target: string; by: string; amount: number; head?: boolean; x: number; y: number; h: number }
  | { type: "down"; id: string; by?: string }
  | { type: "fled"; id: string }
  | { type: "deflect"; by: string; x: number; y: number; h: number }
  // (`kind`: the damage of what burst, for its look: a frag's fire, an ion's arcs, a cryo's frost)
  | { type: "explode"; x: number; y: number; h: number; radius: number; kind?: string }
  | { type: "alert"; id: string }
  | { type: "swing"; id: string }
  | { type: "reload"; id: string }
  | { type: "blocked"; id: string }
  // a bolt stopped by a wall or the floor
  | { type: "impact"; x: number; y: number; h: number }
  // a power cast: from the party's hand to where it takes hold
  | { type: "power"; id: string; kind: PowerKind; name: string; dtype?: string; tradition?: "force" | "tech"; radius?: number; x: number; y: number; h: number; tx: number; ty: number; th: number }
  // an item used (by the party or a foe: a medpac, an antidote, a jammer), with what it did; a foe's area action (a cone or line from x to tx)
  | { type: "use"; id: string; name: string; text: string }
  | { type: "spray"; id: string; name: string; dmgType: string; x: number; y: number; h: number; tx: number; ty: number; th: number }
  | { type: "lob"; id: string; natural?: boolean }
  // a call for help: made, jammed, answered
  | { type: "call"; id: string; jammed: boolean }
  | { type: "arrive"; id: string }
  // a foe begins something with its hands that takes a moment (the scene plays its wind-up), or is stopped in it; a blow that misses
  // (`power`, of a cast: what the power does, its damage type and its tradition, for the figure's gesture: limbs.ts castKindOf)
  | { type: "act"; id: string; act: "throw" | "spray" | "call" | "heal" | "cast"; seconds: number; name?: string; power?: { kind: string; type: string; tradition?: string } }
  | { type: "broken"; id: string }
  | { type: "miss"; id: string; target: string }
  // (2026-11-03) a once-a-rest feature spent (by item name), what befell a foe (held, slowed, charmed, turned...: the scene marks it), a line
  // fired (a harpoon: from the party to where it bit), the party pulled to a point (the scene moves it), a hologram made, an image struck, the
  // party's cloak broken
  | { type: "once"; name: string }
  | { type: "status"; id: string; text: string }
  | { type: "line"; x: number; y: number; h: number; tx: number; ty: number; th: number }
  | { type: "reel"; x: number; y: number; id?: string }
  | { type: "decoy"; id: string }
  | { type: "image"; id: string }
  | { type: "revealed"; id: string }
  // (2026-11-16) a loose piece moved (its corner now) or broken
  | { type: "prop"; id: string; x: number; y: number }
  | { type: "broke"; id: string; x: number; y: number };

export interface Env {
  // Whether a bolt, or a thrown thing, is stopped at this point (a wall, or something higher than it flies)
  blocks: (x: number, y: number, h: number) => boolean;
  // Whether a body can stand in this square
  walkable: (x: number, y: number) => boolean;
  floorAt: (x: number, y: number) => number;
  // (2026-11-16) Moves a loose piece of the place (Prop) up to so many squares along a direction, by the map's own rule (shared/logic shoveAsset):
  // where its corner ends, how far it went, and the square where it came up against something (`who` says whether a body stands there)
  shove?: (id: string, dir: { x: number; y: number }, squares: number, who: (x: number, y: number) => boolean) => { x: number; y: number; squares: number; struck?: { x: number; y: number } } | null;
}
// A loose piece of the place the fight is in (2026-11-16, batch G; the user: Force pull and push "should be able to move furniture assets ... anything
// that has weight, but is NOT attached to the floor", and "destructible furniture"): its corner and squares (the map's grid), its size and weight
// (shared/logic bulkOf, house rule), and its hit points if it breaks (breakOf), with the burst a fuel drum makes. The scene keeps where it stands.
export interface Prop {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  d: number;
  size: "Tiny" | "Small" | "Medium" | "Large" | "Huge" | "Gargantuan";
  pounds: number;
  hp?: number;
  burst?: GrenadeKind;
  gone?: boolean;
}
const SIZE_ORDER = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];
export interface Sim {
  units: Unit[];
  bolts: Bolt[];
  grenades: Grenade[];
  time: number;
  seq: number;
  seed: number;
  // The party's aim point (where the crosshair is) for a deflected bolt to go to, and the party's current spread
  aim?: { x: number; y: number; h: number };
  spread: number;
  surprise: boolean;
  lastHitOnPlayer?: string;
  mines: Mine[];
  fields: Field[];
  // The party's comm jammer is on; a foe has called for help (and when the help comes)
  jammed?: boolean;
  called?: boolean;
  backupAt?: number;
  // (2026-11-03) Where the foes last saw the party (it went unseen: they make for it), an eye sent out (it sees round it for its time), the
  // party's light switched on
  lastSeen?: { x: number; y: number };
  eye?: { x: number; y: number; h: number; t: number };
  lit?: boolean;
  // (2026-11-16) The loose pieces of the place
  props?: Prop[];
  // (2026-11-16, the co-op shared fight) The party member whose input is being played (the actions act for them), and where each member stands
  // this step (their own screens move them); absent, the one party unit and the pose `step` is given
  actor?: string;
  poses?: Record<string, Pose>;
}
export interface Pose { x: number; y: number; h: number; facing: number; moving?: boolean; airborne?: boolean }

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
// mulberry32, seeded by the sim and what step it is on
function rand(sim: Sim): number {
  sim.seed = (sim.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(sim.seed ^ (sim.seed >>> 15), 1 | sim.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (sim: Sim, [lo, hi]: [number, number]) => lo + (hi - lo) * rand(sim);
export const dirOf = (yaw: number): [number, number] => [Math.sin(yaw), Math.cos(yaw)];
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const alive = (u: Unit) => !u.dead && u.mode !== "gone";
// The party unit: the member whose input is being played, else the first (a fight of one has one)
export const playerOf = (sim: Sim, id: string | undefined = sim.actor) => (id !== undefined ? sim.units.find((u) => u.side === "player" && u.id === id) : undefined) ?? sim.units.find((u) => u.side === "player")!;
export const playersOf = (sim: Sim) => sim.units.filter((u) => u.side === "player");
// Plays one member's input: the actions act for them, with their own spread and crosshair point
export function withActor<T>(sim: Sim, id: string, play: () => T): T {
  const u = sim.units.find((o) => o.side === "player" && o.id === id);
  if (!u) return play();
  const was = { actor: sim.actor, spread: sim.spread, aim: sim.aim };
  sim.actor = id;
  sim.spread = u.spreadNow ?? SHOOT.spread.base;
  sim.aim = u.aimAt;
  try {
    return play();
  } finally {
    u.spreadNow = sim.spread;
    u.aimAt = sim.aim;
    Object.assign(sim, was);
  }
}
// (a droid turned for a while is still one of them: the fight is not won while it stands)
export const foesLeft = (sim: Sim) => sim.units.filter((u) => (u.side === "foe" || (u.turned ?? 0) > 0) && alive(u) && !u.decoy);
// ---- What buffs and states come to (2026-11-03) ------------------------------------------------------------------------------------------
const sumOf = (u: Unit, k: "ac" | "speed" | "aim" | "quick") => (u.buffs ?? []).reduce((n, b) => n + (b[k] ?? 0), 0);
// The AC a blow or shot is aimed at: the sheet's, what buffs add, what a curse took off
export const acOf = (u: Unit) => u.ac + sumOf(u, "ac") - (u.acDown ?? 0);
// A share of the walking pace: a buff's haste, a slowed level, held fast, anchored feet (the scene moves the party by it)
export const paceOf = (u: Unit) => ((u.held ?? 0) > 0 || (u.down ?? 0) > 0 ? 0 : (stumbling(u) ? SHOOT.balance.pace : 1) * (u.mount?.pace ?? u.laden ?? 1) * (1 + sumOf(u, "speed")) * ((u.slowed ?? 0) > 0 ? Math.max(0.2, 1 - (u.slowBy ?? SHOOT.slowLevel)) : 1) * (u.anchored ? 0.5 : 1));
// Unseen: a stealth field or invisibility, and not given away by a shot this last moment
export const cloakedNow = (u: Unit) => (!!u.cloaked || !!u.buffs?.some((b) => b.cloak)) && !((u.shown ?? 0) > 0);
// What the party senses (its items' and its powers'), squares
export function sensesOf(u: Unit): { through: number; truesight: number; hearing: number; light: number; zoom: number } {
  const s = u.senses ?? {};
  const b = (u.buffs ?? []).map((x) => x.sense).filter(Boolean) as { through?: number; truesight?: number }[];
  return { through: Math.max(s.through ?? 0, ...b.map((x) => x.through ?? 0)), truesight: Math.max(s.truesight ?? 0, ...b.map((x) => x.truesight ?? 0)), hearing: s.hearing ?? 0, light: s.light ?? 0, zoom: s.zoom ?? 0 };
}
// The party gives itself away: a shot, a blow, a power or a throw. Invisibility that a hostile act ends (Buff.breaks) ends; a field stays on.
function reveal(sim: Sim, p: Unit, events: Event[]) {
  const was = cloakedNow(p);
  p.shown = SHOOT.cloak.shown;
  if (p.buffs?.some((b) => b.cloak && b.breaks)) p.buffs = p.buffs.filter((b) => !(b.cloak && b.breaks));
  if (was) {
    sim.lastSeen = { x: p.x, y: p.y };
    events.push({ type: "revealed", id: p.id });
  }
}
function addBuff(u: Unit, b: Buff) {
  u.buffs = [...(u.buffs ?? []).filter((x) => x.name !== b.name), b];
  if (b.temp) u.temp = Math.max(u.temp, b.temp);
}

export function blankUnit(base: Pick<Unit, "id" | "name" | "side" | "x" | "y" | "hp" | "maxHp"> & Partial<Unit>): Unit {
  return {
    h: 0, facing: 0, ac: 10, speed: 4, bonus: 2, volley: 1, reach: 1.2, brave: true, struck: {}, mode: base.side === "foe" ? "idle" : "engage", dead: false, fled: false,
    wait: 0, fire: 0, volleyLeft: 0, strafe: 0, strafeDir: 1, flee: 0, blind: 0, stagger: 0, burst: 0, swing: 0, chain: 0, combo: 0, recoil: 0, reloading: 0, focusLock: 0, aiming: 0,
    focus: SHOOT.focus.max, blocking: false, landed: false, wasReloading: false, pathT: 0, stuckT: 0, poisoned: 0, burning: 0, temp: 0, ...base,
  };
}
export function newSim(units: Unit[], opts: { seed?: number; surprise?: boolean; props?: Prop[] } = {}): Sim {
  // (those waiting for a call are off the map until it comes)
  for (const u of units) if (u.reserve) u.mode = "gone";
  return { units, bolts: [], grenades: [], time: 0, seq: 1, seed: opts.seed ?? 1, spread: SHOOT.spread.base, surprise: !!opts.surprise, mines: [], fields: [], ...(opts.props?.length ? { props: opts.props } : {}) };
}

// ---- Seeing and standing -----------------------------------------------------------------------------------------------------------
export function sees(env: Env, from: { x: number; y: number; h: number }, to: { x: number; y: number; h: number }, eye = SHOOT.eye * 0.8): boolean {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.ceil(d / 0.35);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const [x, y] = [from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t];
    // (neither end's own square counts: whoever stands in a square the street calls a wall sees out of it)
    if ((Math.floor(x) === Math.floor(from.x) && Math.floor(y) === Math.floor(from.y)) || (Math.floor(x) === Math.floor(to.x) && Math.floor(y) === Math.floor(to.y))) continue;
    if (env.blocks(x, y, from.h + eye + (to.h - from.h) * t)) return false;
  }
  return true;
}
// Whether a straight line between two points (their heights over the ground as given) is clear of what stops a bolt (neither end's own square counts, as in `sees`)
export function lineClear(env: Env, a: { x: number; y: number; h: number }, b: { x: number; y: number; h: number }): boolean {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.25);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const [x, y] = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
    if ((Math.floor(x) === Math.floor(a.x) && Math.floor(y) === Math.floor(a.y)) || (Math.floor(x) === Math.floor(b.x) && Math.floor(y) === Math.floor(b.y))) continue;
    if (env.blocks(x, y, a.h + (b.h - a.h) * t)) return false;
  }
  return true;
}
// Where a foe takes cover from `from` (2026-12-24, house rule; SHOOT.cover): the nearest square's middle within reach that it fits in, no nearer the enemy than
// 2.5 squares and within its gun's range, where a shot from the enemy at its chest crouched is stopped and its own shot standing goes clear; null when there is none
export function coverSpot(u: Pick<Unit, "x" | "y" | "h">, from: Pick<Unit, "x" | "y" | "h">, range: number, env: Env): { x: number; y: number } | null {
  const r = SHOOT.cover.reach;
  let best: { x: number; y: number; d: number } | null = null;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const x = Math.floor(u.x) + dx + 0.5;
    const y = Math.floor(u.y) + dy + 0.5;
    const d = Math.hypot(x - u.x, y - u.y);
    const far = Math.hypot(x - from.x, y - from.y);
    if (d > r + 0.5 || far < 2.5 || far > range || !fitsAt(env, x, y) || (best && d >= best.d)) continue;
    const h = env.floorAt(x, y);
    const gun = { x: from.x, y: from.y, h: from.h + SHOOT.eye * 0.85 };
    if (lineClear(env, gun, { x, y, h: h + SHOOT.crouch.height * 0.55 })) continue;
    if (!lineClear(env, { x, y, h: h + SHOOT.eye * 0.85 }, { x: from.x, y: from.y, h: from.h + SHOOT.height * 0.55 })) continue;
    best = { x, y, d };
  }
  return best && { x: best.x, y: best.y };
}
// Whether a body fits at a point: all four of its corners stand on ground
export const fitsAt = (env: Env, x: number, y: number) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([a, b]) => env.walkable(x + a * SHOOT.radius * 0.8, y + b * SHOOT.radius * 0.8));
// How tall a body is just now
export const heightOf = (u: Pick<Unit, "crouch" | "down" | "mount">) => ((u.down ?? 0) > 0 ? SHOOT.balance.low : u.mount ? u.mount.lift + SHOOT.height : u.crouch ? SHOOT.crouch.height : SHOOT.height);

// A body in a wall (put there by a map that changed under it: the party went through a door, a room was drawn again) is brought out to
// the nearest square it fits in. Without this a unit in a wall can never move again, for every step it tries ends in the wall.
export function unstick(u: Unit, env: Env): boolean {
  if (fitsAt(env, u.x, u.y)) return false;
  for (let r = 0.5; r <= 9; r += 0.5) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + r;
      const [x, y] = [Math.floor(u.x + Math.sin(a) * r) + 0.5, Math.floor(u.y + Math.cos(a) * r) + 0.5];
      if (fitsAt(env, x, y)) {
        u.x = x;
        u.y = y;
        u.h = env.floorAt(x, y);
        u.path = undefined;
        return true;
      }
    }
  }
  return false;
}

// The way round a wall: the squares from one point to another over ground a body can stand on (eight ways, never cutting a corner), or
// null when there is none within `limit` squares searched
export function route(env: Env, from: { x: number; y: number }, to: { x: number; y: number }, limit: number = SHOOT.path.limit, nearest = false): { x: number; y: number }[] | null {
  // (2026-11-16, batch G) A* over the squares, eight ways, a diagonal costing its length, no corner cut; `limit` squares looked at at most. With
  // `nearest`, a goal that cannot be reached gives the way to the square nearest it that can (a foe below a party on a roof comes as near as
  // it can, not into the wall).
  const a = { x: Math.floor(from.x), y: Math.floor(from.y) };
  const b = { x: Math.floor(to.x), y: Math.floor(to.y) };
  if (a.x === b.x && a.y === b.y) return [];
  const key = (x: number, y: number) => (x + 32768) * 65536 + (y + 32768);
  const h = (x: number, y: number) => { const [dx, dy] = [Math.abs(b.x - x), Math.abs(b.y - y)]; return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy); };
  const g = new Map<number, number>([[key(a.x, a.y), 0]]);
  const prev = new Map<number, number>();
  const closed = new Set<number>();
  const heap: { f: number; x: number; y: number }[] = [{ f: h(a.x, a.y), x: a.x, y: a.y }];
  const push = (n: { f: number; x: number; y: number }) => {
    heap.push(n);
    for (let i = heap.length - 1; i > 0;) { const up = (i - 1) >> 1; if (heap[up].f <= heap[i].f) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < heap.length && heap[l].f < heap[m].f) m = l;
        if (r < heap.length && heap[r].f < heap[m].f) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  let found = false;
  let best = { x: a.x, y: a.y, h: h(a.x, a.y) };
  for (let n = 0; heap.length && n < limit;) {
    const c = pop();
    const ck = key(c.x, c.y);
    if (closed.has(ck)) continue;
    closed.add(ck);
    n++;
    if (c.x === b.x && c.y === b.y) { found = true; break; }
    const hc = h(c.x, c.y);
    if (hc < best.h) best = { x: c.x, y: c.y, h: hc };
    const gc = g.get(ck)!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [nx, ny] = [c.x + dx, c.y + dy];
      const nk = key(nx, ny);
      if (closed.has(nk)) continue;
      if (!(env.walkable(nx + 0.5, ny + 0.5) || (nx === b.x && ny === b.y))) continue;
      if (dx && dy && !(env.walkable(c.x + dx + 0.5, c.y + 0.5) && env.walkable(c.x + 0.5, c.y + dy + 0.5))) continue;
      const ng = gc + (dx && dy ? Math.SQRT2 : 1);
      if (ng >= (g.get(nk) ?? Infinity)) continue;
      g.set(nk, ng);
      prev.set(nk, ck);
      push({ f: ng + h(nx, ny), x: nx, y: ny });
    }
  }
  if (!found && (!nearest || (best.x === a.x && best.y === a.y))) return null;
  const end = found ? b : best;
  const out: { x: number; y: number }[] = [];
  for (let k = key(end.x, end.y); k !== key(a.x, a.y); k = prev.get(k)!) out.unshift({ x: Math.floor(k / 65536) - 32768 + 0.5, y: (k % 65536) - 32768 + 0.5 });
  return out;
}
// Whether the way straight from one point to another is ground a body can walk
function lineWalkable(env: Env, from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  for (let i = 1, n = Math.ceil(d / 0.3); i < n; i++) {
    const t = i / n;
    if (!fitsAt(env, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t)) return false;
  }
  return true;
}

// Moves a unit by (dx, dy) if its body fits there, sliding along a wall on the axis that is free
export function walk(u: Unit, dx: number, dy: number, env: Env): boolean {
  const fits = (x: number, y: number) => fitsAt(env, x, y);
  const [ox, oy] = [u.x, u.y];
  if (fits(u.x + dx, u.y)) u.x += dx;
  if (fits(u.x, u.y + dy)) u.y += dy;
  u.h = env.floorAt(u.x, u.y);
  // (it counts as a step only if it went a fair part of the way: a push straight at a wall "fits" along the wall by nothing at all, which made
  // a foe at a wall think it was walking, and never try another way)
  return Math.hypot(u.x - ox, u.y - oy) > Math.hypot(dx, dy) * 0.3;
}

// ---- Hurting -----------------------------------------------------------------------------------------------------------------------
function hurt(sim: Sim, target: Unit, amount: number, type: string, by: Unit | undefined, events: Event[], at: { x: number; y: number; h: number }, head = false, pierce?: string[]) {
  if (!alive(target) || amount <= 0) return;
  // (the stat block's and the sheet's resistances, vulnerabilities and immunities, by damage type; a buff's; a weapon that ignores a resistance)
  const t = type.toLowerCase();
  const has = (list?: string[]) => !!list?.some((x) => x.toLowerCase().includes(t));
  const buffs = target.buffs ?? [];
  if (has(target.immune) || buffs.some((b) => b.immune)) return;
  const resisted = (has(target.resist) || buffs.some((b) => has(b.resist))) && !pierce?.some((x) => x === t);
  const typed = amount * (resisted ? 0.5 : 1) * (has(target.vulnerable) ? 2 : 1);
  const cut = target.side === "player" || target.side === "ally" ? clamp((target.ac - 10) * SHOOT.armor, 0, SHOOT.armorMax) : 0;
  // (ballistic polymer: kinetic and energy cut while temporary hit points last)
  const guard = target.tempGuard && target.temp > 0 && /kinetic|energy/.test(t) ? target.tempGuard : 0;
  let dealt = Math.max(1, Math.round(typed * (1 - cut)) - (target.absorb ?? 0) - guard);
  // Temporary hit points go first
  const shield = Math.min(target.temp, dealt);
  target.temp -= shield;
  const shown = dealt;
  dealt -= shield;
  target.hp = Math.max(0, target.hp - dealt);
  // A charmed or oblivious foe struck wakes; a hologram struck is gone
  if (by && by.side !== target.side) { target.charmed = 0; target.oblivious = 0; }
  // (a power that will not let its bearer fall while it lasts; armour that will not let its wearer fall: once a rest, to 1 hit point instead)
  if (target.hp <= 0 && buffs.some((b) => b.endure)) target.hp = 1;
  if (target.hp <= 0 && target.endure) {
    events.push({ type: "use", id: target.id, name: target.endure, text: "held on at 1" });
    events.push({ type: "once", name: target.endure });
    target.endure = undefined;
    target.hp = 1;
  }
  if (dealt <= 0) return void events.push({ type: "hit", target: target.id, by: by?.id ?? "", amount: shown, head, ...at });
  if (by && by.side !== "foe" && target.side === "foe") target.struck[type] = (target.struck[type] ?? 0) + dealt;
  if (target.side === "player" && by) sim.lastHitOnPlayer = by.id;
  events.push({ type: "hit", target: target.id, by: by?.id ?? "", amount: dealt, head, ...at });
  if (target.mode === "idle" && target.side === "foe") alertFoe(sim, target, events);
  if (target.hp <= 0) {
    target.dead = true;
    target.blocking = false;
    const from = by && by !== target ? by : at;
    const d = Math.hypot(target.x - from.x, target.y - from.y) || 1;
    const v = 0.8 + 1.4 * Math.min(1, dealt / Math.max(1, target.maxHp));
    target.blow = { x: ((target.x - from.x) / d) * v, y: ((target.y - from.y) / d) * v };
    events.push({ type: "down", id: target.id, by: by?.id });
    if (target.leader) breakGang(sim, target, events);
  }
}
// The party's hit on a foe (2026-11-03): its damage, then what comes with it: the weapon's riders (more dice, an opener's first hit, a slow, a
// quickening of the party, a cone set off, a shove, a chain to the next foe: the last three once a rest), a mark's damage, a buff's, the blow
// imbued by a power, a lowered AC (more damage: SHOOT.acDown); points back when it falls (once a rest)
function partyStrike(sim: Sim, p: Unit, u: Unit, base: number, type: string, rider: Rider | undefined, events: Event[], at: { x: number; y: number; h: number }, head = false, melee = false) {
  const once = (item: string) => {
    if (!p.once?.[item]) return false;
    delete p.once[item];
    events.push({ type: "once", name: item });
    return true;
  };
  const more = 1 + Math.max(0, u.acDown ?? 0) * SHOOT.acDown + (u.mark?.edge ? 0.2 : 0);
  hurt(sim, u, base * more, type, p, events, at, head, rider?.pierce);
  const add = (damage: number, t?: string) => damage > 0 && hurt(sim, u, damage, t ?? type, p, events, at, false, rider?.pierce);
  if (rider?.extra) add(rider.extra.damage, rider.extra.type);
  if (rider?.opener && !u.opened) add(rider.opener.damage, rider.opener.type);
  u.opened = true;
  if (u.mark && u.mark.t > 0 && u.mark.damage) add(u.mark.damage, u.mark.type);
  for (const b of p.buffs ?? []) if (b.empower) add(b.empower.damage, b.empower.type);
  // (a rage's more damage on the blade's blows)
  if (melee) for (const b of p.buffs ?? []) if (b.melee) add(b.melee);
  // (a class feature's extra dice, once every so many seconds, with the edge its text asks for)
  const k = p.knack?.extra;
  if (k && k.t <= 0 && (!k.melee || melee) && (!k.marks || !k.marked || k.marked === u.id) && alive(u)) {
    const edge = u.mode === "idle" || u.stagger > 0 || u.blind > 0 || (u.held ?? 0) > 0 || !!u.mark?.edge || cloakedNow(p) || sim.units.some((o) => o.side === "ally" && alive(o) && !o.decoy && dist(o, u) <= 1.6);
    if (k.needs === "none" || edge) {
      add(k.damage);
      k.t = k.every;
      if (k.marks) k.marked = u.id;
      events.push({ type: "once", name: k.name });
    }
  }
  if (p.imbue) {
    const im = p.imbue;
    p.imbue = undefined;
    add(im.damage, im.type);
    if (im.stagger) u.stagger = Math.max(u.stagger, im.stagger);
    if (im.slow) { u.slowed = Math.max(u.slowed ?? 0, 6); u.slowBy = SHOOT.slowLevel; }
    if (im.afflict) afflict(sim, u, im.afflict, events);
    if (im.name) events.push({ type: "status", id: u.id, text: im.name });
  }
  if (rider?.slow && alive(u)) { u.slowed = Math.max(u.slowed ?? 0, 6); u.slowBy = Math.max(u.slowBy ?? 0, rider.slow); events.push({ type: "status", id: u.id, text: "slowed" }); }
  if (rider?.haste) addBuff(p, { name: "quickened", t: 3, speed: rider.haste });
  if (rider?.burst && alive(u) && once(rider.burst.item)) {
    const [fx, fy] = dirOf(Math.atan2(u.x - p.x, u.y - p.y));
    for (const o of sim.units) {
      if (o.side !== "foe" || !alive(o)) continue;
      const d = dist(u, o);
      if (d > rider.burst.cone || (d > 0.4 && Math.acos(clamp(((o.x - u.x) * fx + (o.y - u.y) * fy) / d, -1, 1)) > 0.46)) continue;
      hurt(sim, o, rider.burst.damage, rider.burst.type, p, events, { x: o.x, y: o.y, h: o.h + 0.8 });
    }
    events.push({ type: "spray", id: p.id, name: rider.burst.item, dmgType: rider.burst.type, x: u.x, y: u.y, h: u.h + 1, tx: u.x + fx * rider.burst.cone, ty: u.y + fy * rider.burst.cone, th: u.h + 0.9 });
  }
  if (rider?.shove && alive(u) && !u.huge && once(rider.shove.item)) shove(u, p, rider.shove.squares, rider.shove.prone);
  if (rider?.chain && once(rider.chain.item)) {
    const next = sim.units.filter((o) => o !== u && o.side === "foe" && alive(o) && dist(o, u) <= rider.chain!.squares).sort((a, b) => dist(a, u) - dist(b, u))[0];
    if (next) hurt(sim, next, base, type, p, events, { x: next.x, y: next.y, h: next.h + 0.8 }, false, rider.pierce), events.push({ type: "line", x: u.x, y: u.y, h: u.h + 1, tx: next.x, ty: next.y, th: next.h + 1 });
  }
  if (u.dead && p.killPoints && once(p.killPoints.item)) {
    p[poolKey(p, "tech")] = (p[poolKey(p, "tech")] ?? 0) + p.killPoints.points;
    events.push({ type: "use", id: p.id, name: p.killPoints.item, text: `${p.killPoints.points} tech points back` });
  }
}
// The damage that comes with a push
const FORCEFUL = /kinetic|force|sonic|fire/i;
// A body shoved away from another so many squares (`prone`: it lands on the ground)
function shove(u: Unit, from: { x: number; y: number }, squares: number, prone: boolean) {
  if (u.anchored) return;
  const d = dist(u, from) || 1;
  const secs = Math.max(0.15, squares / SHOOT.power.knock);
  u.knock = { vx: ((u.x - from.x) / d) * SHOOT.power.knock, vy: ((u.y - from.y) / d) * SHOOT.power.knock, t: secs, strike: 0, type: "kinetic", far: squares, prone };
  u.stagger = Math.max(u.stagger, secs + 0.2);
}
// ---- Balance (SHOOT.balance) ----
// How much of a push a body feels, by its size and Strength (a small one more, a Large one little; each point of Strength's modifier a little less or more)
export const braceOf = (size = "Medium", strength = 10) => (/tiny|small/i.test(size) ? 1.4 : /large/i.test(size) ? 0.55 : 1) * clamp(1 - 0.06 * Math.floor((strength - 10) / 2), 0.6, 1.3);
// Whether it is past its feet and stepping to catch itself
export const stumbling = (u: Pick<Unit, "off">) => !!u.off && Math.hypot(u.off.x + u.off.vx / SHOOT.balance.w, u.off.y + u.off.vy / SHOOT.balance.w) > SHOOT.balance.ankle;
const rooted = (u: Unit) => !alive(u) || !!u.decoy || !!u.huge || !!u.anchored || !!u.bound || (u.down ?? 0) > 0;
// Knocked off its feet, unless it is too big, anchored, cannot be made prone, or was on the ground a moment ago (it staggers instead). True when it goes down
export function topple(u: Unit, events: Event[], dx = 0, dy = 0): boolean {
  if (rooted(u)) return false;
  u.off = undefined;
  // (in the saddle: whether the rider keeps it is a save, which `stepSaddle` makes)
  if (u.mount) { u.mount.shaken = { x: dx, y: dy }; return false; }
  if ((u.sure ?? 0) > 0 || u.condImmune?.some((c) => /prone/i.test(c))) { u.stagger = Math.max(u.stagger, 0.4); return false; }
  u.down = u.side === "player" ? SHOOT.balance.partyDown : SHOOT.balance.down;
  u.sure = u.down + SHOOT.balance.sure;
  u.stagger = Math.max(u.stagger, u.down);
  u.blocking = false;
  const along = dx * Math.sin(u.facing) + dy * Math.cos(u.facing);
  u.fell = along ? (along < 0 ? "back" : "front") : undefined;
  const d = Math.hypot(dx, dy);
  u.blow = d ? { x: (dx / d) * 1.8, y: (dy / d) * 1.8 } : undefined;
  events.push({ type: "status", id: u.id, text: "knocked down" });
  return true;
}
// Pushed along (dx, dy), `force` squares a second for an average body
export function nudge(u: Unit, dx: number, dy: number, force: number) {
  const d = Math.hypot(dx, dy);
  // (the blow that killed it throws it as it falls)
  if (u.dead && u.blow && d > 1e-6) { u.blow.x += (dx / d) * force * (u.brace ?? 1); u.blow.y += (dy / d) * force * (u.brace ?? 1); }
  if (rooted(u) || d < 1e-6) return;
  const v = force * (u.brace ?? 1) * (u.mount ? SHOOT.saddle.brace : u.crouch ? SHOOT.balance.crouch : 1);
  u.off ??= { x: 0, y: 0, vx: 0, vy: 0, t: 0, n: 0 };
  u.off.vx += (dx / d) * v;
  u.off.vy += (dy / d) * v;
}
// ---- In the saddle (SHOOT.saddle) ----
// The mount is struck: down, its rider is thrown or jumps clear (`stepSaddle`)
export function hurtMount(u: Unit, damage: number, events: Event[], at: { x: number; y: number; h: number }) {
  const m = u.mount;
  if (!m || m.hp <= 0 || damage <= 0) return;
  m.hp = Math.max(0, m.hp - Math.max(1, Math.round(damage)));
  events.push({ type: "impact", ...at });
  if (m.hp === 0) m.shaken ??= { x: 0, y: 0 };
}
// A rider shaken, or whose mount is down, makes a Dexterity save (DC 10): made, they keep the saddle, or land on their feet off a mount that is down; failed,
// they are thrown and knocked down. Off it, they fight on foot at their own pace
function stepSaddle(sim: Sim, u: Unit, events: Event[]) {
  const m = u.mount;
  if (!m?.shaken) return;
  const push = m.shaken;
  m.shaken = undefined;
  const kept = rand(sim) < (21 + m.dex - SHOOT.saddle.dc) / 20;
  if (kept && m.hp > 0) return void events.push({ type: "status", id: u.id, text: "still in the saddle" });
  u.mount = undefined;
  u.thrownFrom = m;
  if (!kept) { u.sure = 0; topple(u, events, push.x || -Math.sin(u.facing), push.y || -Math.cos(u.facing)); }
  events.push({ type: "status", id: u.id, text: kept ? `off ${m.name}, on foot` : `thrown from ${m.name}` });
}
// It sways back over its feet, or steps after its weight, or runs out of steps (in short pieces, so that a slow screen's fight comes out as a quick one's)
function stepBalance(u: Unit, dt: number, env: Env, events: Event[]) {
  const B = SHOOT.balance;
  if (u.sure) u.sure = Math.max(0, u.sure - dt);
  if (u.down) u.down = Math.max(0, u.down - dt);
  for (let left = dt; u.off && left > 1e-6; left -= 0.02) {
    const b = u.off;
    const h = Math.min(0.02, left);
    if (!stumbling(u)) {
      const k = Math.exp(-8 * h);
      b.x *= k; b.y *= k; b.vx *= k; b.vy *= k;
      if (Math.hypot(b.vx, b.vy) < 0.02) u.off = undefined;
      continue;
    }
    b.vx += B.w * B.w * b.x * h; b.vy += B.w * B.w * b.y * h;
    b.x += b.vx * h; b.y += b.vy * h;
    // (the party's body is moved by the screen it plays on; a wall holds up whoever is pushed against it)
    if (u.side !== "player" && !walk(u, b.vx * h, b.vy * h, env)) { u.off = undefined; return; }
    // (one step is only a rock back; from the second on it can do nothing else)
    if (b.n) u.stagger = Math.max(u.stagger, 0.1);
    if ((b.t += h) >= B.stride) {
      const [cx, cy] = [b.x + b.vx / B.w, b.y + b.vy / B.w];
      const far = Math.hypot(cx, cy);
      if (b.n >= B.steps) return void topple(u, events, b.x, b.y);
      const step = Math.min(B.reach, far);
      b.x -= (cx / far) * step; b.y -= (cy / far) * step;
      b.vx *= B.brake; b.vy *= B.brake;
      b.t = 0;
      b.n++;
    }
    if (Math.hypot(b.x, b.y) > B.tip) return void topple(u, events, b.x, b.y);
  }
}
// The end of a flight: on the ground, or on feet that have what is left of it to take up
function landFlight(u: Unit, k: NonNullable<Unit["knock"]>, wall: boolean, events: Event[]) {
  u.knock = undefined;
  if (k.prone || (wall && (k.far ?? 0) >= 2)) topple(u, events, k.vx, k.vy);
  else if (!wall) nudge(u, k.vx, k.vy, (k.far ?? 0) * SHOOT.balance.flight);
}
// A foe's attack on the party (or one of its own) that would land: a duplicate may take it, a readied reaction turn it (absorbed: half, and
// the next blow carries it; reflected: nothing; a blink: nothing, the party is elsewhere). True when it does not land.
function warded(sim: Sim, target: Unit, type: string, events: Event[]): boolean {
  const buffs = target.buffs ?? [];
  const img = buffs.find((b) => (b.images ?? 0) > 0);
  if (img && rand(sim) < SHOOT.images[Math.min(3, img.images!)]) {
    img.images!--;
    events.push({ type: "image", id: target.id });
    return true;
  }
  const r = buffs.find((b) => b.react);
  if (!r) return false;
  target.buffs = buffs.filter((b) => b !== r);
  events.push({ type: "use", id: target.id, name: r.name, text: r.react === "absorb" ? "absorbed" : r.react === "reflect" ? "turned aside" : "gone in a flicker" });
  if (r.react === "absorb") {
    target.imbue = { damage: 3.5, type };
    target.temp = Math.max(target.temp, 4);
    return false;
  }
  return true;
}
// What a burst, a cone or a power's rider does besides damage (GrenadeKind's conditions), unless the body cannot be given that condition
function afflict(sim: Sim, u: Unit, k: Pick<GrenadeKind, "blinds" | "stun" | "prone" | "fear" | "poison">, events: Event[]) {
  if (!alive(u)) return;
  const immune = (re: RegExp) => !!u.condImmune?.some((c) => re.test(c));
  if (k.blinds && !immune(/blind/i)) { u.blind = Math.max(u.blind, SHOOT.grenade.blind); u.stagger = Math.max(u.stagger, SHOOT.flash); }
  if (k.stun && !immune(/stun|paraly/i)) u.stagger = Math.max(u.stagger, k.stun);
  if (k.prone) topple(u, events);
  if (k.poison && !immune(/poison/i)) u.poisoned = Math.max(u.poisoned, k.poison);
  if (k.fear && !immune(/frighten/i)) {
    // (the party and its own do not run: they are shaken for a moment; nor do the brave)
    if (u.side !== "foe" || u.brave || u.leader) u.stagger = Math.max(u.stagger, Math.min(2, k.fear));
    else if (u.mode !== "flee") { startFleeing(u, events); u.flee = k.fear; u.scared = true; }
  }
}
// When the leader of a gang falls the rest break and run (as in the turn-based fight)
function breakGang(sim: Sim, leader: Unit, events: Event[]) {
  if (!leader.gang) return;
  for (const u of sim.units) if (u.side === "foe" && u.gang === leader.gang && alive(u) && !u.leader && u.mode !== "flee") startFleeing(u, events);
}
function startFleeing(u: Unit, events: Event[]) {
  u.mode = "flee";
  u.flee = SHOOT.fleeTime;
  u.aiming = 0;
  events.push({ type: "fled", id: u.id });
}
function alertFoe(sim: Sim, u: Unit, events: Event[]) {
  if (u.mode !== "idle") return;
  u.mode = "engage";
  u.wait = between(sim, SHOOT.react);
  events.push({ type: "alert", id: u.id });
}
// A noise (a shot, an explosion) wakes the foes that hear it
export function noise(sim: Sim, x: number, y: number, radius: number, events: Event[]) {
  for (const u of sim.units) if (u.side === "foe" && u.mode === "idle" && alive(u) && dist(u, { x, y }) <= radius) alertFoe(sim, u, events);
}

// ---- Shooting ------------------------------------------------------------------------------------------------------------------------
function launch(sim: Sim, owner: Unit, gun: { name?: string; damage: number; type: string; long: number; burst?: GrenadeKind; rider?: Rider; plain?: boolean; blade?: boolean; harpoon?: boolean }, from: { x: number; y: number; h: number }, to: { x: number; y: number; h: number }, spread: number, events: Event[], speed: number = SHOOT.boltSpeed) {
  const dx = to.x - from.x, dy = to.y - from.y, dh = to.h - from.h;
  const d = Math.hypot(dx, dy) || 1e-6;
  // The aim is off by an angle within the spread (a square-rooted draw puts most shots near the line)
  const yaw = Math.atan2(dx, dy) + (rand(sim) * 2 - 1) * spread * (0.4 + 0.6 * rand(sim));
  const pitch = Math.atan2(dh, d) + (rand(sim) * 2 - 1) * spread * 0.6;
  sim.bolts.push({
    id: sim.seq++, owner: owner.id, side: owner.side, x: from.x, y: from.y, h: from.h, cell: [Math.floor(from.x), Math.floor(from.y)],
    vx: Math.sin(yaw) * Math.cos(pitch) * speed, vy: Math.cos(yaw) * Math.cos(pitch) * speed, vh: Math.sin(pitch) * speed,
    damage: gun.damage, type: gun.type, life: Math.min(SHOOT.boltLife * (SHOOT.boltSpeed / speed), gun.long / speed), ...(gun.burst ? { burst: gun.burst } : {}), ...(owner.natural ? { natural: true } : {}),
    ...(gun.rider ? { rider: gun.rider } : {}), ...(gun.plain ? { plain: true } : {}), ...(gun.blade ? { blade: true } : {}), ...(gun.harpoon ? { harpoon: true } : {}),
    ...(gun.name && ARROW_WEAPON.test(gun.name) ? { arrow: true } : {}),
  });
  const isGun = !!gun.name && !gun.blade && !gun.harpoon && !ARROW_WEAPON.test(gun.name);
  events.push({ type: "shot", from: owner.id, ...from, ...(isGun ? { weapon: gun.name, damage: gun.type } : {}) });
  noise(sim, from.x, from.y, 18, events);
}
// The party fires from `from` (the muzzle) at `to` (the point under the crosshair). False when the gun cannot: empty, reloading, between shots
export function firePlayer(sim: Sim, from: { x: number; y: number; h: number }, to: { x: number; y: number; h: number }, events: Event[], moving: boolean, airborne: boolean): boolean {
  const p = playerOf(sim);
  const g = p.gun;
  if (!g || p.dead || p.reloading > 0 || p.fire > 0 || p.stagger > 0 || p.blocking) return false;
  if (g.left <= 0) return false;
  if (g.launcher && !g.shell) return false;
  g.left--;
  p.fire = g.interval * Math.max(0.3, 1 - sumOf(p, "quick"));
  reveal(sim, p, events);
  // (past the normal range the aim is worse, unless a scope takes the long range's penalty away: a Focusing Scope does it for the shot that is aimed, as the books say, and
  // a scope looked through takes some of it away)
  const ads = p.ads ?? 0;
  const aimed = ads >= 0.9;
  const beyond = Math.hypot(to.x - from.x, to.y - from.y) > g.range;
  const far = !beyond ? 1 : g.scope && aimed ? 1 : g.optic && aimed ? 1 + 0.5 * SHOOT.ads.farScoped : 1.5;
  // (braced on a bipod or tripod: crouched and not moving)
  const braced = !!g.brace && !!p.crouch && !moving;
  // (each shot opens the cone by how hard the gun kicks; the cone is narrower for a steadier gun)
  const kick = (g.kick ?? 0.4) * (braced ? 0.5 : 1) * (1 - (1 - SHOOT.ads.kick) * ads);
  sim.spread = clamp(Math.max(sim.spread, SHOOT.spread.base) + SHOOT.spread.perShot * (g.auto ? 1.4 : 1) * (0.5 + kick * 1.25), 0, SHOOT.spread.max);
  // (poisoned or blinded the aim is worse; a substance's high steadies it)
  // (a power's d4 on attacks steadies it: Buff.aim; held fast it is worse)
  const state = (p.poisoned > 0 ? SHOOT.poisoned : 1) * (p.blind > 0 ? SHOOT.blinded : 1) * (p.high && p.high.t > 0 ? 0.85 : 1) * (braced ? 0.5 : 1) * Math.max(0.4, 1 - sumOf(p, "aim")) * ((p.held ?? 0) > 0 ? SHOOT.held.aim : 1);
  // (the gun at the shoulder: a narrower cone, narrower again through a scope)
  const sights = 1 - (1 - SHOOT.ads.spread * (g.optic ? SHOOT.ads.scoped : 1)) * ads;
  const spread = clamp((sim.spread * (g.steady ?? 1) + (moving ? SHOOT.spread.moving : 0) + (airborne ? SHOOT.spread.air : 0)) * far * (p.crouch ? SHOOT.crouch.spread : 1) * sights * state, 0, SHOOT.spread.max * 2);
  p.facing = Math.atan2(to.x - from.x, to.y - from.y);
  if (g.launcher && g.shell) {
    // A grenade fired from the launcher: flatter and faster than a throw, and it bursts where it strikes
    const dx = to.x - from.x, dy = to.y - from.y, flat = Math.hypot(dx, dy) || 1;
    const yaw = Math.atan2(dx, dy) + (rand(sim) * 2 - 1) * spread;
    const speed = 22;
    // (an enhanced launcher's more dice: a grenade's die taken as half its damage, most having two: house rule)
    const kind = g.boost && g.shell.damage > 0 ? { ...g.shell, damage: g.shell.damage + g.boost.dice * (g.shell.damage / 2) + g.boost.bonus } : g.shell;
    sim.grenades.push({ id: sim.seq++, owner: p.id, side: "player", x: from.x, y: from.y, h: from.h, vx: Math.sin(yaw) * speed, vy: Math.cos(yaw) * speed, vh: ((to.h - from.h) / flat) * speed + 2, fuse: 3, kind, bounces: 0, impact: true });
    events.push({ type: "shot", from: p.id, ...from, ...(g.name ? { weapon: g.name, damage: g.type } : {}) });
    noise(sim, from.x, from.y, 18, events);
    return true;
  }
  launch(sim, p, g, from, to, spread, events);
  return true;
}
export function reloadPlayer(sim: Sim, events: Event[]): boolean {
  const p = playerOf(sim);
  const g = p.gun;
  if (!g || p.reloading > 0 || g.left >= g.mag || g.reserve <= 0) return false;
  p.reloading = g.reload;
  p.blocking = false;
  events.push({ type: "reload", id: p.id });
  return true;
}
// Raises or lowers the saber to hold off bolts and blows from the front
export function setBlock(sim: Sim, on: boolean) {
  const p = playerOf(sim);
  p.blocking = on && !!p.blade?.saber && p.focusLock <= 0 && p.swing <= 0 && !p.dead;
}
// The party casts the power in slot `index` (or one an item casts: `given`, no points). Returns "" when it was cast, else why not (the scene says
// it). `aim` is the point under the crosshair (a blink, a zone, a hologram go there); `place` moves the party (a blink, a dash).
// (2026-11-03) What a focus or wristpad adds (Unit.channel): damage by the points spent, temporary hit points on a heal, range, radius, push;
// cold that slows, a d12 kept; subroutines spend more points for more (distant: double range; twinned: a second target; improved: the dice
// rerolled, taken as a sixth more; heightened: a condition half as long again; extended: a buff twice as long; quickened: no pause after),
// each a number of times a rest (Unit.channel.subUses)
// The loose piece whose squares hold a point (within a margin), not broken
export function propAt(sim: Sim, x: number, y: number, margin = 0): Prop | undefined {
  return sim.props?.find((o) => !o.gone && x >= o.x - margin && x < o.x + o.w + margin && y >= o.y - margin && y < o.y + o.d + margin);
}
// A blow, bolt or burst on a loose piece: one that breaks loses hit points, and is gone at none (a fuel drum bursts)
function hurtProp(sim: Sim, o: Prop, amount: number, env: Env, events: Event[], by = "") {
  if (o.gone || o.hp === undefined || amount <= 0) return;
  o.hp -= amount;
  if (o.hp > 0) return;
  o.gone = true;
  const at = { x: o.x + o.w / 2, y: o.y + o.d / 2, h: env.floorAt(o.x + o.w / 2, o.y + o.d / 2) + 0.4 };
  events.push({ type: "broke", id: o.id, x: at.x, y: at.y });
  if (o.burst) blow(sim, at, o.burst, by, env, events);
}
// The pool a power of a tradition is paid from: the second one when it holds that tradition, else the first
export const poolKey = (u: Pick<Unit, "tradition2">, tradition?: "force" | "tech"): "points" | "points2" => (tradition && u.tradition2 === tradition ? "points2" : "points");

export function castPower(sim: Sim, index: number, env: Env, events: Event[], aim?: { x: number; y: number; h: number } | null, place?: (x: number, y: number) => boolean, given?: RtPower): string {
  const p = playerOf(sim);
  const power = given ?? p.powers?.[index];
  if (!power) return "";
  if (p.dead || p.stagger > 0) return "Cannot cast now";
  if ((p.powerCd ?? 0) > 0) return "";
  const cost = given ? 0 : power.cost;
  const key = poolKey(p, power.tradition);
  if ((p[key] ?? 0) < cost) return `Not enough points for ${power.name} (${cost})`;
  const ch = p.channel ?? {};
  const mine = power.tradition && ch.perPoint?.kind === power.tradition;
  let extra = 0;
  // (a subroutine is spent only on a tech power, only while uses and points are left)
  const sub = (name: string, points: number) => {
    if (power.tradition !== "tech" || given || !ch.subroutines?.includes(name) || (ch.subUses ?? 0) <= 0 || (p[key] ?? 0) < cost + extra + points) return false;
    ch.subUses = (ch.subUses ?? 0) - 1;
    extra += points;
    events.push({ type: "once", name: `${name} subroutine` });
    return true;
  };
  const range = power.range + (power.tradition === "force" ? ch.range ?? 0 : 0);
  const bonus0 = () => (mine && cost ? cost * ch.perPoint!.per : 0);
  const radius = power.radius > 0 ? power.radius + (power.tradition === "force" ? ch.radius ?? 0 : 0) : 0;
  const from = { x: p.x, y: p.y, h: p.h + 1.0 };
  let at = { x: p.x, y: p.y, h: p.h + 1.0 };
  const secs = (s: number) => Math.min(SHOOT.power.longest * 2, s);
  const spend = () => {
    p[key] = (p[key] ?? 0) - cost - extra;
    p.powerCd = sub("quickened", 2) ? 0.2 : SHOOT.power.pause;
    events.push({ type: "power", id: p.id, kind: power.kind, name: power.name, dtype: power.damage ? power.type : undefined, tradition: power.tradition, radius, ...from, tx: at.x, ty: at.y, th: at.h });
    // (a power is a hostile act unless it is on the party itself)
    if (!["heal", "buff", "sense", "cure", "revive"].includes(power.kind)) reveal(sim, p, events);
    return "";
  };
  // ---- On the party itself, or at the aim
  if (power.kind === "heal") {
    if (p.hp >= p.maxHp) return `${power.name}: already unhurt`;
    const die = power.tradition === "tech" && ch.die && p.powerDie ? p.powerDie : 0;
    p.powerDie = die ? 0 : p.powerDie;
    p.hp = Math.min(p.maxHp, p.hp + power.damage + die);
    if (ch.healTemp && power.tradition === "tech" && cost) p.temp = Math.max(p.temp, ch.healTemp * cost);
    return spend();
  }
  if (power.kind === "buff" && power.buff) {
    const b = { ...power.buff, t: secs(power.buff.t) * (power.buff.t < 60 && sub("extended", 1) ? 2 : 1) };
    // (a wristpad that raises a tech shield's bonus)
    if (b.ac && power.tradition === "tech" && ch.guard) b.ac += ch.guard;
    addBuff(p, b);
    if (b.cloak) sim.lastSeen = { x: p.x, y: p.y };
    if (b.fearless) p.stagger = 0;
    events.push({ type: "use", id: p.id, name: power.name, text: describeBuff(b) });
    return spend();
  }
  if (power.kind === "imbue") {
    const jolt = power.tradition === "force" && ch.jolt && (p[key] ?? 0) >= cost + 1 ? ch.jolt : undefined;
    if (jolt) extra += 1;
    p.imbue = { damage: power.damage + (jolt?.damage ?? 0), type: jolt?.type ?? power.type, ...(power.rider?.stagger ? { stagger: power.rider.stagger } : {}), ...(power.rider?.slow ? { slow: true } : {}) };
    events.push({ type: "use", id: p.id, name: power.name, text: `the next ${p.gun ? "shot or blow" : "blow"} +${Math.round(p.imbue.damage)} ${p.imbue.type}` });
    return spend();
  }
  if (power.kind === "sense") {
    addBuff(p, { name: power.name, t: secs(power.seconds || 60), sense: { through: power.radius || 12, ...(power.buff?.sense?.truesight ? { truesight: power.buff.sense.truesight } : {}) } });
    events.push({ type: "use", id: p.id, name: power.name, text: "you sense what moves round you" });
    return spend();
  }
  if (power.kind === "cure") {
    p.poisoned = 0;
    p.burning = 0;
    if (power.buff) addBuff(p, { ...power.buff, t: secs(power.buff.t) });
    return spend();
  }
  if (power.kind === "revive") {
    const down = inReach(sim, p, (u) => u.side === "ally" && u.dead && !u.fled && !u.decoy && !u.droid, Math.max(SHOOT.hand, range));
    if (!down) return `${power.name}: no fallen companion in reach`;
    down.dead = false;
    down.hp = Math.max(1, power.damage);
    down.mode = "engage";
    events.push({ type: "use", id: p.id, name: power.name, text: `${down.name} is back up` });
    return spend();
  }
  if (power.kind === "blink") {
    if (!aim || !place) return `${power.name}: look where to go`;
    const dx = aim.x - p.x, dy = aim.y - p.y, d = Math.hypot(dx, dy) || 1;
    for (let s = Math.min(d, power.distance || range); s >= 1; s -= 0.5) {
      const [x, y] = [p.x + (dx / d) * s, p.y + (dy / d) * s];
      if (!fitsAt(env, Math.floor(x) + 0.5, Math.floor(y) + 0.5) || !sees(env, p, { x, y, h: env.floorAt(x, y) })) continue;
      if (!place(Math.floor(x), Math.floor(y))) continue;
      at = { x, y, h: env.floorAt(x, y) + 1 };
      return spend();
    }
    return `${power.name}: no free ground in sight there`;
  }
  if (power.kind === "zone" || power.kind === "decoy") {
    if (!aim) return `${power.name}: look where to put it`;
    const d = Math.hypot(aim.x - p.x, aim.y - p.y);
    const k = d > range ? range / d : 1;
    at = { x: p.x + (aim.x - p.x) * k, y: p.y + (aim.y - p.y) * k, h: env.floorAt(p.x + (aim.x - p.x) * k, p.y + (aim.y - p.y) * k) + 0.6 };
    if (power.kind === "zone" && power.field) {
      sim.fields.push({ id: sim.seq++, owner: p.id, x: at.x, y: at.y, h: at.h - 0.6, radius: Math.max(1, radius || 4), t: secs(power.seconds || 60), dps: power.field.dps, type: power.field.type, ...(power.field.poison ? { poison: 1 } : {}), ...(power.field.obscure ? { obscure: true } : {}), ...(power.field.slow ? { slow: true } : {}) });
      noise(sim, at.x, at.y, 6, events);
    } else {
      const id = `decoy-${sim.seq++}`;
      const fit = fitsAt(env, at.x, at.y) ? at : { x: p.x, y: p.y, h: p.h };
      sim.units.push(blankUnit({ id, name: `${power.name}`, side: "ally", x: fit.x, y: fit.y, h: env.floorAt(fit.x, fit.y), hp: 1, maxHp: 1, decoy: true, life: Math.min(SHOOT.decoy, power.seconds || SHOOT.decoy), mode: "engage", facing: p.facing }));
      events.push({ type: "decoy", id });
    }
    return spend();
  }
  // ---- A loose piece under the crosshair, for a power that moves objects (its text: the largest and heaviest, how far by size)
  if ((power.kind === "push" || power.kind === "pull") && power.objects && aim) {
    // (the piece under the crosshair, else the one nearest the line of the aim within the power's cone, if no foe is nearer that line)
    const [ax, ay] = dirOf(p.facing);
    const offOf = (x: number, y: number) => Math.acos(clamp(((x - p.x) * ax + (y - p.y) * ay) / (Math.hypot(x - p.x, y - p.y) || 1), -1, 1));
    const reach = (x: number, y: number) => Math.hypot(x - p.x, y - p.y) <= range + 1;
    const near = (sim.props ?? []).filter((o) => !o.gone && reach(o.x + o.w / 2, o.y + o.d / 2) && offOf(o.x + o.w / 2, o.y + o.d / 2) <= SHOOT.power.cone).sort((a, b) => offOf(a.x + a.w / 2, a.y + a.d / 2) - offOf(b.x + b.w / 2, b.y + b.d / 2))[0];
    const foeOff = Math.min(Infinity, ...sim.units.filter((u) => u.side === "foe" && alive(u) && !u.decoy && reach(u.x, u.y)).map((u) => offOf(u.x, u.y)));
    const piece = propAt(sim, aim.x, aim.y, 0.45) ?? (near && offOf(near.x + near.w / 2, near.y + near.d / 2) < foeOff ? near : undefined);
    if (piece && reach(piece.x + piece.w / 2, piece.y + piece.d / 2)) {
      const o = power.objects;
      if (o.maxPounds !== undefined && piece.pounds > o.maxPounds) return `${power.name}: the ${piece.name.toLowerCase()} is too heavy (about ${piece.pounds.toLocaleString()} lb)`;
      const squares = SIZE_ORDER.indexOf(piece.size) <= SIZE_ORDER.indexOf(o.size) ? o.squares[piece.size] ?? 0 : 0;
      if (!squares) return `${power.name}: the ${piece.name.toLowerCase()} is too big (${piece.size.toLowerCase()})`;
      if (!env.shove) return `${power.name}: it will not move here`;
      const [cx, cy] = [piece.x + piece.w / 2, piece.y + piece.d / 2];
      const way = power.kind === "pull" || (o.choice && p.aimHeld) ? -1 : 1;
      const len = Math.hypot(cx - p.x, cy - p.y) || 1;
      const body = (x: number, y: number) => sim.units.some((u) => alive(u) && !u.decoy && u.side !== "player" && Math.floor(u.x) === x && Math.floor(u.y) === y);
      const moved = env.shove(piece.id, { x: ((cx - p.x) / len) * way, y: ((cy - p.y) / len) * way }, Math.max(1, Math.round(squares)), body);
      if (!moved || (!moved.squares && !moved.struck)) return `${power.name}: the ${piece.name.toLowerCase()} will not go that way`;
      piece.x = moved.x;
      piece.y = moved.y;
      at = { x: piece.x + piece.w / 2, y: piece.y + piece.d / 2, h: env.floorAt(piece.x, piece.y) + 0.5 };
      events.push({ type: "prop", id: piece.id, x: piece.x, y: piece.y });
      // (what it comes up against: a body there, and the piece itself, both take the text's damage)
      if (moved.struck && power.strike > 0) {
        const struck = moved.struck;
        for (const u of sim.units) if (alive(u) && !u.decoy && u.side !== "player" && Math.floor(u.x) === struck.x && Math.floor(u.y) === struck.y) {
          hurt(sim, u, power.strike + bonus0(), power.type, p, events, { x: u.x, y: u.y, h: u.h + 0.8 });
          u.stagger = Math.max(u.stagger, 0.6);
        }
        hurtProp(sim, piece, power.strike, env, events, p.id);
      }
      noise(sim, at.x, at.y, 8, events);
      return spend();
    }
  }
  // ---- On foes: the nearest the line of the aim, within reach and the cone, in sight (a distant subroutine doubles the reach)
  const [fx, fy] = dirOf(p.facing);
  const fits = (u: Unit) => u.side === "foe" && alive(u) && u.mode !== "gone" && !u.decoy && (!power.droids || !!u.droid) && (!power.people || (!u.droid && !u.natural)) && (power.maxHp === undefined || u.hp <= power.maxHp);
  const candidates = (reach: number) => sim.units.filter((u) => {
    if (!fits(u)) return false;
    const d = dist(p, u);
    if (d > reach + 0.8) return false;
    const off = Math.acos(clamp(((u.x - p.x) * fx + (u.y - p.y) * fy) / (d || 1), -1, 1));
    return off <= SHOOT.power.cone * (power.hits || (power.targets ?? 1) > 1 ? 1.8 : 1) && sees(env, { x: p.x, y: p.y, h: p.h }, { x: u.x, y: u.y, h: u.h });
  }).sort((a, b) => {
    const off = (u: Unit) => Math.acos(clamp(((u.x - p.x) * fx + (u.y - p.y) * fy) / (dist(p, u) || 1), -1, 1));
    return off(a) * 6 + dist(p, a) * 0.1 - (off(b) * 6 + dist(p, b) * 0.1);
  });
  let list = candidates(range);
  if (!list.length && candidates(range * 2).length && sub("distant", 1)) list = candidates(range * 2);
  if (!list.length) return `${power.name}: nothing in its reach`;
  const target = list[0];
  at = { x: target.x, y: target.y, h: target.h + SHOOT.height * 0.6 };
  const many = Math.max(power.targets ?? 1, power.hits ?? 1);
  let chosen = many > 1 ? list.slice(0, many) : [target];
  if (chosen.length === 1 && !radius && list[1] && sub("twinned", Math.max(1, power.level ?? 1))) chosen = list.slice(0, 2);
  const improved = power.kind === "damage" && sub("improved", 1) ? 1.15 : 1;
  const heighten = ["stun", "fear", "blind", "slow", "restrain", "mind"].includes(power.kind) && sub("heightened", 3) ? 1.5 : 1;
  const bonus = (mine && cost ? cost * ch.perPoint!.per : 0) + (power.tradition === "tech" && ch.die && p.powerDie ? p.powerDie : 0);
  if (power.tradition === "tech" && ch.die && p.powerDie && power.kind === "damage") p.powerDie = 0;
  const hold = (s: number) => Math.min(SHOOT.power.longest * heighten, s * heighten);
  // Each one taken: those chosen, and those round the first within the radius
  const taken = new Set<Unit>(chosen);
  if (radius) for (const u of sim.units) if (fits(u) && dist(u, target) <= radius) taken.add(u);
  let landed = 0;
  for (const u of taken) {
    if (u.mode === "idle" && power.kind !== "mind") alertFoe(sim, u, events);
    const hitAt = { x: u.x, y: u.y, h: u.h + SHOOT.height * 0.6 };
    const share = power.hits ? Math.max(1, Math.round(power.hits / chosen.length)) : 1;
    if (power.kind === "damage") {
      hurt(sim, u, (power.damage * (power.hits ? share : 1) + bonus) * improved, power.type, p, events, hitAt);
      u.stagger = Math.max(u.stagger, 0.3);
      if (FORCEFUL.test(power.type)) nudge(u, u.x - p.x, u.y - p.y, SHOOT.balance.power);
      if (ch.coldSlows && power.tradition === "tech" && power.type === "cold") { u.slowed = Math.max(u.slowed ?? 0, 6); u.slowBy = SHOOT.slowLevel; }
    } else if (power.kind === "stun") u.stagger = Math.max(u.stagger, hold(power.seconds));
    else if (power.kind === "blind") u.blind = Math.max(u.blind, hold(power.seconds));
    else if (power.kind === "fear") {
      // (the brave do not run: they are shaken for a moment)
      if (u.brave || u.leader) u.stagger = Math.max(u.stagger, Math.min(2, power.seconds));
      else { u.mode = "flee"; u.flee = hold(power.seconds); u.scared = true; }
    } else if (power.kind === "push" || power.kind === "pull") {
      if (u.anchored) continue;
      const way = power.kind === "push" ? 1 : -1;
      const d = dist(p, u) || 1;
      const s = Math.max(0.15, (power.distance + (power.tradition === "force" ? ch.push ?? 0 : 0)) / SHOOT.power.knock);
      u.knock = { vx: ((u.x - p.x) / d) * SHOOT.power.knock * way, vy: ((u.y - p.y) / d) * SHOOT.power.knock * way, t: s, strike: power.strike + bonus, type: power.type, far: s * SHOOT.power.knock };
      u.stagger = Math.max(u.stagger, s + 0.2);
    } else if (power.kind === "mark") {
      u.mark = { t: secs(power.seconds || 60), damage: power.damage, type: power.type === "force" && !power.damage ? undefined : power.type, edge: !power.damage };
      events.push({ type: "status", id: u.id, text: "marked" });
    } else if (power.kind === "slow") {
      u.slowed = Math.max(u.slowed ?? 0, hold(power.seconds || 6));
      u.slowBy = Math.max(u.slowBy ?? 0, SHOOT.slowLevel);
      if (power.ac) u.acDown = Math.max(u.acDown ?? 0, power.ac);
      events.push({ type: "status", id: u.id, text: "slowed" });
    } else if (power.kind === "restrain") {
      if (u.huge) continue;
      u.held = Math.max(u.held ?? 0, hold(power.seconds || 6));
      events.push({ type: "status", id: u.id, text: "held" });
    } else if (power.kind === "mind") {
      // (unaware, it stays so; aware, it stops fighting a while, unless the power works only on those not hostile yet)
      if (u.mode === "idle") { u.oblivious = Math.max(u.oblivious ?? 0, hold(power.seconds || 60)); events.push({ type: "status", id: u.id, text: "unaware" }); }
      else if (!power.buff?.breaks) { u.charmed = Math.max(u.charmed ?? 0, hold(Math.min(power.seconds || 12, 12))); u.aiming = 0; events.push({ type: "status", id: u.id, text: "charmed" }); }
      else continue;
    } else if (power.kind === "kill") {
      u.hp = 0;
      u.dead = true;
      events.push({ type: "down", id: u.id, by: p.id });
      if (u.leader) breakGang(sim, u, events);
    } else if (power.kind === "disarm") {
      if (u.huge || !u.gun || u.natural) continue;
      u.gun = undefined;
      u.disarmed = true;
      u.blade = { name: "Fists", damage: 2.5, type: "kinetic", saber: false, bare: true };
      u.aiming = 0;
      events.push({ type: "status", id: u.id, text: "disarmed" });
    } else if (power.kind === "turn") {
      if (!u.droid) continue;
      u.side = "ally";
      u.turned = hold(power.seconds || 12);
      u.aiming = 0;
      u.mode = "engage";
      events.push({ type: "status", id: u.id, text: "turned" });
    } else if (power.kind === "throw") {
      // The blade thrown at the foe and back to the hand (a moment without it): its own dice (a Force-thrown lightweapon's crystal adds its own)
      const dmg = power.damage + (p.blade ? (ch.levitate ?? 0) * (p.blade.damage / 2) : 0) + bonus;
      launch(sim, p, { damage: dmg, type: p.blade?.type ?? power.type, long: range * 1.5, blade: true, plain: true }, from, hitAt, 0.02, events, SHOOT.thrown);
      p.swing = Math.max(p.swing, 0.5);
    } else if (power.kind === "dash") {
      // Across the floor to the foe and a blow, the power's extra dice in it, a shove down after (a saber strike)
      if (place && dist(p, u) > 1.5) {
        const d = dist(p, u);
        const s = Math.min(d - 1, SHOOT.dash);
        const [x, y] = [p.x + ((u.x - p.x) / d) * s, p.y + ((u.y - p.y) / d) * s];
        if (fitsAt(env, Math.floor(x) + 0.5, Math.floor(y) + 0.5)) place(Math.floor(x), Math.floor(y));
      }
      p.facing = Math.atan2(u.x - p.x, u.y - p.y);
      p.imbue = { damage: power.damage + bonus, type: p.blade?.type ?? power.type, stagger: power.rider?.stagger ?? 1 };
      if (p.blade) {
        p.swing = 0;
        swingPlayer(sim, events);
      }
      landed++;
      break;
    }
    landed++;
  }
  if (!landed) return `${power.name}: it takes no hold on that`;
  // (a wristpad's d12: a tech power that took hold keeps one for the next)
  if (ch.die && power.tradition === "tech" && power.kind !== "damage") p.powerDie = 6.5;
  return spend();
}
// A buff's line on the screen
function describeBuff(b: Buff): string {
  return [b.temp && `${Math.round(b.temp)} temporary hit points`, b.ac && `+${b.ac} AC`, b.resist?.length && `resists ${b.resist.join(", ")}`, b.immune && "immune to damage", b.speed && `${Math.round(b.speed * 100)}% faster`, b.cloak && "unseen", b.empower && `+${Math.round(b.empower.damage)} ${b.empower.type} a hit`, b.images && `${b.images} duplicates`, b.aim && "a steadier aim", b.react && "ready", b.endure && "will not fall", b.regen && "healing", b.orbit && "a blade spinning round you", b.retort && `${Math.round(b.retort.damage)} ${b.retort.type} back at whoever strikes`].filter(Boolean).join(", ") || "on";
}

// A swing of the party's blade; chained within a second of the last it hits harder (the combo)
export function swingPlayer(sim: Sim, events: Event[]): boolean {
  const p = playerOf(sim);
  if (!p.blade || p.dead || p.swing > 0 || p.stagger > 0) return false;
  p.combo = p.chain > 0 ? Math.min(SHOOT.saber.comboMax, p.combo + 1) : 0;
  p.swing = SHOOT.saber.swing;
  p.chain = SHOOT.saber.chain + SHOOT.saber.swing;
  p.blocking = false;
  reveal(sim, p, events);
  events.push({ type: "swing", id: p.id });
  return true;
}
// Throws a grenade from the hand to the point aimed at (`up`: the highest above the hand it can be put)
export function throwGrenade(sim: Sim, kind: GrenadeKind, from: { x: number; y: number; h: number }, to: { x: number; y: number; h: number }): void {
  const p = playerOf(sim);
  const g = SHOOT.grenade;
  // (it comes down where the crosshair is, at the feet of whoever is under it, or as far that way as an arm reaches: the same arc a foe's has, see lob)
  const under = sim.units.find((u) => u !== p && alive(u) && Math.hypot(u.x - to.x, u.y - to.y) < SHOOT.radius + 0.3 && to.h >= u.h && to.h <= u.h + heightOf(u) + 0.3);
  const far = Math.hypot(to.x - from.x, to.y - from.y) || 0.01;
  const flat = Math.min(far, g.reach);
  const speed = clamp(flat / 0.7, 0.5, g.speed);
  const t = flat / speed;
  const rise = clamp(((under?.h ?? to.h) - from.h) * (flat / far), -20, g.up);
  sim.grenades.push({ id: sim.seq++, owner: p.id, side: "player", x: from.x, y: from.y, h: from.h, vx: ((to.x - from.x) / far) * speed, vy: ((to.y - from.y) / far) * speed, vh: (rise + 0.5 * g.gravity * t * t) / t, fuse: t + g.fuse, kind, bounces: 0 });
}

// ---- The party's gear ------------------------------------------------------------------------------------------------------------------
// The body in front of the party within a hand's reach that `ok` accepts (the nearest to the line of its look)
function inReach(sim: Sim, p: Unit, ok: (u: Unit) => boolean, reach: number = SHOOT.hand): Unit | undefined {
  const [fx, fy] = dirOf(p.facing);
  let best: Unit | undefined;
  let score = Infinity;
  for (const u of sim.units) {
    if (u === p || !ok(u)) continue;
    const d = dist(p, u);
    if (d > reach + SHOOT.radius || Math.abs(u.h - p.h) > 1.2) continue;
    const off = d < 0.3 ? 0 : Math.acos(clamp(((u.x - p.x) * fx + (u.y - p.y) * fy) / d, -1, 1));
    if (off > 1.2) continue;
    if (off + d * 0.2 < score) [best, score] = [u, off + d * 0.2];
  }
  return best;
}
// The party uses an item (house rules after each item's text: a moment in the hand, no save or roll). Returns "" when it was used (the scene
// then takes one from the pack), KEPT when it was used and is not used up (a detonator, a jammer switched on), else why not. `aim` is the point
// under the crosshair; `place` moves the party (the teleporter).
export const KEPT = "kept";
export function applyGear(sim: Sim, gear: FightGear, env: Env, events: Event[], aim?: { x: number; y: number; h: number } | null, place?: (x: number, y: number) => boolean): string {
  const p = playerOf(sim);
  if (p.dead || p.stagger > 0) return "Cannot use anything now";
  if (gear.count <= 0) return `No ${gear.name} left`;
  const a = gear.act;
  const said = (text: string) => events.push({ type: "use", id: p.id, name: gear.name, text });
  const busy = () => { p.fire = Math.max(p.fire, SHOOT.use); p.blocking = false; };
  const front = () => {
    const [fx, fy] = dirOf(p.facing);
    return { x: p.x + fx * 0.6, y: p.y + fy * 0.6, h: p.h + 1.0 };
  };
  if (a.act === "heal") {
    // A companion in front who is hurt and of the kind it is for (a medpac for flesh, a repair kit for a droid), else the party
    const ally = inReach(sim, p, (u) => u.side === "ally" && alive(u) && u.hp < u.maxHp && !!u.droid === !!a.droid);
    if (ally) {
      const was = ally.hp;
      ally.hp = Math.min(ally.maxHp, ally.hp + a.amount);
      said(`${ally.name} +${Math.round(ally.hp - was)}`);
    } else {
      if (a.droid) return "A repair kit is for a droid: stand by a hurt droid of yours";
      if (p.hp >= p.maxHp) return "You are not hurt";
      const was = p.hp;
      p.hp = Math.min(p.maxHp, p.hp + a.amount);
      said(`+${Math.round(p.hp - was)}`);
    }
  } else if (a.act === "revive") {
    const down = inReach(sim, p, (u) => u.side === "ally" && u.dead && !u.fled && !!u.droid === a.droid);
    if (!down) return a.droid ? "Stand by a droid of yours that is down" : "Stand by a companion who has fallen";
    down.dead = false;
    down.hp = 1;
    down.mode = "engage";
    said(`${down.name} is back up`);
  } else if (a.act === "cure") {
    // (no poison in the body: it guards against poison for the rest of the fight, the book's "advantage against poison")
    const was = p.poisoned > 0;
    p.poisoned = 0;
    if (!was) p.condImmune = [...(p.condImmune ?? []), "poisoned"];
    said(was ? "the poison is neutralized" : "guarded against poison");
  } else if (a.act === "stim") {
    p.temp = Math.max(p.temp, a.temp);
    p.high = { t: a.seconds, temp: a.temp, every: a.every ?? 6 };
    said(a.temp ? `${a.temp} temporary hit points` : "a high");
  } else if (a.act === "boost") {
    p.temp = Math.max(p.temp, a.temp);
    p.ac += a.ac;
    if (a.damage) { if (p.gun) p.gun.damage += a.damage; if (p.blade) p.blade.damage += a.damage; }
    said([a.temp && `${a.temp} temporary hit points`, a.ac && `+${a.ac} AC`, a.damage && `+${a.damage} damage`].filter(Boolean).join(", "));
  } else if (a.act === "coat") {
    if (!p.blade) return "Poison goes on a blade";
    p.venom = a.damage;
    said("on the blade, for the next blow");
  } else if (a.act === "throw") {
    if (!aim) return "Look where to throw it";
    const from = front();
    throwGrenade(sim, a.blast, from, aim);
  } else if (a.act === "set") {
    // A mine arms in a moment and goes off for the first of the other side near it; a charge, set facing the way the party looks, goes off on
    // its timer, or on the remote detonator when the party carries one (paired)
    const paired = !!a.pairs && sim.mines.filter((m) => m.paired).length < a.pairs;
    sim.mines.push({ id: sim.seq++, owner: p.id, side: "player", x: p.x, y: p.y, h: env.floorAt(p.x, p.y), facing: p.facing, kind: a.blast, arm: SHOOT.mine.arm, ...(a.mine ? {} : { timer: SHOOT.mine.timer }), paired, name: gear.name });
    said(a.mine ? (paired ? "set, paired with the detonator" : "set: it arms in a moment") : paired ? "set, paired with the detonator" : `set: ${SHOOT.mine.timer} seconds`);
  } else if (a.act === "detonate") {
    const near = sim.mines.filter((m) => m.paired && m.side === "player" && Math.hypot(m.x - p.x, m.y - p.y) <= a.range);
    if (!near.length) return sim.mines.some((m) => m.paired) ? "The paired charges are out of the detonator's reach" : "Nothing paired is set";
    for (const m of near) blow(sim, { x: m.x, y: m.y, h: m.h + 0.2 }, m.kind, m.owner, env, events, m.facing);
    sim.mines = sim.mines.filter((m) => !near.includes(m));
    said(`${near.length} set off`);
    // (the detonator is not used up)
    return KEPT;
  } else if (a.act === "blink") {
    if (!aim || !place) return "Look where to step to";
    const dx = aim.x - p.x, dy = aim.y - p.y, d = Math.hypot(dx, dy) || 1;
    const go = Math.min(d, a.range);
    // (to a free square in sight within its reach, the farthest along the aim)
    for (let s = go; s >= 1; s -= 0.5) {
      const [x, y] = [p.x + (dx / d) * s, p.y + (dy / d) * s];
      if (!fitsAt(env, Math.floor(x) + 0.5, Math.floor(y) + 0.5) || !sees(env, p, { x, y, h: env.floorAt(x, y) })) continue;
      if (!place(Math.floor(x), Math.floor(y))) continue;
      said("through the portal");
      busy();
      return "";
    }
    return "No free ground in sight there";
  } else if (a.act === "spray") {
    // A cone of mist: fires in it put out (and the party's own), those in it blinded a moment, once each (the book's save makes them immune)
    const [fx, fy] = dirOf(p.facing);
    const inCone = (x: number, y: number) => {
      const d = Math.hypot(x - p.x, y - p.y);
      return d <= a.range + 0.5 && (d < 0.5 || Math.acos(clamp(((x - p.x) * fx + (y - p.y) * fy) / d, -1, 1)) <= 0.5);
    };
    const before = sim.fields.length;
    sim.fields = sim.fields.filter((f) => !(f.type === "fire" && inCone(f.x, f.y)));
    p.burning = 0;
    let blinded = 0;
    for (const u of sim.units) {
      if (!alive(u) || u === p) continue;
      if (inCone(u.x, u.y)) {
        u.burning = 0;
        if (u.side === "foe" && !u.condImmune?.includes("mist")) { afflict(sim, u, { blinds: true }, events); u.blind = Math.min(u.blind, a.blind); u.condImmune = [...(u.condImmune ?? []), "mist"]; blinded++; }
      }
    }
    said([before > sim.fields.length && "the fire is out", blinded && `${blinded} blinded`].filter(Boolean).join(", ") || "a cloud of mist");
  } else if (a.act === "edge") {
    if (!p.blade || p.blade.saber !== a.saber) return a.saber ? "A collimator is for a lightweapon" : "A calibrator is for a vibroweapon";
    p.blade.damage += a.damage;
    said(`+${a.damage} damage on the ${p.blade.name.toLowerCase()}`);
  } else if (a.act === "bind") {
    // Only one beaten down will hold still for it (the book's hostile save, with advantage): at a quarter of its hit points, stunned,
    // blinded or running
    const foe = inReach(sim, p, (u) => u.side === "foe" && alive(u) && !!u.droid === a.droid && (a.droid || u.small !== false));
    if (!foe) return a.droid ? "Stand by a hostile droid" : "Stand by a foe small enough to bind";
    if (!(foe.hp <= foe.maxHp * 0.25 || foe.stagger > 0.3 || foe.blind > 0 || foe.mode === "flee")) return `${foe.name} is still too strong: beat it down first`;
    foe.bound = true;
    foe.mode = "gone";
    foe.aiming = 0;
    events.push({ type: "down", id: foe.id, by: p.id });
    said(a.droid ? `${foe.name} powers down under the bolt` : `${foe.name} is bound`);
  } else if (a.act === "jam") {
    if (sim.jammed) return "The jammer is on";
    sim.jammed = true;
    said(sim.backupAt !== undefined ? "on (the call already went out)" : "on: no call for help gets out");
    return KEPT;
  } else if (a.act === "rocket") {
    if (!aim) return "Look where to fire it";
    const from = front();
    const g = { damage: a.damage, type: "kinetic", long: 80, burst: a.blast };
    launch(sim, p, g, from, aim, Math.max(SHOOT.spread.base, sim.spread), events);
  } else if (a.act === "snare") {
    // A net or bolas: thrown flat to the aim, it holds the first foe it comes to (2026-11-03)
    if (!aim) return "Look where to throw it";
    const from = front();
    const flat = Math.hypot(aim.x - from.x, aim.y - from.y) || 1;
    const speed = 13;
    const t = flat / speed;
    sim.grenades.push({ id: sim.seq++, owner: p.id, side: "player", ...from, vx: ((aim.x - from.x) / flat) * speed, vy: ((aim.y - from.y) / flat) * speed, vh: (aim.h - from.h + 0.5 * SHOOT.grenade.gravity * t * t) / t, fuse: t + 1, kind: { name: gear.name, radius: 0.9, damage: 0, type: "kinetic", blinds: false }, bounces: 0, impact: true, snare: a.dc });
  } else if (a.act === "harpoon") {
    if (!aim) return "Look where to fire it";
    const from = front();
    launch(sim, p, { damage: a.damage, type: "kinetic", long: Math.min(a.range, a.cable), plain: true, harpoon: true }, from, aim, SHOOT.spread.base, events, 20);
    // (reeled back in: not used up)
    reveal(sim, p, events);
    busy();
    return KEPT;
  } else if (a.act === "overload") {
    // The shield overloaded: those of Large size or smaller within reach shoved back and knocked down
    let n = 0;
    for (const u of sim.units) {
      if (u.side !== "foe" || !alive(u) || u.huge || u.decoy || dist(u, p) > a.reach + SHOOT.radius * 2) continue;
      shove(u, p, 1, true);
      n++;
    }
    events.push({ type: "explode", x: p.x, y: p.y, h: p.h + 0.8, radius: a.reach });
    said(n ? `${n} thrown back` : "nothing near enough");
  } else if (a.act === "amplify") {
    // The shield projected round those within 5 ft.: its bonus to their AC until the next turn (six seconds)
    const near = sim.units.filter((u) => (u.side === "ally" || u === p) && alive(u) && !u.decoy && dist(u, p) <= 1.5);
    for (const u of near) addBuff(u, { name: gear.name, t: 6, ac: a.ac });
    said(`+${a.ac} AC to ${near.length > 1 ? `you and ${near.length - 1} more` : "you"}`);
  } else if (a.act === "cloak") {
    p.cloaked = !p.cloaked;
    if (p.cloaked) sim.lastSeen = { x: p.x, y: p.y };
    said(p.cloaked ? "the field is on: you are unseen" : "the field is off");
    return KEPT;
  } else if (a.act === "anchor") {
    p.anchored = !p.anchored;
    said(p.anchored ? "anchored: nothing moves you, and you move slowly" : "free to move");
    return KEPT;
  } else if (a.act === "hidden") {
    if (!aim) return "Look where to fire it";
    launch(sim, p, { damage: a.damage, type: a.type, long: a.range, plain: true }, front(), aim, SHOOT.spread.base, events);
    said("revealed and fired");
  } else if (a.act === "cast") {
    // (an item that casts at will is not used up; one with charges or uses a rest is spent one)
    const why = castPower(sim, -1, env, events, aim, place, a.power);
    return why || (gear.rest ? "" : KEPT);
  } else if (a.act === "leap") {
    if (!aim || !place) return "Look where to leap to";
    const dx = aim.x - p.x, dy = aim.y - p.y, d = Math.hypot(dx, dy) || 1;
    for (let s = Math.min(d, a.range); s >= 1; s -= 0.5) {
      const [x, y] = [p.x + (dx / d) * s, p.y + (dy / d) * s];
      if (!fitsAt(env, Math.floor(x) + 0.5, Math.floor(y) + 0.5) || !sees(env, p, { x, y, h: env.floorAt(x, y) }) || !place(Math.floor(x), Math.floor(y))) continue;
      said("a burst of the boosters");
      return "";
    }
    return "No ground in sight to leap to";
  } else if (a.act === "eye") {
    if (!aim) return "Look where to send it";
    const d = Math.hypot(aim.x - p.x, aim.y - p.y);
    const k = d > a.range ? a.range / d : 1;
    sim.eye = { x: p.x + (aim.x - p.x) * k, y: p.y + (aim.y - p.y) * k, h: env.floorAt(p.x + (aim.x - p.x) * k, p.y + (aim.y - p.y) * k), t: 60 };
    said("the eye scuttles off: you see what it sees");
    return KEPT;
  } else if (a.act === "light") {
    sim.lit = !sim.lit;
    said(sim.lit ? "the light is on (it shows you the way, and you to them)" : "the light is off");
    return KEPT;
  } else if (a.act === "rally") {
    if (p.hp >= p.maxHp && !a.temp) return `${gear.name}: already unhurt`;
    const was = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + a.hp);
    p.temp = Math.max(p.temp, a.temp);
    said([p.hp > was && `+${Math.round(p.hp - was)}`, a.temp && `${Math.round(a.temp)} temporary hit points`].filter(Boolean).join(", "));
  } else if (a.act === "stance") {
    if (p.buffs?.some((b) => b.name === gear.name)) return `${gear.name}: already on`;
    addBuff(p, { name: gear.name, t: a.seconds, ...(a.melee ? { melee: a.melee } : {}), ...(a.resist.length ? { resist: a.resist } : {}) });
    said(describeBuff({ name: gear.name, t: a.seconds, resist: a.resist }) + (a.melee ? `, +${a.melee} a blow` : ""));
    return "";
  } else if (a.act === "surge") {
    addBuff(p, { name: gear.name, t: a.seconds, quick: 0.5, speed: 0.25 });
    p.fire = 0;
    p.powerCd = 0;
    said("a burst of speed: shots come quicker");
    return "";
  } else if (a.act === "wave") {
    let n = 0;
    for (const u of sim.units) {
      if (u.side !== "foe" || !alive(u) || u.decoy || dist(p, u) > a.range + SHOOT.radius || !sees(env, p, u)) continue;
      if (a.damage > 0) hurt(sim, u, a.damage, a.type, p, events, { x: u.x, y: u.y, h: u.h + SHOOT.height * 0.6 });
      if (a.afflict) afflict(sim, u, a.afflict, events);
      n++;
    }
    if (!n) return `${gear.name}: no foe near enough`;
    events.push({ type: "power", id: p.id, kind: "damage", name: gear.name, x: p.x, y: p.y, h: p.h + 1, tx: p.x, ty: p.y, th: p.h + 1 });
    reveal(sim, p, events);
  } else if (a.act === "strike") {
    p.imbue = { damage: a.damage, type: a.type ?? (p.gun && !p.blade ? p.gun.type : p.blade?.type ?? "kinetic"), ...(a.afflict ? { afflict: a.afflict } : {}), name: gear.name };
    said(`the next hit${a.damage ? ` +${Math.round(a.damage)}` : ""}`);
    return "";
  }
  if (a.act === "throw" || a.act === "rocket" || a.act === "snare" || a.act === "hidden" || a.act === "overload") reveal(sim, p, events);
  busy();
  return "";
}
// A net or bolas comes down: the foe nearest where it lands, if Large or smaller, is held until it frees itself (each six seconds it tries: its
// bonus against the DC; held for as long as that takes on average, at most SHOOT.held.longest: house rule)
function snareAt(sim: Sim, g: Grenade, events: Event[]) {
  const u = sim.units.filter((o) => o.side !== g.side && o.side !== "player" && o.side !== "ally" && alive(o) && !o.decoy && Math.hypot(o.x - g.x, o.y - g.y) <= 1).sort((a, b) => Math.hypot(a.x - g.x, a.y - g.y) - Math.hypot(b.x - g.x, b.y - g.y))[0];
  if (!u) return void events.push({ type: "impact", x: g.x, y: g.y, h: g.h });
  if (u.huge) return void events.push({ type: "status", id: u.id, text: "too big to hold" });
  const p = clamp((21 - (g.snare ?? 15) + u.bonus) / 20, 0.05, 0.95);
  u.held = Math.max(u.held ?? 0, Math.min(SHOOT.held.longest, 6 / p));
  u.aiming = 0;
  events.push({ type: "status", id: u.id, text: "netted" });
}

// ---- A frame -------------------------------------------------------------------------------------------------------------------------
// `player` is where the party is and where it looks (the scene moves it). Returns what happened.
export function step(sim: Sim, dt: number, env: Env, player: Pose): Event[] {
  const events: Event[] = [];
  sim.time += dt;
  const p = playerOf(sim);
  // (each member of the party stands where their own screen has them: `player` for the first, `sim.poses` for the others in a shared fight)
  for (const m of playersOf(sim)) {
    const pose = sim.poses?.[m.id] ?? (m === p ? player : undefined);
    if (!m.dead && pose) { m.x = pose.x; m.y = pose.y; m.h = pose.h; m.facing = pose.facing; }
    if (m.spreadNow !== undefined) m.spreadNow = Math.max(SHOOT.spread.base, m.spreadNow - SHOOT.spread.settle * dt * 2);
    // the gun comes up to the shoulder (and goes down when the party reloads, is hurt or put down: it cannot be aimed then)
    const up = !!m.aimHeld && !!m.gun && !m.dead && m.reloading <= 0 && m.stagger <= 0 && !m.blocking;
    m.ads = clamp((m.ads ?? 0) + ((up ? 1 : -2) * dt) / SHOOT.ads.time, 0, 1);
  }
  sim.spread = Math.max(SHOOT.spread.base, sim.spread - SHOOT.spread.settle * dt * 2);
  // timers
  for (const u of sim.units) {
    for (const k of ["fire", "strafe", "blind", "stagger", "swing", "reloading", "focusLock", "wait", "burst"] as const) u[k] = Math.max(0, u[k] - dt);
    u.chain = Math.max(0, u.chain - dt);
    if (u.chain === 0 && u.swing === 0) u.combo = 0;
    if (u.knack?.extra) u.knack.extra.t = Math.max(0, u.knack.extra.t - dt);
    if (u.knack?.react) u.knack.react.t = Math.max(0, u.knack.react.t - dt);
  }
  for (const m of playersOf(sim)) {
    stepSaddle(sim, m, events);
    // The party's reload completes; its focus comes back when the saber is down
    if (!m.dead && !m.blocking && m.focusLock === 0) m.focus = Math.min(SHOOT.focus.max, m.focus + SHOOT.focus.regen * dt);
    finishReload(m);
    // The party's swing lands
    if (m.swing > 0 && !m.landed && m.swing <= SHOOT.saber.swing - SHOOT.saber.lands) {
      m.landed = true;
      landSwing(sim, m, events, env);
    }
    if (m.swing === 0) m.landed = false;
    m.powerCd = Math.max(0, (m.powerCd ?? 0) - dt);
  }
  // Something pushed or pulled flies until its time is up, or a wall stops it (and hurts it, if the power said so)
  for (const u of sim.units) {
    if (!u.knock || !alive(u)) continue;
    const k = u.knock;
    const h = Math.min(dt, k.t);
    if (!walk(u, k.vx * h, k.vy * h, env)) {
      if (k.strike > 0) hurt(sim, u, k.strike, k.type, k.by ? sim.units.find((o) => o.id === k.by) : p, events, { x: u.x, y: u.y, h: u.h + SHOOT.height * 0.6 });
      landFlight(u, k, true, events);
    } else {
      k.t -= h;
      if (k.t <= 1e-6) landFlight(u, k, false, events);
    }
  }
  for (const u of sim.units) if (alive(u) && !u.knock) stepBalance(u, dt, env, events);
  // (every half second each unit is made sure it is not standing in a wall)
  for (const u of sim.units) {
    if (u.side === "player" || !alive(u) || u.mode === "gone") continue;
    u.stuckT -= dt;
    if (u.stuckT <= 0) {
      u.stuckT = 0.5;
      unstick(u, env);
    }
  }
  stepStates(sim, dt, events);
  for (const u of sim.units) if (u.side !== "player" && alive(u)) think(sim, u, dt, env, events);
  stepBolts(sim, dt, env, events);
  stepGrenades(sim, dt, env, events);
  stepMines(sim, dt, env, events);
  stepBackup(sim, env, events);
  // The ones who ran are gone when their time is up
  // (one run off in fear comes back when it is over: SHOOT.flee)
  for (const u of sim.units) {
    if (u.mode !== "flee" || (u.flee -= dt) > 0 || u.dead) continue;
    if (u.scared) {
      Object.assign(u, { mode: "engage", scared: false, fleeTo: undefined, path: undefined, wait: between(sim, SHOOT.react) });
      events.push({ type: "status", id: u.id, text: "comes back" });
    } else { u.mode = "gone"; u.fled = true; }
  }
  return events;
}
// Damage that comes a little every frame (fire, gas) is added up and dealt in whole points (a blow is at least 1, which a frame's share is not)
function seep(sim: Sim, u: Unit, amount: number, type: string, by: Unit | undefined, events: Event[]) {
  const dot = (u.dot ??= {});
  dot[type] = (dot[type] ?? 0) + amount;
  if (dot[type] < 1) return;
  const whole = Math.floor(dot[type]);
  dot[type] -= whole;
  hurt(sim, u, whole, type, by, events, { x: u.x, y: u.y, h: u.h + 0.8 });
}
// What wears off or keeps hurting: poison, fire (and the ground that burns), a substance's high, a stat block's regeneration
function stepStates(sim: Sim, dt: number, events: Event[]) {
  for (const f of sim.fields) f.t -= dt;
  sim.fields = sim.fields.filter((f) => f.t > 0);
  for (const u of sim.units) {
    if (!alive(u)) continue;
    u.poisoned = Math.max(0, u.poisoned - dt);
    if (u.using !== undefined) u.using = Math.max(0, u.using - dt);
    for (const b of u.kit?.blasts ?? []) b.cd = Math.max(0, b.cd - dt);
    if (u.castT) u.castT = Math.max(0, u.castT - dt);
    // Standing in fire or gas: it hurts every second, a fire keeps burning a moment after, a gas poisons
    for (const f of sim.fields) {
      if (Math.hypot(u.x - f.x, u.y - f.y) > f.radius || u.h > f.h + 1.2) continue;
      if (f.type === "fire") { u.burning = Math.max(u.burning, SHOOT.burnAfter); u.burnDps = Math.max(u.burnDps ?? 0, f.dps); }
      else seep(sim, u, f.dps * dt, f.type, sim.units.find((o) => o.id === f.owner), events);
      if (f.poison && !u.condImmune?.some((c) => /poison/i.test(c))) u.poisoned = Math.max(u.poisoned, 1);
    }
    if (u.burning > 0) {
      u.burning = Math.max(0, u.burning - dt);
      seep(sim, u, (u.burnDps ?? SHOOT.burnDps) * dt, "fire", undefined, events);
      if (u.burning === 0) u.burnDps = 0;
    }
    if (u.high) {
      u.high.t -= dt;
      u.high.every -= dt;
      if (u.high.t <= 0) u.high = undefined;
      else if (u.high.every <= 0) { u.high.every = 6; u.temp = Math.max(u.temp, u.high.temp); }
    }
    if (u.regen && u.hp > 0 && u.hp < u.maxHp && u.burning === 0) {
      u.regenT = (u.regenT ?? 6) - dt;
      if (u.regenT <= 0) { u.regenT = 6; u.hp = Math.min(u.maxHp, u.hp + u.regen); }
    }
    // (2026-11-03) What wears off: held, slowed, charmed, unaware, turned (a droid comes back to its own side), a mark, a buff, the moment a
    // shot gave the cloaked away; a hologram's time
    for (const k of ["held", "slowed", "charmed", "oblivious", "shown"] as const) if (u[k]) u[k] = Math.max(0, u[k]! - dt);
    if (u.slowed === 0) u.slowBy = 0;
    if (u.turned) {
      u.turned = Math.max(0, u.turned - dt);
      if (u.turned === 0) { u.side = "foe"; events.push({ type: "status", id: u.id, text: "comes back to itself" }); }
    }
    if (u.mark && (u.mark.t -= dt) <= 0) u.mark = undefined;
    if (u.decoy && u.life !== undefined && (u.life -= dt) <= 0) { u.dead = true; u.mode = "gone"; }
    if (u.buffs?.length) {
      for (const b of u.buffs) {
        b.t -= dt;
        // a power's hit points a second; a weapon spun round the body cuts those near
        if (b.regen && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + b.regen * dt);
        if (b.orbit) for (const o of sim.units) if (o.side !== u.side && o.side !== (u.side === "player" ? "ally" : u.side) && alive(o) && !o.decoy && dist(o, u) <= b.orbit.radius) seep(sim, o, b.orbit.dps * dt, b.orbit.type, u, events);
      }
      u.buffs = u.buffs.filter((b) => b.t > 0 && !(b.images !== undefined && b.images <= 0));
    }
    // (in a field that slows, slowed)
    if (sim.fields.some((f) => f.slow && Math.hypot(u.x - f.x, u.y - f.y) <= f.radius)) { u.slowed = Math.max(u.slowed ?? 0, 0.3); u.slowBy = Math.max(u.slowBy ?? 0, SHOOT.slowLevel); }
  }
  if (sim.eye && (sim.eye.t -= dt) <= 0) sim.eye = undefined;
}
// Mines and charges: arming, then a body of the other side comes near, or a charge's timer runs out
function stepMines(sim: Sim, dt: number, env: Env, events: Event[]) {
  const keep: Mine[] = [];
  for (const m of sim.mines) {
    m.arm = Math.max(0, m.arm - dt);
    let off = false;
    if (m.timer !== undefined && !m.paired) off = (m.timer -= dt) <= 0;
    else if (!m.paired && m.arm === 0 && m.timer === undefined)
      off = sim.units.some((u) => alive(u) && u.side !== m.side && !(m.side === "player" && u.side === "ally") && !(m.side === "ally" && u.side === "player") && Math.hypot(u.x - m.x, u.y - m.y) <= Math.max(SHOOT.mine.trigger + SHOOT.radius, Math.min(3, m.kind.radius)) && Math.abs(u.h - m.h) < 1.5);
    if (off) blow(sim, { x: m.x, y: m.y, h: m.h + 0.2 }, m.kind, m.owner, env, events, m.facing);
    else keep.push(m);
  }
  sim.mines = keep;
}
// The help a foe called for comes in from out of sight, some way off
function stepBackup(sim: Sim, env: Env, events: Event[]) {
  if (sim.backupAt === undefined || sim.time < sim.backupAt) return;
  sim.backupAt = undefined;
  const p = playerOf(sim);
  for (const u of sim.units) {
    if (!u.reserve || u.dead) continue;
    u.reserve = false;
    let spot: { x: number; y: number } | null = null;
    for (let r = 12; r <= 20 && !spot; r += 1) {
      for (let k = 0; k < 16 && !spot; k++) {
        const a = (k / 16) * Math.PI * 2 + r * 0.7 + rand(sim);
        const [x, y] = [Math.floor(p.x + Math.sin(a) * r) + 0.5, Math.floor(p.y + Math.cos(a) * r) + 0.5];
        if (fitsAt(env, x, y) && route(env, { x, y }, p, 600)) spot = { x, y };
      }
    }
    if (!spot) continue;
    Object.assign(u, spot, { h: env.floorAt(spot.x, spot.y), mode: "engage", wait: between(sim, SHOOT.react) });
    events.push({ type: "arrive", id: u.id });
  }
}
function finishReload(p: Unit) {
  const g = p.gun;
  if (!g) return;
  if (p.reloading > 0) p.wasReloading = true;
  else if (p.wasReloading) {
    p.wasReloading = false;
    // A power cell fills the whole magazine, one cell at a time; rounds go in one for one
    const take = g.cells ? (g.reserve > 0 ? 1 : 0) : Math.min(g.mag - g.left, g.reserve);
    g.left = g.cells ? (take ? g.mag : g.left) : g.left + take;
    g.reserve -= take;
    g.spent += take;
  }
}
function landSwing(sim: Sim, p: Unit, events: Event[], env: Env) {
  const b = p.blade!;
  const [fx, fy] = dirOf(p.facing);
  const damage = b.damage * (1 + SHOOT.saber.comboBonus * p.combo);
  // (the third blow of a chain is the shooter's critical: a lightweapon's burning cell leaves the foe open to the next)
  const crit = p.combo >= 2;
  for (const u of sim.units) {
    if (u.side !== "foe" || !alive(u) || u.decoy) continue;
    const d = dist(p, u);
    if (d > SHOOT.saber.reach + (b.reach ?? 0) + SHOOT.radius || Math.abs(u.h - p.h) > 1) continue;
    const off = Math.acos(clamp(((u.x - p.x) * fx + (u.y - p.y) * fy) / (d || 1), -1, 1));
    if (off > SHOOT.saber.arc) continue;
    // A saber in an enemy's hands turns a blow aside now and then, when it faces the swing (not one left open by a critical)
    if (u.blade?.saber && u.swing === 0 && !u.mark?.edge && rand(sim) < 0.3) { events.push({ type: "blocked", id: u.id }); continue; }
    // (an edge's doubled die: with advantage, a foe unaware, staggered or blind, the two dice match one time in twenty)
    const doubled = b.rider?.doubles && (u.mode === "idle" || u.stagger > 0 || u.blind > 0) && rand(sim) < 0.05 ? b.rider.doubles * (b.damage / 2) : 0;
    partyStrike(sim, p, u, damage + doubled, b.type, b.rider, events, { x: u.x, y: u.y, h: u.h + SHOOT.height * 0.6 }, false, true);
    if (crit && b.rider?.critFollow) u.mark = { t: 3, damage: u.mark?.damage ?? 0, type: u.mark?.type, edge: true };
    u.stagger = Math.max(u.stagger, 0.25);
    nudge(u, u.x - p.x, u.y - p.y, (SHOOT.balance.blow + SHOOT.balance.chain * p.combo) * (b.push ?? 1));
    // The dose of poison on the blade goes in with the first blow that lands
    if (p.venom) {
      hurt(sim, u, p.venom, "poison", p, events, { x: u.x, y: u.y, h: u.h + SHOOT.height * 0.6 });
      afflict(sim, u, { blinds: false, poison: secondsOf(1) }, events);
      p.venom = undefined;
    }
  }
  // (a loose piece in the arc takes the blow too)
  for (const o of sim.props ?? []) {
    if (o.gone || o.hp === undefined) continue;
    const [cx, cy] = [Math.max(o.x, Math.min(p.x, o.x + o.w)), Math.max(o.y, Math.min(p.y, o.y + o.d))];
    const d = Math.hypot(cx - p.x, cy - p.y);
    if (d > SHOOT.saber.reach + (b.reach ?? 0)) continue;
    if (d > 0.3 && Math.acos(clamp(((cx - p.x) * fx + (cy - p.y) * fy) / d, -1, 1)) > SHOOT.saber.arc) continue;
    hurtProp(sim, o, damage, env, events, p.id);
  }
  noise(sim, p.x, p.y, 8, events);
}

// ---- What the others do ----------------------------------------------------------------------------------------------------------
function opponents(sim: Sim, u: Unit) {
  return sim.units.filter((o) => alive(o) && (u.side === "foe" ? o.side !== "foe" : o.side === "foe"));
}
function nearest(sim: Sim, u: Unit, list: Unit[]) {
  let best: Unit | undefined;
  let bestD = Infinity;
  for (const o of list) {
    const d = dist(u, o);
    if (d < bestD) { best = o; bestD = d; }
  }
  return best;
}
// Where one that runs makes for: of the ground SHOOT.flee.far squares off (away from the hunter first), the farthest from it that it can walk to
function fleeGoal(u: Unit, hunter: { x: number; y: number }, env: Env): { x: number; y: number } | undefined {
  const away = Math.atan2(u.x - hunter.x, u.y - hunter.y);
  const spots: { x: number; y: number; d: number }[] = [];
  for (let k = 0; k < 16; k++) {
    const a = away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
    for (const r of [SHOOT.flee.far, SHOOT.flee.far / 2]) {
      const [x, y] = [Math.floor(u.x + Math.sin(a) * r) + 0.5, Math.floor(u.y + Math.cos(a) * r) + 0.5];
      if (fitsAt(env, x, y)) spots.push({ x, y, d: Math.hypot(x - hunter.x, y - hunter.y) });
    }
  }
  spots.sort((p, q) => q.d - p.d);
  for (const p of spots.slice(0, 8)) if (p.d > dist(u, hunter) && route(env, u, p, 600)) return p;
  return undefined;
}
// Goes for a target: straight at it where the way is clear, else along the way round the wall (looked for again every so often)
function chase(u: Unit, target: { x: number; y: number }, speed: number, dt: number, env: Env, plain: boolean): boolean {
  u.pathT -= dt;
  if (plain && lineWalkable(env, u, target)) {
    u.path = undefined;
    return steer(u, target, speed, dt, env);
  }
  let fresh = false;
  if (!u.path || !u.path.length || u.pathT <= 0) {
    u.path = route(env, u, target, SHOOT.path.limit, true) ?? undefined;
    u.pathT = SHOOT.path.every;
    fresh = true;
  }
  while (u.path && u.path.length && Math.hypot(u.path[0].x - u.x, u.path[0].y - u.y) < 0.3) { u.path.shift(); fresh = true; }
  // (the corners cut where the way is clear: it walks to the farthest of the next few squares it can walk to straight, not square by square)
  if (fresh && u.path && u.path.length > 1) {
    for (let i = Math.min(SHOOT.path.ahead, u.path.length - 1); i > 0; i--) if (lineWalkable(env, u, u.path[i])) { u.path.splice(0, i); break; }
  }
  const next = u.path?.[0];
  return steer(u, next ?? target, speed, dt, env);
}
function steer(u: Unit, goal: { x: number; y: number }, speed: number, dt: number, env: Env, away = false) {
  const angle = Math.atan2(goal.x - u.x, goal.y - u.y) + (away ? Math.PI : 0);
  // Try the straight way, then either side, so a wall is gone round and not walked into
  for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
    const a = angle + turn * (u.strafeDir || 1);
    if (walk(u, Math.sin(a) * speed * dt, Math.cos(a) * speed * dt, env)) return true;
  }
  return false;
}
// Whether a point is in smoke, fog or darkness (a field that obscures)
const obscured = (sim: Sim, o: { x: number; y: number; h: number }) => sim.fields.some((f) => f.obscure && Math.hypot(o.x - f.x, o.y - f.y) <= f.radius && o.h <= f.h + 3);
// The one a unit goes for: the nearest of the other side, a hologram sooner than the real thing, the cloaked party only when it is close
function targetOf(u: Unit, list: Unit[]): Unit | undefined {
  let best: Unit | undefined;
  let bestD = Infinity;
  for (const o of list) {
    let d = dist(u, o);
    if (o.decoy) d *= 0.6;
    if (cloakedNow(o) && d > SHOOT.cloak.near) d += 12;
    if (d < bestD) { best = o; bestD = d; }
  }
  return best;
}
function think(sim: Sim, u: Unit, dt: number, env: Env, events: Event[]) {
  if (u.decoy) return;
  if (u.stagger > 0) {
    // (a hard enough blow breaks off a throw, a spray or a call)
    if (u.act && u.stagger >= SHOOT.act.breaks) {
      u.act = undefined;
      events.push({ type: "broken", id: u.id });
    }
    return;
  }
  // (charmed by a mind power, it stands and does not fight until struck or its time is up)
  if ((u.charmed ?? 0) > 0) { u.aiming = 0; u.act = undefined; return; }
  const foes = opponents(sim, u);
  const target = targetOf(u, foes);
  if (!target) return;
  const d = dist(u, target);
  // (the party unseen: a stealth field or invisibility, and nothing given it away; smoke or darkness between)
  const unseen = cloakedNow(target) && d > SHOOT.cloak.near;
  const seen = !unseen && sees(env, { x: u.x, y: u.y, h: u.h }, { x: target.x, y: target.y, h: target.h });
  const pace = u.speed * paceOf(u);
  // Not yet aware: it notices the party in plain sight and near (the unaware see less far; a light carried is seen farther; a mind trick
  // keeps it unaware)
  if (u.mode === "idle") {
    if ((u.oblivious ?? 0) > 0) return;
    if (seen && d <= SHOOT.sight * (sim.surprise ? 0.55 : 1) * (sim.lit && target.side === "player" ? 1.4 : 1) * (obscured(sim, target) ? 0.35 : 1)) alertFoe(sim, u, events);
    return;
  }
  if (u.mode === "flee") {
    // (it runs by a way it can walk, to ground well away from the nearest of the other side, not into the wall behind it)
    const hunter = nearest(sim, u, foes) ?? target;
    u.fleeT = (u.fleeT ?? 0) - dt;
    if (!u.fleeTo || u.fleeT <= 0 || dist(u, u.fleeTo) < 0.6) {
      u.fleeTo = fleeGoal(u, hunter, env);
      u.fleeT = SHOOT.flee.every;
      u.path = undefined;
    }
    if (u.fleeTo) chase(u, u.fleeTo, pace * 1.15, dt, env, true);
    else steer(u, hunter, pace * 1.15, dt, env, true);
    return;
  }
  // (it has lost the party: it goes to where it was last seen and looks about)
  if (unseen) {
    u.aiming = 0;
    u.volleyLeft = 0;
    const spot = sim.lastSeen;
    if (spot && Math.hypot(spot.x - u.x, spot.y - u.y) > 1) chase(u, spot, pace * 0.8, dt, env, true);
    else u.facing += dt * 1.2;
    return;
  }
  if (target.side === "player") sim.lastSeen = { x: target.x, y: target.y };
  u.facing = Math.atan2(target.x - u.x, target.y - u.y);
  if (u.wait > 0) return;
  // A throw, a spray or a call under way: it stands, and when the moment is up it is done (at the one it began on, if still there)
  if (u.act) {
    u.aiming = 0;
    const a = u.act;
    const at = sim.units.find((o) => o.id === a.target && alive(o)) ?? target;
    u.facing = Math.atan2(at.x - u.x, at.y - u.y);
    if ((a.t -= dt) > 0) return;
    u.act = undefined;
    if (a.kind === "call") {
      events.push({ type: "call", id: u.id, jammed: !!sim.jammed });
      if (!sim.jammed) sim.backupAt = sim.time + SHOOT.backup.delay;
    } else if (a.kind === "cast" && a.power) npcCast(sim, u, a.power, sim.units.find((o) => o.id === a.target && (alive(o) || a.power!.kind === "revive")) ?? at, env, events);
    else if (a.blast && a.kind === "throw") lob(sim, u, a.blast.kind, at, events, a.blast.natural);
    else if (a.blast) spray(sim, u, a.blast, at, events);
    return;
  }
  // An item in its hands: it stands and uses it
  if (u.using && u.using > 0) {
    u.aiming = 0;
    return;
  }
  if (u.using === 0 && u.kit && u.kit.medpacs > 0 && u.hp < u.maxHp * 0.4) {
    u.using = undefined;
    u.kit.medpacs--;
    const was = u.hp;
    u.hp = Math.min(u.maxHp, u.hp + u.kit.heal);
    events.push({ type: "use", id: u.id, name: "Medpac", text: `+${u.hp - was}` });
  } else if (u.using === 0) u.using = undefined;
  if (useKit(sim, u, target, d, seen, events)) return;
  if (pickCast(sim, u, target, d, seen, env, events)) return;
  if (!u.brave && !u.leader && u.hp <= u.maxHp * SHOOT.fleeAt && u.side === "foe") return void startFleeing(u, events);
  if (u.caller && u.side === "foe" && !sim.called) callForHelp(sim, u, events);
  const blind = u.blind > 0;
  const ranged = !!u.gun && u.gun.range > 1.6;
  if (ranged) {
    const want = clamp(u.gun!.range * 0.55, 4, 10);
    // Cover (SHOOT.cover, house rule): looked for now and then while it holds its range; at it, down between volleys, up to aim and fire
    if (seen && d <= want + 2.5 && u.side === "foe") {
      u.coverT = (u.coverT ?? 0) - dt;
      if (u.coverT <= 0) { u.coverAt = coverSpot(u, target, u.gun!.long, env); u.coverT = SHOOT.cover.every; }
    } else u.coverAt = null;
    const cover = u.coverAt;
    u.crouch = !!cover && Math.hypot(cover.x - u.x, cover.y - u.y) < 0.4 && u.aiming <= 0 && u.volleyLeft <= 0;
    if (cover && Math.hypot(cover.x - u.x, cover.y - u.y) >= 0.4) chase(u, cover, pace, dt, env, true);
    else if (cover) { /* (in cover: it stays) */ }
    else if (!seen || d > want + 2.5) chase(u, target, pace, dt, env, seen);
    else if (d < want - 2.5) steer(u, target, pace * 0.8, dt, env, true);
    else {
      if (u.strafe <= 0) { u.strafe = between(sim, [0.9, 2.2]); u.strafeDir = rand(sim) < 0.5 ? -1 : 1; }
      const a = u.facing + (Math.PI / 2) * u.strafeDir;
      if (!walk(u, Math.sin(a) * pace * 0.55 * dt, Math.cos(a) * pace * 0.55 * dt, env)) u.strafeDir *= -1;
    }
    // A volley: a pause to aim (the scene shows it), then the shots, aimed where the target is
    if (!seen || d > u.gun!.long) u.aiming = 0;
    else {
      if (u.aiming > 0) {
        u.aiming -= dt;
        if (u.aiming <= 0) u.volleyLeft = u.volley;
      } else if (u.volleyLeft === 0 && u.fire <= 0) {
        // A crowd takes turns: when enough of its side are aiming or firing, this one waits a moment
        const busy = sim.units.filter((o) => o !== u && o.side === u.side && alive(o) && (o.aiming > 0 || o.volleyLeft > 0)).length;
        if (busy >= SHOOT.maxShooters && !u.leader) u.fire = between(sim, [0.3, 0.7]);
        else {
          u.aiming = SHOOT.telegraph;
          u.fire = between(sim, SHOOT.volley);
        }
      }
      if (u.volleyLeft > 0 && u.burst <= 0 && u.aiming <= 0) {
        // One shot of the volley: the aim is off by more for a high Armor Class, a low bonus, a long way, or a blinding flash
        const err = (SHOOT.aimError - u.bonus * SHOOT.aimPerBonus + Math.max(0, acOf(target) - 12) * SHOOT.aimPerArmor * 0.1) * (d > u.gun!.range ? 1.5 : 1) * (blind || obscured(sim, target) || obscured(sim, u) ? 4 : 1) * ((u.held ?? 0) > 0 ? SHOOT.held.aim : 1) * (u.poisoned > 0 ? SHOOT.poisoned : 1);
        const spread = clamp(err, 0.012, 0.3);
        const from = { x: u.x, y: u.y, h: u.h + SHOOT.eye * 0.85 };
        // (a mount easier to hit than its rider is what they shoot at, as on the tabletop)
        const to = { x: target.x, y: target.y, h: target.h + (!target.mount ? heightOf(target) * 0.55 : target.mount.ac < acOf(target) ? target.mount.lift * 0.6 : target.mount.lift + SHOOT.height * 0.5) };
        launch(sim, u, u.gun!, from, to, spread, events);
        u.volleyLeft--;
        u.burst = SHOOT.burstGap;
      }
    }
    return;
  }
  // In close: run at it, wind up, strike (one blow every SHOOT.melee.round seconds shared between the stat block's attacks a round)
  const reach = u.reach + SHOOT.radius;
  if (d > reach * 0.9) chase(u, target, pace, dt, env, seen);
  if (u.swing > 0) {
    if (u.swing - dt <= 0) {
      if (d <= reach + 0.4) meleeBlow(sim, u, target, events);
      else events.push({ type: "miss", id: u.id, target: target.id });
    }
  } else if (d <= reach + 0.2 && u.fire <= 0 && !blind) {
    // (poisoned, it is slower to swing)
    u.swing = SHOOT.melee.windup * (u.poisoned > 0 ? 1.5 : 1);
    u.fire = Math.max(SHOOT.melee.fastest, SHOOT.melee.round / Math.max(1, u.volley));
    events.push({ type: "swing", id: u.id });
  }
}
// A foe's gear (FoeKit): its own poison and fire seen to, a medpac begun when it is hurt, an area action of its stat block when the party is
// in reach (a thrown grenade lobbed to land at the target's feet, a cone or line sprayed from where it stands). True when it spent its moment.
function useKit(sim: Sim, u: Unit, target: Unit, d: number, seen: boolean, events: Event[]): boolean {
  const k = u.kit;
  if (!k) return false;
  if (u.poisoned > 0 && k.antidote) {
    u.poisoned = 0;
    k.antidote = false;
    events.push({ type: "use", id: u.id, name: "Antitoxkit", text: "" });
  }
  if (u.burning > 0 && k.extinguisher) {
    u.burning = 0;
    sim.fields = sim.fields.filter((f) => Math.hypot(f.x - u.x, f.y - u.y) > f.radius + 1);
    events.push({ type: "use", id: u.id, name: "Fire extinguisher", text: "" });
  }
  if (k.medpacs > 0 && u.hp < u.maxHp * 0.4 && u.using === undefined) {
    u.using = SHOOT.medpac;
    events.push({ type: "act", id: u.id, act: "heal", seconds: SHOOT.medpac });
    return true;
  }
  if (!seen || u.blind > 0 || u.stagger > 0) return false;
  for (const b of k.blasts) {
    if (b.left <= 0 || b.cd > 0) continue;
    if (b.thrown ? d < b.kind.radius + 1.5 || d > b.range : d > b.range) continue;
    // (it does not throw where its own would be caught: a companion's own are the party and the other companions)
    if (b.thrown && sim.units.some((o) => o !== u && allied(o, u) && alive(o) && Math.hypot(o.x - target.x, o.y - target.y) < b.kind.radius)) continue;
    b.left--;
    b.cd = b.every;
    // (the wind-up first: the arm drawn back, the chest filled for a breath; SHOOT.act)
    const kind = b.thrown ? "throw" : "spray";
    u.act = { kind, t: SHOOT.act[kind], blast: b, target: target.id };
    events.push({ type: "act", id: u.id, act: kind, seconds: SHOOT.act[kind] });
    return true;
  }
  return false;
}
// The same side: the party and its companions, or the foes
const allied = (a: Unit, b: Unit) => (a.side === "foe") === (b.side === "foe");
// ---- Casters other than the party (2026-11-16, batch G; the user: companions "use a single best attack and do not cast", "enemy Force users do
// not cast"). A foe with a stat block's Forcecasting or Techcasting, or a companion with powers, has its powers read from their texts as the
// party's are (`powers`, `points`, and `perDay` for a "3/day"), and plays them through the same kinds. HOUSE RULE (the books' turns and saves do
// not exist here): every few seconds (SHOOT.npc.every) it takes the power that does the most now: a hurt friend healed, a fallen one brought back,
// a buff it does not have, else a power on the one it fights (damage, a hold, a blinding, a slow, fear, a push or pull, a thrown blade, harmful
// ground, a charm on a foe). The power comes after a wind-up the party can see and break (SHOOT.npc.windup, as a throw's); a condition it lays on
// the party lasts at most SHOOT.npc.partyHold seconds, and a shove sends the party at most SHOOT.npc.partyShove squares.
function pickCast(sim: Sim, u: Unit, target: Unit, d: number, seen: boolean, _env: Env, events: Event[]): boolean {
  if (!u.powers?.length || (u.castT ?? 0) > 0 || u.blind > 0 || u.stagger > 0 || (u.held ?? 0) > 0) return false;
  const can = (w: RtPower) => (w.cost === 0 || (u.points ?? 0) >= w.cost) && (u.perDay?.[w.id] ?? 1) > 0;
  const friends = sim.units.filter((o) => alive(o) && allied(o, u) && !o.decoy);
  const options: { w: RtPower; on: Unit; score: number }[] = [];
  for (const w of u.powers) {
    if (!can(w)) continue;
    const reach = Math.max(1.5, w.range) + 0.8;
    if (w.kind === "heal") {
      const low = friends.filter((o) => o.hp < o.maxHp * 0.5 && dist(u, o) <= reach).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (low) options.push({ w, on: low, score: 30 });
      continue;
    }
    if (w.kind === "revive") {
      const down = sim.units.find((o) => o !== u && o.dead && !o.fled && !o.decoy && !o.droid && o.side === u.side && dist(u, o) <= reach);
      if (down) options.push({ w, on: down, score: 35 });
      continue;
    }
    if (w.kind === "buff" && w.buff) {
      if (!w.buff.cloak && !w.buff.react && !u.buffs?.some((b) => b.name === w.name)) options.push({ w, on: u, score: 8 + (w.buff.ac ?? 0) * 2 + (w.buff.temp ? 4 : 0) + (w.buff.resist?.length ? 3 : 0) });
      continue;
    }
    if (!seen || d > reach || target.decoy) continue;
    const held = target.stagger > 0.5 || (target.held ?? 0) > 0;
    const score: Partial<Record<PowerKind, number>> = {
      damage: 10 + w.damage, throw: 10 + w.damage,
      stun: held ? 0 : 18, restrain: held || target.huge ? 0 : 16, blind: target.blind > 0 ? 0 : 14, slow: (target.slowed ?? 0) > 0 ? 0 : 12, fear: 11,
      push: w.strike > 0 ? 12 + w.strike : 9, pull: w.strike > 0 ? 12 + w.strike : 9,
      zone: w.field && w.field.dps > 0 ? 10 + w.field.dps * 3 : 0,
      // (a charm only on the party's foes: the party's own mind is not taken over in real time)
      mind: target.side === "foe" && !target.droid && !target.natural ? 13 : 0,
    };
    const s = score[w.kind] ?? 0;
    if (s > 0) options.push({ w, on: target, score: s });
  }
  if (!options.length) {
    u.castT = 1;
    return false;
  }
  options.sort((a, b) => b.score - a.score);
  // (now and then the second best, so that a caster is not one power over and over)
  const pick = options[options.length > 1 && rand(sim) < 0.35 ? 1 : 0];
  if (pick.w.cost) u.points = (u.points ?? 0) - pick.w.cost;
  if (u.perDay?.[pick.w.id] !== undefined) u.perDay[pick.w.id]--;
  u.castT = between(sim, SHOOT.npc.every);
  u.aiming = 0;
  u.volleyLeft = 0;
  u.act = { kind: "cast", t: SHOOT.npc.windup, target: pick.on.id, power: pick.w };
  events.push({ type: "act", id: u.id, act: "cast", seconds: SHOOT.npc.windup, name: pick.w.name, power: { kind: pick.w.kind, type: pick.w.type, tradition: pick.w.tradition } });
  return true;
}
// The power a caster other than the party wound up takes hold (see pickCast)
function npcCast(sim: Sim, u: Unit, w: RtPower, t: Unit, env: Env, events: Event[]) {
  const from = { x: u.x, y: u.y, h: u.h + 1.1 };
  const at = { x: t.x, y: t.y, h: t.h + SHOOT.height * 0.6 };
  events.push({ type: "power", id: u.id, kind: w.kind, name: w.name, dtype: w.damage ? w.type : undefined, tradition: w.tradition, radius: w.radius, ...from, tx: at.x, ty: at.y, th: at.h });
  if (w.kind === "heal") {
    const was = t.hp;
    t.hp = Math.min(t.maxHp, t.hp + w.damage);
    return void events.push({ type: "use", id: u.id, name: w.name, text: `${t.name} +${Math.round(t.hp - was)}` });
  }
  if (w.kind === "revive") {
    if (!t.dead) return;
    Object.assign(t, { dead: false, hp: Math.max(1, w.damage), mode: "engage" });
    return void events.push({ type: "use", id: u.id, name: w.name, text: `${t.name} is back up` });
  }
  if (w.kind === "buff" && w.buff) {
    addBuff(u, { ...w.buff, t: Math.min(SHOOT.power.longest * 2, w.buff.t) });
    return void events.push({ type: "use", id: u.id, name: w.name, text: describeBuff(w.buff) });
  }
  if (!sees(env, { x: u.x, y: u.y, h: u.h }, { x: t.x, y: t.y, h: t.h })) return;
  noise(sim, u.x, u.y, 8, events);
  if (w.kind === "throw") return void launch(sim, u, { damage: w.damage, type: u.blade?.type ?? w.type, long: w.range * 1.5, blade: true, plain: true }, from, at, 0.04, events, SHOOT.thrown);
  if (w.kind === "zone" && w.field) {
    sim.fields.push({ id: sim.seq++, owner: u.id, x: t.x, y: t.y, h: env.floorAt(t.x, t.y), radius: Math.max(1, w.radius || 3), t: Math.min(SHOOT.power.longest * 2, w.seconds || 12), dps: w.field.dps, type: w.field.type, ...(w.field.poison ? { poison: 1 } : {}), ...(w.field.obscure ? { obscure: true } : {}), ...(w.field.slow ? { slow: true } : {}) });
    return;
  }
  const taken = [t, ...(w.radius ? sim.units.filter((o) => o !== t && alive(o) && !allied(o, u) && !o.decoy && dist(o, t) <= w.radius) : [])];
  for (const o of taken) {
    const party = o.side === "player";
    // (the party makes no save in real time: what holds it is short, SHOOT.npc.partyHold)
    const hold = (s: number) => Math.min(party ? SHOOT.npc.partyHold : SHOOT.power.longest, Math.max(1, s || 6));
    const immune = (c: RegExp) => !!o.condImmune?.some((x) => c.test(x));
    const hitAt = { x: o.x, y: o.y, h: o.h + SHOOT.height * 0.6 };
    if (o.mode === "idle") alertFoe(sim, o, events);
    if (w.kind === "damage") {
      hurt(sim, o, w.damage, w.type, u, events, hitAt);
      o.stagger = Math.max(o.stagger, party ? 0.15 : 0.3);
      if (FORCEFUL.test(w.type)) nudge(o, o.x - u.x, o.y - u.y, SHOOT.balance.power);
    } else if (w.kind === "stun" && !immune(/stun|paraly/i)) {
      o.stagger = Math.max(o.stagger, hold(w.seconds));
      events.push({ type: "status", id: o.id, text: "stunned" });
    } else if (w.kind === "blind" && !immune(/blind/i)) o.blind = Math.max(o.blind, hold(w.seconds));
    else if (w.kind === "restrain" && !o.huge && !immune(/restrain/i)) {
      o.held = Math.max(o.held ?? 0, hold(w.seconds));
      events.push({ type: "status", id: o.id, text: "held" });
    } else if (w.kind === "slow") {
      o.slowed = Math.max(o.slowed ?? 0, party ? hold(w.seconds) * 2 : Math.min(SHOOT.power.longest, w.seconds || 6));
      o.slowBy = Math.max(o.slowBy ?? 0, SHOOT.slowLevel);
      if (w.ac) o.acDown = Math.max(o.acDown ?? 0, w.ac);
      events.push({ type: "status", id: o.id, text: "slowed" });
    } else if (w.kind === "fear" && !immune(/fright/i) && !o.buffs?.some((b) => b.fearless)) {
      // (a foe of the party's that is not brave runs; the brave, the party and its companions are shaken a moment)
      if (o.side === "foe" && !o.brave && !o.leader) { o.mode = "flee"; o.flee = hold(w.seconds); o.scared = true; }
      else o.stagger = Math.max(o.stagger, Math.min(1.5, hold(w.seconds)));
    } else if ((w.kind === "push" || w.kind === "pull") && !o.anchored) {
      const way = w.kind === "push" ? 1 : -1;
      const d = dist(u, o) || 1;
      const [ux, uy] = [(o.x - u.x) / d, (o.y - u.y) / d];
      if (party) {
        // (the party's body is the scene's: it is sent to the last free square along the shove, as a hook's reel)
        const s = Math.min(w.distance || 2, SHOOT.npc.partyShove) * way;
        events.push({ type: "reel", id: o.id, x: o.x + ux * (s + 0.7 * Math.sign(s)), y: o.y + uy * (s + 0.7 * Math.sign(s)) });
        o.stagger = Math.max(o.stagger, 0.4);
        nudge(o, ux * way, uy * way, Math.abs(s) * SHOOT.balance.flight);
        if (w.strike > 0) hurt(sim, o, w.strike, w.type, u, events, hitAt);
      } else {
        const s = Math.max(0.15, (w.distance || 2) / SHOOT.power.knock);
        o.knock = { vx: ux * SHOOT.power.knock * way, vy: uy * SHOOT.power.knock * way, t: s, strike: w.strike, type: w.type, by: u.id, far: s * SHOOT.power.knock };
        o.stagger = Math.max(o.stagger, s + 0.2);
      }
    } else if (w.kind === "mind" && o.side === "foe") {
      o.charmed = Math.max(o.charmed ?? 0, Math.min(12, w.seconds || 12));
      o.aiming = 0;
      events.push({ type: "status", id: o.id, text: "charmed" });
    }
  }
}
// A thing thrown in an arc to land at the target's feet (as near as the thrower's skill takes it), bursting a moment after; a monster's spit
// or flung glob (`natural`) flies flatter and bursts where it strikes
function lob(sim: Sim, u: Unit, kind: GrenadeKind, target: Unit, events: Event[], natural = false) {
  if (natural) {
    const from = { x: u.x, y: u.y, h: u.h + 1.0 };
    const [tx, ty, th] = [target.x, target.y, target.h + 0.6];
    const flat = Math.hypot(tx - from.x, ty - from.y) || 1;
    const speed = 14;
    const t = flat / speed;
    sim.grenades.push({ id: sim.seq++, owner: u.id, side: u.side, ...from, vx: ((tx - from.x) / flat) * speed, vy: ((ty - from.y) / flat) * speed, vh: (th - from.h + 0.5 * SHOOT.grenade.gravity * t * t) / t, fuse: t + 1.5, kind, bounces: 0, impact: true, natural: true });
    events.push({ type: "lob", id: u.id, natural: true });
    return;
  }
  const G = SHOOT.grenade;
  const miss = Math.max(0.3, 1.6 - u.bonus * 0.12);
  const [tx, ty] = [target.x + (rand(sim) * 2 - 1) * miss, target.y + (rand(sim) * 2 - 1) * miss];
  const from = { x: u.x, y: u.y, h: u.h + 1.2 };
  const flat = Math.hypot(tx - from.x, ty - from.y) || 1;
  const speed = clamp(flat / 0.9, SHOOT.lob.min, SHOOT.lob.max);
  const t = flat / speed;
  const vh = (target.h - from.h + 0.5 * G.gravity * t * t) / t;
  sim.grenades.push({ id: sim.seq++, owner: u.id, side: u.side, ...from, vx: ((tx - from.x) / flat) * speed, vy: ((ty - from.y) / flat) * speed, vh, fuse: t + 0.7, kind, bounces: 0 });
  events.push({ type: "lob", id: u.id });
}
// A cone (or line) from where the foe stands, at once: a flamethrower, a breath, a sonic blast. Fire leaves the body burning a moment.
function spray(sim: Sim, u: Unit, b: FoeBlast, target: Unit, events: Event[]) {
  const [fx, fy] = dirOf(Math.atan2(target.x - u.x, target.y - u.y));
  const half = b.around ? Math.PI : b.line ? 0.14 : 0.46;
  for (const o of opponents(sim, u)) {
    const d = dist(u, o);
    if (d > b.range + SHOOT.radius) continue;
    if (d > 0.4 && Math.acos(clamp(((o.x - u.x) * fx + (o.y - u.y) * fy) / d, -1, 1)) > half) continue;
    afflict(sim, o, b.kind, events);
    if (b.kind.damage > 0) hurt(sim, o, b.kind.damage * (o.evade ? 0.5 : 1), b.kind.type, u, events, { x: o.x, y: o.y, h: o.h + 0.8 });
    if (b.kind.type === "fire") { o.burning = Math.max(o.burning, 3); o.burnDps = Math.max(o.burnDps ?? 0, SHOOT.burnDps); }
  }
  events.push({ type: "spray", id: u.id, name: b.kind.name, dmgType: b.kind.type, x: u.x, y: u.y, h: u.h + 1.1, tx: u.x + fx * b.range, ty: u.y + fy * b.range, th: u.h + 0.9 });
  noise(sim, u.x, u.y, 14, events);
}
// One with a comlink calls for help once the fight has gone on a while or half its side is down; the party's comm jammer, if it is on, stops
// the call. The help is the reserves (house rule: SHOOT.backup).
function callForHelp(sim: Sim, u: Unit, events: Event[]) {
  if (!sim.units.some((o) => o.reserve && !o.dead)) return;
  const side = sim.units.filter((o) => o.side === "foe" && !o.reserve);
  const down = side.filter((o) => !alive(o)).length;
  if (sim.time < SHOOT.backup.after && down * 2 < side.length) return;
  // (the comlink to the mouth for a moment: the call goes out when it is done, and a hard blow stops it; see think)
  sim.called = true;
  u.act = { kind: "call", t: SHOOT.act.call };
  events.push({ type: "act", id: u.id, act: "call", seconds: SHOOT.act.call });
}
// A class feature's reaction that cuts what lands (by an amount, or by half: an uncanny dodge, a parry), once every so many seconds (house rule:
// the books' once a round)
function reacted(target: Unit, damage: number, ranged: boolean, events: Event[]): number {
  const r = target.knack?.react;
  if (!r || r.t > 0 || r.ac || (r.against === "ranged" && !ranged) || (r.against === "melee" && ranged) || (!r.halve && !r.cut)) return damage;
  r.t = r.every;
  const left = Math.max(0, (r.halve ? damage / 2 : damage) - (r.cut ?? 0));
  events.push({ type: "use", id: target.id, name: r.name, text: `${Math.round(damage - left)} less` });
  return left;
}
function meleeBlow(sim: Sim, u: Unit, target: Unit, events: Event[]) {
  // (a rider's mount with a lower Armor Class than theirs is struck instead, as on the tabletop)
  const steed = target.mount;
  if (steed && steed.ac < acOf(target)) {
    if (rand(sim) >= hitChance(u.bonus - ((u.held ?? 0) > 0 ? 4 : 0), steed.ac)) return void events.push({ type: "miss", id: u.id, target: target.id });
    return hurtMount(target, u.blade?.damage ?? u.gun?.damage ?? 4, events, { x: target.x, y: target.y, h: target.h + steed.lift * 0.6 });
  }
  // (the stat block's attack roll, as a chance: SHOOT.melee; held fast, at disadvantage)
  const roll = rand(sim);
  // (its lowest twentieth is the natural 20: it always hits, hitChance being never under a twentieth, and it is a critical)
  if (roll >= hitChance(u.bonus - ((u.held ?? 0) > 0 ? 4 : 0), acOf(target))) return void events.push({ type: "miss", id: u.id, target: target.id });
  if (target.decoy) return void hurt(sim, target, 1, "kinetic", u, events, { x: target.x, y: target.y, h: target.h + 0.7 });
  if (target.side !== "foe" && warded(sim, target, u.blade?.type ?? "kinetic", events)) return;
  // (a class feature's reaction that adds to Armor Class against the attack that hit: it turns the blow aside if that is enough)
  const r = target.knack?.react;
  if (r && r.ac && r.t <= 0 && r.against !== "ranged" && roll >= hitChance(u.bonus - ((u.held ?? 0) > 0 ? 4 : 0), acOf(target) + r.ac)) {
    r.t = r.every;
    events.push({ type: "use", id: target.id, name: r.name, text: "turned the blow aside" });
    return void events.push({ type: "miss", id: u.id, target: target.id });
  }
  // (a natural 20 is a critical, unless armour turns it to a normal hit)
  const crit = roll < 0.05 && !target.critImmune;
  const damage = (u.blade?.damage ?? u.gun?.damage ?? 4) * (crit ? SHOOT.critBy : 1);
  // Held up in front of the blow, the party's saber takes it, for focus
  if (target.side === "player" && target.blocking && target.focus >= SHOOT.focus.perStrike) {
    const [fx, fy] = dirOf(target.facing);
    const off = Math.acos(clamp(((u.x - target.x) * fx + (u.y - target.y) * fy) / (dist(u, target) || 1), -1, 1));
    if (off < 1.3) {
      target.focus -= SHOOT.focus.perStrike;
      events.push({ type: "blocked", id: target.id });
      return;
    }
  }
  hurt(sim, target, reacted(target, damage, false, events), u.blade?.type ?? "kinetic", u, events, { x: target.x, y: target.y, h: target.h + 0.7 }, crit);
  nudge(target, target.x - u.x, target.y - u.y, (u.huge ? SHOOT.balance.huge : u.small === false ? SHOOT.balance.large : SHOOT.balance.blow) * (crit ? SHOOT.balance.crit : 1) * (u.blade?.push ?? 1));
  if (u.rider) afflict(sim, target, u.rider, events);
  // (a shield of lightning or the Force about the one struck: the striker takes its damage)
  for (const b of target.buffs ?? []) if (b.retort && (b.temp === undefined || target.temp > 0)) hurt(sim, u, b.retort.damage, b.retort.type, target, events, { x: u.x, y: u.y, h: u.h + 0.8 });
}

// ---- Bolts and grenades ------------------------------------------------------------------------------------------------------------
function stepBolts(sim: Sim, dt: number, env: Env, events: Event[]) {
  const p = playerOf(sim);
  for (const b of sim.bolts) {
    // The step is taken in short pieces so a bolt does not pass through a wall or a body between frames
    const pieces = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 0.3));
    const sdt = dt / pieces;
    for (let i = 0; i < pieces && b.life > 0; i++) {
      const [ox, oy, oh] = [b.x, b.y, b.h];
      // A bolt turned back by the saber bends towards the nearest foe, so that holding off a volley is also a way of striking
      if (b.reflected) {
        const foe = nearest(sim, { ...p, x: b.x, y: b.y } as Unit, sim.units.filter((u) => u.side === "foe" && alive(u) && dist(u, b) < 14));
        if (foe) {
          const dx = foe.x - b.x, dy = foe.y - b.y, dh = foe.h + SHOOT.height * 0.55 - b.h, d = Math.hypot(dx, dy, dh) || 1;
          const k = Math.min(1, 7 * sdt), speed = Math.hypot(b.vx, b.vy, b.vh);
          const [nx, ny, nh] = [b.vx / speed + ((dx / d) - b.vx / speed) * k, b.vy / speed + ((dy / d) - b.vy / speed) * k, b.vh / speed + ((dh / d) - b.vh / speed) * k];
          const n = Math.hypot(nx, ny, nh) || 1;
          b.vx = (nx / n) * speed; b.vy = (ny / n) * speed; b.vh = (nh / n) * speed;
        }
      }
      b.x += b.vx * sdt; b.y += b.vy * sdt; b.h += b.vh * sdt; b.life -= sdt;
      // (the square it was fired from does not stop it: a sentry on a roof shoots from a square the street calls a wall)
      const home = Math.floor(b.x) === b.cell[0] && Math.floor(b.y) === b.cell[1];
      // (a loose piece stops a bolt below its top, as the map's furniture does: SHOOT.propTop)
      if ((!home && env.blocks(b.x, b.y, b.h)) || b.h < env.floorAt(b.x, b.y) - 0.05 || (!!sim.props && b.h < env.floorAt(b.x, b.y) + SHOOT.propTop && !!propAt(sim, b.x, b.y))) {
        b.life = 0;
        events.push({ type: "impact", x: b.x, y: b.y, h: Math.max(b.h, env.floorAt(b.x, b.y)) });
        const piece = propAt(sim, b.x, b.y, 0.05);
        if (piece) hurtProp(sim, piece, b.damage, env, events, b.owner);
        // (a harpoon that bites a wall: the party is reeled to it)
        if (b.harpoon) {
          events.push({ type: "line", x: p.x, y: p.y, h: p.h + 1, tx: ox, ty: oy, th: oh });
          events.push({ type: "reel", x: ox, y: oy });
        }
        // (a rocket or missile bursts where it stops, a little back from the wall)
        if (b.burst) blow(sim, { x: ox, y: oy, h: Math.max(oh, env.floorAt(ox, oy)) }, b.burst, b.owner, env, events);
        break;
      }
      // The party's saber, held up in front, turns a bolt from the front back along the aim
      const guard = b.side === "foe" ? playersOf(sim).find((m) => m.blocking && !m.dead && dist(b, m) < 0.85 && Math.abs(b.h - (m.h + 0.8)) < 0.9) : undefined;
      if (guard) {
        const p = guard;
        const [fx, fy] = dirOf(p.facing);
        const off = Math.acos(clamp(((ox - p.x) * fx + (oy - p.y) * fy) / (Math.hypot(ox - p.x, oy - p.y) || 1), -1, 1));
        if (off < 1.4 && p.focus >= SHOOT.focus.perBolt) {
          p.focus -= SHOOT.focus.perBolt;
          if (p.focus < SHOOT.focus.perBolt) { p.blocking = false; p.focusLock = SHOOT.focus.broken; }
          const to = (p.aimAt ?? (p === playerOf(sim) ? sim.aim : undefined)) ?? { x: p.x + fx * 10, y: p.y + fy * 10, h: p.h + 1 };
          const dx = to.x - b.x, dy = to.y - b.y, dh = to.h - b.h, d = Math.hypot(dx, dy, dh) || 1;
          const speed = SHOOT.boltSpeed * 1.1;
          Object.assign(b, { side: "player" as Side, owner: p.id, reflected: true, vx: (dx / d) * speed, vy: (dy / d) * speed, vh: (dh / d) * speed, life: 1.6 });
          events.push({ type: "deflect", by: p.id, x: b.x, y: b.y, h: b.h });
          continue;
        }
      }
      let hit = false;
      for (const u of sim.units) {
        if (!alive(u) || u.side === b.side || u.id === b.owner) continue;
        if (b.side === "ally" && u.side === "player") continue;
        if (b.side !== "foe" && u.decoy) continue;
        if (dist(b, u) > SHOOT.radius || b.h < u.h || b.h > u.h + heightOf(u)) continue;
        // A saber in an enemy's hands turns the odd bolt aside (half as often a maser core's: Rider.maser; never one left open by a critical)
        if (u.side === "foe" && u.blade?.saber && b.side !== "foe" && !u.mark?.edge && rand(sim) < (b.rider?.maser ? 0.175 : 0.35) && !b.reflected) { events.push({ type: "blocked", id: u.id }); b.life = 0; hit = true; break; }
        // (a rider's mount takes what strikes below the saddle)
        if (u.mount && b.h < u.h + u.mount.lift) { b.life = 0; hit = true; hurtMount(u, b.damage, events, { x: b.x, y: b.y, h: b.h }); if (b.burst) blow(sim, { x: b.x, y: b.y, h: b.h }, b.burst, b.owner, env, events); break; }
        const head = b.h > u.h + SHOOT.head + (u.mount?.lift ?? 0);
        const owner = sim.units.find((x) => x.id === b.owner);
        const at = { x: b.x, y: b.y, h: b.h };
        b.life = 0;
        hit = true;
        if (u.decoy) { hurt(sim, u, 1, b.type, owner, events, at); break; }
        if (b.side === "foe" && warded(sim, u, b.type, events)) break;
        if (b.harpoon && owner) {
          // A harpoon: its damage, and a line to the one struck; one smaller than the party is reeled in, the party to a bigger one
          hurt(sim, u, b.damage, b.type, owner, events, at);
          events.push({ type: "line", x: owner.x, y: owner.y, h: owner.h + 1, tx: u.x, ty: u.y, th: u.h + 1 });
          if (u.huge || u.small === false) events.push({ type: "reel", x: u.x, y: u.y });
          else if (!u.anchored) {
            const d = dist(u, owner) || 1;
            const secs = Math.max(0.15, (d - 1.2) / SHOOT.power.knock);
            u.knock = { vx: ((owner.x - u.x) / d) * SHOOT.power.knock, vy: ((owner.y - u.y) / d) * SHOOT.power.knock, t: secs, strike: 0, type: "kinetic" };
            u.stagger = Math.max(u.stagger, secs + 0.4);
          }
          break;
        }
        // (a foe's natural 20 on the party: a critical, unless armour turns it to a normal hit)
        const crit = b.side === "foe" && u.side !== "foe" && !u.critImmune && rand(sim) < SHOOT.crit;
        const damage = b.damage * (head && b.side !== "foe" ? SHOOT.headshot : 1) * (crit ? SHOOT.critBy : 1);
        if (b.side === "player" && owner && !b.plain && u.side === "foe") partyStrike(sim, owner, u, damage, b.type, b.reflected ? undefined : b.rider, events, at, head, !!b.blade);
        else if (b.side === "foe" && u.side === "player") hurt(sim, u, reacted(u, damage, true, events), b.type, owner, events, at, crit);
        else hurt(sim, u, damage, b.type, owner, events, at, (head && b.side !== "foe") || crit);
        if (owner?.rider && !b.reflected) afflict(sim, u, owner.rider, events);
        if (b.burst) blow(sim, { x: b.x, y: b.y, h: b.h }, b.burst, b.owner, env, events);
        break;
      }
      if (hit) break;
    }
  }
  sim.bolts = sim.bolts.filter((b) => b.life > 0);
}
function stepGrenades(sim: Sim, dt: number, env: Env, events: Event[]) {
  const G = SHOOT.grenade;
  const keep: Grenade[] = [];
  for (const g of sim.grenades) {
    g.fuse -= dt;
    g.vh -= G.gravity * dt;
    let [nx, ny, nh] = [g.x + g.vx * dt, g.y + g.vy * dt, g.h + g.vh * dt];
    // a wall turns it back along the axis that was blocked
    if (env.blocks(nx, g.y, nh) || !env.walkable(nx, g.y)) { g.vx *= -G.bounce; nx = g.x; g.bounces++; }
    if (env.blocks(g.x, ny, nh) || !env.walkable(g.x, ny)) { g.vy *= -G.bounce; ny = g.y; g.bounces++; }
    const floor = env.floorAt(nx, ny);
    if (nh <= floor) {
      nh = floor;
      g.vh = Math.abs(g.vh) > 1.5 ? -g.vh * G.bounce : 0;
      g.vx *= G.friction; g.vy *= G.friction;
      g.bounces++;
    }
    // (one that bursts on impact: once it strikes the ground or a wall, or comes to a body of the other side)
    const struck = g.impact && (g.bounces > 0 || sim.units.some((u) => alive(u) && u.side !== g.side && u.id !== g.owner && Math.hypot(u.x - nx, u.y - ny) < SHOOT.radius + 0.15 && nh >= u.h && nh <= u.h + heightOf(u)));
    g.x = nx; g.y = ny; g.h = nh;
    if (g.fuse <= 0 || struck) {
      if (g.snare !== undefined) { snareAt(sim, g, events); continue; }
      blow(sim, g, g.kind, g.owner, env, events);
      continue;
    }
    keep.push(g);
  }
  sim.grenades = keep;
}
// A burst at a point: a grenade's, a mine's or charge's (a charge's in a cone the way it was set facing), a rocket's
function blow(sim: Sim, at: { x: number; y: number; h: number }, kind: GrenadeKind, ownerId: string, env: Env, events: Event[], facing?: number) {
  events.push({ type: "explode", x: at.x, y: at.y, h: at.h, radius: kind.radius, kind: kind.type });
  noise(sim, at.x, at.y, 24, events);
  const owner = sim.units.find((u) => u.id === ownerId);
  for (const u of sim.units) {
    if (!alive(u)) continue;
    const d = Math.hypot(u.x - at.x, u.y - at.y, (u.h + 0.6) - at.h);
    if (d > kind.radius + SHOOT.radius) continue;
    if (kind.cone && facing !== undefined) {
      const [fx, fy] = dirOf(facing);
      const flat = Math.hypot(u.x - at.x, u.y - at.y);
      if (flat > 0.5 && Math.acos(clamp(((u.x - at.x) * fx + (u.y - at.y) * fy) / flat, -1, 1)) > 0.5) continue;
    }
    // A wall between the burst and the body shelters it
    if (!sees(env, { x: at.x, y: at.y, h: at.h }, { x: u.x, y: u.y, h: u.h }, 0.3)) continue;
    const reach = d / (kind.radius + SHOOT.radius);
    const fall = reach <= SHOOT.grenade.near ? 1 : 1 - (1 - SHOOT.grenade.edge) * ((reach - SHOOT.grenade.near) / (1 - SHOOT.grenade.near));
    // (a burst throws those by it off balance, a strong one off their feet)
    if (kind.damage > 0 && !kind.cone && FORCEFUL.test(kind.type)) nudge(u, u.x - at.x, u.y - at.y, SHOOT.balance.blast * (2 * fall - 1) * Math.min(1.2, kind.damage / 12));
    afflict(sim, u, kind, events);
    if (kind.damage > 0) hurt(sim, u, kind.damage * fall * (u.evade ? 0.5 : 1), kind.type, owner, events, { x: u.x, y: u.y, h: u.h + 0.7 });
    // (the mount is in it with its rider)
    if (kind.damage > 0) hurtMount(u, kind.damage * fall, events, { x: u.x, y: u.y, h: u.h + 0.5 });
  }
  // (the loose pieces in the burst break: whole damage near, half at the edge)
  for (const o of sim.props ?? []) {
    if (o.gone || o.hp === undefined || (kind.cone && facing !== undefined)) continue;
    const d = Math.hypot(o.x + o.w / 2 - at.x, o.y + o.d / 2 - at.y);
    if (d <= kind.radius + Math.max(o.w, o.d) / 2) hurtProp(sim, o, kind.damage * (d <= kind.radius * SHOOT.grenade.near ? 1 : SHOOT.grenade.edge), env, events, ownerId);
  }
  if (kind.lingers) sim.fields.push({ id: sim.seq++, owner: ownerId, x: at.x, y: at.y, h: env.floorAt(at.x, at.y), radius: kind.lingerRadius ?? kind.radius, t: kind.lingers, dps: kind.dps ?? 1, type: kind.lingerRadius ? "fire" : kind.type, ...(kind.poison ? { poison: kind.poison } : {}) });
}

// ---- How it ends -----------------------------------------------------------------------------------------------------------------
export type Result = "ongoing" | "victory" | "down";
export function resultOf(sim: Sim): Result {
  if (playersOf(sim).every((p) => p.dead || p.hp <= 0 || p.mode === "gone")) return "down";
  return foesLeft(sim).length === 0 ? "victory" : "ongoing";
}
// Rounds the fight counts as (the game's clock runs a minute to ten rounds of six seconds)
export const roundsOf = (sim: Sim) => Math.max(1, Math.ceil(sim.time / 6));

// ---- Where everyone starts ---------------------------------------------------------------------------------------------------------
// Puts each foe and companion on ground a body can stand on, so that a fight can always be won: one with no place of its own (an open
// field has no plan) stands about nine squares ahead of the party; one in a square the map calls a wall (a sentry in a room above the
// street, a post inside a building) comes out to the nearest free square. No two stand in the same square.
export function placeUnits(sim: Sim, env: Env, around: { x: number; y: number; facing: number }): void {
  const taken: { x: number; y: number }[] = [{ x: around.x, y: around.y }];
  const free = (x: number, y: number) => env.walkable(x, y) && taken.every((t) => Math.hypot(t.x - x, t.y - y) > 0.9);
  for (const u of sim.units) {
    if (u.side === "player") continue;
    const placed = Number.isFinite(u.x) && Number.isFinite(u.y);
    if (placed && free(u.x, u.y)) {
      u.h = env.floorAt(u.x, u.y);
      taken.push({ x: u.x, y: u.y });
      continue;
    }
    const [fx, fy] = dirOf(around.facing);
    const from = placed ? { x: u.x, y: u.y } : { x: around.x + fx * 9, y: around.y + fy * 9 };
    let best: { x: number; y: number } | null = null;
    for (let r = 0.5; r <= 18 && !best; r += 0.5) {
      for (let k = 0; k < 16 && !best; k++) {
        const a = (k / 16) * Math.PI * 2 + r;
        const [x, y] = [Math.floor(from.x + Math.sin(a) * r) + 0.5, Math.floor(from.y + Math.cos(a) * r) + 0.5];
        if (free(x, y)) best = { x, y };
      }
    }
    // (nowhere at all: beside the party, so that the fight can still be fought and ended)
    u.x = best?.x ?? around.x + 1;
    u.y = best?.y ?? around.y;
    u.h = env.floorAt(u.x, u.y);
    taken.push({ x: u.x, y: u.y });
  }
}

// ---- The co-op shared fight (2026-11-16, batch G; design approved by the user: design-G-coop.md) ----------------------------------------------
// The co-op server (server/coop.ts) runs one sim for every member in the place, at 20 steps a second: each member's screen sends where it stands
// and what it pressed (`Command`), the server plays them for that member (`applyCommand`, through `withActor`) and steps the sim, and every member
// is sent the field as it is (`snapOf`) to draw. The walls are the map's own, baked once by the member who began it (`bakeGrid`, `gridEnv`).
type Spot = { x: number; y: number; h: number };
export type Command =
  | { k: "fire"; from: Spot; to: Spot; moving: boolean; airborne: boolean }
  | { k: "swing" }
  | { k: "block"; on: boolean }
  | { k: "reload" }
  | { k: "power"; i: number; aim?: Spot | null }
  | { k: "gear"; name: string; aim?: Spot | null }
  | { k: "throw"; name: string; from: Spot; to: Spot }
  | { k: "crouch"; on: boolean }
  | { k: "aim"; on: boolean; to?: Spot | null };
// One command for one member: what it did, or why not (a gear used is taken from their belt here: `used` counts it by name)
export function applyCommand(sim: Sim, id: string, cmd: Command, env: Env, events: Event[], opts: { gear?: FightGear[]; used?: Record<string, number>; place?: (x: number, y: number) => boolean } = {}): string {
  if (!sim.units.some((u) => u.side === "player" && u.id === id)) return "";
  return withActor(sim, id, () => {
    const p = playerOf(sim);
    const belt = opts.gear ?? [];
    const spend = (g: FightGear) => {
      g.count--;
      if (opts.used) {
        const key = g.pool ? `feature:${g.pool}` : g.keep ? "" : g.name;
        if (key) opts.used[key] = (opts.used[key] ?? 0) + 1;
      }
      if (g.pool) for (const o of belt) if (o !== g && o.pool === g.pool) o.count = Math.max(0, o.count - 1);
    };
    switch (cmd.k) {
      case "fire": return firePlayer(sim, cmd.from, cmd.to, events, cmd.moving, cmd.airborne) ? "" : "no";
      case "swing": return swingPlayer(sim, events) ? "" : "no";
      case "block": setBlock(sim, cmd.on); return "";
      case "reload": return reloadPlayer(sim, events) ? "" : "no";
      case "crouch": p.crouch = cmd.on; return "";
      case "aim": p.aimHeld = cmd.on; if (cmd.to) sim.aim = cmd.to; return "";
      case "power": return castPower(sim, cmd.i, env, events, cmd.aim, opts.place);
      case "gear": {
        const g = belt.find((x) => x.name === cmd.name && x.count > 0);
        if (!g) return `No ${cmd.name} left`;
        const why = applyGear(sim, g, env, events, cmd.aim, opts.place);
        if (!why) spend(g);
        return why === KEPT ? "" : why;
      }
      case "throw": {
        const g = belt.find((x) => x.name === cmd.name && x.count > 0 && x.act.act === "throw");
        if (!g || g.act.act !== "throw") return "You carry no grenades";
        throwGrenade(sim, g.act.blast, cmd.from, cmd.to);
        spend(g);
        return "";
      }
    }
  });
}

// The map's walls as the server keeps them: for each square of a box round the fight, whether a body can stand there, its floor (twentieths of a
// square) and how high what stands on it stops a shot (-1 nothing; a counter's 0.9 over the floor; a wall's 4; a building's top)
export interface Grid { x0: number; y0: number; w: number; h: number; walk: string; floor: number[]; top: number[] }
export function bakeGrid(env: Env, x0: number, y0: number, w: number, h: number): Grid {
  const walk: string[] = [];
  const floor: number[] = [];
  const top: number[] = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const [x, y] = [x0 + i + 0.5, y0 + j + 0.5];
    const f = env.floorAt(x, y);
    walk.push(env.walkable(x, y) ? "1" : "0");
    floor.push(Math.round(f * 20));
    // (how high it stops a shot: the first of a ladder of heights it does not stop, then halved to a twentieth of a square; nothing, or a tower)
    let t = -1;
    if (env.blocks(x, y, f + 0.02)) {
      const ladder = [0.5, 1, 2, 4, 8, 60];
      const free = ladder.findIndex((up) => !env.blocks(x, y, f + up));
      if (free < 0) t = f + 999;
      else {
        let [lo, hi] = [free ? ladder[free - 1] : 0.02, ladder[free]];
        while (hi - lo > 0.025) { const mid = (lo + hi) / 2; if (env.blocks(x, y, f + mid)) lo = mid; else hi = mid; }
        t = f + hi;
      }
    }
    top.push(t < 0 ? -1 : Math.round(t * 20));
  }
  return { x0, y0, w, h, walk: walk.join(""), floor, top };
}
export function gridEnv(g: Grid): Env {
  const at = (x: number, y: number) => {
    const [i, j] = [Math.floor(x) - g.x0, Math.floor(y) - g.y0];
    return i >= 0 && j >= 0 && i < g.w && j < g.h ? j * g.w + i : -1;
  };
  return {
    walkable: (x, y) => { const k = at(x, y); return k >= 0 && g.walk[k] === "1"; },
    floorAt: (x, y) => { const k = at(x, y); return k >= 0 ? g.floor[k] / 20 : 0; },
    blocks: (x, y, h) => { const k = at(x, y); return k < 0 ? h < 4 : g.top[k] >= 0 && h < g.top[k] / 20; },
  };
}

// What a member is sent of the field (each step's few): every unit (their own whole; the others without what only the server needs), what flies,
// burns and lies set, the loose pieces, the events since the last, and how it stands
export interface Snap { t: number; units: Unit[]; bolts: Bolt[]; grenades: Grenade[]; mines: Mine[]; fields: Field[]; props?: Prop[]; events: Event[]; result: Result; jammed?: boolean; lit?: boolean; eye?: Sim["eye"] }
const round2 = (n: number) => Math.round(n * 100) / 100;
export function snapOf(sim: Sim, events: Event[], forId: string): Snap {
  const units = sim.units.map((u) => {
    if (u.id === forId) return u;
    const { powers: _p, kit: _k, path: _path, struck: _s, channel: _c, once: _o, knack: _kn, ...rest } = u;
    return { ...rest, x: round2(u.x), y: round2(u.y), h: round2(u.h), facing: round2(u.facing) } as Unit;
  });
  return { t: round2(sim.time), units, bolts: sim.bolts, grenades: sim.grenades, mines: sim.mines, fields: sim.fields, ...(sim.props ? { props: sim.props } : {}), events, result: resultOf(sim), ...(sim.jammed ? { jammed: true } : {}), ...(sim.lit ? { lit: true } : {}), ...(sim.eye ? { eye: sim.eye } : {}) };
}
// A member's screen takes the field as the server has it (its own sim object is kept, so what it holds on to stays good)
export function applySnap(sim: Sim, snap: Snap) {
  sim.time = snap.t;
  sim.units = snap.units;
  sim.bolts = snap.bolts;
  sim.grenades = snap.grenades;
  sim.mines = snap.mines;
  sim.fields = snap.fields;
  if (snap.props) sim.props = snap.props;
  sim.jammed = snap.jammed;
  sim.lit = snap.lit;
  sim.eye = snap.eye;
}
