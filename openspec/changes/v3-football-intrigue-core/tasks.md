## 1. Core Engines (Leverage, Hearing, Proposals, Delegation)

- [x] 1.1 Create `_dev/src/core/leverage.ts` implementing per-season leverage cards (cap 6, 6 dirt + 5 favor/debt types, season-end reset, discard non-debt guard, investigation AP actions, and event/deadline card matching).
- [x] 1.2 Create `_dev/src/core/hearing.ts` implementing 3-round board hearings (`annual`, `crisis`, `impeach`), real-fact charge generation, leverage card reversal, proactive impeachment once-per-season guard with severe failure backlash (−20 trust, +20 coach power, −35 coach relation), and T12 audit settlement hooks.
- [x] 1.3 Create `_dev/src/core/proposals.ts` implementing the 5-slot political transfer proposal desk (`coach_pick`, `scout_gem`, `owner_wish`, `agent_bundle`, `squad_cleanse`) with approval/investigation/rejection political consequences.
- [x] 1.4 Add default staff delegation (`s.director.delegation = { roster: true, operations: true, medical: true }`) with `setDelegation` toggle and integrate auto-delegation in `engine.ts` without breaking manual mode.
- [x] 1.5 Wire new modules into `_dev/tools/build.ts`, `_dev/src/core/engine.ts` (`ensureStateV11`, `beginRound`, `resolveEvent`, `nextSeason`, `Engine` exports), `espionage.ts`, `archetypes.ts`, `governance.ts`, `network.ts`, `actions.ts`, `window.ts`, and `season.ts`.

## 2. Event Breaking, AI Context & Dual-Platform UI

- [x] 2.1 Dynamically attach golden leverage-break options to high-frequency conflict events (25+ events including scenario crises and delayed flags) in `leverage.ts` and `ui-views.ts` without breaking SQL `catalog.ts` invariants.
- [x] 2.2 Inject active leverage cards, debts, and hearing status into `_dev/src/ai/harness.ts` context snapshots so online AI modes reference real dirt/favors/debts (with external role isolation preserved).
- [x] 2.3 Upgrade Web H5 UI (`ui.ts`, `ui-views.ts`, `ui-tabs.ts`, `ui-modals.ts`, `styles.css`): promote short scenarios in lobby, add leverage hand bar & investigation AP actions, add 5-slot political transfer proposal desk, add proactive emergency board impeachment button & 3-round hearing modal, and expose delegation toggles in settings/office.
- [x] 2.4 Expose core v3 intrigue actions (leverage status, investigation, proactive impeachment / hearing resolution, delegation toggle) in `_dev/src/core/desk.ts` (shared by H5 and `_dev/src/wechat.ts`).

## 3. Tests & Verification

- [x] 3.1 Create `_dev/tests/test-leverage.ts` covering card cap, debt protection, season-end full reset, investigation actions, espionage mole card production, and golden event breaking.
- [x] 3.2 Create `_dev/tests/test-hearing.ts` covering annual T12 hearing tiers, crisis hearing, proactive impeachment success (zero severance +8 trust) and failure backlash (−20 trust, +20 power, −35 relation), and once-per-season guard.
- [x] 3.3 Create `_dev/tests/test-proposals.ts` covering 5-slot window proposal generation, political reject/investigate consequences, and delegation default/toggle persistence.
- [x] 3.4 Register new tests in `package.json`, run `npm test`, verify zero regressions across all existing suites and build outputs (`index.html` + `wechat-dist/`).
