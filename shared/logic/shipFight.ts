// Starship combat in turns (moved out of index.ts on 2026-12-09, the user's go-ahead to split the giant files a piece at a time): the books' ship fight on a
// grid, a ship's combatant and its turn, its weapons, shields and hull, and the refit at a port. The code is as it was. index.ts re-exports this file, so
// everything that imports these names from "@shared/logic" (or dogfight.ts and starshipInterior.ts, from "./index") is unchanged; this file imports index.ts
// for the ship sheet and the dice, as dogfight.ts does.
import { SHIPS, mod, sizeIndex, type ShipAbility, type ShipSheet } from "./index";
import type { ShipConditionName } from "./shipyard";

// ---- The fight

export const SHIP_SQUARE = 50;
// Facings, a step of 45 degrees clockwise from east
export const SHIP_FACINGS: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export interface ShipCombatant {
  id: string;
  name: string;
  side: "party" | "foe";
  sheet: ShipSheet;
  hull: number;
  shield: number;
  hullDiceLeft: number;
  shieldDiceLeft: number;
  systemDamage: number;
  slowed: number;
  ionized: boolean;
  disabled: boolean;
  stable: boolean;
  destroyed: boolean;
  destruction: { successes: number; failures: number };
  x: number;
  y: number;
  facing: number;
  // Flying speed left this turn, and the actions: crew that can act, and whether the helm has acted
  speedLeft: number;
  speedBonus: number;
  actions: number;
  actionsMax: number;
  helmUsed: boolean;
  gunners: number;
  fired: number[];
  ammo: Record<number, number>;
  boosts: { engines: number; shields: number; weapons: number };
  // Effects that last until the ship's next turn
  evading: boolean;
  flew: boolean;
  weaponsBoosted: boolean;
  directed: boolean;
  interfered: boolean;
  attackRun: boolean;
  movedToward: number;
  initiative: number;
  // The party's ship's crew actions per turn beyond the character's
  crew: number;
  fled: boolean;
  // Conditions (Starships of the Galaxy, appendix A) and the turns of its own they last; the crew actions of its modifications used
  // (by name), whether its crew has used the free action of a tuned system this turn, its reaction this round, and the backups and
  // flares spent
  conds?: { name: ShipConditionName; turns: number }[];
  specialUses?: Record<string, number>;
  bonusUsed?: boolean;
  reacted?: boolean;
  backupUsed?: string[];
  flaresUsed?: number;
}
const hasCond = (s: Pick<ShipCombatant, "conds">, name: ShipConditionName) => (s.conds ?? []).some((c) => c.name === name);
const withCond = (s: ShipCombatant, name: ShipConditionName, turns = 1): ShipCombatant => {
  const conds = [...(s.conds ?? []).filter((c) => c.name !== name || name === "slowed"), { name, turns }];
  return { ...s, conds, ionized: s.ionized || name === "ionized", disabled: s.disabled || name === "disabled" };
};
// A ship's saving throw: its ability modifier, its proficiency if it is proficient in that save (a Resilient system), an enhanced
// shield's bonus to Strength, Dexterity and Constitution saves; stunned it fails Strength and Dexterity saves; flares give advantage on
// a Dexterity save while they last (a use a tier)
function shipSaveRoll(ship: ShipCombatant, ability: ShipAbility, rng: () => number, adv = 0): { total: number; d: number; auto?: "fail"; flare?: boolean } {
  if (hasCond(ship, "stunned") && (ability === "strength" || ability === "dexterity")) return { total: -99, d: 0, auto: "fail" };
  const flare = ability === "dexterity" && !!ship.sheet.flares && (ship.flaresUsed ?? 0) < Math.max(1, ship.sheet.tier);
  const mode = adv + (flare ? 1 : 0) - (ship.systemDamage >= 3 ? 1 : 0);
  const a = dieRoll(20, rng);
  const b = mode ? dieRoll(20, rng) : a;
  const d = mode > 0 ? Math.max(a, b) : mode < 0 ? Math.min(a, b) : a;
  const bonus = mod(ship.sheet.abilities[ability]) + ((ship.sheet.saveProficient ?? []).includes(ability) ? ship.sheet.proficiency : 0) + (["strength", "dexterity", "constitution"].includes(ability) ? ship.sheet.saveBonus ?? 0 : 0);
  return { total: d + bonus, d, flare };
}

export interface ShipFight {
  width: number;
  height: number;
  ships: ShipCombatant[];
  turn: number;
  round: number;
  log: string[];
  outcome: null | "victory" | "destroyed" | "fled" | "disabled";
  // Squares of asteroids or debris (difficult terrain)
  hazards: { x: number; y: number }[];
}

// Creates a ship in the fight at a place, facing a way
export function shipCombatant(id: string, side: "party" | "foe", sheet: ShipSheet, at: { x: number; y: number; facing: number }, crew = 0, hull?: number, gunners = crew): ShipCombatant {
  return {
    id,
    name: sheet.name,
    side,
    sheet,
    hull: Math.max(0, Math.min(hull ?? sheet.hullMax, sheet.hullMax)),
    shield: sheet.shieldMax,
    hullDiceLeft: sheet.hullDice,
    shieldDiceLeft: sheet.shieldDice,
    systemDamage: 0,
    slowed: 0,
    ionized: false,
    disabled: false,
    stable: false,
    destroyed: false,
    destruction: { successes: 0, failures: 0 },
    ...at,
    speedLeft: sheet.speed,
    speedBonus: 0,
    actions: 1 + crew,
    actionsMax: 1 + crew,
    helmUsed: false,
    gunners,
    fired: [],
    ammo: Object.fromEntries(sheet.weapons.map((w, i) => [i, w.ammo ?? 0])),
    boosts: { engines: 0, shields: 0, weapons: 0 },
    evading: false,
    flew: false,
    weaponsBoosted: false,
    directed: false,
    interfered: false,
    attackRun: false,
    movedToward: 0,
    initiative: 0,
    crew,
    fled: false,
    conds: [],
    specialUses: {},
  };
}

const dieRoll = (n: number, rng: () => number) => Math.floor(rng() * n) + 1;
const rollDice = (expr: string, rng: () => number, crit = false) => {
  const m = expr.match(/^(\d+)d(\d+)$/);
  if (!m) return Number(expr) || 0;
  const n = Number(m[1]) * (crit ? 2 : 1);
  let total = 0;
  for (let i = 0; i < n; i++) total += dieRoll(Number(m[2]), rng);
  return total;
};

