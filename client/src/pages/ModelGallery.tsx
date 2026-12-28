import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { babylonGl } from "@/components/Map/babylon";
import { OrbitControls, Text, Billboard } from "@react-three/drei";
import { crownOf, portalOf, type Family } from "../components/Map/interiors/architecture";
import { type GroundAt } from "@/components/Map/interiors/limbs";
import { awningOf, facadePlan, propScale, roofPropOf, roofEdgeOf, edgeOnRoof, roomKitPlan, corridorPlan, kitStairScale, type ExtPack, type InteriorStyle } from "../components/Map/interiors/modular";
import MOD_KIT from "@shared/art/modularKit.json";
import { usePartyLook, Figure, stoolsOf, SpeederModel, Chest, NodeModel, ModFacade, ModRoofTiles, ModRoomPieces, RoofEdge, DomeRoof, styleOf, bakedCount, type GunAim } from "@/components/Map/models";
import { HAIR_MALE, HAIR_FEMALE, BEARDS, hairStyleOf, beardOf } from "@/components/Map/people";
import { Furniture, Decor, ArchPiece, ModPiece } from "@/components/Map/furniture";
import { ShipModel, SHIP_KIT } from "@/components/Map/shipModels";
import { BuildingModel, SettlementModel } from "@/components/Map/buildings";
import { RoomBlock, KitRoomBlock, ModIntPiece, Opening } from "@/components/Map/roomPieces";
import { hue, Model, type Kit } from "@/components/Map/kit";
import { UNITS_PER_M } from "@/components/Map/creatureModels";
import { BoardTable, DejarikGame } from "@/components/Games/DejarikGame";
import { PazaakGame } from "@/components/Games/PazaakGame";
import { SabaccTable, BUY_IN_CHIPS } from "@/components/Games/SabaccTable";
import { BoardRig, useBoard } from "@/components/Games/cards";
import { tokenOf, SIDE_COLORS } from "@/components/Map/sprites";
import { Atmosphere } from "@/components/Map/interiors/Atmosphere.tsx";
import { Stock } from "@/components/Map/interiors/Stock.tsx";
import { ItemModel, WantModel, lookScale } from "@/components/Map/interiors/ItemModel";
import { ITEM_MODELS } from "@/components/Map/interiors/items";
import { CaveDressing, CaveMound, RockArch, RockWall } from "@/components/Map/interiors/CaveRoom";
import { moodOf } from "@/components/Map/interiors/atmosphere";
import { WEALTH, lookOf, wealthOf } from "@/components/Map/interiors/wealth";
import { GlowLights, CanopyDeck, CurtainWall, GardenGround, Scatter, StallModel, paletteOf, plantGarden, Decks, FishSchools, Sea, SEA_Y, SWIM_Y, UnderSea, type StallState } from "@/components/Map/siteAssets";
import { PitBoutFight } from "@/components/Map/fightScenes";
import { RoomShell } from "@/components/Map/roomShell";
import { useModels } from "@/components/Map/interiors/assets";
import { OWN, packOf } from "@/components/Map/interiors/packs";
import { TONES, TONE_NAMES, type Tone } from "@/components/Map/interiors/tones";
import { KIT_MODELS, kitUrl } from "@/components/Map/interiors/kitbash";
import { floorOf } from "@/components/Map/sprites";
import { gearOf } from "@/lib/sw5e/characterCalculation";
import { equipment, findEquipmentByName } from "@/lib/sw5e/equipment";
import { forcePowers } from "@/lib/sw5e/forcePowers";
import { techPowers } from "@/lib/sw5e/techPowers";
import { realtimePowers } from "@/lib/sw5e/realtimePowers";
import speciesData from "@shared/data/sw5e/species.json";
import { ARROW, heldScale, weaponFacts, wantOfItem, type WeaponFacts, type Toss } from "@/components/Map/interiors/gear";
import type { Kind } from "@/components/Map/interiors/weapons";
import { GIVEN_NAMES, furnishRoom, createRandom, VEHICLE_MAKES, caveMask, deckSquares, SHIP_FOOTPRINT, type Area, type RoomAsset } from "@shared/logic";
import { GLOWS, type Glow, seatState, motion, nowSeconds, beginSwing, parryBlow, kickOf, personaOf, tracker, BOUND, CLIPS, castKindOf, setClip, setDown, type CastKind, type ThrowStyle, SABER_STYLES, SABER_KITS, type Motion, type SaberKit, type SaberStyle, type SeatState, type Shot } from "@/components/Map/interiors/limbs";
import { vaultHeight } from "@/components/Map/interiors/air";
import { transitAt } from "@/components/Map/interiors/transit";
import { styleFor, comboOf, moveOf, moveSeconds, planDuel, DUEL_MODES, FLAVOUR, MELEE, POLE, FIST_STYLES, FISTS_NAME, fistStyle, fistsOf, type Fists, type Move, type DuelMode, type Fighter } from "@/components/Map/interiors/saberplay";
import { MotionContext, GroundContext } from "@/components/Map/models";
import { radiiOf as shapeRadii } from "@shared/logic/footprint";
import { cardFor, type Match } from "@shared/logic/pitbets";
import type { Sw5eMonster } from "@shared/data";
import { shotLookOf, shotColorOf, DESIGN_OF, POWER_HEX, type PowerElement, type ShotLook } from "@/components/Map/interiors/weapons";
import { useFx, FxLayer, Exhaust, type FxField, type ExhaustStyle } from "@/components/Map/vfx";

// `rounds` shows the first round and oval rooms (2026-10-19): furnished by the planner (furnishRoom) on their curve.
const ROUNDS: [string, number, number, string, string][] = [["round", 9, 9, "cantina", "Main bar"], ["oval", 11, 7, "guardhouse", "Guard post"], ["round", 7, 7, "scrap dealer", "Back room"], ["round", 9, 9, "palace", "Audience chamber"], ["oval", 11, 7, "medcenter", "Ward"]];
// Caves (2026-10-30): a chamber and a tunnel in one sheet of rock each (walls to the roof, here without it so as to look in), a sloping
// passage between floors, and a cave's mouth seen from outside: a hill of rock with an arch. `?section=caves`
function Caves() {
  const way = (id: string, x: number, y: number, side: "n" | "s" | "e" | "w", kind: RoomAsset["kind"] = "door"): RoomAsset => ({ id, kind, name: kind === "exit" ? "Way out" : "Passage", x, y, w: 1, h: 1, side });
  const chamber = useMemo(() => caveMask(12, 9, [{ x: 0, y: 4, side: "w" }, { x: 11, y: 5, side: "e" }], "chamber", 5), []);
  const tunnel = useMemo(() => caveMask(11, 8, [{ x: 0, y: 2, side: "w" }, { x: 10, y: 6, side: "e" }], "tunnel", 9), []);
  const mouth = useMemo(() => caveMask(10, 8, [{ x: 0, y: 4, side: "w" }, { x: 9, y: 3, side: "e" }], "mouth", 3), []);
  return (
    <>
      <group position={[-14, 0, -4]}>
        <RoomShell width={12} height={9} plan={{ width: 12, height: 9, mask: chamber }} mood={{ buildingType: "cave", roomName: "Deep chamber", biome: "temperate" }} assets={[way("a", 0, 4, "w"), way("b", 11, 5, "e")]} floor="rock" wall="#555" fullWalls ceiling={!!new URLSearchParams(window.location.search).get("roof")} />
        <Label at={[6, 0.1, 10.5]} text="chamber (temperate)" />
      </group>
      <group position={[1, 0, -4]}>
        <RoomShell width={11} height={8} plan={{ width: 11, height: 8, mask: tunnel }} mood={{ buildingType: "cave", roomName: "Winding tunnel", biome: "ice" }} assets={[way("a", 0, 2, "w"), way("b", 10, 6, "e")]} floor="rock" wall="#555" fullWalls />
        <Label at={[5, 0.1, 9.5]} text="tunnel (ice)" />
      </group>
      <group position={[-14, 0, 10]}>
        <RoomShell width={14} height={3} plan={{ width: 14, height: 3, form: "stairs", climb: { toward: "w", levels: 1 } }} mood={{ buildingType: "cave", roomName: "Sloping passage down to Den", biome: "desert" }} assets={[way("a", 0, 1, "w"), way("b", 13, 1, "e")]} floor="rock" wall="#555" fullWalls />
        <Label at={[7, 0.1, 4.5]} text="sloping passage (desert)" />
      </group>
      <group position={[4, 0, 10]}>
        <CaveMound mask={mouth} exits={[{ x: 0, y: 4, side: "w" }]} w={10} h={8} biome="volcanic" tier="full" seed={10 * 31 + 8} />
        <group position={[0, 0, 4.5]} rotation={[0, Math.PI / 2, 0]}><RockArch biome="volcanic" tier="full" seed={4} dark /></group>
        <Label at={[5, 0.1, 9.5]} text="cave mouth from outside (volcanic)" />
      </group>
    </>
  );
}

// Water worlds (2026-10-30): a place on the sea (round towers on their gantries, catwalks between, the sea round them, a swimmer and a
// treader off the decking, the water craft), and beside it a place under the sea (domes, kelp, bubbles, fish). `?section=water`
function Water() {
  const boxes = { a: { x: 0, y: 0, width: 7, height: 7 }, b: { x: 14, y: 2, width: 6, height: 6 }, c: { x: 4, y: 14, width: 8, height: 8 } };
  const deck = useMemo(() => deckSquares({ boxes }, [{ x: 24, y: 10 }]), []);
  const swim = useMemo(() => ({ current: motion({ posture: 3 }) }), []);
  const ground = { x: -6, y: -6, w: 34, h: 34 };
  return (
    <>
      <group position={[-30, 0, -10]}>
        <Sea at={[11, SEA_Y, 11]} size={70} lite={false} />
        <Decks deck={deck} boxes={Object.values(boxes)} lite={false} />
        {Object.values(boxes).map((b, i) => (
          <group key={i} position={[b.x, 0, b.y]}><RoomBlock w={b.width} d={b.height} height={3.4 * (2 + i)} radii={shapeRadii("round", b.width, b.height)} wall="#e4e8ec" roof="#9aa6b2" parapet={false} band={false} /></group>
        ))}
        <FishSchools ground={ground} depth={SEA_Y - 0.45} count={3} lite={false} />
        {/* a swimmer going along, and one treading water */}
        <Walker at={[9, SWIM_Y, 11]} motionRef={swim} />
        <group position={[11, SWIM_Y, 9]}><MotionContext.Provider value={swim}><Figure kind="humanoid" ring={SIDE_COLORS.neutral} name="Treader" role="settler" species="Human" /></MotionContext.Provider></group>
        {["bongo", "aquadon", "hydro"].map((look, i) => (
          <group key={look} position={[22 + i * 3, SEA_Y - 0.1, 13]}><SpeederModel model={look === "hydro" ? "Speederbike" : "Landspeeder"} look={look} name={look} /></group>
        ))}
      </group>
      <group position={[18, 0, -10]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[11, 0.01, 11]}><planeGeometry args={[60, 60]} /><meshLambertMaterial color="#8fc0b4" /></mesh>
        <UnderSea boxes={Object.values(boxes)} ground={ground} lite={false} />
        {Object.values(boxes).map((b, i) => (
          <group key={i} position={[b.x, 0, b.y]}><RoomBlock w={b.width} d={b.height} height={3.4} radii={shapeRadii("round", b.width, b.height)} wall="#c9b48a" roof="#8a7a5a" parapet={false} band={false} /></group>
        ))}
        <FishSchools ground={ground} depth={2.6} count={5} lite={false} />
      </group>
    </>
  );
}
// A figure going round a small ring with its motion (for the swimmer)
function Walker({ at, motionRef }: { at: [number, number, number]; motionRef: { current: Motion } }) {
  const g = useRef<THREE.Group>(null);
  useFrame((state) => {
    const t = state.clock.elapsedTime * 0.35;
    if (!g.current) return;
    g.current.position.set(at[0] + Math.cos(t) * 2.5, at[1], at[2] + Math.sin(t) * 2.5);
    g.current.rotation.y = -t;
  });
  return <group ref={g}><MotionContext.Provider value={motionRef}><Figure kind="humanoid" ring={SIDE_COLORS.neutral} name="Swimmer" role="settler" species="Human" /></MotionContext.Provider></group>;
}

function Rounds() {
  return (
    <>
      {ROUNDS.map(([shape, w, h, type, name], i) => {
        const room = { id: `gallery-round-${i}`, kind: "room", name, parentId: null, type, description: "", tags: [], position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], layout: { x: 0, y: 0, width: w, height: h, assets: [], shape: shape as "round" | "oval" } } as unknown as Area;
        furnishRoom(room, createRandom(7 + i), type);
        const l = room.layout!;
        return (
          <group key={room.id} position={[(i % 3) * 13 - 13, 0, Math.floor(i / 3) * 13]}>
            <RoomShell width={w} height={h} assets={l.assets} floor={floorOf(type)} wall="#b9ad96" style={styleOf("desert", type)} corners={shapeRadii(l.shape!, w, h)} mood={{ buildingType: type, roomName: name, biome: "desert" }} />
            <Label at={[w / 2, 0.1, h + 1]} text={`${shape}: ${name} (${w}x${h})`} />
          </group>
        );
      })}
    </>
  );
}

// `packs` (2026-10-19) shows what the downloaded kits do for a place: the same pieces in every palette of shared/art/tones.json
// (the top row is the kits as made), then a room for each style the planner furnishes from a kit, with the kit's walls.
const PACK_PIECES: [string, string][] = [
  ["/assets/kenney-station/bed-single.glb", "bed"],
  ["/assets/kenney-station/chair-armrest-headrest.glb", "chair"],
  ["/assets/kenney-station/table-large.glb", "table"],
  ["/assets/kenney-station/container-tall.glb", "locker"],
  ["/assets/kenney-station/wall-window.glb", "wall"],
  ["/assets/kenney-space/desk_computer.glb", "console"],
  ["/assets/kenney-space/machine_generator.glb", "generator"],
  ["/assets/kenney-space/barrels.glb", "barrels"],
  ["/assets/kenney-space/rock_crystalsLargeA.glb", "crystals"],
];
const PACK_ROOMS: [string, string, string][] = [
  ["palace", "Guest rooms", "desert"], ["residences", "Servants' quarters", "desert"], ["workshop", "Workfloor", "urban"], ["garrison", "Barracks", "temperate"],
  ["medcenter", "Ward", "urban"], ["starship", "Command bridge", "barren"], ["hideout", "Den", "volcanic"], ["armsmith", "Sales floor", "desert"],
];
function PackRooms() {
  return (
    <>
      {PACK_ROOMS.map(([type, name, biome], i) => {
        const room = { id: `gallery-pack-${i}`, kind: "room", name, parentId: null, type: name, description: "", tags: [], position: { x: 0, y: 0, z: 0 }, danger: 0, occupants: [], ships: [], loot: [], layout: { x: 0, y: 0, width: 8, height: 6, assets: [] } } as unknown as Area;
        furnishRoom(room, createRandom(11 + i), type);
        return (
          <group key={room.id} position={[(i % 4) * 10 - 15, 0, 9 + Math.floor(i / 4) * 9]}>
            <RoomShell width={8} height={6} assets={room.layout!.assets} floor={floorOf(type)} wall="#b9ad96" style={styleOf(biome, type)} mood={{ buildingType: type, roomName: name, biome }} />
            <Label at={[4, 0.1, 7.2]} text={`${type}: ${name} (${packOf(name, type) ?? "no kit"})`} />
          </group>
        );
      })}
    </>
  );
}

function PackRow({ tone, z }: { tone?: Tone; z: number }) {
  const got = useModels(PACK_PIECES.map(([url]) => url), "base", tone);
  return (
    <group position={[0, 0, z]}>
      {PACK_PIECES.map(([url, name], i) => (
        <group key={url} position={[i * 2 - 8, 0, 0]}>
          {got[url] && <mesh geometry={got[url]!} scale={url.includes("wall") ? [1.4, 1.4, 1.4] : 1.8} castShadow><meshLambertMaterial vertexColors /></mesh>}
          {!tone && <Label at={[0, 0.02, 1.2]} text={name} />}
        </group>
      ))}
      <Label at={[-10.5, 0.4, 0]} text={tone?.id ?? "as made"} />
    </group>
  );
}

// The models built from pieces of the kits (tools/kitbash.mjs), as made and in three palettes
const KIT_NAMES = Object.keys(KIT_MODELS);
function KitRow({ tone, z }: { tone?: Tone; z: number }) {
  const urls = KIT_NAMES.map((n) => kitUrl(n));
  const got = useModels(urls, "base", tone);
  return (
    <group position={[0, 0, z]}>
      {KIT_NAMES.map((n, i) => (
        <group key={n} position={[(i % 12) * 1.5 - 8, 0, Math.floor(i / 12) * 2]}>
          {got[kitUrl(n)] && <mesh geometry={got[kitUrl(n)]!} castShadow><meshLambertMaterial vertexColors /></mesh>}
          {!tone && <Label at={[0, 0.02, 0.8]} text={n} />}
        </group>
      ))}
      <Label at={[-10, 0.4, 0]} text={tone?.id ?? "as made"} />
    </group>
  );
}

// `walk` (2026-10-19): people and a droid pacing to and fro, their legs and arms swinging by their own speed (interiors/limbs.ts)
function Pacer({ z, speed, children }: { z: number; speed: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!g.current) return;
    // A triangle wave: out, a pause at each end, and back
    const t = (clock.getElapsedTime() * speed) % 8;
    const x = t < 3 ? -4.5 + t * 3 : t < 4 ? 4.5 : t < 7 ? 4.5 - (t - 4) * 3 : -4.5;
    g.current.position.set(x, 0, z);
    g.current.rotation.y = t < 3 ? Math.PI / 2 : t < 4 ? Math.PI / 2 : t < 7 ? -Math.PI / 2 : -Math.PI / 2;
  });
  return <group ref={g}>{children}</group>;
}
// `gear` (2026-10-19): what people hold, wear and carry, baked into their figures (interiors/gear.ts): NPCs by their outfit and work, and the
// player's by what the character has chosen (?loadout=heavy|light|medic|cyber)
const LOADOUTS: Record<string, { equipment: string[]; armor: { weapons: string[]; body: string | null; shield: string | null } }> = {
  heavy: { equipment: ["Vibroblade", "Battle armor", "Heavy physical shield", "Medpac"], armor: { weapons: ["Vibroblade"], body: "Battle armor", shield: "Heavy physical shield" } },
  light: { equipment: ["Blaster rifle", "Combat suit", "Mechanic's kit", "Bandolier"], armor: { weapons: ["Blaster rifle"], body: "Combat suit", shield: null } },
  medic: { equipment: ["Blaster pistol", "Composite armor", "Medpac", "Traumakit", "Tinker's implements"], armor: { weapons: ["Blaster pistol"], body: "Composite armor", shield: null } },
  cyber: { equipment: ["Vibroaxe", "Arm prosthesis", "Leg prosthesis", "Medium shield generator"], armor: { weapons: ["Vibroaxe"], body: null, shield: "Medium shield generator" } },
  // The item models worn: a saber, a holster, a pack, a buckle, a pauldron, a wristpad (the `worn` section puts it on every species)
  worn: { equipment: ["Lightsaber", "Holster", "Backpack", "Power belt", "Wristpad", "Ammo Pouch", "Pauldron of Retribution"], armor: { weapons: ["Lightsaber"], body: null, shield: null } },
  hunter: { equipment: ["Bowcaster", "Quiver", "Smugglepack", "Stealth field generator", "Light physical shield"], armor: { weapons: ["Bowcaster"], body: "Combat suit", shield: "Light physical shield" } },
};
function Gear({ loadout }: { loadout: string }) {
  useEffect(() => {
    const l = LOADOUTS[loadout] ?? LOADOUTS.heavy;
    usePartyLook.getState().set({ species: "Human", name: "Mira", force: false, gear: gearOf({ ...l, abilityScores: {} }) });
    return () => usePartyLook.getState().set({ gear: undefined });
  }, [loadout]);
  const npcs: [string, string, string][] = [["Navy Trooper", "trooper", "Human"], ["Gamorrean Guard", "guard", "Gamorrean"], ["Mechanic Pell", "mechanic", "Human"], ["Medic Senn", "medic", "Twi'lek"], ["Scout Kel", "scout", "Human"], ["Death Trooper", "trooper", "Human"], ["Trandoshan Hunter", "hunter", "Trandoshan"]];
  return (
    <Rows items={[["player", "Mira (player)", "Human"], ...npcs]} per={8} gap={1.5} name={([, n]) => n} draw={([kind, name, species]) => <Figure kind={kind === "player" ? "player" : "humanoid"} ring={SIDE_COLORS.neutral} name={name} role={kind} species={species} />} />
  );
}

// `worn` (2026-10-20): one loadout on a figure of each species, to see where the hips, back, belt, shoulder and wrist land on every body
// (interiors/anchors.ts): bulk, a hunched torso (Abyssin, Anx, Baragwin), wings (Diathim, Geonosian, Rishii, Toydarian), a long neck (Kaminoan...). ?loadout=worn|hunter|heavy|light
const WORN_SPECIES = ["Human", "Wookiee", "Jawa", "Abyssin", "Anx", "Baragwin", "Diathim", "Geonosian", "Rishii", "Toydarian", "Kaminoan", "Quermian", "Tiss'shar", "Xexto", "Barabel", "Bothan", "Twi'lek", "Gamorrean", "Rodian", "Zabrak", "Mon Calamari", "Bith", "Ewok", "Trandoshan"];
function Worn({ loadout }: { loadout: string }) {
  const l = LOADOUTS[loadout] ?? LOADOUTS.worn;
  const gear = useMemo(() => gearOf({ ...l, abilityScores: {} }), [loadout]);
  return <Rows items={WORN_SPECIES} per={8} gap={1.5} name={(s) => s} draw={(s) => <Figure kind="humanoid" ring={SIDE_COLORS.neutral} name={`Kel ${s}`} role="patron" species={s} gear={gear} />} />;
}

// `hands` (2026-10-20): what people hold: a band with an instrument each (picked by name), and Force users with a saber of their own colour
const HANDS: [string, string, string, string][] = [
  ["humanoid", "Figrin", "musician", "Bith"], ["humanoid", "Doikk", "musician", "Human"], ["humanoid", "Tech", "musician", "Twi'lek"], ["humanoid", "Nalan", "musician", "Rodian"],
  ["humanoid", "Ickabel", "musician", "Human"], ["humanoid", "Tedn", "musician", "Zabrak"], ["humanoid", "Lirin", "musician", "Bith"], ["humanoid", "Sari", "musician", "Human"],
  ["force", "Jedi Knight Aro", "jedi", "Human"], ["force", "Jedi Padawan Vee", "jedi", "Twi'lek"], ["force", "Sith Lord Karn", "sith", "Zabrak"], ["force", "Inquisitor Seven", "inquisitor", "Human"],
  ["humanoid", "Navy Trooper", "trooper", "Human"], ["humanoid", "Mechanic Pell", "mechanic", "Human"], ["humanoid", "Medic Senn", "medic", "Twi'lek"], ["humanoid", "Gamorrean Guard", "guard", "Gamorrean"],
];
// `guns` (2026-11-05; every design since 2026-12-07): the weapons of the weapon kit (tools/blender/build-weapons.py) held by people, a weapon of the books
// for each design, then the scopes on a rifle's rail; `?only=ion,vibro` shows those whose names hold one of the words
const GUNS: [string, number][] = [
  ...Object.entries(DESIGN_OF).filter(([, design], i, all) => all.findIndex(([, d]) => d === design) === i).map(([name]) => [name[0].toUpperCase() + name.slice(1), 0] as [string, number]),
  ["Blaster rifle", 2], ["Blaster rifle", 3], ["Blaster rifle", 4], ["Blaster rifle", 6],
];
function Guns({ only }: { only?: string | null }) {
  const words = only?.toLowerCase().split(",").filter(Boolean);
  return (
    <Rows
      items={words ? GUNS.filter(([n]) => words.some((w) => n.toLowerCase().includes(w))) : GUNS}
      per={8}
      gap={0.6}
      name={([n, z]) => (z ? `${n} ${z}x` : n)}
      draw={([n, z]) => {
        const gear = { ...gearOf({ equipment: [n], armor: { weapons: [n], body: null, shield: null }, abilityScores: {} }), ...(z ? { optic: z } : {}) };
        return <Figure kind="humanoid" ring={SIDE_COLORS.neutral} name={`Kel ${n} ${z}`} role="patron" species="Human" gear={gear} />;
      }}
    />
  );
}

