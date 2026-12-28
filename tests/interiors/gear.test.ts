import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { armourWeight, coverageOf, type Item } from "../../client/src/components/Map/interiors/gear";

const items: Item[] = JSON.parse(fs.readFileSync("shared/data/sw5e/equipment.json", "utf8"));
const named = (name: string) => items.find((i) => i.name === name)!;

test("every armour and shield has a model of its own, and its weight is the rules data's own class", () => {
  assert.equal(coverageOf(named("Combat suit")).model, "sw5e-armour/combat-suit");
  assert.equal(coverageOf(named("Composite armor")).model, "sw5e-armour/composite-armor");
  assert.equal(coverageOf(named("Battle armor")).model, "sw5e-armour/battle-armor");
  assert.equal(coverageOf(named("Heavy shield generator")).model, "sw5e-armour/heavy-shield-generator");
  assert.equal(coverageOf(named("Heavy physical shield")).model, "sw5e-armour/heavy-physical-shield");
  assert.equal(coverageOf(named("Combat suit")).bucket, "dedicated");
  assert.equal(armourWeight(named("Battle armor")), "heavy");
  assert.equal(armourWeight(named("Blaster rifle")), undefined);
});
test("weapons, kits, tools and prostheses are covered as they are modelled", () => {
  assert.equal(coverageOf(named("Blaster rifle")).bucket, "shared");
  assert.equal(coverageOf(named("Vibroblade")).model, "kenney-kitbash/vibro-blade");
  assert.deepEqual([coverageOf(named("Lightsaber")).bucket, coverageOf(named("Lightsaber")).model], ["dedicated", "sw5e-sabers/saber-straight"]);
  assert.equal(coverageOf(named("Mechanic's kit")).bucket, "shared");
  assert.equal(coverageOf(named("Tinker's implements")).model, "kenney-kitbash/tool-roll");
  assert.deepEqual([coverageOf(named("Medpac")).bucket, coverageOf(named("Arm prosthesis")).bucket, coverageOf(named("Torso prosthesis")).bucket], ["dedicated", "dedicated", "dedicated"]);
  assert.equal(coverageOf(named("Datapad")).model, "sw5e-hybrids/datapad");
  assert.equal(coverageOf(named("Torso prosthesis")).model, "sw5e-ordnance/torso-prosthesis");
});
test("every model a coverage names exists", () => {
  for (const it of items) {
    const c = coverageOf(it);
    if (c.model) assert.ok(fs.existsSync(`client/public/assets/${c.model}.glb`), `${it.name}: ${c.model}`);
  }
});