// Feet between two squares: a straight square is 50, a diagonal 75 on average (50, then 100)
export function shipFeet(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  const diagonal = Math.min(dx, dy);
  return (Math.max(dx, dy) - diagonal) * SHIP_SQUARE + diagonal * 75;
}

// The angle between a ship's facing and the direction of a target, in degrees
export function bearingOff(ship: { x: number; y: number; facing: number }, target: { x: number; y: number }): number {
  const [fx, fy] = SHIP_FACINGS[ship.facing];
  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  if (!dx && !dy) return 0;
  const a = Math.atan2(fy, fx);
  const b = Math.atan2(dy, dx);
  let d = Math.abs(a - b);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return (d * 180) / Math.PI;
}

// Speed a ship has now: its role's, with slowed levels and what boosts and bad systems do to it
export function shipSpeed(c: ShipCombatant): number {
  const slowedNow = c.slowed + (c.conds ?? []).filter((x) => x.name === "slowed").length + (hasCond(c, "stunned") || hasCond(c, "tractored") ? 4 : 0);
  const levels = Math.max(slowedNow, c.systemDamage >= 2 ? Math.max(slowedNow, 1) : 0);
  const slow = [0, 150, 250, 300][Math.min(3, levels)] ?? 0;
  if (c.disabled || levels >= 4) return 0;
  return Math.max(0, c.sheet.speed + c.speedBonus - slow);
}

// The ships (but not the one asked of) standing in a square
const occupied = (fight: ShipFight, x: number, y: number, except?: string) => fight.ships.some((s) => !s.destroyed && !s.fled && s.id !== except && s.x === x && s.y === y);

// Where a ship can get to this turn and what each place costs: forward a square in its facing (50 feet,
// 75 on a diagonal), turning 45 degrees for half the turning speed; it cannot end on another ship.
export function shipReach(fight: ShipFight, id: string, free90 = false): Map<string, { cost: number; facing: number; from?: string; steps: number }> {
  const ship = fight.ships.find((s) => s.id === id)!;
  const key = (x: number, y: number, f: number) => `${x},${y},${f}`;
  const best = new Map<string, { cost: number; facing: number; from?: string; steps: number }>();
  const start = key(ship.x, ship.y, ship.facing);
  best.set(start, { cost: 0, facing: ship.facing, steps: 0 });
  const queue: { x: number; y: number; f: number; cost: number; steps: number }[] = [{ x: ship.x, y: ship.y, f: ship.facing, cost: 0, steps: 0 }];
  const turn = ship.sheet.turning / 2;
  const limit = ship.speedLeft;
  const hazard = (x: number, y: number) => fight.hazards.some((h) => h.x === x && h.y === y);
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const at = queue.shift()!;
    if ((best.get(key(at.x, at.y, at.f))?.cost ?? Infinity) < at.cost) continue;
    const moves: { x: number; y: number; f: number; cost: number }[] = [];
    // Forward
    const [dx, dy] = SHIP_FACINGS[at.f];
    const step = (dx && dy ? 75 : 50) * (hazard(at.x + dx, at.y + dy) ? 2 : 1);
    if (at.x + dx >= 0 && at.y + dy >= 0 && at.x + dx < fight.width && at.y + dy < fight.height) moves.push({ x: at.x + dx, y: at.y + dy, f: at.f, cost: step });
    // Turning a step either way
    for (const t of [-1, 1]) moves.push({ x: at.x, y: at.y, f: (at.f + t + 8) % 8, cost: turn });
    for (const m of moves) {
      const cost = at.cost + m.cost;
      if (cost > limit) continue;
      const k = key(m.x, m.y, m.f);
      if ((best.get(k)?.cost ?? Infinity) <= cost) continue;
      best.set(k, { cost, facing: m.f, from: key(at.x, at.y, at.f), steps: at.steps + 1 });
      queue.push({ x: m.x, y: m.y, f: m.f, cost, steps: at.steps + 1 });
    }
  }
  void free90;
  // Only the places a ship may end on: the cheapest way to each square, with the facing that costs least
  const squares = new Map<string, { cost: number; facing: number; from?: string; steps: number }>();
  best.forEach((v, k) => {
    const [x, y] = k.split(",").map(Number);
    if (occupied(fight, x, y, id)) return;
    const sq = `${x},${y}`;
    if (!squares.has(sq) || squares.get(sq)!.cost > v.cost) squares.set(sq, { ...v, from: k });
  });
  return squares;
}

// Moves a ship to a square it can reach, with the facing of the cheapest way there
export function shipMove(fight: ShipFight, id: string, x: number, y: number, facing?: number): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  if (!ship || ship.disabled || ship.destroyed || (ship.speedLeft <= 0)) return fight;
  const reach = shipReach(fight, id);
  const found = reach.get(`${x},${y}`);
  if (!found || (found.cost === 0 && facing === undefined)) return fight;
  const toward = (a: ShipCombatant) => Math.max(0, shipFeet(a, { x, y }));
  const feet = found.cost;
  const moved = shipFeet(ship, { x, y });
  let end = facing ?? found.facing;
  // Facing in the direction of travel when the way there leaves it free
  if (facing === undefined && (x !== ship.x || y !== ship.y)) {
    const dx = Math.sign(x - ship.x);
    const dy = Math.sign(y - ship.y);
    const direct = SHIP_FACINGS.findIndex(([a, b]) => a === dx && b === dy);
    if (direct >= 0 && direct === found.facing) end = direct;
  }
  void toward;
  return {
    ...fight,
    ships: fight.ships.map((s) => (s.id === id ? { ...s, x, y, facing: end, speedLeft: Math.max(0, s.speedLeft - feet), movedToward: s.movedToward + (moved > 0 ? moved : 0) } : s)),
    log: [...fight.log, `${ship.name} moves ${feet} ft.`],
  };
}

// Turns a ship a step (45 degrees) either way for half its turning speed
export function shipTurn(fight: ShipFight, id: string, steps: number): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  if (!ship || ship.disabled || ship.destroyed) return fight;
  const cost = (ship.sheet.turning / 2) * Math.abs(steps);
  if (cost > ship.speedLeft) return fight;
  return { ...fight, ships: fight.ships.map((s) => (s.id === id ? { ...s, facing: (s.facing + steps + 80) % 8, speedLeft: s.speedLeft - cost } : s)) };
}

