// Co-op sessions over a real WebSocket (2026-10-29): hosting and joining by code, the live campaign shared as patches, each member's own place,
// and the travel room from the proposal to the arrival. It needs a database with a campaign that has a world, so it only runs against a
// TEST database: DATABASE_URL when it ends in _test, else the connection of .env with its database swapped for the test copy's (sw5e_test, 2026-12-28, as
// tests/server/routes.test.ts); skipped when that cannot be reached or has no campaign with a world. It changes nothing it does not put back.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "http";
import express from "express";
import { WebSocket } from "ws";
import pg from "pg";
import "dotenv/config";

const live = process.env.DATABASE_URL ?? "";
const testUrl = /_test(\?|$)/.test(live) ? live : live.replace(/\/[^/?]+(\?|$)/, "/sw5e_test$1");
let skip: string | false = "needs the test copy's database (sw5e_test) with a campaign that has a world and five characters";
if (/_test(\?|$)/.test(testUrl)) {
  const probe = new pg.Client({ connectionString: testUrl, connectionTimeoutMillis: 3000 });
  try {
    await probe.connect();
    const worlds = (await probe.query("select count(*)::int n from campaigns where galaxy_map is not null")).rows[0].n;
    const people = (await probe.query("select count(*)::int n from characters")).rows[0].n;
    if (worlds > 0 && people >= 5) { skip = false; process.env.DATABASE_URL = testUrl; }
  } catch { /* (not reachable: skipped) */ } finally { await probe.end().catch(() => {}); }
}

let server: http.Server;
let port = 0;
let pool: { end: () => Promise<void>; query: (sql: string, args?: unknown[]) => Promise<{ rows: any[] }> };
let campaign: { id: number; world: any };
let chars: number[] = [];

before(async () => {
  if (skip) return;
  const { registerCoopRoutes, attachCoop } = await import("../../server/coop");
  const db = await import("../../server/db");
  pool = db.pool as never;
  const rows = (await pool.query("select id, galaxy_map from campaigns where galaxy_map is not null order by id desc limit 1")).rows;
  campaign = { id: rows[0].id, world: rows[0].galaxy_map };
  chars = (await pool.query("select id from characters order by id limit 6")).rows.map((r) => r.id);
  const app = express();
  registerCoopRoutes(app);
  server = http.createServer(app);
  attachCoop(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as { port: number }).port;
});
after(async () => {
  if (skip) return;
  // (a test that failed leaves its players connected, and the server would wait for them for ever)
  for (const ws of sockets) ws.terminate();
  server.closeAllConnections?.();
  await new Promise((r) => server.close(r));
  await pool.end();
});

