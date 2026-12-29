// The weapon properties played since 2026-10-26 (second round): bright, biting and corruption strikes that force a save, specialized,
// penetrating shots, switch weapons, smart weapons and modal weapons.
import test from "node:test";
import assert from "node:assert/strict";
import { useCombat, attackPlan, playerSpec, bonusAttackKinds, type Combatant } from "../../client/src/lib/stores/useCombat";
import { carriedWeapons } from "../../client/src/lib/sw5e/characterCalculation";

test("a weapon's properties are read once, for both fights (shared/logic/gear.ts): a number, a word, the range, volleys", async () => {
  const { propertyNumber, hasProperty, propertyRange, firesVolleys } = await import("../../shared/logic/gear");
  const props = ["Power cell (range 80/320)", "reload 12", "burst 4", "keen 1", "two-handed"];
  assert.equal(propertyNumber(props, "keen"), 1);
  assert.equal(propertyNumber(props, "reload"), 12);
  assert.equal(propertyNumber(props, "vicious"), 0);
  assert.ok(hasProperty(props, "two-handed") && !hasProperty(props, "light"));
  assert.deepEqual(propertyRange(props), [80, 320]);
  assert.ok(firesVolleys(props) && !firesVolleys(["light"]));
});

const player = { id: 1, name: "Duelist", currentHp: 30, maxHp: 30, armorClass: 14, level: 5, abilityScores: { strength: 10, dexterity: 16, constitution: 12, intelligence: 10, wisdom: 10, charisma: 10 }, speed: 30, conditions: [] } as any;
const foe = (id: number, x: number, extra: Partial<Combatant> = {}): any => ({ id, name: `Thug ${id}`, hp: 40, maxHp: 40, armorClass: 5, initiative: 0, x, y: 3, attackBonus: 1, damageDice: "1d4", rangedAttacker: false, abilities: { strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 }, saves: { dexterity: 0, constitution: 0, wisdom: 0 }, size: "Medium", ...extra });
const arena = { width: 12, height: 8, assets: [] } as any;
const start = (kit: Partial<Combatant>, foes = [foe(2, 2)]) => {
  useCombat.getState().initiateCombat(player, foes, { meleeDice: "1d6", meleeWeapon: "Saber", meleeAttack: 6, meleeDamage: 3, meleeType: "fire", meleeProps: [], ...kit }, true, arena, { x: 1, y: 3 }, []);
  const s = useCombat.getState();
  const mi = s.combatants.findIndex((c) => c.isPlayer);
  useCombat.setState({ currentTurn: mi, combatants: s.combatants.map((c, i) => (i === mi ? { ...c, actions: 1, bonus: 1, attacksLeft: 0 } : c)), autoEnd: false, targetId: foes[0]?.id ?? null });
};
const me = () => useCombat.getState().combatants.find((c) => c.isPlayer)!;
const them = (id = 2) => useCombat.getState().combatants.find((c) => c.id === id)!;
const withDice = (value: number, run: () => void) => {
  const random = Math.random;
  Math.random = () => value;
  try { run(); } finally { Math.random = random; }
};
const log = () => useCombat.getState().combatLog.join(" | ");

test("bright: the target saves (Dex, DC the lower of 8 + attack and the number); failed, it takes the damage and burns again", () => {
  start({ meleeProps: ["Bright 13", "luminous"], meleeAbility: "dexterity" });
  useCombat.getState().setWeaponMode({ saveStrike: true });
  withDice(0.01, () => useCombat.getState().attack("melee"));
  assert.match(log(), /\(bright 13\): DEX save \d+ against DC 13, failed/);
  assert.ok(them().hp < 40);
  assert.deepEqual(them().afterburn, { amount: 3, type: "fire" });
  // A high roll saves
  start({ meleeProps: ["Bright 13"] });
  useCombat.getState().setWeaponMode({ saveStrike: true });
  withDice(0.99, () => useCombat.getState().attack("melee"));
  assert.match(log(), /saved/);
  assert.equal(them().hp, 40);
});

test("specialized: the property's number is the DC on its own", () => {
  start({ meleeAttack: 2, meleeProps: ["Bright 15", "specialized (bright)"] });
  useCombat.getState().setWeaponMode({ saveStrike: true });
  withDice(0.01, () => useCombat.getState().attack("melee"));
  assert.match(log(), /against DC 15/);
});