import { handOf, weaponFacts, wantsOf, suitStyleOf, suitWorn, glovesOf, bootsOf, hasBandolier, type Gear } from "../../client/src/components/Map/interiors/gear";
import { headFit, torsoFit, HEAD_PLACE, TORSO_PLACE } from "../../client/src/components/Map/interiors/anchors";
import { ITEM_MODELS } from "../../client/src/components/Map/interiors/items";
test("a character's weapon sets their pose and their model; a saber has its own", () => {
  assert.equal(handOf(named("Blaster pistol")), "pistol");
  assert.equal(handOf(named("Blaster rifle")), "rifle");
  assert.equal(handOf(named("Vibroaxe")), "axe");
  assert.equal(handOf(named("Lightsaber")), "saber");
  assert.equal(handOf(named("Medpac")), undefined);
  const gear: Gear = { weapons: [named("Blaster rifle")], carried: [] };
  const w = wantsOf("rifle", gear)[0];
  assert.equal(w.slot, "weapon");
  assert.equal(w.model, "kit:gun_blaster_rifle");   // (a blaster is one of the whole guns of the weapon kit since 2026-11-05, each weapon its own design since 2026-12-07)
  assert.ok(w.grip && w.offHand, "the hand closes on the grip, the other under the handguard");
  assert.ok(w.scale > 0.3 && w.scale < 1.2);
  const saber = wantsOf("saber", { weapons: [named("Lightsaber")], carried: [] });
  assert.deepEqual(saber.map((x) => [x.slot, x.model, x.look, x.blade]), [["weapon", "sw5e-sabers/saber-straight", "weapon", undefined]]);
  // A saber whose name wants another blade is a hilt and a blade shape, joined when they are loaded
  const axe = wantsOf("saber", { weapons: [named("Lightaxe")], carried: [] })[0];
  assert.equal(axe.model, "sw5e-sabers/saber-straight");
  assert.deepEqual(axe.blade, { model: "sw5e-blades/blade-axe", name: "blade-axe", scale: 1 });
  assert.equal(wantsOf("saber", { weapons: [named("Great-saber")], carried: [] })[0].blade?.scale, 1.4);
});
test("shields, kits, medicine and prostheses go where they are worn, each place once", () => {
  const gear: Gear = {
    weapons: [named("Vibroblade")], shield: named("Medium physical shield"),
    carried: [named("Mechanic's kit"), named("Medpac"), named("Tinker's implements"), named("Arm prosthesis"), named("Leg prosthesis"), named("Datapad")],
  };
  const wants = wantsOf("vibro", gear);
  const slots = wants.map((w) => w.slot);
  assert.equal(new Set(slots).size, slots.length, `a slot twice: ${slots}`);
  for (const slot of ["weapon", "shield", "armR", "legL", "hipR", "hipL"]) assert.ok(slots.includes(slot as never), slot);
  assert.ok(slots.length <= 7);
  assert.equal(wants.find((w) => w.slot === "armR")!.model, "kenney-kitbash/prosthesis-arm");
  assert.equal(wants.find((w) => w.slot === "shield")!.model, "sw5e-armour/medium-physical-shield");
  // (the vibroblade is a design of the weapon kit, no file of its own: weapon-kit.test.ts)
  assert.equal(wants.find((w) => w.slot === "weapon")!.model, "kit:melee_vibroblade");
  for (const w of wants) if (!w.model.startsWith("kit:")) assert.ok(fs.existsSync(`client/public/assets/${w.model}.glb`), w.model);
});
test("worn gear with a model goes where the model says, on a free place, and the datapad in the hand is not worn", () => {
  const gear: Gear = { weapons: [], carried: [named("Holster"), named("Ammo Pouch"), named("Backpack"), named("Power belt"), named("Wristpad"), named("Datapad")].filter(Boolean) };
  const wants = wantsOf("", gear);
  const bySlot = Object.fromEntries(wants.map((w) => [w.slot, w.model]));
  assert.equal(bySlot.hipR, "sw5e-worn/holster");
  assert.equal(bySlot.hipL, "sw5e-worn/ammo-pouch");
  assert.equal(bySlot.back, "sw5e-worn/backpack");
  assert.equal(bySlot.belt, "sw5e-worn/power-belt");
  assert.ok(!wants.some((w) => w.model.endsWith("datapad")));
  // Two things for one hip: the second takes the other hip, a third has no place
  const crowded = wantsOf("", { weapons: [], carried: [named("Holster"), named("Holster"), named("Holster")] });
  assert.deepEqual(crowded.map((w) => w.slot).sort(), ["hipL", "hipR"]);
  for (const w of wants) assert.ok(fs.existsSync(`client/public/assets/${w.model}.glb`), w.model);
});
test("an NPC holds what their outfit's pose says and carries what their work suggests", () => {
  assert.equal(wantsOf("pistol", undefined)[0].model, "kit:gun_blaster_pistol");
  assert.equal(wantsOf("vibro", undefined)[0].model, "kit:melee_vibroblade");
  // (a crowd does not carry one gun: a named NPC holds one of the common weapons of their pose, the same each time, held as the pose holds it)
  const held = (hand: "pistol" | "rifle" | "vibro", name: string) => wantsOf(hand, undefined, "guard", name)[0];
  const names = ["Dax Vos", "Mara Vos", "Kel Orn", "Tessa Rho", "Brek Tal", "Ila Venn", "Oren Pike", "Sela Dorn"];
  assert.ok(new Set(names.map((n) => held("rifle", n).model)).size >= 3, "rifles of several designs");
  assert.ok(new Set(names.map((n) => held("vibro", n).model)).size >= 3, "blades of several designs");
  for (const n of names) {
    assert.equal(held("rifle", n).model, held("rifle", n).model);
    const pistol = held("pistol", n);
    assert.deepEqual(pistol.grip, pistol.offHand, `${n}'s ${pistol.model} is held in one hand`);
    const rifle = held("rifle", n);
    assert.notDeepEqual(rifle.grip, rifle.offHand, `${n}'s ${rifle.model} is held in two`);
  }
  assert.deepEqual(wantsOf("", undefined, "medic").map((w) => w.model), ["kenney-kitbash/medpac"]);
  assert.deepEqual(wantsOf("tool", undefined, "mechanic").map((w) => w.slot), ["hipR"]);
  // Force users hold the saber model; the blade's colour is the figure's (models.tsx tints it by its wielder)
  assert.deepEqual(wantsOf("saber", undefined, "patron").map((w) => w.model), ["sw5e-sabers/saber-straight"]);
  assert.deepEqual(wantsOf("saber2", undefined, "inquisitor").map((w) => w.model), ["sw5e-sabers/saber-double"]);
  assert.deepEqual(wantsOf("", undefined, "patron"), []);
});

