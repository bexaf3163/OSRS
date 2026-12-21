# OSRS Path — project handoff

Updated 2026-11-14. **This file alone holds project rules, architecture, state, backlog and handoff.** README.md introduces the product.

## Documentation policy

- **Binding on Claude Code, Codex and every contributor:** maintain instructions, decisions, work, backlog, verification and takeover state here. No duplicate handoffs, next-session/acceptance/status diaries, copied rules, repositories or Downloads variants. Reconcile conflicts and stale statements; label uncertainty.
- Stay within **5,000 words** by removing repetition and narrative, never by dropping a fact or moving it elsewhere. Keep the current delivery receipt; Git history/immutable release notes retain previous receipts.
- AGENTS.md and CLAUDE.md stay tiny pointers; a release copy of this file is a snapshot. Before handover, reconcile source, this file, version and test evidence.
- docs/ holds references, not task lists: SKILLS_COVERAGE.md, AUDIT_LEDGER.md (reproduce a row before repairing) and the generated COMBAT_AUDIT.md and FUNDING_COVERAGE.md. Removed documents and old release-note links resolve in Git history (`f3112228e97be4a8058eec5e2f995956b575ff9c` and later). `.codex/work-state.md` is Codex's ignored checkpoint.

## Owner requirements that remain binding

1. Preserve Claude's accepted Ledger design and fonts. Never restore an earlier redesign to make old tests pass.
2. Default training is practical and balanced: useful XP, affordable supplies, reasonable net earnings, recovery and banking. XP and Money are alternative preferences, not a screen to configure first.
3. Training moves through worthwhile methods and equipment tiers, justified by capability, cost and benefit. No static grind to the final level and no arbitrary change every ten levels.
4. Use the shared engines. New quests, monsters, recipes and methods inherit eligibility, preparation, ownership, budgeting, routing and completion contracts. A new mechanic still needs explicit shared modelling and tests.
5. Unknown is not missing, zero, unavailable or owned. Preserve provenance, bank freshness and profile identity. Never fabricate XP, quest completion, money, sale proceeds or equipment.
6. Purchases and gameplay stay manual. The program recommends, detects, records and guides; it never buys, moves, fights or eats for the player.
7. Windows desktop only. No mobile development or phone-only QA. Keep desktop resizing, OS DPI and accessibility.
8. Do not modify RuneLite Optimizer, PC-Tune or experimental graphics repositories in this work.
9. Prioritize correctness, speed and simplicity; replace retired behavior (hygiene rule 6).

## Engineering and operating contract

- English only for UI, comments, docs and communication, with canonical OSRS names. Correctness, full implementation, compatibility, accurate state and verification outrank token savings.
- Inspect code and references before editing; make focused changes and update every consumer together (rule 5). No duplicate item database, bridge transport, state store or per-skill acquisition engine.
- Preserve saves, profile identity, notes, skips, selected plans, completion conditions, item/task/step/phase IDs and explicit goals. A route skip is not proof of a game prerequisite. V14 may reorder independent quest objectives; mandatory authored intra-quest order and historical IDs remain protected.
- UNKNOWN (requirement 5) is also not connected or logged in. Distinguish bag, noted, bank, worn and usable quantities, doses and accepted alternatives; allocate physical stock once; never let simulated future stats or gear overwrite observed state.
- The app reads stats, equipment, cash, inventory and bank where supported and labels unread or stale facts. Recommendations check real skill, equipment, quest, spell, account-mode, source/access and budget constraints, not just a level or bonus.
- Preparation carries item, count, state, provenance, source, location, cost, priority, reason and carry/equip rules through one pipeline: bank withdrawal before repurchase, usable owned equivalents accepted, current-trip needs separate from future reserves.
- Shopping uses central allocations, sources, quotes, fees and optionality: no double spending, fictitious proceeds, automatic GP spending or repurchase of confirmed owned items. Manual ownership stays where game data is missing.
- Navigation has one current target; coordinate, floor, entrance, map, arrow, HUD and phase agree. Verify real transport eligibility, supplies and full detour cost; never invent coordinates or transports.
- Codex runs no real-game tests; Claude does reachable acceptance and never automates movement, combat, skilling, looting, eating, dialogue, item use or GP spending; earlier limited UI inspection is no permission for bot-like control.
- External failures never crash the app or corrupt state. Keep actionable unavailable/retry states, operational logs, watchdogs and save recovery.
- Keep updater digest/size validation, atomic writes, damaged/future-schema quarantine, pre-write external-revision guards, profile protection and backup receipts. No watchers, automatic merges or locks without a reproduced requirement.
- Mode changes never reset progress or real membership. F2P scope stays F2P on a Members account and never leaks Members prerequisites; explicit alternate strategies carry their own. Unsupported mechanics and rates stay explicit.
- The RuneLite launch (`electron/runelite-launcher.cjs`) keeps `-ea`, at least `-Xmx1024m` and the other JVM arguments; RuneLite's config.json does not override them. Bridge limits remain **64 KiB** generally (`BridgeServer.MAX_BODY`), **384 KiB** for `/prep-plan` (`MAX_SNAPSHOT`): oversized requests are explicit failures, never silently truncated or called "shown in game". Payload changes need boundary, UTF-8 and refusal tests and keep the previous valid target.
- Work through authorized tasks autonomously. Never force-push, reset or clean away valid work, or merge unrelated branches.

