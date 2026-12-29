// Powers that give the caster a boon (2026-11-09; T-016): a shield's AC, temporary hit points, resistance, advantage on saving throws,
// disadvantage for attackers, read from the power's text (rules.ts powerBuff) and played in the fight as a condition with `mods`.
import test from "node:test";
import assert from "node:assert/strict";
import { useCombat, attackPlan, armorClassNow, damageFactor, playerSpec as playerSpecOf, type Combatant, type CombatPower } from "../../client/src/lib/stores/useCombat";
import { powerEffect, powerCost, buffMechanics, describedOutcome, powerMark } from "../../client/src/lib/sw5e/rules";
import { forcePowers } from "../../client/src/lib/sw5e/forcePowers";
import { techPowers } from "../../client/src/lib/sw5e/techPowers";

Math.random = () => 0.5;
const named = (name: string): any => [...(forcePowers as any[]), ...(techPowers as any[])].find((p) => p.name === name);
const effectOf = (name: string) => {
  const p = named(name);
  return powerEffect({ level: p.level, description: p.description, duration: p.duration, concentration: p.concentration }, 10);
};
const asPower = (name: string): CombatPower => {
  const p = named(name);
  return { name, cost: powerCost(p), castTime: "action", ...effectOf(name), modifier: 3, attack: 6, dc: 14 } as CombatPower;
};

const player = { id: 1, name: "Adept", currentHp: 30, maxHp: 30, armorClass: 12, level: 10, abilityScores: { strength: 10, dexterity: 12, constitution: 12, intelligence: 10, wisdom: 16, charisma: 10 }, speed: 30, conditions: [] } as any;
const foe = (id: number, x: number): any => ({ id, name: `Trooper ${id}`, hp: 40, maxHp: 40, armorClass: 12, initiative: 0, x, y: 3, attackBonus: 4, damageDice: "1d6", rangedAttacker: false, saves: {} });
const start = (powers: CombatPower[]) => {
  useCombat.getState().initiateCombat(player, [foe(2, 2)], { powers, powerPoints: 20, meleeDice: "1d6", meleeAttack: 5, meleeWeapon: "Vibroblade", reach: 5 } as Partial<Combatant>, true, { width: 14, height: 8, assets: [] } as any, { x: 1, y: 3 }, []);
  const s = useCombat.getState();
  const i = s.combatants.findIndex((c) => c.isPlayer);
  useCombat.setState({ currentTurn: i, autoEnd: false, combatants: s.combatants.map((c, k) => (k === i ? { ...c, actions: 1, bonus: 1, attacksLeft: 0, usedTurn: [] } : c)) });
};
const me = () => useCombat.getState().combatants.find((c) => c.isPlayer)!;
const them = () => useCombat.getState().combatants.find((c) => c.id === 2)!;

test("powerBuff: what a boon gives is read from the text, and a choice of effects or a power that needs a failed save is left to the player", () => {
  assert.equal(effectOf("Energy Shield").kind, "buff");
  assert.equal(effectOf("Energy Shield").buff?.ac, 5);
  assert.equal(effectOf("Buffer").temp, "1d4+4");
  assert.equal(effectOf("Armor of Abeloth").temp, "5");
  assert.deepEqual(effectOf("Ballistic Shield").buff?.resist, ["kinetic", "energy", "ion"]);
  assert.equal(effectOf("Force Blur").buff?.disAgainst, true);
  assert.deepEqual(effectOf("Beacon of Hope").buff?.advSaves, ["wisdom"]);
  const sure = effectOf("Precognition").buff!;
  assert.ok(sure.advAttacks && sure.disAgainst && sure.advSaves?.includes("all"));
  assert.equal(effectOf("Knight Speed").buff?.ac, 2);
  assert.equal(effectOf("Agile Defense").dodge, true);
  // (a power whose boon is bound to a condition, offers a list of effects, or lands only on a failed save, is not read as one)
  assert.notEqual(effectOf("Force Enlightenment").kind, "buff");
  assert.notEqual(effectOf("Reveal Shatterpoint").kind, "buff");
  assert.equal(effectOf("Aura of Purity").buff?.advSaves, undefined);
});

