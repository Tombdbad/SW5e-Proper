// Dejarik against someone (2026-10-27), by the rules of No Name Publishing's "Dejarik Holochess" (shared/logic/dejarik.ts; credited in CREDITS.md):
// the three-ring board, four creatures a side, two actions a turn. Tap a creature of yours, then a lit space to move it, or an enemy beside it to
// attack. (2026-12-28) It is played on a holo-table in the place itself (HoloBoard), the creatures figures of light that walk to their spaces, strike,
// are thrown back and go out; they are the game's own creature shapes, since the studio's designs are not ours to copy. The flat board is drawn only
// where no place is shown in 3D.
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { HoloBeast, MotionContext } from "@/components/Map/models";
import { Model } from "@/components/Map/kit";
import { motion, nowSeconds, setDown } from "@/components/Map/interiors/limbs";
import type { Plan } from "@/components/Map/creatureModels";
import { CardTable, useBoard, useBoardDrawn, useOnTable, type BoardEvent, type BoardView } from "./cards";
import { createRandom } from "@shared/logic";
import { sfx } from "@/components/Map/interiors/fx";
import { CENTRE, KINDS, ROLES, SPECIES, dejarikAi, dejarikDo, legalActions, moves, neighbours, newDejarik, orbitOf, randomPicks, rayOf, targets, type Dejarik, type Kind, type Piece, type Variant } from "@shared/logic/dejarik";

const MID = 200;
const R = [34, 96, 160];
const TOKEN: Record<Kind, string> = { savrip: "Sav", monnok: "Mon", ghhhk: "Gh", houjix: "Hou", strider: "Kin", ngok: "Ng", klorslug: "Klo", molator: "Mol" };

// Where a space is drawn: the angle of its ray (ray 0 at the top, clockwise), turned half a turn when `flip` (so that the player's side is below)
const rad = (deg: number) => (deg * Math.PI) / 180;
const pt = (r: number, deg: number): [number, number] => [MID + r * Math.cos(rad(deg)), MID + r * Math.sin(rad(deg))];
function sector(space: number, flip: boolean): { d: string; at: [number, number] } {
  if (space === CENTRE) return { d: `M ${MID - R[0]} ${MID} a ${R[0]} ${R[0]} 0 1 0 ${R[0] * 2} 0 a ${R[0]} ${R[0]} 0 1 0 ${-R[0] * 2} 0`, at: [MID, MID] };
  const orbit = orbitOf(space);
  const turn = (rayOf(space) * 30 - 90 + (flip ? 180 : 0));
  const [r0, r1] = orbit === 1 ? [R[0], R[1]] : [R[1], R[2]];
  const [a, b, c, e] = [pt(r1, turn - 15), pt(r1, turn + 15), pt(r0, turn + 15), pt(r0, turn - 15)];
  return { d: `M ${a[0]} ${a[1]} A ${r1} ${r1} 0 0 1 ${b[0]} ${b[1]} L ${c[0]} ${c[1]} A ${r0} ${r0} 0 0 0 ${e[0]} ${e[1]} Z`, at: pt((r0 + r1) / 2, turn) };
}