## Change hygiene — binding for every AI or human change

Every fix, feature, removal or redesign (app, plugin, data, tests, CSS, docs, CI) leaves the project at least as simple as before. A change that fails a listed check is not finished. If a rule blocks legitimate work, change it here with the owner; never bypass it.

1. **Put it where it belongs:** `src/app` shell, `src/state` providers, hooks and storage-backed stores, `src/ui` and `src/ledger` shared pieces, `src/features/<page>`, `src/domain/<area>` engines, `src/services` IO, `src/data` typed access over JSON in `authored/` (by hand) and `generated/`. A unit test named after one module sits beside it; scenario, audit and golden tests stay in `tests/`, browser scenarios in `scripts/test/ui/scenarios/<feature>.ts`, scripts in one purpose folder of `scripts/` (`data` for generators, `check`, `test`, `release`, `dev`). No catch-all folder and none above 25 files, tests not counted. [`npm run check-structure`]
2. **Size budget.** Soft 600, hard 1,000 lines for TS, Java and CSS. A touched file above 600 lines must not grow; split it by concern. No merging modules into big files and no one-line files without a reason (breaking a cycle is one). [check-structure]
3. **One source of truth.** Versions: only `npm run bump -- X.Y.Z "summary"`. Generated data: only the command `src/data/manifest.json` names; outside `src/data`, data is imported only via `src/data/index.ts`. Bridge payload fields: one list in `tests/bridgeContract.test.ts` (tsc checks it against `ActiveStepPayload`, the test checks every sent field, the plugin's `BridgeContractTest` matches its DTO to the generated copy). Page links: only `hrefTo` (`src/domain/pages/pages.ts`); window-storage keys: only `STORAGE_KEYS` (`src/domain/persistence/storageKeys.ts`). [check-structure]
4. **One-way layers, no cycles.** `app → features → ui/ledger → state → services → domain → data/types`. Domain areas depend bottom up: persistence and text, items, player and travel, market and quests, combat, training, prep, economy, readiness, guide. Features may reuse another feature's component, never back. `domain` has no React, network or desktop IO. Type-only imports use `import type` (`import { type X }` still loads the module). Modules Node loads from `scripts/` or `electron/` keep extensions. [check-structure, strict in CI]
5. **Reuse before adding.** Extend the existing engine, parser, normalizer, allocator or component. A second implementation of a concept is a defect.
6. **Remove in the same change.** Retiring something deletes its exclusive code, CSS, tests, fixtures, assets, data and docs in the same commit. [`npm run knip`, `npm run dead-css`]
7. **CSS.** Ledger CSS holds tokens, base and fonts only. No new `:root:root`, `:root .la-*` overrides or `!important`. A CSS or layout change needs a base-versus-head screenshot diff with no unexplained pixels (`npm run perf -- <repo> dist <port> shots`, then `npm run pixeldiff`). [dead-css]
8. **Tests.** Wait for conditions, never fixed sleeps (except a commented product timer); browser scenarios use `settle(page)`, which waits until no short timer, request or React work is pending [check-structure]. Never weaken or delete an assertion to make a change pass; adapt an obsolete one to the surviving behavior. Unit test files that mock modules or replace globals run isolated automatically (`vitest.config.ts`). Generated fixtures and documents come only from `npm run fixtures`.
9. **RuneLite plugin.** One HUD. No per-tick or per-frame scans, JSON parsing, API reads or allocations without a dirty flag; heavy planning stays in TypeScript and overlays show only when relevant. Plugin-only assets (the HUD fonts) live in `runelite-bridge/src/main/resources/`, not `public/`.
10. **Performance does not regress.** For engines, providers or bridge handling, run `npm run perf -- <repo> dist <port> timing` on base and head in both orders (identical builds read up to +10% script and +36% blocking when second) and compare with `scripts/test/perf-compare.mjs`; if the orders disagree, CPU-profile unminified builds; over +10% per-update or start-up main-thread time needs an owner decision. Memoize by identity; no expensive work in render.
11. **Verify before merge.** `npm run verify:quick` on every change; all gates before a release. Report skipped or unreachable gates; never claim them as passed.
12. **Dependencies and assets.** No new dependency, font, image or data file without a consumer; remove it with its last consumer. [knip]

Audit lessons: `runelite-bridge/build.gradle` copies `src/data/` files; `public/fonts/OFL.txt` licenses the Ledger fonts; time page switches with `SWITCH_IDLE=2500`.

## How the system is connected

```text
RuneLite observations / verified saved profile
                 ↓
bridge.tsx → PlayerState + provenance / account / freshness
                 ↓
catalogue facts + requirements + capability registries
                 ↓
trainingRouter: eligibility → model rates/costs → priority → phased path
                 ↓
methodStep / trackedTraining / training session
                 ↓
current-leg needs ──→ readiness → preparation queue
whole-goal needs ──→ allocations / Shopping / funding estimates
                 ↓
bank → available source / GE → funding if necessary → resume original activity
                 ↓
canonical current action / next phase → app + bridge payload → single Java HUD
                 ↓
new observed levels / inventory / equipment / bank / quest state recompute the plan
```

Cross-page activity selection is `resolveActiveActivity` in `src/domain/quests/activeActivity.ts` (`useActiveActivity` in `src/state/readinessContext.tsx`): explicit followed training, then committed virtual training or the admitted quest stage. Same-ID game steps retain the committed execution kit; historical marks never complete virtual training. Path, Skills, Gear, Shopping and the plugin only project shared state, and a display fix never changes requirements or completion.

### Responsibility map

| Layer | Main entry points | Extension rule |
|---|---|---|
| Game link and facts | `src/state/bridge.tsx` (parts in `bridge*.ts`), `src/domain/player/playerState.ts`, `src/state/playerStateContext.tsx`, `src/services/runeliteBridge.ts` | Reuse event processing before adding a scan or cache. |
| Requirements and readiness | `src/domain/player/requirements.ts`, `src/domain/readiness/` (`readinessEngine.ts`, `preflight.ts`), `src/state/readinessContext.tsx` | Same requirements everywhere. |
| Training catalogue and orchestration | `src/data/authored/trainingMethods.json`, `src/domain/training/trainingRouter.ts` | Data under an existing model; new calculations in a shared adapter, never an ID-specific UI branch. |
| Rates and equipment | `src/domain/training/` (`methodRates.ts`, `skillingRates.ts`, `processingRates.ts`), `src/domain/combat/` (`rangedLoadout.ts`, `magicPlan.ts`, `styleGear.ts`, `gearAdvisor.ts`) | Keep model, measured and reference rates apart. |
| Tool capabilities | `src/domain/items/toolTiers.ts`, `src/data/authored/toolProgression.json` | A purchase catalogue is not a usability whitelist. |
| Followed Skills and virtual steps | `src/domain/training/` (`skillTrack.ts`, `trackedTraining.ts`, `methodStep.ts`), `src/state/hooks/useTracked.ts`, `src/state/trainingSessionContext.tsx` | Follow the selected goal and conservative mode scope; keep the return to the original activity and stable phase IDs. |
| Acquisition | `src/domain/prep/` (`prepPlan.ts`, `prepQueue.ts`, `prepRoute.ts`, `prepEnvelope.ts`, `sourceRouter.ts`), `src/state/hooks/usePrep.ts` | Reuse banking, sources, task detection, cancellation and resumption. |
| Travel | `src/domain/travel/` (`travel.ts`, `transport.ts`, `travelInput.ts`), `src/domain/readiness/` (`liveTransport.ts`, `travelSupplies.ts`) | Explicit supported modes (contract above). |
| Quests, goals and completion | `src/data/authored/questStages.json`, `goals.json`, `src/domain/quests/` (`questSteps.ts`, `questItems.ts`, `goals.ts`, `triggers.ts`, `next-step.ts`) | Keep quest entry/preparation, branches, observed progress and prerequisite semantics. |
| Economy | `src/domain/market/` (quotes, GE tax, prices, loot value, need pricing), `src/domain/economy/` (`funding/`, `fundingPlan.ts`), `src/state/{fundingPlanContext,fundingContext}.tsx` | Reuse quotes, freshness, volume/trade limits, budget and sessions. Cash is not equipment value; future earnings are conditional. |
| Item keys | `src/domain/items/itemKey.ts` (memoized `nameKey`), `src/domain/market/shopConstants.ts` (`SAVE_GP`) | Import-free leaves; never re-create `nameKey`. |
| App recommendations | `src/features/skills/` (`TrainingCard.tsx`, `SkillDetail.tsx`, `Skills.tsx`), `src/domain/training/f2pSkillAdvice.ts` | Train is the compact recommendation; Plan explains the same result. Calculator and Reference never compete with it. |
| Quest/current-action display | `src/features/path/` (`PathWide.tsx`, `CockpitWorkspace.tsx`, `step/`, `prep/`, `combat/`) | Keep current instruction, preparation, branches, completion and route restoration. |
| Maps | `src/domain/travel/map.ts`, `src/state/hooks/useMapSources.ts`, `src/features/map/` (`StepMap.tsx`, `WorldMapModal.tsx`) | Shared coordinates and sources, game navigation (design rules below). |
| Knowledge UI | `src/features/reference/WikiDrawer.tsx`, `src/domain/travel/` (`places.ts`, `stepPlaces.ts`), reference/item/NPC data | Keep dossiers, pinning and source navigation. Reference is not a training plan. |
| Plugin | `src/domain/guide/inGameTarget.ts` (what the plugin shows for a step), `runelite-bridge/` (`BridgeServer`, `HudModel`, `OsrsPathGuideOverlay`, `GuideFont`; `OsrsPathBridgePlugin` holds the services, shared state and event handlers, which call into its `Plugin*` section classes) | One guide card (rule 9): current action, status, at most one warning, details on demand. |
| Native shell and storage | `electron/main.cjs`, `preload.cjs`, `runelite-launcher.cjs`, `src/services/desktop.ts` | Contract above, plus the authenticated launcher and `startup.log` (first-paint time). |
| Tooling | `scripts/check/check-structure.mjs`, `verify-quick.mjs`, `bump.mjs`, `perf.mjs`, `perf-compare.mjs`, `pixeldiff.mjs`, `dead-css.mjs`, `knip.json`, `vitest.config.ts` | The guards of the hygiene rules. Extend them instead of adding parallel checks. |

### Extending content without repeating old fixes

1. Add factual data with real prerequisites, kit and mechanics to the existing registry (a name, level and Wiki rate are not a model) and reuse the owning adapter; a new mechanic first extends the shared contract, with a synthetic-content regression.
2. trainingRouter selects phases and `preparationNeeds` resolves the current kit; methodStep projects it into the requirements, map target and goal demand of the normal lifecycle.
3. goalNeeds, goalItemsRequired and `aggregateShopping(wholeGoal)` are forecasts, not budget-safe stocking. prepRoute/prepQueue keep cancellation, ownership observation and restoration.
4. Verify the same action, kit and goal through Skills, Path, preparation, Shopping/funding and the HUD; update coverage notes and the live matrix.

### Important shared contracts and fixes to preserve

- Catalogue-backed followed Skills use the Path preparation, Shopping and funding lifecycle. Explicit preparation and skill goals survive deep links; a lower F2P checkpoint never replaces an explicit supported goal, and a guide's level-99 endpoint never becomes the default.
- `preparationNeeds` carries the selected model and upgrade kit for the current leg (the whole goal need not fit in the bag); the UI never rebuilds a kit from a generic table.
- Reusable tools are not consumed. Black/Dragon tool validation uses the tool registry. Only a confirmed worn tool frees its slot; the Attack level alone is no evidence (2.81.10).
- Magic and combat gear use the complete damage/recovery model; a bigger bonus proves nothing and Strength versus Power amulets are judged on the real setup. Preparation accepts equivalent-or-better gear, never forcing an exact item or full black set.
- Model food, ammunition, potions, damage in and out, eating, banking and supply costs; killability is not efficiency. Food (2.82.1): required only at a personal quest-fight estimate; training, unestimated fights and partial-estimate surplus are labelled suggestions; the guide amount is never a floor.
- Quest-XP alternatives use existing guides and prerequisites; no reward before observed or manual completion, and no completed or skipped quest back into training. Default F2P Prayer and Runecraft guidance is not a compulsory grind; explicit custom training stays distinct.
- Stale async results never overwrite newer profile, selection, goal or live state. Changed requirements use migrations, never erased marks or silent credit; old route-reorder proposals are not instructions.
- A teleport stock-up suggestion needs the full recipe and a feasible acquisition trip, counts the detour, and checks spellbook, level, membership and charges.
- Preparation UNKNOWN (2.81.17, `prepRoute`/`prepPlan`): required unread facts never mark READY or finish a detour; item/coin uncertainty counts once, optional unknowns never block, and readiness views hide a misleading percentage.
- Stock-up (2.81.12): trainingStockNeeds → TrainingPick.stockNeeds → Step.stockItems → stockUpShopping covers the current kit and the next two configurations (two future reusable items, six optional rows). Extras need a needed GE purchase, a live link, this session's bank read, known cash and quotes; mandatory purchases, fares and a full refill come first, gear before consumables, within GE limits. Future stock never blocks readiness or funding, forces trips or rebuys owned items; the plugin gets the same quantities. Extra consumables: supported processing and F2P Ranged only.
- Processing (2.81.14–16): `recipeTicks` reads Make-X timing, not first-item timing. Station targets are the source page's object names via `RateSpot.objectNames` (a range is never Fire). Owned partial batches use the shared allocator, no refill per action. At confirmed zero cash, Balanced/Profit keep an executable kit ahead of an unpriced batch; prices are never guessed.
- Multi-use materials (2.81.15): consumableUses needs source evidence (Thread: five uses per action). Recipes inherit the average plus a one-time allowance for an unread partly used first unit; preparation rounds to whole items; replacement cost uses expected use. Never promise an unknown partial spool's actions from averages.
- Manual references (2.81.18): manualSetup keeps fi-monk, fi-karambwan and mi-motherlode out of defaults and forecasts until their mechanics and routes are modelled.

## Accepted design and cleanup boundaries

The app is Claude's **Ledger**: dark shell, parchment pages, gold navigation, **Cinzel** headings and **EB Garamond** text (subsets in `src/ledger/fonts`). The HUD and every plugin plate share that look and those fonts. Design entry points: `src/ledger/{Chrome.tsx,parts.tsx,icons.tsx,ledger.css,app.css,extras.css,fonts.css}` and `src/app/App.tsx`. Older CSS (`styles.css`, `clear-path.css`, `modern-path.css`, `cockpit.css`) still styles shared components; check consumers and pixel-diff before removing more.

2.81.11 to 2.81.13 cleanup decisions that stay:

- Removed: appearance controls, font size, Compact modes, Inspector display mode, manual zoom (now `window-zoom.cjs`), Copy Report UI, Journal stage-goal matrix, Settings Training/App and helper switches. Kept: OS DPI/resizing, header Pin (`getWindowPrefs`/`setAlwaysOnTop`), `ui.json` backup preferences and geometry, map/image magnification, `splits.ts` duration formatter, `WikiDrawer`'s `DockedInspector` (pinned dossier), logs, telemetry/watchdogs, analysis CLI, shared goal data. Trace consumers; never delete by name ("Inspector", "zoom", "goals").
- Training is always Balanced (owner, 2026-11-17: the XP/Money switch is gone); Defence-at-1 sits under Skills. RuneLite helpers (places, bank highlighting, pace, level import, upgrades, preparation) are always on.
- Journal: filters left; the chosen quest's state, QP, requirements and route action right; Review route for completed/skipped quests; saved-only completion labelled; session statistics in Settings → Progress; browsing never marks progress.
- Skills: no leveling guide; the training engine sets method, goal, plan. Checkpoints: F2P advice, or the level an open quest needs (Members, `questSkillNeeds`). Guide sections carry `mode` (f2p/members). XP table in Calculator.
- Route (2.84.0): quests plus the Stronghold; other step kinds are `RETIRED_STEPS`, planned by the training, gear and Money engines.
- Gear compares melee only for a supported current activity; other skills show current preparation and live equipment. Mandatory shopping and a quoted refill/fare reserve protect upgrade spending. Shopping: requirements left, Checkout right (cost, checked cash, optional bank stock, refill allowance, shortfall), one primary action through funding, copy-order or preparation.
- One Where preview; the compact card omits the place list and the **full map keeps the place picker**. Preview-only CSS uses direct-child selectors so a nested dialog's picker stays visible.

Maps read the Wiki's atlas metadata with a verified **2019-10-31_1 archive fallback** (old imagery, disclosed in tooltips); never paste another atlas URL into the old coordinate scheme.

## Development and release procedure

- Read this file and `git status` first.
- Gates: `npx tsc --noEmit`, `npm test`, `npm run check-data`, `npm run build`, `npm run test:ui`, `npm run gate:f2p` (both modes; `-- -t F2P` for one; CI runs Members as 5 `GATE_SEGMENT=k/5` parts from saved checkpoints, rewritten by the manual CI workflow `checkpoints` when quest steps change), `npm run test:e2e`, `runelite-bridge/gradlew -p runelite-bridge test jar` and the CI packaged-Portable gate; CI also runs `check-structure`, `knip` and `dead-css`. Skip local Gradle when `runelite-bridge` changed only `PLUGIN_VERSION`, run gates on CI, after a fix rerun only the failed check plus `npm test`.
- Speed contract (owner, 2026-11-22): releases stay about 8 minutes. CI fails on gate decision times over `DECISION_BUDGET_MS`, a job over 15 minutes, or a sampled scoped forecast unlike a fresh one. Anything a training engine newly reads goes in `trainingItemScope`; prove it with `TRAINING_SCOPE_VERIFY=1`. Worn gear is scoped, combat stats tiered for non-fighting skills; coins stay keyed (`adviseTraining`, `viewFresh`, `batchFunding` read them).
- Browser tests use port 4179: one runner at a time, finish `dist` rebuilds first, never rebuild under a running suite. Electron e2e uses isolated data and a bridge stub.
- Retiring a feature (rule 6) keeps shared consumers, saves, backups and diagnostics.
- Release: `npm run bump -- X.Y.Z "summary"` (package, lock, `PLUGIN_VERSION`, notes stub), finish `release-notes/vX.Y.Z.md`, push to main. First `npm run check-runelite` passes against the installed RuneLite. When every Checks job passes, its release job publishes vX.Y.Z from the exact EXE the portable job verified, with this file (receipt filled in) and SHA256SUMS.txt, then downloads the assets and fails unless they match; existing releases are never overwritten. A release counts only when that job succeeds.
- Structural work goes on a branch, merged after gates and live checks; large moves need a freeze window.
- Never publish authentication material, real account or bank snapshots or private session logs; use isolated fixtures and redacted screenshots.

## Handover — state on 2026-11-14

- **State:** v2.253.0 published. Never clear RuneLite's `--insecure-write-credentials`.
- **Owner decisions (2.93–2.94.5):** version/update on the rail; one preparation behaviour (two steps ahead, quiet, times shown); Money asks once about trade limits; the welcome card links Reference; update Cancel stays. Per-skill goal (2.171.0): xp, balanced or coins (≥ a third of top pace), only in method choice (`trainingGoal.ts`).
- **Now (owner, 2026-11-23):** plus-or-zero in both modes (`losesTo`; `paid` exempt), earn-then-spend (`cashFlow`, `membersCheckpoints`), game checks later. Slayer: Wiki rates capped by own damage (`slayerRates.ts`). Sweeps fail slow, untimed, unusable, unplaced, unsourced, losing legs (`trainingPaths.test.ts`, `funding/catalogue.test.ts`). Plans keep today's Hitpoints. Shortfalls earn by training (`trainingEarnRate`). `EARN_CAP` ≤1M/piece; exact XP (`useExactXp`). New data carries its Wiki link (`wiki-watch`, owner 2026-11-28).
- **Next:** 1) P4. 2) Members (owner): Members unlocks everything; money guides hand-reviewed (106) or held back; once subscribed, quests and training are one path; a reached followed goal hands back (`nextAfterReached`). Next: batches of 3-5 (Mudfoot awaits a recorded run, varp 6240). After the last quest (owner, 2026-11-18): backfill later features into earlier quests, add guide help, then audit the whole run from a fresh F2P account. 3) Quest times from the player's runs. Route quest forecasts off (`runtime.ts`); fixing slowed decisions 2-4x.
- **Owner:** English only; short answers, result first, at most one question; push/release once all gates pass; ask before deleting authored documents.