import { gearOf } from "../../client/src/lib/sw5e/characterCalculation";
test("a character's gear is read from what they wield and wear, by the rules data's class", () => {
  const character = { equipment: ["Vibroblade", "Combat suit", "Medium physical shield", "Medpac", "Arm prosthesis", "Mechanic's kit", "Blaster pistol"], armor: { weapons: ["Vibroblade"], body: "Combat suit", shield: "Medium physical shield" }, abilityScores: {} };
  const gear = gearOf(character);
  assert.deepEqual(gear.weapons.map((w) => w.name), ["Vibroblade"]);
  assert.equal(gear.bodyClass, "light");
  assert.equal(gear.shield?.name, "Medium physical shield");
  assert.deepEqual(gear.carried.map((c) => c.name).sort(), ["Arm prosthesis", "Blaster pistol", "Mechanic's kit", "Medpac"].sort());
  assert.equal(gearOf({ equipment: ["Battle armor"], abilityScores: {} }).bodyClass, "heavy");
  assert.deepEqual(gearOf({ equipment: [] }), { weapons: [], bodyClass: undefined, shield: undefined, carried: [], worn: [] });
  // What is put on, of what is carried
  assert.deepEqual(gearOf({ equipment: ["Respirator", "Backpack"], playState: { wearing: ["Respirator", "Boots"] } }).worn, ["Respirator"]);
  // A prosthesis the surgeon fitted has left the pack but is on the body: it is drawn (and worn)
  const fitted = gearOf({ equipment: ["Backpack"], playState: { augments: [{ name: "Ear prosthesis", parts: ["ear"], prosthesis: true }, { name: "Arm prosthesis", parts: ["arm"], prosthesis: true }] } });
  assert.deepEqual(fitted.carried.map((c) => c.name).sort(), ["Arm prosthesis", "Backpack", "Ear prosthesis"]);
  assert.deepEqual(fitted.worn, ["Ear prosthesis", "Arm prosthesis"]);
  const drawn = wantsOf("", fitted, "", "x").map((w) => [w.slot, w.name ?? w.model]);
  assert.ok(drawn.some(([slot]) => slot === "armR") && drawn.some(([slot, name]) => slot === "head" && name === "ear-prosthesis"), JSON.stringify(drawn));
});

test("a weapon with a model says where the hand closes on it, and an enhanced weapon takes its base weapon's design", () => {
  const saber = wantsOf("saber", { weapons: [named("Lightsaber")], carried: [] })[0];
  assert.ok(saber.grip && Math.abs(saber.grip[2]) < 0.1, `grip ${saber.grip}`);
  // A Force user with no saber of their own item still holds one in their pose
  assert.equal(wantsOf("saber", { weapons: [], carried: [] })[0].model, "sw5e-sabers/saber-straight");
  assert.deepEqual(wantsOf("", { weapons: [], carried: [] }), []);
  // The index sends "Charric Rifle" to a sniper rifle, "Flashy" to a heavy pistol: the weapon kit's designs (a gun's, or a blade's for a sword)
  for (const [name, kind] of [["Charric Rifle", "rifle"], ["Flashy", "pistol"], ["Sparkles", "pistol"], ["Hewey", "sword"]] as const) {
    const w = wantsOf("rifle", { weapons: [{ name, equipmentCategory: "Enhanced" }], carried: [] })[0];
    assert.ok(w && (kind === "sword" ? /^kit:melee_/ : /^kit:gun_/).test(w.model), `${name}: ${w?.model}`);
  }
  assert.equal(wantsOf("rifle", { weapons: [{ name: "Charric Rifle", equipmentCategory: "Enhanced" }], carried: [] })[0].model, "kit:gun_sniper");
  // A bo-rifle has its own model
  assert.equal(wantsOf("staff", { weapons: [{ name: "AB-75 Bo-Rifle", equipmentCategory: "Enhanced" }], carried: [] })[0].model, "sw5e-gear/bo-rifle");
});

