// The turn-based fights on the 3D map: on the floor of a room or in the street (FightScene, DuelPieces), a bout of the pit, and between ships (SpaceScene). Moved out of
// LocalMap.tsx on 2026-12-28.
import { useRef, useState, useEffect, useLayoutEffect, useMemo, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Text, Billboard, Line, Stars } from "@react-three/drei";
import * as THREE from "three";
import { create } from "zustand";
import { useCombat, useShipFight, attackPlan, cannotAct, pickTarget, reachable, onPartySide, parseKey, spanOf, squaresApart, areaSquares, type Combatant, type Step } from "@/lib/stores/useCombat";
import { shipReach, SHIP_FACINGS, type RoomAsset } from "@shared/logic";
import { Probe, Rig } from "./GalaxyMap";
import { floorOf, tokenOf, SIDE_COLORS } from "./sprites";
import { facing } from "./interiors/packs";
import { useView, type AimPlan } from "./interiors/aim";
import { KNEEL_CLIP, RELOAD_CLIP, USE_CLIP, beginSwing, castKindOf, castLineOf, castOf, type CastSeenAs, parryBlow, kickOf, motion, nowSeconds, tracker, turnStep, turnPace, turnStyleOf, type Motion, type TurnStyle, type Turning, seatState } from "./interiors/limbs";
import { ViewRig } from "./interiors/ViewRig";
import { monstrous } from "@shared/logic/shooter";
import { shotLookOf, shotColorOf, powerElementOf, powerGadgetOf } from "./interiors/weapons";
import { useFx, FxLayer, type FxField } from "./vfx";
import { BOUT_FIGHT, BOUT_LENGTH, blowsOf, blowTime, matchState, PIT_CROWD_SPECIES as CROWD_SPECIES, type Match } from "@shared/logic/pitbets";
import { Sea, GlowLights, Scatter, useQuality, type Placed } from "./siteAssets";
import { Figure, turnOf } from "./models";
import { figureTop } from "./creatureModels";
import { Furniture } from "./furniture";
import { ShipModel } from "./shipModels";
import { hue } from "./kit";
import { useClock, minuteNow, type V3, Box, STEEL, isLarge, riderSeat, Hit, Turner, LEVEL_H, ring } from "./mapParts";
import { Glide, RoomShell } from "./roomShell";
import { useTalkWorld, Posture } from "./townsfolk";

// A lit square's colour by how it is reached: walked (green), jumped, climbed or flown to (blue), or a fall at the end (orange)
const stepColor = (step: Step) => (step.fall ? "#fb923c" : step.how && /^(jump|climb|hook|fly)$/.test(step.how) ? "#38bdf8" : "#4ade80");