// What a damage type does to shields and to hull, as halves (0.5), none (0) or all (1)
const SHIELD_FACTOR: Record<string, number> = { acid: 0.5, cold: 0.5, fire: 0.5, necrotic: 0.5, poison: 0, psychic: 0, sonic: 0 };
const HULL_FACTOR: Record<string, number> = { ion: 0.5, lightning: 0.5, necrotic: 0.5, poison: 0, psychic: 0, sonic: 0 };

// Damage dealt to a ship: its armor takes off the damage of an attack roll (at least 1 of it
// left), the shields take it first and then the hull. Returns the ship and what happened.
export function shipDamage(
  ship: ShipCombatant,
  amount: number,
  type: string,
  opts: { attack: boolean; crit?: boolean; disable?: boolean; sourceIon?: boolean } = { attack: true },
): { ship: ShipCombatant; shield: number; hull: number; note: string } {
  let raw = amount;
  if (opts.attack && ship.sheet.reduction > 0) raw = Math.max(1, raw - ship.sheet.reduction);
  // Resistance from a modification (an ablative or reactive layer, absorptive shielding): half again
  const fs = (SHIELD_FACTOR[type] ?? 1) * ((ship.sheet.shieldResist ?? []).includes(type) ? 0.5 : 1);
  const fh = (HULL_FACTOR[type] ?? 1) * ((ship.sheet.hullResist ?? []).includes(type) ? 0.5 : 1);
  let shield = ship.shield;
  let hull = ship.hull;
  let toShield = 0;
  let toHull = 0;
  let left = raw;
  if (shield > 0 && fs > 0) {
    const vsShield = Math.floor(left * fs);
    if (shield >= vsShield) {
      toShield = vsShield;
      shield -= vsShield;
      left = 0;
    } else {
      toShield = shield;
      left = left - Math.ceil(shield / fs);
      shield = 0;
    }
  } else if (shield > 0 && fs === 0) {
    left = 0;
  }
  if (left > 0 && fh > 0) {
    toHull = Math.floor(left * fh);
    hull = Math.max(0, hull - toHull);
  }
  const notes: string[] = [];
  // An emergency generator or a power backup: once, the crew's reaction keeps 1 point where there would be none
  const used = [...(ship.backupUsed ?? [])];
  if (ship.shield > 0 && shield === 0 && (ship.sheet.backup ?? []).includes("shield") && !used.includes("shield")) {
    shield = 1;
    used.push("shield");
    notes.push(`${ship.name}'s emergency generator holds its shields at 1.`);
  }
  if (ship.hull > 0 && hull === 0 && toHull - ship.hull < ship.sheet.hullMax && (ship.sheet.backup ?? []).includes("hull") && !used.includes("hull")) {
    hull = 1;
    used.push("hull");
    notes.push(`${ship.name}'s power backup keeps it flying with 1 hull point.`);
  }
  let next: ShipCombatant = { ...ship, shield, hull, backupUsed: used };
  if (ship.hull > 0 && hull === 0) {
    const overflow = toHull - ship.hull;
    const instant = overflow >= ship.sheet.hullMax;
    // A non-player ship explodes at 0 hull, unless it was only ion damage or the attacker chose to disable it
    if (instant || (ship.side === "foe" && !opts.disable && type !== "ion")) {
      next = { ...next, destroyed: true };
      notes.push(`${ship.name} is destroyed!`);
    } else {
      next = { ...next, disabled: true, stable: type === "ion" || !!opts.disable, systemDamage: next.systemDamage };
      notes.push(`${ship.name} is disabled${next.stable ? " and stable" : ""}.`);
    }
  } else if (ship.hull === 0 && toHull > 0 && !next.destroyed) {
    // Damage at 0 hull points: a level of system damage, two from a critical hit, destroyed if it equals the maximum
    next = { ...next, stable: false, systemDamage: Math.min(6, next.systemDamage + (opts.crit ? 2 : 1)) };
    if (toHull >= ship.sheet.hullMax || next.systemDamage >= 6) {
      next = { ...next, destroyed: true };
      notes.push(`${ship.name} is destroyed!`);
    }
  }
  return { ship: next, shield: toShield, hull: toHull, note: notes.join(" ") };
}

// Sets the turn up for a ship: speed and actions are its own again, what lasted to its turn ends, the
// shields regenerate by their rate (spending a shield die), and a ship at 0 hull makes a destruction save
export function startShipTurn(fight: ShipFight, id: string, rng: () => number): ShipFight {
  let log = [...fight.log];
  const ships = fight.ships.map((s) => {
    if (s.id !== id || s.destroyed || s.fled) return s;
    let ship: ShipCombatant = {
      ...s,
      speedLeft: 0,
      speedBonus: 0,
      // Shocked: the crew takes an action or a bonus action, not both (house rule: one action this turn); temporarily disabled: none
      actions: hasCond(s, "disabled") ? 0 : hasCond(s, "shocked") ? Math.min(1, s.actionsMax) : s.actionsMax,
      bonusUsed: hasCond(s, "shocked"),
      reacted: hasCond(s, "shocked"),
      helmUsed: false,
      fired: [],
      boosts: { engines: 0, shields: 0, weapons: 0 },
      evading: false,
      flew: false,
      weaponsBoosted: false,
      attackRun: false,
      movedToward: 0,
    };
    ship.speedLeft = shipSpeed(ship);
    // The shields come back by the regeneration rate, each time using a die; with system damage 4 they are halved
    if (ship.sheet.hasShield && ship.shield > 0 && ship.shieldDiceLeft > 0) {
      const max = Math.floor(ship.sheet.shieldMax / (ship.systemDamage >= 4 ? 2 : 1));
      const rate = Math.max(1, Math.floor(ship.sheet.shieldRegen / (ship.systemDamage >= 4 ? 2 : 1)));
      const back = Math.min(rate, max - ship.shield);
      if (back > 0) {
        ship = { ...ship, shield: ship.shield + back, shieldDiceLeft: ship.shieldDiceLeft - 1 };
        log.push(`${ship.name}'s shields regenerate ${back}.`);
      }
    }
    // A ship at 0 hull points that is not stable makes a destruction saving throw: 10 or higher succeeds
    if (ship.hull === 0 && ship.disabled && !ship.stable) {
      const d = dieRoll(20, rng);
      if (d === 20) {
        ship = { ...ship, hull: 1, disabled: false, destruction: { successes: 0, failures: 0 } };
        log.push(`${ship.name}: a destruction save of 20: 1 hull point, back in the fight.`);
      } else {
        const d2 = ship.destruction;
        const failures = d2.failures + (d === 1 ? 2 : d < 10 ? 1 : 0);
        const successes = d2.successes + (d >= 10 ? 1 : 0);
        ship = { ...ship, destruction: { successes, failures }, systemDamage: Math.min(6, ship.systemDamage + (d < 10 ? (d === 1 ? 2 : 1) : 0)) };
        log.push(`${ship.name}: destruction save ${d}, ${d >= 10 ? "success" : d === 1 ? "two failures" : "failure"} (${successes} of 3, system damage ${ship.systemDamage}).`);
        if (successes >= 3) ship = { ...ship, stable: true };
        if (ship.systemDamage >= 6) {
          ship = { ...ship, destroyed: true };
          log.push(`${ship.name}'s primary systems fail: it is lost.`);
        }
      }
    }
    return ship;
  });
  return { ...fight, ships, log };
}