// `?section=mods`: weapons with modifications fitted, each of its own rarity
const MODDED: [string, string[]][] = [
  ["Blaster rifle", ["Keen Core", "Amplifying Barrel (Basic)", "Targeting Rangefinder (Fighting)", "Precision Chamber Mk I"]], ["Blaster pistol", ["Ion Amplifying Core", "Bayonet"]],
  ["Heavy repeater", ["Rapid Core", "Expanded Magazine", "Recoil Dampener", "Targeting Amplifier (Fighting)"]], ["Sniper rifle", ["Silencer", "Collapsible Stock", "Piercing Core"]],
  ["Vibroblade", ["Keen Oscillator", "Defensive Guard", "Contoured Grip (Basic)"]], ["Vibroaxe", ["Heavy Oscillator", "Serrated Edge Mk I"]], ["Vibropike", ["Shocking Oscillator", "Guard Amplifier (Novice)"]],
  ["Lightsaber", ["Biting Crystal (Adept)", "Heavy Cell", "Comfortable Handle", "Keen Beam"]], ["Doublesaber", ["Bright Crystal (Adept)", "Light Cell"]],
];
const RARITIES = ["Standard", "Premium", "Prototype", "Advanced", "Legendary", "Artifact"];
function Mods({ only }: { only?: string | null }) {
  const list = MODDED.filter(([n]) => !only || n.toLowerCase().includes(only.toLowerCase()));
  return (
    <Rows items={list} per={3} gap={1.3} name={([n]) => n} draw={([n, mods]) => {
      const want = wantOfItem(gearOf({ equipment: [n], armor: { weapons: [n], body: null, shield: null }, abilityScores: {} }).weapons[0], { mods: mods.map((name, i) => ({ name, rarity: RARITIES[(i + n.length) % 6] })) });
      return want ? <group position={[0, 0.6, 0]} rotation={[0, 1.2, 0]}><WantModel want={want} size={1.1} /></group> : <group />;
    }} />
  );
}

function Hands() {
  return <Rows items={HANDS} per={8} gap={1.5} name={([, n]) => n} draw={([kind, name, role, species]) => <Figure kind={kind} ring={SIDE_COLORS.neutral} name={name} role={role} species={species} />} />;
}

// `items` (2026-10-20): every model of the item catalogue by pack, each enlarged to about half a square so that the small ones can be seen;
// ?pack=sw5e-sabers shows one pack, and the label says the model and the scale it is shown at
function Items({ pack }: { pack: string | null }) {
  const packs = [...new Set(Object.values(ITEM_MODELS).map((m) => m.pack))].filter((p) => !pack || p === pack);
  let row = 0;
  return (
    <>
      {packs.map((p) => {
        const names = Object.keys(ITEM_MODELS).filter((n) => ITEM_MODELS[n].pack === p).sort();
        const z = row * 1.1;
        row += Math.ceil(names.length / 12) + 1.4;
        return (
          <group key={p} position={[0, 0, z]}>
            <Label at={[-7.2, 0.4, -0.2]} text={p} />
            <Rows items={names} per={12} gap={1.1} name={(n) => n.replace(/^(droid|mod|saber|blade|grenade|mine)-/, "$1·")} draw={(n) => <ItemModel model={n} scale={lookScale(n)} />} />
          </group>
        );
      })}
    </>
  );
}

