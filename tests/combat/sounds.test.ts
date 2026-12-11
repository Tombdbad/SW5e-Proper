// The game's sounds (2026-12-11): which shot a weapon makes, what a tabletop fight's log says to play, and the sound plan, a table of every kind of event and its sound that
// this test keeps true by reading the source for the calls
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SFX_NAMES, SOUND_PLAN, fightSound, gunKindOf, shotKindOf } from "../../client/src/components/Map/interiors/fx";

test("a weapon's shot is chosen by its damage type and its name", () => {
  const kinds = (list: [string, string][]) => list.map(([w, t]) => shotKindOf(w, t));
  assert.deepEqual(kinds([["Blaster pistol", "energy"], ["Heavy blaster pistol", "energy"], ["Hold-out blaster", "energy"]]), ["pistol", "pistol", "pistol"]);
  assert.deepEqual(kinds([["Blaster rifle", "energy"], ["Blaster carbine", "energy"], ["Sniper rifle", "energy"]]), ["rifle", "rifle", "rifle"]);
  assert.deepEqual(kinds([["Blaster cannon", "energy"], ["Repeater", "energy"], ["Grenade launcher", "kinetic"], ["Heavy blaster rifle", "energy"]]), ["heavy", "heavy", "heavy", "heavy"]);
  assert.deepEqual(kinds([["Slugthrower pistol", "kinetic"], ["Scattergun", "kinetic"], ["Slugthrower rifle", "kinetic"]]), ["slug", "slug", "slug"]);
  assert.deepEqual(kinds([["Ion rifle", "ion"], ["Ion pistol", "ion"], ["Disruptor", "ion"]]), ["ion", "ion", "ion"]);
  assert.deepEqual(kinds([["Sonic pistol", "sonic"], ["Sonic rifle", "sonic"]]), ["sonic", "sonic"]);
  assert.deepEqual(kinds([["Flamethrower", "fire"], ["Incinerator", "fire"]]), ["flame", "flame"]);
  // (a bow is not a slugthrower: kinetic damage alone does not make a bang)
  assert.equal(shotKindOf("Longbow", "kinetic"), "pistol");
  assert.equal(shotKindOf(), "pistol");
});

test("a blow is not a gun, and a gun is known by its name in the log", () => {
  for (const w of ["Vibroblade", "Lightsaber", "Claw", "Bite", "Unarmed strike", "Vibro-knuckles"]) assert.equal(gunKindOf(w), null, w);
  for (const w of ["Blaster pistol", "Heavy repeater", "Ion rifle", "Flamethrower"]) assert.ok(gunKindOf(w), w);
});

test("a tabletop fight's log lines say which sound to play", () => {
  const party = ["Adept", "Droid"];
  const hit = (by: string, target: string, w: string, extra = "") => `${by} hits ${target} (${extra}30 ft.) with ${w} for 7 damage.`;
  // the party's gun: its own shot by kind, then the hit; a critical hit is the heavier one
  assert.deepEqual(fightSound(hit("Adept", "Trooper", "Blaster rifle"), party), { shot: { kind: "rifle", own: true }, then: "hit" });
  assert.deepEqual(fightSound(`Adept hits Trooper (critical hit; 30 ft.) with Blaster pistol for 14 damage (critical hit).`, party), { shot: { kind: "pistol", own: true }, then: "crit" });
  // a foe's gun at the party: the foe's shot, then the party's hurt
  assert.deepEqual(fightSound(hit("Trooper", "Adept", "Ion rifle"), party), { shot: { kind: "ion", own: false }, then: "hurt" });
  // a miss: the shot, then the bolt's ping
  assert.deepEqual(fightSound("Trooper attacks Adept with Blaster cannon (30 ft.) but misses (9 against 14).", party), { shot: { kind: "heavy", own: false }, then: "miss" });
  // blows are the strike they were: no shot
  assert.deepEqual(fightSound("Adept hits Trooper (5 ft.) with Vibroblade for 9 damage.", party), { then: "hit" });
  assert.deepEqual(fightSound("Adept hits Trooper (critical hit; 5 ft.) with Vibroblade for 18 damage (critical hit).", party), { then: "crit" });
  assert.deepEqual(fightSound("Trooper attacks Adept with Claw but misses (4 against 14).", party), { then: "miss" });
  assert.deepEqual(fightSound("Trooper hits Adept (5 ft.) with Claw for 4 damage.", party), { then: "hit" });
  // the rest of a fight
  assert.deepEqual(fightSound("Adept casts Force Push at Trooper.", party), { power: "" });
  assert.equal(fightSound("Adept casts Kolto Cloud.", party)?.power, "heal", "kolto is a healing word");
  assert.deepEqual(fightSound("Adept casts Force Mend on Droid.", party), { power: "heal" });
  assert.deepEqual(fightSound("Trooper is defeated!", party), { fall: true });
  assert.deepEqual(fightSound("Victory! All enemies defeated.", party), { victory: true });
  assert.deepEqual(fightSound("The grenade explodes.", party), { boom: true });
  assert.equal(fightSound("Round 2.", party), null);
});

// The source the game's sounds are called from (not fx.ts itself)
const sources = (() => {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(e.name) && !/interiors[\\/]fx\.ts$/.test(p)) out.push(fs.readFileSync(p, "utf8"));
    }
  };
  walk(path.resolve("client/src"));
  return out.join("\n");
})();

test("the sound plan lists every sound once and says truly which of them the game plays", () => {
  const named = SOUND_PLAN.map((r) => r.sound).filter((s) => s !== "engine" && s !== "none");
  for (const name of SFX_NAMES) assert.ok(named.includes(name), `${name} is in the plan`);
  assert.equal(new Set(named).size, named.length, "each sound is in one row");
  for (const row of SOUND_PLAN) {
    if (row.sound === "engine") assert.ok(/\bengine\(/.test(sources), "the engines are started somewhere");
    else if (row.sound === "none") assert.equal(row.played, false, row.event);
    else assert.equal(new RegExp(`\\bsfx\\.${row.sound}\\(`).test(sources), row.played, `${row.sound} (${row.event}): the plan says played=${row.played}`);
  }
});