## Remaining work in priority order

### V14 — adaptive rebuild

Target: observed F2P quest planning; scoped Decision → Ledger/bridge/HUD. Supply estimates soft, prerequisites/protection hard. Optional Members preparation never gates F2P completion; no runtime LLM, automation or linear fallback.

Work on `main`; GitHub is the only copy.

Foundations: runtime cutover live (23-quest DAG, scoped decisions); one intent entry for explicit goals and phased training/preparation; costs precede rewards; only sourced order-independent unknowns cancel. Cursors retire past stages; certificate proof stays physical. Procurement shares allocations/packages/fees; unknown flows weaken balances; start-only rewards never repeat; unknown hand-ins never buy; protection requires wearing; funding excludes stale/unsold cash. Shortest Path `375ce2c061df5c3961116dda6443f307df3223f1` (BSD, 64 regions, ESTIMATED); trip legs bounded, deduplicated, revision-guarded.

`DecisionProvider` below Funding → `runtimeDecision` drives pages/prep/maps and `DecisionSync` (step, snapshot `decision{id,objectiveId,watch}`). Worker legs/castable teleports, Money-ranked EARN/gathering, GP/tool/position/Magic/restriction counterfactuals work. Unknown-time objectives remain visible. `candidates` expose minutes, unknowns, XP, rank/verdict. Path/Previous/Next/Journal follow planner order; retired steps cannot override it. Prep/Shopping/plugin/bank/funding/Defence-later use `engine.road`; Skills uses Decision floors then engine method changes.