// `moves` (2026-10-30): how people move and fight, a row for each thing held (nothing, a pistol, a rifle, a saber, a vibroblade, a pike)
// and a column for each thing done (standing, walking, running, crouched, prone, jumping, ready, firing or striking, a parry), then a row of
// a Jedi for each lightsaber style striking in turn. `?act=fire` (or another column) shows only that column, larger.
const MOVE_COLUMNS = ["stand", "walk", "run", "crouch", "prone", "jump", "ready", "attack", "block", "tread", "swim"] as const;
type MoveColumn = (typeof MOVE_COLUMNS)[number];
const MOVE_ROWS: { name: string; role: string; kind: string; species: string; wield?: "pistol" | "rifle" | "saber" | "vibro" | "pike" | "" }[] = [
  { name: "Tam", role: "settler", kind: "humanoid", species: "Human", wield: "" },
  { name: "Imperial officer", role: "officer", kind: "officer", species: "Human", wield: "pistol" },
  { name: "Stormtrooper", role: "trooper", kind: "trooper", species: "Human", wield: "rifle" },
  { name: "Jedi Knight", role: "jedi", kind: "force", species: "Human", wield: "saber" },
  { name: "Gang thug", role: "thug", kind: "humanoid", species: "Rodian", wield: "vibro" },
  { name: "Royal guard", role: "guard", kind: "humanoid", species: "Human", wield: "pike" },
];
function Acting({ act, speed = 0, style, index, children }: { act: MoveColumn | "forms"; speed?: number; style?: SaberStyle; index: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const m = useRef<Motion>(motion({ style }));
  const base = useRef<THREE.Vector3 | null>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() + index * 0.37;
    const mo = m.current;
    const now = nowSeconds();
    mo.posture = act === "crouch" ? 1 : act === "prone" ? 2 : act === "tread" || act === "swim" ? 3 : 0;
    mo.ready = act === "ready" || act === "attack" || act === "block" || act === "forms" || act === "prone";
    mo.blocking = act === "block";
    mo.pitch = act === "ready" ? Math.sin(t * 0.8) * 0.3 : 0;
    mo.air = act === "jump" && t % 1.6 < 0.7;
    if ((act === "attack" || act === "forms") && now - Math.max(mo.firedAt, mo.swingAt) > (act === "forms" ? 1.1 : 0.9)) {
      mo.firedAt = now;
      beginSwing(mo, now);
      mo.kick = 0.5;
    }
    if (!g.current) return;
    base.current ??= g.current.position.clone();
    // walking and running go up and down the column; jumping goes up
    const k = speed ? Math.sin(t * speed * 0.5) : 0;
    g.current.position.set(base.current.x, base.current.y + (mo.air ? Math.sin(((t % 1.6) / 0.7) * Math.PI) * 0.45 : 0), base.current.z + k * 1.6);
    g.current.rotation.y = speed ? (Math.cos(t * speed * 0.5) >= 0 ? 0 : Math.PI) : 0;
  });
  return <group ref={g}><MotionContext.Provider value={m}>{children}</MotionContext.Provider></group>;
}
// `casts` (2026-12-11): a figure for each gesture of a power (skeleton.ts CastKind), the first the plain cast, each casting again and again; `?u=0.3` holds every one that many
// seconds into its cast (a look at one pose: the wind-up is 0.6 s, the follow-through fades after it); `&cam=0,1.3,5.5&look=0,1,0` brings the camera in
const CASTS: (CastKind | undefined)[] = [undefined, "push", "pull", "lightning", "choke", "heal", "shield", "tech"];
function Casting({ kind, hold, children }: { kind?: CastKind; hold?: number; children: ReactNode }) {
  const m = useRef<Motion>(motion({}));
  useFrame(() => {
    const mo = m.current;
    const now = nowSeconds();
    if (hold !== undefined) mo.actAt = now - hold;
    else if (now - (mo.actAt ?? -99) > 2.2) mo.actAt = now;
    mo.act = "cast";
    mo.actFor = 0.6;
    mo.cast = kind;
  });
  return <MotionContext.Provider value={m}>{children}</MotionContext.Provider>;
}
function Casts({ hold }: { hold?: number }) {
  return (
    <>
      {CASTS.map((k, i) => (
        <group key={k ?? "plain"} position={[(i - (CASTS.length - 1) / 2) * 1.5, 0, 0]}>
          <Casting kind={k} hold={hold}>
            <Figure kind="force" ring={SIDE_COLORS.neutral} name="Adept" role="jedi" species="Human" wield="" />
          </Casting>
          <Label at={[0, 0.05, 1.2]} text={k ?? "plain"} />
        </group>
      ))}
    </>
  );
}
// `falls` (2026-12-12): going down (onto the back, onto the front: skeleton.ts Motion.down), lying, and getting up again, over and over; thrown backwards and pulled
// forwards by a power (Motion.flung); struck from the side and shoved hard, which fall as they were pushed (interiors/falls.ts); held by one (Motion.pinned); and a beast and a droid, which go over whole. `?u=1.2` holds each that many seconds into it (a
// look at one moment: lying is from DOWN.buckle + DOWN.fall, about 0.85 s)
type Fall = { label: string; down?: "back" | "front"; push?: { x: number; z: number }; flung?: boolean; pinned?: boolean; tipped?: [number, number]; figure?: "beast" | "droid" };
const FALLS: Fall[] = [{ label: "down, back", down: "back" }, { label: "down, front", down: "front" }, { label: "struck left", down: "back", push: { x: 2, z: 0 } }, { label: "hard shove", down: "back", push: { x: -0.8, z: -3.5 } }, { label: "flung back", flung: true }, { label: "pulled on", flung: false }, { label: "held", pinned: true }, { label: "tipped on", tipped: [0.45, 0] }, { label: "tipped back", tipped: [-0.45, 0] }, { label: "tipped left", tipped: [0, 0.45] }, { label: "beast down", down: "back", figure: "beast" }, { label: "droid down", down: "back", figure: "droid" }];
function Falling({ fall, hold, children }: { fall: Fall; hold?: number; children: ReactNode }) {
  const m = useRef<Motion>(motion({ ready: true, track: tracker() }));
  const start = useRef(nowSeconds());
  // (for scripts: where each figure's hand, head, hips and feet are: window.__falls[label].track)
  useEffect(() => { ((window as unknown as { __falls?: Record<string, Motion> }).__falls ??= {})[fall.label] = m.current; }, [fall.label]);
  useFrame(() => {
    const mo = m.current;
    const now = nowSeconds();
    // (a cycle of 5 s: down for 3 s, then up; a throw every 2.5 s)
    const into = hold ?? (now - start.current) % (fall.flung === undefined ? 5 : 2.5);
    if (fall.down) mo.down = { at: now - into, how: mo.down && hold === undefined && Math.abs(mo.down.at - (now - into)) < 0.1 ? mo.down.how : fall.down, push: fall.push, ...(hold === undefined ? { until: now - into + 3 } : {}) };
    if (fall.flung !== undefined) mo.flung = { at: now - into, for: 0.6, back: fall.flung };
    mo.pinned = !!fall.pinned;
    if (fall.tipped) { const k = hold === undefined ? Math.max(0, Math.sin(into * 2.5)) : 1; mo.tipped = { f: fall.tipped[0] * k, s: fall.tipped[1] * k }; }
  });
  return <MotionContext.Provider value={m}>{children}</MotionContext.Provider>;
}
// `fists` (2026-12-28): the five ways of fighting bare-handed (saberplay.ts fistsOf), each going through its combos. `?style=teraskasi` one style, every move of it side by
// side, `&u=0.55` held that far through (the blow lands at about half way)
const FIST_SPECIES: Record<Fists, string> = { brawl: "Human", teraskasi: "Human", echani: "Human", wrruushi: "Wookiee", stava: "Noghri" };
function Boxer({ fists, moves, hold, name }: { fists: Fists; moves: Move[]; hold?: number; name: string }) {
  const m = useRef<Motion>(motion({ ready: true, fists }));
  const at = useRef({ i: -1, next: 0 });
  useFrame(() => {
    const now = nowSeconds(), a = at.current;
    const style = fistStyle(fists);
    if (hold !== undefined) { m.current.play = { move: moves[0], at: now - hold * moveSeconds(style, moves[0]) }; return; }
    if (now < a.next) return;
    const prev = a.i >= 0 && a.i % moves.length < moves.length - 1 ? m.current.play : undefined;
    a.i++;
    const move = moves[a.i % moves.length];
    m.current.play = { move, at: now, ...(prev ? { prev: { move: prev.move, at: prev.at } } : {}) };
    a.next = now + moveSeconds(style, move) + (a.i % moves.length === moves.length - 1 ? 0.8 : 0);
  });
  return <MotionContext.Provider value={m}><Figure kind="person" ring={SIDE_COLORS.neutral} name={name} role="settler" species={FIST_SPECIES[fists]} unarmed /></MotionContext.Provider>;
}
function FistStyles({ style, hold }: { style?: string; hold?: number }) {
  const one = FIST_STYLES.find((f) => f === style);
  const items: { fists: Fists; moves: Move[]; label: string }[] = one
    ? [...new Map(fistStyle(one).combos.flat().map((mv, i) => [`${mv.name}${mv.keys[0][1].armL?.[0]}`, mv])).values()].map((mv) => ({ fists: one, moves: [mv], label: mv.name }))
    : FIST_STYLES.map((f) => ({ fists: f, moves: fistStyle(f).combos.flat(), label: FISTS_NAME[f] }));
  return <>{items.map((it, i) => <group key={it.label + i} position={[(i - (items.length - 1) / 2) * 1.7, 0, 0]} rotation={[0, one ? 0.9 : 0.5, 0]}><Boxer fists={it.fists} moves={it.moves} hold={hold} name={["Dax", "Mara Vos", "Tessa Rho", "Kel Orn", "Tam"][i % 5]} /><group rotation={[0, one ? -0.9 : -0.5, 0]}><Label at={[0, 0.05, 0.9]} text={it.label} /></group></group>)}</>;
}
// `draw` (2026-12-28): weapons taken from the belt and put back, sabers lit and let out, over and over (interiors/skeleton.ts Motion.drawn); the back row held at stages
type Wielded = ComponentProps<typeof Figure>["wield"];
const DRAWN: { name: string; wield: Exclude<Wielded, undefined>; kit?: SaberKit }[] = [
  { name: "Pistol", wield: "pistol" }, { name: "Saber", wield: "saber" }, { name: "Crossguard", wield: "saber", kit: "crossguard" }, { name: "Double", wield: "saber2", kit: "staff" },
  { name: "Two sabers", wield: "saber", kit: "dual" }, { name: "Vibroblade", wield: "vibro" }, { name: "Rifle", wield: "rifle" },
];
function Drawer({ at, wield, kit, name }: { at: number; wield: Exclude<Wielded, undefined>; kit?: SaberKit; name: string }) {
  const m = useRef<Motion>(motion({ drawn: false }));
  const t0 = useRef(0);
  useFrame(() => {
    const now = nowSeconds();
    t0.current ||= now;
    const on = (now - t0.current + at) % 4 < 2;
    m.current.drawn = m.current.ready = on;
  });
  return <MotionContext.Provider value={m}><Figure kind={wield.startsWith("saber") ? "force" : "person"} ring={SIDE_COLORS.neutral} name={name} role={wield.startsWith("saber") ? "jedi" : "smuggler"} species="Human" wield={wield} kit={kit} /></MotionContext.Provider>;
}
function Draws() {
  return <>{DRAWN.map((d, i) => <group key={d.name} position={[(i - 3) * 1.4, 0, 0]}><Drawer at={0} {...d} /><Label at={[0, 0.05, 0.9]} text={d.name} /></group>)}</>;
}
// `over` (2026-12-28): a crate vaulted, an edge leapt at, hung from and climbed over, and a roll out of a drop, over and over; behind them the vault and the edge held at
// stages of the way (interiors/limbs.ts overPose, transit.ts edgeAt)
function Overer({ how, hold }: { how: "vault" | "edge" | "roll"; hold?: number }) {
  const g = useRef<THREE.Group>(null);
  const m = useRef<Motion>(motion());
  const top = 2.3;
  useFrame(() => {
    if (!g.current) return;
    const now = nowSeconds(), mo = m.current;
    const u = hold ?? (now % 3.2) / (how === "vault" ? 0.6 : how === "edge" ? 2.2 : 0.4);
    if (how === "vault") {
      const v = Math.min(1, u);
      g.current.position.set(0, vaultHeight(v), -1.1 + 2.2 * v);
      mo.over = u < 1 ? { how, u } : undefined;
    } else if (how === "edge") {
      const p = transitAt("leap", true, { wall: [0, 0], out: [0, -1], pad: [0, -0.5], roof: [0, 0.5], top }, [0, -1.2], Math.min(1, u));
      g.current.position.set(p.x, p.y, p.z);
      mo.over = p.edge === undefined || u >= 1 ? undefined : { how, u: p.edge };
    } else {
      const fall = Math.min(1, u);
      g.current.position.set(0, 2.3 * (1 - fall * fall), -1 + fall + Math.max(0, Math.min(1.6, (now % 3.2 - 0.4) * 1.6)));
      mo.air = fall < 1;
      if (fall >= 1 && now - (mo.rolledAt ?? -99) > 2.6) mo.rolledAt = now;
    }
  });
  return (
    <>
      {how === "vault" && <mesh position={[0, 0.32, 0]} castShadow receiveShadow><boxGeometry args={[1, 0.64, 0.8]} /><meshLambertMaterial color="#8b7355" /></mesh>}
      {how === "edge" && <mesh position={[0, top / 2, 0.6]} castShadow receiveShadow><boxGeometry args={[1.2, top, 1.2]} /><meshLambertMaterial color="#8b8f96" /></mesh>}
      <group ref={g}><MotionContext.Provider value={m}><Figure kind="person" ring={SIDE_COLORS.neutral} name="Dax" role="smuggler" species="Human" unarmed /></MotionContext.Provider></group>
    </>
  );
}
function Overs() {
  const row = (how: "vault" | "edge", us: number[], z: number) => us.map((u, i) => <group key={how + u} position={[(i - (us.length - 1) / 2) * 1.9, 0, z]} rotation={[0, Math.PI / 2 - 0.35, 0]}><Overer how={how} hold={u} /><group rotation={[0, 0.35 - Math.PI / 2, 0]}><Label at={[0, 0.05, 1.3]} text={`${how} ${u}`} /></group></group>);
  return <>
    {(["vault", "edge", "roll"] as const).map((how, i) => <group key={how} position={[(i - 1) * 3.4, 0, 3]} rotation={[0, Math.PI / 2 - 0.35, 0]}><Overer how={how} /></group>)}
    {row("vault", [0.05, 0.25, 0.45, 0.65, 0.85, 0.99], -1)}
    {row("edge", [0.3, 0.45, 0.6, 0.72, 0.82, 0.92, 0.99], -5)}
  </>;
}
// `feet` (2026-12-27, the user's movement labs): people walking, jogging and running in lanes at the map's own speeds, one going sideways and one backwards (each
// facing its mark), one crouched, one up and down a flight of stairs, one who stands and turns on the spot, and two who stand and talk, a third passing them: the
// feet stay where they are put down (interiors/limbs.ts footwork) and people look at each other (lookStep). `?only=stairs` one alone, close: cam=0,1,4&look=0,0.6,0
const LANES: { label: string; speed: number; angle?: number; crouch?: boolean; stairs?: boolean; turn?: boolean; name: string; role: string; hold?: "rifle" }[] = [
  { label: "walk 1", speed: 1, name: "Dax", role: "patron" }, { label: "walk 1.75", speed: 1.75, name: "Tessa Rho", role: "settler" }, { label: "jog 3.5", speed: 3.5, name: "Kel Orn", role: "smuggler" },
  { label: "run 7", speed: 7, name: "Mara Vos", role: "settler" }, { label: "sideways 2", speed: 2, angle: Math.PI / 2, name: "Stormtrooper", role: "trooper", hold: "rifle" },
  { label: "backwards 2", speed: 2, angle: Math.PI, name: "Brek Tal", role: "settler" }, { label: "crouched 1.5", speed: 1.5, crouch: true, name: "Ila Venn", role: "settler" },
  { label: "stairs 1.5", speed: 1.5, stairs: true, name: "Dax Vos", role: "patron" }, { label: "turning", speed: 0, turn: true, name: "Tam", role: "settler" },
];
const FLIGHT = { from: -2, steps: 9, run: 1 / 3, rise: 0.19 };
const flightAt = (x: number, stepped: boolean) => {
  const u = Math.max(0, Math.min(FLIGHT.steps, (x - FLIGHT.from) / FLIGHT.run));
  return (stepped ? Math.min(FLIGHT.steps, u > 0 && u < FLIGHT.steps ? Math.floor(u) + 1 : u) : u) * FLIGHT.rise;
};
function Lane({ lane, z }: { lane: (typeof LANES)[number]; z: number }) {
  const g = useRef<THREE.Group>(null);
  const m = useRef<Motion>(motion({ ready: !!lane.hold, posture: lane.crouch ? 1 : 0 }));
  const at = useRef({ x: -4.5, way: 1, yaw: Math.PI / 2, t: 0 });
  useFrame((_, delta) => {
    if (!g.current) return;
    const a = at.current, dt = Math.min(delta, 0.1);
    a.t += dt;
    if (lane.turn) a.yaw = Math.sin(a.t * 0.5) * 2.6;
    else {
      a.x += a.way * lane.speed * dt;
      if (Math.abs(a.x) > 4.5) { a.x = 4.5 * Math.sign(a.x); a.way = -a.way; }
      const want = a.way * (Math.PI / 2) - (lane.angle ?? 0) * (lane.angle === Math.PI / 2 ? a.way : 1);
      a.yaw += Math.atan2(Math.sin(want - a.yaw), Math.cos(want - a.yaw)) * Math.min(1, dt * 8);
    }
    g.current.position.set(lane.turn ? 0 : a.x, lane.stairs ? flightAt(a.x, false) : 0, z);
    g.current.rotation.y = a.yaw;
  });
  const ground = useRef<GroundAt | null>(lane.stairs ? (x, _z, stepped) => flightAt(x, stepped) : null);
  return (
    <GroundContext.Provider value={ground}>
      <group ref={g}><MotionContext.Provider value={m}><Figure kind={lane.role === "trooper" ? "trooper" : "person"} ring={SIDE_COLORS.neutral} name={lane.name} role={lane.role} species="Human" wield={lane.hold} /></MotionContext.Provider></group>
      {lane.stairs && Array.from({ length: FLIGHT.steps }, (_, i) => (
        <mesh key={i} position={[FLIGHT.from + (i + 0.5) * FLIGHT.run, ((i + 1) * FLIGHT.rise) / 2, z]} receiveShadow><boxGeometry args={[FLIGHT.run, (i + 1) * FLIGHT.rise, 0.9]} /><meshLambertMaterial color={i % 2 ? "#8b8f96" : "#9aa0a8"} /></mesh>
      ))}
      {lane.stairs && <mesh position={[3, (FLIGHT.steps * FLIGHT.rise) / 2, z]} receiveShadow><boxGeometry args={[4, FLIGHT.steps * FLIGHT.rise, 0.9]} /><meshLambertMaterial color="#8b8f96" /></mesh>}
      <Label at={[-5.6, 0.05, z]} text={lane.label} />
    </GroundContext.Provider>
  );
}
function Feet({ only }: { only?: string }) {
  const lanes = LANES.filter((l) => !only || l.label.startsWith(only));
  return (
    <>
      {lanes.map((l, i) => <Lane key={l.label} lane={l} z={only ? 0 : -i * 1.6} />)}
      {(!only || only === "talk") && [["Mira", "smuggler", -0.65, 1], ["Vex", "patron", 0.65, -1]].map(([name, role, x, way]) => (
        <group key={String(name)} position={[Number(x), 0, only ? 0 : 1.8]} rotation={[0, (Number(way) * Math.PI) / 2, 0]}><Figure kind="person" ring={SIDE_COLORS.neutral} name={String(name)} role={String(role)} species="Human" /></group>
      ))}
    </>
  );
}
function Falls({ hold }: { hold?: number }) {
  return (
    <>
      {FALLS.map((f, i) => (
        <group key={f.label} position={[(i - (FALLS.length - 1) / 2) * 1.8, 0, 0]}>
          <Falling fall={f} hold={hold}>
            {f.figure === "beast" ? <Figure kind="beast" ring={SIDE_COLORS.hostile} name="Dewback, Adult" creature="beast" />
              : f.figure === "droid" ? <Figure kind="droid" ring={SIDE_COLORS.hostile} name="Probe Droid" creature="droid" />
              : <Figure kind="trooper" ring={SIDE_COLORS.hostile} name="Stormtrooper" role="trooper" species="Human" />}
          </Falling>
          <Label at={[0, 0.05, 1.3]} text={f.label} />
        </group>
      ))}
    </>
  );
}
// `clips` (2026-12-12): every motion-captured clip (skeleton.ts CLIPS, tools/bake-clips.mjs) on a figure, five to a row, each played again and again with a pause
// after it; `?clip=Death01` one alone; `?u=0.8` holds each that many seconds in (`&armed=1`: a trooper with a rifle, whose arms are straightened for the clip)
function Clipping({ name, hold, children }: { name: string; hold?: number; children: ReactNode }) {
  const m = useRef<Motion>(motion({ ready: true, track: tracker() }));
  const start = useRef(nowSeconds());
  useEffect(() => { ((window as unknown as { __clips?: Record<string, Motion> }).__clips ??= {})[name] = m.current; }, [name]);
  useFrame(() => {
    const now = nowSeconds();
    const cycle = (CLIPS[name]?.seconds ?? 1) + 1;
    m.current.clip = hold !== undefined ? { name, at: now - hold, hold: true } : { name, at: start.current + Math.floor((now - start.current) / cycle) * cycle, loop: false };
  });
  return <MotionContext.Provider value={m}>{children}</MotionContext.Provider>;
}
function Clips({ only, hold, armed }: { only?: string; hold?: number; armed?: boolean }) {
  const names = only ? [only] : Object.keys(CLIPS);
  return (
    <>
      {names.map((n, i) => (
        <group key={n} position={[((i % 5) - 2) * 2, 0, -Math.floor(i / 5) * 2.6]}>
          <Clipping name={n} hold={hold}>
            {armed ? <Figure kind="trooper" ring={SIDE_COLORS.hostile} name="Stormtrooper" role="trooper" species="Human" /> : <Figure kind="person" ring={SIDE_COLORS.neutral} name="Spacer" species="Human" wield="" />}
          </Clipping>
          <Label at={[0, 0.05, 1.1]} text={n} />
        </group>
      ))}
    </>
  );
}
// ---- `fight` (2026-12-13, the user: "a viewer to the SW5e Dev kit with buttons to select and view the various animations of 2 combatants (attacker party & defender
// party, each with dropdowns to select species, weapons, casting (Force/tech and powers), shields, armour, and their effects upon a target"). Two fighters face to face,
// each any species, weapon (or none), body armour, shield, saber form and power of the rules data; buttons make either one attack (a gun fires its own shot across, a
// blade or a fist strikes), cast its power (its gesture, its look, and what it does to the other: thrown back, pulled, held, struck by lightning or a bolt, killed,
// stunned, frightened, disarmed, healed or shielded, as the real-time fight reads the power: realtimePowers) or play any one move (every motion-captured clip, the
// falls, the holds and the casting gestures). How the one attacked answers a blow is chosen: it takes it, rolls aside, parries, is knocked back or dies.
// The Dev Kit shows this section in its "Fights" view. `?section=fight&as=Twi'lek&aw=Blaster pistol&ap=Force Push&ds=Wookiee&dw=Vibroaxe&answer=hit`
type Answer = "hit" | "dodge" | "parry" | "knock" | "die";
const ANSWERS: [Answer, string][] = [["hit", "Takes the blow (a hit)"], ["dodge", "Rolls aside"], ["parry", "Parries it (a blade or a saber)"], ["knock", "Is knocked back"], ["die", "Dies (falls backwards)"]];
const ARMOURS: string[] = equipment.filter((e) => e.category === "Armor" && /^(Light|Medium|Heavy)$/.test(e.armorClassification ?? "")).map((e) => e.name).sort((x, y) => x.localeCompare(y));
type RtPowerOf = ReturnType<typeof realtimePowers>[number];
// (every power read as the real-time fight reads it, at the 20th level: what it does to whoever it is cast on)
const RT_POWERS: Map<string, RtPowerOf> = new Map(realtimePowers([...forcePowers, ...techPowers], 20, {}, Infinity).map((p) => [p.name, p]));
const POWER_GROUPS: { label: string; names: string[] }[] = [
  { label: "Force powers", names: forcePowers.map((p) => p.name).sort((x, y) => x.localeCompare(y)) },
  { label: "Tech powers", names: techPowers.map((p) => p.name).sort((x, y) => x.localeCompare(y)) },
];
const POWER_STEPS = POWER_GROUPS.flatMap((g) => g.names);
type Effect = "push" | "pull" | "lightning" | "bolt" | "kill" | "hold" | "stun" | "fear" | "heal" | "buff" | "disarm" | "mind" | "other";
const EFFECT_WORDS: Record<Effect, string> = {
  push: "thrown back off its feet", pull: "pulled toward the caster", lightning: "struck by lightning, shaking", bolt: "struck by what the power throws", kill: "killed outright (if weak enough)",
  hold: "held where it stands, lifted and straining", stun: "stunned: it staggers and sinks", fear: "frightened: it cowers", heal: "a heal (shown on the caster)", buff: "a protection on the caster",
  disarm: "its weapon torn from its hands", mind: "its mind taken: it stands talking, dazed", other: "touched by the power (its effect has no look of its own yet)",
};
function effectOf(name: string): { effect: Effect; type: string; tradition: string } {
  const p = RT_POWERS.get(name);
  const type = (p?.type ?? "force").toLowerCase();
  const tradition = p?.tradition ?? (techPowers.some((t) => t.name === name) ? "tech" : "force");
  const kind = p?.kind ?? "";
  const effect: Effect = kind === "push" ? "push" : kind === "pull" ? "pull" : kind === "kill" ? "kill" : kind === "heal" ? "heal" : kind === "disarm" ? "disarm"
    : kind === "restrain" ? "hold" : kind === "stun" || kind === "blind" ? "stun" : kind === "fear" ? "fear" : kind === "mind" || kind === "turn" ? "mind" : kind === "buff" || kind === "decoy" ? "buff"
    : kind === "damage" || kind === "throw" || kind === "imbue" || kind === "dash" ? (type === "lightning" || type === "ion" ? "lightning" : "bolt") : /lightning|storm|shock/i.test(name) ? "lightning" : "other";
  return { effect, type, tradition };
}
interface FightArm { species: string; weapon: string; armour: string; shield: string; form: SaberStyle; power: string }
interface FightConfig { a: FightArm; d: FightArm; answer: Answer }
const fightFromQuery = (q: URLSearchParams): FightConfig => {
  const arm = (p: string, base: FightArm): FightArm => {
    const pick = (key: string, list: string[], fallback: string, empty = false) => { const v = q.get(`${p}${key}`); return v !== null && (list.includes(v) || (empty && v === "")) ? v : fallback; };
    return { species: pick("s", ALL_SPECIES, base.species), weapon: pick("w", WEAPON_STEPS, base.weapon, true), armour: pick("r", ARMOURS, base.armour, true), shield: pick("h", SHIELDS, base.shield, true), form: asForm(q.get(`${p}f`), base.form), power: pick("p", POWER_STEPS, base.power, true) };
  };
  const answer = q.get("answer") as Answer;
  return {
    a: arm("a", { species: "Human", weapon: "Blaster rifle", armour: "", shield: "", form: "ataru", power: "Force Push/Pull" }),
    d: arm("d", { species: "Human", weapon: "", armour: "", shield: "", form: "soresu", power: "" }),
    answer: ANSWERS.some(([a]) => a === answer) ? answer : "hit",
  };
};
// What the panel asks the scene to do: one side attacks, casts its power, or plays a move (`move`: a clip's name as `clip:Name`, or one of FIGHT_MOVES), or both stand up
interface FightCmd { who: Who | "both"; what: "attack" | "cast" | "move" | "reset"; move?: string }
const FIGHT_MOVES: [string, string][] = [
  ["hit", "A blow lands (motion-captured hit)"], ["die-back", "Dies, falling backwards (motion capture)"], ["die-front", "Dies, falling forwards"], ["getup", "Gets up again"],
  ["flung", "Thrown back by a power"], ["pulled", "Pulled forward by a power"], ["held", "Held by a power (3 s)"],
  ...(["push", "pull", "lightning", "choke", "heal", "shield", "tech"] as CastKind[]).map((k): [string, string] => [`cast:${k}`, `Casting gesture: ${k}`]),
  ["cast:plain", "Casting gesture: plain"],
];
const MELEE_KINDS = new Set<Kind>(["saber", "dualsaber", "sword", "dagger", "axe", "mace", "spear", "staff", "whip", "shield"]);
const meleeArm = (arm: FightArm) => !arm.weapon || MELEE_KINDS.has(factsOf(arm.weapon).kind);
function FightFigure({ arm, who, m }: { arm: FightArm; who: Who; m: { current: Motion } }) {
  const facts = factsOf(arm.weapon);
  const gear = useMemo(() => gearOf({ equipment: [arm.weapon, arm.armour, arm.shield].filter(Boolean), armor: { weapons: arm.weapon ? [arm.weapon] : [], body: arm.armour || null, shield: arm.shield || null }, abilityScores: {} }), [arm.weapon, arm.armour, arm.shield]);
  const ring = who === "a" ? SIDE_COLORS.hostile : SIDE_COLORS.friendly;
  const name = who === "a" ? "Kel Attacker" : "Kel Defender";
  return (
    <MotionContext.Provider value={m}>
      {facts.saber
        ? <Figure key={`${arm.species}-${facts.kit}-${arm.armour}`} kind="force" ring={ring} name={name} role="jedi" species={arm.species} wield="saber" kit={facts.kit} gear={arm.armour ? gear : undefined} />
        : <Figure key={`${arm.species}-${arm.weapon}-${arm.armour}-${arm.shield}`} kind="humanoid" ring={ring} name={name} role="patron" species={arm.species} gear={gear} unarmed={!arm.weapon} />}
    </MotionContext.Provider>
  );
}
// A glow round a fighter (a heal, a protection, a power on the mind): a bubble that swells in and fades
function Aura({ state }: { state: { current: { color: string; until: number; from: number } | null } }) {
  const mesh = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const s = state.current;
    const now = nowSeconds();
    if (!mesh.current) return;
    const on = !!s && now < s.until;
    mesh.current.visible = on;
    if (!on || !s) return;
    const k = Math.min(1, (now - s.from) / 0.3) * Math.min(1, (s.until - now) / 0.5);
    (mesh.current.material as THREE.MeshBasicMaterial).color.set(s.color);
    (mesh.current.material as THREE.MeshBasicMaterial).opacity = 0.28 * k;
    mesh.current.scale.setScalar(0.8 + 0.2 * k + Math.sin(now * 6) * 0.02);
  });
  return <mesh ref={mesh} position={[0, 0.65, 0]} visible={false}><sphereGeometry args={[0.62, 24, 16]} /><meshBasicMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} /></mesh>;
}
function FightViewer({ cfg, cmd, caption }: { cfg: FightConfig; cmd: { current: FightCmd[] }; caption: { current: HTMLDivElement | null } }) {
  const fx = useFx(1 / UNITS_PER_M);
  const m = { a: useRef<Motion>(motion({ ready: true, track: tracker() })), d: useRef<Motion>(motion({ ready: true, track: tracker() })) };
  const groups = { a: useRef<THREE.Group>(null), d: useRef<THREE.Group>(null) };
  const auras = { a: useRef<{ color: string; until: number; from: number } | null>(null), d: useRef<{ color: string; until: number; from: number } | null>(null) };
  // (how far each has been thrown from its place, and where that is going; things to do later; lightning arcs in progress)
  const off = useRef({ a: { x: 0, to: 0, back: 0 }, d: { x: 0, to: 0, back: 0 } });
  const later = useRef<{ at: number; run: () => void }[]>([]);
  const arcs = useRef<{ from: Who; until: number; color: string }[]>([]);
  const say = (text: string) => { if (caption.current) caption.current.textContent = text; };
  const other = (w: Who): Who => (w === "a" ? "d" : "a");
  const armOf = (w: Who) => (w === "a" ? cfg.a : cfg.d);
  const chest = (w: Who): P3 => {
    const t = m[w].current.track;
    const g = groups[w].current;
    return t && t.at >= 0 ? [t.chest.x, t.chest.y, t.chest.z] : [g?.position.x ?? 0, 0.95, g?.position.z ?? 0];
  };
  const hand = (w: Who): P3 => {
    const t = m[w].current.track;
    return t && t.at >= 0 ? [t.muzzle.x || t.hand.x, t.muzzle.y || t.hand.y, t.muzzle.z || t.hand.z] : chest(w);
  };
  // How the one struck answers (the panel's choice), at the moment the blow or shot lands
  const answer = (w: Who, at: number) => {
    const t = m[w].current;
    if (cfg.answer === "hit") t.hitAt = at;
    else if (cfg.answer === "dodge") setClip(t, "Roll", at - 0.25);
    else if (cfg.answer === "knock") { t.flung = { at, for: 0.45, back: true }; off.current[w].to = (w === "d" ? 1 : -1) * 1.6; off.current[w].back = at + 2.2; }
    else if (cfg.answer === "die") setDown(t, true, at, "back");
  };
  const act = (c: FightCmd, now: number) => {
    if (c.what === "reset") {
      for (const w of ["a", "d"] as Who[]) { const t = m[w].current; setDown(t, false, now); t.pinned = false; t.flung = undefined; t.clip = undefined; t.empty = false; t.posture = 0; off.current[w].to = 0; }
      say("Both stand ready.");
      return;
    }
    const w = c.who as Who;
    const me = m[w].current;
    const you = other(w);
    const arm = armOf(w);
    if (c.what !== "move" && me.down && me.down.until === undefined) { say(`${w === "a" ? "The attacker" : "The defender"} is down: "Get up" first (Move), or "Both stand up".`); return; }
    if (c.what === "attack") {
      const facts = factsOf(arm.weapon);
      if (!arm.weapon || MELEE_KINDS.has(facts.kind)) {
        beginSwing(me, now);
        const lands = now + (arm.weapon ? 0.45 : 0.35);
        if (cfg.answer === "parry") parryBlow(m[you].current, lands);
        later.current.push({ at: lands, run: () => answer(you, nowSeconds()) });
        say(`${arm.weapon || "A fist"}: ${arm.weapon ? "a strike of its style" : FISTS_NAME[fistsOf(arm.species)]}; the other ${ANSWERS.find(([a]) => a === cfg.answer)![1].toLowerCase()}.`);
      } else {
        me.firedAt = now;
        me.kick = kickOf(arm.weapon, 0);
        const look = shotLookOf(arm.weapon, "energy");
        const from = hand(w);
        const to = chest(you);
        const dist = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / UNITS_PER_M;
        const speed = 40;
        fx.tracer(look, from, to, shotColorOf(look, w === "a"), { hit: cfg.answer !== "dodge", speed, most: 1 });
        const lands = now + Math.min(1, dist / speed);
        if (cfg.answer === "parry") parryBlow(m[you].current, lands);
        later.current.push({ at: lands, run: () => answer(you, nowSeconds()) });
        say(`${arm.weapon}: its own shot (kick ${me.kick.toFixed(2)}); the other ${ANSWERS.find(([a]) => a === cfg.answer)![1].toLowerCase()}.`);
      }
      return;
    }
    if (c.what === "cast") {
      if (!arm.power) { say("Choose a power to cast first."); return; }
      const { effect, type, tradition } = effectOf(arm.power);
      const kind = RT_POWERS.get(arm.power)?.kind;
      me.act = "cast";
      me.actAt = now;
      // (lightning pours for most of a second after the wind-up: the gesture is held while it does)
      me.actFor = effect === "lightning" ? 1.45 : 0.55;
      me.cast = castKindOf({ name: arm.power, kind: effect === "hold" ? "restrain" : kind, type, tradition });
      const t = m[you].current;
      const at = now + 0.55;
      const look = shotLookOf(arm.power, type);
      const color = type === "healing" ? "#7ee787" : shotColorOf(look, w === "a");
      later.current.push({ at, run: () => {
        const n = nowSeconds();
        if (effect === "push" || effect === "pull") {
          fx.tracer(shotLookOf("Force", "force"), hand(w), chest(you), "#bcd7ff", { hit: true, speed: 30, flash: false });
          t.flung = { at: n + 0.1, for: 0.55, back: effect === "push" };
          off.current[you].to = (you === "d" ? 1 : -1) * (effect === "push" ? 2.2 : -1.4);
          off.current[you].back = n + 2.6;
        } else if (effect === "lightning") { arcs.current.push({ from: w, until: n + 0.9, color: tradition === "tech" ? "#9fd8ff" : "#b9a8ff" }); t.pinned = true; later.current.push({ at: n + 0.9, run: () => { t.pinned = false; t.hitAt = nowSeconds(); } }); }
        else if (effect === "bolt") { fx.tracer(look, hand(w), chest(you), color, { hit: true, speed: 25, most: 1 }); later.current.push({ at: n + 0.15, run: () => { t.hitAt = nowSeconds(); } }); }
        else if (effect === "kill") { fx.tracer(look, hand(w), chest(you), color, { hit: true, speed: 25, most: 1 }); later.current.push({ at: n + 0.2, run: () => setDown(t, true, nowSeconds(), "back") }); }
        else if (effect === "hold") { t.pinned = true; later.current.push({ at: n + 3, run: () => { t.pinned = false; } }); }
        else if (effect === "stun" || effect === "fear") { t.hitAt = n; t.posture = 1; auras[you].current = { color: effect === "stun" ? "#fde68a" : "#a78bfa", from: n, until: n + 2.4 }; later.current.push({ at: n + 2.4, run: () => { t.posture = 0; } }); }
        else if (effect === "heal") auras[w].current = { color: "#7ee787", from: n, until: n + 2 };
        else if (effect === "buff") auras[w].current = { color: tradition === "tech" ? "#60a5fa" : "#93c5fd", from: n, until: n + 3 };
        else if (effect === "disarm") { t.empty = true; later.current.push({ at: n + 3, run: () => { t.empty = false; } }); }
        else if (effect === "mind") { setClip(t, "Idle_Talking_Loop", n, true); auras[you].current = { color: "#c084fc", from: n, until: n + 3 }; later.current.push({ at: n + 3, run: () => setClip(t, undefined, nowSeconds()) }); }
        else auras[you].current = { color: "#e5e7eb", from: n, until: n + 1.5 };
      } });
      say(`${arm.power} (${tradition}${type !== "force" ? `, ${type}` : ""}): gesture "${me.cast ?? "plain"}"; the target is ${EFFECT_WORDS[effect]}.`);
      return;
    }
    // A move of its own
    const mv = c.move ?? "";
    if (mv.startsWith("clip:")) { setClip(me, mv.slice(5), now); say(`${mv.slice(5)}: motion-captured (Quaternius, CC0), carried onto this figure.`); }
    else if (mv === "hit") me.hitAt = now;
    else if (mv === "die-back") setDown(me, true, now, "back");
    else if (mv === "die-front") setDown(me, true, now, "front");
    else if (mv === "getup") setDown(me, false, now);
    else if (mv === "flung" || mv === "pulled") { me.flung = { at: now, for: 0.55, back: mv === "flung" }; off.current[w].to = (w === "d" ? 1 : -1) * (mv === "flung" ? 2 : -1.2); off.current[w].back = now + 2.4; }
    else if (mv === "held") { me.pinned = true; later.current.push({ at: now + 3, run: () => { me.pinned = false; } }); }
    else if (mv.startsWith("cast:")) { me.act = "cast"; me.actAt = now; me.actFor = 0.55; me.cast = mv === "cast:plain" ? undefined : (mv.slice(5) as CastKind); }
    if (!mv.startsWith("clip:")) say(FIGHT_MOVES.find(([v]) => v === mv)?.[1] ?? mv);
  };
  // (getting up: the down record is let go of once up, so a later death plays again)
  useEffect(() => { say(`Ready. ${meleeArm(cfg.a) ? "The attacker fights at arm's length" : "The attacker shoots from across the room"}; press a button.`); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, dt) => {
    const now = nowSeconds();
    for (const c of cmd.current.splice(0)) act(c, now);
    const due = later.current.filter((l) => l.at <= now);
    later.current = later.current.filter((l) => l.at > now);
    for (const l of due) l.run();
    // Where each stands: at arm's length for a fight with blades or fists, across the room for a gun; thrown off it by a power and walking back after
    const gap = meleeArm(cfg.a) && meleeArm(cfg.d) ? 1.35 : meleeArm(cfg.a) || meleeArm(cfg.d) ? 2.2 : 4;
    for (const w of ["a", "d"] as Who[]) {
      const o = off.current[w];
      if (o.back && now > o.back) { o.to = 0; o.back = 0; }
      const t = m[w].current;
      const flying = t.flung && now - t.flung.at < t.flung.for;
      o.x += (o.to - o.x) * Math.min(1, dt * (flying ? 6 : 1.6));
      const g = groups[w].current;
      if (g) g.position.x = (w === "a" ? -gap / 2 : gap / 2) + o.x;
      setDown(t, !!t.down && t.down.until === undefined, now);
      // (each keeps its gun on the other's chest)
      const ot = m[other(w)].current.track;
      t.aimAt = ot && ot.at >= 0 ? (t.aimAt ?? new THREE.Vector3()).copy(ot.chest) : null;
      t.style = armOf(w).form;
    }
    arcs.current = arcs.current.filter((a) => a.until > now);
    for (const a of arcs.current) fx.arc(hand(a.from), chest(other(a.from)), a.color, 0.05, Math.floor(now * 20), 3);
  });
  return (
    <>
      <FxLayer field={fx} />
      <group ref={groups.a} position={[-2, 0, 0]} rotation={[0, Math.PI / 2, 0]}><FightFigure arm={cfg.a} who="a" m={m.a} /><Aura state={auras.a} /></group>
      <group ref={groups.d} position={[2, 0, 0]} rotation={[0, -Math.PI / 2, 0]}><FightFigure arm={cfg.d} who="d" m={m.d} /><Aura state={auras.d} /></group>
    </>
  );
}
function FightSide({ title, arm, put, who, cmd }: { title: string; arm: FightArm; put: (a: FightArm) => void; who: Who; cmd: { current: FightCmd[] } }) {
  const facts = factsOf(arm.weapon);
  const [move, setMove] = useState("clip:Death01");
  const go = (c: Omit<FightCmd, "who">) => cmd.current.push({ ...c, who });
  return (
    <div style={{ flex: "1 1 280px", minWidth: 0 }}>
      <b>{title}</b>
      <Pick label={`${title} species`} value={arm.species} steps={ALL_SPECIES} onChange={(species) => put({ ...arm, species })}>{ALL_SPECIES.map((s) => <option key={s} value={s}>{s}</option>)}</Pick>
      <Pick label={`${title} weapon`} value={arm.weapon} steps={["", ...WEAPON_STEPS]} onChange={(weapon) => put({ ...arm, weapon })}>
        <option value="">Unarmed (fists)</option>
        {WEAPON_GROUPS.map((g) => <optgroup key={g.kind} label={g.label}>{g.names.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>)}
      </Pick>
      <div style={{ display: "flex", gap: 4, marginBottom: 4 }}>
        <select aria-label={`${title} armour`} style={CLASH_FIELD} value={arm.armour} onChange={(e) => put({ ...arm, armour: e.target.value })}><option value="">No armour</option>{ARMOURS.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        <select aria-label={`${title} shield`} style={CLASH_FIELD} value={arm.shield} onChange={(e) => put({ ...arm, shield: e.target.value })}><option value="">No shield</option>{SHIELDS.map((s) => <option key={s} value={s}>{s}</option>)}</select>
      </div>
      {facts.saber && <select aria-label={`${title} form`} style={{ ...CLASH_FIELD, width: "100%", marginBottom: 4 }} value={arm.form} onChange={(e) => put({ ...arm, form: e.target.value as SaberStyle })}>{SABER_STYLES.map((s) => <option key={s} value={s}>{FORM_LABELS[s]}</option>)}</select>}
      <Pick label={`${title} power`} value={arm.power} steps={["", ...POWER_STEPS]} onChange={(power) => put({ ...arm, power })}>
        <option value="">No power</option>
        {POWER_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.names.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>)}
      </Pick>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 4 }}>
        <button type="button" style={CLASH_STEP} onClick={() => go({ what: "attack" })}>Attack</button>
        <button type="button" style={CLASH_STEP} disabled={!arm.power} onClick={() => go({ what: "cast" })}>Cast {arm.power ? `(${effectOf(arm.power).effect})` : ""}</button>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
        <select aria-label={`${title} move`} style={CLASH_FIELD} value={move} onChange={(e) => setMove(e.target.value)}>
          <optgroup label="Moves">{FIGHT_MOVES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup>
          <optgroup label="Motion-captured clips">{Object.keys(CLIPS).map((n) => <option key={n} value={`clip:${n}`}>{n}</option>)}</optgroup>
        </select>
        <button type="button" style={CLASH_STEP} onClick={() => go({ what: "move", move })}>Play</button>
      </div>
    </div>
  );
}
function FightPanel({ cfg, set, cmd, caption }: { cfg: FightConfig; set: (c: FightConfig) => void; cmd: { current: FightCmd[] }; caption: { current: HTMLDivElement | null } }) {
  const [open, setOpen] = useState(() => window.innerWidth >= 600);
  // (the address is kept to the choices, so that a view can be sent)
  const change = (c: FightConfig) => {
    set(c);
    const q = new URLSearchParams(window.location.search);
    q.set("section", "fight");
    for (const [p, a] of [["a", c.a], ["d", c.d]] as const) { q.set(`${p}s`, a.species); q.set(`${p}w`, a.weapon); q.set(`${p}r`, a.armour); q.set(`${p}h`, a.shield); q.set(`${p}f`, a.form); q.set(`${p}p`, a.power); }
    q.set("answer", c.answer);
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  };
  return (
    <div style={{ position: "absolute", top: 8, left: 8, zIndex: 10, background: "rgba(10,14,22,0.88)", color: "#e6edf6", font: "13px system-ui, sans-serif", padding: 10, borderRadius: 8, width: "min(680px, calc(100% - 16px))", boxSizing: "border-box", maxHeight: "calc(100% - 16px)", overflowY: "auto" }}>
      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <button type="button" aria-label="Show or hide the controls" style={CLASH_STEP} onClick={() => setOpen(!open)}>{open ? "Hide controls" : "Controls"}</button>
        <button type="button" style={CLASH_STEP} onClick={() => cmd.current.push({ who: "both", what: "reset" })}>Both stand up</button>
      </div>
      {open && <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <FightSide title="Attacker" arm={cfg.a} put={(a) => change({ ...cfg, a })} who="a" cmd={cmd} />
        <FightSide title="Defender" arm={cfg.d} put={(d) => change({ ...cfg, d })} who="d" cmd={cmd} />
      </div>}
      {open && <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "6px 0" }}>
        <b>When attacked</b>
        <select aria-label="How the one attacked answers" style={CLASH_FIELD} value={cfg.answer} onChange={(e) => change({ ...cfg, answer: e.target.value as Answer })}>{ANSWERS.map(([a, l]) => <option key={a} value={a}>{l}</option>)}</select>
      </div>}
      <div ref={caption} style={{ whiteSpace: "pre-wrap", color: "#facc15", minHeight: 36 }} />
    </div>
  );
}
function Moves({ only }: { only?: string }) {
  const cols = MOVE_COLUMNS.filter((c) => !only || c === only);
  return (
    <>
      {MOVE_ROWS.map((r, i) =>
        cols.map((c, j) => (
          <group key={`${r.name}-${c}`} position={[(j - (cols.length - 1) / 2) * 1.7, 0, i * 2.4 - 6]}>
            <Acting act={c} index={i * 9 + j} speed={c === "walk" ? 1.4 : c === "run" ? 3.2 : c === "swim" ? 1.2 : 0}>
              <Figure kind={r.kind} ring={SIDE_COLORS.neutral} name={r.name} role={r.role} species={r.species} wield={r.wield} />
            </Acting>
            {i === 0 && <Label at={[0, 0.05, -1.4]} text={c} />}
          </group>
        )),
      )}
      {SABER_STYLES.map((st, j) => (
        <group key={st} position={[(j - (SABER_STYLES.length - 1) / 2) * 1.6, 0, MOVE_ROWS.length * 2.4 - 4]}>
          <Acting act="forms" style={st} index={j}>
            <Figure kind="force" ring={SIDE_COLORS.neutral} name={`${st} master`} role="jedi" species="Human" wield="saber" />
          </Acting>
          <Label at={[0, 0.05, 1.3]} text={st} />
        </group>
      ))}
    </>
  );
}

