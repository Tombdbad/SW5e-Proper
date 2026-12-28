// The SW5e Dev Kit's server: a small local web server (Node built-ins only) behind the Dev Kit window.
// It serves devkit/ui, reads devkit/systems.json and TODO.md, lists and serves the game's 3D models, converts one for
// Mule Create, runs checks (tsc, tests, the AI index) and the preview game, and relays chat to Claude Code (`claude -p`,
// the user's own subscription) or the local Gemma model (Ollama). Loopback only; every API call needs the page's token.
// Start: npm run devkit (or the desktop shortcut, devkit/launcher). Port: DEVKIT_PORT or 5100.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import crypto from "node:crypto";
import { spawn, execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildIndex, readTodo } from "./build-index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const PORT = Number(process.env.DEVKIT_PORT) || 5100;
const TOKEN = crypto.randomBytes(16).toString("hex");
const STATE = path.join(HERE, ".state");
const LOGDIR = path.join(process.env.LOCALAPPDATA || STATE, "SW5eDevKit");
const SW5E = path.resolve(ROOT.includes(`${path.sep}.claude${path.sep}worktrees`) ? ROOT.split(`${path.sep}.claude${path.sep}`)[0] : ROOT, "..");
const MULE_DIR = path.join(SW5E, "MuleCreate");
const MULE_EXE = path.join(MULE_DIR, "Mule", "Mule.exe");
const PUBLIC = path.join(ROOT, "client", "public");
fs.mkdirSync(STATE, { recursive: true });
fs.mkdirSync(LOGDIR, { recursive: true });
const logFile = path.join(LOGDIR, "server.log");
const log = (...a) => fs.appendFileSync(logFile, `${new Date().toISOString()} ${a.join(" ")}\n`);

// node_modules may sit above a worktree (the main checkout): walk up to find three.js
function findModules() {
  for (let d = ROOT; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, "node_modules", "three", "build", "three.module.js"))) return path.join(d, "node_modules");
    if (path.dirname(d) === d) return null;
  }
}
const MODULES = findModules();

function findBlender() {
  const base = "C:\\Program Files\\Blender Foundation";
  try {
    const dirs = fs.readdirSync(base).filter((d) => fs.existsSync(path.join(base, d, "blender.exe"))).sort();
    return dirs.length ? path.join(base, dirs[dirs.length - 1], "blender.exe") : null;
  } catch { return null; }
}
function findClaude() {
  const home = process.env.USERPROFILE || "";
  for (const p of [path.join(home, ".local", "bin", "claude.exe"), path.join(home, "AppData", "Roaming", "npm", "claude.cmd")]) if (fs.existsSync(p)) return p;
  return "claude";
}
const CLAUDE = findClaude();
const OLLAMA = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "gemma4:e2b";

// ---- helpers
const json = (res, code, body) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((ok, bad) => { let b = ""; req.on("data", (c) => { b += c; if (b.length > 2e6) req.destroy(); }); req.on("end", () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { bad(e); } }); });
const inside = (base, p) => { const r = path.resolve(base, p); return r === base || r.startsWith(base + path.sep) ? r : null; };
const portOpen = (port, host = "127.0.0.1") => new Promise((ok) => { const s = net.connect({ port, host }); s.setTimeout(400); s.once("connect", () => { s.destroy(); ok(true); }); s.once("timeout", () => { s.destroy(); ok(false); }); s.once("error", () => ok(false)); });
const run = (file, args, opts = {}) => new Promise((ok) => execFile(file, args, { cwd: ROOT, windowsHide: true, maxBuffer: 1 << 24, ...opts }, (err, stdout, stderr) => ok({ code: err ? (err.code ?? 1) : 0, out: String(stdout), err: String(stderr) })));
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".glb": "model/gltf-binary", ".ico": "image/x-icon", ".woff2": "font/woff2" };
function sendFile(res, file, extraHeaders = {}) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "Content-Length": st.size, ...extraHeaders });
    fs.createReadStream(file).pipe(res);
  });
}