// The square the party stands on in the building it is in or in front of, on the building's
// grid of 5-foot squares. Kept outside the scene so that a fight starts and ends where they stand.
export const usePartySpot = create<{ areaId: string | null; x: number; y: number; stand: (areaId: string, x: number, y: number) => void }>((set) => ({
  areaId: null,
  x: 0,
  y: 0,
  stand: (areaId, x, y) => set({ areaId, x, y }),
}));
// The motions of a turn-based fight's figures, by combatant: each is ready for the fight, and the log says who attacks (a shot's kick, a blade's
// strike) and who is hit (a flinch). An attack's line begins with the attacker's name ("X attacks Y with ...", "X hits Y with ..."); `shoot`
// is told of each attack, who made it at whom with what and whether it hit, to draw the shot (2026-12-06)
// (2026-12-03) Each fighter's figure reports where its parts are (Motion.track), and one that attacks keeps its weapon on the one it attacked last:
// its muzzle on that one's chest (Motion.aimAt; the figure brings it there, interiors/limbs.ts aimStep)
type ShotSeen = (who: Combatant, at: Combatant, weapon: string, hit: boolean) => void;
type CastSeen = (who: Combatant, at: Combatant, cast: CastSeenAs) => void;
function useFightMotions(combatants: Combatant[], shoot?: ShotSeen, casts?: CastSeen) {
  const map = useRef(new Map<string, { current: Motion }>());
  const aims = useRef(new Map<string, string>());
  const shot = useRef(shoot);
  shot.current = shoot;
  const spell = useRef(casts);
  spell.current = casts;
  const of = (id: string | number) => {
    let m = map.current.get(String(id));
    if (!m) { m = { current: motion({ ready: true, track: tracker() }) }; map.current.set(String(id), m); }
    return m;
  };
  useFrame(() => {
    for (const [id, target] of aims.current) {
      const m = map.current.get(id)?.current;
      const t = map.current.get(target)?.current.track;
      if (m && t && t.at >= 0) (m.aimAt ??= new THREE.Vector3()).copy(t.chest);
    }
  });
  const people = useRef(combatants);
  people.current = combatants;
  useEffect(() => {
    let seen = useCombat.getState().combatLog.length;
    return useCombat.subscribe((st) => {
      if (st.combatLog.length < seen) seen = 0;
      const lines = st.combatLog.slice(seen);
      seen = st.combatLog.length;
      const now = nowSeconds();
      const byLength = [...people.current].sort((a, b) => b.name.length - a.name.length);
      for (const line of lines) {
        const who = byLength.find((c) => line.startsWith(`${c.name} `));
        // (2026-12-11) A power cast: the caster's own gesture for what it is (limbs.ts castKindOf), and the one it is cast on reacts as it lands: a flinch from what hurts or
        // afflicts it, a stagger back from what throws or pulls it
        const cast = who ? castLineOf(line, who.name) : null;
        if (who && cast) {
          const power = (who.powers ?? []).find((p) => p.name === cast.power);
          const cm = of(who.id).current;
          cm.act = "cast";
          cm.actAt = now;
          cm.actFor = 0.55;
          cm.cast = castKindOf({ name: cast.power, tradition: power?.tradition, kind: power?.motion ? (power.motion.way === "toward" ? "pull" : "push") : power?.kind === "heal" ? "heal" : power?.kind === "buff" ? "buff" : power?.kind === "condition" ? "restrain" : undefined });
          const target = byLength.find((c) => c.id !== who.id && cast.rest.includes(c.name));
          spell.current?.(who, target ?? who, castOf(line, who)!);
          if (target) {
            if (/fails the save|takes \d+|hits for \d+|\bis (thrown|pulled)\b/.test(cast.rest)) of(target.id).current.hitAt = now + 0.45;
            if (/\bis (thrown|pulled)\b/.test(cast.rest)) of(target.id).current.blastAt = now + 0.45;
          }
          continue;
        }
        // (2026-12-24) Reloading and using what is in the pack, motion-captured (interiors/limbs.ts): the reload; kneeling over one who is down to bring them round; a
        // hand put out to the thing otherwise (a medpac on one standing, a stim, an oil on the blade). Set afresh each time, so a second reload plays again
        const done = who ? line.slice(who.name.length) : "";
        const chore = / reloads /.test(done.slice(0, 9)) ? RELOAD_CLIP : /^ uses .+ on .+(back on their feet|who is stable again)/.test(done) ? KNEEL_CLIP : /^ (uses .+ on .+: \d+ hit points|takes .+: a high|applies .+ to |coats )/.test(done) ? USE_CLIP : undefined;
        // (once through: the kneel is baked as a loop)
        if (who && chore) { of(who.id).current.clip = { name: chore, at: now, loop: false }; continue; }
        if (!who || !/^\S.*? (attacks|hits|fires|sprays|unloads on|swings|strikes|slashes|shoots) /.test(line.slice(0, who.name.length + 16))) continue;
        const m = of(who.id).current;
        m.firedAt = now;
        beginSwing(m, now);
        m.kick = kickOf(who.rangedWeapon ?? "", 0);
        const rest = line.slice(who.name.length);
        const named = byLength.find((c) => c.id !== who.id && rest.includes(` ${c.name}`));
        if (named) aims.current.set(String(who.id), String(named.id));
        const struck = / hits /.test(rest.slice(0, 7)) ? named : undefined;
        if (struck) of(struck.id).current.hitAt = now + 0.2;
        // (2026-12-05) one the attack misses meets it: a blade with its form's guard moves (a double blade's spins), any other weapon raised to it, as it
        // lands (interiors/limbs.ts parryBlow); a figure with nothing to meet it with just stands
        else if (named) parryBlow(of(named.id).current, now + 0.4);
        // (the one aimed at is named before " with ", the weapon after it: "X hits Y (note) with W for 7 damage", "X attacks Y with W (notes)
        // but misses", "X attacks Y with W, but Y uses Parry (+3 AC): miss.")
        const weapon = / with (.+?)(?: for \d| \(|, but | but |\.$)/.exec(rest)?.[1];
        const aimed = weapon ? byLength.find((c) => c.id !== who.id && rest.slice(0, rest.indexOf(" with ")).includes(` ${c.name}`)) : undefined;
        if (weapon && aimed && /^ (attacks|hits) /.test(rest)) shot.current?.(who, aimed, weapon, !!struck);
      }
    });
  }, []);
  return of;
}
// A ranged attack's shot in a fight taken a turn at a time: it flies from the one who made it to the one aimed at, drawn as its weapon's
// (interiors/weapons.ts shotLookOf: a sniper's streak, an ion bolt's crackle, a creature's spat glob), and strikes, or flies past by the roll
// and on; slower than a real bolt, so that it is seen. `feet` is where a combatant stands in the scene (2026-12-06; vfx.tsx, a square 5 feet)
function fightShot(fx: FxField, feet: (c: Combatant) => [number, number, number], who: Combatant, at: Combatant, weapon: string, hit: boolean) {
  const own = (who.profile?.attacks ?? []).find((a) => a.name === weapon);
  const ranged = own ? own.ranged : weapon === who.rangedWeapon || (weapon === "Attack" && !!who.rangedDice);
  if (!ranged) return;
  const type = (own?.damageType ?? (weapon === who.rangedWeapon ? who.rangedType : undefined) ?? "energy").toLowerCase();
  const look = shotLookOf(weapon, type, { natural: !who.isPlayer && monstrous(who) });
  const chest = (c: Combatant): [number, number, number] => {
    const [x, y, z] = feet(c);
    return [x, y + (isLarge(c.size) ? 1.5 : 1), z];
  };
  const from = chest(who);
  let to = chest(at);
  if (!hit) {
    const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
    const d = Math.hypot(dx, dz) || 1;
    const side = (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.3);
    to = [to[0] + (dx / d) * 4 - (dz / d) * side, to[1] + (Math.random() - 0.3) * 0.6, to[2] + (dz / d) * 4 + (dx / d) * side];
  }
  fx.tracer(look, from, to, shotColorOf(look, !onPartySide(who)), { hit, speed: 45, most: 0.7 });
}
// A power cast in a turn-based fight, seen: from the caster's hand to the one it is cast on (the caster, when the log names no one)
function fightCast(fx: FxField, feet: (c: Combatant) => [number, number, number], who: Combatant, at: Combatant, cast: CastSeenAs) {
  const chest = (c: Combatant): [number, number, number] => {
    const [x, y, z] = feet(c);
    return [x, y + (isLarge(c.size) ? 1.1 : 0.7), z];
  };
  fx.power(powerElementOf(cast), chest(who), chest(at), { radius: cast.radius, gadget: powerGadgetOf(cast) });
}

// A fighter who moves walks to the new square (2026-10-26; before, they were put there at once and never took a step): at `pace` squares
// a second, turned the way they go, then to `face`; their legs move with it (models.tsx Mover). A deployed droideka steps slowly.
// One put far away (a fight starting, a jump) is set there at once.
// (2026-11-29, the user: "We need to enhance turning animations for monsters/creatures": the fighters had `turn` off and slid from square to square
// facing one way. They turn now as a body does (interiors/limbs.ts turnStep), a creature at its own rates by its size (`style`: models.tsx turnOf), a
// person quickly; while a creature still faces well away from where it steps it turns on the spot first (turnPace); standing, each faces `face`.)
const PERSON_TURN = turnStyleOf(1.8, 0.25);
// The way a fighter faces while standing: the nearest of the other side still on their feet (a monster squares up to the party), else the way their side faced
const faceOf = (c: Combatant, all: Combatant[]): number => {
  const mine = onPartySide(c);
  let best: Combatant | undefined;
  let far = Infinity;
  for (const o of all) {
    if (o === c || o.fled || o.hp <= 0 || onPartySide(o) === mine) continue;
    const d = Math.hypot((o.x ?? 0) - (c.x ?? 0), (o.y ?? 0) - (c.y ?? 0));
    if (d < far) { far = d; best = o; }
  }
  return best ? Math.atan2((best.x ?? 0) - (c.x ?? 0), (best.y ?? 0) - (c.y ?? 0)) : mine ? Math.PI / 2 : -Math.PI / 2;
};
function Stepper({ x, y, z = 0, pace = 4, face = 0, turn: turns = true, style, children }: { x: number; y: number; z?: number; pace?: number; face?: number; turn?: boolean; style?: TurnStyle; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const turn = useRef<THREE.Group>(null);
  const to = useMemo(() => new THREE.Vector3(), []);
  const turning = useRef<Turning | null>(null);
  // (the facing is set once, not by the prop on each render: the frame turns it from there)
  useLayoutEffect(() => { if (turn.current) turn.current.rotation.y = face; }, []);
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const dt = Math.min(delta, 0.1);
    to.set(x, z, y);
    const far = g.position.distanceTo(to);
    const r = turn.current;
    let keep = 1;
    if (r && turns && g.userData.placed && far <= 12) {
      const want = far > 0.05 ? Math.atan2(to.x - g.position.x, to.z - g.position.z) : face;
      const t = turnStep(turning.current ?? { yaw: r.rotation.y, rate: 0 }, want, dt, style ?? PERSON_TURN);
      turning.current = t;
      r.rotation.y = t.yaw;
      if (style && far > 0.05) keep = turnPace(t, want);
    } else turning.current = null;
    if (far > 12 || !g.userData.placed) {
      g.position.copy(to);
      g.userData.placed = true;
    } else if (far > 0.001 && keep > 0) g.position.lerp(to, Math.min(1, (dt * pace * keep) / far));
  });
  return <group ref={group}><group ref={turn}>{children}</group></group>;
}
const isDroideka = (name = "") => /droideka|destroyer droid/i.test(name);

