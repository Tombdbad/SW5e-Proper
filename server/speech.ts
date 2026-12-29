// Voices for the spoken replies (2026-10-30; the user: "can the model generate audio speech responses (relegating text to optional
// subtitles)"). Gemma 4 E2B takes audio in (speech recognition) but gives only text out, so the words it writes are spoken by a speech
// engine on this machine, and the page gives each speaker a voice of their own (client/src/lib/voice.ts: the voice picked, its pitch, its
// timbre and the effects over it, droids, helmets and comms).
//   GET  /api/speech/status   { engine, voices, speakers? }  which engine speaks, and with what voices
//   POST /api/speech          { text, voice: { name, rate, pitch, energy? } } -> audio/wav (one sentence or a short run of them; energy:
//                             calm, normal or excited, how lively Piper speaks it, see PIPER_ENERGY)
//
// Engines, in order:
//  - Piper (a small neural speech engine, one program and a voice model; found by findPiper: PIPER_EXE and PIPER_MODEL, or a folder beside
//    the project with "piper" in its name, with a model such as en_US-libritts_r-medium.onnx, whose 904 speakers give every character a
//    voice of their own). A voice is
//    "piper:<speaker>"; rate is the length scale's inverse; pitch is the page's to change (playback).
//  - Windows' own voices (OneCore: George, Hazel and Susan on this PC), driven by one PowerShell process kept running for speed (about
//    80 ms a sentence once warm). SSML rate and pitch.
//  - none: the page falls back on the browser's own speech (no effects can be laid over it).
// Every rendered line is kept on disk (.cache/speech), by engine, voice and words: the same line in the same voice is not made twice.
import type { Express, Request, Response } from "express";
import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import { createHash } from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

const CACHE = path.resolve(process.cwd(), ".cache", "speech");
const MAX_TEXT = 600;

// Where Piper is: PIPER_EXE and PIPER_MODEL when set, else PIPER_DIR, else any folder beside this project (or in tools/piper) whose name
// has "piper" in it (the user keeps it at ../rhasspy-piper-*): the first piper.exe and the first voice model (.onnx with its .onnx.json)
// found there, three levels down. The project's own test voice (etc/test_voice.onnx, 16 kHz and rough) is not used unless PIPER_MODEL
// names it. `note` says what is missing, for /api/speech/status.
export type PiperFound = { exe: string; model: string; note: string };
export function findPiper(env: Record<string, string | undefined> = process.env, cwd = process.cwd()): PiperFound {
  const roots = [env.PIPER_DIR, path.join(cwd, "tools", "piper"), ...(() => { try { return fs.readdirSync(path.dirname(cwd)).filter((n) => /piper/i.test(n)).map((n) => path.join(path.dirname(cwd), n)); } catch { return []; } })()].filter((r): r is string => !!r && fs.existsSync(r));
  const walk = (dir: string, depth: number, hit: (f: string) => boolean): string => {
    let names: string[] = [];
    try { names = fs.readdirSync(dir); } catch { return ""; }
    for (const n of names) if (hit(n)) { try { if (fs.statSync(path.join(dir, n)).isFile()) return path.join(dir, n); } catch { /* gone */ } }
    if (depth > 0) for (const n of names) {
      if (n === "node_modules" || n.startsWith(".")) continue;
      const p = path.join(dir, n);
      try { if (fs.statSync(p).isDirectory()) { const f = walk(p, depth - 1, hit); if (f) return f; } } catch { /* unreadable */ }
    }
    return "";
  };
  const find = (hit: (f: string) => boolean) => roots.map((r) => walk(r, 3, hit)).find(Boolean) ?? "";
  const exe = env.PIPER_EXE && fs.existsSync(env.PIPER_EXE) ? env.PIPER_EXE : find((n) => (process.platform === "win32" ? /^piper.exe$/i : /^piper$/).test(n));
  const model = env.PIPER_MODEL && fs.existsSync(env.PIPER_MODEL) ? env.PIPER_MODEL : find((n) => /.onnx$/i.test(n) && !/test_voice/i.test(n));
  const note = !roots.length && !env.PIPER_EXE ? "No Piper folder found (PIPER_DIR, or a folder beside the project with piper in its name)."
    : !exe ? "Piper's folder has no piper.exe (it holds the source: download a release build, or build it)."
    : !model ? "No voice model (.onnx and .onnx.json, e.g. en_US-libritts_r-medium) in Piper's folder."
    : !fs.existsSync(`${model}.json`) ? "The voice model has no .onnx.json beside it." : "";
  return { exe: note ? "" : exe, model: note ? "" : model, note };
}
let piperAt: { at: number; found: PiperFound } | null = null;
const piper = () => (piperAt && Date.now() - piperAt.at < 10000 ? piperAt : (piperAt = { at: Date.now(), found: findPiper() })).found;
const piperReady = () => !!piper().exe;
// How many speakers the Piper model has (its .onnx.json says)
function piperSpeakers(): number {
  try {
    return Number(JSON.parse(fs.readFileSync(`${piper().model}.json`, "utf8")).num_speakers) || 1;
  } catch {
    return 1;
  }
}

