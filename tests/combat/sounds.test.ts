// The game's sounds (2026-12-11): which shot a weapon makes, what a tabletop fight's log says to play, and the sound plan, a table of every kind of event and its sound that
// this test keeps true by reading the source for the calls
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SFX_NAMES, SOUND_PLAN, ambienceOfPlace, backsOut, fallOff, loadSfxBank, placement, takeFor, fightSound, gunKindOf, shotKindOf } from "../../client/src/components/Map/interiors/fx";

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
  // (2026-12-24) a reload, a saber drawn, a blade's blow that misses one with a blade in hand (and one that misses one without: the plain miss)
  assert.deepEqual(fightSound("Adept reloads Blaster pistol with power cell: 20 shots.", party), { reload: true });
  assert.deepEqual(fightSound("Adept uses their action to draw Lightsaber.", party), { ignite: "on" });
  assert.equal(fightSound("Adept uses their action to draw Blaster rifle.", party), null);
  assert.deepEqual(fightSound("Trooper attacks Adept with Vibroblade but misses (4 against 14).", party, ["Adept"]), { clash: true });
  assert.deepEqual(fightSound("Trooper attacks Adept with Vibroblade but misses (4 against 14).", party, []), { then: "miss" });
  assert.deepEqual(fightSound("Trooper attacks Adept with Claw but misses (4 against 14).", party, ["Adept"]), { then: "miss" });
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
  // (but fx.ts's interface sounds, which App.tsx installs: the clicks, the cancel, the error)
  const fx = fs.readFileSync(path.resolve("client/src/components/Map/interiors/fx.ts"), "utf8");
  out.push(fx.slice(fx.indexOf("// Clicks for the interface"), fx.indexOf("// Renders an effect on an offline context")));
  return out.join("\n");
})();

