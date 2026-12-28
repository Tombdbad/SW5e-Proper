// Companions and beasts taken on and let go, carts and packs loaded and unloaded, and the pieces of a base.
import { type Occupant, type CompanionKind, type Companion, BEAST_LIMIT, COMPANION_LIMIT, companionFrom, updateArea, type Cart, cartHandler, type World, type Area } from "@shared/logic";
import { toast } from "sonner";
import { usePartySpot } from "@/components/Map/LocalMap";
import { Button } from "@/components/ui/button";

export interface UsePartyThingsNeeds {
  beastsFull: boolean;
  partyFull: boolean;
  clockNow: () => number;
  newId: (prefix: string) => string;
  mountsTable: { name: string; cost: number; speed: number; capacity: number; }[];
  editBase: (occupantId: string, change: (list: Occupant[]) => Occupant[], extra?: Record<string, any>) => void;
  saveParty: (next: Companion[], extra?: Record<string, any>) => Promise<void>;
  party: Companion[];
  character: any;
  saveBeasts: (next: Companion[], extra?: Record<string, any>, ridden?: string | null | undefined) => Promise<void>;
  beasts: Companion[];
  world: World | null;
  here: Area | null;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  inCombat: boolean;
  dead: any;
  riding: Companion | undefined;
  cartOf: (id: string) => Cart | undefined;
  carrierOf: (id: string) => Companion | undefined;
  withCarrier: (c: Companion, next: Companion, extra: Record<string, any>) => Promise<void>;
  cartAtHand: (c: Cart) => boolean;
  patchCart: (c: Cart, next: Partial<Cart>, extra?: Record<string, any>) => Promise<void>;
  hereId: string | null;
  saveCarts: (next: Cart[], extra?: Record<string, any>) => Promise<void>;
  carts: Cart[];
  folded: number;
  cartLoad: (c: Cart) => { weight: number; capacity: number; };
  pounds: (n: string) => number;
  carrierLoad: (c: Companion) => { weight: number; capacity: number; };
}

