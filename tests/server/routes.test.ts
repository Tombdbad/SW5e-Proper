// The characters, campaigns and debriefs routes over real HTTP (server/routes.ts, 2026-12-28; T-035: they had no test of their own). They write to Postgres, so
// they run against the test copy's database (sw5e_test, never the game's own): the connection of .env with its database swapped. Where that database cannot be
// reached (Postgres not running), the tests are skipped, not failed. Every row a test makes is deleted at its end.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import type { Server } from "node:http";
import pg from "pg";

const env = (() => {
  try { return fs.readFileSync(path.resolve(".env"), "utf8"); } catch { return ""; }
})();
const live = /^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m.exec(env)?.[1];
const testUrl = live ? live.replace(/\/[^/?]+(\?|$)/, "/sw5e_test$1") : undefined;
let reachable = false;
let server: Server | undefined;
let base = "";
const call = async (method: string, p: string, body?: unknown) => {
  const r = await fetch(base + p, { method, headers: { "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await r.text();
  let json: any;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json };
};

before(async () => {
  if (!testUrl || !/\/sw5e_test(\?|$)/.test(testUrl)) return;
  const probe = new pg.Client({ connectionString: testUrl, connectionTimeoutMillis: 3000 });
  try { await probe.connect(); await probe.query("select 1 from characters limit 1"); reachable = true; } catch { reachable = false; } finally { await probe.end().catch(() => {}); }
  if (!reachable) return;
  // (the server's database module reads DATABASE_URL when it is first loaded: the test copy's, set before)
  process.env.DATABASE_URL = testUrl;
  const { registerRoutes } = await import("../../server/routes");
  const { ensureDefaultUser } = await import("../../server/db");
  await ensureDefaultUser();
  const app = express();
  app.use(express.json({ limit: "100mb" }));
  server = await registerRoutes(app);
  await new Promise<void>((done) => server!.listen(0, "127.0.0.1", () => done()));
  base = `http://127.0.0.1:${(server!.address() as { port: number }).port}`;
});
after(async () => {
  if (server) await new Promise<void>((done) => server!.close(() => done()));
  if (reachable) { const { pool } = await import("../../server/db"); await pool.end().catch(() => {}); }
});

const hero = (name: string) => ({
  name, species: "human", class: "fighter", background: "soldier", alignment: "Neutral Balanced", level: 1,
  abilityScores: { strength: 14, dexterity: 12, constitution: 14, intelligence: 10, wisdom: 10, charisma: 10 },
  maxHp: 12, currentHp: 12, maxForcePoints: 0, currentForcePoints: 0, armorClass: 14, speed: 30, credits: 100,
  startingLocation: "Unknown", skillProficiencies: ["Athletics"], savingThrowProficiencies: ["strength", "constitution"], equipment: ["Vibroblade"],
});

test("a character is made, read, changed (its hit points kept) and deleted; a bad one is refused with what is wrong", async (t) => {
  if (!reachable) return t.skip("sw5e_test is not reachable (Postgres not running)");
  const made = await call("POST", "/api/characters", hero("Route Test Hero"));
  assert.equal(made.status, 201, JSON.stringify(made.json).slice(0, 300));
  const id = made.json.id;
  try {
    const read = await call("GET", `/api/characters/${id}`);
    assert.equal(read.status, 200);
    assert.equal(read.json.name, "Route Test Hero");
    const hurt = await call("PUT", `/api/characters/${id}`, { currentHp: 5 });
    assert.equal(hurt.status, 200);
    assert.equal((await call("GET", `/api/characters/${id}`)).json.currentHp, 5, "hit points kept after a reload");
    assert.ok((await call("GET", "/api/characters")).json.some((c: { id: number }) => c.id === id), "in the list");
    // (the server says why it refuses on its console: quiet for this one call, which is meant to fail)
    const quiet = console.error;
    console.error = () => {};
    const bad = await call("POST", "/api/characters", { ...hero("X"), abilityScores: { strength: 99 } }).finally(() => { console.error = quiet; });
    assert.equal(bad.status, 400, "refused");
  } finally {
    assert.equal((await call("DELETE", `/api/characters/${id}`)).status < 300, true, "deleted");
  }
  assert.equal((await call("GET", `/api/characters/${id}`)).status, 404, "gone");
});

test("a campaign is made for a character, read, changed and deleted; its play mode cannot be changed once set", async (t) => {
  if (!reachable) return t.skip("sw5e_test is not reachable (Postgres not running)");
  const c = await call("POST", "/api/characters", hero("Route Test Captain"));
  assert.equal(c.status, 201);
  let campaignId: number | undefined;
  try {
    const made = await call("POST", "/api/campaigns", { characterId: c.json.id, name: "Route Test Campaign", description: "made by a test", npcs: [], locations: [], quests: [], startingLocation: "Unknown", specialRules: { mode: "tabletop" } });
    assert.equal(made.status, 201, JSON.stringify(made.json).slice(0, 300));
    campaignId = made.json.id;
    assert.equal((await call("GET", `/api/campaigns/${campaignId}`)).json.name, "Route Test Campaign");
    const renamed = await call("PUT", `/api/campaigns/${campaignId}`, { notes: "a note" });
    assert.equal(renamed.status, 200);
    assert.equal((await call("GET", `/api/campaigns/${campaignId}`)).json.notes, "a note");
    const switched = await call("PUT", `/api/campaigns/${campaignId}`, { specialRules: { mode: "shooter" } });
    assert.equal(switched.status, 409, "the mode is fixed once the campaign has begun");
  } finally {
    if (campaignId) await call("DELETE", `/api/campaigns/${campaignId}`);
    await call("DELETE", `/api/characters/${c.json.id}`);
  }
  assert.equal((await call("GET", `/api/campaigns/${campaignId}`)).status, 404, "gone");
});

test("saves picked together go together: a character takes its campaigns, what was not picked stays, and a bad list deletes nothing", async (t) => {
  if (!reachable) return t.skip("sw5e_test is not reachable (Postgres not running)");
  const person = async (name: string) => (await call("POST", "/api/characters", hero(name))).json.id as number;
  const world = async (characterId: number, name: string) =>
    (await call("POST", "/api/campaigns", { characterId, name, description: "made by a test", npcs: [], locations: [], quests: [], startingLocation: "Unknown" })).json.id as number;
  const there = async (kind: string, id: number) => (await call("GET", `/api/${kind}/${id}`)).status === 200;
  const [gone, stays] = [await person("Route Test Gone"), await person("Route Test Stays")];
  try {
    const [hers, picked, kept] = [await world(gone, "Goes along"), await world(stays, "Picked"), await world(stays, "Kept")];
    assert.ok(hers && picked && kept);
    const row = (await call("GET", "/api/campaigns?list=1")).json.find((c: { id: number }) => c.id === picked);
    assert.deepEqual(row, { id: picked, name: "Picked", description: "made by a test", characterId: stays }, "the list of saves leaves the worlds out");
    assert.equal((await call("POST", "/api/saves/delete", { characters: ["x"] })).status, 400);
    assert.deepEqual((await call("POST", "/api/saves/delete", {})).json, { characters: 0, campaigns: 0 }, "nothing picked, nothing deleted");
    assert.ok(await there("characters", gone));
    assert.deepEqual((await call("POST", "/api/saves/delete", { characters: [gone], campaigns: [picked] })).json, { characters: 1, campaigns: 2 });
    assert.deepEqual([await there("characters", gone), await there("campaigns", hers), await there("campaigns", picked)], [false, false, false]);
    assert.deepEqual([await there("characters", stays), await there("campaigns", kept)], [true, true]);
  } finally {
    await call("POST", "/api/saves/delete", { characters: [gone, stays] });
  }
});
