// The people of a place on the 3D map: those who live and work in it (Life), the party's followers, the friends of a co-op game, strollers, traffic and patrols. Moved
// out of LocalMap.tsx on 2026-12-28.
import { useRef, useState, useEffect, useMemo, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { create } from "zustand";
import { useCoop, type Peer } from "@/lib/coop";
import type { Pet } from "@shared/logic/coop";
import { type Companion, type Cart, isLocal, type Squad, type Occupant, type Standing, type RoomAsset } from "@shared/logic";
import { tokenOf, SIDE_COLORS } from "./sprites";
import { facing } from "./interiors/packs";
import { howDown, motion, nowSeconds, setDown, mountPlace, turnStep, turnPace, type Motion, type TurnStyle, type Turning, seatState, easeSit, smooth, carrying, errandAt, errandLength, type SeatState, type Shot } from "./interiors/limbs";
import { genderOf, smallTalk, type TalkLine } from "@shared/logic/relations";
import { chatter, speak, voicePrefs, type ChatPerson } from "@/lib/voice";
import { pitGossip, pitLines, type Match, type PitItem } from "@shared/logic/pitbets";
import { SEA_Y, UNDER_SWIM_Y, nearest, CartModel } from "./siteAssets";
import { Figure, turnOf, MotionContext, seatFor, SpeederModel } from "./models";
import { figureTop } from "./creatureModels";
import { ShipBody } from "./shipModels";
import { hue } from "./kit";
import { aroundSquares, nearestOpen, route } from "./routing";
import { type V3, Solid, Box, Cyl, isLarge, RIDER_HIPS, Label, Hit, type Sq, ring, along } from "./mapParts";

// What the people of the world know of the party, for their talk (2026-11-02): the party's standing (regard, kept in the campaign, not the
// world) and what it is called. Play keeps it.
// and what the pit is talked of (the news of its bouts) and has on today (its matches, for the bouts the map shows): Play keeps both
export const useTalkWorld = create<{ standing: Standing | null; party: string; pit: PitItem[]; matches: Match[] }>(() => ({ standing: null, party: "the newcomers", pit: [], matches: [] }));
// A line said aloud in the speaker's own voice (voice.ts `speak`, in the background), as loud as they are near the party: nothing past
// HEAR_SQUARES, or with voices off. Resolves when it has been heard.
const HEAR_SQUARES = 12;
// (`off`: where they stand from the party, in squares, so the voice comes from that side: voice.ts `Place`)
function voiceLine(o: Occupant, text: string, far: number, off?: { x: number; y: number }): Promise<void> | undefined {
  if (!(far < HEAR_SQUARES) || !voicePrefs().voice) return undefined;
  const heard = speak(text, { id: o.id, name: o.name, species: o.species, role: o.role, gender: genderOf(o), creature: o.creature, disposition: o.disposition }, { ambient: true, gain: Math.min(1, 1.25 - far / HEAR_SQUARES), at: off && { x: off.x, z: off.y } });
  // (never waited on for longer than a slow reading of it, whatever the sound does)
  return Promise.race([heard, new Promise<void>((done) => setTimeout(done, (4 + text.split(/\s+/).length * 0.6) * 1000))]);
}
// A water craft on the water (shared/logic "Over the water"): how far its model sits under the face of the water (it is drawn standing
// 0.28 up, on its repulsors), and the seat of whoever is at its helm
export const BOAT_FLOAT = -0.22;

// A name that turns to face whoever is looking
// Names are sized to be read from above; from the character's eyes they are a third as large (the crosshair names what it is on)
// The other members of a co-op game who stand in this place, as figures that walk to where they were last seen (lib/coop shares where each stands)
// A figure that goes down into a crouch or onto its belly, and gets up again, eased (`to`: 0 standing, 1 crouched, 2 prone; the head the way it faces)
// (since 2026-10-30 the figure itself bends its knees and lies down: its joints, interiors/limbs.ts humanPose; this tells it which, and with
// `act` what else it is doing: a fight's figures aim, fire, strike and flinch)
// (2026-12-12) `down` (at 0 hit points, disabled): it crumples and goes over, lies limp, and gets up when it is healed (interiors/falls.ts setDown; `who` picks
// whether onto its back or its front); one already down when it is first drawn lies there and is not seen to fall. It was the whole figure tipped over stiff
export function Posture({ to, act, down = false, who = "", children }: { to: number; act?: { current: Motion }; down?: boolean; who?: string; children: ReactNode }) {
  const own = useRef<Motion>(motion());
  const m = act ?? own;
  m.current.posture = (to === 3 ? 3 : to === 2 ? 2 : to === 1 ? 1 : 0);
  const first = useRef(true);
  setDown(m.current, down, nowSeconds(), howDown(who), first.current);
  first.current = false;
  return <MotionContext.Provider value={m}>{children}</MotionContext.Provider>;
}
const rideOf = (key?: string) => {
  if (!key) return null;
  const [look, model, seats, name] = key.split("|");
  return { look: look || undefined, model: model || "Landspeeder", seats: Number(seats) || undefined, name: name || model };
};
// (`water`: the place's water, for a player at the helm of a craft, drawn in it on the water)
function PeerFigure({ name, color, peer, here, water }: { name: string; color: string; peer?: Peer; here: string; water?: "sea" | "under" | null }) {
  const group = useRef<THREE.Group>(null);
  const yaw = useRef<number | null>(null);
  const at = useRef<{ x: number; y: number; h: number } | null>(null);
  const ride = useMemo(() => rideOf(peer?.r), [peer?.r]);
  useFrame((_, dt) => {
    if (!group.current || !peer || peer.a !== here) return void (group.current && (group.current.visible = false));
    if (!at.current) at.current = { x: peer.x, y: peer.y, h: peer.h ?? 0 };
    const k = Math.min(1, dt * 12);
    at.current.x += (peer.x - at.current.x) * k;
    at.current.y += (peer.y - at.current.y) * k;
    at.current.h += ((peer.h ?? 0) - at.current.h) * Math.min(1, dt * 16);
    group.current.visible = true;
    group.current.position.set(at.current.x + 0.5, at.current.h + (ride ? (water === "under" ? UNDER_SWIM_Y : SEA_Y) + BOAT_FLOAT : 0), at.current.y + 0.5);
    // turns the short way round to the way they face
    const want = peer.f || 0;
    if (yaw.current === null) yaw.current = want;
    const turn = Math.atan2(Math.sin(want - yaw.current), Math.cos(want - yaw.current));
    yaw.current += turn * Math.min(1, dt * 14);
    group.current.rotation.y = yaw.current;
  });
  return (
    <group ref={group} visible={false} raycast={() => null}>
      {ride ? (
        <SpeederModel model={ride.model} look={ride.look} name={ride.name} seats={ride.seats} crew={[{ kind: "player", ring: color, name }]} />
      ) : (
        <Posture to={peer?.s ?? 0}>
          <Figure kind="player" ring={color} name={name} marker />
        </Posture>
      )}
    </group>
  );
}
// The companions and beasts of another member, walking behind them on this screen (their owner's screen draws them for real)
function PeerPets({ pets, who, here, open, height }: { pets: Pet[]; who: string; here: string; open: (x: number, y: number) => boolean; height: () => number }) {
  const feet = useRef({ x: 0, y: 0 });
  useFrame(() => {
    const spot = useCoop.getState().peers[who];
    if (spot && spot.a === here) feet.current = { x: spot.x, y: spot.y };
  });
  return (
    <>
      {pets.map((p, i) => (
        <Follower key={`${here}:${who}:${p.id}`} companion={{ ...p, id: `${who}-${p.id}` } as unknown as Companion} index={i + 3} feet={feet} open={open} height={height} />
      ))}
    </>
  );
}
export function CoopPeers({ hereId, open, height, water }: { hereId: string; open: (x: number, y: number) => boolean; height: () => number; water?: "sea" | "under" | null }) {
  const members = useCoop((s) => s.members);
  const me = useCoop((s) => s.me);
  const peers = useCoop((s) => s.peers);
  return (
    <>
      {members.filter((m) => m.id !== me && m.connected && m.areaId === hereId).map((m) => (
        <group key={m.id}>
          <PeerFigure name={m.name} color={m.color} peer={peers[m.id]} here={hereId} water={water} />
          {peers[m.id]?.a === hereId && !!m.pets?.length && <PeerPets pets={m.pets} who={m.id} here={hereId} open={open} height={height} />}
        </group>
      ))}
    </>
  );
}

export const WOOD = "#8b5e3c";
const WOOD_DARK = "#5f3f28";
const DARK = "#27303b";
const GLOW = "#5ad1ff";
const AMBER = "#f0a03c";
type Brain = "patron" | "staff" | "musician" | "droid" | "post" | "round" | "still" | "dealer" | "spectator";

// What a scene offers the people in it, in its own squares
export interface Setting {
  open: (x: number, y: number) => boolean;
  // Where people sit, by the table or booth they sit at
  // (a table with stools of its own, a Sabacc table's: the square each stands nearest, where it is and the way it faces, in the squares'
  // own coordinates: whoever sits there sits on it)
  seats: { id: string; centre: V3; spots: Sq[]; stools?: { spot: Sq; x: number; y: number; face: number }[] }[];
  // Counters: the side customers come up to and the side staff stand on
  counters: { asset: RoomAsset; front: Sq[]; behind: Sq[] }[];
  // The band's stage and how high it stands
  stage: Sq[];
  stageHeight: number;
  // A sentry's round, and where the one on the post keeps watch
  round: Sq[];
  watch: Sq;
  // Where people come in and go out
  doors: Sq[];
  // An arena's stands: how high a square of them stands (the crowd is drawn on top), and the middle of its pit, which they watch
  stands?: (s: Sq) => number | undefined;
  pit?: Sq;
  // The height of the open ground at a point of the street (a district's rolling ground: shared/logic districtGround; x + 0.5 is a square's middle)
  ground?: (x: number, z: number) => number;
  // What the people here talk about (relations.ts `talkPlace`), and where they are, for the model that makes their lines (relations.ts `chatScene`)
  talk?: string;
  scene?: string;
  // Two people of the scene as the model is told of them (`talkersOf`), and what the town says
  talkers?: (a: Occupant, b: Occupant) => [ChatPerson, ChatPerson];
  news?: string;
}

interface Agent {
  // The plan asset this person stands for
  key: string;
  occupant: Occupant;
  brain: Brain;
  // Their seat, place behind the counter, place on the stage, post or dock
  home: Sq;
  counter?: string;
  x: number;
  y: number;
  path: Sq[];
  goal?: Sq;
  // Seconds to stay once they get where they are going
  wait: number;
  doing: string;
  face?: Sq | (() => Sq | undefined);
  then?: () => void;
  call?: { near: Sq; done: () => void };
  leg: number;
  swap?: boolean;
  phase: number;
  // Their day takes them elsewhere: they are on their way out
  leaving?: boolean;
  // Seconds they have stood on a square the party or a follower stands on (they step aside)
  crowded?: number;
  // Kept in the seat for a game that is on (nothing else takes them away from it)
  held?: boolean;
  // At a table: what the figure is told (sitting, what the hands do), how far down on the stool it is (0 to 1), the stool, and seconds to the next gesture
  pose: { current: SeatState };
  stool?: { spot: Sq; x: number; y: number; face: number };
  sitK: number;
  gesture: number;
  shots: number;
  // Talking with someone (2026-11-02): the lines (they come in from the model as it makes them, voice.ts `chatter`; `done` once all are in),
  // whose turn, seconds to the next, and the clock at the last line said; the one who began it keeps the time and can stop the model
  talk?: { with: Agent; lines: TalkLine[]; i: number; next: number; lead: boolean; done?: boolean; last?: number; cancel?: () => void; speaking?: boolean };
  // A spectator cheering: seconds left
  cheer?: number;
  // A monster or a creature (models.tsx turnOf): how it turns, and its turn now (interiors/limbs.ts turnStep): it steps round before it walks off
  turn?: TurnStyle;
  turning?: Turning;
}
// What Play may ask of the people of the room the party is in (set while a Life is drawn)
export const lifeLink: { current: LifeApi | null } = { current: null };

export interface LifeApi {
  // The people at a card table's stools and who deals, and which stools are free (in the table's own order)
  table: (assetId: string) => { players: { id: string; name: string; note?: string; stool: number }[]; dealer?: { id: string; name: string }; free: number[] };
  // Patrons not seated are asked to take free stools of a table, up to `count` of them
  recruit: (assetId: string, count: number) => void;
  // A person at a table makes a gesture, says something, or is kept in their seat while a game is on
  gesture: (occupantId: string, shot: Shot) => void;
  say: (occupantId: string, text: string) => void;
  hold: (occupantIds: string[], on: boolean) => void;
  // The member of staff at a counter, if anyone serves there
  servedBy: (counterId: string) => Occupant | undefined;
  // Ask them over to the side of the counter nearest the party; `done` when they are there
  summon: (counterId: string, near: Sq, done: () => void) => boolean;
}

export const sqKey = (s: Sq) => `${s.x},${s.y}`;
export const apart = (a: Sq, b: Sq) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const between = (low: number, high: number) => low + Math.random() * (high - low);
const anyOf = <T,>(items: T[]): T | undefined => items[Math.floor(Math.random() * items.length)];
export const squareOf = (a: { x: number; y: number }): Sq => ({ x: Math.round(a.x), y: Math.round(a.y) });

// Who stands where on the map the party is on (2026-10-26, the user: "followers and party members should be at least one square away
// from the party leader when stationary; npcs, droids, party members should NEVER share the same square when stationary"). The leader,
// the companions and beasts following, the people of the room or street and those of an encounter each claim, by id, the square they
// stand on or the one they are walking to, in the party's squares; a follower or someone going about their day takes a square nobody
// else has claimed, and someone standing where the leader stops steps aside.
export const claims = new Map<string, string>();
export const claimSquare = (id: string, sq: Sq | null) => (sq ? claims.set(id, sqKey(sq)) : claims.delete(id));
export const claimedBy = (sq: Sq, self?: string): string | undefined => {
  const key = sqKey(sq);
  for (const [id, at] of claims) if (id !== self && at === key) return id;
  return undefined;
};
// (read by the play-through test and the tests: who stands on each square)
if (typeof window !== "undefined") (window as unknown as { __claims?: () => Record<string, string> }).__claims = () => Object.fromEntries(claims);
// The squares a follower may stand on round the leader: open, nobody else's, at least `gap` squares from the leader (one clear square
// between them), the nearest to where the follower is now, a little behind the leader; closer in only where the room leaves no such square
function followSpot(open: (x: number, y: number) => boolean, lead: Sq, from: Sq, self: string, behind: Sq, gap = 2): Sq {
  for (const min of [gap, 1]) {
    let best: Sq | null = null;
    let bestScore = Infinity;
    for (let r = min; r <= min + 3; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const q = { x: lead.x + dx, y: lead.y + dy };
        if (!open(q.x, q.y) || claimedBy(q, self)) continue;
        const score = Math.hypot(q.x - from.x, q.y - from.y) * 0.6 + r * 1.2 - (dx * behind.x + dy * behind.y) * 0.5;
        if (score < bestScore) [best, bestScore] = [q, score];
      }
      if (best) return best;
    }
  }
  return nearestOpen((x, y) => open(x, y) && !claimedBy({ x, y }, self) && (x !== lead.x || y !== lead.y), lead);
}

