// The game's sound effects: synthesized, no audio files (the shooter's first set 2026-10-29; rebuilt and widened 2026-11-22, the user: "work
// on sound effects and background music"). Each effect is layers of oscillators and filtered noise, made fresh each time so no two shots
// are the same: a blaster's falling zap with its crack and thump, a bolt striking, a grenade's blast with its rumble and crackle, a saber's
// hum, swing, clash and ignition, Force powers, the interface's clicks, dice, cards and coins, doors, comlinks, alarms, a ship's jump to
// hyperspace and engines that follow a vehicle's speed. They play on the effects bus of lib/audio.ts (its volume, its mute) with a small
// room for the big ones, only once the player has touched the page, and the same effect at most every few milliseconds (a hail of bolts
// is not a wall of noise). `renderSfx` makes the same sound on an OfflineAudioContext (previews, checks). All this project's own (CC0).
import { audible, audioContext, busOf, getLevels, mixerOn, reverbOf } from "@/lib/audio";

type C = BaseAudioContext;
interface Dest { out: AudioNode; room: AudioNode }
// The sounds of a gun's shot (see `shotKindOf`)
export type ShotKind = "pistol" | "rifle" | "heavy" | "slug" | "ion" | "sonic" | "flame";

const last: Record<string, number> = {};
const ready = (key: string, gap: number) => {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (now - (last[key] ?? -1e9) < gap) return false;
  last[key] = now;
  return true;
};

// ---- Building blocks ----
const noises = new WeakMap<C, AudioBuffer>();
function noiseBuf(c: C): AudioBuffer {
  let b = noises.get(c);
  if (!b) {
    b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noises.set(c, b);
  }
  return b;
}
function env(c: C, t: number, att: number, peak: number, decay: number, hold = 0): GainNode {
  const g = c.createGain();
  g.gain.value = 0.0001; // silent before `t` too: a gain starts at 1, and a start between two samples would let the first one through
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.001, att));
  g.gain.setValueAtTime(Math.max(0.0002, peak), t + att + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + att + hold + decay);
  return g;
}
function panned(c: C, node: AudioNode, pan: number): AudioNode {
  if (!pan || !c.createStereoPanner) return node;
  const p = c.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  node.connect(p);
  return p;
}
// A tone that glides from `from` to `to` over `secs`
function tone(c: C, d: Dest, t: number, type: OscillatorType, from: number, to: number, secs: number, vol: number, o: { pan?: number; att?: number; room?: number; lp?: number } = {}) {
  const osc = c.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + secs);
  const g = env(c, t, o.att ?? 0.004, vol, secs);
  let n: AudioNode = osc;
  if (o.lp) {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = o.lp;
    osc.connect(f);
    n = f;
  }
  n.connect(g);
  const tail = panned(c, g, o.pan ?? 0);
  tail.connect(d.out);
  if (o.room) {
    const s = c.createGain();
    s.gain.value = o.room;
    tail.connect(s).connect(d.room);
  }
  osc.start(t);
  osc.stop(t + (o.att ?? 0.004) + secs + 0.05);
  return osc;
}
// A burst of noise through a filter (whose frequency may sweep from `f` to `to`)
function hiss(c: C, d: Dest, t: number, type: BiquadFilterType, f: number, secs: number, vol: number, o: { to?: number; q?: number; att?: number; pan?: number; room?: number } = {}) {
  const src = c.createBufferSource();
  src.buffer = noiseBuf(c);
  const flt = c.createBiquadFilter();
  flt.type = type;
  flt.Q.value = o.q ?? 0.8;
  flt.frequency.value = f; // the start value up front: a jump at the start can throw a one-sample spike (seen in Chromium)
  flt.frequency.setValueAtTime(f, t);
  if (o.to) flt.frequency.exponentialRampToValueAtTime(o.to, t + (o.att ?? 0.003) + secs);
  const g = env(c, t, o.att ?? 0.003, vol, secs);
  src.connect(flt).connect(g);
  const tail = panned(c, g, o.pan ?? 0);
  tail.connect(d.out);
  if (o.room) {
    const s = c.createGain();
    s.gain.value = o.room;
    tail.connect(s).connect(d.room);
  }
  src.start(t, Math.random() * 1.5);
  src.stop(t + (o.att ?? 0.003) + secs + 0.05);
}
// A struck metal: frequency modulation at an inharmonic ratio
function ping(c: C, d: Dest, t: number, f: number, secs: number, vol: number, ratio = 2.76, pan = 0, room = 0) {
  const car = c.createOscillator();
  const mod = c.createOscillator();
  car.frequency.value = f;
  mod.frequency.value = f * ratio;
  const mg = c.createGain();
  mg.gain.setValueAtTime(f * 1.5, t);
  mg.gain.exponentialRampToValueAtTime(1, t + secs);
  mod.connect(mg).connect(car.frequency);
  const g = env(c, t, 0.002, vol, secs);
  car.connect(g);
  const tail = panned(c, g, pan);
  tail.connect(d.out);
  if (room) {
    const s = c.createGain();
    s.gain.value = room;
    tail.connect(s).connect(d.room);
  }
  car.start(t);
  mod.start(t);
  car.stop(t + secs + 0.05);
  mod.stop(t + secs + 0.05);
}
// Crackle: short random clicks over a span
function crackle(c: C, d: Dest, t: number, span: number, count: number, vol: number, f = 3000, pan = 0) {
  for (let i = 0; i < count; i++) hiss(c, d, t + Math.random() * span, "bandpass", f * (0.6 + Math.random() * 0.8), 0.008 + Math.random() * 0.012, vol * (0.4 + Math.random() * 0.6), { q: 2, pan });
}
// A saber's hum: two detuned saws and a sub square through a low-pass
function hum(c: C, d: Dest, t: number, secs: number, vol: number, f = 92, o: { bend?: number; open?: number; room?: number } = {}) {
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 500;
  lp.frequency.setValueAtTime(500, t);
  if (o.open) {
    lp.frequency.linearRampToValueAtTime(o.open, t + secs * 0.45);
    lp.frequency.linearRampToValueAtTime(500, t + secs);
  }
  const g = c.createGain();
  g.gain.value = 0.0001;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + secs * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
  for (const [type, mul, det] of [["sawtooth", 1, -9], ["sawtooth", 1, 9], ["square", 0.5, 0]] as const) {
    const o2 = c.createOscillator();
    o2.type = type;
    o2.detune.value = det;
    o2.frequency.setValueAtTime(f * mul, t);
    if (o.bend) {
      o2.frequency.exponentialRampToValueAtTime(f * mul * o.bend, t + secs * 0.45);
      o2.frequency.exponentialRampToValueAtTime(f * mul, t + secs);
    }
    o2.connect(lp);
    o2.start(t);
    o2.stop(t + secs + 0.05);
  }
  lp.connect(g).connect(d.out);
  if (o.room) {
    const s = c.createGain();
    s.gain.value = o.room;
    g.connect(s).connect(d.room);
  }
}

