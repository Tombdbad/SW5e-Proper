// Light and signs, looked at in a real browser (batch F, 2026-11-16): a night street, a cantina, a hangar, a saber duel and a blaster fight,
// each on the full and the lite tier, with a screenshot and what the frames cost (the frame interval, the renderer's own sync and draw
// times, draw calls, and how many shaders have been compiled since the page opened: a new one in a scene already drawn is a stall).
// Unlike the other scripts it draws on the PC's own graphics card (ANGLE on Direct3D 11), not in software: software rendering is always
// the lite tier and says nothing of the time a frame takes.
// Each row also has `load`: seconds from opening the page to the 3D map's first frame (`map`), to the district's loading screen gone (`ready`) and to no shader
// compiled for six seconds (`settled`), and the megabytes downloaded (all, scripts, models, pictures); each row starts with an empty browser cache (a new context).
// Needs a server on BASE with the test database. Usage: BASE=http://127.0.0.1:5101 OUT=e2e/out/lights-after [SCENES=street,cantina] [TIERS=full,lite] [SEED=12] node e2e/lights.mjs
import { chromium } from "playwright";
import fs from "fs";
import { api, BASE } from "./lib.mjs";

const OUT = process.env.OUT || "e2e/out/lights";
const SEED = Number(process.env.SEED || 12);
// (`node devkit/ctl.mjs e2e lights --only street` sets ONLY)
const SCENES = (process.env.SCENES || process.env.ONLY || "street,cantina,hangar,saber,blaster").split(",");
const TIERS = (process.env.TIERS || "full,lite").split(",");
const PHONE = process.env.VIEW === "phone";
const NIGHT = 22 * 60; // ten at night on the first day
const say = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const world = (await api("POST", "/api/world/generate", { options: { seed: SEED, partyLevel: 5 } })).json.world;
const areas = Object.values(world.areas);
const kids = (id) => areas.filter((a) => a.parentId === id);
const building = (re) => areas.find((a) => a.kind === "building" && re.test(a.type) && kids(a.id).some((r) => r.layout));
const roomOf = (b, re) => b && (kids(b.id).find((r) => re.test(r.name)) ?? kids(b.id)[0]);
// (foes that shoot back: people, not beasts, so that there are bolts both ways)
const hostile = (a) => a.kind === "room" && (a.occupants || []).some((o) => o.disposition === "hostile" && o.hitPoints && o.count >= 1 && !/beast|wildlife|monstros|plant|ooze|swarm|spider/i.test(`${o.creature ?? ""} ${o.role ?? ""} ${o.name ?? ""}`));
const cantina = building(/^cantina$/);
const hangarRoom = areas.find((a) => a.kind === "room" && a.layout && /hangar|docking bay|landing/i.test(a.name));
// (ROOM=<area id> fights in that room instead: an open one shows the bolts in flight)
const fightRoom = (process.env.ROOM && world.areas[process.env.ROOM]) || areas.find(hostile);
const where = {
  street: cantina,
  cantina: roomOf(cantina, /main bar/i),
  hangar: hangarRoom,
  saber: fightRoom,
  blaster: fightRoom,
};
say("seed", SEED, Object.fromEntries(Object.entries(where).map(([k, a]) => [k, a ? `${a.id} ${a.name} (${a.type})` : "none"])));