test("a musician plays an instrument of the catalogue, the same one each time, and a band is not all one instrument", () => {
  const played = new Set<string>();
  for (const name of ["Figrin", "Doikk", "Tech", "Nalan", "Ickabel", "Tedn", "Lirin"]) {
    const w = wantsOf("play", undefined, "musician", name);
    assert.equal(w.length, 1);
    assert.equal(w[0].slot, "weapon");
    assert.ok(w[0].grip, "it has a grip socket");
    assert.deepEqual(w, wantsOf("play", undefined, "musician", name));
    assert.ok(fs.existsSync(`client/public/assets/${w[0].model}.glb`), w[0].model);
    played.add(w[0].model);
  }
  assert.ok(played.size >= 4, `${played.size} instruments among seven musicians`);
  assert.deepEqual(wantsOf("play", { weapons: [], carried: [] }, "musician", "x"), [], "the player is not a musician");
});

const named2 = (n: string) => ({ name: n, equipmentCategory: "Enhanced" });
test("what is put on the head, neck, trunk and fingers: goggles and masks only when worn, one of each place, rings two at most", () => {
  const base: Gear = { weapons: [], carried: [named2("Darkvision Goggles"), named("Respirator"), named2("Ring of Novice Force Storing"), named2("Ring of Adept Force Storing"), named2("Ring of Master Force Storing"), named2("Tracker utility vest"), named2("Taozin Amulet"), named2("Throat prosthesis")] as any };
  const none = wantsOf("", base, "", "x").map((w) => w.name);
  assert.ok(!none.includes("goggles") && !none.includes("respirator"), "not worn, not drawn");
  const on = wantsOf("", { ...base, worn: ["Darkvision Goggles", "Respirator"] }, "", "x");
  const names = on.map((w) => w.name);
  assert.ok(names.includes("goggles") && names.includes("respirator") && names.includes("tracker-utility-vest") && names.includes("amulet") && names.includes("throat-prosthesis"));
  assert.equal(on.filter((w) => w.slot === "finger").length, 2, "two rings on the fingers");
  assert.equal(on.filter((w) => w.slot === "torso").length, 1);
  // Two things for the same place: the first is drawn
  const two = wantsOf("", { weapons: [], carried: [named2("Darkvision Goggles"), named2("Sunshades")] as any, worn: ["Darkvision Goggles", "Sunshades"] }, "", "x").filter((w) => w.slot === "head");
  assert.equal(two.length, 1);
  for (const w of on) assert.ok(fs.existsSync(`client/public/assets/${w.model}.glb`), w.model);
});

test("a suit put on is drawn as a space suit, a diving suit or a hazard suit; gloves, boots and a bandolier carried show on the figure", () => {
  const names: [string, string][] = [["Space suit", "space"], ["Diving suit", "diving"], ["Water suit", "diving"], ["Hazard suit", "hazard"], ["Chemical suit", "hazard"], ["Flame-proof suit", "hazard"], ["Stabilizer suit", "hazard"], ["Dampening suit", "hazard"], ["Conductive suit", "hazard"], ["Mind-shielding suit", "hazard"]];
  for (const [n, style] of names) {
    assert.equal(suitStyleOf(n), style, n);
    assert.ok(ITEM_MODELS[n.toLowerCase().replace(/ /g, "-")], `${n} has a model`);
  }
  assert.equal(suitStyleOf("Combat suit"), undefined);
  assert.equal(suitStyleOf("Respirator"), undefined);
  const gear = (carried: string[], worn?: string[]): Gear => ({ weapons: [], carried: carried.map(named2) as any, worn });
  assert.equal(suitWorn(gear(["Space suit"], ["Space suit"])), "space");
  assert.equal(suitWorn(gear(["Space suit"], [])), undefined, "only what is put on");
  assert.equal(glovesOf(gear(["Shock gloves"])), "shock");
  assert.equal(glovesOf(gear(["Handwraps (Fine)"])), "plain");
  assert.equal(glovesOf(gear(["Backpack"])), undefined);
  assert.equal(bootsOf(gear(["Rocket boots"])), "rocket");
  assert.equal(bootsOf(gear(["Boots of Hiding"])), "plain");
  assert.equal(hasBandolier(gear(["Bandolier"])), true);
  assert.equal(hasBandolier(gear(["Pouch"])), false);
});

