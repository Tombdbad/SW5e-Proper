# TODO (the one list)
Consolidated 2026-12-09 from: SW5E_AI_GUIDE.md §10-11, Archive/audit/TRIAGE.md (open T-items), Archive/ITEM_TODO.md, Archive/HANDOFF.md, PRs #15-#17 (merged 2026-12-09) and the 2026-12-09 mechanics audit (devkit/systems.json).
Format: `## <system id> Name` (ids as in devkit/systems.json; the Dev Kit reads this file), then `- [ ] P1|P2|P3 text (source)`. Tick `[x]` when done and delete ticked lines after a while; git keeps history. P1 = next, P2 = soon, P3 = later.

## decisions Waiting for the user
- [ ] P1 Which feature families become rules first: archetypes, species traits, maneuvers? Rest stays "text, player decides"? (T-012)
- [ ] P1 Which power families to make automatic in the tabletop fight (Kill, Ruin, Kolto Reserve...)? (T-016)
- [ ] P2 Fighting masteries, weapon focuses, supremacies: build them or hide the features? (T-018)
- [ ] P2 Accept major package upgrades to clear npm audit's 2 critical / 22 high (zod, express)? (T-023)
- [ ] P3 Is a level-3 caster dying to a Hive Rat too hard? (T-026)
- [ ] P3 Which git email for commits? (T-042)