### Quest content pipeline — pilot 2026-11-14

`npm run quest-draft -- "<Wiki title>"` writes `src/data/drafts/`, `npm run check-drafts` fails contradictions and off-ground tiles, and `npm run quest-promote -- <Draft> <id>` writes the step, stages and QH row. Miniquests have `"qp": 0`; RFD parts are Wiki "/X", route " — X", RuneLite " - X". Stages stay under 48 KB, 160 lines and 80 stages a quest; past 40 KB repeats go as `{k, r}`. `combatFoes.json` reads the first infobox unless `version` names one. Portal rows point to an area's first surface entrance (`build-portals.ts`). Kudos/favour go in first lines; "?" max hits use the Wiki NPC formula (`build-combat-foes.ts`); `fightMechanics.json` `hurtShare`/`withstand`/`kills`/`version` cover colour-only, survive-only, repeated and versioned foes; `prayer.leftMax` caps the style a prayer leaves, `trip` bosses get their own bag (`tripFood`); magic foes roll the infobox `magicBonus`; `chain` ends at a miss; `boost` (+`prayers`; `item` when bought) is the fight's potion; "Foe (Quest)" names reuse the foe's infobox; 50+ melee weaknesses get spare weapons (`setups.ts`); bag-overflowing food searches higher levels; `supplyOnly` methods only gather. Runtime-built QH steps get KEPT machines; step factories run with arguments (`interp.py`); varbit-varied steps branch. Untradeable kit comes from a prerequisite's `receives`; unverified shops leave time unknown (`shopAccess.ts`). A qp-0 "(the start only)" step keeps requirements, earns nothing and meets "Started [[Q]]". Checkpoints start newer quests NOT_STARTED. Quest-only areas (Grim Tales, Weiss) join `INSTANCES`. Combat requirements train Attack, Strength and Defence (`meleeTargets`). Later `loadouts` trips are bought first; fights bag their own trip. Held: Fremennik Exiles (Jormungand style share), Secrets of the North (148/262/368 fights); Sailing skipped; Monkey Madness I early (`EARLY_GOALS`). Spots pray `prayer` (`leftShare`, potions); `melee` fights refuse bows. The first contract is an `activity` step. Its crop (`activity.wait`) is a MANUAL_WAIT check while growing (`waitStartedAt`). Quests after Shield of Arrav or Heroes' Quest are optional steps; only route quests hold a closed one open. A fight only one quest arrow wins uses `fightMechanics.json` `ammo` (bow and arrow from `rangedGear.json`). An unpriced method yields to a priced one at its level (`trainingRouter.ts`); fight methods count as combat XP. Quest Helper `b7cd994` (`quests.py` `PINNED` keeps The Slug Menace on `077d235`); `if (client…)`/account-type definition choices take the else branch (`jparse.py`). Fights, unreviewed flows and training retire projected stock and cash; worn pieces, wearable gear and quest-given items survive unless named (`decision.ts`; reviewed flows name only `consumes`); prerequisites' keepsakes count as carried (`tactical.ts`) and open later quests' givers (`questPrerequisites`); fights assume required levels and reuse training-to-win by `laterFightKey` (`runtime.ts`); quest kit swings its Wiki `category`.

