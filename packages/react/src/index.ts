// Component
export { ZenGrid } from './lib/ZenGrid';

// Reactive engine signal hooks
export {
  useGridChanges,
  useGridDiff,
  useGridProposals,
  useGridErrors,
  buildGridDiffSnapshot,
} from './lib/hooks';
export type {
  GridPatch,
  GridDiffEntry,
  GridDiffSnapshot,
} from './lib/hooks';

// Wrapper types
export type { ZenGridProps, ZenGridEventProps } from './lib/types';
export { EVENT_PROP_MAP } from './lib/event-map';

// Re-export the full core API so apps only need @zengrid/react
export * from '@zengrid/core';
