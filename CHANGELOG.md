# ZenGrid release notes

## 1.7.0

ZenGrid 1.7 supports JavaScript, TypeScript,
Angular 18–21, React 18–19 and Vue 3.5+. Check [published versions](https://zengrid.dev/release-notes/)
before installing from npm.

### What changed

- **Extensions.** Use `createGridExtensions(grid)` in JavaScript or TypeScript,
  Angular's `[extensions]` input or the React `extensions` prop. A retained manager
  stays attached when the list changes. Removed managers release their resources.
- **Initial state.** Extensions can read the initial data, sorting, filters and
  selection on attachment. Angular and React both support zero-based `currentPage`.
- **Editing.** A compatible grid rebuild preserves undo and redo. Changing the
  dataset starts a new history. A rejected edit creates no undo entry.
- **Focus.** Double-clicking a visible cell in a partially visible grid keeps the page in place while the editor opens.
- **Updates.** A replacement dataset refreshes visible cells even when the
  sort order and filtered row positions are unchanged.
- **Plugins.** Angular and React can remove and replace registered plugins.
  Failed setup releases the registration so a subsequent retry can succeed.
- **Rendering.** Angular and React support server-rendered markup with browser
  hydration. Use Angular templates or React components for custom cells and editors.
- **Data engine.** Engine 0.1.0 provides a standalone data model for patches,
  change proposals, conflict handling, undo and redo, without a DOM dependency.

### Upgrade a project

Use Core 1.7.0 with the matching Angular, React or Vue wrapper. Core installs Shared 1.4.0 and Engine
0.1.0. The [installation guides](https://zengrid.dev/guides/framework-installation/)
include the corresponding npm and pnpm commands. Enterprise customers should use
both 0.3.0 private archives with these versions and activate once per application.

Use a stable extension instance per grid. When switching a layout, keep the data,
column fields and identity callbacks stable to preserve edit history. Use source
row indices for selection even when a sort moves a row.

### Examples

- [Edit a filtered order and highlight incoming stock](https://zengrid.dev/guides/release-1-7/)
- [TypeScript](scripts/release/examples/js.ts) with typed events and extension cleanup
- [Angular](scripts/release/examples/angular.ts) with signals and hydration
- [React](scripts/release/examples/react.tsx) with controlled rows and Strict Mode

### Vue 1.7.0

The [Vue wrapper](packages/vue/README.md) ships separately under `vue-v1.7.0`.
Bind rows, selection, sorting and pagination with `v-model`. Use Vue slots for
cells and editors, and composables for grid state and undo. Try the
[editable example](https://www.zengrid.dev/guides/vue-data-grid/).
The original five packages retain their versions and contents.
See [release checks](docs/release-1.7.md) for the certification procedure.