test("worn things are fitted to the skull and the build: every head model lands on the head, a mask in front of a snout, an ear piece at its ear", () => {
  const heads = Object.keys(HEAD_PLACE);
  assert.ok(heads.length >= 9);
  for (const model of heads) {
    assert.ok(ITEM_MODELS[model], `${model} is in the catalogue`);
    for (const t of [{ skull: 0.82 }, { skull: 1 }, { skull: 1.25, lift: 0.01 }, { skull: 1.08, snout: true }]) {
      const box = ITEM_MODELS[model].box;
      const fit = headFit(model, box, t)!;
      assert.ok(fit && fit.scale > 0.5 && fit.scale < 3.2, `${model}: scale ${fit?.scale}`);
      // What it covers lies within a head and a little more
      const reach = [(box[3] - box[0]) / 2, (box[4] - box[1]) / 2, (box[5] - box[2]) / 2].map((h) => h * fit.scale);
      assert.ok(Math.abs(fit.at[0]) + reach[0] < 0.26 * t.skull + 0.05, `${model} x`);
      assert.ok(Math.abs(fit.at[1]) + reach[1] < 0.27, `${model} y ${fit.at[1]} + ${reach[1]}`);
      assert.ok(fit.at[2] + reach[2] < 0.34 && fit.at[2] - reach[2] > -0.2, `${model} z ${fit.at[2]} + ${reach[2]}`);
    }
  }
  const [eyes, mouth, plain, snouted] = [headFit("goggles", ITEM_MODELS.goggles.box, { skull: 1 })!, headFit("respirator", ITEM_MODELS.respirator.box, { skull: 1 })!, headFit("respirator", ITEM_MODELS.respirator.box, { skull: 1 })!, headFit("respirator", ITEM_MODELS.respirator.box, { skull: 1, snout: true })!];
  assert.ok(mouth.at[1] < eyes.at[1], "a mask is below the eyes");
  assert.ok(snouted.at[2] > plain.at[2], "a snout carries the mask forward");
  assert.ok(headFit("commlink-hands-free", ITEM_MODELS["commlink-hands-free"].box, { skull: 1 })!.at[0] < 0, "an earpiece on the right ear");
  assert.ok(headFit("ear-prosthesis", ITEM_MODELS["ear-prosthesis"].box, { skull: 1 })!.at[0] > 0, "a prosthesis on the left");
  assert.equal(headFit("backpack", ITEM_MODELS.backpack.box, { skull: 1 }), undefined);
  // The trunk: a vest wide as the body, an amulet hanging in front of the chest, a collar at the throat
  for (const model of Object.keys(TORSO_PLACE)) for (const bulk of [0.7, 1, 1.5]) {
    const fit = torsoFit(model, ITEM_MODELS[model].box, bulk)!;
    assert.ok(fit.at[1] > 0.1 && fit.at[1] < 0.5 && fit.scale >= 1, `${model} at ${fit.at[1]}`);
    if (TORSO_PLACE[model] === "neck") assert.ok(fit.at[2] > 0.05, "in front of the chest");
  }
  const [wide, narrow] = [torsoFit("tracker-utility-vest", ITEM_MODELS["tracker-utility-vest"].box, 1.5)!, torsoFit("tracker-utility-vest", ITEM_MODELS["tracker-utility-vest"].box, 0.7)!];
  assert.ok(wide.scale > narrow.scale, "a bulkier body takes a bigger vest");
});