export function DejarikGame({ player, rival, stake, onDone }: { player: string; rival: string; stake: number; onDone: (paid: number, won: boolean) => void }) {
  const rng = useRef(createRandom((Date.now() & 0xffffff) + 11));
  const [variant, setVariant] = useState<Variant>("standard");
  const [mine, setMine] = useState<Partial<Record<(typeof ROLES)[number], Kind>>>({});
  const [g, setG] = useState<Dejarik | null>(null);
  const ref = useRef<Dejarik | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [event, setEvent] = useState<BoardEvent | undefined>();
  const drawn = useBoardDrawn();
  const me = 1 as 0 | 1;
  const flip = me === 0;

  const start = () => {
    const chosen = ROLES.map((role) => mine[role]).filter(Boolean) as Kind[];
    const theirs = randomPicks(rng.current, chosen);
    const picks: [Kind[], Kind[]] = me === 0 ? [chosen, theirs] : [theirs, chosen];
    const game = newDejarik(variant === "corellian" ? null : picks, rng.current, variant);
    ref.current = game;
    setG(game);
  };
  const act = (a: Parameters<typeof dejarikDo>[1]) => {
    if (!ref.current) return;
    const next = dejarikDo(ref.current, a, rng.current);
    // a holographic piece moving, or striking
    if (a.type === "attack") sfx.strike("hit");
    else if (a.type === "move" || a.type === "push") sfx.pickup();
    if (a.type === "move" || a.type === "attack") setEvent((e) => ({ key: (e?.key ?? 0) + 1, piece: a.piece, ...(a.type === "move" ? { path: a.path } : { target: a.target }) }));
    ref.current = next;
    setG(next);
    setSel(null);
  };
  // The other side plays after a moment, a move at a time
  useEffect(() => {
    if (!g || g.winner !== undefined) return;
    const theirTurn = g.pending ? g.pending.mover !== me : g.turn !== me;
    if (!theirTurn) return;
    const t = setTimeout(() => ref.current && act(dejarikAi(ref.current, rng.current)), 750);
    return () => clearTimeout(t);
  }, [g]);

  const pieceAt = (space: number) => g?.pieces.find((p) => p.space === space);
  const mineTurn = !!g && g.winner === undefined && (g.pending ? g.pending.mover === me : g.turn === me);
  const selPiece = g?.pieces.find((p) => p.id === sel && p.owner === me);
  const canMove = useMemo(() => (g && selPiece && mineTurn && !g.pending ? moves(g, selPiece.id) : []), [g, sel, mineTurn]);
  const canHit = useMemo(() => (g && selPiece && mineTurn && !g.pending ? targets(g, selPiece.id) : []), [g, sel, mineTurn]);
  const pushes = g?.pending && g.pending.mover === me ? g.pending.options : [];
  const stuck = !!g && mineTurn && !g.pending && legalActions(g).every((a) => a.type === "pass");
  const taken = new Set(Object.values(mine));

  const tapSpace = (space: number) => {
    if (!g || !mineTurn) return;
    if (pushes.includes(space)) return act({ type: "push", to: space });
    const here = pieceAt(space);
    if (here && here.owner === me && !g.pending) return setSel(here.id === sel ? null : here.id);
    if (here && selPiece && canHit.some((t) => t.id === here.id)) return act({ type: "attack", piece: selPiece.id, target: here.id });
    const m = canMove.find((c) => c.to === space);
    if (m && selPiece) return act({ type: "move", piece: selPiece.id, path: m.path });
    setSel(null);
  };

  useOnTable(g ? { game: "dejarik", state: g, me, sel: selPiece?.id, lit: canMove.map((m) => m.to), push: pushes, hit: canHit.map((t) => t.id), event, tap: tapSpace } : null);

  if (!g) {
    return (
      <div className="pointer-events-auto flex max-h-full flex-col gap-2 overflow-y-auto rounded-lg border border-sky-700/60 bg-gray-950/95 p-3 text-sm text-gray-100 shadow-xl" data-testid="dejarik-draft">
        <div className="font-bold text-sky-300">Dejarik against {rival}</div>
        <div className="text-xs text-gray-400">Wager {stake} cr a side (the winner takes {stake * 2}). Take one Power, one Offensive, one Defensive and one Mobile creature. Attack and Defense are dice, Movement is spaces.</div>
        <div className="flex gap-1 text-xs">
          {([["standard", "Standard"], ["corellian", "Corellian (random)"], ["imperial", "Imperial (all 2/2/2)"]] as const).map(([v, label]) => (
            <button key={v} className={`rounded border px-2 py-1 ${variant === v ? "border-sky-400 bg-sky-900" : "border-gray-600"}`} onClick={() => setVariant(v)} data-testid={`dejarik-variant-${v}`}>{label}</button>
          ))}
        </div>
        {variant !== "corellian" && ROLES.map((role) => (
          <div key={role} className="flex flex-wrap items-center gap-2">
            <span className="w-20 text-xs capitalize text-gray-400">{role === "power" ? "Power" : role === "offense" ? "Offensive" : role === "defense" ? "Defensive" : "Mobile"}</span>
            {KINDS.filter((k) => SPECIES[k].role === role).map((k) => {
              const s = SPECIES[k];
              return (
                <button key={k} className={`rounded border px-2 py-1 text-left text-xs ${mine[role] === k ? "border-sky-400 bg-sky-900" : "border-gray-600 hover:bg-gray-800"}`} onClick={() => setMine({ ...mine, [role]: k })} data-testid={`dejarik-pick-${k}`}>
                  <b>{s.name}</b><br />Attack {variant === "imperial" ? 2 : s.attack} · Defense {variant === "imperial" ? 2 : s.defense} · Move {variant === "imperial" ? 2 : s.move}
                </button>
              );
            })}
          </div>
        ))}
        <div className="flex gap-2">
          <button className="rounded bg-sky-700 px-2 py-1 hover:bg-sky-600 disabled:opacity-40" disabled={variant !== "corellian" && taken.size < 4} onClick={start} data-testid="dejarik-start">Begin</button>
          <button className="rounded border border-gray-600 px-2 py-1 hover:bg-gray-800" onClick={() => onDone(stake, false)} data-testid="dejarik-cancel">Not now (stake returned)</button>
        </div>
      </div>
    );
  }

  const won = g.winner === me;
  const over = g.winner !== undefined;
  return (
    <div className="pointer-events-auto flex max-h-full flex-col gap-2 overflow-y-auto rounded-lg border border-sky-700/60 bg-gray-950/95 p-3 text-sm text-gray-100 shadow-xl" data-testid="dejarik-panel">
      <div className="flex items-center justify-between">
        <div>
          <div className="font-bold text-sky-300">Dejarik: {player} against {rival}</div>
          <div className="text-xs text-gray-400" data-testid="dejarik-turn">{over ? (won ? "You have won." : "You have lost.") : g.pending ? (g.pending.mover === me ? "Choose where the creature is pushed." : `${rival} places the pushed creature.`) : g.turn === me ? `Your turn: ${g.actions} action${g.actions === 1 ? "" : "s"} left` : `${rival}'s turn`}</div>
        </div>
        {!over && <button className="rounded border border-gray-600 px-2 py-1 text-xs hover:bg-gray-800" onClick={() => onDone(0, false)} data-testid="dejarik-forfeit">Forfeit</button>}
      </div>
      {!drawn && <svg viewBox="0 0 400 400" className="mx-auto w-full max-w-[380px]" data-testid="dejarik-board">
        <rect width="400" height="400" rx="16" fill="#06121f" />
        {Array.from({ length: 25 }, (_, space) => {
          const { d } = sector(space, flip);
          const ring = orbitOf(space);
          const base = ring === 0 ? "#0b3b5a" : (rayOf(space) + ring) % 2 ? "#0e4a6e" : "#082c44";
          const lit = canMove.some((m) => m.to === space) ? "#16a34a" : pushes.includes(space) ? "#ea580c" : undefined;
          return <path key={space} d={d} fill={lit ?? base} fillOpacity={lit ? 0.75 : 1} stroke="#38bdf8" strokeWidth="1" onClick={() => tapSpace(space)} style={{ cursor: "pointer" }} data-testid={`dejarik-space-${space}`} />;
        })}
        {g.pieces.map((p) => {
          const [x, y] = sector(p.space, flip).at;
          const s = SPECIES[p.kind];
          const hit = canHit.some((t) => t.id === p.id);
          const mineP = p.owner === me;
          return (
            <g key={p.id} transform={`translate(${x} ${y})`} onClick={() => tapSpace(p.space)} style={{ cursor: "pointer" }} data-testid={`dejarik-piece-${p.id}`}>
              <title>{`${s.name}: Attack ${s.attack}, Defense ${s.defense}, Move ${s.move}${p.prone ? " (prone)" : ""}`}</title>
              <circle r="19" fill={mineP ? "#1d4ed8" : "#b91c1c"} stroke={sel === p.id ? "#facc15" : hit ? "#f97316" : "#e5e7eb"} strokeWidth={sel === p.id || hit ? 3.5 : 1.5} opacity={p.prone ? 0.55 : 1} />
              <text y="-2" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">{TOKEN[p.kind]}{p.prone ? "·z" : ""}</text>
              <text y="10" textAnchor="middle" fontSize="8" fill="#e5e7eb">{`${g.variant === "imperial" ? 2 : s.attack}/${g.variant === "imperial" ? 2 : s.defense}/${g.variant === "imperial" ? 2 : s.move}`}</text>
            </g>
          );
        })}
      </svg>}
      {mineTurn && !g.pending && (
        <div className="flex flex-wrap gap-2" data-testid="dejarik-actions">
          {selPiece?.prone && <button className="rounded bg-sky-800 px-2 py-1 hover:bg-sky-700" onClick={() => act({ type: "stand", piece: selPiece.id })} data-testid="dejarik-stand">Stand {SPECIES[selPiece.kind].name} up</button>}
          {stuck && <button className="rounded bg-gray-700 px-2 py-1 hover:bg-gray-600" onClick={() => act({ type: "pass" })} data-testid="dejarik-pass">Nothing can act: pass</button>}
          {!selPiece && !stuck && <span className="text-xs text-gray-400">Tap one of your (blue) creatures, then a lit space to move it or an enemy beside it to attack. Both actions must be used.</span>}
          {selPiece && !selPiece.prone && <span className="text-xs text-gray-300">{SPECIES[selPiece.kind].name}: {canMove.length} places to go, {canHit.length} to attack.</span>}
        </div>
      )}
      {over && (
        <div className={`rounded border p-2 ${won ? "border-green-600 bg-green-950/50" : "border-red-700 bg-red-950/40"}`} data-testid="dejarik-result">
          <div className="font-semibold">{won ? `You win and take the wager: ${stake * 2} cr.` : `${rival} wins. Your ${stake} cr are gone.`}</div>
          <button className="mt-1 rounded border border-gray-500 px-2 py-1 hover:bg-gray-800" onClick={() => onDone(won ? stake * 2 : 0, won)} data-testid="dejarik-done">Leave the board</button>
        </div>
      )}
      <div className="max-h-20 overflow-y-auto rounded bg-black/40 p-1 text-xs text-gray-400">{g.log.slice(-5).map((l, i) => <div key={i}>{l}</div>)}</div>
    </div>
  );
}