// Whether the fight is over, and how for the party
export function shipOutcome(fight: ShipFight): ShipFight["outcome"] {
  const party = fight.ships.filter((s) => s.side === "party");
  const foes = fight.ships.filter((s) => s.side === "foe");
  if (party.every((s) => s.destroyed)) return "destroyed";
  if (party.every((s) => s.fled || s.destroyed)) return "fled";
  if (foes.every((s) => s.destroyed || s.fled || s.disabled)) return "victory";
  if (party.every((s) => s.disabled || s.destroyed || s.fled)) return "disabled";
  return null;
}

// The active ship's turn passes to the next ship that can act; a new round begins when everyone has had theirs
export function endShipTurn(fight: ShipFight, rng: () => number): ShipFight {
  // What lasts "until the end of its next turn" (or for some of its turns) counts down as the turn ends
  const ending = fight.ships[fight.turn];
  if (ending?.conds?.length) {
    const conds = ending.conds.map((c) => ({ ...c, turns: c.turns - 1 })).filter((c) => c.turns > 0);
    const back = { ...ending, conds, ionized: conds.some((c) => c.name === "ionized"), disabled: ending.disabled && (ending.hull === 0 || conds.some((c) => c.name === "disabled")) };
    fight = { ...fight, ships: fight.ships.map((s) => (s.id === ending.id ? back : s)) };
  }
  const order = fight.ships;
  let turn = fight.turn;
  let round = fight.round;
  let next = fight;
  for (let i = 0; i < order.length; i++) {
    turn += 1;
    if (turn >= order.length) {
      turn = 0;
      round += 1;
    }
    const s = order[turn];
    if (!s.destroyed && !s.fled) break;
  }
  next = { ...fight, turn, round };
  const id = order[turn].id;
  next = startShipTurn(next, id, rng);
  const outcome = shipOutcome(next);
  return { ...next, outcome };
}

export interface ShipAttackOutcome {
  fight: ShipFight;
  hit: boolean;
  line: string;
}