### P4 — Claude's real-client acceptance

Computer use screenshots; the owner clicks in game. Smoke first (version, link, HUD, provenance, action, arrow), then the matrix; without the desktop, live evidence stays pending. HDOS: verify only its adapter's data. Keep implemented, automated, native-shell, live and unverified evidence apart; fix confirmed shared bugs at their layer.

### Consolidated live regression matrix — Claude owns every row

Record versions, account mode, facts, expected and actual result and evidence as PASS, FAIL or NOT REACHABLE; restore settings and the original activity.

| Area | Required reachable checks |
|---|---|
| Launch/link/state | Authenticated launch, plugin version, real login (World 316 if fitting); logout, hop, reconnect, restart, unread bank, profile switch, late old-session events. |
| Ranged | Stage/NPC level, owned shortbow/longbow and one ammo stack, worn quantities, bow/armour/arrow unlocks, food detour, stable target; 100 → 99 arrows causes no trip; low-watermark refill. |
| Stock-up | Poor/rich/unknown/remembered bank; reserve and next bows/tools in one GE visit; kit/refill money held; banked extras used without rebuy; never blocks. |
| Melee/combat | Balanced default versus XP/Money; real damage, food, bank time, net proceeds; Strength versus Power, weapon/armour tradeoffs, style, Defence preference. |
| Magic | Spell unlocks, runes, worn elemental staff, full gear model, metal penalty; Superheat levels, unnoted iron, partial bag, bank coal, no stale NPC targets; alchemy/splashing only as selected setups. |
| Gathering | Methods, tools carried/worn, skill versus Attack requirement, upgrades, spot/bank/entrance/floor and stage change; no slot credit from Attack. |
| Processing/utility | Failures, inputs, outputs, fees, partial batches, reusable tools; Smithing furnace/anvil, coal capacity, iron failures, 1/3/5-bar stacks; Firemaking tiers, space, Tinderbox; partial Thread spools without refill loops, silver/mould at 23; Cooking catch, fire, Make-X; Prayer/Runecraft deferral versus goal; Camdozaal gates, net/knife, path, prepared offerings, unread → known without false READY; altar timing. |
| Mixed/quest XP | Fishing → Cooking and Mining → Woodcutting handover, goals kept, no unearned credit; quest deep-link/goal/return; stop/cancel/funding restores the route. |
| Physical supplies | Noted food owned but not eatable; withdrawal/unnote; equivalent foods still use real pieces/slots; potion doses combine without pretend pouring. |
| Quests/branches | Oracle/Dragon Slayer entry, dialogue, map parts, Shield of Arrav branches, milestones, encounter food/gear guards; completed encounters NOT REACHABLE, never replayed. |
| Travel/funding | Teleports, unlocks, charges, runes, cash, whole detour versus walking; money methods respect restrictions, input cost, tax/liquidity and real session GP. |
| HUD/map/UI | One collapsed/expanded Ledger guide with its tabs, one warning, phases agree, saved position, click, Alt-drag; one map preview, point selection, real arrow target; Ledger fonts, wraps, dialogs at 100/125/150% DPI. |
| Persistence/updater | Isolated profiles for corrupt/future/external-file recovery, backups, profile protection and a real old → new EXE update; never risk the owner's only save. |

