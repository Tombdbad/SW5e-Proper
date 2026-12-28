// One model of the item catalogue (items.ts), drawn as the game draws it: its colours, and each part in its finish (metal shines, glass-like
// parts and lamps glow, cloth is seen from both sides). For the developer's gallery and for anywhere an item should be looked at: an
// inventory card, a cache, a shop window. A model whose colours mean something is never put in a room's palette.
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { babylonGl } from "../babylon";
import { MATERIALS } from "../kit";
import { useWantGeometry } from "../models";
import { useGunParts } from "./body";
import { useModels, splitByFinish } from "./assets";
import { lookOfModel, RARITY_HEX, type Want } from "./gear";
import { toneNameOf } from "./kitbash";
import { ITEM_MODELS, modelUrl } from "./items";
import { TONES, type Tone } from "./tones";

export function ItemModel({ model, tone, scale = 1, detail = "hero" }: { model: string; tone?: Tone; scale?: number; detail?: "hero" | "low" }) {
  const url = modelUrl(model, detail)!;
  const look = lookOfModel(model);
  const name = toneNameOf(look);
  const t = look === "plain" ? undefined : tone ?? (name ? TONES[name] : undefined);
  const got = useModels([url], "base", t)[url];
  const parts = useMemo(() => (got ? splitByFinish(got) : []), [got]);
  if (!got) return null;
  return (
    <group scale={scale}>
      {parts.map((p) => (
        <mesh key={p.finish} geometry={p.geo} material={MATERIALS[p.finish]} castShadow raycast={() => null} />
      ))}
    </group>
  );
}

// One item by itself, its longest side `size` long, centred; and the stand it is looked at on (the pack's "Look"): lit in the colour of its rarity,
// turning slowly, or by the finger that drags it
export function WantModel({ want, blade, size = 2 }: { want: Want; blade?: string; size?: number }) {
  useGunParts();
  const geometry = useWantGeometry([want], blade)(want);
  const shown = useMemo(() => {
    if (!geometry) return null;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!.getSize(new THREE.Vector3());
    return { parts: splitByFinish(geometry), at: geometry.boundingBox!.getCenter(new THREE.Vector3()).negate(), scale: size / Math.max(box.x, box.y, box.z, 0.001) };
  }, [geometry, size]);
  if (!shown) return null;
  return (
    <group scale={shown.scale}>
      <group position={shown.at}>
        {shown.parts.map((p) => <mesh key={p.finish} geometry={p.geo} material={MATERIALS[p.finish]} />)}
      </group>
    </group>
  );
}
function Turned({ spin, children }: { spin: React.MutableRefObject<{ yaw: number; pitch: number; held: boolean }>; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!spin.current.held) spin.current.yaw += Math.min(dt, 0.1) * 0.6;
    ref.current?.rotation.set(spin.current.pitch, spin.current.yaw, 0);
  });
  return <group ref={ref}>{children}</group>;
}
export function ItemViewer({ want, blade, rank = 0 }: { want: Want; blade?: string; rank?: number }) {
  const spin = useRef({ yaw: 0.9, pitch: 0.25, held: false });
  return (
    <div
      className="h-44 w-full touch-none rounded bg-slate-950"
      data-testid="item-viewer"
      onPointerDown={(e) => { spin.current.held = true; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (!spin.current.held) return; spin.current.yaw += e.movementX * 0.012; spin.current.pitch = Math.max(-1.2, Math.min(1.2, spin.current.pitch + e.movementY * 0.012)); }}
      onPointerUp={() => { spin.current.held = false; }}
      onPointerCancel={() => { spin.current.held = false; }}
    >
      <Canvas gl={babylonGl} dpr={[1, 1.5]} camera={{ position: [0, 0.35, 2.9], fov: 42 }} onCreated={({ gl, camera }) => { gl.setClearColor("#0b1220"); camera.lookAt(0, 0, 0); }}>
        <ambientLight intensity={0.9} />
        <directionalLight position={[2, 3, 3]} intensity={1.6} />
        <directionalLight position={[-3, 1, -2]} intensity={0.6} color={RARITY_HEX[rank]} />
        <Turned spin={spin}><WantModel want={want} blade={blade} /></Turned>
        <mesh position={[0, -1.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.9, 0.96, 48]} />
          <meshBasicMaterial color={RARITY_HEX[rank]} />
        </mesh>
      </Canvas>
    </div>
  );
}

// How much to enlarge a model so that its longest side is about `size` squares (the small ones are tiny beside a figure)
export function lookScale(model: string, size = 0.5): number {
  const b = ITEM_MODELS[model]?.box;
  if (!b) return 1;
  const longest = Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
  return Math.min(8, Math.max(1, size / Math.max(longest, 0.01)));
}