test("biting: a failed Con save leaves the target's next attack at disadvantage; corruption: no hit points back", () => {
  start({ meleeType: "acid", meleeProps: ["Biting 13"] });
  useCombat.getState().setWeaponMode({ saveStrike: true });
  withDice(0.01, () => useCombat.getState().attack("melee"));
  assert.equal(them().shaken, true, log());
  const plan = attackPlan(arena, useCombat.getState().combatants, them(), me(), "melee");
  assert.equal(plan.mode, -1);
  assert.ok(plan.reasons.some((r) => /biting/.test(r)));
  start({ meleeType: "necrotic", meleeProps: ["Corruption 13"] });
  useCombat.getState().setWeaponMode({ saveStrike: true });
  withDice(0.01, () => useCombat.getState().attack("melee"));
  assert.equal(them().blighted, me().id, log());
});

test("penetrating: the shot goes on into the creature behind the target", () => {
  start({ rangedDice: "2d6", rangedWeapon: "Beam rifle", rangedAttack: 30, rangedDamage: 2, rangedType: "energy", rangedProps: ["penetrating 2", "power cell (range 100/400)"] }, [foe(2, 4), foe(3, 6)]);
  useCombat.getState().setWeaponMode({ penetrate: true });
  withDice(0.5, () => useCombat.getState().attack("ranged"));
  assert.ok(them(2).hp < 40, log());
  assert.ok(them(3).hp < 40, `the one behind: ${log()}`);
  assert.match(log(), /goes through Thug 2 into Thug 3/);
});

test("switch: the weapon's alternate damage, turned to in turn", () => {
  const c = { rangedDice: "1d8", rangedType: "energy", rangedSwitch: { dice: "2d4", types: ["acid", "cold"] }, switched: 2 } as unknown as Combatant;
  assert.deepEqual([playerSpec(c, "ranged")!.dice, playerSpec(c, "ranged")!.damageType], ["2d4", "cold"]);
  assert.deepEqual([playerSpec({ ...c, switched: 0 }, "ranged")!.dice, playerSpec({ ...c, switched: 0 }, "ranged")!.damageType], ["1d8", "energy"]);
});

test("smart weapons use their own Dexterity and proficiency; a modal weapon is carried as each of its modes", () => {
  const ch = { class: "operative", level: 9, abilityScores: { strength: 10, dexterity: 8, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10 }, equipment: ["Smart pistol", "Bo-rifle"] };
  const ws = carriedWeapons(ch);
  const smart = ws.find((w) => w.name === "Smart pistol")!;
  assert.ok(smart, ws.map((w) => w.name).join(", "));
  // Dexterity 15 (+2) in place of 8 (-1); +2 proficiency in place of the level's +4 when proficient
  assert.equal(smart.attackBonus, 2 + (smart.proficient ? 2 : 0));
  assert.equal(smart.damageBonus, 2);
  const modes = ws.filter((w) => w.name.startsWith("Bo-rifle ("));
  assert.deepEqual(modes.map((w) => [w.name, w.ranged]), [["Bo-rifle (blaster rifle)", true], ["Bo-rifle (techstaff)", false]]);
});

// (2026-12-24) Disarming (Wretched Hives)
const armed = (attacks: { name: string }[]) => ({ profile: { attacks: attacks.map((a) => ({ ...a, bonus: 3, damage: "1d6", damageType: "kinetic", range: 5 })) } }) as Partial<Combatant>;
const sequence = (values: number[], run: () => void) => {
  const random = Math.random;
  let i = 0;
  Math.random = () => values[Math.min(i++, values.length - 1)];
  try { run(); } finally { Math.random = random; }
};
test("disarming: a critical hit on one holding a weapon; failed its STR save, it drops the weapon at its feet and picks it up when its turn begins", () => {
  start({ meleeProps: ["Disarming"], meleeWeapon: "Chained dagger" }, [foe(2, 2, armed([{ name: "Vibroblade" }, { name: "Bite" }]))]);
  // (a natural 20, then low rolls: the damage, and the foe's save)
  sequence([0.99, 0.01], () => useCombat.getState().attack("melee"));
  assert.match(log(), /Thug 2 drops Vibroblade \(disarming: failed STR save against DC \d+\)/);
  assert.equal(them().dropped, "Vibroblade");
  sequence([0.5], () => useCombat.getState().nextTurn());
  assert.match(log(), /Thug 2 picks up Vibroblade/);
  assert.equal(them().dropped, undefined);
});
test("disarming does nothing without a critical hit, nor against a creature with only its body to fight with", () => {
  start({ meleeProps: ["Disarming"] }, [foe(2, 2, armed([{ name: "Vibroblade" }]))]);
  sequence([0.6, 0.01], () => useCombat.getState().attack("melee"));
  assert.doesNotMatch(log(), /drops|keeps hold/);
  start({ meleeProps: ["Disarming"] }, [foe(2, 2, armed([{ name: "Claws" }, { name: "Bite" }]))]);
  sequence([0.99, 0.01], () => useCombat.getState().attack("melee"));
  assert.doesNotMatch(log(), /drops|keeps hold/);
});