test("a shield power raises the caster's AC until it runs out, and its condition shows what it does", () => {
  start([asPower("Energy Shield"), asPower("Knight Speed")]);
  assert.equal(me().conditions?.length ?? 0, 0);
  useCombat.getState().castPower(0);
  const shield = me().conditions!.find((c) => c.name === "Energy Shield")!;
  assert.ok(shield.mods?.ac === 5, "the shield sits on the caster as a condition with its AC");
  assert.match(useCombat.getState().combatLog.join("\n"), /Energy Shield.*\+5 AC/);
  assert.equal(armorClassNow(me()), 17);
});

test("temporary hit points are taken first, and the dice are rolled", () => {
  start([asPower("Buffer")]);
  useCombat.getState().castPower(0);
  assert.ok((me().tempHp ?? 0) >= 5 && (me().tempHp ?? 0) <= 8);
  assert.equal(me().hp, 30);
});

test("resistance halves the damage types it names, and disadvantage for attackers shows in the attack plan", () => {
  start([asPower("Ballistic Shield"), asPower("Force Blur")]);
  assert.equal(damageFactor(me(), "kinetic"), 1);
  useCombat.getState().castPower(0);
  assert.equal(damageFactor(me(), "kinetic"), 0.5);
  assert.equal(damageFactor(me(), "ion"), 0.5);
  assert.equal(damageFactor(me(), "fire"), 1);
  useCombat.setState({ combatants: useCombat.getState().combatants.map((c) => (c.isPlayer ? { ...c, actions: 1 } : c)) });
  useCombat.getState().castPower(1);
  const plan = attackPlan({ width: 14, height: 8, assets: [] } as any, useCombat.getState().combatants, them(), me(), "melee");
  assert.equal(plan.mode, -1);
});

test("a boon's mechanics give advantage on the saves it names", () => {
  const m = buffMechanics({ advSaves: ["wisdom"], advAttacks: true });
  assert.deepEqual(m.advantageSaves, ["wisdom"]);
  assert.equal(m.ownAttacks.melee, 1);
  assert.equal(m.ownAttacks.ranged, 1);
});

test("a heal of a set amount is read from the power's sentence, and its casting modifier is not added", () => {
  assert.deepEqual([effectOf("Greater Heal").dice, effectOf("Greater Heal").flat], ["70", true]);
  assert.deepEqual([effectOf("Force Mend").dice, effectOf("Force Mend").flat], ["4d8+15", true]);
  assert.equal(effectOf("Master Heal").dice, "9999");
  // (what an aura lets its caster do later with a bonus action is not the cast)
  assert.notEqual(effectOf("Slow-Release Medpac").kind, "heal");
  start([asPower("Greater Heal")]);
  useCombat.setState({ combatants: useCombat.getState().combatants.map((c) => (c.isPlayer ? { ...c, hp: 5, maxHp: 100 } : c)) });
  useCombat.getState().castPower(0);
  assert.equal(me().hp, 75, "5 + 70, with no modifier");
});

test("a weapon-hit boon adds its dice to each hit of the caster", () => {
  assert.deepEqual(effectOf("Force Focus").buff?.extra, { dice: "1d4", type: "force" });
  assert.deepEqual(effectOf("Dark Aura").buff?.extra, { dice: "1d8", type: "necrotic" });
  start([asPower("Force Focus")]);
  useCombat.getState().castPower(0);
  newTurn();
  const before = them().hp;
  useCombat.getState().attack("melee");
  assert.match(useCombat.getState().combatLog.join("\n"), /more force damage/);
  assert.ok(them().hp < before);
});

const newTurn = () => {
  const s = useCombat.getState();
  const i = s.combatants.findIndex((c) => c.isPlayer);
  useCombat.setState({ currentTurn: i, combatants: s.combatants.map((c, k) => (k === i ? { ...c, actions: 1, bonus: 1, attacksLeft: 0, usedTurn: [] } : c)) });
};

