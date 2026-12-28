// Stairs, ladders, switchbacks, spiral stairs, terraces and rails of the 3D map: the steps of a stairwell, a flight set in a room's floor, the interior kit's stair, an arena's
// tier, a spiral stair and its well, a sloped rail and a ring rail (moved out of LocalMap.tsx on 2026-12-09, the user's go-ahead to split the giant files a piece at a time).
// The code is as it was. LocalMap.tsx imports what it uses from here; this file imports the map's small boxes and heights back from LocalMap.tsx.
import type { ReactNode } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { climbAt, type RoomLayout } from "@shared/logic";
import { WELL_SLAB, switchbackPieces } from "./interiors/architecture";
import { kitStairScale, type InteriorStyle } from "./interiors/modular";
import { modIntParts, useModIntParts } from "./interiors/body";
import { CaveSlab } from "./interiors/CaveRoom";
import { ModIntPiece } from "./roomPieces";
import { BALUSTRADE_HEIGHT, Box, Cyl, LEVEL_H, RAIL, RUSTIC } from "./mapParts";
import { type V3 } from "./LocalMap";

// The steps of a stairwell, or the rungs of a ladder, rising from one end of a room to the other;
// they are looked at, not tapped (the floor under them takes the tap)
// `rock` (a cave's stairs) draws the steps as the cave's rock instead of boxes
export function Ascent({ w, h, toward, up, form, switchback, ramp, onTap, rock, tone, rustic, slab, capped }: { w: number; h: number; toward: "n" | "e" | "s" | "w"; up: number; form: string; switchback?: RoomLayout["switchback"]; ramp?: boolean; onTap?: (x: number, y: number) => void; rock?: { biome: string }; tone?: string; rustic?: boolean; slab?: boolean; capped?: boolean }) {
  if (switchback) return <Switchback w={w} h={h} toward={toward} up={up} low={switchback.low} ramp={ramp} onTap={onTap} rock={rock} tone={tone} rustic={rustic} slab={slab} capped={capped} />;
  const along = toward === "e" || toward === "w" ? w : h;
  const across = toward === "e" || toward === "w" ? h : w;
  const count = Math.max(4, Math.round(along * (form === "ladder" ? 3 : 2.4)));
  const sign = toward === "e" || toward === "s" ? 1 : -1;
  const place = (t: number, height: number): V3 => {
    const d = (toward === "e" || toward === "w" ? w : h) * t * sign + (sign > 0 ? 0 : along);
    return toward === "e" || toward === "w" ? [d, height, h / 2] : [w / 2, height, d];
  };
  const none = () => null;
  return (
    <group>
      {Array.from({ length: count }, (_, i) => {
        const t = (i + 0.5) / count;
        const top = (up * (i + 1)) / count;
        if (form === "ladder") {
          return (
            <mesh key={i} position={place(t, top)} raycast={none}>
              <boxGeometry args={toward === "e" || toward === "w" ? [0.06, 0.06, across * 0.55] : [across * 0.55, 0.06, 0.06]} />
              <meshLambertMaterial color="#c8ccd2" />
            </mesh>
          );
        }
        const size: V3 = toward === "e" || toward === "w" ? [along / count + 0.01, Math.max(0.05, top), across * 0.92] : [across * 0.92, Math.max(0.05, top), along / count + 0.01];
        if (rock) return <CaveSlab key={i} at={place(t, top / 2)} size={size} biome={rock.biome} variant={i} />;
        return (
          <mesh key={i} position={place(t, top / 2)} raycast={none} receiveShadow castShadow>
            <boxGeometry args={size} />
            <meshLambertMaterial color={form === "lift" ? "#5a6b7a" : i % 2 ? "#8b8f96" : "#9aa0a8"} />
          </mesh>
        );
      })}
    </group>
  );
}