export function usePartyThings({
  beastsFull, partyFull, clockNow, newId, mountsTable, editBase, saveParty, party, character, saveBeasts, beasts, world, here, saveCampaign, inCombat,
  dead, riding, cartOf, carrierOf, withCarrier, cartAtHand, patchCart, hereId, saveCarts, carts, folded, cartLoad, pounds, carrierLoad,
}: UsePartyThingsNeeds) {
  // One of a group takes up with the party (the rest of the group stays)
  const recruit = (o: Occupant, kind: CompanionKind, how: string, extra: Partial<Companion> = {}, changes: Record<string, any> = {}, campaign: Record<string, any> = {}) => {
    if (kind === "beast" ? beastsFull : partyFull) return toast.error(kind === "beast" ? `${BEAST_LIMIT} beasts follow you at most (house rule).` : `You can lead ${COMPANION_LIMIT} companions at most (house rule).`);
    const companion = companionFrom(o, kind, clockNow(), newId("c"), { how, ...extra }, mountsTable);
    editBase(
      o.id,
      (list) => list.flatMap((x) => (x.id !== o.id ? [x] : x.count > 1 ? [{ ...x, count: x.count - 1, wounds: x.wounds?.slice(1) }] : [])),
      campaign,
    );
    saveParty([...party, companion], changes);
    toast.success(`${companion.name} ${kind === "hireling" ? "joins you for hire" : kind === "droid" ? "is yours now" : kind === "beast" ? "follows you" : "comes with you"}${companion.mount ? " (it can be ridden)" : ""}.`);
  };
  const dismiss = (c: Companion) => {
    // What they carried for the party comes back to the pack
    const back = c.pack?.length ? { equipment: [...(character.equipment ?? []), ...c.pack] } : {};
    if (c.kind === "beast") saveBeasts(beasts.filter((x) => x.id !== c.id), back);
    else saveParty(party.filter((x) => x.id !== c.id), back);
    if (c.pack?.length) toast.info(`You take back what ${c.name} carried: ${c.pack.join(", ")}.`);
    // They stay where the party is (a droid or beast waits; a hireling goes about their business)
    if (world && here) saveCampaign({ galaxyMap: updateArea(world, here.id, { occupants: [...here.occupants, { id: newId("o"), name: c.name, role: c.kind === "hireling" ? c.role : c.kind === "droid" ? "utility droid" : c.kind === "beast" ? "wildlife" : "local", disposition: "neutral", count: 1, species: c.species, statBlock: c.statBlock, cr: c.cr, xp: c.xp, armorClass: c.armorClass, hitPoints: c.maxHp, attack: c.attack, profile: c.profile, speed: c.speed, size: c.size, creature: c.creature, saves: c.saves, loadout: c.loadout, wounds: c.hp < c.maxHp ? [c.hp] : undefined }] }).world });
    toast.info(`${c.name} stays behind.`);
  };
  // Riding a beast (one that can be ridden): it carries the character, and a journey on the roads goes at its pace (the ride is chosen
  // for a tap on the map). House rule: a mount shies away from a fight; the rider fights on foot and is back in the saddle afterwards
  const mountBeast = (b: Companion) => {
    if (inCombat || dead) return;
    if (!b.mount) return toast.error(`${b.name} cannot carry a rider.`);
    if (b.hp <= 0) return toast.error(`${b.name} is in no state to be ridden.`);
    saveBeasts(beasts, {}, b.id);
    toast.success(`You climb onto ${b.name}.`);
  };
  const dismount = () => {
    if (!riding) return;
    saveBeasts(beasts, {}, null);
    toast.info(`You get down from ${riding.name}.`);
  };
  const unloadFrom = (carrierId: string, name: string) => {
    if (cartOf(carrierId)) return unloadCart(carrierId, name);
    const c = carrierOf(carrierId);
    if (!c || inCombat || dead) return;
    const pack = [...(c.pack ?? [])];
    const at = pack.indexOf(name);
    if (at < 0) return;
    pack.splice(at, 1);
    withCarrier(c, { ...c, pack }, { equipment: [...(character.equipment ?? []), name] });
  };
  const handlerName = (c: Cart) => { const h = cartHandler(c, [...party, ...beasts]); return h === "me" ? character.name : carrierOf(h)?.name ?? character.name; };
  const unloadCart = (id: string, name: string) => {
    const c = cartOf(id);
    if (!c || inCombat || dead) return;
    if (!cartAtHand(c)) return toast.error(`${c.name} is parked elsewhere.`);
    const pack = [...c.pack];
    const at = pack.indexOf(name);
    if (at < 0) return;
    pack.splice(at, 1);
    patchCart(c, { pack }, { equipment: [...(character.equipment ?? []), name] });
  };
  // Who pushes or pulls it (house rule: a beast only pulls, in harness), and setting it down where the party stands, or taking it again
  const handleCart = (c: Cart, who: string, mode: Cart["mode"] = c.mode) => {
    if (inCombat || dead) return;
    if (!cartAtHand(c)) return toast.error(`${c.name} is parked elsewhere: go there to take it.`);
    const beast = beasts.find((b) => b.id === who);
    const next: Cart["mode"] = beast ? "pull" : mode;
    patchCart(c, { handler: who, mode: next, parked: null });
    toast.info(`${who === "me" ? "You" : carrierOf(who)?.name ?? "You"} ${next === "push" ? "push" : "pull"} ${c.name}${beast && mode === "push" ? " (a beast pulls it in harness)" : ""}.`);
  };
  const parkCart = (c: Cart) => {
    if (inCombat || dead || !hereId || c.parked) return;
    const spot = usePartySpot.getState();
    patchCart(c, { handler: null, parked: { areaId: hereId, x: spot.areaId === hereId ? spot.x : 0, y: spot.areaId === hereId ? spot.y : 0 } });
    toast.info(`${c.name} is left here${c.pack.length ? ` with what is in it` : ""}.`);
  };
  // Back into the pack (to sell it, or to carry it folded: its 150 lb counts then), what it held with it
  const stowCart = (c: Cart) => {
    if (inCombat || dead) return;
    if (!cartAtHand(c)) return toast.error(`${c.name} is parked elsewhere.`);
    saveCarts(carts.filter((x) => x.id !== c.id), { equipment: [...(character.equipment ?? []), ...c.pack, c.name], playState: { ...(character.playState ?? {}), foldedCarts: folded + 1 } });
    toast.info(`${c.name} is packed away${c.pack.length ? `, and what it held is back in your pack` : ""}.`);
  };
  // A cart's controls (the Party tab and its card on the map)
  const cartPanel = (c: Cart) => {
    const load = cartLoad(c);
    const atHand = cartAtHand(c);
    const counts = new Map<string, number>();
    for (const n of c.pack) counts.set(n, (counts.get(n) ?? 0) + 1);
    const handlers = [{ id: "me", name: "You" }, ...party.filter((p) => p.hp > 0).map((p) => ({ id: p.id, name: p.name })), ...beasts.filter((b) => b.hp > 0).map((b) => ({ id: b.id, name: `${b.name} (pulls)` }))];
    const where = c.parked ? world?.areas[c.parked.areaId]?.name ?? "somewhere" : undefined;
    return (
      <div className="mt-1 space-y-1 text-xs" data-testid={`cart-${c.id}`}>
        <p className="text-gray-300">{c.parked ? `Parked at ${where}.` : `${handlerName(c)} ${c.mode === "push" ? "pushes" : "pulls"} it.`} Holds {load.weight} of {load.capacity} lb (the book's 2,000 lb; house rule: someone has to push or pull it).</p>
        {atHand && (
          <div className="flex flex-wrap items-center gap-1">
            <select className="h-6 rounded bg-gray-700 px-1" value={c.parked ? "" : cartHandler(c, [...party, ...beasts])} disabled={inCombat || dead} onChange={(e) => e.target.value && handleCart(c, e.target.value)} data-testid={`cart-handler-${c.id}`}>
              {c.parked && <option value="">take it: who?</option>}
              {handlers.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            {!c.parked && <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead || !!beasts.find((b) => b.id === c.handler)} onClick={() => handleCart(c, cartHandler(c, [...party, ...beasts]), c.mode === "push" ? "pull" : "push")} data-testid={`cart-mode-${c.id}`}>{c.mode === "push" ? "Pull instead" : "Push instead"}</Button>}
            {!c.parked && <Button size="sm" variant="outline" className="h-6 px-2" disabled={inCombat || dead} onClick={() => parkCart(c)} data-testid={`cart-park-${c.id}`}>Park here</Button>}
            <Button size="sm" variant="ghost" className="h-6 px-2" disabled={inCombat || dead} onClick={() => stowCart(c)} data-testid={`cart-stow-${c.id}`}>Pack it away</Button>
          </div>
        )}
        {[...counts.entries()].map(([n, k]) => (
          <div key={n} className="flex items-center justify-between gap-2">
            <span>{n}{k > 1 ? ` x${k}` : ""} <span className="text-gray-500">{pounds(n)} lb</span></span>
            <Button size="sm" variant="outline" className="h-5 px-1 text-xs" disabled={!atHand || inCombat || dead} onClick={() => unloadCart(c.id, n)} data-testid={`cart-unload-${c.id}-${n}`}>Take</Button>
          </div>
        ))}
        {!counts.size && <p className="text-gray-500">Empty: load it from the Pack tab.</p>}
      </div>
    );
  };
  // What a companion or beast carries, with a button to take each back
  const packPanel = (c: Companion) => {
    const load = carrierLoad(c);
    const counts = new Map<string, number>();
    for (const n of c.pack ?? []) counts.set(n, (counts.get(n) ?? 0) + 1);
    return (
      <div className="mt-1 space-y-0.5 text-xs" data-testid={`pack-${c.id}`}>
        <p className={load.weight > load.capacity ? "text-amber-300" : "text-gray-400"} data-testid={`carrier-load-${c.id}`}>Carrying {load.weight} lb of {load.capacity} (house rule: Strength x 15 by size{c.mount ? ", a mount one size larger" : ""}, or the mount table's).</p>
        {[...counts.entries()].map(([n, k]) => (
          <div key={n} className="flex items-center justify-between gap-2">
            <span>{n}{k > 1 ? ` x${k}` : ""} <span className="text-gray-500">{pounds(n)} lb</span></span>
            <Button size="sm" variant="outline" className="h-5 px-1 text-xs" disabled={inCombat || dead} onClick={() => unloadFrom(c.id, n)} data-testid={`unload-${c.id}-${n}`}>Take back</Button>
          </div>
        ))}
        {!counts.size && <p className="text-gray-500">Nothing loaded: load things from the Pack tab.</p>}
      </div>
    );
  };

  return {
    recruit, cartPanel, dismount, mountBeast, dismiss, packPanel,
  };
}