// (2026-12-24) Double-weapon fighting (Player's Handbook, chapter 9)
test("double: after the Attack action with a light double weapon, a bonus attack with its other end, its die the double's, no ability modifier to hit", () => {
  start({ meleeWeapon: "Splitshoto", meleeDice: "1d8", meleeAttack: 6, meleeDamage: 3, meleeAbility: "dexterity", meleeProps: ["Double (1d8 energy)", "interlocking", "light", "luminous"], abilities: { strength: 10, dexterity: 16, constitution: 12, intelligence: 10, wisdom: 10, charisma: 10 } as any });
  assert.equal(bonusAttackKinds(me()).length, 0, "not before the Attack action");
  withDice(0.6, () => useCombat.getState().attack("melee"));
  const kinds = bonusAttackKinds(me());
  assert.deepEqual(kinds.map((k) => [k.kind, k.label, k.source]), [["offhand", "Splitshoto (other end)", "Double-weapon fighting"]]);
  const end = playerSpec(me(), "offhand")!;
  assert.deepEqual([end.bonus, end.dice, end.damageBonus, end.properties.some((p) => /^double/i.test(p))], [3, "1d8", 3, false]);
  // (a double weapon that is not light gives no such attack)
  start({ meleeWeapon: "Splitsaber", meleeDice: "2d4", meleeProps: ["Double (2d4 energy)", "interlocking", "luminous"] });
  withDice(0.6, () => useCombat.getState().attack("melee"));
  assert.equal(bonusAttackKinds(me()).length, 0);
});
test("interlocking: taken apart, a weapon in each hand (no double), two-weapon fighting; locked together again, as it was; the free interaction once a turn", () => {
  const props = ["Double (1d8 energy)", "interlocking", "light", "luminous"];
  start({ meleeWeapon: "Splitshoto", meleeDice: "1d8", meleeAttack: 6, meleeDamage: 3, meleeProps: props });
  useCombat.getState().interlock();
  assert.match(log(), /takes Splitshoto apart into two \(an object interaction\)/);
  assert.deepEqual([me().offhand?.name, me().meleeProps], ["Splitshoto (second half)", ["interlocking", "light", "luminous"]]);
  withDice(0.6, () => useCombat.getState().attack("melee"));
  assert.deepEqual(bonusAttackKinds(me()).map((k) => k.source), ["Two-weapon fighting"]);
  // (the interaction used and the action spent on the attack: no third change this turn)
  useCombat.getState().interlock();
  assert.ok(me().split, "refused");
  // (a new turn: apart, then together again with the action, the interaction gone)
  start({ meleeWeapon: "Splitshoto", meleeDice: "1d8", meleeAttack: 6, meleeDamage: 3, meleeProps: props });
  useCombat.getState().interlock();
  useCombat.getState().interlock();
  assert.match(log(), /locks Splitshoto back together \(an action\)/, "the second interaction of the turn is the action");
  assert.deepEqual([me().offhand, me().meleeProps, me().split, me().actions], [undefined, props, undefined, 0]);
});

// (2026-12-28) Deafened (the condition's text): a creature that can neither see nor hear does not notice one hiding; deafened alone, it still sees
test("hiding: a foe both blinded and deafened is not among those hidden from; deafened or blinded alone, it still counts", () => {
  const sharp = (conditions: string[]) => ({ ...foe(2, 6), saves: { wisdom: 30 }, conditions: conditions.map((name) => ({ name, rounds: 5 })) });
  const tryHide = (conditions: string[]) => {
    start({}, [sharp(conditions)]);
    sequence([0.5], () => useCombat.getState().standard("hide"));
    return useCombat.getState().combatLog.join(" | ");
  };
  assert.match(tryHide(["Blinded", "Deafened"]), /tries to hide: Stealth \d+ against 0, unseen/, "neither sees nor hears: nobody to hide from");
  assert.match(tryHide(["Deafened"]), /against 40, seen/, "deafened, it still sees");
  assert.match(tryHide(["Blinded"]), /against 40, seen/, "blinded, it still hears");
});

