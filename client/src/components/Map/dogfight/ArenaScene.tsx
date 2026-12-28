// The dogfight's 3D scene: every vessel of the fight from a Tiny drone to a battle station (the fighters with the map's ship models, the
// big ships with the paneled hulls of CapitalShip), the shots in the air (turret bolts, missiles, torpedoes, rockets, bombs), the
// tracers, the blasts, the planet and stars behind, and the chase camera. It steps the rules each frame (shared/logic/dogfightSim.ts),
// and while the party's craft is inside a station it shows StationInterior instead. In the air of a planet (2026-10-26) the stars give way to
// the sky and the ground of the land, and the buildings, flak turrets and convoys of the fight stand and drive on it.
import { useFrame, useThree } from "@react-three/fiber";
import { Stars } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { ARENA, CLASSES, classIndex, frameOf, isCapital, type Dogfight, type DogfightInput, type Fx, type Projectile, type Vessel } from "@shared/logic/dogfight";
import { airGround } from "@shared/logic/dogfight";
import { bombFall, bombRelease, hullPoint, isDown, partVisible, partWorld, passOf, stepDogfight, type Pass } from "@shared/logic/dogfightSim";
import { AIR, airTerrain, type AirField } from "@shared/logic/dogfight";
import { ShipModel } from "../shipModels";
import { SpeederModel } from "../models";
import { raceLook } from "../raceLooks";
import { PlanetBall, WorldSky } from "../scenery";
import { engine, sfx, type Engine } from "../interiors/fx";
import { shotLookOf, shotColorOf, type ShotLook } from "../interiors/weapons";
import { useFx, type FxField } from "../vfx";
import { useQuality } from "../siteAssets";
import { skyLook, terrainColorAt } from "@shared/logic";
import { CapitalShip, type CapitalRig } from "./CapitalShip";
import { StationInterior } from "./StationInterior";
import type { Livery } from "./hullSurface";
import type { Mark, OverlayData } from "./DogfightHud";
import { CockpitLayer, placeEye, type View } from "./Cockpit";

export interface ArenaSim {
  state: Dogfight;
  roll: () => number;
  // The scene's own bookkeeping: how long the camera shakes, the party's last hull
  shake: number;
  lastHull: number;
}

const BLASTS = 64;
const FLASHES = 16;
const DUST = 260;

type V3 = [number, number, number];
// The shots and what they strike (2026-12-06, the user: "Many of our SW5e weapons and their shots/laser/fire look exactly the same"): each
// weapon's as interiors/weapons.ts shotLookOf has it (a laser cannon's bolt, a turbolaser's, an ion cannon's crackle, a missile's flame and
// smoke, a torpedo's ball of light), drawn by vfx.tsx many times a hand weapon's size, as many as the vessel that fired is big (a fighter's
// bolt some ten metres long, a capital ship's turbolaser's thirty and more). A laser's shot is settled by the rules when it is fired; it is
// drawn flying at `speed` metres a second (at most `most` seconds), and a hit lands on the vessel where it has got to by then. A ship's
// bolt is drawn `long` times as long for its width as a hand weapon's: seen from behind, flying away from the chase camera, a short one was
// a dot.
const SHOT_SCALE = [6, 9, 13, 20, 28, 36];
const SHOT = { speed: 450, most: 0.6, long: 2.5 };
const shotScale = (v?: Vessel) => SHOT_SCALE[Math.max(0, Math.min(SHOT_SCALE.length - 1, v ? classIndex(v.cls) : 1))];
const STREAKS = new Set(["blaster", "heavy", "repeater", "ion", "sniper", "rail", "disruptor"]);
const LONG = new Map<ShotLook, ShotLook>();
const longOf = (look: ShotLook) => {
  if (!STREAKS.has(look.family)) return look;
  let out = LONG.get(look);
  if (!out) LONG.set(look, (out = { ...look, length: look.length * SHOT.long }));
  return out;
};
const gunLook = (name: string, type: string) => longOf(shotLookOf(name, type));
const projectileLook = (b: Projectile): ShotLook =>
  b.kind === "bolt" ? gunLook(b.gun ?? "Laser cannon", b.type) : b.kind === "bomb" ? shotLookOf(b.gun ?? "Bomb", b.type) : shotLookOf(b.gun ?? b.kind, b.type, { burst: true });
// What a hull struck, a shield flaring and a launch look like (the shot's own strike is drawn at the end of its flight)
const HULL_HIT = shotLookOf("Laser cannon", "energy");
const HEAVY_HIT = shotLookOf("Turbolaser", "energy");
const SHIELD_HIT: ShotLook = { ...shotLookOf("Laser cannon", "energy"), impact: "glow" };
const LAUNCH = shotLookOf("Missile launcher", "kinetic", { burst: true });
// A miss: by the vessel it was fired at, wide of it by about its length, and on past it
function pastOf(from: V3, to: V3, reach: number): V3 {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  let px = -uz, pz = ux;
  const pl = Math.hypot(px, pz) || 1;
  px /= pl;
  pz /= pl;
  const qx = uy * pz, qy = uz * px - ux * pz, qz = -uy * px;
  const a = Math.random() * Math.PI * 2;
  const wide = reach * (1.3 + Math.random());
  return [to[0] + (px * Math.cos(a) + qx * Math.sin(a)) * wide + ux * len * 0.6, to[1] + qy * Math.sin(a) * wide + uy * len * 0.6, to[2] + (pz * Math.cos(a) + qz * Math.sin(a)) * wide + uz * len * 0.6];
}

const SUN = new THREE.Vector3(0.55, 0.4, -0.45).normalize();