// A client that keeps the messages nobody waited for, and lets a test wait for the next one of a kind
const sockets: WebSocket[] = [];
function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/coop`);
  sockets.push(ws);
  const seen: any[] = [];
  const waiters: { t: string; ok: (m: any) => boolean; resolve: (m: any) => void }[] = [];
  ws.on("message", (raw) => {
    const m = JSON.parse(String(raw));
    // (one handed to a wait is not kept as well: the next wait of its kind would be given the same message again)
    const wanted = waiters.filter((w) => w.t === m.t && w.ok(m));
    if (!wanted.length) seen.push(m);
    for (const w of wanted) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
  });
  const opened = new Promise<void>((r) => ws.on("open", () => r()));
  return {
    ws, seen,
    send: async (m: unknown) => { await opened; ws.send(JSON.stringify(m)); },
    next: (t: string, ok: (m: any) => boolean = () => true) =>
      new Promise<any>((resolve, reject) => {
        const old = [...seen].reverse().find((m) => m.t === t && ok(m));
        if (old && seen.splice(seen.indexOf(old), 1)) return resolve(old);
        const where = new Error().stack?.split("\n")[3] ?? "";
        const timer = setTimeout(() => reject(new Error(`no ${t} ${where}; saw ${seen.map((m) => `${m.t}${m.room !== undefined ? `:${m.room?.phase ?? "null"}` : ""}`).join(",")}`)), 4000);
        waiters.push({ t, ok, resolve: (m) => { clearTimeout(timer); resolve(m); } });
      }),
    close: () => ws.close(),
  };
}
const quiet = (ms = 150) => new Promise((r) => setTimeout(r, ms));

test("a co-op game: host, join by code, patches shared, places apart, a journey as a party", { skip }, async () => {
  const world = campaign.world;
  const ids = Object.keys(world.areas);
  const start: string = world.startId;
  const settlement = ids.find((id) => world.areas[id].kind === "settlement" && id !== start) ?? ids.find((id) => id !== start)!;
  const elsewhere = ids.find((id) => id !== start && id !== settlement && world.areas[id].kind === "room") ?? settlement;

  const host = client();
  await host.send({ t: "hello", campaignId: campaign.id, characterId: chars[0], host: true });
  const w1 = await host.next("welcome");
  assert.match(w1.code, /^[A-Z]{4}$/);
  assert.equal(w1.members.length, 1);
  const hostId = w1.you;

  // a second game of the same campaign cannot be hosted; a wrong code is refused
  const dup = client();
  await dup.send({ t: "hello", campaignId: campaign.id, characterId: chars[1], host: true });
  assert.match((await dup.next("error")).message, /open already/);
  const wrong = client();
  await wrong.send({ t: "hello", campaignId: campaign.id, characterId: chars[1], code: "QQQQ" });
  assert.match((await wrong.next("error")).message, /No co-op game/);

  const guest = client();
  await guest.send({ t: "hello", campaignId: campaign.id, characterId: chars[1], code: w1.code.toLowerCase() });
  const w2 = await guest.next("welcome");
  const guestId = w2.you;
  assert.equal(w2.members.length, 2);
  assert.equal(w2.members.find((m: any) => m.id === guestId).areaId, w2.members.find((m: any) => m.id === hostId).areaId, "the guest starts where the host is");
  await host.next("members", (m) => m.members.length === 2);

  // a change of the campaign goes to the other, as a patch
  const before = world.areas[start].description;
  await host.send({ t: "save", changes: { galaxyMap: [{ p: ["areas", start, "description"], v: "Changed by the host" }] } });
  const patch = await guest.next("patch");
  assert.equal(patch.changes.galaxyMap[0].v, "Changed by the host");
  const live = await (await fetch(`http://127.0.0.1:${port}/api/coop/open`)).json();
  assert.equal(live.length >= 1, true);
  await host.send({ t: "save", changes: { galaxyMap: [{ p: ["areas", start, "description"], v: before }] } });
  await guest.next("patch");

  // each member has a place of their own
  await guest.send({ t: "move", areaId: settlement });
  const moved = await host.next("members", (m) => m.members.find((x: any) => x.id === guestId)?.areaId === settlement);
  assert.equal(moved.members.find((x: any) => x.id === hostId).areaId, w1.members[0].areaId, "the host stayed");

  // positions are sent on
  await guest.send({ t: "pos", a: settlement, x: 3.5, y: 4, f: 1 });
  const pos = await host.next("pos");
  assert.deepEqual([pos.id, pos.a, pos.x, pos.y], [guestId, settlement, 3.5, 4]);

  // a ship fight: the pilot's call reaches the others, a friend's answer only the pilot
  await host.send({ t: "ship", invite: { kind: "dogfight", title: "Wing", shipId: "s1", areaId: start }, from: "forged" });
  const called = await guest.next("ship");
  assert.deepEqual([called.from, called.invite.shipId], [hostId, "s1"]);
  await guest.send({ t: "ship", to: hostId, call: "sit", skill: 3 });
  const sat = await host.next("ship");
  assert.deepEqual([sat.from, sat.call, sat.skill], [guestId, "sit", 3]);

  // the journey: the host proposes, the guest joins, they choose seats, both ready, the pilot arrives, and the crew with them
  await host.send({ t: "move", areaId: start });
  const crafts = [
    { id: "vehicle-v1", kind: "vehicle", label: "Speeder", seats: 2, rideId: "vehicle-v1" },
    { id: "foot", kind: "solo", label: "On foot", seats: 99, rideId: "foot" },
  ];
  await host.send({ t: "propose", exit: { to: elsewhere, via: "path", label: "Road", travel: "12 km" }, crafts, title: "Elsewhere", ship: false, aboard: false });
  const gather = await guest.next("room", (m) => m.room?.phase === "gather");
  assert.deepEqual(gather.room.joined, [hostId]);
  await guest.send({ t: "join" });
  const crew = await host.next("room", (m) => m.room?.phase === "crew");
  assert.equal(Object.keys(crew.room.seats).length, 2, "each is given a seat to begin with");
  // (two sockets are two queues: each step is let in before the next)
  await guest.send({ t: "ready", on: true });
  await quiet(60);
  await host.send({ t: "seat", craft: "vehicle-v1", role: "pilot" });
  await quiet(60);
  await guest.send({ t: "seat", craft: "vehicle-v1", role: "gunner" });
  await quiet(60);
  await host.send({ t: "ready", on: true });
  await quiet(60);
  await guest.send({ t: "ready", on: true });
  const going = await guest.next("room", (m) => m.room?.phase === "underway");
  assert.deepEqual(going.room.pending, [hostId]);
  // the gunner's aim goes to the pilot, the pilot's leg of the road to the gunner, and a rider cannot call a journey under way off (they would be
  // left behind while their craft went on)
  await guest.send({ t: "gun", aim: 0.5, fire: true });
  const gun = await host.next("gun");
  assert.deepEqual([gun.aim, gun.fire], [0.5, true]);
  await host.send({ t: "road", spec: { seed: 7 }, race: { t: 1 }, events: [] });
  const leg = await guest.next("road");
  assert.equal(leg.spec.seed, 7);
  await guest.send({ t: "cancel" });
  await quiet();
  assert.equal(guest.seen.some((m) => m.t === "room" && m.room === null), false, "the journey goes on");
  // who follows a member is told to the others
  await guest.send({ t: "pets", pets: [{ id: "c1", name: "Rex", kind: "beast", hp: 9, size: "Medium" }] });
  const told = await host.next("members", (m) => !!m.members.find((x: any) => x.id === guestId)?.pets?.length);
  assert.equal(told.members.find((x: any) => x.id === guestId).pets[0].name, "Rex");
  // the gunner cannot walk off while the pilot flies
  await guest.send({ t: "move", areaId: start });
  await quiet();
  await host.send({ t: "save", changes: {}, at: elsewhere });
  const arrived = await guest.next("members", (m) => m.members.every((x: any) => x.areaId === elsewhere));
  assert.equal(arrived.members.length, 2);
  const closed = await guest.next("room", (m) => m.room === null);
  assert.equal(closed.room, null);

  // a journey called off, and a member who leaves while it gathers
  await guest.send({ t: "propose", exit: { to: start, via: "path", label: "Road", travel: "3 km" }, crafts, title: "Back", ship: false, aboard: false });
  await host.next("room", (m) => m.room?.phase === "gather");
  await host.send({ t: "cancel" });
  assert.equal((await guest.next("room", (m) => m.room === null)).room, null);

  await guest.send({ t: "leave" });
  await host.next("members", (m) => m.members.length === 1);
  host.close();
  [dup, wrong, guest].forEach((c) => c.close());
  await quiet(600);
});

