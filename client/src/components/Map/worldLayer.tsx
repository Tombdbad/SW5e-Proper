// The map above the street: the galaxy, a system, a planet's globe and a settlement from the air. Moved out of LocalMap.tsx on 2026-12-28.
import { useRef, useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Line, Stars } from "@react-three/drei";
import * as THREE from "three";
import { waterOf, type Companion, type PartyVehicle, isSatellite, childrenOf, trailOf, daylight, hourOf, type Mover, type Area, type World, worldLook, type WorldLook, type PartyShip, moonlight, terrainStyleOf } from "@shared/logic";
import { Probe, Rig, useTaps, type MapAction } from "./GalaxyMap";
import { tokenOf, SIDE_COLORS } from "./sprites";
import { ReliefGround } from "./terrain";
import { Sea, UNDER_FOG, nearest, FarGround, GroundSurface, groundTexture, useQuality } from "./siteAssets";
import { useLamps } from "./furniture";
import { Figure, SpeederModel } from "./models";
import { ShipModel } from "./shipModels";
import { BuildingModel, SettlementModel } from "./buildings";
import { WorldSky, PlanetGlobe, globeOf, globeLift, hashText } from "./scenery";
import { useClock, CLOCK_STEP, minuteNow, type V3, WALLS, GROUND, STEEL, Label } from "./mapParts";
import { type Walker, Walkers } from "./townsfolk";

