// SW5e Dev Kit: the page. Plain modules, no build step. Talks to devkit/server.mjs.
const TOKEN = window.DEVKIT_TOKEN;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const api = async (p, body) => {
  const r = await fetch(p, { method: body ? "POST" : "GET", headers: { "X-DevKit-Token": TOKEN, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok && r.status !== 404) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
  return r.json();
};
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("devkit." + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem("devkit." + k, JSON.stringify(v)) };

const S = { view: store.get("view", "home"), system: store.get("system", "shooter"), data: null, status: {}, assets: null, asset: store.get("asset", null), mode: store.get("mode", "ask"), engine: store.get("engine", "claude"), model: store.get("model", "sonnet"), effort: store.get("effort", ""), jobs: [] };

// ---- words a beginner may not know: shown as tooltips wherever they appear
const GLOSS = {
  "tsc": "The TypeScript checker. It reads all the code and lists mistakes (wrong names, wrong kinds of values) without running the game. The project rule: it must find none.",
  "type check": "Reading the code for mistakes without running it (the tool is called tsc).",
  "e2e": "End-to-end test: a robot opens the game in a hidden browser and plays through it (make a character, travel, fight), like a player would.",
  "tests": "Small programs that check one piece of the game gives the right answer, run automatically. About 700 of them.",
  "commit": "A saved snapshot of the code with a note saying what changed. Git keeps every snapshot, so a change can always be undone.",
  "branch": "A separate line of work in git, so a change can be tried without touching the main game until it is merged.",
  "PR": "Pull request: a proposed change on GitHub, waiting to be reviewed and merged into the main game.",
  "Babylon": "Babylon.js, the 3D engine that draws the game's scenes in the browser.",
  "three.js": "Another 3D library; the game uses it to build scenes, then Babylon draws them.",
  "Ollama": "A program on this PC that runs small AI models locally (free, private).",
  "Gemma": "Google's small open AI model; runs on this PC through Ollama and writes what townsfolk say.",
  "Piper": "A text-to-speech program on this PC that turns NPC lines into spoken voices (904 voices).",
  "Kokoro": "Another free text-to-speech model, said to sound more natural than Piper but slower.",
  "Mule": "Mule Create: a 3D sketching program. You sketch an asset with lines and notes; Claude builds the real model from your sketch.",
  "Mixar": "An AI-assisted version of Blender. Claude uses it to check and render models.",
  "Blender": "The free 3D program. The game's models are built by Blender scripts in tools/blender.",
  "SeptaBee": "The free music and sound workstation on this PC for making the game's sounds.",
  "GLB": "The file format of the game's 3D models (one file holds the shape and its colours).",
  "USD": "Pixar's 3D file format; Mule reads it, so models are converted to it before opening in Mule.",
  "house rule": "A rule the game adds where the SW5e books say nothing; it is always labelled on screen.",
  "seed": "The number a world is generated from. The same seed always makes the same galaxy.",
  "co-op": "Playing together: up to four friends share a campaign.",
  "Tailscale": "A private network between your devices, so friends and your phone reach the game without opening it to the internet.",
  "PWA": "Progressive web app: a website that can be installed like an app on a phone.",
  "tokens": "How AI use is measured. Your Claude Pro plan gives a number of tokens per few hours; long files and long chats use more.",
  "shader": "A small program the graphics chip runs to draw surfaces; compiling them causes the pause when a district first loads.",
  "skeletal animation": "Moving a 3D body with a hidden skeleton of bones, so ready-made animation clips can be played on it. The game does not have this yet.",
  "stat block": "The block of numbers in the books that describes a creature or NPC: hit points, attacks, powers.",
  "SVG": "A flat 2D drawing format for the web.",
};
const GLOSS_RE = new RegExp(`\\b(${Object.keys(GLOSS).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "g");
function gloss(text) {
  const seen = new Set();
  return esc(text).replace(GLOSS_RE, (m) => { if (seen.has(m)) return m; seen.add(m); return `<span class="term" data-tip="${esc(GLOSS[m])}">${m}</span>`; });
}

const STATUS_TIP = {
  solid: "<b>Solid</b>: works, and is tested. Polish rather than rebuild.",
  partial: "<b>Partial</b>: works and is playable, with real gaps listed below.",
  rough: "<b>Rough</b>: exists, but thin, placeholder-like or not checked in a while. Needs real work.",
  missing: "<b>Missing</b>: not built yet.",
};
const badge = (st) => `<span class="badge ${st}" data-tip="${esc(STATUS_TIP[st])}"><span class="dot ${st}"></span>${st}</span>`;

// ---- tooltips (one floating box, follows what the mouse is over)
const tip = $("#tip");
document.addEventListener("mouseover", (e) => {
  const el = e.target.closest("[data-tip]");
  if (!el) { tip.classList.remove("show"); return; }
  tip.innerHTML = el.dataset.tip;
  const r = el.getBoundingClientRect();
  tip.classList.add("show");
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  let y = r.bottom + 8; if (y + h > innerHeight - 8) y = r.top - h - 8;
  tip.style.left = x + "px"; tip.style.top = y + "px";
});
document.addEventListener("scroll", () => tip.classList.remove("show"), true);

function toast(html, ms = 5000) {
  const d = document.createElement("div"); d.className = "toast"; d.innerHTML = html; document.body.append(d);
  setTimeout(() => d.remove(), ms);
}
function modal(title, bodyHtml, actions = "") {
  const m = document.createElement("div"); m.className = "modal";
  m.innerHTML = `<div><header><b>${title}</b><span class="spacer"></span>${actions}<button class="btn small" data-close>Close</button></header><div class="body">${bodyHtml}</div></div>`;
  m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-close]")) m.remove(); });
  document.body.append(m);
  return m;
}

// ---- top bar
function renderPills() {
  const s = S.status;
  const pill = (up, label, t) => `<span class="pill ${up ? "up" : ""}" data-tip="${esc(t)}"><i></i>${label}</span>`;
  $("#pills").innerHTML = [
    pill(s.game, "Game", s.game ? "The game you play is running on port 5000. Workshop → Open the game." : "The game server (port 5000) is not running. Start production with deploy\\windows-start.ps1 -Mode prod, or a preview from the Workshop."),
    pill(s.preview, "Preview", s.preview ? "A preview copy is running on port 5001 (shows code changes after a restart)." : "No preview copy running. Workshop → Start the preview game."),
    pill(s.ollama, "Local AI", s.ollama ? "Ollama is running: NPC dialogue and the free Local chat work." : "Ollama is not running: NPC dialogue and the Local chat will not answer."),
    pill(s.mule, "Mule", s.mule ? "Mule Create is open and its connection for Claude is on." : s.muleInstalled ? "Mule Create is installed but not open. Assets → Open in Mule starts it." : "Mule Create is not installed where expected."),
    `<span class="pill" data-tip="${esc(`Git: branch <b>${s.git?.branch || "?"}</b>. Last saved change: ${s.git?.last || "?"}. ${s.git?.changed || 0} file(s) changed and not yet committed.`)}">⎇ ${esc(s.git?.branch || "…")}${s.git?.changed ? ` · ${s.git.changed} changed` : ""}</span>`,
  ].join("");
}
async function pollStatus() { try { S.status = await api("/api/status"); renderPills(); } catch { /* server gone */ } }

// ---- navigation
function go(view, system) {
  S.view = view; store.set("view", view);
  if (system) { S.system = system; store.set("system", system); }
  for (const b of document.querySelectorAll("#nav button")) b.classList.toggle("on", b.dataset.view === view);
  $("#main").classList.toggle("wide", view !== "systems");
  render();
  updateChatContext();
}
$("#nav").addEventListener("click", (e) => { const b = e.target.closest("button[data-view]"); if (b) go(b.dataset.view); });

const sysById = (id) => S.data.systems.find((s) => s.id === id);
const groupOf = (id) => S.data.groups.find((g) => g.id === id);
const openTodo = (s) => (s.todo || []).filter((t) => !t.done);

function render() {
  const c = $("#content");
  c.scrollTop = 0;
  if (S.view === "home") c.innerHTML = homeView();
  else if (S.view === "systems") { $("#side").innerHTML = sideTree(); c.innerHTML = systemView(sysById(S.system) || S.data.systems[0]); }
  else if (S.view === "todo") c.innerHTML = todoView();
  else if (S.view === "workshop") c.innerHTML = workshopView();
  else if (S.view === "help") c.innerHTML = helpView();
  else if (S.view === "assets") { c.innerHTML = assetsView(); initAssets(); }
}

// ---- Home
function homeView() {
  const sys = S.data.systems;
  const count = (st) => sys.filter((s) => s.status === st).length;
  const decisions = (S.data.todo.decisions?.items || []).filter((t) => !t.done);
  const p1 = sys.flatMap((s) => openTodo(s).filter((t) => t.pri === "P1").map((t) => ({ ...t, s })));
  return `
  <div class="hero">
    <div><h1>Welcome to the SW5e Dev Kit</h1>
      <div class="lead">This is the workbench round your game. Every part of SW5e is listed here in plain words: what it does, how well it works, and what is missing. Hover over anything with a dotted line or a button to see what it means. When you want something explained or changed, press <b>✦ Ask Claude</b>: Claude sees what you are looking at.</div></div>
    <div class="stats">
      <div class="stat" data-tip="${esc(STATUS_TIP.solid)}"><b style="color:var(--solid)">${count("solid")}</b>solid</div>
      <div class="stat" data-tip="${esc(STATUS_TIP.partial)}"><b style="color:var(--partial)">${count("partial")}</b>partial</div>
      <div class="stat" data-tip="${esc(STATUS_TIP.rough)}"><b style="color:var(--rough)">${count("rough")}</b>rough</div>
    </div>
  </div>
  <h2>The game, part by part</h2>
  <div class="groupmap">${S.data.groups.map((g) => `<div class="card"><h3 data-tip="${esc(g.plain)}">${esc(g.name)}</h3><div class="chips">${sys.filter((s) => s.group === g.id).map((s) => `<span class="chip" data-go="${s.id}" data-tip="${esc(`<b>${s.name}</b>: ${s.oneLine}<br>${STATUS_TIP[s.status]}`)}"><span class="dot ${s.status}"></span>${esc(s.name)}</span>`).join("")}</div></div>`).join("")}</div>
  <h2 data-tip="The audit found places where parts were built one at a time and do not yet share work. The split between the shooter mode and the RPG (tabletop) mode is NOT one of them: it is intended, two distinct ways to play. These are the loose ends inside or between the parts, and the fix proposed for each.">Loose ends between the parts</h2>
  <div class="grid g2">${S.data.cohesion.map((c) => `<div class="card problem"><b>${esc(c.title)}</b><p>${gloss(c.plain)}</p><p><b style="color:var(--solid)">Fix:</b> ${gloss(c.fix)}</p><button class="btn small holo" data-ask="${esc(`Plan how to fix this cohesion problem in SW5e: "${c.title}". ${c.plain} Proposed fix: ${c.fix}\nExplain in plain words: what would change for the player, which files, how big the job is (small/medium/large), the risks, and a first small step. Do not change any files yet.`)}" data-tip="Opens the chat with this question ready. You read it and press Send.">Ask Claude to plan this</button></div>`).join("")}</div>
  ${decisions.length ? `<h2 data-tip="Questions only you can answer. Claude will not decide these for you.">Decisions waiting for you</h2><div class="card">${decisions.map((t) => todoRow("decisions", t)).join("")}</div>` : ""}
  <h2>Most important next steps (P1)</h2>
  <div class="card">${p1.map((t) => todoRow(t.s.id, t, t.s.name)).join("") || `<span class="muted">Nothing marked P1.</span>`}</div>`;
}

// ---- Systems
function sideTree() {
  return `<input class="search" id="sysSearch" placeholder="Find a system…" data-tip="Type to filter the list (for example: sound, saber, race).">` + S.data.groups.map((g) => `<div class="tree-group"><div data-tip="${esc(g.plain)}">${esc(g.name)}</div>${S.data.systems.filter((s) => s.group === g.id).map((s) => `<button class="tree-item ${s.id === S.system ? "on" : ""}" data-go="${s.id}" data-name="${esc((s.name + " " + s.oneLine).toLowerCase())}" data-tip="${esc(s.oneLine)}"><span class="dot ${s.status}"></span>${esc(s.name)}<span class="n">${openTodo(s).length || ""}</span></button>`).join("")}</div>`).join("");
}
document.addEventListener("input", (e) => {
  if (e.target.id !== "sysSearch") return;
  const q = e.target.value.toLowerCase();
  for (const b of document.querySelectorAll(".tree-item")) b.style.display = b.dataset.name.includes(q) ? "" : "none";
});
function systemView(s) {
  const g = groupOf(s.group);
  return `
  <div class="row"><span class="muted">${esc(g.name)}</span></div>
  <div class="row" style="margin:4px 0 8px"><h1>${esc(s.name)}</h1>${badge(s.status)}<span class="spacer"></span>
    <button class="btn holo" data-ask="${esc(`Explain the "${s.name}" system of SW5e to me in plain words: how it works today from the player's side, how it connects to the rest of the game, and what you would improve first. Keep it short.`)}" data-tip="Opens the chat with a question about this system ready to send.">✦ Explain this to me</button></div>
  <div class="lead">${gloss(s.oneLine)}</div>
  <h2>In plain words</h2><div class="plain">${gloss(s.plain)}</div>
  <div class="howto" style="margin-top:14px" data-tip="Where to find this in the game, to see it for yourself.">▶ How to try it: ${esc(s.howToTry)}</div>
  <div class="grid g2" style="margin-top:18px">
    <div class="card"><h3 style="margin-top:0">What works</h3><ul class="list ok">${s.works.map((w) => `<li>${gloss(w)}</li>`).join("")}</ul></div>
    <div class="card"><h3 style="margin-top:0">What is missing or weak</h3><ul class="list gap">${s.gaps.map((w) => `<li>${gloss(w)}</li>`).join("") || `<li class="muted">Nothing known.</li>`}</ul></div>
  </div>
  ${s.connects.length ? `<h2 data-tip="How this part works with the others. Red links are seams where the parts do not share work yet: they are loose ends to tie up (the shooter/RPG split itself is intended).">How it connects</h2><div class="chips">${s.connects.map((c) => { const o = sysById(c.to); return `<span class="chip ${c.ok ? "good" : "bad"}" data-go="${c.to}" data-tip="${esc(`${c.ok ? "Works together" : "<b>A seam</b>"}: ${c.how}. Click to open ${o?.name || c.to}.`)}"><span class="${c.ok ? "v" : "x"}">${c.ok ? "✓" : "✕"}</span>${esc(o?.name || c.to)} <span class="muted">· ${esc(c.how)}</span></span>`; }).join("")}</div>` : ""}
  <h2>To-do for this system</h2>
  <div class="card">${(s.todo || []).map((t) => todoRow(s.id, t)).join("") || `<span class="muted">Nothing listed.</span>`}
    <div class="row" style="margin-top:10px"><select id="newPri" data-tip="P1 = do next, P2 = soon, P3 = later."><option>P2</option><option>P1</option><option>P3</option></select>
    <input id="newTodo" placeholder="Add a to-do in your own words…" style="flex:1;padding:7px 10px;border-radius:8px;border:1px solid var(--line);background:var(--panel2)">
    <button class="btn small" data-addtodo="${s.id}" data-tip="Adds the line to TODO.md under this system.">Add</button></div></div>
  <h2 data-tip="Where this part lives in the project. Click a file to read it here (read-only); the folder icon shows it in Explorer.">Files</h2>
  ${s.files.map((f) => fileRow(f)).join("")}
  ${s.tests.length ? `<h3>Tests</h3>${s.tests.map((f) => fileRow(f)).join("")}` : ""}
  <div class="row" style="margin-top:14px">
    ${s.notes && /[/]|.md$|.ts$/.test(s.notes) ? `<button class="btn small" data-file="${esc(s.notes)}" data-tip="Opens the guide or notes file for this system.">Read the notes</button>` : s.notes ? `<button class="btn small" data-notes="${esc(s.notes.split(";")[0].trim())}" data-tip="Shows the old design notes for this system (from Archive/REVIVAL_NOTES.md), where the decisions and house rules were written down.">Read the design notes</button>` : ""}
    ${testArea(s) ? `<button class="btn small" data-run="tests" data-arg="${testArea(s)}" data-tip="Runs this system's area of the automatic tests and shows the result in the Workshop.">Run its tests</button>` : ""}
  </div>`;
}
const testArea = (s) => { const t = s.tests.find((x) => /^tests\/[a-z]+\//.test(x)); return t ? t.split("/")[1] : null; };
const fileRow = (f) => `<div class="file"><code data-file="${esc(f)}" data-tip="Click to read this file here.">${esc(f)}</code><button class="btn small" data-reveal="${esc(f)}" data-tip="Show it in Windows Explorer.">📁</button></div>`;
function todoRow(sys, t, label) {
  return `<label class="todo ${t.done ? "done" : ""}"><input type="checkbox" ${t.done ? "checked" : ""} data-todo="${esc(sys)}" data-text="${esc(t.text)}"><span class="t"><span class="pri ${t.pri}" data-tip="${t.pri === "P1" ? "Do next" : t.pri === "P2" ? "Soon" : "Later"}">${t.pri}</span>${label ? `<span class="muted">${esc(label)} · </span>` : ""}${gloss(t.text)}</span>${t.done ? "" : `<button class="btn small act" data-ask="${esc(`Help me with this SW5e to-do (${label || sys}): "${t.text}". First explain in plain words what it involves, what you would change and how big it is. Do not change files until I switch to Build mode and say go.`)}" data-tip="Ask Claude about this item.">Ask</button>`}</label>`;
}

// ---- To-do (whole list)
function todoView() {
  const groups = Object.entries(S.data.todo);
  const name = (id) => sysById(id)?.name || S.data.todo[id]?.title || id;
  const filter = store.get("todoFilter", "open");
  return `<div class="row"><h1>To-do</h1><span class="spacer"></span>
    <div class="seg" id="todoFilter"><button data-f="open" class="${filter === "open" ? "on" : ""}">Open</button><button data-f="P1" class="${filter === "P1" ? "on" : ""}">P1 only</button><button data-f="all" class="${filter === "all" ? "on" : ""}">All</button></div></div>
  <div class="lead">The whole game's to-do list, from the file <code>TODO.md</code> (Claude keeps it up to date too). Ticking a box saves it. <b>P1</b> = next, <b>P2</b> = soon, <b>P3</b> = later.</div>
  ${groups.map(([id, g]) => { const items = g.items.filter((t) => filter === "all" || (!t.done && (filter === "open" || t.pri === "P1"))); return items.length ? `<h2>${esc(name(id))}${sysById(id) ? ` <span class="chip" data-go="${id}" style="font-size:12px" data-tip="Open this system's page.">open →</span>` : ""}</h2><div class="card">${items.map((t) => todoRow(id, t)).join("")}</div>` : ""; }).join("")}`;
}
document.addEventListener("click", (e) => { const b = e.target.closest("#todoFilter button"); if (b) { store.set("todoFilter", b.dataset.f); render(); } });

// ---- Workshop
const TEST_AREAS = ["characters", "combat", "dice", "games", "interiors", "items", "server", "ships", "world"];
function workshopView() {
  const s = S.status;
  const task = (title, text, btn) => `<div class="card task"><div><b>${title}</b><p>${text}</p></div><div class="row">${btn}</div></div>`;
  return `<h1>Workshop</h1><div class="lead">The buttons that check and run the game. Output appears in the box at the bottom. Nothing here changes your game's code.</div>
  <h2>Play</h2><div class="grid g2">
  ${task("Open the game", `Opens the game you play (port 5000) in your browser. ${s.game ? "It is running." : "<b>It is not running right now.</b>"}`, `<button class="btn gold" data-open="http://127.0.0.1:5000/" ${s.game ? "" : "disabled"}>Open game</button>`)}
  ${task("Preview your latest changes", `Starts a <span class="term" data-tip="A copy of the game running straight from the code, so changes show after a restart. It uses the same database as the game.">preview copy</span> on port 5001 from the current code. Restart it after Claude changes server code. ${s.preview ? "Running." : ""}`, s.previewOurs ? `<button class="btn" data-open="http://127.0.0.1:5001/">Open preview</button><button class="btn" data-run="preview-stop">Stop</button>` : `<button class="btn" data-run="preview-start" ${s.preview ? "disabled" : ""}>Start preview</button>${s.preview ? `<button class="btn" data-open="http://127.0.0.1:5001/">Open</button>` : ""}`)}
  ${task("Rebuild and restart the game", "Builds the game from the current code and starts it again on port 5000 (about 2.5 minutes; the game is down meanwhile). Claude can do this too, after its checks pass.", `<button class="btn" data-run="game-restart" data-confirm="This stops the game you play, rebuilds it and starts it again (about 2.5 minutes). Go on?">Restart game</button><button class="btn" data-run="game-stop" data-confirm="This stops the game you play and anything else on ports 5000-5002. Go on?">Stop game</button>`)}
  ${task("Build the test copy", "Builds a separate test copy with its own database (port 5002) and the test menu. Takes a few minutes; it stops any preview first.", `<button class="btn" data-run="test-copy" data-confirm="This builds and starts the test copy (a few minutes) and stops anything on ports 5000-5002, including the game you play. Go on?">Build test copy</button>`)}
  </div>
  <h2>Check</h2><div class="grid g2">
  ${task(`Check for mistakes`, `Runs the <span class="term" data-tip="${esc(GLOSS.tsc)}">type check</span> over the whole project (about a minute). The rule: it must find nothing.`, `<button class="btn gold" data-run="typecheck">Check</button>`)}
  ${task("Run one area's tests", "Runs the automatic tests for one area of the game (a minute or two each).", `<select id="testArea">${TEST_AREAS.map((a) => `<option>${a}</option>`).join("")}</select><button class="btn" data-run="tests" data-arg-from="testArea">Run</button>`)}
  ${task("Run all tests", "All ~700 tests. Takes about 17 minutes; the PC will be busy.", `<button class="btn" data-run="tests" data-confirm="All tests take about 17 minutes and keep the PC busy. Start?">Run all</button>`)}
  ${task("Rebuild the AI index", "Rewrites AI_INDEX.md, the short map Claude reads first, from the system list and the to-do file. Do it after big changes; it keeps Claude fast and saves tokens.", `<button class="btn" data-run="index">Rebuild</button>`)}
  </div>
  <h2>Tools</h2><div class="grid g2">
  ${task("Mule Create", "The 3D sketching program: sketch an asset, export a Sketch Brief, and Claude builds it.", `<button class="btn" data-app="mule">Open Mule</button>`)}
  ${task("SeptaBee", "The music and sound workstation, for the game's sounds (the weakest part of the game today).", `<button class="btn" data-app="septabee">Open SeptaBee</button>`)}
  ${task("The project folder", `The game's files in Windows Explorer: <code>${esc(s.root || "")}</code>`, `<button class="btn" data-reveal=".">Open folder</button>`)}
  ${task("Sign in to Claude", "The chat uses Claude Code with your Pro subscription. If the chat says it is not signed in, press this: a window opens; type <b>/login</b> and follow the browser. You only do this once.", `<button class="btn" data-app="claude-login">Sign in</button>`)}
  ${task("Close the Dev Kit", "Stops the Dev Kit's background server (and a preview it started). Closing the window does the same.", `<button class="btn" id="quitKit">Quit</button>`)}
  </div>
  <h2>Output</h2><div class="row" id="jobTabs"></div><div class="log" id="log">Nothing run yet.</div>`;
}
let followed = null;
function follow(id, title) {
  if (followed) followed.close();
  if (S.view !== "workshop") go("workshop");
  const log = $("#log"); log.textContent = "";
  const es = new EventSource(`/api/jobs/${id}/events?t=${TOKEN}`);
  followed = es;
  es.addEventListener("line", (e) => { const el = $("#log"); if (!el) return; el.textContent += JSON.parse(e.data) + "\n"; el.scrollTop = el.scrollHeight; });
  es.addEventListener("done", (e) => { es.close(); pollStatus(); const ok = String(e.data) === "0"; toast(`${esc(title || "Task")} ${ok ? "finished with no problems ✓" : "finished with problems: see the Output box."}`); if (title && /index/i.test(title)) reload(); });
}
async function runTask(task, arg, title) {
  const r = await api("/api/run", { task, arg });
  follow(r.id, title || task);
  setTimeout(pollStatus, 1500);
}

// ---- Help
function helpView() {
  return `<h1>Help</h1>
  <div class="lead">The Dev Kit is a map and a remote control for the game's project. It never changes the game by itself: changes happen only when you ask Claude in <b>Build</b> mode, or when you tick a to-do.</div>
  <h2>How to work with it</h2><div class="steps card">
    <div><b>Pick a part of the game</b> in Systems (or click one on Home). Read what works and what is missing.</div>
    <div><b>Ask Claude</b> about it (the ✦ button). Start in <b>Explain</b> mode: Claude reads the code and answers in plain words.</div>
    <div>When you agree on a change, switch to <b>Build</b> mode and say “go”. Claude edits the files and checks them.</div>
    <div><b>Workshop → Check for mistakes</b>, then <b>Start preview</b> and look at it in the game.</div>
    <div>Happy? Ask Claude to <b>commit</b> (save) the change. Not happy? Ask Claude to undo it: nothing is lost.</div>
  </div>
  <h2>Saving tokens on your Pro plan</h2><div class="card"><ul class="list">
    <li>Use <b>Sonnet</b> for most questions; <b>Opus</b> for big design decisions; <b>Local (free)</b> for simple “what does this mean” questions.</li>
    <li>Press <b>New</b> in the chat when you change topic: a long conversation re-sends everything each time.</li>
    <li>Ask about one system at a time; Claude reads the short AI index first and only the files it needs.</li>
    <li>Big jobs (a whole new feature) are better done in a Claude Code session, where you can watch and steer.</li></ul></div>
  <h2>Words</h2><div class="grid g3">${Object.entries(GLOSS).map(([k, v]) => `<div class="card"><b style="color:var(--gold2)">${esc(k)}</b><div class="muted" style="margin-top:6px;line-height:1.5">${esc(v)}</div></div>`).join("")}</div>`;
}

// ---- Assets and the 3D viewer
function assetsView() {
  return `<div class="row" style="margin-bottom:12px"><h1>Assets</h1><span class="muted" id="assetCount"></span><span class="spacer"></span>
    <input id="assetSearch" placeholder="Find a model… (blaster, droid, saber)" style="width:320px;padding:8px 10px;border-radius:9px;border:1px solid var(--line);background:var(--panel)" data-tip="Type part of a name to filter the list."></div>
  <div class="assets"><div class="assetlist" id="assetList">Loading…</div>
  <div class="viewer"><div id="view3d" style="position:relative;min-height:0"><div class="empty" id="viewEmpty">Pick a model on the left to see it in 3D.<br><span class="muted">Drag to turn it, scroll to zoom, right-drag to move.</span></div><div class="info" id="viewInfo" hidden></div></div>
    <div class="bar" id="viewBar" hidden>
      <b id="viewName"></b><select id="partSel" hidden data-tip="This file is a kit: many pieces in one file. Pick one piece to look at it on its own."></select>
      <span class="spacer"></span>
      <label class="row" style="gap:6px" data-tip="Buildings, rooms and doors are made in the game's map units (1 unit = 1.41 m). Tick this so Mule shows them at their real size in metres. Leave it off for weapons, items, ships and droids."><input type="checkbox" id="unitsBox"> map units</label>
      <button class="btn gold" id="muleBtn" data-tip="Converts this model for Mule Create (with Blender, about 10-30 seconds), opens Mule, and puts the file's path on your clipboard so you can import it and sketch over it.">Open in Mule</button>
      <button class="btn small" id="assetReveal" data-tip="Show the model file in Windows Explorer.">📁</button>
      <button class="btn small holo" id="assetAsk" data-tip="Ask Claude about this model: where it is used, how it is built, how to improve it.">✦ Ask</button>
    </div></div></div>`;
}
async function initAssets() {
  if (!S.assets) S.assets = await api("/api/assets");
  const draw = (q = "") => {
    const list = S.assets.filter((a) => !q || a.path.toLowerCase().includes(q));
    $("#assetCount").textContent = `${list.length} of ${S.assets.length} models`;
    let html = "", folder = null;
    for (const a of list) {
      if (a.folder !== folder) { folder = a.folder; html += `<div class="folder">${esc(folder || "(top)")}</div>`; }
      html += `<button data-asset="${esc(a.path)}" class="${a.path === S.asset ? "on" : ""}" data-tip="${esc(`${a.path} · ${a.kb} KB`)}">${esc(a.name)}</button>`;
    }
    $("#assetList").innerHTML = html || `<div class="muted" style="padding:14px">No model matches.</div>`;
  };
  draw();
  $("#assetSearch").addEventListener("input", (e) => draw(e.target.value.toLowerCase()));
  if (S.asset) showAsset(S.asset);
}
let V = null; // the viewer
async function viewer() {
  if (V) { const host = $("#view3d"); if (!host.contains(V.renderer.domElement)) { host.prepend(V.renderer.domElement); V.ro.observe(host); } V.resize(); return V; }
  const THREE = await import("three");
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const { OrbitControls } = await import("three/addons/controls/OrbitControls.js");
  let decoder = null;
  try { decoder = (await import("three/addons/libs/meshopt_decoder.module.js")).MeshoptDecoder; } catch { /* plain files */ }
  const host = $("#view3d");
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2018, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 5, 4); scene.add(sun);
  const back = new THREE.DirectionalLight(0x88ccff, 0.8); back.position.set(-4, 2, -3); scene.add(back);
  const grid = new THREE.GridHelper(10, 20, 0x35507a, 0x1c2840); scene.add(grid);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 2000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener("change", draw);
  const loader = new GLTFLoader(); if (decoder) loader.setMeshoptDecoder(decoder);
  const resize = () => { const r = $("#view3d")?.getBoundingClientRect(); if (!r || !r.width) return; renderer.setSize(r.width, r.height, false); renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%"; camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); draw(); };
  const ro = new ResizeObserver(resize); ro.observe(host);
  const PALETTE = [0x9aa4b5, 0x6f7f99, 0xc8b48a, 0x8a6d55, 0x5b6b5a, 0xb07a5a, 0x7d8fb0, 0xd0d4dc].map((c) => new THREE.Color(c));
  // the game's models carry no materials: colour them from their _REGION and _AO attributes as the game does, roughly
  const finish = (root) => {
    let tris = 0;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      if (!g.attributes.normal) g.computeVertexNormals(); // the kits ship without normals: the game makes them at load
      const reg = g.attributes._region, ao = g.attributes._ao, n = g.attributes.position.count;
      if (!g.attributes.color && (reg || ao)) {
        const col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { const c = PALETTE[reg ? Math.abs(Math.round(reg.getX(i) * (reg.normalized ? 255 : 1))) % PALETTE.length : 0]; const a = ao ? 0.35 + 0.65 * Math.min(1, ao.getX(i) * (ao.normalized ? 1 : 1)) : 1; col[i * 3] = c.r * a; col[i * 3 + 1] = c.g * a; col[i * 3 + 2] = c.b * a; }
        g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      }
      o.material = new THREE.MeshStandardMaterial({ color: g.attributes.color ? 0xffffff : 0xa9b3c6, vertexColors: !!g.attributes.color, roughness: 0.6, metalness: 0.15, side: THREE.DoubleSide });
    });
    return Math.round(tris);
  };
  const frame = (obj) => {
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z) || 1;
    controls.target.copy(center);
    camera.position.copy(center).add(new THREE.Vector3(r * 1.1, r * 0.7, r * 1.4));
    camera.near = r / 200; camera.far = r * 100; camera.updateProjectionMatrix();
    grid.scale.setScalar(Math.max(0.1, r / 5)); grid.position.y = box.min.y;
    controls.update(); draw();
    return size;
  };
  V = { ro, THREE, renderer, scene, camera, controls, loader, draw, resize, finish, frame, current: null };
  resize();
  return V;
}
async function showAsset(rel) {
  S.asset = rel; store.set("asset", rel);
  for (const b of document.querySelectorAll("[data-asset]")) b.classList.toggle("on", b.dataset.asset === rel);
  const v = await viewer();
  $("#viewEmpty").hidden = true; $("#viewBar").hidden = false; $("#viewName").textContent = rel.split("/").pop();
  $("#unitsBox").checked = /architecture|modular/i.test(rel);
  const info = $("#viewInfo"); info.hidden = false; info.textContent = "Loading…";
  if (v.current) { v.scene.remove(v.current); v.current = null; }
  try {
    const gltf = await v.loader.loadAsync("/model/" + rel.split("/").map(encodeURIComponent).join("/"));
    const root = gltf.scene; const tris = v.finish(root); v.scene.add(root); v.current = root;
    const size = v.frame(root);
    // a kit: many pieces at their own origins; let the user pick one
    const parts = root.children.length > 1 && root.children.length < 2000 ? root.children : (root.children[0]?.children.length > 1 ? root.children[0].children : []);
    const sel = $("#partSel");
    if (parts.length > 1) {
      sel.hidden = false;
      sel.innerHTML = `<option value="-1">All ${parts.length} pieces</option>` + parts.map((p, i) => `<option value="${i}">${esc(p.name || "piece " + i)}</option>`).join("");
      sel.onchange = () => { const i = Number(sel.value); parts.forEach((p, j) => (p.visible = i < 0 || i === j)); v.frame(i < 0 ? root : parts[i]); };
    } else sel.hidden = true;
    info.textContent = `${tris.toLocaleString()} triangles · ${size ? `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} (file units)` : ""}`;
  } catch (e) { info.textContent = "Could not show this model: " + e.message; }
}

// ---- chat
const thread = () => (S.view === "systems" ? S.system : S.view === "assets" ? "assets" : "general");
function updateChatContext() {
  const s = S.view === "systems" ? sysById(S.system) : null;
  $("#chatCtx").textContent = s ? `about ${s.name}` : S.view === "assets" ? "about 3D assets" : "general";
  if (document.body.classList.contains("chat-open")) loadHistory();
}
function md(text) {
  const blocks = String(text).split(/```/);
  return blocks.map((b, i) => {
    if (i % 2) return `<pre><code>${esc(b.replace(/^[a-z]*\n/, ""))}</code></pre>`;
    return esc(b).split(/\n{2,}/).map((para) => {
      let p = para.replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');
      if (/^#{1,4} /.test(p)) return `<h4>${p.replace(/^#+ /, "")}</h4>`;
      const lines = p.split("\n");
      if (lines.every((l) => /^\s*([-*]|\d+\.)\s/.test(l))) { const ol = /^\s*\d+\./.test(lines[0]); return `<${ol ? "ol" : "ul"}>${lines.map((l) => `<li>${l.replace(/^\s*([-*]|\d+\.)\s/, "")}</li>`).join("")}</${ol ? "ol" : "ul"}>`; }
      return `<p>${p.replace(/\n/g, "<br>")}</p>`;
    }).join("");
  }).join("");
}
function addMsg(role, text, tools = []) {
  const d = document.createElement("div"); d.className = `msg ${role}`;
  d.innerHTML = (tools.length ? tools.map((t) => `<div class="toolnote">${esc(t)}</div>`).join("") : "") + (role === "user" ? esc(text).replace(/\n/g, "<br>") : md(text));
  $("#msgs").append(d); $("#msgs").scrollTop = 1e9;
  return d;
}
async function loadHistory() {
  const h = await api(`/api/chat/history?thread=${encodeURIComponent(thread())}`);
  $("#msgs").innerHTML = "";
  if (!h.messages?.length) $("#msgs").innerHTML = `<div class="muted" style="line-height:1.6">Ask anything about ${esc($("#chatCtx").textContent.replace("about ", "") || "the game")}. For example:<br>• “Explain this in plain words.”<br>• “What is still loose or unfinished here?”<br>• “What would make this feel more like Star Wars?”<br><br>Claude remembers this conversation until you press <b>New</b>.</div>`;
  for (const m of h.messages || []) addMsg(m.role, m.text, m.tools || []);
}
function setSeg() { for (const b of document.querySelectorAll("#modeSeg button")) b.classList.toggle("on", b.dataset.mode === S.mode); $("#engineSel").value = S.engine; $("#modelSel").value = S.model; $("#modelSel").disabled = S.engine === "local"; $("#effortSel").value = S.effort; $("#effortSel").disabled = S.engine === "local" || S.model === "haiku"; $("#modeSeg").style.opacity = S.engine === "local" ? 0.4 : 1; }
$("#modeSeg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; S.mode = b.dataset.mode; store.set("mode", S.mode); setSeg(); if (S.mode === "build") toast("Build mode: Claude may now change the game's files when you ask it to. It will not commit (save to git) unless you ask."); });
$("#engineSel").addEventListener("change", (e) => { S.engine = e.target.value; store.set("engine", S.engine); setSeg(); });
$("#modelSel").addEventListener("change", (e) => { S.model = e.target.value; store.set("model", S.model); setSeg(); });
$("#effortSel").addEventListener("change", (e) => { S.effort = e.target.value; store.set("effort", S.effort); });
function openChat(prefill) {
  document.body.classList.add("chat-open"); store.set("chat", true);
  updateChatContext();
  if (prefill) { $("#chatIn").value = prefill; $("#chatIn").focus(); }
}
$("#chatToggle").addEventListener("click", () => { if (document.body.classList.toggle("chat-open")) { store.set("chat", true); updateChatContext(); } else store.set("chat", false); });
$("#chatNew").addEventListener("click", async () => { await api("/api/chat/new", { thread: thread() }); loadHistory(); });
$("#chatStop").addEventListener("click", () => api("/api/chat/stop", {}));
let sending = false;
async function send() {
  const message = $("#chatIn").value.trim();
  if (!message || sending) return;
  if (!$("#msgs").querySelector(".msg")) $("#msgs").innerHTML = "";
  sending = true; $("#chatSend").disabled = true; $("#chatIn").value = "";
  addMsg("user", message);
  const out = addMsg("assistant", "");
  let text = "";
  const tools = [];
  $("#typing").textContent = S.engine === "local" ? "The local model is thinking…" : "Claude is thinking…";
  try {
    const r = await fetch("/api/chat", { method: "POST", headers: { "X-DevKit-Token": TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ thread: thread(), message, mode: S.mode, model: S.model, effort: S.effort, engine: S.engine, system: S.view === "systems" ? S.system : null }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
    const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, k); buf = buf.slice(k + 2);
        const ev = (block.match(/^event: (.*)$/m) || [])[1], data = JSON.parse((block.match(/^data: (.*)$/m) || [])[1] || "null");
        if (ev === "text") { text += data; $("#typing").textContent = "Writing…"; }
        if (ev === "tool") { tools.push(data); $("#typing").textContent = data + "…"; }
        if (ev === "error") text += `\n\n**Problem:** ${data}`;
        if (ev === "result" && data?.error) text += `\n\n**Problem:** ${data.error}` + (/authenticat|login|OAuth/i.test(data.error) ? "\n\nClaude Code on this PC needs you to sign in once. Press **Sign in to Claude** in the Workshop (or open PowerShell, type `claude`, then `/login`). Meanwhile the **Local (free)** model still works." : "");
        out.innerHTML = tools.map((t) => `<div class="toolnote">${esc(t)}</div>`).join("") + md(text || "…");
        $("#msgs").scrollTop = 1e9;
      }
    }
  } catch (e) { out.innerHTML = md(`**Could not reach ${S.engine === "local" ? "the local model" : "Claude"}:** ${e.message}`); }
  sending = false; $("#chatSend").disabled = false; $("#typing").textContent = "";
  if (S.mode === "build") { pollStatus(); reload(); }
}
$("#chatSend").addEventListener("click", send);
$("#chatIn").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });

