# TODO (the one list)
Consolidated 2026-12-09 from: SW5E_AI_GUIDE.md §10-11, Archive/audit/TRIAGE.md (open T-items), Archive/ITEM_TODO.md, Archive/HANDOFF.md, PRs #15-#17 (merged 2026-12-09) and the 2026-12-09 mechanics audit (devkit/systems.json).
Format: `## <system id> Name` (ids as in devkit/systems.json; the Dev Kit reads this file), then `- [ ] P1|P2|P3 text (source)`. Tick `[x]` when done and delete ticked lines after a while; git keeps history. P1 = next, P2 = soon, P3 = later.

## decisions Waiting for the user
- [ ] P2 An API-based game master (Phase 5): build it? Until then the local Gemma model writes NPC lines and the copy-paste GM loop stays (gm card)
- [ ] P3 Encounter budgets: where to get SW5e's own encounter-building table? The sw5e.com import has no game-master book, so the 5e figures are used (tabletop card)
- [ ] P2 Accept major package upgrades to clear npm audit's 2 critical / 22 high (zod, express)? (T-023)
- [ ] P3 Is a level-3 caster dying to a Hive Rat too hard? (T-026)
- [ ] P3 Which git email for commits? (T-042)

## cohesion Loose ends between the parts (the shooter and RPG modes stay two ways to play)
- [ ] P2 Split the giant files by system (your OK 2026-12-09: new files only to hold code moved out of a giant one, never for new features). Left: shared/logic/index.ts (10.1k lines: the world generator, the law, the trade) and GameBoard's play screen, one 10,600-line function (split it into parts that hold their own state: fight, shop, talk, road; each checked in the browser)

## sfx Sound effects
- [ ] P2 Make the samples for the sound bank (SeptaBee or CC0) and listen-check with soundlab spectrograms (guide §10.8); the bank is wired (client/public/audio/sfx/manifest.json, code-made fallbacks)

## melee Melee and lightsabers
- [ ] P2 Real clash, deflect, hum and ignite sounds (audit)

## voices AI dialogue and speech
- [ ] P2 Try Kokoro TTS (Apache-2.0, more natural) against Piper on this PC's CPU (research 2026-12-09)
- [ ] P3 Accents per species; comms-call screen polish (guide §8)

## render Graphics
- [ ] P2 Frame rate in big districts on the HD 530 and phones: the numbers are on the render card. Next: fewer draw calls (a building is one mesh a finish, drawn again into the near shadow map: one merged shadow shape a building)

## phone Phone
- [ ] P2 Walk the phone checklist on the real phone (Archive/audit/05_phone_checklist.md; T-028)

## tests Tests and code health
- [ ] P3 Circular imports (T-034): only shared/logic/index.ts with the files moved out of it is left (on purpose, safe because nothing in them runs at load); undeclared tool packages (T-025)
- [ ] P3 Run the full e2e on the test copy after big merges (needs the test-menu build; `node devkit/ctl.mjs start test`, `wait test`, `e2e play --on test`, then `start prod`)
- [ ] P2 e2e/stairs.mjs: its stair-block and roof sections are out of date since the 2026-11-06 stair redesign (a host opens onto a landing, flights join by seams, the roof by a "Roof landing"; it fails the same on the old code); its mezzanine part passes on the 2026-12-09 build, which exercises the moved stairs.tsx

## ops Running
- [ ] P3 Backups run only while you are logged on. To make them run when logged off too: Task Scheduler, task "SW5e backup", Properties, "Run whether user is logged on or not" (Windows asks for your password). A system setting: yours to change, not Claude's