import { costumeOfArmour, costumeOfClothes } from "../../client/src/components/Map/interiors/gear";
test("every suit of armour of the rules data is drawn as a costume kit, by what it is made of and its class; clothes where they say what they are (2026-11-29)", () => {
  const suits = items.filter((i) => i.equipmentCategory === "Armor" && /^(Light|Medium|Heavy)$/.test(i.armorClassification ?? ""));
  assert.ok(suits.length >= 15, `${suits.length} suits`);
  for (const s of suits) assert.ok(costumeOfArmour(s.name, armourWeight(s) as "light" | "medium" | "heavy"), s.name);
  assert.equal(costumeOfArmour("Beskar weave armor", "medium")!.costume, "mando");
  assert.equal(costumeOfArmour("Plastoid composite", "medium")!.costume, "trooper");
  assert.equal(costumeOfArmour("Plastoid composite", "medium")!.plate, "#e9edf0");
  assert.equal(costumeOfArmour("Combat suit", "light")!.costume, "rebel");
  assert.equal(costumeOfArmour("Heavy exoskeleton", "heavy")!.costume, "merc");
  assert.equal(costumeOfArmour("Mesh armor", "medium")!.costume, "merc");
  for (const name of ["Clothes, dress uniform", "Clothes, traveler's", "Clothes, clandestine", "Clothes, common"]) assert.ok(named(name), name);
  assert.equal(costumeOfClothes("Clothes, dress uniform"), "imperial");
  assert.equal(costumeOfClothes("Clothes, traveler's"), "spacer");
  assert.equal(costumeOfClothes("Clothes, clandestine"), "smuggler");
  assert.equal(costumeOfClothes("Clothes, common"), undefined);
  assert.equal(costumeOfClothes("Blaster pistol"), undefined);
  // (the armour worn is named in the character's gear)
  assert.equal(gearOf({ equipment: ["Beskar weave armor"], abilityScores: {} }).bodyArmour, "Beskar weave armor");
  assert.equal(gearOf({ equipment: ["Medium physical shield"], abilityScores: {} }).bodyArmour, undefined);
});

test("every weapon of the rules data has a use in a fight, and the clash gallery shows each: the few with no strike of their own are named", () => {
  const weapons = items.filter((i) => i.equipmentCategory === "Weapon");
  const by: Record<string, string[]> = { fire: [], swing: [], throw: [], none: [] };
  for (const w of weapons) by[weaponFacts(w.name, w.weaponClassification).use].push(w.name);
  assert.equal(weapons.length, 217);
  assert.equal(by.fire.length + by.swing.length + by.throw.length + by.none.length, weapons.length);
  assert.equal(weaponFacts("Blaster rifle", "MartialBlaster").use, "fire");
  assert.equal(weaponFacts("Bowcaster").use, "fire");
  assert.equal(weaponFacts("Vibroaxe").use, "swing");
  assert.equal(weaponFacts("Electrostaff").use, "swing");
  assert.equal(weaponFacts("Chakram").use, "throw");
  // (a saber is fought with by its kit: the books' own names)
  assert.deepEqual([weaponFacts("Lightsaber").kit, weaponFacts("Saberstaff").kit, weaponFacts("Crossguard saber").kit, weaponFacts("Broadsaber").kit, weaponFacts("Saberwhip").kit], ["single", "staff", "crossguard", "broad", "whip"]);
  assert.equal(weaponFacts("Vibroblade").saber, false);
  // (what the gallery's caption calls "carried": there is no strike for these yet)
  assert.deepEqual(by.none.sort(), ["Chained dagger", "Electrowhip", "Neuronic whip", "Shock whip", "Vibroflail", "Vibroshield", "Vibrowhip"]);
  assert.ok(by.fire.length > 80 && by.swing.length > 80);
});

// ---- Thrown weapons (2026-11-30, the user: "None of the thrown weapons are drawn in hand"; "The scale of the bolas is too small") ----
import { heldScale } from "../../client/src/components/Map/interiors/gear";

test("thrown weapons are held to be thrown, in the hand at the size they are used at, and each goes as the rules data says", () => {
  const row = (n: string) => named(n) as unknown as { weaponClassification?: string; description?: string; properties?: string[] };
  for (const n of ["Bolas", "Net", "Chakram", "Vibrodart", "Atlatl"]) {
    assert.equal(handOf(named(n)), "throw", n);
    const gear = gearOf({ equipment: [n], armor: { weapons: [n], body: null, shield: null }, abilityScores: {} });
    assert.ok(wantsOf("throw", gear).some((w) => w.slot === "weapon"), `${n} is in the hand`);
  }
  // (a bolas's cords span most of a metre; the catalogue's model is a hand across)
  const box = ITEM_MODELS.bolas.box;
  assert.ok(heldScale("bolas") * (box[3] - box[0]) > 0.5);
  assert.equal(heldScale("vibro-blade"), 0.85, "anything else as the figure draws it");
  const toss = (n: string) => weaponFacts(n, row(n).weaponClassification, { description: row(n).description, properties: row(n).properties }).toss!;
  assert.deepEqual([toss("Bolas").style, toss("Bolas").snare, toss("Bolas").flies], ["twirl", "legs", "bolas"]);
  assert.deepEqual([toss("Net").style, toss("Net").snare], ["cast", "body"]);
  assert.deepEqual([toss("Chakram").style, toss("Chakram").returns, toss("Chakram").snare], ["disc", true, undefined]);
  assert.deepEqual([toss("Vibrodart").style, toss("Vibrodart").returns, toss("Vibrodart").snare], ["flick", false, undefined]);
  assert.deepEqual([toss("Atlatl").grenade, toss("Atlatl").flies, toss("Atlatl").style], [true, "grenade-fragmentation", "overhand"]);
  assert.equal(weaponFacts("Blaster rifle", "MartialBlaster").toss, undefined, "only what is thrown");
});