// The two flights of a switchback and its landing (a stair block's way up or down a floor, see shared/logic "Stair blocks"): treads
// along each lane at the height the floor is there (climbAt), the landing flat across the far row, and a wall between the flights
// with a rail along it, up to the landing
// (`ramp`: a slope, the pit's ramps: thin slices that read as one surface, in packed earth)
// (`tone`: the slope's colour, packed earth unless given: a round tower's ramps are steel decking)
// (`rustic`: of wood, in a tree or timber village: planks, and a rail and posts between the flights where a plastered wall stood)
// (`slab`: another flight stands under this one in its stairwell: the treads are slabs, open beneath, so that the head of the flight under it is clear; `capped`:
// another stands over it: the wall or rail between the flights stops at the top of its climb, where that one's goes on. interiors/architecture.ts switchbackPieces)
function Switchback({ w, h, toward, up, low, ramp, onTap, rock, tone, rustic, slab, capped }: { w: number; h: number; toward: "n" | "e" | "s" | "w"; up: number; low: 0 | 1; ramp?: boolean; onTap?: (x: number, y: number) => void; rock?: { biome: string }; tone?: string; rustic?: boolean; slab?: boolean; capped?: boolean }) {
  const none = () => null;
  const plan = { width: w, height: h, climb: { toward, levels: 1 }, switchback: { low } };
  const ew = toward === "e" || toward === "w";
  const along = ew ? w : h;
  // (a tap on a tread walks to its square: the floor under the flights is far below it)
  // (a wooden flight is planks on stringers, open under: not a wedge of solid)
  const pieces = switchbackPieces(w, h, toward, up, low, { per: ramp ? 10 : 3, slab: slab || rustic, capped, thick: rustic ? 0.14 : WELL_SLAB });
  const treads = pieces.treads;
  // The stringers under a wooden flight: a log along each lane's edges, from the foot to the turn, with the heights the lane has there
  const beams = !rustic ? [] : [0, 1].flatMap((lane) => [0.08, 0.92].map((off) => {
    const at = (a: number): [number, number] => (ew ? [a, lane + off] : [lane + off, a]);
    const [a0, a1] = [0.05, along - 0.05];
    const [h0, h1] = [Math.max(0.1, climbAt(plan, ...at(a0)) * up - 0.2), Math.max(0.1, climbAt(plan, ...at(a1)) * up - 0.2)];
    const [p0, p1] = [at(a0), at(a1)];
    return { mid: [(p0[0] + p1[0]) / 2, (h0 + h1) / 2, (p0[1] + p1[1]) / 2] as V3, len: Math.hypot(a1 - a0, h1 - h0), tilt: Math.atan2(h1 - h0, a1 - a0) };
  }));
  // The wall between the flights runs from the near end to the landing, as high as the higher flight there and a rail more (or, capped, to the top of the climb)
  const run = along - 1;
  const near = toward === "e" || toward === "s" ? 0 : along;
  const sign = toward === "e" || toward === "s" ? 1 : -1;
  const wall = pieces.wall;
  // (the rail between the flights, of a wooden stair: a post at each square's end and a rail along the slope, as high over the higher flight as a hand rail;
  // capped, the posts stop at the top of the climb and the rails that would pass it are left to the flight over it)
  const divide = Array.from({ length: run + 1 }, (_, i) => {
    const m = near + sign * i;
    const top = Math.max(climbAt(plan, ew ? m : 0.5, ew ? 0.5 : m), climbAt(plan, ew ? m : 1.5, ew ? 1.5 : m)) * up;
    return { m, top, post: capped ? Math.min(top + 1.05, up) : top + 1.05 };
  });
  return (
    <group>
      {treads.map((t, i) => (rock ? (
        <CaveSlab key={i} at={t.at} size={t.size} biome={rock.biome} variant={i} onTap={onTap ? () => onTap(t.sq[0], t.sq[1]) : undefined} />
      ) : (
        <mesh key={i} position={t.at} raycast={onTap ? undefined : none} receiveShadow castShadow onClick={onTap ? (e) => { e.stopPropagation(); if (e.delta <= 8) onTap(t.sq[0], t.sq[1]); } : undefined}>
          <boxGeometry args={t.size} />
          <meshLambertMaterial color={rustic ? (Math.floor(i / 2) % 2 ? RUSTIC.deck2 : RUSTIC.deck) : ramp ? tone ?? "#7a6447" : i % 2 ? "#8b8f96" : "#9aa0a8"} />
        </mesh>
      )))}
      {beams.map((b, i) => (
        <mesh key={`b${i}`} position={b.mid} rotation={ew ? [0, 0, b.tilt] : [-b.tilt, 0, 0]} raycast={none}>
          <boxGeometry args={ew ? [b.len, 0.2, 0.14] : [0.14, 0.2, b.len]} />
          <meshLambertMaterial color={RUSTIC.post} />
        </mesh>
      ))}
      {rustic ? (
        <>
          {divide.map((d, i) => <Box key={`p${i}`} at={ew ? [d.m, d.post / 2, 1] : [1, d.post / 2, d.m]} size={[0.09, d.post, 0.09]} color={RUSTIC.post} />)}
          {divide.slice(1).map((d, i) => {
            const e = divide[i];
            const [a0, a1, h0, h1] = d.m > e.m ? [e.m, d.m, e.top, d.top] : [d.m, e.m, d.top, e.top];
            if (capped && Math.max(h0, h1) + 1.05 > up) return null;
            const tilt = Math.atan2(h1 - h0, a1 - a0);
            const len = Math.hypot(a1 - a0, h1 - h0) + 0.02;
            return (
              <group key={`r${i}`} position={ew ? [(a0 + a1) / 2, (h0 + h1) / 2 + 1, 1] : [1, (h0 + h1) / 2 + 1, (a0 + a1) / 2]} rotation={ew ? [0, 0, tilt] : [-tilt, 0, 0]}>
                <mesh raycast={none}><boxGeometry args={ew ? [len, 0.08, 0.09] : [0.09, 0.08, len]} /><meshLambertMaterial color={RUSTIC.rail} /></mesh>
                <mesh raycast={none} position={[0, -0.4, 0]}><boxGeometry args={ew ? [len, 0.05, 0.05] : [0.05, 0.05, len]} /><meshLambertMaterial color={RUSTIC.rail} /></mesh>
              </group>
            );
          })}
        </>
      ) : wall.map((p, i) => (rock ? <CaveSlab key={`w${i}`} at={p.at} size={p.size} biome={rock.biome} variant={i + 1} /> : <Box key={`w${i}`} at={p.at} size={p.size} color="#c8ccd2" />))}
    </group>
  );
}