// Where everyone in the room the party is in is drawn just now, by plan asset, in the room's squares
const drawnAt = new Map<string, Sq>();
export const whereNow = (assetId: string): Sq | undefined => drawnAt.get(assetId);
// And the way each faces (the figure's turn, atan2(dx, dy)): a watcher sees what is in front of it (shooter.ts noticeRate)
const drawnFace = new Map<string, number>();
export const facingNow = (assetId: string): number | undefined => drawnFace.get(assetId);

// What a musician plays, held in front of them
function Instrument({ name = "" }: { name?: string }) {
  const n = name.toLowerCase();
  if (/drum/.test(n)) return <Cyl at={[0, 0.62, 0.26]} r={0.16} h={0.22} color="#a33b3b" />;
  if (/lute|mandoviol|xantha/.test(n)) return <><Box at={[0.05, 0.72, 0.2]} size={[0.24, 0.3, 0.07]} color={WOOD} rot={[0, 0, 0.5]} /><Box at={[-0.13, 0.94, 0.2]} size={[0.04, 0.34, 0.04]} color={WOOD_DARK} rot={[0, 0, 0.5]} /></>;
  if (/ommni|bandfill|traz/.test(n)) return <><Box at={[0, 0.7, 0.28]} size={[0.44, 0.08, 0.2]} color={DARK} /><Box at={[0, 0.75, 0.28]} size={[0.36, 0.02, 0.12]} color={GLOW} glow={1.2} /></>;
  // Horns and pipes
  return <Solid at={[0.06, 0.9, 0.28]} color="#d9b45a" rot={[1.2, 0, 0]}><cylinderGeometry args={[0.03, 0.09, 0.5, 10]} /></Solid>;
}

// Which way of life someone has, from who they are and what stands near them
function brainOf(o: Occupant, home: Sq, setting: Setting, guards: number): { brain: Brain; counter?: string } {
  // An arena's crowd stands on the stands and watches the pit
  if (o.role === "spectator" && setting.stands?.(home) !== undefined) return { brain: "spectator" };
  // The croupier of a house with a Sabacc table sits at it and deals
  if (o.role === "croupier" && setting.seats.some((s) => s.stools?.length)) return { brain: "dealer" };
  if (o.role === "guard") return { brain: guards === 0 ? "post" : guards === 1 ? "round" : "still" };
  if (o.disposition === "hostile") return { brain: "still" };
  if (o.role === "musician" && setting.stage.length) return { brain: "musician" };
  if (o.role === "service droid") return { brain: "droid" };
  if (isLocal(o) || /smuggler|bounty|informant|gambler|pilot for hire/.test(o.role)) return { brain: "patron" };
  const counter = setting.counters.find((c) => [...c.behind, ...c.front].some((s) => s.x === home.x && s.y === home.y));
  return counter ? { brain: "staff", counter: counter.asset.id } : { brain: "still" };
}

// Who someone is, for the model that makes what they say (voice.ts `chatter`)
export const chatPerson = (o: Pick<Occupant, "id" | "name" | "species" | "role" | "gender">): ChatPerson => ({ id: o.id, name: o.name, species: o.species, role: o.role, gender: o.gender });
// How long a line of talk stays up (a reading pace), and how long two people wait for the model's next line before they give up
const talkSeconds = (text: string) => Math.min(6, Math.max(2.4, text.split(/\s+/).length * 0.33));
const TALK_PATIENCE = 25;
// The town's talk of the party is given to one talk in three (given to every one, the model talks of nothing else): the rest are of their own lives
const gossip = (seed: number, news?: string) => (Math.floor(seed / 7) % 3 === 0 ? news : undefined);
// A talk of the pit (HOUSE RULE, 2026-11-02): by each item's own chance (3 in 10 the day of the bout, 1 in 5 the day after, 1 in 10, 1 in 20; on the
// Friday before, 1 in 8 for each day of the weekend), more in the arena itself; the model is given the news, the stock lines are said where it is not running
function pitTalk(seed: number, boost: number): { news: string; lines: () => TalkLine[] } | undefined {
  const item = pitGossip(useTalkWorld.getState().pit, seed, boost);
  return item ? { news: `${item.kind === "result" ? "Everyone has heard of the pit" : "Everyone is talking of the pit"}: ${item.text}.`, lines: () => pitLines(item, seed) } : undefined;
}