// The sky and the light over a place on a planet's surface, by the hour: a blue sky by day, warm
// light at dawn and dusk, and a dark sky with faint blue moonlight at night
const NIGHT_SKY = new THREE.Color("#05070c");
const DAY_SKY = new THREE.Color("#5d7fa3");
const DUSK_SKY = new THREE.Color("#b8683f");
// With the look of the place (scenery.tsx WorldSky): the dome, the suns, moons and clouds, and the land on the horizon, in place of a plain
// background colour; `ground` is the height of the ground the horizon's land stands on
export function Sky({ shadow = 30, cast = true, indoors = 0, look, ground = 0, fog, floor = true, under = false }: { shadow?: number; cast?: boolean; indoors?: number; look?: WorldLook | null; ground?: number; fog?: [number, number]; floor?: boolean; under?: boolean }) {
  const lite = useQuality((q) => q.tier === "lite");
  const minutes = useClock((c) => Math.floor(c.minutes / CLOCK_STEP) * CLOCK_STEP);
  const light = daylight(minutes);
  const twilight = light > 0 && light < 1;
  // (the street lamps are lit from dusk to dawn: siteAssets.tsx LampLights)
  useEffect(() => { useLamps.setState({ lit: light < 0.3 }); }, [light < 0.3]);
  const background = under ? new THREE.Color(UNDER_FOG[0]).multiplyScalar(0.35 + 0.65 * light) : NIGHT_SKY.clone().lerp(DAY_SKY, light).lerp(DUSK_SKY, twilight ? 0.35 * (1 - Math.abs(light - 0.5) * 2) : 0);
  // The sun's light moves with the instant, not with the five minutes the rest of the sky is drawn for (the user, 2026-10-28: the sun and moon
  // jumped from place to place)
  const sunLight = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    if (!sunLight.current || !(light > 0)) return;
    // (2026-11-12, the user: the game stutters: a sun moved every frame made the renderer redo its shadows and lights at 200-500 ms a time; the light is moved once a minute of the
    // clock, a quarter of a degree, which cannot be seen, and the sun's disc in the sky (scenery.tsx) still sweeps smoothly)
    const a = ((hourOf(Math.floor(minuteNow())) - 6) / 12) * Math.PI;
    const [x, y] = [Math.cos(a) * 30, Math.max(6, Math.sin(a) * 30)];
    if (sunLight.current.position.x !== x || sunLight.current.position.y !== y) sunLight.current.position.set(x, y, 14);
  });
  // The sun crosses from east to west over the day; at night the moon stands high
  const angle = ((hourOf(minutes) - 6) / 12) * Math.PI;
  const sun: V3 = light > 0 ? [Math.cos(angle) * 30, Math.max(6, Math.sin(angle) * 30), 14] : [-10, 30, 8];
  // The night's light (2026-11-01, the user: everything was too lit): half what it was under a full moon, less under the other phases down to
  // about a third of that under a new one (the moons' phases: shared/logic moonlight); indoors the moons do not count, only the half
  const lunar = look ? moonlight(minutes, look.moons) : 0;
  // (indoors the sun is the whole sun by day: the roof's shadow keeps it to the windows; at night the unshadowed moon is dimmed as before)
  const night = THREE.MathUtils.lerp(0.5 * (0.35 + 0.65 * lunar), 0.5, indoors);
  return (
    <>
      <color attach="background" args={[background]} />
      {/* (under the sea: the water's colour closes in, the light comes down green-blue) */}
      {under && <fog attach="fog" args={[background, UNDER_FOG[1], UNDER_FOG[2]]} />}
      {look && !under && <WorldSky look={look} light={light} hour={(minutes / 60) % 24} now={() => hourOf(minuteNow())} clock={minuteNow} ground={ground} lite={lite} fog={fog} floor={floor} />}
      <ambientLight intensity={(0.42 * night + (0.75 - 0.42 * night) * light) * (1 - 0.5 * indoors)} color={under ? "#9fe0e6" : light < 0.3 ? "#a9b8ff" : "#ffffff"} />
      <directionalLight ref={sunLight} position={sun} intensity={(0.24 * night + (0.9 - 0.24 * night) * light) * (1 - 0.6 * indoors * (1 - light))} color={twilight ? "#ffb27a" : light ? "#fff6e6" : "#8fa6ff"} castShadow={cast && light > 0} shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-camera-left={-shadow} shadow-camera-right={shadow} shadow-camera-top={shadow} shadow-camera-bottom={-shadow} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// A place seen from above with the places in it: the planets of a system round their star, the
// settlements and wild sites on a planet's globe, the buildings of a settlement along its
// streets. A tap picks a place out; a double tap opens it.
// ---------------------------------------------------------------------------------------------

const BIOME_COLOR: Record<string, string> = { desert: "#d9a55b", ice: "#dfeef5", forest: "#3f8a4a", jungle: "#2f7a3d", swamp: "#5f7048", ocean: "#2f72c4", volcanic: "#b3402e", urban: "#9aa3b5", temperate: "#5fa56a", barren: "#8e867c", "gas giant": "#d8a36a" };
const STAR_COLOR: Record<string, string> = { O: "#9bb0ff", B: "#aabfff", A: "#cad7ff", F: "#f8f7ff", G: "#fff4a3", K: "#ffd2a1", M: "#ffa07a" };
const PARTY_AT: Record<string, string> = { system: "At the jump point", planet: "In orbit", settlement: "On the outskirts" };
const GLOBE = 60;
const UP = new THREE.Vector3(0, 1, 0);

export function WorldLayer({ world, view, hereId, selectedId, onAct }: { world: World; view: Area; hereId: string; selectedId?: string | null; onAct?: (action: MapAction) => void }) {
  const tap = useTaps(onAct);
  // (the buildings that belong to a site are on its local map, not on the settlement's)
  const places = childrenOf(world, view.id).filter((a) => !isSatellite(a));
  const ids = new Set(places.map((a) => a.id));
  const paths = world.paths.filter((p) => ids.has(p.from) && ids.has(p.to) && !p.hidden);
  const partyTrail = new Set(trailOf(world, hereId).flatMap((a) => [a.id, ...a.tags.filter((t) => t.startsWith("site:")).map((t) => t.slice(5))]));
  const trail = trailOf(world, view.id);
  const biome = trail.find((a) => a.kind === "planet")?.type ?? "";
  const wall = trail.some((a) => a.type === "station") ? STEEL : WALLS[biome] ?? "#b9ad96";
  const system = view.kind === "system";
  const globe = view.kind === "planet";
  // The open ground of a settlement: a textured plane where the world has one (siteAssets groundTexture)
  const groundTex = groundTexture(biome, "", GROUND[biome] ?? "#0b1220");
  // (a town of an ocean world stands on the sea or under it: its overview is open water, 2026-10-30)
  const seaView = view.kind === "settlement" && !!waterOf(world, view.id);
  const liteSea = useQuality((q) => q.tier === "lite");

  // Fit the places into the view, whatever scale they were generated at. Planets keep their
  // orbits round the star in the middle; a planet's sites lie on the top of its globe.
  const xs = places.map((a) => a.position.x);
  const zs = places.map((a) => a.position.z);
  const centre = system || !places.length ? { x: 0, z: 0 } : { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
  const extent = system ? 2 * Math.max(1, ...places.map((a) => Math.hypot(a.position.x, a.position.z))) : Math.max(1, Math.max(...xs, 0) - Math.min(...xs, 0), Math.max(...zs, 0) - Math.min(...zs, 0));
  // The buildings of a settlement are spread until the two nearest stand clear of each other
  const nearest = Math.min(...places.flatMap((a, i) => places.slice(i + 1).map((b) => Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z))), Infinity);
  const scale = system ? Math.min(3, 46 / extent) : globe ? Math.min(4, 40 / extent) : Math.min(6, Math.max(50 / extent, Math.min(11 / Math.max(nearest, 0.1), 120 / extent)));
  const span = Math.max(1, (extent * scale) / 50);
  const lift = (x: number, z: number) => (globe ? Math.sqrt(Math.max(0, GLOBE * GLOBE - x * x - z * z)) - GLOBE : 0);
  const at = (a: Area): V3 => {
    const [x, z] = [(a.position.x - centre.x) * scale, (a.position.z - centre.z) * scale];
    return [x, lift(x, z), z];
  };
  // The look of the world here (scenery.tsx): a settlement's sky and horizon, a planet's clouds; kept by the view, not rebuilt with the world
  const lite = useQuality((q) => q.tier === "lite");
  const look = useMemo(() => (system ? null : worldLook(world, view.id)), [view.id]);
  // A planet's globe has its land on it (scenery.tsx PlanetGlobe), flattened round the places the map stands on it
  const placeKey = places.map((a) => a.id).join(",");
  const land = useMemo(() => (globe ? globeOf(view.type, hashText(view.id), 2.4, places.map((a) => { const p = at(a); return new THREE.Vector3(p[0], p[1] + GLOBE, p[2]); })) : null), [view.id, placeKey]);
  // The ground's height at a point of the view: the globe's curve and its land
  const surface = (x: number, z: number) => { const y = lift(x, z); return land ? y + globeLift(land, new THREE.Vector3(x, y + GLOBE, z).normalize()) : y; };
  // A road over the ground between two places (bent over the curve of a globe and over its hills)
  const road = (from: V3, to: V3): V3[] => Array.from({ length: globe ? 25 : 13 }, (_, i) => {
    const k = i / (globe ? 24 : 12);
    const [x, z] = [from[0] + (to[0] - from[0]) * k, from[2] + (to[2] - from[2]) * k];
    return [x, surface(x, z) + 0.12, z];
  });
  const partySpot: V3 = system ? [extent * scale * 0.5 + 6, 0, 0] : globe ? [0, 13, 0] : [-22 * span, 0, 24 * span];
  // The party's speeders parked at a place
  const parkedAt = (id: string): PartyVehicle[] => ((((world as World & { parked?: PartyVehicle[] }).parked ?? []) as PartyVehicle[])).filter((v) => v.areaId === id);
  // Who and what is on the way between the places of this view: people between buildings,
  // speeders between settlements, ships between ports, planets and systems. Somewhere outside the
  // view is its edge: the jump point, orbit, the outskirts.
  const moving: Mover[] = (world as World & { moving?: Mover[] }).moving ?? [];
  const walkers = useMemo((): Walker[] => {
    const under = (id: string) => trailOf(world, id).find((a) => a.parentId === view.id);
    return moving.flatMap((m) => {
      const [a, b] = [under(m.from), under(m.to)];
      if ((!a && !b) || a === b) return [];
      if (m.kind === "person" && system) return [];
      const [pa, pb] = [a ? at(a) : partySpot, b ? at(b) : partySpot];
      // Between settlements a person rides what their outing goes by (shared logic "Traffic")
      const kind: Walker["kind"] = m.kind === "ship" ? "ship" : globe ? (m.vehicle === "mount" || m.vehicle === "hauler" || m.vehicle === "airspeeder" ? m.vehicle : "speeder") : "person";
      const lift: V3 = kind === "person" ? [0, 0.2, 0] : kind === "speeder" || kind === "mount" || kind === "hauler" ? [0, 0.6, 0] : kind === "airspeeder" ? [0, 1.4, 0] : [0, 2.5, 0];
      return [{ key: `${m.kind}-${m.id}`, from: [pa[0] + lift[0], pa[1] + lift[1], pa[2] + lift[2]] as V3, to: [pb[0] + lift[0], pb[1] + lift[1], pb[2] + lift[2]] as V3, progress: m.progress, kind, name: m.name, arc: kind === "ship" ? 6 : 0, scale: kind === "person" ? 1.6 * span : kind === "ship" ? 1.4 : 1.5, hover: globe && kind !== "ship" ? lift[1] : undefined }];
    });
  }, [moving, view.id, world]);

  return (
    <>
      {system || globe ? <color attach="background" args={["#000000"]} /> : null}
      {(system || globe) && <Stars radius={160} depth={40} count={1500} factor={4} fade speed={0} />}
      {system && (
        <>
          <mesh>
            <sphereGeometry args={[2.6, 24, 24]} />
            <meshBasicMaterial color={STAR_COLOR[view.type] ?? "#fff4a3"} />
          </mesh>
          <mesh>
            <sphereGeometry args={[3.4, 24, 24]} />
            <meshBasicMaterial color={STAR_COLOR[view.type] ?? "#fff4a3"} transparent opacity={0.18} depthWrite={false} />
          </mesh>
          <pointLight position={[0, 0, 0]} intensity={3} distance={0} decay={0} color={STAR_COLOR[view.type] ?? "#ffffff"} />
          {places.map((a) => {
            const r = Math.hypot(a.position.x, a.position.z) * scale;
            return <Line key={a.id} points={Array.from({ length: 65 }, (_, i): V3 => [Math.cos((i / 64) * Math.PI * 2) * r, 0, Math.sin((i / 64) * Math.PI * 2) * r])} color="#31405e" lineWidth={1} />;
          })}
        </>
      )}
      {globe && (
        <>
          {land && <PlanetGlobe globe={land} radius={GLOBE - 0.05} position={[0, -GLOBE, 0]} detail={lite ? 40 : 64} clouds={look?.clouds ?? 0.4} cloudColor={look?.cloudColor} />}
          <mesh position={[0, -GLOBE, 0]}>
            <sphereGeometry args={[GLOBE + 1.6, 48, 32]} />
            <meshBasicMaterial color={BIOME_COLOR[view.type] ?? "#5fa56a"} transparent opacity={0.12} side={THREE.BackSide} depthWrite={false} />
          </mesh>
          {view.ships.map((ship, i) => (
            <group key={ship.id} position={[-16 + i * 8, 10, -14]} rotation={[0, 0.6, 0.1]}>
              <group position={[-3, 0, -2]}><ShipModel ship={ship} w={6} h={4} thrust={ship.status === "orbiting" ? 0.3 : undefined} /></group>
              <Label at={[0, 3.4, 0]} size={0.9} color="#aabbdd">{`${ship.name} (${ship.size.toLowerCase()} ${ship.role.toLowerCase()}, ${ship.status})`}</Label>
            </group>
          ))}
        </>
      )}
      {seaView && (
        <>
          <Sea at={[0, -0.6, 0]} size={900} lite={liteSea} />
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -3, 0]}>
            <planeGeometry args={[1400, 1400]} />
            <meshBasicMaterial color="#123848" />
          </mesh>
        </>
      )}
      {!system && !globe && !seaView && (
        <>
          {groundTex ? (
            <>
              <GroundSurface set={groundTex.set} tint={groundTex.tint} parallax={groundTex.parallax} w={600} h={600} at={[0, -0.6, 0]} />
              {look && terrainStyleOf(biome).relief >= 20 ? <ReliefGround biome={biome} seed={look.seed} inner={300} at={[0, -0.7, 0]} set={groundTex.set} tint={groundTex.tint} /> : <FarGround set={groundTex.set} tint={groundTex.tint} size={1400} at={[0, -0.65, 0]} />}
            </>
          ) : (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, 0]}>
              <planeGeometry args={[1400, 1400]} />
              <meshBasicMaterial color={GROUND[biome] ?? "#0b1220"} />
            </mesh>
          )}
        </>
      )}

      {paths.map((path) => (
        <Line key={path.id} points={road(at(world.areas[path.from]), at(world.areas[path.to]))} color={path.locked ? "#ff9040" : system ? "#60a0ff" : "#c9b48a"} lineWidth={system ? 1.5 : 4} transparent opacity={system ? 0.7 : 0.55} />
      ))}

      {places.map((area) => {
        const current = partyTrail.has(area.id);
        const hostile = area.occupants.some((o) => o.disposition === "hostile") || area.danger > 0;
        const color = current ? "#ffcc00" : hostile ? "#cc4444" : area.gateway ? "#66ccaa" : "#8899bb";
        const position = at(area);
        const tilt = globe ? new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(position[0], position[1] + GLOBE, position[2]).normalize()) : undefined;
        const giant = area.type === "gas giant";
        const wide = area.kind === "planet" ? 3 : 5;
        return (
          <group key={area.id} position={position} quaternion={tilt} onClick={(e) => tap(e, area.id)}>
            {area.kind === "planet" ? (
              <>
                <mesh>
                  <sphereGeometry args={[giant ? 2.1 : 1.5, 24, 20]} />
                  <meshLambertMaterial color={BIOME_COLOR[area.type] ?? color} emissive={BIOME_COLOR[area.type] ?? color} emissiveIntensity={0.25} />
                </mesh>
                {giant && <mesh rotation={[Math.PI / 2.3, 0, 0]}><torusGeometry args={[3, 0.22, 2, 40]} /><meshBasicMaterial color="#e8c9a0" transparent opacity={0.6} /></mesh>}
                {area.ships.length > 0 && <group position={[2.4, 1.2, 0]} scale={0.22}><group position={[-3, 0, -2]}><ShipModel ship={area.ships[0]} w={6} h={4} /></group></group>}
              </>
            ) : (
              <>
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.42, 0]}>
                  <circleGeometry args={[5, 32]} />
                  <meshBasicMaterial color={color} transparent opacity={0.3} />
                </mesh>
                <group position={[0, -0.4, 0]} scale={1.9}>
                  {area.kind === "building" ? <BuildingModel type={area.type} wall={wall} /> : <SettlementModel type={area.type} wall={wall} />}
                </group>
              </>
            )}
            {/* The party's speeders parked at this place */}
            {parkedAt(area.id).map((v, i) => (
              <group key={v.id} position={[-4 + i * 1.8, area.kind === "planet" ? 0 : -0.3, 3]} scale={1.3}>
                <SpeederModel model={v.model} wrecked={v.status === "wrecked"} look={v.look} name={v.name} />
              </group>
            ))}
            {/* A wider target than the model, for a finger */}
            <mesh position={[0, 1, 0]}>
              <sphereGeometry args={[wide, 8, 8]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {(current || selectedId === area.id) && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, area.kind === "planet" ? 0 : -0.38, 0]}>
                <ringGeometry args={[wide + 0.2, wide + (current ? 0.8 : 0.5), 40]} />
                <meshBasicMaterial color={current ? "#ffcc00" : "#7dd3fc"} transparent opacity={0.85} side={THREE.DoubleSide} />
              </mesh>
            )}
            <Label at={[0, area.kind === "planet" ? 3.6 : 7.6, 0]} size={1.3}>{area.name}</Label>
          </group>
        );
      })}

      {/* The party, when it is at this place but in none of the places inside it */}
      {/* In orbit or at the jump point the party is aboard: its own ship if one of its ships is here, else the ride it came by (nobody
          stands in space) */}
      {hereId === view.id && (system || globe) && (
        <PartyCraft at={partySpot} ship={(((world as World & { starships?: PartyShip[] }).starships ?? []) as PartyShip[]).find((s) => s.areaId === view.id && s.status !== "wrecked")} where={PARTY_AT[view.kind] ?? "Here"} />
      )}
      {hereId === view.id && !system && !globe && (
        <group position={partySpot}>
          <group scale={2.6}><Figure kind="player" ring={SIDE_COLORS.player} marker /></group>
          {(((world as World & { party?: Companion[] }).party ?? []) as Companion[]).map((c, i) => (
            <group key={c.id} position={[3.4 + i * 2.8, 0, 0.8]} scale={2.2}>
              <Figure kind={tokenOf({ name: c.name, role: c.kind === "droid" ? "utility droid" : c.kind === "beast" ? "wildlife" : c.role, creature: c.creature })} ring={SIDE_COLORS.friendly} name={c.name} species={c.species} role={c.role} creature={c.creature} size={c.size} />
            </group>
          ))}
          {parkedAt(view.id).map((v, i) => (
            <group key={v.id} position={[-6 - i * 3.4, 0, 1]} scale={2.2}>
              <SpeederModel model={v.model} wrecked={v.status === "wrecked"} look={v.look} name={v.name} />
            </group>
          ))}
          <Label at={[0, 5.4, 0]} size={1.1} color="#facc15">{`${PARTY_AT[view.kind] ?? "Here"} (you are here)`}</Label>
        </group>
      )}
      <Walkers walkers={walkers} ground={globe ? surface : undefined} />
      {!places.length && <Label at={[0, 6, 0]} size={1.6} color="#aabbdd">{`Nobody has mapped ${view.name} yet`}</Label>}
      <Label at={[0, globe ? 20 : 0.5, globe ? -30 : -34 * span - 6]} size={2 * span} color="#aabbdd">{`${LAYER_NAME[view.kind] ?? ""} ${view.name}`}</Label>

      <Probe locate={(key) => {
        const area = places.find((a) => `area:${a.id}` === key);
        return area ? at(area) : undefined;
      }} />
      <Rig target={[0, 0, 0]} offset={globe ? [0, 50, 40] : system ? [0, 40, 34] : [0, 42 * span, 30 * span]} min={10} max={260} />
      {system || globe ? (
        <>
          <ambientLight intensity={0.7} />
          <directionalLight position={[10, 30, 10]} intensity={0.8} />
        </>
      ) : (
        <Sky shadow={60} look={look} ground={-0.6} fog={[220, 640]} floor={!groundTex} />
      )}
    </>
  );
}