// `sabers` (2026-11-04, the user: "AAA style combos ... based on the lightsabre forms and the type of weapon"): a row for each kind of weapon (a single
// blade, a broadsaber, a crossguard, a double blade, two blades, a whip) and a column for each form, each figure fighting its combos one after another
// (the next move beginning as the last runs out; a pause, then the form's next combo). `?section=sabers&kit=staff` shows one row, larger;
// `&style=ataru` one figure (`&style=ataru,soresu,juyo` those, side by side, `&gap=1.3` metres apart); `&combo=1&move=2&u=0.6` holds it at 60% of the third move of its second combo (to look at one pose)
function Duelist({ kit, style, combo, move, u, index, named }: { kit: SaberKit; style: SaberStyle; combo?: number; move?: number; u?: number; index: number; named?: string }) {
  const m = useRef<Motion>(motion({ style, kit, ready: true }));
  const next = useRef(0);
  // (where a figure's combos begin is set by who it is: limbs.ts humanPose, from its persona)
  const seed = useMemo(() => Math.floor(personaOf(hue("Duelist")).phase * 3), []);
  useFrame(() => {
    const mo = m.current;
    const now = nowSeconds();
    const set = styleFor(kit, style);
    if (move !== undefined) {
      // (held: every frame the swing began `u` of the move ago)
      mo.combo = combo ?? 0;
      mo.chain = move;
      // (`&name=pirouette`: the first move of that name in the form's combos, wherever it is)
      if (named) {
        const at = set.combos.findIndex((cb) => cb.some((mm) => mm.name === named));
        if (at >= 0) { mo.combo = (((at - seed) % set.combos.length) + set.combos.length) % set.combos.length; mo.chain = set.combos[at].findIndex((mm) => mm.name === named); }
      }
      mo.swingAt = now - (u ?? 0.5) * moveSeconds(set, moveOf(set, mo, 0, seed));
      mo.prevAt = undefined;
      return;
    }
    if (now < next.current) return;
    beginSwing(mo, now);
    const c = comboOf(set, mo, seed);
    const dur = moveSeconds(set, moveOf(set, mo, 0, seed));
    const last = (mo.chain ?? 0) >= c.length - 1;
    // (the next move begins as this one runs out; after the combo's last, a pause longer than the gap that makes a combo)
    next.current = now + (last ? Math.max(dur + 0.8, 1.7) : dur * 0.8) + index * 0.0;
    mo.hitAt = now + 0.4;
  });
  return <MotionContext.Provider value={m}><Figure kind="force" ring={SIDE_COLORS.neutral} name="Duelist" role="jedi" species="Human" wield="saber" kit={kit} /></MotionContext.Provider>;
}
function Sabers({ only, one, combo, move, u, strip, named }: { only?: string; one?: string; combo?: number; move?: number; u?: number; strip?: number[]; named?: string }) {
  const kits = SABER_KITS.filter((k) => !only || k === only);
  const styles = SABER_STYLES.filter((st) => !one || one.split(",").includes(st));
  const spread = Number(new URLSearchParams(window.location.search).get("gap"));
  const gap = spread > 0 ? spread : only ? 2.2 : 1.7;
  // (`&us=0.1,0.3,0.5,...`: one move of one figure at each of those points of it, side by side: a film strip)
  if (strip) return <>{strip.map((x, i) => <group key={i} position={[(i - (strip.length - 1) / 2) * 1.6, 0, -4]}><Duelist kit={(only as SaberKit) ?? "single"} style={(one as SaberStyle) ?? "niman"} combo={combo ?? 0} move={move ?? 0} u={x} index={0} named={named} /><Label at={[0, 0.05, 1.2]} text={String(x)} />{i === 0 && <Label at={[0, 2.4, 0]} text={named ? named : (() => { const st = styleFor((only as SaberKit) ?? "single", (one as SaberStyle) ?? "niman"); const mm = { combo: combo ?? 0, chain: move ?? 0 }; return `${comboOf(st, mm, Math.floor(personaOf(hue("Duelist")).phase * 3)).map((v) => v.name).join(" > ")}  [${move ?? 0}]`; })()} />}</group>)}</>;
  return (
    <>
      {kits.map((kit, i) => styles.map((st, j) => (
        <group key={`${kit}-${st}`} position={[(j - (styles.length - 1) / 2) * gap, 0, i * (only ? 0 : 3.2) - 4]}>
          <Duelist kit={kit} style={st} combo={combo} move={move} u={u} index={i * 11 + j} />
          {i === 0 && <Label at={[0, 0.05, 1.2]} text={`${st} (${FLAVOUR[st]})`} />}
          {j === 0 && <Label at={[-1.1, 0.05, 0]} text={kit} />}
        </group>
      )))}
    </>
  );
}