// ---- The board on the holo-table ----
// What stands in for each creature, and how tall it is on the board (units)
const HOLO: Record<Kind, { plan: Plan; tall: number }> = {
  savrip: { plan: { plan: "brute", bulk: 1.35, arms: 2, head: "rancor", color: "#b8b09a" }, tall: 0.21 },
  monnok: { plan: { plan: "brute", bulk: 0.8, arms: 2, head: "horned", color: "#c0b8a8" }, tall: 0.2 },
  ghhhk: { plan: { plan: "runner", head: "lizard", color: "#b9c4a8", crest: "#e8e2cc" }, tall: 0.18 },
  houjix: { plan: { plan: "quad", len: 0.6, h: 0.3, girth: 0.2, head: "dog", tail: 0.3, color: "#b0a898", spikes: true }, tall: 0.13 },
  strider: { plan: { plan: "brute", bulk: 1.1, arms: 2, head: "ape", color: "#a8a090" }, tall: 0.19 },
  ngok: { plan: { plan: "quad", len: 0.75, h: 0.42, girth: 0.22, head: "cat", tail: 0.6, color: "#b8a890", spikes: true }, tall: 0.15 },
  klorslug: { plan: { plan: "serpent", len: 1.3, r: 0.16, head: "maw", legs: 6, color: "#a8b098", belly: "#d8d8c0" }, tall: 0.12 },
  molator: { plan: { plan: "brute", bulk: 1.0, arms: 2, head: "wampa", color: "#d8d4cc", fur: true }, tall: 0.19 },
};
const SIDE = ["#ff7a5c", "#5cb8ff"];
// Where a space is on a top of radius `r`, from its middle, the player's side toward +z
const RINGS = [0.2, 0.53, 0.86];
const wayOf = (space: number, me: 0 | 1) => ((rayOf(space) - (me === 1 ? 5.5 : 11.5)) * Math.PI) / 6;
function spotOf(space: number, me: 0 | 1, r: number): [number, number] {
  if (space === CENTRE) return [0, 0];
  const out = ((orbitOf(space) === 1 ? RINGS[0] + RINGS[1] : RINGS[1] + RINGS[2]) / 2) * r;
  const a = wayOf(space, me);
  return [-Math.sin(a) * out, Math.cos(a) * out];
}
const WALK = 0.42; // units a second
const DIES = 1.1; // seconds a beaten creature takes to go out
const BLOW = 0.62;