// A weapon fired at a target: arc and range, the roll (or the target's saving throw for missiles and
// bombs), damage by the book's rules. `fromHelm` is the helm's crewmember firing (disadvantage with
// primary and secondary weapons unless an Attack Run or Dogfight, or a gunner fires).
export function shipFire(fight: ShipFight, shooterId: string, weaponIndex: number, targetId: string, rng: () => number, opts: { disable?: boolean; gunner?: boolean } = {}): ShipAttackOutcome {
  const shooter = fight.ships.find((s) => s.id === shooterId);
  let target = fight.ships.find((s) => s.id === targetId);
  const weapon = shooter?.sheet.weapons[weaponIndex];
  const fail = (line: string): ShipAttackOutcome => ({ fight: { ...fight, log: [...fight.log, line] }, hit: false, line });
  if (!shooter || !target || !weapon) return { fight, hit: false, line: "" };
  if (shooter.disabled || shooter.destroyed) return fail(`${shooter.name} cannot fire.`);
  if (shooter.fired.includes(weaponIndex)) return fail(`${weapon.name} has fired this turn.`);
  if (shooter.actions <= 0) return fail(`${shooter.name} has no action left.`);
  if ((weapon.ammo ?? 1) > 0 && weapon.ammo !== undefined && (shooter.ammo[weaponIndex] ?? 0) <= 0) return fail(`${weapon.name} is out of ammunition.`);
  const feet = shipFeet(shooter, target);
  const bearing = bearingOff(shooter, target);
  const forwardOk = weapon.arc === "turret" || bearing <= 45.01 || shooter.attackRun;
  if (!forwardOk) return fail(`${target.name} is outside the forward arc of ${weapon.name}.`);
  if (feet > weapon.far) return fail(`${target.name} is ${feet} ft. away, beyond ${weapon.far} ft.`);
  // Huge and larger ships' secondary weapons cannot be brought on small ships
  const bigShooter = sizeIndex(shooter.sheet.size) >= sizeIndex("Huge");
  if (bigShooter && weapon.category === "Secondary" && sizeIndex(target.sheet.size) <= sizeIndex("Small")) return fail(`${weapon.name} cannot target a ship that small.`);
  const proficiency = shooter.sheet.proficiency;
  const wis = mod(shooter.sheet.abilities.wisdom);
  const str = mod(shooter.sheet.abilities.strength);
  const badSystems = shooter.systemDamage >= 3 || shooter.ionized;
  let log = [...fight.log];
  let ships = fight.ships.map((s) => (s.id === shooterId ? { ...s, fired: [...s.fired, weaponIndex], actions: s.actions - 1, directed: false, interfered: false, ammo: { ...s.ammo, [weaponIndex]: weapon.ammo !== undefined ? (s.ammo[weaponIndex] ?? 0) - 1 : s.ammo[weaponIndex] } } : s));
  let adv = false;
  let dis = false;
  const reasons: string[] = [];
  if (shooter.directed) { adv = true; reasons.push("directed"); }
  if (shooter.interfered) { dis = true; reasons.push("interfered with"); }
  if (badSystems) { dis = true; reasons.push("systems damaged"); }
  if (shooter.evading || shooter.flew) { dis = true; reasons.push("busy flying"); }
  if (target.evading) { dis = true; reasons.push("target evading"); }
  if (feet <= SHIP_SQUARE && weapon.category !== "Quaternary") { dis = true; reasons.push("within 50 ft."); }
  if (weapon.category === "Secondary" && feet < weapon.near) { dis = true; reasons.push("inside close range"); }
  if ((weapon.category === "Primary" || weapon.category === "Tertiary") && feet > weapon.near && weapon.category === "Primary") { dis = true; reasons.push("beyond normal range"); }
  // The helm firing a primary or secondary weapon has disadvantage, unless it is an attack run or a gunner is at the gun
  if (!opts.gunner && !weapon.helmFree && (weapon.category === "Primary" || weapon.category === "Secondary") && !shooter.attackRun) { dis = true; reasons.push("fired from the helm"); }
  if (hasCond(shooter, "blinded")) { dis = true; reasons.push("blinded"); }
  if (hasCond(target, "blinded") || hasCond(target, "stunned")) { adv = true; reasons.push(`target ${hasCond(target, "stunned") ? "stunned" : "blinded"}`); }
  const mode = Number(adv) - Number(dis);
  const roll = () => {
    const a = dieRoll(20, rng);
    if (!mode) return a;
    const b = dieRoll(20, rng);
    return mode > 0 ? Math.max(a, b) : Math.min(a, b);
  };
  const cover = target.disabled ? 0 : 0;
  let hit = false;
  let amount = 0;
  let line = "";
  const keenAt = 20 - weapon.keen;
  // Gauss rounds: a damage die of 1 or 2 is rolled again (once)
  const rollWeapon = (crit: boolean) => {
    if (!weapon.rerollLow) return rollDice(weapon.dice, rng, crit);
    const m = weapon.dice.match(/^(\d+)d(\d+)$/);
    if (!m) return rollDice(weapon.dice, rng, crit);
    let total = 0;
    for (let i = 0; i < Number(m[1]) * (crit ? 2 : 1); i++) {
      const r = dieRoll(Number(m[2]), rng);
      total += r <= 2 ? dieRoll(Number(m[2]), rng) : r;
    }
    return total;
  };
  const damageRoll = (crit: boolean) => {
    let n = rollWeapon(crit);
    if (shooter.weaponsBoosted) n = Math.max(n, rollWeapon(crit));
    return n + (weapon.damageBonus ?? 0) + (weapon.category === "Primary" || weapon.category === "Secondary" ? str : 0) + (weapon.heavy && str > 0 ? Math.max(1, Math.ceil(str / 2)) : 0);
  };
  let attacked: ShipCombatant = target;
  if (weapon.category === "Primary" || weapon.category === "Secondary") {
    const d = roll();
    const total = d + proficiency + wis + (weapon.attackBonus ?? 0);
    const natural = d >= keenAt;
    // Reinforced plating Mk III: a critical hit against the ship is a normal hit
    const crit = natural && !target.sheet.noCrit;
    hit = d !== 1 && (natural || total >= target.sheet.ac + cover);
    line = `${shooter.name} fires ${weapon.name} at ${target.name} (${d} + ${proficiency + wis + (weapon.attackBonus ?? 0)} = ${total} against AC ${target.sheet.ac}${reasons.length ? `; ${reasons.join(", ")}` : ""})`;
    if (hit) {
      amount = Math.max(1, damageRoll(crit));
      const result = shipDamage(target, amount, weapon.damageType, { attack: true, crit, disable: opts.disable });
      attacked = result.ship;
      line += ` and hits for ${result.shield} on the shields${result.hull ? ` and ${result.hull} on the hull` : ""}${crit ? " (critical)" : natural ? " (a critical turned by its plating)" : ""}. ${result.note}`.trimEnd();
      // Ionizing, shocking, stunning or blinding rounds: on a critical hit a Constitution save (DC 8 + proficiency + Strength) or the condition
      if (natural && weapon.onCrit && !attacked.destroyed) {
        const dc = 8 + proficiency + str;
        const sizeDiff = sizeIndex(target.sheet.size) - sizeIndex(shooter.sheet.size);
        const save = shipSaveRoll(attacked, "constitution", rng, sizeDiff > 0 ? 1 : sizeDiff < 0 ? -1 : 0);
        if (save.auto === "fail" || save.total < dc) {
          attacked = withCond(attacked, weapon.onCrit, 1);
          line += ` ${target.name} is ${weapon.onCrit} (Constitution ${save.auto ? "fails" : save.total} against DC ${dc}).`;
        } else line += ` ${target.name} resists being ${weapon.onCrit} (Constitution ${save.total} against DC ${dc}).`;
      }
      // A feedback shield strikes back at the ship that hit it, with the crew's reaction
      if (target.sheet.feedback && !target.reacted && target.shield > 0 && !attacked.destroyed) {
        const back = rollDice(target.sheet.feedback, rng);
        const fb = shipDamage(ships.find((x) => x.id === shooterId)!, back, weapon.damageType, { attack: false });
        ships = ships.map((x) => (x.id === shooterId ? fb.ship : x));
        attacked = { ...attacked, reacted: true };
        line += ` Its feedback shield strikes back: ${back} ${weapon.damageType}. ${fb.note}`.trimEnd();
      }
    } else line += " and misses.";
  } else {
    // Missiles, torpedoes and bombs: a saving throw against the weapon's DC, half damage on a success
    const dc = weapon.save?.dc ?? 8 + proficiency + wis;
    const sizeDiff = sizeIndex(shooter.sheet.size) - sizeIndex(target.sheet.size);
    const saveAdv = sizeDiff >= 2 || (feet > weapon.near && weapon.category === "Tertiary");
    const saveDis = sizeDiff <= -2 || mode > 0;
    const ability = (weapon.save?.ability ?? "dexterity") as ShipAbility;
    const sv = shipSaveRoll(target, ability, rng, Number(saveAdv) - Number(saveDis));
    if (sv.flare) {
      target = { ...target, flaresUsed: (target.flaresUsed ?? 0) + 1 };
      attacked = target;
    }
    const d = sv.total;
    const bonus = 0;
    const saved = sv.auto !== "fail" && (target.evading ? d + 5 >= dc : d >= dc);
    const full = rollDice(weapon.dice, rng, false);
    amount = saved ? Math.floor(full / 2) : full;
    hit = !saved;
    line = `${shooter.name} launches ${weapon.ammoName ?? weapon.name} at ${target.name}: ${ability.slice(0, 3).toUpperCase()} save ${d + bonus} against DC ${dc}, ${saved ? "saves" : "fails"}`;
    if (amount > 0) {
      const result = shipDamage(target, amount, weapon.damageType, { attack: false, disable: opts.disable });
      attacked = result.ship;
      line += `, ${result.shield} on the shields${result.hull ? ` and ${result.hull} on the hull` : ""}. ${result.note}`.trimEnd();
    } else line += ".";
  }
  ships = ships.map((s) => (s.id === targetId ? attacked : s));
  log.push(line);
  const next: ShipFight = { ...fight, ships, log };
  return { fight: { ...next, outcome: shipOutcome(next) }, hit, line };
}