// ---- The effects: (context, destination, start time, ...arguments) ----
type Maker = (c: C, d: Dest, t: number, ...args: never[]) => void;
const MAKERS = {
  // A blaster bolt: a falling zap with a warble, a crack at the muzzle and (the party's own) a thump; a foe's is lower and placed by `pan`.
  // `kind` (2026-12-11, one `shot` for every weapon before): a rifle's longer, deeper crack, a heavy weapon's boom, a slugthrower's bang with no zap, an ion
  // weapon's arcing crackle, a sonic weapon's pulses, a flamethrower's roar; the plain blaster pistol is the first, as it was
  shot(c: C, d: Dest, t: number, own = true, pan = 0, kind: ShotKind = "pistol") {
    if (kind === "rifle") {
      const hi = own ? 2100 : 1300;
      const lo = own ? 190 : 130;
      tone(c, d, t, "sine", hi, lo, own ? 0.27 : 0.3, own ? 0.2 : 0.11, { pan, room: 0.25 });
      tone(c, d, t, "square", hi * 1.3, lo * 1.4, 0.18, own ? 0.04 : 0.022, { pan, lp: 4200 });
      hiss(c, d, t, "highpass", 2200, 0.05, own ? 0.15 : 0.07, { pan });
      tone(c, d, t, "sine", 120, 42, 0.15, own ? 0.2 : 0.08);
      return;
    }
    if (kind === "heavy") {
      tone(c, d, t, "sine", own ? 1100 : 800, 80, own ? 0.36 : 0.4, own ? 0.2 : 0.12, { pan, room: 0.35 });
      tone(c, d, t, "square", 500, 60, 0.26, own ? 0.05 : 0.03, { pan, lp: 2500 });
      hiss(c, d, t, "lowpass", 1800, 0.24, own ? 0.18 : 0.1, { pan, to: 200, room: 0.3 });
      tone(c, d, t, "sine", 85, 30, 0.3, own ? 0.22 : 0.1);
      return;
    }
    if (kind === "slug") {
      hiss(c, d, t, "bandpass", 1500, 0.07, own ? 0.38 : 0.18, { pan, att: 0.001, q: 0.7, room: 0.2 });
      hiss(c, d, t, "highpass", 3500, 0.03, own ? 0.2 : 0.09, { pan });
      tone(c, d, t, "sine", 160, 50, 0.17, own ? 0.3 : 0.12);
      hiss(c, d, t + 0.02, "lowpass", 600, 0.26, own ? 0.12 : 0.06, { pan, to: 150, room: 0.35 });
      return;
    }
    if (kind === "ion") {
      tone(c, d, t, "sawtooth", own ? 2400 : 1600, 500, 0.22, own ? 0.13 : 0.065, { pan, lp: 4000, room: 0.2 });
      tone(c, d, t, "square", 900, 300, 0.17, own ? 0.09 : 0.045, { pan, lp: 2500 });
      crackle(c, d, t, 0.22, 10, own ? 0.26 : 0.13, 3500, pan);
      tone(c, d, t, "sine", 140, 60, 0.1, own ? 0.26 : 0.11);
      return;
    }
    if (kind === "sonic") {
      for (let i = 0; i < 3; i++) tone(c, d, t + i * 0.045, "sine", 950 - i * 120, 400, 0.07, own ? 0.17 : 0.08, { pan, room: 0.2 });
      tone(c, d, t, "sine", 130, 60, 0.22, own ? 0.18 : 0.08);
      hiss(c, d, t, "bandpass", 1200, 0.13, own ? 0.06 : 0.03, { pan });
      return;
    }
    if (kind === "flame") {
      hiss(c, d, t, "bandpass", 500, 0.46, own ? 0.26 : 0.12, { pan, to: 1600, att: 0.06, q: 0.6, room: 0.25 });
      hiss(c, d, t, "lowpass", 900, 0.5, own ? 0.14 : 0.07, { pan, to: 300 });
      tone(c, d, t, "sine", 70, 45, 0.46, own ? 0.2 : 0.09);
      crackle(c, d, t + 0.05, 0.4, 8, own ? 0.07 : 0.035, 2500, pan);
      return;
    }
    const hi = own ? 2600 : 1500;
    const lo = own ? 300 : 180;
    const zap = tone(c, d, t, "sine", hi, lo, own ? 0.17 : 0.2, own ? 0.2 : 0.11, { pan, room: 0.15 });
    const warble = c.createOscillator();
    const wg = c.createGain();
    warble.frequency.value = 60 + Math.random() * 30;
    wg.gain.value = hi * 0.12;
    warble.connect(wg).connect(zap.frequency);
    warble.start(t);
    warble.stop(t + 0.25);
    tone(c, d, t, "square", hi * 1.5, lo * 1.5, own ? 0.12 : 0.14, own ? 0.045 : 0.025, { pan, lp: 5000 });
    hiss(c, d, t, "highpass", 2600, 0.03, own ? 0.14 : 0.06, { pan });
    if (own) tone(c, d, t, "sine", 150, 55, 0.09, 0.16);
  },
  // A bolt striking a body: a thump and a burn; `kill` adds a heavier blow
  hit(c: C, d: Dest, t: number, kill = false) {
    tone(c, d, t, "sine", 190, 70, 0.12, 0.2);
    hiss(c, d, t, "lowpass", 900, 0.1, 0.12);
    hiss(c, d, t + 0.01, "highpass", 3500, 0.12, 0.05, { att: 0.01 });
    if (kill) {
      tone(c, d, t + 0.02, "sine", 110, 40, 0.3, 0.25);
      hiss(c, d, t + 0.02, "bandpass", 420, 0.28, 0.16, { q: 1.2, room: 0.2 });
    }
  },
  // The party is hurt: a low blow, muffled, and the sizzle of a burn
  hurt(c: C, d: Dest, t: number) {
    tone(c, d, t, "sine", 150, 50, 0.22, 0.3);
    hiss(c, d, t, "lowpass", 500, 0.16, 0.16);
    hiss(c, d, t + 0.02, "highpass", 4000, 0.18, 0.05, { att: 0.02 });
  },
  // A bolt striking a wall: a spark's ping and a crack, with a crackle
  impact(c: C, d: Dest, t: number) {
    hiss(c, d, t, "bandpass", 3000, 0.035, 0.12, { q: 1 });
    tone(c, d, t, "sine", 1900, 900, 0.05, 0.05);
    crackle(c, d, t + 0.01, 0.08, 4, 0.05, 4000);
  },
  // A grenade or anything that blows up: a blast whose noise darkens as it dies, a falling sub, debris crackling, the room
  boom(c: C, d: Dest, t: number) {
    hiss(c, d, t, "lowpass", 5000, 1.3, 0.55, { to: 140, room: 0.5 });
    tone(c, d, t, "sine", 80, 26, 0.9, 0.5);
    tone(c, d, t, "triangle", 160, 45, 0.25, 0.22);
    crackle(c, d, t + 0.05, 0.9, 16, 0.07, 2200);
  },
  // A saber's swing: the hum swells and bends up as it passes (a Doppler), a whoosh of air with it
  swing(c: C, d: Dest, t: number) {
    hum(c, d, t, 0.34, 0.16, 90 + Math.random() * 8, { bend: 1.3, open: 1800, room: 0.12 });
    hiss(c, d, t, "bandpass", 700, 0.3, 0.07, { to: 2200, att: 0.1, q: 1.5 });
  },
  // A saber turns a bolt: a bright metal strike, a spark and the bolt's zap flying off
  deflect(c: C, d: Dest, t: number) {
    ping(c, d, t, 1900, 0.28, 0.12, 1.41, 0, 0.15);
    hiss(c, d, t, "highpass", 3000, 0.05, 0.12);
    tone(c, d, t + 0.01, "sine", 2200, 400, 0.13, 0.06);
    crackle(c, d, t, 0.12, 5, 0.06, 5000);
  },
  // A deck shuffled (2026-12-27): a riffle, many quick card ticks falling closer together, then the deck squared with a soft knock
  shuffle(c: C, d: Dest, t: number) {
    let at = t;
    for (let i = 0; i < 18; i++) {
      hiss(c, d, at, "bandpass", 3200 + Math.random() * 1500, 0.018, 0.05, { q: 2 });
      at += 0.034 - i * 0.0011;
    }
    tone(c, d, at + 0.05, "sine", 180, 90, 0.06, 0.08);
  },
  // Another ship tearing past (2026-12-24): its engine's note falling as it goes by (a Doppler) and a rush of air that swells and dies; `near` (0 to 1) how close
  flyby(c: C, d: Dest, t: number, near = 1) {
    tone(c, d, t, "sawtooth", 240, 95, 0.85, 0.04 + 0.07 * near);
    hiss(c, d, t, "bandpass", 1700, 0.9, 0.05 + 0.11 * near, { to: 380, att: 0.3, q: 1.1 });
  },
  // Two blades meet: a burst of noise, two inharmonic rings, the hum flaring, sparks
  clash(c: C, d: Dest, t: number) {
    hiss(c, d, t, "bandpass", 2500, 0.18, 0.25, { q: 0.8, room: 0.3 });
    ping(c, d, t, 1450, 0.4, 0.09, 1.61, 0, 0.2);
    ping(c, d, t, 2330, 0.3, 0.06, 1.33, 0, 0.2);
    hum(c, d, t, 0.4, 0.18, 96, { open: 3000 });
    crackle(c, d, t, 0.25, 10, 0.08, 4500);
  },
  // A saber lit: the hum rises from below, opening up, with a snap and a hiss; `off` puts it out (the reverse)
  ignite(c: C, d: Dest, t: number, off = false) {
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    const g = c.createGain();
    const end = t + (off ? 0.45 : 0.9);
    lp.frequency.value = off ? 1800 : 300;
    lp.frequency.setValueAtTime(off ? 1800 : 300, t);
    lp.frequency.exponentialRampToValueAtTime(off ? 250 : 1800, t + (off ? 0.4 : 0.25));
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(off ? 0.15 : 0.2, t + 0.04);
    g.gain.exponentialRampToValueAtTime(off ? 0.0001 : 0.06, t + (off ? 0.42 : 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    for (const [type, mul, det] of [["sawtooth", 1, -9], ["sawtooth", 1, 9], ["square", 0.5, 0]] as const) {
      const o = c.createOscillator();
      o.type = type;
      o.detune.value = det;
      o.frequency.setValueAtTime(off ? 95 * mul : 38 * mul, t);
      o.frequency.exponentialRampToValueAtTime(off ? 36 * mul : 95 * mul, t + (off ? 0.4 : 0.28));
      o.connect(lp);
      o.start(t);
      o.stop(end + 0.05);
    }
    lp.connect(g).connect(d.out);
    const s = c.createGain();
    s.gain.value = 0.2;
    g.connect(s).connect(d.room);
    hiss(c, d, t, "highpass", 1500, off ? 0.2 : 0.12, 0.08);
    if (!off) crackle(c, d, t, 0.15, 6, 0.06, 3500);
  },
  // A power, by what it is made of (weapons.ts powerElementOf): a heal shimmers up, a push or a pull is a deep rush of air, flame roars, frost rings,
  // a shield hums up, a mind power wavers, a drain groans, lightning (and anything else) crackles. A tech power first blips on the wrist
  power(c: C, d: Dest, t: number, kind = "", el = "", tech = false) {
    if (tech) {
      ping(c, d, t, 1760, 0.05, 0.05, 1);
      ping(c, d, t + 0.06, 2350, 0.06, 0.05, 1);
      t += 0.08;
    }
    if (el === "fire") {
      hiss(c, d, t, "lowpass", 500, 0.7, 0.4, { to: 2200, att: 0.06, room: 0.3 });
      crackle(c, d, t + 0.05, 0.6, 16, 0.12, 1800);
      tone(c, d, t, "sine", 70, 45, 0.5, 0.18);
      return;
    }
    if (el === "cold") {
      hiss(c, d, t, "highpass", 3500, 0.6, 0.12, { to: 7000, att: 0.05 });
      [2093, 2637, 3136, 2349].forEach((f, i) => ping(c, d, t + 0.05 + i * 0.07, f, 0.35, 0.035, 3.4, 0, 0.4));
      return;
    }
    if (el === "acid") {
      hiss(c, d, t, "bandpass", 900, 0.6, 0.18, { to: 2400, q: 1.5, att: 0.08 });
      for (let i = 0; i < 7; i++) tone(c, d, t + 0.05 + i * 0.07 + Math.random() * 0.03, "sine", 220 + Math.random() * 260, 620 + Math.random() * 400, 0.06, 0.06);
      return;
    }
    if (el === "sonic") {
      for (let i = 0; i < 3; i++) tone(c, d, t + i * 0.09, "square", 190 - i * 25, 90, 0.22, 0.1, { lp: 900, room: 0.4 });
      hiss(c, d, t, "bandpass", 700, 0.4, 0.2, { to: 250, q: 2 });
      return;
    }
    if (el === "energy" || el === "ion") {
      tone(c, d, t, "sawtooth", el === "ion" ? 700 : 1100, el === "ion" ? 70 : 180, 0.35, 0.1, { lp: 3200, room: 0.2 });
      if (el === "ion") crackle(c, d, t + 0.08, 0.35, 12, 0.14, 4200);
      else hiss(c, d, t, "highpass", 2500, 0.12, 0.12);
      return;
    }
    if (el === "kinetic") {
      hiss(c, d, t, "lowpass", 1200, 0.25, 0.4, { to: 200 });
      tone(c, d, t, "sine", 130, 50, 0.25, 0.3);
      return;
    }
    if (el === "dark") {
      tone(c, d, t, "sawtooth", 82, 55, 0.8, 0.12, { lp: 500, att: 0.15, room: 0.5 });
      tone(c, d, t, "sawtooth", 87, 52, 0.8, 0.1, { lp: 420, att: 0.2, room: 0.5 });
      hiss(c, d, t, "bandpass", 1800, 0.8, 0.12, { to: 300, q: 2, att: 0.3, room: 0.4 });
      return;
    }
    if (el === "mind") {
      for (let i = 0; i < 4; i++) tone(c, d, t + i * 0.12, "sine", i % 2 ? 415 : 392, i % 2 ? 392 : 415, 0.16, 0.08, { att: 0.05, room: 0.6 });
      tone(c, d, t, "triangle", 196, 185, 0.6, 0.06, { att: 0.1, room: 0.5 });
      return;
    }
    if (el === "shield") {
      tone(c, d, t, "triangle", 160, 480, 0.35, 0.12, { att: 0.05, room: 0.3 });
      tone(c, d, t + 0.3, "sine", 480, 470, 0.4, 0.08, { att: 0.02, room: 0.3 });
      ping(c, d, t + 0.3, 1440, 0.4, 0.04, 2, 0, 0.3);
      return;
    }
    if (el === "scan" || el === "holo") {
      for (let i = 0; i < 3; i++) ping(c, d, t + i * 0.13, el === "scan" ? 1320 + i * 220 : 980 - i * 90, 0.14, 0.05, el === "scan" ? 1 : 2.4, 0, 0.3);
      if (el === "holo") crackle(c, d, t, 0.4, 8, 0.05, 5200);
      return;
    }
    if (kind === "heal" || el === "heal") {
      [523, 659, 784, 1047, 1319].forEach((f, i) => ping(c, d, t + i * 0.06, f, 0.6, 0.05, 2, 0, 0.4));
      hiss(c, d, t, "highpass", 5000, 0.6, 0.02, { att: 0.2 });
      return;
    }
    if (kind === "push" || kind === "pull" || el === "push" || el === "pull" || el === "force") {
      const push = kind === "push" || (kind !== "pull" && el !== "pull");
      hiss(c, d, t, "lowpass", push ? 200 : 1400, 0.45, 0.35, { to: push ? 1500 : 180, att: push ? 0.03 : 0.15, room: 0.4 });
      tone(c, d, t, "sine", push ? 120 : 50, push ? 45 : 110, 0.4, 0.3);
      return;
    }
    for (let i = 0; i < 6; i++) hiss(c, d, t + i * 0.05 + Math.random() * 0.03, "bandpass", 2500 + Math.random() * 2000, 0.05, 0.4, { q: 3 });
    tone(c, d, t, "sawtooth", 120, 90, 0.4, 0.06, { lp: 2500 });
    crackle(c, d, t, 0.4, 14, 0.2, 3500);
  },
  // A blaster's power cell changed: the old one out, the new one in, and the charge whining up
  reload(c: C, d: Dest, t: number) {
    hiss(c, d, t, "highpass", 3000, 0.02, 0.1);
    ping(c, d, t, 2400, 0.05, 0.05, 1.5);
    hiss(c, d, t + 0.2, "highpass", 2200, 0.025, 0.12);
    tone(c, d, t + 0.2, "sine", 160, 70, 0.05, 0.12);
    tone(c, d, t + 0.24, "triangle", 300, 900, 0.35, 0.035);
  },
  // The tabletop's strokes: a miss whooshes past, a hit lands, a critical hit lands hard and rings
  strike(c: C, d: Dest, t: number, how: "hit" | "miss" | "crit" = "hit") {
    if (how === "miss") {
      hiss(c, d, t, "bandpass", 500, 0.22, 0.4, { to: 2200, att: 0.06, q: 1.4 });
      return;
    }
    tone(c, d, t, "sine", how === "crit" ? 220 : 180, 55, how === "crit" ? 0.3 : 0.18, how === "crit" ? 0.35 : 0.24);
    hiss(c, d, t, "lowpass", 1100, 0.12, how === "crit" ? 0.22 : 0.14);
    if (how === "crit") {
      ping(c, d, t, 1200, 0.45, 0.07, 1.41, 0, 0.3);
      crackle(c, d, t, 0.15, 6, 0.06);
    }
  },
  // Someone falls: a dull blow and a body meeting the ground
  fall(c: C, d: Dest, t: number) {
    tone(c, d, t, "sine", 95, 38, 0.32, 0.3);
    hiss(c, d, t + 0.02, "lowpass", 450, 0.3, 0.2);
    hiss(c, d, t + 0.18, "lowpass", 300, 0.2, 0.14);
  },
  // The interface: a tap, a yes, a no, a refusal
  click(c: C, d: Dest, t: number) {
    tone(c, d, t, "sine", 2300, 1800, 0.018, 0.035);
    hiss(c, d, t, "highpass", 6000, 0.008, 0.02);
  },
  confirm(c: C, d: Dest, t: number) {
    ping(c, d, t, 880, 0.12, 0.05, 2);
    ping(c, d, t + 0.07, 1320, 0.18, 0.05, 2);
  },
  cancel(c: C, d: Dest, t: number) {
    ping(c, d, t, 700, 0.1, 0.045, 2);
    ping(c, d, t + 0.07, 470, 0.16, 0.045, 2);
  },
  error(c: C, d: Dest, t: number) {
    tone(c, d, t, "square", 220, 210, 0.08, 0.04, { lp: 1600 });
    tone(c, d, t + 0.11, "square", 220, 200, 0.1, 0.04, { lp: 1600 });
  },
  // Credits change hands: coins clinking
  coins(c: C, d: Dest, t: number) {
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) ping(c, d, t + i * (0.04 + Math.random() * 0.04), 2200 + Math.random() * 1400, 0.16, 0.05 * (1 - i * 0.15), 2.76, (Math.random() - 0.5) * 0.4);
  },
  // Something taken up, and something put on
  pickup(c: C, d: Dest, t: number) {
    tone(c, d, t, "triangle", 480, 1000, 0.09, 0.06);
    ping(c, d, t + 0.06, 1500, 0.12, 0.03, 2);
  },
  equip(c: C, d: Dest, t: number) {
    hiss(c, d, t, "bandpass", 1200, 0.04, 0.08, { q: 1.5 });
    tone(c, d, t + 0.02, "sine", 170, 80, 0.06, 0.15);
    ping(c, d, t + 0.03, 2600, 0.06, 0.03, 1.5);
  },
  // Dice thrown on a table: a rattle of clicks, quick then slower, a knock or two as they land
  dice(c: C, d: Dest, t: number, count = 2) {
    let at = t;
    let gap = 0.03;
    const hits = 6 + Math.min(4, count) * 2;
    for (let i = 0; i < hits; i++) {
      hiss(c, d, at, "bandpass", 2500 + Math.random() * 2500, 0.012 + Math.random() * 0.01, 0.12 * (1 - i / (hits + 2)), { q: 3, pan: (Math.random() - 0.5) * 0.5 });
      if (i < 3) tone(c, d, at, "sine", 300 + Math.random() * 120, 150, 0.03, 0.06);
      at += gap * (0.6 + Math.random() * 0.8);
      gap *= 1.18;
    }
  },
  // Cards: one dealt across the table, one turned over, a stack of chips
  deal(c: C, d: Dest, t: number) {
    hiss(c, d, t, "bandpass", 3500, 0.07, 0.09, { to: 1500, q: 0.9, att: 0.01 });
    hiss(c, d, t + 0.07, "highpass", 4000, 0.008, 0.05);
  },
  flip(c: C, d: Dest, t: number) {
    hiss(c, d, t, "highpass", 3500, 0.01, 0.08);
    hiss(c, d, t + 0.01, "bandpass", 2200, 0.05, 0.05, { to: 3500, q: 1 });
  },
  chips(c: C, d: Dest, t: number) {
    for (let i = 0; i < 3; i++) ping(c, d, t + i * 0.05 + Math.random() * 0.02, 3000 + Math.random() * 800, 0.07, 0.04, 2.3);
  },
  // A powered door: a rush of air, the motor, and the leaf meeting its stop
  door(c: C, d: Dest, t: number, open = true) {
    hiss(c, d, t, "bandpass", open ? 1100 : 700, 0.38, 0.14, { to: open ? 500 : 1000, att: 0.04, q: 0.8, room: 0.2 });
    tone(c, d, t, "sawtooth", open ? 260 : 420, open ? 420 : 260, 0.35, 0.02, { lp: 900 });
    tone(c, d, t + 0.36, "sine", 120, 55, 0.1, open ? 0.12 : 0.2);
    hiss(c, d, t + 0.36, "lowpass", 600, 0.06, open ? 0.06 : 0.1);
  },
  // A comlink: two tones and a breath of static
  comms(c: C, d: Dest, t: number) {
    tone(c, d, t, "square", 1400, 1400, 0.07, 0.03, { lp: 4000 });
    tone(c, d, t + 0.09, "square", 1050, 1050, 0.09, 0.03, { lp: 4000 });
    hiss(c, d, t + 0.2, "bandpass", 2000, 0.08, 0.04, { q: 0.7 });
  },
  // An alarm raised
  alarm(c: C, d: Dest, t: number) {
    for (let i = 0; i < 4; i++) tone(c, d, t + i * 0.2, "square", i % 2 ? 600 : 780, i % 2 ? 600 : 780, 0.17, 0.045, { lp: 2500, att: 0.01 });
  },
  // The jump to hyperspace: a rising roar and whine, then the snap of light speed, ringing in the room
  jump(c: C, d: Dest, t: number) {
    tone(c, d, t, "sawtooth", 70, 1600, 1.3, 0.07, { lp: 3000, att: 0.6 });
    tone(c, d, t, "sine", 140, 2400, 1.3, 0.06, { att: 0.6 });
    hiss(c, d, t, "bandpass", 300, 1.2, 0.2, { to: 4000, att: 0.9, q: 0.7 });
    hiss(c, d, t + 1.3, "lowpass", 6000, 0.8, 0.35, { to: 200, room: 0.7 });
    tone(c, d, t + 1.3, "sine", 90, 30, 0.7, 0.35);
  },
  // A ship lifting off and setting down: the engines' roar swelling and fading
  takeoff(c: C, d: Dest, t: number, down = false) {
    hiss(c, d, t, "lowpass", down ? 1200 : 200, 2.6, 0.32, { to: down ? 180 : 1400, att: down ? 0.2 : 1.2, room: 0.3 });
    tone(c, d, t, "sawtooth", down ? 95 : 48, down ? 45 : 92, 2.6, 0.05, { lp: 500, att: down ? 0.2 : 1.2 });
    if (down) tone(c, d, t + 2.5, "sine", 110, 45, 0.25, 0.25);
  },
} satisfies Record<string, Maker>;
export type SfxName = keyof typeof MAKERS;

// How loud each effect is, by tiers measured on renders (peaks at the effects bus, 2026-11-22): the party's own weapons, blasts and sabers
// about -6 dBFS; foes' shots, strikes, powers and hits about -10; doors, engines, comms and alarms about -10 to -14; dice, cards and
// coins about -13; the interface's yes and no about -17 and its clicks about -26, so they never tire the ear
const LEVEL: Partial<Record<SfxName, number>> = {
  shot: 2.6, impact: 5, hit: 2.6, hurt: 2.8, deflect: 4, power: 2.2, strike: 3, fall: 2.4,
  click: 3, confirm: 2.8, cancel: 2.8, error: 2.8, coins: 6, pickup: 6, equip: 2.5, dice: 4.5, deal: 4, flip: 4.5, chips: 4,
  door: 2, comms: 5, alarm: 3.5, jump: 0.75, takeoff: 2,
};
// The room of the effects on a context: a short reverb, shared; each sound gets its own level in front of the bus and of the room
const rooms = new WeakMap<AudioNode, ConvolverNode>();
function destOf(c: C, out: AudioNode, level = 1): Dest {
  let room = rooms.get(out);
  if (!room) {
    room = c.createConvolver();
    room.buffer = reverbOf(c, 1.2, 4, 0.6);
    room.connect(out);
    rooms.set(out, room);
  }
  if (level === 1) return { out, room };
  const dry = c.createGain();
  const wet = c.createGain();
  dry.gain.value = level;
  wet.gain.value = level;
  dry.connect(out);
  wet.connect(room);
  return { out: dry, room: wet };
}
// Positional sound (2026-12-24): where the sounds played inside `heardAt` come from, as the listener hears it: `pan` -1 (left) to 1 (right), `far` in squares
// (quieter and duller further off: placement). Sounds played outside it are heard as before, in the middle and near
let placed: { pan: number; far: number } | null = null;
export function heardAt<T>(pan: number, far: number, run: () => T): T {
  const was = placed;
  placed = { pan, far };
  try { return run(); } finally { placed = was; }
}
// The listener's ear on a sound at (x, y) from one standing at (fromX, fromY) facing `facing` (radians; the shooter's way: 0 along +y, a quarter turn along +x)
export function placement(fromX: number, fromY: number, facing: number, x: number, y: number): { pan: number; far: number } {
  const far = Math.hypot(x - fromX, y - fromY);
  return { pan: far < 0.3 ? 0 : Math.max(-1, Math.min(1, Math.sin(Math.atan2(x - fromX, y - fromY) - facing) * 0.85)), far };
}
// How loud (0 to 1) and how bright (the low-pass's Hz) a sound is so many squares off
export const fallOff = (far: number) => ({ gain: 1 / (1 + far / 8), tone: 18000 / (1 + far / 5) });
// ---- The recorded bank (2026-12-24): sounds made in SeptaBee or taken from CC0 libraries, listed in client/public/audio/sfx/manifest.json as
// { "<sound>": ["take1.ogg", ...] } (the voice bank's way, lib/voice.ts). A key may name a variant by the sound's arguments ("shot:rifle", "power:heal",
// "door:false"), tried before the plain name. A sound with takes plays one of them at random, at its level, through its placement; any other, or before its
// files have loaded, is made by code as before. The bank loads once, at the first sound.
let bankLoad: Promise<void> | null = null;
const recorded = new Map<string, AudioBuffer[]>();
export function loadSfxBank(c: C): Promise<void> {
  return (bankLoad ??= fetch("/audio/sfx/manifest.json")
    .then((r) => (r.ok ? r.json() : {}))
    .then(async (m: Record<string, string[]>) => {
      for (const [key, files] of Object.entries(m ?? {})) {
        const bufs: AudioBuffer[] = [];
        for (const file of files ?? []) {
          try {
            const r = await fetch(`/audio/sfx/${file}`);
            if (r.ok) bufs.push(await c.decodeAudioData(await r.arrayBuffer()));
          } catch { /* (a take that does not load is left out: the code-made sound stands in) */ }
        }
        if (bufs.length) recorded.set(key, bufs);
      }
    })
    .catch(() => undefined));
}
// The recorded take for a sound and its arguments, if the bank has one: "name:arg" first, then "name"
export function takeFor(name: string, args: unknown[]): string | null {
  for (const a of args) if (["string", "boolean", "number"].includes(typeof a) && recorded.has(`${name}:${String(a)}`)) return `${name}:${String(a)}`;
  return recorded.has(name) ? name : null;
}
function play<K extends SfxName>(name: K, gap: number, key: string, ...args: Parameters<(typeof MAKERS)[K]> extends [C, Dest, number, ...infer R] ? R : never) {
  if (!audible() || !ready(key, gap)) return;
  const c = audioContext()!;
  const bus = busOf("sfx");
  if (!bus) return;
  void loadSfxBank(c);
  let dest = destOf(c, bus, LEVEL[name] ?? 1);
  if (placed) {
    // (through its own fall-off, dulling and panner to the bus; its share of the room by the same fall-off)
    const at = fallOff(placed.far);
    const g = c.createGain();
    g.gain.value = (LEVEL[name] ?? 1) * at.gain;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = Math.max(800, at.tone);
    const panner = c.createStereoPanner();
    panner.pan.value = placed.pan;
    g.connect(lp).connect(panner).connect(bus);
    const wet = c.createGain();
    wet.gain.value = (LEVEL[name] ?? 1) * at.gain;
    wet.connect(destOf(c, bus, 1).room);
    dest = { out: g, room: wet };
  }
  const take = takeFor(name, args);
  if (take) {
    // (a recorded take, dry and a little of the room, as the code-made sounds are)
    const bufs = recorded.get(take)!;
    const src = c.createBufferSource();
    src.buffer = bufs[Math.floor(Math.random() * bufs.length)];
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    const wet = c.createGain();
    wet.gain.value = 0.25;
    src.connect(dest.out);
    src.connect(wet).connect(dest.room);
    src.start(c.currentTime + 0.005);
    return;
  }
  (MAKERS[name] as (c: C, d: Dest, t: number, ...a: unknown[]) => void)(c, dest, c.currentTime + 0.005, ...args);
}

export const sfx = {
  // `own` is the party's gun (higher and nearer); `pan` places a foe's shot to the left or right of the view
  shot: (own: boolean, pan = 0, kind: ShotKind = "pistol") => play("shot", own ? 40 : 90, own ? "shot-own" : "shot-foe", own, pan, kind),
  hit: (kill = false) => play("hit", 50, "hit", kill),
  hurt: () => play("hurt", 120, "hurt"),
  impact: () => play("impact", 45, "impact"),
  boom: () => play("boom", 150, "boom"),
  swing: () => play("swing", 120, "swing"),
  deflect: () => play("deflect", 80, "deflect"),
  clash: () => play("clash", 120, "clash"),
  flyby: (near = 1) => play("flyby", 350, "flyby", near),
  shuffle: () => play("shuffle", 600, "shuffle"),
  ignite: (off = false) => play("ignite", 250, "ignite", off),
  power: (kind: string, el = "", tech = false) => play("power", 200, "power", kind, el, tech),
  reload: () => play("reload", 300, "reload"),
  strike: (how: "hit" | "miss" | "crit") => play("strike", 80, "strike", how),
  fall: () => play("fall", 200, "fall"),
  click: () => play("click", 30, "click"),
  confirm: () => play("confirm", 80, "confirm"),
  cancel: () => play("cancel", 80, "cancel"),
  error: () => play("error", 150, "error"),
  coins: () => play("coins", 120, "coins"),
  pickup: () => play("pickup", 80, "pickup"),
  equip: () => play("equip", 80, "equip"),
  dice: (count = 2) => play("dice", 150, "dice", count),
  deal: () => play("deal", 40, "deal"),
  flip: () => play("flip", 40, "flip"),
  chips: () => play("chips", 80, "chips"),
  door: (open = true) => play("door", 250, "door", open),
  comms: () => play("comms", 300, "comms"),
  alarm: () => play("alarm", 1200, "alarm"),
  jump: () => play("jump", 2000, "jump"),
  takeoff: (down = false) => play("takeoff", 2500, "takeoff", down),
};

// An engine that runs while a vehicle moves (speeder, swoop bike, pod, ship): `set` its speed and throttle (0..1) every frame or so;
// `stop` lets it die away. Silent (and cheap) until sound can be heard.
export type EngineKind = "speeder" | "bike" | "pod" | "ship";
// Each kind of craft by its parts: the body (two detuned waves and an octave under, `lo` to `hi` Hz over its speeds, driven hard for a pod), the ring of its hull
// (`ring`: two resonances that stay put while the pitch climbs), a turbine's whine above it (`whine` times the pitch), the beat of its firing (`beat` times the
// pitch, `beatDepth` deep: a pod's twin engines chop, a repulsor breathes), air, and the crackle of a pod's energy binders
interface EngineParts { lo: number; hi: number; wave: OscillatorType; sub: OscillatorType; air: number; drive: number; vol: number; detune: number; ring: [number, number]; whine: number; whineVol: number; beat: number; beatDepth: number; crackle: number }
const ENGINES: Record<EngineKind, EngineParts> = {
  speeder: { lo: 55, hi: 150, wave: "sawtooth", sub: "square", air: 0.5, drive: 0, vol: 0.055, detune: 8, ring: [420, 1150], whine: 9, whineVol: 0.1, beat: 0.06, beatDepth: 0.14, crackle: 0 },
  bike: { lo: 80, hi: 240, wave: "square", sub: "sawtooth", air: 0.6, drive: 0.3, vol: 0.07, detune: 12, ring: [620, 1700], whine: 7, whineVol: 0.13, beat: 0.1, beatDepth: 0.2, crackle: 0 },
  pod: { lo: 95, hi: 340, wave: "sawtooth", sub: "sawtooth", air: 0.8, drive: 0.6, vol: 0.08, detune: 35, ring: [300, 900], whine: 8, whineVol: 0.12, beat: 0.125, beatDepth: 0.45, crackle: 0.25 },
  ship: { lo: 38, hi: 95, wave: "sawtooth", sub: "triangle", air: 0.9, drive: 0, vol: 0.06, detune: 8, ring: [240, 700], whine: 14, whineVol: 0.06, beat: 0.05, beatDepth: 0.1, crackle: 0 },
};
export interface Engine { set(speed: number, throttle?: number, at?: number): void; stop(): void }
export function engine(kind: EngineKind): Engine {
  const c = audible() ? audioContext() : null;
  const bus = busOf("sfx");
  return c && bus ? engineOn(c, bus, kind) : { set() {}, stop() {} };
}
// The same engine on an OfflineAudioContext, run up from a standstill to its best speed and let go (previews, checks)
export function renderEngine(kind: EngineKind, seconds = 6, rate = 32000): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate);
  const e = engineOn(c, c.destination, kind);
  for (let t = 0; t < seconds; t += 0.05) e.set(Math.min(1, Math.max(0, (t - 1) / (seconds * 0.5))) * (t > seconds * 0.8 ? 0.7 : 1), t < 1 || t > seconds * 0.8 ? 0 : 1, t);
  return c.startRendering();
}
function engineOn(c: BaseAudioContext, bus: AudioNode, kind: EngineKind): Engine {
  const e = ENGINES[kind];
  const t = c.currentTime;
  const out = c.createGain();
  out.gain.value = 0.0001;
  out.connect(bus);
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 500;
  lp.Q.value = 1.2;
  let tail: AudioNode = lp;
  if (e.drive) {
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * (1 + e.drive * 6)) / Math.tanh(1 + e.drive * 6);
    }
    shaper.curve = curve;
    lp.connect(shaper);
    tail = shaper;
  }
  // The hull's ring, then the beat of the firing
  for (const f of e.ring) {
    const ring = c.createBiquadFilter();
    ring.type = "peaking";
    ring.frequency.value = f;
    ring.Q.value = 4;
    ring.gain.value = 7;
    tail = tail.connect(ring);
  }
  const beat = c.createGain();
  beat.gain.value = 1 - e.beatDepth / 2;
  const beatDepth = c.createGain();
  beatDepth.gain.value = e.beatDepth / 2;
  tail.connect(beat).connect(out);
  const oscs = [c.createOscillator(), c.createOscillator(), c.createOscillator()];
  const beater = c.createOscillator();
  beater.connect(beatDepth).connect(beat.gain);
  // The turbine: two thin notes a little apart, so that they shimmer
  const whineG = c.createGain();
  whineG.gain.value = 0;
  whineG.connect(out);
  const whines = [c.createOscillator(), c.createOscillator()];
  whines[1].detune.value = 14;
  for (const o of whines) o.connect(whineG);
  for (const o of [beater, ...whines]) o.start(t);
  oscs[0].type = e.wave;
  oscs[1].type = e.wave;
  oscs[1].detune.value = e.detune;
  oscs[2].type = e.sub;
  for (const o of oscs) {
    o.connect(lp);
    o.start(t);
  }
  const air = c.createBufferSource();
  air.buffer = noiseBuf(c);
  air.loop = true;
  const airF = c.createBiquadFilter();
  airF.type = "bandpass";
  airF.Q.value = 0.6;
  const airG = c.createGain();
  airG.gain.value = 0;
  air.connect(airF).connect(airG).connect(out);
  air.start(t);
  // The binders between a pod's engines: hiss let through in sparks, by the same noise played very slowly
  const crackleG = c.createGain();
  crackleG.gain.value = 0;
  const spark = c.createBufferSource();
  if (e.crackle) {
    const high = c.createBiquadFilter();
    high.type = "highpass";
    high.frequency.value = 3500;
    const gate = c.createGain();
    gate.gain.value = 0;
    spark.buffer = noiseBuf(c);
    spark.loop = true;
    spark.playbackRate.value = 0.004;
    spark.connect(gate.gain);
    air.connect(high).connect(gate).connect(crackleG).connect(out);
    spark.start(t);
  }
  let stopped = false;
  let before = 0;
  const engineSet = (speed: number, throttle = 1, at?: number) => {
    if (stopped) return;
    const s = Math.max(0, Math.min(1, speed));
    const th = Math.max(0, Math.min(1, throttle));
    const now = at ?? c.currentTime;
    const f = e.lo + (e.hi - e.lo) * s + 12 * th;
    oscs[0].frequency.setTargetAtTime(f, now, 0.08);
    oscs[1].frequency.setTargetAtTime(f * 1.01, now, 0.08);
    oscs[2].frequency.setTargetAtTime(f / 2, now, 0.08);
    lp.frequency.setTargetAtTime(350 + 2600 * (0.3 * s + 0.7 * th * s) + 300 * th, now, 0.1);
    airF.frequency.setTargetAtTime(600 + 3000 * s, now, 0.15);
    // (opened up from idle, it gulps air first)
    if (th > 0.6 && before < 0.3) airG.gain.setTargetAtTime(e.air * 0.6, now, 0.05);
    airG.gain.setTargetAtTime(e.air * 0.5 * s * s, now + (th > 0.6 && before < 0.3 ? 0.18 : 0), 0.15);
    before = th;
    beater.frequency.setTargetAtTime(2.5 + f * e.beat, now, 0.08);
    for (const o of whines) o.frequency.setTargetAtTime(f * e.whine, now, 0.25);
    whineG.gain.setTargetAtTime(e.whineVol * (0.15 + 0.85 * s) * (0.5 + 0.5 * th), now, 0.2);
    crackleG.gain.setTargetAtTime(e.crackle * (0.4 + 0.6 * th), now, 0.1);
    out.gain.setTargetAtTime(e.vol * (0.45 + 0.55 * Math.max(th, s * 0.6)), now, 0.1);
  };
  engineSet(0, 0);
  return {
    set: engineSet,
    stop() {
      if (stopped) return;
      stopped = true;
      const now = c.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setTargetAtTime(0.0001, now, 0.25);
      for (const o of [...oscs, beater, ...whines]) o.stop(now + 1.5);
      air.stop(now + 1.5);
      if (e.crackle) spark.stop(now + 1.5);
      setTimeout(() => out.disconnect(), 1800);
    },
  };
}

