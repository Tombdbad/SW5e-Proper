// Co-op sessions (2026-10-29): up to four players on one campaign, over a WebSocket at /ws/coop (same port as the game, so a phone on
// the wi-fi or Tailscale Serve needs nothing more). The server owns the session: who is in it, where each member is, the live copy of the
// campaign (every client's changes arrive as patches, shared/logic/coop.ts), and the travel room that moves the party between settlements.
// Play itself stays a client: it plays its own character and sends what changed. The live copy is written to the database a moment after
// each change; while a session is open GET /api/campaigns/:id answers with it.
import type { Express } from "express";
import type { Server, IncomingMessage } from "http";
import type { Duplex } from "stream";
import os from "os";
import { WebSocketServer, WebSocket } from "ws";
import { eq } from "drizzle-orm";
import { db } from "./db";
import { campaigns, characters, insertCampaignSchema } from "../shared/schema";
import {
  MAX_PLAYERS, MEMBER_COLORS, PERSONAL, applyChanges, cleanPets, crewIssues, defaultSeat, makeCode, rolesOf, unitsOf, withoutMember,
  type Changes, type CoopMember, type Craft, type TravelRoom,
} from "../shared/logic/coop";
import { applyCommand, gridEnv, newSim, resultOf, snapOf, step, type Command, type Env, type Event, type FightGear, type Grid, type Pose, type Prop, type Sim, type Unit } from "../shared/logic/shooter";

interface Peer extends CoopMember {
  socket?: WebSocket;
  // where on that area's map the member stands, for the others' screens
  spot?: { a: string; x: number; y: number };
}

interface Session {
  code: string;
  campaignId: number;
  name: string;
  members: Map<string, Peer>;
  campaign: Record<string, any>;
  dirty: Set<string>;
  saving?: NodeJS.Timeout;
  room: TravelRoom | null;
  rooms: number;
  idle?: NodeJS.Timeout;
  // Characters the host has removed: they cannot come back into this game
  banned?: Set<string>;
  // (2026-11-16) The shared real-time fights going on, by the place they are in
  fights?: Map<string, Fight>;
  // (2026-12-28) The shared turn-based fights, by the place they are in (see "The shared tabletop fight")
  tables?: Map<string, Table>;
}

// ---------------------------------------------------------------------------------------------
// The shared tabletop fight (2026-12-28). In the tabletop mode the fight is turn by turn, so it is not played here: the member who begins it plays it on
// their screen (client/src/lib/stores/useCombat.ts, the same as a fight of one), and this server only passes it on. The host sends the fight as it stands
// after each change; the others in the place are told it is on and may sit in with their own character (the host's fight takes them in as another player);
// each seated member is sent the fight as it stands and sends what they do on their turn, which goes to the host to play. A seated member who leaves or drops
// is the host's to take out; the host leaving or dropping ends it for all. At most four seats, as the game has players.
// ---------------------------------------------------------------------------------------------
interface Table { area: string; host: string; state: unknown; seats: Set<string> }
const TABLE_MAX_BYTES = 2_000_000;
const tableOf = (s: Session, msg: any) => s.tables?.get(String(msg.area ?? ""));
function endTable(s: Session, table: Table, result: string) {
  s.tables?.delete(table.area);
  for (const seat of table.seats) send(s.members.get(seat)?.socket, { t: "table-end", area: table.area, result });
}
function handleTable(s: Session, id: string, msg: any) {
  const me = s.members.get(id)!;
  const table = tableOf(s, msg);
  switch (msg.t) {
    case "table-open": {
      const area = String(msg.area ?? "");
      if (!area || me.areaId !== area || table || JSON.stringify(msg.state ?? null).length > TABLE_MAX_BYTES) return;
      (s.tables ??= new Map()).set(area, { area, host: id, state: msg.state ?? null, seats: new Set() });
      for (const m of s.members.values()) if (m.id !== id && m.areaId === area && m.connected) send(m.socket, { t: "table-on", area, by: id, name: me.name });
      return;
    }
    case "table-join": {
      // (only one in the place, not the host, not seated already, while seats are free)
      if (!table || table.host === id || me.areaId !== table.area || table.seats.has(id) || table.seats.size >= 3) return;
      table.seats.add(id);
      send(s.members.get(table.host)?.socket, { t: "table-join", area: table.area, from: id, name: me.name, fighter: msg.fighter ?? null });
      return void send(me.socket, { t: "table-state", area: table.area, state: table.state });
    }
    case "table-state": {
      if (!table || table.host !== id || JSON.stringify(msg.state ?? null).length > TABLE_MAX_BYTES) return;
      table.state = msg.state ?? null;
      for (const seat of table.seats) send(s.members.get(seat)?.socket, { t: "table-state", area: table.area, state: table.state });
      return;
    }
    case "table-cmd": {
      // What a seated member does on their turn: the host's fight plays it (and refuses it when it is not their turn)
      if (!table || !table.seats.has(id) || typeof msg.name !== "string") return;
      return void send(s.members.get(table.host)?.socket, { t: "table-cmd", area: table.area, from: id, name: msg.name, args: Array.isArray(msg.args) ? msg.args.slice(0, 4) : [] });
    }
    case "table-end": {
      if (table && table.host === id) endTable(s, table, String(msg.result ?? "over"));
      return;
    }
    case "table-leave": return void leaveTable(s, id);
  }
}
// A member out of the shared tabletop fights: the host's ends it; a seat's is told to the host
function leaveTable(s: Session, id: string) {
  for (const table of [...(s.tables?.values() ?? [])]) {
    if (table.host === id) endTable(s, table, "left");
    else if (table.seats.delete(id)) send(s.members.get(table.host)?.socket, { t: "table-leave", area: table.area, from: id });
  }
}