// `saberCombo` (2026-11-04, the user: "a page with a dropdown for the attacker (weapon and form) and one for the defender, to display the aesthetic of each
// attack and defensive style"): two figures face to face. The attacker plays its combos, one blow after another; the defender answers as asked: parrying
// each blow with the guard moves of its own weapon and form, standing in its block, taking every blow, or trading combos with the attacker. The plan of
// who plays what, and when, is saberplay.ts `planDuel`; here it is looped, each figure told the move to play (`Motion.play`).
const KIT_LABELS: Record<SaberKit, string> = { single: "Lightsaber", broad: "Broadsaber", crossguard: "Crossguard saber (Kylo Ren)", staff: "Double-bladed staff (Darth Maul)", dual: "Two sabers (Ahsoka)", whip: "Lightwhip (Lumiya)" };
const FORM_LABELS: Record<SaberStyle, string> = { shiicho: "Shii-Cho (I)", makashi: "Makashi (II)", soresu: "Soresu (III)", ataru: "Ataru (IV)", shien: "Shien (Va)", djemso: "Djem So (Vb)", niman: "Niman (VI)", juyo: "Juyo / Vaapad (VII)", jarkai: "Jar'Kai", trakata: "Trakata", sokan: "Sokan" };
const MODE_LABELS: Record<DuelMode, string> = { parry: "Parries each blow with its own guard moves", guard: "Stands in its block", hit: "Takes every blow", trade: "Trades combos: each defends while the other attacks" };
interface DuelConfig { a: Fighter; d: Fighter; mode: DuelMode; pick: number | "all" }
const asKit = (v: string | null, fallback: SaberKit): SaberKit => (SABER_KITS.includes(v as SaberKit) ? (v as SaberKit) : fallback);
const asForm = (v: string | null, fallback: SaberStyle): SaberStyle => (SABER_STYLES.includes(v as SaberStyle) ? (v as SaberStyle) : fallback);
const duelFromQuery = (q: URLSearchParams): DuelConfig => ({
  a: { kit: asKit(q.get("a"), "single"), style: asForm(q.get("af"), "ataru") },
  d: { kit: asKit(q.get("d"), "single"), style: asForm(q.get("df"), "soresu") },
  mode: DUEL_MODES.includes(q.get("mode") as DuelMode) ? (q.get("mode") as DuelMode) : "parry",
  pick: q.get("combo") && q.get("combo") !== "all" ? Number(q.get("combo")) : "all",
});
function SaberDuel({ duel, caption, species }: { duel: DuelConfig; caption: { current: HTMLDivElement | null }; species?: { a: string; d: string } }) {
  const plan = useMemo(() => planDuel(duel.a, duel.d, duel.mode, duel.pick === "all" ? undefined : duel.pick), [duel.a.kit, duel.a.style, duel.d.kit, duel.d.style, duel.mode, duel.pick]);
  const ma = useRef<Motion>(motion({ style: duel.a.style, kit: duel.a.kit, ready: true }));
  const md = useRef<Motion>(motion({ style: duel.d.style, kit: duel.d.kit, ready: true }));
  const began = useRef(nowSeconds());
  useEffect(() => { began.current = nowSeconds(); }, [plan]);
  useFrame(() => {
    const now = nowSeconds();
    const t = (now - began.current) % plan.length;
    const base = now - t;
    const lines: string[] = [];
    for (const who of ["a", "d"] as const) {
      const mo = (who === "a" ? ma : md).current;
      const side = who === "a" ? duel.a : duel.d;
      mo.style = side.style;
      mo.kit = side.kit;
      mo.ready = true;
      let cur: (typeof plan.events)[number] | undefined;
      for (const e of plan.events) if (e.who === who && e.at <= t) cur = e;
      mo.play = cur ? { move: cur.move, at: base + cur.at, prev: cur.prev && { move: cur.prev.move, at: base + cur.prev.at } } : undefined;
      mo.blocking = plan.holds.some((h) => h.who === who && t >= h.from && t < h.to);
      for (const f of plan.flinches) if (f.who === who && t >= f.at && t < f.at + 0.4) mo.hitAt = base + f.at;
      const doing = cur && t - cur.at < moveSeconds(styleFor(side.kit, side.style), cur.move) ? `${cur.move.name} (${cur.move.kind})` : mo.blocking ? "in its block" : "in its guard";
      lines.push(`${who === "a" ? "Attacker" : "Defender"}: ${doing}`);
    }
    if (caption.current) caption.current.textContent = lines.join("\n");
  });
  return (
    <>
      <group position={[0, 0, -1.0]}>
        <MotionContext.Provider value={ma}><Figure key={`a-${duel.a.kit}-${species?.a}`} kind="force" ring={SIDE_COLORS.hostile} name="Dark Attacker" role="jedi" species={species?.a ?? "Human"} wield="saber" kit={duel.a.kit} /></MotionContext.Provider>
        <Label at={[0, 2.4, 0]} text={`${KIT_LABELS[duel.a.kit].replace(/ \(.*/, "")}\n${FORM_LABELS[duel.a.style]}`} />
      </group>
      <group position={[0, 0, 1.0]} rotation={[0, Math.PI, 0]}>
        <MotionContext.Provider value={md}><Figure key={`d-${duel.d.kit}-${species?.d}`} kind="force" ring={SIDE_COLORS.friendly} name="Jedi Defender" role="jedi" species={species?.d ?? "Human"} wield="saber" kit={duel.d.kit} /></MotionContext.Provider>
        <group rotation={[0, Math.PI, 0]}><Label at={[0, 2.4, 0]} text={`${KIT_LABELS[duel.d.kit].replace(/ \(.*/, "")}\n${FORM_LABELS[duel.d.style]}`} /></group>
      </group>
    </>
  );
}
// The dropdowns: a weapon and a form for the attacker, the same for the defender, which combo the attacker plays and how the defender answers
function SaberComboPanel({ duel, set, caption }: { duel: DuelConfig; set: (d: DuelConfig) => void; caption: { current: HTMLDivElement | null } }) {
  const combos = styleFor(duel.a.kit, duel.a.style).combos;
  const field = { background: "#101826", color: "#e6edf6", border: "1px solid #3a4a63", borderRadius: 4, padding: "3px 6px", fontSize: 13, maxWidth: 360 } as const;
  const side = (title: string, f: Fighter, put: (f: Fighter) => void) => (
    <div style={{ display: "grid", gridTemplateColumns: "76px auto auto", gap: 6, alignItems: "center", marginBottom: 6 }}>
      <b>{title}</b>
      <select aria-label={`${title} weapon`} style={field} value={f.kit} onChange={(e) => put({ ...f, kit: e.target.value as SaberKit })}>{SABER_KITS.map((k) => <option key={k} value={k}>{KIT_LABELS[k]}</option>)}</select>
      <select aria-label={`${title} form`} style={field} value={f.style} onChange={(e) => put({ ...f, style: e.target.value as SaberStyle })}>{SABER_STYLES.map((s) => <option key={s} value={s}>{FORM_LABELS[s]}</option>)}</select>
    </div>
  );
  // (the address is kept to the choices, so that a view can be sent)
  const change = (d: DuelConfig) => {
    set(d);
    const q = new URLSearchParams(window.location.search);
    q.set("section", "saberCombo");
    q.set("a", d.a.kit); q.set("af", d.a.style); q.set("d", d.d.kit); q.set("df", d.d.style); q.set("mode", d.mode); q.set("combo", String(d.pick));
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  };
  return (
    <div style={{ position: "absolute", top: 8, left: 8, zIndex: 10, background: "rgba(10,14,22,0.88)", color: "#e6edf6", font: "13px system-ui, sans-serif", padding: 10, borderRadius: 8, maxWidth: "calc(100% - 16px)" }}>
      {side("Attacker", duel.a, (a) => change({ ...duel, a, pick: "all" }))}
      {side("Defender", duel.d, (d) => change({ ...duel, d }))}
      <div style={{ display: "grid", gridTemplateColumns: "76px auto", gap: 6, alignItems: "center", marginBottom: 6 }}>
        <b>Combo</b>
        <select aria-label="Attacker's combo" style={field} value={String(duel.pick)} onChange={(e) => change({ ...duel, pick: e.target.value === "all" ? "all" : Number(e.target.value) })}>
          <option value="all">All of its combos, in turn</option>
          {combos.map((c, i) => <option key={i} value={i}>{`${i + 1}: ${c.length} strikes: ${c.map((m) => m.name).join(" > ")}`}</option>)}
        </select>
        <b>Defender</b>
        <select aria-label="How the defender answers" style={field} value={duel.mode} onChange={(e) => change({ ...duel, mode: e.target.value as DuelMode })}>{DUEL_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</select>
      </div>
      <div ref={caption} style={{ whiteSpace: "pre", color: "#facc15", minHeight: 36 }} />
    </div>
  );
}

// `clash` (2026-11-30, the user: "a gallery with options to select ALL species (as attacker and defender), and ALL weapons (for both attack and defence) so we have a
// clear visualisations for weapon usage and defensive animations"): an attacker and a defender face to face, each any species of the rules data and any weapon of the
// rules data (the defender may hold none) with a shield if wanted, and the defender answers as asked. Guns fire (the kick, a bolt across), blades and hafted weapons swing
// (the strikes of their style), thrown weapons are thrown. The answer is a parry (the guard raised as the blow lands), a held guard, a flinch, a duck into cover, a drop to
// the ground, or a trade of blows. Two sabers meet as in `saberCombo`, with their forms' own guard moves. The weapons the fight has no strike for (a whip that is no saber,
// a shield) are carried and the caption says so.
// `?section=clash&as=Wookiee&aw=Bowcaster&ds=Human&dw=Lightsaber&reply=parry` (`as` `aw` `ah` `af`: the attacker's species, weapon, shield and saber form; `ds` `dw` `dh` `df`: the defender's)
type Reply = "parry" | "guard" | "hit" | "cover" | "prone" | "trade";
const REPLIES: Reply[] = ["parry", "guard", "hit", "cover", "prone", "trade"];
const REPLY_LABELS: Record<Reply, string> = {
  parry: "Parries each blow: the guard raised as it lands",
  guard: "Stands in its guard, held",
  hit: "Takes every blow: a flinch",
  cover: "Ducks into cover as the attack comes",
  prone: "Drops to the ground as the attack comes",
  trade: "Trades blows: each defends while the other attacks",
};
const ALL_SPECIES: string[] = (speciesData as { name: string }[]).map((s) => s.name).sort((x, y) => x.localeCompare(y));
const KIND_LABELS: [Kind, string][] = [
  ["pistol", "Blaster pistols"], ["carbine", "Carbines and shotguns"], ["rifle", "Rifles"], ["heavy", "Heavy weapons"], ["launcher", "Launchers"], ["bow", "Bows and bowcasters"],
  ["thrown", "Thrown"], ["saber", "Lightsabers"], ["dualsaber", "Double-bladed sabers"], ["sword", "Swords and blades"], ["dagger", "Daggers and knives"], ["axe", "Axes"],
  ["mace", "Maces, hammers and batons"], ["spear", "Spears and pikes"], ["staff", "Staves"], ["whip", "Whips"], ["shield", "Shield weapons"], ["other", "Other"],
];
// (with the rules data's text: how a thrown weapon goes, gear.ts Toss)
const factsOf = (weapon: string): WeaponFacts => {
  const e = findEquipmentByName(weapon);
  return weaponFacts(weapon, e?.weaponClassification ?? "", e ? { description: e.description, properties: e.properties } : undefined);
};
// Every weapon of the rules data, grouped by the kind it is drawn as
const WEAPON_GROUPS: { kind: Kind; label: string; names: string[] }[] = (() => {
  const by = new Map<Kind, string[]>();
  for (const e of equipment) {
    if (e.category !== "Weapon") continue;
    const k = factsOf(e.name).kind;
    const list = by.get(k) ?? [];
    if (!list.includes(e.name)) list.push(e.name);
    by.set(k, list);
  }
  return KIND_LABELS.filter(([k]) => by.has(k)).map(([kind, label]) => ({ kind, label, names: by.get(kind)!.sort((x, y) => x.localeCompare(y)) }));
})();
const WEAPON_STEPS = WEAPON_GROUPS.flatMap((g) => g.names);
const SHIELDS: string[] = equipment.filter((e) => e.category === "Armor" && e.armorClassification === "Shield").map((e) => e.name).sort((x, y) => x.localeCompare(y));
interface Arm { species: string; weapon: string; shield: string; form: SaberStyle }
interface ClashConfig { a: Arm; d: Arm; reply: Reply }
const clashFromQuery = (q: URLSearchParams): ClashConfig => {
  const arm = (p: string, species: string, weapon: string, form: SaberStyle): Arm => {
    const sp = q.get(`${p}s`) ?? "";
    const w = q.get(`${p}w`);
    const sh = q.get(`${p}h`) ?? "";
    return { species: ALL_SPECIES.includes(sp) ? sp : species, weapon: w !== null && (WEAPON_STEPS.includes(w) || (p === "d" && w === "")) ? w : weapon, shield: SHIELDS.includes(sh) ? sh : "", form: asForm(q.get(`${p}f`), form) };
  };
  const reply = q.get("reply") as Reply;
  return { a: arm("a", "Human", "Blaster rifle", "ataru"), d: arm("d", "Human", "Lightsaber", "soresu"), reply: REPLIES.includes(reply) ? reply : "parry" };
};
const FIGURE_NAMES = { saber: { a: "Dark Attacker", d: "Jedi Defender" }, other: { a: "Kel Attacker", d: "Kel Defender" } };
const personaSeed = (name: string) => Math.floor(personaOf(hue(name)).phase * 3);
function Fighter({ arm, facts, who }: { arm: Arm; facts: WeaponFacts; who: "a" | "d" }) {
  const gear = useMemo(() => gearOf({ equipment: [arm.weapon, arm.shield].filter(Boolean), armor: { weapons: arm.weapon ? [arm.weapon] : [], body: null, shield: arm.shield || null }, abilityScores: {} }), [arm.weapon, arm.shield]);
  const ring = who === "a" ? SIDE_COLORS.hostile : SIDE_COLORS.friendly;
  if (facts.saber) return <Figure key={`${who}-${arm.species}-${facts.kit}`} kind="force" ring={ring} name={FIGURE_NAMES.saber[who]} role="jedi" species={arm.species} wield="saber" kit={facts.kit} />;
  return <Figure key={`${who}-${arm.species}-${arm.weapon}-${arm.shield}`} kind="humanoid" ring={ring} name={FIGURE_NAMES.other[who]} role="patron" species={arm.species} gear={gear} unarmed={!arm.weapon} />;
}
interface Win { who: "a" | "d"; from: number; to: number; what: "block" | "crouch" | "prone" }
// Something in the air: a bolt, or a thrown weapon (its own model), from where it left to where it ends, rising `arc` at the middle of the way; `home` the
// figure whose hand it flies back to (a chakram: "returning"), followed as it moves
interface Flight { who: "a" | "d"; kind: "bolt" | "arrow" | "item"; from: THREE.Vector3; to: THREE.Vector3; start: number; end: number; arc: number; home?: "a" | "d" }
// What lies where it fell (a net or a bolas cut down or thrown off, a dart knocked aside, what missed), by whose it is; a net or a bolas on the one it caught
interface Lying { who: "a" | "d"; at: THREE.Vector3; yaw: number; until: number }
interface Caught { who: "a" | "d"; how: "legs" | "body"; until: number }
type Who = "a" | "d";
// How long each throw is wound up (the bolas whirled longest, the dart flicked quickest) and how fast it flies (squares a second)
const WIND: Record<ThrowStyle, number> = { overhand: 0.5, twirl: 1.0, disc: 0.45, flick: 0.28, cast: 0.55 };
const SPEED: Record<ThrowStyle, number> = { overhand: 7, twirl: 7.5, disc: 10, flick: 14, cast: 6 };
// How long one caught by a net or a bolas struggles before it is free (the rules: its action and a DC 13 check; here long enough to see)
const HELD_FOR = 2.6;
const CORD = "#b49a6a";
const WEIGHT = "#59636d";
type P3 = [number, number, number];
// A cast net spread open: a square of cord a little over a metre across (metres, flat on xz), billowing back from its middle (toward -y), weighted round its edge
function buildNet(k: Kit) {
  const n = 8;
  const half = 0.55;
  const sag = (x: number, z: number) => -0.14 * (1 - Math.min(1, (x * x + z * z) / (half * half * 1.6)));
  const along = Array.from({ length: n + 1 }, (_, j) => -half + (2 * half * j) / n);
  for (const u of along) {
    k.tube(along.map((v): P3 => [u, sag(u, v), v]), 0.005, CORD, { along: n, around: 3, finish: "matte" });
    k.tube(along.map((v): P3 => [v, sag(v, u), u]), 0.005, CORD, { along: n, around: 3, finish: "matte" });
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) k.sphere(0.022, WEIGHT, { at: [x * half, sag(x * half, z * half), z * half], seg: [6, 4], finish: "sheen" });
}
// A net wrapped round one it has caught: a sack of cord from the knees (y 0) to over the head (y 1), drawn stretched along the body, its weights at the knees
function buildNetSack(k: Kit) {
  const r = (y: number) => 0.25 + 0.05 * Math.sin(Math.PI * y) - (y > 0.85 ? (y - 0.85) * 0.9 : 0);
  const around = 9;
  for (let i = 0; i < around; i++) {
    const a = (i / around) * Math.PI * 2 + 0.2;
    k.tube(Array.from({ length: 8 }, (_, j): P3 => { const y = j / 7; return [Math.cos(a) * r(y), y * 1.02 - 0.01, Math.sin(a) * r(y)]; }), 0.006, CORD, { along: 8, around: 3, finish: "matte" });
  }
  for (const y of [0.06, 0.22, 0.38, 0.54, 0.7, 0.86]) k.tube(Array.from({ length: 13 }, (_, j): P3 => { const a = (j / 12) * Math.PI * 2; return [Math.cos(a) * r(y), y, Math.sin(a) * r(y)]; }), 0.006, CORD, { along: 12, around: 3, finish: "matte" });
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.6; k.sphere(0.022, WEIGHT, { at: [Math.cos(a) * r(0) * 1.05, -0.02, Math.sin(a) * r(0) * 1.05], seg: [6, 4], finish: "sheen" }); }
}
// A bolas wound round the ankles of one it has caught: two turns of cord round both legs (y up the legs from the ankles), its two weights hanging off
function buildBolasWrap(k: Kit) {
  for (const y of [0, 0.05]) k.torus(0.1, 0.007, CORD, { at: [0, y, 0], rot: [Math.PI / 2, 0, 0], seg: [4, 16], finish: "matte" });
  k.tube([[0.09, 0.03, 0.02], [0.13, 0.0, 0.06], [0.14, -0.04, 0.1]], 0.005, CORD, { along: 4, around: 3, finish: "matte" });
  k.tube([[-0.09, 0.02, -0.02], [-0.12, 0.06, -0.08], [-0.11, 0.03, -0.13]], 0.005, CORD, { along: 4, around: 3, finish: "matte" });
  k.sphere(0.028, WEIGHT, { at: [0.14, -0.05, 0.11], seg: [8, 6], finish: "sheen" });
  k.sphere(0.028, WEIGHT, { at: [-0.11, 0.03, -0.14], seg: [8, 6], finish: "sheen" });
}
// A grenade bursting: a ball of fire round a white-hot heart (metres; grown from nothing over the burst)
function buildBlast(k: Kit) {
  k.sphere(0.6, "#ff7a2e", { seg: [14, 10], finish: "haze" });
  k.sphere(0.32, "#ffe9a8", { seg: [12, 8], finish: "glow" });
}
const UP = new THREE.Vector3(0, 1, 0);
const FLY = new THREE.Vector3();
// A thrown weapon's own model, or the net spread open (a "net"'s catalogue model is a folded bundle: what is in the hand)
function Thrown({ model, spread }: { model?: string; spread?: boolean }) {
  if (!model) return null;
  if (model === "net" && spread) return <Model id="clash:net" build={buildNet} shadow={false} />;
  return <ItemModel model={model} />;
}
// Any pair but two sabers (those meet in SaberDuel): one attacks, then (trading) the other; each answer laid to land with the blow. A thrown weapon leaves
// the thrower's hand as the arm comes through (Motion.track: where the hand is) and is its own model in the air; it lands as the rules data says it does
// (gear.ts Toss): a net or a bolas brings down the one it catches, who struggles and frees itself; a chakram comes back to the hand; a dart sticks; an
// atlatl's grenade bursts. A blade can cut a net or a bolas out of the air (they are hurt only by melee weapons), a blade or a shield knock a dart or a
// chakram aside, and one who ducks or drops lets it fly over.
const SIGHTS = typeof window === "undefined" || new URLSearchParams(window.location.search).get("ads") !== "0";
function Exchange({ a, d, reply, caption }: { a: Arm; d: Arm; reply: Reply; caption: { current: HTMLDivElement | null } }) {
  const fa = useMemo(() => factsOf(a.weapon), [a.weapon]);
  const fd = useMemo(() => factsOf(d.weapon), [d.weapon]);
  const far = fa.use === "fire" || fa.use === "throw" || (reply === "trade" && (fd.use === "fire" || fd.use === "throw"));
  const gap = far ? 4.2 : 1.5;
  const ma = useRef<Motion>(motion({ ready: true, track: tracker() }));
  const md = useRef<Motion>(motion({ ready: true, track: tracker() }));
  // (for scripts: the two figures' motions, where their parts are and what they aim at)
  useEffect(() => { (window as unknown as { __clash?: unknown }).__clash = { a: ma, d: md }; }, []);
  const bolt = useRef<THREE.Mesh>(null);
  const arrow = useRef<THREE.Group>(null);
  // (the bolt lights what it passes, in its colour; an arrow does not)
  const boltGlow = useMemo<Glow>(() => ({ at: new THREE.Vector3(), color: "#ff5a3c", intensity: 3, distance: 4, seen: -1 }), []);
  useEffect(() => { GLOWS.add(boltGlow); return () => { GLOWS.delete(boltGlow); }; }, [boltGlow]);
  const flying = { a: useRef<THREE.Group>(null), d: useRef<THREE.Group>(null) };
  const lying = { a: useRef<THREE.Group>(null), d: useRef<THREE.Group>(null) };
  // (on whom: binds.d is the attacker's net or bolas on the defender, stuck.d its dart in the defender)
  const binds = { a: useRef<THREE.Group>(null), d: useRef<THREE.Group>(null) };
  const stuck = { a: useRef<THREE.Group>(null), d: useRef<THREE.Group>(null) };
  const boom = useRef<THREE.Group>(null);
  const st = useRef({
    next: { who: "a" as Who, at: nowSeconds() + 0.6 },
    todo: [] as { at: number; run: (t: number) => void }[],
    wins: [] as Win[], flights: [] as Flight[], lying: [] as Lying[], caught: [] as Caught[], stuck: [] as { who: Who; dir: THREE.Vector3; until: number }[],
    boom: null as null | { at: THREE.Vector3; start: number; size: number },
    say: { a: "", d: "" }, until: { a: 0, d: 0 },
  });
  useFrame(() => {
    const s = st.current;
    const now = nowSeconds();
    const sides = { a: { arm: a, f: fa, mo: ma.current }, d: { arm: d, f: fd, mo: md.current } };
    const other = (w: Who): Who => (w === "a" ? "d" : "a");
    const say = (w: Who, text: string, until: number) => { s.say[w] = text; s.until[w] = until; };
    const sizeOf = (w: Who) => sides[w].mo.track?.size || 1;
    // (a thrown model as big as it was in the hand: gear.ts heldScale; the net spread open is drawn in metres)
    const heldOf = (w: Who) => { const t = sides[w].f.toss; return t && t.flies !== "net" ? heldScale(t.flies) : 0.85; };
    // (where a figure's part is: its tracker's, or about where it stands until it has been drawn)
    const point = (w: Who, part: "muzzle" | "hand" | "chest" | "knees" | "feet" | "hips" | "head"): THREE.Vector3 => {
      const tr = sides[w].mo.track;
      if (tr && tr.at >= 0 && tr[part]) return tr[part].clone();
      return new THREE.Vector3(0, { muzzle: 0.9, hand: 0.9, chest: 0.85, knees: 0.3, feet: 0.05, hips: 0.55, head: 1.2 }[part], ((w === "a" ? -1 : 1) * gap) / 2);
    };
    // (one with a gun or a bow aims it at the other: the figure brings its muzzle onto the chest, limbs.ts aimStep, gunArms; down its sights unless
    // the address says `ads=0`, when it is held ready, the stock in the shoulder)
    for (const who of ["a", "d"] as const) {
      const me = sides[who];
      me.mo.aimAt = me.f.use === "fire" ? (me.mo.aimAt ?? new THREE.Vector3()).copy(point(who === "a" ? "d" : "a", "chest")) : null;
      me.mo.ads = me.f.use === "fire" && SIGHTS ? 1 : 0;
    }
    // A thrown weapon comes down: what it does, by how the one it was thrown at answered
    const land = (who: Who, toss: Toss, outcome: string, from: THREE.Vector3, at: THREE.Vector3, t: number) => {
      const vw = other(who);
      const me = sides[who];
      const you = sides[vw];
      const dir = at.clone().sub(from).setY(0).normalize();
      const yaw = Math.atan2(dir.x, dir.z);
      if (outcome === "blast" || outcome === "cover") {
        s.boom = { at: at.clone(), start: t, size: sizeOf(who) };
        if (outcome === "blast") { you.mo.blastAt = t; say(vw, "is caught in the blast", t + 1); }
        else say(vw, "keeps down out of the blast", t + 1);
      } else if (outcome === "caught") {
        const free = t + BOUND.fall + HELD_FOR;
        you.mo.bound = { at: t, how: toss.snare!, until: free };
        s.caught.push({ who: vw, how: toss.snare!, until: free });
        say(vw, toss.snare === "legs" ? "its legs are bound: it falls, and struggles" : "the net wraps it: it goes down, and struggles", free);
        s.todo.push({ at: free, run: (u) => { s.lying.push({ who, at: point(vw, toss.snare === "legs" ? "feet" : "hips").setY(0.03), yaw, until: u + 1.8 }); say(vw, "frees itself, and gets up", u + BOUND.rise); } });
      } else if (outcome === "hit") {
        you.mo.hitAt = t;
        if (!toss.returns) s.stuck.push({ who: vw, dir, until: t + 1.4 });
        say(vw, toss.returns ? "is struck" : "is struck: it sticks", t + 0.9);
      } else if (outcome === "blocked" || outcome === "cut") {
        if (!toss.returns) s.lying.push({ who, at: at.clone().addScaledVector(dir, -0.35).setY(0.03), yaw: yaw + 0.8, until: t + 1.8 });
        say(vw, outcome === "cut" ? "cuts it down out of the air" : "knocks it aside", t + 0.9);
      } else if (outcome === "miss" && !toss.returns) s.lying.push({ who, at: at.clone().setY(0.03), yaw, until: t + 1.8 });
      // ("returning": back to the hand that threw it, which catches it; else another is drawn)
      if (toss.returns) {
        const back = t + at.distanceTo(point(who, "hand")) / SPEED[toss.style];
        s.flights.push({ who, kind: "item", from: at.clone(), to: point(who, "hand"), start: t, end: back, arc: 0.15, home: who });
        s.todo.push({ at: back, run: (u) => { me.mo.empty = false; say(who, "catches it as it comes back", u + 0.8); } });
      } else if (!toss.grenade) s.todo.push({ at: t + 0.7, run: () => { me.mo.empty = false; } });
    };
    // One attack now: what the hands do, when it lands, what the other does about it; the time it is all over
    const strike = (who: Who): number => {
      const vw = other(who);
      const me = sides[who];
      const you = sides[vw];
      const canBlock = you.f.saber || you.f.use === "swing" || !!you.arm.shield;
      const stands = reply === "parry" || reply === "guard" || reply === "trade";
      const ducks = reply === "cover" || reply === "prone";
      if (me.f.use === "throw" && me.f.toss) {
        const toss = me.f.toss;
        const wind = WIND[toss.style];
        me.mo.act = "throw";
        me.mo.actAt = now;
        me.mo.actFor = wind;
        me.mo.throwing = toss.style;
        // (a blade cuts a net or a bolas down: they are hurt only by melee weapons; a blade or a shield turn a dart or a chakram)
        const outcome = toss.grenade ? (ducks ? "cover" : "blast") : ducks ? "miss" : toss.snare ? (stands && you.f.use === "swing" ? "cut" : "caught") : stands && canBlock ? "blocked" : "hit";
        const speed = SPEED[toss.style];
        const est = wind + gap / speed;
        if (ducks) s.wins.push({ who: vw, from: now + wind * 0.6, to: now + est + (reply === "prone" ? 1.4 : 1.0), what: reply === "prone" ? "prone" : "crouch" });
        if (outcome === "blocked") s.wins.push({ who: vw, from: now + est - 0.4, to: now + est + 0.4, what: "block" });
        if (outcome === "cut") s.todo.push({ at: now + est - 0.32, run: (t) => { if (you.f.saber) { you.mo.style = you.arm.form; you.mo.kit = you.f.kit; } beginSwing(you.mo, t); } });
        say(who, toss.grenade ? "slings a grenade" : { twirl: "whirls it overhead and lets fly", cast: "casts the net", disc: "skims it flat", flick: "flicks it", overhand: "throws it" }[toss.style], now + est + 0.3);
        // (it leaves the hand as the arm comes through)
        s.todo.push({ at: now + wind, run: (t) => {
          const from = point(who, "hand");
          // (a grenade at the feet, a bolas at the legs, a net at the chest, a dart or a chakram below the arms, where it is seen to strike)
          const aim = toss.grenade ? point(vw, "feet") : toss.snare === "legs" ? point(vw, "knees").lerp(point(vw, "feet"), 0.5) : toss.snare ? point(vw, "chest") : point(vw, "chest").lerp(point(vw, "hips"), 0.35);
          let to = aim;
          if (outcome === "miss") to = aim.clone().addScaledVector(aim.clone().sub(from).setY(0).normalize(), 1.4).setY(0.04);
          const end = t + from.distanceTo(to) / speed;
          s.flights.push({ who, kind: "item", from, to, start: t, end, arc: toss.grenade ? 0.55 : toss.style === "cast" ? 0.3 : toss.style === "twirl" ? 0.18 : 0.04 });
          if (!toss.grenade) me.mo.empty = true;
          s.todo.push({ at: end, run: (u) => land(who, toss, outcome, from, to, u) });
        } });
        return now + est + (outcome === "caught" ? BOUND.fall + HELD_FOR + BOUND.rise + 0.4 : toss.returns ? gap / speed + 0.9 : 1.3);
      }
      // (2026-12-05, the user: the fighters here "are static": a turn is a run of blows, a gun's burst or a few moves of a combo running one into the
      // next, each met as it lands)
      // The answer to one blow: a blade meets it with its guard moves (limbs.ts parryBlow: the form's own, a double blade's spins), a shield is raised to
      // it, else it is taken
      const answer = (impact: number): string => {
        if (reply === "cover") { s.wins.push({ who: vw, from: impact - 0.6, to: impact + 0.9, what: "crouch" }); return "ducks into cover"; }
        if (reply === "prone") { s.wins.push({ who: vw, from: impact - 0.6, to: impact + 1.1, what: "prone" }); return "drops to the ground"; }
        if (reply === "guard" && canBlock) return "holds its guard";
        if ((reply === "parry" || reply === "trade") && canBlock) {
          if (you.f.saber || you.f.use === "swing") { parryBlow(you.mo, impact); return you.f.saber ? "parries it" : "turns it with its weapon"; }
          s.wins.push({ who: vw, from: impact - 0.4, to: impact + 0.35, what: "block" });
          return "raises its shield to meet it";
        }
        you.mo.hitAt = impact;
        return "takes it";
      };
      let end = now + 1.1;
      if (me.f.use === "fire") {
        // (a burst: the gun's shots one after another, each with its kick, each bolt met or taken as it lands)
        const shots = me.f.arrow ? 1 : 3;
        for (let i = 0; i < shots; i++) {
          const at = now + i * 0.42;
          const fire = (t: number) => {
            me.mo.firedAt = t;
            me.mo.kick = kickOf(me.arm.weapon, 0);
            const from = point(who, "muzzle");
            const to = point(vw, "chest");
            const impact = t + 0.06 + from.distanceTo(to) / 14;
            s.flights.push({ who, kind: me.f.arrow ? "arrow" : "bolt", from, to, start: t + 0.04, end: impact, arc: 0 });
            say(who, `fires (kick ${me.mo.kick.toFixed(2)})${shots > 1 ? `, ${i + 1} of ${shots}` : ""}`, impact + 0.3);
            say(vw, answer(impact), impact + 0.5);
          };
          if (i === 0) fire(now); else s.todo.push({ at, run: fire });
          end = at + 0.06 + gap / 14 + 0.9;
        }
        return end;
      }
      if (me.f.use === "swing") {
        // (a few moves of the combo, each begun as the last runs out, as a fighter chains them)
        if (me.f.saber) { me.mo.style = me.arm.form; me.mo.kit = me.f.kit; }
        const set = me.f.saber ? styleFor(me.f.kit, me.arm.form) : me.f.hand === "pike" || me.f.hand === "staff" ? POLE : MELEE;
        const seed = personaSeed(FIGURE_NAMES[me.f.saber ? "saber" : "other"][who]);
        beginSwing(me.mo, now);
        const combo = comboOf(set, me.mo, seed);
        const first = me.mo.chain ?? 0;
        const count = Math.min(combo.length, me.f.saber ? 4 : 3);
        let at = now;
        for (let i = 0; i < count; i++) {
          const mv = combo[(first + i) % combo.length];
          const dur = moveSeconds(set, mv);
          const go = (t: number) => {
            if (i > 0) beginSwing(me.mo, t);
            const impact = t + mv.keys[mv.hit][0] * dur;
            say(who, `${mv.name} (${mv.kind})${count > 1 ? `, ${i + 1} of ${count}` : ""}`, t + dur);
            // (the Force is not parried: it throws back the one it reaches)
            if (mv.kind === "force") { you.mo.hitAt = impact; say(vw, "is thrown back by the Force", impact + 0.6); }
            else say(vw, answer(impact), impact + 0.6);
          };
          if (i === 0) go(now); else s.todo.push({ at, run: go });
          end = at + dur + 0.5;
          at += dur * 0.82;
        }
        return end;
      }
      say(who, "carries it: no strike animation for this weapon", now + 1);
      return end;
    };
    // What is due
    const due = s.todo.filter((j) => j.at <= now);
    s.todo = s.todo.filter((j) => j.at > now);
    for (const j of due) j.run(now);
    if (now >= s.next.at) {
      const done = strike(s.next.who);
      s.next = { who: reply === "trade" ? other(s.next.who) : "a", at: done + 0.4 };
    }
    s.wins = s.wins.filter((w) => w.to > now);
    const lines: string[] = [];
    for (const who of ["a", "d"] as const) {
      const { arm, f, mo } = sides[who];
      mo.ready = true;
      if (f.saber) { mo.style = arm.form; mo.kit = f.kit; }
      const down = !!mo.bound && now < mo.bound.until + BOUND.rise;
      const on = down ? [] : s.wins.filter((w) => w.who === who && now >= w.from);
      mo.blocking = !down && ((reply === "guard" && who === "d") || on.some((w) => w.what === "block"));
      mo.posture = on.some((w) => w.what === "prone") ? 2 : on.some((w) => w.what === "crouch") ? 1 : 0;
      lines.push(`${who === "a" ? "Attacker" : "Defender"} (${arm.species}, ${arm.weapon || "unarmed"}): ${now < s.until[who] ? s.say[who] : mo.blocking ? "in its guard" : "ready"}`);
    }
    if (caption.current) caption.current.textContent = lines.join("\n");
    // What is in the air: a bolt along its way; a thrown weapon on its arc, turning as it flies (a bolas and a chakram spinning flat, a dart point first,
    // a net opening and facing the way it goes, a grenade tumbling); one coming back follows the hand it is coming to
    s.flights = s.flights.filter((fl) => now < fl.end + 0.05);
    const live = { a: undefined as Flight | undefined, d: undefined as Flight | undefined };
    let shot: Flight | undefined;
    for (const fl of s.flights) if (now >= fl.start) { if (fl.kind === "bolt" || fl.kind === "arrow") shot = fl; else live[fl.who] = fl; }
    for (const [m, kind] of [[bolt.current, "bolt"], [arrow.current, "arrow"]] as const) {
      if (!m) continue;
      m.visible = shot?.kind === kind;
      if (shot?.kind === kind) {
        const k = Math.min(1, (now - shot.start) / (shot.end - shot.start));
        m.position.lerpVectors(shot.from, shot.to, k);
        m.lookAt(shot.to);
        if (kind === "bolt") { boltGlow.at.copy(m.position); boltGlow.seen = now; }
      }
    }
    for (const who of ["a", "d"] as const) {
      const g = flying[who].current;
      const fl = live[who];
      if (!g) continue;
      g.visible = !!fl;
      if (!fl) continue;
      if (fl.home) fl.to.copy(point(fl.home, "hand"));
      const k = Math.min(1, (now - fl.start) / Math.max(0.01, fl.end - fl.start));
      g.position.lerpVectors(fl.from, fl.to, k);
      g.position.y += fl.arc * 4 * k * (1 - k);
      const toss = sides[who].f.toss;
      const size = heldOf(who) * sizeOf(who);
      const tt = now - fl.start;
      g.rotation.set(0, 0, 0);
      g.scale.setScalar(size);
      if (toss?.grenade) g.rotation.set(tt * 9, 0, tt * 6);
      else if (toss?.style === "flick") g.lookAt(FLY.copy(fl.to).sub(fl.from).add(g.position));
      else if (toss?.style === "cast") {
        g.quaternion.setFromUnitVectors(UP, FLY.copy(fl.to).sub(fl.from).normalize());
        g.scale.setScalar(size * (0.3 + 0.7 * Math.min(1, k / 0.5)));
      } else if (toss?.style === "disc") g.rotation.set(0.12, tt * 28, 0);
      else if (toss?.style === "twirl") g.rotation.set(0, tt * 22, 0);
    }
    // A net or a bolas on the one it caught: the bolas round the ankles along the legs, the net from the knees over the head
    s.caught = s.caught.filter((c) => now < c.until);
    for (const who of ["a", "d"] as const) {
      const g = binds[who].current;
      if (!g) continue;
      const c = s.caught.find((x) => x.who === who);
      g.visible = !!c;
      if (!c) continue;
      const size = 0.85 * sizeOf(other(who));
      if (c.how === "legs") {
        const feet = point(who, "feet");
        g.position.copy(feet);
        g.quaternion.setFromUnitVectors(UP, point(who, "knees").sub(feet).normalize());
        g.scale.setScalar(size);
      } else {
        const knees = point(who, "knees");
        const along = point(who, "head").sub(knees);
        g.position.copy(knees);
        g.quaternion.setFromUnitVectors(UP, along.clone().normalize());
        g.scale.set(size, along.length() * 1.08, size);
      }
    }
    // A dart in the one it struck, at the chest, along the way it came
    s.stuck = s.stuck.filter((x) => now < x.until);
    for (const who of ["a", "d"] as const) {
      const g = stuck[who].current;
      if (!g) continue;
      const x = s.stuck.find((y) => y.who === who);
      g.visible = !!x;
      if (!x) continue;
      const chest = point(who, "chest").lerp(point(who, "hips"), 0.35);
      g.position.copy(chest).addScaledVector(x.dir, -0.03);
      g.lookAt(FLY.copy(chest).add(x.dir));
      g.scale.setScalar(heldOf(other(who)) * sizeOf(other(who)));
    }
    // What lies where it fell (the latest of each)
    s.lying = s.lying.filter((l) => now < l.until);
    for (const who of ["a", "d"] as const) {
      const g = lying[who].current;
      if (!g) continue;
      const l = [...s.lying].reverse().find((y) => y.who === who);
      g.visible = !!l;
      if (!l) continue;
      g.position.copy(l.at);
      g.rotation.set(0, l.yaw, 0);
      const size = heldOf(who) * sizeOf(who);
      // (a net thrown off lies in a heap)
      if (sides[who].f.toss?.flies === "net") g.scale.set(size * 0.6, size * 0.25, size * 0.6);
      else g.scale.setScalar(size);
    }
    // A grenade's burst: grown from nothing over a third of a second, then gone
    if (boom.current) {
      const b = s.boom;
      const k = b ? (now - b.start) / 0.4 : 1;
      boom.current.visible = !!b && k >= 0 && k < 1;
      if (b && k >= 0 && k < 1) {
        boom.current.position.copy(b.at).setY(0.25 * b.size);
        boom.current.scale.setScalar(b.size * (0.25 + 0.75 * Math.sin((k * Math.PI) / 2)) * (k > 0.75 ? 1 - (k - 0.75) * 2 : 1));
      }
    }
  });
  const label = (arm: Arm) => `${arm.species}\n${arm.weapon || "unarmed"}${arm.shield ? `\n${arm.shield}` : ""}`;
  return (
    <>
      <group position={[0, 0, -gap / 2]}>
        <MotionContext.Provider value={ma}><Fighter arm={a} facts={fa} who="a" /></MotionContext.Provider>
        <Label at={[0, 1.8, 0]} text={label(a)} />
      </group>
      <group position={[0, 0, gap / 2]} rotation={[0, Math.PI, 0]}>
        <MotionContext.Provider value={md}><Fighter arm={d} facts={fd} who="d" /></MotionContext.Provider>
        <group rotation={[0, Math.PI, 0]}><Label at={[0, 1.8, 0]} text={label(d)} /></group>
      </group>
      <mesh ref={bolt} visible={false}><boxGeometry args={[0.025, 0.025, 0.32]} /><meshBasicMaterial color="#ff5a3c" /></mesh>
      <group ref={arrow} visible={false}><ItemModel model={ARROW.model} scale={ARROW.scale} /></group>
      {(["a", "d"] as const).map((who) => {
        const mine = (who === "a" ? fa : fd).toss;
        const theirs = (who === "a" ? fd : fa).toss;
        return (
          <group key={who}>
            <group ref={flying[who]} visible={false}><Thrown model={mine?.flies} spread /></group>
            <group ref={lying[who]} visible={false}><Thrown model={mine?.grenade ? undefined : mine?.flies} spread /></group>
            <group ref={binds[who]} visible={false}>{theirs?.snare === "legs" ? <Model id="clash:bolas-wrap" build={buildBolasWrap} shadow={false} /> : theirs?.snare === "body" ? <Model id="clash:net-sack" build={buildNetSack} shadow={false} /> : null}</group>
            <group ref={stuck[who]} visible={false}><Thrown model={theirs && !theirs.returns && !theirs.snare && !theirs.grenade ? theirs.flies : undefined} /></group>
          </group>
        );
      })}
      <group ref={boom} visible={false}><Model id="clash:blast" build={buildBlast} shadow={false} /></group>
    </>
  );
}
// (on a tall, narrow screen the camera stands back until both fighters are in the width; the view is then the user's to turn and zoom)
function ClashCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    // (a view asked for in the address, `cam`, is kept)
    if (new URLSearchParams(window.location.search).get("cam")) return;
    const k = Math.max(1, 1.2 / (size.width / Math.max(1, size.height)));
    camera.position.set(6.8 * k, 1.6 * k, 0.4 * k);
  }, [camera, size.width, size.height]);
  return null;
}
function Clash({ cfg, caption }: { cfg: ClashConfig; caption: { current: HTMLDivElement | null } }) {
  const { a, d, reply } = cfg;
  const fa = factsOf(a.weapon);
  const fd = factsOf(d.weapon);
  // (two sabers meet with the guard moves of their forms, as in saberCombo; any other pair is an Exchange, started afresh at any change)
  if (fa.saber && fd.saber && (reply === "parry" || reply === "guard" || reply === "hit" || reply === "trade")) {
    return <SaberDuel duel={{ a: { kit: fa.kit, style: a.form }, d: { kit: fd.kit, style: d.form }, mode: reply, pick: "all" }} caption={caption} species={{ a: a.species, d: d.species }} />;
  }
  return <Exchange key={JSON.stringify(cfg)} a={a} d={d} reply={reply} caption={caption} />;
}
const CLASH_FIELD = { background: "#101826", color: "#e6edf6", border: "1px solid #3a4a63", borderRadius: 4, padding: "3px 6px", fontSize: 13, minWidth: 0, flex: 1 } as const;
const CLASH_STEP = { background: "#1a2638", color: "#e6edf6", border: "1px solid #3a4a63", borderRadius: 4, padding: "1px 8px", fontSize: 14, cursor: "pointer" } as const;
// A dropdown with a button each side to step to the one before and the one after (a hundred and forty species and two hundred weapons are quicker to go through so)
function Pick({ label, value, steps, onChange, children }: { label: string; value: string; steps: string[]; onChange: (v: string) => void; children: ReactNode }) {
  const go = (by: number) => onChange(steps[(steps.indexOf(value) + by + steps.length) % steps.length]);
  return (
    <div style={{ display: "flex", gap: 4, alignItems: "center", marginBottom: 4 }}>
      <button type="button" aria-label={`Previous ${label}`} style={CLASH_STEP} onClick={() => go(-1)}>‹</button>
      <select aria-label={label} style={CLASH_FIELD} value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
      <button type="button" aria-label={`Next ${label}`} style={CLASH_STEP} onClick={() => go(1)}>›</button>
    </div>
  );
}
function ClashSide({ title, arm, put, unarmedOk }: { title: string; arm: Arm; put: (a: Arm) => void; unarmedOk?: boolean }) {
  const facts = factsOf(arm.weapon);
  return (
    <div style={{ flex: "1 1 260px", minWidth: 0 }}>
      <b>{title}</b>
      <Pick label={`${title} species`} value={arm.species} steps={ALL_SPECIES} onChange={(species) => put({ ...arm, species })}>{ALL_SPECIES.map((s) => <option key={s} value={s}>{s}</option>)}</Pick>
      <Pick label={`${title} weapon`} value={arm.weapon} steps={unarmedOk ? ["", ...WEAPON_STEPS] : WEAPON_STEPS} onChange={(weapon) => put({ ...arm, weapon })}>
        {unarmedOk && <option value="">Unarmed</option>}
        {WEAPON_GROUPS.map((g) => <optgroup key={g.kind} label={g.label}>{g.names.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>)}
      </Pick>
      <div style={{ display: "flex", gap: 4, alignItems: "center", marginBottom: 4 }}>
        <select aria-label={`${title} shield`} style={CLASH_FIELD} value={arm.shield} onChange={(e) => put({ ...arm, shield: e.target.value })}><option value="">No shield</option>{SHIELDS.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        {facts.saber && <select aria-label={`${title} form`} style={CLASH_FIELD} value={arm.form} onChange={(e) => put({ ...arm, form: e.target.value as SaberStyle })}>{SABER_STYLES.map((s) => <option key={s} value={s}>{FORM_LABELS[s]}</option>)}</select>}
      </div>
    </div>
  );
}
function ClashPanel({ cfg, set, caption }: { cfg: ClashConfig; set: (c: ClashConfig) => void; caption: { current: HTMLDivElement | null } }) {
  // (folded away at first on a phone, where the controls are most of the screen)
  const [open, setOpen] = useState(() => window.innerWidth >= 600);
  // (the address is kept to the choices, so that a view can be sent)
  const change = (c: ClashConfig) => {
    set(c);
    const q = new URLSearchParams(window.location.search);
    q.set("section", "clash");
    q.set("as", c.a.species); q.set("aw", c.a.weapon); q.set("ah", c.a.shield); q.set("af", c.a.form);
    q.set("ds", c.d.species); q.set("dw", c.d.weapon); q.set("dh", c.d.shield); q.set("df", c.d.form);
    q.set("reply", c.reply);
    window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
  };
  return (
    <div style={{ position: "absolute", top: 8, left: 8, zIndex: 10, background: "rgba(10,14,22,0.88)", color: "#e6edf6", font: "13px system-ui, sans-serif", padding: 10, borderRadius: 8, width: "min(640px, calc(100% - 16px))", boxSizing: "border-box" }}>
      <button type="button" aria-label="Show or hide the controls" style={{ ...CLASH_STEP, marginBottom: 6 }} onClick={() => setOpen(!open)}>{open ? "Hide controls" : "Controls"}</button>
      {open && <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <ClashSide title="Attacker" arm={cfg.a} put={(a) => change({ ...cfg, a })} />
        <ClashSide title="Defender" arm={cfg.d} put={(d) => change({ ...cfg, d })} unarmedOk />
      </div>}
      {open && <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "2px 0 6px" }}>
        <b>Answer</b>
        <select aria-label="How the defender answers" style={CLASH_FIELD} value={cfg.reply} onChange={(e) => change({ ...cfg, reply: e.target.value as Reply })}>{REPLIES.map((r) => <option key={r} value={r}>{REPLY_LABELS[r]}</option>)}</select>
      </div>}
      <div ref={caption} style={{ whiteSpace: "pre-wrap", color: "#facc15", minHeight: 36 }} />
    </div>
  );
}

