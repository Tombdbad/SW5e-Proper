import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { kindOfWeapon, hungWeapon, buildWeapon, shotLookOf, shotColorOf, SIDE_COLOR, LENGTH, BLASTER_FILES, MELEE_FILES, type Kind, type ShotFamily } from "../../client/src/components/Map/interiors/weapons";
import { weaponsOf, baked, sizeOf, trianglesOfBaked } from "../helpers";

const KINDS = Object.keys(LENGTH) as Kind[];

test("every weapon of the rules data has a kind (a few odd ones may be 'other', but not many)", () => {
  const weapons = weaponsOf();
  assert.ok(weapons.length > 200, `${weapons.length} weapons`);
  const other = weapons.filter((w) => kindOfWeapon(w.name, w.weaponClassification) === "other").map((w) => w.name);
  assert.ok(other.length <= 10, `${other.length} left over: ${other.join(", ")}`);
});
test("names are read the way a player would read them", () => {
  const cases: [string, Kind][] = [
    ["Blaster pistol", "pistol"], ["Heavy blaster pistol", "pistol"], ["Blaster carbine", "carbine"], ["Blaster rifle", "rifle"], ["Assault cannon", "heavy"],
    ["Lightsaber", "saber"], ["Doublesaber", "dualsaber"], ["Saberstaff", "dualsaber"], ["Vibroblade", "sword"], ["Vibroknife", "dagger"], ["Vibroaxe", "axe"],
    ["Electrostaff", "staff"], ["Vibropike", "spear"], ["Vibrovoulge", "axe"], ["Shortbow", "bow"], ["Grenade launcher", "heavy"], ["Vibroshield", "shield"],
  ];
  for (const [name, kind] of cases) assert.equal(kindOfWeapon(name), kind, name);
});
test("a blaster hangs as a model, scaled to the length of its kind, always the same design for a name", () => {
  const a = hungWeapon("Blaster rifle");
  assert.equal(a.kind, "rifle");
  assert.ok(a.file && a.scale > 0.3 && a.scale < 1.2, `${a.file} at ${a.scale}`);
  assert.deepEqual(hungWeapon("Blaster rifle"), a);
  const files = new Set(weaponsOf().map((w) => hungWeapon(w.name, w.weaponClassification).file).filter(Boolean));
  assert.ok(files.size >= 8, `${files.size} different designs hang on the racks`);
  // Blades, hafted weapons and launchers are models built from pieces of the kits; sabers, bows, whips and shields are drawn by the code
  assert.deepEqual([hungWeapon("Vibroblade").file, hungWeapon("Vibroblade").dir], ["vibro-blade", "/assets/kenney-kitbash"]);
  assert.equal(hungWeapon("Grenade launcher").file, "launcher");
  assert.equal(hungWeapon("Lightsaber").file, undefined);
  assert.equal(hungWeapon("Shortbow").file, undefined);
  for (const kind of Object.keys(MELEE_FILES) as Kind[]) assert.ok(hungWeapon({ dagger: "Vibroknife", sword: "Vibroblade", axe: "Vibroaxe", mace: "Vibromace", spear: "Vibropike", staff: "Electrostaff" }[kind as string] ?? "x").file, kind);
});
test("the catalogue's lengths are the right size for a hand", () => {
  for (const kind of KINDS) assert.ok(LENGTH[kind] > 0.08 && LENGTH[kind] < 1.2, `${kind} ${LENGTH[kind]}`);
  assert.ok(LENGTH.pistol < LENGTH.carbine && LENGTH.carbine < LENGTH.rifle && LENGTH.rifle < LENGTH.heavy);
});
test("every kind is built in code, in the length it should be, with the low detail well under the hero", () => {
  for (const kind of KINDS) {
    const hero = baked((k) => buildWeapon(k, kind, LENGTH[kind], "hero"));
    const low = baked((k) => buildWeapon(k, kind, LENGTH[kind], "low"));
    const [heroTris, lowTris] = [trianglesOfBaked(hero), trianglesOfBaked(low)];
    assert.ok(heroTris > 0 && lowTris > 0, kind);
    assert.ok(lowTris <= 120, `${kind} low detail is ${lowTris} triangles`);
    assert.ok(heroTris <= 900, `${kind} hero is ${heroTris} triangles`);
    assert.ok(lowTris <= heroTris, `${kind}: low ${lowTris} <= hero ${heroTris}`);
    const size = sizeOf(low);
    const long = Math.max(size.x, size.y, size.z);
    assert.ok(long > LENGTH[kind] * 0.5 && long < LENGTH[kind] * 1.6, `${kind} is ${long.toFixed(2)} long, should be near ${LENGTH[kind]}`);
  }
});
test("blaster designs are listed once each and cover every length", () => {
  const all = Object.values(BLASTER_FILES).flat().map((d) => d.file);
  assert.equal(new Set(all).size, all.length);
  for (const [kind, list] of Object.entries(BLASTER_FILES)) assert.ok(list.length >= 2, `${kind} has choice`);
});

