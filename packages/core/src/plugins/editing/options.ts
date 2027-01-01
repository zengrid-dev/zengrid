import type { GridEvents } from '../../events/grid-events';
import type { GridOptions, GridState } from '../../types';
import type { EventEmitter } from '../../events/event-emitter';
import type { ColumnModel } from '../../features/columns/column-model';
import type { GridMutationService } from '../../grid/mutation-contract.types';
export interface EditingPluginOptions {
  options?: GridOptions;
  state?: GridState;
  container?: HTMLElement;
  events?: EventEmitter<GridEvents>;
  getColumnModel?: () => ColumnModel | null;
  getDataAccessor?: () => any;
  getMutationService?: () => GridMutationService | undefined;
  isStagedMode?: () => boolean;
  actor?: string;
}
