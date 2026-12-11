// The game controller (2026-12-11, the user: "provide you with the capability to run and stop these processes"): the one place Claude, in the Dev Kit's chat or in a
// terminal, starts, stops and checks the game servers and plays the browser tests. Small on purpose: a fixed set of commands, only the game's own ports (5000 prod,
// 5001 preview, 5002 test copy), only node.exe is ever stopped, every name is checked, and nothing is run through a shell.
//
//   node devkit/ctl.mjs status                         which of the three servers are up, their pids and what they answer
//   node devkit/ctl.mjs start prod|test                build and start (deploy/windows-start.ps1), detached; returns at once
//   node devkit/ctl.mjs start preview                  the source as it is (Vite, no build) on port 5001 and the TEST database, with the test menu (VITE_TEST_MENU=1), beside
//                                                      prod: for loading the client's own modules in a browser (e.g. /src/components/Map/interiors/fx.ts) and for the whole
//                                                      play-through (`e2e play --on preview`) without stopping anything; about 30 s. Do not edit the client while it serves
//   node devkit/ctl.mjs wait prod|test|preview [secs]  wait until that start is up (exit 0), failed (1) or out of time (2); default 600 s
//   node devkit/ctl.mjs stop prod|preview|test|all     stop the server(s) listening there
//   node devkit/ctl.mjs e2e <name> [--on test|prod|preview] [--only <regex>] [--phone]
//                                                      play e2e/<name>.mjs in headless Chromium against a server (default: the test copy, whose database is
//                                                      sw5e_test, so the user's saved characters are left alone); streams the output and exits with the test's code
//   node devkit/ctl.mjs logs prod|test|ctl [lines]     the tail of a server's log (default 40 lines)
//
// `start` opens no browser window (SW5E_NO_BROWSER=1 for the script). Starting prod or the test copy also stops anything on ports 5000-5002 (the script does), so
// `start test` takes the game the user plays down: use the test copy only when prod need not stay up, and say so. A start takes about 2.5 minutes.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL = process.env.LOCALAPPDATA || os.tmpdir();
const GAME_LOGS = path.join(LOCAL, "sw5e", "logs");
const CTL_DIR = path.join(LOCAL, "SW5eDevKit", "ctl");
fs.mkdirSync(CTL_DIR, { recursive: true });
const PORTS = { prod: 5000, preview: 5001, test: 5002 };
const LOCK = path.join(CTL_DIR, "start.lock.json");

const say = (...a) => console.log(...a);
const fail = (msg, code = 1) => { console.error(msg); process.exit(code); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const need = (v, list, what) => { if (!list.includes(v)) fail(`${what} must be one of: ${list.join(", ")} (got "${v ?? ""}")`); return v; };

// ---- what is listening where
function listeners(port) {
  let text = "";
  try { text = execFileSync("netstat", ["-ano", "-p", "tcp"], { encoding: "utf8", windowsHide: true }); } catch { return []; }
  const pids = new Set();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/.exec(line);
    if (m && Number(m[1]) === port && Number(m[2]) > 4) pids.add(Number(m[2]));
  }
  return [...pids];
}
function imageOf(pid) {
  try {
    const out = execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
    const m = /^"([^"]+)"/.exec(out.trim());
    return m ? m[1] : "";
  } catch { return ""; }
}
async function answer(port) {
  try { const r = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(4000) }); return r.status; } catch { return null; }
}

async function status() {
  for (const [name, port] of Object.entries(PORTS)) {
    const pids = listeners(port);
    if (!pids.length) { say(`${name.padEnd(8)} port ${port}: nothing listening`); continue; }
    const code = await answer(port);
    say(`${name.padEnd(8)} port ${port}: listening, pid ${pids.join(",")} (${pids.map(imageOf).join(",")}), answers ${code ?? "nothing"}`);
  }
  if (fs.existsSync(LOCK)) {
    const l = JSON.parse(fs.readFileSync(LOCK, "utf8"));
    say(`start    ${l.mode}: ${alive(l.pid) ? "still running" : "finished"} (started ${l.at}, log ${l.log})`);
  }
}

// ---- start: the repo's own script, detached, its output in a log file
// The test database's address: .env's DATABASE_URL with the database name sw5e_test (the same change windows-start.ps1 makes); never printed
function testDatabaseUrl() {
  const env = fs.readFileSync(path.join(ROOT, ".env"), "utf8");
  const m = /^\s*DATABASE_URL\s*=\s*(.*?)\s*$/m.exec(env);
  const url = m?.[1]?.replace(/^["']|["']$/g, "");
  const test = url?.replace(/\/sw5e(\?.*)?$/, "/sw5e_test$1");
  if (!url || test === url) fail("Could not point DATABASE_URL at sw5e_test (.env has no DATABASE_URL ending in /sw5e).");
  return test;
}
function startServer(mode) {
  need(mode, ["prod", "test", "preview"], "start");
  if (fs.existsSync(LOCK)) {
    const l = JSON.parse(fs.readFileSync(LOCK, "utf8"));
    if (alive(l.pid)) fail(`A start of ${l.mode} is still running (pid ${l.pid}, log ${l.log}). Use \`wait ${l.mode}\` or \`stop all\`.`);
  }
  const log = path.join(CTL_DIR, `start-${mode}.log`);
  const fd = fs.openSync(log, "w");
  // The preview is the source run as it is (Vite serving the client, no build), on the TEST database, beside prod: it stops only what already listens on 5001
  const child = mode === "preview"
    ? spawn(process.execPath, ["--import", "tsx", "server/index.ts"], { cwd: ROOT, detached: true, windowsHide: true, stdio: ["ignore", fd, fd], env: { ...process.env, PORT: String(PORTS.preview), NODE_ENV: "development", DATABASE_URL: testDatabaseUrl(), VITE_TEST_MENU: "1" } })
    : spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(ROOT, "deploy", "windows-start.ps1"), "-Mode", mode], { cwd: ROOT, detached: true, windowsHide: true, stdio: ["ignore", fd, fd], env: { ...process.env, SW5E_NO_BROWSER: "1" } });
  child.unref();
  fs.writeFileSync(LOCK, JSON.stringify({ pid: child.pid, mode, at: new Date().toISOString(), log }));
  if (mode === "preview") say(`Started the preview (the source as it is, on the test database) on port ${PORTS.preview} (pid ${child.pid}); about 30 seconds. prod and the test copy are not touched.`);
  else say(`Started the ${mode} build and server (pid ${child.pid}); about 2.5 minutes. It also stops anything on ports 5000-5002 first.`);
  say(`Next: node devkit/ctl.mjs wait ${mode}     (log: ${log})`);
}