## cohesion Loose ends between the parts (the shooter and RPG modes stay two ways to play)
- [ ] P1 One shared rules layer for what a weapon, power or feature does, used by both useCombat.ts and shooter.ts (audit). Looked at 2026-12-11: the two fights already start from the same fight kit that GameBoard builds from the character's gear (rangedWeapon, rangedDice, rangedProps, powers ...), and the shooter turns it into per-second numbers (`gunOf`, `bladeOf`, realtimePowers.ts) because it has no dice, which is by design. The real overlap: weapon property words read twice (useCombat `propertyNumber`; the shooter's regexes on `rangedProps`) and powers read twice from their text (rules.ts `powerEffect` for the tabletop, realtimePowers.ts for the shooter). A first small step: one property reader in shared/logic/gear.ts for both. The rest needs a design decision (which numbers the shooter should take from the tabletop's reading of a power)
- [ ] P1 Start activities in the world: bookmaker, sabacc dealer, race marshal, pit sign-up as people/places on the 3D map, double tap to start (audit)
- [ ] P3 The crew counts in a dogfight (a gunner's skill on the guns, a pilot's on the turn). The rest of "space fights connect" is done: shooter mode flies the dogfight from the party ship's sheet and hull and writes the result back (`engage`, `finishSpaceFight` in GameBoard)
- [ ] P2 Card games and Dejarik on the 3D table; the panel only for the player's hand (audit)
- [ ] P2 Split the giant files by system (your OK 2026-12-09: new files only to hold code moved out of a giant one, never for new features). 2026-12-09: the pieces that cut out whole are out, 12 pieces, about 9,250 lines (index.ts 17.5k -> 10.1k, GameBoard 12.2k -> 10.9k, LocalMap 7.4k -> 7.0k). 2026-12-12: a 13th, the ships and ship interiors out of models.tsx (8.1k -> 7.3k, into Map/shipModels.tsx) and a 14th, the droids, creatures and walking machines (7.3k -> 5.7k, into Map/creatureModels.tsx); models.tsx re-exports both. Next cut-whole candidates in models.tsx: the speeder and craft seats and guns (SpeederModel, craftLayout, buildMake), the buildings and settlements (BuildingModel), the furniture. Left, and not a cut and paste: GameBoard's play screen is one 10,600-line function (split it into parts that hold their own state: fight, shop, talk, road; each checked in the browser); in index.ts the world generator and the law (once a system there is next worked on); in LocalMap RoomShell and the scenes

## sfx Sound effects
- [x] P1 Listen to the seven new gun shots and the plan's gaps, then tune (done 2026-12-11: SOUND_PLAN table in interiors/fx.ts kept true by tests/combat/sounds.test.ts; seven shot kinds measured at the party's -6 dBFS tier; the tabletop fight plays shots, hits, hurt, blasts, powers and falls). 2026-12-24: every made sound now plays (clash and ignite in both fights, reload in the tabletop, cancel on backing-out buttons, error on error messages; the tabletop has no doors)
- [ ] P2 Power sounds per element (Force lightning, push, heal; tech) (audit). (Positional: done 2026-12-24)
- [ ] P2 Make the samples for the sound bank (SeptaBee or CC0) and listen-check with soundlab spectrograms (guide §10.8). The bank is wired since 2026-12-24: client/public/audio/sfx/manifest.json, code-made fallbacks
- [ ] P3 Speeder and pod engines richer (audit). (Done 2026-12-24: other ships whoosh past in a dogfight.) (Done 2026-12-11: the party's own engine hums in a dogfight, a ship's in space, a repulsor's in the air)
- [ ] P3 Helmet/comlink impulse responses wired (draft IRs exist, never listened to) (guide §8)

## powers Force and tech powers
- [ ] P2 Visible beams, waves, shields, holograms and drones for tech powers (audit)
- [ ] P2 Next families automatic in the tabletop fight (after the decision above) (T-016)
- [ ] P3 Rime, Sonic and Ionic Strike (weapon-strike powers) with the next power families (T-016). (Done 2026-12-24/27: area powers catch everyone in them and their squares show before the cast; later damage for Acid Dart, Corrosive Sphere, Hysteria)

## bodies Bodies and animation
- [ ] P2 More motion-captured clips into play (the clip baker is done, 2026-12-12: tools/bake-clips.mjs, shared/art/clips.json, /dev/models?section=clips; in play: deaths backwards, hits, unarmed blows, kneeling at a medpac; 2026-12-13/24: the empty-handed cast, every third blow with a blade, people talking on their feet, reloading (shooter and tabletop), the tabletop's medpacs, stims and blade oils (kneeling over one who is down, a hand out otherwise); Roll in the Fights viewer's dodge). Also wired 2026-12-24: PickUp_Table for loot and shelf stock, Interact on locks and guard consoles, the kneel when gathering. Baked, not yet wired: Roll in a real fight. In the library, not baked: dancing, sitting down and up, jumps, swimming, crouch-walking (add to WANTED in the baker)
- [ ] P2 Weapon model channel: ignite, draw, sheathe, recoil of the weapon itself (guide §10.2)
- [ ] P2 A tap on a way out can open the window beside it: in the entrance of Cantina "Crimson Nexu" (seed 7, a round room) a tap on "Outside" opens "Small window" and the party stays inside, so e2e "3D map: a tap on the way out" fails every time (found 2026-12-27; the same on 1fe09d3, before the planted feet). A way in or out should win over a window at the same spot, as a person does over furniture (`Hit`, `person`, in LocalMap.tsx)
- [ ] P2 Three e2e play steps fail on 1fe09d3 as on bb63b91 (2026-12-27, drawn by the graphics card too): "force moves: a crate pushed" (the crate's card does not come up, or closes), "beast and stable" (the dealer's stock does not come up) and "speeders: a base's bike" (the click on Take it times out with the button on screen). Not looked into. On the software renderer "road trip", "real-time moves", "streets: a gang", "crafting" and "refining" failed too in the one full run (79 of 88 passed); all five pass on the graphics card. The "choose a mode" window can trip the test: give a test campaign `specialRules: { mode: "tabletop" }`
- [ ] P2 Movement, steps 3 to 6 (the user's two movement labs, plan approved 2026-12-27; steps 1 and 2, planted feet and looking, are done: `limbs.ts` footwork, lookStep): balance in shooter fights (a house rule: pushes, catch-steps, knock-downs; tabletop stays by the book), limp falls that follow the push (looks only, at most 1.5 ms a body), unarmed styles (Teräs Käsi, Echani; Wrruushi, Stava and a cantina brawler from lore, looks only), climbing and vaulting (shown in the gallery first)
- [ ] P3 Cloth; a Kel Dor head (35 heads exist since PRs #15/#16, the rest of that list among them)

## melee Melee and lightsabers
- [ ] P2 Real clash, deflect, hum and ignite sounds (audit)

## shooter Shooter fights
- [ ] P3 Shooter ignores encumbrance: wanted? (T-037)

## tabletop Tabletop fights
- [ ] P3 Encounter budgets from SW5e, not plain 5e (guide §11): blocked, the sw5e.com import holds no SW5e encounter table

## beasts Beasts and mounts
- [ ] P3 Mounted combat in shooter-mode fights; foes choosing to strike the mount (guide §11). (Done 2026-12-27: fighting from the saddle in the turn-based fight)
- [ ] P3 Beasts in chases and races (audit)

## companions Companions

## voices AI dialogue and speech
- [ ] P2 Try Kokoro TTS (Apache-2.0, more natural) against Piper on this PC's CPU (research 2026-12-09)
- [ ] P3 Accents per species; comms-call screen polish (guide §8)

## spaceflight Space flight
- [ ] P2 Co-op crew roles: pilot and gunners in one ship (guide §10.11)

## speeders Speeders
- [ ] P2 Co-op passengers aim on trips (guide §10.11)

## cards Card games

## dejarik Dejarik
- [ ] P2 Hologram creatures on the 3D holotable, with attack animations (audit)

## pit Pit
- [ ] P3 Show bet-on bouts as real fights on the pit floor (audit)

## gear Gear
- [ ] P3 Mods shown on item models; 3D inventory viewer; rarity tint; ship parts in loot (guide §10.9)

## characters Characters
- [ ] P2 Feature families as rules (after the decision above) (T-012)

## people People

## architecture Buildings
- [ ] P3 Gantry rings on round rooms bigger than radius 4; ramps, bridges, pylons as kit pieces (guide §10.4)

## render Graphics
- [ ] P2 Frame rate in big districts on the HD 530 and phones (guide §11)

## phone Phone
- [ ] P2 Walk the phone checklist on the real phone (Archive/audit/05_phone_checklist.md; T-028)

## tests Tests and code health
- [ ] P2 Tests for screens and the database routes (T-035). Done 2026-12-11: the rules-data and world routes (server/sw5eRoutes.ts, over real HTTP: tests/server/sw5eRoutes.test.ts). Left: server/routes.ts (characters, campaigns, debriefs: needs the test database, so the suite would need Postgres up) and the pages and panels (the browser scripts in e2e/ cover them)
- [ ] P3 Nine circular imports, one inside shared/logic/index.ts (T-034; the file split of 2026-12-09 added more on purpose: index.ts and the files moved out of it import each other, safe because nothing in them runs at load); undeclared tool packages (T-025). Done 2026-12-11: the `require` in characterLanguageProcessor (T-033), which crashed a character with no motive in its backstory
- [ ] P3 Run the full e2e on the test copy after big merges (needs the test-menu build; `node devkit/ctl.mjs start test`, `wait test`, `e2e play --on test`, then `start prod`)
- [ ] P2 e2e/stairs.mjs: its stair-block and roof sections are out of date since the 2026-11-06 stair redesign (a host opens onto a landing, flights join by seams, the roof by a "Roof landing"; it fails the same on the old code); its mezzanine part passes on the 2026-12-09 build, which exercises the moved stairs.tsx

## ops Running
- [ ] P3 Backups run only while logged on: consider a task that runs whether logged on or not (CLAUDE.md)