// Whether the character can pick a piece of the ground out for a power to move: they know a
// power that moves objects, and it is loose furniture (on a district's streets, only the crates
// set out as cover: what stands on the roofs is drawn from the world and stays put in a fight)
function usePickable(): (a: RoomAsset) => boolean {
  const mover = useCombat((state) => state.combatants.find((c) => c.isPlayer)?.powers?.some((p) => p.motion && !p.motion.rider && p.motion.objects));
  const district = useCombat((state) => !!state.arena.district);
  return (a) => !!mover && a.kind === "furniture" && !a.side && !a.height && (!district || a.id.startsWith("crate-"));
}

// The outline of a piece picked out for a power to move
function Picked({ asset, high = 0 }: { asset: RoomAsset; high?: number }) {
  const y = high + 0.06;
  const [x0, z0, x1, z1] = [asset.x - 0.05, asset.y - 0.05, asset.x + asset.w + 0.05, asset.y + asset.h + 0.05];
  return <Line points={[[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0, y, z0]]} color="#7dd3fc" lineWidth={3} />;
}

// ---------------------------------------------------------------------------------------------
// A fight on a district's own map (the streets, the roofs and the catwalks, all of it in sight):
// the squares the character can reach are lit at their height, everyone stands on theirs with a
// bar of hit points, and a tap on a lit square moves there and a tap on an enemy picks it out.
// ---------------------------------------------------------------------------------------------