export function Life({ people, setting, party, frozen, fighting, onTap, api, record, origin = { x: 0, y: 0 } }: {
  // Who is here; `at` is their place in the plan, or none for someone visiting (they take a free seat)
  people: { key: string; occupant: Occupant; at: Sq | null }[];
  setting: Setting;
  // Where the party stands, in the scene's squares (none: it is not here)
  party: () => Sq | null;
  // Whether someone has noticed the party and stands watching it
  frozen: (o: Occupant) => boolean;
  // Whether someone is in a real-time fight, which draws them itself: not shown here meanwhile, and those who fell in it do not walk out by the door
  fighting?: (o: Occupant) => boolean;
  onTap?: (agent: { key: string; occupant: Occupant; at: Sq; counter?: string }) => void;
  api?: { current: LifeApi | null };
  // Keep where everyone is drawn, for a fight that starts here
  record?: boolean;
  // Where the scene's squares start in the party's (a room's corner on its building's grid), for the squares claimed (`claims`)
  origin?: Sq;
}) {
  const signature = people.map((p) => `${p.key}:${p.occupant.id}`).join();
  // Everyone drawn: those here, and those on their way out. Newcomers once the scene is up walk
  // in from the nearest door; those whose day takes them elsewhere walk out by one.
  const roster = useRef<Agent[]>([]);
  const shown = useRef(false);
  const [, redraw] = useState(0);
  const fought = useRef(new Set<string>());
  if (fighting) for (const a of roster.current) if (fighting(a.occupant)) fought.current.add(a.key);
  useMemo(() => {
    const list = roster.current;
    const wanted = new Set(people.map((p) => p.key));
    for (let i = list.length - 1; i >= 0; i--) if (!wanted.has(list[i].key) && fought.current.has(list[i].key)) drawnAt.delete(list.splice(i, 1)[0].key);
    for (const a of list) {
      if (wanted.has(a.key) || a.leaving) continue;
      Object.assign(a, { leaving: true, path: [], goal: undefined, then: undefined, call: undefined, wait: 0 });
    }
    let guards = list.filter((a) => a.occupant.role === "guard" && !a.leaving).length;
    const taken = new Set(list.map((a) => sqKey(a.home)));
    for (const p of people) {
      const known = list.find((a) => a.key === p.key);
      if (known) {
        // Turned back before they got out
        if (known.leaving) Object.assign(known, { leaving: false, path: [], wait: 0, doing: known.brain === "patron" ? "back" : known.doing });
        known.occupant = p.occupant;
        continue;
      }
      const seat = setting.seats.flatMap((s) => s.spots).find((q) => !taken.has(sqKey(q)));
      let spot = p.at ?? seat ?? nearestOpen((x, y) => setting.open(x, y) && !taken.has(`${x},${y}`), setting.watch);
      const { brain, counter } = brainOf(p.occupant, spot, setting, guards);
      // (the dealer's stool is the first of a table's, kept for them)
      if (brain === "dealer") {
        const mine = setting.seats.flatMap((s) => (s.stools?.length ? [s.stools[0].spot] : [])).find((q) => !taken.has(sqKey(q)));
        if (mine) spot = mine;
      }
      // Those already in the room when the scene opens are at the tables, most of them (a Sabacc table's stools fill)
      if (brain === "patron" && !(shown.current && setting.doors.length) && Math.random() < 0.8) {
        const free = setting.seats.flatMap((s) => (s.stools ?? []).slice(1).map((t) => t.spot)).filter((q) => !taken.has(sqKey(q)));
        if (free.length) spot = free[Math.floor(Math.random() * free.length)];
      }
      taken.add(sqKey(spot));
      const door = shown.current && setting.doors.length ? [...setting.doors].sort((a, b) => apart(a, spot) - apart(b, spot))[0] : undefined;
      if (p.occupant.role === "guard") guards++;
      const start = door ?? spot;
      const a: Agent = { turn: turnOf(tokenOf(p.occupant), p.occupant.name, p.occupant.creature, p.occupant.size), key: p.key, occupant: p.occupant, brain, counter, home: spot, x: start.x, y: start.y, path: [], wait: door ? 0 : between(1, 12), doing: brain === "patron" ? (door ? "arriving" : "seated") : brain === "spectator" ? "watching" : brain === "musician" ? "playing" : brain === "dealer" ? (door ? "arriving" : "dealing") : brain, leg: 0, phase: Math.random() * 6, pose: { current: { ...seatState(), act: brain === "dealer" ? "deal" : "hold", cards: brain === "dealer" ? 0 : 2 } }, sitK: 0, gesture: between(1, 6), shots: 0 };
      if (door) a.path = route(setting.open, door, [spot]) ?? [];
      list.push(a);
    }
  }, [signature]);
  const agents = roster.current;
  useEffect(() => {
    shown.current = true;
  }, []);
  const groups = useRef<Record<string, THREE.Group | null>>({});
  const band = useRef({ playing: true, timer: between(45, 80) });
  // An arena's crowd roars together now and then
  const roar = useRef(between(6, 14));
  const [playing, setPlaying] = useState(true);
  const [bubbles, setBubbles] = useState<Record<string, string>>({});
  const saying = useRef<Record<string, number>>({});
  const dirty = useRef(new Set<string>());
  const orders = useRef<{ counter: string; at: Sq }[]>([]);
  const still = useRef({ at: "", for: 0, served: -60, clock: 0 });
  const notes = useRef<THREE.Group>(null);

  const say = (a: Agent, text: string, seconds = 3) => {
    saying.current[a.key] = still.current.clock + seconds;
    setBubbles((b) => ({ ...b, [a.key]: text }));
  };
  // Two people talk (2026-11-02; the user: "We need NPCs that talk to one another"): they face each other and take turns at a few lines,
  // made by the local model (voice.ts `chatter`; the stock lines of relations.ts `smallTalk` only when it is not running), the one speaking
  // with a hand that gestures (limbs.ts "talk"); either walking off ends it. The model makes one talk at a time on the page: while another is
  // going, nobody stops to talk.
  const talking = (a: Agent) => !!a.talk;
  const converse = (a: Agent, b: Agent) => {
    if (a === b || talking(a) || talking(b) || a.leaving || b.leaving || a.held || b.held || b.path.length || b.call || frozen(a.occupant) || frozen(b.occupant)) return false;
    const seed = hue(`${a.key}|${b.key}|${Math.floor(still.current.clock / 60)}`);
    const lines: TalkLine[] = [];
    const lead: NonNullable<Agent["talk"]> = { with: b, lines, i: 0, next: 0.3, lead: true, last: still.current.clock };
    const [ta, tb] = setting.talkers?.(a.occupant, b.occupant) ?? [chatPerson(a.occupant), chatPerson(b.occupant)];
    // (a talk of the pit now and then: its bouts of the last days and the coming ones, shared/logic/pitbets.ts pitNews, more in the arena itself)
    const pit = pitTalk(seed, setting.talk === "arena" ? 3 : 1);
    const cancel = chatter({ a: ta, b: tb, scene: setting.scene ?? "", news: pit?.news ?? gossip(seed, setting.news), turns: 2 + (seed % 3), fallback: () => (pit ? pit.lines() : smallTalk(setting.talk ?? "any", seed)), onLine: (line) => lines.push(line), onEnd: () => { lead.done = true; } });
    if (!cancel) return false;
    lead.cancel = cancel;
    a.talk = lead;
    b.talk = { with: a, lines, i: 0, next: 0, lead: false };
    a.face = () => squareOf(b);
    b.face = () => squareOf(a);
    // (kept from their own business until the talk ends, which lets them go again)
    a.wait = Math.max(a.wait, 60);
    b.wait = Math.max(b.wait, 60);
    return true;
  };
  const endTalk = (a: Agent) => {
    const b = a.talk?.with;
    (a.talk?.lead ? a.talk : b?.talk)?.cancel?.();
    for (const x of [a, b]) if (x) {
      x.talk = undefined;
      if (x.pose.current.stand === "talk") x.pose.current.stand = undefined;
      x.wait = Math.min(x.wait, between(2, 6));
    }
  };
  // Someone to talk to: another person here, close by and not busy
  const nearby = (a: Agent, reach: number, ok: (o: Agent) => boolean) =>
    agents.filter((o) => o !== a && !o.leaving && !o.talk && !o.path.length && o.brain === a.brain && apart(squareOf(o), squareOf(a)) <= reach && ok(o)).sort((p, q) => apart(squareOf(p), squareOf(a)) - apart(squareOf(q), squareOf(a)))[0];
  const mapSq = (s: Sq): Sq => ({ x: s.x + origin.x, y: s.y + origin.y });
  // (a square someone else here is going to or standing on, or that the party or a follower has claimed)
  const claimed = (s: Sq, self: Agent) => agents.some((o) => o !== self && ((o.goal && o.goal.x === s.x && o.goal.y === s.y) || (!o.path.length && squareOf(o).x === s.x && squareOf(o).y === s.y))) || !!claimedBy(mapSq(s), `life:${self.key}`);
  const homeOfOther = (s: Sq, self: Agent) => agents.some((o) => o !== self && o.home.x === s.x && o.home.y === s.y);
  // Set off for the nearest free one of the given squares, to do something there for a while
  const goTo = (a: Agent, goals: Sq[], doing: string, wait: number, face?: Agent["face"], then?: () => void) => {
    const me = party();
    const free = goals.filter((g) => setting.open(g.x, g.y) && !claimed(g, a) && !(me && me.x === g.x && me.y === g.y));
    const path = free.length ? route(setting.open, squareOf(a), free) : null;
    if (!path) {
      a.wait = between(2, 5);
      return false;
    }
    a.path = path;
    a.goal = path.length ? path[path.length - 1] : undefined;
    a.doing = doing;
    a.wait = wait;
    a.face = face;
    a.then = path.length ? then : undefined;
    // Already there
    if (!path.length) then?.();
    return true;
  };
  const seatOf = (s: Sq) => setting.seats.find((seat) => seat.spots.some((p) => p.x === s.x && p.y === s.y));
  const leaveSeat = (a: Agent) => {
    const seat = seatOf(squareOf(a));
    if (seat && agents.some((o) => o.brain === "droid")) dirty.current.add(seat.id);
  };
  const freeSeats = (a: Agent) => setting.seats.flatMap((seat) => seat.spots).filter((s) => !homeOfOther(s, a) && !claimed(s, a));
  // A stool of a Sabacc table (2026-10-27): whoever stands at its square sits on it; those who like a game choose one now and then
  const stoolAt = (s: Sq) => setting.seats.flatMap((t) => t.stools ?? []).find((t) => t.spot.x === s.x && t.spot.y === s.y);
  const pickSeat = (a: Agent) => {
    const all = freeSeats(a);
    const stools = all.filter((s) => !!stoolAt(s));
    return stools.length && Math.random() < 0.6 ? anyOf(stools) : anyOf(all);
  };
  const tabled = setting.seats.some((s) => s.stools?.length);
  const facing = (seat?: Setting["seats"][number]): Sq | undefined => (seat ? { x: seat.centre[0] - 0.5, y: seat.centre[2] - 0.5 } : undefined);
  const fronts = setting.counters.flatMap((c) => c.front);
  const counterAt = (s: Sq) => setting.counters.find((c) => c.front.some((f) => f.x === s.x && f.y === s.y));
  const centreOf = (asset: RoomAsset): Sq => ({ x: asset.x + (asset.w - 1) / 2, y: asset.y + (asset.h - 1) / 2 });
  // The middle of the stage, where the music is shown rising, and the room the band plays to
  const audience: Sq = setting.stage.length ? { x: setting.stage.reduce((s, q) => s + q.x, 0) / setting.stage.length, y: setting.stage.reduce((s, q) => s + q.y, 0) / setting.stage.length } : setting.watch;
  const roomCentre = setting.watch;
  const order = (a: Agent) => () => {
    const counter = counterAt(squareOf(a));
    if (!counter) return;
    a.face = centreOf(counter.asset);
    orders.current = [...orders.current.slice(-8), { counter: counter.asset.id, at: squareOf(a) }];
  };

  const think = (a: Agent) => {
    // (kept in their seat by a game that is on)
    if (a.held) return void (a.wait = 3);
    const roll = Math.random();
    const r = roll;
    if (a.leaving) {
      // Taken off the roster after this frame's round
      const gone = () => {
        a.doing = "gone";
      };
      if (!setting.doors.length || !goTo(a, setting.doors, "leaving", 0, undefined, gone)) gone();
      return;
    }
    if (a.brain === "patron") {
      if (a.doing === "seated") {
        const atBar = agents.filter((o) => o.doing === "at the bar").length;
        const others = agents.filter((o) => o !== a && o.brain === "patron" && o.doing === "seated" && !o.path.length);
        // (one at a Sabacc table keeps to the game: they get up much more rarely)
        const r = stoolAt(squareOf(a)) ? 0.45 + Math.random() * 0.55 : roll;
        if (r < 0.3 && fronts.length && atBar < 2) {
          leaveSeat(a);
          goTo(a, fronts, "at the bar", between(8, 16), undefined, order(a));
        } else if (r < 0.45 && others.length) {
          const other = anyOf(others)!;
          leaveSeat(a);
          goTo(a, ring(squareOf(other)), "visiting", between(10, 20), () => squareOf(other), () => void converse(a, other));
        } else if (r < 0.55) {
          const seat = pickSeat(a);
          if (seat) {
            leaveSeat(a);
            a.home = seat;
            goTo(a, [seat], "seated", stoolAt(seat) ? between(40, 100) : between(15, 40), facing(seatOf(seat)));
          } else a.wait = between(10, 25);
        } else if (r < 0.75 && !stoolAt(squareOf(a))) {
          // A word with whoever sits at the same table, or stands close by
          const mate = nearby(a, 2, (o) => o.doing === "seated" && !stoolAt(squareOf(o)));
          if (!mate || !converse(a, mate)) a.wait = between(10, 30);
        } else a.wait = between(10, 30);
      } else {
        // Back to a seat, sometimes another one
        if (Math.random() < 0.25) a.home = pickSeat(a) ?? a.home;
        if (!goTo(a, [a.home], "seated", stoolAt(a.home) ? between(40, 100) : between(15, 40), facing(seatOf(a.home)))) a.home = pickSeat(a) ?? a.home;
      }
    } else if (a.brain === "dealer") {
      // The croupier sits at the table and deals; now and then they call the game
      if (apart(squareOf(a), a.home) > 0) goTo(a, [a.home], "dealing", between(6, 12), facing(seatOf(a.home)));
      else {
        a.doing = "dealing";
        a.face = facing(seatOf(a.home));
        a.wait = between(8, 16);
        if (Math.random() < 0.5) say(a, anyOf(["Place your bets.", "Cards are down.", "Ante up, friends.", "The shift is on.", "Sabacc!", "Last call for bets."])!, 3);
      }
    } else if (a.brain === "staff") {
      const counter = setting.counters.find((c) => c.asset.id === a.counter);
      if (!counter) return void (a.wait = 10);
      const nearest = (to: Sq) => [...counter.behind].filter((s) => setting.open(s.x, s.y)).sort((p, q) => Math.hypot(p.x - to.x, p.y - to.y) - Math.hypot(q.x - to.x, q.y - to.y)).slice(0, 1);
      if (a.call) {
        const { near, done } = a.call;
        a.call = undefined;
        const there = nearest(near);
        const arrive = () => {
          a.doing = "attending";
          say(a, anyOf(["What'll it be?", "What can I get you?", "Yes?", "Need something?"])!);
          done();
        };
        if (!there.length || !goTo(a, there, "attending", 20, near, arrive)) {
          a.path = [];
          a.face = near;
          a.wait = 20;
          arrive();
        }
      } else if (orders.current.some((o) => o.counter === counter.asset.id)) {
        const order = orders.current.splice(orders.current.findIndex((o) => o.counter === counter.asset.id), 1)[0];
        goTo(a, nearest(order.at), "serving", between(3, 6), order.at, () => Math.random() < 0.3 && say(a, anyOf(["Here you go.", "On the house. Not.", "Another?"])!));
      } else if (r < 0.5) {
        const elsewhere = counter.behind.filter((s) => apart(s, squareOf(a)) > 0);
        if (elsewhere.length) goTo(a, [anyOf(elsewhere)!], "pacing", between(5, 12), centreOf(counter.asset));
        else a.wait = between(4, 9);
      }
      else if (r < 0.62) {
        // Two of the staff behind one counter (a pair of bookmakers, two at a bar) pass the time
        const mate = nearby(a, 3, (o) => o.counter === a.counter);
        if (!mate || !converse(a, mate)) a.wait = between(4, 9);
      } else a.wait = between(4, 9);
    } else if (a.brain === "spectator") {
      // On the stands: watching the pit, cheering now and then, a word with a neighbour
      a.face = setting.pit ?? setting.watch;
      if (r < 0.4) {
        a.cheer = between(1.5, 4);
        a.wait = a.cheer + between(1, 4);
        if (Math.random() < 0.15) say(a, anyOf(["Get up!", "Finish it!", "Come on!", "Hit him!", "Again! Again!", "That's my credits!"])!, 2);
      } else if (r < 0.55) {
        const mate = nearby(a, 2, () => true);
        if (!mate || !converse(a, mate)) a.wait = between(3, 8);
      } else a.wait = between(3, 8);
    } else if (a.brain === "musician") {
      if (band.current.playing) {
        if (apart(squareOf(a), a.home) === 0 && !a.path.length) {
          a.doing = "playing";
          a.face = roomCentre;
          a.wait = 2;
        } else goTo(a, [a.home], "playing", 2, roomCentre);
      } else {
        // On a break: mingle with someone, sit in at a table, or go up to the bar
        leaveSeat(a);
        const patrons = agents.filter((o) => o.brain === "patron" && !o.path.length);
        if (r < 0.35 && patrons.length) {
          const other = anyOf(patrons)!;
          goTo(a, ring(squareOf(other)), "mingling", between(10, 20), () => squareOf(other), () => void converse(a, other));
        } else if (r < 0.7 && freeSeats(a).length) {
          const seat = anyOf(freeSeats(a))!;
          goTo(a, [seat], "sitting in", between(12, 22), facing(seatOf(seat)));
        } else if (fronts.length) {
          goTo(a, fronts, "at the bar", between(8, 15), undefined, order(a));
        } else a.wait = between(5, 10);
      }
    } else if (a.brain === "droid") {
      const mess = setting.seats.find((seat) => dirty.current.has(seat.id) && !agents.some((o) => o.brain === "patron" && o.doing === "seated" && seat.spots.some((s) => s.x === o.home.x && s.y === o.home.y && apart(squareOf(o), s) === 0)));
      const me = party();
      if (mess) {
        goTo(a, mess.spots, "cleaning", 4, undefined, () => dirty.current.delete(mess.id));
      } else if (r < 0.2 && me && still.current.for > 5 && still.current.clock - still.current.served > 45) {
        still.current.served = still.current.clock;
        goTo(a, ring(me), "serving", 4, () => party() ?? undefined, () => say(a, anyOf(["Beep-boop? (A drink?)", "Bweep! (Order?)", "Whirr. (Refill?)"])!));
      } else if (r < 0.5) {
        const customer = anyOf(agents.filter((o) => o.brain === "patron" && o.doing === "seated" && !o.path.length));
        if (customer) goTo(a, ring(squareOf(customer)), "serving", 4, () => squareOf(customer));
        else a.wait = between(3, 6);
      } else goTo(a, [a.home], "docked", between(6, 12));
    } else if (a.brain === "post") {
      if (apart(squareOf(a), a.home) > 0) goTo(a, [a.home], "post", 2, setting.watch);
      else {
        a.face = setting.watch;
        a.wait = 2;
      }
    } else if (a.brain === "round") {
      const post = agents.find((o) => o.brain === "post");
      if (a.doing === "checking in" && post) {
        // Change places now and then: the one on the round takes the post
        if (a.swap) {
          a.swap = false;
          a.brain = "post";
          post.brain = "round";
          [a.home, post.home] = [post.home, a.home];
          post.leg = 0;
          post.path = [];
          post.wait = 0.5;
          post.doing = "round";
          say(a, "I'll take the post.", 2.5);
          goTo(a, [a.home], "post", 2, setting.watch);
          return;
        }
        a.doing = "round";
      }
      if (a.leg < setting.round.length) {
        goTo(a, [setting.round[a.leg]], "round", between(1, 3));
        a.leg++;
      } else if (post) {
        a.leg = 0;
        goTo(a, ring(post.home), "checking in", 3.5, () => squareOf(post), () => {
          say(a, anyOf(["All quiet.", "Nothing out there.", "Round's clear."])!, 2.5);
          say(post, anyOf(["Stay sharp.", "Good. Carry on.", "Keep your eyes open."])!, 2.5);
          post.face = squareOf(a);
          a.swap = Math.random() < 0.35;
        });
      } else a.leg = 0;
    } else {
      // Someone who keeps to their place looks about now and then
      a.face = anyOf(ring(a.home));
      a.wait = between(6, 14);
    }
  };

  // Called over by the party
  useEffect(() => {
    if (!api) return;
    const stoolsOfTable = (assetId: string) => setting.seats.find((s) => s.id === assetId)?.stools ?? [];
    const sitsAt = (a: Agent, t: { spot: Sq }) => !a.leaving && (apart(squareOf(a), t.spot) === 0 || (a.goal && apart(a.goal, t.spot) === 0));
    api.current = {
      table: (assetId) => {
        const stools = stoolsOfTable(assetId);
        const players: { id: string; name: string; note?: string; stool: number }[] = [];
        let dealer: { id: string; name: string } | undefined;
        const free: number[] = [];
        stools.forEach((t, i) => {
          const who = agents.find((a) => sitsAt(a, t));
          if (!who) return void free.push(i);
          if (who.brain === "dealer") dealer = { id: who.occupant.id, name: who.occupant.name };
          else players.push({ id: who.occupant.id, name: who.occupant.name, note: [who.occupant.species, who.occupant.role].filter(Boolean).join(", "), stool: i });
        });
        return { players, dealer, free };
      },
      recruit: (assetId, count) => {
        const stools = stoolsOfTable(assetId);
        let need = count;
        for (const t of stools.slice(1)) {
          if (need <= 0) break;
          if (agents.some((a) => sitsAt(a, t) || (a.home.x === t.spot.x && a.home.y === t.spot.y && !a.leaving))) continue;
          const who = agents.filter((a) => a.brain === "patron" && !a.leaving && !a.held && !stoolAt(squareOf(a))).sort((p, q) => apart(squareOf(p), t.spot) - apart(squareOf(q), t.spot))[0];
          if (!who) break;
          who.home = t.spot;
          goTo(who, [t.spot], "seated", between(80, 140), facing(setting.seats.find((s) => s.id === assetId)));
          need--;
        }
      },
      gesture: (occupantId, shot) => {
        const a = agents.find((o) => o.occupant.id === occupantId);
        if (a) Object.assign(a.pose.current, { shot, shotKey: ++a.shots });
      },
      say: (occupantId, text) => {
        const a = agents.find((o) => o.occupant.id === occupantId);
        if (a) say(a, text, 3);
      },
      hold: (ids, on) => {
        for (const a of agents) if (ids.includes(a.occupant.id)) { a.held = on; if (on) a.wait = Math.max(a.wait, 3); }
      },
      servedBy: (counterId) => agents.find((a) => a.brain === "staff" && a.counter === counterId && !a.leaving)?.occupant,
      summon: (counterId, near, done) => {
        const staff = agents.find((a) => a.brain === "staff" && a.counter === counterId && !a.leaving);
        if (!staff) return false;
        staff.call = { near, done };
        staff.path = [];
        staff.goal = undefined;
        staff.then = undefined;
        staff.wait = 0;
        return true;
      },
    };
    lifeLink.current = api.current;
    const mine = api.current;
    return () => {
      if (lifeLink.current === mine) lifeLink.current = null;
      api.current = null;
    };
  }, [agents]);
  useEffect(() => () => {
    if (record) agents.forEach((a) => drawnAt.delete(a.key));
    agents.forEach((a) => claims.delete(`life:${a.key}`));
  }, [agents]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.25);
    const clock = (still.current.clock += dt);
    const me = party();
    // How long the party has stood on one square
    const at = me ? sqKey(me) : "";
    still.current.for = at === still.current.at ? still.current.for + dt : 0;
    still.current.at = at;
    // The band plays a set, then all of them stop together for a break
    const b = band.current;
    if (agents.some((a) => a.brain === "musician") && (b.timer -= dt) <= 0) {
      b.playing = !b.playing;
      b.timer = b.playing ? between(50, 90) : between(30, 55);
      setPlaying(b.playing);
      for (const a of agents.filter((o) => o.brain === "musician")) {
        a.path = [];
        a.goal = undefined;
        a.then = undefined;
        a.wait = between(0, 1.5);
      }
    }
    if (setting.stands && (roar.current -= dt) <= 0) {
      roar.current = between(10, 22);
      const crowd = agents.filter((o) => o.brain === "spectator" && !o.talk);
      for (const o of crowd) o.cheer = Math.max(o.cheer ?? 0, between(2, 4));
      const voice = anyOf(crowd);
      if (voice) say(voice, anyOf(["Blood! Blood!", "Ohhh!", "Did you see that?!", "Down he goes!", "Fight! Fight! Fight!"])!, 2.2);
    }
    const expired = Object.entries(saying.current).filter(([, until]) => until < clock).map(([key]) => key);
    if (expired.length) {
      expired.forEach((key) => delete saying.current[key]);
      setBubbles((old) => Object.fromEntries(Object.entries(old).filter(([key]) => !expired.includes(key))));
    }

    for (const a of agents) {
      const group = groups.current[a.key];
      // At a table: down onto the stool once they have sat, up off it before they go (the figure eases by the same clock: interiors/limbs.ts)
      const atStool = !a.leaving && !a.path.length && (a.doing === "seated" || a.doing === "sitting in" || a.doing === "dealing") ? stoolAt(squareOf(a)) : undefined;
      if (atStool) a.stool = atStool;
      a.pose.current.sit = !!atStool;
      a.sitK = easeSit(a.sitK, !!atStool, dt);
      if (!atStool && a.sitK <= 0) a.stool = undefined;
      if (a.sitK > 0.9) {
        const p = a.pose.current;
        p.act = a.brain === "dealer" ? "deal" : "hold";
        p.cards = a.brain === "dealer" ? 0 : 2;
        // a player draws, bets, thinks, calls or folds now and then
        if (a.brain !== "dealer" && !a.held && (a.gesture -= dt) <= 0) {
          a.gesture = between(3.5, 9);
          p.shot = anyOf<Shot>(["draw", "draw", "bet", "think", "think", "call", "fold"]);
          p.shotKey = ++a.shots;
        }
      }
      // Talking: the one who began it keeps the time; each line in turn, the speaker's hand going (limbs.ts "talk")
      if (a.talk) {
        const t = a.talk;
        const other = t.with;
        if (a.path.length || other.path.length || a.leaving || other.leaving || other.talk?.with !== a || frozen(a.occupant) || frozen(other.occupant)) endTalk(a);
        else if (t.lead && (t.next -= dt) <= 0) {
          // (the last line is still being said aloud)
          if (t.speaking) t.next = 0.2;
          else if (t.i < t.lines.length) {
            const line = t.lines[t.i++];
            const [speaker, listener] = line.who === 0 ? [a, other] : [other, a];
            const seconds = talkSeconds(line.text);
            const heard = voiceLine(speaker.occupant, line.text, me ? Math.hypot(speaker.x - me.x, speaker.y - me.y) : Infinity, me ? { x: speaker.x - me.x, y: speaker.y - me.y } : undefined);
            if (heard) {
              t.speaking = true;
              void heard.finally(() => { t.speaking = false; t.last = still.current.clock; });
            }
            say(speaker, line.text, heard ? seconds + 3 : seconds);
            speaker.pose.current.stand = "talk";
            if (listener.pose.current.stand === "talk") listener.pose.current.stand = undefined;
            t.next = seconds + 0.3;
            t.last = clock;
          } else if (t.done || clock - (t.last ?? clock) > TALK_PATIENCE) endTalk(a);
          // (the next line is still being made)
          else t.next = 0.2;
        }
      }
      // A spectator cheers while their cheer lasts (not while talking)
      if (a.brain === "spectator") {
        a.cheer = Math.max(0, (a.cheer ?? 0) - dt);
        if (!a.talk) a.pose.current.stand = a.cheer > 0 ? "cheer" : undefined;
      }
      if (frozen(a.occupant) && me) {
        // Noticed: they stop where they are and watch the party
        a.path = [];
        a.goal = undefined;
        a.face = me;
      } else if (a.path.length) {
        // (off the stool first)
        let step = a.sitK > 0.02 ? 0 : dt * (a.brain === "droid" ? 1.6 : 2.2);
        // (a creature turns toward its next square as a body does, and while it still faces well away from it, turns on the spot before it walks on:
        // interiors/limbs.ts turnStep, turnPace; a person faces the way they go at once, as before)
        if (a.turn && group && Math.hypot(a.path[0].x - a.x, a.path[0].y - a.y) > 0.001) {
          const want = Math.atan2(a.path[0].x - a.x, a.path[0].y - a.y);
          a.turning = turnStep(a.turning ?? { yaw: group.rotation.y, rate: 0 }, want, dt, a.turn);
          group.rotation.y = a.turning.yaw;
          step *= turnPace(a.turning, want);
        }
        while (step > 0 && a.path.length) {
          const next = a.path[0];
          const [dx, dy] = [next.x - a.x, next.y - a.y];
          const far = Math.hypot(dx, dy);
          if (group && far > 0.001 && !a.turn) group.rotation.y = Math.atan2(dx, dy);
          if (far <= step) {
            a.x = next.x;
            a.y = next.y;
            a.path.shift();
            step -= far;
          } else {
            a.x += (dx / far) * step;
            a.y += (dy / far) * step;
            step = 0;
          }
        }
        if (!a.path.length) {
          a.goal = undefined;
          const then = a.then;
          a.then = undefined;
          then?.();
        }
      } else {
        a.wait -= dt;
        // Standing where the party or a follower stands still: step aside to a free square close by
        const crowd = claimedBy(mapSq(squareOf(a)), `life:${a.key}`);
        if (crowd && !a.occupant.disabled && !a.occupant.captive && !frozen(a.occupant)) {
          a.crowded = (a.crowded ?? 0) + dt;
          if (a.crowded > 0.4) {
            a.crowded = 0;
            const aside = ring(squareOf(a)).concat(ring(squareOf(a)).flatMap(ring)).filter((q) => setting.open(q.x, q.y) && !claimed(q, a));
            const step = aside.sort((p, q) => apart(p, squareOf(a)) - apart(q, squareOf(a)))[0];
            if (step) {
              const keep = { doing: a.doing, face: a.face };
              goTo(a, [step], keep.doing, between(4, 8), keep.face);
            }
          }
        } else a.crowded = 0;
        // Someone attending to the party goes back to work once the party walks off
        if (a.doing === "attending" && (!me || apart(me, squareOf(a)) > 3)) a.wait = Math.min(a.wait, 0);
        if (a.wait <= 0) think(a);
      }
      if (!group) continue;
      const face = typeof a.face === "function" ? a.face() : a.face;
      const toStool = !!a.stool && a.sitK > 0.3 && !a.path.length;
      if (!a.path.length && (toStool || (face && (face.x !== a.x || face.y !== a.y)))) {
        const want = toStool ? a.stool!.face : Math.atan2(face!.x - a.x, face!.y - a.y);
        if (a.turn) {
          a.turning = turnStep(a.turning ?? { yaw: group.rotation.y, rate: 0 }, want, dt, a.turn);
          group.rotation.y = a.turning.yaw;
        } else {
          let turn = want - group.rotation.y;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          group.rotation.y += turn * Math.min(1, dt * 6);
        }
      }
      const onStage = setting.stage.some((s) => s.x === Math.round(a.x) && s.y === Math.round(a.y));
      const playingNow = a.brain === "musician" && b.playing && !a.path.length && apart(squareOf(a), a.home) === 0;
      // (on a stool, their square is the one beside it: they are carried onto it as they sit)
      const into = a.stool ? smooth(a.sitK) : 0;
      const [px, py] = a.stool ? [a.x + (a.stool.x - a.x) * into, a.y + (a.stool.y - a.y) * into] : [a.x, a.y];
      group.position.set(px + 0.5, (onStage ? setting.stageHeight : 0) + (setting.stands?.(squareOf(a)) ?? 0) + (setting.ground?.(px + 0.5, py + 0.5) ?? 0) + (playingNow ? Math.abs(Math.sin(state.clock.elapsedTime * 5 + a.phase)) * 0.07 : 0), py + 0.5);
      // A droid wiping a table turns on the spot
      if (a.brain === "droid" && a.doing === "cleaning" && !a.path.length) group.rotation.y += dt * 3;
      if (record) {
        drawnAt.set(a.key, squareOf(a));
        drawnFace.set(a.key, group.rotation.y);
      }
      claimSquare(`life:${a.key}`, a.doing === "gone" ? null : mapSq(a.goal ?? squareOf(a)));
    }
    if (agents.some((a) => a.doing === "gone")) {
      for (let i = agents.length - 1; i >= 0; i--) {
        if (agents[i].doing !== "gone") continue;
        drawnAt.delete(agents[i].key);
        agents.splice(i, 1);
      }
      redraw((n) => n + 1);
    }
    if (notes.current) {
      notes.current.visible = b.playing && setting.stage.length > 0;
      notes.current.children.forEach((child, i) => {
        child.position.y = 1.7 + ((state.clock.elapsedTime * 0.5 + i / 3) % 1) * 0.9;
        child.position.x = Math.sin(state.clock.elapsedTime * 1.5 + i * 2) * 0.5 + (i - 1) * 0.4;
      });
    }
  });

  const labelled = (o: Occupant) => o.disposition === "hostile" || !isLocal(o) || !!o.captive || !!o.disabled;
  return (
    <>
      {agents.filter((a) => !fighting?.(a.occupant)).map((a) => (
        <group key={a.key} ref={(g) => { groups.current[a.key] = g; }} position={[a.x + 0.5, 0, a.y + 0.5]} rotation={[0, hue(a.key) % 6, 0]}>
          <Posture to={0} down={!!a.occupant.disabled} who={a.key}>
            <Figure kind={tokenOf(a.occupant)} ring={a.occupant.disabled ? "#6b7280" : SIDE_COLORS[a.occupant.disposition]} name={a.occupant.name} large={isLarge(a.occupant.size)} species={a.occupant.species} role={a.occupant.role} creature={a.occupant.creature} size={a.occupant.size} seat={a.pose} unarmed={tabled && (a.brain === "patron" || a.brain === "dealer")} />
          </Posture>
          {a.occupant.captive && <><Box at={[-0.2, 0.15, 0]} size={[0.14, 0.1, 0.14]} color="#59636d" /><Box at={[0.2, 0.15, 0]} size={[0.14, 0.1, 0.14]} color="#59636d" /></>}
          {a.brain === "musician" && <Instrument name={a.occupant.loadout[0]} />}
          {a.brain === "droid" && <><Cyl at={[0, 0.82, 0.08]} r={0.2} h={0.03} color="#9aa3ad" /><Cyl at={[0.08, 0.9, 0.1]} r={0.04} h={0.14} color={AMBER} glow={0.8} /></>}
          {labelled(a.occupant) && <Label at={[0, figureTop(tokenOf(a.occupant), a.occupant.name, a.occupant.size, isLarge(a.occupant.size)) + 0.4, 0]} size={0.26} color={SIDE_COLORS[a.occupant.disposition]}>{a.occupant.name}</Label>}
          {bubbles[a.key] && (
            <Html center position={[0, figureTop(tokenOf(a.occupant), a.occupant.name, a.occupant.size, isLarge(a.occupant.size)) + 0.85, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
              <div className="w-max max-w-[13rem] rounded-lg bg-gray-900/90 px-2 py-0.5 text-center text-xs text-amber-200 shadow">{bubbles[a.key]}</div>
            </Html>
          )}
          {onTap && <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={() => onTap({ key: a.key, occupant: a.occupant, at: squareOf(a), counter: a.brain === "staff" ? a.counter : undefined })} label={a.occupant.name} person />}
        </group>
      ))}
      {setting.stage.length > 0 && (
        <group ref={notes} position={[audience.x + 0.5, 0, audience.y + 0.5]} visible={playing}>
          {[0, 1, 2].map((i) => <Solid key={i} at={[0, 1.8, 0]} color={["#fde68a", GLOW, "#f472b6"][i]} glow={2}><octahedronGeometry args={[0.07]} /></Solid>)}
        </group>
      )}
    </>
  );
}

// A companion or a beast follows the party (2026-10-26: spaced out): it trails the leader and, when the leader stops, stands on a square
// of its own at least a square clear of the leader (one between them, where the room allows), never on anyone else's (`claims`). It turns
// smoothly toward where it goes. A droideka shuffles on its legs over a short step and rolls up to go further (models.tsx Droideka).
export function Follower({ companion, index, feet, open, height, onTap, carts = [], biome = "", onCart, swimming }: { companion: Companion; index: number; feet: React.MutableRefObject<{ x: number; y: number }>; open: (x: number, y: number) => boolean; height: (x: number, y: number) => number; onTap?: () => void; carts?: Cart[]; biome?: string; onCart?: (id: string) => void; swimming?: () => boolean }) {
  const group = useRef<THREE.Group>(null);
  // (in the water, a companion on foot swims as the party does: a crawl when it moves, treading water when it stands: 2026-11-02, "Party members
  // should be drawn swimming if the environment requires it")
  const motionRef = useRef<Motion>(motion());
  const at = useRef<{ x: number; y: number } | null>(null);
  const goal = useRef<Sq>({ x: 0, y: 0 });
  // The leader's square when the goal was chosen, and which way the leader was going (to stand behind them)
  const anchor = useRef<Sq | null>(null);
  const heading = useRef<Sq>({ x: 0, y: -1 });
  const recheck = useRef(0);
  // The squares it walks to its goal (round what stands in the way: a follower used to glide in a straight line and went through walls)
  const path = useRef<Sq[]>([]);
  const id = `follow:${companion.id}`;
  const droideka = /droideka|destroyer droid/i.test(`${companion.name} ${companion.statBlock ?? ""}`);
  // (a beast turns as a body does, at its own rates, and steps round before it walks off the way it faces away from: models.tsx turnOf)
  const turnStyle = useMemo(() => turnOf(tokenOf({ name: companion.name, role: companion.kind === "droid" ? "utility droid" : companion.kind === "beast" ? "wildlife" : companion.role, creature: companion.creature }), companion.name, companion.creature, companion.size), [companion.name, companion.kind, companion.role, companion.creature, companion.size]);
  const turning = useRef<Turning | null>(null);
  useEffect(() => () => { claims.delete(id); }, [id]);
  useFrame((_, delta) => {
    const lead = { x: Math.round(feet.current.x), y: Math.round(feet.current.y) };
    const was = anchor.current;
    if (was && (was.x !== lead.x || was.y !== lead.y)) heading.current = { x: Math.sign(lead.x - was.x), y: Math.sign(lead.y - was.y) };
    const here = at.current ? squareOf(at.current) : lead;
    // A new square when the leader has moved on two squares, or the one chosen is someone else's now, or the leader has come up to it
    // (looked at twice a second: where the room is tight, a square next to the leader may be the only one)
    recheck.current -= delta;
    const near = Math.max(Math.abs(goal.current.x - lead.x), Math.abs(goal.current.y - lead.y));
    const tooClose = near < 1 || (near < 2 && recheck.current <= 0);
    if (recheck.current <= 0) recheck.current = 0.5;
    if (!at.current || !was || Math.max(Math.abs(was.x - lead.x), Math.abs(was.y - lead.y)) >= 2 || tooClose || claimedBy(goal.current, id)) {
      // (the order they were in keeps them from all going for the same square in one frame)
      goal.current = followSpot(open, lead, here, id, { x: -heading.current.x, y: -heading.current.y }, index >= 6 ? 1 : 2);
      anchor.current = lead;
      path.current = at.current && open(here.x, here.y) ? route(open, here, [goal.current]) ?? [] : [];
    }
    claimSquare(id, goal.current);
    if (!at.current) at.current = { ...goal.current };
    // (put in a wall by a room that changed, or left too far from the goal to find a way: it is set down at its goal)
    if (!open(Math.round(at.current.x), Math.round(at.current.y))) {
      at.current = { ...goal.current };
      path.current = [];
    }
    while (path.current.length && Math.hypot(path.current[0].x - at.current.x, path.current[0].y - at.current.y) < 0.12) path.current.shift();
    const way = path.current[0] ?? goal.current;
    const [mx, my] = [way.x - at.current.x, way.y - at.current.y];
    const far = Math.hypot(mx, my);
    // A droideka on its legs is slow (15 ft. to the ball's 60): it walks a short step and rolls up for a longer one
    const pace = droideka && far < 2.5 ? 0.9 : 6.5;
    let step = Math.min(far, Math.min(delta, 0.5) * pace);
    if (far > 0.02) {
      if (group.current) {
        const want = Math.atan2(mx, my);
        if (turnStyle) {
          turning.current = turnStep(turning.current ?? { yaw: group.current.rotation.y, rate: 0 }, want, Math.min(delta, 0.1), turnStyle);
          group.current.rotation.y = turning.current.yaw;
          step *= turnPace(turning.current, want);
        } else {
          const turn = Math.atan2(Math.sin(want - group.current.rotation.y), Math.cos(want - group.current.rotation.y));
          group.current.rotation.y += turn * Math.min(1, delta * 10);
        }
      }
      at.current = { x: at.current.x + (mx / far) * step, y: at.current.y + (my / far) * step };
    }
    if (group.current) group.current.position.set(at.current.x + 0.5, height(at.current.x, at.current.y), at.current.y + 0.5);
    motionRef.current.posture = swimming?.() && companion.kind !== "beast" && companion.kind !== "droid" && companion.hp > 0 ? 3 : 0;
    // (read by the play-through tests: where each follower is drawn)
    ((window as unknown as { __followers?: Record<string, Sq> }).__followers ??= {})[companion.id] = { x: at.current.x, y: at.current.y };
  });
  const down = companion.hp <= 0;
  const beast = companion.kind === "beast";
  // (2026-12-12) down, it crumples and lies limp, and gets up when healed (interiors/falls.ts setDown); down already when first drawn, it lies there
  const first = useRef(true);
  setDown(motionRef.current, down, nowSeconds(), howDown(companion.id), first.current);
  first.current = false;
  return (
    <group ref={group}>
      <MotionContext.Provider value={motionRef}>
        <Figure kind={tokenOf({ name: companion.name, role: companion.kind === "droid" ? "utility droid" : beast ? "wildlife" : companion.role, creature: companion.creature })} ring={beast ? "#a3e635" : SIDE_COLORS.friendly} name={companion.name} large={isLarge(companion.size)} species={companion.species} role={companion.role} creature={companion.creature} size={companion.size} modules={companion.kind === "droid" ? companion.custom : undefined} />
      </MotionContext.Provider>
      <Label at={[0, figureTop(tokenOf({ name: companion.name, role: companion.kind === "droid" ? "utility droid" : beast ? "wildlife" : companion.role, creature: companion.creature }), companion.name, companion.size, isLarge(companion.size)) + 0.4, 0]} size={0.26} color={beast ? "#a3e635" : SIDE_COLORS.friendly}>{companion.name}</Label>
      {onTap && <Hit at={[0, 0.7, 0]} size={[0.9, 1.4, 0.9]} onTap={onTap} label={companion.name} person />}
      <HandledCarts carts={carts} biome={biome} reach={isLarge(companion.size) ? 1.7 : 1.05} onTap={onCart} />
    </group>
  );
}
// The carts someone pushes (ahead of them, the push bar toward them) or pulls (behind them, turned about so the bar is toward them), in
// their own turned frame; a second one goes further out
export function HandledCarts({ carts, biome, reach = 1.05, onTap }: { carts: Cart[]; biome: string; reach?: number; onTap?: (id: string) => void }) {
  return (
    <>
      {carts.map((c, i) => {
        const z = (c.mode === "push" ? reach - 0.05 : -reach) * (1 + i * 1.35);
        return (
          <group key={c.id} position={[0, 0, z]} rotation={[0, c.mode === "push" ? 0 : Math.PI, 0]}>
            <CartModel full={Math.min(1, c.pack.length / 8)} biome={biome} />
            {onTap && <Hit at={[0, 0.5, 0]} size={[0.8, 0.8, 1.3]} onTap={() => onTap(c.id)} label={c.name} />}
          </group>
        );
      })}
    </>
  );
}

// A person of a street encounter (see "The people in a district"): walks the open ground by `route` to a goal
// that may move (the party, a place), and says when it is within `stop` squares of it. `at` keeps its square
// for the scene to read, and `onArrive` is called once each time it comes up to the goal.
export function Wanderer({ id, start, goal, open, stop = 1.6, speed = 3.6, warp = false, at, onArrive, ground, children }: {
  id: string;
  start: Sq;
  goal: () => Sq | null;
  open: (x: number, y: number) => boolean;
  // The height of the open ground at a point of the street (shared/logic districtGround)
  ground?: (x: number, z: number) => number;
  stop?: number;
  speed?: number;
  // One that is left far behind (a slow screen, a fast party) catches up at once, to a square by the goal
  warp?: boolean;
  at: React.MutableRefObject<Record<string, Sq>>;
  onArrive?: () => void;
  children: ReactNode;
}) {
  const group = useRef<THREE.Group>(null);
  const pos = useRef<Sq>({ ...start });
  const path = useRef<Sq[]>([]);
  const routedTo = useRef("");
  const arrived = useRef(false);
  const latest = useRef({ open, onArrive, goal });
  latest.current = { open, onArrive, goal };
  // (the people of an encounter on the map, by id and how many of each are standing there: read by the play-through test)
  useEffect(() => {
    const w = window as unknown as { __folk?: Record<string, number> };
    w.__folk = w.__folk ?? {};
    w.__folk[id] = (w.__folk[id] ?? 0) + 1;
    return () => { w.__folk![id] = (w.__folk![id] ?? 1) - 1; claims.delete(`folk:${id}`); };
  }, [id]);
  useFrame((_, delta) => {
    const g = latest.current.goal();
    const p = pos.current;
    if (g) {
      let far = Math.hypot(g.x - p.x, g.y - p.y);
      if (warp && far > 16) {
        pos.current = nearestOpen(latest.current.open, { x: Math.round(g.x) - 1, y: Math.round(g.y) });
        path.current = [];
        routedTo.current = "";
        far = Math.hypot(g.x - pos.current.x, g.y - pos.current.y);
      }
      if (far <= stop) {
        if (!arrived.current) {
          arrived.current = true;
          latest.current.onArrive?.();
        }
      } else {
        if (far > stop + 1.2) arrived.current = false;
        const [gx, gy] = [Math.round(g.x), Math.round(g.y)];
        if (routedTo.current !== `${gx},${gy}`) {
          routedTo.current = `${gx},${gy}`;
          // (one that is to stand on a square goes to that square; one that is to come up to someone, to any square by them)
          // (not a square the party or a follower stands on)
          const goals = stop < 1 && latest.current.open(gx, gy) ? [{ x: gx, y: gy }] : [{ x: gx, y: gy }, ...aroundSquares(gx, gy)].filter((q) => latest.current.open(q.x, q.y) && !claimedBy(q, `folk:${id}`));
          path.current = route(latest.current.open, { x: Math.round(p.x), y: Math.round(p.y) }, goals) ?? [];
        }
        let step = Math.min(delta, 1.5) * speed;
        while (step > 0 && path.current.length) {
          const next = path.current[0];
          const [mx, my] = [next.x - p.x, next.y - p.y];
          const d = Math.hypot(mx, my);
          if (d <= step) {
            pos.current = { x: next.x, y: next.y };
            path.current.shift();
            step -= d;
          } else {
            pos.current = { x: p.x + (mx / d) * step, y: p.y + (my / d) * step };
            if (group.current) group.current.rotation.y = Math.atan2(mx, my);
            step = 0;
          }
        }
      }
    }
    at.current[id] = pos.current;
    claimSquare(`folk:${id}`, path.current.length ? path.current[path.current.length - 1] : squareOf(pos.current));
    if (group.current) group.current.position.set(pos.current.x + 0.5, ground?.(pos.current.x + 0.5, pos.current.y + 0.5) ?? 0, pos.current.y + 0.5);
  });
  return <group ref={group} position={[start.x + 0.5, ground?.(start.x + 0.5, start.y + 0.5) ?? 0, start.y + 0.5]}>{children}</group>;
}

// (`hover`: kept that far over the ground the view gives, rather than on the straight line between the ends: over a globe's hills)
export type Walker = { key: string; from: V3; to: V3; progress: number; kind: "person" | "speeder" | "airspeeder" | "mount" | "hauler" | "ship"; name: string; arc?: number; scale?: number; note?: string; hover?: number };
// People about the street of a district, going between the doors of its buildings by the open ground and back again, at a walking pace.
// Each is one of the district's people (`who`), and two who pass each other may stop and talk (`Strollers`).
// (`mount`: one who rides, a beast of the transport data, between `doors`, the doors they stop at; the path then runs between the beast's
// hitches, a square of its own by each door: see `hitchBy`)
export type Stroll = { key: string; path: { x: number; y: number }[]; length: number; offset: number; mount?: string; doors?: [{ x: number; y: number }, { x: number; y: number }]; who?: Occupant };
// Someone on a beast who rides between two doors (2026-11-01, the user): gets down before going in, comes out with what they bought, loads it on
// the beast, gets up again and rides on to the other door (interiors/limbs.ts errandAt)
function MountedStroll({ w, ground }: { w: Stroll; ground?: (x: number, z: number) => number }) {
  const beast = useRef<THREE.Group>(null);
  const seated = useRef<THREE.Group>(null);
  const foot = useRef<THREE.Group>(null);
  const pack = useRef<THREE.Group>(null);
  const mount = w.mount!;
  const seat = seatFor(mount) - RIDER_HIPS;
  const leg = errandLength(w.length);
  const yaw = useRef(0);
  // (the beast turns as a body does, at its own rates, the rider with it: models.tsx turnOf; at the end of a leg it turns about where it stands)
  const style = useMemo(() => turnOf("beast", mount), [mount]);
  const turning = useRef<Turning | null>(null);
  // (getting down and up again: the figure on foot in the stages of interiors/limbs.ts mountPose, the person in the saddle hidden meanwhile)
  const footMotion = useMemo(() => ({ current: motion() }), []);
  useFrame(({ clock }, delta) => {
    if (!beast.current || !seated.current || !foot.current || !pack.current) return;
    const t = (clock.elapsedTime + w.offset) % (leg * 2);
    const back = t >= leg;
    const { phase, k, along: ridden } = errandAt(t - (back ? leg : 0), w.length);
    const here = along(w.path, back ? w.length - ridden : ridden);
    const [dx, dy] = back ? [-here.dx, -here.dy] : [here.dx, here.dy];
    if (dx || dy) {
      const want = Math.atan2(dx, dy);
      turning.current = style ? turnStep(turning.current ?? { yaw: want, rate: 0 }, want, Math.min(delta, 0.1), style) : { yaw: want, rate: 0 };
      yaw.current = turning.current.yaw;
    }
    const lie = ground?.(here.x + 0.5, here.y + 0.5) ?? 0;
    beast.current.position.set(here.x + 0.5, lie, here.y + 0.5);
    beast.current.rotation.y = yaw.current;
    // The door at the end of the leg, and the way to it from where the beast stands (it walks no further than the door)
    const door = w.doors?.[back ? 0 : 1];
    const [tx, ty] = door ? [door.x - here.x, door.y - here.y] : [Math.sin(yaw.current) * 1.5, Math.cos(yaw.current) * 1.5];
    const reach = Math.min(Math.hypot(tx, ty), 5);
    const [ux, uy] = reach ? [tx / Math.hypot(tx, ty), ty / Math.hypot(tx, ty)] : [0, 1];
    // Down off the saddle to the beast's side, then the walk to the door, out of sight inside, and back
    const side = [-uy * 0.5, ux * 0.5];
    // (getting down and up again are seen: 2026-11-06, the user, "animations for characters climbing on/off mounts"; they changed at the half way)
    const onFoot = phase !== "ride";
    seated.current.visible = !onFoot;
    foot.current.visible = onFoot && phase !== "shop";
    const getting = phase === "down" || phase === "up";
    footMotion.current.mount = getting ? (phase === "down" ? 1 - k : k) : undefined;
    if (onFoot) {
      // How far they have gone along the way to the door (0 at the beast, 1 at the door), and how far out to its side (stepping down and up: mountPlace)
      const walk = phase === "in" ? k : phase === "out" ? 1 - k : 0;
      const place = getting ? mountPlace(footMotion.current.mount!) : { side: 1, up: 0, face: 0 };
      foot.current.position.set(here.x + 0.5 + side[0] * place.side + ux * reach * walk, lie + (seat) * place.up, here.y + 0.5 + side[1] * place.side + uy * reach * walk);
      // Facing the door going in, the beast (the other way) on coming out and while loading it; turning to face ahead as they get into the saddle
      const faceBeast = Math.atan2(-side[0], -side[1]);
      foot.current.rotation.y = getting ? faceBeast + Math.atan2(Math.sin(yaw.current - faceBeast), Math.cos(yaw.current - faceBeast)) * place.face : phase === "in" ? Math.atan2(ux, uy) : faceBeast;
    }
    pack.current.visible = carrying(phase, k);
  });
  return (
    <>
      <group ref={beast}>
        <Figure kind="beast" ring="#9ca3af" name={mount} ridden />
        <group ref={seated} position={[0, seat, 0]}>
          <Figure kind="person" ring="#9ca3af" name={w.key} riding />
        </group>
        {/* What they bought, lashed on behind the saddle */}
        <group ref={pack} visible={false} position={[0, seat + RIDER_HIPS - 0.05, -0.32]}>
          <Box at={[0, 0.12, 0]} size={[0.5, 0.26, 0.34]} color="#8a6a43" />
          <Box at={[0.05, 0.3, 0]} size={[0.3, 0.14, 0.26]} color="#b49a6a" />
        </group>
      </group>
      <group ref={foot} visible={false}>
        <MotionContext.Provider value={footMotion}>
          <Figure kind="person" ring="#9ca3af" name={w.key} />
        </MotionContext.Provider>
      </group>
    </>
  );
}
// Two on foot who pass each other in the street may stop, face each other and talk (2026-11-02, the user: "extend the NPC conversations to
// people passing in the street"), with lines made by the local model as in a room (voice.ts `chatter`: one talk at a time on the page); each
// walker's clock is held while they stand (`lag`), so they walk on from where they stopped, and they do not stop again for a while (`cool`)
type StreetTalk = { with: string; lead: boolean; lines: TalkLine[]; i: number; next: number; done?: boolean; last: number; cancel?: () => void; speaking?: boolean };
export function Strollers({ strolls, scene, news, talkers, party, ground }: { strolls: Stroll[]; scene: string; news?: string; talkers: (a: Occupant, b: Occupant) => [ChatPerson, ChatPerson]; party: () => { x: number; y: number } | null; ground?: (x: number, z: number) => number }) {
  const groups = useRef<Record<string, THREE.Group | null>>({});
  const poses = useMemo(() => Object.fromEntries(strolls.map((w) => [w.key, { current: seatState() }])), [strolls]);
  const state = useRef<Record<string, { lag: number; cool: number; at: { x: number; y: number }; talk?: StreetTalk }>>({});
  const [bubbles, setBubbles] = useState<Record<string, string>>({});
  const until = useRef<Record<string, number>>({});
  const look = useRef(1);
  const clockNow = useRef(0);
  const endTalk = (key: string) => {
    const t = state.current[key]?.talk;
    if (!t) return;
    for (const k of [key, t.with]) {
      const s = state.current[k];
      if (!s) continue;
      if (s.talk?.lead) s.talk.cancel?.();
      s.talk = undefined;
      s.cool = between(30, 70);
      if (poses[k]?.current.stand === "talk") poses[k].current.stand = undefined;
    }
  };
  // (gone from the street: whatever they were saying stops)
  useEffect(() => () => { for (const s of Object.values(state.current)) if (s.talk?.lead) s.talk.cancel?.(); }, []);
  // (the walkers, where each path ends and who is talking: read by the play-through test)
  useEffect(() => {
    (window as unknown as { __strolls?: unknown }).__strolls = () => strolls.map((w) => ({ key: w.key, mount: w.mount, ends: [w.path[0], w.path[w.path.length - 1]], doors: w.doors, at: state.current[w.key]?.at, who: w.who?.name, talking: state.current[w.key]?.talk ? state.current[w.key]!.talk!.with : undefined, said: bubbles[w.key] }));
  });
  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.25);
    const now = (clockNow.current += dt);
    const walkers = strolls.filter((w) => w.length >= 1 && !w.mount);
    for (const w of walkers) {
      const s = (state.current[w.key] ??= { lag: 0, cool: between(4, 25), at: { ...w.path[0] } });
      if (s.talk) s.lag += dt;
      else s.cool -= dt;
      // There and back, at a square and a bit a second
      const run = (((clock.elapsedTime - s.lag + w.offset) * 1.3) % (w.length * 2) + w.length * 2) % (w.length * 2);
      const back = run > w.length;
      const here = along(w.path, back ? w.length * 2 - run : run);
      s.at = { x: here.x, y: here.y };
      const g = groups.current[w.key];
      if (!g) continue;
      g.position.set(here.x + 0.5, ground?.(here.x + 0.5, here.y + 0.5) ?? 0, here.y + 0.5);
      const mate = s.talk && state.current[s.talk.with];
      g.rotation.y = mate ? Math.atan2(mate.at.x - here.x, mate.at.y - here.y) : Math.atan2(back ? -here.dx : here.dx, back ? -here.dy : here.dy);
    }
    // The talks going: each line in turn, from the one who began it
    for (const w of walkers) {
      const t = state.current[w.key]?.talk;
      if (!t?.lead || (t.next -= dt) > 0) continue;
      // (the last line is still being said aloud)
      if (t.speaking) t.next = 0.2;
      else if (t.i < t.lines.length) {
        const line = t.lines[t.i++];
        const [speaker, listener] = line.who === 0 ? [w.key, t.with] : [t.with, w.key];
        const seconds = talkSeconds(line.text);
        const me = party();
        const at = state.current[speaker]?.at;
        const person = strolls.find((x) => x.key === speaker)?.who;
        const heard = person && at && me ? voiceLine(person, line.text, Math.hypot(at.x - me.x, at.y - me.y), { x: at.x - me.x, y: at.y - me.y }) : undefined;
        if (heard) {
          t.speaking = true;
          void heard.finally(() => { t.speaking = false; t.last = clockNow.current; });
        }
        until.current[speaker] = now + (heard ? seconds + 3 : seconds);
        delete until.current[listener];
        setBubbles((b) => { const next = { ...b, [speaker]: line.text }; delete next[listener]; return next; });
        if (poses[speaker]) poses[speaker].current.stand = "talk";
        if (poses[listener]?.current.stand === "talk") poses[listener].current.stand = undefined;
        t.next = seconds + 0.3;
        t.last = now;
      } else if (t.done || now - t.last > TALK_PATIENCE) endTalk(w.key);
      else t.next = 0.2;
    }
    const expired = Object.entries(until.current).filter(([, at]) => at < now).map(([key]) => key);
    if (expired.length) {
      expired.forEach((key) => delete until.current[key]);
      setBubbles((old) => Object.fromEntries(Object.entries(old).filter(([key]) => !expired.includes(key))));
    }
    // Now and then, two who are passing each other stop to talk
    if ((look.current -= dt) > 0) return;
    look.current = 0.5;
    const free = walkers.filter((w) => w.who && !state.current[w.key]?.talk && (state.current[w.key]?.cool ?? 1) <= 0);
    for (const a of free) {
      const sa = state.current[a.key];
      const b = free.find((o) => o !== a && Math.hypot(state.current[o.key].at.x - sa.at.x, state.current[o.key].at.y - sa.at.y) <= 1.6);
      if (!b || Math.random() > 0.5) continue;
      const sb = state.current[b.key];
      const seed = hue(`${a.key}|${b.key}|${Math.floor(now / 60)}`);
      const lines: TalkLine[] = [];
      const lead: StreetTalk = { with: b.key, lead: true, lines, i: 0, next: 0.3, last: now };
      const [ta, tb] = talkers(a.who!, b.who!);
      const pit = pitTalk(seed, 1);
      const cancel = chatter({ a: ta, b: tb, scene, news: pit?.news ?? gossip(seed, news), turns: 2 + (seed % 3), fallback: () => (pit ? pit.lines() : smallTalk("street", seed)), onLine: (line) => lines.push(line), onEnd: () => { lead.done = true; } });
      if (!cancel) break;
      lead.cancel = cancel;
      sa.talk = lead;
      sb.talk = { with: a.key, lead: false, lines, i: 0, next: 0, last: now };
      break;
    }
  });
  return (
    <>
      {strolls.map((w) => w.mount ? <MountedStroll key={w.key} w={w} ground={ground} /> : (
        <group key={w.key} ref={(g) => { groups.current[w.key] = g; }} position={[w.path[0].x + 0.5, 0, w.path[0].y + 0.5]}>
          <Figure kind="person" ring="#9ca3af" name={w.who?.name ?? w.key} species={w.who?.species} role={w.who?.role} seat={poses[w.key]} />
          {bubbles[w.key] && (
            <Html center position={[0, 2.05, 0]} zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
              <div className="w-max max-w-[13rem] rounded-lg bg-gray-900/90 px-2 py-0.5 text-center text-xs text-amber-200 shadow">{bubbles[w.key]}</div>
            </Html>
          )}
        </group>
      ))}
    </>
  );
}