### P5 — project optimization (2026-11, verify-first)

Each batch releases after all gates and its Go threshold; live acceptance follows on the published Portable; re-run `npm run perf` and `check-structure` after it. Next is the full plugin live matrix, closing **S8**. Caches and context selectors (R3, R4, R8) wait until per-update script time passes 50 ms.

Rejected after measuring: deferred PathWide scroll, lazy pages, V8 code cache, domain barrels, parallel Java renders, CSS split. The React hooks lint findings are deliberate. Ask the owner before deleting `docs/` `OWNER_ARMOUR_PRICING_DATES_REQUEST.md`, `CODEX_ROUTE_CONTINUATION_REVIEW.md`, `route-reorder-proposal.md`, `readiness.md`, `inventory-cleanup.md` (owner decision 2026-11-01). Keep 10 newest releases; tags stay.

## Completed baseline — preserve, do not redo

| Batch | Implemented behavior |
|---|---|
| 2.80.8–17 | Persistence guards (contract above), RuneLite heap minimum, no power-loss guarantee; quest-entry food, alternative withdrawals, skill proofs, F2P checkpoints, separate acquisition fees, one shared material allocator. |
| 2.80.18–2.81.10 | Model-driven combat/gathering/processing with staged Optional training and per-recipe batches; Firemaking, Prayer, Runecraft and Superheat adapters; one followed-Skills lifecycle with explicit goals; complete Magic gear comparisons, physical tools, quest-XP alternatives, conservative account scope, carried versus worn capacity. |
| 2.81.11–13 | Cleanup decisions above; repaired maps, shared optional bank stock, one GE order per item, active-skill shopping precedence, duplicate-step protection. |
| 2.81.14–17 | F2P Cooking with burn charts, silver tiaras, furnace smelting, Firemaking partial batches, `pr-camdozaal`. |