export function DuelPieces({ ground = () => 0, pad = () => 0 }: { ground?: (x: number, z: number) => number; pad?: (x: number, z: number) => number }) {
  const { combatants, currentTurn, arena, targetId, moveTo, setTarget, objectId, setObject } = useCombat();
  const fx = useFx(1.524);
  const feet = (c: Combatant): [number, number, number] => [(c.x ?? 0) + 0.5, high(c.z, (c.x ?? 0) + 0.5, (c.y ?? 0) + 0.5), (c.y ?? 0) + 0.5];
  const motionOf = useFightMotions(combatants, (who, at, weapon, hit) => fightShot(fx, feet, who, at, weapon, hit), (who, at, cast) => fightCast(fx, feet, who, at, cast));
  const pickable = usePickable();
  const picked = objectId ? arena.assets.find((a) => a.id === objectId) : undefined;
  const current = combatants[currentTurn];
  const player = combatants.find((c) => c.isPlayer);
  const playerTurn = !!current?.isPlayer && (player?.hp ?? 0) > 0 && !cannotAct(player!);
  const target = player ? pickTarget(combatants, player, targetId) : undefined;
  // (2026-12-27) The squares an area power would take in, while its button is pointed at (useCombat areaPreview, areaSquares)
  const preview = useCombat((s) => s.areaPreview);
  const previewArea = preview !== null && preview !== undefined && player ? player.powers?.[preview]?.area : undefined;
  const previewSquares = previewArea && player && target ? areaSquares(arena, player, target, previewArea) : [];
  const steps = playerTurn && player ? reachable(arena, combatants, player) : new Map<string, Step>();
  const plan = player && target ? attackPlan(arena, combatants, player, target, player.rangedDice ? "ranged" : "melee") : undefined;
  // (how high a level is; the street level stands on the open ground at the point x, y of the street: shared/logic districtGround)
  // (an upper level is a floor of the building there, at the level the building stands at on the rolling land: padAt)
  const high = (z: number | undefined, x: number, y: number) => (z ? z * LEVEL_H + pad(x, y) : ground(x, y));
  return (
    <>
      <FxLayer field={fx} />
      {/* The crates set out on the street as cover, which a power can shove or hurl */}
      {arena.assets.filter((a) => a.id.startsWith("crate-")).map((a) => (
        <Glide key={a.id} x={a.x} y={a.y} z={high(a.z, a.x + a.w / 2, a.y + a.h / 2)}>
          <Furniture name={a.name} w={a.w} h={a.h} seed={hue(a.id)} />
          {pickable(a) && <Hit at={[a.w / 2, 0.5, a.h / 2]} size={[a.w, 1, a.h]} onTap={() => setObject(objectId === a.id ? null : a.id)} label={a.name} />}
        </Glide>
      ))}
      {picked && <Picked asset={picked} high={high(picked.z, picked.x + picked.w / 2, picked.y + picked.h / 2)} />}
      {Array.from(steps.entries()).filter(([, step]) => step.cost > 0).map(([k, step]) => {
        const { x, y, z } = parseKey(k);
        return (
          <mesh key={k} rotation={[-Math.PI / 2, 0, 0]} position={[x + 0.5, high(z, x + 0.5, y + 0.5) + 0.05, y + 0.5]} onClick={(e) => { e.stopPropagation(); if (e.delta <= 8) moveTo(x, y, z); }}>
            <planeGeometry args={[0.9, 0.9]} />
            <meshBasicMaterial color={stepColor(step)} transparent opacity={0.35} depthWrite={false} />
          </mesh>
        );
      })}
      {previewSquares.map(([x, y]) => (<mesh key={`ap${x},${y}`} position={[x + 0.5, high(target?.z, x + 0.5, y + 0.5) + 0.04, y + 0.5]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.92, 0.92]} /><meshBasicMaterial color="#f59e0b" transparent opacity={0.35} depthWrite={false} /></mesh>))}
      {player && target && target.hp > 0 && (
        <Line
          points={[[(player.x ?? 0) + 0.5, high(player.z, (player.x ?? 0) + 0.5, (player.y ?? 0) + 0.5) + 1.1, (player.y ?? 0) + 0.5], [(target.x ?? 0) + 0.5, high(target.z, (target.x ?? 0) + 0.5, (target.y ?? 0) + 0.5) + 1.1, (target.y ?? 0) + 0.5]]}
          color={plan && (!plan.possible || plan.cover.blocked) ? "#6b7280" : plan?.cover.bonus ? "#fbbf24" : "#f87171"}
          lineWidth={2}
          dashed
          dashSize={0.3}
          gapSize={0.2}
        />
      )}
      {combatants.filter((c) => !c.fled).map((c) => {
        const down = c.hp <= 0;
        const large = isLarge(c.size);
        const side = c.isPlayer ? SIDE_COLORS.player : c.ally ? SIDE_COLORS.friendly : SIDE_COLORS.hostile;
        return (
          <Stepper key={String(c.id)} x={(c.x ?? 0) + spanOf(c.size) / 2} y={(c.y ?? 0) + spanOf(c.size) / 2} z={high(c.z, (c.x ?? 0) + spanOf(c.size) / 2, (c.y ?? 0) + spanOf(c.size) / 2)} pace={isDroideka(c.name) ? 1.2 : 4} turn={!c.isPlayer && !down} face={faceOf(c, combatants)} style={turnOf(tokenOf({ name: c.name, role: c.role, creature: c.creature, isPlayer: c.isPlayer, forceUser: c.role === "force" }), c.name, c.creature, c.size)}>
            {/* (2026-12-27, mounted combat) the beast under a rider in the saddle, the rider on its back: useCombat Combatant.mounted */}{c.mounted && c.mounted.hp > 0 && !down && <group rotation={c.isPlayer ? [0, Math.PI / 2, 0] : [0, 0, 0]}><Figure kind="beast" ring={side} name={c.mounted.name} large={isLarge(c.mounted.size)} size={c.mounted.size} ridden /></group>}<group rotation={c.isPlayer ? [0, Math.PI / 2, 0] : [0, 0, 0]} position={[0, !down && swimmerIn(arena.floor, c) ? SWIM_FIGHT_Y : c.mounted && c.mounted.hp > 0 && !down ? riderSeat(c.mounted) : 0, 0]}>
              <Posture to={!down && swimmerIn(arena.floor, c) ? 3 : !down && (c.braced || (c.conditions ?? []).some((x) => /^prone$/i.test(x.name))) ? 2 : 0} act={motionOf(c.id)} down={down} who={String(c.id)}><Figure kind={tokenOf({ name: c.name, role: c.role, creature: c.creature, isPlayer: c.isPlayer, forceUser: c.role === "force" })} ring={side} name={c.name} large={large} marker={c.isPlayer && !down} species={c.species} role={c.role} creature={c.creature} size={c.size} player={!!c.isPlayer} fighting /></Posture>
            </group>
            {!down && current?.id === c.id && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}><ringGeometry args={[0.5, 0.58, 28]} /><meshBasicMaterial color="#fde047" /></mesh>}
            {!down && target?.id === c.id && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}><ringGeometry args={[0.62, 0.7, 4]} /><meshBasicMaterial color="#f87171" /></mesh>}
            {!down && (
              <Billboard position={[0, figureTop(tokenOf({ name: c.name, role: c.role, creature: c.creature, isPlayer: c.isPlayer, forceUser: c.role === "force" }), c.name, c.size, large) + 0.65, 0]}>
                <mesh><planeGeometry args={[0.9, 0.1]} /><meshBasicMaterial color="#111111" /></mesh>
                <mesh position={[-0.45 * (1 - Math.max(0, Math.min(1, c.hp / c.maxHp))), 0, 0.001]}><planeGeometry args={[0.9 * Math.max(0.001, Math.min(1, c.hp / c.maxHp)), 0.1]} /><meshBasicMaterial color={onPartySide(c) ? "#4ade80" : "#f87171"} /></mesh>
                <Text position={[0, 0.24, 0]} fontSize={0.24} color={side} anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#000000">{c.name}</Text>
              </Billboard>
            )}
            {!down && !onPartySide(c) && <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={() => setTarget(c.id)} label={c.name} />}
          </Stepper>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// A fight, on the floor it is fought on: the room as planned, or open ground. Everyone stands
// on their square; on the player's turn the squares they can reach are lit, a tap on one moves
// there and a tap on an enemy picks it out.
// ---------------------------------------------------------------------------------------------

// On a wide screen the combat panel (PlayCombat: 20rem at the left, 0.5rem in) lies over the left of the map, where the party usually
// comes in: the fight is drawn centred in the part of the map beside it (a view offset, so that taps and the probe stay exact).
// 2026-10-26: taps on the character's squares landed on the panel.
const COMBAT_PANEL_PX = 336;
function BesidePanel() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  // (the renderer gives the camera its plain shape again when the picture is made sharper or coarser: the offset is set anew then, or the fight is stretched)
  const dpr = useThree((s) => s.viewport.dpr);
  useEffect(() => {
    const wide = typeof window !== "undefined" && window.innerWidth >= 768 && size.width > COMBAT_PANEL_PX * 1.6;
    if (!wide) return;
    camera.setViewOffset(size.width + COMBAT_PANEL_PX, size.height, 0, 0, size.width, size.height);
    camera.updateProjectionMatrix();
    return () => {
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
    };
  }, [camera, size.width, size.height, dpr]);
  return null;
}

// The crowd round a bout of the pit (2026-11-02; the user: pit fighting "should take place in a physical arena"): the arena's stands, three
// rows of tiers round the fight's floor (siteAssets arena_tier_<row>), with spectators on them cheering (limbs.ts "cheer"); drawn round the
// fight's own squares, outside its walls
const STAND_ROWS = 3;
const STAND_STEP = 0.45;
function PitCrowd({ width, height }: { width: number; height: number }) {
  const ring = useMemo(() => {
    const out: { x: number; y: number; row: number }[] = [];
    for (let y = -STAND_ROWS - 1; y < height + STAND_ROWS + 1; y++) for (let x = -STAND_ROWS - 1; x < width + STAND_ROWS + 1; x++) {
      const out_ = Math.max(-1 - x, x - width, -1 - y, y - height);
      if (out_ >= 0 && out_ < STAND_ROWS) out.push({ x, y, row: out_ });
    }
    return out;
  }, [width, height]);
  const crowd = useMemo(() => ring.filter((_, i) => (i * 7919) % 11 < 1).slice(0, 22).map((q, i) => ({ ...q, species: CROWD_SPECIES[i % CROWD_SPECIES.length], seat: { current: { ...seatState(), stand: "cheer" as const } } })), [ring]);
  return (
    <>
      <Scatter placed={ring.map((q): Placed => ({ key: `arena_tier_${q.row}`, x: q.x + 0.5, y: q.y + 0.5, rot: 0, scale: 1, v: (q.x * 7 + q.y * 3 + 30) % 3 }))} biome="desert" />
      {crowd.map((q, i) => (
        <group key={i} position={[q.x + 0.5, (q.row + 1) * STAND_STEP, q.y + 0.5]} rotation={[0, Math.atan2(width / 2 - (q.x + 0.5), height / 2 - (q.y + 0.5)), 0]}>
          <Figure kind={tokenOf({ name: "Spectator", role: "spectator" })} ring="#6b7280" species={q.species} role="spectator" seat={q.seat} />
        </group>
      ))}
    </>
  );
}

// In a fight on open water (2026-11-02, the user: "Party members should be drawn swimming if the environment requires it"): whoever is on foot swims, as on
// the map (a crawl when they move, treading water when they stand), low in the water; beasts and droids are drawn as they are
const SWIM_FIGHT_Y = 0.15;
const swimmerIn = (floor: string | undefined, c: { hp: number; name: string; creature?: string; role?: string }) =>
  floor === "sea" && c.hp > 0 && !/beast|droid|construct/i.test(c.creature ?? "") && !/droid|wildlife|beast/i.test(c.role ?? "") && !isDroideka(c.name);
// A bout of the arena's weekend card, fought on its floor by the clock (shared/logic/pitbets.ts; 2026-11-02, the user: "we also need NPC fights in the
// arena, these should be at regular intervals and accurately reflected in the betting options"). While the clock is within a bout's half hour its two
// fighters are in the pit: they come in from the ramps and fight the bout the bets are paid by, blow by blow (pitbets.ts `blowsOf`: the same dice as its
// result): each steps in and strikes on its turn, the other is hurt or turns it, their hit points over their heads, until one goes down for good.
// Before and after, the floor is empty of them.
export function PitBout({ arena, width, height }: { arena: string; width: number; height: number }) {
  const matches = useTalkWorld((s) => s.matches);
  const minute = useClock((c) => Math.floor(c.minutes));
  const live = matches.find((m) => m.arena === arena && matchState(m, minute) === "live");
  return live ? <PitBoutFight key={live.id} match={live} width={width} height={height} /> : null;
}
export function PitBoutFight({ match, width, height }: { match: Match; width: number; height: number }) {
  const spots = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const bodies = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)];
  const motions = [useRef<Motion>(motion({ ready: true })), useRef<Motion>(motion({ ready: true }))];
  const blows = useMemo(() => blowsOf(match), [match.id]);
  const played = useRef(-1);
  // (the blow before the one being fought is what the bars show)
  const [shown, setShown] = useState(-1);
  const [cx, cz] = [width / 2, height / 2];
  const fighters = [match.a, match.b];
  const looks = fighters.map((f) => ({ kind: tokenOf({ name: f.stock, role: f.kind === "beast" ? "wildlife" : "pit fighter", creature: f.kind === "beast" ? "beast" : "humanoid" }), large: isLarge(f.size) }));
  // How far from the middle each stands when they face each other: a big beast needs the room
  const stand = Math.min(width / 2 - 1, 0.75 + (/huge|gargantuan/i.test(fighters.map((f) => f.size).join(" ")) ? 1.1 : looks.some((l) => l.large) ? 0.55 : 0));
  const over = shown >= blows.length - 1;
  useFrame((state, dt) => {
    const now = nowSeconds();
    const t = state.clock.elapsedTime;
    const p = Math.max(0, Math.min(1, (minuteNow() - match.start) / BOUT_LENGTH));
    // The blow being struck: it begins a little before it lands, and one begun late (the scene opened mid-bout) is not played
    const lead = 0.35 / BOUT_LENGTH;
    let k = played.current;
    while (k + 1 < blows.length && blowTime(k + 1, blows.length) - lead <= p) k++;
    if (k !== played.current) {
      const b = blows[k];
      if (k === played.current + 1) {
        // (one with a gun in its hands fires it)
        motions[b.who].current.firedAt = now;
        beginSwing(motions[b.who].current, now);
        const other = motions[1 - b.who].current;
        if (b.dealt > 0) other.hitAt = now + 0.3;
        else parryBlow(other, now + 0.35);
      }
      played.current = k;
    }
    // (the bars, and the fall of the one beaten, follow as it lands)
    let landed = k;
    while (landed >= 0 && blowTime(landed, blows.length) > p) landed--;
    if (landed !== shown) setShown(landed);
    const next = blows[Math.min(k + 1, blows.length - 1)];
    const entry = Math.min(1, p / BOUT_FIGHT.from);
    for (const i of [0, 1]) {
      const side = i === 0 ? -1 : 1;
      const g = spots[i].current;
      const body = bodies[i].current;
      if (!g || !body) continue;
      const lost = i !== match.winner;
      const done = landed >= blows.length - 1;
      // In from the ramp at its end of the floor; then a step in for a blow of its own, half a step back from the other's, both circling
      const striking = !done && entry >= 1 && k >= 0 && blows[k].who === i ? 0.32 : !done && next?.who === i ? 0 : -0.12;
      const far = width / 2 - 1 - entry * (width / 2 - 1 - stand) - striking;
      const turn = entry >= 1 && !(done && lost) ? Math.sin(t * 0.35) * 0.7 : g.userData.turn ?? 0;
      g.userData.turn = turn;
      const x = cx + side * far * Math.cos(turn);
      const z = cz + side * far * Math.sin(turn);
      const ease = 1 - Math.exp(-dt * 7);
      if (!(done && lost)) {
        g.position.x += (x - g.position.x) * ease;
        g.position.z += (z - g.position.z) * ease;
        const o = spots[1 - i].current;
        if (o) g.rotation.y = Math.atan2(o.position.x - g.position.x, o.position.z - g.position.z);
      }
      // A person crumples by its own joints (Posture); a beast is tipped onto its side
      const tip = done && lost && looks[i].kind === "beast" ? 1 : 0;
      body.rotation.z += ((Math.PI / 2) * tip - body.rotation.z) * ease;
      motions[i].current.ready = !done;
    }
  });
  return (
    <>
      {fighters.map((f, i) => {
        const left = Math.max(0, shown >= 0 ? blows[shown].left[i] : f.hp);
        const share = Math.min(1, left / f.hp);
        const color = i === 0 ? "#93c5fd" : "#fca5a5";
        return (
          <group key={i} ref={spots[i]} position={[cx + (i === 0 ? -1 : 1) * (width / 2 - 1), 0.1, cz]}>
            <group ref={bodies[i]}>
              <Posture to={0} act={motions[i]} down={over && i !== match.winner && looks[i].kind !== "beast"} who={f.name}>
                <Figure kind={looks[i].kind} ring={i === 0 ? "#60a5fa" : "#f87171"} name={f.stock} large={looks[i].large} size={f.size} />
              </Posture>
            </group>
            <Billboard position={[0, figureTop(looks[i].kind, f.stock ?? f.name, f.size, looks[i].large) + 0.55 + i * 0.42, 0]}>
              <mesh><planeGeometry args={[0.9, 0.1]} /><meshBasicMaterial color="#111111" /></mesh>
              <mesh position={[-0.45 * (1 - share), 0, 0.001]}><planeGeometry args={[0.9 * Math.max(0.001, share), 0.1]} /><meshBasicMaterial color={i === 0 ? "#60a5fa" : "#f87171"} /></mesh>
              <Text position={[0, 0.24, 0]} fontSize={0.24} color={color} anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#000000">{over && i === match.winner ? `${f.name} wins` : f.name}</Text>
            </Billboard>
          </group>
        );
      })}
    </>
  );
}