test("the sound plan lists every sound once and says truly which of them the game plays", () => {
  const named = SOUND_PLAN.map((r) => r.sound).filter((s) => s !== "engine" && s !== "ambience" && s !== "none");
  for (const name of SFX_NAMES) assert.ok(named.includes(name), `${name} is in the plan`);
  assert.equal(new Set(named).size, named.length, "each sound is in one row");
  for (const row of SOUND_PLAN) {
    if (row.sound === "engine") assert.ok(/\bengine\(/.test(sources), "the engines are started somewhere");
    else if (row.sound === "ambience") assert.ok(/\bambience\(/.test(sources), "the ambience is started somewhere");
    else if (row.sound === "none") assert.equal(row.played, false, row.event);
    else assert.equal(new RegExp(`\\bsfx\\.${row.sound}\\(`).test(sources), row.played, `${row.sound} (${row.event}): the plan says played=${row.played}`);
  }
});

test("a button that backs out is heard as a cancel, any other as a click", () => {
  for (const t of ["Cancel", " Close ", "Back", "No", "×"]) assert.ok(backsOut(t), t);
  assert.ok(backsOut("", "Close dialog"), "a dialog's × by its label");
  assert.ok(backsOut("Leave the table", "", "cancel"), "marked");
  for (const t of ["Buy", "Close in on the target", "Back away (Disengage)", "Notes"]) assert.ok(!backsOut(t), t);
});

// (2026-12-24) The dogfight flyby: heard at the closest pass of one that came in fast and near, not of one that drifts by or keeps away
test("a flyby is heard once, at the closest pass of a vessel that closed fast within range, louder the nearer", async () => {
  const { passOf, PASS } = await import("../../shared/logic/dogfightSim");
  type Pass = Parameters<typeof passOf>[0];
  const run = (ds: number[], dt = 0.1) => { let p: Pass; const heard: number[] = []; ds.forEach((d, i) => { const r = passOf(p, d, dt, i * dt); p = r.next; if (r.near !== undefined) heard.push(r.near); }); return heard; };
  const fast = run([200, 150, 100, 50, 20, 40, 90, 150]);
  assert.equal(fast.length, 1, "once");
  assert.ok(Math.abs(fast[0] - (1 - 20 / PASS.within)) < 1e-9, "by how close it came");
  assert.deepEqual(run([60, 59.5, 59, 59.2, 60]), [], "drifting by: not fast enough");
  assert.deepEqual(run([400, 300, 200, 150, 200, 300]), [], "never within range");
});

// (2026-12-24) Ambience by place
test("the ambience of a place: a crowd in a cantina, machinery in a hangar or aboard, the wind outdoors (harder on a bare world), nothing in a house or in space", () => {
  const areas: Record<string, { kind: string; type: string; name?: string; parentId?: string | null }> = {
    sys: { kind: "system", type: "yellow" }, p: { kind: "planet", type: "desert", parentId: "sys" }, j: { kind: "planet", type: "jungle", parentId: "sys" },
    town: { kind: "settlement", type: "city", parentId: "p" }, wild: { kind: "settlement", type: "camp", parentId: "j" },
    can: { kind: "building", type: "cantina", parentId: "town" }, back: { kind: "room", type: "back room", name: "Back room", parentId: "can" },
    hangar: { kind: "building", type: "hangar", parentId: "town" }, home: { kind: "building", type: "house", parentId: "town" }, kitchen: { kind: "room", type: "kitchen", parentId: "home" },
  };
  const w = { areas };
  assert.equal(ambienceOfPlace(w, "can").kind, "crowd");
  assert.equal(ambienceOfPlace(w, "back").kind, "crowd", "a room of the cantina");
  assert.equal(ambienceOfPlace(w, "hangar").kind, "machinery");
  assert.equal(ambienceOfPlace(w, "kitchen").kind, "none");
  assert.deepEqual(ambienceOfPlace(w, "town"), { kind: "wind", strength: 1 });
  assert.ok(ambienceOfPlace(w, "wild").strength < 1, "a jungle is sheltered");
  assert.equal(ambienceOfPlace(w, "sys").kind, "none");
  assert.equal(ambienceOfPlace(w, "sys", true).kind, "machinery", "aboard the ship");
});

// (2026-12-24) Positional sound
test("a sound is placed by where it is from the listener: left or right of the way they face, quieter and duller further off", () => {
  // (facing +y: +x is to the right)
  assert.ok(placement(0, 0, 0, 5, 1).pan > 0.5, "to the right");
  assert.ok(placement(0, 0, 0, -5, 1).pan < -0.5, "to the left");
  assert.ok(Math.abs(placement(0, 0, 0, 0, 8).pan) < 1e-9, "straight ahead");
  assert.ok(placement(0, 0, Math.PI / 2, 0, 5).pan < -0.5, "turned to face +x, a sound along +y is on the left");
  assert.equal(placement(0, 0, 0, 3, 4).far, 5);
  assert.ok(fallOff(0).gain === 1 && fallOff(8).gain === 0.5 && fallOff(20).tone < fallOff(2).tone, "half as loud 8 squares off, duller further");
});

// (2026-12-24) The recorded bank
test("recorded takes listed in the bank's manifest stand in for the code-made sounds, a variant by its argument first; the rest stay code-made", async () => {
  const real = globalThis.fetch;
  const files: Record<string, unknown> = { "/audio/sfx/manifest.json": { "shot:rifle": ["rifle1.ogg"], door: ["door1.ogg", "missing.ogg"] } };
  globalThis.fetch = (async (url: string) => (url in files ? { ok: true, json: async () => files[url], arrayBuffer: async () => new ArrayBuffer(8) } : url.endsWith(".ogg") && !url.includes("missing") ? { ok: true, arrayBuffer: async () => new ArrayBuffer(8) } : { ok: false })) as unknown as typeof fetch;
  try {
    await loadSfxBank({ decodeAudioData: async () => ({}) as AudioBuffer } as unknown as AudioContext);
  } finally { globalThis.fetch = real; }
  assert.equal(takeFor("shot", [false, 0, "rifle"]), "shot:rifle");
  assert.equal(takeFor("shot", [false, 0, "pistol"]), null, "no pistol take: code-made");
  assert.equal(takeFor("door", [true]), "door", "a take that loads is enough");
  assert.equal(takeFor("boom", []), null);
});
