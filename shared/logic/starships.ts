// A starship's sheet: its size, role, weapons and numbers.
import { shipModEffects, shipModNamed, makeshiftLoss, type ShipModInstance, type ShipSpecial, type ShipConditionName } from "./shipyard";
import shipData from "../data/sw5e/ships.json";
import { type Ship, SHIP_ROLES } from "./worldModel";

// ---------------------------------------------------------------------------------------------
// Starship combat (Starships of the Galaxy, chapters 3, 5, 7 and 9). A ship's numbers come from
// its size, role, tier and equipment (`ships.json`, derived from the book's size texts and
// equipment tables, and the starship equipment data). The fight is on a grid of 50-foot squares
// (the book's variant), in rounds of ship turns. All of it is pure: a `ShipFight` goes in and a
// new one comes out, so the same code runs the client's fight and a node test.
// Where the book leaves the choice to a GM, a house rule decides and is named: ability score
// increases of a tier go to Dexterity, Strength, Constitution and Wisdom in turn; the character
// counts as a trained pilot (the proficiency bonus applies to attacks); secondary weapons are in
// turrets and others fixed forward; a diagonal move is 75 feet; deployments, power dice and
// modifications are not used.
// ---------------------------------------------------------------------------------------------

const SHIP_ABILITIES = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"] as const;
export type ShipAbility = (typeof SHIP_ABILITIES)[number];

interface ShipRole {
  name: string;
  abilities: Record<string, number>;
  armor: string;
  shields: string;
  reactor: string;
  coupling: string;
  speed: number;
  turning: number;
}
interface ShipSize {
  abilities: Record<string, number>;
  hullDie: number;
  hullDice: number[];
  firstHull: number;
  acUpgrade: number[];
  slots: number;
  roles: ShipRole[];
}
interface ShipAmmo {
  launcher: string;
  name: string;
  cost: number;
  dice?: string;
  diceHuge?: string;
  type?: string;
  normal: number;
  long: number;
  properties: string;
}
export const SHIPS = shipData as unknown as Record<string, ShipSize> & {
  ammunition: { tertiary: ShipAmmo[]; quaternary: { name: string; save?: string; dc?: number; dice?: string; diceHuge?: string; type?: string; radius?: number; radiusHuge?: number }[] };
  armor: Record<string, { cap: number | null; dr: number }>;
  shields: Record<string, { capacity: number; regen: number }>;
};

// The sizes in order, smallest first
export const SHIP_SIZE_ORDER = ["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"];
export const sizeIndex = (size: string) => Math.max(0, SHIP_SIZE_ORDER.indexOf(size));
export const mod = (score: number) => Math.floor((score - 10) / 2);

// The role of the book that a ship's role name stands for: the same name, one that contains it or is
// contained in it, else the size's first (ships made before the book's roles were used)
export function bookRole(size: string, roleName: string): ShipRole {
  const roles = SHIPS[size]?.roles ?? SHIPS.Medium.roles;
  const wanted = roleName.toLowerCase();
  return (
    roles.find((r) => r.name.toLowerCase() === wanted) ??
    roles.find((r) => wanted.includes(r.name.toLowerCase()) || r.name.toLowerCase().includes(wanted)) ??
    roles.find((r) => r.name.toLowerCase().split(" ").some((w) => w.length > 4 && wanted.includes(w))) ??
    roles[0]
  );
}
export const shipRoleNames = (size: string): string[] => (SHIPS[size]?.roles ?? []).map((r) => r.name);

// A ship of a size and role fitted as the book's role table has it: the role's armor, shield, reactor and power coupling, a class 1 hyperdrive from
// Small up, and the weapons its size mounts (two primary, then a secondary, then tertiary). The test menu hands the party ships this way; `stock` is
// the price of the bare hull (the size table), and the ship's value is that and its fittings.
export function roleShip(
  size: string,
  role: string,
  rows: { name: string; type: string; cost: number; weaponSize?: string; weaponCategory?: string; hyperDriveClass?: string }[],
  id: string,
  name: string,
  stock = 0,
  tier = 0,
): Ship {
  const book = bookRole(size, role);
  const mount = ["Tiny", "Small", "Medium"].includes(size) ? "Small" : "Huge";
  const named = (n: string) => rows.find((x) => x.name.toLowerCase() === n.toLowerCase());
  const gun = (category: string) => rows.filter((x) => x.type === "Weapon" && x.weaponSize === mount && x.weaponCategory === category && x.cost > 0).sort((a, b) => a.cost - b.cost)[0];
  const order = mount === "Huge" ? ["Primary", "Primary", "Secondary", "Tertiary"] : ["Primary", "Primary", "Tertiary"];
  const weapons = Array.from({ length: SHIP_ROLES[size]?.weapons ?? 1 }, (_, i) => gun(order[i % order.length]) ?? gun("Primary")).filter(Boolean).map((x) => x!.name);
  const drive = size === "Tiny" ? undefined : rows.find((x) => x.type === "Hyperdrive" && Number(x.hyperDriveClass) === 1);
  const equipment = [`${book.armor} armor`, ...(book.shields ? [`${book.shields} shield`] : []), `${book.reactor} reactor`, `${book.coupling} power coupling`, ...(drive ? [drive.name] : []), ...weapons].map((n) => named(n)).filter((x): x is NonNullable<ReturnType<typeof named>> => !!x);
  return { id, name, size, role: book.name, tier, status: "landed", owner: "", equipment: equipment.map((x) => x.name), hyperdriveClass: drive?.hyperDriveClass, value: stock + equipment.reduce((sum, x) => sum + x.cost, 0) };
}

