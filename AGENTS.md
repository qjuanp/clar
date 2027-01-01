# Clár — Obsidian Kanban Board for Bases

## Project overview

Clár is an Obsidian community plugin that adds a custom **Bases** view type
(`clar-kanban`, "Kanban board"). Its columns are the groups of the base's own
**Group by** toolbar option (spec 12): same property, same grouping, same order.
Cards can be dragged between columns, writing the target column's value back
into the note's frontmatter on drop, and columns can be dragged to reorder them.

- Entry point: `src/main.ts` → `ClarPlugin`. It loads and saves the global settings,
  adds the settings tab, notifies open boards when settings change
  (`onSettingsChange`), and calls `registerKanbanView(this)` from
  `src/basesKanvanView/register-view.ts`.
- Bundled to `main.js` via esbuild; release artifacts are `main.js`,
  `manifest.json`, `styles.css` at the plugin root (never commit `main.js` or
  `dist/`, both are gitignored).
- Global settings (spec 10: recent / stale card indicators) live in `src/settings/`:
  - `settings-model.ts` is **pure**: types, defaults, per-unit limits, `sanitizeSettings`,
    and the golden-rule logic `applyTimeframeChange`. It is unit tested.
  - `settings-tab.ts` is UI only (`PluginSettingTab`).
  Per-board options stay in Bases view options (`view-options.ts`). The tab is
  declarative (`getSettingDefinitions()`, Obsidian 1.13+, so it shows in settings
  search): each row builds its controls in a `render` callback, and `update()` (not the
  deprecated `display()`) rebuilds it after a change.

Full design docs: [`docs/architecture.md`](docs/architecture.md) (module-by-module
breakdown + a dependency diagram) and [`docs/dev.md`](docs/dev.md) (manual test
walkthrough in a real vault).

## Architecture & module layout

Everything view-specific lives flat under `src/basesKanvanView/` (despite
`docs/architecture.md` and `docs/specs/3_refactor.md` describing a `src/core/`
split for the pure logic — that move was never actually done; treat the doc's
description of the split as aspirational, not current, until someone executes
it for real):

