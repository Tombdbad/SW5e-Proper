# TODO (the one list)
Consolidated 2026-12-09 from: SW5E_AI_GUIDE.md §10-11, Archive/audit/TRIAGE.md (open T-items), Archive/ITEM_TODO.md, Archive/HANDOFF.md, PRs #15-#17 (merged 2026-12-09) and the 2026-12-09 mechanics audit (devkit/systems.json).
Format: `## <system id> Name` (ids as in devkit/systems.json; the Dev Kit reads this file), then `- [ ] P1|P2|P3 text (source)`. Tick `[x]` when done and delete ticked lines after a while; git keeps history. P1 = next, P2 = soon, P3 = later.

## decisions Waiting for the user
- [ ] P2 An API-based game master (Phase 5): build it? Until then the local Gemma model writes NPC lines and the copy-paste GM loop stays (gm card)
- [ ] P3 Encounter budgets: where to get SW5e's own encounter-building table? The sw5e.com import has no game-master book, so the 5e figures are used (tabletop card)
- [ ] P2 Accept major package upgrades to clear npm audit's 2 critical / 22 high (zod, express)? (T-023)
- [ ] P3 Is a level-3 caster dying to a Hive Rat too hard? (T-026)
- [ ] P3 Which git email for commits? (T-042)

## sfx Sound effects
- [ ] P2 Make the samples for the sound bank (SeptaBee or CC0) and listen-check with soundlab spectrograms (guide §10.8); the bank is wired (client/public/audio/sfx/manifest.json, code-made fallbacks)

## melee Melee and lightsabers
- [ ] P2 Real clash, deflect, hum and ignite sounds (audit)

## voices AI dialogue and speech
- [ ] P2 Try Kokoro TTS (Apache-2.0, more natural) against Piper on this PC's CPU (research 2026-12-09)
- [ ] P3 Accents per species; comms-call screen polish (guide §8)

## world One walkable city (the user, 2026-12-31: "make a whole city one continuous walkable map ... pivot immediately to this")
- [ ] P2 Stage 1, the land: done for the districts that lie wholly on a district's own ground (240 squares and more across: levelled for them, what is walked near the buildings unchanged; tests/world/layouts.test.ts); the farther ones are not drawn. All of a big city in sight needs one land for the settlement, read by each district at its place in `cityLayout`, and the districts' levels re-planned on it (saved worlds are test data)
- [ ] P1 Stage 1, the rest: the next district got ready in the background while the party walks towards its signpost; walking off the street end crosses without a tap; a fade, not the loading screen, when no new kind of room is in it
- [ ] P2 Stage 2: each building's still parts joined into one mesh (fewer draw calls), and the shells of the near districts swapped for the real buildings as the party comes close
- [ ] P2 Stage 3: districts streamed in and out by distance (no loading screen after the first); stage 4: encounters, the law's searches and co-op by the neighbourhood the party is in

## render Graphics
- [ ] P2 Frame rate in big districts on the HD 530 and phones: the numbers are on the render card. Next: fewer draw calls for what is in view (a building is one mesh a finish, about 480 pieces in a street)
- [ ] P1 Loading: a district's first visit downloaded about 55 MB (31.5 MB pictures, 12.8 MB models; e2e/lights.mjs `load`). Since 2026-12-31 the build saves every JPEG again (tools/optimizeDist.mjs: 62.6 MB to 19.1 MB); not yet timed in a built game in the browser (the test copy does not start from the Dev Kit's chat). Next: compressed textures (KTX2/Basis: 4-6x less graphics memory, and no 1.2-1.5 s of uploading pictures, `texImage2D`), or half-size pictures for the lite tier and phones
- [ ] P1 Loading: the district's loading screen (one room of each kind got ready in turn) is up 30-45 s on a first visit and about 7 s coming back; the page takes 9-10 s more to put the place up before it (on the preview, e2e/lights.mjs `load`, with a profile of that wait: 1.2-1.5 s of it uploading pictures, `texImage2D`). What the screen waits on (e2e/lights.mjs prints each step and what is not ready): on a first visit its first four or five kinds of room take about 5 s each, the base set of about 85 shaders compiling (200-300 meshes waiting in the first step), the other sixteen a fraction of a second each; coming back, the browser has those shaders on disk. Shorter: fewer different shaders in a street (materials and light set-ups that differ only a little made one)
- [ ] P2 Cheaper graphics, the rest of the list: skip buildings hidden behind nearer ones (occlusion), corner shading baked into the kit pieces, simpler models in the middle distance; a Gaussian-splat backdrop tried behind one district and timed

## phone Phone
- [ ] P2 Walk the phone checklist on the real phone (Archive/audit/05_phone_checklist.md; T-028)

## tests Tests and code health
- [ ] P3 Run the full e2e on the test copy after big merges (needs the test-menu build; `node devkit/ctl.mjs start test`, `wait test`, `e2e play --on test`, then `start prod`)

## ops Running
- [ ] P3 Backups run only while you are logged on. To make them run when logged off too: Task Scheduler, task "SW5e backup", Properties, "Run whether user is logged on or not" (Windows asks for your password). A system setting: yours to change, not Claude's