function HoloPiece({ piece, me, r, gone, ring, event, victims, onTap }: { piece: Piece; me: 0 | 1; r: number; gone?: number; ring?: string; event?: BoardEvent; victims: (id: string) => [number, number] | undefined; onTap: () => void }) {
  const g = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const mo = useRef(motion());
  const s = useRef({ queue: [] as number[], seen: 0, blow: -9, toward: 0, hurt: -9, yaw: piece.owner === me ? Math.PI : 0 });
  const h = HOLO[piece.kind];
  useEffect(() => { const [x, z] = spotOf(piece.space, me, r); g.current?.position.set(x, 0, z); }, []);
  useEffect(() => { setDown(mo.current, piece.prone, nowSeconds()); }, [piece.prone]);
  useEffect(() => {
    if (!event || event.key === s.current.seen) return;
    s.current.seen = event.key;
    if (event.piece === piece.id && event.path) s.current.queue = event.path.slice(1);
    const other = event.target && (event.piece === piece.id ? victims(event.target) : event.target === piece.id ? victims(event.piece) : undefined);
    if (!other || !g.current) return;
    s.current.toward = Math.atan2(other[0] - g.current.position.x, other[1] - g.current.position.z);
    if (event.piece === piece.id) s.current.blow = nowSeconds();
    else s.current.hurt = nowSeconds() + BLOW * 0.45;
  }, [event]);
  useFrame((_, delta) => {
    if (!g.current || !body.current) return;
    const [dt, now, w] = [Math.min(delta, 0.1), nowSeconds(), s.current];
    const [struck, hit] = [(now - w.blow) / BLOW, (now - w.hurt) / 0.5];
    const busy = struck < 1 || (now < w.hurt + 0.35 && now > w.hurt - BLOW);
    // To its space, by the spaces of its move (one thrown back goes there once the blow has landed)
    let facing = piece.owner === me ? Math.PI : 0;
    const [x, z] = spotOf(w.queue[0] ?? piece.space, me, r);
    const [dx, dz] = [x - g.current.position.x, z - g.current.position.z];
    const far = Math.hypot(dx, dz);
    if (busy) facing = w.toward;
    else if (far > 0.004) {
      const go = Math.min(far, WALK * dt);
      g.current.position.x += (dx / far) * go;
      g.current.position.z += (dz / far) * go;
      facing = Math.atan2(dx, dz);
    } else if (w.queue.length) w.queue.shift();
    const off = Math.atan2(Math.sin(facing - w.yaw), Math.cos(facing - w.yaw));
    w.yaw += off * (1 - Math.exp(-dt * 10));
    g.current.rotation.y = w.yaw;
    // It rears back, then lunges into its blow; one struck is rocked back
    const b = body.current;
    const [rear, leap] = struck >= 0 && struck < 1 ? [Math.sin(Math.min(1, struck / 0.4) * Math.PI), struck > 0.3 ? Math.sin(((struck - 0.3) / 0.7) * Math.PI) : 0] : [0, 0];
    const rock = hit >= 0 && hit < 1 ? Math.sin(hit * Math.PI) : 0;
    b.position.set(0, 0.012 + leap * 0.03, leap * 0.09 - rear * 0.03 - rock * 0.04);
    b.rotation.x = leap * 0.35 - rear * 0.3 - rock * 0.45;
    // A beaten one goes out: drawn up thin and gone, flickering
    const k = gone === undefined ? 0 : Math.max(0, Math.min(1, (now - gone - BLOW * 0.5) / (DIES - BLOW * 0.5)));
    b.scale.set(1 - k * 0.92, 1 + k * 0.9, 1 - k * 0.92);
    b.visible = k < 1 && (k === 0 || Math.sin(now * 60) > -0.5);
  });
  return (
    <group ref={g} onClick={(e) => { e.stopPropagation(); if (e.delta <= 8) onTap(); }}>
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}><ringGeometry args={[r * 0.105, r * (ring ? 0.135 : 0.118), 28]} /><meshBasicMaterial color={ring ?? SIDE[piece.owner === me ? 1 : 0]} /></mesh>
      {/* (a creature is thin to tap: the space above its ring is it too) */}
      <mesh position={[0, h.tall / 2, 0]} visible={false}><cylinderGeometry args={[r * 0.12, r * 0.12, h.tall, 8]} /></mesh>
      <group ref={body}><MotionContext.Provider value={mo}><HoloBeast plan={h.plan} tall={h.tall} wide={r * 0.42} color={SIDE[piece.owner === me ? 1 : 0]} /></MotionContext.Provider></group>
    </group>
  );
}