// A droideka (one model that folds onto its wheel: models.tsx Droideka) circling at a run, so it is rolled up, with another standing in a fight
// beside it, and one that walks to and fro in the middle, stopping at each end to unfold (`?section=droideka&cam=0,3,6&look=0,0.4,0`)
function Circler({ radius, speed, children }: { radius: number; speed: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!g.current) return;
    const a = (clock.getElapsedTime() * speed) / radius;
    g.current.position.set(Math.sin(a) * radius, 0, Math.cos(a) * radius);
    g.current.rotation.y = a + Math.PI / 2;
  });
  return <group ref={g}>{children}</group>;
}
function Droidekas() {
  return (
    <>
      <Circler radius={2.6} speed={3}><Figure kind="droid" ring={SIDE_COLORS.hostile} name="Destroyer Droid" creature="droid" /></Circler>
      <group position={[-0.9, 0, 0]}><Figure kind="droid" ring={SIDE_COLORS.hostile} name="Destroyer Droid" creature="droid" fighting /></group>
      <Pacer z={1.4} speed={0.5}><Figure kind="droid" ring={SIDE_COLORS.hostile} name="Destroyer Droid" creature="droid" /></Pacer>
    </>
  );
}

// The droids of the stat blocks side by side with a person at each end of a row (2026-11-04, the user: "a deep analysis of the scales of droids"), by the
// size the book gives them: the smallest in front, the Huge machines behind. `?section=scale&cam=0,6,26&look=0,1,6`
const SCALE_ROWS: { gap: number; z: number; droids: [string, string][] }[] = [
  { gap: 1.3, z: 0, droids: [["DRK-1 Tracker Droid", "Tiny"], ["Pistoeka sabotage droid", "Tiny"], ["BB Series Astromech Droid", "Small"], ["R2 Series Astromech Droid", "Small"], ["C1 Series Astromech Droid", "Small"], ["Gonk Droid", "Small"], ["DUM-Series PIT Droid", "Small"], ["GH-7 Medical Analysis Unit", "Small"]] },
  { gap: 1.3, z: 2.4, droids: [["3P0 Series", "Medium"], ["B1 Series, B1-A", "Medium"], ["BX Series, BX-A", "Medium"], ["T-Series Tactical Droid", "Medium"], ["B2 Series, B2-A", "Medium"], ["IG Series, Model 88", "Medium"], ["HK Series, HK-47", "Medium"], ["KX-Series Security Droid", "Medium"], ["Junk Droid", "Medium"]] },
  { gap: 2.2, z: 5.6, droids: [["Destroyer Droid", "Large"], ["DSD1 Dwarf Spider Droid", "Large"], ["JK-13 Security Droid", "Large"], ["Viper Probe Droid", "Large"]] },
  { gap: 4.2, z: 11, droids: [["Hyena-Class Bomber", "Huge"], ["Vulture-Class Droid", "Huge"], ["NR-N99 Persuader-Class Enforcer", "Huge"], ["IG-227 Hailfire-Class Droid", "Huge"], ["Junk Behemoth", "Huge"]] },
];
function Scale() {
  return (
    <>
      {SCALE_ROWS.map((row) => (
        <Rows key={row.z} z={row.z} items={[["Citizen", ""], ...row.droids]} per={row.droids.length + 1} gap={row.gap} name={([n]) => n.replace(/ Series| Droid|,.*$/g, "")} draw={([n, size]) => size
          ? <Figure kind="droid" ring={SIDE_COLORS.hostile} name={n} creature="droid" size={size} large={/large|huge/i.test(size)} />
          : <Figure kind="humanoid" ring={SIDE_COLORS.neutral} name={n} role="civilian" species="Human" />} />
      ))}
    </>
  );
}

// The war machines at the size of their stat blocks (2026-11-04; the user: "you missed the AAT, AT-AT, AT-ST and others"), a person beside the small ones,
// the walkers and the hailfire pacing on their own tracks: `?section=machines&cam=0,10,40&look=0,4,-8`
function Strider({ z, speed, span, children }: { z: number; speed: number; span: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!g.current) return;
    // (span 0: standing where it is, facing +x)
    const p = span ? (clock.getElapsedTime() * speed) % (4 * span) : 0;
    g.current.position.set(!span ? 0 : p < 2 * span ? -span + p : span - (p - 2 * span), 0, z);
    g.current.rotation.y = p < 2 * span ? Math.PI / 2 : -Math.PI / 2;
  });
  return <group ref={g}>{children}</group>;
}
const MACHINES: [string, string][] = [["Hidden Turret", "Medium"], ["Auto-Turret", "Medium"], ["Ax-108 Sentry Gun", "Medium"], ["B'omarr Brain Walker", "Medium"], ["1.4 FD P-Tower Turret", "Large"], ["LR1K Sonic Cannon", "Large"], ["DF.9 Anti-Infantry Turret", "Large"], ["74-Z Speeder Bike", "Large"]];
function Machines({ hold }: { hold?: boolean }) {
  const fig = (name: string, size: string) => <Figure kind="droid" ring={SIDE_COLORS.hostile} name={name} creature="construct" size={size} />;
  return (
    <>
      <Rows z={0} items={[["Citizen", ""], ...MACHINES]} per={9} gap={4} name={([n]) => n} draw={([n, size]) => size ? fig(n, size) : <Figure kind="humanoid" ring={SIDE_COLORS.neutral} name={n} role="civilian" species="Human" />} />
      <Strider z={6} speed={4} span={hold ? 0 : 9}><Figure kind="droid" ring={SIDE_COLORS.hostile} name="IG-227 Hailfire-Class Droid" creature="droid" size="Huge" /></Strider>
      <Strider z={-6} speed={2} span={hold ? 0 : 9}>{fig("AT-RT", "Large")}</Strider>
      <Strider z={-14} speed={3} span={hold ? 0 : 10}>{fig("AT-ST", "Huge")}</Strider>
      <Strider z={-30} speed={5} span={hold ? 0 : 16}>{fig("AAT", "Huge")}</Strider>
      <Strider z={-44} speed={4} span={hold ? 0 : 16}>{fig("TX-225 Occupier Tank", "Huge")}</Strider>
      <Strider z={-64} speed={5} span={hold ? 0 : 22}>{fig("AT-TE", "Gargantuan")}</Strider>
      <Strider z={-100} speed={5} span={hold ? 0 : 30}>{fig("AT-AT", "Gargantuan")}</Strider>
    </>
  );
}

function Walk() {
  const people: [string, string, string][] = [["Navy Trooper", "trooper", "Human"], ["Zara", "merchant", "Twi'lek"], ["Kel", "scout", "Wookiee"], ["Mira", "player", "Human"]];
  return (
    <>
      {people.map(([name, role, species], i) => (
        <Pacer key={name} z={i * 1.6 - 2.4} speed={1}>
          <Figure kind={role === "player" ? "player" : "humanoid"} ring={SIDE_COLORS.neutral} name={name} role={role} species={species} />
        </Pacer>
      ))}
      <Pacer z={4.2} speed={1}><Figure kind="droid" ring={SIDE_COLORS.hostile} name="R2 Series Astromech Droid" /></Pacer>
      <Pacer z={5.8} speed={1}><Figure kind="beast" ring={SIDE_COLORS.hostile} name="Dewback, Adult" creature="beast" /></Pacer>
      {/* The gaits (2026-10-26): a BB unit rolls under its head, a droideka rolls up to run and unfolds at each end, a battle droid walks,
          a probe floats; a bantha and a tauntaun trot, an acklay goes on its legs in threes, a mynock beats its wings */}
      {([["droid", "BB Series Astromech Droid"], ["droid", "Destroyer Droid"], ["battledroid", "B1 Series Battle Droid"], ["droid", "Probe Droid"], ["beast", "Bantha"], ["beast", "Tauntaun"], ["beast", "Acklay"], ["beast", "Mynock"]] as const).map(([kind, name], i) => (
        <Pacer key={name} z={7.4 + i * 1.7} speed={0.8 + (i % 3) * 0.1}>
          <Figure kind={kind} ring={SIDE_COLORS.hostile} name={name} creature={kind === "beast" ? "beast" : "droid"} large={/bantha|acklay/i.test(name)} />
        </Pacer>
      ))}
      {/* The droid machines at their size (2026-11-04): a hailfire rolls on its two wheels, a vulture steps on its wings, a persuader glides on its
          treads, a probe floats (`?section=walk&cam=0,6,-24&look=0,1,-6`) */}
      {([["IG-227 Hailfire-Class Droid", "Huge"], ["Vulture-Class Droid", "Huge"], ["NR-N99 Persuader-Class Enforcer", "Huge"], ["Viper Probe Droid", "Large"]] as const).map(([name, size], i) => (
        <Pacer key={name} z={-5 - i * 4.5} speed={1.2 - i * 0.1}>
          <Figure kind="droid" ring={SIDE_COLORS.hostile} name={name} creature="droid" size={size} large />
        </Pacer>
      ))}
      {/* The undulating bodies (2026-11-04): serpents slither, a krayt dragon's six legs step, a lizard and a monkey-lizard crawl, a kaadu's tail
          lashes, a hutt talks with its hands (`?section=walk&cam=0,3,24&look=0,0,20`) */}
      {([["beast", "Opee Sea Killer"], ["beast", "Exogorth"], ["beast", "Krayt Dragon"], ["beast", "Snake"], ["beast", "Ysalamir"], ["beast", "Monkey-lizard"], ["beast", "Kaadu"], ["beast", "Dewback"], ["hutt", "Hutt"]] as const).map(([kind, name], i) => (
        <Pacer key={name} z={21 + i * 1.9} speed={0.7 + (i % 3) * 0.1}>
          <Figure kind={kind} ring={SIDE_COLORS.hostile} name={name} creature="beast" large={/krayt|exogorth|opee|hutt/i.test(name)} />
        </Pacer>
      ))}
    </>
  );
}

// A Sabacc table with the people who play at it (2026-10-27): the croupier deals, the players hold their cards and now and then draw, bet,
// think, call or fold, and one gets up and sits down again to show the standing and the sitting. `?section=table`; `?hold=1` freezes the gestures.
const PLAYERS: { name: string; role: string; species: string; shots: Shot[] }[] = [
  { name: "Vex the croupier", role: "croupier", species: "Human", shots: [] },
  { name: "Dax", role: "gambler", species: "Rodian", shots: ["draw", "bet", "think", "call"] },
  { name: "Mira", role: "smuggler", species: "Twi'lek", shots: ["think", "draw", "fold"] },
  { name: "Gor", role: "patron", species: "Wookiee", shots: ["bet", "draw", "call"] },
];
function Seated({ at, face, who, index, cycle }: { at: [number, number]; face: number; who: (typeof PLAYERS)[number]; index: number; cycle: boolean }) {
  const seat = useRef<SeatState>({ ...seatState(), sit: true, act: who.role === "croupier" ? "deal" : "hold", cards: who.role === "croupier" ? 0 : 2 });
  const key = useRef(0);
  useFrame(({ clock }) => {
    if (!cycle) return;
    const t = clock.elapsedTime + index * 1.7;
    // one gets up and sits down again, slowly, to show the standing (Gor)
    if (who.name === "Gor") seat.current.sit = Math.floor(t / 4) % 2 === 0;
    // a gesture every few seconds
    if (who.shots.length) {
      const n = Math.floor(t / 3.2);
      if (n !== key.current) { key.current = n; seat.current.shot = who.shots[n % who.shots.length]; seat.current.shotKey = n; }
    }
  });
  return (
    <group position={[at[0], 0, at[1]]} rotation={[0, face, 0]}>
      <Figure kind="humanoid" ring={SIDE_COLORS.neutral} name={who.name} role={who.role} species={who.species} seat={seat} />
    </group>
  );
}
function Table({ cycle }: { cycle: boolean }) {
  const stools = stoolsOf("Sabacc table", 2, 2);
  return (
    <group position={[0, 0, 4]}>
      <group position={[-1, 0, -1]}><Furniture name="Sabacc table" w={2} h={2} seed={3} /></group>
      {PLAYERS.map((who, i) => <Seated key={who.name} at={[stools[i].x - 1, stools[i].y - 1]} face={stools[i].face} who={who} index={i} cycle={cycle} />)}
    </group>
  );
}

// ?section=boards&game=dejarik|pazaak|sabacc (2026-12-28): a whole game played on the table the map sets up for it, under its camera, with its panel
function Boards() {
  const on = useBoard((s) => !!s.view);
  return on ? <><BoardTable at={[0, 0.6, 0]} r={0.46} stand={0.6} ways={[0, Math.PI]} /><BoardRig at={[0, 0.6, 0]} way={0} r={0.46} /></> : null;
}
function BoardPanel({ game }: { game: string }) {
  const [done, setDone] = useState("");
  const end = (paid: number, won: boolean) => setDone(`${won ? "Won" : "Lost"}, paid ${paid}`);
  return (
    <div className="pointer-events-none fixed bottom-2 left-2 right-2 z-[55] flex justify-end md:left-auto md:w-[460px]" style={{ maxHeight: "95vh" }}>
      {done ? <b data-testid="boards-done">{done}</b> : game === "pazaak" ? <PazaakGame player="You" rival="Dax" stake={50} onDone={end} /> : game === "sabacc" ? <SabaccTable place="the gallery" player="You" opponents={[{ id: "a", name: "Dax" }]} unit={5} trained onClose={(chips) => end(chips, chips > BUY_IN_CHIPS)} /> : <DejarikGame player="You" rival="Dax" stake={50} onDone={end} />}
    </div>
  );
}
// ?section=pit[&day=6][&bout=0..4][&from=0..29] (2026-12-28): a bout of an arena's weekend card on its floor, by the clock, a minute a second, from the minute given
function PitFloor({ day, bout, from }: { day: number; bout: number; from: number }) {
  const [match, setMatch] = useState<Match | null>(null);
  useEffect(() => {
    void import("@shared/data/sw5e/monsters.json").then((m) => setMatch(cardFor({ id: "gallery", name: "The Pit", settlement: "gallery", tiers: 3, fighters: ["Kreel the Butcher"] }, day, m.default as unknown as Sw5eMonster[])[bout] ?? null));
  }, [day, bout]);
  useEffect(() => {
    if (!match) return;
    const began = performance.now();
    const w = window as unknown as { __minuteAt?: number };
    const timer = setInterval(() => (w.__minuteAt = match.start + from + (performance.now() - began) / 1000), 30);
    return () => { clearInterval(timer); delete w.__minuteAt; };
  }, [match, from]);
  return match ? <group position={[-7, 0, -7]}><mesh rotation={[-Math.PI / 2, 0, 0]} position={[7, 0.02, 7]}><planeGeometry args={[14, 14]} /><meshStandardMaterial color="#b89766" /></mesh><PitBoutFight match={match} width={14} height={14} /></group> : null;
}

function Packs() {
  return (
    <>
      {[undefined, TONES.gunmetal, TONES.medical, TONES.industrial].map((tone, i) => <KitRow key={tone?.id ?? "made"} tone={tone} z={-30 - i * 5} />)}
      {[undefined, ...TONE_NAMES.filter((n) => n !== "gunmetal").map((n) => TONES[n])].map((tone, i) => <PackRow key={tone?.id ?? "made"} tone={tone} z={-2 - i * 2.4} />)}
      <PackRooms />
    </>
  );
}

// Every model of the 3D map laid out in rows, for looking them over (a developer's page, not
// linked from the game). ?section=people|roles|droids|beasts|furniture|ships|places|sites|interiors|clash picks one.
// `interiors` shows the overhaul of 2026-10-19: the stock of racks, shelves and cases by kind of place, the furniture
// in the six wealths, a cave room (rock walls, formations, light) and the mood of each kind of room.
// `sites` shows the asset library of the sites: a garden planted for each kind of world, the stalls of a
// market open, being packed and packed, a curtain wall, the pieces a shop shows, and the wild ground and
// racing pieces (trees, rocks, ground cover, barriers, a grandstand) in a temperate and a desert world.
const WILD_PIECES = ["tree_broad", "tree_broad_m", "tree_broad_l", "tree_tall", "tree_tall_m", "tree_tall_l", "tree_conifer", "tree_conifer_m", "tree_conifer_l", "tree_conifer_xl", "tree_pine", "tree_pine_m", "tree_pine_l", "tree_pine_xl", "tree_birch", "cactus", "boulder", "rock", "rock_small", "log", "stump", "grass_tuft", "wildflowers", "fern", "reeds", "barrier", "crate_stack", "pylon", "banner", "grandstand"];
const LEAF_PIECES = ["topiary", "shrub", "hedge", "planter", "urn", "flowerbed", "boulder", "sea_stack", "log", "grass_tuft", "wildflowers", "fern", "reeds", "tree_palm", "tree_dry", "tree_birch", "tree_broad", "tree_broad_m", "tree_broad_l", "tree_tall", "tree_tall_m", "tree_tall_l"];
const SHOP_PIECES: [string, number, number][] = [["Sales counter", 4, 1], ["Display shelf", 3, 1], ["Goods shelf", 3, 1], ["Curio shelf", 2, 1], ["Droid parts shelf", 3, 1], ["Herb rack", 2, 1], ["Instrument rack", 2, 1], ["Wares rack", 1, 1], ["Produce bin", 1, 1], ["Cloth bolts", 2, 1], ["Display case", 2, 1], ["Clothing rack", 2, 1], ["Armor stand", 1, 1], ["Holo display", 1, 1], ["Statuette plinth", 1, 1], ["Starship part", 2, 1], ["Weapon rack", 2, 1], ["Medical cabinet", 2, 1]];
const BIOMES = ["temperate", "forest", "jungle", "desert", "ice", "volcanic", "swamp", "urban"];

const SPECIES = ["Human", "Twi'lek", "Togruta", "Zabrak", "Rodian", "Wookiee", "Trandoshan", "Mon Calamari", "Duros", "Ithorian", "Bith", "Gamorrean", "Jawa", "Tusken", "Kel Dor", "Nautolan", "Chiss", "Cathar", "Gungan", "Weequay", "Devaronian", "Ewok", "Sullustan", "Toydarian", "Cerean", "Sith Pureblood", "Quarren", "Besalisk", "Kaminoan", "Iktotchi", "Gran", "Bothan"];
// The costume kits (2026-11-29, tools/blender/build-armour.py): someone in each, by what they are (people.tsx outfitOf): ?section=costumes[&only=2,5]
const COSTUMES: [string, string][] = [["Trooper", ""], ["Death Trooper", ""], ["Mandalorian", ""], ["Bounty Hunter", ""], ["Dax mercenary", "mercenary"], ["Rebel Commando", ""], ["Dax Vos", "pilot for hire"], ["Navy Pilot", ""], ["Officer, Senior", ""], ["Grand Admiral", ""], ["Jedi Knight", ""], ["Sith Acolyte", ""], ["Dax smuggler", "smuggler"], ["Dax mechanic", "mechanic"], ["Kel spacer", "player"], ["Inquisitor, Knight", ""]];
const ROLES = ["bartender", "merchant", "mechanic", "medic", "pilot for hire", "smuggler", "bounty hunter", "guard", "officer", "dockmaster", "noble", "captive", "musician", "scholar", "patron", "resident"];
const BLOCKS = ["Trooper", "Trooper, Scout", "Death Trooper", "Navy Pilot", "Navy Trooper", "Imperial Royal Guard", "Inquisitor, Knight", "Jawa Scrapper", "Tusken Raider", "Gamorrean Guard", "Wookiee Berserker", "Trandoshan Hunter", "Officer, Senior", "Grand Admiral", "Purge Trooper", "Kolkpravis Warrior"];
const DROIDS = ["R2 Series Astromech Droid", "C1 Series Astromech Droid", "BB Series Astromech Droid", "3P0 Series", "B1 Series, B1-A", "B2 Series, B2-A", "BX Series, BX-A", "T-Series Tactical Droid", "Destroyer Droid", "Viper Probe Droid", "Gonk Droid", "Mouse droid", "DUM-Series PIT Droid", "GH-7 Medical Analysis Unit", "IG Series, Model 88", "HK Series, HK-47", "KX-Series Security Droid", "DSD1 Dwarf Spider Droid", "Junk Droid", "Service droid", "AT-ST", "AT-RT", "AT-AT", "AT-TE", "AAT", "Auto-Turret", "74-Z Speeder Bike", "B'omarr Brain Walker", "IG-227 Hailfire-Class Droid", "Vulture-Class Droid"];
const BEASTS = ["Bantha, Adult", "Dewback, Adult", "Reek, Adult", "Ronto", "Eopie", "Nerf", "Forest Nexu, Adult", "Kath Hound", "Boar-wolf", "Rancor, Adult", "Snow Wampa", "Gundark, Adult", "Terentatek", "Tauntaun", "Kaadu", "Varactyl, Adult", "Krayt Dragon, Juvenile", "Exogorth, Adolescent", "Opee Sea Killer", "Mynock", "Porg", "Condor Dragon", "Hawk-bat", "Convor bird", "Acklay, Adult", "Knobby White Spider", "Dianoga, Adult", "Rathtar", "Sarlacc, Adult", "Womp Rat", "Worrt", "Ysalamir", "Jakrab", "Monkey-Lizard", "Nuna", "Mott", "K'lor'slug", "Dark Side Spirit", "Tree", "Shrub", "Vines", "Carnivorous Plant", "Hutt Crime Lord", "Swarm of Mynocks", "Lylek"];
const FURNITURE: [string, number, number][] = [["Bar counter", 5, 1], ["Bandstand", 3, 2], ["Table", 1, 1], ["Mess table", 2, 1], ["Booth", 2, 1], ["Drink dispenser", 1, 1], ["Sabacc table", 2, 2], ["Market stall", 2, 1], ["Crate", 1, 1], ["Awning post", 1, 1], ["Medical bed", 2, 1], ["Bacta tank", 1, 1], ["Instrument cart", 1, 1], ["Supply cabinet", 2, 1], ["Reactor core", 2, 2], ["Coolant tank", 1, 1], ["Monitoring console", 2, 1], ["Pipe run", 3, 1], ["Workbench", 3, 1], ["Tool rack", 2, 1], ["Parts bin", 1, 1], ["Power coupling", 1, 1], ["Crate stack", 2, 2], ["Shelving", 3, 1], ["Lifter droid dock", 1, 1], ["Holo-table", 2, 2], ["Console", 2, 1], ["Sensor mast", 1, 1], ["Command chair", 1, 1], ["Desk", 2, 1], ["Locker", 1, 1], ["Barricade", 2, 1], ["Alarm panel", 1, 1], ["Couch", 2, 1], ["Low table", 1, 1], ["Cabinet", 1, 1], ["Bed", 2, 1], ["Vent stack", 1, 1], ["Water tank", 2, 2], ["Antenna mast", 1, 1], ["Equipment crate", 2, 1], ["Cooling unit", 2, 1], ["Sarcophagus", 1, 2], ["Broken pillar", 1, 1], ["Altar", 2, 1], ["Rubble", 2, 1], ["Boulder", 1, 1], ["Rock pillar", 1, 1], ["Campfire ring", 1, 1], ["Pillar", 1, 1], ["Bench", 2, 1], ["Dais", 3, 1], ["Information terminal", 1, 1], ["Info kiosk", 1, 1], ["Terminal", 1, 1], ["Holding cell", 2, 2], ["Guard console", 2, 1], ["Restraint rack", 1, 1], ["Access panel", 1, 1], ["Security camera", 1, 1], ["Bunk", 2, 1], ["Footlocker", 1, 1], ["Weapon rack", 2, 1], ["Fuel pump", 1, 1], ["Cargo pallet", 2, 2], ["Tool cart", 1, 1], ["Loading crane", 2, 1], ["Pilot's seat", 1, 1], ["Gunnery seat", 1, 1], ["Boarding ramp", 1, 1], ["Pit trap", 1, 1]];