// ---- the system map, with TODO items attached
function systems() {
  const map = JSON.parse(fs.readFileSync(path.join(HERE, "systems.json"), "utf8"));
  const todo = readTodo(ROOT);
  for (const s of map.systems) s.todo = todo[s.id]?.items || [];
  return { ...map, todo };
}
function toggleTodo(system, text, done) {
  const file = path.join(ROOT, "TODO.md");
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  let id = null;
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^## (\S+)/);
    if (h) { id = h[1]; continue; }
    const t = lines[i].match(/^- \[( |x)\] (P\d\s*)?(.*)$/);
    if (t && id === system && t[3] === text) { lines[i] = lines[i].replace(/^- \[( |x)\]/, `- [${done ? "x" : " "}]`); fs.writeFileSync(file, lines.join("\n")); return true; }
  }
  return false;
}
function addTodo(system, pri, text) {
  const file = path.join(ROOT, "TODO.md");
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const clean = String(text).replace(/\s+/g, " ").trim().slice(0, 400);
  if (!clean) return false;
  const at = lines.findIndex((l) => l.startsWith(`## ${system} `) || l === `## ${system}`);
  const item = `- [ ] ${/^P[123]$/.test(pri) ? pri : "P2"} ${clean} (Dev Kit ${new Date().toISOString().slice(0, 10)})`;
  if (at < 0) lines.push("", `## ${system} ${system}`, item);
  else { let j = at + 1; while (j < lines.length && lines[j].startsWith("- [")) j++; lines.splice(j, 0, item); }
  fs.writeFileSync(file, lines.join("\n"));
  return true;
}
// One section of the archived notes, by its heading (for "Read the notes")
function notesSection(heading) {
  const file = path.join(ROOT, "Archive", "REVIVAL_NOTES.md");
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const want = heading.toLowerCase();
  // headings are "## X" or "### X", and "- X (" play-rule bullets
  let start = text.findIndex((l) => /^#{2,3} /.test(l) && l.toLowerCase().includes(want));
  if (start < 0) start = text.findIndex((l) => /^- /.test(l) && l.toLowerCase().startsWith("- " + want));
  if (start < 0) return null;
  const level = (text[start].match(/^#+/) || [""])[0].length;
  let end = start + 1;
  while (end < text.length && !(level && /^#{1,3} /.test(text[end]) && text[end].match(/^#+/)[0].length <= level) && !(!level && /^- /.test(text[end]))) end++;
  return text.slice(start, Math.min(end, start + 120)).join("\n");
}

// ---- status of everything round the game
let preview = null; // the preview game server this Dev Kit started
async function status() {
  const [game, prev, test, ollama, mule] = await Promise.all([portOpen(5000), portOpen(5001), portOpen(5002), portOpen(11434), portOpen(8770)]);
  const [branch, last, dirty, tl] = await Promise.all([run("git", ["branch", "--show-current"]), run("git", ["log", "-1", "--pretty=%h %s (%ar)"]), run("git", ["status", "--porcelain"]), run("tasklist", ["/FI", "IMAGENAME eq Mule.exe", "/NH"])]);
  return {
    root: ROOT, game, preview: prev, previewOurs: !!preview, test, ollama, mule: mule || /Mule.exe/i.test(tl.out), muleMcp: mule, muleInstalled: fs.existsSync(MULE_EXE), blender: !!findBlender(),
    claude: CLAUDE !== "claude", modules: !!MODULES,
    git: { branch: branch.out.trim(), last: last.out.trim(), changed: dirty.out.split("\n").filter(Boolean).length },
    chatBusy: !!chatProc,
  };
}

// ---- 3D models
let assetCache = null;
function assets() {
  if (assetCache) return assetCache;
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!/megascans/i.test(e.name)) walk(p); continue; }
      if (!/\.glb$/i.test(e.name) || /\.(lo|lod)\.glb$/i.test(e.name)) continue;
      const rel = path.relative(PUBLIC, p).split(path.sep).join("/");
      out.push({ path: rel, folder: rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "", name: e.name.replace(/\.glb$/i, ""), kb: Math.round(fs.statSync(p).size / 1024) });
    }
  };
  for (const d of ["figures", "assets", "models"]) if (fs.existsSync(path.join(PUBLIC, d))) walk(path.join(PUBLIC, d));
  out.sort((a, b) => a.path.localeCompare(b.path));
  return (assetCache = out);
}

// ---- jobs: commands whose output the page follows live
const jobs = new Map();
let jobSeq = 0;
function startJob(title, file, args, opts = {}) {
  const id = String(++jobSeq);
  const job = { id, title, lines: [], done: false, code: null, listeners: new Set(), started: Date.now() };
  const push = (text) => { for (const line of String(text).split(/\r?\n/)) if (line.trim()) { job.lines.push(line); if (job.lines.length > 3000) job.lines.shift(); for (const l of job.listeners) l("line", line); } };
  push(`> ${title}`);
  const proc = spawn(file, args, { cwd: ROOT, windowsHide: true, shell: opts.shell ?? false, env: { ...process.env, FORCE_COLOR: "0", ...(opts.env || {}) } });
  job.proc = proc;
  proc.stdout.on("data", push);
  proc.stderr.on("data", push);
  proc.on("error", (e) => push(`Could not start: ${e.message}`));
  proc.on("close", (code) => {
    job.done = true; job.code = code;
    push(code === 0 ? "Finished: no problems." : `Finished with exit code ${code}.`);
    for (const l of job.listeners) l("done", code);
    opts.onDone?.(code);
  });
  jobs.set(id, job);
  return job;
}
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const TASKS = {
  typecheck: () => startJob("Check the code for mistakes (npx tsc --noEmit)", NPX, ["tsc", "--noEmit"], { shell: true }),
  index: () => { const j = startJob("Rebuild the AI index", process.execPath, [path.join(HERE, "build-index.mjs")]); return j; },
  tests: (arg) => {
    if (arg && /^[a-z]+$/.test(arg)) return startJob(`Run the ${arg} tests`, process.execPath, ["--import", "tsx", "--test", `tests/${arg}/*.test.ts`], { shell: true });
    return startJob("Run all tests (about 17 minutes)", NPM, ["test"], { shell: true });
  },
  "preview-start": () => {
    if (preview && !preview.done) return preview;
    preview = startJob("Start the preview game on port 5001", NPX, ["tsx", "server/index.ts"], { shell: true, env: { PORT: "5001", NODE_ENV: "development" }, onDone: () => { preview = null; } });
    return preview;
  },
  "preview-stop": () => {
    const j = startJob("Stop the preview game", "cmd", ["/c", "echo stopping"]);
    if (preview?.proc?.pid) execFile("taskkill", ["/pid", String(preview.proc.pid), "/T", "/F"], { windowsHide: true });
    preview = null;
    return j;
  },
  "game-restart": () => startJob("Rebuild and restart the game you play (port 5000, about 2.5 minutes)", "powershell", ["-ExecutionPolicy", "Bypass", "-File", path.join(ROOT, "deploy", "windows-start.ps1"), "-Mode", "prod"]),
  "game-stop": () => startJob("Stop the games on ports 5000-5002", process.execPath, [path.join(HERE, "ctl.mjs"), "stop", "all"]),
  "test-copy": () => startJob("Build and start the test copy on port 5002 (a few minutes)", "powershell", ["-ExecutionPolicy", "Bypass", "-File", path.join(ROOT, "deploy", "windows-start.ps1"), "-Mode", "test"]),
};

// ---- Mule: convert a game model to USD and open Mule beside it
async function openInMule(rel, units) {
  const file = inside(PUBLIC, rel);
  if (!file || !fs.existsSync(file)) return { ok: false, message: "That model file was not found." };
  if (!fs.existsSync(MULE_EXE)) return { ok: false, message: `Mule Create is not installed at ${MULE_EXE}.` };
  const blender = findBlender();
  if (!blender) return { ok: false, message: "Blender was not found in C:\\Program Files\\Blender Foundation (it turns the model into a file Mule can read)." };
  const refs = path.join(MULE_DIR, "refs");
  fs.mkdirSync(refs, { recursive: true });
  const args = ["-b", "--factory-startup", "--python", path.join(ROOT, "tools", "blender", "mule.py"), "--", "refs", refs, file];
  if (units) args.push("--units");
  const r = await run(blender, args, { timeout: 180000 });
  const usd = path.join(refs, path.basename(file).replace(/\.glb$/i, ".usda"));
  if (!fs.existsSync(usd)) { log("mule convert failed", r.out.slice(-2000), r.err.slice(-2000)); return { ok: false, message: "Blender could not convert the model. Details are in the Dev Kit log.", detail: (r.err || r.out).slice(-600) }; }
  const scale = path.join(refs, "sw5e_scale.usda");
  // the path goes on the clipboard, ready for Mule's Import geometry box
  await run("powershell", ["-NoProfile", "-Command", `Set-Clipboard -Value '${usd.replace(/'/g, "''")}'`]);
  const tl = await run("tasklist", ["/FI", "IMAGENAME eq Mule.exe", "/NH"]);
  const running = /Mule\.exe/i.test(tl.out);
  if (!running) spawn(MULE_EXE, [], { cwd: path.dirname(MULE_EXE), detached: true, stdio: "ignore" }).unref();
  return { ok: true, usd, scale: fs.existsSync(scale) ? scale : null, started: !running };
}

// ---- chat: Claude Code (the user's subscription) or the local Gemma model
const CHATS = path.join(STATE, "chats.json");
const loadChats = () => { try { return JSON.parse(fs.readFileSync(CHATS, "utf8")); } catch { return {}; } };
const saveChats = (c) => fs.writeFileSync(CHATS, JSON.stringify(c, null, 1));
let chatProc = null;
const ASK_TOOLS = ["Read", "Grep", "Glob", "WebSearch", "WebFetch"];
// Merging branches and pull requests, pushing to GitHub, a scratch build and small node scripts (2026-12-09, the designer's go-ahead);
// force pushes stay refused (BUILD_DENIED), as CLAUDE.md asks
const BUILD_TOOLS = [...ASK_TOOLS, "Edit", "Write", "Bash(npx tsc:*)", "Bash(npm test:*)", "Bash(npm run index:*)", "Bash(node:*)", "Bash(npx vite build:*)", "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)", "Bash(git add:*)", "Bash(git commit:*)", "Bash(git fetch:*)", "Bash(git pull:*)", "Bash(git switch:*)", "Bash(git checkout:*)", "Bash(git branch:*)", "Bash(git merge:*)", "Bash(git merge-base:*)", "Bash(git merge-tree:*)", "Bash(git rev-list:*)", "Bash(git show:*)", "Bash(git push:*)", "Bash(gh pr:*)",
  // Starting, stopping and checking the game servers and playing the browser tests, through devkit/ctl.mjs only (2026-12-11, the user: "provide you with the
  // capability to run and stop these processes ... zero oversight"); the whole type check and the browser scripts by name
  "Bash(node devkit/ctl.mjs:*)", "Bash(npm run e2e:*)", "Bash(npm run check:*)"];
const BUILD_DENIED = ["Bash(git push --force:*)", "Bash(git push -f:*)", "Bash(git push --force-with-lease:*)", "Bash(git reset --hard:*)", "Bash(git branch -D:*)", "Bash(gh pr close:*)"];
function systemPrompt(sys, mode) {
  return [
    "You are helping inside the SW5e Dev Kit, a desktop workbench wrapped round this repository (a Star Wars 5e game).",
    "The person you talk to is the game's sole designer and is NOT a software developer. Use plain words, short paragraphs and lists; explain any technical term in a few words the first time; say what you changed and how they can see it in the game.",
    "Read AI_INDEX.md first instead of the long guides; then only the files the question needs. Follow CLAUDE.md's rules (no 2D maps, rules content only from shared/data/sw5e, zero warnings, house rules labelled).",
    "This PC: Intel i7-6700, 32 GB RAM, Intel HD 530 graphics (no dedicated GPU). Keep suggestions light enough for it and for phones.",
    "Be economical with tokens: do not read giant files whole (grep for the symbol, read around it).",
    mode === "build"
      ? "Mode: BUILD. You may edit files. Keep changes small, run `npx tsc --noEmit` after code edits, update TODO.md and devkit/systems.json when a system's state changes (when work is COMPLETE it must come off the app: delete its card from `cohesion`, move a closed gap from `gaps` to `works`, delete or tick its TODO.md line; work only partly done stays, with its text saying how far it is; then run `npm run index`), and do not commit unless asked. At the end of EVERY turn bring the home screen up to date (the designer, 2026-12-27): remove finished items and obsolete notes (gaps, works, loose ends, the seam links in `connects`, blurbs), and keep each system's `mode` (tabletop, shooter or shared) and `perMode` lines true; the home screen keeps the tabletop RPG mode, the shooter (FPS) mode and what both share apart. Run long commands in the background and wait for them. To run, stop or check the game use `node devkit/ctl.mjs` (status, start prod|test, wait, stop prod|preview|test|all, e2e <name> [--on test], logs): its header says what each does; use the test copy (port 5002, database sw5e_test) for browser checks, and restart prod (the game the designer plays) only after a change that needs it and after the tests pass."
      : "Mode: EXPLAIN. You can read and search but not change anything. If a change is wanted, describe it and suggest switching the Dev Kit to Build mode.",
    sys ? `The designer is looking at this system in the Dev Kit:\n${JSON.stringify({ id: sys.id, name: sys.name, status: sys.status, plain: sys.plain, gaps: sys.gaps, files: sys.files, tests: sys.tests, todo: (sys.todo || []).filter((t) => !t.done).map((t) => t.text) })}` : "",
  ].join("\n");
}
const EFFORTS = ["low", "medium", "high", "xhigh", "max"];
// ---- What the installed Claude Code offers (2026-12-27, the user: "the full choice of available models, NOT just the newest", and every effort level): read
// from its own --help once, so that a new level or family name in an update shows in the menus without a change here. The effort levels are the list
// after "--effort <level>", the family names the examples after "--model <model>" (with haiku); a full model name is accepted too.
let claudeInfo = null;
function readClaudeInfo() {
  if (claudeInfo) return Promise.resolve(claudeInfo);
  const run = (args) => new Promise((ok) => execFile(CLAUDE, args, { windowsHide: true, timeout: 30000, shell: /\.cmd$/i.test(CLAUDE) }, (err, out) => ok(String(out || ""))));
  return Promise.all([run(["--help"]), run(["--version"])]).then(([help, version]) => {
    const text = help.replace(/\s+/g, " ");
    const eff = text.match(/--effort <level>.*?\(([^)]+)\)/);
    const efforts = eff ? eff[1].split(/,\s*/).map((s) => s.trim()).filter((s) => /^[a-z0-9-]+$/.test(s)) : EFFORTS;
    const al = text.match(/--model <model>.*?\(e\.g\.([^)]*)\)/);
    const aliases = Array.from(new Set([...(al ? [...al[1].matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]) : []), "opus", "sonnet", "haiku"]));
    claudeInfo = { efforts: efforts.length ? efforts : EFFORTS, aliases, version: version.trim().split(/\s/)[0] || "" };
    return claudeInfo;
  });
}
// Full model names offered besides the family names: the newest of each family known when this was written, the 5.6 models the designer reports
// (2026-12-27), and every model Claude Code has answered as here (models.json, below). A name not yet seen is marked so in the menu: if it is wrong, the
// chat says so. Any other name can be typed in ("Other...")
const KNOWN_MODELS = ["claude-fable-5-1", "claude-opus-5-6", "claude-sonnet-5-6", "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"];
const MODEL_NAME = /^[a-z0-9][a-z0-9.\-\[\]]{1,60}$/i;
// Which model each of the menu's short names ("sonnet", "opus", "haiku") stood for when Claude Code last answered (2026-12-27, the user: "the model selector does
// not specify which model version"): Claude Code takes a short name as that family's newest model and says the exact one at the start of each answer
// (its "init" message), so it is kept here and shown in the menu and under each answer
const MODELS = path.join(STATE, "models.json");
const loadModels = () => { try { return JSON.parse(fs.readFileSync(MODELS, "utf8")); } catch { return {}; } };
const saveModel = (alias, id) => { const m = loadModels(); if (m[alias]?.id === id) return; m[alias] = { id, at: Date.now() }; try { fs.mkdirSync(STATE, { recursive: true }); fs.writeFileSync(MODELS, JSON.stringify(m, null, 2)); } catch { /* (only a label) */ } };
function chatClaude(res, { thread, message, mode, model, effort, system }) {
  const chats = loadChats();
  const t = (chats[thread] = chats[thread] || { session: null, messages: [] });
  t.messages.push({ role: "user", text: message, at: Date.now() });
  saveChats(chats);
  const map = systems();
  const sys = map.systems.find((s) => s.id === system);
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--append-system-prompt", systemPrompt(sys, mode), "--model", model || "sonnet"];
  if ((claudeInfo?.efforts ?? EFFORTS).includes(effort) && !/haiku/i.test(model || "")) args.push("--effort", effort);
  if (mode === "build") args.push("--permission-mode", "acceptEdits", "--allowedTools", ...BUILD_TOOLS, "--disallowedTools", ...BUILD_DENIED);
  else args.push("--allowedTools", ...ASK_TOOLS);
  if (t.session) args.push("--resume", t.session);
  const proc = spawn(CLAUDE, args, { cwd: ROOT, windowsHide: true, env: { ...process.env } });
  chatProc = proc;
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
  const send = (ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
  let buf = "", answer = "", errText = "", usedModel = "";
  const tools = [];
  const alias = model || "sonnet";
  const sawModel = (id) => { if (!id || id === usedModel || /synthetic/i.test(id)) return; usedModel = id; saveModel(alias, id); send("model", { alias, id }); };
  proc.stdout.on("data", (chunk) => {
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line) continue;
      let ev; try { ev = JSON.parse(line); } catch { continue; }
      if (ev.type === "system" && ev.session_id) t.session = ev.session_id;
      // (the exact model: in the "init" message, and on each of the model's own messages)
      if (ev.type === "system" && ev.model) sawModel(ev.model);
      if (ev.type === "assistant" && ev.message?.model) sawModel(ev.message.model);
      if (ev.type === "stream_event" && ev.event?.type === "content_block_delta" && ev.event.delta?.type === "text_delta") { answer += ev.event.delta.text; send("text", ev.event.delta.text); }
      if (ev.type === "stream_event" && ev.event?.type === "message_start" && answer && !answer.endsWith("\n\n")) { answer += "\n\n"; send("text", "\n\n"); }
      if (ev.type === "assistant") for (const c of ev.message?.content || []) if (c.type === "tool_use") { const what = describeTool(c); tools.push(what); send("tool", what); }
      if (ev.type === "result") { if (ev.session_id) t.session = ev.session_id; send("result", { cost: ev.total_cost_usd, turns: ev.num_turns, error: ev.is_error ? ev.result : null }); if (!answer && ev.result && !ev.is_error) { answer = ev.result; send("text", ev.result); } }
    }
  });
  proc.stderr.on("data", (d) => { errText += d; });
  proc.stdin.end(message);
  proc.on("error", (e) => { send("error", `Claude Code could not start: ${e.message}`); });
  proc.on("close", (code) => {
    chatProc = null;
    if (code && !answer) send("error", (errText || `Claude Code stopped (code ${code}).`).slice(-800));
    t.messages.push({ role: "assistant", text: answer || "(no answer)", tools, at: Date.now(), engine: "claude", mode, ...(usedModel ? { model: usedModel } : {}) });
    saveChats(chats);
    send("end", {});
    res.end();
  });
  res.on("close", () => { /* page closed: let Claude finish so the record is kept */ });
}
function describeTool(c) {
  const i = c.input || {};
  const f = (p) => (p ? String(p).replace(ROOT, "").replace(/^[\\/]/, "") : "");
  switch (c.name) {
    case "Read": return `Reading ${f(i.file_path)}`;
    case "Grep": return `Searching the code for "${i.pattern}"`;
    case "Glob": return `Looking for files ${i.pattern}`;
    case "Edit": case "Write": return `Changing ${f(i.file_path)}`;
    case "Bash": return `Running ${String(i.command).slice(0, 80)}`;
    case "WebSearch": return `Searching the web for "${i.query}"`;
    case "WebFetch": return `Reading a web page`;
    default: return `Using ${c.name}`;
  }
}
async function chatLocal(res, { thread, message, system }) {
  const chats = loadChats();
  const t = (chats[thread] = chats[thread] || { session: null, messages: [] });
  t.messages.push({ role: "user", text: message, at: Date.now() });
  const sys = systems().systems.find((s) => s.id === system);
  const history = t.messages.slice(-8).map((m) => ({ role: m.role, content: m.text }));
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
  const send = (ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
  let answer = "";
  try {
    const r = await fetch(`${OLLAMA}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model: OLLAMA_MODEL, stream: true, think: false, messages: [{ role: "system", content: "You explain a Star Wars 5e game project to its designer, who is not a programmer. Answer briefly in plain words. You cannot see the code; say so when a question needs it and suggest asking Claude.\n" + (sys ? `Current system: ${sys.name}. ${sys.plain} Gaps: ${sys.gaps.join("; ")}` : "") }, ...history] }) });
    if (!r.ok || !r.body) throw new Error(`Ollama answered ${r.status}`);
    send("model", { alias: "local", id: OLLAMA_MODEL });
    const reader = r.body.getReader();
    let buf = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += Buffer.from(value).toString("utf8");
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, nl); buf = buf.slice(nl + 1); try { const ev = JSON.parse(line); const txt = ev.message?.content || ""; if (txt) { answer += txt; send("text", txt); } } catch { /* partial */ } }
    }
  } catch (e) { send("error", `The local model is not answering (${e.message}). Is Ollama running?`); }
  t.messages.push({ role: "assistant", text: answer || "(no answer)", at: Date.now(), engine: "local", model: OLLAMA_MODEL });
  saveChats(chats);
  send("end", {});
  res.end();
}

// ---- the server
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const p = decodeURIComponent(url.pathname);
    if (p === "/" || p === "/index.html") {
      const html = fs.readFileSync(path.join(HERE, "ui", "index.html"), "utf8").replace("__DEVKIT_TOKEN__", TOKEN);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(html);
    }
    if (p.startsWith("/ui/")) { const f = inside(path.join(HERE, "ui"), p.slice(4)); return f ? sendFile(res, f, { "Cache-Control": "no-store" }) : json(res, 404, {}); }
    if (p.startsWith("/vendor/three/")) { const f = MODULES && inside(path.join(MODULES, "three"), p.slice(14)); return f ? sendFile(res, f, { "Cache-Control": "max-age=86400" }) : json(res, 404, { error: "three.js not found (run npm install in the repo)" }); }
    if (p === "/favicon.ico" || p === "/icon.png") return sendFile(res, path.join(PUBLIC, "icon-192.png"));
    if (p.startsWith("/model/")) { const f = inside(PUBLIC, p.slice(7)); return f && /\.glb$/i.test(f) ? sendFile(res, f) : json(res, 404, {}); }
    if (!p.startsWith("/api/")) return json(res, 404, { error: "not found" });

    // every API call: same origin and the page's token
    const origin = req.headers.origin;
    if ((origin && origin !== `http://127.0.0.1:${PORT}` && origin !== `http://localhost:${PORT}`) || (req.headers["x-devkit-token"] !== TOKEN && url.searchParams.get("t") !== TOKEN)) return json(res, 403, { error: "forbidden" });

    if (p === "/api/systems") return json(res, 200, systems());
    if (p === "/api/status") return json(res, 200, await status());
    if (p === "/api/assets") return json(res, 200, assets());
    if (p === "/api/notes") { const s = notesSection(url.searchParams.get("heading") || ""); return json(res, s ? 200 : 404, { text: s }); }
    if (p === "/api/models") return json(res, 200, loadModels());
    if (p === "/api/claude-options") {
      const info = await readClaudeInfo();
      const seen = Object.values(loadModels()).map((m) => m.id);
      const ids = Array.from(new Set([...KNOWN_MODELS, ...seen])).filter((id) => MODEL_NAME.test(id));
      return json(res, 200, { ...info, versions: ids.map((id) => ({ id, seen: seen.includes(id) })), seenBy: loadModels() });
    }
    if (p === "/api/chat/history") { const c = loadChats()[url.searchParams.get("thread") || "general"]; return json(res, 200, c || { messages: [] }); }
    if (p === "/api/file") {
      // a repo text file, read-only, for the Dev Kit's file viewer
      const f = inside(ROOT, (url.searchParams.get("path") || "").replace(/ .*$/, ""));
      if (!f || !fs.existsSync(f) || !fs.statSync(f).isFile() || /\.env$|credentials|\.git-credentials/i.test(f) || /\.(glb|png|jpg|webp|ktx2|wav|mp3|exe|dll)$/i.test(f)) return json(res, 404, { error: "not found" });
      const st = fs.statSync(f);
      const text = fs.readFileSync(f, "utf8").slice(0, 600000);
      return json(res, 200, { path: path.relative(ROOT, f).split(path.sep).join("/"), bytes: st.size, lines: text.split("\n").length, text, cut: st.size > 600000 });
    }
    if (p === "/api/jobs") return json(res, 200, [...jobs.values()].slice(-20).map((j) => ({ id: j.id, title: j.title, done: j.done, code: j.code, started: j.started })));
    if (p.startsWith("/api/jobs/") && p.endsWith("/events")) {
      const job = jobs.get(p.split("/")[3]);
      if (!job) return json(res, 404, {});
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      for (const line of job.lines) res.write(`event: line\ndata: ${JSON.stringify(line)}\n\n`);
      if (job.done) { res.write(`event: done\ndata: ${job.code}\n\n`); return res.end(); }
      const l = (ev, data) => { res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`); if (ev === "done") res.end(); };
      job.listeners.add(l);
      req.on("close", () => job.listeners.delete(l));
      return;
    }
    if (req.method !== "POST") return json(res, 405, {});
    const body = await readBody(req);
    if (p === "/api/todo/toggle") return json(res, 200, { ok: toggleTodo(body.system, body.text, !!body.done) });
    if (p === "/api/todo/add") return json(res, 200, { ok: addTodo(body.system, body.pri, body.text) });
    if (p === "/api/run") { const f = TASKS[body.task]; if (!f) return json(res, 400, { error: "unknown task" }); const j = f(body.arg); return json(res, 200, { id: j.id }); }
    if (p === "/api/index") { const r = buildIndex(); return json(res, 200, r); }
    if (p === "/api/mule/open") return json(res, 200, await openInMule(body.path, !!body.units));
    if (p === "/api/open") {
      // open a game page, a repo file or folder in its usual program (only inside the repo or the local game)
      if (body.url && /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(body.url)) { spawn("cmd", ["/c", "start", "", body.url], { windowsHide: true, detached: true }).unref(); return json(res, 200, { ok: true }); }
      const f = body.path && inside(ROOT, body.path.replace(/[*].*$/, "").replace(/ .*$/, ""));
      if (!f || !fs.existsSync(f)) return json(res, 404, { ok: false });
      spawn("explorer", fs.statSync(f).isDirectory() ? [f] : [`/select,${f}`], { detached: true }).unref();
      return json(res, 200, { ok: true });
    }
    if (p === "/api/open-app") {
      const apps = { mule: MULE_EXE, septabee: path.join(SW5E, "windows-native", "septabee-sounds.exe") };
      if (body.app === "claude-login") { spawn("cmd", ["/c", "start", "Claude Code sign-in", "powershell", "-NoExit", "-Command", `Write-Host 'Type /login and press Enter, then follow the browser. Close this window when it says you are signed in.' -ForegroundColor Yellow; & '${CLAUDE}'`], { cwd: ROOT, detached: true, stdio: "ignore" }).unref(); return json(res, 200, { ok: true }); }
      const exe = apps[body.app];
      if (!exe || !fs.existsSync(exe)) return json(res, 404, { ok: false, message: "Not installed where expected." });
      spawn(exe, [], { cwd: path.dirname(exe), detached: true, stdio: "ignore" }).unref();
      return json(res, 200, { ok: true });
    }
    if (p === "/api/chat") {
      if (chatProc) return json(res, 409, { error: "Claude is still answering the last message." });
      const args = { thread: String(body.thread || "general").slice(0, 60), message: String(body.message || "").slice(0, 20000), mode: body.mode === "build" ? "build" : "ask", model: MODEL_NAME.test(String(body.model || "")) ? String(body.model) : "sonnet", effort: String(body.effort || ""), system: body.system };
      if (!args.message.trim()) return json(res, 400, { error: "empty" });
      return body.engine === "local" ? chatLocal(res, args) : chatClaude(res, args);
    }
    if (p === "/api/chat/stop") { if (chatProc) execFile("taskkill", ["/pid", String(chatProc.pid), "/T", "/F"], { windowsHide: true }); return json(res, 200, { ok: true }); }
    if (p === "/api/chat/new") { const c = loadChats(); delete c[String(body.thread || "general")]; saveChats(c); return json(res, 200, { ok: true }); }
    if (p === "/api/quit") { json(res, 200, { ok: true }); return shutdown(); }
    return json(res, 404, { error: "not found" });
  } catch (e) {
    log("error", e.stack || e);
    if (!res.headersSent) json(res, 500, { error: String(e.message || e) });
  }
});

function shutdown() {
  log("shutting down");
  for (const j of jobs.values()) if (!j.done && j.proc?.pid) execFile("taskkill", ["/pid", String(j.proc.pid), "/T", "/F"], { windowsHide: true });
  setTimeout(() => process.exit(0), 600);
}
process.on("SIGINT", shutdown);
server.listen(PORT, "127.0.0.1", () => {
  fs.writeFileSync(path.join(LOGDIR, "token"), TOKEN); // for the launcher's "quit" when its window closes
  log(`listening on http://127.0.0.1:${PORT} root ${ROOT}`);
  console.log(`SW5e Dev Kit: http://127.0.0.1:${PORT}`);
});
server.on("error", (e) => { log("listen error", e.message); console.error(e.message); process.exit(1); });