// ---------------------------------------------------------------------------------------------
// The shared fight (2026-11-16, batch G; the user approved the design, design-G-coop.md). In the shooter mode the members in one place fight
// one fight, which this server plays (shared/logic/shooter.ts, the same rules as a fight of one): the member who begins it sends the map's walls
// (a baked grid) and the field as their screen made it; the others in the place are told, and join with their own party unit and belt; each
// screen sends where it stands and what it pressed, twenty times a second at most, and is sent the field to draw fifteen times a second. A
// member who walks out leaves it; one who drops keeps their place in it for FIGHT_HOLD_MS (standing, as they were), then leaves. The one who
// began it settles the world when it ends (the fallen, what they leave); each member settles their own character.
// ---------------------------------------------------------------------------------------------
interface FightMember { gear: FightGear[]; used: Record<string, number>; pose?: Pose; cmds: Command[]; notes: string[]; droppedAt?: number }
interface Fight { area: string; owner: string; sim: Sim; env: Env; members: Map<string, FightMember>; events: Event[]; ticks: number; timer: NodeJS.Timeout }
const FIGHT_STEP = 0.05;
const FIGHT_SEND_EVERY = 3;
const FIGHT_HOLD_MS = 10_000;
const FIGHT_MAX_UNITS = 60;

// A member's party unit and companions as their screen sent them (the party unit takes the member's id; companions keep theirs, kept apart)
function memberUnits(id: string, units: unknown): Unit[] {
  if (!Array.isArray(units)) return [];
  return (units.slice(0, FIGHT_MAX_UNITS) as Unit[]).filter((u) => u && typeof u === "object" && typeof u.id === "string").map((u) => (u.side === "player" ? { ...u, id } : u));
}
function startFight(s: Session, id: string, msg: any) {
  const area = String(msg.area ?? "");
  if (!area || !msg.grid || s.members.get(id)?.areaId !== area) return;
  const fights = (s.fights ??= new Map());
  const was = fights.get(area);
  if (was) return void joinFight(s, id, { area, units: (msg.units ?? []).filter((u: Unit) => u?.side === "player" || u?.side === "ally"), gear: msg.gear });
  const g = msg.grid as Grid;
  if (!(g.w > 0 && g.h > 0 && g.w * g.h <= 40_000 && typeof g.walk === "string" && g.walk.length === g.w * g.h)) return;
  const sim = newSim(memberUnits(id, msg.units), { seed: Number(msg.seed) || 1, surprise: !!msg.surprise, props: Array.isArray(msg.props) ? (msg.props as Prop[]).slice(0, 200) : [] });
  if (!sim.units.some((u) => u.id === id)) return;
  sim.poses = {};
  const fight: Fight = { area, owner: id, sim, env: gridEnv(g), members: new Map([[id, { gear: Array.isArray(msg.gear) ? msg.gear : [], used: {}, cmds: [], notes: [] }]]), events: [], ticks: 0, timer: setInterval(() => tickFight(s, fight), FIGHT_STEP * 1000) };
  fight.timer.unref();
  fights.set(area, fight);
  // (the others in the place are told: their screens join with their own party unit)
  for (const m of s.members.values()) if (m.id !== id && m.areaId === area && m.connected) send(m.socket, { t: "fight-on", area, by: id });
}
function joinFight(s: Session, id: string, msg: any) {
  const fight = s.fights?.get(String(msg.area ?? ""));
  if (!fight || s.members.get(id)?.areaId !== fight.area) return;
  const had = fight.members.get(id);
  if (had) { had.droppedAt = undefined; return; }
  const mine = memberUnits(id, msg.units).filter((u) => !fight.sim.units.some((o) => o.id === u.id));
  if (!mine.some((u) => u.id === id)) return;
  fight.sim.units.push(...mine.slice(0, 8));
  fight.members.set(id, { gear: Array.isArray(msg.gear) ? msg.gear : [], used: {}, cmds: [], notes: [] });
}
// A member out of the fight (walked out, dropped too long, the game left): their unit goes from the field; the next member settles the world
function leaveFight(s: Session, fight: Fight, id: string) {
  const m = fight.members.get(id);
  if (!m) return;
  send(s.members.get(id)?.socket, { t: "fight-end", area: fight.area, result: "left", owner: fight.owner, used: m.used, snap: snapOf(fight.sim, [], id) });
  fight.members.delete(id);
  const u = fight.sim.units.find((o) => o.id === id);
  if (u) u.mode = "gone";
  delete fight.sim.poses?.[id];
  if (fight.owner === id) fight.owner = [...fight.members.keys()][0] ?? "";
  if (!fight.members.size) endFight(s, fight, "left");
}
function endFight(s: Session, fight: Fight, result: string) {
  clearInterval(fight.timer);
  s.fights?.delete(fight.area);
  for (const [id, m] of fight.members) send(s.members.get(id)?.socket, { t: "fight-end", area: fight.area, result, owner: fight.owner, used: m.used, snap: snapOf(fight.sim, fight.events, id) });
}
function tickFight(s: Session, fight: Fight) {
  const sim = fight.sim;
  const now = Date.now();
  const events: Event[] = [];
  for (const [id, m] of fight.members) {
    if (m.droppedAt && now - m.droppedAt > FIGHT_HOLD_MS) { leaveFight(s, fight, id); continue; }
    // (where the member stands, as their screen has it: on a crate, a roof or in the air as well as on the floor; the game has no login, and the
    // screen is the one that walks the map)
    const u = sim.units.find((o) => o.id === id);
    if (m.pose && u && !u.dead) sim.poses![id] = m.pose;
    const place = (x: number, y: number) => {
      if (!fight.env.walkable(x + 0.5, y + 0.5)) return false;
      events.push({ type: "reel", id, x: x + 0.5, y: y + 0.5 });
      return true;
    };
    for (const cmd of m.cmds.splice(0, 20)) {
      const why = applyCommand(sim, id, cmd, fight.env, events, { gear: m.gear, used: m.used, place });
      if (why && why !== "no") m.notes.push(why);
    }
  }
  if (!fight.members.size || !s.fights?.has(fight.area)) return;
  // (the first party unit stands where it is when its screen has sent nothing yet)
  const lead = sim.units.find((u) => u.side === "player")!;
  events.push(...step(sim, FIGHT_STEP, fight.env, sim.poses?.[lead.id] ?? { x: lead.x, y: lead.y, h: lead.h, facing: lead.facing }));
  fight.events.push(...events);
  if (++fight.ticks % FIGHT_SEND_EVERY === 0) {
    for (const [id, m] of fight.members) {
      send(s.members.get(id)?.socket, { t: "fight", area: fight.area, owner: fight.owner, snap: snapOf(sim, fight.events, id), gear: m.gear.map((g) => [g.name, g.count]), notes: m.notes.splice(0) });
    }
    fight.events = [];
  }
  const result = resultOf(sim);
  if (result !== "ongoing") endFight(s, fight, result === "victory" ? "victory" : "down");
}

