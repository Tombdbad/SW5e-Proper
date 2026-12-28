// Card faces, drawn in code (2026-10-27): our own designs, since the studio's card art is not ours to copy (research file on the Desktop). Sabacc's
// four suits have a glyph each (a saber, a flask, a coin, a staff), its eight face cards an emblem, Pazaak's cards a colour by sign. SVG, so they
// are sharp at any size and need no files. The numbers and names are data (shared/logic/sabacc.ts, pazaak.ts); the pictures are original.
// (2026-12-28) The same faces are laid on the 3D table: a game tells `useBoard` what lies where, and the map draws it (CardTable here, the dejarik
// board in DejarikGame.tsx) under a camera of its own (BoardRig).
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { create } from "zustand";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { Card } from "@shared/logic/sabacc";
import { sideLabel, type SideCard } from "@shared/logic/pazaak";
import type { Dejarik } from "@shared/logic/dejarik";

const SUIT_COLOUR: Record<string, string> = { sabers: "#c2410c", flasks: "#0e7490", coins: "#b7791f", staves: "#4d7c0f" };

// A suit's glyph in a 24-unit box
function Glyph({ suit, size = 22 }: { suit: string; size?: number }) {
  const c = SUIT_COLOUR[suit] ?? "#444";
  const body: Record<string, ReactNode> = {
    // two blades crossed, with a glow at the hilt
    sabers: <g stroke={c} strokeWidth="2.2" strokeLinecap="round"><path d="M5 19 L19 5" /><path d="M19 19 L5 5" /><path d="M4 20 l2-2 M20 20 l-2-2" stroke="#1f2937" strokeWidth="2.6" /></g>,
    // a round-bellied flask with a neck and a stopper
    flasks: <g><path d="M9 3h6v5l4 8a4 4 0 0 1-3.6 6H8.6A4 4 0 0 1 5 16l4-8z" fill={c} opacity="0.9" /><rect x="8.5" y="2" width="7" height="2.2" rx="1" fill="#1f2937" /><path d="M7 15h10" stroke="#fff" strokeWidth="1" opacity="0.6" /></g>,
    // a coin with a star struck in it
    coins: <g><circle cx="12" cy="12" r="9" fill={c} /><circle cx="12" cy="12" r="6.5" fill="none" stroke="#fde68a" strokeWidth="1" /><path d="M12 6.5l1.6 3.6 3.9.3-3 2.5.9 3.8-3.4-2-3.4 2 .9-3.8-3-2.5 3.9-.3z" fill="#fde68a" /></g>,
    // a staff topped with a crystal
    staves: <g><path d="M12 21V8" stroke="#6b4423" strokeWidth="2.6" strokeLinecap="round" /><path d="M12 2l3.5 4.5L12 11 8.5 6.5z" fill={c} /><path d="M8 14l8-2" stroke="#6b4423" strokeWidth="1.6" strokeLinecap="round" /></g>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>{body[suit]}</svg>;
}

// An emblem for each of the eight face cards, in a 40-unit box
function Emblem({ name }: { name: string }) {
  const ink = "#1f2937";
  const e: Record<string, ReactNode> = {
    "The Star": <g><circle cx="20" cy="20" r="15" fill="#312e81" /><path d="M20 6l3.4 8.6 9.2.7-7 6 2.2 9-7.8-4.8-7.8 4.8 2.2-9-7-6 9.2-.7z" fill="#fde68a" /></g>,
    "The Evil One": <g><path d="M7 8l5 5M33 8l-5 5" stroke={ink} strokeWidth="3" strokeLinecap="round" /><path d="M10 14h20v10q0 10-10 12-10-2-10-12z" fill="#7f1d1d" /><path d="M14 22l5 2M26 22l-5 2" stroke="#fde68a" strokeWidth="2.4" strokeLinecap="round" /><path d="M15 31q5-3 10 0" stroke="#fde68a" strokeWidth="2" fill="none" /></g>,
    Moderation: <g><path d="M20 6v26M8 34h24" stroke={ink} strokeWidth="2.6" strokeLinecap="round" /><path d="M8 12h24" stroke={ink} strokeWidth="2.2" /><path d="M8 12l-4 10h8zM32 12l-4 10h8z" fill="#0e7490" /></g>,
    Demise: <g><path d="M20 5c-8 0-12 6-12 12 0 5 3 7 5 8v5h14v-5c2-1 5-3 5-8 0-6-4-12-12-12z" fill="#e5e7eb" stroke={ink} strokeWidth="1.6" /><circle cx="15" cy="18" r="3" fill={ink} /><circle cx="25" cy="18" r="3" fill={ink} /><path d="M18 27v4M22 27v4" stroke={ink} strokeWidth="2" /></g>,
    Balance: <g><circle cx="20" cy="20" r="14" fill="none" stroke={ink} strokeWidth="2.4" /><path d="M20 6a14 14 0 0 1 0 28z" fill={ink} /><circle cx="20" cy="13" r="3.4" fill="#f3f4f6" /><circle cx="20" cy="27" r="3.4" fill={ink} /></g>,
    Endurance: <g><path d="M20 4l14 5v10c0 9-6 14-14 17C12 33 6 28 6 19V9z" fill="#78350f" stroke={ink} strokeWidth="1.8" /><path d="M20 9v22M11 17h18" stroke="#fde68a" strokeWidth="2.4" /></g>,
    "Queen of Air and Darkness": <g><path d="M24 6a14 14 0 1 0 0 28 11 11 0 1 1 0-28z" fill="#4c1d95" /><path d="M9 12l3 5 3-5 3 5 3-5v8H9z" fill="#fde68a" transform="translate(6 -4)" /><circle cx="29" cy="12" r="1.4" fill="#fff" /><circle cx="31" cy="27" r="1.2" fill="#fff" /></g>,
    "The Idiot": <g><path d="M8 20q4-14 12-14t12 14z" fill="#be123c" /><circle cx="8" cy="22" r="3.2" fill="#fde68a" /><circle cx="32" cy="22" r="3.2" fill="#fde68a" /><circle cx="20" cy="6" r="3.2" fill="#fde68a" /><circle cx="20" cy="29" r="9" fill="#fcd9b6" /><circle cx="17" cy="28" r="1.2" fill={ink} /><circle cx="23" cy="28" r="1.2" fill={ink} /><path d="M16 33q4 3 8 0" stroke={ink} strokeWidth="1.4" fill="none" /></g>,
  };
  return <svg width="44" height="44" viewBox="0 0 40 40" aria-hidden>{e[name] ?? <circle cx="20" cy="20" r="12" fill="#9ca3af" />}</svg>;
}

const RANKS = ["", "", "", "", "", "", "", "", "", "", "", "", "Cmdr", "Mstr", "Mast", "Ace"];
const rankLabel = (c: Card) => (c.rank && c.rank > 11 ? ["C", "M", "Ma", "A"][c.rank - 12] : String(c.rank ?? ""));

// A sabacc card face (`small` for a hand shown in a row, `large` for the player's own)
export function SabaccCard({ card, size = "md", selected, onClick, title }: { card: Card; size?: "sm" | "md" | "lg"; selected?: boolean; onClick?: () => void; title?: string }) {
  const [w, h] = size === "sm" ? [34, 50] : size === "lg" ? [78, 112] : [58, 84];
  const suited = !!card.suit;
  const colour = suited ? SUIT_COLOUR[card.suit!] : card.value < 0 ? "#5b21b6" : "#374151";
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? `${card.name} (${card.value})`}
      className="relative shrink-0 select-none rounded-md text-left shadow"
      style={{ width: w, height: h, background: "#f5efe0", border: `2px solid ${selected ? "#facc15" : colour}`, transform: selected ? "translateY(-6px)" : undefined, cursor: onClick ? "pointer" : "default", padding: 0 }}
      data-testid="sabacc-card"
    >
      <span className="absolute left-1 top-0.5 font-bold leading-none" style={{ color: colour, fontSize: size === "sm" ? 10 : size === "lg" ? 17 : 13 }}>{suited ? rankLabel(card) : card.value}</span>
      <span className="absolute inset-0 flex items-center justify-center">{suited ? <Glyph suit={card.suit!} size={size === "sm" ? 16 : size === "lg" ? 44 : 28} /> : <span style={{ transform: `scale(${size === "sm" ? 0.55 : size === "lg" ? 1.25 : 0.85})` }}><Emblem name={card.name} /></span>}</span>
      {!suited && size !== "sm" && <span className="absolute bottom-0.5 left-0 right-0 text-center font-semibold leading-none" style={{ color: colour, fontSize: size === "lg" ? 9 : 7 }}>{card.name.length > 14 ? "Queen of Air" : card.name}</span>}
      {size !== "sm" && <span className="absolute bottom-0.5 right-1 rotate-180 font-bold leading-none" style={{ color: colour, fontSize: size === "lg" ? 15 : 11, display: suited ? undefined : "none" }}>{suited ? rankLabel(card) : ""}</span>}
    </button>
  );
}