// ---- A bow's shot is an arrow (2026-12-03, the user: "Shots from the bow are drawn as blaster/laser fire this is WRONG") ----
import { ARROW, isBowModel } from "../../client/src/components/Map/interiors/gear";
import { ARROW_WEAPON } from "../../shared/logic/shooter";

test("bows shoot arrows, drawn as the vibrodart at an arrow's length; a bowcaster fires bolts", () => {
  for (const n of ["Compound bow", "Energy bow", "Lightbow", "Shortbow"]) {
    assert.ok(isBowModel(n) && weaponFacts(n, "MartialBlaster").arrow, n);
    assert.ok(ARROW_WEAPON.test(n), `${n} in a real-time fight`);
  }
  for (const n of ["Bowcaster", "Heavy bowcaster", "Blaster rifle"]) {
    assert.ok(!weaponFacts(n, "MartialBlaster").arrow, n);
    assert.ok(!ARROW_WEAPON.test(n), n);
  }
  const box = ITEM_MODELS[ARROW.model].box;
  const length = (box[5] - box[2]) * ARROW.scale;
  assert.ok(length > 0.6 && length < 0.9, `an arrow's length (${length.toFixed(2)} m)`);
});

import * as THREE from "three";
import { RARITY_HEX, wantOfItem } from "../../client/src/components/Map/interiors/gear";
import { surfaceAt, withFits } from "../../client/src/components/Map/interiors/items";
test("a weapon's modifications are drawn on it, each in its place and in the colour of its rarity", () => {
  const rifle = wantOfItem(named("Blaster rifle"), { mods: [{ name: "Keen Core", rarity: "Legendary" }, { name: "Bayonet" }, { name: "Targeting Rangefinder (Fighting)" }, { name: "Precision Chamber Mk I" }] })!;
  assert.deepEqual(rifle.fits!.map((f) => f.side), ["right", "under", "top", "left"]);
  assert.equal(rifle.fits![0].tint, RARITY_HEX[4]);
  assert.ok(rifle.fits![1].z > 0.3, "a bayonet is by the muzzle");
  // A scope with a zoom of its own is the kit's scope on the rail, so no second one is set there
  assert.equal(wantOfItem(named("Blaster rifle"), { optic: 4, mods: [{ name: "Focusing Scope (Fighting)" }] })!.fits, undefined);
  const saber = wantOfItem(named("Lightsaber"), { mods: [{ name: "Heavy Cell" }, { name: "Comfortable Handle" }] })!;
  assert.deepEqual(saber.fits!.map((f) => f.side), ["right", "left"]);
  assert.equal(wantOfItem(named("Medpac"))!.fits, undefined);
});
test("a modification stands on the weapon's own surface; one with nothing under it is left out", () => {
  const box = (w: number, h: number, l: number) => {
    const g = new THREE.BoxGeometry(w, h, l).toNonIndexed();
    const n = g.attributes.position.count;
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("mark", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    return g;
  };
  const weapon = box(0.04, 0.1, 0.8);
  assert.ok(Math.abs(surfaceAt(weapon, 0, 0.1, "right")! - 0.02) < 1e-6);
  assert.ok(Math.abs(surfaceAt(weapon, 0, 0.1, "under")! + 0.05) < 1e-6);
  assert.equal(surfaceAt(weapon, 0, 0.9, "right"), undefined);
  const fit = { model: "mod-core", y: 0, z: 0.1, side: "right" as const, scale: 0.6, tint: "#ffffff" };
  const made = withFits(weapon, [{ fit, geometry: box(0.05, 0.06, 0.05) }]);
  assert.ok(made.boundingBox!.max.x > 0.04 && made.boundingBox!.min.x > -0.021);
  assert.equal(withFits(weapon, [{ fit: { ...fit, z: 0.9 }, geometry: box(0.05, 0.06, 0.05) }]), weapon);
});