// A flight of stairs set in a room's floor, up to a gallery or down from it; where the stairwell is wide enough for two flights (2 by 3
// or more), a switchback: up the first half, round a landing, and back along the second to the floor above. The stairwell lies along its
// longer side (a quarter turn for one that is wider than it is deep)
export function StairsAsset({ w, h, up, rock, kit }: { w: number; h: number; up: boolean; rock?: { biome: string }; kit?: InteriorStyle }) {
  const none = () => null;
  const turned = w > h;
  const [C, L] = turned ? [h, w] : [w, h];
  const switchback = C >= 2 && L >= 3;
  const rise = LEVEL_H / 2;
  // A run of steps across `width`, from z = `from` to z = `to`, rising from `low` to `high`
  const steps = (x0: number, width: number, from: number, to: number, low: number, high: number, n: number, key: string) =>
    Array.from({ length: n }, (_, i) => {
      const top = up ? low + (high - low) * ((i + 1) / n) : 0.04;
      const z = from + (to - from) * ((i + 0.5) / n);
      if (rock) return <CaveSlab key={`${key}${i}`} at={[x0 + width / 2, top / 2 + 0.02, z]} size={[width * 0.9, Math.max(0.04, top), Math.abs(to - from) / n + 0.01]} biome={rock.biome} variant={i} />;
      return (
        <mesh key={`${key}${i}`} position={[x0 + width / 2, top / 2 + 0.02, z]} raycast={none}>
          <boxGeometry args={[width * 0.9, Math.max(0.04, top), Math.abs(to - from) / n + 0.01]} />
          <meshLambertMaterial color={up ? "#9aa0a8" : "#2c3138"} />
        </mesh>
      );
    });
  // A doorway at the foot of a flight and at its top (the user's rule: every flight of stairs has one at each end)
  const frame = (z: number, base: number, key: string) => (
    <group key={key}>
      <Box at={[0.05, base + 1.0, z]} size={[0.07, 2.0, 0.07]} color="#c8ccd2" />
      <Box at={[C - 0.05, base + 1.0, z]} size={[0.07, 2.0, 0.07]} color="#c8ccd2" />
      <Box at={[C / 2, base + 2.0, z]} size={[C, 0.08, 0.08]} color="#c8ccd2" />
    </group>
  );
  const body = switchback ? (
    <>
      {steps(0, C / 2, L, 0.6, 0, rise / 2, Math.max(3, Math.round(L * 1.3)), "a")}
      {/* The landing at the far end, and the second flight rising back to the floor above */}
      {up && <mesh position={[C / 2, rise / 4 + 0.02, 0.3]} raycast={none}><boxGeometry args={[C * 0.9, rise / 2, 0.6]} /><meshLambertMaterial color="#9aa0a8" /></mesh>}
      {steps(C / 2, C / 2, 0.6, L, rise / 2, rise, Math.max(3, Math.round(L * 1.3)), "b")}
      <Box at={[C / 2, 0.45, L / 2]} size={[0.05, 0.9, L]} color="#c8ccd2" />
    </>
  ) : (
    <>
      {/* (in a room of the interior kit, the style's own flight, its foot at the far end as the steps': interiors/modular.ts kitStairScale) */}
      {up && kit ? <KitStair kit={kit} at={[C / 2, 0, L]} scale={kitStairScale(C, L, rise)} fallback={steps(0, C, L, 0, 0, rise, Math.max(3, Math.round(L * 2.4)), "s")} /> : steps(0, C, L, 0, 0, rise, Math.max(3, Math.round(L * 2.4)), "s")}
      {up && frame(L - 0.04, 0, "foot")}
      {up && frame(0.04, rise, "top")}
    </>
  );
  return (
    <group position={turned ? [0, 0, C] : undefined} rotation={turned ? [0, Math.PI / 2, 0] : undefined}>
      {body}
      <Box at={[0.02, 0.45, L / 2]} size={[0.05, 0.9, L]} color="#c8ccd2" />
      <Box at={[C - 0.02, 0.45, L / 2]} size={[0.05, 0.9, L]} color="#c8ccd2" />
    </group>
  );
}