export function FightScene({ wall = STEEL, areaId, origin, crowd }: { wall?: string; areaId?: string | null; origin?: { x: number; y: number }; crowd?: boolean }) {
  const { combatants, currentTurn, arena, targetId, moveTo, setTarget, objectId, setObject } = useCombat();
  const fx = useFx(1.524);
  const feet = (c: Combatant): [number, number, number] => [(c.x ?? 0) + 0.5, (c.z ?? 0) * LEVEL_H + ((c.z ?? 0) ? 0.12 : 0), (c.y ?? 0) + 0.5];
  const motionOf = useFightMotions(combatants, (who, at, weapon, hit) => fightShot(fx, feet, who, at, weapon, hit), (who, at, cast) => fightCast(fx, feet, who, at, cast));
  const pickable = usePickable();
  const picked = objectId ? arena.assets.find((a) => a.id === objectId) : undefined;
  const current = combatants[currentTurn];
  const player = combatants.find((c) => c.isPlayer);
  const playerTurn = !!current?.isPlayer && (player?.hp ?? 0) > 0 && !cannotAct(player!);
  const target = player ? pickTarget(combatants, player, targetId) : undefined;
  // (2026-12-27) The squares an area power would take in, while its button is pointed at (useCombat areaPreview, areaSquares)
  const preview = useCombat((s) => s.areaPreview);
  const previewArea = preview !== null && preview !== undefined && player ? player.powers?.[preview]?.area : undefined;
  const previewSquares = previewArea && player && target ? areaSquares(arena, player, target, previewArea) : [];
  const steps = playerTurn && player ? reachable(arena, combatants, player) : new Map<string, Step>();
  const covered = player && target && player.rangedDice ? attackPlan(arena, combatants, player, target, "ranged").cover.bonus > 0 : false;
  const cx = arena.width / 2;
  const lite = useQuality((q) => q.tier === "lite");
  const cz = arena.height / 2;
  const reach = Math.max(arena.width, arena.height) * 1.1 + 6;
  // Over the shoulder or from the eyes of the party's character (interiors/ViewRig.tsx): the fight is still taken a turn at a time, the
  // camera only stands where they stand and looks where it is turned; the crosshair picks out a foe as a tap does and says what the rules
  // say of it (`attackPlan`: reach, range, cover)
  const mode = useView((v) => v.mode);
  const viewing = mode !== "overhead" && !!player && player.hp > 0;
  const facing = useRef<number | null>(null);
  const aimPlan = (c: Combatant) => (): AimPlan => {
    if (!player) return { ok: false, text: "" };
    const p = attackPlan(arena, combatants, player, c, player.rangedDice ? "ranged" : "melee");
    const feet = squaresApart(player, c) * 5;
    if (!p.possible) return { ok: false, text: p.why, feet };
    return { ok: true, text: [p.cover.bonus > 0 ? `${p.cover.name} cover` : "clear", p.down ? "disadvantage" : p.up ? "advantage" : ""].filter(Boolean).join(", "), feet };
  };

  // Where the fight leaves the party is where they stand afterwards
  useEffect(() => {
    if (areaId && origin && player) usePartySpot.getState().stand(areaId, origin.x + (player.x ?? 0), origin.y + (player.y ?? 0));
  }, [player?.x, player?.y, areaId]);

  const tapSquare = (x: number, y: number, z = 0) => {
    const there = combatants.find((c) => c.hp > 0 && c.x === x && c.y === y && (c.z ?? 0) === z);
    if (there && !onPartySide(there)) setTarget(there.id);
    else if (playerTurn && steps.get(z ? `${x},${y},${z}` : `${x},${y}`)?.cost) moveTo(x, y, z);
  };

  return (
    <>
      <color attach="background" args={["#05070c"]} />
      <group position={[-cx, 0, -cz]}>
        <FxLayer field={fx} />
        {crowd && <PitCrowd width={arena.width} height={arena.height} />}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.22, cz]}>
          <planeGeometry args={[240, 240]} />
          <meshBasicMaterial color="#0b0f16" />
        </mesh>
        {/* A fight at sea (an ambush on the water): knee-deep water over a sandbar, out to the horizon; a tap on it is a tap on the square under it */}
        {arena.floor === "sea" && <Sea at={[arena.width / 2, 0.32, arena.height / 2]} size={Math.max(arena.width, arena.height) + 260} lite={lite} onTap={(e) => { e.stopPropagation(); if (e.delta <= 8) tapSquare(Math.floor(e.point.x + cx), Math.floor(e.point.z + cz)); }} />}
        <RoomShell fullWalls={viewing} ceiling={viewing && !arena.open} width={arena.width} height={arena.height} assets={arena.assets.filter((a) => a.kind !== "npc")} floor={floorOf(arena.floor)} wall={wall} walls={!arena.open} onFloor={tapSquare} onAsset={(a) => !a.side && (pickable(a) ? setObject(objectId === a.id ? null : a.id) : tapSquare(a.x, a.y))}>
          {picked && <Picked asset={picked} high={(picked.z ?? 0) * LEVEL_H} />}
          {/* Raised floors: a gallery over part of the room */}
          {(arena.platforms ?? []).map((p, i) => (
            <group key={`platform-${i}`} position={[p.x, p.z * LEVEL_H, p.y]}>
              <mesh
                position={[p.width / 2, 0.06, p.height / 2]}
                onClick={(e) => {
                  e.stopPropagation();
                  if (e.delta > 8) return;
                  const at = e.object.worldToLocal(e.point.clone());
                  tapSquare(p.x + Math.max(0, Math.min(p.width - 1, Math.floor(at.x + p.width / 2))), p.y + Math.max(0, Math.min(p.height - 1, Math.floor(at.z + p.height / 2))), p.z);
                }}
              >
                <boxGeometry args={[p.width, 0.12, p.height]} />
                <meshLambertMaterial color="#59636d" />
              </mesh>
              <Box at={[p.width / 2, 0.45, p.height - 0.04]} size={[p.width, 0.04, 0.05]} color="#c8ccd2" />
              <Box at={[0.04, 0.45, p.height / 2]} size={[0.05, 0.04, p.height]} color="#c8ccd2" />
              <Box at={[p.width - 0.04, 0.45, p.height / 2]} size={[0.05, 0.04, p.height]} color="#c8ccd2" />
            </group>
          ))}
          {Array.from(steps.entries()).filter(([, step]) => step.cost > 0).map(([k, step]) => {
            const { x, y, z } = parseKey(k);
            return (
              <mesh key={k} rotation={[-Math.PI / 2, 0, 0]} position={[x + 0.5, z * LEVEL_H + 0.1, y + 0.5]}>
                <planeGeometry args={[0.9, 0.9]} />
                <meshBasicMaterial color={stepColor(step)} transparent opacity={0.28} depthWrite={false} />
              </mesh>
            );
          })}
          {previewSquares.map(([x, y]) => (<mesh key={`ap${x},${y}`} position={[x + 0.5, (target?.z ?? 0) * LEVEL_H + 0.04, y + 0.5]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[0.92, 0.92]} /><meshBasicMaterial color="#f59e0b" transparent opacity={0.35} depthWrite={false} /></mesh>))}
          {player && target && target.hp > 0 && (
            <Line points={[[(player.x ?? 0) + 0.5, (player.z ?? 0) * LEVEL_H + 0.9, (player.y ?? 0) + 0.5], [(target.x ?? 0) + 0.5, (target.z ?? 0) * LEVEL_H + 0.9, (target.y ?? 0) + 0.5]]} color={covered ? "#fbbf24" : "#f87171"} lineWidth={2} dashed dashSize={0.3} gapSize={0.2} />
          )}
          {combatants.filter((c) => !c.fled).map((c) => {
            const down = c.hp <= 0;
            const large = isLarge(c.size);
            const side = c.isPlayer ? SIDE_COLORS.player : c.ally ? SIDE_COLORS.friendly : SIDE_COLORS.hostile;
            return (
              <Stepper key={String(c.id)} x={(c.x ?? 0) + spanOf(c.size) / 2} y={(c.y ?? 0) + spanOf(c.size) / 2} z={(c.z ?? 0) * LEVEL_H + ((c.z ?? 0) ? 0.12 : 0)} pace={isDroideka(c.name) ? 1.2 : 4} turn={!c.isPlayer && !down} face={faceOf(c, combatants)} style={turnOf(tokenOf({ name: c.name, role: c.role, creature: c.creature, isPlayer: c.isPlayer, forceUser: c.role === "force" }), c.name, c.creature, c.size)}>
                {/* The fallen lie where they fell (the others, but the player's own, turned by their Stepper) */}
                {/* (2026-12-27, mounted combat) the beast under a rider in the saddle, the rider on its back: useCombat Combatant.mounted */}{c.mounted && c.mounted.hp > 0 && !down && <group rotation={c.isPlayer ? [0, Math.PI / 2, 0] : [0, 0, 0]}><Figure kind="beast" ring={side} name={c.mounted.name} large={isLarge(c.mounted.size)} size={c.mounted.size} ridden /></group>}<group rotation={c.isPlayer ? [0, Math.PI / 2, 0] : [0, 0, 0]} position={[0, !down && swimmerIn(arena.floor, c) ? SWIM_FIGHT_Y : c.mounted && c.mounted.hp > 0 && !down ? riderSeat(c.mounted) : 0, 0]}>
                  <Turner facing={facing} on={viewing && !!c.isPlayer && !down} base={Math.PI / 2} hide={viewing && mode === "first" && !!c.isPlayer}>
                  <Posture to={!down && swimmerIn(arena.floor, c) ? 3 : !down && (c.braced || (c.conditions ?? []).some((x) => /^prone$/i.test(x.name))) ? 2 : 0} act={motionOf(c.id)} down={down} who={String(c.id)}><Figure kind={tokenOf({ name: c.name, role: c.role, creature: c.creature, isPlayer: c.isPlayer, forceUser: c.role === "force" })} ring={side} name={c.name} large={large} marker={c.isPlayer && !down} species={c.species} role={c.role} creature={c.creature} size={c.size} player={!!c.isPlayer} fighting /></Posture>
                  </Turner>
                </group>
                {!down && current?.id === c.id && (
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}><ringGeometry args={[0.5, 0.58, 28]} /><meshBasicMaterial color="#fde047" /></mesh>
                )}
                {!down && target?.id === c.id && (
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}><ringGeometry args={[0.62, 0.7, 4]} /><meshBasicMaterial color="#f87171" /></mesh>
                )}
                {!down && (
                  <Billboard position={[0, figureTop(tokenOf({ name: c.name, role: c.role, creature: c.creature, isPlayer: c.isPlayer, forceUser: c.role === "force" }), c.name, c.size, large) + 0.65, 0]}>
                    <mesh><planeGeometry args={[0.9, 0.1]} /><meshBasicMaterial color="#111111" /></mesh>
                    <mesh position={[-0.45 * (1 - Math.max(0, Math.min(1, c.hp / c.maxHp))), 0, 0.001]}><planeGeometry args={[0.9 * Math.max(0.001, Math.min(1, c.hp / c.maxHp)), 0.1]} /><meshBasicMaterial color={onPartySide(c) ? "#4ade80" : "#f87171"} /></mesh>
                    <Text position={[0, 0.24, 0]} fontSize={0.24} color={side} anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#000000">{c.name}</Text>
                  </Billboard>
                )}
                {!down && !onPartySide(c) && <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={() => setTarget(c.id)} label={c.name} plan={aimPlan(c)} />}
              </Stepper>
            );
          })}
        </RoomShell>
      </group>
      <Probe
        locate={(key) => {
          const [x, y] = key.slice(key.indexOf(":") + 1).split(",").map(Number);
          const who = key === "me" ? player : key.startsWith("foe:") ? combatants.filter((c) => !onPartySide(c) && c.hp > 0)[x || 0] : undefined;
          if (who) return [(who.x ?? 0) + 0.5 - cx, 0.6, (who.y ?? 0) + 0.5 - cz];
          // The square dx, dy over from the character's ("me+1,0"), wherever the camera has put the squares
          if (key.startsWith("me+") && player) {
            const [dx, dy] = key.slice(3).split(",").map(Number);
            return [(player.x ?? 0) + dx + 0.5 - cx, 0.05, (player.y ?? 0) + dy + 0.5 - cz];
          }
          // A piece of the ground (to pick it out for a power that moves things)
          const piece = key.startsWith("asset:") ? arena.assets.find((a) => a.id === key.slice(6)) : undefined;
          if (piece) return [piece.x + piece.w / 2 - cx, (piece.z ?? 0) * LEVEL_H + 0.5, piece.y + piece.h / 2 - cz];
          return key.startsWith("sq:") ? [x + 0.5 - cx, 0, y + 0.5 - cz] : undefined;
        }}
      />
      {viewing && player ? (
        <ViewRig mode={mode} start={Math.PI / 2} feet={() => [(player.x ?? 0) + 0.5 - cx, (player.z ?? 0) * LEVEL_H + ((player.z ?? 0) ? 0.12 : 0), (player.y ?? 0) + 0.5 - cz]} facing={facing} step={() => {}} />
      ) : (
        <>
          <Rig target={[0, 0, 0]} offset={[0, reach * 0.95, reach * 0.75]} min={4} max={90} fov={45} />
          <BesidePanel />
        </>
      )}
      <GlowLights />
      <ambientLight intensity={0.75} />
      <directionalLight position={[10, 26, 12]} intensity={0.9} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} shadow-camera-left={-20} shadow-camera-right={20} shadow-camera-top={20} shadow-camera-bottom={-20} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// A fight between starships, in open space: a grid of 50-foot squares (shared/logic "Starship