const byCode = new Map<string, Session>();
const byCampaign = new Map<number, Session>();
// A session with nobody connected for this long is closed (it is written to the database first)
const IDLE_MS = 10 * 60 * 1000;
const SAVE_MS = 400;

const send = (socket: WebSocket | undefined, message: unknown) => {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
};
const membersOf = (s: Session): CoopMember[] => [...s.members.values()].map(({ socket: _socket, spot: _spot, ...m }) => m);
const connected = (s: Session) => [...s.members.values()].filter((m) => m.connected);
const broadcast = (s: Session, message: unknown, except?: string) => {
  for (const m of s.members.values()) if (m.id !== except) send(m.socket, message);
};
const pushMembers = (s: Session) => broadcast(s, { t: "members", members: membersOf(s) });
const pushRoom = (s: Session, note?: string) => broadcast(s, { t: "room", room: s.room, ...(note ? { note } : {}) });

// The live copy of a campaign while a session has it open
export const liveCampaign = (campaignId: number) => byCampaign.get(campaignId)?.campaign;

// Something other than Play (the campaign page) saved fields of the campaign over REST: the live copy takes them and everyone is told
export function mergeLive(campaignId: number, fields: Record<string, unknown>) {
  const s = byCampaign.get(campaignId);
  if (!s) return;
  const changes: Changes = {};
  for (const [key, value] of Object.entries(fields)) {
    if ((PERSONAL as readonly string[]).includes(key) || value === undefined) continue;
    changes[key] = [{ p: [], v: value }];
  }
  s.campaign = applyChanges(s.campaign, changes);
  broadcast(s, { t: "patch", from: "", changes });
}

