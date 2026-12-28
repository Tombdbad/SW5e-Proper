// What a tap or a key on the map does, by what it was aimed at.
import { trailOf, districtAt, type Rect, dayOf, hourOf, lawAt, unitOf as hashUnit, nemesisAmbush, ambushIn, type Occupant, ambushEncounter, deliveredResult, addRenown, statBlockOccupant, setDown, settlementOf, type Exit, outsideClimbs, trapsIn, updateArea, fallPlan, type World, PIT_CLIMB_DC, type Area, type Ride, type Encounter, type Learner, type Standing, type AmmoRider, type Companion, type Base, type Crime, type FallGear, type Ship, type PartyVehicle, type LootCache, type PartyShip } from "@shared/logic";
import { noEncounters, useClock, usePlacing, usePartySpot, useTable } from "@/components/Map/LocalMap";
import { pickHunter, huntParty, beginHunt } from "@shared/logic/nemesis";
import { toast } from "sonner";
import monsterData from "@shared/data/sw5e/monsters.json";
import type { Sw5eMonster } from "@shared/data";
import type { MapAction } from "@/components/Map/GalaxyMap";
import { modifier, type PlayState } from "@/components/Play/playState";
import { useDisplay } from "@/components/Map/interiors/display";
import { getStarshipSize } from "@/lib/sw5e/starships";
import type { PlayMode } from "@shared/logic/shooter";
import type { Combatant } from "@/lib/stores/useCombat";
import type { TableOpponent } from "@/components/Games/SabaccTable";
import type { District } from "@shared/logic/districts";
import type { StatProfile } from "@shared/logic/worldModel";
import type { Character } from "@/lib/stores/useCharacter";
import type { Arena } from "@/lib/stores/useCombat";
import type { DescribedOutcome, PowerMark, PowerMotion, PowerStrike, BuffMods, AbilityScores, PowerArea, PowerLater } from "@/lib/sw5e/rules";
import type { CombatFeature } from "@/lib/sw5e/characterCalculation";
import type { AmmoFamily } from "@shared/logic/gear";
import type { PieceType } from "@shared/logic/bases";
import type { ClimbGear, Pull } from "@shared/logic/roomLayout";
import type { Mover } from "@shared/logic/traffic";