// The back of a card: a deep blue with a gold ring and a star
export function CardBack({ size = "md", label }: { size?: "sm" | "md" | "lg"; label?: string }) {
  const [w, h] = size === "sm" ? [34, 50] : size === "lg" ? [78, 112] : [58, 84];
  return (
    <span className="relative inline-block shrink-0 rounded-md shadow" style={{ width: w, height: h, background: "linear-gradient(135deg,#1e3a5f,#0f1f38)", border: "2px solid #8a6d1d" }} title={label} data-testid="card-back">
      <svg viewBox="0 0 40 56" className="absolute inset-0 h-full w-full" aria-hidden>
        <rect x="4" y="4" width="32" height="48" rx="3" fill="none" stroke="#b7791f" strokeWidth="1" />
        <circle cx="20" cy="28" r="9" fill="none" stroke="#b7791f" strokeWidth="1.2" />
        <path d="M20 21l2 5 5 .4-3.8 3.2 1.2 5-4.4-2.7-4.4 2.7 1.2-5-3.8-3.2 5-.4z" fill="#d6a531" />
      </svg>
    </span>
  );
}

// A pazaak card: the main deck's green 1-10, the side deck's blue plus, red minus and blue-and-red flip cards
export function PazaakCardFace({ value, side, played, onClick, disabled, title }: { value?: number; side?: SideCard; played?: boolean; onClick?: () => void; disabled?: boolean; title?: string }) {
  const kind = side ? side.kind : "main";
  const bg = kind === "main" ? "#14532d" : kind === "plus" ? "#1d4ed8" : kind === "minus" ? "#b91c1c" : "linear-gradient(135deg,#1d4ed8 50%,#b91c1c 50%)";
  const text = side ? sideLabel(side) : String(value);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || !onClick}
      title={title}
      className="relative flex shrink-0 select-none items-center justify-center rounded-md font-bold text-white shadow disabled:cursor-default"
      style={{ width: 46, height: 66, background: bg, border: "2px solid #e5e7eb", opacity: played ? 0.45 : 1, fontSize: 18 }}
      data-testid="pazaak-card"
    >
      <span className="absolute inset-1 rounded border border-white/40" />
      {text}
    </button>
  );
}
export { RANKS };