// ---- Ambience (2026-12-24): a quiet bed of sound for where the party is, made by code as the rest. A crowd's murmur (cantinas, markets, halls), the wind
// outdoors (harder on open, bare worlds), machinery's hum (hangars, works, ships and stations); nothing in a house or an office.
export type AmbienceKind = "crowd" | "wind" | "machinery" | "none";
const CROWD_PLACE = /cantina|bar\b|tavern|market|bazaar|casino|gambling|club|arena|pit|plaza|square|lounge|restaurant|diner|eatery|food|hall/i;
const MACHINE_PLACE = /hangar|factory|workshop|garage|refinery|plant|engine|reactor|forge|shipyard|dock|landing|bay\b|generator|mine\b|mining|foundry|droid|power|works|depot|warehouse|station|cockpit|deck|bridge|hold|starport|spaceport/i;
const WINDY = /desert|ice|barren|tundra|volcanic|mountain|plain|grass|temperate|ocean/i;
type AmbienceArea = { kind: string; type: string; name?: string; parentId?: string | null };
export function ambienceOfPlace(world: { areas: Record<string, AmbienceArea> } | null, areaId: string | null, aboard = false): { kind: AmbienceKind; strength: number } {
  const here = world && areaId ? world.areas[areaId] : undefined;
  if (!world || !here) return { kind: "none", strength: 0 };
  if (aboard) return { kind: "machinery", strength: 0.8 };
  if (["galaxy", "region", "system"].includes(here.kind)) return { kind: "none", strength: 0 };
  const chain: AmbienceArea[] = [];
  for (let a: AmbienceArea | undefined = here; a && chain.length < 12; a = a.parentId ? world.areas[a.parentId] : undefined) chain.push(a);
  const words = (a: AmbienceArea) => `${a.type} ${a.name ?? ""}`;
  const biome = chain.find((a) => a.kind === "planet")?.type ?? "";
  if (here.kind === "room" || here.kind === "building") {
    if (chain.slice(0, 2).some((a) => CROWD_PLACE.test(words(a)))) return { kind: "crowd", strength: 1 };
    if (chain.slice(0, 2).some((a) => MACHINE_PLACE.test(words(a)))) return { kind: "machinery", strength: 1 };
    return { kind: "none", strength: 0 };
  }
  // (out of doors: a settlement's streets, a planet's wilds)
  return { kind: "wind", strength: WINDY.test(biome) ? 1 : 0.55 };
}
export interface Ambience { stop(): void }
export function ambience(kind: AmbienceKind, strength = 1): Ambience {
  const c = kind !== "none" && audible() ? audioContext() : null;
  const bus = busOf("sfx");
  if (!c || !bus) return { stop() {} };
  const t = c.currentTime;
  const out = c.createGain();
  const vol = (kind === "crowd" ? 0.05 : kind === "wind" ? 0.045 : 0.035) * Math.max(0.2, Math.min(1, strength));
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(vol, t + 2);
  out.connect(bus);
  const sources: AudioScheduledSourceNode[] = [];
  // A slow wobble on a parameter (its rate in Hz, how far it goes)
  const wobble = (param: AudioParam, rate: number, depth: number) => {
    const lfo = c.createOscillator();
    lfo.frequency.value = rate;
    const g = c.createGain();
    g.gain.value = depth;
    lfo.connect(g).connect(param);
    lfo.start(t);
    sources.push(lfo);
  };
  const noise = (type: BiquadFilterType, freq: number, q: number, gain: number) => {
    const n = c.createBufferSource();
    n.buffer = noiseBuf(c);
    n.loop = true;
    n.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.value = gain;
    n.connect(f).connect(g).connect(out);
    n.start(t);
    sources.push(n);
    return { f, g };
  };
  if (kind === "crowd") {
    // (many voices: two bands of the voice's range swelling and falling out of step, a low room tone under them)
    const a = noise("bandpass", 480, 1.4, 0.8);
    const b = noise("bandpass", 950, 1.8, 0.45);
    noise("lowpass", 180, 0.7, 0.35);
    wobble(a.g.gain, 0.37, 0.3);
    wobble(b.g.gain, 0.61, 0.2);
    wobble(a.f.frequency, 0.23, 90);
  } else if (kind === "wind") {
    // (a broad low rush, its pitch and strength drifting in gusts, a thin whistle over it)
    const a = noise("lowpass", 420, 0.9, 1);
    const b = noise("bandpass", 1500, 6, 0.08);
    wobble(a.f.frequency, 0.07, 260);
    wobble(a.g.gain, 0.11, 0.45);
    wobble(b.f.frequency, 0.05, 500);
  } else {
    // (machinery: a mains hum and its harmonic, slowly beating, and the hiss of air through vents)
    for (const [f, g] of [[55, 0.5], [110, 0.22], [111.5, 0.12]] as const) {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const og = c.createGain();
      og.gain.value = g;
      o.connect(og).connect(out);
      o.start(t);
      sources.push(o);
    }
    const air = noise("lowpass", 260, 0.8, 0.5);
    wobble(air.g.gain, 0.09, 0.15);
  }
  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      const now = c.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setTargetAtTime(0.0001, now, 0.6);
      for (const s of sources) s.stop(now + 3);
      setTimeout(() => out.disconnect(), 3500);
    },
  };
}