export interface UseActNeeds {
  exits: Exit[];
  world: World | null;
  here: Area | null;
  inCombat: boolean;
  dead: any;
  exploring: boolean;
  leaveBy: (exit: Exit, ride?: Ride) => Promise<void>;
  encounterHere: Encounter | null;
  districtHere: District | undefined;
  character: any;
  clockMinutes: number;
  clockNow: () => number;
  level: number;
  latestWorld: () => World | undefined;
  saveCampaign: (changes: Record<string, any>) => Promise<void>;
  learner: Learner;
  saveCharacter: (changes: Record<string, any>) => Promise<void>;
  closeEncounter: (w: World) => World;
  standing: Standing;
  pass: (minutes: number) => { timeElapsed: { total: number; days: number; hours: number; minutes: number; }; };
  equipmentData: any[];
  fightArea: React.MutableRefObject<string | null>;
  fightAreas: React.MutableRefObject<string[]>;
  playMode: PlayMode;
  fightAroundParty: (enemies: any[], withParty?: boolean) => boolean;
  foe: (o: Occupant, id: string, name: string) => { id: string; name: string; hp: number; maxHp: number; initiative: number; armorClass: number; attackBonus: number; damageDice: string; rangedAttacker: boolean; saves: Record<string, number> | undefined; profile: StatProfile | undefined; statBlockId: string | undefined; speed: number; reach: number; range: [number, number] | undefined; size: string | undefined; creature: string | undefined; role: string; species: string | undefined; };
  lastSavedHp: React.MutableRefObject<number | null>;
  lastSavedPoints: React.MutableRefObject<number | null>;
  lastSavedOther: React.MutableRefObject<number | null>;
  lastSavedUses: React.MutableRefObject<string | null>;
  play: PlayState;
  fightBegun: React.MutableRefObject<boolean>;
  initiateCombat: (player: Character, enemies: Omit<Combatant, "isPlayer">[], weapons?: Partial<Combatant>, surprise?: boolean, arena?: Arena, playerAt?: { x: number; y: number; }, allies?: Omit<Combatant, "isPlayer">[]) => void;
  fighterNow: () => any;
  combatKit: () => { powers: { bonus?: any; attack: any; dc: any; modifier: number; text?: string | undefined; outcome?: DescribedOutcome | undefined; mark?: PowerMark | undefined; summary: string; motion: PowerMotion | undefined; kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other"; dice?: string; damageType?: string; strike?: PowerStrike; buff?: BuffMods; temp?: string; dodge?: boolean; flat?: boolean; save?: keyof AbilityScores; halfOnSave?: boolean; halfOnMiss?: boolean; conditions?: string[]; conditionRounds?: number; repeatSave?: boolean; hitPointPool?: string; endsOnAttack?: boolean; endsOnDamage?: boolean; onSelf?: boolean; concentration?: boolean; area?: PowerArea; later?: PowerLater; tradition: "force" | "tech"; name: string; level: number; cost: number; range: number | undefined; castTime: "bonus" | "action" | "reaction" | "long"; }[]; otherPoints?: number; otherKind?: "force" | "tech"; mounted?: { id: string; name: string; hp: number; maxHp: number; ac: number; speed: number; size: string | undefined; dex: number; } | undefined; saves: { [k: string]: number; }; stealth: number; features: CombatFeature[]; uses: Record<string, number>; focus: number; reach: number; range: [number, number] | undefined; role: string; boons: { attack: number | undefined; damage: number | undefined; damageFlat: number | undefined; ac: number | undefined; poison: { dice: string; dc: number; } | undefined; }; high: { name: string; ability: string | undefined; rounds: number; temp: string | undefined; low: boolean; die: number | undefined; } | undefined; armorClass: any; powerPoints: any; saveEdges: { up: string[]; down: string[]; }; vulnerable: string[]; speed: number; conditionImmune?: string[] | undefined; immune?: string[] | undefined; resist?: string[] | undefined; unarmed: { name: string; dice: string; attack: any; damage: any; type: string; }; detonator?: { range: number; paired: string[]; } | undefined; holster?: { ready: boolean; } | undefined; burst?: string | undefined; heavyArmor?: boolean | undefined; climber?: { speed: true | undefined; hookFeet: number | undefined; } | undefined; slowFall?: true | undefined; fly?: number | undefined; maxHp?: number | undefined; hp?: number | undefined; exhaustion: any; decoy: any; athletics: number; acrobatics: number; burden: boolean; rangedDice: string | undefined; rangedWeapon: string | undefined; rangedAttack: number | undefined; rangedDamage: number | undefined; rangedProps: string[] | undefined; rangedType: string | undefined; rangedSwitch: { dice: string; types: string[]; } | undefined; offhand: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; } | undefined; tempHp: any; helped: true | undefined; rangedFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; meleeFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; ammo: { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined; hideMode: 0 | 1 | -1; armorProps: { absorb: number; regulated: true | undefined; reactive: number | undefined; avoidant: number | undefined; insulated: number | undefined; imbalanced: true | undefined; shield: number | undefined; }; bipod: any; braced: any; meleeDice: string | undefined; meleeWeapon: string | undefined; meleeAttack: number | undefined; meleeDamage: number | undefined; meleeProps: string[] | undefined; thrown: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; range: [number, number]; ability: "strength" | "dexterity"; returning: boolean; left: number; } | undefined; meleeType: string | undefined; meleeAbility: "strength" | "dexterity" | undefined; } | { powers: { bonus?: any; attack: any; dc: any; modifier: number; text?: string | undefined; outcome?: DescribedOutcome | undefined; mark?: PowerMark | undefined; summary: string; motion: PowerMotion | undefined; kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other"; dice?: string; damageType?: string; strike?: PowerStrike; buff?: BuffMods; temp?: string; dodge?: boolean; flat?: boolean; save?: keyof AbilityScores; halfOnSave?: boolean; halfOnMiss?: boolean; conditions?: string[]; conditionRounds?: number; repeatSave?: boolean; hitPointPool?: string; endsOnAttack?: boolean; endsOnDamage?: boolean; onSelf?: boolean; concentration?: boolean; area?: PowerArea; later?: PowerLater; tradition: "force" | "tech"; name: string; level: number; cost: number; range: number | undefined; castTime: "bonus" | "action" | "reaction" | "long"; }[]; otherPoints?: number; otherKind?: "force" | "tech"; mounted?: { id: string; name: string; hp: number; maxHp: number; ac: number; speed: number; size: string | undefined; dex: number; } | undefined; saves: { [k: string]: number; }; stealth: number; features: CombatFeature[]; uses: Record<string, number>; focus: number; reach: number; range: [number, number] | undefined; role: string; boons: { attack: number | undefined; damage: number | undefined; damageFlat: number | undefined; ac: number | undefined; poison: { dice: string; dc: number; } | undefined; }; high: { name: string; ability: string | undefined; rounds: number; temp: string | undefined; low: boolean; die: number | undefined; } | undefined; armorClass: any; powerPoints: any; saveEdges?: undefined; vulnerable: string[]; speed: number; conditionImmune?: string[] | undefined; immune?: string[] | undefined; resist?: string[] | undefined; unarmed: { name: string; dice: string; attack: any; damage: any; type: string; }; detonator?: { range: number; paired: string[]; } | undefined; holster?: { ready: boolean; } | undefined; burst?: string | undefined; heavyArmor?: boolean | undefined; climber?: { speed: true | undefined; hookFeet: number | undefined; } | undefined; slowFall?: true | undefined; fly?: number | undefined; maxHp?: number | undefined; hp?: number | undefined; exhaustion: any; decoy: any; athletics: number; acrobatics: number; burden: boolean; rangedDice: string | undefined; rangedWeapon: string | undefined; rangedAttack: number | undefined; rangedDamage: number | undefined; rangedProps: string[] | undefined; rangedType: string | undefined; rangedSwitch: { dice: string; types: string[]; } | undefined; offhand: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; } | undefined; tempHp: any; helped: true | undefined; rangedFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; meleeFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; ammo: { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined; hideMode: 0 | 1 | -1; armorProps: { absorb: number; regulated: true | undefined; reactive: number | undefined; avoidant: number | undefined; insulated: number | undefined; imbalanced: true | undefined; shield: number | undefined; }; bipod: any; braced: any; meleeDice: string | undefined; meleeWeapon: string | undefined; meleeAttack: number | undefined; meleeDamage: number | undefined; meleeProps: string[] | undefined; thrown: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; range: [number, number]; ability: "strength" | "dexterity"; returning: boolean; left: number; } | undefined; meleeType: string | undefined; meleeAbility: "strength" | "dexterity" | undefined; } | { powers: { bonus?: any; attack: any; dc: any; modifier: number; text?: string | undefined; outcome?: DescribedOutcome | undefined; mark?: PowerMark | undefined; summary: string; motion: PowerMotion | undefined; kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other"; dice?: string; damageType?: string; strike?: PowerStrike; buff?: BuffMods; temp?: string; dodge?: boolean; flat?: boolean; save?: keyof AbilityScores; halfOnSave?: boolean; halfOnMiss?: boolean; conditions?: string[]; conditionRounds?: number; repeatSave?: boolean; hitPointPool?: string; endsOnAttack?: boolean; endsOnDamage?: boolean; onSelf?: boolean; concentration?: boolean; area?: PowerArea; later?: PowerLater; tradition: "force" | "tech"; name: string; level: number; cost: number; range: number | undefined; castTime: "bonus" | "action" | "reaction" | "long"; }[]; otherPoints?: number; otherKind?: "force" | "tech"; mounted?: { id: string; name: string; hp: number; maxHp: number; ac: number; speed: number; size: string | undefined; dex: number; } | undefined; saves: { [k: string]: number; }; stealth: number; features: CombatFeature[]; uses: Record<string, number>; focus: number; reach: number; range: [number, number] | undefined; role: string; boons: { attack: number | undefined; damage: number | undefined; damageFlat: number | undefined; ac: number | undefined; poison: { dice: string; dc: number; } | undefined; }; high: { name: string; ability: string | undefined; rounds: number; temp: string | undefined; low: boolean; die: number | undefined; } | undefined; armorClass: any; powerPoints: any; saveEdges: { up: string[]; down: string[]; }; vulnerable?: undefined; speed: number; conditionImmune?: string[] | undefined; immune?: string[] | undefined; resist?: string[] | undefined; unarmed: { name: string; dice: string; attack: any; damage: any; type: string; }; detonator?: { range: number; paired: string[]; } | undefined; holster?: { ready: boolean; } | undefined; burst?: string | undefined; heavyArmor?: boolean | undefined; climber?: { speed: true | undefined; hookFeet: number | undefined; } | undefined; slowFall?: true | undefined; fly?: number | undefined; maxHp?: number | undefined; hp?: number | undefined; exhaustion: any; decoy: any; athletics: number; acrobatics: number; burden: boolean; rangedDice: string | undefined; rangedWeapon: string | undefined; rangedAttack: number | undefined; rangedDamage: number | undefined; rangedProps: string[] | undefined; rangedType: string | undefined; rangedSwitch: { dice: string; types: string[]; } | undefined; offhand: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; } | undefined; tempHp: any; helped: true | undefined; rangedFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; meleeFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; ammo: { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined; hideMode: 0 | 1 | -1; armorProps: { absorb: number; regulated: true | undefined; reactive: number | undefined; avoidant: number | undefined; insulated: number | undefined; imbalanced: true | undefined; shield: number | undefined; }; bipod: any; braced: any; meleeDice: string | undefined; meleeWeapon: string | undefined; meleeAttack: number | undefined; meleeDamage: number | undefined; meleeProps: string[] | undefined; thrown: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; range: [number, number]; ability: "strength" | "dexterity"; returning: boolean; left: number; } | undefined; meleeType: string | undefined; meleeAbility: "strength" | "dexterity" | undefined; } | { powers: { bonus?: any; attack: any; dc: any; modifier: number; text?: string | undefined; outcome?: DescribedOutcome | undefined; mark?: PowerMark | undefined; summary: string; motion: PowerMotion | undefined; kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other"; dice?: string; damageType?: string; strike?: PowerStrike; buff?: BuffMods; temp?: string; dodge?: boolean; flat?: boolean; save?: keyof AbilityScores; halfOnSave?: boolean; halfOnMiss?: boolean; conditions?: string[]; conditionRounds?: number; repeatSave?: boolean; hitPointPool?: string; endsOnAttack?: boolean; endsOnDamage?: boolean; onSelf?: boolean; concentration?: boolean; area?: PowerArea; later?: PowerLater; tradition: "force" | "tech"; name: string; level: number; cost: number; range: number | undefined; castTime: "bonus" | "action" | "reaction" | "long"; }[]; otherPoints?: number; otherKind?: "force" | "tech"; mounted?: { id: string; name: string; hp: number; maxHp: number; ac: number; speed: number; size: string | undefined; dex: number; } | undefined; saves: { [k: string]: number; }; stealth: number; features: CombatFeature[]; uses: Record<string, number>; focus: number; reach: number; range: [number, number] | undefined; role: string; boons: { attack: number | undefined; damage: number | undefined; damageFlat: number | undefined; ac: number | undefined; poison: { dice: string; dc: number; } | undefined; }; high: { name: string; ability: string | undefined; rounds: number; temp: string | undefined; low: boolean; die: number | undefined; } | undefined; armorClass: any; powerPoints: any; saveEdges?: undefined; vulnerable?: undefined; speed: number; conditionImmune?: string[] | undefined; immune?: string[] | undefined; resist?: string[] | undefined; unarmed: { name: string; dice: string; attack: any; damage: any; type: string; }; detonator?: { range: number; paired: string[]; } | undefined; holster?: { ready: boolean; } | undefined; burst?: string | undefined; heavyArmor?: boolean | undefined; climber?: { speed: true | undefined; hookFeet: number | undefined; } | undefined; slowFall?: true | undefined; fly?: number | undefined; maxHp?: number | undefined; hp?: number | undefined; exhaustion: any; decoy: any; athletics: number; acrobatics: number; burden: boolean; rangedDice: string | undefined; rangedWeapon: string | undefined; rangedAttack: number | undefined; rangedDamage: number | undefined; rangedProps: string[] | undefined; rangedType: string | undefined; rangedSwitch: { dice: string; types: string[]; } | undefined; offhand: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; } | undefined; tempHp: any; helped: true | undefined; rangedFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; meleeFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; ammo: { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined; hideMode: 0 | 1 | -1; armorProps: { absorb: number; regulated: true | undefined; reactive: number | undefined; avoidant: number | undefined; insulated: number | undefined; imbalanced: true | undefined; shield: number | undefined; }; bipod: any; braced: any; meleeDice: string | undefined; meleeWeapon: string | undefined; meleeAttack: number | undefined; meleeDamage: number | undefined; meleeProps: string[] | undefined; thrown: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; range: [number, number]; ability: "strength" | "dexterity"; returning: boolean; left: number; } | undefined; meleeType: string | undefined; meleeAbility: "strength" | "dexterity" | undefined; } | { powers: { bonus?: any; attack: any; dc: any; modifier: number; text?: string | undefined; outcome?: DescribedOutcome | undefined; mark?: PowerMark | undefined; summary: string; motion: PowerMotion | undefined; kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other"; dice?: string; damageType?: string; strike?: PowerStrike; buff?: BuffMods; temp?: string; dodge?: boolean; flat?: boolean; save?: keyof AbilityScores; halfOnSave?: boolean; halfOnMiss?: boolean; conditions?: string[]; conditionRounds?: number; repeatSave?: boolean; hitPointPool?: string; endsOnAttack?: boolean; endsOnDamage?: boolean; onSelf?: boolean; concentration?: boolean; area?: PowerArea; later?: PowerLater; tradition: "force" | "tech"; name: string; level: number; cost: number; range: number | undefined; castTime: "bonus" | "action" | "reaction" | "long"; }[]; otherPoints?: number; otherKind?: "force" | "tech"; mounted?: { id: string; name: string; hp: number; maxHp: number; ac: number; speed: number; size: string | undefined; dex: number; } | undefined; saves: { [k: string]: number; }; stealth: number; features: CombatFeature[]; uses: Record<string, number>; focus: number; reach: number; range: [number, number] | undefined; role: string; boons: { attack: number | undefined; damage: number | undefined; damageFlat: number | undefined; ac: number | undefined; poison: { dice: string; dc: number; } | undefined; }; high: { name: string; ability: string | undefined; rounds: number; temp: string | undefined; low: boolean; die: number | undefined; } | undefined; armorClass: any; powerPoints: any; saveEdges: { up: string[]; down: string[]; }; vulnerable: string[]; speed?: number | undefined; conditionImmune?: string[] | undefined; immune?: string[] | undefined; resist?: string[] | undefined; unarmed: { name: string; dice: string; attack: any; damage: any; type: string; }; detonator?: { range: number; paired: string[]; } | undefined; holster?: { ready: boolean; } | undefined; burst?: string | undefined; heavyArmor?: boolean | undefined; climber?: { speed: true | undefined; hookFeet: number | undefined; } | undefined; slowFall?: true | undefined; fly?: number | undefined; maxHp?: number | undefined; hp?: number | undefined; exhaustion: any; decoy: any; athletics: number; acrobatics: number; burden?: undefined; rangedDice: string | undefined; rangedWeapon: string | undefined; rangedAttack: number | undefined; rangedDamage: number | undefined; rangedProps: string[] | undefined; rangedType: string | undefined; rangedSwitch: { dice: string; types: string[]; } | undefined; offhand: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; } | undefined; tempHp: any; helped: true | undefined; rangedFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; meleeFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; ammo: { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined; hideMode: 0 | 1 | -1; armorProps: { absorb: number; regulated: true | undefined; reactive: number | undefined; avoidant: number | undefined; insulated: number | undefined; imbalanced: true | undefined; shield: number | undefined; }; bipod: any; braced: any; meleeDice: string | undefined; meleeWeapon: string | undefined; meleeAttack: number | undefined; meleeDamage: number | undefined; meleeProps: string[] | undefined; thrown: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; range: [number, number]; ability: "strength" | "dexterity"; returning: boolean; left: number; } | undefined; meleeType: string | undefined; meleeAbility: "strength" | "dexterity" | undefined; } | { powers: { bonus?: any; attack: any; dc: any; modifier: number; text?: string | undefined; outcome?: DescribedOutcome | undefined; mark?: PowerMark | undefined; summary: string; motion: PowerMotion | undefined; kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other"; dice?: string; damageType?: string; strike?: PowerStrike; buff?: BuffMods; temp?: string; dodge?: boolean; flat?: boolean; save?: keyof AbilityScores; halfOnSave?: boolean; halfOnMiss?: boolean; conditions?: string[]; conditionRounds?: number; repeatSave?: boolean; hitPointPool?: string; endsOnAttack?: boolean; endsOnDamage?: boolean; onSelf?: boolean; concentration?: boolean; area?: PowerArea; later?: PowerLater; tradition: "force" | "tech"; name: string; level: number; cost: number; range: number | undefined; castTime: "bonus" | "action" | "reaction" | "long"; }[]; otherPoints?: number; otherKind?: "force" | "tech"; mounted?: { id: string; name: string; hp: number; maxHp: number; ac: number; speed: number; size: string | undefined; dex: number; } | undefined; saves: { [k: string]: number; }; stealth: number; features: CombatFeature[]; uses: Record<string, number>; focus: number; reach: number; range: [number, number] | undefined; role: string; boons: { attack: number | undefined; damage: number | undefined; damageFlat: number | undefined; ac: number | undefined; poison: { dice: string; dc: number; } | undefined; }; high: { name: string; ability: string | undefined; rounds: number; temp: string | undefined; low: boolean; die: number | undefined; } | undefined; armorClass: any; powerPoints: any; saveEdges?: undefined; vulnerable: string[]; speed?: number | undefined; conditionImmune?: string[] | undefined; immune?: string[] | undefined; resist?: string[] | undefined; unarmed: { name: string; dice: string; attack: any; damage: any; type: string; }; detonator?: { range: number; paired: string[]; } | undefined; holster?: { ready: boolean; } | undefined; burst?: string | undefined; heavyArmor?: boolean | undefined; climber?: { speed: true | undefined; hookFeet: number | undefined; } | undefined; slowFall?: true | undefined; fly?: number | undefined; maxHp?: number | undefined; hp?: number | undefined; exhaustion: any; decoy: any; athletics: number; acrobatics: number; burden?: undefined; rangedDice: string | undefined; rangedWeapon: string | undefined; rangedAttack: number | undefined; rangedDamage: number | undefined; rangedProps: string[] | undefined; rangedType: string | undefined; rangedSwitch: { dice: string; types: string[]; } | undefined; offhand: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; } | undefined; tempHp: any; helped: true | undefined; rangedFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; meleeFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; ammo: { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined; hideMode: 0 | 1 | -1; armorProps: { absorb: number; regulated: true | undefined; reactive: number | undefined; avoidant: number | undefined; insulated: number | undefined; imbalanced: true | undefined; shield: number | undefined; }; bipod: any; braced: any; meleeDice: string | undefined; meleeWeapon: string | undefined; meleeAttack: number | undefined; meleeDamage: number | undefined; meleeProps: string[] | undefined; thrown: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; range: [number, number]; ability: "strength" | "dexterity"; returning: boolean; left: number; } | undefined; meleeType: string | undefined; meleeAbility: "strength" | "dexterity" | undefined; } | { powers: { bonus?: any; attack: any; dc: any; modifier: number; text?: string | undefined; outcome?: DescribedOutcome | undefined; mark?: PowerMark | undefined; summary: string; motion: PowerMotion | undefined; kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other"; dice?: string; damageType?: string; strike?: PowerStrike; buff?: BuffMods; temp?: string; dodge?: boolean; flat?: boolean; save?: keyof AbilityScores; halfOnSave?: boolean; halfOnMiss?: boolean; conditions?: string[]; conditionRounds?: number; repeatSave?: boolean; hitPointPool?: string; endsOnAttack?: boolean; endsOnDamage?: boolean; onSelf?: boolean; concentration?: boolean; area?: PowerArea; later?: PowerLater; tradition: "force" | "tech"; name: string; level: number; cost: number; range: number | undefined; castTime: "bonus" | "action" | "reaction" | "long"; }[]; otherPoints?: number; otherKind?: "force" | "tech"; mounted?: { id: string; name: string; hp: number; maxHp: number; ac: number; speed: number; size: string | undefined; dex: number; } | undefined; saves: { [k: string]: number; }; stealth: number; features: CombatFeature[]; uses: Record<string, number>; focus: number; reach: number; range: [number, number] | undefined; role: string; boons: { attack: number | undefined; damage: number | undefined; damageFlat: number | undefined; ac: number | undefined; poison: { dice: string; dc: number; } | undefined; }; high: { name: string; ability: string | undefined; rounds: number; temp: string | undefined; low: boolean; die: number | undefined; } | undefined; armorClass: any; powerPoints: any; saveEdges: { up: string[]; down: string[]; }; vulnerable?: undefined; speed?: number | undefined; conditionImmune?: string[] | undefined; immune?: string[] | undefined; resist?: string[] | undefined; unarmed: { name: string; dice: string; attack: any; damage: any; type: string; }; detonator?: { range: number; paired: string[]; } | undefined; holster?: { ready: boolean; } | undefined; burst?: string | undefined; heavyArmor?: boolean | undefined; climber?: { speed: true | undefined; hookFeet: number | undefined; } | undefined; slowFall?: true | undefined; fly?: number | undefined; maxHp?: number | undefined; hp?: number | undefined; exhaustion: any; decoy: any; athletics: number; acrobatics: number; burden?: undefined; rangedDice: string | undefined; rangedWeapon: string | undefined; rangedAttack: number | undefined; rangedDamage: number | undefined; rangedProps: string[] | undefined; rangedType: string | undefined; rangedSwitch: { dice: string; types: string[]; } | undefined; offhand: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; } | undefined; tempHp: any; helped: true | undefined; rangedFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; meleeFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; ammo: { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined; hideMode: 0 | 1 | -1; armorProps: { absorb: number; regulated: true | undefined; reactive: number | undefined; avoidant: number | undefined; insulated: number | undefined; imbalanced: true | undefined; shield: number | undefined; }; bipod: any; braced: any; meleeDice: string | undefined; meleeWeapon: string | undefined; meleeAttack: number | undefined; meleeDamage: number | undefined; meleeProps: string[] | undefined; thrown: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; range: [number, number]; ability: "strength" | "dexterity"; returning: boolean; left: number; } | undefined; meleeType: string | undefined; meleeAbility: "strength" | "dexterity" | undefined; } | { powers: { bonus?: any; attack: any; dc: any; modifier: number; text?: string | undefined; outcome?: DescribedOutcome | undefined; mark?: PowerMark | undefined; summary: string; motion: PowerMotion | undefined; kind: "attack" | "save" | "heal" | "condition" | "buff" | "strike" | "other"; dice?: string; damageType?: string; strike?: PowerStrike; buff?: BuffMods; temp?: string; dodge?: boolean; flat?: boolean; save?: keyof AbilityScores; halfOnSave?: boolean; halfOnMiss?: boolean; conditions?: string[]; conditionRounds?: number; repeatSave?: boolean; hitPointPool?: string; endsOnAttack?: boolean; endsOnDamage?: boolean; onSelf?: boolean; concentration?: boolean; area?: PowerArea; later?: PowerLater; tradition: "force" | "tech"; name: string; level: number; cost: number; range: number | undefined; castTime: "bonus" | "action" | "reaction" | "long"; }[]; otherPoints?: number; otherKind?: "force" | "tech"; mounted?: { id: string; name: string; hp: number; maxHp: number; ac: number; speed: number; size: string | undefined; dex: number; } | undefined; saves: { [k: string]: number; }; stealth: number; features: CombatFeature[]; uses: Record<string, number>; focus: number; reach: number; range: [number, number] | undefined; role: string; boons: { attack: number | undefined; damage: number | undefined; damageFlat: number | undefined; ac: number | undefined; poison: { dice: string; dc: number; } | undefined; }; high: { name: string; ability: string | undefined; rounds: number; temp: string | undefined; low: boolean; die: number | undefined; } | undefined; armorClass: any; powerPoints: any; saveEdges?: undefined; vulnerable?: undefined; speed?: number | undefined; conditionImmune?: string[] | undefined; immune?: string[] | undefined; resist?: string[] | undefined; unarmed: { name: string; dice: string; attack: any; damage: any; type: string; }; detonator?: { range: number; paired: string[]; } | undefined; holster?: { ready: boolean; } | undefined; burst?: string | undefined; heavyArmor?: boolean | undefined; climber?: { speed: true | undefined; hookFeet: number | undefined; } | undefined; slowFall?: true | undefined; fly?: number | undefined; maxHp?: number | undefined; hp?: number | undefined; exhaustion: any; decoy: any; athletics: number; acrobatics: number; burden?: undefined; rangedDice: string | undefined; rangedWeapon: string | undefined; rangedAttack: number | undefined; rangedDamage: number | undefined; rangedProps: string[] | undefined; rangedType: string | undefined; rangedSwitch: { dice: string; types: string[]; } | undefined; offhand: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; } | undefined; tempHp: any; helped: true | undefined; rangedFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; meleeFocus?: "exposed" | "shaken" | "twice" | "die" | undefined; ammo: { weapon: string; family: AmmoFamily; max: number; left: number; round: string | undefined; plain: string; riders: Record<string, AmmoRider>; reserves: Record<string, number>; free: boolean; shotsPer: Record<string, number>; } | undefined; hideMode: 0 | 1 | -1; armorProps: { absorb: number; regulated: true | undefined; reactive: number | undefined; avoidant: number | undefined; insulated: number | undefined; imbalanced: true | undefined; shield: number | undefined; }; bipod: any; braced: any; meleeDice: string | undefined; meleeWeapon: string | undefined; meleeAttack: number | undefined; meleeDamage: number | undefined; meleeProps: string[] | undefined; thrown: { name: string; dice: string; attack: number; damage: number; type: string; props: string[]; range: [number, number]; ability: "strength" | "dexterity"; returning: boolean; left: number; } | undefined; meleeType: string | undefined; meleeAbility: "strength" | "dexterity" | undefined; };
  party: Companion[];
  allyOf: (c: Companion) => { id: string; name: string; hp: number; maxHp: number; initiative: number; armorClass: number; attackBonus: number; damageDice: string; rangedAttacker: boolean; saves: Record<string, number> | undefined; profile: StatProfile | undefined; statBlockId: string | undefined; speed: number; reach: number; range: [number, number] | undefined; size: string | undefined; creature: string | undefined; species: string | undefined; role: string; };
  buildingHere: Area | undefined;
  pieceTypeFor: (name: string) => PieceType | undefined;
  baseHere: Base | undefined;
  setPicked: (next: { kind: "area" | "occupant" | "ship" | "vehicle" | "companion" | "asset" | "window" | "piece" | "cart"; id: string; name?: string; } | null) => void;
  OPENS: string[];
  setViewId: React.Dispatch<React.SetStateAction<string | null>>;
  switchOn: (name: string) => undefined;
  switchOff: (name: string) => void;
  fallOutside: (feet: number, jumped: boolean) => Promise<number | null>;
  lawUnseen: (what: string, crime: Crime) => boolean;
  travel: (exit: Exit, chosen?: Ride, cleared?: boolean) => undefined;
  climbGear: ClimbGear;
  airFlyer: { n: string; f: number | undefined; };
  skilled: (skill: string) => any;
  proficiency: number;
  gravityNow: () => Pull;
  fallGear: (jumped: boolean) => FallGear;
  fallDamage: (dice: number, sides: number, halved: boolean) => number;
  setCameFrom: React.Dispatch<React.SetStateAction<string | null>>;
  setTableGame: React.Dispatch<React.SetStateAction<{ areaId: string; id: string; name: string; place: string; players: TableOpponent[]; croupier?: { id: string; name: string; }; unit: number | null; chips: number; } | null>>;
  scene: (World & { moving: Mover[]; based: Record<string, Ship[]>; } & { party: Companion[]; beasts: any[]; riding: string | undefined; afloat: string | undefined; parked: any; starships: any; carts: { handler: string | null; id: string; name: string; pack: string[]; mode: "push" | "pull"; parked?: { areaId: string; x: number; y: number; } | null; }[]; }) | null;
  setHelmOpen: React.Dispatch<React.SetStateAction<boolean>>;
  disembarkNow: () => undefined;
  vehicles: PartyVehicle[];
  patchPlay: (changes: Record<string, any>) => Promise<void>;
  harvest: (cache: LootCache) => Promise<undefined>;
  lootWatched: boolean;
  takeLoot: (cache: LootCache) => Promise<void>;
  aboardShip: PartyShip | undefined;
}

export function useAct({
  exits, world, here, inCombat, dead, exploring, leaveBy, encounterHere, districtHere, character, clockMinutes, clockNow, level, latestWorld,
  saveCampaign, learner, saveCharacter, closeEncounter, standing, pass, equipmentData, fightArea, fightAreas, playMode, fightAroundParty, foe,
  lastSavedHp, lastSavedPoints, lastSavedOther, lastSavedUses, play, fightBegun, initiateCombat, fighterNow, combatKit, party, allyOf, buildingHere,
  pieceTypeFor, baseHere, setPicked, OPENS, setViewId, switchOn, switchOff, fallOutside, lawUnseen, travel, climbGear, airFlyer, skilled, proficiency,
  gravityNow, fallGear, fallDamage, setCameFrom, setTableGame, scene, setHelmOpen, disembarkNow, vehicles, patchPlay, harvest, lootWatched, takeLoot,
  aboardShip,
}: UseActNeeds) {

  // A door, a way out or a secret way walked up to on the map: go through it
  const travelTo = (areaId: string, secret = false, squares = 0) => {
    const ways = exits.filter((e) => e.to === areaId && !e.hidden);
    let exit = ways.find((e) => !!e.secret === secret) ?? ways[0];
    // From the street of a district, the way in to another of its buildings is walked to across
    // the district (a minute for about fifty squares, at the pace of a street)
    if (!exit && world && here && here.kind === "building") {
      const target = world.areas[areaId];
      const there = trailOf(world, areaId).find((a) => a.kind === "building");
      const sameDistrict = !!there && districtAt(world, there.id)?.id === districtAt(world, here.id)?.id;
      if (target?.kind === "room" && sameDistrict && (secret ? target.secretEntry?.found : target.gateway)) {
        exit = { to: areaId, via: "enter", label: secret ? "Slip in through the way to" : "Walk to", travel: `${Math.max(10, Math.round(squares * 1.5))} m`, ...(secret ? { secret: true } : {}) };
      }
    }
    if (!exit || inCombat || dead || exploring) return;
    leaveBy(exit);
  };
  const gangHolds = encounterHere?.kind === "robbery" && (encounterHere.phase === "ambush" || encounterHere.phase === "surround");

  // The party has walked into an alley: in a lawless place a gang may be waiting in it (see ambushIn). It starts
  // at the ends of the alley; the map brings it to the party, bars the ways out and has it stand round them.
  const ambush = async (alley: Rect) => {
    if (!world || !districtHere || !character || world.encounter || inCombat || dead || noEncounters()) return;
    if (clockMinutes < (world.encounterNext ?? 0)) return;
    const day = dayOf(clockMinutes);
    const hour = Math.floor(hourOf(clockMinutes));
    // One who holds a grudge may be the one waiting in the alley (shared/logic/nemesis.ts): in the law's eye they are slower to come
    const bold = lawAt(world, districtHere.settlementId) === 0 || hashUnit(`${districtHere.id}|${day}|${hour}|nemesis-law`) < 0.5;
    const hunter = world.nemeses && bold ? pickHunter(world.nemeses, { now: clockNow(), settlementId: districtHere.settlementId, level }) : undefined;
    if (hunter && world.nemeses) {
      const current = latestWorld() ?? world;
      if (current.encounter) return;
      const hunt = huntParty(hunter);
      const encounter = nemesisAmbush(current, districtHere, alley, hunt, hunter.id, day, hour, clockNow());
      saveCampaign({ galaxyMap: { ...current, nemeses: beginHunt(current.nemeses ?? world.nemeses, hunter.id, clockNow()), encounter, encounterSeen: encounter.id } });
      toast.warning(`${hunter.name} has found you!`);
      return;
    }
    if (!ambushIn(world, districtHere, alley, day, hour)) return;
    try {
      const response = await fetch("/api/world/gang", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ level, seed: `${day}-${hour}-${alley.x}-${alley.y}` }) });
      if (!response.ok) return;
      const gang = (await response.json()) as Occupant[];
      const current = latestWorld() ?? world;
      if (current.encounter || !gang.length) return;
      const encounter = ambushEncounter(current, districtHere, alley, gang, day, hour, clockNow());
      saveCampaign({ galaxyMap: { ...current, encounter, encounterSeen: encounter.id } });
      toast.warning("A gang closes in from both ends of the alley!");
    } catch {
      /* no gang this time */
    }
  };

  // A person in need has been taken where they had to go
  const deliverEncounter = () => {
    const open = world?.encounter;
    if (!world || !character || !open || open.kind !== "help" || open.phase !== "follow") return;
    const result = deliveredResult(open, learner, open.target ? world.areas[open.target]?.name : undefined);
    if (result.credits) saveCharacter({ credits: (character.credits ?? 0) + result.credits });
    saveCampaign({ galaxyMap: closeEncounter(world), ...(result.renown && open.faction ? { factionInfluence: addRenown(standing, open.faction, result.renown) } : {}), ...pass(5) });
    toast.success(result.message);
  };

  // An ambush on the road stood and fought, or a chase lost: the trip is finished (the party is at its end) and the riders still after it
  // close in at the roadside, on open ground with a few rocks for cover; their leader down, the rest ride off (the gang's rule)
  // A sea beast on a swimmer (LocalMap SeaBeasts, house rule): the fight is in the water, with nothing to stand behind
  const seaBeastFight = (name: string) => {
    const monster = (monsterData as unknown as Sw5eMonster[]).find((m) => m.name === name);
    if (!monster || !character || inCombat || character.currentHp <= 0) return;
    toast.error(`The ${name.toLowerCase()} is on you in the water!`);
    const occupant = statBlockOccupant(monster, equipmentData as any, `sea-${Math.floor(useClock.getState().minutes)}`, 1, "creature", "hostile");
    fightArea.current = null;
    fightAreas.current = [];
    // (the shooter mode: in the water where the party swims, in real time)
    if (playMode === "shooter" && fightAroundParty([foe(occupant, `${occupant.id}-0`, occupant.name)])) return;
    lastSavedHp.current = character.currentHp;
    lastSavedPoints.current = character.currentForcePoints;

    lastSavedOther.current = character.currentOtherPoints ?? 0;
    lastSavedUses.current = JSON.stringify(play.featureUses ?? {});
    fightBegun.current = true;
    initiateCombat(fighterNow(), [{ ...foe(occupant, `${occupant.id}-0`, occupant.name), x: 10, y: 4, z: 0 }] as any, combatKit(), false, { width: 16, height: 12, assets: [], open: true, floor: "sea" }, { x: 3, y: 6 }, party.filter((c) => c.hp > 0).map(allyOf));
  };
  const placePiece = (areaId: string, x: number, y: number, face: number, indoors: boolean) => {
    const placing = usePlacing.getState().piece;
    usePlacing.getState().set(null);
    if (!placing || !world || !buildingHere) return;
    const type = pieceTypeFor(placing.item);
    const equipment = [...(character.equipment ?? [])];
    const at = equipment.indexOf(placing.item);
    if (!type || at < 0) return;
    const done = setDown(world, { buildingId: buildingHere.id, settlementId: settlementOf(world, buildingHere.id), type, item: placing.item, areaId, x, y, face, place: indoors ? "indoors" : "outdoors", minute: clockNow() });
    if (done.error) return toast.error(done.error);
    equipment.splice(at, 1);
    saveCharacter({ equipment });
    saveCampaign({ galaxyMap: done.world, ...pass(type.minutes) });
    toast.success(`${type.name} set down${baseHere ? ` at ${baseHere.name}` : ": a camp is made here"} (${type.minutes} min${type.lb ? `; holds ${type.lb} lb` : ""}${type.shelter ? "; a shelter to sleep in" : ""}).`);
  };

  // What was asked for on the 3D map
  const act = (action: MapAction) => {
    if (!world || !here) return;
    if (action.type === "select") setPicked({ kind: "area", id: action.areaId });
    else if (action.type === "open") {
      const place = world.areas[action.areaId];
      // A building one move away is walked to, so that its surroundings can be walked in
      const exit = place?.kind === "building" && !trailOf(world, here.id).some((a) => a.id === place.id) ? exits.find((e) => e.to === place.id && !e.hidden && !e.needsShip && !e.locked) : undefined;
      setPicked(null);
      if (exit && !inCombat && !dead && !exploring) leaveBy(exit);
      else if (place && OPENS.includes(place.kind)) setViewId(place.id);
    } else if (action.type === "note") toast.info(action.text);
    // The real-time moves (interiors/air.ts): a pack lit or put out for a flight, a fall out of the air (rolled as any fall), and a way up the
    // building in front: the leap, the hook's line or flight, as the exit of that way (its check and its climb as before)
    else if (action.type === "power") { if (action.on) switchOn(action.name); else switchOff(action.name); }
    else if (action.type === "fall") void fallOutside(action.feet, false);
    // Flown down onto a roof or a balcony of the street (the pack carried the party over its edge, higher than its balustrade): it stands there
    else if (action.type === "alight") {
      if (inCombat || dead || exploring) return;
      if (!lawUnseen("Flying onto a roof", "trespass")) return;
      usePartySpot.getState().stand(action.areaId, action.x, action.y);
      travel({ to: action.areaId, via: "enter", label: "Fly down onto", travel: "" } as Exit);
    }
    else if (action.type === "climb") {
      if (inCombat || dead || exploring) return;
      const gear = action.how === "leap" ? { reach: climbGear.reach } : action.how === "hook" ? { hookFeet: climbGear.hookFeet, lineFeet: climbGear.lineFeet } : { flying: airFlyer?.n };
      // (off the edge of a roof or balcony: down to the street)
      const way = outsideClimbs(world, here.id, gear).find((e) => e.via === (action.down ? "leave" : "enter"));
      if (way) void leaveBy(way);
      else toast.error(action.how === "hook" ? "The hook's line is too short for that." : action.how === "fly" ? "No way up there by flight." : "That is beyond your jump.");
    }
    else if (action.type === "alley") void ambush(action.alley);
    else if (action.type === "encounter") {
      const open = world?.encounter;
      if (!world || !open) return;
      if (action.step === "met" && open.phase === "approach") saveCampaign({ galaxyMap: { ...world, encounter: { ...open, phase: "talk" } } });
      else if (action.step === "delivered") deliverEncounter();
      else if (action.step === "surrounded" && open.phase === "ambush") saveCampaign({ galaxyMap: { ...world, encounter: { ...open, phase: "surround" } } });
      else if (action.step === "talk") toast.info(open.text);
    } else if (action.type === "near") {
      // Passive Wisdom (Perception), by the Player's Handbook: 10 + the modifier, noticed without searching
      const room = world.areas[action.areaId];
      const passive = 10 + modifier(character.abilityScores?.wisdom) + (skilled("perception") ? proficiency : 0);
      // A loose flagstone over a pit (DC 12, more where it is more dangerous)
      const loose = room ? trapsIn(room, false) : [];
      if (room?.layout && loose.length && passive >= 12 + room.danger) {
        toast.success(`You notice a loose flagstone that sounds hollow (passive Perception ${passive} against DC ${12 + room.danger}).`);
        saveCampaign({ galaxyMap: updateArea(world, room.id, { layout: { ...room.layout, assets: room.layout.assets.map((a) => (loose.some((l) => l.id === a.id) ? { ...a, name: "Pit trap" } : a)) } }).world });
        return;
      }
      if (!room?.secretEntry || room.secretEntry.found || passive < room.secretEntry.dc) return;
      toast.success(`You notice a ${room.secretEntry.name.toLowerCase()}${room.id === here.id ? "" : ` into ${room.name}`} (passive Perception ${passive} against DC ${room.secretEntry.dc}).`);
      saveCampaign({ galaxyMap: { ...world, areas: { ...world.areas, [room.id]: { ...room, secretEntry: { ...room.secretEntry, found: true } } } } });
    }
    else if (inCombat || dead || exploring) return;
    else if (action.type === "trap") {
      // The flagstone gives way: a fall of a level (1d6, never to the last hit point outside a fight)
      const room = world.areas[action.areaId];
      const trap = room?.layout?.assets.find((a) => a.id === action.id);
      const pit = trap?.ref ? world.areas[trap.ref] : undefined;
      if (!room?.layout || !trap || !pit) return;
      // A repulsor pack running slows the fall: no damage (its text: descent slowed to 60 feet a round); so does flight running. The
      // world's pull and heavy armour as for any fall (fallPlan, house rules)
      const plan = fallPlan(10, gravityNow().g, fallGear(false));
      const slowed = !!plan.safe;
      const fall = slowed ? 0 : fallDamage(plan.dice, plan.die, false);
      const hp = Math.max(1, (character.currentHp ?? 0) - fall);
      const galaxyMap: World = {
        ...world,
        // The way out of the pit is now known (it was hidden from above)
        paths: world.paths.map((p) => ((p.from === pit.id || p.to === pit.id) && p.hidden ? { ...p, hidden: undefined } : p)),
        areas: { ...world.areas, [room.id]: { ...room, layout: { ...room.layout, assets: room.layout.assets.map((a) => (a.id === trap.id ? { ...a, name: "Pit trap" } : a)) } } },
      };
      lastSavedHp.current = hp;
      saveCharacter({ currentHp: hp });
      saveCampaign({ galaxyMap, currentLocation: pit.id, ...pass(1) });
      setCameFrom(room.id);
      toast.error(`The flagstone gives way and you fall into a pit: ${slowed ? `${plan.safe} sets you down gently` : `${fall} damage`}. Climb out (Athletics or Dexterity, DC ${PIT_CLIMB_DC}).`);
    }
    else if (action.type === "go") {
      if (gangHolds) toast.warning("The gang has you. There is no slipping through a door with them on you.");
      else travelTo(action.areaId, action.secret, action.squares);
    }
    else if (action.type === "exit") leaveBy(action.exit);
    // Sat at a card table: the stake is asked for before a card is dealt
    else if (action.type === "table") {
      if (inCombat || dead) return void useTable.getState().stand();
      setTableGame({ areaId: action.areaId, id: action.id, name: action.name, place: (scene ?? world)?.areas[action.areaId]?.name ?? action.name, players: action.players, croupier: action.croupier, unit: null, chips: 0 });
    }
    else if (action.type === "use") {
      // A droid on a dealer's plinth: the dealer comes to the counter
      const room = (scene ?? world)?.areas[action.areaId];
      const dealer = /droid plinth/i.test(action.name ?? "") ? room?.occupants.find((o) => o.trade === "droids") : undefined;
      if (dealer) {
        const shown = useDisplay.getState().droids[action.id];
        if (shown) toast.info(`${shown.name}: ${shown.price.toLocaleString("en-GB")} credits. ${dealer.name} comes over.`);
        setPicked({ kind: "occupant", id: dealer.id });
      } else setPicked({ kind: "asset", id: `${action.areaId}|${action.id}`, name: action.name });
    }
    else if (action.type === "window") setPicked({ kind: "window", id: `${action.areaId}|${action.id}`, name: action.outside ? "outside" : "inside" });
    else if (action.type === "station") {
      if (action.id === "helm") setHelmOpen(true);
      else if (action.id === "ramp") disembarkNow();
      else toast.info(stationNote[action.id] ?? action.id);
    } else if (action.type === "occupant" || action.type === "ship" || action.type === "vehicle" || action.type === "companion") setPicked({ kind: action.type, id: action.id });
    else if (action.type === "piece") setPicked({ kind: "piece", id: action.id });
    else if (action.type === "cart") setPicked({ kind: "cart", id: action.id });
    else if (action.type === "seaBeast") {
      if (action.step === "coming") toast.error(`An ${action.name.toLowerCase()} turns toward you through the water: get out of it, onto the decking or into a craft (house rule)!`);
      else seaBeastFight(action.name);
    }
    else if (action.type === "moor") {
      // (shared/logic "Over the water": the craft stays where it was left, the party steps ashore)
      const boat = vehicles.find((v) => v.id === action.id);
      saveCampaign({ vehicles: vehicles.map((v) => (v.id === action.id ? { ...v, berth: { x: action.x, y: action.y } } : v)) });
      patchPlay({ afloat: undefined });
      if (boat) toast.info(`You moor the ${boat.name} and step ashore.`);
    }
    else if (action.type === "place") placePiece(action.areaId, action.x, action.y, action.face, action.indoors);
    else if (action.type === "loot") {
      const cache = here.loot.find((c) => c.id === action.id);
      if (!cache) return;
      if (cache.node) harvest(cache);
      else if (cache.looted) toast.info(`${cache.name} is empty.`);
      else if (lootWatched) toast.error("They are watching you: that cannot be taken now.");
      else takeLoot(cache);
    } else if (action.type === "look") {
      // House rule: a look through a window shows who is in the room, without a check
      const room = (scene ?? world).areas[action.areaId];
      const seen = [...room.occupants.map((o) => `${o.count > 1 ? `${o.count} x ` : ""}${o.name} (${o.disposition})`), ...room.ships.map((ship) => ship.name)];
      toast.info(`Through the window of ${room.name}: ${seen.join(", ") || "nobody"}. (House rule: looking in needs no check.)`);
    }
  };
  const stationNote: Record<string, string> = {
    nav: "Navigation console: the courses open from here are listed at the helm.",
    guns: "Gunnery seat: the guns are manned in a ship fight.",
    engines: aboardShip ? `Engines: fuel ${aboardShip.fuel}/${getStarshipSize(aboardShip.size)?.fuelCapacity ?? "?"}${aboardShip.hyperdriveClass ? `, hyperdrive class ${aboardShip.hyperdriveClass}` : ", no hyperdrive"}.` : "Engines.",
    copilot: "Co-pilot's seat.",
  };

  return {
    act,
  };
}