export type ShipHelmAction = "evade" | "fly" | "hardTurn" | "attackRun";

// A helm action (one a turn). Evade: attacks against the ship have disadvantage and its own have too;
// Fly: the speed again, with disadvantage on attacks; Hard Turn: 90 degrees for free; Attack Run:
// after 150 feet toward a target, a shot with no disadvantage from the forward arc
export function shipHelm(fight: ShipFight, id: string, action: ShipHelmAction, turnSteps = 2): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  // A flight computer lets the helm Fly or Evade without an action, once a turn
  const free = (action === "fly" || action === "evade") && (ship?.sheet.bonusActions ?? []).includes("helm") && !ship?.bonusUsed;
  if (!ship || ship.disabled || ship.destroyed || ship.helmUsed || (ship.actions <= 0 && !free)) return fight;
  const speed = shipSpeed(ship);
  const patch: Partial<ShipCombatant> = free ? { helmUsed: true, bonusUsed: true } : { helmUsed: true, actions: ship.actions - 1 };
  let line = "";
  if (action === "evade") {
    patch.evading = true;
    line = `${ship.name} evades: attacks against it have disadvantage until its next turn.`;
  } else if (action === "fly") {
    patch.speedLeft = ship.speedLeft + speed;
    patch.flew = true;
    line = `${ship.name} flies: ${speed} ft. more speed this turn.`;
  } else if (action === "hardTurn") {
    patch.facing = (ship.facing + turnSteps + 8) % 8;
    line = `${ship.name} makes a hard turn.`;
  } else {
    if (ship.movedToward < 150) {
      return { ...fight, log: [...fight.log, `${ship.name}: an attack run needs 150 ft. of movement toward the target first.`] };
    }
    patch.attackRun = true;
    line = `${ship.name} makes an attack run: its next shot suffers no penalty.`;
  }
  return { ...fight, ships: fight.ships.map((s) => (s.id === id ? { ...s, ...patch } : s)), log: [...fight.log, line] };
}

export type ShipBoost = "engines" | "shields" | "weapons";

// Boost a function: DC 10 Strength check, each boost of a function after the first this turn 5 higher
export function shipBoost(fight: ShipFight, id: string, what: ShipBoost, rng: () => number): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  // Tuned engines, shields or weapons: a boost without an action, once a turn
  const free = (ship?.sheet.bonusActions ?? []).includes("boost") && !ship?.bonusUsed;
  if (!ship || ship.disabled || ship.destroyed || (ship.actions <= 0 && !free) || ship.boosts[what] > 0) return fight;
  const dc = 10 + 5 * (ship.boosts.engines + ship.boosts.shields + ship.boosts.weapons);
  const d = dieRoll(20, rng);
  const total = d + mod(ship.sheet.abilities.strength);
  const ok = total >= dc;
  const patch: Partial<ShipCombatant> = { ...(free ? { bonusUsed: true } : { actions: ship.actions - 1 }), boosts: { ...ship.boosts, [what]: 1 } };
  let line = `${ship.name} boosts its ${what}: Strength (Boost) ${total} against DC ${dc}, ${ok ? "succeeds" : "fails"}.`;
  if (ok) {
    if (what === "engines") {
      patch.speedBonus = ship.speedBonus + 50;
      patch.speedLeft = ship.speedLeft + 50;
    } else if (what === "shields") {
      const gained = dieRoll(ship.sheet.shieldDie, rng);
      patch.shield = ship.shield + gained;
      line += ` ${gained} temporary shield points.`;
    } else patch.weaponsBoosted = true;
  }
  return { ...fight, ships: fight.ships.map((s) => (s.id === id ? { ...s, ...patch } : s)), log: [...fight.log, line] };
}

// Patch: spend a Hull Die to mend the hull (Constitution check, DC 10 or half the missing hull points)
export function shipPatch(fight: ShipFight, id: string, rng: () => number): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  // A damage control system or an astromech socket: a Patch without an action, once a turn
  const free = (ship?.sheet.bonusActions ?? []).includes("patch") && !ship?.bonusUsed;
  if (!ship || ship.destroyed || (ship.actions <= 0 && !free) || ship.hullDiceLeft <= 0 || ship.hull >= ship.sheet.hullMax) return fight;
  const dc = Math.max(10, Math.ceil((ship.sheet.hullMax - ship.hull) / 2));
  const d = dieRoll(20, rng) + mod(ship.sheet.abilities.constitution);
  const ok = d >= dc;
  const a = dieRoll(ship.sheet.hullDie, rng);
  const rolled = ok ? a : Math.min(a, dieRoll(ship.sheet.hullDie, rng));
  const healed = Math.max(1, rolled + mod(ship.sheet.abilities.constitution));
  const hull = Math.min(ship.sheet.hullMax, ship.hull + healed);
  const stable = ship.hull === 0 && hull > 0;
  return {
    ...fight,
    ships: fight.ships.map((s) => (s.id === id ? { ...s, hull, hullDiceLeft: s.hullDiceLeft - 1, ...(free ? { bonusUsed: true } : { actions: s.actions - 1 }), disabled: stable ? false : s.disabled, stable: stable ? false : s.stable } : s)),
    log: [...fight.log, `${ship.name} patches the hull: Constitution (Patch) ${d} against DC ${dc}, ${ok ? "succeeds" : "fails"}: ${healed} hull points.`],
  };
}