// ---- Windows voices: one PowerShell process, fed a line per request (id, voice, SSML in base64, the file to write), answering a line ----
const WORKER = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + "`" + String.raw`1' })[0]
function Await($op, [type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
$voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$syn = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
[Console]::Out.WriteLine('voices' + [char]9 + (($voices | ForEach-Object { $_.DisplayName -replace '^Microsoft ', '' }) -join ','))
[Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $p = $line.Split([char]9)
  try {
    $v = $voices | Where-Object { $_.DisplayName -eq ('Microsoft ' + $p[1]) } | Select-Object -First 1
    if ($v) { $syn.Voice = $v }
    $ssml = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p[2]))
    $stream = Await ($syn.SynthesizeSsmlToStreamAsync($ssml)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
    $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
    $n = [uint32]$stream.Size
    $null = Await ($reader.LoadAsync($n)) ([uint32])
    $bytes = New-Object byte[] $n
    $reader.ReadBytes($bytes)
    [IO.File]::WriteAllBytes($p[3], $bytes)
    [Console]::Out.WriteLine('ok' + [char]9 + $p[0])
  } catch {
    [Console]::Out.WriteLine('err' + [char]9 + $p[0] + [char]9 + ($_.Exception.Message -replace '\s+', ' '))
  }
  [Console]::Out.Flush()
}
`;

let worker: ChildProcessWithoutNullStreams | null = null;
let windowsVoices: string[] = [];
let starting: Promise<boolean> | null = null;
const waiting = new Map<string, (error?: string) => void>();
let seq = 0;

function startWorker(): Promise<boolean> {
  if (process.platform !== "win32") return Promise.resolve(false);
  if (worker && windowsVoices.length) return Promise.resolve(true);
  if (starting) return starting;
  const job = new Promise<boolean>((resolve) => {
    try {
      const file = path.join(os.tmpdir(), "sw5e-speech-worker.ps1");
      fs.writeFileSync(file, WORKER, "utf8");
      const ps = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file], { windowsHide: true });
      worker = ps;
      let pending = "";
      const timer = setTimeout(() => resolve(false), 20000);
      ps.stdout.setEncoding("utf8");
      ps.stdout.on("data", (chunk: string) => {
        pending += chunk;
        let nl: number;
        while ((nl = pending.indexOf("\n")) >= 0) {
          const row = pending.slice(0, nl).replace(/\r$/, "");
          pending = pending.slice(nl + 1);
          const [kind, id, msg] = row.split("\t");
          if (kind === "voices") {
            windowsVoices = (id ?? "").split(",").filter(Boolean);
            clearTimeout(timer);
            resolve(windowsVoices.length > 0);
          } else if (kind === "ok" || kind === "err") {
            waiting.get(id)?.(kind === "err" ? msg || "speech failed" : undefined);
            waiting.delete(id);
          }
        }
      });
      ps.on("exit", () => {
        worker = null;
        windowsVoices = [];
        starting = null;
        for (const done of waiting.values()) done("the speech process stopped");
        waiting.clear();
        resolve(false);
      });
      ps.on("error", () => resolve(false));
    } catch {
      resolve(false);
    }
  }).then((ok) => {
    if (!ok) starting = null;
    return ok;
  });
  starting = job;
  return job;
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const within = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d);

async function speakWindows(text: string, name: string, rate: number, pitch: number, out: string): Promise<void> {
  if (!(await startWorker()) || !worker) throw new Error("no Windows voices");
  const voice = windowsVoices.includes(name) ? name : windowsVoices[0];
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-GB"><prosody rate="${rate.toFixed(2)}" pitch="${pitch >= 0 ? "+" : ""}${Math.round(pitch)}%">${xml(text)}</prosody></speak>`;
  const id = String(++seq);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error("speech timed out")); }, 20000);
    waiting.set(id, (error) => { clearTimeout(timer); error ? reject(new Error(error)) : resolve(); });
    worker!.stdin.write(`${id}\t${voice}\t${Buffer.from(ssml, "utf8").toString("base64")}\t${out}\n`);
  });
}

