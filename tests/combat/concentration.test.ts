// Keeping a power going when hurt (2026-12-11; Player's Handbook, Concentration, and the Disruptive weapon property): a Constitution saving throw, DC 10 or half
// the damage taken, whichever is higher; a disruptive weapon makes it the full damage. Falling to 0 hit points ends it too.
import test from "node:test";
import assert from "node:assert/strict";
import { useCombat, concentrationDC, damageCreature, rollD20, type Combatant } from "../../client/src/lib/stores/useCombat";

const player = { id: 1, name: "Adept", currentHp: 30, maxHp: 30, armorClass: 12, level: 5, abilityScores: { strength: 10, dexterity: 12, constitution: 10, intelligence: 10, wisdom: 16, charisma: 10 }, speed: 30, conditions: [] } as any;
const foe = (id: number, x: number): any => ({ id, name: `Caster ${id}`, hp: 40, maxHp: 40, armorClass: 12, initiative: 0, x, y: 3, attackBonus: 4, damageDice: "1d6", rangedAttacker: false, saves: {} });

// A fight with the foe holding a power on the player (a hold that lasts only while it concentrates) and one that does not (a plain condition)
const set = () => {
  useCombat.getState().initiateCombat(player, [foe(2, 2)], { meleeDice: "1d6", meleeAttack: 5, meleeWeapon: "Vibroblade", reach: 5 } as Partial<Combatant>, true, { width: 14, height: 8, assets: [] } as any, { x: 1, y: 3 }, []);
  const s = useCombat.getState();
  const combatants = s.combatants.map((c) => (c.isPlayer ? { ...c, conditions: [{ name: "Held", rounds: 10, by: 2, source: "Force Hold", concentration: true }, { name: "Scared", rounds: 10, by: 2, source: "a growl" }] } : c));
  return { combatants, log: [] as string[], arena: s.arena, round: 1, inCombat: true, outcome: null, deathSaves: { successes: 0, failures: 0 }, pending: null, turnDone: false, currentTurn: 0, spent: [], zones: [], mines: [] } as any;
};
const held = (w: any) => w.combatants.find((c: Combatant) => c.isPlayer).conditions.map((c: any) => c.name);
const foeAt = (w: any) => w.combatants.findIndex((c: Combatant) => c.id === 2);
const wearer = (w: any) => w.combatants.findIndex((c: Combatant) => c.isPlayer);

test("the DC is 10 or half the damage, and the full damage from a disruptive weapon", () => {
  assert.deepEqual([concentrationDC(5), concentrationDC(20), concentrationDC(30), concentrationDC(31)], [10, 10, 15, 15]);
  assert.deepEqual([concentrationDC(4, true), concentrationDC(10, true), concentrationDC(30, true)], [10, 10, 30]);
});

test("a caster who fails the save loses the power it holds, and only that one", () => {
  Math.random = () => 0;
  const w = set();
  assert.deepEqual(held(w), ["Held", "Scared"]);
  damageCreature(w, foeAt(w), 8, "kinetic");
  assert.deepEqual(held(w), ["Scared"], "the concentration hold ended, the growl did not");
  assert.match(w.log.join("\n"), /Caster 2 fails a DC 10 Constitution save to keep concentrating/);
});

test("a caster who makes the save keeps it", () => {
  Math.random = () => 0.99;
  const w = set();
  damageCreature(w, foeAt(w), 8, "kinetic");
  assert.deepEqual(held(w), ["Held", "Scared"]);
  assert.match(w.log.join("\n"), /keeps concentrating \(DC 10 Constitution save\)/);
});

test("a disruptive weapon asks for the full damage: the same roll holds against half and fails against all of it", () => {
  Math.random = () => 0.55;
  const d20 = rollD20();
  assert.ok(d20 >= 11 && d20 <= 13, `a middling roll (${d20})`);
  const damage = d20 + 3; // half of it is below the roll, the whole of it is above
  const plain = set();
  damageCreature(plain, foeAt(plain), damage, "kinetic", "Trooper", false);
  assert.deepEqual(held(plain), ["Held", "Scared"], "half the damage: kept");
  const disruptive = set();
  damageCreature(disruptive, foeAt(disruptive), damage, "kinetic", "Trooper", true);
  assert.deepEqual(held(disruptive), ["Scared"], "all of it: lost");
  assert.match(disruptive.log.join("\n"), new RegExp(`DC ${damage} Constitution save.*disruptive weapon`));
});

test("a caster brought to 0 hit points loses the power with no save", () => {
  Math.random = () => 0.99;
  const w = set();
  damageCreature(w, foeAt(w), 100, "kinetic");
  assert.deepEqual(held(w), ["Scared"]);
  assert.match(w.log.join("\n"), /can no longer concentrate/);
});

test("damage to someone who holds no power asks for no save", () => {
  Math.random = () => 0;
  const w = set();
  damageCreature(w, wearer(w), 8, "kinetic");
  assert.doesNotMatch(w.log.join("\n"), /concentrat/);
});