export interface ShipWeapon {
  name: string;
  category: "Primary" | "Secondary" | "Tertiary" | "Quaternary";
  dice: string;
  damageType: string;
  // Primary and tertiary: normal and long range; secondary: close and normal range (feet)
  near: number;
  far: number;
  // A fixed hardpoint fires within the forward arc; a turret all round
  arc: "forward" | "turret";
  // Tertiary and quaternary weapons spend ammunition, and call for a saving throw
  ammo?: number;
  ammoName?: string;
  // The area of a bomb's blast, in feet
  radius?: number;
  save?: { ability: string; dc?: number };
  keen: number;
  heavy: boolean;
  ionizing: boolean;
  properties: string;
  // From weapon systems and an enhanced ship weapon (see shipyard.ts): to hit and to damage, no disadvantage from the helm, damage dice of
  // 1 or 2 rolled again, and a condition a critical hit can bring (a Constitution save)
  attackBonus?: number;
  damageBonus?: number;
  helmFree?: boolean;
  rerollLow?: boolean;
  onCrit?: ShipConditionName;
}

export interface ShipSheet {
  name: string;
  size: string;
  tier: number;
  role: string;
  abilities: Record<ShipAbility, number>;
  hullMax: number;
  hullDie: number;
  hullDice: number;
  shieldMax: number;
  shieldDie: number;
  shieldDice: number;
  shieldRegen: number;
  hasShield: boolean;
  shieldKind: string;
  armorKind: string;
  ac: number;
  reduction: number;
  speed: number;
  turning: number;
  weapons: ShipWeapon[];
  hyperdrive: boolean;
  // The proficiency bonus added to attack rolls and the save DC of its weapons
  proficiency: number;
  // What its modifications and enhanced parts add (shipyard.ts): resistances of the hull and of the shields, saving throws it is
  // proficient in and a bonus to Strength, Dexterity and Constitution saves, critical hits counting as normal hits, the crew actions,
  // what the crew can do without an action, the reactions, the share of fuel capacity, the weapons it can mount, and the names installed
  hullResist?: string[];
  shieldResist?: string[];
  saveProficient?: string[];
  saveBonus?: number;
  noCrit?: boolean;
  specials?: (ShipSpecial & { name: string })[];
  bonusActions?: ("patch" | "helm" | "boost")[];
  backup?: ("hull" | "shield")[];
  flares?: boolean;
  feedback?: string;
  fuelFactor?: number;
  maxWeapons?: number;
  escape?: boolean;
  mods?: string[];
}