// (2026-12-28) A foe strikes the mount when it is easier to hit than its rider (Mounted Combat: the attacker chooses)
test("a foe strikes a rider's mount when the mount is easier to hit; one as hard to hit as the rider is left alone", () => {
  const ridden = (ac: number) => {
    useCombat.getState().initiateCombat({ ...player, armorClass: 18 }, [foe(2, 2)], { mounted: { id: "b1", name: "Dewback", hp: 30, maxHp: 30, ac, speed: 40, size: "Large" } } as Partial<Combatant>, false, { width: 12, height: 8, assets: [] } as any, { x: 0, y: 3 }, []);
    const s = useCombat.getState();
    useCombat.setState({ autoEnd: false, currentTurn: s.combatants.findIndex((c) => c.id === 1) });
    // (the foe's turn: its steps, as the page plays them one by one)
    sequence([0.6], () => { useCombat.getState().nextTurn(); for (let k = 0; k < 6; k++) useCombat.getState().aiStep(); });
    return useCombat.getState().combatLog.join(" | ");
  };
  assert.match(ridden(8), /Thug 2 (hits|attacks) Dewback, Duelist's mount, with/, "the softer target");
  assert.doesNotMatch(ridden(18), /Duelist's mount/, "as hard to hit as its rider: the rider is struck");
});

// (2026-12-28, T-018) Weapon focuses: the weapon's class from Wretched Hives' "Weapons by Class", +1 damage and the critical rider with a focused weapon
test("a weapon's class for focuses: the book's table, its vibro- weapons spelled vight-, else the last word of the name (house rule)", async () => {
  const { weaponClassOf } = await import("../../client/src/lib/sw5e/characterCalculation");
  assert.equal(weaponClassOf("Lightsaber"), "Blade", "listed");
  assert.equal(weaponClassOf("Blaster pistol"), "Sidearm");
  assert.equal(weaponClassOf("Vibroblade"), "Blade", "the table's vightblade");
  assert.equal(weaponClassOf("Vibrostaff"), "Polearm", "the table's vightstaff");
  assert.equal(weaponClassOf("Vibrodagger"), "Trip", "the table's vightdagger");
  assert.equal(weaponClassOf("Sonic rifle"), "Rifle", "not in the table: by its last word");
  assert.equal(weaponClassOf("Shatter cannon"), "Heavy");
  assert.equal(weaponClassOf("Mysterious thing"), undefined);
});
test("the Weapon Focused feat gives one focus each time; a focused weapon you are proficient with has +1 damage and its critical rider, another weapon none", async () => {
  const { carriedWeapons, combatChoiceSlots, focusFor } = await import("../../client/src/lib/sw5e/characterCalculation");
  const hero = { level: 5, class: "fighter", abilityScores: { strength: 16, dexterity: 14, constitution: 12, intelligence: 10, wisdom: 10, charisma: 10 }, feats: ["Weapon Focused"], equipment: ["Vibroblade", "Blaster pistol"], fighterManeuvers: { styles: [], maneuvers: [], focuses: ["Blade Focus", "Sidearm Focus"] } } as any;
  assert.equal(combatChoiceSlots(hero).focuses, 1, "one feat, one focus");
  assert.deepEqual(focusFor(hero, "Vibroblade"), { name: "Blade Focus", crit: "shaken" });
  assert.equal(focusFor(hero, "Blaster pistol"), undefined, "the second focus is past the feat's one");
  const plain = carriedWeapons({ ...hero, feats: [] });
  const focused = carriedWeapons(hero);
  const blade = (ws: any[]) => ws.find((w) => w.name === "Vibroblade");
  assert.equal(blade(focused)?.proficient, true, "a fighter knows the vibroblade");
  assert.equal(blade(focused).damageBonus, blade(plain).damageBonus + 1, "+1 damage");
  assert.equal(blade(focused).focusCrit, "shaken");
  assert.equal(focused.find((w) => w.name === "Blaster pistol")?.focus, undefined);
});
test("a focused critical hit: one more weapon die (Rifle), the ability twice (Heavy), the target shaken (Blade), laid open to the next attack (Sidearm)", () => {
  // (a natural 20 every time)
  start({ meleeFocus: "shaken" });
  withDice(0.99, () => useCombat.getState().attack("melee"));
  assert.equal(them().shaken, true, "Blade Focus: its next attack at disadvantage");
  start({ meleeFocus: "exposed" });
  withDice(0.99, () => useCombat.getState().attack("melee"));
  assert.deepEqual(them().exposed, { by: 1 }, "Sidearm Focus: the next attack against it at advantage");
  start({ meleeFocus: "twice", meleeAbility: "strength", abilities: { strength: 18 } as any });
  withDice(0.99, () => useCombat.getState().attack("melee"));
  assert.match(log(), /weapon focus \+4/, "the Strength modifier once more");
});