Known limits: fees are bounded allowances; gathering competition, Forestry and Musa Point boat banking are approximations; altar timing assumes the supported exit model; food estimates are no survival guarantee. Alchemy, enchanting and splashing keep target/setup/budget safeguards.

## Current verification — encounters, tools, fresh-account planning (2.86.0–2.94.5)

Kept: `planning/encounter/{setups,strategy}.ts` compares bounded preparations; `executionStep` carries the kit; forecasts add damage-earned HP.

- Ranking: total time; incomplete options executable-first, then least unmeasured XP, fewest unknowns, known minimum, own cost, never term text; confidence LOW. Even training joins single-skill ones. Objectives stay unless another is proven faster.
- `authored/fightMechanics.json` (Wiki) feeds `fightEstimate.ts`: regeneration, drains, finishers, weapon multiplier, company, specials, protected attacks, safespot spell, protection prayer (or `leaves` styles), consecutive forms. Plain "Melee": weakest melee defence. `magicPlan.spellHit` (tier, bonus, weakness) also rates training. `cannot` means train or upgrade; modelled regeneration proves that capability. Protection keeps its slot; quest kit is never advised; uncovered attacks stay UNKNOWN. Ancient Guardian: melee; pillars are route text.
- Fresh account: worn pieces count as owned; melee methods unsafe at their Hitpoints are LOCKED.
- `training/toolUpgrade.ts`: an axe/pickaxe saving counts until `toolReplacedAt`. `trainingKit.equipmentLine` states the tool/kit decision on Skills; F2P notes are one-line `F2P_PHASES` checkpoints, no Wiki rates. Weapons: one skill's XP.
- Game line: engine's bank/drop choice; plaque shows the stamp alone. Closed optional quests are set aside (`setAsideQuests`); after all F2P quests, Path ranks `f2pCheckpoints` with Follow. One-step quests' stage checks point the game at the step. Path rows name unknown parts.

Gear has bows/ranged armour; a worn bow (fitting arrows) fights via `rangedHit`, trains Ranged/Defence or takes the unlocked bow/strongest arrows; shots set arrows needed. Drops weigh cooking burns. Earning guides read the Wiki Details (`detailsOf`); F2P skill groups focus a checkpoint still ahead.

Limits: armour by melee defence; Wiki bands for quest work, minus the prepared fight. `gate:f2p`: 23/23 quests, no checks, all turns timed. Later fights are proven by `encounterSetups`, a current one with pending kit by its setup, priced with the cheapest training to it; protection goes on after training; QP/prerequisites are planner order; spawns lead one piece.

<!-- DELIVERY_START -->
## Delivery receipt

The release job fills version, source, EXE size and SHA-256 into the released copy. Never enter receipts manually.
<!-- DELIVERY_END -->