// A beast to ride, by the rider's name (the mounts of the transport data)
export const pickMount = (name: string) => ["Dewback", "Eopie", "Bantha", "Tauntaun", "Kaadu", "Varactyl"][hue(name) % 6];

// People and ships on the way between places (shared/logic withPresence: `moving`), drawn where
// they are on the way and eased there between the clock's minutes. Not tappable.
// (`on`: the street's rolling ground, which those on foot walk over: added to the height of their way)
export function Walkers({ walkers, ground, on }: { walkers: Walker[]; ground?: (x: number, z: number) => number; on?: (x: number, z: number) => number }) {
  const groups = useRef<Record<string, THREE.Group | null>>({});
  useFrame((_, delta) => {
    for (const w of walkers) {
      const g = groups.current[w.key];
      if (!g) continue;
      const want = new THREE.Vector3(...w.from).lerp(new THREE.Vector3(...w.to), Math.max(0, Math.min(1, w.progress)));
      want.y += (w.arc ?? 0) * Math.sin(Math.PI * Math.max(0, Math.min(1, w.progress)));
      if (ground && w.hover !== undefined) want.y = ground(want.x, want.z) + w.hover;
      else if (on) want.y += on(want.x, want.z);
      if (g.position.distanceTo(want) > 8) g.position.copy(want);
      else g.position.lerp(want, Math.min(1, delta * 3));
      g.rotation.y = Math.atan2(w.to[0] - w.from[0], w.to[2] - w.from[2]);
    }
  });
  return (
    <>
      {walkers.map((w) => (
        <group key={w.key} ref={(g) => { groups.current[w.key] = g; }} position={w.from} scale={w.scale ?? 1}>
          {w.kind === "person" ? <Figure kind="person" ring="#9ca3af" name={w.name} />
            : w.kind === "speeder" || w.kind === "airspeeder" ? <group scale={0.55}><SpeederModel model={w.kind === "airspeeder" ? "Airspeeder" : `Landspeeder ${w.name}`} /></group>
            : w.kind === "mount" ? <Figure kind="beast" ring="#9ca3af" name={pickMount(w.name)} />
            : w.kind === "hauler" ? <><Box at={[0, 0.5, 0.35]} size={[0.8, 0.5, 0.5]} color="#5b6773" /><Box at={[0, 0.62, -0.45]} size={[0.9, 0.8, 1.1]} color="#c9b48a" /><Box at={[0, 0.2, 0]} size={[0.7, 0.12, 1.8]} color="#2a2f36" /></>
            : <group rotation={[0, -Math.PI / 2, 0]} scale={0.3}><group position={[0, -0.9, 0]}><ShipBody ship={{ size: "Small", role: "shuttle", status: "orbiting", name: w.name }} /></group></group>}
          {w.kind !== "person" && <Label at={[0, 1.2, 0]} size={0.5} color="#e8dcc0">{w.name}</Label>}
          {w.note && <Label at={[0, w.kind === "person" ? 1.5 : 1.8, 0]} size={w.kind === "person" ? 0.24 : 0.4} color="#fca5a5">{w.note}</Label>}
        </group>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// The officers of a search, walking the district (shared logic "advanceSearch"), and the barricades
// a blockade puts across the ways out of it. A squad stands where its room is: out in front of the
// door of the building it is in, or up on the roof or catwalk it is on; it walks to its next place
// as the search moves it on, and in between it goes up and down a little on the spot.
// ---------------------------------------------------------------------------------------------

export type SquadSpot = { key: string; squad: Squad; at: V3; label?: string };

export function Squads({ spots, onTap }: { spots: SquadSpot[]; onTap?: (squad: Squad, label?: string) => void }) {
  const groups = useRef<Record<string, THREE.Group | null>>({});
  useFrame(({ clock }, delta) => {
    for (const { key, at } of spots) {
      const g = groups.current[key];
      if (!g) continue;
      const want = new THREE.Vector3(...at);
      // A step or two on the spot while it looks about
      want.x += Math.sin(clock.elapsedTime * 0.7 + key.length) * 0.35;
      want.z += Math.cos(clock.elapsedTime * 0.5 + key.length) * 0.35;
      if (g.position.distanceTo(want) > 12) g.position.copy(want);
      else {
        const before = g.position.clone();
        g.position.lerp(want, Math.min(1, delta * 1.6));
        if (before.distanceTo(g.position) > 0.002) g.rotation.y = Math.atan2(g.position.x - before.x, g.position.z - before.z);
      }
    }
  });
  return (
    <>
      {spots.map(({ key, squad, at, label }) => (
        <group key={key} ref={(g) => { groups.current[key] = g; }} position={at}>
          {Array.from({ length: Math.min(3, squad.count) }, (_, i) => (
            <group key={i} position={[(i - (Math.min(3, squad.count) - 1) / 2) * 0.6, 0, i % 2 ? -0.3 : 0]}>
              <Figure kind={squad.heavy ? "trooper" : "officer"} ring={SIDE_COLORS.hostile} />
            </group>
          ))}
          <Label at={[0, 1.7, 0]} size={0.3} color={SIDE_COLORS.hostile}>{`${squad.heavy ? "Troopers" : "Constables"} x${squad.count}${label ? ` ${label}` : ""}`}</Label>
          {onTap && <Hit at={[0, 0.8, 0]} size={[2, 1.8, 1.6]} onTap={() => onTap(squad, label)} label={label ?? "Squad"} />}
        </group>
      ))}
    </>
  );
}

// A barricade: striped barriers across the squares round a signpost, with two officers behind them
export function Barricade({ squares, guards, onTap, ground = () => 0 }: { squares: { x: number; y: number }[]; guards: { x: number; y: number }[]; onTap?: () => void; ground?: (x: number, y: number) => number }) {
  return (
    <>
      {squares.map((q) => (
        <group key={`${q.x},${q.y}`} position={[q.x + 0.5, ground(q.x, q.y), q.y + 0.5]}>
          <Box at={[0, 0.3, 0]} size={[0.96, 0.6, 0.4]} color="#d9a23a" />
          <Box at={[0, 0.45, 0]} size={[0.98, 0.14, 0.42]} color="#1f2328" />
          {onTap && <Hit at={[0, 0.4, 0]} size={[1, 0.9, 1]} onTap={onTap} label="Barricade" />}
        </group>
      ))}
      {guards.map((q, i) => (
        <group key={`guard-${i}`} position={[q.x + 0.5, ground(q.x, q.y), q.y + 0.5]}>
          <Figure kind={i % 2 ? "officer" : "trooper"} ring={SIDE_COLORS.hostile} />
          {i === 0 && <Label at={[0, 1.7, 0]} size={0.3} color={SIDE_COLORS.hostile}>Blockade</Label>}
        </group>
      ))}
    </>
  );
}