// A ship's numbers from its size, role, tier and the names of the equipment it carries.
// `rows` is the starship equipment data (weapons, armor, shields).
export function shipSheet(
  ship: { id?: string; name: string; size: string; role: string; tier: number; equipment: string[]; hyperdriveClass?: string; mods?: ShipModInstance[]; enhanced?: Ship["enhanced"] },
  rows: { name: string; type: string; weaponCategory?: string; weaponSize?: string; damageNumberOfDice?: number; damageDieType?: number; damageType?: string; shortRange?: number; longRange?: number; reload?: number; properties?: string }[],
  proficiency = 2,
): ShipSheet {
  const size = SHIPS[ship.size] ? ship.size : "Medium";
  const base = SHIPS[size];
  const role = bookRole(size, ship.role);
  const tier = Math.max(0, Math.min(5, ship.tier ?? 0));
  const scores: Record<ShipAbility, number> = { strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 };
  for (const [a, n] of Object.entries(base.abilities)) if (a in scores) scores[a as ShipAbility] += n;
  for (const [a, n] of Object.entries(role.abilities)) if (a in scores) scores[a as ShipAbility] += n;
  // The ability score increases of the tiers: two points each tier, to Dexterity, Strength, Constitution and Wisdom in turn
  const order: ShipAbility[] = ["dexterity", "strength", "constitution", "wisdom"];
  for (let t = 0; t < tier; t++) {
    const a = order[t % order.length];
    scores[a] = Math.min(a === "dexterity" ? 22 : 20, scores[a] + 2);
  }
  // Modifications (shipyard.ts): ability scores (to the same maximum, raised by a Mk V), and a makeshift system's loss
  const installed = (ship.mods ?? []).map((m) => ({ m, row: shipModNamed(m.name) })).filter((x) => x.row).map((x) => ({ ...x, fx: shipModEffects(x.row!) }));
  const caps: Record<string, number> = {};
  for (const { fx } of installed) for (const [a, n] of Object.entries(fx.maxRaise)) caps[a] = (caps[a] ?? 0) + (n ?? 0);
  for (const { m, fx } of installed) {
    for (const [a, n] of Object.entries(fx.abilities)) scores[a as ShipAbility] = Math.min((a === "dexterity" ? 22 : 20) + (caps[a] ?? 0), scores[a as ShipAbility] + (n ?? 0));
    if (fx.makeshift) {
      const lost = (m.lowers ?? makeshiftLoss(ship.id ?? ship.name, fx.makeshift)) as ShipAbility;
      scores[lost] = Math.max(1, scores[lost] - 1);
    }
  }
  const sum = (pick: (fx: ReturnType<typeof shipModEffects>) => number) => installed.reduce((n, x) => n + pick(x.fx), 0);
  const named = (type: string) => ship.equipment.map((n) => rows.find((r) => r.name === n && r.type === type)).filter(Boolean) as typeof rows;
  const armorRow = named("Armor")[0];
  const armorKind = armorRow ? armorRow.name.replace(/ armor$/i, "") : "Lightweight";
  const armor = SHIPS.armor[armorKind] ?? { cap: null, dr: 0 };
  const shieldRow = named("Shield")[0];
  const shieldKind = shieldRow ? shieldRow.name.replace(/ shield$/i, "") : "";
  const shield = SHIPS.shields[shieldKind];
  const dice = base.hullDice[tier] ?? base.hullDice[0];
  const die = base.hullDie;
  const average = Math.floor(die / 2) + 1;
  const hullEach = Math.max(1, average + mod(scores.constitution));
  const hullMax = Math.max(1, base.firstHull + mod(scores.constitution) + (dice - 1) * hullEach);
  const shieldEach = Math.max(1, average + mod(scores.strength));
  const shieldBase = Math.max(1, base.firstHull + mod(scores.strength) + (dice - 1) * shieldEach);
  const dexMod = mod(scores.dexterity);
  const ac = 10 + (armor.cap === null ? dexMod : Math.min(dexMod, armor.cap)) + (base.acUpgrade[tier] ?? 0) + sum((fx) => fx.ac) + (ship.enhanced?.armor?.bonus ?? 0);
  const weapons: ShipWeapon[] = [];
  for (const row of named("Weapon")) {
    const category = (row.weaponCategory ?? "Primary") as ShipWeapon["category"];
    const props = row.properties ?? "";
    const keen = Number(props.match(/keen (\d+)/i)?.[1] ?? 0);
    const common = { name: row.name, category, keen, heavy: /\bheavy\b/i.test(props), ionizing: /ionizing/i.test(props) || row.damageType === "ion", properties: props };
    if (category === "Primary" || category === "Secondary") {
      weapons.push({
        ...common,
        dice: `${row.damageNumberOfDice ?? 1}d${row.damageDieType ?? 6}`,
        damageType: row.damageType ?? "energy",
        near: row.shortRange ?? 800,
        far: row.longRange ?? 3200,
        arc: category === "Secondary" ? "turret" : "forward",
      });
    } else {
      // A launcher with the ammunition most often used in it: its damage and range, and as many pieces as it holds
      const launcher = row.name.replace(/^Assault /i, "").replace(/ launcher$/i, "");
      const ammo = SHIPS.ammunition.tertiary.filter((a) => a.launcher.toLowerCase().includes(launcher.toLowerCase()) || launcher.toLowerCase().includes(a.launcher.toLowerCase()));
      const choice = ammo.find((a) => /proton torpedo|concussion missile|cluster missile/i.test(a.name) && a.dice) ?? ammo.find((a) => a.dice);
      if (category === "Tertiary" && choice) {
        const huge = sizeIndex(size) >= sizeIndex("Huge");
        weapons.push({
          ...common,
          dice: (huge ? choice.diceHuge : choice.dice) ?? "2d8",
          damageType: choice.type ?? "energy",
          near: choice.normal,
          far: choice.long,
          arc: "forward",
          ammo: row.reload ?? 4,
          ammoName: choice.name,
          save: { ability: "dexterity" },
        });
      } else if (category === "Quaternary") {
        const bomb = SHIPS.ammunition.quaternary.find((b) => /proton bomb|seismic charge|bomblets/i.test(b.name) && b.dice) ?? SHIPS.ammunition.quaternary.find((b) => b.dice);
        const huge = sizeIndex(size) >= sizeIndex("Huge");
        weapons.push({
          ...common,
          dice: (huge ? bomb?.diceHuge : bomb?.dice) ?? "4d10",
          damageType: bomb?.type ?? "energy",
          near: 0,
          far: 100,
          arc: "forward",
          ammo: row.reload ?? 4,
          ammoName: bomb?.name,
          radius: (huge ? bomb?.radiusHuge : bomb?.radius) ?? 100,
          save: { ability: bomb?.save ?? "dexterity", dc: bomb?.dc ?? 15 },
        });
      }
    }
  }
  // Weapon systems on the weapon they were fitted to (or every primary weapon), and an enhanced ship weapon's bonus
  for (const w of weapons) {
    const systems = installed.filter((x) => x.fx.weapon && (x.m.weapon === w.name || (x.fx.weapon.allPrimary && w.category === "Primary")));
    for (const { fx } of systems) {
      const ws = fx.weapon!;
      if (ws.reload && w.ammo !== undefined) w.ammo = Math.ceil(w.ammo * ws.reload);
      if (ws.range) {
        w.near = Math.round(w.near * ws.range);
        w.far = Math.round(w.far * ws.range);
      }
      if (ws.turret) w.arc = "turret";
      if (ws.helmFree) w.helmFree = true;
      if (ws.rerollLow) w.rerollLow = true;
      if (ws.onCrit) w.onCrit = ws.onCrit;
      if (ws.attack) w.attackBonus = (w.attackBonus ?? 0) + ws.attack;
    }
    const better = ship.enhanced?.weapons?.[w.name];
    if (better) {
      w.attackBonus = (w.attackBonus ?? 0) + better.bonus;
      w.damageBonus = (w.damageBonus ?? 0) + better.bonus;
    }
  }
  const union = (pick: (fx: ReturnType<typeof shipModEffects>) => string[]) => [...new Set(installed.flatMap((x) => pick(x.fx)))];
  const feedback = installed.map((x) => x.fx.feedback?.[size]).find(Boolean);
  return {
    name: ship.name,
    size,
    tier,
    role: role.name,
    abilities: scores,
    hullMax,
    hullDie: die,
    hullDice: dice,
    shieldMax: shield ? Math.max(1, Math.round(shieldBase * shield.capacity)) : 0,
    shieldDie: die,
    shieldDice: shield ? dice : 0,
    shieldRegen: shield ? Math.max(1, Math.round(die * shield.regen)) : 0,
    hasShield: !!shield,
    shieldKind,
    armorKind,
    ac,
    reduction: Math.max(armor.dr, ...installed.map((x) => x.fx.dr ?? 0)),
    speed: Math.max(0, role.speed + sum((fx) => fx.speed)),
    turning: Math.max(50, role.turning + sum((fx) => fx.turning)),
    weapons,
    hyperdrive: !!ship.hyperdriveClass || ship.equipment.some((n) => /hyperdrive/i.test(n)) || installed.some((x) => x.fx.hyperdrive),
    proficiency,
    hullResist: union((fx) => fx.hullResist),
    shieldResist: union((fx) => fx.shieldResist),
    saveProficient: union((fx) => fx.saves),
    saveBonus: ship.enhanced?.shield?.bonus ?? 0,
    noCrit: installed.some((x) => x.fx.noCrit),
    specials: installed.filter((x) => x.fx.special).map((x) => ({ name: x.m.name, ...x.fx.special! })),
    bonusActions: [...new Set(installed.flatMap((x) => x.fx.bonus ?? []))],
    backup: [...new Set(installed.map((x) => x.fx.backup).filter(Boolean) as ("hull" | "shield")[])],
    flares: installed.some((x) => x.fx.flares),
    feedback,
    fuelFactor: 1 + sum((fx) => fx.fuel),
    maxWeapons: 4 + installed.filter((x) => x.fx.weapon?.hardpoint).length,
    escape: installed.some((x) => x.fx.escape),
    mods: installed.map((x) => x.m.name),
  };
}