test("a ship flown from its helm: the pilot makes the deck, the crew boards with them, the deck flies, and the crew stays aboard", { skip }, async () => {
  const world = campaign.world;
  const start: string = world.startId;
  const orbit = Object.keys(world.areas).find((id) => world.areas[id].kind === "planet") ?? start;
  const deck = "deck-test-ship";
  const host = client();
  await host.send({ t: "hello", campaignId: campaign.id, characterId: chars[0], host: true });
  const { code, you: hostId } = await host.next("welcome");
  const guest = client();
  await guest.send({ t: "hello", campaignId: campaign.id, characterId: chars[1], code });
  const { you: guestId } = await guest.next("welcome");
  await host.send({ t: "move", areaId: start });
  await guest.send({ t: "move", areaId: start });
  await quiet();

  const crafts = [{ id: "ship-s1", kind: "ship", label: "Ebon Hawk", seats: 4, shipId: "s1", deck }];
  await host.send({ t: "propose", exit: { to: orbit, via: "leave", label: "Take off", travel: "", needsShip: true }, crafts, title: "orbit", ship: true, aboard: true });
  await guest.next("room", (m) => m.room?.phase === "gather");
  await guest.send({ t: "join" });
  await host.next("room", (m) => m.room?.phase === "crew");
  await quiet(60);
  await host.send({ t: "seat", craft: "ship-s1", role: "pilot" });
  await quiet(60);
  await guest.send({ t: "seat", craft: "ship-s1", role: "gunner" });
  await quiet(60);
  await host.send({ t: "ready", on: true });
  await quiet(60);
  await guest.send({ t: "ready", on: true });
  const going = await host.next("room", (m) => m.room?.phase === "underway");
  assert.equal(going.room.aboard, true);
  assert.deepEqual(going.room.boarded, [], "the deck is not there yet");

  // the pilot's Play makes the deck (a change of the world) and steps onto it
  const deckArea = { ...world.areas[start], id: deck, kind: "room", name: "Ebon Hawk, main deck", parentId: start, type: "deck", tags: ["ship:s1"] };
  await host.send({ t: "save", changes: { galaxyMap: [{ p: ["areas", deck], v: deckArea }] }, at: deck });
  const boarded = await guest.next("members", (m) => m.members.every((x: any) => x.areaId === deck));
  assert.equal(boarded.members.length, 2, "the crew is on the deck with the pilot");
  const still = await guest.next("room", (m) => m.room?.boarded?.includes("ship-s1"));
  assert.deepEqual(still.room.pending, [hostId]);

  // the deck flies: not a move, an arrival; the crew is still on it
  await host.send({ t: "arrived" });
  const done = await guest.next("room", (m) => m.room === null);
  assert.equal(done.room, null);
  const places = (await guest.next("members")).members;
  assert.ok(places.every((x: any) => x.areaId === deck), "the crew stays aboard");
  assert.ok([hostId, guestId].every((id) => places.some((x: any) => x.id === id)));

  // put the world back
  await host.send({ t: "save", changes: { galaxyMap: [{ p: ["areas", deck], d: 1 }] }, at: start });
  await guest.send({ t: "move", areaId: start });
  await quiet(500);
  host.close();
  guest.close();
  await quiet(600);
});

