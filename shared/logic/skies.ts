// Skies and landforms: the distant views from a settlement, the sky by the hour and the landforms on the horizon (moved out of index.ts on 2026-12-09, the user's go-ahead to
// split the giant files a piece at a time). The code is as it was. index.ts re-exports this file, so everything that imports these names from "@shared/logic" is unchanged;
// this file imports index.ts for the world and the random numbers, as dogfight.ts and racing.ts do.
import { DAY, childrenOf, createRandom, hashOf, hourOf, trailOf, type World } from "./index";

// ---------------------------------------------------------------------------------------------
// Skies and landforms (2026-10-26; the user: "distant views from settlements show relevant geographical features hills, mountains,
// volcanoes, also add clouds ... add sun/s, moon/s, and celestial bodies to the skies"). What is seen from a world's surface: its sun or
// suns (the system's star; a few systems have two), its moons, the other planets of its system (a gas giant it circles hangs large),
// how cloudy and hazy it is, and the land on the horizon round a place by the world's biome: dunes and mesas in the desert, snowy
// ridges on ice, volcanoes smoking over a volcanic world, the towers of a city world, a sea with its stacks and islands. A route over
// the land (the speeder race, the chase on the road) meets the world's `crossings`: a gorge to drop into, a hill to go over, a river or
// a flow of lava crossed by a bridge (raceCourse). Nothing here is a rule or is stored: a look, the same for a place every time because
// it is seeded from the place's id.
// ---------------------------------------------------------------------------------------------
export type LandformKind = "mountains" | "hills" | "volcano" | "mesas" | "dunes" | "ridges" | "spires" | "towers" | "sea" | "cliffs" | "cloudsea";
// A landform on the horizon: where round the place (azimuth, radians), how wide (radians of the horizon) and how high (radians above
// it), how far (a share of the horizon's distance: near ones stand in front of far ones), snow on its tops, a volcano that is active
export interface Landform { kind: LandformKind; az: number; width: number; height: number; dist: number; seed: number; snow?: boolean; active?: boolean }
// A body in the sky: its colour, its size (radians, half across), where it stands (azimuth, elevation) and how far it moves in a day
export interface SkyBody { kind: "sun" | "moon" | "planet"; color: string; size: number; az: number; el: number; drift: number; biome?: string; ring?: boolean }
export type CrossingKind = "gorge" | "hill" | "river" | "lava";
export interface WorldLook {
  biome: string;
  seed: number;
  suns: SkyBody[];
  moons: SkyBody[];
  planets: SkyBody[];
  // Cloud cover (0 clear to 1 overcast) and the clouds' colour; haze (dust, mist, smog, ash: 0 to 1) and its colour
  clouds: number;
  cloudColor: string;
  haze: number;
  hazeColor: string;
  // The sky by day at the zenith and at the horizon, and the colour of the land far off
  zenith: string;
  horizon: string;
  land: string;
  landforms: Landform[];
  crossings: CrossingKind[];
}
interface BiomeSky { zenith: string; horizon: string; land: string; clouds: [number, number]; cloudColor: string; haze: number; hazeColor: string; base: LandformKind; forms: [LandformKind, number][]; crossings: CrossingKind[]; snow: number; volcano: number }
const BIOME_SKY: Record<string, BiomeSky> = {
  desert: { zenith: "#4f86c8", horizon: "#ead6ae", land: "#c9a36a", clouds: [0, 0.15], cloudColor: "#fbf3e6", haze: 0.3, hazeColor: "#e2c79c", base: "dunes", forms: [["dunes", 3], ["mesas", 3], ["mountains", 2]], crossings: ["gorge", "hill"], snow: 0, volcano: 0 },
  ice: { zenith: "#7aa3d0", horizon: "#e6eef5", land: "#dfe8ef", clouds: [0.3, 0.8], cloudColor: "#f1f5f9", haze: 0.3, hazeColor: "#e4ecf3", base: "ridges", forms: [["ridges", 3], ["mountains", 3], ["hills", 1]], crossings: ["river", "gorge", "hill"], snow: 1, volcano: 0 },
  forest: { zenith: "#4a80c0", horizon: "#c3d6e3", land: "#3f6a3c", clouds: [0.3, 0.7], cloudColor: "#f6f8fa", haze: 0.25, hazeColor: "#c6d4dc", base: "hills", forms: [["hills", 3], ["mountains", 3]], crossings: ["river", "hill", "gorge"], snow: 0.6, volcano: 0 },
  jungle: { zenith: "#3f86b8", horizon: "#cfe2d9", land: "#2f6a38", clouds: [0.4, 0.85], cloudColor: "#f4f7f5", haze: 0.45, hazeColor: "#cadcd2", base: "hills", forms: [["spires", 3], ["hills", 2], ["mountains", 1]], crossings: ["river", "gorge", "hill"], snow: 0, volcano: 0.4 },
  swamp: { zenith: "#6a8a8a", horizon: "#b9c2a8", land: "#4b5a3c", clouds: [0.6, 0.95], cloudColor: "#d9ddd2", haze: 0.6, hazeColor: "#aab49c", base: "hills", forms: [["hills", 3], ["spires", 1]], crossings: ["river", "hill"], snow: 0, volcano: 0 },
  ocean: { zenith: "#3f86c8", horizon: "#cfe5f0", land: "#4d7a52", clouds: [0.3, 0.7], cloudColor: "#f6f9fb", haze: 0.3, hazeColor: "#cfe2ec", base: "sea", forms: [["cliffs", 3], ["hills", 1]], crossings: ["river", "hill"], snow: 0, volcano: 0.3 },
  volcanic: { zenith: "#4a3533", horizon: "#a06a52", land: "#3a2e2a", clouds: [0.5, 0.9], cloudColor: "#5d4c47", haze: 0.55, hazeColor: "#86574a", base: "ridges", forms: [["volcano", 3], ["mountains", 2], ["ridges", 2]], crossings: ["lava", "gorge"], snow: 0, volcano: 1 },
  urban: { zenith: "#5a7aa0", horizon: "#c4ced8", land: "#5c6470", clouds: [0.2, 0.6], cloudColor: "#e9ecf0", haze: 0.4, hazeColor: "#b8bcc4", base: "towers", forms: [["towers", 4], ["mountains", 1]], crossings: ["river", "hill"], snow: 0.4, volcano: 0 },
  temperate: { zenith: "#4f86c6", horizon: "#c8dbe8", land: "#4d7a3e", clouds: [0.25, 0.65], cloudColor: "#f8fafc", haze: 0.25, hazeColor: "#c9d8e2", base: "hills", forms: [["hills", 3], ["mountains", 3]], crossings: ["river", "hill", "gorge"], snow: 0.7, volcano: 0.1 },
  barren: { zenith: "#33405a", horizon: "#c9bca6", land: "#8a7f6c", clouds: [0, 0.1], cloudColor: "#e8e2d8", haze: 0.15, hazeColor: "#c4b8a2", base: "ridges", forms: [["mesas", 2], ["mountains", 3], ["ridges", 2]], crossings: ["gorge", "hill"], snow: 0, volcano: 0.15 },
  "gas giant": { zenith: "#c98a4a", horizon: "#f0c890", land: "#e7c79a", clouds: [0.6, 1], cloudColor: "#f2dcc0", haze: 0.4, hazeColor: "#eac79a", base: "cloudsea", forms: [["cloudsea", 1]], crossings: [], snow: 0, volcano: 0 },
};
export const biomeSky = (biome: string) => BIOME_SKY[biome] ?? BIOME_SKY.temperate;
// How high and wide each kind stands on the horizon (radians), and how far off (share of the horizon)
const LANDFORM_SIZE: Record<LandformKind, { h: [number, number]; w: [number, number]; d: [number, number] }> = {
  mountains: { h: [0.07, 0.15], w: [0.5, 1.2], d: [0.8, 1] },
  hills: { h: [0.025, 0.055], w: [0.6, 1.4], d: [0.55, 0.85] },
  volcano: { h: [0.09, 0.17], w: [0.28, 0.5], d: [0.75, 1] },
  mesas: { h: [0.035, 0.07], w: [0.2, 0.5], d: [0.6, 0.95] },
  dunes: { h: [0.012, 0.03], w: [0.8, 1.6], d: [0.5, 0.75] },
  ridges: { h: [0.04, 0.09], w: [0.4, 0.9], d: [0.65, 0.95] },
  spires: { h: [0.06, 0.12], w: [0.15, 0.35], d: [0.6, 0.9] },
  towers: { h: [0.05, 0.15], w: [0.5, 1.3], d: [0.55, 0.95] },
  sea: { h: [0, 0], w: [Math.PI * 2, Math.PI * 2], d: [1, 1] },
  cliffs: { h: [0.025, 0.06], w: [0.1, 0.3], d: [0.6, 0.95] },
  cloudsea: { h: [0, 0], w: [Math.PI * 2, Math.PI * 2], d: [1, 1] },
};
// The horizon round a place: a low band of the biome's own land all the way round, and landforms of its kinds in front of it
export function landformsOf(biome: string, seed: number): Landform[] {
  const sky = biomeSky(biome);
  const r = createRandom(seed * 13 + 5);
  const between = ([a, b]: [number, number]) => a + r.next() * (b - a);
  const out: Landform[] = [{ kind: sky.base, az: 0, width: Math.PI * 2, height: between(LANDFORM_SIZE[sky.base].h) * 0.6, dist: 1, seed: Math.floor(r.next() * 1e6) }];
  if (sky.base === "cloudsea") return out;
  const total = sky.forms.reduce((n, [, w]) => n + w, 0);
  const count = 6 + Math.floor(r.next() * 6);
  for (let i = 0; i < count; i++) {
    let roll = r.next() * total;
    let kind = sky.forms[0][0];
    for (const [k, w] of sky.forms) {
      roll -= w;
      if (roll < 0) {
        kind = k;
        break;
      }
    }
    // A volcano now and then on worlds that have them (always on a volcanic one)
    if (kind !== "volcano" && i === 0 && r.next() < sky.volcano) kind = "volcano";
    const s = LANDFORM_SIZE[kind];
    out.push({
      kind, az: r.next() * Math.PI * 2, width: between(s.w), height: between(s.h), dist: between(s.d), seed: Math.floor(r.next() * 1e6),
      snow: (kind === "mountains" || kind === "ridges" || kind === "volcano") && r.next() < sky.snow,
      active: kind === "volcano" && (biome === "volcanic" || r.next() < 0.3),
    });
  }
  // Far first, so that what is nearer is drawn over it
  return out.sort((a, b) => b.dist - a.dist);
}
const SUN_COLOR: Record<string, string> = { O: "#9bb0ff", B: "#aabfff", A: "#cad7ff", F: "#f8f7ff", G: "#fff4c8", K: "#ffd2a1", M: "#ffa07a" };
const SUN_SIZE: Record<string, number> = { O: 0.022, B: 0.025, A: 0.028, F: 0.03, G: 0.032, K: 0.036, M: 0.045 };
const MOON_TONES = ["#c9c6c0", "#b8b0a2", "#d6d2c8", "#a8a4a0", "#c2b49a", "#b9c4cc"];
// The look of a biome's sky and horizon by itself (a seed for the place; the star's class, a second sun, the planet's moons and the
// system's other worlds when they are known)
export function skyLook(biome: string, seed: number, system: { star?: string; binary?: boolean; worlds?: { biome: string; id: string }[]; moons?: number } = {}): WorldLook {
  const sky = biomeSky(biome);
  const r = createRandom(seed * 7 + 11);
  const star = system.star && SUN_COLOR[system.star] ? system.star : "G";
  const suns: SkyBody[] = [{ kind: "sun", color: SUN_COLOR[star], size: SUN_SIZE[star], az: 0, el: 0, drift: 1 }];
  if (system.binary) suns.push({ kind: "sun", color: SUN_COLOR[star === "M" ? "K" : "M"], size: SUN_SIZE[star] * 0.7, az: 0.22, el: -0.06, drift: 1 });
  const moonCount = system.moons ?? (biome === "gas giant" ? 4 : [0, 1, 1, 2, 2, 3][Math.floor(r.next() * 6)]);
  const moons: SkyBody[] = Array.from({ length: moonCount }, (_, i) => ({
    kind: "moon" as const, color: MOON_TONES[Math.floor(r.next() * MOON_TONES.length)], size: 0.012 + r.next() * (i === 0 ? 0.04 : 0.02), az: r.next() * Math.PI * 2, el: 0.15 + r.next() * 0.55, drift: 0.6 + r.next() * 0.8,
  }));
  // The system's other worlds: small discs, but a gas giant this world circles hangs large, ringed or not
  const planets: SkyBody[] = (system.worlds ?? []).slice(0, 4).map((w) => {
    const giant = w.biome === "gas giant";
    const near = giant && biome !== "gas giant" && hashOf(w.id) % 3 === 0;
    return { kind: "planet" as const, color: "#ffffff", biome: w.biome, size: near ? 0.16 + r.next() * 0.08 : (giant ? 0.012 : 0.006) + r.next() * 0.006, az: r.next() * Math.PI * 2, el: near ? 0.2 + r.next() * 0.3 : 0.1 + r.next() * 0.6, drift: 0.1, ring: giant && hashOf(w.id) % 2 === 0 };
  });
  return {
    biome, seed, suns, moons, planets,
    clouds: sky.clouds[0] + r.next() * (sky.clouds[1] - sky.clouds[0]), cloudColor: sky.cloudColor, haze: sky.haze, hazeColor: sky.hazeColor,
    zenith: sky.zenith, horizon: sky.horizon, land: sky.land,
    landforms: landformsOf(biome, seed),
    crossings: sky.crossings,
  };
}
// The phases of a world's moons (2026-11-01, the user: "accurate phases of the moon/s"; a moon is where its phase puts it, and it was a place
// that came round the same each day, so it was never new and never full). Each moon goes through its phases in a period of its own, 8 to 24
// days by its drift, from a start of its own (its azimuth): its elongation from the sun is 0 when it is new (with the sun, unseen), a half turn
// when it is full (opposite the sun: up all night, rising at dusk), and 2 pi when it has come round.
export const moonPeriod = (moon: Pick<SkyBody, "drift">): number => 8 + Math.max(0, moon.drift - 0.6) * 18;
export function moonElongation(minutes: number, moon: Pick<SkyBody, "drift" | "az">): number {
  const turns = minutes / DAY / moonPeriod(moon) + moon.az / (Math.PI * 2);
  return (turns - Math.floor(turns)) * Math.PI * 2;
}
// The share of a moon's face that is lit (0 new, 1 full)
export const moonLit = (elongation: number): number => (1 - Math.cos(elongation)) / 2;
// The light the moons give the night, 0 (none) to 1 (every moon full and high): each moon's lit share, by how far above the horizon it stands
// (it stands on the sun's own arc, turned on by its elongation), weighted by its size
export function moonlight(minutes: number, moons: Pick<SkyBody, "drift" | "az" | "size">[]): number {
  const total = moons.reduce((n, m) => n + m.size, 0);
  if (!total) return 0;
  const h = hourOf(minutes);
  return moons.reduce((n, m) => {
    const e = moonElongation(minutes, m);
    const alt = Math.sin(((h + (24 * e) / (Math.PI * 2) - 6) / 12) * Math.PI) / Math.hypot(1, 0.47);
    const up = Math.max(0, Math.min(1, (alt + 0.05) / 0.3));
    return n + (m.size / total) * moonLit(e) * up * up * (3 - 2 * up);
  }, 0);
}
// The look of the sky over an area of the world: its planet's biome, its system's star and other worlds, the horizon of its settlement
// (every building of a settlement shares it); the moons are the planet's, the same from every place on it
export function worldLook(world: World, areaId: string): WorldLook | null {
  const trail = trailOf(world, areaId);
  const planet = trail.find((a) => a.kind === "planet");
  if (!planet) return null;
  const system = trail.find((a) => a.kind === "system");
  const place = trail.find((a) => a.kind === "settlement") ?? trail[trail.length - 1];
  const worlds = system ? childrenOf(world, system.id).filter((a) => a.kind === "planet" && a.id !== planet.id).map((a) => ({ biome: a.type, id: a.id })) : [];
  const moons = planet.type === "gas giant" ? 4 : [0, 1, 1, 2, 2, 3][hashOf(planet.id) % 6];
  const look = skyLook(planet.type, hashOf(place.id), { star: system?.type, binary: !!system && hashOf(system.id) % 5 === 0, worlds, moons });
  const r = createRandom(hashOf(planet.id));
  look.moons = look.moons.map((m) => ({ ...m, color: MOON_TONES[Math.floor(r.next() * MOON_TONES.length)], size: 0.012 + r.next() * 0.035, az: r.next() * Math.PI * 2, el: 0.15 + r.next() * 0.55, drift: 0.6 + r.next() * 0.8 }));
  return look;
}

