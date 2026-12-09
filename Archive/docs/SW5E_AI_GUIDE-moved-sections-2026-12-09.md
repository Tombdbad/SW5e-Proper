# Sections moved out of SW5E_AI_GUIDE.md on 2026-12-09 (written 2026-11-07)
Their open items were merged into TODO.md. Kept here as history.

## 10. Module planning menu (ready-to-discuss, ordered by user pull)
Each is a self-contained plan topic for an external AI. "Touch" lists the files.
1. **Clip-baking animation pipeline** (§9.4): cheers/seats/death/throw/instrument/draw. Touch `limbs.ts`, `models.tsx` Mover, new `tools/bake-clip.mjs`, `shared/art/clips`.
2. **Weapon animation channel**: swing/draw/ignite/recoil of the weapon model via a `part` attribute + shader about named pivots (`itemModels.json` `parts/sockets`). Touch `limbs.ts`, `ItemModel.tsx`, `weapons.ts`.
3. **Projectiles & visible gear effects**: thrown items flying, placed mines (hidden until noticed), barriers/portals drawn, fire spread. Touch `FightScene` in `LocalMap.tsx`, `gear.ts`.
4. **Architecture follow-ups**: gantry rings on round rooms (`gantryPlan` radius 4 only), kit ramps/bridges/pylons/tiers as real pieces, openings in square walls, radial districts/plazas, building family by type (skill `sw5e-architecture`). Known glitch: a foliage blot can touch the lowest flight in seed 23.
5. **Species heads**: Ithorian, Duros, Bith, Gran, Kel Dor, Quarren, Weequay, Cerean; blink/eye movement; cloth; foot-planting on stairs; AAA character LOD.
6. **Shooter depth**: Force powers, class features, maneuvers in real time; crouch/cover; enemy path-finding (foes can stick behind walls); bolt sounds/impacts; enemy saber swings; co-op shared fights.
7. **AI dialogue v2**: feed quests/rumours/wares into the card; short conversation memory; Gemma-driven barks in fights; fix third-person narration; **party-member voice**; comms calls (NPC calling the party; ship transceiver between worlds).
8. **Audio**: SeptaBee-authored cue bank, music, weapon/ship/UI SFX, helmet/comlink IRs; positional audio; nothing has been auditioned by an AI.
9. **Items**: `ITEM_TODO.md` gaps: 18 weapon properties unread (auto, penetrating, dire, piercing, thrown/versatile two-hand), enhanced text-only rows (40 adventuring gear, 18 weapons…), container protection, mods shown on items (`mod` sockets), inventory 3D viewer, rarity tint, ship parts in loot, Strength/Cumbersome on overland pace.
10. **World/economy**: regard from contracts/theft/gifts; family-tree view; existing campaigns lack genders/families; chandler shop type; witness interception; palace summons known to dialogue.
11. **Co-op completion**: trip minigame shared (gunner/passenger actually aim), crew roles in starship fights, two players in one fight.
12. **Phone/PWA (Phase 4)**: manifest/icons, bundle size, shelf-stock lazy loading (50 files ≈30 s in software rendering), touch HUD polish.
13. **Ops**: restart prod elevated; encrypted backups on Windows (old nightly pg_dump timer was Linux); optional public HTTPS only if asked (Caddy + login).
14. **Housekeeping** (ask first): ~85 of 205 client files unreachable, duplicate legacy stores/schemas (`unifiedSchema/compatSchema`), root-level one-off scripts (`migrate.ts`, `fixSpecies*`, `.replit`…), `attached_assets/`.

## 11. Known open issues / honest "not done" list (cross-module)
- Prod is likely still the **old build** until the user restarts it as Administrator (`HANDOFF` 2026-11-06); confirm with `/api/…` build id or the app.
- Browser checks never done: drum walls at several radii, tube walkway from in/outside, mount/climb animations, beast sizes vs riders (a dewback may be under 1.8 m: raise `MAX_SPAN.large`), spiral stair on a station, water-craft helm-mount animation, phone behaviour of many recent features, e2e not re-run after the architecture work. Saved buildings keep old columns.
- Dice-heavy flows (lock picking, Sleight of Hand, door sensors) verified by tests/reading, not end-to-end in the browser.
- Rules gaps: multiclassing; archetypes granting casting to non-casters (9 of 137) give no power points; weapon proficiency from species/feats; exotic weapons; ~283 of 465 powers only "cast and described"; powers with delayed damage; creatures larger than a square; opportunity attacks; area powers; encounter budgets use 5e numbers.
- Companion limits: single best attack, no leveling/powers; no mounted combat.
- Disease isn't a hazard; carried lights don't light the map; fire doesn't spread.
- Rendering: Babylon bridge draws fat lines 1 px; software-rendering frame rates are low; cube-shadow lamps only on desktop tier.

## 14. Where the older docs are wrong or stale (corrections)
| Doc claim | Reality |
|---|---|
| REVIVAL_NOTES header: branch `revive`, Oracle VM, systemd `sw5e`, `journalctl`, apt Tailscale | Work is on **`main`** (also branches `babylon`, `nov5-wiring`, `stairwell`, `revive` remote); hosting is the **Windows PC** (`windows-start.ps1`). VM/systemd/backup-timer text is historical. |
| "Phase 5 GM: NOT started" | A **local Gemma 4 E2B** dialogue/STT system exists; the manual copy-paste GM tab remains; only an *API* GM is gated. |
| "tsc: several hundred errors" | tsc is clean (rule 4, verified by earlier sessions; re-check before committing). |
| "Piper NOT installed" (voices §625) | Installed 2026-10-30 and is the active engine (same file, line 633). |
| three.js renders the 3D map | **Babylon** draws; three builds/raycasts (merged 2026-10-31). |
| HANDOFF 2026-11-06: stairwell branch "not merged yet" | Commit a658f7b on `main` is the stairwell work and **is on `main`** (verified: `git branch --contains` lists main and stairwell); only the user's admin restart of prod is outstanding. |
| REVIVAL_NOTES "Status" top bullets (10-13…10-19) | Superseded by later sections; "Done/Next/Findings/crosscheck" sections describe Phase 1-2 and the **original code review** (many items fixed). The "sw5e.com crosscheck" lists wrongs that the data import fixed. |
| ITEM_TODO "Rewritten 2026-10-21" | Numbers are tool-generated, but prose gaps predate the 11-02/03 shooter-gear work; run `npm run audit:items` and re-read gaps before trusting. |
| CLAUDE.md: ".replit/Replit" files, `migrate.ts` etc. | Dead legacy at repo root. |
| Mixar skill: "MCP connector not used without go-ahead; account 0 credits" | MCP is now connected in this environment (user enabled); credits still not to be spent without the user. |
| Entire REVIVAL_NOTES (585 KB) | Use as an *archive/index by heading* (`grep -n '^## '`), not a briefing. This file replaces it for orientation. |

