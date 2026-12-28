// The downtime, heist, podrace, flying, trade, crafting and training panels, and the district loading screen (moved out of pages/GameBoard.tsx on 2026-12-09, the user's go-ahead
// to split the giant files a piece at a time). The engine is in shared/logic "Downtime" (downtime.ts).
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useDice } from "@/lib/stores/useDice";
import { useCoop } from "@/lib/coop";
import { roadBus, podBus, subscribePod } from "@/lib/roadBus";
import { create } from "zustand";
import { useWarmup } from "@/components/Map/LocalMap";
import { KNEEL_CLIP, TALK_CLIP, USE_CLIP, beginSwing, nowSeconds, setClip } from "@/components/Map/interiors/limbs";
import { partyMotion } from "@/components/Map/interiors/aim";
import { SKILLS } from "@/lib/sw5e/constants";
import { feats } from "@/lib/sw5e/feats";
import lookupData from "@shared/data/sw5e/lookups.json";
import { MinigamePage, type Minigame, type MinigameResult } from "@/components/Map/FlightScene";
import type { CrewMember as SeatedCrew } from "@/components/Map/models";
import { dogfightPayout } from "@shared/logic/dogfightSim";
import { SCENARIOS, scenarioAdvice, scenarioOf, classOf, type ScenarioId } from "@shared/logic/dogfight";
import { podOdds } from "@shared/logic/pitbets";
import {
  ALL_FAMILIES, FAMILIES, MATERIALS, REFINE_UNITS, DOWNTIME, WORKWEEK, POD, POD_MAKES,
  activitySpec, bribeCost, chaseResult, checkModifier, complicationChance, complicationEffect, complicationTable, convoyResult, downtimeActivity, enhancedValue, failureOf,
  familiesForEnhanced, familiesForTool, flightPayout, foundRarity, harvestDc, heistDC, materialsOf, materialsWorth, outcomeOf, podField, podResult, podWorld, priceFactor,
  raceResult, resultRow, spendMaterials, trainingOptions,
  type ActivitySpec, type DowntimeActivityData, type DowntimeOutcome, type DowntimeState, type FlightMode, type Heist, type HeistHow, type MaterialFamily, type PodMake, type ShipSheet, type ToolFacts,
} from "@shared/logic";
import type { CheckPlan, CheckResult } from "./playState";

// ---------------------------------------------------------------------------------------------
// Downtime (Wretched Hives, Entertainment and Downtime; the engine is in shared/logic "Downtime").
// A workweek of an activity: the money is paid, up to three checks are made (each after the first
// five harder), the best one's roll modifier goes to a d100 and the result table is read. What a
// result gives is kept in the character's `playState.downtime`.
// ---------------------------------------------------------------------------------------------

interface DowntimeProps {
  // Only these activities (a person's own, in the Trade tab): the whole panel is for test builds
  only?: string[];
  character: any;
  level: number;
  day: number;
  // The settlement the party is in (downtime needs one), or why it cannot be done now
  settlement: { id: string; name: string; type: string; faction?: string } | null;
  blocked: string | null;
  equipment: any[];
  tools: ToolFacts[];
  // People of this settlement, for naming contacts and blackmail: their names and the social class their role suggests
  people: { name: string; cls: "lower" | "middle" | "upper" }[];
  hasVehicle: boolean;
  hasShip: boolean;
  // Opens the pit arena (a page of the game board)
  openPit: () => void;
  // The model of the party's first vehicle and the size and role of its first ship, for the flying games,
  // and the kind of world the settlement is on (the speeder race's ground and what grows on it)
  vehicleModel?: string;
  // (the party's first vehicle is a water craft: the boat race, not the speeder race)
  waterCraft?: boolean;
  // The beast the party can ride in a race (shared/logic mountModel): the one under the character, else the first of its herd
  mountModel?: string;
  // (the convoy: the party's first vehicle's make and seats, and the companions who ride in it, the crewmate first)
  vehicle?: { look?: string; seats?: number };
  crew?: SeatedCrew[];
  mate?: { name: string; pace: number };
  shipSpec?: { size: string; role: string };
  // The party's ships as sheets (for the dogfight: the pilot chooses which to fly), where each is berthed, whether it cannot fly (and why),
  // and the starship equipment they were made from
  partyShips?: DogfightShip[];
  shipRows?: any[];
  biome?: string;
  // The world's pull here and the faction whose forces are hostile, for a fight in the air of the planet (dogfight.ts airStart)
  gravity?: number;
  foeFaction?: string;
  state: DowntimeState;
  // A check of the character: the roll and what is added to it
  check: (c: { ability: string; using: string }) => { roll: number; bonus: number; total: number; note: string };
  // The player picks who rolls and with which skill
  ask: (plan: CheckPlan) => Promise<CheckResult | null>;
  // Keeps the result: changes to the character, the downtime record, days that pass, a line for the log
  commit: (what: { character?: Record<string, any>; downtime: Partial<DowntimeState>; days: number; log?: string[]; renown?: number; lived?: number; act?: string }) => void;
  // Unlocks nothing here; blackmail and lore are spent from the panel through these
  spendBlackmail: (id: string) => void;
  spendLore: (id: string) => void;
}

interface DogfightShip { id: string; name: string; sheet: ShipSheet; owner?: string; where?: string; busy?: string }
const CLASS_NAMES = { lower: "lower class", middle: "middle class", upper: "upper class" } as const;
const roll = (sides: number) => Math.floor(Math.random() * sides) + 1;
// The shooter mode shows no dice (useDice passive): a result is told without the roll that chose it
const toldRoll = (rolled: string, text: string) => (useDice.getState().passive ? text : `${rolled}: ${text}`);
const rollExpr = (expr: string) => {
  const m = expr.match(/^(\d+)d(\d+)$/);
  return m ? Array.from({ length: Number(m[1]) }, () => roll(Number(m[2]))).reduce((a, b) => a + b, 0) : Number(expr) || 0;
};
export const money = (n: number) => `${n.toLocaleString()} cr`;
export const dtId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

// The downtime menu's sub-categories (house rule: the book's activities, grouped; the flying games are new)
const DOWNTIME_GROUPS: [string, string[]][] = [
  ["Side quests", ["bounty-hunting", "espionage", "mercenary-contracting", "crime"]],
  ["Fighting games", ["pit-arena"]],
  ["Racing games", ["racing", "speeder-race", "beast-race", "boat-race", "podrace", "convoy-guard"]],
  ["Flying games", ["taxi-run", "delivery-run", "dogfight"]],
  ["Everyday downtime", ["carousing", "buying-enhanced-items", "selling-enhanced-items", "crafting", "gambling", "research", "training", "work"]],
];
// The colour a rarity is named in (standard to artifact)
export const RARITY_TONE = ["text-gray-400", "text-green-300", "text-sky-300", "text-violet-300", "text-amber-300", "text-rose-300"];
// The pit arena (house rules): a gladiatorial run of bouts on the combat engine; the book's Pit Fighting roll is not used
const ARENA = [{ id: "pit-arena", name: "Pit arena", intro: "Fight creatures of the rules in the pit, bout after bout: each win makes the next opponent harder and pays more, with an enhanced item of the bout's level. Quit after any bout." }];
// The flying games (house rules, shared/logic "Flying"): flown on the 3D map for a day. A run takes rings,
// a race is laps against rivals, a dogfight is against foes that fire back; each needs one of the party's
// vehicles or ships.
// (a podrace needs no vehicle of the party's own: a pod is hired; it is held on desert, rocky and volcanic worlds)
const FLYING: { id: string; name: string; kind: "run" | "race" | "dogfight" | "convoy" | "pod"; mode: FlightMode; needs: "vehicle" | "ship" | "hire" | "mount"; intro: string }[] = [
  { id: "taxi-run", name: "Taxi run", kind: "run", mode: "speeder", needs: "vehicle", intro: "Fly your landspeeder through the rings of a course over the settlement's ground, for a fare." },
  // (2026-10-30, the user: the reverse of the convoy strike, house rules: shared/logic "The convoy")
  { id: "convoy-guard", name: "Convoy guard", kind: "convoy", mode: "speeder", needs: "vehicle", intro: "Ride guard on a convoy of haulers down a road in your own speeder. Raiders come at it from the sky in waves, fighters of the convoy's side fly cover, and each hauler's turret fires back. Drive with the column, or take your craft's gun (your crewmate, or the convoy's droid pilot, takes the wheel) and turn it on them: the pad, or W A S D, or a drag on the scene, turns it all round and up into the sky. Paid for each hauler that gets through and each raider shot down." },
  { id: "speeder-race", name: "Speeder race", kind: "race", mode: "speeder", needs: "vehicle", intro: "Race your speeder over three laps of a long course against four rivals: gates to pass in order, jumps, shortcuts down a trail with a ravine to clear, mines and oil. Boost draws on a meter that refills; the hull bar is what you can still take. Paid by the place you finish." },
  // (2026-12-28) a beast race: a lap of the speeder race's course in the saddle, its rivals on beasts of the same kind
  { id: "beast-race", name: "Beast race", kind: "race", mode: "speeder", needs: "mount", intro: "Race your own mount over a lap of a long course against four riders on beasts of its kind. It turns tighter than a speeder and jumps what it comes to; spur it on (Boost) while it has the breath, and mind the trees. Paid by the place you finish (house rule)." },
  // (2026-12-27) a boat race: the speeder race's laps over a buoyed course on open water, for a water craft (`waterCraft`), its rivals boats of the same make
  { id: "boat-race", name: "Boat race", kind: "race", mode: "speeder", needs: "vehicle", intro: "Race your water craft over three laps of a course on open water against four rival boats: buoys to pass in order, rocks and sea stacks standing out of the waves." },
  { id: "podrace", name: "Podrace", kind: "pod", mode: "speeder", needs: "hire", intro: "Hire a podracer and race it three laps of a long course against seven pilots: a canyon, a tunnel under a ridge, arches, rock spires, a jump over a ravine. Boost heats the engines; one that overheats catches fire until you put it out. Entry 250 cr and the pod's hire 1,000 cr (the book's Racing activity); a purse for the first four, and the bookmaker takes bets on who wins." },
  { id: "delivery-run", name: "Delivery run", kind: "run", mode: "ship", needs: "ship", intro: "Fly your ship through the rings of a course in the space of its planet, against the clock." },
  { id: "dogfight", name: "Dogfight", kind: "dogfight", mode: "ship", needs: "ship", intro: "Fly your ship in the space of its planet against fighters, a cruiser, a carrier, a battleship, a dreadnought or a battle station, or in its air: defend the settlement from a bombing raid, bomb a hostile one, escort a convoy or strike one. Guns, missiles and bombs (a few for a small ship, more for a large one); the largest ships are shielded by generators, and a station is destroyed from inside." },
];