// Clicks for the interface: a soft tap on any button, tab or link the player presses (lib/audio "clicks" turns them off); a button that backs out (Cancel, Close,
// Back, No, Leave, a dialog's ×, or one marked data-sound="cancel") the cancel instead (2026-12-24)
const CANCEL_WORDS = /^(cancel|close|back|no|leave|dismiss|never ?mind|not now|decline|×|✕)$/i;
export const backsOut = (text: string, label = "", marked = ""): boolean => marked === "cancel" || CANCEL_WORDS.test(text.trim()) || /^(close|cancel|back)\b/i.test(label.trim());
let uiInstalled = false;
export function installUiSounds() {
  if (uiInstalled || typeof document === "undefined") return;
  uiInstalled = true;
  document.addEventListener("pointerdown", (ev) => {
    if (!getLevels().clicks) return;
    const el = (ev.target as Element | null)?.closest?.("button, [role=tab], [role=menuitem], [role=option], a[href], select, input[type=checkbox], input[type=radio], summary");
    if (!el || (el as HTMLButtonElement).disabled) return;
    if (backsOut(el.textContent ?? "", el.getAttribute("aria-label") ?? "", (el as HTMLElement).dataset?.sound ?? "")) sfx.cancel();
    else sfx.click();
  }, { capture: true, passive: true });
}
// A refusal or a mistake (2026-12-24): every error message the game shows (sonner's toast.error, passed in by App.tsx so this file needs no React) plays the error
export function soundErrors<T extends (...args: never[]) => unknown>(error: T): T {
  return ((...args: Parameters<T>) => { sfx.error(); return error(...args); }) as T;
}