// Regenerate Shields as an action: spend a Shield Die (DC 10 or half the missing shield points)
export function shipRegenerate(fight: ShipFight, id: string, rng: () => number): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  if (!ship || ship.destroyed || ship.actions <= 0 || ship.shieldDiceLeft <= 0 || !ship.sheet.hasShield || ship.shield >= ship.sheet.shieldMax) return fight;
  const dc = Math.max(10, Math.ceil((ship.sheet.shieldMax - ship.shield) / 2));
  const d = dieRoll(20, rng) + mod(ship.sheet.abilities.strength);
  const ok = d >= dc;
  const a = dieRoll(ship.sheet.shieldDie, rng);
  const rolled = ok ? a : Math.min(a, dieRoll(ship.sheet.shieldDie, rng));
  const back = Math.max(1, rolled + mod(ship.sheet.abilities.strength));
  const shield = Math.min(ship.sheet.shieldMax, ship.shield + back);
  return {
    ...fight,
    ships: fight.ships.map((s) => (s.id === id ? { ...s, shield, shieldDiceLeft: s.shieldDiceLeft - 1, actions: s.actions - 1 } : s)),
    log: [...fight.log, `${ship.name} regenerates its shields: Strength (Boost) ${d} against DC ${dc}, ${ok ? "succeeds" : "fails"}: ${back}.`],
  };
}

// Direct: the next attack of a friendly ship has advantage. Interfere: Charisma (Interfere) against
// the target's Wisdom (Scan); on a success its next attack roll has disadvantage.
export function shipDirect(fight: ShipFight, id: string, allyId: string): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  if (!ship || ship.actions <= 0 || ship.disabled) return fight;
  return {
    ...fight,
    ships: fight.ships.map((s) => (s.id === id ? { ...s, actions: s.actions - 1 } : s.id === allyId ? { ...s, directed: true } : s)),
    log: [...fight.log, `${ship.name} directs: the next attack has advantage.`],
  };
}
export function shipInterfere(fight: ShipFight, id: string, targetId: string, rng: () => number): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  const target = fight.ships.find((s) => s.id === targetId);
  if (!ship || !target || ship.actions <= 0 || ship.disabled || shipFeet(ship, target) > 1000) return fight;
  const a = dieRoll(20, rng) + mod(ship.sheet.abilities.charisma);
  const b = dieRoll(20, rng) + mod(target.sheet.abilities.wisdom);
  const ok = a > b;
  return {
    ...fight,
    ships: fight.ships.map((s) => (s.id === id ? { ...s, actions: s.actions - 1 } : s.id === targetId && ok ? { ...s, interfered: true } : s)),
    log: [...fight.log, `${ship.name} interferes with ${target.name}: Charisma (Interfere) ${a} against Wisdom (Scan) ${b}, ${ok ? "succeeds: disadvantage on its next attack" : "fails"}.`],
  };
}

// A crew action of one of the ship's modifications (shipyard.ts `ShipSpecial`): every ship it reaches makes the saving throw against
// 8 + the proficiency bonus (or the ship's tier) + the ship's ability modifier; damage (half on a save where the text says so) and the
// condition on a failure, until the end of the target's next turn (house rule: the book's durations vary; a minute is 10 of its turns).
// Uses: the ship's tier (at least one) a fight, or once (house rule: a fight is between recharges).
export function shipSpecialUses(ship: ShipCombatant, special: { name: string; uses: number | "tier" }): number {
  const max = special.uses === "tier" ? Math.max(1, ship.sheet.tier) : special.uses;
  return Math.max(0, max - (ship.specialUses?.[special.name] ?? 0));
}
export function shipSpecial(fight: ShipFight, id: string, index: number, targetId: string, rng: () => number): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  const special = ship?.sheet.specials?.[index];
  const target = fight.ships.find((s) => s.id === targetId);
  if (!ship || !special || ship.disabled || ship.destroyed || ship.actions <= 0) return fight;
  const note = (line: string) => ({ ...fight, log: [...fight.log, line] });
  if (shipSpecialUses(ship, special) <= 0) return note(`${special.name} has no use left this fight.`);
  const foes = fight.ships.filter((s) => s.side !== ship.side && !s.destroyed && !s.fled);
  let reached: ShipCombatant[];
  if (special.area === "self") reached = foes.filter((s) => shipFeet(ship, s) <= special.radius && (!special.forward || bearingOff(ship, s) <= 45.01));
  else {
    if (!target || target.side === ship.side) return note(`${special.name}: pick a ship to aim it at.`);
    if (shipFeet(ship, target) > special.range) return note(`${target.name} is beyond the ${special.range} ft. of ${special.name}.`);
    reached = special.area === "point" ? foes.filter((s) => shipFeet(target, s) <= special.radius) : [target];
  }
  const dc = 8 + (special.dcBase === "tier" ? ship.sheet.tier : ship.sheet.proficiency) + mod(ship.sheet.abilities[special.dcAbility as ShipAbility]);
  const tiers = special.perTier ? Math.max(1, ship.sheet.tier) : 1;
  const log = [...fight.log, `${ship.name} uses ${special.name} (DC ${dc} ${special.save}): ${reached.length ? reached.map((s) => s.name).join(", ") : "nothing in reach"}.`];
  const hitIds = new Map<string, ShipCombatant>();
  for (const s of reached) {
    const sv = shipSaveRoll(s, special.save as ShipAbility, rng);
    const failed = sv.auto === "fail" || sv.total < dc;
    let next: ShipCombatant = sv.flare ? { ...s, flaresUsed: (s.flaresUsed ?? 0) + 1 } : s;
    const parts: string[] = [`${s.name}: ${special.save} save ${sv.auto ? "fails" : sv.total}`];
    for (const d of special.damage) {
      const dice = special.perTier ? d.dice.replace(/^(\d+)d/, (_, n) => `${Number(n) * tiers}d`) : d.dice;
      const [main, flat] = dice.split("+");
      const full = rollDice(main, rng) + (Number(flat) || 0);
      const amount = failed ? full : special.half ? Math.floor(full / 2) : 0;
      if (amount <= 0) continue;
      const res = shipDamage(next, amount, d.type, { attack: false });
      next = res.ship;
      parts.push(`${amount} ${d.type}${res.note ? ` (${res.note})` : ""}`);
    }
    if (failed && special.condition && !next.destroyed) {
      next = withCond(next, special.condition, 1);
      parts.push(special.condition);
    }
    hitIds.set(s.id, next);
    log.push(parts.join(", ") + ".");
  }
  const ships = fight.ships.map((s) => (s.id === id ? { ...s, actions: s.actions - 1, specialUses: { ...(s.specialUses ?? {}), [special.name]: (s.specialUses?.[special.name] ?? 0) + 1 } } : hitIds.get(s.id) ?? s));
  const next: ShipFight = { ...fight, ships, log };
  return { ...next, outcome: shipOutcome(next) };
}