export function DowntimePanel(props: DowntimeProps) {
  const { character, state } = props;
  const [open, setOpen] = useState<string | null>(null);
  const credits = Number(character?.credits) || 0;
  const here = props.settlement;
  const specs = DOWNTIME.activities.map((a) => ({ a, spec: activitySpec(a) }));
  // (a podrace needs only the entry fee in a pod of the party's own)
  const ownsPod = ((character?.playState as { pods?: string[] } | undefined)?.pods?.length ?? 0) > 0;
  const city = !!here && /city|station|town/i.test(here.type);

  if (props.blocked) {
    return <p className="text-sm text-gray-300" data-testid="downtime-blocked">Downtime: {props.blocked}</p>;
  }
  if (!here) {
    return <p className="text-sm text-gray-300" data-testid="downtime-blocked">Downtime needs a settlement: a workweek of it is spent in a town, a city or a station.</p>;
  }
  const mine = specs.find((s) => s.a.id === open);
  const flying = FLYING.find((f) => f.id === open);
  const allied = state.contacts.filter((c) => c.kind === "allied");
  const hostile = state.contacts.filter((c) => c.kind === "hostile");
  return (
    <div className="space-y-3 text-sm" data-testid="downtime">
      <div className="bg-gray-700 rounded p-2 space-y-1" data-testid="downtime-state">
        <div>In {here.name} ({here.type}). {money(credits)}. Day {props.day}.{(character?.exhaustionLevel ?? 0) > 0 ? ` Exhaustion ${character.exhaustionLevel}.` : ""}</div>
        <div className="text-xs text-gray-300">
          Contacts: {allied.length} allied, {hostile.length} hostile · Blackmail: {state.blackmail.length} · Lore: {state.lore.length} · Rivals: {state.rivals.length} · Blueprints: {state.blueprints.length}
          {state.titles.length ? ` · ${state.titles.join(", ")}` : ""}
        </div>
        {state.blackmail.length + state.lore.length + allied.length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {state.blackmail.map((b) => (
              <Button key={b.id} size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => props.spendBlackmail(b.id)} title="Spend it: the nearest locked way opens without a check">
                Blackmail on {b.name}
              </Button>
            ))}
            {state.lore.map((l) => (
              <Button key={l.id} size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => props.spendLore(l.id)} title="Spend it: what is hidden in the room you are in is found">
                Lore: {l.topic}
              </Button>
            ))}
          </div>
        )}
        {state.rivals.length > 0 && <div className="text-xs text-red-300">Rivals: {state.rivals.map((r) => `${r.name} (${r.whereName})`).join("; ")}</div>}
        {allied.length + hostile.length > 0 && (
          <div className="text-xs text-gray-300">
            {state.contacts.map((c) => `${c.name} (${c.kind}, ${CLASS_NAMES[c.cls]}, ${c.whereName})`).join("; ")}
          </div>
        )}
      </div>
      {!mine && !flying && (
        <div className="space-y-3" data-testid="downtime-menu">
          {DOWNTIME_GROUPS.map(([group, all]) => {
            const ids = props.only ? all.filter((id) => props.only!.includes(id)) : all;
            const items = [
              ...specs.filter(({ a }) => ids.includes(a.id)).map(({ a }) => ({ key: a.id, name: a.name, intro: a.intro, disabled: /enhanced items/i.test(a.name) && !city, reason: "", pick: () => setOpen(a.id), testId: `downtime-${a.id}` })),
              ...ARENA.filter((x) => ids.includes(x.id)).map((x) => ({ key: x.id, name: x.name, intro: x.intro, disabled: false, reason: "", pick: props.openPit, testId: `downtime-${x.id}` })),
              ...FLYING.filter((f) => ids.includes(f.id) && (f.needs !== "hire" || podWorld(props.biome)) && (f.id === "boat-race" ? !!props.waterCraft : f.id === "speeder-race" ? !props.waterCraft : true)).map((f) => ({ key: f.id, name: f.name, intro: f.intro, disabled: f.needs === "hire" ? credits < POD.entry + (ownsPod ? 0 : POD.hire) : f.needs === "mount" ? !props.mountModel : f.needs === "vehicle" ? !props.hasVehicle : !props.hasShip, reason: f.needs === "hire" ? (credits < POD.entry + (ownsPod ? 0 : POD.hire) ? ` (needs ${(POD.entry + (ownsPod ? 0 : POD.hire)).toLocaleString()} cr)` : "") : f.needs === "mount" ? (props.mountModel ? "" : " (needs a mount of your own)") : f.needs === "vehicle" ? (props.hasVehicle ? "" : " (needs a vehicle of your own)") : (props.hasShip ? "" : " (needs a ship of your own)"), pick: () => setOpen(f.id), testId: `downtime-${f.id}` })),
            ];
            if (!items.length) return null;
            return (
              <div key={group} className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-yellow-300/80" data-testid={`downtime-group-${group.toLowerCase().replace(/\s+/g, "-")}`}>{group}</p>
                <div className="grid grid-cols-1 gap-1">
                  {items.map((item) => (
                    <Button key={item.key} size="sm" variant="outline" className="h-auto justify-start whitespace-normal text-left" disabled={item.disabled} onClick={item.pick} data-testid={item.testId}>
                      {item.name}{item.reason}
                      <span className="ml-1 text-xs text-gray-400">{item.intro.slice(0, 90)}{item.intro.length > 90 ? "…" : ""}</span>
                    </Button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {flying && (
        <div className="space-y-2" data-testid={`downtime-${flying.id}-panel`}>
          <Button size="sm" variant="ghost" className="h-6 px-1" onClick={() => setOpen(null)}>← Activities</Button>
          <h3 className="text-base font-semibold text-yellow-300">{flying.name}</h3>
          <p className="text-xs text-gray-300">{flying.intro}</p>
          {flying.kind === "pod" ? <PodraceActivity {...props} flying={flying} /> : <FlightActivity {...props} flying={flying} />}
        </div>
      )}
      {mine && (
        <div className="space-y-2">
          <Button size="sm" variant="ghost" className="h-6 px-1" onClick={() => setOpen(null)}>← Activities</Button>
          <h3 className="text-base font-semibold text-yellow-300">{mine.a.name}</h3>
          <p className="text-xs text-gray-300">{mine.a.intro}</p>
          <details className="text-xs text-gray-300">
            <summary className="cursor-pointer">The book's text</summary>
            <p className="mt-1">{mine.a.resourcesFull || mine.a.resources}</p>
            <p className="mt-1">{mine.a.resolution}</p>
          </details>
          {mine.a.id === "training" ? (
            <TrainingActivity {...props} />
          ) : mine.a.id === "buying-enhanced-items" ? (
            <EnhancedTrade {...props} mode="buy" />
          ) : mine.a.id === "selling-enhanced-items" ? (
            <EnhancedTrade {...props} mode="sell" />
          ) : mine.a.id === "crafting" ? (
            <CraftingActivity {...props} />
          ) : (
            <WeekActivity key={mine.a.id} {...props} activity={mine.a} spec={mine.spec} />
          )}
        </div>
      )}
      {state.log.length > 0 && (
        <div className="text-xs text-gray-400" data-testid="downtime-log">
          <p className="font-semibold text-gray-300">Recent downtime</p>
          {state.log.slice(-6).reverse().map((l, i) => (
            <p key={i}>Day {l.day}: {l.text}</p>
          ))}
        </div>
      )}
    </div>
  );
}

// Contacts, blackmail and the like are made of the people of the place where they were made
function personFor(people: DowntimeProps["people"], cls: "lower" | "middle" | "upper", taken: string[]): string {
  const pool = people.filter((p) => p.cls === cls && !taken.includes(p.name));
  const any = people.filter((p) => !taken.includes(p.name));
  const pick = (pool.length ? pool : any)[Math.floor(Math.random() * (pool.length ? pool.length : any.length))];
  return pick?.name ?? `a ${CLASS_NAMES[cls]} local`;
}

// What a complication does that the game can apply (shared/logic complicationEffect): what is lost,
// a rival made, a spell in jail; the rest is kept in the log for the player to play out
function applyComplication(props: DowntimeProps, activity: DowntimeActivityData, cls: "lower" | "middle" | "upper" | undefined, shady: boolean, tries: number) {
  const chance = complicationChance(activity, tries, shady);
  if (roll(100) > chance) return null;
  const table = complicationTable(activity, cls);
  if (!table) return null;
  const row = table.rows.find((r) => r.roll === roll(table.die)) ?? table.rows[0];
  return { text: row.text, effect: complicationEffect(row.text, rollExpr), chance };
}

// A flying minigame of downtime, on its own page: a day's work, paid by what it takes
// A podrace (2026-11-27; house rules, shared/logic "Pod racing"): held on desert, rocky and volcanic worlds. The book's Racing activity sets the
// entry fee (250 cr) and the hire of a vehicle (1,000 cr): a pod of one of five makes is hired for the day. Before the start the bookmaker's
// board prices each pilot of the day's field (pitbets.ts `podOdds`), and a bet can be laid on one to win. Paid: the purse of the party's place
// and a winning bet; the entry, the hire and the stake are spent whatever happens, even if the party leaves before the finish. A pod can be
// bought there too (POD_MAKES' prices, a house rule; kept in the character's play state, `pods`): a pod of the party's own races without the
// hire, and if it is wrecked in the race it is mended for POD.mend.
function PodraceActivity(props: DowntimeProps & { flying: (typeof FLYING)[number] }) {
  const { character, commit, flying } = props;
  const credits = Number(character?.credits) || 0;
  const [seed] = useState(() => Math.floor(Math.random() * 1e9) + 1);
  const [make, setMake] = useState<PodMake>("ring");
  const [on, setOn] = useState("");
  const [stake, setStake] = useState(0);
  const [game, setGame] = useState<Minigame | null>(null);
  // (in co-op: the game invited to race, and the members who joined, each in the make they hire)
  const coopOn = useCoop((st) => st.status === "on" && st.members.length > 1);
  useSyncExternalStore(subscribePod, () => podBus.version);
  const [invited, setInvited] = useState(false);
  const crew = Object.entries(podBus.joined).filter(([, j]) => Date.now() - j.at < 15 * 60000).map(([id, j]) => ({ id, name: j.name, make: (j.make in POD_MAKES ? j.make : "ring") as PodMake }));
  const invite = () => {
    podBus.joined = {};
    roadBus.send?.({ t: "pod", invite: { seed, biome: props.biome ?? "desert", title: flying.name } });
    setInvited(true);
  };
  const board = useMemo(() => podOdds(podField(seed)), [seed]);
  const play = (character?.playState ?? {}) as Record<string, any>;
  const owned: PodMake[] = Array.isArray(play.pods) ? play.pods : [];
  const own = owned.includes(make);
  const cost = POD.entry + (own ? 0 : POD.hire);
  const buy = (k: PodMake) => commit({ character: { credits: credits - POD_MAKES[k].price, playState: { ...play, pods: [...owned, k] } }, downtime: {}, days: 0, log: [`Bought a ${POD_MAKES[k].name} podracer for ${POD_MAKES[k].price.toLocaleString()} cr (house rule: the books give no price for a pod).`] });
  const price = board.find((p) => p.name === on);
  const most = Math.max(0, Math.min(1000, credits - cost));
  const bet = price && stake > 0 ? { on, stake: Math.min(stake, most), pays: price.pays } : undefined;
  const spent = cost + (bet?.stake ?? 0);
  const settle = (log: string[], gain: number) => {
    commit({ character: { credits: credits - spent + gain }, downtime: {}, days: 1, log });
    setGame(null);
    podBus.joined = {};
    podBus.inputs = {};
  };
  const paid = `paid ${cost.toLocaleString()} cr to enter${own ? " in your own pod" : " and hire the pod"}${bet ? ` and staked ${bet.stake} cr` : ""}`;
  if (game) {
    return (
      <MinigamePage
        game={game}
        pod={game.kind === "pod" && game.crew?.length ? { host: true } : undefined}
        onExit={() => settle([`${flying.name}: you left before the finish; ${paid} (house rules).`], 0)}
        onDone={(result) => {
          if (result.kind !== "pod") return setGame(null);
          const r = podResult(result.race, result.bet);
          const wrecked = own && !!result.race.racers.find((x) => x.party)?.wrecked;
          settle([`${flying.name}: ${r.note}; ${paid}.`, ...(wrecked ? [`Your ${POD_MAKES[make].name} is mended for ${POD.mend.toLocaleString()} cr (house rule).`] : [])], r.purse + r.winnings - (wrecked ? POD.mend : 0));
        }}
      />
    );
  }
  return (
    <div className="space-y-2 text-xs" data-testid="podrace-setup">
      <p className="text-sky-200">Entry {POD.entry} cr and the hire of a pod for the day {POD.hire.toLocaleString()} cr (the book's Racing activity; no hire in a pod of your own). You have {credits.toLocaleString()} cr. The purse: {POD.prizes.map((p) => p.toLocaleString()).join(" / ")} cr for the first four (house rule).</p>
      <p className="font-semibold text-sky-100">Which pod do you hire?</p>
      <div className="grid grid-cols-1 gap-1">
        {(Object.keys(POD_MAKES) as PodMake[]).map((k) => (
          <button key={k} type="button" data-testid={`pod-make-${k}`} aria-pressed={make === k} onClick={() => setMake(k)} className={`rounded border px-2 py-1 text-left ${make === k ? "border-yellow-400 bg-yellow-400/10 text-yellow-100" : "border-gray-600 text-gray-200"}`}>
            <span className="font-semibold">{POD_MAKES[k].name}</span>{owned.includes(k) && <span className="ml-1 rounded bg-emerald-700/60 px-1 text-emerald-100" data-testid={`pod-own-${k}`}>yours</span>} <span className="text-gray-400">(hull {POD_MAKES[k].hull}, speed {Math.round(POD_MAKES[k].top * 100)}%, turning {Math.round(POD_MAKES[k].turn * 100)}%, heat {Math.round(POD_MAKES[k].heat * 100)}%)</span>
            <span className="block text-gray-300">{POD_MAKES[k].note}</span>
          </button>
        ))}
      </div>
      {!own && (
        <Button size="sm" variant="outline" disabled={credits < POD_MAKES[make].price} data-testid="pod-buy" onClick={() => buy(make)}>
          {`Buy this ${POD_MAKES[make].name} for ${POD_MAKES[make].price.toLocaleString()} cr (house rule)${credits < POD_MAKES[make].price ? ": not enough credits" : ""}`}
        </Button>
      )}
      <p className="font-semibold text-sky-100">The bookmaker's board: a bet on a pilot to win (house rule; what each credit staked pays back)</p>
      <div className="grid grid-cols-1 gap-1" data-testid="pod-board">
        {board.map((p) => (
          <button key={p.name} type="button" data-testid={`pod-bet-${p.name === "You" ? "you" : p.name.split(" ")[0].toLowerCase()}`} aria-pressed={on === p.name} onClick={() => setOn(on === p.name ? "" : p.name)} className={`flex justify-between gap-2 rounded border px-2 py-1 text-left ${on === p.name ? "border-emerald-400 bg-emerald-400/10 text-emerald-100" : "border-gray-700 text-gray-200"}`}>
            <span><span className="font-semibold">{p.name}</span> <span className="text-gray-400">{p.note}</span></span>
            <span className="shrink-0 text-amber-200">pays {p.pays}x</span>
          </button>
        ))}
      </div>
      {on && (
        <label className="flex items-center gap-2 text-sky-100">
          Stake on {on === "You" ? "yourself" : on}:
          <input type="number" min={0} max={most} step={10} value={stake} onChange={(e) => setStake(Math.max(0, Math.min(most, Math.floor(Number(e.target.value) || 0))))} className="w-24 rounded border border-gray-600 bg-gray-800 px-1 py-0.5" data-testid="pod-stake" />
          <span className="text-gray-400">cr (at most {most})</span>
        </label>
      )}
      {coopOn && (
        <div className="space-y-1 rounded border border-sky-700/60 p-1.5" data-testid="pod-coop">
          <Button size="sm" variant="outline" onClick={invite} data-testid="pod-invite">{invited ? "Invited: ask again" : "Invite the party to race too"}</Button>
          <p className="text-gray-300">{crew.length ? `Racing with you: ${crew.map((c) => `${c.name} (${POD_MAKES[c.make].name})`).join(", ")}. Each pays their own entry and hire.` : invited ? "Waiting for the others to join (each in a pod of their own, on the same grid)." : "Your co-op party can race in the same podrace, each in a pod of their own (house rule)."}</p>
        </div>
      )}
      <Button size="sm" variant="outline" disabled={credits < cost} data-testid="flight-start-podrace" onClick={() => {
        const next: Minigame = { kind: "pod", title: `${flying.name}: your ${POD_MAKES[make].name}`, seed, make, biome: props.biome ?? "desert", bet, ...(crew.length ? { crew } : {}) };
        if (crew.length) roadBus.send?.({ t: "pod", start: { ...next, bet: undefined } });
        setGame(next);
      }}>
        {`Start the podrace (a day; ${spent.toLocaleString()} cr)`}
      </Button>
    </div>
  );
}

// A podrace in co-op (2026-11-27; house rules): another member's invitation, at the top of the screen. Join in a make to hire (each pays their
// own entry and hire, the book's Racing activity; in a pod of one's own, the entry only), wait for the entrant to start, race one's own pod
// from the entrant's stream, and be paid one's own purse (or charged for leaving).
export function PodInviteBanner({ character, me, commit }: { character: { credits?: number | null; playState?: unknown }; me: string | null; commit: DowntimeProps["commit"] }) {
  useSyncExternalStore(subscribePod, () => podBus.version);
  const invite = podBus.invite;
  const key = invite ? `${invite.from}:${invite.seed}` : "";
  const [make, setMake] = useState<PodMake>("ring");
  const [joined, setJoined] = useState("");
  const [gone, setGone] = useState("");
  const [game, setGame] = useState<Minigame | null>(null);
  const credits = Number(character.credits) || 0;
  const play = (character.playState ?? {}) as Record<string, any>;
  const owned: PodMake[] = Array.isArray(play.pods) ? play.pods : [];
  const cost = POD.entry + (owned.includes(make) ? 0 : POD.hire);
  const start = podBus.start;
  useEffect(() => {
    if (!invite || !me || joined !== key || game || !start || start.from !== invite.from) return;
    const spec = start.game as Extract<Minigame, { kind: "pod" }>;
    if (spec?.kind !== "pod" || spec.seed !== invite.seed || !spec.crew?.some((c) => c.id === me)) return;
    setGame({ ...spec, bet: undefined, title: `Podrace with ${invite.name}: your ${POD_MAKES[make].name}` });
  }, [podBus.version, joined]);
  if (game && invite && me) {
    const settle = (log: string[], gain: number) => {
      commit({ character: { credits: credits - cost + gain }, downtime: {}, days: 1, log });
      setGame(null);
      setGone(key);
    };
    return (
      <MinigamePage
        game={game}
        pod={{ member: { me, host: invite.from } }}
        onExit={() => settle([`Podrace with ${invite.name}: you left before the finish; paid ${cost.toLocaleString()} cr to enter (house rules).`], 0)}
        onDone={(result) => {
          if (result.kind !== "pod") return setGame(null);
          const r = podResult(result.race, undefined, result.me);
          settle([`Podrace with ${invite.name}: ${r.note}; paid ${cost.toLocaleString()} cr to enter.`], r.purse);
        }}
      />
    );
  }
  if (!invite || !me || invite.from === me || gone === key || Date.now() - invite.at > 15 * 60000) return null;
  return (
    <div className="fixed left-1/2 top-12 z-40 w-[min(32rem,94vw)] -translate-x-1/2 space-y-1.5 rounded border border-amber-500/70 bg-gray-900/95 p-2 text-xs text-gray-100" data-testid="pod-invite-banner">
      <p className="font-semibold text-amber-200">{invite.name} is entering a podrace and asks you to race too, each in a pod of your own on the same grid (house rule).</p>
      {joined === key ? (
        <p className="text-sky-200" data-testid="pod-joined">You are in, in a {POD_MAKES[make].name}: waiting for {invite.name} to start the race.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1">
            {(Object.keys(POD_MAKES) as PodMake[]).map((k) => (
              <button key={k} type="button" aria-pressed={make === k} onClick={() => setMake(k)} data-testid={`pod-join-make-${k}`} className={`rounded border px-1.5 py-0.5 ${make === k ? "border-yellow-400 text-yellow-100" : "border-gray-600 text-gray-300"}`}>{POD_MAKES[k].name}{owned.includes(k) ? " (yours)" : ""}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="h-6 px-2" disabled={credits < cost} onClick={() => { roadBus.send?.({ t: "pod", to: invite.from, join: { make } }); setJoined(key); }} data-testid="pod-join">{`Join (${cost.toLocaleString()} cr: the entry${owned.includes(make) ? "" : " and the hire"})`}</Button>
            <Button size="sm" variant="outline" className="h-6 px-2" onClick={() => setGone(key)} data-testid="pod-decline">No thanks</Button>
          </div>
        </>
      )}
    </div>
  );
}

function FlightActivity(props: DowntimeProps & { flying: (typeof FLYING)[number] }) {
  const { character, commit, flying } = props;
  const [game, setGame] = useState<Minigame | null>(null);
  const [scenario, setScenario] = useState<ScenarioId>("skirmish");
  // The ship the pilot flies in a dogfight: the one chosen, else the first that can fly
  const [shipId, setShipId] = useState<string | null>(null);
  const credits = Number(character?.credits) || 0;
  const pay = (result: MinigameResult) => {
    const won = result.kind === "run" ? flightPayout(result.course, result.collected, result.timeLeft) : result.kind === "race" ? raceResult(result.race) : result.kind === "convoy" ? convoyResult(result.race) : result.kind === "dogfight" ? dogfightPayout(result.state) : { credits: 0, note: chaseResult(result.race).note };
    commit({ character: { credits: credits + won.credits }, downtime: {}, days: 1, log: [`${flying.name}: ${won.note}.`] });
    setGame(null);
  };
  if (!game) {
    const fleet = props.partyShips ?? [];
    const flyable = fleet.filter((x) => !x.busy);
    const chosen = flyable.find((x) => x.id === shipId) ?? flyable[0];
    const sheet = chosen?.sheet;
    const cls = sheet ? classOf(sheet.size) : null;
    const loading = flying.kind === "dogfight" && !fleet.length;
    return (
      <div className="space-y-2">
        {flying.kind === "dogfight" && (
          <div className="space-y-1.5" data-testid="dogfight-setup">
            {fleet.length > 1 && (
              <div className="space-y-1" data-testid="dogfight-fleet">
                <p className="text-xs font-semibold text-sky-100">Which ship do you fly?</p>
                {fleet.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    disabled={!!x.busy}
                    data-testid={`dogfight-pick-${x.id}`}
                    aria-pressed={chosen?.id === x.id}
                    onClick={() => setShipId(x.id)}
                    className={`block w-full rounded border px-2 py-1 text-left text-xs disabled:opacity-50 ${chosen?.id === x.id ? "border-yellow-400 bg-yellow-400/10 text-yellow-100" : "border-gray-600 text-gray-200"}`}
                  >
                    <span className="font-semibold">{x.name}</span> <span className="text-gray-400">({x.sheet.size} {x.sheet.role}, tier {x.sheet.tier})</span>
                    <span className="block text-gray-400">
                      hull {x.sheet.hullMax}, {x.sheet.hasShield ? `shield ${x.sheet.shieldMax}` : "no shield (one is lent)"}{x.sheet.mods?.length ? ` · ${x.sheet.mods.length} upgrade${x.sheet.mods.length > 1 ? "s" : ""}` : ""}{x.where ? ` · at ${x.where}` : ""}{x.busy ? ` · cannot fly: ${x.busy}` : ""}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {sheet && (
              <p className="text-xs text-sky-200" data-testid="dogfight-ship">
                You fly {sheet.name}: a {sheet.size} {sheet.role}, hull {sheet.hullMax}, {sheet.hasShield ? `shield ${sheet.shieldMax}` : "no shield fitted (a deflector is lent)"}, {sheet.weapons.length ? sheet.weapons.map((w) => w.name + (w.ammo ? " x" + w.ammo : "")).join(", ") : "no weapons fitted (a cannon is lent)"}.{sheet.mods?.length ? ` Upgrades fitted: ${sheet.mods.join(", ")}.` : ""}
              </p>
            )}
            {fleet.length > 0 && !chosen && <p className="text-xs text-amber-300" data-testid="dogfight-nofly">None of your ships can fly just now.</p>}
            <div className="grid grid-cols-1 gap-1">
              {SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  data-testid={`dogfight-scenario-${sc.id}`}
                  onClick={() => setScenario(sc.id)}
                  className={`rounded border px-2 py-1 text-left text-xs ${scenario === sc.id ? "border-yellow-400 bg-yellow-400/10 text-yellow-100" : "border-gray-600 text-gray-200"}`}
                >
                  <span className="font-semibold">{sc.name}</span> <span className="text-gray-400">({sc.tag})</span>
                  <span className="block text-gray-300">{sc.intro}</span>
                  {cls && scenario === sc.id && <span className="block text-sky-300">{scenarioAdvice(sc.id, cls)}</span>}
                </button>
              ))}
            </div>
          </div>
        )}
        <Button size="sm" variant="outline" disabled={loading || (flying.kind === "dogfight" && !chosen)} onClick={() => {
          const seed = Math.floor(Math.random() * 1e9) + 1;
          const vehicle = props.vehicleModel ?? "Landspeeder";
          if (flying.kind === "race") setGame({ kind: "race", title: flying.name, seed, vehicle: flying.id === "beast-race" ? props.mountModel ?? vehicle : vehicle, biome: props.biome, ...(flying.id === "boat-race" ? { water: true, look: props.vehicle?.look } : {}) });
          else if (flying.kind === "convoy") {
            // The convoy's side is the settlement's; its raiders the world's antagonist (a pirate gang where the antagonist holds the place).
            // An Imperial convoy's haulers are troop transports, anyone else's cargo skiffs; one more hauler from 9th level
            const ally = props.settlement?.faction || "the convoy's escort";
            const who = props.foeFaction && props.foeFaction !== ally ? props.foeFaction : "a pirate gang";
            const level = props.level;
            setGame({
              kind: "convoy", title: flying.name, seed, vehicle, look: props.vehicle?.look, seats: props.vehicle?.seats, crew: props.crew, mate: props.mate, biome: props.biome ?? "temperate",
              haulers: level >= 9 ? 4 : 3, hauler: "Landspeeder", haulerLook: /empire|imperial|first order/i.test(ally) ? "itt" : "skiff", level, who, ally,
              intro: [`A convoy of ${ally} haulers sets out down the road, your craft at the back of the column. ${who} ships will come at it from the sky.`, "Take the gun to shoot them down (Swap: your crewmate or the convoy's droid pilot drives); keep the haulers alive to the end of the road (house rules)."],
            });
          }
          else if (flying.kind === "dogfight" && chosen) setGame({ kind: "dogfight", title: flying.name, seed, scenario, rows: props.shipRows ?? [], ship: { sheet: chosen.sheet, owner: chosen.owner }, planet: props.biome, air: scenarioOf(scenario).air ? { biome: props.biome ?? "temperate", g: props.gravity ?? 1, owner: props.foeFaction } : undefined });
          else setGame({ kind: "run", title: flying.name, seed, mode: flying.mode, vehicle, ship: props.shipSpec });
        }} data-testid={`flight-start-${flying.id}`}>
          {loading ? "The ship data is loading..." : `Start the ${flying.kind === "dogfight" ? SCENARIOS.find((x) => x.id === scenario)!.name.toLowerCase() : flying.name.toLowerCase()} (a day)`}
        </Button>
      </div>
    );
  }
  return <MinigamePage game={game} onExit={() => setGame(null)} onDone={pay} />;
}

// Activities worked out in one workweek by checks and a d100: bounty hunting, carousing, crime,
// espionage, gambling, mercenary work, pit fighting, racing, research, work
function WeekActivity(props: DowntimeProps & { activity: DowntimeActivityData; spec: ActivitySpec }) {
  const { activity, spec, character, state, settlement } = props;
  const [cls, setCls] = useState<"lower" | "middle" | "upper">("lower");
  const [extra, setExtra] = useState(0);
  const [stake, setStake] = useState(spec.stake?.min ?? 0);
  const [rent, setRent] = useState(!props.hasVehicle);
  const [disguised, setDisguised] = useState(false);
  const [phase, setPhase] = useState<"setup" | "checks" | "done">("setup");
  const [attempts, setAttempts] = useState<{ label: string; total: number; roll: number; bonus: number; modifier: number; met: boolean; note: string }[]>([]);
  const [report, setReport] = useState<string[]>([]);
  const credits = Number(character?.credits) || 0;
  const tier = spec.tiers?.find((t) => t.cls === cls);
  const cost = tier ? tier.cost : spec.stake ? stake : (spec.entry ?? spec.cost) + extra + (spec.entry && rent ? spec.rent ?? 0 : 0);
  const checks = spec.checks.filter((c) => {
    if (activity.id === "carousing") return disguised ? c.using === "persuasion" ? false : true : c.using === "persuasion";
    return true;
  });
  const options = activity.id === "carousing" ? (disguised ? [{ ability: "charisma", using: "deception" }] : [{ ability: "charisma", using: "persuasion" }]) : checks;
  const maxChecks = spec.multi ? Math.min(3, options.length) : 1;
  const best = attempts.reduce((a, b) => (b.modifier > a ? b.modifier : a), 0);
  const anyMet = attempts.some((a) => a.met);
  const ready = attempts.length >= maxChecks || (attempts.length > 0 && anyMet) || (!spec.multi && attempts.length > 0);

  const begin = () => {
    if (credits < cost) return void toast.error(`Not enough credits: ${money(cost)} needed.`);
    setAttempts([]);
    setReport([]);
    setPhase("checks");
  };
  const tryCheck = (c: { ability: string; using: string }) => {
    const r = props.check(c);
    const total = r.total + (spec.spendBonus ? Math.max(0, Math.min(spec.spendBonus.max, Math.floor((extra) / spec.spendBonus.per))) : 0);
    const shift = attempts.length;
    const m = spec.multi ? checkModifier(total, shift) : checkModifier(total, 0);
    setAttempts([...attempts, { label: `${c.ability[0].toUpperCase()}${c.ability.slice(1)} (${c.using})`, total, roll: r.roll, bonus: r.bonus, modifier: m.bonus, met: m.met, note: r.note }]);
  };
  const resolve = () => {
    const d100 = roll(100);
    const lines: string[] = [];
    let paid = cost;
    let outcome: DowntimeOutcome;
    let text: string;
    let debt = 0;
    const failed = spec.multi && !anyMet;
    const failure = failed ? failureOf(activity) : null;
    if (failure) {
      outcome = failure.outcome;
      text = `No check met a DC: ${failure.text}`;
      if (failure.debt) debt = stake;
    } else {
      const total = d100 + (spec.multi ? best : best);
      const row = resultRow(activity, total);
      outcome = outcomeOf(row.text);
      text = toldRoll(`d100 ${d100} + ${best} = ${total}`, row.text);
    }
    lines.push(text);
    let gained = outcome.credits;
    if (spec.stake) {
      const back = Math.round(stake * (outcome.stakeBack ?? 0));
      gained = back;
      paid = stake;
    }
    const downtime: Partial<DowntimeState> = {};
    const where = settlement!;
    const taken = state.contacts.map((c) => c.name);
    const contacts = [...state.contacts];
    for (let i = 0; i < outcome.allied; i++) contacts.push({ id: dtId("c"), kind: "allied", cls, where: where.id, whereName: where.name, name: personFor(props.people, cls, [...taken, ...contacts.map((c) => c.name)]) });
    for (let i = 0; i < outcome.hostile; i++) contacts.push({ id: dtId("c"), kind: "hostile", cls, where: where.id, whereName: where.name, name: personFor(props.people, cls, [...taken, ...contacts.map((c) => c.name)]) });
    // At most 1 + the Charisma modifier unspecified allied contacts are kept
    const limit = Math.max(1, 1 + Math.floor(((character.abilityScores?.charisma ?? 10) - 10) / 2));
    const alliedKept = contacts.filter((c) => c.kind === "allied");
    if (alliedKept.length > limit) {
      const drop = new Set(alliedKept.slice(0, alliedKept.length - limit).map((c) => c.id));
      downtime.contacts = contacts.filter((c) => !drop.has(c.id));
      lines.push(`Only ${limit} allied contacts can be kept: the oldest is forgotten.`);
    } else if (outcome.allied || outcome.hostile) downtime.contacts = contacts;
    if (outcome.allied) lines.push(`${outcome.allied} allied contact${outcome.allied > 1 ? "s" : ""} made in ${where.name}.`);
    if (outcome.hostile) lines.push(`${outcome.hostile} hostile contact${outcome.hostile > 1 ? "s" : ""} made in ${where.name}.`);
    if (outcome.blackmail) {
      downtime.blackmail = [...state.blackmail, ...Array.from({ length: outcome.blackmail }, () => ({ id: dtId("b"), cls, where: where.id, whereName: where.name, name: personFor(props.people, cls, state.blackmail.map((b) => b.name)) }))];
      lines.push(`Blackmail found on ${downtime.blackmail.slice(-outcome.blackmail).map((b) => b.name).join(", ")}.`);
    }
    if (outcome.lore) {
      const limitLore = Math.max(1, 1 + Math.floor(((character.abilityScores?.intelligence ?? 10) - 10) / 2));
      const added = Array.from({ length: outcome.lore }, (_, i) => ({ id: dtId("l"), topic: `${where.name}: lore ${state.lore.length + i + 1}`, where: where.id, whereName: where.name }));
      downtime.lore = [...state.lore, ...added].slice(-Math.max(limitLore, outcome.lore));
      lines.push(`${outcome.lore} piece${outcome.lore > 1 ? "s" : ""} of lore, to be spent where it helps.`);
    }
    let days = WORKWEEK;
    let renown = 0;
    const charChanges: Record<string, any> = {};
    let money2 = credits - paid + gained - (failure?.outcome.repairs ?? 0);
    if (failure?.outcome.repairs) lines.push(`${money(failure.outcome.repairs)} in repairs.`);
    if (debt) {
      if (money2 >= debt) {
        money2 -= debt;
        lines.push(`The debt of ${money(debt)} is paid at once.`);
      } else {
        charChanges.playState = { ...(character.playState ?? {}), debt: (character.playState?.debt ?? 0) + debt };
        lines.push(`A debt of ${money(debt)} is owed.`);
      }
    }
    if (outcome.jailed) {
      days += WORKWEEK;
      renown -= 1;
      lines.push("A week in jail follows, and your name is worse for it here.");
    }
    if (outcome.exhaustion) {
      charChanges.exhaustionLevel = Math.min(6, (character.exhaustionLevel ?? 0) + 1);
      lines.push("A level of exhaustion.");
    }
    if (outcome.title) {
      const title = activity.id === "pit-fighting" ? `Pit champion of ${where.name}` : activity.id === "racing" ? `Racer of ${where.name}` : activity.id === "bounty-hunting" ? "Bounty hunter of note" : `Known in ${where.name}`;
      if (!state.titles.includes(title)) downtime.titles = [...state.titles, title];
      lines.push(`A title: ${title}.`);
    }
    if (outcome.favor) lines.push("An employer or a patron owes you a favor (an allied contact is made).");
    if (outcome.favor && !outcome.allied) {
      const withFavor = downtime.contacts ?? state.contacts;
      downtime.contacts = [...withFavor, { id: dtId("c"), kind: "allied", cls, where: where.id, whereName: where.name, name: personFor(props.people, cls, withFavor.map((c) => c.name)) }];
    }
    if (outcome.loreItem) lines.push("The relative location of an item worth at least 5,000 cr: ask the GM tab where.");
    // A complication, by the activity's own chance
    const shady = false;
    const complication = applyComplication(props, activity, activity.complications.length > 1 ? cls : undefined, shady, attempts.length || 1);
    let rivals = state.rivals;
    if (complication) {
      lines.push(`Complication (${complication.chance}% chance): ${complication.text}`);
      if (complication.effect.credits) {
        money2 = Math.max(0, money2 - complication.effect.credits);
        lines.push(`It costs ${money(complication.effect.credits)}.`);
      }
      if (complication.effect.jailed && !outcome.jailed) {
        days += WORKWEEK;
        renown -= 1;
        lines.push("A week in jail follows.");
      }
      if (complication.effect.rival) {
        const name = personFor(props.people, cls, rivals.map((r) => r.name));
        rivals = [...rivals, { id: dtId("r"), name, motive: complication.text, where: where.id, whereName: where.name, since: props.day }];
        lines.push(`${name} is now a rival: ${complication.text}`);
      }
      if (complication.effect.scar) charChanges.notes = `${character.notes ? `${character.notes}\n` : ""}Day ${props.day}: a scar (${activity.name}).`;
    }
    if (rivals !== state.rivals) downtime.rivals = rivals;
    charChanges.credits = Math.max(0, money2);
    setReport(lines);
    setPhase("done");
    props.commit({ character: charChanges, downtime, days, act: activity.id, log: [`${activity.name}: ${lines.join(" ")}`], renown, lived: activity.id === "work" && !failure ? WORKWEEK : undefined });
  };

  const tierNote = spec.tiers ? `${CLASS_NAMES[cls]}: ${money(tier!.cost)}` : "";
  return (
    <div className="space-y-2" data-testid={`downtime-activity-${activity.id}`}>
      {phase === "setup" && (
        <div className="space-y-2">
          {spec.tiers && (
            <label className="flex items-center gap-2">
              Among the
              <select className="h-7 rounded bg-gray-700 px-1" value={cls} onChange={(e) => setCls(e.target.value as any)} data-testid="downtime-class">
                {spec.tiers.map((t) => (
                  <option key={t.cls} value={t.cls}>{CLASS_NAMES[t.cls]} ({money(t.cost)})</option>
                ))}
              </select>
            </label>
          )}
          {activity.id === "carousing" && cls === "upper" && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={disguised} onChange={(e) => setDisguised(e.target.checked)} /> Pass as a noble from afar (Deception, needs a disguise kit)
            </label>
          )}
          {spec.spendBonus && (
            <label className="flex items-center gap-2 text-xs">
              Spend more (+1 to the check for each {money(spec.spendBonus.per)})
              <input type="number" min={0} step={spec.spendBonus.per} className="h-7 w-24 rounded bg-gray-700 px-1" value={extra} onChange={(e) => setExtra(Math.max(0, Number(e.target.value) || 0))} data-testid="downtime-extra" />
            </label>
          )}
          {spec.stake && (
            <label className="flex items-center gap-2 text-xs">
              Stake ({money(spec.stake.min)} to {money(spec.stake.max)})
              <input type="number" min={spec.stake.min} max={spec.stake.max} step={100} className="h-7 w-24 rounded bg-gray-700 px-1" value={stake} onChange={(e) => setStake(Math.max(spec.stake!.min, Math.min(spec.stake!.max, Number(e.target.value) || 0)))} data-testid="downtime-stake" />
            </label>
          )}
          {spec.entry && !props.hasVehicle && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={rent} onChange={(e) => setRent(e.target.checked)} /> Rent a vehicle ({money(spec.rent ?? 0)})
            </label>
          )}
          <p className="text-xs text-gray-300">{tierNote || `Costs ${money(cost)}`} · a workweek ({WORKWEEK} days). You have {money(credits)}.</p>
          <Button size="sm" onClick={begin} disabled={credits < cost} data-testid="downtime-begin">
            Begin the workweek ({money(cost)})
          </Button>
        </div>
      )}
      {phase === "checks" && (
        <div className="space-y-2" data-testid="downtime-checks">
          <p className="text-xs text-gray-300">
            {spec.multi ? `Make up to ${maxChecks} checks; each after the first has every DC raised by 5, and the best counts.` : "Make the check."}
          </p>
          <div className="flex flex-wrap gap-1">
            {options.map((c) => {
              const label = `${c.ability[0].toUpperCase()}${c.ability.slice(1)} (${c.using})`;
              const done = attempts.some((a) => a.label === label);
              return (
                <Button key={label} size="sm" variant="outline" disabled={done || attempts.length >= maxChecks} onClick={() => tryCheck(c)} data-testid={`downtime-check-${c.using}`}>
                  {label}
                </Button>
              );
            })}
          </div>
          {attempts.map((a, i) => (
            <p key={i} className="text-xs" data-testid="downtime-attempt">
              {a.label}: {a.roll} {a.bonus >= 0 ? "+" : "-"} {Math.abs(a.bonus)}{a.total !== a.roll + a.bonus ? ` + ${a.total - a.roll - a.bonus}` : ""} = {a.total}
              {a.met ? `, roll modifier +${a.modifier}` : ", no DC met"}
              {a.note ? ` (${a.note})` : ""}
            </p>
          ))}
          <Button size="sm" disabled={!ready} onClick={resolve} data-testid="downtime-resolve">
            {attempts.length && !anyMet && spec.multi && attempts.length >= maxChecks ? "See what comes of it" : useDice.getState().passive ? `See what comes of it (+${best})` : `Roll the d100 (+${best})`}
          </Button>
          {attempts.length > 0 && !ready && <p className="text-xs text-amber-200">No DC met yet: make another check.</p>}
        </div>
      )}
      {phase === "done" && (
        <div className="space-y-1" data-testid="downtime-result">
          {report.map((l, i) => (
            <p key={i} className="text-sm">{l}</p>
          ))}
          <Button size="sm" variant="outline" onClick={() => { setPhase("setup"); setAttempts([]); }}>Again</Button>
        </div>
      )}
    </div>
  );
}

// The heist on a ship the party is taking (shared logic "Taking a ship"): the stage it is on, what can
// be done at it, and the countdown once the terminal is sliced. Each choice is a check made in HudTabs.tsx (its quests).
export function HeistPanel({ heist, minute, here, law, credits, disabled, onCheck, onBribe, onAbandon, kitTrained, skilled }: {
  heist: Heist;
  minute: number;
  here: boolean;
  law: number;
  credits: number;
  disabled: boolean;
  onCheck: (how: HeistHow, abilities: string[], trained: boolean, what: string) => void;
  onBribe: (cost: number) => void;
  onAbandon: () => void;
  kitTrained: boolean;
  skilled: (skill: string) => boolean;
}) {
  const dc = heistDC(heist.stage, law);
  const bribe = bribeCost(heist.value, law);
  const left = heist.takeoffAt !== undefined ? heist.takeoffAt - minute : null;
  const off = !here || disabled;
  const choices: { label: string; onClick: () => void; disabled?: boolean }[] =
    heist.stage === "customs"
      ? [
          { label: `Bribe the customs officer (${bribe.toLocaleString()} cr)`, onClick: () => onBribe(bribe), disabled: credits < bribe },
          { label: `Forge a clearance (Deception, DC ${dc})`, onClick: () => onCheck("forge", ["charisma"], skilled("deception"), "Forged clearance") },
        ]
      : heist.stage === "terminal"
        ? [{ label: `Slice the hangar terminal (Intelligence, DC ${dc})`, onClick: () => onCheck("slice", ["intelligence"], kitTrained, "Slicing the terminal") }]
        : heist.stage === "guards"
          ? [
              { label: `Intimidate the guards (Charisma, DC ${dc})`, onClick: () => onCheck("intimidate", ["charisma"], skilled("intimidation"), "Intimidating the guards") },
              { label: `Charm the guards (Charisma, DC ${dc})`, onClick: () => onCheck("charm", ["charisma"], skilled("persuasion"), "Charming the guards") },
              { label: `Fight the guards (Strength or Dexterity, DC ${dc})`, onClick: () => onCheck("fight", ["strength", "dexterity"], false, "Fighting the guards") },
            ]
          : [{ label: `Overcome the ship's lockout (Intelligence, DC ${dc})`, onClick: () => onCheck("unlock", ["intelligence"], kitTrained, "Overcoming the lockout") }];
  const text =
    heist.stage === "customs"
      ? "The customs officer at the lock wants paying, or a clearance that is not on file."
      : heist.stage === "terminal"
        ? "The hangar terminal holds the ship's lock. Slicing it starts the countdown to take-off."
        : heist.stage === "guards"
          ? "Security stands at the ship. Talk them down, frighten them off, or fight."
          : "The ship's own security is locked. Get past it before it lifts off.";
  return (
    <div className="mb-4 space-y-2 rounded border border-red-500/60 p-2 text-xs" data-testid="heist">
      <h3 className="font-semibold text-red-300">Taking the {heist.shipName}</h3>
      <p className="text-gray-300">{text}</p>
      {left !== null && (
        <p className="font-semibold text-yellow-300">{left > 0 ? `Take-off in ${left} min.` : "It is lifting off."}</p>
      )}
      {!here && <p className="text-gray-400">You are not at the ship. Go back to it, or give it up.</p>}
      {heist.fails > 0 && <p className="text-gray-400">Alarms raised: {heist.fails} of 4.</p>}
      <div className="flex flex-wrap gap-1">
        {choices.map((c) => (
          <Button key={c.label} size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={off || c.disabled} onClick={c.onClick}>
            {c.label}
          </Button>
        ))}
        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={onAbandon}>Give it up</Button>
      </div>
    </div>
  );
}

// Buying and selling enhanced items (Wretched Hives): a search of days and money for a seller or
// a buyer, a check, a d100 with the item's rarity as a modifier, and an offer to take or leave
function EnhancedTrade(props: DowntimeProps & { mode: "buy" | "sell" }) {
  const { character, state, mode, settlement } = props;
  const activity = downtimeActivity(mode === "buy" ? "buying-enhanced-items" : "selling-enhanced-items")!;
  const { data: items = [] } = useQuery<any[]>({
    queryKey: ["enhanced-names"],
    queryFn: async () => (await fetch("/api/sw5e/enhancedItems?fields=id,name,type,searchableRarity,subtype")).json(),
    staleTime: Infinity,
  });
  const credits = Number(character?.credits) || 0;
  const [days, setDays] = useState(5);
  const [spend, setSpend] = useState(1000);
  const [want, setWant] = useState("");
  const [pick, setPick] = useState("");
  const [offer, setOffer] = useState<null | { item: any; value: number; plain: number; shady: number | null; text: string; line: string[]; favor: boolean; days: number }>(null);
  const [message, setMessage] = useState<string[]>([]);
  const owned: any[] = ((character?.equipment ?? []) as string[]).map((n) => items.find((i) => i.name === n)).filter((i) => i && i.searchableRarity !== "Artifact");
  const byName = (name: string) => items.find((i) => i.name.toLowerCase() === name.trim().toLowerCase());

  const search = () => {
    if (mode === "buy") {
      const cost = spend;
      if (credits < cost) return void toast.error(`${money(cost)} needed.`);
      const bonus = Math.min(10, Math.floor((days - 1) / 5) + Math.floor((spend - 1000) / 1000));
      const seek = want ? byName(want) : undefined;
      if (want && !seek) return void toast.error("No such enhanced item.");
      const once = () => props.check({ ability: "intelligence", using: "investigation" });
      let a = once();
      let total = a.total + bonus;
      let note = `Investigation ${a.roll} ${a.bonus >= 0 ? "+" : "-"} ${Math.abs(a.bonus)} + ${bonus} = ${total}`;
      if (seek) {
        const b = once();
        const second = b.total + bonus;
        note += `; second check ${second}`;
        total = Math.min(total, second);
        const dc = DOWNTIME.sellers[seek.searchableRarity]?.dc ?? 99;
        if (total < dc) {
          const sold = foundRarity(total);
          props.commit({ character: { credits: credits - cost }, act: "trade", downtime: {}, days, log: [`Buying enhanced items: no seller of ${seek.name} found (${note}).`] });
          return void setMessage([note, sold ? `No seller of ${seek.name} turns up, only ${sold.toLowerCase()} items.` : "No seller turns up."]);
        }
      }
      const rarity = seek ? seek.searchableRarity : foundRarity(total);
      if (!rarity || !DOWNTIME.sellers[rarity]) {
        props.commit({ character: { credits: credits - cost }, act: "trade", downtime: {}, days, log: [`Buying enhanced items: nobody sells (${note}).`] });
        return void setMessage([note, "No seller turns up: the days and the money are spent."]);
      }
      const d100 = roll(100);
      const modifier = DOWNTIME.sellers[rarity].modifier;
      const row = resultRow(activity, d100 + modifier);
      const factor = priceFactor(row.text);
      const pool = items.filter((i) => i.searchableRarity === rarity && i.type !== "ShipArmor" && i.type !== "ShipShield" && i.type !== "ShipWeapon");
      const item = seek ?? pool[Math.floor(Math.random() * pool.length)];
      if (!item) return void setMessage([note, "Nothing of that rarity is for sale."]);
      const value = enhancedValue(item);
      setMessage([note, toldRoll(`d100 ${d100} ${modifier >= 0 ? "+" : "-"} ${Math.abs(modifier)} = ${d100 + modifier}`, row.text)]);
      props.commit({ character: { credits: credits - cost }, act: "trade", downtime: {}, days, log: [`Buying enhanced items: a ${rarity.toLowerCase()} seller (${note}).`] });
      setOffer({ item, value, plain: Math.round(value * factor.plain), shady: factor.shady === null ? null : Math.round(value * factor.shady), text: row.text, line: [], favor: factor.favor, days });
    } else {
      const item = byName(pick);
      if (!item) return;
      const rarity = item.searchableRarity;
      const maxDays = Number((DOWNTIME.buyers[rarity]?.days ?? "1d4").split("d")[1]) * Number((DOWNTIME.buyers[rarity]?.days ?? "1d4").split("d")[0]);
      const r = props.check({ ability: "intelligence", using: "investigation" });
      const found = r.total >= 20;
      const spent = found ? rollExpr(DOWNTIME.buyers[rarity].days) : maxDays;
      const cost = spent * 100;
      if (credits < cost) return void toast.error(`${money(cost)} needed for the search.`);
      const note = `Investigation ${r.roll} ${r.bonus >= 0 ? "+" : "-"} ${Math.abs(r.bonus)} = ${r.total} against DC 20`;
      if (!found) {
        props.commit({ character: { credits: credits - cost }, act: "trade", downtime: {}, days: spent, log: [`Selling ${item.name}: no buyer in ${spent} days (${note}).`] });
        return void setMessage([note, `No buyer after ${spent} days; ${money(cost)} spent.`]);
      }
      const d100 = roll(100);
      const modifier = DOWNTIME.buyers[rarity].modifier;
      const row = resultRow(activity, d100 + modifier);
      const factor = priceFactor(row.text);
      const value = enhancedValue(item);
      setMessage([note, `A buyer is found after ${spent} days (${money(cost)}).`, toldRoll(`d100 ${d100} ${modifier >= 0 ? "+" : "-"} ${Math.abs(modifier)} = ${d100 + modifier}`, row.text)]);
      props.commit({ character: { credits: credits - cost }, act: "trade", downtime: {}, days: spent, log: [`Selling ${item.name}: a buyer after ${spent} days.`] });
      setOffer({ item, value, plain: Math.round(value * factor.plain), shady: factor.shady === null ? null : Math.round(value * factor.shady), text: row.text, line: [], favor: factor.favor, days: spent });
    }
  };
  const settle = (shady: boolean) => {
    if (!offer) return;
    const amount = shady ? offer.shady! : offer.plain;
    const lines: string[] = [];
    const complication = applyComplication(props, activity, undefined, shady, 1);
    let fake = false;
    let stolen = false;
    let rival = false;
    if (complication) {
      lines.push(`Complication (${complication.chance}%): ${complication.text}`);
      fake = /fake/i.test(complication.text);
      stolen = /stolen/i.test(complication.text);
      rival = complication.effect.rival;
    }
    const equipment = [...((character.equipment ?? []) as string[])];
    let creditsNow = credits;
    if (mode === "buy") {
      if (credits < amount) return void toast.error(`${money(amount)} needed.`);
      creditsNow -= amount;
      if (fake || stolen) lines.push(`${offer.item.name} is ${fake ? "a fake" : "stolen after the purchase"}: it is not yours to keep.`);
      else equipment.push(offer.item.name);
      lines.unshift(`Bought ${offer.item.name} for ${money(amount)}${shady ? " from a shady seller" : ""}.`);
    } else {
      const at = equipment.indexOf(offer.item.name);
      if (at >= 0) equipment.splice(at, 1);
      if (stolen) lines.push("The item is stolen before the sale: no credits.");
      else creditsNow += amount;
      lines.unshift(`Sold ${offer.item.name} for ${money(stolen ? 0 : amount)}${shady ? " to a shady buyer" : ""}.`);
    }
    const downtime: Partial<DowntimeState> = {};
    if (rival || offer.favor) {
      const where = settlement!;
      if (rival) downtime.rivals = [...state.rivals, { id: dtId("r"), name: personFor(props.people, "middle", state.rivals.map((r) => r.name)), motive: complication!.text, where: where.id, whereName: where.name, since: props.day }];
      if (offer.favor) {
        downtime.contacts = [...state.contacts, { id: dtId("c"), kind: "allied", cls: "upper", where: where.id, whereName: where.name, name: personFor(props.people, "upper", state.contacts.map((c) => c.name)) }];
        lines.push("They also want a favor: an allied contact owes you, and you owe them.");
      }
    }
    props.commit({ character: { credits: Math.max(0, creditsNow), equipment }, downtime, days: 0, log: lines });
    setMessage((m) => [...m, ...lines]);
    setOffer(null);
  };

  return (
    <div className="space-y-2" data-testid={`downtime-${mode}`}>
      {!offer && mode === "buy" && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs">
            Days
            <input type="number" min={5} step={5} className="h-7 w-16 rounded bg-gray-700 px-1" value={days} onChange={(e) => setDays(Math.max(5, Number(e.target.value) || 5))} />
            Spend
            <input type="number" min={1000} step={1000} className="h-7 w-24 rounded bg-gray-700 px-1" value={spend} onChange={(e) => setSpend(Math.max(1000, Number(e.target.value) || 1000))} />
          </label>
          <label className="flex items-center gap-2 text-xs">
            Looking for (a name, or leave blank)
            <input className="h-7 min-w-0 flex-1 rounded bg-gray-700 px-1" value={want} onChange={(e) => setWant(e.target.value)} list="enhanced-names" />
            <datalist id="enhanced-names">{items.slice(0, 400).map((i) => <option key={i.id} value={i.name} />)}</datalist>
          </label>
          <p className="text-xs text-gray-300">+1 to the check for each five days beyond the first and each 1,000 cr beyond the first 1,000 (up to +10). {money(spend)} · {days} days.</p>
          <Button size="sm" onClick={search} disabled={credits < spend || !items.length} data-testid="downtime-search">Look for a seller</Button>
        </div>
      )}
      {!offer && mode === "sell" && (
        <div className="space-y-2">
          <select className="h-8 w-full rounded bg-gray-700 px-1" value={pick} onChange={(e) => setPick(e.target.value)} data-testid="downtime-sell-pick">
            <option value="">An enhanced item you carry</option>
            {owned.map((i, k) => (
              <option key={`${i.id}-${k}`} value={i.name}>{i.name} ({i.searchableRarity})</option>
            ))}
          </select>
          {owned.length === 0 && <p className="text-xs text-gray-400">You carry no enhanced items to sell.</p>}
          <p className="text-xs text-gray-300">A search costs 100 cr a day, up to the days the rarity allows; a DC 20 Intelligence (Investigation) check finds a buyer.</p>
          <Button size="sm" onClick={search} disabled={!pick} data-testid="downtime-search">Look for a buyer</Button>
        </div>
      )}
      {offer && (
        <div className="space-y-2 rounded bg-gray-700 p-2" data-testid="downtime-offer">
          <p>
            {offer.item.name} <span className="text-xs text-gray-400">({offer.item.searchableRarity}, worth about {money(offer.value)})</span>
          </p>
          <div className="flex flex-wrap gap-1">
            <Button size="sm" onClick={() => settle(false)} disabled={mode === "buy" && credits < offer.plain} data-testid="downtime-accept">
              {mode === "buy" ? "Buy" : "Sell"} for {money(offer.plain)}
            </Button>
            {offer.shady !== null && (
              <Button size="sm" variant="secondary" onClick={() => settle(true)} disabled={mode === "buy" && credits < offer.shady} data-testid="downtime-accept-shady">
                Shady {mode === "buy" ? "seller" : "buyer"}: {money(offer.shady)}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setOffer(null)}>Walk away</Button>
          </div>
        </div>
      )}
      {message.map((m, i) => (
        <p key={i} className="text-xs text-gray-200">{m}</p>
      ))}
    </div>
  );
}

// Crafting, and taking an enhanced item apart to learn its blueprint (Wretched Hives). Unenhanced
// gear needs the right tools and raw materials worth half its value, and a workweek's checks;
// enhanced items need their blueprint, and for the higher rarities a rare ingredient.
function CraftingActivity(props: DowntimeProps) {
  const { character, state, equipment, tools, settlement } = props;
  const activity = downtimeActivity("crafting")!;
  const credits = Number(character?.credits) || 0;
  const { data: enhanced = [] } = useQuery<any[]>({
    queryKey: ["enhanced-names"],
    queryFn: async () => (await fetch("/api/sw5e/enhancedItems?fields=id,name,type,searchableRarity,subtype")).json(),
    staleTime: Infinity,
  });
  const [mode, setMode] = useState<"craft" | "blueprint" | "reverse" | "refine">("craft");
  // Gathered materials count at their value toward the raw materials; a shortfall is paid in credits (house rule)
  const stock = materialsOf(character);
  // Only the families the tool works with count (house rule): ore and parts for a blaster, plants for medicine
  const usable = (families: MaterialFamily[]) => credits + materialsWorth(Object.fromEntries(Object.entries(stock).filter(([id]) => MATERIALS[id] && families.includes(MATERIALS[id].family))));
  const pay = (cost: number, families: MaterialFamily[]) => {
    const spent = spendMaterials(stock, cost, families);
    const note = spent.spent.length ? ` Materials used: ${spent.spent.map(([id, n]) => `${n} x ${MATERIALS[id].name}`).join(", ")}${spent.shortfall ? `; ${money(spent.shortfall)} paid in credits` : ""}.` : "";
    return { character: { credits: Math.max(0, credits - spent.shortfall), playState: { ...(character.playState ?? {}), materials: spent.stock } }, note };
  };
  const [pick, setPick] = useState("");
  const [find, setFind] = useState("");
  const [message, setMessage] = useState<string[]>([]);
  const carried: string[] = character?.equipment ?? [];
  const squash2 = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  // The tool a piece of equipment is made with: the Item Specific Tools table's "works on" words
  const toolOf = (item: any): ToolFacts | undefined => {
    const hay = squash2(`${item.name} ${item.equipmentCategory} ${item.weaponClassification ?? ""} ${item.armorClassification ?? ""}`);
    return tools.find((t) =>
      (t.worksOn ?? "")
        .split(/,|\band\b/)
        .map((w) => w.trim().toLowerCase().replace(/s$/, ""))
        .filter((w) => w.length > 3)
        .some((w) => hay.includes(squash2(w)) || (w === "armor" && item.equipmentCategory === "Armor") || (w === "shield" && item.armorClassification === "Shield") || (w === "explosive" && item.equipmentCategory === "Explosive") || (w === "ammunition" && item.equipmentCategory === "Ammunition")),
    );
  };
  // (the books list the bo-rifle and the saberstaff twice, once for each of their forms: one line each)
  const craftable = equipment.filter((e, i) => e.cost > 0 && equipment.findIndex((x) => x.name === e.name) === i && !["Spice", "AlcoholicBeverage"].includes(e.equipmentCategory) && toolOf(e)).filter((e) => !find || e.name.toLowerCase().includes(find.toLowerCase()));
  const item = equipment.find((e) => e.name === pick);
  const tool = item ? toolOf(item) : undefined;
  const has = tool ? carried.some((n) => squash2(n) === squash2(tool.name)) : false;

  const craft = async () => {
    if (!item || !tool) return;
    const value = item.cost;
    const raw = Math.ceil(value / 2);
    const daysNeeded = Math.max(1, Math.ceil(value / 250));
    const families = familiesForTool(tool.name);
    if (usable(families) < raw * 2) return void toast.error(`Raw materials worth up to ${money(raw * 2)} may be needed (credits and gathered ${families.join(", ")}).`);
    if (!has) return void toast.error(`You need ${tool.name}.`);
    const r = await props.ask({ what: `Craft ${item.name}: a total of 10, 15, 20... adds to the d100`, dc: 10, abilities: ["intelligence"], skills: (tool.skills ?? []).flatMap((x) => x.skill.map((y) => y.toLowerCase())).filter((y) => SKILLS.some((x) => x.name.toLowerCase() === y)), tool: tool.name });
    if (!r) return;
    const m = checkModifier(r.total, 0);
    const d100 = roll(100);
    const row = resultRow(activity, d100 + m.bonus);
    const idx = activity.results.indexOf(row);
    const factor = [2, 1.5, 1, 0.5, 0.25][idx] ?? 1;
    const materials = Math.ceil(raw * factor);
    const lines = [
      `${tool.name} check ${r.roll} ${r.bonus >= 0 ? "+" : "-"} ${Math.abs(r.bonus)} = ${r.total}${m.met ? `, roll modifier +${m.bonus}` : ", no DC met"}`,
      toldRoll(`d100 ${d100} + ${m.bonus} = ${d100 + m.bonus}`, row.text),
      `${item.name} made in ${daysNeeded} day${daysNeeded > 1 ? "s" : ""}, raw materials ${money(materials)}.`,
    ];
    const paid = pay(materials, families);
    lines[lines.length - 1] += paid.note;
    const comp = applyComplication(props, activity, undefined, false, 1);
    const downtime: Partial<DowntimeState> = {};
    if (comp) {
      lines.push(`Complication (${comp.chance}%): ${comp.text}`);
      if (comp.effect.rival) downtime.rivals = [...state.rivals, { id: dtId("r"), name: personFor(props.people, "middle", state.rivals.map((x) => x.name)), motive: comp.text, where: settlement!.id, whereName: settlement!.name, since: props.day }];
    }
    props.commit({ character: { ...paid.character, equipment: [...carried, item.name] }, downtime, act: "crafting", days: daysNeeded, log: lines });
    setMessage(lines);
  };
  const reverse = async () => {
    const found = enhanced.find((i) => i.name === pick);
    if (!found) return;
    const dc = DOWNTIME.reverseDc[found.searchableRarity] ?? 30;
    const r = await props.ask({ what: `Take ${found.name} apart`, dc, abilities: ["intelligence"] });
    if (!r) return;
    const ok = r.total >= dc;
    const equipmentNow = [...carried];
    equipmentNow.splice(equipmentNow.indexOf(found.name), 1);
    const value = enhancedValue(found);
    const lines = [`Taking ${found.name} apart (1 hour): ${r.roll} ${r.bonus >= 0 ? "+" : "-"} ${Math.abs(r.bonus)} = ${r.total} against DC ${dc}.`];
    const downtime: Partial<DowntimeState> = {};
    let creditsNow = credits;
    if (ok) {
      downtime.blueprints = Array.from(new Set([...state.blueprints, found.name]));
      creditsNow += Math.round(value / 4);
      lines.push(`The blueprint is learned, and half the raw materials (${money(Math.round(value / 4))}) are recovered.`);
    } else lines.push("It comes apart for nothing: the item is destroyed and no blueprint is learned.");
    props.commit({ character: { credits: creditsNow, equipment: equipmentNow }, downtime, days: 0, log: lines });
    setMessage(lines);
  };
  const buildEnhanced = async () => {
    const found = enhanced.find((i) => i.name === pick);
    if (!found || !state.blueprints.includes(found.name)) return;
    const rarity = found.searchableRarity as string;
    const needsRare = !["Standard", "Premium"].includes(rarity);
    if (needsRare && !(state.rare[rarity] > 0)) return void toast.error(`A rare ingredient from a creature of challenge ${DOWNTIME.ingredients[rarity]?.cr.min}+ is needed.`);
    const value = enhancedValue(found);
    const raw = Math.ceil(value / 2);
    const families = familiesForEnhanced(found.type, found.subtype);
    if (usable(families) < raw * 2) return void toast.error(`Raw materials worth up to ${money(raw * 2)} may be needed (credits and gathered ${families.join(", ")}).`);
    const days = Math.max(1, Math.ceil(value / 250));
    const r = await props.ask({ what: `Make ${found.name}: a total of 10, 15, 20... adds to the d100`, dc: 10, abilities: ["intelligence"] });
    if (!r) return;
    const m = checkModifier(r.total, 0);
    const d100 = roll(100);
    const modifier = DOWNTIME.ingredients[rarity]?.modifier ?? 0;
    const row = resultRow(activity, d100 + m.bonus + modifier);
    const factor = [2, 1.5, 1, 0.5, 0.25][activity.results.indexOf(row)] ?? 1;
    const materials = Math.ceil(raw * factor);
    const lines = [
      `Check ${r.total}${m.met ? `, roll modifier +${m.bonus}` : ", no DC met"}; ${toldRoll(`d100 ${d100} + ${m.bonus} ${modifier >= 0 ? "+" : "-"} ${Math.abs(modifier)} = ${d100 + m.bonus + modifier}`, row.text)}`,
      `${found.name} made in ${days} day${days > 1 ? "s" : ""}; raw materials ${money(materials)}.`,
    ];
    const rare = { ...state.rare };
    if (needsRare) rare[rarity] = Math.max(0, (rare[rarity] ?? 0) - (activity.results.indexOf(row) >= 3 ? 0 : 1));
    const paid = pay(materials, families);
    lines[lines.length - 1] += paid.note;
    props.commit({ character: { ...paid.character, equipment: [...carried, found.name] }, act: "crafting", downtime: { rare }, days, log: lines });
    setMessage(lines);
  };
  // Refining (house rule): 4 units of a material into one refined unit, with a kit of the family and a check at the tier's DC
  const refine = async () => {
    const raw = MATERIALS[pick];
    if (!raw || raw.refined || (stock[pick] ?? 0) < REFINE_UNITS) return;
    const family = FAMILIES[raw.family];
    const kit = carried.find((n) => family.refiners.test(n));
    if (!kit) return void toast.error(`Refining ${raw.family} needs a kit: ${family.refiners.source.replace(/\|/g, ", ")}.`);
    const dc = harvestDc(raw.tier);
    const r = await props.ask({ what: `Refine ${raw.name}`, dc, abilities: ["intelligence"], skills: Array.from(new Set([family.skill.toLowerCase(), "technology"])), tool: kit });
    if (!r) return;
    const ok = r.total >= dc;
    const next = { ...stock, [pick]: stock[pick] - (ok ? REFINE_UNITS : 1) };
    if (ok) next[`${pick}-r`] = (next[`${pick}-r`] ?? 0) + 1;
    const lines = [`Refining ${raw.name} (${kit}): ${r.roll} ${r.bonus >= 0 ? "+" : "-"} ${Math.abs(r.bonus)} = ${r.total} against DC ${dc}. ${ok ? `${REFINE_UNITS} units become one ${MATERIALS[`${pick}-r`].name.toLowerCase()}.` : "It comes to nothing and one unit is spoiled."}`];
    props.commit({ character: { playState: { ...(character.playState ?? {}), materials: next } }, downtime: {}, days: 0, log: lines });
    setMessage(lines);
  };
  const ownedEnhanced = carried.map((n) => enhanced.find((i) => i.name === n)).filter(Boolean) as any[];
  return (
    <div className="space-y-2" data-testid="downtime-crafting">
      <div className="flex gap-1">
        {(["craft", "blueprint", "reverse", "refine"] as const).map((m) => (
          <Button key={m} size="sm" variant={mode === m ? "default" : "outline"} className="h-7 px-2" onClick={() => { setMode(m); setPick(""); }}>
            {m === "craft" ? "Craft gear" : m === "blueprint" ? "From a blueprint" : m === "reverse" ? "Take apart" : "Refine"}
          </Button>
        ))}
      </div>
      {mode === "craft" && (
        <div className="space-y-2">
          <input className="h-7 w-full rounded bg-gray-700 px-1 text-xs" placeholder="Find an item" value={find} onChange={(e) => setFind(e.target.value)} />
          <select className="h-8 w-full rounded bg-gray-700 px-1" value={pick} onChange={(e) => setPick(e.target.value)} data-testid="downtime-craft-pick">
            <option value="">An item to make</option>
            {craftable.slice(0, 120).map((e) => (
              <option key={e.name} value={e.name}>{e.name} ({money(e.cost)})</option>
            ))}
          </select>
          {item && tool && (
            <p className="text-xs text-gray-300">
              Needs {tool.name}{has ? "" : " (you do not carry it)"}, raw materials worth {money(Math.ceil(item.cost / 2))} (house rule: gathered {familiesForTool(tool.name).map((f) => FAMILIES[f].label.toLowerCase()).join(", ")} count; the rest in credits), {Math.max(1, Math.ceil(item.cost / 250))} day(s).
            </p>
          )}
          <Button size="sm" onClick={craft} disabled={!item || !has || usable(tool ? familiesForTool(tool.name) : ALL_FAMILIES) < Math.ceil((item?.cost ?? 0) / 2) * 2} data-testid="downtime-craft">Craft it</Button>
        </div>
      )}
      {mode === "blueprint" && (
        <div className="space-y-2">
          <select className="h-8 w-full rounded bg-gray-700 px-1" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">A blueprint you know</option>
            {state.blueprints.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <p className="text-xs text-gray-300">Rare ingredients held: {Object.entries(state.rare).filter(([, n]) => n > 0).map(([r, n]) => `${r} ${n}`).join(", ") || "none"}. Standard and premium items waive them (the book suggests it).</p>
          {pick && enhanced.find((i) => i.name === pick) && (
            <p className="text-xs text-gray-300">House rule: gathered {familiesForEnhanced(enhanced.find((i) => i.name === pick).type, enhanced.find((i) => i.name === pick).subtype).map((f) => FAMILIES[f].label.toLowerCase()).join(", ")} count toward the raw materials.</p>
          )}
          <Button size="sm" onClick={buildEnhanced} disabled={!pick}>Make it</Button>
        </div>
      )}
      <p className="text-xs text-gray-300" data-testid="downtime-materials">
        Materials (house rule: they count at their value toward raw materials): {Object.entries(stock).filter(([id, n]) => n > 0 && MATERIALS[id]).map(([id, n]) => `${n} x ${MATERIALS[id].name}`).join(", ") || "none gathered yet"}.
      </p>
      {mode === "refine" && (
        <div className="space-y-2">
          <select className="h-8 w-full rounded bg-gray-700 px-1" value={pick} onChange={(e) => setPick(e.target.value)} data-testid="downtime-refine-pick">
            <option value="">A material to refine ({REFINE_UNITS} units make one)</option>
            {Object.entries(stock).filter(([id, n]) => MATERIALS[id] && !MATERIALS[id].refined && n >= REFINE_UNITS).map(([id, n]) => (
              <option key={id} value={id}>{MATERIALS[id].name} ({n}, DC {harvestDc(MATERIALS[id].tier)})</option>
            ))}
          </select>
          <Button size="sm" onClick={refine} disabled={!pick} data-testid="downtime-refine">Refine it</Button>
        </div>
      )}
      {mode === "reverse" && (
        <div className="space-y-2">
          <select className="h-8 w-full rounded bg-gray-700 px-1" value={pick} onChange={(e) => setPick(e.target.value)} data-testid="downtime-reverse-pick">
            <option value="">An enhanced item you carry</option>
            {ownedEnhanced.map((i, k) => (
              <option key={`${i.id}-${k}`} value={i.name}>{i.name} ({i.searchableRarity}, DC {DOWNTIME.reverseDc[i.searchableRarity]})</option>
            ))}
          </select>
          <Button size="sm" onClick={reverse} disabled={!pick} data-testid="downtime-reverse">Take it apart (1 hour)</Button>
        </div>
      )}
      {message.map((m, i) => (
        <p key={i} className="text-xs text-gray-200">{m}</p>
      ))}
    </div>
  );
}

// Training (Wretched Hives): so many workweeks and so much a workweek for a language, weapon,
// tool, skill, saving throw or feat; each workweek ends in a check and a d100 that advances it
function TrainingActivity(props: DowntimeProps) {
  const { character, state, equipment } = props;
  const activity = downtimeActivity("training")!;
  const credits = Number(character?.credits) || 0;
  // (house rule, the user 2026-11-09) a weapon is learned from a Master (Quests tab), not by downtime training
  const options = trainingOptions().filter((o) => o.kind !== "weapon");
  const [optionId, setOptionId] = useState(options[0]?.id ?? "");
  const [topic, setTopic] = useState("");
  const [message, setMessage] = useState<string[]>([]);
  const option = options.find((o) => o.id === optionId);
  const topics: string[] = !option
    ? []
    : option.kind === "language"
      ? lookupData.languages
      : option.kind === "skill"
        ? SKILLS.map((s) => s.name)
        : option.kind === "save"
          ? ["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"]
          : option.kind === "tool"
            ? props.tools.map((t) => t.name)
            : option.kind === "weapon"
              ? Array.from(new Set(equipment.filter((e) => e.equipmentCategory === "Weapon").map((e) => String(e.weaponClassification ?? "").replace(/([a-z])([A-Z])/g, "$1 $2")).filter(Boolean)))
              : feats.map((f) => f.name);
  const weekly = (o: { perWeek: number | null }, t: string) => o.perWeek ?? Math.max(1, Math.round((equipment.find((e) => e.name.toLowerCase() === t.toLowerCase())?.cost ?? 100)));
  const start = () => {
    if (!option || !topic) return;
    const per = weekly(option, topic);
    const entry = { id: dtId("t"), option: option.id, label: `${option.label}: ${topic}`, topic, weeks: option.weeks, perWeek: per, done: 0 };
    props.commit({ downtime: { training: [...state.training, entry] }, days: 0, log: [`Training begun: ${entry.label}, ${entry.weeks} workweeks at ${money(per)} a workweek.`] });
    setMessage([`Training begun: ${entry.label}.`]);
  };
  const abilityFor = (t: { option: string; topic: string }) => {
    const kind = t.option.split("-")[0];
    if (kind === "skill") return SKILLS.find((s) => s.name === t.topic)?.ability?.toLowerCase() ?? "intelligence";
    if (kind === "save") return t.topic.toLowerCase();
    if (kind === "weapon") return "strength";
    return "intelligence";
  };
  const week = (t: DowntimeState["training"][number]) => {
    if (credits < t.perWeek) return void toast.error(`${money(t.perWeek)} needed for the workweek.`);
    const ability = abilityFor(t);
    const kind = t.option.split("-")[0];
    const r = props.check({ ability, using: kind === "skill" ? t.topic.toLowerCase() : kind === "tool" ? t.topic.toLowerCase() : "training" });
    const m = checkModifier(r.total, 0);
    const d100 = roll(100);
    const row = resultRow(activity, d100 + m.bonus);
    const out = outcomeOf(row.text);
    const advance = out.advance || 0.5;
    const done = t.done + advance;
    const lines = [`${t.label}: check ${r.total}${m.met ? ` (+${m.bonus})` : ", no DC met"}, d100 ${d100 + m.bonus}: ${row.text}`];
    let creditsNow = credits - t.perWeek;
    const downtime: Partial<DowntimeState> = {};
    const charChanges: Record<string, any> = {};
    let remaining = state.training.map((x) => (x.id === t.id ? { ...x, done } : x));
    if (done >= t.weeks) {
      remaining = remaining.filter((x) => x.id !== t.id);
      const level = t.option.split("-")[1] ?? "proficiency";
      const name = t.topic;
      if (kind === "language") charChanges.languages = Array.from(new Set([...(character.languages ?? []), name]));
      else if (kind === "weapon") charChanges.weaponProficiencies = Array.from(new Set([...(character.weaponProficiencies ?? []), name]));
      else if (kind === "feat") charChanges.feats = [...(character.feats ?? []), name];
      else if (level === "training") downtime.trained = Array.from(new Set([...state.trained, name.toLowerCase()]));
      else if (level === "expertise") downtime.expertise = Array.from(new Set([...state.expertise, name.toLowerCase()]));
      else if (kind === "skill") charChanges.skillProficiencies = Array.from(new Set([...(character.skillProficiencies ?? []), name]));
      else if (kind === "tool") charChanges.toolProficiencies = Array.from(new Set([...(character.toolProficiencies ?? []), name]));
      else if (kind === "save") charChanges.savingThrowProficiencies = Array.from(new Set([...(character.savingThrowProficiencies ?? []), name.toLowerCase()]));
      lines.push(`Training complete: ${t.label} (${level}).`);
    }
    downtime.training = remaining;
    // A complication for each failure at the checks (the book: or every five workweeks)
    if (!m.met || Math.floor(done / 5) > Math.floor(t.done / 5)) {
      const comp = applyComplication(props, activity, undefined, false, 1);
      if (comp) lines.push(`Complication: ${comp.text}`);
    }
    charChanges.credits = creditsNow;
    props.commit({ character: charChanges, downtime, act: "training", days: WORKWEEK, log: lines });
    setMessage(lines);
  };
  return (
    <div className="space-y-2" data-testid="downtime-training">
      {state.training.length > 0 && (
        <div className="space-y-1">
          {state.training.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-2 rounded bg-gray-700 p-2">
              <span>{t.label}: {t.done}/{t.weeks} workweeks</span>
              <Button size="sm" disabled={credits < t.perWeek} onClick={() => week(t)} data-testid="downtime-train-week">Train a workweek ({money(t.perWeek)})</Button>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <select className="h-8 w-full rounded bg-gray-700 px-1" value={optionId} onChange={(e) => { setOptionId(e.target.value); setTopic(""); }} data-testid="downtime-train-option">
          {options.map((o) => (
            <option key={o.id} value={o.id}>{o.label} ({o.weeks} workweeks, {o.perWeek ? money(o.perWeek) : "the tool's value"} each)</option>
          ))}
        </select>
        <select className="h-8 w-full rounded bg-gray-700 px-1" value={topic} onChange={(e) => setTopic(e.target.value)} data-testid="downtime-train-topic">
          <option value="">What to train in</option>
          {topics.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <p className="text-xs text-gray-400">Training is half proficiency, proficiency or expertise as the book's three tiers; the half and expert tiers count in downtime checks.</p>
        <p className="text-xs text-amber-300" data-testid="downtime-train-weapon-note">House rule: weapons are not trained here. Seek a Master of a weapon type in the Quests tab.</p>
        <Button size="sm" disabled={!topic} onClick={start} data-testid="downtime-train-start">Find a teacher and begin</Button>
      </div>
      {message.map((m, i) => (
        <p key={i} className="text-xs text-gray-200">{m}</p>
      ))}
    </div>
  );
}

// Whether a district's loading screen is up, or it went or the map was opened less than twelve seconds ago (the render scale monitor waits for it:
// the last shaders and pictures still come in then, and one stall of theirs lowered the sharpness and the detail, whose own shaders stalled it again)
export function afterWarmup(opened: number) {
  const w = useWarmup.getState();
  return w.total > 0 || performance.now() - Math.max(w.ended ?? 0, opened) < 12000;
}

// The loading screen of a district (see BuildingScene in LocalMap): over the map while its kinds of room are got ready, once a session
// Days spent on an activity, seen (2026-12-28): over the map, where the party is, the days go by from light to dark while the party's own figure is about it (at a bench,
// at blows with a sparring partner, talking), a few seconds in all; the result stands in the panel beside it. Colour only: the clock has already moved on.
const PASS = { first: 1200, day: 550, most: 7 };
const ACT_CLIP: Record<string, string> = { crafting: KNEEL_CLIP, work: USE_CLIP, research: USE_CLIP };
const useDays = create<{ act: string; days: number; at: number } | null>(() => null);
export const spendDays = (act: string, days: number) => useDays.setState({ act, days, at: performance.now() }, true);
export function DaysPassing() {
  const spell = useDays();
  const [k, setK] = useState(0);
  useEffect(() => {
    if (!spell) return;
    const long = PASS.first + PASS.day * Math.min(PASS.most, spell.days);
    let struck = 0;
    const m = partyMotion.current;
    const timer = setInterval(() => {
      const u = (performance.now() - spell.at) / long;
      const now = nowSeconds();
      if (u >= 1) return void useDays.setState(null, true);
      if (spell.act === "training") {
        if (now - struck > 0.85) { struck = now; beginSwing(m, now); }
      } else setClip(m, ACT_CLIP[spell.act] ?? TALK_CLIP, now, true);
      setK(u);
    }, 60);
    return () => { clearInterval(timer); setClip(m, undefined, nowSeconds()); setK(0); };
  }, [spell]);
  if (!spell) return null;
  const through = k * Math.min(PASS.most, spell.days);
  const dark = Math.max(0, Math.sin((through % 1) * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5);
  return (
    <div className="pointer-events-none absolute inset-0 z-20" style={{ background: `rgba(8, 12, 40, ${0.62 * dark})` }} data-testid="days-passing">
      <div className="absolute left-1/2 top-4 -translate-x-1/2 rounded bg-black/60 px-3 py-1 text-sm font-semibold text-amber-100">Day {Math.min(spell.days, 1 + Math.floor(k * spell.days))} of {spell.days}</div>
    </div>
  );
}

export function DistrictLoading() {
  const { total, done } = useWarmup();
  if (!total) return null;
  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-gray-950 text-gray-200" data-testid="district-loading">
      <div className="text-sm">Getting the district ready</div>
      <div className="h-1.5 w-48 overflow-hidden rounded bg-gray-800">
        <div className="h-full bg-blue-500 transition-all" style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </div>
      {/* (the last step is the street itself: LocalMap BuildingScene) */}
      <div className="text-xs text-gray-500">{done < total - 1 ? `${done} of ${total - 1} kinds of room` : "The streets"}</div>
    </div>
  );
}