// Renders an effect on an offline context (previews and the level checks)
export async function renderSfx(name: SfxName, args: unknown[] = [], seconds = 2.5, rate = 44100): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const mix = mixerOn(c);
  (MAKERS[name] as (c: C, d: Dest, t: number, ...a: unknown[]) => void)(c, destOf(c, mix.sfx, LEVEL[name] ?? 1), 0.02, ...args);
  return c.startRendering();
}
export const SFX_NAMES = Object.keys(MAKERS) as SfxName[];

// ---- Which sound a weapon makes, and what a tabletop fight's log says to play (2026-12-11) ----
// A weapon named like a gun (the tabletop's log gives only a weapon's name)
const GUN_NAME = /blaster|pistol|rifle|carbine|cannon|repeater|launcher|slugthrower|thrower|scattergun|shotgun|disruptor|\bgun\b|sniper|musket|\bion\b|sonic|flame|incinerator/i;
// The shot a weapon makes, from its name and its damage type (ion and sonic weapons and flamethrowers by their type; a slugthrower's kinetic bang; a heavy weapon's
// boom, a rifle's long crack, the plain blaster pistol otherwise). A pistol stays a pistol however heavy ("heavy blaster pistol").
export function shotKindOf(weapon = "", damageType = ""): ShotKind {
  const w = weapon.toLowerCase();
  const t = damageType.toLowerCase();
  if (t === "ion" || /\bion\b/.test(w)) return "ion";
  if (t === "sonic" || /sonic/.test(w)) return "sonic";
  if (t === "fire" || /flame|incinerat/.test(w)) return "flame";
  if (/cannon|repeater|launcher|emplacement|minigun/.test(w)) return "heavy";
  if (/slug|scattergun|shotgun|musket|revolver|cartridge/.test(w) || (t === "kinetic" && !/bow|sling|dart|arrow|bolas|net\b/.test(w))) return "slug";
  if (/pistol|hold-out/.test(w)) return "pistol";
  if (/heavy/.test(w)) return "heavy";
  if (/rifle|carbine|sniper|longarm/.test(w)) return "rifle";
  return "pistol";
}
// The shot of a weapon known only by its name: null for what is not a gun (a blade, a claw), so that a blow is not given a gun's report
export const gunKindOf = (weapon: string): ShotKind | null => (GUN_NAME.test(weapon) ? shotKindOf(weapon) : null);