// combat"), the ships on it facing the way they fly, the squares the party's ship can fly to lit
// on its turn, and the forward arc its fixed guns cover. A tap on a lit square flies there, a tap
// on an enemy picks it out.
// ---------------------------------------------------------------------------------------------

// The squares a ship takes on the grid: the book's variant "Sizes on a Grid" (a Tiny or Small ship 1, a Medium 2, a Large 4, a Huge 8, a Gargantuan
// 16); a ship is drawn there at its real size where that is smaller (a square is 50 feet), else shrunk to fit it, never stretched
const SHIP_FOOTPRINT: Record<string, [number, number]> = { Tiny: [1, 1], Small: [1, 1], Medium: [2, 2], Large: [4, 4], Huge: [8, 8], Gargantuan: [16, 16] };
const SPACE_PER_METRE = 1 / 15.24;

export function SpaceScene() {
  const { fight, partyShipId, targetId, move, setTarget } = useShipFight();
  if (!fight) return null;
  const me = fight.ships.find((s) => s.id === partyShipId);
  const current = fight.ships[fight.turn];
  const myTurn = !!me && current?.id === me.id && !me.disabled && !me.destroyed && !fight.outcome;
  const steps = myTurn && me ? shipReach(fight, me.id) : new Map<string, { cost: number }>();
  const cx = fight.width / 2;
  const cz = fight.height / 2;
  const reach = Math.max(fight.width, fight.height) * 0.9 + 4;
  const target = fight.ships.find((s) => s.id === targetId && !s.destroyed && !s.fled);
  const at = (x: number, y: number): V3 => [x + 0.5 - cx, 0, y + 0.5 - cz];
  const arc = me ? SHIP_FACINGS[me.facing] : null;

  const tapSquare = (x: number, y: number) => {
    const there = fight.ships.find((s) => !s.destroyed && !s.fled && s.x === x && s.y === y);
    if (there && there.side === "foe") setTarget(there.id);
    else if (myTurn && steps.get(`${x},${y}`)?.cost) move(x, y);
  };

  return (
    <>
      <color attach="background" args={["#03050a"]} />
      <Stars radius={90} depth={40} count={1400} factor={4} saturation={0} fade speed={0} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} onClick={(e) => {
        e.stopPropagation();
        if (e.delta > 8) return;
        tapSquare(Math.floor(e.point.x + cx), Math.floor(e.point.z + cz));
      }}>
        <planeGeometry args={[fight.width, fight.height]} />
        <meshBasicMaterial color="#080d18" transparent opacity={0.9} />
      </mesh>
      <gridHelper args={[Math.max(fight.width, fight.height), Math.max(fight.width, fight.height), "#1d2a44", "#121a2c"]} position={[0, 0, 0]} />
      {fight.hazards.map((h, i) => (
        <group key={i} position={at(h.x, h.y)}>
          <mesh position={[0, 0.35, 0]}><dodecahedronGeometry args={[0.42, 0]} /><meshLambertMaterial color="#6f6a63" /></mesh>
        </group>
      ))}
      {Array.from(steps.entries()).filter(([, v]) => v.cost > 0).map(([k]) => {
        const [x, y] = k.split(",").map(Number);
        return (
          <mesh key={k} rotation={[-Math.PI / 2, 0, 0]} position={[x + 0.5 - cx, 0.02, y + 0.5 - cz]}>
            <planeGeometry args={[0.9, 0.9]} />
            <meshBasicMaterial color="#4ade80" transparent opacity={0.22} depthWrite={false} />
          </mesh>
        );
      })}
      {me && target && !me.destroyed && (
        <Line points={[[me.x + 0.5 - cx, 0.6, me.y + 0.5 - cz], [target.x + 0.5 - cx, 0.6, target.y + 0.5 - cz]]} color="#f87171" lineWidth={1.5} dashed dashSize={0.4} gapSize={0.3} />
      )}
      {me && arc && !me.destroyed && myTurn && (
        <mesh position={[me.x + 0.5 - cx, 0.03, me.y + 0.5 - cz]} rotation={[-Math.PI / 2, 0, Math.atan2(arc[1], arc[0])]}>
          <circleGeometry args={[10, 12, -Math.PI / 4, Math.PI / 2]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.06} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      {fight.ships.map((s) => {
        if (s.fled) return null;
        const [w, h] = SHIP_FOOTPRINT[s.sheet.size] ?? [1.3, 0.9];
        const [dx, dz] = SHIP_FACINGS[s.facing];
        const hullShare = Math.max(0, Math.min(1, s.hull / s.sheet.hullMax));
        const shieldShare = s.sheet.shieldMax ? Math.max(0, Math.min(1, s.shield / s.sheet.shieldMax)) : 0;
        const side = s.side === "party" ? SIDE_COLORS.player : SIDE_COLORS.hostile;
        return (
          <group key={s.id} position={at(s.x, s.y)}>
            {!s.destroyed && (
              <group rotation={[0, -Math.atan2(dz, dx), 0]}>
                <group position={[-w / 2, 0.1, -h / 2]}>
                  <ShipModel ship={{ size: s.sheet.size, role: s.sheet.role, status: s.disabled ? "wrecked" : "orbiting", name: s.name }} w={w} h={h} perMetre={SPACE_PER_METRE} thrust={s.disabled ? undefined : 0.45} />
                </group>
              </group>
            )}
            {s.destroyed && <mesh position={[0, 0.3, 0]}><dodecahedronGeometry args={[0.35, 0]} /><meshLambertMaterial color="#3b3835" emissive="#7c2d12" emissiveIntensity={0.6} /></mesh>}
            {!s.destroyed && current?.id === s.id && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}><ringGeometry args={[Math.max(w, h) * 0.55, Math.max(w, h) * 0.55 + 0.08, 32]} /><meshBasicMaterial color="#fde047" /></mesh>}
            {!s.destroyed && targetId === s.id && s.side === "foe" && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}><ringGeometry args={[Math.max(w, h) * 0.62, Math.max(w, h) * 0.62 + 0.08, 4]} /><meshBasicMaterial color="#f87171" /></mesh>}
            {!s.destroyed && (
              <Billboard position={[0, 1.6 + h * 0.4, 0]}>
                <mesh><planeGeometry args={[1.2, 0.1]} /><meshBasicMaterial color="#111111" /></mesh>
                <mesh position={[-0.6 * (1 - Math.max(0.001, hullShare)), 0, 0.001]}><planeGeometry args={[1.2 * Math.max(0.001, hullShare), 0.1]} /><meshBasicMaterial color={s.side === "party" ? "#4ade80" : "#f87171"} /></mesh>
                {s.sheet.shieldMax > 0 && (
                  <>
                    <mesh position={[0, -0.13, 0]}><planeGeometry args={[1.2, 0.07]} /><meshBasicMaterial color="#111111" /></mesh>
                    <mesh position={[-0.6 * (1 - Math.max(0.001, shieldShare)), -0.13, 0.001]}><planeGeometry args={[1.2 * Math.max(0.001, shieldShare), 0.07]} /><meshBasicMaterial color="#38bdf8" /></mesh>
                  </>
                )}
                <Text position={[0, 0.25, 0]} fontSize={0.26} color={side} anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#000000">{s.name}</Text>
              </Billboard>
            )}
            {!s.destroyed && s.side === "foe" && <Hit at={[0, 0.6, 0]} size={[Math.max(w, 1.2), 1.4, Math.max(h, 1.2)]} onTap={() => setTarget(s.id)} label={s.name} />}
          </group>
        );
      })}
      <Probe
        locate={(key) => {
          if (key === "me" && me) return [me.x + 0.5 - cx, 0.4, me.y + 0.5 - cz];
          if (key.startsWith("foe:")) {
            const foes = fight.ships.filter((s) => s.side === "foe" && !s.destroyed);
            const who = foes[Number(key.slice(4)) || 0];
            return who ? [who.x + 0.5 - cx, 0.4, who.y + 0.5 - cz] : undefined;
          }
          if (key.startsWith("sq:")) {
            const [x, y] = key.slice(3).split(",").map(Number);
            return [x + 0.5 - cx, 0, y + 0.5 - cz];
          }
          return undefined;
        }}
      />
      <Rig target={[-fight.width * 0.1, 0, 0]} offset={[0, reach * 1.1, reach * 0.62]} min={5} max={110} fov={45} />
      <ambientLight intensity={0.9} />
      <directionalLight position={[10, 26, 12]} intensity={0.9} />
    </>
  );
}