async function flush(s: Session) {
  if (s.saving) clearTimeout(s.saving);
  s.saving = undefined;
  if (!s.dirty.size) return;
  const fields: Record<string, unknown> = {};
  for (const key of s.dirty) fields[key] = s.campaign[key];
  s.dirty.clear();
  try {
    const set = insertCampaignSchema.partial().parse(fields);
    await db.update(campaigns).set({ ...set, updatedAt: new Date() }).where(eq(campaigns.id, s.campaignId));
  } catch (error) {
    console.error("co-op: could not save the campaign", error);
  }
}
const later = (s: Session) => {
  if (!s.saving) {
    s.saving = setTimeout(() => void flush(s), SAVE_MS);
    s.saving.unref();
  }
};

async function close(s: Session) {
  await flush(s);
  if (s.idle) clearTimeout(s.idle);
  for (const fight of s.fights?.values() ?? []) clearInterval(fight.timer);
  s.fights?.clear();
  byCode.delete(s.code);
  if (byCampaign.get(s.campaignId) === s) byCampaign.delete(s.campaignId);
  for (const m of s.members.values()) {
    send(m.socket, { t: "ended" });
    m.socket?.close();
  }
}

const watchIdle = (s: Session) => {
  if (s.idle) clearTimeout(s.idle);
  s.idle = connected(s).length ? undefined : setTimeout(() => void close(s), IDLE_MS);
  s.idle?.unref();
};

// ---------------------------------------------------------------------------------------------
// The travel room
// ---------------------------------------------------------------------------------------------

// Everyone connected has joined: the crew is chosen next, each member first in a seat that works
function crewUp(s: Session) {
  const room = s.room;
  if (!room || room.phase !== "gather") return;
  const want = connected(s).map((m) => m.id);
  if (!want.every((id) => room.joined.includes(id))) return;
  room.phase = "crew";
  room.joined = room.joined.filter((id) => want.includes(id));
  for (const id of room.joined) {
    const seat = defaultSeat(room, id);
    if (seat) room.seats[id] = seat;
  }
}

// All joined are ready and the crews work: the crafts go. Each unit is led by its pilot (a member alone leads themself).
function launch(s: Session) {
  const room = s.room;
  if (!room || room.phase !== "crew" || !room.joined.length) return;
  if (!room.joined.every((id) => room.ready.includes(id)) || crewIssues(room).length) return;
  room.phase = "underway";
  room.ready = [];
  const units = unitsOf(room);
  room.pending = units.map((u) => u.leader);
  // A ship flown from its helm: where its deck already stands, its crew goes aboard now; else its pilot makes the deck (boards) and they follow
  if (room.aboard) {
    for (const u of units) {
      const craft = room.crafts.find((c) => c.id === u.craft);
      if (craft?.deck && s.campaign.galaxyMap?.areas?.[craft.deck]) boardCrew(s, room, u, craft);
    }
  }
}

function boardCrew(s: Session, room: TravelRoom, unit: { crew: string[] }, craft: Craft) {
  for (const id of unit.crew) {
    const m = s.members.get(id);
    if (m && craft.deck) m.areaId = craft.deck;
  }
  if (!room.boarded.includes(craft.id)) room.boarded.push(craft.id);
}

// A member arrived where the room was going: their craft's crew is there with them. When every unit is there the room closes.
function arrive(s: Session, leaderId: string, to: string) {
  const room = s.room;
  if (!room || room.phase !== "underway" || !room.pending.includes(leaderId) || to !== room.to) return false;
  const unit = unitsOf(room).find((u) => u.leader === leaderId);
  // (a ship's crew stays aboard its deck, which has flown; any other rider is set down at the destination)
  if (!room.aboard) {
    for (const id of unit?.crew ?? [leaderId]) {
      const m = s.members.get(id);
      if (m) m.areaId = to;
    }
  }
  room.pending = room.pending.filter((id) => id !== leaderId);
  if (!room.pending.length) s.room = null;
  return true;
}

function removeFromRoom(s: Session, id: string) {
  if (!s.room) return;
  if (s.room.by === id && s.room.phase !== "underway") {
    s.room = null;
    return;
  }
  s.room = withoutMember(s.room, id);
  if (s.room.phase === "gather") crewUp(s);
  else if (s.room.phase === "underway" && !s.room.pending.length) s.room = null;
  else if (!s.room.joined.length) s.room = null;
}