// (2026-12-24) Area powers: every creature in the area saves (rules.ts powerArea, useCombat areaTargets)
const areaOf = (name: string) => { const p = named(name); return powerEffect({ level: p.level, description: p.description, duration: p.duration, concentration: p.concentration, range: p.range }, 10); };
test("a save power's area is read from its text and range: a radius from the caster or a point, a cone, a cube, who the caster chooses", async () => {
  const { powerArea } = await import("../../client/src/lib/sw5e/rules");
  assert.deepEqual(areaOf("Force Repulse").area, { at: "self", shape: "radius", feet: 20 });
  assert.deepEqual(areaOf("Force Scream").area, { at: "self", shape: "radius", feet: 15, choose: true });
  assert.deepEqual(areaOf("Burst").area, { at: "self", shape: "radius", feet: 5 });
  assert.deepEqual(areaOf("Acid Wind").area, { at: "self", shape: "cube", feet: 15 });
  assert.deepEqual(powerArea("Each creature in a 20-foot-radius sphere centered on a point you choose within range must make a Dexterity saving throw.", "150 feet"), { at: "target", shape: "radius", feet: 20 });
  assert.deepEqual(powerArea("Each creature in a 15-foot cone must make a Dexterity saving throw.", "Self (15-foot cone)"), { at: "self", shape: "cone", feet: 15 });
  assert.deepEqual(powerArea("A line 100 feet long and 5 feet wide blasts out from you.", "Self (100-foot line)"), { at: "self", shape: "line", feet: 100, width: 5 });
  assert.equal(powerArea("You touch a creature. It must make a Wisdom saving throw.", "Touch"), undefined);
});
test("who an area catches on the grid: a cone ahead and widening, a line, a radius round a point (friends too), never the caster from their own", async () => {
  const { areaTargets } = await import("../../client/src/lib/stores/useCombat");
  const at = (id: number, x: number, y: number, extra: Partial<Combatant> = {}) => ({ id, name: `C${id}`, hp: 10, maxHp: 10, x, y, ...extra }) as Combatant;
  const caster = at(1, 0, 0, { isPlayer: true });
  const ahead = at(2, 2, 0), wide = at(3, 2, 1), behind = at(4, -1, 0), far = at(5, 5, 0), friend = at(6, 3, 0, { ally: true });
  const all = [caster, ahead, wide, behind, far, friend];
  const ids = (cs: Combatant[]) => cs.map((c) => Number(c.id)).sort((a, b) => a - b);
  assert.deepEqual(ids(areaTargets(all, caster, ahead, { at: "self", shape: "cone", feet: 15 })), [2, 3, 6], "ahead within 15 feet, widening; the friend in it too; not behind, not past its end");
  assert.deepEqual(ids(areaTargets(all, caster, ahead, { at: "self", shape: "cone", feet: 15, choose: true })), [2, 3], "the caster chooses: foes only");
  assert.deepEqual(ids(areaTargets(all, caster, ahead, { at: "self", shape: "line", feet: 30, width: 5 })), [2, 5, 6], "a line straight ahead");
  assert.deepEqual(ids(areaTargets(all, caster, far, { at: "target", shape: "radius", feet: 10 })), [5, 6], "round the point picked out");
  assert.deepEqual(ids(areaTargets(all, caster, ahead, { at: "self", shape: "radius", feet: 5 })), [4], "5 feet round the caster: the one beside them");
});
test("casting an area power: one damage roll, each creature in it saves, the log names who was caught", () => {
  const repulse = { ...asPower("Force Repulse"), ...areaOf("Force Repulse"), modifier: 3, attack: 6, dc: 14 } as CombatPower;
  useCombat.getState().initiateCombat(player, [foe(2, 2), { ...foe(3, 1), y: 4 }, { ...foe(4, 12), y: 3 }], { powers: [repulse], powerPoints: 20, meleeDice: "1d6", meleeAttack: 5, meleeWeapon: "Vibroblade", reach: 5 } as Partial<Combatant>, true, { width: 14, height: 8, assets: [] } as any, { x: 1, y: 3 }, []);
  const s = useCombat.getState();
  const i = s.combatants.findIndex((c) => c.isPlayer);
  useCombat.setState({ currentTurn: i, autoEnd: false, targetId: 2, combatants: s.combatants.map((c, k) => (k === i ? { ...c, actions: 1, bonus: 1, attacksLeft: 0, usedTurn: [] } : c)) });
  useCombat.getState().castPower(0);
  const log = useCombat.getState().combatLog.join(" | ");
  assert.match(log, /casts Force Repulse \(20-foot radius from the caster\): Trooper 2, Trooper 3 in it/);
  assert.doesNotMatch(log, /Trooper 4 (saves|fails)/, "the far one is out of it");
  assert.ok(useCombat.getState().combatants.filter((c) => c.id === 2 || c.id === 3).every((c) => c.hp < 40), "both hurt (half on a save at least)");
});