test("four play, a fifth is turned away, and a dropped player takes their place again", { skip }, async () => {
  const host = client();
  await host.send({ t: "hello", campaignId: campaign.id, characterId: chars[0], host: true });
  const { code } = await host.next("welcome");
  const players = [host];
  for (const id of chars.slice(1, 4)) {
    const c = client();
    await c.send({ t: "hello", campaignId: campaign.id, characterId: id, code });
    await c.next("welcome");
    players.push(c);
  }
  const fifth = client();
  await fifth.send({ t: "hello", campaignId: campaign.id, characterId: chars[4], code });
  assert.match((await fifth.next("error")).message, /full/);

  // the second player drops and comes back as the same character
  players[1].close();
  await host.next("members", (m) => m.members.some((x: any) => !x.connected));
  const back = client();
  await back.send({ t: "hello", campaignId: campaign.id, characterId: chars[1], code });
  const w = await back.next("welcome");
  assert.equal(w.members.length, 4);
  assert.ok(w.members.every((m: any) => m.connected));
  [...players, back, fifth].forEach((c) => c.close());
  await quiet(600);
});

// (2026-11-16, batch G) The shared fight: begun by one, joined by the other, played by the server for both, the same field to each, and ended for
// both; one who walks out is told it ended for them
test("a shared fight: begun, joined, the same field to both, input played, the end to both", { skip }, async () => {
  const { bakeGrid, blankUnit } = await import("../../shared/logic/shooter");
  // (a campaign of its own: a game of the one above may still be open if a test before failed)
  const row = (await pool.query("select id, galaxy_map from campaigns where galaxy_map is not null and id <> $1 order by id desc limit 1", [campaign.id])).rows[0];
  const own = row ? { id: row.id, world: row.galaxy_map } : campaign;
  const world = own.world;
  const host = client();
  await host.send({ t: "hello", campaignId: own.id, characterId: chars[0], host: true });
  const w1 = await host.next("welcome");
  const guest = client();
  await guest.send({ t: "hello", campaignId: own.id, characterId: chars[1], code: w1.code });
  const w2 = await guest.next("welcome");
  const area: string = w2.members.find((m: any) => m.id === w2.you).areaId;
  const open = { blocks: () => false, walkable: (x: number, y: number) => x >= 0 && y >= 0 && x < 30 && y < 30, floorAt: () => 0 };
  const gun = { name: "Rifle", damage: 30, type: "energy", interval: 0.1, auto: false, range: 30, long: 80, mag: 30, left: 30, reserve: 0, reload: 1, spent: 0 };
  const me = blankUnit({ id: "me", name: "Ann", side: "player", x: 5.5, y: 5.5, hp: 300, maxHp: 300, gun: { ...gun }, mode: "engage" });
  const foe = blankUnit({ id: "f1", name: "Thug", side: "foe", x: 5.5, y: 12.5, hp: 50, maxHp: 50, mode: "idle" });
  await host.send({ t: "fight-open", area, grid: bakeGrid(open, 0, 0, 30, 30), units: [me, foe], props: [], seed: 1, surprise: true, gear: [] });
  await guest.next("fight-on", (m) => m.area === area);
  await guest.send({ t: "fight-join", area, units: [{ ...me, name: "Bo", x: 7.5, gun: { ...gun } }], gear: [] });
  const a = await host.next("fight", (m) => m.snap.units.length === 3);
  const b = await guest.next("fight", (m) => m.snap.units.length === 3);
  assert.deepEqual(a.snap.units.map((u: any) => u.id).sort(), b.snap.units.map((u: any) => u.id).sort(), "the same field on both");
  assert.equal(a.owner, w1.you);
  // the guest fires at the foe: the server plays it as theirs
  for (let i = 0; i < 4; i++) {
    await guest.send({ t: "fight-input", area, pose: { x: 7.5, y: 5.5, h: 0, facing: 0 }, cmds: [{ k: "fire", from: { x: 7.5, y: 5.5, h: 1 }, to: { x: 5.5, y: 12.5, h: 0.6 }, moving: false, airborne: false }] });
    await quiet(250);
  }
  const end = await host.next("fight-end", (m) => m.area === area);
  assert.equal(end.result, "victory");
  assert.equal((await guest.next("fight-end", (m) => m.area === area)).result, "victory");
  // one who walks out of a fight going on is told it ended for them
  await host.send({ t: "fight-open", area, grid: bakeGrid(open, 0, 0, 30, 30), units: [me, { ...foe, hp: 999, maxHp: 999 }], props: [], seed: 2, surprise: true, gear: [] });
  await guest.next("fight-on", (m) => m.area === area);
  await guest.send({ t: "fight-join", area, units: [{ ...me, x: 7.5 }], gear: [] });
  await quiet(200);
  const other = Object.keys(world.areas).find((id) => id !== area && world.areas[id].kind === "room")!;
  await guest.send({ t: "move", areaId: other });
  assert.equal((await guest.next("fight-end", (m) => m.area === area)).result, "left");
  await host.send({ t: "fight-leave", area });
  await host.send({ t: "leave" });
  await guest.send({ t: "leave" });
  host.close();
  guest.close();
});