| File | Responsibility |
|---|---|
| `constants.ts` | View type id, config option keys, "No column" id/label |
| `columns.ts` | Pure: turns Bases' `groupedData` into `KanbanColumn[]` (Bases order, keyless group → "No column") and merges a dragged column order with the stored group order |
| `task-stats.ts` | Pure: active-task count + rounded progress % from `ListItemCache[]` |
| `card-tags.ts` | Pure: normalizes `parseFrontMatterTags()` output into the card's tag pills (strip `#`, dedupe case-insensitively) |
| `task-list.ts` | Pure: builds a note's tasks into a nested `TaskNode[]` tree (file order, hierarchy) and rewrites one task's checkbox in raw content |
| `update-column.ts` | Writes the dropped card's target column value into frontmatter via `app.fileManager.processFrontMatter`; pure `valueToFrontmatter` converts a group key the way Bases stores it |
| `bases-group.ts` | Reads the "Group by" property and manual group order, and saves a new order (uses the view config's undocumented `groupBy` / `groupOrder` / `setGroupOrder`, degrades gracefully) |
| `card-age.ts` | Pure: decides a card's recent / stale indicators from `file.stat` ctime/mtime + settings + the column's stale switch, and formats the "Not updated for …" relative time |
| `stale-columns.ts` | Pure: per-column "Show stale icon" switch (spec 11) — parses / updates the board's hidden `staleColumns` config list, keyed by column label (or `NO_COLUMN_ID`) |
| `column-colors.ts` | Pure: per-column card color (column colors spec) — the 8-color theme palette, and parses / updates the board's hidden `columnColors` map (column key → color id); the shadow itself is in `styles.css` |
| `tag-search.ts` | Opens Obsidian search for `tag:#<tag>` when a tag pill is clicked (uses the undocumented core Search plugin via `app.internalPlugins`, returns `false` on failure) |
| `view-options.ts` | Declares the Bases view-config controls (show task list, show tags); columns come from "Group by" |
| `register-view.ts` | `Plugin.registerBasesView(...)` registration |
| `render.ts` | DOM rendering + SortableJS wiring (drag-and-drop between columns) |
| `view.ts` | `KanbanBasesView extends BasesView` — orchestrates data → columns → render, drop handling, click-to-open |

Columns are exactly Bases' groups, which compare **whole** values: a note with
`status: [in-progress, launch]` gets its own column. A drop writes the target
column's whole group key (a list stays a list, text stays text). A column drag
saves Bases' manual group order, which switches "Group by" to manual order; in
that mode Bases hides unlisted values. Both are deliberate (spec 12), not bugs.
A "Group by" on something that isn't a note property (`file.folder`, formulas)
turns card dragging off.

## Development workflow (spec-driven)

Features in this repo are driven by numbered specs in `docs/specs/*.md`
(`1_base-kanban-board.md`, `2_card-task-details.md`, `5_drag-and-drop.md`,
etc.). When asked to implement something covered by one of these:

1. **Before start planning**, establish a clean baseline. Run
   `npm run lint` first, then the tests (`npm run test:unit` and
   `npm run test:e2e`). Lint must pass with zero errors. If the baseline is
   already failing, report it before changing code, so pre-existing failures
   aren't mistaken for regressions you caused.
2. Read the spec file fully — it usually has its own "Development Process"
   section spelling out the expected order of work (plan → implement → run
   the full existing test suite and fix regressions before adding new tests →
   add new tests for the feature → final full validation pass).
3. Present an implementation plan before writing code if the spec asks for
   one (must do).
4. **After implementation is complete**, run `npm run lint` again first and
   fix everything it reports. Then run **both** `npm run test:unit` and
   `npm run test:e2e`, not just unit tests, before calling the work done.
   `npm test` runs all three in that order (lint → unit → e2e) and stops at
   the first failure. If existing tests break, stop and present a fix plan
   rather than patching around the failure silently.
5. Update `docs/architecture.md` and `docs/dev.md` when the change affects
   what they describe — both have drifted from the code before (see the
   `src/core/` split above); don't let that happen again for changes you make.

## Environment & commands

- **Node version matters: node 26 is being used.** CI lints and
  unit-tests on Node 26.x and runs e2e only on 26.x. Some
  environments default to an old Node from a version manager; Node 26 is the
  default shell Node here. 
  `npm run lint` and `npm run test:unit` now run `scripts/check-node.mjs`
  first (via `prelint`/`pretest:unit`), which stops with a readable message
  instead. `package.json` declares `engines.node >= 2=6`. Switch with nvm,
  which reads `.nvmrc` (`26`):
  ```bash
  source ~/.nvm/nvm.sh && nvm use
  ```
- Package manager: npm (`package-lock.json` is committed).

```bash
npm install                # install deps
npm run dev                # esbuild watch mode
npm run build               # tsc -noEmit + production esbuild bundle
npm run lint                # Node check + eslint . (eslint-plugin-obsidianmd)
npm run test:unit           # vitest run — src/**/*.test.ts
npm run test:e2e            # npm run build && wdio run ./wdio.conf.mts
npm test                    # lint && test:unit && test:e2e
npm run setup-test-vault    # symlinks dist/ into $OBSIDIAN_TEST_VAULT/.obsidian/plugins/clar
```

## Testing

### Unit tests (Vitest)

- Colocated with source: `src/basesKanvanView/*.test.ts`, not under `test/`.
- `obsidian` is aliased in `vitest.config.ts` to `test/unit/mocks/obsidian.ts`
  — a small hand-rolled stand-in for `Value`/`ListValue`/`NullValue`/
  `StringValue`/`NumberValue`/`BooleanValue` (the real `obsidian` package ships
  types only, no runtime).
- Only pure logic is unit tested (`columns.ts`, `task-stats.ts`, `task-list.ts`, `card-tags.ts`,
  `card-age.ts`, `stale-columns.ts`, `column-colors.ts`, `src/settings/settings-model.ts`,
  `update-column.ts`'s `valueToFrontmatter`, `tag-search.ts`'s `buildTagSearchQuery`). Anything that needs a
  live `App`/`TFile` (e.g. `updateEntryColumn`'s actual
  `processFrontMatter` call) is covered by e2e instead — don't try to force
  Obsidian API mocks into the unit layer for that.
- Pattern for faking a Bases group: `{ key, entries, hasKey: () => … }` (see
  `group()` in `columns.test.ts`). `buildKanbanColumns` only passes entries
  through, so a fake entry can be any object cast to `BasesEntry`.

### E2E tests (WDIO Obsidian Service)

- `test/e2e/specs/**/*.e2e.ts`, mocha + `@wdio/globals`, driven against a
  real, latest-version Obsidian instance.
- Fixture vault at `test/e2e/vaults/kanban/` is copied to a temp dir per test
  run via `obsidianPage.resetVault()` in `beforeEach` — the seed vault itself
  must never be mutated by a test.
- Shared helpers live in `test/e2e/support/kanban-board.ts`: `openBase(path)`,
  `readBoard()` (DOM → `BoardColumn[]`), `dragCardToColumn(cardTitle,
  columnLabel)`, `readFrontmatterProperty(path, prop)`, `readBoardTolerant()`,
  `readBaseGroupOrder(path)` / `readBaseViewKey(path, key)` (what a `.base` file
  stores), `openBaseWithoutCards(path)` for boards that show an empty state.
- Fixture `.base` files use `groupBy` (and `groupOrder` for a manual order, with
  list values as `[todo]` and `null` for "No column"), not plugin options.
- `docs/specs/4_testing.md` states which specs are in e2e scope — update its
  list when adding e2e coverage for a new spec.

### E2E gotchas learned the hard way

- **Simulating drag-and-drop**: WebdriverIO's built-in `element.dragAndDrop()`
  jumps straight from source to target in one move — too abrupt for
  SortableJS's `forceFallback: true` mode (which drives drags off plain
  pointer events, not native HTML5 DnD, specifically because native DnD is
  unreliable to simulate via WebDriver) to register as a drag at all. Use a
  manual `browser.action('pointer')` sequence with a small in-place move
  first (past `fallbackTolerance`) before the real move to the target — see
  `dragCardToColumn` in `kanban-board.ts` for the working sequence.