export const liveryOf = (v: Vessel): Livery => (v.cls === "Station" ? "station" : v.imperial ? "imperial" : /pirate|black sun|hutt|warlord/i.test(v.owner) ? "pirate" : "republic");

// How hard a vessel's engines burn: by its speed against its top speed (past full on a boost), cut when it is a wreck
const thrustOf = (v: Vessel) => (isDown(v) ? 0 : Math.min(1.6, 0.18 + 0.82 * (v.top > 0 ? Math.abs(v.speed) / v.top : 0)));

// A ship of Tiny to Medium size: the map's model, scaled from its 6-unit footprint to its length in metres, its engines burning by its speed
function Fighter({ v }: { v: Vessel }) {
  const scale = CLASSES[v.cls].length / 6;
  const thrust = useRef(thrustOf(v));
  useFrame(() => void (thrust.current = thrustOf(v)));
  return (
    <group scale={scale}>
      <group position={[-3, -0.4, -2]}>
        <ShipModel ship={{ size: v.cls === "Tiny" ? "Tiny" : v.cls, role: v.role, status: "orbiting", owner: v.owner, name: v.name }} w={6} h={4} thrust={thrust} />
      </group>
    </group>
  );
}

// The planet behind the fight (scenery.tsx PlanetBall: the world's own land, seas and ice, lit by the sun from its side, with a rim of
// atmosphere), its moon, and the sun that lights the scene
function Backdrop({ focus, planet, seed }: { focus: { current: THREE.Vector3 }; planet: string; seed: number }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    // The sky is far: it stays put on the screen however the craft flies
    group.current?.position.copy(camera.position);
    void focus;
  });
  return (
    <group ref={group}>
      <Stars radius={7000} depth={900} count={6000} factor={22} saturation={0.1} fade speed={0} />
      <PlanetBall biome={planet} seed={seed} radius={2900} sun={[SUN.x, SUN.y, SUN.z]} position={[-7600, -3400, 9600]} rotation={[0.4, seed % 7, 0.2]} ring={planet === "gas giant"} />
      <PlanetBall biome="barren" moon seed={seed + 1} radius={260} sun={[SUN.x, SUN.y, SUN.z]} position={[5200, 2600, 9800]} />
      <mesh position={SUN.clone().multiplyScalar(11000)}>
        <circleGeometry args={[520, 32]} />
        <meshBasicMaterial color="#fff6dc" toneMapped={false} />
      </mesh>
    </group>
  );
}