const LAYER_NAME: Record<string, string> = { settlement: "Streets of", planet: "Surface of", system: "Orbits of" };

// The party's craft in orbit or at a jump point: its own ship, or a shuttle when it travels as passengers or on a hired ride; it rides
// a little up and down and turns slowly, its engines lit, with a marker ring under it
function PartyCraft({ at, ship, where }: { at: V3; ship?: PartyShip; where: string }) {
  const group = useRef<THREE.Group>(null);
  const look = ship ?? { size: "Small", role: "shuttle", status: "orbiting", name: "Passage shuttle" };
  // Drawn at the size the orbiting ships are, a little larger for a small craft so that it can be picked out
  const scale = /tiny|small/i.test(look.size) ? 1.5 : /medium/i.test(look.size) ? 1.3 : 1.1;
  useFrame((state) => {
    if (!group.current) return;
    const t = state.clock.elapsedTime;
    group.current.position.set(at[0], at[1] + Math.sin(t * 0.7) * 0.35, at[2]);
    group.current.rotation.set(Math.sin(t * 0.5) * 0.04, 0.5 + Math.sin(t * 0.08) * 0.25, Math.sin(t * 0.6) * 0.05);
  });
  return (
    <>
      <group ref={group} position={at}>
        <group scale={scale}>
          <group position={[-3, -1.2, -2]}><ShipModel ship={look} w={6} h={4} thrust={0.5} /></group>
          <pointLight position={[-3.6, 0, 0]} color="#7fd8ff" intensity={6} distance={8} decay={2} />
        </group>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.6, 0]}>
          <ringGeometry args={[4.6, 5.2, 48]} />
          <meshBasicMaterial color="#facc15" transparent opacity={0.7} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      </group>
      <Label at={[at[0], at[1] + 5.4, at[2]]} size={1.1} color="#facc15">{ship ? `${where} aboard the ${ship.name} (you are here)` : `${where}, aboard a passage shuttle (you are here)`}</Label>
    </>
  );
}