// Taking a ship out of the fight by hyperdrive: needs a hyperdrive and a turn spent flying away
export function shipFlee(fight: ShipFight, id: string): ShipFight {
  const ship = fight.ships.find((s) => s.id === id);
  if (!ship || ship.disabled || ship.destroyed || !ship.sheet.hyperdrive || ship.actions <= 0) return fight;
  const next = { ...fight, ships: fight.ships.map((s) => (s.id === id ? { ...s, fled: true, actions: 0 } : s)), log: [...fight.log, `${ship.name} jumps to hyperspace.`] };
  return { ...next, outcome: shipOutcome(next) };
}

// The computer's pilot: one step of an NPC ship's turn. It closes to its best weapon's range and
// faces its target, fires everything that can fire, evades when the hull is low, and goes on.
// Returns the new fight and whether its turn is over.
export function shipAi(fight: ShipFight, id: string, rng: () => number): { fight: ShipFight; done: boolean } {
  const ship = fight.ships.find((s) => s.id === id);
  if (!ship || ship.disabled || ship.destroyed || ship.fled) return { fight, done: true };
  const foes = fight.ships.filter((s) => s.side !== ship.side && !s.destroyed && !s.fled);
  if (!foes.length) return { fight, done: true };
  const target = [...foes].sort((a, b) => shipFeet(ship, a) - shipFeet(ship, b))[0];
  let next = fight;
  const me = () => next.ships.find((s) => s.id === id)!;
  // Fire whatever can fire
  const guns = ship.sheet.weapons
    .map((w, i) => ({ w, i }))
    .filter(({ w, i }) => !me().fired.includes(i) && (w.ammo === undefined || (me().ammo[i] ?? 0) > 0))
    .sort((a, b) => (b.w.category === "Primary" ? 1 : 0) - (a.w.category === "Primary" ? 1 : 0));
  // First get into position: toward the target until its nearest gun's normal range, facing it
  const range = Math.min(...ship.sheet.weapons.filter((w) => w.category !== "Quaternary").map((w) => w.near || w.far), 1000);
  if (!me().helmUsed && me().speedLeft > 0 && (shipFeet(me(), target) > Math.max(range, 100) || bearingOff(me(), target) > 45)) {
    const reach = shipReach(next, id);
    const candidates: { x: number; y: number; score: number }[] = [];
    reach.forEach((v, k) => {
      const [x, y] = k.split(",").map(Number);
      const probe = { x, y, facing: v.facing };
      const feet = shipFeet(probe, target);
      const off = bearingOff(probe, target);
      candidates.push({ x, y, score: Math.abs(feet - Math.max(range, 100)) + (off > 45 ? 400 : 0) + v.cost / 10 });
    });
    candidates.sort((a, b) => a.score - b.score);
    const best = candidates[0];
    if (best && (best.x !== me().x || best.y !== me().y)) next = shipMove(next, id, best.x, best.y);
    // Turn toward the target when nothing else did
    if (bearingOff(me(), target) > 45) {
      for (const t of [1, -1]) {
        const trial = shipTurn(next, id, t);
        if (bearingOff(trial.ships.find((s) => s.id === id)!, target) < bearingOff(me(), target)) { next = trial; break; }
      }
    }
  }
  for (const { w, i } of guns) {
    if (me().actions <= 0) break;
    const feet = shipFeet(me(), target);
    if (feet > w.far) continue;
    if (w.arc === "forward" && bearingOff(me(), target) > 45.01) continue;
    const out = shipFire(next, id, i, target.id, rng, { gunner: true });
    next = out.fight;
    if (next.outcome) return { fight: next, done: true };
  }
  // A damaged ship evades if it has the helm free
  if (!me().helmUsed && me().actions > 0 && me().hull < me().sheet.hullMax / 3) next = shipHelm(next, id, "evade");
  return { fight: next, done: true };
}

// Starts a fight: ships placed on opposite sides facing each other, initiative rolled (Dexterity
// modifier and a d20; a ship's own is the lowest of its crew's), the first turn begun
export function startShipFight(party: ShipCombatant[], foes: ShipCombatant[], rng: () => number, size = { width: 30, height: 18 }): ShipFight {
  const place = (list: ShipCombatant[], side: "party" | "foe") =>
    list.map((s, i) => ({
      ...s,
      x: side === "party" ? 3 : size.width - 4,
      y: Math.floor(size.height / 2) + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2,
      facing: side === "party" ? 0 : 4,
    }));
  const all = [...place(party, "party"), ...place(foes, "foe")].map((s) => ({ ...s, initiative: dieRoll(20, rng) + mod(s.sheet.abilities.dexterity) }));
  all.sort((a, b) => b.initiative - a.initiative);
  // A few rocks and debris between them
  const hazards: { x: number; y: number }[] = [];
  for (let i = 0; i < 8; i++) hazards.push({ x: 8 + Math.floor(rng() * (size.width - 16)), y: 2 + Math.floor(rng() * (size.height - 4)) });
  const fight: ShipFight = { width: size.width, height: size.height, ships: all, turn: 0, round: 1, log: ["Ships clash: roll for initiative!"], outcome: null, hazards };
  return startShipTurn(fight, all[0].id, rng);
}

// Refitting a ship at a port (Starships of the Galaxy, Refitting): 100 credits for each hull die
// missing, times the size's cost modifier, and a time that depends on the size. It gives back all
// the hull and shield points and the dice.
export function refitPlan(sheet: { size: string; hullMax: number; hullDice: number }, hull: number): { dice: number; cost: number; hours: number } | null {
  if (hull >= sheet.hullMax) return null;
  const refit = (SHIPS as any).refit as { cost: Record<string, number>; hours: Record<string, number> };
  const perDie = Math.max(1, sheet.hullMax / sheet.hullDice);
  const dice = Math.max(1, Math.ceil((sheet.hullMax - hull) / perDie));
  return { dice, cost: Math.round(100 * dice * (refit.cost[sheet.size] ?? 1)), hours: refit.hours[sheet.size] ?? 8 };
}