// ---- Shots: each family of weapon fires a shot of its own look (2026-12-06)
test("each family of ranged weapon fires a shot of its own look, read from the name and the damage", () => {
  const cases: [string, string, ShotFamily][] = [
    ["Blaster pistol", "energy", "blaster"], ["Blaster rifle", "energy", "blaster"], ["Heavy blaster rifle", "energy", "heavy"], ["Light repeater", "energy", "repeater"],
    ["Sniper rifle", "energy", "sniper"], ["Beam rifle", "energy", "beam"], ["Nightstinger rifle", "energy", "stealth"], ["Bowcaster", "energy", "quarrel"],
    ["Scatter blaster", "energy", "scatter"], ["Ion carbine", "ion", "ion"], ["Disruptor rifle", "acid", "disruptor"], ["Incinerator pistol", "fire", "fire"],
    ["Cryo rifle", "cold", "cryo"], ["Lightning carbine", "lightning", "lightning"], ["ARC caster", "lightning", "lightning"], ["Sonic pistol", "sonic", "sonic"],
    ["Radrifle", "necrotic", "radiation"], ["Slugthrower", "kinetic", "slug"], ["Revolver", "kinetic", "slug"], ["Shatter rifle", "kinetic", "shatter"],
    ["Railgun", "kinetic", "rail"], ["Shotgun", "kinetic", "pellets"], ["Needler", "kinetic", "needle"], ["Shortbow", "kinetic", "arrow"], ["Compound bow", "kinetic", "arrow"],
    ["Energy bow", "energy", "energyArrow"], ["Rocket launcher", "", "rocket"],
    // a starship's guns
    ["Laser cannon", "energy", "blaster"], ["Heavy laser cannon", "energy", "heavy"], ["Turbolaser battery", "energy", "heavy"], ["Pulse laser cannon", "energy", "repeater"],
    ["Ion cannon", "ion", "ion"], ["Slug railgun", "kinetic", "rail"], ["Thermite cannon", "fire", "fire"], ["Particle beam", "energy", "beam"], ["Torpedo launcher", "", "torpedo"],
    ["Ordnance point-defense", "kinetic", "slug"],
  ];
  for (const [name, type, family] of cases) assert.equal(shotLookOf(name, type).family, family, name);
  // (a stat block's attack named for nothing the game knows takes its damage's look)
  assert.equal(shotLookOf("Arm cannon", "ion").family, "ion");
  assert.equal(shotLookOf("Strange device", "fire").family, "fire");
});
test("every blaster of the rules data has a look, and the families are many, not one", () => {
  const blasters = weaponsOf().filter((w) => /Blaster/.test(w.weaponClassification ?? ""));
  const families = new Set(blasters.map((w) => shotLookOf(w.name, w.damageType).family));
  assert.ok(families.size >= 20, `${families.size} families`);
});
test("a pistol's shot is smaller than a rifle's; a plain blaster keeps its side's colour, a special one its own", () => {
  const pistol = shotLookOf("Blaster pistol", "energy");
  const rifle = shotLookOf("Blaster rifle", "energy");
  assert.ok(pistol.length < rifle.length && pistol.width < rifle.width);
  assert.notEqual(shotColorOf(rifle, true), shotColorOf(rifle, false));
  assert.equal(shotColorOf(rifle, true, true), SIDE_COLOR.reflected);
  const ion = shotLookOf("Ion rifle", "ion");
  assert.equal(shotColorOf(ion, true), shotColorOf(ion, false));
  // (a monster's spit is the colour of what it is; a thrown blade and a harpoon are their own)
  assert.equal(shotLookOf("Spit", "acid", { natural: true }).family, "glob");
  assert.equal(shotLookOf("Tail spike", "kinetic", { natural: true }).family, "spine");
  assert.equal(shotLookOf("Lightsaber", "energy", { blade: true }).family, "blade");
  assert.equal(shotLookOf("Harpoon", "kinetic", { harpoon: true }).family, "harpoon");
  assert.equal(shotLookOf("Missile", "kinetic", { burst: true }).family, "rocket");
  // (the same weapon is the same look each time: one object)
  assert.equal(shotLookOf("Blaster rifle", "energy"), rifle);
});

import { powerElementOf, powerGadgetOf, POWER_HEX } from "../../client/src/components/Map/interiors/weapons";
test("a power looks and sounds like what it is: its damage type, its kind, else its name; a tech one comes out of a gadget", () => {
  const el = (name: string, o: { type?: string; kind?: string; tradition?: string } = {}) => powerElementOf({ name, ...o });
  assert.deepEqual(["Force Lightning", "Heal", "Energy Shield", "Hologram", "Cryogenic Spray", "Force Scream", "Mind Trick", "Drain Life", "Ion Blast", "Scan Area"].map((n) => el(n)),
    ["lightning", "heal", "shield", "holo", "cold", "sonic", "mind", "dark", "ion", "scan"]);
  assert.equal(el("Jet of Flame", { type: "fire", kind: "damage" }), "fire");
  assert.equal(el("Force Push/Pull", { type: "kinetic", kind: "pull" }), "pull");
  assert.equal(el("Force Repulse", { type: "force", kind: "damage" }), "push");
  assert.equal(el("Something New", { tradition: "tech" }), "energy");
  assert.equal(powerGadgetOf({ name: "Sensor Probe", tradition: "tech" }), "drone");
  assert.equal(powerGadgetOf({ name: "Energy Shield", tradition: "tech" }), "projector");
  assert.equal(powerGadgetOf({ name: "Heal", tradition: "force" }), undefined);
  const powers: { name: string; powerType: string }[] = JSON.parse(fs.readFileSync("shared/data/sw5e/powers.json", "utf8"));
  const count: Record<string, number> = {};
  for (const p of powers) { const e = powerElementOf({ name: p.name, tradition: p.powerType.toLowerCase() }); assert.ok(POWER_HEX[e], p.name); count[e] = (count[e] ?? 0) + 1; }
  assert.ok(Object.keys(count).length >= 14, JSON.stringify(count));
});