const browser = await chromium.launch({ headless: true, args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl"] });
const made = { chars: [], camps: [] };
const rows = [];
try {
  for (const scene of SCENES) {
    const at = where[scene];
    if (!at) { say(scene, ": no such place in seed", SEED); continue; }
    const saber = scene === "saber";
    const ch = (await api("POST", "/api/characters", {
      name: saber ? "Lumen Saber" : "Lumen Shot", species: "human", class: saber ? "guardian" : "fighter", background: "soldier", alignment: "Neutral", level: 5,
      abilityScores: { strength: 16, dexterity: 15, constitution: 14, intelligence: 12, wisdom: 10, charisma: 8 },
      maxHp: 900, currentHp: 900, maxForcePoints: 10, currentForcePoints: 10, armorClass: 16, speed: 30,
      equipment: [saber ? "Lightsaber" : "Blaster rifle", "Power cell", "Power cell", "Combat suit", "Glowrod"],
      startingLocation: "Unknown", skillProficiencies: ["Athletics"], savingThrowProficiencies: ["strength"],
    })).json;
    made.chars.push(ch.id);
    const fight = scene === "saber" || scene === "blaster";
    const res = (await api("POST", "/api/campaigns", {
      characterId: ch.id, name: `Lights ${scene} ${Date.now()}`, description: "lights", npcs: [], locations: [], quests: [], startingLocation: "start",
      currentLocation: at.id, galaxyMap: world, timeElapsed: { total: NIGHT }, specialRules: { mode: fight ? "shooter" : "tabletop" },
    }));
    if (res.status !== 201) { say(scene, "campaign not made:", res.status, res.text.slice(0, 200)); continue; }
    const camp = res.json;
    made.camps.push(camp.id);
    for (const tier of TIERS) {
      const context = await browser.newContext(PHONE ? { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
      await context.addInitScript((t) => {
        // (every download counted, not the browser's first 250: the preview serves the client a module at a time)
        try { performance.setResourceTimingBufferSize(100000); } catch {}
        try {
          localStorage.setItem("sw5e.detail", t);
          localStorage.setItem("sw5e.noEncounters", "1");
          localStorage.setItem("sw5e.autoChecks", "1");
          localStorage.setItem("sw5e.mute", "1");
        } catch {}
      }, tier);
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e.message || e).slice(0, 300)));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
      page.setDefaultTimeout(120000);
      // (how long the place takes to come up: the 3D map's first frame, the district's loading screen gone, the shaders settled; and what was downloaded)
      const t0 = Date.now();
      const since = () => Math.round((Date.now() - t0) / 100) / 10;
      const load = {};
      await page.goto(`${BASE}/game/${camp.id}`, { waitUntil: "domcontentloaded" });
      await page.addLocatorHandler(page.getByTestId("mode-dialog"), async () => { await page.getByTestId(fight ? "mode-shooter" : "mode-tabletop").click(); });
      const up = await page.waitForFunction(() => !!window.__babylon, null, { timeout: 120000 }).then(() => true, () => false);
      if (!up) {
        await page.screenshot({ path: `${OUT}/${scene}-${tier}-stuck.png` });
        say(scene, tier, "no 3D map:", errors.slice(0, 3).join(" | "), (await page.locator("body").innerText()).slice(0, 300).replace(/\n/g, " / "));
        await context.close();
        continue;
      }
      load.map = since();
      // Let it settle: shaders compiled, maps loaded
      await page.waitForFunction(() => window.__babylon?.prepared?.(), null, { timeout: 120000 }).catch(() => {});
      // (a big district is got ready a kind of room at a time first: up to five minutes on this card; the screen comes up a moment after the map)
      load.screen = await page.waitForSelector("[data-testid=district-loading]", { timeout: 20000 }).then(() => since(), () => null);
      // (each step of the screen as it goes: the seconds at which its line changed, "3 of 30 kinds of room" ... "The streets")
      const steps = [];
      for (let last = "", t = Date.now(); Date.now() - t < 300000; await sleep(100)) {
        const line = await page.evaluate(() => document.querySelector("[data-testid=district-loading]")?.lastElementChild?.textContent ?? null).catch(() => null);
        if (line === null) break;
        if (line !== last) {
          // (and what the renderer is still waiting on as the step starts and a second into it: the meshes in view not ready to draw, by name)
          const waiting = await page.evaluate(() => {
            const out = [];
            for (const m of window.__babylon?.mirrors?.values?.() ?? []) {
              const a = m.scene.getActiveMeshes();
              for (let i = 0; i < a.length; i++) if (!a.data[i].isReady(true)) out.push(`${a.data[i].name}/${a.data[i].material?.name ?? "-"}`);
            }
            return [out.length, [...new Set(out)].slice(0, 6).join(", ")];
          }).catch(() => [0, ""]);
          steps.push([since(), `${line} [${waiting[0]} not ready: ${waiting[1]}]`]);
          last = line;
        }
      }
      if (steps.length) say(`   ${tier}: the loading screen's steps:`, steps.map(([s, l]) => `${s}s ${l}`).join(" | ").slice(0, 2500));
      load.ready = since();
      // (the shaders compiled once the loading screen has gone: what it did not get ready, the stutter after arriving)
      const atReady = await page.evaluate(() => Object.keys(window.__babylon?.engine?._compiledEffects ?? {}));
      // (and no shader compiled for six seconds, up to two minutes)
      for (let i = 0, last = -1, still = 0; i < 120 && still < 6; i++) {
        const n = await page.evaluate(() => Object.keys(window.__babylon.engine._compiledEffects ?? {}).length);
        still = n === last ? still + 1 : 0;
        last = n;
        await sleep(1000);
      }
      load.settled = since();
      const late = (await page.evaluate(() => Object.keys(window.__babylon?.engine?._compiledEffects ?? {}))).filter((k) => !atReady.includes(k));
      load.late = late.length;
      say(`   ${late.length} shaders compiled after the loading screen:`, late.map((k) => k.slice(0, 160)).join(" || ").slice(0, 3000));
      Object.assign(load, await page.evaluate(() => {
        const r = performance.getEntriesByType("resource");
        const mb = (n) => Math.round(n / 1e5) / 10;
        const of = (re) => mb(r.filter((e) => re.test(e.name)).reduce((a, e) => a + (e.transferSize || e.encodedBodySize || 0), 0));
        return { mb: of(/./), js: of(/\.js(\?|$)/), models: of(/\.glb(\?|$)/), pictures: of(/\.(png|jpe?g|webp|ktx2)(\?|$)/) };
      }));
      // A fight starts once the room is ready (on the Fight button, or the foes start it), and is looked at while it runs: the party
      // firing (or swinging) at the middle of the screen the whole time, so that bolts, flashes, strikes and the saber are in the frame
      let firing = null;
      if (fight) {
        const button = page.getByRole("button", { name: "Fight", exact: true });
        if (await button.count()) await button.click().catch(() => {});
        await sleep(4000);
        const vp = page.viewportSize();
        const cx = Math.round((vp.width - (PHONE ? 0 : 320)) / 2), cy = Math.round(vp.height / 2);
        let on = true;
        firing = (async () => { while (on) { await page.mouse.move(cx, cy).catch(() => {}); await page.mouse.down().catch(() => {}); await sleep(250); await page.mouse.up().catch(() => {}); await sleep(150); } })();
        firing.stop = () => { on = false; };
      }
      const sample = await page.evaluate(async () => {
        const b = window.__babylon;
        const shaders = () => Object.keys(b.engine._compiledEffects ?? {}).length;
        const s0 = shaders();
        const gaps = [];
        let last = performance.now();
        await new Promise((done) => {
          const end = last + 4000;
          const tick = (t) => { gaps.push(t - last); last = t; if (t < end) requestAnimationFrame(tick); else done(); };
          requestAnimationFrame(tick);
        });
        gaps.sort((a, c) => a - c);
        const mean = gaps.reduce((a, c) => a + c, 0) / gaps.length;
        return {
          frameMs: Math.round(mean * 10) / 10, p95: Math.round(gaps[Math.floor(gaps.length * 0.95)] * 10) / 10,
          sync: Math.round(b.timing.sync * 10) / 10, draw: Math.round(b.timing.draw * 10) / 10, calls: b.info.render.calls,
          shaders: shaders(), newShaders: shaders() - s0, software: b.software, gpu: b.engine.getGlInfo().renderer,
          // the clustered lights burning now, by colour (the pools' lights among them: signs, bolts, flashes, sabers, a glowrod)
          burning: (() => { const m = [...b.mirrors?.values?.() ?? []][0]; const c = m?.rig?.cluster; return c ? c.lights.filter((l) => l.intensity > 0).map((l) => l.diffuse.toHexString()) : null; })(),
          lights: (() => { const m = [...b.mirrors?.values?.() ?? []][0]; return m ? m.scene.lights.length : null; })(),
        };
      });
      const file = `${OUT}/${scene}-${tier}${PHONE ? "-phone" : ""}.png`;
      await page.screenshot({ path: file });
      if (firing) { firing.stop(); await firing; }
      // (a street also looked at from high over it, far and wide: the rest of the city round the district, LocalMap CityBeyond)
      if (scene === "street") {
        // (the districts drawn round this one, and where the first of them stands in the scene)
        const city = await page.evaluate(() => {
          const three = [...(window.__babylon?.mirrors?.keys?.() ?? [])][0];
          const found = [];
          three?.traverse((o) => { if (o.name?.startsWith("city:") && o.geometry) { o.geometry.computeBoundingSphere(); const c = o.geometry.boundingSphere.center.clone(); o.localToWorld(c); found.push({ name: o.name, at: [c.x, c.y, c.z].map((v) => Math.round(v)), r: Math.round(o.geometry.boundingSphere.radius), tris: o.geometry.attributes.position.count / 3 }); } });
          return found;
        });
        say(`   ${city.length} districts round it:`, city.map((c) => `${c.name} at ${c.at} (${c.tris} triangles)`).join("; "));
        const shots = [[0, 70, 110], [-120, 90, -60]].map((f) => [f, [0, 0, 0]]);
        if (city[0]) shots.push([[city[0].at[0] * 0.3, 45, city[0].at[2] * 0.3], city[0].at]);
        for (const [i, [from, to]] of shots.entries()) {
          await page.evaluate(([f, t]) => window.__map3d?.look(f, t), [from, to]);
          await sleep(3000);
          await page.screenshot({ path: `${OUT}/${scene}-${tier}-wide${i}.png` });
        }
      }
      // Close looks at a few of the signs (one of each style there), on the full tier: from in front of each, a little above
      if (tier === "full" && !fight) {
        const signs = await page.evaluate(() => window.__signs ?? []);
        const styles = new Set();
        const picked = signs.filter((s) => (styles.has(s.style) ? false : (styles.add(s.style), true))).slice(0, Number(process.env.CLOSE || 5));
        say(`   ${signs.length} signs:`, signs.map((s) => `${s.style}/${s.shape} "${s.text}"`).slice(0, 12).join(", "));
        for (let i = 0; i < picked.length; i++) {
          const s = picked[i];
          const d = Math.max(2.6, Math.max(s.w, s.h) * 1.7);
          const from = [s.at[0] + s.face[0] * d, s.at[1] + 0.5, s.at[2] + s.face[2] * d];
          await page.evaluate(([f, t]) => window.__map3d?.look(f, t), [from, s.at]);
          await sleep(2500);
          await page.screenshot({ path: `${OUT}/${scene}-sign${i}-${s.style}.png` });
        }
      }
      // (and the place opened again in the same browser, as a player coming back finds it: its cache, its stored shaders and what the loading screen remembered)
      if (process.env.REVISIT || scene === "street") {
        const t1 = Date.now();
        const s1 = () => Math.round((Date.now() - t1) / 100) / 10;
        const again = {};
        // (where the time goes from the page opening to the loading screen coming up: the functions the browser spent most of its own time in)
        const cdp = await context.newCDPSession(page);
        await cdp.send("Profiler.enable");
        await cdp.send("Profiler.setSamplingInterval", { interval: 1000 });
        await cdp.send("Profiler.start");
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => !!window.__babylon, null, { timeout: 120000 }).catch(() => {});
        again.map = s1();
        again.screen = await page.waitForSelector("[data-testid=district-loading]", { timeout: 20000 }).then(() => s1(), () => null);
        const { profile } = await cdp.send("Profiler.stop");
        const self = new Map();
        const dt = (profile.endTime - profile.startTime) / Math.max(1, profile.samples.length) / 1000;
        const byId = new Map(profile.nodes.map((n) => [n.id, n]));
        for (const id of profile.samples) {
          const f = byId.get(id).callFrame;
          const key = `${f.functionName || "(anonymous)"} ${f.url.split("/").pop().split("?")[0]}:${f.lineNumber + 1}`;
          self.set(key, (self.get(key) ?? 0) + dt);
        }
        say(`   ${tier}: where the time went before the loading screen (ms of its own):`, [...self].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([k, v]) => `${k} ${Math.round(v)}`).join(" | "));
        await page.waitForFunction(() => !document.querySelector("[data-testid=district-loading]"), null, { timeout: 300000 }).catch(() => {});
        again.ready = s1();
        again.mb = await page.evaluate(() => Math.round(performance.getEntriesByType("resource").reduce((a, e) => a + (e.transferSize || 0), 0) / 1e5) / 10);
        load.again = again;
      }
      const row = { scene, tier, ...sample, load, errors: errors.length };
      rows.push(row);
      say(JSON.stringify(row));
      for (const e of errors.slice(0, 3)) say("   ", e);
      await context.close();
    }
  }
} finally {
  for (const id of made.camps) await api("DELETE", `/api/campaigns/${id}`).catch(() => {});
  for (const id of made.chars) await api("DELETE", `/api/characters/${id}`).catch(() => {});
  await browser.close();
  fs.writeFileSync(`${OUT}/numbers.json`, JSON.stringify(rows, null, 2));
}