// The interior kit's stair of a style (until the kit is in, the steps)
function KitStair({ kit, at, scale, fallback }: { kit: InteriorStyle; at: V3; scale: [number, number, number]; fallback: ReactNode }) {
  useModIntParts();
  if (!modIntParts()?.[`int_${kit}_stair`]) return <>{fallback}</>;
  return <ModIntPiece name={`int_${kit}_stair`} style={kit} wall="#b9ad96" position={at} scale={scale} />;
}

// An arena's tier (2026-11-02; the user: "Tiers should be mezzanine levels (the arena fighting floor AND combatants MUST remain visible from
// ALL tiers)"): a terrace round the open middle (`well`, the radius of the opening, in squares from the room's middle), a rail along its edge,
// and the outside wall round it, a storey high; the first tier's wall goes on down to the ground (`base`). Drawn in the room's squares.
export function Terrace({ w, h, well, wall, base = 0, onTap }: { w: number; h: number; well: number; wall: string; base?: number; onTap?: (e: ThreeEvent<MouseEvent>) => void }) {
  const out = Math.min(w, h) / 2;
  return (
    <group position={[w / 2, 0, h / 2]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow onClick={onTap}>
        <ringGeometry args={[well, out, 96, 1]} />
        <meshLambertMaterial color="#6f6a61" />
      </mesh>
      {/* The slab's edge over the open middle, and its underside */}
      <mesh position={[0, -0.12, 0]} raycast={() => null}>
        <cylinderGeometry args={[well, well, 0.28, 96, 1, true]} />
        <meshLambertMaterial color="#59544c" side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.26, 0]} raycast={() => null}>
        <ringGeometry args={[well, out, 96, 1]} />
        <meshLambertMaterial color="#4a463f" />
      </mesh>
      <RingRail r={well + 0.12} h={BALUSTRADE_HEIGHT} />
      {/* The outside wall, a storey high (the first tier's down to the ground) */}
      <mesh position={[0, (LEVEL_H - base) / 2, 0]} raycast={() => null}>
        <cylinderGeometry args={[out, out, LEVEL_H + base, 96, 1, true]} />
        <meshLambertMaterial color={wall} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
// A rail round a circle: posts every square or so, a top rail and a lower one (as the Balustrade's, bent round)
// A round tower's spiral stair (shared/logic "Round towers"): a turn and a quarter of treads round a steel post, rising a floor, with a rail along their
// outer ends. It stands on the 2 by 2 squares in the middle of the drum (`spiralSpot`); drawn from the middle of them.
export function SpiralStair({ up = LEVEL_H, r = 0.95, tone = "#9aa0a8" }: { up?: number; r?: number; tone?: string }) {
  const none = () => null;
  const N = 18;
  const turn = Math.PI * 2.5;
  const treads = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * turn;
    const y = ((i + 1) / N) * up;
    return { a, y };
  });
  return (
    <group>
      <Cyl at={[0, up / 2, 0]} r={0.09} h={up} color="#7b8794" />
      {treads.map(({ a, y }, i) => (
        <group key={i} position={[0, y, 0]} rotation={[0, -a, 0]}>
          <mesh position={[(r + 0.08) / 2, -0.03, 0]} raycast={none} castShadow receiveShadow>
            <boxGeometry args={[r - 0.04, 0.06, 0.36]} />
            <meshLambertMaterial color={i % 2 ? tone : "#8b8f96"} />
          </mesh>
          <mesh position={[r - 0.04, 0.45, 0]} raycast={none}>
            <cylinderGeometry args={[0.025, 0.025, 0.9, 6]} />
            <meshLambertMaterial color={RAIL} />
          </mesh>
        </group>
      ))}
      {treads.slice(1).map(({ a, y }, i) => {
        // (the rail from the top of one tread's post to the next)
        const [p, q] = [treads[i], { a, y }];
        const [x0, z0, x1, z1] = [Math.cos(p.a) * (r - 0.04), Math.sin(p.a) * (r - 0.04), Math.cos(q.a) * (r - 0.04), Math.sin(q.a) * (r - 0.04)];
        const run = Math.hypot(x1 - x0, z1 - z0);
        const dy = q.y - p.y;
        return (
          <group key={`rail${i}`} position={[(x0 + x1) / 2, (p.y + q.y) / 2 + 0.9, (z0 + z1) / 2]} rotation={[0, -Math.atan2(z1 - z0, x1 - x0), Math.atan2(dy, run)]}>
            <mesh raycast={none}>
              <boxGeometry args={[Math.hypot(run, dy) + 0.02, 0.04, 0.05]} />
              <meshLambertMaterial color={RAIL} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
// The top of a spiral stair coming up through the floor (the floor of a round tower that has no floor over it): the dark of the well and a rail round
// its far half, the near half (where the way down is stepped onto) left open
export function SpiralWell({ r = 0.95 }: { r?: number }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} raycast={() => null}>
        <ringGeometry args={[0.1, r, 32]} />
        <meshBasicMaterial color="#15181c" />
      </mesh>
      <Cyl at={[0, 0.45, 0]} r={0.09} h={0.9} color="#7b8794" />
      {/* (the far, north half of the rail: the arc from west round to east) */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, BALUSTRADE_HEIGHT, 0]} raycast={() => null}>
        <torusGeometry args={[r + 0.04, 0.04, 6, 24, Math.PI]} />
        <meshLambertMaterial color={RAIL} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = Math.PI + (i / 4) * Math.PI;
        return <Cyl key={i} at={[Math.cos(a) * (r + 0.04), BALUSTRADE_HEIGHT / 2, Math.sin(a) * (r + 0.04)]} r={0.03} h={BALUSTRADE_HEIGHT} color={RAIL} />;
      })}
    </group>
  );
}
// A rail along a side of a way between floors that is open to the sky (a round tower's ramps, shared/logic "Round towers"), at the height the floor is
// along that side: posts and a top rail that climb with it. `a` and `b` are the run along the side, in squares from its start.
export function SlopedRail({ plan, side, a, b, up, color = RAIL }: { plan: Pick<RoomLayout, "width" | "height" | "climb" | "switchback">; side: "n" | "e" | "s" | "w"; a: number; b: number; up: number; color?: string }) {
  const none = () => null;
  const ew = side === "n" || side === "s";
  const inset = 0.06;
  // (a point on the side, `u` along it: on the plan, and the floor's height just inside it)
  const at = (u: number): [number, number] => (side === "n" ? [u, inset] : side === "s" ? [u, plan.height - inset] : side === "w" ? [inset, u] : [plan.width - inset, u]);
  const floor = (u: number) => {
    const [x, z] = at(u);
    return climbAt(plan as RoomLayout, Math.min(plan.width - 0.01, Math.max(0.01, x)), Math.min(plan.height - 0.01, Math.max(0.01, z))) * up;
  };
  const n = Math.max(1, Math.round((b - a) / 0.5));
  const us = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const H = BALUSTRADE_HEIGHT;
  return (
    <group>
      {us.filter((_, i) => i % 2 === 0 || i === n).map((u) => {
        const [x, z] = at(u);
        return <Box key={`p${u}`} at={[x, floor(u) + H / 2, z]} size={[0.05, H, 0.05]} color={color} />;
      })}
      {us.slice(1).map((u, i) => {
        const u0 = us[i];
        const [x0, z0] = at(u0);
        const [x1, z1] = at(u);
        const [h0, h1] = [floor(u0), floor(u)];
        const run = Math.hypot(x1 - x0, z1 - z0);
        const tilt = Math.atan2(h1 - h0, run);
        return (
          <group key={`r${u}`} position={[(x0 + x1) / 2, (h0 + h1) / 2 + H, (z0 + z1) / 2]} rotation={ew ? [0, 0, tilt] : [-tilt, 0, 0]}>
            <mesh raycast={none}>
              <boxGeometry args={ew ? [Math.hypot(run, h1 - h0) + 0.01, 0.05, 0.06] : [0.06, 0.05, Math.hypot(run, h1 - h0) + 0.01]} />
              <meshLambertMaterial color={color} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

export function RingRail({ r, h }: { r: number; h: number }) {
  const posts = Math.max(12, Math.round((Math.PI * 2 * r) / 1.1));
  return (
    <group>
      {Array.from({ length: posts }, (_, i) => {
        const a = (i / posts) * Math.PI * 2;
        return <Cyl key={i} at={[Math.cos(a) * r, h / 2, Math.sin(a) * r]} r={0.035} h={h} color="#aeb4bb" />;
      })}
      {[h, h * 0.45].map((y) => (
        <mesh key={y} rotation={[Math.PI / 2, 0, 0]} position={[0, y, 0]} raycast={() => null}>
          <torusGeometry args={[r, y === h ? 0.045 : 0.025, 6, Math.max(48, posts * 2)]} />
          <meshLambertMaterial color="#c8ccd2" />
        </mesh>
      ))}
    </group>
  );
}