// How lively a line is spoken (2026-11-17; the user: make the voices "a little more animated"). Piper has no emotion or excitement setting
// and reads no SSML, but it has two knobs for how much its model varies: noise_scale (the sound itself: the pitch moves more) and noise_w
// (the timing of each sound). The libritts_r voice sets both to 0.333, half of Piper's own defaults (0.667 and 0.8), which is part of why it
// sounds flat. Measured on three speakers (an arena shout): Piper's defaults widened the pitch range from 7.6 to 10.4 and from 6.9 to
// 8.0 semitones on two of them; 1.0 and 1.4 gave the widest contours but an uneven rhythm and lines 25-60% longer, so "excited" stops at
// 0.8 and 1.0. An exclamation mark did as much again (median pitch up 2 to 5 semitones), so the text's punctuation is kept for Piper.
// A house tuning, set by ear: the page picks the level from the reply's mood (client/src/lib/voice.ts energyOf). Windows' voices ignore it.
export const ENERGIES = ["calm", "normal", "excited"] as const;
export type Energy = (typeof ENERGIES)[number];
export const PIPER_ENERGY: Record<Energy, { noise: number; noiseW: number }> = {
  calm: { noise: 0.333, noiseW: 0.333 },
  normal: { noise: 0.667, noiseW: 0.8 },
  excited: { noise: 0.8, noiseW: 1.0 },
};
export const energyFrom = (v: unknown): Energy => (ENERGIES.includes(v as Energy) ? (v as Energy) : "calm");
// The command line for a Piper process at a pace (length scale) and a liveliness
export function piperArgs(model: string, scale: string, energy: Energy): string[] {
  const e = PIPER_ENERGY[energy];
  return ["--model", model, "--length_scale", scale, "--noise_scale", String(e.noise), "--noise_w", String(e.noiseW)];
}

// Piper loads its model (about 2.5 s) on every start, so one process is kept per pace (the length scale, in steps of 0.1) and liveliness,
// and fed a JSON line per sentence (--json-input: it answers with the file's path; a line cannot change the noise, only the speaker). A few
// at most, each let go after three idle minutes. A line that cannot be had from a kept process is made by a process of its own.
type Resident = { p: ChildProcessWithoutNullStreams; buf: string; waiting: ((ok: boolean) => void) | null; idle: NodeJS.Timeout | null };
const residents = new Map<string, Resident>();
// (each holds the model, about 150 MB; six covers two or three paces at the moods heard together)
const MAX_RESIDENT = 6;
function residentFor(scale: string, energy: Energy): Resident {
  const key = `${scale}/${energy}`;
  const had = residents.get(key);
  if (had) return had;
  if (residents.size >= MAX_RESIDENT) { const [oldest] = residents.keys(); residents.get(oldest)!.p.kill(); residents.delete(oldest); }
  const p = spawn(piper().exe, [...piperArgs(piper().model, scale, energy), "--json-input"], { windowsHide: true });
  const r: Resident = { p, buf: "", waiting: null, idle: null };
  residents.set(key, r);
  p.stdout.on("data", (d) => { r.buf += d; if (r.buf.includes("\n") && r.waiting) { const w = r.waiting; r.waiting = null; r.buf = ""; w(true); } });
  p.stderr.on("data", () => undefined);
  const gone = () => { if (residents.get(key) === r) residents.delete(key); if (r.idle) clearTimeout(r.idle); const w = r.waiting; r.waiting = null; w?.(false); };
  p.on("exit", gone);
  p.on("error", gone);
  return r;
}