// ---- clicks anywhere
document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-go],[data-ask],[data-file],[data-reveal],[data-notes],[data-run],[data-open],[data-app],[data-asset],[data-addtodo],#muleBtn,#assetReveal,#assetAsk,#quitKit");
  if (!t) return;
  if (t.dataset.go) return go("systems", t.dataset.go);
  if (t.dataset.ask) return openChat(t.dataset.ask);
  if (t.dataset.asset) return showAsset(t.dataset.asset);
  if (t.dataset.file) {
    const f = await api(`/api/file?path=${encodeURIComponent(t.dataset.file)}`);
    if (!f.text) return toast("That file cannot be shown here (it may be a folder or a pattern).");
    return modal(esc(f.path) + ` <span class="muted">· ${f.lines.toLocaleString()} lines${f.cut ? " (first part)" : ""}</span>`, `<div class="code">${f.text.split("\n").map((l) => `<div>${esc(l) || " "}</div>`).join("")}</div>`, `<button class="btn small holo" data-ask="${esc(`Explain the file ${f.path} to me in plain words: what it is for, its main parts, and which other parts of the game use it.`)}">✦ Explain this file</button>`);
  }
  if (t.dataset.reveal) return api("/api/open", { path: t.dataset.reveal });
  if (t.dataset.notes) {
    const n = await api(`/api/notes?heading=${encodeURIComponent(t.dataset.notes)}`);
    return modal(`Design notes: ${esc(t.dataset.notes)}`, `<div class="notes">${n.text ? gloss(n.text) : "No section with that heading was found in Archive/REVIVAL_NOTES.md."}</div>`);
  }
  if (t.dataset.run) {
    if (t.dataset.confirm && !confirm(t.dataset.confirm)) return;
    const arg = t.dataset.argFrom ? $("#" + t.dataset.argFrom).value : t.dataset.arg;
    return runTask(t.dataset.run, arg, t.textContent.trim());
  }
  if (t.dataset.open) return api("/api/open", { url: t.dataset.open });
  if (t.dataset.app) { const r = await api("/api/open-app", { app: t.dataset.app }); return toast(r.ok ? "Starting… it can take a few seconds to appear." : r.message); }
  if (t.dataset.addtodo) { const text = $("#newTodo").value.trim(); if (!text) return; await api("/api/todo/add", { system: t.dataset.addtodo, pri: $("#newPri").value, text }); return reload(); }
  if (t.id === "assetReveal") return api("/api/open", { path: "client/public/" + S.asset });
  if (t.id === "assetAsk") return openChat(`Tell me about the 3D model client/public/${S.asset}: what it is in the game, where it is used, how it was built (which tools/blender script) and how it could look better. Plain words please.`);
  if (t.id === "quitKit") { if (confirm("Close the Dev Kit?")) { await api("/api/quit", {}); document.body.innerHTML = `<div style="padding:40px;font-size:16px">The Dev Kit has stopped. You can close this window.</div>`; } return; }
  if (t.id === "muleBtn") {
    t.disabled = true; t.textContent = "Converting…";
    try {
      const r = await api("/api/mule/open", { path: S.asset, units: $("#unitsBox").checked });
      if (!r.ok) modal("Open in Mule", `<div class="notes">${esc(r.message)}${r.detail ? `\n\n${esc(r.detail)}` : ""}</div>`);
      else modal("Open in Mule: two more steps", `<div class="notes"><div class="steps">
        <div>${r.started ? "Mule Create is starting (it takes a few seconds)." : "Mule Create is already open: switch to its window."}</div>
        <div>In Mule press <b>Ctrl+I</b> (File → Import geometry…).</div>
        <div>Paste with <b>Ctrl+V</b> in the file name box and press Enter. The path is already on your clipboard:<br><code>${esc(r.usd)}</code></div>
        ${r.scale ? `<div>Optional: import <code>${esc(r.scale)}</code> too: a 1.7 m person, a door and a storey, to sketch at the right size.</div>` : ""}
        </div>When your sketch is ready, press <b>Ctrl+E</b> in Mule (recipe “SW5e game asset”) and paste the sentence Mule gives you into a Claude Code session: Claude builds the model from your sketch.</div>`);
    } catch (err) { toast("Could not open Mule: " + esc(err.message)); }
    t.disabled = false; t.textContent = "Open in Mule";
  }
});
document.addEventListener("change", async (e) => {
  const c = e.target.closest("[data-todo]");
  if (!c) return;
  await api("/api/todo/toggle", { system: c.dataset.todo, text: c.dataset.text, done: c.checked });
  c.closest(".todo").classList.toggle("done", c.checked);
  reload(true);
});

async function reload(quiet) {
  S.data = await api("/api/systems");
  if (!quiet) render();
}
(async function start() {
  await reload(true);
  setSeg();
  if (store.get("chat", false)) document.body.classList.add("chat-open");
  go(S.view);
  pollStatus();
  setInterval(pollStatus, 6000);
})();