// ---------------------------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------------------------

async function hello(socket: WebSocket, msg: any): Promise<{ s: Session; id: string } | undefined> {
  const fail = (message: string) => void send(socket, { t: "error", message });
  const campaignId = Number(msg.campaignId);
  const characterId = Number(msg.characterId);
  if (!Number.isFinite(campaignId) || !Number.isFinite(characterId)) return void fail("A campaign and a character are needed");
  const [character] = await db.select().from(characters).where(eq(characters.id, characterId)).limit(1);
  if (!character) return void fail("That character does not exist");
  let s = msg.code ? byCode.get(String(msg.code).toUpperCase().trim()) : undefined;
  if (msg.code && !s) return void fail("No co-op game has that code");
  if (!s) {
    if (!msg.host) return void fail("Give the code of a game to join");
    // (the code is what lets a friend in: a game already open is joined with it, never by asking to host. A game nobody is in any more is
    // taken up again by whoever hosts it.)
    const open = byCampaign.get(campaignId);
    if (open && connected(open).length) return void fail("A co-op game of this campaign is open already: join it with its code");
    if (open) s = open;
  }
  if (!s) {
    const [row] = await db.select().from(campaigns).where(eq(campaigns.id, campaignId)).limit(1);
    if (!row) return void fail("That campaign does not exist");
    s = { code: makeCode(Math.random, (c) => byCode.has(c)), campaignId, name: String(row.name ?? "Campaign"), members: new Map(), campaign: { ...row }, dirty: new Set(), room: null, rooms: 0 };
    byCode.set(s.code, s);
    byCampaign.set(campaignId, s);
  }
  if (s.campaignId !== campaignId) return void fail("That code is for another campaign");
  const id = String(characterId);
  if (s.banned?.has(id)) return void fail("The host has removed you from this game");
  const mine = s.members.get(id);
  // (the same character coming back, from a dropped connection or another tab, takes its place again)
  if (!mine && s.members.size >= MAX_PLAYERS) return void fail(`The game is full (${MAX_PLAYERS} players)`);
  const host = [...s.members.values()].find((m) => m.host && m.connected);
  const start = mine?.areaId ?? host?.areaId ?? (s.campaign.currentLocation as string) ?? (s.campaign.galaxyMap?.startId as string);
  if (mine?.socket && mine.socket !== socket) {
    // (its close is ignored by `dropped`, which only acts for the member's current socket)
    send(mine.socket, { t: "ended", reason: "You joined from another window" });
    mine.socket.close();
  }
  const used = new Set([...s.members.values()].map((m) => m.color));
  const peer: Peer = mine ?? {
    id, characterId, name: String(character.name ?? "Player"), areaId: start, connected: true, host: s.members.size === 0 || undefined,
    color: MEMBER_COLORS.find((c) => !used.has(c)) ?? MEMBER_COLORS[0],
  };
  peer.socket = socket;
  peer.connected = true;
  peer.name = String(character.name ?? peer.name);
  s.members.set(id, peer);
  watchIdle(s);
  send(socket, { t: "welcome", you: id, code: s.code, campaignId, name: s.name, members: membersOf(s), room: s.room });
  pushMembers(s);
  if (s.room && s.room.phase === "gather" && !s.room.joined.includes(id)) pushRoom(s);
  const fight = s.fights?.get(peer.areaId);
  const held = fight?.members.get(id);
  if (held) held.droppedAt = undefined;
  else if (fight) send(socket, { t: "fight-on", area: fight.area, by: fight.owner });
  const table = s.tables?.get(peer.areaId);
  if (table && table.host !== id) send(socket, { t: "table-on", area: table.area, by: table.host, name: s.members.get(table.host)?.name ?? "" });
  return { s, id };
}