function HoloBoard({ view, r }: { view: Extract<BoardView, { game: "dejarik" }>; r: number }) {
  const { state, me } = view;
  const cells = useMemo(() => Array.from({ length: 25 }, (_, space) => {
    const orbit = orbitOf(space);
    if (!orbit) return new THREE.CircleGeometry(RINGS[0] * r * 0.98, 32);
    return new THREE.RingGeometry(RINGS[orbit - 1] * r * 1.01, RINGS[orbit] * r * 0.99, 8, 1, -wayOf(space, me) - Math.PI / 2 - Math.PI / 12 + 0.012, Math.PI / 6 - 0.024);
  }), [me, r]);
  useEffect(() => () => cells.forEach((c) => c.dispose()), [cells]);
  // Those beaten stay until they have gone out
  const [lost, setLost] = useState<{ piece: Piece; at: number }[]>([]);
  const was = useRef(state.pieces);
  useEffect(() => {
    const out = was.current.filter((p) => !state.pieces.some((q) => q.id === p.id));
    was.current = state.pieces;
    if (!out.length) return;
    setLost((l) => [...l, ...out.map((piece) => ({ piece, at: nowSeconds() }))]);
    setTimeout(() => setLost((l) => l.filter((x) => !out.includes(x.piece))), DIES * 1000 + 100);
  }, [state.pieces]);
  const beaten = lost.length || was.current.length === state.pieces.length ? lost : was.current.filter((p) => !state.pieces.some((q) => q.id === p.id)).map((piece) => ({ piece, at: nowSeconds() }));
  const at = (id: string) => { const p = [...state.pieces, ...was.current, ...lost.map((l) => l.piece)].find((q) => q.id === id); return p && spotOf(p.space, me, r); };
  return (
    <group>
      {cells.map((geometry, space) => {
        const ring = orbitOf(space);
        const lit = view.lit.includes(space) ? "#22c55e" : view.push.includes(space) ? "#f97316" : undefined;
        return (
          <mesh key={space} geometry={geometry} position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} onClick={(e) => { e.stopPropagation(); if (e.delta <= 8) view.tap(space); }}>
            <meshBasicMaterial color={lit ?? (ring === 0 || (rayOf(space) + ring) % 2 ? "#4d7f94" : "#0e2430")} />
          </mesh>
        );
      })}
      {[...state.pieces.map((piece) => ({ piece, at: undefined as number | undefined })), ...beaten].map(({ piece, at: gone }) => (
        <HoloPiece key={piece.id} piece={piece} me={me} r={r} gone={gone} event={view.event} victims={at} ring={view.sel === piece.id ? "#facc15" : view.hit.includes(piece.id) ? "#f97316" : undefined} onTap={() => view.tap(piece.space)} />
      ))}
    </group>
  );
}