// ---- The game on the 3D table ----
export type Face = { game: "sabacc"; card: Card } | { game: "pazaak"; value?: number; side?: SideCard };
// A card on the table: its back shows where there is no `face`
export interface TableCard { id: string; face?: Face; lifted?: boolean }
export interface TableSeat { laid: TableCard[]; hand?: TableCard[]; chips?: number; turn?: boolean }
export type BoardView =
  // (the player's own seat is the first; `stools` says which of the table's stools each sits on, where they sit at one of a house's tables)
  | { game: "cards"; seats: TableSeat[]; pots: number[]; tap?: (id: string) => void }
  | { game: "dejarik"; state: Dejarik; me: 0 | 1; sel?: string; lit: number[]; push: number[]; hit: string[]; event?: BoardEvent; tap: (space: number) => void };
// What was last done on the dejarik board, for the creatures to act out
export interface BoardEvent { key: number; piece: string; path?: number[]; target?: string }
// `drawn`: how many tables are drawing it (none where no place is shown in 3D: the game's panel then shows the board or the cards itself)
export const useBoard = create<{ view: BoardView | null; drawn: number }>(() => ({ view: null, drawn: 0 }));
export const useBoardDrawn = () => useBoard((s) => s.drawn > 0);
// A game's panel puts its state on the table, and takes it off when the game is left
export function useOnTable(view: BoardView | null) {
  useEffect(() => { useBoard.setState({ view }); });
  useEffect(() => () => useBoard.setState({ view: null }), []);
}