function handle(s: Session, id: string, msg: any) {
  const me = s.members.get(id)!;
  switch (msg.t) {
    case "save": {
      // The campaign's changes (not the member's own place): applied to the live copy, kept for the database, and sent on
      const changes: Changes = {};
      for (const [key, ops] of Object.entries(msg.changes ?? {})) if (!(PERSONAL as readonly string[]).includes(key) && Array.isArray(ops)) changes[key] = ops as any;
      if (Object.keys(changes).length) {
        s.campaign = applyChanges(s.campaign, changes);
        for (const key of Object.keys(changes)) s.dirty.add(key);
        later(s);
        broadcast(s, { t: "patch", from: id, changes }, id);
      }
      if (typeof msg.at === "string") handle(s, id, { t: "move", areaId: msg.at });
      return;
    }
    case "move": {
      const to = String(msg.areaId ?? "");
      if (!to || !s.campaign.galaxyMap?.areas?.[to]) return;
      // Riding in someone's craft, a member does not move until the craft arrives
      const room = s.room;
      if (room?.phase === "underway") {
        const unit = unitsOf(room).find((u) => u.crew.includes(id));
        if (unit && unit.leader !== id && room.pending.includes(unit.leader)) return;
        if (unit && unit.leader === id) {
          const craft = room.crafts.find((c) => c.id === unit.craft);
          // The pilot boarding the ship (its deck made just now): the crew boards with them
          if (room.aboard && craft?.deck && to === craft.deck && !room.boarded.includes(craft.id)) {
            me.areaId = to;
            boardCrew(s, room, unit, craft);
            pushMembers(s);
            pushRoom(s);
            return void persistHost(s);
          }
          if (!room.aboard && arrive(s, id, to)) {
            pushMembers(s);
            pushRoom(s);
            return void persistHost(s);
          }
        }
      }
      for (const fight of [...(s.fights?.values() ?? [])]) if (fight.area !== to && fight.members.has(id)) leaveFight(s, fight, id);
      if ([...(s.tables?.values() ?? [])].some((t) => t.area !== to && (t.host === id || t.seats.has(id)))) leaveTable(s, id);
      me.areaId = to;
      persistHost(s);
      pushMembers(s);
      return;
    }
    case "pos": {
      me.spot = { a: String(msg.a ?? ""), x: Number(msg.x) || 0, y: Number(msg.y) || 0 };
      // (`r`: the craft they are at the helm of, a short line drawn by the others)
      broadcast(s, { t: "pos", id, ...me.spot, f: Number(msg.f) || 0, h: Math.max(0, Math.min(40, Number(msg.h) || 0)), s: Math.max(0, Math.min(2, Math.round(Number(msg.s) || 0))), ...(typeof msg.r === "string" && msg.r ? { r: msg.r.slice(0, 90) } : {}) }, id);
      return;
    }
    case "arrived": {
      // A ship has flown (it is not a move: its crew stays on its deck)
      if (s.room?.aboard && arrive(s, id, s.room.to)) {
        pushMembers(s);
        pushRoom(s);
      }
      return;
    }
    case "propose": {
      if (s.room) return void send(me.socket, { t: "error", message: "A journey is being arranged already" });
      const crafts: Craft[] = Array.isArray(msg.crafts) ? msg.crafts.slice(0, 40) : [];
      s.room = {
        id: ++s.rooms, by: id, from: me.areaId, to: String(msg.exit?.to ?? ""), title: String(msg.title ?? "A journey"), exit: msg.exit, ship: !!msg.ship, aboard: !!msg.aboard, boarded: [],
        crafts, joined: [id], seats: {}, ready: [], phase: "gather", pending: [],
      };
      crewUp(s);
      return void pushRoom(s);
    }
    case "join": {
      if (s.room?.phase === "gather" && !s.room.joined.includes(id)) {
        s.room.joined.push(id);
        crewUp(s);
        pushRoom(s);
      }
      return;
    }
    case "seat": {
      const room = s.room;
      if (!room || room.phase !== "crew" || !room.joined.includes(id)) return;
      const craft = room.crafts.find((c) => c.id === msg.craft);
      if (!craft || craft.blocked || !rolesOf(craft).includes(String(msg.role))) return;
      const old = room.seats[id];
      room.seats[id] = { craft: craft.id, role: String(msg.role) };
      // A change to a crew puts its members back to not ready
      const touched = new Set([craft.id, old?.craft]);
      room.ready = room.ready.filter((m) => m !== id && !touched.has(room.seats[m]?.craft));
      return void pushRoom(s);
    }
    case "ready": {
      const room = s.room;
      if (!room || room.phase !== "crew" || !room.joined.includes(id) || !room.seats[id]) return;
      room.ready = room.ready.filter((m) => m !== id);
      if (msg.on) room.ready.push(id);
      launch(s);
      return void pushRoom(s);
    }
    case "say": {
      // A message over the commlink (typed, or spoken and read back as text by the sender's own page): to one member or to all
      const text = String(msg.text ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
      if (!text) return;
      const out = { t: "say", from: id, name: me.name, text, speaker: msg.speaker && typeof msg.speaker === "object" ? { species: String(msg.speaker.species ?? "").slice(0, 40), role: String(msg.speaker.role ?? "").slice(0, 40), gender: String(msg.speaker.gender ?? "").slice(0, 10) } : undefined };
      if (msg.to) send(s.members.get(String(msg.to))?.socket, out);
      else broadcast(s, out, id);
      return;
    }
    case "pets": {
      // Who follows this member, for the others to draw (a character's companions and beasts are its own)
      me.pets = cleanPets(msg.pets);
      return void pushMembers(s);
    }
    case "road": {
      // The pilot of a craft streams its leg of the road to the crew riding in it (the gunner and the passengers see it on their screens)
      const room = s.room;
      if (!room || room.phase !== "underway") return;
      const unit = unitsOf(room).find((u) => u.leader === id);
      if (!unit || JSON.stringify(msg).length > 160000) return;
      for (const other of unit.crew) if (other !== id) send(s.members.get(other)?.socket, { t: "road", spec: msg.spec, race: msg.race, events: msg.events });
      return;
    }
    case "pod": {
      // A podrace in co-op (2026-11-27): the member who enters invites the game, members join, the race starts, the entrant's page streams it
      // and each member's page sends what they steer; to one member (`to`) or to all the others, from whom it came
      if (JSON.stringify(msg).length > 160000) return;
      const out = { t: "pod", from: id, name: me.name, invite: msg.invite, join: msg.join, start: msg.start, race: msg.race, events: msg.events, input: msg.input, leave: msg.leave };
      if (msg.to) send(s.members.get(String(msg.to))?.socket, out);
      else broadcast(s, out, id);
      return;
    }
    case "ship": {
      // A ship fight in co-op (client/src/lib/roadBus.ts shipBus): the pilot's call to whoever is by them, the fight as it runs to the friends at its guns,
      // and what those do; to one member (`to`) or to all the others, from whom it came
      if (JSON.stringify(msg).length > 160000) return;
      const { t: _t, from: _from, name: _name, to, ...rest } = msg;
      const out = { ...rest, t: "ship", from: id, name: me.name };
      if (to) send(s.members.get(String(to))?.socket, out);
      else broadcast(s, out, id);
      return;
    }
    case "gun": {
      // The gunner of a craft aims and fires for its pilot, and whoever else rides along with their own weapon
      const room = s.room;
      const role = room?.seats[id]?.role;
      if (!room || room.phase !== "underway" || !role || role === "pilot") return;
      const unit = unitsOf(room).find((u) => u.crew.includes(id) && u.leader !== id);
      if (unit) send(s.members.get(unit.leader)?.socket, { t: "gun", aim: Number(msg.aim) || 0, fire: !!msg.fire, ...(role === "gunner" ? {} : { rider: id }) });
      return;
    }
    case "cancel": {
      if (!s.room) return;
      // A journey under way is the pilots' to call off: a rider who could would be left behind while their craft went on (the user, 2026-10-30)
      if (s.room.phase === "underway" && !s.room.pending.includes(id)) return;
      const was = s.room;
      s.room = null;
      return void pushRoom(s, was.phase === "underway" ? `${me.name} called the journey off` : `${me.name} called off the journey to ${was.title}`);
    }
    case "leave": {
      return void leave(s, id);
    }
    // The shared fight (see "The shared fight"): begun, joined, a screen's input, walked out of
    case "fight-open": return void startFight(s, id, msg);
    case "fight-join": return void joinFight(s, id, msg);
    case "fight-input": {
      const m = s.fights?.get(String(msg.area ?? ""))?.members.get(id);
      if (!m) return;
      const p = msg.pose;
      if (p && [p.x, p.y, p.h, p.facing].every((n: unknown) => typeof n === "number" && Number.isFinite(n))) m.pose = { x: p.x, y: p.y, h: p.h, facing: p.facing, moving: !!p.moving, airborne: !!p.airborne };
      if (Array.isArray(msg.cmds)) m.cmds.push(...(msg.cmds as Command[]).slice(0, 20));
      return;
    }
    case "fight-leave": {
      const fight = s.fights?.get(String(msg.area ?? ""));
      if (fight) leaveFight(s, fight, id);
      return;
    }
    // The shared tabletop fight (see "The shared tabletop fight")
    case "table-open": case "table-join": case "table-state": case "table-cmd": case "table-end": case "table-leave":
      return void handleTable(s, id, msg);
    case "kick": {
      // Only the host removes someone (never themselves); the one removed is told why and cannot rejoin this game
      const target = s.members.get(String(msg.id ?? ""));
      if (!me.host || !target || target.id === id) return;
      (s.banned ??= new Set()).add(target.id);
      return void leave(s, target.id, `${me.name} removed you from the game`);
    }
  }
}

// The host's place is where a single-player game resumes
function persistHost(s: Session) {
  const host = [...s.members.values()].find((m) => m.host) ?? [...s.members.values()][0];
  if (host && s.campaign.currentLocation !== host.areaId) {
    s.campaign = { ...s.campaign, currentLocation: host.areaId };
    s.dirty.add("currentLocation");
    later(s);
  }
}

function leave(s: Session, id: string, reason?: string) {
  const m = s.members.get(id);
  if (!m) return;
  send(m.socket, { t: "ended", reason });
  m.socket?.close();
  removeFromRoom(s, id);
  for (const fight of [...(s.fights?.values() ?? [])]) leaveFight(s, fight, id);
  leaveTable(s, id);
  s.members.delete(id);
  broadcast(s, { t: "gone", id, name: m.name });
  if (m.host && s.members.size) [...s.members.values()][0].host = true;
  pushMembers(s);
  pushRoom(s);
  if (!s.members.size) void close(s);
}

function dropped(s: Session, id: string, socket: WebSocket) {
  const m = s.members.get(id);
  if (!m || m.socket !== socket) return;
  m.connected = false;
  m.socket = undefined;
  // Someone gone cannot be waited for while the party gathers; a journey under way waits for its pilot
  if (s.room && s.room.phase !== "underway") {
    if (s.room.by === id) s.room = null;
    else {
      s.room.joined = s.room.joined.filter((j) => j !== id);
      crewUp(s);
    }
    pushRoom(s);
  }
  broadcast(s, { t: "pos", id, a: "", x: 0, y: 0, f: 0 });
  // (in a shared fight their place is kept a while: FIGHT_HOLD_MS)
  for (const fight of s.fights?.values() ?? []) { const fm = fight.members.get(id); if (fm) fm.droppedAt = Date.now(); }
  // (a turn-based fight cannot wait on a dropped screen: out of it, and the host's ends it)
  leaveTable(s, id);
  pushMembers(s);
  watchIdle(s);
}

// ---------------------------------------------------------------------------------------------
// The server's side
// ---------------------------------------------------------------------------------------------

export function registerCoopRoutes(app: Express) {
  // The addresses a friend on the same network types, and whether the server is listening beyond this machine at all
  app.get("/api/coop/info", (req, res) => {
    const host = process.env.HOST || "127.0.0.1";
    const port = Number(process.env.PORT) || 5000;
    const addresses = Object.values(os.networkInterfaces())
      .flat()
      .filter((a): a is os.NetworkInterfaceInfo => !!a && a.family === "IPv4" && !a.internal)
      .map((a) => a.address);
    res.json({ host, port, lan: host === "0.0.0.0" || host === "::", addresses, urls: addresses.map((a) => `http://${a}:${port}`) });
  });
  // The games open on this server, for the join page (a code is still needed to join)
  app.get("/api/coop/open", (_req, res) => {
    res.json([...byCode.values()].map((s) => ({ campaignId: s.campaignId, name: s.name, players: s.members.size, max: MAX_PLAYERS, members: membersOf(s).map((m) => ({ name: m.name, characterId: m.characterId, connected: m.connected })) })));
  });
  // What a code opens, for the character pick
  app.get("/api/coop/code/:code", (req, res) => {
    const s = byCode.get(String(req.params.code).toUpperCase());
    if (!s) return res.status(404).json({ message: "No co-op game has that code" });
    // (the campaign's play mode, which a player who joins plays in too: CoopJoin shows it before the join; null while the host has not chosen it)
    const mode = (s.campaign.specialRules as { mode?: string } | null | undefined)?.mode ?? null;
    res.json({ campaignId: s.campaignId, name: s.name, mode, full: s.members.size >= MAX_PLAYERS, members: membersOf(s).map((m) => ({ name: m.name, characterId: m.characterId, connected: m.connected })) });
  });
}

export function attachCoop(server: Server) {
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (!(req.url ?? "").startsWith("/ws/coop")) return;
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });
  wss.on("connection", (socket: WebSocket) => {
    let joined: { s: Session; id: string } | undefined;
    let alive = true;
    socket.on("pong", () => { alive = true; });
    // (a phone that went to sleep stops answering: it is dropped, and takes its place again when it wakes and joins with the code)
    const beat = setInterval(() => {
      if (!alive) return void socket.terminate();
      alive = false;
      socket.ping();
    }, 25000);
    // (messages are handled one at a time, in the order they came)
    let chain = Promise.resolve();
    socket.on("message", (raw) => {
      chain = chain.then(async () => {
        let msg: any;
        try { msg = JSON.parse(String(raw)); } catch { return; }
        try {
          if (msg.t === "hello") {
            if (joined) return;
            joined = await hello(socket, msg);
          } else if (joined) handle(joined.s, joined.id, msg);
        } catch (error) {
          console.error("co-op message failed", error);
          send(socket, { t: "error", message: "The server could not do that" });
        }
      });
    });
    socket.on("close", () => {
      clearInterval(beat);
      if (joined) dropped(joined.s, joined.id, socket);
    });
    socket.on("error", () => {});
  });
}