// The game that is on, on its table: the top's middle at `at`, its radius `r`, the seats round it by the way each is from the middle (the player's first).
// `stand`: how high the top is over the floor, where the table is the players' own (a folding one set up between them) and is drawn here
export function BoardTable({ at, ways, r, stand }: { at: [number, number, number]; ways: number[]; r: number; stand?: number }) {
  const view = useBoard((s) => s.view);
  useEffect(() => {
    useBoard.setState((s) => ({ drawn: s.drawn + 1 }));
    return () => useBoard.setState((s) => ({ drawn: s.drawn - 1 }));
  }, []);
  return (
    <group position={at}>
      {stand !== undefined && (
        <group position={[0, -stand, 0]}>
          <Model id={`board-stand:${r}:${stand}:${view?.game}`} build={(k) => {
            k.lathe([[r * 0.55, 0], [r * 0.55, 0.03], [r * 0.2, 0.08], [r * 0.16, stand - 0.1], [r * 0.9, stand - 0.05], [r, stand - 0.03], [r, stand - 0.002], [0, stand - 0.002]], "#23272e", { seg: 32, finish: "sheen" });
            if (view?.game === "cards") k.cyl(r * 0.94, 0.004, "#2f6b4a", { at: [0, stand - 0.003, 0], seg: 32 });
            k.torus(r * 0.97, 0.012, view?.game === "cards" ? "#b7791f" : "#7dd3fc", { at: [0, stand - 0.004, 0], rot: [Math.PI / 2, 0, 0], finish: view?.game === "cards" ? "sheen" : "glow", seg: [6, 40] });
          }} />
        </group>
      )}
      {view?.game === "dejarik" && <group rotation={[0, ways[0] ?? 0, 0]}><HoloBoard view={view} r={r} /></group>}
      {view?.game === "cards" && <CardTable view={view} ways={ways} r={r} />}
    </group>
  );
}