async function waitFor(mode, seconds) {
  need(mode, ["prod", "test", "preview"], "wait");
  const port = PORTS[mode];
  const log = path.join(CTL_DIR, `start-${mode}.log`);
  const end = Date.now() + seconds * 1000;
  const tail = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").split(/\r?\n/).filter(Boolean).slice(-12).join("\n") : "(no log yet)");
  while (Date.now() < end) {
    const text = fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "";
    if (/FAILED:/.test(text)) { say(tail()); fail(`The ${mode} start FAILED (see above; full log ${log}).`, 1); }
    if (mode === "preview" ? (await answer(port)) === 200 : new RegExp(`Server is up on port ${port}`).test(text) && /The \w+ server is at/.test(text) && (await answer(port)) === 200) { say(tail()); say(`The ${mode} server is up on port ${port}.`); return; }
    await sleep(3000);
  }
  say(tail());
  fail(`Gave up after ${seconds} s waiting for ${mode} (log ${log}).`, 2);
}

// ---- stop: only node.exe, only on the game's ports
async function stop(which) {
  need(which, ["prod", "preview", "test", "all"], "stop");
  const names = which === "all" ? Object.keys(PORTS) : [which];
  for (const name of names) {
    const port = PORTS[name];
    const pids = listeners(port);
    if (!pids.length) { say(`${name}: nothing was listening on ${port}`); continue; }
    for (const pid of pids) {
      const image = imageOf(pid);
      if (image.toLowerCase() !== "node.exe") { say(`${name}: pid ${pid} on port ${port} is ${image || "unknown"}, not node.exe: left alone`); continue; }
      try { execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); say(`${name}: stopped pid ${pid} (and what it started) on port ${port}`); }
      catch { say(`${name}: could not stop pid ${pid}`); }
    }
    await sleep(800);
    if (listeners(port).length) say(`${name}: port ${port} is still listening (it may be an elevated process: stop it from an administrator window)`);
  }
}

// ---- e2e: one of the repo's own browser scripts against a server
async function e2e(args) {
  const name = args[0];
  if (!name || !/^[a-z0-9-]+$/.test(name) || !fs.existsSync(path.join(ROOT, "e2e", `${name}.mjs`))) fail(`e2e needs the name of a script in e2e/ (e.g. stairs, play, interiors); got "${name ?? ""}"`);
  const flag = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };
  const on = flag("--on") ?? "test";
  need(on, Object.keys(PORTS), "--on");
  const port = PORTS[on];
  if (!listeners(port).length) fail(`Nothing is listening on port ${port} (${on}). Start it first: node devkit/ctl.mjs start ${on === "preview" ? "test" : on}`);
  const env = { ...process.env, BASE: `http://127.0.0.1:${port}`, OUT: path.join(ROOT, "e2e", "out") };
  const only = flag("--only");
  if (only) env.ONLY = only;
  if (args.includes("--phone")) env.VIEW = "phone";
  const log = path.join(CTL_DIR, `e2e-${name}.log`);
  const out = fs.createWriteStream(log);
  say(`Playing e2e/${name}.mjs against ${env.BASE} (log ${log})`);
  const child = spawn(process.execPath, [path.join(ROOT, "e2e", `${name}.mjs`)], { cwd: ROOT, env, windowsHide: true });
  child.stdout.on("data", (d) => { process.stdout.write(d); out.write(d); });
  child.stderr.on("data", (d) => { process.stderr.write(d); out.write(d); });
  child.on("close", (code) => { out.end(); say(`e2e/${name}.mjs finished with exit code ${code}`); process.exit(code ?? 1); });
}

function logs(which, n = 40) {
  need(which, ["prod", "test", "ctl"], "logs");
  const files = which === "ctl" ? [path.join(CTL_DIR, "start-prod.log"), path.join(CTL_DIR, "start-test.log")] : [path.join(GAME_LOGS, `${which}.out.log`), path.join(GAME_LOGS, `${which}.err.log`)];
  for (const f of files) {
    if (!fs.existsSync(f)) { say(`-- ${f}: none`); continue; }
    say(`-- ${f}`);
    say(fs.readFileSync(f, "utf8").split(/\r?\n/).filter(Boolean).slice(-Math.max(1, Math.min(300, Number(n) || 40))).join("\n"));
  }
}

const [cmd, ...rest] = process.argv.slice(2);
switch (cmd) {
  case "status": await status(); break;
  case "start": startServer(rest[0]); break;
  case "wait": await waitFor(rest[0], Number(rest[1]) || 600); break;
  case "stop": await stop(rest[0]); break;
  case "e2e": await e2e(rest); break;
  case "logs": logs(rest[0], rest[1]); break;
  default: say(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).slice(0, 16).map((l) => l.slice(3)).join("\n")); process.exit(cmd ? 1 : 0);
}