// What the sound of one line of a tabletop fight's log is: a gun's shot (then its hit, or the party's hurt, or the miss's ping), a blow, a critical blow, a miss, a power, a
// blast, someone down. `party`: the names of the party's side, to tell whose shot it was and who is hurt.
// (2026-12-24) `blades`: the names of those with a blade in hand, so a blade's blow that misses one of them rings off its blade (clash); a reload is heard, and a
// saber drawn or stowed is lit or put out
export interface FightSound { shot?: { kind: ShotKind; own: boolean }; then?: "hit" | "crit" | "miss" | "hurt"; power?: "heal" | ""; boom?: boolean; fall?: boolean; victory?: boolean; reload?: boolean; clash?: boolean; ignite?: "on" | "off" }
export const BLADE_NAME = /saber|blade|sword|staff|vibro|knife|dagger|axe|lance|pike|spear|whip|baton|cutter|glaive/i;
const SABER_NAME = /saber|lightfoil|light ?(staff|whip|club|ring)|saberstaff|shoto/i;
export function fightSound(line: string, party: string[], blades: string[] = []): FightSound | null {
  if (/^Victory!/.test(line)) return { victory: true };
  if (/\bis (down|defeated)!/.test(line)) return { fall: true };
  if (/\b(explodes?|detonates?)\b/i.test(line)) return { boom: true };
  if (/^\S.*? reloads /.test(line)) return { reload: true };
  const drawn = /^.+? uses their action to draw (.+?)\.$/.exec(line);
  if (drawn) return SABER_NAME.test(drawn[1]) ? { ignite: "on" } : null;
  const hit = /^(.+?) hits (.+?)(?: \(.*?\))? with (.+?) for \d+ damage/.exec(line);
  const miss = hit ? null : /^(.+?) attacks (.+?) with (.+?)(?: \(.*?\))? but misses/.exec(line);
  const m = hit ?? miss;
  if (m) {
    const [, by, target, weapon] = m;
    const kind = gunKindOf(weapon);
    const own = party.includes(by);
    const crit = !miss && /critical hit/.test(line);
    // (a blow is the same strike whoever lands it, as before; a gun's hit on the party is the party's hurt)
    if (!kind && miss && BLADE_NAME.test(weapon) && blades.includes(target)) return { clash: true };
    if (!kind) return { then: miss ? "miss" : crit ? "crit" : "hit" };
    return { shot: { kind, own }, then: miss ? "miss" : !own && party.includes(target) ? "hurt" : crit ? "crit" : "hit" };
  }
  if (/\bcasts\b/.test(line)) return { power: /heal|mend|cure|kolto|restor/i.test(line) ? "heal" : "" };
  return null;
}