function speakPiper(text: string, speaker: number, rate: number, energy: Energy, out: string): Promise<void> {
  const scale = Math.min(2, Math.max(0.5, Math.round(10 / rate) / 10)).toFixed(1);
  const oneShot = () => new Promise<void>((resolve, reject) => {
    const p = spawn(piper().exe, [...piperArgs(piper().model, scale, energy), "--speaker", String(speaker), "--output_file", out], { windowsHide: true });
    const timer = setTimeout(() => { p.kill(); reject(new Error("speech timed out")); }, 30000);
    p.stderr.on("data", () => undefined);
    p.on("exit", (code) => { clearTimeout(timer); code === 0 && fs.existsSync(out) ? resolve() : reject(new Error(`piper ended ${code}`)); });
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.stdin.end(text);
  });
  const r = residentFor(scale, energy);
  return new Promise<boolean>((resolve) => {
    if (r.idle) clearTimeout(r.idle);
    const timer = setTimeout(() => { r.p.kill(); resolve(false); }, 30000);
    r.waiting = (ok) => { clearTimeout(timer); resolve(ok); };
    r.p.stdin.write(JSON.stringify({ text, speaker_id: speaker, output_file: out }) + "\n");
  }).then((ok) => {
    r.idle = setTimeout(() => r.p.kill(), 180000);
    r.idle.unref?.();
    return ok && fs.existsSync(out) ? undefined : oneShot();
  });
}

const engineNow = async (): Promise<"piper" | "windows" | "none"> => (piperReady() ? "piper" : (await startWorker()) ? "windows" : "none");

// One line at a time (the engines are single-voiced, and a queue keeps a reply's sentences in order)
let queue: Promise<unknown> = Promise.resolve();
const alone = <T,>(job: () => Promise<T>): Promise<T> => {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
};

// Put a rendered line into the cache. Windows refuses a rename (EBUSY, EPERM) while another request is reading or has just written the
// same file (the audit, 2026-11-08: 19 of 55 requests failed), so it is retried a few times; if the line is already cached by then, the
// spare copy is dropped and the cached one is used.
export async function placeCached(
  tmp: string,
  file: string,
  io: { rename?: (from: string, to: string) => void; wait?: (ms: number) => Promise<unknown> } = {},
): Promise<void> {
  const rename = io.rename ?? fs.renameSync;
  const wait = io.wait ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let last: unknown;
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(file)) {
      fs.rmSync(tmp, { force: true });
      return;
    }
    try {
      rename(tmp, file);
      return;
    } catch (e) {
      last = e;
      await wait(25 * (i + 1));
    }
  }
  if (fs.existsSync(file)) {
    fs.rmSync(tmp, { force: true });
    return;
  }
  fs.rmSync(tmp, { force: true });
  throw last;
}

let tmpCount = 0;

export function registerSpeechRoutes(app: Express) {
  // Warm the Windows voices while the server starts (PowerShell and WinRT take a second or two the first time)
  if (!piperReady()) setTimeout(() => void startWorker(), 2500).unref(); // (a test that is done may end before it)

  app.get("/api/speech/status", async (_req: Request, res: Response) => {
    const engine = await engineNow();
    res.json({ engine, voices: engine === "windows" ? windowsVoices : engine === "piper" ? ["piper"] : [], speakers: engine === "piper" ? piperSpeakers() : undefined, piper: piper().note || undefined });
  });

  app.post("/api/speech", async (req: Request, res: Response) => {
    const text = String(req.body?.text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
    const v = req.body?.voice ?? {};
    if (!text) return void res.status(400).json({ message: "text is required" });
    try {
      const engine = await engineNow();
      if (engine === "none") return void res.status(503).json({ message: "No speech engine on the server: the page speaks with the browser's own voices." });
      const name = String(v.name ?? "");
      const rate = within(v.rate, 0.5, 2, 1);
      const pitch = within(v.pitch, -50, 50, 0);
      const energy = engine === "piper" ? energyFrom(v.energy) : "calm";
      // (a calm line keeps the key it had before liveliness was added, so the lines already cached are still found)
      const key = createHash("sha1").update(JSON.stringify([engine, name, rate.toFixed(2), Math.round(pitch), text, ...(energy === "calm" ? [] : [energy])])).digest("hex");
      fs.mkdirSync(CACHE, { recursive: true });
      const file = path.join(CACHE, `${key}.wav`);
      if (!fs.existsSync(file)) {
        const tmp = `${file}.${process.pid}.${++tmpCount}.tmp.wav`;
        await alone(() => (engine === "piper" ? speakPiper(text, Math.max(0, Math.floor(Number(name.replace(/^piper:/, "")) || 0)), rate, energy, tmp) : speakWindows(text, name, rate, pitch, tmp)));
        await placeCached(tmp, file);
      }
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Cache-Control", "private, max-age=86400");
      fs.createReadStream(file).pipe(res);
    } catch (e: any) {
      if (!res.headersSent) res.status(500).json({ message: String(e?.message ?? e) });
    }
  });
}
