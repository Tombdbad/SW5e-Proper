// What passes between a co-op pilot driving a road leg and the crew riding with them (2026-10-30; the user: the gunner's seat did nothing, and a
// crew member was left looking at a menu the whole journey). The pilot's page runs the leg; it streams the race to the crew, and the gunner
// streams their aim and trigger back. lib/coop.ts fills this from the socket; components/Map/FlightScene.tsx reads and writes it.
import type { Race, RaceEvent } from "@shared/logic";

export interface RoadSnap { race: Race; events: RaceEvent[]; at: number }
export const roadBus = {
  // Set by lib/coop.ts: sends a message to the server (which relays it to the pilot or the crew)
  send: null as ((message: Record<string, unknown>) => void) | null,
  // The pilot's leg as the crew gets it (the minigame spec, whole), and the race as last streamed
  spec: null as { game: any; at: number } | null,
  snap: null as RoadSnap | null,
  // The gunner's aim (radians off the nose) and trigger, as last sent to the pilot
  gun: { aim: 0, fire: false, at: 0 },
  // The same of each friend who rides along with their own blaster (their member id)
  riders: {} as Record<string, { aim: number; fire: boolean; at: number }>,
};
export const resetRoad = () => {
  roadBus.spec = null;
  roadBus.snap = null;
  roadBus.gun = { aim: 0, fire: false, at: 0 };
  roadBus.riders = {};
};

// A ship fight in co-op (2026-12-28; the user: friends as pilot and gunners of one ship). The pilot's page plays the fight and calls whoever is aboard
// or beside them (`invite`, again every few seconds); a friend who sits down gets it streamed and sends where they point their gun (the dogfight), or
// what they have the ship do (the turn-based fight: `table` as it stands, `cmds` of the crew's). lib/coop.ts fills this from the socket;
// dogfight/DogfightGame.tsx, lib/stores/useCombat.ts and GameBoard.tsx read and write it.
export interface ShipInvite { from: string; name: string; kind: "dogfight" | "turns"; title: string; shipId: string; areaId: string; spec?: any; at: number }
export const shipBus = {
  invite: null as ShipInvite | null,
  mates: {} as Record<string, { name: string; skill: number }>,
  hands: {} as Record<string, { d: [number, number, number]; fire: boolean; at: number }>,
  snap: null as { snap: any; at: number; n: number } | null,
  table: null as any,
  onCmd: null as ((name: string, args: unknown[], from: string) => void) | null,
  version: 0,
  listeners: new Set<() => void>(),
};
export const shipChanged = () => {
  shipBus.version++;
  shipBus.listeners.forEach((l) => l());
};
export const subscribeShip = (l: () => void) => {
  shipBus.listeners.add(l);
  return () => { shipBus.listeners.delete(l); };
};
// What came for this page: the pilot's call and stream, a friend sitting down, pointing a gun, having the ship do something
export function hearShip(msg: any) {
  const from = String(msg.from ?? "");
  if (msg.invite && typeof msg.invite === "object") {
    const known = shipBus.invite?.from === from && shipBus.invite.spec?.seed === msg.invite.spec?.seed;
    shipBus.invite = { ...msg.invite, from, name: String(msg.name ?? "A member"), at: Date.now() };
    if (!known) {
      shipBus.snap = null;
      shipChanged();
    }
  }
  if (msg.call === "sit") {
    shipBus.mates = { ...shipBus.mates, [from]: { name: String(msg.name ?? "A member"), skill: Math.max(2, Math.min(6, Number(msg.skill) || 2)) } };
    shipChanged();
  }
  if (msg.call === "leave") {
    const { [from]: _gone, ...rest } = shipBus.mates;
    shipBus.mates = rest;
    delete shipBus.hands[from];
    shipChanged();
  }
  if (msg.call === "over" && shipBus.invite?.from === from) {
    shipBus.invite = null;
    shipBus.table = null;
    shipChanged();
  }
  if (Array.isArray(msg.aim)) shipBus.hands[from] = { d: [Number(msg.aim[0]) || 0, Number(msg.aim[1]) || 0, Number(msg.aim[2]) || 0], fire: !!msg.fire, at: performance.now() };
  if (msg.snap) shipBus.snap = { snap: msg.snap, at: performance.now(), n: (shipBus.snap?.n ?? 0) + 1 };
  if (msg.table) {
    shipBus.table = msg.table;
    shipChanged();
  }
  if (typeof msg.cmd === "string") shipBus.onCmd?.(msg.cmd, Array.isArray(msg.args) ? msg.args : [], from);
}
export const resetShip = () => {
  Object.assign(shipBus, { invite: null, mates: {}, hands: {}, snap: null, table: null });
  shipChanged();
};

// A podrace in co-op (2026-11-27; shared/logic "Pod racing"): the member who enters invites the game, members join with the make they hire,
// the entrant's page starts the race with them on the grid and streams it, and each member's page sends what they steer. lib/coop.ts fills
// this from the socket; GameBoard.tsx (the invitation, the setup) and FlightScene.tsx (the race) read and write it. `version` counts changes
// for the pages that show the invitation and who has joined.
export interface PodInvite { from: string; name: string; seed: number; biome: string; title: string; at: number }
export const podBus = {
  invite: null as PodInvite | null,
  joined: {} as Record<string, { name: string; make: string; at: number }>,
  start: null as { from: string; game: any; at: number } | null,
  snap: null as RoadSnap | null,
  inputs: {} as Record<string, { input: any; at: number }>,
  version: 0,
  listeners: new Set<() => void>(),
};
export const podChanged = () => {
  podBus.version++;
  podBus.listeners.forEach((l) => l());
};
export const subscribePod = (l: () => void) => {
  podBus.listeners.add(l);
  return () => { podBus.listeners.delete(l); };
};
export const resetPod = () => {
  Object.assign(podBus, { invite: null, joined: {}, start: null, snap: null, inputs: {} });
  podChanged();
};