// The air of a planet: the world's sky (scenery.tsx WorldSky: the dome, the sun, its moons, clouds, and the land on the horizon), kept round
// the camera, with its haze as the fog; the ground of the land far out to the fog (the terrain of shared/logic/terrain.ts: the biome's own hills,
// ridges and valleys, weathered, coloured by slope and where the water went, level under a settlement and along the roads the convoys drive)
function AirBackdrop({ air, roads, seed }: { air: AirField; roads: [number, number, number][][]; seed: number }) {
  const biome = air.biome;
  const look = raceLook(biome);
  const sky = useMemo(() => skyLook(biome, seed), [biome, seed]);
  const lite = useQuality((q) => q.tier === "lite");
  const land = useMemo(() => {
    const t = airTerrain(air.land);
    // (every other vertex on a device that cannot draw them all)
    const stride = lite ? 2 : 1;
    const m = Math.floor((t.n - 1) / stride) + 1;
    const pos = new Float32Array(m * m * 3);
    const col = new Float32Array(m * m * 3);
    const base = new THREE.Color(look.ground);
    const c = new THREE.Color();
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        const [x, z] = [t.x0 + i * stride * t.cell, t.z0 + j * stride * t.cell];
        const k = (j * m + i) * 3;
        pos.set([x, t.h[j * stride * t.n + i * stride], z], k);
        const [r, g, b] = terrainColorAt(t, x, z);
        // (the look of the world's ground, a little, so that it matches the sky's land on the horizon)
        c.setRGB(r, g, b).lerp(base, 0.15);
        col.set([c.r, c.g, c.b], k);
      }
    }
    const index = new Uint32Array((m - 1) * (m - 1) * 6);
    let q = 0;
    for (let j = 0; j < m - 1; j++) {
      for (let i = 0; i < m - 1; i++) {
        const v = j * m + i;
        index.set([v, v + m, v + 1, v + 1, v + m, v + m + 1], q);
        q += 6;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeVertexNormals();
    return { geo: g, t };
  }, [air.land, lite, look]);
  // The roads: a ribbon along each route laid on the ground (the ground was levelled along it)
  const ribbons = useMemo(
    () =>
      roads.map((route) => {
        const pts: [number, number][] = [];
        for (let k = 1; k < route.length; k++) {
          const [from, to] = [route[k - 1], route[k]];
          const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[2] - from[2]) / 30));
          for (let s = 0; s < steps; s++) pts.push([from[0] + ((to[0] - from[0]) * s) / steps, from[2] + ((to[2] - from[2]) * s) / steps]);
        }
        pts.push([route[route.length - 1][0], route[route.length - 1][2]]);
        const pos: number[] = [];
        const idx: number[] = [];
        pts.forEach(([x, z], i) => {
          const [p, q] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
          const yaw = Math.atan2(q[1] - p[1], q[0] - p[0]);
          const [nx, nz] = [-Math.sin(yaw) * 7, Math.cos(yaw) * 7];
          const y = airGround({ air }, x, z) + 0.7;
          pos.push(x - nx, y, z - nz, x + nx, y, z + nz);
          if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
      }),
    [roads.length, air.land],
  );
  const ground = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    g.fillStyle = look.ground;
    g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [look]);
  return (
    <>
      <WorldSky look={sky} light={1} hour={11} radius={7000} fog={[1400, 6500]} floor={false} lite={lite} />
      {/* (the plain beyond the land's rim, level with the rim) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <planeGeometry args={[14000, 14000]} />
        <meshLambertMaterial map={ground} />
      </mesh>
      <mesh geometry={land.geo} raycast={() => null}>
        <meshLambertMaterial vertexColors />
      </mesh>
      {ribbons.map((g, i) => (
        <mesh key={i} geometry={g} raycast={() => null}>
          <meshLambertMaterial color={look.track} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
        </mesh>
      ))}
    </>
  );
}

// A piece on the ground: a building (a block with a parapet and lit windows), a flak turret (a armoured base and twin barrels raised at
// the sky), a ground vehicle (a cargo skiff of the party's, an Imperial troop transport or a skiff of the enemy's, scaled up to its size)
function GroundPiece({ v }: { v: Vessel }) {
  const role = v.ground!;
  // (a vehicle's repulsors by its speed)
  const thrust = useRef(thrustOf(v));
  useFrame(() => void (thrust.current = thrustOf(v)));
  if (role.kind === "building") {
    const [hx, hy, hz] = v.half;
    const wall = role.target ? "#8a7a6a" : v.side === "party" ? "#9aa4ae" : "#7a7470";
    return (
      <group>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[hx * 2, hy * 2, hz * 2]} />
          <meshLambertMaterial color={wall} />
        </mesh>
        <mesh position={[0, hy + 0.6, 0]}>
          <boxGeometry args={[hx * 2 + 0.6, 1.2, hz * 2 + 0.6]} />
          <meshLambertMaterial color="#5a5550" />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * (hx + 0.05), hy * 0.3, 0]}>
            <boxGeometry args={[0.1, hy * 0.25, hz * 1.4]} />
            <meshBasicMaterial color="#ffd27a" toneMapped={false} />
          </mesh>
        ))}
        {role.target && (
          <mesh position={[0, hy + 1.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[Math.max(hx, hz) * 0.5, Math.max(hx, hz) * 0.62, 32]} />
            <meshBasicMaterial color="#ff3b3b" toneMapped={false} />
          </mesh>
        )}
      </group>
    );
  }
  if (role.kind === "flak" && !role.route) {
    return (
      <group>
        <mesh position={[0, -1, 0]}>
          <cylinderGeometry args={[3, 3.6, 3, 10]} />
          <meshLambertMaterial color="#5c6166" />
        </mesh>
        <mesh position={[0, 1.2, 0]}>
          <sphereGeometry args={[2.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshLambertMaterial color="#6d7378" />
        </mesh>
        {[-0.8, 0.8].map((s) => (
          <mesh key={s} position={[2.4, 2.8, s]} rotation={[0, 0, -Math.PI / 2 + 0.7]}>
            <cylinderGeometry args={[0.3, 0.3, 6, 8]} />
            <meshLambertMaterial color="#2b2f36" />
          </mesh>
        ))}
      </group>
    );
  }
  // A vehicle: the speeder models are drawn along +z; the vessel's nose is +x
  const look = role.kind === "flak" ? "itt" : v.side === "party" ? "skiff" : v.imperial ? "itt" : "skiff";
  return (
    <group rotation={[0, Math.PI / 2, 0]} position={[0, -v.half[1], 0]} scale={role.kind === "flak" ? 2.2 : 3.2}>
      <SpeederModel model="Landspeeder" look={look} name={v.name} thrust={thrust} />
      {role.kind === "flak" && (
        <mesh position={[0, 1.4, 0]} rotation={[0.7, 0, 0]}>
          <cylinderGeometry args={[0.12, 0.12, 2.4, 8]} />
          <meshLambertMaterial color="#2b2f36" />
        </mesh>
      )}
    </group>
  );
}

// Specks of dust around the craft, wrapped about it, so that the speed shows
function Dust() {
  const ref = useRef<THREE.Points>(null);
  const pos = useMemo(() => {
    const a = new Float32Array(DUST * 3);
    for (let i = 0; i < a.length; i++) a[i] = (Math.random() - 0.5) * 600;
    return a;
  }, []);
  useFrame(({ camera }) => {
    const p = ref.current?.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!p) return;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    for (let i = 0; i < DUST; i++) {
      p.setXYZ(
        i,
        cx + ((((pos[i * 3] - cx + 300) % 600) + 600) % 600) - 300,
        cy + ((((pos[i * 3 + 1] - cy + 300) % 600) + 600) % 600) - 300,
        cz + ((((pos[i * 3 + 2] - cz + 300) % 600) + 600) % 600) - 300,
      );
    }
    p.needsUpdate = true;
  });
  return (
    <points ref={ref} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" array={pos.slice()} count={DUST} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial color="#cfe4ff" size={0.9} sizeAttenuation transparent opacity={0.7} depthWrite={false} />
    </points>
  );
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _a = new THREE.Vector3();

// The field of view in each view: the chase camera's and the pilot's, wider to take in the dash
const FOV: Record<View, number> = { chase: 65, cockpit: 75 };

// `cursor`: where the pilot's cursor is on the screen (-1 to 1 each way, y up) when the guns follow it, else null, and they follow the reticule
export function ArenaScene({ sim, go, input, overlay, view, cursor, onFinish, onFrame, planet, seed = 1, step, turret }: { sim: { current: ArenaSim }; go: { current: boolean }; input: { current: DogfightInput }; overlay: { current: OverlayData }; view: { current: View }; cursor: { current: { x: number; y: number } | null }; onFinish: (s: Dogfight) => void; onFrame: (s: Dogfight) => void; planet?: string; seed?: number; step?: (st: Dogfight, dt: number) => boolean; turret?: { current: { yaw: number; pitch: number } } }) {
  const { camera, scene, gl } = useThree();
  const groups = useRef(new Map<number, THREE.Group>());
  const rigs = useRef(new Map<number, CapitalRig>());
  // The shots and blasts (vfx.tsx, in metres), and what waits for a shot in flight to land (a wreck's later blasts too)
  const fx = useFx(1);
  const due = useRef<Due[]>([]);
  const blastMesh = useRef<THREE.InstancedMesh>(null);
  const blastData = useRef<Blast[]>([]);
  const flashMesh = useRef<THREE.InstancedMesh>(null);
  const focus = useRef(new THREE.Vector3());
  const ahead = useMemo(() => new THREE.Vector3(), []);
  const behind = useMemo(() => new THREE.Vector3(), []);
  const [ids, setIds] = useState<number[]>(sim.current.state.vessels.map((v) => v.id));
  const idsRef = useRef(ids);
  // (each other vessel's last distance and closing speed, for its flyby: passOf)
  const passes = useRef(new Map<number, Pass>());
  const [inside, setInside] = useState(false);
  const insideRef = useRef(false);
  const vesselOf = useRef(new Map<number, Vessel>());

  useEffect(() => {
    camera.near = 1;
    camera.far = 16000;
    camera.updateProjectionMatrix();
    gl.toneMappingExposure = 1.05;
  }, [camera, gl]);
  const air = sim.current.state.air;
  // The party's engine (2026-12-11: a dogfight had none): a ship's hum in space, a repulsor's in the air; set each frame from its speed, stopped when it is a wreck or the fight is over
  const motor = useRef<Engine | null>(null);
  useEffect(() => {
    motor.current = engine(air ? "speeder" : "ship");
    return () => motor.current?.stop();
  }, [air]);
  useEffect(() => {
    // (in the air the fog is the sky's haze, which AirBackdrop's WorldSky sets)
    if (!air) scene.fog = null;
    // For test scripts, as the map's window.__map3d: the scene and camera, to look at what is drawn (and the shots' field, to set one off)
    (window as unknown as { __arena?: unknown }).__arena = { scene, camera, gl, fx };
  }, [scene, camera, gl, fx]);

  useFrame((_, delta) => {
    const s = sim.current;
    const st = s.state;
    const dt = Math.min(delta, 0.1);
    // The cursor's ray: from the camera as it was drawn, through the cursor (in the tunnel the guns are always on the reticule)
    const at = cursor.current;
    if (at && !st.interior) {
      camera.updateMatrixWorld();
      _a.set(at.x, at.y, 0.5).unproject(camera).sub(camera.position).normalize();
      input.current.aim = { o: [camera.position.x, camera.position.y, camera.position.z], d: [_a.x, _a.y, _a.z] };
    } else input.current.aim = undefined;
    // (what a step did, its shots and blasts, is drawn once, on the frame it was stepped)
    // (at a friend's gun the fight is the pilot's: `step` moves this page's copy after it)
    const stepped = step ? step(st, dt) : go.current && !st.over;
    if (stepped && !step) stepDogfight(st, input.current, dt, s.roll);
    const me = st.vessels.find((v) => v.id === st.me)!;
    if (st.over || isDown(me)) motor.current?.stop();
    else motor.current?.set(me.top > 0 ? Math.min(1, Math.abs(me.speed) / me.top) : 0, Math.max(0, input.current.throttle));
    // Others tearing past (2026-12-24): at the closest pass of one that came in fast and near, its flyby (fx.ts), louder the nearer (passOf)
    if (stepped && !st.over && !isDown(me)) {
      for (const v of st.vessels) {
        if (v.id === me.id || isDown(v)) continue;
        const d = Math.hypot(v.p[0] - me.p[0], v.p[1] - me.p[1], v.p[2] - me.p[2]);
        const was = passes.current.get(v.id);
        const pass = passOf(was, d, dt, st.t);
        passes.current.set(v.id, pass.next);
        if (pass.near !== undefined) sfx.flyby(pass.near);
      }
    }
    // Membership of the scene
    const now = st.vessels.map((v) => v.id);
    if (now.length !== idsRef.current.length || now.some((id, i) => id !== idsRef.current[i])) {
      idsRef.current = now;
      for (const v of st.vessels) vesselOf.current.set(v.id, v);
      setIds(now);
    }
    if (!!st.interior !== insideRef.current) {
      insideRef.current = !!st.interior;
      setInside(!!st.interior);
    }
    // The vessels (the party's own is not drawn when the pilot looks out of it)
    const pilot = view.current === "cockpit";
    for (const v of st.vessels) {
      vesselOf.current.set(v.id, v);
      const g = groups.current.get(v.id);
      if (!g) continue;
      g.visible = !(pilot && v.id === st.me);
      g.position.set(v.p[0], v.p[1], v.p[2]);
      if (v.ground) {
        g.rotation.set(0, -v.yaw, 0);
        if (isDown(v)) g.scale.set(1, v.ground.kind === "building" ? 0.35 : 0.5, 1);
        continue;
      }
      g.rotation.set(v.roll, -v.yaw, v.pitch, "YZX");
      // A wreck goes dark and breaks up
      if (v.dying > 0) {
        const k = Math.max(0, v.dying) / 3;
        g.rotation.x += (1 - k) * 0.6 * (v.id % 2 ? 1 : -1);
        g.scale.setScalar(Math.max(0.2, 1 - (1 - Math.min(1, k)) * 0.05));
      }
    }
    // Hit the player: a shake
    if (me.c.hull + me.c.shield < s.lastHull - 0.5) s.shake = Math.min(1, s.shake + 0.35);
    s.lastHull = me.c.hull + me.c.shield;
    s.shake = Math.max(0, s.shake - dt * 1.6);

    const cam = camera as THREE.PerspectiveCamera;
    if (cam.fov !== FOV[view.current]) {
      cam.fov = FOV[view.current];
      cam.updateProjectionMatrix();
    }
    // The camera: behind and above the party's craft (or the craft in the tunnel), looking a little ahead; or in the pilot's seat
    if (turret) {
      // At a swivel gun: from over the hull, the way it points, and steady however the ship turns under it
      const { f } = frameOf(turret.current.yaw, turret.current.pitch, 0);
      const up = me.half[1] + 2.5;
      camera.position.set(me.p[0] - f[0] * me.half[0] * 0.3, me.p[1] + up, me.p[2] - f[2] * me.half[0] * 0.3);
      camera.up.set(0, 1, 0);
      ahead.set(camera.position.x + f[0] * 100, camera.position.y + f[1] * 100, camera.position.z + f[2] * 100);
      camera.lookAt(ahead);
      focus.current.set(me.p[0], me.p[1], me.p[2]);
    } else if (st.interior) {
      const c = st.interior.craft;
      if (pilot) placeEye(camera, me, c.p, c.yaw, c.pitch, 0);
      else chase(camera, c.p, c.yaw, c.pitch, 14 + me.reach * 1.6, 4.5 + me.reach * 0.3, dt, ahead, behind);
      focus.current.set(c.p[0], c.p[1], c.p[2]);
    } else {
      if (pilot) placeEye(camera, me, me.p, me.yaw, me.pitch, me.roll);
      else {
        const back = Math.max(22, CLASSES[me.cls].length * 1.5);
        // The chase camera rolls with the craft, so that up is the craft's up
        chase(camera, me.p, me.yaw, me.pitch, back, back * 0.27, dt, ahead, behind, me.roll);
      }
      focus.current.set(me.p[0], me.p[1], me.p[2]);
    }
    if (s.shake > 0 && !pilot) camera.position.add(_v.set((Math.random() - 0.5) * s.shake * 1.4, (Math.random() - 0.5) * s.shake * 1.4, (Math.random() - 0.5) * s.shake * 1.4));

    // Shots in the air (turret bolts, missiles, torpedoes, rockets, bombs), each its weapon's
    for (const b of st.shots) {
      const look = projectileLook(b);
      fx.bolt(look, b.id, b.p[0], b.p[1], b.p[2], b.v[0], b.v[1], b.v[2], b.kind === "bomb" ? look.glow : shotColorOf(look, b.side !== "party"), shotScale(vesselOf.current.get(b.by)));
    }
    if (stepped) {
      // The lasers fired this step, each drawn over its flight from the muzzle: a hit lands on the vessel where it has got to by then, a miss
      // goes by it. The fight's sounds (interiors/fx.ts, which spaces out repeats): the player's guns and the foes'
      const landing: Landing[] = [];
      for (const e of st.events) {
        sfx.shot(e.by === "player", 0);
        const len = Math.hypot(e.to[0] - e.from[0], e.to[1] - e.from[1], e.to[2] - e.from[2]);
        if (len < 0.5) continue;
        const shooter = e.vessel !== undefined ? vesselOf.current.get(e.vessel) : e.by === "player" ? me : undefined;
        const target = e.target !== undefined ? vesselOf.current.get(e.target) : undefined;
        const look = gunLook(e.gun ?? (e.heavy ? "Turbolaser" : "Laser cannon"), e.type ?? "energy");
        let to: V3 = [e.to[0], e.to[1], e.to[2]];
        let follow: (() => V3) | undefined;
        if (target && e.hit) {
          follow = followOf(target, to);
          landing.push({ by: shooter?.id ?? e.vessel ?? -1, to, target, dur: Math.min(SHOT.most, Math.max(0.04, len / SHOT.speed)) });
        } else if (target) to = pastOf([e.from[0], e.from[1], e.from[2]], to, target.reach);
        // (at a swivel gun its own shots leave ahead of the eye, whose view their flash would fill)
        const out = turret && shooter?.id === me.id ? Math.min(0.5, 30 / len) : 0;
        fx.tracer(look, [e.from[0] + (to[0] - e.from[0]) * out, e.from[1] + (to[1] - e.from[1]) * out, e.from[2] + (to[2] - e.from[2]) * out], to, shotColorOf(look, e.by === "foe"), { hit: e.hit, speed: SHOT.speed, most: SHOT.most, scale: shotScale(shooter) * (e.heavy ? 1.3 : 1), follow });
      }
      // What the rules say happened this step: the strike of a laser drawn in flight waits for it to land, on the vessel where it has got to
      // (its sparks are the shot's own); the rest at once
      for (const f of st.fx) {
        const land = f.by === undefined ? undefined : landing.find((l) => l.by === f.by && (f.kind === "wreck" ? near(f.p, l.target.p, 1) : near(f.p, l.to, Math.max(2, l.target.reach))));
        if (land && f.kind === "spark") continue;
        if (land) {
          const at = followOf(land.target, [f.p[0], f.p[1], f.p[2]]);
          due.current.push({ t: land.dur, run: () => spawnFx(fx, f, at(), blastData.current, rigs.current, st, me, due.current) });
        } else spawnFx(fx, f, [f.p[0], f.p[1], f.p[2]], blastData.current, rigs.current, st, me, due.current);
      }
    }
    for (const d of due.current) if ((d.t -= dt) <= 0) d.run();
    due.current = due.current.filter((d) => d.t > 0);
    if (blastMesh.current) {
      const alive = blastData.current.filter((b) => (b.t += dt) < b.life);
      blastData.current = alive.slice(-BLASTS - FLASHES);
      let nb2 = 0;
      let nf = 0;
      for (const b of blastData.current) {
        const k = b.t / b.life;
        if (b.shell) {
          // A shield taking a hit: a thin shell round the craft, brightest at its rim
          if (nf >= FLASHES || !flashMesh.current) continue;
          _s.setScalar(b.size * (1 + k * 0.25));
          _m.compose(_p.set(me.p[0], me.p[1], me.p[2]), _q.identity(), _s);
          flashMesh.current.setMatrixAt(nf, _m);
          flashMesh.current.setColorAt(nf, _c.copy(b.color).multiplyScalar(Math.max(0, 1 - k) ** 1.2));
          nf++;
        } else if (nb2 < BLASTS) {
          const grow = 1 - (1 - k) * (1 - k);
          _s.setScalar(Math.max(0.01, b.size * (0.25 + grow)));
          _m.compose(b.p, _q.identity(), _s);
          blastMesh.current.setMatrixAt(nb2, _m);
          blastMesh.current.setColorAt(nb2, _c.copy(b.color).multiplyScalar(Math.max(0, 1 - k) ** 1.5 * 1.6));
          nb2++;
        }
      }
      blastMesh.current.count = nb2;
      blastMesh.current.instanceMatrix.needsUpdate = true;
      if (blastMesh.current.instanceColor) blastMesh.current.instanceColor.needsUpdate = true;
      if (flashMesh.current) {
        flashMesh.current.count = nf;
        flashMesh.current.instanceMatrix.needsUpdate = true;
        if (flashMesh.current.instanceColor) flashMesh.current.instanceColor.needsUpdate = true;
      }
    }
    // (written last, after everything above has been moved this frame: the field's own frame would draw them a frame behind)
    fx.flush(dt, camera);
    markers(camera, st, me, overlay.current);
    if (turret) overlay.current.nose = { x: 0, y: 0, behind: false };
    onFrame(st);
    if (st.over) onFinish(st);
  });

  return (
    <>
      <ambientLight intensity={0.5} color="#9fb4d8" />
      <hemisphereLight args={["#8fb0e0", "#1a1d26", 0.9]} />
      <directionalLight position={SUN.toArray().map((x) => x * 800) as [number, number, number]} intensity={2.4} color="#fff2dc" />
      <directionalLight position={[-300, -120, 200]} intensity={1.0} color="#7aa0dc" />
      {air ? <AirBackdrop air={air} roads={roadsOf(sim.current.state)} seed={seed} /> : <Backdrop focus={focus} planet={planet ?? "temperate"} seed={seed} />}
      <Dust />
      {!inside && ids.map((id) => {
        const v = vesselOf.current.get(id) ?? sim.current.state.vessels.find((x) => x.id === id);
        if (!v) return null;
        return (
          <group key={id} ref={(el) => { if (el) groups.current.set(id, el); else groups.current.delete(id); }} position={v.p}>
            {v.ground ? <GroundPiece v={v} /> : isCapital(v.cls) || classIndex(v.cls) >= classIndex("Large") ? <CapitalShip vessel={v} livery={liveryOf(v)} sim={sim} rigs={rigs} /> : <Fighter v={v} />}
          </group>
        );
      })}
      {inside && <StationInterior sim={sim} view={view} />}
      <CockpitLayer sim={sim} input={input} view={view} />
      <primitive object={fx.root} />
      <instancedMesh ref={blastMesh} args={[undefined, undefined, BLASTS]} frustumCulled={false}>
        <sphereGeometry args={[1, 14, 10]} />
        <meshBasicMaterial transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={flashMesh} args={[undefined, undefined, FLASHES]} frustumCulled={false} renderOrder={6}>
        <sphereGeometry args={[1, 24, 16]} />
        <shaderMaterial vertexShader={FLASH_VERT} fragmentShader={FLASH_FRAG} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </instancedMesh>
    </>
  );
}

const _c = new THREE.Color();
// The roads of the fight's convoys (each route once)
function roadsOf(st: Dogfight): [number, number, number][][] {
  const seen = new Set<string>();
  const out: [number, number, number][][] = [];
  for (const v of st.vessels) {
    const r = v.ground?.route;
    if (!r || seen.has(JSON.stringify(r))) continue;
    seen.add(JSON.stringify(r));
    out.push(r);
  }
  return out;
}
const BLAST_COLOR: Record<string, string> = { boom: "#ff9a3c", spark: "#ffd27a", shield: "#6ec8ff", launch: "#ffffff", pd: "#9fe0ff", wreck: "#ff7a2c", port: "#7dffc0" };
interface Blast { p: THREE.Vector3; size: number; t: number; life: number; color: THREE.Color; shell?: boolean }
// (three declares `instanceColor` itself for an instanced mesh that has colours: declaring it again was a compile error, and the shell never showed)
const FLASH_VERT = `
varying vec3 vN; varying vec3 vView; varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4( position, 1.0 );
  vN = normalize( normalMatrix * mat3( instanceMatrix ) * normal );
  vView = normalize( - mv.xyz );
#ifdef USE_INSTANCING_COLOR
  vCol = instanceColor;
#else
  vCol = vec3( 1.0 );
#endif
  gl_Position = projectionMatrix * mv;
}`;
const FLASH_FRAG = `
varying vec3 vN; varying vec3 vView; varying vec3 vCol;
void main() {
  float f = pow( 1.0 - abs( dot( normalize( vN ), normalize( vView ) ) ), 1.7 );
  gl_FragColor = vec4( vCol * ( 0.18 + f * 1.4 ), clamp( ( 0.1 + f ) * length( vCol ), 0.0, 1.0 ) );
}`;
// Something to happen later: a strike when the shot drawn in flight lands, a wreck's later blasts
interface Due { t: number; run: () => void }
// A laser that hit, fired this step: by whom, where it struck, on what, and how long it is drawn flying
interface Landing { by: number; to: V3; target: Vessel; dur: number }
const near = (a: readonly number[], b: readonly number[], r: number) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= r;
// A point on a vessel, wherever the vessel has got to since (asked when it is wanted)
function followOf(v: Vessel, p: V3): () => V3 {
  const off: V3 = [p[0] - v.p[0], p[1] - v.p[1], p[2] - v.p[2]];
  return () => [v.p[0] + off[0], v.p[1] + off[1], v.p[2] + off[2]];
}
// What the rules say happened, at `p`, with its sound: a shield struck (a shell round the party's own craft, a capital ship's hull flaring
// where it was hit, else a flare of the shield's light), a hull struck (sparks, a blast for a heavy one), a ship or a part blown up, a craft
// wrecked (a blast and more after it), a missile shot down by point defense, a launch's flash and smoke, a station's port
function spawnFx(fx: FxField, f: Fx, p: V3, list: Blast[], rigs: Map<number, CapitalRig>, st: Dogfight, me: Vessel, due: Due[]) {
  switch (f.kind) {
    case "shield": {
      sfx.deflect();
      if (near(p, me.p, me.reach * 1.6)) {
        list.push({ p: new THREE.Vector3(p[0], p[1], p[2]), size: Math.max(2.5, me.reach * 1.25), t: 0, life: 0.35, color: new THREE.Color("#6ec8ff"), shell: true });
        return;
      }
      let best: Vessel | null = null;
      let bd = Infinity;
      for (const v of st.vessels) {
        if (!isCapital(v.cls)) continue;
        const d = Math.hypot(v.p[0] - p[0], v.p[1] - p[1], v.p[2] - p[2]);
        if (d < bd) [bd, best] = [d, v];
      }
      if (best) rigs.get(best.id)?.hit(p, f.size);
      fx.impact(SHIELD_HIT, p[0], p[1], p[2], 0, 0, 0, "#6ec8ff", 4 + f.size * 3);
      return;
    }
    case "spark":
      sfx.impact();
      fx.impact(f.size > 1.6 ? HEAVY_HIT : HULL_HIT, p[0], p[1], p[2], 0, 0, 0, "#ffb347", 4 + f.size * 4);
      return;
    case "boom":
      sfx.boom();
      fx.explosion(p[0], p[1], p[2], Math.max(2, f.size * 1.3));
      return;
    case "wreck": {
      sfx.boom();
      const r = Math.max(4, f.size * 1.5);
      fx.explosion(p[0], p[1], p[2], r);
      for (let i = 1; i <= 2; i++) {
        const q: V3 = [p[0] + (Math.random() - 0.5) * r, p[1] + (Math.random() - 0.5) * r * 0.6, p[2] + (Math.random() - 0.5) * r];
        due.push({ t: 0.16 * i + Math.random() * 0.12, run: () => fx.explosion(q[0], q[1], q[2], r * 0.6) });
      }
      return;
    }
    case "pd":
      fx.explosion(p[0], p[1], p[2], 2.5);
      return;
    case "launch":
      sfx.power("push");
      fx.flash(LAUNCH, p[0], p[1], p[2], 0, 0, 0, LAUNCH.glow, 2.5 + f.size * 2);
      return;
    case "port":
      list.push({ p: new THREE.Vector3(p[0], p[1], p[2]), size: Math.max(2, f.size * 1.7), t: 0, life: 1.8, color: new THREE.Color(BLAST_COLOR.port) });
      return;
  }
}

// The chase camera: behind and above (above is the craft's own up, rolled), looking a little ahead
export function chase(camera: THREE.Camera, p: [number, number, number], yaw: number, pitch: number, back: number, lift: number, dt: number, ahead: THREE.Vector3, behind: THREE.Vector3, roll = 0) {
  const { f, u } = frameOf(yaw, pitch, roll);
  behind.set(p[0] - f[0] * back + u[0] * lift, p[1] - f[1] * back + u[1] * lift, p[2] - f[2] * back + u[2] * lift);
  ahead.set(p[0] + f[0] * back * 0.6, p[1] + f[1] * back * 0.6, p[2] + f[2] * back * 0.6);
  camera.position.lerp(behind, Math.min(1, dt * 9));
  camera.up.set(u[0], u[1], u[2]);
  camera.lookAt(ahead);
}

// ---- What the HUD lays over the view: where the foes, the objectives and the aimed part are on the screen
const _pv = new THREE.Vector3();
function project(camera: THREE.Camera, p: [number, number, number]): { x: number; y: number; behind: boolean } {
  _pv.set(p[0], p[1], p[2]).applyMatrix4(camera.matrixWorldInverse);
  const behind = _pv.z > 0;
  _pv.applyMatrix4(camera.projectionMatrix);
  return { x: _pv.x, y: _pv.y, behind };
}
const dist3 = (a: [number, number, number], b: [number, number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function markers(camera: THREE.Camera, st: Dogfight, me: Vessel, out: OverlayData) {
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const marks: Mark[] = [];
  // Turrets are marked apart from the rest, so that a ship bristling with them does not crowd the other marks out
  const turrets: Mark[] = [];
  out.hullDist = null;
  // Where the nose points on the screen: the reticule sits there (the chase camera is above the craft, so it is not the middle of the view)
  const at = st.interior ? st.interior.craft : me;
  const nose = frameOf(at.yaw, at.pitch).f;
  out.nose = project(camera, [at.p[0] + nose[0] * 600, at.p[1] + nose[1] * 600, at.p[2] + nose[2] * 600]);
  if (st.interior) {
    const I = st.interior;
    const c = I.craft.p;
    I.tunnel.turrets.forEach((t, k) => {
      const d = dist3(t.p, c);
      if (I.turrets[k].hp > 0 && d < 300) marks.push({ ...project(camera, t.p), kind: "turret", label: "TURRET", dist: d, frac: 1 });
    });
    if (I.core.hp > 0) marks.push({ ...project(camera, I.tunnel.core.p), kind: "core", label: "CORE", dist: dist3(I.tunnel.core.p, c), frac: I.core.hp / I.core.hpMax });
    const gate = I.tunnel.gates[I.gates];
    if (gate && I.phase === "run") marks.push({ ...project(camera, gate.p), kind: "port", label: "GATE", dist: dist3(gate.p, c), frac: 1 });
    if (I.phase === "escape") marks.push({ ...project(camera, I.tunnel.shaft.to), kind: "port", label: "EXIT", dist: dist3(I.tunnel.shaft.to, c), frac: 1 });
    out.marks = marks.sort((a, b) => a.dist - b.dist).slice(0, 12);
    out.aim = st.aim ? { ...project(camera, st.aim.point), kind: "locked", label: st.aim.part === -2 ? "TARGET" : "", dist: st.aim.dist, frac: 1 } : null;
    return;
  }
  // In the air: what the party has to keep standing, and where a bomb let go now would fall
  if (st.air) {
    for (const v of st.vessels) {
      if (!v.ground || v.side !== "party" || isDown(v)) continue;
      marks.push({ ...project(camera, v.p), kind: "ally", label: v.name.toUpperCase(), dist: dist3(v.p, me.p), frac: v.c.hull / v.c.sheet.hullMax });
    }
    const bomb = me.guns.find((g) => g.kind === "bomb" && g.ammo > 0);
    if (bomb && me.p[1] > 10) {
      const rel = bombRelease(me);
      const fall = bombFall(rel.p, rel.vel, AIR.gravity * st.air.g, (x, z) => airGround(st, x, z));
      if (fall.t < 30) marks.push({ ...project(camera, fall.at), kind: "drop", label: "BOMB", dist: dist3(fall.at, me.p), frac: 1 });
    }
  }
  for (const v of st.vessels) {
    if (v.side !== "foe" || isDown(v)) continue;
    const d = dist3(v.p, me.p);
    const big = isCapital(v.cls) || v.cls === "Large";
    if (d > 2600 && !big) continue;
    const surface = Math.max(0, d - v.reach);
    marks.push({ ...project(camera, v.p), kind: st.lock === v.id ? "locked" : big ? "big" : "foe", label: v.ground?.target ? `TARGET ${v.name}` : v.name, dist: big ? surface : d, frac: v.c.hull / v.c.sheet.hullMax });
    if (big) {
      const hp = hullPoint(v, me.p, 0);
      if (!hp.inside && hp.depth < 0) out.hullDist = Math.min(out.hullDist ?? Infinity, -hp.depth);
      if (d < v.reach + 1400) {
        for (const part of v.parts) {
          if (!part.alive || (part.kind !== "generator" && part.kind !== "hangar" && part.kind !== "port")) continue;
          if (part.kind === "port" && v.parts.some((q) => q.kind === "generator" && q.alive)) continue;
          const w = partWorld(v, part);
          const chosen = st.lock === v.id && st.lockPart === part.id;
          marks.push({ ...project(camera, w), kind: chosen ? "locked" : part.kind === "generator" ? "gen" : part.kind === "hangar" ? "bay" : "port", label: part.kind === "generator" ? "GEN" : part.kind === "hangar" ? "BAY" : "PORT", dist: dist3(w, me.p), frac: part.hp / part.hpMax });
        }
      }
      // The turrets standing and in sight within reach (the hull hides the ones on its far side), the one chosen as the target as the target
      for (const part of v.parts) {
        if (!part.alive || (part.kind !== "battery" && part.kind !== "pd")) continue;
        const w = partWorld(v, part);
        const dd = dist3(w, me.p);
        const chosen = st.lock === v.id && st.lockPart === part.id;
        if ((dd > ARENA.subRange * 1.4 && !chosen) || !partVisible(v, part, me.p)) continue;
        turrets.push({ ...project(camera, w), kind: chosen ? "locked" : "turret", label: chosen ? `${part.kind === "battery" ? "BATTERY" : "PD"} ${Math.round((part.hp / part.hpMax) * 100)}%` : part.kind === "battery" ? "GUN" : "PD", dist: dd, frac: part.hp / part.hpMax });
      }
    }
  }
  const chosenMark = turrets.findIndex((m) => m.kind === "locked");
  const chosenTurret = chosenMark >= 0 ? turrets.splice(chosenMark, 1) : [];
  out.marks = [...chosenTurret, ...marks.sort((a, b) => a.dist - b.dist).slice(0, 14), ...turrets.sort((a, b) => a.dist - b.dist).slice(0, 16)];
  const a = st.aim;
  if (a) {
    const v = st.vessels.find((x) => x.id === a.vessel);
    const part = v && a.part >= 0 ? v.parts[a.part] : null;
    out.aim = { ...project(camera, a.point), kind: "locked", label: part ? part.kind.toUpperCase() + " " + Math.round((part.hp / part.hpMax) * 100) + "%" : v?.name ?? "", dist: a.dist, frac: 1 };
  } else out.aim = null;
}