// A face as a picture: the drawing above, laid out as a whole card (78 by 112) and drawn once into a canvas
const [CW, CH] = [78, 112];
function FaceArt({ face }: { face?: Face }) {
  const frame = (fill: string, edge: string) => <rect x="1.5" y="1.5" width={CW - 3} height={CH - 3} rx="6" fill={fill} stroke={edge} strokeWidth="3" />;
  const text = { fontFamily: "sans-serif", fontWeight: 700 };
  if (!face) return (
    <g>
      {frame("#16304f", "#8a6d1d")}
      <rect x="8" y="8" width={CW - 16} height={CH - 16} rx="5" fill="none" stroke="#b7791f" strokeWidth="1.6" />
      <g transform={`translate(${CW / 2 - 36} ${CH / 2 - 50.4}) scale(1.8)`}><circle cx="20" cy="28" r="9" fill="none" stroke="#b7791f" strokeWidth="1.2" /><path d="M20 21l2 5 5 .4-3.8 3.2 1.2 5-4.4-2.7-4.4 2.7 1.2-5-3.8-3.2 5-.4z" fill="#d6a531" /></g>
    </g>
  );
  if (face.game === "pazaak") {
    const kind = face.side?.kind ?? "main";
    return (
      <g>
        {frame(kind === "main" ? "#14532d" : kind === "minus" ? "#b91c1c" : "#1d4ed8", "#e5e7eb")}
        {kind === "flip" && <path d={`M4 ${CH - 4}H${CW - 4}V4z`} fill="#b91c1c" />}
        <rect x="8" y="8" width={CW - 16} height={CH - 16} rx="4" fill="none" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="1.6" />
        <text x={CW / 2} y={CH / 2 + 11} textAnchor="middle" fontSize="32" fill="#fff" {...text}>{face.side ? sideLabel(face.side) : face.value}</text>
      </g>
    );
  }
  const { card } = face;
  const colour = card.suit ? SUIT_COLOUR[card.suit] : card.value < 0 ? "#5b21b6" : "#374151";
  const corner = card.suit ? rankLabel(card) : String(card.value);
  return (
    <g>
      {frame("#f5efe0", colour)}
      <text x="8" y="23" fontSize="20" fill={colour} {...text}>{corner}</text>
      <text x={8 - CW} y={23 - CH} fontSize="20" fill={colour} transform="rotate(180)" {...text}>{corner}</text>
      {card.suit ? <g transform={`translate(${CW / 2 - 23} ${CH / 2 - 23})`}><Glyph suit={card.suit} size={46} /></g> : <g transform={`translate(${CW / 2 - 27} ${CH / 2 - 27}) scale(1.23)`}><Emblem name={card.name} /></g>}
    </g>
  );
}
const PICTURES = new Map<string, THREE.CanvasTexture>();
function pictureOf(face?: Face): THREE.CanvasTexture {
  const key = !face ? "back" : face.game === "sabacc" ? `s${face.card.suit ?? face.card.name}${face.card.rank ?? ""}` : `p${face.side ? sideLabel(face.side) : face.value}`;
  const known = PICTURES.get(key);
  if (known) return known;
  const canvas = Object.assign(document.createElement("canvas"), { width: CW * 3, height: CH * 3 });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  PICTURES.set(key, texture);
  const root = createRoot(document.createElement("div"));
  const done = (svg: SVGSVGElement | null) => {
    if (!svg) return;
    const image = new Image();
    image.onload = () => { canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height); texture.needsUpdate = true; };
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.outerHTML)}`;
    setTimeout(() => root.unmount());
  };
  root.render(<svg ref={done} xmlns="http://www.w3.org/2000/svg" width={CW * 3} height={CH * 3} viewBox={`0 0 ${CW} ${CH}`}><FaceArt face={face} /></svg>);
  return texture;
}

const CARD = { w: 0.105, h: 0.15 };
const CARD_PLANE = new THREE.PlaneGeometry(CARD.w, CARD.h);
type Spot = { at: [number, number, number]; tilt: number; up: boolean; size?: number };
const [FLAT, HALF] = [new THREE.Euler(0, 0, 0, "YXZ"), new THREE.Quaternion()];
// One card, gliding from the deck to its place and turning over as it is shown
function Card3D({ card, spot, from, onTap }: { card: TableCard; spot: Spot; from: [number, number, number]; onTap?: () => void }) {
  const g = useRef<THREE.Group>(null);
  const [face, back] = [pictureOf(card.face), pictureOf()];
  useEffect(() => { g.current?.position.set(...from); g.current?.rotation.set(-Math.PI / 2, Math.PI, 0); }, []);
  useFrame((_, delta) => {
    const c = g.current;
    if (!c) return;
    const k = 1 - Math.exp(-Math.min(delta, 0.1) * 7);
    const [x, y, z] = spot.at;
    const far = Math.hypot(c.position.x - x, c.position.z - z);
    c.position.x += (x - c.position.x) * k;
    c.position.z += (z - c.position.z) * k;
    // (lifted over the table on its way)
    c.position.y += (y + (card.lifted ? 0.03 : 0) + Math.min(0.09, far * 0.35) - c.position.y) * Math.min(1, k * 2);
    c.quaternion.slerp(HALF.setFromEuler(FLAT.set(spot.tilt, spot.up ? 0 : Math.PI, 0, "XYZ")), k);
    c.scale.setScalar(c.scale.x + ((spot.size ?? 1) - c.scale.x) * k);
  });
  return (
    <group ref={g} onClick={onTap ? (e) => { e.stopPropagation(); if (e.delta <= 8) onTap(); } : undefined}>
      <mesh geometry={CARD_PLANE}><meshLambertMaterial map={face} emissive="#ffffff" emissiveMap={face} emissiveIntensity={0.3} /></mesh>
      <mesh geometry={CARD_PLANE} rotation={[0, Math.PI, 0]}><meshLambertMaterial map={back} emissive="#ffffff" emissiveMap={back} emissiveIntensity={0.25} /></mesh>
    </group>
  );
}
// Chips in stacks of ten
function Chips({ count, at, color }: { count: number; at: [number, number]; color: string }) {
  const stacks = Array.from({ length: Math.min(6, Math.ceil(count / 10)) }, (_, i) => Math.min(10, count - i * 10));
  return (
    <group position={[at[0], 0, at[1]]}>
      {stacks.map((n, i) => {
        const x = (i % 3) * 0.05 - (Math.min(3, stacks.length) - 1) * 0.025;
        return Array.from({ length: n }, (_, k) => (
          <mesh key={`${i}|${k}`} position={[x + Math.sin(k * 5 + i) * 0.002, 0.004 + k * 0.0075, Math.floor(i / 3) * 0.05 + Math.cos(k * 3) * 0.002]} geometry={CHIP}><meshLambertMaterial color={k % 2 ? color : "#efe6cf"} emissive={k % 2 ? color : "#efe6cf"} emissiveIntensity={0.15} /></mesh>
        ));
      })}
    </group>
  );
}
const CHIP = new THREE.CylinderGeometry(0.021, 0.021, 0.0065, 14);
const CHIP_COLOURS = ["#b7791f", "#9f1239", "#1e40af", "#166534", "#6b21a8"];

// The cards and chips of a game round a table's top: `ways` the way from its middle to each seat (radians, 0 is +z), `r` the top's radius
export function CardTable({ view, ways, r }: { view: Extract<BoardView, { game: "cards" }>; ways: number[]; r: number }) {
  return (
    <group>
      {/* the deck, in the middle */}
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0.3]}><boxGeometry args={[CARD.w, CARD.h, 0.024]} /><meshLambertMaterial map={pictureOf()} emissive="#223" /></mesh>
      {view.pots.map((n, i) => n > 0 && <Chips key={i} count={n} at={[i ? 0.15 : -0.15, 0.02]} color={i ? "#6b21a8" : "#b7791f"} />)}
      {view.seats.map((s, i) => {
        const way = ways[i] ?? (i * Math.PI * 2) / view.seats.length;
        const rows = Math.ceil(s.laid.length / 5);
        // (the deck, as this seat sees it)
        const from: [number, number, number] = [0, 0.03, 0];
        return (
          <group key={i} rotation={[0, way, 0]}>
            {s.turn && <mesh position={[0, 0.004, r * 0.62]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}><ringGeometry args={[0.19, 0.2, 32]} /><meshBasicMaterial color="#fbbf24" transparent opacity={0.8} /></mesh>}
            {s.laid.map((c, k) => {
              const [row, col, wide] = [Math.floor(k / 5), k % 5, Math.min(5, s.laid.length - Math.floor(k / 5) * 5)];
              return <Card3D key={c.id} card={c} from={from} spot={{ at: [(col - (wide - 1) / 2) * CARD.w * 1.08, 0.006 + k * 0.0006, r * (s.hand?.length ? 0.47 : 0.6) + (row - (rows - 1) / 2) * CARD.h * 0.72], tilt: -Math.PI / 2, up: !!c.face }} />;
            })}
            {/* (the player's own hand, held up before them) */}
            {(s.hand ?? []).map((c, k, all) => <Card3D key={c.id} card={c} from={from} spot={i === 0
              ? { at: [(k - (all.length - 1) / 2) * CARD.w * 1.14, 0.1, r * 0.98], tilt: -0.75, up: true, size: 1.05 }
              : { at: [(k - (all.length - 1) / 2) * CARD.w * 0.5, 0.004 + k * 0.001, r * 0.9], tilt: -Math.PI / 2, up: false, size: 0.8 }} onTap={i === 0 && view.tap ? () => view.tap!(c.id) : undefined} />)}
            {!!s.chips && <Chips count={s.chips} at={[0.27, r * 0.68]} color={CHIP_COLOURS[i % CHIP_COLOURS.length]} />}
          </group>
        );
      })}
    </group>
  );
}

// The camera while a game is on: over the player's own side of the table (`way`), looking down on it, the table moved clear of the game's panel (at the
// right of a wide screen, along the bottom of a narrow one)
export function BoardRig({ at, way, r }: { at: [number, number, number]; way: number; r: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const canvas = useThree((s) => s.gl.domElement);
  const v = useMemo(() => ({ eye: new THREE.Vector3(), look: new THREE.Vector3(), now: new THREE.Vector3(), begun: false }), []);
  useEffect(() => {
    const was = camera.fov;
    camera.fov = 48;
    camera.near = 0.05;
    camera.updateProjectionMatrix();
    return () => { camera.clearViewOffset(); camera.fov = was; camera.near = 0.1; camera.updateProjectionMatrix(); };
  }, [camera]);
  useFrame((_, delta) => {
    const [sin, cos] = [Math.sin(way), Math.cos(way)];
    const wide = window.innerWidth >= 768;
    // (what of the map is left beside or above the panel, 460 pixels wide at the window's right, and how far off the table fits in it)
    const box = canvas.getBoundingClientRect();
    const free = wide ? Math.max(0.35, Math.min(1, (window.innerWidth - 476 - box.left) / size.width)) : Math.max(0.4, Math.min(1, (window.innerHeight * 0.55 - box.top) / size.height));
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const aspect = size.width / size.height;
    const away = Math.max((r * 1.15) / (tan * (wide ? 1 : free)), (r * 1.15) / (tan * aspect * (wide ? free : 1)));
    v.eye.set(at[0] + sin * away * 0.72, at[1] + away * 0.76, at[2] + cos * away * 0.72);
    v.look.set(at[0] + sin * r * 0.12, at[1], at[2] + cos * r * 0.12);
    // (the picture is slid aside, not the camera turned: a table off to one side would be drawn askew)
    const [sx, sy] = wide ? [Math.round((size.width * (1 - free)) / 2), 0] : [0, Math.round((size.height * (1 - free)) / 2)];
    if (camera.view?.offsetX !== sx || camera.view?.offsetY !== sy || camera.view?.fullWidth !== size.width) camera.setViewOffset(size.width, size.height, sx, sy, size.width, size.height);
    const k = v.begun ? 1 - Math.exp(-Math.min(delta, 0.1) * 5) : 1;
    v.begun = true;
    camera.position.lerp(v.eye, k);
    v.now.lerp(v.look, k);
    camera.lookAt(v.now);
  });
  return null;
}