// The sound plan: every kind of game event and the sound it plays, in one table. `played` is true when something in the game calls it (a test reads the source
// to keep the table true); the rest are sounds that exist and wait for a trigger, or events that have no sound yet.
export interface SoundPlanRow { event: string; sound: SfxName | "engine" | "ambience" | "none"; where: string; played: boolean }
export const SOUND_PLAN: SoundPlanRow[] = [
  { event: "A gun fires (a pistol, rifle, heavy weapon, slugthrower, ion, sonic or flame weapon each its own)", sound: "shot", where: "the shooter, the tabletop fight, the dogfight and speeder races", played: true },
  { event: "A bolt strikes a creature", sound: "hit", where: "the shooter", played: true },
  { event: "The party is hurt", sound: "hurt", where: "the shooter, the tabletop fight", played: true },
  { event: "A bolt strikes a wall or a hull", sound: "impact", where: "the shooter, the dogfight, speeder races", played: true },
  { event: "A grenade, mine, wreck or blast", sound: "boom", where: "the shooter, the tabletop fight, the dogfight, speeder races", played: true },
  { event: "A saber swings", sound: "swing", where: "the shooter", played: true },
  { event: "A saber turns a bolt", sound: "deflect", where: "the shooter, the dogfight", played: true },
  { event: "Blade meets blade", sound: "clash", where: "the shooter (a blow turned by a saber), the tabletop fight (a blade's blow that misses one with a blade in hand)", played: true },
  { event: "A saber is lit or put out", sound: "ignite", where: "the shooter (swapping to and from the saber), the tabletop fight (drawing a saber)", played: true },
  { event: "A power is cast (by kind)", sound: "power", where: "the shooter, the tabletop fight, the dogfight", played: true },
  { event: "A gun is reloaded", sound: "reload", where: "the shooter, the tabletop fight", played: true },
  { event: "A blow lands or misses (not a gun)", sound: "strike", where: "the tabletop fight, Dejarik, speeder races", played: true },
  { event: "Someone falls", sound: "fall", where: "the tabletop fight", played: true },
  { event: "A button is pressed, accepted", sound: "click", where: "the interface", played: true },
  { event: "A choice is accepted", sound: "confirm", where: "the interface", played: true },
  { event: "A choice is cancelled", sound: "cancel", where: "the interface (Cancel, Close, Back, No, a dialog's ×)", played: true },
  { event: "A refusal or a mistake", sound: "error", where: "the interface (every error message)", played: true },
  { event: "Money changes hands", sound: "coins", where: "the game board", played: true },
  { event: "A piece is picked up", sound: "pickup", where: "Dejarik", played: true },
  { event: "An item is put on or taken up", sound: "equip", where: "the game board (weapons, armour, worn gear)", played: true },
  { event: "Dice are thrown", sound: "dice", where: "the dice table, Sabacc", played: true },
  { event: "A card is dealt", sound: "deal", where: "Sabacc, Pazaak", played: true },
  { event: "A card is turned", sound: "flip", where: "Sabacc, Pazaak", played: true },
  { event: "Chips are moved", sound: "chips", where: "Sabacc, Pazaak", played: true },
  { event: "A deck is shuffled for a new hand", sound: "shuffle", where: "Sabacc, Pazaak", played: true },
  { event: "A door opens or shuts", sound: "door", where: "the game board", played: true },
  { event: "A comlink call", sound: "comms", where: "the game board", played: true },
  { event: "An alarm", sound: "alarm", where: "the game board", played: true },
  { event: "A ship jumps to hyperspace", sound: "jump", where: "the game board", played: true },
  { event: "A ship lifts off or lands", sound: "takeoff", where: "the game board", played: true },
  { event: "A speeder, swoop or pod engine runs", sound: "engine", where: "speeder races and road trips", played: true },
  { event: "A starship's or an air craft's engine in a dogfight", sound: "engine", where: "dogfights (ArenaScene: the party's own engine)", played: true },
  { event: "Another ship tears past close by", sound: "flyby", where: "dogfights (ArenaScene: at the closest pass, louder the closer)", played: true },
  { event: "A crowd, a cantina, the wind, machinery", sound: "ambience", where: "the game board, under the music: a crowd in cantinas, markets and halls, the wind outdoors, machinery in hangars, works, ships and stations (ambienceOfPlace)", played: true },
];