// (2026-12-28) The shared tabletop fight: the host's screen plays it, the server passes it on. The other in the place is told, sits in with their fighter, is
// sent the fight as it stands and each change, and their commands go to the host; the end goes to both; a seat that walks out is told to the host
test("a shared tabletop fight: opened, joined with a fighter, the state passed on, a command to the host, the end to both", { skip }, async () => {
  const row = (await pool.query("select id, galaxy_map from campaigns where galaxy_map is not null and id <> $1 order by id desc limit 1", [campaign.id])).rows[0];
  const own = row ? { id: row.id, world: row.galaxy_map } : campaign;
  const host = client();
  await host.send({ t: "hello", campaignId: own.id, characterId: chars[0], host: true });
  const w1 = await host.next("welcome");
  const guest = client();
  await guest.send({ t: "hello", campaignId: own.id, characterId: chars[1], code: w1.code });
  const w2 = await guest.next("welcome");
  const area: string = w2.members.find((m: any) => m.id === w2.you).areaId;
  await host.send({ t: "table-open", area, state: { round: 1, combatants: [{ id: "a", name: "Ann" }] } });
  await guest.next("table-on", (m) => m.area === area && m.by === w1.you);
  await guest.send({ t: "table-join", area, fighter: { id: "b", name: "Bo", hp: 20 } });
  const joined = await host.next("table-join", (m) => m.area === area);
  assert.equal(joined.from, w2.you);
  assert.equal(joined.fighter.name, "Bo");
  assert.equal((await guest.next("table-state", (m) => m.area === area)).state.round, 1, "the fight as it stands");
  await host.send({ t: "table-state", area, state: { round: 2, combatants: [{ id: "a" }, { id: "b" }] } });
  assert.equal((await guest.next("table-state", (m) => m.state?.round === 2)).state.combatants.length, 2, "each change");
  await guest.send({ t: "table-cmd", area, name: "attack", args: ["melee"] });
  const cmd = await host.next("table-cmd", (m) => m.area === area);
  assert.deepEqual([cmd.from, cmd.name, cmd.args], [w2.you, "attack", ["melee"]]);
  // (only the host sends the fight: a seat's state is not passed on)
  await guest.send({ t: "table-state", area, state: { round: 99 } });
  await host.send({ t: "table-end", area, result: "victory" });
  assert.equal((await guest.next("table-end", (m) => m.area === area)).result, "victory");
  assert.ok(!guest.seen.some((m) => m.t === "table-state" && m.state?.round === 99));
  // a seat that walks out is told to the host
  await host.send({ t: "table-open", area, state: { round: 1 } });
  await guest.next("table-on", (m) => m.area === area);
  await guest.send({ t: "table-join", area, fighter: { id: "b" } });
  await host.next("table-join", (m) => m.area === area);
  const other = Object.keys(own.world.areas).find((id) => id !== area && own.world.areas[id].kind === "room")!;
  await guest.send({ t: "move", areaId: other });
  assert.equal((await host.next("table-leave", (m) => m.area === area)).from, w2.you);
  await host.send({ t: "table-end", area });
  await host.send({ t: "leave" });
  await guest.send({ t: "leave" });
  host.close();
  guest.close();
});