// (2026-12-24) Damage that comes later (rules.ts powerLater, useCombat Combatant.later and endTurn)
test("damage a power leaves to come is read from its text: once at the end of the target's next turn, or each turn until a save", () => {
  assert.deepEqual(areaOf("Acid Dart").later, { dice: "2d4", type: "acid" });
  assert.deepEqual(areaOf("Corrosive Sphere").later, { dice: "5d4", type: "acid" });
  assert.deepEqual(areaOf("Corrosive Sphere").area, { at: "target", shape: "radius", feet: 20 });
  assert.deepEqual(areaOf("Hysteria").later, { dice: "4d10", type: "psychic", repeat: true, save: "wisdom" });
  assert.equal(areaOf("Force Push/Pull").later, undefined);
});
test("Acid Dart: the hit now, then its acid at the end of the target's next turn, once", () => {
  const dart = { ...asPower("Acid Dart"), ...areaOf("Acid Dart"), modifier: 3, attack: 30, dc: 14 } as CombatPower;
  start([dart]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  const afterHit = them().hp;
  assert.ok(afterHit < 40 && them().later?.length === 1, "hit, and the acid is on it");
  // (the foe's turn ends: the acid bites; the next time, nothing more)
  useCombat.setState({ currentTurn: useCombat.getState().combatants.findIndex((c) => c.id === 2) });
  useCombat.getState().nextTurn();
  const log = useCombat.getState().combatLog.join(" | ");
  assert.match(log, /Trooper 2 takes \d+ acid damage from Acid Dart/);
  assert.ok(them().hp < afterHit && !them().later, "once, then gone");
});
test("Hysteria: each turn the target saves or takes the damage; a save ends the power and its fright", () => {
  const hysteria = { ...asPower("Hysteria"), ...areaOf("Hysteria"), modifier: 3, attack: 6, dc: 30 } as CombatPower;
  start([hysteria]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  assert.ok(them().later?.[0]?.repeat, "it failed the first save (DC 30): the nightmare is on it");
  useCombat.setState({ currentTurn: useCombat.getState().combatants.findIndex((c) => c.id === 2) });
  useCombat.getState().nextTurn();
  assert.match(useCombat.getState().combatLog.join(" | "), /Trooper 2 takes \d+ psychic damage from Hysteria/);
  assert.ok(them().later?.length === 1, "still on it after a failed save");
  // (a save made: lower the DC to 0 on what it carries, then end its turn again)
  useCombat.setState({ combatants: useCombat.getState().combatants.map((c) => (c.id === 2 ? { ...c, later: c.later!.map((l) => ({ ...l, dc: 0 })) } : c)) });
  const before = them().hp;
  useCombat.setState({ currentTurn: useCombat.getState().combatants.findIndex((c) => c.id === 2) });
  useCombat.getState().nextTurn();
  assert.match(useCombat.getState().combatLog.join(" | "), /Trooper 2 saves against Hysteria: it ends/);
  assert.ok(!them().later && them().hp === before && !(them().conditions ?? []).some((x) => x.source === "Hysteria"), "no damage, no fright, no more");
});

test("Acid Dart missing still splashes half its first damage, and leaves nothing to come", () => {
  const dart = { ...asPower("Acid Dart"), ...areaOf("Acid Dart"), modifier: 3, attack: -30, dc: 14 } as CombatPower;
  assert.equal(dart.halfOnMiss, true);
  start([dart]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  assert.match(useCombat.getState().combatLog.join(" | "), /but misses: \d+ damage splashes it/);
  assert.ok(them().hp < 40 && !them().later);
});

test("the squares an area power would take in, for the map to show before the cast: a cone ahead, never the caster's own", async () => {
  const { areaSquares } = await import("../../client/src/lib/stores/useCombat");
  const caster = { id: 1, name: "A", hp: 9, maxHp: 9, x: 0, y: 2, isPlayer: true } as Combatant;
  const aim = { id: 2, name: "B", hp: 9, maxHp: 9, x: 3, y: 2 } as Combatant;
  const cone = areaSquares({ width: 8, height: 5 }, caster, aim, { at: "self", shape: "cone", feet: 15 });
  assert.ok(cone.some(([x, y]) => x === 3 && y === 2) && cone.some(([x, y]) => x === 3 && y === 1), "ahead, and widening");
  assert.ok(!cone.some(([x]) => x === 0) && !cone.some(([x]) => x > 3), "not the caster's square, not past its end");
  const ball = areaSquares({ width: 8, height: 5 }, caster, aim, { at: "target", shape: "radius", feet: 5 });
  assert.equal(ball.length, 9, "5 feet round the one picked out: its square and the eight round it");
});

// (2026-12-28, T-016) Weapon-strike powers: the casting is a weapon attack, its extra damage and its rider read from the text
const strikeAt = (name: string, level: number) => { const p = named(name); return { name, cost: 0, castTime: "action", ...powerEffect({ level: p.level, description: p.description, range: p.range }, level), modifier: 3, attack: 6, dc: 14 } as CombatPower; };
test("weapon-strike powers are read from their text: the attack, the extra damage from 5th level, the rider and how it grows", () => {
  assert.deepEqual(strikeAt("Rime Strike", 1).strike, { attack: "melee", rider: { kind: "still", dice: "1d8", type: "cold" } });
  assert.deepEqual(strikeAt("Rime Strike", 5).strike, { attack: "melee", extra: { dice: "1d8", type: "cold" }, rider: { kind: "still", dice: "2d8", type: "cold" } });
  assert.deepEqual(strikeAt("Ionic Strike", 11).strike?.rider, { kind: "reacts", dice: "3d6", type: "ion" });
  assert.deepEqual(strikeAt("Sonic Strike", 1).strike?.rider, { kind: "hum", dice: "1d4", type: "sonic" });
  assert.deepEqual(strikeAt("Sonic Shot", 1).strike, { attack: "ranged", rider: { kind: "moves", type: "sonic" } });
  assert.deepEqual(strikeAt("Lightning Charge", 1).strike?.rider, { kind: "leap", type: "lightning" });
  assert.equal(strikeAt("Illusory Strike", 5).strike?.rider, undefined, "a rider the text gives no regular wording for is described");
});
const foeTurn = () => { useCombat.setState({ currentTurn: useCombat.getState().combatants.findIndex((c) => c.id === 2) }); useCombat.getState().nextTurn(); };
const strikeLog = () => useCombat.getState().combatLog.join(" | ");
test("Rime Strike: the weapon hits with the power; a foe that does not move takes the cold when the caster's next turn begins", () => {
  start([strikeAt("Rime Strike", 5)]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  assert.match(strikeLog(), /Adept casts Rime Strike\. \| Adept hits Trooper 2/);
  assert.match(strikeLog(), /Rime Strike rides on Trooper 2: unless it moves 5 feet/);
  const hp = them().hp;
  foeTurn();
  assert.match(strikeLog(), /Trooper 2 takes \d+ cold damage from Rime Strike \(it did not move\)/);
  assert.ok(them().hp < hp && !them().strikeMarks?.length, "bitten once, then gone");
});
test("Ionic Strike bites when the target takes a reaction; Sonic Strike when a foe ends its turn beside the caster", () => {
  start([strikeAt("Ionic Strike", 1)]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  // (walking away provokes its opportunity attack: a reaction)
  useCombat.getState().moveTo(0, 0);
  assert.match(strikeLog(), /from Ionic Strike \(it takes a reaction\)/);
  start([strikeAt("Sonic Strike", 1)]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  assert.match(strikeLog(), /Adept hums with Sonic Strike/);
  foeTurn();
  assert.match(strikeLog(), /Trooper 2 takes \d+ sonic damage from Adept's Sonic Strike \(it ends its turn beside them\)/);
});
test("Saber Strike and Storming Shot: an extra die of the weapon's type, and the condition the hit gives (on a failed save, or outright)", () => {
  assert.deepEqual(strikeAt("Saber Strike", 1).strike, { attack: "melee", extra: { dice: "1d10", type: "" }, condition: { name: "Prone", save: "strength" } });
  assert.deepEqual(strikeAt("Storming Shot", 1).strike, { attack: "ranged", condition: { name: "Shocked" } });
  start([strikeAt("Saber Strike", 1)]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  assert.match(strikeLog(), /Adept casts Saber Strike\. \| Adept hits Trooper 2/);
  assert.match(strikeLog(), /Trooper 2 (is knocked prone|resists being prone \(STR save, DC 14\))/);
});
test("a ranged strike power with no ranged weapon fails, as its text says", () => {
  start([strikeAt("Rime Shot", 1)]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  assert.match(strikeLog(), /casts Rime Shot, but has no ranged weapon to strike with: the power fails/);
});

// (2026-12-28) A described power: cast as its text says, its text shown, and what it would do offered for the player to put on the targets they pick
const described = (name: string) => { const p = named(name); return { name, cost: powerCost(p), castTime: "action", ...powerEffect({ level: p.level, description: p.description, duration: p.duration }, 10), text: p.description, outcome: describedOutcome(p.description, p.duration), mark: powerMark(p.description), modifier: 3, attack: 6, dc: 14 } as CombatPower; };
test("a described power is cast, its text shown, and its outcome offered; applied, it puts a save, damage, a condition or a note on the targets", () => {
  start([described("Slow")]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  const offer = useCombat.getState().offer!;
  assert.ok(offer && offer.source === "Slow" && offer.read.save === "constitution" && offer.dc === 14 && offer.target === 2, "the save the text names, at the caster's DC, on the one picked out");
  assert.match(strikeLog(), /Adept casts Slow: A hostile creature/);
  useCombat.getState().applyOutcome({ targets: [2], save: { ability: "constitution", dc: 30 }, damage: { dice: "2d6", type: "cold" }, condition: { name: "Restrained", rounds: 2 }, note: { text: "1 slowed level", rounds: 3 } });
  const foe = them();
  assert.equal(useCombat.getState().offer, null);
  assert.ok(foe.hp < 40, "the damage");
  assert.ok(foe.conditions?.some((c) => c.name === "Restrained" && c.rounds === 2), "the condition for its turns");
  assert.ok(foe.conditions?.some((c) => c.note === "1 slowed level" && c.rounds === 3), "a note that lasts and ends by itself");
  assert.match(strikeLog(), /Slow: Trooper 2 fails the CON 30 save, takes \d+ cold damage, is restrained for 2 turns, 1 slowed level \(3 turns\)/);
});
test("the effects several powers need: a mark (Hex), damage back at an attacker (Shocking Shield), a weapon a power gives (Sonic Fists)", () => {
  assert.deepEqual(powerMark(named("Hex").description), { dice: "1d6", type: "necrotic", weapon: false });
  assert.deepEqual(powerMark(named("Target Lock").description), { dice: "1d6", weapon: true });
  assert.deepEqual(effectOf("Shocking Shield").buff?.thorns, { dice: "2d8", type: "lightning", melee: true, feet: 5 });
  assert.deepEqual(effectOf("Shroud of Darkness").buff?.thorns, { dice: "2d8", type: "necrotic", melee: false, feet: 10 });
  const shear = named("Dark Shear");
  assert.deepEqual(powerEffect({ ...shear, level: shear.level }, 10).buff?.weapon, { name: "Dark Shear", dice: "2d6", type: "psychic", props: ["finesse", "light", "thrown"] });
  start([described("Hex")]);
  useCombat.setState({ targetId: 2 });
  useCombat.getState().castPower(0);
  assert.ok(them().conditions?.some((c) => c.mark?.dice === "1d6" && c.by === 1), "the mark is on the target, the caster's");
  assert.match(strikeLog(), /Adept casts Hex on Trooper 2: \+1d6 necrotic on each of Adept's hits on it/);
  useCombat.getState().applyOutcome(null);
  // the caster's melee hit on it deals the mark's dice more
  useCombat.setState({ combatants: useCombat.getState().combatants.map((c) => (c.id === 1 ? { ...c, x: 1, y: 3, actions: 1, attacksLeft: 0 } : c.id === 2 ? { ...c, x: 2, y: 3 } : c)) });
  useCombat.getState().attack("melee");
  if (/Adept hits Trooper 2/.test(strikeLog())) assert.match(strikeLog(), /more necrotic damage \(Hex\)/);
  start([asPower("Sonic Fists")]);
  useCombat.getState().castPower(0);
  const me = useCombat.getState().combatants.find((c) => c.id === 1)!;
  const spec = playerSpecOf(me, "melee")!;
  assert.equal(spec.name, "Sonic Fists");
  assert.equal(spec.dice, "1d10");
  assert.equal(spec.damageType, "sonic");
});
