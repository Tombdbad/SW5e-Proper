// The rules data and the world endpoints over real HTTP (server/sw5eRoutes.ts, 2026-12-11: the routes had no test of their own; the browser play-through used them).
// A small Express app on a port the system picks; no database is touched (these routes read the rules JSON and call the world's pure functions).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Server } from "node:http";
import { appearanceOf, registerSw5eRoutes } from "../../server/sw5eRoutes";
import { getWorldCatalog } from "../../server/sw5eData";

let server: Server;
let base = "";
const call = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await r.text();
  let json: any;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json };
};

before(async () => {
  const app = express();
  app.use(express.json({ limit: "100mb" }));
  registerSw5eRoutes(app);
  await new Promise<void>((done) => { server = app.listen(0, "127.0.0.1", () => done()); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(() => new Promise<void>((done) => server.close(() => done())));

test("the manifest names the datasets, and each can be read, searched, limited and trimmed", async () => {
  const manifest = await call("GET", "/api/sw5e");
  assert.equal(manifest.status, 200);
  for (const name of ["equipment", "species", "powers", "monsters", "enhancedItems", "conditions"]) assert.ok(manifest.json.names.includes(name), name);
  const all = await call("GET", "/api/sw5e/species");
  assert.ok(Array.isArray(all.json) && all.json.length > 10);
  const few = await call("GET", "/api/sw5e/species?limit=3&fields=name,id");
  assert.equal(few.json.length, 3);
  assert.deepEqual(Object.keys(few.json[0]).sort(), ["id", "name"]);
  const hit = await call("GET", "/api/sw5e/equipment?search=blaster%20pistol&fields=name");
  assert.ok(hit.json.length >= 1 && hit.json.every((r: any) => /blaster pistol/i.test(r.name)), "a search finds by name");
  assert.equal((await call("GET", "/api/sw5e/nothing")).status, 404);
});

test("a species can be asked for the sentences that say how its skin is marked", async () => {
  const rows = (await call("GET", "/api/sw5e/species?fields=name,appearance")).json as { name: string; appearance: string }[];
  const togruta = rows.find((r) => r.name === "Togruta");
  assert.ok(togruta && /pigment|marking|stripe/.test(togruta.appearance), "a Togruta's markings");
  assert.equal(appearanceOf("They like long walks. They have bright orange tattoos on their cheeks."), "they have bright orange tattoos on their cheeks.");
  assert.equal(appearanceOf("# Heading\nNothing marks them."), "");
});

test("item facts are keyed by lower-case name", async () => {
  const facts = (await call("GET", "/api/sw5e/itemFacts")).json as Record<string, unknown>;
  const names = Object.keys(facts);
  assert.ok(names.length > 100, `${names.length} items with facts`);
  assert.ok(names.every((n) => n === n.toLowerCase()));
});

test("a world is generated with its quests, and checks out clean", async () => {
  const r = await call("POST", "/api/world/generate", { options: { seed: 3, partyLevel: 3 } });
  assert.equal(r.status, 200);
  assert.ok(r.json.world && Object.keys(r.json.world.areas).length > 100, "areas");
  assert.ok(Array.isArray(r.json.world.paths) && typeof r.json.world.counter === "number");
  assert.ok(Array.isArray(r.json.quests) && r.json.quests.length > 0, "quests");
  assert.deepEqual(r.json.problems, []);
  // the same seed, the same world
  const again = await call("POST", "/api/world/generate", { options: { seed: 3, partyLevel: 3 } });
  assert.equal(JSON.stringify(again.json.world), JSON.stringify(r.json.world));
});

test("validate, expand, populate and liven want a world, and answer for one", async () => {
  const { world } = (await call("POST", "/api/world/generate", { options: { seed: 5, partyLevel: 2 } })).json;
  assert.deepEqual((await call("POST", "/api/world/validate", { world })).json, { problems: [] });
  for (const path of ["/api/world/validate", "/api/world/liven"]) assert.equal((await call("POST", path, { world: { nope: 1 } })).status, 400, path);
  for (const path of ["/api/world/expand", "/api/world/populate"]) {
    assert.equal((await call("POST", path, { world, areaId: "no-such-area" })).status, 400, path);
    assert.equal((await call("POST", path, {})).status, 400, path);
  }
  const building = Object.values(world.areas as Record<string, any>).find((a) => a.kind === "building" && a.type === "cantina") ?? Object.values(world.areas as Record<string, any>).find((a) => a.kind === "building");
  const expanded = await call("POST", "/api/world/expand", { world, areaId: building.id, seed: 1 });
  assert.equal(expanded.status, 200);
  assert.ok(expanded.json.world.areas[building.id]);
  assert.ok(Array.isArray(expanded.json.problems));
  const populated = await call("POST", "/api/world/populate", { world: expanded.json.world, areaId: building.id, seed: 2 });
  assert.equal(populated.status, 200);
  const lively = await call("POST", "/api/world/liven", { world });
  assert.equal(lively.status, 200);
  assert.ok(lively.json.world.areas);
});

test("a stat block becomes an occupant, a gang is made for a level, and unknown ones are refused", async () => {
  const catalog = await getWorldCatalog();
  const monster = catalog.monsters.find((m) => /stormtrooper|trooper/i.test(m.name)) ?? catalog.monsters[0];
  const o = await call("POST", "/api/world/occupant", { statBlock: monster.id });
  assert.equal(o.status, 200);
  assert.ok(o.json.id && o.json.name, "an occupant with an id and a name");
  assert.equal((await call("POST", "/api/world/occupant", { statBlock: "no-such-monster" })).status, 404);
  const gang = await call("POST", "/api/world/gang", { level: 4, seed: "abc" });
  assert.equal(gang.status, 200);
  assert.ok(Array.isArray(gang.json) && gang.json.length >= 1);
  // the seed and level are cleaned: a level out of range is held to 1..20
  assert.equal((await call("POST", "/api/world/gang", { level: 99, seed: "../x" })).status, 200);
});

test("a Master's trail needs a world, where the party is, a log and a real kind", async () => {
  const { world } = (await call("POST", "/api/world/generate", { options: { seed: 7, partyLevel: 3 } })).json;
  const here = Object.values(world.areas as Record<string, any>).find((a) => a.kind === "settlement")?.id;
  assert.equal((await call("POST", "/api/world/trainer", {})).status, 400);
  assert.equal((await call("POST", "/api/world/trainer", { world, hereId: here, log: {}, kind: "not a weapon" })).status, 400);
  assert.equal((await call("POST", "/api/world/trainer", { world, hereId: "nowhere", log: {}, kind: "blasters" })).status, 400);
});