- **Stale elements after a drop**: a successful drop triggers an async
  frontmatter write, which triggers a full board re-render (destroying and
  recreating every DOM node). Reading the board concurrently (e.g. via
  `.map()` over many elements at once, like `readBoard()` does) right after a
  drop can hit a burst of simultaneous "stale element" errors that appear to
  **wedge the WebDriver session for the rest of a `waitUntil` timeout**
  (only one polling attempt ever completes, then a hang). Prefer verifying
  through the Obsidian API directly where possible (e.g.
  `readFrontmatterProperty`, no DOM involved) rather than polling the DOM
  immediately after an action that's expected to trigger a re-render.
  `readBoardTolerant()` reads sequentially (one command in flight at a time)
  and returns `null` on staleness for the cases where a DOM check is still
  needed.
- **`resetVault()` does not give you a fresh view.** The already-open Bases view
  instance survives it, together with its in-memory state (e.g. which task lists are
  expanded). Tests that depend on view state should call `closeAllViews()` from
  `kanban-board.ts` after `resetVault()`.
- **Async markdown text**: task-list rows appear before `MarkdownRenderer` fills their
  text, so wait on the text itself, not the row count. Match text with `textContent`
  rather than `getText()`.
- **Native menus**: on macOS Obsidian shows `Menu`s natively by default, so they never
  appear in the DOM. Turn the `nativeMenus` app config off before clicking a menu, and
  close a menu with a real click (it ignores synthetic Escape and mousedown events). Use
  `clickColumnMenuItem` / `readColumnMenuItems` in `kanban-board.ts`.
- **Window size changes the geometry.** CI runs under `xvfb-run`, whose default
  640x480 screen is too small for the board (the workflow passes a 1920x1080 screen).
  Pointer moves never scroll, and moving to an off-screen element fails with
  `move target out of bounds`, so the drag helpers scroll first. `getText()` is `''`
  for off-screen elements, so the helpers match on `textContent`. Cards are grabbed by
  their title: a press on the task section doesn't start a drag (Sortable `filter`),
  and where a card's centre falls depends on its height.
- **The Obsidian window is 1024x800 whatever the screen**, so a big xvfb screen alone
  doesn't help. A `before` hook in `wdio.conf.mts` resizes it to 1600x1000 through
  `window.electron.remote` (waiting for `window.electron` first; it appears
  asynchronously). Set `E2E_WINDOW_SIZE=1024x800` to test at the old size.
- **Parallelism is capped by `WDIO_MAX_INSTANCES`** (default 4; CI uses 2). Each
  instance is a whole Obsidian app: without the cap WDIO starts one per spec, which
  starves a CI runner enough that simulated drags stop registering.
- **Column drags can't land after the last column.** The simulated pointer
  settles just before it. To test placement after a column, seed the order in
  the `.base` file instead (see the "No column" test in `column-reorder.e2e.ts`).
- A brief visual "flicker" after a drop (card briefly back in its old column
  before the frontmatter write lands) is an accepted, documented limitation —
  don't try to eliminate it by polling harder; see `docs/architecture.md`'s
  Known limitations section.

## Linting & code style

- `npm run lint` runs ESLint with `eslint-plugin-obsidianmd`'s recommended
  config (flat config, `eslint.config.mts`). It must exit with **zero
  errors**: it's a gate before tests, both before and after implementation
  (see Development workflow), and in CI (`.github/workflows/lint.yml`).
- Lint runs before the tests because it's fast and catches type-aware
  problems (e.g. `no-unnecessary-type-assertion`, floating promises) that
  `tsc` and the tests don't.
- Node scripts outside `src/`/`test/` (`esbuild.config.mjs`,
  `scripts/*.mjs`, …) are listed in `globalIgnores` in `eslint.config.mts`.
  Add new ones there, since the config only sets browser globals.
- Style already in the codebase: tabs for indentation, single quotes,
  semicolons, `interface` for object shapes (`KanbanColumn`, `TaskStats`,
  etc.), and `import type { ... }` for type-only imports. Match existing
  files rather than introducing a new style.
- Don't disable rules or add `--no-verify`/ignore comments to work around a
  failure without understanding why it's failing first.

## Manifest & versioning

- `manifest.json`: `id: "clar"`, `minAppVersion: "1.14.3"` (required for
  Bases' manual group order, used for column order since spec 12) — bump this
  if a change depends on a newer Obsidian API.
- Bump `version` (SemVer) in `manifest.json`/`package.json` and add an entry
  to `versions.json` mapping plugin version → minimum Obsidian version before
  a release. `npm version patch|minor|major` automates this.
- Never rename the plugin `id` after release.

## References

- Obsidian Bases view API: https://docs.obsidian.md/plugins/guides/bases-view
- Obsidian API docs: https://docs.obsidian.md
- Plugin guidelines: https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines
- SortableJS: https://sortablejs.github.io/Sortable/
- WDIO Obsidian Service: https://github.com/jesse-r-s-hines/wdio-obsidian-service
