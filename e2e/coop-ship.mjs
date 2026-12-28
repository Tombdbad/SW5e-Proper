// A friend at a ship's station through two real browsers (2026-12-28): Ann, whose freighter is in orbit with a raider, hosts; Bo joins by the code. Ann engages,
// Bo is called and takes a station; both screens must show the same fight, and Bo's shots must reach it. MODE=shooter: the dogfight, Bo in a turret;
// MODE=tabletop (default): turn by turn. Usage: GPU=1 MODE=shooter BASE=http://127.0.0.1:5002 OUT=e2e/out/coopship node e2e/coop-ship.mjs   (exit 1 on a failure)
import { open, api, BASE, OUT } from "./lib.mjs";

const MODE = process.env.MODE === "shooter" ? "shooter" : "tabletop";
const say = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { browser, page: ann } = await open();
const made = { chars: [], camps: [] };
let failed = false;
try {
  const setUp = async (page, label) => {
    await page.addInitScript(() => { try { localStorage.setItem("sw5e.autoChecks", "1"); localStorage.setItem("sw5e.noEncounters", "1"); localStorage.setItem("sw5e.sharpness", "0.6"); } catch {} });
    page.on("pageerror", (e) => { failed = true; say(`[${label} pageerror]`, String(e.stack || e).slice(0, 300)); });
    await page.setViewportSize({ width: 1000, height: 660 });
    page.setDefaultTimeout(40000);
  };
  await setUp(ann, "ann");
  const tag = Date.now().toString(36).slice(-4);
  const person = async (name) => {
    const r = await api("POST", "/api/characters", {
      name: name + tag, species: "human", class: "fighter", background: "soldier", alignment: "Neutral", level: 5,
      abilityScores: { strength: 14, dexterity: 16, constitution: 14, intelligence: 14, wisdom: 12, charisma: 10 },
      maxHp: 45, currentHp: 45, maxForcePoints: 0, currentForcePoints: 0, armorClass: 16, speed: 30, credits: 500,
      startingLocation: "Unknown", skillProficiencies: ["Piloting"], savingThrowProficiencies: ["strength", "constitution"], equipment: ["Blaster pistol"],
    });
    if (r.status !== 201) throw new Error(r.text.slice(0, 300));
    made.chars.push(r.json.id);
    return r.json;
  };
  const [a, b] = [await person("Ann"), await person("Bo")];
  const world = (await api("POST", "/api/world/generate", { options: { seed: 9, partyLevel: 5 } })).json.world;
  let planet = world.areas[world.startId];
  while (planet.kind !== "planet") planet = world.areas[planet.parentId];
  planet.ships = [{ id: "e2e-raider", name: "E2E Raider", size: "Medium", role: "Freighter", tier: 3, status: "orbiting", owner: world.antagonist, equipment: ["Reinforced armor", "Light laser cannon", "Directional shield"], value: 20000 }];
  const mine = { id: "e2e-hauler", name: "E2E Hauler", size: "Medium", role: "Freighter", tier: 3, status: "orbiting", owner: a.name, equipment: ["Reinforced armor", "Heavy laser cannon", "Laser cannon", "Directional shield", "Hyperdrive, class 1.0"], value: 90000, areaId: planet.id, fuel: 10, hyperdriveClass: "1" };
  const camp = await api("POST", "/api/campaigns", {
    characterId: a.id, name: "Co-op ship " + tag, description: "x", npcs: [], locations: [], quests: [], startingLocation: "start", currentLocation: planet.id, galaxyMap: world, specialRules: { mode: MODE },
  });
  if (camp.status !== 201) throw new Error(camp.text.slice(0, 300));
  made.camps.push(camp.json.id);
  await api("PATCH", `/api/campaigns/${camp.json.id}`, { starships: [mine], currentLocation: planet.id });
  await ann.goto(`${BASE}/game/${camp.json.id}`, { waitUntil: "domcontentloaded" });
  const code = await ann.evaluate(async ([c, ch]) => { const m = await import("/src/lib/coop.ts"); await m.startCoop({ campaignId: c, characterId: ch, host: true }); return m.useCoop.getState().code; }, [camp.json.id, a.id]);
  await ann.getByRole("heading", { name: a.name }).waitFor({ timeout: 150000 });
  const bo = await ann.context().newPage();
  await setUp(bo, "bo");
  await bo.goto(`${BASE}/coop`, { waitUntil: "domcontentloaded" });
  await bo.getByTestId("coop-code-input").fill(code);
  await bo.getByTestId(`coop-pick-${b.id}`).click();
  await bo.getByTestId("coop-mode-join").click();
  await bo.getByRole("heading", { name: b.name }).waitFor({ timeout: 150000 });
  say("both are in");
  await ann.getByTestId("ship-engage").first().click({ timeout: 90000 });
  await bo.getByTestId("ship-call").waitFor({ timeout: 90000 });
  await bo.screenshot({ path: `${OUT}/coopship-${MODE}-call.png` });
  await bo.getByTestId("ship-call-sit").click();

  if (MODE === "shooter") {
    await bo.getByTestId("gunner-seat").waitFor();
    await ann.waitForFunction(() => window.__dogfight?.state().t > 2, null, { timeout: 60000 });
    await bo.waitForFunction(() => window.__gunner?.state().t > 2, null, { timeout: 60000 });
    say("posts:", JSON.stringify(await ann.evaluate(() => window.__dogfight.state().posts)));
    await bo.bringToFront();
    await bo.keyboard.down("Space");
    const reading = (page, of) => page.evaluate((k) => { const s = window[k].state(); return { t: s.t, foes: s.vessels.filter((v) => v.side === "foe").map((v) => Math.round(v.c.hull + (v.c.shield ?? 0))), me: s.vessels.find((v) => v.id === s.me)?.p }; }, of);
    // (Bo points at the nearest foe, as a player follows it with the mouse)
    const aim = () => bo.evaluate(() => {
      const g = window.__gunner, s = g.state(), me = s.vessels.find((v) => v.id === s.me);
      const near = s.vessels.filter((v) => v.side === "foe" && v.dying === 0).map((f) => f.p.map((x, i) => x - me.p[i])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b))[0];
      if (near) { g.turret.current.yaw = Math.atan2(near[2], near[0]); g.turret.current.pitch = Math.asin(near[1] / Math.hypot(...near)); }
    });
    const begun = (await reading(ann, "__dogfight")).foes.join(",");
    let far = 0;
    for (let i = 0; i < 40; i++) {
      for (let k = 0; k < 4; k++) { await aim(); await sleep(120); }
      if ((await reading(ann, "__dogfight")).foes.join(",") !== begun && i > 12) break;
      const [x, y] = [await reading(ann, "__dogfight"), await reading(bo, "__gunner")];
      if (x.me && y.me) far = Math.max(far, Math.hypot(...x.me.map((v, k) => v - y.me[k])));
      if (i % 6 === 5) say("Ann", x.t.toFixed(1), x.foes.join(","), "| Bo", y.t.toFixed(1), y.foes.join(","));
    }
    await bo.keyboard.up("Space");
    const ended = (await reading(ann, "__dogfight")).foes.join(",");
    if (ended === begun) throw new Error(`Bo's shots took nothing off the raider (${begun})`);
    say("the raider:", begun, "->", ended);
    say("farthest apart the two screens put the ship:", far.toFixed(1));
    await bo.screenshot({ path: `${OUT}/coopship-${MODE}-bo.png` });
    await ann.screenshot({ path: `${OUT}/coopship-${MODE}-ann.png` });
    await bo.getByTestId("gunner-leave").click();
    await sleep(1500);
    const posts = await ann.evaluate(() => window.__dogfight.state().posts);
    say("after leaving, posts:", JSON.stringify(posts));
  } else {
    await bo.getByTestId("ship-combat").waitFor();
    const view = (page) => page.evaluate(() => { const s = window.__shipFight.getState(), f = s.fight; return f && { round: f.round, turn: f.ships[f.turn]?.name, outcome: f.outcome ?? null, hulls: f.ships.map((x) => `${x.name}:${x.hull}/${x.shield ?? 0}`).join(" "), log: f.log?.length }; });
    let boFired = 0;
    for (let i = 0; i < 70 && boFired < 4; i++) {
      const [x, y] = [await view(ann), await view(bo)];
      if (!x || x.outcome) break;
      if (i % 10 === 0) say("Ann", JSON.stringify(x), "| Bo", JSON.stringify(y));
      if (/Hauler/.test(x.turn)) {
        for (const n of [0, 1]) if (await bo.getByTestId(`ship-fire-${n}`).isEnabled({ timeout: 300 }).catch(() => false)) { await bo.getByTestId(`ship-fire-${n}`).click({ timeout: 2000 }).then(() => boFired++).catch(() => {}); break; }
        await sleep(500);
        const again = await view(ann);
        if (again && !again.outcome && /Hauler/.test(again.turn)) await ann.getByTestId("ship-end-turn").click({ timeout: 2000 }).catch(() => {});
      }
      await sleep(600);
    }
    await sleep(800);
    const [x, y] = [await view(ann), await view(bo)];
    say("Bo fired", boFired, "| Ann", JSON.stringify(x), "| Bo", JSON.stringify(y));
    await bo.screenshot({ path: `${OUT}/coopship-${MODE}-bo.png` });
    await ann.screenshot({ path: `${OUT}/coopship-${MODE}-ann.png` });
    if (!boFired) throw new Error("Bo never fired");
    if (x && y && x.hulls !== y.hulls) throw new Error("the two screens differ");
  }
} catch (e) {
  failed = true;
  say("FAILED:", e.message.slice(0, 500));
  for (const [i, p] of ann.context().pages().entries()) await p.screenshot({ path: `${OUT}/coopship-${MODE}-err${i}.png` }).catch(() => {});
} finally {
  for (const id of made.camps) await api("DELETE", `/api/campaigns/${id}`).catch(() => {});
  for (const id of made.chars) await api("DELETE", `/api/characters/${id}`).catch(() => {});
  await browser.close();
}
say(failed ? "FAIL" : "PASS", MODE);
process.exit(failed ? 1 : 0);
