// The turn-based ship fight played by its crew in co-op (2026-12-28; lib/stores/useCombat.ts hostShipFight and joinShipFight over lib/roadBus.ts): the
// pilot's page plays it, a friend at a station has the ship do its crew actions, and flying it stays the pilot's.
import test from "node:test";
import assert from "node:assert/strict";
import { hostShipFight, joinShipFight, useShipFight } from "../../client/src/lib/stores/useCombat";
import { hearShip, roadBus, shipBus } from "../../client/src/lib/roadBus";
import { partyShip } from "./dogfightBot";

const sent: any[] = [];
const begin = () => {
  sent.length = 0;
  roadBus.send = (m) => { sent.push(JSON.parse(JSON.stringify(m))); };
  useShipFight.getState().start({ id: "mine", ref: "mine", sheet: partyShip("Medium", "Freighter", 1), crew: 0, gunners: 0, shield: 4 }, [{ id: "foe", ref: "foe", sheet: partyShip("Medium", "Freighter", 1) }], "orbit");
  const fight = useShipFight.getState().fight!;
  // (whoever has the first turn has had some of its shield back already)
  const me = fight.ships.find((s) => s.id === "mine")!;
  assert.ok(me.shield <= 4 + me.sheet.shieldRegen, "the shield begins as an earlier fight left it");
  useShipFight.setState({ fight: { ...fight, turn: fight.ships.indexOf(me), ships: fight.ships.map((s) => (s === me ? { ...s, shield: 4, evading: false } : s)) } });
};
const mine = () => useShipFight.getState().fight!.ships.find((s) => s.id === "mine")!;

test("the pilot's page: the crew is called, a friend aboard is one more action and a gunner, and their orders are carried out", () => {
  begin();
  const stop = hostShipFight("Lab Wing");
  assert.deepEqual([sent[0].invite.kind, sent[0].invite.shipId, sent[0].invite.areaId], ["turns", "mine", "orbit"]);
  const was = mine().actionsMax;
  hearShip({ from: "bo", cmd: "regenerate", args: [] });
  assert.equal(mine().actions, was, "nobody aboard by that name yet");
  hearShip({ from: "bo", name: "Bo", call: "sit", skill: 3 });
  assert.deepEqual([mine().actionsMax, mine().gunners], [was + 1, 1]);
  assert.ok(sent.some((m) => m.to === "bo" && m.table?.fight), "and is sent the fight");
  const [left, dice] = [mine().actions, mine().shieldDiceLeft];
  hearShip({ from: "bo", cmd: "regenerate", args: [] });
  assert.deepEqual([mine().actions, mine().shieldDiceLeft], [left - 1, dice - 1], "an order costs the ship an action");
  assert.ok(mine().shield > 4);
  const turn = useShipFight.getState().fight!.turn;
  for (const cmd of ["endTurn", "flee", "leave", "helm"]) hearShip({ from: "bo", cmd, args: ["evade"] });
  assert.equal(useShipFight.getState().fight!.turn, turn, "ending the turn is the pilot's");
  assert.ok(!mine().fled && !mine().evading, "and so is flying it");
  hearShip({ from: "bo", call: "leave" });
  assert.deepEqual([mine().actionsMax, mine().gunners], [was, 0]);
  stop();
  assert.equal(sent.at(-1).call, "over");
  useShipFight.getState().leave();
});

test("a friend's page: it shows the pilot's fight, asks for each order, plays no turn of its own, and is itself again afterwards", () => {
  begin();
  const table = JSON.parse(JSON.stringify((({ fight, partyShipId, foeRefs, areaId }) => ({ fight, partyShipId, foeRefs, areaId }))(useShipFight.getState())));
  useShipFight.getState().leave();
  sent.length = 0;
  hearShip({ from: "ann", name: "Ann", invite: { kind: "turns", title: "Lab Wing", shipId: "mine", areaId: "orbit" } });
  const stop = joinShipFight("ann");
  assert.equal(useShipFight.getState().fight, null);
  hearShip({ from: "ann", table });
  assert.equal(mine().name, table.fight.ships[0].name);
  const s = useShipFight.getState();
  s.fire(0);
  s.boost("shields");
  s.endTurn();
  s.flee();
  assert.equal(s.aiStep(), false);
  assert.deepEqual(sent.map((m) => [m.to, m.cmd, ...m.args]), [["ann", "fire", 0, false, "foe"], ["ann", "boost", "shields"]]);
  hearShip({ from: "ann", call: "over" });
  stop();
  assert.deepEqual([useShipFight.getState().fight, useShipFight.getState().pilot, shipBus.invite], [null, null, null]);
  begin();
  useShipFight.getState().boost("shields");
  assert.ok(mine().boosts.shields > 0, "a fight of one's own is played here again");
  useShipFight.getState().leave();
});