function Label({ at, text }: { at: [number, number, number]; text: string }) {
  return (
    <Billboard position={at}>
      <Text fontSize={0.22} color="#facc15" anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#000">{text}</Text>
    </Billboard>
  );
}

// Lays things out in rows of `per`, `gap` apart, each with its name under it
// The hair (?section=hair, 2026-11-04): each style of the men's list, each beard, and each style of the women's list, on a person whose name draws it (the style
// comes from the name's hash: people.tsx hairStyleOf), their faces to the front. Hair, brows and beards are cards (tools/blender/build-hair.py).
const SURNAMES = ["Vos", "Kel", "Dray", "Rook", "Tarn", "Orrin", "Venn", "Sael", "Mott", "Quill", "Brask", "Illis", "Corr", "Hale", "Nyx", "Pell", "Rane", "Soth", "Tavi", "Ulen", "Wren", "Yarl", "Zane", "Arvo", "Bex", "Cade", "Dorn", "Esk", "Fenn", "Garr"];
function Hairdos({ row }: { row?: number }) {
  const rows = useMemo(() => {
    const find = (gender: "male" | "female", ok: (seed: number) => boolean) => {
      for (const g of GIVEN_NAMES[gender]) for (const s of SURNAMES) if (ok(hue(`${g} ${s}`))) return `${g} ${s}`;
      return "";
    };
    const out: { name: string; label: string }[][] = [[], [], []];
    for (const style of new Set(HAIR_MALE)) out[0].push({ name: find("male", (s) => hairStyleOf(s, false) === style && !beardOf(s)), label: style || "bald" });
    for (const beard of new Set(BEARDS.filter(Boolean))) out[1].push({ name: find("male", (s) => beardOf(s) === beard), label: beard });
    for (const style of new Set(HAIR_FEMALE)) out[2].push({ name: find("female", (s) => hairStyleOf(s, true) === style), label: style });
    return out.map((r) => r.filter((x) => x.name));
  }, []);
  return (
    <>
      {rows.map((items, r) => (row === undefined || row === r) && (
        <Rows key={r} items={items} per={row === undefined ? 8 : 6} gap={row === undefined ? 0.95 : 0.5} z={row === undefined ? r * 3.2 : 0} name={(t) => t.label.replace("hair_", "").replace("beard_", "+ ")} draw={(t) => <Figure kind={tokenOf({ name: t.name, role: "patron" })} ring={SIDE_COLORS.neutral} name={t.name} role="patron" species="Human" />} />
      ))}
    </>
  );
}

// An owner whose ships each faction's yards build (shipModels.tsx shipFaction)
const SHIP_OWNERS: [string, string][] = [["Galactic Empire", "imperial"], ["Rebel Alliance", "rebel"], ["Galactic Republic", "republic"], ["Separatist Alliance", "separatist"], ["Mandalorian clans", "mandalorian"], ["Hutt Cartel", "criminal"], ["a freighter captain", "civilian"]];

function Rows<T>({ items, per, gap, name, draw, z = 0 }: { items: T[]; per: number; gap: number; name: (t: T) => string; draw: (t: T) => JSX.Element; z?: number }) {
  return (
    <group position={[-(Math.min(per, items.length) - 1) * gap * 0.5, 0, z]}>
      {items.map((t, i) => (
        <group key={i} position={[(i % per) * gap, 0, Math.floor(i / per) * gap]}>
          {draw(t)}
          <Label at={[0, 0.08, 0.75]} text={name(t)} />
        </group>
      ))}
    </group>
  );
}

// A make with every seat taken and a gun swinging round and up and down (models.tsx craftLayout; a gun lent where it has none), to see that
// the people sit in their seats and the gunner turns with the gun, and its engines going from idle to a boost and back (?section=crews)
function CrewedMake({ m }: { m: (typeof VEHICLE_MAKES)[number] }) {
  const aims = useRef<GunAim[]>([{ yaw: 0, pitch: 0 }]);
  const thrust = useRef(0);
  useFrame(({ clock }) => {
    aims.current[0] = { yaw: Math.sin(clock.elapsedTime * 0.6) * 2.2, pitch: 0.35 + Math.sin(clock.elapsedTime * 0.9) * 0.45 };
    thrust.current = Math.max(0.2, Math.min(1.6, 0.7 + 0.9 * Math.sin(clock.elapsedTime * 0.5)));
  });
  const crew = useMemo(() => Array.from({ length: m.seats }, (_, i) => (i === 0 ? { kind: "player", player: true } : { kind: "person", name: `Crew ${m.name} ${i}`, role: i % 2 ? "mercenary" : "pilot" })), [m]);
  return <SpeederModel model={m.model} look={m.look} name={m.name} seats={m.seats} crew={crew} aims={aims} gunner thrust={thrust} />;
}

// Every shot's look (?section=shots, 2026-12-06): a weapon of each family firing down its lane (its flash, its flight and its strike: vfx.tsx
// and interiors/weapons.ts shotLookOf), a blast of each damage type, and each style of engine exhaust going from idle to a boost. `&speed=` the
// shots' speed in metres a second (12; a fight's go 37), `&foe` their foes' colours. In metres (the field's unit 1).
const SHOT_DEMO: [string, string, { natural?: boolean; blade?: boolean; harpoon?: boolean; burst?: boolean }?][] = [
  ["Blaster pistol", "energy"], ["Blaster rifle", "energy"], ["Heavy blaster rifle", "energy"], ["Light repeater", "energy"], ["Sniper rifle", "energy"], ["Beam rifle", "energy"],
  ["Nightstinger rifle", "energy"], ["Bowcaster", "energy"], ["Scatter blaster", "energy"], ["Ion rifle", "ion"], ["Disruptor rifle", "acid"], ["Incinerator rifle", "fire"],
  ["Cryo rifle", "cold"], ["Lightning carbine", "lightning"], ["Sonic rifle", "sonic"], ["Radrifle", "necrotic"], ["Slugthrower", "kinetic"], ["Shatter rifle", "kinetic"],
  ["Railgun", "kinetic"], ["Shotgun", "kinetic"], ["Needler", "kinetic"], ["Shortbow", "kinetic"], ["Energy bow", "energy"], ["Rocket launcher", "kinetic", { burst: true }],
  ["Proton torpedo", "energy", { burst: true }], ["Bomb", "kinetic"], ["Acid spit", "acid", { natural: true }], ["Tail spikes", "kinetic", { natural: true }], ["Lightsaber", "energy", { blade: true }], ["Harpoon", "kinetic", { harpoon: true }],
];
// `?section=powers`: how a power of each kind looks (vfx.tsx power), over and over: a Force one across the lane, a tech one behind it with its gadget
const POWER_KINDS = Object.keys(POWER_HEX) as PowerElement[];
function PowerLooks() {
  const only = new URLSearchParams(window.location.search).get("only");
  const fx = useFx(1.524);
  const list = POWER_KINDS.filter((k) => !only || only.split(",").includes(k));
  const place = (i: number): [number, number] => [(i % 3) * 4.4 - 6, Math.floor(i / 3) * 1.9];
  const next = useRef(0);
  useFrame(({ clock }) => {
    if (clock.elapsedTime < next.current) return;
    next.current = clock.elapsedTime + 1.1;
    const round = Math.round(clock.elapsedTime / 1.1);
    list.forEach((el, i) => {
      const [x, z] = place(i);
      const own = el === "heal" || el === "shield" || el === "scan" || el === "holo";
      const gadget = round % 2 ? undefined : i % 2 ? ("drone" as const) : ("projector" as const);
      fx.power(el, [x, 0.75, z], own && round % 4 < 2 ? [x, 0.75, z] : [x + 3, 0.7, z], { gadget });
    });
  });
  return (
    <>
      <FxLayer field={fx} />
      {list.map((el, i) => {
        const [x, z] = place(i);
        return (
          <group key={el} position={[x, 0, z]}>
            <group rotation={[0, Math.PI / 2, 0]}><Figure kind="humanoid" ring={SIDE_COLORS.neutral} name={`Caster ${el}`} role="patron" species="Human" unarmed /></group>
            <group position={[3, 0, 0]} rotation={[0, -Math.PI / 2, 0]}><Figure kind="humanoid" ring={SIDE_COLORS.neutral} name={`Target ${el}`} role="patron" species="Human" unarmed /></group>
            <Label at={[1.5, 0.1, 0.5]} text={el} />
          </group>
        );
      })}
    </>
  );
}
const BLAST_TYPES = ["kinetic", "fire", "cold", "lightning", "acid", "sonic", "ion"];
const EXHAUSTS: [ExhaustStyle, string][] = [["ion", "#6fc4ff"], ["pod", "#ffa347"], ["repulsor", "#8fe0ff"], ["turbine", "#ffb060"], ["fire", "#ff7a1a"]];
const LANE = 10;
type Lane = { name: string; look: ShotLook; hex: string; x: number; z: number; id: number; phase: number; struck: number };
function Shots() {
  const query = new URLSearchParams(window.location.search);
  const speed = Number(query.get("speed") ?? 12);
  const foe = query.has("foe");
  const fx = useFx(1);
  // (for test scripts, as the fight's window.__arena: the field, to set off a blast or a tracer by hand)
  useEffect(() => void ((window as any).__fx = fx), [fx]);
  const lanes = useMemo<Lane[]>(() => SHOT_DEMO.map(([name, type, o], i) => {
    const look = shotLookOf(name, type, o ?? {});
    return { name, look, hex: shotColorOf(look, foe), x: (i % 3) * 14 - 19, z: Math.floor(i / 3) * 1.6, id: 0, phase: 99, struck: 0 };
  }), [foe]);
  const power = useRef(0);
  return (
    <>
      {/* (the driver before the layer, so that what it draws is drawn the same frame) */}
      <ShotsDriver fx={fx} lanes={lanes} speed={speed} power={power} />
      <FxLayer field={fx} />
      {lanes.map((l) => (
        <group key={l.name} position={[l.x, 0, l.z]}>
          <mesh position={[-0.15, 1.2, 0]}><boxGeometry args={[0.3, 0.12, 0.12]} /><meshLambertMaterial color="#556070" /></mesh>
          <mesh position={[LANE + 0.06, 1.0, 0]}><boxGeometry args={[0.12, 2, 1.2]} /><meshLambertMaterial color="#4a4f57" /></mesh>
          <Label at={[1.6, 0.25, 0.45]} text={`${l.name}: ${l.look.family}`} />
        </group>
      ))}
      {BLAST_TYPES.map((t, i) => <Label key={t} at={[i * 4.5 - 13.5, 0.2, 19.6]} text={`blast: ${t}`} />)}
      {EXHAUSTS.map(([style, hex], i) => (
        <group key={style} position={[i * 6 - 12, 1.2, 24]}>
          <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.3, 0.36, 1.2, 16]} /><meshLambertMaterial color="#6b7380" /></mesh>
          <Exhaust nozzles={[{ at: [-0.6, 0, 0], dir: [-1, 0, 0], r: 0.3 }]} color={hex} style={style} power={power} flicker={style === "turbine" || style === "fire" ? 0.2 : 0} />
          <Label at={[0, -0.95, 0.6]} text={`exhaust: ${style}`} />
        </group>
      ))}
    </>
  );
}
function ShotsDriver({ fx, lanes, speed, power }: { fx: FxField; lanes: Lane[]; speed: number; power: { current: number } }) {
  const clock = useRef(0);
  const seq = useRef(1);
  useFrame((_, delta) => {
    const t = (clock.current += Math.min(delta, 0.1));
    const period = LANE / speed + 0.9;
    lanes.forEach((l, i) => {
      const phase = (t + i * 0.137) % period;
      if (phase < l.phase) {
        // a new shot
        l.id = seq.current++;
        fx.flash(l.look, l.x, 1.2, l.z, 1, 0, 0, l.hex);
      }
      l.phase = phase;
      const gone = phase * speed;
      if (gone < LANE) fx.bolt(l.look, l.id, l.x + gone, 1.2, l.z, speed, 0, 0, l.hex);
      else if (l.struck !== l.id) {
        l.struck = l.id;
        if (l.look.family === "rocket" || l.look.family === "bomb") fx.explosion(l.x + LANE, 1.2, l.z, 1.4, "kinetic");
        else fx.impact(l.look, l.x + LANE, 1.2, l.z, 1, 0, 0, l.hex);
      }
    });
    BLAST_TYPES.forEach((type, i) => {
      const k = Math.floor((t + i * 0.35) / 2.6);
      if (k !== Math.floor((t - Math.min(delta, 0.1) + i * 0.35) / 2.6)) fx.explosion(i * 4.5 - 13.5, 0.6, 18, 1.2, type);
    });
    // (the engines: idle, full, a boost and back)
    power.current = Math.max(0, Math.min(1.4, 0.55 + 0.85 * Math.sin(t * 0.7)));
  });
  return null;
}

// The character's own figure, as Play would set it for a species, with or without the Force
function PlayerFigure({ force, species }: { force: boolean; species: string }) {
  return (
    <Figure kind={force ? "force" : "player"} ring={SIDE_COLORS.player} name="Hero" species={species} marker player={false} role={force ? "jedi" : "smuggler"} />
  );
}

function Stats() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update(): void } | null;
  useEffect(() => {
    (window as any).__gallery = {
      info: () => ({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, baked: bakedCount() }),
      // (a close look without a reload: the camera to p, looking at t)
      view: (p: number[], t: number[]) => {
        camera.position.set(p[0], p[1], p[2]);
        controls?.target.set(t[0], t[1], t[2]);
        controls?.update();
      },
    };
  }, [gl, camera, controls]);
  return null;
}

export default function ModelGallery() {
  const query = new URLSearchParams(window.location.search);
  const section = query.get("section") ?? "people";
  // ?cam=x,y,z&look=x,y,z frame a close look
  const triple = (text: string | null, fallback: [number, number, number]) => (text ? (text.split(",").map(Number) as [number, number, number]) : fallback);
  const cam = triple(query.get("cam"), section === "saberCombo" ? [5.0, 1.8, 2.8] : section === "hair" ? [0, 2.0, 8.2] : section === "faces" ? [0, 0.95, 2.4] : section === "guns" ? [0, 0.85, 3.6] : section === "costumes" ? [0, 1.1, 4.6] : section === "clash" ? [6.8, 1.6, 0.4] : section === "fight" ? [0.6, 1.9, 6.2] : section === "shots" ? [0, 13, 33] : [0, 9, 12]);
  const look = triple(query.get("look"), section === "saberCombo" ? [0, 0.95, 0] : section === "hair" ? [0, 0.8, 1.8] : section === "faces" || section === "guns" ? [0, 0.7, 0] : section === "costumes" ? [0, 0.72, 0] : section === "clash" ? [0, 1.15, 0] : section === "fight" ? [0, 0.7, 0] : section === "shots" ? [0, 0, 11] : [0, 0, section === "places" ? 14 : 3]);
  const [duel, setDuel] = useState<DuelConfig>(() => duelFromQuery(query));
  const [clash, setClash] = useState<ClashConfig>(() => clashFromQuery(query));
  const [fight, setFight] = useState<FightConfig>(() => fightFromQuery(query));
  const fightCmd = useRef<FightCmd[]>([]);
  const caption = useRef<HTMLDivElement>(null);
  const roleList = [...ROLES.map((r) => ({ name: `Dax ${r}`, role: r })), ...BLOCKS.map((b) => ({ name: b, role: "" }))];
  const person = (name: string, role = "", species?: string) => <Figure kind={tokenOf({ name, role })} ring={SIDE_COLORS.neutral} name={name} role={role} species={species} />;
  return (
    <div style={{ position: "fixed", inset: 0, background: "#0b0f16" }}>
      <Canvas shadows dpr={1} camera={{ position: cam, fov: 45 }} gl={babylonGl}>
        <Stats />
        {/* (lit blades and bolts in flight light what is round them, as in the game: interiors/limbs.ts GLOWS) */}
        <GlowLights />
        <color attach="background" args={["#1b2430"]} />
        <ambientLight intensity={0.6} />
        <hemisphereLight args={["#cfe0ff", "#3a3020", 0.5]} />
        <directionalLight position={[8, 14, 10]} intensity={0.95} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-20} shadow-camera-right={20} shadow-camera-top={20} shadow-camera-bottom={-20} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 6]} receiveShadow visible={section !== "water"}>
          <planeGeometry args={[80, 80]} />
          <meshLambertMaterial color="#39424e" />
        </mesh>
        {section === "people" && <Rows items={query.get("only") ? query.get("only")!.split(",").map((s) => SPECIES.find((x) => x.toLowerCase().startsWith(s.toLowerCase())) ?? s) : SPECIES} per={query.get("only") ? 6 : 8} gap={query.get("only") ? 0.6 : 1.4} name={(s) => s} draw={(s) => person(`Kel ${s}`, "patron", s)} />}
        {/* ?section=faces[&names=A B,C D][&species=Zabrak]: the same species under different names, to see the faces, brows and tattoos told apart (cam and look as for a close look) */}
        {section === "faces" && <Rows items={(query.get("names") ?? "Dax Vos,Mara Vos,Kel Orn,Tessa Rho,Brek Tal,Ila Venn").split(",")} per={6} gap={0.42} name={(s) => s} draw={(s) => <Figure kind={tokenOf({ name: s, role: "patron" })} ring={SIDE_COLORS.neutral} name={s} role="patron" species={query.get("species") ?? "Human"} />} />}
        {/* ?section=guns: each design of the weapon kit in a person's hands, and a rifle with each size of scope (what a weapon looks like in use: hands on the grip and under the handguard) */}
        {section === "guns" && <Guns only={query.get("only")} />}
        {section === "powers" && <PowerLooks />}
        {section === "mods" && <Mods only={query.get("only")} />}
        {section === "costumes" && <Rows items={query.get("only") ? query.get("only")!.split(",").map((i) => COSTUMES[Number(i)]).filter(Boolean) : COSTUMES.slice(0, 8)} per={8} gap={0.85} name={([n]) => n} draw={([n, r]) => person(n, r, query.get("species") ?? undefined)} />}
        {section === "roles" && <Rows items={roleList} per={8} gap={1.4} name={(r) => r.role || r.name} draw={(r) => person(r.name, r.role)} />}
        {section === "player" && (
          <Rows items={["Human", "Zabrak", "Twi'lek", "Togruta", "Wookiee", "Chiss"].flatMap((s) => [`force:${s}`, `blaster:${s}`])} per={6} gap={1.4} name={(s) => s} draw={(s) => <PlayerFigure force={s.startsWith("force")} species={s.split(":")[1]} />} />
        )}
        {section === "droids" && <Rows items={DROIDS} per={8} gap={1.6} name={(s) => s.replace(/ Series| Droid|,.*$/g, "")} draw={(s) => <Figure kind={tokenOf({ name: s, creature: /^(AT|AAT|Auto|74|B'omarr|IG-227|Vulture)/.test(s) ? "construct" : "droid" })} ring={SIDE_COLORS.hostile} name={s} />} />}
        {section === "beasts" && <Rows items={BEASTS} per={8} gap={1.8} name={(s) => s.replace(/,.*$/, "")} draw={(s) => <Figure kind={/swarm/i.test(s) ? "swarm" : /hutt/i.test(s) ? "hutt" : /spirit/i.test(s) ? "horror" : "beast"} ring={SIDE_COLORS.hostile} name={s} creature={/tree|shrub|vines|plant/i.test(s) ? "plant" : "beast"} large={/rancor|bantha|krayt|acklay|reek|ronto|dianoga|rathtar|sarlacc|exogorth|opee|hutt/i.test(s)} />} />}
        {section === "furniture" && <Rows items={FURNITURE} per={9} gap={3.4} name={([n]) => n} draw={([n, w, h]) => <group position={[-w / 2, 0, -h / 2]}><Furniture name={n} w={w} h={h} seed={n.length} /></group>} />}
        {section === "ships" && (
          <>
            {/* the starship kit (2026-11-09): each faction's Tiny, Small and Medium ship in its berth at its real size, a pilot beside it for scale */}
            <Rows z={-110} items={SHIP_OWNERS.flatMap(([owner]) => ["Tiny", "Small", "Medium"].map((size) => ({ owner, size })))} per={3} gap={32} name={(s) => `${s.size} (${s.owner})`} draw={(s) => {
              const [w, h] = SHIP_FOOTPRINT[s.size];
              return (
                <>
                  <group position={[-w / 2, 0, -h / 2]}><ShipModel ship={{ size: s.size, role: s.size === "Medium" ? "Freighter" : "Superiority Fighter", status: "landed", owner: s.owner, name: s.owner }} w={w} h={h} perMetre={UNITS_PER_M} /></group>
                  <group position={[w / 2 + 1, 0, 0]}>{person("Dax Vos", "pilot")}</group>
                </>
              );
            }} />
            <Rows z={14} items={["Speederbike", "Landspeeder", "Airspeeder", "Landspeeder wreck"]} per={4} gap={3} name={(s) => s} draw={(s) => <SpeederModel model={s} wrecked={/wreck/.test(s)} />} />
            {/* the makes of speeder (shared/logic VEHICLE_MAKES) */}
            <Rows z={20} items={VEHICLE_MAKES.filter((m) => m.name !== m.model)} per={5} gap={4} name={(m) => m.name} draw={(m) => <SpeederModel model={m.model} look={m.look} name={m.name} />} />
          </>
        )}
        {/* ?section=fleet: every hull of the starship kit fitted into a 6 by 4 place, a row for each faction (shared/art/shipKit.json) */}
        {section === "fleet" && <Rows items={Object.keys(SHIP_KIT)} per={8} gap={7.5} name={(n) => n.replace(/^ship_/, "")} draw={(n) => <group position={[-3, 0, -2]}><ShipModel ship={{ size: SHIP_KIT[n].size, role: SHIP_KIT[n].role || "Freighter", status: "landed", owner: SHIP_OWNERS.find(([, f]) => f === SHIP_KIT[n].faction)?.[0], name: n }} w={6} h={4} thrust={query.get("thrust") ? Number(query.get("thrust")) : undefined} /></group>} />}
        {section === "crews" && <Rows items={VEHICLE_MAKES.filter((m) => m.name !== m.model || m.name === "Landspeeder" || m.name === "Airspeeder")} per={5} gap={4.5} name={(m) => `${m.name} (${m.seats})`} draw={(m) => <CrewedMake m={m} />} />}
        {section === "shots" && <Shots />}
        {/* ?section=architecture (2026-11-05): the seven families of building, each a block with the crown that stands on its roof and the frame round its way in (interiors/architecture.ts) */}
        {section === "architecture" && (
          <>
            {([["adobe", "#c9a56e"], ["domed", "#e4dccb"], ["deco", "#8a94a3"], ["polar", "#dfe7ee"], ["timber", "#8a6a47"], ["hull", "#b8c4cf"], ["bunker", "#6b5a55"]] as [Family, string][]).map(([family, wall], i) => {
              const st = styleOf(family === "adobe" ? "desert" : family === "deco" ? "urban" : family === "polar" ? "ice" : family === "hull" ? "station" : family === "bunker" ? "volcanic" : family === "timber" ? "forest" : "temperate");
              const c = st.corner;
              return (
                <group key={family} position={[(i % 4) * 9 - 14, 0, Math.floor(i / 4) * 9 - 2]}>
                  <RoomBlock w={5} d={4} height={2.6} radii={[c, c, c, c]} wall={wall} roof="#4a525c" parapet band={st.band} />
                  {[0, 1, 2].map((n) => { const k = crownOf(family, n, 4); return k ? <ArchPiece key={n} name={k.piece} wall={wall} thatch={family === "timber"} position={k.corner ? [n === 1 ? 1.2 : 3.8, 2.65, n === 1 ? 1.0 : 3.0] : [2.5, 2.65, 2]} scale={4 * k.fit} /> : null; })}
                  <group position={[2.5, 0, 4.0]}>
                    <Opening kind="door" color="#f59e0b" style={st} />
                    <ArchPiece name={portalOf(family)} wall={wall} thatch={family === "timber"} position={[0, 0, 0.13]} />
                  </group>
                  <group position={[1.0, 0, 4.0]}><Opening kind="window" color="#7dd3fc" style={st} /></group>
                  <Label at={[2.5, 0.1, 5.4]} text={family} />
                </group>
              );
            })}
          </>
        )}
        {/* ?section=modular (2026-11-09): the six packs of the modular building kit, each a block with the roof props, the cornice, the door frame and awning its world gives it (interiors/modular.ts),
            and under them every piece of the pack in a row, in the pack's textures */}
        {section === "modular" && (
          <>
            {(["desert", "classical", "deco", "industrial", "hull", "frontier"] as ExtPack[]).map((pack, i) => {
              const wall = { desert: "#c9a56e", classical: "#e4dccb", deco: "#8a94a3", industrial: "#7a8089", hull: "#b8c4cf", frontier: "#9b8a6c" }[pack];
              const family: Family = ({ desert: "adobe", classical: "domed", deco: "deco", industrial: "bunker", hull: "hull", frontier: "adobe" } as const)[pack];
              return (
                <group key={pack} position={[(i % 3) * 12 - 12, 0, Math.floor(i / 3) * 22 - 8]}>
                  <RoomBlock w={7} d={5} height={3.4} radii={[0, 0, 0, 0]} wall={wall} roof="#4a525c" parapet />
                  {/* (2026-12-05: the whole facade the world builder lays: the door panel over the way in, a window panel, corner posts, what is laid on the panels and stands against the walls) */}
                  <ModFacade pack={pack} wall={wall} w={7} d={5} height={3.4} plan={facadePlan(pack, 7, 5, [0, 0, 0, 0], [{ side: "s", at: 3.5, kind: "door" }, { side: "e", at: 2.5, kind: "window" }], i === 0 ? "city gate" : i === 3 ? "public hangar" : i === 5 ? "general store" : "")} />
                  {roofEdgeOf(pack, i) && <RoofEdge w={7} d={5} y={edgeOnRoof(roofEdgeOf(pack, i)!) ? 3.42 : 3.38} piece={roofEdgeOf(pack, i)!} pack={pack} wall={wall} out={edgeOnRoof(roofEdgeOf(pack, i)!) ? 0.1 : 0.3} />}
                  <ModRoofTiles pack={pack} wall={wall} w={7} d={5} y={3.42} />
                  {[0, 1, 2].map((n) => { const k = roofPropOf(pack, n, 5); return k ? <ModPiece key={n} name={k.piece} pack={pack} wall={wall} position={k.corner ? [n === 1 ? 1.4 : 5.6, 3.45, n === 1 ? 1.1 : 3.9] : [3.5, 3.45, 2.5]} scale={propScale(k, 5)} /> : null; })}
                  <group position={[3.5, 0, 5.0]}>
                    <Opening kind="door" color="#f59e0b" style={styleOf(pack === "desert" || pack === "frontier" ? "desert" : pack === "deco" ? "urban" : pack === "hull" ? "station" : pack === "industrial" ? "volcanic" : "temperate")} />
                    <ArchPiece name={portalOf(family)} wall={wall} pack={pack} position={[0, 0, 0.13]} />
                    {awningOf(pack) && <ModPiece name={awningOf(pack)!} pack={pack} wall={wall} position={[0, 0, 0.02]} />}
                  </group>
                  <Label at={[3.5, 0.1, 6.8]} text={pack} />
                  {(() => {
                    const names = Object.keys(MOD_KIT).filter((n) => n.startsWith(`ext_${pack}_`));
                    return <Rows z={9} items={names} per={8} gap={3.6} name={(n) => n.replace(`ext_${pack}_`, "")} draw={(n) => <group position={[-0.2, 0, 0]}><ModPiece name={n} pack={pack} wall={wall} /></group>} />;
                  })()}
                </group>
              );
            })}
          </>
        )}
        {/* ?section=kit (2026-12-05): a room of each interior style built of its kit (interiors/modular.ts roomKitPlan: wall, door, arch and window panels, corner posts, a hall's columns
            and floor tiles, a rail along one side) with its straight stair, and a corridor of each family (corridorPlan): a T, a cross, a window segment, a turn into a side door */}
        {section === "kit" && (
          <>
            {(["desert", "imperial", "palace", "republic", "workshop", "medical"] as InteriorStyle[]).map((style, i) => {
              const runs = [{ side: "n" as const, a: 0, b: 8 }, { side: "w" as const, a: 0, b: 6 }, { side: "e" as const, a: 0, b: 6 }, { side: "s" as const, a: 0, b: 2.5 }, { side: "s" as const, a: 3.5, b: 6.5 }];
              const plan = roomKitPlan(style, 8, 6, runs, [{ side: "s", a: 7, b: 8 }], [{ id: "d", side: "s", at: 3, kind: "door" }, { id: "x", side: "e", at: 4, kind: "exit" }, { id: "w", side: "w", at: 3, kind: "window" }], 3, { hall: true, columns: true });
              return (
                <group key={style} position={[(i % 3) * 12 - 16, 0, Math.floor(i / 3) * 12 - 8]}>
                  <ModRoomPieces pieces={plan.pieces} style={style} wall="#c9b9a0" />
                  <group position={[5.5, 0, 0.6]}><ModIntPiece name={`int_${style}_stair`} style={style} wall="#c9b9a0" position={[0.5, 0, 3.2]} scale={kitStairScale(1, 3.2, 1.7)} /></group>
                  <group position={[3, 0, 6]}><ModIntPiece name={`int_${style}_door_leaf`} style={style} wall="#c9b9a0" position={[0, 0.01, 0.2]} /></group>
                  <Label at={[4, 0.1, 7.6]} text={style} />
                </group>
              );
            })}
            {(["imperial", "hull"] as const).map((family, i) => (
              <group key={family} position={[i * 6 - 3, 0, 18]}>
                <ModRoomPieces pieces={corridorPlan(family, 2, 12, [{ side: "n", at: 1, kind: "door" }, { side: "e", at: 3, kind: "door" }, { side: "w", at: 3, kind: "door" }, { side: "e", at: 7, kind: "window" }, { side: "w", at: 11, kind: "door" }])!} style="imperial" wall="#8a94a3" />
                <Label at={[1, 0.1, 13]} text={`corridor ${family}`} />
              </group>
            ))}
          </>
        )}
        {/* ?section=furnishing (2026-11-09): every piece of the project's own furniture by the name a room plan gives it (interiors/packs.ts OWN), then the street pieces of each world (LocalMap DECOR) */}
        {section === "furnishing" && (
          <>
            <Rows items={Object.keys(OWN)} per={10} gap={3.4} name={(n) => n} draw={(n) => <group position={[-1, 0, -0.5]}><Furniture name={n} w={2} h={1} seed={n.length} /></group>} />
            <Rows z={26} items={["arch:hut_rustic@0.45", "mod:ext_frontier_lamp_post", "mod:ext_hull_stilt", "mod:ext_desert_vaporator", "mod:ext_frontier_barrel", "mod:ext_frontier_crate_stack", "mod:ext_frontier_sign_post", "mod:ext_frontier_water_tank", "mod:ext_classical_planter", "mod:ext_classical_column", "mod:ext_deco_antenna", "mod:ext_industrial_pipe_vertical", "mod:ext_industrial_tank", "mod:ext_industrial_stack", "mod:ext_industrial_crane", "mod:ext_hull_pod", "mod:ext_hull_spire"]} per={7} gap={3.4} name={(n) => n.replace("mod:ext_", "")} draw={(n) => <Decor kind={n} seed={1} />} />
          </>
        )}
        {/* ?section=drums (2026-11-09): a round building of each pack, built of the pack's curved wall bays (interiors/modular.ts, KitRoomBlock), a door at the front and windows between, at three radii */}
        {section === "drums" && (
          <>
            {(["desert", "classical", "deco", "industrial", "hull", "frontier"] as ExtPack[]).flatMap((pack, i) => [3, 4.5, 6].map((r, j) => {
              const wall = { desert: "#c9a56e", classical: "#e4dccb", deco: "#8a94a3", industrial: "#7a8089", hull: "#b8c4cf", frontier: "#9b8a6c" }[pack];
              return (
                <group key={`${pack}${r}`} position={[j * 15 - 15, 0, i * 14 - 20]}>
                  <KitRoomBlock pack={pack} tint={wall} w={r * 2} d={r * 2} height={3.4} radii={[r, r, r, r]} wall={wall} roof="#4a525c" drum={{ doors: [Math.PI / 2], windows: [0, Math.PI, -Math.PI / 2], adobe: false, storeys: 1 }} />
                  <Label at={[r, 0.1, r * 2 + 1]} text={`${pack} r${r}`} />
                </group>
              );
            }))}
            {/* ring corridors of the interior kit: a ring of 45-degree arcs with a spoke every other piece, and a ring of four quarter arcs (the planner has no ring corridors yet: interiors/modular.ts) */}
            {[["imperial", "imperial", -12], ["hull", "republic", 14]].map(([fam, style, x]) => (
              <group key={fam as string} position={[x as number, 0, 30]}>
                {Array.from({ length: 8 }, (_, k) => <ModIntPiece key={k} name={`int_corr_${fam}_arc45${k % 2 ? "" : "_spoke"}`} style={style as "imperial" | "republic"} wall="#8a94a3" rotation={[0, -k * (Math.PI / 4), 0]} />)}
              </group>
            ))}
          </>
        )}
        {section === "places" && (
          <>
            <Rows items={["cantina", "spaceport", "docking bay", "market", "garrison", "gate", "medcenter", "workshop", "residences", "palace", "warehouse", "archive", "hideout", "camp", "cave", "ruin", "wreck", "trailhead"]} per={6} gap={6} name={(s) => s} draw={(s) => <BuildingModel type={s} wall="#c9a56e" />} />
            <Rows z={20} items={["city", "town", "outpost", "station", "crash site"]} per={5} gap={6} name={(s) => s} draw={(s) => <SettlementModel type={s} wall="#c9a56e" />} />
            <Rows z={28} items={["tree", "lamp", "mast", "kiosk", "camera", "crate", "ice", "rock"]} per={8} gap={1.6} name={(s) => s} draw={(s) => <group position={[-0.5, 0, -0.5]}><Decor kind={s} seed={s.length} /></group>} />
            <Rows z={31} items={["desert", "urban", "station", "volcanic"]} per={4} gap={7} name={(s) => s} draw={(biome) => {
              const st = styleOf(biome);
              const c = st.corner;
              return (
                <group position={[-2.5, 0, -2]}>
                  <RoomBlock w={5} d={4} height={2} radii={[c, c, c, c]} wall={biome === "desert" ? "#c9a56e" : biome === "urban" ? "#8a94a3" : biome === "station" ? "#7b8794" : "#6b5a55"} roof="#4a525c" parapet band={st.band} />
                  <group position={[2.5, 0, 4.0]}><Opening kind="door" color="#f59e0b" style={st} /></group>
                  <group position={[1.0, 0, 4.0]}><Opening kind="window" color="#7dd3fc" style={st} /></group>
                  {st.dome && <group position={[2.5, 2.1, 2]}><DomeRoof r={1.1} color="#c9a56e" /></group>}
                </group>
              );
            }} />
            <Rows z={38} items={["closed", "looted", "plant", "crystal", "ore", "salvage", "hide"]} per={7} gap={1.6} name={(s) => s} draw={(s) => <group position={[-0.5, 0, -0.5]}>{s === "closed" || s === "looted" ? <Chest looted={s === "looted"} /> : <NodeModel node={{ family: s === "ore" ? "ore" : s, tier: 2 }} />}</group>} />
          </>
        )}
        {section === "sites" && (
          <>
            {BIOMES.map((biome, i) => (
              <group key={biome} position={[(i % 4) * 15 - 22, 0, Math.floor(i / 4) * 15 - 4]}>
                <GardenGround rects={[{ x: 0, y: 0, width: 12, height: 12 }]} biome={biome} />
                <Scatter placed={plantGarden({ x: 0, y: 0, width: 12, height: 12 }, `gallery|${biome}`, biome, "full")} biome={biome} />
                <Label at={[6, 0.1, 13]} text={biome} />
              </group>
            ))}
            <Rows z={28} items={["general", "arms", "tech", "medical", "outfit", "leisure", "black"].flatMap((trade) => (["open", "packing", "packed"] as StallState[]).map((state) => ({ trade, state })))} per={9} gap={4} name={(s) => `${s.trade} ${s.state}`} draw={(s) => <StallModel trade={s.trade} state={s.state} canvas={paletteOf("temperate").canvas[s.trade.length % 4]} seed={s.trade.length} />} />
            <Rows z={40} items={SHOP_PIECES} per={9} gap={4} name={([n]) => n} draw={([n, w, h]) => <group position={[-w / 2, 0, -h / 2]}><Furniture name={n} w={w} h={h} seed={n.length} /></group>} />
            <group position={[-12, 0, 48]}><CurtainWall wall={{ x: 0, y: 0, width: 28, height: 12, gates: [{ side: "s", at: 12, width: 4 }] }} biome="temperate" /></group>
            {["temperate", "desert"].map((biome, b) => (
              <Rows key={biome} z={66 + b * 8} items={WILD_PIECES} per={9} gap={4} name={(key) => `${key} (${biome})`} draw={(key) => <Scatter placed={[{ key, x: 0, y: 0, rot: 0, scale: 1, v: 1 }]} biome={biome} />} />
            ))}
          </>
        )}
        {/* ?section=leaf (2026-11-11): every library piece drawn with the leaf texture (the cut-out of forest_leaves_02), one a cell, in the forest's colours; add &oldtrees=1 to see the library's own trees and hedges instead of the Megascans-built ones */}
        {section === "leaf" && <Rows z={0} items={LEAF_PIECES} per={8} gap={5} name={(key) => key} draw={(key) => <Scatter placed={[{ key, x: 0, y: 0, rot: 0, scale: 1, v: 1 }]} biome="forest" />} />}
        {/* ?section=village (2026-11-11): a tree village's deck on its post with the great tree beside it, a broadleaf (jungle) and a conifer (forest); &oldtrees=1 for the kit's own */}
        {section === "village" && ["jungle", "forest"].map((biome, i) => <group key={biome} position={[i * 22, 4, 0]}><CanopyDeck w={i ? 8 : 6} d={i ? 8 : 6} round aloft={4} kind="tree" biome={biome} seed={i + 1} /></group>)}
        {section === "rounds" && <Rounds />}
        {section === "caves" && <Caves />}
        {section === "water" && <Water />}
        {section === "packs" && <Packs />}
        {section === "walk" && <Walk />}
        {section === "droideka" && <Droidekas />}
        {section === "scale" && <Scale />}
        {section === "machines" && <Machines hold={query.get("hold") === "1"} />}
        {section === "moves" && <Moves only={query.get("act") ?? undefined} />}
        {section === "casts" && <Casts hold={query.get("u") ? Number(query.get("u")) : undefined} />}
        {section === "feet" && <Feet only={query.get("only") ?? undefined} />}
        {section === "over" && <Overs />}
        {section === "draw" && <Draws />}
        {section === "fists" && <FistStyles style={query.get("style") ?? undefined} hold={query.get("u") ? Number(query.get("u")) : undefined} />}
        {section === "falls" && <Falls hold={query.get("u") ? Number(query.get("u")) : undefined} />}
        {section === "clips" && <Clips only={query.get("clip") ?? undefined} hold={query.get("u") ? Number(query.get("u")) : undefined} armed={query.get("armed") === "1"} />}
        {section === "sabers" && <Sabers only={query.get("kit") ?? undefined} one={query.get("style") ?? undefined} combo={query.get("combo") ? Number(query.get("combo")) : undefined} move={query.get("move") ? Number(query.get("move")) : undefined} u={query.get("u") ? Number(query.get("u")) : undefined} strip={query.get("us") ? query.get("us")!.split(",").map(Number) : undefined} named={query.get("name") ?? undefined} />}
        {section === "saberCombo" && <SaberDuel duel={duel} caption={caption} />}
        {section === "clash" && <><ClashCamera /><Clash cfg={clash} caption={caption} /></>}
        {section === "fight" && <FightViewer key={JSON.stringify(fight)} cfg={fight} cmd={fightCmd} caption={caption} />}
        {section === "hair" && <Hairdos row={query.get("row") ? Number(query.get("row")) : undefined} />}
        {section === "boards" && <Boards />}
        {section === "pit" && <PitFloor day={Number(query.get("day") ?? 6)} bout={Number(query.get("bout") ?? 0)} from={Number(query.get("from") ?? 0)} />}
        {section === "table" && <Table cycle={query.get("hold") !== "1"} />}
        {section === "gear" && <Gear loadout={query.get("loadout") ?? "heavy"} />}
        {section === "worn" && <Worn loadout={query.get("loadout") ?? "worn"} />}
        {section === "hands" && <Hands />}
        {section === "items" && <Items pack={query.get("pack")} />}
        {section === "interiors" && (
          <>
            {/* The stock of a rack by the place: an armsmith, a garrison armory, a palace guard post, a hideout */}
            {[["armsmith", "Sales floor"], ["garrison", "Armory"], ["palace", "Guard post"], ["hideout", "Common room"]].map(([b, r], i) => (
              <group key={b} position={[i * 4.5 - 7, 0, 0]}>
                <Furniture name="Weapon rack" w={3} h={1} seed={3} look={lookOf(wealthOf(b, r))} />
                <Stock name="Weapon rack" w={3} h={1} seed={3} buildingType={b} roomName={r} />
                <Label at={[1.5, 0.08, 1.7]} text={`${b} (${r})`} />
              </group>
            ))}
            <group position={[-7, 0, 4]}>
              <Furniture name="Display shelf" w={3} h={1} seed={1} look={lookOf("comfortable")} />
              <Stock name="Display shelf" w={3} h={1} seed={1} buildingType="armsmith" roomName="Sales floor" />
              <Label at={[1.5, 0.08, 1.7]} text="display shelf" />
            </group>
            <group position={[-2.5, 0, 4]}>
              <Furniture name="Display table" w={3} h={1} seed={1} look={lookOf("comfortable")} />
              <Stock name="Display table" w={3} h={1} seed={1} buildingType="armsmith" roomName="Sales floor" />
              <Label at={[1.5, 0.08, 1.7]} text="display case" />
            </group>
            <group position={[2, 0, 4]}>
              <Furniture name="Crate stack" w={3} h={1} seed={1} look={lookOf("modest")} />
              <Stock name="Shelving" w={3} h={1} seed={1} buildingType="garrison" roomName="Armory" />
              <Label at={[1.5, 0.08, 1.7]} text="armory crates" />
            </group>
            {/* The stock of the shops (2026-10-19): armour on stands, kits, medicine, prostheses and tools, and the melee weapons built from the kits */}
            {([["Armor stand", 1, "armsmith", "Sales floor"], ["Armor stand", 1, "outfitter", "Sales floor"], ["Armor stand", 1, "palace", "Guard post"], ["Armor stand", 1, "garrison", "Armory"], ["Armor stand", 1, "curio shop", "Sales floor"],
              ["Droid parts shelf", 3, "tech shop", "Sales floor"], ["Display shelf", 3, "outfitter", "Sales floor"], ["Medical cabinet", 3, "apothecary", "Sales floor"], ["Supply cabinet", 3, "medcenter", "Ward"],
              ["Display case", 3, "tech shop", "Sales floor"], ["Display case", 3, "medcenter", "Ward"], ["Workbench", 3, "workshop", "Workfloor"], ["Weapon rack", 3, "criminal", "Common room"],
              // The item models on their shelves (2026-10-20)
              ["Goods shelf", 3, "general store", "Sales floor"], ["Instrument rack", 3, "curio shop", "Sales floor"], ["Herb rack", 3, "apothecary", "Sales floor"], ["Clothing rack", 3, "outfitter", "Sales floor"],
              ["Bar counter", 5, "cantina", "Main bar"], ["Display table", 3, "tech shop", "Sales floor"], ["Droid parts shelf", 3, "droid dealer", "Showroom"], ["Display shelf", 3, "armsmith", "Sales floor"],
              ["Armor stand", 1, "spaceport", "Docking bay"], ["Armor stand", 1, "general store", "Sales floor"]] as const).map(([n, w, b, r], i) => (
              <group key={`${n}${b}${i}`} position={[(i % 6) * 4.5 - 11, 0, -7 - Math.floor(i / 6) * 3.5]}>
                <Furniture name={n} w={w} h={1} seed={i + 1} look={lookOf(wealthOf(b, r))} bare />
                <Stock name={n} w={w} h={1} seed={i + 1} buildingType={b === "criminal" ? "hideout" : b} roomName={r} />
                <Label at={[w / 2, 0.08, 1.4]} text={`${n.toLowerCase()} (${b})`} />
              </group>
            ))}
            {/* The same furniture in the six wealths */}
            {["Bed", "Couch", "Table", "Cabinet"].map((name, row) =>
              WEALTH.map((w, col) => (
                <group key={`${name}${w}`} position={[col * 3.2 - 8, 0, 10 + row * 3]}>
                  <Furniture name={name} w={2} h={1} seed={2} look={lookOf(w)} />
                  {row === 0 && <Label at={[1, 0.08, -0.9]} text={w} />}
                </group>
              )),
            )}
            {/* A cave room of 12 by 9 squares: rock walls on three sides, its rim, and its light */}
            <group position={[-14, 0, 26]}>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[6, 0.01, 4.5]} receiveShadow><planeGeometry args={[12, 9]} /><meshLambertMaterial color="#3a3835" /></mesh>
              <RockWall side="n" a={0} b={12} w={12} h={9} height={1.1} seed={3} biome="temperate" tier="full" />
              <RockWall side="w" a={0} b={9} w={12} h={9} height={1.1} seed={4} biome="temperate" tier="full" />
              <RockWall side="e" a={0} b={9} w={12} h={9} height={1.1} seed={5} biome="temperate" tier="full" />
              <RockWall side="s" a={0} b={5} w={12} h={9} height={1.1} seed={6} biome="temperate" tier="full" />
              <RockWall side="s" a={7} b={12} w={12} h={9} height={1.1} seed={7} biome="temperate" tier="full" />
              <CaveDressing w={12} h={9} seed={12 * 31 + 9} biome="temperate" tier="full" takenKey="5,8;6,8" />
              <Atmosphere mood={moodOf("cave", "Deep chamber", "squalid", "temperate")} look={lookOf("squalid")} w={12} h={9} tier="full" />
              <Label at={[6, 0.1, 10.5]} text="cave: Deep chamber" />
            </group>
            {/* Ice, volcanic */}
            {["ice", "volcanic"].map((biome, i) => (
              <group key={biome} position={[2 + i * 14, 0, 26]}>
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[5, 0.01, 4]} receiveShadow><planeGeometry args={[10, 8]} /><meshLambertMaterial color="#3a3835" /></mesh>
                <RockWall side="n" a={0} b={10} w={10} h={8} height={1.1} seed={3} biome={biome} tier="full" />
                <RockWall side="w" a={0} b={8} w={10} h={8} height={1.1} seed={4} biome={biome} tier="full" />
                <RockWall side="e" a={0} b={8} w={10} h={8} height={1.1} seed={5} biome={biome} tier="full" />
                <CaveDressing w={10} h={8} seed={10 * 31 + 8} biome={biome} tier="full" takenKey="" />
                <Atmosphere mood={moodOf("cave", "Den", "squalid", biome)} look={lookOf("squalid", biome)} w={10} h={8} tier="full" />
                <Label at={[5, 0.1, 9.5]} text={`cave: ${biome}`} />
              </group>
            ))}
            {/* The mood of each kind of room: a floor, a couch and a table under its light */}
            {[["cantina", "Main bar"], ["palace", "Audience chamber"], ["medcenter", "Ward"], ["garrison", "Barracks"], ["tenements", "Apartments"], ["engineering", "Reactor room"], ["spaceport", "Docking bay"], ["armsmith", "Sales floor"], ["ruin", "Inner sanctum"], ["garrison", "Detention block"]].map(([b, r], i) => {
              const wealth = wealthOf(b, r);
              return (
                <group key={`${b}${r}`} position={[(i % 5) * 9 - 14, 0, 42 + Math.floor(i / 5) * 8]}>
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[3.5, 0.01, 2.5]} receiveShadow><planeGeometry args={[7, 5]} /><meshLambertMaterial color="#3a3a40" /></mesh>
                  <group position={[0.5, 0, 0.5]}><Furniture name="Couch" w={2} h={1} look={lookOf(wealth)} /></group>
                  <group position={[3.5, 0, 2]}><Furniture name="Table" w={1} h={1} look={lookOf(wealth)} /></group>
                  <Atmosphere mood={moodOf(b, r, wealth)} look={lookOf(wealth)} w={7} h={5} tier="full" />
                  <Label at={[3.5, 0.1, 5.8]} text={`${b}: ${r} (${wealth})`} />
                </group>
              );
            })}
          </>
        )}
        <OrbitControls target={look} makeDefault />
      </Canvas>
      {section === "saberCombo" && <SaberComboPanel duel={duel} set={setDuel} caption={caption} />}
      {section === "boards" && <BoardPanel game={query.get("game") ?? "dejarik"} />}
      {section === "clash" && <ClashPanel cfg={clash} set={setClash} caption={caption} />}
      {section === "fight" && <FightPanel cfg={fight} set={setFight} cmd={fightCmd} caption={caption} />}
    </div>
  );
}
